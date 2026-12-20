import { z } from 'zod';
import { maxLines, reserve } from './cart';

const id = z.uuid().toLowerCase();
const field = z.string().trim().min(2).max(120);
export const addressInput = z.strictObject({
  receiver: field, phone: z.string().regex(/^0\d{9}$/), province: field, district: field, ward: field, detail: field
});
export const provider = z.enum(['vnpay','momo']);
export const key = z.string().regex(/^[A-Za-z0-9_-]{8,100}$/);
export const selection = z.strictObject({
  ids: z.array(id).min(1).max(maxLines).refine(a => new Set(a).size === a.length).transform(a => a.sort()),
  addressId: id
});
export const checkoutInput = selection.extend({
  method: z.union([provider, z.literal('cod')]), confirmation: z.string().regex(/^[a-f0-9]{64}$/)
});
export const orderAction = z.enum(['cancel','ship','collect','complete','fail','return']);
export const group = z.object({
  checkoutId: id, expiresAt: z.iso.datetime(),
  lines: z.array(reserve.extend({ shopId: id })).min(1).max(maxLines)
    .refine(a => new Set(a.map(l => l.variantId)).size === a.length)
});
export const intent = z.object({
  checkoutId: id, expiresAt: z.iso.datetime(), allocations: z.record(id, z.string().regex(/^[1-9]\d{0,18}$/))
});
export const attemptRequest = intent.extend({ provider, requestKey: key });
export type Intent = z.infer<typeof intent>;
export type Provider = z.infer<typeof provider>;
export type Address = z.infer<typeof addressInput> & { id: string };
export type OrderLine = { variantId: string; productId: string; sku?: string | null; name: string; variant: string;
  image: string | null; price: string; qty: number };
export type ShopQuote = { shopId: string; shopName: string; items: OrderLine[];
  subtotal: string; discount: string; shippingFee: string; total: string };
export type Methods = { fixture: boolean; methods: Provider[] };
export type Preview = Methods & { address: Address; orders: ShopQuote[]; total: string; confirmation: string };
export type PaymentState = {
  provider: Provider; status: string; accepted: boolean; link: string | null; fixture: boolean;
  requestKey: string; refunds: { shopOrderId: string; status: string; amount: string; reason: string }[]
};
export type ShopOrder = ShopQuote & {
  id: string; status: string; cod: string | null; operation: string | null; refundDue: boolean;
  history: { status: string; note: string; at: string }[]
};
export type Checkout = Methods & {
  id: string; createdAt: string; expiresAt: string; address: Address; orders: ShopOrder[]; total: string;
  method: 'cod' | Provider; payment: PaymentState | null; canRetry: boolean
};
