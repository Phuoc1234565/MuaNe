import { Suspense } from 'react';
import {
  ArrowRight, ArrowUpRight, Baby, BookOpen, Dumbbell, House, LayoutGrid, MonitorSmartphone,
  Palette, PawPrint, Salad, Shirt, Sparkles, Zap, type LucideIcon
} from 'lucide-react';
import type { Category, ProductCard } from '@muane/contracts';
import { categories, search } from '@/lib/api';
import { detailUrl, searchUrl, vnd } from '@/lib/format';
import { Header, Loading, Notice, Products, SearchError } from '@/components/storefront';
import { Photo } from '@/components/photo';

export const metadata = { alternates: { canonical: '/' } };

const icons: Record<string, LucideIcon> = {
  'cong-nghe': MonitorSmartphone, 'thoi-trang': Shirt, 'cham-soc-ca-nhan': Sparkles,
  'nha-cua-va-doi-song': House, 'thuc-pham-va-do-uong': Salad, 'me-va-be': Baby,
  'the-thao-va-du-lich': Dumbbell, 'sach-va-hoc-tap': BookOpen,
  'nghe-thuat-va-sang-tao': Palette, 'thu-cung': PawPrint
};

function Highlights({ items }: { items: ProductCard[] }) {
  // Feature the latest illustrated listings in the same order as the shelf.
  const [lead, ...rest] = items.filter(item => item.image).slice(0, 3);
  return <section className={'highlights' + (rest.length < 2 ? ' single' : '')}>
    <div className="hero">
      <div className="hero-copy">
        <h1>Mê gì, <span>sắm nấy<svg viewBox="0 0 180 18" aria-hidden="true">
          <path d="M4 14 Q86 -5 176 12" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round"/>
        </svg></span></h1>
        <p>Tìm món hợp gu cùng MuaNè</p>
        <a className="button" href="/tim-kiem">Khám phá<ArrowUpRight size={20}/></a>
      </div>
      {lead && <a href={detailUrl(lead.id)} className="hero-image" aria-label={lead.name}>
        <Photo src={lead.image} alt={lead.name} eager/>
        <svg className="rays" viewBox="0 0 60 60" fill="none" stroke="white" strokeWidth="6"
          strokeLinecap="round" aria-hidden="true"><path d="M9 27 14 5M25 33 45 12M32 49 55 44"/></svg>
      </a>}
    </div>
    {rest.length === 2 && rest.map(item => <a className="mini-hero" key={item.id} href={detailUrl(item.id)}>
      <div><h2>{item.name}</h2><strong>{vnd(item.price)}</strong></div>
      <Photo src={item.image} alt="" eager/>
      <ArrowUpRight className="mini-arrow" size={27}/>
    </a>)}
  </section>;
}

function Departments({ data }: { data: Category[] }) {
  if (!data.length) return <p id="danh-muc" className="warning">Chưa có danh mục.</p>;
  return <nav id="danh-muc" className="departments" aria-label="Danh mục sản phẩm">
    {data.map(category => {
      const Icon = icons[category.slug] ?? LayoutGrid;
      return <a key={category.id} href={searchUrl({ categoryId: category.id })}>
        <span><Icon size={27} strokeWidth={1.8}/></span>{category.name}
      </a>;
    })}
  </nav>;
}

async function Home() {
  const [groups, result] = await Promise.all([
    categories().catch(() => null),
    search({ sort: 'newest', limit: 15 }).catch(() => null)
  ]);
  return <>
    {result?.items.length ? <Highlights items={result.items}/> : <h1 className="page-title">Khám phá sản phẩm</h1>}
    {groups ? <Departments data={groups}/> :
      <p id="danh-muc" className="warning" role="alert">Không tải được danh mục. <a href="/">Thử lại</a></p>}
    {!result ? <SearchError href="/"/> : result.items.length ?
      <section className="latest">
        <div className="section-title">
          <h2><Zap fill="currentColor" strokeWidth={1}/>Mới lên kệ</h2>
          <a href="/tim-kiem?sort=newest">Xem tất cả<ArrowRight size={19}/></a>
        </div>
        <Products items={result.items}/>
      </section> :
      <Notice title="Chưa có sản phẩm" message="Hãy quay lại khi các cửa hàng đăng sản phẩm mới."
        action="Tải lại" href="/"/>}
  </>;
}

export default function Page() {
  return <>
    <Header/>
    <main id="noi-dung" className="wrap">
      <Suspense fallback={<Loading/>}><Home/></Suspense>
    </main>
  </>;
}
