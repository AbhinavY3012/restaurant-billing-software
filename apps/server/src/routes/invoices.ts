import { Router } from 'express';
import { createInvoiceSchema } from '@billing/validation';
import { pool, withTransaction } from '../db/pool';
import { AuthedRequest, requireAuth, requireRole } from '../middleware/auth';
import { createInvoiceAtomic, mapDbInvoice } from '../services/invoiceService';
import { logAudit } from '../services/audit';
import { wsHub } from '../realtime/wsHub';

export const invoicesRouter = Router();
invoicesRouter.use(requireAuth);

invoicesRouter.get('/', async (req: AuthedRequest, res) => {
  const { search, fromDate, toDate, customerId, paymentMethod, status } = req.query;
  const params: unknown[] = [req.auth!.businessId];
  let where = `WHERE business_id = $1`;

  if (search && typeof search === 'string') {
    params.push(`%${search.trim()}%`);
    where += ` AND (invoice_number ILIKE $${params.length} OR COALESCE(customer_name, '') ILIKE $${params.length})`;
  }
  if (fromDate && typeof fromDate === 'string') {
    params.push(fromDate);
    where += ` AND created_at >= $${params.length}::date`;
  }
  if (toDate && typeof toDate === 'string') {
    params.push(toDate);
    where += ` AND created_at < ($${params.length}::date + INTERVAL '1 day')`;
  }
  if (customerId && typeof customerId === 'string') {
    params.push(customerId);
    where += ` AND customer_id = $${params.length}`;
  }
  if (paymentMethod && typeof paymentMethod === 'string') {
    params.push(paymentMethod);
    where += ` AND payment_method = $${params.length}`;
  }
  if (status && typeof status === 'string') {
    params.push(status);
    where += ` AND status = $${params.length}`;
  }

  const invRes = await pool.query(
    `SELECT * FROM invoices ${where} ORDER BY created_at DESC LIMIT 200`,
    params
  );

  const invoiceIds = invRes.rows.map((r) => r.id);
  let itemsByInvoice = new Map<string, any[]>();
  if (invoiceIds.length > 0) {
    const itemsRes = await pool.query(
      `SELECT * FROM invoice_items WHERE invoice_id = ANY($1::uuid[])`,
      [invoiceIds]
    );
    for (const item of itemsRes.rows) {
      const list = itemsByInvoice.get(item.invoice_id) || [];
      list.push(item);
      itemsByInvoice.set(item.invoice_id, list);
    }
  }

  const invoices = invRes.rows.map((row) => mapDbInvoice(row, itemsByInvoice.get(row.id) || []));
  res.json({ invoices });
});

invoicesRouter.get('/:id', async (req: AuthedRequest, res) => {
  const invRes = await pool.query(
    `SELECT * FROM invoices WHERE id = $1 AND business_id = $2`,
    [req.params.id, req.auth!.businessId]
  );
  if (invRes.rows.length === 0) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }
  const itemsRes = await pool.query(`SELECT * FROM invoice_items WHERE invoice_id = $1`, [req.params.id]);
  res.json({ invoice: mapDbInvoice(invRes.rows[0], itemsRes.rows) });
});

invoicesRouter.post('/', async (req: AuthedRequest, res) => {
  const parsed = createInvoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  try {
    const result = await withTransaction((client) =>
      createInvoiceAtomic(client, {
        ...parsed.data,
        businessId: req.auth!.businessId,
        cashierId: req.auth!.userId,
      })
    );

    if (!result.duplicateIgnored) {
      wsHub.broadcast({
        event: 'invoice.created',
        businessId: req.auth!.businessId,
        data: result.invoice,
        timestamp: new Date().toISOString(),
      });
    }

    res.status(result.duplicateIgnored ? 200 : 201).json(result);
  } catch (err) {
    console.error('[invoices/create]', err);
    res.status(500).json({ error: 'Failed to create invoice' });
  }
});

invoicesRouter.post('/:id/cancel', requireRole('owner', 'admin', 'manager', 'cashier'), async (req: AuthedRequest, res) => {
  try {
    const updated = await withTransaction(async (client) => {
      const invRes = await client.query(
        `SELECT * FROM invoices WHERE id = $1 AND business_id = $2 FOR UPDATE`,
        [req.params.id, req.auth!.businessId]
      );
      if (invRes.rows.length === 0) {
        throw new Error('NOT_FOUND');
      }
      if (invRes.rows[0].status === 'cancelled') {
        throw new Error('ALREADY_CANCELLED');
      }

      await client.query(
        `UPDATE invoices SET status = 'cancelled', updated_at = NOW() WHERE id = $1`,
        [req.params.id]
      );
      await client.query(
        `UPDATE payments SET status = 'refunded' WHERE invoice_id = $1`,
        [req.params.id]
      );

      const itemsRes = await client.query(`SELECT * FROM invoice_items WHERE invoice_id = $1`, [req.params.id]);
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      for (const item of itemsRes.rows) {
        if (uuidPattern.test(item.product_id)) {
          await client.query(
            `UPDATE products SET stock = stock + $1, updated_at = NOW() WHERE id = $2 AND business_id = $3`,
            [item.quantity, item.product_id, req.auth!.businessId]
          );
          await client.query(
            `INSERT INTO stock_movements (business_id, product_id, change_qty, reason, reference_id)
             VALUES ($1, $2, $3, 'cancel_restore', $4)`,
            [req.auth!.businessId, item.product_id, item.quantity, req.params.id]
          );
        }
      }

      await logAudit(client, {
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        action: 'invoice.cancelled',
        entityType: 'invoice',
        entityId: String(req.params.id),
      });

      return mapDbInvoice({ ...invRes.rows[0], status: 'cancelled' }, itemsRes.rows);
    });

    wsHub.broadcast({
      event: 'invoice.cancelled',
      businessId: req.auth!.businessId,
      data: updated,
      timestamp: new Date().toISOString(),
    });
    res.json({ invoice: updated });
  } catch (err: any) {
    if (err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }
    if (err.message === 'ALREADY_CANCELLED') {
      res.status(409).json({ error: 'Invoice is already cancelled' });
      return;
    }
    res.status(500).json({ error: 'Failed to cancel invoice' });
  }
});
