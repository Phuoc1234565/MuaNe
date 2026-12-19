import type { SearchQuery } from '@muane/contracts';

const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
export const vnd = (value: string) => currency.format(BigInt(value));
export const detailUrl = (id: string) => '/san-pham/' + id;

export function searchUrl(query: Partial<SearchQuery>, path = '/tim-kiem') {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === '' || (key === 'page' && value === 1) ||
      (key === 'sort' && value === 'relevance') || (key === 'limit' && value === 20)) continue;
    params.set(key, String(value));
  }
  return params.size ? path + '?' + params : path;
}
