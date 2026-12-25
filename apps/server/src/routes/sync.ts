import { Router } from 'express';
import { createInvoiceSchema, syncBatchSchema } from '@billing/validation';
import { pool, withTransaction } from '../db/pool';
import { AuthedRequest, requireAuth } from '../middleware/auth';
import { createInvoiceAtomic } from '../services/invoiceService';
import { wsHub } from '../realtime/wsHub';

export const syncRouter = Router();
syncRouter.use(requireAuth);

/**
 * Pull latest catalog, customers, tables, and recent invoices for multi-device sync.
 */
syncRouter.get('/pull', async (req: AuthedRequest, res) => {
  const businessId = req.auth!.businessId;
  const [cats, prods, custs, tbls, invs] = await Promise.all([
    pool.query(
      `SELECT id, business_id AS "businessId", name, description, sort_order AS "sortOrder", is_active AS "isActive", updated_at AS "updatedAt"
       FROM categories WHERE business_id = $1 ORDER BY sort_order ASC`,
      [businessId]
    ),
    pool.query(
      `SELECT id, business_id AS "businessId", category_id AS "categoryId", name, image_url AS "imageUrl",
              price::float AS price, gst_percent::float AS "gstPercent", stock, is_active AS "isActive", updated_at AS "updatedAt"
       FROM products WHERE business_id = $1 ORDER BY name ASC`,
      [businessId]
    ),
    pool.query(
      `SELECT id, business_id AS "businessId", name, mobile, email, address,
              total_spent::float AS "totalSpent", visit_count AS "visitCount", created_at AS "createdAt", updated_at AS "updatedAt"
       FROM customers WHERE business_id = $1 ORDER BY updated_at DESC`,
      [businessId]
    ),
    pool.query(
      `SELECT id, business_id AS "businessId", table_number AS "tableNumber", capacity, status, current_order_id AS "currentOrderId"
       FROM restaurant_tables WHERE business_id = $1 ORDER BY LENGTH(table_number), table_number ASC`,
      [businessId]
    ),
    pool.query(
      `SELECT id, invoice_number AS "invoiceNumber", order_type AS "orderType", table_number AS "tableNumber",
              customer_name AS "customerName", grand_total::float AS "grandTotal", payment_method AS "paymentMethod",
              status, created_at AS "createdAt"
       FROM invoices WHERE business_id = $1 ORDER BY created_at DESC LIMIT 100`,
      [businessId]
    ),
  ]);

  res.json({
    syncedAt: new Date().toISOString(),
    categories: cats.rows,
    products: prods.rows,
    customers: custs.rows,
    tables: tbls.rows,
    recentInvoices: invs.rows,
  });
});

/**
 * Idempotent batch sync for offline invoices & mutations.
 * Prevents duplicate invoices via sync_operations + client-generated invoice UUIDs.
 */
syncRouter.post('/batch', async (req: AuthedRequest, res) => {
  const parsed = syncBatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const results: { operationId: string; status: 'applied' | 'duplicate_ignored' | 'failed'; invoice?: unknown; error?: string }[] = [];

  for (const op of parsed.data.operations) {
    try {
      const outcome = await withTransaction(async (client) => {
        const already = await client.query(
          `SELECT status FROM sync_operations WHERE operation_id = $1 AND business_id = $2`,
          [op.operationId, req.auth!.businessId]
        );
        if (already.rows.length > 0) {
          return { operationId: op.operationId, status: 'duplicate_ignored' as const };
        }

        if (op.entityType === 'invoice' && op.action === 'create') {
          const invParsed = createInvoiceSchema.safeParse(op.payload);
          if (!invParsed.success) {
            throw new Error('Invalid offline invoice payload');
          }
          const created = await createInvoiceAtomic(client, {
            ...invParsed.data,
            businessId: req.auth!.businessId,
            cashierId: req.auth!.userId,
          });

          const opStatus = created.duplicateIgnored ? 'duplicate_ignored' : 'applied';
          await client.query(
            `INSERT INTO sync_operations (operation_id, business_id, device_id, entity_type, action, status, client_timestamp)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [op.operationId, req.auth!.businessId, op.deviceId, op.entityType, op.action, opStatus, op.clientTimestamp]
          );

          return { operationId: op.operationId, status: opStatus as 'applied' | 'duplicate_ignored', invoice: created.invoice };
        }

        await client.query(
          `INSERT INTO sync_operations (operation_id, business_id, device_id, entity_type, action, status, client_timestamp)
           VALUES ($1, $2, $3, $4, $5, 'applied', $6)`,
          [op.operationId, req.auth!.businessId, op.deviceId, op.entityType, op.action, op.clientTimestamp]
        );
        return { operationId: op.operationId, status: 'applied' as const };
      });

      if (outcome.status === 'applied' && outcome.invoice) {
        wsHub.broadcast({
          event: 'invoice.created',
          businessId: req.auth!.businessId,
          data: outcome.invoice,
          timestamp: new Date().toISOString(),
        });
      }
      results.push(outcome);
    } catch (err) {
      results.push({
        operationId: op.operationId,
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  res.json({ results });
});
