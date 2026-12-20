import { createHmac,randomBytes,randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { ServiceDatabase } from '../packages/nest-common/dist/index.js';
import { start } from './start.mjs';

if (process.env.NODE_ENV==='production') throw new Error('Development only');
const secret = randomBytes(32).toString('hex');
process.env.PAYMENT_FIXTURE='1';
process.env.FIXTURE_KEY=secret;
export const origin='http://127.0.0.1:'+process.env.GATEWAY_PORT;
export const order=new ServiceDatabase('order'),pay=new ServiceDatabase('payment'),stock=new ServiceDatabase('inventory');
export const close=()=>Promise.all([order,pay,stock].map(db=>db.onModuleDestroy()));
export const one=async(db,sql,...args)=>(await db.pool.query(sql,args)).rows[0];
export async function until(check) {
  for(let n=0;n<240;n++) {
    const result=await check();
    if(result) return result;
    await wait(250);
  }
  throw new Error('Timeout '+check.toString());
}
export async function backend() {
  const stop=start(chunk=>{
    const msg=chunk.toString();
    if (/startup failed|Retrying durable work/.test(msg)) console.warn('Background worker or service startup error');
  });
  try {
    await until(()=>fetch(origin+'/ready').then(r=>r.ok).catch(()=>false));
    return stop;
  } catch(e) { await stop(); throw e; }
}
export async function call(path,token,body,key,expected,method=body?'POST':'GET') {
  const r=await fetch(origin+path,{ method,headers:{'content-type':'application/json',
    ...(token && {authorization:'Bearer '+token}),...(key && {'Idempotency-Key':key})},
    body:JSON.stringify(body),signal:AbortSignal.timeout(35000) });
  if(!(expected?r.status===expected:r.ok)) throw new Error(path.split('?')[0]+' HTTP '+r.status);
  return r.json();
}
export const login=async credentials=>(await call('/auth/login',null,credentials)).accessToken;
export const seller=n=>login({email:'seller'+n+'@demo.muane.test',password:process.env.DEMO_SELLER_PASSWORD});
export const address={receiver:'Khách Demo',phone:'0900000000',province:'Bình Dương',district:'Thủ Dầu Một',
  ward:'Phú Hòa',detail:'12 Đường Mẫu'};
export async function buyer() {
  const credentials={email:randomUUID()+'@example.com',password:randomUUID()};
  await call('/auth/register',null,{...credentials,fullName:'Khách Demo'});
  const token=await login(credentials);
  const {id}=await call('/addresses',token,address);
  return {credentials,token,addressId:id};
}
export const attempt=async id=>one(pay,`SELECT a.*,i.amount_vnd FROM payment_attempts a
  JOIN payment_intents i ON i.id=a.intent_id WHERE i.checkout_id=$1 AND i.fixture ORDER BY a.created_at DESC LIMIT 1`,id);

export async function notify(a,status='success',issue='') {
  const txn=String(BigInt('0x'+a.merchant_ref.slice(0,12))+1n);
  const ref=issue==='ref'?randomUUID().replaceAll('-',''):a.merchant_ref;
  const amount=BigInt(a.amount_vnd)+(issue==='amount'?1n:0n);
  if(a.provider==='momo') {
    const data={amount:Number(amount),extraData:'',message:'test',orderId:ref,orderInfo:'MuaNe '+ref,
      orderType:'momo_wallet',partnerCode:issue==='merchant'?'OTHER':'MNTEST',payType:'qr',requestId:ref,
      responseTime:Date.now(),resultCode:status==='success'?0:status==='failed'?1006:7000,transId:Number(txn)};
    const raw='accessKey=fixture-access&'+Object.keys(data).sort().map(k=>k+'='+data[k]).join('&');
    const signature=issue==='signature'?'0'.repeat(64):createHmac('sha256',secret).update(raw).digest('hex');
    const result=await fetch(origin+'/payments/momo/ipn',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({...data,signature,currency:issue==='currency'?'USD':'VND'})});
    assert.equal(result.status,issue?400:204);
    return;
  }
  const data={ vnp_TmnCode:issue==='merchant'?'MNTEST02':'MNTEST01',vnp_TxnRef:ref,
    vnp_OrderInfo:'MuaNe '+ref,vnp_Amount:String(amount*100n),vnp_TransactionNo:txn,vnp_PayDate:'20261219182010',
    vnp_CurrCode:issue==='currency'?'USD':'VND',vnp_ResponseCode:status==='success'?'00':'24',
    vnp_TransactionStatus:status==='success'?'00':status==='failed'?'02':'01' };
  const params=new URLSearchParams(data);
  params.sort();
  const signature=createHmac('sha512',secret).update(params.toString()).digest('hex');
  params.set('vnp_SecureHash',issue==='signature'?'0'.repeat(128):signature);
  const result=await call('/payments/vnpay/ipn?'+params);
  if(issue) assert.ok(!['00','02'].includes(result.RspCode));
  else assert.ok(['00','02'].includes(result.RspCode));
}
