import { z } from 'zod';

export const slug = z.string().max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const name = z.string().trim().min(1).max(150);
export const shopApplication = z.strictObject({
  name, slug, description: z.string().trim().max(2000).default(''),
  logoUrl: z.url({ protocol: /^https?$/ }).max(1000).nullable().default(null)
});
export const shop = shopApplication.extend({
  id: z.uuid(), ownerId: z.uuid(), status: z.enum(['pending', 'approved', 'suspended']),
  isMall: z.boolean(), createdAt: z.iso.datetime()
});
export type Shop = z.infer<typeof shop>;
export const grantSeller = z.strictObject({ ownerId: z.uuid() });

export const vnd = z.string().regex(/^[1-9]\d{0,18}$/)
  .refine(value => value.length < 19 || value <= '9223372036854775807');
const variant = z.strictObject({
  id: z.uuid().optional(), name, sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_.-]{0,63}$/),
  attributes: z.record(z.string().max(60), z.string().max(150)).default({}),
  price: vnd, salePrice: vnd.nullable().default(null)
}).refine(({ price, salePrice }) => !salePrice || salePrice.length < price.length ||
  (salePrice.length === price.length && salePrice <= price));
export const maxImages = 8;
export const maxBytes = 5 * 1024 * 1024;
export const imageTypes = ['image/webp', 'image/jpeg', 'image/png'];
export const productInput = z.strictObject({
  name, slug, categoryId: z.uuid(), description: z.string().trim().max(5000),
  brand: z.string().trim().max(100).nullable().default(null),
  status: z.enum(['draft', 'active', 'hidden']).default('draft'),
  variants: z.array(variant).min(1).max(50),
  images: z.array(z.union([z.strictObject({ id: z.uuid() }),
    z.strictObject({ fileIndex: z.int().min(0).max(maxImages - 1) })])).max(maxImages).default([])
}).refine(({ variants }) => new Set(variants.map(v => v.sku)).size === variants.length)
  .refine(({ images }) => new Set(images.map(i => 'id' in i ? i.id : i.fileIndex)).size === images.length);
export type ProductInput = z.infer<typeof productInput>;
export type Product = Omit<ProductInput, 'images' | 'status'> & {
  id: string; shopId: string; updatedAt: string; status: ProductInput['status'] | 'banned';
  images: { id: string; url: string; position: number }[];
};
export const productQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  q: z.string().trim().max(150).default(''),
  status: z.enum(['draft', 'active', 'hidden', 'banned']).optional()
});
export type ProductPage = { items: Product[]; total: number; page: number; limit: number };
export type Category = { id: string; name: string; slug: string };
export const productExchange = 'muane.catalog';
export type ProductEvent = {
  eventId: string; type: 'product.created' | 'product.updated'; occurredAt: string;
  productId: string; shopId: string; product: Product;
};
