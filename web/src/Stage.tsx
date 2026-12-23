import { useEffect, useRef, useState } from 'react';
import { TEAMS } from '@shared/teams';
import { isLeftHanded, scoreOf, oversText } from '@shared/engine';
import type { Ball } from '@shared/types';
import type { Ground } from './scene';
import { get, onBall, onReplay, set, useStore } from './store';
import { enterTunnel, leaveTunnel } from './live';
import { BallMark, Crest, GroundMap, Icon, ballWords, clock } from './bits';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** How far the day has gone: afternoon through innings one, dusk at the break, floodlit after. */
export function lightOf(innings: 1 | 2, legal: number, pref: string) {
  if (pref === 'day') return 0.12;
  if (pref === 'night') return 0.9;
  return innings === 1 ? (legal / 120) * 0.5 : 0.66 + Math.min(1, legal / 40) * 0.34;
}

export function Stage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ground = useRef<Ground | null>(null);
  const [mode, setMode] = useState<'loading' | '3d' | 'flat'>('loading');
  const [moment, setMoment] = useState<{ ball: Ball; n: number } | null>(null);
  const { game, balls, conn, tab, shots, themePref, lostAt, stale } = useStore();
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
        off.push(onBall((b) => g.playBall(b, isLeftHanded(b.striker))), onReplay((list) => g.playMany(list, (b) => isLeftHanded(b.striker))));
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
    ground.current.setTeams({ batting: TEAMS[inn.batting][k], bowling: TEAMS[inn.bowling][k], home: TEAMS[home].day, away: TEAMS[away].day });
  }, [teams, mode]);
  const first = useRef(true);
  useEffect(() => {
    if (!inn || !ground.current) return;
    ground.current.setLight(lightOf(inn.no, inn.legal, themePref), first.current);
    first.current = false;
  }, [inn?.no, inn?.legal, themePref, mode]);
  const shown = shots ? balls.filter((b) => (shots.seqs ? shots.seqs.includes(b.seq) : b.innings === (balls.at(-1)?.innings ?? 1))) : [];
  useEffect(() => { ground.current?.setShots(shown); ground.current?.setView(shots ? 'shots' : 'live'); }, [shots, shots && shown.length, mode]);

  useEffect(() => onBall((b) => {
    if (!b.wicket && !(b.boundary && b.runsBat >= 4)) return;
    const n = b.seq;
    setTimeout(() => setMoment({ ball: b, n }), 420);
    setTimeout(() => setMoment((m) => (m?.n === n ? null : m)), 2300);
  }), []);

  const drag = useRef<{ x: number; a: number } | null>(null);
  const last = balls.at(-1);
  const sc = inn && scoreOf(inn, game!.meta.overs);
  const other = game?.innings.find((i) => i !== inn);
  const word = moment && (moment.ball.wicket ? { caught: 'Caught', bowled: 'Bowled', lbw: 'LBW', 'run out': 'Run out', stumped: 'Stumped' }[moment.ball.wicket.kind] : moment.ball.runsBat === 6 ? 'Six' : 'Four');

  return (
    <section className={`stage ${conn === 'tunnel' ? 'dark' : ''} ${tab !== 'live' ? 'slim' : ''} ${moment ? 'loud' : ''}`} aria-label="The ground">
      {mode !== 'flat' && (
        <canvas ref={canvas} aria-hidden="true"
          onPointerDown={(e) => { drag.current = { x: e.clientX, a: ground.current?.orbitAngle ?? 0 }; }}
          onPointerMove={(e) => drag.current && ground.current?.setOrbit(drag.current.a - (e.clientX - drag.current.x) / 260)}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}
        />
      )}
      {mode === 'flat' && <div className="flat"><GroundMap balls={shots ? shown : last ? [last] : []} label={last ? `Last ball: ${ballWords(last)}` : 'The ground'} /></div>}

      {word && <div className={`moment ${moment!.ball.wicket ? 'out' : moment!.ball.runsBat === 6 ? 'six' : 'four'}`} key={moment!.n} aria-hidden="true"><span>{word}</span></div>}

      {inn && sc && (
        <div className="score">
          <div className="team"><Crest code={inn.batting} size={26} /><strong>{TEAMS[inn.batting].name}</strong></div>
          <p className="runs" aria-label={`${sc.runs} for ${sc.wickets}`}>
            <span key={sc.runs} className="tick">{sc.runs}</span><i>/</i><span key={`w${sc.wickets}`} className="tick">{sc.wickets}</span>
          </p>
          <p className="under">
            <b>{oversText(inn.legal)}</b> overs <span className="gap" /> {sc.need != null && !game!.result ? <><b>{sc.need}</b> needed off <b>{sc.ballsLeft}</b></> : game!.result ? <b>{game!.result.text}</b> : <>run rate <b>{sc.runRate.toFixed(2)}</b></>}
          </p>
          {other && <p className="other">{TEAMS[other.batting].name} {other.runs}/{other.wickets}</p>}
        </div>
      )}

      <div className="stage-tools">
        <button className={`glass ${shots ? 'on' : ''}`} aria-pressed={!!shots} onClick={() => set({ shots: get().shots ? null : { seqs: null, label: 'Every scoring shot this innings' } })}>
          <Icon name="shots" size={19} /> {shots ? 'Back to play' : 'Shot map'}
        </button>
        {conn !== 'tunnel' && !shots && <button className="glass" onClick={enterTunnel} title="Cut your own connection, then see how the app catches you up"><Icon name="tunnel" size={19} /> Cut my network</button>}
      </div>
      {shots && <div className="key"><p>{shots.label}</p><span className="k-run">Runs</span><span className="k-four">Four</span><span className="k-six">Six</span><span className="k-out">Wicket</span></div>}

      {conn === 'tunnel' && <Tunnel since={lostAt!} />}
      {(conn === 'lost' || (stale && conn !== 'tunnel' && conn !== 'live')) && (
        <p className="notice" role="status">{stale ? `You're offline. This is the score at ${clock(stale)}.` : 'Connection lost. Reconnecting, and no ball will be missed.'}</p>
      )}
    </section>
  );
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

/** The boundary board under the ground: this over, ball by ball. */
export function OverBoard() {
  const { game, balls } = useStore();
  const inn = game?.current, shown = inn?.overs.at(-1) ?? game?.innings[0]?.overs.at(-1);
  if (!game || !inn) return null;
  const list = shown ? balls.filter((b) => shown.seqs.includes(b.seq)) : [];
  const left = Math.max(0, 6 - (shown?.legal ?? 0));
  return (
    <div className="board" aria-label={shown ? `Over ${shown.over}: ${list.map(ballWords).join(', ')}` : 'Waiting for the first ball'} role="group">
      <p><b>Over {shown?.over ?? 1}</b><span>{shown ? `${shown.runs} run${shown.runs === 1 ? '' : 's'}` : ''}</span></p>
      <div className="marks">
        {list.map((b, i) => <BallMark key={b.seq} ball={b} enter={i === list.length - 1} />)}
        {Array.from({ length: left }, (_, i) => <span key={`e${i}`} className="mark empty" aria-hidden="true" />)}
      </div>
    </div>
  );
}
