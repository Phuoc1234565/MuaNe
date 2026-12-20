import 'reflect-metadata';
import { Body, Controller, Headers, Module, Post, Req, UseGuards } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Request } from 'express';
import { Groups } from './groups';
import { SagaInbox } from '@muane/nest-common';
import { group } from '@muane/contracts';
import { z } from 'zod';
import { publicIds, reference, reserve, restock } from '@muane/contracts';
import {
  CHECKS, HealthController, configureHttp, required, ServiceDatabase,
  dto, internal, InternalGuard, JwtGuard, RolesGuard, Roles
} from '@muane/nest-common';
import { CatalogConsumer, StockSync, InventoryOutbox } from './catalog';
import { ExpiryWorker, Inventory } from './inventory';

@Controller('inventory')
@UseGuards(InternalGuard, JwtGuard, RolesGuard)
@Roles('seller')
class SellerInventory {
  constructor(private readonly inventory: Inventory) {}

  private async owner(req: Request, ids: string[]) {
    const response = await internal('CATALOG_PORT', '/internal/owned-variants',
      String(req.get('x-request-id')), req.headers.authorization, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids })
      });
    const data = z.object({ shopId: z.uuid(), variants: z.array(z.object({
      productId: z.uuid(), listed: z.boolean()
    })).min(1) }).parse(await response.json());
    return { shopId: data.shopId, ...data.variants[0] };
  }

  @Post('stocks')
  async stocks(@Req() req: Request, @Body() body: unknown) {
    const { ids } = dto(publicIds, body);
    await this.owner(req, ids);
    return this.inventory.stocks(ids);
  }

  @Post('restock')
  async restock(@Req() req: Request, @Body() body: unknown) {
    const input = dto(restock, body);
    return this.inventory.restock(await this.owner(req, [input.variantId]), input);
  }
}

@Controller('internal')
@UseGuards(InternalGuard)
class InternalInventory {
  constructor(private readonly inventory: Inventory, private groups: Groups) {}

  @Post('group')
  group(@Body() body: unknown) {
    const data = dto(group.extend({ action: z.enum(['status','outcome','release','return']) }), body);
    return this.groups.inspect(data, data.action);
  }

  @Post('availability')
  async available(@Body() body: unknown) {
    const stocks = await this.inventory.stocks(dto(publicIds, body).ids);
    return stocks.map(({ variantId, available }) => ({ variantId, available }));
  }

  @Post('reserve')
  reserve(@Body() body: unknown, @Headers('x-request-id') rid: string) {
    return this.inventory.reserve(dto(reserve, body), rid);
  }

  @Post('commit')
  commit(@Body() body: unknown, @Headers('x-request-id') rid: string) {
    return this.inventory.commit(dto(reference, body), rid);
  }

  @Post('release')
  release(@Body() body: unknown) { return this.inventory.release(dto(reference, body)); }
}

@Module({
  controllers: [HealthController, SellerInventory, InternalInventory],
  providers: [
    InternalGuard, JwtGuard, RolesGuard, Inventory, ExpiryWorker, CatalogConsumer, StockSync, InventoryOutbox, Groups,
    { provide: SagaInbox, inject: [ServiceDatabase, Groups],
      useFactory: (db: ServiceDatabase, groups: Groups) => new SagaInbox(db, 'inventory', (c,e) => groups.command(c,e)) },
    { provide: ServiceDatabase, useFactory: () => new ServiceDatabase('inventory') },
    {
      provide: CHECKS, inject: [ServiceDatabase, CatalogConsumer, SagaInbox],
      useFactory: (db: ServiceDatabase, consumer: CatalogConsumer, inbox: SagaInbox) => ({
        rabbitmq: async () => { if (!consumer.ready || !inbox.ready) throw new Error(); },
        postgres: () => db.pool.query('SELECT 1 FROM stocks, reservations, stock_movements, outbox_events, processed_events LIMIT 0')
      })
    }
  ]
})
class InventoryModule {}

async function main() {
  const app = await NestFactory.create(InventoryModule, { logger: false });
  configureHttp(app, 'inventory');
  await app.listen(Number(required('INVENTORY_PORT')), '127.0.0.1');
}

main().catch(() => {
  console.error('Inventory startup failed');
  process.exit(1);
});
