import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { start } from './start.mjs';

const base = 'http://127.0.0.1:' + process.env.GATEWAY_PORT;
const internal = 'http://127.0.0.1:' + process.env.IDENTITY_PORT;
const credentials = { email: randomUUID() + '@example.com', password: randomUUID() };
const registration = { ...credentials, fullName: 'Người mua thử nghiệm' };
let logs = '';
const stop = start(chunk => { logs += chunk.toString(); });

async function request(path, status, body, headers = {}, origin = base) {
  const res = await fetch(origin + path, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(8000),
    headers: { 'content-type': 'application/json', ...headers },
    body: body && JSON.stringify(body)
  });
  assert.equal(res.status, status, path + ' returned ' + res.status + ', expected ' + status);
  assert.ok(res.headers.has('x-request-id'));
  console.log(path, status);
  return { data: await res.json(), cookie: res.headers.get('set-cookie') };
}

function session({ data, cookie }) {
  assert.deepEqual(Object.keys(data), ['accessToken']);
  assert.ok(data.accessToken);
  assert.ok(cookie?.includes('HttpOnly') && cookie.includes('SameSite=Strict'));
  return { token: data.accessToken, cookie: cookie.split(';')[0] };
}

const bearer = token => ({ authorization: 'Bearer ' + token });
try {
  let ready = false;
  for (let i = 0; i < 45; i++) {
    const res = await fetch(base + '/ready', { signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (res?.ok) { ready = true; break; }
    await wait(500);
  }
  assert.ok(ready, 'Gateway not ready. Check ports, migration and Compose health.');
  await request('/health', 200);
  await request('/ready', 200);
  await request('/auth/register', 403, registration, {}, internal);
  await request('/auth/register', 400, { ...registration, role: 'admin' });
  const { data: buyer } = await request('/auth/register', 201, registration);
  assert.equal(buyer.role, 'buyer');
  assert.deepEqual(Object.keys(buyer).sort(), ['email', 'fullName', 'id', 'role']);
  await request('/auth/register', 409, { ...registration, email: credentials.email.toUpperCase() });
  await request('/auth/login', 401, { ...credentials, password: randomUUID() });
  const original = session(await request('/auth/login', 200, credentials));
  await request('/me', 401);
  await request('/me', 401, null, bearer(original.token + 'x'));
  await request('/admin', 403, null, bearer(original.token));
  const me = await request('/me', 200, null, bearer(original.token));
  assert.deepEqual(me.data, { sub: buyer.id, role: 'buyer' });
  await request('/auth/refresh', 401, {});
  const current = session(await request('/auth/refresh', 200, {}, { cookie: original.cookie }));
  assert.ok(original.token !== current.token && original.cookie !== current.cookie);
  await request('/auth/refresh', 401, {}, { cookie: original.cookie });
  const again = await request('/me', 200, null, bearer(current.token));
  assert.deepEqual(again.data, me.data);
  const rotate = () => fetch(base + '/auth/refresh', {
    method: 'POST', headers: { cookie: current.cookie }, signal: AbortSignal.timeout(8000)
  }).then(res => res.status);
  assert.deepEqual((await Promise.all([rotate(), rotate()])).sort(), [200, 401]);
  console.log('Concurrent rotation passed');
  if (process.argv.includes('--rate-limit')) {
    // Two login attempts above count towards the same IP's budget.
    for (let i = 0; i < 8; i++) await request('/auth/login', 400, {});
    await request('/auth/login', 429, credentials);
  }
  for (const secret of [credentials.password, original.token, current.token, original.cookie.split('=')[1],
    current.cookie.split('=')[1], process.env.INTERNAL_KEY]) {
    assert.ok(!logs.includes(secret), 'Sensitive value in logs');
  }
  console.log('Gateway authentication smoke passed');
} finally {
  await stop();
}
