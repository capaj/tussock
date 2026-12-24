import { clamp, lerp, mod, saturate, smoothstep, TAU } from '../core/math.ts';
import type { Motion, Set } from './body.ts';

/**
 * How a horse goes: when each hoof comes down, where it is in between, and what the back does meanwhile.
 * Lengths, speeds and angles are those of a grown one that looks towards +z, and a stride is one round of
 * all four legs. A hoof that carries weight stays where it is while the horse moves on above it.
 */

/** Metres per second at which the `gait` of a horse is 1. */
export const PACE = 13.5;
/** Heights of the joints at the top of the legs and of the middle of the trunk. */
export const TOP = 0.92, BACK = 1.13;
/** From a fetlock down to the sole, forward to the tip of the hoof and back to its heel. */
const SOLE = 0.096, TOE = 0.09, HEEL = 0.07;

/** A leg: where its top is, how long it is above and below the knee, how far behind its top the hoof stands, and whether the joint in the middle points forward (knee) or back (hock). */
export interface Limb { x: number; z: number; up: number; low: number; stand: number; way: 1 | -1 }
const FORE = { z: 0.46, up: 0.42, low: 0.404, stand: 0, way: 1 } as const, HIND = { z: -0.40, up: 0.43, low: 0.41, stand: -0.10, way: -1 } as const;
/** Left fore, right fore, left hind, right hind. */
export const LIMBS: readonly Limb[] = [{ x: 0.165, ...FORE }, { x: -0.165, ...FORE }, { x: 0.165, ...HIND }, { x: -0.165, ...HIND }];

// ------------------------------------------------------------------ rhythm

type Mix = readonly [trot: number, canter: number, gallop: number];
/** When the hooves come down, as shares of a stride. */
const FALLS = [
  [0.25, 0.75, 0, 0.5],    // walk: one after the other
  [0.5, 1, 0, 0.5],        // trot: diagonal pairs
  [0.29, 0.55, 0, 0.27],   // canter: one, two together, one, and a moment in the air
  [0.42, 0.58, 0, 0.16],   // gallop: four quick ones, then in the air
] as const;
/** How much of a trot, a canter and a gallop there is at a speed. Each takes over from the one before. */
export const paces = (v: number): Mix => [smoothstep(1.85, 2.25, v), smoothstep(4.3, 5, v), smoothstep(7.4, 9.6, v)];
const blend = (w: Mix, walk: number, trot: number, canter: number, gallop: number) => lerp(lerp(lerp(walk, trot, w[0]), canter, w[1]), gallop, w[2]);
const fall = (w: Mix, i: number) => blend(w, FALLS[0][i]!, FALLS[1][i]!, FALLS[2][i]!, FALLS[3][i]!);
/** Strides in a second. */
export const cadence = (v: number) => { const u = Math.min(v, 18); return 0.7 + 0.255 * u - 0.0066 * u * u; };
/** How far the horse gets while a hoof is on the ground. */
const reach = (v: number) => (v < 1.4 ? (0.63 * v) / cadence(v) : 0.845 + 0.19 * (1 - Math.exp((1.4 - v) / 3)));
/** For how much of a stride a hoof is on the ground. */
export const contact = (v: number) => (v < 1.4 ? 0.63 : (reach(v) * cadence(v)) / v);
/** A horse prefers to lead with its left or with its right legs. */
const leads = (seed: number) => (seed > 0.5 ? 1 : 0);
/** When each of the hooves comes down at a speed, as a share of a stride. */
export const rhythm = (v: number, seed: number): number[] => { const w = paces(v), flip = leads(seed); return [0, 1, 2, 3].map((i) => fall(w, i ^ flip)); };
/**
 * Takes the rhythm of the legs towards that of a speed, once the stride has gone on from `from` to `to`. A leg changes its time while it is
 * in the air: it swings a little faster or takes longer, so that no hoof is dragged along when a trot turns into a canter.
 */
