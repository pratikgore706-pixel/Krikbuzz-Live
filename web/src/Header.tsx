/** The bar at the top of every page: home, all the matches, the dark theme switch, and where your own things live. */
import type { ReactNode } from 'react';
import { go, openSheet, setTheme, toast, useStore } from './store';
import { Avatar, Icon, Logo } from './bits';

const to = (path: string) => (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(path); scrollTo(0, 0); };

export function Header({ match, children }: { /** On the match page a phone needs the room, so only the mark is shown. */ match?: boolean; children?: ReactNode }) {
  const { user, theme } = useStore(), dark = theme === 'night';
  return (
    <header className={`topbar ${match ? 'in-match' : ''}`}>
      <a className="brand" href="/" onClick={to('/')} aria-label="Krikbuzz Live, home"><Logo /><b>Krikbuzz Live</b></a>
      <a className="btn to-matches" href="/matches" onClick={to('/matches')} aria-current={location.pathname === '/matches' ? 'page' : undefined}>Matches</a>
      <nav aria-label="Main">
        {children}
        <button className="dark-switch" role="switch" aria-checked={dark} aria-label="Dark theme" onClick={() => { setTheme(dark ? 'day' : 'night'); if (location.pathname === '/') toast(dark ? 'The match pages are light now. This page is always at night.' : 'The match pages are dark now, like this one.'); }}><span>Dark</span><i><Icon name={dark ? 'moon' : 'sun'} size={12} /></i></button>
        {!user && <button className="btn login" onClick={() => openSheet({ kind: 'login', mode: 'login' })}>Log in</button>}
        <button className="mine-btn" onClick={() => openSheet({ kind: 'menu' })} aria-label={user ? `Your profile and settings, ${user.name}` : 'Settings'} aria-haspopup="dialog">
          {user ? <Avatar id={user.id} name={user.name} size={32} /> : <i className="avatar none"><Icon name="gear" size={18} /></i>}
        </button>
      </nav>
    </header>
  );
}
