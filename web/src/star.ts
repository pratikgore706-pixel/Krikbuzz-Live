/**
 * The players close up. The people on the ground are drawn to be seen from the stand; these have faces, elbows and knees.
 * A pose says where the hands, feet, hips and chest are, and the joints between them are worked out.
 * One small WebGL picture is shared by every portrait on the page and copied into ordinary canvases.
 */
import * as THREE from 'three';
import { playerInfo } from '@shared/teams';

export type Part = 'bat' | 'bowl';
/** What the player is doing. `rest` is the pose between balls. */
export type Act = 'rest' | 'play' | 'joy' | 'out';
/** `street` is a child from the lane: a T-shirt and shorts, no pads and no helmet. `skin` and `hair` pick from the lists. */
export interface Look { name: string; part: Part; colour: string; word: string; street?: { shorts: string; skin: number; hair: number } }

type P3 = [number, number, number];
/** `a` is the hand and foot on the left of the picture, `b` on the right. Angles are in radians. */
interface Pose { hip: P3; chest: P3; twist: number; yaw: number; nod: number; ha: P3; hb: P3; fa: P3; fb: P3; bat: number; tilt: number; hop: number }

const V = (p: P3) => new THREE.Vector3(...p);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const smooth = (t: number) => t * t * (3 - 2 * t);

const STANCE: Pose = { hip: [-0.06, 1.24, 0], chest: [0.1, 2.26, 0.12], twist: 0.35, yaw: 0.95, nod: 0.06, ha: [-0.42, 1.98, 0.66], hb: [-0.2, 1.8, 0.7], fa: [-0.62, 0, 0.02], fb: [0.6, 0, 0.12], bat: 1.95, tilt: -0.35, hop: 0 };
const LIFT: Pose = { ...STANCE, hip: [-0.16, 1.24, 0], chest: [-0.02, 2.28, 0.1], twist: 0.1, ha: [-0.72, 2.34, 0.42], hb: [-0.52, 2.18, 0.5], bat: 2.2, fb: [0.72, 0.16, 0.12] };
const HIT: Pose = { ...STANCE, hip: [0.12, 1.16, 0], chest: [0.3, 2.14, 0.16], twist: -0.1, nod: 0.24, ha: [0.18, 1.5, 0.8], hb: [0.3, 1.34, 0.84], fb: [0.98, 0, 0.16], bat: 4.75, tilt: 0.12 };
const THROUGH: Pose = { ...STANCE, hip: [0.2, 1.2, 0], chest: [0.26, 2.26, 0.06], twist: -0.75, yaw: 0.6, nod: -0.22, ha: [0.72, 2.86, 0.42], hb: [0.88, 2.98, 0.3], fb: [0.98, 0, 0.16], bat: 7.5, tilt: -0.7 };
const BAT_UP: Pose = { ...STANCE, hip: [0, 1.32, 0], chest: [0, 2.36, 0.04], twist: 0, yaw: 0.12, nod: -0.16, ha: [-0.78, 1.42, 0.3], hb: [0.92, 3.28, 0.2], fa: [-0.36, 0, 0], fb: [0.36, 0, 0], bat: 1.42, tilt: 0 };
const GONE: Pose = { ...STANCE, hip: [0, 1.3, 0], chest: [0, 2.26, 0.14], twist: 0, yaw: -0.25, nod: 0.62, ha: [-0.72, 1.3, 0.3], hb: [0.74, 1.34, 0.36], fa: [-0.32, 0, 0], fb: [0.32, 0, 0], bat: 4.9, tilt: 0 };

