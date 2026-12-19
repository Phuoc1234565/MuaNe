import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { ServiceDatabase } from '@muane/nest-common';
import { MediaController } from './controller';
import type { Media } from './media';
import { PublicCatalog } from './public';

const requestId = randomUUID();
const shop = { id: randomUUID(), name: 'Mộc' };
const item = {
  id: randomUUID(), shopId: shop.id, name: 'Bàn gỗ', slug: 'ban-go', brand: null,
  category: { id: randomUUID(), name: 'Nội thất', slug: 'noi-that' }, createdAt: new Date(),
  description: 'Bàn làm việc', images: [], image: null,
  variants: [
    { id: randomUUID(), name: 'S', attributes: {}, price: '9007199254740993', salePrice: null },
    { id: randomUUID(), name: 'M', attributes: {}, price: '9007199254740994', salePrice: '9007199254740992' }
  ]
};

function database(rows: unknown[]) {
  return { pool: { query: async () => ({ rows }) } } as unknown as ServiceDatabase;
}

test('search cards and product detail use the same exact price and check Shop on each read', async () => {
  const shops = new Map([[shop.id, shop]]);
  const catalog = new PublicCatalog(database([item]), { lookup: async () => shops });
  const input = { ids: [item.id] };
  const [card] = await catalog.verify(input, requestId);
  assert.equal(card.price, '9007199254740992');
  assert.equal('variants' in card || 'description' in card || 'shopId' in card, false);
  assert.deepEqual(await catalog.detail(item.id, requestId), {
    ...card, description: item.description, images: [], variants: item.variants
  });
  shops.clear();
  assert.deepEqual(await catalog.verify(input, requestId), []);
  await assert.rejects(catalog.detail(item.id, requestId), NotFoundException);
});

test('a full page with no approved shops still advances the reindex cursor', async () => {
  const rows = Array.from({ length: 100 }, () => ({ ...item, id: randomUUID() }));
  const catalog = new PublicCatalog(database(rows), { lookup: async () => new Map() });
  assert.deepEqual(await catalog.scan({}, requestId), { items: [], next: rows[99].id });
});

test('an unavailable Shop is not an empty result or a deletion signal', async () => {
  const catalog = new PublicCatalog(database([item]), {
    lookup: async () => { throw new ServiceUnavailableException(); }
  });
  await assert.rejects(catalog.verify({ ids: [item.id] }, requestId), ServiceUnavailableException);
  await assert.rejects(catalog.detail(item.id, requestId), ServiceUnavailableException);
  await assert.rejects(catalog.scan({}, requestId), ServiceUnavailableException);
});

test('anonymous requests for nonpublic media never reach MinIO', async () => {
  const request = { get: () => requestId } as unknown as Parameters<MediaController['read']>[1];
  for (const status of ['draft', 'hidden', 'banned', 'active']) {
    const media = new MediaController(database([{ status, shop_id: shop.id }]), {} as Media,
      { lookup: async () => new Map() });
    await assert.rejects(media.read(randomUUID(), request), NotFoundException);
  }
});
