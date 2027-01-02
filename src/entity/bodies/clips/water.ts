import { clamp, lerp } from '../../../core/math.ts';
import { CAN, POLE, YOKE } from '../../../render/props/water.ts';
import { EDGE, type Act } from '../../acts.ts';
import type { V3 } from '../../flesh.ts';
import type { Beat, Clip, Scene } from '../clips.ts';
import { back, bent, carry, turn, vec } from '../limbs.ts';
import { HIPS, type Stance } from '../stance.ts';
import { arc, dice, keys, mid, path, ramp, spell } from '../timing.ts';
import { bend } from './woods.ts';

/*
 * At the pond and at the well. Whoever fishes sits on the bank with the feet in the water, or stands there; the float is `far` metres ahead of them and
 * the water `level` metres above their feet, which mostly is a little below them.
 */

/** Where the rod points while they wait, and how far from its end the right hand has it, in metres. */
const WAITS: V3 = [0.05, 0.34, 0.94], GRIP = 0.17;
/** The moment the line flies out, and when the float is down on the water. */
const OFF = 0.58, lands = (far: number) => OFF + 0.34 + far * 0.05;

/** They hold the rod with the right hand; the left one helps, or lies on a knee. */
function angler(s: Stance, at: V3, way: V3, help = 0) {
  s.hand(1, ...at, [-0.7, -0.8, -0.3]);
  s.toward(help, (o) => { o.hand(0, at[0] + 0.02, at[1] - 0.05, at[2] - 0.125, [0.8, -0.7, -0.2]); });
  s.prop('pole', 'right', [0, 0, 0], { dir: way, edge: [1, 0, 0], along: GRIP, tip: POLE });
}
/** The float, and the line down to it. */
function float(s: Stance, x: number, y: number, z: number, loose = 1.004) { s.prop('float', 'ground', [x, y, z], { moves: true }).cord('tip', [x, y + 0.11, z], loose); }
/** How high the water is at the float, a little up and down. */
const swell = ({ t, level }: Beat) => level + 0.012 * Math.sin(t * 1.7) + 0.008 * Math.sin(t * 2.9 + 1);
const bites = (n: number, seed: number) => dice(n, seed) < 0.45;
/** Something moves on the water. */
function stir(e: Scene, ahead: number, k: number, loud: number, rate = 1) { const at = e.at(0, e.level, ahead); e.fx.splash(...at, k); e.audio.play(k > 0.3 ? 'flop' : 'plop', ...at, loud, rate); }

const BOTH = [0, 1] as const, out = (i: number) => (i ? -1 : 1), M = turn(), P = vec();
const slope = (s: Stance) => bent(M, s.trunk[0]!, s.trunk[1]!, s.trunk[2]!);
/** A direction that has nothing to do with how the trunk is, seen from the trunk: a rope hangs straight down, whoever it hangs from. */
const plumb = (s: Stance, x: number, y: number, z: number): V3 => { back(P, slope(s), x, y, z); return [P[0]!, P[1]!, P[2]!]; };
/** And the other way round: a direction that goes along with the trunk, seen from the ground. */
const level = (s: Stance, x: number, y: number, z: number): V3 => { carry(P, slope(s), x, y, z); return [P[0]!, P[1]!, P[2]!]; };

/** Seconds until something that sets out downwards at that speed is so many metres further down. */
const until = (down: number, deep: number) => (Math.sqrt(down * down + 19.6 * Math.max(0.02, deep)) - down) / 9.8;
/** Water on its way down from `from`, let out between the moments `on` and `off`; now it is `now`, all in seconds. It sets out with `way` metres a second and is where it belongs after `deep` metres. */
function falls(s: Stance, key: string, many: number, from: V3, way: V3, deep: number, now: number, on: number, off: number) {
  const long = until(-way[1], deep);
  for (let i = 0; i < many; i++) {
    const age = ((now / long + i / many) % 1) * long;
    if (now - age < on || now - age > off) continue;
    s.prop(key, 'ground', [from[0] + way[0] * age, from[1] + way[1] * age - 4.9 * age * age, from[2] + way[2] * age], { dir: [-way[0], 9.8 * age - way[1], -way[2]], edge: [1, 0, 0], moves: true });
  }
}

/** Where the left side of a pail is whose handle goes from left to right (0), or from the front to the back (1), which is how an arm carries it that hangs down. */
const grip = (k: number): V3 => [Math.cos(k * 1.5708), 0, Math.sin(k * 1.5708)];
/** How far they have got with putting down what they carry, which is what `far` says while they do: from SET on it stands on the ground, at FREE they are upright beside it, and until 8 they have a little rest. */
const SET = 3, FREE = 5;
/** Takes a deep breath, one hand on the hip, and wipes the sweat off the forehead with the other one, 0..1. */
function rests(s: Stance, x: number, i: 0 | 1 = 1) {
  s.toward(spell(x, 0, 0.24, 0.74, 1), (o) => { const q = out(i); o.trunk[0]! -= 0.10; o.gaze = 0.5; o.head.set([-0.06, 0.1, 0.04]); o.hand(i, q * keys(x, [0.2, -0.05], [0.68, 0.17]), 0.80, 0.245, [q, 0.25, 0.2]).hand((1 - i) as 0 | 1, -q * 0.262, 0.125, 0.055, [-q, 0.1, -0.35]); });
}

// ------------------------------------------------------------------ watering

/** The watering can in the right fist at `at`, tipped forward by `tip` and turned to the left by `yaw`. Says where its parts are then. */
function can(s: Stance, at: V3, tip: number, yaw = 0) {
  const c = Math.cos(tip), d = Math.sin(tip), x = Math.sin(yaw), z = Math.cos(yaw), part = ([h, f]: readonly [number, number]): V3 => { const up = h - CAN.rear[0], on = f - CAN.rear[1], ahead = up * d + on * c; return [at[0] + x * ahead, at[1] + up * c - on * d, at[2] + z * ahead]; }, o = part([0, 0]);
  s.reach(1, ...at, [-0.8, -0.5, -0.5]).prop('watering_can', 'right', [o[0] - at[0], o[1] - at[1], o[2] - at[2]], { dir: [x * d, c, z * d], edge: [z, 0, -x] });
  return part;
}
/** Seconds that one round of watering takes, and from when until when the water runs; out of a pail it is all out at once. */
const WATERS = 4.4, RUNS = [0.72, 2.95] as const, TIPS = [1.12, 2.0] as const;
/** So fast the water leaves the can or the pail, and so high above their feet it goes if nobody says anything else. */
const SPRAY: V3 = [0, -0.1, 0.9], GUSH: V3 = [0, -0.2, 1.0], LOW = 0.3;
/** Every third time they look whether it was enough. */
const looks = (n: number) => n % 3 === 2;
/** A whole pail in one go: it comes up to the chest, the left hand takes it underneath, and over it goes. */
function empty(s: Stance, { u, n, t }: Beat, top: number) {
  const w = n ? 99 : u * WATERS, up = spell(w, 0.05, 0.75, 2.75, 3.5), tip = keys(w, [0.55, 0], [0.95, 0.5], [1.2, 1.75], [2.25, 2.0], [2.8, 0.5], [3.1, 0]), jerk = spell(w, 2.0, 2.1, 2.4, 2.5) * Math.sin(w * 30) * 0.03, held = spell(w, 0.35, 0.8, 2.75, 3.2), c = Math.cos(tip), d = Math.sin(tip), y = clamp(top + 0.34, 0.95, 1.34), z = lerp(0.41, 0.47, ramp(y, 0.95, 1.3));
  s.foot(0, { x: 0.14, z: lerp(0.02, 0.18, up), turn: 0.08 }).foot(1, { x: -0.16, z: lerp(0, -0.13, up), turn: lerp(-0.12, -0.4, up) });
  s.hip.set([0, -0.05 * up, 0.04 * up]); s.trunk.set([0.04 + 0.26 * up, -0.05 - 0.12 * up, -0.12 * (1 - up) * (w > 2 ? 0.3 : 1)]); s.gaze = 1 - up; s.head.set([0.42 * up, 0, 0]);
  const o = path(w, [0.05, -0.385, 0.372, 0.02], [0.75, -0.03, y - 0.16, 0.36], [1.2, -0.03, y, z], [2.3, -0.03, y, z], [2.8, -0.03, y - 0.16, 0.36], [3.5, -0.385, 0.372, 0.02]), at = (x: number, h: number): V3 => [o[0] + x, o[1] + h * c, o[2] + h * d];
  o[1] += jerk;
  s.reach(1, ...mid(at(0, 0.458), at(-0.175, 0.17), held), [-0.8, -0.4, -0.5]);
  s.toward(spell(w, 0.35, 0.7, 2.7, 3.2), (q) => { q.reach(0, ...at(0.04, 0.0), [0.8, -0.7, -0.3]); });
  const round = arc(w, 0.35, 0.7) + arc(w, 2.7, 3.2); // around the chest and not through it
  s.nudge(0, 0.09 * round, 0.02 * round, 0.08 * round);
  s.prop(w > 1.45 ? 'bucket' : 'water_bucket', 'ground', o, { dir: [0.02 * Math.sin(t * 2), c, d], edge: grip(1 - ramp(w, 0.05, 0.6) + ramp(w, 2.9, 3.5)), size: 0.44, moves: true });
  const lip: V3 = [o[0], o[1] + 0.35 * Math.cos(1.85) - 0.165 * Math.sin(1.85), o[2] + 0.35 * Math.sin(1.85) + 0.165 * Math.cos(1.85)];
  if (w < 4) falls(s, 'gush', 6, lip, GUSH, lip[1] - top, w, ...TIPS);
}

// ------------------------------------------------------------------ at the well

