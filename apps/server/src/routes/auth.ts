import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createManagerSchema, loginSchema, registerBusinessSchema, updateManagerSchema } from '@billing/validation';
import type { UserRole } from '@billing/shared-types';
import { pool, withTransaction } from '../db/pool';
import { env } from '../config/env';
import { AuthedRequest, requireAuth, requireRole } from '../middleware/auth';
import { logAudit } from '../services/audit';

export const authRouter = Router();

function signTokens(payload: { userId: string; businessId: string; role: UserRole; email: string }) {
  const accessToken = jwt.sign(payload, env.jwtSecret, { expiresIn: '2h' });
  const refreshToken = jwt.sign(payload, env.jwtRefreshSecret, { expiresIn: '30d' });
  return { accessToken, refreshToken };
}

authRouter.post('/register-business', async (req, res) => {
  const parsed = registerBusinessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const data = parsed.data;
  try {
    const result = await withTransaction(async (client) => {
      const existingUser = await client.query(`SELECT id FROM users WHERE email = $1`, [data.email.toLowerCase()]);
      if (existingUser.rows.length > 0) {
        throw new Error('EMAIL_EXISTS');
      }

      const bizRes = await client.query(
        `INSERT INTO businesses (name, address, phone, gstin)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [data.businessName, data.address, data.phone, data.gstin || null]
      );
      const business = bizRes.rows[0];

      await client.query(`INSERT INTO business_settings (business_id) VALUES ($1)`, [business.id]);

      const roleRes = await client.query(`SELECT id FROM roles WHERE name = 'owner'`);
      const roleId = roleRes.rows[0].id;
      const passwordHash = await bcrypt.hash(data.password, 10);

      const userRes = await client.query(
        `INSERT INTO users (business_id, role_id, name, email, password_hash)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, business_id, name, email, is_active, created_at`,
        [business.id, roleId, data.ownerName, data.email.toLowerCase(), passwordHash]
      );
      const user = userRes.rows[0];

      const tokens = signTokens({
        userId: user.id,
        businessId: business.id,
        role: 'owner',
        email: user.email,
      });

      const refreshHash = await bcrypt.hash(tokens.refreshToken, 8);
      await client.query(`UPDATE users SET refresh_token_hash = $1 WHERE id = $2`, [refreshHash, user.id]);

      await logAudit(client, {
        businessId: business.id,
        userId: user.id,
        action: 'business.registered',
        entityType: 'business',
        entityId: business.id,
      });

      return { business, user: { ...user, role: 'owner' as UserRole }, ...tokens };
    });

    res.status(201).json(result);
  } catch (err: any) {
    if (err.message === 'EMAIL_EXISTS') {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }
    res.status(500).json({ error: 'Failed to register business' });
  }
});

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { email, password, loginType } = parsed.data;
  try {
    const userRes = await pool.query(
      `SELECT u.*, r.name AS role_name, b.name AS business_name, b.address AS business_address,
              b.phone AS business_phone, b.gstin AS business_gstin, b.currency_symbol, b.invoice_prefix
       FROM users u
       JOIN roles r ON r.id = u.role_id
       JOIN businesses b ON b.id = u.business_id
       WHERE u.email = $1`,
      [email.toLowerCase()]
    );

    if (userRes.rows.length === 0) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const row = userRes.rows[0];
    const ok = await bcrypt.compare(password, row.password_hash);
    if (!ok) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!row.is_active) {
      res.status(403).json({ error: 'Your account is disabled by Admin. Please contact your administrator.' });
      return;
    }

    if (loginType === 'admin') {
      if (!['owner', 'admin'].includes(row.role_name)) {
        res.status(403).json({ error: 'Access denied. Only Admin/Owner accounts can access the Admin Panel.' });
        return;
      }
    } else {
      // Billing Software login: strictly restricted to active managers created in the Admin Panel
      if (row.role_name !== 'manager') {
        res.status(403).json({
          error: 'Access denied. Only active Manager accounts created from the Admin Panel can log in to the Billing Software.',
        });
        return;
      }
    }

    const tokens = signTokens({
      userId: row.id,
      businessId: row.business_id,
      role: row.role_name,
      email: row.email,
    });

    const refreshHash = await bcrypt.hash(tokens.refreshToken, 8);
    await pool.query(`UPDATE users SET refresh_token_hash = $1 WHERE id = $2`, [refreshHash, row.id]);

    res.json({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: {
        id: row.id,
        businessId: row.business_id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        hotelName: row.hotel_name,
        hotelLogo: row.hotel_logo,
        role: row.role_name,
        isActive: row.is_active,
        createdBy: row.created_by,
        createdAt: row.created_at,
      },
      business: {
        id: row.business_id,
        name: row.business_name,
        address: row.business_address,
        phone: row.business_phone,
        gstin: row.business_gstin,
        currencySymbol: row.currency_symbol,
        invoicePrefix: row.invoice_prefix,
      },
    });
  } catch (err) {
    console.error('[auth/login]', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

authRouter.post('/refresh', async (req, res) => {
  const { refreshToken } = req.body || {};
  if (!refreshToken) {
    res.status(400).json({ error: 'refreshToken is required' });
    return;
  }

  try {
    const decoded = jwt.verify(refreshToken, env.jwtRefreshSecret) as {
      userId: string;
      businessId: string;
      role: UserRole;
      email: string;
    };

    const userRes = await pool.query(
      `SELECT refresh_token_hash, is_active FROM users WHERE id = $1 AND business_id = $2`,
      [decoded.userId, decoded.businessId]
    );
    if (userRes.rows.length === 0 || !userRes.rows[0].is_active || !userRes.rows[0].refresh_token_hash) {
      res.status(401).json({ error: 'Session expired' });
      return;
    }

    const match = await bcrypt.compare(refreshToken, userRes.rows[0].refresh_token_hash);
    if (!match) {
      res.status(401).json({ error: 'Invalid refresh token' });
      return;
    }

    const tokens = signTokens({
      userId: decoded.userId,
      businessId: decoded.businessId,
      role: decoded.role,
      email: decoded.email,
    });
    const newHash = await bcrypt.hash(tokens.refreshToken, 8);
    await pool.query(`UPDATE users SET refresh_token_hash = $1 WHERE id = $2`, [newHash, decoded.userId]);

    res.json(tokens);
  } catch {
    res.status(401).json({ error: 'Invalid refresh token' });
  }
});

authRouter.get('/me', requireAuth, async (req: AuthedRequest, res) => {
  const { userId, businessId } = req.auth!;
  const userRes = await pool.query(
    `SELECT u.id, u.business_id, u.name, u.email, u.phone, u.hotel_name, u.hotel_logo, u.is_active, u.created_at, r.name AS role,
            b.name AS business_name, b.address AS business_address, b.phone AS business_phone,
            b.gstin AS business_gstin, b.currency_symbol, b.invoice_prefix
     FROM users u
     JOIN roles r ON r.id = u.role_id
     JOIN businesses b ON b.id = u.business_id
     WHERE u.id = $1 AND u.business_id = $2`,
    [userId, businessId]
  );
  if (userRes.rows.length === 0) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const row = userRes.rows[0];
  res.json({
    user: {
      id: row.id,
      businessId: row.business_id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      hotelName: row.hotel_name,
      hotelLogo: row.hotel_logo,
      role: row.role,
      isActive: row.is_active,
      createdAt: row.created_at,
    },
    business: {
      id: row.business_id,
      name: row.business_name,
      address: row.business_address,
      phone: row.business_phone,
      gstin: row.business_gstin,
      currencySymbol: row.currency_symbol,
      invoicePrefix: row.invoice_prefix,
    },
  });
});

authRouter.get('/staff', requireAuth, requireRole('owner', 'admin'), async (req: AuthedRequest, res) => {
  const result = await pool.query(
    `SELECT u.id, u.name, u.email, u.is_active, u.created_at, r.name AS role
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE u.business_id = $1
     ORDER BY u.created_at DESC`,
    [req.auth!.businessId]
  );
  res.json({ users: result.rows });
});

authRouter.post('/staff', requireAuth, requireRole('owner', 'admin'), async (req: AuthedRequest, res) => {
  const { name, email, password, role } = req.body || {};
  if (!name || !email || !password || !['admin', 'cashier', 'staff'].includes(role)) {
    res.status(400).json({ error: 'Invalid staff details' });
    return;
  }

  try {
    const roleRes = await pool.query(`SELECT id FROM roles WHERE name = $1`, [role]);
    const passwordHash = await bcrypt.hash(password, 10);
    const created = await pool.query(
      `INSERT INTO users (business_id, role_id, name, email, password_hash)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, email, is_active, created_at`,
      [req.auth!.businessId, roleRes.rows[0].id, name, String(email).toLowerCase(), passwordHash]
    );
    res.status(201).json({ user: { ...created.rows[0], role } });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Email already exists' });
      return;
    }
    res.status(500).json({ error: 'Failed to create staff user' });
  }
});

// Admin Panel: List all managers created for this business
authRouter.get('/managers', requireAuth, requireRole('owner', 'admin'), async (req: AuthedRequest, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id, u.business_id AS "businessId", u.name, u.email, u.phone,
              u.hotel_name AS "hotelName", u.hotel_logo AS "hotelLogo",
              r.name AS role, u.is_active AS "isActive", u.created_by AS "createdBy",
              creator.name AS "createdByName",
              u.created_at AS "createdAt", u.updated_at AS "updatedAt"
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN users creator ON creator.id = u.created_by
       WHERE u.business_id = $1 AND r.name = 'manager'
       ORDER BY u.created_at DESC`,
      [req.auth!.businessId]
    );
    res.json({ managers: result.rows });
  } catch (err) {
    console.error('[auth/managers GET]', err);
    res.status(500).json({ error: 'Failed to load manager accounts' });
  }
});

// Admin Panel: Create a new manager account
authRouter.post('/managers', requireAuth, requireRole('owner', 'admin'), async (req: AuthedRequest, res) => {
  const parsed = createManagerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { name, email, phone, hotelName, hotelLogo, password } = parsed.data;
  try {
    const roleRes = await pool.query(`SELECT id FROM roles WHERE name = 'manager'`);
    if (roleRes.rows.length === 0) {
      res.status(500).json({ error: 'Manager role not configured in database' });
      return;
    }

    const creatorRes = await pool.query(`SELECT id, name FROM users WHERE id = $1`, [req.auth!.userId]);
    const validCreatorId = creatorRes.rows[0]?.id ?? null;

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await pool.query(
      `INSERT INTO users (business_id, role_id, name, email, phone, hotel_name, hotel_logo, password_hash, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, business_id AS "businessId", name, email, phone,
                 hotel_name AS "hotelName", hotel_logo AS "hotelLogo",
                 is_active AS "isActive", created_by AS "createdBy",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [
        req.auth!.businessId,
        roleRes.rows[0].id,
        name.trim(),
        email.trim().toLowerCase(),
        phone ? phone.trim() : null,
        hotelName ? hotelName.trim() : null,
        hotelLogo ? hotelLogo.trim() : null,
        passwordHash,
        validCreatorId,
      ]
    );

    const manager = {
      ...created.rows[0],
      role: 'manager' as UserRole,
      createdByName: creatorRes.rows[0]?.name || 'Admin',
    };

    await logAudit(pool, {
      businessId: req.auth!.businessId,
      userId: validCreatorId,
      action: 'manager.created',
      entityType: 'user',
      entityId: manager.id,
      metadata: { email: manager.email, name: manager.name },
    });

    res.status(201).json({ manager });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'A user with this email already exists' });
      return;
    }
    console.error('[auth/managers POST]', err);
    res.status(500).json({ error: 'Failed to create manager account' });
  }
});

// Admin Panel: Update manager details, password, or active status
authRouter.patch('/managers/:id', requireAuth, requireRole('owner', 'admin'), async (req: AuthedRequest, res) => {
  const parsed = updateManagerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const id = String(req.params.id);
  const { name, phone, hotelName, hotelLogo, password, isActive } = parsed.data;

  try {
    const existing = await pool.query(
      `SELECT u.id FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1 AND u.business_id = $2 AND r.name = 'manager'`,
      [id, req.auth!.businessId]
    );
    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'Manager account not found' });
      return;
    }

    const updates: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (name !== undefined) {
      updates.push(`name = $${idx++}`);
      values.push(name.trim());
    }
    if (phone !== undefined) {
      updates.push(`phone = $${idx++}`);
      values.push(phone ? phone.trim() : null);
    }
    if (hotelName !== undefined) {
      updates.push(`hotel_name = $${idx++}`);
      values.push(hotelName ? hotelName.trim() : null);
    }
    if (hotelLogo !== undefined) {
      updates.push(`hotel_logo = $${idx++}`);
      values.push(hotelLogo ? hotelLogo.trim() : null);
    }
    if (password) {
      const passwordHash = await bcrypt.hash(password, 10);
      updates.push(`password_hash = $${idx++}`);
      values.push(passwordHash);
    }
    if (isActive !== undefined) {
      updates.push(`is_active = $${idx++}`);
      values.push(isActive);
      if (!isActive) {
        updates.push(`refresh_token_hash = NULL`);
      }
    }

    if (updates.length === 0) {
      res.status(400).json({ error: 'No fields to update' });
      return;
    }

    updates.push(`updated_at = NOW()`);
    values.push(id, req.auth!.businessId);

    const updatedRes = await pool.query(
      `UPDATE users
       SET ${updates.join(', ')}
       WHERE id = $${idx++} AND business_id = $${idx++}
       RETURNING id, business_id AS "businessId", name, email, phone,
                 hotel_name AS "hotelName", hotel_logo AS "hotelLogo",
                 is_active AS "isActive", created_by AS "createdBy",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      values
    );

    await logAudit(pool, {
      businessId: req.auth!.businessId,
      userId: req.auth!.userId,
      action: 'manager.updated',
      entityType: 'user',
      entityId: id,
      metadata: { isActive, updatedName: name },
    });

    res.json({ manager: { ...updatedRes.rows[0], role: 'manager' as UserRole } });
  } catch (err) {
    console.error('[auth/managers PATCH]', err);
    res.status(500).json({ error: 'Failed to update manager account' });
  }
});

// Admin Panel: Delete manager account
authRouter.delete('/managers/:id', requireAuth, requireRole('owner', 'admin'), async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  try {
    const deleted = await pool.query(
      `DELETE FROM users u
       USING roles r
       WHERE u.role_id = r.id AND u.id = $1 AND u.business_id = $2 AND r.name = 'manager'
       RETURNING u.id, u.email`,
      [id, req.auth!.businessId]
    );
    if (deleted.rows.length === 0) {
      res.status(404).json({ error: 'Manager account not found' });
      return;
    }

    await logAudit(pool, {
      businessId: req.auth!.businessId,
      userId: req.auth!.userId,
      action: 'manager.deleted',
      entityType: 'user',
      entityId: id,
      metadata: { email: deleted.rows[0].email },
    });

    res.json({ deletedId: id });
  } catch (err: any) {
    if (err.code === '23503') {
      res.status(409).json({
        error: 'This manager has existing billing records and cannot be deleted. Disable the account instead to block login.',
      });
      return;
    }
    console.error('[auth/managers DELETE]', err);
    res.status(500).json({ error: 'Failed to delete manager account' });
  }
});

// Admin Panel: Get full details & billing analytics for a specific manager
authRouter.get('/managers/:id/analytics', requireAuth, requireRole('owner', 'admin'), async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  try {
    const mgrRes = await pool.query(
      `SELECT u.id, u.business_id AS "businessId", u.name, u.email, u.phone,
              u.hotel_name AS "hotelName", u.hotel_logo AS "hotelLogo",
              r.name AS role, u.is_active AS "isActive", u.created_by AS "createdBy",
              creator.name AS "createdByName",
              u.created_at AS "createdAt", u.updated_at AS "updatedAt"
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN users creator ON creator.id = u.created_by
       WHERE u.id = $1 AND u.business_id = $2 AND r.name = 'manager'`,
      [id, req.auth!.businessId]
    );

    if (mgrRes.rows.length === 0) {
      res.status(404).json({ error: 'Manager account not found' });
      return;
    }

    const [summaryRes, todayRes, paymentRes, recentRes] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS "totalBills",
                COUNT(*) FILTER (WHERE status = 'paid')::int AS "paidBills",
                COUNT(*) FILTER (WHERE status = 'cancelled')::int AS "cancelledBills",
                COALESCE(SUM(grand_total) FILTER (WHERE status = 'paid'), 0)::float AS "totalRevenue"
         FROM invoices
         WHERE business_id = $1 AND cashier_id = $2`,
        [req.auth!.businessId, id]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS "todaysBills",
                COALESCE(SUM(grand_total), 0)::float AS "todaysSales"
         FROM invoices
         WHERE business_id = $1 AND cashier_id = $2 AND status = 'paid' AND created_at >= CURRENT_DATE`,
        [req.auth!.businessId, id]
      ),
      pool.query(
        `SELECT payment_method AS method,
                COUNT(*)::int AS bills,
                COALESCE(SUM(grand_total), 0)::float AS total
         FROM invoices
         WHERE business_id = $1 AND cashier_id = $2 AND status = 'paid'
         GROUP BY payment_method
         ORDER BY total DESC`,
        [req.auth!.businessId, id]
      ),
      pool.query(
        `SELECT id, invoice_number AS "invoiceNumber", order_type AS "orderType",
                table_number AS "tableNumber", grand_total::float AS "grandTotal",
                payment_method AS "paymentMethod", status, created_at AS "createdAt"
         FROM invoices
         WHERE business_id = $1 AND cashier_id = $2
         ORDER BY created_at DESC
         LIMIT 10`,
        [req.auth!.businessId, id]
      ),
    ]);

    const s = summaryRes.rows[0];
    const t = todayRes.rows[0];
    const averageBillValue = s.paidBills > 0 ? Number((s.totalRevenue / s.paidBills).toFixed(2)) : 0;

    res.json({
      manager: mgrRes.rows[0],
      summary: {
        totalBills: s.totalBills,
        paidBills: s.paidBills,
        cancelledBills: s.cancelledBills,
        totalRevenue: s.totalRevenue,
        todaysBills: t.todaysBills,
        todaysSales: t.todaysSales,
        averageBillValue,
      },
      byPaymentMethod: paymentRes.rows,
      recentInvoices: recentRes.rows,
    });
  } catch (err) {
    console.error('[auth/managers/:id/analytics]', err);
    res.status(500).json({ error: 'Failed to load manager analytics' });
  }
});
