import { Router } from 'express';
import { one, many, q, tx } from '../db.js';
import { auth, requireRole, requireSubscription, requireRestaurant } from '../auth.js';
import { wrap, parse, z, HttpError, money } from '../util.js';

export const router = Router();
router.use(auth, requireSubscription, requireRestaurant);
const owner = requireRole('owner');
const dup = (e, msg) => { if (e.code === '23505') throw new HttpError(409, msg); throw e; };
const imgUrl = z.string().max(500).regex(/^\/uploads\/[\w\-./]+$/).nullable().optional();

// ---------- categories ----------
router.get('/categories', wrap(async (req, res) => {
  res.json(await many(`SELECT c.id,c.name,c.sort_order,(SELECT count(*) FROM menu_items m WHERE m.category_id=c.id)::int AS item_count FROM categories c WHERE c.restaurant_id=$1 ORDER BY c.sort_order,c.name`, [req.user.restaurantId]));
}));
router.post('/categories', owner, wrap(async (req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(1).max(60) }), req.body);
  try { res.status(201).json(await one(`INSERT INTO categories(restaurant_id,name,sort_order) VALUES ($1,$2,(SELECT COALESCE(max(sort_order),0)+1 FROM categories WHERE restaurant_id=$1)) RETURNING id,name`, [req.user.restaurantId, d.name])); }
  catch (e) { dup(e, 'That category already exists'); }
}));
router.put('/categories/:id', owner, wrap(async (req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(1).max(60) }), req.body);
  try { const r = await one('UPDATE categories SET name=$3 WHERE id=$1 AND restaurant_id=$2 RETURNING id', [req.params.id, req.user.restaurantId, d.name]); if (!r) throw new HttpError(404, 'Category not found'); res.json({ ok: true }); }
  catch (e) { if (e instanceof HttpError) throw e; dup(e, 'That category already exists'); }
}));
router.delete('/categories/:id', owner, wrap(async (req, res) => {
  await q('DELETE FROM categories WHERE id=$1 AND restaurant_id=$2', [req.params.id, req.user.restaurantId]);
  res.json({ ok: true });
}));

// ---------- ingredients ----------
const ingSchema = z.object({
  name: z.string().trim().min(1).max(60), description: z.string().trim().max(300).optional().nullable(),
  price: money.default(0), imageUrl: imgUrl, available: z.boolean().default(true), defaultIncluded: z.boolean().default(true),
});
const ingCols = `id,name,description,price,image_url AS "imageUrl",available,default_included AS "defaultIncluded"`;
router.get('/ingredients', wrap(async (req, res) => {
  res.json(await many(`SELECT ${ingCols}, (SELECT count(DISTINCT menu_item_id) FROM food_ingredients f WHERE f.ingredient_id=i.id)::int AS "usedIn" FROM ingredients i WHERE restaurant_id=$1 ORDER BY name`, [req.user.restaurantId]));
}));
router.post('/ingredients', owner, wrap(async (req, res) => {
  const d = parse(ingSchema, req.body);
  try { res.status(201).json(await one(`INSERT INTO ingredients(restaurant_id,name,description,price,image_url,available,default_included) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${ingCols}`, [req.user.restaurantId, d.name, d.description, d.price, d.imageUrl || null, d.available, d.defaultIncluded])); }
  catch (e) { dup(e, 'An ingredient with that name already exists'); }
}));
router.put('/ingredients/:id', owner, wrap(async (req, res) => {
  const d = parse(ingSchema, req.body);
  try {
    const r = await one(`UPDATE ingredients SET name=$3,description=$4,price=$5,image_url=$6,available=$7,default_included=$8 WHERE id=$1 AND restaurant_id=$2 RETURNING ${ingCols}`, [req.params.id, req.user.restaurantId, d.name, d.description, d.price, d.imageUrl || null, d.available, d.defaultIncluded]);
    if (!r) throw new HttpError(404, 'Ingredient not found'); res.json(r);
  } catch (e) { if (e instanceof HttpError) throw e; dup(e, 'An ingredient with that name already exists'); }
}));
router.delete('/ingredients/:id', owner, wrap(async (req, res) => {
  await q('DELETE FROM ingredients WHERE id=$1 AND restaurant_id=$2', [req.params.id, req.user.restaurantId]);
  res.json({ ok: true });
}));

// ---------- menu items ----------
const ITEM_COLS = `m.id,m.name,m.description,m.base_price AS "basePrice",m.image_url AS "imageUrl",m.original_image_url AS "originalImageUrl",m.is_veg AS "isVeg",m.prep_time_minutes AS "prepTime",m.available,m.display_mode AS "displayMode",m.category_id AS "categoryId"`;

