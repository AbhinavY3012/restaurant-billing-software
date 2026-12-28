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
const TABLE_DRAFTS_KEY = 'dineflow_pos_table_drafts_v1';

export interface TableBillDraft {
  cart: CartItemInput[];
  selectedCustomer: Customer | null;
  billDiscountPercent: number;
  billDiscountAmount: number;
  paymentMethod: PaymentMethod;
}

const EMPTY_DRAFT: TableBillDraft = {
  cart: [],
  selectedCustomer: null,
  billDiscountPercent: 0,
  billDiscountAmount: 0,
  paymentMethod: 'cash',
};

function loadTableDrafts(): Record<string, TableBillDraft> {
  try {
    const raw = localStorage.getItem(TABLE_DRAFTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, TableBillDraft>) : {};
  } catch {
    return {};
  }
}

function saveTableDrafts(drafts: Record<string, TableBillDraft>): void {
  try {
    localStorage.setItem(TABLE_DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    /* ignore storage quota errors */
  }
}

function getDraftKey(orderType: OrderType, tableNumber: string): string {
  return orderType === 'takeaway' ? 'takeaway' : tableNumber || '1';
}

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

  // Navigation & Table-wise POS step
  activeTab: 'dashboard' | 'billing' | 'catalog' | 'orders' | 'customers' | 'history' | 'reports' | 'printers';
  posStep: 'tables' | 'billing';
  setActiveTab: (tab: PosState['activeTab']) => void;
  setPosStep: (step: 'tables' | 'billing') => void;
  openTableInPos: (tableNumber: string) => void;
  openTakeawayInPos: () => void;

  // Cart State (synced with active table draft)
  tableDrafts: Record<string, TableBillDraft>;
  cart: CartItemInput[];
  orderType: OrderType;
  tableNumber: string;
  selectedCustomer: Customer | null;
  billDiscountPercent: number;
  billDiscountAmount: number;
  paymentMethod: PaymentMethod;

  initFromStorage: () => Promise<void>;
  toggleDarkMode: () => void;
  login: (email: string, password: string, loginType?: 'pos' | 'admin') => Promise<void>;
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

  activeTab: 'billing',
  posStep: 'tables',
  setActiveTab: (activeTab) => set({ activeTab }),
  setPosStep: (posStep) => set({ posStep }),
  openTableInPos: (tableNumber) => {
    set((state) => {
      const key = getDraftKey('dine_in', tableNumber);
      const draft = state.tableDrafts[key] || EMPTY_DRAFT;
      return {
        activeTab: 'billing',
        posStep: 'billing',
        orderType: 'dine_in',
        tableNumber,
        cart: draft.cart,
        selectedCustomer: draft.selectedCustomer,
        billDiscountPercent: draft.billDiscountPercent,
        billDiscountAmount: draft.billDiscountAmount,
        paymentMethod: draft.paymentMethod,
      };
    });
  },
  openTakeawayInPos: () => {
    set((state) => {
      const draft = state.tableDrafts['takeaway'] || EMPTY_DRAFT;
      return {
        activeTab: 'billing',
        posStep: 'billing',
        orderType: 'takeaway',
        cart: draft.cart,
        selectedCustomer: draft.selectedCustomer,
        billDiscountPercent: draft.billDiscountPercent,
        billDiscountAmount: draft.billDiscountAmount,
        paymentMethod: draft.paymentMethod,
      };
    });
  },

  tableDrafts: loadTableDrafts(),
  cart: loadTableDrafts()['1']?.cart || [],
  orderType: 'dine_in',
  tableNumber: '1',
  selectedCustomer: loadTableDrafts()['1']?.selectedCustomer || null,
  billDiscountPercent: loadTableDrafts()['1']?.billDiscountPercent || 0,
  billDiscountAmount: loadTableDrafts()['1']?.billDiscountAmount || 0,
  paymentMethod: loadTableDrafts()['1']?.paymentMethod || 'cash',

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

  login: async (email, password, loginType = 'pos') => {
    const data = await apiFetch<any>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, loginType }),
    });
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(data));
    set({
      token: data.accessToken,
      refreshToken: data.refreshToken,
      user: data.user,
      business: data.business,
    });
    if (loginType === 'pos') {
      await get().syncAll();
    }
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
      const nextCart = existing
        ? state.cart.map((c) =>
            c.productId === product.id ? { ...c, quantity: c.quantity + 1 } : c
          )
        : [
            ...state.cart,
            {
              productId: product.id,
              productName: product.name,
              quantity: 1,
              unitPrice: product.price,
              gstPercent: product.gstPercent,
            },
          ];
      const key = getDraftKey(state.orderType, state.tableNumber);
      const nextDrafts = {
        ...state.tableDrafts,
        [key]: {
          cart: nextCart,
          selectedCustomer: state.selectedCustomer,
          billDiscountPercent: state.billDiscountPercent,
          billDiscountAmount: state.billDiscountAmount,
          paymentMethod: state.paymentMethod,
        },
      };
      saveTableDrafts(nextDrafts);
      return { cart: nextCart, tableDrafts: nextDrafts };
    });
  },

  updateCartQty: (productId, delta) => {
    set((state) => {
      const nextCart = state.cart
        .map((c) => (c.productId === productId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0);
      const key = getDraftKey(state.orderType, state.tableNumber);
      const nextDrafts = {
        ...state.tableDrafts,
        [key]: {
          cart: nextCart,
          selectedCustomer: state.selectedCustomer,
          billDiscountPercent: state.billDiscountPercent,
          billDiscountAmount: state.billDiscountAmount,
          paymentMethod: state.paymentMethod,
        },
      };
      saveTableDrafts(nextDrafts);
      return { cart: nextCart, tableDrafts: nextDrafts };
    });
  },

  setItemDiscount: (productId, discountPercent) => {
    set((state) => {
      const nextCart = state.cart.map((c) =>
        c.productId === productId ? { ...c, discountPercent: Math.min(100, Math.max(0, discountPercent)) } : c
      );
      const key = getDraftKey(state.orderType, state.tableNumber);
      const nextDrafts = {
        ...state.tableDrafts,
        [key]: {
          cart: nextCart,
          selectedCustomer: state.selectedCustomer,
          billDiscountPercent: state.billDiscountPercent,
          billDiscountAmount: state.billDiscountAmount,
          paymentMethod: state.paymentMethod,
        },
      };
      saveTableDrafts(nextDrafts);
      return { cart: nextCart, tableDrafts: nextDrafts };
    });
  },

  removeFromCart: (productId) => {
    set((state) => {
      const nextCart = state.cart.filter((c) => c.productId !== productId);
      const key = getDraftKey(state.orderType, state.tableNumber);
      const nextDrafts = {
        ...state.tableDrafts,
        [key]: {
          cart: nextCart,
          selectedCustomer: state.selectedCustomer,
          billDiscountPercent: state.billDiscountPercent,
          billDiscountAmount: state.billDiscountAmount,
          paymentMethod: state.paymentMethod,
        },
      };
      saveTableDrafts(nextDrafts);
      return { cart: nextCart, tableDrafts: nextDrafts };
    });
  },

  clearCart: () => {
    set((state) => {
      const key = getDraftKey(state.orderType, state.tableNumber);
      const nextDrafts = { ...state.tableDrafts };
      delete nextDrafts[key];
      saveTableDrafts(nextDrafts);
      return { ...EMPTY_DRAFT, tableDrafts: nextDrafts };
    });
  },

  setOrderType: (orderType) => {
    set((state) => {
      const key = getDraftKey(orderType, state.tableNumber);
      const draft = state.tableDrafts[key] || EMPTY_DRAFT;
      return {
        orderType,
        cart: draft.cart,
        selectedCustomer: draft.selectedCustomer,
        billDiscountPercent: draft.billDiscountPercent,
        billDiscountAmount: draft.billDiscountAmount,
        paymentMethod: draft.paymentMethod,
      };
    });
  },

  setTableNumber: (tableNumber) => {
    set((state) => {
      const key = getDraftKey(state.orderType, tableNumber);
      const draft = state.tableDrafts[key] || EMPTY_DRAFT;
      return {
        tableNumber,
        cart: draft.cart,
        selectedCustomer: draft.selectedCustomer,
        billDiscountPercent: draft.billDiscountPercent,
        billDiscountAmount: draft.billDiscountAmount,
        paymentMethod: draft.paymentMethod,
      };
    });
  },

  setSelectedCustomer: (selectedCustomer) => {
    set((state) => {
      const key = getDraftKey(state.orderType, state.tableNumber);
      const nextDrafts = {
        ...state.tableDrafts,
        [key]: {
          cart: state.cart,
          selectedCustomer,
          billDiscountPercent: state.billDiscountPercent,
          billDiscountAmount: state.billDiscountAmount,
          paymentMethod: state.paymentMethod,
        },
      };
      saveTableDrafts(nextDrafts);
      return { selectedCustomer, tableDrafts: nextDrafts };
    });
  },

  setBillDiscountPercent: (billDiscountPercent) => {
    set((state) => {
      const key = getDraftKey(state.orderType, state.tableNumber);
      const nextDrafts = {
        ...state.tableDrafts,
        [key]: {
          cart: state.cart,
          selectedCustomer: state.selectedCustomer,
          billDiscountPercent,
          billDiscountAmount: state.billDiscountAmount,
          paymentMethod: state.paymentMethod,
        },
      };
      saveTableDrafts(nextDrafts);
      return { billDiscountPercent, tableDrafts: nextDrafts };
    });
  },

  setPaymentMethod: (paymentMethod) => {
    set((state) => {
      const key = getDraftKey(state.orderType, state.tableNumber);
      const nextDrafts = {
        ...state.tableDrafts,
        [key]: {
          cart: state.cart,
          selectedCustomer: state.selectedCustomer,
          billDiscountPercent: state.billDiscountPercent,
          billDiscountAmount: state.billDiscountAmount,
          paymentMethod,
        },
      };
      saveTableDrafts(nextDrafts);
      return { paymentMethod, tableDrafts: nextDrafts };
    });
  },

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
        const key = getDraftKey(state.orderType, state.tableNumber);
        const nextDrafts = { ...state.tableDrafts };
        delete nextDrafts[key];
        saveTableDrafts(nextDrafts);
        set({ invoices, tableDrafts: nextDrafts, ...EMPTY_DRAFT });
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
    const key = getDraftKey(state.orderType, state.tableNumber);
    const nextDrafts = { ...state.tableDrafts };
    delete nextDrafts[key];
    saveTableDrafts(nextDrafts);
    set({
      invoices,
      pendingSyncCount: pending.length,
      tableDrafts: nextDrafts,
      ...EMPTY_DRAFT,
    });
    return offlineInvoice;
  },
}));
