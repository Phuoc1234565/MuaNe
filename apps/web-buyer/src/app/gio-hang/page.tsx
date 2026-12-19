import { Header } from '@/components/storefront';
import { Basket } from '@/components/basket';

export const metadata = { title: 'Giỏ hàng', robots: { index: false } };

export default function Page() {
  return <><Header/><Basket/></>;
}
