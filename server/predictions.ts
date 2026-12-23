import { randomUUID } from 'node:crypto';
import { bucketOf, predictionPoints } from '../shared/engine.ts';
import { BUCKETS, type Ball, type Bucket } from '../shared/types.ts';
import type { Db, Q } from './db.ts';
import { HttpError } from './errors.ts';
import type { User } from './auth.ts';

export interface OverRef { game: number; innings: number; over: number }

/** Has this over begun? `now` is the over of the latest ball. */
export function isLocked(now: OverRef, want: OverRef) {
  if (want.game !== now.game) return want.game < now.game;
  if (want.innings !== now.innings) return want.innings < now.innings;
  return want.over <= now.over;
}

export async function predict(db: Db, user: User, matchId: string, want: { game?: number; innings: number; over: number; bucket: Bucket }) {
  return db.tx(async (q) => {
    // This row lock is what makes "locked when the over starts" exact: a ball updates the same
    // row, so a prediction is either fully before that ball or fully after it.
    const m = (await q.query('SELECT game, innings, over_no, status FROM matches WHERE id = $1 FOR UPDATE', [matchId]))[0];
    if (!m) throw new HttpError(404, 'no_match', 'There is no match with that id.');
    if (m.status !== 'live') throw new HttpError(409, 'not_live', 'Predictions open when the match is live.');
    const game = want.game ?? m.game;
    const now = { game: m.game, innings: m.innings, over: m.over_no };
    const ref = { game, innings: want.innings, over: want.over };
    if (isLocked(now, ref)) throw new HttpError(409, 'locked', `Over ${want.over} has already started, so it is locked.`);
    if (game > m.game && !(game === m.game + 1 && m.innings === 2 && want.innings === 1 && want.over === 1))
      throw new HttpError(409, 'too_early', 'That match has not come up yet.');
    const id = randomUUID();
    const rows = await q.query(
      `INSERT INTO predictions (id, user_id, match_id, game, innings, over_no, bucket) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (user_id, match_id, game, innings, over_no) DO NOTHING RETURNING id`,
      [id, user.id, matchId, game, want.innings, want.over, want.bucket]);
    if (!rows.length) throw new HttpError(409, 'already_predicted', `You have already predicted over ${want.over}.`);
    return { id, matchId, game, innings: want.innings, over: want.over, bucket: want.bucket, points: null };
  });
}

/** Runs in the same transaction as the last ball of the over, so scores can never be missed or doubled. */
export async function scoreOver(q: Q, last: Ball, overRuns: number) {
  const pts = Object.fromEntries(BUCKETS.map((b) => [b, predictionPoints(b, overRuns)]));
  return q.query(
    `UPDATE predictions SET over_runs = $5, points = CASE bucket WHEN '0-5' THEN $6::int WHEN '6-10' THEN $7::int ELSE $8::int END
     WHERE match_id = $1 AND game = $2 AND innings = $3 AND over_no = $4 AND points IS NULL RETURNING id`,
    [last.matchId, last.game, last.innings, last.over, overRuns, pts['0-5'], pts['6-10'], pts['11+']]);
}
/** The innings is over, so any guess still waiting is for an over that will never come. It costs the fan nothing. */
export const closeUnbowled = (q: Q, last: Pick<Ball, 'matchId' | 'game' | 'innings'>, all: boolean) => q.query(
  `UPDATE predictions SET void = true WHERE match_id = $1 AND points IS NULL AND (game < $2 OR (game = $2 AND (innings = $3 OR $4)))`, [last.matchId, last.game, last.innings, all]);
export { bucketOf };

export interface LeaderRow { rank: number; userId: string; name: string; points: number; predictions: number; correct: number }

export async function leaderboard(db: Q, matchId: string, opts: { game?: number; limit?: number } = {}): Promise<LeaderRow[]> {
  const params: unknown[] = [matchId, opts.limit ?? 50];
  if (opts.game != null) params.push(opts.game);
  return db.query<LeaderRow>(
    `SELECT RANK() OVER (ORDER BY SUM(COALESCE(p.points,0)) DESC)::int AS rank, u.id AS "userId", u.name,
            SUM(COALESCE(p.points,0))::int AS points, COUNT(*) FILTER (WHERE NOT p.void)::int AS predictions, COUNT(*) FILTER (WHERE p.points = 10)::int AS correct
     FROM predictions p JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1 ${opts.game != null ? 'AND p.game = $3' : ''}
     GROUP BY u.id, u.name HAVING COUNT(*) FILTER (WHERE NOT p.void) > 0 ORDER BY points DESC, correct DESC, MIN(p.created_at) LIMIT $2`, params);
}

export const myPredictions = (db: Db, userId: string, matchId: string) => db.query(
  `SELECT id, game, innings, over_no AS over, bucket, points, over_runs AS "overRuns", void FROM predictions
   WHERE user_id = $1 AND match_id = $2 ORDER BY game DESC, innings DESC, over_no DESC LIMIT 40`, [userId, matchId]);

/** Everything the profile page shows, across every match. */
export async function myRecord(db: Db, userId: string) {
  const t = (await db.query(`SELECT COUNT(*) FILTER (WHERE NOT void)::int AS predictions, COALESCE(SUM(points),0)::int AS points, COUNT(*) FILTER (WHERE points = 10)::int AS correct
    FROM predictions WHERE user_id = $1`, [userId]))[0]!;
  const recent = await db.query(`SELECT id, match_id AS "matchId", game, innings, over_no AS over, bucket, points, over_runs AS "overRuns", void FROM predictions
    WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`, [userId]);
  return { ...t, recent };
}

export async function poll(db: Db, matchId: string, ref: OverRef): Promise<Record<Bucket, number>> {
  const rows = await db.query<{ bucket: Bucket; n: number }>(
    'SELECT bucket, COUNT(*)::int AS n FROM predictions WHERE match_id=$1 AND game=$2 AND innings=$3 AND over_no=$4 GROUP BY bucket',
    [matchId, ref.game, ref.innings, ref.over]);
  const out: Record<Bucket, number> = { '0-5': 0, '6-10': 0, '11+': 0 };
  for (const r of rows) out[r.bucket] = r.n;
  return out;
}
