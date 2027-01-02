import { clamp } from '../../../core/math.ts';
import * as B from '../../../world/blocks.ts';
import type { Act } from '../../acts.ts';
import type { V3 } from '../../flesh.ts';
import type { Beat, Clip, Scene } from '../clips.ts';
import { back, bent, turn, vec } from '../limbs.ts';
import { HIPS, type Stance } from '../stance.ts';
import { arc, dice, keys, mid, path, ramp, spell } from '../timing.ts';

/** Around the house, and when the day's work is done. */

type Side = 0 | 1;
const SIDES = [0, 1] as const, out = (i: number) => (i ? -1 : 1);
/** So many metres from a place in a direction, and a direction as it is exactly one metre long. */
const along = (a: V3, d: V3, far: number): V3 => [a[0] + d[0] * far, a[1] + d[1] * far, a[2] + d[2] * far];
const unit = ([x, y, z]: V3): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
/** Wipes the forehead with the back of a hand, from `u` = 0 to 1. */
const wipe = (s: Stance, i: Side, u: number) => s.hand(i, out(i) * keys(u, [0.15, -0.05], [0.85, 0.17]), 0.80, 0.245, [out(i), 0.25, 0.2]);
const akimbo = (s: Stance, i: Side) => s.hand(i, out(i) * 0.262, 0.125, 0.055, [out(i), 0.1, -0.35]);
/** One of the hands goes somewhere else by `k`, and around the chest on its way there. */
const moves = (s: Stance, i: Side, k: number, to: (o: Stance) => void) => s.toward(k, to).nudge(i, 0, 0, 0.11 * Math.sin(Math.PI * Math.min(1, k)));

// ------------------------------------------------------------------ the broom

/** After five strokes to and fro there is a pause as long as two of them. How far they are in it, 0..1, or -1 while they sweep. */
const pause = (n: number, u: number, seed: number) => { const k = (n + Math.floor(seed * 3)) % 7; return k < 5 ? -1 : (k - 5 + u) / 2; };

// ------------------------------------------------------------------ hammer and nails

/** Where the nails go in, one round after the other: to the left, and how high. The wood begins half a metre ahead. */
const nailed = (n: number): V3 => { const [x, y] = ([[-0.050, 0.895], [0.055, 0.800], [0.000, 0.935], [-0.060, 0.745]] as const)[n % 4]!; return [x + 0.03 * (dice(n, 3) - 0.5), y, 0.50]; };
/** When the hammer meets the nail: twice with care, while they still hold it, and three times from far above. */
const TAPS = [0.262, 0.325] as const, BLOWS = [0.465, 0.560, 0.655] as const;
/** How far back the hammer is, 0..1. */
function raised(u: number): number {
  if (u < 0.350) return keys(u, [0.235, 0.26], [TAPS[0], 0], [0.272, 0], [0.298, 0.26], [TAPS[1], 0], [0.337, 0]);
  for (const [i, h] of BLOWS.entries()) if (u < h) { const from = i ? BLOWS[i - 1]! + 0.008 : 0.350, top = h - 0.034; return u < top ? ramp(u, from, top) : 1 - ((u - top) / 0.034) ** 2; }
  return 0;
}

// ------------------------------------------------------------------ washing

/** Little steps on the spot: from one of these places to the next one, and there they stay from one moment to another. Says where the hips are. */
type Stay = readonly [from: number, to: number, x: number, z: number];
function paces(s: Stance, u: number, stays: readonly Stay[]): [number, number] {
  let i = 0;
  while (i < stays.length - 2 && u >= stays[i + 1]![0]) i++;
  const [, from, x, z] = stays[i]!, [to, , x2, z2] = stays[i + 1]!, g = clamp((u - from) / (to - from), 0, 1), twice = Math.hypot(x2 - x, z2 - z) > 0.28, lead = x2 >= x ? 0 : 1;
  for (const f of SIDES) {
    const late = f === lead ? 0 : 0.25, a = ramp(g, twice ? late : late * 2, (twice ? late + 0.27 : late * 2 + 0.5)), b = twice ? ramp(g, late + 0.48, late + 0.75) : a, k = (a + b) / 2, up = twice ? Math.sin(Math.PI * a) + Math.sin(Math.PI * b) : Math.sin(Math.PI * a);
    s.foot(f, { x: x + (x2 - x) * k + out(f) * 0.125, y: 0.045 * up, z: z + (z2 - z) * k - 0.02 * out(f), pitch: 0.25 * up, turn: out(f) * 0.14 });
  }
  const k = ramp(g, 0, 1);
  s.hip[0] = x + (x2 - x) * k; s.hip[2] = z + (z2 - z) * k;
  return [s.hip[0]!, s.hip[2]!];
}
/**
 * What they have washed, in the order in which it is hung up: something large over the rail on one side of the post ahead, two smaller things on the
 * other side, and the socks onto the post. `x` is where that goes, `step` where they stand for it, aside and up to the fence, `wide` how far apart the
 * hands have it, `high` and `ahead` where its upper edge is.
 */
