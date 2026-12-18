import {
  Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException, UseGuards
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { parse } from 'cookie';
import { login, register, refresh, refreshLifetimeSeconds, type Principal } from '@muane/contracts';
import { CurrentUser, dto, JwtGuard, Roles, RolesGuard } from '@muane/nest-common';
import { IdentityClient } from './identity';
import { LoginLimit } from './login-limit';

export function setSession(res: Response, session: { accessToken: string; refreshToken: string }) {
  res.cookie('muane_refresh', session.refreshToken, {
    httpOnly: true, secure: process.env.COOKIE_SECURE !== 'false',
    sameSite: 'strict', path: '/auth/refresh', maxAge: refreshLifetimeSeconds * 1000
  });
  return { accessToken: session.accessToken };
}

@Controller()
export class GatewayController {
  constructor(private readonly identity: IdentityClient) {}

  @Post('auth/register')
  register(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return this.identity.register(dto(register, body), String(res.getHeader('x-request-id')));
  }

  @Post('auth/login')
  @UseGuards(LoginLimit)
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const session = await this.identity.login(dto(login, body), String(res.getHeader('x-request-id')));
    return setSession(res, session);
  }

  @Post('auth/refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const parsed = refresh.safeParse({ refreshToken: parse(req.headers.cookie ?? '').muane_refresh });
    if (!parsed.success) throw new UnauthorizedException();
    const session = await this.identity.rotate(parsed.data.refreshToken, String(res.getHeader('x-request-id')));
    return setSession(res, session);
  }

  @Post('auth/refresh/logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const parsed = refresh.safeParse({ refreshToken: parse(req.headers.cookie ?? '').muane_refresh });
    if (parsed.success) await this.identity.logout(parsed.data.refreshToken, String(res.getHeader('x-request-id')));
    res.clearCookie('muane_refresh', { path: '/auth/refresh' });
    return { ok: true };
  }

  @UseGuards(JwtGuard)
  @Get('me')
  me(@CurrentUser() user: Principal) { return user; }

  @UseGuards(JwtGuard, RolesGuard)
  @Roles('admin')
  @Get('admin')
  admin(@CurrentUser() user: Principal) { return user; }
}
