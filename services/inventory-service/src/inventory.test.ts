import test from 'node:test';
import assert from 'node:assert/strict';
import { restock, reserve } from '@muane/contracts';
import { randomUUID } from 'node:crypto';
import { ttlSeconds } from './inventory';
import { ConflictException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { ServiceDatabase } from '@muane/nest-common';
import { Groups } from './groups';

test('group commands require matching reserve receipts before changing any stock', async () => {
  const line = { orderId: randomUUID(), variantId: randomUUID(), shopId: randomUUID(), quantity: 2 };
  const batch = { checkoutId: randomUUID(), expiresAt: new Date().toISOString(), lines: [line] };
  const event = { ...batch, eventId: randomUUID(), type: 'order.stock_commit_requested' };
  const receipt = { aggregate_id: line.orderId, variant_id: line.variantId, shop_id: line.shopId,
    correlation_id: batch.checkoutId, quantity: 2, type: 'inventory.reserved', committed: true };
  let rows: typeof receipt[] = [];
  const client = { query: async (sql: string) => {
    assert.match(sql, /^SELECT /);
    return { rows, rowCount: rows.length };
  } } as unknown as PoolClient;
  const groups = new Groups({ transaction: (fn: (c: PoolClient) => Promise<unknown>) => fn(client) } as ServiceDatabase);
  await assert.rejects(groups.command(client,event), ConflictException);
  rows = [receipt];
  await groups.command(client,event);
  for (const invalid of [
    { ...batch, checkoutId: randomUUID() },
    { ...batch, lines: [{ ...line, quantity: 1 }] },
    { ...batch, lines: [{ ...line, shopId: randomUUID() }] },
    { ...batch, lines: [{ ...line, variantId: randomUUID() }] }
  ]) {
    await assert.rejects(groups.command(client,{ ...event, ...invalid }), ConflictException);
    await assert.rejects(groups.inspect(invalid,'release'), ConflictException);
    await assert.rejects(groups.inspect(invalid,'return'), ConflictException);
  }
});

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