const LINE = [
  { of: ['sheet', 'blanket'], x: 0.500, step: [0.29, 0.25], wide: 0.270, high: 0.856, ahead: 0.927 }, { of: ['shirt', 'smock', 'towel'], x: -0.360, step: [-0.25, 0.25], wide: 0.120, high: 0.856, ahead: 0.927 },
  { of: ['trousers', 'breeches', 'shawl'], x: -0.715, step: [-0.58, 0.25], wide: 0.120, high: 0.856, ahead: 0.927 }, { of: ['socks', 'stockings'], x: 0, step: [0, 0.20], wide: 0.085, high: 1.043, ahead: 0.846 },
] as const;
const piece = (i: number, seed: number) => { const { of } = LINE[i]!; return `home_${of[Math.floor(dice(i + 11, seed) * of.length)]!}`; };
/** All of it is on the fence after so many rounds. So many more, and it is dry; and then they take down two things in each of them. */
const PIECES = LINE.length, DRIES = 2, DOWN = 2;
/** Where they stand when they bend down to the basket beside them, and where that is. */
const AT = 0.20, TUB = 0.75;
/** Both hands have something between them: where the middle of it is, how far away from there they are, and how far it is turned. */
const grip = (s: Stance, k: number, [x, y, z]: V3, far: number, yaw: number) => { for (const i of SIDES) moves(s, i, k, (o) => o.reach(i, x + out(i) * far * Math.cos(yaw), y, z - out(i) * far * Math.sin(yaw), [out(i) * 0.8, -0.6, -0.3])); };
/** Down to the basket, which is on that side of them. */
const delve = (s: Stance, k: number, o: number) => s.toward(k, (a) => { a.hip[0]! += 0.05 * o; a.hip[1] = -0.32; a.hip[2]! -= 0.05; a.trunk.set([0.95, 1.05 * o, 0]); a.twist = 0.30 * o; a.head.set([0.62, 0.95 * o, 0]); });
/** A piece of washing that hangs from both hands. What is below flies up in front of them by so much when they shake it. */
function dangles(s: Stance, key: string, size: number, flies = 0) {
  const [x, y, z] = mid(s.where(0), s.where(1), 0.5), a = s.trunk[0]! - flies, c = Math.cos(a), n = Math.sin(a);
  s.prop(key, 'trunk', [x, y - 0.031 * c + 0.042 * n, z + 0.042 * c + 0.031 * n], { dir: [0, c, -n], size });
}
const bundle = (s: Stance, key: string) => { const [x, y, z] = mid(s.where(0), s.where(1), 0.5); s.prop(`${key}_folded`, 'trunk', [x, y - 0.05, z + 0.03]); };
/** Out of the basket, twice through the air, and over the rail with it, where one hand keeps it and the other one smooths it. */
function hangs(s: Stance, u: number, i: number, o: number, key: string) {
  const { x, step, wide, high, ahead } = LINE[i]!, far = x * o, down = spell(u, i ? 0 : 0.03, 0.105, 0.125, 0.25), there = spell(u, 0.49, 0.58, 0.84, 0.92), strokes = spell(u, 0.615, 0.66, 0.78, 0.83);
  const [X] = paces(s, u, [[0, i ? 0 : 0.01, i ? AT * o : 0, 0], [i ? 0.01 : 0.10, 0.40, AT * o, 0], [0.56, 0.86, step[0] * o, step[1]], [1, 1, i < PIECES - 1 ? AT * o : 0, 0]]);
  s.head.set([0.34, 0, 0]);
  s.toward(there, (a) => { a.trunk.set([0.50 + 0.20 * strokes, 0, 0]); a.hip[1]! -= 0.05 + 0.03 * strokes; a.head.set([0.50, (far - X) * 0.5, 0]); });
  delve(s, down, o);
  const size = keys(u, [0.235, 0.35], [0.300, 1]), lifted = keys(u, [0.25, 1.02], [0.290, 1.30], [0.325, 1.04], [0.350, 1.04], [0.380, 1.30], [0.415, 1.04], [0.47, 1.12]), at = mid(mid([X, lifted, 0.40 + s.hip[2]!], [far, high + 0.031, ahead - 0.042], there), [o * (TUB - 0.06), 0.30, 0.01], down);
  grip(s, spell(u, 0, 0.06, 0.86, 0.95), at, (wide * size + 0.045) * (1 - down) + 0.105 * down, 1.05 * o * down);
  const q: Side = far > X ? 0 : 1, rub = keys(u, [0.65, 0], [0.70, 1], [0.725, 0.15], [0.775, 1], [0.83, 0]);
  s.toward(strokes, (a) => a.reach(q, far + out(q) * wide * 0.35, high - 0.02 - 0.15 * rub, ahead - 0.065, [out(q) * 0.8, -0.5, -0.3]));
  if (u >= 0.115 && u < 0.235) bundle(s, key); else if (u >= 0.235 && u < 0.585) dangles(s, key, size, arc(u, 0.295, 0.370) * 1.35 + arc(u, 0.385, 0.460) * 1.2);
}
/** Off the fence, folded on the way, and into the basket. */
function folds(s: Stance, v: number, i: number, o: number, key: string) {
  const { x, step, wide, high, ahead } = LINE[i]!, far = x * o, there = spell(v, 0.15, 0.27, 0.31, 0.46), down = spell(v, 0.62, 0.77, 0.82, 0.96);
  const [X] = paces(s, v, [[0, 0, i < PIECES - 1 ? AT * o : 0, 0], [0.23, 0.33, step[0] * o, step[1]], [0.62, 1, AT * o, 0], [1, 1, AT * o, 0]]);
  s.head.set([0.34, 0, 0]);
  s.toward(there, (a) => { a.trunk.set([0.50, 0, 0]); a.hip[1]! -= 0.05; a.head.set([0.50, (far - X) * 0.5, 0]); });
  delve(s, down, o);
  const size = keys(v, [0.33, 1], [0.50, 0.42]), at = mid(mid([X, 1.06, 0.40 + s.hip[2]!], [far, high + 0.031, ahead - 0.042], there), [o * (TUB - 0.06), 0.33, 0.01], down);
  grip(s, spell(v, 0.10, 0.26, 0.84, 0.97), at, (wide * size + 0.045) * (1 - down) + 0.105 * down, 1.05 * o * down);
  if (v >= 0.285 && v < 0.50) dangles(s, key, size); else if (v >= 0.50 && v < 0.80) bundle(s, key);
}
/** They look along the fence, wipe their foreheads, and feel whether it is dry. */
function waits(s: Stance, w: number, o: number) {
  const feels = spell(w, 0.60, 0.68, 0.88, 0.96), q: Side = o > 0 ? 0 : 1;
  paces(s, w, [[0, 0.56, 0, 0], [0.66, 0.90, o * 0.27, 0.25], [1, 1, 0, 0]]);
  s.head.set([0.28 - 0.5 * spell(w, 0.26, 0.34, 0.46, 0.52) + 0.25 * feels + 0.2 * arc(w, 0.84, 0.90), 0.45 * Math.sin(w * 16) * spell(w, 0.02, 0.08, 0.20, 0.28), 0.06 * o]);
  for (const i of SIDES) moves(s, i, spell(w, 0, 0.06, 0.50, 0.58), (a) => akimbo(a, i));
  s.toward(spell(w, 0.24, 0.32, 0.44, 0.52), (a) => wipe(a, 0, ramp(w, 0.30, 0.44)));
  s.toward(feels, (a) => { a.trunk.set([0.58, 0, 0]); a.hip[1]! -= 0.05; a.reach(q, o * (0.46 + 0.07 * Math.sin(w * 60)), 0.77 + 0.03 * Math.cos(w * 60), 0.865, [o * 0.8, -0.5, -0.3]); });
}

// ------------------------------------------------------------------ what they carry

/**
 * Something they have in front of them or on the shoulder, and which they can put down: what it looks like, how they carry it, which says where it is,
 * where its top points and where its left side does, all of that seen from the hips; where it stands afterwards, how they bend over it there, and
 * which foot takes a step for it.
 */
