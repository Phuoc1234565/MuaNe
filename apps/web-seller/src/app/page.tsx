import { Seller } from '@/components/seller';

export const dynamic = 'force-dynamic';

export default function Page() {
  return <Seller base={'http://127.0.0.1:' + (process.env.GATEWAY_PORT || '3000')} />;
}
