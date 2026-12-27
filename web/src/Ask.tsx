/** Ask AI: a small round button over the match, and the conversation it opens. The match stays in view and carries on. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { insights } from '@shared/insights';
import type { Ball } from '@shared/types';
import { askMatch, isWide, openSheet, set, toast, useShown, useStore, type Fact, type QA } from './store';
import { ballsOf } from './Scorecard';
import { BallMark, Icon } from './bits';
import { canListen, hush, listen, speak } from './voice';

const IDEAS = ['Who is the top scorer?', 'Who is likely to win?', 'How many runs in the last 5 overs?', 'Who hit the first six?', 'Sabse zyada run kisne banaye?'];
/** Only once both teams have batted, or there is nothing to compare. */
const BOTH_BATTED = 'Which team batted better in the powerplay?';

/** Opens the conversation, with a question already asked if there is one. */
export const askNow = (q?: string) => { set({ asking: true }); if (q) void askMatch(q); };

/** The assistant's face: a cricket ball with a spark. */
export const Spark = ({ size = 26 }: { size?: number }) => (
  <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className="spark"><path d="M14 4.500c1 6.800 3.700 9.500 10.500 10.500C17.700 16 15 18.700 14 25.500 13 18.700 10.300 16 3.500 15 10.300 14 13 11.300 14 4.500z" /><path d="M24.500 19.500c.45 3 1.600 4.200 4.500 4.500-2.900.4-4.050 1.600-4.500 4.500-.45-2.900-1.600-4.100-4.500-4.500 2.900-.3 4.050-1.500 4.500-4.500z" /></svg>
);

export function AskAi() {
  const { asking, turn, conn, tab } = useStore();
  if (turn) return null;
  return asking ? <Window /> : (
    <button className={`ask-fab on-${tab}`} onClick={() => askNow()} disabled={conn === 'tunnel'} aria-haspopup="dialog"><Spark /><span>Ask AI</span></button>
  );
}

function Window() {
  const { qa, lang, voice, conn, at, balls } = useStore(), shown = useShown(), back = at == null ? null : balls.find((b) => b.seq === at);
  const ideas = (back ?? balls.at(-1))?.innings === 2 ? [BOTH_BATTED, ...IDEAS.slice(0, 4)] : IDEAS;
  // What is worth asking changes with the match, so the first few come from what is happening in it.
  const now = useMemo(() => (shown.game ? insights(shown.game, shown.balls).slice(0, 3).filter((x, i, all) => !ideas.includes(x.ask) && all.findIndex((y) => y.ask === x.ask) === i).slice(0, 2) : []), [shown.game, shown.balls.length]);
  const [text, setText] = useState('');
  const [hearing, setHearing] = useState(false);
  const stop = useRef<(() => void) | null>(null), box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const close = () => { set({ asking: false }); setTimeout(() => document.querySelector<HTMLElement>('.ask-fab')?.focus({ preventScroll: true })); };
  useEffect(() => { if (qa.length) box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }); }, [qa]);
  useEffect(() => {
    if (isWide()) input.current?.focus({ preventScroll: true }); // on a phone the keyboard would cover the ideas
    return () => stop.current?.();
  }, []);
  const go = async (q: string, aloud = false) => {
    const t = q.trim();
    if (!t) return;
    setText('');
    const a = await askMatch(t);
    if (a && (aloud || voice)) speak(a, lang);
  };
  const talk = () => {
    if (hearing) return stop.current?.();
    hush();
    setHearing(true);
    let done = '';
    stop.current = listen(lang, {
      text: (t, final) => { setText(t); if (final) done = t; },
      end: (e) => {
        setHearing(false);
        if (e === 'not-allowed') toast('Allow the microphone in your browser settings to ask by voice.', 'bad');
        else if (done) void go(done, true);
      },
    });
  };
  return (
    <section className="ask-win" role="dialog" aria-label="Ask AI about this match" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <div className="ask-top">
        <i className="face"><Spark size={24} /></i>
        <div><h2>Ask AI</h2><p>{back ? `As it was at over ${back.over - 1}.${back.ball}` : 'Answers counted from the balls'}</p></div>
        <button className="btn shut" onClick={close}><Icon name="close" size={18} />Close</button>
      </div>
      <div className="log" ref={box} role="log" aria-label="Questions and answers" tabIndex={0}>
        <div className="ans hello"><p>Hello! Ask me anything about this match{back ? ', as it stood at the ball you went back to' : ''}. I only answer from the balls that were bowled.</p></div>
        {!qa.length && (
          <ul className="starters">
            {now.map((x) => <li key={x.id} className="hot"><button onClick={() => go(x.ask)}><span><small>{x.title}</small>{x.ask}</span><Icon name="send" size={16} /></button></li>)}
            {ideas.slice(0, now.length ? 4 : 5).map((q) => <li key={q}><button onClick={() => go(q)}>{q}<Icon name="send" size={16} /></button></li>)}
          </ul>
        )}
        {qa.map((x, i) => <Answer key={x.id} x={x} last={i === qa.length - 1} go={go} />)}
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void go(text); }}>
        <div className="field">
          <input ref={input} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder={hearing ? 'Listening…' : 'Type a question'} aria-label="Question" enterKeyHint="send" autoComplete="off" />
          {canListen && <button type="button" className={`icon ${hearing ? 'hot' : ''}`} onClick={talk} aria-pressed={hearing} aria-label={hearing ? 'Stop listening' : 'Ask by voice'}><Icon name="mic" /></button>}
          <button className="icon solid" disabled={!text.trim() || conn === 'tunnel'} aria-label="Ask"><Icon name="send" /></button>
        </div>
      </form>
    </section>
  );
}