interface Load { key: string; has(s: Stance, b: Beat, slips: number): readonly [at: V3, dir: V3, edge: V3]; spot: V3; edge: V3; bows(s: Stance): void; steps?: Side }
const T = turn(), V = vec();
/** A direction on the ground, seen by somebody who is bent like that. */
const within = (s: Stance, x: number, y: number, z: number): V3 => { back(V, bent(T, s.trunk[0]!, s.trunk[1]!, s.trunk[2]!), x, y, z); return [V[0]!, V[1]!, V[2]!]; };
/** Carries it while `far` is 0. From there to 4 they bend down with it until it stands on the ground, and from there to 8 they get up again without it. */
function carries(s: Stance, b: Beat, { key, has, spot, edge, bows, steps }: Load) {
  const low = ramp(b.far, 0, 4), free = ramp(b.far, 4, 8), lifts = () => { if (steps !== undefined) s.shift(steps, 0, 0.055 * Math.sin(Math.PI * (low - free)), 0); };
  if (free > 0) { s.arm(0, 0.02, 0.09, 0.24).toward(1 - free, bows).prop(key, 'ground', spot, { edge, moves: true }); lifts(); return; }
  let [at, up, side] = has(s, b, slip(b.u) * (1 - low));
  s.toward(low, (o) => { bows(o); at = mid(at, within(o, spot[0] - o.hip[0]!, spot[1] - HIPS - o.hip[1]!, spot[2] - o.hip[2]!), low); up = mid(up, within(o, 0, 1, 0), low); side = mid(side, within(o, ...edge), low); });
  s.prop(key, 'trunk', at, { dir: unit(up), edge: unit(side) });
  lifts();
}
/** Where something stands that they have put down: so far ahead of them, or beside them if it is the box with their tools. */
const BEFORE = 0.46, TOOLS: V3 = [0.46, 0, 0.12];
/** With a straight back and both hands on something that stands in front of their feet: so wide is it, and so high up is where they have it. */
const squats = (wide: number, high: number) => (s: Stance) => { s.hip.set([0, -0.40, -0.18]); s.twist = 0; s.trunk.set([0.98, 0, 0]); s.gaze = 0; s.head.set([0.80, 0, 0]); for (const i of SIDES) s.foot(i, { x: out(i) * 0.138, z: 0, turn: out(i) * 0.22 }).reach(i, out(i) * wide, high, BEFORE, [out(i) * 0.9, 0.1, -0.5]); };
/** One step aside, and down to a basket there, on the side `o`. */
const aside = (o: number) => (s: Stance) => {
  s.hip.set([o * 0.20, -0.38, -0.02]); s.twist = 0.35 * o; s.trunk.set([0.95, 1.25 * o, 0]); s.gaze = 0; s.head.set([0.70, 1.25 * o, 0]);
  s.foot(o > 0 ? 0 : 1, { x: o * 0.36, z: 0.02, turn: o * 0.9 }).foot(o > 0 ? 1 : 0, { x: -o * 0.12, z: -0.05, turn: o * 0.35, pitch: 0.3 });
  for (const i of SIDES) s.reach(i, o * TUB, 0.25, -out(i) * o * 0.29, [out(i) * 0.9 * 0.3, 0.3, -0.4]);
};
/** Something heavy slips down little by little, until it is pushed up again with a jerk. */
const slip = (u: number) => keys(u, [0.04, 0], [0.80, 1], [0.86, 1.35], [0.92, -0.45], [1, 0]);
/** How far somebody has got with a step, -1..1, and how much they bend under it. */
function trudge(s: Stance, { u, busy, m, t }: Beat, heavy: number) {
  const step = Math.sin(m.stride) * busy, dip = spell(u, 0.80, 0.86, 0.88, 0.95);
  s.trunk[0]! += -0.19 * heavy + 0.10 * dip * heavy; s.trunk[2]! += 0.055 * step * heavy; s.hip[0]! += 0.014 * step * heavy;
  s.hip[1]! -= (0.030 + 0.016 * Math.abs(step) + 0.045 * dip) * heavy; s.hip[2]! += 0.055 * heavy;
  for (const i of SIDES) s.shift(i, out(i) * 0.028 * heavy, 0, 0, 0, out(i) * 0.10 * heavy);
  s.jaw = 0.04 + 0.05 * heavy * Math.max(0, Math.sin(t * 4.4));
}
/** The long pole for the lamps upright beside them, with its flame above their heads. */
const POLE: { at: V3; dir: V3; along: number } = { at: [-0.345, 0.985, 0.235], dir: unit([-0.10, 1, 0.07]), along: 0.72 };
const flame = (s: Stance, t: number) => s.prop('home_flame', 'tip', [0, 0, 0], { dir: [0.10 * Math.sin(t * 7.1), 1, 0.08 * Math.sin(t * 9.7)], size: 0.95 + 0.14 * Math.sin(t * 17) * Math.sin(t * 5.3) });

