/** The people on the ground and in the stands, built from simple shapes. Colours are set by part, so one shape can wear any team's kit. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Which colour a piece takes: the shirt, the trousers, skin, white (pads, gloves, shoes) or black. */
const PART = { kit: 0, dark: 1, skin: 2, white: 3, black: 4 } as const;
type Part = keyof typeof PART;
export interface Kit { main: { value: THREE.Color }; dark: { value: THREE.Color } }
export type Role = 'field' | 'keep' | 'bat' | 'umpire';

function piece(g: THREE.BufferGeometry, part: Part, x = 0, y = 0, z = 0, rx = 0) {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  if (rx) flat.rotateX(rx);
  flat.translate(x, y, z);
  flat.setAttribute('part', new THREE.BufferAttribute(new Float32Array(flat.getAttribute('position').count).fill(PART[part]), 1));
  return flat;
}
const join = (...p: THREE.BufferGeometry[]) => mergeGeometries(p)!;
const capsule = (r: number, h: number, sides = 10) => new THREE.CapsuleGeometry(r, h, 4, sides);
const ball = (r: number, sides = 14) => new THREE.SphereGeometry(r, sides, Math.ceil(sides * 0.7));

/** Shapes are shared by everyone in the same role. */
const shapes = new Map<Role, { body: THREE.BufferGeometry; leg: THREE.BufferGeometry; arm: THREE.BufferGeometry }>();
function shapesFor(role: Role) {
  const had = shapes.get(role);
  if (had) return had;
  const bat = role === 'bat', keep = role === 'keep', umpire = role === 'umpire';
  const chest = capsule(0.52, 0.72, 16).scale(1.18, 1, 0.8), hips = capsule(0.44, 0.12, 14).scale(1.1, 1, 0.84);
  const head = bat
    ? [piece(ball(0.49, 24), 'kit', 0, 3.68, 0), piece(new THREE.BoxGeometry(0.74, 0.07, 0.36), 'kit', 0, 3.74, 0.5), piece(new THREE.TorusGeometry(0.36, 0.028, 5, 14, Math.PI), 'black', 0, 3.58, 0.3, Math.PI / 2), piece(new THREE.TorusGeometry(0.36, 0.028, 5, 14, Math.PI), 'black', 0, 3.43, 0.28, Math.PI / 2), piece(ball(0.4), 'skin', 0, 3.5, 0.08)]
    : umpire
      ? [piece(ball(0.45), 'skin', 0, 3.62, 0), piece(new THREE.CylinderGeometry(0.84, 0.84, 0.08, 20), 'white', 0, 3.86, 0), piece(new THREE.CylinderGeometry(0.4, 0.46, 0.36, 16), 'white', 0, 4.02, 0)]
      : [piece(ball(0.45), 'skin', 0, 3.62, 0), piece(new THREE.SphereGeometry(0.49, 16, 8, 0, 7, 0, 1.5), 'kit', 0, 3.68, 0), piece(new THREE.CylinderGeometry(0.36, 0.36, 0.07, 14, 1, false, -Math.PI / 2, Math.PI), 'dark', 0, 3.74, 0.36)];
  const body = join(piece(chest, 'kit', 0, 2.5), piece(hips, 'dark', 0, 1.78), piece(new THREE.CylinderGeometry(0.19, 0.23, 0.3, 10), 'skin', 0, 3.2), ...head);
  const pads = bat || keep;
  const leg = join(piece(capsule(0.27, 0.75), 'dark', 0, -0.48), piece(capsule(0.22, 0.45), 'dark', 0, -1.08), piece(new THREE.BoxGeometry(0.34, 0.24, 0.72), 'white', 0, -1.52, 0.13), ...(pads ? [piece(capsule(0.31, 0.82).scale(1, 1, 0.75), 'white', 0, -0.92, 0.12)] : []));
  const arm = join(piece(capsule(0.23, 0.34), 'kit', 0, -0.2), piece(capsule(0.155, 0.62), 'skin', 0, -0.78), pads ? piece(ball(keep ? 0.34 : 0.27, 10), 'white', 0, -1.28, 0.02) : piece(ball(0.18, 8), 'skin', 0, -1.24));
  const made = { body, leg, arm };
  shapes.set(role, made);
  return made;
}

