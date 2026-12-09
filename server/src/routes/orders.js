import { Router } from 'express';
import { one, many, q, tx } from '../db.js';
import { auth, requireRole, requireSubscription, requireRestaurant } from '../auth.js';
import { wrap, parse, z, HttpError, round2 } from '../util.js';

export const router = Router();       // staff/owner
export const publicRouter = Router(); // customers (no login)

export const ORDER_SELECT = `
  SELECT o.id, o.order_number AS "orderNumber", o.status, o.table_label AS "tableLabel", o.subtotal, o.tax, o.total, o.note, o.payment_method AS "paymentMethod", o.created_at AS "createdAt",
         c.name AS "customerName", c.phone AS "customerPhone",
         COALESCE((SELECT json_agg(json_build_object('id', oi.id, 'name', oi.name, 'quantity', oi.quantity, 'unitPrice', oi.unit_price, 'lineTotal', oi.line_total, 'instructions', oi.instructions,
              'removed', COALESCE((SELECT json_agg(oc.ingredient_name ORDER BY oc.ingredient_name) FROM order_customizations oc WHERE oc.order_item_id=oi.id AND oc.action='removed'), '[]'::json),
              'extras',  COALESCE((SELECT json_agg(json_build_object('name', oc.ingredient_name, 'price', oc.price) ORDER BY oc.ingredient_name) FROM order_customizations oc WHERE oc.order_item_id=oi.id AND oc.action='extra'), '[]'::json),
              'base',    COALESCE((SELECT json_agg(i.name ORDER BY f.sort_order) FROM food_ingredients f JOIN ingredients i ON i.id=f.ingredient_id WHERE f.menu_item_id=oi.menu_item_id AND f.kind='base' AND f.enabled
                                    AND NOT EXISTS (SELECT 1 FROM order_customizations oc WHERE oc.order_item_id=oi.id AND oc.action='removed' AND oc.food_ingredient_id=f.id)), '[]'::json)
            ) ORDER BY oi.name) FROM order_items oi WHERE oi.order_id=o.id), '[]'::json) AS items
    FROM orders o LEFT JOIN customers c ON c.id=o.customer_id`;

const NEXT = { new: ['accepted', 'cancelled'], accepted: ['preparing', 'cancelled'], preparing: ['ready', 'cancelled'], ready: ['completed', 'cancelled'], completed: [], cancelled: [] };

router.use(auth, requireSubscription, requireRestaurant);

router.get('/', wrap(async (req, res) => {
  const { status, active, limit } = req.query;
  const params = [req.user.restaurantId];
  let where = 'WHERE o.restaurant_id=$1';
  if (status && status !== 'all') { params.push(String(status)); where += ` AND o.status=$${params.length}`; }
  if (active) where += ` AND o.status IN ('new','accepted','preparing','ready')`;
  params.push(Math.min(Number(limit) || 100, 300));
  res.json(await many(`${ORDER_SELECT} ${where} ORDER BY o.created_at DESC LIMIT $${params.length}`, params));
}));

router.patch('/:id/status', wrap(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['accepted', 'preparing', 'ready', 'completed', 'cancelled']) }), req.body);
  const o = await one('SELECT status FROM orders WHERE id=$1 AND restaurant_id=$2', [req.params.id, req.user.restaurantId]);
  if (!o) throw new HttpError(404, 'Order not found');
  if (!NEXT[o.status].includes(status)) throw new HttpError(409, `An order that is ${o.status} cannot be moved to ${status}`);
  await q('UPDATE orders SET status=$2, updated_at=now() WHERE id=$1', [req.params.id, status]);
  res.json({ ok: true, status });
}));

