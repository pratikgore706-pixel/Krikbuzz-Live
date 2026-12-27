import { Fragment, useEffect, useRef, useState } from 'react';
import { TEAMS, surname, type TeamCode } from '@shared/teams';
import { isLeftHanded, scoreOf, oversText, oversPhrase, tally } from '@shared/engine';
import type { Ball } from '@shared/types';
import type { Ground } from './scene';
import { get, isWide, onBall, onCheer, onReplay, openSheet, playReplay, remember, set, useShown, useStore, type Cam } from './store';
import { Star } from './Player';
import { cheer, leaveTunnel } from './live';
import { cheerSound } from './sound';
import { startRewind } from './Rewind';
import { TurnOverlay, startTurn, useCanBat } from './Turn';
import { BoardSkeleton, BoutSkeleton, GroundSkeleton } from './skeleton';
import { BallMark, Crest, GroundMap, Icon, Photo, ballWords, clock } from './bits';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

const CAMS: Record<Cam, string> = { tv: 'TV', stumps: 'Stumps', batter: 'Batter', above: 'Above' };

export function Stage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ground = useRef<Ground | null>(null);
  const [mode, setMode] = useState<'loading' | '3d' | 'flat'>('loading');
  const [moment, setMoment] = useState<{ ball: Ball; n: number } | null>(null);
  const { game, balls, conn, viewers, delay, tab, shots, theme, lostAt, stale, big, cam, at, turn } = useShown(), canBat = useCanBat();
  const inn = game?.current;

  useEffect(() => {
    let dead = false, off: (() => void)[] = [];
    void (async () => {
      try {
        const { Ground } = await import('./scene');
        await document.fonts?.load("800 46px 'Anek Latin Variable'").catch(() => {});
        if (dead || !canvas.current) return;
        const g = new Ground(canvas.current);
        ground.current = g;
        g.still = calm.matches;
        (window as any).__ground = g;
        off.push(onBall((b) => { if (get().at == null) g.playBall(b, isLeftHanded(b.striker)); }), onReplay((list) => g.playMany(list, (b) => isLeftHanded(b.striker))));
        // Do not draw what nobody can see.
        const io = new IntersectionObserver(([e]) => g.setVisible(e!.isIntersecting && !document.hidden));
        io.observe(canvas.current);
        const vis = () => g.setVisible(!document.hidden);
        document.addEventListener('visibilitychange', vis);
        off.push(() => io.disconnect(), () => document.removeEventListener('visibilitychange', vis), () => g.dispose());
        setMode('3d');
      } catch (e) { console.warn('3D ground unavailable', e); if (!dead) setMode('flat'); }
    })();
    return () => { dead = true; off.forEach((f) => f()); ground.current = null; };
  }, []);

  const night = theme === 'night';
  const teams = inn && `${inn.batting}.${inn.bowling}.${night}`;
  useEffect(() => {
    if (!inn || !ground.current) return;
    const k = night ? 'night' : 'day', home = [...game!.meta.teams].sort()[0]!, away = [...game!.meta.teams].sort()[1]!;
    ground.current.setTeams({ batting: TEAMS[inn.batting][k], bowling: TEAMS[inn.bowling][k], home: TEAMS[home].day, away: TEAMS[away].day, battingName: TEAMS[inn.batting].name, bowlingName: TEAMS[inn.bowling].name });
  }, [teams, mode]);
  useEffect(() => { if (inn) ground.current?.setScore(tally(inn), TEAMS[inn.batting].name, TEAMS[inn.batting].day); }, [teams, inn?.runs, inn?.wickets, mode]);
  const first = useRef(true);
  useEffect(() => {
    if (!inn || !ground.current) return;
    ground.current.setLight(night ? 0.9 : 0.12, first.current);
    first.current = false;
  }, [!!inn, theme, mode]);
  const shown = shots ? balls.filter((b) => (shots.seqs ? shots.seqs.includes(b.seq) : b.innings === (balls.at(-1)?.innings ?? 1))) : [];
  useEffect(() => { ground.current?.setShots(shown); ground.current?.setView(shots ? 'shots' : 'live', big ? cam : 'tv'); }, [shots, shots && shown.length, mode, big, cam]);
  // The newest shot joins the others once it has been played out, so the line never gives the ball away.
  const over = inn?.overs.at(-1), lineKey = `${game?.meta.game}.${inn?.no}.${over?.over}.${over?.seqs.length}.${at}`;
  useEffect(() => {
    const list = over ? balls.filter((b) => over.seqs.includes(b.seq)) : [];
    ground.current?.setOver(list.slice(0, -1));
    const t = setTimeout(() => ground.current?.setOver(list), 2100);
    return () => clearTimeout(t);
  }, [lineKey, mode]);
  const resize = () => { set({ big: !big, ...(big ? { shots: null } : {}) }); if (isWide()) remember('ground', big ? 'small' : 'big'); else scrollTo({ top: 0, behavior: 'smooth' }); };

  useEffect(() => onBall((b) => {
    if (get().at != null || (!b.wicket && !(b.boundary && b.runsBat >= 4))) return;
    const n = b.seq;
    setTimeout(() => setMoment({ ball: b, n }), b.wicket ? 700 : 1150); // the shot is seen first, then named
    setTimeout(() => setMoment((m) => (m?.n === n ? null : m)), 2950);
  }), []);

  const drag = useRef<{ x: number; a: number } | null>(null);
  const last = balls.at(-1);
  const word = moment && (moment.ball.wicket ? { caught: 'Caught', bowled: 'Bowled', lbw: 'LBW', 'run out': 'Run out', stumped: 'Stumped' }[moment.ball.wicket.kind] : moment.ball.runsBat === 6 ? 'Six' : 'Four');

  return (
    <section className={`stage ${conn === 'tunnel' ? 'dark' : ''} ${tab !== 'live' ? 'tucked' : ''} ${moment && !turn ? 'loud' : ''} ${turn ? 'batting' : ''}`} aria-label="The ground">
      {mode !== 'flat' && (
        <canvas ref={canvas} aria-hidden="true"
          onPointerDown={(e) => { drag.current = { x: e.clientX, a: ground.current?.orbitAngle ?? 0 }; }}
          onPointerMove={(e) => drag.current && ground.current?.setOrbit(drag.current.a - (e.clientX - drag.current.x) / 260)}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}
        />
      )}
      {mode === 'loading' && <GroundSkeleton />}
      {mode === 'flat' && <div className="flat"><GroundMap balls={shots ? shown : last ? [last] : []} label={last ? `Last ball: ${ballWords(last)}` : 'The ground'} /></div>}

      {word && !turn && <div className={`moment ${moment!.ball.wicket ? 'out' : moment!.ball.runsBat === 6 ? 'six' : 'four'}`} key={moment!.n} aria-hidden="true"><span>{word}</span><MomentDetail b={moment!.ball} /></div>}

      {conn === 'live' && at == null && !shots && !turn && <Cheer hear={(n) => ground.current?.cheer(n)} />}
      {!turn && conn === 'over' && <p className="onair"><b>{at != null ? 'Rewound' : 'Finished match'}</b></p>}
      {!turn && conn !== 'over' && <button className="onair" onClick={() => openSheet({ kind: 'test' })} title="See for yourself that it is live"><i className={`pulse ${at != null ? '' : conn}`} />{at != null ? <b>Rewound</b> : conn === 'live' ? <><b>Live</b>{viewers > 0 && <span className="w">{viewers.toLocaleString('en-IN')} watching</span>}{delay != null && <span className="ms" title="How long a ball takes to travel from our server to this screen">{delay} ms delay</span>}</> : <b>{conn === 'tunnel' ? 'No network' : conn === 'lost' ? 'Reconnecting' : 'Connecting'}</b>}</button>}
      {last && mode === '3d' && !turn && <div className="stage-tools">
        {!shots && <button className="glass" onClick={() => playReplay([last])}><Icon name="replay" size={18} />Replay</button>}
        {!shots && at == null && balls.length > 6 && <button className="glass" onClick={startRewind}><Icon name="rewind" size={18} />Rewind</button>}
        {(big || shots) && <button className={`glass ${shots ? 'on' : ''}`} aria-pressed={!!shots} onClick={() => set({ shots: shots ? null : { seqs: null, label: 'Every scoring shot this innings' } })}><Icon name={shots ? 'back' : 'shots'} size={18} />{shots ? 'Back to play' : 'All shots'}</button>}
        {!shots && canBat && !calm.matches && <button className="glass hide-narrow" onClick={startTurn}><Icon name="bat" size={18} />You bat</button>}
        <button className="glass" aria-expanded={big} onClick={resize}><Icon name={big ? 'shrink' : 'expand'} size={18} />{big ? 'Smaller' : 'Bigger'}</button>
      </div>}
      {turn && mode === '3d' && <TurnOverlay ground={ground} />}
      {big && !shots && !turn && mode === '3d' && conn !== 'tunnel' && <div className="cams" role="group" aria-label="Camera">{(Object.keys(CAMS) as Cam[]).map((c) => <button key={c} aria-pressed={cam === c} onClick={() => set({ cam: c })}>{CAMS[c]}</button>)}</div>}
      {shots && <div className="key"><p>{shots.label}</p><span className="k-run">Runs</span><span className="k-four">Four</span><span className="k-six">Six</span><span className="k-out">Wicket</span></div>}

      {conn === 'tunnel' && <Tunnel since={lostAt!} />}
      {(conn === 'lost' || (stale && conn !== 'tunnel' && conn !== 'live' && conn !== 'over')) && (
        <p className="notice" role="status">{stale ? `You're offline. This is the score at ${clock(stale)}.` : 'Connection lost. Reconnecting, and no ball will be missed.'}</p>
      )}
    </section>
  );
}