const SKIN = [0x8d5a3b, 0xa86f4a, 0x70452c, 0xc08a5f];
/** One material a person: plain light, their own colours, and a thin bright edge so they stand out from the grass. */
function cloth(kit: Kit, skin: number, rim: { value: number }) {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uMain: kit.main, uDark: kit.dark, uSkin: { value: new THREE.Color(SKIN[skin]!) }, uRim: rim });
    s.vertexShader = 'attribute float part; uniform vec3 uMain, uDark, uSkin; varying vec3 vCloth;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vCloth = part < .5 ? uMain : part < 1.5 ? uDark : part < 2.5 ? uSkin : part < 3.5 ? vec3(.92, .93, .9) : vec3(.02);`);
    s.fragmentShader = 'varying vec3 vCloth; uniform float uRim;\n' + s.fragmentShader
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vCloth;')
      .replace('#include <opaque_fragment>', 'outgoingLight += (vCloth * .6 + .4) * pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 3.) * uRim;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'cloth';
  return m;
}

export interface Figure { root: THREE.Group; legs: THREE.Mesh[]; arms: THREE.Group[]; home: THREE.Vector3; at: THREE.Vector3; goal: THREE.Vector3 | null; speed: number; run: number; cheer: number; bat?: THREE.Group }

let made = 0;
export function person(role: Role, kit: Kit, rim: { value: number }): Figure {
  const shape = shapesFor(role), root = new THREE.Group(), mat = cloth(kit, made++ % SKIN.length, rim);
  const mesh = (g: THREE.BufferGeometry) => { const o = new THREE.Mesh(g, mat); o.castShadow = true; return o; };
  const legs = [-0.29, 0.29].map((x) => { const o = mesh(shape.leg); o.position.set(x, 1.68, 0); return o; });
  const arms = [-0.72, 0.72].map((x) => { const g = new THREE.Group(); g.position.set(x, 2.98, 0); g.rotation.z = Math.sign(x) * 0.2; g.add(mesh(shape.arm)); return g; });
  root.add(mesh(shape.body), ...legs, ...arms);
  root.scale.setScalar(1.08);
  const zero = () => new THREE.Vector3();
  return { root, legs, arms, home: zero(), at: zero(), goal: null, speed: 8, run: 0, cheer: 0 };
}

/** Handle, shoulders and blade. */
export function cricketBat() {
  const g = new THREE.Group(), wood = new THREE.MeshLambertMaterial({ color: 0xf2dcae }), grip = new THREE.MeshLambertMaterial({ color: 0x1b2433 });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.55, 0.16), wood), toe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 12).rotateX(Math.PI / 2), wood), handle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.75, 8), grip);
  blade.position.y = -1.3; toe.position.y = -2.07; handle.position.y = -0.2;
  blade.castShadow = true;
  g.add(blade, toe, handle);
  // The flat face looks down the pitch, across the side-on batter.
  g.children.forEach((c) => { c.rotation.y = Math.PI / 2; });
  return g;
}

/** Someone in the crowd: shoulders and a head, few enough triangles to seat thousands. `head` marks the vertices that take skin colour. */
export function spectator() {
  const mark = (g: THREE.BufferGeometry, v: number) => { const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute('uv'); f.setAttribute('head', new THREE.BufferAttribute(new Float32Array(f.getAttribute('position').count).fill(v), 1)); return f; };
  const body = new THREE.CylinderGeometry(0.3, 0.52, 1.15, 6, 1, false).scale(1, 1, 0.75).translate(0, -0.2, 0);
  const head = new THREE.OctahedronGeometry(0.33, 1).translate(0, 0.66, 0);
  return mergeGeometries([mark(body, 0), mark(head, 1)])!;
}
