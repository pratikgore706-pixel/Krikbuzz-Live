/** The bar at the top of every page: home, all the matches, the dark theme switch, and where your own things live. */
import type { ReactNode } from 'react';
import { go, isPast, openSheet, setTheme, toast, useStore } from './store';
import { Avatar, Icon, Logo } from './bits';

const to = (path: string) => (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(path); scrollTo(0, 0); };

export function Header({ match, children }: { /** The match page shows the switch between the live match and the list. There a phone needs the room, so only the mark is shown. */ match?: boolean; children?: ReactNode }) {
  const { user, theme } = useStore(), dark = theme === 'night';
  // The live match and the list of matches are one tap apart, both ways. A finished match belongs to the list.
  const list = location.pathname === '/matches', live = !!match && !isPast(location.pathname.slice(3));
  return (
    <header className={`topbar ${match || list ? 'in-match' : ''}`}>
      <a className="brand" href="/" onClick={to('/')} aria-label="Krikbuzz Live, home"><Logo /><b>Krikbuzz Live</b></a>
      {match || list ? (
        <div className="flip" role="group" aria-label="Live match or all matches">
          <a href="/m/demo" onClick={to('/m/demo')} aria-current={live ? 'page' : undefined}><i className="pulse live" />Live</a>
          <a href="/matches" onClick={to('/matches')} aria-current={live ? undefined : list ? 'page' : 'true'}>Matches</a>
        </div>
      ) : <a className="btn to-matches" href="/matches" onClick={to('/matches')}>Matches</a>}
      <nav aria-label="Main">
        {children}
        <button className="dark-switch" role="switch" aria-checked={dark} aria-label="Dark theme" onClick={() => { setTheme(dark ? 'day' : 'night'); if (location.pathname === '/') toast(dark ? 'The match pages are light now. This page is always at night.' : 'The match pages are dark now, like this one.'); }}><Icon name="moon" size={16} /><span>Dark</span><i /></button>
        {!user && <button className="btn login" onClick={() => openSheet({ kind: 'login', mode: 'login' })}>Log in</button>}
        <button className="mine-btn" onClick={() => openSheet({ kind: 'menu' })} aria-label={user ? `Your profile and settings, ${user.name}` : 'Settings'} aria-haspopup="dialog">
          {user ? <Avatar id={user.id} name={user.name} size={32} /> : <i className="avatar none"><Icon name="gear" size={18} /></i>}
        </button>
      </nav>
    </header>
  );
}