router.get('/menu-items', wrap(async (req, res) => {
  res.json(await many(`SELECT ${ITEM_COLS}, c.name AS "categoryName",
      (SELECT count(*) FROM food_ingredients f WHERE f.menu_item_id=m.id AND f.kind='base')::int AS "ingredientCount",
      EXISTS(SELECT 1 FROM food_models fm WHERE fm.menu_item_id=m.id) AS "hasModel"
    FROM menu_items m LEFT JOIN categories c ON c.id=m.category_id WHERE m.restaurant_id=$1 ORDER BY c.sort_order NULLS LAST, m.name`, [req.user.restaurantId]));
}));

export async function loadItem(restaurantId, id) {
  const item = await one(`SELECT ${ITEM_COLS} FROM menu_items m WHERE m.id=$1 AND m.restaurant_id=$2`, [id, restaurantId]);
  if (!item) return null;
  const ingredients = await many(`SELECT f.id, f.ingredient_id AS "ingredientId", i.name, i.image_url AS "imageUrl", i.available AS "ingredientAvailable", f.kind, f.extra_price AS "extraPrice", f.sort_order AS "sortOrder", f.enabled, f.removable,
      COALESCE((SELECT array_agg(mm.mesh_name ORDER BY mm.mesh_name) FROM model_mesh_mappings mm WHERE mm.food_ingredient_id=f.id),'{}') AS meshes
    FROM food_ingredients f JOIN ingredients i ON i.id=f.ingredient_id WHERE f.menu_item_id=$1 ORDER BY f.kind, f.sort_order`, [id]);
  const model = await one(`SELECT id, model_type AS "type", procedural_kind AS "proceduralKind", glb_url AS "glbUrl", config FROM food_models WHERE menu_item_id=$1`, [id]);
  return { ...item, ingredients, model };
}
router.get('/menu-items/:id', wrap(async (req, res) => {
  const item = await loadItem(req.user.restaurantId, req.params.id);
  if (!item) throw new HttpError(404, 'Menu item not found');
  res.json(item);
}));

const itemSchema = z.object({
  name: z.string().trim().min(1).max(100), description: z.string().trim().max(600).optional().nullable(),
  basePrice: money, categoryId: z.string().uuid().nullable().optional(),
  imageUrl: imgUrl, originalImageUrl: imgUrl,
  isVeg: z.boolean().default(true), prepTime: z.coerce.number().int().min(0).max(240).default(15),
  available: z.boolean().default(true), displayMode: z.enum(['image', '3d']).default('image'),
  ingredients: z.array(z.object({
    id: z.string().uuid().optional(), ingredientId: z.string().uuid(), kind: z.enum(['base', 'extra']),
    extraPrice: money.default(0), enabled: z.boolean().default(true), removable: z.boolean().default(true),
    meshes: z.array(z.string().max(120)).max(40).default([]),
  })).max(60).default([]),
  model: z.object({ type: z.enum(['none', 'procedural', 'glb']), proceduralKind: z.string().max(30).optional().nullable(), glbUrl: z.string().max(500).regex(/^\/uploads\/[\w\-./]+\.glb$/).optional().nullable(), config: z.record(z.any()).optional() }).default({ type: 'none' }),
});

