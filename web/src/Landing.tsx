/**
 * The front page is a story told by scrolling: a child hits a ball in a lane, it flies into the stadium,
 * the bowler catches it, a real ball of the match goes for six, its light goes out to the whole city, and it
 * comes down to the phone the children are watching. Each stop lets you try one thing the app does.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TEAMS, type TeamCode } from '@shared/teams';
import { isLeftHanded, oversPhrase, predictionPoints, tally } from '@shared/engine';
import { lineFor } from '@shared/commentary';
import { storyOf } from '@shared/story';
import { BUCKETS, type Ball, type Bucket, type GameMeta, type Lang, type Score } from '@shared/types';
import type { Ground } from './scene';
import type { Journey } from './journey';
import { api } from './api';
import { openSheet, useStore, type Fact } from './store';
import { BallMark, Crest, Icon, Logo, ballKind, ballLabel, Toast } from './bits';
import { Sheets } from './Sheets';
import { Header } from './Header';
import { LANG_NAMES } from './Menu';
import { withProof } from './Ask';
import { canSpeak, hush, speak } from './voice';
import { SAMPLE } from './sample';
import './landing.css';

interface Row { id: string; status: string; lastSeq: number; game: number; teams: [TeamCode, TeamCode] | null; battingTeam: TeamCode | null; score: Score | null; venue: string | null; viewers: number; result: { text: string } | null }
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 899px)');
const STOPS = ['The lane', 'The flight', 'The call', 'The six', 'The city', 'Your phone'];
const smooth = (t: number) => t * t * (3 - 2 * t);
/** The camera rests in the first part of each stop and travels in the rest of it. */
const travel = (i: number, f: number) => i + (i === 5 ? 0 : i === 0 ? 0.04 * f + 0.96 * smooth(Math.max(0, (f - 0.12) / 0.88)) : f < 0.45 ? f * 0.12 : 0.054 + 0.946 * smooth((f - 0.45) / 0.55));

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
  const theme = useStore((s) => s.theme);
  const user = useStore((s) => s.user);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [old, setOld] = useState<Old[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pool, setPool] = useState<Ball[]>(SAMPLE);
  const [last, setLast] = useState<Ball | null>(null);
  const [at, setAt] = useState(0);
  const [cut, setCut] = useState(false);
  const [called, setCalled] = useState(false);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null), ground = useRef<Ground | null>(null), trip = useRef<Journey | null>(null), root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = 'Krikbuzz Live, cricket you can see, ask and replay';
    const load = () => api<{ matches: Row[] }>('/matches').then((r) => { setRows(r.matches); setError(null); return r.matches; }).catch((e) => { setError(e.message); return null; });
    void api<{ games: Old[] }>('/matches/demo/earlier').then((r) => setOld(r.games)).catch(() => {});
    void load().then(async (m) => {
      const demo = m?.find((x) => x.id === 'demo');
      if (!demo) return;
      const { balls } = await api<{ balls: Ball[] }>(`/matches/demo/balls?since=${Math.max(0, demo.lastSeq - 260)}`);
      if (balls.length > 12) setPool(balls);
    }).catch(() => {});
    const t = setInterval(() => { if (!document.hidden) void load(); }, 3000);
    return () => { clearInterval(t); hush(); };
  }, []);

  // Real balls, the most recent of their kind: the six of the story, and others to play.
  const find = (k: string) => pool.findLast((b) => ballKind(b) === k && (k === 'wicket' ? b.wicket?.kind === 'bowled' : !!b.shot)) ?? pool.findLast((b) => ballKind(b) === k) ?? SAMPLE.find((b) => ballKind(b) === k)!;
  const six = useMemo(() => find('six'), [pool]), four = useMemo(() => find('four'), [pool]), wicket = useMemo(() => find('wicket'), [pool]);
  const [shown, setShown] = useState<Ball | null>(null), ball = shown ?? six;
  const play = (b: Ball, speed = 1) => ground.current?.playMany([b], (x) => isLeftHanded(x.striker), speed);

  // The 3D world is fetched after the words are on the page.
  useEffect(() => {
    let dead = false;
    const off: (() => void)[] = [];
    void (async () => {
      try {
        const [{ Ground }, { Journey, inLane }] = await Promise.all([import('./scene'), import('./journey')]);
        await document.fonts?.load("800 46px 'Anek Latin Variable'").catch(() => {});
        if (dead || !canvas.current) return;
        const g = new Ground(canvas.current, inLane);
        g.still = calm.matches;
        const j = new Journey(g, narrow.matches);
        ground.current = g;
        trip.current = j;
        (window as any).__ground = g;
        (window as any).__trip = j;
        g.setLight(useStore.getState().theme === 'night' ? 1 : 0.45, true);
        g.setShots([]);
        const io = new IntersectionObserver(([e]) => { seen = e!.isIntersecting; look(); }, { rootMargin: '0px 0px -4% 0px' });
        let seen = true;
        const look = () => g.setVisible(seen && !document.hidden);
        io.observe(canvas.current);
        document.addEventListener('visibilitychange', look);
        off.push(() => io.disconnect(), () => document.removeEventListener('visibilitychange', look), () => j.dispose(), () => g.dispose());
        setReady(true);
      } catch (e) { console.warn('3D ground unavailable', e); }
    })();
    return () => { dead = true; off.forEach((f) => f()); ground.current = null; trip.current = null; };
  }, []);
  useEffect(() => { if (ready) trip.current?.setNight(theme === 'night'); }, [ready, theme]);
  useEffect(() => { if (trip.current) trip.current.offline = cut; }, [ready, cut]);
  useEffect(() => { if (trip.current) trip.current.bowled = called; }, [ready, called]);
  useEffect(() => { if (trip.current) trip.current.quiet = !!shown?.wicket; }, [ready, shown]);
  useEffect(() => {
    if (!ready) return;
    const b = six, day = (t: TeamCode) => TEAMS[t].day;
    ground.current?.setTeams({ batting: day(b.battingTeam), bowling: day(b.bowlingTeam), home: day(b.battingTeam), away: day(b.bowlingTeam), battingName: TEAMS[b.battingTeam].name, bowlingName: TEAMS[b.bowlingTeam].name });
  }, [ready, six]);

  const demo = rows?.find((m) => m.id === 'demo');
  useEffect(() => {
    if (!demo?.lastSeq) return;
    void api<{ balls: Ball[] }>(`/matches/demo/balls?since=${demo.lastSeq - 1}`).then((r) => { const b = r.balls.at(-1); if (b) setLast(b); }).catch(() => {});
  }, [demo?.lastSeq]);
  // The boards in the ground and the children's phone carry the score as it is now.
  useEffect(() => {
    if (!ready || !demo?.score || !demo.battingTeam) return;
    const t = TEAMS[demo.battingTeam], s = demo.score, score = `${s.runs}/${s.wickets}`;
    ground.current?.setScore(score, t.name, t.day);
    trip.current?.setPhone({ team: t.name, score, colour: t.day, line: demo.result ? demo.result.text : s.need != null ? `${s.need} needed from ${s.ballsLeft}` : `${oversPhrase(s.legalBalls)} bowled`, mark: last ? ballLabel(last) || '•' : '•' });
  }, [ready, demo, last]);

  // Scrolling tells the story.
  useEffect(() => {
    let raf = 0, first = true;
    const see = () => {
      raf = 0;
      if (!root.current) return;
      const parts = [...root.current.querySelectorAll<HTMLElement>('[data-part]')], line = 0;
      let i = 0, f = 0;
      parts.forEach((p, n) => { const r = p.getBoundingClientRect(); if (r.top <= line + 1) { i = n; f = Math.min(1, (line - r.top) / r.height); } });
      // What slides up under the bar fades there, so the words on it stay readable.
      root.current.querySelectorAll<HTMLElement>('.act .card').forEach((c) => { const r = c.getBoundingClientRect(); if (r.bottom > -99 && r.top < 140) c.style.setProperty('--melt', `${Math.min(r.height, 46 - r.top)}px`); });
      root.current.toggleAttribute('data-past', document.getElementById('matches')!.getBoundingClientRect().top < 30);
      setAt(f > 0.72 && i < 5 ? i + 1 : i);
      if (i === 2 && f > 0.55) setCalled(true);
      root.current.style.setProperty('--gone', String(i ? 1 : Math.min(1, Math.max(0, (f - 0.2) / 0.22))));
      trip.current?.go(travel(i, f), first);
      first = false;
    };
    const on = () => { raf ||= requestAnimationFrame(see); };
    see();
    addEventListener('scroll', on, { passive: true });
    addEventListener('resize', on);
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, [ready]);
  useEffect(() => { if (at !== 4) setCut(false); if (at !== 3) { hush(); if (trip.current) trip.current.turnGoal = 0; } if (at < 2) { setCalled(false); setShown(null); } }, [at]);
  useEffect(() => { if (called && ready) play(six, 0.8); }, [called, ready]);

  const fresh = async () => {
    const { matches } = await api<{ matches: Row[] }>('/matches'), n = matches.find((x) => x.id === 'demo')!.lastSeq;
    const { balls } = await api<{ balls: Ball[] }>(`/matches/demo/balls?since=${Math.max(0, n - 10)}`);
    setRows(matches);
    return balls.filter((b) => b.seq <= n);
  };

  // A link can name the part of the match it opens: /m/demo#predict.
  const open = (id: string) => (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(`/m/${id}`); scrollTo(0, 0); };
  const jump = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); const el = document.getElementById(id)!; scrollTo({ top: el.getBoundingClientRect().top + scrollY + 1, behavior: calm.matches ? 'auto' : 'smooth' }); el.focus({ preventScroll: true }); };
  const drag = useRef<{ x: number; a: number } | null>(null);
  const live = demo?.score && demo.battingTeam ? { s: demo.score, t: demo.battingTeam } : null;

  return (
    <div className={`front ${at ? 'going' : ''}`} ref={root}>
      <Header>
        <a className="btn hide-small" href="#stop-1" onClick={jump('stop-1')}>What it does</a>
        <a className="btn hide-small" href="#matches" onClick={jump('matches')}>Matches</a>
        {at > 0 && <a className="go mini-go" href="/m/demo" onClick={open('demo')}>Watch live</a>}
      </Header>
      <main>
        <div className="tale">
          <div className={`world ${ready ? 'up' : ''} at-${at}`}>
            <canvas ref={canvas} aria-hidden="true"
              onPointerDown={(e) => { if (at === 3) drag.current = { x: e.clientX, a: trip.current?.turnGoal ?? 0 }; }}
              onPointerMove={(e) => { if (drag.current && trip.current) trip.current.turnGoal = Math.max(-1.2, Math.min(1.2, drag.current.a - (e.clientX - drag.current.x) / 260)); }}
              onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }} />
            <nav className="route" aria-label="The story, in six stops" style={{ '--at': at } as React.CSSProperties}>
              {STOPS.map((name, i) => <a key={name} href={`#stop-${i}`} onClick={jump(`stop-${i}`)} aria-current={at === i ? 'step' : undefined}><span>{name}</span><i /></a>)}
              <b aria-hidden="true" />
            </nav>
          </div>

          <div className="acts">
            <section className="hero" id="stop-0" data-part tabIndex={-1}>
              <div>
                <h1>Every six starts somewhere.</h1>
                <p>Watch live cricket played out in 3D, the moment each ball is bowled. Free, and no account needed.</p>
                <div className="start">
                  <a className="go" href="/m/demo" onClick={open('demo')}>Watch the live match</a>
                  {live && <p className="now-on printed" data-team={live.t}><Crest code={live.t} size={34} /><b>{tally(live.s)}</b><span><strong>{TEAMS[live.t].name}</strong><small>{demo!.result ? demo!.result.text : live.s.need != null ? `${live.s.need} needed from ${live.s.ballsLeft} ball${live.s.ballsLeft === 1 ? '' : 's'}` : `${oversPhrase(live.s.legalBalls)} bowled`}</small></span></p>}
                </div>
                <p className="cues"><a className="cue" href="#stop-1" onClick={jump('stop-1')}>Scroll, and follow the ball<Icon name="down" /></a><a className="cue" href="#matches" onClick={jump('matches')}>All matches</a></p>
              </div>
            </section>
            <Act n={1} title="Everyone looks up at the same time." text={`Each ball reaches every phone in under a second. ${demo && demo.viewers > 1 ? `${demo.viewers} people are watching this match right now.` : 'Your neighbour will not shout before you see it.'}`} bare />
            <Act n={2} title="What happens next? You call it." text="Say how many runs the over will bring. Get it right and climb the leaderboard.">
              <Call ball={six} called={called} call={() => setCalled(true)} />
              <More to="predict" open={open}>Predict in the live match</More>
            </Act>
            <Act n={3} title="Not a video. The real ball, in 3D." text="The shot, the fielder and the crowd are drawn from the match itself. Drag the ground to look around.">
              <Watch now={ball} pick={[[six, 'A six'], [four, 'A four'], [wicket, 'A wicket']]} play={(b) => { setShown(b); play(b); }} />
              <More to="live" open={open}>See every ball of this match</More>
            </Act>
            <Act n={4} title="Lose your network, not the match." text="In a train, a lift or a packed stadium. The balls you missed come back in order, told as a short story.">
              <Tunnel balls={pool.slice(-10)} fresh={fresh} cut={cut} setCut={setCut} here={at === 4} />
            </Act>
            <Act n={5} title="And it lands in your hand." text="Ask the match anything. Every number in the answer comes from the balls that were bowled.">
              <AskOne />
              <a className="go" href="/m/demo" onClick={open('demo')}>Watch the live match</a>
            </Act>
          </div>
        </div>

        <section className="after" id="matches" tabIndex={-1}>
          <h2>The match is on right now.</h2>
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
      <footer className="foot"><Logo size={44} /><p><b>Krikbuzz Live</b>Cricket you can see, ask and replay.</p>{!user && <button className="btn" onClick={() => openSheet({ kind: 'login', mode: 'signup' })}>Join free or log in</button>}<a className="go" href="/m/demo" onClick={open('demo')}>Watch the live match</a></footer>
      <Toast />
      <Sheets />
    </div>
  );
}

