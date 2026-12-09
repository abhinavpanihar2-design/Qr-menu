import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { one, many, q, tx } from '../db.js';
import { auth, requireRole, requireSubscription, requireRestaurant } from '../auth.js';
import { wrap, parse, z, HttpError, slugify } from '../util.js';

export const router = Router();
router.use(auth, requireSubscription);

export const DEFAULT_CATEGORIES = ['Burgers', 'Pizza', 'Sandwiches', 'Pasta', 'Indian Food', 'Chinese Food', 'Snacks', 'Desserts', 'Beverages', 'Combos'];

const url = z.string().max(500).regex(/^\/uploads\/[\w\-./]+$/, 'Invalid image path').nullable().optional();
const hours = z.record(z.object({ open: z.string().max(5), close: z.string().max(5), closed: z.boolean().optional() })).optional();
const schema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(600).optional().nullable(),
  phone: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  category: z.string().trim().max(60).optional().nullable(),
  logoUrl: url, coverUrl: url,
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'AED']).default('INR'),
  taxEnabled: z.boolean().default(false),
  taxName: z.string().trim().max(20).default('GST'),
  taxPercent: z.coerce.number().min(0).max(100).default(0),
  openingHours: hours,
});
const SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED ' };

router.post('/', requireRole('owner'), wrap(async (req, res) => {
  if (req.user.restaurantId) throw new HttpError(409, 'Restaurant already exists');
  const d = parse(schema, req.body);
  const r = await tx(async (c) => {
    let slug = slugify(d.name), n = 1;
    while ((await c.query('SELECT 1 FROM restaurants WHERE slug=$1', [slug])).rowCount) slug = `${slugify(d.name)}-${++n}`;
    const rest = (await c.query(
      `INSERT INTO restaurants(owner_id,name,slug,logo_url,cover_url,description,phone,address,city,category) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [req.user.id, d.name, slug, d.logoUrl || null, d.coverUrl || null, d.description, d.phone, d.address, d.city, d.category])).rows[0];
    await c.query(`INSERT INTO restaurant_settings(restaurant_id,currency,currency_symbol,tax_enabled,tax_name,tax_percent,opening_hours) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [rest.id, d.currency, SYMBOLS[d.currency], d.taxEnabled, d.taxName, d.taxPercent, JSON.stringify(d.openingHours || {})]);
    await c.query('UPDATE users SET restaurant_id=$1 WHERE id=$2', [rest.id, req.user.id]);
    for (const [i, name] of DEFAULT_CATEGORIES.entries()) await c.query('INSERT INTO categories(restaurant_id,name,sort_order) VALUES ($1,$2,$3)', [rest.id, name, i]);
    return rest;
  });
  res.status(201).json({ id: r.id });
}));

router.put('/', requireRole('owner'), requireRestaurant, wrap(async (req, res) => {
  const d = parse(schema, req.body);
  await tx(async (c) => {
    await c.query(`UPDATE restaurants SET name=$2, description=$3, phone=$4, address=$5, city=$6, category=$7, logo_url=COALESCE($8,logo_url), cover_url=COALESCE($9,cover_url) WHERE id=$1`,
      [req.user.restaurantId, d.name, d.description, d.phone, d.address, d.city, d.category, d.logoUrl ?? null, d.coverUrl ?? null]);
    await c.query(`UPDATE restaurant_settings SET currency=$2, currency_symbol=$3, tax_enabled=$4, tax_name=$5, tax_percent=$6, opening_hours=$7 WHERE restaurant_id=$1`,
      [req.user.restaurantId, d.currency, SYMBOLS[d.currency], d.taxEnabled, d.taxName, d.taxPercent, JSON.stringify(d.openingHours || {})]);
  });
  res.json({ ok: true });
}));

// ---- staff (kitchen accounts) ----
router.get('/staff', requireRole('owner'), requireRestaurant, wrap(async (req, res) => {
  res.json(await many(`SELECT s.id, s.name, s.role, u.email FROM staff s JOIN users u ON u.id=s.user_id WHERE s.restaurant_id=$1 ORDER BY s.name`, [req.user.restaurantId]));
}));
router.post('/staff', requireRole('owner'), requireRestaurant, wrap(async (req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().email(), password: z.string().min(8).max(100) }), req.body);
  if (await one('SELECT 1 FROM users WHERE lower(email)=lower($1)', [d.email])) throw new HttpError(409, 'That email is already in use');
  await tx(async (c) => {
    const u = (await c.query(`INSERT INTO users(name,email,password_hash,role,restaurant_id) VALUES ($1,$2,$3,'kitchen',$4) RETURNING id`, [d.name, d.email, await bcrypt.hash(d.password, 11), req.user.restaurantId])).rows[0];
    await c.query('INSERT INTO staff(restaurant_id,user_id,name) VALUES ($1,$2,$3)', [req.user.restaurantId, u.id, d.name]);
  });
  res.status(201).json({ ok: true });
}));
router.delete('/staff/:id', requireRole('owner'), requireRestaurant, wrap(async (req, res) => {
  const s = await one('SELECT user_id FROM staff WHERE id=$1 AND restaurant_id=$2', [req.params.id, req.user.restaurantId]);
  if (!s) throw new HttpError(404, 'Staff member not found');
  await q('DELETE FROM users WHERE id=$1', [s.user_id]);
  res.json({ ok: true });
}));

// ---- branches ----
router.get('/branches', requireRestaurant, wrap(async (req, res) => {
  res.json(await many('SELECT id,name,address FROM branches WHERE restaurant_id=$1 ORDER BY name', [req.user.restaurantId]));
}));
router.post('/branches', requireRole('owner'), requireRestaurant, wrap(async (req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(1).max(80), address: z.string().max(300).optional().nullable() }), req.body);
  try { res.status(201).json(await one('INSERT INTO branches(restaurant_id,name,address) VALUES ($1,$2,$3) RETURNING id,name,address', [req.user.restaurantId, d.name, d.address])); }
  catch (e) { if (e.code === '23505') throw new HttpError(409, 'Branch already exists'); throw e; }
}));
router.delete('/branches/:id', requireRole('owner'), requireRestaurant, wrap(async (req, res) => {
  await q('DELETE FROM branches WHERE id=$1 AND restaurant_id=$2', [req.params.id, req.user.restaurantId]);
  res.json({ ok: true });
}));
