/**
 * AI commentary, off to the side of the live feed. The ball has already gone out with an
 * instant line. This worker writes a better one and sends it as an upgrade. If the AI is slow,
 * down, out of quota or caught inventing something, the instant line simply stays.
 */
import { zoneOf, ZONES } from '../shared/commentary.ts';
import { playerInfo } from '../shared/teams.ts';
import type { Ball, Commentary, Lang } from '../shared/types.ts';
import type { Job, Llm } from './llm.ts';
import { isGrounded, matchesBall } from './grounding.ts';

const LANG_NAMES: Record<Lang, string> = { en: 'English', hinglish: 'Hinglish (Hindi in Latin letters, the way friends text)', hi: 'Hindi in Devanagari', mr: 'Marathi in Devanagari' };
const MAX_BATCH = 12;
/** Calls that may be on their way at once, so one slow answer does not hold up the balls after it. */
const MAX_FLIGHTS = 2;
const MAX_TRIES = 4;
/** A rest shorter than this is worth waiting for. A longer one means the day's calls are gone, and the slow models take over. */
const WORTH_WAITING_MS = 40_000;
/** Balls bowled to an empty ground, kept so the first fan to arrive finds real commentary on the recent ones too. */
const CATCH_UP = 8;
/** The first fan to arrive gets quick lines. After this long, balls are gathered four times longer, so a long watch does not use up the day's free calls. */
const QUICK_MS = 120_000;
const SLOWER = 4;

export function ballFacts(b: Ball, batter?: { runs: number; balls: number }) {
  const left = playerInfo(b.striker)?.hand === 'L';
  return {
    over: b.over, ball: b.ball, bowler: b.bowler, batter: b.striker,
    result: b.wicket ? `WICKET, ${b.wicket.kind}` : b.extraType ? `${b.extraType}, ${b.extras} extra` + (b.runsBat ? `, ${b.runsBat} off the bat` : '') : b.boundary ? `${b.boundary === 4 ? 'FOUR' : 'SIX'} ${b.boundary}` : b.runsBat ? `${b.runsBat} run${b.runsBat > 1 ? 's' : ''}` : 'no run, 0',
    ...(b.wicket ? { out: b.wicket.player, fielder: b.wicket.fielder ?? undefined } : {}),
    ...(b.shot ? { shot: b.shot.name, towards: ZONES[zoneOf(b.shot.angle, left)].en, metres: b.shot.distance } : {}),
    delivery: `${b.length}, ${b.speed} km/h`,
    score: `${b.score.runs}/${b.score.wickets} after ${b.score.overs} overs`,
    ...(b.score.need != null ? { needs: `${b.score.need} runs from ${b.score.ballsLeft} balls` } : {}),
    ...(batter ? { batter_score: `${batter.runs} off ${batter.balls}` } : {}),
  };
}

const system = (langs: Lang[]) => `You are a cricket commentator with warmth and wit, like radio at its best. For each ball, write ONE line of at most 16 words.
Rules:
- Use only what the ball's data says. Never add a number, record, milestone, player, crowd detail or history that is not there.
- Call batters and bowlers by surname. Vary your openings. No hashtags, no emoji.
- Do not state the score unless it adds drama, and copy numbers exactly.
- One line for every ball, with the same "n" the ball has.
Languages: ${langs.map((l) => `"${l}" = ${LANG_NAMES[l]}`).join('; ')}.
Reply with JSON only: {"lines":[{"n":1,${langs.map((l) => `"${l}":"..."`).join(',')}}]}`;

