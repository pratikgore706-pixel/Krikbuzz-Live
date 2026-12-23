/**
 * The judges' realtime test, runnable by anyone:
 *   npm run load -- http://localhost:8080 50 40
 * Connects N fans, times every ball to every fan, then drops them all and checks the replay.
 * With two addresses separated by a comma, fans are split across two servers.
 */
import { WebSocket } from 'ws';
const [targets = 'http://localhost:8080', count = '50', secs = '40'] = process.argv.slice(2);
const bases = targets.split(',').map((t) => t.replace(/\/$/, '')), n = Number(count);
type C = { sock: WebSocket; seqs: number[]; base: string };
const arrivals = new Map<number, number[]>(), sent = new Map<number, number>();

async function skew(base: string) {
  // Our clock and the server's may differ. The first copy of each ball to arrive is the fair zero point,
  // and the server's own timestamp is reported too.
  const t = Date.now(), r = await fetch(`${base}/api/health`), d = Date.parse(r.headers.get('date') ?? '') || t;
  return { rtt: Date.now() - t, d };
}
const open = (base: string, since?: number) => new Promise<C>((ok, no) => {
  const sock = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?matchId=demo${since == null ? '' : `&since=${since}`}`), c: C = { sock, seqs: [], base };
  sock.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.type !== 'ball') return;
    c.seqs.push(m.seq);
    if (since == null) { arrivals.set(m.seq, [...(arrivals.get(m.seq) ?? []), Date.now()]); sent.set(m.seq, m.ts); }
  });
  sock.on('open', () => ok(c));
  sock.on('error', no);
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const gaps = (s: number[]) => s.filter((x, i) => i && x !== s[i - 1]! + 1).length;

console.log(`Connecting ${n} fans to ${bases.join(' and ')} (round trip ${(await skew(bases[0]!)).rtt} ms)`);
const fans = await Promise.all(Array.from({ length: n }, (_, i) => open(bases[i % bases.length]!)));
await sleep(Number(secs) * 1000);
const full = [...arrivals].filter(([, a]) => a.length === n), partial = [...arrivals].filter(([s, a]) => a.length !== n && s !== Math.max(...arrivals.keys()) && s !== Math.min(...arrivals.keys()));
const spread = full.map(([, a]) => Math.max(...a) - Math.min(...a)), total = full.flatMap(([s, a]) => a.map((t) => t - sent.get(s)!)).sort((a, b) => a - b), times = [...arrivals.values()].map((a) => Math.min(...a)).sort((a, b) => a - b), between = times.slice(1).map((t, i) => t - times[i]!);
const pct = (p: number) => total[Math.min(total.length - 1, Math.floor(total.length * p))];
console.log(`Balls seen by all ${n}: ${full.length}. Balls missed by anyone: ${partial.length}. Fans with a gap: ${fans.filter((f) => gaps(f.seqs)).length}`);
console.log(`Bowled to received: median ${pct(0.5)} ms, 99% ${pct(0.99)} ms, worst ${total.at(-1)} ms. First to last fan: worst ${Math.max(...spread)} ms`);
console.log(`Longest wait between balls: ${Math.max(...between)} ms`);

const last = fans.map((f) => f.seqs.at(-1)!);
fans.forEach((f) => f.sock.terminate());
await sleep(8000);
const back = await Promise.all(last.map((s, i) => open(bases[(i + 1) % bases.length]!, s)));
await sleep(5500);
const bad = back.filter((c, i) => c.seqs[0] !== last[i]! + 1 || gaps(c.seqs) || c.seqs.length < 3).length;
console.log(`Reconnected after 8 seconds away: ${n - bad} of ${n} got every missed ball in order (about ${back[0]!.seqs.length} each)`);
back.forEach((c) => c.sock.close());
const pass = full.length > 0 && !partial.length && total.at(-1)! < 1000 && Math.max(...between) <= 3000 && !bad;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
