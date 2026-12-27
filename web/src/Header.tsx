/** The bar at the top of every page: where you are, the dark theme switch, and where your own things live. */
import type { ReactNode } from 'react';
import { go, openSheet, setTheme, toast, useStore } from './store';
import { Avatar, Icon, Logo } from './bits';

const home = (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go('/'); scrollTo(0, 0); };

export function Header({ back, title, children }: { back?: boolean; title?: ReactNode; children?: ReactNode }) {
  const { user, theme } = useStore(), dark = theme === 'night';
  return (
    <header className={`topbar ${back ? 'has-back' : ''}`}>
      <a className="brand" href="/" onClick={home} aria-label={back ? 'Krikbuzz Live, back to all matches' : 'Krikbuzz Live, home'}>
        {back && <Icon name="back" size={20} />}<Logo alive /><b>Krikbuzz Live</b>
      </a>
      {title}
      <nav aria-label="Main">
        {children}
        <button className="dark-switch" role="switch" aria-checked={dark} aria-label="Dark theme" onClick={() => { setTheme(dark ? 'day' : 'night'); if (!back) toast(dark ? 'The match page is light now. This page is always at night.' : 'The match page is dark now, like this one.'); }}><span>Dark</span><i><Icon name={dark ? 'moon' : 'sun'} size={15} /></i></button>
        {!user && <button className="btn login" onClick={() => openSheet({ kind: 'login', mode: 'login' })}>Log in</button>}
        <button className="mine-btn" onClick={() => openSheet({ kind: 'menu' })} aria-label={user ? `Your profile and settings, ${user.name}` : 'Settings'} aria-haspopup="dialog">
          {user ? <Avatar id={user.id} name={user.name} /> : <i className="avatar none"><Icon name="gear" size={21} /></i>}
        </button>
      </nav>
    </header>
  );
}
