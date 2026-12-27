/** To someone who has not been here before, once: the ball offers to show them around. It goes away by itself. */
import { useEffect, useState } from 'react';
import { markToured, set, toured, useStore } from './store';
import { Icon } from './bits';

export function Invite() {
  const { tour, asking, sheet, catchUp, turn, conn, tab } = useStore();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (toured()) return;
    const on = setTimeout(() => setShow(true), 2200), off = setTimeout(() => setShow(false), 26_000);
    return () => { clearTimeout(on); clearTimeout(off); };
  }, []);
  if (!show || tour != null || asking || sheet || catchUp || turn || conn === 'over' || tab !== 'live') return null;
  return (
    <section className="invite" aria-label="New here?">
      <p><b>New here?</b> Let me show you around. It takes a minute.</p>
      <button className="primary" onClick={() => { setShow(false); set({ tour: 0 }); }}>Show me around</button>
      <button className="icon" aria-label="No thanks" onClick={() => { markToured(); setShow(false); }}><Icon name="close" size={18} /></button>
    </section>
  );
}
