import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

// Local, read-only browser checks against the running demo. Keep backend secrets out of Edge.
if (!process.env.PLAYWRIGHT_HOME) throw new Error('Set PLAYWRIGHT_HOME to a local Playwright installation.');
const { chromium } = createRequire(resolve(process.env.PLAYWRIGHT_HOME, 'package.json'))('playwright-core');
const env = parseEnv(await readFile('.env', 'utf8'));
const buyer = 'http://127.0.0.1:' + (process.env.BUYER_PORT || env.BUYER_PORT);
const gateway = 'http://127.0.0.1:' + (process.env.GATEWAY_PORT || env.GATEWAY_PORT);
const output = resolve('docs/qa');
await mkdir(output, { recursive: true });

async function api(path) {
  const response = await fetch(gateway + path, { signal: AbortSignal.timeout(30_000) });
  assert.equal(response.status, 200, path);
  return response.json();
}

const { items } = await api('/search?q=da%20lat&limit=50');
const card = items.find(item => item.slug === 'gd3-tranh-da-lat');
assert.ok(card, 'Run seed:demo and reindex first. Expected the unmodified Đà Lạt demo print.');
const product = await api('/public/products/' + card.id);
assert.equal(product.category.name, 'Nghệ thuật và sáng tạo');
assert.equal(product.images.length, 2);
const detail = '/san-pham/' + card.id;
const filters = { q: 'tranh in', categoryId: product.category.id, minPrice: '79000', maxPrice: '129000' };
const demo = { product, filters, detail };
const headphones = await headphoneListing();
console.log('Screenshot product:', (headphones ?? demo).product.name);
const input = page => page.getByRole('combobox', { name: 'Tìm sản phẩm' });
const selectedPrice = page => page.locator('.sale .price');
const digits = text => text.replace(/\D/g, '');

async function headphoneListing() {
  const q = 'tai nghe';
  const result = await api('/search?' + new URLSearchParams({ q, limit: '50' }));
  const airBeat = result.items.find(item => item.slug === 'sp01-tai-nghe-airbeat-h1');
  if (!airBeat) return null;
  const item = await api('/public/products/' + airBeat.id);
  assert.equal(item.category.name, 'Công nghệ');
  const categoryId = item.category.id;
  const prices = result.items.filter(hit => hit.category.id === categoryId)
    .map(hit => BigInt(hit.price)).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  return {
    product: item, detail: '/san-pham/' + item.id,
    filters: { q, categoryId, minPrice: String(prices[0]), maxPrice: String(prices.at(-1)) }
  };
}

async function canonical(page) {
  const actual = new URL(await page.locator('link[rel=canonical]').getAttribute('href'));
  const expected = new URL(page.url());
  assert.equal(actual.origin + actual.pathname, expected.origin + expected.pathname);
  assert.deepEqual(Object.fromEntries(actual.searchParams), Object.fromEntries(expected.searchParams));
}

async function frame(page, name, mobile) {
  const fullPage = mobile && name !== 'home';
  await page.mouse.move(0, 0);
  if (mobile && name === 'results') {
    await page.locator('.category-options label:has(:checked)').scrollIntoViewIfNeeded();
  }
  await page.evaluate(async full => {
    const doc = globalThis.document;
    await doc.fonts.ready;
    // Scroll through long mobile listings to trigger native lazy loading.
    if (full) {
      for (let y = 0; y < doc.documentElement.scrollHeight; y += globalThis.innerHeight) {
        globalThis.scrollTo(0, y);
        await new Promise(resolve => globalThis.requestAnimationFrame(resolve));
      }
    }
    globalThis.scrollTo(0, 0);
    await new Promise(resolve => globalThis.requestAnimationFrame(resolve));
    const visible = [...doc.images].filter(image => {
      const rect = image.getBoundingClientRect();
      return rect.width && rect.height && (full || (rect.top < globalThis.innerHeight && rect.bottom > 0));
    });
    await Promise.all(visible.map(image => image.decode()));
    await doc.fonts.ready;
  }, fullPage);
  const overflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.innerWidth);
  assert.ok(overflow <= 1, name + ' page overflow: ' + overflow);
  assert.equal(await page.locator('main .no-photo[aria-label="Không tải được ảnh"]').count(), 0, name);
  await canonical(page);
  const path = join(output, 'gd3-' + name + (mobile ? '-mobile' : '') + '.jpg');
  await page.screenshot({ path, fullPage, type: 'jpeg', quality: 89, animations: 'disabled' });
  console.log('Saved', path);
}

