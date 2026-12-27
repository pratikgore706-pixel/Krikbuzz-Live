/** The screen itself, as a sheet of glass. It is broken once, ahead of time, into pieces that fit together exactly; a clock then moves every piece. */
import * as THREE from 'three';
import { LIT, lamps } from './light';

const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
type P = [number, number];

/** Long cracks run out from where the ball landed and shorter ones join them up. Every corner is shared, so no gap shows until it moves. */
export function shatter(reach: number, seed = 7): P[][] {
  const r = rnd(seed), spokes = 19, rings: number[] = [];
  for (let q = 0.13; q < reach * 1.5; q *= 1.42 + r() * 0.16) rings.push(q);
  const turn = Array.from({ length: spokes }, (_, i) => ((i + (r() - 0.5) * 0.72) / spokes) * Math.PI * 2);
  const at = rings.map((q, k) => turn.map((a, i): P => { const w = a + (r() - 0.5) * 0.16 + Math.sin(k * 1.3 + i * 2.1) * 0.035, d = q * (1 + (r() - 0.5) * 0.4); return [Math.cos(w) * d, Math.sin(w) * d]; }));
  const out: P[][] = [], mid = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (let i = 0; i < spokes; i++) out.push([[0, 0], at[0]![i]!, at[0]![(i + 1) % spokes]!]);
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < spokes; i++) {
    const j = (i + 1) % spokes, a = at[k]![i]!, b = at[k + 1]![i]!, c = at[k + 1]![j]!, d = at[k]![j]!, f = r();
    if (f < 0.34) out.push([a, b, c], [a, c, d]);
    else if (f < 0.62) out.push([a, b, d], [b, c, d]);
    else if (f < 0.8) { const m = mid(b, c, 0.3 + r() * 0.4); out.push([a, b, m], [a, m, d], [m, c, d]); }
    else out.push([a, b, c, d]);
  }
  return out;
}

