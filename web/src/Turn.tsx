/** The fan's turn with the bat, on the same ground, against the over that was just bowled. */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { TEAMS, surname } from '@shared/teams';
import { PERFECT, feedOf, lastOver, strike, wordFor, type Side } from '@shared/turn';
import type { Ball } from '@shared/types';
import type { Ground } from './scene';
import { get, isWide, set, useStore } from './store';
import { BallMark, Icon, ballWords } from './bits';
import { ballSound } from './sound';

/** Opens the turn, if an over has been bowled and the ground can be drawn. */
export function startTurn() {
  const { game, balls, big } = get(), turn = game && lastOver(game, balls);
  if (!turn) return;
  before = big;
  set({ turn, big: true, shots: null, at: null, ...(isWide() ? {} : { tab: 'live' as const }) });
  scrollTo({ top: 0, behavior: 'smooth' });
}
let before = false;
const endTurn = () => set({ turn: null, big: before });
export const useCanBat = () => useStore((s) => !!s.game && s.at == null && s.conn === 'live' && s.game.innings.some((i) => i.overs.some((o) => o.legal >= 6)));

const KEYS: Record<string, Side> = { ArrowLeft: 'left', ArrowUp: 'straight', ' ': 'straight', ArrowRight: 'right' };
export function TurnOverlay({ ground }: { ground: RefObject<Ground | null> }) {
  const turn = useStore((s) => s.turn)!;
  const [phase, setPhase] = useState<'ready' | 'ball' | 'after' | 'done'>('ready');
  const [log, setLog] = useState<{ ball: Ball; word: string }[]>([]);
  const side = useRef<Side>('straight'), ring = useRef<HTMLDivElement>(null), timer = useRef(0), box = useRef<HTMLDivElement>(null);
  const runs = log.reduce((n, x) => n + x.ball.runsBat, 0), out = log.some((x) => x.ball.wicket), name = surname(turn.bowler);

  useEffect(() => {
    ground.current?.setFacing(true);
    box.current?.querySelector('button')?.focus({ preventScroll: true });
    return () => { clearTimeout(timer.current); ground.current?.setFacing(false); };
  }, []);

  const bowl = (n: number) => {
    const b = turn.balls[n]!, fed = feedOf(b);
    side.current = 'straight';
    setPhase('ball');
    ground.current?.feed(fed, (left) => {
      const r = ring.current, at = ground.current?.spot(fed.line);
      if (!r || !at) return;
      r.style.left = `${at.x}%`; r.style.top = `${at.y}%`;
      r.style.setProperty('--open', String(1 + Math.max(0, left) * 3.2));
      r.style.opacity = left < fed.seconds && left > -0.2 ? '1' : '0';
      r.classList.toggle('now', Math.abs(left) <= PERFECT + 0.03);
    }, (off) => {
      const ball = strike(b, off, side.current);
      setLog((l) => [...l, { ball, word: ball.wicket && off == null ? 'You left a straight one' : wordFor(off) }]);
      setPhase('after');
      if (ring.current) ring.current.style.opacity = '0';
      navigator.vibrate?.(ball.runsBat >= 4 ? [20, 30, 40] : 15);
      if (get().sound) ballSound(ball);
      timer.current = window.setTimeout(() => (ball.wicket || n === 5 ? setPhase('done') : bowl(n + 1)), ball.runsBat >= 4 || ball.wicket ? 2900 : 2100);
      return ball;
    });
  };
  const start = () => { setLog([]); bowl(0); };
  const swing = (s: Side) => { side.current = s; ground.current?.swing(); };
  useEffect(() => {
    const f = (e: KeyboardEvent) => { const s = KEYS[e.key]; if (e.key === 'Escape') endTurn(); else if (s && phase === 'ball') { e.preventDefault(); swing(s); } };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [phase]);

  const last = log.at(-1), real = turn.real;
  const verdict = runs > real.runs ? `You beat them. ${TEAMS[turn.batting].city} made ${real.runs} off the same six balls.` : runs === real.runs ? `Level. ${TEAMS[turn.batting].city} also made ${real.runs} off these six balls.` : `${TEAMS[turn.batting].city} made ${real.runs}${real.out ? ' and lost a wicket' : ''} off the same six balls.`;
  return (
    <div className="turn" ref={box} role="group" aria-label="Your turn to bat" onPointerDown={(e) => {
      if (phase !== 'ball' || (e.target as HTMLElement).closest('button')) return;
      const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
      swing(x < 0.36 ? 'left' : x > 0.64 ? 'right' : 'straight');
    }}>
      <div className="turn-top"><p><b>{runs}{out ? ' and out' : ''}</b><span className="marks">{turn.balls.map((b, i) => log[i] ? <BallMark key={b.seq} ball={log[i].ball} /> : <i key={b.seq} className="mark empty" />)}</span></p><button className="glass" onClick={endTurn}><Icon name="close" size={18} />Stop</button></div>
      {(phase === 'ball' || phase === 'after') && <div className="ring" ref={ring} aria-hidden="true"><i /><u /></div>}
      {phase === 'ball' && <p className="turn-hint" aria-hidden="true"><span>Left</span><span>Straight</span><span>Right</span></p>}
      {phase === 'after' && last && <p className={`turn-word ${last.ball.wicket ? 'out' : last.ball.runsBat === 6 ? 'six' : last.ball.runsBat === 4 ? 'four' : ''}`} role="status"><b>{last.ball.wicket ? 'Bowled!' : last.ball.runsBat === 6 ? 'Six!' : last.ball.runsBat === 4 ? 'Four!' : last.ball.runsBat ? `${last.ball.runsBat} run${last.ball.runsBat > 1 ? 's' : ''}` : 'Missed it'}</b><span>{last.word}</span></p>}
      {phase === 'ready' && <div className="turn-card">
        <h2>Face {name} yourself</h2>
        <p>These are the six balls {name} really bowled in over {turn.over}. {TEAMS[turn.batting].city} made {real.runs}. Can you do better?</p>
        <p><b>Tap when the ring closes on the ball.</b> Tap the left, the middle or the right of the ground to choose where it goes.</p>
        <button className="primary" onClick={start}>I'm ready</button>
      </div>}
      {phase === 'done' && <div className="turn-card" role="status">
        <h2>{runs} run{runs === 1 ? '' : 's'}{out ? ', and out' : ''}</h2>
        <p>{verdict}</p>
        <p className="sr">{log.map((x) => ballWords(x.ball)).join(', ')}</p>
        <div className="two"><button className="primary" onClick={start}>Bat again</button><button className="second" onClick={endTurn}>Back to the match</button></div>
      </div>}
    </div>
  );
}

/** The way in from the match screen on a phone, where the ground has no room for another button. */
export function TurnCard() {
  const game = useStore((s) => s.game), can = useCanBat(), balls = useStore((s) => s.balls);
  const t = can && game ? lastOver(game, balls) : null;
  if (!t || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return <button className="nudge" onClick={startTurn}><Icon name="bat" size={26} /><span><b>Face {surname(t.bowler)} yourself</b><small>The same six balls {TEAMS[t.batting].city} just made {t.real.runs} off. Can you beat that?</small></span><Icon name="next" size={18} /></button>;
}
