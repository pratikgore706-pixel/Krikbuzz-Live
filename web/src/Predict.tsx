import { useEffect, useState } from 'react';
import { BUCKETS, type Bucket } from '@shared/types';
import { bucketOf, type GameState } from '@shared/engine';
import { TEAMS } from '@shared/teams';
import { api } from './api';
import { get, loadLeaders, set, toast, useStore, withUser, type Prediction } from './store';
import { Avatar, Icon } from './bits';
import { Picks } from './Menu';

const NAMES: Record<Bucket, string> = { '0-5': 'Quiet', '6-10': 'Steady', '11+': 'Big' };

/** The next over a fan can still call, and how many balls are left to call it. */
export function openOver(g: GameState) {
  const inn = g.current, o = inn.overs.at(-1), max = g.meta.overs, game = g.meta.game;
  if (g.result) return { game: game + 1, innings: 1, over: 1, left: 0 };
  if (!o) return { game, innings: inn.no, over: 1, left: 0 };
  const left = 6 - o.legal;
  if (o.over < max) return { game, innings: inn.no, over: o.over + 1, left };
  return inn.no === 1 ? { game, innings: 2, over: 1, left } : { game: game + 1, innings: 1, over: 1, left };
}

/** The over that can be called now, what this fan called, and what everyone else did. */
function useCall() {
  const { game, mine, poll, conn, matchId } = useStore();
  const [busy, setBusy] = useState<Bucket | null>(null);
  const next = game && openOver(game);
  const key = next ? `${next.game}.${next.innings}.${next.over}` : '';
  useEffect(() => {
    if (!next) return;
    void api(`/matches/${matchId}/poll?game=${next.game}&innings=${next.innings}&over=${next.over}`).then((r) => set({ poll: { key, counts: r.counts } })).catch(() => {});
  }, [key]);
  if (!game || !next) return null;
  const pick = mine.find((p) => p.game === next.game && p.innings === next.innings && p.over === next.over);
  const counts = poll?.key === key ? poll.counts : null;
  const total = counts ? BUCKETS.reduce((n, b) => n + counts[b], 0) : 0;
  // What this innings has been like so far, for anyone who wants to think before they pick.
  const inn = game.current, past = inn.overs.filter((o) => o.legal >= 6 || o !== inn.overs.at(-1)), seen = (b: Bucket) => past.filter((o) => bucketOf(o.runs) === b).length;
  const side = next.game === game.meta.game ? TEAMS[game.meta.teams[next.innings - 1]!].name : 'the next match';

  const choose = (bucket: Bucket) => withUser('Log in to predict and join the leaderboard.', async () => {
    setBusy(bucket);
    try {
      const { prediction } = await api<{ prediction: Prediction }>(`/matches/${get().matchId}/predictions`, { game: next.game, innings: next.innings, over: next.over, bucket });
      set((s) => ({ mine: [prediction, ...s.mine] }));
      navigator.vibrate?.(12);
      void loadLeaders();
    } catch (e: any) { toast(e.message, 'bad'); } finally { setBusy(null); }
  });
  return { game, next, pick, counts, total, past, seen, side, choose, off: !!pick || !!busy || conn !== 'live' };
}

