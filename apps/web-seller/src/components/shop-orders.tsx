'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, Box, CheckCircle2, ChevronRight, Clock3, Truck } from 'lucide-react';
import type { Checkout, ShopOrder } from '@muane/contracts';
import type { Api } from '@/lib/api';
import { price } from '@/lib/utils';
import { Button } from './ui/button';
import { SellerImage } from './seller-image';

const state:Record<string,string>={pending:'Đang giữ hàng',stock_reserved:'Chờ bàn giao',awaiting_payment:'Chờ thanh toán',
  paid:'Chờ bàn giao',shipping:'Đang giao',completed:'Hoàn tất',cancelled:'Đã hủy',delivery_failed:'Giao thất bại',returned:'Đã nhận hàng hoàn'};
const tabs=['Tất cả','Chờ bàn giao','Đang giao','Hoàn tất','Đã hủy'];
const number=(o:ShopOrder)=>'#MN'+o.id.slice(0,8).toUpperCase();
const time=(s:string)=>new Date(s).toLocaleString('vi-VN',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});

export function ShopOrders({api}:{api:Api}){
  const [rows,setRows]=useState<Checkout[]>();
  const [selected,select]=useState(()=>new URLSearchParams(location.search).get('don') || '');
  const [tab,filter]=useState(tabs[0]);
  const [term,search]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [version,refresh]=useState(0);
  useEffect(()=>{
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    async function load(){
      try {
        const result=selected?[await api.request<Checkout>('/seller/orders/'+encodeURIComponent(selected))]:
          await api.request<Checkout[]>('/seller/orders');
        if(!active) return;
        setRows(result);
        if(result.some(x=>x.orders[0].operation || ['pending','awaiting_payment','stock_reserved'].includes(x.orders[0].status))) {
          timer=setTimeout(load,result.some(x=>x.orders[0].operation)?750:5000);
        }
      }catch(e){if(active)setError((e as Error).message);}
    }
    void load();
    return ()=>{active=false;clearTimeout(timer);};
  },[api,selected,version]);
  function open(id:string) {
    history.replaceState(null,'','/?don='+id);
    setRows(undefined);select(id);setError('');
  }
  async function action(o:ShopOrder,name:string) {
    if(busy) return;
    setBusy(true);setError('');
    try{
      await api.request('/seller/orders/'+o.id+'/'+name,{method:'POST',body:'{}'});
      setRows([await api.request<Checkout>('/seller/orders/'+selected)]);
      refresh(n=>n+1);
    } catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  const alert=error && <p role="alert" className="error">{error}</p>;
  if(!rows) return alert || <p role="status">Đang tải đơn hàng…</p>;
  if(!selected){
    const shown=rows.filter(x=>(tab===tabs[0]||state[x.orders[0].status]===tab) &&
      number(x.orders[0]).toLowerCase().includes(term.trim().toLowerCase()));
    return <section className="panel seller-orders">
      <div className="order-tabs">{tabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>filter(t)}>{t}</button>)}</div>
      <input aria-label="Tìm mã đơn" placeholder="Tìm mã đơn" value={term} onChange={e=>search(e.target.value)}/>
      {alert}
      <div className="shop-row titles"><b>Mã đơn</b><b>Sản phẩm</b><b>Khách hàng</b><b>Tổng tiền</b><b>Trạng thái</b></div>
      {shown.map(x=>{
        const o=x.orders[0], item=o.items[0];
        return <button className="shop-row" key={o.id} onClick={()=>open(x.id)}>
          <b>{number(o)}</b><span>{item.image && <SellerImage api={api} path={item.image} alt=""/>}{item.name}</span>
          <span>{x.address.receiver}</span><b>{price(o.total)}</b>
          <span className={'shop-status '+o.status}>{o.operation?'Đang xử lý':state[o.status]}</span><ChevronRight size={18}/>
        </button>;
      })}
      {!shown.length && <p>Chưa có đơn hàng phù hợp.</p>}
    </section>;
  }
  const x=rows[0],o=x.orders[0],a=x.address;
  const canShip=o.status==='paid' || (o.status==='stock_reserved' && o.cod==='uncollected');
  const payment=o.cod==='uncollected'?'Chưa thu tiền':o.cod==='collected'?'Đã thu COD':o.cod==='failed'?'Thu thất bại':
    o.refundDue?'Đã yêu cầu hoàn tiền':['pending','stock_reserved','awaiting_payment','cancelled'].includes(o.status)?'Chưa xác nhận thu':'Đã thanh toán';
  return <section className="seller-orders">
    <button className="back-orders" disabled={busy} onClick={()=>open('')}><ArrowLeft size={19}/>Danh sách đơn hàng</button>
    <h1>Đơn {number(o)} <span className={'shop-status '+o.status}>{o.operation?'Đang xử lý':state[o.status]}</span></h1>
    {alert}
    <div className="handling"><div>
      <section className="panel">
        <h2>Sản phẩm trong đơn</h2>
        {o.items.map(i=><div className="shop-item" key={i.variantId}>
          {i.image?<SellerImage api={api} path={i.image} alt={i.name}/>:<Box/>}
          <p><b>{i.name}</b><small>{i.variant}</small></p><span>× {i.qty}</span>
          <b>{price(String(BigInt(i.price)*BigInt(i.qty)))}</b></div>)}
        <p className="sum-shop">Phí giao hàng <b>{price(o.shippingFee)}</b></p>
        <p className="sum-shop">Tổng đơn <b>{price(o.total)}</b></p>
        <strong className={'shop-status '+(o.cod==='collected'?'completed':'')}>{payment}</strong>
      </section>
      <section className="panel">
        <h2><Truck/>Thông tin vận chuyển</h2>
        <p className="sum-shop">Người nhận <span>{a.receiver} · {a.phone}</span></p>
        <p className="sum-shop">Địa chỉ <span>{[a.detail,a.ward,a.district,a.province].join(', ')}</span></p>
      </section>
    </div>
    <section className="panel shop-progress">
      <h2>Tiến độ xử lý</h2>
      {o.history.map((h,i)=><div className="milestone" key={i}><CheckCircle2 size={22}/><p>{h.note}<small>{time(h.at)}</small></p></div>)}
      {canShip && o.cod && <p className="shop-status"><Clock3 size={18}/>Giữ hàng đến {time(x.expiresAt)}</p>}
      {o.cod && <small>Mô phỏng bàn giao và thu COD theo từng đơn shop.</small>}
      {o.operation?<p role="status">Đang đối soát với kho…</p>:<>
        {canShip && <><Button disabled={busy} onClick={()=>action(o,'ship')}>Xác nhận bàn giao</Button>
          <Button variant="ghost" disabled={busy} onClick={()=>action(o,'cancel')}>Hủy đơn shop</Button></>}
        {o.status==='shipping' && o.cod==='uncollected' &&
          <Button disabled={busy} onClick={()=>action(o,'collect')}>Xác nhận đã thu COD</Button>}
        {o.status==='shipping' && !o.cod && <Button disabled={busy} onClick={()=>action(o,'complete')}>Xác nhận đã giao</Button>}
        {o.status==='shipping' && <Button variant="ghost" disabled={busy} onClick={()=>action(o,'fail')}>Giao thất bại</Button>}
        {o.status==='delivery_failed' && <Button disabled={busy} onClick={()=>action(o,'return')}>Xác nhận hàng đã về kho</Button>}
      </>}
    </section></div>
  </section>;
}
