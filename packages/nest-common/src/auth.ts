import { createPublicKey } from 'node:crypto';
import {
  CanActivate, createParamDecorator, ExecutionContext, Injectable, SetMetadata, UnauthorizedException
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import jwt from 'jsonwebtoken';
import { accessClaims, audience, issuer, type Principal, type Role } from '@muane/contracts';
import { required } from './http';

type AuthRequest = Request & { user?: Principal };
const rolesKey = 'muane:roles';
export const Roles = (...roles: Role[]) => SetMetadata(rolesKey, roles);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) =>
  ctx.switchToHttp().getRequest<AuthRequest>().user
);

@Injectable()
export class JwtGuard implements CanActivate {
  private readonly key = createPublicKey({
    key: Buffer.from(required('JWT_PUBLIC_KEY'), 'base64'), type: 'spki', format: 'der'
  });

  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException();
    try {
      const payload = jwt.verify(token, this.key, { algorithms: ['RS256'], issuer, audience });
      const { sub, role } = accessClaims.parse(payload);
      req.user = { sub, role };
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext) {
    const allowed = this.reflector.getAllAndOverride<Role[]>(rolesKey, [ctx.getHandler(), ctx.getClass()]);
    const user = ctx.switchToHttp().getRequest<AuthRequest>().user;
    return !!user && (!allowed || allowed.includes(user.role));
  }
}
