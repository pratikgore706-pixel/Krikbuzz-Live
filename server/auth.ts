import { randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { FastifyRequest } from 'fastify';
import { setting, type Db } from './db.ts';
import { HttpError } from './errors.ts';

export interface User { id: string; email: string; name: string; role: 'fan' | 'admin' }

const GUEST_HOST = '@guest.krikbuzz.local';
export const guestEmail = (id: string) => `guest-${id}${GUEST_HOST}`;
export const isGuest = (u: { email: string }) => u.email.endsWith(GUEST_HOST);

const N = 16384;
const scrypt = (pw: string, salt: Buffer, len: number, o: ScryptOptions) =>
  new Promise<Buffer>((ok, no) => scryptCb(pw, salt, len, o, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scrypt(pw.normalize('NFKC'), salt, 32, { N, r: 8, p: 1 });
  return `scrypt$${N}$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function checkPassword(pw: string, stored: string) {
  const [, n, salt, key] = stored.split('$');
  const want = Buffer.from(key!, 'base64');
  const got = await scrypt(pw.normalize('NFKC'), Buffer.from(salt!, 'base64'), want.length, { N: Number(n), r: 8, p: 1 });
  return timingSafeEqual(want, got);
}

export async function makeAuth(db: Db, secretFromEnv: string) {
  const secret = new TextEncoder().encode(secretFromEnv || (await setting(db, 'jwt_secret', () => randomBytes(48).toString('base64'))));
  // Checked when an email is unknown, so a wrong email takes as long as a wrong password.
  const decoy = await hashPassword(randomUUID());
  const token = (u: User) => new SignJWT({ role: u.role }).setProtectedHeader({ alg: 'HS256' }).setSubject(u.id).setIssuedAt().setExpirationTime('30d').sign(secret);

  /** Reads the user from the database each time, so a role change or deletion applies at once. */
  async function fromRequest(req: FastifyRequest): Promise<User | null> {
    const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '');
    if (!m) return null;
    try {
      const { payload } = await jwtVerify(m[1]!, secret, { algorithms: ['HS256'] });
      return (await db.query<User>('SELECT id, email, name, role FROM users WHERE id = $1', [payload.sub]))[0] ?? null;
    } catch { return null; }
  }
  return {
    fromRequest,
    async require(req: FastifyRequest) {
      const u = await fromRequest(req);
      if (!u) throw new HttpError(401, 'login_required', 'Log in to do this.');
      return u;
    },
    async requireAdmin(req: FastifyRequest) {
      const u = await this.require(req);
      if (u.role !== 'admin') throw new HttpError(403, 'admin_only', 'Only an admin can do this.');
      return u;
    },
    async signup(email: string, password: string, name: string) {
      const user: User = { id: randomUUID(), email, name, role: 'fan' };
      const rows = await db.query('INSERT INTO users (id, email, name, password_hash) VALUES ($1,$2,$3,$4) ON CONFLICT (email) DO NOTHING RETURNING id',
        [user.id, email, name, await hashPassword(password)]);
      if (!rows.length) throw new HttpError(409, 'email_taken', 'This email already has an account. Log in instead.');
      return { token: await token(user), user };
    },
    /** A guest who wants to stay: the same account, with its points and messages, now has an email and a password. */
    async keep(user: User, email: string, password: string, name: string) {
      if (!isGuest(user)) throw new HttpError(409, 'not_a_guest', 'This account already has an email.');
      try {
        await db.query('UPDATE users SET email = $2, password_hash = $3 WHERE id = $1', [user.id, email, await hashPassword(password)]);
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new HttpError(409, 'email_taken', 'This email already has an account. Use another one.');
        throw e;
      }
      return this.rename({ ...user, email }, name);
    },
    async rename(user: User, name: string) {
      await db.query('UPDATE users SET name = $2 WHERE id = $1', [user.id, name]);
      // Old messages carry the name they were sent under, so they follow the change too.
      await db.query('UPDATE chat SET name = $2 WHERE user_id = $1', [user.id, name]);
      return { ...user, name };
    },
    async login(email: string, password: string) {
      const row = (await db.query<User & { password_hash: string }>('SELECT * FROM users WHERE email = $1', [email]))[0];
      const ok = await checkPassword(password, row?.password_hash ?? decoy);
      if (!row || !ok) throw new HttpError(401, 'bad_credentials', 'That email and password do not match.');
      const user: User = { id: row.id, email: row.email, name: row.name, role: row.role };
      return { token: await token(user), user };
    },
    async ensureAdmin(email: string, password: string) {
      await db.query(
        `INSERT INTO users (id, email, name, password_hash, role) VALUES ($1,$2,'Match admin',$3,'admin')
         ON CONFLICT (email) DO UPDATE SET role = 'admin', password_hash = EXCLUDED.password_hash`,
        [randomUUID(), email, await hashPassword(password)]);
    },
  };
}
export type Auth = Awaited<ReturnType<typeof makeAuth>>;