/** How high the handle of a pail is above its bottom, where the hand has it on the way and where it stands on the ground, and where the rope goes over the far edge of the rim. Two pails stand to the left and to the right of them, and the yoke lies behind. */
const BAIL = 0.458, HANGS: V3 = [-0.385, 0.357, 0.02], STANDS: V3 = [-0.58, -0.055, 0.06], PAIR = (side: number): V3 => [side * 0.60, STANDS[1], -0.02], BEAM: V3 = [0, 0.03, -0.44], BRIM: V3 = [0, 1.035, 1.54];
/** What `far` says here: 1 in a basin, which is not as deep as a well, and 4 more if they have come with two pails. */
const basin = (far: number) => Math.round(far) % 4 === 1, twice = (far: number) => far > 3.5;
/** Seconds from one grip to the next on the way up and on the way down, and how many of them it takes. */
const HAUL = 0.62, LOWER = 0.44, grips = (far: number) => (basin(far) ? 1 : 5);
/** The moments: the pail flies off, and is on the water; it goes down, is at the bottom, comes up, is at the edge, and on the rim; it is pulled close, somebody has it in their hands, it stands on the ground, and they pick it up again and have it. */
function moments(far: number) {
  const n = grips(far), down = 2.5, low = down + n * LOWER, up = low + 0.95, edge = up + n * HAUL, rim = edge + 0.62, near = rim + 1.15, taken = near + 0.38, set = taken + 1.25, rest = set + 1.55;
  return { n, off: 1.5, wet: 2.02, down, low, up, edge, rim, near, taken, set, rest, done: rest + 0.9 };
}
/** So many grips after `x` of them, each with a pause at its end to reach for the next one; and how far they lean forward meanwhile, 0..1. */
const pulls = (x: number) => Math.floor(x) + ramp(x - Math.floor(x), 0, 0.64), sways = (x: number) => { const f = x - Math.floor(x); return 1 - spell(f, 0, 0.60, 0.66, 1); };
/** Steps aside without dragging the foot over the ground. */
const tread = (s: Stance, i: 0 | 1, k: number, x: number, z: number, yaw: number) => { s.toward(k, (o) => { o.foot(i, { x, z, turn: yaw }); }); s.shift(i, 0, 0.05 * Math.sin(Math.PI * k), 0); };
/** With a rope out of a well. They throw the pail over the rim, let it sink, haul it up hand over hand and lift it down. With two pails they do that twice, and each of them stands on its own side in the end. */
function hoist(s: Stance, { since, far, level: wet, t, seed }: Beat) {
  const two = twice(far), T = moments(far), whole = T.rest + 0.8, last = two && since >= whole, side = two && !last ? 1 : -1, near = (side > 0 ? 0 : 1) as 0 | 1, other = (1 - near) as 0 | 1, w = two ? since - (last ? whole : 0) - 0.8 : since, deep = T.n > 1 ? T.n * 0.52 : 0.42;
  const drags = clamp((w - T.rim - 0.1) / 0.5, 0, 1.999), q = w < T.down ? T.n : w < T.low ? T.n - pulls((w - T.down) / LOWER) : w < T.up ? 0 : w < T.edge ? pulls((w - T.up) / HAUL) : w < T.rim ? T.n + ramp(w, T.edge, T.edge + 0.45) : T.n + 1 + pulls(drags);
  // the pail: where the middle of its bottom is, and how far it is tipped forward
  const hanging: V3 = [0, lerp(wet - deep, 0.985, Math.min(1, q / T.n)) - BAIL, 1.68], start: V3 = two ? PAIR(side) : HANGS, stands: V3 = two ? start : STANDS, afloat: V3 = [0, wet - 0.10 + 0.02 * Math.sin(w * 7), 1.93];
  let o: V3, tip = 0;
  const lifts = path(w, [0, ...start], [0.42, side * 0.33, 0.78, 0.19], [0.85, 0, 1.05, 0.34], [1.0, 0, 1.05, 0.34], [1.26, 0, 1.08, 0.28], [T.off, 0, 1.22, 0.55]);
  if (w < T.off) o = lifts;
  else if (w < T.down + 0.7) { const x = Math.min(1, (w - T.off) / (T.wet - T.off)); o = mid([0, 1.22, 0.55], afloat, x); o[1] += 1.36 * x * (1 - x); tip = 1.35 * ramp(w, T.off, T.wet); const sinks = ramp(w, T.down, T.down + 0.7); o = mid(o, hanging, sinks); tip *= 1 - sinks; }
  else if (w < T.edge) o = hanging;
  else if (w < T.rim) { const x = (w - T.edge) / (T.rim - T.edge); o = path(x, [0, ...hanging], [0.34, 0, 0.98, 1.66], [0.58, 0, 1.17, 1.50], [0.82, 0, 1.07, 1.30], [1, 0, 0.945, 1.22]); tip = -0.42 * spell(x, 0.1, 0.5, 0.6, 0.95); }
  else if (w < T.near) { o = [0, 0.945, lerp(1.22, 0.70, (q - T.n - 1) / 2)]; tip = -0.05; }
  else if (w < T.set) o = path(w, [T.near, 0, 0.945, 0.70], [T.taken, 0, 0.955, 0.69], [T.taken + 0.36, side * 0.08, 1.00, 0.47], [T.taken + 0.56, side * 0.19, 0.95, 0.31], [T.taken + 0.84, side * 0.38, 0.55, 0.20], [T.set, ...stands]);
  else o = two ? stands : path(w, [T.rest + 0.35, ...stands], [T.done - 0.02, ...HANGS]);
  const c = Math.cos(tip), d = Math.sin(tip), at = (x: number, y: number, z = 0): V3 => [o[0] + x, o[1] + y * c - z * d, o[2] + y * d + z * c], bail = at(0, BAIL), full = w > T.down + 0.25;
  // they lean forward for the next grip, and back with it
  const swing = w < T.down ? 0.8 : w < T.low ? 0.55 + 0.25 * sways((w - T.down) / LOWER) : w < T.up ? 0.8 + 0.2 * ramp(w, T.up - 0.4, T.up) : w < T.edge ? sways((w - T.up) / HAUL) : w < T.rim ? 1 - spell(w, T.edge, T.edge + 0.3, T.edge + 0.42, T.rim) : w < T.near ? 1 - 0.7 * (1 - sways(drags)) : 1, heave = spell(w, T.edge, T.edge + 0.3, T.edge + 0.42, T.rim);
  // the rope: over the edge down to the pail as long as that hangs there, and straight to it when it stands on the rim. What they have hauled in already lies in rings beside them
  const coil: V3 = two ? [0.42, 0.06, 0.30] : [0.44, 0.06, 0.10], held: V3 = [0, 1.17, lerp(0.14, 0.38, swing) - 0.06 * heave], free = w < 1.9 ? mid(bail, held, ramp(w, T.off, 1.9)) : mid(held, [coil[0], 0.14, coil[2]], ramp(w, T.near + 0.1, T.taken + 0.25)), run = (z: number) => lerp(free[1], bail[1], (z - free[2]) / Math.max(0.05, bail[2] - free[2])), over = bail[2] > BRIM[2] && run(BRIM[2]) < BRIM[1], turn: V3 = over ? BRIM : mid(free, bail, Math.min(0.85, (BRIM[2] - free[2]) / Math.max(0.1, bail[2] - free[2])));
  // what the hands do on it
  const front = Math.min(lerp(0.34, 0.71, swing) - 0.08 * heave, bail[2] - 0.10), rear = lerp(0.18, 0.42, swing) - 0.06 * heave, rope = (i: 0 | 1): V3 => { const x = ((q + i) / 2) % 1, grip = x < 0.5, k = grip ? x * 2 : x * 2 - 1, z = grip ? lerp(front, rear, k) : lerp(rear, front, ramp(k, 0, 1)), air = grip ? 0 : Math.sin(Math.PI * k), y = lerp(free[1], turn[1], (z - free[2]) / (turn[2] - free[2])); return [out(i) * (0.025 + 0.07 * air), y + 0.09 * air, z]; };
  const jerk = spell(w, T.low + 0.15, T.low + 0.3, T.low + 0.75, T.low + 0.9) * Math.sin((w - T.low) * 21) * 0.03;

  const stands0 = spell(w, 0.15, 0.55, T.set + 0.1, T.set + 0.7), stands1 = spell(w, 0.5, 0.9, T.set + 0.3, T.set + 0.9);
  tread(s, 0, stands0, 0.15, 0.17, 0.12); tread(s, 1, stands1, -0.17, -0.15, -0.45);
  // down to it, up to the chest, back, and out with it
  const stoop = Math.max(two ? spell(w, -0.8, -0.25, 0.0, 0.5) : 0, spell(w, T.taken + 0.45, T.set - 0.05, T.set + 0.08, T.set + 0.75), two ? 0 : spell(w, T.rest - 0.2, T.rest + 0.26, T.rest + 0.38, T.done - 0.05)), carries = two ? 0 : Math.max(1 - ramp(w, 0.05, 0.5), ramp(w, T.rest + 0.45, T.done)), loaded = two || w < 5 ? 0.12 : 1;
  const aims = spell(w, 0.92, 1.24, 1.26, T.off), throws = spell(w, 1.26, T.off, T.off + 0.1, 2.1), hugs = spell(w, T.near, T.taken, T.taken + 0.02, T.taken + 0.45);
  s.twist = 0; s.gaze = 0.2;
  s.hip.set([0.03 * loaded * carries + side * 0.05 * stoop, -0.02 - 0.04 * aims - 0.37 * stoop, -0.06 * aims + 0.10 * throws + 0.16 * hugs - 0.20 * stoop]);
  s.trunk.set([0.04 - 0.10 * aims + 0.20 * throws + 0.42 * hugs + 0.60 * stoop, side * 0.42 * stoop, -0.17 * loaded * carries - side * 0.16 * stoop]);
  s.head.set([0.20 * (1 - carries) + 0.30 * stoop - 0.25 * throws, side * 0.35 * stoop, -0.04 * loaded * carries]);
  // the hands on the pail
  const early = w < T.near - 0.5, held1 = (x: number, y: number): V3 => [lifts[0] + x, lifts[1] + y, lifts[2] + 0.06 * ramp(w, T.off, T.off + 0.1)], by = ramp(w, 0.35, 0.8);
  s.toward(early ? (two ? ramp(w, -0.56, -0.14) : 1) : two ? spell(w, T.near, T.taken, T.set, T.set + 0.35) : spell(w, T.near, T.taken, T.set, T.set + 0.35) + ramp(w, T.rest + 0.02, T.rest + 0.34), (p) => { p.reach(near, ...(early ? mid(held1(0, BAIL), held1(side * 0.19, 0.20), by) : bail), [side * 0.9, -0.3, -0.4]); });
  s.toward(early ? ramp(w, 0.4, 0.82) : spell(w, T.near + 0.05, T.taken, T.taken + 0.55, T.taken + 1.0), (p) => { p.reach(other, ...(early ? held1(-side * 0.19, 0.20) : at(-side * 0.06, 0.10, -0.17)), [-side * 0.9, -0.3, -0.4]); });
  s.nudge(other, -side * 0.10 * arc(w, T.taken + 0.5, T.taken + 1.1), 0, 0.10 * arc(w, T.taken + 0.5, T.taken + 1.1));
  if (carries > 0) s.toward(carries, (p) => { p.arm(0, 0.04, 0.09 + 0.62 * loaded, 0.28 + 0.2 * loaded); });
  // and on the rope
  s.toward(spell(w, T.off + 0.12, 2.2, T.near, T.near + 0.3), (p) => {
    p.hip.set([0.02 * Math.cos(Math.PI * q), -0.05 - 0.05 * (1 - swing) - 0.02 * heave, lerp(-0.10, 0.09, swing) - 0.04 * heave]); p.trunk.set([lerp(-0.15, 0.26, swing) - 0.10 * heave, -0.32 * Math.cos(Math.PI * q), 0.04 * Math.sin(Math.PI * q)]);
    p.gaze = 0; p.head.set([0.30 - 0.14 * heave + 0.10 * (1 - ramp(w, T.up, T.edge)), 0, 0.05 * Math.sin(t * 0.9 + seed * 5)]); p.jaw = 0.30 * heave + 0.06 * (1 - swing);
    for (const i of BOTH) { const [x, y, z] = rope(i); p.reach(i, x, y + jerk * 0.6, z + jerk, [out(i) * 0.8, -0.7, -0.3]); }
  });
  rests(s, (w - T.set - 0.55) / (T.rest - T.set - 0.55), near);

  s.prop(full ? 'water_bucket' : 'bucket', 'ground', o, { dir: [0, c, d], edge: grip(1 - ramp(w, 0.1, 0.8) + ramp(w, T.taken + 0.4, T.set)), size: 0.44, moves: true }).prop('rope_coil', 'ground', [coil[0], 0, coil[2]]);
  if (two) s.prop(last ? 'water_bucket' : 'bucket', 'ground', PAIR(-side), { edge: grip(1), size: 0.44 }).prop('yoke', 'ground', BEAM, { dir: [0, 0, 1] });
  if (w < 0.6 || w > T.taken + 0.3) return;
  s.cord(free, coil, 1.06, true);
  if (w < T.off + 0.02 || w > T.near + 0.1) return;
  // in the water it would float, so that it goes straight down from where it gets wet
  const dips: V3 = bail[1] < wet ? [bail[0], wet, bail[2]] : bail, slack = (a: V3, b: V3, least: number, loose: number) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); return Math.max(loose, least * (w < T.down ? 1 : 0) / Math.max(0.02, d)); }, down = wet - bail[1];
  if (w > T.rim) { s.cord(free, bail, 1.01, true); return; }
  s.cord(free, turn, slack(free, turn, 0.45, w < T.down ? 1.03 : 1.001), true).cord(turn, dips, slack(turn, dips, 0.2, w < T.down ? 1.05 : 1.001), true);
  for (let i = 0, n = down > 0.15 ? Math.ceil(down / 0.3) : 0; i < n; i++) s.prop('well_rope', 'ground', [bail[0], bail[1] + (n > 1 ? (i / (n - 1)) * (down - 0.3) : down - 0.3), bail[2]], { moves: true });
  if (o[1] > wet - 0.1) falls(s, 'trickle', 4, [o[0], o[1], o[2]], [0, 0, 0], o[1] - wet + 0.1, w, T.edge - 0.3, T.edge + 0.35);
}

