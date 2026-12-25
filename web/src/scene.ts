/**
 * The ground. A small toy stadium that acts out every ball from its data: the bowler, the
 * shot's real angle and distance, the fielder who gathers it, and a crowd that reacts.
 * No video and no assets, just geometry drawn in code.
 */
import * as THREE from 'three';
import type { Ball } from '@shared/types';

export interface GroundTeams { batting: string; bowling: string; home: string; away: string }
export type View = 'live' | 'shots';
export type Cam = 'tv' | 'stumps' | 'batter' | 'above';
/** A camera position chosen by the page. `follow` is how far the camera turns with the ball. */
export interface Pose { pos: [number, number, number]; look: [number, number, number]; fov: number; follow: number }

const BAT_Z = -9.4, BOWL_Z = 9.4;
const ROPE = 67;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const ease = (t: number) => 1 - (1 - t) ** 3;
const smooth = (t: number) => t * t * (3 - 2 * t);
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** Ball data uses degrees around the batter, 0 straight back past the bowler, positive to camera left. */
export function landing(angle: number, distance: number) {
  const a = (angle * Math.PI) / 180;
  return V(-Math.sin(a) * distance, 0, BAT_Z + Math.cos(a) * distance);
}
/** How far along a direction the rope is, because the batter does not stand in the middle. */
function ropeDistance(angle: number) {
  const a = (angle * Math.PI) / 180, dx = -Math.sin(a), dz = Math.cos(a);
  const b = BAT_Z * dz, c = BAT_Z * BAT_Z - ROPE * ROPE;
  void dx;
  return -b + Math.sqrt(b * b - c);
}

const FIELD: [number, number][] = [[142, 56], [96, 30], [58, 31], [20, 34], [-22, 60], [-60, 33], [-92, 58], [-142, 50], [24, 62]];

/** Colours of the light, from a bright afternoon to a floodlit night. */
const LIGHT = [
  { t: 0, top: 0x4fb2e8, low: 0xd6f0fb, sun: 0xfff3d6, sunI: 2.9, amb: 0xcfe8ff, ambI: 1.65, haze: 0xcfeaf6, y: 70, lamp: 0 },
  { t: 0.45, top: 0x5f9fdc, low: 0xffdca8, sun: 0xffc27a, sunI: 2.7, amb: 0xf6dcc8, ambI: 1.45, haze: 0xf6dcb8, y: 34, lamp: 0.25 },
  { t: 0.62, top: 0x2b3f8f, low: 0xf08a5b, sun: 0xffb58a, sunI: 1.7, amb: 0xb9b4e6, ambI: 1.3, haze: 0xb98ba0, y: 26, lamp: 0.8 },
  { t: 0.8, top: 0x0c1744, low: 0x2f3f8a, sun: 0xeaf2ff, sunI: 2.7, amb: 0xa9baf0, ambI: 1.4, haze: 0x26356f, y: 75, lamp: 1 },
  { t: 1, top: 0x070f30, low: 0x1c2d6b, sun: 0xeef4ff, sunI: 2.9, amb: 0xa2b5ee, ambI: 1.4, haze: 0x1a2960, y: 75, lamp: 1 },
];

/** The night colours live in styles.css with the rest of the dark theme. */
function nightColours() {
  const css = getComputedStyle(document.documentElement), of = (k: string, or: number) => new THREE.Color(css.getPropertyValue(`--night-${k}`).trim() || or).getHex();
  const top = of('top', 0x050505), low = of('low', 0x2b2b2b), haze = of('haze', 0x1f1f1f), glow = of('glow', 0xc9c9c9);
  for (const l of LIGHT.slice(3)) Object.assign(l, { top, low, haze, amb: glow, sun: 0xffffff });
  return { trim: of('trim', 0x262626) };
}

interface Figure { root: THREE.Group; legs: THREE.Mesh[]; arms: THREE.Group[]; body: THREE.Mesh; home: THREE.Vector3; at: THREE.Vector3; goal: THREE.Vector3 | null; speed: number; run: number; cheer: number; bat?: THREE.Group }

