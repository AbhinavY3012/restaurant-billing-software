# Production Deployment Guide

1. **PostgreSQL:** Provision PostgreSQL 15+ and set `BILLING_DATABASE_URL`. Run `npm run migrate -w @billing/server`.
2. **Backend (`apps/server`):** Set `BILLING_JWT_SECRET`, `BILLING_JWT_REFRESH_SECRET`, `BILLING_CORS_ORIGIN`, `BILLING_PORT=4100`. Build with `npm run build:server` and start with `npm run start -w @billing/server`.
3. **Web POS (`apps/web`):** Build with `npm run build:web` and serve `apps/web/dist` behind Nginx/Render with `/api/v1` and `/ws/billing` proxied to `apps/server`.
4. **Mobile (`apps/mobile`):** Install dependencies inside `apps/mobile`, link native Android/iOS pods (`cd ios && pod install`), configure your production API URL, and build release APK/AAB or IPA.