/** So high above their feet the water has to be for a rope. */
const DEEP = 0.3;
/** Seconds that a pail takes out of a pond and back to their side, from when on they are at it with which one, and when they get up again. */
const SCOOP = 3.4, scoops = (two: boolean) => (two ? { at: [0.75, 4.85], up: 8.35 } : { at: [0.30], up: 3.80 });
/** And so many seconds it takes to get up with two of them on a yoke. */
const LIFTS = 1.8;
/** Without a rope, out of the pond: on their knees at the edge they lay the pail on its side, let it run full and lift it out with both hands. */
function scoop(s: Stance, { since, t, far, level: wet }: Beat) {
  const two = twice(far), { at, up } = scoops(two), last = !two || since >= at[1]! - 0.35, side = last ? -1 : 1, near = (last ? 1 : 0) as 0 | 1, other = (1 - near) as 0 | 1, x = since - (last && two ? at[1]! : at[0]!), down = spell(since, 0.02, 0.75, up, up + 0.85);
  const stands = two ? PAIR(side) : STANDS, set: V3 = [stands[0], stands[1] + BAIL, stands[2]], hangs: V3 = [HANGS[0], HANGS[1] + BAIL, HANGS[2]], picks = two ? 0 : ramp(since, up, up + 0.85);
  const fist = mid(path(x, [0, ...(two ? set : hangs)], [0.35, side * 0.42, two ? 0.52 : 0.62, 0.40], [0.65, side * 0.20, 0.44, 0.70], [0.95, side * 0.16, 0.09, 0.73], [1.7, side * 0.14, 0.05, 0.74], [2.1, side * 0.11, 0.15, 0.73], [2.62, side * 0.06, 0.62, 0.64], [2.78, side * 0.10, 0.63, 0.62], [3.08, side * 0.42, 0.62, 0.38], [SCOOP, ...set]), hangs, picks);
  const a = keys(x, [0.55, 0], [0.95, 1.15], [1.6, 0.9], [2.05, 0]), c = Math.cos(a), d = -side * Math.sin(a), o: V3 = [fist[0] - d * BAIL, fist[1] - c * BAIL, fist[2]], holds = two ? spell(x, -0.33, -0.04, SCOOP, SCOOP + 0.3) : 1;
  const carries = two ? 0 : Math.max(1 - ramp(since, 0, 0.5), ramp(since, up + 0.5, up + 1.05)), loaded = since < 2 ? 0.12 : 1;
  s.twist = 0; s.hip.set([0.03 * loaded * carries, -0.02, 0]); s.trunk.set([0.04, 0, -0.17 * loaded * carries]); s.head.set([0.25 * (1 - carries), 0, -0.04 * loaded * carries]); s.gaze = carries;
  if (carries > 0) s.toward(carries, (p) => { p.arm(0, 0.04, 0.09 + 0.62 * loaded, 0.28 + 0.2 * loaded); });
  s.toward(down, (p) => {
    const aside = keys(x, [-0.33, 0], [-0.02, two ? 1 : 0.3], [0.40, 0.5], [0.75, 0], [2.7, 0], [3.1, 0.7], [SCOOP, 1], [SCOOP + 0.3, two ? 0 : 1]), yaw = side * (0.62 * aside - keys(x, [0.5, 0], [0.95, 0.30], [2.0, 0.22], [2.6, 0]));
    brink(p, keys(x, [-0.3, 0.15], [0.05, 0.05], [0.6, 0.15], [0.95, 0.06], [2.05, 0.06], [2.6, 0.55], [3.0, 0.4], [SCOOP, 0.08], [SCOOP + 0.3, 0.15]), keys(x, [-0.3, 0.35], [0.05, 0.34], [0.55, 0.75], [0.95, 1.10], [1.7, 1.13], [2.1, 1.0], [2.6, 0.34], [3.0, 0.24], [SCOOP, 0.38], [SCOOP + 0.3, 0.3]), yaw);
    p.hip[0]! += side * 0.05 * aside; p.trunk[2]! -= side * 0.14 * aside; p.gaze = 0; p.head.set([keys(x, [0, 0.4], [0.9, 0.62], [2.0, 0.6], [2.6, 0.32], [SCOOP, 0.5]), side * (0.45 * aside - 0.05), 0.03 * Math.sin(t * 1.1)]);
    p.reach(near, side * 0.17, 0.33, 0.30, [side * 0.9, 0.2, -0.5]).reach(other, ...path(x, [0.35, -side * 0.17, 0.33, 0.30], [0.95, -side * 0.30, 0.07, 0.42], [2.1, -side * 0.30, 0.07, 0.42], [2.5, -side * 0.17, 0.36, 0.40], [3.0, -side * 0.17, 0.33, 0.30]), [-side * 0.9, 0.2, -0.5]);
  });
  s.toward(holds, (p) => { p.reach(near, ...fist, [side * 0.9, -0.3, -0.4]); });
  s.toward(spell(x, 2.15, 2.5, 2.8, 3.1), (p) => { p.reach(other, o[0] - side * 0.16, o[1] + 0.28, o[2] - 0.05, [-side * 0.9, -0.3, -0.3]); });

  const full = x > 1.35, [flat, , round] = grip(1 - ramp(x, 0, 0.55) + ramp(x, 2.75, SCOOP));
  s.prop(full ? 'water_bucket' : 'bucket', 'ground', o, { dir: [d, c, 0], edge: [c * flat, -d * flat, round], size: 0.44, moves: true });
  if (x > 2.1 && x < 4) falls(s, 'trickle', 4, [o[0], o[1] + 0.02, o[2]], [0, 0, 0], Math.max(0.05, o[1] - wet), x, 2.3, 2.95);
  if (two) s.prop(last ? 'water_bucket' : 'bucket', 'ground', PAIR(-side), { edge: grip(1), size: 0.44 }).prop('yoke', 'ground', BEAM, { dir: [0, 0, 1] });
}
/** What is heard and seen of it: with every pail they draw, at the well and at the pond, so many seconds after they begin with it. `side` is where it ends up. */
type Sound = (e: Scene, side: number) => void;
const NEVER = 1e6, sideOf = (e: Scene, i: number) => (twice(e.far) && !i ? 1 : -1);
const wells = (at: (T: ReturnType<typeof moments>) => number, play: Sound) => [0, 1].map((i): [(b: Beat) => number, (e: Scene) => void] => [(b) => { const T = moments(b.far), two = twice(b.far); return b.level < DEEP || (i && !two) ? NEVER : at(T) + (two ? 0.8 + i * (T.rest + 0.8) : 0); }, (e) => play(e, sideOf(e, i))]);
const ponds = (at: number, play: Sound) => [0, 1].map((i): [(b: Beat) => number, (e: Scene) => void] => [(b) => (b.level < DEEP ? (scoops(twice(b.far)).at[i] ?? NEVER) + at : NEVER), (e) => play(e, sideOf(e, i))]);
/** Drops, or more than that, onto the water there. */
const wets = (e: Scene, x: number, z: number, k: number, name: string, loud: number, rate = 1) => { const p = e.at(x, e.level, z); e.fx.splash(...p, k); e.audio.play(name, ...p, loud, rate); };

