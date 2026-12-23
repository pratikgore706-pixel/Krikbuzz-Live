const env = process.env;
const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
try { process.loadEnvFile?.('.env'); } catch { /* no .env file is fine */ }

export const config = {
  port: num(env.PORT, 8080),
  host: env.HOST || '0.0.0.0',
  databaseUrl: env.DATABASE_URL || '',
  /** Folder for the built-in database when DATABASE_URL is not set. "memory" keeps nothing. */
  dataDir: env.DATA_DIR || '.data/pg',
  redisUrl: env.REDIS_URL || '',
  jwtSecret: env.JWT_SECRET || '',
  adminEmail: (env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || '',
  /** The brief asks for a ball at least every 3 seconds. 2.6 leaves room for a slow database write. */
  ballMs: Math.min(3000, Math.max(50, num(env.BALL_MS, 2600))),
  retainGames: Math.max(1, num(env.RETAIN_GAMES, 12)),
  vapidSubject: env.VAPID_SUBJECT || 'https://krikbuzz.example',
  llmDailyLimit: num(env.LLM_DAILY_LIMIT, 20000),
  commentaryBatchMs: num(env.LLM_COMMENTARY_BATCH_MS, 0),
  logLevel: env.LOG_LEVEL || 'warn',
};
export type Config = typeof config;
