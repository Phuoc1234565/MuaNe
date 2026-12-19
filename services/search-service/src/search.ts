import {
  Controller, Get, Headers, HttpCode, Injectable, Post, Query, ServiceUnavailableException, UseGuards
} from '@nestjs/common';
import { type ProductCard, type SearchQuery, searchQuery, suggestQuery } from '@muane/contracts';
import { dto, InternalGuard } from '@muane/nest-common';
import { Catalog } from './catalog';
import { verifiedPage } from './documents';
import { Indexer } from './indexer';
import { Meili } from './meili';

@Injectable()
export class Search {
  constructor(private readonly index: Indexer, private readonly meili: Meili, private readonly catalog: Catalog) {}

  async find(query: SearchQuery, requestId: string, suggest = false) {
    if (!this.index.initialized) throw new ServiceUnavailableException('Đang đồng bộ sản phẩm.');
    const visible = new Map<string, ProductCard>();
    try {
      for await (const ids of this.meili.candidates(query)) {
        const current = new Map((await this.catalog.cards(ids, requestId)).map(card => [card.id, card]));
        for (const id of ids) {
          const card = current.get(id);
          if (card) visible.set(id, card);
        }
        if (suggest && visible.size >= query.limit) break;
      }
      return verifiedPage([...visible.values()], query);
    } catch {
      console.warn('Search or public verification failed', requestId);
      throw new ServiceUnavailableException('Tạm thời không thể tìm kiếm. Vui lòng thử lại.');
    }
  }
}

@Controller()
@UseGuards(InternalGuard)
export class SearchController {
  constructor(private readonly search: Search, private readonly index: Indexer) {}

  @Get('search')
  results(@Query() input: unknown, @Headers('x-request-id') requestId: string) {
    return this.search.find(dto(searchQuery, input), requestId);
  }

  @Get('search/suggest')
  async suggest(@Query() input: unknown, @Headers('x-request-id') requestId: string) {
    const { q } = dto(suggestQuery, input);
    const { items } = await this.search.find({ q, page: 1, limit: 6, sort: 'relevance' }, requestId, true);
    return { items };
  }

  @Post('internal/reindex')
  @HttpCode(200)
  async rebuild(@Headers('x-request-id') requestId: string) {
    try { return await this.index.reconcile(requestId, true); }
    catch (error) {
      console.warn('Reindex failed', requestId, (error as Error).message);
      throw new ServiceUnavailableException();
    }
  }
}
