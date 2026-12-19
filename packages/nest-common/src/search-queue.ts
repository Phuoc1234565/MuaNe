import type { Channel } from 'amqplib';
import { failedQueue, productExchange, searchQueue } from '@muane/contracts';

// The publisher also declares the binding so early writes survive a cold Search start.
export async function bindSearch(channel: Channel) {
  await channel.assertExchange(productExchange, 'topic', { durable: true });
  await channel.assertQueue(failedQueue, { durable: true });
  await channel.assertQueue(searchQueue, {
    durable: true, deadLetterExchange: '', deadLetterRoutingKey: failedQueue,
    arguments: { 'x-single-active-consumer': true }
  });
  await channel.bindQueue(searchQueue, productExchange, 'product.*');
}
