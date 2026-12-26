/**
 * The rules of cricket as pure functions. The server uses them to run the match,
 * the browser uses the same file to draw the scorecard, so they can never disagree.
 */
import { TEAMS, playerInfo, type TeamCode } from './teams.ts';
import type { Ball, Bucket, Delivery, GameMeta, GameResult, Score } from './types.ts';

export interface BatterLine {
  name: string; runs: number; balls: number; fours: number; sixes: number;
  out: { kind: string; bowler: string | null; fielder: string | null } | null;
}
export interface BowlerLine {
  name: string; legal: number; runs: number; wickets: number; maidens: number; dots: number; wides: number; noballs: number;
}
export interface OverLine { over: number; bowler: string; runs: number; wickets: number; legal: number; conceded: number; seqs: number[] }
export interface Innings {
  no: 1 | 2;
  batting: TeamCode; bowling: TeamCode;
  runs: number; wickets: number; legal: number;
  extras: { wide: number; noball: number; bye: number; legbye: number; total: number };
  batters: BatterLine[];
  bowlers: BowlerLine[];
  overs: OverLine[];
  fow: { wicket: number; runs: number; overs: string; player: string; seq: number }[];
  partnership: { runs: number; balls: number };
  striker: string; nonStriker: string;
  nextBatter: number;
  freeHit: boolean;
  target: number | null;
  done: boolean;
}
export interface GameState {
  meta: GameMeta;
  innings: Innings[];
  current: Innings;
  result: GameResult | null;
}

export const oversText = (legal: number) => (legal % 6 ? `${Math.floor(legal / 6)}.${legal % 6}` : `${legal / 6}`);
/** "1 over", "3.2 overs". */
export const oversPhrase = (legal: number) => `${oversText(legal)} over${legal === 6 ? '' : 's'}`;
export const rate = (runs: number, balls: number) => (balls ? Math.round((runs * 600) / balls) / 100 : 0);
export const bucketOf = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');
export function predictionPoints(pick: Bucket, runs: number) {
  const order: Bucket[] = ['0-5', '6-10', '11+'];
  const gap = Math.abs(order.indexOf(pick) - order.indexOf(bucketOf(runs)));
  return gap === 0 ? 10 : gap === 1 ? 3 : 0;
}

const newBatter = (name: string): BatterLine => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null });

function newInnings(meta: GameMeta, no: 1 | 2, target: number | null): Innings {
  const batting = meta.teams[no - 1]!;
  const bowling = meta.teams[2 - no]!;
  const xi = TEAMS[batting].players;
  return {
    no, batting, bowling, runs: 0, wickets: 0, legal: 0,
    extras: { wide: 0, noball: 0, bye: 0, legbye: 0, total: 0 },
    batters: [newBatter(xi[0]!.name), newBatter(xi[1]!.name)], bowlers: [], overs: [], fow: [],
    partnership: { runs: 0, balls: 0 }, striker: xi[0]!.name, nonStriker: xi[1]!.name,
    nextBatter: 2, freeHit: false, target, done: false,
  };
}

export function newGame(meta: GameMeta): GameState {
  const first = newInnings(meta, 1, null);
  return { meta, innings: [first], current: first, result: null };
}

export const isLegal = (d: Pick<Delivery, 'extraType'>) => d.extraType !== 'wide' && d.extraType !== 'noball';

/** 1-based number of the over in progress, or about to start. */
export const currentOver = (inn: Innings) => Math.floor(inn.legal / 6) + 1;
/** Has a ball of that over already been bowled? Counts wides, so an over that opens with one is locked. */
export const overStarted = (inn: Innings, over: number) => inn.overs.some((o) => o.over >= over);

export function scoreOf(inn: Innings, maxOvers: number): Score {
  const ballsLeft = maxOvers * 6 - inn.legal;
  const need = inn.target == null ? null : Math.max(0, inn.target - inn.runs);
  return {
    runs: inn.runs, wickets: inn.wickets, legalBalls: inn.legal, overs: oversText(inn.legal),
    runRate: rate(inn.runs, inn.legal), target: inn.target, need, ballsLeft,
    requiredRate: need == null ? null : ballsLeft ? rate(need, ballsLeft) : 0,
  };
}

