# DineFlow POS — Cross-Platform Restaurant Billing & POS Software

Independent, multi-business Restaurant Billing & POS platform located in `billing-software/`, completely isolated from the existing Hotel Management Website.

## Architecture
- `apps/server`: Node.js + Express + TypeScript + PostgreSQL + JWT + WebSocket (`/api/v1/*`, `/ws/billing`, port `4100`)
- `apps/web`: React + TypeScript + Tailwind CSS + Zustand + IndexedDB offline queue + Recharts + WebUSB/System Print (port `5180`)
- `apps/mobile`: Genuine React Native (Android & iOS) + React Navigation + SQLite offline DB + ESC/POS Bluetooth/USB OTG/Wi-Fi printer adapters
- `packages/shared-types`: Shared TypeScript contracts
- `packages/billing-engine`: Precision GST, discounts, round-off, and shared 58mm/80mm receipt formatting
- `packages/validation`: Zod request/payload schemas
- `packages/printer-core`: ESC/POS byte encoder + `UnifiedPrinterService` + `PrinterAdapter` interfaces
- `database/migrations` & `database/seeds`: 16 PostgreSQL tables with `business_id` isolation

## Quick Start (Local Development)
```bash
cd billing-software
docker compose up -d
npm install
npm run build:packages
npm run migrate -w @billing/server
npm run seed -w @billing/server
npm run dev:server
# In a second terminal:
npm run dev:web
```
Demo Owner Login: `owner@hotelroyal.com` / `Admin@123`
