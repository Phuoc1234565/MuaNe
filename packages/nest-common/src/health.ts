import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { connect } from 'amqplib';
import { required } from './http';

export const CHECKS = Symbol('readiness');
export type Checks = Record<string, () => Promise<unknown>>;

export async function checkBroker() {
  const connection = await connect({
    hostname: '127.0.0.1', port: Number(required('RABBITMQ_PORT')),
    username: 'muane', password: required('RABBITMQ_PASSWORD')
  }, { timeout: 2000 });
  connection.on('error', () => {});
  await connection.close();
}

async function check(probe: Checks[string]) {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      probe(),
      new Promise<never>((_, reject) => { timer = setTimeout(reject, 4000); })
    ]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

@Controller()
export class HealthController {
  constructor(@Inject(CHECKS) private readonly checks: Checks) {}

  @Get('health')
  health() { return { status: 'ok' }; }

  @Get('ready')
  async ready() {
    const results = await Promise.all(Object.entries(this.checks).map(async ([name, probe]) =>
      [name, await check(probe)] as const
    ));
    const checks = Object.fromEntries(results);
    if (!results.length || results.some(([, ok]) => !ok)) {
      throw new ServiceUnavailableException({ status: 'unavailable', checks });
    }
    return { status: 'ready', checks };
  }
}
