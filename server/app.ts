import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Fastify from 'fastify';
import compress from '@fastify/compress';
import fastifyStatic from '@fastify/static';
import { z } from 'zod';
import { oversText, replay } from '../shared/engine.ts';
import { BUCKETS, LANGS, type Ball, type Lang } from '../shared/types.ts';
import type { Config } from './config.ts';
import { openDb, setting } from './db.ts';
import { openBus } from './bus.ts';
import { guestEmail, isGuest, makeAuth, type User } from './auth.ts';
import { HttpError } from './errors.ts';
import { makeLimiter } from './limiter.ts';
import { makeLlm, type Provider } from './llm.ts';
import { listVerdict, makeModerator } from './moderation.ts';
import { Match, ballsAfter, type MatchRow, makePast, PastMatch } from './store.ts';
import { makeHub } from './hub.ts';
import { makeSimulator } from './simulator.ts';
import { makeCommentator } from './commentator.ts';
import { makePush } from './push.ts';
import { summarise, tellStory, type Summary } from './summary.ts';
import { leaderboard, myPredictions, myRecord, poll, predict } from './predictions.ts';
import { ask } from './ask.ts';

// A name is shown to every fan, so it meets the same rules as a chat message.
const Name = z.string().trim().min(1, 'Enter your name.').max(40, 'Keep the name under 40 characters.')
  .refine((n) => !listVerdict(n).blocked, 'Pick a different name. This one would not be allowed in the chat.');
const Signup = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')).pipe(z.string().max(200)).refine((email) => !isGuest({ email }), 'Enter your own email address.'),
  password: z.string().min(6, 'Use at least 6 characters for the password.').max(200),
  name: Name,
});
const Login = z.object({ email: z.string().trim().toLowerCase(), password: z.string().max(200) });
const Prediction = z.object({
  innings: z.coerce.number().int().min(1).max(2), over: z.coerce.number().int().min(1).max(20),
  bucket: z.enum(BUCKETS as [string, ...string[]]), game: z.coerce.number().int().min(1).optional(),
});
const Text = z.object({ text: z.string().trim().min(1, 'Write something first.').max(300, 'Keep it under 300 characters.') });
const Question = z.object({ question: z.string().trim().min(2, 'Type a question first.').max(300, 'Keep the question under 300 characters.'), lang: z.enum(LANGS as [Lang, ...Lang[]]).optional(), at: z.number().int().min(0).optional() });
const Simulate = z.object({ action: z.enum(['ball', 'queue', 'start']).default('ball'), event: z.enum(['wicket', 'six', 'four', 'dot', 'wide']).optional() });
/** A new match starts every few minutes, so yesterday's talk is kept but no longer shown. */
const CHAT_SHOWN_MS = 12 * 3_600_000;
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;
const Sub = z.object({
  endpoint: z.url().refine((u) => { const x = new URL(u); return x.protocol === 'https:' && PUSH_HOSTS.test(x.hostname); }, 'Unknown push service.'),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body ?? {});
  if (!r.success) {
    const i = r.error.issues[0]!;
    throw new HttpError(400, 'invalid', i.message.startsWith('Invalid') || i.code === 'invalid_type' ? `Check "${i.path.join('.') || 'body'}": ${i.message}` : i.message, { field: i.path.join('.') });
  }
  return r.data;
}

