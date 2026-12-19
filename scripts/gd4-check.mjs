import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';
import { ServiceDatabase } from '../packages/nest-common/dist/index.js';
import { inventoryEvent, inventoryExchange, productExchange } from '../packages/contracts/dist/index.js';
import { Inventory } from '../services/inventory-service/dist/inventory.js';
import { start } from './start.mjs';

if (process.env.NODE_ENV === 'production') throw new Error('Development only');
process.env.WITHOUT_SEARCH = '1';
const db = new ServiceDatabase('inventory');
const catalog = new ServiceDatabase('catalog');
const amqp = createRequire(new URL('../services/inventory-service/package.json', import.meta.url))('amqplib');
const Redis = createRequire(new URL('../services/cart-service/package.json', import.meta.url))('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: Number(process.env.REDIS_PORT), password: process.env.REDIS_PASSWORD });
const base = 'http://127.0.0.1:' + process.env.GATEWAY_PORT;
const inventory = 'http://127.0.0.1:' + process.env.INVENTORY_PORT;
const stop = start(() => {});
const id = randomUUID();
let broker, seller, product, input;
async function eventually(check) {
  for (let i = 0; i < 240; i++) {
    if (await check()) return;
    await wait(300);
  }
  throw new Error('Timed out: ' + check.toString());
}
async function request(status, path, token, body, method = body ? 'POST' : 'GET', host = base, secret = false) {
  const response = await fetch(host + path, {
    method, body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
    headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }),
      ...(secret && { 'x-internal-key': process.env.INTERNAL_KEY, 'x-request-id': randomUUID() }) }
  });
  assert.ok([status].flat().includes(response.status), path + ' HTTP ' + response.status);
  return response.json();
}
const command = (action, body, status = 201) =>
  request(status, '/internal/' + action, null, body, 'POST', inventory, true);
const login = async credentials => (await request(200, '/auth/login', null, credentials)).accessToken;
async function fixtureSeller() {
  const credentials = { email: 'seller-' + id + '@example.com', password: randomUUID() };
  await request(201, '/auth/register', null, { ...credentials, fullName: 'Chủ kho thử nghiệm' });
  const owner = await login(credentials);
  const shop = await request(201, '/shops', owner, { name: 'Kho thử nghiệm', slug: 'kho-' + id });
  const admin = await login({ email: 'admin@demo.muane.test', password: process.env.DEMO_ADMIN_PASSWORD });
  await request(200, '/admin/shops/' + shop.id + '/approve', admin, {});
  return login(credentials);
}
const one = async (sql, ...args) => (await db.pool.query(sql, args)).rows[0];

