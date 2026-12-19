import { type ProductCard, type SearchQuery } from '@muane/contracts';

export const maxHits = 10000;
export const settings = {
  searchableAttributes: ['name', 'brand', 'shopName', 'categoryName'],
  filterableAttributes: ['categoryId', 'priceHigh', 'priceLow'],
  sortableAttributes: ['priceHigh', 'priceLow', 'createdAt', 'id'],
  rankingRules: ['words', 'typo', 'proximity', 'attribute', 'exactness', 'sort'],
  pagination: { maxTotalHits: maxHits + 1 }
};

export function fold(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

// Two exact, safe integers also cover Catalog's largest signed bigint.
export function priceParts(value: string) {
  const price = BigInt(value);
  return { priceHigh: Number(price / 1000000n), priceLow: Number(price % 1000000n) };
}

export function documentOf(card: ProductCard) {
  return {
    id: card.id, name: fold(card.name), brand: fold(card.brand ?? ''),
    categoryName: fold(card.category.name), shopName: fold(card.shop.name),
    categoryId: card.category.id, ...priceParts(card.price), createdAt: Date.parse(card.createdAt)
  };
}
export type Document = ReturnType<typeof documentOf>;

function bound(price: string, op: '<' | '>') {
  const { priceHigh: hi, priceLow: lo } = priceParts(price);
  return '(priceHigh ' + op + ' ' + hi + ' OR (priceHigh = ' + hi + ' AND priceLow ' + op + '= ' + lo + '))';
}

export function searchParams(query: SearchQuery) {
  const filter: string[] = [];
  if (query.categoryId) filter.push('categoryId = "' + query.categoryId + '"');
  if (query.minPrice) filter.push(bound(query.minPrice, '>'));
  if (query.maxPrice) filter.push(bound(query.maxPrice, '<'));
  const sort = {
    relevance: [], newest: ['createdAt:desc'], price_asc: ['priceHigh:asc', 'priceLow:asc'],
    price_desc: ['priceHigh:desc', 'priceLow:desc']
  }[query.sort];
  return { q: fold(query.q), filter, sort: [...sort, 'id:asc'], matchingStrategy: 'all' };
}

// Re-check bounds and explicit sort against live prices before slicing the verified page.
// For relevance, preserve Meili's ordering (including its last id tie-break).
export function verifiedPage(items: ProductCard[], query: SearchQuery) {
  const { page, limit, categoryId, minPrice, maxPrice, sort } = query;
  const visible = items.filter(item => (!categoryId || item.category.id === categoryId) &&
    (!minPrice || BigInt(item.price) >= BigInt(minPrice)) && (!maxPrice || BigInt(item.price) <= BigInt(maxPrice)));
  if (sort !== 'relevance') {
    visible.sort((a, b) => {
      const diff = sort === 'newest' ? Date.parse(b.createdAt) - Date.parse(a.createdAt)
        : Number(BigInt(a.price) - BigInt(b.price)) * (sort === 'price_asc' ? 1 : -1);
      return diff || a.id.localeCompare(b.id);
    });
  }
  return { items: visible.slice((page - 1) * limit, page * limit), total: visible.length, page, limit };
}