export function adapt(falls: readonly number[], from: number, to: number, v: number, seed: number): readonly number[] {
  const want = rhythm(v, seed), way = Math.abs(to - from), on = contact(v);
  return v < 0.08 ? want : falls.map((f, i) => (mod(to - f, 1) <= on ? f : f + clamp(mod(want[i]! - f + 0.5, 1) - 0.5, -1.5 * way, 0.6 * way)));
}
/** Which hooves come down between two moments of the stride, and how the legs were timed at each of them. Backwards they come down where they would leave the ground otherwise. */
export function beats(from: number, to: number, falls: readonly number[], v: number, was = falls): number[] {
  const at = to < from ? contact(v) : 0;
  return [0, 1, 2, 3].filter((i) => Math.floor(to - falls[i]! - at) !== Math.floor(from - was[i]! - at));
}
/** How far to the left of the middle and in front of it a hoof comes down. */
export const print = (i: number, v: number): [number, number] => { const l = LIMBS[i]!; return [l.x * 0.8, l.z + l.stand + reach(v) / 2]; };

// ------------------------------------------------------------------ one leg

/** Two bones that reach from a joint to a point z in front of it and y above it: how far the upper one turns, and the lower one against it. */
export function bend(z: number, y: number, { up, low, way }: Limb): [upper: number, lower: number] {
  const d = clamp(Math.hypot(z, y), Math.abs(up - low) + 0.05, (up + low) * 0.9995), line = Math.atan2(-z, -y);
  return [line - way * Math.acos((up * up + d * d - low * low) / (2 * up * d)), way * (Math.PI - Math.acos((up * up + low * low - d * d) / (2 * up * low)))];
}

/** Where a fetlock is, how far the hoof is tilted onto its toe, and how freely it hangs (0 flat on the ground .. 1). */
interface Spot { x: number; y: number; z: number; tilt: number; loose: number }
/** Height of a fetlock whose hoof touches the ground with its toe or its heel. */
const perch = (tilt: number) => SOLE * Math.cos(tilt) + (tilt > 0 ? TOE : HEEL) * Math.abs(Math.sin(tilt));
/** The way of a fetlock, seen from where it is when the horse stands: `q` of a stride after the hoof came down. */
function path(q: number, on: number, long: number, wide: number, lift: number, roll: number): Spot {
  if (q <= on) { // on the ground it goes back as fast as the horse goes forward, and leaves over the toe
    const s = q / on, tilt = roll * smoothstep(0.6, 1, s);
    return { x: wide * (0.5 - s), y: perch(tilt), z: long * (0.5 - s) + TOE * (1 - Math.cos(tilt)) + SOLE * Math.sin(tilt), tilt, loose: 0 };
  }
  const t = (q - on) / (1 - on), t2 = t * t, t3 = t2 * t, out = 1 - smoothstep(0, 0.55, t), off = TOE * (1 - Math.cos(roll)) + SOLE * Math.sin(roll), swing = -long * Math.min(0.9, (0.5 * (1 - on)) / on);
  return {
    x: wide * (smoothstep(0, 1, t) - 0.5),
    y: SOLE + (perch(roll) - SOLE) * out + lift * 4.83 * t * (1 - t) ** 1.3,
    z: (off - long / 2) * (2 * t3 - 3 * t2 + 1) + (long / 2) * (3 * t2 - 2 * t3) + swing * (2 * t3 - 3 * t2 + t),
    tilt: roll * out - 0.14 * Math.sin(Math.PI * saturate((t - 0.62) / 0.38)) * saturate(lift * 12),
    loose: smoothstep(0, 0.28, t) * (1 - smoothstep(0.68, 0.96, t)) * saturate(lift * 10),
  };
}

// ------------------------------------------------------------------ the whole horse

