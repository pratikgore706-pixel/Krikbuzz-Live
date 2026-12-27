import { create } from 'zustand';
import { applyDelivery, replay, type GameState } from '@shared/engine';
import { storyOf, thisMatch, type Story, type StoryLine } from '@shared/story';
import type { Ball, Bucket, Commentary, GameMeta, Lang } from '@shared/types';
import type { Turn } from '@shared/turn';
import { api, hasToken, setToken, theToken, watchToken, whenLoginEnds } from './api';

export interface User { id: string; name: string; email: string; role: 'fan' | 'admin' }
export interface ChatMsg { id: number; userId: string; name: string; text: string; ts: number }
export interface Prediction { id: string; game: number; innings: number; over: number; bucket: Bucket; points: number | null; overRuns?: number | null; void?: boolean }
export interface Verdict { over: number; runs: number; bucket: Bucket; points: number }
export interface Leader { /** Places gained since the table was last shown. */ up?: number; rank: number; userId: string; name: string; points: number; predictions: number; correct: number }
export interface Summary { innings: 1 | 2; game: number; headline: string; highlights: StoryLine[]; source: 'ai' | 'template' }
export interface Fact { value: string; label: string; seqs: number[] }
export interface QA { id: number; q: string; a?: string; answered?: boolean; /** A hello or a thank you, not a question. */ chat?: boolean; ideas?: string[]; source?: string; how?: string | null; proof?: Fact[]; error?: string; when?: string }
export type Tab = 'live' | 'insights' | 'card' | 'predict' | 'chat';
/** "over" is a finished game opened to look back at. Nothing more is coming, so it holds no connection. */
export type Conn = 'connecting' | 'live' | 'lost' | 'tunnel' | 'over';
export const isPast = (matchId: string) => /-\d+$/.test(matchId);
export const inMatch = () => location.pathname.startsWith('/m/');
/** A match that is still being played, not a finished one opened to look back at. */
export const inLive = () => inMatch() && !isPast(location.pathname);
/** Dark until the fan switches it off. It never changes by itself. */
export type Theme = 'day' | 'night';
export type TextSize = 'normal' | 'large';
/** Where the camera stands on the 3D ground. */
export type Cam = 'tv' | 'stumps' | 'batter' | 'above';
export type Sheet =
  | { kind: 'login'; why?: string; then?: () => void; mode?: 'login' | 'signup' | 'keep' } | { kind: 'director' }
  | { kind: 'menu' } | { kind: 'profile' } | { kind: 'language' } | { kind: 'listen' } | { kind: 'guide' } | { kind: 'test' }
  | { kind: 'whatif'; seq: number } | { kind: 'proof'; title: string; how?: string | null; value?: string; seqs: number[] } | { kind: 'player'; name: string };
export interface CatchUp { /** Whole matches that finished before the one this story is about. */ earlier: number; story: Story & { told?: string | null }; balls: Ball[]; why: 'network' | 'away'; secondsAway: number }

interface State {
  matchId: string;
  status: 'loading' | 'ready' | 'error' | 'waiting';
  error: string | null;
  stale: number | null;
  meta: GameMeta | null;
  game: GameState | null;
  balls: Ball[];
  lastSeq: number;
  /** The ball a fan has rewound to, or null when they are watching live. */
  at: number | null;
  summaries: Summary[];
  conn: Conn;
  lostAt: number | null;
  viewers: number;
  /** Milliseconds from the server to this screen, measured now and then. */
  delay: number | null;
  /** Since this screen opened: balls that came live, balls sent again after a drop, and the drops. */
  heard: { live: number; back: number; drops: number };
  catchUp: CatchUp | null;
  tab: Tab;
  sheet: Sheet | null;
  /** The Ask AI window is open over the match. */
  asking: boolean;
  /** Which step of the tour is showing, or null. */
  tour: number | null;
  toast: { id: number; text: string; tone?: 'good' | 'bad' } | null;
  user: User | null;
  chat: ChatMsg[];
  chatState: 'idle' | 'loading' | 'ready' | 'error';
  /** There are older messages to fetch. */
  chatMore: boolean;
  unread: number;
  poll: { key: string; counts: Record<Bucket, number> } | null;
  mine: Prediction[];
  leaders: Leader[] | null;
  leadersFailed: boolean;
  /** Points from every match, or only from the one being played. */
  scope: 'all' | 'game';
  /** How a call turned out, shown for a few seconds when its over ends. */
  verdict: Verdict | null;
  qa: QA[];
  lang: Lang;
  theme: Theme;
  sound: boolean;
  voice: boolean;
  shots: { seqs: number[] | null; label: string } | null;
  /** This fan is batting: the over they are facing. */
  turn: Turn | null;
  /** The ground is opened up. */
  big: boolean;
  cam: Cam;
  /** Explain insights to someone new to cricket. */
  simple: boolean;
  text: TextSize;
}
const saved = <T extends string>(k: string, d: T) => (localStorage.getItem(`kb.${k}`) as T | null) ?? d;

