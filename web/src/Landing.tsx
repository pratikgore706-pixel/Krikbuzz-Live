/**
 * The front page is one ball in very slow motion, and the scroll is the clock: a leather ball in the dark, the floodlights, the bounce,
 * the bat, and then the ball comes straight through your screen. Time stops with the glass in the air, and the page ends there.
 * The film itself is in ./film. A phone too slow for it gets the same shots as still pictures, and someone who asked their
 * phone for less movement gets only the last one.
 */
import { Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
import { TEAMS, type TeamCode } from '@shared/teams';
import { oversPhrase, tally } from '@shared/engine';
import type { Ball, GameMeta, Score } from '@shared/types';
import type { Ground } from './scene';
import type { Film } from './film/film';
import { api } from './api';
import { openSheet, useStore } from './store';
import { Crest, Dialog, Icon, Toast } from './bits';
import { Sheets, fetchRest } from './lazy';
import { EarlierSkeleton, MatchesSkeleton, SheetSkeleton } from './skeleton';
import { arrived, ready as show } from './boot';
import { Header } from './Header';
import './landing.css';

interface Row { id: string; status: string; lastSeq: number; game: number; teams: [TeamCode, TeamCode] | null; battingTeam: TeamCode | null; score: Score | null; venue: string | null; viewers: number; result: { text: string } | null }
interface Old { id: string; game: number; meta: GameMeta; result: { text: string } | null; scores: { team: TeamCode; runs: number; wickets: number; overs: string }[] }
type Open = (id: string) => (e: React.MouseEvent) => void;
const calm = matchMedia('(prefers-reduced-motion: reduce)'), touch = matchMedia('(pointer: coarse)').matches;
/** The moments kept as pictures, for the first look and for slow phones. */
export const SHOTS = [0, 0.1, 0.2, 0.3, 0.39, 0.45, 0.535, 0.58, 0.68, 0.75, 0.806, 0.83, 1];
const still = (i: number, tall: boolean) => `/film/${tall ? 'tall' : 'wide'}-${String(i).padStart(2, '0')}.webp`;
/** How far the film is for a share of the page scrolled. It hurries through the air and takes its time over the breaking glass. */
const PACE = [[0, 0], [0.1, 0.11], [0.3, 0.34], [0.5, 0.56], [0.6, 0.72], [0.67, 0.787], [0.8, 0.835], [0.9, 0.9], [1, 1]] as const;
const reel = (x: number) => { const i = Math.max(1, PACE.findIndex((p) => p[0] >= x)), [a, b] = [PACE[i - 1]!, PACE[i]!]; return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]); };
/** A computer that draws 3D without a graphics card would crawl through the film, so it gets the pictures straight away. */
function plain() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info'), name = gl && String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !name || (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name) && !('__draw' in window));
  } catch { return true; }
}
const part = (u: number, a: number, b: number) => Math.min(1, Math.max(0, (u - a) / (b - a)));

