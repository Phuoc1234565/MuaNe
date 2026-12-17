import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from './index';

test('normalize email, reject extra fields and bcrypt truncation', () => {
  const input = { fullName: '  An ', email: ' An@Example.com ', password: 'demo-only-123' };
  assert.equal(register.parse(input).email, 'an@example.com');
  assert.equal(register.parse(input).fullName, 'An');
  assert.equal(register.safeParse({ ...input, role: 'admin' }).success, false);
  assert.equal(register.safeParse({ ...input, password: 'đ'.repeat(37) }).success, false);
});
