import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { connect, type Channel, type ChannelModel } from 'amqplib';
import type { PoolClient } from 'pg';
import { inventoryExchange } from '@muane/contracts';
import { z } from 'zod';
import { required } from './http';
import { ServiceDatabase } from './database';
import { TransactionalOutbox } from './outbox';

const exchange = 'muane.checkout';
const queues = {
  inventory: ['order.created', 'order.stock_commit_requested'],
  payment: ['payment.requested'],
  order: ['payment.link_ready', 'payment.succeeded', 'payment.failed', 'payment.refund_updated', 'inventory.*']
};
type Target = keyof typeof queues;
const envelope = z.looseObject({ eventId: z.uuid(), type: z.string() });
export type Envelope = z.infer<typeof envelope>;

async function bind(channel: Channel) {
  for (const name of [exchange, inventoryExchange]) await channel.assertExchange(name, 'topic', { durable: true });
  for (const [target, routes] of Object.entries(queues)) {
    const queue = exchange + '.' + target;
    await channel.assertQueue(queue + '.failed', { durable: true });
    await channel.assertQueue(queue, { durable: true, deadLetterExchange: '', deadLetterRoutingKey: queue + '.failed' });
    for (const route of routes) await channel.bindQueue(queue, route === 'inventory.*' ? inventoryExchange : exchange, route);
  }
}

export class SagaOutbox extends TransactionalOutbox {
  constructor(db: ServiceDatabase) { super(db, exchange, bind); }
}

export async function emit(c: PoolClient, type: string, checkoutId: string, data: object = {}) {
  const eventId = randomUUID();
  const event = { ...data, type, eventId, checkoutId, correlationId: checkoutId, occurredAt: new Date().toISOString() };
  await c.query('INSERT INTO outbox_events(id,aggregate_id,type,payload,correlation_id) VALUES ($1,$2,$3,$4,$2::uuid::text)',
    [eventId, checkoutId, type, event]);
}

export class SagaInbox {
  private conn?: ChannelModel;
  private stopped = false;
  ready = false;

  constructor(private db: ServiceDatabase, private target: Target,
    private handle: (c: PoolClient, event: Envelope) => Promise<void>) {}

  onModuleInit() { void this.listen(); }
  onModuleDestroy() { this.stopped = true; return this.conn?.close().catch(() => {}); }

  private async listen() {
    while (!this.stopped) {
      try {
        const conn = this.conn = await connect({ hostname: '127.0.0.1', port: Number(required('RABBITMQ_PORT')),
          username: 'muane', password: required('RABBITMQ_PASSWORD'), heartbeat: 5 }, { timeout: 3000 });
        conn.on('error', () => {});
        const closed = new Promise<void>(resolve => conn.once('close', () => resolve()));
        const channel = await conn.createChannel();
        const close = () => void conn.close().catch(() => {});
        channel.on('error', close);
        channel.on('close', close);
        await bind(channel);
        await channel.prefetch(1);
        await channel.consume(exchange + '.' + this.target, msg => {
          if (!msg) return close();
          void (async () => {
            let event: Envelope;
            try {
              event = envelope.parse(JSON.parse(msg.content.toString()));
              if (event.type !== msg.fields.routingKey || event.eventId !== msg.properties.messageId) throw new Error();
            } catch { return channel.nack(msg, false, false); }
            for (let i = 0; i < 5; i++) {
              try {
                await this.db.transaction(async c => {
                  const first = await c.query('INSERT INTO processed_events(event_id) VALUES ($1) ON CONFLICT DO NOTHING',
                    [event.eventId]);
                  if (first.rowCount) await this.handle(c, event);
                });
                return channel.ack(msg);
              } catch {
                await wait(250 * 2 ** i);
              }
            }
            channel.nack(msg, false, false);
          })().catch(close);
        });
        this.ready = true;
        await closed;
      } catch { await this.conn?.close().catch(() => {}); }
      finally { this.ready = false; }
      if (!this.stopped) await wait(1500);
    }
  }
}

export abstract class Poller {
  private timer?: NodeJS.Timeout;
  private stopped = false;
  abstract work(): Promise<boolean>;
  onModuleInit() { void this.tick(); }
  onModuleDestroy() { this.stopped = true; clearTimeout(this.timer); }
  private async tick() {
    let delay = 300;
    try { if (await this.work()) delay = 5; }
    catch { delay = 1500; console.warn('Retrying durable work', this.constructor.name); }
    if (!this.stopped) this.timer = setTimeout(() => void this.tick(), delay);
  }
}
