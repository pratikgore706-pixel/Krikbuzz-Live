/** What the ball meets on its way: the clay of the pitch, a willow bat and the dust they throw up. All of it is worked out from
 *  a moment in time and never remembered, so scrolling back plays everything backwards. Sizes are in ball widths: the ball's radius is 1. */
import * as THREE from 'three';
import { LIT, lamps } from './light';

const SHADOW = /* glsl */ `
uniform vec3 uBall; uniform float uBallHere;
// How much of a lamp the ball hides from a point.
float hidden(vec3 p, vec3 L){ vec3 q = uBall - p; float t = dot(q, L); if (t < 0.) return 1.; float d = length(q - L * t); return mix(1., smoothstep(1. - .06 * t - .1, 1. + .06 * t + .1, d), uBallHere); }`;
const VERT = /* glsl */ `varying vec3 vO, vP, vN; void main(){ vO = position; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;

/** What the pitch and the bat need to know about the ball, to be in its shadow. */
export const shade = { uBall: { value: new THREE.Vector3() }, uBallHere: { value: 1 } };

export class Clay {
  readonly mesh: THREE.Mesh;
  readonly u = { uTravel: { value: 0 }, uShow: { value: 0 }, uMark: { value: new THREE.Vector3(0, 0, 0) } };
  constructor() {
    const g = new THREE.PlaneGeometry(260, 260);
    g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, uniforms: { ...lamps, ...shade, ...this.u }, vertexShader: VERT,
      fragmentShader: /* glsl */ `varying vec3 vO, vP, vN; uniform float uTravel, uShow; uniform vec3 uMark;
${LIT}${SHADOW}
vec2 r2(vec2 p){ return vec2(hash1(p), hash1(p + 17.3)); }
float cracks(vec2 p){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); float d = length(g + r2(i + g) - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; }
float land(vec2 p){ float big = fbm(vec3(p * .09, 1.)), c = cracks(p * .1 + big * 1.4), open = smoothstep(.5, .62, big + .12); return big * 1.1 + noise3(vec3(p * 1.1, 4.)) * .16 + noise3(vec3(p * 4.7, 9.)) * .075
#ifndef LITE
  + noise3(vec3(p * 15., 2.)) * .03
#endif
  - (1. - smoothstep(.0, .1, c)) * .32 * open - exp(-dot(p - uMark.xy, p - uMark.xy) * 1.4) * .5 * uMark.z; }
void main(){
  vec2 p = vP.xz + vec2(0., uTravel); float far = length(vP - cameraPosition), e = .02 + far * .0016, h = land(p);
  vec3 N = normalize(vec3(h - land(p + vec2(e, 0.)), e * 1.5, h - land(p + vec2(0., e)))), V = normalize(cameraPosition - vP);
  N = normalize(mix(N, vec3(0., 1., 0.), smoothstep(20., 90., far) * .8));
  float tone = fbm(vec3(p * .35, 3.)), grit = noise3(vec3(p * 22., 6.));
  vec3 alb = mix(vec3(.085, .052, .028), vec3(.2, .138, .08), smoothstep(.25, .75, tone + h * .12)) * (.6 + .7 * grit);
  float straw = smoothstep(.62, .72, noise3(vec3(p.x * 9. + sin(p.y * .8), p.y * 1.1, 3.))) * smoothstep(.45, .7, fbm(vec3(p * .16, 8.)));
  alb = mix(alb, vec3(.2, .18, .06), straw * .4);
  float s[4]; for (int i = 0; i < 4; i++) s[i] = hidden(vP, uLampDir[i]);
  float close = mix(1., smoothstep(.0, 2.4, length(vP - uBall) - .55), uBallHere * .8);
  vec3 c = lit(N, V, alb, vec3(.03), .92, 0., .5, close, s);
  float edge = smoothstep(105., 26., far) * uShow;
  gl_FragColor = vec4(c, edge);
}` }));
    this.mesh.renderOrder = -1;
  }
}

/** A plain English willow bat with no name on it. It stands with its toe down, its face towards +z and the sweet spot at the origin. */
export class Bat {
  readonly root = new THREE.Group();
  constructor() {
    const pos: number[] = [], idx: number[] = [], RINGS = 46, AROUND = 40, half = 1.52;
    // One slice of the blade: a gently bowed face, soft edges and a spine behind.
    const slice = (k: number, y: number, w: number, deep: number) => {
      for (let i = 0; i <= AROUND; i++) {
        const a = (i / AROUND) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), x = Math.sign(c) * Math.abs(c) ** 0.5 * w;
        const z = s >= 0 ? s ** 0.55 * 0.17 : -(Math.abs(s) ** 0.8) * deep * (1 - 0.66 * Math.abs(x / w) ** 1.25);
        pos.push(x, y, z - 0.17);
      }
      void k;
    };
    for (let k = 0; k <= RINGS; k++) {
      const t = k / RINGS, y = -5.2 + t * 21, toe = Math.min(1, (y + 5.2) / 1.1), neck = THREE.MathUtils.smoothstep(y, 13.2, 15.8);
      const round = Math.sqrt(Math.max(0.02, 1 - (1 - toe) ** 2.4));
      slice(k, y, (half * (0.62 + 0.38 * round)) * (1 - neck) + 0.5 * neck, (0.75 + 0.75 * Math.exp(-(((y - 0.4) / 5.6) ** 2))) * round * (1 - neck) + 0.5 * neck);
    }
    const R = AROUND + 1;
    for (let k = 0; k < RINGS; k++) for (let i = 0; i < AROUND; i++) { const a = k * R + i, b = a + R; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const mid = pos.length / 3;
    pos.push(0, -5.24, -0.4);
    for (let i = 0; i < AROUND; i++) idx.push(mid, i, i + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const uniforms = { ...lamps, ...shade }, blade = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms, vertexShader: VERT, fragmentShader: /* glsl */ `varying vec3 vO, vP, vN;