async function saveItem(c, restaurantId, id, d) {
  if (d.categoryId && !(await c.query('SELECT 1 FROM categories WHERE id=$1 AND restaurant_id=$2', [d.categoryId, restaurantId])).rowCount) throw new HttpError(400, 'Category not found');
  if (d.model.type === 'glb' && !d.model.glbUrl?.startsWith(`/uploads/${restaurantId}/`)) throw new HttpError(400, 'Model file must be one of your uploads');
  const vals = [d.name, d.description, d.basePrice, d.categoryId || null, d.imageUrl || null, d.originalImageUrl || null, d.isVeg, d.prepTime, d.available, d.model.type === 'none' ? 'image' : d.displayMode];
  let itemId = id;
  if (!id) {
    itemId = (await c.query(`INSERT INTO menu_items(restaurant_id,name,description,base_price,category_id,image_url,original_image_url,is_veg,prep_time_minutes,available,display_mode) VALUES ($11,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [...vals, restaurantId])).rows[0].id;
  } else {
    const r = await c.query(`UPDATE menu_items SET name=$1,description=$2,base_price=$3,category_id=$4,image_url=$5,original_image_url=$6,is_veg=$7,prep_time_minutes=$8,available=$9,display_mode=$10,updated_at=now() WHERE id=$11 AND restaurant_id=$12`, [...vals, id, restaurantId]);
    if (!r.rowCount) throw new HttpError(404, 'Menu item not found');
  }
  // ingredients: keep ids for rows that already exist so past/open orders and carts stay valid
  const existing = new Set((await c.query('SELECT id FROM food_ingredients WHERE menu_item_id=$1', [itemId])).rows.map((r) => r.id));
  const keep = [], idMap = [];
  for (const [i, f] of d.ingredients.entries()) {
    if (!(await c.query('SELECT 1 FROM ingredients WHERE id=$1 AND restaurant_id=$2', [f.ingredientId, restaurantId])).rowCount) throw new HttpError(400, 'Unknown ingredient');
    let fid = f.id && existing.has(f.id) ? f.id : null;
    if (fid) await c.query('UPDATE food_ingredients SET ingredient_id=$2,kind=$3,extra_price=$4,sort_order=$5,enabled=$6,removable=$7 WHERE id=$1', [fid, f.ingredientId, f.kind, f.extraPrice, i, f.enabled, f.removable]);
    else fid = (await c.query('INSERT INTO food_ingredients(menu_item_id,ingredient_id,kind,extra_price,sort_order,enabled,removable) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [itemId, f.ingredientId, f.kind, f.extraPrice, i, f.enabled, f.removable])).rows[0].id;
    keep.push(fid); idMap.push([fid, f.meshes]);
  }
  await c.query('DELETE FROM food_ingredients WHERE menu_item_id=$1 AND NOT (id = ANY($2::uuid[]))', [itemId, keep]);
  // model + mesh mappings
  if (d.model.type === 'none') await c.query('DELETE FROM food_models WHERE menu_item_id=$1', [itemId]);
  else {
    const fm = (await c.query(
      `INSERT INTO food_models(menu_item_id,model_type,procedural_kind,glb_url,config) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (menu_item_id) DO UPDATE SET model_type=EXCLUDED.model_type, procedural_kind=EXCLUDED.procedural_kind, glb_url=EXCLUDED.glb_url, config=EXCLUDED.config RETURNING id`,
      [itemId, d.model.type, d.model.type === 'procedural' ? d.model.proceduralKind || 'burger' : null, d.model.type === 'glb' ? d.model.glbUrl : null, JSON.stringify(d.model.config || {})])).rows[0];
    await c.query('DELETE FROM model_mesh_mappings WHERE food_model_id=$1', [fm.id]);
    for (const [fid, meshes] of idMap) for (const m of new Set(meshes)) await c.query('INSERT INTO model_mesh_mappings(food_model_id,food_ingredient_id,mesh_name) VALUES ($1,$2,$3)', [fm.id, fid, m]);
  }
  return itemId;
}

router.post('/menu-items', owner, wrap(async (req, res) => {
  const d = parse(itemSchema, req.body);
  const id = await tx((c) => saveItem(c, req.user.restaurantId, null, d));
  res.status(201).json(await loadItem(req.user.restaurantId, id));
}));
router.put('/menu-items/:id', owner, wrap(async (req, res) => {
  const d = parse(itemSchema, req.body);
  await tx((c) => saveItem(c, req.user.restaurantId, req.params.id, d));
  res.json(await loadItem(req.user.restaurantId, req.params.id));
}));
router.patch('/menu-items/:id/availability', owner, wrap(async (req, res) => {
  const { available } = parse(z.object({ available: z.boolean() }), req.body);
  const r = await one('UPDATE menu_items SET available=$3, updated_at=now() WHERE id=$1 AND restaurant_id=$2 RETURNING id', [req.params.id, req.user.restaurantId, available]);
  if (!r) throw new HttpError(404, 'Menu item not found');
  res.json({ ok: true });
}));
router.patch('/menu-items/:id/image', owner, wrap(async (req, res) => {
  const d = parse(z.object({ imageUrl: imgUrl, originalImageUrl: imgUrl }), req.body);
  const r = await one('UPDATE menu_items SET image_url=$3, original_image_url=$4, updated_at=now() WHERE id=$1 AND restaurant_id=$2 RETURNING id', [req.params.id, req.user.restaurantId, d.imageUrl || null, d.originalImageUrl || null]);
  if (!r) throw new HttpError(404, 'Menu item not found');
  res.json({ ok: true });
}));
router.delete('/menu-items/:id', owner, wrap(async (req, res) => {
  await q('DELETE FROM menu_items WHERE id=$1 AND restaurant_id=$2', [req.params.id, req.user.restaurantId]);
  res.json({ ok: true });
}));
