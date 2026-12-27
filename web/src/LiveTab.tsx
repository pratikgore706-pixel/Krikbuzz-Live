import { memo, useMemo, useState, type CSSProperties } from 'react';
import { TEAMS, surname, type TeamCode } from '@shared/teams';
import { lineFor } from '@shared/commentary';
import type { Innings } from '@shared/engine';
import { oversPhrase, scoreOf } from '@shared/engine';
import type { Ball, Lang } from '@shared/types';
import { go, isWide, openSheet, playFromStart, playReplay, rewindTo, set, useShown, useStore, type Summary } from './store';
import { BallMark, Crest, GroundMap, Icon, Logo, Photo, ballKind } from './bits';
import { QuickPredict } from './Predict';
import { Spark } from './Ask';
import { TurnCard } from './Turn';
import { TopInsight } from './Insights';
import { forecast, liteOf } from '@shared/sim';
import { markToured, toured } from './Tour';

export function LiveTab({ wide }: { wide: boolean }) {
  const { game, summaries, at, conn } = useShown();
  if (!game) return null;
  // The innings story matters at the break and at the end. After that it waits in the scorecard.
  const story = game.result ? summaries : game.current.no === 2 && game.current.legal < 6 ? summaries.filter((s) => s.innings === 1) : [];
  return (
    <div className="live">
      <div className="lead-in">
        {conn === 'over' && <LookBack />}
        <LatestBall />
        {conn !== 'over' && at == null && <QuickPredict />}
        {conn !== 'over' && <Welcome />}
        {wide && <TopInsight />}
      </div>
      {[...story].reverse().map((s) => <SummaryCard key={`${s.game}.${s.innings}`} s={s} />)}
      <Feed brief={!wide && conn !== 'over'} />
      {/* On a phone the balls come first, a few at a time, and the wider picture follows them. */}
      {!wide && <div className="lead-in"><WinBar /><TopInsight /><TurnCard /></div>}
    </div>
  );
}

/** At the top of a finished match: two ways to see it again, and the way back to the live one. */
function LookBack() {
  const { balls, game, at } = useStore();
  const best = useMemo(() => balls.filter((b) => b.wicket || b.runsBat === 6).slice(-12), [balls]);
  if (!game || at != null) return null;
  return (
    <section className="lookback" aria-label="Watch this match again">
      <h2>{game.result?.text ?? 'This match is over'}</h2>
      <div>
        <button className="primary" onClick={playFromStart}><Icon name="play" size={18} />Play from the first ball</button>
        {best.length > 0 && <button className="second" onClick={() => { scrollTo({ top: 0, behavior: 'smooth' }); set({ shots: null }); playReplay(best); }}><Icon name="replay" size={18} />Sixes and wickets</button>}
      </div>
      <button className="link" onClick={() => go('/m/demo')}>Back to the live match</button>
    </section>
  );
}

/** Shown once, to someone who has not been here before. */
function Welcome() {
  const [show, setShow] = useState(!toured());
  const tour = useStore((s) => s.tour);
  if (!show || tour != null) return null;
  return (
    <section className="welcome" aria-label="New here?">
      <p><b>New here?</b><span> Take a 20 second look at what is where.</span></p>
      <button className="chip" onClick={() => { setShow(false); set({ tour: 0 }); }}>Show me around</button>
      <button className="icon" aria-label="No thanks" onClick={() => { markToured(); setShow(false); }}><Icon name="close" size={18} /></button>
    </section>
  );
}

/** Who is likely to win, as a tug of war. The ball on the join rolls towards the side that is losing ground. */
export function WinBar() {
  const { balls, game } = useShown();
  const chance = balls.at(-1)?.winChance;
  if (!chance || !game) return null;
  const [a, b] = [...game.meta.teams].sort() as [TeamCode, TeamCode], x = chance[a] ?? 50;
  return (
    <section className="win" aria-label={`Chance of winning: ${TEAMS[a].name} ${x}%, ${TEAMS[b].name} ${100 - x}%`}>
      <h2>{game.result ? 'How it finished' : 'Who is likely to win'}</h2>
      <div className="tug" style={{ '--x': Math.min(94, Math.max(6, x)) } as CSSProperties} aria-hidden="true">
        <i className="printed" data-team={a} /><i className="printed" data-team={b} />
        <p data-team={a} className={x < 24 ? 'tight' : ''}>{TEAMS[a].city} <b>{x}%</b></p><p data-team={b} className={x > 76 ? 'tight' : ''}><b>{100 - x}%</b> {TEAMS[b].city}</p>
        <u><Logo size={40} /></u>
      </div>
    </section>
  );
}

