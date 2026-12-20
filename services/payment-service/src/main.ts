import 'reflect-metadata';
import { Body, Controller, Get, Module, Param, Post, UseGuards } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { z } from 'zod';
import { intent, provider } from '@muane/contracts';
import { CHECKS, HealthController, configureHttp, required, dto, InternalGuard,
  ServiceDatabase, SagaInbox, SagaOutbox } from '@muane/nest-common';
import { methods, Payments } from './payments';

@Controller('internal')
@UseGuards(InternalGuard)
class PaymentController {
  constructor(private service: Payments) {}
  @Get('methods') methods() { return methods(); }
  @Get('payments/:id')
  async state(@Param('id') id: string) { return { payment: await this.service.state(dto(z.uuid(),id)) }; }
  @Post('cancel')
  cancel(@Body() body: unknown) {
    const data = dto(intent.extend({ shopOrderId:z.uuid().optional() }),body);
    return this.service.cancel(data,data.shopOrderId);
  }
  @Post('ipn/:name')
  async ipn(@Param('name') name: string, @Body() body: unknown) {
    return { code: await this.service.ipn(dto(provider,name),body) };
  }
}
@Module({
  controllers:[HealthController,PaymentController],
  providers:[InternalGuard,Payments,
    { provide:ServiceDatabase,useFactory:() => new ServiceDatabase('payment') },
    { provide:SagaOutbox,inject:[ServiceDatabase],useFactory:(db:ServiceDatabase) => new SagaOutbox(db) },
    { provide:SagaInbox,inject:[ServiceDatabase,Payments],
      useFactory:(db:ServiceDatabase,p:Payments) => new SagaInbox(db,'payment',(c,e) => p.request(c,e)) },
    { provide:CHECKS,inject:[ServiceDatabase,SagaInbox],useFactory:(db:ServiceDatabase,q:SagaInbox) => ({
      postgres:() => db.pool.query('SELECT 1 FROM payment_attempts LIMIT 0'),
      rabbitmq: async () => { if (!q.ready) throw new Error(); }
    }) }
  ]
})
class PaymentModule {}
async function main() {
  const app = await NestFactory.create(PaymentModule,{logger:false});
  configureHttp(app,'payment');
  await app.listen(Number(required('PAYMENT_PORT')),'127.0.0.1');
}
main().catch(() => { console.error('Payment startup failed'); process.exit(1); });
