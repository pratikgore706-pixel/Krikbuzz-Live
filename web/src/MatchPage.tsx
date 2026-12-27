import { Suspense, useEffect, useState, type CSSProperties } from 'react';
import { TEAMS } from '@shared/teams';
import { oversText } from '@shared/engine';
import { lineFor } from '@shared/commentary';
import { catchUpFromLastVisit, get, go, isPast, loadLeaders, loadMatch, onBall, opensBig, openSheet, set, setListening, toast, toured, useStore, wideQuery, type Tab } from './store';
import { startLive } from './live';
import { Bout, MiniScore, Scoreboard, Stage } from './Stage';
import { CardTab, ChatTab, InsightsTab, Sheets, Tour, fetchRest } from './lazy';
import { LiveTab, WinBar } from './LiveTab';
import { Header } from './Header';
import { RewindBar } from './Rewind';
import { share } from './share';
import { PredictTab, VerdictCard } from './Predict';
import { AskAi } from './Ask';
import { Divider } from './Divider';
import { SheetSkeleton, TabSkeleton } from './skeleton';
import { ready } from './boot';
import { Icon, Toast } from './bits';
import { ballSound, setSound } from './sound';
import { hush, speak } from './voice';

const TABS: { id: Tab; label: string }[] = [{ id: 'live', label: 'Match' }, { id: 'insights', label: 'Insights' }, { id: 'card', label: 'Scorecard' }, { id: 'predict', label: 'Predict and leaderboard' }, { id: 'chat', label: 'Chat' }];

