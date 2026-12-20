import 'reflect-metadata';
import { Body, Controller, ForbiddenException, Get, Headers, Module, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Request } from 'express';
import { z } from 'zod';
import { checkoutInput, key, orderAction, type Principal, provider, selection, shop } from '@muane/contracts';
import { CHECKS, HealthController, configureHttp, required, dto, internal, InternalGuard, JwtGuard, Roles, RolesGuard,
  ServiceDatabase, SagaInbox, SagaOutbox } from '@muane/nest-common';
import { Orders } from './orders';
import { Saga, wake } from './saga';

type Auth = Request & { user:Principal };
const ctx = (r:Auth) => ({user:r.user.sub,auth:r.headers.authorization!,rid:r.get('x-request-id')!});
async function owner(r:Auth) {
  const response = await internal('SHOP_PORT','/shops/me',ctx(r).rid,ctx(r).auth);
  const own = shop.safeParse((await response.json()).shop);
  if (!own.success || own.data.ownerId !== r.user.sub || own.data.status !== 'approved') throw new ForbiddenException();
  return own.data.id;
}

@Controller()
@UseGuards(InternalGuard,JwtGuard,RolesGuard)
class OrderController {
  constructor(private orders:Orders) {}
  @Post('checkout/preview')
  preview(@Req() r:Auth,@Body() data:unknown) { return this.orders.preview(ctx(r),dto(selection,data)); }
  @Post('checkout')
  create(@Req() r:Auth,@Body() data:unknown,@Headers('idempotency-key') k:string) {
    return this.orders.create(ctx(r),dto(checkoutInput,data),dto(key,k));
  }
  @Get('checkouts')
  list(@Req() r:Auth) { return this.orders.list(r.user.sub,false); }
  @Get('checkouts/:id')
  detail(@Req() r:Auth,@Param('id',ParseUUIDPipe) id:string) { return this.orders.list(r.user.sub,false,id); }
  @Post('checkouts/:id/retry')
  retry(@Req() r:Auth,@Param('id',ParseUUIDPipe) id:string,@Body() body:unknown,@Headers('idempotency-key') k:string) {
    return this.orders.retry(r.user.sub,id,dto(z.strictObject({provider}),body).provider,dto(key,k));
  }
  @Post('orders/:id/cancel')
  cancel(@Req() r:Auth,@Param('id',ParseUUIDPipe) id:string) { return this.orders.action(r.user.sub,false,id,'cancel'); }
  @Get('seller/orders') @Roles('seller')
  async seller(@Req() r:Auth) { return this.orders.list(await owner(r),true); }
  @Get('seller/orders/:id') @Roles('seller')
  async sellerDetail(@Req() r:Auth,@Param('id',ParseUUIDPipe) id:string) {
    return this.orders.list(await owner(r),true,id);
  }
  @Post('seller/orders/:id/:action') @Roles('seller')
  async action(@Req() r:Auth,@Param('id',ParseUUIDPipe) id:string,@Param('action') a:string) {
    return this.orders.action(await owner(r),true,id,dto(orderAction,a));
  }
}

@Module({
  controllers:[HealthController,OrderController],
  providers:[InternalGuard,JwtGuard,RolesGuard,Orders,Saga,
    { provide:ServiceDatabase,useFactory:() => new ServiceDatabase('order') },
    { provide:SagaOutbox,inject:[ServiceDatabase],useFactory:(db:ServiceDatabase) => new SagaOutbox(db) },
    { provide:SagaInbox,inject:[ServiceDatabase],useFactory:(db:ServiceDatabase) => new SagaInbox(db,'order',wake) },
    { provide:CHECKS,inject:[ServiceDatabase,SagaInbox],useFactory:(db:ServiceDatabase,q:SagaInbox) => ({
      postgres:() => db.pool.query('SELECT 1 FROM checkouts LIMIT 0'),
      rabbitmq: async () => { if (!q.ready) throw new Error(); }
    }) }
  ]
})
class OrderModule {}
async function main() {
  const app = await NestFactory.create(OrderModule,{logger:false});
  configureHttp(app,'order');
  await app.listen(Number(required('ORDER_PORT')),'127.0.0.1');
}
main().catch(() => { console.error('Order startup failed'); process.exit(1); });
