import { useMemo } from 'react';
import { insights } from '@shared/insights';
import { isWide, set, useShown, useStore } from './store';
import { Icon } from './bits';

export const useInsights = () => { const { game, balls } = useShown(); return useMemo(() => (game ? insights(game, balls) : []), [game, balls]); };

/** The single most interesting thing right now, for the commentary screen. */
export function TopInsight() {
  const x = useInsights()[0], simple = useStore((s) => s.simple);
  if (!x) return null;
  return (
    <button className="nudge" onClick={() => { set({ tab: 'insights' }); if (!isWide()) scrollTo(0, 0); }}>
      <Icon name="insights" size={24} /><span><b>{x.title}</b><small>{simple ? x.simple : x.text}</small></span><Icon name="next" size={18} />
    </button>
  );
}

