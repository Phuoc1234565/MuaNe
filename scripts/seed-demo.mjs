import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { productInput } from '../packages/contracts/dist/index.js';
import { ServiceDatabase } from '../packages/nest-common/dist/index.js';
import { seedAccounts } from '../services/identity-service/dist/demo.js';
import { seedShops } from '../services/shop-service/dist/demo.js';
import { Media } from '../services/catalog-service/dist/media.js';
import { Products } from '../services/catalog-service/dist/products.js';

if (process.env.NODE_ENV === 'production') throw new Error('Development only');
const sharp = createRequire(new URL('../services/catalog-service/package.json', import.meta.url))('sharp');
sharp.concurrency(1);

// Both gallery views use the very same print. No downloads or local asset folder required.
const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
const sun = (x, y, r, color) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
const birds = `<path d="M78 143q16 -4 23 10q7 -17 23 -17 M138 100q12 -2 18 9q4 -12 17 -13
  M159 165q10 -2 15 7q4 -11 13 -11" fill="none" stroke="#26364b" stroke-width="4" stroke-linecap="round"/>`;
const water = (color, light) => `<path d="M0 380H600V630H0Z" fill="${color}"/>
  <g stroke="${light}" stroke-linecap="round" opacity=".6">${repeat(42, i =>
    `<path d="M${(i * 193) % 600} ${392 + (i * 83) % 240}h${18 + (i * 69) % 99}" stroke-width="${2 + i % 4}"/>`)}</g>`;
const pine = (x, y, h) => `<g transform="translate(${x} ${y}) scale(${h / 100})">
  <path d="M-2 0v-14h-20l13 -23h-9l13 -24h-6L0 -100l12 39H6l13 24h-9l13 23H2V0Z"/></g>`;
