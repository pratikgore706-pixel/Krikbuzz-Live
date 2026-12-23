/**
 * Instant commentary built from the ball itself, in four languages. It goes out with
 * the ball, so a fan never waits. If an AI line arrives a moment later, it replaces this one.
 */
import { TEAMS, playerInfo, surname, type TeamCode } from './teams.ts';
import type { Ball, Lang } from './types.ts';

type Line = Omit<Ball, 'commentary'>;

/** Where on the ground, from the batter's point of view (left-handers are un-mirrored first). */
export function zoneOf(angle: number, leftHanded: boolean) {
  const a = leftHanded ? -angle : angle;
  if (a >= 160 || a <= -168) return 'behind';
  if (a > 118) return 'third';
  if (a > 78) return 'point';
  if (a > 34) return 'cover';
  if (a > 8) return 'longoff';
  if (a >= -8) return 'straight';
  if (a > -36) return 'longon';
  if (a > -78) return 'midwicket';
  if (a > -118) return 'square';
  return 'fine';
}
export type Zone = ReturnType<typeof zoneOf>;

export const ZONES: Record<Zone, Record<Lang, string>> = {
  behind: { en: 'behind the keeper', hinglish: 'keeper ke peeche', hi: 'कीपर के पीछे', mr: 'यष्टीरक्षकाच्या मागे' },
  third: { en: 'third man', hinglish: 'third man', hi: 'थर्ड मैन', mr: 'थर्ड मॅन' },
  point: { en: 'point', hinglish: 'point', hi: 'पॉइंट', mr: 'पॉइंट' },
  cover: { en: 'the covers', hinglish: 'covers', hi: 'कवर्स', mr: 'कव्हर्स' },
  longoff: { en: 'long-off', hinglish: 'long-off', hi: 'लॉन्ग ऑफ', mr: 'लाँग ऑफ' },
  straight: { en: 'straight down the ground', hinglish: 'bilkul seedha', hi: 'बिलकुल सीधा', mr: 'अगदी सरळ' },
  longon: { en: 'long-on', hinglish: 'long-on', hi: 'लॉन्ग ऑन', mr: 'लाँग ऑन' },
  midwicket: { en: 'midwicket', hinglish: 'midwicket', hi: 'मिडविकेट', mr: 'मिडविकेट' },
  square: { en: 'square leg', hinglish: 'square leg', hi: 'स्क्वायर लेग', mr: 'स्क्वेअर लेग' },
  fine: { en: 'fine leg', hinglish: 'fine leg', hi: 'फाइन लेग', mr: 'फाइन लेग' },
};

