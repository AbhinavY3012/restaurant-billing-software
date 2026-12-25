import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { loginSchema, registerBusinessSchema } from '@billing/validation';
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

  const { email, password } = parsed.data;
  try {
    const userRes = await pool.query(
      `SELECT u.*, r.name AS role_name, b.name AS business_name, b.address AS business_address,
              b.phone AS business_phone, b.gstin AS business_gstin, b.currency_symbol, b.invoice_prefix
       FROM users u
       JOIN roles r ON r.id = u.role_id
       JOIN businesses b ON b.id = u.business_id
       WHERE u.email = $1 AND u.is_active = TRUE`,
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
        role: row.role_name,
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
    `SELECT u.id, u.business_id, u.name, u.email, u.is_active, u.created_at, r.name AS role,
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