const READY: Pose = { hip: [0, 1.32, 0], chest: [-0.04, 2.36, 0.06], twist: -0.25, yaw: -0.8, nod: 0.02, ha: [-0.36, 1.86, 0.74], hb: [-0.06, 1.98, 0.78], fa: [-0.4, 0, 0.1], fb: [0.4, 0, 0], bat: 0, tilt: 0, hop: 0 };
const B: Pose[] = [
  READY,
  { ...READY, hip: [0.16, 1.36, 0], chest: [0.34, 2.38, 0], twist: 0.2, ha: [-0.62, 3.2, 0.36], hb: [1.12, 1.5, 0], fa: [-0.62, 0.72, 0.2], fb: [0.3, 0, 0] },
  { ...READY, hip: [-0.02, 1.32, 0], chest: [0.16, 2.4, 0], twist: 0.05, ha: [-0.96, 2.6, 0.36], hb: [1.3, 2.86, 0], fa: [-0.98, 0.18, 0.2], fb: [0.46, 0, 0] },
  { ...READY, hip: [-0.24, 1.26, 0], chest: [-0.22, 2.36, 0.06], twist: -0.3, ha: [-0.7, 1.72, 0.42], hb: [0.16, 3.78, 0.1], fa: [-1.06, 0, 0.2], fb: [0.62, 0.05, 0] },
  { ...READY, hip: [-0.34, 1.2, 0], chest: [-0.52, 2.24, 0.12], twist: -0.55, nod: 0.12, ha: [0.02, 1.66, 0.4], hb: [-1.34, 2.98, 0.32], fa: [-1.06, 0, 0.2], fb: [0.6, 0.24, 0] },
  { ...READY, hip: [-0.4, 1.16, 0], chest: [-0.66, 2.08, 0.18], twist: -0.75, nod: 0.02, ha: [0.36, 1.9, 0.1], hb: [-1.16, 1.3, 0.55], fa: [-1.0, 0, 0.2], fb: [0.24, 0.42, 0] },
];
const JOY: Pose = { ...READY, hip: [0, 1.36, 0], chest: [0, 2.4, 0.04], twist: 0, yaw: -0.1, nod: -0.24, ha: [-0.86, 3.36, 0.2], hb: [0.86, 3.36, 0.2], fa: [-0.42, 0, 0], fb: [0.42, 0, 0] };
const SLUMP: Pose = { ...READY, twist: 0, yaw: -0.2, nod: 0.5, ha: [-0.62, 1.4, 0.36], hb: [0.62, 1.4, 0.36], fa: [-0.34, 0, 0], fb: [0.34, 0, 0] };

const mix3 = (a: P3, b: P3, k: number): P3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const mix = (a: Pose, b: Pose, k: number): Pose => Object.fromEntries(Object.entries(a).map(([n, v]) => { const w = b[n as keyof Pose]; return [n, Array.isArray(v) ? mix3(v as P3, w as P3, k) : lerp(v as number, w as number, k)]; })) as unknown as Pose;
/** Steps through poses, each reached at its own second. */
function through(keys: [number, Pose][], t: number) {
  const i = keys.findIndex(([at]) => at > t);
  if (i < 0) return keys.at(-1)![1];
  if (!i) return keys[0]![1];
  const [a, from] = keys[i - 1]!, [b, to] = keys[i]!;
  return mix(from, to, smooth(clamp((t - a) / (b - a), 0, 1)));
}
/** Seconds each action takes before the player is at rest again. */
export const LASTS: Record<Act, number> = { rest: 0, play: 1.7, joy: 2.6, out: 3 };
/** The ball leaves the bowler's hand at 0.24 and reaches the bat at 0.62, in step with the ground. */
export function poseAt(part: Part, act: Act, t: number): Pose {
  const settle = part === 'bat' ? { ...STANCE, bat: STANCE.bat + Math.PI * 2 } : READY;
  if (part === 'bat') {
    const swing: [number, Pose][] = [[0, STANCE], [0.4, LIFT], [0.62, HIT], [0.86, THROUGH]];
    if (act === 'play') return through([...swing, [1.2, THROUGH], [1.7, settle]], t);
    if (act === 'joy') return hop(through([...swing, [1.15, THROUGH], [1.45, { ...BAT_UP, bat: BAT_UP.bat + Math.PI * 2 }], [2.2, { ...BAT_UP, bat: BAT_UP.bat + Math.PI * 2 }], [2.6, settle]], t), 0);
    if (act === 'out') return through([...swing, [1.4, GONE], [2.6, GONE], [3, STANCE]], t);
    return STANCE;
  }
  const bowl: [number, Pose][] = B.map((p, i) => [[0, 0.1, 0.17, 0.25, 0.36, 0.55][i]!, p] as [number, Pose]);
  if (act === 'play') return through([...bowl, [0.95, B[5]!], [1.5, READY]], t);
  if (act === 'joy') return hop(through([...bowl, [0.85, B[5]!], [1.15, JOY], [2.3, JOY], [2.6, READY]], t), t > 1.05 && t < 2.35 ? Math.abs(Math.sin((t - 1.05) * 7.25)) * 0.34 : 0);
  if (act === 'out') return through([...bowl, [0.9, B[5]!], [1.3, SLUMP], [2.4, SLUMP], [3, READY]], t);
  return READY;
}
const hop = (p: Pose, y: number): Pose => ({ ...p, hop: y });

