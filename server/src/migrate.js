import fs from 'node:fs';
import path from 'node:path';
import { pool } from './db.js';
import { config } from './config.js';

export async function migrate(log = console.log) {
  const dir = path.join(config.root, 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const client = await pool.connect();
  let currentFile;
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('qr-menu-pro-migrations'))");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const applied = [];
    for (const file of files) {
      if (done.has(file)) continue;
      currentFile = file;
      await client.query(fs.readFileSync(path.join(dir, file), 'utf8'));
      await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
      applied.push(file);
    }
    await client.query('COMMIT');
    for (const file of applied) log(`applied ${file}`);
    log('migrations up to date');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw new Error(`${currentFile ? `Migration ${currentFile} failed` : 'Migration setup failed'}: ${e.message}`);
  } finally {
    client.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('migrate.js')) {
  migrate().then(() => pool.end()).catch((e) => { console.error(e.message); process.exit(1); });
}
