import { create } from 'zustand';
import { calculateInvoice } from '@billing/billing-engine';
import type {
  Business,
  CartItemInput,
  Category,
  Customer,
  DashboardSummary,
  Invoice,
  OrderRecord,
  OrderType,
  PaymentMethod,
  PrinterConfig,
  Product,
  RestaurantTable,
  SyncOperationPayload,
  User,
} from '@billing/shared-types';
import { apiFetch, getWsUrl } from '../lib/apiClient';
import { offlineDb } from '../lib/offlineDb';

const AUTH_STORAGE_KEY = 'dineflow_pos_auth_v1';
const DEVICE_ID_KEY = 'dineflow_pos_device_id';

function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = `web-${crypto.randomUUID()}`;
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

interface PosState {
  token: string | null;
  refreshToken: string | null;
  user: User | null;
  business: Business | null;
  darkMode: boolean;
  isOnline: boolean;
  pendingSyncCount: number;

  categories: Category[];
  products: Product[];
  customers: Customer[];
  tables: RestaurantTable[];
  orders: OrderRecord[];
  invoices: Invoice[];
  printers: PrinterConfig[];
  dashboard: DashboardSummary | null;

  // Cart State
  cart: CartItemInput[];
  orderType: OrderType;
  tableNumber: string;
  selectedCustomer: Customer | null;
  billDiscountPercent: number;
  billDiscountAmount: number;
  paymentMethod: PaymentMethod;

  initFromStorage: () => Promise<void>;
  toggleDarkMode: () => void;
  login: (email: string, password: string) => Promise<void>;
  registerBusiness: (payload: Record<string, string>) => Promise<void>;
  logout: () => void;

  syncAll: () => Promise<void>;
  flushOfflineQueue: () => Promise<void>;
  connectWebSocket: () => () => void;

  // Cart Actions
  addToCart: (product: Product) => void;
  updateCartQty: (productId: string, delta: number) => void;
  setItemDiscount: (productId: string, discountPercent: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  setOrderType: (type: OrderType) => void;
  setTableNumber: (num: string) => void;
  setSelectedCustomer: (customer: Customer | null) => void;
  setBillDiscountPercent: (pct: number) => void;
  setPaymentMethod: (method: PaymentMethod) => void;

  generateInvoice: () => Promise<Invoice>;
}

export const usePosStore = create<PosState>((set, get) => ({
  token: null,
  refreshToken: null,
  user: null,
  business: null,
  darkMode: localStorage.getItem('dineflow_pos_dark') === 'true',
  isOnline: navigator.onLine,
  pendingSyncCount: 0,

  categories: [],
  products: [],
  customers: [],
  tables: [],
  orders: [],
  invoices: [],
  printers: [],
  dashboard: null,

  cart: [],
  orderType: 'dine_in',
  tableNumber: '1',
  selectedCustomer: null,
  billDiscountPercent: 0,
  billDiscountAmount: 0,
  paymentMethod: 'cash',

  toggleDarkMode: () => {
    const next = !get().darkMode;
    localStorage.setItem('dineflow_pos_dark', String(next));
    document.documentElement.classList.toggle('dark', next);
    set({ darkMode: next });
  },

  initFromStorage: async () => {
    document.documentElement.classList.toggle('dark', get().darkMode);

    window.addEventListener('online', () => {
      set({ isOnline: true });
      get().flushOfflineQueue();
    });
    window.addEventListener('offline', () => set({ isOnline: false }));

    const saved = localStorage.getItem(AUTH_STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        set({
          token: parsed.accessToken,
          refreshToken: parsed.refreshToken,
          user: parsed.user,
          business: parsed.business,
        });
      } catch { /* ignore */ }
    }

    // Load cached offline data immediately
    const [categories, products, customers, invoices, printers, pending] = await Promise.all([
      offlineDb.getCategories(),
      offlineDb.getProducts(),
      offlineDb.getCustomers(),
      offlineDb.getInvoices(),
      offlineDb.getPrinters(),
      offlineDb.getPendingSync(),
    ]);
    set({
      categories,
      products,
      customers,
      invoices,
      printers,
      pendingSyncCount: pending.length,
    });

    if (get().token && navigator.onLine) {
      await get().flushOfflineQueue();
      await get().syncAll();
    }
  },

  login: async (email, password) => {
    const data = await apiFetch<any>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(data));
    set({
      token: data.accessToken,
      refreshToken: data.refreshToken,
      user: data.user,
      business: data.business,
    });
    await get().syncAll();
  },

  registerBusiness: async (payload) => {
    const data = await apiFetch<any>('/api/v1/auth/register-business', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(data));
    set({
      token: data.accessToken,
      refreshToken: data.refreshToken,
      user: data.user,
      business: data.business,
    });
    await get().syncAll();
  },

  logout: () => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    set({ token: null, refreshToken: null, user: null, business: null });
  },

