/** The line between the match and the panel on a computer. Drag it to give either side more room, and press it twice to put it back. */
import { useEffect, useRef, useState } from 'react';

const KEY = 'kb.panel', LEAST = 360, MATCH = 480;
/** Neither side may get too narrow to read, whatever the window does. */
const fit = (w: number) => Math.round(Math.max(LEAST, Math.min(w, innerWidth - 92 - MATCH)));

export function Divider() {
  const el = useRef<HTMLDivElement>(null), [width, setWidth] = useState(() => Number(localStorage.getItem(KEY)) || 0), [now, setNow] = useState(0);
  const page = () => el.current!.closest<HTMLElement>('.match')!, panel = () => page().querySelector('.panel')!.getBoundingClientRect();
  useEffect(() => {
    const at = page(), put = () => { if (width) at.style.setProperty('--panel', `${fit(width)}px`); else at.style.removeProperty('--panel'); setNow(Math.round((panel().width / innerWidth) * 100)); };
    put();
    if (width) localStorage.setItem(KEY, String(width)); else localStorage.removeItem(KEY);
    addEventListener('resize', put);
    return () => { removeEventListener('resize', put); at.style.removeProperty('--panel'); };
  }, [width]);
  const move = (by: number) => setWidth(fit(panel().width + by));
  return (
    <div ref={el} className="divider" role="separator" aria-orientation="vertical" aria-label="Resize the panel" aria-valuenow={now} aria-valuemin={0} aria-valuemax={100} tabIndex={0} title="Drag to resize. Double-click to reset."
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setWidth(fit(panel().right - e.clientX)); }}
      onDoubleClick={() => setWidth(0)}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') move(24); else if (e.key === 'ArrowRight') move(-24); else if (e.key === 'Home') setWidth(0); }} />
  );
}
