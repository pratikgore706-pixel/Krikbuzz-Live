/** One tiny interface over two databases: real Postgres in production, embedded Postgres (PGlite) on a laptop. */
import { mkdirSync } from 'node:fs';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

export interface Q { query<T = any>(sql: string, params?: unknown[]): Promise<T[]> }
export interface Db extends Q {
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  kind: 'postgres' | 'embedded';
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE IF NOT EXISTS leases (name text PRIMARY KEY, owner text NOT NULL, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL, password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS matches (
  id text PRIMARY KEY, title text NOT NULL, status text NOT NULL, loops boolean NOT NULL DEFAULT false,
  last_seq integer NOT NULL DEFAULT 0, game integer NOT NULL DEFAULT 0, innings integer NOT NULL DEFAULT 1, over_no integer NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS games (
  match_id text NOT NULL REFERENCES matches(id), game integer NOT NULL, meta jsonb NOT NULL, result jsonb, PRIMARY KEY (match_id, game));
CREATE TABLE IF NOT EXISTS balls (
  match_id text NOT NULL REFERENCES matches(id), seq integer NOT NULL, game integer NOT NULL, innings integer NOT NULL, over_no integer NOT NULL,
  data jsonb NOT NULL, commentary jsonb, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (match_id, seq));
CREATE INDEX IF NOT EXISTS balls_game ON balls (match_id, game, seq);
CREATE TABLE IF NOT EXISTS predictions (
  id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id), match_id text NOT NULL REFERENCES matches(id),
  game integer NOT NULL, innings integer NOT NULL, over_no integer NOT NULL,
  bucket text NOT NULL CHECK (bucket IN ('0-5','6-10','11+')), points integer, over_runs integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, match_id, game, innings, over_no));
-- Set when the innings ended before this over was bowled.
ALTER TABLE predictions ADD COLUMN IF NOT EXISTS void boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS predictions_over ON predictions (match_id, game, innings, over_no);
CREATE TABLE IF NOT EXISTS chat (
  id serial PRIMARY KEY, match_id text NOT NULL REFERENCES matches(id), user_id text NOT NULL REFERENCES users(id),
  name text NOT NULL, text text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS chat_match ON chat (match_id, id DESC);
CREATE TABLE IF NOT EXISTS summaries (
  match_id text NOT NULL, game integer NOT NULL, innings integer NOT NULL, data jsonb NOT NULL, PRIMARY KEY (match_id, game, innings));
CREATE TABLE IF NOT EXISTS push_subs (endpoint text PRIMARY KEY, match_id text NOT NULL, sub jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
`;

const SCHEMA_LOCK = 72170;

/**
 * How to encrypt the link to the database. Supabase signs its certificate itself, so Node refuses it
 * unless we hold Supabase's own certificate: put that text in DATABASE_CA for a full identity check.
 * Without it the link is still encrypted. Any other host follows what its address says (?sslmode=...).
 */
export function dbSsl(url: string, ca = ''): pg.PoolConfig['ssl'] {
  if (ca) return { ca: ca.replaceAll('\\n', '\n') };
  return /\.supabase\.(co|com)$/.test(new URL(url).hostname) ? { rejectUnauthorized: false } : undefined;
}

/** On a host, the app and the database often start together and the app wins. Wait for it instead of crashing. */
async function untilReady(pool: pg.Pool, tries = 20) {
  for (let i = 1; ; i++) {
    try { return void (await pool.query('SELECT 1')); } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (i === tries || !/^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|57P03)$/.test(code)) throw e;
      if (i === 1) console.log(`  Waiting for the database (${code})`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

export async function openDb(url: string, dataDir: string): Promise<Db> {
  if (url) {
    const pool = new pg.Pool({ connectionString: url, ssl: dbSsl(url, process.env.DATABASE_CA), max: Number(process.env.PG_POOL || 10) });
    pool.on('error', () => { /* a dropped idle connection is replaced on next use */ });
    const db: Db = {
      kind: 'postgres',
      query: async (sql, params) => (await pool.query(sql, params as any[])).rows,
      async tx(fn) {
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          const out = await fn({ query: async (s, p) => (await c.query(s, p as any[])).rows as any });
          await c.query('COMMIT');
          return out;
        } catch (e) {
          await c.query('ROLLBACK').catch(() => {});
          throw e;
        } finally { c.release(); }
      },
      close: () => pool.end(),
    };
    await untilReady(pool);
    // Two servers may boot together, so take turns creating the tables.
    await db.tx(async (q) => {
      await q.query('SELECT pg_advisory_xact_lock($1)', [SCHEMA_LOCK]);
      await q.query(SCHEMA);
    });
    return db;
  }
  if (dataDir !== 'memory') mkdirSync(dataDir, { recursive: true });
  const lite = await PGlite.create(dataDir === 'memory' ? undefined : dataDir);
  await lite.exec(SCHEMA);
  return {
    kind: 'embedded',
    query: async (sql, params) => (await lite.query(sql, params as any[])).rows as any,
    tx: (fn) => lite.transaction((t) => fn({ query: async (s, p) => (await t.query(s, p as any[])).rows as any })) as any,
    close: () => lite.close(),
  };
}

export async function setting(db: Db, key: string, make: () => string): Promise<string> {
  await db.query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [key, make()]);
  return (await db.query<{ value: string }>('SELECT value FROM settings WHERE key = $1', [key]))[0]!.value;
}
