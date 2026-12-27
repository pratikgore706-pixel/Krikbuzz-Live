/** Small shared pieces: icons, ball markers, sheets, crests. */
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { TEAMS, playerInfo, type TeamCode } from '@shared/teams';
import type { Ball } from '@shared/types';
import { useFace } from './Player';
import { useStore, type Prediction } from './store';

const PATHS: Record<string, ReactNode> = {
  sound: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /></>,
  mute: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="m16 9.5 5 5m0-5-5 5" /></>,
  mic: <><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>,
  voice: <path d="M4 12h2M8 7.5v9M12 4.5v15M16 8v8M20 11v2" />,
  cup: <><path d="M8 4h8v6a4 4 0 0 1-8 0zM8 5.500H4.800c0 3 1.200 4.700 3.400 5M16 5.500h3.200c0 3-1.200 4.700-3.400 5M12 14v3.500M8.500 20h7M9.500 17.500h5" /></>,
  gear: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  user: <><circle cx="12" cy="8.5" r="3.7" /><path d="M4.8 20c.9-3.8 3.7-5.6 7.2-5.6s6.3 1.8 7.2 5.6" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  back: <path d="m14.5 5-7 7 7 7" />,
  send: <path d="M4.5 12 20 4.5 15.5 20l-3.7-6.3zM11.8 13.7 20 4.5" />,
  live: <><circle cx="12" cy="12" r="8.2" /><path d="M8.6 4.8c2.3 2 3.4 4.4 3.4 7.2s-1.1 5.2-3.4 7.2M15.4 4.8c-2.3 2-3.4 4.4-3.4 7.2" /></>,
  card: <><rect x="4" y="4.5" width="16" height="15" rx="2" /><path d="M4 9.5h16M10 9.5v10" /></>,
  predict: <><path d="M4 19V12M10 19V5M16 19v-9M4 19h17" /></>,
  chat: <path d="M4.5 5h15v11h-8l-4.5 3.8V16h-2.5z" />,
  ask: <><path d="M12 3.8a8 8 0 1 1-4 15L4 20l1.2-3.9A8 8 0 0 1 12 3.8z" /><path d="M9.7 9.8a2.3 2.3 0 1 1 3.3 2.1c-.7.35-1 .8-1 1.5M12 16v.1" /></>,
  tunnel: <><path d="M4 20v-8a8 8 0 0 1 16 0v8M8 20v-7.5a4 4 0 0 1 8 0V20M3 20h18" /></>,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4" /></>,
  replay: <><path d="M5 12a7 7 0 1 0 2.3-5.2L5 9" /><path d="M5 4.5V9h4.5" /></>,
  rewind: <path d="M11.500 6.500v11l-7-5.500zM19.500 6.500v11l-7-5.500z" />,
  play: <path d="M8 5.500v13l10.500-6.500z" />,
  pause: <path d="M8.500 6v12M15.500 6v12" />,
  fork: <path d="M5 12h5c4 0 4-6 9-6M10 12c4 0 4 6 9 6M16.5 3.5 19.5 6l-3 2.5M16.5 15.5l3 2.5-3 2.5" />,
  shots: <><ellipse cx="12" cy="12" rx="8.5" ry="8.5" /><path d="M12 9 6.5 5.8M12 9l6.8-1.5M12 9l3.5 10.2M12 9l-5.5 8.5" /></>,
  home: <path d="M4 11.5 12 5l8 6.5M6.5 10v9h11v-9" />,
  help: <><circle cx="12" cy="12" r="8.5" /><path d="M9.7 9.8a2.3 2.3 0 1 1 3.3 2.1c-.7.35-1 .8-1 1.5M12 16.4v.1" /></>,
  share: <><path d="M12 14.5V4M8 7.5 12 3.5l4 4" /><path d="M7 11H5v9h14v-9h-2" /></>,
  next: <path d="m9.5 5 7 7-7 7" />,
  down: <path d="m6 9.5 6 6 6-6" />,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.6 2.6 3.6 5.3 3.6 8.5s-1 5.9-3.6 8.5c-2.6-2.6-3.6-5.3-3.6-8.5s1-5.9 3.6-8.5z" /></>,
  out: <path d="M10 4.5H5v15h5M14.5 8l4 4-4 4M18 12H9.5" />,
  insights: <><path d="M9 17.5h6M10 20.5h4" /><path d="M12 3.5a6 6 0 0 1 3.6 10.8c-.5.4-.6.8-.6 1.4H9c0-.6-.1-1-.6-1.4A6 6 0 0 1 12 3.5z" /></>,
  expand: <path d="M14 4.5h5.500v5.500M19.5 4.5 13.5 10.500M10 19.500H4.500V14M4.5 19.5 10.5 13.5" />,
  shrink: <path d="M19.5 4.5 14 10M14 5v5h5M4.5 19.5 10 14M10 19v-5H5" />,
  window: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><rect x="11.5" y="11.5" width="6.5" height="5" rx="1" /></>,
  text: <path d="M4 18 9 6l5 12M5.7 14h6.600M15 18l2.8-7 2.7 7M16 15.700h3.7" />,
  bat: <><path d="m13.200 4.800 6 6-8.200 8.200a2.200 2.200 0 0 1-3.100 0l-2.900-2.900a2.200 2.200 0 0 1 0-3.100zM16.200 7.800l4-4" /><circle cx="5.500" cy="6" r="1.900" /></>,
  robot: <><rect x="4.5" y="8.500" width="15" height="11" rx="3" /><path d="M12 8.500V5M2.500 12.500v3M21.500 12.500v3M9.500 16.500h5" /><circle cx="12" cy="4" r="1" /><path d="M9 12.600v.1M15 12.600v.1" strokeWidth="2.600" /></>,
  tick: <path d="m5 12.500 4.500 4.500L19 7.500" />,
  touch: <path d="M9 11.500V5.800a1.700 1.700 0 0 1 3.400 0v5l4.400.9a2.400 2.400 0 0 1 1.900 2.700l-.7 5.100H10.500L6.200 14.700a1.500 1.500 0 0 1 2.300-1.900zM5.500 7.500a5.300 5.300 0 0 1 10.300 0" />,
  route: <><circle cx="6" cy="18.500" r="2" /><circle cx="18" cy="5.500" r="2" /><path d="M8 18.500h7.500a3.200 3.200 0 0 0 0-6.500h-7a3.200 3.200 0 0 1 0-6.500H16" /></>,
  more: <><circle cx="5.500" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18.500" cy="12" r="1" /></>,
  search: <><circle cx="10.500" cy="10.500" r="6" /><path d="m15 15 5 5" /></>,
  clap: <><path d="M8.500 13.500 5.300 10.300a1.500 1.500 0 0 1 2.100-2.100l3 3-4-4a1.500 1.500 0 0 1 2.100-2.100l4 4-2.500-2.500a1.500 1.500 0 0 1 2.100-2.100l5.200 5.200c2.200 2.200 2.200 5.700 0 7.900s-5.700 2.200-7.900 0z" /><path d="M16.500 3.500 17 5M20 5.500l-1.400 1M21 9.500h-1.600" /></>,
  lock: <><rect x="5" y="10.500" width="14" height="9.500" rx="2.500" /><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500M12 14v2.500" /></>,
  shield: <><path d="M12 3.500 19 6v5.500c0 4.300-2.900 7.400-7 9-4.100-1.600-7-4.700-7-9V6z" /><path d="m9 12 2.200 2.200L15.200 10" /></>,
  moon: <path d="M19.500 14.200A8 8 0 0 1 9.800 4.500a8 8 0 1 0 9.700 9.700z" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></>,
};
export const Icon = ({ name, size = 22 }: { name: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
);

export const teamVar = (c: TeamCode) => `var(--${c})`;
export function Crest({ code, size = 28 }: { code: TeamCode; size?: number }) {
  const art: Record<TeamCode, ReactNode> = {
    JAI: <><path d="M16 5c5 4 7 8 7 12.5A7 7 0 0 1 16 25a7 7 0 0 1-7-7.5C9 13 11 9 16 5z" /><circle cx="16" cy="17.5" r="3" fill={teamVar(code)} /></>,
    KOC: <path d="M6 14c3.3-3 6.7-3 10 0s6.7 3 10 0v4c-3.3 3-6.7 3-10 0s-6.7-3-10 0zM16 5l5 6H11zM9 23h14l-2 3H11z" />,
    KOL: <path d="M8 8h16v13H8zM14 5h4v2h-4zM10.5 23a2 2 0 1 0 4 0zM17.5 23a2 2 0 1 0 4 0zM10.5 10.5v5h4.5v-5zM17 10.5v5h4.5v-5z" fillRule="evenodd" />,
    LKO: <path d="M16 4.5 25 14l-9 10-9-10zM15 24h2l1 4-2-1.5L14 28zM16 4.5V24M7 14h18" />,
  };
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className="crest">
      <rect width="32" height="32" rx="9" fill={teamVar(code)} />
      <g fill="#fff" stroke={code === 'LKO' ? teamVar(code) : 'none'} strokeWidth="1.2">{art[code]}</g>
    </svg>
  );
}

