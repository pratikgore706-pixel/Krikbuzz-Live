/** The points table: two points for a win, one each for a tie, and then net run rate, the way a league counts it. */
import type { TeamCode } from './teams';

export interface Played { overs: number; winner?: TeamCode | null; scores: { team: TeamCode; runs: number; wickets: number; overs: string }[] }
export interface Standing { team: TeamCode; played: number; won: number; lost: number; tied: number; points: number; /** Runs scored an over, less runs given away an over. */ nrr: number; /** The latest results, oldest first. */ form: ('W' | 'L' | 'T')[] }

const ballsOf = (overs: string) => { const [o, b] = overs.split('.'); return Number(o) * 6 + Number(b ?? 0); };

/** `games` come newest first, as the list of finished matches does. */
export function pointsTable(games: Played[]): Standing[] {
  const sums = new Map<TeamCode, Standing & { scored: number; faced: number; given: number; bowled: number }>();
  const row = (team: TeamCode) => sums.get(team) ?? sums.set(team, { team, played: 0, won: 0, lost: 0, tied: 0, points: 0, nrr: 0, form: [], scored: 0, faced: 0, given: 0, bowled: 0 }).get(team)!;
  for (const g of games) {
    if (g.scores.length !== 2) continue;
    g.scores.forEach((mine, i) => {
      const r = row(mine.team), theirs = g.scores[1 - i]!, how = !g.winner ? 'T' : g.winner === mine.team ? 'W' : 'L';
      // A side that is all out is counted as having faced its full overs.
      const balls = (s: typeof mine) => (s.wickets === 10 ? g.overs * 6 : ballsOf(s.overs));
      r.played++; r.scored += mine.runs; r.faced += balls(mine); r.given += theirs.runs; r.bowled += balls(theirs);
      if (how === 'W') { r.won++; r.points += 2; } else if (how === 'T') { r.tied++; r.points++; } else r.lost++;
      if (r.form.length < 5) r.form.unshift(how);
    });
  }
  return [...sums.values()].map(({ scored, faced, given, bowled, ...r }) => ({ ...r, nrr: (faced ? (scored * 6) / faced : 0) - (bowled ? (given * 6) / bowled : 0) }))
    .sort((a, b) => b.points - a.points || b.nrr - a.nrr || a.team.localeCompare(b.team));
}