// ------------------------------------------------------------------ washing

/** One piece takes so many seconds, and this is what there is in the tub. */
const WASHES = 8.8, PIECES = ['white', 'blue', 'red', 'ochre'] as const;
/** Where the tub stands beside them, and where its left handle is, seen from there. */
const TUB: V3 = [0.58, 0, 0.14], ASKEW: V3 = [0.24, 0, -0.97];
/** On both knees at the brink: with `up` = 0 they sit on their heels and lean over the water, with 1 they kneel upright. */
function brink(s: Stance, up: number, lean: number, yaw = 0) {
  const a = lerp(0.50, 1.10, up);
  s.hip.set([0, 0.085 + 0.38 * Math.sin(a) - HIPS, 0.405 - 0.38 * Math.cos(a)]); s.twist = -0.6 * yaw; s.trunk.set([lean, yaw, 0]);
  for (const i of BOTH) s.hang(i, out(i) * 0.125, 0.105, 0.105, 1.25, 0, [out(i) * 0.1, -0.2, 1]);
}

// ------------------------------------------------------------------ flat stones

/** One throw takes so many seconds, and after so many the stone is off. */
const SKIMS = 6.6, AWAY = 3.22;
/** Where the stone touches the water, in metres ahead, and how many seconds later: three to five times, and every hop is shorter than the one before. */
function hops(far: number, n: number, seed: number): [number, number][] {
  const first = clamp(0.34 * far + 0.55, 1.25, 2.9), last = Math.max(first + 0.3, far - 0.3), many = last - first < 0.8 ? 2 : last - first < 1.6 ? 3 : 3 + Math.floor(dice(n, seed + 0.2) * 3), q = 0.70, all = (1 - q ** (many - 1)) / (1 - q);
  let z = first, t = first / 7;
  return Array.from({ length: many }, (_, i) => { const at: [number, number] = [z, t], d = ((last - first) / all) * q ** i; z += d; t += d / (6 * 0.82 ** i) + 0.05; return at; });
}
/** How the arms and the trunk are at the moment it leaves the hand, standing and sitting. */
const LETS = { trunk: [0.30, 0.22, 0.14], hand: [-0.43, 0.17, 0.34] } as const;

// ------------------------------------------------------------------ nets

/** Seconds from one knot to the next, and the mesh it is about: the left hand holds it up. */
const KNOTS = 3.1, meshes = (n: number, seed: number): V3 => [0.01 + 0.06 * (dice(n, seed) - 0.5), 0.335 + 0.04 * (dice(n, seed + 0.4) - 0.5), 0.30];

