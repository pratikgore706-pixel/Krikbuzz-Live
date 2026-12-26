/**
 * The front page is one over of cricket. Scrolling bowls it: six balls, each one a real ball from
 * the match being played right now, and each one shows a different thing the app can do.
 * The afternoon turns to night on the way down, the way a day-night match does.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TEAMS, type TeamCode } from '@shared/teams';
import { applyDelivery, isLeftHanded, oversPhrase, predictionPoints, replay, tally } from '@shared/engine';
import { lineFor } from '@shared/commentary';
import { storyOf } from '@shared/story';
import { BUCKETS, type Ball, type Bucket, type GameMeta, type Lang, type Score } from '@shared/types';
import type { Ground, Pose } from './scene';
import { api } from './api';
import { openSheet, useStore, type Fact } from './store';
import { BallMark, Crest, Icon, Logo, ballKind, teamVar, Toast } from './bits';
import { ALTS, Hundred, Sheets, chanceFor } from './Sheets';
import { Header } from './Header';
import { LANG_NAMES } from './Menu';
import { withProof } from './Talk';
import { Star } from './Player';
import { canSpeak, hush, speak } from './voice';
import { SAMPLE } from './sample';
import './landing.css';

interface Row { id: string; status: string; lastSeq: number; game: number; teams: [TeamCode, TeamCode] | null; battingTeam: TeamCode | null; score: Score | null; venue: string | null; viewers: number; result: { text: string } | null }
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 899px)');

const POSES: Pose[] = [
  { pos: [0, 46, 128], look: [0, 9, -12], fov: 40, follow: 0 },
  { pos: [0, 23, 84], look: [0, 7, -14], fov: 36, follow: 0.3 },
  { pos: [-34, 5, 52], look: [4, 9, -16], fov: 44, follow: 0.2 },
  { pos: [0, 176, 42], look: [0, 0, 2], fov: 44, follow: 0 },
  { pos: [15, 5.5, 3], look: [0, 1.6, -10], fov: 38, follow: 0.12 },
  { pos: [46, 17, 40], look: [-4, 5, -14], fov: 40, follow: 0.3 },
  { pos: [-7, 9, 40], look: [0, 12, -20], fov: 46, follow: 0.55 },
];
const KINDS = ['four', 'dot', 'one', 'wicket', 'two', 'six'] as const;
const isKind = (b: Ball, k: (typeof KINDS)[number]) => (k === 'one' || k === 'two' ? ballKind(b) === 'run' && b.runs === (k === 'one' ? 1 : 2) && !!b.shot : ballKind(b) === k) ;
const NAMES = ['See it', 'Never miss it', 'Ask it', 'Change it', 'Hear it', 'Call it'];
// Seen from straight above, a tall screen needs a much wider lens to hold the whole ground.
const wide3 = (i: number) => POSES[i]!.fov * (i === 3 && narrow.matches ? 1.3 : 1);
const smooth = (t: number) => t * t * (3 - 2 * t);

interface Old { id: string; game: number; meta: GameMeta; result: { text: string } | null; scores: { team: TeamCode; runs: number; wickets: number; overs: string }[] }
/** Every match that has just been played, still there to open, replay and ask about. */
function Finished({ games, open }: { games: Old[]; open: (id: string) => (e: React.MouseEvent) => void }) {
  const [all, setAll] = useState(false);
  return (
    <div className="earlier">
      <h3>Missed one? Watch it again</h3>
      <p>Open a finished match to play it back from the first ball, read its scorecard or ask about it.</p>
      <ul>{games.slice(0, all ? 12 : 4).map((g) => (
        <li key={g.id}><a href={`/m/${g.id}`} onClick={open(g.id)}>
          {g.scores.map((s) => <span key={s.team}><Crest code={s.team} size={28} /><strong>{TEAMS[s.team].name}</strong><b>{s.wickets >= 10 ? s.runs : `${s.runs}/${s.wickets}`}</b></span>)}
          <small>{g.result?.text}</small><i>Watch again</i>
        </a></li>
      ))}</ul>
      {!all && games.length > 4 && <button className="chip" onClick={() => setAll(true)}>Show {games.length - 4} more</button>}
    </div>
  );
}

