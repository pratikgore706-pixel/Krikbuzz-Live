import * as webpush from 'web-push';
import { TEAMS } from '../shared/teams.ts';
import type { Ball } from '../shared/types.ts';
import { setting, type Db } from './db.ts';

/** The demo loses a wicket about every 50 seconds. A phone should not buzz that often. */
const QUIET_MS = 90_000;

export async function makePush(db: Db, subject: string, log: (m: string) => void) {
  const keys = JSON.parse(await setting(db, 'vapid', () => JSON.stringify(webpush.generateVAPIDKeys()))) as { publicKey: string; privateKey: string };
  const last = new Map<string, number>();
  return {
    publicKey: keys.publicKey,
    save: (matchId: string, sub: { endpoint: string }) => db.query(
      'INSERT INTO push_subs (endpoint, match_id, sub) VALUES ($1,$2,$3) ON CONFLICT (endpoint) DO UPDATE SET match_id = EXCLUDED.match_id, sub = EXCLUDED.sub', [sub.endpoint, matchId, JSON.stringify(sub)]),
    remove: (endpoint: string) => db.query('DELETE FROM push_subs WHERE endpoint = $1', [endpoint]),
    async wicket(b: Ball, batterRuns: number) {
      if (!b.wicket || (last.get(b.matchId) ?? 0) > Date.now() - QUIET_MS) return;
      last.set(b.matchId, Date.now());
      const subs = await db.query<{ endpoint: string; sub: any }>('SELECT endpoint, sub FROM push_subs WHERE match_id = $1 LIMIT 5000', [b.matchId]);
      const payload = JSON.stringify({
        title: `Wicket! ${b.wicket.player} ${b.wicket.kind}, ${batterRuns}`,
        body: `${TEAMS[b.battingTeam].name} are ${b.score.runs}/${b.score.wickets} after ${b.score.overs} overs.`, url: `/m/${b.matchId}`, tag: `wicket-${b.matchId}`,
      });
      for (let i = 0; i < subs.length; i += 50) {
        await Promise.all(subs.slice(i, i + 50).map(async (s) => {
          try {
            await webpush.sendNotification(s.sub, payload, { TTL: 60, urgency: 'high', vapidDetails: { subject, ...keys } });
          } catch (e: any) {
            if (e.statusCode === 404 || e.statusCode === 410) await this.remove(s.endpoint);
            else log(`push failed: ${e.statusCode ?? e.message}`);
          }
        }));
      }
    },
  };
}
