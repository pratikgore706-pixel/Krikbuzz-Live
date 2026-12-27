import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { TEAMS, playerInfo, type TeamCode } from '@shared/teams';
import { applyDelivery, keeperOf, replay, type GameState } from '@shared/engine';
import { forecast, liteOf, seeded } from '@shared/sim';
import { lineFor } from '@shared/commentary';
import type { Ball, Delivery } from '@shared/types';
import { api } from './api';
import { get, isWide, keepGuest, openSheet, playReplay, set, signIn, toast, useShown, useStore, type CatchUp } from './store';
import { BallMark, ballsOf, Dialog, GroundMap, Icon, Photo, teamVar } from './bits';
import { speak, hush } from './voice';
import { enterTunnel } from './live';
import { Guide, Language, Listen, Menu, Profile } from './Menu';

export default function Sheets() {
  const { sheet, catchUp } = useStore();
  const close = () => openSheet(null);
  if (sheet?.kind === 'login') return <Login first={sheet.mode} why={sheet.why} then={sheet.then} close={close} />;
  if (sheet?.kind === 'menu') return <Menu close={close} />;
  if (sheet?.kind === 'profile') return <Profile close={close} />;
  if (sheet?.kind === 'language') return <Language close={close} />;
  if (sheet?.kind === 'listen') return <Listen close={close} />;
  if (sheet?.kind === 'guide') return <Guide close={close} />;
  if (sheet?.kind === 'test') return <LiveTest close={close} />;
  if (sheet?.kind === 'director') return <Director close={close} />;
  if (sheet?.kind === 'proof') return <Proof {...sheet} close={close} />;
  if (sheet?.kind === 'whatif') return <WhatIf seq={sheet.seq} close={close} />;
  if (sheet?.kind === 'player') return <Player name={sheet.name} close={close} />;
  if (catchUp) return <CatchMeUp key={catchUp.balls[0]!.seq} c={catchUp} />;
  return null;
}

