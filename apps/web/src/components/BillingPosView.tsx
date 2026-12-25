import { useMemo, useState } from 'react';
import { calculateInvoice, formatReceiptLines } from '@billing/billing-engine';
import type { Invoice, PaperWidth, PaymentMethod } from '@billing/shared-types';
import { Search, Plus, Minus, Trash2, Printer, CheckCircle2, ShoppingBag, X } from 'lucide-react';
import { usePosStore } from '../store/usePosStore';
import { printViaSystemDialog, webPrinterService } from '../lib/webPrinters';

export function BillingPosView() {
  const {
    categories,
    products,
    customers,
    tables,
    business,
    cart,
    orderType,
    tableNumber,
    selectedCustomer,
    billDiscountPercent,
    paymentMethod,
    addToCart,
    updateCartQty,
    setItemDiscount,
    removeFromCart,
    clearCart,
    setOrderType,
    setTableNumber,
    setSelectedCustomer,
    setBillDiscountPercent,
    setPaymentMethod,
    generateInvoice,
  } = usePosStore();

  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [paperWidth, setPaperWidth] = useState<PaperWidth>(80);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [mobilePane, setMobilePane] = useState<'menu' | 'cart'>('menu');

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (!p.isActive) return false;
      const catOk = selectedCat === 'all' || p.categoryId === selectedCat;
      const searchOk = p.name.toLowerCase().includes(search.toLowerCase());
      return catOk && searchOk;
    });
  }, [products, selectedCat, search]);

  const calc = useMemo(
    () => calculateInvoice(cart, { billDiscountPercent, enableRoundOff: true }),
    [cart, billDiscountPercent]
  );

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const invoice = await generateInvoice();
      setPreviewInvoice(invoice);
      setStatusMsg(`Invoice ${invoice.invoiceNumber} generated (${invoice.syncStatus})`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to generate invoice');
    } finally {
      setBusy(false);
    }
  };

  const handlePrint = async (invoice: Invoice) => {
    if (!business) return;
    const status = webPrinterService.getStatus();
    if (status.connected) {
      try {
        const lines = formatReceiptLines({ business, invoice, paperWidth });
        await webPrinterService.printReceiptLines(lines, paperWidth);
        return;
      } catch {
        // Fallback to browser System Print dialog
      }
    }
    printViaSystemDialog({ business, invoice, paperWidth });
  };

  const totalCartItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 w-full">
      {/* Mobile Menu / Bill Switcher */}
      <div className="lg:hidden min-w-0 w-full grid grid-cols-2 gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <button
          onClick={() => setMobilePane('menu')}
          className={`py-2.5 px-2 rounded-xl text-xs font-black cursor-pointer transition-all truncate ${
            mobilePane === 'menu'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          Menu ({filteredProducts.length})
        </button>
        <button
          onClick={() => setMobilePane('cart')}
          className={`py-2.5 px-2 rounded-xl text-xs font-black cursor-pointer transition-all flex items-center justify-center gap-1.5 truncate ${
            mobilePane === 'cart'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Bill ({totalCartItems}) • ₹{calc.grandTotal.toFixed(0)}</span>
        </button>
      </div>

      {/* Left: Catalog */}
      <div className={`lg:col-span-7 min-w-0 w-full space-y-3 sm:space-y-4 ${mobilePane === 'menu' ? 'block' : 'hidden lg:block'}`}>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products fast..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 max-w-full">
          <button
            onClick={() => setSelectedCat('all')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
              selectedCat === 'all'
                ? 'bg-emerald-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            All Items
          </button>
          {categories.filter((c) => c.isActive).map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCat(cat.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                selectedCat === cat.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
          {filteredProducts.map((product) => (
            <button
              key={product.id}
              onClick={() => addToCart(product)}
              className="min-w-0 text-left bg-white dark:bg-slate-900 rounded-2xl p-2.5 sm:p-3 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all shadow-sm active:scale-95 cursor-pointer flex flex-col justify-between"
            >
              <div>
                {product.imageUrl && (
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    className="w-full h-24 object-cover rounded-xl mb-2.5 bg-slate-100"
                  />
                )}
                <p className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">{product.name}</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  GST {product.gstPercent}% • Stock {product.stock}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between">
                <span className="text-base font-black text-emerald-600 dark:text-emerald-400">₹{product.price}</span>
                <span className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right: Fast Billing Cart */}
      <div className={`lg:col-span-5 min-w-0 w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 sm:p-5 flex-col justify-between space-y-4 h-fit lg:sticky lg:top-20 ${mobilePane === 'cart' ? 'flex' : 'hidden lg:flex'}`}>
        <div className="space-y-3">
          {/* Order Type & Table */}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setOrderType('dine_in')}
              className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                orderType === 'dine_in' ? 'bg-slate-900 dark:bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600'
              }`}
            >
              Dine-In
            </button>
            <button
              onClick={() => setOrderType('takeaway')}
              className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                orderType === 'takeaway' ? 'bg-slate-900 dark:bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600'
              }`}
            >
              Takeaway
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {orderType === 'dine_in' && (
              <select
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                {(tables.length > 0 ? tables.map((t) => t.tableNumber) : ['1', '2', '3', '4', '5', '6']).map((num) => (
                  <option key={num} value={num}>
                    Table {num}
                  </option>
                ))}
              </select>
            )}
            <select
              value={selectedCustomer?.id || ''}
              onChange={(e) => setSelectedCustomer(customers.find((c) => c.id === e.target.value) || null)}
              className={`px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold ${
                orderType === 'takeaway' ? 'col-span-2' : ''
              }`}
            >
              <option value="">Walk-in Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.mobile})
                </option>
              ))}
            </select>
          </div>

          {/* Cart Items */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
            {cart.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">Tap products on the left to add to bill.</p>
            ) : (
              cart.map((item) => (
                <div key={item.productId} className="py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.productName}</p>
                      <p className="text-[11px] text-slate-400">₹{item.unitPrice} • GST {item.gstPercent}%</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => updateCartQty(item.productId, -1)}
                        className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold">{item.quantity}</span>
                      <button
                        onClick={() => updateCartQty(item.productId, 1)}
                        className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => removeFromCart(item.productId)}
                        className="w-7 h-7 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Item Disc %</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={item.discountPercent || 0}
                      onChange={(e) => setItemDiscount(item.productId, Number(e.target.value))}
                      className="w-16 px-2 py-0.5 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-right text-xs"
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Totals & Payment */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2 text-xs">
          <div className="flex justify-between text-slate-500">
            <span>Subtotal</span>
            <span>₹{calc.subtotal.toFixed(2)}</span>
          </div>
          <div className="flex items-center justify-between text-slate-500">
            <span>Bill Discount (%)</span>
            <input
              type="number"
              min={0}
              max={100}
              value={billDiscountPercent}
              onChange={(e) => setBillDiscountPercent(Number(e.target.value))}
              className="w-16 px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-right font-bold"
            />
          </div>
          <div className="flex justify-between text-slate-500">
            <span>CGST + SGST</span>
            <span>₹{calc.gstTotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-slate-500">
            <span>Round Off</span>
            <span>{calc.roundOff >= 0 ? `+${calc.roundOff.toFixed(2)}` : calc.roundOff.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-lg font-black text-slate-900 dark:text-white pt-2 border-t border-slate-200 dark:border-slate-800">
            <span>Grand Total</span>
            <span className="text-emerald-600 dark:text-emerald-400">₹{calc.grandTotal.toFixed(2)}</span>
          </div>

          <div className="grid grid-cols-4 gap-1.5 pt-2">
            {(['cash', 'upi', 'card', 'split'] as PaymentMethod[]).map((m) => (
              <button
                key={m}
                onClick={() => setPaymentMethod(m)}
                className={`py-2 rounded-xl text-[11px] font-bold uppercase cursor-pointer ${
                  paymentMethod === m
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {statusMsg && (
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> {statusMsg}
            </p>
          )}

          <div className="flex gap-2 pt-2">
            <button
              onClick={clearCart}
              className="px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
            >
              Clear
            </button>
            <button
              disabled={busy || cart.length === 0}
              onClick={handleCheckout}
              className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/20 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Generating...' : 'Generate Invoice'}
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Mobile Cart Summary Bar */}
      {mobilePane === 'menu' && totalCartItems > 0 && (
        <div className="lg:hidden fixed bottom-16 inset-x-3 z-20">
          <button
            onClick={() => setMobilePane('cart')}
            className="w-full py-3 px-4 rounded-2xl bg-slate-900 dark:bg-emerald-600 text-white shadow-xl flex items-center justify-between text-xs font-black cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-emerald-400 dark:text-white" />
              {totalCartItems} {totalCartItems === 1 ? 'Item' : 'Items'} Added
            </span>
            <span>₹{calc.grandTotal.toFixed(2)} • View Bill →</span>
          </button>
        </div>
      )}

      {/* Receipt Preview Modal */}
      {previewInvoice && business && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-6 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-bold truncate pr-2">Receipt Preview ({previewInvoice.invoiceNumber})</h3>
              <button onClick={() => setPreviewInvoice(null)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-2">
              {([58, 80] as PaperWidth[]).map((w) => (
                <button
                  key={w}
                  onClick={() => setPaperWidth(w)}
                  className={`flex-1 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    paperWidth === w ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'bg-slate-100 dark:bg-slate-800'
                  }`}
                >
                  {w}mm Format
                </button>
              ))}
            </div>

            <pre className="p-3 sm:p-4 rounded-xl bg-slate-50 text-slate-900 font-mono text-[10px] sm:text-[11px] leading-relaxed overflow-x-auto border border-slate-200 max-h-72 sm:max-h-80 overflow-y-auto">
              {formatReceiptLines({ business, invoice: previewInvoice, paperWidth }).join('\n')}
            </pre>

            <button
              onClick={() => handlePrint(previewInvoice)}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Print Receipt
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
