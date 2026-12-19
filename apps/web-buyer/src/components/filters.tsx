'use client';

import type { Category, SearchQuery } from '@muane/contracts';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { searchUrl } from '@/lib/format';

export function Filters({ groups, query }: { groups: Category[]; query: SearchQuery }) {
  const [error, setError] = useState('');
  return <aside className="filters">
    <div className="filter-heading">
      <h2><SlidersHorizontal size={20}/>Bộ lọc</h2>
      <a href={searchUrl({ q: query.q, sort: query.sort, limit: query.limit })}>Đặt lại</a>
    </div>
    <form action="/tim-kiem" method="get" onChange={() => setError('')}
      onSubmit={event => {
        const values = new FormData(event.currentTarget);
        const min = String(values.get('minPrice') || '');
        const max = String(values.get('maxPrice') || '');
        if (min && max && BigInt(min) > BigInt(max)) {
          event.preventDefault();
          setError('Giá tối thiểu không được cao hơn giá tối đa.');
        }
      }}>
      {query.q && <input type="hidden" name="q" value={query.q}/>}
      {query.sort !== 'relevance' && <input type="hidden" name="sort" value={query.sort}/>}
      {query.limit !== 20 && <input type="hidden" name="limit" value={query.limit}/>}
      <fieldset>
        <legend>Danh mục</legend>
        <div className="category-options">
          <label><input type="radio" name="categoryId" value="" defaultChecked={!query.categoryId}/>Tất cả</label>
          {groups.map(category => <label key={category.id}>
            <input type="radio" name="categoryId" value={category.id}
              defaultChecked={category.id === query.categoryId}/>{category.name}
          </label>)}
        </div>
      </fieldset>
      <fieldset className="range">
        <legend>Khoảng giá (₫)</legend>
        <div>{(['minPrice', 'maxPrice'] as const).map(key =>
          <input key={key} name={key} type="text" inputMode="numeric" pattern="0|[1-9][0-9]{0,18}"
            maxLength={19} title="Nhập số nguyên không âm, không có dấu phân cách"
            placeholder={key === 'minPrice' ? 'Từ' : 'Đến'} defaultValue={query[key]}
            aria-label={key === 'minPrice' ? 'Giá tối thiểu' : 'Giá tối đa'}/>)}</div>
        <small>Lọc theo giá bán thấp nhất của mỗi sản phẩm.</small>
        {error && <p role="alert">{error}</p>}
      </fieldset>
      <button className="apply">Áp dụng</button>
    </form>
  </aside>;
}
