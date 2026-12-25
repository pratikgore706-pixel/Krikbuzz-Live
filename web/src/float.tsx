/** A tiny always-on-top window with the score, for fans who are meant to be working. Chrome and Edge on a computer. */
import { createRoot } from 'react-dom/client';
import { TEAMS } from '@shared/teams';
import { oversText, scoreOf } from '@shared/engine';
import { lineFor } from '@shared/commentary';
import { get, toast, useStore } from './store';
import { BallMark, Crest } from './bits';

const api = () => (window as any).documentPictureInPicture as { requestWindow(o: { width: number; height: number }): Promise<Window>; window: Window | null } | undefined;
export const canFloat = () => !!api();

function Score() {
  const { game, balls, lang, conn } = useStore();
  const last = balls.at(-1);
  if (!game || !last) return null;
  const inn = game.current, sc = scoreOf(inn, game.meta.overs);
  return (
    <div className="floating">
      <p className="team"><Crest code={inn.batting} size={22} /><strong>{TEAMS[inn.batting].city}</strong><span>{conn === 'live' ? sc.need != null && !game.result ? `${sc.need} needed from ${sc.ballsLeft}` : `${oversText(inn.legal)} overs` : 'Reconnecting'}</span></p>
      <p className="runs"><span>{sc.runs}</span><i>/</i><span>{sc.wickets}</span><BallMark ball={last} key={last.seq} enter /></p>
      <p className="say">{lineFor(last, lang)}</p>
    </div>
  );
}

export async function floatScore() {
  try {
    if (api()!.window) return api()!.window!.focus();
    const w = await api()!.requestWindow({ width: 340, height: 190 });
    // The new window starts empty, so give it our styles and theme.
    for (const el of document.querySelectorAll('style, link[rel=stylesheet]')) w.document.head.append(el.cloneNode(true));
    w.document.documentElement.dataset.theme = document.documentElement.dataset.theme;
    w.document.title = `${TEAMS[get().game!.current.batting].city}, live score`;
    const root = createRoot(w.document.body);
    root.render(<Score />);
    w.addEventListener('pagehide', () => root.unmount());
  } catch { toast('This browser would not open the small window.', 'bad'); }
}
