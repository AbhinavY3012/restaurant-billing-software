import { Router } from 'express';
import { customerSchema } from '@billing/validation';
import { pool } from '../db/pool';
import { AuthedRequest, requireAuth } from '../middleware/auth';
import { wsHub } from '../realtime/wsHub';

export const customersRouter = Router();
customersRouter.use(requireAuth);

customersRouter.get('/', async (req: AuthedRequest, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const params: unknown[] = [req.auth!.businessId];
  let where = `WHERE business_id = $1`;
  if (search) {
    params.push(`%${search}%`);
    where += ` AND (name ILIKE $2 OR mobile ILIKE $2)`;
  }

  const result = await pool.query(
    `SELECT id, business_id AS "businessId", name, mobile, email, address,
            total_spent::float AS "totalSpent", visit_count AS "visitCount",
            created_at AS "createdAt", updated_at AS "updatedAt"
     FROM customers
     ${where}
     ORDER BY updated_at DESC`,
    params
  );
  res.json({ customers: result.rows });
});

customersRouter.post('/', async (req: AuthedRequest, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  try {
    const result = await pool.query(
      `INSERT INTO customers (business_id, name, mobile, email, address)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, business_id AS "businessId", name, mobile, email, address,
                 total_spent::float AS "totalSpent", visit_count AS "visitCount",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [req.auth!.businessId, d.name, d.mobile, d.email || null, d.address || null]
    );
    const customer = result.rows[0];
    wsHub.broadcast({
      event: 'customer.updated',
      businessId: req.auth!.businessId,
      data: customer,
      timestamp: new Date().toISOString(),
    });
    res.status(201).json({ customer });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Customer with this mobile number already exists' });
      return;
    }
    res.status(500).json({ error: 'Failed to create customer' });
  }
});

customersRouter.get('/:id/history', async (req: AuthedRequest, res) => {
  const custRes = await pool.query(
    `SELECT id, business_id AS "businessId", name, mobile, email, address,
            total_spent::float AS "totalSpent", visit_count AS "visitCount",
            created_at AS "createdAt", updated_at AS "updatedAt"
     FROM customers
     WHERE id = $1 AND business_id = $2`,
    [req.params.id, req.auth!.businessId]
  );
  if (custRes.rows.length === 0) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }

  const invRes = await pool.query(
    `SELECT id, invoice_number AS "invoiceNumber", order_type AS "orderType",
            table_number AS "tableNumber", grand_total::float AS "grandTotal",
            payment_method AS "paymentMethod", status, created_at AS "createdAt"
     FROM invoices
     WHERE customer_id = $1 AND business_id = $2
     ORDER BY created_at DESC`,
    [req.params.id, req.auth!.businessId]
  );

  res.json({ customer: custRes.rows[0], invoices: invRes.rows });
});
