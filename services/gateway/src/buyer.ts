import { Controller, Get, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { searchQuery, suggestQuery } from '@muane/contracts';
import { dto, internal } from '@muane/nest-common';

@Controller()
export class BuyerController {
  @Get('public/categories')
  async categories(@Res({ passthrough: true }) res: Response) {
    return (await internal('CATALOG_PORT', '/public/categories', String(res.get('x-request-id')))).json();
  }

  @Get('public/products/:id')
  async detail(@Res({ passthrough: true }) res: Response, @Param('id', ParseUUIDPipe) id: string) {
    return (await internal('CATALOG_PORT', '/public/products/' + id, String(res.get('x-request-id')))).json();
  }

  @Get('search')
  async search(@Res({ passthrough: true }) res: Response, @Query() input: unknown) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(dto(searchQuery, input))) params.set(key, String(value));
    return (await internal('SEARCH_PORT', '/search?' + params, String(res.get('x-request-id')))).json();
  }

  @Get('search/suggest')
  async suggest(@Res({ passthrough: true }) res: Response, @Query() input: unknown) {
    const params = new URLSearchParams(dto(suggestQuery, input));
    return (await internal('SEARCH_PORT', '/search/suggest?' + params, String(res.get('x-request-id')))).json();
  }
}
