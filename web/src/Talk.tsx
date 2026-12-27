/** Fan chat, with the match running through it. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api } from './api';
import { addChat, get, loadChat, loadEarlierChat, set, useShown, withUser } from './store';
import { BallMark, Avatar, Icon, clock } from './bits';
import { ChatSkeleton } from './skeleton';
import { lineFor } from '@shared/commentary';
import { TEAMS } from '@shared/teams';
import type { Ball } from '@shared/types';

export default function ChatTab() {
  const { chat, chatState, chatMore, user, viewers, conn, balls, lang } = useShown();
  const [text, setText] = useState('');
  const [error, setError] = useState<{ text: string; code?: string; said?: string } | null>(null);
  const [sent, setSent] = useState<number[]>([]), [now, setNow] = useState(Date.now());
  // Five messages every ten seconds. The dots show how many are left, so nobody runs into the limit by surprise.
  const [until, setUntil] = useState(0), used = sent.filter((t) => now - t < 10_000).length, wait = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => { if (!used && !wait) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, [used, wait]);
  const going = useRef(''); // the message on its way, so a double tap sends it once
  const box = useRef<HTMLDivElement>(null), stick = useRef(true), input = useRef<HTMLInputElement>(null);
  useEffect(() => { void loadChat(); set({ unread: 0 }); }, []);
  // The match runs through the chat: every six and wicket lands between the messages, at the moment it happened.
  const big = useMemo(() => balls.filter((b) => b.wicket || b.runsBat === 6).slice(-6), [balls]);
  const flow = useMemo(() => [...chat.map((m, i) => ({ ts: m.ts, m, prev: chat[i - 1], b: null })), ...big.map((b) => ({ ts: b.ts, m: null, prev: undefined, b }))].sort((x, y) => x.ts - y.ts), [chat, big]);
  // Older messages arrive above. What the fan was reading stays where it was.
  const oldest = chat[0]?.id, tall = useRef({ oldest, height: 0 });
  useLayoutEffect(() => {
    const b = box.current;
    if (b && tall.current.oldest !== oldest && tall.current.oldest && !stick.current) b.scrollTop += b.scrollHeight - tall.current.height;
    if (b) tall.current = { oldest, height: b.scrollHeight };
  }, [flow.length, chatState]);
  useEffect(() => { if (stick.current) box.current?.scrollTo({ top: box.current.scrollHeight }); }, [flow.length, chatState, error]);
  const send = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || going.current === t || wait) return;
    withUser('Log in to chat with other fans.', async () => {
      going.current = t;
      setError(null);
      try {
        const { message } = await api(`/matches/${get().matchId}/chat`, { text: t });
        stick.current = true;
        setNow(Date.now());
        setSent((l) => [...l.slice(-9), Date.now()]);
        addChat(message);
        setText((now) => (now.trim() === t ? '' : now)); // a fast typist may be on the next one already
      } catch (err: any) {
        if (err.code === 'too_fast') { setNow(Date.now()); setUntil(Date.now() + err.waitMs); } else setError({ text: err.message, code: err.code, said: t });
        if (err.code === 'blocked') setText('');
      } finally { if (going.current === t) going.current = ''; input.current?.focus(); }
    });
  };
  return (
    <div className="talk">
      <header className="chat-head"><div><h2>Fan chat</h2><p><i className="pulse live" />{viewers.toLocaleString('en-IN')} {viewers === 1 ? 'fan' : 'fans'} watching now</p></div><p className="safe"><Icon name="shield" size={18} />AI keeps it clean</p></header>
      <div className="log" ref={box} role="log" aria-label="Fan chat" tabIndex={0} onScroll={(e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; if (b.scrollTop < 160) void loadEarlierChat(); }}>
        {chatState === 'loading' && <ChatSkeleton />}
        {chatState === 'error' && <p className="empty">Chat could not load. <button className="link" onClick={loadChat}>Try again</button></p>}
        {chatState === 'ready' && chatMore && <button className="quiet older" onClick={() => void loadEarlierChat()}>Show earlier messages</button>}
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
        {chatState === 'ready' && !chat.length && <p className="first-word"><Icon name="chat" size={20} />Be the first to say something. What did you think of that over?</p>}
      </div>
      <form className="composer" onSubmit={send}>
        {error && (error.code === 'blocked' || error.code === 'not_checked' ? <div className="held" role="alert"><Icon name="shield" size={24} /><p><b>{error.code === 'blocked' ? 'Not sent' : 'Not checked yet'}</b>{error.text}</p><button type="button" className="icon" aria-label="Close" onClick={() => setError(null)}><Icon name="close" size={17} /></button></div> : <p className="err" role="alert">{error.text}</p>)}
        {wait > 0 && <p className="slow" role="status"><span>Easy! You can send again in <b>{wait}</b> second{wait === 1 ? '' : 's'}.</span><i style={{ animationDuration: `${wait}s` }} key={until} /></p>}
        <div className="quick" aria-label="Quick reactions">{['👏 Shot!', '🔥🔥🔥', 'Howzat!', 'Kya ball hai!', 'Come on!'].map((q) => <button type="button" key={q} onClick={() => { setText(q); input.current?.focus(); }}>{q}</button>)}</div>
        <div className="field"><input ref={input} value={text} maxLength={300} onChange={(e) => { setText(e.target.value); setError(null); }} placeholder={user ? 'Message the crowd' : 'Log in to join the chat'} aria-label="Message" /><button className="icon solid" disabled={!text.trim() || conn === 'tunnel' || wait > 0} aria-label="Send message"><Icon name="send" /></button></div>
        <p className="left"><span aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <i key={i} className={i < 5 - used && !wait ? 'on' : ''} />)}</span>{used > 1 || wait ? `${wait ? 0 : Math.max(0, 5 - used)} left for now` : 'Up to 5 messages every 10 seconds'}</p>
      </form>
    </div>
  );
}

const Happened = ({ b, text }: { b: Ball; text: string }) => (
  <p className={`happened ${b.wicket ? 'wicket' : 'six'}`}><BallMark ball={b} /><span>{text}<small lang="en">Over {b.over - 1}.{b.ball}, {TEAMS[b.battingTeam].city} {b.score.runs}/{b.score.wickets}</small></span></p>
);
