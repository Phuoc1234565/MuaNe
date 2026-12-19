import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Catalog } from './catalog';
import { documentOf } from './documents';
import { Meili } from './meili';

@Injectable()
export class Indexer implements OnModuleInit, OnModuleDestroy {
  private tail = Promise.resolve();
  private timer?: NodeJS.Timeout;
  private stopped = false;
  initialized = false;

  constructor(private readonly catalog: Catalog, private readonly meili: Meili) {}

  // Only one writer. In particular the CLI delegates to this process rather than
  // racing queued updates with a second independent snapshot of Catalog.
  private serialize<T>(operation: () => Promise<T>) {
    const next = this.tail.then(operation);
    this.tail = next.then(() => {}, () => {});
    return next;
  }

  sync(id: string, eventId: string) {
    return this.serialize(async () => {
      if (!this.initialized) throw new Error('Index not initialized');
      const [current] = await this.catalog.cards([id], eventId);
      if (current) await this.meili.upsert([documentOf(current)]);
      else await this.meili.remove([id]);
    });
  }

  reconcile(requestId: string, rebuild = false) {
    return this.serialize(async () => {
      if (rebuild || !this.initialized) await this.meili.configure();
      const existing = await this.meili.documents();
      let indexed = 0, written = 0;
      for await (const cards of this.catalog.scan(requestId)) {
        const changed = cards.map(documentOf).filter(doc => {
          const previous = existing.get(doc.id);
          existing.delete(doc.id);
          return rebuild || !isDeepStrictEqual(previous, doc);
        });
        await this.meili.upsert(changed);
        indexed += cards.length;
        written += changed.length;
      }
      // No sweeping until the last Catalog page has been verified successfully.
      const stale = [...existing.keys()];
      for (let i = 0; i < stale.length; i += 500) await this.meili.remove(stale.slice(i, i + 500));
      this.initialized = true;
      return { indexed, written, removed: stale.length };
    });
  }

  onModuleInit() { void this.refresh(); }

  private async refresh() {
    try {
      const report = await this.reconcile(randomUUID());
      if (report.written || report.removed) console.log('Search reconciled', report);
    } catch (error) {
      console.warn('Search reconciliation failed', (error as Error).message);
    }
    if (!this.stopped) this.timer = setTimeout(() => void this.refresh(), this.initialized ? 60000 : 3000);
  }

  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
  }
}
