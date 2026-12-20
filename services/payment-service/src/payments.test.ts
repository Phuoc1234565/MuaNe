import test from 'node:test';
import assert from 'node:assert/strict';
import type { ServiceDatabase } from '@muane/nest-common';

test('COD-only startup leaves unsent payment and refund jobs untouched', async () => {
  // Node runs this test file in its own process. Do not inherit a local merchant.
  delete process.env.PAYMENT_FIXTURE;
  delete process.env.SANDBOX_RETURN_URL;
  const { Payments, methods } = await import('./payments.js');
  const db = {
    transaction() { assert.fail('No checkout or refund may be claimed without a configured adapter'); }
  } as unknown as ServiceDatabase;
  const service = new Payments(db);
  assert.deepEqual(methods().methods, []);
  assert.equal(await service.work(), false);
  assert.equal(await service.ipn('vnpay', {}), '97');
  assert.equal(await service.ipn('momo', {}), '97');
});
