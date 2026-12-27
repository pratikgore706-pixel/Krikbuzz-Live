import { networkInterfaces } from 'node:os';

const env = process.env;
const hasIPv6 = Object.values(networkInterfaces()).some((list) => list?.some((i) => i.family === 'IPv6'));
const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
try { process.loadEnvFile?.('.env'); } catch { /* no .env file is fine */ }

export const config = {
  port: num(env.PORT, 8080),
  /** Windows tries IPv6 first for "localhost" and can lose 2 seconds if only IPv4 answers. "::" serves both. */
  host: env.HOST || (hasIPv6 ? '::' : '0.0.0.0'),
  databaseUrl: env.DATABASE_URL || '',
  /** Folder for the built-in database when DATABASE_URL is not set. "memory" keeps nothing. */
  dataDir: env.DATA_DIR || '.data/pg',
  redisUrl: env.REDIS_URL || '',
  jwtSecret: env.JWT_SECRET || '',
  adminEmail: (env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || '',
  /** The brief asks for a ball at least every 3 seconds. 2.4 leaves room for a slow moment: on a small shared server one ball in a few hundred takes half a second longer. */
  ballMs: Math.min(3000, Math.max(50, num(env.BALL_MS, 2400))),
  retainGames: Math.max(1, num(env.RETAIN_GAMES, 120)),
  vapidSubject: env.VAPID_SUBJECT || 'https://krikbuzz.example',
  llmDailyLimit: num(env.LLM_DAILY_LIMIT, 20000),
  /** Two balls or so to a call. Free plans count calls, and the fan already has an instant line. */
  commentaryBatchMs: num(env.LLM_COMMENTARY_BATCH_MS, 5000),
  logLevel: env.LOG_LEVEL || 'warn',
};
export type Config = typeof config;
