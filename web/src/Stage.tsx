import { useEffect, useRef, useState } from 'react';
import { TEAMS, surname } from '@shared/teams';
import { isLeftHanded, scoreOf, oversText, oversPhrase, tally } from '@shared/engine';
import type { Ball } from '@shared/types';
import type { Ground } from './scene';
import { get, isWide, onBall, onReplay, playReplay, remember, set, useShown, useStore, type Cam } from './store';
import { enterTunnel, leaveTunnel } from './live';
import { startRewind } from './Rewind';
import { BallMark, Crest, GroundMap, Icon, OverBars, Photo, ballWords, clock } from './bits';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** How far the day has gone: afternoon through innings one, floodlit from the first ball after the break. */
export function lightOf(innings: 1 | 2, legal: number, pref: string) {
  if (pref === 'day') return 0.12;
  if (pref === 'night') return 0.9;
  return innings === 1 ? (legal / 120) * 0.5 : 0.8 + Math.min(1, legal / 40) * 0.2;
}

const CAMS: Record<Cam, string> = { tv: 'TV', stumps: 'Stumps', batter: 'Batter', above: 'Above' };

export function Stage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ground = useRef<Ground | null>(null);
  const [mode, setMode] = useState<'loading' | '3d' | 'flat'>('loading');
  const [moment, setMoment] = useState<{ ball: Ball; n: number } | null>(null);
  const { game, balls, conn, viewers, delay, tab, shots, themePref, lostAt, stale, big, cam, at } = useShown();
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

  const night = document.documentElement.dataset.theme === 'night';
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
    ground.current.setLight(lightOf(inn.no, inn.legal, themePref), first.current);
    first.current = false;
  }, [inn?.no, inn?.legal, themePref, mode]);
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
    setTimeout(() => setMoment({ ball: b, n }), 420);
    setTimeout(() => setMoment((m) => (m?.n === n ? null : m)), 2300);
  }), []);

  const drag = useRef<{ x: number; a: number } | null>(null);
  const last = balls.at(-1);
  const word = moment && (moment.ball.wicket ? { caught: 'Caught', bowled: 'Bowled', lbw: 'LBW', 'run out': 'Run out', stumped: 'Stumped' }[moment.ball.wicket.kind] : moment.ball.runsBat === 6 ? 'Six' : 'Four');

  return (
    <section className={`stage ${conn === 'tunnel' ? 'dark' : ''} ${tab !== 'live' ? 'tucked' : ''} ${moment ? 'loud' : ''}`} aria-label="The ground">
      {mode !== 'flat' && (
        <canvas ref={canvas} aria-hidden="true"
          onPointerDown={(e) => { drag.current = { x: e.clientX, a: ground.current?.orbitAngle ?? 0 }; }}
          onPointerMove={(e) => drag.current && ground.current?.setOrbit(drag.current.a - (e.clientX - drag.current.x) / 260)}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}
        />
      )}
      {mode === 'flat' && <div className="flat"><GroundMap balls={shots ? shown : last ? [last] : []} label={last ? `Last ball: ${ballWords(last)}` : 'The ground'} /></div>}

      {word && <div className={`moment ${moment!.ball.wicket ? 'out' : moment!.ball.runsBat === 6 ? 'six' : 'four'}`} key={moment!.n} aria-hidden="true"><span>{word}</span><MomentDetail b={moment!.ball} /></div>}

      <p className="onair"><i className={`pulse ${at != null ? '' : conn}`} />{at != null ? <b>Rewound</b> : conn === 'live' ? <><b>Live</b>{viewers > 0 && <span className="w">{viewers.toLocaleString('en-IN')} watching</span>}{delay != null && <span className="ms" title="How long a ball takes to travel from our server to this screen">{delay} ms delay</span>}</> : <b>{conn === 'tunnel' ? 'No network' : conn === 'lost' ? 'Reconnecting' : 'Connecting'}</b>}</p>
      {last && mode === '3d' && <div className="stage-tools">
        {!shots && <button className="glass" onClick={() => playReplay([last])}><Icon name="replay" size={18} />Replay</button>}
        {!shots && at == null && balls.length > 6 && <button className="glass" onClick={startRewind}><Icon name="rewind" size={18} />Rewind</button>}
        {(big || shots) && <button className={`glass ${shots ? 'on' : ''}`} aria-pressed={!!shots} onClick={() => set({ shots: shots ? null : { seqs: null, label: 'Every scoring shot this innings' } })}><Icon name={shots ? 'back' : 'shots'} size={18} />{shots ? 'Back to play' : 'All shots'}</button>}
        <button className="glass" aria-expanded={big} onClick={resize}><Icon name={big ? 'shrink' : 'expand'} size={18} />{big ? 'Smaller' : 'Bigger'}</button>
      </div>}
      {big && !shots && mode === '3d' && conn !== 'tunnel' && <div className="cams" role="group" aria-label="Camera">{(Object.keys(CAMS) as Cam[]).map((c) => <button key={c} aria-pressed={cam === c} onClick={() => set({ cam: c })}>{CAMS[c]}</button>)}</div>}
      {shots && <div className="key"><p>{shots.label}</p><span className="k-run">Runs</span><span className="k-four">Four</span><span className="k-six">Six</span><span className="k-out">Wicket</span></div>}

      {conn === 'tunnel' && <Tunnel since={lostAt!} />}
      {(conn === 'lost' || (stale && conn !== 'tunnel' && conn !== 'live')) && (
        <p className="notice" role="status">{stale ? `You're offline. This is the score at ${clock(stale)}.` : 'Connection lost. Reconnecting, and no ball will be missed.'}</p>
      )}
    </section>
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

