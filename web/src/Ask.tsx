/** Ask AI: a small round button over the match. The conversation it opens is fetched when the page has gone quiet. */
import { Suspense } from 'react';
import { askNow, useStore } from './store';
import { Logo } from './bits';
import { AskWindow } from './lazy';
import { ChatSkeleton } from './skeleton';

export function AskAi() {
  const { asking, turn, conn, tab } = useStore();
  if (turn) return null;
  return asking ? <Suspense fallback={<section className="ask-win"><ChatSkeleton /></section>}><AskWindow /></Suspense> : (
    <button className={`ask-fab on-${tab}`} onClick={() => askNow()} disabled={conn === 'tunnel'} aria-haspopup="dialog"><Logo size={30} /><span>Ask AI</span></button>
  );
}
