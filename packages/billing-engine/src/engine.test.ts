import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateInvoice, formatReceiptLines } from './index';
import type { Invoice } from '@billing/shared-types';

describe('@billing/billing-engine', () => {
  it('calculates GST (CGST + SGST), item discount, bill discount, and round-off', () => {
    const res = calculateInvoice(
      [
        {
          productId: 'p1',
          productName: 'Paneer Tikka',
          quantity: 2,
          unitPrice: 250,
          gstPercent: 5,
          discountPercent: 10, // 500 -> 50 off -> 450
        },
        {
          productId: 'p2',
          productName: 'Butter Naan',
          quantity: 2,
          unitPrice: 50,
          gstPercent: 5,
        },
      ],
      { billDiscountPercent: 10, enableRoundOff: true }
    );

    assert.equal(res.subtotal, 600);
    assert.equal(res.itemDiscountTotal, 50);
    // Net after item discount = 550; 10% bill discount = 55; taxableTotal = 495
    assert.equal(res.billDiscountAmount, 55);
    assert.equal(res.taxableTotal, 495);
    // 5% GST on 495 = 24.75 -> rawTotal = 519.75 -> rounded = 520
    assert.equal(res.gstTotal, 24.75);
    assert.equal(res.grandTotal, 520);
    assert.equal(res.roundOff, 0.25);
  });

  it('formats 58mm and 80mm thermal receipts consistently', () => {
    const calc = calculateInvoice([
      { productId: 'p1', productName: 'Masala Dosa', quantity: 1, unitPrice: 120, gstPercent: 5 },
    ]);
    const invoice: Invoice = {
      id: '11111111-1111-1111-1111-111111111111',
      businessId: 'biz-1',
      invoiceNumber: 'INV-0001',
      orderType: 'dine_in',
      tableNumber: '4',
      items: calc.items,
      subtotal: calc.subtotal,
      discountAmount: calc.totalDiscount,
      billDiscountPercent: 0,
      cgstAmount: calc.cgstTotal,
      sgstAmount: calc.sgstTotal,
      gstAmount: calc.gstTotal,
      roundOff: calc.roundOff,
      grandTotal: calc.grandTotal,
      paymentMethod: 'upi',
      status: 'paid',
      cashierId: 'u1',
      deviceId: 'dev-1',
      syncStatus: 'synced',
      createdAt: '2026-12-25T10:00:00.000Z',
      updatedAt: '2026-12-25T10:00:00.000Z',
    };

    const lines58 = formatReceiptLines({
      business: { name: 'Hotel Royal', address: 'Mumbai', phone: '9876543210', gstin: '27AAAAA1111A1Z1', currencySymbol: '₹' },
      invoice,
      paperWidth: 58,
    });
    const lines80 = formatReceiptLines({
      business: { name: 'Hotel Royal', address: 'Mumbai', phone: '9876543210', gstin: '27AAAAA1111A1Z1', currencySymbol: '₹' },
      invoice,
      paperWidth: 80,
    });

    assert.ok(lines58.some((l) => l.includes('INV-0001')));
    assert.ok(lines80.some((l) => l.includes('GRAND TOTAL')));
  });
});