export const PONDS: Partial<Record<Act, Clip>> = {
  // once: back over the shoulder, and out
  cast: {
    bare: true,
    pose(s, b) {
      const { since: u, far, sit } = b, k = keys(u, [0, 0], [0.44, 1], [0.50, 1.05], [0.66, -0.35], [0.95, -0.2], [1.5, 0]), back = Math.max(0, k), out = Math.max(0, -k) / 0.35;
      if (sit < 0.5) s.foot(0, { x: 0.13, z: 0.14, turn: 0.1 }).foot(1, { x: -0.15, z: -0.12, turn: -0.35 });
      s.trunk.set([0.06 - 0.14 * back + 0.16 * out, -0.38 * back + 0.10 * out, 0]); s.head.set([0, 0.2 * back, 0]);
      const way: V3 = mid(mid(WAITS, [-0.10, 0.72, -0.68], back), [0, 0.20, 0.98], out);
      angler(s, mid(mid([-0.02, 0.185, 0.305], [-0.31, 0.62, 0.02], back), [-0.10, 0.40, 0.38], out), way, ramp(u, 0.85, 1.2));
      const end = lands(far), w = (u - OFF) / (end - OFF);
      if (u < OFF) { const hangs: V3 = [0.04 * Math.sin(u * 9), -0.52, 0.12 * (1 - back)]; s.prop('float', 'tip', hangs, { moves: true }).cord('tip', 'tip', 1.01, false, [hangs[0], hangs[1] + 0.11, hangs[2]]); } // it dangles from the tip
      else if (w < 1) { const from: V3 = [-0.19, sit > 0.5 ? 1.29 : 1.92, 1.34], c = mid(from, [0, b.level, far], w); float(s, c[0], c[1] + (1.1 + 0.16 * far) * 4 * w * (1 - w) * 0.5, c[2], 1.02); } else float(s, 0, swell(b) - 0.10 * arc(u, end, end + 0.3), far, 1.01);
    },
    cues: [[0.5, (e) => e.audio.play('cast', ...e.at(-0.2, 1.4, 0.4), 0.35)], [(b) => lands(b.far), (e) => stir(e, e.far, 0.25, 0.3)]],
  },
  // and now they wait. Every now and then something nibbles
  fish: {
    round: 6.5, bare: true,
    pose(s, b) {
      const { u, n, t, seed, far } = b, nibble = bites(n, seed) ? spell(u, 0.60, 0.63, 0.74, 0.80) * Math.max(0, Math.sin(u * 150)) : 0, tug = bites(n, seed) ? spell(u, 0.66, 0.70, 0.80, 0.90) : spell(u, 0.30, 0.34, 0.38, 0.46) * 0.6, calm = Math.sin(t * 0.9 + seed * 9);
      s.trunk[0]! += 0.05 + 0.10 * nibble * 0.5; s.trunk[2]! += 0.02 * calm;
      s.gaze = 0.35; s.head.set([0.12 - 0.05 * tug, 0.02 * calm, 0.04 * calm]);
      if (!bites(n, seed) && n % 3 === 1) s.head[1] = 0.7 * spell(u, 0.5, 0.58, 0.74, 0.84) * (dice(n, 0.4) < 0.5 ? 1 : -1); // looks around
      const way: V3 = mid(WAITS, [0.02, 0.58, 0.81], tug * 0.6);
      angler(s, [-0.02, 0.185 + 0.03 * tug + 0.005 * calm, 0.305 - 0.02 * tug], way, seed < 0.55 ? 1 : ramp(tug, 0.05, 0.6));
      if (n % 4 === 3) { const w = spell(u, 0.05, 0.14, 0.36, 0.46); if (w > 0.01) { const c = s.where(0); s.hand(0, ...path(w, [0, ...c], [0.5, 0.33, 0.62, 0.30], [1, 0.235, 0.80, 0.10 + 0.01 * Math.sin(t * 14)]), [1, 0.1, 0.2]); } } // scratches an ear
      float(s, 0.03 * Math.sin(t * 0.31 + seed * 6), swell(b) - 0.07 * nibble, far - 0.10 * tug, 1.006);
    },
    cues: [[0.62, (e) => { if (bites(e.n, e.seed)) { const at = e.at(0, e.level - 0.05, e.far); e.fx.bubbles(...at, 3); e.audio.play('plop', ...at, 0.12, 1.3); } }]],
  },
  // something is on the hook: up with the rod, and in with the line. What they hold is what it is
  reel: {
    bare: true,
    pose(s, b) {
      const { since: u, far, t, sit, level, m } = b, catches = !!m.thing && m.thing !== 'rod', k = ramp(u, 0.2, 1.62), fight = spell(u, 0.05, 0.2, 1.4, 1.7), pull = Math.sin(u * 13) * fight, up = ramp(u, 1.62, 2.08), turn = u * 16;
      if (sit < 0.5) { s.foot(0, { x: 0.14, z: 0.20, turn: 0.15 }).foot(1, { x: -0.17, z: -0.16, turn: -0.35 }); s.hip[1]! -= 0.05 * fight; s.hip[2]! -= 0.04 * fight; }
      s.trunk.set([0.02 - 0.16 * fight + 0.03 * pull, 0.06 * pull, 0]); s.gaze = 0; s.head.set([0.20 + 0.15 * up, 0.1 * up, 0]); s.jaw = 0.10 * fight + 0.25 * up;
      const way: V3 = mid(mid(WAITS, [0.03 * pull, 0.70 + 0.05 * pull, 0.70], Math.max(fight, up)), [-0.25, 0.86, 0.45], up), at: V3 = mid([-0.02, 0.185, 0.305], [-0.06, 0.27, 0.27], Math.max(fight, up));
      angler(s, at, way);
      const crank: V3 = [at[0] + 0.10 + 0.01 * Math.sin(turn), at[1] + 0.115 + 0.035 * Math.cos(turn), at[2] + 0.12 + 0.035 * Math.sin(turn)];
      s.hand(0, ...mid(u < 1.62 ? crank : mid(crank, [0.13, 0.45, 0.36], up), [at[0] + 0.02, at[1] - 0.05, at[2] - 0.125], 1 - ramp(u, 0, 0.22)), [0.8, -0.7, -0.1]);
      const z = far + (0.80 - far) * k + 0.10 * pull * (1 - k), x = 0.16 * Math.sin(u * 7) * fight * (1 - k * 0.6), y = level - 0.16 * fight * (0.6 + 0.4 * Math.sin(u * 19)), goal: V3 = sit > 0.5 ? [0.15, 0.50, 0.42] : [0.15, 1.12, 0.42], c: V3 = up > 0 ? path(up, [0, x, y, z], [0.55, 0.10, (y + goal[1]) * 0.5 + 0.25, 0.66], [1, ...goal]) : [x, y, z];
      if (catches) { const flap = Math.sin(t * 21) * (0.5 - 0.3 * up); s.prop(m.thing!, 'ground', [c[0], c[1] - 0.20, c[2]], { dir: [Math.cos(t * 2), 0, Math.sin(t * 2)], edge: [0.5 * flap, -1, 0.3 * flap], size: 0.52, along: 0.45, moves: true }).cord('tip', c, 1.001); } /* by its mouth */ else float(s, c[0], c[1], c[2], 1.001);
    },
    cues: [[0.08, (e) => { stir(e, e.far, 0.4, 0.4); e.audio.play('reel', ...e.at(0, 1, 0.3), 0.3); }], [0.55, (e) => stir(e, e.far * 0.72 + 0.2, 0.3, 0.22)], [0.95, (e) => { stir(e, e.far * 0.4 + 0.4, 0.3, 0.22); e.audio.play('reel', ...e.at(0, 1, 0.3), 0.22, 1.1); }], [1.64, (e) => stir(e, 0.85, 0.5, 0.4)]],
  },
  // holds it up for everybody to see
  boast: {
    round: 2.6,
    pose(s, { u, n, t, sit, seed }) {
      const k = spell(u, 0, 0.16, 0.86, 1), proud = 0.5 + 0.5 * Math.sin(u * Math.PI * 2), flap = Math.sin(t * 17) * Math.max(0, 1 - n * 0.35) * 0.35, point = n % 2 === 1 ? k : 0;
      if (sit < 0.5) s.foot(0, { x: 0.15, z: 0.06, turn: 0.2 }).foot(1, { x: -0.15, z: -0.04, turn: -0.2 });
      s.trunk.set([-0.08 - 0.03 * proud, -0.10 + 0.20 * (seed - 0.5) * proud, 0.02 * Math.sin(t * 2.2)]); s.gaze = 0.5; s.head.set([-0.06, -0.15, -0.05]); s.jaw = 0.16 + 0.16 * Math.max(0, Math.sin(t * 9)) * k;
      s.hand(1, -0.235, 0.60 + 0.03 * proud, 0.33, [-0.9, -0.6, -0.1]).hold([1, 0.5 * flap, 0], [0.5 * flap, -1, 0], [0.1 * flap, -0.20, 0.02], 0.10, 1.5);
      const c = s.where(0);
      s.hand(0, ...(point ? mid(c, [-0.02, 0.47, 0.34], point) : mid(c, [0.262, 0.125, 0.055], k)), [1, -0.3, -0.35]);
    },
    cues: [[0.2, (e) => { if (!e.n) e.audio.play('flop', ...e.at(-0.2, 1.3, 0.35), 0.16, 1.2); }]],
  },
  // a net lies over their lap or over a crate, or hangs from the left hand. A wooden needle goes through the next mesh and pulls the thread up high, and a knot holds it
  mend: {
    round: KNOTS, bare: true,
    pose(s, { u, n, t, sit, seed, far, m }) {
      const seat = m.seat ?? 0, ground = sit > 0.5 && !seat, block = sit < 0.5 && far > 0.3, hangs = sit < 0.5 && !block, w = u * KNOTS, looks = n % 4 === 3, lift = ground ? 0.185 : block ? 0.115 : hangs ? 0.085 : 0;
      const was = meshes(n, seed), next = meshes(n + 1, seed), tug = looks ? 0 : spell(w, 2.02, 2.16, 2.24, 2.5), l: V3 = mid(was, next, ramp(w, 2.5, 2.95)), rest: V3 = [-0.14, 0.26 + lift, 0.36];
      l[0] += 0.025 * tug; l[1] += lift + 0.02 * tug; l[2] += ground || hangs ? 0.055 : 0;
      if (sit < 0.5) { s.foot(0, { x: 0.13, z: 0.09, turn: 0.1 }).foot(1, { x: -0.14, z: -0.06, turn: -0.25 }); s.hip.set([0.01 * Math.sin(t * 0.7), block ? -0.03 : -0.01, block ? 0.04 : 0]); s.trunk.set([block ? 0.20 : 0.06, 0, 0]); } else s.trunk[0]! += ground ? 0.02 : 0.10;
      const up = looks ? 0 : spell(w, 0.85, 1.35, 1.5, 1.85);
      s.gaze = 0; s.trunk[1]! += -0.10 * up; s.head.set([(hangs ? 0.30 : 0.44) - 0.16 * up, 0.10 - 0.22 * up, -0.05 * up + 0.04 * Math.sin(t * 0.8 + seed * 7)]);
      s.hand(0, ...l, [0.9, -0.6, -0.4]);
      const go = (x: number, y: number, z: number): V3 => [l[0] + x, l[1] + y, l[2] + z];
      let needle: V3 = [0.75, 0.55, 0.35];
      if (looks) s.hand(1, ...rest, [-0.9, -0.6, -0.3]); else {
        s.hand(1, ...path(w, [0, ...rest], [0.45, ...go(-0.17, -0.07, 0.03)], [0.72, ...go(-0.01, -0.10, 0.035)], [0.85, ...go(0, -0.085, 0.05)], [1.38, -0.53, 0.77 + lift * 0.3, 0.20], [1.52, -0.53, 0.78 + lift * 0.3, 0.20], [1.90, ...go(-0.06, 0.035, 0.085)], [2.06, ...go(-0.02, -0.10, 0.05)], [2.24, -0.30, 0.20 + lift, 0.37], [2.45, -0.29, 0.21 + lift, 0.37], [3.0, ...rest]), [-0.9, -0.6, -0.3]);
        needle = path(w, [0, 0.75, 0.55, 0.35], [0.45, 0.95, 0.20, 0.05], [0.85, 0.95, 0.30, 0.2], [1.3, -0.25, 0.92, 0.25], [1.55, -0.1, 0.95, 0.25], [1.9, 0.6, -0.7, 0.3], [2.24, 0.95, 0.2, 0.3], [3.0, 0.75, 0.55, 0.35]);
      }
      if (looks) s.toward(spell(w, 0.1, 0.65, 2.3, 2.9), (o) => { // holds it up against the light and runs a hand over it
        const along = ramp(w, 0.9, 1.9);
        o.trunk[0]! -= 0.10; o.head.set([0.10, 0.20, 0.10]); o.hand(0, 0.24, 0.60 + lift * 0.4, 0.37, [1, -0.4, -0.2]).hand(1, lerp(0.05, -0.02, along), lerp(0.50, 0.24, along) + lift * 0.5, 0.40, [-0.9, -0.6, -0.1]);
      });
      if (ground) s.prop('net_knees', 'ground', [0, 0, 0]); else if (block) s.prop('net_block', 'ground', [0, 0, 0]); else if (!hangs) { const a = seat === EDGE ? 0.12 : 0; s.prop('net_lap', 'ground', [s.hip[0]!, s.hip[1]! + HIPS, s.hip[2]!], { dir: [0, Math.cos(a), -Math.sin(a)] }); }
      s.prop(hangs ? 'net_hang' : 'net_peak', 'left', [0, 0, 0.01], { dir: [0.03 * Math.sin(t * 1.3), 1, 0] });
      s.prop('net_needle', 'right', [needle[0] * 0.05, needle[1] * 0.05, needle[2] * 0.05], { dir: needle, edge: [0, 0.3, 1] });
      const a = s.where(0), c = s.where(1), yarn = level(s, c[0] - a[0], c[1] - a[1] + 0.09, c[2] - a[2]);
      s.prop('net_yarn', 'left', [0, -0.09, 0.02], { dir: yarn, size: Math.hypot(...yarn) });
    },
    cues: [[0.25, (e) => { if (e.n % 4 !== 3) e.audio.play('needle', ...e.hand(0), 0.10); }], [0.36, (e) => { if (e.n % 4 !== 3 && e.n % 2) e.audio.play('rope', ...e.hand(0), 0.05, 1.5); }], [0.70, (e) => e.audio.play(e.n % 4 === 3 ? 'cloth' : 'snap', ...e.hand(0), e.n % 4 === 3 ? 0.08 : 0.05, 1.3)]],
  },
  // home with it: the full pail pulls them down on one side, and the other arm is out to make up for it. What else there is to carry for whoever works with water goes the same way,
  // and how they put it down and pick it up again
  pail: {
    round: 2.3, bare: true,
    pose(s, { m, t, seed, busy, far }) {
      const what = m.thing ?? (m.act === 'pail' ? 'water_bucket' : ''), p = m.stride, c = Math.cos(p) * busy, late = Math.cos(p - 1) * busy, idle = Math.sin(t * 1.9 + seed * 9), stands = far >= SET, bows = stands ? 1 - ramp(far, SET, FREE) : ramp(far, 0, SET);
      if (!what) return; // they do something else already
      if (what.startsWith('wool')) { // the washing in its tub, with both hands
        if (!stands) { s.trunk[0]! -= 0.10; s.hip[2]! -= 0.02; for (const i of BOTH) s.hand(i, out(i) * 0.225, 0.17 + 0.008 * Math.abs(c), 0.365, [out(i) * 0.9, -0.5, -0.5]); }
        s.toward(bows, (o) => { o.twist = 0.25; o.hip.set([0.18, -0.38, 0.03]); o.trunk.set([0.62, 1.25, -0.05]); o.gaze = 0; o.head.set([0.55, 0.80, 0]); for (const i of BOTH) o.reach(i, TUB[0] + out(i) * 0.204 * ASKEW[0], 0.31, TUB[2] + out(i) * 0.204 * ASKEW[2], [-0.6, 0.1, -out(i) * 0.8]); });
        const l = s.where(0), r = s.where(1);
        if (stands) s.prop('wash_tub', 'ground', TUB, { edge: ASKEW }); else s.prop('wash_tub', 'trunk', mid(l, r, 0.5), { dir: plumb(s, 0.03 * Math.sin(p) * busy, 1, -0.03 * late), edge: [l[0] - r[0], l[1] - r[1], l[2] - r[2]], along: 0.30 });
      } else if (what.startsWith('raw') || what === 'twine') { // the catch on a line, or a net over the shoulder, and both of them go into the chest in front of them in the end
        const net = what === 'twine';
        if (stands) s.arm(1, 0.04, 0.09, 0.25); else if (net) s.hand(1, -0.235, 0.345 + 0.01 * c, 0.285, [-0.6, -1, -0.1]); else s.reach(1, -0.43, 0.90 + 0.008 * Math.abs(c), 0.12 + 0.07 * c, [-1, -0.3, -0.5]);
        if (net && !stands) { s.trunk[0]! += 0.05; s.trunk[2]! -= 0.04; }
        s.toward(bows, (o) => { o.hip.set([0, -0.03, 0.03]); o.trunk.set([0.44, 0, 0]); o.gaze = 0; o.head.set([0.62, 0, 0]); o.reach(1, net ? -0.13 : -0.05, 1.16, 0.64, [-0.9, -0.5, -0.3]).reach(0, 0.15, net ? 1.16 : 1.07, 0.60, [0.9, -0.4, -0.3]); });
        if (stands) { /* it is in there */ } else if (net) s.prop('net_load', 'trunk', mid([-0.262, 0.615, 0], mid(s.where(0), s.where(1), 0.5), ramp(far, 0.5, 1.6)), { dir: plumb(s, 0.02 * Math.sin(p) * busy, 1, 0) });
        else s.prop(`catch_${what.slice(4)}`, 'right', [0, 0, 0], { dir: [0.08 * Math.sin(p - 0.5) * busy + 0.02 * idle, 1, -0.30 * late - 0.02 * idle], edge: [1, 0, 0.4] });
      } else {
        const pot = !what.endsWith('bucket'), heavy = stands || what === 'bucket' ? 0.12 : pot ? 0.5 : 1, way: V3 = [0.05 * Math.sin(p - 0.5) * busy + 0.012 * idle, 1, -(0.20 - 0.08 * heavy) * late - 0.01 * idle];
        s.hip[0]! += 0.03 * heavy; s.trunk[0]! += 0.05 * heavy; s.trunk[2]! += -0.17 * heavy + 0.03 * heavy * Math.sin(p) * busy; s.head[2]! -= 0.04 * heavy;
        s.arm(0, 0.04 - (0.42 - 0.2 * heavy) * c, 0.09 + 0.62 * heavy + 0.06 * heavy * Math.sin(p + 1) * busy, 0.28 + 0.2 * heavy);
        if (stands) s.arm(1, 0.04, 0.09, 0.25); else s.reach(1, -0.37 - 0.02 * heavy, 0.815 + 0.008 * Math.abs(c), 0.02 + (0.11 - 0.06 * heavy) * c, [-1, 0.1, -0.5]);
        s.toward(bows, (o) => { o.twist = 0; o.hip.set([-0.05, pot ? -0.43 : -0.37, -0.20]); o.trunk.set([0.62, -0.42, 0.15]); o.gaze = 0; o.head.set([0.50, -0.35, 0]); o.reach(1, STANDS[0], pot ? CAN.top[0] : STANDS[1] + BAIL, STANDS[2], [-0.9, -0.3, -0.4]).reach(0, 0.17, 0.44, 0.17, [0.9, 0.2, -0.4]); });
        const upright: V3 = stands ? [0, 1, 0] : mid(way, [0, 1, 0], bows);
        if (pot) s.prop('watering_can', stands ? 'ground' : 'right', stands ? [STANDS[0], 0, STANDS[2]] : [0, 0, 0], { dir: upright, along: stands ? 0 : CAN.top[0] });
        else if (stands) s.prop(what, 'ground', STANDS, { edge: grip(1), size: 0.44 }); else s.prop(what, 'right', [0, 0, 0], { dir: upright, edge: grip(1), size: 0.44, along: 1.04 });
      }
      rests(s, (far - FREE) / (8 - FREE));
    },
    cues: [[0.5, (e) => { if ((e.held === null || e.held === 'water_bucket') && e.far < SET && dice(e.n, e.seed) < 0.5) { const [x, y, z] = e.hand(1); e.fx.splash(x, y - 0.14, z, 0.05); e.audio.play('drip', x, y - 0.4, z, 0.07); } }]],
  },
  // two pails on a beam across the shoulders, and a hand on each rope so that they do not swing too much. With an empty bucket in mind they are on their way to the well.
  // Whoever begins with it goes down for it first: the beam lies behind them, and the pails stand on both sides
  yoke: {
    round: 5.2, bare: true,
    pose(s, { m, u, n, t, seed, busy, far, since }) {
      const none = m.thing === 'bucket', p = m.stride, v = far > 0.02 ? LIFTS * (1 - Math.min(1, far / FREE)) : since, stand = 1 - busy, fetch = v < LIFTS && stand > 0.001, squat = spell(v, 0.02, 0.5, 0.95, LIFTS) * stand;
      if (squat > 0) { s.hip[1]! -= 0.35 * squat; s.hip[2]! -= 0.11 * squat; s.trunk[0]! += 0.24 * squat; s.gaze *= 1 - squat; s.head[0]! += 0.30 * squat; for (const i of BOTH) s.shift(i, out(i) * 0.05 * squat, 0, 0, 0, out(i) * 0.2 * squat); }
      const onto = lerp(1, ramp(v, 0.46, 0.86), stand), holds = lerp(1, ramp(v, 0.92, 1.25), stand), hangs = onto > 0.98, neck = level(s, 0, 0.605, -0.03), top: V3 = [neck[0] + s.hip[0]!, neck[1] + s.hip[1]! + HIPS, neck[2] + s.hip[2]!], beam = mid(path(v, [0.14, ...BEAM], [0.46, 0, 0.47, -0.25]), top, onto);
      s.trunk[0]! += (none ? 0.03 : 0.08) * onto; s.trunk[1]! *= 1 - 0.5 * onto; s.hip[1]! -= none ? 0 : 0.012 * onto; s.head[0]! -= 0.05 * onto;
      for (const i of BOTH) {
        const o = out(i), end: V3 = [o * (YOKE - 0.02), 0.595, -0.02], a = (none ? 0.17 : 0.11) * Math.cos(p - 0.9 - i * 0.5) * busy + 0.02 * Math.sin(t * 1.7 + i * 2 + seed * 9) * (1 - squat), way = plumb(s, 0.05 * Math.sin(p - 0.7 + i) * busy + o * 0.04 * squat, 1, -a + 0.04 * squat);
        if (hangs) s.prop(none ? 'yoke_empty' : 'yoke_pail', 'trunk', end, { dir: way, edge: plumb(s, 0, 0, 1) });
        else s.prop(none ? 'bucket' : 'water_bucket', 'ground', PAIR(o), { edge: grip(1), size: 0.44 });
        s.toward(holds, (q) => { q.hand(i, end[0] - way[0] * 0.25, end[1] - way[1] * 0.25, end[2] - way[2] * 0.25, [o * 0.5, -1, -0.3]); });
        if (fetch) s.toward(spell(v, 0.02, 0.46, 0.92, 1.2) * stand, (q) => { q.reach(i, o * 0.43, Math.max(beam[1] - 0.02, s.hip[1]! + HIPS + 0.07), Math.max(beam[2], s.hip[2]! - 0.12) + 0.02, [o, -0.2, -0.8]); });
      }
      if (hangs) s.prop('yoke', 'trunk', [0, 0.605, -0.03]); else { const tilt = s.trunk[0]! * onto; s.prop('yoke', 'ground', beam, { dir: [0, Math.cos(tilt) * onto, 1 - onto + Math.sin(tilt) * onto], moves: true }); }
      if (n % 3 === 1) s.toward(spell(u, 0.15, 0.27, 0.55, 0.68) * (1 - ramp(far, 0, 0.5)), (o) => { o.hand(1, keys(u, [0.28, 0.03], [0.50, -0.16]), 0.80, 0.245, [-1, 0.25, 0.2]); o.head[0]! += 0.10; }); // wipes the forehead
      rests(s, (far - FREE) / (8 - FREE));
    },
    cues: [[0.19, (e) => { if (!e.n) { e.audio.play('rope', ...e.at(0, 1, 0), 0.12, 0.8); e.audio.play('clank', ...e.at(0.6, 0.4, 0), 0.06); } }], [0.3, (e) => { if (e.held !== 'bucket' && dice(e.n, e.seed) < 0.6) { const [x, y, z] = e.at(dice(e.n, 0.3) < 0.5 ? 0.64 : -0.64, 0.62, 0); e.fx.splash(x, y, z, 0.05); e.audio.play('drip', x, y, z, 0.06); } }], [0.75, (e) => { if (e.n % 2) e.audio.play('rope', ...e.at(0, 1.4, 0), 0.05, 0.8); }]],
  },
  // with a can, for what stands there and is so many metres high, or with a whole pail for whoever is thirstier than that
  pour: {
    round: WATERS, bare: true,
    pose(s, b) {
      const { u, n, t, seed, far, m } = b, top = far > 0.05 ? far : LOW;
      if (m.thing?.endsWith('bucket')) { empty(s, m.thing === 'bucket' ? { ...b, n: 1 } : b, top); return; }
      const w = u * WATERS, k = clamp((top - LOW) / 1.2, 0, 1), on = looks(n) ? 0 : 1, runs = spell(w, 0.15, 0.75, 2.95, 3.5) * on, sway = Math.sin(w * 2.9 + seed * 6) * spell(w, 0.8, 1.2, 2.6, 3.0) * on, toes = runs * ramp(k, 0.6, 1);
      s.foot(0, { x: 0.13, z: 0.16, pitch: 0.45 * toes, turn: 0.05 }).foot(1, { x: -0.16, z: -0.13, pitch: 0.55 * toes, turn: -0.45 });
      s.hip.set([0, -0.03 - 0.05 * runs * (1 - k) + 0.06 * toes, 0.01 - 0.09 * runs * (1 - k)]); s.trunk.set([lerp(0.03, lerp(0.42, 0.06, k), runs), lerp(-0.42, lerp(-0.42, -0.60, k), runs) + 0.07 * sway, 0]);
      s.gaze = 0; s.head.set([lerp(0.28, lerp(0.56, 0.02, k), runs), lerp(-0.02, -0.14 * k, runs) + 0.06 * sway, 0.06 * runs - 0.14 * toes]);
      const tip = lerp(0, lerp(0.62, 0.20, k), runs), at = mid([-0.10, 0.90 + 0.24 * ramp(k, 0.3, 0.6), 0.205], path(k, [0, -0.05, 0.93, 0.235], [0.5, -0.27, 1.20, 0.22], [1, -0.285, 1.68, 0.15]), runs), part = can(s, at, tip, 0.10 * sway + lerp(0.06, 0.14, k) * runs);
      const grip = k > 0.45 ? mid(part(CAN.top), part([CAN.foot[0] - 0.05, CAN.foot[1]]), ramp(runs, 0.05, 0.75)) : part(CAN.top);
      if (k > 0.45) grip[0] += 0.08 * runs;
      s.reach(0, ...grip, [0.9, -0.5, -0.3]);
      const rose = part(CAN.rose);
      if (on) falls(s, 'shower', 6, rose, [SPRAY[2] * (0.10 * sway + lerp(0.06, 0.14, k)), SPRAY[1], SPRAY[2]], rose[1] - top, w, ...RUNS);
      else s.toward(spell(w, 0.2, 1.0, 3.2, 4.0), (o) => { // is that enough?
        bend(o, 0.75 * (1 - k)); o.trunk[0]! += 0.05 + 0.10 * k; o.trunk[1] = -0.30; o.head.set([0.5 - 0.45 * k, 0.05, 0.12]); o.reach(1, -0.34, lerp(0.64, 0.80, k), 0.10, [-1, 0.1, -0.5]);
        o.reach(0, 0.10 + 0.02 * Math.sin(t * 5), clamp(top + 0.12, 0.30, 1.52), 0.52, [0.9, -0.3, -0.2]);
      });
    },
    cues: [
      [0.19, (e) => { if (e.held?.endsWith('bucket') || looks(e.n)) return; e.audio.play('pour', ...e.at(0, 0.5, 0.9), 0.14, 1.25); }],
      ...[0.30, 0.45, 0.60].map((at, i): [number, (e: Scene) => void] => [at, (e) => { if (e.held?.endsWith('bucket') || looks(e.n)) return; const p = e.at(0.05 * (i - 1), e.far > 0.05 ? e.far : LOW, 1.0); e.fx.splash(...p, 0.06); if (i === 1) e.audio.play('drip', ...p, 0.08); }]),
      [1.2 / WATERS, (e) => { if (e.held === 'water_bucket' && !e.n) e.audio.play('pour', ...e.at(0, 0.8, 0.9), 0.34); }], [1.5 / WATERS, (e) => { if (e.held === 'water_bucket' && !e.n) { const p = e.at(0, e.far > 0.05 ? e.far : LOW, 1.0); e.fx.splash(...p, 0.35); e.audio.play('splash', ...p, 0.16); } }], [1.9 / WATERS, (e) => { if (e.held === 'water_bucket' && !e.n) e.fx.splash(...e.at(0, e.far > 0.05 ? e.far : LOW, 1.0), 0.25); }],
    ],
  },
  // where there is a well, with a rope: the water is high up behind a rim. Where there is none, out of the pond
  draw: {
    bare: true,
    pose(s, b) { (b.level < DEEP ? scoop : hoist)(s, b); },
    cues: [
      ...wells((T) => T.off - 0.15, (e) => e.audio.play('throw', ...e.at(0, 1.3, 0.5), 0.14, 0.8)), ...wells((T) => T.wet, (e) => wets(e, 0, 1.93, 0.5, 'splash', 0.28)),
      ...wells((T) => T.down + 0.2, (e) => { const p = e.at(0, e.level - 0.1, 1.85); e.fx.bubbles(...p, 8); e.audio.play('fill', ...p, 0.14); }), ...wells((T) => T.down + 0.5, (e) => e.fx.bubbles(...e.at(0, e.level - 0.1, 1.7), 6)),
      ...[0, 1, 2, 3, 4].flatMap((i) => [...(i % 2 ? [] : wells((T) => (i < T.n ? T.down + (i + 0.2) * LOWER : NEVER), (e) => e.audio.play('rope', ...e.at(0, 1.1, 1), 0.05, 1.2))), ...wells((T) => (i < T.n ? T.up + (i + 0.12) * HAUL : NEVER), (e) => e.audio.play('rope', ...e.at(0, 1.1, 0.8), 0.11, 0.85 + 0.05 * (i % 3)))]),
      ...wells((T) => T.edge - 0.28, (e) => wets(e, 0, 1.68, 0.35, 'scoop', 0.20)), ...wells((T) => T.edge + 0.05, (e) => wets(e, 0.05, 1.68, 0.15, 'drip', 0.16)), ...wells((T) => T.edge + 0.3, (e) => wets(e, -0.05, 1.66, 0.08, 'drip', 0.12, 1.2)),
      ...wells((T) => T.rim, (e) => { const p = e.at(0, 1.02, 1.22); e.fx.splash(...p, 0.14); e.audio.play('thud', ...p, 0.12, 1.3); e.audio.play('clank', ...p, 0.06); }), ...wells((T) => T.near - 0.8, (e) => e.audio.play('rope', ...e.at(0, 1.1, 0.8), 0.08)),
      ...wells((T) => T.set, (e, side) => { const p = e.at(side * 0.59, 0.05, 0); e.fx.splash(p[0], p[1] + 0.35, p[2], 0.06); e.audio.play('clank', ...p, 0.07, 0.85); }),
      ...ponds(0.9, (e, side) => wets(e, side * 0.3, 0.78, 0.35, 'splash', 0.18)), ...ponds(1.25, (e, side) => { const p = e.at(side * 0.1, e.level - 0.05, 0.78); e.fx.bubbles(...p, 7); e.audio.play('fill', ...p, 0.14); }), ...ponds(1.6, (e, side) => e.fx.bubbles(...e.at(side * 0.1, e.level - 0.05, 0.78), 5)),
      ...ponds(2.3, (e, side) => wets(e, side * 0.1, 0.72, 0.30, 'scoop', 0.20)), ...ponds(2.55, (e, side) => wets(e, side * 0.1, 0.70, 0.10, 'drip', 0.14)), ...ponds(2.8, (e, side) => wets(e, side * 0.12, 0.66, 0.08, 'drip', 0.12, 1.2)),
      ...ponds(SCOOP, (e, side) => { const p = e.at(side * 0.59, 0.05, 0); e.fx.splash(p[0], p[1] + 0.35, p[2], 0.06); e.audio.play('clank', ...p, 0.07, 0.85); }),
    ],
  },
  // at the edge of the water with a tub beside them: every piece goes in, is rubbed and wrung out, and held up to see whether the stain is gone
  rinse: {
    round: WASHES, bare: true,
    pose(s, b) {
      const { u, n, t, seed } = b, w = u * WASHES, what = PIECES[Math.floor(dice(n, seed) * 4)]!, tub = Math.max(1 - ramp(w, 0.15, 0.85), ramp(w, 7.5, 8.15)), up = spell(w, 6.1, 6.7, 7.6, 8.3), wrings = spell(w, 4.9, 5.35, 6.05, 6.35), wet = spell(w, 0.6, 1.0, 2.8, 3.2), swish = Math.sin((w - 1.0) * 5.2) * spell(w, 0.95, 1.25, 2.55, 2.85), rubs = spell(w, 3.1, 3.4, 4.7, 4.95), rub = Math.sin(w * 11) * rubs;
      brink(s, clamp(up + 0.10 * tub + 0.55 * wrings, 0, 1), lerp(lerp(lerp(1.12, 0.42, wrings), 0.72, tub), -0.04, up) + 0.03 * rub, lerp(0.14 * swish, 0.92, tub));
      s.gaze = 0; s.head.set([0.55 - 0.20 * wrings - 0.48 * up, lerp(0.10 * swish, 0.55, tub), 0.10 * up * Math.sin(t * 1.1)]);
      const c = path(w, [0, 0.43, 0.355, 0.27], [0.15, 0.43, 0.345, 0.27], [0.9, 0.02, 0.075, 0.70], [2.8, 0, 0.075, 0.72], [3.3, 0, 0.16, 0.66], [4.8, 0, 0.16, 0.66], [5.35, 0, 0.56, 0.60], [6.1, 0, 0.58, 0.60], [6.75, 0, 1.02, 0.56], [7.5, 0, 1.02, 0.56], [7.95, 0.27, 0.70, 0.54], [8.45, 0.43, 0.355, 0.27], [8.8, 0.43, 0.355, 0.27]), wide = keys(w, [0, 0.05], [0.7, 0.06], [1.1, 0.13], [2.7, 0.13], [3.2, 0.065], [4.8, 0.065], [5.3, 0.215], [6.1, 0.215], [6.35, 0.10], [6.8, 0.17], [7.6, 0.17], [8.2, 0.06]);
      c[0] += 0.16 * swish; c[2] += 0.03 * Math.cos((w - 1.0) * 5.2) * wet;
      const shake = spell(w, 7.0, 7.1, 7.35, 7.45) * Math.sin(w * 26), twist = ramp(w, 5.35, 5.75) * 1.5 + spell(w, 5.75, 5.9, 6.0, 6.15) * 0.5;
      c[2] += 0.05 * shake * up;
      for (const i of BOTH) { const o = out(i); s.reach(i, c[0] + o * wide, c[1] + o * 0.028 * rub + 0.02 * wrings * o * Math.sin(twist * 2), c[2] + o * 0.035 * rub, [o * 0.9, -0.4 + 0.3 * up, -0.4]); }
      const put = (kind: string, size: number, dir: V3 = [0, 1, 0]) => s.prop(`wash_${kind}_${what}`, 'ground', c, { dir, size, moves: true });
      if (w < 0.95 || (w > 3.0 && w < 5.05) || w > 8.15) put('wad', w > 8.15 ? 1 : 1, [0.3 * rub, 1, 0.3 * rub]);
      else if (w < 3.0) put('shirt', keys(w, [0.95, 0.5], [1.25, 0.9], [2.7, 0.9], [3.0, 0.5]), [-0.55 * Math.cos((w - 1.0) * 5.2) * spell(w, 0.95, 1.25, 2.55, 2.85), 1, -0.25]);
      else if (w < 6.35) { put('twist', keys(w, [5.05, 0.8], [5.3, 1.25]), [0, Math.cos(twist), Math.sin(twist)]); falls(s, 'trickle', 4, c, [0, 0, 0], c[1] - b.level, w, 5.4, 6.1); }
      else put('shirt', keys(w, [6.35, 0.6], [6.8, 1], [7.7, 1], [8.15, 0.5]), [0, 1, -0.35 * shake]);
      s.prop('wash_tub', 'ground', TUB, { edge: ASKEW });
    },
    cues: [
      [1.0 / WASHES, (e) => { const p = e.at(0, e.level, 0.78); e.fx.splash(...p, 0.18); e.audio.play('swim', ...p, 0.14, 1.2); }], [1.75 / WASHES, (e) => { const p = e.at(0.12, e.level, 0.8); e.fx.splash(...p, 0.10); e.audio.play('scoop', ...p, 0.10); }], [2.4 / WASHES, (e) => e.fx.splash(...e.at(-0.12, e.level, 0.8), 0.10)],
      [3.6 / WASHES, (e) => e.audio.play('squelch', ...e.at(0, 0.2, 0.66), 0.09)], [4.3 / WASHES, (e) => { if (e.n % 2) e.audio.play('squelch', ...e.at(0, 0.2, 0.66), 0.07, 1.15); }],
      ...[5.45, 5.7, 5.95].map((at, i): [number, (e: Scene) => void] => [at / WASHES, (e) => { const p = e.at(0.06 * (i - 1), i ? e.level : 0.5, 0.62); e.fx.splash(...p, 0.07); if (i !== 1) e.audio.play('drip', ...p, 0.12); }]),
      [7.02 / WASHES, (e) => e.audio.play('shake', ...e.at(0, 0.9, 0.55), 0.10)], [8.4 / WASHES, (e) => e.audio.play('cloth', ...e.at(0.45, 0.3, 0.2), 0.08)],
    ],
  },
  // a flat stone, a long look at the water, and off it goes, low from the side
  skim: {
    round: SKIMS, bare: true,
    pose(s, b) {
      const { u, n, t, seed, sit, far, level } = b, w = u * SKIMS, sits = sit > 0.5, touch = hops(far, n, seed), last = touch[touch.length - 1]!, glad = touch.length >= 4 && dice(n, seed + 0.6) < 0.75;
      if (!sits) s.foot(0, { x: 0.13, z: 0.06, turn: 0.10 }).foot(1, { x: -0.14, z: -0.05, turn: -0.30 });
      // bends down for it
      s.toward(spell(w, 0.05, 0.55, 0.70, 1.25), (o) => {
        if (sits) { o.trunk[2]! += 0.30; o.trunk[0]! += 0.10; o.hand(1, -0.44, -0.02, 0.06, [-1, 0, -0.4]); } else { bend(o, 1.1); o.trunk[1] = -0.35; o.reach(1, -0.22, 0.10, 0.36, [-0.9, -0.1, -0.5]).reach(0, 0.17, 0.44, 0.20, [0.9, 0.2, -0.4]); }
        o.gaze = 0; o.head.set([0.6, -0.35, 0]);
      });
      // turns it over, and looks where it is to go
      s.toward(spell(w, 1.05, 1.5, 2.3, 2.7), (o) => { const sees = ramp(w, 1.85, 2.1); o.trunk[0]! += 0.04; o.gaze = 0; o.head.set([0.42 - 0.38 * sees, -0.18 + 0.18 * sees, 0.08 * sees]); o.hand(1, -0.10, 0.30 + 0.01 * Math.sin(t * 8), 0.32, [-0.8, -0.8, -0.3]).hand(0, 0.045, 0.255, 0.30, [0.8, -0.8, -0.3]); });
      const wind = w < AWAY ? ramp(w, 2.35, 2.92) : 0, throws = w < AWAY ? clamp((w - 2.98) / (AWAY - 2.98), 0, 1) ** 1.6 : 1, past = w < AWAY ? 0 : 1 - (1 - clamp((w - AWAY) / 0.22, 0, 1)) ** 2, ends = 1 - ramp(w, 3.75, 4.35);
      // winds up, throws, and the arm goes on to the other side
      s.toward(Math.max(wind, w >= AWAY ? ends : 0), (o) => {
        const k = throws, q = past;
        if (!sits) { o.foot(0, { x: 0.15, z: 0.23, turn: 0.15 }).foot(1, { x: -0.17, z: -0.20, pitch: 0.55 * k, turn: -0.55 }); o.hip.set([0, -0.12 + 0.02 * k, -0.08 + 0.13 * k]); o.twist = 0; }
        const from = [0.22, sits ? -0.65 : -0.95, 0.24], to = [0.34, sits ? 0.45 : 0.70, 0.02];
        for (let j = 0; j < 3; j++) o.trunk[j] = lerp(lerp(from[j]!, LETS.trunk[j]!, k), to[j]!, q);
        o.gaze = 0; o.head.set([0.10, 0, 0.05]);
        o.hand(1, ...mid(mid([-0.62, 0.24, -0.18], [...LETS.hand], k), [0.03, 0.33, 0.35], q), [-1, -0.3, -0.5]).hand(0, ...mid(mid([0.32, 0.44, 0.41], [0.52, 0.22, 0.10], k), [0.44, 0.14, -0.16], q), [0.8, -0.5, -0.5]);
      });
      // and now they count
      const follows = spell(w, 3.5, 3.9, 4.9, 5.3);
      s.head[0]! += 0.04 * follows; if (follows > 0) { s.gaze *= 1 - follows; s.trunk[0]! += 0.10 * follows; }
      s.toward(spell(w, 5.0, 5.3, 6.0, 6.45), (o) => {
        o.gaze = 0.3;
        if (glad) { const pump = 0.06 * Math.sin((w - 5.2) * 14) * spell(w, 5.2, 5.3, 5.8, 6.0); o.hand(1, -0.36, 0.72 + pump, 0.24, [-0.7, -0.8, 0.1]); o.trunk[0]! -= 0.10; o.head.set([-0.10, 0, -0.06]); o.jaw = 0.32; if (!sits) o.hip[1]! += 0.5 * pump; }
        else { for (const i of BOTH) o.hand(i, out(i) * 0.40, 0.285, 0.20, [out(i) * 0.3, -1, -0.5]); o.head.set([0.06, 0, 0.20]); o.jaw = 0.10; } // who knows
      });
      // the stone
      if (w > 0.62 && w < AWAY) s.prop('skimmer', 'right', [0, 0.0, 0.045], { dir: [0.15, 1, 0.1], edge: [1, 0, 0] });
      const since = w - AWAY;
      if (since < 0 || since > last[1] + 0.8) return;
      let i = touch.length - 1;
      while (i >= 0 && touch[i]![1] > since) i--;
      const from = i < 0 ? START(sits) : [0, level, touch[i]![0]] as V3, to = touch[i + 1];
      const spin: V3 = [Math.cos(t * 22), 0, Math.sin(t * 22)];
      for (const [z, at] of touch) { const x = (since - at) / 0.8; if (x > 0 && x < 1) s.prop('ring', 'ground', [0, level + 0.012, z], { size: 0.25 + 1.5 * x ** 0.7, edge: [Math.cos(z * 9), 0, Math.sin(z * 9)], moves: true }); }
      if (to) { const t0 = i < 0 ? 0 : touch[i]![1], x = (since - t0) / (to[1] - t0), c = mid(from, [0, level, to[0]], x); s.prop('skimmer', 'ground', [c[0], c[1] + 0.02 + (i < 0 ? 0.10 : 0.07 + 0.20 * (to[0] - from[2])) * 4 * x * (1 - x), c[2]], { dir: [0, 1, -0.12], edge: spin, moves: true }); }
      else { const x = since - last[1]; s.prop('skimmer', 'ground', [0, level - 0.5 * x, last[0] + 0.22 * (1 - Math.exp(-5 * x))], { dir: [0, 1, 0.8 * x], edge: [1, 0, 0], moves: true }); }
    },
    cues: [
      [0.62 / SKIMS, (e) => e.audio.play('tick', ...e.at(-0.2, 0.1, 0.4), 0.08)], [3.06 / SKIMS, (e) => e.audio.play('throw', ...e.at(-0.4, 0.9, 0.2), 0.14)],
      ...[0, 1, 2, 3, 4].map((i): [(b: Beat) => number, (e: Scene) => void] => [(b) => (AWAY + (hops(b.far, b.n, b.seed)[i]?.[1] ?? 3.2)) / SKIMS, (e) => { const h = hops(e.far, e.n, e.seed), p = h[i]; if (p) { const end = i === h.length - 1; stir(e, p[0], end ? 0.24 : 0.17 - 0.02 * i, end ? 0.24 : 0.20 - 0.02 * i, end ? 0.9 : 1.25 + 0.12 * i); } }]),
    ],
  },
};
/** From where the stone sets out. */
const START = (sits: boolean): V3 => (sits ? [-0.33, 0.36, 0.44] : [-0.33, 0.82, 0.46]);