export default function MatchPage({ id }: { id: string }) {
  const { status, error, tab, tour, sheet, catchUp, game, sound, voice, user, unread, big, text, at } = useStore();
  const [wide, setWide] = useState(wideQuery.matches);
  useEffect(() => { const f = () => { setWide(wideQuery.matches); set({ big: opensBig() }); }; wideQuery.addEventListener('change', f); return () => wideQuery.removeEventListener('change', f); }, []);

  useEffect(() => {
    let stop: (() => void) | undefined, dead = false;
    const raw = localStorage.getItem(`kb.seen.${id}`), seen = raw ? JSON.parse(raw) : null;
    if (get().matchId !== id) set({ status: 'loading', error: null, balls: [], game: null, meta: null });
    set({ matchId: id, tab: TABS.find((t) => `#${t.id}` === location.hash)?.id ?? 'live', chat: [], chatState: 'idle', qa: [], conn: isPast(id) ? 'over' : 'connecting', lostAt: null, mine: get().mine, leaders: null, shots: null, catchUp: null, sheet: null, asking: false, verdict: null, tour: location.hash === '#tour' ? 0 : null, at: null, turn: null, big: opensBig() });
    void loadMatch(id).then((ok) => {
      if (dead || (!ok && get().error === 'no_match')) return;
      if (isPast(id)) return;
      stop = startLive();
      void catchUpFromLastVisit(seen);
      void loadLeaders();
    });
    return () => { dead = true; stop?.(); hush(); };
  }, [id]);

  // The loading screen has done its work: from here on, each part shows its own shape until it is ready.
  useEffect(() => { ready(); fetchRest(); }, []);

  // The guide opens by itself on a live match and on a finished one. It waits until the page is there and nothing else is talking.
  const quiet = status === 'ready' && !sheet && !catchUp && tour == null;
  useEffect(() => {
    if (!quiet || toured(id)) return;
    const t = setInterval(() => { const s = get(); if (s.tab === 'live' && !s.asking && !s.turn && s.at == null && !toured(id)) set({ tour: 0 }); }, 1400);
    return () => clearInterval(t);
  }, [quiet, id]);

  useEffect(() => onBall((b) => {
    // Someone back in over 7 should not hear over 15.
    if (get().at != null) return;
    if (get().sound) ballSound(b);
    if (get().voice) setTimeout(() => get().voice && speak(lineFor(get().balls.find((x) => x.seq === b.seq) ?? b, get().lang), get().lang, !!b.wicket || !!b.boundary), 450);
  }), []);

  // The match is heard from the start. Browsers stay silent until the first press or key, so the crowd joins in then.
  useEffect(() => {
    if (isPast(id)) return;
    const start = (e?: Event) => { if (!(e?.target as Element | null)?.closest?.('.listen')) setSound(get().sound); };
    if (navigator.userActivation?.hasBeenActive) start();
    for (const e of ['pointerup', 'keydown']) addEventListener(e, start, { once: true });
    return () => { for (const e of ['pointerup', 'keydown']) removeEventListener(e, start); setSound(false); };
  }, [id]);
  const listen = () => {
    if (!voice && !sound) return openSheet({ kind: 'listen' });
    setListening({ voice: false, sound: false });
    setSound(false);
    hush();
    toast('Listening is off. Press Listen to turn it on.');
  };

  useEffect(() => { if (game) document.title = `${TEAMS[game.current.batting].city} ${game.current.runs}/${game.current.wickets} (${oversText(game.current.legal)}) ${isPast(id) ? 'finished' : 'live'} | Krikbuzz Live`; }, [game]);

  const open = (t: Tab) => { set({ tab: t, ...(t === 'chat' ? { unread: 0 } : {}) }); if (!wide) scrollTo({ top: 0 }); };
  const tabs = TABS.filter((t) => !isPast(id) || (t.id !== 'predict' && t.id !== 'chat'));
  // A floating pill in a strip of its own: down the right edge on a computer, under the thumb on a phone. It never lies over the match.
  const sections = (
    <nav className={`sections ${wide ? 'rail' : 'dock'}`} aria-label="Match sections" style={{ '--on': tabs.findIndex((t) => t.id === tab), '--of': tabs.length } as CSSProperties}><i aria-hidden="true" />{tabs.map((t) => (
      <button key={t.id} className={t.id === 'predict' ? 'long' : undefined} aria-current={tab === t.id ? 'page' : undefined} onClick={() => open(t.id)}>
        <Icon name={t.id} size={22} /><span>{t.id === 'live' && wide ? 'Commentary' : t.label}</span>{t.id === 'chat' && unread > 0 && <em aria-label={`${unread} new messages`}>{Math.min(99, unread)}</em>}
      </button>
    ))}</nav>
  );
  const body = status === 'loading' ? <TabSkeleton tab={tab} /> : tab === 'live' ? <LiveTab wide={wide} /> : tab === 'insights' ? <InsightsTab /> : tab === 'card' ? <CardTab /> : tab === 'predict' ? <PredictTab /> : <ChatTab />;

  return (
    <div className={`match tab-${tab} ${big ? 'big' : ''} ${at != null ? 'past' : ''} ${text === 'large' ? 'large' : ''}`}>
      <a className="skip" href="#content">Skip to the commentary</a>
      <Header match>
        {status !== 'error' && status !== 'waiting' && <>
          {!wide && tab === 'live' && <MiniScore />}
          <button className="btn roomy" onClick={() => set({ tour: 0 })}><Icon name="help" size={18} />Guide</button>
          <button className={`btn listen ${voice || sound ? 'on' : ''}`} aria-pressed={voice || sound} aria-label="Listen" onClick={listen}><Icon name={voice || sound ? 'sound' : 'mute'} size={18} /><span>Listen</span></button>
          <button className="btn roomy" onClick={() => void share()}><Icon name="share" size={18} />Share</button>
        </>}
      </Header>

      {status === 'error' ? (
        <main className="full" id="content"><h2>{error !== 'no_match' ? 'The match could not load' : isPast(id) ? 'This match is no longer kept' : 'There is no match here'}</h2><p>{error !== 'no_match' ? error : isPast(id) ? 'Finished matches stay for about a day. Newer ones are on the matches page.' : 'The link may be old or mistyped.'}</p>
          {error === 'no_match' ? <div className="two-ways"><button className="primary" onClick={() => go('/matches')}>See all matches</button><button className="second" onClick={() => go('/m/demo')}>Watch the live match</button></div> : <button className="primary" onClick={() => location.reload()}>Try again</button>}</main>
      ) : status === 'waiting' ? (
        <main className="full" id="content"><h2>This match has not started</h2><p>It begins when the match admin says so, and this page will come alive by itself.</p>
          {user?.role === 'admin' ? <button className="primary" onClick={() => openSheet({ kind: 'director' })}>Match control</button> : <button className="primary" onClick={() => go('/m/demo')}>Watch the demo match meanwhile</button>}</main>
      ) : (
        <>
          <section className="watch" aria-label="The match now"><Bout /><div className="arena"><Stage /></div>{at != null && <RewindBar />}<Scoreboard />{wide && status === 'ready' && <WinBar />}</section>
          {wide && big && <section className="sides-size" aria-label="Size of the two sides"><Divider /></section>}
          <div className="panel">
            <main id="content" tabIndex={-1} key={tab}><Suspense fallback={<TabSkeleton tab={tab} />}>{body}</Suspense></main>
          </div>
          {sections}
        </>
      )}
      {status === 'ready' && <AskAi />}
      <VerdictCard />
      <Toast />
      {(sheet || catchUp) && <Suspense fallback={sheet && <SheetSkeleton />}><Sheets /></Suspense>}
      {status === 'ready' && tour != null && <Suspense fallback={null}><Tour /></Suspense>}
    </div>
  );
}
