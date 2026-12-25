import { describe, expect, it } from 'vitest';
import { applyDelivery, newGame } from '../shared/engine.ts';
import { chancesNow, computerPick, duel, streak } from '../shared/rival.ts';
import { nextDelivery, seeded } from '../shared/sim.ts';
import type { Ball, GameMeta } from '../shared/types.ts';

const meta: GameMeta = { game: 3, teams: ['KOC', 'LKO'], toss: { winner: 'KOC', elected: 'bat' }, venue: 'x', overs: 20 };
function match(n: number) {
  const g = newGame(meta), rnd = seeded(5), balls: Ball[] = [];
  while (balls.length < n && !g.result) {
    const inn = g.current, x = nextDelivery(g, rnd), seq = balls.length + 1, ends = applyDelivery(g, x, seq);
    balls.push({ ...x, seq, game: meta.game, innings: inn.no, over: inn.overs.at(-1)!.over, ends } as unknown as Ball);
  }
  return balls;
}

describe('the computer fans predict against', () => {
  const all = match(200);
  it('makes its pick when the question opens and never changes it', () => {
    const open = all.findIndex((b) => b.innings === 1 && b.over === 6), pick = computerPick(meta, all.slice(0, open + 1), 1, 7);
    expect(pick).toBeTruthy();
    for (const more of [3, 6, 40]) expect(computerPick(meta, all.slice(0, open + more), 1, 7)).toBe(pick);
  });
  it('has a pick for the first over, and none for an over it knows nothing about', () => {
    expect(computerPick(meta, [], 1, 1)).toBeTruthy();
    expect(computerPick(meta, all.slice(0, 4), 1, 9)).toBeNull();
  });
  it('gives chances that add up to one, and is certain once the over is done', () => {
    const six = all.findIndex((b) => b.over === 1 && b.ends.over) + 1;
    const mid = chancesNow(meta, all.slice(0, 3))!, end = chancesNow(meta, all.slice(0, six))!;
    expect(mid['0-5'] + mid['6-10'] + mid['11+']).toBeCloseTo(1);
    expect(Math.max(...Object.values(end))).toBe(1);
  });
  it('compares only overs that both called and that were bowled', () => {
    const p = { game: 3, innings: 1, over: 4, points: 10, overRuns: 12 };
    const list = duel([p, { ...p, over: 5, points: null }, { ...p, over: 6, void: true }, { ...p, game: 2 }], meta, () => '6-10');
    expect(list).toEqual([{ over: 4, innings: 1, you: 10, computer: 3, pick: '6-10' }]);
  });
  it('counts a run of exact calls, most recent first', () => {
    const p = (points: number | null, v = false) => ({ points, void: v });
    expect(streak([p(null), p(10), p(null, true), p(10), p(3), p(10)])).toBe(2);
    expect(streak([p(0), p(10)])).toBe(0);
    expect(streak([])).toBe(0);
  });
});
