import { Component, StrictMode, Suspense, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/anek-latin/wdth.css';
import '@fontsource-variable/anek-devanagari/wght.css';
import './styles.css';
import './kit.css';
import './board.css';
import './core.css';
import './match.css';
import './ask.css';
import { get, go, loadUser, opensBig, setTheme } from './store';
import { Landing, MatchPage, Matches } from './lazy';
import { MatchSkeleton } from './skeleton';
import { Logo } from './bits';
import { arrived, ready } from './boot';

/** An address that leads nowhere, or a page that broke. Never a blank screen. */
function Lost({ title, text, act, run }: { title: string; text: string; act: string; run: () => void }) {
  useEffect(ready, []);
  return <main className="full lost"><Logo size={48} /><h1>{title}</h1><p>{text}</p><button className="primary" onClick={run}>{act}</button></main>;
}

class Safe extends Component<{ children: ReactNode }, { broke: boolean }> {
  override state = { broke: false };
  static getDerivedStateFromError() { return { broke: true }; }
  override componentDidCatch(e: unknown) { console.error(e); }
  override render() {
    return this.state.broke ? <Lost title="Something broke on this screen" text="The match is still going on. Load the page again and you will get every ball you missed." act="Load again" run={() => location.reload()} /> : this.props.children;
  }
}
// After a new version goes live, a page left open may ask for a part that is no longer there. Loading once more gets the new version.
addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('kb.again') ?? 0);
  if (!navigator.onLine || Date.now() - last < 30_000) return;
  e.preventDefault();
  sessionStorage.setItem('kb.again', String(Date.now()));
  location.reload();
});

function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener('popstate', f); return () => removeEventListener('popstate', f); }, []);
  const m = /^\/m\/([\w-]+)\/?$/.exec(path);
  if (m) return <Suspense fallback={<MatchSkeleton big={opensBig()} />}><MatchPage key={m[1]} id={m[1]!} /></Suspense>;
  if (/^\/matches\/?$/.test(path)) return <Suspense fallback={null}><Matches /></Suspense>;
  if (path === '/') return <Suspense fallback={null}><Landing go={go} /></Suspense>;
  return <Lost title="There is no page here" text="The link may be old or mistyped. The live match is always on." act="Watch the live match" run={() => go('/m/demo')} />;
}
arrived(0.35);
setTheme(get().theme);
void loadUser();
// The loading screen is up, so the page is drawn once, when it is here. If it cannot be fetched, drawing it anyway says so.
const draw = () => { arrived(0.6); createRoot(document.getElementById('root')!).render(<StrictMode><Safe><App /></Safe></StrictMode>); };
(location.pathname.startsWith('/m/') ? MatchPage : location.pathname.startsWith('/matches') ? Matches : Landing).fetch().then(draw, draw);
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