export class Glass {
  readonly root = new THREE.Group();
  readonly u = {
    /** How far the cracks have run, how long the pieces have been flying, and a slow clock for the drift once time stands still. */
    uCrack: { value: 0 }, uFly: { value: 0 }, uTime: { value: 0 }, uPic: { value: null as THREE.Texture | null }, uSize: { value: new THREE.Vector2(1, 1) },
    uPush: { value: new THREE.Vector3(0, 0, 0) }, uSeen: { value: 1 },
  };
  constructor(reach: number, chips: number) {
    const pos: number[] = [], home: number[] = [], nor: number[] = [], ran: number[] = [], kind: number[] = [], r = rnd(11), THICK = 0.042;
    for (const cell of shatter(reach)) {
      const area = cell.reduce((s, p, i) => { const q = cell[(i + 1) % cell.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2, ring = area < 0 ? [...cell].reverse() : cell;
      const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cy = ring.reduce((s, p) => s + p[1], 0) / ring.length, k = [r(), r(), r(), r()];
      const add = (x: number, y: number, z: number, n: [number, number, number], e: number) => { pos.push(x - cx, y - cy, z); home.push(cx, cy); nor.push(...n); ran.push(...k); kind.push(e); };
      const bevel = Math.min(0.02, Math.sqrt(Math.abs(area)) * 0.07), n = ring.length;
      // Pull every side in by the same small width to make a ground edge that catches light.
      const inner = ring.map((p, i): P => { const d = Math.hypot(p[0] - cx, p[1] - cy) || 1, t = Math.min(0.4, (bevel * 1.7) / d); void i; return [p[0] + (cx - p[0]) * t, p[1] + (cy - p[1]) * t]; });
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, a = ring[i]!, b = ring[j]!, c = inner[i]!, d = inner[j]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o: P = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
        for (const [z, s] of [[THICK / 2, 1], [-THICK / 2, -1]] as const) {
          const face: [number, number, number] = [0, 0, s], slope: [number, number, number] = [o[0] * 0.72, o[1] * 0.72, s * 0.7], tri = (q: [P, number][]) => (s > 0 ? q : [...q].reverse()).forEach(([p, e]) => add(p[0], p[1], e ? z * 0.45 : z, e ? slope : face, e));
          if (i > 0 && i < n - 1) tri([[inner[0]!, 0], [c, 0], [d, 0]]);
          for (const q of [[c, a, b], [c, b, d]] as [P, P, P][]) (s > 0 ? q : [...q].reverse()).forEach((p) => add(p[0], p[1], p === a || p === b ? z * 0.45 : z, slope, 1));
        }
        for (const [p, z] of [[a, 1], [a, -1], [b, -1], [a, 1], [b, -1], [b, 1]] as [P, number][]) add(p[0], p[1], z * THICK * 0.225, [o[0], o[1], 0], 2);
      }
    }
    const g = new THREE.BufferGeometry(), set = (n: string, v: number[], s: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(v, s));
    set('position', pos, 3); set('aHome', home, 2); set('normal', nor, 3); set('aR', ran, 4); set('aKind', kind, 1);
    const MOVE = /* glsl */ `
uniform float uFly, uTime, uCrack; uniform vec3 uPush;
mat3 turn(vec3 a, float t){ float c = cos(t), s = sin(t), o = 1. - c; return mat3(o * a.x * a.x + c, o * a.x * a.y + a.z * s, o * a.z * a.x - a.y * s, o * a.x * a.y - a.z * s, o * a.y * a.y + c, o * a.y * a.z + a.x * s, o * a.z * a.x + a.y * s, o * a.y * a.z - a.x * s, o * a.z * a.z + c); }`;
    const pieces = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, uniforms: { ...lamps, ...this.u },
      vertexShader: /* glsl */ `attribute vec2 aHome; attribute vec4 aR; attribute float aKind; varying vec3 vN, vP; varying float vK, vOut, vLoose; varying vec4 vR; ${MOVE}
void main(){
  float d = length(aHome); vec2 way = aHome / max(d, .001); vR = aR; vK = aKind;
  // Pieces near the hole leave fast, towards you and outwards. Those at the rim of the screen only lean.
  float loose = exp(-d * d * .34) * (.35 + 1.1 * aR.x) + .012 * (1. - smoothstep(3., 6., d)); vLoose = loose;
  float f = uFly * loose, calm = uTime * .12;
  vec3 axis = normalize(vec3(-way.y + (aR.y - .5) * 1.6, way.x + (aR.z - .5) * 1.6, (aR.w - .5) * 1.4));
  float spin = f * (1.1 + 3.4 * aR.w) + min(1., uFly * 2.) * ((aR.x - .5) * .07 + .02) + sin(calm + aR.y * 30.) * .05 * min(1., f * 2.);
  vec3 c = vec3(aHome, 0.) + vec3(way * f * (.95 + 1.5 * aR.y), f * (1.9 * aR.z * aR.z * 1.6 - .55)); c.y -= f * f * .05;
  c += vec3(sin(calm * .8 + aR.z * 20.), cos(calm * .7 + aR.x * 20.), sin(calm + aR.w * 20.)) * .035 * min(1., f * 2.);
  // A finger or a pointer near a floating piece nudges it away.
  vec2 off = c.xy - uPush.xy; float near = exp(-dot(off, off) * 2.6) * uPush.z * min(1., f * 2.5); c.xy += off * near * .55; spin += near * .7;
  mat3 m = turn(axis, spin); vec3 p = c + m * position; vN = normalize(mat3(modelViewMatrix) * (m * normal)); vec4 v = modelViewMatrix * vec4(p, 1.); vP = v.xyz; vOut = d + length(position.xy) * .2; gl_Position = projectionMatrix * v; }`,
      fragmentShader: /* glsl */ `varying vec3 vN, vP; varying float vK, vOut, vLoose; varying vec4 vR; uniform sampler2D uPic; uniform vec2 uSize; uniform float uCrack, uFly, uSeen; uniform mat4 cameraMatrixWorld;
${LIT}
uniform mat4 uTurn;
vec3 pic(vec2 uv, float l){ return textureLod(uPic, clamp(uv, .002, .998), l).rgb; }
void main(){
  if (vOut > uCrack) discard;
  vec3 N = normalize(vN), V = normalize(-vP); if (dot(N, V) < 0.) N = -N;
  vec2 uv = gl_FragCoord.xy / uSize; float moved = min(1., uFly * 3.);
  // Light bends on its way through, and blue bends a little more than red.
  vec3 T = refract(-V, N, 1. / 1.5); vec2 b = (T.xy - (-V).xy) * vec2(uSize.y / uSize.x, 1.) * (vK > .5 ? .5 : .32) * mix(.35, 1., moved);
  float l = vK > .5 ? 2.2 : .4; vec3 c = vec3(pic(uv + b * .94, l).r, pic(uv + b, l).g, pic(uv + b * 1.07, l).b);
  float nv = max(dot(N, V), 0.), f = .04 + .96 * pow(1. - nv, 5.);
  c *= mix(vec3(.93, .975, .96), vec3(.62, .86, .8), vK > .5 ? .75 : 1. - nv);
  vec3 W = normalize((uTurn * vec4(N, 0.)).xyz), VW = normalize((uTurn * vec4(V, 0.)).xyz), R = reflect(-VW, W), g = vec3(0.);
  for (int i = 0; i < 4; i++) g += uLamp[i] * (bank(R, uLampDir[i], .12, vec2(.42, .26)) * 9. + pow(max(dot(R, uLampDir[i]), 0.), 40.) * 1.6 + pow(max(dot(R, uLampDir[i]), 0.), 5.) * .16);
  g += pic(vec2(.5) + R.xy * .32, 4.) * .9;
  if (vK < .5) g *= mix(.12, 1., moved);
  c = c * (1. - f) + g * (f * 1.5 + (vK > .5 ? .07 : .05));
  if (vK > 1.5) c += vec3(.05, .13, .11) * (.3 + .7 * abs(N.y)) * uSeen;
  else if (vK > .5) c += (vec3(.05, .075, .075) * (1. - abs(N.z)) + .012) * uSeen;
  // Fine scratches and hackle marks near the break.
  gl_FragColor = vec4(c, 1.);
}` }));
    (pieces.material as THREE.ShaderMaterial).uniforms.uTurn = this.turn;
    pieces.frustumCulled = false;
    pieces.renderOrder = 2;
    this.root.add(pieces);