export function Landing({ go }: { go: (p: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [old, setOld] = useState<Old[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pool, setPool] = useState<Ball[]>(SAMPLE);
  const [meta, setMeta] = useState<GameMeta | null>(null);
  const [at, setAt] = useState(0);
  const [dark, setDark] = useState(false);
  const [called, setCalled] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null), ground = useRef<Ground | null>(null), root = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    document.title = 'Krikbuzz Live, cricket you can see, ask and replay';
    const load = () => api<{ matches: Row[] }>('/matches').then((r) => { setRows(r.matches); setError(null); return r.matches; }).catch((e) => { setError(e.message); return null; });
    void api<{ games: Old[] }>('/matches/demo/earlier').then((r) => setOld(r.games)).catch(() => {});
    void load().then(async (m) => {
      const demo = m?.find((x) => x.id === 'demo');
      if (!demo) return;
      const [snap, old] = await Promise.all([api<{ meta: GameMeta | null }>('/matches/demo'), api<{ balls: Ball[] }>(`/matches/demo/balls?since=${Math.max(0, demo.lastSeq - 260)}`)]);
      setMeta(snap.meta);
      if (KINDS.every((k) => old.balls.some((b) => isKind(b, k)))) setPool(old.balls);
    }).catch(() => {});
    const t = setInterval(load, 3000);
    return () => { clearInterval(t); hush(); };
  }, []);

  // One real ball of each kind, the most recent, makes the over.
  const turn = useMemo(() => {
    const now = meta ? pool.filter((b) => b.game === meta.game) : [];
    // Flying stumps are the best thing to change, then any wicket, then any boundary.
    return now.findLast((b) => b.wicket?.kind === 'bowled') ?? now.findLast((b) => b.wicket) ?? now.findLast((b) => b.boundary && b.runsBat >= 4) ?? now.at(-1);
  }, [pool, meta]);
  const over = useMemo(() => KINDS.map((k) => (k === 'wicket' && turn?.wicket ? turn : pool.findLast((b) => isKind(b, k))!)), [pool, turn]);
  const live = useRef({ over, pool });
  live.current = { over, pool };
  const play = (b: Ball, speed = 1) => ground.current?.playMany([b], (x) => isLeftHanded(x.striker), speed);

  useEffect(() => {
    let dead = false;
    const off: (() => void)[] = [];
    void (async () => {
      try {
        const { Ground } = await import('./scene');
        await document.fonts?.load("800 46px 'Anek Latin Variable'").catch(() => {});
        if (dead || !canvas.current) return;
        const g = new Ground(canvas.current);
        ground.current = g;
        g.still = calm.matches;
        (window as any).__ground = g;
        g.setPose(POSES[0]!);
        g.setLight(0.05, true);
        const io = new IntersectionObserver(([e]) => g.setVisible(e!.isIntersecting && !document.hidden));
        io.observe(canvas.current);
        const vis = () => g.setVisible(!document.hidden);
        document.addEventListener('visibilitychange', vis);
        off.push(() => io.disconnect(), () => document.removeEventListener('visibilitychange', vis), () => g.dispose());
        setReady(true);
      } catch (e) { console.warn('3D ground unavailable', e); }
    })();
    return () => { dead = true; off.forEach((f) => f()); ground.current = null; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const b = over[0]!;
    ground.current?.setTeams({ batting: TEAMS[b.battingTeam].day, bowling: TEAMS[b.bowlingTeam].day, home: TEAMS[b.battingTeam].day, away: TEAMS[b.bowlingTeam].day, battingName: TEAMS[b.battingTeam].name, bowlingName: TEAMS[b.bowlingTeam].name });
    ground.current?.setScore(`${b.score.runs}/${b.score.wickets}`, TEAMS[b.battingTeam].name, TEAMS[b.battingTeam].day);
    ground.current?.setShots(pool.filter((x) => x.game === pool.at(-1)!.game));
  }, [ready, over]);

  const demo = rows?.find((m) => m.id === 'demo');
  // Who is batting and bowling at this moment, for the two big players.
  const [duel, setDuel] = useState<Ball | null>(null), face = duel ?? pool.at(-1)!;
  useEffect(() => {
    if (!demo?.lastSeq) return;
    void api<{ balls: Ball[] }>(`/matches/demo/balls?since=${demo.lastSeq - 1}`).then((r) => { const b = r.balls.at(-1); if (b) setDuel(b); }).catch(() => {});
  }, [demo?.lastSeq]);

  // The boards in the ground carry the score as it is now, the same as the card.
  useEffect(() => {
    if (!ready || !demo?.score || !demo.battingTeam) return;
    ground.current?.setScore(`${demo.score.runs}/${demo.score.wickets}`, TEAMS[demo.battingTeam].name, TEAMS[demo.battingTeam].day);
  }, [ready, over, demo]);

  // Scrolling moves the camera and the sun.
  useEffect(() => {
    let raf = 0;
    const see = () => {
      raf = 0;
      const parts = [...root.current!.querySelectorAll<HTMLElement>('[data-part]')], line = innerHeight * 0.5;
      let i = 0, f = 0;
      parts.forEach((p, n) => { const r = p.getBoundingClientRect(); if (r.top <= line) { i = n; f = Math.min(1, (line - r.top) / r.height); } });
      setAt(i);
      if (i === 6 && f > 0.72) setCalled(true);
      const g = ground.current;
      document.documentElement.dataset.theme = i >= 4 ? 'night' : 'day';
      if (!g) return;
      const a = POSES[i]!, b = POSES[Math.min(6, i + 1)]!, k = calm.matches ? 0 : smooth(Math.max(0, (f - 0.62) / 0.38)), m = (x: number, y: number) => x + (y - x) * k;
      g.setPose({ pos: [0, 1, 2].map((n) => m(a.pos[n]!, b.pos[n]!)) as Pose['pos'], look: [0, 1, 2].map((n) => m(a.look[n]!, b.look[n]!)) as Pose['look'], fov: m(wide3(i), wide3(Math.min(6, i + 1))), follow: a.follow });
      g.setLight(i >= 4 ? 0.8 + 0.2 * Math.min(1, (i - 4 + f) / 2) : 0.05 + 0.4 * Math.min(1, (i + f) / 4)); // the floodlights come on with the dark theme
      if (i !== 0) g.setShift(narrow.matches ? 0 : -0.2, narrow.matches ? 0.21 : 0); else g.setShift(0, narrow.matches ? 0.12 : 0.18);
      if (i !== 1) g.setOrbit(0);
      g.setView(i === 3 ? 'shots' : 'live');
    };
    const on = () => { raf ||= requestAnimationFrame(see); };
    see();
    addEventListener('scroll', on, { passive: true });
    addEventListener('resize', on);
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, [ready]);
  useEffect(() => { if (at !== 2) setDark(false); if (at !== 5) hush(); }, [at]);

  // Each ball is bowled when you reach it. The last one waits for your call.
  useEffect(() => {
    if (!ready || at === 0 || at === 3 || at === 6) return;
    const t = setTimeout(() => play(live.current.over[at - 1]!), 350);
    return () => clearTimeout(t);
  }, [at, ready]);
  useEffect(() => { if (called && ready) play(live.current.over[5]!, 0.85); }, [called, ready]);

  const open = (id: string) => (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(`/m/${id}`); scrollTo(0, 0); };
  const jump = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); const el = document.getElementById(id)!; scrollTo({ top: el.getBoundingClientRect().top + scrollY - (id.startsWith('ball') ? -innerHeight * 0.12 : 60), behavior: calm.matches ? 'auto' : 'smooth' }); el.focus({ preventScroll: true }); };
  const drag = useRef<{ x: number; a: number } | null>(null);
  const bowled = (n: number) => at > n || (at === n && (n < 6 || called));

  return (
    <div className="front" ref={root}>
      <Header>
        <a className="btn hide-small" href="#ball-1" onClick={jump('ball-1')}>What it does</a>
        <a className="btn hide-small" href="#matches" onClick={jump('matches')}>Matches</a>
      </Header>
      <main>
        <div className="day">
          <div className={`world ${dark ? 'dark' : ''}`}>
            <canvas ref={canvas} aria-hidden="true"
              onPointerDown={(e) => { drag.current = { x: e.clientX, a: ground.current?.orbitAngle ?? 0 }; }}
              onPointerMove={(e) => drag.current && ground.current?.setOrbit(drag.current.a - (e.clientX - drag.current.x) / 260)}
              onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }} />
            <nav className={`strip-over ${at ? 'on' : ''}`} aria-label="Features, as one over of six balls">
              {over.map((b, i) => (
                <a key={i} href={`#ball-${i + 1}`} onClick={jump(`ball-${i + 1}`)} aria-current={at === i + 1 ? 'step' : undefined}>
                  <span className="nm">{NAMES[i]}</span><span aria-hidden="true">{bowled(i + 1) ? <BallMark ball={b} enter={at > 0} /> : <i className="mark empty" />}</span>
                </a>
              ))}
            </nav>
          </div>

          <div className="acts">
            <section className="hero" data-part>
              <div>
                <div className="cast"><Star name={face.striker} team={face.battingTeam} part="bat" beat={demo?.lastSeq} /><Star name={face.bowler} team={face.bowlingTeam} part="bowl" beat={demo?.lastSeq} /></div>
                <h1><span>See every ball.</span> <span>Miss nothing.</span></h1>
                <p>Live cricket played out in 3D as it happens, in four languages. Free, and you can watch without an account.</p>
                <div className="start">
                  <a className="go" href="/m/demo" onClick={open('demo')}>Watch the live match</a>
                  {demo?.score && demo.battingTeam && <p className="now-on printed" data-team={demo.battingTeam}><Crest code={demo.battingTeam} size={34} /><b>{tally(demo.score)}</b><span><strong>{TEAMS[demo.battingTeam].name}</strong><small>{demo.result ? demo.result.text : demo.score.need != null ? `${demo.score.need} needed from ${demo.score.ballsLeft} ball${demo.score.ballsLeft === 1 ? '' : 's'}` : `${oversPhrase(demo.score.legalBalls)} bowled`}</small></span></p>}
                </div>
              </div>
              <a className="cue" href="#ball-1" onClick={jump('ball-1')}>Scroll to bowl an over<Icon name="down" /></a>
            </section>

            <Act n={1} ball={over[0]!} title="Every ball is played out in front of you" text="This is not a video. The bowler, the shot and the fielders are drawn from the match itself, the moment each ball is bowled. Drag the ground to look around.">
              <Watch over={over} play={play} />
            </Act>
            <Act n={2} ball={over[1]!} title="Lose your network, not the match" text="In a train, a lift or a packed stadium. When you are back, every ball you missed is put in order and told as a short story.">
              <Tunnel balls={pool.slice(-11)} dark={dark} setDark={setDark} here={at === 2} />
            </Act>
            <Act n={3} ball={over[2]!} title="Ask the match a question" text="Every answer shows its proof. Tap a yellow number and those exact balls are drawn on the ground.">
              <Ask show={(seqs) => ground.current?.setShots(pool.filter((b) => (seqs ? seqs.includes(b.seq) : b.game === pool.at(-1)!.game)))} />
            </Act>
            <Act n={4} ball={over[3]!} title="Change one ball and see what follows" text="Give any ball a different ending. The rest of the match is played out hundreds of times from there, on your own phone.">
              <Change pool={pool} meta={meta} ball={turn} here={at === 4} />
            </Act>
            <Act n={5} ball={over[4]!} title="Commentary in your language" text="Read it, or have it read to you while you cook or travel.">
              <Speak ball={over[4]!} />
            </Act>
            <Act n={6} ball={over[5]!} hide={!called} title="Predict, and climb the leaderboard" text="Five balls gone and 7 runs so far. How many will this over finish with?">
              <Call called={called} call={() => setCalled(true)} />
            </Act>
          </div>
        </div>

        <section className="after" id="matches" tabIndex={-1}>
          <h2>That was one over. The match is still on.</h2>
          {error && !rows && <p className="err" role="alert">{error}</p>}
          {!rows && !error && <div className="skel match" aria-label="Loading matches" />}
          <div className="games">{rows?.map((m) => (
            <a key={m.id} href={`/m/${m.id}`} onClick={open(m.id)} className={`game ${m.status}`}>
              {m.teams ? <>
                <p className="st">{m.status === 'live' ? <><i className="pulse live" /><b>Live now</b></> : <b>Finished</b>}<span>{m.venue}</span></p>
                <div>{m.teams.map((t) => <p key={t} className={`printed ${t === m.battingTeam ? 'bat' : ''}`} data-team={t}><Crest code={t} size={40} /><strong>{TEAMS[t].name}</strong>{t === m.battingTeam && m.score && <b>{m.score.wickets >= 10 ? m.score.runs : `${m.score.runs}/${m.score.wickets}`}<small>{oversPhrase(m.score.legalBalls)}</small></b>}</p>)}</div>
                <span className="go">{m.status === 'live' ? 'Watch live' : m.result?.text ?? 'See the scorecard'}</span>
              </> : <><p className="st"><b>Coming up</b></p><div><p><strong>Exhibition match</strong></p></div><p className="wait">It starts when the match admin begins it. Open the page and it will come alive by itself.</p></>}
            </a>
          ))}</div>
          {old.length > 0 && <Finished games={old} open={open} />}
        </section>

        <section className="after asked">
          <h2>Good to know</h2>
          <div>
            <details><summary>Is this a real match?<Icon name="down" /></summary><p>The teams and players are made up. A cricket simulator bowls a ball every three seconds, day and night, so there is always a match to watch.</p></details>
            <details><summary>Do I need an account?<Icon name="down" /></summary><p>Not to watch, listen or ask questions. An account lets you predict overs, earn points and join the chat. <button className="link" onClick={() => openSheet({ kind: 'login', mode: 'signup' })}>Create one</button></p></details>
            <details><summary>Will it work on a slow phone or a weak network?<Icon name="down" /></summary><p>There is no video to load. Each ball is a few numbers, and your phone draws the picture. A slow phone gets a simpler picture by itself, and the last scorecard opens with no network at all.</p></details>
            <details><summary>Can I trust the answers?<Icon name="down" /></summary><p>Every number is counted from the balls that were bowled, and you can tap it to see which ones. If the match cannot answer your question, it says so.</p></details>
          </div>
        </section>
      </main>
      <footer className="foot"><Logo size={44} /><p><b>Krikbuzz Live</b>Cricket you can see, ask and replay.</p><a className="go" href="/m/demo" onClick={open('demo')}>Watch the live match</a></footer>
      <Toast />
      <Sheets />
    </div>
  );
}

