/**
 * The guided tour. It points at one part of the screen at a time and says what it is for.
 * The page underneath is never blocked: the match goes on, and what it points at can really be pressed.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { get, isPast, isWide, markToured, onReplay, set, useStore } from './store';
import { Icon } from './bits';
import './tour.css';

type S = ReturnType<typeof get>;
interface Step { at: string; title: string; text: string; /** Something to press, and how to tell that it was pressed. */ go?: { say: string; done: (now: S, replays: number) => boolean } }
const LIVE: Step[] = [
  { at: '.stage', title: 'This is the live match', text: 'Every ball is played out here from its real line, speed and distance. Five short stops show you the rest, and you can leave at any time.', go: { say: 'Press Replay to see the last ball again.', done: (_, replays) => replays > 0 } },
  { at: '.scoreboard', title: 'The score', text: 'Who is batting, who is bowling, and every ball of this over. Press a name to see how that player is doing.' },
  { at: '.quick-call', title: 'Call the next over', text: 'Guess how many runs it brings: 10 points if you are right, 3 if you are close. You can play as a guest.' },
  { at: '.sections', title: 'The rest of the match', text: 'Insights, the scorecard, predictions and the fan chat are always one press away.', go: { say: 'Press Insights to see what matters right now.', done: (s) => s.tab === 'insights' } },
  { at: '.ask-fab', title: 'Ask AI', text: 'Ask anything about this match. Every number is counted from the balls, and you can see which ones. Guide, at the top or in settings, shows you this again.' },
];
/** A finished match has nothing to predict or chat about, but it can be played again. */
const PAST: Step[] = [
  { at: '.lookback', title: 'This match is over', text: 'You can still watch all of it. Play it from the first ball, with the result hidden until you get there, or see only the sixes and wickets.' },
  { at: '.sections', title: 'How it was won', text: 'The scorecard has every player. Insights has the balls that turned the match.', go: { say: 'Press Scorecard.', done: (s) => s.tab === 'card' } },
  { at: '.ask-fab', title: 'Ask about it', text: 'Who top scored? Which over cost the most? Answers are counted from the balls of this match.' },
];

export default function Tour() {
  const step = useStore((s) => s.tour), state = useStore();
  const [box, setBox] = useState<DOMRect | null>(null), [tried, setTried] = useState(-1);
  const STEPS = isPast(state.matchId) ? PAST : LIVE, card = useRef<HTMLDivElement>(null), replays = useRef(0), way = useRef(1), s = step == null ? null : STEPS[step];
  useEffect(() => onReplay(() => { replays.current++; }), []);
  const move = (by: number) => { way.current = by; set({ tour: step! + by }); };
  const end = () => { markToured(); set({ tour: null }); if (!isWide()) scrollTo({ top: 0 }); };
  useLayoutEffect(() => {
    if (location.hash === '#tour') history.replaceState(null, '', location.pathname);
    if (!s) return;
    if (get().tab !== 'live' || get().asking || get().sheet) set({ tab: 'live', asking: false, sheet: null });
    replays.current = 0;
    if (!s.at) { setBox(null); card.current?.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions); return; }
    const el = () => document.querySelector(s.at);
    // The tab may have only just changed, so look again once it has been drawn.
    const start = requestAnimationFrame(() => {
      if (!el()) { const to = step! + way.current; set({ tour: STEPS[to] ? to : null }); return; }
      const low = ['.feed', '.quick-call', '.lookback'].includes(s.at);
      if (low) { const r = el()!.getBoundingClientRect(); if (isWide()) document.querySelector('#content')?.scrollBy({ top: r.top - 90 }); else scrollBy({ top: r.top - (s.at === '.feed' ? innerHeight * 0.46 : innerHeight * 0.5) }); }
      else if (isWide()) document.querySelector('#content')?.scrollTo(0, 0); else scrollTo(0, 0);
      see();
      card.current?.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    });
    // The page keeps moving under a live match, so keep measuring.
    const see = () => setBox((old) => { const b = el()?.getBoundingClientRect() ?? null; return old && b && old.top === b.top && old.left === b.left && old.height === b.height && old.width === b.width ? old : b; });
    const t = setInterval(see, 150);
    return () => { cancelAnimationFrame(start); clearInterval(t); };
  }, [step]);
  useEffect(() => {
    if (!s) return;
    const k = (e: KeyboardEvent) => {
      if (get().sheet || (e.target as HTMLElement).matches?.('input, textarea')) return;
      if (e.key === 'Escape') end(); else if (e.key === 'ArrowRight' && step! < STEPS.length - 1) move(1); else if (e.key === 'ArrowLeft' && step! > 0) move(-1);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [step]);
  const watch = () => { if (step != null && s?.go && tried !== step && s.go.done(get(), replays.current)) setTried(step); };
  useEffect(watch, [state.tab, step]);
  useEffect(() => { if (!s?.go) return; const t = setInterval(watch, 250); return () => clearInterval(t); });
  if (!s || step == null) return null;

  const pad = 6, W = innerWidth, H = innerHeight, cw = Math.min(340, W - 24), need = card.current?.offsetHeight || 180;
  const b = box && { top: Math.max(4, box.top - pad), left: Math.max(4, box.left - pad), right: Math.min(W - 4, box.right + pad), bottom: Math.min(H - 4, box.bottom + pad) };
  // Beside the thing if there is room, else under it, else over it. Never on top of it unless there is nowhere else.
  let place: { left: number; top: number };
  if (!b) place = { left: (W - cw) / 2, top: Math.max(12, (H - need) / 2) };
  else {
    const mid = Math.min(Math.max(12, (b.top + b.bottom) / 2 - need / 2), H - need - 12), across = Math.min(Math.max(12, (b.left + b.right) / 2 - cw / 2), W - cw - 12);
    if (W - b.right > cw + 30) place = { left: b.right + 18, top: mid };
    else if (b.left > cw + 30) place = { left: b.left - cw - 18, top: mid };
    else if (H - b.bottom > need + 26) place = { left: across, top: b.bottom + 16 };
    else if (b.top > need + 26) place = { left: across, top: b.top - need - 16 };
    else place = { left: across, top: H - need - 12 };
  }
  const last = step === STEPS.length - 1, did = tried === step;
  return (
    <div className="tour" role="dialog" aria-label="A guide to the match page">
      {b ? <i className="hole" style={{ top: b.top, left: b.left, width: b.right - b.left, height: b.bottom - b.top }} /> : <i className="veil" />}
      <div className={`tcard ${b ? '' : 'hello'}`} ref={card} style={{ width: cw, ...place }}>
        <div className="say" aria-live="polite" key={step}><h2>{s.title}</h2><p>{s.text}</p></div>
        {s.go && <p className={`try ${did ? 'did' : ''}`} role="status"><Icon name={did ? 'tick' : 'touch'} size={16} />{did ? 'Done.' : s.go.say}</p>}
        <div className="ways-on">
          <small>{step + 1} of {STEPS.length}</small>
          {!last && <button className="quiet" onClick={end}>Skip</button>}
          {step > 0 && <button className="quiet" onClick={() => move(-1)}>Back</button>}
          <button className="primary" onClick={() => (last ? end() : move(1))}>{last ? 'Done' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}
