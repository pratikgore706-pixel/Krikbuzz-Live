/**
 * AI commentary, off to the side of the live feed. The ball has already gone out with an
 * instant line. This worker writes a better one and sends it as an upgrade. If the AI is slow,
 * down, out of quota or caught inventing something, the instant line simply stays.
 */
import { zoneOf, ZONES } from '../shared/commentary.ts';
import { playerInfo } from '../shared/teams.ts';
import type { Ball, Commentary, Lang } from '../shared/types.ts';
import type { Llm } from './llm.ts';
import { isGrounded, matchesBall } from './grounding.ts';

const LANG_NAMES: Record<Lang, string> = { en: 'English', hinglish: 'Hinglish (Hindi in Latin letters, the way friends text)', hi: 'Hindi in Devanagari', mr: 'Marathi in Devanagari' };
const MAX_BATCH = 8;
/** Someone who has just arrived gets quick lines. After this long, balls are gathered three times longer, so a forgotten tab does not use up the day's free calls. */
const QUICK_MS = 180_000;

export function ballFacts(b: Ball, batter?: { runs: number; balls: number }) {
  const left = playerInfo(b.striker)?.hand === 'L';
  return {
    seq: b.seq, over: b.over, ball: b.ball, bowler: b.bowler, batter: b.striker,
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
Languages: ${langs.map((l) => `"${l}" = ${LANG_NAMES[l]}`).join('; ')}.
Reply with JSON only: {"lines":[{"seq":1,${langs.map((l) => `"${l}":"..."`).join(',')}}]}`;

export function makeCommentator(llm: Llm, o: {
  batchMs: number; langs: (matchId: string) => Lang[]; viewers: (matchId: string) => number;
  save: (b: Ball, c: Commentary) => Promise<void>; log: (m: string) => void;
}) {
  const queue: { ball: Ball; facts: ReturnType<typeof ballFacts>; again?: boolean }[] = [];
  const stats = { written: 0, rejected: 0 };
  let busy = false, crowd = 0, arrived = 0, late = 0;

  /** True once the AI has answered, whether or not its lines were good enough to use. */
  async function write(batch: typeof queue, job: 'quick' | 'slow'): Promise<boolean> {
    if (!llm.ready(job)) return false;
    const langs = o.langs(batch[0]!.ball.matchId);
    const r = await llm.askJson<{ lines?: Record<string, unknown>[] }>({
      system: system(langs), user: JSON.stringify(batch.map((x) => x.facts)), maxTokens: 220 + batch.length * langs.length * 70, timeoutMs: 8000, temperature: 0.8, background: job,
    });
    if (!Array.isArray(r?.lines)) return false;
    for (const { ball, facts } of batch) {
      const line = r.lines.find((x) => Number(x?.seq) === ball.seq);
      const good = (t: unknown): t is string => typeof t === 'string' && t.length > 4 && t.length < 220 && matchesBall(t, ball) && isGrounded(t, JSON.stringify(facts)).ok;
      if (!line || !good(line.en)) { stats.rejected++; continue; }
      const i18n: Partial<Record<Lang, string>> = {};
      for (const l of langs) if (l !== 'en' && good(line[l])) i18n[l] = line[l] as string;
      stats.written++;
      await o.save(ball, { text: line.en, source: 'ai', i18n });
    }
    return true;
  }

  async function work() {
    if (busy) return;
    busy = true;
    try {
      while (queue.length) {
        if (o.batchMs) await new Promise((r) => setTimeout(r, Date.now() - arrived < QUICK_MS ? o.batchMs : o.batchMs * 3));
        // While one call is in flight new balls pile up, so a slow or limited AI gets bigger batches, not a longer queue.
        const batch = queue.splice(Math.max(0, queue.length - MAX_BATCH));
        queue.length = 0;
        if (await write(batch, 'quick')) continue;
        // A single slow answer: these balls go in with the next ones, once.
        if (llm.ready('quick') && !batch.some((x) => x.again)) { queue.unshift(...batch.map((x) => ({ ...x, again: true }))); continue; }
        // The slow models work beside the queue, never in front of it.
        if (late >= 2 || !llm.ready('slow')) continue;
        late++;
        void write(batch, 'slow').catch((e) => o.log(`commentary worker: ${(e as Error).message}`)).finally(() => { late--; });
      }
    } catch (e) { o.log(`commentary worker: ${(e as Error).message}`); } finally { busy = false; }
  }
  return {
    stats,
    /** Returns at once. Nothing on the live path waits for this. */
    push(ball: Ball, batter?: { runs: number; balls: number }) {
      const now = o.viewers(ball.matchId);
      if (now > crowd) arrived = Date.now();
      crowd = now;
      if (!llm.enabled || now === 0) return;
      queue.push({ ball, facts: ballFacts(ball, batter) });
      void work();
    },
  };
}
