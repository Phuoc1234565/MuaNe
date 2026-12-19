import assert from 'node:assert/strict';
import test from 'node:test';
import { searchQuery, suggestQuery, representativePrice } from './search';

test('buyer query only accepts bounded, unambiguous parameters', () => {
  assert.deepEqual(searchQuery.parse({ q: '   đèn  ' }), { q: 'đèn', sort: 'relevance', page: 1, limit: 20 });
  for (const input of [
    { page: '0' }, { limit: '51' }, { page: '2e2' }, { categoryId: 'x OR true' }, { sort: 'trending' },
    { minPrice: '0.1' }, { maxPrice: '9223372036854775808' }, { rating: '5' }, { q: ['x', 'y'] },
    { q: 'a'.repeat(151) }, { minPrice: '9007199254740993', maxPrice: '9007199254740992' }
  ]) assert.equal(searchQuery.safeParse(input).success, false);
  assert.equal(searchQuery.parse({ minPrice: '0', limit: '50' }).limit, 50);
  assert.equal(suggestQuery.safeParse({ q: ' ' }).success, false);
});

test('representative VND is exact even beyond Number.MAX_SAFE_INTEGER', () => {
  assert.equal(representativePrice([
    { price: '9007199254740993', salePrice: null },
    { price: '9223372036854775807', salePrice: '9007199254740992' }
  ]), '9007199254740992');
});
