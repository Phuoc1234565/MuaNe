import { Header, Notice } from '@/components/storefront';

export default function Missing() {
  return <>
    <Header/>
    <main id="noi-dung" className="wrap">
      <Notice title="Không tìm thấy trang" message="Đường dẫn không tồn tại hoặc sản phẩm đã ngừng hiển thị."
        href="/tim-kiem" action="Khám phá sản phẩm"/>
    </main>
  </>;
}
