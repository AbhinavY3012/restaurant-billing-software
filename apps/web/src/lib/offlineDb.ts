import { openDB, type IDBPDatabase } from 'idb';
import type {
  Category,
  Customer,
  Invoice,
  PrinterConfig,
  Product,
  SyncOperationPayload,
} from '@billing/shared-types';

const DB_NAME = 'dineflow-pos-offline';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('products')) db.createObjectStore('products', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('categories')) db.createObjectStore('categories', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('customers')) db.createObjectStore('customers', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('invoices')) db.createObjectStore('invoices', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('printers')) db.createObjectStore('printers', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('syncQueue')) db.createObjectStore('syncQueue', { keyPath: 'operationId' });
      },
    });
  }
  return dbPromise;
}

export const offlineDb = {
  async saveProducts(items: Product[]) {
    const db = await getDb();
    const tx = db.transaction('products', 'readwrite');
    await tx.store.clear();
    for (const item of items) await tx.store.put(item);
    await tx.done;
  },
  async getProducts(): Promise<Product[]> {
    const db = await getDb();
    return db.getAll('products');
  },
  async saveCategories(items: Category[]) {
    const db = await getDb();
    const tx = db.transaction('categories', 'readwrite');
    await tx.store.clear();
    for (const item of items) await tx.store.put(item);
    await tx.done;
  },
  async getCategories(): Promise<Category[]> {
    const db = await getDb();
    return db.getAll('categories');
  },
  async saveCustomers(items: Customer[]) {
    const db = await getDb();
    const tx = db.transaction('customers', 'readwrite');
    await tx.store.clear();
    for (const item of items) await tx.store.put(item);
    await tx.done;
  },
  async getCustomers(): Promise<Customer[]> {
    const db = await getDb();
    return db.getAll('customers');
  },
  async putInvoice(invoice: Invoice) {
    const db = await getDb();
    await db.put('invoices', invoice);
  },
  async saveInvoices(items: Invoice[]) {
    const db = await getDb();
    const tx = db.transaction('invoices', 'readwrite');
    for (const item of items) await tx.store.put(item);
    await tx.done;
  },
  async getInvoices(): Promise<Invoice[]> {
    const db = await getDb();
    const all = (await db.getAll('invoices')) as Invoice[];
    return all.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },
  async enqueueSync(op: SyncOperationPayload) {
    const db = await getDb();
    await db.put('syncQueue', op);
  },
  async getPendingSync(): Promise<SyncOperationPayload[]> {
    const db = await getDb();
    return db.getAll('syncQueue');
  },
  async removeSyncOp(operationId: string) {
    const db = await getDb();
    await db.delete('syncQueue', operationId);
  },
  async savePrinters(items: PrinterConfig[]) {
    const db = await getDb();
    const tx = db.transaction('printers', 'readwrite');
    await tx.store.clear();
    for (const item of items) await tx.store.put(item);
    await tx.done;
  },
  async getPrinters(): Promise<PrinterConfig[]> {
    const db = await getDb();
    return db.getAll('printers');
  },
};
