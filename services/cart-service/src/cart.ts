import { ConflictException, Injectable, type OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import Redis from 'ioredis';
import { z } from 'zod';
import { availability, type CartItem, type CartLine, type CartView, maxLines, maxQuantity, variantInfo } from '@muane/contracts';
import { internal, required } from '@muane/nest-common';

const lifetime = 30 * 86400;
// Do all checks before writing. The marker and cart share a Redis Cluster hash slot.
// A replay returns the current cart, never a stale snapshot of an earlier merge.
const mutate = `
local key, generations, marker = KEYS[1], KEYS[2], KEYS[3]
local action, items = ARGV[1], cjson.decode(ARGV[2])
local cap, maxLines, ttl = tonumber(ARGV[3]), tonumber(ARGV[4]), tonumber(ARGV[5])
local limited, replayed = {}, 0
if marker and redis.call('EXISTS', marker) == 1 then
  if redis.call('HGET', marker, 'input') ~= ARGV[2] then return 'conflict' end
  limited = cjson.decode(redis.call('HGET', marker, 'limited'))
  replayed = 1
elseif action == 'delete' then
  redis.call('HDEL', key, ARGV[6])
  redis.call('HDEL', generations, ARGV[6])
else
  local size = redis.call('HLEN', key)
  for _, line in ipairs(items) do
    local old = tonumber(redis.call('HGET', key, line.variantId))
    if not old then
      if action == 'set' then return 'missing' end
      size = size + 1
    end
    local qty = line.qty
    if action ~= 'set' then qty = qty + (old or 0) end
    if qty > cap then table.insert(limited, line.variantId) end
    line.qty = math.min(qty, cap)
  end
  if size > maxLines then return 'full' end
  for _, line in ipairs(items) do
    if redis.call('HEXISTS', key, line.variantId) == 0 then redis.call('HSET', generations, line.variantId, ARGV[7]) end
    redis.call('HSET', key, line.variantId, line.qty)
  end
  if marker then redis.call('HSET', marker, 'input', ARGV[2], 'limited', cjson.encode(limited)) end
end
for _, v in ipairs(redis.call('HKEYS', key)) do redis.call('HSETNX', generations, v, ARGV[7]) end
redis.call('EXPIRE', generations, ttl)
redis.call('EXPIRE', key, ttl)
if marker then redis.call('EXPIRE', marker, ttl) end
return {redis.call('HGETALL', key), limited, replayed, redis.call('HGETALL', generations)}
`;

const consume = `
if redis.call('EXISTS', KEYS[3]) == 1 then return 0 end
for _, l in ipairs(cjson.decode(ARGV[1])) do
  if redis.call('HGET', KEYS[2], l.variantId) == l.generation then
    local now = tonumber(redis.call('HGET', KEYS[1], l.variantId) or '0')
    if now <= l.qty then
      redis.call('HDEL', KEYS[1], l.variantId)
      redis.call('HDEL', KEYS[2], l.variantId)
    else
      redis.call('HSET', KEYS[1], l.variantId, now-l.qty)
      redis.call('HSET', KEYS[2], l.variantId, ARGV[2])
    end
  end
end
redis.call('SET', KEYS[3], '1', 'EX', ARGV[3])
return 1
`;

export function summarize(items: CartItem[]) {
  return items.reduce((sum, item) => item.status === 'ok' && item.product
    ? sum + BigInt(item.product.price) * BigInt(item.qty) : sum, 0n).toString();
}

async function lookup<T extends { variantId: string }>(port: 'CATALOG_PORT' | 'INVENTORY_PORT',
  path: string, schema: z.ZodType<T>, ids: string[], requestId: string) {
  const result = await internal(port, path, requestId, '', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids })
  });
  return new Map(z.array(schema).parse(await result.json()).map(v => [v.variantId, v]));
}

export async function quoteCart(lines: CartLine[], requestId: string): Promise<CartView> {
  const ids = lines.map(i => i.variantId);
  const empty = { limited: [], replayed: false };
  if (!ids.length) return { ...empty, items: [], subtotal: '0' };
  const [products, inventory] = await Promise.all([
    lookup('CATALOG_PORT', '/internal/cart-variants', variantInfo, ids, requestId).catch(() => null),
    lookup('INVENTORY_PORT', '/internal/availability', availability, ids, requestId).catch(() => null)
  ]);
  const items = lines.map((line): CartItem => {
    const product = products?.get(line.variantId) ?? null;
    const available = product ? inventory?.get(line.variantId)?.available ?? null : null;
    const status = !products ? 'unavailable' : !product ? 'hidden' : available === null ? 'unavailable'
      : available === 0 ? 'out' : available < line.qty ? 'short' : 'ok';
    return { ...line, product, available, status };
  });
  return { ...empty, items, subtotal: summarize(items) };
}

@Injectable()
export class Cart implements OnModuleDestroy {
  private readonly redis = new Redis({
    host: '127.0.0.1', port: Number(required('REDIS_PORT')), password: required('REDIS_PASSWORD'),
    enableOfflineQueue: false, commandTimeout: 2500, maxRetriesPerRequest: 1, autoResendUnfulfilledCommands: false
  }).on('error', () => { /* Health check and requests report outages. */ });

  probe() { return this.redis.ping(); }
  onModuleDestroy() { this.redis.disconnect(); }

  async consume(userId: string, checkoutId: string, items: CartLine[]) {
    const key = 'cart:{' + userId + '}';
    await this.redis.eval(consume, 3, key, key + ':generations', key + ':checkout:' + checkoutId,
      JSON.stringify(items), randomUUID(), lifetime);
    return { done: true };
  }

  async run(userId: string, requestId: string, action: 'read' | 'add' | 'set' | 'merge' | 'delete',
    items: CartLine[] = [], id = '') {
    const key = 'cart:{' + userId + '}';
    const keys = [key, key + ':generations'];
    if (action === 'merge') keys.push(key + ':merge:' + id);
    const result = await this.redis.eval(mutate, keys.length, ...keys, action,
      JSON.stringify(items), maxQuantity, maxLines, lifetime, id, randomUUID()).catch(() => {
      throw new ServiceUnavailableException('Giỏ hàng tạm thời gián đoạn.');
    });
    if (result === 'conflict') throw new ConflictException('Mã gộp đã dùng với dữ liệu khác.');
    if (result === 'missing') throw new ConflictException('Sản phẩm đã bị xoá khỏi giỏ.');
    if (result === 'full') throw new ConflictException('Giỏ chỉ chứa tối đa ' + maxLines + ' phân loại.');
    const [fields, limited, replayed, pairs] = result as [string[], string[], number, string[]];
    const generations: Record<string,string> = {};
    for (let i = 0; i < pairs.length; i += 2) generations[pairs[i]] = pairs[i+1];
    const lines: CartLine[] = [];
    for (let i = 0; i < fields.length; i += 2) lines.push({ variantId: fields[i], qty: Number(fields[i + 1]) });
    return { ...await quoteCart(lines, requestId), generations, limited, replayed: Boolean(replayed) };
  }
}