export default function Landing({ go }: { go: (p: string) => void }) {
  const { user, sheet } = useStore();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fast, setFast] = useState<{ game: number; at: number; speed: number } | null>(null);
  const [list, setList] = useState(false);
  const [away, setAway] = useState(false), [idle, setIdle] = useState(false), [seen, setSeen] = useState(false);
  const [mode, setMode] = useState<'wait' | 'film' | 'stills'>('wait');
  const [ready, setReady] = useState(false);
  const [tall, setTall] = useState(innerWidth / innerHeight < 1.05);
  const canvas = useRef<HTMLCanvasElement>(null), root = useRef<HTMLDivElement>(null), tale = useRef<HTMLDivElement>(null), ground = useRef<Ground | null>(null), film = useRef<Film | null>(null), repaint = useRef(() => {});
  const moving = !calm.matches;

  useEffect(() => {
    document.title = 'Krikbuzz Live, cricket you can see, ask and replay';
    const load = () => api<{ matches: Row[] }>('/matches').then((r) => { setRows(r.matches); setError(null); }).catch((e) => setError(e.message));
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 3000);
    return () => clearInterval(t);
  }, []);

  // The loading screen stays until the first picture is up and the film can run, but a slow phone is not kept waiting for the film.
  useEffect(() => { if (seen && mode !== 'wait') { show(); fetchRest(); } }, [seen, mode]);
  useEffect(() => { const t = setTimeout(() => { show(); fetchRest(); }, 5000); return () => clearTimeout(t); }, []);

  // The film is fetched after the words are on the page. Until it is ready there is a picture of its first moment.
  useEffect(() => {
    let dead = false;
    const off: (() => void)[] = [];
    if (plain()) { setMode('stills'); return; }
    void (async () => {
      try {
        const [{ Ground }, { Film }] = await Promise.all([import('./scene'), import('./film/film')]);
        await Promise.all(['790 expanded 46px', '790 46px', '640 46px', '800 46px'].map((f) => document.fonts?.load(`${f} 'Anek Latin Variable'`))).catch(() => {});
        if (dead || !canvas.current) return;
        arrived(0.88);
        const g = new Ground(canvas.current), f = new Film(g, matchMedia('(max-width: 899px)').matches);
        g.still = f.still = !moving;
        g.director = f;
        ground.current = g;
        film.current = f;
        Object.assign(window, { __ground: g, __film: f });
        const look = () => { g.setVisible(!document.hidden); if (!moving) setTimeout(() => { if (!dead) g.setVisible(false); }, 700); };
        look();
        document.addEventListener('visibilitychange', look);
        addEventListener('resize', look);
        repaint.current = look;
        off.push(() => { document.removeEventListener('visibilitychange', look); removeEventListener('resize', look); }, () => f.dispose(), () => g.dispose());
        f.onFirst = () => { if (!dead) setMode('film'); };
        f.onSlow = () => { if (!dead) { repaint.current = () => {}; removeEventListener('resize', look); document.removeEventListener('visibilitychange', look); g.setVisible(false); setMode('stills'); } };
        setReady(true);
      } catch (e) { console.warn('3D film unavailable', e); if (!dead) setMode('stills'); }
    })();
    return () => { dead = true; off.forEach((f) => f()); ground.current = film.current = null; };
  }, []);

  // The boards in the stadium carry the live score, and the word in flight is the speed of its fastest ball so far.
  const demo = rows?.find((m) => m.id === 'demo'), s = demo?.score, bat = demo?.battingTeam;
  useEffect(() => {
    if (!demo?.lastSeq) return;
    const known = fast?.game === demo.game ? fast : null;
    void api<{ balls: Ball[] }>(`/matches/demo/balls?since=${known?.at ?? Math.max(0, demo.lastSeq - 300)}`).then((r) => {
      const mine = r.balls.filter((b) => b.game === demo.game);
      if (mine.length) setFast({ game: demo.game, at: mine.at(-1)!.seq, speed: Math.max(known?.speed ?? 0, ...mine.map((b) => b.speed)) });
    }).catch(() => {});
  }, [demo?.lastSeq]);
  useEffect(() => {
    if (!ready || !s || !bat || !demo?.teams) return;
    const other = demo.teams.find((t) => t !== bat)!, day = (t: TeamCode) => TEAMS[t].day;
    ground.current?.setTeams({ batting: day(bat), bowling: day(other), home: day(bat), away: day(other), battingName: TEAMS[bat].name, bowlingName: TEAMS[other].name });
  }, [ready, bat]);
  useEffect(() => { if (ready && s && bat) { ground.current?.setScore(tally(s), TEAMS[bat].name, TEAMS[bat].day); if (!moving) repaint.current(); } }, [ready, s?.runs, s?.wickets, bat]);
  useEffect(() => { if (ready && fast) film.current?.speed(`${Math.round(fast.speed)} km/h`); }, [ready, fast?.speed]);

  // The scroll is the clock. The words follow the film, not the finger, so the two never drift apart.
  useEffect(() => {
    let raf = 0, first = true, pause = 0;
    const words = (u: number) => {
      const st = root.current?.style;
      if (!st) return;
      st.setProperty('--gone', String(moving ? part(u, 0.045, 0.11) : 1));
      st.setProperty('--end', String(part(u, 0.885, 0.985)));
      root.current!.toggleAttribute('data-end', u > 0.93);
      root.current!.querySelectorAll<HTMLElement>('.shots img').forEach((im) => { const i = +im.dataset.i!; im.style.opacity = String(i ? part(u, SHOTS[i - 1]! + (SHOTS[i]! - SHOTS[i - 1]!) * 0.45, SHOTS[i]! - (SHOTS[i]! - SHOTS[i - 1]!) * 0.1) : 1); });
      setAway(u > 0.08);
    };
    const see = () => {
      raf = 0;
      if (!tale.current) return;
      const room = tale.current.offsetHeight - innerHeight, u = !moving || room < 10 ? 1 : reel(Math.min(1, Math.max(0, scrollY / room)));
      setTall(innerWidth / innerHeight < 1.05);
      if (film.current) { film.current.want = u; if (first) film.current.u = u; film.current.onFrame = words; }
      if (!film.current || mode !== 'film') words(u);
      if (film.current) first = false;
      // Someone who stops half way is told that there is more.
      root.current?.style.setProperty('--told', String(u));
      clearTimeout(pause);
      setIdle(false);
      if (moving && u > 0.06 && u < 0.9) pause = window.setTimeout(() => setIdle(true), 1100);
    };
    const on = () => { raf ||= requestAnimationFrame(see); };
    see();
    addEventListener('scroll', on, { passive: true });
    addEventListener('resize', on);
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on); cancelAnimationFrame(raf); clearTimeout(pause); };
  }, [ready, mode]);
  const point = (held: boolean) => (e: React.PointerEvent) => film.current?.pointer((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2, held);

  const open: Open = (id) => (e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(`/m/${id}`); scrollTo(0, 0); };
  const live = s && bat ? { s, t: bat } : null;
  const next = (e: React.MouseEvent) => { e.preventDefault(); scrollBy({ top: innerHeight * 0.95, behavior: moving ? 'smooth' : 'auto' }); };

  const join = <button className="btn ghost join" onClick={() => openSheet({ kind: 'login', mode: 'signup' })}>Join free</button>;
  const tour = <a className="btn ghost" href="/m/demo#tour" onClick={open('demo#tour')}><Icon name="route" size={20} />Show me around</a>;
  const all = <button className="btn ghost all" onClick={() => setList(true)}>All matches</button>;

  return (
    <div className={`front ${away ? 'going' : ''} ${moving ? '' : 'calm'}`} ref={root} onPointerMove={point(false)} onPointerDown={point(true)}>
      <Header>
        <button className="btn list-btn" onClick={() => setList(true)}>Matches</button>
        {away && <a className="go mini-go" href="/m/demo" onClick={open('demo')}>Watch live</a>}
      </Header>
      <main>
        <div className="tale" ref={tale}>
          <div className={`screen ${mode}`}>
            <div className="shots" aria-hidden="true">
              {(mode === 'stills' && moving ? SHOTS.map((_, i) => i) : [moving ? 0 : SHOTS.length - 1]).map((i) => <img key={`${i}${tall}`} data-i={i} src={still(i, tall)} alt="" onLoad={() => { arrived(0.75); setSeen(true); }} onError={() => setSeen(true)} style={{ opacity: i && moving ? 0 : 1 }} />)}
            </div>
            <canvas ref={canvas} aria-hidden="true" />
            <section className="hero" inert={away || !moving}>
              <h1>One ball.</h1>
              <p>Live cricket, played out in 3D the moment each ball is bowled. Free, and no account needed.</p>
              <div className="ways"><a className="go" href="/m/demo" onClick={open('demo')}>Watch the live match</a>{!user && join}{tour}{all}</div>
            </section>
            <section className="end" id="end">
              <h2 aria-label="Too live for your screen.">{['Too live for', 'your screen.'].map((w, i) => <span key={w} aria-hidden="true" style={{ '--i': i } as CSSProperties}>{w}</span>)}</h2>
              <div>
                <p>Watch every ball in 3D. Call the next over, ask the match anything, and talk to the crowd.</p>
                {live && <a className="now-on printed" data-team={live.t} href="/m/demo" onClick={open('demo')}><Crest code={live.t} size={38} /><b>{tally(live.s)}</b><span><strong>{TEAMS[live.t].name}</strong><small>{demo!.result ? demo!.result.text : live.s.need != null ? <>{live.s.need} needed from {live.s.ballsLeft}<span> ball{live.s.ballsLeft === 1 ? '' : 's'}</span></> : <>{oversPhrase(live.s.legalBalls)}<span> bowled</span></>}</small></span>{!demo!.result && <i><i className="pulse live" />Live</i>}</a>}
                <div className="ways">
                  <a className="go" href="/m/demo" onClick={open('demo')}>Watch the live match</a>
                  {!user && join}{tour}{all}
                </div>
                {moving && <button className="btn again" onClick={() => scrollTo({ top: 0, behavior: 'smooth' })}><Icon name="replay" size={19} />Bowl it again</button>}
              </div>
            </section>
            {moving && <a className="cue" href="#end" onClick={next} inert={away}><i /><b>{touch ? 'Swipe up to begin' : 'Scroll to begin'}</b><Icon name="down" size={24} /></a>}
            {moving && <p className={`cue more ${idle ? 'on' : ''}`} aria-hidden="true"><b>Keep {touch ? 'swiping' : 'scrolling'}</b><i className="seam"><i /></i></p>}
          </div>
        </div>
      </main>
      {list && <Matches rows={rows} error={error} open={open} close={() => setList(false)} />}
      <Toast />
      {sheet && <Suspense fallback={<SheetSkeleton />}><Sheets /></Suspense>}
    </div>
  );
}

