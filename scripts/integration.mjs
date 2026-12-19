import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';
import { ServiceDatabase } from '../packages/nest-common/dist/index.js';
import { productExchange } from '../packages/contracts/dist/index.js';
import { seedAccounts } from '../services/identity-service/dist/demo.js';
import { start } from './start.mjs';
import { checkSearch } from './search-check.mjs';

if (process.env.NODE_ENV === 'production') throw new Error('Development only');
const fromCatalog = createRequire(new URL('../services/catalog-service/package.json', import.meta.url));
const amqp = fromCatalog('amqplib');
const sharp = fromCatalog('sharp');
const shopDb = new ServiceDatabase('shop');
const db = new ServiceDatabase('catalog');
const base = 'http://127.0.0.1:' + process.env.GATEWAY_PORT;
const suffix = randomUUID();
const stop = start(chunk => {
  for (const line of chunk.toString().split('\n')) {
    if (line.includes('Outbox retry') || /"status":5\d\d/.test(line)) console.log(line.trim());
  }
});
let broker;
let offline = false;
function rabbit(action) {
  const args = ['compose', '--env-file', '.env', '-f', 'infra/docker/docker-compose.yml'];
  const command = action === 'stop' ? ['stop', 'rabbitmq'] : ['up', '-d', '--wait', '--wait-timeout', '360', 'rabbitmq'];
  execFileSync('docker', [...args, ...command], { stdio: 'inherit' });
}
async function eventually(check, timeout = 60000) {
  const end = Date.now() + timeout;
  do {
    const result = await check();
    if (result) return result;
    await wait(500);
  } while (Date.now() < end);
  throw new Error('Timed out: ' + check.toString());
}
const ready = () => fetch(base + '/ready').then(r => r.ok).catch(() => false);
async function call(expected, path, token, body, method, cookie) {
  const multipart = body instanceof FormData;
  const res = await fetch(base + path, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers: { ...(token && { authorization: 'Bearer ' + token }), ...(cookie && { cookie }),
      ...(!multipart && { 'content-type': 'application/json' }) },
    body: multipart ? body : JSON.stringify(body), signal: AbortSignal.timeout(45000)
  });
  assert.equal(res.status, expected, path + ' returned ' + res.status + ', expected ' + expected);
  return { data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
async function observe() {
  const conn = await amqp.connect({ hostname: '127.0.0.1', port: Number(process.env.RABBITMQ_PORT),
    username: 'muane', password: process.env.RABBITMQ_PASSWORD });
  conn.on('error', () => {});
  broker = conn;
  const channel = await conn.createChannel();
  channel.on('error', () => {});
  await channel.assertExchange(productExchange, 'topic', { durable: true });
  const { queue } = await channel.assertQueue('', { exclusive: true });
  await channel.bindQueue(queue, productExchange, 'product.*');
  const received = [];
  await channel.consume(queue, msg => {
    if (msg) received.push({ id: msg.properties.messageId, key: msg.fields.routingKey,
      event: JSON.parse(msg.content.toString()) });
  }, { noAck: true });
  return received;
}
const png = await sharp({ create: { width: 16, height: 12, channels: 3, background: '#ffa000' } }).png().toBuffer();
function form(data, bytes = png) {
  const body = new FormData();
  body.set('data', JSON.stringify({ ...data, images: [{ fileIndex: 0 }] }));
  body.append('files', new Blob([bytes], { type: 'image/png' }), 'demo.png');
  return body;
}
async function snapshot(shopId) {
  return (await db.pool.query(`
    SELECT to_jsonb(p) AS product,
      (SELECT json_agg(v ORDER BY v.id) FROM product_variants v WHERE v.product_id=p.id) AS variants,
      (SELECT json_agg(i ORDER BY i.id) FROM product_images i WHERE i.product_id=p.id) AS images,
      (SELECT count(*) FROM outbox_events o WHERE o.aggregate_id=p.id) AS events
    FROM products p WHERE shop_id=$1 ORDER BY p.id`, [shopId])).rows;
}

try {
  await eventually(ready);
  await seedAccounts([]);
  const admin = (await call(200, '/auth/login', null, {
    email: 'admin@demo.muane.test', password: process.env.DEMO_ADMIN_PASSWORD
  })).data.accessToken;
  const events = await observe();
  await call(401, '/products');
  await call(401, '/shops', null, {});
  await call(401, '/products', null, form({}));
  const categoryId = (await db.pool.query(
    'SELECT id FROM categories ORDER BY position LIMIT 1')).rows[0]?.id ??
    (await db.pool.query("INSERT INTO categories(name,slug) VALUES ('Công nghệ','cong-nghe') RETURNING id")).rows[0].id;
  const input = {
    categoryId, name: 'Đèn ' + suffix.replaceAll('-', '').slice(0, 14), description: 'MinIO', slug: 'demo-' + suffix,
    variants: [{ name: 'Đỏ', sku: 'red-' + suffix, price: '9007199254740993', salePrice: '79000' },
      { name: 'Xanh', sku: 'blue-' + suffix, price: '85000' }], status: 'active'
  };
  async function seller(index) {
    const credentials = { email: index + suffix + '@example.com', password: randomUUID() };
    const buyer = (await call(201, '/auth/register', null, { ...credentials, fullName: 'Thử nghiệm' })).data;
    const login = await call(200, '/auth/login', null, credentials);
    const token = login.data.accessToken;
    const body = { name: 'Shop ' + index, slug: 'qa-' + index + '-' + suffix };
    await call(400, '/shops', token, { ...body, ownerId: randomUUID(), status: 'approved' });
    if (index === 2) await call(409, '/shops', token, { ...body, slug: 'qa-1-' + suffix });
    const created = await Promise.all(Array.from({ length: 4 }, () => call(201, '/shops', token, body)));
    const shop = created[0].data;
    assert.equal(shop.ownerId, buyer.id);
    assert.equal(shop.status, 'pending');
    for (const replay of created.slice(1)) assert.deepEqual(shop, replay.data);
    assert.deepEqual(shop, (await call(201, '/shops', token, body)).data);
    await call(409, '/shops', token, { ...body, slug: 'different-' + suffix });
    assert.equal((await shopDb.pool.query(
      'SELECT count(*)::int AS count FROM shops WHERE owner_id=$1', [buyer.id])).rows[0].count, 1);
    const approval = '/admin/shops/' + shop.id + '/approve';
    await call(403, approval, token, {});
    await call(403, '/products', token, input);
    assert.deepEqual((await call(200, '/shops/me', token)).data.shop, shop);
    assert.deepEqual(await snapshot(shop.id), []);
    const approved = (await call(200, approval, admin, {})).data;
    assert.equal(approved.status, 'approved');
    assert.deepEqual((await call(200, approval, admin, {})).data, approved);
    await call(403, '/products', token, input);
    const refreshed = await call(200, '/auth/refresh', null, {}, 'POST', login.cookie);
    const access = refreshed.data.accessToken;
    assert.equal((await call(200, '/me', access)).data.role, 'seller');
    return { access, id: shop.id };
  }
  const a = await seller(1);
  const b = await seller(2);
  console.log('PASS auth, owner, duplicate requests, pending, admin, refresh');
  const item = (await call(201, '/products', b.access, form(input))).data;
  const path = '/products/' + item.id;
  assert.equal(item.variants[0].price, '9007199254740993');
  const image = await fetch(base + item.images[0].url);
  assert.equal(image.status, 200);
  assert.equal((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).format, 'webp');
  const before = await snapshot(b.id);
  await call(404, path, a.access, input, 'PUT');
  await call(404, path, a.access, form(input), 'PUT');
  assert.deepEqual((await call(200, '/products', a.access)).data.items, []);
  await call(409, '/products', a.access, { ...input, slug: 'other-' + suffix });
  await call(409, '/products', a.access, { ...input, variants: [{ ...input.variants[0], sku: randomUUID() }] });
  await call(400, path, b.access, { ...input, categoryId: randomUUID() }, 'PUT');
  for (const fields of [{ price: '0' }, { price: '1.2' }, { price: 10 }, { price: '10', salePrice: '11' }]) {
    await call(400, path, b.access, { ...input, variants: [{ ...input.variants[0], ...fields }] }, 'PUT');
  }
  await call(400, path, b.access, form(input, Buffer.from('fake')), 'PUT');
  await call(413, path, b.access, form(input, Buffer.alloc(5242881)), 'PUT');
  for (const state of ['pending', 'suspended']) {
    await shopDb.pool.query('UPDATE shops SET status=$2 WHERE id=$1', [b.id, state]);
    try {
      await call(403, path, b.access, form(input), 'PUT');
      await call(403, '/products', b.access, input);
      if (state === 'suspended') await call(403, '/admin/shops/' + b.id + '/approve', admin, {});
    } finally { await shopDb.pool.query("UPDATE shops SET status='approved' WHERE id=$1", [b.id]); }
  }
  assert.deepEqual(await snapshot(b.id), before);
  assert.deepEqual(await snapshot(a.id), []);
  console.log('PASS ownership, suspended, SKU, slug, category, money, bad and oversized files, unchanged DB');
  const edit = { ...input, images: [{ id: item.images[0].id }], variants: item.variants };
  edit.variants[1].price = '120000';
  const updated = (await call(200, path, b.access, edit, 'PUT')).data;
  assert.equal(updated.variants[1].id, item.variants[1].id);
  const page = (await call(200, '/products?page=1&limit=1', b.access)).data;
  assert.deepEqual(page.items[0], updated);
  for (const key of ['product.created', 'product.updated']) {
    const msg = await eventually(() => events.find(e => e.key === key && e.event.productId === item.id));
    assert.equal(msg.event.eventId, msg.id);
    assert.equal(msg.event.shopId, b.id);
    assert.equal(msg.event.product.variants[0].price, '9007199254740993');
    await eventually(async () => (await db.pool.query('SELECT published_at FROM outbox_events WHERE id=$1',
      [msg.id])).rows[0]?.published_at);
    console.log('PASS RabbitMQ', key, msg.id);
  }
  if (process.argv.includes('--outage')) {
    await broker.close();
    broker = undefined;
    offline = true;
    rabbit('stop');
    await call(200, path, b.access, { ...edit, description: 'Đang chờ RabbitMQ' }, 'PUT');
    const waiting = await eventually(async () => (await db.pool.query(
      'SELECT id, attempts FROM outbox_events WHERE aggregate_id=$1 AND published_at IS NULL AND attempts>0',
      [item.id])).rows[0]);
    console.log('PASS pending during outage', waiting);
    rabbit('start');
    offline = false;
    await eventually(ready);
    const published = await eventually(async () => (await db.pool.query(
      'SELECT published_at,payload FROM outbox_events WHERE id=$1', [waiting.id])).rows[0]?.published_at, 95000);
    assert.ok(published);
    // Check the durable queue by copying and requeuing deliveries without acknowledging them.
    await observe();
    const reader = await broker.createChannel();
    let found = false;
    const { messageCount } = await reader.checkQueue('muane.catalog.events');
    for (let i = 0; i < messageCount && !found; i++) {
      const delivery = await reader.get('muane.catalog.events', { noAck: false });
      found = !!delivery && delivery.properties.messageId === waiting.id &&
        JSON.parse(delivery.content.toString()).eventId === waiting.id;
    }
    await reader.close();
    assert.ok(found, 'recovered event not delivered to RabbitMQ');
    console.log('PASS confirmed after recovery, same eventId', waiting.id);
  }
  try {
    await checkSearch({ base, a, b, item, edit, call, suffix, broker, events, eventually, shopDb });
  } finally {
    // These two owners were just registered with a random suffix for this run.
    for (const owner of [a, b]) {
      const active = (await call(200, '/products?status=active', owner.access)).data.items;
      for (const product of active) {
        const { name, slug, categoryId, description, variants, images } = product;
        if (slug === 'demo-' + suffix || slug === 'light-' + suffix) {
          await call(200, '/products/' + product.id, owner.access, {
            name, slug, categoryId, description, variants, images: images.map(({ id }) => ({ id })), status: 'hidden'
          }, 'PUT');
        }
      }
    }
  }
} finally {
  if (offline) rabbit('start');
  await broker?.close().catch(() => {});
  await stop();
  await Promise.all([db.onModuleDestroy(), shopDb.onModuleDestroy()]);
}
