import {
  BadRequestException, Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get,
  Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Req, StreamableFile,
  UploadedFiles, UseGuards, UseInterceptors
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { type Principal, maxBytes, maxImages, productInput, publicIds, shop } from '@muane/contracts';
import { dto, internal, InternalGuard, JwtGuard, RolesGuard, Roles, ServiceDatabase } from '@muane/nest-common';
import { Media, type Upload } from './media';
import { Products } from './products';
import { ApprovedShops } from './public';

type SellerRequest = Request & { user: Principal; shopId: string };

async function approvedShop(req: SellerRequest) {
  const result = await internal('SHOP_PORT', '/shops/me', String(req.get('x-request-id')), req.headers.authorization);
  const own = shop.safeParse((await result.json()).shop);
  return own.success && own.data.ownerId === req.user.sub && own.data.status === 'approved'
    ? own.data.id : undefined;
}

@Injectable()
export class ApprovedOwner implements CanActivate {
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<SellerRequest>();
    const shopId = await approvedShop(req);
    if (!shopId) throw new ForbiddenException('Shop chưa được duyệt hoặc đã bị tạm ngưng.');
    req.shopId = shopId;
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

  @Post('internal/owned-variants')
  async owned(@Req() req: SellerRequest, @Body() body: unknown) {
    const { ids } = dto(publicIds, body);
    const matches = await this.db.pool.query(
      `SELECT v.id,p.id AS "productId",p.status='active' AS listed FROM product_variants v JOIN products p ON p.id=v.product_id
       WHERE p.shop_id=$1 AND v.id=ANY($2::uuid[]) AND p.status <> 'banned'`, [req.shopId, ids]);
    if (matches.rowCount !== ids.length) throw new ForbiddenException('SKU không thuộc shop hoặc đã bị khóa.');
    return { shopId: req.shopId, variants: matches.rows };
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

@Injectable()
export class MediaSession extends JwtGuard {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>();
    return !req.headers.authorization || super.canActivate(ctx);
  }
}

@Controller('media')
@UseGuards(InternalGuard, MediaSession)
export class MediaController {
  constructor(private readonly db: ServiceDatabase, private readonly media: Media,
    private readonly approved: ApprovedShops) {}

  @Get(':id')
  async read(@Param('id', ParseUUIDPipe) id: string, @Req() req: SellerRequest) {
    const { rows: [image] } = await this.db.pool.query(
      `SELECT i.object_key, p.shop_id, p.status FROM product_images i
       JOIN products p ON p.id=i.product_id WHERE i.id=$1`, [id]);
    if (!image) throw new NotFoundException();
    const visible = image.status === 'active'
      ? (await this.approved.lookup([image.shop_id], String(req.get('x-request-id')))).has(image.shop_id)
      : req.user?.role === 'seller' && await approvedShop(req) === image.shop_id;
    if (!visible) throw new NotFoundException();
    return new StreamableFile(await this.media.get(image.object_key), { type: 'image/webp' });
  }
}
