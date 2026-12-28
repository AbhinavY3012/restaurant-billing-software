import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { Pool } from 'pg';
import type { PGlite } from '@electric-sql/pglite';
import { env } from '../config/env';

export interface Queryable {
  query: (text: string, params?: any[]) => Promise<{ rows: any[]; rowCount: number | null }>;
}

let pgPool: Pool | null = null;
let pgliteDb: PGlite | null = null;
let initialized = false;

async function ensureSchemaAndSeed(db: Queryable, isPglite: boolean): Promise<void> {
  const tableCheck = await db.query(
    `SELECT to_regclass('public.businesses') AS tbl`
  );

  if (!tableCheck.rows[0]?.tbl) {
    const migrationsDir = path.resolve(__dirname, '../../../../database/migrations');
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      let sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
      if (isPglite) {
        sql = sql.replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/gi, '');
        await pgliteDb!.exec(sql);
      } else {
        await db.query(sql);
      }
    }
    console.log('[db] Applied initial PostgreSQL schema.');
  }

  // Ensure manager role & user tracking columns exist on already-initialized databases
  const managerRoleSql = `
    ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_name_check;
    ALTER TABLE roles ADD CONSTRAINT roles_name_check CHECK (name IN ('owner', 'admin', 'manager', 'cashier', 'staff'));
    INSERT INTO roles (name, description) VALUES
      ('manager', 'Billing software manager created by admin with full POS billing access')
    ON CONFLICT (name) DO NOTHING;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(20);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS hotel_name VARCHAR(120);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS hotel_logo TEXT;
  `;
  if (isPglite) {
    await pgliteDb!.exec(managerRoleSql);
  } else {
    await db.query(managerRoleSql);
  }

  // Ensure demo owner & catalog exist if businesses table is empty
  const bizCount = await db.query(`SELECT COUNT(*)::int AS cnt FROM businesses`);
  if (Number(bizCount.rows[0]?.cnt || 0) === 0) {
    const businessId = '00000000-0000-0000-0000-000000000001';
    const passwordHash = await bcrypt.hash('Admin@123', 10);

    await db.query(
      `INSERT INTO businesses (id, name, address, phone, gstin, currency_symbol, invoice_prefix)
       VALUES ($1, 'Hotel Royal POS', '123 Gourmet Street, Mumbai', '+91 98765 43210', '27AAAAA1111A1Z1', '₹', 'HR')
       ON CONFLICT (id) DO NOTHING`,
      [businessId]
    );
    await db.query(
      `INSERT INTO business_settings (business_id, default_gst_percent, enable_round_off, receipt_footer, default_paper_width)
       VALUES ($1, 5.00, TRUE, 'Thank you for dining with Hotel Royal!', 80)
       ON CONFLICT (business_id) DO NOTHING`,
      [businessId]
    );
    const ownerRole = await db.query(`SELECT id FROM roles WHERE name = 'owner'`);
    const roleId = ownerRole.rows[0].id;
    await db.query(
      `INSERT INTO users (business_id, role_id, name, email, password_hash)
       VALUES ($1, $2, 'Hotel Royal Owner', 'owner@hotelroyal.com', $3)
       ON CONFLICT (email) DO NOTHING`,
      [businessId, roleId, passwordHash]
    );

    const categories = [
      { name: 'Starters', sortOrder: 1 },
      { name: 'Main Course', sortOrder: 2 },
      { name: 'Breads & Rice', sortOrder: 3 },
      { name: 'Beverages & Desserts', sortOrder: 4 },
    ];
    const categoryIds: Record<string, string> = {};
    for (const c of categories) {
      const res = await db.query(
        `INSERT INTO categories (business_id, name, sort_order)
         VALUES ($1, $2, $3)
         ON CONFLICT (business_id, name) DO UPDATE SET sort_order = EXCLUDED.sort_order
         RETURNING id`,
        [businessId, c.name, c.sortOrder]
      );
      categoryIds[c.name] = res.rows[0].id;
    }

    const products = [
      { cat: 'Starters', name: 'Paneer Tikka', price: 280, gst: 5, stock: 40 },
      { cat: 'Starters', name: 'Chicken Tikka', price: 350, gst: 5, stock: 35 },
      { cat: 'Main Course', name: 'Butter Chicken', price: 380, gst: 5, stock: 30 },
      { cat: 'Main Course', name: 'Dal Makhani', price: 220, gst: 5, stock: 50 },
      { cat: 'Main Course', name: 'Palak Paneer', price: 240, gst: 5, stock: 45 },
      { cat: 'Breads & Rice', name: 'Butter Roti', price: 30, gst: 5, stock: 200 },
      { cat: 'Breads & Rice', name: 'Chicken Biryani', price: 350, gst: 5, stock: 40 },
      { cat: 'Beverages & Desserts', name: 'Gulab Jamun', price: 80, gst: 5, stock: 80 },
      { cat: 'Beverages & Desserts', name: 'Masala Chaas', price: 60, gst: 5, stock: 100 },
    ];
    for (const p of products) {
      await db.query(
        `INSERT INTO products (business_id, category_id, name, price, gst_percent, stock)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [businessId, categoryIds[p.cat], p.name, p.price, p.gst, p.stock]
      );
    }

    for (let t = 1; t <= 12; t++) {
      await db.query(
        `INSERT INTO restaurant_tables (business_id, table_number, capacity, status)
         VALUES ($1, $2, 4, 'available')
         ON CONFLICT (business_id, table_number) DO NOTHING`,
        [businessId, String(t)]
      );
    }
    console.log('[db] Seeded demo account (owner@hotelroyal.com / Admin@123), catalog & 12 tables.');
  }
}

export async function initDatabase(): Promise<void> {
  if (initialized) return;

  // 1. Try connecting to external PostgreSQL first
  const hasExternalUrl = Boolean(process.env.BILLING_DATABASE_URL);
  const isLocalDb =
    env.databaseUrl.includes('localhost') || env.databaseUrl.includes('127.0.0.1');
  const useSsl =
    process.env.BILLING_DB_SSL === 'true' ||
    (!isLocalDb && hasExternalUrl);

  const candidate = new Pool({
    connectionString: env.databaseUrl,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: hasExternalUrl ? 15000 : 2000,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  try {
    await candidate.query('SELECT 1');
    pgPool = candidate;
    await ensureSchemaAndSeed(pgPool, false);
    initialized = true;
    console.log('[db] Connected to external PostgreSQL.');
    return;
  } catch (err) {
    await candidate.end().catch(() => undefined);
    const reason = err instanceof Error ? err.message : String(err);
    if (process.env.RENDER === 'true' || hasExternalUrl) {
      throw new Error(
        `External PostgreSQL connection failed (${reason}). On Render, ensure BILLING_DATABASE_URL is set to your Render PostgreSQL Internal Database URL (embedded PGlite is skipped to stay within 512MB RAM).`
      );
    }
    console.log(`[db] External PostgreSQL unreachable (${reason}); starting embedded PGlite PostgreSQL...`);
  }

  // 2. Fallback to embedded persistent PGlite PostgreSQL (local dev only)
  const { PGlite: PGliteClass } = await import('@electric-sql/pglite');
  const dataDir = path.resolve(__dirname, '../../../../.billing-pgdata');
  fs.mkdirSync(dataDir, { recursive: true });
  pgliteDb = new PGliteClass(dataDir);
  await pgliteDb.waitReady;

  const adapter: Queryable = {
    query: async (text: string, params?: any[]) => {
      const res = await pgliteDb!.query(text, params);
      return { rows: res.rows as any[], rowCount: res.affectedRows ?? res.rows.length };
    },
  };

  await ensureSchemaAndSeed(adapter, true);
  initialized = true;
  console.log(`[db] Embedded PGlite PostgreSQL ready at ${dataDir}`);
}

export const pool: Queryable = {
  async query(text: string, params?: any[]) {
    if (!initialized) await initDatabase();
    if (pgPool) {
      const res = await pgPool.query(text, params);
      return { rows: res.rows, rowCount: res.rowCount };
    }
    const res = await pgliteDb!.query(text, params);
    return { rows: res.rows as any[], rowCount: res.affectedRows ?? res.rows.length };
  },
};

export async function withTransaction<T>(fn: (client: Queryable) => Promise<T>): Promise<T> {
  if (!initialized) await initDatabase();

  if (pgPool) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return pgliteDb!.transaction(async (tx) => {
    const txAdapter: Queryable = {
      query: async (text: string, params?: any[]) => {
        const res = await tx.query(text, params);
        return { rows: res.rows as any[], rowCount: res.affectedRows ?? res.rows.length };
      },
    };
    return fn(txAdapter);
  });
}
