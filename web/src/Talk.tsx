/** The two conversations: with other fans, and with the match itself. */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api } from './api';
import { addChat, askMatch, get, loadChat, openSheet, set, toast, useShown, useStore, withUser, type Fact, type QA } from './store';
import { BallMark, Avatar, Icon, clock } from './bits';
import { insights } from '@shared/insights';
import { lineFor } from '@shared/commentary';
import { TEAMS } from '@shared/teams';
import type { Ball } from '@shared/types';
import { canListen, hush, listen, speak } from './voice';

export function ChatTab() {
  const { chat, chatState, user, viewers, conn, balls, lang } = useShown();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const going = useRef(''); // the message on its way, so a double tap sends it once
  const box = useRef<HTMLDivElement>(null), stick = useRef(true), input = useRef<HTMLInputElement>(null);
  useEffect(() => { void loadChat(); set({ unread: 0 }); }, []);
  // The match runs through the chat: every six and wicket lands between the messages, at the moment it happened.
  const big = useMemo(() => balls.filter((b) => b.wicket || b.runsBat === 6).slice(-6), [balls]);
  const flow = useMemo(() => [...chat.map((m, i) => ({ ts: m.ts, m, prev: chat[i - 1], b: null })), ...big.map((b) => ({ ts: b.ts, m: null, prev: undefined, b }))].sort((x, y) => x.ts - y.ts), [chat, big]);
  useEffect(() => { if (stick.current) box.current?.scrollTo({ top: box.current.scrollHeight }); }, [flow.length, chatState, error]);
  const send = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || going.current === t) return;
    withUser('Log in to chat with other fans.', async () => {
      going.current = t;
      setError(null);
      try {
        const { message } = await api(`/matches/${get().matchId}/chat`, { text: t });
        stick.current = true;
        addChat(message);
        setText((now) => (now.trim() === t ? '' : now)); // a fast typist may be on the next one already
      } catch (err: any) { setError(err.message); } finally { if (going.current === t) going.current = ''; input.current?.focus(); }
    });
  };
  return (
    <div className="talk">
      <header className="panel-head"><h2>Fan chat</h2><p>Everyone watching this match can read and reply.</p></header>
      <div className="log" ref={box} role="log" aria-label="Fan chat" tabIndex={0} onScroll={(e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }}>
        {chatState === 'loading' && <div className="skel lines" aria-label="Loading chat" />}
        {chatState === 'error' && <p className="empty">Chat could not load. <button className="link" onClick={loadChat}>Try again</button></p>}
        {chatState === 'ready' && flow.map(({ m, b, prev }, i) => {
          if (b) return <Happened key={`b${b.seq}`} b={b} text={lineFor(b, lang)} />;
          const mine = m.userId === user?.id, joined = flow[i - 1]?.m === prev && prev?.userId === m.userId && m.ts - prev.ts < 120_000;
          return (
            <div key={m.id} className={`msg ${mine ? 'mine' : ''} ${joined ? 'joined' : ''}`}>
              {!joined && !mine && <p className="by"><Avatar id={m.userId} name={m.name} size={24} />{m.name}<time>{clock(m.ts)}</time></p>}
              <p className="tx">{m.text}</p>
            </div>
          );
        })}
        {chatState === 'ready' && !chat.length && <p className="empty">{viewers > 1 ? `${viewers} fans are watching and nobody has spoken.` : 'No messages yet.'} Say what you think of this over.</p>}
      </div>
      <form className="composer" onSubmit={send}>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="quick" aria-label="Quick reactions">{['👏 Shot!', '🔥🔥🔥', 'Howzat!', 'Kya ball hai!', 'Come on!'].map((q) => <button type="button" key={q} onClick={() => { setText(q); input.current?.focus(); }}>{q}</button>)}</div>
        <div className="field"><input ref={input} value={text} maxLength={300} onChange={(e) => { setText(e.target.value); setError(null); }} placeholder={user ? 'Message the crowd' : 'Log in to join the chat'} aria-label="Message" /><button className="icon solid" disabled={!text.trim() || conn === 'tunnel'} aria-label="Send message"><Icon name="send" /></button></div>
      </form>
    </div>
  );
}

