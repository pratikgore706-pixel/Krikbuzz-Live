/**
 * The story on the front page. A child hits a ball in a narrow lane, it flies over the rooftops into the
 * stadium, a real ball of the match is hit for six, its light spreads over the city, and one of those
 * lights comes down to the phone the children are watching.
 *
 * It is one world, not a set of scenes: the lane stands outside the same ground the match is shown on.
 * `u` is how far the story has gone, from 0 to 5, and everything here is worked out from it, so scrolling
 * back plays it backwards.
 */
import * as THREE from 'three';
import type { Director, Ground } from './scene';
import { person } from './people';
import { Star, poseAt } from './star';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const { clamp, lerp } = THREE.MathUtils;
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const span = (u: number, a: number, b: number) => clamp((u - a) / (b - a), 0, 1);
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** The lane runs towards the open side of the stadium. */
const KID_Z = 246, FRIEND_Z = 221, LANE = 11, HIT = 0.36;
export const inLane = (x: number, z: number) => z > 95 && Math.abs(x) < 185;
const LAMPS = [V(-9, 11, 252), V(9, 11.5, 232), V(-9, 11, 208), V(9, 11.5, 180)];

// ---------- one light for the whole lane ----------
/** Walls, roofs, windows and the road are lit in one small program: evening sun, or street lamps at night. */
const light = {
  uNight: { value: 1 }, uTime: { value: 0 }, uWake: { value: 0 }, uHaze: { value: new THREE.Color() }, uLamps: { value: LAMPS },
};
const walls = () => new THREE.ShaderMaterial({
  uniforms: light,
  vertexShader: `attribute float kind; varying vec3 vAt, vN, vIn; flat varying vec3 vTint; flat varying float vKind, vSeed;
    void main(){
      vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vIn = (position + vec3(.5, .5, .5)) * size; vKind = kind; vTint = instanceColor;
      vN = normalize(mat3(instanceMatrix) * (normal / (size * size)));
      vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.98, 78.23))) * 437.58);
      vec4 w = instanceMatrix * vec4(position, 1.); vAt = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `varying vec3 vAt, vN, vIn; flat varying vec3 vTint; flat varying float vKind, vSeed;
    uniform float uNight, uTime, uWake; uniform vec3 uHaze, uLamps[4];
    float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    void main(){
      vec3 n = normalize(vN), tint = vTint, glow = vec3(0.);
      bool up = n.y > .5;
      if (vKind < .5 && !up) {
        // Painted a storey at a time, with a band where each floor meets the next.
        float across = abs(n.x) > abs(n.z) ? vIn.z : vIn.x;
        vec2 g = vec2(across / 4.6, vIn.y / 7.), id = floor(g), f = fract(g);
        tint *= .94 + .1 * step(.5, h(vec2(id.y, vSeed)));
        tint *= 1. - .3 * smoothstep(.05, .0, f.y) * step(.5, id.y);
        tint *= .8 + .2 * smoothstep(0., 3., vIn.y);
        vec2 q = abs(f - vec2(.5, .56));
        float win = step(q.x, .23) * step(q.y, .24), frame = step(q.x, .29) * step(q.y, .29);
        float who = h(id + vSeed * 57.), on = step(.52 - uWake * .3, who);
        vec3 pane = mix(vec3(.16, .2, .26), vec3(.05), uNight);
        vec3 warm = mix(vec3(1., .72, .36), vec3(1., .86, .62), h(id + 3.));
        tint = mix(tint, tint * 1.25 + .06, frame - win);
        // A cross bar, and a curtain in some of them.
        float bar = step(abs(f.x - .5), .012) + step(abs(f.y - .56), .012);
        tint = mix(tint, pane, win * (1. - min(1., bar)));
        glow = warm * win * (1. - min(1., bar) * .8) * on * (.55 + .5 * h(id + 9.)) * mix(.35, 1., uNight) * (.75 + .25 * smoothstep(.3, .8, f.y));
      } else if (vKind < 1.5 && vKind > .5) {
        // The road: worn in the middle, cracked at the edges.
        float r = h(floor(vAt.xz * 1.6)), big = h(floor(vAt.xz * .35 + 7.));
        tint *= .9 + .12 * r + .08 * big;
      } else if (vKind > 1.5) glow = tint * mix(.12, .32, uNight); // cloth and awnings, lit from behind
      if (up && vKind < .5) tint *= .72;
      vec3 sun = normalize(vec3(-.62, .3, -.45));
      vec3 day = tint * (vec3(1.25, .86, .56) * max(dot(n, sun), 0.) + vec3(.62, .56, .62) + vec3(.16, .13, .1) * max(n.y, 0.));
      vec3 dark = tint * (vec3(.085) + vec3(.1, .105, .12) * max(-n.z, 0.) + vec3(.06) * max(n.y, 0.));
      for (int i = 0; i < 4; i++) { vec3 l = uLamps[i] - vAt; float d = dot(l, l); dark += tint * vec3(1., .66, .33) * max(dot(n, l) / sqrt(d) * .85 + .15, 0.) * 1.7 / (1. + d * .011); }
      float far = smoothstep(120., 480., distance(vAt, cameraPosition));
      gl_FragColor = vec4(mix(mix(day, dark, uNight), uHaze, far * .8) + glow * (1. - far * .5), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

interface Box { x: number; y: number; z: number; w: number; h: number; d: number; c: number; k?: number; ry?: number; rx?: number }
function build(geo: THREE.BufferGeometry, list: Box[], mat: THREE.Material) {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(), c = new THREE.Color();
  list.forEach((b, i) => {
    o.position.set(b.x, b.y + b.h / 2, b.z); o.rotation.set(b.rx ?? 0, b.ry ?? 0, 0); o.scale.set(b.w, b.h, b.d); o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, c.set(b.c));
  });
  geo.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(list.map((b) => b.k ?? 0)), 1));
  mesh.frustumCulled = false;
  return mesh;
}

const PAINT = [0xc98a5a, 0x5e9a94, 0xd6a94e, 0xb9675c, 0x7f94ad, 0xcfc0a4, 0x8fa878, 0xc77f8d];
const CLOTH = [0xe8483f, 0xffc23d, 0x2fa89a, 0xf4f1e8, 0x3f6fc4, 0xff7fae];

/** The comet behind the ball, and the lights that fly out over the city. */
const streak = (tint: number) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { tint: { value: new THREE.Color(tint) }, head: { value: 0 }, tail: { value: 0.3 }, alpha: { value: 1 } },
  vertexShader: 'attribute float late; varying float u, l; void main(){ u = uv.x; l = late; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying float u, l; uniform vec3 tint; uniform float head, tail, alpha;
    void main(){
      float at = head - l; if (u > at || alpha < .01) discard;
      float k = exp((u - at) / tail * 4.);
      gl_FragColor = vec4(mix(tint, vec3(1.), k * k * .7) * k * alpha, 1.);
      #include <colorspace_fragment>
    }`,
});
function tube(path: THREE.Curve<THREE.Vector3>, along: number, r: number, late = 0) {
  const g = new THREE.TubeGeometry(path, along, r, 5);
  return g.setAttribute('late', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(late), 1));
}
function joinTubes(list: THREE.BufferGeometry[]) {
  const out = new THREE.BufferGeometry(), index: number[] = [];
  let base = 0;
  for (const g of list) { for (const i of g.index!.array) index.push(i + base); base += g.getAttribute('position').count; }
  for (const [k, n] of [['position', 3], ['uv', 2], ['late', 1]] as const) out.setAttribute(k, new THREE.Float32BufferAttribute(list.flatMap((g) => [...g.getAttribute(k).array]), n));
  list.forEach((g) => g.dispose());
  return out.setIndex(index);
}
/** Round dots of light whose size falls off with distance. `far` marks the city's phones, which wake as the wave reaches them. */
const dots = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { ...light, uWave: { value: 0 }, uScale: { value: 1 } },
  vertexShader: `attribute vec4 dot4; attribute vec3 tint; varying vec3 vTint; varying float vA; uniform float uWave, uTime, uNight, uScale;
    void main(){
      vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p;
      float woke = dot4.y < .5 ? 1. : smoothstep(0., 40., uWave - length(position.xz)), twinkle = .82 + .18 * sin(uTime * 2. + dot4.z * 40.);
      vA = mix(dot4.w, 1., woke) * twinkle * mix(.55, 1., uNight); vTint = mix(tint, vec3(1., .78, .36), dot4.y * woke * .7);
      gl_PointSize = clamp(dot4.x * uScale * (1. + dot4.y * woke * .7) / -p.z, 1.5, 90.);
    }`,
  fragmentShader: `varying vec3 vTint; varying float vA;
    void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; float core = smoothstep(.42, .2, d); gl_FragColor = vec4(vTint * (core + pow(1. - d, 2.5) * .5) * vA, 1.);
      #include <colorspace_fragment>
    }`,
});
function points(list: { p: THREE.Vector3; size: number; far?: boolean; tint: number; dim?: number }[], mat: THREE.ShaderMaterial) {
  const c = new THREE.Color(), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((x) => x.p.toArray()), 3));
  g.setAttribute('dot4', new THREE.Float32BufferAttribute(list.flatMap((x, i) => [x.size, x.far ? 1 : 0, hash(i), x.dim ?? 1]), 4));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(list.flatMap((x) => c.set(x.tint).toArray()), 3));
  const o = new THREE.Points(g, mat);
  o.frustumCulled = false;
  return o;
}

export interface OnPhone { team: string; score: string; line: string; colour: string; mark: string }

// Where the camera stands along the story. Wide screens, then tall ones, which need more room.
type Key = [u: number, pos: [number, number, number], look: [number, number, number], fov: number];
const WIDE: Key[] = [
  [0, [8.4, 4.4, 258.5], [-1.4, 6.4, 234], 42], [HIT, [7.4, 3.6, 257.5], [-0.8, 7, 234], 42], [0.62, [7, 30, 266], [0, 44, 190], 44], [1, [12, 92, 186], [0, 44, 60], 42],
  [1.55, [10, 58, 98], [1, 10, 4], 42], [2, [6.4, 7.6, 20.5], [0.2, 5.2, -4], 40], [3, [-34, 12, 45], [2, 9, -14], 42], [3.55, [-20, 90, 150], [0, 14, 0], 44], [4, [0, 128, 236], [0, 6, 4], 44], [4.5, [2, 64, 282], [0, 6, 190], 44], [5, [0.4, 5, 262.5], [0, 4.5, 246], 38],
];
const TALL: Key[] = [
  [0, [8, 4.6, 261], [-0.2, 5.6, 238], 50], [HIT, [7.2, 3.8, 260], [-0.2, 6.4, 238], 50], [0.62, [7, 32, 272], [0, 46, 190], 52], [1, [12, 106, 200], [0, 40, 60], 54],
  [1.55, [10, 62, 104], [1, 10, 4], 52], [2, [6.6, 8.4, 24], [0.8, 5, -4], 46], [3, [-34, 14, 58], [2, 9, -14], 52], [3.55, [-20, 100, 170], [0, 14, 0], 56], [4, [0, 150, 262], [0, 6, 4], 56], [4.5, [2, 72, 292], [0, 6, 190], 54], [5, [0.4, 5.6, 267], [0, 3.9, 246], 46],
];

export class Journey implements Director {
  private u = 0;
  private goal = 0;
  private moving = 0;
  private all = new THREE.Group();
  private lane = new THREE.Group();
  private kid: Star;
  private friend: Star;
  private pals;
  private ball: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private halo: THREE.Sprite;
  private trail: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private arcs: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private home: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private out: THREE.CatmullRomCurve3;
  private back: THREE.CatmullRomCurve3;
  private sparks = dots();
  private rays = { wide: this.rail(WIDE), tall: this.rail(TALL) };
  private phone = new THREE.Group();
  private face = { canvas: document.createElement('canvas'), tex: null as unknown as THREE.CanvasTexture, now: '' };
  private far: boolean | null = null;
  private cut = 0;
  private wave = 0;
  /** The network is off: the lights over the city go out until it is back. */
  offline = false;

  constructor(private ground: Ground, compact: boolean) {
    ground.scene.add(this.all);
    this.all.add(this.lane);
    this.buildLane(compact);
    const child = (name: string, part: 'bat' | 'bowl', colour: string, shorts: string, skin: number, hair: number) => new Star({ name, part, colour, word: '', street: { shorts, skin, hair } });
    this.kid = child('Kid', 'bat', '#e8a013', '#2b3a55', 0, 3);
    this.friend = child('Friend', 'bowl', '#2a9d8f', '#5a3b2a', 2, 1);
    this.lane.add(this.stand(this.kid, 1.1, KID_Z, Math.PI / 2), this.stand(this.friend, 1.4, FRIEND_Z, Math.PI / 2));
    const rim = { value: 0.5 }, kit = (a: number, b: number) => ({ main: { value: new THREE.Color(a) }, dark: { value: new THREE.Color(b) } });
    this.pals = [[-6.2, 236, 0.9, 0xd9564a, 0x3b4a63], [7.4, 226, -1.2, 0xe9e4d4, 0x4a3a30], [-7.4, 214, 0.5, 0x4d86c9, 0x2b2b2b]].map(([x, z, ry, a, b]) => {
      const f = person('field', kit(a!, b!), rim);
      f.home.set(x!, 0.1, z!); f.root.position.copy(f.home); f.root.rotation.y = ry!; f.root.scale.setScalar(0.94);
      f.root.traverse((o) => { o.castShadow = false; });
      this.lane.add(f.root);
      return f;
    });

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 14), new THREE.MeshBasicMaterial({ color: 0xd9f25c, toneMapped: false }));
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: 0xfff0b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.all.add(this.ball, this.halo);
    this.out = new THREE.CatmullRomCurve3([V(0.6, 1.7, KID_Z - 0.9), V(0.4, 18, 228), V(0, 52, 196), V(-1, 84, 150), V(0, 82, 104), V(1, 52, 58), V(2, 22, 26), V(2.3, 6.6, 10.6)], false, 'centripetal');
    this.trail = new THREE.Mesh(tube(this.out, 160, 0.26), streak(0xffd04a));
    this.trail.material.uniforms.tail!.value = 0.22;
    this.back = new THREE.CatmullRomCurve3([V(0, 40, 0), V(-6, 96, 60), V(-4, 100, 140), V(0, 66, 205), V(0.2, 24, 238), V(0, 5, KID_Z + 0.6)], false, 'centripetal');
    this.home = new THREE.Mesh(tube(this.back, 120, 0.42), streak(0xff8fc0));
    this.home.material.uniforms.tail!.value = 0.3;

    // From the middle of the ground to phones all over the city.
    const ends: THREE.Vector3[] = [], arcs: THREE.BufferGeometry[] = [];
    for (let i = 0; i < (compact ? 22 : 34); i++) {
      const a = i * 2.39996 + 0.4, r = 175 + hash(i + 0.2) * 250, end = V(Math.sin(a) * r, 8 + hash(i) * 16, Math.cos(a) * r);
      const mid = end.clone().multiplyScalar(0.46).setY(66 + r * 0.2 + hash(i + 0.6) * 30);
      ends.push(end);
      arcs.push(tube(new THREE.QuadraticBezierCurve3(V(0, 34, 0), mid, end), 34, 0.55, hash(i + 0.9) * 0.55));
    }
    this.arcs = new THREE.Mesh(joinTubes(arcs), streak(0xffc23d));
    this.arcs.frustumCulled = this.trail.frustumCulled = this.home.frustumCulled = false;
    const lights = Array.from({ length: compact ? 1100 : 2200 }, (_, i) => { const a = hash(i) * Math.PI * 2, r = 150 + Math.sqrt(hash(i + 0.31)) * 390; return { p: V(Math.sin(a) * r, 3 + hash(i + 0.7) * 20, Math.cos(a) * r), size: 1.9 + hash(i + 0.5) * 1.4, far: true, tint: [0xffd9a0, 0xffffff, 0xffb45a][i % 3]!, dim: 0.34 }; });
    this.all.add(this.trail, this.home, this.arcs, points([...lights.filter((l) => !(Math.abs(l.p.x) < LANE && l.p.z > 0)), ...ends.map((p) => ({ p, size: 5, far: true, tint: 0xffe2a8, dim: 0.5 }))], this.sparks));
    this.buildPhone();
    ground.director = this;
  }

  private stand(s: Star, x: number, z: number, ry: number) { const g = new THREE.Group(); g.add(s.root); g.position.set(x, 0.1, z); g.rotation.y = ry; s.root.traverse((o) => { o.castShadow = o.receiveShadow = false; }); return g; }
  private rail(keys: Key[]) {
    const pos = new THREE.CatmullRomCurve3(keys.map((k) => V(...k[1])), false, 'centripetal'), look = new THREE.CatmullRomCurve3(keys.map((k) => V(...k[2])), false, 'centripetal');
    return (u: number) => {
      const i = Math.min(keys.length - 2, Math.max(0, keys.findIndex((k) => k[0] > u) < 0 ? keys.length - 2 : keys.findIndex((k) => k[0] > u) - 1)), a = keys[i]!, b = keys[i + 1]!, f = span(u, a[0], b[0]), t = (i + f) / (keys.length - 1);
      return { pos: pos.getPoint(t), look: look.getPoint(t), fov: lerp(a[3], b[3], f) };
    };
  }

  private buildLane(compact: boolean) {
    const b: Box[] = [], tanks: Box[] = [], bulbs: Parameters<typeof points>[0] = [], wires: number[] = [];
    b.push({ x: 0, y: -0.5, z: 218, w: 380, h: 0.5, d: 178, c: 0x4a4642, k: 1 }, { x: 0, y: 0, z: 215, w: LANE * 2, h: 0.06, d: 170, c: 0x8d8378, k: 1 });
    const house = (x: number, z: number, w: number, h: number, d: number, i: number) => {
      b.push({ x, y: 0, z, w, h, d, c: PAINT[Math.floor(hash(i * 3.1) * PAINT.length)]! });
      // A low wall round the roof, a water tank, and sometimes a room on top.
      b.push({ x, y: h, z: z + d / 2 - 0.25, w, h: 1.3, d: 0.5, c: 0xb9ab98, k: 3 }, { x: x - Math.sign(x) * (w / 2 - 0.25), y: h, z, w: 0.5, h: 1.3, d, c: 0xb9ab98, k: 3 });
      if (hash(i + 0.3) > 0.35) tanks.push({ x: x + (hash(i + 0.4) - 0.5) * w * 0.5, y: h, z: z + (hash(i + 0.5) - 0.5) * d * 0.5, w: 2.8, h: 3.2, d: 2.8, c: hash(i) > 0.4 ? 0x1c1c1e : 0x5c7f9c, k: 3 });
      if (hash(i + 0.6) > 0.62) b.push({ x: x + (hash(i + 0.7) - 0.5) * w * 0.4, y: h, z: z + (hash(i + 0.8) - 0.5) * d * 0.4, w: w * 0.4, h: 5, d: d * 0.4, c: PAINT[i % PAINT.length]! });
    };
    // The two rows that make the lane.
    let i = 1;
    for (const side of [-1, 1]) {
      for (let z = 288; z > 146; i++) {
        const d = 13 + hash(i) * 6, h = [14, 21, 14, 21, 28][Math.floor(hash(i + 0.15) * 5)]! + 0.6, w = 15, x = side * (LANE + w / 2 + hash(i + 0.25) * 1.2);
        // Low beside the batter, so the stadium shows at the end of the lane.
        house(x, z - d / 2, w, z < 236 && z > 180 ? Math.min(h, 14.6) : h, d - 0.4, i);
        const face = x - side * (w / 2);
        if (hash(i + 0.35) > 0.3) { b.push({ x: face - side * 1.1, y: 7.1, z: z - d / 2, w: 2.2, h: 0.35, d: d * 0.62, c: 0xa89a88, k: 3 }, { x: face - side * 2.1, y: 7.4, z: z - d / 2, w: 0.18, h: 1.7, d: d * 0.62, c: [0x2f6f6a, 0x8a3b32, 0xd6c9b0][i % 3]!, k: 3 }); }
        if (hash(i + 0.45) > 0.4) b.push({ x: face - side * 1.4, y: 5, z: z - d / 2, w: 3, h: 0.2, d: d * 0.5, c: CLOTH[i % CLOTH.length]!, k: 2, ry: 0 });
        b.push({ x: face - side * 0.12, y: 0, z: z - d * 0.3, w: 0.3, h: 4.7, d: 2.6, c: [0x6b3f2a, 0x2c5c63, 0x7a6a3a][i % 3]!, k: 3 }, { x: face - side * 0.7, y: 0, z: z - d * 0.3, w: 1.4, h: 0.4, d: 3.2, c: 0x9b8f80, k: 3 });
        z -= d;
      }
    }
    // The rest of the neighbourhood.
    const step = compact ? 23 : 19;
    for (let x = -170; x <= 170; x += step) for (let z = 282; z > 128; z -= step) {
      if (Math.abs(x) < LANE + 24 || Math.hypot(x, z) < 142) continue;
      house(x + (hash(i) - 0.5) * 5, z + (hash(i + 0.2) - 0.5) * 5, step * (0.6 + hash(i + 0.1) * 0.24), [7.6, 14.6, 14.6, 21.6][Math.floor(hash(i + 0.9) * 4)]!, step * (0.6 + hash(i + 0.4) * 0.24), i++);
    }
    // Washing lines and strings of bulbs from side to side.
    for (const [z, y, n] of [[238, 15.5, 0], [226, 13.6, 1], [213, 14.2, 0], [199, 13, 1], [184, 13.6, 0]] as const) {
      const sag = (x: number) => y - 2.2 * (1 - (x / LANE) ** 2);
      for (let k = -10; k < 10; k++) wires.push((k / 10) * LANE, sag((k / 10) * LANE), z, ((k + 1) / 10) * LANE, sag(((k + 1) / 10) * LANE), z);
      if (n) for (let k = 0; k < 6; k++) { const x = -8 + k * 3; b.push({ x, y: sag(x) - 2.6 - hash(k + z) * 0.6, z, w: 1.9 - hash(k + z + 0.3) * 0.7, h: 2.6 + hash(k + z) * 0.6, d: 0.08, c: CLOTH[(k + Math.round(z)) % CLOTH.length]!, k: 2 }); }
      else for (let k = -6; k <= 6; k++) bulbs.push({ p: V(k * 1.7, sag(k * 1.7) - 0.3, z), size: 7, tint: 0xffb648 });
    }
    // Street lamps, wickets made of crates with a brick on top, a bench and a cycle rickshaw's worth of boxes.
    for (const l of LAMPS) { const s = Math.sign(l.x); b.push({ x: l.x + s * 1.4, y: 0, z: l.z, w: 0.3, h: 12, d: 0.3, c: 0x55595f, k: 3 }, { x: l.x + s * 0.6, y: 11.6, z: l.z, w: 2, h: 0.22, d: 0.3, c: 0x55595f, k: 3 }); bulbs.push({ p: l.clone(), size: 26, tint: 0xffa63d }); }
    const crate = (x: number, y: number, z: number, c: number) => { b.push({ x, y, z, w: 2, h: 1.25, d: 1.3, c, k: 3 }); for (const q of [0.25, 0.62, 0.98]) b.push({ x, y: y + q, z: z + 0.02, w: 2.06, h: 0.1, d: 1.36, c: 0xf2dcae, k: 3 }); };
    crate(0, 0.06, KID_Z + 2.6, 0xc8402f); crate(0.1, 1.32, KID_Z + 2.6, 0xd9822b);
    crate(-9.4, 0.06, 240, 0x2f6fb0); crate(-9.3, 1.32, 240, 0xc8402f); crate(9.6, 0.06, 219, 0xd9822b);
    b.push({ x: 9.4, y: 1.5, z: 241, w: 1.6, h: 0.25, d: 6, c: 0x7a5a3a, k: 3 }, { x: 9.4, y: 0, z: 239, w: 1.3, h: 1.5, d: 0.3, c: 0x5a4028, k: 3 }, { x: 9.4, y: 0, z: 243, w: 1.3, h: 1.5, d: 0.3, c: 0x5a4028, k: 3 });
    const mat = walls();
    const wire = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)), new THREE.LineBasicMaterial({ color: 0x15130f }));
    const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glow(), color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }), 6), o = new THREE.Object3D();
    [[1.1, KID_Z, 5], [1.4, FRIEND_Z, 4.6], [0, KID_Z + 2.6, 4.6], [-6.2, 236, 4], [7.4, 226, 4], [-7.4, 214, 4]].forEach(([x, z, s], n) => { o.position.set(x!, 0.1, z!); o.scale.setScalar(s!); o.updateMatrix(); shade.setMatrixAt(n, o.matrix); });
    this.lane.add(build(new THREE.BoxGeometry(1, 1, 1), b, mat), build(new THREE.CylinderGeometry(0.5, 0.5, 1, 12), tanks, mat), wire, shade, points(bulbs, this.sparks));
  }

  private buildPhone() {
    const W = 2.5, H = 5, r = 0.36, s = new THREE.Shape();
    s.moveTo(-W / 2 + r, -H / 2); s.lineTo(W / 2 - r, -H / 2); s.quadraticCurveTo(W / 2, -H / 2, W / 2, -H / 2 + r); s.lineTo(W / 2, H / 2 - r); s.quadraticCurveTo(W / 2, H / 2, W / 2 - r, H / 2); s.lineTo(-W / 2 + r, H / 2); s.quadraticCurveTo(-W / 2, H / 2, -W / 2, H / 2 - r); s.lineTo(-W / 2, -H / 2 + r); s.quadraticCurveTo(-W / 2, -H / 2, -W / 2 + r, -H / 2);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 }), new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.35 }));
    Object.assign(this.face.canvas, { width: 512, height: 1076 });
    this.face.tex = new THREE.CanvasTexture(this.face.canvas);
    this.face.tex.colorSpace = THREE.SRGBColorSpace;
    this.face.tex.anisotropy = 4;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.12, H - 0.12), new THREE.MeshBasicMaterial({ map: this.face.tex, transparent: true, toneMapped: false }));
    glass.position.z = 0.2;
    this.phone.add(body, glass);
    this.phone.position.set(0, 3.15, KID_Z + 3.7);
    this.phone.rotation.x = -0.1;
    this.phone.visible = false;
    this.lane.add(this.phone);
  }

  /** What the match says right now, drawn on the children's phone. */
  setPhone(m: OnPhone) {
    const key = Object.values(m).join('|');
    if (key === this.face.now) return;
    this.face.now = key;
    const x = this.face.canvas.getContext('2d')!, W = 512, H = 1076, font = (n: number, w = 800) => `${w} ${n}px 'Anek Latin Variable', sans-serif`;
    x.clearRect(0, 0, W, H);
    x.beginPath(); x.roundRect(0, 0, W, H, 66); x.clip();
    x.fillStyle = '#0c0c0d'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    x.font = font(38, 700); x.fillText('Krikbuzz Live', 40, 100);
    x.fillStyle = '#e23b49'; x.beginPath(); x.arc(368, 88, 9, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = font(32, 600); x.fillText('Live', 388, 99);
    x.fillStyle = m.colour; x.beginPath(); x.roundRect(24, 140, W - 48, 330, 40); x.fill();
    x.fillStyle = '#fff'; x.font = font(40, 700); x.fillText(m.team, 56, 212, W - 112);
    x.font = font(150); x.fillText(m.score, 48, 362, W - 96);
    x.font = font(31, 600); x.fillText(m.line, 56, 430, W - 112);
    const [ink, back] = m.mark === '6' ? ['#2c0018', '#ff6db0'] : m.mark === '4' ? ['#2b1a00', '#ffc23d'] : m.mark === 'W' ? ['#fff', '#d92b3a'] : ['#fff', '#2c2c2f'];
    x.fillStyle = back!; x.beginPath(); x.arc(W / 2, 636, 116, 0, 7); x.fill();
    x.fillStyle = ink!; x.textAlign = 'center'; x.font = font(m.mark.length > 1 ? 96 : 150); x.fillText(m.mark, W / 2, 636 + (m.mark.length > 1 ? 34 : 52));
    x.fillStyle = '#b9b9bd'; x.font = font(32, 600); x.fillText('The last ball', W / 2, 808);
    x.fillStyle = '#ffc23d'; x.beginPath(); x.roundRect(W / 2 - 130, 900, 260, 92, 46); x.fill();
    x.fillStyle = '#2b1a00'; x.font = font(42, 740); x.fillText('Ask AI', W / 2, 960);
    this.face.tex.needsUpdate = true;
  }

  /** How far the page has been scrolled, 0 to 5. The story follows a little behind, which is what makes it smooth. */
  go(u: number, now = false) { this.goal = clamp(u, 0, 5); if (now) this.u = this.goal; }
  setNight(on: boolean) { this.ground.setLight(on ? 1 : 0.45); }

  shot(dt: number, time: number, tall: boolean) {
    const g = this.ground, still = g.still;
    const was = this.u;
    this.u = still ? Math.round(this.goal) : Math.abs(this.goal - this.u) < 0.0004 ? this.goal : lerp(this.u, this.goal, 1 - Math.exp(-dt * 5.5));
    this.moving = Math.abs(this.u - was) > 0.00005 ? 0 : this.moving + dt;
    const u = this.u, cam = this.rays[tall ? 'tall' : 'wide'](u);
    g.easy = this.moving > 0.8 && u < 4.9;
    // The words sit to one side, so the picture moves over to the other: right on a wide screen, up on a tall one.
    const card = smooth(span(u, 1.5, 2)), top = 1 - smooth(span(u, HIT, 0.7));
    if (tall) g.setShift(0, 0.3 * top + 0.2 * card); else g.setShift(-0.17 * top - 0.19 * card, 0.04 * top);
    const far = cam.pos.z > 125;
    if (far !== this.far) g.setFar(this.far = far);
    this.sync(u, time, dt);
    // Heads up: the eye stays with the ball while it is in the sky.
    cam.look.lerp(this.ball.position, 0.62 * smooth(span(u, 0.36, 0.55)) * (1 - smooth(span(u, 1.45, 1.9))));
    // A breath of movement while the page is still.
    const sway = still ? 0 : u < 0.2 || u > 4.8 ? 0.12 : 0.6;
    cam.pos.x += Math.sin(time * 0.35) * sway; cam.pos.y += Math.sin(time * 0.27 + 1) * sway * 0.5;
    if (Math.abs(this.turn) > 0.001 || this.turnGoal) { this.turn = lerp(this.turn, this.turnGoal * smooth(1 - Math.abs(u - 3) * 1.6), 1 - Math.exp(-dt * 6)); cam.pos.sub(cam.look).applyAxisAngle(V(0, 1, 0), this.turn).add(cam.look); }
    return { ...cam, follow: 0.42 * smooth(1 - Math.abs(u - 2.6) * 1.1) };
  }
  private turn = 0;
  /** The fan drags the ground round. */
  turnGoal = 0;

  private sync(u: number, time: number, dt: number) {
    const sky = this.ground.scene.fog as THREE.Fog, night = smooth((this.ground.lightNow - 0.5) / 0.4);
    light.uNight.value = night;
    light.uTime.value = time;
    light.uWake.value = smooth((u - 0.4) / 0.6);
    light.uHaze.value.copy(sky.color);
    this.ground.apron.color.set(0x8c7a66).lerp(ROAD, night);
    this.sparks.uniforms.uScale!.value = this.ground.renderer.domElement.height;
    this.lane.visible = u < 1.75 || u > 3.05;

    // The lane: his friend bowls, he hits, everyone looks up.
    if (this.lane.visible) {
      const end = u > 2.5, t = u < 0.08 ? 0 : u < HIT ? span(u, 0.08, HIT) * 0.62 : Math.min(1.15, 0.62 + (u - HIT) * 3.4);
      for (const [s, z, x] of [[this.kid, KID_Z, 1.1], [this.friend, FRIEND_Z, 1.4]] as const) {
        const box = s.root.parent!, bat = s === this.kid;
        if (end) { box.position.set(bat ? 4.1 : -4.1, 0.1, KID_Z + 3); box.rotation.y = bat ? -0.5 : 0.5; } else { box.position.set(x, 0.1, z); box.rotation.y = Math.PI / 2; }
        const idle = Math.sin(time * 2.4 + (bat ? 0 : 1.6)), joy = end ? (time * 0.5 + (bat ? 0 : 0.5)) % 1.9 : 0;
        const p = end ? poseAt(bat ? 'bat' : 'bowl', 'joy', joy < 1 ? 1.45 + joy * 0.6 : 2.05) : poseAt(bat ? 'bat' : 'bowl', 'play', t);
        s.pose(end ? { ...p, hop: this.ground.still ? 0 : Math.abs(Math.sin(time * 4.4 + (bat ? 0 : 1.2))) * 0.3 } : t === 0 && !this.ground.still ? { ...p, chest: [p.chest[0], p.chest[1] + idle * 0.02, p.chest[2]], bat: p.bat + (bat ? idle * 0.07 : 0) } : p, end || t > 0.24);
      }
      this.pals.forEach((f, n) => {
        const cheer = end || u > HIT + 0.04, k = still(this.ground) ? 0 : Math.abs(Math.sin(time * 4 + n * 1.3));
        if (end) { f.root.position.set([-7.4, 7.2, 1.9][n]!, 0.1, KID_Z + [0.4, -0.2, -1.4][n]!); f.root.rotation.y = [0.7, -0.7, 0][n]!; } else { f.root.position.copy(f.home); f.root.rotation.y = [0.9, -1.2, 0.5][n]!; }
        f.arms.forEach((a, q) => { a.rotation.x = cheer ? -2.7 : -0.25; a.rotation.z = (q ? 1 : -1) * (cheer ? 0.35 : 0.2); });
        if (cheer) f.root.position.y += k * 0.7;
      });
      this.phone.visible = u > 3.2;
    }

    // One ball, all the way.
    const s = u < HIT ? 0 : span(u, HIT, 2) ** 0.82, hand = this.ground.hand(), p = this.ball.position;
    const inHand = u >= 1.9 && u < 2.6 && !this.bowled, home = u > 4;
    if (u < HIT) { const k = span(u, 0.2, HIT); p.set(lerp(1.9, 0.7, k), k < 0.62 ? lerp(4, 0.4, (k / 0.62) ** 1.6) : 0.4 + Math.sin(((k - 0.62) / 0.38) * 1.5) * 1.3, lerp(FRIEND_Z + 1, KID_Z - 0.9, k)); this.ball.visible = k > 0; } else if (home) { p.copy(this.back.getPointAt(smooth(span(u, 4.02, 4.92)))); this.ball.visible = u < 4.95; } else {
      p.copy(this.out.getPointAt(s));
      if (u > 1.7) p.lerp(hand, smooth(span(u, 1.7, 1.98)));
      this.ball.visible = u < 1.98 || inHand;
    }
    // From a tennis ball in the lane to a white one under the lights. Drawn larger the further away it is, so the eye never loses it.
    const away = p.distanceTo(this.ground.eye), size = clamp(away / 34, 1, 5.5);
    this.ball.material.color.set(0xd9f25c).lerp(WHITE, home ? 1 : span(u, 0.7, 1.5));
    this.ball.scale.setScalar(inHand ? 1.15 : size);
    this.halo.visible = this.ball.visible && u > HIT;
    this.halo.position.copy(p);
    this.halo.scale.setScalar((inHand ? 2.2 : size * 2.6) * (1 + Math.sin(time * 5) * 0.06));
    this.halo.material.color.set(home ? 0xff8fc0 : 0xffe08a);
    this.trail.material.uniforms.head!.value = s;
    this.trail.material.uniforms.alpha!.value = (1 - smooth(span(u, 1.75, 2.05))) * (u > HIT ? 1 : 0);
    this.trail.visible = u > HIT && u < 2.05;
    this.home.visible = u > 4.02;
    this.home.material.uniforms.head!.value = smooth(span(u, 4.02, 4.92));
    this.home.material.uniforms.alpha!.value = 1 - smooth(span(u, 4.9, 5));

    // Every hit goes out to the whole city, over and over, unless the network is cut.
    this.cut = lerp(this.cut, this.offline ? 1 : 0, 1 - Math.exp(-dt * 5));
    const show = smooth(span(u, 3.3, 3.8)) * (1 - smooth(span(u, 4.3, 4.8)));
    this.wave = this.ground.still ? 0.75 : (this.wave + dt * 0.42) % 1.75;
    this.arcs.visible = show * (1 - this.cut) > 0.01;
    this.arcs.material.uniforms.head!.value = this.wave;
    this.arcs.material.uniforms.alpha!.value = show * (1 - this.cut);
    this.sparks.uniforms.uWave!.value = (u < 3 ? 0 : smooth(span(u, 3.3, 4)) * 640) * (1 - this.cut);
  }
  /** The bowler has let go of it: from here the ground plays the ball itself. */
  bowled = false;

  dispose() { this.kid.dispose(); this.friend.dispose(); this.ground.director = null; }
}
const still = (g: Ground) => g.still;
const WHITE = new THREE.Color(0xffffff), ROAD = new THREE.Color(0x1d1b19);
let soft: THREE.CanvasTexture | null = null;
/** A soft round light, drawn once. */
function glow() {
  if (soft) return soft;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return (soft = new THREE.CanvasTexture(c));
}
