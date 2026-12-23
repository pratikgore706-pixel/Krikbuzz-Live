import { inningsHighlights, storyOf, type StoryLine } from '../shared/story.ts';
import type { Innings } from '../shared/engine.ts';
import type { Ball, Lang } from '../shared/types.ts';
import type { Llm } from './llm.ts';
import { isGrounded } from './grounding.ts';

export interface Summary { innings: 1 | 2; game: number; headline: string; highlights: StoryLine[]; source: 'ai' | 'template' }

/** The three highlights and their proof are computed. The AI may only reword them, and each line is checked. */
export async function summarise(llm: Llm, inn: Innings, game: number, balls: Ball[]): Promise<Summary> {
  const base = inningsHighlights(inn, balls);
  const out: Summary = { innings: inn.no, game, ...base, source: 'template' };
  if (!llm.enabled) return out;
  const r = await llm.askJson<{ headline?: string; highlights?: string[] }>({
    system: 'You write innings summaries for a cricket app. Reword the headline and each of the 3 highlights with energy, one sentence each, at most 24 words. Keep every name and number exactly as given and add no others. Reply with JSON only: {"headline":"...","highlights":["...","...","..."]}',
    user: JSON.stringify({ headline: base.headline, highlights: base.highlights.map((h) => h.text) }), maxTokens: 500, timeoutMs: 9000, temperature: 0.7,
  });
  if (!r || !Array.isArray(r.highlights) || r.highlights.length !== 3) return out;
  const ok = (text: unknown, fact: string): text is string => typeof text === 'string' && text.length > 8 && text.length < 260 && isGrounded(text, fact).ok;
  let used = 0;
  if (ok(r.headline, base.headline)) { out.headline = r.headline; used++; }
  out.highlights = base.highlights.map((h, i) => (ok(r.highlights![i], h.text) ? (used++, { ...h, text: r.highlights![i]! }) : h));
  if (used) out.source = 'ai';
  return out;
}

/** "Catch me up": the computed story, plus one AI-told paragraph when it passes the fact check. */
export async function tellStory(llm: Llm, balls: Ball[], lang: Lang) {
  const story = storyOf(balls, lang);
  if (!llm.enabled || !balls.length) return { ...story, told: null, source: 'template' as const };
  const facts = storyOf(balls, 'en').lines.map((l) => l.text).join(' ');
  const names = { en: 'English', hinglish: 'Hinglish in Latin letters', hi: 'Hindi in Devanagari', mr: 'Marathi in Devanagari' };
  const told = await llm.ask({
    system: `A fan lost network and missed part of a cricket match. In ${names[lang]}, tell them what happened, like a friend sitting next to them, in at most 45 words. Use only these facts. Copy numbers in digits. Add nothing. Plain text only.`,
    user: facts, maxTokens: 300, timeoutMs: 5000, temperature: 0.6,
  });
  return told && told.length < 500 && isGrounded(told, facts).ok ? { ...story, told, source: 'ai' as const } : { ...story, told: null, source: 'template' as const };
}
