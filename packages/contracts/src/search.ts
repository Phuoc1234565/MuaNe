import { z } from 'zod';
import { type Category, type Product, vnd } from './commerce';

export const publicIds = z.strictObject({ ids: z.array(z.uuid()).min(1).max(100) });
export const publicCursor = z.strictObject({ after: z.uuid().optional() });
export type ProductCard = {
  id: string; name: string; slug: string; category: Category;
  shop: { id: string; name: string }; brand: string | null;
  price: string; image: string | null; createdAt: string;
};
export type PublicProduct = ProductCard & {
  description: string; images: Product['images'];
  variants: { id: string; name: string; attributes: Record<string, string>; price: string; salePrice: string | null }[];
};
export type SearchPage = { items: ProductCard[]; total: number; page: number; limit: number };

export function representativePrice(variants: { price: string; salePrice: string | null }[]) {
  return variants.map(v => v.salePrice ?? v.price).reduce((a, b) => BigInt(a) <= BigInt(b) ? a : b);
}

const price = z.union([z.literal('0'), vnd]);
const positive = (max: number) => z.string().regex(/^[1-9]\d{0,6}$/).transform(Number).pipe(z.int().max(max));
const keyword = z.string().trim().max(150).regex(/^[^\p{Cc}]*$/u);
export const searchQuery = z.strictObject({
  q: keyword.default(''), categoryId: z.uuid().transform(id => id.toLowerCase()).optional(),
  minPrice: price.optional(), maxPrice: price.optional(),
  sort: z.enum(['relevance', 'newest', 'price_asc', 'price_desc']).default('relevance'),
  page: positive(1000000).default(1), limit: positive(50).default(20)
}).refine(q => !q.minPrice || !q.maxPrice || BigInt(q.minPrice) <= BigInt(q.maxPrice));
export type SearchQuery = z.infer<typeof searchQuery>;
export const suggestQuery = z.strictObject({ q: keyword.min(1) });

// GĐ2 includes a product snapshot. Only its ID is authoritative for a fresh read.
export const productNotice = z.object({
  eventId: z.uuid(), productId: z.uuid(), type: z.enum(['product.created', 'product.updated'])
});
export const searchQueue = 'muane.search.products';
export const failedQueue = 'muane.search.failed';