/** The four numbers a fan looks for next. Each one opens the balls it was counted from. */
export function Facts({ inn }: { inn: Innings }) {
  const { balls, game } = useShown();
  // Played out on this device, once an over, so the number does not twitch on every ball.
  const likely = useMemo(() => {
    if (!game || game.current.no === 2 || inn.done || inn.legal < 6) return null;
    const t = forecast({ innings: 1, batting: inn.batting, bowling: inn.bowling, target: null, lite: liteOf(inn), maxBalls: game.meta.overs * 6 }, 800).totals;
    return { lo: t[Math.floor(t.length * 0.2)]!, hi: t[Math.floor(t.length * 0.8)]! };
  }, [inn.no, inn.overs.length, game?.meta.game]);
  if (!game || !inn.legal || inn.done) return null;
  const sc = scoreOf(inn, game.meta.overs), all = balls.filter((b) => b.game === game.meta.game && b.innings === inn.no), out = inn.fow.at(-1);
  const legal = all.filter((b) => b.legal), late = legal.length > 30 ? all.filter((b) => b.seq >= legal.at(-30)!.seq) : all;
  const pair = all.filter((b) => b.seq > (out?.seq ?? 0)), run = late.reduce((n, b) => n + b.runs, 0), lost = late.filter((b) => b.wicket).length;
  const gone = out && inn.batters.find((b) => b.name === out.player), overs = oversPhrase(Math.min(30, legal.length));
  const items = [
    { k: 'Partnership', v: `${inn.partnership.runs}`, s: `off ${inn.partnership.balls}`, seqs: pair, how: 'Every ball since the last wicket.' },
    { k: `Last ${overs}`, v: `${run}/${lost}`, s: 'runs, wickets', seqs: late, how: `The last ${Math.min(30, legal.length)} legal balls, and any extras between them.` },
    { k: 'Last wicket', v: gone ? surname(gone.name) : 'None', s: gone ? `${gone.runs} off ${gone.balls}` : 'nobody is out', seqs: gone ? all.filter((b) => b.striker === gone.name || b.seq === out!.seq) : [], how: 'Every ball this batter faced.' },
    sc.requiredRate != null
      ? { k: 'Needed an over', v: `${sc.requiredRate}`, s: `scoring at ${sc.runRate.toFixed(2)}`, seqs: all, how: `${sc.need} runs needed from ${sc.ballsLeft} balls.` }
      : likely ? { k: 'Likely total', v: `${likely.lo}–${likely.hi}`, s: `after ${game.meta.overs} overs`, seqs: all, how: 'The rest of the innings, played out 800 times from here. Six times out of ten it ends in this range.' }
      : { k: 'At this rate', v: `${Math.round((inn.runs / inn.legal) * game.meta.overs * 6)}`, s: `after ${game.meta.overs} overs`, seqs: all, how: 'Runs so far, stretched over the full innings. It is a guide, not a forecast.' },
  ];
  return (
    <section aria-label="Key numbers"><h2>Key numbers</h2><div className="facts">
      {items.map((x) => <button key={x.k} disabled={!x.seqs.length} onClick={() => openSheet({ kind: 'proof', title: x.k, value: x.v, how: x.how, seqs: x.seqs.map((b) => b.seq) })}><small>{x.k}</small><b>{x.v}</b><small>{x.s}</small></button>)}
    </div></section>
  );
}

export function SummaryCard({ s }: { s: Summary }) {
  const show = (seqs: number[], title: string) => openSheet({ kind: 'proof', title, seqs, how: 'These are the balls behind this highlight.' });
  return (
    <section className="summary">
      <h2>{s.headline}</h2>
      <ol>{s.highlights.map((h, i) => <li key={i}><button onClick={() => show(h.seqs, ['The batting', 'The bowling', 'The big over'][i]!)}>{h.text}</button></li>)}</ol>
      <small>{s.source === 'ai' ? 'Told by AI, checked against the scorecard.' : 'Written from the scorecard.'} Tap a line to see its balls.</small>
    </section>
  );
}

