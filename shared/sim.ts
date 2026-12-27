/**
 * The match simulator: picks a bowler, rolls the next ball, and can play the rest
 * of a match thousands of times to work out who is likely to win.
 */
import { TEAMS, playerInfo, type TeamCode } from './teams.ts';
import { currentOver, isLeftHanded, keeperOf, type GameState, type Innings } from './engine.ts';
import type { Delivery, Shot, WicketKind } from './types.ts';

export type Rng = () => number;
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Outcome = 'W' | '0' | '1' | '2' | '3' | '4' | '6' | 'wide' | 'noball' | 'bye';
export type Forced = 'wicket' | 'six' | 'four' | 'dot' | 'wide';

interface Ctx { legal: number; wickets: number; runs: number; target: number | null; maxBalls: number; bat: number; bowl: number }

/**
 * Rolls one ball. This runs about half a million times for every real ball (see `forecast`),
 * so it adds up plain numbers and allocates nothing.
 */
function draw(c: Ctx, rnd: Rng): Outcome {
  const over = c.legal / 6;
  // How hard the batters are going: field limits early, consolidation, then the slog.
  let push = over < 6 ? 1.12 : over < 15 ? 0.92 : 1.12 + (over - 15) * 0.09;
  if (c.target != null) {
    const left = c.maxBalls - c.legal;
    const rr = left > 0 ? ((c.target - c.runs) * 6) / left : 0;
    push *= Math.min(1.3, Math.max(0.7, 0.5 + rr / 20));
  }
  push *= c.wickets >= 7 ? 0.9 : c.wickets <= 2 ? 1.04 : 1;
  const skill = 0.62 + c.bat * 0.5;
  const hard = 1.22 - c.bowl * 0.3;
  const hit = push * skill * hard;
  const four = 0.118 * hit;
  const six = 0.052 * hit * push;
  const out = (0.049 * push * (1.55 - c.bat * 0.72) * (0.55 + c.bowl * 0.6)) * (c.wickets <= 2 ? 0.92 : 1);
  const wide = 0.034, noball = 0.005, bye = 0.012;
  const two = 0.066 * skill, three = 0.004;
  const one = 0.37 * (0.75 + c.bat * 0.32);
  const known = one + four + two + six + out + wide + bye + noball + three;
  const dot = Math.max(0.08, 1 - known);
  let r = rnd() * (known + dot);
  if ((r -= one) < 0) return '1';
  if ((r -= dot) < 0) return '0';
  if ((r -= four) < 0) return '4';
  if ((r -= two) < 0) return '2';
  if ((r -= six) < 0) return '6';
  if ((r -= out) < 0) return 'W';
  if ((r -= wide) < 0) return 'wide';
  if ((r -= bye) < 0) return 'bye';
  if ((r -= noball) < 0) return 'noball';
  return '3';
}

const pick = <T,>(list: readonly T[], rnd: Rng): T => list[Math.floor(rnd() * list.length)]!;

/** Nobody bowls two in a row or more than a fifth of the innings, and we never paint ourselves into a corner. */
export function pickBowler(inn: Innings, maxOvers: number, rnd: Rng): string {
  const over = inn.overs.at(-1);
  if (over && over.legal < 6) return over.bowler;
  const quota = Math.ceil(maxOvers / 5);
  const last = over?.bowler;
  const left = maxOvers - Math.floor(inn.legal / 6);
  const squad = TEAMS[inn.bowling].players.filter((x) => x.bowl > 0).map((x) => ({
    ...x, rem: quota - Math.floor((inn.bowlers.find((b) => b.name === x.name)?.legal ?? 0) / 6),
  }));
  const feasible = (name: string) => {
    let cap = 0;
    for (const s of squad) cap += Math.min(s.name === name ? s.rem - 1 : s.rem, Math.ceil((left - 1) / 2));
    return cap >= left - 1;
  };
  const ok = squad.filter((s) => s.rem > 0 && s.name !== last);
  const safe = ok.filter((s) => feasible(s.name));
  const pool = safe.length ? safe : ok.length ? ok : squad.filter((s) => s.name !== last);
  const n = currentOver(inn);
  const fit = (s: (typeof squad)[number]) =>
    s.bowl * 2 + s.rem * 0.25 + (n <= 4 || n > maxOvers - 4 ? (s.role === 'pace' ? 1 : 0) : s.role === 'spin' ? 0.7 : 0.2) + rnd() * 0.9;
  return pool.map((s) => [fit(s), s.name] as const).sort((a, b) => b[0] - a[0])[0]![1];
}

