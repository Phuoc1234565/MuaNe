import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { CHECKS, HealthController, configureHttp, required, InternalGuard } from '@muane/nest-common';
import { Catalog } from './catalog';
import { Consumer } from './consumer';
import { Indexer } from './indexer';
import { Meili } from './meili';
import { Search, SearchController } from './search';

@Module({
  controllers: [HealthController, SearchController],
  providers: [
    InternalGuard, Catalog, Consumer, Indexer, Meili, Search,
    {
      provide: CHECKS, inject: [Indexer, Consumer, Meili],
      useFactory: (index: Indexer, consumer: Consumer, meili: Meili) => ({
        rabbitmq: async () => { if (!consumer.ready) throw new Error(); },
        meilisearch: async () => {
          if (!index.initialized) throw new Error();
          return meili.probe();
        }
      })
    }
  ]
})
class SearchModule {}

async function main() {
  const app = await NestFactory.create(SearchModule, { logger: false });
  configureHttp(app, 'search-service');
  await app.listen(Number(required('SEARCH_PORT')), '127.0.0.1');
}

main().catch(() => {
  console.error('Search startup failed');
  process.exit(1);
});
