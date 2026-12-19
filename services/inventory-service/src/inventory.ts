import { ConflictException, Injectable, NotFoundException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { ServiceDatabase } from '@muane/nest-common';
import { randomUUID } from 'node:crypto';
import { inventoryEvent, type InventoryEvent, type Stock } from '@muane/contracts';

type Ref = { orderId: string; variantId: string };
type Hold = Ref & { id: string; quantity: number; status: 'active' | 'committed' | 'released' | 'expired'; expiresAt: Date };
const fields = `id, order_id AS "orderId", variant_id AS "variantId", quantity, status, expires_at AS "expiresAt"`;

export function ttlSeconds(value = '900') {
  const ttl = Number(value);
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > 86400) throw new Error('Invalid reservation TTL');
  return ttl;
}

// Serialize duplicate keys, including first use when there is no row to lock yet.
async function lock(client: PoolClient, key: string) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [key]);
}

@Injectable()
export class Inventory {
  private readonly ttl = ttlSeconds(process.env.RESERVATION_TTL_SECONDS);
  constructor(private readonly db: ServiceDatabase) {}

  async stocks(ids: string[]): Promise<Stock[]> {
    return (await this.db.pool.query<Stock>(
      `SELECT v AS "variantId", coalesce(on_hand,0) AS "onHand", coalesce(reserved,0) AS reserved,
         coalesce(on_hand-reserved,0) AS available
       FROM unnest($1::uuid[]) v LEFT JOIN stocks s ON s.variant_id=v`, [ids])).rows;
  }

  restock(owner: { shopId: string; productId: string; listed: boolean }, input: { variantId: string; quantity: number; operationId: string }) {
    const { variantId, quantity, operationId } = input;
    return this.db.transaction(async client => {
      await lock(client, operationId);
      const { rows: [old] } = await client.query(
        "SELECT id, variant_id, delta FROM stock_movements WHERE reason='restock' AND ref_id=$1", [operationId]);
      if (old) {
        if (old.variant_id !== variantId || old.delta !== quantity) throw new ConflictException('Mã nhập kho đã dùng.');
        return { movementId: old.id };
      }
      const added = await client.query(
        `INSERT INTO stocks (variant_id,shop_id,on_hand,product_id,listed) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (variant_id) DO UPDATE SET on_hand=stocks.on_hand+excluded.on_hand
         WHERE stocks.shop_id=excluded.shop_id AND stocks.on_hand <= 2147483647-excluded.on_hand`,
        [variantId, owner.shopId, quantity, owner.productId, owner.listed]);
      if (!added.rowCount) throw new ConflictException('Không thể tăng tồn kho cho mã này.');
      const { rows: [movement] } = await client.query(
        `INSERT INTO stock_movements (variant_id,delta,reason,ref_id) VALUES ($1,$2,'restock',$3) RETURNING id`,
        [variantId, quantity, operationId]);
      return { movementId: movement.id };
    });
  }

  // The outbox doubles as an immutable result log, including failed attempts.
  private async result(ref: Ref, phase: 'reserve' | 'commit', requestId: string,
    run: (client: PoolClient) => Promise<InventoryEvent>) {
    const { orderId, variantId } = ref;
    const event = await this.db.transaction(async client => {
      await lock(client, orderId + ':' + variantId);
      const { rows: [old] } = await client.query(
        'SELECT payload FROM outbox_events WHERE aggregate_id=$1 AND variant_id=$2 AND phase=$3',
        [orderId, variantId, phase]);
      if (old) {
        if ('quantity' in ref && old.payload.quantity !== ref.quantity) throw new ConflictException('Khác số lượng đã giữ.');
        return inventoryEvent.parse(old.payload);
      }
      const result = inventoryEvent.parse(await run(client));
      await client.query(
        `INSERT INTO outbox_events (id,aggregate_id,variant_id,phase,type,payload,correlation_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`, [result.eventId, orderId, variantId, phase, result.type, result, requestId]);
      return result;
    });
    // Report the business failure only after persisting the result and any lazy expiry.
    if (event.type === 'inventory.reserve_failed' || event.type === 'inventory.commit_rejected') {
      throw new ConflictException(event);
    }
    return event;
  }