/** name, angle for a right-hander, spread, aerial */
type ShotSpec = [string, number, number, boolean];
const SHOTS: Record<string, ShotSpec[]> = {
  '0': [['forward defence', 12, 20, false], ['back-foot block', -8, 25, false], ['push to cover', 58, 16, false], ['drive to mid-off', 24, 8, false]],
  '1': [['nudge to square leg', -98, 18, false], ['push to long-on', -24, 10, false], ['dab to third', 142, 12, false], ['drive to long-off', 24, 10, false], ['flick to midwicket', -62, 14, false], ['cut to deep point', 96, 12, false]],
  '2': [['clip through midwicket', -68, 16, false], ['drive through cover', 52, 12, false], ['glance to fine leg', -142, 10, false], ['punch through point', 84, 12, false]],
  '3': [['drive through extra cover', 42, 8, false], ['flick to deep midwicket', -58, 8, false]],
  '4': [['cover drive', 54, 9, false], ['straight drive', 3, 5, false], ['square cut', 98, 9, false], ['pull shot', -84, 12, false], ['flick', -66, 10, false], ['late cut', 146, 8, false], ['sweep', -112, 12, false], ['on drive', -22, 7, false], ['ramp over the keeper', 172, 6, true]],
  '6': [['lofted drive over long-off', 22, 9, true], ['slog over midwicket', -58, 12, true], ['pull over square leg', -88, 10, true], ['straight hit over the bowler', 1, 6, true], ['inside-out hit over cover', 48, 8, true], ['scoop over fine leg', -152, 8, true]],
  C: [['lofted drive', 20, 14, true], ['pull shot', -80, 16, true], ['slog', -50, 18, true], ['outside edge', 164, 8, true], ['mistimed cut', 92, 12, true], ['chip to midwicket', -64, 12, true]],
};
const DIST: Record<string, [number, number]> = { '0': [4, 22], '1': [28, 52], '2': [44, 60], '3': [56, 64], '4': [66, 72], '6': [76, 98] };

function shotFor(key: string, rnd: Rng, left: boolean): Shot {
  const [name, a, spread, aerial] = pick(SHOTS[key]!, rnd);
  const angle = (a + (rnd() * 2 - 1) * spread) * (left ? -1 : 1);
  let [lo, hi] = DIST[key] ?? [18, 58];
  if (name === 'outside edge') [lo, hi] = [12, 17];
  return { name, angle: Math.round(((angle + 540) % 360) - 180), distance: Math.round(lo + rnd() * (hi - lo)), aerial };
}

/** Fielder nearest to where a catch goes. Kept in the data so commentary can name them. */
function fielderFor(shot: Shot, team: TeamCode, bowler: string, rnd: Rng) {
  if (shot.name === 'outside edge' && rnd() < 0.6) return keeperOf(team);
  if (Math.abs(shot.angle) < 6 && shot.distance < 25) return bowler;
  return pick(TEAMS[team].players.filter((x) => x.role !== 'keep' && x.name !== bowler), rnd).name;
}