/** Every stop opens the real thing it talks about. */
const More = ({ to, open, children }: { to: string; open: (id: string) => (e: React.MouseEvent) => void; children: ReactNode }) => <a className="more-link" href={`/m/demo#${to}`} onClick={open(`demo#${to}`)}>{children}</a>;

function Act({ n, title, text, bare, children }: { n: number; title: string; text: string; bare?: boolean; children?: ReactNode }) {
  return (
    <section className={`act ${bare ? 'bare' : ''}`} id={`stop-${n}`} data-part tabIndex={-1} aria-label={title}>
      <div className="pin"><div className="card"><h2>{title}</h2><p className="say">{text}</p>{children}</div></div>
    </section>
  );
}

// ---------- the six, and others ----------
const HEAR: Record<Lang, string> = { en: 'English', hinglish: 'Hinglish', hi: 'Hindi', mr: 'Marathi' };
function Watch({ now, pick, play }: { now: Ball; pick: [Ball, string][]; play: (b: Ball) => void }) {
  const [lang, setLang] = useState<Lang>('en');
  return (
    <>
      <div className="opts" role="group" aria-label="Play a ball">{pick.map(([b, name]) => <button key={name} aria-pressed={now === b} onClick={() => play(b)}><Icon name="replay" size={17} />{name}</button>)}</div>
      <div className="told-line"><p lang={lang === 'hinglish' ? 'hi-Latn' : lang} aria-live="polite">{lineFor(now, lang)}</p>{canSpeak && <button className="icon" aria-label={`Hear it in ${HEAR[lang]}`} onClick={() => speak(lineFor(now, lang), lang)}><Icon name="sound" /></button>}</div>
      <div className="langs" role="group" aria-label="Language">{(Object.keys(LANG_NAMES) as Lang[]).map((l) => <button key={l} lang={l === 'hinglish' ? 'en' : l} aria-pressed={lang === l} onClick={() => setLang(l)}>{LANG_NAMES[l]}</button>)}</div>
    </>
  );
}

