import * as THREE from 'three';
import { smoothstep } from '../core/math.ts';
import type { Cords } from '../render/cords.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { FurRenderer, PartLight, Skin } from '../render/fur.ts';
import { forged, type Band, type V3 } from './flesh.ts';

/**
 * The collar of a dog or a cat: three pieces of rope around its neck. Two of them run from a knot on the nape down
 * both sides, the third hangs across the throat with a brass tag on it. Their ends are tied to the neck; what is in
 * between swings, see `Cords.band`, and only has to stay outside of the neck.
 */

/** Places along each of the ropes, both ends included: as many as the simulation has. */
export const PLACES = 25;
const ROPES = 3;
/** How much longer than its way around the neck a rope is: the ones at the sides and the one across the throat. */
const LOOSE = [1.008, 1.06, 1.008];
/** Metres up to which the knots are seen. */
const KNOTS = 16;

/** Where the ropes lie while they are tight, and which way is out there, in the space of the bone. */
interface Ring { at: Float32Array; out: Float32Array; tag: Skin; bow: Skin }
/** What the tag is made of. */
const GILT: V3 = [3.6, 2.3, 0.85];
const RINGS = new WeakMap<Band, Ring>();

/** Half of the outline of a neck from the nape down to the throat: a box with round edges, seen from the front. Places and the way out. */
function outline([a, b]: Band['half'], r: number): [number, number, number, number][] {
  const l: [number, number, number, number][] = [[0, b, 0, 1]];
  for (const [y, from] of [[b - r, 90], [r - b, 0]] as const) for (let i = 0; i <= 30; i++) { const w = ((from - i * 3) * Math.PI) / 180, c = Math.cos(w), s = Math.sin(w); l.push([a - r + c * r, y + s * r, c, s]); }
  l.push([0, -b, 0, -1]);
  return l;
}
/** So many places at the same distance from each other along a line. */
function spread(l: [number, number, number, number][], n: number): [number, number, number, number][] {
  const far = [0];
  for (let i = 1; i < l.length; i++) far.push(far[i - 1]! + Math.hypot(l[i]![0] - l[i - 1]![0], l[i]![1] - l[i - 1]![1]));
  let k = 1;
  return Array.from({ length: n }, (_, i) => {
    const d = (far.at(-1)! * i) / (n - 1);
    while (k < l.length - 1 && far[k]! < d) k++;
    const t = Math.min(1, Math.max(0, (d - far[k - 1]!) / (far[k]! - far[k - 1]! || 1))), [p, q] = [l[k - 1]!, l[k]!], nx = p[2] + (q[2] - p[2]) * t, ny = p[3] + (q[3] - p[3]) * t, m = Math.hypot(nx, ny);
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, nx / m, ny / m];
  });
}
function ringOf(b: Band): Ring {
  let ring = RINGS.get(b);
  if (ring) return ring;
  const half = outline(b.half, b.round), edge = half.length - 1 - 15, side = half.slice(0, edge), under = half.slice(edge - 1), flip = (l: typeof half): typeof half => l.map(([x, y, nx, ny]) => [-x, y, -nx, ny]);
  const ropes = [spread(side, PLACES), spread([...under, ...flip(under).reverse().slice(1)], PLACES), spread(flip(side), PLACES).reverse()];
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(b.tilt ?? [0, 0, 0]))), v = new THREE.Vector3(), at = new Float32Array(ROPES * PLACES * 3), out = new Float32Array(ROPES * PLACES * 3), wide = Math.sin(b.flare), flat = Math.cos(b.flare);
  ropes.flat().forEach(([x, y, nx, ny], i) => {
    v.set(x, y, 0).applyQuaternion(turn); at.set([v.x + b.at[0], v.y + b.at[1], v.z + b.at[2]], i * 3);
    v.set(nx * flat, ny * flat, wide).applyQuaternion(turn); out.set([v.x, v.y, v.z], i * 3);
  });
  const [w, h, d] = b.tag;
  ring = { at, out, tag: forged(b.tag, GILT), bow: forged([w * 0.34, h * 0.36, d * 0.8], GILT) };
  RINGS.set(b, ring);
  return ring;
}

/** The collar somebody wears, as it is in this picture. */
export class Worn {
  band: Band | null = null;
  /** The picture it was last in, by its time. */
  seen = -1;
  readonly bone = new THREE.Matrix4();
  scale = 1; part = 0; hue: readonly [number, number, number] = [0.5, 0.5, 0.5];
  readonly light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
  /** How far the middle of the rope across the throat hangs away from where it would be if it was tight. */
  readonly swing = new THREE.Vector3();
  readonly at = new Float64Array(ROPES * PLACES * 3);
  readonly out = new Float32Array(ROPES * PLACES * 3);
}

const p = new THREE.Vector3(), n = new THREE.Vector3(), x = new THREE.Vector3(), z = new THREE.Vector3(), down = new THREE.Vector3(), local = new THREE.Matrix4(), turn = new THREE.Quaternion(), from = new THREE.Quaternion();