/** The ball everyone is talking about: what happened, in the AI's words, and where it went. */
function LatestBall() {
  const { balls, lang, conn } = useShown(), b = balls.at(-1);
  if (!b || conn === 'over') return null;
  const text = lineFor(b, lang), kind = ballKind(b), ai = b.commentary.source === 'ai';
  return (
    <section className={`latest ${kind}`} aria-label="The latest ball">
      <div className="where" aria-hidden="true">{b.shot && (b.runsBat || b.wicket) ? <GroundMap key={b.seq} balls={[b]} label="" className="one" /> : <Pitch key={b.seq} b={b} />}</div>
      <div className="what">
        <p className="top"><BallMark key={b.seq} ball={b} enter /><b>Over {b.over - 1}.{b.ball}</b><span className={`by-ai ${ai ? 'on' : ''}`}><Spark size={16} />AI commentary</span></p>
        <p className="told-by" key={text} lang={lang === 'hinglish' ? 'hi-Latn' : lang}>{text.split(' ').map((w, i) => <span key={i} style={{ animationDelay: `${Math.min(i, 24) * 28}ms` }}>{w} </span>)}</p>
        <p className="how">{surname(b.bowler)} to {surname(b.striker)}<i />{b.speed} km/h<i />{b.length}{b.shot && b.runsBat > 0 ? <><i />{b.shot.distance}{'\u00a0'}m</> : null}</p>
      </div>
    </section>
  );
}
/** A ball that was not hit anywhere: the strip, and how far up it the ball landed. */
const LENGTHS: Record<string, number> = { yorker: 86, full: 74, flighted: 65, good: 56, back: 42, short: 28, bouncer: 20 };
function Pitch({ b }: { b: Ball }) {
  const y = LENGTHS[Object.keys(LENGTHS).find((k) => b.length.toLowerCase().includes(k)) ?? 'good']!;
  return (
    <svg viewBox="0 0 100 100" className="strip-map"><rect x="30" y="2" width="40" height="96" rx="3" className="g-pitch" /><path d="M24 10h52M24 90h52" /><path d="M44 5v7M50 5v7M56 5v7M44 88v7M50 88v7M56 88v7" className="st" />
      <path d={`M54 8 ${48} ${y} 50 90`} className="fly" pathLength={1} /><circle cx="48" cy={y} r="5" /></svg>
  );
}

const KEY = (b: Ball) => ['wicket', 'six', 'four'].includes(ballKind(b));
const SHOW = { all: { name: 'All', of: () => true }, hits: { name: 'Fours and sixes', of: (b: Ball) => b.boundary != null && b.runsBat >= 4 }, outs: { name: 'Wickets', of: (b: Ball) => !!b.wicket } } as const;
export function Feed({ brief = false }: { brief?: boolean }) {
  const { balls, lang, game, conn } = useShown();
  const [show, setShow] = useState<keyof typeof SHOW>('all'), key = show !== 'all';
  const [open, setOpen] = useState<number | null>(null);
  const [count, setCount] = useState(brief ? 9 : 40);
  const fit = useMemo(() => (key ? balls.filter(SHOW[show].of) : balls), [balls, show]), list = fit.slice(-count).reverse().slice(show === 'all' && conn !== 'over' ? 1 : 0), total = fit.length;
  const newest = balls.at(-1)?.seq;
  /** The one fact worth having beside a six or a wicket. */
  const sub = (b: Ball) => {
    if (b.wicket) { const x = game?.innings[b.innings - 1]?.batters.find((p) => p.name === b.wicket!.player); return x ? `${surname(x.name)} ${x.runs} off ${x.balls}` : ''; }
    return b.runsBat === 6 && b.shot ? `${b.shot.distance} metres` : '';
  };
  return (
    <section className="feed" aria-label="Ball by ball">
      <div className="head">
        <h2>Ball by ball</h2>
        <div className="seg" role="group" aria-label="Show">
          {(Object.keys(SHOW) as (keyof typeof SHOW)[]).map((k) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{SHOW[k].name}</button>)}
        </div>
      </div>
      {list.length > 0 && <p className="hint">Tap any ball to watch it again, change it, or go back to it. <Spark size={13} /> means the AI wrote the line.</p>}
      {!list.length && <p className="empty">{!key && balls.length ? 'Older balls will line up here.' : key ? `No ${show === 'outs' ? 'wicket' : 'four or six'} yet. They will show up here.` : 'The first ball is on its way.'}</p>}
      <p className="sr" aria-live="polite">{balls.length > 0 && KEY(balls.at(-1)!) ? lineFor(balls.at(-1)!, lang) : ''}</p>
      <ul lang={lang === 'hinglish' ? 'hi-Latn' : lang}>
        {list.map((b) => {
          const over = !key && b.ends.over ? game?.innings[b.innings - 1]?.overs.find((o) => o.over === b.over) : null;
          return (
            <li key={b.seq}>
              {over && <OverEnd b={b} runs={over.runs} wickets={over.wickets} balls={balls.filter((x) => over.seqs.includes(x.seq))} />}
              <Row b={b} lang={lang} open={open === b.seq} fresh={b.seq === newest} toggle={setOpen} sub={sub(b)} />
            </li>
          );
        })}
      </ul>
      {total > count && <button className="quiet" onClick={() => setCount((c) => (c < 40 ? 40 : c + 60))}>Show earlier balls</button>}
    </section>
  );
}

