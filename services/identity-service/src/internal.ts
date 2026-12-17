import { timingSafeEqual } from 'node:crypto';
import {
  Body, CanActivate, Controller, ExecutionContext, HttpCode, Injectable, Post, UseGuards
} from '@nestjs/common';
import type { Request } from 'express';
import { register, login, refresh } from '@muane/contracts';
import { dto, required } from '@muane/nest-common';
import { AuthService } from './auth';

@Injectable()
export class InternalGuard implements CanActivate {
  private readonly expected = Buffer.from(required('INTERNAL_KEY'));

  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>();
    const key = Buffer.from(req.get('x-internal-key') ?? '');
    return key.length === this.expected.length && timingSafeEqual(key, this.expected);
  }
}

@Controller('auth')
@UseGuards(InternalGuard)
export class InternalController {
  constructor(private readonly auth: AuthService) {}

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
}
