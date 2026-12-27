/** Parts of the app that are fetched on their own. */
import { lazy, useState, type ComponentType } from 'react';

type Load<P> = () => Promise<{ default: ComponentType<P> }>;
function later<P extends object = object>(load: Load<P>) {
  let here: ComponentType<P> | null = null;
  const fetch = () => load().then((m) => { here = m.default; return m; }), Slow = lazy(fetch) as unknown as ComponentType<P>;
  const Part = (props: P) => {
    const [It] = useState<ComponentType<P>>(() => here ?? Slow);
    return <It {...props} />;
  };
  return Object.assign(Part, { fetch });
}

export const MatchPage = later<{ id: string }>(() => import('./MatchPage'));
export const Landing = later<{ go: (path: string) => void }>(() => import('./Landing'));
export const Matches = later(() => import('./Matches'));
export const Sheets = later(() => import('./Sheets'));
export const AskWindow = later(() => import('./AskWindow'));
export const ChatTab = later(() => import('./Talk'));
export const CardTab = later(() => import('./Scorecard'));
export const InsightsTab = later(() => import('./Insights'));
export const Tour = later(() => import('./Tour'));

const quiet = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 1200));
export function fetchRest() {
  const list = [MatchPage, Matches, Sheets, AskWindow, ChatTab, CardTab, InsightsTab, Tour];
  const next = () => { const p = list.shift(); if (p) quiet(() => void p.fetch().then(next, next)); };
  next();
}
