import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.DATABASE_URL = 'postgres://test:test@127.0.0.1:1/qrmenu';
process.env.JWT_SECRET = 'test-secret-for-password-recovery';
process.env.RESEND_API_KEY = 'test-api-key';
process.env.RESEND_EMAIL_DOMAIN = 'example.com';
process.env.PUBLIC_APP_URL = 'https://app.example.com';
process.env.VERCEL = '1';

const { createApp } = await import('../src/index.js');
const { pool } = await import('../src/db.js');
const nativeFetch = globalThis.fetch;
const originalQuery = pool.query;
let account = true;
let deliveryStatus = 200;
let emailPayload;
let storedHash;
let deleted = false;

pool.query = async (sql, params) => {
  if (sql.startsWith('SELECT id FROM users WHERE lower(email)')) return { rows: account ? [{ id: 'user-1' }] : [] };
  if (sql.startsWith('INSERT INTO password_resets')) { storedHash = params[1]; return { rows: [] }; }
  if (sql.startsWith('DELETE FROM password_resets')) { deleted = params[0] === storedHash; return { rows: [] }; }
  throw new Error(`Unexpected query: ${sql}`);
};
globalThis.fetch = async (url, options) => {
  if (url === 'https://api.resend.com/emails') {
    emailPayload = JSON.parse(options.body);
    return new Response('', { status: deliveryStatus });
  }
  return nativeFetch(url, options);
};

const server = createApp().listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const request = () => nativeFetch(`${base}/api/auth/forgot`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@example.com' }) });

try {
  await test('sends a reset link without storing its plaintext token', async () => {
    const response = await request();
    assert.equal(response.status, 200);
    assert.deepEqual(emailPayload.to, ['owner@example.com']);
    const link = emailPayload.text.match(/https:\/\/[^\s]+/)[0];
    const token = new URL(link).searchParams.get('token');
    assert.match(token, /^[a-f0-9]{48}$/);
    assert.notEqual(storedHash, token);
    assert.equal(new URL(link).origin, 'https://app.example.com');
  });
  await test('failed delivery invalidates the reset token and does not reveal account existence', async () => {
    deliveryStatus = 403;
    const failed = await request();
    assert.equal(failed.status, 200);
    assert.equal(deleted, true);
    const failedBody = await failed.json();
    account = false;
    const missing = await request();
    assert.deepEqual(await missing.json(), failedBody);
  });
  await test('a reset updates the password once and rejects replay', async () => {
    const originalConnect = pool.connect;
    let used = false;
    let updatedPassword;
    pool.connect = async () => ({
      async query(sql) {
        if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [] };
        if (sql.startsWith('SELECT id FROM users WHERE id=')) return { rows: used ? [] : [{ id: 'user-1' }] };
        if (sql.startsWith('UPDATE password_resets SET used=true WHERE token_hash=')) { used = true; return { rows: [{ id: 'reset-1' }] }; }
        if (sql.startsWith('UPDATE users SET password_hash=')) { updatedPassword = true; return { rows: [] }; }
        if (sql.startsWith('UPDATE password_resets SET used=true WHERE user_id=')) return { rows: [] };
        throw new Error(`Unexpected transaction query: ${sql}`);
      },
      release() {},
    });
    try {
      const submit = () => nativeFetch(`${base}/api/auth/reset`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'a'.repeat(48), newPassword: 'NewPassword123' }) });
      assert.equal((await submit()).status, 200);
      assert.equal(updatedPassword, true);
      assert.equal((await submit()).status, 400);
    } finally {
      pool.connect = originalConnect;
    }
  });
} finally {
  globalThis.fetch = nativeFetch;
  pool.query = originalQuery;
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
}