function Act({ n, ball, title, text, hide, children }: { n: number; ball: Ball; title: string; text: string; hide?: boolean; children: ReactNode }) {
  return (
    <section className="act" id={`ball-${n}`} data-part tabIndex={-1} aria-label={title}>
      <div className="pin"><div className="card">
        <header>{hide ? <i className="mark empty" /> : <BallMark ball={ball} />}<h2>{title}</h2></header>
        <p className="say">{text}</p>
        {children}
      </div></div>
    </section>
  );
}

// ---------- 1: watch ----------
function Watch({ over, play }: { over: Ball[]; play: (b: Ball) => void }) {
  const [on, setOn] = useState(0);
  const pick = [[0, 'A four'], [5, 'A six'], [3, 'A wicket'], [4, 'Two runs']] as const;
  return (
    <>
      <div className="opts" role="group" aria-label="Play a ball">{pick.map(([i, name]) => <button key={i} aria-pressed={on === i} onClick={() => { setOn(i); play(over[i]!); }}>{name}</button>)}</div>
      <p className="line" aria-live="polite">{lineFor(over[on]!, 'en')}</p>
    </>
  );
}

// ---------- 2: the network ----------
function Tunnel({ balls, dark, setDark, here }: { balls: Ball[]; dark: boolean; setDark: (v: boolean) => void; here: boolean }) {
  const [gone, setGone] = useState(0);
  const [back, setBack] = useState(false);
  const list = useRef(balls);
  if (!dark && !back) list.current = balls;
  const story = useMemo(() => (back ? storyOf(list.current.slice(0, Math.max(1, gone)), 'en') : null), [back]);
  useEffect(() => {
    if (!dark) return;
    const t = setInterval(() => setGone((g) => Math.min(list.current.length, g + 1)), 380);
    return () => clearInterval(t);
  }, [dark]);
  useEffect(() => { if (!here && !back) setGone(0); }, [here]);
  return (
    <div className="net">
      <div className="marks wrap" role="img" aria-label={back ? `${gone} balls recovered` : dark ? `${gone} balls missed` : 'Connected'}>
        {list.current.map((b, i) => (i < gone ? (back ? <span key={b.seq} style={{ animationDelay: `${i * 45}ms` }} className="found"><BallMark ball={b} /></span> : <i key={b.seq} className="mark lost">?</i>) : <i key={b.seq} className="mark empty" />))}
      </div>
      {story ? <ul className="told-here">{story.lines.slice(0, 3).map((l, i) => <li key={i}>{l.text}</li>)}</ul> : <p className="line">{dark ? `You are offline. The match goes on, and you have missed ${gone} ball${gone === 1 ? '' : 's'}.` : 'You are online. Try cutting the network.'}</p>}
      <button className="primary" onClick={() => { if (dark) { setBack(true); setDark(false); } else { setGone(0); setBack(false); setDark(true); } }} disabled={dark && !gone}>{dark ? 'Come back online' : back ? 'Cut it again' : 'Cut the network'}</button>
    </div>
  );
}

