import { clamp } from '../../../core/math.ts';
import * as B from '../../../world/blocks.ts';
import type { Act } from '../../acts.ts';
import type { V3 } from '../../flesh.ts';
import type { Beat, Clip, Scene } from '../clips.ts';
import { bent, carry, turn, vec } from '../limbs.ts';
import { HIPS, type Stance } from '../stance.ts';
import { arc, keys, mid, path, ramp, spell } from '../timing.ts';
import { kneel } from './woods.ts';

/* In the fields and in the gardens: everything from the first stroke of the hoe to the last load of hay. */

/** From one set of numbers on to the next ones, each of them so far as it has come, 0..1. They may begin before the last one is over, and then it all becomes one movement. */
function flow(from: readonly number[], ...on: readonly (readonly [number, readonly number[]])[]): number[] {
  const v = [...from];
  let was = from;
  for (const [k, to] of on) { if (k > 0) for (let i = 0; i < v.length; i++) v[i]! += (to[i]! - was[i]!) * k; was = to; }
  return v;
}
/** What the ground is made of there, or earth if nobody knows. */
const soil = (e: Scene, side: number, ahead: number) => { for (const up of [-0.03, -0.5]) { const v = e.voxel(side, up, ahead), id = v & 255; if (id === B.TILLED || id === B.DIRT || id === B.SAND || id === B.TURF) return id === B.TURF ? B.DIRT : v; } return B.DIRT; };

