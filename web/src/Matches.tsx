/** Every match on one page: the one being played, the ones just finished, and any still to come, with a search by team. Beside them, where the teams and the fans stand. */
import { Suspense, useEffect, useState } from 'react';
import { TEAMS, type TeamCode } from '@shared/teams';
import { pointsTable } from '@shared/table';
import type { GameMeta, Score } from '@shared/types';
import { api } from './api';
import { Sheets, fetchRest } from './lazy';
import { Avatar, Crest, Icon, Toast } from './bits';
import { Header } from './Header';
import { SheetSkeleton, MatchesSkeleton } from './skeleton';
import { go, isWide, useStore, type Leader } from './store';
import { ready } from './boot';
import './matches.css';

interface Side { team: TeamCode; runs: number; wickets: number; overs: string }
interface Now { id: string; status: string; teams: [TeamCode, TeamCode] | null; battingTeam: TeamCode | null; score: Score | null; scores: Side[]; venue: string | null; result: { text: string; winner?: TeamCode | null } | null }
interface Old { id: string; meta: GameMeta; at: number; result: { text: string; winner?: TeamCode | null } | null; scores: Side[] }

const SHOW = { all: 'All', live: 'Live', recent: 'Recent', upcoming: 'Upcoming' } as const;
type Show = keyof typeof SHOW;
const day = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }), hour = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
/** "Today, 2:15 pm", in the fan's own time. */
const when = (t: number) => { const d = new Date(t), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000); return `${days === 0 ? 'Today' : days === 1 ? 'Yesterday' : day.format(d)}, ${hour.format(d)}`; };
/** A match fits a search when every word typed is somewhere in its teams, ground or result. */
const fits = (words: string, teams: TeamCode[], more: (string | null | undefined)[]) => {
  const text = [...teams.map((t) => TEAMS[t].name), ...more].join(' ').toLowerCase();
  return words.toLowerCase().split(/\s+/).every((w) => text.includes(w));
};

const Sides = ({ teams, scores, bat, winner }: { teams: TeamCode[]; scores: Side[]; bat?: TeamCode | null; winner?: TeamCode | null }) => (
  <div className="sides">{teams.map((t) => { const s = scores.find((x) => x.team === t); return (
    <p key={t} className={bat === t || winner === t ? 'on' : ''}><Crest code={t} size={22} /><strong>{TEAMS[t].name}</strong>{s ? <><small>{s.overs} ov</small><b>{s.wickets === 10 ? s.runs : `${s.runs}/${s.wickets}`}</b></> : <small>{bat ? 'Yet to bat' : ''}</small>}</p>
  ); })}</div>
);

const RESULT = { W: 'Won', L: 'Lost', T: 'Tied' } as const;
/** Where each side stands, counted from the finished matches on this page. */
function Points({ games }: { games: Old[] }) {
  const rows = pointsTable(games.map((g) => ({ overs: g.meta.overs, winner: g.result?.winner, scores: g.scores })));
  if (!rows.length) return null;
  return (
    <section className="points" aria-label="Points table">
      <h2>Points table</h2>
      <div className="board-card">
        <table>
          <thead><tr><th scope="col">Team</th><th scope="col"><abbr title="Played">P</abbr></th><th scope="col"><abbr title="Won">W</abbr></th><th scope="col"><abbr title="Lost">L</abbr></th><th scope="col"><abbr title="Net run rate: runs scored an over, less runs given away an over">NRR</abbr></th><th scope="col">Points</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.team} data-team={r.team}>
              <th scope="row"><Crest code={r.team} size={28} /><span>{TEAMS[r.team].name}<span className="last5" role="img" aria-label={`Last results: ${r.form.map((f) => RESULT[f]).join(', ')}`}>{r.form.map((f, i) => <i key={i} className={f}>{f}</i>)}</span></span></th>
              <td>{r.played}</td><td>{r.won}</td><td>{r.lost}</td><td>{r.nrr >= 0 ? '+' : ''}{r.nrr.toFixed(2)}</td><td><b>{r.points}</b></td>
            </tr>
          ))}</tbody>
        </table>
        <small>From the {games.length} finished match{games.length === 1 ? '' : 'es'} kept here. 2 points for a win, 1 for a tie. The newest result is on the right.</small>
      </div>
    </section>
  );
}

/** The fans who read the match best. */
function Fans({ again }: { again: string }) {
  const [top, setTop] = useState<Leader[] | null>(null), me = useStore((s) => s.user);
  useEffect(() => { void api<{ leaderboard: Leader[] }>('/matches/demo/leaderboard').then((r) => setTop(r.leaderboard.slice(0, 5)), () => {}); }, [again]);
  if (!top) return null;
  return (
    <section className="fans" aria-label="Top fans">
      <h2>Best at calling overs</h2>
      <div className="board-card">
        {top.length ? <ol>{top.map((l) => <li key={l.userId} className={`${l.userId === me?.id ? 'me' : ''} ${l.rank === 1 && l.points > 0 ? 'first' : ''}`}><span className="r">{l.rank}</span><Avatar id={l.userId} name={l.name} size={32} /><span className="nm">{l.name}{l.userId === me?.id && ' (you)'}<small>{l.predictions ? `${l.correct} of ${l.predictions} right` : 'First call is still waiting'}</small></span><b>{l.points}</b></li>)}</ol> : <p>Nobody has called an over yet. Be the first on the table.</p>}
        <button className="primary" onClick={() => { go('/m/demo#predict'); scrollTo(0, 0); }}>Call the next over</button>
      </div>
    </section>
  );
}

