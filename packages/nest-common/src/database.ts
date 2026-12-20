import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ConflictException, type OnModuleDestroy } from '@nestjs/common';
import { Pool, type PoolClient } from 'pg';
import { required } from './http';

export class ServiceDatabase implements OnModuleDestroy {
  readonly pool: Pool;

  constructor(name: 'shop' | 'catalog' | 'identity' | 'inventory' | 'order' | 'payment') {
    this.pool = new Pool({
      host: '127.0.0.1', port: Number(required('POSTGRES_PORT')),
      database: name + '_db', user: name + '_user', password: required(name.toUpperCase() + '_DB_PASSWORD'),
      // Concurrent cold connections on Docker Desktop can take several seconds.
      connectionTimeoutMillis: 12000, idleTimeoutMillis: 60000, statement_timeout: 10000
    }).on('error', () => console.error('Idle database connection lost'));
  }

  async transaction<T>(run: (client: PoolClient) => Promise<T>) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException('Đường dẫn hoặc mã SKU đã được sử dụng.');
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async migrate(directory: string) {
    await this.transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(41001)');
      await client.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)');
      for (const file of (await readdir(directory)).filter(f => f.endsWith('.sql')).sort()) {
        if ((await client.query('SELECT 1 FROM migrations WHERE name = $1', [file])).rowCount) continue;
        await client.query(await readFile(join(directory, file), 'utf8'));
        await client.query('INSERT INTO migrations(name) VALUES ($1)', [file]);
        console.log('Applied', file);
      }
    });
  }

  async onModuleDestroy() { await this.pool.end(); }
}
