import { memo, useMemo, useState } from 'react';
import { TEAMS, surname } from '@shared/teams';
import { lineFor } from '@shared/commentary';
import type { Innings } from '@shared/engine';
import { oversText, scoreOf } from '@shared/engine';
import type { Ball, Lang } from '@shared/types';
import { openSheet, playReplay, set, useStore, type Summary } from './store';
import { BallMark, Icon, Photo, ballKind, teamVar } from './bits';
import { PredictCard } from './Predict';

export function LiveTab() {
  const { game, summaries } = useStore();
  if (!game) return null;
  const inn = game.current.overs.length || game.innings.length === 1 ? game.current : game.innings[0]!;
  return (
    <div className="live">
      <div className="only-narrow"><PredictCard compact /></div>
      <Crease inn={inn} />
      <WinBar />
      <Facts inn={inn} />
      {[...summaries].reverse().map((s) => <SummaryCard key={`${s.game}.${s.innings}`} s={s} />)}
      <Feed />
    </div>
  );
}

function Crease({ inn }: { inn: Innings }) {
  const pair = [inn.striker, inn.nonStriker].map((n) => inn.batters.find((b) => b.name === n)!);
  // Keep each batter in the same place as strike changes, so the eye does not have to chase names.
  pair.sort((a, b) => inn.batters.indexOf(a) - inn.batters.indexOf(b));
  const bowler = inn.bowlers.find((b) => b.name === inn.overs.at(-1)?.bowler);
  return (
    <section className="crease" aria-label="Batting and bowling now">
      {pair.map((b) => (
        <button key={b.name} className={`who ${b.name === inn.striker ? 'facing' : ''}`} onClick={() => openSheet({ kind: 'player', name: b.name })}>
          <Photo name={b.name} team={inn.batting} />
          <span className="n">{surname(b.name)}{b.name === inn.striker && <em>on strike</em>}</span>
          <span className="v"><b>{b.runs}</b> ({b.balls})</span>
        </button>
      ))}
      {bowler && (
        <button className="who bowl" onClick={() => openSheet({ kind: 'player', name: bowler.name })}>
          <Photo name={bowler.name} team={inn.bowling} />
          <span className="n">{surname(bowler.name)}<em>bowling</em></span>
          <span className="v"><b>{bowler.wickets}/{bowler.runs}</b> ({oversText(bowler.legal)})</span>
        </button>
      )}
    </section>
  );
}

function WinBar() {
  const { balls, game } = useStore();
  const chance = balls.at(-1)?.winChance;
  if (!chance || !game) return null;
  const [a, b] = [...game.meta.teams].sort();
  const x = chance[a!] ?? 50;
  return (
    <section className="win" aria-label={`Chance of winning: ${TEAMS[a!].name} ${x}%, ${TEAMS[b!].name} ${100 - x}%`}>
      <div className="lab"><span>{TEAMS[a!].city} <b>{x}%</b></span><small>chance of winning</small><span><b>{100 - x}%</b> {TEAMS[b!].city}</span></div>
      <div className="bar"><i style={{ width: `${x}%`, background: teamVar(a!) }} /><i style={{ width: `${100 - x}%`, background: teamVar(b!) }} /></div>
    </section>
  );
}

/** The four numbers a fan looks for next. Each one opens the balls it was counted from. */
function Facts({ inn }: { inn: Innings }) {
  const { balls, game } = useStore();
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
      : { k: 'At this rate', v: `${Math.round((inn.runs / inn.legal) * game.meta.overs * 6)}`, s: `after ${game.meta.overs} overs`, seqs: all, how: 'Runs so far, stretched over the full innings. It is a guide, not a forecast.' },
  ];
  return (
    <section className="facts" aria-label="Match facts">
      {items.map((x) => <button key={x.k} disabled={!x.seqs.length} onClick={() => openSheet({ kind: 'proof', title: x.k, value: x.v, how: x.how, seqs: x.seqs.map((b) => b.seq) })}><small>{x.k}</small><b>{x.v}</b><small>{x.s}</small></button>)}
    </section>
  );
}

