import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cartLine, merge } from '@muane/contracts';
import { summarize } from './cart';

test('cart contract rejects duplicate variants, impersonation, extra prices and invalid quantities', () => {
  const item = { variantId: randomUUID(), qty: 2 };
  for (const qty of [0, -1, 1.1, '1', 100]) assert.equal(cartLine.safeParse({ ...item, qty }).success, false);
  for (const fields of [{ userId: randomUUID() }, { shopId: randomUUID() }, { price: '1' }]) {
    assert.equal(cartLine.safeParse({ ...item, ...fields }).success, false);
  }
  assert.equal(merge.safeParse({ mergeId: randomUUID(), items: [item, item] }).success, false);
});

test('subtotal retains bigint precision and excludes unavailable lines', () => {
  const variantId = randomUUID();
  const product = { variantId, sku: 'A-C', price: '9223372036854775807', productId: randomUUID(), name: 'A',
    shop: { id: randomUUID(), name: 'B' }, variant: 'C', image: null };
  const line = { variantId, product, qty: 2, available: 5 };
  assert.equal(summarize([{ ...line, status: 'ok' }, { ...line, status: 'short' }]), '18446744073709551614');
});