/** The voice and the crowd are on until a fan turns them off, and that choice is remembered. */
const listening = () => { const on = saved('listen', 'voice,sound'); return { voice: on.includes('voice'), sound: on.includes('sound') }; };
export const setListening = (to: { voice?: boolean; sound?: boolean }) => {
  set(to);
  remember('listen', (['voice', 'sound'] as const).filter((k) => get()[k]).join());
};

/** The page wears the theme from the first moment, before anything is drawn. */
export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'night' ? '#1a1a1a' : '#ffffff');
  if (get().theme !== theme) { set({ theme }); remember('theme', theme); }
}

export const useStore = create<State>(() => ({
  matchId: 'demo', status: 'loading', error: null, stale: null, meta: null, game: null, balls: [], lastSeq: 0, at: null, summaries: [],
  conn: 'connecting', lostAt: null, viewers: 0, delay: null, heard: { live: 0, back: 0, drops: 0 }, catchUp: null, tab: 'live', sheet: null, asking: false, tour: null, toast: null, user: null,
  chat: [], chatState: 'idle', chatMore: false, unread: 0, poll: null, mine: [], leaders: null, leadersFailed: false, scope: 'all', verdict: null, qa: [],
  lang: saved<Lang>('lang', 'en'), theme: localStorage.getItem('kb.theme') === 'day' ? 'day' : 'night', ...listening(), shots: null,
  turn: null, big: false, cam: 'tv', simple: saved<string>('simple', 'no') === 'yes', text: saved<TextSize>('text', 'normal'),
}));
export const set = useStore.setState;
export const get = useStore.getState;

let toastId = 0;
export const toast = (text: string, tone?: 'good' | 'bad') => {
  const id = ++toastId;
  set({ toast: { id, text, tone } });
  setTimeout(() => get().toast?.id === id && set({ toast: null }), 4200);
};
/** The guide opens by itself each time someone opens the site and enters a match, until they have been all the way through it or asked it not to.
 *  "Not now" only lasts until the page is loaded again. A finished match works differently, so it has a short guide of its own. */
const tourKey = (matchId: string) => (isPast(matchId) ? 'kb.guide.past' : 'kb.guide'), notNow = new Set<string>();
export const toured = (matchId: string) => notNow.has(tourKey(matchId)) || !!localStorage.getItem(tourKey(matchId));
export const leaveTour = (forGood: boolean) => { const k = tourKey(get().matchId); notNow.add(k); if (forGood) localStorage.setItem(k, '1'); };
export const openSheet = (sheet: Sheet | null) => set({ sheet });
export const remember = (k: 'lang' | 'theme' | 'simple' | 'text' | 'ground' | 'listen', v: string) => localStorage.setItem(`kb.${k}`, v);

/** Things that want to know about each ball as it lands: the 3D ground, sound and speech. */
type BallListener = (b: Ball, live: boolean) => void;
const listeners = new Set<BallListener>();
export const onBall = (l: BallListener) => { listeners.add(l); return () => void listeners.delete(l); };
const criers = new Set<(n: number) => void>();
/** Fans cheering, in groups, as the server counts them. */
export const onCheer = (l: (n: number) => void) => { criers.add(l); return () => void criers.delete(l); };
export const cheered = (n: number) => criers.forEach((l) => l(n));
export type ReplayListener = (balls: Ball[]) => void;
const replayers = new Set<ReplayListener>();
export const onReplay = (l: ReplayListener) => { replayers.add(l); return () => void replayers.delete(l); };
export const playReplay = (balls: Ball[]) => replayers.forEach((l) => l(balls));