const SKIN = ['#a86d49', '#c48a61', '#8a5638', '#d8a47d'];
const seedOf = (name: string) => [...name].reduce((x, c) => x + c.charCodeAt(0), 0);

/** The shirt: the team's colour, dark sides, a white slash and the city across the chest. */
function shirt(colour: string, word: string) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const x = c.getContext('2d')!, deep = `#${new THREE.Color(colour).multiplyScalar(0.36).getHexString()}`;
  x.fillStyle = colour; x.fillRect(0, 0, 1024, 512);
  // The front of the chest is in the middle of the sheet, the sides are a quarter of the way round.
  x.fillStyle = deep;
  for (const at of [256, 768]) { x.beginPath(); x.moveTo(at - 34, 512); x.lineTo(at + 34, 512); x.lineTo(at + 62, 120); x.lineTo(at - 62, 120); x.fill(); }
  x.fillStyle = 'rgba(255,255,255,.95)';
  x.beginPath(); x.moveTo(318, 330); x.lineTo(706, 262); x.lineTo(706, 282); x.lineTo(318, 350); x.fill();
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = "800 72px 'Anek Latin Variable', sans-serif";
  x.fillText(word.toUpperCase(), 512, 220, 270);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class Star {
  readonly root = new THREE.Group();
  private parts: Record<string, THREE.Object3D> = {};
  private trash: { dispose(): void }[] = [];
  constructor(readonly look: Look) {
    const kid = look.street, n = kid?.hair ?? seedOf(look.name), info = kid ? undefined : playerInfo(look.name), bat = look.part === 'bat', geared = bat && !kid, main = new THREE.Color(look.colour);
    const cloth = (c: THREE.ColorRepresentation, rough = 0.72, map?: THREE.Texture) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, map: map ?? null }); this.trash.push(m); if (map) this.trash.push(map); return m; };
    const kit = cloth(main), deep = cloth(kid ? new THREE.Color(kid.shorts) : main.clone().multiplyScalar(0.36)), skin = cloth(SKIN[(kid?.skin ?? n) % 4]!, 0.62), white = cloth('#f4f4ee', 0.6), black = cloth('#14100f', 0.35), hair = cloth(n % 7 === 0 ? '#3a2418' : '#17100d', 0.85), steel = cloth('#c9ced6', 0.3);
    const add = (id: string, g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.root) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); this.parts[id] = o; this.trash.push(g); return o; };
    const rod = (a: number, b: number) => new THREE.CylinderGeometry(a, b, 1, 20, 1);
    const knob = (r: number) => new THREE.SphereGeometry(r, 20, 14);

    // Body: a rounded barrel, wider at the shoulders.
    const line = [[0.02, -0.12], [0.4, -0.1], [0.47, 0.05], [0.47, 0.3], [0.56, 0.62], [0.62, 0.86], [0.56, 1.05], [0.38, 1.18], [0.2, 1.24], [0.02, 1.25]].map(([r, y]) => new THREE.Vector2(r!, y!));
    const barrel = new THREE.LatheGeometry(new THREE.SplineCurve(line).getPoints(28), 40);
    const uv = barrel.getAttribute('uv') as THREE.BufferAttribute, at = barrel.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setY(i, clamp((at.getY(i) + 0.1) / 1.35, 0, 1));
    barrel.rotateY(Math.PI);
    barrel.scale(1, 1, 0.74);
    add('body', barrel, cloth('#ffffff', 0.72, shirt(look.colour, look.word)));
    add('hips', knob(0.46).scale(1, 0.72, 0.8), deep);
    add('neck', rod(0.19, 0.22), skin);
    for (const s of ['a', 'b']) {
      add(`sleeve${s}`, rod(0.225, 0.24), kit); add(`shoulder${s}`, knob(0.27), kit); add(`cuff${s}`, rod(0.2, 0.225), white);
      add(`fore${s}`, rod(0.125, 0.16), skin); add(`elbow${s}`, knob(0.165), skin);
      add(`hand${s}`, knob(geared ? 0.21 : 0.165), geared ? white : skin);
      add(`thigh${s}`, rod(0.27, 0.225), deep); add(`knee${s}`, knob(kid ? 0.19 : 0.228), kid ? skin : deep); add(`shin${s}`, kid ? rod(0.17, 0.13) : rod(0.21, 0.16), kid ? skin : deep);
      add(`shoe${s}`, knob(0.24).scale(0.88, 0.62, 1.5), white); add(`sole${s}`, knob(0.24).scale(0.94, 0.3, 1.56), kit);
      if (geared) {
        const pad = new THREE.Group();
        for (const q of [-0.13, 0, 0.13]) add(`pad${s}${q}`, new THREE.CapsuleGeometry(0.095, 0.86, 6, 12), white, pad).position.set(q, 0, 0.17 - Math.abs(q) * 0.45);
        add(`roll${s}`, new THREE.CapsuleGeometry(0.13, 0.2, 6, 12).rotateZ(Math.PI / 2), white, pad).position.set(0, 0.42, 0.2);
        add(`strap${s}`, new THREE.TorusGeometry(0.215, 0.03, 8, 24).rotateX(Math.PI / 2), kit, pad).position.set(0, -0.18, 0.02);
        this.root.add(pad);
        this.parts[`pad${s}`] = pad;
      }
    }

    // The head, a little too big, which is what makes a small figure readable.
    const head = new THREE.Group();
    this.root.add(head);
    this.parts.head = head;
    add('skull', knob(0.56).scale(0.96, 1.06, 0.98), skin, head);
    add('nose', knob(0.085).scale(1, 0.95, 1.05), skin, head).position.set(0, -0.04, 0.56);
    for (const s of [-1, 1]) {
      add(`ear${s}`, knob(0.12).scale(0.5, 1, 0.8), skin, head).position.set(s * 0.54, -0.02, 0);
      add(`eye${s}`, knob(0.07).scale(0.88, 1.3, 0.55), black, head).position.set(s * 0.19, 0.07, 0.505);
      add(`glint${s}`, knob(0.02), white, head).position.set(s * 0.19 + 0.022, 0.115, 0.545);
      const brow = add(`brow${s}`, new THREE.CapsuleGeometry(0.026, 0.13, 4, 8).rotateZ(Math.PI / 2), hair, head);
      brow.position.set(s * 0.2, 0.225, 0.495); brow.rotation.z = -s * 0.1;
    }
    const beard = !kid && n % 3 === 0, stubble = !kid && n % 3 === 1 && n % 2 === 0;
    if (beard) add('beard', new THREE.SphereGeometry(0.585, 32, 14, 0, Math.PI * 2, 1.86, 1.0).scale(0.97, 1.08, 1.02), hair, head);
    if (beard || stubble) add('tache', new THREE.CapsuleGeometry(0.038, 0.17, 4, 10).rotateZ(Math.PI / 2), hair, head).position.set(0, -0.15, 0.545);
    const smile = add('smile', new THREE.TorusGeometry(0.115, 0.021, 8, 16, Math.PI * 0.76).rotateZ(Math.PI + Math.PI * 0.12), beard ? cloth('#f1d9c7', 0.6) : black, head);
    smile.position.set(0, -0.17, beard ? 0.585 : 0.53); smile.rotation.x = 0.2;
    if (geared) {
      const shell = add('helmet', new THREE.SphereGeometry(0.67, 36, 20, 0, Math.PI * 2, 0, 1.5).scale(0.98, 1.04, 1.05), kit, head);
      shell.position.set(0, 0.1, -0.05); shell.rotation.x = -0.12;
      add('guard', new THREE.SphereGeometry(0.66, 28, 14, Math.PI * 1.02, Math.PI * 0.96, 1.3, 0.85).scale(0.99, 1.04, 1.05), kit, head).position.set(0, 0.1, -0.05);
      const peak = add('peak', new THREE.CylinderGeometry(0.62, 0.62, 0.05, 28, 1, false, -Math.PI * 0.36, Math.PI * 0.72).scale(0.92, 1, 1.35), deep, head);
      peak.position.set(0, 0.27, 0.12); peak.rotation.x = 0.1;
      [-0.12, -0.27, -0.42].forEach((y, i) => add(`bar${i}`, new THREE.TorusGeometry(0.66 - i * 0.035, 0.02, 6, 26, Math.PI * 0.94).rotateX(Math.PI / 2).rotateY(-Math.PI * 0.03), steel, head).position.set(0, y, 0.02));
    } else if (info?.role === 'spin' || n % 5 === 0) {
      add('cap', new THREE.SphereGeometry(0.61, 32, 18, 0, Math.PI * 2, 0, 1.42).scale(0.99, 1, 1.03), kit, head).position.set(0, 0.09, -0.02);
      const peak = add('peak', new THREE.CylinderGeometry(0.44, 0.44, 0.05, 28, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 1.25), deep, head);
      peak.position.set(0, 0.2, 0.42); peak.rotation.x = 0.14;
      add('button', knob(0.06), deep, head).position.set(0, 0.69, -0.02);
      add('back', new THREE.SphereGeometry(0.575, 28, 12, Math.PI * 0.98, Math.PI * 1.04, 1.2, 0.72), hair, head).position.set(0, 0.02, -0.03);
    } else {
      const top = add('hair', new THREE.SphereGeometry(0.605, 32, 18, 0, Math.PI * 2, 0, 1.18).scale(0.99, 1.06, 1), hair, head);
      top.position.set(0, 0.07, -0.05); top.rotation.x = -0.16;
      add('back', new THREE.SphereGeometry(0.585, 28, 12, Math.PI * 0.98, Math.PI * 1.04, 1.0, 1.0), hair, head).position.set(0, 0.03, -0.04);
      if (n % 2) for (const q of [-0.3, -0.1, 0.12, 0.32]) add(`tuft${q}`, knob(0.17).scale(1, 0.8, 1), hair, head).position.set(q, 0.56 - Math.abs(q) * 0.35, 0.24);
      else { const band = add('band', new THREE.TorusGeometry(0.575, 0.045, 8, 40).rotateX(Math.PI / 2).scale(0.99, 1.5, 1.01), kit, head); band.position.y = 0.25; band.rotation.x = -0.14; }
    }

    if (bat) {
      const g = new THREE.Group(), wood = cloth('#ecd3a0', 0.55);
      add('handle', new THREE.CylinderGeometry(0.06, 0.06, 0.72, 14), black, g).position.y = 0.02;
      const blade = new THREE.Shape();
      blade.moveTo(-0.1, -0.34); blade.quadraticCurveTo(-0.22, -0.4, -0.225, -0.56); blade.lineTo(-0.225, -1.78); blade.quadraticCurveTo(-0.22, -1.98, 0, -2); blade.quadraticCurveTo(0.22, -1.98, 0.225, -1.78); blade.lineTo(0.225, -0.56); blade.quadraticCurveTo(0.22, -0.4, 0.1, -0.34);
      add('blade', new THREE.ExtrudeGeometry(blade, { depth: 0.07, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.035, bevelSegments: 3 }).translate(0, 0, -0.035), wood, g);
      add('label', new THREE.PlaneGeometry(0.34, 0.62), kit, g).position.set(0, -0.9, 0.078);
      add('stripe', new THREE.PlaneGeometry(0.34, 0.08), white, g).position.set(0, -1.3, 0.078);
      this.root.add(g);
      this.parts.bat = g;
    } else {
      const g = new THREE.Group();
      add('ball', knob(0.15), cloth('#f7f7f4', 0.4), g);
      add('seam', new THREE.TorusGeometry(0.151, 0.012, 6, 30), cloth('#2c7a45', 0.6), g).rotation.y = 0.5;
      this.root.add(g);
      this.parts.held = g;
    }
  }

  private rod(id: string, a: THREE.Vector3, b: THREE.Vector3) {
    const o = this.parts[id]!, d = b.clone().sub(a), len = d.length();
    o.position.copy(a).add(b).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(UP, len ? d.multiplyScalar(1 / len) : UP);
    o.scale.y = len || 0.001;
  }
  /** The joint between two bones of these lengths, bent towards `out`. Moves `end` closer if it is out of reach. */
  private joint(from: THREE.Vector3, end: THREE.Vector3, l1: number, l2: number, out: THREE.Vector3) {
    const d = end.clone().sub(from), len = clamp(d.length(), 0.05, (l1 + l2) * 0.998);
    d.normalize();
    end.copy(from).addScaledVector(d, len);
    const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    return from.clone().addScaledVector(d, x).addScaledVector(out.clone().addScaledVector(d, -out.dot(d)).normalize(), h);
  }
  pose(p: Pose, released: boolean) {
    const o = this.parts, hip = V(p.hip), chest = V(p.chest), bat = this.look.part === 'bat', side = bat ? 1 : -1;
    this.root.position.y = p.hop;
    const lean = chest.clone().sub(hip), turn = new THREE.Quaternion().setFromAxisAngle(UP, p.twist), tip = new THREE.Quaternion().setFromUnitVectors(UP, lean.clone().normalize());
    const across = new THREE.Vector3(1, 0, 0).applyQuaternion(turn).applyQuaternion(tip);
    o.hips!.position.copy(hip); o.hips!.quaternion.copy(tip).multiply(turn);
    o.body!.position.copy(hip).addScaledVector(lean, 0.02); o.body!.quaternion.copy(o.hips!.quaternion); o.body!.scale.setScalar(lean.length() / 1.03);
    const neck = hip.clone().addScaledVector(lean, 1.1), top = neck.clone().addScaledVector(lean, 0.24);
    this.rod('neck', neck, top);
    o.head!.position.copy(top).add(new THREE.Vector3(0, 0.42, 0.04));
    o.head!.rotation.set(p.nod, p.yaw, 0, 'YXZ');
    for (const [s, q] of [['a', -1], ['b', 1]] as const) {
      const sh = hip.clone().addScaledVector(lean, 0.93).addScaledVector(across, q * 0.56), hand = V(s === 'a' ? p.ha : p.hb);
      const el = this.joint(sh, hand, 0.62, 0.66, new THREE.Vector3(q * 0.9, -0.75, -0.25));
      const cuff = sh.clone().lerp(el, 0.82);
      o[`shoulder${s}`]!.position.copy(sh); this.rod(`sleeve${s}`, sh, cuff); this.rod(`cuff${s}`, cuff, sh.clone().lerp(el, 0.9)); o[`elbow${s}`]!.position.copy(el); this.rod(`fore${s}`, el, hand); o[`hand${s}`]!.position.copy(hand);
      const foot = V(s === 'a' ? p.fa : p.fb), ankle = foot.clone().add(new THREE.Vector3(0, 0.2, 0)), hj = hip.clone().addScaledVector(across, q * 0.23).add(new THREE.Vector3(0, -0.08, 0));
      const knee = this.joint(hj, ankle, 0.58, 0.56, new THREE.Vector3(side * 0.6 + q * 0.25, 0, 1));
      this.rod(`thigh${s}`, hj, knee); o[`knee${s}`]!.position.copy(knee); this.rod(`shin${s}`, knee, ankle);
      const shoe = o[`shoe${s}`]!, toe = side * (s === (bat ? 'b' : 'a') ? 0.95 : 0.35);
      shoe.position.set(ankle.x + Math.sin(toe) * 0.1, ankle.y - 0.06, ankle.z + Math.cos(toe) * 0.1); shoe.rotation.set(foot.y * 0.5, toe, 0, 'YXZ');
      o[`sole${s}`]!.position.copy(shoe.position).add(new THREE.Vector3(0, -0.08, 0)); o[`sole${s}`]!.rotation.copy(shoe.rotation);
      if (o[`pad${s}`]) { const pad = o[`pad${s}`]!; pad.position.copy(knee).lerp(ankle, 0.42); pad.quaternion.setFromUnitVectors(UP, knee.clone().sub(ankle).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(UP, side * 0.55)); }
    }
    if (o.bat) {
      const a = p.bat, hold = o.handb!.position.clone().lerp(o.handa!.position, p.ha[1] < 1.6 && p.twist === 0 ? 0 : 0.5);
      const dir = new THREE.Vector3(Math.cos(a), Math.sin(a), p.tilt * 0.6).normalize();
      o.bat.position.copy(p === BAT_UP ? o.handb!.position : hold);
      o.bat.quaternion.setFromUnitVectors(DOWN, dir);
    }
    if (o.held) { o.held.visible = !released; o.held.position.copy(o.handb!.position).add(new THREE.Vector3(-0.08, 0.14, 0.1)); }
  }
  dispose() { this.trash.forEach((x) => x.dispose()); }
}
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);

