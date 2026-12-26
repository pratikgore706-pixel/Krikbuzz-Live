/** Everything behind the profile icon, one plain list, each row opening one small page. */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { TEAMS } from '@shared/teams';
import { lineFor } from '@shared/commentary';
import type { Lang } from '@shared/types';
import { api } from './api';
import { get, go, isPast, isWide, openSheet, remember, rename, set, signOut, toast, useStore, type Prediction, type Sheet, type Tab, type TextSize, type ThemePref } from './store';
import { startTurn, useCanBat } from './Turn';
import { enterTunnel, relang } from './live';
import { Avatar, Dialog, Icon, ballKind } from './bits';
import { hasVoice, hush, speak } from './voice';
import { setSound } from './sound';
import { alertsOn, turnAlerts } from './alerts';
import { canFloat, floatScore } from './float';
import { startRewind } from './Rewind';

type P = { close: () => void };
export const LANG_NAMES: Record<Lang, string> = { en: 'English', hinglish: 'Hinglish', hi: 'हिन्दी', mr: 'मराठी' };
const LOOKS: Record<ThemePref, string> = { auto: 'Follows the match', day: 'Always day', night: 'Always night' };
const inMatch = () => location.pathname.startsWith('/m/');
/** A match that is still being played, not a finished one opened to look back at. */
const inLive = () => inMatch() && !isPast(location.pathname);
const toMenu = () => openSheet({ kind: 'menu' });

const Switch = ({ on, label, note, disabled, onChange }: { on: boolean; label: string; note?: string; disabled?: boolean; onChange: (v: boolean) => void }) => (
  <button role="switch" aria-checked={on} disabled={disabled} className="switch" onClick={() => onChange(!on)}><span>{label}{note && <small>{note}</small>}</span><i /></button>
);
const Row = ({ icon, label, value, onClick }: { icon: string; label: string; value?: string; onClick: () => void }) => (
  <button className="mrow" onClick={onClick}><Icon name={icon} /><span>{label}</span>{value && <small>{value}</small>}<Icon name="next" size={17} /></button>
);

export async function share() {
  const g = get().game, url = inMatch() ? location.href : location.origin;
  const text = inMatch() && g ? !inLive() ? `${g.result?.text ?? 'A finished match'}. Watch it again:` : `${TEAMS[g.current.batting].name} are ${g.current.runs}/${g.current.wickets}. Watch it live:` : 'Live cricket, ball by ball in 3D:';
  try {
    if (navigator.share) return await navigator.share({ title: 'Krikbuzz Live', text, url });
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast('Link copied. Paste it anywhere to share.', 'good');
  } catch (e: any) { if (e.name !== 'AbortError') toast(`Copy this link to share: ${url}`); }
}

