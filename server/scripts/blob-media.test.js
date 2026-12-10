import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBlobMediaStore, mediaPath } from '../src/blob-media.js';

const owner = '12345678-1234-1234-1234-123456789abc';
const other = '12345678-1234-1234-1234-123456789abd';
const image = `/uploads/${owner}/0123456789abcdef0123.webp`;

test('media paths are confined to the authenticated restaurant namespace', () => {
  assert.equal(mediaPath(owner, image), image.slice(1));
  for (const url of [
    image.replace(owner, other),
    `/uploads/${owner}/../${other}/0123456789abcdef0123.webp`,
    `/uploads/${owner}/%2e%2e/0123456789abcdef0123.webp`,
    `https://example.com${image}`,
    `/uploads/${owner}/originals/nested/0123456789abcdef0123.png`,
    `/uploads/${owner}/0123456789abcdef0123.svg`,
  ]) assert.equal(mediaPath(owner, url), null);
});

test('storage uses private access and rejects another restaurant before touching Blob', async () => {
  const calls = [];
  const storage = createBlobMediaStore({
    put: async (...args) => { calls.push(['put', ...args]); },
    get: async (...args) => { calls.push(['get', ...args]); return { statusCode: 200 }; },
    del: async (...args) => { calls.push(['del', ...args]); },
  });
  await assert.rejects(storage.put(other, image, Buffer.from('x'), 'image/webp'), /Invalid media path/);
  await assert.rejects(storage.get(other, image), /Invalid media path/);
  await assert.rejects(storage.delete(other, image), /Invalid media path/);
  assert.equal(calls.length, 0);
  assert.equal(await storage.put(owner, image, Buffer.from('x'), 'image/webp'), image);
  await storage.get(owner, image, 'etag');
  await storage.delete(owner, image);
  assert.deepEqual(calls[0][3], { access: 'private', contentType: 'image/webp', allowOverwrite: false });
  assert.deepEqual(calls[1][2], { access: 'private', ifNoneMatch: 'etag' });
  assert.equal(calls[2][1], image.slice(1));
});
