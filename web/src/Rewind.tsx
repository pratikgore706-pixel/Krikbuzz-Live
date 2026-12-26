/** Go back to any ball. The score, the scorecard, the insights, Ask and even the daylight all return to that moment. */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { get, playReplay, rewindTo, set, useStore, wasRolling } from './store';
import { Icon, ballKind, ballWords } from './bits';

export function RewindBar() {
  const { at, balls, game, tab, conn } = useStore();
  const [playing, setPlaying] = useState(false);
  useEffect(() => { if (wasRolling()) setPlaying(true); }, []);
  const n = balls.length, i = at == null ? -1 : balls.findIndex((b) => b.seq === at), ball = balls[i];
  const next = balls[i + 1]?.seq;

  // Act the ball out on the ground once the slider settles, not for every ball it passes over.
  useEffect(() => {
    if (!ball) return;
    const t = setTimeout(() => { set({ shots: null }); playReplay([ball]); }, playing ? 0 : 260);
    return () => clearTimeout(t);
  }, [at]);
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => { if (next == null) { setPlaying(false); live(); } else rewindTo(next); }, 2300);
    return () => clearTimeout(t);
  }, [playing, at]);

  const bar = useRef<HTMLElement>(null);
  useEffect(() => { bar.current?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true }); }, []);
  const marks = useMemo(() => balls.map((b, x) => ({ x, kind: ballKind(b) })).filter((m) => m.kind === 'wicket' || m.kind === 'six'), [n]);
  if (!game || !ball) return null;
  const step = (d: number) => { setPlaying(false); const b = balls[i + d]; if (b) rewindTo(b.seq); };
  const place = (x: number): CSSProperties => ({ left: `${(x / Math.max(1, n - 1)) * 100}%` });
  const away = n - 1 - i, split = balls.findIndex((b) => b.innings === 2);

  return (
    <section className="rewind" ref={bar} aria-label="Rewind the match">
      <p><b>Over {ball.over - 1}.{ball.ball}</b> <span>{away ? `${away} ball${away === 1 ? '' : 's'} ${conn === 'over' ? 'to go' : 'ago'}` : conn === 'over' ? 'the last ball' : 'the latest ball'}</span></p>
      <button className="chip live-again" onClick={live}><i />{conn === 'over' ? 'Go to the end' : 'Back to live'}</button>
      <div className="reel">
        <button className="icon" onClick={() => step(-1)} disabled={i <= 0} aria-label="One ball back"><Icon name="back" size={20} /></button>
        <button className="icon play" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play from here'}><Icon name={playing ? 'pause' : 'play'} size={20} /></button>
        <div className="slide">
          {split > 0 && <u style={place(split)} />}
          {marks.map((m) => <i key={m.x} className={m.kind} style={place(m.x)} />)}
          <input type="range" min={0} max={n - 1} value={i} aria-label="Ball of the match" aria-valuetext={`Over ${ball.over - 1}.${ball.ball}. ${ballWords(ball)}`}
            style={{ '--done': `${(i / Math.max(1, n - 1)) * 100}%` } as CSSProperties}
            onChange={(e) => { setPlaying(false); rewindTo(get().balls[Number(e.target.value)]!.seq); }} />
        </div>
        <button className="icon" onClick={() => step(1)} disabled={!away} aria-label="One ball forward"><Icon name="next" size={20} /></button>
      </div>
      {tab !== 'predict' && tab !== 'chat' && <small><i className="wicket" />Wicket <i className="six" />Six. The whole screen shows this moment, and Ask answers from it.</small>}
    </section>
  );
}
const live = () => rewindTo(null);
/** Opens an over back, so something has already changed when the slider appears. */
export const startRewind = () => { const { balls } = get(); rewindTo((balls.at(-7) ?? balls[0])?.seq ?? null); };
