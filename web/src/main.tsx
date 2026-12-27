import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/anek-latin/wdth.css';
import '@fontsource-variable/anek-devanagari/wght.css';
import './styles.css';
import './kit.css';
import './board.css';
import './core.css';
import './match.css';
import './ask.css';
import { get, go, loadUser, setTheme } from './store';
import { MatchPage } from './MatchPage';
import { Landing } from './Landing';



function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener('popstate', f); return () => removeEventListener('popstate', f); }, []);
  const m = /^\/m\/([\w-]+)/.exec(path);
  return m ? <MatchPage key={m[1]} id={m[1]!} /> : <Landing go={go} />;
}
setTheme(get().theme);
void loadUser();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
