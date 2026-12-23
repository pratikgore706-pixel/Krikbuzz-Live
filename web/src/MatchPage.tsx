import { useEffect, useState } from 'react';
import { TEAMS } from '@shared/teams';
import { lineFor } from '@shared/commentary';
import { catchUpFromLastVisit, get, go, loadLeaders, loadMatch, onBall, openSheet, set, useStore, type Tab } from './store';
import { startLive } from './live';
import { OverBoard, Stage } from './Stage';
import { LiveTab } from './LiveTab';
import { CardTab } from './Scorecard';
import { PredictCard, PredictTab } from './Predict';
import { AskTab, ChatTab } from './Talk';
import { Sheets } from './Sheets';
import { Icon } from './bits';
import { ballSound, setSound } from './sound';
import { hush, speak } from './voice';

const TABS: { id: Tab; label: string }[] = [{ id: 'live', label: 'Live' }, { id: 'card', label: 'Scorecard' }, { id: 'predict', label: 'Predict' }, { id: 'chat', label: 'Chat' }, { id: 'ask', label: 'Ask' }];
const wideQuery = matchMedia('(min-width: 1040px)');

export function MatchPage({ id }: { id: string }) {
  const { status, error, conn, tab, viewers, game, themePref, sound, voice, user, toast, unread } = useStore();
  const [wide, setWide] = useState(wideQuery.matches);
  const [side, setSide] = useState<Tab>('ask');
  useEffect(() => { const f = () => setWide(wideQuery.matches); wideQuery.addEventListener('change', f); return () => wideQuery.removeEventListener('change', f); }, []);

  useEffect(() => {
    let stop: (() => void) | undefined, dead = false;
    const raw = localStorage.getItem(`kb.seen.${id}`), seen = raw ? JSON.parse(raw) : null;
    set({ matchId: id, tab: 'live', chat: [], chatState: 'idle', qa: [], mine: get().mine, leaders: null, shots: null, catchUp: null });
    void loadMatch(id).then((ok) => {
      if (dead || (!ok && get().error === 'no_match')) return;
      stop = startLive();
      void catchUpFromLastVisit(seen);
      void loadLeaders();
    });
    return () => { dead = true; stop?.(); hush(); };
  }, [id]);

  useEffect(() => onBall((b) => {
    if (get().sound) ballSound(b);
    if (get().voice) setTimeout(() => get().voice && speak(lineFor(get().balls.find((x) => x.seq === b.seq) ?? b, get().lang), get().lang, !!b.wicket || !!b.boundary), 450);
  }), []);

  const theme = themePref === 'auto' ? (game?.current.no === 2 ? 'night' : 'day') : themePref;
  document.documentElement.dataset.theme = theme;
  useEffect(() => { document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'night' ? '#0c1744' : '#8fcdee'); }, [theme]);
  useEffect(() => { if (game) document.title = `${TEAMS[game.current.batting].city} ${game.current.runs}/${game.current.wickets} | Krikbuzz Live`; }, [game]);

  const main = wide && tab !== 'card' ? 'live' : tab;
  const open = (t: Tab) => { set({ tab: t, ...(t === 'chat' ? { unread: 0 } : {}) }); if (!wide) scrollTo({ top: 0 }); };
  const body = (t: Tab) => (t === 'live' ? <LiveTab /> : t === 'card' ? <CardTab /> : t === 'predict' ? <PredictTab /> : t === 'chat' ? <ChatTab /> : <AskTab />);

  return (
    <div className={`match tab-${main}`}>
      <a className="skip" href="#content">Skip to the commentary</a>
      <header className="top">
        <button className="icon glass" onClick={() => go('/')} aria-label="All matches"><Icon name="back" /></button>
        <h1 className="sr">{game ? `${TEAMS[game.meta.teams[0]].name} against ${TEAMS[game.meta.teams[1]].name}, live` : 'Live match'}</h1>
        {status !== 'error' && <p className="fans" title="Fans watching now"><i className={`pulse ${conn}`} />{status === 'waiting' ? <b>Not started</b> : conn === 'live' ? <><b>Live</b> {viewers > 0 && <span>{viewers.toLocaleString('en-IN')} watching</span>}</> : <b>{conn === 'tunnel' ? 'No network' : conn === 'lost' ? 'Reconnecting' : 'Connecting'}</b>}</p>}
        <div>
          <button className={`icon glass ${voice ? 'on' : ''}`} aria-pressed={voice} aria-label="Speak the commentary" onClick={() => { const v = !voice; set({ voice: v }); if (v && get().balls.length) speak(lineFor(get().balls.at(-1)!, get().lang), get().lang); else hush(); }}><Icon name="voice" /></button>
          <button className={`icon glass ${sound ? 'on' : ''}`} aria-pressed={sound} aria-label="Stadium sound" onClick={() => { set({ sound: !sound }); setSound(!sound); }}><Icon name={sound ? 'sound' : 'mute'} /></button>
          <button className="icon glass" aria-label={user ? `Settings, logged in as ${user.name}` : 'Settings and login'} onClick={() => openSheet({ kind: 'settings' })}><Icon name="gear" /></button>
        </div>
      </header>

      {status === 'error' ? (
        <main className="full" id="content"><h1>{error === 'no_match' ? 'There is no match here' : 'The match could not load'}</h1><p>{error === 'no_match' ? 'The link may be old. The demo match is always on.' : error}</p>
          {error === 'no_match' ? <button className="primary" onClick={() => go('/m/demo')}>Watch the demo match</button> : <button className="primary" onClick={() => location.reload()}>Try again</button>}</main>
      ) : status === 'waiting' ? (
        <main className="full" id="content"><h1>This match has not started</h1><p>It begins when the match admin says so, and this page will come alive by itself.</p>
          {user?.role === 'admin' ? <button className="primary" onClick={() => openSheet({ kind: 'director' })}>Match control</button> : <button className="primary" onClick={() => go('/m/demo')}>Watch the demo match meanwhile</button>}</main>
      ) : (
        <>
          <div className="arena"><Stage />{main !== 'live' && !wide ? null : <OverBoard />}</div>
          {wide && <nav className="tabs" aria-label="Match">{TABS.slice(0, 2).map((t) => <button key={t.id} aria-current={main === t.id ? 'page' : undefined} onClick={() => open(t.id)}>{t.id === 'live' ? 'Ball by ball' : t.label}</button>)}</nav>}
          <main id="content" tabIndex={-1}>{status === 'loading' ? <Loading /> : body(main)}</main>
          {wide && (
            <aside aria-label="Take part">
              {status === 'ready' && <div className="pin"><PredictCard /></div>}
              <nav className="tabs" aria-label="Take part">{[TABS[4]!, TABS[3]!, { id: 'predict' as Tab, label: 'Leaderboard' }].map((t) => <button key={t.id} aria-current={side === t.id ? 'page' : undefined} onClick={() => { setSide(t.id); set({ tab: tab === 'card' ? 'card' : 'live', ...(t.id === 'chat' ? { unread: 0 } : {}) }); }}>{t.label}{t.id === 'chat' && unread > 0 && side !== 'chat' && <em>{Math.min(99, unread)}</em>}</button>)}</nav>
              <div className="side-body">{status === 'ready' && (side === 'predict' ? <PredictTab bare /> : body(side))}</div>
            </aside>
          )}
          {!wide && (
            <nav className="dock" aria-label="Match sections">{TABS.map((t) => (
              <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => open(t.id)}><Icon name={t.id} /><span>{t.label}</span>{t.id === 'chat' && unread > 0 && <em aria-label={`${unread} new messages`}>{Math.min(99, unread)}</em>}</button>
            ))}</nav>
          )}
        </>
      )}
      {toast && <p className={`toast ${toast.tone ?? ''}`} key={toast.id} role="status">{toast.text}</p>}
      <Sheets />
    </div>
  );
}
const Loading = () => <div className="skel page" role="status" aria-label="Loading the match"><i /><i /><i /><i /><i /></div>;