    // Splinters: hundreds of small sharp chips that flash as they turn.
    const cg = new THREE.InstancedBufferGeometry(), base = new Float32Array([0, 1, 0, -0.55, -0.6, 0.1, 0.5, -0.45, -0.1, 0, 1, 0, 0.5, -0.45, -0.1, 0.12, -0.1, 0.34, 0, 1, 0, 0.12, -0.1, 0.34, -0.55, -0.6, 0.1]);
    cg.setAttribute('position', new THREE.BufferAttribute(base, 3));
    cg.computeVertexNormals();
    const v = new Float32Array(chips * 4), q = new Float32Array(chips * 4);
    for (let i = 0; i < chips; i++) {
      const a = r() * 6.283, d = r() ** 1.6 * 1.7;
      v.set([Math.cos(a) * d, Math.sin(a) * d, r() ** 1.5 * 3.4 - 0.9, 0.006 + 0.03 * r() ** 4], i * 4);
      q.set([r(), r(), r(), r()], i * 4);
    }
    cg.setAttribute('aV', new THREE.InstancedBufferAttribute(v, 4));
    cg.setAttribute('aR', new THREE.InstancedBufferAttribute(q, 4));
    cg.instanceCount = chips;
    const small = new THREE.Mesh(cg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...lamps, ...this.u, uTurn: this.turn }, vertexShader: /* glsl */ `attribute vec4 aV, aR; varying vec3 vN, vP; ${MOVE}
void main(){ float f = uFly, calm = uTime * .15; vec3 c = aV.xyz * (f * 1.55 + .02) + vec3(sin(calm + aR.x * 20.), cos(calm + aR.y * 20.), 0.) * .03; vec2 off = c.xy - uPush.xy; c.xy += off * exp(-dot(off, off) * 3.) * uPush.z * .8;
  mat3 m = turn(normalize(aR.xyz - .5), f * 9. * aR.w + aR.x * 6. + calm * (aR.y + .4)); vec3 p = c + m * position * aV.w * min(1., f * 6.); vN = mat3(modelViewMatrix) * (m * normal); vec4 v = modelViewMatrix * vec4(p, 1.); vP = v.xyz; gl_Position = projectionMatrix * v; }`,
      fragmentShader: /* glsl */ `varying vec3 vN, vP; uniform sampler2D uPic; uniform vec2 uSize; uniform mat4 uTurn;
${LIT}
void main(){ vec3 N = normalize(vN), V = normalize(-vP); if (dot(N, V) < 0.) N = -N; vec3 R = reflect(-normalize((uTurn * vec4(V, 0.)).xyz), normalize((uTurn * vec4(N, 0.)).xyz)); float s = 0.; for (int i = 0; i < 4; i++) s += uLamp[i] * (pow(max(dot(R, uLampDir[i]), 0.), 22.) * 7. + .05); vec3 c = textureLod(uPic, clamp(gl_FragCoord.xy / uSize + N.xy * .1, 0., 1.), 2.).rgb; gl_FragColor = vec4(c * .9 + vec3(.9, 1., 1.) * s, 1.); }` }));
    small.frustumCulled = false;
    this.root.add(small);
  }
  readonly turn = { value: new THREE.Matrix4() };
}