interface Item { ball: Ball; facts: ReturnType<typeof ballFacts>; tries?: number }
export function makeCommentator(llm: Llm, o: {
  batchMs: number; langs: (matchId: string) => Lang[]; viewers: (matchId: string) => number;
  save: (b: Ball, c: Commentary) => Promise<void>; log: (m: string) => void;
}) {
  const queue: Item[] = [], unseen: Item[] = [];
  const stats = { written: 0, rejected: 0, unanswered: 0, lastRejected: null as string | null };
  const flying = new Set<Promise<void>>();
  let busy = false, crowd = 0, arrived = 0, late = 0;

  /** Returns the balls that still have no line, because no answer came or because the line was not true to the ball. */
  async function write(batch: Item[], job: Job): Promise<Item[]> {
    if (!batch.length || !llm.ready(job)) return batch;
    const langs = o.langs(batch[0]!.ball.matchId);
    const r = await llm.askJson<{ lines?: Record<string, unknown>[] }>({
      system: system(langs), user: JSON.stringify(batch.map((x, i) => ({ n: i + 1, ...x.facts }))), maxTokens: 400 + batch.length * langs.length * 70, timeoutMs: 12_000, temperature: 0.8, background: job,
    });
    if (!Array.isArray(r?.lines)) { stats.unanswered++; return batch; }
    const left: Item[] = [];
    for (const [i, item] of batch.entries()) {
      // Balls are numbered 1, 2, 3 for the AI. The long number a ball has in the match is easily copied wrong.
      const { ball, facts } = item, line = r.lines.find((x) => Number(x?.n) === i + 1);
      const good = (t: unknown): t is string => typeof t === 'string' && t.length > 4 && t.length < 220 && matchesBall(t, ball) && isGrounded(t, JSON.stringify(facts)).ok;
      if (!line || !good(line.en)) {
        stats.rejected++;
        const text = line?.en;
        stats.lastRejected = typeof text !== 'string' ? 'no line for this ball' : !matchesBall(text, ball) ? 'the wrong event' : isGrounded(text, JSON.stringify(facts)).why ?? 'the wrong length';
        left.push(item);
        continue;
      }
      const i18n: Partial<Record<Lang, string>> = {};
      for (const l of langs) if (l !== 'en' && good(line[l])) i18n[l] = line[l] as string;
      stats.written++;
      await o.save(ball, { text: line.en, source: 'ai', i18n });
    }
    return left;
  }

  /** The quick model first, then a little help from the fans' second model, then another try along with the next balls, and the slow models last. */
  async function handle(batch: Item[]) {
    let left = await write(batch, 'quick');
    if (left.length > 1) left = await write(left, 'borrow');
    left = left.map((x) => ({ ...x, tries: (x.tries ?? 0) + 1 }));
    const more = llm.wakesIn() < WORTH_WAITING_MS;
    queue.unshift(...left.filter((x) => more && x.tries! < MAX_TRIES));
    lastly(left.filter((x) => !more || x.tries! >= MAX_TRIES));
  }

  /** Not waited for: a slow model must not take the place of a quick call. */
  function lastly(batch: Item[]) {
    if (!batch.length || late >= 2) return;
    late++;
    void write(batch, 'slow').catch((e) => o.log(`commentary worker: ${(e as Error).message}`)).finally(() => { late--; });
  }

  async function work() {
    if (busy) return;
    busy = true;
    try {
      while (queue.length) {
        if (o.batchMs) await new Promise((r) => setTimeout(r, Date.now() - arrived < QUICK_MS && llm.wakesIn() < WORTH_WAITING_MS ? o.batchMs : o.batchMs * SLOWER));
        const rest = llm.wakesIn();
        if (rest && rest < WORTH_WAITING_MS) await new Promise((r) => setTimeout(r, rest));
        // While calls are in flight new balls pile up, so a slow or limited AI gets bigger batches, not a longer queue.
        if (flying.size >= MAX_FLIGHTS) await Promise.race(flying);
        const batch = queue.splice(Math.max(0, queue.length - MAX_BATCH));
        lastly(queue.splice(0)); // more than one call can hold: the oldest go to a slow model
        const f: Promise<void> = handle(batch).catch((e) => o.log(`commentary worker: ${(e as Error).message}`)).finally(() => { flying.delete(f); if (queue.length) void work(); });
        flying.add(f);
      }
    } finally { busy = false; }
  }
  return {
    stats,
    /** Returns at once. Nothing on the live path waits for this. */
    push(ball: Ball, batter?: { runs: number; balls: number }) {
      const now = o.viewers(ball.matchId);
      if (now && !crowd) arrived = Date.now();
      crowd = now;
      if (!llm.enabled) return;
      const item = { ball, facts: ballFacts(ball, batter) };
      if (now === 0) { unseen.push(item); if (unseen.length > CATCH_UP) unseen.shift(); return; }
      queue.push(...unseen.splice(0), item);
      void work();
    },
  };
}
