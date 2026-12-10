import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const temporaryDir = await mkdtemp(path.join(os.tmpdir(), 'qr-menu-deployment-'));
process.env.VERCEL = '1';
process.env.DATABASE_URL = 'postgres://test:test@127.0.0.1:1/qrmenu';
process.env.JWT_SECRET = 'deployment-test-secret-only';
process.env.UPLOAD_DIR = path.join(temporaryDir, 'uploads');

const { default: vercelApp } = await import('../../api/index.mjs');
const { createApp } = await import('../src/index.js');
const { pool } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');

async function withServer(app, run) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

try {
  await test('Vercel entry uses DATABASE_URL and leaves local upload storage untouched', async () => {
    assert.equal(pool.options.connectionString, process.env.DATABASE_URL);
    await assert.rejects(stat(process.env.UPLOAD_DIR), { code: 'ENOENT' });
    await mkdir(process.env.UPLOAD_DIR, { recursive: true });
    await writeFile(path.join(process.env.UPLOAD_DIR, 'sentinel.txt'), 'local-upload-sentinel');

    await withServer(vercelApp, async (base) => {
      for (const [method, route] of [['GET', '/api/media/capabilities'], ['POST', '/api/media/image'], ['DELETE', '/api/media']]) {
        const response = await fetch(base + route, { method });
        assert.equal(response.status, 503);
        assert.equal((await response.json()).error, 'Persistent media storage is not configured.');
      }
      const upload = await fetch(`${base}/uploads/sentinel.txt`);
      assert.notEqual(await upload.text(), 'local-upload-sentinel');
      const plans = await fetch(`${base}/api/subscription/plans`);
      assert.equal(plans.status, 200);
      const signup = await fetch(`${base}/api/auth/signup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      assert.equal(signup.status, 400);
    });
  });

  await test('local app creates and serves upload directory and retains media auth', async () => {
    delete process.env.VERCEL;
    await rm(path.join(temporaryDir, 'uploads'), { recursive: true, force: true });
    const app = createApp();
    await writeFile(path.join(temporaryDir, 'uploads', 'local.txt'), 'local upload');
    await withServer(app, async (base) => {
      assert.equal(await (await fetch(`${base}/uploads/local.txt`)).text(), 'local upload');
      assert.equal((await fetch(`${base}/api/media/capabilities`)).status, 401);
    });
  });

  await test('migration runner locks, commits and rolls back on failure', async () => {
    const originalConnect = pool.connect;
    const statements = [];
    let failInsert = false;
    let released = false;
    pool.connect = async () => ({
      async query(sql) {
        statements.push(sql);
        if (failInsert && sql.startsWith('INSERT INTO schema_migrations')) throw new Error('simulated failure');
        return { rows: [] };
      },
      release() { released = true; },
    });
    try {
      await migrate(() => {});
      assert.equal(statements[0], 'BEGIN');
      assert.match(statements[1], /pg_advisory_xact_lock/);
      assert.equal(statements.at(-1), 'COMMIT');
      assert.equal(released, true);
      statements.length = 0;
      released = false;
      failInsert = true;
      await assert.rejects(migrate(() => {}), /Migration 001_init.sql failed/);
      assert.equal(statements.at(-1), 'ROLLBACK');
      assert.equal(released, true);
    } finally {
      pool.connect = originalConnect;
    }
  });
} finally {
  await pool.end();
  await rm(temporaryDir, { recursive: true, force: true });
}