export async function buildApp(config: Config, opts: { providers?: Provider[]; fetcher?: typeof fetch } = {}) {
  const app = Fastify({ logger: config.logLevel === 'silent' ? false : { level: config.logLevel }, trustProxy: true, bodyLimit: 32_768 });
  const log = (m: string) => app.log.info(m);
  const serverId = randomUUID().slice(0, 8);
  const db = await openDb(config.databaseUrl, config.dataDir);
  // Servers that share a database share a channel. Two deployments on one Redis stay apart.
  const cluster = await setting(db, 'cluster', () => randomUUID());
  const bus = await openBus(config.redisUrl, cluster, (e) => app.log.warn(`redis: ${e.message}`));
  const auth = await makeAuth(db, config.jwtSecret);
  if (config.adminEmail && config.adminPassword) await auth.ensureAdmin(config.adminEmail, config.adminPassword);
  const limit = makeLimiter(bus.redis, cluster);
  const llm = makeLlm(opts.providers ?? [], config.llmDailyLimit, (m) => app.log.warn(m), opts.fetcher);
  const moderate = makeModerator(llm);
  const push = await makePush(db, config.vapidSubject, log);

  await db.query(`INSERT INTO matches (id, title, status, loops) VALUES ('demo', 'Demo match', 'live', true), ('exhibition', 'Exhibition match', 'upcoming', false) ON CONFLICT (id) DO NOTHING`);
  const matches = new Map<string, Match>();
  for (const row of await db.query<MatchRow>("SELECT * FROM matches ORDER BY id = 'demo' DESC, id")) {
    const m = new Match(db, row);
    await m.load();
    matches.set(row.id, m);
  }

  const hub = makeHub(app.server, db, bus, matches, serverId, config.ballMs, log);
  const sim = makeSimulator(db, bus, matches, serverId, config, log);
  const commentator = makeCommentator(llm, {
    batchMs: config.commentaryBatchMs, langs: hub.langs, viewers: hub.viewers, log,
    async save(b, c) {
      await db.query('UPDATE balls SET commentary = $3 WHERE match_id = $1 AND seq = $2', [b.matchId, b.seq, JSON.stringify(c)]);
      bus.publish({ matchId: b.matchId, msg: { type: 'commentary', seq: b.seq, commentary: c } });
    },
  });

  // Extras that hang off the live feed. They run on one server and never hold up a ball.
  hub.onEvent(({ matchId, msg }) => {
    if (msg.type !== 'ball' || !sim.isLeader()) return;
    const b = msg as unknown as Ball;
    const m = matches.get(matchId)!;
    const inn = m.state?.innings[b.innings - 1];
    if (!inn) return;
    const bat = inn.batters.find((x) => x.name === (b.wicket?.player ?? b.striker));
    commentator.push(b, bat && { runs: bat.runs, balls: bat.balls });
    if (b.wicket) push.wicket(b, bat?.runs ?? 0).catch((e) => log(`push: ${e.message}`));
    if (b.ends.innings) {
      const copy = structuredClone(inn), balls = [...m.balls];
      summarise(llm, copy, b.game, balls).then(async (data) => {
        await db.query('INSERT INTO summaries (match_id, game, innings, data) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [matchId, b.game, b.innings, JSON.stringify(data)]);
        bus.publish({ matchId, msg: { type: 'summary', summary: data } });
      }).catch((e) => log(`summary: ${e.message}`));
    }
  });

  await app.register(compress, { threshold: 1024 });
  // The browser runs only our own files and the few lines written into the page, each known by its fingerprint.
  const web = resolve('dist/web'), page = existsSync(`${web}/index.html`) ? readFileSync(`${web}/index.html`, 'utf8') : '';
  const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => `'sha256-${createHash('sha256').update(code!).digest('base64')}'`);
  const policy = ["default-src 'self'", `script-src 'self' ${inline.join(' ')}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
    "connect-src 'self' ws: wss:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'"].join('; ');
  // Postgres cannot store the empty character, so it is refused at the door instead of breaking something inside.
  app.addHook('preValidation', async (req) => {
    if (/%00/.test(req.url) || (req.body && JSON.stringify(req.body).includes('\\u0000'))) throw new HttpError(400, 'invalid', 'That text has a character we cannot read.');
  });
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('referrer-policy', 'strict-origin-when-cross-origin').header('x-frame-options', 'SAMEORIGIN')
      .header('permissions-policy', 'camera=(), geolocation=(), payment=(), microphone=(self)').header('content-security-policy', policy);
    if (req.protocol === 'https') reply.header('strict-transport-security', 'max-age=31536000');
    if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
  });
  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof HttpError) {
      if (err.extra.retryAfterMs) reply.header('retry-after', Math.ceil(Number(err.extra.retryAfterMs) / 1000));
      return reply.code(err.status).send({ error: err.code, message: err.message, ...err.extra });
    }
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: 'bad_request', message: 'The request could not be read. Send JSON.' });
    app.log.error(err);
    return reply.code(500).send({ error: 'server_error', message: 'Something broke on our side. Try again.' });
  });

  const matchOf = (req: { params: unknown }) => {
    const m = matches.get((req.params as { id: string }).id);
    if (!m) throw new HttpError(404, 'no_match', 'There is no match with that id.');
    return m;
  };
  const past = makePast(db, matches);
  /** For reading only: a match, or one of its finished games. */
  const anyMatch = async (req: { params: unknown }) => matches.get((req.params as { id: string }).id) ?? (await past.open((req.params as { id: string }).id)) ?? matchOf(req);
  const slow = async (key: string, max: number, ms: number, what: string) => {
    const wait = await limit(key, max, ms);
    if (wait) throw new HttpError(429, 'too_fast', `${what} Try again in ${Math.ceil(wait / 1000)} seconds.`, { retryAfterMs: wait });
  };
  const listing = (m: Match) => {
    const g = m.state, last = m.balls.at(-1);
    return {
      id: m.id, title: m.row.title, status: m.row.status, lastSeq: m.lastSeq, game: m.row.game, viewers: hub.viewers(m.id),
      teams: g?.meta.teams ?? null, venue: g?.meta.venue ?? null, innings: last?.innings ?? 1, over: last?.over ?? 0,
      battingTeam: last?.battingTeam ?? null, score: last?.score ?? null, winChance: last?.winChance ?? null, result: last?.ends.game ? g?.result ?? null : null,
      // A ball being bowled is counted before it is stored. Until then, the last stored ball speaks for its innings.
      scores: last ? g?.innings.slice(0, last.innings).map((i) => (i.no === last.innings ? { team: last.battingTeam, runs: last.score.runs, wickets: last.score.wickets, overs: last.score.overs }
        : { team: i.batting, runs: i.runs, wickets: i.wickets, overs: oversText(i.legal) })) ?? [] : [],
    };
  };

  app.get('/api/health', async () => ({ status: 'ok' }));
  app.get('/api/status', async () => ({
    status: 'ok', server: serverId, leader: sim.isLeader(), database: db.kind, redis: !!bus.redis,
    ai: { enabled: llm.enabled, providers: llm.providers, models: llm.report(), commentary: commentator.stats }, ballMs: config.ballMs,
  }));

  app.post('/api/auth/signup', async (req, reply) => {
    const b = parse(Signup, req.body);
    await slow(`signup:${req.ip}`, 200, 3_600_000, 'Too many new accounts from this network.');
    return reply.code(201).send(await auth.signup(b.email, b.password, b.name));
  });
  // One tap, no form: a new, ordinary fan each time, so two visitors never share points or a name.
  app.post('/api/auth/guest', async (req, reply) => {
    await slow(`signup:${req.ip}`, 200, 3_600_000, 'Too many new accounts from this network.');
    const id = randomUUID();
    return reply.code(201).send(await auth.signup(guestEmail(id), randomUUID(), `Guest ${id.replace(/\D/g, '').slice(0, 4).padEnd(4, '7')}`));
  });
  app.post('/api/auth/login', async (req) => {
    const b = parse(Login, req.body);
    await slow(`login:${b.email}`, 20, 600_000, 'Too many login attempts.');
    await slow(`login-from:${req.ip}`, 200, 600_000, 'Too many login attempts from this network.');
    return auth.login(b.email, b.password);
  });
  app.post('/api/auth/keep', async (req) => {
    const user = await auth.require(req), b = parse(Signup, req.body);
    await slow(`rename:${user.id}`, 10, 3_600_000, 'You have changed your details many times.');
    return { user: await auth.keep(user, b.email, b.password, b.name) };
  });
  app.get('/api/auth/me', async (req) => ({ user: await auth.require(req) }));
  app.patch('/api/auth/me', async (req) => {
    const user = await auth.require(req);
    const { name } = parse(z.object({ name: Name }), req.body);
    await slow(`rename:${user.id}`, 10, 3_600_000, 'You have changed your name many times.');
    return { user: await auth.rename(user, name) };
  });
  app.get('/api/auth/me/record', async (req) => myRecord(db, (await auth.require(req)).id));

  app.get('/api/matches', async () => ({ matches: [...matches.values()].map(listing) }));
  app.get('/api/matches/:id/earlier', async (req) => ({ games: await past.list(matchOf(req)) }));
  app.get('/api/matches/:id', async (req) => {
    const m = await anyMatch(req);
    const summaries = await db.query<{ data: Summary }>('SELECT data FROM summaries WHERE match_id = $1 AND game = $2 ORDER BY innings', [m instanceof PastMatch ? m.of : m.id, m.row.game]);
    return { match: listing(m), meta: m.state?.meta ?? null, balls: m.balls, summaries: summaries.map((s) => s.data) };
  });
  app.get('/api/matches/:id/balls', async (req) => {
    const m = await anyMatch(req);
    const q = req.query as Record<string, string | undefined>;
    if (q.since != null && !/^\d{1,9}$/.test(q.since)) throw new HttpError(400, 'invalid', '"since" must be a whole number, 0 or more.');
    const since = Number(q.since ?? 0);
    const limitN = q.limit && /^\d{1,5}$/.test(q.limit) ? Number(q.limit) : undefined;
    const list = m.fromMemory(since) ?? (await ballsAfter(db, m.id, m.from(since), limitN));
    return { balls: limitN ? list.slice(0, limitN) : list, lastSeq: m.lastSeq };
  });
  app.get('/api/matches/:id/catchup', async (req) => {
    const m = matchOf(req);
    const q = req.query as Record<string, string | undefined>;
    if (!/^\d{1,9}$/.test(q.since ?? '')) throw new HttpError(400, 'invalid', '"since" must be a whole number, 0 or more.');
    const lang = LANGS.find((l) => l === q.lang) ?? 'en';
    await slow(`catchup:${req.ip}`, 60, 60_000, 'Too many catch-ups.');
    const missed = m.fromMemory(Number(q.since)) ?? (await ballsAfter(db, m.id, m.from(Number(q.since))));
    return tellStory(llm, missed.slice(-300), lang);
  });

  app.post('/api/matches/:id/predictions', async (req, reply) => {
    const user = await auth.require(req);
    const m = matchOf(req);
    // Each try takes the same lock as a ball, so nobody may hold up the match by hammering this.
    await slow(`predict:${user.id}`, 60, 60_000, 'That is a lot of predictions.');
    const p = await predict(db, user, m.id, parse(Prediction, req.body) as any);
    reply.code(201).send({ ...p, prediction: p });
    poll(db, m.id, p).then((counts) => bus.publish({ matchId: m.id, msg: { type: 'poll', game: p.game, innings: p.innings, over: p.over, counts } })).catch(() => {});
    return reply;
  });
  app.get('/api/matches/:id/predictions', async (req) => ({ predictions: await myPredictions(db, (await auth.require(req)).id, matchOf(req).id) }));
  app.get('/api/matches/:id/poll', async (req) => {
    const m = matchOf(req);
    const q = parse(z.object({ game: z.coerce.number().int(), innings: z.coerce.number().int(), over: z.coerce.number().int() }), req.query);
    return { ...q, counts: await poll(db, m.id, q) };
  });
  app.get('/api/matches/:id/leaderboard', async (req) => {
    const m = await anyMatch(req);
    if (m instanceof PastMatch) return { scope: 'game', leaderboard: await leaderboard(db, m.of, { limit: 100, game: m.row.game }) };
    const scope = (req.query as any).scope === 'game' ? 'game' : 'all';
    return { scope, leaderboard: await leaderboard(db, m.id, { limit: 100, ...(scope === 'game' ? { game: m.row.game } : {}) }) };
  });

  app.get('/api/matches/:id/chat', async (req) => {
    const m = matchOf(req);
    // The newest messages first, and the ones before them a page at a time, as a fan scrolls up.
    const q = parse(z.object({ before: z.coerce.number().int().positive().max(2 ** 31 - 1).default(2 ** 31 - 1), limit: z.coerce.number().int().min(1).max(100).default(40) }), req.query);
    const rows = await db.query('SELECT id, user_id AS "userId", name, text, created_at AS ts FROM chat WHERE match_id = $1 AND created_at > $2 AND id < $3 ORDER BY id DESC LIMIT $4', [m.id, new Date(Date.now() - CHAT_SHOWN_MS), q.before, q.limit + 1]);
    return { messages: rows.slice(0, q.limit).reverse().map((r) => ({ ...r, ts: new Date(r.ts).getTime() })), more: rows.length > q.limit };
  });
  app.post('/api/matches/:id/chat', async (req, reply) => {
    const user = await auth.require(req);
    const m = matchOf(req);
    const { text } = parse(Text, req.body);
    await slow(`chat:${m.id}:${user.id}`, 5, 10_000, 'You can send 5 messages every 10 seconds.');
    const v = await moderate(text);
    if (v.unsure) throw new HttpError(422, 'not_checked', 'Our message checker is busy, so this one could not be checked. Try again in a moment, or say it in simpler words.');
    if (!v.ok) throw new HttpError(422, 'blocked', 'This message was not sent because it reads as abuse. Cheer, tease the team, keep it clean.');
    const row = (await db.query('INSERT INTO chat (match_id, user_id, name, text) VALUES ($1,$2,$3,$4) RETURNING id, created_at', [m.id, user.id, user.name, text]))[0];
    const message = { id: row.id, userId: user.id, name: user.name, text, ts: new Date(row.created_at).getTime() };
    bus.publish({ matchId: m.id, msg: { type: 'chat', ...message } });
    return reply.code(201).send({ message });
  });

  app.post('/api/matches/:id/ask', async (req) => {
    const m = await anyMatch(req);
    const { question, lang, at } = parse(Question, req.body);
    const user: User | null = await auth.fromRequest(req);
    await slow(`ask:${user?.id ?? req.ip}`, 20, 60_000, 'That is a lot of questions.');
    if (!m.state) return { answer: 'This match has not started yet, so there is nothing to answer from.', answered: false, source: 'computed', how: null, proof: [] };
    // A fan who has rewound asks about the match as it stood then, so later balls must not leak into the answer.
    const then = at == null || at >= m.lastSeq ? [] : m.balls.filter((b) => b.seq <= at);
    if (then.length) return ask(question, replay(m.state.meta, then), then, llm, lang);
    // Work on a snapshot, so a ball bowled mid-answer cannot mix two scores.
    return ask(question, structuredClone(m.state), [...m.balls], llm, lang);
  });

  app.post('/api/matches/:id/simulate', async (req, reply) => {
    await auth.requireAdmin(req);
    const m = matchOf(req);
    const b = parse(Simulate, req.body);
    bus.publish({ matchId: m.id, msg: { type: 'control', now: b.action === 'ball', event: b.event } });
    return reply.code(202).send({ ok: true, matchId: m.id, action: b.action, event: b.event ?? null, afterSeq: m.lastSeq });
  });

  app.get('/api/push/key', async () => ({ publicKey: push.publicKey }));
  app.post('/api/matches/:id/push', async (req, reply) => {
    const m = matchOf(req);
    await slow(`push:${req.ip}`, 30, 3_600_000, 'Too many alert changes.');
    await push.save(m.id, parse(Sub, req.body));
    return reply.code(201).send({ ok: true });
  });
  app.delete('/api/matches/:id/push', async (req) => {
    await push.remove(parse(z.object({ endpoint: z.string().max(1000) }), req.body).endpoint);
    return { ok: true };
  });
  app.all('/api/*', async () => { throw new HttpError(404, 'not_found', 'There is nothing at this address.'); });

  if (page) {
    await app.register(fastifyStatic, {
      root: web, cacheControl: false,
      setHeaders: (res, path) => { res.header('cache-control', path.includes('assets') ? 'public, max-age=31536000, immutable' : 'no-cache'); },
    });
    // Every page of the app is one file. An address it does not know still gets it, to say so nicely, with the honest status.
    // A missing file is just missing: sending the page in its place would break an old tab that asks for a part of the last version.
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?')[0]!;
      if (/^\/(assets|film)\/|\.\w{2,5}$/.test(path)) return reply.code(404).type('text/plain').send('Not found');
      return reply.code(/^\/(matches\/?)?$/.test(path) || /^\/m\/[\w-]+\/?$/.test(path) ? 200 : 404).sendFile('index.html');
    });
  }

  let closing = false;
  return {
    app, db, matches, sim, hub, auth, llm,
    async start() { await app.ready(); await sim.start(); },
    async stop() {
      if (closing) return;
      closing = true;
      await sim.stop();
      hub.close();
      await app.close();
      await bus.close();
      await db.close();
    },
  };
}
