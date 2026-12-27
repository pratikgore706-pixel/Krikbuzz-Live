/** Runs the real server on a real port with fast balls, and checks the published contract end to end. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import { WebSocket } from 'ws';
import { buildApp } from '../server/app.ts';
import { replay, bucketOf, predictionPoints } from '../shared/engine.ts';
import { dbSsl } from '../server/db.ts';
import { makePush } from '../server/push.ts';
import { closeUnbowled, isLocked } from '../server/predictions.ts';
import type { Ball } from '../shared/types.ts';

let server: Awaited<ReturnType<typeof buildApp>>, base = '', ws = '';
const BALL_MS = 90;
const call = async (path: string, body?: unknown, token?: string, method = body === undefined ? 'GET' : 'POST') => {
  const r = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as any, headers: r.headers };
};
let n = 0;
const run = Date.now().toString(36);
const fan = async () => (await call('/api/auth/signup', { email: `fan${++n}.${run}@test.in`, password: 'secret123', name: `Fan ${n} ${run}` })).body.token as string;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function listen(since?: number, extra = '') {
  const sock = new WebSocket(`${ws}/ws?matchId=demo${since == null ? '' : `&since=${since}`}${extra}`), all: any[] = [];
  sock.on('message', (d) => all.push(JSON.parse(String(d))));
  return { sock, all, balls: () => all.filter((m) => m.type === 'ball') as Ball[], open: new Promise<void>((r) => sock.on('open', () => r())) };
}
const until = async (f: () => boolean | Promise<boolean>, ms = 20_000) => { const end = Date.now() + ms; while (!(await f())) { if (Date.now() > end) throw new Error('timed out'); await wait(15); } };

beforeAll(async () => {
  server = await buildApp({ port: 0, host: '127.0.0.1', databaseUrl: process.env.TEST_DATABASE_URL ?? '', dataDir: 'memory', redisUrl: process.env.TEST_REDIS_URL ?? '', jwtSecret: 'test', adminEmail: 'boss@test.in', adminPassword: 'bosspass', ballMs: BALL_MS, retainGames: 3, vapidSubject: 'https://x.test', llmDailyLimit: 0, commentaryBatchMs: 0, logLevel: 'silent' });
  await server.start();
  for (let i = 0; ; i++) {
    try { await server.app.listen({ port: 20_000 + Math.floor(Math.random() * 40_000), host: '127.0.0.1' }); break; } catch (e: any) { if (i > 20 || !['EADDRINUSE', 'EACCES'].includes(e.code)) throw e; }
  }
  const port = (server.app.server.address() as any).port;
  base = `http://127.0.0.1:${port}`;
  ws = `ws://127.0.0.1:${port}`;
});
afterAll(() => server.stop());

describe('health and auth', () => {
  it('is healthy', async () => expect((await call('/api/health')).body).toEqual({ status: 'ok' }));
  it('lets a fan change their name, with the chat rules, and shows their record', async () => {
    const token = await fan();
    expect((await call('/api/auth/me', { name: 'New name' }, undefined, 'PATCH')).status).toBe(401);
    expect((await call('/api/auth/me', { name: 'ch*tiya' }, token, 'PATCH')).status).toBe(400);
    expect((await call('/api/auth/me', { name: ' ' }, token, 'PATCH')).status).toBe(400);
    const said = await call('/api/matches/demo/chat', { text: 'What a shot' }, token);
    const r = await call('/api/auth/me', { name: 'Asha R' }, token, 'PATCH');
    expect(r.body.user.name).toBe('Asha R');
    expect((await call('/api/auth/me', undefined, token)).body.user.name).toBe('Asha R');
    expect((await call('/api/matches/demo/chat')).body.messages.find((m: any) => m.id === said.body.message.id).name).toBe('Asha R');
    expect((await call('/api/auth/me/record')).status).toBe(401);
    expect((await call('/api/auth/me/record', undefined, token)).body).toEqual({ predictions: 0, points: 0, correct: 0, recent: [] });
    expect((await call('/api/auth/signup', { email: `rude.${run}@test.in`, password: 'secret123', name: 'madarch0d' })).status).toBe(400);
  });
  it('signs up, logs in and never returns the password', async () => {
    const up = await call('/api/auth/signup', { email: `Asha.${run}@Test.in`, password: 'secret123', name: 'Asha' });
    expect(up.status).toBe(201);
    expect(up.body).toMatchObject({ token: expect.any(String), user: { email: `asha.${run}@test.in`, name: 'Asha', role: 'fan' } });
    expect(JSON.stringify(up.body)).not.toMatch(/password|scrypt/);
    expect((await call('/api/auth/login', { email: `asha.${run}@test.in`, password: 'secret123' })).status).toBe(200);
    expect((await call('/api/auth/login', { email: `asha.${run}@test.in`, password: 'wrong' })).status).toBe(401);
    expect((await call('/api/auth/login', { email: 'nobody@test.in', password: 'wrong' })).status).toBe(401);
    expect((await call('/api/auth/signup', { email: `asha.${run}@test.in`, password: 'secret123', name: 'Again' })).status).toBe(409);
  });
  it('rejects bad input and ignores a role sent by the client', async () => {
    expect((await call('/api/auth/signup', { email: 'nope', password: 'secret123', name: 'x' })).status).toBe(400);
    expect((await call('/api/auth/signup', { email: 'a@b.in', password: '1', name: 'x' })).status).toBe(400);
    expect((await call('/api/auth/signup', { email: `sneaky.${run}@b.in`, password: 'secret123', name: 'x', role: 'admin' })).body.user.role).toBe('fan');
  });
  it('lets a visitor in as a guest with one tap: an ordinary fan who can predict, and nobody can log in as them', async () => {
    const one = await call('/api/auth/guest', {}), two = await call('/api/auth/guest', {});
    expect(one.status).toBe(201);
    expect(one.body.user).toMatchObject({ role: 'fan', name: expect.stringMatching(/^Guest \d{4}$/) });
    expect(two.body.user.id).not.toBe(one.body.user.id);
    expect((await call('/api/matches/demo/simulate', { action: 'ball' }, one.body.token)).status).toBe(403);
    expect((await call('/api/matches/demo/chat', { text: 'Hello from a guest' }, one.body.token)).status).toBe(201);
    expect((await call('/api/auth/login', { email: one.body.user.email, password: 'guest' })).status).toBe(401);
  });
  it('lets a guest keep the account, points and messages with an email, once, and never takes someone else’s', async () => {
    const guest = (await call('/api/auth/guest', {})).body, mine = { email: `kept.${run}@test.in`, password: 'secret123', name: 'Kavya' };
    expect((await call('/api/auth/keep', mine)).status).toBe(401);
    expect((await call('/api/auth/keep', { ...mine, email: `asha.${run}@test.in` }, guest.token)).status).toBe(409);
    expect((await call('/api/auth/keep', { ...mine, password: '1' }, guest.token)).status).toBe(400);
    const kept = await call('/api/auth/keep', mine, guest.token);
    expect(kept.body.user).toEqual({ id: guest.user.id, email: mine.email, name: 'Kavya', role: 'fan' });
    const again = await call('/api/auth/login', mine);
    expect(again.body.user.id).toBe(guest.user.id);
    expect((await call('/api/auth/keep', { ...mine, email: `other.${run}@test.in` }, again.body.token)).status).toBe(409);
    expect((await call('/api/auth/signup', { email: 'guest-1@guest.krikbuzz.local', password: 'secret123', name: 'x' })).status).toBe(400);
  });
  it('lets the public demo fan from the README in, as an ordinary fan', async () => {
    const r = await call('/api/auth/login', { email: 'fan@krikbuzz.example', password: 'HowzatDemo2026' });
    expect(r.status).toBe(200);
    expect(r.body.user.role).toBe('fan');
    expect((await call('/api/matches/demo/simulate', {}, r.body.token)).status).toBe(403);
  });
  it('keeps simulate for admins', async () => {
    expect((await call('/api/matches/demo/simulate', {})).status).toBe(401);
    expect((await call('/api/matches/demo/simulate', {}, 'forged.token.here')).status).toBe(401);
    expect((await call('/api/matches/demo/simulate', {}, await fan())).status).toBe(403);
    const boss = (await call('/api/auth/login', { email: 'boss@test.in', password: 'bosspass' })).body.token;
    const r = await call('/api/matches/demo/simulate', { event: 'six' }, boss);
    expect(r.status).toBe(202);
    await until(async () => (await call(`/api/matches/demo/balls?since=${r.body.afterSeq}`)).body.balls.some((b: Ball) => b.runsBat === 6));
  });
  it('lets admins bowl at most 20 balls a minute by hand, however many of them press', async () => {
    const boss = (await call('/api/auth/login', { email: 'boss@test.in', password: 'bosspass' })).body.token;
    const r = await Promise.all(Array.from({ length: 25 }, () => call('/api/matches/demo/simulate', { event: 'dot' }, boss)));
    expect(new Set(r.map((x) => x.status))).toEqual(new Set([202, 429]));
    expect(r.filter((x) => x.status === 202).length).toBeLessThanOrEqual(20);
  });
});

describe('live feed', () => {
  it('lists the demo match', async () => expect((await call('/api/matches')).body.matches[0]).toMatchObject({ id: 'demo', status: 'live' }));
  it('returns every ball after since, with no gaps', async () => {
    await until(() => server.matches.get('demo')!.lastSeq > 30);
    const all = (await call('/api/matches/demo/balls?since=0')).body.balls as Ball[], some = (await call('/api/matches/demo/balls?since=12')).body.balls as Ball[];
    expect(all.map((b) => b.seq)).toEqual(all.map((_, i) => all[0]!.seq + i));
    const cut = Math.max(13, all[0]!.seq);
    expect(some[0]!.seq).toBe(cut);
    expect((await call('/api/matches/demo/balls?since=999999')).body.balls).toEqual([]);
    expect((await call('/api/matches/demo/balls?since=-4')).status).toBe(400);
    expect((await call('/api/matches/nope/balls')).status).toBe(404);
  });
  it('sends a score with every ball that matches a recount', async () => {
    const { meta, balls } = (await call('/api/matches/demo')).body;
    for (const k of [1, Math.floor(balls.length / 2), balls.length]) {
      const last = balls[k - 1] as Ball, inn = replay(meta, balls.slice(0, k)).innings[last.innings - 1]!;
      expect(last.score).toMatchObject({ runs: inn.runs, wickets: inn.wickets, legalBalls: inn.legal });
      expect(last.score.runRate).toBeCloseTo(inn.legal ? (inn.runs * 6) / inn.legal : 0, 1);
    }
  });
});

describe('realtime', () => {
  it('replays missed balls in order before live ones', async () => {
    const at = server.matches.get('demo')!.lastSeq, c = listen(at - 20);
    await until(() => c.balls().length > 32);
    const seqs = c.balls().map((b) => b.seq);
    expect(seqs).toEqual(seqs.map((_, i) => at - 19 + i));
    const synced = c.all.findIndex((m) => m.type === 'synced');
    expect(c.all.slice(0, synced).filter((m) => m.type === 'ball').length).toBeGreaterThanOrEqual(20);
    c.sock.close();
  });
  it('survives 12 drops in a row without losing or repeating a ball', async () => {
    let since = server.matches.get('demo')!.lastSeq;
    const start = since, got: number[] = [];
    for (let i = 0; i < 12; i++) {
      const c = listen(since);
      await until(() => c.balls().length >= 2);
      c.sock.terminate();
      got.push(...c.balls().map((b) => b.seq));
      since = got.at(-1)!;
      await wait(Math.random() * 200);
    }
    expect(got).toEqual(got.map((_, i) => start + 1 + i));
  });
  it('gives 50 clients every ball within a second', async () => {
    const cs = Array.from({ length: 50 }, () => listen());
    const late: number[] = [];
    cs.forEach((c) => c.sock.on('message', (d) => { const m = JSON.parse(String(d)); if (m.type === 'ball') late.push(Date.now() - m.ts); }));
    await Promise.all(cs.map((c) => c.open));
    await until(() => cs.every((c) => c.balls().length >= 20));
    const from = Math.max(...cs.map((c) => c.balls()[0]!.seq)), to = Math.min(...cs.map((c) => c.balls().at(-1)!.seq));
    for (const c of cs) expect(c.balls().filter((b) => b.seq >= from && b.seq <= to).length).toBe(to - from + 1);
    expect(Math.max(...late)).toBeLessThan(1000);
    cs.forEach((c) => c.sock.close());
  });
  it('sends cheers to everyone as one count, and ignores a fan who hammers the button', async () => {
    const a = listen(), b = listen(), heard = () => b.all.filter((m) => m.type === 'cheer').reduce((n, m) => n + m.count, 0);
    await Promise.all([a.open, b.open]);
    await until(() => a.all.some((m) => m.type === 'synced') && b.all.some((m) => m.type === 'synced'));
    for (let i = 0; i < 20; i++) a.sock.send('{"type":"cheer"}');
    b.sock.send('{"type":"cheer"}');
    await until(() => heard() >= 2);
    await wait(800);
    expect(heard()).toBe(2);
    a.sock.close();
    b.sock.close();
  });
  it('closes politely for an unknown match', async () => {
    const s = new WebSocket(`${ws}/ws?matchId=nope`);
    expect(await new Promise((r) => s.on('close', (c) => r(c)))).toBe(4404);
  });
});

describe('predictions', () => {
  const now = () => { const r = server.matches.get('demo')!.row; return { game: r.game, innings: r.innings, over: r.over_no }; };
  const calm = () => until(() => { const b = server.matches.get('demo')!.balls.at(-1); return !!b && b.over < 17 && b.ball <= 2 && b.score.wickets <= 4 && (b.score.need == null || b.score.need > 60); }, 60_000);
  it('knows which overs are locked', () => {
    const at = { game: 2, innings: 1, over: 5 };
    expect(isLocked(at, { ...at })).toBe(true);
    expect(isLocked(at, { ...at, over: 6 })).toBe(false);
    expect(isLocked({ ...at, innings: 2 }, { ...at, over: 20 })).toBe(true);
    expect(isLocked(at, { ...at, innings: 2, over: 1 })).toBe(false);
    expect(isLocked(at, { game: 3, innings: 1, over: 1 })).toBe(false);
  });
  it('needs a login and a valid bucket', async () => {
    expect((await call('/api/matches/demo/predictions', { innings: 1, over: 5, bucket: '0-5' })).status).toBe(401);
    expect((await call('/api/matches/demo/predictions', { innings: 1, over: 5, bucket: '7-9' }, await fan())).status).toBe(400);
  });
  it('locks started overs, takes one guess per fan, and scores it', async () => {
    const t = await fan();
    await calm();
    const at = now();
    expect((await call('/api/matches/demo/predictions', { innings: at.innings, over: at.over, bucket: '0-5' }, t)).body.error).toBe('locked');
    const tries = await Promise.all(Array.from({ length: 10 }, () => call('/api/matches/demo/predictions', { innings: at.innings, over: at.over + 1, bucket: '6-10' }, t)));
    expect(tries.map((r) => r.status).sort()).toEqual([201, ...Array(9).fill(409)]);
    let mine: any;
    await until(async () => { mine = (await call('/api/matches/demo/predictions', undefined, t)).body.predictions[0]; return mine.points != null; });
    const runs = (await call('/api/matches/demo/balls?since=0')).body.balls.filter((b: Ball) => b.game === at.game && b.innings === at.innings && b.over === at.over + 1).reduce((s: number, b: Ball) => s + b.runs, 0);
    expect(mine).toMatchObject({ overRuns: runs, points: predictionPoints('6-10', runs) });
    const row = (await call('/api/matches/demo/leaderboard')).body.leaderboard.find((r: any) => r.name === `Fan ${n} ${run}`);
    expect(row).toMatchObject({ points: mine.points, predictions: 1, correct: bucketOf(runs) === '6-10' ? 1 : 0 });
  });
  it('closes guesses for overs that were never bowled, at no cost to the fan', async () => {
    const t = await fan(), id = (await call('/api/auth/me', undefined, t)).body.user.id, game = 900_000;
    for (const [innings, over] of [[1, 20], [2, 3]]) await server.db.query(`INSERT INTO predictions (id, user_id, match_id, game, innings, over_no, bucket) VALUES ($1,$2,'demo',$3,$4,$5,'6-10')`, [`${id}.${innings}`, id, game, innings, over]);
    await closeUnbowled(server.db, { matchId: 'demo', game, innings: 1 }, false);
    const { recent, predictions } = (await call('/api/auth/me/record', undefined, t)).body;
    expect(predictions).toBe(1);
    expect(recent.map((p: any) => [p.innings, p.void]).sort()).toEqual([[1, true], [2, false]]);
    await closeUnbowled(server.db, { matchId: 'demo', game, innings: 2 }, true);
    expect((await call('/api/auth/me/record', undefined, t)).body.predictions).toBe(0);
    expect((await call('/api/matches/demo/leaderboard')).body.leaderboard.some((r: any) => r.userId === id)).toBe(false);
  });
  it('never accepts a guess after the first ball of that over', async () => {
    const fans = await Promise.all(Array.from({ length: 25 }, fan));
    await calm();
    const at = now(), target = at.over + 1;
    await until(() => (server.matches.get('demo')!.balls.at(-1)!.ball >= 5));
    const res: { status: number }[] = [];
    for (const t of fans) { res.push(await call('/api/matches/demo/predictions', { innings: at.innings, over: target, bucket: '0-5' }, t)); await wait(14); }
    await until(() => now().over >= target);
    const [row] = await server.db.query(`SELECT max(p.created_at) AS last, (SELECT min(created_at) FROM balls WHERE match_id='demo' AND game=$1 AND innings=$2 AND over_no=$3) AS lock FROM predictions p WHERE game=$1 AND innings=$2 AND over_no=$3`, [at.game, at.innings, target]);
    if (row.last) expect(new Date(row.last).getTime()).toBeLessThanOrEqual(new Date(row.lock).getTime() + 5);
    const firstNo = res.findIndex((r) => r.status === 409);
    if (firstNo >= 0) expect(res.slice(firstNo).every((r) => r.status === 409)).toBe(true);
  });
});

describe('chat', () => {
  it('needs a login, reaches everyone, and blocks abuse with 422', async () => {
    const t = await fan(), c = listen();
    await c.open;
    expect((await call('/api/matches/demo/chat', { text: 'hi' })).status).toBe(401);
    expect((await call('/api/matches/demo/chat', { text: 'What a shot!' }, t)).status).toBe(201);
    await until(() => c.all.some((m) => m.type === 'chat' && m.text === 'What a shot!'));
    expect((await call('/api/matches/demo/chat', { text: 'you fucking idiot' }, t)).status).toBe(422);
    expect((await call('/api/matches/demo/chat', { text: '  ' }, t)).status).toBe(400);
    await server.db.query("INSERT INTO chat (match_id, user_id, name, text, created_at) SELECT match_id, user_id, name, 'said yesterday', now() - interval '1 day' FROM chat WHERE text = 'What a shot!'");
    const shown = (await call('/api/matches/demo/chat')).body.messages.map((m: any) => m.text);
    expect(shown).toContain('What a shot!');
    expect(shown).not.toContain('you fucking idiot');
    expect(shown).not.toContain('said yesterday');
    c.sock.close();
  });
  it('hands out older messages a page at a time, in order, with none twice', async () => {
    const t = await fan(), id = (await call('/api/auth/me', undefined, t)).body.user.id;
    await server.db.query("INSERT INTO chat (match_id, user_id, name, text) SELECT 'exhibition', $1, 'Asha', 'line ' || n FROM generate_series(1, 7) n", [id]);
    const seen: string[] = [];
    let before = '', more = true;
    for (let i = 0; more && i < 9; i++) {
      const r = (await call(`/api/matches/exhibition/chat?limit=3${before}`)).body;
      seen.unshift(...r.messages.map((m: any) => m.text));
      ({ more } = r);
      before = `&before=${r.messages[0].id}`;
    }
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `line ${n}`));
    for (const bad of ['before=0', 'before=x', 'limit=0', 'limit=5000']) expect((await call(`/api/matches/demo/chat?${bad}`)).status, bad).toBe(400);
  });
  it('allows 5 messages in 10 seconds, then says 429', async () => {
    const t = await fan();
    const r = await Promise.all(Array.from({ length: 8 }, (_, i) => call('/api/matches/demo/chat', { text: `shot number ${i}` }, t)));
    expect(r.map((x) => x.status).sort()).toEqual([201, 201, 201, 201, 201, 429, 429, 429]);
    expect(Number(r.find((x) => x.status === 429)!.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('wicket alerts', () => {
  it('says hello at once, always sends the next wicket, then stays quiet for a while, separately for each phone', async () => {
    const sent: string[] = [], out = { ...server.matches.get('demo')!.balls[0]!, matchId: 'alerts', wicket: { player: 'A Batter', kind: 'bowled', fielder: null } } as unknown as Ball;
    const push = await makePush(server.db, 'https://x.test', () => {}, (async (s: any, body: string) => { sent.push(`${s.endpoint} ${JSON.parse(body).title}`); }) as any);
    await push.save('alerts', { endpoint: 'one' });
    await push.wicket(out, 12);
    await push.wicket(out, 3);
    await push.save('alerts', { endpoint: 'two' });
    await push.wicket(out, 0);
    expect(sent).toEqual(['one Wicket alerts are on', 'one Wicket! A Batter bowled, 12', 'two Wicket alerts are on', 'two Wicket! A Batter bowled, 0']);
    await push.remove('one');
    await push.remove('two');
  });
});

describe('ask, summaries and the endless match', () => {
  it('answers from stored data and refuses the rest', async () => {
    const a = await call('/api/matches/demo/ask', { question: 'Who is the top scorer?' });
    expect(a.status).toBe(200);
    expect(a.body.answer).toEqual(expect.any(String));
    expect((await call('/api/matches/demo/ask', { question: 'Who won the 2011 World Cup?' })).body.answered).toBe(false);
    expect((await call('/api/matches/demo/ask', {})).status).toBe(400);
  });
  it('answers a rewound question as of that ball, with nothing from later', async () => {
    const m = server.matches.get('demo')!, now = () => m.balls.filter((b) => b.game === m.row.game);
    await until(() => now().length > 12);
    const mine = now();
    const then = mine[Math.floor(mine.length / 2)]!;
    const r = (await call('/api/matches/demo/ask', { question: 'score', at: then.seq })).body;
    expect(r.answer).toContain(`${then.score.runs}/${then.score.wickets}`);
    expect(Math.max(...r.proof.flatMap((p: any) => p.seqs))).toBeLessThanOrEqual(then.seq);
    expect((await call('/api/matches/demo/ask', { question: 'score', at: -1 })).status).toBe(400);
  });
  it('writes a summary with 3 highlights and rolls into the next match without a break in seq', async () => {
    const c = listen(server.matches.get('demo')!.lastSeq), g = server.matches.get('demo')!.row.game;
    await until(() => c.balls().some((b) => b.game > g) && c.all.some((m) => m.type === 'summary'), 45_000);
    const seqs = c.balls().map((b) => b.seq);
    expect(seqs).toEqual(seqs.map((_, i) => seqs[0]! + i));
    expect(c.all.find((m) => m.type === 'summary').summary.highlights).toHaveLength(3);
    c.sock.close();
  }, 60_000);
});

describe('a bad day on the network', () => {
  it('leaves 40 fans who keep dropping with the same scorecard as the server, into the next match', async () => {
    const live = server.matches.get('demo')!, start = live.lastSeq;
    const end = start + 160;
    const all = await Promise.all(Array.from({ length: 40 }, async () => {
      const got: Ball[] = [];
      let since = start, drops = 0;
      while (since < end) {
        const c = listen(since), stay = Math.random() * 1500;
        await c.open;
        await wait(stay);
        c.sock.terminate();
        await wait(Math.random() * 900);
        got.push(...c.balls());
        since = got.at(-1)?.seq ?? since;
        drops++;
      }
      return { got: got.filter((b) => b.seq <= end), drops };
    }));
    const saved = (await call(`/api/matches/demo/balls?since=${start}`)).body.balls.filter((b: Ball) => b.seq <= end);
    expect(saved).toHaveLength(160);
    const plain = (b: Ball) => [b.seq, b.game, b.innings, b.over, b.runs, b.striker, b.bowler, b.score.runs, b.score.wickets];
    for (const f of all) expect(f.got.map(plain)).toEqual(saved.map(plain));
    expect(all.reduce((n, f) => n + f.drops, 0)).toBeGreaterThan(200);
  }, 60_000);
  it('sends balls from long ago too, when they have left the memory', async () => {
    const live = server.matches.get('demo')!, first = (await call('/api/matches/demo/balls?since=0')).body.balls[0].seq, had = live.recent;
    live.recent = had.slice(-10);
    try {
      const c = listen(first - 1);
      await until(() => c.all.some((m) => m.type === 'synced'));
      const seqs = c.balls().map((b) => b.seq);
      expect(seqs.length).toBeGreaterThan(100);
      expect(seqs).toEqual(seqs.map((_, i) => first + i));
      c.sock.close();
    } finally { live.recent = [...had.filter((b) => b.seq < live.recent[0]!.seq), ...live.recent]; }
  });
  it('ignores rubbish on the live line and keeps the match going for everyone', async () => {
    const good = listen(), bad = listen();
    await Promise.all([good.open, bad.open]);
    for (const x of ['', '{', 'null', '[]', '{"type":"ball","seq":1}', '{"type":"cheer","count":9e99}', 'x'.repeat(200_000)]) bad.sock.send(x);
    bad.sock.on('error', () => {});
    const before = good.balls().length;
    await until(() => good.balls().length > before + 5);
    expect(good.balls().every((b, i, l) => !i || b.seq === l[i - 1]!.seq + 1)).toBe(true);
    good.sock.close(); bad.sock.terminate();
  });
});

describe('people who try to break in', () => {
  it('refuses forged, altered and unsigned logins', async () => {
    const token = await fan(), [head, body, sign] = token.split('.') as [string, string, string], b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url');
    const admin = { ...JSON.parse(Buffer.from(body, 'base64url').toString()), role: 'admin' };
    const signed = await new SignJWT(admin).setProtectedHeader({ alg: 'HS256' }).sign(new TextEncoder().encode('a guess'));
    for (const t of [`${head}.${b64(admin)}.${sign}`, `${b64({ alg: 'none' })}.${b64(admin)}.`, signed, `${token}x`, 'null', '']) {
      expect((await call('/api/auth/me', undefined, t)).status, t).toBe(401);
      expect((await call('/api/matches/demo/simulate', { action: 'ball' }, t)).status, t).toBe(401);
    }
  });
  it('tells the browser to run only our own code, and lets a page on another site call the API without cookies', async () => {
    const r = await fetch(`${base}/api/auth/me`, { headers: { origin: 'https://evil.example' } });
    expect(r.headers.get('content-security-policy')).toMatch(/default-src 'self'.*object-src 'none'.*frame-ancestors 'self'/);
    expect(r.headers.get('content-security-policy')).not.toMatch(/script-src[^;]*unsafe/);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('access-control-allow-credentials')).toBeNull();
    const ask = await fetch(`${base}/api/matches/demo/predictions`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' } });
    expect(ask.status).toBe(204);
    expect(ask.headers.get('access-control-allow-headers')).toMatch(/authorization/i);
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
  });
  it('hangs up on a line that never stops talking, and slows down a fan who hammers predictions', async () => {
    const loud = listen();
    await loud.open;
    const closed = new Promise<number>((ok) => loud.sock.on('close', ok));
    for (let i = 0; i < 1100; i++) loud.sock.send('{"type":"ping"}');
    expect(await closed).toBe(1008);
    const t = await fan(), codes = (await Promise.all(Array.from({ length: 201 }, () => call('/api/matches/demo/predictions', { innings: 1, over: 1, bucket: '0-5' }, t)))).map((x) => x.status);
    expect(codes.filter((c) => c === 429)).toHaveLength(1);
  });
  it('never breaks on strange input: always a clear refusal, never a server error', async () => {
    const t = await fan(), sql = "1'; DROP TABLE balls; --", odd = [null, 0, -1, 1.5, 1e99, '', ' ', sql, {}, [], true, 'x'.repeat(5000), '\u0000'];
    for (const x of odd) {
      const tries = await Promise.all([
        call('/api/matches/demo/predictions', { innings: x, over: x, bucket: x }, t), call('/api/matches/demo/predictions', { innings: 1, over: x, bucket: '0-5' }, t),
        call('/api/matches/demo/chat', { text: x === sql ? null : x }, t), call('/api/matches/demo/ask', { question: x === sql ? 5 : x }),
        call('/api/auth/login', { email: x, password: x }), call('/api/auth/signup', { email: x, password: x, name: x }), call('/api/auth/me', { name: x === true || typeof x === 'string' ? '' : x }, t, 'PATCH'),
        call(`/api/matches/${encodeURIComponent(String(x) || 'none')}`), call(`/api/matches/demo/balls?since=${encodeURIComponent(String(x) || '-')}`.replace('=0', '=-0')),
      ]);
      for (const r of tries) { expect(r.status, JSON.stringify([x, r.body])).toBeGreaterThanOrEqual(400); expect(r.status, JSON.stringify([x, r.body])).toBeLessThan(500); expect(r.body).toMatchObject({ error: expect.any(String), message: expect.any(String) }); }
    }
    for (const body of ['{', 'hello', '[1,2']) expect((await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body })).status).toBe(400);
    expect((await call('/api/matches/demo/balls?since=0')).body.balls.length).toBeGreaterThan(0);
  });
  it('gives points to nobody but the fan who guessed, and counts them the same way a person would', async () => {
    const live = server.matches.get('demo')!, fans = await Promise.all(Array.from({ length: 12 }, fan)), picks = ['0-5', '6-10', '11+'] as const;
    const ids = await Promise.all(fans.map(async (t) => (await call('/api/auth/me', undefined, t)).body.user.id as string));
    const until160 = live.lastSeq + 160;
    while (live.lastSeq < until160) {
      const { innings, over_no } = live.row;
      if (over_no < 20) await Promise.all(fans.map((t) => (Math.random() < 0.6 ? call('/api/matches/demo/predictions', { innings, over: over_no + 1, bucket: picks[Math.floor(Math.random() * 3)] }, t) : null)));
      await wait(250);
    }
    await wait(1200);
    const balls = (await call('/api/matches/demo/balls?since=0')).body.balls as Ball[];
    let checked = 0;
    for (const [i, t] of fans.entries()) {
      const { predictions } = (await call('/api/matches/demo/predictions', undefined, t)).body;
      for (const p of predictions) {
        const over = balls.filter((b) => b.game === p.game && b.innings === p.innings && b.over === p.over);
        if (p.points == null || !over.length) continue;
        expect(p.points).toBe(predictionPoints(p.bucket, over.reduce((n, b) => n + b.runs, 0)));
        checked++;
      }
      const total = predictions.filter((p: any) => p.game === live.row.game).reduce((n: number, p: any) => n + (p.points ?? 0), 0);
      const board = (await call('/api/matches/demo/leaderboard?scope=game')).body.leaderboard;
      if (predictions.some((p: any) => p.points != null && p.game === live.row.game)) expect(board.find((r: any) => r.userId === ids[i])?.points ?? 0).toBe(total);
    }
    expect(checked).toBeGreaterThan(40);
  }, 60_000);
});

describe('finished matches', () => {
  it('opens a finished match exactly as it was played, and leaves the live one alone', async () => {
    const live = server.matches.get('demo')!;
    await until(() => live.row.game > 1, 45_000);
    const { games } = (await call('/api/matches/demo/earlier')).body, g = games[0];
    expect(games.map((x: any) => x.game)).toEqual([...games.map((x: any) => x.game)].sort((a: number, b: number) => b - a));
    expect(games.some((x: any) => x.game === live.row.game)).toBe(false);
    const { match, meta, balls, summaries } = (await call(`/api/matches/${g.id}`)).body;
    expect(match).toMatchObject({ id: g.id, status: 'finished' });
    expect(balls.every((b: Ball) => b.game === g.game)).toBe(true);
    expect(balls.map((b: Ball) => b.seq)).toEqual(balls.map((_: Ball, i: number) => balls[0].seq + i));
    const again = replay(meta, balls);
    expect(again.result).toEqual(g.result);
    expect(g.scores.map((s: any) => [s.team, s.runs, s.wickets])).toEqual(again.innings.map((i) => [i.batting, i.runs, i.wickets]));
    expect(summaries).toHaveLength(2);
    expect((await call(`/api/matches/${g.id}/balls?since=${balls.at(-4).seq}`)).body.balls).toHaveLength(3);
    const said = (await call(`/api/matches/${g.id}/ask`, { question: 'score' })).body;
    expect(said.answer).toContain(`${again.current.runs}/${again.current.wickets}`.replace('/10', ''));
    expect(said.proof.flatMap((p: any) => p.seqs).every((s: number) => s >= balls[0].seq && s <= balls.at(-1).seq)).toBe(true);
    expect(Math.abs(g.at - new Date(balls.at(-1).ts).getTime())).toBeLessThan(2000);
    let now: any;
    await until(async () => { now = (await call('/api/matches')).body.matches[0]; return now.score.legalBalls > 0; });
    for (let i = 0; i < 60; i++) {
      now = (await call('/api/matches')).body.matches[0];
      if (now.score) expect(now.scores.at(-1)).toMatchObject({ team: now.battingTeam, runs: now.score.runs, wickets: now.score.wickets });
    }
    expect((await call('/api/matches')).body.matches.map((m: any) => m.id)).not.toContain(g.id);
  }, 60_000);
  it('lets nobody predict, chat or bowl in a finished match, and says no to games that are not over', async () => {
    const token = await fan(), boss = (await call('/api/auth/login', { email: 'boss@test.in', password: 'bosspass' })).body.token, live = server.matches.get('demo')!;
    const { id } = (await call('/api/matches/demo/earlier')).body.games[0];
    expect((await call(`/api/matches/${id}/predictions`, { game: 1, innings: 2, over: 20, bucket: '0-5' }, token)).status).toBe(404);
    expect((await call(`/api/matches/${id}/chat`, { text: 'hello' }, token)).status).toBe(404);
    expect((await call(`/api/matches/${id}/simulate`, { action: 'ball' }, boss)).status).toBe(404);
    for (const x of [`demo-${live.row.game}`, 'demo-999999', 'demo-0', 'nothing-1', 'demo-']) expect((await call(`/api/matches/${x}`)).status).toBe(404);
  });
});

describe('hosting', () => {
  it('encrypts the link to Supabase, checks identity when given a certificate, and leaves other hosts alone', () => {
    expect(dbSsl('postgres://u:p@aws-0-ap-south-1.pooler.supabase.com:5432/postgres')).toEqual({ rejectUnauthorized: false });
    expect(dbSsl('postgres://u:p@aws-0-ap-south-1.pooler.supabase.com:5432/postgres', 'one\\ntwo')).toEqual({ ca: 'one\ntwo' });
    expect(dbSsl('postgres://u:p@postgres.railway.internal:5432/railway')).toBeUndefined();
    expect(dbSsl('postgres://u:p@supabase.com.evil.example:5432/x')).toBeUndefined();
  });
});
