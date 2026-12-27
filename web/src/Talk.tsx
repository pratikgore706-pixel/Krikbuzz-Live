/** Fan chat, with the match running through it. */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api } from './api';
import { addChat, get, loadChat, set, useShown, withUser } from './store';
import { BallMark, Avatar, Icon, clock } from './bits';
import { lineFor } from '@shared/commentary';
import { TEAMS } from '@shared/teams';
import type { Ball } from '@shared/types';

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
