import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { createStagedMediaFinalizer, inspectModel } from '../src/media-processing.js';

const restaurant = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const id = '01234567890123456789';

function glb(json) {
  const encoded = Buffer.from(JSON.stringify(json));
  const padded = Buffer.concat([encoded, Buffer.alloc((4 - encoded.length % 4) % 4, 0x20)]);
  const header = Buffer.alloc(20);
  header.write('glTF'); header.writeUInt32LE(2, 4); header.writeUInt32LE(20 + padded.length, 8);
  header.writeUInt32LE(padded.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([header, padded]);
}

function fixture(buffer, kind = 'image') {
  const files = new Map();
  const removed = [];
  const staging = {
    async read(owner, pathname, requestedKind) {
      if (owner !== restaurant || pathname !== 'staged' || requestedKind !== kind) throw new Error('Invalid staged upload');
      return buffer;
    },
    async remove(owner, pathname, requestedKind) { removed.push([owner, pathname, requestedKind]); },
  };
  const store = {
    async put(owner, url, body, type) {
      assert.equal(owner, restaurant);
      files.set(url, { body, type });
    },
    async delete(owner, url) { assert.equal(owner, restaurant); files.delete(url); },
  };
  return { files, removed, store, staging, finalizer: createStagedMediaFinalizer({ staging, store, createId: () => id }) };
}

test('staged images are verified, optimized and saved privately through the owner store', async () => {
  const input = await sharp({ create: { width: 12, height: 8, channels: 3, background: 'red' } }).png().toBuffer();
  const f = fixture(input);
  const result = await f.finalizer.image(restaurant, 'staged');
  assert.equal(result.url, `/uploads/${restaurant}/${id}.webp`);
  assert.equal(result.originalUrl, `/uploads/${restaurant}/originals/${id}.png`);
  assert.equal(result.width, 12);
  assert.equal(result.height, 8);
  assert.deepEqual(f.files.get(result.originalUrl).body, input);
  assert.equal(f.files.get(result.url).type, 'image/webp');
  assert.equal((await sharp(f.files.get(result.url).body).metadata()).format, 'webp');
  assert.deepEqual(f.removed, [[restaurant, 'staged', 'image']]);
});

test('staged uploads cannot be finalized across restaurants or with invalid content', async () => {
  const f = fixture(Buffer.from('not an image'));
  await assert.rejects(f.finalizer.image(other, 'staged'), /Invalid staged upload/);
  await assert.rejects(f.finalizer.image(restaurant, 'staged'), /not a valid image/);
  assert.equal(f.files.size, 0);
  assert.equal(f.removed.length, 0);
});

test('failed optimized upload removes the newly written original', async () => {
  const input = await sharp({ create: { width: 4, height: 4, channels: 3, background: 'red' } }).png().toBuffer();
  const f = fixture(input);
  const put = f.store.put;
  f.store.put = async (...args) => { if (args[1].endsWith('.webp')) throw new Error('simulated failure'); return put(...args); };
  await assert.rejects(f.finalizer.image(restaurant, 'staged'), /simulated failure/);
  assert.equal(f.files.size, 0);
  assert.equal(f.removed.length, 0);
});

test('models must be valid self-contained GLBs before storage', async () => {
  const f = fixture(glb({ nodes: [{ name: 'Bun', mesh: 0 }, { name: 'Bun', mesh: 1 }], buffers: [{ byteLength: 0 }] }), 'model');
  const result = await f.finalizer.model(restaurant, 'staged');
  assert.deepEqual(result.meshNames, ['Bun']);
  assert.equal(result.meshCount, 2);
  assert.equal(f.files.get(result.url).type, 'model/gltf-binary');
  assert.deepEqual(f.removed, [[restaurant, 'staged', 'model']]);
  assert.throws(() => inspectModel(glb({ images: [{ uri: 'https://example.com/image.png' }] })), /self-contained/);
  assert.throws(() => inspectModel(glb({ buffers: [{ uri: 'buffer.bin' }] })), /self-contained/);
  const broken = glb({}); broken.writeUInt32LE(0xffffffff, 12);
  assert.throws(() => inspectModel(broken), /JSON chunk/);
});
