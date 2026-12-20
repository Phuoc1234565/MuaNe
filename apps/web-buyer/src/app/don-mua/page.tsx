import { Header } from '@/components/storefront';
import { Purchases } from '@/components/purchases';

export const metadata = { title: 'Đơn của tôi', robots: { index: false } };
export default function Page() { return <><Header/><Purchases/></>; }
