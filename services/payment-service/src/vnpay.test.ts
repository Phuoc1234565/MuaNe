import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Vnpay } from './vnpay';
import type { Attempt } from './adapter';

test('VNPAY 2.1.0 sandbox URL, GMT+7, exact amount and HMAC over sorted escaped fields', async () => {
  process.env.VNPAY_TMN_CODE='MNTEST01';
  process.env.VNPAY_HASH_SECRET='unit-test-only';
  process.env.VNPAY_SERVER_IP='127.0.0.1';
  process.env.SANDBOX_RETURN_URL='https://demo.example.org/don-mua';
  const v=new Vnpay();
  const url=new URL(await v.create({merchant_ref:'abc',amount_vnd:'123456',checkout_id:'xyz',
    created_at:new Date('2026-01-01T00:00:00Z'),expires_at:new Date('2026-01-01T00:15:00Z')} as Attempt));
  assert.equal(url.hostname,'sandbox.vnpayment.vn');
  const p=url.searchParams;
  assert.equal(p.get('vnp_Amount'),'12345600');
  assert.equal(p.get('vnp_ExpireDate'),'20260101071500');
  const hash=p.get('vnp_SecureHash');
  p.delete('vnp_SecureHash');
  p.sort();
  assert.equal(hash,createHmac('sha512','unit-test-only').update(p.toString()).digest('hex'));
  assert.equal(v.verify({vnp_SecureHash:'invalid'}),null);
});

test('VNPAY caps the encoded amount at 12 digits for requests and signed IPNs', async () => {
  process.env.VNPAY_TMN_CODE='MNTEST01';
  process.env.VNPAY_HASH_SECRET='unit-test-only';
  process.env.SANDBOX_RETURN_URL='https://demo.example.org/don-mua';
  const v=new Vnpay();
  const ref='a'.repeat(32);
  const a={merchant_ref:ref,amount_vnd:'9999999999',checkout_id:'xyz',
    created_at:new Date(),expires_at:new Date(Date.now()+900000)} as Attempt;
  assert.equal(v.max,9999999999n);
  assert.equal(new URL(await v.create(a)).searchParams.get('vnp_Amount'),'999999999900');
  await assert.rejects(v.create({...a,amount_vnd:'10000000000'}),RangeError);
  const notify=(amount:string)=>{
    const p=new URLSearchParams({vnp_TmnCode:'MNTEST01',vnp_TxnRef:ref,vnp_Amount:amount,
      vnp_OrderInfo:'MuaNe '+ref,vnp_TransactionNo:'12345',vnp_PayDate:'20261220193015',
      vnp_TransactionStatus:'00',vnp_ResponseCode:'00'});
    p.sort();
    p.set('vnp_SecureHash',createHmac('sha512','unit-test-only').update(p.toString()).digest('hex'));
    return v.verify(Object.fromEntries(p));
  };
  assert.equal(notify('999999999900')?.amount,a.amount_vnd);
  assert.equal(notify('1000000000000'),null);
  assert.equal(notify('000'),null);
});
