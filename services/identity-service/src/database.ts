import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, type PoolClient } from 'pg';
import { required } from '@muane/nest-common';

@Injectable()
export class Database implements OnModuleDestroy {
  readonly pool = new Pool({
    host: '127.0.0.1', port: Number(required('POSTGRES_PORT')),
    database: 'identity_db', user: 'identity_user', password: required('IDENTITY_DB_PASSWORD'),
    connectionTimeoutMillis: 2000, statement_timeout: 5000
  }).on('error', () => console.error('Idle database connection lost'));

  async transaction<T>(run: (client: PoolClient) => Promise<T>) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async onModuleDestroy() { await this.pool.end(); }
}
