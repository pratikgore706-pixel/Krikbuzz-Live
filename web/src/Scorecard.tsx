import { useState } from 'react';
import { TEAMS, surname } from '@shared/teams';
import { dismissal, oversText, oversPhrase, rate, type Innings, tally } from '@shared/engine';
import type { Ball } from '@shared/types';
import { openSheet, useShown } from './store';
import { Crest, Photo, teamVar } from './bits';
import { SummaryCard } from './LiveTab';

export function CardTab() {
  const { game, summaries } = useShown();
  const [pick, setPick] = useState<number | null>(null);
  if (!game) return null;
  const inn = game.innings[(pick ?? game.current.no) - 1] ?? game.current;
  const best = Math.max(30, ...inn.batters.map((b) => b.runs));
  const yet = TEAMS[inn.batting].players.filter((p) => !inn.batters.some((b) => b.name === p.name));
  return (
    <div className="card-tab">
      {game.innings.length > 1 && (
        <div className="seg wide" role="group" aria-label="Innings">
          {game.innings.map((i) => <button key={i.no} aria-pressed={i === inn} onClick={() => setPick(i.no)}><Crest code={i.batting} size={20} /> {TEAMS[i.batting].city} {tally(i)}</button>)}
        </div>
      )}
      {summaries.filter((s) => s.innings === inn.no).map((s) => <SummaryCard key={s.innings} s={s} />)}
      <section>
        <header className="side-head printed" data-team={inn.batting}><Crest code={inn.batting} size={38} /><h2>{TEAMS[inn.batting].name}<small>batting, {oversPhrase(inn.legal)}</small></h2><b>{tally(inn)}</b></header>
        <div className="scroll"><table>
          <thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th><abbr title="Strike rate">SR</abbr></th></tr></thead>
          <tbody>{inn.batters.map((b) => (
            <tr key={b.name} className={!b.out && !inn.done ? 'in' : ''}>
              <th scope="row"><div className="pl-row"><Photo name={b.name} team={inn.batting} size={36} /><div><button className="link" onClick={() => openSheet({ kind: 'player', name: b.name })}>{b.name}</button><small>{dismissal(b)}</small><i className="rbar" style={{ width: `${(b.runs / best) * 100}%`, background: teamVar(inn.batting) }} /></div></div></th>
              <td><b>{b.runs}</b></td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.balls ? Math.round((b.runs * 100) / b.balls) : '-'}</td>
            </tr>
          ))}</tbody>
          <tfoot>
            <tr><th scope="row">Extras<small>{inn.extras.wide} wd, {inn.extras.noball} nb, {inn.extras.bye} b, {inn.extras.legbye} lb</small></th><td><b>{inn.extras.total}</b></td><td colSpan={4} /></tr>
            <tr><th scope="row">Total<small>run rate {rate(inn.runs, inn.legal).toFixed(2)}</small></th><td><b>{tally(inn)}</b></td><td colSpan={4} /></tr>
          </tfoot>
        </table></div>
        {yet.length > 0 && <p className="yet"><b>{inn.done ? 'Did not bat' : 'Yet to bat'}</b> {yet.map((p) => p.name).join(', ')}</p>}
      </section>
      {inn.bowlers.length > 0 && <section>
        <header className="side-head printed" data-team={inn.bowling}><Crest code={inn.bowling} size={38} /><h2>{TEAMS[inn.bowling].name}<small>bowling</small></h2><b>{inn.wickets}<small> wicket{inn.wickets === 1 ? '' : 's'}</small></b></header>
        <div className="scroll"><table>
          <thead><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th><abbr title="Runs per over">Econ</abbr></th></tr></thead>
          <tbody>{inn.bowlers.map((b) => (
            <tr key={b.name}><th scope="row"><div className="pl-row"><Photo name={b.name} team={inn.bowling} size={36} /><div><button className="link" onClick={() => openSheet({ kind: 'player', name: b.name })}>{b.name}</button><small>{b.dots} dot ball{b.dots === 1 ? '' : 's'}</small></div></div></th><td>{oversText(b.legal)}</td><td>{b.maidens}</td><td>{b.runs}</td><td><b>{b.wickets}</b></td><td>{rate(b.runs, b.legal).toFixed(1)}</td></tr>
          ))}</tbody>
        </table></div>
      </section>}
      {inn.fow.length > 0 && <section>
        <h2>Fall of wickets</h2>
        <ol className="fow">{inn.fow.map((f) => <li key={f.seq}><b>{f.runs}/{f.wicket}</b> {surname(f.player)} <small>{f.overs} ov</small></li>)}</ol>
      </section>}
      <section>
        <h2>About this match</h2>
        <dl className="about"><div><dt>Ground</dt><dd>{game.meta.venue}</dd></div><div><dt>Toss</dt><dd>{TEAMS[game.meta.toss.winner].name} won it and chose to {game.meta.toss.elected}</dd></div><div><dt>Length</dt><dd>{game.meta.overs} overs for each side</dd></div></dl>
      </section>
    </div>
  );
}

// ---------- charts ----------
const W = 340, H = 168, L = 28, R = 58, T = 10, B = 22;