${LIT}${SHADOW}
void main(){
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N;
  float bend = fbm(vec3(vO.x * .9, vO.y * .1, 2.)) * 1.5, line = (vO.x + bend) * 2.9, grain = smoothstep(0., .8, fract(line)) * smoothstep(1., .86, fract(line)) * (.5 + .5 * hash1(vec2(floor(line), 3.)));
  float fibre = noise3(vec3(vO.x * 60., vO.y * 1.4, vO.z * 40.)), pores = smoothstep(.7, .85, noise3(vec3(vO.x * 34., vO.y * 2.6, 5.)));
  vec3 alb = mix(vec3(.66, .49, .29), vec3(.5, .32, .16), grain * .55) * (.86 + .2 * fibre) * (1. - .1 * pores);
  alb *= .82 + .3 * fbm(vec3(vO.xy * .4, 7.));
  // Red smudges and small dents where other balls have been.
  float face = smoothstep(.2, .6, N.z * .5 + .5) * step(-.4, vO.z);
  for (int i = 0; i < 6; i++) { float f = float(i); vec2 at = vec2(hash1(vec2(f, 2.)) - .5, hash1(vec2(f, 7.))) * vec2(1.9, 8.) - vec2(0., 3.6); float r = length((vO.xy - at) * vec2(1., .8)) / (.35 + .35 * hash1(vec2(f, 4.))); float m = smoothstep(1., .55, r) * smoothstep(.3, .7, fbm(vec3(vO.xy * 3.2, f)) + .16); alb = mix(alb, vec3(.42, .07, .05), m * .34 * face); N = normalize(N + vec3((vO.xy - at) * exp(-r * r * 3.) * .5, 0.) * face); }
  N = normalize(N + vec3((fibre - .5) * .13 + (grain - .5) * .05, 0., 0.));
  float s[4]; for (int i = 0; i < 4; i++) s[i] = hidden(vP, uLampDir[i]);
  float touch = mix(1., smoothstep(.1, 1.7, length(vP - uBall) - .75), uBallHere * .8);
  gl_FragColor = vec4(lit(N, V, alb, vec3(.04), .55, .22, .5, touch, s), 1.);
}` }));
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.56, 9, 20, 60).translate(0, 19.6, -0.2), new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: /* glsl */ `varying vec3 vO, vP, vN;
${LIT}
void main(){ vec3 V = normalize(cameraPosition - vP), N = normalize(vN); float a = atan(vO.x, vO.z), w = sin(vO.y * 11. + a); N = normalize(N + vec3(0., w * .35, 0.)); float s[4]; for (int i = 0; i < 4; i++) s[i] = 1.; gl_FragColor = vec4(lit(N, V, vec3(.03) + .02 * w, vec3(.04), .6, .15, .4, 1., s), 1.); }` }));
    this.root.add(blade, grip);
  }
}

/** A burst of dust: a few hundred soft puffs and a few thousand grains, thrown out at time 0 and slowed by the air. */
export class Dust {
  readonly root = new THREE.Group();
  readonly t = { value: -1 };
  private size = { value: 1 };
  constructor(o: { grains: number; puffs: number; tint: string; way: [number, number, number]; spread: number; speed: number; fall: number; big: number }) {
    const make = (n: number, puff: boolean) => {
      const g = new THREE.BufferGeometry(), v = new Float32Array(n * 3), r = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, z = Math.random() * 2 - 1, q = Math.sqrt(1 - z * z), k = o.speed * (puff ? 0.25 + 0.5 * Math.random() : 0.25 + 1.5 * Math.random() ** 2.6);
        v[i * 3] = (Math.cos(a) * q * o.spread + o.way[0]) * k; v[i * 3 + 1] = (Math.abs(z) * o.spread * 0.8 + o.way[1]) * k * (puff ? 0.55 : 1); v[i * 3 + 2] = (Math.sin(a) * q * o.spread + o.way[2]) * k;
        r.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
      }
      g.setAttribute('position', new THREE.BufferAttribute(v, 3));
      g.setAttribute('aR', new THREE.BufferAttribute(r, 4));
      const m = new THREE.Points(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, defines: puff ? { PUFF: '' } : {},
        uniforms: { ...lamps, uT: this.t, uSize: this.size, uFall: { value: puff ? o.fall * 0.06 : o.fall }, uTint: { value: new THREE.Color(o.tint) }, uBig: { value: o.big } },
        vertexShader: /* glsl */ `attribute vec4 aR; uniform float uT, uSize, uFall, uBig; varying vec4 vR; varying float vA; varying vec3 vP;
