import { useEffect, useState } from 'react';
import { BUCKETS, type Bucket } from '@shared/types';
import type { GameState } from '@shared/engine';
import { TEAMS } from '@shared/teams';
import { api } from './api';
import { get, isWide, loadLeaders, set, toast, useStore, withUser, type Prediction } from './store';
import { Icon } from './bits';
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

export function PredictCard() {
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
            <button key={b} className={`bucket ${pick?.bucket === b ? 'mine' : ''}`} disabled={!!pick || !!busy || conn !== 'live'} aria-pressed={pick?.bucket === b} onClick={() => choose(b)}>
              {pick && <i className="fill" style={{ transform: `scaleY(${share / 100})` }} />}
              <b>{b.replace('-', '–')}</b><span>{pick ? `${share}% of fans` : NAMES[b]}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** One line on the match screen that leads to the prediction, so the match stays the main thing. */
export function PredictNudge() {
  const { game, mine } = useStore();
  const next = game && openOver(game);
  if (!game || !next) return null;
  const pick = mine.find((p) => p.game === next.game && p.innings === next.innings && p.over === next.over);
  return (
    <button className="nudge" onClick={() => { set({ tab: 'predict' }); if (!isWide()) scrollTo(0, 0); }}>
      <Icon name="predict" size={24} />
      <span><b>{pick ? `You said ${pick.bucket.replace('-', ' to ').replace('11+', '11 or more')} runs in over ${next.over}` : `How many runs in over ${next.over}?`}</b>
        <small>{pick ? 'Points arrive when the over ends' : next.left > 0 ? `Predict it and earn points. ${next.left} ball${next.left > 1 ? 's' : ''} left to decide` : 'Predict it now. It locks on the next ball'}</small></span>
      <Icon name="next" size={18} />
    </button>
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
        {!leaders ? <div className="skel lines" aria-label="Loading leaderboard" /> : !leaders.length ? <p className="empty">Nobody has predicted yet. Call the next over and take first place.</p> : (
          <ol>{leaders.slice(0, 20).map((l) => (
            <li key={l.userId} className={`${l.userId === user?.id ? 'me' : ''} ${l.rank === 1 && l.points > 0 ? 'first' : ''}`}>
              <span className="r">{l.rank}</span><span className="nm">{l.name}{l.userId === user?.id && ' (you)'}<small>{l.correct} of {l.predictions} exactly right</small></span><b>{l.points}</b>
            </li>
          ))}</ol>
        )}
      </section>
    </div>
  );
}
