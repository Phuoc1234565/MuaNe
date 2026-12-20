import { randomUUID } from 'node:crypto';
import { Injectable, ConflictException } from '@nestjs/common';
import { group, inventoryEvent } from '@muane/contracts';
import { ServiceDatabase, type Envelope } from '@muane/nest-common';
import type { PoolClient } from 'pg';
import type { z } from 'zod';

type Batch = z.infer<typeof group>;
type Receipt = {
  aggregate_id: string; variant_id: string; correlation_id: string | null;
  quantity: number; shop_id: string | null; type: string;
};

// Matching a row count alone lets an unrelated checkout reuse another order's holds.
function verifyReceipts(batch: Batch, rows: Receipt[]) {
  if (rows.length !== batch.lines.length || !rows.every(r => r.correlation_id === batch.checkoutId &&
    batch.lines.some(l => l.orderId === r.aggregate_id && l.variantId === r.variant_id &&
      l.quantity === r.quantity && (r.type === 'inventory.reserve_failed' || l.shopId === r.shop_id)))) {
    throw new ConflictException();
  }
}

@Injectable()
export class Groups {
  constructor(private db: ServiceDatabase) {}

  // One command per checkout (COD handoff per shop). Serialize with the GĐ4 single-SKU operations.
  async command(c: PoolClient, event: Envelope) {
    const batch = group.parse(event);
    const { lines, expiresAt, checkoutId } = batch;
    const reserve = event.type === 'order.created';
    if (!reserve && event.type !== 'order.stock_commit_requested') throw new ConflictException();
    const phase = reserve ? 'reserve' : 'commit';
    lines.sort((a,b) => a.variantId.localeCompare(b.variantId));
    for (const l of lines) await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
      [l.orderId + ':' + l.variantId]);
    const previous = await c.query<Receipt & { committed: boolean }>(`SELECT e.aggregate_id, e.variant_id,
      e.correlation_id, e.type, (e.payload->>'quantity')::int AS quantity, s.shop_id, x.id IS NOT NULL AS committed
      FROM outbox_events e LEFT JOIN stocks s ON s.variant_id=e.variant_id
      LEFT JOIN outbox_events x ON x.aggregate_id=e.aggregate_id AND x.variant_id=e.variant_id AND x.phase='commit'
      WHERE e.aggregate_id=ANY($1) AND e.phase='reserve'`, [lines.map(l => l.orderId)]);
    // An early commit must never leave a permanent rejection before a reservation exists.
    if (!reserve || previous.rowCount) {
      verifyReceipts(batch,previous.rows);
      if (reserve || previous.rows.every(r => r.committed)) return;
      if (previous.rows.some(r => r.committed || r.type !== 'inventory.reserved')) throw new ConflictException();
    }
    await c.query('SAVEPOINT batch');
    const ids: string[] = [];
    for (const { orderId, variantId, quantity, shopId } of lines) {
      if (reserve) {
        const stock = await c.query(`UPDATE stocks SET reserved=reserved+$2 WHERE variant_id=$1 AND shop_id=$3
          AND listed AND on_hand-reserved >= $2 AND clock_timestamp() < $4::timestamptz`,
        [variantId, quantity, shopId, expiresAt]);
        if (!stock.rowCount) break;
        const hold = await c.query(`INSERT INTO reservations(order_id,variant_id,quantity,expires_at)
          VALUES ($1,$2,$3,$4) RETURNING id`, [orderId,variantId,quantity,expiresAt]);
        ids.push(hold.rows[0].id);
      } else {
        const hold = await c.query(`UPDATE reservations SET status='committed' WHERE order_id=$1 AND variant_id=$2
          AND quantity=$3 AND status='active' AND expires_at>clock_timestamp() RETURNING id`, [orderId,variantId,quantity]);
        if (!hold.rowCount) break;
        ids.push(hold.rows[0].id);
        await c.query('UPDATE stocks SET on_hand=on_hand-$2,reserved=reserved-$2 WHERE variant_id=$1',[variantId,quantity]);
        await c.query("INSERT INTO stock_movements(variant_id,delta,reason,ref_id) VALUES ($1,-$2::int,'order_paid',$3)",
          [variantId,quantity,hold.rows[0].id]);
      }
    }
    const ok = ids.length === lines.length;
    if (!ok) await c.query('ROLLBACK TO SAVEPOINT batch');
    for (const [i, { orderId, variantId, quantity }] of lines.entries()) {
      const base = { eventId: randomUUID(), occurredAt: new Date().toISOString(), orderId, variantId };
      const result = inventoryEvent.parse(reserve
        ? ok ? { ...base, type: 'inventory.reserved', reservationId: ids[i], expiresAt, quantity }
          : { ...base, type: 'inventory.reserve_failed', reason: 'insufficient_stock', quantity }
        : ok ? { ...base, type: 'inventory.committed', reservationId: ids[i], quantity }
          : { ...base, type: 'inventory.commit_rejected', reason: 'expired', reservationId: null });
      await c.query(`INSERT INTO outbox_events(id,aggregate_id,variant_id,phase,type,payload,correlation_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`, [result.eventId,orderId,variantId,phase,result.type,result,checkoutId]);
    }
  }

  inspect(batch: Batch, action: 'status' | 'outcome' | 'release' | 'return') {
    return this.db.transaction(async c => {
      const { rows } = await c.query(`SELECT e.aggregate_id, e.variant_id, e.correlation_id, e.type, r.id, r.status,
        COALESCE(r.quantity,(e.payload->>'quantity')::int) AS quantity, s.shop_id,
        r.expires_at>clock_timestamp() AS live, x.type AS result FROM outbox_events e
        LEFT JOIN stocks s ON s.variant_id=e.variant_id
        LEFT JOIN reservations r ON r.order_id=e.aggregate_id AND r.variant_id=e.variant_id
        LEFT JOIN outbox_events x ON x.aggregate_id=e.aggregate_id AND x.variant_id=e.variant_id AND x.phase='commit'
        WHERE e.phase='reserve' AND e.aggregate_id=ANY($1) ORDER BY e.variant_id`, [batch.lines.map(l => l.orderId)]);
      if (!rows.length) return { state: 'pending' };
      verifyReceipts(batch,rows);
      if (rows.every(r => r.type === 'inventory.reserve_failed')) return { state: 'failed' };
      // An expired timestamp alone cannot resolve an in-flight commit. Wait for its durable receipt.
      if (action === 'outcome' && rows.some(r => !r.result)) return { state: 'pending' };
      if (action === 'release') {
        for (const row of rows) {
          const changed = await c.query(`UPDATE reservations SET status='released'
            WHERE id=$1 AND status='active'`, [row.id]);
          if (changed.rowCount) await c.query('UPDATE stocks SET reserved=reserved-$2 WHERE variant_id=$1',
            [row.variant_id,row.quantity]);
          else if ((await c.query('SELECT status FROM reservations WHERE id=$1',[row.id])).rows[0].status === 'committed') {
            throw new ConflictException();
          }
        }
        return { state: 'released' };
      }
      if (rows.every(r => r.status === 'committed')) {
        if (action === 'return') {
          for (const row of rows) {
            const changed = await c.query(`INSERT INTO stock_movements(variant_id,delta,reason,ref_id)
              VALUES ($1,$2,'order_return',$3) ON CONFLICT DO NOTHING`,[row.variant_id,row.quantity,row.id]);
            if (changed.rowCount) await c.query('UPDATE stocks SET on_hand=on_hand+$2 WHERE variant_id=$1',
              [row.variant_id,row.quantity]);
          }
          return { state: 'returned' };
        }
        return { state: 'committed' };
      }
      if (action === 'return') throw new ConflictException();
      return { state: rows.every(r => r.status === 'active' && r.live && !r.result) ? 'active' : 'closed' };
    });
  }
}
