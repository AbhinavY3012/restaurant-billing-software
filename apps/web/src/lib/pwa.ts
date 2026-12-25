export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type DevicePlatform = 'ios' | 'android' | 'windows' | 'desktop';

export function detectPlatform(): DevicePlatform {
  const ua = navigator.userAgent.toLowerCase();
  const isIos =
    /iphone|ipad|ipod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIos) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/windows/.test(ua)) return 'windows';
  return 'desktop';
}

export function isStandaloneMode(): boolean {
  const mediaMatch = window.matchMedia?.('(display-mode: standalone)').matches;
  const iosStandalone = (navigator as any).standalone === true;
  return Boolean(mediaMatch || iosStandalone);
}

export function isSecureOriginForPwa(): boolean {
  if (typeof window === 'undefined') return true;
  return (
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  );
}

let swRegistration: ServiceWorkerRegistration | null = null;

export function registerPwaServiceWorker(onUpdateAvailable: () => void): void {
  if (!('serviceWorker' in navigator)) return;

  const register = async () => {
    try {
      const base = (import.meta as any).env?.BASE_URL || '/';
      const swUrl = `${base}sw.js`;
      const reg = await navigator.serviceWorker.register(swUrl, { scope: base });
      swRegistration = reg;

      if (reg.waiting) {
        onUpdateAvailable();
      }

      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            onUpdateAvailable();
          }
        });
      });

      // Periodically check for updates every 30 minutes
      setInterval(() => {
        reg.update().catch(() => undefined);
      }, 30 * 60 * 1000);
    } catch (err) {
      console.warn('[PWA] Service Worker registration skipped:', err);
    }
  };

  if (document.readyState === 'complete') {
    void register();
  } else {
    window.addEventListener('load', () => {
      void register();
    }, { once: true });
  }

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}

export function applyAppUpdate(): void {
  if (swRegistration?.waiting) {
    swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
  } else {
    window.location.reload();
  }
}
