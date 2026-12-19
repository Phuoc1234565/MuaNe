import { ConflictException, Injectable, type OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import Redis from 'ioredis';
import { z } from 'zod';
import { availability, type CartItem, type CartLine, type CartView, maxLines, maxQuantity, variantInfo } from '@muane/contracts';
import { internal, required } from '@muane/nest-common';

const lifetime = 30 * 86400;
// Do all checks before writing. The marker and cart share a Redis Cluster hash slot.
// A replay returns the current cart, never a stale snapshot of an earlier merge.
const mutate = `
local key, marker = KEYS[1], KEYS[2]
local action, items = ARGV[1], cjson.decode(ARGV[2])
local cap, maxLines, ttl = tonumber(ARGV[3]), tonumber(ARGV[4]), tonumber(ARGV[5])
local limited, replayed = {}, 0
if marker and redis.call('EXISTS', marker) == 1 then
  if redis.call('HGET', marker, 'input') ~= ARGV[2] then return 'conflict' end
  limited = cjson.decode(redis.call('HGET', marker, 'limited'))
  replayed = 1
elseif action == 'delete' then
  redis.call('HDEL', key, ARGV[6])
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
  for _, line in ipairs(items) do redis.call('HSET', key, line.variantId, line.qty) end
  if marker then redis.call('HSET', marker, 'input', ARGV[2], 'limited', cjson.encode(limited)) end
end
redis.call('EXPIRE', key, ttl)
if marker then redis.call('EXPIRE', marker, ttl) end
return {redis.call('HGETALL', key), limited, replayed}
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

  async run(userId: string, requestId: string, action: 'read' | 'add' | 'set' | 'merge' | 'delete',
    items: CartLine[] = [], id = '') {
    const key = 'cart:{' + userId + '}';
    const keys = action === 'merge' ? [key, key + ':merge:' + id] : [key];
    const result = await this.redis.eval(mutate, keys.length, ...keys, action,
      JSON.stringify(items), maxQuantity, maxLines, lifetime, id).catch(() => {
      throw new ServiceUnavailableException('Giỏ hàng tạm thời gián đoạn.');
    });
    if (result === 'conflict') throw new ConflictException('Mã gộp đã dùng với dữ liệu khác.');
    if (result === 'missing') throw new ConflictException('Sản phẩm đã bị xoá khỏi giỏ.');
    if (result === 'full') throw new ConflictException('Giỏ chỉ chứa tối đa ' + maxLines + ' phân loại.');
    const [fields, limited, replayed] = result as [string[], string[], number];
    const lines: CartLine[] = [];
    for (let i = 0; i < fields.length; i += 2) lines.push({ variantId: fields[i], qty: Number(fields[i + 1]) });
    return { ...await quoteCart(lines, requestId), limited, replayed: Boolean(replayed) };
  }
}
