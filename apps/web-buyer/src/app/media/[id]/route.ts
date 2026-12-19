import { gateway } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'image/webp' };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404, headers });
  try {
    const response = await gateway('/media/' + id);
    return new Response(response.ok ? response.body : null, { status: response.status, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