// ---------- 3: ask ----------
const ASKS = ['Who is the top scorer?', 'How many sixes in this match?', 'Who is likely to win?'];
function Ask({ show }: { show: (seqs: number[] | null) => void }) {
  const [q, setQ] = useState<string | null>(null);
  const [a, setA] = useState<{ answer: string; proof: Fact[] } | null>(null);
  const [lit, setLit] = useState<Fact | null>(null);
  const ask = async (text: string) => {
    setQ(text); setA(null); setLit(null); show(null);
    try { setA(await api('/matches/demo/ask', { question: text, lang: 'en' })); } catch (e: any) { setA({ answer: e.message, proof: [] }); }
  };
  return (
    <>
      <div className="opts" role="group" aria-label="Questions">{ASKS.map((x) => <button key={x} aria-pressed={q === x} onClick={() => ask(x)}>{x}</button>)}</div>
      {q && <p className="line answer" aria-live="polite">{!a ? 'Counting the balls…' : withProof(a.answer, a.proof ?? []).map((p, i) => (typeof p === 'string' ? p : <button key={i} className="num" aria-pressed={lit === p} aria-label={`${p.value}, ${p.label}. Show the balls on the ground`} onClick={() => { setLit(p); show(p.seqs); }}>{p.value}</button>))}</p>}
      {lit && <p className="fine">{lit.seqs.length} ball{lit.seqs.length === 1 ? '' : 's'} drawn on the ground: {lit.label}.</p>}
    </>
  );
}

