import { Router } from 'express';
import { calculateInvoice } from '@billing/billing-engine';
import { pool, withTransaction } from '../db/pool';
import { AuthedRequest, requireAuth } from '../middleware/auth';
import { wsHub } from '../realtime/wsHub';

export const ordersRouter = Router();
ordersRouter.use(requireAuth);

ordersRouter.get('/tables', async (req: AuthedRequest, res) => {
  const result = await pool.query(
    `SELECT id, business_id AS "businessId", table_number AS "tableNumber",
            capacity, status, current_order_id AS "currentOrderId"
     FROM restaurant_tables
     WHERE business_id = $1
     ORDER BY LENGTH(table_number), table_number ASC`,
    [req.auth!.businessId]
  );
  res.json({ tables: result.rows });
});

ordersRouter.post('/tables', async (req: AuthedRequest, res) => {
  const { tableNumber, capacity = 4 } = req.body || {};
  if (!tableNumber) {
    res.status(400).json({ error: 'tableNumber is required' });
    return;
  }
  const result = await pool.query(
    `INSERT INTO restaurant_tables (business_id, table_number, capacity, status)
     VALUES ($1, $2, $3, 'available')
     ON CONFLICT (business_id, table_number) DO UPDATE SET capacity = EXCLUDED.capacity
     RETURNING id, business_id AS "businessId", table_number AS "tableNumber", capacity, status`,
    [req.auth!.businessId, String(tableNumber), Number(capacity)]
  );
  wsHub.broadcast({
    event: 'table.updated',
    businessId: req.auth!.businessId,
    data: result.rows[0],
    timestamp: new Date().toISOString(),
  });
  res.status(201).json({ table: result.rows[0] });
});

ordersRouter.get('/', async (req: AuthedRequest, res) => {
  const { status } = req.query;
  const params: unknown[] = [req.auth!.businessId];
  let where = `WHERE business_id = $1`;
  if (status && typeof status === 'string') {
    params.push(status);
    where += ` AND status = $2`;
  }
  const result = await pool.query(
    `SELECT id, business_id AS "businessId", order_number AS "orderNumber",
            order_type AS "orderType", table_number AS "tableNumber",
            customer_id AS "customerId", items_json AS items,
            grand_total::float AS "grandTotal", status, invoice_id AS "invoiceId",
            device_id AS "deviceId", created_at AS "createdAt", updated_at AS "updatedAt"
     FROM orders
     ${where}
     ORDER BY created_at DESC LIMIT 150`,
    params
  );
  res.json({ orders: result.rows });
});

ordersRouter.post('/', async (req: AuthedRequest, res) => {
  const { id, orderType, tableNumber, customerId, items, deviceId = 'web-pos' } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Order items are required' });
    return;
  }

  try {
    const order = await withTransaction(async (client) => {
      const bizRes = await client.query(
        `SELECT last_order_seq FROM businesses WHERE id = $1 FOR UPDATE`,
        [req.auth!.businessId]
      );
      const nextSeq = Number(bizRes.rows[0].last_order_seq) + 1;
      const orderNumber = `ORD-${String(nextSeq).padStart(5, '0')}`;
      await client.query(`UPDATE businesses SET last_order_seq = $1 WHERE id = $2`, [
        nextSeq,
        req.auth!.businessId,
      ]);

      const calc = calculateInvoice(items);
      const inserted = await client.query(
        `INSERT INTO orders (id, business_id, order_number, order_type, table_number, customer_id, items_json, grand_total, status, device_id)
         VALUES (COALESCE($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, 'pending', $9)
         RETURNING id, business_id AS "businessId", order_number AS "orderNumber",
                   order_type AS "orderType", table_number AS "tableNumber",
                   customer_id AS "customerId", items_json AS items,
                   grand_total::float AS "grandTotal", status, device_id AS "deviceId",
                   created_at AS "createdAt", updated_at AS "updatedAt"`,
        [
          id || null,
          req.auth!.businessId,
          orderNumber,
          orderType === 'takeaway' ? 'takeaway' : 'dine_in',
          tableNumber || null,
          customerId || null,
          JSON.stringify(calc.items),
          calc.grandTotal,
          deviceId,
        ]
      );
      const row = inserted.rows[0];

      if (orderType === 'dine_in' && tableNumber) {
        await client.query(
          `UPDATE restaurant_tables
           SET status = 'occupied', current_order_id = $1, updated_at = NOW()
           WHERE business_id = $2 AND table_number = $3`,
          [row.id, req.auth!.businessId, String(tableNumber)]
        );
      }
      return row;
    });

    wsHub.broadcast({
      event: 'order.updated',
      businessId: req.auth!.businessId,
      data: order,
      timestamp: new Date().toISOString(),
    });
    res.status(201).json({ order });
  } catch (err) {
    console.error('[orders/create]', err);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

ordersRouter.patch('/:id/status', async (req: AuthedRequest, res) => {
  const { status, invoiceId } = req.body || {};
  if (!['pending', 'preparing', 'ready', 'completed', 'cancelled'].includes(status)) {
    res.status(400).json({ error: 'Invalid order status' });
    return;
  }

  const result = await pool.query(
    `UPDATE orders
     SET status = $1, invoice_id = COALESCE($2, invoice_id), updated_at = NOW()
     WHERE id = $3 AND business_id = $4
     RETURNING id, business_id AS "businessId", order_number AS "orderNumber",
               order_type AS "orderType", table_number AS "tableNumber",
               items_json AS items, grand_total::float AS "grandTotal", status,
               invoice_id AS "invoiceId", created_at AS "createdAt", updated_at AS "updatedAt"`,
    [status, invoiceId || null, req.params.id, req.auth!.businessId]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }

  const order = result.rows[0];
  if ((status === 'completed' || status === 'cancelled') && order.tableNumber) {
    await pool.query(
      `UPDATE restaurant_tables
       SET status = 'available', current_order_id = NULL, updated_at = NOW()
       WHERE business_id = $1 AND table_number = $2`,
      [req.auth!.businessId, order.tableNumber]
    );
  }

  wsHub.broadcast({
    event: 'order.updated',
    businessId: req.auth!.businessId,
    data: order,
    timestamp: new Date().toISOString(),
  });
  res.json({ order });
});