/** How far the right hand has the hoe from where it usually does, for work and to lean on it, the same for the spade; and where the elbows go. */
const TILL = -0.12, LEAN = -0.245, SPADE = -0.03, TOP = -0.29, ELBOWS: [V3, V3] = [[0.7, -0.75, -0.4], [-0.7, -0.75, -0.4]];
/** Holds the hoe so that the corner of its iron is at a place, with the handle so far below level; the left hand is at its end. */
function till(s: Stance, x: number, y: number, z: number, below: number) {
  const c = Math.cos(below), q = Math.sin(below), l = 0.735 - 1.18 * TILL, out = 0.49;
  return s.wield([x, y + l * q + out * c, z - l * c + out * q], [0, -q, c], [0, -c, -q], -0.20, TILL, ELBOWS);
}
/** Holds the spade with its tip at a place: how far below level the handle points, how far to the left, and how far the blade is turned over. The left hand has the grip, unless the right one is up there (`up`). */
function spade(s: Stance, tip: V3, below: number, left: number, over = 0, up = false): [V3, V3] {
  const c = Math.cos(below), q = Math.sin(below), a = Math.sin(left), b = Math.cos(left), at = up ? TOP : SPADE, l = 0.788 - 1.02 * at, co = Math.cos(over), si = Math.sin(over), dir: V3 = [a * c, -q, b * c];
  const face: V3 = [a * q * co + b * si, c * co, b * q * co - a * si];
  s.wield([tip[0] - dir[0] * l, tip[1] - dir[1] * l, tip[2] - dir[2] * l], dir, face, up ? undefined : -0.30, at, [[0.9, -0.5, -0.5], [-0.8, -0.6, -0.3]]);
  return [dir, face];
}
/** A moment with the spade: the hips, how far the trunk leans and turns, the tip of the spade, and how that is held. */
type Dig = [number, number, number, number, number, number, number, number, number, number, number];
const DIGS = {
  set: [0, -0.03, -0.03, 0.25, 0.30, 0, 0.10, 0.58, 1.36, -0.08, 0], down: [0, -0.02, 0, 0.25, 0.32, 0, 0.04, 0.59, 1.36, -0.08, 0], press: [-0.02, -0.06, 0.05, 0.35, 0.33, 0, -0.05, 0.61, 1.38, -0.08, 0], tear: [0.01, -0.11, -0.08, 0.50, 0.45, 0, 0.02, 0.91, 0.93, -0.18, 0],
  scoop: [0.03, -0.17, -0.15, 0.75, 0.56, 0, 0.15, 1.02, 0.46, -0.27, 0], lift: [0.03, -0.10, -0.11, 0.53, 0.56, 0.10, 0.50, 0.99, 0.29, -0.22, 0],
  swing: [0.02, -0.10, -0.08, 0.56, 0.86, 0.42, 0.28, 0.97, 0.62, 0.01, 0], side: [0.03, -0.10, -0.09, 0.70, 0.95, 0.78, 0.46, 0.77, 0.36, 0.47, 0], over: [0.03, -0.10, -0.09, 0.70, 0.95, 0.78, 0.46, 0.77, 0.36, 0.47, Math.PI], pat: [0.03, -0.13, -0.08, 0.96, 0.98, 0.78, 0.20, 0.80, 0.50, 0.40, Math.PI],
} satisfies Record<string, Dig>;
/** A moment with the sickle: the hips, how far the trunk leans and turns, and where the left hand and the right one are. */
const REAPS = {
  out: [0, -0.18, -0.16, 1.06, -0.16, 0.02, 0.50, 0.65, -0.32, 0.42, 0.32], grip: [0, -0.20, -0.16, 1.14, -0.06, 0.10, 0.47, 0.60, -0.25, 0.34, 0.45], hook: [0, -0.20, -0.15, 1.22, 0, 0.08, 0.46, 0.60, -0.22, 0.30, 0.52], cut: [0, -0.19, -0.18, 1.06, -0.08, 0.08, 0.48, 0.56, -0.31, 0.31, 0.20],
  up: [0, -0.11, -0.15, 0.94, 0.02, 0.10, 0.64, 0.45, -0.33, 0.44, 0.25], lay: [0.03, -0.20, -0.14, 1.20, 0.68, 0.56, 0.27, 0.20, -0.14, 0.44, 0.34],
} satisfies Record<string, Dig>;
/** On both knees: bent over with the hands on the ground (0), or sitting on the heels (1). The knees stay where they are. */
function kneels(s: Stance, back: number) {
  const a = 0.29 + 0.66 * back;
  s.twist = 0; s.hip.set([0, 0.097 + 0.38 * Math.cos(a) - HIPS, 0.09 - 0.38 * Math.sin(a)]);
  for (const i of [0, 1] as const) s.hang(i, (i ? -1 : 1) * 0.125, 0.13, -0.205, 1.25, (i ? -1 : 1) * 0.08, [(i ? -1 : 1) * 0.12, -0.25, 1]);
  return s;
}
/** How high the axle of a wheelbarrow is and how far ahead, how far its handles go down until it stands on its legs, and where the left one of them is, seen from the axle. */
const WHEEL = 0.215, AXLE = 1.18, STANDS = -0.146, HANDLE: V3 = [0.265, 0.565, -0.965];
/** What lies in it, one piece after the other: what that is, what it sounds like, how far apart the hands are that carry it, and where the pieces go, seen from the axle: how far to the left, how high and how far ahead, how far they are turned, how large they are, and how far they lie down, which makes their upper end point to the front. */
interface Cargo { keys: readonly string[]; sound: 'grass' | 'wood' | 'stone' | 'cloth' | 'dirt'; wide: number; spots: readonly (readonly [number, number, number, number, number, number?])[]; rolls?: boolean }
const HEAPS: readonly Cargo['spots'][number][] = [[-0.03, 0.25, -0.48, 0.2, 1.22], [0.04, 0.25, -0.22, -0.3, 1.16], [0.03, 0.43, -0.43, 0.5, 1.14], [-0.02, 0.47, -0.27, -0.2, 0.98]];
const CARGO = {
  hay: { keys: ['barrow_hay'], sound: 'grass', wide: 0.19, spots: HEAPS }, earth: { keys: ['barrow_earth'], sound: 'dirt', wide: 0.17, spots: HEAPS },
  sheaves: { keys: ['barrow_sheaf'], sound: 'grass', wide: 0.13, spots: [[-0.10, 0.33, -0.66, 0.1, 0.92, 1], [0.11, 0.33, -0.66, -0.08, 0.95, 1], [-0.04, 0.50, -0.64, -0.22, 0.95, 1], [0.08, 0.54, -0.62, 0.28, 0.90, 1]] },
  logs: { keys: ['barrow_log'], sound: 'wood', wide: 0.17, spots: [[-0.145, 0.25, -0.42, 0.02, 0.98], [0.15, 0.25, -0.40, -0.03, 1], [0.005, 0.25, -0.44, 0, 0.94], [0.07, 0.385, -0.41, 0.06, 1.05]] },
  stones: { keys: ['barrow_stone', 'barrow_bricks'], sound: 'stone', wide: 0.13, spots: [[-0.11, 0.25, -0.49, 0.1, 1.15], [0.11, 0.25, -0.46, 0.05, 1.0], [0.02, 0.25, -0.24, -0.2, 1.1], [0.01, 0.43, -0.42, 0.1, 0.98]] },
  pumpkins: { keys: ['barrow_pumpkin'], sound: 'wood', wide: 0.14, rolls: true, spots: [[-0.12, 0.25, -0.49, 0.3, 0.98], [0.13, 0.25, -0.44, 1.2, 0.92], [-0.08, 0.25, -0.23, 2.1, 0.84], [0.03, 0.46, -0.36, 0.8, 1.02]] },
  sacks: { keys: ['barrow_sack'], sound: 'cloth', wide: 0.20, spots: [[0.01, 0.25, -0.50, 0.1, 1.08], [-0.01, 0.25, -0.24, -0.1, 1.08], [0, 0.43, -0.46, 0.15, 1.0], [0.02, 0.43, -0.25, -0.15, 0.98]] },
} satisfies Record<string, Cargo>;
const WARES: Record<string, Cargo> = { wheat: CARGO.sheaves, tallgrass: CARGO.hay, fern: CARGO.hay, drygrass: CARGO.hay, oak_log: CARGO.logs, fired_brick: CARGO.stones, pumpkin: CARGO.pumpkins, dirt: CARGO.earth };
/** What they have in their wheelbarrow, null if it is empty. Whatever nobody thought of is in sacks. */
const cargo = (m: { thing?: string | null }): Cargo | null => (m.thing ? WARES[m.thing] ?? CARGO.sacks : null);
/** Turns a direction along with a wheelbarrow, and says where something is that one knows from its axle. */
interface Cart { turn(d: V3): V3; at(p: V3): V3 }
/** How far ahead its axle is, how far the handles are up, how far all of it leans to the left, and how high it jumps. */
function carted(ahead: number, up: number, leans = 0, jump = 0): Cart {
  const c = Math.cos(up), q = Math.sin(up), cl = Math.cos(leans), sl = Math.sin(leans), turn = ([x, y, z]: V3): V3 => { const X = x * cl + y * sl, Y = y * cl - x * sl; return [X, Y * c - z * q, Y * q + z * c]; };
  return { turn, at: (p) => { const [x, y, z] = turn(p); return [x, WHEEL + jump + y, ahead + z]; } };
}
/** Puts it there. `roll` is how far the wheel has gone round. */
const cart = (s: Stance, c: Cart, roll: number) => s.prop('barrow', 'ground', c.at([0, 0, 0]), { dir: c.turn([0, 1, 0]), edge: c.turn([1, 0, 0]), moves: true }).prop('barrow_wheel', 'ground', c.at([0, 0, 0]), { dir: [0, Math.cos(roll), Math.sin(roll)], edge: [1, 0, 0], moves: true });
/** Between the handles of a wheelbarrow: bent down to them while it stands (0), or leaning into it on the way (1). */
function shoves(s: Stance, busy: number) {
  s.hip[1]! -= 0.065 - 0.045 * busy; s.hip[2]! += -0.03 + 0.03 * busy; s.trunk[0]! += 0.40 - 0.20 * busy; s.trunk[1]! *= 0.4; s.head[0]! += 0.10 * busy;
  for (const i of [0, 1] as const) s.shift(i, (i ? -0.02 : 0.02) * (1 - busy), 0, (i ? -0.07 : 0.07) * (1 - busy));
}
/** Both hands on its handles. */
const grips = (s: Stance, { at }: Cart) => { for (const i of [0, 1] as const) { const o = i ? -1 : 1; s.reach(i, ...at([o * HANDLE[0], HANDLE[1], HANDLE[2]]), [o * 0.8, -0.35, -0.8]); } return s; };
/** How one piece of a load points when the ground underneath it is level: where its top goes, and its left side. */
const way = ([, , , yaw, , lies]: Cargo['spots'][number]): [V3, V3] => [lies ? [Math.sin(yaw), 0, Math.cos(yaw)] : [0, 1, 0], [Math.cos(yaw), 0, -Math.sin(yaw)]];
/** One piece of what lies in it. */
function piece(s: Stance, { at, turn }: Cart, c: Cargo, i: number, jump = 0) {
  const q = c.spots[i]!, [x, y, z, , size] = q, [dir, edge] = way(q);
  s.prop(c.keys[i % c.keys.length]!, 'ground', at([x, y + jump, z]), { dir: turn(dir), edge: turn(edge), size, moves: true });
}
/** Seconds that one piece takes on its way into the wheelbarrow, when the first one is taken, and how far they have got with it when it leaves their hands and when it lies there. */
const EACH = 2.7, FIRST = 0.24, GOES = 0.60, LIES = 0.70;
/** Takes one piece after the other from something on their left (`o` = 1) or on their right (-1) and puts it into the wheelbarrow in front of them. */
function fills(s: Stance, since: number, o: number, c: Cargo) {
  const at = since / EACH - FIRST, k = clamp(Math.floor(at + 0.25), 0, 3), v = at - k, [L, R] = o > 0 ? [0, 1] as const : [1, 0] as const, w = c.wide, free = ramp(at, -0.22, -0.02) * (1 - ramp(at, 3.68, 3.94));
  const aside = spell(v, -0.28, 0.08, 0.26, 0.48) + (k < 3 ? ramp(v - 1, -0.28, 0.08) : 0), puts = spell(v, 0.38, 0.56, 0.62, 0.80), opens = 0.05 * (1 - spell(v, 0.10, 0.17, GOES, GOES + 0.05)), [dir, edge] = way(c.spots[k]!);
  shoves(s, 0);
  const it = carted(AXLE, STANDS, 0, v > LIES && at < 3.9 ? 0.012 * Math.max(0, Math.sin((v - LIES) * 90)) * (1 - ramp(v, LIES, LIES + 0.10)) : 0);
  cart(s, it, 0); grips(s, it);
  s.toward(free, (p) => {
    p.foot(L, { x: o * 0.16, z: 0.02, turn: o * 0.16 }).foot(R, { x: -o * 0.14, z: -0.02, turn: -o * 0.10 });
    p.hip.set([0, -0.03, 0]); p.trunk.set([0.20, 0, 0]); p.gaze = 0; p.head.set([0.42, 0, 0]);
    for (const i of [0, 1] as const) p.reach(i, (i ? -1 : 1) * (w + opens), 1.00, 0.40, [i ? -0.8 : 0.8, -0.7, -0.4]);
    p.toward(aside, (q) => { // turns to where the things are, the feet go along
      q.foot(L, { x: o * 0.20, z: -0.04, turn: o * 0.95 }).foot(R, { x: -o * 0.07, z: 0.13, turn: o * 0.70, pitch: 0.25 });
      q.hip.set([o * 0.10, -0.05, 0]); q.trunk.set([0.46, o * 1.25, 0]); q.head.set([0.52, o * 1.20, 0]);
      q.reach(L, o * 0.60, 0.86, -w - opens, [-o * 0.2, -0.7, -0.8]).reach(R, o * 0.60, 0.86, w + opens, [-o * 0.2, -0.7, 0.8]);
    });
    p.toward(puts, (q) => { q.hip.set([0, -0.06, 0.05]); q.trunk.set([0.66, 0, 0]); q.head.set([0.58, 0, 0]); for (const i of [0, 1] as const) q.reach(i, (i ? -1 : 1) * (w + opens), 0.80, 0.56, [i ? -0.8 : 0.8, -0.4, -0.5]); });
    for (const i of [0, 1] as const) p.shift(i, 0, 0.16 * aside * (1 - aside), 0);
  });
  for (let i = 0; i < k; i++) piece(s, it, c, i);
  if (v >= LIES) { piece(s, it, c, k); return; }
  const q = c.spots[k]!, key = c.keys[k % c.keys.length]!, held = q[5] ? 0.26 : 0.09; // so far up it the hands have it
  if (v > GOES) { const f = (v - GOES) / (LIES - GOES), p = mid([0, 0.80, 0.56], it.at([q[0], q[1], q[2]]), f); s.prop(key, 'ground', [p[0], p[1] + 0.25 * f * (1 - f), p[2]], { dir: mid(dir, it.turn(dir), f), edge: mid(edge, it.turn(edge), f), size: q[4], along: held * (1 - f), moves: true }); return; }
  if (v < 0.10) return;
  const cl = Math.cos(s.trunk[0]!), sl = Math.sin(s.trunk[0]!), level = ([x, y, z]: V3): V3 => [x, y * cl + z * sl, z * cl - y * sl];
  s.prop(key, 'trunk', mid(s.where(0), s.where(1), 0.5), { dir: level(dir), edge: level(edge), size: q[4] * (0.4 + 0.6 * ramp(v, 0.10, 0.20)), along: held });
}
/** So far up go the handles when they tip it out, and so much closer the wheel comes then; and the seconds: when they lift them, when the first piece begins to slide, for how long it does and for how long it falls. */
const TIPS = 0.90, NEARER = 0.30, LIFTS = 0.35, SLIDES = 1.02, SLIDE = 0.38, FALLS = 0.32;
/** Where the four pieces end up on the ground: how far to the left, how high and how far ahead, and how far they are turned. */
const DUMPED: readonly (readonly [number, number, number, number])[] = [[-0.19, 0, 1.66, 0.3], [0.20, 0, 1.72, -0.25], [0.02, 0.15, 1.70, 0.1], [-0.02, 0, 1.96, -0.4]];
/** Lifts the handles until everything slides out over the wheel, shakes it, and puts it back on its legs. */
function tips(s: Stance, since: number, c: Cargo | null) {
  const up = ramp(since, LIFTS, 1.25) - ramp(since, 2.45, 3.35), ready = spell(since, 0, 0.22, LIFTS, 0.7), shake = 0.07 * spell(since, 1.82, 1.9, 2.25, 2.45) * Math.sin(since * 19), tilt = STANDS + (TIPS - STANDS) * up, it = carted(AXLE - NEARER * up, tilt + shake);
  shoves(s, 0); s.hip[1]! -= 0.03 * ready; s.trunk[0]! += 0.08 * ready; s.gaze = 1 - up;
  s.toward(up, (o) => { o.foot(0, { x: 0.13, z: 0.27, turn: 0.10 }).foot(1, { x: -0.15, z: -0.16, turn: -0.20, pitch: 0.32 }); o.hip.set([0, -0.03, 0.12]); o.trunk.set([0.26 + shake, 0, 0]); o.head.set([0.50, 0, 0]); }).shift(0, 0, 0.16 * up * (1 - up), 0);
  s.jaw = 0.03 + 0.12 * spell(since, 0.4, 0.7, 1.1, 1.4);
  cart(s, it, -1.4 * up); grips(s, it);
  s.toward(spell(since, 3.5, 3.9, 4.9, 5.5), (o) => { o.trunk.set([0.28, -0.14, 0.10]); o.hip[0]! += 0.03; o.head.set([0.16, 0, 0.05]); grips(o, it).hand(1, keys(since, [3.95, 0.04], [4.7, -0.19]), 0.80, 0.25, [-1, 0.2, 0.1]); });
  if (c) c.spots.forEach((q, i) => {
    const t = since - SLIDES + 0.4 * (q[2] + 0.22) + (q[1] > 0.35 ? 0.05 : 0), on = clamp(t / SLIDE, 0, 1) ** 2, f = clamp((t - SLIDE) / FALLS, 0, 1), [dir, edge] = way(q), key = c.keys[i % c.keys.length]!, out: V3 = [q[0] * 0.9, 0.40 + 0.5 * Math.max(0, q[1] - 0.25), q[5] ? -0.20 : 0.04];
    if (f <= 0) { s.prop(key, 'ground', it.at(mid([q[0], q[1], q[2]], out, on)), { dir: it.turn(dir), edge: it.turn(edge), size: q[4], moves: true }); return; }
    const over = carted(AXLE - NEARER, TIPS), [x, y, z, yaw] = DUMPED[i]!, from = over.at(out), r = c.rolls ? 1 - (1 - clamp((t - SLIDE - FALLS) / 0.9, 0, 1)) ** 2 : 0, level = way([0, 0, 0, yaw, 1, q[5]]), gone = 1 - 0.97 * ramp(since, 5.5, 5.95);
    const at: V3 = [from[0] + (x * (1 + 0.5 * r) - from[0]) * f, from[1] + (y * (1 - r) + (q[5] ? 0.10 : 0) - from[1]) * f * f, from[2] + (z + (0.25 + 0.12 * i) * r - from[2]) * f];
    if (c.rolls) { const a = TIPS + (6.2832 - TIPS) * (0.35 * f + 0.65 * r), h = 0.115 * q[4]; s.prop(key, 'ground', [at[0], at[1] + h, at[2]], { dir: [0, Math.cos(a), Math.sin(a)], edge: [Math.cos(yaw), 0, -Math.sin(yaw)], size: q[4] * gone, along: h / q[4], moves: true }); }
    else s.prop(key, 'ground', at, { dir: mid(over.turn(dir), level[0], f), edge: mid(over.turn(edge), level[1], f), size: q[4] * gone, moves: true });
  });
}
/** Lifts a basket over the rim of something in front of them, turns it over, shakes it, and looks at what has become of it all. */
function empties(s: Stance, since: number) {
  const up = spell(since, 0.2, 0.95, 2.6, 3.4), over = spell(since, 0.95, 1.5, 2.25, 2.8), shake = spell(since, 1.55, 1.7, 2.05, 2.25) * Math.sin(since * 27), a = 2.3 * over + 0.12 * shake, nods = spell(since, 3.1, 3.4, 4.1, 4.5), c = mid([0, 0.94, 0.35], [0, 1.19 + 0.03 * shake, 0.57], up);
  s.foot(0, { x: 0.15, z: 0.08, turn: 0.12 }).foot(1, { x: -0.15, z: -0.10, turn: -0.20, pitch: 0.22 * up });
  s.hip.set([0, -0.02, 0.05 * up]); s.trunk.set([0.04 + 0.26 * up + 0.10 * nods, 0, 0]); s.gaze = 0; s.head.set([0.34 + 0.24 * up + 0.14 * nods, 0, 0.08 * nods]); s.jaw = 0.03 + 0.08 * up;
  for (const i of [0, 1] as const) s.reach(i, (i ? -1 : 1) * 0.205, c[1], c[2], [i ? -0.9 : 0.9, -0.5, -0.4]);
  const dir: V3 = [0, Math.cos(a), Math.sin(a)];
  s.prop(since < 1.3 ? 'basket_herbs' : 'basket', 'ground', c, { dir, along: 0.12, moves: true });
  for (const k of [0, 1, 2, 3, 4]) { // one after the other falls out and is gone behind the rim
    const f = (since - 1.28 - 0.14 * k) / 0.42, x = 0.11 * Math.sin(k * 2.4 + 1);
    if (f > 0 && f < 1) s.prop('weed', 'ground', [x, 1.20 - 0.10 * f - 0.72 * f * f, 0.66 + 0.16 * f + 0.05 * Math.cos(k * 2.4)], { dir: [Math.sin(k * 2 + 3 * f), Math.cos(2 + k + 4 * f), 0.5], edge: [Math.cos(k), 0, Math.sin(k)], size: 1.15, moves: true });
  }
}
/** What one can have on the shoulder or on the back; how they walk with it: how far up they are between two steps, and which leg is in front; and where such a thing is, where its top and its left side point, how large it is, and how far up it that place is. */
type Burden = 'sheaf' | 'hay' | 'sack';
interface Gait { step: number; c: number }
interface Load { at: V3; dir: V3; edge: V3; size: number; along: number }
const burden = (thing: string | null | undefined): Burden => (thing === 'wheat' ? 'sheaf' : thing === 'tallgrass' || thing === 'fern' || thing === 'drygrass' ? 'hay' : 'sack'), LEVEL: Gait = { step: 0, c: 0 };
/** Bowed under it. Says where it is then, seen from the hips. */
function laden(s: Stance, kind: Burden, { step, c }: Gait): Load {
  if (kind === 'sheaf') { // the ears hang down behind them
    s.trunk[0]! += 0.05; s.trunk[2]! -= 0.08; s.head[2]! -= 0.10; s.hip[0]! += 0.02;
    s.hand(1, -0.385, 0.60 - 0.006 * step, 0.285, [-0.8, -0.6, 0.1]);
    return { at: [-0.405, 0.695 + 0.012 * step, 0.02], dir: [0.05, -0.22 - 0.05 * step, -1], edge: [1, 0, 0], size: 1.1, along: 0.36 };
  }
  s.trunk[0]! += kind === 'hay' ? 0.34 : 0.30; s.hip[1]! -= 0.02; s.hip[2]! -= 0.05; s.head[0]! += 0.14; s.head[1]! *= 0.6; s.jaw = 0.05 + 0.03 * step;
  if (kind === 'hay') {
    for (const i of [0, 1] as const) { const o = i ? -1 : 1; s.hand(i, o * 0.175, 0.42 + 0.008 * step, 0.20, [o * 0.8, -1, -0.1]); }
    return { at: [0, 0.52 + 0.01 * step, -0.36], dir: [0.03 * c, 1, 0.02 * step], edge: [1, -0.03 * c, 0], size: 1, along: 0 };
  }
  s.trunk[2]! += 0.07; s.hip[0]! -= 0.02; s.head[2]! -= 0.05;
  s.hand(1, -0.205, 0.50 - 0.008 * step, 0.215, [-0.9, -0.9, 0]).hand(0, -0.065, 0.415 - 0.008 * step, 0.225, [0.8, -0.9, 0]);
  return { at: [-0.08, 0.34, -0.32], dir: [0.035 * c, 1, 0.015 * step], edge: [1, -0.035 * c, 0.03 * c], size: 1, along: 0 };
}
/** What there is to be seen of it while they have it up there. */
function put(s: Stance, kind: Burden, l: Load) {
  if (kind === 'sack') s.prop('sack', 'trunk', [0, 0, 0], { dir: l.dir, edge: l.edge }); else s.prop(kind, 'trunk', l.at, l);
  if (kind === 'hay') s.prop('hay_ropes', 'trunk', [0, 0, 0]);
}
/** Seconds it takes them to get it ready and then to get it up there, and to put it down. At this part of the way down it is on the ground and they still have their hands on it. */
const READY: Record<Burden, number> = { sheaf: 2.8, hay: 2.9, sack: 0.5 }, HEAVES = 1.5, LAYS = 2.1, HELD = 0.72, W = turn(), C = vec();
/** What it sounds like. */
const NOISE = { sheaf: 'grass', hay: 'grass', sack: 'cloth' } as const;
/** A sheaf leans away from their face while they are bent over it. */
const TIPPED = 0.22;
/** How far apart the hands are that hold it, from its middle. */
const WIDE: Record<Burden, number> = { sheaf: 0.15, hay: 0.24, sack: 0.21 };
/** Deep down to what is on the ground in front of them. */
const bows = (s: Stance) => { s.foot(0, { x: 0.18, z: 0.05, turn: 0.25 }).foot(1, { x: -0.18, z: -0.03, turn: -0.25 }); s.hip.set([0, -0.37, -0.17]); s.trunk.set([1.06, 0, 0]); s.gaze = 0; s.head.set([0.66, 0, 0]); };
/** Where it is on the ground, and how high it is there. */
const LAID: Record<Burden, Load> = { sheaf: { at: [-0.10, 0.396, 0.56], dir: [0, 1, 0], edge: [1, 0, 0], size: 1.1, along: 0.36 }, hay: { at: [0, 0.20, 0.56], dir: [0, 1, 0], edge: [-1, 0, 0], size: 1, along: 0 }, sack: { at: [0, 0.225, 0.54], dir: [0, 1, 0], edge: [-1, 0, 0], size: 1, along: 0 } };
/** Takes it from where they carry it and puts it down in front of them, `f` from 0 to 1. The same backwards, and they lift it up. */
function heaves(s: Stance, kind: Burden, f: number, gait = LEVEL, size = 1) {
  if (f <= 0) { put(s, kind, laden(s, kind, gait)); return; }
  const off = ramp(f, 0.12, 0.58), holds = spell(f, 0.16, 0.34, HELD, 0.90), sheaf = kind === 'sheaf', low = LAID[kind], w = WIDE[kind];
  let up: Load = low;
  s.toward(1 - ramp(f, 0.10, 0.50), (o) => { // where it is up there, seen from between the feet
    const l = laden(o, kind, gait), go = ([x, y, z]: V3): V3 => { carry(C, bent(W, o.trunk[0]!, o.trunk[1]!, o.trunk[2]!), x, y, z); return [C[0]!, C[1]!, C[2]!]; }, at = go(l.at);
    up = { ...l, at: [at[0] + o.hip[0]!, at[1] + HIPS + o.hip[1]!, at[2] + o.hip[2]!], dir: go(l.dir), edge: go(l.edge) };
  });
  s.toward(spell(f, 0.20, 0.56, HELD + 0.02, 0.97), bows);
  s.trunk[1]! -= (sheaf ? 0.20 : 0.50) * arc(f, 0.10, 0.52); s.head[0]! += 0.15 * arc(f, 0.1, 0.9);
  // a sheaf comes down over the shoulder with its cut ends first, everything else around their right side
  const a = Math.PI * (1 + off), at: V3 = sheaf ? path(off, [0, ...up.at], [0.5, -0.36, 1.02, 0.44], [1, ...low.at]) : [Math.sin(a) * 0.62 + (up.at[0] - 0) * (1 - off), up.at[1] + (low.at[1] - up.at[1]) * ramp(off, 0.15, 1), -Math.cos(a) * (off < 0.5 ? up.at[2] : -low.at[2])];
  const tip = 3.36 - 1.79 * off - TIPPED * spell(f, 0.40, 0.56, HELD, 0.86), dir: V3 = sheaf ? [0, Math.sin(tip), Math.cos(tip)] : mid(up.dir, [0, 1, 0], off), edge: V3 = sheaf ? [1, 0, 0] : [-Math.cos(a), 0, Math.sin(a)];
  s.toward(holds, (o) => { const c = ramp(off, 0.5, 0.95); o.reach(1, ...mid([-0.34, Math.min(1.2, at[1]), 0.30], [at[0] - w, at[1] + 0.02, at[2] - 0.06], sheaf ? Math.max(c, ramp(off, 0, 0.5)) : c), [-0.9, -0.1, -0.5]).reach(0, ...mid([0.02, Math.min(1.1, at[1] + 0.05), 0.40], [at[0] + w, at[1] + 0.02, at[2] - 0.06], c), [0.9, -0.1, -0.5]); });
  s.prop(kind === 'sack' ? 'sack_full' : kind, 'ground', [at[0], at[1] * size, at[2]], { ...low, dir, edge, size: low.size * size, moves: true });
}
/** Before they lift it: winds a rope around what they have cut and pulls that tight, rakes the hay together with both arms, or just bends down to a sack. */
function readies(s: Stance, kind: Burden, since: number) {
  const low = LAID[kind];
  if (kind === 'sheaf') {
    const takes = ramp(since, 0.45, 0.95), winds = ramp(since, 1.0, 2.0), pulls = spell(since, 2.0, 2.12, 2.25, 2.45), sets = ramp(since, 2.3, 2.75), turns = winds * 4 * Math.PI, at = mid(path(takes, [0, 0.60, 0, 0.06], [0.5, 0.40, 0.40, 0.36], [1, 0.02, 0.50, 0.44]), low.at, sets);
    s.toward(ramp(since, 0.05, 0.5), (o) => {
      kneel(o, 0.52, 0); o.gaze = 0; o.head.set([0.62, 0, 0]); o.trunk[1] = 0.10 * Math.sin(turns); o.trunk[2] = -0.06 * pulls;
      o.reach(0, at[0] + 0.17 + 0.07 * pulls, at[1] + 0.10 + 0.04 * pulls, at[2] - 0.02, [0.9, -0.2, -0.4]).reach(1, at[0] - 0.19 + 0.055 * (1 - Math.cos(turns)) - 0.05 * pulls, at[1] + 0.05 - 0.05 * Math.sin(turns) + 0.06 * pulls, at[2] - 0.04 + 0.08 * Math.sin(turns), [-0.9, -0.2, -0.4]);
      o.toward(1 - takes, (q) => { q.trunk.set([1.12, 0.85, 0]); q.head.set([0.70, 0.62, 0]); q.reach(0, at[0], at[1] + 0.17, at[2], [0.9, 0.2, -0.5]).reach(1, 0.12, 0.56, 0.42, [-0.6, -0.5, 0.6]); }).nudge(1, -0.06 * takes * (1 - takes) * 4, 0, 0.09 * takes * (1 - takes) * 4);
    });
    s.prop(takes < 0.5 ? 'gavel' : 'sheaf', 'ground', at, { dir: mid([0, 0, 1], [0, 1, TIPPED * sets], takes), edge: [takes < 0.5 ? -1 : 1, 0, 0], size: 0.8 + 0.3 * takes, along: takes < 0.5 ? 0 : 0.36, moves: true });
    if (since > 0.97 && since < 2.45) { s.cord('right', [at[0], at[1] + 0.02, at[2] - 0.05], 1.05, true); if (since > 2) s.cord('left', [at[0], at[1] + 0.02, at[2] - 0.05], 1.02, true); }
    return;
  }
  const hay = kind === 'hay', down = ramp(since, 0.05, 0.5), out = hay ? (0.5 - 0.5 * Math.cos(since * Math.PI * 2 / 0.9)) * (1 - ramp(since, 2.5, 2.7)) : 0, size = hay ? 0.25 + 0.75 * ramp(since, 0.2, 2.7) : ramp(since, 0, 0.35);
  s.toward(down, (o) => { bows(o); o.trunk[0]! += 0.08 * out; for (const i of [0, 1] as const) o.reach(i, low.at[0] + (i ? -1 : 1) * (WIDE[kind] + 0.16 * out), low.at[1] + 0.02 - 0.05 * out, low.at[2] - 0.06, [i ? -0.9 : 0.9, -0.1, -0.5]); });
  s.prop(hay ? 'hay' : 'sack_full', 'ground', [low.at[0], low.at[1] * size, low.at[2]], { ...low, size: Math.max(0.02, low.size * size), moves: true });
}
/** Gets it ready and lifts it up. */
function lifts(s: Stance, kind: Burden, since: number, gait: Gait) {
  const over = ramp(since, READY[kind] - 0.45, READY[kind]);
  if (over < 1) readies(s, kind, since);
  s.toward(over, (o) => { o.props.length = 0; heaves(o, kind, HELD * (1 - Math.max(0, since - READY[kind]) / HEAVES), gait); });
  if (kind === 'sheaf') for (const i of [0, 1] as const) s.shift(i, 0, (i ? 0.16 : 0.24) * over * (1 - over), 0);
}
/** How high up they pat it when it is on the ground, how far they bend for that, and how far their hips go down. */
const PATS: Record<Burden, readonly [number, number, number]> = { sheaf: [0.70, 0.50, -0.05], hay: [0.45, 0.86, -0.15], sack: [0.56, 0.72, -0.10] };
/** Gets it off their back, lets go of it and gives it a pat. What they put down is gone in the end. */
function lays(s: Stance, kind: Burden, since: number) {
  const pats = spell(since, LAYS - 0.55, LAYS - 0.25, LAYS + 0.25, LAYS + 0.55), [high, lean, low] = PATS[kind], at = LAID[kind].at;
  heaves(s, kind, Math.min(1, since / LAYS), LEVEL, 1 - 0.97 * ramp(since, LAYS + 0.45, LAYS + 0.85));
  s.toward(pats, (o) => { o.foot(0, { x: 0.16, z: 0.03, turn: 0.2 }).foot(1, { x: -0.16, z: -0.02, turn: -0.2 }); o.trunk.set([lean, 0.10, 0]); o.hip.set([0, low, -0.08]); o.gaze = 0; o.head.set([0.55, 0, 0]); o.reach(1, at[0] - (kind === 'sheaf' ? 0.15 : 0.04), high + 0.05 * Math.abs(Math.sin((since - LAYS) * 11)), at[2] - 0.08, [-0.8, -0.3, -0.5]).reach(0, 0.19, 0.60, 0.20, [0.9, 0.1, -0.4]); });
}
/** So many rounds until somebody needs a rest, which takes the last two of them; and the one before this one in which they really did something. */
const until = (seed: number) => 7 + Math.floor(seed * 3), before = (n: number, every: number) => n - (n % every === 0 ? 3 : n % every === every - 1 ? 2 : 1);