/** What the back does: how far it rises, moves forward, puts the nose down, and rocks to the side. */
interface Sway { up: number; fore: number; tip: number; roll: number }
/** Bones of a leg from the top down. */
export type Chain = readonly [top: number, knee: number, hoof: number];
/** What the neck and the tail want to know about it. */
export interface Going { v: number; mix: Mix; tip: number; rear: number; loft: number }

/** Moves the trunk and the legs. `breath` lifts the back a little. */
export function go(m: Motion, trunk: number, chains: readonly Chain[], breath: number, set: Set): Going {
  const v = m.gait * PACE, w = paces(v), busy = saturate(v), on = contact(v), far = reach(v) / Math.max(v, 0.05), flip = leads(m.seed);
  const rear = m.strike > 0 ? smoothstep(0, 0.32, m.strike) * (1 - smoothstep(0.62, 1, m.strike)) : 0, loft = m.aloft, fly = m.wings ? loft * m.wings.open : 0, high = smoothstep(-0.3, 0.3, m.rise + 0.13 * fly), ground = (1 - loft) * (1 - rear);
  const turning = 0.46 * m.veer, ahead = Math.sqrt(Math.max(0, v * v - m.side * m.side - turning * turning));
  // whoever stands about takes the weight off one hind leg now and then
  const nap = m.time / 19 + m.seed * 31, share = nap - Math.floor(nap), rest = (1 - smoothstep(0.1, 0.5, v)) * ground * (1 - m.graze) * smoothstep(0.5, 0.56, share) * (1 - smoothstep(0.94, 1, share)), idle = 2 + (Math.floor(nap) & 1);
  const sway = (p: number): Sway => {
    const round = (k: number, at: number) => Math.cos(TAU * k * (p - at));
    return {
      up: busy * blend(w, -0.010 + 0.011 * round(2, 0.05), -0.032 + 0.028 * round(2, 0.45), -0.045 + 0.040 * round(1, 0.92), -0.060 + 0.032 * round(1, 0.90)) * ground + breath + 0.17 * rear - 0.030 * m.graze - 0.008 * rest,
      fore: -0.14 * rear,
      tip: busy * blend(w, 0.006 * round(2, 0.2), 0, -0.070 * round(1, 0.14), -0.055 * round(1, 0.12)) * ground - 0.62 * rear - 0.34 * (high - 0.5) * loft + 0.095 * m.graze,
      roll: busy * blend(w, 0.020 * round(1, 0.31), 0.006 * round(1, 0.2), 0, 0) * (flip ? -1 : 1) * ground + (idle === 2 ? -0.022 : 0.022) * rest,
    };
  };
  /** Where the trunk has taken the top of a leg. */
  const joint = (s: Sway, { x, z }: Limb): [number, number, number] => { const y = x * Math.sin(s.roll) - (BACK - TOP) * Math.cos(s.roll), c = Math.cos(s.tip), n = Math.sin(s.tip); return [x * Math.cos(s.roll) + (BACK - TOP) * Math.sin(s.roll), BACK + s.up + y * c - z * n, s.fore + y * n + z * c]; };
  const now = sway(m.stride), falls = m.falls ?? rhythm(v, m.seed);
  LIMBS.forEach((L, i) => {
    const back = i > 1, start = falls[i]!, q = mod(m.stride - start, 1), track = 1 - 0.10 * busy - 0.22 * w[1], centre = L.z + L.stand + busy * (back ? 0.05 + 0.05 * w[1] : -0.01);
    const long = far * (ahead - m.veer * L.x), wide = far * (m.side + m.veer * (L.z + L.stand)), lift = saturate(v / 0.6) * (back ? blend(w, 0.085, 0.16, 0.17, 0.23) : blend(w, 0.105, 0.20, 0.23, 0.30)), roll = 0.5 * busy * saturate(Math.abs(long) * 2);
    const split = back ? 0 : (i ? -0.18 : 0.25) * m.graze, doze = i === idle ? rest : 0;
    const at = (q: number): Spot => {
      const s = path(q, on, long, wide, lift, roll);
      if (split) { s.z += split; s.y += 0.05 * Math.sin(Math.PI * m.graze); }
      if (doze) { s.z += 0.07 * doze; s.tilt += 0.75 * doze; s.y = lerp(s.y, perch(0.75), doze); }
      return s;
    };
    /** How far the top has to give way so that the leg reaches its hoof: a foreleg is straight while it carries weight, a hind leg keeps its angles until it pushes off. */
    const give = (b: Sway, s: Spot) => {
      const [, y, z] = joint(b, L), dz = centre + s.z - z - 0.16 * s.z, full = L.up + L.low, bent = full * 0.975, d = back ? Math.hypot(dz, y - s.y) : full * 0.9985, l = d < bent || !back ? d : bent + (full * 0.999 - bent) * Math.tanh((d - bent) / (full * 0.999 - bent));
      return clamp(s.y + Math.sqrt(Math.max(0.05, l * l - dz * dz)) - y, -0.12, 0.05);
    };
    const s = at(q), t = q <= on ? 0 : (q - on) / (1 - on);
    let sag = q <= on ? give(now, s) : lerp(give(sway(start + on), at(on)), give(sway(start), at(0)), smoothstep(0, 1, t)) + 0.035 * Math.sin(Math.PI * t) ** 2 * busy, slide = 0.16 * s.z;
    const [jx, jy, jz] = joint(now, L);
    let x = L.x * track + s.x, y = s.y, z = centre + s.z, { loose } = s;
    if (loft > 0) { // rising with folded forelegs and the hind ones trailing, coming down with the forelegs stretched out
      const fz = back ? lerp(0.04, -0.46, high) : lerp(0.36, 0.20, high), fy = back ? lerp(-0.60, -0.66, high) : lerp(-0.70, -0.42, high);
      const hang = m.time * 2.1 + i * 1.9; // on wings they have nothing to do and swing a little
      x = lerp(x, jx, loft); y = lerp(y, jy + fy + 0.025 * Math.cos(hang) * fly, loft); z = lerp(z, jz + fz + 0.045 * Math.sin(hang) * fly, loft); sag *= 1 - loft; slide *= 1 - loft; loose = lerp(loose, 1, loft);
    }
    if (rear > 0 && !back) { const a = m.time * 15 + i * 2.4; x = lerp(x, jx, rear); y = lerp(y, jy - 0.32 + 0.12 * Math.cos(a), rear); z = lerp(z, jz + 0.34 + 0.09 * Math.sin(a), rear); sag *= 1 - rear; slide *= 1 - rear; loose = lerp(loose, 1, rear); }
    const dx = x - jx, dy = y - jy - sag, dz = z - jz - slide, side = Math.asin(clamp(dx / Math.hypot(dx, dy, dz), -0.6, 0.6)), [upper, lower] = bend(dz, dy / Math.cos(side), L), [top, knee, hoof] = chains[i]!;
    set(top, upper, 0, side, jx - L.x, jy + sag - TOP, jz + slide - L.z);
    set(knee, lower, 0, 0);
    set(hoof, lerp(s.tilt - upper - lower, 0.42, loose), 0, 0);
  });
  set(trunk, now.tip, 0, now.roll, 0, now.up, now.fore);
  // leans into a bend; on wings it does so far more, and points its nose where it goes, all of that around the middle of its trunk
  const lean = clamp(m.veer * v * 0.011, -0.16, 0.16) * ground, nose = m.tilt * fly, bank = clamp(m.veer * 0.2, -0.45, 0.45) * fly;
  set(0, nose, 0, -lean - bank, -BACK * Math.sin(bank), BACK * (1 - Math.cos(bank) * Math.cos(nose)), -BACK * Math.cos(bank) * Math.sin(nose));
  return { v, mix: w, tip: now.tip, rear, loft };
}
