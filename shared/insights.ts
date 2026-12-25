/**
 * Things worth noticing in a match, worked out from its balls: who changed it, which balls
 * turned it, and what is quietly happening now. Used by the Insights screen and by "Ask the match".
 * Every finding carries the balls it came from, so a fan can check it.
 */
import { TEAMS, surname, type TeamCode } from './teams.ts';
import { oversText, rate, scoreOf, tally, type GameState, type Innings } from './engine.ts';
import type { Ball } from './types.ts';

export interface Swing { ball: Ball; /** Points the batting side's chance of winning moved. */ by: number; before: number; after: number }

/** How far each ball moved the match, for the side that was batting. The first ball has nothing to compare with. */
export function swings(balls: Ball[]): Swing[] {
  return balls.map((ball, i) => {
    const after = ball.winChance[ball.battingTeam] ?? 50, last = balls[i - 1], before = last?.winChance[ball.battingTeam] ?? after;
    return { ball, by: after - before, before, after };
  });
}

/** The balls that moved the match most, in the order they happened. */
export const turningPoints = (balls: Ball[], n = 3) =>
  swings(balls).filter((s) => Math.abs(s.by) >= 4 && !s.ball.ends.game).sort((a, b) => Math.abs(b.by) - Math.abs(a.by)).slice(0, n).sort((a, b) => a.ball.seq - b.ball.seq);

export interface Impact { name: string; team: TeamCode; points: number; bat: number; bowl: number; seqs: number[] }

/**
 * How many points each player moved their own side's chance of winning. A ball that helps the
 * batting side counts for the batter and against the bowler. Extras are the bowler's alone.
 */
export function impact(balls: Ball[]): Impact[] {
  const all = new Map<string, Impact>();
  const add = (name: string, team: TeamCode, k: 'bat' | 'bowl', by: number, seq: number) => {
    const p = all.get(name) ?? { name, team, points: 0, bat: 0, bowl: 0, seqs: [] };
    p[k] += by; p.points += by; p.seqs.push(seq); all.set(name, p);
  };
  for (const { ball: b, by } of swings(balls)) {
    const extra = b.extraType === 'wide' || b.extraType === 'bye' || b.extraType === 'legbye';
    if (!extra) add(b.wicket?.player ?? b.striker, b.battingTeam, 'bat', by, b.seq);
    if (b.wicket?.kind !== 'run out') add(b.bowler, b.bowlingTeam, 'bowl', -by, b.seq);
  }
  return [...all.values()].map((p) => ({ ...p, points: Math.round(p.points), bat: Math.round(p.bat), bowl: Math.round(p.bowl) })).sort((a, b) => b.points - a.points);
}

/** The score at the same stage of the other innings. */
export function sameStage(inn: Innings, first: Innings, balls: Ball[]) {
  const then = balls.filter((b) => b.innings === first.no && b.score.legalBalls <= inn.legal);
  const s = then.at(-1)?.score;
  return s ? { runs: s.runs, wickets: s.wickets, seqs: then.map((b) => b.seq) } : null;
}

