import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';

function launch(service, variables, output) {
  const keys = ['SYSTEMROOT', 'PATH', 'INTERNAL_KEY', 'JWT_PUBLIC_KEY', ...variables];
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
      'IDENTITY_PORT', 'JWT_PRIVATE_KEY', 'POSTGRES_PORT', 'IDENTITY_DB_PASSWORD', 'RABBITMQ_PORT', 'RABBITMQ_PASSWORD'
    ], output),
    launch('shop-service', [
      'SHOP_PORT', 'IDENTITY_PORT', 'POSTGRES_PORT', 'SHOP_DB_PASSWORD', 'RABBITMQ_PORT', 'RABBITMQ_PASSWORD'
    ], output),
    launch('catalog-service', [
      'CATALOG_PORT', 'SHOP_PORT', 'POSTGRES_PORT', 'CATALOG_DB_PASSWORD', 'RABBITMQ_PORT', 'RABBITMQ_PASSWORD',
      'MINIO_PORT', 'MINIO_ACCESS_KEY', 'MINIO_SECRET_KEY', 'MINIO_BUCKET'
    ], output),
    launch('inventory-service', [
      'INVENTORY_PORT', 'POSTGRES_PORT', 'INVENTORY_DB_PASSWORD', 'CATALOG_PORT', 'RESERVATION_TTL_SECONDS',
      'RABBITMQ_PORT', 'RABBITMQ_PASSWORD'
    ], output),
    launch('order-service', [
      'ORDER_PORT', 'CART_PORT', 'IDENTITY_PORT', 'INVENTORY_PORT', 'SHOP_PORT', 'PAYMENT_PORT',
      'POSTGRES_PORT', 'ORDER_DB_PASSWORD', 'RABBITMQ_PORT', 'RABBITMQ_PASSWORD', 'RESERVATION_TTL_SECONDS'
    ], output),
    launch('payment-service', [
      'PAYMENT_PORT', 'POSTGRES_PORT', 'PAYMENT_DB_PASSWORD', 'RABBITMQ_PORT', 'RABBITMQ_PASSWORD',
      'MOMO_PARTNER_CODE', 'MOMO_ACCESS_KEY', 'MOMO_SECRET_KEY', 'MOMO_IPN_URL',
      'PAYMENT_FIXTURE', 'FIXTURE_KEY', 'SANDBOX_RETURN_URL', 'VNPAY_TMN_CODE', 'VNPAY_HASH_SECRET', 'VNPAY_SERVER_IP'
    ], output),
    launch('cart-service', [
      'CART_PORT', 'CATALOG_PORT', 'INVENTORY_PORT', 'REDIS_PORT', 'REDIS_PASSWORD'
    ], output),
    ...(process.env.WITHOUT_SEARCH === '1' ? [] : [launch('search-service', [
      'SEARCH_PORT', 'CATALOG_PORT', 'RABBITMQ_PORT', 'RABBITMQ_PASSWORD', 'MEILI_PORT', 'MEILI_MASTER_KEY'
    ], output)]),
    launch('gateway', [
      'BUYER_PORT', 'ORDER_PORT', 'PAYMENT_PORT', 'CART_PORT', 'INVENTORY_PORT', 'WITHOUT_SEARCH',
      'GATEWAY_PORT', 'IDENTITY_PORT', 'SHOP_PORT', 'CATALOG_PORT', 'SELLER_PORT',
      'REDIS_PORT', 'REDIS_PASSWORD', 'COOKIE_SECURE', 'SEARCH_PORT'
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