// ---------- the network ----------
function Tunnel({ balls, fresh, cut: dark, setCut: setDark, here }: { balls: Ball[]; fresh: () => Promise<Ball[]>; cut: boolean; setCut: (v: boolean) => void; here: boolean }) {
  const [gone, setGone] = useState(0);
  const [back, setBack] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = useRef(balls);
  if (!dark && !back) list.current = balls;
  const story = useMemo(() => (back ? storyOf(list.current.slice(0, Math.max(1, gone)), 'en') : null), [back]);
  useEffect(() => {
    if (!dark || busy) return;
    const t = setInterval(() => setGone((g) => Math.min(list.current.length, g + 1)), 380);
    return () => clearInterval(t);
  }, [dark, busy]);
  useEffect(() => { if (!here && !back) setGone(0); }, [here]);
  // What comes back is what was really bowled last, so the story ends on the score the ground is showing.
  const online = async () => {
    setBusy(true);
    const now = await fresh().catch(() => list.current);
    if (now.length >= gone) list.current = [...now.slice(-gone), ...now.slice(0, -gone)];
    setBusy(false); setBack(true); setDark(false);
  };
  return (
    <div className="net">
      <div className="marks wrap" role="img" aria-label={back ? `${gone} balls recovered` : dark ? `${gone} balls missed` : 'Connected'}>
        {list.current.map((b, i) => (i < gone ? (back ? <span key={b.seq} style={{ animationDelay: `${i * 45}ms` }} className="found"><BallMark ball={b} /></span> : <i key={b.seq} className="mark lost">?</i>) : <i key={b.seq} className="mark empty" />))}
      </div>
      {story ? <ul className="told-here">{story.lines.slice(0, 3).map((l, i) => <li key={i}>{l.text.replace(/They are (\S+?)\.?$/, 'That made it $1.')}</li>)}</ul> : <p className="line">{dark ? `You are offline. The match goes on, and you have missed ${gone} ball${gone === 1 ? '' : 's'}.` : 'You are online. Try cutting the network.'}</p>}
      <button className="primary" onClick={() => { if (dark) void online(); else { setGone(0); setBack(false); setDark(true); } }} disabled={dark && (!gone || busy)}>{dark ? 'Come back online' : back ? 'Cut it again' : 'Cut the network'}</button>
    </div>
  );
}

