/** Six balls for the front page to use before the very first match has produced its own. */
import type { Ball, Delivery } from '@shared/types';

const base = { extras: 0, extraType: null, wicket: null, boundary: null, bowler: 'Imran Lohar', speed: 132, length: 'good length' } as const;
const list: (Delivery & { striker?: string })[] = [
  { ...base, runsBat: 4, boundary: 4, shot: { name: 'cover drive', angle: -62, distance: 72, aerial: false } },
  { ...base, runsBat: 0, shot: { name: 'defence', angle: 8, distance: 5, aerial: false } },
  { ...base, runsBat: 1, shot: { name: 'flick', angle: 70, distance: 42, aerial: false } },
  { ...base, runsBat: 0, wicket: { kind: 'caught', player: 'Veer Shekhawat', fielder: null }, shot: { name: 'pull', angle: 96, distance: 40, aerial: true } },
  { ...base, runsBat: 2, shot: { name: 'drive', angle: -24, distance: 55, aerial: false } },
  { ...base, runsBat: 6, boundary: 6, shot: { name: 'slog', angle: 28, distance: 91, aerial: true } },
];
let runs = 0;
export const SAMPLE: Ball[] = list.map((d, i) => {
  runs += d.runsBat;
  return {
    ...d, type: 'ball', matchId: 'sample', seq: -6 + i, game: -1, innings: 1, over: 1, ball: i + 1, legal: true, freeHit: false, runs: d.runsBat,
    striker: 'Veer Shekhawat', nonStriker: 'Aditya Rathore', battingTeam: 'JAI', bowlingTeam: 'KOL',
    score: { runs, wickets: i > 2 ? 1 : 0, legalBalls: i + 1, overs: `0.${i + 1}`, runRate: 0, target: null, need: null, ballsLeft: 119 - i, requiredRate: null },
    winChance: { JAI: 50, KOL: 50 }, commentary: { text: '', source: 'template' }, ends: { over: i === 5, innings: false, game: false }, ts: 0,
  } satisfies Ball;
});
