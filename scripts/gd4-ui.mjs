/* global document, requestAnimationFrame, localStorage */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { tmpdir } from 'node:os';

if (process.env.NODE_ENV === 'production') throw new Error('Development only');
const env = parseEnv(await readFile('.env', 'utf8'));
const { chromium } = createRequire(resolve(process.env.PLAYWRIGHT_HOME, 'package.json'))('playwright-core');
const origin = port => 'http://127.0.0.1:' + port;
const api = origin(env.GATEWAY_PORT);
const out = resolve('docs/screenshots/gd4');
const compare = join(tmpdir(), 'muane-gd4');
for (const dir of [out, compare]) await mkdir(dir, { recursive: true });
const desktop = { width: 1440, height: 900 };
const mobile = { width: 390, height: 844 };
const sample = { width: 1536, height: 1024 };
const names = [
  "01-buyer-chon-bien-the",
  "02-buyer-gio-khach",
  "03-buyer-gio-sau-gop",
  "04-buyer-gio-thieu-hang",
  "05-buyer-gio-trong",
  "06-seller-ton-kho-truoc",
  "07-seller-form-nhap-kho",
  "08-seller-ton-kho-sau",
  "09-mobile-gio-hang",
  "10-mobile-nhap-kho"
];
const sku = 'GD3-ART-DA-LAT-A3';
const credentials = { email: 'seller1@demo.muane.test', password: env.DEMO_SELLER_PASSWORD };
const visitor = { email: randomUUID() + '@example.com', password: randomUUID() };
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function call(path, token, body, method = body ? 'POST' : 'GET') {
  const r = await fetch(api + path, {
    method, headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(30000)
  });
  assert.ok(r.ok, path + ' HTTP ' + r.status);
  return r.json();
}
const seller = (await call('/auth/login', null, credentials)).accessToken;
const [product] = (await call('/products?q=' + sku, seller)).items;
assert.equal(product.slug, 'gd3-tranh-da-lat');
const variant = product.variants.find(v => v.sku === sku);
assert.equal(variant.price, '149000');
assert.equal(variant.salePrice, null);
const stock = async () => (await call('/inventory/stocks', seller, { ids: [variant.id] }))[0];
const initial = await stock();
const buyerUrl = origin(env.BUYER_PORT);
const sellerUrl = origin(env.SELLER_PORT);
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: desktop, locale: 'vi-VN', reducedMotion: 'reduce' });
const buyer = await context.newPage();
const shop = await context.newPage();
context.setDefaultTimeout(30000);
const errors = [];
for (const page of [buyer, shop]) page.on('pageerror', e => errors.push(e.name));
async function capture(page, n, reference) {
  async function shot(file) {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].filter(i => i.getBoundingClientRect().width).map(i => i.decode()));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const { client, width } = await page.evaluate(() => ({
      client: document.documentElement.clientWidth, width: document.documentElement.scrollWidth
    }));
    assert.equal(width, client, 'Horizontal overflow ' + n);
    assert.equal(await page.locator('input[type=password]:visible').count(), 0);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: file, animations: 'disabled' });
  }
  await shot(join(out, names[n-1] + '.png'));
  if (reference) {
    await page.setViewportSize(sample);
    await shot(join(compare, reference + '.png'));
    await page.setViewportSize(desktop);
  }
  console.log('Captured', n);
}
const row = shop.getByRole('row').filter({ hasText: sku });
const waitQty = n => buyer.locator('.basket-line output').filter({ hasText: new RegExp('^' + n + '$') }).waitFor();
async function change(name, n) {
  await button(buyer, name + ' số lượng').click();
  await waitQty(n);
}
const price = async value => {
  const current = (await call('/products?q=' + sku, seller)).items[0];
  assert.equal(current.id, product.id);
  const { name, slug, categoryId, description, status, brand, images, variants } = current;
  assert.equal(current.variants.find(v => v.sku === sku).price, value === '149000' ? '159000' : '149000');
  await call('/products/' + product.id, seller, {
    name, slug, categoryId, description, status, brand, images: images.map(({ id }) => ({ id })),
    variants: variants.map(v => v.id === variant.id ? { ...v, price: value } : v)
  }, 'PUT');
};