// ---------- ask ----------
const ASKS = ['Who is the top scorer?', 'Who is likely to win?', 'How many sixes so far?'];
function AskOne() {
  const [q, setQ] = useState<string | null>(null);
  const [a, setA] = useState<{ answer: string; proof: Fact[] } | null>(null);
  const [lit, setLit] = useState<Fact | null>(null);
  const ask = async (text: string) => {
    setQ(text); setA(null); setLit(null);
    try { setA(await api('/matches/demo/ask', { question: text, lang: 'en' })); } catch (e: any) { setA({ answer: e.message, proof: [] }); }
  };
  return (
    <>
      <div className="opts" role="group" aria-label="Questions">{ASKS.map((x) => <button key={x} aria-pressed={q === x} onClick={() => ask(x)}>{x}</button>)}</div>
      {q && <p className="line answer" aria-live="polite">{!a ? 'Counting the balls…' : withProof(a.answer, a.proof ?? []).map((p, i) => (typeof p === 'string' ? p : <button key={i} className="num" aria-pressed={lit === p} aria-label={`${p.value}, ${p.label}. Where it comes from`} onClick={() => setLit(p)}>{p.value}</button>))}</p>}
      {lit && <p className="fine">Counted from {lit.seqs.length} ball{lit.seqs.length === 1 ? '' : 's'}: {lit.label}.</p>}
    </>
  );
}

