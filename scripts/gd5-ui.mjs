/* global document,requestAnimationFrame,window,getComputedStyle */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { backend,buyer,seller,call,attempt,notify,until,close } from './gd5-fixture.mjs';

const {chromium}=createRequire(resolve(process.env.PLAYWRIGHT_HOME,'package.json'))('playwright-core');
const out=resolve('docs/screenshots/gd5'), compare=join(tmpdir(),'muane-gd5');
for(const dir of [out,compare]) await mkdir(dir,{recursive:true});
const names=['checkout-nhieu-shop','checkout-chon-phuong-thuc','cod-dat-hang-chua-thu','seller-don-truoc-ban-giao',
  'seller-da-ban-giao-chua-thu','seller-da-xac-nhan-thu-cod','vnpay-trang-thai-xac-nhan','online-thu-lai-tren-cung-checkout',
  'momo-trang-thai-cuoi','don-cua-toi-nhieu-shop','chi-tiet-don-hoan-tien','mobile-checkout'];
const desktop={width:1440,height:900},mobile={width:390,height:844},sample={width:1536,height:1024};
const base='http://127.0.0.1:'+process.env.BUYER_PORT;
const store='http://127.0.0.1:'+process.env.SELLER_PORT;
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const see=(page,text)=>page.getByText(text,{exact:false}).first().waitFor({timeout:35000});
const stop=await backend();
let browser;
try {
  await import('./buyer.mjs');
  await import('./seller.mjs');
  const {token,credentials}=await buyer();
  const skus=['GD3-ART-DA-LAT-A3','GD3-ART-DA-NANG-A4'];
  const shops=[await seller(1),await seller(2)];
  const ids=[];
  for(const [i,s] of shops.entries()){
    const {items}=await call('/products?q='+skus[i],s);
    const v=items.flatMap(p=>p.variants).find(v=>v.sku===skus[i]);
    ids.push(v.id);
    const [stock]=await call('/inventory/stocks',s,{ids:[v.id]});
    if(stock.available<3) await call('/inventory/restock',s,{variantId:v.id,quantity:3-stock.available,operationId:randomUUID()});
  }
  const fill=async()=>{for(const variantId of ids)await call('/cart/items',token,{variantId,qty:1});};
  await fill();
  for(const site of [base,store])await until(()=>fetch(site).then(r=>r.ok).catch(()=>false));
  browser=await chromium.launch({channel:'msedge',headless:true});
  const open=async()=>browser.newPage({viewport:desktop,locale:'vi-VN',reducedMotion:'reduce'});
  const b=await open(),s=await open();
  const errors=[];
  for(const page of [b,s]) {
    page.on('pageerror',e=>errors.push(e.name));
    page.setDefaultTimeout(30000);
  }
  async function shot(p,file,viewport){
    await p.setViewportSize(viewport);
    await p.mouse.move(0,0);
    await p.evaluate(async()=>{
      window.scrollTo(0,0);
      await document.fonts.ready;
      await Promise.all([...document.images].filter(i=>i.src && i.getBoundingClientRect().width).map(i=>i.decode()));
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    });
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'Overflow '+file);
    assert.equal(await p.locator('input[type=password]:visible').count(),0);
    assert.ok(await p.evaluate(()=>getComputedStyle(document.querySelector('h1')).userSelect!=='none'));
    await p.screenshot({path:file,animations:'disabled'});
  }
  async function capture(p,n,ref){
    if(ref)await shot(p,join(compare,ref+'.png'),sample);
    await shot(p,join(out,String(n).padStart(2,'0')+'-'+names[n-1]+'.png'),n===12?mobile:desktop);
    console.log('Captured',n);
  }
  const auth=async(p,data)=>{
    await p.getByLabel('Email',{exact:true}).fill(data.email);
    await p.getByLabel('Mật khẩu',{exact:true}).fill(data.password);
    await p.getByRole('button',{name:'Đăng nhập',exact:true}).last().click();
  };
  const checkout=async()=>{
    const buy=button(b,'Mua hàng');
    await buy.waitFor();
    await buy.focus();
    await b.keyboard.press('Enter');
    await see(b,'Kiện 2');
    await see(b,'MoMo');
    await b.locator('.order-line img').nth(1).waitFor();
  };
  const place=async()=>{
    await button(b,'Đặt hàng').click();
    await b.waitForURL('**/don-mua?id=*');
    return new URL(b.url()).searchParams.get('id');
  };
  await b.goto(base+'/gio-hang');
  await button(b,'Đăng nhập').click();
  await auth(b,credentials);
  await checkout();
  await capture(b,1,'38-checkout');
  await b.getByText('VNPAY',{exact:false}).first().click();
  await capture(b,2);
  await capture(b,12);
  await b.setViewportSize(desktop);
  await b.getByText('Thanh toán khi nhận hàng',{exact:false}).first().click();
  const cod=await place();
  await see(b,'Đặt hàng thành công');
  await see(b,'Chưa thu tiền');
  await b.getByRole('link',{name:'Giỏ hàng, 0 sản phẩm'}).waitFor();
  await capture(b,3,'39-confirmed');
  await b.getByRole('link',{name:'Theo dõi đơn'}).click();
  await see(b,'Đã giữ đủ hàng');
  const own=x=>x.orders.find(o=>o.items[0].variantId===ids[0]);
  const order=own(await call('/checkouts/'+cod,token));
  await s.goto(store);
  await auth(s,{email:'seller1@demo.muane.test',password:process.env.DEMO_SELLER_PASSWORD});
  await button(s,'Đơn hàng').click();
  const code=order.id.slice(0,8).toUpperCase();
  await s.getByLabel('Tìm mã đơn').fill(code);
  await see(s,code);
  await s.locator('.shop-row img[src]').first().waitFor();
  await shot(s,join(compare,'51-list.png'),sample);
  await s.getByText('#MN'+code,{exact:true}).click();
  await button(s,'Xác nhận bàn giao').waitFor();
  await s.locator('.shop-item img[src]').waitFor();
  await capture(s,4,'52-detail');
  await shot(s,join(compare,'52-mobile.png'),mobile);
  await s.setViewportSize(desktop);
  await button(s,'Xác nhận bàn giao').click();
  await button(s,'Xác nhận đã thu COD').waitFor();
  await see(s,'Chưa thu tiền');
  await capture(s,5);
  await button(s,'Xác nhận đã thu COD').click();
  await see(s,'Đã thu COD');
  await s.reload();
  await see(s,'Đã thu COD');
  await s.locator('.shop-item img[src]').waitFor();
  await capture(s,6);
  await fill();
  await b.goto(base+'/gio-hang');
  await checkout();
  await b.getByText('VNPAY',{exact:false}).first().click();
  const id=await place();
  const a=await until(async()=>{const v=await attempt(id);return v?.status==='pending' && v;});
  await b.goto(base+'/don-mua?id='+id+'&vnp_ResponseCode=00&vnp_TransactionStatus=00');
  await see(b,'Đang xác nhận giao dịch');
  await see(b,'VNPAY · Mô phỏng');
  assert.equal((await attempt(id)).status,'pending');
  await capture(b,7);
  await notify(a,'failed');
  await button(b,'Thử lại với MoMo').waitFor();
  await capture(b,8);
  await button(b,'Thử lại với MoMo').click();
  const next=await until(async()=>{const v=await attempt(id);return v?.provider==='momo' && v.status==='pending' && v;});
  await notify(next);
  await see(b,'Đã thanh toán');
  await see(b,'MoMo · Mô phỏng');
  assert.equal(new URL(b.url()).searchParams.get('id'),id);
  await capture(b,9);
  await b.goto(base+'/don-mua');
  await see(b,'Đơn mua của tôi');
  await see(b,'MoMo · Mô phỏng');
  await capture(b,10,'40-orders');
  const paid=await call('/checkouts/'+id,token);
  await call('/seller/orders/'+own(paid).id+'/cancel',shops[0],{});
  await b.goto(base+'/don-mua?id='+id);
  await until(async()=>(await call('/checkouts/'+id,token)).payment.refunds.some(r=>r.status==='succeeded'));
  await b.reload();
  await see(b,'Đã hoàn tiền');
  await capture(b,11);
  assert.deepEqual(errors,[]);
  console.log('PASS Edge, COD, read-only return, signed fixtures, retries, reload, keyboard and responsive widths');
} finally {
  await browser?.close();
  process.emit('SIGTERM');
  await stop();
  await close();
}