export const ballLabel = (b: Ball) => (b.wicket ? 'W' : b.extraType === 'wide' ? (b.runs > 1 ? `${b.runs}wd` : 'wd') : b.extraType === 'noball' ? `${b.runs > 1 ? b.runs : ''}nb` : b.extraType === 'bye' ? `${b.runs}b` : b.extraType === 'legbye' ? `${b.runs}lb` : String(b.runs));
export const ballWords = (b: Ball) => (b.wicket ? `wicket, ${b.wicket.kind}` : b.extraType ? `${{ wide: 'wide', noball: 'no-ball', bye: 'bye', legbye: 'leg-bye' }[b.extraType]}, ${b.runs}` : b.boundary === 6 ? 'six' : b.boundary === 4 ? 'four' : b.runs === 0 ? 'no run' : `${b.runs} run${b.runs > 1 ? 's' : ''}`);
export const ballKind = (b: Ball) => (b.wicket ? 'wicket' : b.runsBat === 6 ? 'six' : b.runsBat === 4 && b.boundary ? 'four' : b.extraType ? 'extra' : b.runs === 0 ? 'dot' : 'run');

/** Shape carries the meaning as well as colour: seamed ball for a wicket, hexagon for six, block for four. */
export function BallMark({ ball, big, enter }: { ball: Ball; big?: boolean; enter?: boolean }) {
  const kind = ballKind(ball);
  return (
    <span className={`mark ${kind}${big ? ' big' : ''}${enter ? ' enter' : ''}`} role="img" aria-label={ballWords(ball)}>
      {kind === 'wicket' && <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9.5 4.5C13 7.5 14.5 11.5 14.5 16S13 24.5 9.5 27.5M22.5 4.5C19 7.5 17.5 11.5 17.5 16s1.5 8.5 5 11.5" /></svg>}
      {kind === 'dot' ? <i /> : <b>{ballLabel(ball)}</b>}
    </span>
  );
}

/** A short message. It opens in the browser's top layer, so an open menu never hides it. */
export function Toast() {
  const toast = useStore((s) => s.toast), ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (toast) ref.current?.showPopover?.(); }, [toast?.id]);
  return toast && <p ref={ref} popover="manual" className={`toast ${toast.tone ?? ''}`} key={toast.id} role="status">{toast.text}</p>;
}

