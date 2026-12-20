import { z } from 'zod';
import { vnd } from './commerce';

export const maxQuantity = 99;
export const maxLines = 100;
export const maxRestock = 1_000_000;
const id = z.uuid().toLowerCase();
const quantity = z.int().positive().max(maxQuantity);
export const cartLine = z.strictObject({ variantId: id, qty: quantity });
export const cartLines = z.array(cartLine).max(maxLines)
  .refine(items => new Set(items.map(i => i.variantId)).size === items.length);
export const quote = z.strictObject({ items: cartLines });
export const merge = quote.extend({ mergeId: id });
export const removeLine = cartLine.pick({ variantId: true });
export const restock = removeLine.extend({ operationId: id, quantity: z.int().positive().max(maxRestock) });
export const reference = removeLine.extend({ orderId: id });
export const reserve = reference.extend({ quantity });
export const variantInfo = z.strictObject({
  variantId: id, productId: id, sku: z.string().min(1), name: z.string(), variant: z.string(), image: z.string().nullable(),
  price: vnd, shop: z.strictObject({ id, name: z.string() })
});
export const stock = z.strictObject({
  variantId: id, onHand: z.int().nonnegative(), reserved: z.int().nonnegative(), available: z.int().nonnegative()
});
export const availability = stock.pick({ variantId: true, available: true });
export type Stock = z.infer<typeof stock>;
export type CartLine = z.infer<typeof cartLine>;
export type CartItem = CartLine & {
  product: z.infer<typeof variantInfo> | null;
  available: number | null;
  status: 'ok' | 'hidden' | 'out' | 'short' | 'unavailable';
};
export type CartView = { items: CartItem[]; subtotal: string; limited: string[]; replayed: boolean };
