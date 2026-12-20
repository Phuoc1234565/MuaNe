import { execFileSync } from 'node:child_process';
import { ServiceDatabase } from '../packages/nest-common/dist/index.js';
import { ensureBucket } from '../services/catalog-service/dist/media.js';

execFileSync('docker', ['compose', '--env-file', '.env', '-f', 'infra/docker/docker-compose.yml',
  'exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', 'postgres',
  '-f', '/docker-entrypoint-initdb.d/02-commerce.sql'], { stdio: 'inherit' });

for (const service of ['identity', 'shop', 'catalog', 'inventory', 'order', 'payment']) {
  const db = new ServiceDatabase(service);
  try {
    await db.migrate('services/' + service + '-service/migrations');
    console.log(service, 'database is up to date');
  } finally {
    await db.onModuleDestroy();
  }
}
await ensureBucket();
console.log('Private MinIO bucket ready');
