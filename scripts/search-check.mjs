import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { failedQueue, productExchange, searchQueue } from '../packages/contracts/dist/index.js';

// Keep socket timers and AMQP heartbeats running during slow Docker Desktop operations.
const run = promisify(execFile);
async function meiliContainer(stop) {
  console.log(stop ? 'Stopping Meilisearch' : 'Restoring Meilisearch');
  await run('docker', ['compose', '--env-file', '.env', '-f', 'infra/docker/docker-compose.yml',
    ...(stop ? ['stop', 'meilisearch'] : ['up', '-d', '--wait', '--wait-timeout', '360', 'meilisearch'])]);
}

const origin = port => 'http://127.0.0.1:' + process.env[port];
async function meili(path) {
  const result = await fetch(origin('MEILI_PORT') + path, {
    headers: { authorization: 'Bearer ' + process.env.MEILI_MASTER_KEY }
  });
  if (result.status === 404) return null;
  assert.equal(result.status, 200);
  return result.json();
}

export async function checkSearch({ base, a, b, item, edit, call, suffix, broker, events, eventually, shopDb }) {
  const key = suffix.replaceAll('-', '').slice(0, 14);
  const q = 'den ' + key;
  const path = '/products/' + item.id;
  const detail = '/public' + path;
  const search = async (fields = {}) =>
    (await call(200, '/search?' + new URLSearchParams({ q, ...fields }))).data;
  const suggestions = async () => (await call(200, '/search/suggest?' + new URLSearchParams({ q }))).data.items;
  const doc = id => meili('/indexes/products/documents/' + id);
  const channel = await broker.createConfirmChannel();
  const checkMedia = async (token, status) => {
    const response = await fetch(base + item.images[0].url, {
      headers: token ? { authorization: 'Bearer ' + token } : {}
    });
    assert.equal(response.status, status);
    await response.body?.cancel();
  };
  const verifyAbsent = async () => {
    await call(404, detail);
    assert.deepEqual(await suggestions(), []);
    assert.deepEqual(await search(), { items: [], total: 0, page: 1, limit: 20 });
    await checkMedia(null, 404);
  };
  const reindex = async () => {
    const { stdout } = await run(process.execPath, ['--env-file=.env', 'scripts/reindex.mjs']);
    console.log(stdout.trim());
  };
  const created = events.find(e => e.key === 'product.created' && e.event.productId === item.id).event;
  async function replay() {
    const latest = async () => (await meili('/tasks?indexUids=products&limit=1')).results[0].uid;
    const before = await latest();
    for (let i = 0; i < 2; i++) channel.publish(productExchange, created.type, Buffer.from(JSON.stringify(created)),
      { persistent: true, messageId: created.eventId });
    await channel.waitForConfirms();
    await eventually(async () => (await latest()) >= before + 2 && !(await channel.checkQueue(searchQueue)).messageCount);
  }

  for (const url of ['/search?limit=51', '/search?minPrice=90&maxPrice=1', '/search?sort=x',
    '/search?categoryId=abc', '/search?q=x&q=y', '/search/suggest?q=']) await call(400, url);
  await call(404, '/internal/reindex', null, {});
  for (const [port, route] of [['SEARCH_PORT', '/search'], ['CATALOG_PORT', '/internal/public-products']]) {
    assert.equal((await fetch(origin(port) + route)).status, 403);
  }
  assert.equal((await fetch(origin('MEILI_PORT') + '/indexes')).status, 401);
  await eventually(async () => (await search()).items[0]?.id === item.id);
  const product = (await call(200, detail)).data;
  assert.equal(product.price, '79000');
  assert.equal(product.shop.id, b.id);
  assert.equal(product.images[0].url, item.images[0].url);
  assert.ok(!JSON.stringify(product).includes('sku'));
  assert.equal((await search({ q: 'Đèn ' + key })).total, 1);
  assert.equal((await suggestions())[0].id, item.id);
  assert.equal((await search({ categoryId: randomUUID() })).total, 0);
  const alternate = { ...edit, variants: [...edit.variants].reverse() };
  await call(200, path, b.access, { ...alternate, status: 'draft' }, 'PUT');
  await call(404, detail);
  await eventually(async () => !(await doc(item.id)));
  assert.equal((await search()).total, 0);
  await call(200, path, b.access, edit, 'PUT');
  await eventually(async () => !!(await doc(item.id)));
  const other = {
    ...edit, name: 'Đèn ' + key + ' treo', images: [], slug: 'light-' + suffix,
    variants: [{ name: 'Đơn', price: '90000', sku: 'single-' + suffix }]
  };
  const second = (await call(201, '/products', a.access, other)).data;
  await eventually(async () => (await search()).total === 2);
  assert.equal((await search({ sort: 'price_asc', limit: '1', page: '2' })).items[0].id, second.id);
  assert.equal((await search({ sort: 'newest' })).items[0].id, second.id);
  const changed = { ...edit, variants: edit.variants.map(v => ({ ...v, salePrice: null })) };
  await call(200, path, b.access, changed, 'PUT');
  await eventually(async () => (await doc(item.id))?.priceLow === 120000);
  assert.deepEqual((await search({ sort: 'price_desc' })).items.map(p => p.id), [item.id, second.id]);
  assert.deepEqual((await search({ sort: 'price_asc' })).items.map(p => p.id), [second.id, item.id]);
  assert.equal((await search({ maxPrice: '89999' })).total, 0);
  assert.equal((await search({ minPrice: '120000', maxPrice: '120000', categoryId: item.categoryId })).total, 1);
  await replay();
  assert.equal((await doc(item.id)).priceLow, 120000);
  assert.equal((await search()).total, 2);
  console.log('PASS real search, accents, two shops, exact VND, category, sort, paging and replay');

  await call(200, '/products/' + second.id, a.access, { ...other, status: 'hidden' }, 'PUT');
  await eventually(async () => !(await doc(second.id)));
  await shopDb.pool.query("UPDATE shops SET status='suspended' WHERE id=$1", [b.id]);
  try {
    await verifyAbsent();
    await reindex();
    assert.equal(await doc(item.id), null);
  } finally {
    await shopDb.pool.query("UPDATE shops SET status='approved' WHERE id=$1", [b.id]);
  }
  await reindex();
  assert.equal((await search()).total, 1);
  console.log('PASS live shop guard before index sync, reindex removes and restores eligibility');

  if (process.argv.includes('--meili-outage')) {
    const before = (await channel.checkQueue(failedQueue)).messageCount;
    try {
      await meiliContainer(true);
      await call(503, '/search');
      await call(503, '/search/suggest?q=den');
      await call(200, detail);
      changed.variants[1].price = '133000';
      await call(200, path, b.access, changed, 'PUT');
      assert.equal((await call(200, detail)).data.price, '133000');
      await eventually(async () => (await channel.checkQueue(failedQueue)).messageCount > before);
    } finally { await meiliContainer(false); }
    await reindex();
    assert.equal((await doc(item.id)).priceLow, 133000);
    assert.equal((await search({ minPrice: '133000' })).total, 1);
    console.log('PASS Meili down, 503 vs direct detail, bounded retries, DLQ and recovery');
  }

  await call(200, path, b.access, { ...changed, status: 'hidden' }, 'PUT');
  await verifyAbsent();
  await checkMedia(b.access, 200);
  await checkMedia(a.access, 404);
  await eventually(async () => !(await doc(item.id)));
  await replay();
  await verifyAbsent();
  assert.equal(await doc(item.id), null);
  await channel.close();
  console.log('PASS hidden detail, media access, search, suggestions and stale create after hide');
  console.log('HIDDEN_ID=' + item.id);
}
