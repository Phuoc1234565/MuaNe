import { ServiceDatabase } from '@muane/nest-common';

export async function seedShops(owners: string[], names: string[]) {
  const db = new ServiceDatabase('shop');
  try {
    const ids: string[] = [];
    for (const [i, owner] of owners.entries()) {
      await db.pool.query(
        `INSERT INTO shops(owner_id,name,slug,status) VALUES ($1,$2,$3,'approved')
         ON CONFLICT (owner_id) DO NOTHING`, [owner, names[i], 'muane-demo-' + (i + 1)]);
      const { rows: [shop] } = await db.pool.query(
        "SELECT id FROM shops WHERE owner_id=$1 AND status='approved' AND slug=$2", [owner, 'muane-demo-' + (i + 1)]);
      if (!shop) throw new Error('Demo shop unavailable');
      ids.push(shop.id);
    }
    return ids;
  } finally { await db.onModuleDestroy(); }
}