/** {b} batter, {o} bowler, {z} zone, {s} shot, {f} fielder, {n} runs, {r} that batter's shot distance */
type Book = Record<string, string[]>;
const EN: Book = {
  '0': ['{o} keeps it tight. {b} can only defend.', 'Nothing doing. {b} meets it with a {s}.', 'Good ball from {o}, and no run off it.', '{b} looks for a gap and finds a fielder.'],
  '1': ['{b} works it towards {z} and takes a single.', 'A {s}, and they jog through for one.', 'One more as {b} turns the strike over.'],
  '2': ['{b} finds the gap at {z} and they come back for two.', 'Sharp running. Two to {z}.'],
  '3': ['Chased down just inside the rope at {z}. They run three.'],
  '4': ['Four! {b} threads it through {z}.', 'Four! A crisp {s}, and {o} can only watch it go.', 'Four! That raced away to {z}.'],
  '6': ['Six! {b} sends {o} {r} metres.', 'Six! Up and over {z}, and it is in the crowd.', 'Six! A huge {s} from {b}.'],
  bowled: ['Bowled him! {o} knocks over the stumps and {b} has to go.', 'Through the gate! {b} is bowled by {o}.'],
  caught: ['Caught! {b} goes for the {s} and {f} holds on.', 'Up in the air, and {f} takes it. {o} strikes.'],
  lbw: ['Trapped in front! {b} is lbw to {o}.', 'Up goes the finger. {o} gets {b} lbw.'],
  'run out': ['Run out! {f} is too quick and {b} is short of the crease.'],
  stumped: ['Stumped! {b} is down the track, and {f} whips the bails off.'],
  wide: ['Wide from {o}. {n} to the total.', '{o} strays, and the umpire stretches out both arms.'],
  noball: ['No-ball from {o}. A free hit comes next.'],
  bye: ['Past everyone. They steal {n} in byes.'],
  legbye: ['Off the pads for {n} in leg-byes.'],
};
const HG: Book = {
  '0': ['{o} ki kasi hui gend. {b} ne bas rok liya.', 'Koi run nahi. {b} ko jagah hi nahi mili.', 'Dot ball! {o} ne dabaav bana rakha hai.'],
  '1': ['{b} ne {z} ki taraf khela, aaram se ek run.', 'Strike badli, ek run aur mil gaya.', 'Halke haath se khela, single le liya.'],
  '2': ['{z} mein gap mila, bhaag ke do run!', 'Tez daud, do run pakke.'],
  '3': ['Boundary se zara pehle roka, par teen run ho gaye.'],
  '4': ['Chauka! {b} ne {z} se nikaal diya.', 'Chauka! Kya {s} thi, {o} dekhte reh gaye.', 'Chauka! Gend goli ki tarah {z} ki taraf gayi.'],
  '6': ['Chhakka! {b} ne {o} ko {r} metre door bheja!', 'Chhakka! Gend seedha darshakon ke beech!', 'Chhakka! {b} ka zordaar {s}!'],
  bowled: ['Bowled! {o} ne gilli uda di, {b} out!', 'Danda ukhaad diya! {b} ko jaana hoga.'],
  caught: ['Catch out! {f} ne pakad liya, {b} wapas.', 'Hawa mein gend, aur {f} ne koi galti nahi ki!'],
  lbw: ['LBW! Umpire ki ungli upar, {b} out.'],
  'run out': ['Run out! {f} ka throw tez tha, {b} crease se door.'],
  stumped: ['Stump out! {b} aage nikle aur {f} ne gilliyan bikher di.'],
  wide: ['Wide ball. {n} run muft mein.', '{o} ki line bigdi, umpire ne wide diya.'],
  noball: ['No ball! Agli gend par free hit.'],
  bye: ['Sab ko chakma, bye ke {n} run.'],
  legbye: ['Pad se lagi, leg bye ke {n} run.'],
};
const HI: Book = {
  '0': ['{o} की कसी हुई गेंद, {b} ने बस रोक लिया।', 'कोई रन नहीं। {o} ने दबाव बना रखा है।', 'डॉट बॉल! {b} को जगह ही नहीं मिली।', 'अच्छी गेंद, {b} ने संभलकर खेला।'],
  '1': ['{b} ने {z} की ओर खेला और एक रन ले लिया।', 'स्ट्राइक बदली, एक रन और।', 'हल्के हाथों से खेला, आराम से एक रन।', '{z} की ओर धकेला, और एक रन पूरा।'],
  '2': ['{z} में खाली जगह मिली, दौड़कर दो रन।', 'तेज़ दौड़, दो रन पक्के।'],
  '3': ['सीमा रेखा से ठीक पहले रोका, फिर भी तीन रन।'],
  '4': ['चौका! {b} ने {z} की ओर शानदार शॉट लगाया।', 'चौका! {o} देखते रह गए।', 'चौका! गेंद गोली की तरह {z} की ओर निकली।'],
  '6': ['छक्का! {b} ने गेंद को {r} मीटर दूर भेजा!', 'छक्का! गेंद सीधे दर्शकों के बीच!'],
  bowled: ['बोल्ड! {o} ने गिल्लियाँ उड़ा दीं, {b} आउट!'],
  caught: ['कैच आउट! {f} ने गेंद लपक ली, {b} को लौटना होगा।', 'हवा में गेंद, और {f} ने कोई गलती नहीं की! {b} आउट।'],
  lbw: ['एलबीडब्ल्यू! अंपायर की उंगली ऊपर, {b} आउट।'],
  'run out': ['रन आउट! {f} का तेज़ थ्रो, {b} क्रीज़ से दूर रह गए।'],
  stumped: ['स्टंप आउट! {f} ने पलक झपकते गिल्लियाँ गिरा दीं।'],
  wide: ['वाइड गेंद, {n} रन मुफ़्त में।'],
  noball: ['नो बॉल! अगली गेंद पर फ़्री हिट।'],
  bye: ['बाई के {n} रन मिल गए।'],
  legbye: ['पैड से लगकर गई, लेग बाई के {n} रन।'],
};
const MR: Book = {
  '0': ['{o} चा अचूक चेंडू, {b} ने फक्त अडवला.', 'धाव नाही. {o} ने दबाव कायम ठेवला आहे.', 'निर्धाव चेंडू! {b} ला जागाच मिळाली नाही.', 'चांगला चेंडू, {b} ने जपून खेळला.'],
  '1': ['{b} ने {z} कडे खेळून एक धाव घेतली.', 'स्ट्राइक बदलली, आणखी एक धाव.', 'हलक्या हाताने खेळला, सहज एक धाव.', '{z} कडे ढकलला आणि एक धाव पूर्ण.'],
  '2': ['{z} मध्ये मोकळी जागा, पळून दोन धावा.', 'जोरदार धाव, दोन धावा नक्की.'],
  '3': ['सीमारेषेच्या आधी अडवला, तरी तीन धावा.'],
  '4': ['चौकार! {b} चा {z} कडे सुंदर फटका.', 'चौकार! {o} फक्त पाहत राहिला.', 'चौकार! चेंडू वेगाने {z} कडे गेला.'],
  '6': ['षटकार! {b} ने चेंडू {r} मीटर लांब पाठवला!', 'षटकार! चेंडू थेट प्रेक्षकांमध्ये!'],
  bowled: ['त्रिफळाचीत! {o} ने {b} चा अडथळा दूर केला!'],
  caught: ['झेलबाद! {f} ने झेल घेतला, {b} माघारी.'],
  lbw: ['पायचीत! पंचांचं बोट वर, {b} बाद.'],
  'run out': ['धावबाद! {f} ची वेगवान फेक, {b} क्रीजबाहेर.'],
  stumped: ['यष्टिचीत! {f} ने क्षणात बेल्स उडवल्या.'],
  wide: ['वाइड चेंडू, {n} अवांतर धावा.'],
  noball: ['नो बॉल! पुढच्या चेंडूवर फ्री हिट.'],
  bye: ['बायच्या {n} धावा मिळाल्या.'],
  legbye: ['पॅडला लागून गेला, लेग बायच्या {n} धावा.'],
};
const BOOKS: Record<Lang, Book> = { en: EN, hinglish: HG, hi: HI, mr: MR };

