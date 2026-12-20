import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource/be-vietnam-pro/800.css';
import './globals.css';
import './cart.css';
import './orders.css';
import { CartProvider } from '@/components/cart-provider';
import { Navigation } from '@/components/navigation';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL('http://127.0.0.1:' + (process.env.BUYER_PORT || '3200')),
    title: { default: 'MuaNè · Khám phá sản phẩm', template: '%s | MuaNè' },
    description: 'Tìm sản phẩm trên MuaNè theo danh mục và khoảng giá. Xem ảnh, giá bán và từng phân loại.'
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="vi"><body>
    <Navigation />
    <a className="skip" href="#noi-dung">Đến nội dung chính</a>
    <CartProvider base={'http://127.0.0.1:' + (process.env.GATEWAY_PORT || '3000')}>{children}</CartProvider>
  </body></html>;
}
