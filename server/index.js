import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { pool } from './db/pool.js';
import { runMigrations } from './db/migrate.js';
import authRoutes from './routes/auth.js';
import companyRoutes from './routes/companies.js';
import clientRoutes from './routes/clients.js';
import productRoutes from './routes/products.js';
import invoiceRoutes from './routes/invoices.js';
import purchaseRoutes from './routes/purchases.js';
import expenseRoutes from './routes/expenses.js';
import receiptRoutes from './routes/receipts.js';
import dashboardRoutes from './routes/dashboard.js';
import aiRoutes from './routes/ai.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 4000);
app.set('trust proxy', 1);

let dbStatus = { connected: false, error: 'Checking PostgreSQL connection...' };

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || ['http://localhost:5174', 'http://127.0.0.1:5174'],
    credentials: true,
  })
);
app.use(express.json({ limit: '15mb' }));
app.use(cookieParser());

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    dbStatus = { connected: true, error: null };
    res.json({ ok: true, database: 'postgresql', ...dbStatus, version: '1.0.0' });
  } catch (err) {
    dbStatus = { connected: false, error: err.message };
    res.status(503).json({
      ok: false,
      database: 'postgresql',
      ...dbStatus,
    });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/products', productRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/purchases', purchaseRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/receipts', receiptRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/ai', aiRoutes);

// Serve built Vite SPA in production
const distDir = path.resolve(__dirname, '..', 'dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
  app.get('{*path}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[server]', err);
  if (err.code === 'ECONNREFUSED' || err.code === '28P01' || err.code === '3D000') {
    return res.status(503).json({
      error: `PostgreSQL connection failed (${err.code || err.message}). Check DATABASE_URL in .env.`,
    });
  }
  res.status(500).json({ error: err.message || 'Internal server error' });
});

async function start() {
  try {
    await runMigrations();
    dbStatus = { connected: true, error: null };
    console.log('[db] PostgreSQL connected & migrations up to date.');
  } catch (err) {
    dbStatus = { connected: false, error: err.message };
    console.warn(`[db] PostgreSQL not reachable yet: ${err.message}`);
    console.warn('[db] Server still starting so UI can display setup status. Configure DATABASE_URL in .env.');
  }

  app.listen(PORT, () => {
    console.log(`[zofo-new] API server listening on http://localhost:${PORT}`);
  });
}

start();
