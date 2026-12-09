// Syntax-checks every backend module and verifies the DB connection + migrations.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []);
let bad = 0;
for (const f of walk('src')) { const r = spawnSync(process.execPath, ['--check', f]); if (r.status) { bad++; console.error(r.stderr.toString()); } }
if (bad) process.exit(1);
console.log('syntax ok');
const { pool } = await import('../src/db.js'); const { migrate } = await import('../src/migrate.js');
await migrate(() => {}); await pool.query('SELECT 1'); console.log('database ok'); await pool.end();