try {
  await eventually(() => fetch(base + '/ready').then(r => r.ok).catch(() => false));
  const credentials = { email: id + '@example.com', password: randomUUID() };
  const buyer = await request(201, '/auth/register', null, { ...credentials, fullName: 'Kiểm thử kho' });
  const token = await login(credentials);
  seller = await fixtureSeller();
  const other = await login({ email: 'seller2@demo.muane.test', password: process.env.DEMO_SELLER_PASSWORD });
  const missing = randomUUID();
  assert.deepEqual(await command('availability', { ids: [missing] }), [{ variantId: missing, available: 0 }]);
  broker = await amqp.connect({ hostname: '127.0.0.1', port: Number(process.env.RABBITMQ_PORT),
    username: 'muane', password: process.env.RABBITMQ_PASSWORD });
  const channel = await broker.createConfirmChannel();
  await channel.assertExchange(inventoryExchange, 'topic', { durable: true });
  const { queue } = await channel.assertQueue('', { exclusive: true });
  await channel.bindQueue(queue, inventoryExchange, 'inventory.*');
  const delivered = [];
  await channel.consume(queue, msg => {
    if (msg) delivered.push({ data: JSON.parse(msg.content.toString()), key: msg.fields.routingKey,
      eventId: msg.properties.messageId });
  }, { noAck: true });

  input = { categoryId: (await request(200, '/categories', seller))[0].id,
    name: 'Kiểm thử GĐ4', slug: 'gd4-' + id, description: '', status: 'active',
    variants: [{ name: 'Một', sku: 'ONE-' + id, price: '9007199254740993' }] };
  product = await request(201, '/products', seller, input);
  const variantId = product.variants[0].id;
  const state = () => one('SELECT on_hand, reserved FROM stocks WHERE variant_id=$1', variantId);
  const check = async (on_hand, reserved) => assert.deepEqual(await state(), { on_hand, reserved });
  await eventually(state);
  await check(0, 0);
  const op = { variantId, operationId: randomUUID(), quantity: 1 };
  const restock = '/inventory/restock';
  await request(403, restock, token, op);
  await request(403, restock, other, op);
  await request(400, restock, seller, { ...op, quantity: 0 });
  await request(400, restock, seller, { ...op, shopId: product.shopId });
  await request(401, '/cart');
  await request(400, '/cart/items', token, { variantId, qty: 1, userId: randomUUID() });
  for (const action of ['reserve', 'commit', 'release']) {
    await request(404, '/internal/' + action, token, op);
    await request(403, '/internal/' + action, token, op, 'POST', inventory);
  }
  await check(0, 0);
  const [first, replay] = await Promise.all([1, 2].map(() => request(201, restock, seller, op)));
  assert.deepEqual(first, replay);
  await request(409, restock, seller, { ...op, quantity: 2 });
  await check(1, 0);
  const before = (await request(200, '/cart/quote', null, { items: [{ variantId, qty: 1 }] }));
  assert.equal(before.subtotal, '9007199254740993');
  const ref = () => ({ orderId: randomUUID(), variantId });
  const reserve = (key, status) => command('reserve', { ...key, quantity: 1 }, status);
  const contenders = Array.from({ length: 20 }, ref);
  const results = await Promise.all(contenders.map(key => reserve(key, [201, 409])));
  results.forEach(result => inventoryEvent.parse(result));
  assert.equal(results.filter(r => r.type === 'inventory.reserved').length, 1);
  assert.equal(results.filter(r => r.type === 'inventory.reserve_failed' && r.reason === 'insufficient_stock').length, 19);
  const winner = contenders[results.findIndex(r => r.type === 'inventory.reserved')];
  const loser = contenders.find(c => c !== winner);
  await check(1, 1);
  assert.equal((await one('SELECT count(*)::int AS n FROM reservations WHERE variant_id=$1', variantId)).n, 1);
  assert.deepEqual(await reserve(winner), results[contenders.indexOf(winner)]);
  assert.deepEqual(await reserve(loser, 409), results[contenders.indexOf(loser)]);
  await command('reserve', { ...winner, quantity: 2 }, 409);
  console.log('PASS 20 orders: 1 reserved, 19 insufficient_stock, 1 on_hand, 1 reserved before commit');

  const snapshot = async () => (await catalog.pool.query(
    'SELECT payload FROM outbox_events WHERE aggregate_id=$1 ORDER BY created_at DESC LIMIT 1', [product.id])).rows[0].payload;
  const created = await snapshot();
  input.variants = [...product.variants, { name: 'Hai', sku: 'TWO-' + id, price: '45000' }];
  product = await request(200, '/products/' + product.id, seller, input, 'PUT');
  input.variants = product.variants;
  const secondId = product.variants[1].id;
  await eventually(() => one('SELECT 1 FROM stocks WHERE variant_id=$1 AND on_hand=0', secondId));
  // Replay the original message, then use a fresh envelope as a FIFO barrier.
  const barrier = { ...created, eventId: randomUUID() };
  for (const payload of [created, barrier]) channel.publish(productExchange, payload.type, Buffer.from(JSON.stringify(payload)),
    { messageId: payload.eventId });
  await channel.waitForConfirms();
  await eventually(() => one('SELECT 1 FROM processed_events WHERE event_id=$1', barrier.eventId));
  await check(1, 1);
  assert.equal((await one('SELECT listed FROM stocks WHERE variant_id=$1', secondId)).listed, true);
  console.log('PASS seller isolation, Catalog created/updated and replay while stock held');

  const [paid, again] = await Promise.all([1, 2].map(() => command('commit', winner)));
  assert.deepEqual(paid, again);
  assert.equal(paid.type, 'inventory.committed');
  await command('release', winner, 409);
  await check(0, 0);
  await request(201, restock, seller, { ...op, operationId: randomUUID() });
  assert.deepEqual(await reserve(loser, 409), results[contenders.indexOf(loser)]);
  const freed = ref();
  await reserve(freed);
  assert.deepEqual(await command('release', freed), await command('release', freed));
  assert.equal((await command('commit', freed, 409)).reason, 'released');
  await check(1, 0);
  const due = async key => db.pool.query(
    "UPDATE reservations SET expires_at=clock_timestamp()-interval '1 second' WHERE order_id=$1", [key.orderId]);
  // A locked active row is invisible to SKIP LOCKED. Queue the commit before releasing it.
  const late = ref();
  await reserve(late);
  const client = await db.pool.connect();
  let pending;
  try {
    await client.query('BEGIN');
    await client.query("UPDATE reservations SET expires_at=clock_timestamp()-interval '1 second' WHERE order_id=$1",
      [late.orderId]);
    pending = command('commit', late, 409);
    await eventually(() => one(`SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
      AND wait_event_type='Lock' AND query LIKE 'SELECT id, order_id%FOR UPDATE'`));
    await client.query('COMMIT');
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
  assert.equal((await pending).reason, 'expired');
  await check(1, 0);
  console.log('PASS late commit refused before worker sweep');
  const expired = ref();
  await reserve(expired);
  await due(expired);
  await eventually(async () => (await state()).reserved === 0);
  const race = ref();
  await reserve(race);
  await due(race);
  const worker = new Inventory(db);
  const [rejected] = await Promise.all([command('commit', race, 409), worker.expireOne(), worker.expireOne(),
    command('release', race, 409)]);
  assert.equal(rejected.reason, 'expired');
  assert.deepEqual(await command('commit', race, 409), rejected);
  await check(1, 0);
  const totals = await one(`SELECT count(*)::int AS n, sum(delta)::int AS net,
    count(*) FILTER (WHERE reason='order_paid')::int AS paid FROM stock_movements WHERE variant_id=$1`, variantId);
  assert.deepEqual(totals, { n: 3, net: 1, paid: 1 });
  const final = (await db.pool.query('SELECT status FROM reservations WHERE variant_id=$1', [variantId])).rows;
  assert.deepEqual(final.map(r => r.status).sort(), ['committed', 'expired', 'expired', 'expired', 'released']);
  const events = async () => (await db.pool.query('SELECT * FROM outbox_events WHERE variant_id=$1', [variantId])).rows;
  await eventually(async () => (await events()).every(e => e.published_at));
  const rows = await events();
  assert.equal(rows.length, 28);
  await eventually(() => rows.every(e => delivered.some(d => d.eventId === e.id)));
  for (const row of rows) {
    const seen = delivered.filter(d => d.eventId === row.id);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].key, row.type);
    assert.deepEqual(inventoryEvent.parse(seen[0].data), row.payload);
  }
  console.log('PASS duplicate reserve/commit/release, worker + race, 3 ledger entries, 28 confirmed events (4 types)');

  const line = { variantId, qty: 1 };
  const merge = { mergeId: randomUUID(), items: [{ variantId, qty: 2 }, { variantId: secondId, qty: 1 }] };
  await Promise.all([
    ...Array.from({ length: 20 }, () => request(201, '/cart/items', token, line)),
    ...Array.from({ length: 5 }, () => request(200, '/cart/merge', token, merge))
  ]);
  const key = 'cart:{' + buyer.id + '}';
  assert.deepEqual(await redis.hgetall(key), { [variantId]: '22', [secondId]: '1' });
  assert.ok(await redis.ttl(key) > 2591900);
  await request(409, '/cart/merge', token, { ...merge, items: [line] });
  const view = await request(200, '/cart', token);
  assert.deepEqual(view.items.map(i => i.status).sort(), ['out', 'short']);
  const capped = await request(200, '/cart/merge', token, { mergeId: randomUUID(), items: [{ variantId, qty: 99 }] });
  assert.deepEqual(capped.limited, [variantId]);
  assert.equal(await redis.hget(key, variantId), '99');
  await request(200, '/cart/items', token, line, 'PUT');
  await check(1, 0);
  const hidden = await request(200, '/products/' + product.id, seller, { ...input, status: 'hidden' }, 'PUT');
  assert.equal(hidden.status, 'hidden');
  await eventually(async () => !(await one('SELECT listed FROM stocks WHERE variant_id=$1', variantId)).listed);
  await check(1, 0);
  assert.ok((await request(200, '/cart', token)).items.every(i => i.status === 'hidden'));
  for (const v of [variantId, secondId]) await request(200, '/cart/items/' + v, token, undefined, 'DELETE');
  assert.equal(await redis.exists(key), 0);
  product = undefined; // Already hidden, keep the ledger for inspection.
  console.log('PASS Redis: 20 adds + 5 identical merges = 22 + 1, TTL, cap, hidden and delete. Search disabled.');
} finally {
  if (product) await request(200, '/products/' + product.id, seller,
    { ...input, variants: product.variants, status: 'hidden' }, 'PUT').catch(() => {});
  redis.disconnect();
  await broker?.close();
  await stop();
  await Promise.all([db.onModuleDestroy(), catalog.onModuleDestroy()]);
}
