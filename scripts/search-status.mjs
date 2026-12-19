import { createRequire } from 'node:module';
import { failedQueue, searchQueue } from '../packages/contracts/dist/index.js';

const { connect } = createRequire(new URL('../services/search-service/package.json', import.meta.url))('amqplib');

async function inspectIndex() {
  const get = async path => {
    const response = await fetch('http://127.0.0.1:' + Number(process.env.MEILI_PORT) + path, {
      redirect: 'error', signal: AbortSignal.timeout(6000),
      headers: { authorization: 'Bearer ' + process.env.MEILI_MASTER_KEY }
    });
    if (!response.ok) throw Error('Meilisearch HTTP ' + response.status);
    return response.json();
  };
  const { numberOfDocuments, isIndexing } = await get('/indexes/products/stats');
  console.log('products', { numberOfDocuments, isIndexing });
  const { results } = await get('/tasks?indexUids=products&limit=5');
  console.table(results.map(({ uid, type, status, error }) => ({ uid, type, status, code: error?.code ?? '' })));
}

async function inspectQueues() {
  const connection = await connect({ hostname: '127.0.0.1', port: Number(process.env.RABBITMQ_PORT),
    username: 'muane', password: process.env.RABBITMQ_PASSWORD }, { timeout: 5000 });
  try {
    const channel = await connection.createChannel();
    channel.on('error', () => {});
    for (const name of [searchQueue, failedQueue]) console.log(await channel.checkQueue(name));
  } finally { await connection.close(); }
}

for (const inspect of [inspectIndex, inspectQueues]) {
  try { await inspect(); }
  catch {
    console.error(inspect.name, 'failed. Check Compose, Search initialization and local settings.');
    process.exitCode = 1;
  }
}
