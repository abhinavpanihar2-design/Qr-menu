import { Router } from 'express';
import { one, many } from '../db.js';
import { auth, requireRole, requireSubscription, requireRestaurant } from '../auth.js';
import { wrap, HttpError } from '../util.js';

export const router = Router();
router.use(auth, requireSubscription, requireRestaurant, requireRole('owner'));

const LIVE = `status <> 'cancelled'`;

async function series(rid, unit, count) {
  return many(
    `SELECT to_char(g.d, $4) AS label, g.d AS date, COALESCE(sum(o.total),0)::float AS revenue, count(o.id)::int AS orders
       FROM generate_series(date_trunc($2, now()) - (($3::int - 1) || ' ' || $2 || 's')::interval, date_trunc($2, now()), ('1 ' || $2)::interval) g(d)
       LEFT JOIN orders o ON o.restaurant_id=$1 AND o.status <> 'cancelled' AND date_trunc($2, o.created_at) = g.d
      GROUP BY g.d ORDER BY g.d`,
    [rid, unit, count, unit === 'month' ? 'Mon YY' : 'DD Mon']);
}

router.get('/dashboard', wrap(async (req, res) => {
  const rid = req.user.restaurantId;
  const totals = await one(`SELECT count(*) FILTER (WHERE ${LIVE})::int AS "totalOrders", COALESCE(sum(total) FILTER (WHERE ${LIVE}),0)::float AS "totalRevenue",
                                   count(*) FILTER (WHERE status IN ('new','accepted','preparing'))::int AS "pendingOrders" FROM orders WHERE restaurant_id=$1`, [rid]);
  const menuItems = (await one('SELECT count(*)::int AS n FROM menu_items WHERE restaurant_id=$1', [rid])).n;
  const customers = (await one('SELECT count(*)::int AS n FROM customers WHERE restaurant_id=$1', [rid])).n;
  const popular = await many(`SELECT oi.name, sum(oi.quantity)::int AS qty, sum(oi.line_total)::float AS revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id
                               WHERE o.restaurant_id=$1 AND o.status<>'cancelled' GROUP BY oi.name ORDER BY qty DESC, revenue DESC LIMIT 5`, [rid]);
  const recent = await many(`SELECT o.id, o.order_number AS "orderNumber", o.status, o.total, o.table_label AS "tableLabel", o.created_at AS "createdAt", c.name AS "customerName"
                               FROM orders o LEFT JOIN customers c ON c.id=o.customer_id WHERE o.restaurant_id=$1 ORDER BY o.created_at DESC LIMIT 6`, [rid]);
  res.json({ ...totals, menuItems, customers, popular, recent, daily: await series(rid, 'day', 14), weekly: await series(rid, 'week', 8), monthly: await series(rid, 'month', 6) });
}));

router.get('/analytics', wrap(async (req, res) => {
  const rid = req.user.restaurantId;
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 30, 1), 365);
  const sum = await one(`SELECT count(*) FILTER (WHERE ${LIVE})::int AS orders, COALESCE(sum(total) FILTER (WHERE ${LIVE}),0)::float AS revenue,
                                COALESCE(avg(total) FILTER (WHERE ${LIVE}),0)::float AS aov
                           FROM orders WHERE restaurant_id=$1 AND created_at >= now() - ($2 || ' days')::interval`, [rid, String(days)]);
  const statuses = await many(`SELECT status, count(*)::int AS count FROM orders WHERE restaurant_id=$1 AND created_at >= now() - ($2 || ' days')::interval GROUP BY status ORDER BY count DESC`, [rid, String(days)]);
  const top = await many(`SELECT oi.name, sum(oi.quantity)::int AS qty, sum(oi.line_total)::float AS revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id
                           WHERE o.restaurant_id=$1 AND o.status<>'cancelled' AND o.created_at >= now() - ($2 || ' days')::interval GROUP BY oi.name ORDER BY qty DESC LIMIT 8`, [rid, String(days)]);
  const trend = await many(`SELECT to_char(g.d,'DD Mon') AS label, COALESCE(sum(o.total),0)::float AS revenue, count(o.id)::int AS orders
                              FROM generate_series(date_trunc('day', now()) - (($2::int - 1) || ' days')::interval, date_trunc('day', now()), interval '1 day') g(d)
                              LEFT JOIN orders o ON o.restaurant_id=$1 AND o.status<>'cancelled' AND date_trunc('day', o.created_at)=g.d GROUP BY g.d ORDER BY g.d`, [rid, days]);
  res.json({ days, ...sum, statuses, top, trend, daily: await series(rid, 'day', 7), weekly: await series(rid, 'week', 8), monthly: await series(rid, 'month', 6) });
}));

router.get('/customers', wrap(async (req, res) => {
  res.json(await many(`SELECT c.id, c.name, c.phone, count(o.id) FILTER (WHERE o.status<>'cancelled')::int AS "totalOrders", COALESCE(sum(o.total) FILTER (WHERE o.status<>'cancelled'),0)::float AS "totalSpent", max(o.created_at) AS "lastOrderAt"
                         FROM customers c LEFT JOIN orders o ON o.customer_id=c.id WHERE c.restaurant_id=$1 GROUP BY c.id ORDER BY max(o.created_at) DESC NULLS LAST`, [req.user.restaurantId]));
}));
router.get('/customers/:id', wrap(async (req, res) => {
  const c = await one('SELECT id,name,phone FROM customers WHERE id=$1 AND restaurant_id=$2', [req.params.id, req.user.restaurantId]);
  if (!c) throw new HttpError(404, 'Customer not found');
  const orders = await many(`SELECT o.id, o.order_number AS "orderNumber", o.status, o.total, o.table_label AS "tableLabel", o.created_at AS "createdAt",
                                    (SELECT string_agg(oi.quantity || '× ' || oi.name, ', ') FROM order_items oi WHERE oi.order_id=o.id) AS summary
                               FROM orders o WHERE o.customer_id=$1 ORDER BY o.created_at DESC LIMIT 100`, [c.id]);
  res.json({ ...c, orders });
}));