const Happened = ({ b, text }: { b: Ball; text: string }) => (
  <p className={`happened ${b.wicket ? 'wicket' : 'six'}`}><BallMark ball={b} /><span>{text}<small lang="en">Over {b.over - 1}.{b.ball}, {TEAMS[b.battingTeam].city} {b.score.runs}/{b.score.wickets}</small></span></p>
);

const IDEAS = ['Who is the top scorer?', 'Who is likely to win?', 'How many runs in the last 5 overs?', 'Who hit the first six?', 'Sabse zyada run kisne banaye?'];
/** Only once both teams have batted, or there is nothing to compare. */
const BOTH_BATTED = 'Which team batted better in the powerplay?';

export function AskTab() {
  const { qa, lang, voice, conn, at, balls } = useStore(), shown = useShown(), back = at == null ? null : balls.find((b) => b.seq === at);
  const ideas = (back ?? balls.at(-1))?.innings === 2 ? [BOTH_BATTED, ...IDEAS.slice(0, 4)] : IDEAS;
  // What is worth asking changes with the match, so the first few come from what is happening in it.
  const now = useMemo(() => (shown.game ? insights(shown.game, shown.balls).slice(0, 3).filter((x, i, all) => !ideas.includes(x.ask) && all.findIndex((y) => y.ask === x.ask) === i) : []), [shown.game, shown.balls.length]);
  const [text, setText] = useState('');
  const [hearing, setHearing] = useState(false);
  const stop = useRef<(() => void) | null>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (qa.length) box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }); }, [qa]);
  useEffect(() => () => stop.current?.(), []);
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
    <div className="talk ask">
      <div className="log" ref={box} role="log" aria-label="Questions and answers" tabIndex={0}>
        {!qa.length && (
          <div className="intro">
            <h2>{back ? `Ask about over ${back.over - 1}.${back.ball}` : 'Ask about this match'}</h2>
            <p>{back && 'You have rewound the match, so answers are as they stood at that ball. '}Type a question, or say it. Tap any number in the answer to see the balls it was counted from.</p>
            {now.length > 0 && <><h3>Right now</h3><ul className="starters hot">{now.map((x) => <li key={x.id}><button onClick={() => go(x.ask)}><span><small>{x.title}</small>{x.ask}</span><Icon name="send" size={16} /></button></li>)}</ul></>}
            <h3>Any time</h3>
            <ul className="starters">{ideas.map((q) => <li key={q}><button onClick={() => go(q)}>{q}<Icon name="send" size={16} /></button></li>)}</ul>
          </div>
        )}
        {qa.map((x) => <Answer key={x.id} x={x} />)}
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void go(text); }}>
        {qa.length > 0 && <div className="quick" aria-label="Example questions">{ideas.map((q) => <button type="button" key={q} onClick={() => go(q)}>{q}</button>)}</div>}
        <div className="field">
          <input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder={hearing ? 'Listening…' : back ? `Ask as of over ${back.over - 1}.${back.ball}` : 'Ask about this match'} aria-label="Question" />
          {canListen && <button type="button" className={`icon ${hearing ? 'hot' : ''}`} onClick={talk} aria-pressed={hearing} aria-label={hearing ? 'Stop listening' : 'Ask by voice'}><Icon name="mic" /></button>}
          <button className="icon solid" disabled={!text.trim() || conn === 'tunnel'} aria-label="Ask"><Icon name="send" /></button>
        </div>
      </form>
    </div>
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

function Answer({ x }: { x: QA }) {
  return (
    <div className="qa">
      <p className="you">{x.q}</p>
      {x.error ? <p className="ans err" role="alert">{x.error}</p> : !x.a ? <p className="ans wait" aria-label="Counting"><i /><i /><i /></p> : (
        <div className={`ans ${x.answered ? '' : 'no'}`}>
          <p>{withProof(x.a, x.proof ?? []).map((p, i) => (typeof p === 'string' ? p : (
            <button key={i} className="num" onClick={() => openSheet({ kind: 'proof', title: p.label, value: p.value, how: x.how, seqs: p.seqs })} aria-label={`${p.value}, ${p.label}. Show the balls`}>{p.value}</button>
          )))}</p>
          {x.when && <small className="when">{x.when}</small>}
          {x.answered && x.how && <small>{x.how} {x.source === 'ai' ? 'Worded by AI, numbers checked.' : ''}</small>}
        </div>
      )}
    </div>
  );
}
