import { randomUUID } from 'node:crypto';
import { BadRequestException, type INestApplication } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import pino from 'pino';
import { z } from 'zod';

export function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Error('Missing ' + key);
  return value;
}

export function dto<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new BadRequestException('Invalid input');
  return parsed.data;
}

export function configureHttp(app: INestApplication, service: string) {
  const log = pino({ base: { service } });
  app.enableShutdownHooks();
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = service === 'gateway' ? randomUUID() :
      z.uuid().safeParse(req.get('x-request-id')).data ?? randomUUID();
    const start = Date.now();
    res.setHeader('x-request-id', requestId);
    res.setHeader('cache-control', 'no-store');
    res.on('finish', () => {
      log.info({ requestId, method: req.method, status: res.statusCode, ms: Date.now() - start });
    });
    next();
  });
}
