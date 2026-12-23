/** Sliding-window rate limit. Shared through Redis when there is one, so two servers count together. */
import type { Redis } from 'ioredis';

const LUA = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, ARGV[1] - ARGV[2])
local n = redis.call('ZCARD', KEYS[1])
if n >= tonumber(ARGV[3]) then
  local first = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return tonumber(first[2]) + ARGV[2] - ARGV[1]
end
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[4])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
return 0`;

export function makeLimiter(redis: Redis | null, cluster = "") {
  const hits = new Map<string, number[]>();
  if (!redis) {
    setInterval(() => {
      const old = Date.now() - 3_600_000;
      for (const [k, v] of hits) if ((v.at(-1) ?? 0) < old) hits.delete(k);
    }, 600_000).unref();
  }
  const local = (key: string, max: number, windowMs: number) => {
    const now = Date.now();
    const list = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
    hits.set(key, list);
    if (list.length >= max) return list[0]! + windowMs - now;
    list.push(now);
    return 0;
  };
  /** Returns 0 when allowed, otherwise how many milliseconds to wait. */
  return async function take(key: string, max: number, windowMs: number): Promise<number> {
    if (!redis) return local(key, max, windowMs);
    try {
      const now = Date.now();
      return Number(await redis.eval(LUA, 1, `krikbuzz:${cluster}:rl:${key}`, now, windowMs, max, `${now}-${Math.random()}`));
    } catch { return local(key, max, windowMs); }
  };
}
export type Limiter = ReturnType<typeof makeLimiter>;
