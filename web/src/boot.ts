/**
 * Talks to the loading screen that is written into index.html. Each step is something that has really arrived.
 * The screen opens as soon as the page behind it has something to show.
 */
declare global { interface Window { __boot?: { at: number; step(share: number): void; fail(why: string): void; done(): void } } }

let left = false;
export const arrived = (share: number) => { if (!left) window.__boot?.step(share); };
/** On the first page of a visit the name stays up long enough to be read. After that it never holds anyone back. */
export function ready() {
  if (left) return;
  left = true;
  let seen = true;
  try { seen = !!sessionStorage.getItem('kb.met'); sessionStorage.setItem('kb.met', '1'); } catch { /* storage blocked */ }
  const b = window.__boot;
  b?.step(1);
  setTimeout(() => b?.done(), seen ? 0 : Math.max(0, 1100 - (performance.now() - b!.at)));
}
/** Nothing will come. Say so instead of loading for ever. */
export const failed = (why: string) => { if (!left) window.__boot?.fail(why); };