export function Menu({ close }: P) {
  const { user, lang, themePref, sound, voice, mine, leaders } = useStore();
  const [alerts, setAlerts] = useState<boolean | null>(null);
  useEffect(() => { void alertsOn().then(setAlerts); }, []);
  const open = (s: Sheet) => () => openSheet(s), me = leaders?.find((l) => l.userId === user?.id);
  const points = me?.points ?? mine.reduce((n, p) => n + (p.points ?? 0), 0);
  return (
    <Dialog title={user ? 'You' : 'Profile and settings'} onClose={close} side>
      {user ? (
        <button className="mecard" onClick={open({ kind: 'profile' })}>
          <Avatar id={user.id} name={user.name} size={54} /><span><b>{user.name}</b><small>{points} points{me && me.predictions > 0 ? `, number ${me.rank} on the leaderboard` : ''}</small><u>See my profile</u></span>
        </button>
      ) : (
        <div className="mecard out">
          <i className="avatar none"><Icon name="user" size={28} /></i>
          <p><b>You are not logged in</b><small>You can watch without an account. Make one to predict overs, earn points and chat.</small></p>
          <button className="primary" onClick={open({ kind: 'login', mode: 'signup' })}>Create account</button><button className="second" onClick={open({ kind: 'login', mode: 'login' })}>Log in</button>
        </div>
      )}
      <div className="rows">
        <Row icon="globe" label="Commentary language" value={LANG_NAMES[lang]} onClick={open({ kind: 'language' })} />
        {inMatch() && <Row icon="sound" label="Voice and sound" value={voice && sound ? 'Both on' : voice ? 'Voice on' : sound ? 'Crowd on' : 'Off'} onClick={open({ kind: 'listen' })} />}
        {inMatch() && <Row icon="sun" label="Look and text size" value={LOOKS[themePref]} onClick={open({ kind: 'look' })} />}
        {inMatch() && canFloat() && <Row icon="window" label="Keep the score on top of other windows" onClick={() => { close(); void floatScore(); }} />}
        {inLive() && <Switch on={!!alerts} disabled={alerts == null} label="Tell me when a wicket falls" note={alerts == null ? 'This browser cannot show alerts here.' : 'Works even when the app is closed.'} onChange={async (v) => { try { setAlerts(await turnAlerts(v)); if (v) toast('Alerts are on for this match.', 'good'); } catch (e: any) { toast(e.message, 'bad'); } }} />}
      </div>
      <div className="rows">
        {inMatch() && <Row icon="help" label="What you can do here" onClick={open({ kind: 'guide' })} />}
        <Row icon="share" label={inMatch() ? 'Share this match' : 'Share Krikbuzz Live'} onClick={() => void share()} />
        {inMatch() && <Row icon="home" label="All matches" onClick={() => { close(); go('/'); }} />}
        {user?.role === 'admin' && <Row icon="gear" label="Match control" onClick={open({ kind: 'director' })} />}
        {user && <Row icon="out" label="Log out" onClick={() => { signOut(); close(); toast('You are logged out.'); }} />}
      </div>
    </Dialog>
  );
}

interface Record_ { predictions: number; points: number; correct: number; recent: (Prediction & { matchId: string })[] }
export function Profile({ close }: P) {
  const { user, leaders } = useStore();
  const [r, setR] = useState<Record_ | null>(null);
  const [edit, setEdit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void api<Record_>('/auth/me/record').then(setR).catch((e) => setError(e.message)); }, []);
  if (!user) return null;
  const me = leaders?.find((l) => l.userId === user.id);
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get('name')).trim();
    if (name === user.name) return setEdit(false);
    try { await rename(name); setEdit(false); setError(null); toast('Name changed.', 'good'); } catch (x: any) { setError(x.message); }
  };
  return (
    <Dialog title="My profile" onClose={close} onBack={toMenu} side>
      <div className="who-am-i">
        <Avatar id={user.id} name={user.name} size={76} />
        {edit ? <form onSubmit={save}><input name="name" aria-label="Your name" defaultValue={user.name} maxLength={40} required autoFocus /><button className="chip">Save name</button><button type="button" className="chip" onClick={() => { setEdit(false); setError(null); }}>Cancel</button></form>
          : <div><h3>{user.name}</h3><small>{user.email}</small><button className="link" onClick={() => setEdit(true)}>Change name</button></div>}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <dl className="stats"><div><dt>Points</dt><dd>{r?.points ?? '…'}</dd></div><div><dt>Exactly right</dt><dd>{r ? <>{r.correct}<small> of {r.predictions}</small></> : '…'}</dd></div><div><dt>Leaderboard</dt><dd>{me && me.predictions ? <><small>No. </small>{me.rank}</> : <small>Not yet</small>}</dd></div></dl>
      <section>
        <h3>My predictions</h3>
        {r && !r.recent.length && <p className="empty">You have not predicted an over yet. {inLive() ? <button className="link" onClick={() => { close(); set({ tab: 'predict' }); }}>Predict the next one</button> : 'Open a live match and pick how many runs the next over will bring.'}</p>}
        {!!r?.recent.length && <Picks list={r.recent} />}
      </section>
    </Dialog>
  );
}
export function Picks({ list }: { list: Prediction[] }) {
  return (
    <ul className="picks">{list.map((p) => (
      <li key={p.id}><span>Over {p.over}, innings {p.innings}<small>You said {p.bucket.replace('-', ' to ').replace('11+', '11 or more')} runs</small></span>
        <span className={`pt p${p.points ?? ''}`}>{p.points != null ? <><b>+{p.points}</b><small>{p.overRuns} runs came</small></> : p.void ? <>Not bowled<small>The innings ended first</small></> : 'Waiting'}</span></li>
    ))}</ul>
  );
}

