import { Download, Smartphone, Monitor, Share, PlusSquare, CheckCircle2, X, ShieldAlert } from 'lucide-react';
import { BeforeInstallPromptEvent, detectPlatform, isSecureOriginForPwa } from '../lib/pwa';

interface InstallPwaModalProps {
  isOpen: boolean;
  onClose: () => void;
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  onTriggerNativeInstall: () => Promise<void>;
}

export function InstallPwaModal({
  isOpen,
  onClose,
  deferredPrompt,
  isInstalled,
  onTriggerNativeInstall,
}: InstallPwaModalProps) {
  if (!isOpen) return null;

  const platform = detectPlatform();
  const secureOrigin = isSecureOriginForPwa();

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 pb-8 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-600/20">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">Install DineFlow POS</h3>
              <p className="text-xs text-slate-500">Use as a standalone offline-ready app</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!secureOrigin && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-amber-800 dark:text-amber-200 text-xs">
            <ShieldAlert className="w-5 h-5 flex-shrink-0 mt-0.5 text-amber-600" />
            <div className="space-y-1">
              <p className="font-bold">HTTPS Required for Mobile App Install</p>
              <p className="leading-relaxed">
                You are currently opening <code className="px-1 py-0.5 rounded bg-amber-500/15 font-mono">{window.location.origin}</code> over HTTP. Mobile browsers (Android Chrome &amp; iOS Safari) only allow full PWA installation over <strong>HTTPS</strong> (e.g. Render, Railway, or Cloudflare Tunnel).
              </p>
            </div>
          </div>
        )}

        {isInstalled ? (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
            <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
            <span>DineFlow POS is already installed and running in standalone mode!</span>
          </div>
        ) : deferredPrompt ? (
          <button
            onClick={onTriggerNativeInstall}
            className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Install App Now ({platform === 'android' ? 'Android' : 'Desktop'})</span>
          </button>
        ) : null}

        {/* Platform Guides */}
        <div className="space-y-3 text-xs">
          {/* Android Chrome */}
          <div className={`p-4 rounded-2xl border ${platform === 'android' ? 'border-emerald-500 bg-emerald-500/5' : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40'}`}>
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white mb-1.5">
              <Smartphone className="w-4 h-4 text-emerald-600" />
              <span>Android (Chrome)</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-300">
              <li>Open this URL in <strong>Google Chrome</strong> over HTTPS.</li>
              <li>Tap <strong>Install App Now</strong> above, or tap the <strong>⋮ Menu</strong> in Chrome.</li>
              <li>Select <strong>Install app</strong> / <strong>Add to Home screen</strong> and confirm.</li>
            </ol>
          </div>

          {/* iPhone / iPad Safari */}
          <div className={`p-4 rounded-2xl border ${platform === 'ios' ? 'border-emerald-500 bg-emerald-500/5' : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40'}`}>
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white mb-1.5">
              <Share className="w-4 h-4 text-blue-600" />
              <span>iPhone &amp; iPad (Safari)</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-300">
              <li>Open this URL in <strong>Apple Safari</strong> (required on iOS).</li>
              <li>Tap the <strong>Share</strong> button (<Share className="w-3 h-3 inline" />) at the bottom of Safari.</li>
              <li>Scroll down and tap <strong>Add to Home Screen</strong> (<PlusSquare className="w-3 h-3 inline" />).</li>
              <li>Tap <strong>Add</strong> in the top-right corner to launch as a standalone app.</li>
            </ol>
          </div>

          {/* Windows PC Chrome / Edge */}
          <div className={`p-4 rounded-2xl border ${platform === 'windows' ? 'border-emerald-500 bg-emerald-500/5' : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40'}`}>
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white mb-1.5">
              <Monitor className="w-4 h-4 text-purple-600" />
              <span>Windows PC (Chrome / Edge)</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-300">
              <li>Open in <strong>Chrome</strong> or <strong>Microsoft Edge</strong>.</li>
              <li>Click the <strong>Install icon</strong> in the address bar or <strong>Install App Now</strong> above.</li>
              <li>Pin DineFlow POS to your Windows Taskbar or Desktop.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