// ---------- match data ----------
interface Snapshot { match: { id: string; status: string; lastSeq: number; viewers: number }; meta: GameMeta | null; balls: Ball[]; summaries: Summary[] }
declare global { interface Window { __first?: { id: string; reply: Promise<unknown> } } }
const snapKey = (id: string) => `kb.snap.${id}`;

export async function loadMatch(matchId: string) {
  if (get().matchId !== matchId || get().status === 'error') set({ matchId, status: 'loading', error: null, balls: [], game: null, meta: null });
  let snap: Snapshot;
  let stale: number | null = null;
  try {
    // The page asked for its match before this code had even arrived. If that answer is good, it saves a trip. It is used once.
    const early = window.__first?.id === matchId ? await window.__first.reply.catch(() => null) as Snapshot | null : null;
    delete window.__first;
    snap = early ?? await api<Snapshot>(`/matches/${encodeURIComponent(matchId)}`);
    // The service worker may answer from its cache while offline.
    if (!navigator.onLine) stale = snap.balls.at(-1)?.ts ?? Date.now();
  } catch (e: any) {
    const kept = localStorage.getItem(snapKey(matchId));
    if (e.status || !kept) { set({ status: 'error', error: e.status === 404 ? 'no_match' : e.message }); return false; }
    snap = JSON.parse(kept);
    stale = snap.balls.at(-1)?.ts ?? Date.now();
  }
  if (!snap.meta) { set({ status: 'waiting', lastSeq: snap.match.lastSeq, viewers: snap.match.viewers }); return true; }
  set({
    status: 'ready', stale, meta: snap.meta, balls: snap.balls, game: replay(snap.meta, snap.balls),
    lastSeq: snap.balls.at(-1)?.seq ?? snap.match.lastSeq, summaries: snap.summaries, viewers: snap.match.viewers,
  });
  if (stale == null) keep();
  return true;
}

/** Saves the scorecard on the phone, so it opens with no network at all. */
function keep() {
  const s = get();
  if (!s.meta || isPast(s.matchId)) return;
  try {
    localStorage.setItem(snapKey(s.matchId), JSON.stringify({ match: { id: s.matchId, status: 'live', lastSeq: s.lastSeq, viewers: 0 }, meta: s.meta, balls: s.balls, summaries: s.summaries }));
    localStorage.setItem(`kb.seen.${s.matchId}`, JSON.stringify({ seq: s.lastSeq, at: Date.now() }));
  } catch { /* storage full or blocked: the app still works */ }
}

/** Adds balls in order. Returns false if they belong to a game we do not have yet. */
export function addBalls(list: Ball[], live: boolean): boolean {
  const s = get();
  const fresh = list.filter((b) => b.seq > s.lastSeq);
  if (!fresh.length) return true;
  if (!s.game || fresh.some((b) => b.game !== s.game!.meta.game) || fresh[0]!.seq !== s.lastSeq + 1) return false;
  for (const b of fresh) applyDelivery(s.game, b, b.seq);
  const last = fresh.at(-1)!;
  // The engine edits the state in place, so hand React a new object to notice.
  set({ balls: [...s.balls, ...fresh], game: { ...s.game }, lastSeq: last.seq, stale: null });
  if (live) listeners.forEach((l) => fresh.forEach((b) => l(b, true)));
  if (last.ends.over || last.wicket || !live) keep();
  return true;
}
export function startGame(meta: GameMeta) {
  set({ meta, game: replay(meta, []), balls: [], at: null, summaries: [], shots: null, status: 'ready' });
}
export function setCommentary(seq: number, c: Commentary) {
  const { balls } = get();
  const i = balls.findIndex((b) => b.seq === seq);
  if (i >= 0) set({ balls: balls.with(i, { ...balls[i]!, commentary: c }) });
}

