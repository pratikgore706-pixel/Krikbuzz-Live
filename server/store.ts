/**
 * In-memory picture of each match, fed only by the event bus and the database.
 * Every server keeps one, whether or not it is the server running the simulator.
 */
import { applyDelivery, newGame, replay, type GameState } from '../shared/engine.ts';
import type { Ball, Commentary, GameMeta } from '../shared/types.ts';
import type { Db } from './db.ts';

const RECENT = 1200;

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
