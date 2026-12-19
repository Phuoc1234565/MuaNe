import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, CircleCheck, PackagePlus, Pencil, RefreshCw, X } from 'lucide-react';
import { maxRestock, type Product, type Stock } from '@muane/contracts';
import type { Api } from '@/lib/api';
import { price, statuses } from '@/lib/utils';
import { Button } from './ui/button';
import { SellerImage } from './seller-image';

type Variant = Product['variants'][number];

export function StockPanel({ api, product, back, edit }: {
  api: Api; product: Product; back: () => void; edit: () => void;
}) {
  const [stocks, setStocks] = useState<Stock[]>();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [variant, setVariant] = useState<Variant>();
  const [qty, setQty] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [formError, setFormError] = useState('');
  const modal = useRef<HTMLDialogElement>(null);
  const selected = stocks?.find(s => s.variantId === variant?.id);
  const quantity = Number(qty);
  const valid = /^[1-9]\d*$/.test(qty) && quantity <= maxRestock;
  const key = 'muane:restock:' + variant?.id;
  useEffect(() => {
    let live = true;
    setError('');
    setStocks(undefined);
    api.request<Stock[]>('/inventory/stocks', {
      method: 'POST', body: JSON.stringify({ ids: product.variants.map(v => v.id) })
    }).then(rows => { if (live) setStocks(rows); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [api, product, retry]);

  function open(v: Variant) {
    setQty('');
    setFormError('');
    setSuccess('');
    setVariant(v);
    modal.current?.showModal();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || !selected || !variant || busy) return;
    setBusy(true);
    setFormError('');
    try {
      // Keep the operation ID across a lost response and a tab reload.
      const pending = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      const operationId = pending?.quantity === quantity ? pending.operationId : crypto.randomUUID();
      const body = JSON.stringify({ variantId: selected.variantId, operationId, quantity });
      sessionStorage.setItem(key, body);
      await api.request('/inventory/restock', { method: 'POST', body });
      sessionStorage.removeItem(key);
      modal.current?.close();
      setSuccess('Đã nhập ' + quantity + ' sản phẩm cho SKU ' + variant.sku + '.');
      setRetry(n => n + 1);
    } catch (e) { setFormError((e as Error).message); }
    finally { setBusy(false); }
  }

  return <div className="stock-panel">
    <button className="back-products" onClick={back}><ArrowLeft/>Danh sách sản phẩm</button>
    <section className="panel stock-hero">
      {product.images.length > 0 && <SellerImage api={api} path={product.images[0].url} alt={product.name}/>}
      <div>
        <h1>{product.name}</h1>
        <span className={'badge ' + product.status}>{statuses[product.status]}</span>
      </div>
      <Button variant="outline" onClick={edit}><Pencil size={19}/>Sửa thông tin</Button>
    </section>
    <section className="panel stock-grid">
      <div className="stock-heading"><h2>Phân loại &amp; tồn kho</h2>
        <Button variant="ghost" size="sm" onClick={() => setRetry(n => n + 1)}><RefreshCw size={18}/>Tải lại</Button>
      </div>
      {success && <p className="notice" role="status"><CircleCheck/>{success}</p>}
      {error ? <p role="alert" className="error">{error}</p> : !stocks ?
        <p className="muted" role="status">Đang tải tồn kho…</p> : <>
          <div className="stock-count"><span>{product.variants.length} phân loại</span>
            <span>Tổng tồn thực <b>{stocks.reduce((total, row) => total + row.onHand, 0)}</b></span></div>
          <table><thead><tr><th>Phân loại / SKU</th><th>Giá bán</th>
            <th>Tồn thực</th><th>Đang giữ</th><th>Khả dụng</th><th>Thao tác</th></tr></thead>
            <tbody>{product.variants.map(v => {
              const row = stocks.find(s => s.variantId === v.id)!;
              return <tr key={v.id}>
                <th scope="row">{v.name}<small>{v.sku}</small></th>
                <td>{price(v.salePrice ?? v.price)}</td>
                <td data-title="Tồn thực">{row.onHand}</td>
                <td data-title="Đang giữ">{row.reserved}</td>
                <td data-title="Khả dụng"><strong className={row.available ? 'in-stock' : 'no-stock'}>{row.available}</strong></td>
                <td><Button size="sm" onClick={() => open(v)}><PackagePlus size={18}/>Nhập kho</Button></td>
              </tr>;
            })}</tbody>
          </table>
          <p className="stock-help">Khả dụng bằng tồn thực trừ số lượng đang giữ.</p>
        </>}
    </section>
    <dialog ref={modal} aria-labelledby="restock-title" onCancel={e => { if (busy) e.preventDefault(); }}>
      <form onSubmit={submit}>
        <div className="stock-heading"><h2 id="restock-title">Nhập kho</h2>
          <Button size="icon" variant="ghost" aria-label="Đóng" disabled={busy} onClick={() => modal.current?.close()}><X/></Button>
        </div>
        <div className="stock-target"><h3>{product.name}</h3><p>{variant?.name}</p><small>SKU {variant?.sku}</small></div>
        <label>Số lượng nhập
          <input inputMode="numeric" autoFocus value={qty} disabled={busy} required maxLength={8}
            placeholder="Nhập số nguyên dương" onChange={e => { setQty(e.target.value); setFormError(''); }}/>
        </label>
        {qty && !valid && <p className="error" role="alert">Nhập số nguyên từ 1 đến 1.000.000.</p>}
        <div className="stock-projection"><span>Tồn thực sau nhập</span>
          <b>{selected?.onHand} → {(selected?.onHand ?? 0) + (valid ? quantity : 0)}</b></div>
        {formError && <p role="alert" className="error">{formError}</p>}
        <div className="stock-buttons">
          <Button variant="outline" onClick={() => modal.current?.close()} disabled={busy}>Huỷ</Button>
          <Button type="submit" disabled={!valid || busy}><Check size={19}/>{busy ? 'Đang nhập…' : 'Xác nhận nhập'}</Button>
        </div>
      </form>
    </dialog>
  </div>;
}