export function Language({ close }: P) {
  const { lang, balls } = useStore();
  const last = balls.at(-1);
  const pick = (l: Lang) => { set({ lang: l }); remember('lang', l); relang(); if (get().voice && last) speak(lineFor(last, l), l); };
  return (
    <Dialog title="Commentary language" onClose={close} onBack={toMenu} side>
      <p className="lead">Every ball is described in the language you pick.</p>
      <div className="choices" role="group" aria-label="Language">{(Object.keys(LANG_NAMES) as Lang[]).map((l) => (
        <button key={l} aria-pressed={lang === l} onClick={() => pick(l)}><b lang={l === 'hinglish' ? 'en' : l}>{LANG_NAMES[l]}</b>{last && <small lang={l === 'hinglish' ? 'hi-Latn' : l}>{lineFor(last, l)}</small>}</button>
      ))}</div>
    </Dialog>
  );
}
export function Look({ close }: P) {
  const { themePref, text } = useStore();
  const sizes: Record<TextSize, string> = { normal: 'Normal text', large: 'Bigger text' };
  const notes: Record<ThemePref, string> = { auto: 'Daylight in the first innings, floodlights in the second.', day: 'Bright colours all the time.', night: 'Dark colours, easier on the eyes at night.' };
  return (
    <Dialog title="Look and text size" onClose={close} onBack={toMenu} side>
      <div className="choices" role="group" aria-label="Look">{(Object.keys(LOOKS) as ThemePref[]).map((k) => <button key={k} aria-pressed={themePref === k} onClick={() => { set({ themePref: k }); remember('theme', k); }}><b>{LOOKS[k]}</b><small>{notes[k]}</small></button>)}</div>
      <h3>Text size</h3>
      <div className="seg wide" role="group" aria-label="Text size">{(Object.keys(sizes) as TextSize[]).map((k) => <button key={k} aria-pressed={text === k} onClick={() => { set({ text: k }); remember('text', k); }}>{sizes[k]}</button>)}</div>
    </Dialog>
  );
}
export function Listen({ close }: P) {
  const { voice, sound, lang, balls } = useStore();
  return (
    <Dialog title="Listen to the match" onClose={close} side>
      <div className="rows">
        <Switch on={voice} label="Read the commentary aloud" note="A voice tells you what happened on every ball." onChange={(v) => { set({ voice: v }); if (v && balls.length) speak(lineFor(balls.at(-1)!, lang), lang); else hush(); }} />
        <Switch on={sound} label="Crowd sound" note="Bat, cheers and groans from the stands." onChange={(v) => { set({ sound: v }); setSound(v); }} />
      </div>
      <div className="rows"><Row icon="globe" label="Language" value={LANG_NAMES[lang]} onClick={() => openSheet({ kind: 'language' })} /></div>
      {!hasVoice(lang) && <p className="lead">This device has no voice for {LANG_NAMES[lang]}, so reading aloud may stay silent.</p>}
    </Dialog>
  );
}

