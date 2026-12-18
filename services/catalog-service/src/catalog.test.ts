import assert from 'node:assert/strict';
import test from 'node:test';
import { retrySeconds } from './outbox';
import { decode } from './media';

test('bounded exponential retry', () => {
  assert.deepEqual([0, 1, 2, 5, 6, 1000].map(retrySeconds), [1, 2, 4, 32, 60, 60]);
});

test('reject malformed or unsupported image payloads', async () => {
  await assert.rejects(decode({ buffer: Buffer.from('invalid image'), mimetype: 'image/png' }));
  await assert.rejects(decode({ buffer: Buffer.from('<svg/>'), mimetype: 'image/svg+xml' }));
});
