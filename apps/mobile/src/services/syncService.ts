import NetInfo from '@react-native-community/netinfo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { calculateInvoice } from '@billing/billing-engine';
import type { CartItemInput, Invoice, OrderType, PaymentMethod, SyncOperationPayload } from '@billing/shared-types';
import { mobileSqliteStore } from '../db/sqliteStore';

const API_URL = 'http://10.0.2.2:4100'; // Override with your LAN/Production server URL in Settings

export async function getAuthToken(): Promise<string | null> {
  return AsyncStorage.getItem('billing_access_token');
}

export async function syncWithServer(): Promise<void> {
  const net = await NetInfo.fetch();
  if (!net.isConnected) return;

  const token = await getAuthToken();
  if (!token) return;

  const pending = await mobileSqliteStore.getPendingSync();
  if (pending.length > 0) {
    const deviceId = (await AsyncStorage.getItem('billing_device_id')) || 'mobile-pos';
    const res = await fetch(`${API_URL}/api/v1/sync/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ deviceId, operations: pending }),
    });
    if (res.ok) {
      const data = await res.json();
      for (const r of data.results || []) {
        if (r.status === 'applied' || r.status === 'duplicate_ignored') {
          await mobileSqliteStore.removeSyncOp(r.operationId);
          if (r.invoice) await mobileSqliteStore.putInvoice(r.invoice);
        }
      }
    }
  }

  const pullRes = await fetch(`${API_URL}/api/v1/sync/pull`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (pullRes.ok) {
    const pull = await pullRes.json();
    await mobileSqliteStore.saveAll('categories', pull.categories || []);
    await mobileSqliteStore.saveAll('products', pull.products || []);
    await mobileSqliteStore.saveAll('customers', pull.customers || []);
  }
}

export async function createMobileInvoice(params: {
  businessId: string;
  cashierId: string;
  items: CartItemInput[];
  orderType: OrderType;
  tableNumber?: string | null;
  paymentMethod: PaymentMethod;
  billDiscountPercent?: number;
}): Promise<Invoice> {
  const id = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  const nowIso = new Date().toISOString();
  const deviceId = (await AsyncStorage.getItem('billing_device_id')) || 'mobile-pos';
  const calc = calculateInvoice(params.items, {
    billDiscountPercent: params.billDiscountPercent || 0,
    enableRoundOff: true,
  });

  const localInvoice: Invoice = {
    id,
    businessId: params.businessId,
    invoiceNumber: `MOB-${Date.now().toString().slice(-5)}`,
    orderType: params.orderType,
    tableNumber: params.tableNumber || null,
    items: calc.items,
    subtotal: calc.subtotal,
    discountAmount: calc.totalDiscount,
    billDiscountPercent: params.billDiscountPercent || 0,
    cgstAmount: calc.cgstTotal,
    sgstAmount: calc.sgstTotal,
    gstAmount: calc.gstTotal,
    roundOff: calc.roundOff,
    grandTotal: calc.grandTotal,
    paymentMethod: params.paymentMethod,
    status: 'paid',
    cashierId: params.cashierId,
    deviceId,
    syncStatus: 'pending',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await mobileSqliteStore.putInvoice(localInvoice);

  const syncOp: SyncOperationPayload = {
    operationId: id,
    entityType: 'invoice',
    action: 'create',
    payload: {
      id,
      orderType: params.orderType,
      tableNumber: params.tableNumber || null,
      items: params.items,
      billDiscountPercent: params.billDiscountPercent || 0,
      paymentMethod: params.paymentMethod,
      deviceId,
      createdAt: nowIso,
    },
    clientTimestamp: nowIso,
    deviceId,
  };
  await mobileSqliteStore.enqueueSync(syncOp);

  await syncWithServer().catch(() => undefined);
  return localInvoice;
}
