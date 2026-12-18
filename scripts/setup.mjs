import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'der' },
  publicKeyEncoding: { type: 'spki', format: 'der' }
});
const env = readFileSync('.env.example', 'utf8')
  .replace(/replace-with-random-[\w-]+/g, () => randomBytes(32).toString('hex'))
  .replace('base64-pkcs8', privateKey.toString('base64'))
  .replace('base64-spki', publicKey.toString('base64'));
if (process.argv.includes('--upgrade')) {
  const existing = parseEnv(readFileSync('.env', 'utf8'));
  const missing = Object.entries(parseEnv(env.slice(env.indexOf('SHOP_DB_PASSWORD='))))
    .filter(([key]) => !(key in existing));
  if (missing.length) appendFileSync('.env', '\n' + missing.map(pair => pair.join('=')).join('\n') + '\n');
  console.log('Added', missing.length, 'missing GD2 settings');
} else {
  writeFileSync('.env', env, { flag: 'wx', mode: 0o600 });
  console.log('Created .env');
}
