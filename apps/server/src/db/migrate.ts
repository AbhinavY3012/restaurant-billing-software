import fs from 'fs';
import path from 'path';
import { pool } from './pool';

async function runMigrations() {
  const migrationsDir = path.resolve(__dirname, '../../../../database/migrations');
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
    console.log(`[migrate] Applying ${file}...`);
    await pool.query(sql);
  }
  console.log('[migrate] All migrations applied successfully.');
}

runMigrations()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[migrate] Failed:', err);
    process.exit(1);
  });
