import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Readable } from 'node:stream';
import { createBlobStaging } from '../src/blob-staging.js';

const owner = '12345678-1234-1234-1234-123456789abc';
const other = '12345678-1234-1234-1234-123456789abd';

test('staged upload grants are private, narrowly scoped, expiring and limited', async () => {
  let options;
  const staging = createBlobStaging({ issueToken: async (o) => { options = o; return 'token'; } });
  const before = Date.now();
  const grant = await staging.create(owner, 'image');
  assert.match(grant.pathname, new RegExp(`^staging/${owner}/[a-f0-9]{40}/image$`));
  assert.equal(grant.token, 'token');
  assert.equal(options.pathname, grant.pathname);
  assert.equal(options.maximumSizeInBytes, 8 * 1024 * 1024);
  assert.deepEqual(options.allowedContentTypes, ['image/jpeg', 'image/png', 'image/webp']);
  assert.equal(options.allowOverwrite, false);
  assert.equal(options.ttlDays, 1);
  assert.ok(options.validUntil >= before && options.validUntil <= Date.now() + 300000);
  await assert.rejects(staging.create(owner, 'other'), /Invalid upload request/);
  await assert.rejects(staging.create('not-a-uuid', 'image'), /Invalid upload request/);
});

test('staged objects cannot be read or deleted outside their restaurant and type', async () => {
  const calls = [];
  const staging = createBlobStaging({
    issueToken: async () => 'token',
    read: async (...args) => { calls.push(args); return { statusCode: 200, stream: Readable.from([Buffer.from('content')]) }; },
    remove: async (...args) => calls.push(args),
  });
  const { pathname } = await staging.create(owner, 'image');
  await assert.rejects(staging.read(other, pathname, 'image'), /Invalid staged upload/);
  await assert.rejects(staging.remove(other, pathname, 'image'), /Invalid staged upload/);
  await assert.rejects(staging.read(owner, pathname, 'model'), /Invalid staged upload/);
  await assert.rejects(staging.read(owner, `${pathname}/../model`, 'image'), /Invalid staged upload/);
  assert.equal(calls.length, 0);
  assert.equal((await staging.read(owner, pathname, 'image')).toString(), 'content');
  assert.deepEqual(calls[0], [pathname, { access: 'private' }]);
  await staging.remove(owner, pathname, 'image');
  assert.deepEqual(calls[1], [pathname]);
});

test('staged reads reject missing, empty and oversized data', async () => {
  const pathname = `staging/${owner}/${'a'.repeat(40)}/image`;
  for (const [result, expected] of [
    [null, /not found/],
    [{ statusCode: 200, stream: Readable.from([]) }, /empty/],
    [{ statusCode: 200, stream: Readable.from([Buffer.alloc(8 * 1024 * 1024 + 1)]) }, /too large/],
  ]) {
    const staging = createBlobStaging({ read: async () => result });
    await assert.rejects(staging.read(owner, pathname, 'image'), expected);
  }
});
