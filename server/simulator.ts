/**
 * Runs the matches. Exactly one server does this at a time: whoever holds the lease in the
 * database. If that server dies, another picks the match up from the last stored ball.
 */
import { applyDelivery, newGame, scoreOf } from '../shared/engine.ts';
import { forecastSteady, nextDelivery, type Forced } from '../shared/sim.ts';
import { FIXTURES, TEAMS } from '../shared/teams.ts';
import { templateLine } from '../shared/commentary.ts';
import type { Ball, GameMeta } from '../shared/types.ts';
import type { Bus } from './bus.ts';
import type { Db } from './db.ts';
import type { Match } from './store.ts';
import { leaderboard, closeUnbowled, scoreOver } from './predictions.ts';

const LEASE_MS = 6000;

export function makeSimulator(db: Db, bus: Bus, matches: Map<string, Match>, serverId: string, opts: { ballMs: number; retainGames: number }, log: (m: string) => void) {
  let leader = false, stopped = false;
  const running = new Map<string, { timer: NodeJS.Timeout | null; busy: Promise<unknown>; forced: Forced[]; nextAt: number }>();

  function nextMeta(m: Match): GameMeta {
    const game = m.row.game + 1;
    const [x, y] = FIXTURES[(game - 1) % FIXTURES.length]!;
    const winner = Math.random() < 0.5 ? x : y;
    const elected = Math.random() < 0.45 ? 'bat' : 'bowl';
    const first = elected === 'bat' ? winner : winner === x ? y : x;
    return { game, teams: [first, first === x ? y : x], toss: { winner, elected }, venue: TEAMS[x].ground, overs: 20 };
  }

  async function bowl(m: Match, forced?: Forced): Promise<Ball | null> {
    if (!m.state || m.state.result) {
      if (m.state && !m.row.loops) return null;
      const meta = nextMeta(m);
      const title = `${TEAMS[meta.teams[0]].name} v ${TEAMS[meta.teams[1]].name}`;
      await db.tx(async (q) => {
        await q.query('INSERT INTO games (match_id, game, meta) VALUES ($1,$2,$3)', [m.id, meta.game, JSON.stringify(meta)]);
        await q.query("UPDATE matches SET game = $2, innings = 1, over_no = 0, status = 'live', title = $3 WHERE id = $1", [m.id, meta.game, title]);
        await q.query('DELETE FROM balls WHERE match_id = $1 AND game <= $2', [m.id, meta.game - opts.retainGames]);
      });
      m.startGame(meta);
      m.row.title = title;
      m.row.innings = 1;
      m.row.over_no = 0;
      bus.publish({ matchId: m.id, msg: { type: 'game', server: serverId, meta } });
    }
    const g = m.state!;
    const inn = g.current;
    const facing = inn.striker, other = inn.nonStriker, freeHit = inn.freeHit, before = inn.legal;
    const d = nextDelivery(g, Math.random, forced);
    const seq = m.lastSeq + 1;
    const ends = applyDelivery(g, d, seq);
    const over = inn.overs.at(-1)!;
    const legal = inn.legal > before;
    const winChance = await forecastSteady(g, () => new Promise((go) => setImmediate(go)));
    const core = {
      type: 'ball' as const, matchId: m.id, seq, game: g.meta.game, innings: inn.no, over: over.over, ball: legal ? over.legal : over.legal + 1,
      legal, freeHit, ...d, runs: d.runsBat + d.extras, striker: facing, nonStriker: other, battingTeam: inn.batting, bowlingTeam: inn.bowling,
      score: scoreOf(inn, g.meta.overs), winChance, ends, ts: Date.now(),
    };
    const ball: Ball = { ...core, commentary: { text: templateLine(core), source: 'template' } };

    let scored: unknown[] = [];
    try {
      await db.tx(async (q) => {
        // Lock the match row first, in the same order predictions do.
        const moved = await q.query('UPDATE matches SET last_seq = $2, innings = $3, over_no = $4, status = $5 WHERE id = $1 AND last_seq = $2 - 1 RETURNING id',
          [m.id, seq, ball.innings, ball.over, ends.game && !m.row.loops ? 'finished' : 'live']);
        // If another server slipped a ball in, ours is out of date. Throwing reloads the truth below.
        if (!moved.length) throw new Error('the match moved on without us');
        await q.query('INSERT INTO balls (match_id, seq, game, innings, over_no, data) VALUES ($1,$2,$3,$4,$5,$6)',
          [m.id, seq, ball.game, ball.innings, ball.over, JSON.stringify(ball)]);
        if (ends.over) scored = await scoreOver(q, ball, over.runs);
        if (ends.innings) await closeUnbowled(q, ball, ends.game);
        if (g.result) await q.query('UPDATE games SET result = $3 WHERE match_id = $1 AND game = $2', [m.id, ball.game, JSON.stringify(g.result)]);
      });
    } catch (e) {
      // Memory is now ahead of the database. The database is the truth, so go back to it.
      await m.load();
      throw e;
    }
    m.add(ball, true);
    if (ends.game && !m.row.loops) m.row.status = 'finished';
    // Stored first, sent second. No fan can see a ball that a restart would forget.
    bus.publish({ matchId: m.id, msg: { ...ball, server: serverId } });
    if (ends.over) {
      const leaders = scored.length ? await leaderboard(db, m.id, { limit: 10 }).catch(() => null) : null;
      bus.publish({ matchId: m.id, msg: { type: 'over_result', game: ball.game, innings: ball.innings, over: ball.over, runs: over.runs, scored: scored.length, leaders } });
    }
    return ball;
  }

  /** Never two balls at once for one match, whether they come from the clock or an admin. */
  function enqueue(m: Match, forced?: Forced) {
    const r = running.get(m.id)!;
    const job = r.busy.then(() => (stopped || !leader ? null : bowl(m, forced ?? r.forced.shift())));
    r.busy = job.catch((e) => log(`ball failed on ${m.id}: ${e.message}`));
    return job;
  }

  function run(m: Match) {
    if (running.get(m.id)) return;
    const r = { timer: null as NodeJS.Timeout | null, busy: Promise.resolve() as Promise<unknown>, forced: [] as Forced[], nextAt: Date.now() };
    running.set(m.id, r);
    const tick = async () => {
      if (stopped || !leader || running.get(m.id) !== r) return;
      r.nextAt = Math.max(r.nextAt + opts.ballMs, Date.now() + opts.ballMs / 4);
      await enqueue(m).catch(() => {});
      if (m.row.status === 'finished') return void running.delete(m.id);
      r.timer = setTimeout(tick, Math.max(0, r.nextAt - Date.now()));
    };
    void tick();
  }

  async function lease() {
    if (stopped) return;
    try {
      const got = await db.query(
        `INSERT INTO leases (name, owner, expires_at) VALUES ('simulator', $1, now() + $2 * interval '1 millisecond')
         ON CONFLICT (name) DO UPDATE SET owner = $1, expires_at = EXCLUDED.expires_at
         WHERE leases.owner = $1 OR leases.expires_at < now() RETURNING owner`, [serverId, LEASE_MS]);
      const won = got.length > 0;
      if (won && !leader) {
        for (const m of matches.values()) await m.load();
        leader = true;
        log('this server now runs the simulator');
        for (const m of matches.values()) if (m.row.status === 'live') run(m);
      } else if (!won && leader) {
        leader = false;
        for (const r of running.values()) if (r.timer) clearTimeout(r.timer);
        running.clear();
        log('another server took over the simulator');
      }
    } catch (e) { log(`lease check failed: ${(e as Error).message}`); }
  }
  const leaseTimer = setInterval(lease, LEASE_MS / 3);

  // Admin commands can land on any server. The one that is running the match acts on them.
  bus.subscribe(({ matchId, msg }) => {
    if (msg.type !== 'control' || !leader) return;
    const m = matches.get(matchId);
    if (!m) return;
    if (!running.has(m.id)) {
      if (m.row.status === 'finished') m.row.loops = true;
      run(m);
      return;
    }
    if (msg.now) void enqueue(m, msg.event).catch(() => {});
    else if (msg.event) running.get(m.id)!.forced.push(msg.event);
  });

  return {
    start: lease,
    isLeader: () => leader,
    async stop() {
      stopped = true;
      clearInterval(leaseTimer);
      for (const r of running.values()) { if (r.timer) clearTimeout(r.timer); await r.busy; }
      if (leader) await db.query("DELETE FROM leases WHERE name = 'simulator' AND owner = $1", [serverId]).catch(() => {});
    },
  };
}
export type Simulator = ReturnType<typeof makeSimulator>;
