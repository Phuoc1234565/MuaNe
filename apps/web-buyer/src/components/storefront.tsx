import { ArrowRight, ChevronRight, CircleAlert, LayoutGrid, Menu, SearchX, Store } from 'lucide-react';
import type { ProductCard } from '@muane/contracts';
import { detailUrl, vnd } from '@/lib/format';
import { SearchBox } from './search-box';
import { CartNav } from './cart-provider';
import { Photo } from './photo';

export function Header({ query = '' }: { query?: string }) {
  return <header className="header">
    <div className="wrap bar">
      <a href="/" className="brand" aria-label="MuaNè - Trang chủ">
        <img src="/icon.svg" width={42} height={42} alt=""/>Mua<span>Nè</span>
      </a>
      <a className="categories-link" href="/#danh-muc"><Menu size={20}/>Danh mục</a>
      <SearchBox initial={query}/>
      <a className="browse" href="/tim-kiem"><LayoutGrid size={19}/>Tất cả sản phẩm</a>
      <CartNav/>
    </div>
  </header>;
}

export function Crumbs({ current, category }: { current: string, category?: { name: string; href: string } }) {
  return <nav className="crumbs" aria-label="Đường dẫn">
    <a href="/">Trang chủ</a><ChevronRight size={15}/>
    {category && <><a href={category.href}>{category.name}</a><ChevronRight size={15}/></>}
    <span aria-current="page">{current}</span>
  </nav>;
}

export function Products({ items }: { items: ProductCard[] }) {
  return <div className="grid">
    {items.map(item => <a className="card" key={item.id} href={detailUrl(item.id)}>
      <div className="card-photo"><Photo src={item.image} alt=""/></div>
      <h3>{item.name}</h3>
      <strong className="price">{vnd(item.price)}</strong>
      <span className="seller"><Store size={15}/><span>{item.shop.name}</span></span>
    </a>)}
  </div>;
}

export function Loading() {
  return <div role="status" className="loading">
    <span>Đang tải sản phẩm…</span>
    <div className="grid" aria-hidden>{Array.from({ length: 5 }, (_, index) => <div key={index}/>)}</div>
  </div>;
}

export function Notice({ title, message, href, action, error = false }: {
  title: string; message: string; href: string; action: string; error?: boolean;
}) {
  return <section className="notice" role={error ? 'alert' : 'status'}>
    {error ? <CircleAlert size={38}/> : <SearchX size={38}/>}
    <h2>{title}</h2>
    <p>{message}</p>
    <a className="button" href={href}>{action}<ArrowRight size={18}/></a>
  </section>;
}

export function SearchError({ href }: { href: string }) {
  return <Notice error title="Tạm thời không thể tìm kiếm"
    message="Dịch vụ tìm kiếm đang gián đoạn. Vui lòng thử lại sau ít phút." href={href} action="Thử lại"/>;
}