function SummaryCard({ s }: { s: Summary }) {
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
  const { balls, lang, game } = useStore();
  const [key, setKey] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [count, setCount] = useState(40);
  const list = useMemo(() => (key ? balls.filter(KEY) : balls).slice(-count).reverse(), [balls, key, count]);
  const total = key ? balls.filter(KEY).length : balls.length;
  const newest = balls.at(-1)?.seq;
  return (
    <section className="feed" aria-label="Ball by ball">
      <div className="head">
        <h2>Ball by ball</h2>
        <div className="seg" role="group" aria-label="Show">
          <button aria-pressed={!key} onClick={() => setKey(false)}>Every ball</button>
          <button aria-pressed={key} onClick={() => setKey(true)}>Big moments</button>
        </div>
      </div>
      {!list.length && <p className="empty">{key ? 'No boundary or wicket yet. They will show up here.' : 'The first ball is on its way.'}</p>}
      <p className="sr" aria-live="polite">{balls.length > 0 && KEY(balls.at(-1)!) ? lineFor(balls.at(-1)!, lang) : ''}</p>
      <ul lang={lang === 'hinglish' ? 'hi-Latn' : lang}>
        {list.map((b) => {
          const over = !key && b.ends.over ? game?.innings[b.innings - 1]?.overs.find((o) => o.over === b.over) : null;
          return (
            <li key={b.seq}>
              {over && <OverEnd b={b} runs={over.runs} wickets={over.wickets} />}
              <Row b={b} lang={lang} open={open === b.seq} fresh={b.seq === newest} toggle={setOpen} />
            </li>
          );
        })}
      </ul>
      {total > list.length && <button className="quiet" onClick={() => setCount((c) => c + 60)}>Show earlier balls</button>}
    </section>
  );
}

const OverEnd = ({ b, runs, wickets }: { b: Ball; runs: number; wickets: number }) => (
  <p className="over-end"><b>End of over {b.over}</b> <span>{runs} run{runs === 1 ? '' : 's'}{wickets ? `, ${wickets} wicket${wickets > 1 ? 's' : ''}` : ''}</span> <span className="tot">{TEAMS[b.battingTeam].city} {b.score.runs}/{b.score.wickets}</span></p>
);

const Row = memo(function Row({ b, lang, open, fresh, toggle }: { b: Ball; lang: Lang; open: boolean; fresh: boolean; toggle: (n: number | null) => void }) {
  const kind = ballKind(b);
  return (
    <div className={`row ${kind} ${open ? 'open' : ''} ${fresh ? 'fresh' : ''}`}>
      <button className="line" aria-expanded={open} onClick={() => toggle(open ? null : b.seq)}>
        <span className="no">{b.over - 1}.{b.ball}</span>
        <BallMark ball={b} />
        <span className="say">{lineFor(b, lang)}</span>
      </button>
      {open && (
        <div className="more">
          <p>{b.bowler} to {b.striker}. {b.length[0]!.toUpperCase() + b.length.slice(1)}, {b.speed} km/h{b.shot ? `, ${b.shot.name}${b.runsBat ? `, ${b.shot.distance} m` : ''}` : ''}.{b.freeHit ? ' Free hit.' : ''} {b.commentary.source === 'ai' ? 'Line by AI.' : ''}</p>
          <div>
            <button className="chip" onClick={() => { set({ shots: null }); playReplay([b]); scrollTo({ top: 0, behavior: 'smooth' }); }}><Icon name="replay" size={17} /> Watch again</button>
            <button className="chip" onClick={() => openSheet({ kind: 'whatif', seq: b.seq })}><Icon name="fork" size={17} /> What if?</button>
          </div>
        </div>
      )}
    </div>
  );
});