export function Dialog({ title, onClose, onBack, children, wide, clear, side }: { title: string; onClose: () => void; onBack?: () => void; children: ReactNode; wide?: boolean; clear?: boolean; side?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!, before = document.activeElement as HTMLElement | null;
    d.showModal();
    return () => { d.close(); (before?.isConnected ? before : document.querySelector<HTMLElement>('.mine-btn'))?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <dialog ref={ref} className={`sheet${wide ? ' wide' : ''}${clear ? ' clear' : ''}${side ? ' drawer' : ''}`} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet-in">
        <header>{onBack && <button className="icon" onClick={onBack} aria-label="Back to the menu"><Icon name="back" /></button>}<h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button></header>
        {children}
      </div>
    </dialog>
  );
}

/** Flat map of the ground. Used in proof, player pages, and in place of 3D where a phone cannot draw it. */
export function GroundMap({ balls, label, className = '' }: { balls: Ball[]; label: string; className?: string }) {
  const shots = balls.filter((b) => b.shot && (b.runsBat || b.wicket));
  return (
    <svg viewBox="-80 -80 160 160" className={`gmap ${className}`} role="img" aria-label={label}>
      <circle r="76" className="g-out" /><circle r="67" className="g-in" /><ellipse rx="28" ry="34" className="g-ring" />
      <rect x="-2.5" y="-12" width="5" height="24" className="g-pitch" />
      {shots.map((b) => {
        const a = (b.shot!.angle * Math.PI) / 180, dz = Math.cos(a), dx = -Math.sin(a), z0 = -9.4;
        const rope = -z0 * dz + Math.sqrt(z0 * z0 * dz * dz - (z0 * z0 - 67 * 67));
        const d = b.runsBat === 6 ? rope + 8 : b.boundary ? rope : Math.min(b.shot!.distance, rope - 3);
        return <line key={b.seq} pathLength={1} x1="0" y1={z0} x2={dx * d} y2={z0 + dz * d} className={`s-${ballKind(b)}`} />;
      })}
    </svg>
  );
}

/** A player's face, in 3D once it has been drawn. */
export const Photo = ({ name, team, size = 40 }: { name: string; team: TeamCode; size?: number }) => {
  const face = useFace(name, team);
  if (face) return <img src={face} width={size} height={size} className="photo" alt="" />;
  const n = [...name].reduce((x, c) => x + c.charCodeAt(0), 0), skin = ['#8d5a3b', '#a86f4a', '#70452c', '#c08a5f'][n % 4]!, beard = n % 3 === 0;
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className="photo" aria-hidden="true" style={{ '--t': teamVar(team) } as CSSProperties}>
      <rect width="40" height="40" rx="12" className="p-bg" />
      <path d="M6 40c1-8.5 6.5-12 14-12s13 3.5 14 12z" fill="var(--t)" /><path d="M16.5 24h7v5.5a3.5 3.5 0 0 1-7 0z" fill={skin} />
      <circle cx="20" cy="18.5" r="7.5" fill={skin} />{beard && <path d="M12.8 19.5c0 5 3.2 7.5 7.2 7.5s7.2-2.5 7.2-7.5c-1.5 2.5-4 3-7.2 3s-5.7-.5-7.2-3z" fill="#1d1512" />}
      {playerInfo(name)?.role === 'spin' || n % 2 ? <path d="M12 16.5a8 8 0 0 1 16 0h4v2H12z" fill="var(--t)" /> : <path d="M12 17c-.5-6 3-9 8-9s8.5 3 8 9c-2-3-4.5-4-8-4s-6 1-8 4z" fill="#1d1512" />}
    </svg>
  );
};
export const teamShort = (c: TeamCode) => TEAMS[c].city;
export const clock = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** The mark: a cricket ball that is watching. Drawn flat, so it reads at 20 pixels. */
export const Logo = ({ size = 26 }: { size?: number }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className="logo"><circle cx="32" cy="32" r="30" fill="#d0202e" />
    <path d="M5.5 24.5C20 13.5 44 13.500 58.500 24.500" fill="none" stroke="#fff" strokeWidth="3.200" strokeDasharray="5 3.400" /><circle cx="22" cy="38" r="8.500" fill="#fff" /><circle cx="42" cy="38" r="8.500" fill="#fff" /><circle cx="24" cy="38" r="4.200" fill="#14090a" /><circle cx="44" cy="38" r="4.200" fill="#14090a" /></svg>
);
/** The ball from the logo, drawn in full, as the guide and as Ask AI. The glint in its eyes is the spark that marks everything the AI does. */
export function Mascot({ size = 34, alive }: { size?: number; alive?: boolean }) {
  const el = useRef<SVGSVGElement>(null);
  // Beside the name it looks where the pointer goes.
  useEffect(() => {
    if (!alive || !matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return;
    const look = (e: PointerEvent) => {
      const r = el.current!.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, far = Math.hypot(x, y) || 1, k = Math.min(1, far / 120) * 2.6;
      el.current!.style.setProperty('--look', `translate(${((x / far) * k - 1.4).toFixed(1)}px, ${((y / far) * k).toFixed(1)}px)`);
    };
    addEventListener('pointermove', look, { passive: true });
    return () => removeEventListener('pointermove', look);
  }, [alive]);
  return (
    <svg ref={el} viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className={`mascot ${alive ? 'alive' : ''}`}>
      <circle cx="32" cy="32" r="30" fill="#d8222f" /><path d="M58.6 18.2A30 30 0 1 1 6.2 47.3 34 34 0 0 0 58.6 18.2Z" fill="#a81423" />
      <g fill="none" stroke="#fff" strokeLinecap="round"><path d="M3.5 26.3A40.2 40.2 0 0 1 59.4 22.3M2.9 32.5A36.8 36.8 0 0 1 60.9 28.4" strokeWidth="1.7" /><path d="M6.4 28.1L10.0 29.0M11.6 23.4L14.9 25.0M9.6 20.7L9.5 16.9M17.6 19.8L20.5 22.0M16.1 16.8L16.7 13.0M24.1 17.4L26.5 20.1M23.2 14.1L24.5 10.5M30.9 16.3L32.8 19.4M30.7 12.9L32.6 9.6M37.8 16.5L39.1 19.9M38.2 13.1L40.8 10.2M44.6 17.9L45.2 21.5M45.6 14.7L48.7 12.3M51.0 20.6L50.9 24.3M56.8 24.5L56.0 28.1" strokeWidth="2.4" /></g>
      <g className="eyes"><ellipse cx="22" cy="37" rx="9.2" ry="11" fill="#fff" /><ellipse cx="43" cy="37" rx="9.2" ry="11" fill="#fff" />
        <g className="pupils"><circle cx="23.8" cy="37" r="6.4" fill="#22090c" /><circle cx="44.8" cy="37" r="6.4" fill="#22090c" /><path d="M25.6 30.7Q26.42 33.98 29.7 34.8Q26.42 35.62 25.6 38.9Q24.78 35.62 21.5 34.8Q24.78 33.98 25.6 30.7ZM46.6 30.7Q47.42 33.98 50.7 34.8Q47.42 35.62 46.6 38.9Q45.78 35.62 42.5 34.8Q45.78 33.98 46.6 30.7Z" fill="#fff" /></g></g>
      <path d="M27.5 52.4Q32.5 56 37.5 52.4" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
export const hue = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
export const Avatar = ({ id, name, size = 38 }: { id: string; name: string; size?: number }) => (
  <i className="avatar" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.46, background: `oklch(0.5 0.15 ${hue(id)})` }}>{[...name.trim()][0]?.toUpperCase()}</i>
);

/** Marks every line the AI wrote. */
export const Spark = ({ size = 26 }: { size?: number }) => (
  <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className="spark"><path d="M14 4.500c1 6.800 3.700 9.500 10.500 10.500C17.700 16 15 18.700 14 25.500 13 18.700 10.300 16 3.500 15 10.300 14 13 11.300 14 4.500z" /><path d="M24.500 19.500c.45 3 1.600 4.200 4.500 4.500-2.900.4-4.050 1.600-4.500 4.500-.45-2.900-1.600-4.100-4.500-4.500 2.900-.3 4.050-1.500 4.500-4.500z" /></svg>
);

/** The balls behind a number. */
export const ballsOf = (balls: Ball[], seqs: number[]) => { const s = new Set(seqs); return balls.filter((b) => s.has(b.seq)); };

export function Picks({ list }: { list: Prediction[] }) {
  return (
    <ul className="picks">{list.map((p) => (
      <li key={p.id}><span>Over {p.over}, innings {p.innings}<small>You said {p.bucket.replace('-', ' to ').replace('11+', '11 or more')} runs</small></span>
        <span className={`pt p${p.points ?? ''}`}>{p.points != null ? <><b>+{p.points}</b><small>{p.overRuns} runs came</small></> : p.void ? <>Not bowled<small>The innings ended first</small></> : 'Waiting'}</span></li>
    ))}</ul>
  );
}
