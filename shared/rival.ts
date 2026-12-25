/**
 * The computer that fans predict against. It plays by the same rules: it makes its pick when the
 * question opens, one over ahead, from the match as it stood then, and never changes it. The pick
 * comes from the balls alone, so every phone works out the same one and nobody has to send it.
 */
import { bucketOf, predictionPoints, replay } from './engine.ts';
import { FRESH, liteOf, runsBy, seeded, type Lite } from './sim.ts';
import { BUCKETS, type Ball, type Bucket, type GameMeta } from './types.ts';

const TRIES = 400;
const share = (list: number[]) => Object.fromEntries(BUCKETS.map((b) => [b, list.filter((r) => bucketOf(r) === b).length / list.length])) as Record<Bucket, number>;
const best = (p: Record<Bucket, number>) => BUCKETS.reduce((a, b) => (p[b] > p[a] ? b : a));

/** What the computer said for this over. Null if the balls it needs are not here. */
export function computerPick(meta: GameMeta, balls: Ball[], innings: 1 | 2, over: number): Bucket | null {
  const from = Math.max(1, over - 1), first = balls.findIndex((b) => b.innings === innings && b.over === from);
  const rnd = seeded(meta.game * 1000 + innings * 100 + over), maxBalls = meta.overs * 6;
  const batting = meta.teams[innings - 1]!, bowling = meta.teams[2 - innings]!;
  let lite: Lite = FRESH, target: number | null = null;
  if (from > 1) {
    if (first < 0) return null;
    const inn = replay(meta, balls.slice(0, first)).current;
    if (inn.no !== innings) return null;
    lite = liteOf(inn);
    target = inn.target;
  }
  // Play up to the start of the over it is asked about, then through it.
  const list: number[] = [];
  for (const mid of runsBy({ batting, bowling, target, lite, maxBalls }, (over - 1) * 6, TRIES, rnd)) {
    if (mid.wickets >= 10 || (target != null && mid.runs >= target)) continue;
    list.push(runsBy({ batting, bowling, target, lite: mid, maxBalls }, over * 6, 1, rnd)[0]!.runs - mid.runs);
  }
  return list.length ? best(share(list)) : '6-10';
}

/** Halfway through an over: how likely each answer still is. */
export function chancesNow(meta: GameMeta, balls: Ball[]): Record<Bucket, number> | null {
  const g = replay(meta, balls), inn = g.current, o = inn.overs.at(-1);
  if (!o || g.result) return null;
  if (o.legal >= 6 || inn.done) return share([o.runs]);
  const ends = runsBy({ batting: inn.batting, bowling: inn.bowling, target: inn.target, lite: liteOf(inn), maxBalls: meta.overs * 6 }, o.over * 6, TRIES, seeded(balls.length * 7 + o.over));
  return share(ends.map((e) => o.runs + e.runs - inn.runs));
}

export interface Duel { over: number; innings: number; you: number; computer: number; pick: Bucket }
/** The overs of this match that both the fan and the computer called. */
export const duel = (mine: { game: number; innings: number; over: number; points: number | null; overRuns?: number | null; void?: boolean }[], meta: GameMeta, pickOf: (innings: 1 | 2, over: number) => Bucket | null): Duel[] =>
  mine.filter((p) => p.game === meta.game && !p.void && p.points != null && p.overRuns != null).flatMap((p) => {
    const pick = pickOf(p.innings as 1 | 2, p.over);
    return pick ? [{ over: p.over, innings: p.innings, you: p.points!, computer: predictionPoints(pick, p.overRuns!), pick }] : [];
  });

/** How many in a row, most recent first, were exactly right. Overs still being bowled, or never bowled, do not break a run. */
export function streak(mine: { points: number | null; void?: boolean }[]) {
  const done = mine.filter((p) => p.points != null && !p.void), miss = done.findIndex((p) => p.points !== 10);
  return miss < 0 ? done.length : miss;
}
