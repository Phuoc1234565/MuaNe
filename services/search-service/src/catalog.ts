import { Injectable } from '@nestjs/common';
import { internal } from '@muane/nest-common';
import { type ProductCard } from '@muane/contracts';

const endpoint = '/internal/public-products';

@Injectable()
export class Catalog {
  async cards(ids: string[], requestId: string): Promise<ProductCard[]> {
    const response = await internal('CATALOG_PORT', endpoint, requestId, '', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids })
    });
    return response.json();
  }

  async *scan(requestId: string): AsyncGenerator<ProductCard[]> {
    let cursor: string | null = null;
    do {
      const url: string = endpoint + (cursor ? '?after=' + encodeURIComponent(cursor) : '');
      const response = await internal('CATALOG_PORT', url, requestId);
      const page: { items: ProductCard[]; next: string | null } = await response.json();
      yield page.items;
      cursor = page.next;
    } while (cursor);
  }
}