try {
  if (!process.argv.includes('--buyer-only')) {
    await shop.goto(sellerUrl);
    await shop.getByLabel('Email').fill(credentials.email);
    await shop.getByLabel('Mật khẩu').fill(credentials.password);
    await button(shop, 'Đăng nhập').click();
    await shop.getByLabel('Tìm tên hoặc mã sản phẩm').fill(sku);
    await button(shop, 'Tồn kho ' + product.name).click();
    await row.waitFor();
    await shop.locator('.stock-hero img[src]').waitFor();
    await capture(shop, 6, '50-stock');
    await button(row, 'Nhập kho').click();
    const input = shop.getByLabel('Số lượng nhập');
    await input.fill('0');
    assert.equal(await button(shop, 'Xác nhận nhập').isDisabled(), true);
    await input.fill('5');
    await capture(shop, 7);
    await shop.setViewportSize(mobile);
    await capture(shop, 10);
    await shop.setViewportSize(desktop);
    await button(shop, 'Xác nhận nhập').click();
    await shop.getByText('Đã nhập 5', { exact: false }).waitFor();
    await row.waitFor();
    await shop.reload();
    await row.waitFor();
    await shop.locator('.stock-hero img[src]').waitFor();
    const after = await stock();
    assert.equal(after.onHand, initial.onHand + 5);
    assert.equal(after.reserved, initial.reserved);
    assert.equal(await row.locator('[data-title="Tồn thực"]').textContent(), String(after.onHand));
    await capture(shop, 8);
    console.log('PASS restock and reload', initial.onHand, '->', after.onHand, 'reserved', after.reserved);
  }
  const after = await stock();
  assert.ok(after.available >= 3 && after.available < 99);
  await call('/auth/register', null, { ...visitor, fullName: 'Người mua thử nghiệm' });
  const token = (await call('/auth/login', null, visitor)).accessToken;
  await call('/cart/items', token, { variantId: variant.id, qty: 1 });
  await buyer.goto(buyerUrl + '/san-pham/' + product.id);
  await button(buyer, variant.name).click();
  await button(buyer, 'Tăng số lượng').click();
  await buyer.getByText('Còn ' + after.available + ' sản phẩm', { exact: true }).waitFor();
  await capture(buyer, 1, '32-detail');
  await button(buyer, 'Thêm vào giỏ').click();
  await buyer.getByText('Đã thêm vào giỏ.').waitFor();
  await buyer.getByRole('link', { name: 'Xem giỏ hàng' }).click();
  await waitQty(2);
  assert.equal((await buyer.locator('.subtotal strong').innerText()).replace(/\D/g, ''), '298000');
  await capture(buyer, 2, '37-cart');
  const snapshot = await buyer.evaluate(() => JSON.parse(localStorage.getItem('muane:guest')));
  const secondTab = await context.newPage();
  await secondTab.goto(buyerUrl + '/gio-hang');
  await secondTab.locator('.basket-line output').filter({ hasText: /^2$/ }).waitFor();
  await button(buyer, 'Đăng nhập').click();
  await buyer.getByLabel('Email').fill(visitor.email);
  await buyer.getByLabel('Mật khẩu').fill(visitor.password);
  await button(buyer.getByRole('dialog'), 'Đăng nhập').click();
  await waitQty(3);
  await buyer.getByText(/Đã gộp 1/).waitFor();
  await capture(buyer, 3);
  await secondTab.locator('.basket-line output').filter({ hasText: /^3$/ }).waitFor();
  await secondTab.close();
  console.log('PASS two browser tabs converged after login');
  assert.equal(await buyer.evaluate(() => localStorage.getItem('muane:guest')), null);
  const replay = await call('/cart/merge', token, snapshot);
  assert.ok(replay.replayed && replay.items[0].qty === 3);
  await buyer.reload();
  await waitQty(3);
  await buyer.setViewportSize(mobile);
  await capture(buyer, 9);
  await buyer.setViewportSize(desktop);
  assert.deepEqual(await stock(), after);
  await price('159000');
  try {
    await button(buyer, 'Cập nhật giá và tồn').click();
    await buyer.getByText(/159\.000.*sản phẩm/).waitFor();
    assert.equal((await buyer.locator('.subtotal strong').innerText()).replace(/\D/g, ''), '477000');
  } finally { await price('149000'); }
  for (let n = 4; n <= after.available + 1; n++) await change('Tăng', n);
  await buyer.getByText(/Chỉ còn/).waitFor();
  await capture(buyer, 4);
  await change('Giảm', after.available);
  await button(buyer, 'Xoá ' + product.name).click();
  await buyer.getByText('Giỏ hàng đang trống').waitFor();
  await capture(buyer, 5);
  assert.equal((await call('/cart', token)).items.length, 0);
  assert.deepEqual(await stock(), after);
  assert.deepEqual(errors, []);
  console.log('PASS guest 2 + account 1 = 3, replay, reload, 149000 -> 159000 -> 149000, short, delete, unchanged stock');
} finally {
  await browser.close();
}
