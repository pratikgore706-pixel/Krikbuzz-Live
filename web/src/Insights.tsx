/** What the numbers are saying: what is happening now, how the match has moved, and who moved it. */
import { useMemo, useState, type ReactNode } from 'react';
import { TEAMS, surname, type TeamCode } from '@shared/teams';
import { oversPhrase, type Innings } from '@shared/engine';
import { impact, insights, turningPoints, type Insight } from '@shared/insights';
import type { Ball } from '@shared/types';
import { askMatch, isWide, openSheet, remember, set, useShown, useStore } from './store';
import { BallMark, Icon, Photo, ballWords, teamVar } from './bits';
import { Facts } from './LiveTab';
import { RunsChart } from './Scorecard';

export const askNow = (q: string) => { set({ tab: 'ask' }); if (!isWide()) scrollTo(0, 0); void askMatch(q); };

/** The switch between plain words and cricket words. It is remembered on this device. */
function Plain() {
  const simple = useStore((s) => s.simple);
  const pick = (v: boolean) => { set({ simple: v }); remember('simple', v ? 'yes' : 'no'); };
  return (
    <div className="seg" role="group" aria-label="How to explain it">
      <button aria-pressed={!simple} onClick={() => pick(false)}>I know cricket</button>
      <button aria-pressed={simple} onClick={() => pick(true)}>I'm new to it</button>
    </div>
  );
}
function Card({ x, team }: { x: Insight; team?: TeamCode }) {
  const simple = useStore((s) => s.simple);
  return (
    <li className={`insight ${team ? 'printed' : ''}`} data-team={team}><h3>{x.title}</h3><p>{simple ? x.simple : x.text}</p>
      <div><button className="chip" onClick={() => openSheet({ kind: 'proof', title: x.title, how: x.text, seqs: x.seqs })}>See the ball{x.seqs.length > 1 ? 's' : ''}</button>
        <button className="chip" onClick={() => askNow(x.ask)}><Icon name="ask" size={17} />{x.ask}</button></div></li>
  );
}
const useInsights = () => { const { game, balls } = useShown(); return useMemo(() => (game ? insights(game, balls) : []), [game, balls]); };

/** The single most interesting thing right now, for the commentary screen. */
export function TopInsight() {
  const x = useInsights()[0], simple = useStore((s) => s.simple);
  if (!x) return null;
  return (
    <button className="nudge" onClick={() => { set({ tab: 'insights' }); if (!isWide()) scrollTo(0, 0); }}>
      <Icon name="insights" size={24} /><span><b>{x.title}</b><small>{simple ? x.simple : x.text}</small></span><Icon name="next" size={18} />
    </button>
  );
}

export function InsightsTab() {
  const { game, balls } = useShown(), list = useInsights();
  if (!game) return null;
  return (
    <div className="insights-tab">
      <div className="col"><section className="notice-list">
        <div className="head"><h2>What to notice</h2><Plain /></div>
        {list.length ? <ul>{list.slice(0, 4).map((x, i) => <Card key={x.id} x={x} team={i ? undefined : game.current.batting} />)}</ul> : <p className="empty">Insights appear after an over or two.</p>}
      </section><Facts inn={game.current} /></div>
      <div className="col"><Charts /><Changers balls={balls} /></div>
    </div>
  );
}

// ---------- who changed the match ----------
function Changers({ balls }: { balls: Ball[] }) {
  const list = useMemo(() => impact(balls).filter((p) => p.points > 0).slice(0, 5), [balls]);
  if (!list.length) return null;
  const top = Math.max(10, list[0]!.points);
  return (
    <section className="changers">
      <h2>Who changed the match</h2>
      <p className="hint">Points each player added to their own team's chance of winning, counted on every ball they faced or bowled.</p>
      <ol>{list.map((p) => (
        <li key={p.name}><button onClick={() => openSheet({ kind: 'player', name: p.name })}>
          <Photo name={p.name} team={p.team} size={38} />
          <span><b>{surname(p.name)}</b><small>{TEAMS[p.team].city}, {p.bat > 0 && p.bowl > 0 ? 'with bat and ball' : p.bat > p.bowl ? 'with the bat' : 'with the ball'}</small><i style={{ width: `${(p.points / top) * 100}%`, background: teamVar(p.team) }} /></span>
          <strong>+{p.points}</strong>
        </button></li>
      ))}</ol>
    </section>
  );
}

// ---------- charts ----------
const VIEWS = { win: 'Win chance', runs: 'Runs', overs: 'Overs', balls: 'Every ball' } as const;
type ViewId = keyof typeof VIEWS;

function Charts() {
  const { balls } = useShown();
  const [view, setView] = useState<ViewId>('win');
  if (balls.length < 2) return null;
  return (
    <section className="chart">
      <h2>How the match has gone</h2>
      <div className="seg fit" role="group" aria-label="Choose a chart">{(Object.keys(VIEWS) as ViewId[]).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{VIEWS[v]}</button>)}</div>
      {view === 'win' ? <WinChart /> : view === 'runs' ? <RunsChart /> : view === 'overs' ? <OverBars /> : <BallMap />}
    </section>
  );
}

