import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Users,
  CheckCircle2,
  XCircle,
  Search,
  RefreshCw,
  Mail,
  Phone,
  Lock,
  Eye,
  EyeOff,
  Edit3,
  Trash2,
  Power,
  X,
  Calendar,
  UserCheck,
  Copy,
  Check,
  KeyRound,
  AlertCircle,
  Building2,
  ImagePlus,
  BarChart3,
  IndianRupee,
  Receipt,
  TrendingUp,
} from 'lucide-react';
import type { Business, ManagerAnalytics, User } from '@billing/shared-types';
import { apiFetch } from '../lib/apiClient';

interface AdminPanelViewProps {
  token: string;
  user: User;
  business: Business | null;
}

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const maxSide = 192;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        // Use WebP/PNG at compact size (~5-25 KB) so DB & localStorage stay fast
        const compressed = canvas.toDataURL('image/webp', 0.85);
        resolve(compressed.startsWith('data:image/webp') ? compressed : canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(rawUrl);
      img.src = rawUrl;
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export function AdminPanelView({ token, user, business }: AdminPanelViewProps) {
  const [managers, setManagers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [hotelName, setHotelName] = useState('');
  const [hotelLogo, setHotelLogo] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [creating, setCreating] = useState(false);

  // Filter state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Edit modal state
  const [editingManager, setEditingManager] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editHotelName, setEditHotelName] = useState('');
  const [editHotelLogo, setEditHotelLogo] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Details & Analytics modal state
  const [selectedManager, setSelectedManager] = useState<User | null>(null);
  const [analytics, setAnalytics] = useState<ManagerAnalytics | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState('');

  const fetchManagers = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ managers: User[] }>('/api/v1/auth/managers', {}, token);
      setManagers(res.managers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load managers');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchManagers();
  }, [fetchManagers]);

  const openManagerAnalytics = async (mgr: User) => {
    setSelectedManager(mgr);
    setAnalytics(null);
    setAnalyticsError('');
    setLoadingAnalytics(true);
    try {
      const res = await apiFetch<ManagerAnalytics>(
        `/api/v1/auth/managers/${mgr.id}/analytics`,
        {},
        token
      );
      setAnalytics(res);
    } catch (err) {
      setAnalyticsError(err instanceof Error ? err.message : 'Failed to load manager analytics');
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#';
    let out = '';
    for (let i = 0; i < 10; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPassword(out);
    setShowPassword(true);
  };

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      /* ignore clipboard errors */
    }
  };

  const handleLogoFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5_000_000) {
      setError('Logo file must be under 5 MB');
      return;
    }
    try {
      const dataUrl = await readImageAsDataUrl(file);
      setter(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read logo file');
    }
  };

  const handleCreateManager = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setCreating(true);
    try {
      const res = await apiFetch<{ manager: User }>(
        '/api/v1/auth/managers',
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            phone: phone.trim() || undefined,
            hotelName: hotelName.trim() || undefined,
            hotelLogo: hotelLogo.trim() || undefined,
            password,
          }),
        },
        token
      );
      setManagers((prev) => [res.manager, ...prev]);
      setSuccessMsg(
        `Manager "${res.manager.name}" (${res.manager.email}) created! They can now log in to the Billing Software.`
      );
      setName('');
      setEmail('');
      setPhone('');
      setHotelName('');
      setHotelLogo('');
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create manager');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (mgr: User) => {
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiFetch<{ manager: User }>(
        `/api/v1/auth/managers/${mgr.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isActive: !mgr.isActive }),
        },
        token
      );
      setManagers((prev) =>
        prev.map((m) =>
          m.id === mgr.id
            ? { ...m, isActive: res.manager.isActive, updatedAt: res.manager.updatedAt }
            : m
        )
      );
      setSuccessMsg(
        `${mgr.name} is now ${
          res.manager.isActive ? 'Active (POS login enabled)' : 'Disabled (POS login blocked)'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const openEditModal = (mgr: User) => {
    setEditingManager(mgr);
    setEditName(mgr.name);
    setEditPhone(mgr.phone || '');
    setEditHotelName(mgr.hotelName || '');
    setEditHotelLogo(mgr.hotelLogo || '');
    setEditPassword('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingManager) return;
    setSavingEdit(true);
    setError('');
    setSuccessMsg('');
    try {
      const payload: Record<string, string> = {
        name: editName.trim(),
        phone: editPhone.trim(),
        hotelName: editHotelName.trim(),
        hotelLogo: editHotelLogo.trim(),
      };
      if (editPassword.trim()) {
        payload.password = editPassword;
      }
      const res = await apiFetch<{ manager: User }>(
        `/api/v1/auth/managers/${editingManager.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
        token
      );
      setManagers((prev) =>
        prev.map((m) =>
          m.id === editingManager.id
            ? {
                ...m,
                name: res.manager.name,
                phone: res.manager.phone,
                hotelName: res.manager.hotelName,
                hotelLogo: res.manager.hotelLogo,
                updatedAt: res.manager.updatedAt,
              }
            : m
        )
      );
      setSuccessMsg(`Updated details for "${res.manager.name}".`);
      setEditingManager(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update manager');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteManager = async (mgr: User) => {
    if (
      !window.confirm(
        `Delete manager "${mgr.name}" (${mgr.email})? They will no longer be able to log in.`
      )
    ) {
      return;
    }
    setError('');
    setSuccessMsg('');
    try {
      await apiFetch<{ deletedId: string }>(
        `/api/v1/auth/managers/${mgr.id}`,
        { method: 'DELETE' },
        token
      );
      setManagers((prev) => prev.filter((m) => m.id !== mgr.id));
      if (selectedManager?.id === mgr.id) {
        setSelectedManager(null);
      }
      setSuccessMsg(`Manager "${mgr.name}" has been deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete manager');
    }
  };

  const filteredManagers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return managers.filter((m) => {
      if (statusFilter === 'active' && !m.isActive) return false;
      if (statusFilter === 'inactive' && m.isActive) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.phone || '').toLowerCase().includes(q) ||
        (m.hotelName || '').toLowerCase().includes(q)
      );
    });
  }, [managers, search, statusFilter]);

  const activeCount = managers.filter((m) => m.isActive).length;
  const inactiveCount = managers.length - activeCount;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Top Overview Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-lg shadow-indigo-600/25">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
              Manager Access Management
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {business?.name || 'DineFlow POS'} • Logged in as{' '}
              <span className="font-bold text-slate-700 dark:text-slate-200">{user.name}</span>
            </p>
            <p className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold mt-1">
              Click any manager card below to view their full details and billing analysis.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchManagers}
          disabled={loading}
          className="self-start sm:self-center px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh List</span>
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex items-center gap-4 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Total Managers
            </p>
            <p className="text-2xl font-black mt-0.5">{managers.length}</p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex items-center gap-4 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Active (POS Allowed)
            </p>
            <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
              {activeCount}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex items-center gap-4 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <XCircle className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Disabled (Blocked)
            </p>
            <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-0.5">
              {inactiveCount}
            </p>
          </div>
        </div>
      </div>

      {/* Dismissible Alerts */}
      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs sm:text-sm text-rose-700 dark:text-rose-300 font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError('')} className="p-1 hover:opacity-70 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg('')} className="p-1 hover:opacity-70 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content Grid */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Create Manager Form */}
        <div className="w-full lg:w-[380px] xl:w-[420px] shrink-0 lg:sticky lg:top-22 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-black">Create Manager</h3>
              <p className="text-[11px] text-slate-400">New billing software login &amp; hotel branding</p>
            </div>
          </div>

          <form onSubmit={handleCreateManager} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Manager Full Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rahul Patil"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Hotel / Restaurant Name *
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  minLength={2}
                  value={hotelName}
                  onChange={(e) => setHotelName(e.target.value)}
                  placeholder="e.g. Hotel Royal Palace"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Hotel Logo (Optional)
              </label>
              <div className="flex items-center gap-3">
                {hotelLogo ? (
                  <div className="relative shrink-0">
                    <img
                      src={hotelLogo}
                      alt="Hotel Logo"
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setHotelLogo('')}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                      title="Remove logo"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <div className="w-12 h-12 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-400 shrink-0">
                    <ImagePlus className="w-5 h-5" />
                  </div>
                )}
                <div className="flex-1 space-y-1.5">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Upload Logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleLogoFileChange(e, setHotelLogo)}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="text"
                    value={hotelLogo.startsWith('data:') ? '' : hotelLogo}
                    onChange={(e) => setHotelLogo(e.target.value)}
                    placeholder="Or paste logo image URL"
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Email Address (POS Login ID) *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="manager@hotelroyal.com"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Mobile Number
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Login Password *
                </label>
                <button
                  type="button"
                  onClick={generatePassword}
                  className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Generate</span>
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-indigo-600/25 transition-all disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              <span>{creating ? 'Creating Account...' : 'Create Manager Account'}</span>
            </button>
          </form>
        </div>

        {/* Created Managers Directory */}
        <div className="w-full flex-1 min-w-0 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-base font-black">
                Created Managers ({filteredManagers.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any manager to view details &amp; billing analysis
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, hotel, email..."
                  className="w-full sm:w-56 pl-10 pr-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs outline-none focus:border-indigo-500"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold outline-none cursor-pointer"
              >
                <option value="all">All Status</option>
                <option value="active">Active Only</option>
                <option value="inactive">Disabled Only</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Loading manager accounts...
            </div>
          ) : filteredManagers.length === 0 ? (
            <div className="py-14 text-center space-y-2.5">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                <Users className="w-7 h-7" />
              </div>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                No manager accounts found
              </p>
              <p className="text-xs text-slate-400 max-w-xs mx-auto">
                Create a manager account using the form on the left. Only created managers can log in to the Billing Software.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredManagers.map((mgr) => (
                <div
                  key={mgr.id}
                  onClick={() => openManagerAnalytics(mgr)}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-indigo-500/60 hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="relative shrink-0">
                      {mgr.hotelLogo ? (
                        <img
                          src={mgr.hotelLogo}
                          alt={mgr.hotelName || mgr.name}
                          className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-slate-700 bg-white shadow-sm"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white font-black text-base flex items-center justify-center shadow-sm">
                          {mgr.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-900 ${
                          mgr.isActive ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                      />
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-black text-sm text-slate-900 dark:text-white truncate">
                          {mgr.name}
                        </h4>
                        {mgr.hotelName && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] font-black flex items-center gap-1">
                            <Building2 className="w-3 h-3" />
                            {mgr.hotelName}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            mgr.isActive
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {mgr.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                        <span className="flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-slate-400" />
                          <span>{mgr.email}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyText(mgr.id, mgr.email);
                            }}
                            className="p-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            title="Copy email"
                          >
                            {copiedId === mgr.id ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          <span>{mgr.phone || 'No phone'}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          Created: {new Date(mgr.createdAt).toLocaleString()}
                        </span>
                        {mgr.createdByName && (
                          <span className="flex items-center gap-1">
                            <UserCheck className="w-3 h-3" />
                            By: {mgr.createdByName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-2 shrink-0 self-end sm:self-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => openManagerAnalytics(mgr)}
                      className="px-3 py-2 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="View Details & Analytics"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>Analysis</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleStatus(mgr)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        mgr.isActive
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20'
                      }`}
                      title={mgr.isActive ? 'Disable login access' : 'Enable login access'}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{mgr.isActive ? 'Disable' : 'Enable'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(mgr)}
                      className="p-2 rounded-xl bg-slate-200/80 dark:bg-slate-700/80 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                      title="Edit Manager / Reset Password"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteManager(mgr)}
                      className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 transition-colors cursor-pointer"
                      title="Delete Manager"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Manager Details & Analytics Modal */}
      {selectedManager && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3.5 min-w-0">
                {selectedManager.hotelLogo ? (
                  <img
                    src={selectedManager.hotelLogo}
                    alt={selectedManager.hotelName || selectedManager.name}
                    className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 bg-white shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white font-black text-xl flex items-center justify-center shrink-0">
                    {selectedManager.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-black truncate">{selectedManager.name}</h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        selectedManager.isActive
                          ? 'bg-emerald-500/10 text-emerald-600'
                          : 'bg-rose-500/10 text-rose-600'
                      }`}
                    >
                      {selectedManager.isActive ? 'Active' : 'Disabled'}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    {selectedManager.hotelName || business?.name || 'No hotel name set'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedManager.email} {selectedManager.phone ? `• ${selectedManager.phone}` : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedManager(null)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingAnalytics ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Loading manager details &amp; billing analysis...
              </div>
            ) : analyticsError ? (
              <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {analyticsError}
              </div>
            ) : analytics ? (
              <div className="space-y-5">
                {/* Summary KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      <IndianRupee className="w-3.5 h-3.5" />
                      <span>Total Revenue</span>
                    </div>
                    <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                      ₹{analytics.summary.totalRevenue.toLocaleString('en-IN')}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/20">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Total Bills</span>
                    </div>
                    <p className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                      {analytics.summary.totalBills}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {analytics.summary.paidBills} paid • {analytics.summary.cancelledBills} cancelled
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                      <TrendingUp className="w-3.5 h-3.5" />
                      <span>Today&apos;s Sales</span>
                    </div>
                    <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1">
                      ₹{analytics.summary.todaysSales.toLocaleString('en-IN')}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {analytics.summary.todaysBills} bills today
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-purple-500/10 border border-purple-500/20">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-purple-700 dark:text-purple-300">
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>Avg Bill Value</span>
                    </div>
                    <p className="text-xl font-black text-purple-600 dark:text-purple-400 mt-1">
                      ₹{analytics.summary.averageBillValue.toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>

                {/* Account Metadata + Payment Breakdown */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    <h4 className="font-black text-sm">Account Details</h4>
                    <p>Hotel Name: <strong>{analytics.manager.hotelName || 'Not specified'}</strong></p>
                    <p>Manager Name: <strong>{analytics.manager.name}</strong></p>
                    <p>Email: <strong>{analytics.manager.email}</strong></p>
                    <p>Phone: <strong>{analytics.manager.phone || 'Not specified'}</strong></p>
                    <p>Created On: <strong>{new Date(analytics.manager.createdAt).toLocaleString()}</strong></p>
                    {analytics.manager.createdByName && (
                      <p>Created By: <strong>{analytics.manager.createdByName}</strong></p>
                    )}
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    <h4 className="font-black text-sm">Payment Breakdown</h4>
                    {analytics.byPaymentMethod.length === 0 ? (
                      <p className="text-slate-400 py-4">No paid bills generated by this manager yet.</p>
                    ) : (
                      analytics.byPaymentMethod.map((pm) => (
                        <div key={pm.method} className="flex items-center justify-between py-1 border-b border-slate-200/60 dark:border-slate-700/60 last:border-0">
                          <span className="uppercase font-bold">{pm.method} ({pm.bills} bills)</span>
                          <span className="font-black text-emerald-600">₹{pm.total.toLocaleString('en-IN')}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Recent Invoices */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <h4 className="font-black text-sm">Recent Bills by {analytics.manager.name}</h4>
                  {analytics.recentInvoices.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">No invoices generated yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-700">
                      {analytics.recentInvoices.map((inv) => (
                        <div key={inv.id} className="py-2 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-bold">{inv.invoiceNumber}</p>
                            <p className="text-[11px] text-slate-400">
                              {inv.orderType === 'dine_in' ? `Table ${inv.tableNumber || '-'}` : 'Takeaway'} • {inv.paymentMethod.toUpperCase()} • {new Date(inv.createdAt).toLocaleString()}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-black text-emerald-600">₹{inv.grandTotal}</p>
                            <span className="text-[10px] uppercase font-bold text-slate-400">{inv.status}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Edit Manager Modal */}
      {editingManager && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-black">Edit Manager</h3>
                <p className="text-xs text-slate-400">{editingManager.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingManager(null)}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Manager Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Hotel / Restaurant Name
                </label>
                <input
                  type="text"
                  value={editHotelName}
                  onChange={(e) => setEditHotelName(e.target.value)}
                  placeholder="Hotel Royal Palace"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Hotel Logo
                </label>
                <div className="flex items-center gap-3">
                  {editHotelLogo && (
                    <img
                      src={editHotelLogo}
                      alt="Hotel Logo"
                      className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700 bg-white shrink-0"
                    />
                  )}
                  <label className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer">
                    <span>Change Logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleLogoFileChange(e, setEditHotelLogo)}
                      className="hidden"
                    />
                  </label>
                  {editHotelLogo && (
                    <button
                      type="button"
                      onClick={() => setEditHotelLogo('')}
                      className="text-xs font-bold text-rose-600 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Reset Password (leave blank to keep current)
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Optional new password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingManager(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
