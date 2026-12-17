import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { CHECKS, HealthController, configureHttp, JwtGuard, required, RolesGuard } from '@muane/nest-common';
import { GatewayController } from './controller';
import { IdentityClient } from './identity';
import { LoginLimit } from './login-limit';

@Module({
  controllers: [HealthController, GatewayController],
  providers: [
    IdentityClient, LoginLimit, JwtGuard, RolesGuard,
    {
      provide: CHECKS, inject: [IdentityClient, LoginLimit],
      useFactory: (identity: IdentityClient, limiter: LoginLimit) => ({
        identity: () => identity.probe(), redis: () => limiter.probe()
      })
    }
  ]
})
class GatewayModule {}

async function main() {
  const app = await NestFactory.create(GatewayModule, { logger: false });
  configureHttp(app, 'gateway');
  await app.listen(Number(required('GATEWAY_PORT')), '127.0.0.1');
}

main().catch(() => {
  console.error('Gateway startup failed');
  process.exit(1);
});
