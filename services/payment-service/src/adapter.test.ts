import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import type { Attempt } from './adapter';
import { Momo } from './momo';
import { Vnpay } from './vnpay';

const a:Attempt={merchant_ref:randomUUID().replaceAll('-',''),provider:'momo',amount_vnd:'288000',checkout_id:randomUUID(),
  created_at:new Date(),expires_at:new Date(Date.now()+900000),provider_txn_id:'874123',collected_at:'20261219220000'};
const refund={id:randomUUID(),amount:'169000'};

test('MoMo sandbox: sign create, bind query to ref, reconcile a specific partial refund, reject another host',async t=>{
  process.env.MOMO_PARTNER_CODE='MNFIXTURE';
  process.env.MOMO_ACCESS_KEY='demo-access';
  process.env.MOMO_SECRET_KEY='unit-test-only';
  process.env.SANDBOX_RETURN_URL='https://example.org/don-mua';
  process.env.MOMO_IPN_URL='https://example.org/payments/momo/ipn';
  const adapter=new Momo();
  let bad=false;
  t.mock.method(globalThis,'fetch',async (url:string,opts:RequestInit)=>{
    const d=JSON.parse(String(opts.body));
    assert.ok(url.startsWith('https://test-payment.momo.vn/v2/gateway/api/'));
    const operation=url.split('/api/')[1];
    const body={partnerCode:d.partnerCode,orderId:d.orderId,requestId:d.requestId,resultCode:0};
    if(operation==='create'){
      const raw='accessKey=demo-access&amount=288000&extraData=&ipnUrl='+process.env.MOMO_IPN_URL+
        '&orderId='+a.merchant_ref+'&orderInfo=MuaNe '+a.merchant_ref+'&partnerCode=MNFIXTURE&redirectUrl='+
        'https://example.org/don-mua?id='+a.checkout_id+'&requestId='+a.merchant_ref+'&requestType=captureWallet';
      assert.equal(d.signature,createHmac('sha256','unit-test-only').update(raw).digest('hex'));
      return Response.json({...body,amount:288000,payUrl:bad?'https://example.org/':'https://test-payment.momo.vn/v2/gateway/pay?t=demo'});
    }
    if(operation==='query') return Response.json({...body,orderId:bad?'wrong':d.orderId,amount:288000,transId:874123});
    assert.ok(['refund','refund/query'].includes(operation));
    return Response.json({...body,refundTrans:[{orderId:d.orderId,amount:169000,transId:101,resultCode:operation==='refund'?7002:0}]});
  });
  assert.ok(await adapter.create(a));
  assert.equal((await adapter.query(a))?.status,'succeeded');
  assert.equal((await adapter.refund(a,refund,false)).status,'pending');
  assert.equal((await adapter.refund(a,refund,true)).status,'succeeded');
  bad=true;
  assert.equal(await adapter.create(a),null);
  assert.equal(await adapter.query(a),null);
});

test('MoMo does not finalize a refund from ambiguous or conflicting reconciliation evidence',async t=>{
  process.env.MOMO_PARTNER_CODE='MNFIXTURE';
  process.env.MOMO_ACCESS_KEY='demo-access';
  process.env.MOMO_SECRET_KEY='unit-test-only';
  const adapter=new Momo();
  let mode='duplicate';
  t.mock.method(globalThis,'fetch',async (_url:string,opts:RequestInit)=>{
    const {partnerCode,orderId,requestId}=JSON.parse(String(opts.body));
    const row={orderId,amount:169000,transId:101,resultCode:0,currency:mode==='currency'?'USD':'VND'};
    return Response.json({partnerCode,orderId,requestId,resultCode:mode==='unknown'?7002:0,
      refundTrans:mode==='duplicate'?[row,{...row,resultCode:7002}]:[row]});
  });
  for (mode of ['duplicate','currency','unknown']) {
    assert.equal((await adapter.refund(a,refund,true)).status,'pending');
  }
});

test('VNPAY querydr and refund: verify signed response, keep ambiguous refunds pending',async t=>{
  process.env.VNPAY_TMN_CODE='MNTEST01';
  process.env.VNPAY_HASH_SECRET='unit-test-only';
  process.env.VNPAY_SERVER_IP='127.0.0.1';
  const adapter=new Vnpay();
  let bad=false;
  const hash=(s:string)=>createHmac('sha512','unit-test-only').update(s).digest('hex');
  const mock=t.mock.method(globalThis,'fetch',async (url:string,opts:RequestInit)=>{
    assert.equal(url,'https://sandbox.vnpayment.vn/merchant_webapi/api/transaction');
    const d=JSON.parse(String(opts.body));
    const query=d.vnp_Command==='querydr';
    const parts=[d.vnp_RequestId,'2.1.0',d.vnp_Command,'MNTEST01',...(query?[]:['03']),a.merchant_ref,
      ...(query?[]:['16900000',a.provider_txn_id]),d.vnp_TransactionDate,...(query?[]:['MuaNe']),
      d.vnp_CreateDate,'127.0.0.1',d.vnp_OrderInfo];
    assert.equal(d.vnp_SecureHash,hash(parts.join('|')));
    const response={vnp_ResponseId:'1',vnp_Command:d.vnp_Command,vnp_ResponseCode:'00',vnp_Message:'OK',
      vnp_TmnCode:'MNTEST01',vnp_TxnRef:a.merchant_ref,vnp_Amount:query?'28800000':'16900000',vnp_BankCode:'TEST',
      vnp_PayDate:'20261219220000',vnp_TransactionNo:'87654',vnp_TransactionType:query?'01':'03',
      vnp_TransactionStatus:'00',vnp_OrderInfo:d.vnp_OrderInfo};
    return Response.json({...response,vnp_SecureHash:bad?'0':hash(Object.values(response).join('|')+(query?'||':''))});
  });
  assert.equal((await adapter.query(a))?.amount,'288000');
  assert.equal((await adapter.refund(a,refund,false)).status,'succeeded');
  bad=true;
  assert.equal(await adapter.query(a),null);
  assert.equal((await adapter.refund(a,refund,false)).status,'pending');
  assert.equal((await adapter.refund(a,refund,true)).status,'pending');
  assert.equal(mock.mock.callCount(),4);
});
