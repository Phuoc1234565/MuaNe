import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ServiceDatabase } from '../packages/nest-common/dist/index.js';
import { productInput } from '../packages/contracts/dist/index.js';
import { seedAccounts } from '../services/identity-service/dist/demo.js';
import { seedShops } from '../services/shop-service/dist/demo.js';
import { Products } from '../services/catalog-service/dist/products.js';
import { Media } from '../services/catalog-service/dist/media.js';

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
const products = new Products(db, new Media());
const categories = new Map();
let created = 0, uploaded = 0, images = 0;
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
      images += existing.rows[0].count;
      continue;
    }
    const input = productInput.parse({
      name: title, categoryId: categories.get(cat), slug: key, status: 'active',
      description: title + ' · ' + unit + ' · ' + cat,
      variants: [{ sku: id, name: unit, price: String(price) }],
      images: pics.map((_, fileIndex) => ({ fileIndex }))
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
    products: skus.size, created, images, uploaded });
} finally { await db.onModuleDestroy(); }
