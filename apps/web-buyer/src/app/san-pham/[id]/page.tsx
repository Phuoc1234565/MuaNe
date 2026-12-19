import { notFound } from 'next/navigation';
import { product } from '@/lib/api';
import { detailUrl, searchUrl } from '@/lib/format';
import { Detail } from '@/components/detail';
import { Crumbs, Header, Notice } from '@/components/storefront';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const current = await product((await params).id).catch(() => undefined);
  if (current === null) notFound();
  if (!current) return { title: 'Không thể tải sản phẩm', robots: { index: false } };
  return {
    title: current.name,
    description: current.description.slice(0, 160) || current.name + ' tại ' + current.shop.name,
    alternates: { canonical: detailUrl(current.id) }
  };
}

// No loading boundary here. Check visibility before streaming the first byte,
// so direct requests for a hidden product get a real HTTP 404.
export default async function Page({ params }: Props) {
  const { id } = await params;
  const current = await product(id).catch(() => undefined);
  if (current === null) notFound();
  return <>
    <Header/>
    <main id="noi-dung" className="wrap">
      {!current ? <Notice error title="Không thể tải sản phẩm" message="Vui lòng thử lại sau ít phút."
        href={detailUrl(id)} action="Thử lại"/> :
        <>
          <Crumbs current={current.name} category={{
            name: current.category.name, href: searchUrl({ categoryId: current.category.id })
          }}/>
          <Detail item={current}/>
        </>}
    </main>
  </>;
}
