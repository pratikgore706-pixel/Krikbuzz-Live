/** One ball, start to finish, in very slow motion. The page's scroll is the clock: `u` runs from 0, a ball in the dark, to 1, broken glass
 *  hanging in the air. Every part of the picture is worked out from `u`, so scrolling up runs it all backwards. */
import * as THREE from 'three';
import type { Director, Ground } from '../scene';
import { CricketBall } from './ball';
import { Glass } from './glass';
import { Lens } from './lens';
import { lamps } from './light';
import { Bat, Clay, Dust, shade } from './props';

type N3 = [number, number, number];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** 0 before a, 1 after b, and easy at both ends. */
const ease = (u: number, a: number, b: number) => { const t = clamp((u - a) / (b - a)); return t * t * (3 - 2 * t); };
const LAMPS = [2.35, -2.35, 1.12, -1.12].map((a) => V(Math.sin(a) * 128, 78, Math.cos(a) * 128));

/** A smooth line through a list of moments that never swings past them. */
function track(keys: [number, ...number[]][]) {
  const n = keys.length, w = keys[0]!.length - 1, slope = (i: number, c: number) => (keys[i + 1]![c]! - keys[i]![c]!) / (keys[i + 1]![0] - keys[i]![0]);
  const m = keys.map((_, i) => Array.from({ length: w }, (_, q) => { const c = q + 1; if (!i || i === n - 1) return 0; const a = slope(i - 1, c), b = slope(i, c); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); }));
  const out = new Array<number>(w);
  return (u: number) => {
    const i = u <= keys[0]![0] ? 0 : Math.min(n - 2, Math.max(0, keys.findIndex((k) => k[0] > u) - 1 < 0 ? n - 2 : keys.findIndex((k) => k[0] > u) - 1));
    const a = keys[i]!, b = keys[i + 1]!, h = b[0] - a[0], t = clamp((u - a[0]) / h), t2 = t * t, t3 = t2 * t;
    for (let c = 0; c < w; c++) out[c] = (2 * t3 - 3 * t2 + 1) * a[c + 1]! + (t3 - 2 * t2 + t) * h * m[i]![c]! + (3 * t2 - 2 * t3) * b[c + 1]! + (t3 - t2) * h * m[i + 1]![c]!;
    return out;
  };
}

