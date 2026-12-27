/**
 * "Hello", "thank you" and "what can you do?" are not questions about the match, so there is nothing to look up and
 * nothing to refuse. They get one friendly line. The only fact in it is the score, read from the stored balls.
 * A message counts as small talk only when every word in it is small talk: "hi, who is the top scorer?" is a question.
 */
import { TEAMS } from '../shared/teams.ts';
import { oversPhrase, tally, type GameState } from '../shared/engine.ts';
import type { Lang } from '../shared/types.ts';

type Kind = 'hello' | 'thanks' | 'bye' | 'about' | 'howareyou' | 'nice';
const list = (s: string) => new Set(s.split(/\s+/));
/** Words that may sit beside any of the ones below without making it a question. */
const FILLER = list('there bro bhai bhaiya yaar dude buddy friend sir maam all everyone again to you so very much a lot ji please my the ai krikbuzz bot assistant dost mitra mitranno re are arey o oh and aur ani very जी भाई यार दोस्त मित्रा रे अरे तुम्हाला');
const WORDS: [Kind, Set<string>][] = [
  ['bye', list('bye goodbye byebye tata alvida goodnight night chalo see later ya cya अलविदा टाटा बाय')],
  ['thanks', list('thanks thank thankyou thx ty tysm shukriya dhanyawad dhanyavad dhanyavaad aabhar abhar appreciate धन्यवाद शुक्रिया आभार थैंक्यू थँक्यू')],
  ['hello', list('hello hi hii hiii hey heyy heyyy helo hallo hola yo sup namaste namaskar namaskaar pranam salaam salam adaab ram greetings morning afternoon evening good gm नमस्ते नमस्कार हेलो हैलो हाय हॅलो प्रणाम राम सलाम')],
  ['nice', list('ok okay okk k cool nice great awesome wow super superb good perfect mast badhiya achha accha acha sahi lovely excellent well done got it ठीक अच्छा बढ़िया मस्त वाह छान भारी')],
];
const PHRASES: [Kind, RegExp][] = [
  ['howareyou', /^(and )?(how are (you|u)( doing)?( today)?|how r u|hows it going|how is it going|whats up|wassup|kaise ho( aap| tum)?|(aap|tum) kaise ho|kaise hain aap|kya haal( hai| chaal| chal)?( hai)?|kasa aahes|kasa ahes|kashi ahes|kase ahat|कैसे हो|आप कैसे हैं|कैसे हैं आप|क्या हाल है|कसा आहेस|कशी आहेस|कसे आहात)$/u],
  ['about', /^(who (are|r) (you|u)|what (are|r) (you|u)|what( is|s) your name|your name|introduce yourself|are you (an? )?(ai|bot|robot|human|real)|what (can|do) (you|u) do( for me)?|how (can|do) (you|u) (help|work)( me)?|what (can|should|do) i ask( you)?|help( me)?|tum kaun ho|aap kaun ho|kaun ho tum|tum kya kar sakte ho|kya kar sakte ho|tu kon ahes|tumhi kon ahat|तुम कौन हो|आप कौन हैं|तुम क्या कर सकते हो|मदद|तू कोण आहेस|तुम्ही कोण आहात|मदत)$/u],
];

