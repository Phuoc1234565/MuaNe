import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { cartLine, merge, publicIds, quote, removeLine, restock } from '@muane/contracts';
import { dto, internal, JwtGuard, Roles, RolesGuard } from '@muane/nest-common';

function forward(req: Request, path: string, body?: unknown) {
  return internal(path.startsWith('/inventory/') ? 'INVENTORY_PORT' : 'CART_PORT', path,
    String(req.res?.getHeader('x-request-id')), req.headers.authorization, {
      method: req.method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
    }).then(r => r.json());
}

@Controller()
export class CartGateway {
  @Post('cart/quote')
  @HttpCode(200)
  quote(@Req() req: Request, @Body() body: unknown) {
    return forward(req, '/cart/quote', dto(quote, body));
  }

  @Get('cart')
  @UseGuards(JwtGuard)
  read(@Req() req: Request) { return forward(req, '/cart'); }

  @Post('cart/items')
  @UseGuards(JwtGuard)
  add(@Req() req: Request, @Body() body: unknown) {
    return forward(req, '/cart/items', dto(cartLine, body));
  }

  @Put('cart/items')
  @UseGuards(JwtGuard)
  change(@Req() req: Request, @Body() body: unknown) {
    return forward(req, '/cart/items', dto(cartLine, body));
  }

  @Delete('cart/items/:variantId')
  @UseGuards(JwtGuard)
  remove(@Req() req: Request, @Param() params: unknown) {
    return forward(req, '/cart/items/' + dto(removeLine, params).variantId);
  }

  @Post('cart/merge')
  @UseGuards(JwtGuard)
  @HttpCode(200)
  merge(@Req() req: Request, @Body() body: unknown) {
    return forward(req, '/cart/merge', dto(merge, body));
  }

  @Post('inventory/stocks')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles('seller')
  @HttpCode(200)
  stocks(@Req() req: Request, @Body() body: unknown) {
    return forward(req, '/inventory/stocks', dto(publicIds, body));
  }

  @Post('inventory/restock')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles('seller')
  restock(@Req() req: Request, @Body() body: unknown) {
    return forward(req, '/inventory/restock', dto(restock, body));
  }
}
