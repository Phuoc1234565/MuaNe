import { setTimeout as wait } from 'node:timers/promises';
import { Injectable } from '@nestjs/common';
import type { SearchQuery } from '@muane/contracts';
import { required } from '@muane/nest-common';
import { type Document, maxHits, searchParams, settings } from './documents';

const index = '/indexes/products';

@Injectable()
export class Meili {
  private async request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const response = await fetch('http://127.0.0.1:' + Number(required('MEILI_PORT')) + path, {
      method, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(6000),
      headers: { authorization: 'Bearer ' + required('MEILI_MASTER_KEY'), 'content-type': 'application/json' }
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Meilisearch HTTP ' + response.status);
    }
    return response.json();
  }

  async task(path: string, method: string, body?: unknown) {
    const { taskUid } = await this.request<{ taskUid: number }>(path, method, body);
    if (!Number.isSafeInteger(taskUid)) throw new Error('Invalid task id');
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      const task = await this.request<{ status: string; error?: { code: string } }>('/tasks/' + taskUid);
      if (task.status === 'succeeded') return;
      if (!['enqueued', 'processing'].includes(task.status)) {
        throw new Error('Task ' + taskUid + ' ' + task.status + ' ' + (task.error?.code ?? ''));
      }
      await wait(100);
    }
    throw new Error('Task timeout ' + taskUid);
  }

  async configure() {
    // A settings update creates the index if it does not exist yet.
    await this.task(index + '/settings', 'PATCH', settings);
  }

  probe() { return this.request(index + '/stats'); }

  async upsert(documents: Document[]) {
    if (documents.length) await this.task(index + '/documents?primaryKey=id', 'POST', documents);
  }

  async remove(ids: string[]) {
    if (ids.length) await this.task(index + '/documents/delete-batch', 'POST', ids);
  }

  async documents() {
    const result = new Map<string, Document>();
    for (let offset = 0; ; offset += 500) {
      const { results, total } = await this.request<{ results: Document[]; total: number }>(
        index + '/documents?limit=500&offset=' + offset);
      for (const doc of results) result.set(doc.id, doc);
      if (offset + results.length >= total) return result;
    }
  }

  async *candidates(query: SearchQuery) {
    const params = searchParams(query);
    for (let page = 1; ; page++) {
      const { hits, totalHits } = await this.request<{ hits: { id: string }[]; totalHits: number }>(
        index + '/search', 'POST', { ...params, page, hitsPerPage: 100, attributesToRetrieve: ['id'] });
      if (!Number.isSafeInteger(totalHits) || totalHits > maxHits) throw new Error('Search window exceeded');
      if (hits.length) yield hits.map(hit => hit.id);
      if (page * 100 >= totalHits) return;
    }
  }
}
