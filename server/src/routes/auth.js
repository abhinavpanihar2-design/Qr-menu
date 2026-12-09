import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { one, q } from '../db.js';
import { signToken, auth, getActiveSubscription } from '../auth.js';
import { wrap, parse, z, HttpError } from '../util.js';
import { config } from '../config.js';

export const router = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.isProd ? 20 : 200, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again in a few minutes.' } });

const password = z.string().min(8, 'Use at least 8 characters').max(100).regex(/[A-Za-z]/, 'Include a letter').regex(/[0-9]/, 'Include a number');

router.post('/signup', limiter, wrap(async (req, res) => {
  const d = parse(z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(120),
    phone: z.string().trim().regex(/^[+]?[0-9 ()-]{8,16}$/, 'Enter a valid phone number'),
    password,
  }), req.body);
  if (await one('SELECT 1 FROM users WHERE lower(email)=lower($1)', [d.email])) throw new HttpError(409, 'An account with this email already exists');
  const hash = await bcrypt.hash(d.password, 11);
  const u = await one(`INSERT INTO users(name,email,phone,password_hash,role) VALUES ($1,$2,$3,$4,'owner') RETURNING id`, [d.name, d.email, d.phone, hash]);
  res.status(201).json({ token: signToken(u.id, false) });
}));

router.post('/login', limiter, wrap(async (req, res) => {
  const d = parse(z.object({ email: z.string().trim().email(), password: z.string().min(1), remember: z.boolean().optional() }), req.body);
  const u = await one('SELECT id, password_hash FROM users WHERE lower(email)=lower($1)', [d.email]);
  const ok = u && (await bcrypt.compare(d.password, u.password_hash));
  if (!ok) throw new HttpError(401, 'Email or password is incorrect');
  res.json({ token: signToken(u.id, d.remember) });
}));

// Everything the SPA needs to decide where to route the user.
router.get('/me', auth, wrap(async (req, res) => {
  const sub = await getActiveSubscription(req.user.ownerId);
  const restaurant = req.user.restaurantId
    ? await one(`SELECT r.*, s.currency, s.currency_symbol, s.tax_enabled, s.tax_name, s.tax_percent, s.opening_hours
                   FROM restaurants r JOIN restaurant_settings s ON s.restaurant_id=r.id WHERE r.id=$1`, [req.user.restaurantId])
    : null;
  res.json({
    user: { id: req.user.id, name: req.user.name, email: req.user.email, phone: req.user.phone, role: req.user.role },
    restaurant,
    subscription: { active: Boolean(sub), plan: sub?.plan || null, expiresAt: sub?.expires_at || null },
  });
}));

router.put('/profile', auth, wrap(async (req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(2).max(80), phone: z.string().trim().regex(/^[+]?[0-9 ()-]{8,16}$/) }), req.body);
  await q('UPDATE users SET name=$1, phone=$2 WHERE id=$3', [d.name, d.phone, req.user.id]);
  res.json({ ok: true });
}));

router.put('/password', auth, limiter, wrap(async (req, res) => {
  const d = parse(z.object({ currentPassword: z.string().min(1), newPassword: password }), req.body);
  const u = await one('SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
  if (!(await bcrypt.compare(d.currentPassword, u.password_hash))) throw new HttpError(400, 'Current password is incorrect');
  await q('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(d.newPassword, 11), req.user.id]);
  res.json({ ok: true });
}));

// Password reset. No email provider is bundled: the reset link is printed in the server console.
// Wire sendResetEmail() to your provider (SES, Resend, SendGrid...) before going live.
router.post('/forgot', limiter, wrap(async (req, res) => {
  const { email } = parse(z.object({ email: z.string().trim().email() }), req.body);
  const u = await one('SELECT id FROM users WHERE lower(email)=lower($1)', [email]);
  if (u) {
    const token = crypto.randomBytes(24).toString('hex');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    await q(`INSERT INTO password_resets(user_id,token_hash,expires_at) VALUES ($1,$2, now() + interval '30 minutes')`, [u.id, hash]);
    console.log(`[password-reset] ${config.clientUrl}/reset?token=${token}   (email delivery is not configured)`);
  }
  res.json({ ok: true, message: 'If that email is registered, a reset link has been sent.' });
}));

router.post('/reset', limiter, wrap(async (req, res) => {
  const d = parse(z.object({ token: z.string().min(10), newPassword: password }), req.body);
  const hash = crypto.createHash('sha256').update(d.token).digest('hex');
  const r = await one(`SELECT id, user_id FROM password_resets WHERE token_hash=$1 AND used=false AND expires_at>now()`, [hash]);
  if (!r) throw new HttpError(400, 'This reset link is invalid or has expired');
  await q('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(d.newPassword, 11), r.user_id]);
  await q('UPDATE password_resets SET used=true WHERE id=$1', [r.id]);
  res.json({ ok: true });
}));
