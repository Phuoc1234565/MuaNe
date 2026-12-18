import {
  Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req,
  StreamableFile, UploadedFiles, UseGuards, UseInterceptors
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { maxBytes, maxImages, productQuery } from '@muane/contracts';
import { dto, internal, JwtGuard, Roles, RolesGuard } from '@muane/nest-common';

const files = FilesInterceptor('files', maxImages, {
  limits: { fileSize: maxBytes, fields: 1, fieldSize: 100 * 1024 }
});

function forward(req: Request, port: 'SHOP_PORT' | 'CATALOG_PORT', path: string, init?: RequestInit) {
  return internal(port, path, String(req.res?.getHeader('x-request-id')), req.headers.authorization, init);
}

@Controller()
export class CommerceController {
  @Get('shops/me')
  @UseGuards(JwtGuard)
  async mine(@Req() req: Request) {
    return (await forward(req, 'SHOP_PORT', '/shops/me')).json();
  }

  @Post('shops')
  @UseGuards(JwtGuard)
  async apply(@Req() req: Request, @Body() body: unknown) {
    return (await forward(req, 'SHOP_PORT', '/shops', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
    })).json();
  }

  @Post('admin/shops/:id/approve')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles('admin')
  @HttpCode(200)
  async approve(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return (await forward(req, 'SHOP_PORT', '/shops/' + id + '/approve', { method: 'POST' })).json();
  }

  @Get('categories')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles('seller')
  async categories(@Req() req: Request) {
    return (await forward(req, 'CATALOG_PORT', '/categories')).json();
  }

  @Get('products')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles('seller')
  async list(@Req() req: Request, @Query() query: unknown) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(dto(productQuery, query))) params.set(key, String(value));
    return (await forward(req, 'CATALOG_PORT', '/products?' + params)).json();
  }

  @Post('products')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles('seller')
  @UseInterceptors(files)
  create(@Req() req: Request, @Body() body: unknown, @UploadedFiles() uploads: Express.Multer.File[]) {
    return this.write(req, '/products', body, uploads);
  }

  @Put('products/:id')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles('seller')
  @UseInterceptors(files)
  edit(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown, @UploadedFiles() uploads: Express.Multer.File[]) {
    return this.write(req, '/products/' + id, body, uploads);
  }

  private async write(req: Request, path: string, body: unknown, uploads?: Express.Multer.File[]) {
    const init: RequestInit = { method: req.method };
    if (req.is('multipart/form-data')) {
      const form = new FormData();
      form.set('data', (body as { data?: string }).data ?? '');
      for (const file of uploads ?? []) {
        form.append('files', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), 'image');
      }
      init.body = form;
    } else {
      init.headers = { 'content-type': 'application/json' };
      init.body = JSON.stringify(body);
    }
    return (await forward(req, 'CATALOG_PORT', path, init)).json();
  }

  @Get('media/:id')
  async media(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const response = await forward(req, 'CATALOG_PORT', '/media/' + id);
    return new StreamableFile(Buffer.from(await response.arrayBuffer()), { type: 'image/webp' });
  }
}
