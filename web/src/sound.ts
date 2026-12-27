/** Stadium sound made from noise and tones, so there is nothing to download. */
import type { Ball } from '@shared/types';

let ctx: AudioContext | null = null;
let master: GainNode;
let murmur: GainNode;
let noise: AudioBuffer;
let resting: number | undefined;

function setup() {
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = 0.6;
  master.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const d = noise.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { last = last * 0.86 + (Math.random() * 2 - 1) * 0.14; d[i] = last * 3.2; }
  const src = ctx.createBufferSource(), band = ctx.createBiquadFilter();
  src.buffer = noise;
  src.loop = true;
  band.type = 'bandpass';
  band.frequency.value = 520;
  band.Q.value = 0.5;
  murmur = ctx.createGain();
  murmur.gain.value = 0;
  src.connect(band).connect(murmur).connect(master);
  src.start();
}
export function setSound(on: boolean) {
  if (on && !ctx) setup();
  if (!ctx) return;
  void ctx.resume();
  murmur.gain.setTargetAtTime(on ? 0.12 : 0, ctx.currentTime, 0.4);
  clearTimeout(resting);
  if (!on) resting = window.setTimeout(() => ctx?.suspend(), 900);
}
function roar(size: number, len: number, freq = 900) {
  if (!ctx) return;
  const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noise;
  src.loop = true;
  f.type = 'bandpass';
  f.Q.value = 0.6;
  f.frequency.setValueAtTime(freq * 0.6, t);
  f.frequency.linearRampToValueAtTime(freq * 1.25, t + 0.35);
  f.frequency.linearRampToValueAtTime(freq * 0.7, t + len);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(size, t + 0.22);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 3);
  src.stop(t + len);
}
function knock(at: number, freq: number, size: number, len = 0.09) {
  if (!ctx) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * 0.35, t + len);
  g.gain.setValueAtTime(size, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + len + 0.02);
}
export function ballSound(b: Ball) {
  if (!ctx || ctx.state !== 'running') return;
  const HIT = 0.4;
  if (b.shot) knock(HIT, b.boundary ? 950 : 620, b.boundary ? 0.7 : 0.35);
  if (b.wicket && b.wicket.kind !== 'caught') [0, 0.04, 0.09].forEach((d) => knock(HIT + d, 1500 - d * 6000, 0.35, 0.12));
  if (b.wicket) setTimeout(() => roar(0.9, 3, 760), 450);
  else if (b.runsBat === 6) setTimeout(() => roar(1, 3.4, 1100), 500);
  else if (b.boundary) setTimeout(() => roar(0.65, 2.2, 950), 500);
}
export const cheerSound = (n: number) => { if (ctx?.state === 'running') roar(Math.min(0.8, 0.3 + n * 0.04), 1.6, 1000); };