  syncAll: async () => {
    const token = get().token;
    if (!token || !navigator.onLine) return;

    try {
      const [pull, dash, ordRes, prnRes] = await Promise.all([
        apiFetch<any>('/api/v1/sync/pull', {}, token),
        apiFetch<DashboardSummary>('/api/v1/reports/dashboard', {}, token),
        apiFetch<{ orders: OrderRecord[] }>('/api/v1/orders', {}, token),
        apiFetch<{ printers: PrinterConfig[] }>('/api/v1/printers', {}, token),
      ]);

      await Promise.all([
        offlineDb.saveCategories(pull.categories || []),
        offlineDb.saveProducts(pull.products || []),
        offlineDb.saveCustomers(pull.customers || []),
        offlineDb.savePrinters(prnRes.printers || []),
      ]);

      const invRes = await apiFetch<{ invoices: Invoice[] }>('/api/v1/invoices', {}, token);
      await offlineDb.saveInvoices(invRes.invoices || []);
      const mergedInvoices = await offlineDb.getInvoices();

      set({
        categories: pull.categories || [],
        products: pull.products || [],
        customers: pull.customers || [],
        tables: pull.tables || [],
        orders: ordRes.orders || [],
        printers: prnRes.printers || [],
        invoices: mergedInvoices,
        dashboard: dash,
      });
    } catch (err) {
      console.warn('[POS syncAll]', err);
    }
  },

  flushOfflineQueue: async () => {
    const token = get().token;
    if (!token || !navigator.onLine) return;

    const pending = await offlineDb.getPendingSync();
    if (pending.length === 0) {
      set({ pendingSyncCount: 0 });
      return;
    }

    try {
      const res = await apiFetch<{ results: { operationId: string; status: string; invoice?: Invoice }[] }>(
        '/api/v1/sync/batch',
        {
          method: 'POST',
          body: JSON.stringify({ deviceId: getDeviceId(), operations: pending }),
        },
        token
      );

      for (const r of res.results) {
        if (r.status === 'applied' || r.status === 'duplicate_ignored') {
          await offlineDb.removeSyncOp(r.operationId);
          if (r.invoice) {
            await offlineDb.putInvoice(r.invoice);
          }
        }
      }

      const remaining = await offlineDb.getPendingSync();
      const invoices = await offlineDb.getInvoices();
      set({ pendingSyncCount: remaining.length, invoices });
    } catch (err) {
      console.warn('[POS flushOfflineQueue]', err);
    }
  },