const W = 360, H = 176, L = 30, R = 8, T = 10, B = 22;
/** Turns a pointer position into chart units. */
const at = (x: number, el: SVGSVGElement) => { const r = el.getBoundingClientRect(); return ((x - r.left) / r.width) * W; };

/** One line. Above the middle one side is ahead, below it the other. */
function WinChart() {
  const { balls, game } = useShown();
  const [pick, setPick] = useState<number | null>(null);
  const turns = useMemo(() => turningPoints(balls), [balls]);
  if (!game) return null;
  const [up, down] = game.meta.teams, n = Math.max(balls.length - 1, 60), v = (b: Ball) => b.winChance[up] ?? 50;
  const X = (i: number) => L + (i / n) * (W - L - R), Y = (p: number) => T + (1 - p / 100) * (H - T - B), mid = Y(50);
  const line = balls.map((b, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v(b)).toFixed(1)}`).join(''), end = balls.length - 1;
  const area = `${line}L${X(end).toFixed(1)} ${mid}L${X(0)} ${mid}Z`, split = balls.findIndex((b) => b.innings === 2);
  const sel = pick == null ? null : balls[Math.min(end, Math.max(0, pick))]!;
  const move = (e: { clientX: number; currentTarget: SVGSVGElement }) => setPick(Math.round(((at(e.clientX, e.currentTarget) - L) / (W - L - R)) * n));
  return (
    <>
      <div className="plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Chance of winning over time. ${TEAMS[up].name} now ${v(balls[end]!)}%, ${TEAMS[down].name} ${100 - v(balls[end]!)}%.`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setPick(null)}>
          <defs><clipPath id="wu"><rect x="0" y="0" width={W} height={mid} /></clipPath><clipPath id="wd"><rect x="0" y={mid} width={W} height={H - mid} /></clipPath></defs>
          {[0, 50, 100].map((p) => <g key={p}><line x1={L} x2={W - R} y1={Y(p)} y2={Y(p)} className="grid" /><text x={L - 5} y={Y(p) + 3.5} textAnchor="end">{p === 50 ? '50%' : '100%'}</text></g>)}
          {[[up, 'wu'], [down, 'wd']].map(([t, c]) => <g key={c} clipPath={`url(#${c})`}><path d={area} fill={teamVar(t as typeof up)} opacity=".28" /><path d={line} fill="none" stroke={teamVar(t as typeof up)} strokeWidth="2" strokeLinejoin="round" /></g>)}
          {split > 0 && <><line x1={X(split)} x2={X(split)} y1={T} y2={H - B} className="target" /><text x={X(split)} y={H - 7} textAnchor="middle">second innings</text></>}
          {split !== 0 && <text x={L} y={H - 7}>first innings</text>}
          {turns.map((t, i) => { const k = balls.indexOf(t.ball); return <g key={t.ball.seq}><circle cx={X(k)} cy={Y(v(t.ball))} r="8" className="turn" /><text x={X(k)} y={Y(v(t.ball)) + 3.8} textAnchor="middle" className="turn-n">{i + 1}</text></g>; })}
          {sel && <><line x1={X(balls.indexOf(sel))} x2={X(balls.indexOf(sel))} y1={T} y2={H - B} className="cross" /><circle cx={X(balls.indexOf(sel))} cy={Y(v(sel))} r="4" className="spot" /></>}
        </svg>
        {sel && <div className="tip" style={{ left: `${Math.min(82, Math.max(18, (X(balls.indexOf(sel)) / W) * 100))}%` }}><small>{TEAMS[sel.battingTeam].city} {sel.score.runs}/{sel.score.wickets}, over {sel.over}</small><span><i style={{ background: teamVar(up) }} />{TEAMS[up].city} <b>{v(sel)}%</b></span><span><i style={{ background: teamVar(down) }} />{TEAMS[down].city} <b>{100 - v(sel)}%</b></span></div>}
      </div>
      <p className="legend"><span><i style={{ background: teamVar(up) }} />{TEAMS[up].city} ahead, above the middle</span><span><i style={{ background: teamVar(down) }} />{TEAMS[down].city} ahead, below it</span></p>
      {turns.length > 0 && <><h3>The balls that turned it</h3><ol className="turns">{turns.map((t) => (
        <li key={t.ball.seq}><BallMark ball={t.ball} /><span>Over {t.ball.over}: {t.ball.wicket ? `${surname(t.ball.wicket.player)} out` : `${surname(t.ball.striker)}, ${ballWords(t.ball)}`}<small>{TEAMS[t.ball.battingTeam].city} went from {t.before}% to {t.after}%</small></span>
          <button className="chip" onClick={() => openSheet({ kind: 'whatif', seq: t.ball.seq })}><Icon name="fork" size={17} />What if?</button></li>
      ))}</ol></>}
    </>
  );
}

