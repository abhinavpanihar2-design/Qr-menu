import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isProd = process.env.NODE_ENV === 'production';

if ((isProd || process.env.VERCEL) && !process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL must be set when deploying QR MENU PRO.');
}

export const config = {
  isProd,
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL || 'postgres://qrmenu:qrmenu_dev@localhost:5432/qrmenu_pro',
  jwtSecret: process.env.JWT_SECRET || '',
  clientUrl: (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, ''),
  publicAppUrl: (process.env.PUBLIC_APP_URL || process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, ''),
  resetAppUrl: (process.env.PUBLIC_APP_URL || process.env.CLIENT_URL || '').replace(/\/$/, ''),
  resendApiKey: process.env.RESEND_API_KEY || '',
  resendEmailDomain: process.env.RESEND_EMAIL_DOMAIN || '',
  uploadDir: path.resolve(root, process.env.UPLOAD_DIR || 'uploads'),
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  // Dev payment mode is only allowed when Razorpay is NOT configured and we are NOT in production.
  devPayments: process.env.PAYMENTS_DEV_MODE === 'true' && !isProd,
  removeBgKey: process.env.REMOVE_BG_API_KEY || '',
  root,
};
config.razorpayEnabled = Boolean(config.razorpayKeyId && config.razorpayKeySecret);

if (!config.jwtSecret || config.jwtSecret.length < 16) {
  if (isProd) {
    console.error('FATAL: JWT_SECRET must be set (16+ chars) in production.');
    process.exit(1);
  }
  config.jwtSecret = 'dev-only-insecure-secret-change-me';
  console.warn('[config] JWT_SECRET missing - using an insecure development secret.');
}

export const PLANS = {
  monthly: { id: 'monthly', name: 'Monthly', amountPaise: 34900, months: 1 },
  quarterly: { id: 'quarterly', name: 'Quarterly', amountPaise: 74900, months: 3 },
};
