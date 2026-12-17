import { generateKeyPairSync, randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import jwt from 'jsonwebtoken';
import { audience, issuer, type Principal } from '@muane/contracts';
import { JwtGuard, Roles, RolesGuard } from './auth';

class Protected {
  @Roles('admin')
  admin() {}
}

test('verify JWT expiry, audience, role and permissions', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  process.env.JWT_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const guard = new JwtGuard();
  const roles = new RolesGuard(new Reflector());
  const req: { headers: { authorization: string }; user?: Principal } = { headers: { authorization: '' } };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => Protected.prototype.admin,
    getClass: () => Protected
  } as unknown as ExecutionContext;
  const sub = randomUUID();
  const authorize = (role: string, ttl = 60, aud = audience as string) => {
    const token = jwt.sign({ sub, role }, privateKey, {
      algorithm: 'RS256', expiresIn: ttl, issuer, audience: aud
    });
    req.headers.authorization = 'Bearer ' + token;
    return guard.canActivate(ctx);
  };
  assert.throws(() => authorize('buyer', -10), UnauthorizedException);
  assert.throws(() => authorize('admin', 60, 'wrong'), UnauthorizedException);
  assert.throws(() => authorize('unknown'), UnauthorizedException);
  for (const role of ['buyer', 'seller', 'admin']) {
    assert.equal(authorize(role), true);
    assert.deepEqual(req.user, { sub, role });
    assert.equal(roles.canActivate(ctx), role === 'admin');
  }
});