/** The scoreboard under the ground. It says in words what each number is. */
export function Scoreboard() {
  const { game, balls } = useShown();
  const inn = game?.current, shown = inn?.overs.at(-1) ?? game?.innings[0]?.overs.at(-1);
  if (!game || !inn) return null;
  const sc = scoreOf(inn, game.meta.overs), other = game.innings.find((i) => i !== inn), end = game.result;
  const list = shown ? balls.filter((b) => shown.seqs.includes(b.seq)) : [];
  const left = Math.max(0, 6 - (shown?.legal ?? 0));
  // In a chase, the fairest yardstick is what the other side had after the same number of balls.
  const then = inn.no === 2 && !end && inn.legal ? balls.findLast((b) => b.game === game.meta.game && b.innings === 1 && b.score.legalBalls <= inn.legal)?.score : null;
  return (
    <section className={`scoreboard printed ${sc.target ? 'chase' : ''}`} data-team={inn.batting} aria-label="Score">
      <div className="side">
        <p className="team"><Crest code={inn.batting} size={26} /><strong>{TEAMS[inn.batting].name}</strong><span>{oversPhrase(inn.legal)}</span></p>
        <p className="runs" aria-label={`${sc.runs} runs for ${sc.wickets} wickets`}><span key={sc.runs} className="tick">{sc.runs}</span><i>/</i><span key={`w${sc.wickets}`} className="tick">{sc.wickets}</span></p>
      </div>
      <figure className="how"><OverBars inn={inn} other={other} overs={game.meta.overs} /><figcaption>Runs in each over{other && <span><i />{TEAMS[other.batting].city}</span>}</figcaption></figure>
      <div className="state">
        <p className="need">{end ? <b>{end.text}</b> : sc.need != null ? <><b>{sc.need} run{sc.need === 1 ? '' : 's'}</b> needed from <b>{sc.ballsLeft} ball{sc.ballsLeft === 1 ? '' : 's'}</b></> : <>Scoring <b>{sc.runRate.toFixed(1)}</b> runs an over</>}</p>
        <p className="other">{other ? `${TEAMS[other.batting].city} made ${tally(other)}${then ? `, and had ${then.runs}/${then.wickets} at this point` : ''}` : `${TEAMS[inn.bowling].name} bat next`}</p>
        {sc.target && <div className="goal" aria-hidden="true"><i style={{ width: `${Math.min(100, (sc.runs / sc.target) * 100)}%` }} />{then && <u style={{ left: `${Math.min(100, (then.runs / sc.target) * 100)}%` }} />}</div>}
      </div>
      <div className="over" role="group" aria-label={shown ? `Over ${shown.over}: ${list.map(ballWords).join(', ')}` : 'Waiting for the first ball'}>
        <p>{shown && !left ? `Over ${shown.over}, finished` : `This over`}{shown && <span>{shown.runs} run{shown.runs === 1 ? '' : 's'}</span>}</p>
        <div className="marks">
          {list.map((b, i) => <BallMark key={b.seq} ball={b} enter={i === list.length - 1} />)}
          {Array.from({ length: left }, (_, i) => <span key={`e${i}`} className="mark empty" aria-hidden="true" />)}
        </div>
      </div>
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
