import crypto from 'node:crypto';
import { get, del } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGED = /^staging\/([0-9a-f-]{36})\/([a-f0-9]{40})\/(image|model)$/;
const limits = {
  image: { maxBytes: 8 * 1024 * 1024, contentTypes: ['image/jpeg', 'image/png', 'image/webp'] },
  model: { maxBytes: 25 * 1024 * 1024, contentTypes: ['model/gltf-binary', 'application/octet-stream'] },
};

export function createBlobStaging({ issueToken = generateClientTokenFromReadWriteToken, read = get, remove = del } = {}) {
  function validatePath(restaurantId, pathname, kind) {
    const match = typeof pathname === 'string' && pathname.match(STAGED);
    if (!UUID.test(restaurantId || '') || !match || match[1] !== restaurantId || match[3] !== kind || !limits[kind]) {
      throw new Error('Invalid staged upload');
    }
    return limits[kind];
  }

  return {
    async create(restaurantId, kind) {
      if (!UUID.test(restaurantId || '') || !Object.hasOwn(limits, kind)) throw new Error('Invalid upload request');
      const pathname = `staging/${restaurantId}/${crypto.randomBytes(20).toString('hex')}/${kind}`;
      const policy = limits[kind];
      const token = await issueToken({
        pathname,
        maximumSizeInBytes: policy.maxBytes,
        allowedContentTypes: policy.contentTypes,
        validUntil: Date.now() + 5 * 60 * 1000,
        addRandomSuffix: false,
        allowOverwrite: false,
        ttlDays: 1,
      });
      return { pathname, token };
    },
    async read(restaurantId, pathname, kind) {
      const policy = validatePath(restaurantId, pathname, kind);
      const result = await read(pathname, { access: 'private' });
      if (!result || result.statusCode !== 200 || !result.stream) throw new Error('Staged upload not found');
      const chunks = [];
      let size = 0;
      for await (const chunk of result.stream) {
        size += chunk.length;
        if (size > policy.maxBytes) throw new Error('Staged upload is too large');
        chunks.push(chunk);
      }
      if (!size) throw new Error('Staged upload is empty');
      return Buffer.concat(chunks, size);
    },
    async remove(restaurantId, pathname, kind) {
      validatePath(restaurantId, pathname, kind);
      await remove(pathname);
    },
  };
}
