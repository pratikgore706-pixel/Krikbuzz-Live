/**
 * The ground. A small stadium that acts out every ball from its data: the bowler, the
 * shot's real angle and distance, the fielder who gathers it, and a crowd that reacts.
 * No video and no assets, just geometry drawn in code.
 */
import * as THREE from 'three';
import type { Ball } from '@shared/types';
import { cricketBat, person, spectator, type Figure, type Kit, type Role } from './people';

export interface GroundTeams { batting: string; bowling: string; home: string; away: string; battingName?: string; bowlingName?: string }
export type View = 'live' | 'shots';
export type Cam = 'tv' | 'stumps' | 'batter' | 'above';
/** A camera position chosen by the page. `follow` is how far the camera turns with the ball. */
/** Someone outside who holds the camera, frame by frame. The front page's story does. */
export interface Director {
  shot(dt: number, time: number, tall: boolean): { pos: THREE.Vector3; look: THREE.Vector3; fov: number; follow: number };
  /** Draws the picture itself, for a page that wants more than the plain one. */
  draw?(renderer: THREE.WebGLRenderer, stadium: THREE.Scene, cam: THREE.PerspectiveCamera): void;
}
export interface Pose { pos: [number, number, number]; look: [number, number, number]; fov: number; follow: number }

const BAT_Z = -9.4, BOWL_Z = 9.4;
const ROPE = 67;
const LAMPS = [2.35, -2.35, 1.12, -1.12];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const DOWN = V(0, -1, 0);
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
  { t: 0.8, top: 0x0c1744, low: 0x2f3f8a, sun: 0xeaf2ff, sunI: 2.3, amb: 0xa9baf0, ambI: 1.0, haze: 0x26356f, y: 75, lamp: 1 },
  { t: 1, top: 0x070f30, low: 0x1c2d6b, sun: 0xeef4ff, sunI: 2.4, amb: 0xa2b5ee, ambI: 0.95, haze: 0x1a2960, y: 75, lamp: 1 },
];

/** The night colours live in styles.css with the rest of the dark theme. */
function nightColours() {
  const css = getComputedStyle(document.documentElement), of = (k: string, or: number) => new THREE.Color(css.getPropertyValue(`--night-${k}`).trim() || or).getHex();
  const top = of('top', 0x050505), low = of('low', 0x2b2b2b), haze = of('haze', 0x1f1f1f), glow = of('glow', 0xc9c9c9);
  for (const l of LIGHT.slice(3)) Object.assign(l, { top, low, haze, amb: glow, sun: 0xffffff });
  return { trim: of('trim', 0x262626) };
}

const kit = (c: number): Kit => ({ main: { value: new THREE.Color(c) }, dark: { value: new THREE.Color(c).multiplyScalar(0.3) } });
/** A canvas to draw on, and the texture that shows it. */
function sheet(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas, tex };
}

