import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { attemptRequest, type Intent, type PaymentState, type Provider } from '@muane/contracts';
import { emit, type Envelope, Poller, ServiceDatabase } from '@muane/nest-common';
import { type Adapter, fixture, type Receipt } from './adapter';
import { Momo } from './momo';
import { Vnpay } from './vnpay';

const adapters = new Map<Provider, Adapter>();
if (Vnpay.configured()) adapters.set('vnpay', new Vnpay());
if (Momo.configured()) adapters.set('momo', new Momo());
export const methods = () => ({ fixture, methods:[...adapters.keys()],
  limits:Object.fromEntries([...adapters].map(([k,v]) => [k,String(v.max)])) });

// Evaluate the deadline after waiting for any concurrent callback or cancellation.
const lock = async (c: PoolClient, checkout: string) => (await c.query(
  `WITH locked AS MATERIALIZED (SELECT * FROM payment_intents WHERE checkout_id=$1 FOR UPDATE)
   SELECT *,expires_at>clock_timestamp() AS live FROM locked`,[checkout])).rows[0];

@Injectable()
export class Payments extends Poller {
  constructor(private db: ServiceDatabase) { super(); }

  private async ensure(c: PoolClient, data: Intent) {
    const amount = Object.values(data.allocations).reduce((s,n) => s+BigInt(n),0n);
    await c.query(`INSERT INTO payment_intents(checkout_id,amount_vnd,status,allocations,expires_at,fixture)
      VALUES ($1,$2,'open',$3,$4,$5) ON CONFLICT DO NOTHING`,
    [data.checkoutId,amount,data.allocations,data.expiresAt,fixture]);
    const p = await lock(c,data.checkoutId);
    if (p.amount_vnd !== String(amount) || p.expires_at.toISOString() !== data.expiresAt ||
      Object.entries(data.allocations).some(([k,v]) => p.allocations[k] !== v)) throw new ConflictException();
    return p;
  }

  async request(c: PoolClient, e: Envelope) {
    const data = attemptRequest.parse(e);
    const p = await this.ensure(c,data);
    if (p.status !== 'open' || !p.live) return;
    const adapter = adapters.get(data.provider);
    if (p.fixture !== fixture || !adapter || BigInt(p.amount_vnd)>adapter.max) throw new ConflictException();
    const last = (await c.query('SELECT * FROM payment_attempts WHERE intent_id=$1 ORDER BY created_at DESC LIMIT 1',
      [p.id])).rows[0];
    if (last && last.status !== 'failed') return;
    await c.query(`INSERT INTO payment_attempts(intent_id,request_key,provider,merchant_ref,status,expires_at)
      VALUES ($1,$2,$3,$4,'created',$5) ON CONFLICT (intent_id,request_key) DO NOTHING`,
    [p.id,data.requestKey,data.provider,randomUUID().replaceAll('-',''),p.expires_at]);
  }

  async state(id: string): Promise<PaymentState | null> {
    const { rows:[a] } = await this.db.pool.query(`SELECT a.provider,a.request_key,a.status,i.fixture,
      CASE WHEN NOT i.fixture AND i.fixture=$2 AND a.provider=ANY($3::text[]) AND i.status='open'
        AND a.status='pending' AND i.expires_at>now() THEN a.pay_url END AS link,
      a.accepted_at IS NOT NULL AS accepted,
      COALESCE((SELECT json_agg(json_build_object('shopOrderId',r.shop_order_id,'amount',r.amount_vnd::text,
        'status',r.status,'reason',r.reason)) FROM payment_refunds r JOIN payment_attempts b ON b.id=r.attempt_id
        WHERE b.intent_id=i.id),'[]') AS refunds
      FROM payment_intents i JOIN payment_attempts a ON a.intent_id=i.id WHERE i.checkout_id=$1
      ORDER BY (a.accepted_at IS NOT NULL) DESC,a.created_at DESC LIMIT 1`,[id,fixture,[...adapters.keys()]]);
    if (!a) return null;
    return { provider:a.provider, requestKey:a.request_key, status:a.status, fixture:a.fixture,
      link:a.link, accepted:a.accepted, refunds:a.refunds };
  }

