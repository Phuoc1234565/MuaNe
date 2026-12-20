import assert from 'node:assert/strict';
import { ServiceDatabase } from '../packages/nest-common/dist/index.js';

// Each query is read-only and confined to one database. Never log customer data.
const checks = {
  order: {
    checkout: `SELECT 1 FROM checkouts x WHERE total_amount IS DISTINCT FROM
      (SELECT sum(total) FROM orders WHERE checkout_id=x.id)`,
    subtotal: `SELECT 1 FROM orders o WHERE subtotal IS DISTINCT FROM
      (SELECT sum(unit_price*quantity) FROM order_items WHERE order_id=o.id)`,
    history: `SELECT 1 FROM orders o WHERE status IS DISTINCT FROM
      (SELECT to_status FROM order_status_history WHERE order_id=o.id ORDER BY created_at DESC LIMIT 1)`,
    transitions: 'SELECT 1 FROM order_status_history GROUP BY order_id,to_status HAVING count(*)>1'
  },
  inventory: {
    reserved: `SELECT 1 FROM stocks s WHERE reserved <> coalesce((SELECT sum(quantity)
      FROM reservations WHERE variant_id=s.variant_id AND status='active'),0)`,
    committed: `SELECT 1 FROM reservations r LEFT JOIN stock_movements m ON m.ref_id=r.id AND m.reason='order_paid'
      GROUP BY r.id HAVING count(m.ref_id) <> CASE WHEN r.status='committed' THEN 1 ELSE 0 END
      OR (r.status='committed' AND sum(m.delta) <> -r.quantity)`
  },
  payment: {
    capture: `SELECT 1 FROM payment_refunds r JOIN payment_attempts a ON a.id=r.attempt_id
      JOIN payment_intents i ON i.id=a.intent_id WHERE r.status<>'failed' GROUP BY a.id,i.id
      HAVING a.status<>'succeeded' OR sum(r.amount_vnd)>i.amount_vnd`,
    allocation: `SELECT 1 FROM payment_refunds r JOIN payment_attempts a ON a.id=r.attempt_id
      JOIN payment_intents i ON i.id=a.intent_id WHERE r.status<>'failed' GROUP BY a.id,i.id,r.shop_order_id
      HAVING sum(r.amount_vnd)>coalesce((i.allocations->>r.shop_order_id::text)::bigint,0)`,
    attempts: `SELECT 1 FROM payment_attempts GROUP BY intent_id HAVING count(*) FILTER
      (WHERE status IN ('created','pending','unknown'))>1 OR count(accepted_at)>1`
  }
};
for (const [name, queries] of Object.entries(checks)) {
  const db = new ServiceDatabase(name);
  try {
    for (const [label, sql] of Object.entries(queries)) {
      const {rowCount} = await db.pool.query(sql+' LIMIT 1');
      assert.equal(rowCount,0,name+'.'+label);
      console.log('PASS',name+'.'+label);
    }
  } finally { await db.onModuleDestroy(); }
}
