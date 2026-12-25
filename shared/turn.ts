/**
 * A fan's turn with the bat. They face the same balls that were really bowled in the last full over:
 * the same speed, the same length, the same line. Only the swing is theirs.
 */
import type { GameState } from './engine.ts';
import type { Ball, Shot } from './types.ts';

/** Seconds either side of the right moment that count as perfect. */
export const PERFECT = 0.05;
export type Side = 'left' | 'straight' | 'right';
export interface Turn { over: number; bowler: string; batting: Ball['battingTeam']; balls: Ball[]; /** What was really scored off them. */ real: { runs: number; out: boolean } }

/** The last over that is finished, six fair balls of it. */
export function lastOver(g: GameState, balls: Ball[]): Turn | null {
  for (const inn of [...g.innings].reverse()) {
    const o = inn.overs.findLast((x) => x.legal >= 6);
    if (!o) continue;
    const list = balls.filter((b) => b.legal && o.seqs.includes(b.seq));
    if (list.length === 6) return { over: o.over, bowler: o.bowler, batting: inn.batting, balls: list, real: { runs: list.reduce((n, b) => n + b.runsBat, 0), out: list.some((b) => b.wicket) } };
  }
  return null;
}

const LENGTH: Record<string, number> = { short: 0.05, 'back of a length': 0.3, 'good length': 0.55, flighted: 0.7, full: 0.8, yorker: 1 };
/** The real ball, slowed a little, because a fan has a thumb and not a bat. */
export function feedOf(b: Ball) {
  const spin = b.speed < 100, straight = b.wicket?.kind === 'bowled' || b.wicket?.kind === 'lbw';
  return { seconds: spin ? 1.35 - (b.speed - 78) * 0.006 : 1.02 - (b.speed - 118) * 0.008, pitch: LENGTH[b.length] ?? 0.5, line: straight ? 0 : ((b.seq * 37) % 10) / 12 };
}

const ANGLE: Record<Side, number> = { left: -62, straight: 6, right: 62 };
/** Turns a swing into a ball. `off` is how early or late it was, in seconds. */
export function strike(b: Ball, off: number | null, side: Side): Ball {
  const miss = off == null ? Infinity : Math.abs(off), line = feedOf(b).line, base: Ball = { ...b, extras: 0, extraType: null, wicket: null, boundary: null, runsBat: 0, runs: 0, shot: null };
  const hit = (runs: number, distance: number, aerial = false): Ball => {
    // Early goes further round one way and late the other, as it does with a real bat.
    const shot: Shot = { name: runs === 6 ? 'big hit' : 'shot', angle: ANGLE[side] + Math.max(-34, Math.min(34, (off ?? 0) * 190)) + ((b.seq * 13) % 17) - 8, distance, aerial };
    return { ...base, runsBat: runs, runs, boundary: runs >= 4 ? (runs as 4 | 6) : null, shot };
  };
  if (miss <= PERFECT) return hit(6, 88 + ((b.seq * 7) % 14), true);
  if (miss <= 0.1) return hit(4, 70);
  if (miss <= 0.145) return hit(2, 46);
  if (miss <= 0.19) return hit(1, 26);
  // Nothing on it. If it was straight, that is the stumps.
  return line < 0.34 ? { ...base, wicket: { kind: 'bowled', player: b.striker, fielder: null } } : base;
}
export const wordFor = (off: number | null) => (off == null ? 'No swing' : Math.abs(off) <= PERFECT ? 'Perfect timing' : off < 0 ? 'A bit early' : 'A bit late');
