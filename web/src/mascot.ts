/**
 * The mark, in the round: a cricket ball with eyes, and the sparks that fly around it.
 * It carries its own light, so it looks the same in a dark lane and high over a floodlit ground.
 */
import * as THREE from 'three';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const { clamp, lerp } = THREE.MathUtils;
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

export interface Mood {
  /** Where it looks, -1 to 1 each way, as seen on the screen. */
  look: [number, number];
  /** 0 is a small smile, 1 is an open mouth and wide eyes. */
  wow: number;
  /** 1 is awake and lit, 0 is asleep and grey. */
  awake: number;
  /** Below 1 it is squashed, above 1 it is stretched, along the line it is moving in. */
  squash: number;
  /** Which way that line runs on the screen, in radians from straight up. */
  lean: number;
  /** The head tilts, in radians. */
  tilt: number;
}

/** Studio light that travels with the camera: one soft key, a gloss, and a warm edge. */
const leather = (colour: number, awake: { value: number }, grain = 0) => new THREE.ShaderMaterial({
  uniforms: { colour: { value: new THREE.Color(colour) }, awake, grain: { value: grain } },
  vertexShader: `varying vec3 vN, vP, vO;
    void main(){
      vec4 p = vec4(position, 1.); vec3 n = normal;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
      #endif
      vO = p.xyz; vec4 v = modelViewMatrix * p; vP = v.xyz; vN = normalMatrix * n; gl_Position = projectionMatrix * v;
    }`,
  fragmentShader: `varying vec3 vN, vP, vO; uniform vec3 colour; uniform float awake, grain;
    float h(vec3 p){ return fract(sin(dot(p, vec3(12.98, 78.23, 37.7))) * 43758.5); }
    void main(){
      vec3 n = normalize(vN), v = normalize(-vP), l = normalize(vec3(-.5, .72, .62));
      float d = dot(n, l) * .5 + .5, r = max(dot(reflect(-l, n), v), 0.), edge = pow(1. - max(dot(n, v), 0.), 3.);
      vec3 c = mix(vec3(dot(colour, vec3(.35, .5, .15))) * .55, colour, awake);
      float worn = grain * (h(floor(vO * 34.)) - .5) * .07;
      vec3 o = c * (.2 + 1.05 * smoothstep(.12, 1., d) + worn);
      o += grain * vec3(1., .9, .82) * (pow(r, 5.) * .16 + smoothstep(.93, .985, r) * .5) * (.4 + .6 * awake);
      o += vec3(1., .62, .3) * edge * (.18 + .75 * max(n.x * .6 + n.y * .5, 0.)) * awake * (.35 + grain);
      gl_FragColor = vec4(o, 1.);
      #include <colorspace_fragment>
    }`,
});

/** A point with four arms, the sign for everything the AI does. */
function sparkShape(r: number) {
  const s = new THREE.Shape(), k = r * 0.2;
  s.moveTo(0, r); s.quadraticCurveTo(k, k, r, 0); s.quadraticCurveTo(k, -k, 0, -r); s.quadraticCurveTo(-k, -k, -r, 0); s.quadraticCurveTo(-k, k, 0, r);
  return new THREE.ShapeGeometry(s, 5);
}

export class Mascot {
  /** Place and size this. One unit is the radius of the ball. */
  root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private eyes = new THREE.Group();
  private pupils: THREE.Group[] = [];
  private smile: THREE.Mesh;
  private mouth = new THREE.Group();
  private awake = { value: 1 };
  private seen = { x: 0, y: 0, blink: 0 };

