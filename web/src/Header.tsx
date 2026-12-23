/** The bar at the top of every page: where you are, and where your own things live. */
import type { ReactNode } from 'react';
import { go, openSheet, useStore } from './store';
import { Avatar, Icon, Logo } from './bits';

const home = (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go('/'); scrollTo(0, 0); };

export function Header({ back, title, children }: { back?: boolean; title?: ReactNode; children?: ReactNode }) {
  const { user } = useStore();
  return (
    <header className={`topbar ${back ? 'has-back' : ''}`}>
      <a className="brand" href="/" onClick={home} aria-label={back ? 'Krikbuzz Live, back to all matches' : 'Krikbuzz Live, home'}>
        {back && <Icon name="back" size={20} />}<Logo /><b>Krikbuzz Live</b>
      </a>
      {title}
      <nav aria-label="Main">
        {children}
        {!user && <button className="btn login" onClick={() => openSheet({ kind: 'login', mode: 'login' })}>Log in</button>}
        <button className="mine-btn" onClick={() => openSheet({ kind: 'menu' })} aria-label={user ? `Your profile and settings, ${user.name}` : 'Profile and settings'} aria-haspopup="dialog">
          {user ? <Avatar id={user.id} name={user.name} /> : <i className="avatar none"><Icon name="user" size={21} /></i>}
        </button>
      </nav>
    </header>
  );
}
