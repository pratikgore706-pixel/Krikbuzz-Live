/**
 * The judges' realtime test, runnable by anyone:
 *   npm run load -- http://localhost:8080 50 40
 * Connects N fans, times every ball to every fan, then drops them all and checks the replay.
 * With two addresses separated by a comma, fans are split across two servers.
 * A ball that is overdue is also asked for by an ordinary request, the way the app does it. Both times are reported: the live line alone,
 * and what the fan sees.
 * On a long run a phone line can fail by itself. A fan who loses it comes back the way the app does, and that is reported.
 */
import { WebSocket } from 'ws';
const [targets = 'http://localhost:8080', count = '50', secs = '40'] = process.argv.slice(2);
const bases = targets.split(',').map((t) => t.replace(/\/$/, '')), n = Number(count);
type C = { sock: WebSocket; seqs: number[]; base: string; late?: NodeJS.Timeout };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const gaps = (s: number[]) => s.filter((x, i) => i && x !== s[i - 1]! + 1).length;

/** For each ball: when it was bowled by the server's clock, when each connected fan first had it, and when the live line brought it. */
const arrivals = new Map<number, Map<number, number>>(), onLine = new Map<number, number[]>(), sent = new Map<number, number>();
let every = 2400, asked = 0;
const cuts: string[] = [], began = Date.now();
let watching = true;

const open = (base: string, since: number | null, onBall: (m: { seq: number; ts: number }, live: boolean) => void) => new Promise<WebSocket>((ok, no) => {
  const sock = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?matchId=demo${since == null ? '' : `&since=${since}`}`);
  let live = false;
  sock.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.type === 'hello') every = m.ballMs ?? every;
    if (m.type === 'synced') live = true;
    else if (m.type === 'ball') onBall(m, live);
  });
  sock.on('open', () => ok(sock));
  sock.on('error', no);
});

async function watch(i: number): Promise<C> {
  const base = bases[i % bases.length]!, c: C = { sock: null as never, seqs: [], base };
  const got = (m: { seq: number; ts: number }) => {
    sent.set(m.seq, m.ts);
    const at = arrivals.get(m.seq) ?? new Map<number, number>();
    arrivals.set(m.seq, at);
    if (!at.has(i)) at.set(i, Date.now());
  };
  const expect = (last: number, tries = 0) => {
    clearTimeout(c.late);
    c.late = setTimeout(async () => {
      if (!watching) return;
      asked++;
      if (tries < 3) expect(last, tries + 1);
      const r = await fetch(`${base}/api/matches/demo/balls?since=${last}`).then((x) => x.json() as Promise<{ balls: { seq: number; ts: number }[] }>).catch(() => null);
      r?.balls.forEach(got);
      const now = r?.balls.at(-1)?.seq;
      if (now && !arrivals.has(now + 1)) expect(now);
    }, tries ? 400 : every + 320 + Math.random() * 60);
  };
  const heard = (m: { seq: number; ts: number }, live: boolean) => {
    c.seqs.push(m.seq);
    if (!live) return void sent.set(m.seq, m.ts);
    onLine.set(m.seq, [...(onLine.get(m.seq) ?? []), Date.now()]);
    got(m);
    expect(m.seq);
  };
  const join = async () => {
    c.sock = await open(base, c.seqs.at(-1) ?? null, heard);
    c.sock.on('error', () => {});
    c.sock.on('close', async (code) => {
      if (!watching) return;
      cuts.push(`fan ${i + 1} after ${Math.round((Date.now() - began) / 1000)} s (code ${code})`);
      while (watching) { await sleep(500); try { return await join(); } catch { /* try again */ } }
    });
  };
  await join();
  return c;
}

const t0 = Date.now();
await fetch(`${bases[0]}/api/health`);
console.log(`Connecting ${n} fans to ${bases.join(' and ')} (round trip ${Date.now() - t0} ms)`);
const fans = await Promise.all(Array.from({ length: n }, (_, i) => watch(i)));
await sleep(Number(secs) * 1000);

// Every fan must have an unbroken run of balls, up to the last one that had time to reach everybody.
const first = Math.max(...fans.map((f) => f.seqs[0]!)), end = Math.max(...sent.keys()) - 1;
const missed = fans.reduce((sum, f) => { const got = new Set(f.seqs); let m = 0; for (let s = first; s <= end; s++) if (!got.has(s)) m++; return sum + m; }, 0);
const twice = fans.reduce((sum, f) => sum + f.seqs.length - new Set(f.seqs).size, 0);
const waits = (from: Map<number, Map<number, number> | number[]>) => [...from].filter(([s]) => s >= first && s <= end).flatMap(([s, a]) => [...a.values()].map((t) => t - sent.get(s)!)).sort((a, b) => a - b);
const late = waits(arrivals), line = waits(onLine);
const times = [...sent].filter(([s]) => s >= first).sort((a, b) => a[0] - b[0]).map(([, t]) => t), between = times.slice(1).map((t, i) => t - times[i]!);
const slow = late.filter((x) => x >= 1000).length;
const spread = (l: number[]) => { const pct = (p: number) => l[Math.min(l.length - 1, Math.floor(l.length * p))]; return `median ${pct(0.5)} ms, 99% ${pct(0.99)} ms, 99.9% ${pct(0.999)} ms, worst ${l.at(-1)} ms. Later than 1 second: ${l.filter((x) => x >= 1000).length}`; };
console.log(`Balls bowled: ${end - first + 1}. Missed by anyone: ${missed}. Received twice: ${twice}. Deliveries timed: ${late.length}`);
console.log(`Bowled to seen by the fan: ${spread(late)}`);
console.log(`The live line alone: ${spread(line)}. Overdue balls asked for a second way: ${asked}`);
for (const [q, a] of [...arrivals].sort((x, y) => x[0] - y[0])) {
  const waits = [...a.values()].map((t) => t - sent.get(q)!), over = waits.filter((w) => w > 500);
  if (q >= first && q <= end && over.length) console.log(`  Ball ${q}: over half a second for ${over.length} of ${n} fans (${over.join(', ')} ms). The quickest fan had it in ${Math.min(...waits)} ms`);
}
console.log(`Time between balls: ${Math.min(...between)} to ${Math.max(...between)} ms`);
console.log(cuts.length ? `Lines that failed by themselves: ${cuts.length}, each fan came back and caught up. ${cuts.slice(0, 5).join(', ')}` : 'No line failed by itself');

watching = false;
const last = fans.map((f) => f.seqs.at(-1)!);
fans.forEach((f) => f.sock.terminate());
await sleep(8000);
const back = await Promise.all(last.map(async (s, i) => { const seqs: number[] = [], sock = await open(bases[(i + 1) % bases.length]!, s, (m) => seqs.push(m.seq)); return { seqs, sock }; }));
await sleep(5500);
const bad = back.filter((c, i) => c.seqs[0] !== last[i]! + 1 || gaps(c.seqs) || c.seqs.length < 3).length;
console.log(`Reconnected after 8 seconds away: ${n - bad} of ${n} got every missed ball in order (about ${back[0]!.seqs.length} each)`);
back.forEach((c) => c.sock.close());
const pass = end > first && !missed && !twice && !slow && Math.max(...between) <= 3000 && !bad;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