/** Applies one delivery to the state, in place, and returns what ended with it. */
export function applyDelivery(g: GameState, d: Delivery, seq: number) {
  const inn = g.current;
  if (inn.done) throw new Error('innings is over');
  const overNo = currentOver(inn);
  const legal = isLegal(d);
  const total = d.runsBat + d.extras;

  let over = inn.overs.at(-1);
  if (!over || over.over !== overNo) {
    over = { over: overNo, bowler: d.bowler, runs: 0, wickets: 0, legal: 0, conceded: 0, seqs: [] };
    inn.overs.push(over);
  }
  let bowler = inn.bowlers.find((b) => b.name === d.bowler);
  if (!bowler) {
    bowler = { name: d.bowler, legal: 0, runs: 0, wickets: 0, maidens: 0, dots: 0, wides: 0, noballs: 0 };
    inn.bowlers.push(bowler);
  }
  const batter = inn.batters.find((b) => b.name === inn.striker)!;

  inn.runs += total;
  over.runs += total;
  over.seqs.push(seq);
  inn.partnership.runs += total;
  if (d.extraType) {
    inn.extras[d.extraType] += d.extras;
    inn.extras.total += d.extras;
  }
  // Byes and leg-byes are not the bowler's fault.
  const conceded = d.runsBat + (legal ? 0 : d.extras);
  bowler.runs += conceded;
  over.conceded += conceded;
  if (d.extraType === 'wide') bowler.wides += d.extras;
  else {
    batter.balls++;
    batter.runs += d.runsBat;
    // Byes and leg-byes can reach the rope too, but the batter gets no four for them.
    if (d.boundary === 4 && d.runsBat === 4) batter.fours++;
    if (d.boundary === 6) batter.sixes++;
    inn.partnership.balls++;
  }
  if (d.extraType === 'noball') bowler.noballs += 1;
  if (legal) {
    inn.legal++;
    over.legal++;
    bowler.legal++;
    if (conceded === 0) bowler.dots++;
  }

  // Runs actually run between the wickets decide who faces next.
  const ran = d.extraType === 'wide' ? d.extras - 1 : d.extraType === 'noball' ? d.runsBat : d.runsBat + d.extras;
  if (!d.boundary && ran % 2 === 1) [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];

  if (d.wicket) {
    inn.wickets++;
    over.wickets++;
    const credited = d.wicket.kind !== 'run out';
    if (credited) bowler.wickets++;
    const gone = inn.batters.find((b) => b.name === d.wicket!.player)!;
    gone.out = { kind: d.wicket.kind, bowler: credited ? d.bowler : null, fielder: d.wicket.fielder };
    inn.fow.push({ wicket: inn.wickets, runs: inn.runs, overs: oversText(inn.legal), player: gone.name, seq });
    inn.partnership = { runs: 0, balls: 0 };
    const next = TEAMS[inn.batting].players[inn.nextBatter];
    if (next && inn.wickets < 10) {
      inn.batters.push(newBatter(next.name));
      inn.nextBatter++;
      if (inn.striker === gone.name) inn.striker = next.name;
      else inn.nonStriker = next.name;
    }
  }

  inn.freeHit = d.extraType === 'noball' || (inn.freeHit && !legal);

  const overDone = legal && over.legal === 6;
  if (overDone) {
    if (over.conceded === 0) bowler.maidens++;
    [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
  }
  const chased = inn.target != null && inn.runs >= inn.target;
  const inningsDone = inn.wickets >= 10 || inn.legal >= g.meta.overs * 6 || chased;
  let gameDone = false;
  if (inningsDone) {
    inn.done = true;
    if (inn.no === 1) {
      const second = newInnings(g.meta, 2, inn.runs + 1);
      g.innings.push(second);
      g.current = second;
    } else {
      gameDone = true;
      g.result = resultOf(g);
    }
  }
  return { over: overDone || inningsDone, innings: inningsDone, game: gameDone };
}

export function resultOf(g: GameState): GameResult {
  const [a, b] = g.innings as [Innings, Innings];
  if (b.runs > a.runs) {
    const w = 10 - b.wickets;
    return { winner: b.batting, text: `${TEAMS[b.batting].name} won by ${w} wicket${w === 1 ? '' : 's'}` };
  }
  if (b.runs === a.runs) return { winner: null, text: 'Match tied' };
  const r = a.runs - b.runs;
  return { winner: a.batting, text: `${TEAMS[a.batting].name} won by ${r} run${r === 1 ? '' : 's'}` };
}

/** Rebuilds a whole game from its stored balls. */
export function replay(meta: GameMeta, balls: Ball[]): GameState {
  const g = newGame(meta);
  for (const b of balls) applyDelivery(g, b, b.seq);
  return g;
}

export const dismissal = (b: BatterLine) => {
  if (!b.out) return 'not out';
  const { kind, bowler, fielder } = b.out;
  if (kind === 'caught') return fielder === bowler ? `c & b ${bowler}` : `c ${fielder} b ${bowler}`;
  if (kind === 'stumped') return `st ${fielder} b ${bowler}`;
  if (kind === 'run out') return `run out (${fielder})`;
  return `${kind === 'lbw' ? 'lbw ' : ''}b ${bowler}`;
};

export const keeperOf = (team: TeamCode) => TEAMS[team].players.find((x) => x.role === 'keep')!.name;
export const isLeftHanded = (name: string) => playerInfo(name)?.hand === 'L';

/** A score the way fans write it: "142/6", or "115 all out" when the last wicket falls. */
export const tally = (x: { runs: number; wickets: number }) => (x.wickets >= 10 ? `${x.runs} all out` : `${x.runs}/${x.wickets}`);
