/** Deliberately small for now. The match screen is the product. */
import { useEffect, useState } from 'react';
import { TEAMS, type TeamCode } from '@shared/teams';
import type { Score } from '@shared/types';
import { api } from './api';
import { Crest } from './bits';

interface Row { id: string; status: string; teams: [TeamCode, TeamCode] | null; battingTeam: TeamCode | null; score: Score | null; venue: string | null; result: { text: string } | null }

export function Landing({ go }: { go: (p: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    document.documentElement.dataset.theme = 'day';
    const load = () => api<{ matches: Row[] }>('/matches').then((r) => { setRows(r.matches); setError(null); }).catch((e) => setError(e.message));
    void load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, []);
  const open = (id: string) => (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(`/m/${id}`); };
  return (
    <main className="landing">
      <h1>Krikbuzz Live</h1>
      <p>Every ball in 3D, in your language, and nothing missed when your network drops.</p>
      {error && !rows && <p className="err" role="alert">{error}</p>}
      {!rows && !error && <div className="skel match" aria-label="Loading matches" />}
      <nav aria-label="Matches">{rows?.map((m) => (
        <a key={m.id} href={`/m/${m.id}`} onClick={open(m.id)} className={`mcard ${m.status}`}>
          {m.teams ? <><span className="ts">{m.teams.map((t) => <span key={t}><Crest code={t} />{TEAMS[t].name}</span>)}</span>
            <span className="sc">{m.score && m.battingTeam ? <><b>{m.score.wickets >= 10 ? m.score.runs : `${m.score.runs}/${m.score.wickets}`}</b><small>{TEAMS[m.battingTeam].city}, {m.score.overs} overs</small></> : <small>Starting now</small>}</span>
            <span className="go">{m.status === 'live' ? 'Watch live' : m.result?.text ?? 'See scorecard'}</span></>
            : <><span className="ts"><span>Exhibition match</span></span><small>Starts when the match admin begins it</small></>}
        </a>
      ))}</nav>
    </main>
  );
}
