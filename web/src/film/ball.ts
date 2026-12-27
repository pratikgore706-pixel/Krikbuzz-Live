/** A real cricket ball: lacquered red leather, a raised seam sewn with thread, gold lettering half worn away, and dew. */
import * as THREE from 'three';
import { DEW, LEATHER, LIT, bake, lamps } from './light';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ROWS = [0.036, 0.075, 0.113];
/** How far the leather stands out at each angle from the seam. */
const swell = (lat: number) => {
  const a = Math.abs(lat), ridge = 0.026 * (1 - THREE.MathUtils.smoothstep(a, 0.1, 0.17)), join = 0.016 * Math.exp(-((a / 0.012) ** 2));
  return 1 + ridge - join - ROWS.reduce((n, r) => n + 0.005 * Math.exp(-(((a - r) / 0.011) ** 2)), 0);
};

function body(round: number, tall: number) {
  const g = new THREE.BufferGeometry(), pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= tall; j++) {
    // More rings near the seam, where the shape is.
    const t = (j / tall) * 2 - 1, lat = (Math.PI / 2) * (0.3 * t + 0.7 * t ** 3), r = swell(lat);
    for (let i = 0; i <= round; i++) { const a = (i / round) * Math.PI * 2; pos.push(Math.cos(lat) * Math.cos(a) * r, Math.sin(lat) * r, Math.cos(lat) * Math.sin(a) * r); }
  }
  for (let j = 0; j < tall; j++) for (let i = 0; i < round; i++) { const a = j * (round + 1) + i, b = a + round + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // The first and last points of a ring are one place, so they share one direction.
  const n = g.getAttribute('normal');
  for (let j = 0; j <= tall; j++) { const a = j * (round + 1), b = a + round, v = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return g;
}

/** The maker's stamp, pressed into the side in gold. */
function stamp() {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, S = 1024;
  c.width = c.height = S;
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
  x.translate(S / 2, S / 2);
  x.fillStyle = x.strokeStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const round = (text: string, r: number, size: number, from: number, flip = false) => {
    x.font = `800 ${size}px 'Anek Latin Variable', sans-serif`;
    const w = [...text].map((q) => x.measureText(q).width + size * 0.09), all = w.reduce((a, b) => a + b, 0) / r;
    let a = from - (flip ? -all / 2 : all / 2);
    [...text].forEach((q, i) => { const half = w[i]! / r / 2; a += flip ? -half : half; x.save(); x.rotate(a); x.translate(0, flip ? r : -r); x.fillText(q, 0, 0); x.restore(); a += flip ? -half : half; });
  };
  round('KRIKBUZZ LIVE', 330, 104, 0);
  round('HAND STITCHED', 338, 62, 0, true);
  x.lineWidth = 7; for (const r of [420, 236]) { x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); }
  x.font = "800 176px 'Anek Latin Variable', sans-serif"; x.fillText('20', 0, -22);
  x.font = "700 58px 'Anek Latin Variable', sans-serif"; x.fillText('OVERS', 0, 92);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

const VERT = /* glsl */ `varying vec3 vO, vP, vN, vNo;
void main(){ vO = position; vNo = normal; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
const LEATHERED = /* glsl */ `varying vec3 vO, vP, vN, vNo; uniform sampler2D uGrain, uDew, uStamp; uniform float uWet; uniform mat4 modelMatrix;
${LIT}
vec3 slope(sampler2D t, vec3 p, vec3 w, float s){
  vec2 a = texture2D(t, p.zy * s).xy - .5, b = texture2D(t, p.xz * s + .37).xy - .5, c = texture2D(t, p.xy * s + .71).xy - .5;
  return vec3(0., a.y, a.x) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(c.x, c.y, 0.) * w.z;
}
void main(){
  vec3 o = normalize(vO), n = normalize(vNo), V = normalize(cameraPosition - vP);
  vec3 w = pow(abs(o), vec3(6.)); w /= w.x + w.y + w.z;
  float seam = abs(asin(clamp(o.y, -1., 1.)));
  // Wear: one side is kept shiny for swing, the other is left to roughen.
  float worn = fbm(o * 3.1 + 2.), fine = fbm(o * 13. + 5.), side = smoothstep(-.35, .45, -o.y);
  float scuff = smoothstep(.6, .86, worn + (fine - .5) * .7 + side * .12) * (.35 + .65 * smoothstep(.35, .65, noise3(o * 38.)));
  float scratch = smoothstep(.71, .77, noise3(vec3(o.x * 6. + o.z * 3., o.y * 70., o.z * 6.) + fine)) * .28 * side * smoothstep(.45, .7, worn);
  float near = 1. - smoothstep(.1, .2, seam);
  n = normalize(n + slope(uGrain, o, w, 1.9) * (.34 + scuff * .5) + slope(uGrain, o, w, 6.3) * .1);
  vec3 dye = mix(vec3(.15, .0045, .007), vec3(.235, .009, .011), fbm(o * 5.));
  dye = mix(dye, vec3(.12, .005, .007), near * .55);
  dye = mix(dye, vec3(.2, .05, .034), scuff * .7 + scratch * .5);
  float rough = mix(.42, .74, max(scuff, scratch)), coat = mix(1., .12, max(scuff, scratch * .8)) * mix(1., .55, near), cr = .1 + .2 * fine;
  // The hidden join of the quarters.
  float q = abs(o.x) / max(length(o.xz), .05); float join = smoothstep(.012, .004, q) * smoothstep(.17, .2, seam); dye *= 1. - .45 * join;
  // Gold leaf, rubbed off where hands and grass have been.
  vec2 st = o.xz * .92 + .5; vec3 f0 = vec3(.04);
  if (o.y > .3 && max(abs(st.x - .5), abs(st.y - .5)) < .49) {
    float g = texture2D(uStamp, vec2(st.x, 1. - st.y)).r, left = smoothstep(.7, .46, fine + scuff * .7 + noise3(o * 42.) * .12);
    float gold = g * left; dye = mix(dye * (1. - g * .35), vec3(.42, .24, .055), gold); f0 = mix(f0, vec3(.95, .66, .24), gold); rough = mix(rough, .36, gold); }
  float ao = 1. - .75 * exp(-pow(seam / .011, 2.)) * step(seam, .05);
  // Beads of dew sit on the lacquer and bend what is under them.
  vec3 bead = vec3(0.); float wet = 0.;
  if (uWet > .01) {
    vec3 d = w.x > w.y && w.x > w.z ? texture2D(uDew, o.zy * 1.25).xyz : w.y > w.z ? texture2D(uDew, o.xz * 1.25 + .3).xyz : texture2D(uDew, o.xy * 1.25 + .6).xyz;
    float edge = smoothstep(.45, .62, max(w.x, max(w.y, w.z))); wet = d.z * edge * uWet * smoothstep(.12, .2, seam);
    vec2 e = (d.xy - .5) * 2.; bead = w.x > w.y && w.x > w.z ? vec3(0., e.y, e.x) : w.y > w.z ? vec3(e.x, 0., e.y) : vec3(e.x, e.y, 0.);
  }
  vec3 N = normalize(mat3(modelMatrix) * n), Nw = normalize(mat3(modelMatrix) * normalize(normalize(vNo) + bead * 1.1 * wet));
  float s[4]; for (int i = 0; i < 4; i++) s[i] = 1.;
  vec3 c = lit(N, V, dye, f0, rough, coat * (1. - wet), cr, ao, s);
  if (wet > .01) { vec3 inner = lit(normalize(mix(N, -Nw + 2. * N, .5)), V, dye * 1.5, vec3(.02), .5, 0., .3, 1., s); c = mix(c, inner * .8 + lit(Nw, V, vec3(0.), vec3(.02), .1, 1.6, .02, 1., s), wet); }
  gl_FragColor = vec4(c, 1.);
}`;
const THREAD_V = /* glsl */ `varying vec3 vP, vN; varying vec2 vU; varying float vK;
void main(){ vU = uv; vK = float(gl_InstanceID); mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(m) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
const THREAD_F = /* glsl */ `varying vec3 vP, vN; varying vec2 vU; varying float vK;
${LIT}
void main(){ vec3 V = normalize(cameraPosition - vP), N = normalize(vN);
  float ply = sin((vU.x * 2. + vU.y * 7.) * 6.283); N = normalize(N + vec3(ply * .22, ply * .12, 0.));
  float dirt = fract(sin(vK * 12.9) * 4375.5); vec3 alb = mix(vec3(.72, .62, .47), vec3(.42, .27, .18), dirt * .55) * (.72 + .28 * ply * .5 + .14);
  float s[4]; for (int i = 0; i < 4; i++) s[i] = 1.;
  gl_FragColor = vec4(lit(N, V, alb, vec3(.04), .72, .12, .4, .8, s), 1.); }`;

export class CricketBall {
  readonly root = new THREE.Group();
  readonly wet = { value: 1 };
  private baked: THREE.WebGLRenderTarget[];
  constructor(renderer: THREE.WebGLRenderer, lite: boolean) {
    const grain = bake(renderer, 1024, LEATHER), dew = bake(renderer, 1024, DEW);
    this.baked = [grain, dew];
    const skin = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: LEATHERED, uniforms: { ...lamps, uGrain: { value: grain.texture }, uDew: { value: dew.texture }, uStamp: { value: stamp() }, uWet: this.wet } });
    const ball = new THREE.Mesh(body(lite ? 128 : 220, lite ? 72 : 120), skin);
    const each = lite ? 72 : 92, thread = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.0095, 0.043, 3, lite ? 6 : 9).rotateZ(Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: THREAD_V, fragmentShader: THREAD_F, uniforms: { ...lamps } }), each * ROWS.length * 2), o = new THREE.Object3D();
    let i = 0;
    for (const side of [1, -1]) ROWS.forEach((lat0, row) => {
      for (let k = 0; k < each; k++) {
        const lat = lat0 * side, a = ((k + (row % 2) * 0.5) / each) * Math.PI * 2 + Math.sin(k * 7.7 + row) * 0.003, r = swell(lat) + 0.0035;
        o.position.set(Math.cos(lat) * Math.cos(a) * r, Math.sin(lat) * r, Math.cos(lat) * Math.sin(a) * r);
        const out = o.position.clone().normalize(), along = V(-Math.sin(a), 0, Math.cos(a)), up = out.clone().cross(along);
        // Each stitch leans a little, the way a needle leaves it.
        const lean = side * 0.3 + Math.sin(k * 3.1) * 0.05, x = along.clone().multiplyScalar(Math.cos(lean)).addScaledVector(up, Math.sin(lean)), z = x.clone().cross(out);
        o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, out, z));
        o.updateMatrix();
        thread.setMatrixAt(i++, o.matrix);
      }
    });
    thread.frustumCulled = false;
    this.root.add(ball, thread);
  }
  dispose() { this.baked.forEach((b) => b.dispose()); }
}
