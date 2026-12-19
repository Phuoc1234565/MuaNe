import { Suspense } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { searchQuery, type SearchQuery } from '@muane/contracts';
import { categories, search } from '@/lib/api';
import { searchUrl } from '@/lib/format';
import { Filters } from '@/components/filters';
import { Crumbs, Header, Loading, Notice, Products, SearchError } from '@/components/storefront';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function parse({ searchParams }: Props) {
  const params = await searchParams;
  // Native GET forms include empty fields. Only omit unselected optional filters.
  const cleaned = Object.fromEntries(Object.entries(params).filter(([key, value]) =>
    value !== '' || !['categoryId', 'minPrice', 'maxPrice'].includes(key)));
  return searchQuery.safeParse(cleaned);
}

export async function generateMetadata(props: Props) {
  const { data } = await parse(props);
  return {
    title: data?.q ? 'Tìm kiếm “' + data.q + '”' : 'Tất cả sản phẩm',
    alternates: { canonical: data ? searchUrl(data) : '/tim-kiem' },
    robots: { index: !!data && !data.q, follow: true }
  };
}

function Sort({ query }: { query: SearchQuery }) {
  const options = [
    ['relevance', 'Liên quan'], ['newest', 'Mới nhất'],
    ['price_asc', 'Giá tăng'], ['price_desc', 'Giá giảm']
  ] as const;
  return <nav className="sort" aria-label="Sắp xếp">
    {options.map(([sort, label]) => <a key={sort} aria-current={query.sort === sort ? 'true' : undefined}
      href={searchUrl({ ...query, page: 1, sort })}>{label}</a>)}
  </nav>;
}

function Pagination({ query, total }: { query: SearchQuery; total: number }) {
  const { page, limit } = query;
  const last = Math.ceil(total / limit);
  if (last <= 1) return null;
  return <nav aria-label="Phân trang" className="pagination">
    {page > 1 && <a aria-label="Trang trước" href={searchUrl({ ...query, page: page - 1 })}>
      <ChevronLeft size={20}/></a>}
    <span>{page} / {last}</span>
    {page < last && <a aria-label="Trang sau" href={searchUrl({ ...query, page: page + 1 })}>
      <ChevronRight size={20}/></a>}
  </nav>;
}

async function Results({ query }: { query: SearchQuery }) {
  const [groups, result] = await Promise.all([
    categories().catch(() => null), search(query).catch(() => null)
  ]);
  const category = groups?.find(group => group.id === query.categoryId);
  const heading = query.q ? 'Kết quả cho “' + query.q + '”' : category?.name ?? 'Tất cả sản phẩm';
  return <>
    <Crumbs current="Tìm kiếm"/>
    <div className="results">
      {groups ? <Filters query={query} groups={groups}/> :
        <p className="warning" role="alert">Không tải được bộ lọc. <a href={searchUrl(query)}>Thử lại</a></p>}
      <section className="listing">
        <div className="result-title">
          <h1>{heading}</h1>{result && <span>{result.total.toLocaleString('vi-VN')} sản phẩm</span>}
        </div>
        <div className="tools">
          <Sort query={query}/>
          {result && result.items.length > 0 && <Pagination query={query} total={result.total}/>}
        </div>
        {!result ? <SearchError href={searchUrl(query)}/> :
          result.items.length ? <Products items={result.items}/> :
            result.total ? <Notice title="Trang này không có sản phẩm" message="Hãy xem lại từ trang đầu."
              href={searchUrl({ ...query, page: 1 })} action="Về trang đầu"/> :
              <Notice title="Không tìm thấy sản phẩm" message="Thử từ khóa khác hoặc mở rộng khoảng giá."
                href="/tim-kiem" action="Xem tất cả sản phẩm"/>}
      </section>
    </div>
  </>;
}

export default async function Page(props: Props) {
  const { data } = await parse(props);
  return <>
    <Header query={data?.q}/>
    <main id="noi-dung" className="wrap">
      {!data ? <Notice error title="Điều kiện tìm kiếm không hợp lệ"
        message="Kiểm tra từ khóa, danh mục, khoảng giá và số trang." href="/tim-kiem" action="Đặt lại tìm kiếm"/> :
        <Suspense fallback={<Loading/>}><Results query={data}/></Suspense>}
    </main>
  </>;
}
