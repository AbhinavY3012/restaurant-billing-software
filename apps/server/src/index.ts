import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { initDatabase } from './db/pool';
import { wsHub } from './realtime/wsHub';
import { authRouter } from './routes/auth';
import { catalogRouter } from './routes/catalog';
import { customersRouter } from './routes/customers';
import { invoicesRouter } from './routes/invoices';
import { ordersRouter } from './routes/orders';
import { reportsRouter } from './routes/reports';
import { printersRouter } from './routes/printers';
import { syncRouter } from './routes/sync';

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: env.corsOrigin, credentials: true }));
app.use(express.json({ limit: '5mb' }));

app.get('/api/v1/health', (_req, res) => {
  res.json({ status: 'ok', service: 'dineflow-billing-server', timestamp: new Date().toISOString() });
});

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/catalog', catalogRouter);
app.use('/api/v1/customers', customersRouter);
app.use('/api/v1/invoices', invoicesRouter);
app.use('/api/v1/orders', ordersRouter);
app.use('/api/v1/reports', reportsRouter);
app.use('/api/v1/printers', printersRouter);
app.use('/api/v1/sync', syncRouter);

// Serve built Admin Panel SPA at /admin if available
const adminDistDir = path.resolve(__dirname, '../../admin/dist');
if (process.env.BILLING_SERVE_WEB !== 'false' && fs.existsSync(adminDistDir)) {
  app.use('/admin', express.static(adminDistDir));
  app.get(['/admin', '/admin/*'], (_req, res) => {
    res.sendFile(path.join(adminDistDir, 'index.html'));
  });
}

// Serve built Web POS PWA if available (ideal for single-service Render / VPS hosting)
const webDistDir = path.resolve(__dirname, '../../web/dist');
if (process.env.BILLING_SERVE_WEB !== 'false' && fs.existsSync(webDistDir)) {
  app.get('/manifest.webmanifest', (_req, res) => {
    res.type('application/manifest+json');
    res.sendFile(path.join(webDistDir, 'manifest.webmanifest'));
  });
  app.get('/sw.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/javascript');
    res.sendFile(path.join(webDistDir, 'sw.js'));
  });
  app.use(express.static(webDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
      next();
      return;
    }
    res.sendFile(path.join(webDistDir, 'index.html'));
  });
}

const server = http.createServer(app);
wsHub.attach(server);

initDatabase()
  .then(() => {
    server.listen(env.port, '0.0.0.0', () => {
      console.log(`[billing-server] Listening on http://0.0.0.0:${env.port} (WS: /ws/billing)`);
    });
  })
  .catch((err) => {
    console.error('[billing-server] Database initialization failed:', err);
    process.exit(1);
  });
