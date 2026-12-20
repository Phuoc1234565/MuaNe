import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { emit, ServiceDatabase } from '@muane/nest-common';
import type { z } from 'zod';
import type { Address, CartView, Checkout, checkoutInput, selection, Provider, orderAction } from '@muane/contracts';
import { api,batch,change,fee,intent,methods,owned,payment,price,read,retryable,sha,
  type Row,type Context } from './model';
import { commit } from './saga';

@Injectable()
export class Orders {
  constructor(private db:ServiceDatabase) {}

  async preview(ctx:Context,input:z.infer<typeof selection>) {
    const [addresses,cart] = await Promise.all([
      api<Address[]>('IDENTITY_PORT','/auth/addresses',ctx.rid,undefined,ctx.auth),
      api<CartView & {generations:Record<string,string>}>('CART_PORT','/cart',ctx.rid,undefined,ctx.auth)
    ]);
    const address = addresses.find(a => a.id === input.addressId);
    if (!address) throw new NotFoundException('Không tìm thấy địa chỉ của bạn.');
    const quote = price(cart.items,input.ids);
    const generations = Object.fromEntries(input.ids.map(id => [id,cart.generations[id]]));
    const confirmation = sha({user:ctx.user,address,quote,generations});
    return { ...quote,address,confirmation,generations,...await methods(ctx.rid,quote.total) };
  }

