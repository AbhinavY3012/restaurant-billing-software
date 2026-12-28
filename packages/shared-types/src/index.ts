export type UserRole = 'owner' | 'admin' | 'manager' | 'cashier' | 'staff';

export type OrderType = 'dine_in' | 'takeaway';
export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled';
export type InvoiceStatus = 'paid' | 'pending' | 'cancelled';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'split';
export type PrinterType = 'bluetooth' | 'usb' | 'wifi';
export type PaperWidth = 58 | 80;
export type SyncStatus = 'synced' | 'pending' | 'failed';

export interface Business {
  id: string;
  name: string;
  address: string;
  phone: string;
  email?: string;
  gstin?: string;
  logoUrl?: string;
  currencySymbol: string;
  invoicePrefix: string;
  createdAt: string;
}

export interface User {
  id: string;
  businessId: string;
  name: string;
  email: string;
  phone?: string | null;
  hotelName?: string | null;
  hotelLogo?: string | null;
  role: UserRole;
  isActive: boolean;
  createdBy?: string | null;
  createdByName?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ManagerAnalytics {
  manager: User;
  summary: {
    totalBills: number;
    paidBills: number;
    cancelledBills: number;
    totalRevenue: number;
    todaysBills: number;
    todaysSales: number;
    averageBillValue: number;
  };
  byPaymentMethod: {
    method: string;
    bills: number;
    total: number;
  }[];
  recentInvoices: {
    id: string;
    invoiceNumber: string;
    orderType: OrderType;
    tableNumber?: string | null;
    grandTotal: number;
    paymentMethod: PaymentMethod;
    status: InvoiceStatus;
    createdAt: string;
  }[];
}

export interface Category {
  id: string;
  businessId: string;
  name: string;
  description?: string;
  sortOrder: number;
  isActive: boolean;
  updatedAt: string;
}

export interface Product {
  id: string;
  businessId: string;
  categoryId: string;
  name: string;
  imageUrl?: string;
  price: number;
  gstPercent: number;
  stock: number;
  isActive: boolean;
  updatedAt: string;
}

export interface Customer {
  id: string;
  businessId: string;
  name: string;
  mobile: string;
  email?: string;
  address?: string;
  totalSpent: number;
  visitCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantTable {
  id: string;
  businessId: string;
  tableNumber: string;
  capacity: number;
  status: 'available' | 'occupied' | 'reserved';
  currentOrderId?: string | null;
}

export interface CartItemInput {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  gstPercent: number;
  discountPercent?: number;
  discountAmount?: number;
}

export interface CalculatedLineItem extends CartItemInput {
  grossAmount: number;
  discountTotal: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  gstAmount: number;
  lineTotal: number;
}

export interface InvoiceCalculationResult {
  items: CalculatedLineItem[];
  subtotal: number;
  itemDiscountTotal: number;
  billDiscountAmount: number;
  totalDiscount: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  gstTotal: number;
  rawTotal: number;
  roundOff: number;
  grandTotal: number;
}

export interface Invoice {
  id: string; // Client-generated UUID for idempotent offline sync
  businessId: string;
  invoiceNumber: string;
  orderType: OrderType;
  tableNumber?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  customerMobile?: string | null;
  items: CalculatedLineItem[];
  subtotal: number;
  discountAmount: number;
  billDiscountPercent: number;
  cgstAmount: number;
  sgstAmount: number;
  gstAmount: number;
  roundOff: number;
  grandTotal: number;
  paymentMethod: PaymentMethod;
  status: InvoiceStatus;
  cashierId: string;
  deviceId: string;
  syncStatus: SyncStatus;
  createdAt: string;
  updatedAt: string;
}

export interface OrderRecord {
  id: string;
  businessId: string;
  orderNumber: string;
  orderType: OrderType;
  tableNumber?: string | null;
  customerId?: string | null;
  items: CalculatedLineItem[];
  grandTotal: number;
  status: OrderStatus;
  invoiceId?: string | null;
  deviceId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrinterConfig {
  id: string;
  businessId: string;
  name: string;
  type: PrinterType;
  address: string; // MAC/UUID for Bluetooth, vendor:product for USB, IP for Wi-Fi
  port?: number;   // Default 9100 for Wi-Fi ESC/POS
  paperWidth: PaperWidth;
  isDefault: boolean;
  autoPrint: boolean;
  platform: 'web' | 'android' | 'ios';
  createdAt: string;
}

export interface BusinessSettings {
  businessId: string;
  defaultGstPercent: number;
  enableRoundOff: boolean;
  receiptFooter: string;
  autoPrintOnInvoice: boolean;
  defaultPaperWidth: PaperWidth;
}

export interface DashboardSummary {
  todaysTotalSales: number;
  todaysTotalBills: number;
  totalRevenue: number;
  pendingOrders: number;
  completedOrders: number;
  recentTransactions: Invoice[];
  dailyChart: { label: string; sales: number; bills: number }[];
  monthlyChart: { label: string; sales: number; bills: number }[];
}

export interface SyncOperationPayload {
  operationId: string;
  entityType: 'invoice' | 'order' | 'customer' | 'product' | 'category';
  action: 'create' | 'update' | 'cancel';
  payload: unknown;
  clientTimestamp: string;
  deviceId: string;
}

export interface WsBroadcastEvent {
  event:
    | 'invoice.created'
    | 'invoice.cancelled'
    | 'order.updated'
    | 'product.updated'
    | 'category.updated'
    | 'customer.updated'
    | 'table.updated';
  businessId: string;
  data: unknown;
  timestamp: string;
}