export const shortName = (name: string, lang: Lang) => {
  if (lang === 'hi' || lang === 'mr') {
    const hi = playerInfo(name)?.hi ?? name;
    return hi.split(' ').slice(1).join(' ') || hi;
  }
  return surname(name);
};
export const teamName = (code: TeamCode, lang: Lang) => (lang === 'hi' || lang === 'mr' ? TEAMS[code].hi : TEAMS[code].name);

export function commentaryKey(b: Pick<Line, 'wicket' | 'extraType' | 'runsBat'>) {
  return b.wicket ? b.wicket.kind : b.extraType ?? String(b.runsBat);
}

export function templateLine(b: Line, lang: Lang = 'en'): string {
  const lines = BOOKS[lang][commentaryKey(b)]!;
  const usable = b.shot ? lines : lines.filter((l) => !/\{[szr]\}/.test(l));
  const line = usable[b.seq % usable.length] ?? lines[0]!;
  const left = playerInfo(b.striker)?.hand === 'L';
  const fill: Record<string, string> = {
    b: shortName(b.wicket?.player ?? b.striker, lang), o: shortName(b.bowler, lang),
    f: b.wicket?.fielder ? shortName(b.wicket.fielder, lang) : '',
    s: b.shot?.name ?? '', r: String(b.shot?.distance ?? ''), n: String(b.extras),
    z: b.shot ? ZONES[zoneOf(b.shot.angle, left)][lang] : '',
  };
  // A line can open with a place name, which is kept in small letters for use mid-sentence.
  return line.replace(/\{(\w)\}/g, (_, k: string) => fill[k] ?? '').replace(/^[a-z]/, (c) => c.toUpperCase());
}

/** The line to show for a ball in the fan's language. */
export function lineFor(b: Ball, lang: Lang): string {
  if (b.commentary.source === 'ai') {
    const ai = lang === 'en' ? b.commentary.text : b.commentary.i18n?.[lang];
    if (ai) return ai;
  }
  return templateLine(b, lang);
}
