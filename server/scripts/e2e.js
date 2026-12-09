// End-to-end API test. Runs against the configured DATABASE_URL (use a throwaway DB!).
// Requires PAYMENTS_DEV_MODE=true and no Razorpay keys. Usage: npm test
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { createApp } from '../src/index.js';
import { migrate } from '../src/migrate.js';
import { pool } from '../src/db.js';
import { config } from '../src/config.js';

await migrate(() => {});
const server = createApp().listen(0);
const base = `http://localhost:${server.address().port}/api`;
let passed = 0;
const step = async (name, fn) => { try { await fn(); passed++; console.log('  ✓', name); } catch (e) { console.error('  ✗', name, '\n   ', e.message); process.exitCode = 1; throw e; } };
const call = async (method, path, { token, body, form } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) }, body: form || (body && JSON.stringify(body)) });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
};
const email = `owner_${Date.now()}@example.com`;
const S = {};

try {
  assert.ok(config.devPayments && !config.razorpayEnabled, 'run with PAYMENTS_DEV_MODE=true and no Razorpay keys');
  console.log('QR MENU PRO e2e');
  await step('signup validates input', async () => {
    assert.equal((await call('POST', '/auth/signup', { body: { name: 'A', email: 'bad', phone: '1', password: 'x' } })).status, 400);
  });
  await step('signup + login', async () => {
    const r = await call('POST', '/auth/signup', { body: { name: 'Asha Owner', email, phone: '+919876543210', password: 'Passw0rdOK' } });
    assert.equal(r.status, 201);
    assert.equal((await call('POST', '/auth/signup', { body: { name: 'Asha Owner', email, phone: '+919876543210', password: 'Passw0rdOK' } })).status, 409);
    assert.equal((await call('POST', '/auth/login', { body: { email, password: 'wrong-pass1' } })).status, 401);
    const l = await call('POST', '/auth/login', { body: { email, password: 'Passw0rdOK', remember: true } });
    assert.equal(l.status, 200); S.t = l.data.token;
  });
  await step('dashboard APIs blocked without subscription (402)', async () => {
    assert.equal((await call('GET', '/catalog/menu-items', { token: S.t })).status, 402);
    assert.equal((await call('GET', '/insights/dashboard', { token: S.t })).status, 402);
    assert.equal((await call('GET', '/catalog/menu-items')).status, 401);
    const me = await call('GET', '/auth/me', { token: S.t }); assert.equal(me.data.subscription.active, false);
  });
  await step('plans use server-side prices (₹349 / ₹749)', async () => {
    const p = (await call('GET', '/subscription/plans')).data.plans;
    assert.deepEqual(p.map((x) => [x.id, x.price, x.months]), [['monthly', 349, 1], ['quarterly', 749, 3]]);
  });
  await step('failed payment does NOT activate subscription', async () => {
    const o = await call('POST', '/subscription/order', { token: S.t, body: { plan: 'monthly' } });
    assert.equal(o.status, 201); assert.equal(o.data.amount, 34900);
    await call('POST', '/subscription/dev/complete', { token: S.t, body: { orderId: o.data.orderId, outcome: 'failure' } });
    assert.equal((await call('GET', '/auth/me', { token: S.t })).data.subscription.active, false);
  });
  await step('pending (unpaid) order does NOT activate', async () => {
    await call('POST', '/subscription/order', { token: S.t, body: { plan: 'monthly' } });
    assert.equal((await call('GET', '/auth/me', { token: S.t })).data.subscription.active, false);
  });
  await step('real-mode verify rejects forged signature', async () => {
    const o = await call('POST', '/subscription/order', { token: S.t, body: { plan: 'monthly' } });
    const r = await call('POST', '/subscription/verify', { token: S.t, body: { razorpay_order_id: o.data.orderId, razorpay_payment_id: 'pay_x', razorpay_signature: 'forged' } });
    assert.equal(r.status, 400);
    assert.equal((await call('GET', '/auth/me', { token: S.t })).data.subscription.active, false);
  });
  await step('quarterly payment activates 3 months', async () => {
    const o = await call('POST', '/subscription/order', { token: S.t, body: { plan: 'quarterly' } });
    assert.equal(o.data.amount, 74900);
    assert.equal((await call('POST', '/subscription/dev/complete', { token: S.t, body: { orderId: o.data.orderId, outcome: 'success' } })).data.status, 'paid');
    // idempotent: second call must not create a second subscription
    await call('POST', '/subscription/dev/complete', { token: S.t, body: { orderId: o.data.orderId, outcome: 'success' } });
    const s = (await call('GET', '/subscription', { token: S.t })).data;
    assert.equal(s.active, true); assert.equal(s.current.plan, 'quarterly');
    const days = (new Date(s.current.expires_at) - new Date(s.current.starts_at)) / 864e5;
    assert.ok(days > 88 && days < 93, `days=${days}`);
    assert.equal((await pool.query('SELECT count(*) FROM subscriptions WHERE user_id=(SELECT id FROM users WHERE email=$1)', [email])).rows[0].count, 1);
  });
  await step('monthly renewal stacks after current expiry', async () => {
    const before = (await call('GET', '/subscription', { token: S.t })).data.current.expires_at;
    const o = await call('POST', '/subscription/order', { token: S.t, body: { plan: 'monthly' } });
    await call('POST', '/subscription/dev/complete', { token: S.t, body: { orderId: o.data.orderId, outcome: 'success' } });
    const s = (await call('GET', '/subscription', { token: S.t })).data;
    assert.equal(s.upcoming.length, 1); assert.equal(new Date(s.upcoming[0].starts_at).getTime(), new Date(before).getTime());
  });
  await step('restaurant setup + default categories', async () => {
    assert.equal((await call('GET', '/catalog/categories', { token: S.t })).status, 409);
    const r = await call('POST', '/restaurant', { token: S.t, body: { name: 'The Food Hub', city: 'Indore', phone: '9876543210', currency: 'INR', taxEnabled: true, taxName: 'GST', taxPercent: 5 } });
    assert.equal(r.status, 201);
    const cats = (await call('GET', '/catalog/categories', { token: S.t })).data; assert.equal(cats.length, 10); S.cats = cats;
  });
  await step('ingredients CRUD', async () => {
    S.ing = {};
    const defs = [['Top Bun', 0], ['Lettuce', 0], ['Tomato', 0], ['Onion', 0], ['Cheese', 30], ['Veg Patty', 60], ['Sauce', 20], ['Bottom Bun', 0]];
    for (const [name, price] of defs) { const r = await call('POST', '/catalog/ingredients', { token: S.t, body: { name, price } }); assert.equal(r.status, 201); S.ing[name] = r.data.id; }
    assert.equal((await call('POST', '/catalog/ingredients', { token: S.t, body: { name: 'Top Bun' } })).status, 409);
    const u = await call('PUT', `/catalog/ingredients/${S.ing.Onion}`, { token: S.t, body: { name: 'Onion', price: 0, description: 'Red onion rings' } }); assert.equal(u.data.description, 'Red onion rings');
  });
  await step('create 3D burger with ingredients, extras, mesh mappings', async () => {
    const base = ['Top Bun', 'Lettuce', 'Tomato', 'Onion', 'Cheese', 'Veg Patty', 'Sauce', 'Bottom Bun'];
    const key = { 'Top Bun': 'top_bun', Lettuce: 'lettuce', Tomato: 'tomato', Onion: 'onion', Cheese: 'cheese', 'Veg Patty': 'patty', Sauce: 'sauce', 'Bottom Bun': 'bottom_bun' };
    const ingredients = [...base.map((n) => ({ ingredientId: S.ing[n], kind: 'base', meshes: [key[n]] })),
      { ingredientId: S.ing.Cheese, kind: 'extra', extraPrice: 30, meshes: ['cheese'] }, { ingredientId: S.ing['Veg Patty'], kind: 'extra', extraPrice: 60, meshes: ['patty'] }, { ingredientId: S.ing.Sauce, kind: 'extra', extraPrice: 20, meshes: ['sauce'] }];
    const r = await call('POST', '/catalog/menu-items', { token: S.t, body: { name: 'American Veg Burger', description: 'Classic', basePrice: 299, categoryId: S.cats.find((c) => c.name === 'Burgers').id, displayMode: '3d', ingredients, model: { type: 'procedural', proceduralKind: 'burger' } } });
    assert.equal(r.status, 201, JSON.stringify(r.data)); S.item = r.data;
    assert.equal(r.data.ingredients.length, 11); assert.equal(r.data.model.type, 'procedural');
    assert.deepEqual(r.data.ingredients.find((i) => i.name === 'Cheese' && i.kind === 'base').meshes, ['cheese']);
    const rid = r.data.ingredients.map((i) => i.id);
    const u = await call('PUT', `/catalog/menu-items/${S.item.id}`, { token: S.t, body: { ...S.item, ingredients: S.item.ingredients.slice().reverse().map((i) => ({ ...i })), model: { type: 'procedural', proceduralKind: 'burger' } } });
    assert.equal(u.status, 200); assert.deepEqual(new Set(u.data.ingredients.map((i) => i.id)), new Set(rid), 'ids preserved on update'); S.item = u.data;
  });
  await step('image upload, studio processing, original kept; fake files rejected', async () => {
    const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#c33' } }).png().toBuffer();
    const fd = new FormData(); fd.append('file', new Blob([png], { type: 'image/png' }), 'food.png');
    const up = await call('POST', '/media/image', { token: S.t, form: fd }); assert.equal(up.status, 201); assert.match(up.data.url, /\.webp$/);
    assert.equal((await fetch(`http://localhost:${server.address().port}${up.data.originalUrl}`)).status, 200);
    const pr = await call('POST', '/media/process', { token: S.t, body: { sourceUrl: up.data.originalUrl, crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, width: 300, enhance: true, format: 'webp' } });
    assert.equal(pr.status, 201); assert.notEqual(pr.data.url, up.data.url);
    assert.equal((await call('POST', '/media/process', { token: S.t, body: { sourceUrl: '/uploads/other/../../etc/passwd' } })).status, 400);
    assert.equal((await call('POST', '/media/process', { token: S.t, body: { sourceUrl: up.data.url, removeBackground: true } })).status, 501);
    const bad = new FormData(); bad.append('file', new Blob(['not an image'], { type: 'image/png' }), 'x.png');
    assert.equal((await call('POST', '/media/image', { token: S.t, form: bad })).status, 400);
    const exe = new FormData(); exe.append('file', new Blob(['MZ'], { type: 'application/x-msdownload' }), 'x.exe');
    assert.equal((await call('POST', '/media/image', { token: S.t, form: exe })).status, 400);
    S.img = up.data;
    const upd = await call('PUT', `/catalog/menu-items/${S.item.id}`, { token: S.t, body: { ...S.item, imageUrl: up.data.url, originalImageUrl: up.data.originalUrl, ingredients: S.item.ingredients, model: S.item.model } });
    assert.equal(upd.data.imageUrl, up.data.url); S.item = upd.data;
  });
  await step('GLB upload validation', async () => {
    const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, nodes: [{ name: 'Bun', mesh: 0 }, { name: 'Cheese', mesh: 1 }], meshes: [{}, {}] })); const pad = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
    const h = Buffer.alloc(20); h.write('glTF', 0, 'ascii'); h.writeUInt32LE(2, 4); h.writeUInt32LE(20 + pad.length, 8); h.writeUInt32LE(pad.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
    const fd = new FormData(); fd.append('file', new Blob([Buffer.concat([h, pad])]), 'burger.glb');
    const r = await call('POST', '/media/model', { token: S.t, form: fd }); assert.equal(r.status, 201, JSON.stringify(r.data)); assert.deepEqual(r.data.meshNames, ['Bun', 'Cheese']);
    const bad = new FormData(); bad.append('file', new Blob(['hello world, definitely not glb']), 'bad.glb');
    assert.equal((await call('POST', '/media/model', { token: S.t, form: bad })).status, 400);
  });
  await step('tables + QR (PNG decodes as PNG, URL tokenised)', async () => {
    const t = await call('POST', '/tables', { token: S.t, body: { tableNumber: '5', seats: 4 } }); assert.equal(t.status, 201);
    assert.equal((await call('POST', '/tables', { token: S.t, body: { tableNumber: '5' } })).status, 409);
    await call('POST', '/tables', { token: S.t, body: { tableNumber: '6' } });
    const list = (await call('GET', '/tables', { token: S.t })).data; assert.equal(list.length, 2);
    S.table = list.find((x) => x.tableNumber === '5'); assert.match(S.table.url, /\/m\/[\w-]{10,}$/);
    const png = await call('GET', `/tables/${S.table.id}/qr`, { token: S.t }); assert.equal(png.data.subarray(1, 4).toString(), 'PNG');
  });
  await step('public menu by QR token', async () => {
    const m = (await call('GET', `/public/menu/${S.table.token}`)).data;
    assert.equal(m.open, true); assert.equal(m.table.number, '5'); assert.equal(m.restaurant.name, 'The Food Hub'); assert.equal(m.items.length, 1); assert.equal(m.items[0].has3d, true);
    assert.equal((await call('GET', '/public/menu/nonexistent-token')).status, 404);
    const it = (await call('GET', `/public/menu/${S.table.token}/items/${S.item.id}`)).data; assert.equal(it.ingredients.filter((i) => i.kind === 'extra').length, 3);
  });
  await step('cash order: server-side pricing, customizations, tax, validation', async () => {
    const ing = S.item.ingredients; const cheeseBase = ing.find((i) => i.name === 'Cheese' && i.kind === 'base'); const onion = ing.find((i) => i.name === 'Onion'); const xCheese = ing.find((i) => i.name === 'Cheese' && i.kind === 'extra'); const xPatty = ing.find((i) => i.name === 'Veg Patty' && i.kind === 'extra');
    const body = { customer: { name: 'Ravi', phone: '9988776655' }, note: 'Less spicy', items: [{ menuItemId: S.item.id, quantity: 2, removedIds: [cheeseBase.id, onion.id], extraIds: [xCheese.id, xPatty.id], instructions: 'No salt', price: 1 }] };
    const r = await call('POST', `/public/menu/${S.table.token}/orders`, { body }); assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.subtotal, (299 + 30 + 60) * 2); assert.equal(r.data.tax, 38.9); assert.equal(r.data.total, 816.9); assert.equal(r.data.paymentMethod, 'cash'); assert.equal(r.data.orderNumber, '#1001'); S.order = r.data;
    assert.equal((await call('POST', `/public/menu/${S.table.token}/orders`, { body: { ...body, items: [{ ...body.items[0], extraIds: [cheeseBase.id] }] } })).status, 400, 'base id passed as extra');
    assert.equal((await call('POST', `/public/menu/${S.table.token}/orders`, { body: { ...body, items: [{ ...body.items[0], quantity: 0 }] } })).status, 400);
    assert.equal((await call('POST', `/public/menu/${S.table.token}/orders`, { body: { ...body, customer: { name: 'R', phone: 'abc' } } })).status, 400);
    await call('PATCH', `/catalog/menu-items/${S.item.id}/availability`, { token: S.t, body: { available: false } });
    assert.equal((await call('POST', `/public/menu/${S.table.token}/orders`, { body })).status, 409, 'unavailable item');
    await call('PATCH', `/catalog/menu-items/${S.item.id}/availability`, { token: S.t, body: { available: true } });
    const trk = await call('GET', `/public/orders/${S.order.id}/${S.order.publicToken}`); assert.equal(trk.status, 200); assert.equal(trk.data.status, 'new');
    assert.equal((await call('GET', `/public/orders/${S.order.id}/wrongtoken`)).status, 404);
  });
  await step('kitchen sees customizations and advances status; invalid transitions rejected', async () => {
    const list = (await call('GET', '/orders?active=1', { token: S.t })).data; assert.equal(list.length, 1);
    const it = list[0].items[0]; assert.deepEqual(it.removed.sort(), ['Cheese', 'Onion']); assert.equal(it.extras.length, 2); assert.ok(!it.base.includes('Cheese')); assert.equal(list[0].tableLabel, '5');
    assert.equal((await call('PATCH', `/orders/${S.order.id}/status`, { token: S.t, body: { status: 'ready' } })).status, 409);
    for (const s of ['accepted', 'preparing', 'ready', 'completed']) assert.equal((await call('PATCH', `/orders/${S.order.id}/status`, { token: S.t, body: { status: s } })).status, 200);
    assert.equal((await call('PATCH', `/orders/${S.order.id}/status`, { token: S.t, body: { status: 'cancelled' } })).status, 409);
  });
  await step('staff (kitchen role) can use orders but not owner APIs', async () => {
    assert.equal((await call('POST', '/restaurant/staff', { token: S.t, body: { name: 'Chef Ali', email: `chef_${Date.now()}@example.com`, password: 'ChefPass123' } })).status, 201);
    const staff = (await call('GET', '/restaurant/staff', { token: S.t })).data; assert.equal(staff.length, 1);
    const l = await call('POST', '/auth/login', { body: { email: staff[0].email, password: 'ChefPass123' } });
    assert.equal((await call('GET', '/orders', { token: l.data.token })).status, 200);
    assert.equal((await call('GET', '/insights/dashboard', { token: l.data.token })).status, 403);
    assert.equal((await call('POST', '/catalog/categories', { token: l.data.token, body: { name: 'x' } })).status, 403);
  });
  await step('tenant isolation: another restaurant cannot read/modify mine', async () => {
    const e2 = `other_${Date.now()}@example.com`;
    const s = await call('POST', '/auth/signup', { body: { name: 'Other Owner', email: e2, phone: '9000000000', password: 'Passw0rdOK' } });
    const o = await call('POST', '/subscription/order', { token: s.data.token, body: { plan: 'monthly' } });
    await call('POST', '/subscription/dev/complete', { token: s.data.token, body: { orderId: o.data.orderId, outcome: 'success' } });
    await call('POST', '/restaurant', { token: s.data.token, body: { name: 'Rival Cafe' } });
    assert.equal((await call('GET', `/catalog/menu-items/${S.item.id}`, { token: s.data.token })).status, 404);
    assert.equal((await call('PUT', `/catalog/menu-items/${S.item.id}`, { token: s.data.token, body: { name: 'hacked', basePrice: 1 } })).status, 404);
    assert.equal((await call('GET', `/tables/${S.table.id}/qr`, { token: s.data.token })).status, 404);
    assert.equal((await call('PATCH', `/orders/${S.order.id}/status`, { token: s.data.token, body: { status: 'accepted' } })).status, 404);
    assert.equal((await call('GET', '/orders', { token: s.data.token })).data.length, 0);
    const forged = (await call('POST', '/subscription/verify', { token: s.data.token, body: { razorpay_order_id: 'x', razorpay_payment_id: 'y', razorpay_signature: 'z' } })).status; assert.equal(forged, 404);
  });
  await step('dashboard, analytics, customers use real data', async () => {
    const d = (await call('GET', '/insights/dashboard', { token: S.t })).data;
    assert.equal(d.totalOrders, 1); assert.equal(d.totalRevenue, 816.9); assert.equal(d.menuItems, 1); assert.equal(d.customers, 1); assert.equal(d.pendingOrders, 0);
    assert.equal(d.popular[0].name, 'American Veg Burger'); assert.equal(d.popular[0].qty, 2); assert.equal(d.daily.length, 14); assert.equal(d.daily.at(-1).revenue, 816.9);
    const a = (await call('GET', '/insights/analytics?days=30', { token: S.t })).data; assert.equal(a.orders, 1); assert.equal(a.aov, 816.9); assert.equal(a.statuses[0].status, 'completed'); assert.equal(a.trend.length, 30);
    const c = (await call('GET', '/insights/customers', { token: S.t })).data; assert.equal(c[0].name, 'Ravi'); assert.equal(c[0].totalSpent, 816.9);
    const h = (await call('GET', `/insights/customers/${c[0].id}`, { token: S.t })).data; assert.match(h.orders[0].summary, /2× American Veg Burger/);
  });
  await step('expired subscription: data kept, dashboard locked, QR menu closed, renewal works', async () => {
    const uid = (await pool.query('SELECT id FROM users WHERE email=$1', [email])).rows[0].id;
    await pool.query(`UPDATE subscriptions SET starts_at=now()-interval '200 days', expires_at=now()-interval '100 days' WHERE user_id=$1`, [uid]);
    assert.equal((await call('GET', '/catalog/menu-items', { token: S.t })).status, 402);
    assert.equal((await call('GET', '/auth/me', { token: S.t })).data.subscription.active, false);
    assert.equal((await call('GET', `/public/menu/${S.table.token}`)).data.open, false);
    assert.equal((await call('GET', '/subscription', { token: S.t })).status, 200);
    assert.equal((await pool.query('SELECT count(*) FROM menu_items WHERE restaurant_id IS NOT NULL')).rows[0].count >= 1, true, 'data retained');
    const o = await call('POST', '/subscription/order', { token: S.t, body: { plan: 'monthly' } });
    await call('POST', '/subscription/dev/complete', { token: S.t, body: { orderId: o.data.orderId, outcome: 'success' } });
    assert.equal((await call('GET', '/catalog/menu-items', { token: S.t })).status, 200);
  });
  await step('password change', async () => {
    assert.equal((await call('PUT', '/auth/password', { token: S.t, body: { currentPassword: 'nope', newPassword: 'NewPassw0rd' } })).status, 400);
    assert.equal((await call('PUT', '/auth/password', { token: S.t, body: { currentPassword: 'Passw0rdOK', newPassword: 'NewPassw0rd' } })).status, 200);
    assert.equal((await call('POST', '/auth/login', { body: { email, password: 'NewPassw0rd' } })).status, 200);
  });
  console.log(`\nALL ${passed} E2E STEPS PASSED`);
} catch (e) { console.error('\nE2E FAILED'); process.exitCode = 1; }
finally { server.close(); await pool.end(); }