const OverEnd = ({ b, runs, wickets, balls }: { b: Ball; runs: number; wickets: number; balls: Ball[] }) => (
  <div className="over-end" data-team={b.battingTeam}>
    <p><b>Over {b.over}</b> <span>{runs} run{runs === 1 ? '' : 's'}{wickets ? `, ${wickets} wicket${wickets > 1 ? 's' : ''}` : ''}</span></p>
    <p className="tot"><Crest code={b.battingTeam} size={20} />{TEAMS[b.battingTeam].city} <b>{b.score.runs}/{b.score.wickets}</b></p>
    <div className="marks">{balls.map((x) => <BallMark key={x.seq} ball={x} />)}</div>
    <small>{surname(b.bowler)} bowled</small>
  </div>
);

const Row = memo(function Row({ b, lang, open, fresh, toggle, sub }: { b: Ball; lang: Lang; open: boolean; fresh: boolean; toggle: (n: number | null) => void; sub: string }) {
  const kind = ballKind(b);
  return (
    <div className={`row ${kind} ${open ? 'open' : ''} ${fresh ? 'fresh' : ''}`}>
      <button className="line" aria-expanded={open} onClick={() => toggle(open ? null : b.seq)}>
        <span className="no">{b.over - 1}.{b.ball}</span>
        <BallMark ball={b} />
        <span className="say">{lineFor(b, lang)}{b.commentary.source === 'ai' && <Spark size={13} />}{sub && <small lang="en">{sub}</small>}</span>
        {b.wicket && <Photo name={b.wicket.player} team={b.battingTeam} size={44} />}
        <Icon name="down" size={18} />
      </button>
      {open && (
        <div className="more">
          <p>{b.bowler} to {b.striker}. {b.length[0]!.toUpperCase() + b.length.slice(1)}, {b.speed} km/h{b.shot ? `, ${b.shot.name}${b.runsBat ? `, ${b.shot.distance} m` : ''}` : ''}.{b.freeHit ? ' Free hit.' : ''} {b.commentary.source === 'ai' ? 'Line by AI.' : ''}</p>
          <div>
            <button className="chip" onClick={() => { set({ shots: null }); playReplay([b]); scrollTo({ top: 0, behavior: 'smooth' }); }}><Icon name="replay" size={17} /> Watch again</button>
            <button className="chip" onClick={() => openSheet({ kind: 'whatif', seq: b.seq })}><Icon name="fork" size={17} /> What if?</button>
            <button className="chip" onClick={() => { rewindTo(b.seq); if (!isWide()) scrollTo({ top: 0, behavior: 'smooth' }); }}><Icon name="rewind" size={17} /> Go back to here</button>
          </div>
        </div>
      )}
    </div>
  );
});
