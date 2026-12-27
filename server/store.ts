/**
 * In-memory picture of each match, fed only by the event bus and the database.
 * Every server keeps one, whether or not it is the server running the simulator.
 */
import { applyDelivery, newGame, replay, type GameState } from '../shared/engine.ts';
import type { Ball, Commentary, GameMeta } from '../shared/types.ts';
import { TEAMS } from '../shared/teams.ts';
import type { Db } from './db.ts';

const RECENT = 1200;
/** The furthest back a fan is replayed, about 14 games. Older ones are opened one at a time, under an address of their own. */
const REPLAY = 3500;

export interface MatchRow { id: string; title: string; status: 'live' | 'upcoming' | 'finished'; loops: boolean; last_seq: number; game: number; innings: number; over_no: number }

export async function ballsAfter(db: Db, matchId: string, since: number, limit?: number): Promise<Ball[]> {
  const rows = await db.query<{ data: Ball; commentary: Commentary | null }>(
    `SELECT data, commentary FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ${limit ? 'LIMIT ' + Math.floor(limit) : ''}`, [matchId, since]);
  return rows.map((r) => (r.commentary ? { ...r.data, commentary: r.commentary } : r.data));
}

export class Match {
  state: GameState | null = null;
  /** Balls of the game in progress. */
  balls: Ball[] = [];
  /** The last stretch of balls, across games. Reconnecting fans are served from here. */
  recent: Ball[] = [];
  constructor(public db: Db, public row: MatchRow) {}
  get id() { return this.row.id; }
  get lastSeq() { return this.recent.at(-1)?.seq ?? this.row.last_seq; }

  /** Where a replay starts for a fan whose last ball was `since`. */
  from(since: number) { return Math.max(since, this.lastSeq - REPLAY); }

  async load() {
    this.row = (await this.db.query<MatchRow>('SELECT * FROM matches WHERE id = $1', [this.id]))[0]!;
    const g = (await this.db.query<{ meta: GameMeta }>('SELECT meta FROM games WHERE match_id = $1 AND game = $2', [this.id, this.row.game]))[0];
    this.recent = await ballsAfter(this.db, this.id, this.row.last_seq - RECENT);
    this.balls = this.recent.filter((b) => b.game === this.row.game);
    this.state = g ? replay(g.meta, this.balls) : null;
  }

  startGame(meta: GameMeta) {
    this.row.game = meta.game;
    this.row.status = 'live';
    this.balls = [];
    this.state = newGame(meta);
  }

  /** Adds a ball that is already in the database. `applied` is true on the server that bowled it. */
  add(ball: Ball, applied = false) {
    if (!applied && this.state) applyDelivery(this.state, ball, ball.seq);
    this.balls.push(ball);
    this.recent.push(ball);
    if (this.recent.length > RECENT + 200) this.recent.splice(0, 200);
    Object.assign(this.row, { last_seq: ball.seq, innings: ball.innings, over_no: ball.over });
  }

  patchCommentary(seq: number, c: Commentary) {
    const b = this.recent.findLast((x) => x.seq === seq);
    if (b) b.commentary = c;
  }

  /** Missed balls from memory, or null when they are older than what we keep. */
  fromMemory(since: number): Ball[] | null {
    const first = this.recent[0]?.seq;
    if (first == null) return this.row.last_seq === 0 ? [] : null;
    if (since < first - 1 && first > 1) return null;
    let i = this.recent.length;
    while (i > 0 && this.recent[i - 1]!.seq > since) i--;
    return this.recent.slice(i);
  }
}

/** A finished game, read-only, under an address of its own: "demo-157" is game 157 of the demo match. */
export class PastMatch extends Match {
  constructor(db: Db, row: MatchRow, public of: string, meta: GameMeta, balls: Ball[]) {
    super(db, row);
    this.balls = this.recent = balls;
    this.state = replay(meta, balls);
  }
  override fromMemory(since: number) { return this.balls.filter((b) => b.seq > since); }
}

export interface PastGame { id: string; game: number; meta: GameMeta; result: GameState['result']; /** When its last ball was bowled. */ at: number; scores: { team: string; runs: number; wickets: number; overs: string }[] }

/** Finished games whose balls are still kept. Nothing here touches the live match: it only reads. */
export function makePast(db: Db, matches: Map<string, Match>) {
  const opened = new Map<string, PastMatch>(), lists = new Map<string, { game: number; list: Promise<PastGame[]> }>();
  return {
    async open(id: string): Promise<PastMatch | null> {
      const [, of, no] = /^(.+)-(\d{1,8})$/.exec(id) ?? [], live = of && matches.get(of);
      if (!live) return null;
      const known = opened.get(id);
      if (known) return known;
      const g = (await db.query<{ meta: GameMeta }>('SELECT meta FROM games WHERE match_id = $1 AND game = $2 AND result IS NOT NULL', [of, Number(no)]))[0];
      if (!g) return null;
      const rows = await db.query<{ data: Ball; commentary: Commentary | null }>('SELECT data, commentary FROM balls WHERE match_id = $1 AND game = $2 ORDER BY seq', [of, Number(no)]);
      if (!rows.length) return null;
      const balls = rows.map((r) => (r.commentary ? { ...r.data, commentary: r.commentary } : r.data)), last = balls.at(-1)!;
      const m = new PastMatch(db, { ...live.row, id, title: `${TEAMS[g.meta.teams[0]].name} v ${TEAMS[g.meta.teams[1]].name}`, status: 'finished', loops: false, last_seq: last.seq, game: g.meta.game, innings: last.innings, over_no: last.over }, of, g.meta, balls);
      opened.set(id, m);
      if (opened.size > 6) opened.delete(opened.keys().next().value!);
      return m;
    },
    /** Newest first. The list only changes when a game ends, so it is read once per game. */
    list(m: Match): Promise<PastGame[]> {
      const game = m.state?.result ? m.row.game + 1 : m.row.game, had = lists.get(m.id);
      if (had?.game === game) return had.list;
      const list = (async () => {
        const games = await db.query<{ game: number; meta: GameMeta; result: GameState['result'] }>('SELECT game, meta, result FROM games g WHERE match_id = $1 AND result IS NOT NULL AND EXISTS (SELECT 1 FROM balls b WHERE b.match_id = g.match_id AND b.game = g.game) ORDER BY game DESC LIMIT 120', [m.id]);
        const ends = await db.query<{ game: number; data: Ball }>('SELECT DISTINCT ON (game, innings) game, data FROM balls WHERE match_id = $1 AND game = ANY($2::int[]) ORDER BY game, innings, seq DESC', [m.id, games.map((g) => g.game)]);
        return games.map((g) => ({ id: `${m.id}-${g.game}`, game: g.game, meta: g.meta, result: g.result, at: Math.max(0, ...ends.filter((e) => e.game === g.game).map((e) => e.data.ts)), scores: ends.filter((e) => e.game === g.game).map((e) => ({ team: e.data.battingTeam, runs: e.data.score.runs, wickets: e.data.score.wickets, overs: e.data.score.overs })) }));
      })();
      lists.set(m.id, { game, list });
      // A game counts as saved only once the database says so. Until then, ask again next time.
      list.then((l) => { if (l[0]?.game !== game - 1) lists.delete(m.id); }, () => lists.delete(m.id));
      return list;
    },
  };
}