const clean = (q: string) => q.toLowerCase().normalize('NFC').replace(/['’]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

export function smallTalk(question: string): Kind | null {
  let t = clean(question);
  if (!t) return null;
  const whole = PHRASES.find(([, r]) => r.test(t));
  if (whole) return whole[0];
  // "Hey, how are you?" is a greeting with a phrase after it.
  const after = t.split(' ').findIndex((w) => !WORDS[2]![1].has(w) && !FILLER.has(w));
  if (after > 0) { const rest = t.split(' ').slice(after).join(' '), p = PHRASES.find(([, r]) => r.test(rest)); if (p) return p[0]; }
  const words = t.split(' ');
  if (words.length > 7 || !words.every((w) => FILLER.has(w) || WORDS.some(([, s]) => s.has(w)))) return null;
  return WORDS.find(([, s]) => words.some((w) => s.has(w)))?.[0] ?? null;
}

/** Questions to start from, in the fan's own language. Every one of them can be answered from the balls. */
const IDEAS: Record<Lang, [string, string, string]> = {
  en: ['Who is the top scorer?', 'Who is likely to win?', 'How many sixes so far?'],
  hinglish: ['Sabse zyada run kisne banaye?', 'Kaun jeetega?', 'Kitne chhakke lage?'],
  hi: ['सबसे ज़्यादा रन किसने बनाए?', 'कौन जीतेगा?', 'कितने छक्के लगे?'],
  mr: ['सर्वाधिक धावा कोणी केल्या?', 'कोण जिंकणार?', 'किती षटकार मारले?'],
};
export const ideas = (lang: Lang) => [...IDEAS[lang]];

const SAY: Record<Lang, Record<Kind, (score: string) => string>> = {
  en: {
    hello: (s) => `Hello! ${s} What would you like to know?`,
    howareyou: (s) => `I'm good, and enjoying the match. ${s} What would you like to know?`,
    about: () => "I'm the match assistant. Ask me about scores, batters, bowlers, overs, wickets or who may win. I count every answer from the balls bowled in this match, and you can tap a number to see them.",
    thanks: () => 'You are welcome! Ask me anything else about the match.',
    nice: () => 'Glad to help! Ask me anything else about the match.',
    bye: () => 'Bye! Come back any time, I will catch you up.',
  },
  hinglish: {
    hello: (s) => `Hello! ${s} Kya jaanna hai?`,
    howareyou: (s) => `Main badhiya, match ka maza le raha hoon. ${s} Kya jaanna hai?`,
    about: () => 'Main match assistant hoon. Score, batter, bowler, over, wicket ya kaun jeetega, kuch bhi poocho. Har jawab is match ki balls se gina jaata hai, number par tap karke dekh lo.',
    thanks: () => 'Aapka swagat hai! Match ke baare mein aur kuch bhi poocho.',
    nice: () => 'Badhiya! Match ke baare mein aur kuch bhi poocho.',
    bye: () => 'Bye! Jab chaho wapas aana, main poori kahani bata dunga.',
  },
  hi: {
    hello: (s) => `नमस्ते! ${s} क्या जानना है?`,
    howareyou: (s) => `मैं बढ़िया हूँ, मैच का मज़ा ले रहा हूँ। ${s} क्या जानना है?`,
    about: () => 'मैं मैच असिस्टेंट हूँ। स्कोर, बल्लेबाज़, गेंदबाज़, ओवर, विकेट या कौन जीतेगा, कुछ भी पूछिए। हर जवाब इसी मैच की गेंदों से गिना जाता है।',
    thanks: () => 'आपका स्वागत है! मैच के बारे में और कुछ भी पूछिए।',
    nice: () => 'बढ़िया! मैच के बारे में और कुछ भी पूछिए।',
    bye: () => 'फिर मिलेंगे! जब लौटेंगे, पूरी कहानी बता दूँगा।',
  },
  mr: {
    hello: (s) => `नमस्कार! ${s} काय जाणून घ्यायचं आहे?`,
    howareyou: (s) => `मी मजेत, सामना बघतोय. ${s} काय जाणून घ्यायचं आहे?`,
    about: () => 'मी सामन्याचा मदतनीस आहे. धावसंख्या, फलंदाज, गोलंदाज, षटक, बळी किंवा कोण जिंकणार, काहीही विचारा. प्रत्येक उत्तर याच सामन्यातील चेंडूंवरून मोजलं जातं.',
    thanks: () => 'तुमचं स्वागत आहे! सामन्याबद्दल आणखी काहीही विचारा.',
    nice: () => 'छान! सामन्याबद्दल आणखी काहीही विचारा.',
    bye: () => 'पुन्हा भेटू! परत आलात की पूर्ण गोष्ट सांगेन.',
  },
};
const SCORE: Record<Lang, (team: string, score: string, overs: string) => string> = {
  en: (t, s, o) => `${t} are ${s} after ${o}.`, hinglish: (t, s) => `${t} ka score ${s} hai.`,
  hi: (t, s) => `${t} का स्कोर ${s} है।`, mr: (t, s) => `${t} ची धावसंख्या ${s} आहे.`,
};

export function reply(kind: Kind, question: string, g: GameState, lang: Lang): string {
  const inn = g.current, say: Lang = lang === 'en' && /\p{Script=Devanagari}/u.test(question) ? 'hi' : lang;
  const score = g.result ? (say === 'en' ? `${g.result.text}.` : '') : inn.legal ? SCORE[say](TEAMS[inn.batting].name, tally(inn), oversPhrase(inn.legal)) : '';
  return SAY[say][kind](score).replace(/ {2,}/g, ' ');
}
