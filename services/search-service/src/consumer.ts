import { setTimeout as wait } from 'node:timers/promises';
import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { connect, type Channel, type ChannelModel, type ConsumeMessage } from 'amqplib';
import { bindSearch, required } from '@muane/nest-common';
import { productNotice, searchQueue } from '@muane/contracts';
import { Indexer } from './indexer';

export async function deliver(channel: Pick<Channel, 'ack' | 'nack'>, message: ConsumeMessage,
  index: Pick<Indexer, 'sync'>, sleep: (ms: number) => Promise<void> = wait) {
  const notice = productNotice.safeParse(parse(message.content));
  if (!notice.success || notice.data.type !== message.fields.routingKey) {
    console.warn('Invalid Search event, dead-lettering');
    channel.nack(message, false, false);
    return;
  }
  const { eventId, productId } = notice.data;
  for (let attempt = 0; ; attempt++) {
    try {
      await index.sync(productId, eventId);
      break;
    } catch (error) {
      console.warn('Index failed', eventId, 'attempt', attempt + 1, (error as Error).message);
      if (attempt === 3) {
        channel.nack(message, false, false);
        return;
      }
      await sleep(1000 * 2 ** attempt);
    }
  }
  channel.ack(message);
}

function parse(buffer: Buffer) {
  try { return JSON.parse(buffer.toString()); } catch { return null; }
}

@Injectable()
export class Consumer implements OnModuleInit, OnModuleDestroy {
  private connection?: ChannelModel;
  private stopped = false;
  ready = false;

  constructor(private readonly index: Indexer) {}

  onModuleInit() { void this.listen(); }

  private async listen() {
    while (!this.stopped) {
      let connection: ChannelModel | undefined;
      try {
        connection = await connect({
          hostname: '127.0.0.1', port: Number(required('RABBITMQ_PORT')), heartbeat: 5,
          username: 'muane', password: required('RABBITMQ_PASSWORD')
        }, { timeout: 3000 });
        this.connection = connection;
        connection.on('error', () => {});
        const closed = new Promise<void>(resolve => connection!.once('close', () => resolve()));
        const channel = await connection.createChannel();
        channel.on('error', () => {});
        channel.on('close', () => { void connection?.close().catch(() => {}); });
        await bindSearch(channel);
        await channel.prefetch(1);
        await channel.consume(searchQueue, msg => {
          if (!msg) return void channel.close().catch(() => {});
          void deliver(channel, msg, this.index).catch(() => { void channel.close().catch(() => {}); });
        }, { noAck: false });
        this.ready = true;
        if (!this.stopped) await closed;
      } catch {
        console.warn('Search consumer unavailable');
      } finally {
        this.ready = false;
        await connection?.close().catch(() => {});
      }
      if (!this.stopped) await wait(2000);
    }
  }

  onModuleDestroy() {
    this.stopped = true;
    return this.connection?.close().catch(() => {});
  }
}
