import {
  Body, Controller, HttpCode, Post, UseGuards
} from '@nestjs/common';
import { register, login, refresh, grantSeller } from '@muane/contracts';
import { dto, InternalGuard, JwtGuard, Roles, RolesGuard } from '@muane/nest-common';
import { AuthService } from './auth';

@Controller('auth')
@UseGuards(InternalGuard)
export class InternalController {
  constructor(private readonly auth: AuthService) {}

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
