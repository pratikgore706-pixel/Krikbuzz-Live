import { describe, expect, it } from 'vitest';
import { applyDelivery, bucketOf, newGame, oversText, predictionPoints, replay, type GameState } from '../shared/engine.ts';
import { forecast, forecastGame, liteOf, nextDelivery, seeded } from '../shared/sim.ts';
import { LANGS, type Ball, type Delivery, type GameMeta } from '../shared/types.ts';
import { templateLine } from '../shared/commentary.ts';

const meta: GameMeta = { game: 1, teams: ['JAI', 'KOL'], toss: { winner: 'JAI', elected: 'bat' }, venue: 'x', overs: 20 };
const d = (o: Partial<Delivery> = {}): Delivery => ({ runsBat: 0, extras: 0, extraType: null, wicket: null, boundary: null, bowler: 'Rafiq Sardar', speed: 130, length: 'full', shot: null, ...o });
const bowl = (g: GameState, list: Partial<Delivery>[]) => list.map((x, i) => applyDelivery(g, d(x), i + 1));

describe('what if', () => {
  it('gives both versions the same dice, so a saved wicket does not look like a mistake by bad luck', () => {
    const chance = (g: GameState) => forecast({ innings: 1, batting: g.current.batting, bowling: g.current.bowling, target: null, lite: liteOf(g.current), maxBalls: 120 }, 600, undefined, (i) => seeded(i * 7919 + 13)).batting;
    for (const before of [3, 20, 45, 70, 100]) {
      const [real, other] = [newGame(meta), newGame(meta)];
      for (const g of [real, other]) for (let i = 0; i < before; i++) applyDelivery(g, d({ runsBat: i % 3 ? 1 : 0 }), i + 1);
      applyDelivery(real, d({ wicket: { kind: 'bowled', player: real.current.striker, fielder: null } }), before + 1);
      applyDelivery(other, d(), before + 1);
      expect(chance(other), `after ${before} balls`).toBeGreaterThan(chance(real) - 0.5);
      expect(chance(other)).toBe(chance(other)); // the same question gets the same answer
    }
  });
});

describe('rules of cricket', () => {
  it('counts only legal balls in the over', () => {
    const g = newGame(meta);
    bowl(g, [{}, { extraType: 'wide', extras: 1 }, { extraType: 'noball', extras: 1, runsBat: 4, boundary: 4 }, {}]);
    expect(oversText(g.current.legal)).toBe('0.2');
    expect(g.current.runs).toBe(6);
    expect(g.current.extras).toMatchObject({ wide: 1, noball: 1, total: 2 });
  });
  it('a wide is not a ball faced, a no-ball is', () => {
    const g = newGame(meta);
    bowl(g, [{ extraType: 'wide', extras: 1 }, { extraType: 'noball', extras: 1 }]);
    expect(g.current.batters[0]!.balls).toBe(1);
  });
  it('changes strike on odd runs and at the end of the over', () => {
    const g = newGame(meta), [a, b] = [g.current.striker, g.current.nonStriker];
    bowl(g, [{ runsBat: 1 }]);
    expect(g.current.striker).toBe(b);
    bowl(g, [{ runsBat: 2 }, {}, {}, {}]);
    expect(g.current.striker).toBe(b);
    bowl(g, [{}]);
    expect(g.current.striker).toBe(a);
  });
  it('gives the batter no four for leg-byes that reach the rope', () => {
    const g = newGame(meta);
    applyDelivery(g, d({ extras: 4, extraType: 'legbye', boundary: 4 }), 1);
    const b = g.current.batters[0]!;
    expect([g.current.runs, b.runs, b.balls, b.fours]).toEqual([4, 0, 1, 0]);
  });
  it('credits a maiden only when the bowler concedes nothing, byes aside', () => {
    const g = newGame(meta);
    bowl(g, [{}, {}, { extraType: 'legbye', extras: 1 }, {}, {}, {}]);
    expect(g.current.bowlers[0]).toMatchObject({ maidens: 1, runs: 0 });
  });
  it('does not credit a run-out to the bowler', () => {
    const g = newGame(meta);
    bowl(g, [{ wicket: { kind: 'run out', player: g.current.striker, fielder: 'Ayan Mitra' } }]);
    expect(g.current.wickets).toBe(1);
    expect(g.current.bowlers[0]!.wickets).toBe(0);
  });
  it('sets the target and ends the match the moment it is passed', () => {
    const g = newGame(meta);
    for (let i = 0; i < 10; i++) bowl(g, [{ wicket: { kind: 'bowled', player: g.current.striker, fielder: null } }]);
    expect(g.current.no).toBe(2);
    expect(g.current.target).toBe(1);
    bowl(g, [{ runsBat: 6, boundary: 6 }]);
    expect(g.result).toMatchObject({ winner: 'KOL', text: 'Kolkata Trams won by 10 wickets' });
  });
});

