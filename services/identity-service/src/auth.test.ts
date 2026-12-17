import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { digest } from './auth';

test('refresh digest is deterministic, fixed size and sensitive to changes', () => {
  const token = randomBytes(32).toString('base64url');
  assert.match(digest(token), /^[0-9a-f]{64}$/);
  assert.equal(digest(token), digest(token));
  assert.notEqual(digest(token + 'x'), digest(token));
});
