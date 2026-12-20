import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { type Envelope, emit, Poller, ServiceDatabase } from '@muane/nest-common';
import { api, batch, change, intent, inventory, payment, read, type Row, type Order } from './model';

export async function wake(c:PoolClient,e:Envelope) {
  if (e.type.startsWith('inventory.')) {
    await c.query('UPDATE checkouts SET wake_at=now() WHERE id=(SELECT checkout_id FROM orders WHERE id=$1)',[e.orderId]);
  } else await c.query('UPDATE checkouts SET wake_at=now() WHERE id=$1',[e.checkoutId]);
}

export async function commit(c:PoolClient,x:Row,orders:Order[]) {
  await c.query("UPDATE orders SET operation='commit' WHERE id=ANY($1)",[orders.map(o => o.id)]);
  await emit(c,'order.stock_commit_requested',x.id,batch(x,orders));
}

@Injectable()
export class Saga extends Poller {
  constructor(private db:ServiceDatabase) { super(); }

  async work() {
    // Lease separately so one disconnected dependency cannot starve every other checkout.
    const job = (await this.db.pool.query(`UPDATE checkouts SET wake_at=now()+interval '5 seconds'
      WHERE id=(SELECT id FROM checkouts WHERE wake_at<=now() ORDER BY wake_at LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING id`)).rows[0];
    if (!job) return false;
    await this.db.transaction(async c => {
      const x = (await c.query<Row>('SELECT * FROM checkouts WHERE id=$1 FOR UPDATE',[job.id])).rows[0];
      const orders = await read(c,x.id);
      const next = await this.step(c,x,orders);
      await c.query('UPDATE checkouts SET wake_at=$2 WHERE id=$1',[x.id,next]);
    });
    return true;
  }

  private async step(c:PoolClient,x:Row,orders:Order[]) {
    const later = new Date(Date.now()+2500);
    const cod = x.payment_method === 'cod';
    if (orders.every(o => o.status === 'pending')) {
      const state = await inventory(x,orders);
      if (state === 'pending') return later;
      if (state !== 'active' || Date.now() >= x.expires_at.getTime()) {
        if (state !== 'failed') await inventory(x,orders,'release');
        for (const o of orders) await change(c,x,o,'cancelled',state === 'failed' ?
          'Không đủ tồn kho cho cả lượt đặt.' : 'Hết hạn giữ hàng.','order.cancelled');
        return null;
      }
      for (const o of orders) await change(c,x,o,'stock_reserved','Đã giữ đủ hàng.','order.stock_reserved');
      // The worker can always resume cart cleanup from this durable state.
      return new Date();
    }
    if (!x.cart_done && orders.some(o => o.status === 'stock_reserved')) {
      // Cart may have been unavailable for the entire hold. Do not drain an
      // expired cart on recovery or publish a payment request for a closed hold.
      const state = Date.now() >= x.expires_at.getTime() ? 'closed' : await inventory(x,orders);
      if (state === 'active') {
        await api('CART_PORT','/cart/consume',x.id,{ userId:x.user_id,checkoutId:x.id,
          items:orders.flatMap(o => o.items.map(({variantId,qty,generation}) => ({variantId,qty,generation}))) });
        await c.query('UPDATE checkouts SET cart_done=true WHERE id=$1',[x.id]);
      } else if (state !== 'closed') return later;
      if (state === 'closed' || Date.now() >= x.expires_at.getTime()) {
        await inventory(x,orders,'release');
        for (const o of orders) await change(c,x,o,'cancelled','Hết hạn khi đồng bộ giỏ hàng.','order.cancelled');
        return null;
      }
      if (!cod) {
        for (const o of orders) await change(c,x,o,'awaiting_payment','Chờ xác nhận thanh toán.');
        await c.query('UPDATE checkouts SET payment_key=$1::uuid::text WHERE id=$1',[x.id]);
        await emit(c,'payment.requested',x.id,{...intent(x,orders),provider:x.payment_method,requestKey:x.id});
        return later;
      }
    }
    if (!cod && orders.every(o => o.status === 'awaiting_payment')) {
      const committing = orders.every(o => o.operation === 'commit');
      const state = await inventory(x,orders,committing ? 'outcome' : 'status');
      if (committing && state === 'committed') {
        for (const o of orders) await change(c,x,o,'paid','Đã xác nhận thu tiền và chốt kho.','order.paid');
        return null;
      }
      if (state === 'closed' || (!committing && (orders.some(o => o.operation === 'cancel') ||
          Date.now() >= x.expires_at.getTime()))) {
        // Record the decision before any remote side effect, including when a response is lost.
        if (!x.payment_closed) {
          await c.query('UPDATE checkouts SET payment_closed=true WHERE id=$1',[x.id]);
          await c.query("UPDATE orders SET operation='cancel' WHERE checkout_id=$1",[x.id]);
          return new Date();
        }
        await api('PAYMENT_PORT','/internal/cancel',x.id,intent(x,orders));
        await inventory(x,orders,'release');
        for (const o of orders) await change(c,x,o,'cancelled',state === 'closed' ?
          'Không thể chốt kho hoặc hết hạn.' : 'Đã hủy lượt thanh toán.','order.cancelled');
        return null;
      }
      if (!committing && state === 'active' && (await payment(x.id))?.accepted) await commit(c,x,orders);
      return later;
    }
    for (const o of orders) {
      if (o.operation === 'commit') {
        const result = await inventory(x,[o],'outcome');
        if (result === 'committed') await change(c,x,o,'shipping','Đã chốt kho và bàn giao. Chưa thu tiền.','order.shipped');
        else if (result === 'closed') {
          await inventory(x,[o],'release');
          await change(c,x,o,'cancelled','Hết hạn trước bàn giao.','order.cancelled');
        }
      } else if (o.operation === 'return' || (o.operation === 'cancel' && o.status === 'paid')) {
        await inventory(x,[o],'return');
        if (!cod) {
          await api('PAYMENT_PORT','/internal/cancel',x.id,{...intent(x,orders),shopOrderId:o.id});
          await c.query('UPDATE orders SET refund_due=true WHERE id=$1',[o.id]);
        }
        if (o.operation === 'return') await change(c,x,o,'returned','Đã nhận lại hàng và nhập kho.','order.returned');
        else await change(c,x,o,'cancelled','Hủy trước giao, đã yêu cầu hoàn tiền.','order.cancelled');
      } else if (o.status === 'stock_reserved' && (o.operation === 'cancel' || Date.now() >= x.expires_at.getTime())) {
        await inventory(x,[o],'release');
        await change(c,x,o,'cancelled',o.operation ? 'Hủy trước bàn giao.' : 'Hết hạn giữ hàng.','order.cancelled');
      }
    }
    if (orders.some(o => o.operation)) return later;
    return orders.some(o => o.status === 'stock_reserved') ? x.expires_at : null;
  }
}
