/**
 * The lie detector. AI text is only shown if every number and every player in it can be
 * found in the facts it was given. Otherwise the plain, computed sentence is shown instead.
 */
import { TEAMS, surname } from '../shared/teams.ts';

const WORDS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, century: 100, dozen: 12 };

const ascii = (s: string) => s.replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x966));

/** Every number written in digits. "4.3" stays one number, "47/2" is two. */
export function digitsIn(text: string): string[] {
  return (ascii(text).match(/\d+(?:,\d{2,3})*(?:\.\d+)?/g) ?? []).map((n) => String(Number(n.replace(/,/g, ''))));
}
function wordNumbers(text: string): string[] {
  // "one" is too often just a pronoun, and "four"/"six" name shots. Shots are checked against the ball elsewhere.
  return (text.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => w in WORDS && !['one', 'four', 'six'].includes(w)).map((w) => String(WORDS[w]));
}

const everyone = Object.values(TEAMS).flatMap((t) => t.players.flatMap((p) => [
  { full: p.name, forms: [surname(p.name), p.name.split(' ')[0]!] },
]));

export function namesIn(text: string): string[] {
  return everyone.filter((p) => p.forms.some((f) => new RegExp(`\\b${f}\\b`).test(text))).map((p) => p.full);
}

export function isGrounded(text: string, facts: string): { ok: boolean; why?: string } {
  const allowed = new Set([...digitsIn(facts), ...wordNumbers(facts)]);
  for (const n of [...digitsIn(text), ...wordNumbers(text)]) if (!allowed.has(n)) return { ok: false, why: `number ${n}` };
  const known = facts.toLowerCase();
  for (const name of namesIn(text)) if (!known.includes(name.toLowerCase())) {
    // Two players can share a first name or a surname with a word, so accept any form that is in the facts.
    const p = everyone.find((e) => e.full === name)!;
    if (!p.forms.some((f) => known.includes(f.toLowerCase()) && new RegExp(`\\b${f}\\b`).test(text))) return { ok: false, why: `player ${name}` };
  }
  return { ok: true };
}

/** A line about a dot ball must not shout "six". */
export function matchesBall(text: string, b: { runsBat: number; boundary: number | null; wicket: unknown }): boolean {
  const t = text.toLowerCase();
  if (b.boundary !== 6 && /\bsix(er)?\b|\bmaximum\b|\bchh?akk?a\b|छक्का|षटकार/.test(t)) return false;
  if (b.boundary !== 4 && /\bfour\b(?! (runs|balls))|\bchauka\b|चौका|चौकार/.test(t)) return false;
  if (b.boundary == null && /to the (rope|boundary|fence)|over the (rope|boundary)/.test(t)) return false;
  if (!b.wicket && /\bwicket falls\b|\bbowled him\b|\bcaught (by|out)\b|\bis out\b|\bdismissed\b|\bgone!|\bstumped\b|\blbw!|\brun out!|आउट!|बाद!/.test(t)) return false;
  return true;
}
