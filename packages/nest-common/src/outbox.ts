import { type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { connect, type ChannelModel, type ConfirmChannel } from 'amqplib';
import { required } from './http';
import { ServiceDatabase } from './database';

export function retrySeconds(attempts: number) {
  return Math.min(60, 2 ** Math.min(attempts, 6));
}

export class TransactionalOutbox implements OnModuleInit, OnModuleDestroy {
  private connection?: ChannelModel;
  private channel?: ConfirmChannel;
  private timer?: NodeJS.Timeout;
  private stopped = false;

  constructor(private readonly db: ServiceDatabase, private readonly exchange: string,
    private readonly bind: (channel: ConfirmChannel) => Promise<void>) {}

  onModuleInit() { void this.tick(); }

  private async tick() {
    let delay = 500;
    try {
      if (await this.dispatch()) delay = 5;
    } catch {
      console.warn('Outbox database unavailable');
      delay = 2000;
    }
    if (!this.stopped) this.timer = setTimeout(() => void this.tick(), delay);
  }

  private async open() {
    if (this.channel) return this.channel;
    const conn = await connect({
      hostname: '127.0.0.1', port: Number(required('RABBITMQ_PORT')), heartbeat: 5,
      username: 'muane', password: required('RABBITMQ_PASSWORD')
    }, { timeout: 3000 });
    this.connection = conn;
    conn.on('error', () => {});
    conn.on('close', () => {
      if (this.connection === conn) this.channel = this.connection = undefined;
    });
    const channel = await conn.createConfirmChannel();
    channel.on('error', () => {});
    await this.bind(channel);
    this.channel = channel;
    return channel;
  }

  private async publish(event: { type: string; eventId: string }) {
    const channel = await this.open();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Confirm timeout')), 5000);
      channel.publish(this.exchange, event.type, Buffer.from(JSON.stringify(event)), {
        persistent: true, messageId: event.eventId, contentType: 'application/json'
      }, (error: Error | null) => {
        clearTimeout(timer);
        if (error) reject(error);
        else resolve();
      });
    });
  }

  async dispatch() {
    return this.db.transaction(async client => {
      const { rows: [row] } = await client.query(
        `SELECT id,payload,attempts FROM outbox_events
         WHERE published_at IS NULL AND next_attempt_at <= now()
         ORDER BY next_attempt_at,created_at LIMIT 1 FOR UPDATE SKIP LOCKED`);
      if (!row) return false;
      try {
        await this.publish(row.payload);
      } catch {
        this.disconnect();
        const delay = retrySeconds(row.attempts);
        await client.query(
          `UPDATE outbox_events SET attempts=attempts+1,
           next_attempt_at=clock_timestamp()+$2*interval '1 second' WHERE id=$1`, [row.id, delay]);
        console.warn('Outbox retry', row.id, delay);
        return false;
      }
      await client.query('UPDATE outbox_events SET published_at=clock_timestamp() WHERE id=$1', [row.id]);
      return true;
    });
  }

  private disconnect() {
    void this.connection?.close().catch(() => {});
    this.connection = this.channel = undefined;
  }

  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.disconnect();
  }
}
