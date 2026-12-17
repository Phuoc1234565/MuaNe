import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'der' },
  publicKeyEncoding: { type: 'spki', format: 'der' }
});
const env = readFileSync('.env.example', 'utf8')
  .replace(/replace-with-random-[\w-]+/g, () => randomBytes(32).toString('hex'))
  .replace('base64-pkcs8', privateKey.toString('base64'))
  .replace('base64-spki', publicKey.toString('base64'));
writeFileSync('.env', env, { flag: 'wx', mode: 0o600 });
console.log('Created .env');
