import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  CHECKS, HealthController, checkBroker, configureHttp, required, ServiceDatabase,
  InternalGuard, JwtGuard, RolesGuard
} from '@muane/nest-common';
import { CatalogController, MediaController, ApprovedOwner, MediaSession } from './controller';
import { ApprovedShops, PublicCatalog } from './public';
import { Products } from './products';
import { Media } from './media';
import { OutboxWorker } from './outbox';

@Module({
  controllers: [HealthController, CatalogController, MediaController, PublicCatalog],
  providers: [
    InternalGuard, JwtGuard, RolesGuard, ApprovedOwner, MediaSession, ApprovedShops, Products, Media, OutboxWorker,
    { provide: ServiceDatabase, useFactory: () => new ServiceDatabase('catalog') },
    {
      provide: CHECKS, inject: [ServiceDatabase, Media],
      useFactory: (db: ServiceDatabase, media: Media) => ({
        postgres: () => db.pool.query(
          'SELECT 1 FROM categories, products, product_variants, product_images, outbox_events LIMIT 0'),
        rabbitmq: checkBroker, minio: () => media.ready()
      })
    }
  ]
})
class CatalogModule {}

async function main() {
  const app = await NestFactory.create(CatalogModule, { logger: false });
  configureHttp(app, 'catalog');
  await app.listen(Number(required('CATALOG_PORT')), '127.0.0.1');
}

main().catch(() => {
  console.error('Catalog startup failed');
  process.exit(1);
});
