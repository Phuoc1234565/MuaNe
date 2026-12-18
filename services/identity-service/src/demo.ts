import { compare, hash } from 'bcryptjs';
import { required, ServiceDatabase } from '@muane/nest-common';

export async function seedAccounts(names: string[]) {
  const db = new ServiceDatabase('identity');
  try {
    const ids: string[] = [];
    for (const [i, name] of ['Quản trị thử nghiệm', ...names].entries()) {
      const email = (i ? 'seller' + i : 'admin') + '@demo.muane.test';
      const password = required(i ? 'DEMO_SELLER_PASSWORD' : 'DEMO_ADMIN_PASSWORD');
      const role = i ? 'seller' : 'admin';
      if (password.length < 16 || Buffer.byteLength(password) > 72) throw new Error('Check demo password length');
      await db.pool.query(
        'INSERT INTO users(email,password_hash,full_name,role) VALUES ($1,$2,$3,$4) ON CONFLICT (email) DO NOTHING',
        [email, await hash(password, 12), name, role]);
      const { rows: [user] } = await db.pool.query('SELECT * FROM users WHERE email=$1', [email]);
      if (user.role !== role || !await compare(password, user.password_hash)) {
        throw new Error('Demo account already belongs to another user: ' + email);
      }
      if (i) ids.push(user.id);
    }
    return ids;
  } finally { await db.onModuleDestroy(); }
}