/** One tap gets the stands on their feet, on the screen of everyone who is watching. */
function Cheer({ hear }: { hear: (n: number) => void }) {
  const [hands, setHands] = useState<{ id: number; x: number; n: number }[]>([]), [rest, setRest] = useState(false);
  const tell = useRef(hear);
  tell.current = hear;
  useEffect(() => onCheer((n) => {
    tell.current(n);
    cheerSound(n);
    const id = performance.now(), up = Array.from({ length: Math.min(7, n + 2) }, (_, i) => ({ id: id + i, x: 6 + ((id / 7 + i * 37) % 86), n: i ? 0 : n }));
    setHands((h) => [...h.slice(-14), ...up]);
    setTimeout(() => setHands((h) => h.filter((x) => x.id < id || x.id > id + 10)), 2200);
  }), []);
  return (
    <>
      <div className="hands" aria-hidden="true">{hands.map((h) => <span key={h.id} style={{ left: `${h.x}%`, animationDelay: `${(h.id % 7) * 50}ms` }}>{h.n > 1 ? <b>{h.n} cheering</b> : <Icon name="clap" size={26} />}</span>)}</div>
      <button className="cheer" disabled={rest} onClick={() => { cheer(); navigator.vibrate?.(10); setRest(true); setTimeout(() => setRest(false), 950); }}><Icon name="clap" size={20} />Cheer</button>
    </>
  );
}

