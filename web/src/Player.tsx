/** Players drawn close up in 3D. Until the picture is ready, and on a device that cannot draw it, a flat drawing stands in. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { TEAMS, type TeamCode } from '@shared/teams';
import type { Act, Part } from './star';
import { onBall } from './store';

type Kit = typeof import('./star');
let kit: Kit | null = null, wanted: Promise<Kit | null> | null = null;
/** Three.js is large, so it is fetched after the page is up. */
const load = () => (wanted ??= import('./star').then(async (m) => { await document.fonts?.load("800 46px 'Anek Latin Variable'").catch(() => {}); m.getStudio(); return (kit = m); }).catch((e) => { console.warn('3D players unavailable', e); return null; }));
const still = matchMedia('(prefers-reduced-motion: reduce)');
const lookOf = (name: string, team: TeamCode, part: Part) => ({ name, part, colour: TEAMS[team].day, word: TEAMS[team].city });

// ---------- faces ----------
const faces = new Map<string, string>(), asked = new Set<string>(), hear = new Set<() => void>();
let busy = false;
/** One face at a time, in the gaps, so a full scorecard never makes the page stutter. */
function work() {
  if (busy || !asked.size) return;
  busy = true;
  void load().then((k) => {
    const step = () => {
      const id = asked.values().next().value;
      if (!k || !id) { busy = false; return; }
      asked.delete(id);
      const [name, team] = id.split('|') as [string, TeamCode];
      try { faces.set(id, k.getStudio().bust(lookOf(name, team, 'bowl'))); hear.forEach((f) => f()); } catch { asked.clear(); }
      if ('requestIdleCallback' in window) requestIdleCallback(step, { timeout: 250 }); else setTimeout(step, 30);
    };
    step();
  });
}
export function useFace(name: string, team: TeamCode) {
  const id = `${name}|${team}`, url = useSyncExternalStore((f) => { hear.add(f); return () => void hear.delete(f); }, () => faces.get(id));
  useEffect(() => { if (!faces.has(id)) { asked.add(id); work(); } }, [id]);
  return url;
}

// ---------- the whole player ----------
/** Stands ready between balls, and plays each live ball: the bowler bowls it, the batter hits it, and one of them is happier than the other. */
export function Star({ name, team, part, beat }: { name: string; team: TeamCode; part: Part; /** On a page with no live feed, a new number here plays one ball. */ beat?: number }) {
  const ref = useRef<HTMLCanvasElement>(null), [ready, setReady] = useState(!!kit), raf = useRef(0);
  const go = useRef<(act: Act) => void>(() => {});
  useEffect(() => { let dead = false; void load().then((k) => !dead && setReady(!!k)); return () => { dead = true; }; }, []);
  useEffect(() => {
    const el = ref.current;
    if (!ready || !el || !kit) return;
    const { getStudio, LASTS } = kit, look = lookOf(name, team, part);
    const show = (act: Act, t: number) => { try { getStudio().draw(el, look, act, t); } catch (e) { console.warn(e); } };
    const fit = () => { const k = Math.min(devicePixelRatio, 2), w = Math.round(el.clientWidth * k), h = Math.round(el.clientHeight * k); if (w && h && (el.width !== w || el.height !== h)) { el.width = w; el.height = h; } show('rest', 0); };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const off = onBall((b) => {
      const big = b.boundary && b.runsBat >= 4, act: Act = part === 'bat' ? (b.wicket ? 'out' : big ? 'joy' : 'play') : b.wicket && b.wicket.kind !== 'run out' ? 'joy' : big ? 'out' : 'play';
      go.current(act);
    });
    go.current = (act) => {
      if (still.matches || document.hidden || !el.clientWidth) return;
      cancelAnimationFrame(raf.current);
      const from = performance.now();
      let next = 0;
      const run = (now: number) => {
        const t = Math.max(0, now - from) / 1000;
        if (t >= LASTS[act]) return show('rest', 0);
        // On a slow device the players move in bigger steps, so the page and the ground stay quick.
        if (now >= next) { const began = performance.now(); show(act, t); const cost = performance.now() - began; next = cost > 5 ? performance.now() + cost * 4 : 0; }
        raf.current = requestAnimationFrame(run);
      };
      raf.current = requestAnimationFrame(run);
    };
    return () => { off(); ro.disconnect(); cancelAnimationFrame(raf.current); };
  }, [ready, name, team, part]);
  useEffect(() => { if (beat) go.current('play'); }, [beat]);
  return <canvas ref={ref} className={`star ${part} ${ready ? 'in' : ''}`} key={name} aria-hidden="true" />;
}
