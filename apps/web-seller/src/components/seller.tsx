'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Package, CheckCircle2, Clock3, House, LogOut, RefreshCw, Store, Tag } from 'lucide-react';
import type { Shop, Product } from '@muane/contracts';
import { createApi } from '@/lib/api';
import { slugify } from '@/lib/utils';
import { Button } from './ui/button';
import { StockPanel } from './stock-panel';
import { ShopOrders } from './shop-orders';
import { ProductList } from './product-list';
import { ProductEditor } from './product-editor';

function Brand() {
  return <div className="brand">
    <div className="flex items-center gap-3">
      <svg width="48" height="53" viewBox="0 0 48 53" fill="none" stroke="currentColor" strokeWidth="3.2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 17Q7 14 11 14H37Q41 14 41 18L45 43Q46 49 39 49H9Q2 49 3 43Z" />
        <path d="M15 17V11a9 9 0 0 1 18 0v6M17 35q7 9 14 0" />
        <path d="M16 27h.2M32 27h.2" strokeWidth="4.5" />
      </svg>
      <span>Mua <b>Nè</b></span>
    </div>
    <p>Kênh người bán</p>
  </div>;
}

type View = 'loading' | 'login' | 'register' | 'open' | 'waiting' | 'list' | 'overview' | 'editor' | 'inventory' | 'orders';

