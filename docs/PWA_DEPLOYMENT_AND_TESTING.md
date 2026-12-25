# PWA Deployment & Installation Guide — DineFlow POS

## 1. Production HTTPS & API Configuration
PWAs require **HTTPS** (or `http://localhost` during local development) for Service Workers, IndexedDB persistence, `beforeinstallprompt`, WebUSB, and Web Bluetooth.

### Environment Variables (`apps/web/.env.production`)
```env
VITE_BILLING_API_URL=https://api.yourdomain.com
VITE_BILLING_WS_URL=wss://api.yourdomain.com/ws/billing
# Optional: set only if hosted under a subdirectory like https://yourdomain.com/billing/
VITE_BASE_PATH=/billing/
```

## 2. Hosting Under `/billing/` Subdirectory
If your existing Hotel Management Website is at `https://yourdomain.com/` and you want DineFlow POS at `https://yourdomain.com/billing/`:
1. Build the Web POS with `VITE_BASE_PATH=/billing/`:
   ```bash
   cd billing-software/apps/web
   VITE_BASE_PATH=/billing/ npm run build
   ```
2. Serve `billing-software/apps/web/dist` at `/billing/` (e.g., Nginx `alias` or Render rewrite):
   ```nginx
   location /billing/ {
     alias /var/www/dineflow-billing/dist/;
     try_files $uri $uri/ /billing/index.html;
   }
   location /api/v1/ {
     proxy_pass http://127.0.0.1:4100/api/v1/;
   }
   location /ws/billing {
     proxy_pass http://127.0.0.1:4100/ws/billing;
     proxy_http_version 1.1;
     proxy_set_header Upgrade $http_upgrade;
     proxy_set_header Connection "upgrade";
   }
   ```
3. Verify `https://yourdomain.com/billing/manifest.webmanifest` returns HTTP `200` (`application/manifest+json`) and `https://yourdomain.com/billing/sw.js` registers with scope `/billing/`.

## 3. Platform Installation Instructions
- **Android (Chrome):** Open the HTTPS URL in Chrome → tap **Install App** (or Chrome `⋮` → **Install app**).
- **iPhone & iPad (Safari):** Open the HTTPS URL in Safari → tap **Share** → **Add to Home Screen** → **Add**.
- **Windows PC (Chrome / Edge):** Open the HTTPS URL → click **Install App** in the POS header or the address-bar Install icon.

## 4. Browser Printer Compatibility Matrix
- **USB Thermal (Windows/Android Chrome & Edge):** Supported via **WebUSB** (`navigator.usb`) + **System Print** fallback (`58mm`/`80mm` HTML receipt).
- **Bluetooth Thermal:** Supported via **Web Bluetooth** (BLE GATT) on Chrome/Edge; **iOS Safari** does not support generic Web Bluetooth — use **AirPrint / System Print** or a manufacturer iOS SDK.
- **Wi-Fi / LAN Thermal:** Browsers sandbox raw TCP port `9100`; use **System Print** on Web or the React Native app for raw TCP:9100 ESC/POS.

## 5. Verification Checklist
- [ ] `manifest.webmanifest` loads with `192x192` and `512x512` PNG icons and `display: "standalone"`.
- [ ] Chrome DevTools → Application → Service Workers shows `sw.js` active and controlling the scope.
- [ ] Switch DevTools Network to **Offline**, reload the app → app shell loads from cache.
- [ ] Create a bill while offline → invoice saved to IndexedDB (`syncStatus: "pending"`), sync queue increments.
- [ ] Restore **Online** → pending queue flushes automatically via `/api/v1/sync/batch`; duplicate UUIDs are safely ignored.
- [ ] Deploy a new SW version → **Update Ready** banner appears and reloads cleanly on click.
