import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const next = createRequire(new URL('../apps/web-seller/package.json', import.meta.url)).resolve('next/dist/bin/next');
const keys = ['PATH', 'SYSTEMROOT', 'TEMP', 'TMP', 'GATEWAY_PORT', 'NEXT_TELEMETRY_DISABLED'];
const env = Object.fromEntries(keys.map(key => [key, process.env[key]]));
const app = spawn(process.execPath, [next, 'start', '-H', '127.0.0.1', '-p', process.env.SELLER_PORT],
  { cwd: 'apps/web-seller', env, stdio: 'inherit' });
app.on('exit', code => { process.exitCode = code ?? 0; });
process.once('SIGINT', () => app.kill());
process.once('SIGTERM', () => app.kill());