/** The streak behind the ball: white hot at the front, fading along the way it came. */
const comet = (colour: number) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { tint: { value: new THREE.Color(colour) }, head: { value: 0 }, alpha: { value: 1 } },
  vertexShader: 'varying float u; void main(){ u = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying float u; uniform vec3 tint; uniform float head, alpha;
    void main(){
      if (u > head) discard;
      float near = exp((u - head) * 9.);
      gl_FragColor = vec4(mix(tint, vec3(1.), near * .7), alpha * mix(.42, 1., near) * smoothstep(0., .06, u + .02));
      #include <colorspace_fragment>
    }`,
});
function glowTexture() {
  const { canvas, tex } = sheet(128, 128), x = canvas.getContext('2d')!, g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(225,236,255,.55)');
  g.addColorStop(1, 'rgba(180,205,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return tex;
}

/** A ball for a fan to face: how long it is in the air, where it pitches and how far outside the stumps it is. */
export interface Fed { seconds: number; pitch: number; line: number }
/** How a swing turned out. `off` is how early (minus) or late (plus) it was, in seconds, or null with no swing. */
export type Struck = (off: number | null) => Ball;

export class Ground {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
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
  private rim = { value: 0.35 };
  private concrete = new THREE.MeshLambertMaterial({ color: 0x5b6b82, side: THREE.DoubleSide });
  private city = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private crowd!: THREE.InstancedMesh;
  private lamps: THREE.Object3D[] = [];
  private night = nightColours();
  private windows!: THREE.PointsMaterial;
  private board!: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; text: string; colour: string; until: number; base: string; baseColour: string };
  private fielders: Figure[] = [];
  private bowler!: Figure;
  private keeper!: Figure;
  private batters: Figure[] = [];
  private umpire!: Figure;
  private kits = { bat: kit(0x00917f), bowl: kit(0xe06400), umpire: { main: { value: new THREE.Color(0x1b2433) }, dark: { value: new THREE.Color(0x0d121b) } } };
  private feet!: THREE.InstancedMesh;
  private lampRing!: THREE.PointsMaterial;
  private beams: THREE.MeshBasicMaterial[] = [];
  private screen!: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; key: string; big: string; small: string; colour: string };
  private ribbon!: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture };
  private teams: GroundTeams = { batting: '#00917f', bowling: '#e06400', home: '#00917f', away: '#e06400' };
  private ball: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private stumps: { mesh: THREE.Mesh; home: THREE.Vector3; v: THREE.Vector3; spin: number }[] = [];
  private trail: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private shotGroup = new THREE.Group();
  private overGroup = new THREE.Group();
  private roof = new THREE.Group();
  private play: { ball: Ball; t: number; speed: number; path: THREE.CatmullRomCurve3 | null; flight: number; stop: THREE.Vector3; chaser: Figure | null; done: boolean; runs: number; flags: Set<string> } | null = null;
  private net: { fed: Fed; t: number; swung: number | null; tick: (left: number) => void; struck: Struck } | null = null;
  private facing = false;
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
  private chase = 0;
  private hype = 0;
  private aspect = 1;
  private seats = 0;
  private sight!: THREE.Mesh;
  private size = '';
  private confetti!: THREE.InstancedMesh;
  private bits: { p: THREE.Vector3; v: THREE.Vector3; r: number; life: number }[] = [];
  private frames = 0;
  private since = 0;
  private quality = 3;
  still = false;
  director: Director | null = null;
  /** Half the pictures a second are plenty while nothing much moves. */
  easy = false;
  /** The land outside the stadium. */
  readonly apron = new THREE.MeshLambertMaterial({ color: 0x6f8a70 });
  private odd = false;

  /** `clear` keeps the city out of a place where something else will be built. */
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
      uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, night: { value: 0 }, sunDir: { value: V(0, 1, 0) }, sunTint: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 top, low, sunDir, sunTint; uniform float night;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
        void main(){
          vec3 n = normalize(d);
          float k = pow(clamp(n.y * 1.9 + .02, 0., 1.), .62);
          vec3 c = mix(low, top, k);
          if (night < .99 && n.y > .02) {
            // Thin clouds, lit from the side the sun is on.
            vec2 p = n.xz / (n.y + .18) * 1.6;
            float cl = n2(p) * .5 + n2(p * 2.3 + 7.) * .3 + n2(p * 5.1 + 3.) * .2;
            float sun = max(dot(n, sunDir), 0.);
            c = mix(c, mix(vec3(1.), sunTint, .35), smoothstep(.5, .8, cl) * smoothstep(.02, .22, n.y) * .75 * (1. - night));
            c += sunTint * (pow(sun, 6.) * .22 + pow(sun, 220.) * 1.2) * (1. - night);
          }
          vec2 g = vec2(atan(n.x, n.z) * 60., n.y * 90.);
          vec2 id = floor(g); vec2 f = fract(g) - .5;
          float s = step(.965, h(id)) * smoothstep(.16, .0, length(f)) * (0.4 + .6 * h(id + 3.));
          c += s * night * smoothstep(.08, .4, n.y);
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 20), this.sky);
    this.scene.add(dome, this.amb, this.sun, this.sun.target, this.shotGroup, this.overGroup);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(innerWidth > 900 ? 2048 : 1024);
    Object.assign(this.sun.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, near: 10, far: 260 });
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.4;

    this.buildTurf();
    this.buildStands();
    this.buildCity();
    this.buildLamps();
    this.buildScreens();
    this.buildStumps();
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.4 }));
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
    x.fillStyle = '#37823c';
    x.fillRect(0, 0, S, S);
    // Mown up and down, then across, which leaves the squares seen on television.
    const lane = 7.4 * m;
    for (let i = -11; i < 11; i++) {
      x.fillStyle = i % 2 ? 'rgba(190,235,120,.17)' : 'rgba(0,45,20,.16)';
      x.fillRect(mid + i * lane, 0, lane, S);
      x.fillStyle = i % 2 ? 'rgba(190,235,120,.1)' : 'rgba(0,45,20,.1)';
      x.fillRect(0, mid + i * lane, S, lane);
    }
    for (let i = 0; i < 26000; i++) {
      x.fillStyle = hash(i) > 0.5 ? 'rgba(215,245,150,.07)' : 'rgba(0,40,15,.09)';
      x.fillRect(hash(i + 0.3) * S, hash(i + 0.7) * S, 2, 4 + hash(i + 0.1) * 5);
    }
    // The light falls off towards the rope.
    const fall = x.createRadialGradient(mid, mid, 20 * m, mid, mid, 80 * m);
    fall.addColorStop(0, 'rgba(225,255,160,.1)');
    fall.addColorStop(0.55, 'rgba(0,0,0,0)');
    fall.addColorStop(1, 'rgba(0,25,20,.34)');
    x.fillStyle = fall;
    x.fillRect(0, 0, S, S);
    // The name painted on the outfield beyond the batter, stretched so it reads from the camera behind the bowler.
    x.save();
    x.translate(mid, mid - 38 * m);
    x.scale(1, 1.9);
    x.globalAlpha = 0.8;
    x.fillStyle = '#fff';
    x.textAlign = 'center';
    x.font = `800 ${5 * m}px 'Anek Latin Variable', sans-serif`;
    x.fillText('KRIKBUZZ LIVE', 0, 0);
    x.restore();
    x.strokeStyle = 'rgba(255,255,255,.72)';
    x.lineWidth = 0.5 * m;
    x.setLineDash([0.9 * m, 3 * m]);
    x.beginPath();
    x.ellipse(mid, mid, 28 * m, 34 * m, 0, 0, 7);
    x.stroke();
    x.setLineDash([]);
    // The square, then today's pitch.
    for (let i = -3; i <= 3; i++) {
      x.fillStyle = i % 2 ? 'rgba(205,190,120,.34)' : 'rgba(170,180,100,.3)';
      x.fillRect(mid + (i * 4.4 - 2.2) * m, mid - 12.5 * m, 4.4 * m, 25 * m);
    }
    const dirt = x.createLinearGradient(0, mid - 12.2 * m, 0, mid + 12.2 * m);
    ['#cdb07a', '#e3cd9b', '#dcc491', '#e3cd9b', '#cdb07a'].forEach((c, i) => dirt.addColorStop(i / 4, c));
    x.fillStyle = dirt;
    x.fillRect(mid - 2.2 * m, mid - 12.2 * m, 4.4 * m, 24.4 * m);
    // Dust and foot marks, thickest where bowlers land.
    for (let i = 0; i < 900; i++) {
      const near = hash(i + 0.5) < 0.6, z = near ? (hash(i) < 0.5 ? -1 : 1) * (7.5 + hash(i + 0.2) * 4) : (hash(i) - 0.5) * 22;
      x.fillStyle = hash(i + 0.9) > 0.4 ? 'rgba(135,98,50,.16)' : 'rgba(255,244,215,.2)';
      x.beginPath();
      x.ellipse(mid + (hash(i + 0.7) - 0.5) * 3.8 * m, mid + z * m, (0.1 + hash(i + 0.4) * 0.3) * m, (0.1 + hash(i + 0.1) * 0.25) * m, 0, 0, 7);
      x.fill();
    }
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
    const outside = new THREE.Mesh(new THREE.CircleGeometry(620, 48), this.apron);
    outside.rotation.x = -Math.PI / 2;
    outside.position.y = -0.6;
    const rope = new THREE.Mesh(new THREE.TorusGeometry(ROPE, 0.42, 8, 140), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    rope.rotation.x = Math.PI / 2;
    rope.position.y = 0.35;
    this.scene.add(turf, outside, rope);
    this.grass = turf.material;

    const { canvas: bc, tex: bt } = sheet(4096, 128);
    bt.wrapS = THREE.RepeatWrapping;
    bt.repeat.set(4, 1);
    bt.anisotropy = 4;
    this.board = { canvas: bc, tex: bt, text: '', colour: '', until: 0, base: 'KRIKBUZZ LIVE', baseColour: '#0f2440' };
    const led = new THREE.Mesh(new THREE.CylinderGeometry(72.5, 72.5, 3.2, 128, 1, true, Math.PI * 0.18, Math.PI * 1.64), new THREE.MeshBasicMaterial({ map: bt, side: THREE.BackSide, toneMapped: false }));
    this.signs.push(led.material);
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
    const W = 4096, H = 128, idle = text === b.base, t = this.teams;
    // Inside of a cylinder shows its texture mirrored, so draw it mirrored to read right.
    x.save();
    x.translate(W, 0);
    x.scale(-1, 1);
    x.textBaseline = 'middle';
    x.textAlign = 'center';
    const parts = idle ? [[text, colour], [t.battingName ?? text, t.battingName ? t.batting : colour], [text, colour], [t.bowlingName ?? text, t.bowlingName ? t.bowling : colour]] : Array.from({ length: 8 }, () => [text, colour]);
    const w = W / parts.length;
    parts.forEach(([word, back], i) => {
      x.fillStyle = back!;
      x.fillRect(i * w, 0, w + 1, H);
      // Slanted bars between the names.
      x.fillStyle = 'rgba(255,255,255,.16)';
      for (const q of [18, 50]) { x.beginPath(); x.moveTo(i * w + q, H); x.lineTo(i * w + q + 60, 0); x.lineTo(i * w + q + 76, 0); x.lineTo(i * w + q + 16, H); x.fill(); }
      x.fillStyle = '#fff';
      x.font = `800 ${idle ? 82 : 104}px 'Anek Latin Variable', sans-serif`;
      x.fillText(word!.toUpperCase(), (i + 0.54) * w, H * 0.56, w * 0.8);
    });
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
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(pts, 96, from, len), this.concrete);
    this.scene.add(bowl);
    // A long screen between the two tiers, in the batting side's colours.
    this.ribbon = sheet(1024, 64);
    this.ribbon.tex.wrapS = THREE.RepeatWrapping;
    this.ribbon.tex.repeat.set(9, 1);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(76 + 8 * 2.2 - 0.15, 76 + 8 * 2.2 - 0.15, 3.4, 96, 1, true, from, len), new THREE.MeshBasicMaterial({ map: this.ribbon.tex, side: THREE.BackSide, toneMapped: false }));
    this.signs.push(band.material);
    band.position.y = 2.4 + 8 * 1.15 + 2.7;
    this.scene.add(band);
    // Roof: a white sail ring held by masts.
    const roof = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(90, 45), new THREE.Vector2(90.6, 46.6), new THREE.Vector2(106, 51), new THREE.Vector2(122, 46), new THREE.Vector2(106, 47.5), new THREE.Vector2(90, 45)], 60, from, len), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, flatShading: true, emissive: 0x334466, emissiveIntensity: 0.25 }));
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
    // Lights along the edge of the roof.
    const edge: number[] = [];
    for (let i = 0; i <= 64; i++) { const a = from + (len * i) / 64; edge.push(Math.sin(a) * 90, 44.8, Math.cos(a) * 90); }
    this.lampRing = new THREE.PointsMaterial({ map: glowTexture(), size: 7, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.roof.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(edge, 3)), this.lampRing));

    // A low stand and the white sight screen behind the bowler. The television camera looks over both.
    const low: THREE.Vector2[] = [new THREE.Vector2(75, 0)];
    for (let k = 0; k < 5; k++) low.push(new THREE.Vector2(76 + k * 2.2, 2.4 + k * 1.15), new THREE.Vector2(78.2 + k * 2.2, 2.4 + k * 1.15));
    low.push(new THREE.Vector2(87, 0));
    this.scene.add(new THREE.Mesh(new THREE.LatheGeometry(low, 24, -from, from * 2), this.concrete));
    const sight = new THREE.Mesh(new THREE.BoxGeometry(17, 7.5, 0.6), new THREE.MeshLambertMaterial({ color: 0xf4f7f8 }));
    sight.position.set(0, 4.2, 74);
    this.sight = sight;
    this.scene.add(sight);

    const seats: [number, number, number, number][] = [];
    for (const row of rows.slice(0, 5)) for (let a = -from + 0.02; a < from - 0.02; a += 1.42 / row.r) if (Math.abs(a) > 0.12 && hash(a * 77 + row.r) < 0.95) seats.push([Math.sin(a) * row.r, row.y + 0.85, Math.cos(a) * row.r, a]);
    for (const row of rows) {
      const step = 1.42 / row.r;
      for (let a = from + 0.012; a < from + len - 0.012; a += step) {
        // Aisles, and a few empty seats.
        if (Math.floor((a / (Math.PI * 2)) * 180) % 12 === 0 || hash(a * 91 + row.r) > 0.96) continue;
        seats.push([Math.sin(a) * row.r, row.y + 0.85, Math.cos(a) * row.r, a]);
      }
    }
    // In no order, so drawing only the first part of them thins the crowd evenly instead of emptying a stand.
    const order = new Map(seats.map((s, i) => [s, hash(i * 1.37)]));
    seats.sort((p, q) => order.get(p)! - order.get(q)!);
    this.seats = seats.length;
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.crowdU);
      s.vertexShader = 'uniform float uTime, uHype, uDim; attribute float head; varying float vFlash;\n' + s.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
        float who = fract(sin(dot(instanceMatrix[3].xz, vec2(39.3, 11.7))) * 24634.63);
        if (head > .5) vColor.rgb = mix(vec3(.13, .055, .03), vec3(.5, .27, .15), who);
        // At night some of them hold up a phone light, and many more when there is something to film.
        vFlash = head * uDim * step(.993 - uHype * .09, fract(who * 7. + floor(uTime * .7 + who * 9.) * .37)) ;`).replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        float wave = max(0., sin(atan(instanceMatrix[3].x, instanceMatrix[3].z) * 3. - uTime * 3.2));
        transformed.y += abs(sin(uTime * (5. + ph * 5.) + ph * 6.28)) * uHype * (.5 + ph) * 1.5 + wave * uHype * .5 + sin(uTime * 1.3 + ph * 40.) * .05;
        transformed.x += sin(uTime * 2. + ph * 30.) * uHype * .16 * position.y;`);
      s.fragmentShader = 'uniform float uDim; varying float vFlash;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = outgoingLight * (1. - uDim * .4) + vFlash * vec3(1.6, 1.75, 2.);\n#include <opaque_fragment>');
    };
    this.crowd = new THREE.InstancedMesh(spectator(), mat, seats.length);
    seats.forEach(([sx, sy, sz, a], i) => {
      o.position.set(sx, sy, sz);
      o.rotation.set(0, a, 0);
      o.scale.setScalar(1.02 + hash(i) * 0.3);
      o.updateMatrix();
      this.crowd.setMatrixAt(i, o.matrix);
    });
    this.crowd.frustumCulled = false;
    this.scene.add(this.crowd);
    this.paintCrowd('#00917f', '#e06400');
    // A phone's picture is a few centimetres wide. Nobody can count the crowd in it.
    if (Math.min(screen.width, screen.height) < 600) this.crowd.count = Math.round(this.seats * 0.7);
  }

  private paintCrowd(home: string, away: string) {
    const c = new THREE.Color(), h = new THREE.Color(home), w = new THREE.Color(away), other = [0xffffff, 0xf3d9a6, 0x24344f, 0xe9eef4, 0xf2b632, 0xb54a3c].map((v) => new THREE.Color(v));
    const m = new THREE.Matrix4(), p = V(0, 0, 0);
    for (let i = 0; i < this.seats; i++) {
      this.crowd.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      const r = hash(i * 3.7), away_end = p.x > 0 && p.z < 20;
      if (r < 0.76) c.copy(away_end ? w : h);
      else if (r < 0.8) c.copy(away_end ? h : w);
      else c.copy(other[Math.floor(hash(i * 9.1) * other.length)]!);
      c.multiplyScalar(0.8 + hash(i * 5.3) * 0.35);
      this.crowd.setColorAt(i, c);
    }
    if (this.crowd.instanceColor) this.crowd.instanceColor.needsUpdate = true;
  }

  private buildCity() {
    const n = 120, mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.city, n);
    const o = new THREE.Object3D(), c = new THREE.Color(), lit: number[] = [];
    const tones = [0xc9d3dc, 0xb8c6d4, 0xd8cfc4, 0xaebfcc, 0xcfc5c8];
    for (let i = 0; i < n; i++) {
      const a = hash(i) * Math.PI * 2, r = 165 + hash(i + 0.4) * 150, h = 26 + hash(i + 0.8) ** 2 * 52, w = 12 + hash(i + 0.2) * 16;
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

  /** Two big screens in the far stand. They show the real score, and the big moments. */
  private buildScreens() {
    this.screen = { ...sheet(640, 256), key: '', big: '', small: '', colour: '#0f2440' };
    for (const a of [Math.PI - 0.5, Math.PI + 0.5]) {
      const g = new THREE.Group(), frame = new THREE.Mesh(new THREE.BoxGeometry(33, 14, 1.4), new THREE.MeshLambertMaterial({ color: 0x141a24 }));
      const face = new THREE.Mesh(new THREE.PlaneGeometry(31.4, 12.56), new THREE.MeshBasicMaterial({ map: this.screen.tex, toneMapped: false }));
      this.signs.push(face.material);
      face.position.z = 0.75;
      g.add(frame, face);
      g.position.set(Math.sin(a) * 94, 24.5, Math.cos(a) * 94);
      g.lookAt(0, 12, 0);
      this.scene.add(g);
    }
    this.drawScreen();
  }
  private drawScreen(shout?: string, shoutColour?: string) {
    const { canvas, tex, big, small, colour } = this.screen, key = [shout, shoutColour, big, small, colour].join();
    if (key === this.screen.key) return;
    this.screen.key = key;
    const x = canvas.getContext('2d')!;
    x.fillStyle = shout ? shoutColour! : '#0b1220';
    x.fillRect(0, 0, 640, 256);
    x.textAlign = 'center';
    x.fillStyle = '#fff';
    x.textBaseline = 'middle';
    if (shout) { x.font = "800 190px 'Anek Latin Variable', sans-serif"; x.fillText(shout, 320, 142, 600); } else {
      x.fillStyle = colour;
      x.fillRect(0, 0, 640, 74);
      x.fillStyle = '#fff';
      x.font = "700 50px 'Anek Latin Variable', sans-serif";
      x.fillText(small, 320, 42, 610);
      x.font = "800 170px 'Anek Latin Variable', sans-serif";
      x.fillText(big, 320, 176, 610);
    }
    tex.needsUpdate = true;
  }
  private drawRibbon() {
    const { canvas, tex } = this.ribbon, x = canvas.getContext('2d')!, c = new THREE.Color(this.teams.batting);
    x.fillStyle = `#${c.clone().multiplyScalar(0.28).getHexString()}`;
    x.fillRect(0, 0, 1024, 64);
    for (let i = 0; i < 16; i++) {
      x.fillStyle = `#${c.clone().multiplyScalar(i % 4 ? 0.6 : 1.1).getHexString()}`;
      x.beginPath();
      x.moveTo(i * 64, 0); x.lineTo(i * 64 + 26, 0); x.lineTo(i * 64 + 52, 32); x.lineTo(i * 64 + 26, 64); x.lineTo(i * 64, 64); x.lineTo(i * 64 + 26, 32);
      x.fill();
    }
    tex.needsUpdate = true;
  }

  private buildLamps() {
    const glow = glowTexture(), { canvas, tex: fade } = sheet(4, 128), x = canvas.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.35, '#555');
    g.addColorStop(1, '#000');
    x.fillStyle = g;
    x.fillRect(0, 0, 4, 128);
    for (const a of LAMPS) {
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
      // A soft beam from each tower down to the middle.
      const beam = new THREE.MeshBasicMaterial({ color: 0xdfe9ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, alphaMap: fade });
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(5, 30, 118, 20, 1, true).translate(0, -59, 0).rotateX(-Math.PI / 2 - 0.62), beam);
      cone.position.set(0, 78, 2);
      tower.add(cone);
      this.beams.push(beam);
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

  private figure(role: Role, k: Kit) {
    const f = person(role, k, this.rim);
    this.scene.add(f.root);
    return f;
  }

  private buildPeople() {
    this.bowler = this.figure('field', this.kits.bowl);
    this.keeper = this.figure('keep', this.kits.bowl);
    for (let i = 0; i < 9; i++) this.fielders.push(this.figure('field', this.kits.bowl));
    for (let i = 0; i < 2; i++) {
      const b = this.figure('bat', this.kits.bat);
      b.bat = cricketBat();
      b.bat.position.set(0.12, 2.05, 0.75);
      b.root.add(b.bat);
      this.batters.push(b);
    }
    this.umpire = this.figure('umpire', this.kits.umpire);
    this.place(this.umpire, V(0.2, 0, BOWL_Z + 5.5));
    // Under four floodlights a player has four soft shadows.
    this.feet = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x001a08, transparent: true, opacity: 0.5, depthWrite: false }), 14 * 5);
    this.feet.frustumCulled = false;
    this.scene.add(this.feet);
    this.setField(false);
    this.resetBatters();
  }
  private drawFeet() {
    const o = new THREE.Object3D(), all = [this.bowler, this.keeper, this.umpire, ...this.fielders, ...this.batters], lamp = clamp((this.light - 0.55) / 0.25, 0, 1);
    all.forEach((f, i) => {
      const p = f.root.position, up = 1 / (1 + p.y);
      LAMPS.forEach((a, k) => {
        const dx = p.x - Math.sin(a) * 128, dz = p.z - Math.cos(a) * 128, d = Math.hypot(dx, dz), len = lamp * clamp(d / 26, 2.6, 6.5);
        o.position.set(p.x + (dx / d) * len * 0.42, 0.045 + k * 0.004, p.z + (dz / d) * len * 0.42);
        o.rotation.y = Math.atan2(dx, dz);
        o.scale.set(1.7 * up, 1, Math.max(0.001, len));
        o.updateMatrix();
        this.feet.setMatrixAt(i * 5 + k, o.matrix);
      });
      o.position.set(p.x, 0.07, p.z);
      o.rotation.y = 0;
      o.scale.setScalar(3 * up);
      o.updateMatrix();
      this.feet.setMatrixAt(i * 5 + 4, o.matrix);
    });
    this.feet.instanceMatrix.needsUpdate = true;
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
    const dress = (k: Kit, c: string) => { k.main.value.set(c); k.dark.value.set(c).multiplyScalar(0.3); };
    dress(this.kits.bat, t.batting);
    dress(this.kits.bowl, t.bowling);
    this.teams = t;
    this.drawRibbon();
    this.board.text = '';
    if (!this.board.until) this.drawBoard(this.board.base, this.board.baseColour);
    this.paintCrowd(t.home, t.away);
  }
  /** What the big screens in the stand say. */
  setScore(big: string, small: string, colour: string) {
    Object.assign(this.screen, { big, small, colour });
    if (!this.board.until) this.drawScreen();
  }
  /** 0 is a bright afternoon, 1 is deep night. */
  setLight(t: number, now = false) {
    this.lightGoal = clamp(t, 0, 1);
    if (now) { this.light = this.lightGoal; this.applyLight(); }
  }
  setView(v: View, cam: Cam = 'tv') { this.view = v; this.angle = cam; this.shotGroup.visible = v === 'shots'; this.overGroup.visible = !this.facing && v === 'live' && (cam === 'tv' || cam === 'above'); this.roof.visible = v === 'live' && cam !== 'above'; }
  /** Puts the camera somewhere particular, or hands it back to the broadcast view with null. */
  setPose(p: Pose | null) { this.pose = p; }
  /** Slides the picture so its middle sits beside a panel, not behind it. Fractions of the canvas. */
  setShift(x: number, y: number) { this.shift.gx = x; this.shift.gy = y; }
  setOrbit(a: number) { this.orbit.goal = clamp(a, -1.1, 1.1); }
  get orbitAngle() { return this.orbit.goal; }
  /** The fans watching have cheered, so the stands get up. */
  cheer(n: number) { this.hype = Math.max(this.hype, Math.min(1, 0.5 + n * 0.05)); }
  /** Where the bowler holds the ball above his head before he bowls. */
  hand() { this.bowler.root.updateMatrixWorld(); return this.bowler.arms[1]!.localToWorld(V(0, -1.5, 0)); }
  get eye() { return this.cam.position; }
  /** The camera as it really is, with everything that has nudged it. */
  get lens() { return this.cam; }
  get lightNow() { return this.light; }
  get shape() { return this.aspect; }
  /** An empty ground: no players, only the place and the people who came to watch. */
  clearField() {
    for (const f of [this.bowler, this.keeper, this.umpire, ...this.fielders, ...this.batters]) f.root.visible = false;
    this.feet.visible = this.ball.visible = this.ballShadow.visible = this.overGroup.visible = this.shotGroup.visible = false;
    // Night air: the grass is deep, and the far stands sink into a cold haze.
    this.grass.color.setRGB(0.46, 0.53, 0.5);
    this.scene.fog = new THREE.Fog(0x18202c, 50, 330);
    // At night the roof is a dark edge under its own row of lights.
    this.roof.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.MeshLambertMaterial).color.setScalar(0.2); });
  }
  /** Turns each floodlight up or down by itself, 0 to 1 and a little over for the moment it catches. Everything lit follows. */
  setPower(p: readonly number[]) {
    const all = p.reduce((n, x) => n + x, 0) / p.length;
    this.lamps.forEach((l, i) => {
      const k = p[i >> 1]!;
      if (l instanceof THREE.Sprite) { l.visible = k > 0.01; l.material.opacity = Math.min(1, k * 0.75); } else ((l as THREE.InstancedMesh).material as THREE.MeshBasicMaterial).color.setScalar(0.05 + k * 9);
    });
    this.beams.forEach((m, i) => { m.opacity = p[i]! * 0.085; });
    this.sun.intensity = 1.55 * all;
    this.amb.intensity = 0.03 + 0.42 * all;
    this.city.color.setScalar(0.05 + 0.05 * all);
    this.lampRing.opacity = 0.85 * all;
    this.signs.forEach((m) => m.color.setScalar(0.03 + 0.85 * all));
    this.windows.opacity = 0.5 + 0.35 * all;
  }
  private signs: THREE.MeshBasicMaterial[] = [];
  private grass!: THREE.MeshLambertMaterial;
  /** Seen from far away the stands need fewer people, and the players no shadows. */
  setFar(on: boolean) {
    this.renderer.shadowMap.autoUpdate = !on;
    if (this.quality > 0) this.crowd.count = Math.round(this.seats * (on ? 0.4 : 1));
  }
  setVisible(v: boolean) {
    if (v === this.visible) return;
    this.visible = v;
    if (v) { this.last = this.since = this.frames = 0; this.raf = requestAnimationFrame(this.frame); } else cancelAnimationFrame(this.raf);
  }

  /** Draws a set of shots as arcs over the ground. */
  setShots(balls: Ball[]) { this.drawShots(this.shotGroup, balls, 1); }
  /** The shots of this over stay on the ground until the next one starts. */
  setOver(balls: Ball[]) { this.drawShots(this.overGroup, balls, 0.72); }
  private drawShots(group: THREE.Group, balls: Ball[], strength: number) {
    group.children.forEach((c) => ((c as THREE.Mesh).geometry.dispose(), ((c as THREE.Mesh).material as THREE.Material).dispose()));
    group.clear();
    for (const b of balls) {
      if (!b.shot || (!b.runsBat && !b.wicket)) continue;
      const p = this.pathOf(b), big = b.boundary && b.runsBat >= 4;
      const colour = b.wicket ? 0xff3b4e : b.runsBat === 6 ? 0xff5fa8 : b.runsBat === 4 ? 0xffbf1f : 0xffffff;
      const paint = new THREE.MeshBasicMaterial({ color: colour, toneMapped: false, transparent: true, opacity: (big || b.wicket ? 0.95 : 0.6) * strength, depthWrite: false });
      // A shot hit back over the camera would lie across the whole picture, so a line thins out as it comes close.
      paint.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a *= smoothstep(16.0, 60.0, 1.0 / gl_FragCoord.w);'); };
      group.add(new THREE.Mesh(new THREE.TubeGeometry(p, 26, big ? 0.42 : 0.24, 5), paint));
    }
  }

  playBall(b: Ball, left: boolean, speed = 1) {
    // A replay in progress is not interrupted. The next live ball after it is shown.
    if (this.still || !this.visible || this.facing || this.queue.length || (this.replaying && !this.play?.done)) return;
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

  // ---------- a fan has a go ----------
  /** Hands the bat to the fan, or takes it back. Live balls wait meanwhile. */
  setFacing(on: boolean) {
    this.facing = on;
    this.net = null;
    this.queue = [];
    this.finish();
    this.ball.visible = this.ballShadow.visible = false;
    this.keeper.root.visible = !on;
    if (on) { this.setField(false); this.resetBatters(); }
    this.fielders.forEach((f) => { f.at.copy(f.home); f.goal = null; f.root.visible = true; });
    this.overGroup.visible = !on && this.view === 'live' && (this.angle === 'tv' || this.angle === 'above');
  }
  /** Bowls one ball at the fan. `tick` hears how many seconds are left to swing, `struck` turns the swing into a ball to act out. */
  feed(fed: Fed, tick: (left: number) => void, struck: Struck) {
    this.finish();
    this.net = { fed, t: -1.05, swung: null, tick, struck };
    this.sinceBall = 1.6;
    this.ball.visible = this.ballShadow.visible = false;
  }
  /** Where the ball will be hit, as a share of the picture. */
  spot(line: number) { const p = V(line, 1.5, BAT_Z + 1.2).project(this.cam); return { x: (p.x + 1) * 50, y: (1 - p.y) * 50 }; }
  swing() {
    const n = this.net;
    if (n && n.swung == null && n.t > 0.1) n.swung = n.t - n.fed.seconds;
  }
  /** Turns the bat along the pitch: below 0 is lifted back towards the keeper, above 0 is through the ball towards the bowler. */
  private swingTo(f: Figure, turn: number) { if (f.bat) f.bat.rotation.z = this.leftHanded ? turn : -turn; }
  private bowlAtFan(dt: number) {
    const n = this.net!, { seconds: T, pitch, line } = n.fed;
    n.t += dt;
    n.tick(T - n.t);
    if (n.t < 0) return;
    if (this.sinceBall > 0.5) { this.sinceBall = 0; this.bowler.at.set(1.4, 0, BOWL_Z + 0.8); }
    const k = n.t / T, down = 0.4 + pitch * 0.4, x = lerp(1.1, line, Math.min(1, k)), up = 1.7 - pitch * 0.9;
    this.ball.visible = this.ballShadow.visible = true;
    this.ball.position.set(x, k < down ? lerp(4.5, 0.55, (k / down) ** 1.6) : 0.55 + Math.sin(((k - down) / (1 - down)) * 1.45) * up, lerp(BOWL_Z, BAT_Z + 1.2, k));
    this.bowler.arms[1]!.rotation.x = Math.min(0.6, -3 + n.t * 9);
    this.swingTo(this.batters[0]!, n.swung == null ? -Math.min(1.5, n.t * 5) : lerp(-1.5, 1.6, ease(clamp((n.t - T - n.swung) / 0.16, 0, 1))));
    this.shadowBall();
    // An early swing waits for the ball. A late one is given a moment.
    if ((n.swung != null && n.t >= T) || n.t > T + 0.2) {
      const b = n.struck(n.swung);
      this.net = null;
      this.begin(b, 1);
      this.play!.t = 0.4;
      if (!b.shot) this.play!.stop.set(line, 0.6, BAT_Z - 9);
    }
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
      this.trail = new THREE.Mesh(new THREE.TubeGeometry(path, 60, b.boundary ? 0.36 : 0.22, 6), comet(colour));
      this.scene.add(this.trail);
    }
    this.sinceBall = 0;
  }

  private finish() {
    if (this.trail) { this.scene.remove(this.trail); this.trail.geometry.dispose(); this.trail.material.dispose(); this.trail = null; }
    this.play = null;
    this.stumps.forEach((s) => { s.mesh.position.copy(s.home); s.mesh.rotation.set(0, 0, 0); s.v.set(0, 0, 0); s.spin = 0; });
    this.resetBatters();
  }

  private once(k: string, fn: () => void) { if (this.play && !this.play.flags.has(k)) { this.play.flags.add(k); fn(); } }

  private act(dt: number) {
    if (this.net) return this.bowlAtFan(dt);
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
      this.swingTo(striker, -k * 1.5);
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
    if (b.shot && !p.done) this.swingTo(striker, lerp(-1.5, 2.1, ease(clamp((t - HIT) / 0.22, 0, 1))));
    if (p.path) {
      const k = b.shot?.aerial || b.runsBat === 6 ? q : ease(q);
      this.ball.position.copy(p.path.getPoint(clamp(k, 0, 1)));
      if (this.trail) this.trail.material.uniforms.head!.value = k;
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
    if (this.trail) this.trail.material.uniforms.alpha!.value = clamp(3.2 - t, 0, 1);
    if (t > HIT + p.flight + 0.35) {
      if (!p.done) { p.done = true; if (p.chaser) p.chaser.goal = p.chaser.home.clone(); }
      const next = this.queue.shift();
      if (next) return this.begin(next, p.speed);
      if (t > 3.3) { this.ball.visible = this.ballShadow.visible = false; }
    }
  }
  private shadowBall() {
    // Drawn large so it can be seen from the stand, and near its real size close up.
    const b = this.ball.position, near = clamp(b.distanceTo(this.cam.position) / 80, 0.4, 1);
    this.ball.scale.setScalar(near);
    this.ballShadow.position.set(b.x, 0.1, b.z);
    const h = clamp(1 - b.y / 40, 0.2, 1);
    this.ballShadow.scale.setScalar((2 - h) * near);
    (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = 0.38 * h;
  }
  private smash(from: number, dir: number) {
    for (let i = from; i < from + 3; i++) { const s = this.stumps[i]!; s.v.set((Math.random() - 0.5) * 7, 7 + Math.random() * 5, -dir * (5 + Math.random() * 6)); s.spin = 6 + Math.random() * 8; }
  }
  /** The last big moment, for anyone who wants to make more of it. */
  blank = false; // the front page puts its own word in front of the big screens
  said: { word: string; colour: string; at: number } | null = null;
  private sign(text: string, colour: string) { this.said = { word: text, colour, at: performance.now() }; this.drawBoard(text, colour); this.drawScreen(this.blank ? ' ' : text, colour); this.board.until = performance.now() + 2200; }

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
      if (f.bat && !f.run) {
        // Between balls the bat comes back to rest. Both hands stay on it: each arm points at its own place on the handle.
        if (!this.net && (!this.play || this.play.done)) f.bat.rotation.z *= Math.exp(-dt * 6);
        f.arms.forEach((arm, i) => {
          const way = V(0, (i === 1) === this.leftHanded ? -0.05 : -0.32, 0).applyEuler(f.bat!.rotation).add(f.bat!.position).sub(arm.position), len = way.length();
          arm.quaternion.setFromUnitVectors(DOWN, way.divideScalar(len));
          arm.scale.y = Math.min(1.2, len / 1.28);
        });
        f.root.position.copy(f.at);
        continue;
      }
      if (f.bat) f.arms.forEach((arm, i) => { arm.scale.y = 1; arm.rotation.y = 0; arm.rotation.z = i ? 0.2 : -0.2; });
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
    this.drawFeet();
    const tall = this.aspect < 1.05, p = this.play;
    this.cam.fov = tall ? lerp(56, 44, clamp((this.aspect - 0.6) / 0.45, 0, 1)) : lerp(33, 26, clamp((this.aspect - 1.3) / 1.2, 0, 1));
    let pos: THREE.Vector3, look: THREE.Vector3;
    if (this.director) {
      const s = this.director.shot(dt, time, tall);
      pos = s.pos;
      look = s.look;
      this.cam.fov = s.fov;
      if (p?.path && p.t > 0.4 && s.follow) this.chase = lerp(this.chase, s.follow * (1 - smooth(clamp((p.t - 0.4 - p.flight - 0.5) / 0.7, 0, 1))), 1 - Math.exp(-dt * 6));
      else this.chase *= Math.exp(-dt * 4);
      if (this.chase > 0.002) look.lerp(this.ball.position, this.chase);
      this.pos.copy(pos);
      this.look.copy(look);
    } else if (this.pose) {
      this.orbit.a = lerp(this.orbit.a, this.orbit.goal, 1 - Math.exp(-dt * 5));
      const o = this.pose, a = this.orbit.a + (this.still ? 0 : Math.sin(time * 0.15) * 0.04), c = Math.cos(a), s = Math.sin(a);
      // A tall screen sees a narrow slice, so stand further back.
      const k = tall ? 1.18 : 1;
      look = V(...o.look);
      pos = V(...o.pos).sub(look).multiplyScalar(k);
      pos.set(pos.x * c + pos.z * s, pos.y, pos.z * c - pos.x * s).add(look);
      this.cam.fov = o.fov * (tall ? 1.25 : 1);
      if (p?.path && p.t > 0.4 && o.follow) look.lerp(this.ball.position, o.follow * (1 - smooth(clamp((p.t - 0.4 - p.flight - 0.5) / 0.7, 0, 1))));
    } else if (this.facing) {
      // Over the batter's shoulder, so the bowler, the ball and your own bat are all in view.
      pos = V(1.7, 4.7, BAT_Z - 7.2);
      look = V(-0.35, tall ? 2.3 : 1.1, 4);
      // Nobody runs across in front of the fan.
      for (const f of this.fielders) f.root.visible = f.at.distanceTo(this.cam.position) > 13;
      this.cam.fov = tall ? 50 : 38;
      if (p?.path && p.t > 0.4) look.lerp(this.ball.position, 0.7 * (1 - smooth(clamp((p.t - 0.4 - p.flight - 0.3) / 0.6, 0, 1))));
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
      look = V(0, tall ? 10 : 9.2, -14);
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
    this.sight.visible = this.cam.position.z < 73;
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
    this.sky.uniforms.sunTint!.value = mix(a.sun, b.sun);
    this.sun.color = mix(a.sun, b.sun);
    this.sun.intensity = lerp(a.sunI, b.sunI, k);
    this.amb.color = mix(a.amb, b.amb);
    this.amb.intensity = lerp(a.ambI, b.ambI, k);
    (this.scene.fog as THREE.Fog).color = mix(a.haze, b.haze);
    this.sun.position.set(lerp(-62, 26, t), lerp(a.y, b.y, k), lerp(20, 34, t)).normalize();
    this.sky.uniforms.sunDir!.value.set(-0.62, lerp(0.5, 0.12, clamp(t / 0.6, 0, 1)), -0.8).normalize();
    this.sun.position.multiplyScalar(130);
    const lamp = lerp(a.lamp, b.lamp, k);
    this.lamps.forEach((l) => {
      if (l instanceof THREE.Sprite) { l.material.opacity = lamp * 0.9; l.visible = lamp > 0.02; } else (((l as THREE.InstancedMesh).material as THREE.MeshBasicMaterial).color.setScalar(0.72 + lamp * 0.28));
    });
    const dark = clamp((t - 0.62) / 0.18, 0, 1), base = dark > 0.5 ? `#${new THREE.Color(this.night.trim).getHexString()}` : '#0f2440';
    this.concrete.color.set(0x5b6b82).lerp(new THREE.Color(this.night.trim).multiplyScalar(1.6), dark);
    this.city.color.setScalar(lerp(1, 0.32, dark));
    this.lampRing.opacity = lamp * 0.85;
    this.beams.forEach((m) => { m.opacity = lamp * 0.1; });
    this.rim.value = lerp(0.28, 0.75, dark);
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
    if (this.easy && !this.play && (this.odd = !this.odd)) return;
    this.step(this.last ? Math.min(0.05, (now - this.last) / 1000) : 0.016);
    this.last = now;
    this.paint();
    this.adapt(now);
  }
  paint() { if (this.director?.draw) this.director.draw(this.renderer, this.scene, this.cam); else this.renderer.render(this.scene, this.cam); }
  /** A slow phone gets fewer pixels, then no shadows, then a thinner crowd, rather than a stutter. */
  private adapt(now: number) {
    if (this.easy) { this.frames = this.since = 0; return; }
    if (++this.frames < 45) return;
    const ms = (now - this.since) / this.frames;
    if (this.since && ms > 30 && this.quality > 0) {
      this.quality--;
      if (this.quality === 2) { this.renderer.setPixelRatio(1); this.size = ''; } else if (this.quality === 1) this.sun.castShadow = false; else this.crowd.count = Math.round(Math.min(this.crowd.count, this.seats * 0.45));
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
    this.board.tex.offset.x -= dt * 0.012;
    this.ribbon.tex.offset.x -= dt * (0.05 + this.hype * 0.9);
    if (this.board.until && performance.now() > this.board.until) { this.board.until = 0; this.drawBoard(this.board.base, this.board.baseColour); this.drawScreen(); }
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