  async create(ctx:Context,input:z.infer<typeof checkoutInput>,key:string) {
    const hash = sha(input);
    const id = await this.db.transaction(async c => {
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[ctx.user]);
      const { rows:[old] } = await c.query('SELECT id,request_hash FROM checkouts WHERE user_id=$1 AND idempotency_key=$2',
        [ctx.user,key]);
      if (old) {
        if (old.request_hash !== hash) throw new ConflictException('Khóa đặt hàng đã dùng cho nội dung khác.');
        return old.id;
      }
      // Check before reading Redis. A previous checkout could finish consuming this
      // cart between a stale preview and a later cart_done check.
      const processing = await c.query(`SELECT 1 FROM checkouts x JOIN orders o ON o.checkout_id=x.id
        JOIN order_items i ON i.order_id=o.id WHERE x.user_id=$1 AND NOT x.cart_done AND o.status<>'cancelled'
        AND i.variant_id=ANY($2) LIMIT 1`,[ctx.user,input.ids]);
      if (processing.rowCount) throw new ConflictException('Giỏ hàng đang được xử lý. Hãy kiểm tra đơn mua.');
      const q = await this.preview(ctx,input);
      if (q.confirmation !== input.confirmation) throw new ConflictException('Giá hoặc giỏ đã đổi. Vui lòng xác nhận lại.');
      if (input.method !== 'cod' && !q.methods.includes(input.method)) throw new ConflictException('Cổng chưa khả dụng.');
      const ttl = Number(process.env.RESERVATION_TTL_SECONDS ?? 900);
      const x = (await c.query<Row>(`INSERT INTO checkouts(user_id,idempotency_key,total_amount,shipping_fee,
        payment_method,address_snapshot,request_hash,expires_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,date_trunc('milliseconds',clock_timestamp())+$8*interval '1 second') RETURNING *`,
      [ctx.user,key,q.total,fee*BigInt(q.orders.length),input.method,q.address,hash,ttl])).rows[0];
      for (const shop of q.orders) {
        const { rows:[o] } = await c.query(`INSERT INTO orders(checkout_id,user_id,shop_id,shop_name,subtotal,
          shipping_fee,total,cod_collection_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [x.id,ctx.user,shop.shopId,shop.shopName,shop.subtotal,shop.shippingFee,shop.total,input.method==='cod'?'uncollected':null]);
        await c.query("INSERT INTO order_status_history(order_id,to_status,note) VALUES ($1,'pending','Đang giữ hàng.')",[o.id]);
        for (const l of shop.items) await c.query(`INSERT INTO order_items(order_id,product_id,variant_id,product_name,
          variant_name,image_url,unit_price,quantity,generation,sku) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [o.id,l.productId,l.variantId,l.name,l.variant,l.image,l.price,l.qty,q.generations[l.variantId],l.sku]);
      }
      await emit(c,'order.created',x.id,batch(x,await read(c,x.id)));
      return x.id;
    });
    return {id};
  }

  async list(owner:string, seller:boolean, id?:string) {
    const {rows} = await this.db.pool.query<Row>(`SELECT x.* FROM checkouts x WHERE
      ${seller ? 'EXISTS(SELECT 1 FROM orders o WHERE o.checkout_id=x.id AND o.shop_id=$1)' : 'x.user_id=$1'}
      AND ($2::uuid IS NULL OR x.id=$2) ORDER BY created_at DESC LIMIT 100`,[owner,id]);
    if (id && !rows.length) throw new NotFoundException();
    const result:Checkout[] = [];
    for (const x of rows) {
      const orders = await this.db.transaction(c => read(c,x.id,seller ? owner : undefined));
      const online = x.payment_method !== 'cod';
      const p = online && !seller ? await payment(x.id).catch(() => null) : null;
      const canRetry = !seller && await retryable(x,orders,p);
      const options = canRetry ? await methods(x.id,x.total_amount) : { fixture:!!p?.fixture,methods:[] };
      const display = p && p.requestKey !== x.payment_key && !p.accepted ? null : p;
      if (display && (x.payment_closed || !orders.every(o => o.status==='awaiting_payment' && !o.operation))) display.link=null;
      result.push({ id:x.id,address:x.address_snapshot,createdAt:x.created_at.toISOString(),expiresAt:x.expires_at.toISOString(),
        method:x.payment_method,total:seller ? orders[0].total : x.total_amount,
        orders:orders.map(o => ({...o,
          operation:!x.cart_done && o.status==='stock_reserved' ? 'sync' : o.operation,items:o.items.map(i => ({...i,generation:undefined}))})),
        payment:display,canRetry,...options });
    }
    return id ? result[0] : result;
  }

  async retry(user:string,id:string,provider:Provider,key:string) {
    return this.db.transaction(async c => {
      const x = await owned(c,id,user);
      const old = (await c.query('SELECT provider FROM retry_requests WHERE checkout_id=$1 AND request_key=$2',[id,key])).rows[0];
      if (old && old.provider===provider) return {id};
      const orders = await read(c,id);
      if (old || key===x.id || x.payment_method==='cod' || !(await retryable(x,orders,await payment(id))) ||
        !(await methods(id,x.total_amount)).methods.includes(provider)) throw new ConflictException('Chưa thể thử lại giao dịch.');
      await c.query('INSERT INTO retry_requests VALUES ($1,$2,$3)',[id,key,provider]);
      await c.query('UPDATE checkouts SET payment_key=$2,wake_at=now() WHERE id=$1',[id,key]);
      await emit(c,'payment.requested',id,{ ...intent(x,orders),provider,requestKey:key });
      return {id};
    });
  }

  async action(owner:string,seller:boolean,id:string,action:z.infer<typeof orderAction>) {
    if (!seller && action!=='cancel') throw new ForbiddenException();
    return this.db.transaction(async c => {
      const x = (await c.query<Row>(`SELECT x.* FROM checkouts x JOIN orders o ON o.checkout_id=x.id
        WHERE o.id=$1 AND ${seller ? 'o.shop_id' : 'o.user_id'}=$2 FOR UPDATE OF x`,[id,owner])).rows[0];
      if (!x) throw new NotFoundException();
      const orders = await read(c,x.id);
      const o = orders.find(r => r.id===id.toLowerCase())!;
      const done = {cancel:'cancelled',ship:'shipping',collect:'completed',complete:'completed',fail:'delivery_failed',return:'returned'};
      const op = {cancel:'cancel',ship:'commit',return:'return',collect:'',complete:'',fail:''}[action];
      const reply = {id:x.id};
      if ((action==='collect' && !o.cod) || (action==='complete' && o.cod)) throw new ConflictException();
      if (o.status===done[action] || (op && o.operation===op) ||
        (action==='ship' && ['completed','delivery_failed','returned'].includes(o.status))) return reply;
      if (o.operation || !x.cart_done) throw new ConflictException('Đang đối soát, vui lòng đợi.');
      if (action==='cancel' && o.status==='awaiting_payment') {
        if (seller || orders.some(r => r.operation)) throw new ConflictException('Chờ đối soát toàn bộ giao dịch.');
        await c.query("UPDATE orders SET operation='cancel' WHERE checkout_id=$1",[x.id]);
      } else if ((action==='cancel' && ['stock_reserved','paid'].includes(o.status)) ||
        (action==='return' && o.status==='delivery_failed')) {
        await c.query('UPDATE orders SET operation=$2 WHERE id=$1',[id,op]);
      } else if (action==='ship' && o.status==='stock_reserved' && x.expires_at.getTime()>Date.now()) {
        await commit(c,x,[o]);
      } else if (action==='ship' && o.status==='paid') {
        await change(c,x,o,'shipping','Đã bàn giao hàng.','order.shipped');
      } else if (action==='collect' && o.status==='shipping' && o.cod==='uncollected') {
        await change(c,x,o,'completed','Đã xác nhận thu COD.','order.cod_collected','collected');
      } else if (action==='complete' && o.status==='shipping' && !o.cod) {
        await change(c,x,o,'completed','Đã giao hàng.','order.completed');
      } else if (action==='fail' && o.status==='shipping') {
        await change(c,x,o,'delivery_failed','Giao thất bại, chờ nhận hàng hoàn.','order.delivery_failed',o.cod?'failed':null);
      } else throw new ConflictException('Trạng thái đơn không cho phép thao tác này.');
      await c.query('UPDATE checkouts SET wake_at=now() WHERE id=$1',[x.id]);
      return reply;
    });
  }
}
