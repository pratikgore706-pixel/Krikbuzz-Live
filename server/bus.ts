/** Carries events between servers. */
import { Redis } from 'ioredis';

export interface BusEvent { matchId: string; msg: { type: string; [k: string]: any } }
type Handler = (e: BusEvent) => void;
export interface Bus {
  publish(e: BusEvent): void;
  subscribe(h: Handler): void;
  redis: Redis | null;
  close(): Promise<void>;
}

export async function openBus(url: string, cluster: string, onError: (e: Error) => void): Promise<Bus> {
  const handlers: Handler[] = [];
  const emit = (e: BusEvent) => handlers.forEach((h) => h(e));
  if (!url) return { publish: emit, subscribe: (h) => void handlers.push(h), redis: null, close: async () => {} };

  const CHANNEL = `krikbuzz:${cluster}`;
  const pub = new Redis(url, { maxRetriesPerRequest: 2 });
  const sub = new Redis(url, { maxRetriesPerRequest: null });
  pub.on('error', onError);
  sub.on('error', onError);
  sub.on('message', (_c: string, raw: string) => {
    try { emit(JSON.parse(raw)); } catch (e) { onError(e as Error); }
  });
  await sub.subscribe(CHANNEL);
  return {
    publish: (e) => void pub.publish(CHANNEL, JSON.stringify(e)).catch(onError),
    subscribe: (h) => void handlers.push(h),
    redis: pub,
    close: async () => { pub.disconnect(); sub.disconnect(); },
  };
}
