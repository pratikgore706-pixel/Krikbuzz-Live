import * as webpush from 'web-push';
import { TEAMS } from '../shared/teams.ts';
import type { Ball } from '../shared/types.ts';
import { setting, type Db } from './db.ts';

/** The demo loses a wicket about every 50 seconds. No phone should buzz that often, so each one has its own quiet time. */
const QUIET_MS = 90_000;

export async function makePush(db: Db, subject: string, log: (m: string) => void, push: typeof webpush.sendNotification = webpush.sendNotification) {
  const keys = JSON.parse(await setting(db, 'vapid', () => JSON.stringify(webpush.generateVAPIDKeys()))) as { publicKey: string; privateKey: string };
  const buzzed = new Map<string, number>();
  const remove = (endpoint: string) => { buzzed.delete(endpoint); return db.query('DELETE FROM push_subs WHERE endpoint = $1', [endpoint]); };
  async function send(sub: { endpoint: string }, what: { title: string; body: string; url: string; tag: string }) {
    try {
      await push(sub as webpush.PushSubscription, JSON.stringify(what), { TTL: 60, urgency: 'high', vapidDetails: { subject, ...keys } });
    } catch (e: any) {
      if (e.statusCode === 404 || e.statusCode === 410) await remove(sub.endpoint);
      else log(`push failed: ${e.statusCode ?? e.message}`);
    }
  }
  return {
    publicKey: keys.publicKey,
    /** Says hello at once, so the fan knows alerts work, and lets the very next wicket through. */
    async save(matchId: string, sub: { endpoint: string }) {
      await db.query('INSERT INTO push_subs (endpoint, match_id, sub) VALUES ($1,$2,$3) ON CONFLICT (endpoint) DO UPDATE SET match_id = EXCLUDED.match_id, sub = EXCLUDED.sub', [sub.endpoint, matchId, JSON.stringify(sub)]);
      buzzed.delete(sub.endpoint);
      void send(sub, { title: 'Wicket alerts are on', body: 'You will hear from us when the next wicket falls.', url: `/m/${matchId}`, tag: `wicket-${matchId}` });
    },
    remove,
    async wicket(b: Ball, batterRuns: number) {
      if (!b.wicket) return;
      const now = Date.now(), all = await db.query<{ endpoint: string; sub: any }>('SELECT endpoint, sub FROM push_subs WHERE match_id = $1 LIMIT 5000', [b.matchId]);
      const subs = all.filter((s) => (buzzed.get(s.endpoint) ?? 0) <= now - QUIET_MS);
      subs.forEach((s) => buzzed.set(s.endpoint, now));
      const what = {
        title: `Wicket! ${b.wicket.player} ${b.wicket.kind}, ${batterRuns}`,
        body: `${TEAMS[b.battingTeam].name} are ${b.score.runs}/${b.score.wickets} after ${b.score.overs} overs.`, url: `/m/${b.matchId}`, tag: `wicket-${b.matchId}`,
      };
      for (let i = 0; i < subs.length; i += 50) await Promise.all(subs.slice(i, i + 50).map((s) => send(s.sub, what)));
    },
  };
}
