/** Turns a run of balls into a short story, computed only from those balls. Used by "Catch me up" and innings summaries. */
import { TEAMS } from './teams.ts';
import { shortName, teamName } from './commentary.ts';
import type { Innings } from './engine.ts';
import type { Ball, Lang } from './types.ts';

export interface StoryLine { text: string; seqs: number[]; kind: 'score' | 'wicket' | 'six' | 'four' | 'result' | 'quiet' | 'bat' | 'bowl' | 'over' | 'stand' }
export interface Story { missed: number; runs: number; wickets: number; lines: StoryLine[] }

const T = {
  en: {
    score: (t: string, r: number, w: number, n: number, s: string) => `${t} made ${r} run${r === 1 ? '' : 's'}${w ? ` and lost ${w} wicket${w > 1 ? 's' : ''}` : ' without losing a wicket'} in ${n} balls. They are ${s}.`,
    wicket: (p: string, k: string, b: string) => (k === 'run out' ? `${p} was run out.` : `${b} got ${p}, ${k}.`),
    six: (n: number, p: string) => (n === 1 ? `${p} hit a six.` : `${n} sixes went into the crowd, the last from ${p}.`),
    four: (n: number, p: string) => (n === 1 ? `${p} found the rope for four.` : `${n} fours were hit, the last by ${p}.`),
    innings: (t: string, s: string, g: number) => `${t} finished on ${s}. The target is ${g}.`,
    result: (t: string | null) => (t ? `${t} won the match.` : 'The match ended in a tie.'),
    quiet: () => 'It was a quiet spell with no boundaries or wickets.',
  },
  hinglish: {
    score: (t: string, r: number, w: number, n: number, s: string) => `${t} ne ${n} gendon mein ${r} run banaye${w ? ` aur ${w} wicket gawaye` : ', koi wicket nahi gira'}. Ab score ${s} hai.`,
    wicket: (p: string, k: string, b: string) => (k === 'run out' ? `${p} run out ho gaye.` : `${b} ne ${p} ko out kiya (${k}).`),
    six: (n: number, p: string) => (n === 1 ? `${p} ne chhakka maara.` : `${n} chhakke lage, aakhri ${p} ka.`),
    four: (n: number, p: string) => (n === 1 ? `${p} ne chauka lagaya.` : `${n} chauke lage, aakhri ${p} ka.`),
    innings: (t: string, s: string, g: number) => `${t} ki paari ${s} par khatam. Target ${g} hai.`,
    result: (t: string | null) => (t ? `${t} match jeet gaye.` : 'Match tie ho gaya.'),
    quiet: () => 'Shaant daur tha, na boundary na wicket.',
  },
  hi: {
    score: (t: string, r: number, w: number, n: number, s: string) => `${t} ने ${n} गेंदों में ${r} रन बनाए${w ? ` और ${w} विकेट गंवाए` : ', कोई विकेट नहीं गिरा'}। अब स्कोर ${s} है।`,
    wicket: (p: string, k: string, b: string) => (k === 'run out' ? `${p} रन आउट हो गए।` : `${b} ने ${p} को आउट किया।`),
    six: (n: number, p: string) => (n === 1 ? `${p} ने छक्का मारा।` : `${n} छक्के लगे, आख़िरी ${p} का।`),
    four: (n: number, p: string) => (n === 1 ? `${p} ने चौका लगाया।` : `${n} चौके लगे, आख़िरी ${p} का।`),
    innings: (t: string, s: string, g: number) => `${t} की पारी ${s} पर ख़त्म। लक्ष्य ${g} है।`,
    result: (t: string | null) => (t ? `${t} मैच जीत गए।` : 'मैच टाई हो गया।'),
    quiet: () => 'शांत दौर रहा, न बाउंड्री न विकेट।',
  },
  mr: {
    score: (t: string, r: number, w: number, n: number, s: string) => `${t} ने ${n} चेंडूंत ${r} धावा केल्या${w ? ` आणि ${w} गडी गमावले` : ', एकही गडी बाद नाही'}. आता धावसंख्या ${s} आहे.`,
    wicket: (p: string, k: string, b: string) => (k === 'run out' ? `${p} धावबाद झाला.` : `${b} ने ${p} ला बाद केलं.`),
    six: (n: number, p: string) => (n === 1 ? `${p} ने षटकार मारला.` : `${n} षटकार लागले, शेवटचा ${p} चा.`),
    four: (n: number, p: string) => (n === 1 ? `${p} ने चौकार मारला.` : `${n} चौकार लागले, शेवटचा ${p} चा.`),
    innings: (t: string, s: string, g: number) => `${t} चा डाव ${s} वर संपला. लक्ष्य ${g} आहे.`,
    result: (t: string | null) => (t ? `${t} ने सामना जिंकला.` : 'सामना बरोबरीत सुटला.'),
    quiet: () => 'शांत खेळ झाला, ना चौकार-षटकार ना विकेट.',
  },
} satisfies Record<Lang, unknown>;