describe('200 simulated matches', () => {
  it('always add up, obey the bowling limits and finish', () => {
    const rnd = seeded(11);
    for (let n = 0; n < 200; n++) {
      const g = newGame(meta), log: Ball[] = [];
      let seq = 0, last = '';
      while (!g.result) {
        const inn = g.current, fresh = !inn.overs.length || inn.overs.at(-1)!.legal === 6;
        const x = nextDelivery(g, rnd);
        if (fresh && inn.overs.length) expect(x.bowler).not.toBe(last);
        last = x.bowler;
        if (inn.freeHit && x.wicket) expect(x.wicket.kind).toBe('run out');
        applyDelivery(g, x, ++seq);
        log.push({ ...x, seq, innings: inn.no } as Ball);
      }
      for (const inn of g.innings) {
        const mine = log.filter((b) => b.innings === inn.no);
        expect(inn.runs).toBe(mine.reduce((t, b) => t + b.runsBat + b.extras, 0));
        expect(inn.runs).toBe(inn.batters.reduce((t, b) => t + b.runs, 0) + inn.extras.total);
        expect(inn.legal).toBe(mine.filter((b) => b.extraType !== 'wide' && b.extraType !== 'noball').length);
        expect(inn.wickets).toBe(inn.batters.filter((b) => b.out).length);
        expect(inn.runs).toBe(inn.overs.reduce((t, o) => t + o.runs, 0));
        for (const b of inn.bowlers) expect(b.legal).toBeLessThanOrEqual(24);
      }
      expect(replay(meta, log).innings.map((i) => [i.runs, i.wickets, i.legal])).toEqual(g.innings.map((i) => [i.runs, i.wickets, i.legal]));
    }
  });
  it('gives chances that add to 100', () => {
    const c = forecastGame(newGame(meta), 200, seeded(1));
    expect(c.JAI! + c.KOL!).toBe(100);
  });
  it('has a complete line in every language for every kind of ball', () => {
    const rnd = seeded(5), g = newGame(meta);
    for (let seq = 1; !g.result; seq++) {
      const striker = g.current.striker, x = nextDelivery(g, rnd);
      applyDelivery(g, x, seq);
      for (const l of LANGS) expect(templateLine({ ...x, seq, striker } as Ball, l)).toMatch(/^[^{}]{8,}$/);
    }
  });
});

describe('prediction points', () => {
  it('uses the right buckets', () => expect([0, 5, 6, 10, 11, 30].map(bucketOf)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']));
  it('gives 10 for right, 3 for next door, 0 otherwise', () => {
    expect(predictionPoints('6-10', 8)).toBe(10);
    expect(predictionPoints('0-5', 8)).toBe(3);
    expect(predictionPoints('11+', 8)).toBe(3);
    expect(predictionPoints('0-5', 15)).toBe(0);
    expect(predictionPoints('11+', 2)).toBe(0);
  });
});
