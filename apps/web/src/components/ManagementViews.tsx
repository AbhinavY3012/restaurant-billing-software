import { useCallback, useEffect, useState } from 'react';
import { formatReceiptLines } from '@billing/billing-engine';
import type { Invoice, PaperWidth, PrinterType, Product } from '@billing/shared-types';
import {
  Plus, Trash2, Edit3, Search, Printer, Download, RefreshCw, XCircle, Wifi, Usb, Bluetooth,
} from 'lucide-react';
import { usePosStore } from '../store/usePosStore';
import { apiFetch } from '../lib/apiClient';
import { printViaSystemDialog, webPrinterService } from '../lib/webPrinters';

// ── 1. Products & Categories Manager ─────────────────────────────────────────
export function CatalogView() {
  const { token, categories, products, syncAll } = usePosStore();
  const [search, setSearch] = useState('');
  const [catName, setCatName] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('150');
  const [gstPercent, setGstPercent] = useState('5');
  const [stock, setStock] = useState('50');
  const [imageUrl, setImageUrl] = useState('');
  const [isActive, setIsActive] = useState(true);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    await apiFetch('/api/v1/catalog/categories', { method: 'POST', body: JSON.stringify({ name: catName.trim() }) }, token);
    setCatName('');
    await syncAll();
  };

  const handleDeleteCategory = async (id: string) => {
    await apiFetch(`/api/v1/catalog/categories/${id}`, { method: 'DELETE' }, token);
    await syncAll();
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenCat = categoryId || categories[0]?.id;
    if (!chosenCat) return;
    const body = JSON.stringify({
      categoryId: chosenCat,
      name: name.trim(),
      price: Number(price),
      gstPercent: Number(gstPercent),
      stock: Number(stock),
      imageUrl: imageUrl.trim(),
      isActive,
    });
    if (editId) {
      await apiFetch(`/api/v1/catalog/products/${editId}`, { method: 'PUT', body }, token);
    } else {
      await apiFetch('/api/v1/catalog/products', { method: 'POST', body }, token);
    }
    setEditId(null);
    setName('');
    setPrice('150');
    setImageUrl('');
    await syncAll();
  };

  const startEdit = (p: Product) => {
    setEditId(p.id);
    setName(p.name);
    setCategoryId(p.categoryId);
    setPrice(String(p.price));
    setGstPercent(String(p.gstPercent));
    setStock(String(p.stock));
    setImageUrl(p.imageUrl || '');
    setIsActive(p.isActive);
  };

  const handleDeleteProduct = async (id: string) => {
    await apiFetch(`/api/v1/catalog/products/${id}`, { method: 'DELETE' }, token);
    await syncAll();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
      {/* Left: Forms */}
      <div className="min-w-0 space-y-5">
        <form onSubmit={handleAddCategory} className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-sm font-bold">Categories ({categories.length})</h3>
          <div className="flex gap-2">
            <input
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="New Category Name"
              className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <button className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer">
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((c) => (
              <span key={c.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
                {c.name}
                <button type="button" onClick={() => handleDeleteCategory(c.id)} className="text-slate-400 hover:text-rose-500 cursor-pointer">×</button>
              </span>
            ))}
          </div>
        </form>

        <form onSubmit={handleSaveProduct} className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-sm font-bold">{editId ? 'Edit Product' : 'Add New Product'}</h3>
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Product Name" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
          <select value={categoryId || categories[0]?.id || ''} onChange={(e) => setCategoryId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Price (₹)</label>
              <input type="number" required value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Price" className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">GST %</label>
              <input type="number" required value={gstPercent} onChange={(e) => setGstPercent(e.target.value)} placeholder="GST %" className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Stock</label>
              <input type="number" required value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Stock" className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
            </div>
          </div>
          <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="Product Image URL (Optional)" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Active for POS Billing
          </label>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold uppercase cursor-pointer">
            {editId ? 'Update Product' : 'Save Product'}
          </button>
        </form>
      </div>

      {/* Right: Product Table */}
      <div className="lg:col-span-2 min-w-0 bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products..." className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[65vh] overflow-y-auto">
          {products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase())).map((p) => (
            <div key={p.id} className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{p.name}</p>
                <p className="text-xs text-slate-500">₹{p.price} • GST {p.gstPercent}% • Stock {p.stock} • {p.isActive ? 'Active' : 'Inactive'}</p>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <button onClick={() => startEdit(p)} className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button>
                <button onClick={() => handleDeleteProduct(p.id)} className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── 2. Customers & Billing History ───────────────────────────────────────────
export function CustomersView() {
  const { token, customers, syncAll } = usePosStore();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [history, setHistory] = useState<any[]>([]);
  const [selectedName, setSelectedName] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/v1/customers', { method: 'POST', body: JSON.stringify({ name, mobile, email, address }) }, token);
    setName(''); setMobile(''); setEmail(''); setAddress('');
    await syncAll();
  };

  const viewHistory = async (id: string, custName: string) => {
    const res = await apiFetch<{ invoices: any[] }>(`/api/v1/customers/${id}/history`, {}, token);
    setSelectedName(custName);
    setHistory(res.invoices);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
      <form onSubmit={handleAdd} className="min-w-0 bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 space-y-3 h-fit">
        <h3 className="text-sm font-bold">Add Customer</h3>
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer Name" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
        <input required value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="Mobile Number" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (Optional)" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
        <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Address (Optional)" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
        <button className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold uppercase cursor-pointer">Save Customer</button>
      </form>

      <div className="lg:col-span-2 min-w-0 space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {customers.map((c) => (
            <div key={c.id} className="py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate">{c.name} <span className="text-xs text-slate-400">({c.mobile})</span></p>
                <p className="text-xs text-slate-500">Visits: {c.visitCount} • Spent: ₹{c.totalSpent}</p>
              </div>
              <button onClick={() => viewHistory(c.id, c.name)} className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer shrink-0">
                Billing History
              </button>
            </div>
          ))}
        </div>

        {selectedName && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-2">
            <h4 className="text-sm font-bold">{selectedName} — Purchase History</h4>
            {history.length === 0 ? <p className="text-xs text-slate-400">No invoices found.</p> : history.map((h) => (
              <div key={h.id} className="flex justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{h.invoiceNumber} • {new Date(h.createdAt).toLocaleDateString()}</span>
                <span className="font-bold">₹{h.grandTotal} ({h.paymentMethod.toUpperCase()})</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── 3. Tables & Orders Management ────────────────────────────────────────────
export function OrdersTablesView() {
  const { token, tables, orders, tableDrafts, syncAll, openTableInPos, openTakeawayInPos } = usePosStore();
  const [newTableNumber, setNewTableNumber] = useState('');
  const [newTableCapacity, setNewTableCapacity] = useState('4');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableNumber.trim()) return;
    setErrorMsg('');
    setInfoMsg('');
    try {
      await apiFetch(
        '/api/v1/orders/tables',
        {
          method: 'POST',
          body: JSON.stringify({
            tableNumber: newTableNumber.trim(),
            capacity: Number(newTableCapacity) || 4,
          }),
        },
        token
      );
      setInfoMsg(`Table ${newTableNumber.trim()} added.`);
      setNewTableNumber('');
      await syncAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add table');
    }
  };

  const handleSendToKitchen = async (key: string) => {
    const draft = tableDrafts[key];
    if (!draft || draft.cart.length === 0) return;
    setBusyId(key);
    setErrorMsg('');
    setInfoMsg('');
    try {
      const isTakeaway = key === 'takeaway';
      const res = await apiFetch<{ order: { orderNumber: string } }>(
        '/api/v1/orders',
        {
          method: 'POST',
          body: JSON.stringify({
            orderType: isTakeaway ? 'takeaway' : 'dine_in',
            tableNumber: isTakeaway ? null : key,
            customerId: draft.selectedCustomer?.id || null,
            items: draft.cart,
          }),
        },
        token
      );
      setInfoMsg(`Order ${res.order.orderNumber} sent to kitchen for ${isTakeaway ? 'Takeaway' : `Table ${key}`}.`);
      await syncAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create order');
    } finally {
      setBusyId(null);
    }
  };

  const updateOrderStatus = async (id: string, status: string) => {
    setBusyId(id);
    setErrorMsg('');
    try {
      await apiFetch(`/api/v1/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }, token);
      await syncAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update order status');
    } finally {
      setBusyId(null);
    }
  };

  const runningDraftEntries = Object.entries(tableDrafts).filter(([, d]) => d.cart.length > 0);
  const filteredOrders = orders.filter((o) => statusFilter === 'all' || o.status === statusFilter);

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
          {errorMsg}
        </div>
      )}
      {infoMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
          {infoMsg}
        </div>
      )}

      {/* Restaurant Tables + Add Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black">Restaurant Tables ({tables.length})</h3>
            <p className="text-xs text-slate-500">Tap any table to open or edit its bill in POS</p>
          </div>

          <form onSubmit={handleAddTable} className="flex items-center gap-2">
            <input
              type="text"
              required
              value={newTableNumber}
              onChange={(e) => setNewTableNumber(e.target.value)}
              placeholder="Table # (e.g. 13)"
              className="w-32 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none"
            />
            <input
              type="number"
              min={1}
              max={20}
              value={newTableCapacity}
              onChange={(e) => setNewTableCapacity(e.target.value)}
              placeholder="Seats"
              className="w-16 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              + Add Table
            </button>
          </form>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 sm:gap-3">
          {tables.map((t) => {
            const draft = tableDrafts[t.tableNumber];
            const draftCount = draft?.cart.reduce((s, i) => s + i.quantity, 0) || 0;
            const isOccupied = t.status === 'occupied' || draftCount > 0;
            return (
              <button
                key={t.id}
                onClick={() => openTableInPos(t.tableNumber)}
                className={`p-3 rounded-xl border text-center transition-all active:scale-95 cursor-pointer ${
                  isOccupied
                    ? 'bg-amber-500/10 border-amber-400 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                    : 'bg-emerald-500/10 border-emerald-400/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                }`}
              >
                <p className="text-xs font-black">Table {t.tableNumber}</p>
                <p className="text-[10px] uppercase font-bold mt-0.5">
                  {draftCount > 0 ? `${draftCount} items • Open` : t.status}
                </p>
                <p className="text-[10px] opacity-75 mt-0.5">Seats {t.capacity}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Running Table Bills (from POS) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-3">
        <div>
          <h3 className="text-sm font-black">Running Table Bills ({runningDraftEntries.length})</h3>
          <p className="text-xs text-slate-500">Tables with items currently in POS bill — send to kitchen or open to edit</p>
        </div>

        {runningDraftEntries.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">No active table bills right now. Select a table above or in POS Billing.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {runningDraftEntries.map(([key, draft]) => {
              const isTakeaway = key === 'takeaway';
              const totalItems = draft.cart.reduce((s, i) => s + i.quantity, 0);
              const totalAmt = draft.cart.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
              return (
                <div key={key} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black">{isTakeaway ? 'Takeaway Order' : `Table ${key}`}</span>
                      <span className="text-xs font-black text-emerald-600">₹{totalAmt.toFixed(0)} ({totalItems} items)</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                      {draft.cart.map((c) => `${c.productName} ×${c.quantity}`).join(', ')}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => (isTakeaway ? openTakeawayInPos() : openTableInPos(key))}
                      className="flex-1 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Open in POS
                    </button>
                    <button
                      disabled={busyId === key}
                      onClick={() => handleSendToKitchen(key)}
                      className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                    >
                      {busyId === key ? 'Sending...' : 'Create Kitchen Order'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Kitchen / Table Orders */}
      <div className="min-w-0 bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-black">Orders ({filteredOrders.length})</h3>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
          >
            <option value="all">All Status</option>
            <option value="pending">Pending</option>
            <option value="preparing">Preparing</option>
            <option value="ready">Ready</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {filteredOrders.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">No orders found. Add items to a table and click "Create Kitchen Order" above.</p>
        ) : (
          filteredOrders.map((o) => (
            <div key={o.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold">{o.orderNumber} • {o.orderType === 'dine_in' ? `Table ${o.tableNumber}` : 'Takeaway'}</p>
                <p className="text-xs text-slate-500">₹{o.grandTotal} • Status: <strong className="uppercase">{o.status}</strong></p>
                {Array.isArray(o.items) && o.items.length > 0 && (
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {o.items.map((i) => `${i.productName} ×${i.quantity}`).join(', ')}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['pending', 'preparing', 'ready', 'completed', 'cancelled'].map((s) => (
                  <button
                    key={s}
                    disabled={busyId === o.id}
                    onClick={() => updateOrderStatus(o.id, s)}
                    className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold uppercase cursor-pointer ${
                      o.status === s
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ── 4. Sales History + Reprint + Cancel ──────────────────────────────────────
export function SalesHistoryView() {
  const { token, invoices, business, syncAll } = usePosStore();
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  const filtered = invoices.filter((inv) => {
    const matchSearch = inv.invoiceNumber.toLowerCase().includes(search.toLowerCase()) || (inv.customerName || '').toLowerCase().includes(search.toLowerCase());
    const matchPay = paymentFilter === 'all' || inv.paymentMethod === paymentFilter;
    const matchDate = !dateFilter || inv.createdAt.startsWith(dateFilter);
    return matchSearch && matchPay && matchDate;
  });

  const handleReprint = (inv: Invoice) => {
    if (!business) return;
    printViaSystemDialog({ business, invoice: inv, paperWidth: 80 });
  };

  const handleCancel = async (id: string) => {
    await apiFetch(`/api/v1/invoices/${id}/cancel`, { method: 'POST' }, token);
    await syncAll();
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search Invoice # or Customer..." className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
        <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
        <select value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
          <option value="all">All Payments</option>
          <option value="cash">Cash</option>
          <option value="upi">UPI</option>
          <option value="card">Card</option>
          <option value="split">Split</option>
        </select>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {filtered.map((inv) => (
          <div key={inv.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold">{inv.invoiceNumber} <span className={`text-[10px] uppercase px-2 py-0.5 rounded-full ${inv.status === 'cancelled' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>{inv.status}</span></p>
              <p className="text-xs text-slate-500">{new Date(inv.createdAt).toLocaleString()} • {inv.paymentMethod.toUpperCase()} • Sync: {inv.syncStatus}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-base font-black">₹{inv.grandTotal}</span>
              <button onClick={() => handleReprint(inv)} className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer" title="Reprint Invoice"><Printer className="w-4 h-4" /></button>
              {inv.status !== 'cancelled' && (
                <button onClick={() => handleCancel(inv.id)} className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 cursor-pointer" title="Cancel Bill"><XCircle className="w-4 h-4" /></button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 5. Reports + CSV/Print Export ────────────────────────────────────────────
export function ReportsView() {
  const { token } = usePosStore();
  const getLocalDate = () => {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
  };
  const [fromDate, setFromDate] = useState(getLocalDate);
  const [toDate, setToDate] = useState(getLocalDate);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadReport = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<any>(`/api/v1/reports/sales?fromDate=${fromDate}&toDate=${toDate}`, {}, token);
      setReport(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load sales report');
    } finally {
      setLoading(false);
    }
  }, [token, fromDate, toDate]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const exportCsv = () => {
    if (!report) return;
    const rows = [
      ['Product', 'Quantity', 'Revenue'],
      ...(report.topProducts || []).map((p: any) => [p.productName, p.quantity, p.revenue]),
    ];
    const csv = '\uFEFF' + rows.map((r) => r.join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `POS_Sales_Report_${fromDate}_to_${toDate}.csv`;
    a.click();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-full sm:w-auto px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-full sm:w-auto px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
        <button onClick={loadReport} disabled={loading} className="col-span-2 sm:col-span-1 px-4 py-2.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60">
          {loading ? 'Loading...' : 'Generate Report'}
        </button>
        {report && (
          <>
            <button onClick={exportCsv} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Export Excel (CSV)
            </button>
            <button onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Printer className="w-3.5 h-3.5" /> Export PDF / Print
            </button>
          </>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
          {errorMsg}
        </div>
      )}

      {loading && !report && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
          Loading sales report...
        </div>
      )}

      {report && (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <h4 className="text-sm font-bold mb-2">GST &amp; Sales Summary</h4>
            <p>Total Bills: <strong>{report.summary.total_bills}</strong></p>
            <p>Subtotal: <strong>₹{Number(report.summary.subtotal || 0).toFixed(2)}</strong></p>
            <p>Total Discounts: <strong>₹{Number(report.summary.discounts || 0).toFixed(2)}</strong></p>
            <p>Total GST: <strong>₹{Number(report.summary.gst_total || 0).toFixed(2)}</strong></p>
            <p className="text-base font-black text-emerald-600">Net Grand Total: ₹{Number(report.summary.grand_total || 0).toFixed(2)}</p>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <h4 className="text-sm font-bold mb-2">Payment-wise Breakdown</h4>
            {(report.byPaymentMethod || []).length === 0 ? (
              <p className="text-slate-400">No payments in selected date range.</p>
            ) : (
              (report.byPaymentMethod || []).map((pm: any) => (
                <div key={pm.method} className="flex justify-between">
                  <span className="uppercase font-bold">{pm.method} ({pm.bills} bills)</span>
                  <span className="font-black">₹{Number(pm.total || 0).toFixed(2)}</span>
                </div>
              ))
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <h4 className="text-sm font-bold mb-2">GST Slab Breakdown</h4>
            {(report.gstBreakdown || []).length === 0 ? (
              <p className="text-slate-400">No GST records in selected date range.</p>
            ) : (
              (report.gstBreakdown || []).map((g: any) => (
                <div key={g.rate} className="flex justify-between">
                  <span className="font-bold">GST {g.rate}% (Taxable: ₹{Number(g.taxable || 0).toFixed(2)})</span>
                  <span className="font-black">CGST ₹{Number(g.cgst || 0).toFixed(2)} + SGST ₹{Number(g.sgst || 0).toFixed(2)}</span>
                </div>
              ))
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <h4 className="text-sm font-bold mb-2">Top Selling Products</h4>
            {(report.topProducts || []).length === 0 ? (
              <p className="text-slate-400">No products sold in selected date range.</p>
            ) : (
              (report.topProducts || []).map((p: any) => (
                <div key={p.productName} className="flex justify-between">
                  <span className="font-bold">{p.productName} (×{p.quantity})</span>
                  <span className="font-black text-emerald-600">₹{Number(p.revenue || 0).toFixed(2)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── 6. Printer Settings Screen ───────────────────────────────────────────────
export function PrinterSettingsView() {
  const { token, printers, business, syncAll } = usePosStore();
  const [name, setName] = useState('Counter Thermal Printer');
  const [type, setType] = useState<PrinterType>('usb');
  const [address, setAddress] = useState('');
  const [port, setPort] = useState('9100');
  const [paperWidth, setPaperWidth] = useState<PaperWidth>(80);
  const [autoPrint, setAutoPrint] = useState(false);
  const [msg, setMsg] = useState('');

  const handleScan = async () => {
    setMsg('');
    try {
      const avail = await webPrinterService.getAvailability(type);
      if (!avail.available) {
        setMsg(avail.reason || 'Adapter unavailable on this browser.');
        return;
      }
      const found = await webPrinterService.scanPrinters(type);
      if (found[0]) {
        setName(found[0].name);
        setAddress(found[0].address);
        setMsg(`Connected & ready: ${found[0].name}`);
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Scan cancelled or failed');
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch(
      '/api/v1/printers',
      {
        method: 'POST',
        body: JSON.stringify({
          name,
          type,
          address: address || 'system-default',
          port: type === 'wifi' ? Number(port) : undefined,
          paperWidth,
          isDefault: true,
          autoPrint,
          platform: 'web',
        }),
      },
      token
    );
    setMsg('Printer saved!');
    await syncAll();
  };

  const handleTestPrint = async () => {
    try {
      await webPrinterService.testPrint(business?.name || 'DineFlow POS', paperWidth);
      setMsg('Test receipt sent to thermal printer!');
    } catch (err) {
      setMsg(
        err instanceof Error
          ? `${err.message} (Tip: Use "System Print" below if using Android Print / RawBT / Classic Bluetooth.)`
          : 'Connect a compatible printer first or use System Print.'
      );
    }
  };

  const handleSystemTestPrint = () => {
    if (!business) return;
    printViaSystemDialog({
      business,
      paperWidth,
      invoice: {
        id: 'test-print',
        businessId: business.id,
        invoiceNumber: 'TEST-001',
        orderType: 'dine_in',
        tableNumber: '1',
        items: [
          {
            productId: 'sample',
            productName: 'Test Print Item',
            quantity: 1,
            unitPrice: 100,
            grossAmount: 100,
            discountPercent: 0,
            discountTotal: 0,
            taxableAmount: 100,
            gstPercent: 5,
            cgstAmount: 2.5,
            sgstAmount: 2.5,
            gstAmount: 5,
            lineTotal: 105,
          },
        ],
        subtotal: 100,
        discountAmount: 0,
        billDiscountPercent: 0,
        cgstAmount: 2.5,
        sgstAmount: 2.5,
        gstAmount: 5,
        roundOff: 0,
        grandTotal: 105,
        paymentMethod: 'cash',
        status: 'paid',
        cashierId: 'system',
        deviceId: 'web-pos',
        syncStatus: 'synced',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
      <form onSubmit={handleAdd} className="min-w-0 bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 space-y-4">
        <h3 className="text-base font-bold">Add &amp; Configure Printer</h3>
        <div className="grid grid-cols-3 gap-2">
          {([
            { id: 'usb', label: 'USB', icon: Usb },
            { id: 'bluetooth', label: 'Bluetooth', icon: Bluetooth },
            { id: 'wifi', label: 'Wi-Fi / LAN', icon: Wifi },
          ] as const).map((pt) => {
            const Icon = pt.icon;
            return (
              <button
                type="button"
                key={pt.id}
                onClick={() => setType(pt.id)}
                className={`py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer ${
                  type === pt.id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {pt.label}
              </button>
            );
          })}
        </div>

        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Printer Name" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
        <div className="flex flex-col sm:flex-row gap-2">
          <input required value={address} onChange={(e) => setAddress(e.target.value)} placeholder={type === 'wifi' ? 'Printer IP (e.g. 192.168.1.50)' : 'Device Address / ID'} className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
          <button type="button" onClick={handleScan} className="px-3.5 py-2.5 sm:py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer shrink-0">Scan Printers</button>
        </div>

        {type === 'wifi' && (
          <input type="number" value={port} onChange={(e) => setPort(e.target.value)} placeholder="Port (Default 9100)" className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs" />
        )}

        <div className="flex gap-2">
          {([58, 80] as PaperWidth[]).map((w) => (
            <button type="button" key={w} onClick={() => setPaperWidth(w)} className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer ${paperWidth === w ? 'bg-slate-900 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>
              {w}mm Paper
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} />
          Auto-Print on Invoice Generation
        </label>

        {msg && <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">{msg}</p>}

        <div className="flex flex-wrap gap-2">
          <button type="submit" className="flex-1 min-w-[140px] py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold uppercase cursor-pointer">Save Printer</button>
          <button type="button" onClick={handleTestPrint} className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer">Test Print</button>
          <button type="button" onClick={handleSystemTestPrint} className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold cursor-pointer">System Print</button>
        </div>
      </form>

      <div className="min-w-0 bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 space-y-3">
        <h3 className="text-base font-bold">Configured Printers ({printers.length})</h3>
        {printers.map((p) => (
          <div key={p.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold truncate">{p.name} {p.isDefault && <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">Default</span>}</p>
              <p className="text-xs text-slate-500 uppercase truncate">{p.type} • {p.address} • {p.paperWidth}mm</p>
            </div>
            <div className="flex gap-2 shrink-0">
              <button
                onClick={async () => {
                  try {
                    await webPrinterService.connectPrinter(p);
                    setMsg(`Connected to ${p.name}`);
                  } catch (err) {
                    setMsg(err instanceof Error ? err.message : 'Connect failed');
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Connect
              </button>
              <button
                onClick={async () => {
                  await apiFetch(`/api/v1/printers/${p.id}`, { method: 'DELETE' }, token);
                  await syncAll();
                }}
                className="p-1.5 rounded-lg bg-rose-50 text-rose-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
