import { timingSafeEqual } from 'node:crypto';
import {
  type CanActivate, type ExecutionContext, HttpException, Injectable, ServiceUnavailableException
} from '@nestjs/common';
import type { Request } from 'express';
import { required } from './http';

@Injectable()
export class InternalGuard implements CanActivate {
  private readonly expected = Buffer.from(required('INTERNAL_KEY'));

  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>();
    const key = Buffer.from(req.get('x-internal-key') ?? '');
    return key.length === this.expected.length && timingSafeEqual(key, this.expected);
  }
}

export async function internal(port: 'SHOP_PORT' | 'CATALOG_PORT' | 'IDENTITY_PORT' | 'SEARCH_PORT' | 'INVENTORY_PORT' | 'CART_PORT' | 'ORDER_PORT' | 'PAYMENT_PORT', path: string,
  requestId: string, authorization = '', init: RequestInit = {}) {
  const response = await fetch('http://127.0.0.1:' + Number(required(port)) + path, {
    ...init, redirect: 'error',
    signal: AbortSignal.timeout(path === '/ready' ? 3500 : init.body instanceof FormData ? 60000 : 25000),
    headers: { ...init.headers, authorization, 'x-internal-key': required('INTERNAL_KEY'),
      'x-request-id': requestId }
  }).catch(() => { throw new ServiceUnavailableException(); });
  if (!response.ok) {
    if ([400, 401, 403, 404, 409, 413, 415].includes(response.status)) {
      const error = await response.json().catch(() => ({}));
      throw new HttpException(error.message ?? 'Yêu cầu không hợp lệ.', response.status);
    }
    await response.body?.cancel();
    throw new ServiceUnavailableException();
  }
  return response;
}
