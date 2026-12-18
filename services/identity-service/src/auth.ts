import { createHash, createPrivateKey, randomBytes, randomUUID } from 'node:crypto';
import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { compare, hash } from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { PoolClient } from 'pg';
import {
  type Login, type Register, type Principal, audience, issuer, refreshLifetimeSeconds
} from '@muane/contracts';
import { required } from '@muane/nest-common';
import { Database } from './database';

export function digest(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  private readonly key = createPrivateKey({
    key: Buffer.from(required('JWT_PRIVATE_KEY'), 'base64'), type: 'pkcs8', format: 'der'
  });
  private readonly dummyHash = hash(randomBytes(32).toString('hex'), 12);

  constructor(private readonly db: Database) {}

  async grantSeller(ownerId: string) {
    const result = await this.db.pool.query(
      "UPDATE users SET role='seller' WHERE id=$1 AND is_active AND role='buyer' RETURNING id", [ownerId]);
    if (!result.rowCount && !(await this.db.pool.query(
      "SELECT 1 FROM users WHERE id=$1 AND is_active AND role='seller'", [ownerId])).rowCount) {
      throw new ConflictException('Không thể cấp quyền người bán.');
    }
    return { ownerId, role: 'seller' };
  }

  async register(input: Register) {
    const passwordHash = await hash(input.password, 12);
    const result = await this.db.pool.query(
      `INSERT INTO users(email, password_hash, full_name) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, email, full_name AS "fullName", role`,
      [input.email, passwordHash, input.fullName]
    );
    if (!result.rowCount) throw new ConflictException();
    return result.rows[0];
  }

  async login(input: Login) {
    const result = await this.db.pool.query<Principal & { password_hash: string; is_active: boolean }>(
      'SELECT id AS sub, role, password_hash, is_active FROM users WHERE email = $1', [input.email]
    );
    const user = result.rows[0];
    const valid = await compare(input.password, user?.password_hash ?? await this.dummyHash);
    if (!valid || !user?.is_active) throw new UnauthorizedException();
    return this.db.transaction(client => this.issue(client, user));
  }

  async rotate(token: string) {
    return this.db.transaction(async client => {
      // A concurrent UPDATE rechecks revoked_at after waiting for the row lock.
      const result = await client.query<Principal>(
        `UPDATE refresh_tokens AS t SET revoked_at = now()
         FROM users AS u WHERE t.user_id = u.id AND u.is_active
         AND t.token_hash = $1 AND t.revoked_at IS NULL AND t.expires_at > now()
         RETURNING u.id AS sub, u.role`, [digest(token)]
      );
      if (!result.rowCount) throw new UnauthorizedException();
      return this.issue(client, result.rows[0]);
    });
  }

  async logout(token: string) {
    await this.db.pool.query(
      'UPDATE refresh_tokens SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [digest(token)]);
    return { ok: true };
  }

  private async issue(client: PoolClient, { sub, role }: Principal) {
    const accessToken = jwt.sign({ sub, role }, this.key, {
      algorithm: 'RS256', expiresIn: '10m', issuer, audience, jwtid: randomUUID()
    });
    const refreshToken = randomBytes(32).toString('base64url');
    await client.query(
      `INSERT INTO refresh_tokens(user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + $3 * interval '1 second')`,
      [sub, digest(refreshToken), refreshLifetimeSeconds]
    );
    return { accessToken, refreshToken };
  }
}
