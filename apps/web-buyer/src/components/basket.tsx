'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, CircleAlert, Minus, Plus, ShoppingBag, ShoppingCart, Store, Trash2 } from 'lucide-react';
import { maxQuantity, type CartItem } from '@muane/contracts';
import { detailUrl, vnd } from '@/lib/format';
import { Photo } from './photo';
import { useCart, quote } from './cart-provider';

function Quantity({ qty, change, busy }: { qty: number; change: (n: number) => void; busy: boolean }) {
  return <div className="stepper">
    <button aria-label="Giảm số lượng" disabled={busy || qty <= 1} onClick={() => change(qty - 1)}><Minus size={18}/></button>
    <output>{qty}</output>
    <button aria-label="Tăng số lượng" disabled={busy || qty >= maxQuantity} onClick={() => change(qty + 1)}><Plus size={18}/></button>
  </div>;
}

function warning(item: CartItem) {
  if (item.status === 'hidden') return 'Đã ẩn hoặc không còn bán';
  if (item.status === 'out') return 'Đã hết hàng';
  if (item.status === 'short') return 'Chỉ còn ' + item.available + ' sản phẩm. Vui lòng giảm số lượng.';
  if (item.status === 'unavailable') return 'Dịch vụ gián đoạn. Chưa xác nhận được giá hoặc tồn kho.';
  return '';
}

function Feedback() {
  const { notice, error, run } = useCart();
  return <>{error && <p role="alert" className="cart-error">{error} <button onClick={() => void run('read')}>Tải lại</button></p>}
    {notice && <p role="status" className="cart-success"><CheckCircle2 size={20}/>{notice}</p>}</>;
}

export function AddToCart({ variantId }: { variantId: string }) {
  const { base, run, busy, view } = useCart();
  const [qty, setQty] = useState(1);
  const [item, setItem] = useState<CartItem>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    quote(base, [{ variantId, qty: 1 }]).then(result => {
      if (live) setItem(result.items[0]);
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [base, variantId]);
  const existing = view.items.find(row => row.variantId === variantId);
  const reason = existing && warning(existing);
  return <div className="purchase">
    <div className="count-row"><b>Số lượng</b><Quantity qty={qty} change={setQty} busy={busy}/>
      <span>{failed ? 'Chưa tải được tồn kho' : !item ? 'Đang kiểm tra…' :
        warning(item) || 'Còn ' + item.available + ' sản phẩm'}</span>
    </div>
    <div className="buy-actions">
      <button className="button" disabled={busy || item?.status !== 'ok'} onClick={() => void run('add', { variantId, qty })}>
        <ShoppingCart/>Thêm vào giỏ</button>
      <a className="button" href="/gio-hang">Xem giỏ hàng<ArrowRight size={21}/></a>
    </div>
    <Feedback/>
    {reason && <p className="cart-error">{reason}</p>}
  </div>;
}

export function Basket() {
  const { account, view, busy, ready, run, signIn } = useCart();
  const groups = new Map<string, CartItem[]>();
  const [excluded, setExcluded] = useState<string[]>([]);
  const selected = (i: CartItem) => !excluded.includes(i.variantId);
  for (const item of view.items) {
    const key = item.product?.shop.id ?? 'unknown';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  const chosen = view.items.filter(i => selected(i) && i.status === 'ok');
  const subtotal = chosen.reduce((sum, i) => sum + BigInt(i.product!.price) * BigInt(i.qty), 0n);
  const count = view.items.filter(selected).reduce((sum, i) => sum + i.qty, 0);
  return <main className="wrap basket" id="noi-dung">
    <section>
      <div className="basket-title"><h1>Giỏ hàng</h1><span>{account ? 'Tài khoản' : 'Giỏ khách'}</span></div>
      <Feedback/>
      {!ready ? busy && <p role="status">Đang tải giỏ hàng…</p> : !view.items.length ?
        <div className="notice"><ShoppingBag size={55}/><h2>Giỏ hàng đang trống</h2>
          <a href="/" className="button">Khám phá sản phẩm <ArrowRight size={18}/></a></div> :
        <>
          <div className="all-row">
            <label><input type="checkbox" checked={view.items.every(selected)}
              onChange={e => setExcluded(e.target.checked ? [] : view.items.map(i => i.variantId))}/>
              Chọn tất cả ({view.items.length})</label>
            <button disabled={busy} onClick={() => void run('read')}>Cập nhật giá và tồn</button>
          </div>
          {Array.from(groups, ([key, rows]) => <section className="shop-group" key={key}>
            <h2><span><Store size={21}/></span>{rows[0].product?.shop.name ?? 'Chưa có thông tin cửa hàng'}</h2>
            {rows.map(item => {
              const { product: p, variantId, qty } = item;
              return <article className="basket-line" key={variantId}>
                <input type="checkbox" checked={selected(item)} aria-label={'Chọn ' + (p?.variant ?? variantId)}
                  onChange={e => setExcluded(e.target.checked ? excluded.filter(v => v !== variantId) : [...excluded, variantId])}/>
                <div className="basket-photo"><Photo src={p?.image ?? null} alt={p?.name ?? ''} eager/></div>
                <div className="line-name">{p ? <><a href={detailUrl(p.productId)}>{p.name}</a>
                  <span>{p.variant}</span><small>{vnd(p.price)} / sản phẩm</small></> : <small>Mã {variantId}</small>}</div>
                <Quantity qty={qty} busy={busy} change={next => void run('set', { variantId, qty: next })}/>
                <strong>{p ? vnd(String(BigInt(p.price) * BigInt(qty))) : '—'}</strong>
                <button className="trash" disabled={busy} aria-label={'Xoá ' + (p?.name ?? variantId)}
                  onClick={() => void run('remove', item)}><Trash2 size={21}/></button>
                {view.limited.includes(variantId) && <p className="line-warning">Đã giới hạn còn {maxQuantity} sản phẩm.</p>}
                {item.status !== 'ok' && <p className="line-warning" role="alert"><CircleAlert size={18}/>{warning(item)}</p>}
              </article>;
            })}
          </section>)}
        </>}
    </section>
    {ready && !!view.items.length && <aside className="cart-summary">
      <h2>Tóm tắt giỏ hàng</h2>
      {!account && <button className="signin-hint" onClick={signIn} disabled={busy}>Đăng nhập để lưu và gộp giỏ<ArrowRight size={18}/></button>}
      <p><span>Đã chọn</span><b>{count} sản phẩm</b></p>
      <p><span>Tiền hàng đủ tồn</span><b>{vnd(String(subtotal))}</b></p>
      {view.items.some(i => selected(i) && i.status !== 'ok') && <small>Dòng có cảnh báo chưa được tính vào tạm tính.</small>}
      <p className="subtotal">Tạm tính <strong>{vnd(String(subtotal))}</strong></p>
      <button className="button" disabled={busy || !count || view.items.some(i => selected(i) && i.status!=='ok')}
        onClick={() => {
          if (!account) return signIn();
          location.assign('/thanh-toan?ids='+view.items.filter(selected).map(i=>i.variantId).join(','));
        }}>Mua hàng</button>
      <small>Thêm vào giỏ chưa giữ hàng. Giá và tồn kho có thể thay đổi.</small>
    </aside>}
  </main>;
}
