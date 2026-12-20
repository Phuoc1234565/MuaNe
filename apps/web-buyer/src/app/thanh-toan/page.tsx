import { Header } from '@/components/storefront';
import { CheckoutPage } from '@/components/checkout';

export const metadata = { title: 'Thanh toán', robots: { index: false } };
export default function Page() { return <><Header/><CheckoutPage/></>; }