export default function Matches() {
  const sheet = useStore((s) => s.sheet);
  const [now, setNow] = useState<Now[] | null>(null), [old, setOld] = useState<Old[] | null>(null), [error, setError] = useState(false), [again, setAgain] = useState(0);
  const [show, setShow] = useState<Show>('all'), [words, setWords] = useState(''), few = isWide() ? 12 : 5, [count, setCount] = useState(few);
  useEffect(() => { document.title = 'Matches | Krikbuzz Live'; ready(); fetchRest(); }, []);
  const over = now?.map((m) => !!m.result).join();
  useEffect(() => {
    const load = () => api<{ matches: Now[] }>('/matches').then((r) => { setNow(r.matches); setError(false); }, () => setError(true));
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 3000);
    return () => clearInterval(t);
  }, [again]);
  // A match that has just finished joins the list.
  useEffect(() => { void api<{ games: Old[] }>('/matches/demo/earlier').then((r) => setOld(r.games), () => setOld((o) => o ?? [])); }, [over, again]);

  const open = (id: string) => (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(`/m/${id}`); scrollTo(0, 0); };
  const q = words.trim(), live = (now ?? []).filter((m) => m.teams && fits(q, m.teams, [m.venue])), soon = q ? [] : (now ?? []).filter((m) => !m.teams);
  const recent = (old ?? []).filter((g) => fits(q, g.meta.teams, [g.meta.venue, g.result?.text]));
  const see = (k: Show) => show === 'all' || show === k, none = (see('live') ? live.length : 0) + (see('recent') ? recent.length : 0) + (see('upcoming') ? soon.length : 0) === 0;

  return (
    <div className="matches">
      <Header />
      <main>
        <div className="lists">
        <h1>Matches</h1>
        <div className="find">
          <label className="search"><Icon name="search" size={18} /><input type="search" value={words} onChange={(e) => { setWords(e.target.value); setCount(few); }} placeholder="Search by team or ground" aria-label="Search matches by team or ground" /></label>
          <div className="seg" role="group" aria-label="Show">{(Object.keys(SHOW) as Show[]).map((k) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{SHOW[k]}</button>)}</div>
        </div>
        {error && !now ? <p className="empty">The matches could not load. <button className="link" onClick={() => setAgain(again + 1)}>Try again</button></p> : !now || !old ? <MatchesSkeleton /> : none ? (
          <p className="empty">{q ? <>No match fits “{q}”. <button className="link" onClick={() => { setWords(''); setShow('all'); }}>Show all matches</button></> : 'Nothing here right now.'}</p>
        ) : <>
          {see('live') && live.length > 0 && <section aria-label="Live"><h2>Live</h2><ul className="on-now">{live.map((m) => (
            <li key={m.id} className="printed" data-team={m.battingTeam ?? m.teams![0]}><a href={`/m/${m.id}`} onClick={open(m.id)}>
              <Sides teams={m.teams!} scores={m.scores} bat={m.result ? null : m.battingTeam} winner={m.result?.winner} />
              <div className="about-it">{m.result ? <b>{m.result.text}</b> : <b className="live-now"><i className="pulse live" />{m.score?.need != null ? `${m.score.need} needed from ${m.score.ballsLeft} balls` : 'First innings'}</b>}<small>{m.venue}</small></div><span className="act">Watch live</span>
            </a></li>
          ))}</ul></section>}
          {see('recent') && recent.length > 0 && <section aria-label="Recent"><h2>Recent</h2><ul>{recent.slice(0, count).map((g) => (
            <li key={g.id} data-team={g.result?.winner ?? undefined}><a href={`/m/${g.id}`} onClick={open(g.id)}>
              <Sides teams={g.meta.teams} scores={g.scores} winner={g.result?.winner} />
              <div className="about-it"><b>{g.result?.text}</b><small>{when(g.at)}, {g.meta.venue}</small></div><span className="act">Watch again</span>
            </a></li>
          ))}</ul>{recent.length > count && <button className="second" onClick={() => setCount(count + 12)}>Show more</button>}</section>}
          {see('upcoming') && soon.length > 0 && <section aria-label="Upcoming"><h2>Upcoming</h2><ul>{soon.map((m) => (
            <li key={m.id}><a href={`/m/${m.id}`} onClick={open(m.id)}><div className="sides"><p><strong>Exhibition match</strong></p></div><div className="about-it"><b>Not started</b><small>It begins when the match admin starts it.</small></div><span className="act">Open</span></a></li>
          ))}</ul></section>}
        </>}
        </div>
        {!!old?.length && <aside><Points games={old} /><Fans again={over ?? ''} /></aside>}
        <p className="fine">The teams and players are made up. A cricket simulator bowls day and night, so there is always a live match. Finished matches stay here for about a day.</p>
      </main>
      <Toast />
      {sheet && <Suspense fallback={<SheetSkeleton />}><Sheets /></Suspense>}
    </div>
  );
}
