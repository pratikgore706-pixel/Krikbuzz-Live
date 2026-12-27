/**
 * Grey shapes that stand where the real things will be, in the same sizes, so nothing jumps when they arrive.
 * One sheen runs across all of them together.
 */
import type { CSSProperties, ReactNode } from 'react';
import type { Tab } from './store';
import './skeleton.css';

const B = ({ w = '100%', h = 16, r, s }: { w?: number | string; h?: number | string; r?: number | string; s?: CSSProperties }) => <i className="sk" style={{ width: w, height: h, borderRadius: r, ...s }} />;
const times = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
/** The words are for a screen reader. The shapes mean nothing to it. */
export const Waiting = ({ say, className = '', children }: { say: string; className?: string; children: ReactNode }) => <div className={`waiting ${className}`} role="status" aria-label={say}>{children}</div>;

const Rows = ({ n = 6 }: { n?: number }) => <>{times(n, (i) => <div className="sk-row" key={i}><B w={24} h={12} /><B w={28} h={28} r="50%" /><B w={`${[62, 78, 54, 70, 48, 66][i % 6]}%`} h={16} /></div>)}</>;
const Live = () => <>
  <div className="sk-card sk-latest"><B w={96} h={96} r={8} /><div><B w={110} h={24} r={12} /><B h={16} /><B w="64%" h={16} /><B w="46%" h={12} /></div></div>
  <div className="sk-card"><B w="58%" h={18} /><div className="sk-trio">{times(3, (i) => <B key={i} h={44} r={10} />)}</div></div>
  <B w={130} h={22} s={{ marginTop: 10 }} /><Rows />
</>;
const Insights = () => <>
  <B w={150} h={22} /><div className="sk-card"><B w="70%" h={22} /><B w="88%" /><B w={130} h={36} r={8} /></div>
  <div className="sk-four">{times(4, (i) => <div key={i}><B w="52%" h={13} /><B w="66%" h={28} /><B w="40%" h={13} /></div>)}</div>
  <div className="sk-card"><B w={190} h={20} /><B h={190} r={12} /></div>
</>;
const Card = () => <><B h={40} r={10} s={{ maxWidth: 460 }} />{times(2, (k) => <div className="sk-card" key={k}><B w={140} h={20} />{times(6, (i) => <div className="sk-line" key={i}><B w={`${[44, 58, 39, 52, 47, 61][i]}%`} /><B w={110} /></div>)}</div>)}</>;
/** A plain list, as the table will be. */
export const LeadersSkeleton = () => <Waiting say="Loading the leaderboard" className="sk-card">{times(5, (i) => <div className="sk-row" key={i}><B w={16} h={14} /><B w={32} h={32} r="50%" /><B w={`${[42, 55, 36, 48, 40][i]}%`} s={{ marginRight: 'auto' }} /><B w={32} /></div>)}</Waiting>;
const Predict = () => <div className="sk-two"><div className="sk-card"><B w={120} h={15} /><B w="66%" h={26} /><div className="sk-trio">{times(3, (i) => <B key={i} h={84} r={10} />)}</div><B w="72%" /></div><LeadersSkeleton /></div>;
export const ChatSkeleton = () => <Waiting say="Loading the chat" className="sk-chat">{[[46, 0], [64, 0], [38, 1], [55, 0], [30, 1]].map(([w, me], i) => <div key={i} className={me ? 'me' : ''}>{!me && <B w={24} h={24} r="50%" />}<B w={`${w}%`} h={40} r={10} /></div>)}</Waiting>;

const BODY: Record<Tab, () => ReactNode> = { live: Live, insights: Insights, card: Card, predict: Predict, chat: ChatSkeleton };
export const TabSkeleton = ({ tab }: { tab: Tab }) => { const T = BODY[tab]; return <Waiting say="Loading the match">{<T />}</Waiting>; };

/** The board under the ground: the score, the people playing, and six balls. */
export const BoardSkeleton = () => (
  <section className="scoreboard sk-board" aria-hidden="true">
    <div className="side"><p className="team"><B w={170} h={20} /></p><p className="runs"><B w={150} h={40} /></p><div className="state"><B w="80%" /></div></div>
    <div className="players">{times(4, (i) => <div className="sk-line" key={i}><B w={`${[38, 44, 30, 40][i]}%`} h={14} /><B w="34%" h={14} /></div>)}</div>
    <div className="over"><B w={72} h={14} /><div className="marks">{times(6, (i) => <B key={i} w={28} h={28} r="50%" />)}</div></div>
  </section>
);
export const BoutSkeleton = () => <header className="bout" aria-hidden="true"><h1><span><B w={120} h={14} /></span><i>v</i><span><B w={120} h={14} /></span></h1></header>;
/** The ground before the 3D one is ready: the same place, out of focus. */
export const GroundSkeleton = () => <div className="sk-ground" aria-hidden="true" />;

/** The whole match page, for the moment between tapping "Watch live" and the page arriving. */
export const MatchSkeleton = ({ big }: { big: boolean }) => (
  <div className={`match tab-live ${big ? 'big' : ''}`}>
    <header className="topbar"><B w={150} h={20} /><nav><B w={150} h={20} /></nav></header>
    <section className="watch"><BoutSkeleton /><div className="arena"><div className="stage"><GroundSkeleton /></div></div><BoardSkeleton /></section>
    <div className="panel"><main id="content"><TabSkeleton tab="live" /></main></div>
  </div>
);
/** Rows of the page that lists the matches. */
export const MatchesSkeleton = () => <Waiting say="Loading matches"><div className="sk-card">{times(4, (i) => <div className="sk-line" key={i}><B w={20} h={20} /><B w={`${[34, 42, 30, 38][i]}%`} s={{ marginRight: 'auto' }} /><B w={64} /></div>)}</div></Waiting>;
export const LinesSkeleton = ({ n = 3, say = 'Loading' }: { n?: number; say?: string }) => <Waiting say={say}>{times(n, (i) => <div className="sk-line" key={i}><B w={`${[56, 44, 62][i % 3]}%`} h={18} /><B w={54} h={18} /></div>)}</Waiting>;
/** One number on its way. */
export const Dots = () => <B w={52} h={28} />;
/** A sheet on its way, on a slow network. */
export const SheetSkeleton = () => <div className="sk-sheet" role="status" aria-label="Opening"><div><B w="54%" h={26} /><B h={44} r={10} /><B h={44} r={10} /><B w="72%" /></div></div>;
