import dotenv from 'dotenv';
dotenv.config();

export const env = {
  port: Number(process.env.PORT || process.env.BILLING_PORT) || 4100,
  databaseUrl:
    process.env.BILLING_DATABASE_URL ||
    'postgresql://billing_user:billing_password@localhost:5433/dineflow_billing',
  jwtSecret: process.env.BILLING_JWT_SECRET || 'dev-billing-jwt-secret-change-me',
  jwtRefreshSecret: process.env.BILLING_JWT_REFRESH_SECRET || 'dev-billing-refresh-secret-change-me',
  corsOrigin: process.env.BILLING_CORS_ORIGIN || '*',
};
