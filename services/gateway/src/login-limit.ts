import {
  CanActivate, ExecutionContext, HttpException, Injectable, OnModuleDestroy, ServiceUnavailableException
} from '@nestjs/common';
import type { Request } from 'express';
import Redis from 'ioredis';
import { required } from '@muane/nest-common';

const increment = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], 60) end
return count`;

@Injectable()
export class LoginLimit implements CanActivate, OnModuleDestroy {
  private readonly redis = new Redis({
    host: '127.0.0.1', port: Number(required('REDIS_PORT')), password: required('REDIS_PASSWORD'),
    enableOfflineQueue: false, commandTimeout: 1500, connectTimeout: 1500, maxRetriesPerRequest: 1
  }).on('error', () => { /* Readiness and login report unavailable. */ });

  async probe() {
    if (await this.redis.ping() !== 'PONG') throw new ServiceUnavailableException();
  }

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>();
    const count = await this.redis.eval(increment, 1, 'muane:login:' + req.ip)
      .catch(() => { throw new ServiceUnavailableException(); });
    if (Number(count) > 10) throw new HttpException('Too many login attempts', 429);
    return true;
  }

  onModuleDestroy() { this.redis.disconnect(); }
}