  reserve(input: Ref & { quantity: number }, requestId: string) {
    const { orderId, variantId, quantity } = input;
    return this.result(input, 'reserve', requestId, async client => {
      const base = { ...input, eventId: randomUUID(), occurredAt: new Date().toISOString() };
      const closed = await client.query(
        "SELECT 1 FROM outbox_events WHERE aggregate_id=$1 AND variant_id=$2 AND phase='commit'", [orderId, variantId]);
      if (closed.rowCount) return { ...base, type: 'inventory.reserve_failed', reason: 'already_closed' };
      const held = await client.query(
        'UPDATE stocks SET reserved=reserved+$2 WHERE variant_id=$1 AND listed AND on_hand-reserved >= $2',
        [variantId, quantity]);
      if (!held.rowCount) return { ...base, type: 'inventory.reserve_failed', reason: 'insufficient_stock' };
      const { rows: [hold] } = await client.query<Hold>(
        `INSERT INTO reservations (order_id,variant_id,quantity,expires_at)
         VALUES ($1,$2,$3,clock_timestamp()+$4 * interval '1 second') RETURNING ${fields}`,
        [orderId, variantId, quantity, this.ttl]);
      return { ...base, type: 'inventory.reserved', reservationId: hold.id, expiresAt: hold.expiresAt.toISOString() };
    });
  }

  private async finish(client: PoolClient, { orderId, variantId }: Ref, target: 'committed' | 'released') {
    const { rows: [current] } = await client.query<Hold>(
      `SELECT ${fields} FROM reservations WHERE order_id=$1 AND variant_id=$2 FOR UPDATE`, [orderId, variantId]);
    return current?.status === 'active' ? this.transition(client, current, target) : current;
  }

  commit(ref: Ref, requestId: string) {
    return this.result(ref, 'commit', requestId, async client => {
      const hold = await this.finish(client, ref, 'committed');
      const base = { ...ref, eventId: randomUUID(), occurredAt: new Date().toISOString() };
      if (hold?.status === 'committed') return { ...base, type: 'inventory.committed',
        reservationId: hold.id, quantity: hold.quantity };
      return { ...base, type: 'inventory.commit_rejected', reservationId: hold?.id ?? null,
        reason: !hold ? 'not_found' : hold.status === 'expired' ? 'expired' : 'released' };
    });
  }

  async release(ref: Ref) {
    const hold = await this.db.transaction(client => this.finish(client, ref, 'released'));
    if (!hold) throw new NotFoundException('Không có lượt giữ hàng.');
    if (hold.status !== 'released') throw new ConflictException('Lượt giữ hàng đã kết thúc.');
    return hold;
  }

  private async transition(client: PoolClient, current: Hold, target: Hold['status']) {
    const { rows: [hold] } = await client.query<Hold>(
      `UPDATE reservations SET status=CASE WHEN expires_at <= clock_timestamp() THEN 'expired'
          ELSE $2::reservation_status END WHERE id=$1 AND status='active' RETURNING ${fields}`,
      [current.id, target]);
    const paid = hold.status === 'committed';
    await client.query('UPDATE stocks SET reserved=reserved-$2, on_hand=on_hand-$3 WHERE variant_id=$1',
      [hold.variantId, hold.quantity, paid ? hold.quantity : 0]);
    if (paid) await client.query(
      `INSERT INTO stock_movements (variant_id,delta,reason,ref_id) VALUES ($1,$2,'order_paid',$3)`,
      [hold.variantId, -hold.quantity, hold.id]);
    return hold;
  }

  expireOne() {
    return this.db.transaction(async client => {
      const { rows: [hold] } = await client.query<Hold>(
        `SELECT ${fields} FROM reservations WHERE status='active' AND expires_at <= statement_timestamp()
         ORDER BY expires_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`);
      if (!hold) return false;
      await this.transition(client, hold, 'expired');
      return true;
    });
  }
}

@Injectable()
export class ExpiryWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private stopped = false;
  constructor(private readonly inventory: Inventory) {}

  onModuleInit() { void this.tick(); }
  onModuleDestroy() { this.stopped = true; clearTimeout(this.timer); }

  private async tick() {
    let more = false;
    try { more = await this.inventory.expireOne(); }
    catch { console.warn('Inventory expiry retry'); }
    if (!this.stopped) this.timer = setTimeout(() => void this.tick(), more ? 0 : 1000);
  }
}
