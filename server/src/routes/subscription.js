import { Router } from 'express';
import crypto from 'node:crypto';
import { one, many, tx } from '../db.js';
import { auth, requireRole } from '../auth.js';
import { wrap, parse, z, HttpError } from '../util.js';
import { config, PLANS } from '../config.js';

export const router = Router();
export const webhookRouter = Router();

const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// Marks a payment paid and creates the subscription. Idempotent: safe to call from verify + webhook.
async function activate(client, payment, razorpayPaymentId) {
  const p = (await client.query('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [payment.id])).rows[0];
  if (p.status === 'paid') return p;
  const plan = PLANS[p.plan];
  await client.query(`UPDATE payments SET status='paid', razorpay_payment_id=$2, paid_at=now(), failure_reason=NULL WHERE id=$1`, [p.id, razorpayPaymentId]);
  // Renewals stack: a new period starts when the current one ends.
  const cur = (await client.query(`SELECT max(expires_at) AS e FROM subscriptions WHERE user_id=$1 AND expires_at > now()`, [p.user_id])).rows[0].e;
  await client.query(
    `INSERT INTO subscriptions(user_id,payment_id,plan,starts_at,expires_at)
     VALUES ($1,$2,$3, COALESCE($4::timestamptz, now()), COALESCE($4::timestamptz, now()) + ($5 || ' months')::interval)`,
    [p.user_id, p.id, p.plan, cur, String(plan.months)]);
  return { ...p, status: 'paid' };
}

router.get('/plans', (_req, res) => {
  res.json({
    plans: Object.values(PLANS).map((p) => ({ ...p, price: p.amountPaise / 100 })),
    mode: config.razorpayEnabled ? 'razorpay' : config.devPayments ? 'dev' : 'unconfigured',
  });
});

router.use(auth, requireRole('owner'));

router.get('/', wrap(async (req, res) => {
  const current = await one(`SELECT s.plan, s.starts_at, s.expires_at, p.amount_paise FROM subscriptions s JOIN payments p ON p.id=s.payment_id
                              WHERE s.user_id=$1 AND s.starts_at<=now() AND s.expires_at>now() ORDER BY s.expires_at DESC LIMIT 1`, [req.user.id]);
  const last = await one(`SELECT s.plan, s.starts_at, s.expires_at, p.amount_paise FROM subscriptions s JOIN payments p ON p.id=s.payment_id
                           WHERE s.user_id=$1 ORDER BY s.expires_at DESC LIMIT 1`, [req.user.id]);
  const payments = await many(`SELECT id, plan, amount_paise, status, razorpay_order_id, razorpay_payment_id, failure_reason, dev_mode, created_at, paid_at
                                FROM payments WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`, [req.user.id]);
  const upcoming = await many(`SELECT plan, starts_at, expires_at FROM subscriptions WHERE user_id=$1 AND starts_at > now() ORDER BY starts_at`, [req.user.id]);
  res.json({ active: Boolean(current), current, last, upcoming, payments, mode: config.razorpayEnabled ? 'razorpay' : config.devPayments ? 'dev' : 'unconfigured' });
}));

router.post('/order', wrap(async (req, res) => {
  const { plan } = parse(z.object({ plan: z.enum(['monthly', 'quarterly']) }), req.body);
  const p = PLANS[plan]; // amount ALWAYS comes from the server, never the client.
  let orderId, devMode = false;
  if (config.razorpayEnabled) {
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64') },
      body: JSON.stringify({ amount: p.amountPaise, currency: 'INR', receipt: `sub_${Date.now()}`.slice(0, 40), notes: { userId: req.user.id, plan } }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new HttpError(502, `Razorpay could not create the order: ${j?.error?.description || r.status}`);
    orderId = j.id;
  } else if (config.devPayments) {
    orderId = 'order_dev_' + crypto.randomBytes(8).toString('hex');
    devMode = true;
  } else {
    throw new HttpError(503, 'Payments are not configured on this server. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
  }
  const pay = await one(`INSERT INTO payments(user_id,plan,amount_paise,razorpay_order_id,dev_mode) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [req.user.id, plan, p.amountPaise, orderId, devMode]);
  res.status(201).json({ paymentId: pay.id, orderId, amount: p.amountPaise, currency: 'INR', keyId: devMode ? null : config.razorpayKeyId, devMode, planName: p.name });
}));

// Real verification: HMAC-SHA256(order_id|payment_id) with the Razorpay key secret.
router.post('/verify', wrap(async (req, res) => {
  const d = parse(z.object({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string() }), req.body);
  const pay = await one('SELECT * FROM payments WHERE razorpay_order_id=$1 AND user_id=$2', [d.razorpay_order_id, req.user.id]);
  if (!pay) throw new HttpError(404, 'Payment not found');
  if (pay.dev_mode) throw new HttpError(400, 'Development payments cannot be verified through this endpoint');
  if (pay.status === 'paid') return res.json({ ok: true, status: 'paid' });
  if (!config.razorpayEnabled) throw new HttpError(503, 'Payments are not configured');
  const expected = hmac(config.razorpayKeySecret, `${d.razorpay_order_id}|${d.razorpay_payment_id}`);
  if (!safeEq(expected, d.razorpay_signature)) {
    await one(`UPDATE payments SET status='failed', failure_reason='Signature verification failed' WHERE id=$1 AND status='created' RETURNING id`, [pay.id]);
    throw new HttpError(400, 'Payment could not be verified. You have not been charged a subscription.');
  }
  await tx((c) => activate(c, pay, d.razorpay_payment_id));
  res.json({ ok: true, status: 'paid' });
}));

// Client reports checkout dismissal / failure. Only moves a still-unpaid payment to failed.
router.post('/fail', wrap(async (req, res) => {
  const d = parse(z.object({ razorpay_order_id: z.string(), reason: z.string().max(300).optional() }), req.body);
  await one(`UPDATE payments SET status='failed', failure_reason=$3 WHERE razorpay_order_id=$1 AND user_id=$2 AND status='created' RETURNING id`, [d.razorpay_order_id, req.user.id, d.reason || 'Payment was not completed']);
  res.json({ ok: true });
}));

// DEV ONLY. Exists only when PAYMENTS_DEV_MODE=true, Razorpay is not configured and NODE_ENV!=production.
// Nothing is charged; the payment row is flagged dev_mode and the UI labels it as a test.
router.post('/dev/complete', wrap(async (req, res) => {
  if (!config.devPayments || config.razorpayEnabled) throw new HttpError(404, 'Not found');
  const d = parse(z.object({ orderId: z.string(), outcome: z.enum(['success', 'failure']) }), req.body);
  const pay = await one('SELECT * FROM payments WHERE razorpay_order_id=$1 AND user_id=$2 AND dev_mode=true', [d.orderId, req.user.id]);
  if (!pay) throw new HttpError(404, 'Payment not found');
  if (d.outcome === 'failure') {
    await one(`UPDATE payments SET status='failed', failure_reason='Test payment declined' WHERE id=$1 AND status='created' RETURNING id`, [pay.id]);
    return res.json({ ok: true, status: 'failed' });
  }
  await tx((c) => activate(c, pay, 'pay_dev_' + crypto.randomBytes(6).toString('hex')));
  res.json({ ok: true, status: 'paid' });
}));

// Razorpay webhook (needs the raw body). Covers the case where the browser closed before /verify ran.
webhookRouter.post('/', wrap(async (req, res) => {
  if (!config.razorpayWebhookSecret) throw new HttpError(503, 'Webhook secret not configured');
  const raw = req.body; // Buffer
  const sig = req.headers['x-razorpay-signature'];
  if (!sig || !safeEq(hmac(config.razorpayWebhookSecret, raw), sig)) throw new HttpError(400, 'Invalid signature');
  const evt = JSON.parse(raw.toString('utf8'));
  const ent = evt?.payload?.payment?.entity;
  if ((evt.event === 'payment.captured' || evt.event === 'order.paid') && ent?.order_id) {
    const pay = await one('SELECT * FROM payments WHERE razorpay_order_id=$1 AND dev_mode=false', [ent.order_id]);
    if (pay && ent.amount === pay.amount_paise) await tx((c) => activate(c, pay, ent.id));
  } else if (evt.event === 'payment.failed' && ent?.order_id) {
    await one(`UPDATE payments SET status='failed', failure_reason=$2 WHERE razorpay_order_id=$1 AND status='created' RETURNING id`, [ent.order_id, ent.error_description || 'Payment failed']);
  }
  res.json({ ok: true });
}));
