import { describe, expect, it } from 'vitest';
import { pointsTable, type Played } from '../shared/table';

const game = (a: [string, number, number, string], b: [string, number, number, string], winner: string | null): Played => ({ overs: 20, winner: winner as Played['winner'], scores: [a, b].map(([team, runs, wickets, overs]) => ({ team, runs, wickets, overs })) as Played['scores'] });

describe('points table', () => {
  it('gives two points for a win and counts net run rate from the overs really faced', () => {
    const t = pointsTable([game(['JAI', 160, 5, '20'], ['KOC', 161, 4, '16'], 'KOC')]);
    expect(t.map((r) => [r.team, r.played, r.won, r.lost, r.points])).toEqual([['KOC', 1, 1, 0, 2], ['JAI', 1, 0, 1, 0]]);
    expect(t[0]!.nrr).toBeCloseTo(161 / 16 - 8, 6);
    expect(t[1]!.nrr).toBeCloseTo(8 - 161 / 16, 6);
  });
  it('counts a side that is all out as having faced all its overs', () => {
    const t = pointsTable([game(['JAI', 180, 6, '20'], ['KOC', 90, 10, '12.3'], 'JAI')]);
    expect(t[0]!.nrr).toBeCloseTo(9 - 4.5, 6);
  });
  it('shares the points of a tie, and splits level sides by run rate', () => {
    const t = pointsTable([game(['JAI', 150, 5, '20'], ['KOC', 150, 7, '20'], null), game(['KOL', 200, 5, '20'], ['LKO', 120, 5, '20'], null)]);
    expect(t.map((r) => [r.team, r.points, r.tied])).toEqual([['KOL', 1, 1], ['JAI', 1, 1], ['KOC', 1, 1], ['LKO', 1, 1]]);
  });
  it('keeps the last five results, oldest first', () => {
    const newestFirst = ['JAI', 'KOC', 'KOC', 'JAI', 'JAI', 'KOC'].map((w) => game(['JAI', 100, 5, '20'], ['KOC', 100, 5, '20'], w));
    expect(pointsTable(newestFirst).find((r) => r.team === 'JAI')!.form).toEqual(['W', 'W', 'L', 'L', 'W']);
  });
  it('leaves out a match with only one innings', () => expect(pointsTable([{ overs: 20, scores: [{ team: 'JAI', runs: 10, wickets: 0, overs: '2' }] }])).toEqual([]));
});
