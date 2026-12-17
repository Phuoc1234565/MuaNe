import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';

function launch(service, variables, output) {
  const keys = ['SYSTEMROOT', 'PATH', 'IDENTITY_PORT', 'INTERNAL_KEY', ...variables];
  const env = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const child = spawn(process.execPath, ['services/' + service + '/dist/main.js'], {
    env, stdio: ['ignore', output ? 'pipe' : 'inherit', output ? 'pipe' : 'inherit']
  });
  if (output) {
    child.stdout.on('data', output);
    child.stderr.on('data', output);
  }
  return child;
}

export function start(output) {
  const children = [
    launch('identity-service', [
      'JWT_PRIVATE_KEY', 'POSTGRES_PORT', 'IDENTITY_DB_PASSWORD', 'RABBITMQ_PORT', 'RABBITMQ_PASSWORD'
    ], output),
    launch('gateway', [
      'GATEWAY_PORT', 'JWT_PUBLIC_KEY', 'REDIS_PORT', 'REDIS_PASSWORD', 'COOKIE_SECURE'
    ], output)
  ];
  let closing = false;
  const exited = children.map(child => once(child, 'close'));
  const stop = async () => {
    closing = true;
    for (const child of children) {
      if (child.exitCode === null && !child.signalCode) child.kill();
    }
    await Promise.all(exited);
  };
  for (const child of children) {
    child.on('exit', () => {
      if (!closing) {
        process.exitCode = 1;
        void stop();
      }
    });
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  return stop;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) start();
