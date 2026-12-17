import test from 'node:test';
import assert from 'node:assert/strict';
import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health';

test('readiness fails closed, without disclosing dependency errors', async () => {
  const health = new HealthController({
    db: async () => { throw Error('private'); },
    broker: async () => true
  });
  assert.equal(health.health().status, 'ok');
  await assert.rejects(health.ready(), (e: ServiceUnavailableException) => {
    assert.equal(e.getStatus(), 503);
    assert.deepEqual(e.getResponse(), { status: 'unavailable', checks: { db: false, broker: true } });
    return true;
  });
  await assert.rejects(new HealthController({}).ready(), ServiceUnavailableException);
});
