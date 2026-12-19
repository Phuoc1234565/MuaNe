import { Suspense } from 'react';
import {
  ArrowRight, ArrowUpRight, Baby, BookOpen, Dumbbell, House, LayoutGrid, MonitorSmartphone,
  Palette, PawPrint, Salad, Shirt, Sparkles, Zap, type LucideIcon
} from 'lucide-react';
import type { Category, ProductCard } from '@muane/contracts';
import { categories, search } from '@/lib/api';
import { searchUrl } from '@/lib/format';
import { Header, Loading, Notice, Products, SearchError } from '@/components/storefront';

export const metadata = { alternates: { canonical: '/' } };

const icons: Record<string, LucideIcon> = {
  'cong-nghe': MonitorSmartphone, 'thoi-trang': Shirt, 'cham-soc-ca-nhan': Sparkles,
  'nha-cua-va-doi-song': House, 'thuc-pham-va-do-uong': Salad, 'me-va-be': Baby,
  'the-thao-va-du-lich': Dumbbell, 'sach-va-hoc-tap': BookOpen,
  'nghe-thuat-va-sang-tao': Palette, 'thu-cung': PawPrint
};

// Pick a mix of everyday items from the public results. Keep the newest match per type first.
const everyday = [
  'nồi chiên', 'tai nghe', 'đèn bàn', 'sneaker', 'chuột', 'balo', 'túi đeo', 'áo sơ mi',
  'tinh dầu', 'pin sạc', 'sổ tay', 'ấm đun', 'đồng hồ', 'laptop', 'serum', 'điện thoại', 'bát ăn'
];

function suggestions(items: ProductCard[]) {
  const photos = items.filter(item => item.image);
  const picks = everyday.flatMap(type =>
    photos.filter(item => item.name.toLocaleLowerCase('vi').startsWith(type)).slice(0, 1));
  const others = photos.filter(item => !/^tranh\b/iu.test(item.name));
  return [...new Set([...picks, ...others, ...items])].slice(0, 15);
}

function Highlights({ groups }: { groups: Category[] }) {
  const home = groups.find(group => group.slug === 'nha-cua-va-doi-song');
  const departments = groups.filter(group => ['cong-nghe', 'thoi-trang'].includes(group.slug));
  return <section className={'highlights' + (departments.length < 2 ? ' single' : '')}>
    <a className="hero" href={home ? searchUrl({ categoryId: home.id }) : '/tim-kiem'}>
      <img className="hero-image" src="/goc-bep.webp" alt="" fetchPriority="high"/>
      <div className="hero-copy">
        <h1>Mê gì, sắm nấy</h1>
        <p>Đồ dùng cho tổ ấm của bạn</p>
        <span className="button">Khám phá<ArrowRight size={19}/></span>
      </div>
    </a>
    {departments.length === 2 && departments.map(group => <a className={'mini-hero ' + group.slug} key={group.id}
      href={searchUrl({ categoryId: group.id })}>
      <img src={'/' + group.slug + '.webp'} alt=""/>
      <div><h2>{group.name}</h2><span>Xem ngay<ArrowUpRight size={17}/></span></div>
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
    search({ sort: 'newest', limit: 50 }).catch(() => null)
  ]);
  return <>
    {result?.items.length ? <Highlights groups={groups ?? []}/> : <h1 className="page-title">Khám phá sản phẩm</h1>}
    {groups ? <Departments data={groups}/> :
      <p id="danh-muc" className="warning" role="alert">Không tải được danh mục. <a href="/">Thử lại</a></p>}
    {!result ? <SearchError href="/"/> : result.items.length ?
      <section className="latest">
        <div className="section-title">
          <h2><Zap fill="currentColor" strokeWidth={1}/>Gợi ý hôm nay</h2>
          <a href="/tim-kiem">Xem tất cả<ArrowRight size={19}/></a>
        </div>
        <Products items={suggestions(result.items)}/>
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