/** Runs as they built up, ball by ball, one line for each side. */
export function RunsChart() {
  const { game, balls } = useShown();
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  if (!game || balls.length < 2) return null;
  const max = game.meta.overs * 6;
  const lines = game.innings.map((inn) => {
    const pts: { x: number; y: number; out: boolean }[] = [{ x: 0, y: 0, out: false }];
    for (const b of balls) if (b.innings === inn.no) pts.push({ x: b.score.legalBalls, y: b.score.runs, out: !!b.wicket });
    return { inn, pts };
  }).filter((l) => l.pts.length > 1);
  const top = Math.max(60, ...lines.map((l) => l.inn.runs), (game.current.target ?? 0)), step = top > 160 ? 50 : top > 80 ? 40 : 20, ceil = Math.ceil(top / step) * step;
  const X = (v: number) => L + (v / max) * (W - L - R), Y = (v: number) => H - B - (v / ceil) * (H - T - B);
  const ends = lines.map((l) => ({ l, y: Y(l.inn.runs) }));
  // Two end labels closer than a line of text are nudged apart.
  if (ends.length === 2 && Math.abs(ends[0]!.y - ends[1]!.y) < 13) { const hi = ends[0]!.y < ends[1]!.y ? 0 : 1, mid = (ends[0]!.y + ends[1]!.y) / 2; ends[hi]!.y = mid - 7; ends[1 - hi]!.y = mid + 7; }
  const read = (inn: Innings, ball: number) => { const p = lines.find((l) => l.inn === inn)!.pts.filter((q) => q.x <= ball).at(-1)!; const done = ball <= inn.legal; return done ? p.y : null; };
  const move = (clientX: number, el: SVGSVGElement) => { const r = el.getBoundingClientRect(); setAt(Math.round(Math.min(max, Math.max(0, (((clientX - r.left) / r.width) * W - L) / (W - L - R) * max)))); };
  return (
    <>
      {table ? (
        <div className="scroll"><table><thead><tr><th>Over</th>{game.innings.map((i) => <th key={i.no}>{TEAMS[i.batting].city}</th>)}</tr></thead>
          <tbody>{Array.from({ length: Math.max(...game.innings.map((i) => i.overs.length)) }, (_, k) => <tr key={k}><th scope="row">{k + 1}</th>{game.innings.map((i) => { const o = i.overs[k]; return <td key={i.no}>{o ? `${o.runs}${o.wickets ? `, ${o.wickets}w` : ''}` : '-'}</td>; })}</tr>)}</tbody></table></div>
      ) : (
        <div className="plot">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={lines.map((l) => `${TEAMS[l.inn.batting].name} ${l.inn.runs} runs in ${oversPhrase(l.inn.legal)}`).join('. ')}
            onPointerMove={(e) => move(e.clientX, e.currentTarget)} onPointerDown={(e) => move(e.clientX, e.currentTarget)} onPointerLeave={() => setAt(null)}>
            {Array.from({ length: ceil / step + 1 }, (_, i) => i * step).map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className="grid" /><text x={L - 6} y={Y(v) + 3.5} textAnchor="end">{v}</text></g>)}
            {[5, 10, 15, 20].map((o) => <text key={o} x={X(o * 6)} y={H - 7} textAnchor="middle">{o}</text>)}
            <text x={L} y={H - 7} textAnchor="middle">0</text>
            {game.current.target && <line x1={L} x2={W - R} y1={Y(game.current.target)} y2={Y(game.current.target)} className="target" />}
            {at != null && <line x1={X(at)} x2={X(at)} y1={T} y2={H - B} className="cross" />}
            {lines.map((l) => <path key={l.inn.no} d={l.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('')} fill="none" stroke={teamVar(l.inn.batting)} strokeWidth="2" strokeLinejoin="round" />)}
            {lines.flatMap((l) => l.pts.filter((p) => p.out).map((p, i) => <circle key={`${l.inn.no}${i}`} cx={X(p.x)} cy={Y(p.y)} r="4" fill={teamVar(l.inn.batting)} className="dot" />))}
            {ends.map(({ l, y }) => <text key={l.inn.no} x={X(l.inn.legal) + 7 > W - R + 4 ? W - R + 5 : X(l.inn.legal) + 8} y={y + 4} className="end">{TEAMS[l.inn.batting].city}</text>)}
          </svg>
          {at != null && <div className="tip" style={{ left: `${(X(at) / W) * 100}%` }}><small>After {oversPhrase(at)}</small>{game.innings.filter((i) => i.overs.length).map((i) => <span key={i.no}><i style={{ background: teamVar(i.batting) }} />{TEAMS[i.batting].city} <b>{read(i, at) ?? 'not yet'}</b></span>)}</div>}
          <p className="legend">{lines.map((l) => <span key={l.inn.no}><i style={{ background: teamVar(l.inn.batting) }} />{TEAMS[l.inn.batting].name}</span>)}<span><i className="w" />Wicket</span></p>
        </div>
      )}
      <button className="link" onClick={() => setTable(!table)} aria-expanded={table}>{table ? 'Show as a chart' : 'Show as a table'}</button>
    </>
  );
}

export const ballsOf = (balls: Ball[], seqs: number[]) => { const s = new Set(seqs); return balls.filter((b) => s.has(b.seq)); };
