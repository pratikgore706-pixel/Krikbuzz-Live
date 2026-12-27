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

const Rows = ({ n = 6 }: { n?: number }) => <>{times(n, (i) => <div className="sk-row" key={i}><B w={26} h={13} /><B w={34} h={34} r="50%" /><B w={`${[62, 78, 54, 70, 48, 66][i % 6]}%`} h={16} /></div>)}</>;
const Live = () => <>
  <div className="sk-card sk-latest"><B w={96} h={96} r={18} /><div><B w={110} h={30} r={15} /><B h={20} /><B w="64%" h={20} /><B w="46%" h={13} /></div></div>
  <div className="sk-card"><B w="58%" h={18} /><div className="sk-trio">{times(3, (i) => <B key={i} h={46} r={13} />)}</div></div>
  <B w={130} h={22} s={{ marginTop: 10 }} /><Rows />
</>;
const Insights = () => <>
  <B w={150} h={22} /><div className="sk-card"><B w="70%" h={22} /><B w="88%" /><B w={130} h={40} r={12} /></div>
  <div className="sk-four">{times(4, (i) => <div key={i}><B w="52%" h={13} /><B w="66%" h={28} /><B w="40%" h={13} /></div>)}</div>
  <div className="sk-card"><B w={190} h={20} /><B h={190} r={12} /></div>
</>;
const Card = () => <><B h={46} r={12} s={{ maxWidth: 460 }} />{times(2, (k) => <div className="sk-card" key={k}><B w={140} h={20} />{times(6, (i) => <div className="sk-line" key={i}><B w={`${[44, 58, 39, 52, 47, 61][i]}%`} /><B w={110} /></div>)}</div>)}</>;
/** Three steps and a list, as the table will be. */
export const LeadersSkeleton = () => <Waiting say="Loading the leaderboard" className="sk-leaders"><div className="sk-podium">{[74, 104, 58].map((h) => <div key={h}><B w={52} h={52} r="50%" /><B w={64} h={13} /><B h={h} r="14px 14px 0 0" /></div>)}</div>{times(4, (i) => <div className="sk-line" key={i}><B w={`${[42, 55, 36, 48][i]}%`} h={18} /><B w={40} h={22} /></div>)}</Waiting>;
const Predict = () => <div className="sk-two"><div className="sk-card"><B w={120} h={15} /><B w="66%" h={26} /><div className="sk-trio">{times(3, (i) => <B key={i} h={124} r={18} />)}</div><B w="72%" /></div><LeadersSkeleton /></div>;
export const ChatSkeleton = () => <Waiting say="Loading the chat" className="sk-chat">{[[46, 0], [64, 0], [38, 1], [55, 0], [30, 1]].map(([w, me], i) => <div key={i} className={me ? 'me' : ''}>{!me && <B w={24} h={24} r="50%" />}<B w={`${w}%`} h={42} r={18} /></div>)}</Waiting>;

const BODY: Record<Tab, () => ReactNode> = { live: Live, insights: Insights, card: Card, predict: Predict, chat: ChatSkeleton };
export const TabSkeleton = ({ tab }: { tab: Tab }) => { const T = BODY[tab]; return <Waiting say="Loading the match">{<T />}</Waiting>; };

/** The board under the ground: the score in the middle, a player on each side, and six balls. */
export const BoardSkeleton = () => (
  <section className="scoreboard sk-board" aria-hidden="true">
    <div className="side"><B w={170} h={20} /><B w={190} h={66} r={14} /><B w="70%" /></div>
    <div className="duel bat"><B w={84} h="86%" r={26} /><div><B w={56} h={13} /><B w={92} h={20} /><B w={70} h={24} /></div></div>
    <div className="duel bowl"><div><B w={56} h={13} /><B w={92} h={20} /><B w={70} h={24} /></div><B w={84} h="86%" r={26} /></div>
    <div className="over"><B w={76} h={15} /><div className="marks">{times(6, (i) => <B key={i} w={34} h={34} r="50%" />)}</div></div>
  </section>
);
export const BoutSkeleton = () => <header className="bout wait"><h1 className="sr">Live match</h1><div aria-hidden="true"><p><B w={30} h={30} r={9} /><B w={118} h={17} r={8} /></p><p><B w={118} h={17} r={8} /><B w={30} h={30} r={9} /></p></div></header>;
/** The ground before the 3D one is ready: the same place, out of focus. */
export const GroundSkeleton = () => <div className="sk-ground" aria-hidden="true" />;

/** The whole match page, for the moment between tapping "Watch live" and the page arriving. */
export const MatchSkeleton = ({ big }: { big: boolean }) => (
  <div className={`match tab-live ${big ? 'big' : ''}`}>
    <header className="topbar"><B w={170} h={30} r={15} /><nav><B w={150} h={34} r={17} /></nav></header>
    <section className="watch"><BoutSkeleton /><div className="arena"><div className="stage"><GroundSkeleton /></div></div><BoardSkeleton /></section>
    <div className="panel"><main id="content"><TabSkeleton tab="live" /></main></div>
  </div>
);
/** The earlier matches in the list on the front page, and the match cards above them. */
export const MatchesSkeleton = () => <Waiting say="Loading matches"><div className="sk-card">{[0, 1].map((i) => <div className="sk-line" key={i}><B w={42} h={42} r={13} /><B w="50%" h={20} s={{ marginRight: 'auto' }} /><B w={90} h={34} /></div>)}<B h={54} r={17} /></div></Waiting>;
export const EarlierSkeleton = () => <Waiting say="Loading finished matches"><B w="70%" h={26} />{times(3, (i) => <div className="sk-old" key={i}>{[0, 1].map((k) => <div className="sk-line" key={k}><B w={28} h={28} r={9} /><B w={`${48 - k * 8}%`} h={16} s={{ marginRight: 'auto' }} /><B w={66} h={22} /></div>)}</div>)}</Waiting>;
export const LinesSkeleton = ({ n = 3, say = 'Loading' }: { n?: number; say?: string }) => <Waiting say={say}>{times(n, (i) => <div className="sk-line" key={i}><B w={`${[56, 44, 62][i % 3]}%`} h={18} /><B w={54} h={18} /></div>)}</Waiting>;
/** One number on its way. */
export const Dots = () => <B w={52} h={28} />;
/** A sheet on its way, on a slow network. */
export const SheetSkeleton = () => <div className="sk-sheet" role="status" aria-label="Opening"><div><B w="54%" h={26} /><B h={54} r={16} /><B h={54} r={16} /><B w="72%" /></div></div>;
