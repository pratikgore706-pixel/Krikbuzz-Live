import { useEffect, useMemo, useState } from 'react';
import { BUCKETS, type Bucket } from '@shared/types';
import { bucketOf, type GameState } from '@shared/engine';
import { TEAMS } from '@shared/teams';
import { chancesNow, computerPick, duel, streak } from '@shared/rival';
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

/** The computer's picks, each worked out once. */
const picks = new Map<string, Bucket | null>();
function computerSaid(innings: 1 | 2, over: number): Bucket | null {
  const { meta, balls } = get();
  if (!meta) return null;
  const k = `${meta.game}.${innings}.${over}`;
  if (!picks.get(k)) picks.set(k, computerPick(meta, balls, innings, over));
  return picks.get(k)!;
}
const say = (b: Bucket) => b.replace('-', '–');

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
  const computer = pick && next.game === game.meta.game ? computerSaid(next.innings as 1 | 2, next.over) : null;
  return { game, next, pick, computer, counts, total, past, seen, side, choose, off: !!pick || !!busy || conn !== 'live' };
}

export function PredictCard() {
  const c = useCall();
  if (!c) return null;
  const { next, pick, computer, counts, total, past, seen, side, choose, off } = c;
  return (
    <section className="predict" aria-label={`Predict over ${next.over}`}>
      <div className="q">
        <h2>How many runs in over {next.over}?</h2>
        <p>{pick ? (computer ? `Locked in. The computer said ${say(computer)}.` : 'Locked in. Points arrive when the over ends.') : next.left > 0 ? `${next.left} ball${next.left > 1 ? 's' : ''} left to decide` : 'Locks on the very next ball'}</p>
        <div className="fuse" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < next.left ? 'on' : ''} />)}</div>
      </div>
      <div className="buckets" role="group" aria-label={`Runs in over ${next.over} for ${side}`}>
        {BUCKETS.map((b) => {
          const share = total ? Math.round((100 * counts![b]) / total) : 0;
          return (
            <button key={b} className={`bucket ${pick?.bucket === b ? 'mine' : ''}`} disabled={off} aria-pressed={pick?.bucket === b} onClick={() => choose(b)}>
              {pick && <i className="fill" style={{ transform: `scaleY(${share / 100})` }} />}
              <b>{b.replace('-', '–')}</b>{computer === b && <em>Computer</em>}<span>{pick ? `${share}% of fans` : NAMES[b]}</span>{past.length > 2 && <small>{seen(b)} of {past.length} overs</small>}
            </button>
          );
        })}
      </div>
      {!pick && <p className="rival-note"><Icon name="robot" size={20} />The computer has locked its pick too. Make yours to see it.</p>}
      {past.length > 0 && <figure className="form">
        <figcaption>Overs so far in this innings</figcaption>
        <ol style={{ gridTemplateColumns: `repeat(${Math.max(10, past.length)}, minmax(0, 1fr))` }}>{past.map((o) => <li key={o.over} data-b={bucketOf(o.runs)} aria-label={`Over ${o.over}, ${o.runs} runs`}><b>{o.runs}</b><i style={{ height: `${6 + Math.min(20, o.runs) * 2.3}px` }} /><small>{o.over}</small></li>)}</ol>
      </figure>}
    </section>
  );
}

/** The call this fan made for the over being bowled now, and how it is going. */
function Riding() {
  const { game, balls, mine } = useStore(), o = game?.current.overs.at(-1), inn = game?.current;
  const pick = o && inn && !game.result ? mine.find((p) => p.game === game.meta.game && p.innings === inn.no && p.over === o.over && !p.void) : null;
  const now = useMemo(() => (pick && game ? chancesNow(game.meta, balls.filter((b) => b.game === game.meta.game)) : null), [pick?.id, balls.length]);
  if (!pick || !now || !o) return null;
  const left = 6 - o.legal, chance = Math.round(now[pick.bucket] * 100), [lo, hi] = { '0-5': [0, 5], '6-10': [6, 10], '11+': [11, 99] }[pick.bucket] as [number, number];
  const word = o.runs > hi || (!left && !chance) ? 'Not this time' : !left || pick.bucket === '11+' && o.runs >= lo ? 'You called it!' : o.runs < lo ? `${lo - o.runs} more needed` : `${hi - o.runs} to spare`;
  const at = (r: number) => `${(Math.min(18, r) / 18) * 100}%`;
  return (
    <div className={`riding ${word === 'You called it!' ? 'won' : chance ? '' : 'lost'}`} role="status">
      <p><b>Your call for over {o.over}: {say(pick.bucket)}</b><small>{word}</small></p>
      <div className="lane" aria-hidden="true"><i style={{ left: at(lo), right: `calc(100% - ${at(hi + 0.5)})` }} /><u style={{ left: at(o.runs) }}>{o.runs}</u></div>
      <small className="odds">{left ? `${o.runs} run${o.runs === 1 ? '' : 's'} so far, ${left} ball${left === 1 ? '' : 's'} left. ${chance}% likely to come true.` : `Over ${o.over} went for ${o.runs}.`}</small>
    </div>
  );
}

/** The same question on the match screen, so nobody has to leave the match to answer it. */
export function QuickPredict() {
  const c = useCall();
  if (!c) return null;
  const { next, pick, computer, side, choose, off } = c;
  return (
    <section className="quick-call" aria-label={`Predict over ${next.over}`}>
      <Riding />
      <p><b>How many runs in over {next.over}?</b><small>{pick ? (computer ? `Locked in. The computer said ${say(computer)}` : 'Locked in') : next.left > 0 ? `${next.left} ball${next.left > 1 ? 's' : ''} left to decide` : 'Locks on the next ball'}</small></p>
      <div className="trio" role="group" aria-label={`Runs in over ${next.over} for ${side}`}>
        {BUCKETS.map((b) => <button key={b} className={pick?.bucket === b ? 'mine' : ''} disabled={off} aria-pressed={pick?.bucket === b} onClick={() => choose(b)}>{say(b)}</button>)}
      </div>
    </section>
  );
}

/** You against the computer, over the overs that both of you called in this match. */
function Versus() {
  const { mine, meta, balls, user } = useStore();
  const list = useMemo(() => (meta ? duel(mine, meta, computerSaid) : []), [mine, meta?.game, balls.length > 0]), run = streak(mine);
  const sum = (k: 'you' | 'computer') => list.reduce((n, d) => n + d[k], 0), you = sum('you'), it = sum('computer');
  return (
    <section className="versus-box">
      <h2>You against the computer</h2>
      <div className="sides">
        <p>{user ? <Avatar id={user.id} name={user.name} size={46} /> : <i className="avatar none"><Icon name="user" size={24} /></i>}<b className={you >= it && list.length ? 'up' : ''}>{you}</b><small>You</small></p>
        <p><i className="avatar bot"><Icon name="robot" size={28} /></i><b className={it >= you && list.length ? 'up' : ''}>{it}</b><small>Computer</small></p>
      </div>
      {list.length ? <ol aria-label="Over by over">{list.slice(0, 8).reverse().map((d) => <li key={`${d.innings}.${d.over}`} className={d.you > d.computer ? 'win' : d.you < d.computer ? 'loss' : ''}><small>Over {d.over}</small><b>{d.you}</b><span>{d.computer}</span></li>)}</ol>
        : <p className="empty">It picks one over ahead, just like you, and it cannot change its mind. Call an over in this match to start.</p>}
      {run > 1 && <p className="streak"><b>{run} right in a row</b>{run > 3 ? ' You should be a selector.' : ' Keep it going.'}</p>}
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
      <Versus />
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
