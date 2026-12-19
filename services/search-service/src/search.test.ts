import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import type { ConsumeMessage } from 'amqplib';
import { type ProductCard, searchQuery } from '@muane/contracts';
import { Catalog } from './catalog';
import { deliver } from './consumer';
import { documentOf, fold, priceParts, verifiedPage } from './documents';
import { Indexer } from './indexer';
import { Meili } from './meili';
import { Search } from './search';

const card: ProductCard = {
  id: randomUUID(), name: 'Đèn bàn', category: { id: randomUUID(), name: 'Nhà cửa', slug: 'nha-cua' },
  slug: 'den-ban', brand: null, shop: { id: randomUUID(), name: 'Mộc' },
  price: '129000', createdAt: '2026-01-01T12:00:00Z', image: null
};

test('index contains normalized searchable fields only, exact price even near bigint limit', () => {
  assert.equal(fold('Đà Nẵng'), 'da nang');
  assert.deepEqual(documentOf(card), {
    id: card.id, name: 'den ban', brand: '', categoryName: 'nha cua', shopName: 'moc',
    priceHigh: 0, priceLow: 129000, categoryId: card.category.id, createdAt: Date.parse(card.createdAt)
  });
  assert.deepEqual(priceParts('9223372036854775807'), { priceHigh: 9223372036854, priceLow: 775807 });
  const result = verifiedPage([card, { ...card, id: randomUUID(), price: '1' }],
    searchQuery.parse({ minPrice: '2', sort: 'price_asc' }));
  assert.equal(result.total, 1);
  assert.deepEqual(result.items, [card]);
});

test('filter unavailable hits and duplicates before counting and paging, reject verification outages', async () => {
  const search = new Search({ initialized: true } as Indexer, {
    async *candidates() { yield ['hidden', card.id]; yield [card.id]; }
  } as unknown as Meili, { cards: async () => [card] } as unknown as Catalog);
  assert.deepEqual(await search.find(searchQuery.parse({ limit: '1' }), 'request'),
    { page: 1, limit: 1, items: [card], total: 1 });
  const broken = new Search({ initialized: true } as Indexer, {
    async *candidates() { yield [card.id]; }
  } as unknown as Meili, { cards: async () => { throw Error(); } } as unknown as Catalog);
  await assert.rejects(broken.find(searchQuery.parse({}), 'request'), ServiceUnavailableException);
});

test('reconcile sweeps stale IDs only after the complete scan and replays always read Catalog', async () => {
  const docs = new Map([[card.id, documentOf(card)]]);
  let fail = true;
  const catalog = {
    async *scan() { yield []; if (fail) throw Error(); },
    async cards() { return fail ? [card] : []; }
  };
  const index = new Indexer(catalog as unknown as Catalog, {
    async configure() {}, async documents() { return new Map(docs); },
    async remove(ids: string[]) { ids.forEach(id => docs.delete(id)); },
    async upsert(rows: ReturnType<typeof documentOf>[]) { rows.forEach(row => docs.set(row.id, row)); }
  } as unknown as Meili);
  await assert.rejects(index.reconcile('test'));
  assert.equal(docs.size, 1);
  fail = false;
  assert.equal((await index.reconcile('test')).removed, 1);
  fail = true;
  await index.sync(card.id, '1');
  await index.sync(card.id, '1');
  assert.equal(docs.size, 1);
  fail = false;
  await index.sync(card.id, 'old');
  assert.equal(docs.size, 0);
});

test('manual ACK follows successful indexing only, poison messages go to DLQ', async () => {
  const message = {
    fields: { routingKey: 'product.updated' },
    content: Buffer.from(JSON.stringify({ eventId: randomUUID(), productId: card.id, type: 'product.updated' }))
  } as ConsumeMessage;
  const calls: (string | number)[] = [];
  const channel = {
    ack() { calls.push('ack'); },
    nack(_msg: ConsumeMessage, all?: boolean, requeue?: boolean) {
      assert.equal(all, false);
      assert.equal(requeue, false);
      calls.push('nack');
    }
  };
  const pause = async (ms: number) => { calls.push(ms); };
  const failing = { async sync() { calls.push('attempt'); throw Error('failed task'); } };
  await deliver(channel, message, failing, pause);
  assert.deepEqual(calls, ['attempt', 1000, 'attempt', 2000, 'attempt', 4000, 'attempt', 'nack']);
  calls.length = 0;
  await deliver(channel, message, { async sync() { await Promise.resolve(); calls.push('success'); } }, pause);
  assert.deepEqual(calls, ['success', 'ack']);
});

test('enqueued and processing are not terminal task states, failed task rejects', async t => {
  process.env.MEILI_PORT = '7700';
  process.env.MEILI_MASTER_KEY = 'test-only';
  const statuses = ['enqueued', 'processing', 'failed'];
  t.mock.method(globalThis, 'fetch', async (url: string) => Response.json(url.endsWith('/tasks/42')
    ? { status: statuses.shift() } : { taskUid: 42 }));
  await assert.rejects(new Meili().remove([card.id]), /Task 42 failed/);
  assert.equal(statuses.length, 0);
});
