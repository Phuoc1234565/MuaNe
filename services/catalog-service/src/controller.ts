import {
  BadRequestException, Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get,
  Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Req, StreamableFile,
  UploadedFiles, UseGuards, UseInterceptors
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { type Principal, maxBytes, maxImages, productInput, shop } from '@muane/contracts';
import { dto, internal, InternalGuard, JwtGuard, RolesGuard, Roles, ServiceDatabase } from '@muane/nest-common';
import { Media, type Upload } from './media';
import { Products } from './products';

type SellerRequest = Request & { user: Principal; shopId: string };

@Injectable()
export class ApprovedOwner implements CanActivate {
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<SellerRequest>();
    const result = await internal('SHOP_PORT', '/shops/me', String(req.get('x-request-id')), req.headers.authorization);
    const own = shop.safeParse((await result.json()).shop);
    if (!own.success || own.data.ownerId !== req.user.sub || own.data.status !== 'approved') {
      throw new ForbiddenException('Shop chưa được duyệt hoặc đã bị tạm ngưng.');
    }
    req.shopId = own.data.id;
    return true;
  }
}

function parse(req: Request, body: unknown) {
  if (req.is('multipart/form-data')) {
    try { body = JSON.parse((body as { data: string }).data); }
    catch { throw new BadRequestException('Dữ liệu sản phẩm không hợp lệ.'); }
  }
  return dto(productInput, body);
}

const files = FilesInterceptor('files', maxImages, {
  limits: { fileSize: maxBytes, fields: 1, fieldSize: 100 * 1024 }
});

@Controller()
@UseGuards(InternalGuard, JwtGuard, RolesGuard, ApprovedOwner)
@Roles('seller')
export class CatalogController {
  constructor(private readonly db: ServiceDatabase, private readonly products: Products) {}

  @Get('categories')
  async categories() {
    return (await this.db.pool.query('SELECT id, name, slug FROM categories ORDER BY position, name')).rows;
  }

  @Get('products')
  list(@Req() req: SellerRequest, @Query() query: unknown) {
    return this.products.list(req.shopId, query);
  }

  @Post('products')
  @UseInterceptors(files)
  create(@Req() req: SellerRequest, @Body() body: unknown, @UploadedFiles() uploads: Upload[]) {
    return this.products.save(req.shopId, undefined, parse(req, body), uploads ?? [], String(req.get('x-request-id')));
  }

  @Put('products/:id')
  @UseInterceptors(files)
  edit(@Req() req: SellerRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown,
    @UploadedFiles() uploads: Upload[]) {
    return this.products.save(req.shopId, id, parse(req, body), uploads ?? [], String(req.get('x-request-id')));
  }
}

@Controller('media')
@UseGuards(InternalGuard)
export class MediaController {
  constructor(private readonly db: ServiceDatabase, private readonly media: Media) {}

  @Get(':id')
  async read(@Param('id', ParseUUIDPipe) id: string) {
    const { rows } = await this.db.pool.query('SELECT object_key FROM product_images WHERE id=$1', [id]);
    if (!rows.length) throw new NotFoundException();
    return new StreamableFile(await this.media.get(rows[0].object_key), { type: 'image/webp' });
  }
}
