/** Spoken commentary and spoken questions, using what the phone already has built in. */
import type { Lang } from '@shared/types';

const CODES: Record<Lang, string[]> = { en: ['en-IN', 'en-GB', 'en'], hinglish: ['hi-IN', 'en-IN', 'en'], hi: ['hi-IN', 'hi'], mr: ['mr-IN', 'hi-IN', 'hi'] };
export const canSpeak = 'speechSynthesis' in window;

function voiceFor(lang: Lang) {
  const all = speechSynthesis.getVoices();
  for (const c of CODES[lang]) {
    const v = all.find((x) => x.lang.replace('_', '-').toLowerCase().startsWith(c.toLowerCase()));
    if (v) return v;
  }
  return null;
}
export const hasVoice = (lang: Lang) => canSpeak && (speechSynthesis.getVoices().length === 0 || !!voiceFor(lang));

export function speak(text: string, lang: Lang, excited = false) {
  if (!canSpeak) return;
  // Never fall behind the match: the newest ball always wins.
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text), v = voiceFor(lang);
  if (v) u.voice = v;
  u.lang = v?.lang ?? CODES[lang][0]!;
  u.rate = excited ? 1.18 : 1.06;
  u.pitch = excited ? 1.25 : 1;
  speechSynthesis.speak(u);
}
export const hush = () => canSpeak && speechSynthesis.cancel();

const Recogniser = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
export const canListen = !!Recogniser;
export function listen(lang: Lang, on: { text: (t: string, final: boolean) => void; end: (error?: string) => void }) {
  const r = new Recogniser();
  let error: string | undefined;
  r.lang = CODES[lang][0];
  r.interimResults = true;
  r.onresult = (e: any) => { const x = e.results[e.results.length - 1]; on.text(x[0].transcript, x.isFinal); };
  r.onerror = (e: any) => { error = e.error; };
  r.onend = () => on.end(error);
  r.start();
  return () => r.stop();
}