/** Who did it, beside the big word. */
function MomentDetail({ b }: { b: Ball }) {
  const { game } = useStore(), who = b.wicket?.player ?? b.striker, line = game?.innings[b.innings - 1]?.batters.find((x) => x.name === who);
  return <p><Photo name={who} team={b.battingTeam} size={56} /><b>{surname(who)}</b><small>{b.wicket ? (line ? `out for ${line.runs} off ${line.balls}` : 'is out') : `${b.runsBat === 6 && b.shot ? `${b.shot.distance} metres. ` : ''}${line ? `Now on ${line.runs}` : ''}`}</small></p>;
}

function Tunnel({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <div className="tunnel" role="status">
      <h2>You're in a tunnel</h2>
      <p>Your connection is really cut. The match is carrying on without you.</p>
      <p className="secs"><b>{s}</b> seconds away</p>
      <button className="primary" onClick={leaveTunnel}>Come out and catch up</button>
      <small>Wait about 20 seconds for a good story.</small>
    </div>
  );
}

/** The batter and the bowler, large, either side of the score. Tap one to see how their match has gone. */
function Duel() {
  const { game } = useShown();
  if (!game) return null;
  // At the break nobody has walked out yet, so the last pair stays.
  const inn = game.current.overs.length || game.innings.length === 1 ? game.current : game.innings[0]!;
  const on = inn.batters.find((b) => b.name === inn.striker), arm = inn.bowlers.find((b) => b.name === inn.overs.at(-1)?.bowler);
  const see = (name: string) => openSheet({ kind: 'player', name });
  return (
    <>
      {on && <div className="duel bat">
        <Star name={on.name} team={inn.batting} part="bat" />
        <button onClick={() => see(on.name)}><small>Batting</small><strong>{surname(on.name)}</strong><span><b>{on.runs}</b> off {on.balls}<em> ball{on.balls === 1 ? '' : 's'}</em></span></button>
      </div>}
      {arm && <div className="duel bowl" data-team={inn.bowling}>
        <Star name={arm.name} team={inn.bowling} part="bowl" />
        <button onClick={() => see(arm.name)}><small>Bowling</small><strong>{surname(arm.name)}</strong><span><b>{arm.wickets}/{arm.runs}</b></span></button>
      </div>}
    </>
  );
}