async function suggestions(page) {
  const box = input(page);
  await box.fill('da lat');
  const options = page.getByRole('option');
  const target = page.locator('[role=option][href="' + detail + '"]');
  await target.waitFor();
  assert.match(await target.innerText(), /Tranh in Đà Lạt/);
  await box.press('ArrowDown');
  assert.equal(await options.first().getAttribute('aria-selected'), 'true');
  await box.press('ArrowUp');
  assert.equal(await options.last().getAttribute('aria-selected'), 'true');
  await box.press('Escape');
  await target.waitFor({ state: 'hidden' });
  assert.equal(await box.getAttribute('aria-expanded'), 'false');
  await box.click();
  await target.waitFor();
  for (let i = 0, count = await options.count(); i < count; i++) {
    await box.press('ArrowDown');
    if (await target.getAttribute('aria-selected') === 'true') break;
  }
  assert.equal(await target.getAttribute('aria-selected'), 'true');
  await box.press('Enter');
  await page.waitForURL(buyer + detail);
  await page.getByRole('heading', { name: card.name, exact: true }).waitFor();
}

async function gallery(page, mobile) {
  const image = page.locator('.stage img');
  assert.equal(await image.getAttribute('src'), product.images[0].url);
  assert.equal(digits(await selectedPrice(page).innerText()), '89000');
  if (!headphones) await frame(page, 'detail', mobile);
  await page.getByRole('button', { name: 'Xem ảnh 2' }).click();
  await page.locator('.stage img[src="' + product.images[1].url + '"]').waitFor();
  await image.evaluate(element => element.decode());
  await page.locator('.variants button').filter({ hasText: 'A3' }).click();
  assert.equal(digits(await selectedPrice(page).innerText()), '149000');
  await page.locator('.variants button').filter({ hasText: 'A4' }).click();
  assert.equal(digits(await selectedPrice(page).innerText()), '89000');
}

async function checkSelection(page, sorted, { detail, filters }) {
  await page.locator('.listing .card[href="' + detail + '"]').waitFor();
  const params = new URL(page.url()).searchParams;
  for (const [key, value] of Object.entries(filters)) assert.equal(params.get(key), value);
  assert.equal(params.get('sort'), sorted ? 'price_asc' : null);
  assert.equal(await input(page).inputValue(), filters.q);
  assert.equal(await page.locator('input[name=categoryId]:checked').inputValue(), filters.categoryId);
  for (const key of ['minPrice', 'maxPrice']) {
    assert.equal(await page.locator('input[name=' + key + ']').inputValue(), filters[key]);
  }
}

async function listing(page, mobile, scenario) {
  const { product, filters } = scenario;
  const box = input(page);
  await box.fill(filters.q);
  await box.press('Enter');
  await page.waitForURL(url => url.pathname === '/tim-kiem' && url.searchParams.get('q') === filters.q);
  await page.locator('.category-options label').filter({ hasText: product.category.name }).click();
  await page.getByLabel('Giá tối thiểu').fill(filters.minPrice);
  await page.getByLabel('Giá tối đa').fill(filters.maxPrice);
  await page.getByRole('button', { name: 'Áp dụng' }).click();
  await page.waitForURL(url => url.searchParams.has('minPrice'));
  await checkSelection(page, false, scenario);
  await page.getByRole('link', { name: 'Giá tăng' }).click();
  await page.waitForURL(url => url.searchParams.get('sort') === 'price_asc');
  await checkSelection(page, true, scenario);
  const sorted = page.url();
  await page.reload();
  assert.equal(page.url(), sorted);
  await checkSelection(page, true, scenario);
  const prices = (await page.locator('.listing .card .price').allInnerTexts()).map(value => BigInt(digits(value)));
  assert.ok(prices.length >= (scenario === demo ? 2 : 1));
  assert.ok(prices.every(price => price >= BigInt(filters.minPrice) && price <= BigInt(filters.maxPrice)));
  assert.ok(prices.every((price, i) => !i || prices[i - 1] <= price));
  if (scenario === (headphones ?? demo)) await frame(page, 'results', mobile);
  await page.goBack();
  await checkSelection(page, false, scenario);
  await page.goForward();
  await checkSelection(page, true, scenario);
  assert.equal(page.url(), sorted);
}

