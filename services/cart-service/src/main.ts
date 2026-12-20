import 'reflect-metadata';
import { Body, Controller, Delete, Get, Headers, Module, Param, Post, Put, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { NestFactory } from '@nestjs/core';
import { cartLine, merge, type Principal, quote, removeLine } from '@muane/contracts';
import {
  CHECKS, CurrentUser, HealthController, configureHttp, required, dto, InternalGuard, JwtGuard
} from '@muane/nest-common';
import { Cart, quoteCart } from './cart';

@Controller('cart')
@UseGuards(InternalGuard)
class GuestController {
  constructor(private cart: Cart) {}

  @Post('consume')
  consume(@Body() body: unknown) {
    const data = dto(z.strictObject({ userId: z.uuid(), checkoutId: z.uuid(),
      items: z.array(cartLine.extend({ generation: z.uuid() })).min(1).max(100) }), body);
    return this.cart.consume(data.userId, data.checkoutId, data.items);
  }

  @Post('quote')
  view(@Body() body: unknown, @Headers('x-request-id') rid: string) {
    return quoteCart(dto(quote, body).items, rid);
  }
}

@Controller('cart')
@UseGuards(InternalGuard, JwtGuard)
class AccountController {
  constructor(private readonly cart: Cart) {}

  @Get()
  read(@CurrentUser() user: Principal, @Headers('x-request-id') rid: string) {
    return this.cart.run(user.sub, rid, 'read');
  }

  @Post('items')
  add(@CurrentUser() user: Principal, @Headers('x-request-id') rid: string, @Body() body: unknown) {
    return this.cart.run(user.sub, rid, 'add', [dto(cartLine, body)]);
  }

  @Put('items')
  set(@CurrentUser() user: Principal, @Headers('x-request-id') rid: string, @Body() body: unknown) {
    return this.cart.run(user.sub, rid, 'set', [dto(cartLine, body)]);
  }

  @Delete('items/:variantId')
  remove(@CurrentUser() user: Principal, @Headers('x-request-id') rid: string, @Param() params: unknown) {
    return this.cart.run(user.sub, rid, 'delete', [], dto(removeLine, params).variantId);
  }

  @Post('merge')
  merge(@CurrentUser() user: Principal, @Headers('x-request-id') rid: string, @Body() body: unknown) {
    const input = dto(merge, body);
    return this.cart.run(user.sub, rid, 'merge', input.items, input.mergeId);
  }
}

@Module({
  controllers: [HealthController, GuestController, AccountController],
  providers: [
    InternalGuard, JwtGuard, Cart,
    { provide: CHECKS, inject: [Cart], useFactory: (cart: Cart) => ({ redis: () => cart.probe() }) }
  ]
})
class CartModule {}

async function main() {
  const app = await NestFactory.create(CartModule, { logger: false });
  configureHttp(app, 'cart');
  await app.listen(Number(required('CART_PORT')), '127.0.0.1');
}

main().catch(() => {
  console.error('Cart startup failed');
  process.exit(1);
});