// ---------------- PUBLIC (QR) ----------------
async function tableByToken(token) {
  const t = await one(`SELECT qr.token, t.id AS table_id, t.table_number, b.name AS branch_name, r.id AS restaurant_id, r.name, r.logo_url, r.cover_url, r.description, r.owner_id,
                              s.currency_symbol, s.tax_enabled, s.tax_name, s.tax_percent
                         FROM qr_codes qr JOIN dining_tables t ON t.id=qr.table_id LEFT JOIN branches b ON b.id=t.branch_id
                         JOIN restaurants r ON r.id=qr.restaurant_id JOIN restaurant_settings s ON s.restaurant_id=r.id WHERE qr.token=$1`, [token]);
  if (!t) throw new HttpError(404, 'This QR code is not valid');
  return t;
}
const acceptingOrders = async (ownerId) => Boolean(await one('SELECT 1 FROM subscriptions WHERE user_id=$1 AND starts_at<=now() AND expires_at>now() LIMIT 1', [ownerId]));

publicRouter.get('/menu/:token', wrap(async (req, res) => {
  const t = await tableByToken(req.params.token);
  const open = await acceptingOrders(t.owner_id);
  const categories = open ? await many(`SELECT id,name FROM categories c WHERE restaurant_id=$1 AND EXISTS (SELECT 1 FROM menu_items m WHERE m.category_id=c.id AND m.available) ORDER BY sort_order,name`, [t.restaurant_id]) : [];
  const items = open ? await many(`SELECT id,name,description,base_price AS "basePrice",image_url AS "imageUrl",is_veg AS "isVeg",prep_time_minutes AS "prepTime",category_id AS "categoryId",
                                          (display_mode='3d' AND EXISTS(SELECT 1 FROM food_models fm WHERE fm.menu_item_id=m.id)) AS "has3d"
                                     FROM menu_items m WHERE restaurant_id=$1 AND available ORDER BY name`, [t.restaurant_id]) : [];
  res.json({
    open,
    restaurant: { name: t.name, logoUrl: t.logo_url, coverUrl: t.cover_url, description: t.description, currencySymbol: t.currency_symbol, taxEnabled: t.tax_enabled, taxName: t.tax_name, taxPercent: t.tax_percent },
    table: { number: t.table_number, branch: t.branch_name }, categories, items,
  });
}));

publicRouter.get('/menu/:token/items/:id', wrap(async (req, res) => {
  const t = await tableByToken(req.params.token);
  if (!(await acceptingOrders(t.owner_id))) throw new HttpError(403, 'This restaurant is not taking orders right now');
  const { loadItem } = await import('./catalog.js');
  const item = await loadItem(t.restaurant_id, req.params.id);
  if (!item || !item.available) throw new HttpError(404, 'This item is not available');
  const ingredients = item.ingredients.filter((i) => i.enabled && i.ingredientAvailable).map(({ meshes, ...i }) => ({ ...i, meshes }));
  res.json({ ...item, ingredients });
}));

const cartSchema = z.object({
  customer: z.object({ name: z.string().trim().min(2).max(60), phone: z.string().trim().regex(/^[+]?[0-9 ()-]{8,16}$/, 'Enter a valid phone number') }),
  note: z.string().trim().max(300).optional().nullable(),
  items: z.array(z.object({
    menuItemId: z.string().uuid(), quantity: z.number().int().min(1).max(50),
    removedIds: z.array(z.string().uuid()).max(40).default([]), extraIds: z.array(z.string().uuid()).max(40).default([]),
    instructions: z.string().trim().max(200).optional().nullable(),
  })).min(1).max(40),
});

