import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Provider } from '@muane/contracts';

export type Attempt = {
  merchant_ref: string; provider: Provider; amount_vnd: string; checkout_id: string;
  created_at: Date; expires_at: Date; provider_txn_id: string; collected_at: string
};
export type Receipt = {
  ref: string; amount: string; txn: string; date: string;
  status: 'succeeded' | 'failed' | 'unknown'
};
export type Refund = { id: string; amount: string };
export type RefundResult = { status: 'succeeded' | 'pending' | 'failed'; reference?: string };
export interface Adapter {
  max: bigint;
  create(a: Attempt): Promise<string | null>;
  verify(input: unknown): Receipt | null;
  query(a: Attempt): Promise<Receipt | null>;
  refund(a: Attempt, r: Refund, reconcile: boolean): Promise<RefundResult>;
}
export const fixture = process.env.PAYMENT_FIXTURE === '1';
export function sign(key: string, data: string, algorithm: 'sha512' | 'sha256') {
  return createHmac(algorithm,key).update(data).digest('hex');
}
export function valid(actual: string, expected: string) {
  return /^[a-f0-9]+$/i.test(actual) && actual.length === expected.length &&
    timingSafeEqual(Buffer.from(actual.toLowerCase()),Buffer.from(expected));
}
export function secureUrl(s?: string) {
  if (!s || !URL.canParse(s)) return false;
  const u = new URL(s);
  return u.protocol === 'https:' && !u.username && !u.password && !u.hash && !u.search;
}
export function returnUrl(a: Attempt) {
  const u = new URL(fixture ? 'http://127.0.0.1:3200/don-mua' : process.env.SANDBOX_RETURN_URL!);
  u.searchParams.set('id',a.checkout_id);
  return u.href;
}
export async function post(url: string, body: object) {
  if (fixture) throw new Error('Fixture cannot access sandbox');
  const response = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(7000),
    headers: { 'content-type':'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error('Provider unavailable');
  return response.json() as Promise<Record<string,unknown>>;
}
