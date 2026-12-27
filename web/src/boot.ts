/** Talks to the loading screen that is written into index.html. */
declare global { interface Window { __boot?: { at: number; step(share: number): void; fail(why: string): void; done(): void } } }

let left = false, open = !window.__boot;
const waiting = new Set<() => void>();
export const whenOpen = (f: () => void) => { if (open) { f(); return () => {}; } waiting.add(f); return () => void waiting.delete(f); };
export const arrived = (share: number) => { if (!left) window.__boot?.step(share); };
export function ready() {
  if (left) return;
  left = true;
  let seen = true;
  try { seen = !!sessionStorage.getItem('kb.met'); sessionStorage.setItem('kb.met', '1'); } catch { /* storage blocked */ }
  const b = window.__boot;
  b?.step(1);
  setTimeout(() => { b?.done(); open = true; waiting.forEach((f) => f()); waiting.clear(); }, seen || !b ? 0 : Math.max(0, 900 - (performance.now() - b.at)));
}