export function Seller({ base }: { base: string }) {
  const [api] = useState(() => createApi(base));
  const [view, setView] = useState<View>('loading');
  const [shop, setShop] = useState<Shop | null>(null);
  const [editing, setEditing] = useState<Product>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [slug, setSlug] = useState('');
  const mounted = useRef(false);

  function go(next: View) {
    if (next === 'orders' && !new URLSearchParams(location.search).has('don')) history.replaceState(null,'','/?don=');
    if (next !== 'orders' && next !== 'inventory' && location.search) history.replaceState(null, '', '/');
    setView(next);
    setError('');
    setNotice('');
    window.scrollTo(0, 0);
  }

  async function loadShop() {
    const { shop } = await api.request<{ shop: Shop | null }>('/shops/me');
    setShop(shop);
    if (shop?.status === 'approved') {
      const me = await api.request<{ role: string }>('/me');
      if (me.role !== 'seller') await api.refresh();
      if (new URLSearchParams(location.search).has('don')) { go('orders'); return; }
      const id = new URLSearchParams(location.search).get('kho');
      if (id) {
        const result = await api.request<{ items: Product[] }>('/products?limit=50&q=' +
          encodeURIComponent(new URLSearchParams(location.search).get('sku') ?? ''));
        const product = result.items.find(p => p.id === id);
        if (product) { setEditing(product); go('inventory'); return; }
      }
      go('list');
    } else go(shop ? 'waiting' : 'open');
  }

  useEffect(() => {
    if (mounted.current) return;
    mounted.current = true;
    api.refresh().then(loadShop).catch(() => go('login'));
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    void run(async () => {
      if (view === 'open') {
        await api.request('/shops', { method: 'POST', body: JSON.stringify(body) });
      } else {
        if (view === 'register') {
          await api.request('/auth/register', { method: 'POST', body: JSON.stringify(body) });
        }
        await api.login({ email: body.email, password: body.password });
      }
      await loadShop();
    });
  }

  function logout() {
    void run(async () => {
      await api.logout();
      setShop(null);
      setSlug('');
      go('login');
    });
  }

  function edit(product?: Product) {
    setEditing(product);
    go('editor');
  }

  const alert = error && <p className="error" role="alert">{error}</p>;
  if (view === 'loading') return <main className="entry" role="status">Đang mở kênh người bán…</main>;
  if (!shop || shop.status !== 'approved') {
    const opening = view === 'open';
    const register = view === 'register';
    return <main className="entry">
      <div className="entry-card">
        <Brand />
        {view === 'waiting' && shop ? <div className="grid gap-5 text-center">
          <Clock3 className="mx-auto text-orange-600" size={48} />
          <h1>{shop.status === 'pending' ? 'Đang chờ duyệt' : 'Shop đang tạm ngưng'}</h1>
          <p>{shop.name}</p>
          <p className="muted">Mã shop <span className="block select-all break-all">{shop.id}</span></p>
          <Button onClick={() => void run(loadShop)} disabled={busy}><RefreshCw size={20} />
            {busy ? 'Đang kiểm tra…' : 'Kiểm tra trạng thái'}</Button>
        </div> : <form key={view} className="grid gap-5" onSubmit={submit}>
          <h1>{opening ? 'Mở shop' : register ? 'Tạo tài khoản' : 'Đăng nhập'}</h1>
          {opening ? <>
            <label>Tên shop<input name="name" maxLength={150} required onChange={e => setSlug(slugify(e.target.value))} /></label>
            <label>Đường dẫn shop<input name="slug" required value={slug} onChange={e => setSlug(e.target.value)}
              pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
            <label>Mô tả<textarea name="description" rows={3} maxLength={2000} /></label>
          </> : <>
            {register && <label>Họ và tên<input name="fullName" autoComplete="name" required /></label>}
            <label>Email<input type="email" name="email" autoComplete="email" required /></label>
            <label>Mật khẩu<input type="password" name="password" minLength={8}
              autoComplete={register ? 'new-password' : 'current-password'} required /></label>
          </>}
          <Button type="submit" disabled={busy}>{busy ? 'Đang xử lý…' : opening ? 'Gửi hồ sơ' :
            register ? 'Đăng ký' : 'Đăng nhập'}</Button>
          {!opening && <Button variant="ghost" onClick={() => go(register ? 'login' : 'register')}>
            {register ? 'Quay lại đăng nhập' : 'Chưa có tài khoản? Đăng ký'}</Button>}
        </form>}
        {alert}
        {(opening || shop) && <Button className="mt-4 w-full" variant="ghost" onClick={logout}>Đăng xuất</Button>}
      </div>
    </main>;
  }

  return <div className="shell">
    <aside>
      <Brand />
      <nav aria-label="Quản lý shop">
        <button aria-current={view === 'overview' ? 'page' : undefined} onClick={() => go('overview')}><House />Tổng quan</button>
        <button aria-current={view !== 'overview' && view !== 'orders' ? 'page' : undefined} onClick={() => go('list')}><Tag />Sản phẩm</button>
        <button aria-current={view === 'orders' ? 'page' : undefined} onClick={() => go('orders')}><Package/>Đơn hàng</button>
      </nav>
      <button className="logout" onClick={logout}><LogOut /><span>Đăng xuất</span></button>
    </aside>
    <main className="workspace">
      <header>
        {view === 'orders' && <h1>Đơn hàng</h1>}
        {view === 'inventory' && <h1>Sản phẩm</h1>}
        {view === 'editor' && <h1>{editing ? 'Sửa sản phẩm' : 'Thêm sản phẩm'}</h1>}
        <button className="account" onClick={() => go('overview')}><span>{shop.name.charAt(0).toUpperCase()}</span>
          {shop.name}</button>
      </header>
      <div className="content">
        {alert}
        {notice && <p role="status" className="notice"><CheckCircle2 />{notice}</p>}
        {view === 'overview' && <section className="panel grid gap-5">
          <Store size={36} /><h1>{shop.name}</h1>
          <p className="badge active">Đã duyệt</p>
          <p className="break-words">{shop.description}</p>
          <p className="muted break-all">Mã shop {shop.id}</p>
          <Button className="justify-self-start" onClick={() => go('list')}>Quản lý sản phẩm</Button>
        </section>}
        {view === 'orders' && <ShopOrders api={api}/>}
        {view === 'list' && <ProductList api={api} edit={edit} inventory={p => {
          history.replaceState(null, '', '/?' + new URLSearchParams({ kho: p.id, sku: p.variants[0].sku }));
          setEditing(p);
          go('inventory');
        }} />}
        {view === 'inventory' && editing && <StockPanel api={api} product={editing}
          back={() => go('list')} edit={() => edit(editing)}/>}
        {view === 'editor' && <ProductEditor api={api} product={editing} back={() => go('list')}
          saved={() => { go('list'); setNotice(editing ? 'Đã cập nhật sản phẩm.' : 'Đã thêm sản phẩm.'); }} />}
      </div>
    </main>
  </div>;
}
