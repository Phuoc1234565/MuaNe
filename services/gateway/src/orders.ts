import { BadRequestException, HttpCode, Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { internal, JwtGuard } from '@muane/nest-common';

function forward(req: Request,body?:unknown) {
  const address = req.path==='/addresses';
  return internal(address?'IDENTITY_PORT':'ORDER_PORT',address?'/auth/addresses':req.path,
    String(req.res?.getHeader('x-request-id')),req.headers.authorization,{
      method:req.method,headers:{'content-type':'application/json','idempotency-key':req.get('idempotency-key') ?? ''},
      body:JSON.stringify(body)
    }).then(r => r.json());
}

@Controller()
export class OrderGateway {
  @UseGuards(JwtGuard)
  @Get(['addresses','checkouts','checkouts/:id','seller/orders','seller/orders/:id'])
  read(@Req() r:Request) { return forward(r); }

  @UseGuards(JwtGuard)
  @Post(['addresses','checkout/preview','checkout','checkouts/:id/retry','orders/:id/cancel','seller/orders/:id/:action'])
  write(@Req() r:Request,@Body() data:unknown) { return forward(r,data); }

  private async receive(req:Request,provider:string,data:unknown) {
    const result = await internal('PAYMENT_PORT','/internal/ipn/'+provider,String(req.res?.getHeader('x-request-id')),'',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)
    });
    return (await result.json()).code as string;
  }

  @Post('payments/momo/ipn')
  @HttpCode(204)
  async momo(@Req() r:Request,@Body() data:unknown) {
    const code=await this.receive(r,'momo',data);
    if (!['00','02'].includes(code)) throw new BadRequestException();
  }

  @Get('payments/vnpay/ipn')
  async vnpay(@Req() r:Request,@Query() data:unknown) {
    const code = await this.receive(r,'vnpay',data);
    return { RspCode:code,Message:code==='00'?'Confirm Success':code==='02'?'Already confirmed':'Invalid transaction' };
  }
}