// ---------- account ----------
type Way = 'login' | 'signup' | 'keep';
const HEADS: Record<Way, [string, string]> = {
  signup: ['Join the match', 'Create account'], login: ['Join or log in', 'Log in'], keep: ['Keep your points', 'Save my account'],
};
const CHECKS: Record<string, (v: string, way: Way) => string | null> = {
  name: (v) => (v.trim() ? null : 'Enter the name fans will see.'),
  email: (v) => (!v.trim() ? 'Enter your email.' : /^\S+@\S+\.\S+$/.test(v.trim()) ? null : 'This does not look like an email address.'),
  password: (v, way) => (!v ? 'Enter your password.' : way !== 'login' && v.length < 6 ? 'Use at least 6 characters.' : null),
};
function Login({ first = 'signup', why, then, close }: { first?: Way; why?: string; then?: () => void; close: () => void }) {
  const [mode, setMode] = useState<Way>(first);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<{ on: string; text: string; code?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const done = () => { close(); then?.(); };
  const swap = (m: Way) => { setMode(m); setError(null); };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    for (const k of Object.keys(body)) {
      const wrong = CHECKS[k]?.(body[k]!, mode);
      if (wrong) { setError({ on: k, text: wrong }); form.current?.querySelector<HTMLInputElement>(`[name=${k}]`)?.focus(); return; }
    }
    setBusy(true);
    setError(null);
    try { await (mode === 'keep' ? keepGuest(body) : signIn(mode, body)); done(); } catch (x: any) { setError({ on: 'form', text: x.message, code: x.code }); setBusy(false); }
  };
  const guest = async () => {
    setBusy(true);
    setError(null);
    try { await signIn('guest'); done(); } catch (x: any) { setError({ on: 'form', text: x.message }); setBusy(false); }
  };
  const field = (name: string) => ({ name, 'aria-invalid': error?.on === name || undefined, 'aria-describedby': error?.on === name ? `bad-${name}` : undefined, onChange: () => error && setError(null) });
  const bad = (name: string) => error?.on === name && <small className="bad" id={`bad-${name}`} role="alert">{error.text}</small>;
  return (
    <Dialog title={HEADS[mode][0]} onClose={close}>
      {why && <p className="lead">{why}</p>}
      {mode !== 'keep' && <>
        <button className="as-guest" disabled={busy} onClick={guest}><Icon name="play" size={22} /><span><b>Play as a guest</b><small>One tap, no email. Predict, chat and earn points.</small></span></button>
        <p className="or"><span>or use your email</span></p>
        <div className="seg wide pick-way" role="group" aria-label="Account">{(['signup', 'login'] as const).map((m) => <button key={m} aria-pressed={mode === m} onClick={() => swap(m)}>{m === 'signup' ? 'Create account' : 'Log in'}</button>)}</div>
      </>}
      <form className="form" ref={form} onSubmit={submit} noValidate>
        {mode !== 'login' && <label>Name<input {...field('name')} maxLength={40} autoComplete="nickname" placeholder="What fans will see" />{bad('name')}</label>}
        <label>Email<input {...field('email')} type="email" inputMode="email" autoComplete="email" />{bad('email')}</label>
        <label>Password<span className="pw"><input {...field('password')} type={show ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /><button type="button" aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button></span>{bad('password') || (mode !== 'login' && <small>At least 6 characters</small>)}</label>
        {error?.on === 'form' && <p className="err" role="alert">{error.text} {error.code === 'email_taken' && mode === 'signup' && <button type="button" className="link" onClick={() => swap('login')}>Log in with it</button>}</p>}
        <button className="primary" disabled={busy}>{busy ? 'One moment' : HEADS[mode][1]}</button>
      </form>
    </Dialog>
  );
}

function Director({ close }: { close: () => void }) {
  const { matchId } = useStore();
  const [busy, setBusy] = useState(false);
  const go = async (event?: string, id = matchId) => {
    setBusy(true);
    try { await api(`/matches/${id}/simulate`, { action: 'ball', event }); toast(id === 'exhibition' && id !== matchId ? 'The exhibition match has started.' : 'Done. Watch the ground.', 'good'); } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  return (
    <Dialog title="Match control" onClose={close}>
      <p className="lead">Only admins can do this, and the server checks. The ball is bowled for every fan watching.</p>
      <div className="opts two">{[['wicket', 'Take a wicket'], ['six', 'Hit a six'], ['four', 'Hit a four'], ['dot', 'Bowl a dot']].map(([k, n]) => <button key={k} disabled={busy} onClick={() => go(k)}>{n}</button>)}</div>
      <button className="primary" disabled={busy} onClick={() => go()}>Bowl the next ball now</button>
      {matchId === 'demo' && <button className="quiet" disabled={busy} onClick={() => go(undefined, 'exhibition')}>Start the exhibition match</button>}
    </Dialog>
  );
}

// ---------- proof ----------
function Proof({ title, value, how, seqs, close }: { title: string; value?: string; how?: string | null; seqs: number[]; close: () => void }) {
  const { balls, lang } = useStore();
  const list = ballsOf(balls, seqs);
  const overs = useMemo(() => {
    const m = new Map<string, Ball[]>();
    for (const b of list) m.set(`${b.innings}.${b.over}`, [...(m.get(`${b.innings}.${b.over}`) ?? []), b]);
    return [...m];
  }, [list.length]);
  // Say the same number the fan tapped: runs off the bat for a batter, all runs for a team.
  const all = list.reduce((n, b) => n + b.runs, 0), bat = list.reduce((n, b) => n + b.runsBat, 0), outs = list.filter((b) => b.wicket).length;
  const sum = value === String(all) || (!value && all !== 0) ? `${all} runs` : value === String(bat) ? `${bat} runs off the bat` : null;
  const two = new Set(list.map((b) => b.innings)).size > 1;
  const shots = list.filter((b) => b.shot && (b.runsBat || b.wicket));
  return (
    <Dialog title={value ? `${value}, ${title}` : title} onClose={close}>
      {how && <p className="lead">{how}</p>}
      {!list.length ? <p className="empty">These balls are from an earlier match and are no longer on this screen.</p> : <>
        <p className="tally"><b>{list.length}</b> ball{list.length > 1 ? 's' : ''}{sum && <>, <b>{sum.split(' ')[0]}</b> {sum.slice(sum.indexOf(' ') + 1)}</>}{outs > 0 && <>, <b>{outs}</b> wicket{outs > 1 ? 's' : ''}</>}</p>
        <div className="proof">
          {shots.length > 0 && shots.length <= 60 && <GroundMap balls={shots} label={`Where ${shots.length} shots went`} />}
          <ul>{overs.map(([k, bs]) => <li key={k}><span>{two ? `Innings ${bs[0]!.innings}, over` : 'Over'} {bs[0]!.over}</span><div className="marks">{bs.map((b) => <BallMark key={b.seq} ball={b} />)}</div></li>)}</ul>
        </div>
        {list.length === 1 && <p className="lead">{lineFor(list[0]!, lang)}</p>}
        {shots.length > 0 && <button className="primary" onClick={() => { set({ shots: { seqs, label: value ? `${value}, ${title}` : title }, ...(isWide() ? {} : { tab: 'live' as const }) }); close(); scrollTo({ top: 0, behavior: 'smooth' }); }}>Show on the ground</button>}
      </>}
    </Dialog>
  );
}

/** Proof that the feed is what we say it is, measured on this screen, with a way to break it on purpose. */
function LiveTest({ close }: { close: () => void }) {
  const { heard, delay, viewers, balls, conn } = useStore();
  // The balls carry numbers. If any were lost or came twice, the numbers would not run on.
  const gaps = balls.reduce((n, b, i) => (i && b.seq !== balls[i - 1]!.seq + 1 ? n + 1 : n), 0);
  const rows: [string, string, string][] = [
    [delay == null ? 'Measuring' : `${delay} ms`, 'for a ball to reach you', 'From our server to this screen. A blink takes about 300.'],
    [String(heard.live), `ball${heard.live === 1 ? '' : 's'} came live`, 'Since you opened this page. Nothing was refreshed.'],
    [String(gaps), 'balls missing', 'Each ball has a number, and the numbers are checked here as they come.'],
    [String(heard.back), 'sent again after a drop', heard.drops ? `Your connection dropped ${heard.drops === 1 ? 'once' : `${heard.drops} times`}.` : 'Your connection has not dropped yet. Try it below.'],
    [viewers.toLocaleString('en-IN'), viewers === 1 ? 'fan watching' : 'fans watching', 'Open this page on another phone and see it change.'],
  ];
  return (
    <Dialog title="Is it really live?" onClose={close} side>
      <p className="lead">See for yourself. These numbers are measured on your screen, right now.</p>
      <dl className="livetest">{rows.map(([v, k, why]) => <div key={k}><dt><b>{v}</b> {k}</dt><dd>{why}</dd></div>)}</dl>
      <button className="primary" disabled={conn !== 'live'} onClick={() => { close(); set({ tab: 'live' }); scrollTo(0, 0); enterTunnel(); }}>Cut my network</button>
      <p className="lead">This really disconnects you, like a train going into a tunnel. Come back when you like, and every ball you missed is sent again, in order.</p>
    </Dialog>
  );
}

function Player({ name, close }: { name: string; close: () => void }) {
  const { game, balls } = useShown();
  const team = playerInfo(name)!.team;
  const faced = balls.filter((b) => b.striker === name && b.extraType !== 'wide'), bowled = balls.filter((b) => b.bowler === name);
  const bat = game?.innings.flatMap((i) => i.batters).find((b) => b.name === name), bowl = game?.innings.flatMap((i) => i.bowlers).find((b) => b.name === name);
  const p = playerInfo(name)!;
  const role = { bat: 'Batter', keep: 'Wicketkeeper', all: 'All-rounder', pace: 'Fast bowler', spin: 'Spin bowler' }[p.role];
  return (
    <Dialog title={name} onClose={close}>
      <div className="pl"><Photo name={name} team={team} size={64} /><p>{role}, {p.hand === 'L' ? 'left' : 'right'}-handed<br />{TEAMS[team].name}</p></div>
      {bat && <>
        <p className="big"><b>{bat.runs}</b> off {bat.balls}<small>{bat.fours} four{bat.fours === 1 ? '' : 's'}, {bat.sixes} six{bat.sixes === 1 ? '' : 'es'}</small></p>
        <GroundMap balls={faced} label={`Where ${name} scored`} />
        <p className="legend"><span><i className="k-run" />Runs</span><span><i className="k-four" />Four</span><span><i className="k-six" />Six</span><span><i className="k-out" />Out</span></p>
        <div className="marks wrap">{faced.map((b) => <BallMark key={b.seq} ball={b} />)}</div>
      </>}
      {bowl && <>
        <p className="big"><b>{bowl.wickets}/{bowl.runs}</b><small>{bowl.dots} dot ball{bowl.dots === 1 ? '' : 's'} from {bowl.legal}</small></p>
        <div className="marks wrap">{bowled.map((b) => <BallMark key={b.seq} ball={b} />)}</div>
      </>}
      {!bat && !bowl && <p className="empty">Has not batted or bowled in this match yet.</p>}
    </Dialog>
  );
}

// ---------- catch me up ----------
function CatchMeUp({ c }: { c: CatchUp }) {
  const { lang, voice } = useStore();
  const { story, balls } = c;
  const [at, setAt] = useState(0);
  const total = 10_000;
  useEffect(() => {
    const key = balls.filter((b) => b.wicket || (b.boundary && b.runsBat >= 4)).slice(-5);
    playReplay(key.length ? key : balls.slice(-3));
    const t0 = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setAt(1); return; }
    let raf = requestAnimationFrame(function f(now) { const k = Math.min(1, (now - t0) / total); setAt(k); if (k < 1) raf = requestAnimationFrame(f); });
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => { if (voice) speak(story.told ?? story.lines.map((l) => l.text).join(' '), lang); }, []);
  const close = () => { hush(); set({ catchUp: null }); };
  const seen = Math.max(1, Math.ceil(at * 1.25 * balls.length)), lines = Math.max(1, Math.ceil(at * 1.3 * story.lines.length));
  const strip = balls.slice(-48);
  const away = c.secondsAway >= 120 ? `${Math.round(c.secondsAway / 60)} minutes` : `${c.secondsAway} seconds`;
  return (
    <Dialog title={`You missed ${story.missed} ball${story.missed > 1 ? 's' : ''}`} onClose={close} clear side>
      <p className="lead">{c.why === 'network' ? `Your network dropped for ${away}.` : `You were away for ${away}.`} {c.earlier > 0 ? `${c.earlier === 1 ? 'One match' : `${c.earlier} matches`} finished in that time. This is the story of the one being played now.` : 'Every ball is back, in order. Here is the story.'}</p>
      <div className="strip" aria-label={`${story.runs} runs and ${story.wickets} wickets while you were away`}>{strip.map((b, i) => <span key={b.seq} className={i < seen - (balls.length - strip.length) ? 'on' : ''}><BallMark ball={b} /></span>)}</div>
      <div className="track" aria-hidden="true"><i style={{ transform: `scaleX(${at})` }} /></div>
      {story.told ? <p className="told">{story.told}</p> : (
        <ul className="story" lang={lang === 'hinglish' ? 'hi-Latn' : lang}>{story.lines.map((l, i) => (
          <li key={i} className={i < lines ? 'on' : ''}><button onClick={() => { close(); openSheet({ kind: 'proof', title: 'What happened', how: l.text, seqs: l.seqs }); }} disabled={!l.seqs.length}><i className={`k ${l.kind}`} aria-hidden="true" />{l.text}</button></li>
        ))}</ul>
      )}
      {story.told && <small className="by-ai">Told by AI from the {story.missed} balls you missed.</small>}
      <button className="primary" onClick={close}>Back to live</button>
    </Dialog>
  );
}

// ---------- what if ----------
type Alt = { id: string; label: string; make: (b: Ball) => Delivery };
const base = (b: Ball): Delivery => ({ runsBat: 0, extras: 0, extraType: null, wicket: null, boundary: null, bowler: b.bowler, speed: b.speed, length: b.length, shot: b.shot });
export const ALTS: Alt[] = [
  { id: 'notout', label: 'Not out', make: base },
  { id: 'dot', label: 'Dot ball', make: base },
  { id: 'one', label: 'Just a single', make: (b) => ({ ...base(b), runsBat: 1 }) },
  { id: 'four', label: 'Four', make: (b) => ({ ...base(b), runsBat: 4, boundary: 4 }) },
  { id: 'six', label: 'Six', make: (b) => ({ ...base(b), runsBat: 6, boundary: 6 }) },
  { id: 'out', label: 'Caught', make: (b) => ({ ...base(b), wicket: { kind: 'caught', player: b.striker, fielder: keeperOf(b.bowlingTeam) } }) },
];
const RUNS = 3000, CHUNK = 60;

/** `from` is how many matches were played before these. Both sides of a "what if" get the same dice for the same match. */
export function chanceFor(g: GameState, team: TeamCode, n: number, from = 0) {
  const inn = g.current;
  if (g.result) return { win: g.result.winner === team ? 100 : g.result.winner ? 0 : 50, totals: Array<number>(n).fill(g.innings[1]!.runs) };
  const f = forecast({ innings: inn.no, batting: inn.batting, bowling: inn.bowling, target: inn.target, lite: liteOf(inn), maxBalls: g.meta.overs * 6 }, n, undefined, (i) => seeded((from + i) * 7919 + 13));
  return { win: inn.batting === team ? f.batting : 100 - f.batting, totals: f.totals };
}

function WhatIf({ seq, close }: { seq: number; close: () => void }) {
  const { lang } = useStore();
  const [frozen] = useState(() => ({ balls: get().balls, meta: get().meta! }));
  const ball = frozen.balls.find((b) => b.seq === seq);
  const opts = useMemo(() => (!ball ? [] : ALTS.filter((a) => (ball.wicket ? a.id !== 'out' && a.id !== 'dot' : a.id !== 'notout') && !(a.id === 'dot' && ball.runs === 0) && !(a.id === 'one' && ball.runs === 1) && !(a.id === 'four' && ball.runsBat === 4) && !(a.id === 'six' && ball.runsBat === 6) && !(a.id === 'out' && ball.freeHit))), [ball]);
  const [alt, setAlt] = useState<Alt | undefined>(opts[0]);
  const [sim, setSim] = useState<{ n: number; real: number; other: number; a: number[]; b: number[] } | null>(null);
  const run = useRef(0);

  useEffect(() => {
    if (!ball || !alt) return;
    const id = ++run.current, before = frozen.balls.filter((b) => b.seq < seq);
    const make = (d: Delivery) => { const g = replay(frozen.meta, before); applyDelivery(g, d, seq); return g; };
    const g1 = make(ball), g2 = make(alt.make(ball)), team = ball.battingTeam;
    // An innings can end on either version, so only compare totals when both are still in the same innings.
    let n = 0, w1 = 0, w2 = 0;
    const a: number[] = [], b: number[] = [];
    const step = () => {
      if (id !== run.current) return;
      const x = chanceFor(g1, team, CHUNK, n), y = chanceFor(g2, team, CHUNK, n);
      w1 += x.win * CHUNK; w2 += y.win * CHUNK; n += CHUNK;
      a.push(...x.totals); b.push(...y.totals);
      setSim({ n, real: w1 / n, other: w2 / n, a: g1.current.no === g2.current.no ? [...a] : [], b: g1.current.no === g2.current.no ? [...b] : [] });
      if (n < RUNS) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return () => { run.current++; };
  }, [alt, ball]);

  if (!ball || !alt) return <Dialog title="What if?" onClose={close}><p className="empty">That ball is from an earlier match.</p></Dialog>;
  const team = ball.battingTeam, diff = sim ? Math.round(sim.other) - Math.round(sim.real) : 0;
  return (
    <Dialog title="What if?" onClose={close} wide>
      <div className="wi-ball"><BallMark ball={ball} big /><p><b>Over {ball.over}, ball {ball.ball}</b><br />{lineFor(ball, lang)}</p></div>
      <fieldset><legend>What if it had been…</legend><div className="opts">{opts.map((o) => <button key={o.id} aria-pressed={o === alt} onClick={() => { setSim(null); setAlt(o); }}>{o.label}</button>)}</div></fieldset>
      <div className="versus" aria-live="polite">
        <div><small>What happened</small><b>{sim ? Math.round(sim.real) : 0}%</b><Hundred n={sim?.real ?? 0} colour="var(--ink2)" /></div>
        <div className="alt"><small>{alt.label}</small><b>{sim ? Math.round(sim.other) : 0}%</b><Hundred n={sim?.other ?? 0} colour={teamVar(team)} /></div>
      </div>
      <p className="cap">Each dot is one match out of 100. Filled dots are wins for {TEAMS[team].city}.</p>
      <p className="verdict">{!sim || sim.n < RUNS ? `Playing out the match… ${(sim?.n ?? 0).toLocaleString()} times so far` : diff === 0 ? `It would hardly have mattered to ${TEAMS[team].city}.` : `${TEAMS[team].city}'s chance would be ${Math.abs(diff)} point${Math.abs(diff) === 1 ? '' : 's'} ${diff > 0 ? 'higher' : 'lower'}.`}</p>
      {sim && sim.a.length > 0 && ball.innings === 1 && <Hist a={sim.a} b={sim.b} team={team} alt={alt.label} />}
      <small className="fine">Each version is played to the end {RUNS.toLocaleString()} times on your phone, using every batter's and bowler's strength. It is an estimate.</small>
    </Dialog>
  );
}

/** Out of 100 matches played from here, how many does this side win? */
export const Hundred = ({ n, colour }: { n: number; colour: string }) => (
  <svg viewBox="0 0 100 50" aria-hidden="true" style={{ '--dot': colour } as CSSProperties}>{Array.from({ length: 100 }, (_, i) => <circle key={i} cx={(i % 20) * 5 + 2.5} cy={Math.floor(i / 20) * 10 + 5} r="2" className={i < Math.round(n) ? 'on' : ''} />)}</svg>
);

function Hist({ a, b, team, alt }: { a: number[]; b: number[]; team: TeamCode; alt: string }) {
  const all = [...a, ...b].sort((x, y) => x - y), lo = Math.floor(all[Math.floor(all.length * 0.005)]! / 10) * 10, hi = Math.ceil(all[Math.floor(all.length * 0.995)]! / 10) * 10 + 10, n = Math.max(4, (hi - lo) / 10);
  const bin = (l: number[]) => { const o = Array<number>(n).fill(0); for (const v of l) { const i = Math.floor((v - lo) / 10); if (i >= 0 && i < n) o[i]!++; } return o.map((x) => x / l.length); };
  const p = bin(a), q = bin(b), top = Math.max(...p, ...q), W = 340, H = 110, w = W / n;
  const line = (v: number[]) => v.map((x, i) => `${i ? 'L' : 'M'}${(i * w + w / 2).toFixed(1)} ${(H - (x / top) * (H - 8)).toFixed(1)}`).join('');
  const avg = (l: number[]) => Math.round(l.reduce((s, x) => s + x, 0) / l.length);
  return (
    <figure className="hist">
      <figcaption>Where {TEAMS[team].city}'s total ends up. Average {avg(a)} as it happened, {avg(b)} with "{alt.toLowerCase()}".</figcaption>
      <svg viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label={`Average total ${avg(a)} as it happened, ${avg(b)} in the other version`}>
        {q.map((x, i) => <rect key={i} x={i * w + 1} width={Math.max(1, w - 2)} y={H - (x / top) * (H - 8)} height={(x / top) * (H - 8)} rx="3" fill={teamVar(team)} opacity=".85" />)}
        <path d={line(p)} className="was" />
        <line x1="0" x2={W} y1={H} y2={H} className="grid" />
        {p.map((_, i) => (i % Math.ceil(n / 7) === 0 ? <text key={i} x={i * w + w / 2} y={H + 13} textAnchor="middle">{lo + i * 10}</text> : null))}
      </svg>
      <p className="legend"><span><i className="ln" />What happened</span><span><i style={{ background: teamVar(team) }} />{alt}</span></p>
    </figure>
  );
}
