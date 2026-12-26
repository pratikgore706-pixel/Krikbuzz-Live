/**
 * A second scorer. It knows nothing about our engine: it reads the balls one by one, the way a person with a pencil would,
 * and the engine, the rewind and Ask must all agree with it over many random matches.
 */
import { describe, expect, it } from 'vitest';
import { applyDelivery, newGame, replay, scoreOf, type Innings } from '../shared/engine.ts';
import { nextDelivery, seeded } from '../shared/sim.ts';
import { TEAMS, type TeamCode } from '../shared/teams.ts';
import type { Ball, GameMeta } from '../shared/types.ts';
import { compute, understand } from '../server/ask.ts';

const TEAM_CODES = Object.keys(TEAMS) as TeamCode[], rnd = seeded(20261226);
function play(seed: number): { meta: GameMeta; balls: Ball[] } {
  const r = seeded(seed), a = TEAM_CODES[Math.floor(r() * TEAM_CODES.length)]!, rest = TEAM_CODES.filter((t) => t !== a), b = rest[Math.floor(r() * rest.length)]!;
  const meta: GameMeta = { game: 1, teams: [a, b], toss: { winner: a, elected: 'bat' }, venue: TEAMS[a].ground, overs: 20 }, g = newGame(meta), balls: Ball[] = [];
  for (let seq = 1; !g.result; seq++) {
    const inn = g.current, striker = inn.striker, nonStriker = inn.nonStriker, freeHit = inn.freeHit, x = nextDelivery(g, r), before = inn.legal, ends = applyDelivery(g, x, seq), o = inn.overs.at(-1)!;
    balls.push({ ...x, type: 'ball', matchId: 't', seq, game: 1, innings: inn.no, over: o.over, ball: o.legal, legal: inn.legal > before, freeHit, runs: x.runsBat + x.extras, striker, nonStriker, battingTeam: inn.batting, bowlingTeam: inn.bowling, score: scoreOf(inn, 20), winChance: {}, ends, ts: 0, commentary: { text: '', source: 'template' } });
  }
  return { meta, balls };
}

interface Bat { runs: number; balls: number; fours: number; sixes: number }
interface Bowl { balls: number; runs: number; wickets: number }
/** The pencil scorecard of one innings. */
function pencil(balls: Ball[]) {
  const bat = new Map<string, Bat>(), bowl = new Map<string, Bowl>(), overs = new Map<number, number>();
  let runs = 0, wickets = 0, legal = 0;
  for (const b of balls) {
    const x = bat.get(b.striker) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 }, w = bowl.get(b.bowler) ?? { balls: 0, runs: 0, wickets: 0 };
    bat.set(b.striker, x); bowl.set(b.bowler, w);
    const good = b.extraType !== 'wide' && b.extraType !== 'noball';
    runs += b.runsBat + b.extras;
    overs.set(b.over, (overs.get(b.over) ?? 0) + b.runsBat + b.extras);
    x.runs += b.runsBat;
    if (b.extraType !== 'wide') x.balls++;
    if (b.boundary === 4 && b.runsBat === 4) x.fours++;
    if (b.runsBat === 6) x.sixes++;
    if (good) { legal++; w.balls++; }
    // Byes and leg-byes are not the bowler's fault. Wides and no-balls are.
    w.runs += b.runsBat + (good ? 0 : b.extras);
    if (b.wicket) { wickets++; if (b.wicket.kind !== 'run out') w.wickets++; }
  }
  return { runs, wickets, legal, bat, bowl, overs };
}
const same = (inn: Innings, p: ReturnType<typeof pencil>) => {
  expect([inn.runs, inn.wickets, inn.legal]).toEqual([p.runs, p.wickets, p.legal]);
  for (const b of inn.batters) { const x = p.bat.get(b.name); expect([b.name, b.runs, b.balls, b.fours, b.sixes]).toEqual([b.name, x?.runs ?? 0, x?.balls ?? 0, x?.fours ?? 0, x?.sixes ?? 0]); }
  for (const b of inn.bowlers) { const x = p.bowl.get(b.name)!; expect([b.name, b.legal, b.runs, b.wickets]).toEqual([b.name, x.balls, x.runs, x.wickets]); }
  for (const o of inn.overs) expect([o.over, o.runs]).toEqual([o.over, p.overs.get(o.over)]);
};
const matches = Array.from({ length: 1000 }, (_, i) => play(i + 1));

