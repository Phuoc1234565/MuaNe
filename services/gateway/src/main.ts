import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { CHECKS, HealthController, configureHttp, JwtGuard, required, RolesGuard } from '@muane/nest-common';
import { GatewayController } from './controller';
import { IdentityClient } from './identity';
import { LoginLimit } from './login-limit';
import { CommerceController } from './commerce';
import { OrderGateway } from './orders';
import { CartGateway } from './cart';
import { BuyerController } from './buyer';
import { internal } from '@muane/nest-common';

@Module({
  controllers: [HealthController, GatewayController, CommerceController, BuyerController, CartGateway, OrderGateway],
  providers: [
    IdentityClient, LoginLimit, JwtGuard, RolesGuard,
    {
      provide: CHECKS, inject: [IdentityClient, LoginLimit],
      useFactory: (identity: IdentityClient, limiter: LoginLimit) => ({
        identity: () => identity.probe(), redis: () => limiter.probe(),
        shop: () => internal('SHOP_PORT', '/ready', '').then(r => r.json()),
        catalog: () => internal('CATALOG_PORT', '/ready', '').then(r => r.json()),
        cart: () => internal('CART_PORT', '/ready', '').then(r => r.json()),
        order: () => internal('ORDER_PORT', '/ready', '').then(r => r.json()),
        payment: () => internal('PAYMENT_PORT', '/ready', '').then(r => r.json()),
        inventory: () => internal('INVENTORY_PORT', '/ready', '').then(r => r.json()),
        ...(process.env.WITHOUT_SEARCH === '1' ? {} : {
          search: () => internal('SEARCH_PORT', '/ready', '').then(r => r.json())
        })
      })
    }
  ]
})
class GatewayModule {}

async function main() {
  const app = await NestFactory.create(GatewayModule, { logger: false });
  configureHttp(app, 'gateway');
  app.enableCors({ origin: ['SELLER_PORT', 'BUYER_PORT'].map(key => 'http://127.0.0.1:' + Number(required(key))), credentials: true });
  await app.listen(Number(required('GATEWAY_PORT')), '127.0.0.1');
}

main().catch(() => {
  console.error('Gateway startup failed');
  process.exit(1);
});
