'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BadgeCheck, Box, Check, CreditCard, LockKeyhole, MapPin, ShieldCheck, Truck } from 'lucide-react';
import type { Address, Preview, Provider, ShopQuote } from '@muane/contracts';
import { vnd } from '@/lib/format';
import { useCart } from './cart-provider';
import { Photo } from './photo';

export const labels = { cod:'Thanh toán khi nhận hàng', vnpay:'VNPAY', momo:'MoMo' };
export const addressText = (a:Address) => [a.detail,a.ward,a.district,a.province].join(', ');
export function Lines({group}:{group:ShopQuote}) {
  return <>{group.items.map(i=><div className="order-line" key={i.variantId}>
    <div><Photo src={i.image} alt={i.name} eager/></div>
    <p><b>{i.name}</b><small>{i.variant} × {i.qty}</small></p>
    <strong>{vnd(String(BigInt(i.price)*BigInt(i.qty)))}</strong>
  </div>)}</>;
}

export function Access() {
  const {ready,signIn,error}=useCart();
  return <main className="wrap checkout"><p role="status">{error || (ready?'Đăng nhập để tiếp tục.':'Đang tải tài khoản…')}</p>
    {ready && <button className="button" onClick={signIn}>Đăng nhập</button>}</main>;
}
export function CheckoutPage() {
  const {sessionId}=useCart();
  return <CheckoutForm key={sessionId}/>;
}
function CheckoutForm() {
  const {account,ready,request}=useCart();
  const [addresses,setAddresses]=useState<Address[]>([]);
  const [address,setAddress]=useState('');
  const [editing,setEditing]=useState(false);
  const [method,setMethod]=useState<Provider|'cod'>('cod');
  const [quote,setQuote]=useState<Preview>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [rev,reload]=useState(0);
  const lock=useRef(false);
  const ids=()=>new URLSearchParams(location.search).get('ids')?.split(',') ?? [];
  useEffect(()=>{
    if(!ready || !account) return;
    let current=true;
    void request<Address[]>('/addresses').then(rows=>{
      if(current) {setAddresses(rows);setAddress(rows[0]?.id ?? '');setEditing(!rows.length);}
    }).catch(e=>{if(current)setError(e.message);});
    return ()=>{current=false;};
  },[ready,account]);
  useEffect(()=>{
    if(!address || !account || !ready) return;
    let current=true;
    setQuote(undefined);
    void request<Preview>('/checkout/preview',{ids:ids(),addressId:address}).then(q=>{
      if(current) {setQuote(q);setMethod(m=>m==='cod'||q.methods.includes(m)?m:'cod');}
    }).catch(e=>{if(current)setError(e.message);});
    return ()=>{current=false;};
  },[address,rev,ready,account]);
  if(!account || !ready) return <Access/>;

  async function save(form:FormData) {
    setBusy(true);setError('');
    try {
      const a=await request<Address>('/addresses',Object.fromEntries(form));
      setAddresses([a,...addresses]);setAddress(a.id);setEditing(false);
    } catch(e){setError((e as Error).message);}
    finally {setBusy(false);}
  }
  async function place() {
    if(!quote || lock.current) return;
    lock.current=true;setBusy(true);setError('');
    const slot='muane:checkout:'+quote.confirmation+':'+method;
    try {
      const key=sessionStorage.getItem(slot) ?? crypto.randomUUID();
      sessionStorage.setItem(slot,key);
      const result=await request<{id:string}>('/checkout',{ids:ids(),addressId:address,method,confirmation:quote.confirmation},key);
      sessionStorage.removeItem(slot);
      location.replace('/don-mua?id='+result.id+(method==='cod'?'&placed=1':''));
    } catch(e){
      const message=(e as Error).message;
      setError(message);
      if(/đổi|tồn|khả dụng/.test(message)) reload(n=>n+1);
      setBusy(false);lock.current=false;
    }
  }
  const shipping=quote?.orders.reduce((sum,o)=>sum+BigInt(o.shippingFee),0n) ?? 0n;
  return <main id="noi-dung" className="wrap checkout">
    <div className="checkout-head">
      <h1><a href="/gio-hang" aria-label="Về giỏ hàng"><ArrowLeft/></a>Thanh toán</h1>
      <div className="steps"><i><Check size={16}/></i> Giỏ hàng<hr/><i>2</i> Thanh toán<hr/><i>3</i> Hoàn tất</div>
    </div>
    {error && <p role="alert" className="order-alert">{error} <button onClick={()=>{setError('');reload(n=>n+1);}}>Kiểm tra lại</button></p>}
    <div className="pay-layout"><section>
      <div className="order-box address">
        <h2><MapPin/>Địa chỉ nhận hàng
          {addresses.length>0 && <button disabled={busy} onClick={()=>setEditing(!editing)}>{editing?'Đóng':'Thay đổi'}</button>}</h2>
        {editing ? <>
          {addresses.map(a=><button className="pick-address" key={a.id} onClick={()=>{setAddress(a.id);setEditing(false);}}>
            <b>{a.receiver}</b> · {addressText(a)}</button>)}
          <form className="address-grid" onSubmit={e=>{e.preventDefault();void save(new FormData(e.currentTarget));}}>
            {Object.entries({receiver:'Người nhận',phone:'Điện thoại',province:'Tỉnh / thành phố',district:'Quận / huyện',
              ward:'Phường / xã',detail:'Số nhà, tên đường'}).map(([k,label])=><label key={k}>{label}
              <input name={k} required minLength={2} maxLength={120} pattern={k==='phone'?'0[0-9]{9}':undefined}/></label>)}
            <button className="button" disabled={busy}>Lưu địa chỉ</button>
          </form>
        </> : quote ? <><b>{quote.address.receiver}</b> · {quote.address.phone}<p>{addressText(quote.address)}</p></> :
          <p role="status">{error?'Chưa thể xác nhận đơn.':'Đang kiểm tra giỏ hàng…'}</p>}
      </div>
      {quote && <><h2 className="pack-title">Giao hàng theo shop</h2>
        {quote.orders.map((o,i)=><article className="order-box parcel" key={o.shopId}>
          <h3><i>{o.shopName[0]}</i>Kiện {i+1} · {o.shopName}<BadgeCheck size={19}/></h3>
          <Lines group={o}/>
          <footer><Truck size={21}/>Phí giao {vnd(o.shippingFee)} <span>Tổng kiện</span><b>{vnd(o.total)}</b></footer>
        </article>)}</>}
    </section>
    <aside className="order-box bill">
      <h2>Phương thức thanh toán</h2>
      {(['cod',...quote?.methods ?? []] as const).map(m=><label className="pay-option" key={m}>
        <input type="radio" name="method" checked={method===m} disabled={busy} onChange={()=>setMethod(m)}/>
        {m==='cod'?<Box/>:<CreditCard/>}{labels[m]} {m!=='cod' && <small>{quote?.fixture?'Mô phỏng':'Sandbox'}</small>}
      </label>)}
      {quote && <>
        <hr/><p>Tiền hàng <b>{vnd(String(BigInt(quote.total)-shipping))}</b></p>
        <p>Phí vận chuyển <b>{vnd(String(shipping))}</b></p>
        <hr/><p className="order-total">Tổng thanh toán <strong>{vnd(quote.total)}</strong></p>
        <button className="button" disabled={busy || editing} onClick={place}><LockKeyhole size={22}/>{busy?'Đang xử lý…':'Đặt hàng'}</button>
        <div className="safe"><ShieldCheck size={19}/>{method==='cod'?'Thu riêng theo từng kiện':'Một lần thanh toán cho tất cả shop'}</div>
      </>}
    </aside></div>
  </main>;
}
