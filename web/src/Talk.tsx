/** The two conversations: with other fans, and with the match itself. */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from './api';
import { addChat, askMatch, get, loadChat, openSheet, set, toast, useStore, withUser, type Fact, type QA } from './store';
import { Avatar, Icon, clock } from './bits';
import { canListen, hush, listen, speak } from './voice';

export function ChatTab() {
  const { chat, chatState, user, viewers, conn } = useStore();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null), stick = useRef(true), input = useRef<HTMLInputElement>(null);
  useEffect(() => { void loadChat(); set({ unread: 0 }); }, []);
  useEffect(() => { if (stick.current) box.current?.scrollTo({ top: box.current.scrollHeight }); }, [chat.length, chatState, error]);
  const send = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    withUser('Log in to chat with other fans.', async () => {
      setBusy(true);
      setError(null);
      try {
        const { message } = await api(`/matches/${get().matchId}/chat`, { text: t });
        stick.current = true;
        addChat(message);
        setText('');
      } catch (err: any) { setError(err.message); } finally { setBusy(false); input.current?.focus(); }
    });
  };
  return (
    <div className="talk">
      <header className="panel-head"><h2>Fan chat</h2><p>Everyone watching this match can read and reply.</p></header>
      <div className="log" ref={box} role="log" aria-label="Fan chat" tabIndex={0} onScroll={(e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }}>
        {chatState === 'loading' && <div className="skel lines" aria-label="Loading chat" />}
        {chatState === 'error' && <p className="empty">Chat could not load. <button className="link" onClick={loadChat}>Try again</button></p>}
        {chatState === 'ready' && !chat.length && <p className="empty">{viewers > 1 ? `${viewers} fans are watching and nobody has spoken.` : 'No messages yet.'} Say what you think of this over.</p>}
        {chat.map((m, i) => {
          const mine = m.userId === user?.id, joined = chat[i - 1]?.userId === m.userId && m.ts - chat[i - 1]!.ts < 120_000;
          return (
            <div key={m.id} className={`msg ${mine ? 'mine' : ''} ${joined ? 'joined' : ''}`}>
              {!joined && !mine && <p className="by"><Avatar id={m.userId} name={m.name} size={24} />{m.name}<time>{clock(m.ts)}</time></p>}
              <p className="tx">{m.text}</p>
            </div>
          );
        })}
      </div>
      <form className="composer" onSubmit={send}>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="quick" aria-label="Quick reactions">{['👏 Shot!', '🔥🔥🔥', 'Howzat!', 'Kya ball hai!', 'Come on!'].map((q) => <button type="button" key={q} onClick={() => { setText(q); input.current?.focus(); }}>{q}</button>)}</div>
        <div className="field"><input ref={input} value={text} maxLength={300} onChange={(e) => { setText(e.target.value); setError(null); }} placeholder={user ? 'Message the crowd' : 'Log in to join the chat'} aria-label="Message" /><button className="icon solid" disabled={busy || !text.trim() || conn === 'tunnel'} aria-label="Send message"><Icon name="send" /></button></div>
      </form>
    </div>
  );
}

const IDEAS = ['Who is the top scorer?', 'Who is likely to win?', 'How many runs in the last 5 overs?', 'Who hit the first six?', 'Sabse zyada run kisne banaye?'];
/** Only once both teams have batted, or there is nothing to compare. */
const BOTH_BATTED = 'Which team batted better in the powerplay?';

export function AskTab() {
  const { qa, lang, voice, conn, at, balls } = useStore(), back = at == null ? null : balls.find((b) => b.seq === at);
  const ideas = (back ?? balls.at(-1))?.innings === 2 ? [BOTH_BATTED, ...IDEAS.slice(0, 4)] : IDEAS;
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