// ---------- predict ----------
function Call({ ball, called, call }: { ball: Ball; called: boolean; call: () => void }) {
  const [pick, setPick] = useState<Bucket | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => { if (!called) { setDone(false); setPick(null); return; } const t = setTimeout(() => setDone(true), calm.matches ? 0 : 1500); return () => clearTimeout(t); }, [called]);
  const pts = pick && predictionPoints(pick, 13);
  return (
    <>
      <p className="so-far"><span>7 runs so far, one ball left</span><span className="marks" aria-hidden="true">{['1', '•', '4', '1', '1'].map((m, i) => <i key={i} className={`mark ${m === '4' ? 'four' : ''}`}>{m}</i>)}{done ? <BallMark ball={ball} enter /> : <i className="mark empty">?</i>}</span></p>
      <div className="buckets" role="group" aria-label="Runs in this over">{BUCKETS.map((b) => <button key={b} className={`bucket ${pick === b ? 'mine' : ''}`} aria-pressed={pick === b} disabled={called} onClick={() => { setPick(b); call(); }}><b>{b.replace('-', '–')}</b><span>runs</span></button>)}</div>
      <p className="line" aria-live="polite">{!called ? 'Tap one, and the last ball is bowled.' : !done ? 'Here it comes…' : `Six! That makes 13. ${pick ? (pts === 10 ? 'You called it: 10 points in the app.' : pts === 3 ? 'So close: 3 points in the app.' : 'Not this time. The next over is never far away.') : '11 or more was the right call.'}`}</p>
    </>
  );
}