describe('a second scorer counts 1,000 random matches', () => {
  it('agrees with every batter, bowler and over on every scorecard', () => {
    for (const { meta, balls } of matches) for (const inn of replay(meta, balls).innings) same(inn, pencil(balls.filter((b) => b.innings === inn.no)));
  });

  it('agrees with the winner and the margin', () => {
    const seen = new Set<string>();
    for (const { meta, balls } of matches) {
      const [one, two] = [1, 2].map((n) => pencil(balls.filter((b) => b.innings === n))) as [ReturnType<typeof pencil>, ReturnType<typeof pencil>], r = replay(meta, balls).result!;
      if (two.runs === one.runs) { expect(r.winner).toBeNull(); seen.add('tie'); continue; }
      const chased = two.runs > one.runs, by = chased ? 10 - two.wickets : one.runs - two.runs;
      expect(r.winner).toBe(meta.teams[chased ? 1 : 0]);
      expect(r.text).toMatch(new RegExp(`by ${by} ${chased ? 'wicket' : 'run'}`));
      seen.add(chased ? 'chased' : 'defended');
    }
    // The random matches really did end in every way a match can.
    expect([...seen].sort()).toEqual(['chased', 'defended', 'tie']);
  });

  it('agrees with the score printed on every single ball, and nobody bowls or bats out of turn', () => {
    for (const { balls } of matches) for (const no of [1, 2]) {
      const mine = balls.filter((b) => b.innings === no), out = new Set<string>();
      let runs = 0, wickets = 0, legal = 0;
      mine.forEach((b, i) => {
        runs += b.runs; if (b.wicket) wickets++; if (b.extraType !== 'wide' && b.extraType !== 'noball') legal++;
        expect([b.score.runs, b.score.wickets, b.score.legalBalls]).toEqual([runs, wickets, legal]);
        expect(b.striker === b.nonStriker || out.has(b.striker) || out.has(b.nonStriker)).toBe(false);
        if (b.wicket) { expect([b.striker, b.nonStriker]).toContain(b.wicket.player); out.add(b.wicket.player); }
        const next = mine[i + 1];
        if (next && next.over !== b.over) expect(next.bowler).not.toBe(b.bowler);
        // A no-ball earns a free hit, a wide keeps it, any legal ball uses it up.
        if (next) expect(next.freeHit).toBe(b.extraType === 'noball' || (b.freeHit && b.extraType === 'wide'));
      });
      expect(legal).toBeLessThanOrEqual(120);
      expect(wickets).toBeLessThanOrEqual(10);
      for (const w of pencil(mine).bowl.values()) expect(w.balls).toBeLessThanOrEqual(24);
    }
  });

  it('agrees when the match is rewound to any ball', () => {
    for (const { meta, balls } of matches.slice(0, 400)) {
      const n = 1 + Math.floor(rnd() * balls.length), seen = balls.slice(0, n);
      for (const inn of replay(meta, seen).innings) same(inn, pencil(seen.filter((b) => b.innings === inn.no)));
    }
  });
});

describe('Ask gives the second scorer’s numbers, at 1,500 random moments', () => {
  const answers = (question: string, check: (text: string, now: { meta: GameMeta; seen: Ball[]; both: ReturnType<typeof pencil>[] }) => void) => {
    for (const { meta, balls } of matches.slice(0, 250)) {
      const seen = balls.slice(0, 1 + Math.floor(rnd() * balls.length)), g = replay(meta, seen), i = understand(question, g);
      expect(i, question).not.toBeNull();
      const a = compute(i!, g, seen)!, known = new Set(seen.map((b) => b.seq));
      // Whatever the answer is, its proof is made only of balls that had been bowled by then.
      for (const f of a.facts) for (const s of f.seqs) expect(known.has(s), question).toBe(true);
      check(a.text, { meta, seen, both: g.innings.map((x) => pencil(seen.filter((b) => b.innings === x.no))) });
    }
  };
  it('score', () => answers('What is the score?', (t, { both }) => { const p = both.at(-1)!; expect(t).toContain(p.wickets === 10 ? `${p.runs} all out` : `${p.runs}/${p.wickets}`); }));
  it('top scorer', () => answers('Who is the top scorer?', (t, { both }) => {
    const best = Math.max(0, ...both.flatMap((p) => [...p.bat.values()].map((b) => b.runs)));
    if (!best) return expect(t).toMatch(/^Nobody/);
    expect(t).toContain(`${best} run`);
    expect(both.some((p) => [...p.bat].some(([name, b]) => b.runs === best && t.startsWith(name)))).toBe(true);
  }));
  it('best bowler', () => answers('Who is the best bowler?', (t, { both }) => {
    const all = both.flatMap((p) => [...p.bowl]), most = Math.max(0, ...all.map(([, w]) => w.wickets));
    if (!most) return expect(t).toMatch(/^No bowler/);
    const [name, w] = all.filter(([, x]) => x.wickets === most).sort((a, b) => a[1].runs - b[1].runs)[0]!;
    expect(t).toContain(`${most}/${w.runs}`);
    expect(all.some(([who, x]) => t.startsWith(who) && x.wickets === most && x.runs === w.runs), name).toBe(true);
  }));
  it('sixes', () => answers('How many sixes in the match?', (t, { seen }) => { const n = seen.filter((b) => b.runsBat === 6).length; expect(t).toMatch(n ? new RegExp(`(^|\\D)${n} six`) : /no six|0 six|not/i); }));
  it('runs off the last 5 overs', () => answers('How many runs in the last 5 overs?', (t, { seen }) => {
    // Five overs are 30 legal balls. Walk backwards until 30 are found, taking the extras in between.
    const mine = seen.filter((b) => b.innings === seen.at(-1)!.innings);
    let n = 0, legal = 0;
    for (const b of mine.toReversed()) { if (legal === 30) break; n += b.runs; if (b.extraType !== 'wide' && b.extraType !== 'noball') legal++; }
    expect(t).toMatch(new RegExp(`(^|\\D)${n}(\\D|$)`));
  }));
  it('both teams', () => answers('Which team hit more sixes?', (t, { meta, seen }) => {
    if (new Set(seen.map((b) => b.innings)).size === 1) return expect(t).toMatch(/not batted/);
    for (const no of new Set(seen.map((b) => b.innings))) { const n = seen.filter((b) => b.innings === no && b.runsBat === 6).length; expect(t, meta.teams[no - 1]).toMatch(n ? new RegExp(`(^|\\D)${n}(\\D|$)`) : /0|no|none|yet/i); }
  }));
});
