import test from 'node:test';
import assert from 'node:assert/strict';
import { price, sha } from './model';

test('VND remains exact above the safe integer range and unpublished items cannot be ordered', () => {
  const p = { name:'Mẫu', variant:'A', sku:'MAU-A', image:null, productId:'a', variantId:'v',
    price:'9007199254740993', shop:{id:'s',name:'Shop'} };
  const line = { product:p,variantId:'v',qty:2,status:'ok' as const,available:3 };
  assert.equal(price([line],['v']).total,'18014398509501986');
  assert.throws(() => price([{...line,status:'hidden'}],['v']));
  assert.throws(() => price([],['v']));
});

test('the buyer confirms the selected SKU and pays one shipping fee per shop', () => {
  const line = (id:string,shop:string) => ({
    variantId:id,qty:2,status:'ok' as const,available:3,
    product:{name:'Mẫu',variant:id,sku:'SKU-'+id,image:null,productId:'a',variantId:id,
      price:'1000',shop:{id:shop,name:shop}}
  });
  const items = [line('A','Mộc'),line('B','Mộc'),line('C','Mây'),line('D','Khác')];
  const selected = ['A','B','C'];
  const quote = price(items,selected);
  assert.deepEqual(quote.orders.map(o => o.total),['24000','22000']);
  assert.equal(quote.total,'46000');
  items[0].product.sku = 'NEW-A';
  assert.equal(quote.orders[0].items[0].sku,'SKU-A');
  assert.notEqual(sha(price(items,selected)),sha(quote));
  items[0].product.sku = '';
  assert.throws(() => price(items,selected),/SKU/);
});