/** One huge word standing in the air behind the ball, so the ball passes in front of it. */
class Word {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private pic = document.createElement('canvas');
  private tex = new THREE.CanvasTexture(this.pic);
  private wide = 1;
  constructor(public from: number, public to: number) {
    this.tex.anisotropy = 8;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uPic: { value: this.tex }, uIn: { value: 0 }, uLight: { value: 1 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vUv; uniform sampler2D uPic; uniform float uIn, uLight; void main(){ vec4 t = texture2D(uPic, vUv); gl_FragColor = vec4(vec3(.95, .93, .9) * t.r * uLight * (.76 + .24 * vUv.y), t.a * uIn); }' }));
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
  }
  /** `under` is a small line below the word, for the one word that comes from the live match. */
  write(text: string, under = '', small = 66) {
    const c = this.pic, font = "790 expanded 400px 'Anek Latin Variable', sans-serif", x = c.getContext('2d')!;
    const set = () => { x.font = font; (x as any).fontStretch = 'expanded'; (x as any).letterSpacing = '-18px'; };
    set();
    const w = Math.ceil(x.measureText(text).width) + 40;
    if (c.width !== w) { this.tex.dispose(); c.width = w; c.height = 520; }
    set();
    x.clearRect(0, 0, c.width, c.height);
    x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
    x.fillText(text, 20, 318);
    if (under) { x.font = `640 ${small}px 'Anek Latin Variable', sans-serif`; (x as any).fontStretch = 'normal'; (x as any).letterSpacing = '0px'; x.textAlign = 'right'; x.shadowColor = '#000'; x.shadowBlur = small * 0.45; for (let i = 0; i < 3; i++) x.fillText(under, w - 30, 372 + small); x.shadowBlur = 0; x.textAlign = 'left'; }
    this.tex.needsUpdate = true;
    this.wide = c.width / c.height;
  }
  /** x and y are places on the screen from -1 to 1; `share` is how much of the width the word may fill. */
  place(u: number, cam: THREE.PerspectiveCamera, back: number, x: number, y: number, share: number) {
    const k = clamp((u - this.from) / (this.to - this.from)), show = Math.min(ease(k, 0, 0.16), 1 - ease(k, 0.84, 1));
    this.mesh.visible = show > 0.002;
    if (!this.mesh.visible) return;
    const d = back * (1.16 - 0.16 * k), h = 2 * d * Math.tan((cam.fov * Math.PI) / 360), w = Math.min(h * cam.aspect * share, h * 0.66 * this.wide);
    this.mesh.position.set(x * h * cam.aspect * 0.5, y * h * 0.5, -d).applyMatrix4(cam.matrixWorld);
    this.mesh.quaternion.copy(cam.quaternion);
    this.mesh.scale.set(w, w / this.wide, 1);
    this.mesh.material.uniforms.uIn!.value = show;
  }
}

/** The moments the picture hangs on. */
export const AT = { bounce: 0.385, bat: 0.525, glass: 0.8, still: 0.93 };

interface Path { eye: ReturnType<typeof track>; look: ReturnType<typeof track>; ball: ReturnType<typeof track>; fov: ReturnType<typeof track>; stand: ReturnType<typeof track> }
/** Where the camera stands and what it looks at, in ball widths, then where the ball is, then the camera's place in the real stadium. */
const paths = (tall: boolean): Path => {
  const w = (a: N3, b: N3) => (tall ? b : a);
  return {
    eye: track([[0, ...w([0.4, 0.55, 2.8], [0.35, 0.75, 3.5])], [0.1, ...w([-0.7, 0.5, 3.2], [-0.5, 0.6, 4.2])], [0.25, ...w([-2.5, -0.75, 5.2], [-1.9, -0.7, 6.6])], [0.33, ...w([-0.5, 0.35, 6.4], [-0.2, 0.7, 8.2])], [AT.bounce, ...w([2.2, 0.75, 5.6], [1.5, 1.2, 7.2])], [0.46, ...w([4.6, 0.9, 6.2], [2.9, 1.4, 8.4])], [AT.bat, ...w([5.4, 0.25, 5], [3.6, 0.8, 7.6])], [0.58, ...w([4.4, -1.4, 6.6], [2.4, -1.4, 9])], [0.66, ...w([-1.6, 4.6, 7.2], [-0.8, 6, 9.4])], [0.73, ...w([0, 2.2, 13], [0, 3, 17])], [AT.glass, 0, 0, 5.4], [1, 0, 0, 5.4]]),
    look: track([[0, ...w([-0.86, 0.04, 0], [0, -0.42, 0])], [0.1, ...w([-0.6, 0, 0], [0, -0.35, 0])], [0.25, ...w([-0.55, 0.55, 0], [0, 0.5, 0])], [0.33, ...w([0.5, 0.45, 0], [0, 0.3, 0])], [AT.bounce, ...w([0.9, 0.3, -0.6], [0.1, 0.3, 0])], [0.46, ...w([-0.5, 0.45, -0.8], [0, 0.6, 0])], [AT.bat, ...w([-1, 0.5, -0.8], [-0.1, 0.8, 0])], [0.58, ...w([-1.1, 0.7, 0], [0, 0.9, 0])], [0.66, ...w([0.9, -0.2, 0], [0.1, -0.4, 0])], [0.73, 0, 0, 0], [AT.glass, 0, 0, 0], [1, 0, 0, 0]]),
    ball: track([[0, 0, 0, 0], [0.66, 0, 0, 0], [0.73, ...w([1.2, 1.3, -13], [0.2, 1.6, -18])], [0.765, ...w([1.3, 1.1, -10], [0.1, 1.7, -14])], [AT.glass, ...w([1.02, 0.12, 0.15], [0.02, 0.72, 0])], [AT.glass + 0.016, ...w([1.03, 0.13, 0.2], [0.02, 0.73, 0.05])], [0.86, ...w([1.12, 0.2, 0.55], [0.03, 0.84, 0.3])], [1, ...w([1.2, 0.24, 0.62], [0.03, 0.92, 0.34])]]),
    fov: track([[0, ...(tall ? [40] : [31])], [0.25, tall ? 46 : 36], [0.46, tall ? 44 : 34], [AT.bat, tall ? 42 : 32], [0.66, tall ? 50 : 42], [AT.glass, tall ? 46 : 34], [1, tall ? 46 : 34]] as [number, number][]),
    stand: track([[0, 0, 2.2, 8.4], [0.25, 0, 1.8, 7.6], [0.33, 0.3, 1.6, 6], [AT.bounce, 0.6, 1.3, 1], [0.46, 1.2, 1.2, -4], [AT.bat, 1.5, 1.2, -6.5], [0.58, 1.6, 2.4, -4], [0.66, 2, 46, 30], [0.73, 0, 58, 96], [AT.glass, 0, 56, 104], [1, 0, 55, 100]]),
  };
};

export class Film implements Director {
  /** Where the scroll is, and where the film has got to. */
  want = 0; u = 0;
  still = false;
  /** Tells the page where the ball is and how the film is going, for its words. */
  onFrame: ((u: number) => void) | null = null;
  /** The first picture is up; and, at any time, this device cannot keep up at all. */
  onFirst: (() => void) | null = null;
  onSlow: (() => void) | null = null;
  private near = new THREE.Scene();
  private front = new THREE.Scene();
  /** Holds the ball, and is squashed when something hits it. */
  private squash = new THREE.Group();
  private cam = new THREE.PerspectiveCamera(30, 1, 0.05, 400);
  private pane = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  private ball!: CricketBall; private clay = new Clay(); private bat = new Bat(); private glass!: Glass; private lens: Lens;
  private bounce: Dust; private knock: Dust; private flecks: Dust; private haze: Dust;
  private paths = [paths(false), paths(true)] as const;
  private time = 0; private tall = false; private point = new THREE.Vector2(); private finger = V(); private held = 0; private power = [0, 0, 0, 0];
  private ready = false;
  private words = [new Word(0.145, 0.29), new Word(0.32, 0.47), new Word(0.51, 0.605), new Word(0.635, 0.745)] as const;