  // All refund paths hold the intent lock first, then the actual captured attempt.
  private async allocate(c: PoolClient, attemptId: string, shares: Record<string,string>, reason: string) {
    const a = (await c.query(`SELECT a.*,i.amount_vnd,i.allocations FROM payment_attempts a JOIN payment_intents i
      ON a.intent_id=i.id WHERE a.id=$1 AND a.status='succeeded' FOR UPDATE OF a`,[attemptId])).rows[0];
    if (!a) throw new ConflictException();
    for (const [shop,amount] of Object.entries(shares)) {
      const key = attemptId + ':' + shop;
      if ((await c.query('SELECT 1 FROM payment_refunds WHERE request_key=$1',[key])).rowCount) continue;
      const { rows:[cap] } = await c.query(`SELECT coalesce(sum(amount_vnd),0) AS used,
        coalesce(sum(amount_vnd) FILTER (WHERE shop_order_id=$2),0) AS part FROM payment_refunds
        WHERE attempt_id=$1 AND status <> 'failed'`,[attemptId,shop]);
      if (a.allocations[shop] !== amount || BigInt(cap.used)+BigInt(amount)>BigInt(a.amount_vnd) ||
        BigInt(cap.part)+BigInt(amount)>BigInt(a.allocations[shop])) throw new ConflictException();
      await c.query(`INSERT INTO payment_refunds(attempt_id,shop_order_id,request_key,amount_vnd,reason,status)
        VALUES ($1,$2,$3,$4,$5,'requested')`,[attemptId,shop,key,amount,reason]);
    }
  }

  async cancel(data: Intent, shop?: string) {
    return this.db.transaction(async c => {
      const p = await this.ensure(c,data);
      const a = (await c.query('SELECT id FROM payment_attempts WHERE intent_id=$1 AND accepted_at IS NOT NULL',
        [p.id])).rows[0];
      if (shop && (!a || !p.allocations[shop])) throw new ConflictException();
      if (!shop) await c.query(`UPDATE payment_intents SET status=CASE WHEN expires_at<=now() THEN 'expired'
        ELSE 'cancelled' END WHERE id=$1`,[p.id]);
      if (a) await this.allocate(c,a.id,shop ? { [shop]:p.allocations[shop] } : p.allocations,shop ? 'shop' : 'cancelled');
      return { closed:true };
    });
  }

  async ipn(provider: Provider, body: unknown) {
    const proof = adapters.get(provider)?.verify(body);
    if (!proof) return '97';
    return this.record(provider,proof);
  }

  private async record(provider: Provider, r: Receipt) {
    return this.db.transaction(async c => {
      const ref = (await c.query(`SELECT i.checkout_id FROM payment_attempts a JOIN payment_intents i ON i.id=a.intent_id
        WHERE a.provider=$1 AND a.merchant_ref=$2 AND i.fixture=$3`,[provider,r.ref,fixture])).rows[0];
      if (!ref) return '01';
      const p = await lock(c,ref.checkout_id);
      if (p.amount_vnd !== r.amount) return '04';
      const a = (await c.query('SELECT * FROM payment_attempts WHERE intent_id=$1 AND merchant_ref=$2 AND provider=$3 FOR UPDATE',
        [p.id,r.ref,provider])).rows[0];
      if (!a) throw new NotFoundException();
      if (r.status === 'succeeded' && a.provider_txn_id && a.provider_txn_id !== r.txn) return '01';
      const log = await c.query(`INSERT INTO payment_webhook_logs(provider,event_key,signature_ok,payload_redacted)
        VALUES ($1,$2,true,$3) ON CONFLICT DO NOTHING`,[provider,[r.ref,r.status,r.txn].join(':'),
        { ref:r.ref,status:r.status,amount:r.amount }]);
      if (!log.rowCount || a.status === 'succeeded' || (a.status === 'failed' && r.status !== 'succeeded')) return '02';
      const success = r.status === 'succeeded';
      const accept = success && p.status === 'open' && p.live && a.status !== 'failed';
      await c.query(`UPDATE payment_attempts SET status=$2,provider_txn_id=$3,collected_at=$4,
        accepted_at=CASE WHEN $5 THEN clock_timestamp() END, pay_url=NULL,
        next_check=CASE WHEN $2='unknown' THEN now()+interval '30 seconds' END WHERE id=$1`,
      [a.id,r.status,success?r.txn:null,success?r.date:null,accept]);
      if (accept) await c.query("UPDATE payment_intents SET status='accepted' WHERE id=$1",[p.id]);
      else if (success) await this.allocate(c,a.id,p.allocations,p.status === 'accepted' ? 'duplicate' : 'late');
      if (r.status !== 'unknown') await emit(c, 'payment.'+r.status,p.checkout_id,{ attemptId:a.id, accepted:accept });
      return '00';
    });
  }

