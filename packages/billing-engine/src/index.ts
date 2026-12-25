import type {
  Business,
  CalculatedLineItem,
  CartItemInput,
  Invoice,
  InvoiceCalculationResult,
  PaperWidth,
} from '@billing/shared-types';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface CalculateInvoiceOptions {
  billDiscountPercent?: number;
  billDiscountAmount?: number;
  enableRoundOff?: boolean;
}

/**
 * Computes item-level and bill-level discounts, CGST/SGST, subtotal, round-off, and grand total.
 */
export function calculateInvoice(
  items: CartItemInput[],
  options: CalculateInvoiceOptions = {}
): InvoiceCalculationResult {
  const billDiscountPercent = Math.min(100, Math.max(0, options.billDiscountPercent ?? 0));
  const fixedBillDiscount = Math.max(0, options.billDiscountAmount ?? 0);
  const enableRoundOff = options.enableRoundOff ?? true;

  // First pass: gross and item-level discounts
  const preliminary = items.map((item) => {
    const qty = Math.max(0, Math.floor(item.quantity));
    const unitPrice = Math.max(0, item.unitPrice);
    const grossAmount = round2(qty * unitPrice);

    const pctDiscount = item.discountPercent
      ? round2(grossAmount * (Math.min(100, Math.max(0, item.discountPercent)) / 100))
      : 0;
    const flatDiscount = Math.max(0, item.discountAmount ?? 0);
    const itemDiscount = Math.min(grossAmount, round2(pctDiscount + flatDiscount));
    const afterItemDiscount = round2(grossAmount - itemDiscount);

    return {
      ...item,
      quantity: qty,
      unitPrice,
      grossAmount,
      itemDiscount,
      afterItemDiscount,
    };
  });

  const subtotal = round2(preliminary.reduce((s, i) => s + i.grossAmount, 0));
  const itemDiscountTotal = round2(preliminary.reduce((s, i) => s + i.itemDiscount, 0));
  const netAfterItemDiscount = round2(subtotal - itemDiscountTotal);

  const percentBillDiscountAmt = round2(netAfterItemDiscount * (billDiscountPercent / 100));
  const billDiscountAmount = Math.min(
    netAfterItemDiscount,
    round2(percentBillDiscountAmt + fixedBillDiscount)
  );

  // Second pass: allocate bill-level discount proportionally for accurate GST
  const calculatedItems: CalculatedLineItem[] = preliminary.map((item) => {
    const shareRatio = netAfterItemDiscount > 0 ? item.afterItemDiscount / netAfterItemDiscount : 0;
    const allocatedBillDiscount = round2(billDiscountAmount * shareRatio);
    const taxableAmount = Math.max(0, round2(item.afterItemDiscount - allocatedBillDiscount));
    const gstPercent = Math.min(28, Math.max(0, item.gstPercent));
    const gstAmount = round2(taxableAmount * (gstPercent / 100));
    const cgstAmount = round2(gstAmount / 2);
    const sgstAmount = round2(gstAmount - cgstAmount);
    const lineTotal = round2(taxableAmount + gstAmount);

    return {
      productId: item.productId,
      productName: item.productName,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      gstPercent,
      discountPercent: item.discountPercent,
      discountAmount: item.discountAmount,
      grossAmount: item.grossAmount,
      discountTotal: round2(item.itemDiscount + allocatedBillDiscount),
      taxableAmount,
      cgstAmount,
      sgstAmount,
      gstAmount,
      lineTotal,
    };
  });

  const taxableTotal = round2(calculatedItems.reduce((s, i) => s + i.taxableAmount, 0));
  const cgstTotal = round2(calculatedItems.reduce((s, i) => s + i.cgstAmount, 0));
  const sgstTotal = round2(calculatedItems.reduce((s, i) => s + i.sgstAmount, 0));
  const gstTotal = round2(cgstTotal + sgstTotal);
  const rawTotal = round2(taxableTotal + gstTotal);
  const grandTotal = enableRoundOff ? Math.round(rawTotal) : rawTotal;
  const roundOff = round2(grandTotal - rawTotal);

  return {
    items: calculatedItems,
    subtotal,
    itemDiscountTotal,
    billDiscountAmount,
    totalDiscount: round2(itemDiscountTotal + billDiscountAmount),
    taxableTotal,
    cgstTotal,
    sgstTotal,
    gstTotal,
    rawTotal,
    roundOff,
    grandTotal,
  };
}

function padRight(text: string, len: number): string {
  return text.length >= len ? text.slice(0, len) : text + ' '.repeat(len - text.length);
}

function padLeft(text: string, len: number): string {
  return text.length >= len ? text.slice(0, len) : ' '.repeat(len - text.length) + text;
}

function centerText(text: string, width: number): string {
  if (text.length >= width) return text.slice(0, width);
  const left = Math.floor((width - text.length) / 2);
  return ' '.repeat(left) + text;
}

function twoCol(left: string, right: string, width: number): string {
  const space = Math.max(1, width - left.length - right.length);
  return `${left}${' '.repeat(space)}${right}`;
}