export function PredictCard() {
  const c = useCall();
  if (!c) return null;
  const { next, pick, counts, total, past, seen, side, choose, off } = c;
  return (
    <section className="predict" aria-label={`Predict over ${next.over}`}>
      <div className="q">
        <h2>How many runs in over {next.over}?</h2>
        <p>{pick ? 'Locked in. Points arrive when the over ends.' : next.left > 0 ? `${next.left} ball${next.left > 1 ? 's' : ''} left to decide` : 'Locks on the very next ball'}</p>
        <div className="fuse" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < next.left ? 'on' : ''} />)}</div>
      </div>
      <div className="buckets" role="group" aria-label={`Runs in over ${next.over} for ${side}`}>
        {BUCKETS.map((b) => {
          const share = total ? Math.round((100 * counts![b]) / total) : 0;
          return (
            <button key={b} className={`bucket ${pick?.bucket === b ? 'mine' : ''}`} disabled={off} aria-pressed={pick?.bucket === b} onClick={() => choose(b)}>
              {pick && <i className="fill" style={{ transform: `scaleY(${share / 100})` }} />}
              <b>{b.replace('-', '–')}</b><span>{pick ? `${share}% of fans` : NAMES[b]}</span>{past.length > 2 && <small>{seen(b)} of {past.length} overs</small>}
            </button>
          );
        })}
      </div>
      {past.length > 0 && <figure className="form">
        <figcaption>Overs so far in this innings</figcaption>
        <ol style={{ gridTemplateColumns: `repeat(${Math.max(10, past.length)}, minmax(0, 1fr))` }}>{past.map((o) => <li key={o.over} data-b={bucketOf(o.runs)} aria-label={`Over ${o.over}, ${o.runs} runs`}><b>{o.runs}</b><i style={{ height: `${6 + Math.min(20, o.runs) * 2.3}px` }} /><small>{o.over}</small></li>)}</ol>
      </figure>}
    </section>
  );
}

/** The same question on the match screen, so nobody has to leave the match to answer it. */
export function QuickPredict() {
  const c = useCall();
  if (!c) return null;
  const { next, pick, side, choose, off } = c;
  return (
    <section className="quick-call" aria-label={`Predict over ${next.over}`}>
      <p><b>How many runs in over {next.over}?</b><small>{pick ? 'Locked in. Points arrive when the over ends' : next.left > 0 ? `${next.left} ball${next.left > 1 ? 's' : ''} left to decide` : 'Locks on the next ball'}</small></p>
      <div role="group" aria-label={`Runs in over ${next.over} for ${side}`}>
        {BUCKETS.map((b) => <button key={b} className={pick?.bucket === b ? 'mine' : ''} disabled={off} aria-pressed={pick?.bucket === b} onClick={() => choose(b)}>{b.replace('-', '–')}</button>)}
      </div>
    </section>
  );
}

export function PredictTab() {
  const { mine, leaders, user } = useStore();
  useEffect(() => { void loadLeaders(); }, []);
  const total = mine.reduce((n, p) => n + (p.points ?? 0), 0);
  return (
    <div className="predict-tab">
      <header className="panel-head"><h2>Predict the next over</h2><p>Pick how many runs you think will come. Right earns 10 points, one box away earns 3. One pick per over, and it cannot be changed.</p></header>
      <PredictCard />
      {user && mine.length > 0 && <section className="mine"><h2>Your picks <small>{total} points</small></h2><Picks list={mine.slice(0, 5)} /></section>}
      <section className="leaders">
        <h2>Leaderboard</h2>
        {!leaders ? <div className="skel lines" aria-label="Loading leaderboard" /> : (<>
          <ol className="podium" aria-label="The top three">{[1, 0, 2].map((k) => { const l = leaders[k]; return (
            <li key={k} className={`p${k + 1} ${l ? '' : 'free'}`}>{l ? <Avatar id={l.userId} name={l.name} size={k ? 44 : 54} /> : <i className="avatar none"><Icon name="user" size={22} /></i>}<span className="nm">{l ? l.name : 'Open'}</span><div><b>{k + 1}</b>{l && <small>{l.points} points</small>}</div></li>
          ); })}</ol>
          {!leaders.length && <p className="empty">Nobody has predicted yet. Call the next over and take first place.</p>}
          <ol>{leaders.slice(0, 20).map((l) => (
            <li key={l.userId} className={`${l.userId === user?.id ? 'me' : ''} ${l.rank === 1 && l.points > 0 ? 'first' : ''}`}>
              <span className="r">{l.rank}</span><span className="nm">{l.name}{l.userId === user?.id && ' (you)'}<small>{l.correct} of {l.predictions} exactly right</small></span><b>{l.points}</b>
            </li>
          ))}</ol>
        </>)}
      </section>
    </div>
  );
}