/** Things that make no sense in a match that is over. */
const LIVE_ONLY = ['live', 'tunnel', 'predict', 'bat', 'bell'];
/** One place that names every feature, says what it is for, and starts it. */
export function Guide({ close }: P) {
  const { balls, conn } = useStore(), canBat = useCanBat();
  const [alerts, setAlerts] = useState<boolean | null>(null);
  useEffect(() => { void alertsOn().then(setAlerts); }, []);
  const alertMe = async () => { try { setAlerts(await turnAlerts(true)); toast('Alerts are on for this match.', 'good'); } catch (e: any) { toast(e.message, 'bad'); } };
  const tab = (t: Tab) => () => { close(); set({ tab: t }); if (!isWide()) scrollTo(0, 0); };
  const watch = (f: () => void) => () => { close(); if (!isWide()) set({ tab: 'live' }); scrollTo({ top: 0, behavior: 'smooth' }); f(); };
  const turn = balls.findLast((b) => ['wicket', 'six', 'four'].includes(ballKind(b))) ?? balls.at(-1);
  const items: { icon: string; name: string; say: ReactNode; act: string; run: () => void; off?: boolean }[] = [
    { icon: 'fork', name: 'Change what happened', say: 'What if that wicket had been a six? The rest of the match is played out 3,000 times to find out.', act: 'Try it on the last big ball', run: () => turn && openSheet({ kind: 'whatif', seq: turn.seq }), off: !turn },
    { icon: 'rewind', name: 'Rewind the match', say: 'Slide back to any ball. The ground, the score, the insights and even your questions go back to that moment.', act: 'Go back in time', run: watch(startRewind), off: balls.length < 7 },
    { icon: 'bat', name: 'Bat an over yourself', say: 'Face the same six balls that were just bowled, and see if you can score more than the real batters did.', act: 'Take a turn', run: watch(startTurn), off: !canBat },
    { icon: 'live', name: 'Check that it is really live', say: 'See how fast each ball reaches you, and that none has been lost.', act: 'Test it', run: () => openSheet({ kind: 'test' }) },
    { icon: 'tunnel', name: 'Lose your network', say: 'Cut your own connection, wait, then come back. Nothing is missed, and you get the story of what happened.', act: 'Cut my network', run: watch(enterTunnel), off: conn !== 'live' },
    { icon: 'insights', name: 'See what matters', say: 'What is happening, which balls turned the match and who changed it. You can have it explained as if you were new to cricket.', act: 'Open insights', run: tab('insights') },
    { icon: 'expand', name: 'Stand on the pitch', say: 'Watch from the stumps, through the batter\'s eyes, or from above. The camera buttons are on the ground.', act: 'Watch from the stumps', run: watch(() => set({ big: true, cam: 'stumps', shots: null })) },
    { icon: 'ask', name: 'Ask a question', say: 'Type or say any question about this match. Tap a number in the answer to see the balls behind it.', act: 'Ask something', run: tab('ask') },
    { icon: 'predict', name: 'Predict the next over', say: 'Pick how many runs will come. 10 points if you are right, 3 if you are close.', act: 'Make a prediction', run: tab('predict') },
    { icon: 'bell', name: 'Get an alert when a wicket falls', say: alerts == null ? 'This browser cannot show alerts here. On an iPhone, add this page to your home screen first.' : 'Your phone or computer tells you, even with the app closed. You can switch it off under your picture, top right.', act: alerts ? 'Alerts are on' : 'Turn on alerts', run: () => void alertMe(), off: alerts !== false },
    { icon: 'sound', name: 'Listen instead of reading', say: 'Commentary read aloud in English, Hinglish, Hindi or Marathi.', act: 'Turn on the voice', run: () => openSheet({ kind: 'listen' }) },
    { icon: 'shots', name: 'See every shot at once', say: 'Look down from above at where every run was scored.', act: 'Show all shots', run: watch(() => set({ big: true, shots: { seqs: null, label: 'Every scoring shot this innings' } })), off: !balls.length },
  ];
  return (
    <Dialog title="What you can do here" onClose={close} side>
      {conn !== 'over' && <button className="second" onClick={() => { close(); if (!isWide()) set({ tab: 'live' }); set({ tour: 0 }); }}>Show me around the screen</button>}
      <ul className="guide">{items.filter((x) => conn !== 'over' || !LIVE_ONLY.includes(x.icon)).map((x) => <li key={x.name}><Icon name={x.icon} size={24} /><div><h3>{x.name}</h3><p>{x.say}</p><button className="link" disabled={x.off} onClick={x.run}>{x.act}</button></div></li>)}</ul>
    </Dialog>
  );
}
