import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { pool } from './db.js';
import { migrate } from './migrate.js';
import { HttpError, wrap } from './util.js';
import { router as authRouter } from './routes/auth.js';
import { router as subRouter, webhookRouter } from './routes/subscription.js';
import { router as restaurantRouter } from './routes/restaurant.js';
import { router as mediaRouter } from './routes/media.js';
import { router as catalogRouter } from './routes/catalog.js';
import { router as tablesRouter } from './routes/tables.js';
import { router as ordersRouter, publicRouter } from './routes/orders.js';
import { router as insightsRouter } from './routes/insights.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
        frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
        connectSrc: ["'self'", 'blob:', 'data:', 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'", 'data:'],
        workerSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        formAction: ["'self'", 'https://api.razorpay.com'],
      },
    },
  }));
  app.use(cors({ origin: [config.clientUrl, config.publicAppUrl], credentials: false }));
  // Razorpay webhook needs the raw body for signature verification, so mount it before express.json().
  app.use('/api/subscription/webhook', express.raw({ type: '*/*', limit: '1mb' }), webhookRouter);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/public', rateLimit({ windowMs: 60_000, limit: config.isProd ? 60 : 600, standardHeaders: true, legacyHeaders: false }));

  if (!process.env.VERCEL) {
    fs.mkdirSync(config.uploadDir, { recursive: true });
    app.use('/uploads', express.static(config.uploadDir, { maxAge: '7d', index: false, dotfiles: 'deny' }));
  }

  app.get('/api/health', wrap(async (_req, res) => { await pool.query('SELECT 1'); res.json({ ok: true }); }));
  app.use('/api/auth', authRouter);
  app.use('/api/subscription', subRouter);
  app.use('/api/restaurant', restaurantRouter);
  if (process.env.VERCEL) {
    app.use('/api/media', (_req, res) => res.status(503).json({ error: 'Persistent media storage is not configured.' }));
  } else {
    app.use('/api/media', mediaRouter);
  }
  app.use('/api/catalog', catalogRouter);
  app.use('/api/tables', tablesRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/insights', insightsRouter);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

  // Optional: serve the built frontend from the same process (single-server deployment).
  const dist = path.resolve(config.root, '../client/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'That file is too large' });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    const status = err.status || 500;
    if (status >= 500 && status !== 501) console.error(err);
    res.status(status).json({ error: status >= 500 && config.isProd ? 'Something went wrong' : err.message, code: err.details?.code });
  });
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await migrate();
  createApp().listen(config.port, () => {
    console.log(`QR MENU PRO API listening on http://localhost:${config.port}`);
    console.log(`Payments: ${config.razorpayEnabled ? 'Razorpay LIVE/TEST keys' : config.devPayments ? 'DEV MODE (no real money)' : 'NOT CONFIGURED'}`);
  });
}
