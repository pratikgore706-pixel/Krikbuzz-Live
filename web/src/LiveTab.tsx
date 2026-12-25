import { memo, useMemo, useState } from 'react';
import { TEAMS, surname } from '@shared/teams';
import { lineFor } from '@shared/commentary';
import type { Innings } from '@shared/engine';
import { oversText, oversPhrase, scoreOf } from '@shared/engine';
import type { Ball, Lang } from '@shared/types';
import { isWide, openSheet, playReplay, rewindTo, set, useShown, useStore, type Summary } from './store';
import { BallMark, Crest, Icon, Photo, ballKind, teamVar } from './bits';
import { QuickPredict } from './Predict';
import { TopInsight } from './Insights';
import { forecast, liteOf } from '@shared/sim';
import { markToured, toured } from './Tour';

export function LiveTab({ wide }: { wide: boolean }) {
  const { game, summaries, at } = useShown();
  if (!game) return null;
  // The innings story matters at the break and at the end. After that it waits in the scorecard.
  const story = game.result ? summaries : game.current.no === 2 && game.current.legal < 6 ? summaries.filter((s) => s.innings === 1) : [];
  return (
    <div className="live">
      <div className="lead-in">
        <Welcome />
        {at == null && <QuickPredict />}
        {!wide && <Now />}
        <TopInsight />
      </div>
      {[...story].reverse().map((s) => <SummaryCard key={`${s.game}.${s.innings}`} s={s} />)}
      <Feed />
    </div>
  );
}

/** Shown once, to someone who has not been here before. */
function Welcome() {
  const [show, setShow] = useState(!toured());
  const tour = useStore((s) => s.tour);
  if (!show || tour != null) return null;
  return (
    <section className="welcome" aria-label="New here?">
      <p><b>New here?</b> Take a 20 second look at what is where.</p>
      <button className="chip" onClick={() => { setShow(false); set({ tour: 0 }); }}>Show me around</button>
      <button className="icon" aria-label="No thanks" onClick={() => { markToured(); setShow(false); }}><Icon name="close" size={18} /></button>
    </section>
  );
}

/** Who is batting, who is bowling, and who is likely to win. */
export function Now() {
  const { game } = useShown();
  if (!game) return null;
  const inn = game.current.overs.length || game.innings.length === 1 ? game.current : game.innings[0]!;
  return <div className="now"><Crease inn={inn} /><WinBar /></div>;
}

function Crease({ inn }: { inn: Innings }) {
  const pair = [inn.striker, inn.nonStriker].map((n) => inn.batters.find((b) => b.name === n)!);
  // Keep each batter in the same place as strike changes, so the eye does not have to chase names.
  pair.sort((a, b) => inn.batters.indexOf(a) - inn.batters.indexOf(b));
  const bowler = inn.bowlers.find((b) => b.name === inn.overs.at(-1)?.bowler);
  return (
    <section className="crease" aria-label="Batting and bowling now">
      <div><h2>Batting now</h2>
        {pair.map((b) => (
          <button key={b.name} className={`who ${b.name === inn.striker ? 'facing' : ''}`} onClick={() => openSheet({ kind: 'player', name: b.name })}>
            <Photo name={b.name} team={inn.batting} size={38} />
            <span className="n">{surname(b.name)}{b.name === inn.striker && <small>facing now</small>}</span>
            <span className="v"><b>{b.runs}</b> run{b.runs === 1 ? '' : 's'}<small>from {b.balls} ball{b.balls === 1 ? '' : 's'}</small></span>
          </button>
        ))}
      </div>
      {bowler && <div><h2>Bowling now</h2>
        <button className="who" onClick={() => openSheet({ kind: 'player', name: bowler.name })}>
          <Photo name={bowler.name} team={inn.bowling} size={38} />
          <span className="n">{surname(bowler.name)}<small>{oversPhrase(bowler.legal)} so far</small></span>
          <span className="v"><b>{bowler.wickets}</b> wicket{bowler.wickets === 1 ? '' : 's'}<small>for {bowler.runs} run{bowler.runs === 1 ? '' : 's'}</small></span>
        </button>
      </div>}
    </section>
  );
}

function WinBar() {
  const { balls, game } = useShown();
  const chance = balls.at(-1)?.winChance;
  if (!chance || !game) return null;
  const [a, b] = [...game.meta.teams].sort();
  const x = chance[a!] ?? 50;
  return (
    <section className="win" aria-label={`Chance of winning: ${TEAMS[a!].name} ${x}%, ${TEAMS[b!].name} ${100 - x}%`}>
      <h2>{game.result ? 'How it finished' : 'Who is likely to win'}</h2>
      <div className="lab"><span>{TEAMS[a!].city} <b>{x}%</b></span><span><b>{100 - x}%</b> {TEAMS[b!].city}</span></div>
      <div className="bar"><i style={{ width: `${x}%`, background: teamVar(a!) }} /><i style={{ width: `${100 - x}%`, background: teamVar(b!) }} /></div>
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
  const gone = out && inn.batters.find((b) => b.name === out.player), overs = oversText(Math.min(30, legal.length));
  const items = [
    { k: 'Partnership', v: `${inn.partnership.runs}`, s: `off ${inn.partnership.balls}`, seqs: pair, how: 'Every ball since the last wicket.' },
    { k: `Last ${overs} overs`, v: `${run}/${lost}`, s: 'runs, wickets', seqs: late, how: `The last ${Math.min(30, legal.length)} legal balls, and any extras between them.` },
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

const KEY = (b: Ball) => ['wicket', 'six', 'four'].includes(ballKind(b));
export function Feed() {
  const { balls, lang, game } = useShown();
  const [key, setKey] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [count, setCount] = useState(40);
  const list = useMemo(() => (key ? balls.filter(KEY) : balls).slice(-count).reverse(), [balls, key, count]);
  const total = key ? balls.filter(KEY).length : balls.length;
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
          <button aria-pressed={!key} onClick={() => setKey(false)}>Every ball</button>
          <button aria-pressed={key} onClick={() => setKey(true)}>Big moments</button>
        </div>
      </div>
      {list.length > 0 && <p className="hint">Tap any ball to watch it again, change it, or go back to it.</p>}
      {!list.length && <p className="empty">{key ? 'No boundary or wicket yet. They will show up here.' : 'The first ball is on its way.'}</p>}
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
      {total > list.length && <button className="quiet" onClick={() => setCount((c) => c + 60)}>Show earlier balls</button>}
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
        <span className="say">{lineFor(b, lang)}{sub && <small lang="en">{sub}</small>}</span>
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
