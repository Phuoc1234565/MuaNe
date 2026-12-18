import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { productInput, shopApplication, vnd } from './commerce';

test('shop cannot accept server fields', () => {
  for (const key of ['ownerId', 'owner_id', 'status', 'role', 'isMall']) {
    assert.equal(shopApplication.safeParse({ name: 'Shop', slug: 'shop', [key]: 'admin' }).success, false);
  }
});

test('money is exact and positive, variants and images must be unique', () => {
  for (const value of [42, '1.5', '0', '-1', '00', '9223372036854775808', '1e5']) {
    assert.equal(vnd.safeParse(value).success, false);
  }
  const variant = { name: 'M', sku: 'a1', price: '9007199254740993' };
  const item = { categoryId: randomUUID(), description: '', name: 'Áo', slug: 'ao', variants: [variant] };
  assert.equal(productInput.parse(item).variants[0].price, variant.price);
  for (const invalid of [
    { variants: [{ ...variant, salePrice: '9007199254740994' }] },
    { variants: [variant, { ...variant, sku: 'A1' }] },
    { images: [{ fileIndex: 0 }, { fileIndex: 0 }] }, { shopId: randomUUID() }
  ]) assert.equal(productInput.safeParse({ ...item, ...invalid }).success, false);
});