void main(){ vR = aR; float t = max(uT, 0.), drag = 1.1 + aR.x * 1.6, s = (1. - exp(-t * drag)) / drag; vec3 p = position * s; p.y -= uFall * t * t * .5; p.y = max(p.y, 0.);
  p += .12 * t * vec3(sin(aR.y * 40. + t * 2.), 0., cos(aR.z * 40. + t * 1.7));
  
#ifdef PUFF
  p.y += uBig * .45 * s;
#endif
  vec4 w = modelMatrix * vec4(p, 1.); vP = w.xyz; vec4 c = viewMatrix * w; gl_Position = projectionMatrix * c;
#ifdef PUFF
  float r = uBig * (.3 + 1.2 * aR.w * aR.w) * (.14 + 1.7 * s); vA = smoothstep(0., .05, t) * exp(-t * (.7 + aR.y * .6)) * .11 * smoothstep(.02, .55, s);
#else
  float r = .007 + .026 * aR.w * aR.w * aR.w; vA = smoothstep(0., .02, t) * exp(-t * .35);
#endif
  gl_PointSize = step(0., uT) * max(r * uSize * projectionMatrix[1][1] / -c.z, 1.); vA *= smoothstep(1.5, 3.4, -c.z); }`,
        fragmentShader: /* glsl */ `varying vec4 vR; varying float vA; varying vec3 vP; uniform vec3 uTint;
${LIT}
void main(){ vec2 q = gl_PointCoord * 2. - 1.; float d = dot(q, q); if (d > 1.) discard; vec3 V = normalize(cameraPosition - vP), c = vec3(0.); vec3 n = normalize(vec3(q.x, -q.y, sqrt(1. - d)));
  // Dust is brightest with the light behind it.
  for (int i = 0; i < 4; i++) c += uLamp[i] * (.35 + 1.6 * pow(max(dot(-V, uLampDir[i]), 0.), 4.));
  c = (c * .52 + uRim * .12 + .02) * uTint;
#ifdef PUFF
  float n1 = fbm(vec3(q * 1.7 + vR.xy * 20., vR.z * 9.)), a = vA * pow(1. - d, 1.3) * smoothstep(.36, .68, n1); c *= .7 + 1.9 * n1 * (.6 + .4 * -q.y);
#else
  c *= 1.1 + .9 * vR.z; float a = vA * smoothstep(1., .5, d);
#endif
  gl_FragColor = vec4(c, a); }` }));
      m.frustumCulled = false;
      m.renderOrder = puff ? 6 : 5;
      this.root.add(m);
    };
    make(o.puffs, true);
    make(o.grains, false);
  }
  set(t: number, pixels: number) { this.t.value = t; this.size.value = pixels; this.root.visible = t > 0 && t < 9; }
}