/** The two batters and the last two bowlers, the way a scorecard lists them. Press a name to see how their match has gone. */
function Players() {
  const { game } = useShown();
  if (!game) return null;
  // At the break nobody has walked out yet, so the last pair stays.
  const inn = game.current.overs.length || game.innings.length === 1 ? game.current : game.innings[0]!;
  const pair = inn.batters.filter((b) => b.name === inn.striker || b.name === inn.nonStriker), arms = [...new Set([inn.overs.at(-1)?.bowler, inn.overs.at(-2)?.bowler])].flatMap((n) => inn.bowlers.find((b) => b.name === n) ?? []);
  const name = (n: string, on?: boolean, say = 'Facing the next ball', short = 'facing') => <th scope="row"><button onClick={() => openSheet({ kind: 'player', name: n })}>{surname(n)}</button>{on && <i title={say}><span className="sr"> {short}</span></i>}</th>;
  return (
    <div className="players">
      <table>
        <thead><tr><th scope="col">Batting</th><th scope="col">Runs</th><th scope="col">Balls</th><th scope="col">4s</th><th scope="col">6s</th><th scope="col"><abbr title="Strike rate: runs for every 100 balls">SR</abbr></th></tr></thead>
        <tbody>{pair.map((b) => <tr key={b.name}>{name(b.name, b.name === inn.striker && !game.result)}<td><b>{b.runs}</b></td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.balls ? Math.round((b.runs / b.balls) * 100) : 0}</td></tr>)}</tbody>
      </table>
      {arms.length > 0 && <table>
        <thead><tr><th scope="col">Bowling</th><th scope="col">Wkts</th><th scope="col">Runs</th><th scope="col">Overs</th><th scope="col">Dots</th><th scope="col"><abbr title="Runs given for every over">Econ</abbr></th></tr></thead>
        <tbody>{arms.map((arm, i) => <tr key={arm.name}>{name(arm.name, i === 0 && !game.result, 'Bowling now', 'bowling')}<td><b>{arm.wickets}</b></td><td>{arm.runs}</td><td>{oversText(arm.legal)}</td><td>{arm.dots}</td><td>{arm.legal ? ((arm.runs / arm.legal) * 6).toFixed(1) : '0.0'}</td></tr>)}</tbody>
      </table>}
    </div>
  );
}

/** Who is playing whom, across the top of the ground, each side in its own colours. */
export function Bout() {
  const { game } = useShown();
  if (!game) return <BoutSkeleton />;
  const { current: inn, result } = game;
  const doing = (t: TeamCode) => {
    if (result) return result.winner === t ? 'Won' : result.winner ? 'Lost' : 'Tied';
    const first = game.innings.find((i) => i !== inn && i.batting === t);
    return inn.batting === t ? 'Batting' : first ? `Made ${tally(first)}` : 'Bowling';
  };
  return (
    <header className="bout">
      <h1>{game.meta.teams.map((t, i) => <Fragment key={t}>{i > 0 && <i>v</i>}<span className="printed" data-team={t}><Crest code={t} size={34} /><b>{TEAMS[t].name}<small>{doing(t)}</small></b></span></Fragment>)}</h1>
    </header>
  );
}

