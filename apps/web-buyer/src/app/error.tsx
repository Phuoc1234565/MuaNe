'use client';

import { Header } from '@/components/storefront';

export default function ErrorPage() {
  return <>
    <Header/>
    <main id="noi-dung" className="wrap notice" role="alert">
      <h1>Không thể tải trang</h1>
      <p>Đã có lỗi xảy ra khi tải dữ liệu.</p>
      <button className="button" onClick={() => location.reload()}>Thử lại</button>
    </main>
  </>;
}
