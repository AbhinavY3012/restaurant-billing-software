import SQLite from 'react-native-sqlite-storage';
import type { Category, Customer, Invoice, PrinterConfig, Product, SyncOperationPayload } from '@billing/shared-types';

SQLite.enablePromise(true);

let dbInstance: any = null;

async function getDb(): Promise<any> {
  if (dbInstance) return dbInstance;
  dbInstance = await SQLite.openDatabase({ name: 'dineflow_pos.db', location: 'default' });
  await dbInstance.executeSql(`
    CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  `);
  await dbInstance.executeSql(`
    CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  `);
  await dbInstance.executeSql(`
    CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  `);
  await dbInstance.executeSql(`
    CREATE TABLE IF NOT EXISTS invoices (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, json TEXT NOT NULL);
  `);
  await dbInstance.executeSql(`
    CREATE TABLE IF NOT EXISTS printers (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  `);
  await dbInstance.executeSql(`
    CREATE TABLE IF NOT EXISTS sync_queue (operation_id TEXT PRIMARY KEY, created_at TEXT NOT NULL, json TEXT NOT NULL);
  `);
  return dbInstance;
}

export const mobileSqliteStore = {
  async saveAll(table: 'categories' | 'products' | 'customers' | 'printers', items: { id: string }[]) {
    const db = await getDb();
    await db.transaction(async (tx: any) => {
      await tx.executeSql(`DELETE FROM ${table}`);
      for (const item of items) {
        await tx.executeSql(`INSERT INTO ${table} (id, json) VALUES (?, ?)`, [item.id, JSON.stringify(item)]);
      }
    });
  },
  async getAll<T>(table: 'categories' | 'products' | 'customers' | 'printers'): Promise<T[]> {
    const db = await getDb();
    const [res] = await db.executeSql(`SELECT json FROM ${table}`);
    const out: T[] = [];
    for (let i = 0; i < res.rows.length; i++) {
      out.push(JSON.parse(res.rows.item(i).json));
    }
    return out;
  },
  async putInvoice(invoice: Invoice) {
    const db = await getDb();
    await db.executeSql(
      `INSERT OR REPLACE INTO invoices (id, created_at, json) VALUES (?, ?, ?)`,
      [invoice.id, invoice.createdAt, JSON.stringify(invoice)]
    );
  },
  async getInvoices(): Promise<Invoice[]> {
    const db = await getDb();
    const [res] = await db.executeSql(`SELECT json FROM invoices ORDER BY created_at DESC LIMIT 200`);
    const out: Invoice[] = [];
    for (let i = 0; i < res.rows.length; i++) {
      out.push(JSON.parse(res.rows.item(i).json));
    }
    return out;
  },
  async enqueueSync(op: SyncOperationPayload) {
    const db = await getDb();
    await db.executeSql(
      `INSERT OR REPLACE INTO sync_queue (operation_id, created_at, json) VALUES (?, ?, ?)`,
      [op.operationId, op.clientTimestamp, JSON.stringify(op)]
    );
  },
  async getPendingSync(): Promise<SyncOperationPayload[]> {
    const db = await getDb();
    const [res] = await db.executeSql(`SELECT json FROM sync_queue ORDER BY created_at ASC`);
    const out: SyncOperationPayload[] = [];
    for (let i = 0; i < res.rows.length; i++) {
      out.push(JSON.parse(res.rows.item(i).json));
    }
    return out;
  },
  async removeSyncOp(operationId: string) {
    const db = await getDb();
    await db.executeSql(`DELETE FROM sync_queue WHERE operation_id = ?`, [operationId]);
  },
};
export type { Category, Customer, PrinterConfig, Product };
