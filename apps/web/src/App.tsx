import { useEffect, useState } from 'react';
import {
  LayoutDashboard, Receipt, Package, Users, Utensils, History, BarChart3,
  Printer, LogOut, Sun, Moon, Wifi, WifiOff, RefreshCw, Menu, X, Download, Sparkles, CheckCircle2,
} from 'lucide-react';
import { usePosStore } from './store/usePosStore';
import { LoginScreen } from './components/LoginScreen';
import { DashboardView } from './components/DashboardView';
import { BillingPosView } from './components/BillingPosView';
import {
  CatalogView,
  CustomersView,
  OrdersTablesView,
  SalesHistoryView,
  ReportsView,
  PrinterSettingsView,
} from './components/ManagementViews';
import { InstallPwaModal } from './components/InstallPwaModal';
import {
  applyAppUpdate,
  BeforeInstallPromptEvent,
  isStandaloneMode,
  registerPwaServiceWorker,
} from './lib/pwa';

type Tab = 'dashboard' | 'billing' | 'catalog' | 'orders' | 'customers' | 'history' | 'reports' | 'printers';

export function App() {
  const {
    token,
    user,
    business,
    darkMode,
    isOnline,
    pendingSyncCount,
    activeTab: tab,
    setActiveTab: setTab,
    initFromStorage,
    toggleDarkMode,
    logout,
    flushOfflineQueue,
    connectWebSocket,
  } = usePosStore();

  const [mobileMenu, setMobileMenu] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(isStandaloneMode);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    initFromStorage();
    registerPwaServiceWorker(() => setUpdateReady(true));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowInstallModal(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [initFromStorage]);

  const handleNativeInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowInstallModal(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    return connectWebSocket();
  }, [token, connectWebSocket]);

  if (!token || !user || user.role !== 'manager') {
    return (
      <>
        {updateReady && (
          <div className="bg-emerald-600 text-white px-4 py-2 text-xs font-bold flex items-center justify-between">
            <span>New version of DineFlow POS is available!</span>
            <button onClick={applyAppUpdate} className="px-3 py-1 rounded-lg bg-white text-emerald-700 font-black cursor-pointer">
              Update Now
            </button>
          </div>
        )}
        <LoginScreen />
        <button
          onClick={() => setShowInstallModal(true)}
          className="fixed bottom-4 right-4 z-40 px-4 py-2.5 rounded-full bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold shadow-xl flex items-center gap-2 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>{isInstalled ? 'Installed' : 'Install App'}</span>
        </button>
        <InstallPwaModal
          isOpen={showInstallModal}
          onClose={() => setShowInstallModal(false)}
          deferredPrompt={deferredPrompt}
          isInstalled={isInstalled}
          onTriggerNativeInstall={handleNativeInstall}
        />
      </>
    );
  }

  const navItems: { id: Tab; label: string; icon: any }[] = [
    { id: 'billing', label: 'POS Billing', icon: Receipt },
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'orders', label: 'Tables & Orders', icon: Utensils },
    { id: 'catalog', label: 'Products & Categories', icon: Package },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'history', label: 'Sales History', icon: History },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'printers', label: 'Printer Settings', icon: Printer },
  ];

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top POS Bar */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 h-14 sm:h-16 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            onClick={() => setMobileMenu(!mobileMenu)}
            className="lg:hidden p-2 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0 cursor-pointer"
            aria-label="Toggle Menu"
          >
            {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          {user.hotelLogo ? (
            <img
              src={user.hotelLogo}
              alt={user.hotelName || business?.name || 'Hotel Logo'}
              className="w-9 h-9 rounded-xl object-cover border border-slate-200 dark:border-slate-700 bg-white shrink-0 shadow-sm"
            />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white hidden sm:flex items-center justify-center shrink-0 shadow-sm shadow-emerald-600/25">
              <Receipt className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-black tracking-tight truncate max-w-[150px] sm:max-w-xs">
              {user.hotelName || business?.name || 'DineFlow POS'}
            </h1>
            <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {user.name} • <span className="uppercase font-extrabold text-emerald-600 dark:text-emerald-400">{user.role}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {updateReady && (
            <button
              onClick={applyAppUpdate}
              className="px-2.5 sm:px-3 py-1.5 rounded-full bg-blue-600 text-white text-[11px] sm:text-xs font-bold flex items-center gap-1 animate-pulse cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">Update</span>
            </button>
          )}

          <button
            onClick={() => setShowInstallModal(true)}
            className={`px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              isInstalled
                ? 'bg-emerald-500/10 text-emerald-600'
                : 'bg-slate-900 dark:bg-emerald-600 text-white'
            }`}
            title="Install POS as Standalone App"
          >
            {isInstalled ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isInstalled ? 'App Installed' : 'Install App'}</span>
          </button>

          <div className={`px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 ${
            isOnline ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/15 text-amber-600'
          }`}>
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isOnline ? 'Online Sync' : 'Offline Mode'}</span>
          </div>

          {pendingSyncCount > 0 && (
            <button
              onClick={flushOfflineQueue}
              className="px-2.5 sm:px-3 py-1.5 rounded-full bg-amber-500 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> <span>{pendingSyncCount}</span>
            </button>
          )}

          <button onClick={toggleDarkMode} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 cursor-pointer" title="Toggle Dark Mode">
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          <button onClick={logout} className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 cursor-pointer" title="Logout">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex relative">
        {/* Mobile Drawer Backdrop */}
        {mobileMenu && (
          <div
            onClick={() => setMobileMenu(false)}
            className="lg:hidden fixed inset-0 top-14 z-30 bg-black/50 backdrop-blur-xs"
          />
        )}

        {/* Sidebar Navigation */}
        <aside className={`${mobileMenu ? 'fixed top-14 bottom-0 left-0 z-40 w-64 shadow-2xl overflow-y-auto' : 'hidden'} lg:block lg:w-60 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-3 space-y-1`}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => { setTab(item.id); setMobileMenu(false); }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Active View */}
        <main className="flex-1 min-w-0 p-3 sm:p-6 pb-24 lg:pb-6 overflow-x-hidden">
          {tab === 'dashboard' && <DashboardView />}
          {tab === 'billing' && <BillingPosView />}
          {tab === 'catalog' && <CatalogView />}
          {tab === 'orders' && <OrdersTablesView />}
          {tab === 'customers' && <CustomersView />}
          {tab === 'history' && <SalesHistoryView />}
          {tab === 'reports' && <ReportsView />}
          {tab === 'printers' && <PrinterSettingsView />}
        </main>
      </div>

      {/* Mobile Bottom Quick Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] grid grid-cols-5 gap-1">
        {([
          { id: 'billing', label: 'POS', icon: Receipt },
          { id: 'orders', label: 'Orders', icon: Utensils },
          { id: 'dashboard', label: 'Stats', icon: LayoutDashboard },
          { id: 'history', label: 'Bills', icon: History },
        ] as { id: Tab; label: string; icon: any }[]).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => { setTab(item.id); setMobileMenu(false); }}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-bold cursor-pointer ${
                active ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          onClick={() => setMobileMenu((v) => !v)}
          className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-bold cursor-pointer ${
            mobileMenu ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Menu className="w-4 h-4 mb-0.5" />
          <span>More</span>
        </button>
      </nav>

      <InstallPwaModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
        deferredPrompt={deferredPrompt}
        isInstalled={isInstalled}
        onTriggerNativeInstall={handleNativeInstall}
      />
    </div>
  );
}
