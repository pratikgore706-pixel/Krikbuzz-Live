/** The camera's own part of the picture: a soft background, a glow round bright lights, the glass over it all and the final grade. */
import * as THREE from 'three';

const FLAT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ vertexShader: FLAT, fragmentShader: `varying vec2 vUv;\n${fragmentShader}`, uniforms, depthTest: false, depthWrite: false, ...extra });
const STEPS = 5;

export class Lens {
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private flat = new THREE.Camera();
  private w = 0; private h = 0;
  private far!: THREE.WebGLRenderTarget; private main!: THREE.WebGLRenderTarget; private over!: THREE.WebGLRenderTarget; private glow: THREE.WebGLRenderTarget[] = [];
  private back = pass(/* glsl */ `uniform sampler2D uPic; uniform vec2 uPx, uStreak; uniform float uBlur, uDim;
// A lens out of focus turns every light into a disc. Samples run round a spiral that fills one.
void main(){ vec3 s = vec3(0.); float n = 0., l = max(0., log2(max(uBlur, .001) * .34)); float a0 = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * .5;
  for (int i = 0; i < TAPS; i++) { float k = (float(i) + .5) / float(TAPS), r = sqrt(k), a = float(i) * 2.39996 + a0; vec2 d = vec2(cos(a), sin(a)) * r * uBlur * uPx + uStreak * (k * 2. - 1.); vec3 c = min(textureLod(uPic, vUv + d, l).rgb, vec3(14.)); float w = .82 + .18 * r; s += c * w; n += w; }
  gl_FragColor = vec4(s / n * uDim, 1.); }`, { uPic: { value: null }, uPx: { value: new THREE.Vector2() }, uStreak: { value: new THREE.Vector2() }, uBlur: { value: 0 }, uDim: { value: 1 } }, { defines: { TAPS: 40 } });
  private copy = pass('uniform sampler2D uPic; void main(){ gl_FragColor = textureLod(uPic, vUv, 0.); }', { uPic: { value: null } });
  private down = pass(/* glsl */ `uniform sampler2D uPic; uniform vec2 uPx; uniform float uFirst;
vec3 g(vec2 o){ vec3 c = textureLod(uPic, vUv + o * uPx, 0.).rgb; if (uFirst > .5) { float b = max(c.r, max(c.g, c.b)); c = min(c, vec3(24.)) * smoothstep(.75, 2.2, b); } return c; }
void main(){ gl_FragColor = vec4(g(vec2(0.)) * .25 + (g(vec2(1.)) + g(vec2(-1.)) + g(vec2(1., -1.)) + g(vec2(-1., 1.))) * .1875, 1.); }`, { uPic: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  private up = pass(/* glsl */ `uniform sampler2D uPic; uniform vec2 uPx; uniform float uK;
void main(){ vec3 s = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture2D(uPic, vUv + vec2(x, y) * uPx).rgb * (2. - abs(float(x))) * (2. - abs(float(y))); gl_FragColor = vec4(s / 16. * uK, 1.); }`, { uPic: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  readonly grade = pass(/* glsl */ `uniform sampler2D uPic, uGlow; uniform vec2 uSize, uFrom; uniform float uTime, uRush, uShock, uGain, uFlash, uExpose;
vec3 aces(vec3 v){ v = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * v; vec3 a = v * (v + .0245786) - .000090537, b = v * (.983729 * v + .432951) + .238081; return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * (a / b), 0., 1.); }
void main(){ vec2 uv = vUv, asp = vec2(uSize.x / uSize.y, 1.), d = (uv - uFrom) * asp; float r = length(d);
  // The knock of bat on ball runs outwards as a ring that bends the picture.
  if (uShock > 0. && uShock < 1.4) { float k = r - uShock; uv -= normalize(d + 1e-5) / asp * exp(-k * k * 260.) * .035 * (1. - uShock / 1.4); }
  vec2 c = uv - .5; float off = dot(c, c); vec3 s = vec3(0.);
  if (uRush > .002) { float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); for (int i = 0; i < 10; i++) { vec2 q = uv - (uv - uFrom) * uRush * (float(i) + j) / 10.; s += vec3(texture2D(uPic, q + c * off * .008).r, texture2D(uPic, q).g, texture2D(uPic, q - c * off * .008).b); } s *= .1; }
  else s = vec3(texture2D(uPic, uv + c * off * .007).r, texture2D(uPic, uv).g, texture2D(uPic, uv - c * off * .007).b);
  s += texture2D(uGlow, uv).rgb * .085;
  s *= uExpose * (1. - off * 1.05); s += uFlash * vec3(.8, .9, 1.);
  s = aces(s * 1.25);
  s = mix(s, s * vec3(.93, 1., 1.07), (1. - smoothstep(0., .4, dot(s, vec3(.33)))) * .7);
  s = pow(s, vec3(1. / 2.2));
  float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime * 7.) * 91., vec2(12.9898, 78.233))) * 43758.5453) - .5; s += g * .028 * (1. - .6 * s.g);
  gl_FragColor = vec4(s * uGain, 1.); }`, { uPic: { value: null }, uGlow: { value: null }, uSize: { value: new THREE.Vector2() }, uFrom: { value: new THREE.Vector2(0.5, 0.5) }, uTime: { value: 0 }, uRush: { value: 0 }, uShock: { value: -1 }, uGain: { value: 1 }, uFlash: { value: 0 }, uExpose: { value: 1 } });

  /** Blur is in thousandths of the picture's height. */
  /** Share of the screen's own dots that are really drawn. */
  scale = 1;
  blur = 0; dim = 1; streak = new THREE.Vector2();
  constructor(private lite: boolean) { this.back.defines.TAPS = lite ? 24 : 40; this.quad.frustumCulled = false; }

  private size(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.free();
    this.w = w; this.h = h;
    const hdr = { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true };
    this.far = new THREE.WebGLRenderTarget(w, h, { ...hdr, samples: this.lite ? 0 : 4 });
    this.main = new THREE.WebGLRenderTarget(w, h, { ...hdr, samples: this.lite ? 2 : 4 });
    this.over = new THREE.WebGLRenderTarget(w, h, { ...hdr, generateMipmaps: false, minFilter: THREE.LinearFilter, samples: this.lite ? 2 : 4 });
    this.glow = Array.from({ length: STEPS }, (_, i) => new THREE.WebGLRenderTarget(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)), { type: THREE.HalfFloatType, depthBuffer: false }));
  }
  private run(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; r.setRenderTarget(to); r.render(this.quad, this.flat); }

  /** far: the stadium. near: the ball and what it touches. glass: drawn last, and it looks through at everything before it. */
  shoot(r: THREE.WebGLRenderer, far: [THREE.Scene, THREE.Camera], near: [THREE.Scene, THREE.Camera] | null, glass: [THREE.Scene, THREE.Camera, (pic: THREE.Texture, w: number, h: number) => void] | null) {
    const s = r.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(this.scale).round();
    this.size(s.x, s.y);
    const auto = r.autoClear;
    // A blurred stadium needs far fewer dots.
    const soft = this.blur > 9 ? 0.4 : this.blur > 3 ? 0.62 : 1;
    this.far.viewport.set(0, 0, Math.round(s.x * soft), Math.round(s.y * soft));
    if (soft < 1) { this.small ??= []; let t = this.small.find((q) => q.width === Math.round(s.x * soft)); if (!t) { t = new THREE.WebGLRenderTarget(Math.round(s.x * soft), Math.round(s.y * soft), { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }); this.small.push(t); } r.setRenderTarget(t); r.clear(); r.render(...far); this.back.uniforms.uPic!.value = t.texture; this.pad = t.height; }
    else { this.far.viewport.set(0, 0, s.x, s.y); r.setRenderTarget(this.far); r.clear(); r.render(...far); this.back.uniforms.uPic!.value = this.far.texture; this.pad = s.y; }
    r.autoClear = false;
    const u = this.back.uniforms, px = (this.blur / 1000) * this.pad;
    u.uBlur!.value = px; u.uPx!.value.set((s.y / s.x) / this.pad, 1 / this.pad); u.uStreak!.value.copy(this.streak); u.uDim!.value = this.dim;
    r.setRenderTarget(this.main); r.clear();
    this.quad.material = this.back; r.render(this.quad, this.flat);
    if (near) r.render(...near);
    let last = this.main;
    if (glass) {
      glass[2](this.main.texture, s.x, s.y);
      this.copy.uniforms.uPic!.value = this.main.texture;
      r.setRenderTarget(this.over); r.clear();
      this.quad.material = this.copy; r.render(this.quad, this.flat);
      r.render(glass[0], glass[1]);
      last = this.over;
    }
    let from = last as THREE.WebGLRenderTarget;
    this.glow.forEach((t, i) => { const d = this.down.uniforms; d.uPic!.value = from.texture; d.uPx!.value.set(1 / from.width, 1 / from.height); d.uFirst!.value = i ? 0 : 1; r.setRenderTarget(t); r.clear(); this.run(r, this.down, t); from = t; });
    for (let i = STEPS - 1; i > 0; i--) { const d = this.up.uniforms, a = this.glow[i]!; d.uPic!.value = a.texture; d.uPx!.value.set(1 / a.width, 1 / a.height); d.uK!.value = 1.15; this.run(r, this.up, this.glow[i - 1]!); }
    const g = this.grade.uniforms;
    g.uPic!.value = last.texture; g.uGlow!.value = this.glow[0]!.texture; g.uSize!.value.set(s.x, s.y);
    r.setRenderTarget(null); r.clear();
    this.run(r, this.grade, null);
    r.autoClear = auto;
  }
  private small: THREE.WebGLRenderTarget[] | null = null;
  private pad = 1;
  private free() { if (!this.w) return; for (const t of [this.far, this.main, this.over, ...this.glow, ...(this.small ?? [])]) t.dispose(); this.small = null; }
  dispose() { this.free(); this.quad.geometry.dispose(); for (const m of [this.back, this.copy, this.down, this.up, this.grade]) m.dispose(); }
}