  constructor() {
    const { head, awake } = this, white = leather(0xf4efe6, awake), dark = leather(0x1c0709, awake, 0.6), skin = leather(0xc9141f, awake, 1);
    this.root.add(this.body);
    this.body.add(head);
    head.add(new THREE.Mesh(new THREE.SphereGeometry(1, 56, 40), skin));
    // The seam sits like a headband: two rows of thread, with stitches leaning away on both sides.
    const band = new THREE.Group(), stitch = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.024, 0.1, 3, 7), white, 76), o = new THREE.Object3D(), up = V(0, 1, 0);
    let i = 0;
    for (const s of [-1, 1]) {
      const y = 0.13 + s * 0.058, r = Math.sqrt(1 - y * y);
      const thread = new THREE.Mesh(new THREE.TorusGeometry(r + 0.004, 0.02, 6, 90).rotateX(Math.PI / 2), white);
      thread.position.y = y;
      band.add(thread);
      for (let k = 0; k < 38; k++) {
        const a = (k / 38) * Math.PI * 2, y2 = y + s * 0.125, p = V(Math.sin(a) * r, y, Math.cos(a) * r), q = V(Math.sin(a + 0.05), 0, Math.cos(a + 0.05)).multiplyScalar(Math.sqrt(1 - y2 * y2)).setY(y2);
        o.position.copy(p).add(q).multiplyScalar(0.5).setLength(1.008);
        o.quaternion.setFromUnitVectors(up, q.sub(p).normalize());
        o.updateMatrix();
        stitch.setMatrixAt(i++, o.matrix);
      }
    }
    band.add(stitch);
    band.rotation.x = -0.56;
    head.add(band);
    // Two big eyes. The glint in each is the spark.
    const lens = new THREE.SphereGeometry(1, 28, 20), shine = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide }), glint = sparkShape(0.105);
    for (const s of [-1, 1]) {
      const eye = new THREE.Group(), ball = new THREE.Mesh(lens, white), pupil = new THREE.Group(), iris = new THREE.Mesh(lens, dark), star = new THREE.Mesh(glint, shine);
      eye.position.set(s * 0.335, -0.07, 0.86);
      eye.rotation.set(0.05, s * 0.2, 0);
      ball.scale.set(0.285, 0.345, 0.17);
      iris.scale.set(0.185, 0.2, 0.05);
      star.position.set(0.05, 0.065, 0.056);
      pupil.add(iris, star);
      this.pupils.push(pupil);
      eye.add(ball, pupil);
      this.eyes.add(eye);
    }
    head.add(this.eyes);
    this.smile = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 7, 22, Math.PI * 0.72).rotateZ(-Math.PI * 0.86), white);
    this.smile.position.set(0, -0.44, 0.88);
    this.smile.rotation.x = 0.42;
    const inside = new THREE.Mesh(lens, leather(0x3a0508, awake)), tongue = new THREE.Mesh(lens, leather(0xff6d6d, awake));
    inside.scale.set(0.17, 0.2, 0.05); tongue.scale.set(0.11, 0.08, 0.03); tongue.position.set(0, -0.1, 0.035);
    this.mouth.add(inside, tongue);
    this.mouth.position.set(0, -0.56, 0.82);
    this.mouth.rotation.x = 0.55;
    head.add(this.smile, this.mouth);
    this.root.traverse((m) => { m.frustumCulled = false; });
  }

  /** Turns to face the camera, then shows how it feels. */
  show(m: Mood, cam: THREE.Camera, time: number, dt: number) {
    const s = this.seen, k = 1 - Math.exp(-dt * 9);
    s.x = lerp(s.x, m.look[0], k); s.y = lerp(s.y, m.look[1], k);
    // Now and then it blinks, sometimes twice.
    const beat = time % 4.3, shut = (t: number) => Math.max(0, 1 - Math.abs(beat - t) / 0.075), blink = Math.max(shut(0.2), hash(Math.floor(time / 4.3)) > 0.55 ? shut(0.48) : 0) * (m.wow > 0.6 ? 0 : 1);
    this.root.quaternion.copy(cam.quaternion);
    // Squash along the line of travel, and keep the same amount of ball.
    const long = clamp(m.squash, 0.5, 1.7), wide = 1 / Math.sqrt(long);
    this.body.rotation.z = -m.lean;
    this.body.scale.set(wide, long, wide);
    this.head.rotation.set(-s.y * 0.3, s.x * 0.42, 0);
    this.head.rotation.z = m.lean + m.tilt;
    this.awake.value = m.awake;
    const open = clamp(1 - blink, 0.07, 1) * lerp(0.1, 1, clamp(m.awake * 1.6 - 0.3, 0, 1)), big = 1 + m.wow * 0.13;
    this.eyes.scale.set(big, open * big, 1);
    this.eyes.position.y = -0.07 * (open - 1);
    this.pupils.forEach((p) => { const x = s.x * 0.095, y = s.y * 0.13; p.position.set(x, y, 0.17 * Math.sqrt(Math.max(0, 1 - (x / 0.285) ** 2 - (y / 0.345) ** 2)) - 0.004); p.rotation.set(-y * 1.1, x * 1.6, 0); p.scale.setScalar(1 - m.wow * 0.08); });
    const w = m.wow * m.awake;
    this.mouth.visible = w > 0.05;
    this.mouth.scale.set(0.6 + 0.4 * w, w, 1);
    this.smile.visible = w < 0.5;
    this.smile.scale.setScalar(1 - w);
  }
}

