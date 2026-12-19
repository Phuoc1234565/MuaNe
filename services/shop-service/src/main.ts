import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  CHECKS, HealthController, checkBroker, configureHttp, required, ServiceDatabase,
  InternalGuard, JwtGuard, RolesGuard
} from '@muane/nest-common';
import { PublicShops, Shops } from './shops';

@Module({
  controllers: [HealthController, Shops, PublicShops],
  providers: [
    InternalGuard, JwtGuard, RolesGuard,
    { provide: ServiceDatabase, useFactory: () => new ServiceDatabase('shop') },
    {
      provide: CHECKS, inject: [ServiceDatabase],
      useFactory: (db: ServiceDatabase) => ({
        postgres: () => db.pool.query('SELECT 1 FROM shops LIMIT 0'), rabbitmq: checkBroker
      })
    }
  ]
})
class ShopModule {}

async function main() {
  const app = await NestFactory.create(ShopModule, { logger: false });
  configureHttp(app, 'shop');
  await app.listen(Number(required('SHOP_PORT')), '127.0.0.1');
}

main().catch(() => {
  console.error('Shop startup failed');
  process.exit(1);
});