  constructor(private ground: Ground, private lite: boolean) {
    this.lens = new Lens(lite);
    if (lite) this.lens.scale = 0.85;
    const k = lite ? 0.45 : 1;
    this.bounce = new Dust({ grains: 3000 * k, puffs: 260 * k, tint: '#b98d60', way: [0, 0.75, -0.25], spread: 0.9, speed: 4.2, fall: 2.6, big: 1.15 });
    this.knock = new Dust({ grains: 1500 * k, puffs: 120 * k, tint: '#d2ab80', way: [0, 0.2, 0.5], spread: 1, speed: 4.6, fall: 0.9, big: 0.85 });
    this.flecks = new Dust({ grains: 420 * k, puffs: 1, tint: '#a3231c', way: [0, 0.3, 0.6], spread: 1, speed: 5.5, fall: 1.4, big: 0.1 });
    this.haze = new Dust({ grains: 420 * k, puffs: 0, tint: '#d9dde6', way: [0, 0, 0], spread: 1.6, speed: 7, fall: 0, big: 1 });
    this.near.add(this.clay.mesh, this.bat.root, this.bounce.root, this.knock.root, this.flecks.root, this.haze.root);
    this.words.forEach((w, i) => { w.write(['Lights.', 'Flat out.', 'Timed.', 'Gone.'][i]!); this.near.add(w.mesh); });
  }
  /** The second word is how fast the newest real ball came down. */
  speed(text: string) { this.next = text; }
  private next = '';
  private lift = 0;
  private begin(r: THREE.WebGLRenderer) {
    this.ready = true;
    this.ball = new CricketBall(r, this.lite);
    this.squash.add(this.ball.root);
    this.near.add(this.squash);
    this.glass = new Glass(4.2, this.lite ? 260 : 620);
    this.front.add(this.glass.root);
    this.ground.setLight(1, true);
    this.ground.clearField();
    // Phones work out fewer layers of fine detail, which nobody sees at that size.
    if (this.lite) this.near.traverse((o) => { const m = (o as THREE.Mesh).material; if (m instanceof THREE.ShaderMaterial) m.defines = { ...m.defines, LITE: '' }; });
    // Draw everything once, very small, so nothing has to be prepared in the middle of a scroll.
    const tiny = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
    this.near.traverse((o) => { o.visible = true; });
    this.glass.u.uCrack.value = 9;
    r.setRenderTarget(tiny);
    r.render(this.near, this.cam);
    r.render(this.front, this.pane);
    r.setRenderTarget(null);
    tiny.dispose();
  }
  pointer(x: number, y: number, held: boolean) { this.point.set(x, y); this.held = held ? 1 : 0.75; }

