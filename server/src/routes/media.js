import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { auth, requireRole, requireSubscription, requireRestaurant } from '../auth.js';
import { wrap, parse, z, HttpError } from '../util.js';
import { config } from '../config.js';
import { prepareImage, inspectModel } from '../media-processing.js';

export const router = Router();
router.use(auth, requireSubscription, requireRestaurant, requireRole('owner'));

const IMG_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const imgUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 }, fileFilter: (_r, f, cb) => cb(IMG_TYPES.has(f.mimetype) ? null : new HttpError(400, 'Only JPG, PNG or WebP images are allowed'), IMG_TYPES.has(f.mimetype)) });
const glbUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024, files: 1 } });

const dirFor = (rid, ...p) => path.join(config.uploadDir, rid, ...p);
const urlFor = (rid, ...p) => `/uploads/${rid}/${p.join('/')}`;
const rid = () => crypto.randomBytes(10).toString('hex');

// Upload: the untouched original is kept, and an optimised WebP is served.
router.post('/image', imgUpload.single('file'), wrap(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Choose an image to upload');
  const image = await prepareImage(req.file.buffer);
  const id = rid();
  await fs.mkdir(dirFor(req.user.restaurantId, 'originals'), { recursive: true });
  await fs.writeFile(dirFor(req.user.restaurantId, 'originals', `${id}.${image.ext}`), req.file.buffer);
  await fs.writeFile(dirFor(req.user.restaurantId, `${id}.webp`), image.optimized);
  res.status(201).json({ url: urlFor(req.user.restaurantId, `${id}.webp`), originalUrl: urlFor(req.user.restaurantId, 'originals', `${id}.${image.ext}`), width: image.width, height: image.height });
}));

// GLB upload with real validation: glTF-binary magic, version, declared length, JSON chunk.
router.post('/model', glbUpload.single('file'), wrap(async (req, res) => {
  const f = req.file;
  if (!f) throw new HttpError(400, 'Choose a .glb file');
  if (!/\.glb$/i.test(f.originalname)) throw new HttpError(400, 'Only .glb files are supported');
  const model = inspectModel(f.buffer);
  const id = rid();
  await fs.mkdir(dirFor(req.user.restaurantId, 'models'), { recursive: true });
  await fs.writeFile(dirFor(req.user.restaurantId, 'models', `${id}.glb`), f.buffer);
  res.status(201).json({ url: urlFor(req.user.restaurantId, 'models', `${id}.glb`), ...model });
}));

router.get('/capabilities', (_req, res) => res.json({ removeBackground: Boolean(config.removeBgKey), formats: ['webp', 'jpeg', 'png'] }));

// Image Studio: always writes a NEW file; the source/original is never modified.
router.post('/process', wrap(async (req, res) => {
  const d = parse(z.object({
    sourceUrl: z.string().max(500),
    crop: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0.01).max(1), h: z.number().min(0.01).max(1) }).optional(),
    width: z.number().int().min(64).max(3000).optional(),
    enhance: z.boolean().optional(),
    removeBackground: z.boolean().optional(),
    format: z.enum(['webp', 'jpeg', 'png']).default('webp'),
    quality: z.number().int().min(40).max(100).default(82),
  }), req.body);
  const prefix = `/uploads/${req.user.restaurantId}/`;
  const rel = d.sourceUrl.startsWith(prefix) ? d.sourceUrl.slice(prefix.length) : null;
  if (!rel || rel.includes('..') || rel.startsWith('/')) throw new HttpError(400, 'You can only edit your own images');
  const src = path.join(config.uploadDir, req.user.restaurantId, rel);
  let input;
  try { input = await fs.readFile(src); } catch { throw new HttpError(404, 'Source image not found'); }
  if (d.removeBackground) {
    if (!config.removeBgKey) throw new HttpError(501, 'Background removal needs REMOVE_BG_API_KEY to be configured on the server.');
    const fd = new FormData();
    fd.append('image_file', new Blob([input]), 'image.png');
    fd.append('size', 'auto');
    const r = await fetch('https://api.remove.bg/v1.0/removebg', { method: 'POST', headers: { 'X-Api-Key': config.removeBgKey }, body: fd });
    if (!r.ok) throw new HttpError(502, `Background removal service failed (${r.status})`);
    input = Buffer.from(await r.arrayBuffer());
  }
  let img = sharp(input).rotate();
  if (d.crop) {
    const m = await sharp(input).rotate().metadata();
    const left = Math.round(d.crop.x * m.width), top = Math.round(d.crop.y * m.height);
    const width = Math.max(1, Math.min(m.width - left, Math.round(d.crop.w * m.width)));
    const height = Math.max(1, Math.min(m.height - top, Math.round(d.crop.h * m.height)));
    img = sharp(await img.extract({ left, top, width, height }).toBuffer());
  }
  if (d.width) img = img.resize({ width: d.width, withoutEnlargement: true });
  if (d.enhance) img = img.normalise().modulate({ saturation: 1.12, brightness: 1.03 }).sharpen({ sigma: 0.8 });
  const out = await (d.format === 'jpeg' ? img.jpeg({ quality: d.quality, mozjpeg: true }) : d.format === 'png' ? img.png({ compressionLevel: 9 }) : img.webp({ quality: d.quality })).toBuffer();
  const id = rid();
  await fs.mkdir(dirFor(req.user.restaurantId), { recursive: true });
  await fs.writeFile(dirFor(req.user.restaurantId, `${id}.${d.format === 'jpeg' ? 'jpg' : d.format}`), out);
  res.status(201).json({ url: urlFor(req.user.restaurantId, `${id}.${d.format === 'jpeg' ? 'jpg' : d.format}`), sizeBytes: out.length });
}));

router.delete('/', wrap(async (req, res) => {
  const { url } = parse(z.object({ url: z.string() }), req.body);
  const prefix = `/uploads/${req.user.restaurantId}/`;
  if (!url.startsWith(prefix) || url.includes('..')) throw new HttpError(400, 'You can only delete your own files');
  await fs.rm(path.join(config.uploadDir, req.user.restaurantId, url.slice(prefix.length)), { force: true });
  res.json({ ok: true });
}));