export interface Insight {
  id: string;
  title: string;
  /** For someone who follows cricket. */
  text: string;
  /** For someone who does not. Says what the thing means. */
  simple: string;
  seqs: number[];
  /** A question "Ask the match" can answer, to dig further. */
  ask: string;
  weight: number;
}
const s = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function insights(g: GameState, all: Ball[]): Insight[] {
  const out: Insight[] = [], inn = g.current.legal || g.innings.length === 1 ? g.current : g.innings[0]!;
  const balls = all.filter((b) => b.innings === inn.no);
  if (!balls.length) return out;
  const legal = balls.filter((b) => b.legal), bat = TEAMS[inn.batting].city, bowl = TEAMS[inn.bowling].city, live = !inn.done;
  const seqs = (l: Ball[]) => l.map((b) => b.seq);

  if (inn.no === 2 && live && inn.legal >= 6) {
    const then = sameStage(inn, g.innings[0]!, all);
    if (then) {
      const d = inn.runs - then.runs, way = d === 0 ? 'level with' : d > 0 ? 'ahead of' : 'behind', by = d ? `${s(Math.abs(d), 'run')} ` : '';
      out.push({ id: 'stage', weight: 9, title: `${bat} are ${by}${way} ${bowl}'s pace`, text: `After ${oversText(inn.legal)} overs ${bat} have ${tally(inn)}. ${bowl} had ${then.runs}/${then.wickets} at the same point.`, simple: `Both teams get ${g.meta.overs} overs. At this same point of their turn, ${bowl} had ${s(then.runs, 'run')}. ${bat} have ${inn.runs}.`, seqs: seqs(balls), ask: 'What do they need to win?' });
    }
  }
  const sc = scoreOf(inn, g.meta.overs);
  if (sc.requiredRate != null && live && inn.legal >= 12 && sc.ballsLeft) {
    const ago = legal.at(-13)?.score.requiredRate, now = sc.requiredRate;
    if (ago && Math.abs(now - ago) >= 0.6) out.push({ id: 'rate', weight: 8, title: now > ago ? 'The chase is getting harder' : 'The chase is getting easier', text: `${bat} need ${now} an over. Two overs ago it was ${ago}.`, simple: `To win, ${bat} must now score about ${Math.ceil(now)} runs in each over that is left. Two overs ago it was about ${Math.ceil(ago)}.`, seqs: seqs(legal.slice(-12)), ask: 'What is the required run rate?' });
  }

  if (live) for (const name of [inn.striker, inn.nonStriker]) {
    const b = inn.batters.find((x) => x.name === name)!, mark = b.runs >= 88 && b.runs < 100 ? 100 : b.runs >= 40 && b.runs < 50 ? 50 : 0, faced = balls.filter((x) => x.striker === name && x.extraType !== 'wide');
    if (mark) out.push({ id: `near.${name}`, weight: mark === 100 ? 11 : 10, title: `${surname(name)} is ${s(mark - b.runs, 'run')} from ${mark}`, text: `${surname(name)} has ${b.runs} off ${s(b.balls, 'ball')}, with ${s(b.fours, 'four')} and ${b.sixes === 1 ? '1 six' : `${b.sixes} sixes`}.`, simple: `When one batter alone reaches ${mark} runs the whole crowd stands up. It is the score every batter wants.`, seqs: seqs(faced), ask: `How is ${surname(name)} doing?` });
    else if (b.balls >= 10 && (b.runs * 100) / b.balls >= 170) out.push({ id: `fast.${name}`, weight: 6, title: `${surname(name)} is scoring very fast`, text: `${b.runs} off ${b.balls} balls, a strike rate of ${Math.round((b.runs * 100) / b.balls)}.`, simple: `${surname(name)} makes about ${(b.runs / b.balls).toFixed(1)} runs from every ball. The team makes ${(inn.runs / Math.max(1, inn.legal)).toFixed(1)}.`, seqs: seqs(faced), ask: `How is ${surname(name)} doing?` });
  }
  if (live && inn.partnership.runs >= 30) {
    const since = balls.filter((b) => b.seq > (inn.fow.at(-1)?.seq ?? 0));
    out.push({ id: 'stand', weight: inn.partnership.runs >= 50 ? 8 : 5, title: `${inn.partnership.runs} runs together`, text: `${surname(inn.striker)} and ${surname(inn.nonStriker)} have added ${inn.partnership.runs} off ${s(inn.partnership.balls, 'ball')} without a wicket.`, simple: `Batters play in pairs. This pair has stayed in for ${s(inn.partnership.balls, 'ball')}, and ${bowl} badly want to split them.`, seqs: seqs(since), ask: 'What is the current partnership?' });
  }
  if (live && legal.length >= 18) {
    let dry = 0;
    for (let i = balls.length - 1; i >= 0 && !(balls[i]!.boundary && balls[i]!.runsBat >= 4); i--) if (balls[i]!.legal) dry++;
    if (dry >= 11) out.push({ id: 'dry', weight: 7, title: `No four or six for ${dry} balls`, text: `${bowl} have cut off the boundaries. The last ${dry} balls went without one.`, simple: `A four or a six is the quick way to score. ${bat} have not hit one for ${dry} balls, so pressure is building.`, seqs: seqs(legal.slice(-dry)), ask: 'How many fours have been hit?' });
    const late = legal.slice(-12), runs = balls.filter((b) => b.seq >= late[0]!.seq).reduce((n, b) => n + b.runs, 0), usual = (inn.runs / inn.legal) * 12;
    if (runs >= 24 && runs > usual * 1.35) out.push({ id: 'surge', weight: 8, title: `${runs} runs in the last 2 overs`, text: `${bat} have sped up. Their average is ${Math.round(usual)} in two overs.`, simple: `${bat} usually make about ${Math.round(usual)} runs in two overs. They just made ${runs}.`, seqs: seqs(balls.filter((b) => b.seq >= late[0]!.seq)), ask: 'What happened in the last 2 overs?' });
  }
  const tight = inn.bowlers.filter((b) => b.legal >= 12).sort((a, b) => a.runs / a.legal - b.runs / b.legal)[0];
  if (tight && rate(tight.runs, tight.legal) < rate(inn.runs, inn.legal) - 1.5) out.push({ id: `tight.${tight.name}`, weight: 5, title: `${surname(tight.name)} is hard to hit`, text: `Only ${rate(tight.runs, tight.legal).toFixed(1)} an over from ${surname(tight.name)}. ${bat} score ${rate(inn.runs, inn.legal).toFixed(1)} an over overall.`, simple: `A bowler tries to give away few runs. ${surname(tight.name)} has given ${tight.runs} in ${oversText(tight.legal)} overs, the fewest per over in the team.`, seqs: seqs(balls.filter((b) => b.bowler === tight.name)), ask: `How is ${surname(tight.name)} doing?` });

  const big = turningPoints(all, 1)[0];
  if (big) {
    const b = big.ball, side = TEAMS[b.battingTeam].city, what = b.wicket ? `the wicket of ${surname(b.wicket.player)}` : b.runsBat === 6 ? `${surname(b.striker)}'s six` : b.runsBat === 4 ? `${surname(b.striker)}'s four` : `one ball from ${surname(b.bowler)}`;
    out.push({ id: `turn.${b.seq}`, weight: 4, title: `The ball that changed most: ${what}`, text: `${side}'s chance of winning went from ${big.before}% to ${big.after}% in over ${b.over}.`, simple: `Before this ball ${side} would win about ${big.before} matches out of 100 from there. After it, ${big.after}.`, seqs: [b.seq], ask: 'Who is likely to win?' });
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, 6);
}