  shot(dt: number, time: number, tall: boolean) {
    this.time = time;
    this.tall = tall;
    this.u = this.still ? this.want : lerp(this.u, this.want, 1 - Math.exp(-dt * 7));
    if (Math.abs(this.u - this.want) < 1e-5) this.u = this.want;
    const u = this.u, p = this.paths[tall ? 1 : 0], aspect = this.ground.shape, c = this.cam;
    c.aspect = aspect;
    // Between a phone and a computer, a narrow window needs a wider lens.
    c.fov = p.fov(u)[0]! * (tall ? clamp(0.56 / aspect, 0.86, 1.18) : clamp(1.7 / aspect, 0.94, 1.22));
    const e = p.eye(u), drift = this.still ? 0 : 1, calm = ease(u, 0.72, 0.8);
    c.position.set(e[0]! + Math.sin(time * 0.23) * 0.05 * drift, e[1]! + Math.sin(time * 0.31) * 0.035 * drift, e[2]!);
    // The pointer leans the camera a little, and once time stands still the camera swings slowly round what hangs there.
    c.position.x += this.point.x * lerp(0.12, 0.42, calm) * drift;
    c.position.y += this.point.y * lerp(0.08, 0.26, calm) * drift;
    // A short phone has less room above the words, so the ball hangs a little further away and higher.
    const short = tall ? clamp((aspect - 0.47) / 0.11) * ease(u, 0.74, 0.8) : 0;
    c.position.z += short * 1.5;
    this.lift = short * 0.5;
    const l = p.look(u), look = V(l[0], l[1], l[2]);
    c.lookAt(look);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    // The stadium is seen by a camera facing the same way, from its own place, tipped down once it is high up.
    const s = p.stand(u), pos = V(s[0], s[1], s[2]), dir = look.sub(c.position).normalize(), dip = ease(u, 0.6, 0.67) * 0.24 - ease(u, 0.67, 0.75) * 0.09;
    pos.x += this.point.x * calm * 5 * drift;
    dir.y -= dip;
    LAMPS.forEach((q, i) => lamps.uLampDir.value[i]!.copy(q).sub(pos).normalize());
    return { pos, look: pos.clone().addScaledVector(dir, 60), fov: c.fov, follow: 0 };
  }

