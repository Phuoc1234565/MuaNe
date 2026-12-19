import { useEffect, useState } from 'react';
import { Boxes, ChevronLeft, ChevronRight, ImageIcon, Pencil, Plus, Search } from 'lucide-react';
import type { Product, ProductPage } from '@muane/contracts';
import type { Api } from '@/lib/api';
import { price, statuses } from '@/lib/utils';
import { Button } from './ui/button';
import { SellerImage } from './seller-image';

export function ProductList({ api, edit, inventory }: { api: Api; inventory: (product: Product) => void; edit: (product?: Product) => void }) {
  const [data, setData] = useState<ProductPage>();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), limit: '4', q });
    if (status) params.set('status', status);
    const timer = setTimeout(() => {
      setError('');
      setData(undefined);
      api.request<ProductPage>('/products?' + params)
        .then(result => { if (active) setData(result); })
        .catch(e => { if (active) setError(e.message); });
    }, q ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [api, page, q, status, retry]);

  return <>
    <h1 className="list-title">Sản phẩm</h1>
    <section className="panel list-panel">
      <div className="list-head flex items-center justify-between gap-3">
        <h2>Danh sách sản phẩm</h2>
        <Button className="add-btn" onClick={() => edit()}><Plus />Thêm sản phẩm</Button>
      </div>
      <div className="filters">
        <div className="relative"><Search className="search-icon" />
          <input aria-label="Tìm tên hoặc mã sản phẩm" placeholder="Tìm tên hoặc mã sản phẩm"
            value={q} onChange={e => { setQ(e.target.value); setPage(1); }} />
        </div>
        <select aria-label="Lọc trạng thái" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(statuses).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </div>
      {error ? <div role="alert" className="error">{error} <Button variant="outline" size="sm"
        onClick={() => setRetry(retry + 1)}>Thử lại</Button></div> : !data ?
        <p className="empty" role="status">Đang tải sản phẩm…</p> : !data.items.length ?
          <p className="empty">{q || status ? 'Không có sản phẩm phù hợp.' : 'Shop chưa có sản phẩm.'}</p> : <>
            <div className="product-row row-head"><span>Sản phẩm</span><span>Giá bán</span>
              <span>Phân loại</span><span>Trạng thái</span><span>Thao tác</span></div>
            {data.items.map(item => {
              const amount = item.variants.map(v => v.salePrice ?? v.price)
                .reduce((a, b) => BigInt(a) < BigInt(b) ? a : b);
              return <article className="product-row" key={item.id}>
                <div className="product-name">
                  {item.images.length ? <SellerImage api={api} path={item.images[0].url} alt={item.name} /> :
                    <div className="placeholder"><ImageIcon /></div>}
                  <strong>{item.name}</strong>
                </div>
                <span className="amount">{price(amount)}</span>
                <span className="variant-count">{item.variants.length}<span> phân loại</span></span>
                <span className={'badge ' + item.status}>{statuses[item.status]}</span>
                <div className="stock-actions">
                  <Button variant="ghost" size="icon" aria-label={'Sửa ' + item.name} disabled={item.status === 'banned'}
                    onClick={() => edit(item)}><Pencil /></Button>
                  <Button variant="ghost" size="icon" aria-label={'Tồn kho ' + item.name} title="Tồn kho"
                    disabled={item.status === 'banned'} onClick={() => inventory(item)}><Boxes /></Button>
                </div>
              </article>;
            })}
            <footer className="flex items-center justify-between gap-2">
              <span>{(page - 1) * data.limit + 1} – {(page - 1) * data.limit + data.items.length} trong {data.total} sản phẩm</span>
              {data.total > data.limit && <div className="flex">
                <Button size="icon" variant="ghost" aria-label="Trang trước" disabled={page === 1}
                  onClick={() => setPage(page - 1)}><ChevronLeft /></Button>
                <Button size="icon" variant="ghost" aria-label="Trang sau" disabled={page * data.limit >= data.total}
                  onClick={() => setPage(page + 1)}><ChevronRight /></Button>
              </div>}
            </footer>
          </>}
    </section>
  </>;
}