/** Which innings the chart is about. */
function Sides({ pick, onPick }: { pick: Innings; onPick: (n: number) => void }) {
  const { game } = useShown(), list = game!.innings.filter((i) => i.overs.length);
  return list.length < 2 ? <p className="hint">{TEAMS[pick.batting].name}</p> : (
    <div className="seg fit" role="group" aria-label="Innings">{list.map((i) => <button key={i.no} aria-pressed={i === pick} onClick={() => onPick(i.no)}>{TEAMS[i.batting].city}</button>)}</div>
  );
}
const useSide = () => { const { game } = useShown(), [no, setNo] = useState<number | null>(null), played = game!.innings.filter((i) => i.overs.length); return [played.find((i) => i.no === no) ?? played.at(-1)!, setNo] as const; };
const overProof = (inn: Innings, over: number) => { const o = inn.overs.find((x) => x.over === over); if (o) openSheet({ kind: 'proof', title: `runs in over ${over}`, value: String(o.runs), how: `${o.bowler} bowled it to ${TEAMS[inn.batting].name}.`, seqs: o.seqs }); };

function OverBars() {
  const { game } = useShown(), [inn, setNo] = useSide(), max = game!.meta.overs, [hot, setHot] = useState<number | null>(null);
  const top = Math.max(12, ...inn.overs.map((o) => o.runs)), step = top > 18 ? 10 : 6, ceil = Math.ceil(top / step) * step, w = (W - L - R) / max;
  const Y = (v: number) => T + 8 + (1 - v / ceil) * (H - T - 8 - B), sel = inn.overs.find((o) => o.over === hot);
  const over = (e: { clientX: number; currentTarget: SVGSVGElement }) => Math.floor((at(e.clientX, e.currentTarget) - L) / w) + 1;
  return (
    <>
      <Sides pick={inn} onPick={setNo} />
      <div className="plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Runs in each over. ${inn.overs.map((o) => `Over ${o.over}: ${o.runs}`).join(', ')}`} onPointerMove={(e) => setHot(over(e))} onPointerLeave={() => setHot(null)} onClick={(e) => overProof(inn, over(e))}>
          {Array.from({ length: ceil / step + 1 }, (_, i) => i * step).map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className="grid" /><text x={L - 5} y={Y(v) + 3.5} textAnchor="end">{v}</text></g>)}
          {inn.overs.map((o) => { const x = L + (o.over - 1) * w + 1, y = Y(o.runs), h = Y(0) - y; return <g key={o.over} opacity={hot && hot !== o.over ? 0.55 : 1}>{h > 0 && <path d={`M${x} ${Y(0)}V${y + Math.min(4, h)}Q${x} ${y} ${x + Math.min(4, w / 2 - 1)} ${y}H${x + w - 2 - Math.min(4, w / 2 - 1)}Q${x + w - 2} ${y} ${x + w - 2} ${y + Math.min(4, h)}V${Y(0)}Z`} fill={teamVar(inn.batting)} />}{Array.from({ length: o.wickets }, (_, k) => <circle key={k} cx={x + w / 2 - 1} cy={y - 7 - k * 9} r="3.6" className="wk" />)}</g>; })}
          {[1, 5, 10, 15, 20].filter((o) => o <= max).map((o) => <text key={o} x={L + (o - 0.5) * w} y={H - 7} textAnchor="middle">{o}</text>)}
        </svg>
        {sel && <div className="tip" style={{ left: `${Math.min(80, Math.max(20, ((L + (sel.over - 0.5) * w) / W) * 100))}%` }}><small>Over {sel.over}, {surname(sel.bowler)}</small><span><b>{sel.runs}</b> run{sel.runs === 1 ? '' : 's'}{sel.wickets ? `, ${sel.wickets} wicket${sel.wickets > 1 ? 's' : ''}` : ''}</span></div>}
      </div>
      <p className="legend"><span><i style={{ background: teamVar(inn.batting) }} />Runs in the over</span><span><i className="w red" />Wicket</span><span>Tap a bar to see its balls</span></p>
    </>
  );
}

/** Every ball of an innings on one page. Rows are overs. */
function BallMap(): ReactNode {
  const { balls } = useShown(), [inn, setNo] = useSide();
  const by = useMemo(() => { const m = new Map<number, Ball[]>(); for (const b of balls) if (b.innings === inn.no) m.set(b.over, [...(m.get(b.over) ?? []), b]); return m; }, [balls, inn.no]);
  return (
    <>
      <Sides pick={inn} onPick={setNo} />
      <ol className="ballmap">{inn.overs.map((o) => <li key={o.over}><button onClick={() => overProof(inn, o.over)} aria-label={`Over ${o.over}, ${o.runs} runs, bowled by ${o.bowler}`}><span>{o.over}</span><span className="marks">{by.get(o.over)?.map((b) => <BallMark key={b.seq} ball={b} />)}</span><b>{o.runs}</b></button></li>)}</ol>
      <p className="legend"><span>One row is one over. The number on the right is its runs. After {oversPhrase(inn.legal)}.</span></p>
    </>
  );
}