async function checkBrowser(browser, mobile) {
  const context = await browser.newContext({
    locale: 'vi-VN', isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1050 }
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    page.setDefaultNavigationTimeout(60_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(buyer);
    await page.locator('.latest a.card').first().waitFor();
    const hero = page.locator('a.hero');
    assert.ok((await hero.getAttribute('href')).startsWith('/tim-kiem'));
    if (headphones) {
      const homeCard = page.locator('.latest a.card[href="' + headphones.detail + '"]');
      if (await homeCard.count()) {
        assert.equal(await homeCard.locator('img').getAttribute('src'), headphones.product.images[0].url);
      }
    }
    await frame(page, 'home', mobile);
    await suggestions(page);
    await gallery(page, mobile);
    await listing(page, mobile, demo);
    if (headphones) {
      await listing(page, mobile, headphones);
      await page.locator('.listing .card[href="' + headphones.detail + '"]').click();
      await page.waitForURL(buyer + headphones.detail);
      await page.getByRole('heading', { name: headphones.product.name, exact: true }).waitFor();
      assert.equal(await page.locator('.stage img').getAttribute('src'), headphones.product.images[0].url);
      assert.equal(digits(await selectedPrice(page).innerText()), headphones.product.price);
      await frame(page, 'detail', mobile);
    }
    await page.goto(buyer + '/tim-kiem?q=xyzkhongcosanpham872923');
    await page.getByRole('heading', { name: 'Không tìm thấy sản phẩm' }).waitFor();
    if (process.env.HIDDEN_ID) {
      assert.match(process.env.HIDDEN_ID, /^[a-f0-9-]{36}$/i);
      const response = await page.goto(buyer + '/san-pham/' + process.env.HIDDEN_ID);
      assert.equal(response.status(), 404, 'Hidden detail HTTP status');
      await page.getByRole('heading', { name: 'Không tìm thấy trang' }).waitFor();
      assert.equal(await page.locator('.detail').count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log(mobile ? 'Mobile' : 'Desktop', 'passed. Hidden detail:', process.env.HIDDEN_ID ? '404' : 'skipped');
  } finally {
    await context.close();
  }
}

async function outage(browser) {
  const compose = (...args) => execFileSync('docker',
    ['compose', '--env-file', '.env', '-f', 'infra/docker/docker-compose.yml', ...args, 'meilisearch'],
    { stdio: 'inherit' });
  const page = await browser.newPage();
  const direct = await browser.newPage();
  try {
    compose('stop');
    await page.goto(buyer + '/tim-kiem?q=da+lat');
    await page.getByRole('heading', { name: 'Tạm thời không thể tìm kiếm' }).waitFor();
    assert.doesNotMatch(await page.locator('main').innerText(), /0 sản phẩm|Không tìm thấy sản phẩm/);
    const response = await direct.goto(buyer + detail);
    assert.equal(response.status(), 200);
    assert.equal(digits(await selectedPrice(direct).innerText()), '89000');
  } finally {
    compose('up', '-d', '--no-deps', '--wait', '--wait-timeout', '360');
  }
  await page.getByRole('link', { name: 'Thử lại' }).click();
  await page.locator('.listing .card[href="' + detail + '"]').waitFor();
  console.log('Meilisearch downtime, direct detail and retry passed.');
}

const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  await checkBrowser(browser, false);
  await checkBrowser(browser, true);
  if (process.argv.includes('--outage')) await outage(browser);
} finally {
  await browser.close();
}