/** The scoreboard under the ground. It says in words what each number is. */
export function Scoreboard() {
  const { game, balls } = useShown();
  const inn = game?.current, shown = inn?.overs.at(-1) ?? game?.innings[0]?.overs.at(-1);
  if (!game || !inn) return <BoardSkeleton />;
  const sc = scoreOf(inn, game.meta.overs), other = game.innings.find((i) => i !== inn), end = game.result;
  const list = shown ? balls.filter((b) => shown.seqs.includes(b.seq)) : [];
  const left = Math.max(0, 6 - (shown?.legal ?? 0));
  // In a chase, the fairest yardstick is what the other side had after the same number of balls.
  const then = inn.no === 2 && !end && inn.legal ? balls.findLast((b) => b.game === game.meta.game && b.innings === 1 && b.score.legalBalls <= inn.legal)?.score : null;
  const at = inn.legal ? sc.runRate.toFixed(2) : '0.00', pair = `off ${inn.partnership.balls}`;
  const figures: [string, string, string?][] = end ? [] : sc.requiredRate != null
    ? [['Run rate', at], ['Needed rate', sc.requiredRate.toFixed(2)], ['Partnership', `${inn.partnership.runs}`, pair]]
    : [['Run rate', at], ['Partnership', `${inn.partnership.runs}`, pair], ['At this rate', inn.legal ? `${Math.round((inn.runs / inn.legal) * game.meta.overs * 6)}` : '0']];
  return (
    <section className={`scoreboard printed ${sc.target ? 'chase' : ''}`} data-team={inn.batting} aria-label="Score">
      <div className="side">
        <p className="team"><Crest code={inn.batting} size={26} /><strong>{TEAMS[inn.batting].name}</strong><span>{sc.wickets === 10 ? `all out in ${oversPhrase(inn.legal)}` : oversPhrase(inn.legal)}</span></p>
        <p className="runs" aria-label={`${sc.runs} runs for ${sc.wickets} wickets`}><span key={sc.runs} className="tick">{sc.runs}</span>{sc.wickets < 10 && <><i>/</i><span key={`w${sc.wickets}`} className="tick">{sc.wickets}</span></>}</p>
        <div className="state">
          <p className="need">{end ? <b>{end.text}</b> : sc.need != null ? <><b>{sc.need} run{sc.need === 1 ? '' : 's'}</b> needed from <b>{sc.ballsLeft} ball{sc.ballsLeft === 1 ? '' : 's'}</b></> : <>Run rate <b>{sc.runRate.toFixed(2)}</b></>}</p>
          {!end && <p className="overs-now">{oversPhrase(inn.legal)}</p>}
          <p className="other">{other ? `${TEAMS[other.batting].city} made ${tally(other)}${then ? `, and were ${then.runs}/${then.wickets} by now` : ''}` : `${TEAMS[inn.bowling].name} bat next`}</p>
          {sc.target && <div className="goal" aria-hidden="true"><i style={{ width: `${Math.min(100, (sc.runs / sc.target) * 100)}%` }} />{then && <u style={{ left: `${Math.min(100, (then.runs / sc.target) * 100)}%` }} />}</div>}
        </div>
        <dl className="figures">{figures.map(([k, v, s]) => <div key={k}><dt>{k}</dt><dd><b>{v}</b>{s && <small>{s}</small>}</dd></div>)}</dl>
      </div>
      <Duel />
      <div className="over" role="group" aria-label={shown ? `Over ${shown.over}: ${list.map(ballWords).join(', ')}` : 'Waiting for the first ball'}>
        <p>{shown && !left ? `Over ${shown.over}, finished` : `This over`}{shown && <span>{shown.runs} run{shown.runs === 1 ? '' : 's'}</span>}</p>
        <div className="marks">
          {list.map((b, i) => <BallMark key={b.seq} ball={b} enter={i === list.length - 1} />)}
          {Array.from({ length: left }, (_, i) => <span key={`e${i}`} className="mark empty" aria-hidden="true" />)}
        </div>
      </div>
      <Players />
    </section>
  );
}

/** The score in one line, for the top bar on a phone once the scoreboard has scrolled away. */
export function MiniScore() {
  const { game } = useShown(), [away, setAway] = useState(false);
  useEffect(() => {
    const el = document.querySelector('.scoreboard');
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setAway(!e!.isIntersecting && e!.boundingClientRect.top < 100), { rootMargin: '-60px 0px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [!!game]);
  if (!game || !away) return null;
  const inn = game.current, need = scoreOf(inn, game.meta.overs);
  return <button className="mini" onClick={() => scrollTo({ top: 0, behavior: 'smooth' })} aria-label={`${TEAMS[inn.batting].name} ${tally(inn)}. Back to the top`}><b>{tally(inn)}</b><small>{need.need != null && !game.result ? `${need.need} off ${need.ballsLeft}` : `${oversText(inn.legal)} ov`}</small></button>;
}