// ---------- 4: what if ----------
function Change({ pool, meta, ball, here }: { pool: Ball[]; ball: Ball | undefined; meta: GameMeta | null; here: boolean }) {
  const now = meta ? pool.filter((b) => b.game === meta.game) : [];
  const opts = ball ? ALTS.filter((x) => (ball.wicket ? ['notout', 'four', 'six'] : ['dot', 'one', 'out']).includes(x.id)) : [];
  const [alt, setAlt] = useState<string | null>(null);
  const [sim, setSim] = useState<{ real: number; other: number; n: number } | null>(null);
  const seen = here || !!sim, pick = opts.find((o) => o.id === alt) ?? opts[0];
  useEffect(() => {
    if (!seen || !ball || !meta || !pick) return;
    let dead = false, n = 0, a = 0, b = 0;
    const before = now.filter((x) => x.seq < ball.seq);
    const make = (d: Parameters<typeof applyDelivery>[1]) => { const g = replay(meta, before); applyDelivery(g, d, ball.seq); return g; };
    // The first balls of this game may be older than what this page holds. Then there is nothing honest to replay.
    if (before[0] && before[0].score.legalBalls > 1) return;
    const g1 = make(ball), g2 = make(pick.make(ball));
    const step = () => {
      if (dead) return;
      a += chanceFor(g1, ball.battingTeam, 40).win; b += chanceFor(g2, ball.battingTeam, 40).win; n++;
      setSim({ real: a / n, other: b / n, n: n * 40 });
      if (n < 20) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return () => { dead = true; };
  }, [seen, ball?.seq, pick?.id]);
  if (!ball || !pick) return <p className="line">The next match is about to start. This opens with its first balls.</p>;
  const city = TEAMS[ball.battingTeam].city;
  return (
    <>
      <p className="line">{lineFor(ball, 'en')}</p>
      <div className="opts" role="group" aria-label="What if it had been">{opts.map((o) => <button key={o.id} aria-pressed={o === pick} onClick={() => setAlt(o.id)}>{o.label}</button>)}</div>
      <div className="versus"><div><small>What happened</small><b>{sim ? Math.round(sim.real) : 0}%</b><Hundred n={sim?.real ?? 0} colour="var(--ink2)" /></div><div><small>{pick.label}</small><b>{sim ? Math.round(sim.other) : 0}%</b><Hundred n={sim?.other ?? 0} colour={teamVar(ball.battingTeam)} /></div></div>
      <p className="fine">{city}'s chance of winning, after {(sim?.n ?? 0).toLocaleString('en-IN')} imagined matches each.</p>
    </>
  );
}

// ---------- 5: language ----------
function Speak({ ball }: { ball: Ball }) {
  return (
    <ul className="tongues">{(Object.keys(LANG_NAMES) as Lang[]).map((l) => (
      <li key={l}><p lang={l === 'hinglish' ? 'hi-Latn' : l}>{lineFor(ball, l)}</p><small lang={l === 'hinglish' ? 'en' : l}>{LANG_NAMES[l]}</small>{canSpeak && <button className="icon" aria-label={`Hear it in ${{ en: 'English', hinglish: 'Hinglish', hi: 'Hindi', mr: 'Marathi' }[l]}`} onClick={() => speak(lineFor(ball, l), l)}><Icon name="sound" /></button>}</li>
    ))}</ul>
  );
}

// ---------- 6: predict ----------
function Call({ called, call }: { called: boolean; call: () => void }) {
  const [pick, setPick] = useState<Bucket | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => { if (!called) return; const t = setTimeout(() => setDone(true), calm.matches ? 0 : 1500); return () => clearTimeout(t); }, [called]);
  const pts = pick && predictionPoints(pick, 13);
  return (
    <>
      <div className="buckets" role="group" aria-label="Runs in this over">{BUCKETS.map((b) => <button key={b} className={`bucket ${pick === b ? 'mine' : ''}`} aria-pressed={pick === b} disabled={called} onClick={() => { setPick(b); call(); }}><b>{b.replace('-', '–')}</b><span>runs</span></button>)}</div>
      <p className="line" aria-live="polite">{!called ? 'Pick one. The last ball is bowled when you do.' : !done ? 'Here it comes…' : `Six! 13 runs from the over. ${pick ? (pts === 10 ? 'You called it. In the app that is 10 points.' : pts === 3 ? 'So close. In the app that is 3 points.' : 'Not this time. There is another over every 20 seconds or so.') : '11 or more was the right call.'}`}</p>
    </>
  );
}
