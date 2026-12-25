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

/** The two zones that are not a place you can hit "to" or "through", so they replace the little word before or after {z} as well. */
const DIRECTION: Record<Lang, { straight: string; behind: string; around: RegExp }> = {
  en: { straight: 'straight down the ground', behind: 'behind the keeper', around: /(?:towards|to|through|at|past) \{z\}/g },
  hinglish: { straight: 'seedha saamne', behind: 'keeper ke peeche', around: /\{z\} (?:ki taraf|mein|se)/g },
  hi: { straight: 'सीधे सामने', behind: 'कीपर के पीछे', around: /\{z\} (?:की ओर|में|से)/g },
  mr: { straight: 'सरळ समोर', behind: 'यष्टीरक्षकाच्या मागे', around: /\{z\} (?:कडे|मध्ये)/g },
};

/**
 * {b} batter, {o} bowler, {z} zone, {s} shot, {f} fielder, {n} runs, {r} that batter's shot distance.
 * Keys with a word after them ("0 yorker", "4 free") are for balls where that is also true.
 */
type Book = Record<string, string[]>;
const EN: Book = {
  '0': ['{o} keeps it tight. {b} can only defend.', 'Nothing doing. {b} meets it with a {s}.', 'Good ball from {o}, and no run off it.', '{b} looks for a gap and finds a fielder.', 'Dot ball. {o} gives {b} nothing to hit.', 'Hit towards {z}, but straight at a fielder.', '{o} wins that little battle. No run.'],
  '0 yorker': ['Yorker! {b} digs it out just in time.', 'Right on the toes from {o}, and {b} jams the bat down.'],
  '0 short': ['Short from {o}, and {b} fends it off.', 'That one climbed on {b}. No run.'],
  '1': ['{b} works it towards {z} and takes a single.', 'A {s}, and they jog through for one.', 'Just the one, and {b} is happy with it.', 'Dropped into space, and they scamper a single.', 'Placed towards {z} for one more.'],
  '2': ['{b} finds the gap at {z} and they come back for two.', 'Sharp running. Two to {z}.', 'They push hard and get back for the second.', 'Good legs from both batters. That is two.'],
  '3': ['Chased down just inside the rope at {z}. They run three.', 'The fielder saves the four, but not the three.'],
  '4': ['Four! {b} threads it through {z}.', 'Four! A crisp {s}, and {o} can only watch it go.', 'Four! That raced away to {z}.', 'Four! {b} picks the gap to perfection.', 'Four! No one moved, and no one needed to.', 'Four! {o} misses the mark and {b} makes it count.', 'Four! Into the boards before anyone can cut it off.'],
  '4 free': ['Four off the free hit! {b} cashes in.'],
  '6': ['Six! {b} sends {o} {r} metres.', 'Six! High towards {z}, and it is in the crowd.', 'Six! A huge {s} from {b}.', 'Six! {b} knew it the moment it left the bat.', 'Six! {r} metres, and someone in the stand has a souvenir.', 'Six! {o} looks up, and keeps looking up.'],
  '6 free': ['Six off the free hit! {b} had nothing to lose and swung.'],
  bowled: ['Bowled him! {o} knocks over the stumps and {b} has to go.', 'Through the gate! {b} is bowled by {o}.', 'Timber! {o} beats {b} and the bails fly.'],
  caught: ['Caught! A {s} from {b}, and {f} holds on.', 'Up in the air, and {f} takes it. {o} strikes.', 'Gone! {f} is under it, and {b} has to walk.'],
  lbw: ['Trapped in front! {b} is lbw to {o}.', 'Up goes the finger. {o} gets {b} lbw.'],
  'run out': ['Run out! {f} is too quick and {b} is short of the crease.', 'Run out! A run that was never there, and {f} makes {b} pay.'],
  stumped: ['Stumped! {b} is down the track, and {f} whips the bails off.', 'Stumped! {b} misses, and {f} does not.'],
  wide: ['Wide from {o}. {n} to the total.', '{o} strays, and the umpire stretches out both arms.', 'Too far away from {b}. Wide called.'],
  noball: ['No-ball from {o}. A free hit comes next.', '{o} oversteps. {b} gets a free hit now.'],
  bye: ['Past everyone. They steal {n} in byes.'],
  legbye: ['Off the pads for {n} in leg-byes.'],
};
const HG: Book = {
  '0': ['{o} ki kasi hui gend. {b} ne bas rok liya.', 'Koi run nahi. {b} ko jagah hi nahi mili.', 'Dot ball! {o} ne dabaav bana rakha hai.', 'Seedha fielder ke haath mein, koi run nahi.', 'Achhi gend, {b} ne sambhal kar khela.', '{b} ne gap dhoondha, par mila nahi.', '{o} ne haath kholne ka mauka hi nahi diya.'],
  '0 yorker': ['Zabardast yorker! {b} ne kisi tarah bachaya.', 'Seedha pairon par! {b} ne bat neeche laga hi diya.'],
  '0 short': ['Chhoti gend, {b} ne neeche daba di.', 'Gend uchhli, {b} ne khud ko bacha liya.'],
  '1': ['{b} ne {z} ki taraf khela, aaram se ek run.', 'Ek run aur mil gaya.', 'Halke haath se khela, single le liya.', '{z} ki taraf dhakela aur ek run poora.', 'Tez bhaage, aur ek run chura liya.'],
  '2': ['{z} mein gap mila, bhaag ke do run!', 'Tez daud, do run pakke.', 'Doosre run ke liye palte, aur pahunch bhi gaye!', 'Dono ne khoob daud lagayi, do run.'],
  '3': ['Boundary se zara pehle roka, par teen run ho gaye.', 'Chauka toh bacha, par teen run nahi bache.'],
  '4': ['Chauka! {b} ne {z} se nikaal diya.', 'Chauka! Kya {s} thi, {o} dekhte reh gaye.', 'Chauka! Gend goli ki tarah {z} ki taraf gayi.', 'Chauka! Fielder hile tak nahi.', 'Chauka! {b} ne sahi jagah dhoondh li.', 'Chauka! {o} se zara si galti, {b} ne poora faayda uthaya.', 'Chauka! Bat se nikli aur seedha boundary paar.'],
  '4 free': ['Free hit par chauka! {b} ne mauka nahi chhoda.'],
  '6': ['Chhakka! {b} ne {o} ko {r} metre door bheja!', 'Chhakka! Gend seedha darshakon ke beech!', 'Chhakka! {b} ka zordaar {s}!', 'Chhakka! Bat se lagte hi pata chal gaya tha!', 'Chhakka! {r} metre, gend stand mein gayi!', 'Chhakka! {o} bas upar dekhte reh gaye!'],
  '6 free': ['Free hit par chhakka! {b} ne poori taaqat laga di!'],
  bowled: ['Bowled! {o} ne gilli uda di, {b} out!', 'Danda ukhaad diya! {b} ko jaana hoga.', 'Bowled! {b} chooke, aur {o} nahi chooke!'],
  caught: ['Catch out! {f} ne pakad liya, {b} wapas.', 'Hawa mein gend, aur {f} ne koi galti nahi ki!', 'Catch! {f} gend ke neeche, aur {b} ki paari khatam.'],
  lbw: ['LBW! Umpire ki ungli upar, {b} out.', 'Pad par lagi, zor ki apeel, aur {b} out!'],
  'run out': ['Run out! {f} ka throw tez tha, {b} crease se door.', 'Run out! Run tha hi nahi, {f} ne {b} ko pakad liya.'],
  stumped: ['Stump out! {b} aage nikle aur {f} ne gilliyan bikher di.', 'Stump out! {b} chooke, {f} ne der nahi lagayi.'],
  wide: ['Wide ball. {n} run muft mein.', '{o} ki line bigdi, umpire ne wide diya.', '{b} se kaafi door, wide.'],
  noball: ['No ball! Agli gend par free hit.', '{o} ka pair aage nikla, ab {b} ko free hit!'],
  bye: ['Sab ko chakma, bye ke {n} run.'],
  legbye: ['Pad se lagi, leg bye ke {n} run.'],
};
const HI: Book = {
  '0': ['{o} की कसी हुई गेंद, {b} ने बस रोक लिया।', 'कोई रन नहीं। {o} ने दबाव बना रखा है।', 'डॉट बॉल! {b} को जगह ही नहीं मिली।', 'अच्छी गेंद, {b} ने संभलकर खेला।', 'सीधे फ़ील्डर के हाथ में, कोई रन नहीं।', '{o} ने हाथ खोलने का मौका ही नहीं दिया।', '{b} ने गैप ढूँढा, पर मिला नहीं।'],
  '0 yorker': ['ज़बरदस्त यॉर्कर! {b} ने किसी तरह बचाया।', 'सीधे पैरों पर! {b} ने सही समय पर बल्ला लगा दिया।'],
  '0 short': ['छोटी गेंद, {b} ने नीचे दबा दी।', 'गेंद उछली, {b} ने खुद को बचा लिया।'],
  '1': ['{b} ने {z} की ओर खेला और एक रन ले लिया।', 'खाते में एक रन और।', 'हल्के हाथों से खेला, आराम से एक रन।', '{z} की ओर धकेला, और एक रन पूरा।', 'तेज़ी से भागे, और एक रन चुरा लिया।'],
  '2': ['{z} में खाली जगह मिली, दौड़कर दो रन।', 'तेज़ दौड़, दो रन पक्के।', 'दूसरे रन के लिए पलटे, और पहुँच भी गए।', 'दोनों बल्लेबाज़ों की बढ़िया दौड़, दो रन।'],
  '3': ['सीमा रेखा से ठीक पहले रोका, फिर भी तीन रन।', 'चौका तो बचा लिया, पर तीन रन नहीं बचे।'],
  '4': ['चौका! {b} ने {z} की ओर शानदार शॉट लगाया।', 'चौका! {o} देखते रह गए।', 'चौका! गेंद गोली की तरह {z} की ओर निकली।', 'चौका! फ़ील्डर हिले तक नहीं।', 'चौका! {b} ने सही जगह ढूँढ ली।', 'चौका! {o} से ज़रा सी चूक, {b} ने पूरा फ़ायदा उठाया।', 'चौका! बल्ले से निकली और सीधे सीमा रेखा के पार।'],
  '4 free': ['फ़्री हिट पर चौका! {b} ने मौका नहीं छोड़ा।'],
  '6': ['छक्का! {b} ने गेंद को {r} मीटर दूर भेजा!', 'छक्का! गेंद सीधे दर्शकों के बीच!', 'छक्का! बल्ले से लगते ही पता चल गया था!', 'छक्का! {o} बस ऊपर देखते रह गए!', 'छक्का! {r} मीटर लंबा, गेंद स्टैंड में!'],
  '6 free': ['फ़्री हिट पर छक्का! {b} ने पूरी ताकत लगा दी!'],
  bowled: ['बोल्ड! {o} ने गिल्लियाँ उड़ा दीं, {b} आउट!', 'बोल्ड! {b} चूके, और {o} नहीं चूके!'],
  caught: ['कैच आउट! {f} ने गेंद लपक ली, {b} को लौटना होगा।', 'हवा में गेंद, और {f} ने कोई गलती नहीं की! {b} आउट।', 'कैच! {f} गेंद के नीचे, और {b} की पारी ख़त्म।'],
  lbw: ['एलबीडब्ल्यू! अंपायर की उंगली ऊपर, {b} आउट।', 'पैड पर लगी, ज़ोर की अपील, और {b} आउट!'],
  'run out': ['रन आउट! {f} का तेज़ थ्रो, {b} क्रीज़ से दूर रह गए।', 'रन आउट! रन था ही नहीं, {f} ने {b} को पकड़ लिया।'],
  stumped: ['स्टंप आउट! {f} ने पलक झपकते गिल्लियाँ गिरा दीं।', 'स्टंप आउट! {b} चूके, {f} ने देर नहीं लगाई।'],
  wide: ['वाइड गेंद, {n} रन मुफ़्त में।', '{o} की लाइन बिगड़ी, अंपायर ने वाइड दिया।', '{b} से काफ़ी दूर, वाइड।'],
  noball: ['नो बॉल! अगली गेंद पर फ़्री हिट।', 'नो बॉल! अब {b} को फ़्री हिट मिलेगी।'],
  bye: ['बाई के {n} रन मिल गए।'],
  legbye: ['पैड से लगकर गई, लेग बाई के {n} रन।'],
};
const MR: Book = {
  '0': ['{o} चा अचूक चेंडू, {b} ने फक्त अडवला.', 'धाव नाही. {o} ने दबाव कायम ठेवला आहे.', 'निर्धाव चेंडू! {b} ला जागाच मिळाली नाही.', 'चांगला चेंडू, {b} ने जपून खेळला.', 'थेट क्षेत्ररक्षकाच्या हातात, धाव नाही.', '{o} ची टिच्चून गोलंदाजी, धाव नाही.', '{b} ला मोकळी जागा सापडली नाही.'],
  '0 yorker': ['जबरदस्त यॉर्कर! {b} ने कसाबसा अडवला.', 'थेट पायावर! {b} ने वेळेत बॅट खाली आणली.'],
  '0 short': ['आखूड चेंडू, {b} ने खाली दाबला.', 'चेंडू उसळला, {b} ने स्वतःला वाचवलं.'],
  '1': ['{b} ने {z} कडे खेळून एक धाव घेतली.', 'आणखी एक धाव मिळाली.', 'हलक्या हाताने खेळला, सहज एक धाव.', '{z} कडे ढकलला आणि एक धाव पूर्ण.', 'चपळाईने पळून एक धाव चोरली.'],
  '2': ['{z} मध्ये मोकळी जागा, पळून दोन धावा.', 'जोरदार धाव, दोन धावा नक्की.', 'दुसऱ्या धावेसाठी वळले आणि पोहोचलेही.', 'दोघांची चपळ धावाधाव, दोन धावा.'],
  '3': ['सीमारेषेच्या आधी अडवला, तरी तीन धावा.', 'चौकार वाचवला, पण तीन धावा गेल्याच.'],
  '4': ['चौकार! {b} चा {z} कडे सुंदर फटका.', 'चौकार! {o} फक्त पाहत राहिला.', 'चौकार! चेंडू वेगाने {z} कडे गेला.', 'चौकार! क्षेत्ररक्षक जागचे हललेही नाहीत.', 'चौकार! {b} ने अचूक जागा शोधली.', 'चौकार! {o} ची छोटी चूक, {b} ने पुरेपूर फायदा घेतला.', 'चौकार! चेंडू थेट सीमारेषेपार.'],
  '4 free': ['फ्री हिटवर चौकार! {b} ने संधी सोडली नाही.'],
  '6': ['षटकार! {b} ने चेंडू {r} मीटर लांब पाठवला!', 'षटकार! चेंडू थेट प्रेक्षकांमध्ये!', 'षटकार! बॅटला लागताच कळलं होतं!', 'षटकार! {o} फक्त वर पाहत राहिला!', 'षटकार! तब्बल {r} मीटर!'],
  '6 free': ['फ्री हिटवर षटकार! {b} ने पूर्ण ताकद लावली!'],
  bowled: ['त्रिफळाचीत! {o} ने {b} चा अडथळा दूर केला!', 'त्रिफळाचीत! {b} चा अंदाज चुकला आणि बेल्स उडाल्या!'],
  caught: ['झेलबाद! {f} ने झेल घेतला, {b} माघारी.', 'चेंडू हवेत, आणि {f} ने चूक केली नाही! {b} बाद.', 'झेल! {f} चेंडूखाली, आणि {b} ची खेळी संपली.'],
  lbw: ['पायचीत! पंचांचं बोट वर, {b} बाद.', 'पॅडवर लागला, जोरदार अपील, आणि {b} बाद!'],
  'run out': ['धावबाद! {f} ची वेगवान फेक, {b} क्रीजबाहेर.', 'धावबाद! धाव नव्हतीच, {f} ने {b} ला गाठलं.'],
  stumped: ['यष्टिचीत! {f} ने क्षणात बेल्स उडवल्या.', 'यष्टिचीत! {b} चुकला, {f} ने वेळ दवडला नाही.'],
  wide: ['वाइड चेंडू, {n} अवांतर धावा.', '{o} ची दिशा चुकली, पंचांनी वाइड दिला.', '{b} पासून बराच लांब, वाइड.'],
  noball: ['नो बॉल! पुढच्या चेंडूवर फ्री हिट.', 'नो बॉल! आता {b} ला फ्री हिट मिळणार.'],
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
  const book = BOOKS[lang], key = commentaryKey(b);
  const lines = book[key]!;
  const usable = b.shot ? lines : lines.filter((l) => !/\{[szr]\}/.test(l));
  // A yorker, a short ball or a free hit gets its own words. Not every time, or they would repeat.
  const special = (b.freeHit && book[`${key} free`]) || (b.seq % 3 > 0 && book[`${key} ${b.length}`]);
  const from = special || usable;
  let line = from[b.seq % from.length] ?? lines[0]!;
  const zone = b.shot && zoneOf(b.shot.angle, playerInfo(b.striker)?.hand === 'L');
  if (zone === 'straight' || zone === 'behind') line = line.replace(DIRECTION[lang].around, DIRECTION[lang][zone]);
  const fill: Record<string, string> = {
    b: shortName(b.wicket?.player ?? b.striker, lang), o: shortName(b.bowler, lang),
    f: b.wicket?.fielder ? shortName(b.wicket.fielder, lang) : '',
    s: b.shot?.name ?? '', r: String(b.shot?.distance ?? ''), n: String(b.extras),
    z: zone ? ZONES[zone][lang] : '',
  };
  line = line.replace(/\{(\w)\}/g, (_, k: string) => fill[k] ?? '');
  if (lang === 'en') line = line.replace(/\b([Aa]) (?=[aeiou])/g, '$1n ');
  // A line can open with a place name, which is kept in small letters for use mid-sentence.
  return line.replace(/^[a-z]/, (c) => c.toUpperCase());
}

/** The line to show for a ball in the fan's language. */
export function lineFor(b: Ball, lang: Lang): string {
  if (b.commentary.source === 'ai') {
    const ai = lang === 'en' ? b.commentary.text : b.commentary.i18n?.[lang];
    if (ai) return ai;
  }
  return templateLine(b, lang);
}
