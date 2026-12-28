import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  loginType: z.enum(['pos', 'admin']).optional().default('pos'),
});

export const createManagerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(160),
  phone: z.string().min(7).max(20).optional().or(z.literal('')),
  hotelName: z.string().min(2).max(120).optional().or(z.literal('')),
  hotelLogo: z.string().max(2_000_000).optional().or(z.literal('')),
  password: z.string().min(6).max(100),
});

export const updateManagerSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  phone: z.string().min(7).max(20).optional().or(z.literal('')),
  hotelName: z.string().min(2).max(120).optional().or(z.literal('')),
  hotelLogo: z.string().max(2_000_000).optional().or(z.literal('')),
  password: z.string().min(6).max(100).optional().or(z.literal('')),
  isActive: z.boolean().optional(),
});

export const registerBusinessSchema = z.object({
  businessName: z.string().min(2).max(120),
  address: z.string().min(3).max(300),
  phone: z.string().min(7).max(20),
  gstin: z.string().max(20).optional().or(z.literal('')),
  ownerName: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(6).max(100),
});

export const categorySchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(240).optional(),
  sortOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const productSchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().min(1).max(120),
  imageUrl: z.string().max(500).optional().or(z.literal('')),
  price: z.number().positive(),
  gstPercent: z.number().min(0).max(28).default(5),
  stock: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const customerSchema = z.object({
  name: z.string().min(1).max(120),
  mobile: z.string().min(7).max(20),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().max(300).optional().or(z.literal('')),
});

export const cartItemSchema = z.object({
  productId: z.string().min(1),
  productName: z.string().min(1),
  quantity: z.number().int().positive(),
  unitPrice: z.number().nonnegative(),
  gstPercent: z.number().min(0).max(28),
  discountPercent: z.number().min(0).max(100).optional(),
  discountAmount: z.number().min(0).optional(),
});

export const createInvoiceSchema = z.object({
  id: z.string().uuid(),
  invoiceNumber: z.string().min(1).max(40).optional(),
  orderType: z.enum(['dine_in', 'takeaway']),
  tableNumber: z.string().max(20).nullable().optional(),
  customerId: z.string().uuid().nullable().optional(),
  customerName: z.string().max(120).nullable().optional(),
  customerMobile: z.string().max(20).nullable().optional(),
  items: z.array(cartItemSchema).min(1),
  billDiscountPercent: z.number().min(0).max(100).default(0),
  billDiscountAmount: z.number().min(0).default(0),
  paymentMethod: z.enum(['cash', 'upi', 'card', 'split']),
  deviceId: z.string().min(1).max(100),
  createdAt: z.string().optional(),
});

export const printerConfigSchema = z.object({
  name: z.string().min(1).max(80),
  type: z.enum(['bluetooth', 'usb', 'wifi']),
  address: z.string().min(1).max(120),
  port: z.number().int().min(1).max(65535).optional(),
  paperWidth: z.union([z.literal(58), z.literal(80)]),
  isDefault: z.boolean().default(false),
  autoPrint: z.boolean().default(false),
  platform: z.enum(['web', 'android', 'ios']),
});

export const syncBatchSchema = z.object({
  deviceId: z.string().min(1).max(100),
  operations: z.array(
    z.object({
      operationId: z.string().uuid(),
      entityType: z.enum(['invoice', 'order', 'customer', 'product', 'category']),
      action: z.enum(['create', 'update', 'cancel']),
      payload: z.unknown(),
      clientTimestamp: z.string(),
      deviceId: z.string().min(1),
    })
  ),
});