/** Puts the ropes of a collar to where the neck is in this picture, and hangs the tag on them. */
export function wear(w: Worn, band: Band, bones: readonly THREE.Matrix4[], trunk: number, fur: FurRenderer, light: PartLight, scale: number, hue: readonly [number, number, number], part: number, seed: number, now: number) {
  const ring = ringOf(band), m = w.bone.copy(bones[band.bone]!), e = m.elements;
  let chest = 0;
  if (band.lag) {
    const b = local.extractRotation(bones[trunk]!), t = b.elements, bows = -(e[8]! * t[4]! + e[9]! * t[5]! + e[10]! * t[6]!) / scale, [some, most] = band.lag;
    m.decompose(p, turn, n).compose(p, turn.slerp(from.setFromRotationMatrix(b), some + (most - some) * (chest = smoothstep(0, 0.45, bows))), n);
  }
  if (w.band !== band) w.swing.set(0, 0, 0);
  w.band = band; w.seen = now; w.scale = scale; w.part = part; w.hue = hue; Object.assign(w.light, light);
  for (let i = 0; i < ring.at.length; i += 3) {
    p.fromArray(ring.at, i).applyMatrix4(m).toArray(w.at, i);
    const a = ring.out[i]!, b = ring.out[i + 1]!, c = ring.out[i + 2]!; // turned with the bone, but not stretched
    w.out[i] = (e[0]! * a + e[4]! * b + e[8]! * c) / scale; w.out[i + 1] = (e[1]! * a + e[5]! * b + e[9]! * c) / scale; w.out[i + 2] = (e[2]! * a + e[6]! * b + e[10]! * c) / scale;
  }
  // it hangs straight down from the middle of the rope, along the neck or the chest if they are in the way, and lags behind like the rope
  const mid = (PLACES + (PLACES - 1) / 2) * 3, [, h] = band.tag;
  n.fromArray(w.out, mid); down.set(0, -1, 0).addScaledVector(w.swing, 9 / scale).addScaledVector(x.fromArray(bones[band.bone]!.elements, 8), (0.8 * chest) / scale); down.addScaledVector(n, -Math.min(0, down.dot(n) - 0.12)).normalize();
  x.set(e[0]!, e[1]!, e[2]!).addScaledVector(down, -down.dot(x.set(e[0]!, e[1]!, e[2]!))).normalize(); z.crossVectors(x, down.negate());
  p.fromArray(w.at, mid).add(w.swing);
  const hang = (skin: Skin, far: number, s: number) => fur.add(local.makeBasis(x, down, z).scale(n.setScalar(scale)).setPosition(p.x - down.x * far * scale, p.y - down.y * far * scale, p.z - down.z * far * scale), skin, light, (seed + s) % 1, 0, 1, scale, false, false, part);
  hang(ring.bow, band.radius + h * 0.2, 0.31); hang(ring.tag, band.radius + h * 1.35, 0.77);
}

/** Announces the ropes of a collar for this picture. `id` belongs to whoever wears it. */
export function tie(cords: Cords, f: FrameInfo, w: Worn, id: number) {
  const { band } = w;
  if (!band || w.seen !== f.now) return;
  const r = band.radius * w.scale, size = PLACES * 3;
  for (let i = 0; i < ROPES; i++) {
    const swing = cords.band(-(id * ROPES + i + 2), w.at.subarray(i * size, (i + 1) * size), w.out.subarray(i * size, (i + 1) * size), LOOSE[i]!, r, w.hue, w.part, w.light);
    if (i === 1) w.swing.copy(swing);
  }
  if (Math.hypot(w.at[0]! - f.eye.x, w.at[1]! - f.eye.y, w.at[2]! - f.eye.z) > KNOTS) return;
  // where two of them meet, a few turns of the same rope hold them together
  for (let i = 0; i < ROPES; i++) {
    const k = i * size, last = (((i + ROPES - 1) % ROPES) * size + size - 6), o = w.at, turns = 2.4, count = Math.round(turns * 9);
    x.set(o[k + 3]! - o[last]!, o[k + 4]! - o[last + 1]!, o[k + 5]! - o[last + 2]!).normalize(); n.fromArray(w.out, k).addScaledVector(x, -x.dot(n.fromArray(w.out, k))).normalize(); z.crossVectors(x, n);
    cords.coil(Array.from({ length: count + 1 }, (_, j) => { const a = (j / 9) * Math.PI * 2, along = (j / count - 0.5) * r * 2.7, c = Math.cos(a) * r * 0.95, s = Math.sin(a) * r * 0.95; return { x: o[k]! + x.x * along + n.x * c + z.x * s, y: o[k + 1]! + x.y * along + n.y * c + z.y * s, z: o[k + 2]! + x.z * along + n.z * c + z.z * s }; }), r * 0.62, w.light, 0.2 + i * 0.3, w.hue, w.part);
  }
}

type Spot = { x: number; y: number; z: number };
/** Where a lead is tied to it that goes to `to`: on that side of the neck, and not through it. */
export function hitch({ at: a }: Worn, to: Spot): Spot {
  let best = 0, least = Infinity;
  for (let i = 0; i < a.length; i += 3) { const d = (a[i]! - to.x) ** 2 + (a[i + 1]! - to.y) ** 2 + (a[i + 2]! - to.z) ** 2; if (d < least) { least = d; best = i; } }
  return { x: a[best]!, y: a[best + 1]!, z: a[best + 2]! };
}
/** Where a lead is tied to those that are not tame: on the nape. */
export const nape = (b: Band): { bone: number; at: V3 } => { const [a, c, d] = ringOf(b).at; return { bone: b.bone, at: [a!, c!, d!] }; };
