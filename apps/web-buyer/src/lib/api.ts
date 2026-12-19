import { cache } from 'react';
import type { Category, PublicProduct, SearchPage, SearchQuery } from '@muane/contracts';
import { searchUrl } from './format';

export function gateway(path: string) {
  return fetch('http://127.0.0.1:' + (process.env.GATEWAY_PORT || '3000') + path,
    { cache: 'no-store', signal: AbortSignal.timeout(12_000) });
}

async function get<T>(path: string): Promise<T> {
  const response = await gateway(path);
  if (!response.ok) throw new Error('Gateway HTTP ' + response.status);
  return response.json();
}

export const categories = () => get<Category[]>('/public/categories');
export const search = (query: Partial<SearchQuery>) => get<SearchPage>(searchUrl(query, '/search'));

// React cache deduplicates calls from the metadata and page within this request only.
export const product = cache(async (id: string): Promise<PublicProduct | null> => {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  const response = await gateway('/public/products/' + id);
  if (response.status === 404 || response.status === 400) return null;
  if (!response.ok) throw new Error('Gateway HTTP ' + response.status);
  return response.json();
});
