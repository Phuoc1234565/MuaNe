import {
  Body, Controller, Get, HttpCode, Post, UseGuards
} from '@nestjs/common';
import { Database } from './database';
import { CurrentUser } from '@muane/nest-common';
import { addressInput, type Principal, register, login, refresh, grantSeller } from '@muane/contracts';
import { dto, InternalGuard, JwtGuard, Roles, RolesGuard } from '@muane/nest-common';
import { AuthService } from './auth';

@Controller('auth')
@UseGuards(InternalGuard)
export class InternalController {
  constructor(private readonly auth: AuthService, private db: Database) {}

  @UseGuards(JwtGuard)
  @Get('addresses')
  async addresses(@CurrentUser() user: Principal) {
    return (await this.db.pool.query(
      'SELECT id,receiver,phone,province,district,ward,detail FROM addresses WHERE user_id=$1 ORDER BY is_default DESC,id',
      [user.sub])).rows;
  }

  @UseGuards(JwtGuard)
  @Post('addresses')
  async addAddress(@CurrentUser() user: Principal, @Body() body: unknown) {
    const a = dto(addressInput, body);
    return (await this.db.pool.query(
      `INSERT INTO addresses(user_id,receiver,phone,province,district,ward,detail) VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id,receiver,phone,province,district,ward,detail`,
      [user.sub,a.receiver,a.phone,a.province,a.district,a.ward,a.detail])).rows[0];
  }

  @Post('grant-seller')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles('admin')
  grant(@Body() body: unknown) {
    return this.auth.grantSeller(dto(grantSeller, body).ownerId);
  }

  @Post('register')
  register(@Body() body: unknown) {
    return this.auth.register(dto(register, body));
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown) {
    return this.auth.login(dto(login, body));
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() body: unknown) {
    return this.auth.rotate(dto(refresh, body).refreshToken);
  }

  @Post('logout')
  logout(@Body() body: unknown) {
    return this.auth.logout(dto(refresh, body).refreshToken);
  }
}
