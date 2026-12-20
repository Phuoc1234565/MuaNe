import {
  Body, Controller, Get, Headers, HttpCode, Injectable, NotFoundException, Param,
  ParseUUIDPipe, Post, Query, ServiceUnavailableException, UseGuards
} from '@nestjs/common';
import { z } from 'zod';
import {
  type Category, type ProductCard, type PublicProduct, publicCursor, publicIds, representativePrice
} from '@muane/contracts';
import { dto, internal, InternalGuard, ServiceDatabase } from '@muane/nest-common';

const shops = z.array(z.strictObject({ id: z.uuid(), name: z.string().min(1) })).max(100);

@Injectable()
export class ApprovedShops {
  async lookup(ids: string[], requestId: string) {
    if (!ids.length) return new Map<string, ProductCard['shop']>();
    const response = await internal('SHOP_PORT', '/internal/public-shops', requestId, '', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids: [...new Set(ids)] })
    });
    const result = shops.safeParse(await response.json().catch(() => null));
    if (!result.success) throw new ServiceUnavailableException();
    return new Map(result.data.map(shop => [shop.id, shop]));
  }
}

type PublicRow = Omit<ProductCard, 'shop' | 'createdAt' | 'price'> & {
  shopId: string; createdAt: Date;
  variants: Pick<PublicProduct['variants'][number], 'price' | 'salePrice'>[];
};
type DetailRow = Omit<PublicRow, 'variants'> & Pick<PublicProduct, 'description' | 'images' | 'variants'>;

// Keep the public projection independent of seller fields such as SKU and MinIO object keys.
const fields = `p.id, p.name, p.slug, p.brand, p.shop_id AS "shopId", p.created_at AS "createdAt",
  json_build_object('id', c.id, 'name', c.name, 'slug', c.slug) AS category,
  (SELECT i.url FROM product_images i WHERE i.product_id=p.id AND i.position=0) AS image`;
const prices = `'price', v.price::text, 'salePrice', v.sale_price::text`;
const active = `FROM products p JOIN categories c ON c.id=p.category_id WHERE p.status='active'`;
const cards = `SELECT ${fields},
  (SELECT json_agg(json_build_object(${prices})) FROM product_variants v WHERE v.product_id=p.id) AS variants
  ${active}`;

function card(row: PublicRow, shop: ProductCard['shop']): ProductCard {
  return {
    id: row.id, name: row.name, slug: row.slug, brand: row.brand, category: row.category,
    shop, image: row.image, price: representativePrice(row.variants), createdAt: row.createdAt.toISOString()
  };
}

@Controller()
@UseGuards(InternalGuard)
export class PublicCatalog {
  constructor(private readonly db: ServiceDatabase, private readonly approved: ApprovedShops) {}

  @Get('public/categories')
  async categories() {
    return (await this.db.pool.query<Category>('SELECT id, name, slug FROM categories ORDER BY position, name, id')).rows;
  }

  @Get('public/products/:id')
  async detail(@Param('id', ParseUUIDPipe) id: string,
    @Headers('x-request-id') requestId: string): Promise<PublicProduct> {
    const { rows: [row] } = await this.db.pool.query<DetailRow>(
      `SELECT ${fields}, p.description,
        (SELECT json_agg(json_build_object('id', v.id, 'name', v.name, 'attributes', v.attributes,
          ${prices}) ORDER BY v.position, v.id) FROM product_variants v WHERE v.product_id=p.id) AS variants,
        COALESCE((SELECT json_agg(json_build_object('id', i.id, 'url', i.url, 'position', i.position)
          ORDER BY i.position) FROM product_images i WHERE i.product_id=p.id), '[]') AS images
       ${active} AND p.id=$1`, [id]);
    if (!row?.variants?.length) throw new NotFoundException();
    const shop = (await this.approved.lookup([row.shopId], requestId)).get(row.shopId);
    if (!shop) throw new NotFoundException();
    return { ...card(row, shop), description: row.description, images: row.images, variants: row.variants };
  }

  private async visible(rows: PublicRow[], requestId: string) {
    const approved = await this.approved.lookup(rows.map(row => row.shopId), requestId);
    return rows.flatMap(row => {
      const shop = approved.get(row.shopId);
      return shop && row.variants?.length ? [card(row, shop)] : [];
    });
  }

  @Get('internal/inventory-products')
  async stockProducts(@Query() query: unknown) {
    const { after, id } = dto(publicCursor.extend({ id: z.uuid().optional() }), query);
    return (await this.db.pool.query(
      `SELECT p.id, p.shop_id AS "shopId", p.status='active' AS listed,
         ARRAY(SELECT v.id FROM product_variants v WHERE v.product_id=p.id ORDER BY v.id) AS ids
       FROM products p WHERE ($1::uuid IS NULL OR p.id>$1) AND ($2::uuid IS NULL OR p.id=$2)
       ORDER BY p.id LIMIT 100`, [after, id])).rows;
  }

  @Post('internal/cart-variants')
  async cartVariants(@Body() body: unknown, @Headers('x-request-id') requestId: string) {
    const { ids } = dto(publicIds, body);
    const { rows } = await this.db.pool.query(
      `SELECT p.shop_id, p.id AS "productId", p.name, v.sku, v.name AS variant, v.id AS "variantId",
         coalesce(v.sale_price,v.price)::text AS price,
         (SELECT url FROM product_images WHERE product_id=p.id AND position=0) AS image
       FROM product_variants v JOIN products p ON p.id=v.product_id
       WHERE v.id=ANY($1::uuid[]) AND p.status='active'`, [ids]);
    const shops = await this.approved.lookup(rows.map(r => r.shop_id), requestId);
    return rows.flatMap(({ shop_id, ...product }) => {
      const shop = shops.get(shop_id);
      return shop ? [{ ...product, shop }] : [];
    });
  }

  @Post('internal/public-products')
  @HttpCode(200)
  async verify(@Body() body: unknown, @Headers('x-request-id') requestId: string) {
    const { ids } = dto(publicIds, body);
    const { rows } = await this.db.pool.query<PublicRow>(cards + ' AND p.id=ANY($1::uuid[])', [ids]);
    return this.visible(rows, requestId);
  }

  @Get('internal/public-products')
  async scan(@Query() query: unknown, @Headers('x-request-id') requestId: string) {
    const { after } = dto(publicCursor, query);
    const { rows } = await this.db.pool.query<PublicRow>(
      cards + ' AND ($1::uuid IS NULL OR p.id>$1) ORDER BY p.id LIMIT 100', [after]);
    // Advance by the raw Catalog page even when all 100 shops are suspended.
    return { items: await this.visible(rows, requestId), next: rows.length === 100 ? rows[99].id : null };
  }
}
