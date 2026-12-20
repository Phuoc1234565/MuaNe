import { createHash } from 'node:crypto';
import { ConflictException, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { Address, CartView, Methods, PaymentState, Provider, ShopOrder, ShopQuote, OrderLine } from '@muane/contracts';
import { emit, internal } from '@muane/nest-common';

export type Context = { user: string; auth: string; rid: string };
export type Row = {
  id: string; user_id: string; payment_method: Provider | 'cod'; total_amount: string; address_snapshot: Address;
  created_at: Date; expires_at: Date; payment_key: string | null; payment_closed: boolean; cart_done: boolean
};
export type Order = Omit<ShopOrder,'items'> & { items: (OrderLine & {generation:string})[] };
export const sha = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
export const fee = 20000n;
export function price(items: CartView['items'], ids: string[]) {
  const shops = new Map<string,ShopQuote>();
  for (const id of ids) {
    const line = items.find(i => i.variantId === id);
    const p = line?.product;
    if (!p || line?.status !== 'ok') throw new ConflictException('Hàng đã thay đổi hoặc không đủ tồn. Vui lòng kiểm tra giỏ.');
    const group = shops.get(p.shop.id) ?? { shopId:p.shop.id, shopName:p.shop.name, items:[] as OrderLine[],
      subtotal:'0', shippingFee:String(fee), discount:'0', total:'0' };
    const { productId,variantId,sku,name,variant,image,price } = p;
    if (!sku) throw new ConflictException('Thiếu mã SKU. Vui lòng kiểm tra lại giỏ hàng.');
    group.items.push({ productId,variantId,sku,name,variant,image,price,qty:line.qty });
    group.subtotal = String(BigInt(group.subtotal)+BigInt(price)*BigInt(line.qty));
    group.total = String(BigInt(group.subtotal)+fee);
    shops.set(p.shop.id,group);
  }
  const orders = [...shops.values()];
  const total = orders.reduce((n,o) => n+BigInt(o.total),0n);
  if (total > 9223372036854775807n) throw new ConflictException('Tổng tiền vượt giới hạn lưu trữ.');
  return { orders, total:String(total) };
}

export async function api<T>(port: Parameters<typeof internal>[0], path: string, rid: string, body?: unknown, auth=''):Promise<T> {
  const response = await internal(port,path,rid,auth,body === undefined ? {} : {
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
  });
  return response.json();
}
export async function methods(rid:string, total:string):Promise<Methods> {
  const options = await api<Methods & { limits:Record<Provider,string> }>('PAYMENT_PORT','/internal/methods',rid)
    .catch(() => null);
  return {fixture:!!options?.fixture,methods:options?.methods.filter(k => BigInt(total)<=BigInt(options.limits[k])) ?? []};
}
export async function payment(id:string) {
  return (await api<{payment:PaymentState|null}>('PAYMENT_PORT','/internal/payments/'+id,id)).payment;
}
export async function read(c:PoolClient, id:string, shopId?:string) {
  const { rows } = await c.query<Order>(`SELECT o.id,o.shop_id AS "shopId",o.shop_name AS "shopName",o.status,
    o.subtotal,o.discount,o.shipping_fee AS "shippingFee",o.total,o.cod_collection_status AS cod,o.operation,
    o.refund_due AS "refundDue",
    (SELECT json_agg(json_build_object('variantId',variant_id,'productId',product_id,'name',product_name,
      'variant',variant_name,'sku',sku,'image',image_url,'price',unit_price::text,'qty',quantity,'generation',generation)
      ORDER BY variant_id) FROM order_items WHERE order_id=o.id) AS items,
    (SELECT json_agg(json_build_object('status',to_status,'note',note,'at',created_at) ORDER BY created_at)
      FROM order_status_history WHERE order_id=o.id) AS history
    FROM orders o WHERE checkout_id=$1 AND ($2::uuid IS NULL OR o.shop_id=$2) ORDER BY o.shop_name,o.id`,[id,shopId]);
  return rows;
}
export async function owned(c:PoolClient, id:string, user:string) {
  const x = (await c.query<Row>('SELECT * FROM checkouts WHERE id=$1 AND user_id=$2 FOR UPDATE',[id,user])).rows[0];
  if (!x) throw new NotFoundException();
  return x;
}
export const batch = (x:Row,orders:Order[]) => ({
  checkoutId:x.id, expiresAt:x.expires_at.toISOString(), lines:orders.flatMap(o => o.items.map(i =>
    ({ orderId:o.id,variantId:i.variantId,shopId:o.shopId,quantity:i.qty })))
});
export const intent = (x:Row,orders:Order[]) => ({
  checkoutId:x.id,expiresAt:x.expires_at.toISOString(),allocations:Object.fromEntries(orders.map(o => [o.id,o.total]))
});
export async function inventory(x:Row,orders:Order[], action='status') {
  return (await api<{state:string}>('INVENTORY_PORT','/internal/group',x.id,{ ...batch(x,orders),action })).state;
}
export async function change(c:PoolClient,x:Row,o:Order,status:string,note:string,event?:string,cod=o.cod) {
  const changed = await c.query(`UPDATE orders SET status=$2::order_status,operation=NULL,cod_collection_status=$3,
    cancel_reason=CASE WHEN $2::order_status='cancelled' THEN $4 ELSE cancel_reason END,updated_at=clock_timestamp()
    WHERE id=$1 AND status=$5`,[o.id,status,cod,note,o.status]);
  if (!changed.rowCount) throw new ConflictException();
  await c.query(`INSERT INTO order_status_history(order_id,from_status,to_status,note,created_at)
    VALUES ($1,$2,$3,$4,clock_timestamp())`,[o.id,o.status,status,note]);
  if (event) await emit(c,event,x.id,{orderId:o.id});
  o.operation=null;
  o.status=status;
  o.cod=cod;
}
export async function retryable(x:Row,orders:Order[],p:PaymentState|null) {
  return p?.status === 'failed' && p.requestKey === x.payment_key && !x.payment_closed &&
    x.expires_at.getTime()>Date.now() && orders.every(o => o.status === 'awaiting_payment' && !o.operation) &&
    await inventory(x,orders) === 'active';
}