export function nextDelivery(g: GameState, rnd: Rng = Math.random, forced?: Forced): Delivery {
  const inn = g.current;
  const bowler = pickBowler(inn, g.meta.overs, rnd);
  const bi = playerInfo(bowler)!;
  const striker = playerInfo(inn.striker)!;
  const left = isLeftHanded(inn.striker);
  const spin = bi.role === 'spin';
  let o = forced
    ? ({ wicket: 'W', six: '6', four: '4', dot: '0', wide: 'wide' } as const)[forced]
    : draw({ legal: inn.legal, wickets: inn.wickets, runs: inn.runs, target: inn.target, maxBalls: g.meta.overs * 6, bat: striker.bat, bowl: bi.bowl }, rnd);

  const d: Delivery = {
    runsBat: 0, extras: 0, extraType: null, wicket: null, boundary: null, bowler,
    speed: Math.round(spin ? 78 + rnd() * 18 : bi.role === 'pace' ? 130 + rnd() * 18 : 118 + rnd() * 16),
    length: pick(['good length', 'good length', 'full', 'short', 'back of a length', 'yorker'], rnd), shot: null,
  };
  if (spin && (d.length === 'yorker' || d.length === 'back of a length')) d.length = 'flighted';

  if (o === 'W') {
    let kind = pick<WicketKind>(['caught', 'caught', 'caught', 'caught', 'caught', 'caught', 'bowled', 'bowled', 'lbw', 'run out', spin ? 'stumped' : 'bowled'], rnd);
    if (inn.freeHit) kind = 'run out';
    d.wicket = { kind, player: inn.striker, fielder: null };
    if (kind === 'caught') {
      d.shot = shotFor('C', rnd, left);
      d.wicket.fielder = fielderFor(d.shot, inn.bowling, bowler, rnd);
    } else if (kind === 'stumped') d.wicket.fielder = keeperOf(inn.bowling);
    else if (kind === 'run out') {
      d.shot = shotFor('0', rnd, left);
      d.shot.distance = Math.max(d.shot.distance, 16);
      d.wicket.fielder = pick(TEAMS[inn.bowling].players.filter((x) => x.name !== bowler), rnd).name;
    } else if (kind === 'lbw') d.length = pick(['full', 'good length'], rnd);
    else if (kind === 'bowled' && rnd() < 0.5 && !spin) d.length = 'yorker';
  } else if (o === 'wide') {
    d.extraType = 'wide';
    d.extras = rnd() < 0.06 ? 5 : 1;
    if (d.extras === 5) d.boundary = 4;
  } else if (o === 'noball') {
    d.extraType = 'noball';
    d.extras = 1;
    d.runsBat = pick([0, 0, 1, 1, 4, 6], rnd);
    d.shot = shotFor(String(d.runsBat), rnd, left);
    if (d.runsBat >= 4) d.boundary = d.runsBat as 4 | 6;
  } else if (o === 'bye') {
    d.extraType = rnd() < 0.65 ? 'legbye' : 'bye';
    d.extras = pick([1, 1, 1, 4], rnd);
    if (d.extras === 4) d.boundary = 4;
  } else {
    d.runsBat = Number(o);
    d.shot = shotFor(o, rnd, left);
    if (o === '4' || o === '6') d.boundary = Number(o) as 4 | 6;
  }
  return d;
}

/** Just enough state to play an innings out quickly. */
export interface Lite { runs: number; wickets: number; legal: number; a: number; b: number; next: number; freeHit: boolean }

export function liteOf(inn: Innings): Lite {
  const xi = TEAMS[inn.batting].players;
  const at = (n: string) => Math.max(0, xi.findIndex((x) => x.name === n));
  return { runs: inn.runs, wickets: inn.wickets, legal: inn.legal, a: at(inn.striker), b: at(inn.nonStriker), next: inn.nextBatter, freeHit: inn.freeHit };
}

function playOut(s: Lite, batting: TeamCode, bowling: TeamCode, target: number | null, maxBalls: number, rnd: Rng, until = maxBalls): Lite {
  const xi = TEAMS[batting].players;
  const attack = TEAMS[bowling].players.filter((x) => x.bowl > 0);
  s = { ...s };
  let bowl = attack[Math.floor(rnd() * attack.length)]!.bowl;
  const c: Ctx = { legal: 0, wickets: 0, runs: 0, target, maxBalls, bat: 0, bowl };
  while (s.legal < until && s.wickets < 10 && (target == null || s.runs < target)) {
    c.legal = s.legal; c.wickets = s.wickets; c.runs = s.runs; c.bat = xi[s.a]!.bat; c.bowl = bowl;
    const o = draw(c, rnd);
    if (o === 'wide') { s.runs++; continue; }
    if (o === 'noball') { s.runs += 2; s.freeHit = true; continue; }
    s.legal++;
    let ran = 0;
    if (o === 'W') {
      if (!s.freeHit) { s.wickets++; s.a = Math.min(s.next++, 10); }
    } else if (o === 'bye') { s.runs++; ran = 1; }
    else { const r = Number(o); s.runs += r; if (r < 4) ran = r; }
    s.freeHit = false;
    if (ran % 2) [s.a, s.b] = [s.b, s.a];
    if (s.legal % 6 === 0) {
      [s.a, s.b] = [s.b, s.a];
      bowl = attack[Math.floor(rnd() * attack.length)]!.bowl;
    }
  }
  return s;
}