const line = (b: Ball) => `${b.score.runs}/${b.score.wickets}`;

/** After a long break, only the match being played now is worth telling. The ones that came and went are counted. */
export function thisMatch(missed: Ball[]): { balls: Ball[]; earlier: number } {
  const game = missed.at(-1)!.game, now = missed.filter((b) => b.game === game);
  // A match that has only just begun has no story yet, so the one before it is told too.
  const balls = now.length >= 6 ? now : missed.filter((b) => b.game >= game - 1);
  return { balls, earlier: balls[0]!.game - missed[0]!.game };
}

export function storyOf(balls: Ball[], lang: Lang = 'en'): Story {
  const t = T[lang];
  const lines: StoryLine[] = [];
  const runs = balls.reduce((n, b) => n + b.runs, 0);
  const outs = balls.filter((b) => b.wicket);
  // One score line per innings the gap touched.
  const parts = new Map<string, Ball[]>();
  for (const b of balls) {
    const k = `${b.game}.${b.innings}`;
    parts.set(k, [...(parts.get(k) ?? []), b]);
  }
  const shown = [...parts.values()].slice(-2);
  for (const part of shown) {
    const last = part.at(-1)!;
    lines.push({ kind: 'score', seqs: part.map((b) => b.seq), text: t.score(teamName(last.battingTeam, lang), part.reduce((n, b) => n + b.runs, 0), part.filter((b) => b.wicket).length, part.length, line(last)) });
    for (const b of part.filter((x) => x.wicket).slice(-3))
      lines.push({ kind: 'wicket', seqs: [b.seq], text: t.wicket(shortName(b.wicket!.player, lang), b.wicket!.kind, shortName(b.bowler, lang)) });
    for (const n of [6, 4] as const) {
      const hits = part.filter((b) => b.boundary === n && b.runsBat === n);
      if (hits.length) lines.push({ kind: n === 6 ? 'six' : 'four', seqs: hits.map((b) => b.seq), text: t[n === 6 ? 'six' : 'four'](hits.length, shortName(hits.at(-1)!.striker, lang)) });
    }
    if (last.ends.game) {
      const winner = Object.entries(last.winChance).find(([, v]) => v === 100)?.[0] as keyof typeof TEAMS | undefined;
      lines.push({ kind: 'result', seqs: [last.seq], text: t.result(winner ? teamName(winner, lang) : null) });
    } else if (last.ends.innings) lines.push({ kind: 'result', seqs: [last.seq], text: t.innings(teamName(last.battingTeam, lang), line(last), last.score.runs + 1) });
  }
  if (lines.length === shown.length) lines.push({ kind: 'quiet', seqs: [], text: t.quiet() });
  return { missed: balls.length, runs, wickets: outs.length, lines };
}

/** What an innings came to, in one plain sentence. */
export function inningsHeadline(inn: Innings): string {
  const side = TEAMS[inn.batting].name, all = inn.wickets === 10, score = all ? `${inn.runs} all out` : `${inn.runs}/${inn.wickets}`;
  if (inn.target == null) return all ? `${side} were all out for ${inn.runs}` : `${side} made ${score}`;
  const left = 10 - inn.wickets, short = inn.target - 1 - inn.runs;
  if (short < 0) return `${side} won with ${left} wicket${left === 1 ? '' : 's'} left, at ${score}`;
  return short ? `${side} fell ${short} run${short === 1 ? '' : 's'} short, at ${score}` : `${side} finished level, at ${score}`;
}

/** Three things worth remembering from an innings, each with the balls that prove it. */
export function inningsHighlights(inn: Innings, balls: Ball[]): { headline: string; highlights: StoryLine[] } {
  const mine = balls.filter((b) => b.innings === inn.no);
  const bat = [...inn.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]!;
  const bowl = [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs / (a.legal || 1) - b.runs / (b.legal || 1))[0]!;
  const over = [...inn.overs].sort((a, b) => b.runs - a.runs)[0]!;
  const ov = `${Math.floor(bowl.legal / 6)}${bowl.legal % 6 ? '.' + (bowl.legal % 6) : ''}`;
  return {
    headline: inningsHeadline(inn),
    highlights: [
      { kind: 'bat', text: `${bat.name} led the batting with ${bat.runs} off ${bat.balls} balls, with ${bat.fours} four${bat.fours === 1 ? '' : 's'} and ${bat.sixes} six${bat.sixes === 1 ? '' : 'es'}.`, seqs: mine.filter((b) => b.striker === bat.name && b.extraType !== 'wide').map((b) => b.seq) },
      { kind: 'bowl', text: `${bowl.name} was the pick of the bowlers with ${bowl.wickets}/${bowl.runs} in ${ov} overs.`, seqs: mine.filter((b) => b.bowler === bowl.name).map((b) => b.seq) },
      { kind: 'over', text: `Over ${over.over} from ${over.bowler} was the biggest of the innings, going for ${over.runs} runs.`, seqs: over.seqs },
    ],
  };
}
