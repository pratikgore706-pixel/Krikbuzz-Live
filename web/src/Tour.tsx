/**
 * The guided tour. The ball from the logo points at one part of the screen at a time and says what it is for.
 * The page underneath is never blocked: the match goes on, and what it points at can really be pressed.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { get, isPast, isWide, leaveTour, set, useStore, type Tab } from './store';
import { Icon, Mascot } from './bits';
import './tour.css';

type S = ReturnType<typeof get>;
interface Step { at: string; /** The section to show while talking about it. The live one if not given. */ tab?: Tab; title: string; /** What the button is called on a phone, where it is another word. */ phone?: string; text: string; /** Something to press, and how to tell that it was pressed. */ go?: { say: () => string; done: (now: S, before: S) => boolean } }
/** One button of the pill, counted from the first. */
const button = (n: number) => `.sections button:nth-of-type(${n})`;
const LIVE: Step[] = [
  { at: '', title: "Hi, I'm your guide", text: 'A minute with me and you will know your way around. The match carries on behind me, and you can leave whenever you like.' },
  { at: '.stage', title: 'The ground', text: 'Every ball is played out here as it is bowled. Its line stays on the grass: yellow for a four, pink for a six, red for a wicket.',
    go: { say: () => (get().big ? 'Press Stumps to stand behind the wicket.' : 'Press Bigger to open the ground up.'), done: (s, b) => s.cam !== b.cam || s.big !== b.big } },
  { at: '.onair', title: 'Really live', text: 'This is how many fans are watching and how long a ball takes to reach you. Lose your network and you still get every ball you missed. Press it any time to test that.' },
  { at: '.scoreboard', title: 'The score', text: 'Runs and wickets in the middle, the batter on the left, the bowler on the right, and every ball of this over below. Press a player to see how they are doing.' },
  { at: button(1), title: 'Commentary', phone: 'Match', text: 'Every ball in words, the newest on top. Press a ball to watch it again, go back to it, or change it.' },
  { at: button(2), tab: 'insights', title: 'Insights', text: 'What matters right now: who is on top, why, and the balls that turned the match.' },
  { at: button(3), tab: 'card', title: 'Scorecard', text: 'Every batter and bowler of both teams, with their numbers. Press a name to see that player.' },
  { at: button(4), tab: 'predict', title: 'Predict and leaderboard', text: 'Guess the runs in a coming over. 10 points if you are right, 3 if you are close. The leaderboard below shows who is best at it.' },
  { at: button(5), tab: 'chat', title: 'Chat', text: 'Talk to everyone who is watching. Rude messages are stopped.' },
  { at: '.ask-fab', title: 'Ask me anything', text: 'Type or speak a question about this match. I count every number from the balls, and I will show you which ones. If the match cannot answer it, I say so.' },
  { at: '.topbar nav', title: 'Your corner', text: 'The dark switch, your profile and points, the language, sound and wicket alerts. The whole list of what you can do is here too, and so am I, whenever you want me back.' },
];
/** A finished match has nothing to predict or chat about, but it can be played again. */
const PAST: Step[] = [
  { at: '.lookback', title: 'This match is over', text: 'You can still watch all of it. Play it from the first ball, with the result hidden until you get there, or see only the sixes and wickets.' },
  { at: button(1), title: 'Commentary', phone: 'Match', text: 'The story of the match, and every ball in words. Press a ball to watch it again.' },
  { at: button(2), tab: 'insights', title: 'Insights', text: 'How it was won, and the balls that turned the match.' },
  { at: button(3), tab: 'card', title: 'Scorecard', text: 'Every batter and bowler of both teams, with their numbers.' },
  { at: '.ask-fab', title: 'Ask about it', text: 'Who top scored? Which over cost the most? Answers are counted from the balls of this match.' },
];