export function showCatchUp(missed: Ball[], why: CatchUp['why'], secondsAway: number) {
  const { lang, matchId } = get();
  const { balls, earlier } = thisMatch(missed);
  const since = balls[0]!.seq - 1;
  set({ catchUp: { balls, earlier, why, secondsAway, story: storyOf(balls, lang) } });
  // Our own story shows at once. If the AI tells it better, swap that in.
  api<Story & { told: string | null }>(`/matches/${matchId}/catchup?since=${since}&lang=${lang}`).then((r) => {
    const c = get().catchUp;
    if (c?.balls === balls && r.told) set({ catchUp: { ...c, story: { ...c.story, told: r.told } } });
  }).catch(() => {});
}
/** On opening the app: did this fan leave mid-match? */
export async function catchUpFromLastVisit(seen: { seq: number; at: number } | null) {
  const { balls, matchId, lastSeq } = get();
  if (!seen || lastSeq - seen.seq < 6 || Date.now() - seen.at > 3 * 3600_000) return;
  let missed = balls.filter((b) => b.seq > seen.seq);
  if (missed[0]?.seq !== seen.seq + 1) missed = (await api<{ balls: Ball[] }>(`/matches/${matchId}/balls?since=${seen.seq}`).catch(() => ({ balls: [] }))).balls;
  if (missed.length >= 6) showCatchUp(missed, 'away', Math.round((Date.now() - seen.at) / 1000));
}

// ---------- account, predictions, chat, ask ----------
export async function loadUser() {
  const mine = theToken();
  if (!mine) return;
  try {
    const { user } = await api<{ user: User }>('/auth/me');
    if (theToken() !== mine) return; // logged out, or in as someone else, while we were asking
    set({ user });
    await loadMine();
  } catch { /* no network: tried again once the match is live */ }
}
export async function signIn(mode: 'login' | 'signup' | 'guest', body: Record<string, string> = {}) {
  const r = await api<{ token: string; user: User }>(`/auth/${mode}`, body);
  setToken(r.token);
  set({ user: r.user });
  toast(mode === 'login' ? `Welcome back, ${r.user.name}.` : mode === 'guest' ? `Welcome. You are playing as ${r.user.name}.` : `Welcome, ${r.user.name}. Your account is ready.`, 'good');
  void loadMine();
}
/** Turns this guest into a full account. Points, picks and messages stay with it. */
export async function keepGuest(body: Record<string, string>) {
  const { user } = await api<{ user: User }>('/auth/keep', body);
  set((s) => ({ user, chat: s.chat.map((m) => (m.userId === user.id ? { ...m, name: user.name } : m)) }));
  toast(`Saved, ${user.name}. Log in with your email from any phone.`, 'good');
  void loadLeaders();
}
export const isGuest = (u: User | null) => !!u?.email.endsWith('@guest.krikbuzz.local');
const forget = () => set({ user: null, mine: [] });
export const signOut = () => { setToken(null); forget(); };
whenLoginEnds((asked) => {
  forget();
  if (asked) openSheet({ kind: 'login', why: 'Your login has ended. Log in again to carry on.', mode: 'login' });
  else toast('You have been logged out. Log in again to predict and chat.');
});
watchToken(() => (hasToken() ? void loadUser() : forget()));
/** Runs `then` straight away for a signed-in fan, or after they log in. */
export const withUser = async (why: string, then: () => void) => {
  if (!get().user && hasToken()) await loadUser(); // the page has just opened and the login is still being checked
  if (get().user) then(); else openSheet({ kind: 'login', why, then });
};

export const loadMine = async () => {
  if (!get().user) return;
  set({ mine: (await api<{ predictions: Prediction[] }>(`/matches/${get().matchId}/predictions`).catch(() => ({ predictions: get().mine }))).predictions });
};
/** Puts up a new table and marks who has climbed or slipped since the one before it. */
let ranks = new Map<string, number>(), ranked = '';
export function showLeaders(leaders: Leader[]) {
  const key = `${get().matchId}.${get().scope}`, was = ranked === key ? ranks : new Map<string, number>();
  ranks = new Map(leaders.map((l) => [l.userId, l.rank]));
  ranked = key;
  const moved = leaders.some((l) => was.has(l.userId) && was.get(l.userId) !== l.rank), old = new Map(get().leaders?.map((l) => [l.userId, l.up]));
  set({ leadersFailed: false, leaders: leaders.map((l) => ({ ...l, up: moved ? (was.has(l.userId) ? was.get(l.userId)! - l.rank : 0) : old.get(l.userId) })) });
}
export const setScope = (scope: 'all' | 'game') => { set({ scope, leaders: null, leadersFailed: false }); void loadLeaders(); };
export const loadLeaders = async () => {
  const { scope, matchId } = get();
  try {
    const { leaderboard } = await api<{ leaderboard: Leader[] }>(`/matches/${matchId}/leaderboard?scope=${scope}`);
    if (get().scope === scope) showLeaders(leaderboard);
  } catch { set({ leadersFailed: !get().leaders }); }
};
export async function loadChat() {
  set({ chatState: get().chat.length ? 'ready' : 'loading' });
  try { const r = await api<{ messages: ChatMsg[]; more: boolean }>(`/matches/${get().matchId}/chat`); set({ chat: r.messages, chatMore: r.more, chatState: 'ready' }); } catch { if (!get().chat.length) set({ chatState: 'error' }); }
}
let fetching = false;
/** The page of messages before the oldest one on the screen. */
export async function loadEarlierChat() {
  const { matchId, chat, chatMore } = get();
  if (fetching || !chatMore || !chat[0]) return;
  fetching = true;
  try {
    const r = await api<{ messages: ChatMsg[]; more: boolean }>(`/matches/${matchId}/chat?before=${chat[0].id}`);
    if (get().matchId === matchId) set((s) => ({ chat: [...r.messages.filter((m) => !s.chat.some((x) => x.id === m.id)), ...s.chat], chatMore: r.more }));
  } catch { /* scrolling up again asks again */ } finally { fetching = false; }
}
export const addChat = (m: ChatMsg) => set((s) => (s.chat.some((x) => x.id === m.id) ? s : { chat: [...s.chat, m].slice(-500), unread: s.tab === 'chat' ? 0 : s.unread + 1 }));