export const HOMES: Partial<Record<Act, Clip>> = {
  // a stroke to one side and one back, with the lower hand in the middle and the upper one against the direction of the twigs. Now and then they lean on the broom
  sweep: {
    round: 2.7,
    pose(s, { u, n, seed, t }) {
      const o = seed < 0.25 ? -1 : 1, low: Side = o > 0 ? 1 : 0, top: Side = o > 0 ? 0 : 1, v = pause(n, u, seed), k = spell(v, 0.03, 0.20, 0.82, 0.98), leans = (Math.floor((n + Math.floor(seed * 3)) / 7) + Math.floor(seed * 10)) % 2 === 0;
      const swing = v < 0 ? keys(u, [0.05, -1], [0.40, 1], [0.55, 1], [0.90, -1]) : -1, lift = v < 0 ? arc(u, 0.34, 0.60) + arc(u < 0.5 ? u + 1 : u, 0.84, 1.10) : arc(v, -0.08, 0.06), tilt = 0.54 * swing;
      for (const i of SIDES) { // every stroke one foot gets a little further
        const off = (q: number): [number, number] => [(dice(q, seed + i * 0.37) - 0.5) * 0.07, (dice(q + 40, seed + i * 0.37) - 0.5) * 0.13], a = off(n), b = off(n + 1), at = v < 0 ? 0.36 + 0.46 * ((i + n) % 2) : 0.4, g = ramp(u, at, at + 0.16);
        s.foot(i, { x: out(i) * 0.165 + a[0] + (b[0] - a[0]) * g, y: 0.045 * Math.sin(Math.PI * g), z: out(i) * o * 0.085 + a[1] + (b[1] - a[1]) * g, pitch: 0.25 * Math.sin(Math.PI * g), turn: out(i) * (0.16 + 0.10 * (out(i) * o < 0 ? 1 : 0)) });
      }
      s.hip.set([-o * 0.045 * swing, -0.055 - 0.02 * swing * swing, -0.05]); s.trunk.set([0.37, o * 0.17 * swing, -o * 0.06 * swing]); s.twist = o * 0.08 * swing;
      s.gaze = 0; s.head.set([0.52, o * 0.34 * swing, 0]);
      let hand: V3 = [o * 0.035 * swing, 0.845 - 0.050 * swing * swing + 0.055 * lift, 0.405 + 0.015 * swing], dir = unit([-o * Math.sin(tilt), 0.940 * Math.cos(tilt), -0.300 * Math.cos(tilt)]), from = 0.90, apart = 0.37;
      if (k > 0) {
        s.toward(k, (o2) => {
          if (leans) { o2.hip.set([o * 0.035, -0.055, -0.13]); o2.trunk.set([0.31, -o * 0.06, -o * 0.05]); o2.head.set([0.02, 0.60 * Math.sin(v * 7), 0.07 * o]); o2.gaze = 0.3; o2.foot(low, { x: out(low) * 0.09, z: -0.17, pitch: 0.75, turn: out(low) * 0.1, firm: 0 }); }
          else { o2.hip.set([0, -0.005, 0]); o2.trunk.set([0.03, 0, 0]); o2.head.set([0.10, 0.2 * o * Math.sin(v * 6), 0.06]); o2.gaze = 0.3; }
        });
        const rest = leans ? { hand: [o * 0.02, 1.185, 0.345] as V3, dir: unit([0.01, 0.935, -0.355]), from: 1.265, apart: 0.095 } : { hand: [-o * 0.37, 0.985, 0.29] as V3, dir: unit([-o * 0.02, 1, -0.03]), from: 0.985, apart: 0.34 };
        hand = mid(hand, rest.hand, k); dir = unit(mid(dir, rest.dir, k)); from += (rest.from - from) * k; apart += (rest.apart - apart) * k;
      }
      s.reach(low, ...hand, [-o * 0.8, -0.5, -0.4]).reach(top, ...along(hand, dir, apart), [o * 0.8, -0.3, -0.3]);
      if (!leans) moves(s, top, spell(v, 0, 0.13, 0.87, 1), (o2) => akimbo(o2, top)).toward(spell(v, 0.20, 0.34, 0.60, 0.74), (o2) => wipe(o2, top, ramp(v, 0.32, 0.62)));
      s.prop('home_broom', low ? 'right' : 'left', [0, 0, 0], { dir, edge: [1, 0, 0], along: from });
      s.head[0]! += 0.015 * Math.sin(t * 1.7);
    },
    cues: [[0.10, (e) => stroke(e, -1)], [0.60, (e) => stroke(e, 1)], [0.30, (e) => whirl(e, 1)], [0.80, (e) => whirl(e, -1)]],
  },
  // whatever is carried through the village: heavy boxes, barrels and sacks, a basket full of washing, a broom over the shoulder, tools, or the pole for the lamps
  crate: {
    round: 4.2, bare: true,
    pose(s, b) {
      const { busy, m, seed, t } = b, o = seed < 0.5 ? 1 : -1, step = Math.sin(m.stride) * busy, c = Math.cos(m.stride) * busy;
      s.arm(1, 0.06 + 0.25 * c, 0.11, 0.34);
      switch (m.thing) {
        case 'torch': // the other arm swings as always
          s.toward(1, (a) => a.reach(1, POLE.at[0], POLE.at[1] + 0.006 * step, POLE.at[2], [-0.7, -0.8, -0.4]));
          s.prop('home_pole', 'right', [0, 0, 0], { dir: [POLE.dir[0] + 0.02 * step, POLE.dir[1], POLE.dir[2] + 0.02 * c], along: POLE.along, tip: 1.60 }); flame(s, t);
          break;
        case 'stick': // over the shoulder, the twigs up in the air behind them
          s.hand(1, -0.245, 0.325 + 0.01 * c, 0.285, [-0.5, -1, -0.1]).prop('home_broom', 'trunk', [-0.245, 0.325 + 0.01 * c, 0.285], { dir: [0.24, -0.58 - 0.02 * c, 0.78], edge: [1, 0, 0], along: 1.10 });
          break;
        case 'iron_ingot': // hangs from the left hand, and the hammer is in the other one
          carries(s, b, {
            key: 'home_tools', spot: TOOLS, edge: [0, 0, 1],
            has(s) { s.trunk[2]! -= 0.05; s.hand(0, 0.375, -0.005, 0.02 - 0.03 * c, [0.5, -0.2, -1]); return [[0.375, -0.245, 0.02 - 0.042 * c], [0, 1, 0.05 * c], [0, 0, 1]]; },
            bows(s) { s.hip.set([0.04, -0.33, -0.08]); s.twist = 0; s.trunk.set([0.62, 0.15, -0.30]); s.gaze = 0; s.head.set([0.70, 0.35, -0.10]); s.reach(0, TOOLS[0], 0.24, TOOLS[2], [0.8, 0.2, -0.6]).hand(1, -0.36, 0.02, 0.10, [-0.6, -0.2, -1]); },
          });
          s.prop('home_hammer', 'right', [0, 0, 0], { dir: [0.05, -0.45 + 0.25 * c, 0.90], edge: [0, -0.90, -0.45], along: 0.07 });
          break;
        case 'wool_white': // wet
          carries(s, b, {
            key: 'home_tub_4', spot: [o * TUB, 0, 0], edge: [0, 0, -o], bows: aside(o), steps: o > 0 ? 0 : 1,
            has(s, b, slips) { trudge(s, b, 0.75); for (const i of SIDES) s.hand(i, out(i) * 0.300, 0.115 - 0.030 * slips, 0.335, [out(i) * 0.9, -0.7, -0.5]); return [[0, -0.120 - 0.030 * slips, 0.345], [0, 1, 0], [1, 0, 0]]; },
          });
          break;
        case 'wool_ochre': // dry, folded and no longer heavy: on the hip
          carries(s, b, {
            key: 'home_tub_dry_4', spot: [o * TUB, 0, 0], edge: [0, 0, -o], bows: aside(o), steps: o > 0 ? 0 : 1,
            has(s) { const up = 0.008 * Math.abs(step); s.trunk[2]! += 0.09 * o; s.hip[0]! += 0.02 * o; s.head[2]! += 0.05 * o; s.hand(o > 0 ? 0 : 1, 0.515 * o, 0.155 + up, 0.100, [0.8 * o, 0.2, -0.9]); return [[0.405 * o, -0.070 + up, 0.045], [0.10 * o, 1, -0.02], [0, 0, -o]]; },
          });
          break;
        case 'seeds': // over the right shoulder, and that side of them goes down with it
          carries(s, b, {
            key: b.far > 3 ? 'home_sack_flat' : 'home_sack', spot: [0, 0, BEFORE], edge: [0, 0, -1], bows: squats(0.24, 0.20),
            has(s, b, slips) {
              trudge(s, b, 0.5);
              s.trunk[0]! += 0.20; s.trunk[2]! -= 0.10; s.hip[0]! += 0.03; s.head[2]! -= 0.16; s.head[1]! += 0.10;
              s.hand(1, -0.37, 0.585 - 0.012 * slips, 0.300, [-0.8, -0.6, 0.1]).toward(0.9 * (1 - busy * 0.4), (a) => akimbo(a, 0));
              return [[-0.385, 0.525 - 0.014 * slips, 0.01], [0.06, 1, -0.06], [1, 0, 0]];
            },
          });
          break;
        case 'barrel':
          carries(s, b, {
            key: 'home_keg', spot: [0, 0, BEFORE], edge: [0.94, 0, 0.34], bows: squats(0.195, 0.23),
            has(s, b, slips) { trudge(s, b, 1); for (const i of SIDES) s.hand(i, out(i) * 0.195, 0.150 - 0.040 * slips + 0.02 * out(i), 0.345, [out(i) * 0.9, -0.6, -0.3]); return [[0, -0.050 - 0.040 * slips, 0.350], [0, 1, 0], [0.94, 0, 0.34]]; },
          });
          break;
        default:
          carries(s, b, {
            key: ['home_crate', 'home_crate_roots', 'home_crate_jugs'][Math.floor(seed * 9) % 3]!, spot: [0, 0, BEFORE], edge: [1, 0, 0], bows: squats(0.272, 0.23),
            has(s, b, slips) { trudge(s, b, 1); for (const i of SIDES) s.hand(i, out(i) * 0.282, 0.175 - 0.045 * slips, 0.340, [out(i) * 0.9, -0.7, -0.4]); return [[0, -0.025 - 0.045 * slips, 0.350], [0, 1, 0], [1, 0, 0]]; },
          });
      }
    },
    cues: [[0.89, (e) => {
      const at = e.at(0, 0.9, 0.3);
      if (!e.held || e.held === 'crate' || e.held === 'barrel') { e.audio.place('wood', ...at, 0.13); if (e.held !== 'barrel' && Math.floor(e.seed * 9) % 3 === 2) e.audio.play('shelve', ...at, 0.10, 1.8); } else if (e.held === 'seeds' || e.held === 'wool_white') e.audio.place('cloth', ...at, 0.12);
    }]],
  },
  // at a fence or a wall half a metre ahead. The next nail is between the lips already, and at last they try whether all of it holds
  nail: {
    round: 6.4, bare: true,
    pose(s, { u, n, m }) {
      if (m.thing === 'fence') s.prop('home_test_post', 'ground', [0, 0, 0.625]); // TEMP
      const at = nailed(n), next = nailed(n + 1), y = at[1] + (next[1] - at[1]) * ramp(u, 0.94, 1), low = 0.93 - y, w = raised(u), strikes = spell(u, 0.15, 0.225, 0.665, 0.74), tug = spell(u, 0.795, 0.82, 0.885, 0.91) * Math.sin(u * 145), close = spell(u, 0.68, 0.74, 0.78, 0.84);
      const juts = keys(u, [TAPS[0], 0.085], [TAPS[0] + 0.006, 0.076], [TAPS[1], 0.076], [TAPS[1] + 0.006, 0.066], [BLOWS[0], 0.066], [BLOWS[0] + 0.005, 0.042], [BLOWS[1], 0.042], [BLOWS[1] + 0.005, 0.020], [BLOWS[2], 0.020], [BLOWS[2] + 0.005, 0.006]); // by how much the nail still sticks out
      s.foot(0, { x: 0.155, z: 0.07, turn: 0.18 }).foot(1, { x: -0.175, z: -0.12, turn: -0.38 });
      s.hip.set([0.01, -0.050 - 0.50 * low, 0.01 + 0.03 * tug]); s.trunk.set([0.27 + 1.25 * low + 0.05 * (1 - w) * strikes + 0.10 * close - 0.05 * tug, 0.10 - 0.34 * w * strikes, 0.03 * w * strikes]); s.twist = -0.08;
      s.gaze = 0; s.head.set([0.62 + 0.5 * low + 0.10 * close + 0.16 * arc(u, 0.905, 0.955), -0.06 - 0.14 * close, 0.10 * close]); s.jaw = 0.01;
      // the left hand: to the lips, to the wood, out of the way, and a pull at it
      s.reach(0, 0.19, y + 0.045, 0.455 - 0.018 * tug, [0.9, -0.5, -0.3]);
      s.toward(spell(u, 0.125, 0.205, 0.342, 0.385), (o) => o.reach(0, at[0] + 0.083, at[1] - 0.005, 0.435, [0.9, -0.5, -0.3]));
      s.toward(spell(u, 0.005, 0.085, 0.120, 0.195), (o) => o.hand(0, 0.045, 0.640, 0.275, [0.9, -0.6, 0.1]));
      // the right one: the head of the hammer meets that of the nail, and its handle points to it from the side and from below
      const dir = unit([0.84, 0.50, 0.08]), head: V3 = [at[0], at[1], 0.50 - juts], hit: V3 = [head[0] - dir[0] * 0.275, head[1] - dir[1] * 0.275, head[2] - 0.095 - dir[2] * 0.275], back: V3 = [-0.42, 1.36 - 0.7 * low, 0.05];
      const fist = mid([-0.36, 0.72, 0.16], mid(hit, back, w), strikes), points = unit(mid([0.10, -0.55, 0.80], mid(dir, [0.22, 0.62, -0.76], w), strikes)), face = mid([0, -0.80, -0.55], mid([0, 0, 1], [0, 0.78, 0.62], w), strikes);
      s.reach(1, ...fist, [-0.8, -0.5, -0.5]).prop('home_hammer', 'right', [0, 0, 0], { dir: points, edge: face, along: 0.075 });
      if (u > 0.100 && u < 0.215) s.prop('home_nail', 'left', [-0.083, 0.005, 0.067], { dir: [0, 0, -1] }); else if (u >= 0.215) s.prop('home_nail', 'ground', [at[0], at[1], 0.587 - juts], { dir: [0, 0, -1], moves: u < 0.7 });
      for (let i = Math.max(0, n - 4); i < n; i++) s.prop('home_nail', 'ground', [nailed(i)[0], nailed(i)[1], 0.581], { dir: [0, 0, -1] });
      s.prop('home_tools', 'ground', TOOLS, { edge: [0, 0, 1] });
      s.prop('home_nail', 'head', [0.030, 0.080, 0.185], { dir: [0.35, -0.20, 1], size: 0.85 }).prop('home_nail', 'head', [-0.028, 0.080, 0.185], { dir: [-0.30, -0.32, 1], size: 0.85 });
    },
    cues: [...TAPS.map((u): [number, (e: Scene) => void] => [u, (e) => knock(e, 0.09, 1.5)]), ...BLOWS.map((u, i): [number, (e: Scene) => void] => [u, (e) => knock(e, 0.24 + 0.03 * i, 1.05 + 0.07 * i)]), [0.80, (e) => e.audio.play('drawn', ...e.at(0, 0.9, 0.5), 0.10, 1.5)]],
  },
  // over a fire ahead of them: first one side of the hands and then the other, rubbed, and blown into. Whoever stands beats the arms around the chest now and then
  warm: {
    round: 9,
    pose(s, { u, n, sit, seed, t, m }) {
      const on = 1 - sit, k = n + Math.floor(seed * 5), beats = sit < 0.5 && k % 3 === 2, high = (m.seat ? 0.02 : 0.19) * sit, turns = Math.sin(u * 19 + seed * 9), near = spell(u, 0.02, 0.10, 0.26, 0.34) + spell(u, 0.86, 0.94, 0.97, 1);
      s.trunk[0]! += 0.20 + 0.07 * near; s.hip[2]! -= 0.03 * on; s.gaze = 0.15; s.head.set([0.34, 0.5 * spell(u, 0.10, 0.15, 0.24, 0.30) * (k % 2 ? 1 : -1) * (k % 4 < 2 ? 1 : 0), 0.04 * turns]);
      for (const i of SIDES) moves(s, i, 1, (o) => o.hand(i, out(i) * (0.160 + 0.010 * turns), 0.290 + 0.8 * high + 0.045 * turns * out(i), 0.425 + 0.010 * near - 0.020 * turns * out(i), [out(i) * 0.9, -0.7, -0.3]));
      const rubs = (o: Stance, y: number, z: number) => { for (const i of SIDES) o.hand(i, out(i) * 0.060, y + 0.016 * out(i) * Math.sin(t * 9), z + 0.036 * out(i) * Math.sin(t * 9), [out(i) * 0.9, -0.7, -0.3]); };
      if (beats) s.toward(spell(u, 0.36, 0.42, 0.58, 0.64), (o) => { // wide apart, and around the chest with both of them
        const q = clamp((u - 0.42) / 0.16, 0, 1) * 3, w = 0.5 - 0.5 * Math.cos(q * Math.PI * 2), under = Math.floor(q) % 2 ? 1 : -1;
        o.trunk[0]! -= 0.20; o.head.set([0.08, 0, 0]);
        for (const i of SIDES) o.hand(i, out(i) * (-0.115 + 0.62 * (1 - w)), 0.395 + 0.045 * under * out(i) * w + 0.03 * (1 - w), 0.225 + 0.06 * Math.sin(Math.PI * w), [out(i) * 0.9, -0.5, 0.35]);
      }); else s.toward(spell(u, 0.34, 0.40, 0.56, 0.62), (o) => { o.trunk[0]! -= 0.08; rubs(o, 0.255 + high, 0.320); });
      s.toward(spell(u, 0.62, 0.68, 0.79, 0.86), (o) => { o.trunk[0]! -= 0.10 - 0.05 * Math.sin(u * 70); o.head.set([0.26, 0, 0]); o.jaw = 0.10; for (const i of SIDES) o.hand(i, out(i) * 0.066, 0.575, 0.300 + 0.006 * Math.sin(t * 5 + i), [out(i) * 0.9, -0.9, 0.1]); });
      const cold = spell(u, 0.34, 0.40, 0.56, 0.64) * on; // from one foot to the other
      for (const i of SIDES) { const up = Math.max(0, Math.sin(t * 5.2 + i * Math.PI)) * cold; s.shift(i, 0, 0.055 * up, 0, 0.35 * up); }
      s.hip[0]! -= 0.022 * Math.sin(t * 5.2) * cold; s.hip[1]! -= 0.018 * cold;
    },
    cues: [[0.44, (e) => e.audio.play('brush', ...e.at(0, 1, 0.3), 0.035, 1.5)], [0.70, (e) => e.audio.play('hiss', ...e.at(0, 1.3, 0.3), 0.035, 0.75)]],
  },
  // from the basket beside them onto the fence a metre ahead, piece by piece. The sun does the rest, and then all of it goes back into the basket, folded
  hang: {
    round: 5.6, bare: true,
    pose(s, { u, n, seed, m }) {
      if (m.thing === 'fence') s.prop('home_test_fence', 'ground', [0, 0, 1]); // TEMP
      const o = seed < 0.5 ? 1 : -1, taken = (n - PIECES - DRIES) * DOWN + Math.floor(u * DOWN), v = u * DOWN - Math.floor(u * DOWN), hung = n < PIECES ? n + (u >= 0.585 ? 1 : 0) : taken < 0 ? PIECES : Math.max(0, PIECES - taken - (v >= 0.285 ? 1 : 0));
      for (let i = 0; i < hung; i++) s.prop(`${piece(i, seed)}_up`, 'ground', [LINE[i]!.x * o, LINE[i]!.high, 1]);
      s.prop(taken < 0 ? `home_tub_${Math.max(0, PIECES - n - (u >= 0.115 ? 1 : 0))}` : `home_tub_dry_${Math.min(PIECES, taken + (v >= 0.80 ? 1 : 0))}`, 'ground', [o * TUB, 0, 0], { edge: [0, 0, -o] });
      s.gaze = 0; s.trunk.fill(0); s.hip[1] = -0.01;
      if (n < PIECES) hangs(s, u, n, o, piece(n, seed)); else if (taken < 0) waits(s, (n - PIECES + u) / DRIES, o); else if (taken < PIECES) folds(s, v, PIECES - 1 - taken, o, piece(PIECES - 1 - taken, seed));
      else { const w = taken - PIECES + v; paces(s, w, [[0, 0, AT * o, 0], [0.4, 9, 0, 0]]); for (const i of SIDES) moves(s, i, ramp(w, 0.05, 0.4), (a) => akimbo(a, i)); s.head.set([0.40, 0.55 * o, 0.05 * o]); }
    },
    cues: [[0.12, (e) => { if (e.n < PIECES) e.audio.play('drip', ...e.at(0.6, 0.3, 0), 0.08); }], [0.315, flaps], [0.405, flaps], [0.15, (e) => lifts(e, 0)], [0.60, (e) => { if (e.n < PIECES) e.audio.play('cloth', ...e.at(0, 0.9, 0.9), 0.12); }], [0.65, (e) => lifts(e, 1)]],
  },
  // once: the pole goes up to the lamp, the flame licks at the wick until it burns, and down again. Their heads follow it
  light: {
    bare: true,
    pose(s, { since, far, t, m }) {
      if (m.thing === 'lantern') s.prop('home_test_lamp', 'ground', [0, 0, 1]); // TEMP
      const high = clamp(far || 2.3, 1.6, 2.75), up = spell(since, 0.15, 1.15, 2.55, 3.45), there = spell(since, 1.05, 1.25, 2.35, 2.6), h = (high - 1.6) / 0.85, tip: V3 = [0.02 + 0.020 * there * Math.sin(since * 9), high - 0.10 + 0.018 * there * Math.sin(since * 13), 0.80];
      const fore: V3 = [-0.12 + 0.04 * h, 1.06 + 0.34 * h, 0.40 + 0.02 * h], dir = unit([tip[0] - fore[0], tip[1] - fore[1], tip[2] - fore[2]]), long = Math.hypot(tip[0] - fore[0], tip[1] - fore[1], tip[2] - fore[2]), nod = arc(since, 3.55, 3.85) + 0.7 * arc(since, 3.85, 4.15);
      const at = mid(POLE.at, along(fore, dir, -0.35), up), turned = unit(mid(POLE.dir, dir, up)), from = POLE.along + (1.60 - long - 0.35 - POLE.along) * up, toes = up * ramp(h, 0.1, 0.9);
      for (const i of SIDES) s.foot(i, { x: out(i) * 0.12, z: (i ? 0.07 : -0.05) * up, pitch: 0.55 * toes, turn: out(i) * 0.14 });
      s.hip[1]! += 0.070 * toes; s.hip[2]! += 0.03 * up; s.trunk.set([-0.05 * up, -0.42 * up, 0.03 * up]); s.gaze = 1 - up; s.head.set([-0.55 * up * ramp(h, -0.9, 0.6) + 0.22 * nod - 0.18 * spell(since, 2.9, 3.3, 3.45, 3.6), 0.02 * up, 0.06 * up]);
      s.reach(1, ...at, [-0.7, -0.8, -0.4]);
      const held = along(at, turned, 0.35);
      const grasps = spell(since, 0.42, 0.95, 2.75, 3.25);
      moves(s, 0, grasps, (o) => o.reach(0, ...held, [0.8, -0.7, 0.1]));
      s.prop('home_pole', 'right', [0, 0, 0], { dir: turned, along: from, tip: 1.60 }); flame(s, t);
    },
    cues: [[1.25, (e) => e.audio.play('click', ...e.at(0, e.far || 2.3, 0.9), 0.20, 1.4)], [1.95, (e) => { const at = e.at(0, e.far || 2.3, 0.95); e.audio.play('ember', ...at, 0.16, 1.15); e.fx.sparkle(...at, 5, [1, 0.55, 0.16]); }]],
  },
  // once: up on their toes with both arms, a yawn, and down again in a wide circle. Whoever takes more time for it loosens the neck, and then the back with both hands on the hips
  stretch: {
    pose(s, { since, sit, seed, t }) {
      const on = 1 - sit, o = seed < 0.5 ? 1 : -1, up = spell(since, 0.40, 1.10, 1.75, 2.35), busy = spell(since, 0, 0.45, 2.35, 2.95), neck = spell(since, 3.0, 3.3, 4.2, 4.6), rolls = spell(since, 4.7, 5.2, 8.6, 9.2), a = (since - 5) * 3.5 * o;
      for (const i of SIDES) {
        const q = out(i);
        moves(s, i, busy, (h) => h.hand(i, ...path(since, [0.35, q * 0.335, 0.500, 0.130], [1.05, q * 0.510, 0.940, -0.040], [1.80, q * (0.520 + 0.006 * Math.sin(t * 31)), 0.935, -0.060], [2.30, q * 0.760, 0.580, -0.020], [2.85, q * 0.400, 0.030, 0.060]), [q, -0.35, -0.5]));
        s.shift(i, q * 0.03 * busy * on, 0, 0, 0.60 * up * on, q * 0.10 * busy * on);
        s.nudge(i, 0.03 * q * Math.sin(since * 8) * neck, 0.035 * Math.sin(since * 8 + 1) * neck, 0.04 * Math.cos(since * 8) * neck);
        moves(s, i, rolls, (h) => akimbo(h, i));
      }
      s.hip[1]! += 0.080 * up * on; s.hip[2]! += (0.055 * up + 0.055 * rolls * Math.cos(a)) * on; s.hip[0]! -= 0.055 * rolls * Math.sin(a) * on;
      s.trunk[0]! += 0.13 * arc(since, 0, 0.75) - 0.36 * up + 0.16 * arc(since, 2.2, 3.0) + 0.20 * rolls * (Math.cos(a) + 0.15); s.trunk[2]! += 0.13 * up * o * Math.sin((since - 1.05) * 4.2) + 0.20 * rolls * Math.sin(a);
      s.gaze = 1 - Math.min(1, busy + neck + rolls * 0.7); s.head[0]! += 0.10 * arc(since, 0, 0.75) - 0.42 * up + 0.10 * neck; s.head[2]! += o * 0.40 * neck * Math.sin((since - 3.0) * 5.2); s.head[1]! += 0.18 * up * o;
      s.jaw += 0.62 * spell(since, 0.65, 1.15, 1.70, 2.15);
    },
  },
  // in the rain, mostly in a hurry: under a big leaf, under a cloth between both hands, or just behind the forearm
  shelter: {
    pose(s, { busy, m, seed, t }) {
      const c = Math.cos(m.stride) * busy, how = seed < 0.45 ? 0 : seed < 0.75 ? 1 : 2, shivers = 0.006 * Math.sin(t * 27) * (1 - busy);
      s.trunk[0]! += 0.16 + 0.08 * busy; s.hip[1]! -= 0.035; s.hip[2]! -= 0.02; s.gaze = 0.5; s.head[0]! += 0.20; s.head[1]! += 0.25 * Math.sin(t * 0.9 + seed * 9) * (1 - busy);
      if (how === 1) {
        for (const i of SIDES) s.hand(i, out(i) * 0.345, 0.910 + 0.012 * c + shivers, 0.100, [out(i), -0.2, -0.5]);
        s.prop(seed < 0.6 ? 'home_cloth' : 'home_sacking', 'trunk', [0, 1.140 + 0.012 * c, 0.070], { dir: [0.03 * c, 1, 0.10] });
        return;
      }
      s.hand(0, 0.050 + shivers, 0.455, 0.215, [0.8, -0.8, 0.2]); // the collar stays shut
      if (how === 0) s.hand(1, -0.265, 0.700 + 0.012 * c + shivers, 0.205, [-0.8, -0.8, 0.1]).prop('home_leaf', 'right', [0, 0, 0], { dir: [0.04 * c - 0.05, 1, 0.10 - 0.05 * busy] });
      else s.hand(1, -0.045, 0.870 + shivers, 0.265, [-1, 0.55, 0.15]);
    },
  },
  // a hand above the eyes, and slowly along the horizon. Every other time they get on their toes for it, or point at what they have found
  peer: {
    round: 7.6,
    pose(s, { u, n, sit, seed }) {
      const on = 1 - sit, k = n + Math.floor(seed * 6), i: Side = k % 2 ? 0 : 1, q = out(i), from = k % 4 < 2 ? 1 : -1, look = from * keys(u, [0.10, 0.80], [0.30, 0.48], [0.38, 0.44], [0.60, -0.28], [0.68, -0.32], [0.88, -0.85]) * (1 - spell(u, 0.90, 1, 1, 2)), toes = k % 3 === 1 ? spell(u, 0.40, 0.48, 0.64, 0.72) * on : 0, points = k % 3 === 2 ? spell(u, 0.60, 0.68, 0.80, 0.88) : 0, there = spell(u, 0.01, 0.12, 0.88, 0.99);
      const turns = 0.25 * look * there, shade: V3 = [q * 0.145 * Math.cos(turns) + 0.235 * Math.sin(turns), 0.900, 0.235 * Math.cos(turns) - q * 0.145 * Math.sin(turns)]; // the hand goes along with the head
      s.trunk[0]! += (0.06 + 0.05 * Math.sin(u * 13)) * there - 0.05 * toes; s.trunk[1]! += 0.55 * look * there; s.twist = 0.10 * look * on * there; s.hip[1]! += 0.075 * toes; s.hip[2]! += 0.02 * there * on;
      for (const f of SIDES) s.shift(f, out(f) * 0.02 * on * there, 0, 0, 0.62 * toes, 0.10 * look * on * there);
      s.gaze = 1 - there; s.head.set([-0.03 * there, 0.80 * look * there, 0.03 * q * there]);
      moves(s, i, there, (o) => o.hand(i, ...shade, [q, 0.10, 0.15]));
      moves(s, (1 - i) as Side, there, (o) => akimbo(o, (1 - i) as Side));
      if (points > 0) moves(s, (1 - i) as Side, points, (o) => o.hand((1 - i) as Side, -q * 0.20, 0.500, 0.495, [-q * 0.8, -0.8, -0.2]));
    },
  },
  // beaten: on the ground, propped up on a hand or bent over both of them, and fighting for breath. Every now and then the arm gives way
  swoon: {
    pose(s, { since, sit, seed, t }) {
      const o = seed < 0.5 ? 1 : -1, low: Side = o > 0 ? 1 : 0, high: Side = o > 0 ? 0 : 1, pant = Math.sin(t * 3.4), fresh = 1 - ramp(since, 0.5, 2.2), v = ((since + seed * 5) / 7.3) % 1, gives = spell(since, 2.5, 3.5, 22, 23) * spell(v, 0.50, 0.56, 0.60, 0.76), wakes = ramp(since, 22.8, 24.2);
      s.gaze = 0; s.jaw = 0.13 + 0.07 * pant; s.twist = 0;
      const tip = 0.50 + 0.20 * gives - 0.30 * wakes + 0.14 * fresh;
      s.hip.set([0, 0.105 - HIPS, -0.02]); s.trunk.set([0.10 + 0.045 * pant + 0.12 * fresh + 0.06 * gives, -0.12 * o, o * tip]);
      s.foot(high, { x: o * 0.235, z: 0.600, pitch: -0.55, turn: o * 0.45, knee: [o * 0.6, 1, 0.2], firm: 0 }).foot(low, { x: o * 0.105, z: 0.330, turn: o * 0.55, knee: [-o * 0.25, 1, 0.25], firm: 0 });
      s.reach(low, -o * (0.565 + 0.03 * gives), 0.060, 0.055, [-o * 0.6, 0.35, -1]);
      const hand = (a: Stance) => a.hand(high, o * 0.125, 0.750 + 0.008 * pant, 0.315, [o, 0.10, 0.35]);
      s.head.set([0.50 + 0.05 * pant + 0.18 * gives - 0.25 * wakes, 0.15 * o, o * (0.30 + 0.14 * gives)]);
      moves(s, high, (1 - fresh) * (1 - wakes), hand);
    },
    cues: [[0.05, (e) => e.audio.place('cloth', ...e.at(0, 0.2, 0), 0.25)], [0.08, (e) => e.fx.dust(...e.at(0, 0.05, 0), e.voxel(0, -0.3, 0), 5)]],
  },
};
/** Wet cloth in the air, and what flies off it. */
function flaps(e: Scene) {
  if (e.n >= PIECES) return;
  const at = e.at(0, 0.95, 0.75);
  e.audio.play('flap', ...at, 0.16, 1.25 + 0.2 * dice(e.n, e.seed)); e.fx.splash(...at, 0.13);
}
/** Something dry comes off the fence. */
function lifts(e: Scene, half: number) { const k = (e.n - PIECES - DRIES) * DOWN + half; if (k >= 0 && k < PIECES) e.audio.play('cloth', ...e.at(0, 0.95, 0.8), 0.11, 1.15); }
/** A hammer on a nail. Chips fly when it is meant. */
function knock(e: Scene, loud: number, rate: number) {
  const [x, y] = nailed(e.n), at = e.at(x, y, 0.47), v = e.voxel(0, 0.6, 0.9) || e.voxel(0, 0.6, 0.6);
  e.audio.play('knock', ...at, loud, rate); e.audio.play('clank', ...at, loud * 0.35, 1.9 * rate);
  if (loud > 0.2) e.fx.peck(...at, -e.ahead[0], 0.1, -e.ahead[1], v || B.OAK_PLANKS, 1);
}
/** Twigs on the ground, and the dust that flies before them at the end of a stroke. `side`: where the twigs go. */
function stroke(e: Scene, side: number) {
  if (pause(e.n, 0, e.seed) >= 0) return;
  e.audio.play('brush', ...e.at(0.2 * side, 0.05, 0.7), 0.13 + 0.05 * dice(e.n, e.seed), 0.62 + 0.08 * dice(e.n + side, e.seed));
}
function whirl(e: Scene, side: number) {
  if (pause(e.n, 0, e.seed) >= 0) return;
  const o = e.seed < 0.25 ? -1 : 1;
  e.fx.dust(...e.at(o * side * 0.34, 0.02, 0.76), e.voxel(0, -0.3, 0.7), 3);
}
