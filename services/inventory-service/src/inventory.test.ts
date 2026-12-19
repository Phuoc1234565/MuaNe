import test from 'node:test';
import assert from 'node:assert/strict';
import { restock, reserve } from '@muane/contracts';
import { randomUUID } from 'node:crypto';
import { ttlSeconds } from './inventory';

test('reservation TTL defaults to 15 minutes, invalid config fails closed', () => {
  assert.equal(ttlSeconds(), 900);
  assert.equal(ttlSeconds('1'), 1);
  for (const v of ['0', '-1', 'x', '1.5']) assert.throws(() => ttlSeconds(v));
});

test('reject non-positive, fractional and inflated quantities and forged shop', () => {
  const variantId = randomUUID();
  for (const quantity of [0, -1, 1.1, '1', 1000001]) {
    assert.equal(restock.safeParse({ variantId, quantity, operationId: randomUUID() }).success, false);
    assert.equal(reserve.safeParse({ variantId, quantity, orderId: randomUUID() }).success, false);
  }
  assert.equal(restock.safeParse({ variantId, quantity: 1, operationId: randomUUID(), shopId: randomUUID() }).success, false);
});