/** Splits the answer so each number that has proof becomes a button. */
export function withProof(text: string, proof: Fact[]): (string | Fact)[] {
  const pool = [...proof], out: (string | Fact)[] = [];
  let at = 0;
  for (const m of text.matchAll(/\d+(?:\.\d+)?/g)) {
    // Prefer an unused fact with this value, so "4 fours and 4 sixes" points at two different sets of balls.
    const i = pool.findIndex((f) => f.value === m[0] && f.seqs.length);
    const f = i >= 0 ? pool.splice(i, 1)[0]! : proof.find((p) => p.value === m[0] && p.seqs.length);
    if (!f) continue;
    out.push(text.slice(at, m.index), f);
    at = m.index + m[0].length;
  }
  out.push(text.slice(at));
  return out;
}

function Answer({ x, last, go }: { x: QA; last: boolean; go: (q: string) => void }) {
  const { balls } = useStore(), facts = x.proof ?? [];
  // The balls behind the answer, laid out under it, so the proof is seen without asking for it.
  const main = facts.reduce<Fact | null>((a, f) => (f.seqs.length > (a?.seqs.length ?? 0) ? f : a), null);
  const behind = useMemo<Ball[]>(() => (main ? ballsOf(balls, main.seqs) : []), [x.id, main?.seqs.length]);
  const open = (f: Fact) => openSheet({ kind: 'proof', title: f.label, value: f.value, how: x.how, seqs: f.seqs });
  return (
    <div className="qa">
      <p className="you">{x.q}</p>
      {x.error ? <p className="ans err" role="alert">{x.error}</p> : !x.a ? <p className="ans wait" aria-label="Counting"><i /><i /><i /></p> : (
        <div className={`ans ${x.answered ? '' : 'no'}`}>
          <p>{withProof(x.a, facts).map((p, i) => (typeof p === 'string' ? p : (
            <button key={i} className="num" onClick={() => open(p)} aria-label={`${p.value}, ${p.label}. Show the balls`}>{p.value}</button>
          )))}</p>
          {x.when && <small className="when">{x.when}</small>}
          {main && behind.length > 0 && (
            <button className="behind" onClick={() => open(main)} aria-label={`Counted from ${main.seqs.length} balls. Show them`}>
              <span aria-hidden="true">{behind.slice(-9).map((b) => <BallMark key={b.seq} ball={b} />)}</span>
              <small>Counted from {main.seqs.length} ball{main.seqs.length === 1 ? '' : 's'}{x.source === 'ai' ? ', worded by AI' : ''}. <u>See them</u></small>
            </button>
          )}
        </div>
      )}
      {last && !!x.ideas?.length && <div className="more-ideas" role="group" aria-label="Try one of these">{x.ideas.map((q) => <button key={q} onClick={() => go(q)}>{q}</button>)}</div>}
    </div>
  );
}
