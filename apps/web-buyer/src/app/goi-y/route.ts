import { gateway } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get('q')?.trim();
  const headers = { 'Cache-Control': 'no-store' };
  if (!q || q.length > 150) return new Response(null, { status: 400, headers });
  try {
    const response = await gateway('/search/suggest?' + new URLSearchParams({ q }));
    if (response.ok) return Response.json(await response.json(), { headers });
  } catch { /* Same error for timeouts and an unavailable upstream. */ }
  return new Response(null, { status: 503, headers });
}
