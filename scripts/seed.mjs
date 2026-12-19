import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ServiceDatabase } from '../packages/nest-common/dist/index.js';
import { productInput } from '../packages/contracts/dist/index.js';
import { seedAccounts } from '../services/identity-service/dist/demo.js';
import { seedShops } from '../services/shop-service/dist/demo.js';
import { Products } from '../services/catalog-service/dist/products.js';
import { Media, decode } from '../services/catalog-service/dist/media.js';
import { buffer } from 'node:stream/consumers';

if (process.env.NODE_ENV === 'production') throw new Error('Development only');
const root = resolve(process.env.MUANE_ASSETS || '.');
const rows = JSON.parse(await readFile(resolve(root, '03-Tham-khao/San-pham.json'), 'utf8'));
const groups = {
  'Công nghệ': ['Điện tử', 'Điện thoại', 'Máy tính', 'Máy ảnh', 'Gaming'],
  'Thời trang': ['Thời trang', 'Trang sức', 'Đồng hồ'],
  'Chăm sóc cá nhân': ['Làm đẹp', 'Sức khỏe'],
  'Nhà cửa và đời sống': ['Gia dụng', 'Nhà cửa', 'Dụng cụ', 'Làm vườn', 'Xe và phụ kiện'],
  'Thực phẩm và đồ uống': ['Bách hóa', 'Đồ ăn', 'Nước uống', 'Ăn vặt', 'Làm bánh'],
  'Mẹ và bé': ['Mẹ và bé', 'Đồ chơi'],
  'Thể thao và du lịch': ['Du lịch', 'Thể thao', 'Gym và thể hình', 'Cắm trại', 'Yoga và Pilates', 'Bơi lội'],
  'Sách và học tập': ['Sách và văn phòng phẩm', 'Học tập', 'Khoa học STEM'],
  'Nghệ thuật và sáng tạo': ['Nhạc cụ', 'Hội họa', 'Thủ công', 'Thu âm và sáng tạo'],
  'Thú cưng': ['Thú cưng']
};
const slug = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const missing = [], ambiguous = [];
const skus = new Set();
for (const row of rows) {
  const { id, title, pics } = row;
  if (skus.has(id) || !/^SP\d+$/.test(id) || !Array.isArray(pics) || pics.length !== 5 ||
      !pics.every((pic, i) => {
        const parts = pic.split('/');
        return /^02-San-pham\/[\w-]+\/[\w-]+\/0[1-5]-[\w-]+\.webp$/.test(pic) &&
          slug(parts[2]) === slug(id + '-' + title) &&
          (i ? parts[3].startsWith('0' + (i + 1) + '-') : parts[3] === '01-Anh-chinh.webp');
      })) {
    ambiguous.push(id);
    continue;
  }
  skus.add(id);
  for (const pic of pics) {
    if (!(await stat(resolve(root, pic)).catch(() => null))?.isFile()) missing.push(id + ' ' + pic);
  }
}
console.log({ products: rows.length, matched: skus.size * 5 - missing.length, missing, ambiguous });
if (missing.length || ambiguous.length || rows.length < 100 || rows.length > 200) {
  throw new Error('Check local asset mapping before importing');
}

const names = ['Mộc Studio', 'Nhà Mây', 'Góc Nhỏ'];
const shops = await seedShops(await seedAccounts(names), names);
const db = new ServiceDatabase('catalog');
const media = new Media();
const products = new Products(db, media);
const categories = new Map();
// One-based photo numbers in the original, validated five-view galleries.
const covers = {
  SP01: 4, SP02: 4, SP03: 2, SP04: 4, SP05: 2, SP06: 2, SP07: 5, SP08: 2,
  SP09: 2, SP10: 4, SP11: 4, SP12: 5, SP29: 4, SP30: 4, SP31: 2, SP32: 4,
  SP33: 5, SP34: 5, SP40: 5, SP41: 5, SP62: 5
};
function gallery(sku, photos) {
  const index = (covers[sku] ?? 1) - 1;
  return [photos[index], ...photos.filter((_, i) => i !== index)];
}

// The optional local upgrade reuses existing image IDs. Skip edited listings and
// verify the old cover against the source file so running it twice is harmless.
async function refreshCover(shopId, productId, row) {
  const { rows: [match] } = await db.pool.query(
    `SELECT i.object_key FROM products p JOIN product_images i ON i.product_id=p.id AND i.position=0
     WHERE p.id=$1 AND p.shop_id=$2 AND p.status='active' AND p.created_at=p.updated_at`,
    [productId, shopId]);
  if (!match) return false;
  const original = await decode({ buffer: await readFile(resolve(root, row.pics[0])), mimetype: 'image/webp' });
  if (!original.equals(await buffer(await media.get(match.object_key)))) return false;
  const { items } = await products.list(shopId, { q: row.id, limit: 50 });
  const product = items.find(item => item.id === productId);
  if (!product || product.images.length !== 5 || product.variants.length !== 1 ||
      product.variants[0].sku !== row.id || product.status !== 'active') return false;
  const { name, slug, categoryId, brand, description, status, variants } = product;
  const input = productInput.parse({
    name, slug, categoryId, brand, description, status, variants,
    images: gallery(row.id, product.images).map(({ id }) => ({ id }))
  });
  await products.save(shopId, productId, input, [], randomUUID());
  return true;
}

let created = 0, uploaded = 0, images = 0, refreshed = 0;
try {
  for (const [index, [name, children]] of Object.entries(groups).entries()) {
    const key = slug(name);
    await db.pool.query('INSERT INTO categories(name,slug,position) VALUES ($1,$2,$3) ON CONFLICT (slug) DO NOTHING',
      [name, key, index]);
    const { rows: [category] } = await db.pool.query('SELECT id FROM categories WHERE slug=$1', [key]);
    for (const child of children) categories.set(child, category.id);
  }

  for (const row of rows.reverse()) {
    const { id, title, cat, price, unit, pics } = row;
    const shopId = shops[/^SP(07|08|09|10)$/.test(id) ? 0 : 1 + Number(id.slice(2)) % 2];
    const key = slug(id + '-' + title);
    const existing = await db.pool.query(
      'SELECT id, shop_id, (SELECT count(*)::int FROM product_images WHERE product_id=p.id) AS count FROM products p WHERE slug=$1',
      [key]);
    if (existing.rowCount) {
      if (existing.rows[0].shop_id !== shopId) throw new Error('Conflicting slug ' + key);
      if (process.argv.includes('--refresh-covers') && covers[id] &&
          await refreshCover(shopId, existing.rows[0].id, row)) refreshed++;
      images += existing.rows[0].count;
      continue;
    }
    const input = productInput.parse({
      name: title, categoryId: categories.get(cat), slug: key, status: 'active',
      description: title + ' · ' + unit + ' · ' + cat,
      variants: [{ sku: id, name: unit, price: String(price) }],
      images: gallery(id, pics.map((_, fileIndex) => ({ fileIndex })))
    });
    const files = await Promise.all(pics.map(async pic => ({
      buffer: await readFile(resolve(root, pic)), mimetype: 'image/webp'
    })));
    const saved = await products.save(shopId, undefined, input, files, randomUUID());
    images += saved.images.length;
    uploaded += saved.images.length;
    if (++created % 10 === 0) console.log('Imported', created);
  }
  console.log({ categories: new Set(categories.values()).size, shops: shops.length,
    products: skus.size, created, images, uploaded, refreshed });
} finally { await db.onModuleDestroy(); }