/** Every match: the live one, any that are coming up, and the ones just played, still there to open, replay and ask about. */
function Matches({ rows, error, open, close }: { rows: Row[] | null; error: string | null; open: Open; close: () => void }) {
  const [old, setOld] = useState<Old[] | null>(null);
  useEffect(() => { void api<{ games: Old[] }>('/matches/demo/earlier').then((r) => setOld(r.games)).catch(() => setOld([])); }, []);
  return (
    <Dialog title="Matches" onClose={close} wide>
      {error && !rows && <p className="err" role="alert">{error}</p>}
      {!rows && !error && <MatchesSkeleton />}
      <div className="games">{rows?.map((m) => (
        <a key={m.id} href={`/m/${m.id}`} onClick={open(m.id)} className={`game ${m.status}`}>
          {m.teams ? <>
            <p className="st">{m.status === 'live' ? <><i className="pulse live" /><b>Live now</b></> : <b>Finished</b>}<span>{m.venue}</span></p>
            <div>{m.teams.map((t) => <p key={t} className={`printed ${t === m.battingTeam ? 'bat' : ''}`} data-team={t}><Crest code={t} size={40} /><strong>{TEAMS[t].name}</strong>{t === m.battingTeam && m.score && <b>{tally(m.score)}<small>{oversPhrase(m.score.legalBalls)}</small></b>}</p>)}</div>
            <span className="go">{m.status === 'live' ? 'Watch live' : m.result?.text ?? 'See the scorecard'}</span>
          </> : <><p className="st"><b>Coming up</b></p><div><p><strong>Exhibition match</strong></p></div><p className="wait">It starts when the match admin begins it. Open the page and it will come alive by itself.</p></>}
        </a>
      ))}</div>
      {!old && <div className="earlier"><EarlierSkeleton /></div>}
      {!!old?.length && <div className="earlier">
        <h3>Missed one? Watch it again</h3>
        <p>Play a finished match from its first ball, read the scorecard or ask about it.</p>
        <ul>{old.slice(0, 12).map((g) => (
          <li key={g.id}><a href={`/m/${g.id}`} onClick={open(g.id)}>
            {g.scores.map((s) => <span key={s.team}><Crest code={s.team} size={28} /><strong>{TEAMS[s.team].name}</strong><b>{tally(s)}</b></span>)}
            <small>{g.result?.text}</small><i>Watch again</i>
          </a></li>
        ))}</ul>
      </div>}
      <p className="fine">The teams and players are made up. A cricket simulator bowls a ball every few seconds, day and night, so there is always a match to watch.</p>
    </Dialog>
  );
}
