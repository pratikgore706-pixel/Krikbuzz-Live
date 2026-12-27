/**
 * The WebSocket hub. Rules it guarantees to every client:
 *  1. balls arrive in seq order, with no gap and no repeat;
 *  2. missed balls (after `since`) come before any live ball;
 *  3. one slow phone never holds up the others.
 */
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { LANGS, type Ball, type Lang } from '../shared/types.ts';
import type { Bus, BusEvent } from './bus.ts';
import { ballsAfter, type Match } from './store.ts';
import type { Db } from './db.ts';

interface Client { ws: WebSocket; last: number; syncing: boolean; held: string[]; heldBalls: Ball[]; alive: boolean; lang: Lang; cheered: number; said: number }
const MAX_BUFFER = 4_000_000;
/** With a bigger crowd than this, three packets for each ball would cost more than the late one. */
const NUDGE_UP_TO = 2000;
/** Between two heartbeats, 25 seconds apart. */
const SAID_MAX = 500;

export function makeHub(server: Server, db: Db, bus: Bus, matches: Map<string, Match>, serverId: string, ballMs: number, log: (m: string) => void) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  const rooms = new Map<string, Set<Client>>();
  const elsewhere = new Map<string, { counts: Record<string, number>; langs: Record<string, Lang[]>; at: number }>();
  const reloading = new Map<string, Promise<void>>();
  const listeners: ((e: BusEvent) => void)[] = [];
  const cheers = new Map<string, number>();

  const send = (c: Client, text: string) => {
    if (c.ws.readyState !== 1) return;
    // Too far behind: hang up. The app reconnects with its last seq and is replayed what it missed.
    if (c.ws.bufferedAmount > MAX_BUFFER) return c.ws.terminate();
    c.ws.send(text);
  };
  const sendBall = (c: Client, b: Ball, text?: string) => {
    if (b.seq <= c.last) return;
    c.last = b.seq;
    send(c, text ?? JSON.stringify(b));
  };

  /**
   * If the last packet of a ball is lost on the way, nothing follows it, so the sender notices late: 0.7 to 1.2 seconds on the
   * live link, for 1 delivery in 4,500. Tiny pings right behind the ball make the loss show at once, and it is sent again.
   * Sometimes the first pings are lost with the ball, or the second copy is lost too, so two more follow a little later.
   * Browsers answer pings by themselves, and no page or program ever sees them.
   */
  function nudge(room: Set<Client>) {
    if (room.size > NUDGE_UP_TO) return;
    for (const ms of [40, 120, 300, 600]) setTimeout(() => { for (const c of room) if (c.ws.readyState === 1) c.ws.ping(); }, ms).unref();
  }

  function deliver(matchId: string, msg: BusEvent['msg']) {
    const room = rooms.get(matchId);
    if (!room?.size) return;
    if (msg.type === 'ball') nudge(room);
    const text = JSON.stringify(msg);
    for (const c of room) {
      if (c.syncing) {
        if (msg.type === 'ball') c.heldBalls.push(msg as unknown as Ball);
        else c.held.push(text);
      } else if (msg.type === 'ball') sendBall(c, msg as unknown as Ball, text);
      else send(c, text);
    }
  }

  /** Redis pub/sub can drop messages. If a seq is skipped, refill from the database before going on. */
  function heal(m: Match) {
    if (reloading.has(m.id)) return;
    const from = m.lastSeq;
    reloading.set(m.id, (async () => {
      try {
        await m.load();
        for (const b of m.fromMemory(from) ?? await ballsAfter(db, m.id, m.from(from))) deliver(m.id, b as any);
      } catch (e) { log(`refill failed: ${(e as Error).message}`); }
      reloading.delete(m.id);
    })());
  }

  bus.subscribe((e) => {
    const { matchId, msg } = e;
    if (msg.type === 'presence') {
      elsewhere.set(msg.server, { counts: msg.counts, langs: msg.langs, at: Date.now() });
      return;
    }
    const m = matches.get(matchId);
    if (!m) return;
    if (msg.type === 'ball') {
      const b = msg as unknown as Ball;
      const mine = msg.server === serverId;
      delete msg.server;
      if (!mine) {
        if (b.seq <= m.lastSeq) return;
        if (b.seq !== m.lastSeq + 1 || !m.state || m.state.meta.game !== b.game) return heal(m);
        try { m.add(b); } catch { return heal(m); }
      }
    } else if (msg.type === 'game') {
      if (msg.server !== serverId && m.row.game < msg.meta.game) m.startGame(msg.meta);
    } else if (msg.type === 'commentary') m.patchCommentary(msg.seq, msg.commentary);
    listeners.forEach((l) => l(e));
    if (msg.type !== 'control') deliver(matchId, msg);
  });

  async function join(ws: WebSocket, url: URL) {
    const m = matches.get(url.searchParams.get('matchId') ?? 'demo');
    if (!m) {
      ws.send(JSON.stringify({ type: 'error', code: 'no_match', message: 'There is no match with that id.' }));
      return ws.close(4404, 'no such match');
    }
    const raw = url.searchParams.get('since');
    const since = raw != null && /^\d{1,9}$/.test(raw) ? Number(raw) : null;
    const lang = LANGS.find((l) => l === url.searchParams.get('lang')) ?? 'en';
    const c: Client = { ws, last: since ?? m.lastSeq, syncing: true, held: [], heldBalls: [], alive: true, lang, cheered: 0, said: 0 };
    // A seq from the future (say, a wiped test database) would silence the feed for this fan, so start them at now.
    if (c.last > m.lastSeq) c.last = m.lastSeq;
    let room = rooms.get(m.id);
    if (!room) rooms.set(m.id, (room = new Set()));
    room.add(c);
    ws.on('pong', () => { c.alive = true; });
    ws.on('message', (d) => {
      // The app says something every few seconds. A line that never stops talking is hung up on.
      if (++c.said > SAID_MAX) return ws.close(1008, 'too many messages');
      const said = String(d);
      if (said === '{"type":"ping"}') send(c, '{"type":"pong"}');
      // One cheer a second each. They are counted here and sent on together, so a loud crowd is still one small message.
      else if (said === '{"type":"cheer"}' && Date.now() - c.cheered > 900) { c.cheered = Date.now(); cheers.set(m.id, (cheers.get(m.id) ?? 0) + 1); }
    });
    ws.on('close', () => room!.delete(c));
    ws.on('error', () => ws.terminate());

    send(c, JSON.stringify({ type: 'hello', matchId: m.id, seq: m.lastSeq, since: c.last, status: m.row.status, viewers: viewers(m.id), ballMs }));
    const missed = m.fromMemory(c.last) ?? (await ballsAfter(db, m.id, m.from(c.last)));
    for (const b of missed) sendBall(c, b);
    for (const b of c.heldBalls) sendBall(c, b);
    c.syncing = false;
    for (const t of c.held) send(c, t);
    c.held = [];
    c.heldBalls = [];
    send(c, JSON.stringify({ type: 'synced', seq: c.last, replayed: missed.length }));
  }

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname !== '/ws') return void socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      join(ws, url).catch((e) => { log(`join failed: ${e.message}`); ws.terminate(); });
    });
  });

  const others = () => [...elsewhere].filter(([id, v]) => id !== serverId && v.at > Date.now() - 12_000).map(([, v]) => v);
  const viewers = (id: string) => (rooms.get(id)?.size ?? 0) + others().reduce((n, o) => n + (o.counts[id] ?? 0), 0);

  const shown = new Map<string, number>();
  const cheering = setInterval(() => {
    for (const [matchId, count] of cheers) bus.publish({ matchId, msg: { type: 'cheer', count } });
    cheers.clear();
  }, 600);
  const presence = setInterval(() => {
    if (bus.redis) {
      bus.publish({ matchId: '*', msg: {
        type: 'presence', server: serverId,
        counts: Object.fromEntries([...rooms].map(([id, r]) => [id, r.size])),
        langs: Object.fromEntries([...rooms].map(([id, r]) => [id, [...new Set([...r].map((c) => c.lang))]])),
      } });
    }
    for (const id of rooms.keys()) {
      const n = viewers(id);
      if (shown.get(id) !== n) { shown.set(id, n); deliver(id, { type: 'viewers', count: n }); }
    }
  }, 3000);
  const heartbeat = setInterval(() => {
    for (const r of rooms.values()) for (const c of r) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      c.said = 0;
      c.ws.ping();
    }
  }, 25_000);

  return {
    viewers,
    /** Languages fans are watching in, so AI lines are only written in languages someone reads. */
    langs(id: string): Lang[] {
      const s = new Set<Lang>(['en']);
      rooms.get(id)?.forEach((c) => s.add(c.lang));
      others().forEach((o) => o.langs[id]?.forEach((l) => s.add(l)));
      return [...s];
    },
    onEvent: (l: (e: BusEvent) => void) => void listeners.push(l),
    close() {
      clearInterval(presence);
      clearInterval(cheering);
      clearInterval(heartbeat);
      for (const c of wss.clients) c.close(1012, 'restarting');
      wss.close();
    },
  };
}
export type Hub = ReturnType<typeof makeHub>;
