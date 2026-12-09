import { Router } from 'express';
import QRCode from 'qrcode';
import crypto from 'node:crypto';
import { one, many, q, tx } from '../db.js';
import { auth, requireRole, requireSubscription, requireRestaurant } from '../auth.js';
import { wrap, parse, z, HttpError } from '../util.js';
import { config } from '../config.js';

export const router = Router();
router.use(auth, requireSubscription, requireRestaurant, requireRole('owner'));

const qrUrl = (token) => `${config.publicAppUrl}/m/${token}`;
const COLS = `t.id, t.table_number AS "tableNumber", t.seats, t.branch_id AS "branchId", b.name AS "branchName", qr.token`;

router.get('/', wrap(async (req, res) => {
  const rows = await many(`SELECT ${COLS} FROM dining_tables t LEFT JOIN branches b ON b.id=t.branch_id JOIN qr_codes qr ON qr.table_id=t.id
                            WHERE t.restaurant_id=$1 ORDER BY b.name NULLS FIRST, length(t.table_number), t.table_number`, [req.user.restaurantId]);
  res.json(rows.map((r) => ({ ...r, url: qrUrl(r.token) })));
}));

const schema = z.object({ tableNumber: z.string().trim().min(1).max(20), seats: z.coerce.number().int().min(1).max(100).optional().nullable(), branchId: z.string().uuid().nullable().optional() });
async function checkBranch(restaurantId, branchId) {
  if (branchId && !(await one('SELECT 1 FROM branches WHERE id=$1 AND restaurant_id=$2', [branchId, restaurantId]))) throw new HttpError(400, 'Branch not found');
}
router.post('/', wrap(async (req, res) => {
  const d = parse(schema, req.body);
  await checkBranch(req.user.restaurantId, d.branchId);
  try {
    const t = await tx(async (c) => {
      const row = (await c.query('INSERT INTO dining_tables(restaurant_id,branch_id,table_number,seats) VALUES ($1,$2,$3,$4) RETURNING id', [req.user.restaurantId, d.branchId || null, d.tableNumber, d.seats ?? null])).rows[0];
      await c.query('INSERT INTO qr_codes(table_id,restaurant_id,token) VALUES ($1,$2,$3)', [row.id, req.user.restaurantId, crypto.randomBytes(12).toString('base64url')]);
      return row;
    });
    res.status(201).json({ id: t.id });
  } catch (e) { if (e.code === '23505') throw new HttpError(409, 'That table number already exists'); throw e; }
}));
router.put('/:id', wrap(async (req, res) => {
  const d = parse(schema, req.body);
  await checkBranch(req.user.restaurantId, d.branchId);
  try {
    const r = await one('UPDATE dining_tables SET table_number=$3, seats=$4, branch_id=$5 WHERE id=$1 AND restaurant_id=$2 RETURNING id', [req.params.id, req.user.restaurantId, d.tableNumber, d.seats ?? null, d.branchId || null]);
    if (!r) throw new HttpError(404, 'Table not found');
    res.json({ ok: true });
  } catch (e) { if (e.code === '23505') throw new HttpError(409, 'That table number already exists'); throw e; }
}));
router.delete('/:id', wrap(async (req, res) => {
  await q('DELETE FROM dining_tables WHERE id=$1 AND restaurant_id=$2', [req.params.id, req.user.restaurantId]);
  res.json({ ok: true });
}));

// QR image. Opaque white background + quiet zone + high error correction => reliable phone scanning & printing.
router.get('/:id/qr', wrap(async (req, res) => {
  const row = await one(`SELECT qr.token FROM dining_tables t JOIN qr_codes qr ON qr.table_id=t.id WHERE t.id=$1 AND t.restaurant_id=$2`, [req.params.id, req.user.restaurantId]);
  if (!row) throw new HttpError(404, 'Table not found');
  const fmt = req.query.format === 'svg' ? 'svg' : 'png';
  const opts = { errorCorrectionLevel: 'H', margin: 4, color: { dark: '#000000', light: '#ffffff' } };
  if (fmt === 'svg') { res.type('image/svg+xml').send(await QRCode.toString(qrUrl(row.token), { ...opts, type: 'svg' })); return; }
  res.type('image/png').send(await QRCode.toBuffer(qrUrl(row.token), { ...opts, width: 1024 }));
}));
