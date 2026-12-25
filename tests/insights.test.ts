import { describe, expect, it } from 'vitest';
import { applyDelivery, newGame, scoreOf } from '../shared/engine.ts';
import { forecastGame, forecastSteady, nextDelivery, seeded } from '../shared/sim.ts';
import { impact, insights, sameStage, swings, turningPoints } from '../shared/insights.ts';
import type { Ball, GameMeta } from '../shared/types.ts';
import { ask, understand } from '../server/ask.ts';
import { makeLlm } from '../server/llm.ts';

const meta: GameMeta = { game: 1, teams: ['JAI', 'KOL'], toss: { winner: 'JAI', elected: 'bat' }, venue: 'Aravalli Oval, Jaipur', overs: 20 };
const off = makeLlm([], 0);
/** A whole match with real win chances, kept so that any moment of it can be looked at. */
function match(seed: number) {
  const g = newGame(meta), balls: Ball[] = [], rnd = seeded(seed);
  for (let seq = 1; !g.result; seq++) {
    const inn = g.current, striker = inn.striker, nonStriker = inn.nonStriker, x = nextDelivery(g, rnd), before = inn.legal, ends = applyDelivery(g, x, seq), o = inn.overs.at(-1)!;
    balls.push({ ...x, type: 'ball', matchId: 't', seq, game: 1, innings: inn.no, over: o.over, ball: o.legal, legal: inn.legal > before, freeHit: false, runs: x.runsBat + x.extras, striker, nonStriker, battingTeam: inn.batting, bowlingTeam: inn.bowling, score: scoreOf(inn, 20), winChance: forecastGame(g, 60, rnd), ends, ts: 0, commentary: { text: '', source: 'template' } });
  }
  return balls;
}
const at = (balls: Ball[], n: number) => { const g = newGame(meta); for (const b of balls.slice(0, n)) applyDelivery(g, b, b.seq); return g; };
const full = match(3);

describe('insights', () => {
  it('only speaks about balls that exist, and asks only what we can answer', async () => {
    for (const seed of [3, 8, 21]) {
      const all = match(seed);
      for (let n = 1; n <= all.length; n += 7) {
        const g = at(all, n), seen = all.slice(0, n), known = new Set(seen.map((b) => b.seq));
        for (const x of insights(g, seen)) {
          expect(x.seqs.length, x.title).toBeGreaterThan(0);
          expect(x.seqs.every((s) => known.has(s))).toBe(true);
          expect(`${x.title} ${x.text} ${x.simple}`).not.toMatch(/NaN|undefined|null|Infinity|(?<![.\d])1 (runs|balls|fours)\b/);
          expect((await ask(x.ask, g, seen, off)).answered, x.ask).toBe(true);
        }
      }
    }
  });
  it('compares with the other innings at the same number of legal balls', () => {
    const n = full.findIndex((b) => b.innings === 2 && b.score.legalBalls === 30), g = at(full, n + 1);
    const then = sameStage(g.current, g.innings[0]!, full.slice(0, n + 1))!;
    expect(then.runs).toBe(full.filter((b) => b.innings === 1 && b.score.legalBalls <= 30).reduce((t, b) => t + b.runs, 0));
  });
  it('gives nobody credit for a ball twice, and never credits a batter for extras', () => {
    for (const p of impact(full)) expect(new Set(p.seqs).size).toBe(p.seqs.length);
    const wides = new Set(full.filter((b) => b.extraType === 'wide').map((b) => b.seq));
    const batters = impact(full.filter((b) => !b.wicket)).filter((p) => p.bowl === 0 && !full.some((b) => b.bowler === p.name));
    expect(batters.flatMap((p) => p.seqs).some((s) => wides.has(s))).toBe(false);
  });
  it('lists turning points in order, and they are the biggest swings', () => {
    const t = turningPoints(full, 3), least = Math.min(...t.map((x) => Math.abs(x.by)));
    expect(t.map((x) => x.ball.seq)).toEqual([...t.map((x) => x.ball.seq)].sort((a, b) => a - b));
    expect(swings(full).filter((x) => Math.abs(x.by) > least && !x.ball.ends.game).length).toBeLessThanOrEqual(3);
  });
});

describe('player of the match and turning point', () => {
  const g = at(full, full.length);
  it.each([['Who is the player of the match?', 'best_player'], ['man of the match kaun hai', 'best_player'], ['mvp', 'best_player'], ['What was the turning point?', 'turning_point'], ['which ball changed the match', 'turning_point']])('%s', (q, tool) => {
    expect(understand(q, g)?.tool).toBe(tool);
  });
  it.each(['most important player in cricket history', 'impact player rule', 'mvp of the last match'])('does not guess at "%s"', async (q) => {
    expect((await ask(q, g, full, off)).answered).toBe(false);
  });
  it('names the same player the insights screen does', async () => {
    const top = impact(full)[0]!, r = await ask('player of the match', g, full, off);
    expect(r.answer).toContain(top.name);
    expect(r.proof[0]).toMatchObject({ value: String(top.points), seqs: top.seqs });
  });
});

describe('win chance', () => {
  it('is steady enough that luck alone does not look like a turning point', async () => {
    const g = at(full, 40), seen: number[] = [];
    for (let i = 0; i < 12; i++) seen.push((await forecastSteady(g, async () => {}))[g.current.batting]!);
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(7);
  });
  it('is settled once the match is over', async () => {
    const g = at(full, full.length), c = await forecastSteady(g, async () => {});
    expect(Object.values(c).sort()).toEqual(g.result!.winner ? [0, 100] : [50, 50]);
  });
});