  async work() {
    // Leave unsent requests untouched while a provider is disabled. Marking one pending
    // would turn its first submission into a query for a nonexistent transaction.
    const enabled = [...adapters.keys()];
    if (!enabled.length) return false;
    // Persist uncertainty BEFORE provider I/O. A crash leaves only a query, never a second charge/refund.
    const job = await this.db.transaction(async c => {
      const { rows:[r] } = await c.query(`SELECT a.*,i.amount_vnd,i.checkout_id,r.id AS rid,r.amount_vnd AS part,
        r.status AS phase FROM payment_refunds r JOIN payment_attempts a ON r.attempt_id=a.id
        JOIN payment_intents i ON i.id=a.intent_id WHERE r.next_check<=now() AND i.fixture=$1
        AND a.provider=ANY($2::text[])
        ORDER BY r.next_check LIMIT 1 FOR UPDATE OF r SKIP LOCKED`,[fixture,enabled]);
      if (r) {
        await c.query(`UPDATE payment_refunds SET status='pending',next_check=now()+interval '30 seconds'
          WHERE id=$1`,[r.rid]);
        return r;
      }
      const { rows:[a] } = await c.query(`SELECT a.*,i.amount_vnd,i.checkout_id,i.status AS intent FROM payment_attempts a
        JOIN payment_intents i ON i.id=a.intent_id WHERE a.next_check<=now() AND i.fixture=$1
        AND a.provider=ANY($2::text[])
        ORDER BY a.next_check LIMIT 1 FOR UPDATE OF a SKIP LOCKED`,[fixture,enabled]);
      if (!a) return;
      const fresh = a.status === 'created';
      if (fresh && (a.intent !== 'open' || a.expires_at.getTime() <= Date.now())) {
        await c.query("UPDATE payment_attempts SET status='expired',next_check=NULL WHERE id=$1",[a.id]);
        return;
      }
      await c.query(`UPDATE payment_attempts SET status='unknown',pay_url=NULL,
        next_check=CASE WHEN expires_at>now()-interval '24 hours' THEN now()+interval '60 seconds' END WHERE id=$1`,[a.id]);
      return a;
    });
    if (!job) return false;
    const adapter = adapters.get(job.provider);
    if (!adapter) return false;
    if (job.rid) {
      const result = await adapter.refund(job,{id:job.rid,amount:job.part},job.phase === 'pending');
      await this.db.transaction(async c => {
        const update = await c.query(`UPDATE payment_refunds SET status=$2,provider_refund_id=coalesce($3,provider_refund_id),
          updated_at=clock_timestamp(),next_check=CASE WHEN $2='pending' THEN now()+$4*interval '1 second' END
          WHERE id=$1 AND status='pending'`,[job.rid,result.status,result.reference,fixture ? 2 : 300]);
        if (update.rowCount && result.status !== 'pending') await emit(c,'payment.refund_updated',job.checkout_id,
          { refundId:job.rid,status:result.status });
      });
    } else if (job.status === 'created') {
      const link = await adapter.create(job);
      if (link) await this.db.transaction(async c => {
        const update = await c.query(`UPDATE payment_attempts SET status='pending',pay_url=$2,
          next_check=now()+interval '2 minutes' WHERE id=$1 AND status='unknown'`,[job.id,fixture?null:link]);
        if (update.rowCount) await emit(c,'payment.link_ready',job.checkout_id,{attemptId:job.id});
      });
    } else {
      const result = await adapter.query(job);
      if (result && result.ref === job.merchant_ref) await this.record(job.provider,result);
    }
    return true;
  }
}
