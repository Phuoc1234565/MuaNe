import assert from 'node:assert/strict';
import test from 'node:test';
import { needsApproval } from './shops';

test('approval has one allowed transition', () => {
  assert.equal(needsApproval('pending'), true);
  assert.equal(needsApproval('approved'), false);
  assert.throws(() => needsApproval('suspended'));
});
