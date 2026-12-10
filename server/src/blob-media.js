import { put, get, del } from '@vercel/blob';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE = /^(?:(?:originals|models)\/)?[a-f0-9]{20}\.(?:jpg|png|webp|glb)$/;

export function mediaPath(restaurantId, url) {
  if (typeof restaurantId !== 'string' || !UUID.test(restaurantId) || typeof url !== 'string') return null;
  const prefix = `/uploads/${restaurantId}/`;
  if (!url.startsWith(prefix)) return null;
  const file = url.slice(prefix.length);
  if (!FILE.test(file)) return null;
  return `uploads/${restaurantId}/${file}`;
}

export function createBlobMediaStore(blob = { put, get, del }) {
  function ownedPath(restaurantId, url) {
    const pathname = mediaPath(restaurantId, url);
    if (!pathname) throw new Error('Invalid media path');
    return pathname;
  }
  return {
    async put(restaurantId, url, body, contentType) {
      const pathname = ownedPath(restaurantId, url);
      await blob.put(pathname, body, { access: 'private', contentType, allowOverwrite: false });
      return url;
    },
    async get(restaurantId, url, ifNoneMatch) {
      return blob.get(ownedPath(restaurantId, url), { access: 'private', ifNoneMatch });
    },
    async delete(restaurantId, url) {
      await blob.del(ownedPath(restaurantId, url));
    },
  };
}

export const blobMediaStore = createBlobMediaStore();
