import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { connect, type ChannelModel, type ConsumeMessage } from 'amqplib';
import { z } from 'zod';
import { catalogNotice, inventoryExchange, inventoryProduct, inventoryQueue } from '@muane/contracts';
import { bindInventory, internal, required, ServiceDatabase, TransactionalOutbox } from '@muane/nest-common';

@Injectable()
export class InventoryOutbox extends TransactionalOutbox {
  constructor(db: ServiceDatabase) {
    super(db, inventoryExchange, async channel => {
      await channel.assertExchange(inventoryExchange, 'topic', { durable: true });
      await channel.assertQueue('muane.inventory.events', { durable: true });
      await channel.bindQueue('muane.inventory.events', inventoryExchange, 'inventory.*');
    });
  }
}

@Injectable()
export class StockSync {
  constructor(private readonly db: ServiceDatabase) {}

  private async read(query: string) {
    const res = await internal('CATALOG_PORT', '/internal/inventory-products?' + query, randomUUID());
    return inventoryProduct.array().parse(await res.json());
  }

  // Prior volumes may predate this queue. Backfill missing rows only, never overwrite a live event.
  async backfill() {
    let cursor = '';
    for (;;) {
      const page = await this.read(cursor);
      await this.db.pool.query(
        `INSERT INTO stocks (variant_id,shop_id,product_id,listed)
         SELECT unnest(ids),"shopId",id,listed
         FROM jsonb_to_recordset($1::jsonb) AS p(id uuid,"shopId" uuid,listed boolean,ids uuid[])
         ON CONFLICT (variant_id) DO UPDATE SET product_id=excluded.product_id,listed=excluded.listed
         WHERE stocks.product_id IS NULL`, [JSON.stringify(page)]);
      if (page.length < 100) return;
      cursor = 'after=' + page[page.length - 1].id;
    }
  }

  async sync(event: z.infer<typeof catalogNotice>) {
    await this.db.transaction(async client => {
      const first = await client.query(
        'INSERT INTO processed_events(event_id) VALUES ($1) ON CONFLICT DO NOTHING', [event.eventId]);
      if (!first.rowCount) return;
      // Outbox deliveries may arrive out of order. Serialize by product and re-read Catalog.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [event.productId]);
      const [p] = await this.read('id=' + event.productId);
      await client.query(
        'UPDATE stocks SET listed=false WHERE product_id=$1 AND NOT (variant_id=ANY($2::uuid[]))',
        [event.productId, p?.ids ?? []]);
      if (p) await client.query(
        `INSERT INTO stocks (variant_id,shop_id,product_id,listed)
         SELECT v,$2,$3,$4 FROM unnest($1::uuid[]) v ON CONFLICT (variant_id)
         DO UPDATE SET product_id=excluded.product_id,listed=excluded.listed WHERE stocks.shop_id=excluded.shop_id`,
        [p.ids, p.shopId, p.id, p.listed]);
    });
  }
}

function decode(msg: ConsumeMessage) {
  try {
    const event = catalogNotice.parse(JSON.parse(msg.content.toString()));
    if (event.type === msg.fields.routingKey) return event;
  } catch { /* Invalid envelopes go to the failed queue. */ }
}

@Injectable()
export class CatalogConsumer implements OnModuleInit, OnModuleDestroy {
  private connection?: ChannelModel;
  private stopped = false;
  ready = false;

  constructor(private readonly sync: StockSync) {}
  onModuleInit() { void this.listen(); }

  private async listen() {
    while (!this.stopped) {
      const connection = await connect({
        hostname: '127.0.0.1', port: Number(required('RABBITMQ_PORT')), heartbeat: 5,
        username: 'muane', password: required('RABBITMQ_PASSWORD')
      }, { timeout: 3000 }).catch(() => undefined);
      if (!connection) { await wait(2000); continue; }
      this.connection = connection;
      const close = () => connection.close().catch(() => {});
      connection.on('error', () => {});
      const closed = new Promise<void>(resolve => connection.once('close', () => resolve()));
      try {
        const channel = await connection.createChannel();
        channel.on('error', () => {});
        channel.on('close', close);
        await bindInventory(channel);
        await this.sync.backfill();
        await channel.prefetch(1);
        await channel.consume(inventoryQueue, msg => {
          if (!msg) return void close();
          const event = decode(msg);
          if (!event) return channel.nack(msg, false, false);
          // Closing the connection requeues unacknowledged messages after a transient failure.
          void this.sync.sync(event).then(() => channel.ack(msg)).catch(close);
        });
        this.ready = true;
        if (!this.stopped) await closed;
      } catch { console.warn('Inventory consumer reconnecting'); }
      finally {
        this.ready = false;
        await close();
      }
      if (!this.stopped) await wait(2000);
    }
  }

  onModuleDestroy() {
    this.stopped = true;
    return this.connection?.close().catch(() => {});
  }
}
