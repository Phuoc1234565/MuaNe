import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { z } from 'zod';
import { type Adapter, type Attempt, type Receipt, type Refund, type RefundResult,
  fixture, sign, valid, secureUrl, returnUrl, post } from './adapter';

type Fields = Record<string,string>;
const strings = z.record(z.string().regex(/^vnp_[A-Za-z0-9_]+$/),z.string().max(2048));
// vnp_Amount is numeric[1,12] after multiplying whole VND by 100.
const maxVnd = 9_999_999_999n;
function amountField(value: string) {
  const vnd = BigInt(value);
  if (vnd < 1n || vnd > maxVnd) throw new RangeError('Outside VNPAY limits');
  return String(vnd * 100n);
}
const stamp = (d: Date) => new Date(d.getTime()+7*3600000).toISOString().slice(0,19).replace(/\D/g,'');
const info = (ref: string) => 'MuaNe ' + ref;
function canonical(data: Fields) {
  return Object.keys(data).sort().map(k => k+'='+encodeURIComponent(data[k]).replace(/%20/g,'+')).join('&');
}
const digest = (p: Fields, keys: string) => keys.split(' ').map(k => p['vnp_'+k] ?? '').join('|');

export class Vnpay implements Adapter {
  max = maxVnd;
  static configured() {
    return fixture ? !!process.env.FIXTURE_KEY : secureUrl(process.env.SANDBOX_RETURN_URL) &&
      /^[A-Z0-9]{8}$/.test(process.env.VNPAY_TMN_CODE ?? '') && !!isIP(process.env.VNPAY_SERVER_IP ?? '') &&
      (process.env.VNPAY_HASH_SECRET?.length ?? 0) >= 16;
  }
  private code = fixture ? 'MNTEST01' : process.env.VNPAY_TMN_CODE!;
  private secret = fixture ? process.env.FIXTURE_KEY! : process.env.VNPAY_HASH_SECRET!;
  private ip = fixture ? '127.0.0.1' : process.env.VNPAY_SERVER_IP!;
  private hash(s: string) { return sign(this.secret,s,'sha512'); }

  async create(a: Attempt) {
    const data = canonical({
      vnp_Version:'2.1.0', vnp_Command:'pay', vnp_TmnCode:this.code, vnp_Locale:'vn', vnp_CurrCode:'VND',
      vnp_TxnRef:a.merchant_ref, vnp_OrderInfo:info(a.merchant_ref), vnp_OrderType:'other',
      vnp_Amount:amountField(a.amount_vnd), vnp_ReturnUrl:returnUrl(a), vnp_IpAddr:this.ip,
      vnp_CreateDate:stamp(a.created_at), vnp_ExpireDate:stamp(a.expires_at)
    });
    return 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?'+data+'&vnp_SecureHash='+this.hash(data);
  }

  private receipt(d: Fields, query = false): Receipt | null {
    const ref = d.vnp_TxnRef;
    if (d.vnp_TmnCode !== this.code || !/^[a-f0-9]{32}$/.test(ref) || (!query && d.vnp_OrderInfo !== info(ref)) ||
      (d.vnp_CurrCode !== undefined && d.vnp_CurrCode !== 'VND') || !/^[1-9]\d{0,9}00$/.test(d.vnp_Amount) ||
      !/^\d{2}$/.test(d.vnp_ResponseCode) || !/^\d{2}$/.test(d.vnp_TransactionStatus)) return null;
    const succeeded = d.vnp_ResponseCode === '00' && d.vnp_TransactionStatus === '00';
    if (succeeded && (!/^[1-9]\d{0,14}$/.test(d.vnp_TransactionNo) || !/^\d{14}$/.test(d.vnp_PayDate))) return null;
    const failed = d.vnp_TransactionStatus === '02' && (query || d.vnp_ResponseCode !== '00');
    return { ref, amount:String(BigInt(d.vnp_Amount)/100n), txn:d.vnp_TransactionNo ?? '', date:d.vnp_PayDate ?? '',
      status: succeeded ? 'succeeded' : failed ? 'failed' : 'unknown' };
  }

  verify(input: unknown) {
    const data = strings.safeParse(input).data;
    if (!data) return null;
    const signature = data.vnp_SecureHash;
    delete data.vnp_SecureHash;
    delete data.vnp_SecureHashType;
    if (!signature || !valid(signature,this.hash(canonical(data)))) return null;
    return this.receipt(data);
  }

  private async api(a: Attempt, refund?: Refund) {
    const cmd = refund ? 'refund' : 'querydr';
    const body: Fields = {
      vnp_RequestId:(refund?.id ?? randomUUID()).replaceAll('-',''), vnp_Version:'2.1.0', vnp_Command:cmd,
      vnp_TmnCode:this.code, vnp_TxnRef:a.merchant_ref, vnp_TransactionDate:stamp(a.created_at),
      vnp_CreateDate:stamp(new Date()), vnp_IpAddr:this.ip, vnp_OrderInfo:info(a.merchant_ref)
    };
    if (refund) Object.assign(body, { vnp_TransactionType:refund.amount === a.amount_vnd ? '02' : '03',
      vnp_Amount:amountField(refund.amount), vnp_TransactionNo:a.provider_txn_id, vnp_CreateBy:'MuaNe' });
    const keys = 'RequestId Version Command TmnCode ' + (refund ?
      'TransactionType TxnRef Amount TransactionNo TransactionDate CreateBy ' : 'TxnRef TransactionDate ') +
      'CreateDate IpAddr OrderInfo';
    body.vnp_SecureHash = this.hash(digest(body,keys));
    const raw = await post('https://sandbox.vnpayment.vn/merchant_webapi/api/transaction',body);
    const data: Fields = {};
    for (const [k,v] of Object.entries(raw)) {
      if (v != null && typeof v !== 'string' && !Number.isSafeInteger(v)) return null;
      data[k] = v == null ? '' : String(v);
    }
    const fields = 'ResponseId Command ResponseCode Message TmnCode TxnRef Amount BankCode PayDate TransactionNo '+
      'TransactionType TransactionStatus OrderInfo'+(refund ? '' : ' PromotionCode PromotionAmount');
    if (!data.vnp_SecureHash || !valid(data.vnp_SecureHash,this.hash(digest(data,fields))) ||
      data.vnp_ResponseCode !== '00' || data.vnp_TmnCode !== this.code || data.vnp_TxnRef !== a.merchant_ref ||
      data.vnp_Command !== cmd || data.vnp_TransactionType !== (body.vnp_TransactionType ?? '01') ||
      (data.vnp_CurrCode !== undefined && data.vnp_CurrCode !== 'VND') ||
      data.vnp_Amount !== amountField(refund?.amount ?? a.amount_vnd)) return null;
    return data;
  }

  async query(a: Attempt) {
    if (fixture) return null;
    const data = await this.api(a);
    return data ? this.receipt(data,true) : null;
  }

  async refund(a: Attempt, r: Refund, reconcile: boolean): Promise<RefundResult> {
    if (fixture) return reconcile ? { status:'succeeded', reference:r.id } : { status:'pending' };
    // querydr describes the original payment. It cannot prove this specific partial refund succeeded.
    if (reconcile) return { status:'pending' };
    const d = await this.api(a,r);
    return { status:d?.vnp_TransactionStatus === '00' && /^[1-9]\d{0,14}$/.test(d.vnp_TransactionNo) ? 'succeeded' :
      d?.vnp_TransactionStatus === '02' ? 'failed' : 'pending', reference:d?.vnp_TransactionNo };
  }
}
