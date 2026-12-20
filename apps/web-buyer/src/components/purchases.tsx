'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardList, Clock3, Package, PackageCheck, Store } from 'lucide-react';
import type { Checkout, Provider } from '@muane/contracts';
import { vnd } from '@/lib/format';
import { useCart } from './cart-provider';
import { Access, addressText, labels, Lines } from './checkout';

const names:Record<string,string>={ pending:'Đang giữ hàng',stock_reserved:'Đã giữ hàng',awaiting_payment:'Chờ thanh toán',
  paid:'Đã thanh toán',shipping:'Đang giao',completed:'Hoàn tất',cancelled:'Đã hủy',delivery_failed:'Giao thất bại',returned:'Đã nhận hàng hoàn' };
const stamp=(s:string)=>new Date(s).toLocaleString('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const number=(id:string)=>'#MN'+id.slice(0,8).toUpperCase();
const filters:Record<string,string[]>={'Tất cả':[],'Chờ xác nhận':['pending','stock_reserved','awaiting_payment','paid'],
  'Đang giao':['shipping'],'Hoàn tất':['completed'],'Đã hủy':['cancelled','delivery_failed','returned']};

export function Purchases(){
  const {sessionId}=useCart();
  return <AccountPurchases key={sessionId}/>;
}
function AccountPurchases(){
  const {account,ready,request,run}=useCart();
  const [list,setList]=useState<Checkout[]>();
  const [filter,setFilter]=useState('Tất cả');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [version,reload]=useState(0);
  const updated=useRef(false);
  const id=typeof window==='undefined'?null:new URLSearchParams(location.search).get('id');
  useEffect(()=>{
    if(!account || !ready) return;
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      try {
        const rows=id?[await request<Checkout>('/checkouts/'+encodeURIComponent(id))]:await request<Checkout[]>('/checkouts');
        if(!active) return;
        setList(rows);
        if(id && !updated.current && rows[0].orders.every(o=>o.status!=='pending' && o.operation!=='sync')) {
          updated.current=true;
          void run('read');
        }
        if(rows.some(x=>x.orders.some(o=>o.operation || ['pending','awaiting_payment','stock_reserved'].includes(o.status)) ||
          x.orders.some(o=>o.refundDue && !x.payment?.refunds.some(r=>r.shopOrderId===o.id && !['late','duplicate'].includes(r.reason))) ||
          x.payment?.refunds.some(r=>['requested','pending'].includes(r.status)))) timer=setTimeout(refresh,id?2000:7000);
      }catch(e){if(active)setError((e as Error).message);}
    }
    void refresh();
    return ()=>{active=false;clearTimeout(timer);};
  },[account,ready,id,version]);
  if(!account || !ready) return <Access/>;
  const shown=list?.filter(x=>!filters[filter].length || x.orders.some(o=>filters[filter].includes(o.status)));
  async function act(x:Checkout,orderId?:string,provider?:Provider){
    if(busy) return;
    setBusy(true);setError('');
    try {
      if(provider) {
        const slot='muane:retry:'+x.id+':'+x.payment?.requestKey+':'+provider;
        const k=sessionStorage.getItem(slot) ?? crypto.randomUUID();
        sessionStorage.setItem(slot,k);
        await request('/checkouts/'+x.id+'/retry',{provider},k);
        sessionStorage.removeItem(slot);
      } else await request('/orders/'+orderId+'/cancel',{});
      reload(v=>v+1);
    } catch(e){setError((e as Error).message);}
    finally {setBusy(false);}
  }
  const placed=list?.[0];
  if(id && placed && placed.method==='cod' && new URLSearchParams(location.search).has('placed') &&
    placed.orders.every(o=>o.status==='stock_reserved' && !o.operation)) {
    return <main className="wrap confirmed" id="noi-dung">
      <div className="confirmation-steps"><CheckCircle2/> Giỏ hàng <hr/><CheckCircle2/> Thanh toán <hr/><CheckCircle2/> Hoàn tất</div>
      <PackageCheck className="placed-icon" size={88} strokeWidth={1.5}/>
      <h1>Đặt hàng thành công!</h1>
      <p>Đã giữ hàng đến {stamp(placed.expiresAt)}. Bạn thanh toán khi nhận từng kiện.</p>
      <article className="order-box">
        <header><b>Đơn {number(placed.id)}</b><span className="cod">Chưa thu tiền</span><strong>{vnd(placed.total)}</strong></header>
        {placed.orders.map(o=><section key={o.id}>
          <h3><Store size={17}/>{o.shopName}<span>{vnd(o.total)} gồm phí giao</span></h3>
          <Lines group={o}/>
        </section>)}
      </article>
      <footer><a href="/">Tiếp tục mua sắm</a><a href={'/don-mua?id='+id}>Theo dõi đơn</a></footer>
    </main>;
  }
  return <main className="wrap purchases" id="noi-dung">
    <nav><h2><Package/>MuaNè</h2>
      <a href="/don-mua" aria-current="page"><ClipboardList size={20}/>Đơn của tôi</a>
      <a href="/"><Store size={20}/>Tiếp tục mua sắm</a>
    </nav>
    <section>
      <div className="purchase-head"><h1>{id?<><a href="/don-mua" aria-label="Danh sách đơn"><ArrowLeft/></a>Chi tiết đơn</>:'Đơn mua của tôi'}</h1>
        <button disabled={busy} onClick={()=>{setError('');reload(v=>v+1);}}>Cập nhật</button></div>
      {!id && <div className="order-filters">{Object.keys(filters).map(k=><button key={k} aria-pressed={filter===k}
        onClick={()=>setFilter(k)}>{k}</button>)}</div>}
      {error && <p className="order-alert" role="alert">{error}</p>}
      {!list && !error && <p role="status">Đang tải đơn hàng…</p>}
      {shown?.length===0 && <p>Chưa có đơn hàng trong mục này.</p>}
      {shown?.map(x=>{
        const p=x.payment;
        const waiting=x.orders.every(o=>o.status==='awaiting_payment');
        const reserved=x.orders.some(o=>['stock_reserved','awaiting_payment'].includes(o.status));
        const pending=x.orders.some(o=>o.status==='pending' || o.operation==='sync' || (x.method!=='cod' && o.status==='stock_reserved'));
        const method=p?.provider ?? x.method;
        const status=pending?'Đang giữ hàng':waiting?x.canRetry?'Giao dịch chưa thành công':'Đang xác nhận giao dịch':
          x.orders.every(o=>o.status==='cancelled')?'Đã hủy':x.method==='cod'?'Đặt hàng thành công':
          x.orders.some(o=>o.refundDue)?'Đã thanh toán · có yêu cầu hoàn':
          x.orders.some(o=>['paid','shipping','completed','delivery_failed','returned'].includes(o.status))?
            'Đã thanh toán':'Đang xác nhận giao dịch';
        return <article className="purchase" key={x.id}>
          <header><b>Đơn {number(x.id)}</b><span>{stamp(x.createdAt)}</span><strong>{vnd(x.total)}</strong></header>
          <div className="pay-state" aria-live="polite">
            <div>{waiting || pending?<Clock3/>:<CheckCircle2/>}<b>{status}</b>
              <span>{labels[method]}{method!=='cod' && p && (p.fixture?' · Mô phỏng':' · Sandbox')}</span></div>
            {reserved && <small>Giữ hàng đến {stamp(x.expiresAt)}</small>}
            {waiting && p?.link && <a className="button" href={p.link}>Mở {labels[p.provider]} Sandbox <ArrowRight size={18}/></a>}
            {waiting && x.canRetry && <div className="retry-options">{x.methods.map(m=><button disabled={busy} key={m}
              onClick={()=>void act(x,undefined,m)}>Thử lại với {labels[m]}</button>)}</div>}
            {waiting && !x.orders.some(o=>o.operation) && <button className="cancel-order" disabled={busy}
              onClick={()=>void act(x,x.orders[0].id)}>Hủy cả lượt đặt</button>}
          </div>
          {id && <p className="delivery-address"><b>{x.address.receiver}</b> · {addressText(x.address)}</p>}
          {x.orders.map(o=><section className="order-box parcel" key={o.id}>
            <h3><Store size={20}/>{o.shopName} <small>{number(o.id)}</small>
              <span>{o.operation?'Đang xử lý':names[o.status]}</span></h3>
            <Lines group={o}/>
            <footer>{o.cod && <b className={'cod '+o.cod}>{o.cod==='uncollected'?'Chưa thu tiền':o.cod==='collected'?'Đã thu COD':'Thu thất bại'}</b>}
              <span>Phí giao {vnd(o.shippingFee)}</span><strong>{vnd(o.total)}</strong></footer>
            {p?.refunds.filter(r=>r.shopOrderId===o.id).map((r,i)=><p className="refund" key={i}>
              {r.reason==='duplicate'?'Khoản thu trùng · ':r.reason==='late'?'Khoản thu muộn · ':''}
              {r.status==='succeeded'?'Đã hoàn tiền':r.status==='failed'?'Hoàn tiền thất bại':'Đang đối soát hoàn tiền'} · {vnd(r.amount)}</p>)}
            {o.refundDue && !p && <p role="status">Đang kiểm tra trạng thái hoàn tiền.</p>}
            {id && <div className="trail">{o.history.map((h,i)=><div key={i}><b>{stamp(h.at)}</b> {h.note}</div>)}
              {!pending && !o.operation && ['paid','stock_reserved'].includes(o.status) &&
                <button disabled={busy} onClick={()=>void act(x,o.id)}>Hủy đơn shop</button>}</div>}
          </section>)}
          {!id && <a className="order-detail" href={'/don-mua?id='+x.id}>Chi tiết đơn <ArrowRight size={17}/></a>}
        </article>;
      })}
    </section>
  </main>;
}