export default function Tour() {
  const step = useStore((s) => s.tour), state = useStore();
  const [box, setBox] = useState<DOMRect | null>(null), [tried, setTried] = useState(-1);
  const STEPS = isPast(state.matchId) ? PAST : LIVE, card = useRef<HTMLDivElement>(null), before = useRef(get()), way = useRef(1), s = step == null ? null : STEPS[step];
  const move = (by: number) => { way.current = by; set({ tour: step! + by }); };
  const end = (forGood: boolean) => { leaveTour(forGood); set({ tour: null, tab: 'live' }); if (!isWide()) scrollTo({ top: 0 }); };
  useLayoutEffect(() => {
    if (location.hash === '#tour') history.replaceState(null, '', location.pathname);
    if (!s) return;
    const tab = s.tab ?? 'live';
    if (get().tab !== tab || get().asking || get().sheet) set({ tab, asking: false, sheet: null, ...(tab === 'chat' ? { unread: 0 } : {}) });
    before.current = get();
    if (!s.at) { setBox(null); card.current?.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions); return; }
    const el = () => document.querySelector(s.at);
    // The tab may have only just changed, so look again once it has been drawn.
    const start = requestAnimationFrame(() => {
      if (!el()) { const to = step! + way.current; set({ tour: STEPS[to] ? to : null }); return; }
      const low = s.at === '.lookback';
      if (low) { const r = el()!.getBoundingClientRect(); if (isWide()) document.querySelector('#content')?.scrollBy({ top: r.top - 90 }); else scrollBy({ top: r.top - innerHeight * 0.5 }); }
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
      if (e.key === 'Escape') end(false); else if (e.key === 'ArrowRight' && step! < STEPS.length - 1) move(1); else if (e.key === 'ArrowLeft' && step! > 0) move(-1);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [step]);
  const watch = () => { if (step != null && s?.go && tried !== step && s.go.done(get(), before.current)) setTried(step); };
  useEffect(watch, [state.cam, state.big, state.tab, step]);
  useEffect(() => { if (!s?.go) return; const t = setInterval(watch, 250); return () => clearInterval(t); });
  if (!s || step == null) return null;

  const pad = 6, W = innerWidth, H = innerHeight, cw = Math.min(380, W - 24), need = card.current?.offsetHeight || 240;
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
  // The ball looks at what it is talking about.
  const dx = b ? (b.left + b.right) / 2 - place.left - 30 : 0, dy = b ? (b.top + b.bottom) / 2 - place.top - 30 : 0, far = Math.hypot(dx, dy) || 1;
  return (
    <div className="tour" role="dialog" aria-label="A guide to the match page">
      {b ? <i className={`hole ${s.at.startsWith('.sections') ? 'soft' : ''}`} style={{ top: b.top, left: b.left, width: b.right - b.left, height: b.bottom - b.top }} /> : <i className="veil" />}
      <div className={`tcard ${b ? '' : 'hello'}`} ref={card} style={{ width: cw, ...place }}>
        <span className="face" style={b ? { ['--look' as any]: `translate(${((dx / far) * 3 - 1.4).toFixed(1)}px, ${((dy / far) * 3).toFixed(1)}px)` } : undefined}><Mascot size={b ? 58 : 96} /></span>
        <div className="say" aria-live="polite" key={step}><h2>{(!isWide() && s.phone) || s.title}</h2><p>{s.text}</p></div>
        {s.go && <p className={`try ${did ? 'did' : ''}`} role="status"><Icon name={did ? 'tick' : 'touch'} size={20} />{did ? 'That is it.' : s.go.say()}</p>}
        <div className="dots" role="img" aria-label={`Stop ${step + 1} of ${STEPS.length}`}>{STEPS.map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
        <div className="ways-on">
          {step > 0 ? <button className="quiet" onClick={() => move(-1)}>Back</button> : <button className="quiet" onClick={() => end(false)}>Not now</button>}
          {step > 0 && !last && <button className="quiet" onClick={() => end(false)}>Leave the tour</button>}
          <button className="primary" onClick={() => (last ? end(true) : move(1))}>{last ? 'Start watching' : step ? 'Next' : 'Show me around'}</button>
        </div>
        {step === 0 && <button className="quiet never" onClick={() => end(true)}>Don't open by itself again</button>}
      </div>
    </div>
  );
}