/** What they do where they are, and how they have the tool for it with them on the way there. */
const onTheWay = (bears: (s: Stance, b: Beat) => void, works: Clip['pose']): Clip['pose'] => (s, b) => { if (b.busy > 0) bears(s, b); s.toward(1 - b.busy, (o) => { o.props.length = 0; works(o, b); }); };
/** Is one of their hands further up than that? */
const above = (e: Scene, i: 0 | 1, up: number) => e.hand(i)[1] > e.at(0, up, 0)[1];

export const FIELDS: Partial<Record<Act, Clip>> = {
  // up with it, down into the soil, and back towards the feet. Every now and then they lean on it
  hoe: {
    round: 2.3,
    pose(s, { u, n, seed, t }) {
      const every = until(seed), rest = (n % every) - (every - 2) + u, works = rest < 0, last = before(n, every), at = (k: number) => 0.01 + 0.09 * Math.sin(k * 2.4 + seed * 9), from = at(last), x = works ? from + (at(n) - from) * ramp(u, 0, 0.3) : from, v = works ? u : 0;
      const up = v < 0.42 ? ramp(v, 0.02, 0.34) : v < 0.52 ? 1 - ((v - 0.42) / 0.10) ** 2 : 0, down = v < 0.42 ? 0 : v < 0.52 ? ((v - 0.42) / 0.10) ** 2 : 1 - ramp(v, 0.60, 0.92), jolt = v > 0.52 && v < 0.62 ? Math.sin((v - 0.52) * 130) * (0.62 - v) * 0.12 : 0;
      s.foot(0, { x: 0.17, z: 0.17, turn: 0.18, pitch: -0.18 * spell(v, 0.1, 0.3, 0.40, 0.47) }).foot(1, { x: -0.18, z: -0.17, turn: -0.42, pitch: 0.30 * down });
      // the iron lies in front of their feet, with the earth it has brought there
      s.hip.set([0, -0.05, -0.14]); s.trunk.set([0.34, 0.04, 0]); s.gaze = 0; s.head.set([0.55, 0, 0]); till(s, x, -0.02, 0.52, 0.88);
      s.toward(up, (o) => { o.hip.set([-0.02, 0, 0]); o.trunk.set([-0.05, -0.20, 0.03]); o.head.set([0.26, 0, 0]); till(o, 0.01, 1.55, 1.14, -1.05); });
      s.toward(down, (o) => { o.hip.set([-0.01, -0.12, -0.13]); o.trunk.set([0.55 + jolt, 0.06, 0]); o.head.set([0.60 + jolt, 0, 0]); till(o, x, -0.05, 0.88, 0.60); });
      s.jaw = 0.03 + 0.14 * spell(v, 0.40, 0.48, 0.55, 0.7);
      for (const i of [0, 1] as const) s.nudge(i, 0, 0, (v < 0.42 ? 0.27 : 0.15) * up * (1 - up)); // the end of the handle has to get past the belly
      const idle = spell(rest, 0.02, 0.30, 1.70, 1.97);
      s.toward(idle, (o) => { // the iron on the ground, one hand on the other end of the handle, and one foot in front of the other
        const aches = (Math.floor(n / every) + Math.floor(seed * 2)) % 2 > 0, k = spell(rest, 0.40, 0.58, 1.00, 1.20), sky = spell(rest, 1.16, 1.32, 1.50, 1.68);
        o.foot(0, { x: -0.10, y: 0.01, z: 0.07, pitch: 0.95, turn: -0.35, knee: [0.15, 0.6, 1], firm: 0 });
        o.hip.set([-0.10, -0.02, -0.04]); o.trunk.set([0.08 - (aches ? 0.24 + 0.03 * Math.sin(t * 5) : 0) * k, -0.04, 0.17 - 0.06 * k]); o.head.set([0.10 - 0.24 * (aches ? k : 0) - 0.50 * sky, 0.10 + (seed < 0.5 ? 0.5 : -0.5) * sky, -0.06]);
        o.wield([-0.36, 1.035, 0.20], [0.02, -1, 0.05], [-0.92, 0, -0.38], undefined, LEAN, [[0.8, -0.6, 0.1], [-0.9, -0.4, -0.3]]);
        o.jaw = aches ? 0.14 * k : 0.03;
        if (aches) o.hand(0, ...path(k, [0, 0.262, 0.125, 0.055], [0.45, 0.305, 0.12, -0.08], [1, 0.085, 0.13 + 0.02 * Math.sin(t * 5), -0.19]), [1, -0.1, -0.5]);
        else o.hand(0, ...path(k, [0, 0.262, 0.125, 0.055], [0.5, 0.33, 0.50, 0.24], [1, keys(rest, [0.56, 0.05], [0.98, 0.19]), 0.80, 0.25]), [1, 0.2, 0.1]);
      });
      s.shift(0, 0, 0.28 * idle * (1 - idle), 0).nudge(0, 0.10 * idle * (1 - idle), 0, 0.36 * idle * (1 - idle));
      // what it breaks loose comes along with it, and a lump of it flies off
      const comes = ramp(v, 0.60, 0.92), side = Math.sin(n * 5.1 + seed * 20) > 0 ? 1 : -1, was = Math.sin(last * 5.1 + seed * 20) > 0 ? 1 : -1;
      if (last >= 0) { s.prop('tilth', 'ground', [from, 0, 0.44], { size: 1.01 - ramp(v, 0.74, 0.98), edge: [1, 0, 0.12] }); if (v < 0.5) s.prop('clod', 'ground', [from + was * 0.36, 0, 0.64], { size: 1.01 - ramp(v, 0.30, 0.48), edge: [1, 0, was] }); }
      if (v < 0.52) return;
      const f = Math.min(1, (v - 0.52) / 0.17), roll = 1 - (1 - f) ** 2;
      s.prop('tilth', 'ground', [x, 0, 0.80 - 0.36 * comes], { size: 0.45 * ramp(v, 0.51, 0.55) + 0.55 * comes, edge: [1, 0, 0.12], moves: true });
      s.prop('clod', 'ground', [x + side * 0.36 * f, 0.02 + 1.9 * f * (1 - f) - 0.02 * f, 0.84 - 0.20 * f], { dir: [side * Math.sin(6.283 * roll), Math.cos(6.283 * roll), 0], edge: [Math.cos(6.283 * roll), -side * Math.sin(6.283 * roll), side * f], moves: true });
    },
    cues: [[0.52, (e) => {
      const every = until(e.seed); if (e.n % every >= every - 2) return;
      const at = e.at(0, 0.02, 0.82), v = soil(e, 0, 0.85);
      e.audio.dig('dirt', ...at, 0.26 + 0.08 * Math.sin(e.n * 2.1)); e.fx.peck(...at, -e.ahead[0] * 0.3, 1, -e.ahead[1] * 0.3, v, 6);
    }], [0.66, (e) => { const every = until(e.seed); if (e.n % every < every - 2) e.audio.dig('gravel', ...e.at(0, 0, 0.6), 0.06); }]],
  },
  // the right hand goes into the basket and sends the seeds out in a wide arc, from the left to the right, with half a step to go with it
  sow: {
    round: 2.2, bare: true,
    pose: onTheWay((s, { t }) => { s.hand(0, 0.355, 0.225 + 0.006 * Math.sin(t * 1.3), 0.29, [1, -0.5, -0.5]); s.prop('seedlip', 'trunk', [0, 0, 0]); }, (s, { u, n, seed, t }) => {
      const looks = n % 7 === 5 ? spell(u, 0.06, 0.24, 0.72, 0.94) : 0, step = ramp(u, 0.16, 0.38) - ramp(u, 0.70, 0.92), wide = spell(u, 0.16, 0.34, 0.36, 0.56) - 1.25 * spell(u, 0.38, 0.58, 0.68, 0.96), push = spell(u, 0.34, 0.48, 0.64, 0.90);
      s.foot(0, { x: 0.14, y: 0.05 * (arc(u, 0.16, 0.38) + arc(u, 0.70, 0.92)), z: 0.02 + 0.17 * step, turn: 0.10, pitch: -0.20 * arc(u, 0.22, 0.44) }).foot(1, { x: -0.14, z: -0.05, turn: -0.28, pitch: 0.42 * push });
      s.hip.set([0.02 - 0.05 * wide, -0.03 - 0.015 * push, -0.02 + 0.10 * push]); s.trunk.set([0.09 + 0.05 * push, 0.04 + 0.42 * wide, -0.03]);
      s.gaze = 0.2; s.head.set([0.38 - 0.24 * push, 0.18 - 0.42 * push, 0]);
      s.hand(0, 0.355, 0.225 + 0.006 * Math.sin(t * 1.3), 0.29, [1, -0.5, -0.5]);
      s.hand(1, ...path(u, [0.02, 0.00, 0.205, 0.285], [0.12, 0.05, 0.195, 0.290], [0.33, 0.09, 0.47, 0.325], [0.45, -0.25, 0.43, 0.480], [0.58, -0.66, 0.44, 0.240], [0.68, -0.67, 0.40, 0.180], [0.99, 0.00, 0.205, 0.285]), [-0.8, -0.7, -0.3]);
      s.prop('seedlip', 'trunk', [0, 0, 0]);
      s.toward(looks, (o) => { // lets some of them run through the fingers
        o.foot(0, { x: 0.14, z: 0.02, turn: 0.10 }).foot(1, { x: -0.14, z: -0.05, turn: -0.28 }); o.hip.set([0, -0.02, -0.02]); o.trunk.set([0.06, 0.06, 0]); o.head.set([0.44, 0.02, 0.12]);
        o.hand(1, 0.02 + 0.012 * Math.sin(t * 9), 0.43, 0.335, [-0.9, -0.4, -0.2]);
      });
      if (looks > 0.6) for (const k of [0, 1, 2]) { const f = (t * 1.8 + k / 3) % 1; s.prop('grains', 'trunk', [0.04, 0.39 - 0.19 * f * f, 0.37], { size: 0.38, edge: [Math.cos(k * 2), 0, Math.sin(k * 2)] }); }
      if (looks > 0.01 || n % 7 === 5) return;
      for (const k of [0, 1, 2, 3]) { // it takes them a moment to get to the ground, each handful where the hand was when it let go
        const f = (u - 0.40 - 0.045 * k) / 0.30;
        if (f <= 0 || f >= 1) continue;
        const a = 0.55 - 0.48 * k + 0.1 * Math.sin(n * 2 + seed * 9), r = 0.50 + 1.25 * f;
        s.prop('grains', 'ground', [Math.sin(a) * r - 0.05, 1.18 + 0.30 * f - 1.46 * f * f, Math.cos(a) * r], { size: 0.45 + 1.5 * f, edge: [Math.cos(k + f * 2), 0, Math.sin(k + f * 2)], moves: true });
      }
    }),
    cues: [[0.08, (e) => { if (e.n % 2 === 0 && above(e, 1, 0.85)) e.audio.dig('gravel', ...e.at(0.05, 0.95, 0.3), 0.07); }], [0.48, (e) => {
      if (e.n % 7 === 5 || !above(e, 1, 0.85)) return;
      e.audio.play('whisk', ...e.at(-0.3, 1.1, 0.5), 0.07, 1.3 + 0.1 * Math.sin(e.n * 2.3));
      for (const side of [0.3, -0.5]) e.fx.crumbs(...e.at(side, 1.0, 0.9), 'seeds');
    }], [0.74, (e) => { if (e.n % 7 !== 5 && above(e, 1, 0.85)) e.audio.dig('sand', ...e.at(0, 0, 1.6), 0.05); }]],
  },
  // on hands and knees between the rows: pulls it out, sits back to shake off the earth, and throws it onto a heap
  weed: {
    round: 3.1, bare: true,
    pose(s, { u, n, seed }) {
      const spots: readonly V3[] = [[-0.17, 0, 0.50], [-0.34, 0, 0.56], [-0.22, 0, 0.42], [-0.42, 0, 0.47]], k = n % 4, p = spots[k]!, rests = n % 6 === 5;
      const tug = spell(u, 0.24, 0.28, 0.36, 0.40), up = rests ? 0 : spell(u, 0.37, 0.50, 0.78, 0.99), shake = spell(u, 0.49, 0.53, 0.61, 0.65), away = spell(u, 0.64, 0.75, 0.81, 0.93);
      kneels(s, 0); s.gaze = 0;
      s.trunk.set([1.42 - 0.10 * tug, -0.12, 0]); s.head.set([1.12, -0.10, 0]);
      s.reach(0, 0.20, 0.065, 0.46, [0.9, 0.2, -0.5]).reach(1, ...path(u, [0.02, -0.16, 0.16, 0.44], [0.17, p[0], 0.10, p[2]], [0.24, p[0], 0.075, p[2]], [0.37, p[0], 0.095, p[2] - 0.01], [0.50, p[0], 0.095, p[2] - 0.01], [0.76, -0.16, 0.16, 0.44]), [-0.9, 0.2, -0.5]);
      s.nudge(1, 0, 0.007 * tug * Math.sin(u * 190), 0.007 * tug * Math.sin(u * 190));
      s.toward(up, (o) => {
        kneels(o, 1); o.trunk.set([0.50 - 0.08 * away, 0.05 - 0.40 * away, 0.05 * away]); o.head.set([0.62 - 0.25 * away, -0.02 - 0.50 * away, 0]);
        o.reach(0, 0.17, 0.40, 0.13, [0.9, 0.2, -0.5]);
        o.hand(1, ...path(u, [0.50, -0.13, 0.30, 0.36], [0.64, -0.13, 0.30, 0.36], [0.69, -0.16, 0.38, 0.34], [0.76, -0.46, 0.24, 0.29], [0.83, -0.46, 0.20, 0.27], [0.95, -0.20, 0.25, 0.33]), [-0.8, -0.3, -0.5]);
        o.nudge(1, 0.012 * shake * Math.sin(u * 118), 0.026 * shake * Math.sin(u * 118), 0.014 * shake * Math.sin(u * 118 + 1));
      });
      const sits = rests ? spell(u, 0.02, 0.24, 0.74, 0.97) : 0;
      s.toward(sits, (o) => { // sits up, wipes the forehead and has a look at how much is left
        kneels(o, 1); o.trunk.set([0.10, 0.04, 0]); o.head.set([0.06, keys(u, [0.34, 0.06], [0.50, 0.55], [0.70, -0.40]), 0.05]);
        o.reach(0, 0.17, 0.40, 0.13, [0.9, 0.2, -0.5]).hand(1, keys(u, [0.28, -0.05], [0.66, -0.19]), 0.80, 0.25, [-1, 0.2, 0.1]);
      });
      kneels(s, 1 - (1 - up) * (1 - sits));
      spots.forEach((q, i) => { // what has been pulled out comes up again before they get there once more
        const gone = (k - i + 4) % 4, grows = gone === 0 ? (u < 0.25 || rests ? 1 : 0) : n < gone ? 1 : gone === 1 ? 0 : ramp(gone - 2 + u, 0, 2);
        if (grows > 0.02) s.prop('weed', 'ground', q, { size: (1.2 + 0.2 * Math.sin(i * 2.1 + seed * 7)) * grows, edge: [Math.cos(i * 1.7), 0, Math.sin(i * 1.7)] });
      });
      const size = 1.2 + 0.2 * Math.sin(k * 2.1 + seed * 7), way: V3 = [Math.cos(k * 1.7), 0, Math.sin(k * 1.7)], f = (u - 0.76) / 0.11, grown = (r: number) => 0.62 + 0.6 * (1 - Math.exp(-r / 6));
      if (!rests && u >= 0.25 && f < 0) s.prop('weed', 'right', [0, 0, 0], { size, along: 0.07, dir: [-0.5 * away, 1 - 0.3 * away, 0.45 * up], edge: way });
      else if (!rests && f >= 0 && f < 1) s.prop('weed', 'ground', [-0.55, 0.42 + 0.7 * f * (1 - f) - 0.34 * f, 0.02 * f], { size, dir: [-Math.sin(0.5 + 2.2 * f), Math.cos(0.5 + 2.2 * f), 0.2], edge: way, moves: true });
      s.prop('weeds', 'ground', [-0.55, 0, 0.02], { size: grown(n) + (grown(n + 1) - grown(n)) * ramp(u, 0.85, 0.92), edge: [Math.cos(seed * 6), 0, Math.sin(seed * 6)] });
    },
    cues: [[0.41, (e) => { if (e.n % 6 === 5) return; const at = e.at(0, 0.06, 0.56); e.audio.dig('grass', ...at, 0.16 + 0.05 * Math.sin(e.n * 2.3)); e.fx.peck(...at, 0, 1, 0, soil(e, 0, 0.5), 3); }], [0.56, (e) => { if (e.n % 6 === 5) return; const at = e.at(-0.15, 0.28, 0.48); e.audio.dig('sand', ...at, 0.07); e.fx.peck(...at, 0, -1, 0, B.DIRT, 3); }], [0.88, (e) => { if (e.n % 6 !== 5) e.audio.dig('grass', ...e.at(-0.55, 0.1, 0), 0.06); }]],
  },
  // a spade: into the ground with a foot on it, out with a lump of earth, and over with that on their left side
  dig: {
    round: 4.3,
    pose(s, { u, n }) {
      const rests = n % 5 === 4, v = rests ? 0 : u, on = spell(v, 0.10, 0.19, 0.34, 0.43), falls = (v - 0.715) / 0.07;
      const [hx, hy, hz, lean, turn, x, y, z, below, left, over] = flow(DIGS.set, [ramp(v, 0.02, 0.10), DIGS.down], [ramp(v, 0.22, 0.32), DIGS.press], [ramp(v, 0.36, 0.45), DIGS.tear], [ramp(v, 0.42, 0.52), DIGS.scoop], [ramp(v, 0.48, 0.60), DIGS.lift], [ramp(v, 0.54, 0.68), DIGS.side], [ramp(v, 0.66, 0.74), DIGS.over], [ramp(v, 0.76, 0.805), DIGS.pat], [ramp(v, 0.815, 0.87), DIGS.side], [ramp(v, 0.825, 0.905), DIGS.swing], [ramp(v, 0.875, 0.95), DIGS.tear], [ramp(v, 0.91, 0.998), DIGS.set]) as Dig;
      const foot = (k: number): V3 => mid([-0.16, 0, 0.13], [-0.11, y + 0.43, z - 0.12], k), [fx, fy, fz] = foot(on);
      s.foot(0, { x: 0.19, z: -0.13, turn: 0.45, pitch: 0.28 * spell(v, 0.22, 0.32, 0.36, 0.44) }).foot(1, { x: fx, y: fy + 0.10 * on * (1 - on), z: fz, pitch: 0.12 * on, turn: -0.08, knee: [-0.12 - 0.2 * on, 1, 1], firm: on > 0.01 ? 0 : 1 });
      s.hip.set([hx, hy, hz]); s.trunk.set([lean, turn, 0]); s.gaze = 0; s.head.set([0.58 - 0.10 * spell(v, 0.5, 0.6, 0.8, 0.95), 0.05 + 0.55 * spell(v, 0.53, 0.68, 0.84, 0.97), 0]); s.jaw = 0.03 + 0.12 * spell(v, 0.24, 0.3, 0.34, 0.4);
      const [way, up] = spade(s, [x, y, z], below, left, over);
      const idle = rests ? spell(u, 0.02, 0.22, 0.78, 0.98) : 0;
      s.toward(idle, (o) => { // one foot and one hand on the spade
        o.foot(1, { x: -0.20, y: 0.40, z: 0.36, pitch: 0.05, turn: -0.15, knee: [-0.4, 1, 0.8], firm: 0 }); o.hip.set([0.04, -0.01, 0]); o.trunk.set([0.14, 0.02, 0.06]); o.head.set([0.10, keys(u, [0.3, 0.1], [0.45, 0.55], [0.55, 0.55], [0.72, -0.5]), 0]);
        spade(o, [-0.14, -0.05, 0.48], 1.48, 0, 0, true); const k = spell(u, 0.22, 0.34, 0.46, 0.58);
        o.hand(0, ...path(k, [0, 0.262, 0.125, 0.055], [0.5, 0.33, 0.50, 0.24], [1, keys(u, [0.32, 0.05], [0.48, 0.19]), 0.80, 0.25]), [1, 0.2, 0.1]);
      }).nudge(0, 0.10 * idle * (1 - idle), 0, 0.30 * idle * (1 - idle));
      // the earth: where they dig, what is on the blade, and what lies beside them
      s.prop('dug', 'ground', [0, 0, 0.60], { edge: [1, 0, 0.1] }).prop('dug', 'ground', [0.70, 0, 0.62], { size: 0.72 + 0.4 * (1 - Math.exp(-n / 5)), edge: [0.5, 0, 1] });
      if (v > 0.40 && falls < 0) s.prop('sod', 'right', [way[0] * 0.53 + up[0] * 0.02, way[1] * 0.53 + up[1] * 0.02, way[2] * 0.53 + up[2] * 0.02], { dir: up, edge: [way[2], 0, -way[0]], size: ramp(v, 0.38, 0.47) });
      else if (falls >= 0 && v < 0.95) { const f = Math.min(1, falls), flat = ramp(v, 0.785, 0.82); s.prop('sod', 'ground', [0.67, 0.56 * (1 - f * f) + 0.14 * f, 0.56 + 0.05 * f], { dir: [0.9 * Math.sin(2.6 * f), Math.cos(2.6 * f), 0.4 * Math.sin(2.6 * f)], edge: [0.9, 0, -0.4], size: 1 - 0.35 * flat - 0.63 * ramp(v, 0.86, 0.95), moves: true }); }
    },
    cues: [[0.27, (e) => { if (e.n % 5 !== 4) { const at = e.at(0, 0.1, 0.55); e.audio.dig('dirt', ...at, 0.24 + 0.06 * Math.sin(e.n * 2.3)); e.fx.peck(...at, 0, 1, 0, soil(e, 0, 0.8), 3); } }], [0.45, (e) => { if (e.n % 5 !== 4) { const at = e.at(0, 0.15, 0.75); e.audio.dig('gravel', ...at, 0.16); e.fx.peck(...at, 0, 1, 0, soil(e, 0, 0.8), 6); } }], [0.78, (e) => { if (e.n % 5 !== 4) { const at = e.at(0.68, 0.12, 0.6); e.audio.place('dirt', ...at, 0.20); e.fx.peck(...at, 0, 1, 0, soil(e, 0, 0.8), 5); } }], [0.806, (e) => { if (e.n % 5 !== 4) e.audio.dig('dirt', ...e.at(0.68, 0.1, 0.6), 0.10); }]],
  },
  // bent down at the edge of the wheat, which begins half a metre ahead: a handful of stalks, a pull with the sickle, and onto the others beside them
  reap: {
    round: 3.6, bare: true,
    pose: onTheWay((s, { m, far }) => { if (far > 0.5) put(s, burden(m.thing), laden(s, burden(m.thing), LEVEL)); else s.prop('sickle', 'right', [0, 0, 0], { dir: [0.05, -0.45, 0.9], edge: [0.1, 0.9, 0.45] }); }, (s, { u, n, seed, m, since, far }) => {
      if (far > 0.5) { lays(s, burden(m.thing), since); return; }
      const rests = n % 6 === 5, v = rests ? 0 : u, cut = v < 0.30 ? 0 : v < 0.37 ? ((v - 0.30) / 0.07) ** 2 : 1, off = 0.07 * Math.sin(n * 2.4 + seed * 9) * spell(v, 0.05, 0.2, 0.5, 0.65), lay = spell(v, 0.52, 0.70, 0.78, 0.96);
      const [hx, hy, hz, lean, turn, lx, ly, lz, rx, ry, rz] = flow(REAPS.out, [ramp(v, 0.03, 0.17), REAPS.grip], [ramp(v, 0.13, 0.26), REAPS.hook], [cut, REAPS.cut], [ramp(v, 0.40, 0.55), REAPS.up], [ramp(v, 0.50, 0.70), REAPS.lay], [ramp(v, 0.76, 0.985), REAPS.out]) as Dig;
      s.foot(0, { x: 0.17, z: 0.14, turn: 0.20 }).foot(1, { x: -0.18, z: -0.15, turn: -0.30, pitch: 0.20 });
      s.hip.set([hx, hy, hz]); s.trunk.set([lean, turn, 0]); s.gaze = 0; s.head.set([0.72, -0.05 + 0.60 * lay, 0]);
      s.reach(0, lx + off, ly, lz, [0.8, 0.1, -0.5]).reach(1, rx + off, ry, rz, [-0.8, 0.2, -0.5]);
      // the blade gets behind the stalks and comes back through them
      const hooks = spell(v, 0.10, 0.24, 0.42, 0.56), turns = ramp(v, 0.31, 0.40), idle = rests ? spell(u, 0.03, 0.24, 0.76, 0.98) : 0;
      s.prop('sickle', 'right', [0, 0, 0], { dir: mid(mid([0.15, -0.35, 0.92], mid([0.30, 0.04, 0.95], [0.72, 0.04, 0.68], turns), hooks), [-0.10, -0.80, 0.55], idle), edge: mid(mid([0.9, 0.2, 0], mid([0.95, 0, -0.30], [0.68, 0, -0.72], turns), hooks), [0.10, 0.60, 0.80], idle) });
      if (v > 0.355 && v < 0.765) s.prop('stalks', 'left', [0, 0, 0], { dir: mid([0.02, 1, 0.05 + 0.25 * ramp(v, 0.36, 0.42)], [-0.06, 0.02, 1], ramp(v, 0.54, 0.71)), edge: [1, 0.1, 0], along: 0.17, size: 1 });
      const heap = (k: number) => (k ? 0.52 + 0.55 * (1 - Math.exp(-k / 6)) : 0.02); s.prop('gavel', 'ground', [0.60, 0, 0.06], { size: heap(n) + (heap(n + 1) - heap(n)) * ramp(v, 0.75, 0.78), dir: [0, 0, 1], edge: [-1, 0, 0] });
      s.toward(idle, (o) => { // stands up straight for once
        o.hip.set([0.02, -0.02, 0.02]); o.trunk.set([-0.10, 0.10, 0]); o.head.set([0.02 - 0.20 * spell(u, 0.55, 0.62, 0.70, 0.76), keys(u, [0.3, 0.1], [0.5, 0.5], [0.72, -0.4]), 0]); o.arm(1, 0.10, 0.16, 0.45);
        o.hand(0, ...path(u, [0.26, 0.05, 0.80, 0.25], [0.46, 0.19, 0.80, 0.25], [0.60, 0.32, 0.30, 0.14], [0.70, 0.262, 0.125, 0.055]), [1, 0.2, 0.1]);
      });
    }),
    cues: [[0.335, (e) => { if (e.far > 0.5) { if (e.n === 0) { const at = e.at(0, 0.05, 0.6); e.audio.place(NOISE[burden(e.held)], ...at, 0.26); e.fx.dust(...at, soil(e, 0, 0.6), 4); } return; } if (e.n % 6 === 5 || above(e, 1, 0.6)) return; const at = e.at(0.05, 0.32, 0.55); e.audio.play('shear', ...at, 0.13, 0.8 + 0.1 * Math.sin(e.n * 2.1)); e.audio.dig('grass', ...at, 0.20); e.fx.peck(...at, -e.ahead[0] * 0.5, 0.6, -e.ahead[1] * 0.5, B.crop('wheat', 7), 4); }], [0.57, (e) => { if (e.far > 0.5 && e.n === 0) e.audio.dig(NOISE[burden(e.held)], ...e.at(0, 0.5, 0.5), 0.09); }], [0.765, (e) => { if (e.far < 0.5 && e.n % 6 !== 5 && !above(e, 1, 0.6)) { const at = e.at(0.58, 0.12, 0.3); e.audio.place('grass', ...at, 0.14); e.fx.peck(...at, 0, 1, 0, B.crop('wheat', 7), 2); } }]],
  },
  // a large scythe: wide swings from the right to the left, the whole trunk goes with them. After seven of them it needs its stone
  mow: {
    round: 2.1, bare: true,
    pose: onTheWay((s, { m }) => { const up = 0.008 * Math.abs(Math.sin(m.stride)); s.trunk[0]! += 0.04; s.hand(1, -0.255, 0.475 + up, 0.27, [-0.8, -0.8, 0]); s.prop('scythe', 'trunk', [0.384, 1.266 + up, -0.115], { dir: [-0.525, -0.555, 0.645], edge: [0.704, -0.709, -0.037] }); }, (s, { u, n, seed, t }) => {
      const turn = n % 9, whets = turn > 6, r = whets ? turn - 7 + u : 0, v = whets ? 0 : u, swing = ramp(v, 0.06, 0.44), back = ramp(v, 0.52, 0.985), a = -0.98 + 2.0 * swing - 2.0 * back, free = spell(v, 0.44, 0.56, 0.84, 0.97), fast = arc(v, 0.08, 0.42);
      const c = Math.cos(a), q = Math.sin(a), around = (x: number, y: number, z: number): V3 => [x * c + z * q, y, -x * q + z * c];
      s.foot(0, { x: 0.20, y: 0.035 * arc(v, 0.55, 0.72), z: 0.06 + 0.05 * ramp(v, 0.10, 0.4) - 0.05 * ramp(v, 0.55, 0.72), turn: 0.30 }).foot(1, { x: -0.21, y: 0.035 * arc(v, 0.74, 0.92), z: -0.07, turn: -0.30, pitch: 0.16 * ramp(v, 0.2, 0.44) * (1 - ramp(v, 0.55, 0.75)) });
      s.hip.set([0.07 * a, -0.085 - 0.03 * fast, -0.05]); s.trunk.set([0.36 + 0.05 * fast, 0.88 * a, 0.05 * a]); s.gaze = 0; s.head.set([0.50, 0.62 * a, 0]); s.jaw = 0.03 + 0.07 * fast;
      // the scythe goes around them, flat above the ground, and a little higher on its way back
      const up = 0.11 * free, stands = spell(r, 0.06, 0.36, 1.68, 1.96), th = 2.53 * stands;
      s.reach(0, ...around(0.20, 1.03 + up, 0.35), [0.8, 0.2, -0.6]).reach(1, ...around(-0.21, 0.77 + up, 0.42), [-0.8, -0.3, -0.5]);
      const at: V3 = path(stands, [0, 0, up, 0], [0.5, -0.06, 0.34, 0.95], [1, -0.12, 0.83, 1.24]), side = mid(around(1, 0, 0), [1, 0, 0], ramp(stands, 0, 0.5)), ahead = mid(around(0, 0, 1), [0, 0, 1], ramp(stands, 0, 0.5));
      s.prop('scythe', 'ground', at, { dir: [ahead[0] * Math.sin(-th), Math.cos(th), ahead[2] * Math.sin(-th)], edge: side, moves: true });
      if (whets) s.toward(ramp(stands, 0, 0.9), (o) => { // the blade up in front of them; the left hand holds it, and the stone goes along it on this side and on that
        const k = r * 9.5 * Math.PI, w = ramp(r, 0.34, 0.46) * (1 - ramp(r, 1.52, 1.64)), x = -0.20 + 0.15 * Math.cos(k), far = Math.sin(k * 0.5) > 0 ? 1 : -1;
        o.hip.set([0, -0.015, -0.02]); o.trunk.set([0.04, 0.05, 0]); o.head.set([0.30, -0.10, 0.06]);
        o.reach(0, 0.33, 1.335, 0.44, [0.9, -0.5, 0]).reach(1, mid([-0.27, 0, 0], [x, 0, 0], w)[0], 0.96 + 0.43 * w, 0.20 + (0.18 + 0.02 * far) * w, [-0.9, -0.4, 0]);
        if (w > 0.02) o.prop('scythe_stone', 'right', [0.07, 0.01, 0.02], { dir: [0.95, 0.1 * far, 0.2], edge: [0, 1, 0] });
      });
      // what has been cut goes along with the blade and lies in a row on their left side then
      const row = (k: number) => 0.55 + 0.45 * (1 - Math.exp(-k / 6)), at2 = n - Math.floor(n / 9) * 2 - Math.max(0, turn - 7);
      s.prop('swath', 'ground', [0.86, 0, 0.42], { size: row(at2) + (row(at2 + 1) - row(at2)) * ramp(v, 0.38, 0.5), edge: [1, 0, 0.25 - 0.3 * seed] });
      if (v > 0.14 && v < 0.52) { const b = a + 0.14, k = ramp(v, 0.14, 0.36) * (1 - ramp(v, 0.42, 0.52)); s.prop('swath', 'ground', [Math.sin(b) * 0.98, 0.01, Math.cos(b) * 0.98], { size: 0.02 + 0.55 * k, edge: [Math.cos(b - 1.2), 0, -Math.sin(b - 1.2)], moves: true }); }
    }),
    cues: [
      [0.20, (e) => { if (e.n % 9 < 7 && !above(e, 1, 1)) { const at = e.at(0.05, 0.1, 1.0), v = e.voxel(0, 0.4, 1.0), id = v & 255; e.audio.play('whisk', ...at, 0.15, 0.62 + 0.06 * Math.sin(e.n * 2.3)); e.fx.peck(...at, 0, 0.6, 0, id === B.FERN || id === B.TALLGRASS ? v : B.TALLGRASS, 5); } }],
      [0.27, (e) => { if (e.n % 9 < 7 && !above(e, 1, 1)) e.audio.dig('grass', ...e.at(0.4, 0.1, 0.9), 0.15 + 0.04 * Math.sin(e.n * 1.7)); }],
      ...[0.06, 0.27, 0.48, 0.69, 0.90].map((when): [number, (e: Scene) => void] => [when, (e) => { const k = e.n % 9; if (((k === 7 && when > 0.4) || (k === 8 && when < 0.5)) && above(e, 0, 1.1)) e.audio.play('whisk', ...e.at(-0.1, 1.35, 0.4), 0.06, when * 10 % 2 < 1 ? 2.3 : 2.6); }]),
    ],
  },
  // a sheaf on the shoulder, a bundle of hay on the back, or a sack that hangs down there. Somebody with a wheelbarrow fills it from the left (`far` = 1) or from the right (2), or tips it out (3); somebody with a basket empties it into what stands in front of them (4); and whoever has nothing on their back yet ties it up if it is wheat, and lifts it (5)
  haul: {
    bare: true,
    pose(s, { busy, m, t, seed, since, far }) {
      const load = cargo(m), kind = burden(m.thing), gait = { step: Math.abs(Math.sin(m.stride)) * busy, c: Math.cos(m.stride) * busy + 0.3 * Math.sin(t * 1.1 + seed * 7) * (1 - busy) }, how = Math.round(far);
      if (how === 4) empties(s, since); else if (how === 3) tips(s, since, load); else if (how > 0 && how < 3) fills(s, since, how === 1 ? 1 : -1, load ?? CARGO.hay);
      else if (how === 5 && busy < 0.5 && since < READY[kind] + HEAVES) lifts(s, kind, since, gait); else put(s, kind, laden(s, kind, gait));
    },
    cues: [
      ...[0, 1, 2, 3].flatMap((k): [number, (e: Scene) => void][] => [
        [EACH * (FIRST + k + 0.14), (e) => { const c = loading(e); if (c) e.audio.dig(c.sound, ...e.at(e.far < 1.5 ? 0.6 : -0.6, 0.85, 0), 0.14); }],
        [EACH * (FIRST + k + LIES), (e) => { const c = loading(e); if (c) e.audio.place(c.sound, ...e.at(0, 0.5, 0.85), 0.20 + 0.03 * k); }],
      ]),
      [LIFTS + 0.25, (e) => { if (tipping(e)) e.audio.play('rocks', ...e.at(0, 0.3, AXLE), 0.12, 1.1); }],
      ...[0, 1, 2].map((k): [number, (e: Scene) => void] => [SLIDES + SLIDE + FALLS + 0.07 * k, (e) => { const c = tipping(e) ? cargo({ thing: e.held }) : null, at = e.at(0.2 * (k - 1), 0.05, 1.7); if (c) { e.audio.place(c.sound, ...at, 0.30 - 0.06 * k); e.fx.dust(...at, soil(e, 0, 1.7), 3); } }]),
      [2.05, (e) => { if (tipping(e)) e.audio.play('block', ...e.at(0, 0.5, 1), 0.08, 1.2); }], [3.3, (e) => { if (tipping(e)) e.audio.place('wood', ...e.at(0, 0, 0.6), 0.16); }],
      [1.45, (e) => { if (Math.round(e.far) === 4) e.audio.dig('leaf', ...e.at(0, 0.9, 0.8), 0.20); }], ...[1.72, 1.95, 2.18].map((when, k): [number, (e: Scene) => void] => [when, (e) => { if (Math.round(e.far) === 4) e.audio.place('wood', ...e.at(0, 1.1, 0.6), 0.06 + 0.02 * k); }]),
      ...[0.85, 1.75, 2.65].map((when, k): [number, (e: Scene) => void] => [when, (e) => { const on = ties(e); if (on === 'hay' || (on === 'sheaf' && k === 0)) e.audio.dig('grass', ...e.at(0, 0.2, 0.55), 0.13 + 0.03 * k); }]), ...[1.2, 1.7, 2.06].map((when, k): [number, (e: Scene) => void] => [when, (e) => { if (ties(e) === 'sheaf') e.audio.play('rope', ...e.at(0, 0.5, 0.4), 0.05 + 0.04 * k, 1.1 + 0.15 * k); }]),
      ...(['sack', 'sheaf', 'hay'] as const).map((kind): [number, (e: Scene) => void] => [READY[kind] + 0.25, (e) => { if (ties(e) === kind) e.audio.place(NOISE[kind], ...e.at(0, 0.5, 0.5), 0.15); }]),
    ],
  },
  // a wheelbarrow: it stands on its legs as long as they do, and has its handles up and bumps along as soon as they walk
  barrow: {
    round: 1.9, bare: true,
    pose(s, { busy, m, t, seed }) {
      const q = Math.sin(m.stride), rough = Math.abs(Math.sin(m.stride * 1.7 + seed * 9)) * busy, slot = t / 13 + seed * 7, v = slot - Math.floor(slot), load = cargo(m);
      shoves(s, busy); s.jaw = 0.03 + 0.04 * Math.abs(q) * busy;
      const it = carted(AXLE, STANDS * (1 - busy) + 0.012 * busy * Math.sin(m.stride * 2), 0.022 * q * busy, 0.006 * rough);
      cart(s, it, m.stride * 0.95); grips(s, it);
      if (load) load.spots.forEach((_, i) => piece(s, it, load, i, 0.008 * Math.abs(Math.sin(m.stride * 1.7 + i)) * busy));
      s.toward(spell(v, 0.02, 0.07, 0.19, 0.25) * (1 - busy), (o) => { o.trunk.set([0.28, -0.14, 0.10]); o.hip[0]! += 0.03; o.gaze = 0.4; o.head.set([0.08, 0, 0.05]); grips(o, it).hand(1, keys(v, [0.08, 0.04], [0.17, -0.19]), 0.80, 0.25, [-1, 0.2, 0.1]); });
    },
    cues: [[0.15, (e) => { if (rolls(e)) e.audio.play('rocks', ...e.at(0, 0.2, AXLE), 0.05 + 0.02 * Math.sin(e.n * 2.1), 1.9 + 0.15 * Math.sin(e.n * 1.3 + e.seed * 9)); }], [0.55, (e) => { if (rolls(e)) e.audio.play('roll', ...e.at(0, 0.1, AXLE), 0.05, 0.62); }]],
  },
};
/** What somebody puts into a wheelbarrow at the moment, if they do. */
const loading = (e: Scene) => (e.far > 0.5 && e.far < 2.5 ? cargo({ thing: e.held }) : null), tipping = (e: Scene) => e.far > 2.5 && e.far < 3.5;
/** Is a wheelbarrow on its way? Then its handles are up. */
const rolls = (e: Scene) => above(e, 0, 0.7);
/** What somebody gets ready to lift it at the moment, if they do: their hands are down there then. */
const ties = (e: Scene) => (Math.round(e.far) === 5 && !above(e, 1, 0.95) ? burden(e.held) : null);