  draw(r: THREE.WebGLRenderer, stadium: THREE.Scene, far: THREE.PerspectiveCamera) {
    if (!this.ready) this.begin(r);
    const u = this.u, p = this.paths[this.tall ? 1 : 0], px = r.getDrawingBufferSize(new THREE.Vector2()).y, t = this.time, b = this.ball.root, L = this.lens, g = L.grade.uniforms;
    // Floodlights. Each one catches with a flicker, one after another.
    const on = [0.12, 0.16, 0.2, 0.235];
    this.power = on.map((a, i) => { const k = clamp((u - a) / 0.03); return k <= 0 ? 0 : k < 1 ? (Math.sin(k * 23 + i) > 0.1 ? 0.25 + k * 1.15 : 0.06) : 1 + 0.35 * Math.exp(-(u - a - 0.03) * 60); });
    // The two towers behind the ball do most of the work, so it stands out against the dark.
    lamps.uLamp.value = this.power.map((x, i) => x * lerp([1.15, 0.95, 0.3, 0.22][i]!, [1, 1, 0.95, 0.5][i]!, ease(u, 0.8, 0.9)));
    const lit = this.power.reduce((n, x) => n + x, 0) / 4;
    // Before the lights there is one cold edge that travels round the ball.
    const w = -1.05 - ease(u, 0, 0.16) * 1.5;
    lamps.uRimDir.value.set(Math.sin(w), lerp(0.95, 0.5, ease(u, 0, 0.16)), Math.cos(w)).normalize();
    lamps.uRim.value = lerp(1.02, 0.16, lit);
    // High in the air every tower is on it, and it burns against the dark stands.
    const high = ease(u, 0.6, 0.68) * (1 - ease(u, 0.785, 0.8));
    if (high) { lamps.uRimDir.value.lerp(V(-0.45, 0.85, 0.25), high).normalize(); lamps.uRim.value += high * 1.15; }
    // At the end the light of your own room falls on the ball, because it has come through to your side.
    const mine = ease(u, 0.8, 0.88);
    if (mine) { lamps.uRimDir.value.lerp(V(-0.62, 0.62, 0.62), mine).normalize(); lamps.uRim.value += mine * 0.85; }
    this.ground.setPower(this.power);

    const at = p.ball(u);
    at[1]! += this.lift;
    this.squash.position.set(at[0]!, at[1]!, at[2]!);
    // Spin: a slow turn in the dark, the seam upright in flight, a wild tumble off the bat.
    const spin = -u * 2.2 - ease(u, 0.24, 0.36) * 3 - Math.max(0, u - 0.36) * 26 + Math.max(0, u - AT.bat) * 60 * (1 - 0.0) - Math.max(0, u - AT.glass) * 33.5;
    const lean = ease(u, 0.2, 0.34), tumble = ease(u, AT.bat, 0.66);
    b.quaternion.setFromUnitVectors(V(0, 1, 0), V(0.5, 0.66, 0.36).normalize()).slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2 - 0.14 + tumble * 0.9)), lean).premultiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), spin * lean)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), (0.4 + u * 3 + (this.still ? 0 : t * 0.05)) * (1 - lean)));
    const hit = Math.exp(-(((u - AT.bat) / 0.007) ** 2)), land = Math.exp(-(((u - AT.bounce) / 0.006) ** 2));
    this.squash.scale.set(1 + hit * 0.09, 1 + hit * 0.09 - land * 0.07, 1 - hit * 0.2);
    this.ball.wet.value = 1 - ease(u, 0.2, 0.34) * 0.85 - ease(u, 0.34, 0.4) * 0.15;
    shade.uBall.value.copy(this.squash.position);

    // The ground comes up to meet the ball and drops away after.
    const low = u < AT.bounce ? 1 + 15 * ((AT.bounce - u) / 0.12) ** 1.5 : 1 + 5.4 * Math.sin(clamp((u - AT.bounce) / 0.2) * Math.PI * 0.56), rise = Math.max(0, u - AT.bat - 0.012) * 260;
    const deep = -(0.97 + (low - 1)) - rise * (0.5 + rise * 0.08);
    const run = u < AT.bat ? -(u - AT.bounce) * 110 : -(AT.bat - AT.bounce) * 110 + (u - AT.bat) * 900;
    this.clay.mesh.position.y = deep;
    this.clay.u.uTravel.value = run;
    this.clay.u.uShow.value = ease(u, 0.27, 0.35) * (1 - ease(u, 0.57, 0.62));
    this.clay.u.uMark.value.set(0, 0, u > AT.bounce ? 1 : 0);
    this.clay.mesh.visible = this.clay.u.uShow.value > 0.001;

    // The bat swings through from behind on the arc of two arms nobody sees.
    const q = (u - AT.bat) / 0.1, turn = q < 0 ? -1.5 * (-q) ** 1.25 : 0.35 * (1 - Math.exp(-q * 2));
    this.bat.root.visible = u > 0.42 && u < 0.6;
    const arm = 25, pivot = V(-0.35, arm, -0.8);
    this.bat.root.position.copy(pivot).add(V(0, -Math.cos(turn) * arm, Math.sin(turn) * arm)).add(V(-Math.max(0, -q) * 3, 0, 0));
    // Once struck, the ball is the faster of the two and leaves the bat behind.
    if (q > 0) this.bat.root.position.add(V(q * q * 9, -rise * 0.3 - q * q * 34, -q * 46));
    this.bat.root.rotation.set(-turn, 0.12 - Math.max(0, -q) * 0.3, -0.12);

    // It never changes while someone is reading it.
    if (this.next && (u < 0.3 || u > 0.48)) { this.words[1].write(this.next, 'fastest ball of the live match', this.tall ? 92 : 66); this.next = ''; }
    const gap = this.squash.position.distanceTo(this.cam.position), T = this.tall;
    this.words[0].place(u, this.cam, gap + 1.6, 0, T ? 0.5 : 0.42, T ? 0.9 : 0.62);
    this.words[1].place(u, this.cam, gap + 1.7, T ? 0 : 0.14, T ? 0.44 : 0.4, T ? 0.94 : 0.74);
    this.words[2].place(u, this.cam, gap + 3.4, T ? 0 : -0.16, T ? 0.52 : 0.46, T ? 0.92 : 0.7);
    this.words[3].place(u, this.cam, gap + 1.5, 0, T ? -0.38 : -0.42, T ? 0.92 : 0.7);

    const after = (a: number, k: number) => (u - a) * k;
    this.bounce.root.position.set(0, deep + 0.03, -run);
    this.bounce.set(after(AT.bounce - 0.002, 26), px);
    this.knock.root.position.set(0, -rise * 0.4, -0.7);
    this.knock.set(after(AT.bat - 0.002, 16), px);
    this.flecks.root.position.copy(this.knock.root.position);
    this.flecks.set(after(AT.bat - 0.002, 16), px);
    this.haze.root.position.set(0, -1 - u * 6, 0);
    this.haze.set(u < 0.7 ? 0.9 + (this.still ? 0 : (t % 1000) * 0.004) : 0, px);

    // Focus: the stadium is only light at first and sharpens as the camera leaves the ball.
    L.blur = lerp(lerp(30, 15, ease(u, 0.2, 0.33)), 3.6, ease(u, 0.56, 0.68)) + ease(u, 0.76, AT.glass) * 4;
    L.dim = lerp(0.85, 1, lit);
    const fast = ease(u, 0.3, 0.36) * (1 - ease(u, 0.44, 0.52));
    L.streak.set(0, 0).add(new THREE.Vector2(fast * 0.05, 0));
    g.uTime!.value = this.still ? 0 : t;
    g.uExpose!.value = lerp(1.25, 1, lit);
    const eye = this.squash.position.clone().project(this.cam);
    g.uFrom!.value.set(eye.x * 0.5 + 0.5, eye.y * 0.5 + 0.5);
    g.uRush!.value = ease(u, 0.755, 0.785) * (1 - ease(u, AT.glass - 0.012, AT.glass - 0.002)) * 0.3 + ease(u, 0.6, 0.63) * (1 - ease(u, 0.66, 0.7)) * 0.05;
    g.uShock!.value = u > AT.bat ? (u - AT.bat) * 26 : -1;
    g.uFlash!.value = Math.exp(-(((u - AT.glass - 0.001) / 0.0035) ** 2)) * 0.045 + hit * 0.015;

    const broken = u > AT.glass - 0.003;
    if (broken) {
      const G = this.glass, burst = AT.glass + 0.016, k = clamp((u - burst) / (AT.still - burst));
      this.pane.fov = this.cam.fov; this.pane.aspect = this.cam.aspect;
      this.pane.position.copy(this.cam.position); this.pane.quaternion.copy(this.cam.quaternion);
      this.pane.updateProjectionMatrix(); this.pane.updateMatrixWorld();
      // The sheet stands just in front of the ball, where the screen was.
      G.root.position.set(at[0]!, at[1]!, 1.02);
      G.u.uCrack.value = clamp((u - AT.glass + 0.003) / 0.018) ** 1.5 * 8;
      G.u.uFly.value = 1.25 * (1 - (1 - k) ** 2.6);
      G.u.uTime.value = this.still ? 0 : t;
      G.turn.value.copy(this.pane.matrixWorld);
      const f = V(this.point.x, this.point.y, 0.5).unproject(this.pane).sub(this.pane.position), z = (1.02 - this.pane.position.z) / f.z;
      this.finger.set(this.pane.position.x + f.x * z - at[0]!, this.pane.position.y + f.y * z - at[1]!, this.still ? 0 : this.held);
      G.u.uPush.value.lerp(this.finger, 0.12);
    }
    L.shoot(r, [stadium, far], [this.near, this.cam], broken ? [this.front, this.pane, (pic, w2, h2) => { this.glass.u.uPic.value = pic; this.glass.u.uSize.value.set(w2, h2); }] : null);
    this.onFrame?.(u);
    this.pace();
  }
  private shown = 0; private before = 0; private sum = 0; private count = 0; private stuck = 0;
  /** Fewer dots at once if the film stutters, and an honest stop if it still cannot be shown moving. */
  private pace() {
    const now = performance.now(), ms = now - this.before;
    this.before = now;
    if (++this.shown === 1) this.onFirst?.();
    if (this.still || this.shown < 3) return;
    // Four bad pictures in a row is a verdict. One alone may only be a tab that was away.
    this.stuck = ms > 220 ? this.stuck + 1 : 0;
    if (this.stuck > 3) { this.onSlow?.(); this.onSlow = null; }
    if (ms > 220) return;
    this.sum += ms;
    if (++this.count < 14) return;
    const mean = this.sum / this.count;
    this.sum = this.count = 0;
    if (mean > 85 && this.lens.scale <= 0.5) { this.onSlow?.(); this.onSlow = null; } else if (mean > 24 && this.lens.scale > 0.5) this.lens.scale = Math.max(0.5, this.lens.scale - (mean > 45 ? 0.25 : 0.125));
  }
  dispose() { this.lens.dispose(); if (this.ready) this.ball.dispose(); }
}
