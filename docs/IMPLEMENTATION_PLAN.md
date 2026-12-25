# Implementation Plan — Cross-Platform Restaurant Billing & POS Software

## Existing Project Analysis
- **Existing Web App (`src/` & `user-app/`):** Vite + React 18 + Tailwind CSS + React Router (hash routing) + Firebase/LAN sync (`server.mjs`, `vite.config.ts`) on port `5173`.
- **Isolation Guarantee:** Zero existing files (`src/`, `user-app/`, `server.mjs`, `package.json`, `vite.config.ts`, `render.yaml`) are modified. Everything for the POS lives inside `billing-software/` with its own dependencies, ports (`4100` for API/WS, `5180` for Web POS), PostgreSQL schema, and environment variables.

## Phase Breakdown
1. **Phase 1 — Workspace & Shared Packages:**
   - `@billing/shared-types`: All domain entities, DTOs, roles, printer & sync contracts.
   - `@billing/validation`: Zod schemas for auth, products, categories, customers, tables, orders, invoices, printers, and offline sync batches.
   - `@billing/billing-engine`: Precision decimal/paise-safe GST (CGST+SGST), item & bill discounts, round-off, atomic invoice number formatting, and shared 58mm/80mm text + HTML receipt generator.
   - `@billing/printer-core`: ESC/POS command builder (`ESC @`, bold, align, double-height, QR/divider, `GS V` cut) and unified `PrinterService` + Bluetooth, USB, and Wi-Fi adapter interfaces.
2. **Phase 2 — PostgreSQL Database & Express Backend (`apps/server`):**
   - 16 normalized PostgreSQL tables with `business_id` isolation, foreign keys, indexes, and transactional invoice numbering.
   - JWT + Refresh Token auth, bcrypt password hashing, RBAC (`owner`, `admin`, `cashier`, `staff`), REST APIs, WebSocket real-time hub, and idempotent offline sync endpoint.
3. **Phase 3 — Web POS Application (`apps/web`):**
   - React + TypeScript + Tailwind CSS + Zustand + IndexedDB offline queue + Recharts analytics + WebUSB/System Print + Light/Dark POS theme.
4. **Phase 4 — React Native Mobile App (`apps/mobile`):**
   - Genuine React Native (Android & iOS) app with React Navigation, 12 dedicated screens, SQLite offline-first store, background sync, and native BLE/USB OTG/Wi-Fi ESC/POS printer bridges.
5. **Phase 5 — Printer Integration:**
   - Separate Bluetooth, USB, and Wi-Fi adapters implementing `PrinterAdapter`, hardware capability checks, 58mm/80mm formatting, and Printer Settings screen.
6. **Phase 6–8 — Offline Sync, Testing & Deployment:**
   - Unit tests for `@billing/billing-engine`, server & web TypeScript builds, and complete setup/deployment documentation.
