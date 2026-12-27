import { networkInterfaces } from 'node:os';

const env = process.env;
const hasIPv6 = Object.values(networkInterfaces()).some((list) => list?.some((i) => i.family === 'IPv6'));
const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
try { process.loadEnvFile?.('.env'); } catch { /* no .env file is fine */ }

export const config = {
  port: num(env.PORT, 8080),
  host: env.HOST || (hasIPv6 ? '::' : '0.0.0.0'),
  databaseUrl: env.DATABASE_URL || '',
  dataDir: env.DATA_DIR || '.data/pg',
  redisUrl: env.REDIS_URL || '',
  jwtSecret: env.JWT_SECRET || '',
  adminEmail: (env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || '',
  ballMs: Math.min(3000, Math.max(50, num(env.BALL_MS, 2400))),
  retainGames: Math.max(1, num(env.RETAIN_GAMES, 120)),
  vapidSubject: env.VAPID_SUBJECT || 'https://krikbuzz.example',
  llmDailyLimit: num(env.LLM_DAILY_LIMIT, 20000),
  commentaryBatchMs: num(env.LLM_COMMENTARY_BATCH_MS, 5000),
  logLevel: env.LOG_LEVEL || 'warn',
};
export type Config = typeof config;