/** Fireworks. Every spark is worked out on the graphics chip from the time alone, so a whole sky of them costs one draw. */
export function fireworks(bursts: number, sparks: number) {
  const ECHO = 4, n = bursts * sparks * ECHO, at = new Float32Array(n * 3), dir = new Float32Array(n * 4), tint = new Float32Array(n * 3), c = new THREE.Color(), COLOURS = [0xffc23d, 0xff5fa8, 0x5fd4ff, 0xff7a3d, 0x8dff9a, 0xffffff];
  let i = 0;
  for (let b = 0; b < bursts; b++) {
    const x = (hash(b + 0.1) - 0.5) * 210, y = 74 + hash(b + 0.2) * 52, z = -60 - hash(b + 0.3) * 90, own = COLOURS[b % COLOURS.length]!, other = COLOURS[(b * 2 + 1) % COLOURS.length]!;
    for (let s = 0; s < sparks; s++) {
      const q = Math.acos(1 - (2 * (s + 0.5)) / sparks), a = s * 2.39996, v = 0.82 + hash(s + b) * 0.25;
      c.set(s % 3 ? own : other);
      for (let e = 0; e < ECHO; e++, i++) {
        at.set([x, y, z], i * 3);
        dir.set([Math.sin(q) * Math.cos(a) * v, Math.cos(q) * v, Math.sin(q) * Math.sin(a) * v, b + e / 10], i * 4);
        tint.set(c.toArray(), i * 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('dir', new THREE.BufferAttribute(dir, 4)); g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uParty: { value: 0 }, uScale: { value: 1 }, uBursts: { value: bursts } },
    vertexShader: `attribute vec4 dir; attribute vec3 tint; varying vec3 vT; varying float vA; uniform float uTime, uParty, uScale, uBursts;
      float h(float n){ return fract(sin(n * 91.7) * 4375.85); }
      void main(){
        float b = floor(dir.w + .01), e = fract(dir.w + .001) * 10., loop = 2.7 + h(b) * 1.1, run = uTime / loop + h(b + 4.), t = fract(run) * loop - .55, r = h(b + floor(run) * 7.3);
        vec3 from = position + vec3((r - .5) * 40., (h(r + 2.) - .5) * 18., 0.), p; float a, s = t - e * .045;
        if (t < 0.) { p = from - vec3(0., from.y - 26., 0.) * pow(-(t - e * .02) / .55, 1.6); a = step(length(dir.xyz), .9) * step(dir.y, -.6) * .5; }
        else { float go = 1. - exp(-max(s, 0.) * 2.6); p = from + dir.xyz * go * (17. + 9. * h(r + 5.)) - vec3(0., 4.2 * s * s, 0.); a = pow(clamp(1. - s / 1.75, 0., 1.), 1.5) * (1. - e * .24) * (.7 + .3 * sin(uTime * 30. + dir.x * 90.)); }
        a *= uParty * step(h(b + 9.), uParty * 1.05);
        vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; vT = tint; vA = a;
        gl_PointSize = a < .004 ? 0. : clamp((1.5 - e * .22) * uScale * 1.5 / -v.z, 1.2, 26.);
      }`,
    fragmentShader: `varying vec3 vT; varying float vA;
      void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; gl_FragColor = vec4(mix(vT, vec3(1.), smoothstep(.5, 0., d) * .7) * (1. - d) * vA * 1.7, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const p = new THREE.Points(g, mat);
  p.frustumCulled = false;
  return p;
}

/** The wind of its own speed: streaks that rush past a ball in flight. */
export function rush(count: number) {
  const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(count * 3);
  g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv'));
  for (let i = 0; i < count; i++) seed.set([hash(i + 0.1) * Math.PI * 2, 0.55 + hash(i + 0.2) * 0.75, hash(i + 0.3)], i * 3);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uFast: { value: 0 }, uAspect: { value: 1 }, uLean: { value: 0 } },
    // Drawn straight on the screen, around the edges and never across the middle.
    vertexShader: `attribute vec3 seed; varying vec2 vU; varying float vA; uniform float uTime, uFast, uAspect, uLean;
      void main(){
        float run = fract(seed.z + uTime * (1.1 + seed.z)), far = seed.y + run * .9; vec2 d = vec2(cos(seed.x), sin(seed.x));
        vec2 at = d * (far + position.y * (.22 + .3 * uFast)) + vec2(-d.y, d.x) * position.x * .006 * (1. + run);
        vU = uv; vA = uFast * sin(run * 3.14159) * (.35 + .5 * seed.z);
        gl_Position = vec4(at.x / uAspect * max(1., uAspect * .8), at.y, 0., 1.);
      }`,
    fragmentShader: `varying vec2 vU; varying float vA; void main(){ float k = (1. - abs(vU.x - .5) * 2.) * smoothstep(0., .8, vU.y) * smoothstep(1., .9, vU.y); gl_FragColor = vec4(vec3(1., .93, .8) * k * vA * .55, 1.); }`,
  });
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  m.renderOrder = 9;
  return m;
}

/** The fire behind a ball that has been hit hard. It hangs from the ball and streams away from where it is going. */
export function flame() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uHeat: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vU; uniform float uTime, uHeat;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1.)), f.x), f.y); }
      void main(){
        float y = 1. - vU.y, x = (vU.x - .5) * 2.;
        x += (n(vec2(y * 4. - uTime * 7., 3.)) - .5) * .55 * y;
        float w = mix(.62, .04, pow(y, .8)), body = smoothstep(w, w * .15, abs(x));
        float lick = n(vec2(x * 5., y * 5. - uTime * 9.)) * .6 + n(vec2(x * 11., y * 10. - uTime * 14.)) * .4;
        float k = body * smoothstep(1., .1, y + (1. - lick) * .55) * smoothstep(0., .06, y) * uHeat;
        vec3 c = mix(vec3(1., .2, .02), vec3(1., .68, .16), smoothstep(.1, .6, k)); c = mix(c, vec3(1., .96, .82), smoothstep(.62, 1., k));
        gl_FragColor = vec4(c * k * 1.25, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 8).translate(0, -4, 0), mat);
  m.frustumCulled = false;
  return m;
}

/** A flash of rings and spikes where bat meets ball. */
export function crack() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vU; uniform float t;
      void main(){
        float d = length(vU), a = atan(vU.y, vU.x), fade = pow(1. - t, 1.4);
        float ring = smoothstep(.09, 0., abs(d - (.12 + .8 * pow(t, .5)))) * fade;
        float spike = pow(abs(cos(a * 6. + sin(a * 5.) * .7)), 22.) * smoothstep(.98 * pow(t, .35) + .02, .1, d) * smoothstep(.0, .3, d + .1) * fade;
        float core = smoothstep(.34, 0., d) * pow(1. - t, 3.);
        gl_FragColor = vec4(vec3(1., .78, .34) * ring + vec3(1., .93, .74) * spike + vec3(1.) * core, 1.);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), mat);
  m.frustumCulled = false;
  m.renderOrder = 8;
  return m;
}
