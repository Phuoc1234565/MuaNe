import { randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { type Product, type ProductEvent, type ProductInput, productQuery } from '@muane/contracts';
import { ServiceDatabase, dto } from '@muane/nest-common';
import { Media, decode, type Upload } from './media';

// Cast money to text before PostgreSQL constructs JSON, including for the event snapshot.
const projection = `p.id, p.shop_id AS "shopId", p.category_id AS "categoryId", p.name, p.slug,
  p.description, p.brand, p.status, p.updated_at AS "updatedAt",
  (SELECT json_agg(json_build_object('id', v.id, 'name', v.name, 'sku', v.sku,
    'attributes', v.attributes, 'price', v.price::text, 'salePrice', v.sale_price::text) ORDER BY v.position)
    FROM product_variants v WHERE v.product_id=p.id) AS variants,
  COALESCE((SELECT json_agg(json_build_object('id', i.id, 'url', i.url, 'position', i.position)
    ORDER BY i.position) FROM product_images i WHERE i.product_id=p.id), '[]') AS images`;

async function saveVariants(client: PoolClient, productId: string, variants: ProductInput['variants']) {
  const ids = variants.flatMap(v => v.id ? [v.id] : []);
  if (new Set(ids).size !== ids.length) throw new BadRequestException('Biến thể trùng nhau.');
  await client.query('DELETE FROM product_variants WHERE product_id=$1 AND NOT (id=ANY($2::uuid[]))',
    [productId, ids]);
  for (const [position, item] of variants.entries()) {
    const params = [productId, item.sku, item.name, item.attributes, item.price, item.salePrice, position];
    if (item.id) {
      const result = await client.query(
        `UPDATE product_variants SET sku=$2, name=$3, attributes=$4, price=$5, sale_price=$6, position=$7
         WHERE product_id=$1 AND id=$8`, [...params, item.id]);
      if (!result.rowCount) throw new BadRequestException('Biến thể không thuộc sản phẩm.');
    } else {
      await client.query(
        `INSERT INTO product_variants(product_id,sku,name,attributes,price,sale_price,position)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`, params);
    }
  }
  await client.query('SET CONSTRAINTS product_variants_sku_key IMMEDIATE');
}

@Injectable()
export class Products {
  constructor(private readonly db: ServiceDatabase, private readonly media: Media) {}

  async list(shopId: string, query: unknown) {
    const { page, limit, q, status } = dto(productQuery, query);
    const filter = `FROM products p WHERE shop_id=$1 AND ($2::product_status IS NULL OR status=$2)
      AND (strpos(lower(p.name),lower($3))>0 OR EXISTS
        (SELECT FROM product_variants v WHERE v.product_id=p.id AND strpos(v.sku,upper($3))>0))`;
    const params = [shopId, status, q];
    const count = await this.db.pool.query('SELECT COUNT(*)::int AS total ' + filter, params);
    const items = await this.db.pool.query<Product>(
      `SELECT ${projection} ${filter} ORDER BY updated_at DESC, p.id LIMIT $4 OFFSET $5`,
      [...params, limit, (page - 1) * limit]);
    return { items: items.rows, total: count.rows[0].total, page, limit };
  }

  async save(shopId: string, id: string | undefined, input: ProductInput, files: Upload[], requestId: string) {
    const uploaded: string[] = [];
    const removed: string[] = [];
    const productId = id ?? randomUUID();
    try {
      const result = await this.db.transaction(async client => {
        if (id) {
          const locked = await client.query(
            'SELECT status FROM products WHERE id=$1 AND shop_id=$2 FOR UPDATE', [id, shopId]);
          if (!locked.rowCount) throw new NotFoundException('Không tìm thấy sản phẩm.');
          if (locked.rows[0].status === 'banned') throw new ForbiddenException();
        }
        if (!(await client.query('SELECT FROM categories WHERE id=$1', [input.categoryId])).rowCount) {
          throw new BadRequestException('Danh mục không tồn tại.');
        }
        const params = [productId, shopId, input.categoryId, input.name, input.slug,
          input.description, input.brand, input.status];
        await client.query(id ?
          `UPDATE products SET category_id=$3,name=$4,slug=$5,description=$6,brand=$7,status=$8,
           updated_at=clock_timestamp() WHERE id=$1 AND shop_id=$2` :
          `INSERT INTO products(id,shop_id,category_id,name,slug,description,brand,status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, params);
        await saveVariants(client, productId, input.variants);

        const keep = input.images.flatMap(image => 'id' in image ? [image.id] : []);
        if (keep.length + files.length !== input.images.length) throw new BadRequestException('Thiếu hoặc thừa ảnh.');
        const deleted = await client.query(
          'DELETE FROM product_images WHERE product_id=$1 AND NOT (id=ANY($2::uuid[])) RETURNING object_key',
          [productId, keep]);
        removed.push(...deleted.rows.map(row => row.object_key));
        for (const [position, image] of input.images.entries()) {
          if ('id' in image) {
            const existing = await client.query(
              'UPDATE product_images SET position=$3 WHERE product_id=$1 AND id=$2', [productId, image.id, position]);
            if (!existing.rowCount) throw new BadRequestException('Ảnh không thuộc sản phẩm.');
          } else {
            const imageId = randomUUID();
            const key = shopId + '/' + productId + '/' + imageId + '.webp';
            const bytes = await decode(files[image.fileIndex]);
            await this.media.put(key, bytes);
            uploaded.push(key);
            await client.query(
              'INSERT INTO product_images(id,product_id,url,object_key,position) VALUES ($1,$2,$3,$4,$5)',
              [imageId, productId, '/media/' + imageId, key, position]);
          }
        }
        const product = (await client.query<Product>(
          'SELECT ' + projection + ' FROM products p WHERE p.id=$1', [productId])).rows[0];
        const event: ProductEvent = {
          eventId: randomUUID(), type: id ? 'product.updated' : 'product.created',
          occurredAt: new Date().toISOString(), productId, shopId, product
        };
        await client.query(
          'INSERT INTO outbox_events(id,aggregate_id,type,payload,correlation_id) VALUES ($1,$2,$3,$4,$5)',
          [event.eventId, productId, event.type, event, requestId]);
        return product;
      });
      await this.media.remove(removed);
      return result;
    } catch (error) {
      // A lost COMMIT response can be ambiguous. Only collect confirmed unreferenced objects.
      if (uploaded.length) {
        const orphaned = await this.db.pool.query(
          'SELECT key FROM unnest($1::text[]) AS key WHERE NOT EXISTS (SELECT FROM product_images WHERE object_key=key)',
          [uploaded]).catch(() => null);
        if (orphaned) await this.media.remove(orphaned.rows.map(row => row.key));
      }
      throw error;
    }
  }
}