const MAX = 760;
class Studio {
  private renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' });
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(22, 1, 1, 60);
  private cast = new Map<string, Star>();
  constructor() {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(MAX, MAX, false);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const key = new THREE.DirectionalLight(0xfff4e2, 2.9), back = new THREE.DirectionalLight(0xdfeaff, 2.6), side = new THREE.DirectionalLight(0xffffff, 0.7);
    key.position.set(-3.5, 6.5, 7); back.position.set(4, 5, -7); side.position.set(6, 2, 4);
    key.castShadow = true; key.shadow.mapSize.setScalar(1024); key.shadow.bias = -0.0015; key.shadow.normalBias = 0.03; key.shadow.radius = 4;
    Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 18 });
    key.target.position.y = 1.8;
    this.scene.add(new THREE.HemisphereLight(0xf1f6ff, 0xa89c8c, 1.9), key, key.target, back, side);
  }
  private star(look: Look) {
    const id = `${look.name}|${look.part}|${look.colour}`;
    let s = this.cast.get(id);
    if (!s) {
      s = new Star(look);
      this.cast.set(id, s);
      // Two batters and a bowler are on at any time. Older ones make room.
      if (this.cast.size > 5) { const [old, x] = this.cast.entries().next().value!; x.dispose(); this.cast.delete(old); }
    }
    return s;
  }
  private shoot(star: Star, w: number, h: number) {
    const k = Math.min(1, MAX / Math.max(w, h)), pw = Math.round(w * k), ph = Math.round(h * k);
    this.renderer.setViewport(0, 0, pw, ph);
    this.renderer.setScissor(0, 0, pw, ph);
    this.renderer.setScissorTest(true);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.scene.add(star.root);
    this.renderer.render(this.scene, this.cam);
    this.scene.remove(star.root);
    return [0, MAX - ph, pw, ph] as const;
  }
  /** Draws one player, whole, into an ordinary canvas. */
  draw(out: HTMLCanvasElement, look: Look, act: Act, t: number) {
    const s = this.star(look), x = out.getContext('2d')!;
    s.pose(poseAt(look.part, act, t), act !== 'rest' && t > 0.25 && t < LASTS[act] - 0.3);
    this.cam.fov = 23.5;
    this.cam.position.set(0, 2.5, 12.6);
    this.cam.lookAt(0, 2.2, 0);
    const from = this.shoot(s, out.width, out.height);
    x.clearRect(0, 0, out.width, out.height);
    x.drawImage(this.renderer.domElement, ...from, 0, 0, out.width, out.height);
  }
  /** Head and shoulders, for lists and cards. */
  bust(look: Look) {
    const s = new Star(look), out = document.createElement('canvas');
    out.width = out.height = 144;
    s.pose({ ...READY, twist: 0, yaw: 0.32, nod: 0, ha: [-0.7, 1.3, 0.2], hb: [0.7, 1.3, 0.2], bat: 4.7 }, true);
    if (s.root) this.cam.fov = 14;
    this.cam.position.set(0, 3.1, 9.6);
    this.cam.lookAt(0, 2.93, 0);
    const from = this.shoot(s, 432, 432);
    const x = out.getContext('2d')!;
    x.imageSmoothingQuality = 'high';
    x.drawImage(this.renderer.domElement, ...from, 0, 0, 144, 144);
    s.dispose();
    return out.toDataURL('image/webp', 0.9);
  }
}
let studio: Studio | null = null;
export const getStudio = () => (studio ??= new Studio());