// The client NEVER sends prices. Everything is recomputed from the database here.
publicRouter.post('/menu/:token/orders', wrap(async (req, res) => {
  const d = parse(cartSchema, req.body);
  const t = await tableByToken(req.params.token);
  if (!(await acceptingOrders(t.owner_id))) throw new HttpError(403, 'This restaurant is not taking orders right now');
  const order = await tx(async (c) => {
    const lines = [];
    for (const it of d.items) {
      const m = (await c.query('SELECT id,name,base_price,available FROM menu_items WHERE id=$1 AND restaurant_id=$2', [it.menuItemId, t.restaurant_id])).rows[0];
      if (!m) throw new HttpError(400, 'An item in your cart no longer exists');
      if (!m.available) throw new HttpError(409, `${m.name} is not available right now`);
      const fis = (await c.query(`SELECT f.id,f.kind,f.extra_price,f.enabled,f.removable,i.name,i.available FROM food_ingredients f JOIN ingredients i ON i.id=f.ingredient_id WHERE f.menu_item_id=$1`, [m.id])).rows;
      const byId = new Map(fis.map((f) => [f.id, f]));
      const removed = [...new Set(it.removedIds)].map((id) => {
        const f = byId.get(id);
        if (!f || f.kind !== 'base' || !f.enabled) throw new HttpError(400, `Invalid ingredient removal for ${m.name}`);
        if (!f.removable) throw new HttpError(400, `${f.name} cannot be removed from ${m.name}`);
        return f;
      });
      const extras = it.extraIds.map((id) => {
        const f = byId.get(id);
        if (!f || f.kind !== 'extra' || !f.enabled) throw new HttpError(400, `Invalid extra for ${m.name}`);
        if (!f.available) throw new HttpError(409, `${f.name} is not available right now`);
        return f;
      });
      const unit = round2(Number(m.base_price) + extras.reduce((s, f) => s + Number(f.extra_price), 0));
      lines.push({ m, it, removed, extras, unit, total: round2(unit * it.quantity) });
    }
    const subtotal = round2(lines.reduce((s, l) => s + l.total, 0));
    const tax = t.tax_enabled ? round2((subtotal * Number(t.tax_percent)) / 100) : 0;
    const total = round2(subtotal + tax);
    const cust = (await c.query(
      `INSERT INTO customers(restaurant_id,name,phone) VALUES ($1,$2,$3) ON CONFLICT (restaurant_id,phone) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
      [t.restaurant_id, d.customer.name, d.customer.phone.replace(/[^\d+]/g, '')])).rows[0];
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [t.restaurant_id]);
    const seq = (await c.query('SELECT COALESCE(max(seq),0)+1 AS n FROM orders WHERE restaurant_id=$1', [t.restaurant_id])).rows[0].n;
    const label = t.branch_name ? `${t.branch_name} · ${t.table_number}` : t.table_number;
    const o = (await c.query(
      `INSERT INTO orders(restaurant_id,table_id,table_label,customer_id,seq,order_number,subtotal,tax,total,note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, order_number, public_token`,
      [t.restaurant_id, t.table_id, label, cust.id, seq, `#${1000 + seq}`, subtotal, tax, total, d.note || null])).rows[0];
    for (const l of lines) {
      const oi = (await c.query(`INSERT INTO order_items(order_id,menu_item_id,name,quantity,unit_price,line_total,instructions) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [o.id, l.m.id, l.m.name, l.it.quantity, l.unit, l.total, l.it.instructions || null])).rows[0];
      for (const f of l.removed) await c.query(`INSERT INTO order_customizations(order_item_id,food_ingredient_id,ingredient_name,action,price) VALUES ($1,$2,$3,'removed',0)`, [oi.id, f.id, f.name]);
      for (const f of l.extras) await c.query(`INSERT INTO order_customizations(order_item_id,food_ingredient_id,ingredient_name,action,price) VALUES ($1,$2,$3,'extra',$4)`, [oi.id, f.id, f.name, f.extra_price]);
    }
    return { id: o.id, orderNumber: o.order_number, publicToken: o.public_token, tableLabel: label, subtotal, tax, total, paymentMethod: 'cash' };
  });
  res.status(201).json(order);
}));

publicRouter.get('/orders/:id/:publicToken', wrap(async (req, res) => {
  const o = await one(`${ORDER_SELECT} WHERE o.id=$1 AND o.public_token=$2`, [req.params.id, req.params.publicToken]).catch(() => null);
  if (!o) throw new HttpError(404, 'Order not found');
  res.json(o);
}));
