import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { internal } from '../packages/nest-common/dist/index.js';
import { origin,stock,pay,order,backend,buyer,seller,call,attempt,notify,until,close,one } from './gd5-fixture.mjs';

process.env.WITHOUT_SEARCH='1';
let stop=await backend();
const products=[];
try {
  const {token,addressId}=await buyer();
  const sellers=[await seller(1),await seller(2)];
  const ids=[];
  const categoryId=(await call('/categories',sellers[0]))[0].id;
  for(const [i,s] of sellers.entries()) {
    const id=randomUUID();
    const input={categoryId,name:'Kiểm thử đơn '+i,slug:'gd5-'+id,status:'active',description:'',
      variants:[{name:'Bản in',sku:'T-'+id,price:i?'99000':'149000'}]};
    const p=await call('/products',s,input);
    products.push({s,p,input:{...input,variants:p.variants}});
    const variantId=p.variants[0].id;
    ids.push(variantId);
    await call('/inventory/restock',s,{variantId,quantity:60,operationId:randomUUID()});
  }
  const selection={ids,addressId};
  const detail=id=>call('/checkouts/'+id,token);
  const row=async(id,predicate)=>until(async()=>{const x=await detail(id);return predicate(x)&&x;});
  const all=(id,status)=>row(id,x=>x.orders.every(o=>o.status===status));
  const action=(s,o,a,expected)=>call('/seller/orders/'+o.id+'/'+a,s,{},null,expected);
  const lines=async()=>{for(const variantId of ids) await call('/cart/items',token,{variantId,qty:1});};
  const preview=()=>call('/checkout/preview',token,selection);
  const create=async(method,confirm,key=randomUUID(),expected)=>call('/checkout',token,
    {...selection,confirmation:confirm,method},key,expected);
  const place=async method=>{
    await lines();
    const q=await preview();
    assert.equal(q.total,'288000');
    assert.equal(q.fixture,true);
    const {id}=await create(method,q.confirmation);
    await row(id,x=>method==='cod'?x.orders.every(o=>o.status==='stock_reserved'):x.payment?.status==='pending');
    await until(async()=>!(await call('/cart',token)).items.length);
    return id;
  };
  const count=async(id,reason)=>Number((await one(stock,`SELECT count(*) FROM stock_movements m JOIN reservations r
    ON r.id=m.ref_id WHERE r.order_id=$1 AND reason=$2`,id,reason)).count);
  const cleared=async(id)=>until(async()=>!!(await one(order,'SELECT 1 FROM checkouts WHERE id=$1 AND cart_done',id)));
  const mine=(x,i)=>x.orders.find(o=>o.items[0].variantId===ids[i]);
  const expiry=async id=>{
    const x=await detail(id);
    await stock.pool.query("UPDATE reservations SET expires_at=now()-interval '1 second' WHERE order_id=ANY($1)",
      [x.orders.map(o=>o.id)]);
    await order.pool.query('UPDATE checkouts SET wake_at=now() WHERE id=$1',[id]);
  };
  await lines();
  const q=await preview();
  await call('/checkout/preview',token,{ids,addressId:randomUUID()},null,404);
  const p=products[0];
  const update=price=>call('/products/'+p.p.id,p.s,{...p.input,variants:p.input.variants.map(v=>({...v,price}))},null,200,'PUT');
  await update('150000');
  await create('cod',q.confirmation,randomUUID(),409);
  await update('149000');
  const lock=await stock.pool.connect();
  const key=randomUUID();
  let id;
  try {
    await lock.query('BEGIN');
    await lock.query('SELECT 1 FROM stocks WHERE variant_id=$1 FOR UPDATE',[ids[1]]);
    const twice=await Promise.all([1,2].map(()=>create('cod',q.confirmation,key)));
    assert.deepEqual(twice[0],twice[1]);
    id=twice[0].id;
    await create('vnpay',q.confirmation,key,409);
    await call('/cart/items',token,{variantId:ids[0],qty:2});
    await wait(700);
    assert.ok((await detail(id)).orders.every(o=>o.status==='pending'));
    await stop();
    await lock.query('COMMIT');
  } finally {await lock.query('ROLLBACK');lock.release();}
  stop=await backend();
  const x=await all(id,'stock_reserved');
  await cleared(id);
  assert.equal(x.total,'288000');
  assert.equal(x.orders.length,2);
  assert.equal(x.orders.reduce((s,o)=>s+BigInt(o.total),0n),288000n);
  assert.deepEqual(await create('cod',q.confirmation,key),{id});
  const cart=(await call('/cart',token)).items;
  assert.equal(cart.length,1);
  assert.equal(cart[0].qty,2);
  await call('/cart/items/'+ids[0],token,undefined,null,200,'DELETE');
  const first=mine(x,0), second=mine(x,1);
  for (const [i,shop] of [first,second].entries()) {
    assert.equal(shop.items[0].sku,products[i].input.variants[0].sku);
    assert.equal((await one(order,'SELECT sku FROM order_items WHERE order_id=$1',shop.id)).sku,shop.items[0].sku);
  }
  await call('/checkouts/'+id,sellers[0],undefined,null,404);
  await call('/orders/'+first.id+'/cancel',sellers[1],{},null,404);
  await action(sellers[0],second,'ship',404);
  await action(token,first,'ship',403);
  assert.equal((await call('/seller/orders/'+id,sellers[0])).orders.length,1);
  assert.ok(x.orders.every(o=>o.cod==='uncollected'));
  await Promise.all([1,2].map(()=>action(sellers[0],first,'ship')));
  await action(sellers[1],second,'ship');
  const shipped=await all(id,'shipping');
  assert.ok(shipped.orders.every(o=>o.cod==='uncollected'));
  await Promise.all([1,2].map(()=>action(sellers[0],first,'collect')));
  await action(sellers[1],second,'fail');
  assert.equal(await count(second.id,'order_return'),0);
  await Promise.all([1,2].map(()=>action(sellers[1],second,'return')));
  const returned=await row(id,x=>mine(x,1).status==='returned');
  assert.equal(mine(returned,0).cod,'collected');
  assert.equal(mine(returned,1).cod,'failed');
  assert.equal(await count(second.id,'order_return'),1);
  assert.equal(await count(first.id,'order_paid'),1);
  assert.equal((await one(order,"SELECT count(*) FROM outbox_events WHERE aggregate_id=$1 AND type='order.cod_collected'",id)).count,'1');
  console.log('PASS restart during reserve, price change, idempotent checkout, cart delta, shop isolation, COD and return');

  await lines();
  const before=await preview();
  const blocked=await stock.pool.connect();
  let scarce;
  try {
    await blocked.query('BEGIN');
    await blocked.query('UPDATE stocks SET listed=false WHERE variant_id=$1',[ids[1]]);
    scarce=(await create('vnpay',before.confirmation)).id;
    await blocked.query('COMMIT');
  } finally {await blocked.query('ROLLBACK');blocked.release();}
  const rejected=await all(scarce,'cancelled');
  await stock.pool.query('UPDATE stocks SET listed=true WHERE variant_id=$1',[ids[1]]);
  assert.equal(await attempt(scarce),undefined);
  assert.equal(await one(stock,'SELECT 1 FROM reservations WHERE order_id=ANY($1)',rejected.orders.map(o=>o.id)),undefined);
  for(const variantId of ids) await call('/cart/items/'+variantId,token,undefined,null,200,'DELETE');
  const race=await place('cod');
  const raceOrders=await detail(race);
  const a=mine(raceOrders,0);
  await Promise.all(['cancel','ship'].map(async op=>{
    const r=await fetch(origin+'/seller/orders/'+a.id+'/'+op,{method:'POST',headers:{authorization:'Bearer '+sellers[0]}});
    assert.ok([201,409].includes(r.status));
  }));
  const resolved=await row(race,x=>['cancelled','shipping'].includes(mine(x,0).status));
  assert.equal(await count(a.id,'order_paid'),mine(resolved,0).status==='shipping'?1:0);
  await action(sellers[1],mine(raceOrders,1),'cancel');
  console.log('PASS all-or-nothing reserve, no payment on shortage, cancel vs commit');

  // Drop the result between the durable Inventory commit and Order's local
  // transaction. Block only this checkout's rows, never a shared table.
  async function loseCommitResult(x,stockLock) {
    const held=await order.pool.connect();
    const orderIds=x.orders.map(o=>o.id);
    try {
      await held.query('BEGIN');
      const {rows:[{pid}]}=await held.query('SELECT pg_backend_pid() AS pid');
      await held.query('SELECT id FROM orders WHERE id=ANY($1) FOR UPDATE',[orderIds]);
      await stockLock.query('COMMIT');
      await until(()=>one(stock,`SELECT 1 FROM reservations WHERE order_id=ANY($1)
        AND status='committed' HAVING count(*)=2`,orderIds));
      // Only stop once the saga saw the receipt and is waiting to persist paid.
      await until(()=>one(order,`SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
        AND $1::int=ANY(pg_blocking_pids(pid)) AND query ILIKE '%UPDATE orders SET status%'`,pid));
      await stop();
      assert.equal((await one(order,`SELECT count(*) FROM orders WHERE id=ANY($1)
        AND operation='commit' AND status='awaiting_payment'`,orderIds)).count,'2');
      const command=await one(order,`UPDATE outbox_events SET published_at=NULL WHERE aggregate_id=$1
        AND type='order.stock_commit_requested' RETURNING id`,x.id);
      assert.ok(await one(stock,'SELECT 1 FROM processed_events WHERE event_id=$1',command.id));
      await held.query('ROLLBACK');
      stop=await backend();
      await until(()=>one(order,'SELECT 1 FROM outbox_events WHERE id=$1 AND published_at IS NOT NULL',command.id));
    } finally {await held.query('ROLLBACK');held.release();}
  }
  async function online(from,to) {
    const id=await place(from);
    const x=await detail(id);
    const a=await attempt(id);
    const again=(key,expected)=>call('/checkouts/'+id+'/retry',token,{provider:to},key,expected);
    await again(randomUUID(),409);
    for(const issue of ['signature','merchant','amount','currency','ref']) await notify(a,'success',issue);
    assert.equal((await detail(id)).payment.status,'pending');
    await notify(a,'unknown');
    await row(id,x=>x.payment?.status==='unknown');
    await again(randomUUID(),409);
    await notify(a,'failed');
    await row(id,x=>x.canRetry);
    const key=randomUUID();
    await Promise.all([1,2].map(()=>again(key)));
    await row(id,x=>x.payment?.status==='pending');
    const b=await attempt(id);
    assert.notEqual(b.merchant_ref,a.merchant_ref);
    assert.equal(b.provider,to);
    assert.equal(a.amount_vnd,b.amount_vnd);
    assert.equal((await one(pay,'SELECT count(*) FROM payment_attempts WHERE intent_id=$1',a.intent_id)).count,'2');
    const lock=await stock.pool.connect();
    try {
      await lock.query('BEGIN');
      await lock.query('SELECT 1 FROM reservations WHERE order_id=$1 FOR UPDATE',[x.orders[0].id]);
      await Promise.all([1,2,3].map(()=>notify(b)));
      await row(id,x=>x.orders.every(o=>o.operation==='commit'));
      assert.ok((await detail(id)).orders.every(o=>o.status!=='paid'));
      await action(sellers[0],mine(x,0),'cancel',409);
      if(from==='vnpay' && to==='vnpay') await loseCommitResult(x,lock);
      else await lock.query('COMMIT');
    } finally {await lock.query('ROLLBACK');lock.release();}
    const done=await all(id,'paid');
    for(const o of done.orders) {
      assert.equal(o.history.filter(h=>h.status==='paid').length,1);
      assert.equal(await count(o.id,'order_paid'),1);
    }
    assert.equal(done.expiresAt,x.expiresAt);
    assert.deepEqual(done.orders.map(o=>[o.id,o.total,o.items]),x.orders.map(o=>[o.id,o.total,o.items]));
    await notify(b,'failed');
    assert.equal((await detail(id)).payment.status,'succeeded');
    await notify(a);
    const shop=mine(done,0);
    await Promise.all(Array.from({length:6},()=>action(sellers[0],shop,'cancel')));
    // Exercise the payment lock directly too. Concurrent seller actions may
    // already have collapsed to one request at the Order boundary.
    const refundBody={checkoutId:id,expiresAt:x.expiresAt,shopOrderId:shop.id,
      allocations:Object.fromEntries(x.orders.map(o=>[o.id,o.total]))};
    await Promise.all([1,2].map(async()=>{
      const response=await internal('PAYMENT_PORT','/internal/cancel',id,'',{
        method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(refundBody)});
      await response.body?.cancel();
    }));
    const refunded=await row(id,x=>x.payment?.refunds.length===3 && x.payment.refunds.every(r=>r.status==='succeeded'));
    assert.equal(mine(refunded,1).status,'paid');
    assert.equal(mine(refunded,0).status,'cancelled');
    assert.equal(await count(shop.id,'order_return'),1);
    for(const o of done.orders) assert.equal(await count(o.id,'order_paid'),1);
    const {rows}=await pay.pool.query(`SELECT a.id,a.accepted_at,sum(r.amount_vnd)::text AS amount FROM payment_attempts a
      JOIN payment_refunds r ON a.id=r.attempt_id WHERE a.intent_id=$1 GROUP BY a.id`,[a.intent_id]);
    assert.equal(rows.length,2);
    assert.equal(rows.filter(r=>r.accepted_at).length,1);
    assert.equal(rows.find(r=>r.id===b.id).amount,shop.total);
    assert.equal(rows.find(r=>r.id===a.id).amount,x.total);
    assert.equal((await one(order,"SELECT count(*) FROM outbox_events WHERE aggregate_id=$1 AND type='order.paid'",id)).count,'2');
    assert.equal((await one(pay,"SELECT count(*) FROM outbox_events WHERE aggregate_id=$1 AND type='payment.succeeded'",id)).count,'2');
    const remaining=mine(refunded,1);
    await action(sellers[1],remaining,'ship');
    await action(sellers[1],remaining,'collect',409);
    await action(sellers[1],remaining,'complete');
    assert.equal(mine(await detail(id),1).status,'completed');
    console.log('PASS fixture',from,'->',to,'IPN, retry, unknown, duplicate charge, race, per-shop caps and ledger');
  }
  // Deliver the old reserve command again after COD has already completed.
  const event=await one(order,"SELECT id,payload FROM outbox_events WHERE aggregate_id=$1 AND type='order.created'",id);
  await order.pool.query('UPDATE outbox_events SET published_at=NULL WHERE id=$1',[event.id]);
  await until(()=>one(order,'SELECT 1 FROM outbox_events WHERE id=$1 AND published_at IS NOT NULL',event.id));
  assert.equal((await one(stock,'SELECT count(*) FROM processed_events WHERE event_id=$1',event.id)).count,'1');
  assert.equal(await count(first.id,'order_paid'),1);
  const cancelled=await place('vnpay');
  const cancelledAttempt=await attempt(cancelled);
  const beforeCancel=await detail(cancelled);
  await action(sellers[0],mine(beforeCancel,0),'cancel',409);
  await call('/orders/'+beforeCancel.orders[0].id+'/cancel',token,{});
  await all(cancelled,'cancelled');
  await notify(cancelledAttempt);
  const captured=await row(cancelled,x=>x.payment?.refunds.length===2);
  assert.ok(captured.orders.every(o=>o.status==='cancelled'));
  assert.ok(captured.payment.refunds.every(r=>r.reason==='late'));
  const refunds=await pay.pool.query('SELECT amount_vnd FROM payment_refunds WHERE attempt_id=$1',[cancelledAttempt.id]);
  assert.equal(refunds.rows.reduce((s,r)=>s+BigInt(r.amount_vnd),0n),BigInt(beforeCancel.total));
  console.log('PASS broker replay, cancellation while pending, late capture refunded on original attempt');
  await online('vnpay','vnpay');
  async function lateCapture(provider) {
    const late=await place(provider);
    const a=await attempt(late);
    await expiry(late);
    await all(late,'cancelled');
    await notify(a);
    const final=await row(late,x=>x.payment?.refunds.length===2);
    assert.ok(final.orders.every(o=>o.status==='cancelled'));
    for(const o of final.orders) assert.equal(await count(o.id,'order_paid'),0);
    console.log('PASS fixture',provider,'late capture after expired inventory, no resurrection');
  }
  await lateCapture('vnpay');
  console.log('PASS 5A local + VNPAY fixture, lost commit result and redelivery');
  if(!process.argv.includes('--5a-only')) {
    await online('momo','momo');
    await online('vnpay','momo');
    await lateCapture('momo');
    console.log('PASS 5B MoMo fixture');
  }
} finally {
  for(const {p,s,input} of products) await call('/products/'+p.id,s,{...input,status:'hidden'},null,200,'PUT').catch(()=>{});
  await stop();
  await close();
}