// ---------- rewind ----------
let past: { meta: GameMeta; at: number; balls: Ball[]; game: GameState } | null = null;
/** The match as this fan is looking at it: live, or as it stood at the ball they rewound to. */
export function useShown(): State {
  const s = useStore();
  if (s.at == null || !s.meta) return s;
  if (past?.at !== s.at || past.meta !== s.meta) {
    const balls = s.balls.filter((b) => b.seq <= s.at!);
    past = { meta: s.meta, at: s.at, balls, game: replay(s.meta, balls) };
  }
  const over = (no: number) => past!.balls.some((b) => b.innings === no && b.ends.innings);
  return { ...s, balls: past.balls, game: past.game, summaries: s.summaries.filter((x) => over(x.innings)) };
}
/** Goes to the first ball and lets the match play from there. */
let rolling = false;
export const playFromStart = () => { const b = get().balls[0]; if (b) { rolling = true; rewindTo(b.seq); scrollTo({ top: 0, behavior: 'smooth' }); } };
export const wasRolling = () => { const r = rolling; rolling = false; return r; };
export function rewindTo(seq: number | null) {
  const { balls } = get();
  if (seq != null && !balls.some((b) => b.seq === seq)) return;
  set({ at: seq });
  if (seq == null) { set({ shots: null }); const b = balls.at(-1); if (b) playReplay([b]); }
}

let qaId = 0;
export async function askMatch(q: string) {
  const id = ++qaId, { at, balls } = get(), b = at == null ? null : balls.find((x) => x.seq === at);
  set((s) => ({ qa: [...s.qa, { id, q, when: b ? `As it was at over ${b.over - 1}.${b.ball}` : undefined }] }));
  const patch = (p: Partial<QA>) => set((s) => ({ qa: s.qa.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
  try {
    const r = await api(`/matches/${get().matchId}/ask`, { question: q, lang: get().lang, ...(at == null ? {} : { at }) });
    patch({ a: r.answer, answered: r.answered, chat: r.chat, ideas: r.ideas, source: r.source, how: r.how, proof: r.proof });
    return r.answer as string;
  } catch (e: any) { patch({ error: e.message }); return null; }
}
/** Opens Ask AI, with a question already asked if there is one. */
export const askNow = (q?: string) => { set({ asking: true }); if (q) void askMatch(q); };
export const go = (path: string) => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); };

/** Wide screens show the ground and one panel side by side. Phones show one thing at a time. */
export const wideQuery = matchMedia('(min-width: 960px)');
export const isWide = () => wideQuery.matches;
/** On a computer the ground opens big, unless this fan made it smaller last time. On a phone it opens small, so the score and sections show. */
export const opensBig = () => wideQuery.matches && saved<string>('ground', 'big') === 'big';

export async function rename(name: string) {
  const { user } = await api<{ user: User }>('/auth/me', { name }, 'PATCH');
  set((s) => ({ user, chat: s.chat.map((m) => (m.userId === user.id ? { ...m, name: user.name } : m)) }));
  void loadLeaders();
}
