import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { CHECKS, HealthController, checkBroker, configureHttp, required } from '@muane/nest-common';
import { AuthService } from './auth';
import { Database } from './database';
import { InternalController } from './internal';
import { InternalGuard, JwtGuard, RolesGuard } from '@muane/nest-common';

@Module({
  controllers: [HealthController, InternalController],
  providers: [
    AuthService, InternalGuard, JwtGuard, RolesGuard, Database,
    {
      provide: CHECKS, inject: [Database],
      useFactory: (db: Database) => ({
        postgres: () => db.pool.query('SELECT 1 FROM users, refresh_tokens LIMIT 0'),
        rabbitmq: checkBroker
      })
    }
  ]
})
class IdentityModule {}

async function main() {
  const app = await NestFactory.create(IdentityModule, { logger: false });
  configureHttp(app, 'identity');
  await app.listen(Number(required('IDENTITY_PORT')), '127.0.0.1');
}

main().catch(() => {
  console.error('Identity startup failed');
  process.exit(1);
});