export const FRESH: Lite = { runs: 0, wickets: 0, legal: 0, a: 0, b: 1, next: 2, freeHit: false };

/** Plays on until `until` legal balls have been bowled, and says what the runs would be each time. */
export function runsBy(pos: { batting: TeamCode; bowling: TeamCode; target: number | null; lite: Lite; maxBalls: number }, until: number, runs: number, rnd: Rng = Math.random): Lite[] {
  return Array.from({ length: runs }, () => playOut(pos.lite, pos.batting, pos.bowling, pos.target, pos.maxBalls, rnd, until));
}

export interface Forecast { /** percent for the side batting now */ batting: number; tie: number; totals: number[]; runs: number }

/**
 * Plays the rest of the match `runs` times from this position. `luck` gives each of those matches its own dice:
 * two positions played with the same dice differ only by what was changed, not by chance.
 */
export function forecast(
  pos: { innings: 1 | 2; batting: TeamCode; bowling: TeamCode; target: number | null; lite: Lite; maxBalls: number },
  runs: number, rnd: Rng = Math.random, luck?: (i: number) => Rng,
): Forecast {
  let won = 0, tied = 0;
  const totals: number[] = [];
  for (let i = 0; i < runs; i++) {
    if (luck) rnd = luck(i);
    const end = playOut(pos.lite, pos.batting, pos.bowling, pos.target, pos.maxBalls, rnd);
    totals.push(end.runs);
    if (pos.innings === 1) {
      const chase = playOut(FRESH, pos.bowling, pos.batting, end.runs + 1, pos.maxBalls, rnd);
      if (chase.runs < end.runs) won++;
      else if (chase.runs === end.runs) tied++;
    } else if (end.runs >= pos.target!) won++;
    else if (end.runs === pos.target! - 1) tied++;
  }
  totals.sort((a, b) => a - b);
  return { batting: (100 * (won + tied / 2)) / runs, tie: (100 * tied) / runs, totals, runs };
}

/** What each side's chance would be shown as. Nothing is certain until it is over. */
function shown(g: GameState, batting: number): Partial<Record<TeamCode, number>> {
  const inn = g.current, bat = Math.min(99, Math.max(1, Math.round(batting)));
  return { [inn.batting]: bat, [inn.bowling]: 100 - bat };
}
function settled(g: GameState): Partial<Record<TeamCode, number>> | null {
  if (!g.result) return null;
  const [a, b] = g.meta.teams, w = g.result.winner;
  return w ? { [a]: w === a ? 100 : 0, [b]: w === b ? 100 : 0 } : { [a]: 50, [b]: 50 };
}
const play = (g: GameState, runs: number, rnd?: Rng) => {
  const inn = g.current;
  return forecast({ innings: inn.no, batting: inn.batting, bowling: inn.bowling, target: inn.target, lite: liteOf(inn), maxBalls: g.meta.overs * 6 }, runs, rnd);
};

export const forecastGame = (g: GameState, runs: number, rnd?: Rng) => settled(g) ?? shown(g, play(g, runs, rnd).batting);

/**
 * The same, in small slices with a breath between them, so fans waiting for a message are never held up.
 * It takes this many matches for the number to be steady: with 240 it wandered by 3 points on luck alone,
 * which made ordinary balls look like turning points. With 3,000 it stays within one.
 */
export async function forecastSteady(g: GameState, breathe: () => Promise<void>, runs = 3000, slice = 500) {
  const end = settled(g);
  if (end) return end;
  let sum = 0, n = 0;
  for (; n < runs; n += slice) { sum += play(g, slice).batting * slice; await breathe(); }
  return shown(g, sum / n);
}