export class Ground {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(40, 1, 1, 900);
  private last = 0;
  private raf = 0;
  private visible = true;
  private light = 0;
  private lightGoal = 0;
  private sun = new THREE.DirectionalLight(0xffffff, 2);
  private amb = new THREE.HemisphereLight(0xffffff, 0xa9a48f, 1);
  private sky: THREE.ShaderMaterial;
  private crowdU = { uTime: { value: 0 }, uHype: { value: 0 }, uDim: { value: 0 } };
  private crowd!: THREE.InstancedMesh;
  private lamps: THREE.Object3D[] = [];
  private night = nightColours();
  private trim = new THREE.MeshBasicMaterial({ color: 0x23406f, side: THREE.BackSide });
  private windows!: THREE.PointsMaterial;
  private board!: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; text: string; colour: string; until: number; base: string; baseColour: string };
  private fielders: Figure[] = [];
  private bowler!: Figure;
  private keeper!: Figure;
  private batters: Figure[] = [];
  private umpire!: Figure;
  private kits = { bat: new THREE.MeshLambertMaterial({ color: 0x00917f }), bowl: new THREE.MeshLambertMaterial({ color: 0xe06400 }), bowlLegs: new THREE.MeshLambertMaterial({ color: 0x8a3d00 }) };
  private ball: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private stumps: { mesh: THREE.Mesh; home: THREE.Vector3; v: THREE.Vector3; spin: number }[] = [];
  private trail: THREE.Mesh | null = null;
  private shotGroup = new THREE.Group();
  private roof = new THREE.Group();
  private play: { ball: Ball; t: number; speed: number; path: THREE.CatmullRomCurve3 | null; flight: number; stop: THREE.Vector3; chaser: Figure | null; done: boolean; runs: number; flags: Set<string> } | null = null;
  private queue: Ball[] = [];
  private replaying = false;
  private sinceBall = 9;
  private leftHanded = false;
  private view: View = 'live';
  private angle: Cam = 'tv';
  private orbit = { a: 0, goal: 0 };
  private pose: Pose | null = null;
  private shift = { x: 0, y: 0, gx: 0, gy: 0 };
  private look = V(0, 0, -8);
  private pos = V(0, 40, 100);
  private shake = 0;
  private hype = 0;
  private aspect = 1;
  private size = '';
  private confetti!: THREE.InstancedMesh;
  private bits: { p: THREE.Vector3; v: THREE.Vector3; r: number; life: number }[] = [];
  private frames = 0;
  private since = 0;
  private quality = 2;
  still = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.scene.fog = new THREE.Fog(0xffffff, 190, 520);

    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, night: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 top, low; uniform float night;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        void main(){
          vec3 n = normalize(d);
          float k = pow(clamp(n.y * 1.9 + .02, 0., 1.), .62);
          vec3 c = mix(low, top, k);
          vec2 g = vec2(atan(n.x, n.z) * 60., n.y * 90.);
          vec2 id = floor(g); vec2 f = fract(g) - .5;
          float s = step(.965, h(id)) * smoothstep(.16, .0, length(f)) * (0.4 + .6 * h(id + 3.));
          c += s * night * smoothstep(.08, .4, n.y);
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 20), this.sky);
    this.scene.add(dome, this.amb, this.sun, this.sun.target, this.shotGroup);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, near: 10, far: 260 });
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.4;

    this.buildTurf();
    this.buildStands();
    this.buildCity();
    this.buildLamps();
    this.buildStumps();
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.5 }));
    this.ball.castShadow = true;
    this.ball.visible = false;
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.8, 16), new THREE.MeshBasicMaterial({ color: 0x06210f, transparent: true, opacity: 0.35, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.ball, this.ballShadow);
    this.buildPeople();
    this.buildConfetti();
    this.applyLight();
    this.frame = this.frame.bind(this);
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------- the place ----------
  private buildTurf() {
    const S = 2048, c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d')!, m = S / 160, mid = S / 2;
    x.fillStyle = '#3f9a45';
    x.fillRect(0, 0, S, S);
    // Mown in rings from the middle, the way groundsmen do for a big night.
    for (let r = 78, i = 0; r > 0; r -= 6.5, i++) {
      x.fillStyle = i % 2 ? '#4aa84d' : '#3c9443';
      x.beginPath();
      x.arc(mid, mid, r * m, 0, 7);
      x.fill();
    }
    x.globalAlpha = 0.09;
    for (let i = -12; i < 12; i++) {
      x.fillStyle = i % 2 ? '#ffffff' : '#003311';
      x.fillRect(mid + i * 6.6 * m, 0, 6.6 * m, S);
    }
    x.globalAlpha = 0.05;
    for (let i = 0; i < 9000; i++) {
      x.fillStyle = hash(i) > 0.5 ? '#fff' : '#002200';
      x.fillRect(hash(i + 0.3) * S, hash(i + 0.7) * S, 3, 7);
    }
    x.globalAlpha = 1;
    x.strokeStyle = 'rgba(255,255,255,.72)';
    x.lineWidth = 0.42 * m;
    x.setLineDash([2.2 * m, 2.2 * m]);
    x.beginPath();
    x.ellipse(mid, mid, 28 * m, 34 * m, 0, 0, 7);
    x.stroke();
    x.setLineDash([]);
    // The square, then today's pitch.
    x.fillStyle = 'rgba(196,186,120,.35)';
    x.fillRect(mid - 12 * m, mid - 12.5 * m, 24 * m, 25 * m);
    x.fillStyle = '#dcc48f';
    x.fillRect(mid - 2.1 * m, mid - 12.2 * m, 4.2 * m, 24.4 * m);
    x.fillStyle = 'rgba(150,115,60,.22)';
    x.fillRect(mid - 1 * m, mid - 8 * m, 2 * m, 16 * m);
    x.fillStyle = '#fff';
    for (const z of [BAT_Z, BOWL_Z]) {
      const s = z < 0 ? 1 : -1;
      x.fillRect(mid - 3.4 * m, mid + (z + s * 1.7) * m - 0.14 * m, 6.8 * m, 0.28 * m);
      x.fillRect(mid - 2.4 * m, mid + z * m - 0.12 * m, 4.8 * m, 0.24 * m);
      for (const q of [-2.4, 2.4]) x.fillRect(mid + q * m - 0.12 * m, mid + (s > 0 ? z - 1.4 : z - 1.7) * m, 0.24 * m, 3.1 * m);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const turf = new THREE.Mesh(new THREE.CircleGeometry(80, 96), new THREE.MeshLambertMaterial({ map: tex }));
    turf.rotation.x = -Math.PI / 2;
    turf.receiveShadow = true;
    const outside = new THREE.Mesh(new THREE.CircleGeometry(620, 48), new THREE.MeshLambertMaterial({ color: 0x7d9a76 }));
    outside.rotation.x = -Math.PI / 2;
    outside.position.y = -0.6;
    const rope = new THREE.Mesh(new THREE.TorusGeometry(ROPE, 0.42, 8, 140), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    rope.rotation.x = Math.PI / 2;
    rope.position.y = 0.35;
    this.scene.add(turf, outside, rope);

    const bc = document.createElement('canvas');
    bc.width = 2048;
    bc.height = 64;
    const bt = new THREE.CanvasTexture(bc);
    bt.colorSpace = THREE.SRGBColorSpace;
    bt.wrapS = THREE.RepeatWrapping;
    bt.repeat.set(4, 1);
    this.board = { canvas: bc, tex: bt, text: '', colour: '', until: 0, base: 'KRIKBUZZ LIVE', baseColour: '#0f2440' };
    const led = new THREE.Mesh(new THREE.CylinderGeometry(72.5, 72.5, 3, 128, 1, true, Math.PI * 0.18, Math.PI * 1.64), new THREE.MeshBasicMaterial({ map: bt, side: THREE.BackSide, toneMapped: false }));
    led.position.y = 1.6;
    this.scene.add(led);
    this.drawBoard(this.board.base, this.board.baseColour);
  }

  private drawBoard(text: string, colour: string) {
    const b = this.board;
    if (b.text === text && b.colour === colour) return;
    b.text = text;
    b.colour = colour;
    const x = b.canvas.getContext('2d')!;
    x.fillStyle = colour;
    x.fillRect(0, 0, 2048, 64);
    x.fillStyle = '#fff';
    x.font = "800 46px 'Anek Latin Variable', sans-serif";
    x.textBaseline = 'middle';
    // Inside of a cylinder shows its texture mirrored, so draw it mirrored to read right.
    x.save();
    x.translate(2048, 0);
    x.scale(-1, 1);
    const n = text.length > 6 ? 4 : 8;
    for (let i = 0; i < n; i++) x.fillText(text, (i * 2048) / n + 40, 35);
    x.restore();
    b.tex.needsUpdate = true;
  }

  private buildStands() {
    // Open towards the camera, closed everywhere else. Angles are measured from +z.
    const gap = 0.62, from = gap, len = Math.PI * 2 - gap * 2;
    const pts: THREE.Vector2[] = [new THREE.Vector2(75, 0)];
    const rows: { r: number; y: number }[] = [];
    let r = 76, y = 2.4;
    for (let k = 0; k < 17; k++) {
      if (k === 8) { pts.push(new THREE.Vector2(r, y), new THREE.Vector2(r, y + 5.4)); y += 5.4; }
      pts.push(new THREE.Vector2(r, y), new THREE.Vector2(r + 2.2, y));
      rows.push({ r: r + 1.1, y });
      r += 2.2;
      y += k < 8 ? 1.15 : 1.6;
    }
    pts.push(new THREE.Vector2(r, y), new THREE.Vector2(r, 0));
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(pts, 96, from, len), new THREE.MeshLambertMaterial({ color: 0x8fa3bd, side: THREE.DoubleSide }));
    this.scene.add(bowl);
    // A band of glass boxes between the two tiers.
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(76 + 8 * 2.2 - 0.15, 76 + 8 * 2.2 - 0.15, 3.2, 96, 1, true, from, len), this.trim);
    glass.position.y = 2.4 + 8 * 1.15 + 2.7;
    this.scene.add(glass);
    // Roof: a white sail ring held by masts.
    const roof = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(92, 43.5), new THREE.Vector2(103, 46.5), new THREE.Vector2(120, 42)], 40, from, len), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, flatShading: true, emissive: 0x334466, emissiveIntensity: 0.25 }));
    this.roof.add(roof);
    this.scene.add(this.roof);
    const mast = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.4, 0.4, 44, 6), new THREE.MeshLambertMaterial({ color: 0xf4f7fa }), 20);
    const o = new THREE.Object3D();
    for (let i = 0; i < 20; i++) {
      const a = from + (len * (i + 0.5)) / 20;
      o.position.set(Math.sin(a) * 114.5, 22, Math.cos(a) * 114.5);
      o.updateMatrix();
      mast.setMatrixAt(i, o.matrix);
    }
    this.roof.add(mast);

    const seats: [number, number, number, number][] = [];
    for (const row of rows) {
      const step = 1.42 / row.r;
      for (let a = from + 0.012; a < from + len - 0.012; a += step) {
        // Aisles, and a few empty seats.
        if (Math.floor((a / (Math.PI * 2)) * 180) % 12 === 0 || hash(a * 91 + row.r) > 0.96) continue;
        seats.push([Math.sin(a) * row.r, row.y + 0.75, Math.cos(a) * row.r, a]);
      }
    }
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.crowdU);
      s.vertexShader = 'uniform float uTime, uHype;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        float wave = max(0., sin(atan(instanceMatrix[3].x, instanceMatrix[3].z) * 3. - uTime * 3.2));
        transformed.y += abs(sin(uTime * (5. + ph * 5.) + ph * 6.28)) * uHype * (.5 + ph) * 1.5 + wave * uHype * .5 + sin(uTime * 1.3 + ph * 40.) * .05;`);
      s.fragmentShader = 'uniform float uDim;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= (1. - uDim * .35);\n#include <opaque_fragment>');
    };
    this.crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(1.08, 1.6, 0.85), mat, seats.length);
    seats.forEach(([sx, sy, sz, a], i) => {
      o.position.set(sx, sy, sz);
      o.rotation.set(0, a, 0);
      o.scale.setScalar(0.85 + hash(i) * 0.3);
      o.updateMatrix();
      this.crowd.setMatrixAt(i, o.matrix);
    });
    this.crowd.frustumCulled = false;
    this.scene.add(this.crowd);
    this.paintCrowd('#00917f', '#e06400');
  }

  private paintCrowd(home: string, away: string) {
    const c = new THREE.Color(), h = new THREE.Color(home), w = new THREE.Color(away), other = [0xffffff, 0xf3d9a6, 0x24344f, 0xe9eef4, 0xf2b632, 0xb54a3c].map((v) => new THREE.Color(v));
    const m = new THREE.Matrix4(), p = V(0, 0, 0);
    for (let i = 0; i < this.crowd.count; i++) {
      this.crowd.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      const r = hash(i * 3.7), away_end = p.x > 0 && p.z < 20;
      if (r < 0.62) c.copy(away_end ? w : h);
      else if (r < 0.7) c.copy(away_end ? h : w);
      else c.copy(other[Math.floor(hash(i * 9.1) * other.length)]!);
      c.multiplyScalar(0.8 + hash(i * 5.3) * 0.35);
      this.crowd.setColorAt(i, c);
    }
    if (this.crowd.instanceColor) this.crowd.instanceColor.needsUpdate = true;
  }

  private buildCity() {
    const n = 90, mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), n);
    const o = new THREE.Object3D(), c = new THREE.Color(), lit: number[] = [];
    const tones = [0xe8d9c5, 0xd5dfe8, 0xf0c9a4, 0xc9d8cf, 0xe5c2b8];
    for (let i = 0; i < n; i++) {
      const a = 0.9 + hash(i) * (Math.PI * 2 - 1.8), r = 165 + hash(i + 0.4) * 150, h = 26 + hash(i + 0.8) ** 2 * 52, w = 12 + hash(i + 0.2) * 16;
      o.position.set(Math.sin(a) * r, h / 2, Math.cos(a) * r);
      o.rotation.y = a;
      o.scale.set(w, h, w);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.set(tones[i % tones.length]!));
      for (let k = 0; k < 16; k++) {
        const v = V((hash(i * 17 + k) - 0.5) * 0.85, hash(i * 5 + k * 3) * 0.9 - 0.45, -0.52).applyMatrix4(o.matrix);
        lit.push(v.x, v.y, v.z);
      }
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lit, 3));
    this.windows = new THREE.PointsMaterial({ color: 0xffd58a, size: 1.7, transparent: true, opacity: 0, fog: false });
    this.scene.add(mesh, new THREE.Points(g, this.windows));
  }

  private buildLamps() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(225,236,255,.55)');
    g.addColorStop(1, 'rgba(180,205,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    const glow = new THREE.CanvasTexture(c);
    for (const a of [2.35, -2.35, 1.12, -1.12]) {
      const tower = new THREE.Group(), steel = new THREE.MeshLambertMaterial({ color: 0xeef2f6 });
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.6, 74, 6), steel);
      leg.position.y = 37;
      const head = new THREE.Mesh(new THREE.BoxGeometry(17, 11, 1.4), steel);
      head.position.y = 78;
      const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.95, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 24), o = new THREE.Object3D();
      for (let i = 0; i < 24; i++) {
        o.position.set(((i % 6) - 2.5) * 2.7, 78 + (Math.floor(i / 6) - 1.5) * 2.5, 1);
        o.updateMatrix();
        bulbs.setMatrixAt(i, o.matrix);
      }
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      halo.position.set(0, 78, 3);
      halo.scale.setScalar(62);
      tower.add(leg, head, bulbs, halo);
      tower.position.set(Math.sin(a) * 128, 0, Math.cos(a) * 128);
      tower.lookAt(0, 0, 0);
      this.scene.add(tower);
      this.lamps.push(halo, bulbs);
    }
  }

  private buildStumps() {
    const wood = new THREE.MeshLambertMaterial({ color: 0xffe2a0, emissive: 0xffb000, emissiveIntensity: 0.25 });
    for (const z of [BAT_Z, BOWL_Z]) for (const q of [-0.42, 0, 0.42]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.1, 8), wood);
      m.position.set(q, 1.05, z - Math.sign(z) * -0.2);
      m.castShadow = true;
      this.scene.add(m);
      this.stumps.push({ mesh: m, home: m.position.clone(), v: V(0, 0, 0), spin: 0 });
    }
  }

  private figure(kit: THREE.Material, helmet = false): Figure {
    const root = new THREE.Group(), skin = new THREE.MeshLambertMaterial({ color: [0x8d5a3b, 0xa86f4a, 0x70452c, 0xc08a5f][Math.floor(Math.random() * 4)]! });
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, y: number, x = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, 0); o.castShadow = true; return o; };
    const body = mk(new THREE.CapsuleGeometry(0.62, 0.85, 4, 12), kit, 2.2);
    const head = mk(new THREE.SphereGeometry(0.5, 16, 12), helmet ? kit : skin, 3.55);
    const cap = mk(new THREE.SphereGeometry(0.53, 16, 8, 0, 7, 0, 1.45), kit, 3.6);
    const peak = mk(new THREE.BoxGeometry(0.62, 0.1, 0.5), kit, 3.66);
    peak.position.z = 0.55;
    const legGeo = new THREE.CapsuleGeometry(0.25, 0.9, 3, 8);
    legGeo.translate(0, -0.6, 0);
    const legs = [-0.3, 0.3].map((x) => mk(legGeo, helmet ? new THREE.MeshLambertMaterial({ color: 0xffffff }) : kit === this.kits.bowl ? this.kits.bowlLegs : kit, 1.45, x));
    const armGeo = new THREE.CapsuleGeometry(0.19, 0.85, 3, 8);
    armGeo.translate(0, -0.55, 0);
    const arms = [-0.72, 0.72].map((x) => { const g = new THREE.Group(); g.position.set(x, 2.85, 0); g.add(mk(armGeo, skin, 0)); g.rotation.z = Math.sign(x) * 0.25; return g; });
    root.add(body, head, cap, peak, ...legs, ...arms);
    this.scene.add(root);
    return { root, legs, arms, body, home: V(0, 0, 0), at: V(0, 0, 0), goal: null, speed: 8, run: 0, cheer: 0 };
  }

  private buildPeople() {
    const white = new THREE.MeshLambertMaterial({ color: 0x1b2433 });
    this.bowler = this.figure(this.kits.bowl);
    this.keeper = this.figure(this.kits.bowl);
    for (let i = 0; i < 9; i++) this.fielders.push(this.figure(this.kits.bowl));
    for (let i = 0; i < 2; i++) {
      const b = this.figure(this.kits.bat, true);
      const bat = new THREE.Group(), blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.9, 0.18), new THREE.MeshLambertMaterial({ color: 0xf0d6a0 }));
      blade.position.y = -1.2;
      blade.castShadow = true;
      bat.add(blade);
      bat.position.set(0.5, 1.9, 0.5);
      b.root.add(bat);
      b.bat = bat;
      this.batters.push(b);
    }
    this.umpire = this.figure(white);
    this.place(this.umpire, V(0.2, 0, BOWL_Z + 5.5));
    this.setField(false);
    this.resetBatters();
  }
  private place(f: Figure, p: THREE.Vector3) { f.home.copy(p); f.at.copy(p); f.goal = null; }
  private resetBatters() {
    this.place(this.batters[0]!, V(this.leftHanded ? 1.15 : -1.15, 0, BAT_Z + 1.3));
    this.place(this.batters[1]!, V(-2.6, 0, BOWL_Z - 0.4));
  }
  private setField(left: boolean) {
    const s = left ? -1 : 1;
    FIELD.forEach(([a, d], i) => {
      const f = this.fielders[i]!, p = landing(a * s, d);
      f.home.copy(p);
      if (!f.at.lengthSq()) f.at.copy(p);
      else if (!f.goal) f.goal = p.clone();
      f.speed = 9;
    });
    this.keeper.home.set(0.3, 0, BAT_Z - 8);
    this.keeper.at.copy(this.keeper.home);
    this.bowler.home.set(1.6, 0, BOWL_Z + 22);
    this.leftHanded = left;
  }

  private buildConfetti() {
    this.confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 0.55), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), 260);
    this.confetti.frustumCulled = false;
    this.confetti.visible = false;
    const c = new THREE.Color();
    for (let i = 0; i < 260; i++) this.confetti.setColorAt(i, c.set([0xffb000, 0xffffff, 0xe0325a, 0x2fc1ff][i % 4]!));
    this.scene.add(this.confetti);
  }
  private burst(at: THREE.Vector3, n = 260) {
    this.bits = Array.from({ length: n }, () => ({ p: at.clone(), v: V((Math.random() - 0.5) * 34, 14 + Math.random() * 26, (Math.random() - 0.5) * 34), r: Math.random() * 6, life: 1.6 + Math.random() }));
    this.confetti.visible = true;
  }

  // ---------- what the app tells the ground ----------
  setTeams(t: GroundTeams) {
    this.kits.bat.color.set(t.batting);
    this.kits.bowl.color.set(t.bowling);
    this.kits.bowlLegs.color.set(t.bowling).multiplyScalar(0.45);
    this.paintCrowd(t.home, t.away);
  }
  /** 0 is a bright afternoon, 1 is deep night. */
  setLight(t: number, now = false) {
    this.lightGoal = clamp(t, 0, 1);
    if (now) { this.light = this.lightGoal; this.applyLight(); }
  }
  setView(v: View, cam: Cam = 'tv') { this.view = v; this.angle = cam; this.shotGroup.visible = v === 'shots'; this.roof.visible = v === 'live' && cam !== 'above'; }
  /** Puts the camera somewhere particular, or hands it back to the broadcast view with null. */
  setPose(p: Pose | null) { this.pose = p; }
  /** Slides the picture so its middle sits beside a panel, not behind it. Fractions of the canvas. */
  setShift(x: number, y: number) { this.shift.gx = x; this.shift.gy = y; }
  setOrbit(a: number) { this.orbit.goal = clamp(a, -1.1, 1.1); }
  get orbitAngle() { return this.orbit.goal; }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    if (v) { this.last = this.since = this.frames = 0; this.raf = requestAnimationFrame(this.frame); } else cancelAnimationFrame(this.raf);
  }

  /** Draws a set of shots as arcs over the ground. */
  setShots(balls: Ball[]) {
    this.shotGroup.children.forEach((c) => ((c as THREE.Mesh).geometry.dispose(), ((c as THREE.Mesh).material as THREE.Material).dispose()));
    this.shotGroup.clear();
    for (const b of balls) {
      if (!b.shot || (!b.runsBat && !b.wicket)) continue;
      const p = this.pathOf(b), big = b.boundary && b.runsBat >= 4;
      const colour = b.wicket ? 0xff3b4e : b.runsBat === 6 ? 0xff5fa8 : b.runsBat === 4 ? 0xffbf1f : 0xffffff;
      this.shotGroup.add(new THREE.Mesh(new THREE.TubeGeometry(p, 26, big ? 0.42 : 0.24, 5), new THREE.MeshBasicMaterial({ color: colour, toneMapped: false, transparent: true, opacity: big || b.wicket ? 0.95 : 0.6 })));
    }
  }

  playBall(b: Ball, left: boolean, speed = 1) {
    // A replay in progress is not interrupted. The next live ball after it is shown.
    if (this.still || !this.visible || this.queue.length || (this.replaying && !this.play?.done)) return;
    this.replaying = false;
    if (left !== this.leftHanded) { this.setField(left); this.resetBatters(); }
    this.begin(b, speed);
  }
  playMany(balls: Ball[], leftOf: (b: Ball) => boolean, speed = 1.5) {
    if (this.still) return;
    this.replaying = true;
    this.queue = [...balls];
    const first = this.queue.shift();
    if (first) { this.setField(leftOf(first)); this.begin(first, speed); }
  }

  // ---------- acting out a ball ----------
  private pathOf(b: Ball): THREE.CatmullRomCurve3 {
    const s = b.shot!, start = V(this.leftHanded ? 0.5 : -0.3, 1.3, BAT_Z + 1.2);
    const rope = ropeDistance(s.angle);
    let d = Math.min(s.distance, rope - 3);
    if (b.runsBat === 6) d = Math.max(rope + 14, Math.min(s.distance, 104));
    else if (b.boundary === 4) d = rope + 1.5;
    const end = landing(s.angle, d);
    const pts = [start];
    const n = 14, top = b.runsBat === 6 ? 27 : b.wicket?.kind === 'caught' ? Math.min(20, 5 + d * 0.3) : s.aerial ? 9 : 0;
    for (let i = 1; i <= n; i++) {
      const t = i / n, p = start.clone().lerp(end, t);
      const endY = b.runsBat === 6 ? 12 : b.wicket?.kind === 'caught' ? 2.6 : 0.5;
      p.y = top ? lerp(start.y, endY, t) + Math.sin(Math.PI * t) * top : Math.max(0.5, 0.5 + Math.abs(Math.sin(t * Math.PI * 3.2)) * 2.1 * (1 - t) ** 1.5);
      pts.push(p);
    }
    return new THREE.CatmullRomCurve3(pts);
  }

  private begin(b: Ball, speed: number) {
    this.finish();
    const path = b.shot && (b.runsBat > 0 || b.wicket || b.shot.distance > 3) && b.wicket?.kind !== 'bowled' && b.wicket?.kind !== 'lbw' && b.wicket?.kind !== 'stumped' ? this.pathOf(b) : null;
    const stop = path ? path.getPoint(1).clone() : V(0, 0.5, BAT_Z - 7.5);
    let chaser: Figure | null = null;
    if (path && b.runsBat < 6) {
      const flat = stop.clone().setY(0);
      chaser = [...this.fielders, this.keeper].sort((x, y) => x.at.distanceTo(flat) - y.at.distanceTo(flat))[0]!;
      if (b.wicket?.kind === 'caught' && stop.length() < 70) chaser.speed = Math.max(9, chaser.at.distanceTo(flat) / 0.95);
      else chaser.speed = clamp(chaser.at.distanceTo(flat) / 1.1, 7, 17);
    }
    const len = path?.getLength() ?? 0;
    this.play = { ball: b, t: 0, speed, path, flight: b.runsBat === 6 ? 1.7 : clamp(len / 58, 0.45, 1.25), stop, chaser, done: false, runs: b.boundary ? 0 : b.runsBat + (b.extraType === 'bye' || b.extraType === 'legbye' ? b.extras : 0), flags: new Set() };
    this.ball.visible = this.ballShadow.visible = true;
    this.bowler.at.set(1.4, 0, BOWL_Z + 0.8);
    this.bowler.goal = null;
    if (path) {
      const colour = b.wicket ? 0xff3b4e : b.runsBat === 6 ? 0xff5fa8 : b.runsBat === 4 ? 0xffbf1f : 0xffffff;
      this.trail = new THREE.Mesh(new THREE.TubeGeometry(path, 60, b.boundary ? 0.34 : 0.2, 6), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.9, toneMapped: false }));
      this.trail.geometry.setDrawRange(0, 0);
      this.scene.add(this.trail);
    }
    this.sinceBall = 0;
  }

  private finish() {
    if (this.trail) { this.scene.remove(this.trail); this.trail.geometry.dispose(); (this.trail.material as THREE.Material).dispose(); this.trail = null; }
    this.play = null;
    this.stumps.forEach((s) => { s.mesh.position.copy(s.home); s.mesh.rotation.set(0, 0, 0); s.v.set(0, 0, 0); s.spin = 0; });
    this.resetBatters();
  }

  private once(k: string, fn: () => void) { if (this.play && !this.play.flags.has(k)) { this.play.flags.add(k); fn(); } }

  private act(dt: number) {
    const p = this.play;
    if (!p) return;
    p.t += dt * p.speed;
    const HIT = 0.4, b = p.ball, t = p.t;
    const striker = this.batters[0]!;
    // Delivery: out of the hand, bounce, on to the bat.
    if (t < HIT) {
      const k = t / HIT, wide = b.extraType === 'wide' ? 2.6 : 0;
      this.ball.position.set(lerp(1.1, wide, k), k < 0.68 ? lerp(4.6, 0.6, (k / 0.68) ** 1.5) : 0.6 + Math.sin(((k - 0.68) / 0.32) * 1.5) * 1.1, lerp(BOWL_Z, BAT_Z + 1.2, k));
      this.bowler.arms[1]!.rotation.x = -3 + k * 3.6;
      if (striker.bat) striker.bat.rotation.x = -k * 1.5;
      return this.shadowBall();
    }
    const q = clamp((t - HIT) / p.flight, 0, 1);
    this.once('hit', () => {
      if (b.boundary && b.runsBat >= 4) { this.hype = b.runsBat === 6 ? 1 : 0.75; this.sign(b.runsBat === 6 ? 'SIX' : 'FOUR', b.runsBat === 6 ? '#c42a7a' : '#c97a00'); }
      if (p.path) this.shake = b.runsBat === 6 ? 0.5 : 0.15;
      if (b.wicket) {
        this.hype = 1;
        this.sign('WICKET', '#c0202f');
        if (b.wicket.kind !== 'caught' && b.wicket.kind !== 'lbw' && b.wicket.kind !== 'run out') this.smash(0, 1);
        [...this.fielders, this.keeper, this.bowler].forEach((f) => { f.cheer = 1.6; });
      }
      if (p.chaser) p.chaser.goal = p.stop.clone().setY(0).clampLength(0, ROPE - 2);
    });
    if (striker.bat && b.shot) striker.bat.rotation.x = lerp(-1.5, 2.1, ease(clamp((t - HIT) / 0.22, 0, 1)));
    if (p.path) {
      const k = b.shot?.aerial || b.runsBat === 6 ? q : ease(q);
      this.ball.position.copy(p.path.getPoint(clamp(k, 0, 1)));
      if (this.trail) this.trail.geometry.setDrawRange(0, Math.floor(k * 60) * 36);
    } else this.ball.position.lerpVectors(V(b.extraType === 'wide' ? 2.6 : 0, 1.4, BAT_Z + 1.2), p.stop, b.wicket?.kind === 'bowled' ? Math.min(q, 0.3) : q);
    if (q >= 1) this.once('land', () => {
      if (b.runsBat === 6) { this.burst(p.stop); }
      if (b.wicket?.kind === 'run out') { this.smash(3, -1); }
    });
    // Batters cross for each run.
    if (p.runs && t > HIT + 0.05) {
      const per = 0.62, k = clamp((t - HIT - 0.05) / (per * p.runs), 0, 1), leg = k * p.runs, i = Math.min(p.runs - 1, Math.floor(leg)), f = smooth(clamp(leg - i, 0, 1)), dir = i % 2 ? 1 - f : f;
      this.batters.forEach((m, n) => {
        const a = n ? BOWL_Z - 0.4 : BAT_Z + 1.3, z = n ? BAT_Z + 1.3 : BOWL_Z - 0.4;
        m.at.set(m.home.x + (n ? 0 : 0.9), 0, lerp(a, z, dir));
        m.run = k < 1 ? 1 : 0;
        m.root.rotation.y = (n ? 1 : 0) * Math.PI + (i % 2) * Math.PI;
      });
    }
    this.shadowBall();
    if (this.trail) (this.trail.material as THREE.MeshBasicMaterial).opacity = clamp(3.2 - t, 0, 0.9);
    if (t > HIT + p.flight + 0.35) {
      if (!p.done) { p.done = true; if (p.chaser) p.chaser.goal = p.chaser.home.clone(); }
      const next = this.queue.shift();
      if (next) return this.begin(next, p.speed);
      if (t > 3.3) { this.ball.visible = this.ballShadow.visible = false; }
    }
  }
  private shadowBall() {
    const b = this.ball.position;
    this.ballShadow.position.set(b.x, 0.06, b.z);
    const h = clamp(1 - b.y / 40, 0.2, 1);
    this.ballShadow.scale.setScalar(2 - h);
    (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = 0.38 * h;
  }
  private smash(from: number, dir: number) {
    for (let i = from; i < from + 3; i++) { const s = this.stumps[i]!; s.v.set((Math.random() - 0.5) * 7, 7 + Math.random() * 5, -dir * (5 + Math.random() * 6)); s.spin = 6 + Math.random() * 8; }
  }
  private sign(text: string, colour: string) { this.drawBoard(text, colour); this.board.until = performance.now() + 2200; }

  private people(dt: number, time: number) {
    // Between balls the bowler walks back and runs in, so he is ready at the crease when the next ball lands.
    const s = this.sinceBall, bw = this.bowler;
    if (s > 1.15) {
      const back = BOWL_Z + 17, k = clamp((s - 1.15) / 0.45, 0, 1), inn = smooth(clamp((s - 1.6) / 1.0, 0, 1));
      bw.at.z = s < 1.6 ? lerp(BOWL_Z + 0.8, back, k) : lerp(back, BOWL_Z + 1.4, inn);
      bw.at.x = 1.5;
      bw.run = inn < 1 ? 1 : 0;
      bw.root.rotation.y = s < 1.6 ? 0 : Math.PI;
      bw.arms[1]!.rotation.x = s < 1.6 ? 0 : -inn * 2.9;
    } else { bw.root.rotation.y = Math.PI; bw.run = 0; }

    for (const f of [...this.fielders, this.keeper]) {
      f.run = 0;
      if (f.goal) {
        const d = f.goal.clone().sub(f.at), len = d.length();
        if (len < 0.2) f.goal = null;
        else { f.at.add(d.multiplyScalar(Math.min(1, (f.speed * dt) / len))); f.run = 1; f.root.rotation.y = Math.atan2(d.x, d.z); }
      } else f.root.rotation.y = Math.atan2(-f.at.x, BAT_Z - f.at.z);
    }
    if (!this.play?.runs) this.batters.forEach((b, i) => { b.root.rotation.y = i ? Math.PI : this.leftHanded ? -1.1 : 1.1; b.run = 0; });
    this.umpire.root.rotation.y = Math.PI;
    for (const f of [bw, this.keeper, this.umpire, ...this.fielders, ...this.batters]) {
      f.cheer = Math.max(0, f.cheer - dt);
      const sw = f.run ? Math.sin(time * 17) * 0.95 : 0;
      f.legs[0]!.rotation.x = sw;
      f.legs[1]!.rotation.x = -sw;
      const up = f.cheer > 0 ? 1 : 0;
      f.arms[0]!.rotation.x = f.run ? -sw : lerp(f.arms[0]!.rotation.x, up * -2.9, 0.2);
      if (f !== bw || up) f.arms[1]!.rotation.x = f.run ? sw : lerp(f.arms[1]!.rotation.x, up * -2.9, 0.2);
      f.root.position.set(f.at.x, (f.run ? Math.abs(Math.sin(time * 17)) * 0.22 : 0) + (up ? Math.abs(Math.sin(time * 9 + f.home.x)) * 1.3 : 0), f.at.z);
    }
    const six = this.play && this.play.ball.runsBat === 6 && this.play.t > 0.6, four = this.play && this.play.ball.boundary === 4 && this.play.t > 0.7, out = this.play?.ball.wicket && this.play.t > 0.8;
    const u = this.umpire;
    u.arms[0]!.rotation.set(six ? -3 : 0, 0, four ? -1.5 + Math.sin(time * 10) * 0.3 : -0.25);
    u.arms[1]!.rotation.set(six || out ? -3 : 0, 0, 0.25);
    for (const st of this.stumps) if (st.spin) {
      st.v.y -= 26 * dt;
      st.mesh.position.addScaledVector(st.v, dt);
      st.mesh.rotation.x += st.spin * dt;
      if (st.mesh.position.y < 0.15) { st.mesh.position.y = 0.15; st.v.multiplyScalar(0); st.spin = 0; st.mesh.rotation.x = Math.PI / 2; }
    }
  }

  private camera(dt: number, time: number) {
    const tall = this.aspect < 1.05, p = this.play;
    this.cam.fov = tall ? lerp(56, 44, clamp((this.aspect - 0.6) / 0.45, 0, 1)) : this.aspect > 2.2 ? 31 : 36;
    let pos: THREE.Vector3, look: THREE.Vector3;
    if (this.pose) {
      this.orbit.a = lerp(this.orbit.a, this.orbit.goal, 1 - Math.exp(-dt * 5));
      const o = this.pose, a = this.orbit.a + (this.still ? 0 : Math.sin(time * 0.15) * 0.04), c = Math.cos(a), s = Math.sin(a);
      // A tall screen sees a narrow slice, so stand further back.
      const k = tall ? 1.18 : 1;
      look = V(...o.look);
      pos = V(...o.pos).sub(look).multiplyScalar(k);
      pos.set(pos.x * c + pos.z * s, pos.y, pos.z * c - pos.x * s).add(look);
      this.cam.fov = o.fov * (tall ? 1.25 : 1);
      if (p?.path && p.t > 0.4 && o.follow) look.lerp(this.ball.position, o.follow * (1 - smooth(clamp((p.t - 0.4 - p.flight - 0.5) / 0.7, 0, 1))));
    } else if (this.view === 'live' && (this.angle === 'stumps' || this.angle === 'batter')) {
      // Down on the pitch: from the bowler's stumps, or through the batter's eyes. Turn your head to follow the hit.
      const eyes = this.angle === 'batter';
      this.orbit.a = lerp(this.orbit.a, this.orbit.goal, 1 - Math.exp(-dt * 5));
      pos = eyes ? V(-0.2, 3.3, BAT_Z + 1.4) : V(0.2, 1.5, BOWL_Z - 1.2);
      look = eyes ? V(0.6, 2.8, BOWL_Z) : V(0, 2.3, BAT_Z);
      look.sub(pos).applyAxisAngle(V(0, 1, 0), this.orbit.a).add(pos);
      this.cam.fov = (eyes ? 40 : 34) * (tall ? 1.25 : 1);
      if (p?.path && p.t > 0.4) look.lerp(this.ball.position, 0.75 * (1 - smooth(clamp((p.t - 0.4 - p.flight - 0.5) / 0.7, 0, 1))));
    } else if (this.view === 'shots' || this.angle === 'above') {
      const h = tall ? 150 / Math.max(0.75, this.aspect) : 172;
      pos = V(0, h, 46);
      look = V(0, 0, tall ? 6 : 4);
      this.cam.fov = 48;
    } else {
      this.orbit.a = lerp(this.orbit.a, this.orbit.goal, 1 - Math.exp(-dt * 5));
      const a = this.orbit.a + Math.sin(time * 0.12) * 0.05, r = tall ? 92 : 98;
      pos = V(Math.sin(a) * r, tall ? 33 : 26, Math.cos(a) * r);
      look = V(0, tall ? 10 : 11.5, -14);
      if (p && p.path && p.t > 0.4) {
        const b = this.ball.position, big = p.ball.runsBat === 6 || p.ball.wicket?.kind === 'caught';
        const f = (big ? 0.5 : 0.24) * (1 - smooth(clamp((p.t - 0.4 - p.flight - 0.5) / 0.7, 0, 1)));
        look.lerp(b, f);
        pos.lerp(b, f * 0.24);
      } else if (p?.ball.wicket && p.t > 0.4 && p.t < 2.2) { pos.lerp(V(0, 9, BAT_Z), 0.42); look.set(0, 2, BAT_Z); }
    }
    const s = 1 - Math.exp(-dt * (this.view === 'shots' ? 3.2 : 4.2));
    this.pos.lerp(pos, this.still ? 1 : s);
    this.look.lerp(look, this.still ? 1 : s);
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.cam.position.copy(this.pos);
    if (this.shake) this.cam.position.add(V((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake, 0));
    this.cam.lookAt(this.look);
    const h = this.shift, q = this.still ? 1 : 1 - Math.exp(-dt * 4);
    h.x = lerp(h.x, h.gx, q);
    h.y = lerp(h.y, h.gy, q);
    if (h.gx || h.gy || Math.abs(h.x) + Math.abs(h.y) > 0.002) this.cam.setViewOffset(1000 * this.aspect, 1000, h.x * 1000 * this.aspect, h.y * 1000, 1000 * this.aspect, 1000);
    else if (this.cam.view) this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
  }

  private applyLight() {
    const t = this.light, i = Math.max(1, LIGHT.findIndex((l) => l.t >= t)), a = LIGHT[i - 1]!, b = LIGHT[i]!, k = clamp((t - a.t) / (b.t - a.t), 0, 1);
    const mix = (x: number, y: number) => new THREE.Color(x).lerp(new THREE.Color(y), k);
    this.sky.uniforms.top!.value = mix(a.top, b.top);
    this.sky.uniforms.low!.value = mix(a.low, b.low);
    this.sky.uniforms.night!.value = clamp((t - 0.62) / 0.2, 0, 1);
    this.sun.color = mix(a.sun, b.sun);
    this.sun.intensity = lerp(a.sunI, b.sunI, k);
    this.amb.color = mix(a.amb, b.amb);
    this.amb.intensity = lerp(a.ambI, b.ambI, k);
    (this.scene.fog as THREE.Fog).color = mix(a.haze, b.haze);
    this.sun.position.set(lerp(-62, 26, t), lerp(a.y, b.y, k), lerp(20, 34, t)).normalize().multiplyScalar(130);
    const lamp = lerp(a.lamp, b.lamp, k);
    this.lamps.forEach((l) => {
      if (l instanceof THREE.Sprite) { l.material.opacity = lamp * 0.9; l.visible = lamp > 0.02; } else (((l as THREE.InstancedMesh).material as THREE.MeshBasicMaterial).color.setScalar(0.72 + lamp * 0.28));
    });
    const dark = clamp((t - 0.62) / 0.18, 0, 1), base = dark > 0.5 ? `#${new THREE.Color(this.night.trim).getHexString()}` : '#0f2440';
    this.trim.color.set(0x23406f).lerp(new THREE.Color(this.night.trim), dark);
    if (base !== this.board.baseColour) { this.board.baseColour = base; if (!this.board.until) this.drawBoard(this.board.base, base); }
    if (this.windows) this.windows.opacity = clamp((t - 0.5) / 0.3, 0, 1) * 0.85;
    this.crowdU.uDim.value = clamp((t - 0.55) / 0.3, 0, 1);
  }

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, k = `${w}x${h}`;
    if (k === this.size || !w || !h) return;
    this.size = k;
    this.aspect = w / h;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = this.aspect;
  }

  private frame(now: number) {
    if (!this.visible) return;
    this.raf = requestAnimationFrame(this.frame);
    this.step(this.last ? Math.min(0.05, (now - this.last) / 1000) : 0.016);
    this.last = now;
    this.renderer.render(this.scene, this.cam);
    this.adapt(now);
  }
  /** A slow phone gets fewer pixels, then no shadows, rather than a stutter. */
  private adapt(now: number) {
    if (++this.frames < 45) return;
    const ms = (now - this.since) / this.frames;
    if (this.since && ms > 30 && this.quality > 0) {
      this.quality--;
      if (this.quality === 1) { this.renderer.setPixelRatio(1); this.size = ''; } else this.sun.castShadow = false;
    }
    this.frames = 0;
    this.since = now;
  }
  /** Advances the scene. Also used by the screenshot tests to step time by hand. */
  step(dt: number) {
    this.resize();
    const time = (this.crowdU.uTime.value += this.still ? 0 : dt);
    this.sinceBall += dt;
    if (Math.abs(this.light - this.lightGoal) > 0.0005) { this.light = lerp(this.light, this.lightGoal, 1 - Math.exp(-dt * (this.lightGoal >= 0.8 && this.light < 0.79 ? 3 : 0.9))); this.applyLight(); }
    this.act(dt);
    this.people(dt, time);
    this.hype = Math.max(0, this.hype - dt * 0.42);
    this.crowdU.uHype.value = this.still ? 0 : this.hype;
    this.board.tex.offset.x -= dt * 0.018;
    if (this.board.until && performance.now() > this.board.until) { this.board.until = 0; this.drawBoard(this.board.base, this.board.baseColour); }
    if (this.confetti.visible) {
      const o = new THREE.Object3D();
      let any = false;
      this.bits.forEach((b, i) => {
        b.life -= dt;
        b.v.y -= 22 * dt;
        b.v.multiplyScalar(1 - dt * 0.9);
        b.p.addScaledVector(b.v, dt);
        o.position.copy(b.p);
        o.rotation.set(b.r + time * 6, b.r * 2, time * 4 + b.r);
        o.scale.setScalar(b.life > 0 ? 1 : 0);
        o.updateMatrix();
        this.confetti.setMatrixAt(i, o.matrix);
        any ||= b.life > 0;
      });
      this.confetti.instanceMatrix.needsUpdate = true;
      this.confetti.visible = any;
    }
    this.camera(dt, time);
  }
  dispose() {
    this.visible = false;
    cancelAnimationFrame(this.raf);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      mats.forEach((x) => { (x as THREE.MeshBasicMaterial).map?.dispose(); x.dispose(); });
    });
    this.renderer.dispose();
  }
}
