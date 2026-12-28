import { useEffect, useMemo, useState } from 'react';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { IndianRupee, Receipt, TrendingUp, Clock, CheckCircle2, RefreshCw } from 'lucide-react';
import { usePosStore } from '../store/usePosStore';

export function DashboardView() {
  const { dashboard, invoices, orders, syncAll } = usePosStore();
  const [chartTab, setChartTab] = useState<'daily' | 'monthly'>('daily');
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await syncAll();
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    syncAll();
  }, [syncAll]);

  const cur = '₹';
  const paidInvoices = useMemo(() => invoices.filter((i) => i.status === 'paid'), [invoices]);
  const todaysSales =
    dashboard?.todaysTotalSales ??
    paidInvoices.reduce((s, i) => s + i.grandTotal, 0);
  const todaysBills = dashboard?.todaysTotalBills ?? paidInvoices.length;
  const totalRevenue =
    dashboard?.totalRevenue ??
    paidInvoices.reduce((s, i) => s + i.grandTotal, 0);
  const pendingOrders =
    dashboard?.pendingOrders ??
    orders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled').length;
  const completedOrders =
    dashboard?.completedOrders ??
    orders.filter((o) => o.status === 'completed').length;
  const recent = dashboard?.recentTransactions?.length
    ? dashboard.recentTransactions
    : invoices.slice(0, 8);

  const fallbackDailyChart = useMemo(() => {
    const map = new Map<string, { label: string; sales: number; bills: number }>();
    for (const inv of paidInvoices) {
      const d = new Date(inv.createdAt);
      const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      const prev = map.get(label) || { label, sales: 0, bills: 0 };
      prev.sales = Number((prev.sales + inv.grandTotal).toFixed(2));
      prev.bills += 1;
      map.set(label, prev);
    }
    return Array.from(map.values()).slice(-14);
  }, [paidInvoices]);

  const fallbackMonthlyChart = useMemo(() => {
    const map = new Map<string, { label: string; sales: number; bills: number }>();
    for (const inv of paidInvoices) {
      const d = new Date(inv.createdAt);
      const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      const prev = map.get(label) || { label, sales: 0, bills: 0 };
      prev.sales = Number((prev.sales + inv.grandTotal).toFixed(2));
      prev.bills += 1;
      map.set(label, prev);
    }
    return Array.from(map.values()).slice(-12);
  }, [paidInvoices]);

  const chartData =
    chartTab === 'daily'
      ? dashboard?.dailyChart?.length
        ? dashboard.dailyChart
        : fallbackDailyChart
      : dashboard?.monthlyChart?.length
        ? dashboard.monthlyChart
        : fallbackMonthlyChart;

  const kpis = [
    { label: "Today's Total Sales", value: `${cur}${todaysSales.toLocaleString('en-IN')}`, icon: IndianRupee, tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
    { label: "Today's Total Bills", value: String(todaysBills), icon: Receipt, tone: 'bg-blue-500/10 text-blue-600 dark:text-blue-400' },
    { label: 'Total Revenue', value: `${cur}${totalRevenue.toLocaleString('en-IN')}`, icon: TrendingUp, tone: 'bg-purple-500/10 text-purple-600 dark:text-purple-400' },
    { label: 'Pending Orders', value: String(pendingOrders), icon: Clock, tone: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
    { label: 'Completed Orders', value: String(completedOrders), icon: CheckCircle2, tone: 'bg-teal-500/10 text-teal-600 dark:text-teal-400' },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">Dashboard Overview</h2>
          <p className="text-xs text-slate-500">Live sales, bills, and order metrics</p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        {kpis.map((k, idx) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className={`bg-white dark:bg-slate-900 rounded-2xl p-3.5 sm:p-4 border border-slate-200 dark:border-slate-800 shadow-sm ${
                idx === kpis.length - 1 ? 'col-span-2 md:col-span-1' : ''
              }`}
            >
              <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center ${k.tone} mb-2.5 sm:mb-3`}>
                <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">{k.label}</p>
              <p className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white mt-0.5 sm:mt-1 truncate">{k.value}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        <div className="lg:col-span-2 min-w-0 bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Sales Analytics</h2>
              <p className="text-xs text-slate-500">Daily &amp; Monthly POS revenue trends</p>
            </div>
            <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-bold">
              <button
                onClick={() => setChartTab('daily')}
                className={`px-3 py-1.5 rounded-lg cursor-pointer ${chartTab === 'daily' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'}`}
              >
                Daily
              </button>
              <button
                onClick={() => setChartTab('monthly')}
                className={`px-3 py-1.5 rounded-lg cursor-pointer ${chartTab === 'monthly' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'}`}
              >
                Monthly
              </button>
            </div>
          </div>

          <div className="h-56 sm:h-72">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                {chartTab === 'daily' ? (
                  <AreaChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" opacity={0.25} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="sales" stroke="#10b981" fill="#10b981" fillOpacity={0.18} strokeWidth={3} />
                  </AreaChart>
                ) : (
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" opacity={0.25} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="sales" fill="#10b981" radius={[8, 8, 0, 0]} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Generate your first bill to view live sales charts.
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">Recent Transactions</h2>
          <div className="space-y-3">
            {recent.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">No recent bills yet.</p>
            ) : (
              recent.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{inv.invoiceNumber}</p>
                    <p className="text-[11px] text-slate-500">
                      {inv.orderType === 'dine_in' ? `Table ${inv.tableNumber || '-'}` : 'Takeaway'} • {inv.paymentMethod.toUpperCase()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-black text-emerald-600 dark:text-emerald-400">₹{inv.grandTotal}</p>
                    <span className="text-[10px] uppercase font-bold text-slate-400">{inv.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
