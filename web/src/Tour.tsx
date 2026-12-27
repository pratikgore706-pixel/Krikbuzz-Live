/** Points at each part of the screen in turn and says what it is. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isWide, set, useStore } from './store';

const seenKey = 'kb.toured';
export const toured = () => !!localStorage.getItem(seenKey);
export const markToured = () => localStorage.setItem(seenKey, '1');

const STEPS = [
  { at: '.stage', title: 'The ground', text: 'Each ball is acted out here as it is bowled, and the shots of this over stay drawn on the grass: yellow for four, pink for six, red for out. Change the camera, or use the Bigger and Smaller button to resize it.' },
  { at: '.scoreboard', title: 'The score', text: 'Runs and wickets in the middle, the batter and the bowler on either side, and every ball of this over. Tap a player to see how they are doing.' },
  { at: '.sections', title: 'The rest of the match', text: 'Commentary, insights, the scorecard, predictions and fan chat. These buttons are always in reach.' },
  { at: '.ask-fab', title: 'Ask AI', text: 'Ask anything about this match, or just say hello. Every number in an answer is counted from the balls, and you can tap it to see which ones.' },
  { at: '.feed .head', title: 'Every ball has more inside', text: 'Tap any ball in this list to watch it again, or to see how the match would change if it had gone differently.' },
  { at: '.topbar .mine-btn', title: 'Your corner', text: 'Your profile and points, the language, sound, help and wicket alerts are all behind this icon.' },
];

export function Tour() {
  const step = useStore((s) => s.tour);
  const [box, setBox] = useState<DOMRect | null>(null);
  const card = useRef<HTMLDivElement>(null), s = step == null ? null : STEPS[step];
  const end = () => { markToured(); set({ tour: null }); if (!isWide()) scrollTo({ top: 0 }); };
  useLayoutEffect(() => {
    if (!s) return;
    if (isWide()) set({ tab: 'live' });
    const el = () => document.querySelector(s.at);
    if (!el()) { set({ tour: step! + 1 < STEPS.length ? step! + 1 : null }); return; }
    if (s.at.startsWith('.feed')) el()!.scrollIntoView({ block: 'center' }); else if (!isWide()) scrollTo(0, 0);
    // The page keeps moving under a live match, so keep measuring.
    const see = () => setBox((old) => { const b = el()?.getBoundingClientRect() ?? null; return old && b && old.top === b.top && old.left === b.left && old.height === b.height && old.width === b.width ? old : b; });
    see();
    const t = setInterval(see, 200);
    card.current?.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true });
    return () => clearInterval(t);
  }, [step]);
  useEffect(() => { if (!s) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && end(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [step]);
  if (!s || step == null) return null;
  const pad = 6, W = innerWidth, H = innerHeight, cw = Math.min(360, W - 28);
  const b = box && { top: Math.max(4, box.top - pad), left: Math.max(4, box.left - pad), right: Math.min(W - 4, box.right + pad), bottom: Math.min(H - 4, box.bottom + pad) };
  // Sit under the thing if there is room, else over it, else beside it.
  const below = !!b && H - b.bottom > 230, above = !!b && !below && b.top > 230;
  const place = !b ? { left: 14, bottom: 14 } : { left: Math.min(Math.max(14, b.left), W - cw - 14), ...(below ? { top: b.bottom + 12 } : above ? { bottom: H - b.top + 12 } : { bottom: H - b.bottom + 16 }) };
  if (b && !below && !above) place.left = b.left > cw + 28 ? b.left - cw - 14 : Math.min(b.left + 16, W - cw - 14);
  const last = step === STEPS.length - 1;
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="A quick look around" onKeyDown={(e) => {
      if (e.key !== 'Tab') return;
      const all = [...card.current!.querySelectorAll('button')], i = all.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault(); all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length]?.focus();
    }}>
      {b && <i className="hole" style={{ top: b.top, left: b.left, width: b.right - b.left, height: b.bottom - b.top }} />}
      <div className="tcard" ref={card} style={{ width: cw, ...place }} aria-live="polite">
        <h2>{s.title}</h2><p>{s.text}</p>
        <div><small>{step + 1} of {STEPS.length}</small><button className="quiet" onClick={end}>{last ? 'Close' : 'Skip'}</button><button className="primary" onClick={() => (last ? end() : set({ tour: step + 1 }))}>{last ? 'Start watching' : 'Next'}</button></div>
      </div>
    </div>
  );
}
