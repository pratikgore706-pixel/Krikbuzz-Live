/** Sends someone else here, with the score of the moment. */
import { TEAMS } from '@shared/teams';
import { get, inLive, inMatch, toast } from './store';

export async function share() {
  const g = get().game, url = inMatch() ? location.href : location.origin;
  const text = inMatch() && g ? !inLive() ? `${g.result?.text ?? 'A finished match'}. Watch it again:` : `${TEAMS[g.current.batting].name} are ${g.current.runs}/${g.current.wickets}. Watch it live:` : 'Live cricket, ball by ball in 3D:';
  try {
    if (navigator.share) return await navigator.share({ title: 'Krikbuzz Live', text, url });
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast('Link copied. Paste it anywhere to share.', 'good');
  } catch (e: any) { if (e.name !== 'AbortError') toast(`Copy this link to share: ${url}`); }
}

