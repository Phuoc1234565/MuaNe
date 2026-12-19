import { randomUUID } from 'node:crypto';

const response = await fetch('http://127.0.0.1:' + Number(process.env.SEARCH_PORT) + '/internal/reindex', {
  method: 'POST', redirect: 'error', signal: AbortSignal.timeout(300000),
  headers: { 'x-internal-key': process.env.INTERNAL_KEY, 'x-request-id': randomUUID() }
});
if (!response.ok) throw new Error('Reindex failed: HTTP ' + response.status + '. Check search-service logs.');
console.log('Reindex complete', await response.json());
