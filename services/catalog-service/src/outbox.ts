import { Injectable } from '@nestjs/common';
import { productExchange } from '@muane/contracts';
import { bindInventory, bindSearch, ServiceDatabase, TransactionalOutbox } from '@muane/nest-common';

export { retrySeconds } from '@muane/nest-common';

@Injectable()
export class OutboxWorker extends TransactionalOutbox {
  constructor(db: ServiceDatabase) {
    super(db, productExchange, async channel => {
      await bindSearch(channel);
      await bindInventory(channel);
      await channel.assertQueue('muane.catalog.events', { durable: true });
      await channel.bindQueue('muane.catalog.events', productExchange, 'product.*');
    });
  }
}
