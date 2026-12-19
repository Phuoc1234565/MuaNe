import { z } from 'zod';

export const inventoryQueue = 'muane.inventory.products';
export const inventoryExchange = 'muane.inventory';
export const catalogNotice = z.object({
  eventId: z.uuid(), productId: z.uuid(), type: z.enum(['product.created', 'product.updated', 'product.deleted'])
});
export const inventoryProduct = z.object({
  id: z.uuid(), shopId: z.uuid(), listed: z.boolean(), ids: z.array(z.uuid()).max(50)
});

const result = z.strictObject({
  eventId: z.uuid(), occurredAt: z.iso.datetime(), orderId: z.uuid(), variantId: z.uuid()
});
const hold = result.extend({ reservationId: z.uuid(), quantity: z.int().positive() });
export const inventoryEvent = z.discriminatedUnion('type', [
  hold.extend({ type: z.literal('inventory.reserved'), expiresAt: z.iso.datetime() }),
  result.extend({ type: z.literal('inventory.reserve_failed'), quantity: z.int().positive(),
    reason: z.enum(['insufficient_stock', 'already_closed']) }),
  hold.extend({ type: z.literal('inventory.committed') }),
  result.extend({ type: z.literal('inventory.commit_rejected'), reservationId: z.uuid().nullable(),
    reason: z.enum(['expired', 'released', 'not_found']) })
]);
export type InventoryEvent = z.infer<typeof inventoryEvent>;
