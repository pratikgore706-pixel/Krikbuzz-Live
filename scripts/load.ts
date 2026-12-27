/**
 * The judges' realtime test, runnable by anyone:
 *   npm run load -- http://localhost:8080 50 40
 * Connects N fans, times every ball to every fan, then drops them all and checks the replay.
 * With two addresses separated by a comma, fans are split across two servers.
 * On a long run a phone line can fail by itself. A fan who loses it comes back the way the app does, and that is reported.
 */
import { WebSocket } from 'ws';
const [targets = 'http://localhost:8080', count = '50', secs = '40'] = process.argv.slice(2);
const bases = targets.split(',').map((t) => t.replace(/\/$/, '')), n = Number(count);
type C = { sock: WebSocket; seqs: number[]; base: string };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const gaps = (s: number[]) => s.filter((x, i) => i && x !== s[i - 1]! + 1).length;

/** For each ball: when it was bowled by the server's clock, and when each connected fan got it. */
const arrivals = new Map<number, number[]>(), sent = new Map<number, number>();
const cuts: string[] = [], began = Date.now();
let watching = true;

const open = (base: string, since: number | null, onBall: (m: { seq: number; ts: number }, live: boolean) => void) => new Promise<WebSocket>((ok, no) => {
  const sock = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?matchId=demo${since == null ? '' : `&since=${since}`}`);
  let live = false;
  sock.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.type === 'synced') live = true;
    else if (m.type === 'ball') onBall(m, live);
  });
  sock.on('open', () => ok(sock));
  sock.on('error', no);
});

async function watch(i: number): Promise<C> {
  const base = bases[i % bases.length]!, c: C = { sock: null as never, seqs: [], base };
  const heard = (m: { seq: number; ts: number }, live: boolean) => {
    c.seqs.push(m.seq);
    sent.set(m.seq, m.ts);
    if (live) arrivals.set(m.seq, [...(arrivals.get(m.seq) ?? []), Date.now()]);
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
const late = [...arrivals].filter(([s]) => s >= first && s <= end).flatMap(([s, a]) => a.map((t) => t - sent.get(s)!)).sort((a, b) => a - b);
const times = [...sent].filter(([s]) => s >= first).sort((a, b) => a[0] - b[0]).map(([, t]) => t), between = times.slice(1).map((t, i) => t - times[i]!);
const pct = (p: number) => late[Math.min(late.length - 1, Math.floor(late.length * p))], slow = late.filter((x) => x >= 1000).length;
console.log(`Balls bowled: ${end - first + 1}. Missed by anyone: ${missed}. Received twice: ${twice}. Deliveries timed: ${late.length}`);
console.log(`Bowled to received: median ${pct(0.5)} ms, 99% ${pct(0.99)} ms, 99.9% ${pct(0.999)} ms, worst ${late.at(-1)} ms. Later than 1 second: ${slow}`);
const slowest = [...arrivals].filter(([q]) => q >= first && q <= end).map(([q, a]) => { const waits = a.map((t) => t - sent.get(q)!); return { q, quick: Math.min(...waits), over: waits.filter((w) => w > 500) }; }).filter((b) => b.over.length);
for (const b of slowest) console.log(`  Ball ${b.q}: over half a second for ${b.over.length} of ${n} fans (${b.over.join(', ')} ms), while the quickest fan had it in ${b.quick} ms`);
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
