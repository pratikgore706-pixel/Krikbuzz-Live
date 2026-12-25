import { describe, expect, it } from 'vitest';
import { applyDelivery, newGame } from '../shared/engine.ts';
import { nextDelivery, seeded } from '../shared/sim.ts';
import { feedOf, lastOver, strike } from '../shared/turn.ts';
import type { Ball, GameMeta } from '../shared/types.ts';

const meta: GameMeta = { game: 1, teams: ['KOL', 'JAI'], toss: { winner: 'KOL', elected: 'bat' }, venue: 'x', overs: 20 };
const g = newGame(meta), rnd = seeded(11), balls: Ball[] = [];
const more = (n: number) => { for (let i = 0; i < n; i++) { const inn = g.current, x = nextDelivery(g, rnd), seq = balls.length + 1, legal = x.extraType !== 'wide' && x.extraType !== 'noball', ends = applyDelivery(g, x, seq); balls.push({ ...x, seq, legal, game: 1, innings: inn.no, over: inn.overs.at(-1)!.over, striker: inn.striker, battingTeam: inn.batting, ends } as unknown as Ball); } };

describe('a turn with the bat', () => {
  it('waits for a finished over, then offers its six fair balls and what was really scored', () => {
    more(3);
    expect(lastOver(g, balls)).toBeNull();
    more(20);
    const t = lastOver(g, balls)!, o = g.current.overs.findLast((x) => x.legal >= 6)!;
    expect(t).toMatchObject({ over: o.over, bowler: o.bowler });
    expect(t.balls).toHaveLength(6);
    expect(t.real.runs).toBe(t.balls.reduce((n, b) => n + b.runsBat, 0));
  });
  it('gives more for better timing, whichever way it is out', () => {
    const b = balls[0]!, runs = [0, 0.08, 0.12, 0.17].map((x) => strike(b, x, 'straight').runsBat);
    expect(runs).toEqual([6, 4, 2, 1]);
    expect([0, -0.08, -0.12, -0.17].map((x) => strike(b, x, 'left').runsBat)).toEqual(runs);
    expect(strike(b, 0, 'left').shot!.angle).toBeLessThan(0);
    expect(strike(b, 0, 'right').shot!.angle).toBeGreaterThan(0);
  });
  it('bowls you only when the ball was straight', () => {
    const real = balls[0]!, straight = { ...real, wicket: { kind: 'bowled', player: 'x', fielder: null } } as Ball, wide = { ...real, wicket: null, seq: 7 };
    expect(strike(straight, null, 'left').wicket?.kind).toBe('bowled');
    expect(feedOf(wide).line).toBeGreaterThan(0.34);
    expect(strike(wide, null, 'left').wicket).toBeNull();
  });
  it('sends a quicker ball quicker', () => {
    const b = balls[0]!;
    expect(feedOf({ ...b, speed: 146 }).seconds).toBeLessThan(feedOf({ ...b, speed: 120 }).seconds);
    expect(feedOf({ ...b, speed: 120 }).seconds).toBeLessThan(feedOf({ ...b, speed: 80 }).seconds);
  });
});