const boat = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">
  <path d="M-90 -26Q0 -2 90 -26L65 0H-60Z" fill="#382e48"/>
  <path d="M-62 10H68M-43 22H24" fill="none" stroke="#382e48" stroke-width="5" opacity=".5"/></g>`;

const collection = [
  {
    key: 'da-lat', city: 'Đà Lạt', title: 'Thông reo bên hồ', price: 89000,
    description: 'Nắng sớm rọi qua rừng thông, phủ một lớp hồng mỏng lên mặt hồ xanh ngọc.',
    paper: '#e5ece3', sky: ['#eb8484', '#ffe39b'],
    art: `${sun(413, 182, 102, '#fff4b7')}${birds}
      <path d="M0 230L124 173 255 260 346 215 482 279 600 183V390H0Z" fill="#cb727c"/>
      <path d="M0 200Q124 246 235 315Q388 220 600 307V390H0Z" fill="#665779"/>
      <path d="M0 283Q289 426 600 259V400H0Z" fill="#285665"/>
      <g fill="#285665">${repeat(27, i => pine(i * 24, 372 - ((i - 12) ** 2) / 2, 43 + i * 31 % 50))}</g>
      ${water('#3f9998', '#c5e8c4')}
      <path d="M0 395Q159 410 329 488Q70 461 0 506Z" fill="#22515c"/>
      <g fill="#103b46">${pine(62, 474, 318)}${pine(132, 461, 211)}${pine(216, 465, 133)}
        <path d="M0 544Q210 690 600 480V630H0Z"/>${pine(545, 614, 311)}${pine(464, 623, 199)}</g>`
  },
  {
    key: 'da-nang', city: 'Đà Nẵng', title: 'Bình minh Sơn Trà', price: 99000,
    description: 'Ngọn hải đăng trên bán đảo Sơn Trà đón những tia nắng đầu ngày từ phía biển.',
    paper: '#f2e3d1', sky: ['#60bdd6', '#f5eac6'],
    art: `${sun(169, 207, 107, '#fff2c1')}
      <path d="M0 329L70 287 206 363 390 307 600 373V400H0Z" fill="#558eae"/>
      ${water('#048ca9', '#ace4df')}
      <path d="M600 316L423 362 341 419 233 450 405 467 216 545 0 590V630H600Z" fill="#104665"/>
      <path d="M600 300Q499 301 396 345L310 424 480 386 600 395Z" fill="#35866c"/>
      <path d="M395 354L418 149H464L486 354Z" fill="#fffae8"/>
      <path d="M408 234L415 184H467L473 234ZM397 329L403 275H478L484 329Z" fill="#e95734"/>
      <path d="M411 150V98H472V150Z" fill="#223f59"/>
      <path d="M422 109H461V137H422Z" fill="#ffe493"/>
      <path d="M394 98L441 60 489 98ZM391 150H491V164H391Z" fill="#de5034"/>
      <path d="M122 453V341L61 449ZM130 370V451H171Z" fill="#fff4cf"/>${boat(119, 475, .77)}
      <path d="M0 605Q123 581 199 547T410 531Q230 591 210 630H0Z" fill="#ffd492"/>`
  },
  {
    key: 'hoi-an', city: 'Hội An', title: 'Phố đèn lồng', price: 109000,
    description: 'Một dãy nhà vàng soi bóng xuống sông Hoài. Đèn lồng đỏ thắp sáng con phố nhỏ lúc chạng vạng.',
    paper: '#ebe2e6', sky: ['#30265e', '#d45874'],
    art: `${sun(377, 211, 65, '#ffdb91')}
      ${repeat(5, i => `<g transform="translate(${i * 126 - 12} ${215 + i * 37 % 65})">
        <path d="M0 51H126V201H0Z" fill="${i % 2 ? '#f39944' : '#f9c65d'}"/>
        <path d="M-9 55L29 0H106L141 55Z" fill="#562f4b"/>
        <path d="M0 55H129M24 32H113" stroke="#c55547" stroke-width="6"/>
        <path d="M15 79H44V116H15ZM76 79H103V116H76ZM42 136H84V195H42Z" fill="#422d49"/></g>`)}
      ${water('#403764', '#f4a36a')}
      <path d="M0 16Q316 162 600 27" fill="none" stroke="#332044" stroke-width="5"/>
      ${repeat(6, i => `<g transform="translate(${53 + 100 * i} ${84 - 6 * (i - 2.5) ** 2})">
        <path d="M0 -10V104" stroke="#ffd570" stroke-width="5"/>
        <ellipse cy="47" rx="33" ry="42" fill="${i % 2 ? '#f96532' : '#ea3543'}"/>
        <ellipse cy="47" rx="17" ry="41" fill="none" stroke="#ffc768" stroke-width="3"/></g>`)}
      ${boat(185, 541, 1.45)}${sun(196, 475, 25, '#ffa02e')}${sun(233, 485, 17, '#ffd572')}`
  },
  {
    key: 'ha-long', city: 'Hạ Long', title: 'Cánh buồm nâu', price: 119000,
    description: 'Cánh buồm màu gạch nổi bật giữa những đảo đá xanh thẫm và mặt vịnh lặng sóng.',
    paper: '#e1ecec', sky: ['#73c9c5', '#f9e5ad'],
    art: `${sun(400, 147, 90, '#ffeaa1')}${birds}
      ${repeat(7, i => `<path transform="translate(${i * 100 - 50} 397) scale(1 ${.4 + (i * 11 % 7) / 9})"
        d="M-20 0L-6 -98 20 -136 33 -232 74 -260 104 -244 125 -71 163 0Z"
        fill="${['#548e8d', '#266e78', '#1d5260'][i % 3]}"/>`)}
      ${water('#197881', '#9ae6d2')}
      <path d="M365 490V200M244 470V275" stroke="#422e37" stroke-width="8"/>
      <path d="M356 216Q267 285 265 436L356 460ZM235 283Q155 341 145 425L235 451Z" fill="#e66938"/>
      <path d="M372 260L456 451H372Z" fill="#ffb454"/>
      <path d="M306 285L355 280M287 327L355 327M275 372L355 376M271 405L356 415
        M185 343H235M166 380L235 385M153 411L235 418" stroke="#9e4131" stroke-width="6"/>
      ${boat(303, 508, 1.86)}`
  },
  {
    key: 'sa-pa', city: 'Sa Pa', title: 'Mùa lúa chín', price: 79000,
    description: 'Những thửa ruộng bậc thang uốn theo sườn núi, xen giữa mái nhà nhỏ và làn sương xanh.',
    paper: '#f1ead6', sky: ['#fd9961', '#ffe591'],
    art: `${sun(239, 173, 95, '#fff5bc')}
      <path d="M0 275L107 172 200 264 351 131 411 160 489 84 600 198V410H0Z" fill="#856480"/>
      <path d="M0 201L222 358 460 230 600 281V430H0Z" fill="#355366"/>
      <path d="M0 283Q278 427 600 217V630H0Z" fill="#4e7946"/>
      ${repeat(10, i => `<path transform="translate(0 ${i * 36})"
        d="M0 309C184 443 353 231 600 339V421C420 255 176 480 0 384Z"
        fill="${['#e5a237', '#facd57', '#e9b439', '#8c9c3c'][i % 4]}" stroke="#526a31" stroke-width="6"/>`)}
      <path d="M344 322H444V388H344Z" fill="#fcdda0"/>
      <path d="M314 332L351 274H423L466 332ZM377 347H403V388H377Z" fill="#673735"/>
      <g fill="#224d48">${pine(482, 382, 169)}${pine(526, 399, 124)}${pine(54, 442, 175)}</g>`
  },
  {
    key: 'hue', city: 'Huế', title: 'Chiều sông Hương', price: 129000,
    description: 'Bóng tháp cổ bên dòng sông Hương trong buổi chiều tím, khi con đò cuối ngày trở về bến.',
    paper: '#eae2ec', sky: ['#9174ab', '#fac08c'],
    art: `${sun(414, 173, 107, '#ffd18a')}
      <path d="M0 239L246 336 366 274 461 314 600 242V410H0Z" fill="#a25572"/>
      <path d="M0 305Q232 374 600 305V410H0Z" fill="#62456f"/>
      ${water('#806194', '#fdd5b4')}
      <path d="M0 318Q245 284 375 415H0Z" fill="#392e58"/>
      ${repeat(7, i => `<g transform="translate(200 ${323 - i * 39}) scale(${1 - i * .09} 1)">
        <path d="M-64 0V-32H64V0Z" fill="#e7936a"/>
        <path d="M-88 -43Q0 -33 88 -43L68 -28H-68ZM-12 0V-23H12V0Z" fill="#392e58"/></g>`)}
      <path d="M160 51L200 17 240 51Z" fill="#392e58"/>
      ${boat(422, 520, 1.2)}
      <path d="M372 493Q416 424 459 493Z" fill="#f7b461"/>`
  }
];

async function picture(print, framed) {
  const frame = framed ? `<rect x="-24" y="-24" width="708" height="872" fill="#785138"/>
    <rect x="-19" y="-19" width="698" height="862" fill="#bd8358"/>
    <rect x="-5" y="-5" width="670" height="834" fill="#724a38"/>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stop-color="${print.sky[0]}"/><stop offset="1" stop-color="${print.sky[1]}"/>
      </linearGradient>
      <clipPath id="print"><rect width="600" height="630"/></clipPath>
    </defs>
    <rect width="900" height="900" fill="${framed ? '#e8dfd1' : print.paper}"/>
    <path d="M0 0H717L0 520Z" fill="white" opacity=".25"/>
    <g transform="${framed ? 'translate(176 104) scale(.83)' : 'translate(120 38)'}">
      <rect x="14" y="16" width="660" height="824" fill="#503620" opacity=".13"/>
      ${frame}<rect width="660" height="824" fill="#fffbed"/>
      <g transform="translate(30 30)" clip-path="url(#print)">
        <rect width="600" height="380" fill="url(#sky)"/>${print.art}
      </g>
      <g fill="#252e3a" text-anchor="middle" font-family="sans-serif" font-weight="bold">
        <text x="330" y="751" font-size="65" letter-spacing="7">${print.city.toUpperCase()}</text>
        <text x="330" y="793" font-size="19" letter-spacing="8">VIỆT NAM</text>
      </g>
    </g>
  </svg>`;
  return { mimetype: 'image/png', buffer: await sharp(Buffer.from(svg)).png().toBuffer() };
}

const categories = [
  ['Nghệ thuật và sáng tạo', 'nghe-thuat-va-sang-tao', 8],
  ['Nhà cửa và đời sống', 'nha-cua-va-doi-song', 3]
];
const names = ['Mộc Studio', 'Nhà Mây'];
const shops = await seedShops(await seedAccounts(names), names);
const db = new ServiceDatabase('catalog');
const products = new Products(db, new Media());
let created = 0;
try {
  const categoryIds = [];
  for (const [name, slug, position] of categories) {
    await db.pool.query('INSERT INTO categories(name,slug,position) VALUES($1,$2,$3) ON CONFLICT (slug) DO NOTHING',
      [name, slug, position]);
    const { rows: [category] } = await db.pool.query('SELECT id FROM categories WHERE slug=$1', [slug]);
    categoryIds.push(category.id);
  }

  for (const [index, print] of collection.entries()) {
    const shopId = shops[index % 2];
    const slug = 'gd3-tranh-' + print.key;
    const sku = 'GD3-ART-' + print.key.toUpperCase();
    const variants = [
      { sku: sku + '-A4', name: 'A4 · 21 × 29,7 cm', price: String(print.price + 10000), salePrice: String(print.price) },
      { sku: sku + '-A3', name: 'A3 · 29,7 × 42 cm', price: String(print.price + 60000) }
    ];
    // Find a seller-edited demo by slug OR SKU. Never update a listing, its status or its media.
    const existing = await db.pool.query(
      `SELECT p.shop_id FROM products p WHERE p.slug=$1 OR EXISTS
       (SELECT FROM product_variants v WHERE v.product_id=p.id AND v.sku=ANY($2::text[]))`,
      [slug, variants.map(v => v.sku)]);
    if (existing.rows.some(row => row.shop_id !== shopId)) throw new Error('Conflicting demo product: ' + slug);
    if (existing.rowCount) continue;

    const input = productInput.parse({
      name: `Tranh in ${print.city} – ${print.title}`, slug, status: 'active',
      categoryId: categoryIds[Math.floor(index / 2) % 2], variants,
      description: print.description + ' Tranh in trên giấy mỹ thuật mờ 250 g/m². Khung gỗ trong ảnh chỉ để minh họa.',
      images: [{ fileIndex: 0 }, { fileIndex: 1 }]
    });
    const files = [await picture(print, false), await picture(print, true)];
    await products.save(shopId, undefined, input, files, randomUUID());
    created++;
  }
  console.log({ shops: shops.length, categories: categoryIds.length, created, skipped: collection.length - created });
} finally {
  await db.onModuleDestroy();
}
