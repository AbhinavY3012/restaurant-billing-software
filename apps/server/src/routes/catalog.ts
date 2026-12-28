import { Router } from 'express';
import { categorySchema, productSchema } from '@billing/validation';
import { pool } from '../db/pool';
import { AuthedRequest, requireAuth, requireRole } from '../middleware/auth';
import { wsHub } from '../realtime/wsHub';

export const catalogRouter = Router();
catalogRouter.use(requireAuth);

// ── Categories ───────────────────────────────────────────────────────────────
catalogRouter.get('/categories', async (req: AuthedRequest, res) => {
  const result = await pool.query(
    `SELECT id, business_id AS "businessId", name, description, sort_order AS "sortOrder",
            is_active AS "isActive", updated_at AS "updatedAt"
     FROM categories
     WHERE business_id = $1
     ORDER BY sort_order ASC, name ASC`,
    [req.auth!.businessId]
  );
  res.json({ categories: result.rows });
});

catalogRouter.post('/categories', requireRole('owner', 'admin', 'manager'), async (req: AuthedRequest, res) => {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { name, description, sortOrder, isActive } = parsed.data;
  try {
    const result = await pool.query(
      `INSERT INTO categories (business_id, name, description, sort_order, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, business_id AS "businessId", name, description, sort_order AS "sortOrder",
                 is_active AS "isActive", updated_at AS "updatedAt"`,
      [req.auth!.businessId, name, description || null, sortOrder, isActive]
    );
    const category = result.rows[0];
    wsHub.broadcast({
      event: 'category.updated',
      businessId: req.auth!.businessId,
      data: category,
      timestamp: new Date().toISOString(),
    });
    res.status(201).json({ category });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Category name already exists' });
      return;
    }
    res.status(500).json({ error: 'Failed to create category' });
  }
});

catalogRouter.put('/categories/:id', requireRole('owner', 'admin', 'manager'), async (req: AuthedRequest, res) => {
  const parsed = categorySchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const result = await pool.query(
    `UPDATE categories
     SET name = COALESCE($1, name),
         description = COALESCE($2, description),
         sort_order = COALESCE($3, sort_order),
         is_active = COALESCE($4, is_active),
         updated_at = NOW()
     WHERE id = $5 AND business_id = $6
     RETURNING id, business_id AS "businessId", name, description, sort_order AS "sortOrder",
               is_active AS "isActive", updated_at AS "updatedAt"`,
    [d.name ?? null, d.description ?? null, d.sortOrder ?? null, d.isActive ?? null, req.params.id, req.auth!.businessId]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Category not found' });
    return;
  }
  const category = result.rows[0];
  wsHub.broadcast({
    event: 'category.updated',
    businessId: req.auth!.businessId,
    data: category,
    timestamp: new Date().toISOString(),
  });
  res.json({ category });
});

catalogRouter.delete('/categories/:id', requireRole('owner', 'admin', 'manager'), async (req: AuthedRequest, res) => {
  try {
    const result = await pool.query(
      `DELETE FROM categories WHERE id = $1 AND business_id = $2 RETURNING id`,
      [req.params.id, req.auth!.businessId]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Category not found' });
      return;
    }
    res.json({ ok: true });
  } catch {
    res.status(409).json({ error: 'Cannot delete category with existing products' });
  }
});

// ── Products ─────────────────────────────────────────────────────────────────
catalogRouter.get('/products', async (req: AuthedRequest, res) => {
  const { search, categoryId } = req.query;
  const params: unknown[] = [req.auth!.businessId];
  let where = `WHERE business_id = $1`;

  if (categoryId && typeof categoryId === 'string') {
    params.push(categoryId);
    where += ` AND category_id = $${params.length}`;
  }
  if (search && typeof search === 'string') {
    params.push(`%${search.trim()}%`);
    where += ` AND name ILIKE $${params.length}`;
  }

  const result = await pool.query(
    `SELECT id, business_id AS "businessId", category_id AS "categoryId", name,
            image_url AS "imageUrl", price::float AS price, gst_percent::float AS "gstPercent",
            stock, is_active AS "isActive", updated_at AS "updatedAt"
     FROM products
     ${where}
     ORDER BY name ASC`,
    params
  );
  res.json({ products: result.rows });
});

catalogRouter.post('/products', requireRole('owner', 'admin', 'manager'), async (req: AuthedRequest, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const result = await pool.query(
    `INSERT INTO products (business_id, category_id, name, image_url, price, gst_percent, stock, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, business_id AS "businessId", category_id AS "categoryId", name,
               image_url AS "imageUrl", price::float AS price, gst_percent::float AS "gstPercent",
               stock, is_active AS "isActive", updated_at AS "updatedAt"`,
    [req.auth!.businessId, d.categoryId, d.name, d.imageUrl || null, d.price, d.gstPercent, d.stock, d.isActive]
  );
  const product = result.rows[0];
  wsHub.broadcast({
    event: 'product.updated',
    businessId: req.auth!.businessId,
    data: product,
    timestamp: new Date().toISOString(),
  });
  res.status(201).json({ product });
});

catalogRouter.put('/products/:id', requireRole('owner', 'admin', 'manager'), async (req: AuthedRequest, res) => {
  const parsed = productSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const result = await pool.query(
    `UPDATE products
     SET category_id = COALESCE($1, category_id),
         name = COALESCE($2, name),
         image_url = COALESCE($3, image_url),
         price = COALESCE($4, price),
         gst_percent = COALESCE($5, gst_percent),
         stock = COALESCE($6, stock),
         is_active = COALESCE($7, is_active),
         updated_at = NOW()
     WHERE id = $8 AND business_id = $9
     RETURNING id, business_id AS "businessId", category_id AS "categoryId", name,
               image_url AS "imageUrl", price::float AS price, gst_percent::float AS "gstPercent",
               stock, is_active AS "isActive", updated_at AS "updatedAt"`,
    [
      d.categoryId ?? null,
      d.name ?? null,
      d.imageUrl ?? null,
      d.price ?? null,
      d.gstPercent ?? null,
      d.stock ?? null,
      d.isActive ?? null,
      req.params.id,
      req.auth!.businessId,
    ]
  );

  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }
  const product = result.rows[0];
  wsHub.broadcast({
    event: 'product.updated',
    businessId: req.auth!.businessId,
    data: product,
    timestamp: new Date().toISOString(),
  });
  res.json({ product });
});

catalogRouter.delete('/products/:id', requireRole('owner', 'admin', 'manager'), async (req: AuthedRequest, res) => {
  const result = await pool.query(
    `DELETE FROM products WHERE id = $1 AND business_id = $2 RETURNING id`,
    [req.params.id, req.auth!.businessId]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }
  wsHub.broadcast({
    event: 'product.updated',
    businessId: req.auth!.businessId,
    data: { id: req.params.id, deleted: true },
    timestamp: new Date().toISOString(),
  });
  res.json({ ok: true });
});
