import {
  Body, ConflictException, Controller, ForbiddenException, Get, Headers, HttpCode,
  NotFoundException, Param, ParseUUIDPipe, Post, UseGuards
} from '@nestjs/common';
import { type Principal, type Shop, publicIds, shopApplication } from '@muane/contracts';
import {
  CurrentUser, dto, InternalGuard, internal, JwtGuard, Roles, RolesGuard, ServiceDatabase
} from '@muane/nest-common';

const columns = `id, owner_id AS "ownerId", name, slug, description, logo_url AS "logoUrl",
  status, is_mall AS "isMall", created_at AS "createdAt"`;

export function needsApproval(status: Shop['status']) {
  if (status === 'suspended') throw new ForbiddenException('Shop đang bị tạm ngưng.');
  return status === 'pending';
}

@Controller('internal/public-shops')
@UseGuards(InternalGuard)
export class PublicShops {
  constructor(private readonly db: ServiceDatabase) {}

  @Post()
  @HttpCode(200)
  async approved(@Body() body: unknown) {
    const { ids } = dto(publicIds, body);
    return (await this.db.pool.query<Pick<Shop, 'id' | 'name'>>(
      "SELECT id, name FROM shops WHERE status='approved' AND id=ANY($1::uuid[])", [ids]
    )).rows;
  }
}

@Controller('shops')
@UseGuards(InternalGuard, JwtGuard, RolesGuard)
export class Shops {
  constructor(private readonly db: ServiceDatabase) {}

  @Get('me')
  async me(@CurrentUser() user: Principal) {
    const result = await this.db.pool.query<Shop>('SELECT ' + columns + ' FROM shops WHERE owner_id=$1', [user.sub]);
    return { shop: result.rows[0] ?? null };
  }

  @Post()
  @Roles('buyer', 'seller')
  async apply(@CurrentUser() user: Principal, @Body() body: unknown) {
    const input = dto(shopApplication, body);
    return this.db.transaction(async client => {
      const result = await client.query<Shop>(
        `INSERT INTO shops(owner_id,name,slug,description,logo_url) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT DO NOTHING RETURNING ${columns}`,
        [user.sub, input.name, input.slug, input.description, input.logoUrl]
      );
      if (result.rowCount) return result.rows[0];
      // Either unique index may win a concurrent insert. Read the committed row in a new
      // READ COMMITTED statement, scoped to the JWT owner, never to the slug alone.
      const existing = (await client.query<Shop>(
        'SELECT ' + columns + ' FROM shops WHERE owner_id=$1', [user.sub]
      )).rows[0];
      if (!existing) throw new ConflictException('Đường dẫn shop đã được sử dụng.');
      if (existing.slug !== input.slug) throw new ConflictException('Bạn đã đăng ký shop.');
      return existing;
    });
  }

  @Post(':id/approve')
  @HttpCode(200)
  @Roles('admin')
  async approve(@Param('id', ParseUUIDPipe) id: string, @Headers('x-request-id') requestId: string,
    @Headers('authorization') authorization: string) {
    return this.db.transaction(async client => {
      const { rows: [current] } = await client.query<Shop>(
        'SELECT ' + columns + ' FROM shops WHERE id=$1 FOR UPDATE', [id]);
      if (!current) throw new NotFoundException();
      if (!needsApproval(current.status)) return current;
      // Idempotent grant. A failed commit leaves the shop pending, so Catalog still refuses writes.
      const response = await internal('IDENTITY_PORT', '/auth/grant-seller', requestId, authorization, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ownerId: current.ownerId })
      });
      await response.body?.cancel();
      return (await client.query<Shop>(
        "UPDATE shops SET status='approved' WHERE id=$1 AND status='pending' RETURNING " + columns, [id]
      )).rows[0];
    });
  }
}
