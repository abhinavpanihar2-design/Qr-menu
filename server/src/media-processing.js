import crypto from 'node:crypto';
import sharp from 'sharp';
import { HttpError } from './util.js';
import { blobMediaStore } from './blob-media.js';
import { createBlobStaging } from './blob-staging.js';

export async function prepareImage(buffer) {
  let meta;
  try { meta = await sharp(buffer).metadata(); } catch { throw new HttpError(400, 'That file is not a valid image'); }
  const ext = { jpeg: 'jpg', png: 'png', webp: 'webp' }[meta.format];
  if (!ext || !meta.width || !meta.height || meta.width > 12000 || meta.height > 12000) throw new HttpError(400, 'Image dimensions or format are not supported');
  let optimized;
  try {
    optimized = await sharp(buffer).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch { throw new HttpError(400, 'That file is not a valid image'); }
  return { ext, contentType: `image/${meta.format}`, optimized, width: meta.width, height: meta.height };
}

export function inspectModel(buffer) {
  if (buffer.length < 20 || buffer.toString('ascii', 0, 4) !== 'glTF') throw new HttpError(400, 'Not a valid GLB file (bad header)');
  if (buffer.readUInt32LE(4) !== 2) throw new HttpError(400, 'Only glTF 2.0 is supported');
  if (buffer.readUInt32LE(8) !== buffer.length) throw new HttpError(400, 'GLB file is truncated or corrupt');
  const jsonLength = buffer.readUInt32LE(12);
  if (buffer.readUInt32LE(16) !== 0x4e4f534a || jsonLength > buffer.length - 20) throw new HttpError(400, 'GLB is missing its JSON chunk');
  let gltf;
  try { gltf = JSON.parse(buffer.toString('utf8', 20, 20 + jsonLength)); } catch { throw new HttpError(400, 'GLB JSON chunk is unreadable'); }
  if (!gltf || typeof gltf !== 'object' || Array.isArray(gltf)) throw new HttpError(400, 'GLB JSON chunk is invalid');
  for (const entries of [gltf.buffers, gltf.images]) {
    if (entries !== undefined && (!Array.isArray(entries) || entries.some((entry) => !entry || typeof entry !== 'object' || (entry.uri !== undefined && (typeof entry.uri !== 'string' || !entry.uri.startsWith('data:')))))) {
      throw new HttpError(400, 'GLB must be self-contained (no external files)');
    }
  }
  if (gltf.nodes !== undefined && !Array.isArray(gltf.nodes)) throw new HttpError(400, 'GLB nodes are invalid');
  const meshNames = (gltf.nodes || []).filter((node) => node && typeof node === 'object' && node.mesh !== undefined && typeof node.name === 'string' && node.name).map((node) => node.name);
  return { meshNames: [...new Set(meshNames)], meshCount: meshNames.length, sizeBytes: buffer.length };
}

export function createStagedMediaFinalizer({ staging = createBlobStaging(), store = blobMediaStore, createId = () => crypto.randomBytes(10).toString('hex') } = {}) {
  async function cleanup(restaurantId, pathname, kind) {
    try { await staging.remove(restaurantId, pathname, kind); } catch (error) { console.error('Staged media cleanup failed', error); }
  }
  return {
    async image(restaurantId, pathname) {
      const buffer = await staging.read(restaurantId, pathname, 'image');
      const image = await prepareImage(buffer);
      const id = createId();
      const url = `/uploads/${restaurantId}/${id}.webp`;
      const originalUrl = `/uploads/${restaurantId}/originals/${id}.${image.ext}`;
      await store.put(restaurantId, originalUrl, buffer, image.contentType);
      try { await store.put(restaurantId, url, image.optimized, 'image/webp'); }
      catch (error) {
        try { await store.delete(restaurantId, originalUrl); } catch (cleanupError) { console.error('Original media cleanup failed', cleanupError); }
        throw error;
      }
      await cleanup(restaurantId, pathname, 'image');
      return { url, originalUrl, width: image.width, height: image.height };
    },
    async model(restaurantId, pathname) {
      const buffer = await staging.read(restaurantId, pathname, 'model');
      const model = inspectModel(buffer);
      const url = `/uploads/${restaurantId}/models/${createId()}.glb`;
      await store.put(restaurantId, url, buffer, 'model/gltf-binary');
      await cleanup(restaurantId, pathname, 'model');
      return { url, ...model };
    },
  };
}
