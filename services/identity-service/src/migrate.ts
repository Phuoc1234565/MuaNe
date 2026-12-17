import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Database } from './database';

async function migrate() {
  const db = new Database();
  const directory = join(__dirname, '../migrations');
  try {
    await db.transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(41001)');
      await client.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)');
      const files = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort();
      for (const file of files) {
        const done = await client.query('SELECT 1 FROM migrations WHERE name = $1', [file]);
        if (done.rowCount) continue;
        await client.query(await readFile(join(directory, file), 'utf8'));
        await client.query('INSERT INTO migrations(name) VALUES ($1)', [file]);
        console.log('Applied', file);
      }
    });
    console.log('Identity database is up to date');
  } finally {
    await db.onModuleDestroy();
  }
}

migrate().catch((err: { code?: string }) => {
  console.error('Migration failed', err.code ?? 'Check PostgreSQL availability and connection timeout');
  process.exitCode = 1;
});