  connectWebSocket: () => {
    const token = get().token;
    if (!token) return () => {};
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(getWsUrl(token));
      ws.onmessage = () => {
        get().syncAll();
      };
    } catch { /* ignore */ }
    return () => {
      ws?.close();
    };
  },

  addToCart: (product) => {
    set((state) => {
      const existing = state.cart.find((c) => c.productId === product.id);
      if (existing) {
        return {
          cart: state.cart.map((c) =>
            c.productId === product.id ? { ...c, quantity: c.quantity + 1 } : c
          ),
        };
      }
      return {
        cart: [
          ...state.cart,
          {
            productId: product.id,
            productName: product.name,
            quantity: 1,
            unitPrice: product.price,
            gstPercent: product.gstPercent,
          },
        ],
      };
    });
  },

  updateCartQty: (productId, delta) => {
    set((state) => ({
      cart: state.cart
        .map((c) => (c.productId === productId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0),
    }));
  },

  setItemDiscount: (productId, discountPercent) => {
    set((state) => ({
      cart: state.cart.map((c) =>
        c.productId === productId ? { ...c, discountPercent: Math.min(100, Math.max(0, discountPercent)) } : c
      ),
    }));
  },

  removeFromCart: (productId) => {
    set((state) => ({ cart: state.cart.filter((c) => c.productId !== productId) }));
  },

  clearCart: () => set({ cart: [], billDiscountPercent: 0, billDiscountAmount: 0, selectedCustomer: null }),
  setOrderType: (orderType) => set({ orderType }),
  setTableNumber: (tableNumber) => set({ tableNumber }),
  setSelectedCustomer: (selectedCustomer) => set({ selectedCustomer }),
  setBillDiscountPercent: (billDiscountPercent) => set({ billDiscountPercent }),
  setPaymentMethod: (paymentMethod) => set({ paymentMethod }),

  generateInvoice: async () => {
    const state = get();
    if (state.cart.length === 0) throw new Error('Cart is empty');
    if (!state.user || !state.business) throw new Error('Not authenticated');

    const invoiceId = crypto.randomUUID();
    const deviceId = getDeviceId();
    const nowIso = new Date().toISOString();

    const payload = {
      id: invoiceId,
      orderType: state.orderType,
      tableNumber: state.orderType === 'dine_in' ? state.tableNumber : null,
      customerId: state.selectedCustomer?.id || null,
      customerName: state.selectedCustomer?.name || null,
      customerMobile: state.selectedCustomer?.mobile || null,
      items: state.cart,
      billDiscountPercent: state.billDiscountPercent,
      billDiscountAmount: state.billDiscountAmount,
      paymentMethod: state.paymentMethod,
      deviceId,
      createdAt: nowIso,
    };

    if (navigator.onLine && state.token) {
      try {
        const res = await apiFetch<{ invoice: Invoice }>(
          '/api/v1/invoices',
          { method: 'POST', body: JSON.stringify(payload) },
          state.token
        );
        await offlineDb.putInvoice(res.invoice);
        const invoices = await offlineDb.getInvoices();
        set({ invoices, cart: [], billDiscountPercent: 0, billDiscountAmount: 0 });
        get().syncAll();
        return res.invoice;
      } catch {
        // Fall through to offline queue if request failed
      }
    }

    // Offline-first fallback: calculate locally, store in IndexedDB, and queue sync
    const calc = calculateInvoice(state.cart, {
      billDiscountPercent: state.billDiscountPercent,
      billDiscountAmount: state.billDiscountAmount,
      enableRoundOff: true,
    });
    const offlineInvoice: Invoice = {
      id: invoiceId,
      businessId: state.business.id,
      invoiceNumber: `OFF-${Date.now().toString().slice(-6)}`,
      orderType: state.orderType,
      tableNumber: state.orderType === 'dine_in' ? state.tableNumber : null,
      customerId: state.selectedCustomer?.id || null,
      customerName: state.selectedCustomer?.name || null,
      customerMobile: state.selectedCustomer?.mobile || null,
      items: calc.items,
      subtotal: calc.subtotal,
      discountAmount: calc.totalDiscount,
      billDiscountPercent: state.billDiscountPercent,
      cgstAmount: calc.cgstTotal,
      sgstAmount: calc.sgstTotal,
      gstAmount: calc.gstTotal,
      roundOff: calc.roundOff,
      grandTotal: calc.grandTotal,
      paymentMethod: state.paymentMethod,
      status: 'paid',
      cashierId: state.user.id,
      deviceId,
      syncStatus: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const syncOp: SyncOperationPayload = {
      operationId: crypto.randomUUID(),
      entityType: 'invoice',
      action: 'create',
      payload,
      clientTimestamp: nowIso,
      deviceId,
    };

    await offlineDb.putInvoice(offlineInvoice);
    await offlineDb.enqueueSync(syncOp);
    const [invoices, pending] = await Promise.all([
      offlineDb.getInvoices(),
      offlineDb.getPendingSync(),
    ]);
    set({
      invoices,
      pendingSyncCount: pending.length,
      cart: [],
      billDiscountPercent: 0,
      billDiscountAmount: 0,
    });
    return offlineInvoice;
  },
}));
