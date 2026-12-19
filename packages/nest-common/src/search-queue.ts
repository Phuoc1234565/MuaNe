import type { Channel } from 'amqplib';
import { inventoryQueue, failedQueue, productExchange, searchQueue } from '@muane/contracts';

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

export async function bindInventory(channel: Channel) {
  await channel.assertExchange(productExchange, 'topic', { durable: true });
  await channel.assertQueue(inventoryQueue + '.failed', { durable: true });
  await channel.assertQueue(inventoryQueue, {
    durable: true, deadLetterExchange: '', deadLetterRoutingKey: inventoryQueue + '.failed',
    arguments: { 'x-single-active-consumer': true }
  });
  await channel.bindQueue(inventoryQueue, productExchange, 'product.*');
}
