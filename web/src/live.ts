/**
 * The live connection. It remembers the last seq, so after any drop it asks for exactly
 * what it missed. Missed balls are collected first and shown as one catch-up story.
 */
import type { Ball } from '@shared/types';
import { addBalls, addChat, cheered, get, loadLeaders, loadMatch, loadMine, loadUser, set, setCommentary, showCatchUp, startGame, toast } from './store';

let ws: WebSocket | null = null;
let stopped = true;
let tries = 0;
let timer: number | undefined;
let watchdog: number | undefined;
let everLive = false;

function connect() {
  clearTimeout(timer);
  if (stopped || get().conn === 'tunnel') return;
  const { matchId, lastSeq, lang } = get();
  const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeq}&lang=${lang}`);
  ws = sock;
  let syncing: Ball[] | null = [];
  const alive = () => {
    clearTimeout(watchdog);
    // A ball comes every 3 seconds. Long silence means a dead connection the phone has not noticed.
    watchdog = window.setTimeout(() => sock.close(), 12_000);
  };
  alive();
  // Half of a there-and-back trip is how long a ball takes to get here.
  let sent = 0;
  const trips: number[] = [];
  const ping = () => { if (sock.readyState === 1 && document.visibilityState === 'visible') { sent = performance.now(); sock.send('{"type":"ping"}'); } };
  // Not while the page is still being built, or the phone's own work would be counted. The quickest of the last few is the truest.
  const first = window.setTimeout(ping, 3000), beat = window.setInterval(ping, 8000);

  sock.onmessage = async (e) => {
    if (ws !== sock) return;
    alive();
    const m = JSON.parse(e.data);
    switch (m.type) {
      case 'pong': trips.push((performance.now() - sent) / 2); set({ delay: Math.max(1, Math.round(Math.min(...trips.slice(-4)))) }); break;
      case 'hello': set({ viewers: m.viewers }); break;
      case 'ball':
        if (syncing) syncing.push(m);
        else if (!addBalls([m], true)) void resync();
        else set((s) => ({ heard: { ...s.heard, live: s.heard.live + 1 } }));
        break;
      case 'synced': {
        const missed = syncing ?? [];
        syncing = null;
        const lostAt = get().lostAt;
        tries = 0;
        if (missed.length && !addBalls(missed, false)) await loadMatch(matchId);
        set((s) => ({ conn: 'live', lostAt: null, heard: { ...s.heard, back: s.heard.back + (everLive ? missed.length : 0), drops: s.heard.drops + (everLive ? 1 : 0) } }));
        if (everLive && missed.length >= 3) showCatchUp(missed, 'network', lostAt ? Math.round((Date.now() - lostAt) / 1000) : 0);
        everLive = true;
        if (!get().user) void loadUser(); // opened without network: the saved login could not be checked until now
        break;
      }
      case 'game': startGame(m.meta); void loadMine(); break;
      case 'commentary': setCommentary(m.seq, m.commentary); break;
      case 'viewers': set({ viewers: m.count }); break;
      case 'cheer': cheered(m.count); break;
      case 'chat': addChat(m); break;
      case 'poll': set({ poll: { key: `${m.game}.${m.innings}.${m.over}`, counts: m.counts } }); break;
      case 'summary': void loadMine(); set((s) => ({ summaries: [...s.summaries.filter((x) => x.innings !== m.summary.innings), m.summary] })); break;
      case 'over_result': overResult(m); break;
    }
  };
  sock.onclose = () => {
    clearTimeout(first);
    clearInterval(beat);
    if (ws !== sock) return;
    clearTimeout(watchdog);
    if (stopped) return;
    if (get().conn !== 'tunnel') set((s) => ({ conn: 'lost', lostAt: s.lostAt ?? Date.now() }));
    // Back off a little more each time, with some randomness so a million phones do not return in the same instant.
    timer = window.setTimeout(connect, Math.min(8000, 400 * 2 ** tries++) * (0.6 + Math.random() * 0.8));
  };
}

async function resync() {
  await loadMatch(get().matchId);
  ws?.close();
}

function overResult(m: { game: number; innings: number; over: number; runs: number; scored: number; leaders: any }) {
  const pick = get().mine.find((p) => p.game === m.game && p.innings === m.innings && p.over === m.over);
  if (m.leaders) set({ leaders: m.leaders });
  if (!pick) return;
  // Spread out, so everyone who predicted does not ask the server at once.
  setTimeout(async () => {
    await loadMine();
    const done = get().mine.find((p) => p.id === pick.id);
    if (done?.points != null) toast(done.points === 10 ? `Spot on! Over ${m.over} went for ${m.runs}. You get 10 points.` : done.points === 3 ? `Close. Over ${m.over} went for ${m.runs}. You get 3 points.` : `Over ${m.over} went for ${m.runs}. No points this time.`, done.points ? 'good' : undefined);
    void loadLeaders();
  }, Math.random() * 800);
}

export function startLive() {
  stopped = false;
  everLive = false;
  set({ conn: 'connecting', lostAt: null, heard: { live: 0, back: 0, drops: 0 } });
  connect();
  const wake = () => { if (document.visibilityState === 'visible' && ws?.readyState !== 1) { tries = 0; connect(); } };
  const offline = () => ws?.close();
  addEventListener('online', wake);
  addEventListener('offline', offline);
  document.addEventListener('visibilitychange', wake);
  return () => {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(watchdog);
    removeEventListener('online', wake);
    removeEventListener('offline', offline);
    document.removeEventListener('visibilitychange', wake);
    ws?.close();
    ws = null;
  };
}
/** Tells the whole stadium. Everyone watching sees it, this fan included, because it goes through the server. */
export const cheer = () => { if (ws?.readyState === 1) ws.send('{"type":"cheer"}'); };

/** Reconnects so the server learns the new language. */
export const relang = () => { if (get().conn === 'live') { everLive = false; ws?.close(); tries = 0; } };

export function enterTunnel() {
  set({ conn: 'tunnel', lostAt: Date.now(), catchUp: null, at: null });
  ws?.close();
  clearTimeout(timer);
}
export function leaveTunnel() {
  set({ conn: 'connecting' });
  tries = 0;
  connect();
}
