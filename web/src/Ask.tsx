/** Ask AI: a small button over the match. The conversation it opens is fetched when the page has gone quiet. */
import { Suspense } from 'react';
import { askNow, useStore } from './store';
import { Spark } from './bits';
import { AskWindow } from './lazy';
import { ChatSkeleton } from './skeleton';

export function AskAi() {
  const { asking, turn, conn, tab } = useStore();
  if (turn) return null;
  return asking ? <Suspense fallback={<section className="ask-win"><ChatSkeleton /></section>}><AskWindow /></Suspense> : (
    <button className={`ask-fab on-${tab}`} onClick={() => askNow()} disabled={conn === 'tunnel'} aria-haspopup="dialog"><Spark size={18} /><span>Ask AI</span></button>
  );
}
