import test from 'node:test';
import assert from 'node:assert/strict';
import type { Response } from 'express';
import { setSession } from './controller';

test('session exposes only the access token in JSON', () => {
  const cookies: unknown[][] = [];
  const res = { cookie: (...args: unknown[]) => cookies.push(args) } as unknown as Response;
  const result = setSession(res, { accessToken: 'access', refreshToken: 'refresh' });
  assert.deepEqual(result, { accessToken: 'access' });
  assert.equal(cookies.length, 1);
  assert.equal(cookies[0][0], 'muane_refresh');
  assert.equal(cookies[0][1], 'refresh');
  assert.equal((cookies[0][2] as { httpOnly: boolean }).httpOnly, true);
});
