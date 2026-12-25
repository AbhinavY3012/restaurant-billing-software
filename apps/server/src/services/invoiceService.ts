import type { Queryable } from '../db/pool';
import { calculateInvoice } from '@billing/billing-engine';
import type { Invoice } from '@billing/shared-types';
import { logAudit } from './audit';

export interface CreateInvoiceParams {
  id: string;
  businessId: string;
  cashierId: string;
  orderType: 'dine_in' | 'takeaway';
  tableNumber?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  customerMobile?: string | null;
  items: {
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    gstPercent: number;
    discountPercent?: number;
    discountAmount?: number;
  }[];
  billDiscountPercent?: number;
  billDiscountAmount?: number;
  paymentMethod: 'cash' | 'upi' | 'card' | 'split';
  deviceId: string;
  createdAt?: string;
}

export async function createInvoiceAtomic(
  client: Queryable,
  params: CreateInvoiceParams
): Promise<{ invoice: Invoice; duplicateIgnored: boolean }> {
  // 1. Idempotency check by client-generated UUID
  const existing = await client.query(
    `SELECT * FROM invoices WHERE id = $1 AND business_id = $2`,
    [params.id, params.businessId]
  );
  if (existing.rows.length > 0) {
    const itemsRes = await client.query(
      `SELECT * FROM invoice_items WHERE invoice_id = $1`,
      [params.id]
    );
    const row = existing.rows[0];
    return {
      duplicateIgnored: true,
      invoice: mapDbInvoice(row, itemsRes.rows),
    };
  }

  // 2. Lock business row for transaction-safe invoice numbering & settings
  const bizRes = await client.query(
    `SELECT b.invoice_prefix, b.last_invoice_seq, COALESCE(s.enable_round_off, TRUE) AS enable_round_off
     FROM businesses b
     LEFT JOIN business_settings s ON s.business_id = b.id
     WHERE b.id = $1
     FOR UPDATE OF b`,
    [params.businessId]
  );
  if (bizRes.rows.length === 0) {
    throw new Error('Business not found');
  }

  const nextSeq = Number(bizRes.rows[0].last_invoice_seq) + 1;
  const prefix = bizRes.rows[0].invoice_prefix || 'INV';
  const invoiceNumber = `${prefix}-${String(nextSeq).padStart(5, '0')}`;
  const enableRoundOff = Boolean(bizRes.rows[0].enable_round_off);

  await client.query(
    `UPDATE businesses SET last_invoice_seq = $1, updated_at = NOW() WHERE id = $2`,
    [nextSeq, params.businessId]
  );

  // 3. Authoritative server-side calculation
  const calc = calculateInvoice(params.items, {
    billDiscountPercent: params.billDiscountPercent,
    billDiscountAmount: params.billDiscountAmount,
    enableRoundOff,
  });

  const createdAt = params.createdAt || new Date().toISOString();

  // 4. Insert invoice header
  const invRes = await client.query(
    `INSERT INTO invoices (
      id, business_id, invoice_number, order_type, table_number,
      customer_id, customer_name, customer_mobile,
      subtotal, discount_amount, bill_discount_percent,
      cgst_amount, sgst_amount, gst_amount, round_off, grand_total,
      payment_method, status, cashier_id, device_id, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8,
      $9, $10, $11,
      $12, $13, $14, $15, $16,
      $17, 'paid', $18, $19, $20, NOW()
    ) RETURNING *`,
    [
      params.id,
      params.businessId,
      invoiceNumber,
      params.orderType,
      params.tableNumber || null,
      params.customerId || null,
      params.customerName || null,
      params.customerMobile || null,
      calc.subtotal,
      calc.totalDiscount,
      params.billDiscountPercent || 0,
      calc.cgstTotal,
      calc.sgstTotal,
      calc.gstTotal,
      calc.roundOff,
      calc.grandTotal,
      params.paymentMethod,
      params.cashierId,
      params.deviceId,
      createdAt,
    ]
  );

  // 5. Insert invoice line items & deduct product stock safely
  for (const item of calc.items) {
    await client.query(
      `INSERT INTO invoice_items (
        business_id, invoice_id, product_id, product_name,
        quantity, unit_price, gst_percent, discount_amount,
        taxable_amount, cgst_amount, sgst_amount, line_total
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        params.businessId,
        params.id,
        item.productId,
        item.productName,
        item.quantity,
        item.unitPrice,
        item.gstPercent,
        item.discountTotal,
        item.taxableAmount,
        item.cgstAmount,
        item.sgstAmount,
        item.lineTotal,
      ]
    );

    // Deduct stock if productId is a valid UUID in products
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidPattern.test(item.productId)) {
      const prodUpdate = await client.query(
        `UPDATE products
         SET stock = GREATEST(0, stock - $1), updated_at = NOW()
         WHERE id = $2 AND business_id = $3
         RETURNING id`,
        [item.quantity, item.productId, params.businessId]
      );
      if (prodUpdate.rows.length > 0) {
        await client.query(
          `INSERT INTO stock_movements (business_id, product_id, change_qty, reason, reference_id)
           VALUES ($1, $2, $3, 'sale', $4)`,
          [params.businessId, item.productId, -item.quantity, params.id]
        );
      }
    }
  }

  // 6. Record payment
  await client.query(
    `INSERT INTO payments (business_id, invoice_id, payment_method, amount, status)
     VALUES ($1, $2, $3, $4, 'completed')`,
    [params.businessId, params.id, params.paymentMethod, calc.grandTotal]
  );

  // 7. Update customer lifetime spend
  if (params.customerId) {
    await client.query(
      `UPDATE customers
       SET total_spent = total_spent + $1, visit_count = visit_count + 1, updated_at = NOW()
       WHERE id = $2 AND business_id = $3`,
      [calc.grandTotal, params.customerId, params.businessId]
    );
  }

  // 8. Free restaurant table if dine-in
  if (params.orderType === 'dine_in' && params.tableNumber) {
    await client.query(
      `UPDATE restaurant_tables
       SET status = 'available', current_order_id = NULL, updated_at = NOW()
       WHERE business_id = $1 AND table_number = $2`,
      [params.businessId, params.tableNumber]
    );
  }

  await logAudit(client, {
    businessId: params.businessId,
    userId: params.cashierId,
    action: 'invoice.created',
    entityType: 'invoice',
    entityId: params.id,
    metadata: { invoiceNumber, grandTotal: calc.grandTotal, paymentMethod: params.paymentMethod },
  });

  return {
    duplicateIgnored: false,
    invoice: {
      id: params.id,
      businessId: params.businessId,
      invoiceNumber,
      orderType: params.orderType,
      tableNumber: params.tableNumber || null,
      customerId: params.customerId || null,
      customerName: params.customerName || null,
      customerMobile: params.customerMobile || null,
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
      deviceId: params.deviceId,
      syncStatus: 'synced',
      createdAt,
      updatedAt: invRes.rows[0].updated_at,
    },
  };
}

export function mapDbInvoice(row: any, itemRows: any[]): Invoice {
  return {
    id: row.id,
    businessId: row.business_id,
    invoiceNumber: row.invoice_number,
    orderType: row.order_type,
    tableNumber: row.table_number,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerMobile: row.customer_mobile,
    items: itemRows.map((i) => ({
      productId: i.product_id,
      productName: i.product_name,
      quantity: Number(i.quantity),
      unitPrice: Number(i.unit_price),
      gstPercent: Number(i.gst_percent),
      grossAmount: Number(i.unit_price) * Number(i.quantity),
      discountTotal: Number(i.discount_amount),
      taxableAmount: Number(i.taxable_amount),
      cgstAmount: Number(i.cgst_amount),
      sgstAmount: Number(i.sgst_amount),
      gstAmount: Number(i.cgst_amount) + Number(i.sgst_amount),
      lineTotal: Number(i.line_total),
    })),
    subtotal: Number(row.subtotal),
    discountAmount: Number(row.discount_amount),
    billDiscountPercent: Number(row.bill_discount_percent),
    cgstAmount: Number(row.cgst_amount),
    sgstAmount: Number(row.sgst_amount),
    gstAmount: Number(row.gst_amount),
    roundOff: Number(row.round_off),
    grandTotal: Number(row.grand_total),
    paymentMethod: row.payment_method,
    status: row.status,
    cashierId: row.cashier_id,
    deviceId: row.device_id,
    syncStatus: 'synced',
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}