export interface ReceiptFormatInput {
  business: Pick<Business, 'name' | 'address' | 'phone' | 'gstin' | 'currencySymbol' | 'logoUrl'>;
  invoice: Invoice;
  paperWidth: PaperWidth;
  footerMessage?: string;
}

/**
 * Generates plain-text aligned thermal receipt lines shared by Web, Mobile, and ESC/POS printers.
 */
export function formatReceiptLines(input: ReceiptFormatInput): string[] {
  const { business, invoice, paperWidth, footerMessage } = input;
  const width = paperWidth === 58 ? 32 : 48;
  const cur = business.currencySymbol || 'Rs.';
  const divider = '-'.repeat(width);
  const eqDivider = '='.repeat(width);

  const lines: string[] = [];
  lines.push(centerText(business.name.toUpperCase(), width));
  if (business.address) {
    lines.push(centerText(business.address, width));
  }
  if (business.phone) {
    lines.push(centerText(`Tel: ${business.phone}`, width));
  }
  if (business.gstin) {
    lines.push(centerText(`GSTIN: ${business.gstin}`, width));
  }
  lines.push(eqDivider);

  lines.push(twoCol(`INV: ${invoice.invoiceNumber}`, invoice.orderType === 'dine_in' ? 'DINE-IN' : 'TAKEAWAY', width));
  const dt = new Date(invoice.createdAt);
  lines.push(
    twoCol(
      `${dt.toLocaleDateString()} ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      invoice.tableNumber ? `TBL: ${invoice.tableNumber}` : '',
      width
    )
  );
  if (invoice.customerName) {
    lines.push(`Cust: ${invoice.customerName}${invoice.customerMobile ? ` (${invoice.customerMobile})` : ''}`);
  }
  lines.push(divider);

  // Column header
  if (width === 32) {
    lines.push('ITEM            QTY  RATE   AMT');
  } else {
    lines.push('ITEM                     QTY    RATE      AMOUNT');
  }
  lines.push(divider);

  for (const item of invoice.items) {
    const qtyStr = String(item.quantity);
    const rateStr = item.unitPrice.toFixed(0);
    const amtStr = item.lineTotal.toFixed(2);
    if (width === 32) {
      const namePart = padRight(item.productName, 15);
      lines.push(`${namePart} ${padLeft(qtyStr, 3)} ${padLeft(rateStr, 5)} ${padLeft(amtStr, 6)}`);
    } else {
      const namePart = padRight(item.productName, 24);
      lines.push(`${namePart} ${padLeft(qtyStr, 3)} ${padLeft(rateStr, 7)} ${padLeft(amtStr, 11)}`);
    }
  }

  lines.push(divider);
  lines.push(twoCol('Subtotal', `${cur}${invoice.subtotal.toFixed(2)}`, width));
  if (invoice.discountAmount > 0) {
    lines.push(twoCol('Discount', `-${cur}${invoice.discountAmount.toFixed(2)}`, width));
  }
  if (invoice.gstAmount > 0) {
    lines.push(twoCol('CGST', `${cur}${invoice.cgstAmount.toFixed(2)}`, width));
    lines.push(twoCol('SGST', `${cur}${invoice.sgstAmount.toFixed(2)}`, width));
  }
  if (invoice.roundOff !== 0) {
    lines.push(twoCol('Round Off', `${invoice.roundOff >= 0 ? '+' : ''}${invoice.roundOff.toFixed(2)}`, width));
  }
  lines.push(eqDivider);
  lines.push(twoCol('GRAND TOTAL', `${cur}${invoice.grandTotal.toFixed(2)}`, width));
  lines.push(eqDivider);
  lines.push(twoCol('Payment Mode', invoice.paymentMethod.toUpperCase(), width));
  if (invoice.status === 'cancelled') {
    lines.push(centerText('*** CANCELLED INVOICE ***', width));
  }
  lines.push('');
  lines.push(centerText(footerMessage || 'Thank You! Visit Again', width));
  lines.push('');
  return lines;
}

/**
 * Generates clean 58mm/80mm print-ready HTML receipt from the exact same data model.
 */
export function renderReceiptHtml(input: ReceiptFormatInput): string {
  const lines = formatReceiptLines(input);
  const mm = input.paperWidth === 58 ? '58mm' : '80mm';
  const fontSize = input.paperWidth === 58 ? '11px' : '12px';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${input.invoice.invoiceNumber}</title>
  <style>
    @page { size: ${mm} auto; margin: 2mm; }
    body {
      font-family: 'Courier New', Courier, monospace;
      width: ${mm};
      margin: 0 auto;
      padding: 6px;
      color: #111;
      background: #fff;
      font-size: ${fontSize};
      line-height: 1.35;
    }
    .logo { display: block; max-width: 72px; max-height: 48px; margin: 0 auto 6px; object-fit: contain; }
    pre { margin: 0; white-space: pre-wrap; font-family: inherit; }
  </style>
</head>
<body>
  ${input.business.logoUrl ? `<img class="logo" src="${input.business.logoUrl}" alt="Logo" />` : ''}
  <pre>${lines.join('\n')}</pre>
</body>
</html>`;
}
