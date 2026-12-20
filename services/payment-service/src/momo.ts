import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { type Adapter,type Attempt,type Receipt,type Refund,type RefundResult,fixture,post,returnUrl,secureUrl,sign,valid } from './adapter';

const sandbox = 'https://test-payment.momo.vn';
const fields = 'accessKey amount extraData message orderId orderInfo orderType partnerCode payType requestId responseTime resultCode transId';
const info = (ref:string) => 'MuaNe '+ref;
const ipn = z.object({
  partnerCode:z.string(),orderId:z.string().regex(/^[a-f0-9]{32}$/),requestId:z.string(),amount:z.int().positive(),
  orderInfo:z.string(),orderType:z.string(),transId:z.int().nonnegative(),resultCode:z.int(),message:z.string(),
  payType:z.string(),responseTime:z.int().positive(),extraData:z.literal(''),signature:z.string().length(64),
  currency:z.literal('VND').optional()
});
const money = (s:string) => {
  const n = BigInt(s);
  if (n < 1n || n > 50000000n) throw new Error('Outside wallet limits');
  return Number(n); // Wallet JSON requires a numeric value, bounded well below MAX_SAFE_INTEGER.
};
const finalFailure = (code:unknown) => code === 1005 || code === 1006;
const generate = () => randomUUID().replaceAll('-','');

export class Momo implements Adapter {
  max=50000000n;
  static configured() {
    return fixture ? !!process.env.FIXTURE_KEY : secureUrl(process.env.SANDBOX_RETURN_URL) &&
      secureUrl(process.env.MOMO_IPN_URL) && process.env.MOMO_IPN_URL?.endsWith('/payments/momo/ipn') &&
      /^[\w.-]{3,50}$/.test(process.env.MOMO_PARTNER_CODE ?? '') &&
      (process.env.MOMO_ACCESS_KEY?.length ?? 0)>=8 && (process.env.MOMO_SECRET_KEY?.length ?? 0)>=16;
  }
  private partnerCode=fixture?'MNTEST':process.env.MOMO_PARTNER_CODE!;
  private accessKey=fixture?'fixture-access':process.env.MOMO_ACCESS_KEY!;
  private secret=fixture?process.env.FIXTURE_KEY!:process.env.MOMO_SECRET_KEY!;

  private signature(keys:string,data:Record<string,unknown>) {
    const p:Record<string,unknown> = {...data,accessKey:this.accessKey};
    return sign(this.secret,keys.split(' ').map(k=>k+'='+p[k]).join('&'),'sha256');
  }
  private async send(path:string,keys:string,orderId:string,extra:object={},requestId=generate()){
    const data={orderId,requestId,partnerCode:this.partnerCode,lang:'vi',...extra};
    const res=await post(sandbox+'/v2/gateway/api/'+path,{...data,signature:this.signature(keys,data)});
    if (res.partnerCode!==this.partnerCode || res.orderId!==orderId || res.requestId!==requestId ||
      (res.currency!==undefined && res.currency!=='VND')) return null;
    return res;
  }
  async create(a:Attempt) {
    const orderId=a.merchant_ref;
    const data={amount:money(a.amount_vnd),orderInfo:info(orderId),extraData:'',requestType:'captureWallet',
      redirectUrl:returnUrl(a),ipnUrl:process.env.MOMO_IPN_URL,autoCapture:true};
    if (fixture) return sandbox+'/v2/gateway/pay';
    const res=await this.send('create','accessKey amount extraData ipnUrl orderId orderInfo partnerCode redirectUrl requestId requestType',
      orderId,data,orderId);
    if (!res || res.resultCode!==0 || res.amount!==data.amount || typeof res.payUrl!=='string' ||
        !res.payUrl.startsWith(sandbox+'/v2/gateway/pay?')) return null;
    if (res.signature && !valid(String(res.signature),this.signature(
      'accessKey amount message orderId partnerCode payUrl requestId responseTime resultCode',res))) return null;
    return res.payUrl;
  }
  private receipt(ref:string,amount:string,d:Record<string,unknown>):Receipt|null {
    if (d.resultCode===0 && (!Number.isSafeInteger(d.transId) || Number(d.transId)<=0)) return null;
    return {ref,amount,txn:String(d.transId ?? 0),date:String(d.responseTime),
      status:d.resultCode===0?'succeeded':finalFailure(d.resultCode)?'failed':'unknown'};
  }
  verify(input:unknown) {
    const d=ipn.safeParse(input).data;
    if (!d || d.partnerCode!==this.partnerCode || d.orderId!==d.requestId || d.orderInfo!==info(d.orderId) ||
        !valid(d.signature,this.signature(fields,d))) return null;
    return this.receipt(d.orderId,String(d.amount),d);
  }
  async query(a:Attempt) {
    if (fixture) return null;
    const result=await this.send('query','accessKey orderId partnerCode requestId',a.merchant_ref);
    if (!result || result.amount!==money(a.amount_vnd)) return null;
    return this.receipt(a.merchant_ref,a.amount_vnd,result);
  }
  async refund(a:Attempt,r:Refund,reconcile:boolean):Promise<RefundResult> {
    if (fixture) return reconcile?{status:'succeeded',reference:r.id}:{status:'pending'};
    const orderId=r.id.replaceAll('-','');
    const amount=money(r.amount);
    const result=reconcile ? await this.send('refund/query','accessKey orderId partnerCode requestId',orderId) :
      await this.send('refund','accessKey amount description orderId partnerCode requestId transId',orderId,
        {amount,description:'MuaNe refund',transId:Number(a.provider_txn_id)},orderId);
    if (!result) return {status:'pending'};
    // A response may contain several refunds. Only one unambiguous matching row is evidence.
    let data:Record<string,unknown>=result;
    if (Array.isArray(result.refundTrans)) {
      const matches=z.array(z.object({orderId:z.string(),amount:z.int(),transId:z.int(),resultCode:z.int(),
        currency:z.literal('VND').optional()})).safeParse(result.refundTrans).data?.filter(v=>v.orderId===orderId);
      if (result.resultCode!==0 || matches?.length!==1) return {status:'pending'};
      data=matches[0];
    } else if (reconcile) return {status:'pending'};
    if (!data || data.amount!==amount) return {status:'pending'};
    if (data.resultCode===0 && Number.isSafeInteger(data.transId) && Number(data.transId)>0) {
      return {status:'succeeded',reference:String(data.transId)};
    }
    return {status:finalFailure(data.resultCode)?'failed':'pending'};
  }
}
