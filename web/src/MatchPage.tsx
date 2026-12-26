import { useEffect, useState } from 'react';
import { TEAMS } from '@shared/teams';
import { oversText } from '@shared/engine';
import { lineFor } from '@shared/commentary';
import { catchUpFromLastVisit, get, go, isPast, loadLeaders, loadMatch, onBall, opensBig, openSheet, set, useShown, useStore, wideQuery, type Tab } from './store';
import { startLive } from './live';
import { MiniScore, Scoreboard, Stage } from './Stage';
import { InsightsTab } from './Insights';
import { LiveTab, WinBar } from './LiveTab';
import { Header } from './Header';
import { RewindBar } from './Rewind';
import { Tour } from './Tour';
import { share } from './Menu';
import { CardTab } from './Scorecard';
import { PredictTab } from './Predict';
import { AskTab, ChatTab } from './Talk';
import { Sheets } from './Sheets';
import { Icon, Toast } from './bits';
import { ballSound } from './sound';
import { hush, speak } from './voice';

const TABS: { id: Tab; label: string }[] = [{ id: 'live', label: 'Match' }, { id: 'insights', label: 'Insights' }, { id: 'card', label: 'Scorecard' }, { id: 'predict', label: 'Predict' }, { id: 'chat', label: 'Chat' }, { id: 'ask', label: 'Ask' }];

export function MatchPage({ id }: { id: string }) {
  const { status, error, tab, game, themePref, sound, voice, user, unread, big, text, at } = useStore();
  const shown = useShown().game;
  const [wide, setWide] = useState(wideQuery.matches);
  useEffect(() => { const f = () => { setWide(wideQuery.matches); set({ big: opensBig() }); }; wideQuery.addEventListener('change', f); return () => wideQuery.removeEventListener('change', f); }, []);

  useEffect(() => {
    let stop: (() => void) | undefined, dead = false;
    const raw = localStorage.getItem(`kb.seen.${id}`), seen = raw ? JSON.parse(raw) : null;
    if (get().matchId !== id) set({ status: 'loading', error: null, balls: [], game: null, meta: null });
    set({ matchId: id, tab: 'live', chat: [], chatState: 'idle', qa: [], conn: isPast(id) ? 'over' : 'connecting', lostAt: null, mine: get().mine, leaders: null, shots: null, catchUp: null, sheet: null, tour: null, at: null, turn: null, big: opensBig() });
    void loadMatch(id).then((ok) => {
      if (dead || (!ok && get().error === 'no_match')) return;
      if (isPast(id)) return;
      stop = startLive();
      void catchUpFromLastVisit(seen);
      void loadLeaders();
    });
    return () => { dead = true; stop?.(); hush(); };
  }, [id]);

  useEffect(() => onBall((b) => {
    // Someone back in over 7 should not hear over 15.
    if (get().at != null) return;
    if (get().sound) ballSound(b);
    if (get().voice) setTimeout(() => get().voice && speak(lineFor(get().balls.find((x) => x.seq === b.seq) ?? b, get().lang), get().lang, !!b.wicket || !!b.boundary), 450);
  }), []);

  const theme = themePref === 'auto' ? (shown?.current.no === 2 ? 'night' : 'day') : themePref;
  document.documentElement.dataset.theme = theme;
  useEffect(() => { document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()); }, [theme]);
  useEffect(() => { if (game) document.title = `${TEAMS[game.current.batting].city} ${game.current.runs}/${game.current.wickets} (${oversText(game.current.legal)}) ${isPast(id) ? 'finished' : 'live'} | Krikbuzz Live`; }, [game]);

  const open = (t: Tab) => { set({ tab: t, ...(t === 'chat' ? { unread: 0 } : {}) }); if (!wide) scrollTo({ top: 0 }); };
  const sections = (
    <nav className={`sections ${wide ? 'tabs' : 'dock'}`} aria-label="Match sections">{TABS.filter((t) => !isPast(id) || (t.id !== 'predict' && t.id !== 'chat')).map((t) => (
      <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => open(t.id)}>
        <Icon name={t.id} size={wide ? 20 : 22} /><span>{t.id === 'live' && wide ? 'Commentary' : t.label}</span>{t.id === 'chat' && unread > 0 && <em aria-label={`${unread} new messages`}>{Math.min(99, unread)}</em>}
      </button>
    ))}</nav>
  );
  const body = status === 'loading' ? <Loading /> : tab === 'live' ? <LiveTab wide={wide} /> : tab === 'insights' ? <InsightsTab /> : tab === 'card' ? <CardTab /> : tab === 'predict' ? <PredictTab /> : tab === 'chat' ? <ChatTab /> : <AskTab />;
  const names = game?.meta.teams.map((t) => TEAMS[t].name);

  return (
    <div className={`match tab-${tab} ${big ? 'big' : ''} ${at != null ? 'past' : ''} ${text === 'large' ? 'large' : ''}`}>
      <a className="skip" href="#content">Skip to the commentary</a>
      <Header back title={<h1>{names ? <>{names[0]} <span>against</span> {names[1]}</> : 'Live match'}</h1>}>
        {status !== 'error' && status !== 'waiting' && <>
          {!wide && tab === 'live' && <MiniScore />}
          <button className="btn" onClick={() => openSheet({ kind: 'guide' })}><Icon name="help" size={20} />Guide</button>
          <button className={`btn ${voice || sound ? 'on' : ''}`} onClick={() => openSheet({ kind: 'listen' })}><Icon name={voice || sound ? 'sound' : 'mute'} size={20} />Listen</button>
          <button className="btn roomy" onClick={() => void share()}><Icon name="share" size={20} />Share</button>
        </>}
      </Header>

      {status === 'error' ? (
        <main className="full" id="content"><h2>{error === 'no_match' ? 'There is no match here' : 'The match could not load'}</h2><p>{error === 'no_match' ? 'The link may be old. The demo match is always on.' : error}</p>
          {error === 'no_match' ? <button className="primary" onClick={() => go('/m/demo')}>Watch the demo match</button> : <button className="primary" onClick={() => location.reload()}>Try again</button>}</main>
      ) : status === 'waiting' ? (
        <main className="full" id="content"><h2>This match has not started</h2><p>It begins when the match admin says so, and this page will come alive by itself.</p>
          {user?.role === 'admin' ? <button className="primary" onClick={() => openSheet({ kind: 'director' })}>Match control</button> : <button className="primary" onClick={() => go('/m/demo')}>Watch the demo match meanwhile</button>}</main>
      ) : (
        <>
          <section className="watch" aria-label="The match now"><Stage />{at != null && <RewindBar />}<Scoreboard />{wide && status === 'ready' && <WinBar />}</section>
          <div className="panel">
            {wide && sections}
            <main id="content" tabIndex={-1} key={tab}>{body}</main>
          </div>
          {!wide && sections}
        </>
      )}
      <Toast />
      <Sheets />
      {status === 'ready' && <Tour />}
    </div>
  );
}
const Loading = () => <div className="skel page" role="status" aria-label="Loading the match"><i /><i /><i /><i /><i /></div>;
