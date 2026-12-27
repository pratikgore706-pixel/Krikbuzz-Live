/** The light everything in the close-ups shares: four floodlights that can be switched on one by one, and a dark stadium around them. */
import * as THREE from 'three';

export const lamps = {
  uLampDir: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, 1, 0)) },
  uLamp: { value: [0, 0, 0, 0] },
  /** What little light there is before the floodlights: a cold edge from behind. */
  uRimDir: { value: new THREE.Vector3(-0.6, 0.35, -0.7).normalize() },
  uRim: { value: 1 },
  uLampTint: { value: new THREE.Color(1, 0.97, 0.92) },
};

export const LIT = /* glsl */ `
uniform vec3 uLampDir[4]; uniform float uLamp[4]; uniform vec3 uRimDir; uniform float uRim; uniform vec3 uLampTint;
float hash1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
#ifdef LITE
float fbm(vec3 p){ return noise3(p) * .64 + noise3(p * 2.7 + 7.) * .36; }
#else
float fbm(vec3 p){ return noise3(p) * .5 + noise3(p * 2.03 + 7.) * .27 + noise3(p * 4.1 + 3.) * .15 + noise3(p * 8.3) * .08; }
#endif

// A bank of lamps as seen in a shiny surface: a panel of small round lights.
float bank(vec3 R, vec3 L, float blur, vec2 size){
  float d = dot(R, L); if (d < .2) return 0.;
  vec3 T = normalize(cross(vec3(0., 1., 0.), L)), B = cross(L, T);
  vec2 q = vec2(dot(R, T), dot(R, B)) / d / size;
  float box = smoothstep(1. + blur * 2.4, 1. - blur, abs(q.x)) * smoothstep(1. + blur * 2.4, 1. - blur, abs(q.y));
  vec2 f = fract(q * vec2(3., 2.)) - .5;
  return box * mix(smoothstep(.46, .16, length(f)) * 1.9, .62, clamp(blur * 2.2, 0., 1.));
}
float ggx(float nh, float a){ float a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (3.1416 * d * d); }
// alb: colour, rough: 0..1, coat: how much lacquer or water lies on top, cr: how rough that is.
vec3 lit(vec3 N, vec3 V, vec3 alb, vec3 f0, float rough, float coat, float cr, float ao, float shade[4]){
  vec3 sum = vec3(0.); float nv = max(dot(N, V), 1e-3), a = rough * rough + .03, power = 0.;
  vec3 R = reflect(-V, N);
  float fc = (.04 + .96 * pow(1. - nv, 5.)) * coat;
  for (int i = 0; i < 4; i++) {
    float k = uLamp[i]; power += k * .25; if (k < .002) continue;
    vec3 L = uLampDir[i], H = normalize(L + V);
    float nl = max(dot(N, L), 0.), nh = max(dot(N, H), 0.), vh = max(dot(V, H), 0.);
    vec3 F = f0 + (1. - f0) * pow(1. - vh, 5.);
    float g = .25 / mix(nl * nv * 4. + .05, 1., .4 + a * .5);
    vec3 c = alb * (1. - F) * .3183 + F * ggx(nh, a) * g;
    sum += c * nl * k * shade[i] * 5.2;
    sum += fc * bank(R, L, cr, vec2(.3, .19)) * k * 26. * smoothstep(-.05, .1, dot(N, L)) * mix(1., shade[i], .7);
  }
  // The edge light, from low behind.
  { vec3 L = uRimDir, H = normalize(L + V); float nl = max(dot(N, L), 0.), nh = max(dot(N, H), 0.);
    sum += (alb * .3183 + f0 * ggx(nh, a) * .6) * nl * uRim * vec3(.72, .84, 1.) * 5.;
    sum += fc * bank(R, L, cr + .25, vec2(.5, .16)) * uRim * 11. * vec3(.72, .84, 1.); }
  // The stands glow once the lights are on, and the grass sends a little green back up.
  float up = N.y * .5 + .5;
  sum += alb * ao * (mix(vec3(.035, .05, .022), vec3(.05, .058, .075), up) * (power * 1.5 + .04) * 2.2);
  float band = exp(-abs(R.y - .1) * 9.) * (.55 + .45 * sin(atan(R.x, R.z) * 34.));
  sum += (fc * 1.2 + f0 * (1. - rough) * .6) * ao * (band * vec3(.8, .75, .68) * power * 1.1 + smoothstep(-.1, .9, R.y) * vec3(.018, .022, .03));
  return sum * uLampTint;
}
`;

/** Runs a shader once over a square and keeps the result as a picture that tiles. */
export function bake(renderer: THREE.WebGLRenderer, size: number, fragment: string) {
  const rt = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false });
  rt.texture.anisotropy = 8;
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `varying vec2 vUv;\n${fragment}` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), was = renderer.getRenderTarget();
  quad.frustumCulled = false;
  renderer.setRenderTarget(rt);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(was);
  quad.geometry.dispose();
  m.dispose();
  return rt;
}

const CELLS = /* glsl */ `
vec2 h2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float h1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float vn(vec2 p, float n){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h1(mod(i, n)), h1(mod(i + vec2(1, 0), n)), f.x), mix(h1(mod(i + vec2(0, 1), n)), h1(mod(i + 1., n)), f.x), f.y); }
`;

/** Leather: small raised pebbles with creases between them, and pores. rg is the slope, b the height. */
export const LEATHER = /* glsl */ `${CELLS}
float height(vec2 uv){
  uv += (vec2(vn(uv * 9., 9.), vn(uv * 9. + 4., 9.)) - .5) * .035;
  float N = 26.; vec2 p = uv * N, i = floor(p), f = fract(p); float a = 9., b = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = h2(mod(i + g, N)); float d = length(g + o - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  float crease = smoothstep(.0, .3, b - a);
  float pore = smoothstep(.16, .0, a) * step(.72, h1(mod(i, N) + 3.));
  return crease * (.75 + .25 * vn(uv * 13., 13.)) - pore * .5 + vn(uv * 90., 90.) * .12 + vn(uv * 220., 220.) * .06;
}
void main(){ float e = 1. / 1024., h = height(vUv); vec2 d = vec2(height(vUv + vec2(e, 0.)) - h, height(vUv + vec2(0., e)) - h); gl_FragColor = vec4(clamp(-d * 3.2 * .5 + .5, 0., 1.), h, 1.); }`;

/** Dew: beads of water of every size. rg is the slope, b how much of a bead is there. */
export const DEW = /* glsl */ `${CELLS}
vec3 beads(vec2 uv, float N, float few, float seed){
  vec2 p = uv * N, i = floor(p), f = fract(p); vec3 best = vec3(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), id = mod(i + g, N) + seed, o = h2(id) * .7 + .15; float r = .1 + .32 * pow(h1(id + 9.), 2.2);
    if (h1(id + 5.) < few) continue; vec2 d = (f - g - o) / r; d.x *= .9 + .25 * h1(id + 2.); float q = length(d); if (q < 1.) { float z = sqrt(1. - q * q); best = vec3(d * smoothstep(1., .2, 1. - q * .9), smoothstep(1., .82, q)); } }
  return best;
}
void main(){ vec3 a = beads(vUv, 9., .45, 0.), b = beads(vUv, 23., .5, 31.), c = beads(vUv, 51., .62, 77.); vec3 v = a.z > .01 ? a : b.z > .01 ? b : c; gl_FragColor = vec4(v.xy * .5 + .5, v.z, 1.); }`;
