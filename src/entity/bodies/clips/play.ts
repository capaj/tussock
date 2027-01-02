import * as B from '../../../world/blocks.ts';
import { FAR, type Act } from '../../acts.ts';
import type { V3 } from '../../flesh.ts';
import type { Beat, Clip, Scene } from '../clips.ts';
import { bent, carry, turn, vec } from '../limbs.ts';
import { HIPS, type Stance } from '../stance.ts';
import { arc, dice, keys, mid, ramp, spell } from '../timing.ts';
import { crouch } from './woods.ts';

/** What children do all day. Most of it is made for somebody who is half as tall as the others: everything they have around them is half as large then as well. */

const BOTH = [0, 1] as const, out = (i: 0 | 1) => (i ? -1 : 1);
/**
 * One of three ways to go about something. Two of them who do something together have to agree on that before they begin, and it is hidden in how far
 * away the other one is: that is told in steps of three centimetres, and every third of these steps stands for the same way.
 */
const way = (far: number) => Math.round((far / FAR) * 255) % 3;

const T = turn(), W = vec();
/** A direction seen from the trunk, as it is seen from the ground. */
const outside = (s: Stance, x: number, y: number, z: number): V3 => { carry(W, bent(T, s.trunk[0]!, s.trunk[1]!, s.trunk[2]!), x, y, z); return [W[0]!, W[1]!, W[2]!]; };
/** From the right hand to the middle between both of them, as far as it goes along with the ground. */
const between = (s: Stance): V3 => { const a = s.where(0), b = s.where(1); return outside(s, (a[0] - b[0]) / 2, (a[1] - b[1]) / 2, (a[2] - b[2]) / 2); };
/** A foot comes down on whatever is there. */
const tread = (e: Scene, loud: number, ahead = 0) => e.audio.step(B.BLOCKS[e.voxel(0, -0.2, ahead) & 255]?.sound ?? 'grass', ...e.at(0, 0, ahead), loud);

// ------------------------------------------------------------------ a ball between two of them, or a snowball

/** Seconds from the beginning until the ball leaves the hands of one and until it is in those of the other, and the same for snowballs, which have to be made first. */
const GO = 0.66, THERE = 1.50, FLING = 2.12, SPLAT = 2.64;
/** From where it flies off, for each of the three ways to throw it, and where it is caught. */
const FROM: readonly V3[] = [[0, 1.40, 0.56], [0, 1.16, 0.56], [-0.13, 1.47, 0.52]], CAUGHT: V3 = [0, 1.04, 0.45];
/** Half as wide as the ball is, as the hands on it see it. */
const GRIP = 0.18;
/** Whoever plays with a child says so by holding a piece of leather: then the ball is as small as it is for the child, and they go down in their knees by so much. */
const SMALL = 0.58, LOW = 0.20;

const apart = (s: Stance) => s.foot(0, { x: 0.17, z: 0.08, turn: 0.20 }).foot(1, { x: -0.17, z: -0.08, turn: -0.30 });
/** The ball in front of the chest. */
const hug = (s: Stance, g = GRIP) => { s.hip.set([0, -0.035, -0.01]); s.trunk.set([0.04, 0, 0]); for (const i of BOTH) s.hand(i, out(i) * g, 0.25, 0.235 + 0.5 * g, [out(i) * 0.9, -0.7, -0.5]); };
/** Knees bent and hands open, for whatever comes. */
const ready = (s: Stance) => { s.hip.set([0, -0.09, -0.04]); s.trunk.set([0.18, 0, 0]); for (const i of BOTH) s.hand(i, out(i) * 0.215, 0.26, 0.37, [out(i) * 0.9, -0.7, -0.4]); };
type Pose = (s: Stance, g: number) => void;
/** How they get ready for a throw, how they stand when they let go, and how the arms swing on. `g` is half as wide as the ball. */
const THROWS: readonly (readonly [Pose, Pose, Pose])[] = [
  [ // with both hands from above the forehead
    (s, g) => { s.hip.set([0, -0.09, -0.10]); s.trunk.set([-0.20, 0, 0]); for (const i of BOTH) s.hand(i, out(i) * g, 0.84, 0.30, [out(i) * 0.9, 0.1, 0.4]); },
    (s, g) => { s.hip.set([0, -0.05, 0.07]); s.trunk.set([0.22, 0, 0]); for (const i of BOTH) s.reach(i, out(i) * g, 1.40, 0.53, [out(i) * 0.9, -0.5, 0]); },
    (s) => { s.hip.set([0, -0.08, 0.08]); s.trunk.set([0.42, 0, 0]); for (const i of BOTH) s.hand(i, out(i) * 0.20, 0.30, 0.42, [out(i) * 0.9, -0.6, 0]); },
  ],
  [ // from the right hip
    (s, g) => { s.hip.set([-0.03, -0.15, -0.05]); s.trunk.set([0.26, -0.85, 0.10]); s.twist = -0.15; for (const i of BOTH) s.hand(i, out(i) * g, 0.08, 0.275, [out(i) * 0.9, -0.2, -0.7]); },
    (s, g) => { s.hip.set([0.02, -0.02, 0.06]); s.trunk.set([0.02, 0.15, 0]); for (const i of BOTH) s.reach(i, out(i) * g, 1.16, 0.52, [out(i) * 0.9, -0.6, 0]); },
    (s) => { s.hip.set([0.02, 0, 0.05]); s.trunk.set([-0.08, 0.25, 0]); for (const i of BOTH) s.hand(i, out(i) * 0.20, 0.72, 0.38, [out(i) * 0.9, -0.5, 0.2]); },
  ],
  [ // with the right hand from behind the head, while the left one points the way
    (s) => { s.hip.set([-0.05, -0.05, -0.10]); s.trunk.set([-0.10, -0.80, 0.08]); s.twist = -0.15; s.hand(1, -0.45, 0.62, -0.13, [-0.9, -0.2, -0.5]).reach(0, 0.13, 1.28, 0.42, [0.8, -0.8, 0]); },
    (s) => { s.hip.set([0.02, -0.04, 0.08]); s.trunk.set([0.24, 0.40, 0]); s.reach(1, -0.13, 1.46, 0.42, [-0.9, 0.1, 0]).hand(0, 0.24, 0.20, 0.12, [0.9, -0.3, -0.6]); },
    (s) => { s.hip.set([0.03, -0.08, 0.09]); s.trunk.set([0.46, 0.55, 0]); s.hand(1, -0.04, 0.17, 0.285, [-0.9, -0.4, 0.2]).hand(0, 0.30, 0.18, 0.02, [0.9, -0.3, -0.6]); },
  ],
];
/** Where something is that flies from one place to another and comes down again: `f` is how far it has got, 0..1, `high` how high above the straight way it gets. */
const flight = (from: V3, to: V3, f: number, high: number): V3 => { const p = mid(from, to, f); p[1] += 4 * high * f * (1 - f); return p; };
const lower = ([x, y, z]: V3, by: number): V3 => [x, y - by, z];
/** What they look at while they do something with their hands tells how high it is there, if it is so far away. */
const height = ({ m }: Beat, far: number) => 1.6575 - Math.tan(m.headPitch) * far;

/** Winds up and throws the ball to somebody who is waiting for it. */
function pitch(s: Stance, b: Beat) {
  const { since: t, far } = b, small = b.m.thing === 'hide', size = small ? SMALL : 1, g = GRIP * size, low = small ? LOW : 0, how = way(far), [wind, fling, swing] = THROWS[how]!, go = t < 0.43 ? 0 : Math.min(1, ((t - 0.43) / (GO - 0.43)) ** 1.8), step = ramp(t, 0.40, GO) * (1 - ramp(t, 1.15, 1.5));
  apart(s); hug(s, g);
  s.toward(ramp(t, 0.03, 0.44), (o) => wind(o, g)).toward(go, (o) => fling(o, g)).toward(ramp(t, GO, GO + 0.17), (o) => swing(o, g)).toward(ramp(t, GO + 0.36, GO + 0.9), ready);
  s.shift(0, 0, 0.055 * (arc(t, 0.40, GO) + arc(t, 1.15, 1.5)), 0.13 * step); s.shift(1, 0, 0, 0, 0.55 * step);
  s.head[0]! += keys(t, [GO, 0], [1.05, -0.22], [THERE, 0.04], [2, 0]); s.jaw = 0.02 + 0.10 * spell(t, 0.5, 0.64, 0.9, 1.3);
  s.hip[1]! -= low;
  if (t < GO) {
    const k = how === 2 ? ramp(t, 0.05, 0.30) : 0;
    s.prop('play_ball', 'right', mid(between(s), mid([0, 0.155 * size, 0.02], [0, 0.01, 0.10 * size], go), k), { size });
  } else if (t < THERE) {
    const f = (t - GO) / (THERE - GO), a = f * Math.PI * 2, d = far || 4;
    s.prop('play_ball', 'ground', flight(lower(FROM[how]!, low), [0, height(b, d), d], f, 1.15), { dir: [0, Math.cos(a), how === 1 ? -Math.sin(a) : Math.sin(a)], size, moves: true });
  }
}
/** Waits for the ball, takes it with both hands and holds on to it. Now and then it slips out of them first. Without anybody who throws it they have it already. */
function take(s: Stance, { m, since: t, far, busy, seed }: Beat) {
  const small = m.thing === 'hide', size = small ? SMALL : 1, g = GRIP * size, low = small ? LOW : 0;
  if (far < 0.05) {
    const c = [s.hip[0]!, s.hip[1]!, s.hip[2]!, s.trunk[0]!, s.trunk[1]!, s.trunk[2]!]; // those who walk go on walking
    hug(s, g);
    s.hip.set(c.slice(0, 3)); s.trunk.set(c.slice(3)); s.trunk[0]! -= 0.03 * busy;
    s.prop('play_ball', 'right', between(s), { size });
    return;
  }
  const slips = way(far) === 2, at = slips ? THERE + 0.46 : THERE, calls = spell(t, 0.02, 0.16, 0.42, 0.66), which = seed < 0.5 ? 0 : 1, contact = (o: Stance) => { o.hip.set([0, -0.08, -0.01]); o.trunk.set([0.10, 0, 0]); for (const i of BOTH) o.reach(i, CAUGHT[0] + out(i) * g, CAUGHT[1], CAUGHT[2] - 0.02, [out(i) * 0.9, -0.6, -0.2]); };
  apart(s); ready(s);
  s.hip[1]! += 0.012 * Math.sin(t * 9);
  s.toward(calls, (o) => { o.hip[1] = -0.02; o.trunk.set([0.02, 0, which ? 0.10 : -0.10]); o.hand(which, out(which) * (0.34 + 0.07 * Math.sin(t * 19)), 0.90, 0.10, [out(which), -0.2, 0]); }); // here!
  s.toward(spell(t, 0.80, 1.25, 1.35, 1.5), (o) => { for (const i of BOTH) o.hand(i, out(i) * (0.055 + g), 0.42, 0.40, [out(i) * 0.9, -0.6, 0]); });
  s.toward(ramp(t, THERE - 0.20, THERE), contact);
  if (slips) { s.toward(ramp(t, THERE, THERE + 0.2), (o) => { o.hip.set([0, -0.05, 0.03]); o.trunk.set([0.02, 0, 0]); for (const i of BOTH) o.hand(i, out(i) * (0.09 + g), 0.46, 0.34, [out(i) * 0.9, -0.5, 0]); }); s.toward(ramp(t, at - 0.2, at), contact); }
  s.toward(ramp(t, at, at + 0.13), (o) => { o.hip.set([0, -0.13, -0.06]); o.trunk.set([0.16, 0, 0]); for (const i of BOTH) o.hand(i, out(i) * g, 0.20, 0.20 + 0.5 * g, [out(i) * 0.9, -0.6, -0.5]); });
  s.toward(ramp(t, at + 0.12, at + 0.34), (o) => hug(o, g));
  s.hip[1]! -= low;
  s.head[0]! += keys(t, [0.62, 0], [1.02, -0.34], [1.34, -0.10], [THERE, 0.42], ...(slips ? [[THERE + 0.2, -0.05], [at, 0.42]] as const : []), [at + 0.16, 0.40], [at + 0.5, 0]);
  s.jaw = 0.02 + 0.16 * calls + 0.12 * ramp(t, at, at + 0.2) * (1 - ramp(t, at + 0.9, at + 1.3));
  if (t >= at) s.prop('play_ball', 'right', between(s), { size });
  else if (t >= THERE) { const f = (t - THERE) / (at - THERE), a = f * Math.PI * 2, from = lower(CAUGHT, low); s.prop('play_ball', 'ground', flight(from, from, f, 0.36), { dir: [0, Math.cos(a), -Math.sin(a)], size, moves: true }); }
}

/** Kneads a handful of snow into a ball and throws it at somebody. */
function pelt(s: Stance, b: Beat) {
  const { since: t, far } = b, misses = way(far) === 2, [wind, fling, swing] = THROWS[2]!, go = t < 1.88 ? 0 : Math.min(1, ((t - 1.88) / (FLING - 1.88)) ** 1.8), down = spell(t, 0.02, 0.42, 0.72, 1.14), step = ramp(t, 1.84, FLING) * (1 - ramp(t, 2.7, 3.05)), d = far || 4;
  const pat = t > 1.05 && t < 1.72 ? Math.max(0, Math.sin(((t - 1.05) / 0.67) * Math.PI * 6)) : 0;
  apart(s);
  s.hip.set([0, -0.04, -0.01]); s.trunk.set([0.14, 0, 0]);
  for (const i of BOTH) s.hand(i, out(i) * 0.03, 0.24 + out(i) * (0.085 + 0.03 * pat), 0.31, [out(i) * 0.9, -0.7, -0.4]); // one hand on top of the other, and round and round
  s.toward(down, (o) => { crouch(o, 1.02); o.foot(0, { x: 0.17, z: 0.08, pitch: 0.42, turn: 0.28, knee: [0.45, 0.5, 1], firm: 0 }).foot(1, { x: -0.17, z: -0.08, pitch: 0.42, turn: -0.34, knee: [-0.45, 0.5, 1], firm: 0 }); const k = ramp(t, 0.44, 0.74); for (const i of BOTH) o.reach(i, out(i) * (0.24 - 0.14 * k), 0.13 + 0.06 * k, 0.46, [out(i) * 0.9, -0.1, -0.4]); });
  s.head[0]! += 0.45 * ramp(t, 0.02, 0.3) * (1 - ramp(t, 1.5, 1.8));
  s.toward(ramp(t, 1.62, 1.90), (o) => wind(o, 0)).toward(go, (o) => fling(o, 0)).toward(ramp(t, FLING, FLING + 0.17), (o) => swing(o, 0));
  s.toward(ramp(t, SPLAT, SPLAT + 0.26), misses
    ? (o) => { o.hip.set([0, -0.05, 0]); o.trunk.set([0.26, 0, 0]); for (const i of BOTH) o.arm(i, 0.1, 0.10, 0.25); o.head[0]! += 0.2; } // missed
    : (o) => { o.hip.set([0, -0.01, 0]); o.trunk.set([-0.10, 0, 0]); for (const i of BOTH) o.hand(i, out(i) * 0.33, 0.88 + 0.04 * Math.sin(t * 16 + i), 0.06, [out(i), 0, -0.2]); });
  if (!misses) { const up = Math.abs(Math.sin((t - SPLAT) * 7.2)) * spell(t, SPLAT + 0.1, SPLAT + 0.2, 3.3, 3.5); s.hip[1]! += 0.10 * up; for (const i of BOTH) s.shift(i, 0, 0.10 * up, 0, 0.5 * up); }
  s.toward(ramp(t, 3.5, 3.84), ready);
  s.shift(0, 0, 0.055 * (arc(t, 1.84, FLING) + arc(t, 2.7, 3.05)), 0.13 * step); s.shift(1, 0, 0, 0, 0.55 * step * (1 - ramp(t, SPLAT, SPLAT + 0.2)));
  s.head[0]! += keys(t, [FLING, 0], [2.36, -0.14], [SPLAT, 0]); s.jaw = 0.03 + (misses ? 0.06 : 0.24) * spell(t, SPLAT, SPLAT + 0.12, 3.4, 3.8);
  if (t < 0.62) return;
  if (t < FLING) s.prop('play_snowball', 'right', mid(t < 1.14 ? between(s) : mid(between(s), between(s), 0), mid([0, 0.115, 0.02], [0, 0.01, 0.08], go), ramp(t, 1.62, 1.8)), { size: keys(t, [0.62, 0.5], [1.5, 1]), dir: [Math.sin(t * 4), Math.cos(t * 4), 0], edge: [Math.cos(t * 4), -Math.sin(t * 4), 0] });
  else { // one that misses goes on until it is in the snow behind them
    const end = misses ? SPLAT + 0.16 : SPLAT, k = (t - FLING) / (end - FLING), to: V3 = misses ? [0.10, 0.05, d + 1.7] : [0, height(b, d), d];
    if (k < 1) s.prop('play_snowball', 'ground', flight(FROM[2]!, to, k, 0.42), { dir: [0, Math.cos(k * 9), Math.sin(k * 9)], moves: true });
  }
}
/** Makes fun of somebody who has a snowball in the hand, until it comes flying: into the chest, into the face, or over the head if they duck in time. */
function dodge(s: Stance, { since: t, far, seed }: Beat) {
  const how = way(far), mock = 1 - ramp(t, 1.50, 1.85), q = Math.sin(t * 8.5), hit = t > SPLAT ? Math.exp(-(t - SPLAT) * 6) * ramp(t, SPLAT, SPLAT + 0.11) : 0;
  apart(s);
  // a long nose, and the hips swing
  s.hip.set([0.05 * q, -0.07 + 0.03 * Math.abs(q), 0]); s.trunk.set([0.10, 0, -0.10 * q]); s.head.set([-0.06, 0, 0.16 * q]);
  for (const i of BOTH) s.hand(i, out(i) * 0.255, 0.80 + 0.03 * Math.sin(t * 21 + i * 2), 0.03, [out(i), -0.1, -0.2]);
  if (seed > 0.5) s.toward(1, (o) => { for (const i of BOTH) o.hand(i, out(i) * (0.40 + 0.03 * Math.sin(t * 15)), 0.20 + 0.10 * q * out(i), 0.16, [out(i) * 0.6, -1, -0.4]); o.trunk[0] = -0.08; }); // here I am!
  s.toward(1 - mock, (o) => { o.hip.set([0, -0.14, -0.06]); o.trunk.set([0.20, -0.38, 0]); o.head.set([0.12, 0, 0]); o.hand(0, -0.02, 0.62, 0.29, [0.9, -0.4, 0]).hand(1, 0.02, 0.44, 0.31, [-0.9, -0.5, 0]); });
  if (how === 2) s.toward(spell(t, 2.22, 2.48, 2.72, 3.02), (o) => { crouch(o, 0.75); o.foot(0, { x: 0.17, z: 0.08, pitch: 0.42, turn: 0.28, knee: [0.45, 0.5, 1], firm: 0 }).foot(1, { x: -0.17, z: -0.08, pitch: 0.42, turn: -0.34, knee: [-0.45, 0.5, 1], firm: 0 }); o.head.set([0.45, 0, 0]); for (const i of BOTH) o.hand(i, out(i) * 0.14, 0.86, 0.20, [out(i), 0, 0.2]); });
  if (how === 2) s.toward(ramp(t, 2.78, 3.06), (o) => { o.hip.set([0, 0, 0]); o.trunk.set([-0.10, 0, 0]); for (const i of BOTH) o.hand(i, out(i) * 0.33, 0.88 + 0.04 * Math.sin(t * 16 + i), 0.06, [out(i), 0, -0.2]); o.head.set([-0.15, 0, 0]); });
  else {
    s.toward(ramp(t, SPLAT, SPLAT + 0.16), (o) => { o.hip.set([0, -0.06, -0.05]); o.trunk.set([how ? -0.20 : -0.04, 0, 0]); for (const i of BOTH) o.arm(i, 0.55, 0.95, 0.55); o.head.set([how ? -0.30 : 0.50 * ramp(t, SPLAT + 0.1, SPLAT + 0.3), 0, 0]); });
    s.toward(ramp(t, SPLAT + 0.40, SPLAT + 0.62), (o) => {
      o.hip.set([0, -0.04, 0]); o.trunk.set([0.14, 0, 0]);
      if (how) { const w = Math.sin(t * 17) * 0.045; for (const i of BOTH) o.hand(i, out(i) * 0.085 + w, 0.80 + 0.03 * Math.cos(t * 17), 0.245, [out(i), 0.1, 0.1]); o.head.set([0.10, 0.25 * Math.sin(t * 15), 0]); } // out of the eyes
      else { for (const i of BOTH) o.hand(i, out(i) * 0.10, 0.34 + 0.09 * Math.sin(t * 15 + i * Math.PI), 0.235, [out(i), -0.5, 0.2]); o.head.set([0.45, 0, 0.06]); } // off the coat
    });
    s.trunk[0]! -= 0.20 * hit; s.hip[2]! -= 0.05 * hit; s.head[0]! -= (how ? 0.4 : 0) * hit;
  }
  s.toward(ramp(t, 3.55, 3.84), ready);
  s.jaw = 0.03 + 0.16 * mock * Math.max(0, Math.sin(t * 8.5 * 2)) + 0.22 * spell(t, SPLAT, SPLAT + 0.1, 3.5, 3.8);
  if (how !== 2 && t > SPLAT && t < 3.52) { const k = 1 - 0.55 * ramp(t, SPLAT + 0.5, 3.52); s.prop('play_splat', how ? 'head' : 'trunk', how ? [0, 0.22, 0.195] : [0.02, 0.37, 0.16], { size: k * 1.25 }); }
}

// ------------------------------------------------------------------ squares on the ground

/** Seconds: until the pebble lies in its square, for one hop, for the jump in which they turn around, to pick the pebble up, and for all of it. */
const TOSS = 1.35, HOP = 0.42, ABOUT = 0.62, PICK = 1.15, COURSE = 9;
/** How many squares there are in each row, seen from the end at which they have been drawn. */
const ROWS = [1, 1, 2, 1, 2] as const, ROW = ['play_row_1', 'play_row_2', 'play_row_3', 'play_row_4', 'play_row_5'] as const;
/** How far away the middle of each row is from where they stand. At the other end somebody else can wait for their turn, 2.52 m away. */
const rowAt = (i: number) => 0.46 + i * 0.40;
/** Seconds to draw one row, when the first one is begun, and to get up again after the last one. */
const CHALKS = 0.84, CHALKED = 0.50, RISE = 0.44;
/** How far away something is that they do not look at: 0 = they draw the squares before they hop, 1 = these are there already, 2 = they come from the other end. */
const COMES = { on: 1, back: 2 } as const;
/** Where they come down: `on` which leg (2 = on both), how far apart their feet are then, whether they are on their way back, when they leave the last place for it, how long that takes and how long they stay. */
interface Stop { x: number; z: number; on: 0 | 1 | 2; wide: number; back: number; at: number; long: number; stays: number }
/** One after the other, there and back. The pebble lies in one of the squares that are side by side: that one they leave out, and pick it up from the one next to it. Whoever has drawn them only hops back. */
function course(rows: readonly number[], v: number, draws = false) {
  const row = [0, 1, 2, 3, 4].filter((i) => rows[i] === 2)[v < 2 ? 0 : 1]!, side = v % 2 ? 1 : -1, stops: Stop[] = [{ x: 0, z: draws ? rowAt(3) : 0, on: 2, wide: 0.13, back: 0, at: 0, long: 0, stays: draws ? CHALKED + CHALKS * 5 + RISE : TOSS }];
  const go = (i: number, back: number, long = HOP) => {
    const was = stops[stops.length - 1]!, two = rows[i] === 2, home = i < 0, one = two && i === row && !draws;
    stops.push({ x: one ? -side * 0.20 : 0, z: home ? 0 : rowAt(i), on: home || (two && !one) || (draws && long > HOP) ? 2 : back ? 0 : 1, wide: two ? 0.20 : 0.13, back, at: was.at + was.long + was.stays, long, stays: one && back && !stops.some((o) => o.stays === PICK) ? PICK : 0 });
  };
  if (draws) go(3, 1, ABOUT); else { for (const i of [0, 1, 2, 3, 4]) go(i, 0); go(4, 1, ABOUT); go(3, 1); }
  for (const i of [2, 1, 0, -1]) go(i, 1);
  go(-1, 0, ABOUT);
  return { draws, stops, pebble: [side * 0.20, 0, rowAt(row) + 0.02] as V3, pick: stops.find((o) => o.stays === PICK) };
}
const COURSES = [ROWS, [...ROWS].reverse()].map((rows) => [0, 1, 2, 3].map((v) => course(rows, v))), DRAWN = course(ROWS, 0, true);
const courseOf = (n: number, seed: number, far: number) => (n || far >= 0.5 ? COURSES[Math.round(far) === COMES.back ? 1 : 0]![Math.floor(dice(n, seed) * 4)]! : DRAWN);
/** Draws squares on the ground, and then throws a pebble into one of them, hops to the end and back again, and picks it up on the way. */
function hopscotch(s: Stance, { u, n, seed, far }: Beat) {
  const t = u * COURSE, { draws, stops, pebble, pick } = courseOf(n, seed, far), last = stops.length - 1, other = Math.round(far) === COMES.back;
  let k = 0;
  while (k < last && t >= stops[k + 1]!.at) k++;
  const to = stops[k]!, from = stops[k - 1] ?? to, q = k ? Math.min(1, (t - to.at) / to.long) : 1, over = ramp(q, 0.14, 0.86), air = arc(q, 0.18, 0.82), since = t - to.at - to.long, high = (to.long > HOP ? 0.24 : 0.17) * air;
  const stands = k === 0 ? 1 - ramp(t, to.stays - 0.24, to.stays) : k === last ? ramp(since, 0, 0.3) : 0, bends = to.stays === PICK ? spell(since, 0, 0.38, 0.62, PICK - 0.06) : 0;
  const X = from.x + (to.x - from.x) * over, Z = from.z + (to.z - from.z) * over, turned = (from.back + (to.back - from.back) * ramp(q, 0.16, 0.84)) * Math.PI, c = Math.cos(turned), d = Math.sin(turned);
  const leg = (i: 0 | 1, { on, wide }: Stop) => (on === 2 ? [out(i) * wide, 0, 0, 0, out(i) * 0.12] : on === i ? [out(i) * 0.03, 0, 0, 0, out(i) * 0.06] : [out(i) * 0.10, 0.27 + 0.10 * bends, -0.20 - 0.16 * bends, 0.95 + 0.3 * bends, 0]) as [number, number, number, number, number];
  // all of it as somebody sees it who goes along with them, and then turned and put where they are
  const down = keys(q, [0, -0.12], [0.20, -0.02], [0.5, 0], [0.80, -0.02], [1, -0.12]) * (1 - stands) - 0.01;
  s.hip.set([X, down + high, Z]); s.gaze = 0;
  for (const i of BOTH) {
    const a = leg(i, from), b = leg(i, to), [x, y, z, p, w] = a.map((v, j) => v + (b[j]! - v) * over) as typeof a;
    s.foot(i, { x: X + c * x + d * z, y: y + high, z: Z - d * x + c * z, pitch: Math.max(p, 0.55 * air), turn: w + turned, knee: [c * out(i) * 0.12 + d, 1, c - d * out(i) * 0.12], firm: 0 });
  }
  const sway = ({ on }: Stop) => (on === 2 ? 0 : out(on) * -0.07), sways = sway(from) + (sway(to) - sway(from)) * over, yaw = 0.05 * (Math.sin(k * 2.4 - 2.4) * (1 - over) + Math.sin(k * 2.4) * over);
  s.trunk.set([0.13 - 0.06 * air, turned + yaw * (1 - stands), sways * (1 - stands)]); s.twist = 0.4 * turned - 0.5 * yaw * (1 - stands); s.head.set([0.34 - 0.24 * stands, turned, -sways]);
  for (const i of BOTH) s.arm(i, 0.20 + 0.15 * (Math.sin(k * 2 - 2 + i) * (1 - over) + Math.sin(k * 2 + i) * over), (0.95 + 0.40 * air) * (1 - stands) + 0.12 * stands, 0.38);
  s.jaw = 0.03 + 0.10 * air;
  ROW.forEach((key, i) => { if (!draws || t > CHALKED + CHALKS * (i + 0.62)) s.prop(key, 'ground', [0, 0, rowAt(other ? 4 - i : i)], { edge: [other ? -1 : 1, 0, 0] }); });
  const waits = (o: Stance) => { o.arm(1, 0.9, 0.10, 1.3).arm(0, 0.05, 0.12, 0.3); o.head.set([0.45, 0, 0]); };
  if (draws) { if (k === 0) chalk(s, t); } else {
    // the pebble: thrown from below, picked up on one leg, and held up at the end
    if (k === 0) { s.trunk[0]! += 0.14 * spell(t, 0.3, 0.55, 0.9, 1.2); s.arm(1, keys(t, [0.05, 0.9], [0.42, -0.75], [0.66, 0.95], [0.95, 0.75], [1.3, 0.1]), 0.10 + 0.8 * ramp(t, 1.05, TOSS), keys(t, [0.05, 1.3], [0.42, 0.15], [0.66, 0.12], [1.2, 0.3])); s.head[0] = keys(t, [0, 0.45], [0.5, 0.22], [0.66, 0.22], [1, 0.35]); }
    if (bends > 0) s.toward(bends, (o) => {
      const side = Math.sign(pebble[0] - to.x) * c, hand = (side > 0 ? 0 : 1) as 0 | 1; // it lies to their left or to their right
      o.hip[1] = -0.40; o.hip[2]! -= c * 0.10; o.trunk.set([1.22, turned + side * 0.62, 0]); o.twist = 0.4 * turned - 0.30 * side; o.head[0] = 0.75; o.head[1] = turned + side * 0.5;
      o.reach(hand, pebble[0], 0.075, pebble[2] + 0.03 * c, [out(hand), 0.3, 0.2]); o.arm((1 - hand) as 0 | 1, -0.9, 0.7, 0.15);
    });
    const side = Math.sign(pebble[0] - pick!.x) * Math.cos(Math.PI * pick!.back), hand = side > 0 ? 'left' : 'right', got = pick!.at + pick!.long + 0.5;
    if (k === last) s.toward(spell(since, 0.02, 0.24, 0.58, 0.84), (o) => { o.hand(side > 0 ? 0 : 1, side * 0.24, 0.93, 0.14, [side, -0.2, 0.1]); o.head[0] = -0.22; o.jaw = 0.22; });
    if (t < 0.66) s.prop('play_pebble', 'right', [0, -0.02, 0.05]);
    else if (t < 1.02) { const f = (t - 0.66) / 0.36, a = f * 7; s.prop('play_pebble', 'ground', flight([-0.36, 0.72, 0.42], pebble, f, 0.28), { dir: [0, Math.cos(a), Math.sin(a)], moves: true }); }
    else if (t < got) s.prop('play_pebble', 'ground', pebble);
    else if (t < COURSE - 0.42) s.prop('play_pebble', hand, [0, -0.02, 0.05]);
  }
  if (k === last) { s.toward(ramp(since, 0.55, 0.9), waits); if (t >= COURSE - 0.42) s.prop('play_pebble', 'right', [0, -0.02, 0.05]); }
}
/** Crawls ahead on hands and knees and draws one row of squares after the other. */
function chalk(s: Stance, t: number) {
  const r = (t - CHALKED) / CHALKS, i = Math.min(4, Math.max(0, Math.floor(r))), f = Math.max(0, r - i), till = CHALKED + CHALKS * 5, low = ramp(t, 0, 0.48) * (1 - ramp(t, till, till + RISE - 0.02));
  // where the hips are while they are at it, and how far a limb has got on the way there from the last row
  const at = (j: number) => rowAt(j) - 0.52, goes = (late: number) => (i ? ramp(f, late, late + 0.32) : 1), z = (late: number) => (i ? at(i - 1) + (at(i) - at(i - 1)) * goes(late) : at(0)), lift = (late: number) => Math.sin(goes(late) * Math.PI), rises = i < 4 ? 0 : ramp(t, till, till + RISE), Z = z(0.03) + (rowAt(3) - z(0.03)) * rises;
  s.hip[2] = i || t > CHALKED ? Z : at(0) * ramp(t, 0, 0.48);
  for (const j of BOTH) s.foot(j, { x: out(j) * 0.13, z: s.hip[2]!, firm: 0 });
  s.toward(low, (o) => {
    const w = ROWS[i] === 2 ? 0.25 : 0.14, x = keys(f, [0.24, w], [0.48, -w], [0.62, -w], [0.95, w]), up = i ? 1 - ramp(f, 0.18, 0.28) : 0;
    o.hip[1] = 0.452 - HIPS; o.twist = 0; o.trunk.set([1.47, 0.18 + 1.05 * x, 0]);
    for (const j of BOTH) o.hang(j, out(j) * 0.135, 0.115 + 0.03 * lift(0.02 + 0.1 * j), z(0.02 + 0.1 * j) + (o.hip[2]! - z(0.03)) - 0.325, 1.25, 0, [out(j) * 0.1, -0.2, 1]);
    o.reach(1, x - 0.05, 0.085 + 0.07 * up, o.hip[2]! + 0.47 + 0.08 * ramp(f, 0.44, 0.60) * (1 - ramp(f, 0.85, 1)), [-0.9, 0.3, -0.2]).reach(0, 0.31, 0.06 + 0.05 * lift(0.06), z(0.06) + (o.hip[2]! - z(0.03)) + 0.43, [0.9, 0.2, -0.3]);
    o.head.set([0.80, 0.18 + 0.9 * x, 0.08 * Math.sin(r * 3)]); o.jaw = 0.05;
  });
  if (t < till) s.prop('play_chalk', 'right', [0, 0, 0.02], { dir: [0.25, 1, -0.25] });
}

// ------------------------------------------------------------------ a rope

/** Seconds for one turn of the rope, and so many of them make a round: in the last ones it gets caught on their feet, and they begin again. */
const SWING = 0.62, TURNS = 16;
/** So many pieces the rope consists of. */
const PIECES = 14;
/** How far round the rope is: 0 above the head, a quarter in front of them, a half under their feet. It lies behind their heels, gets going, and in the end stops in front of their toes. */
const wound = (k: number) => (k < 0.6 ? 0.56 : k < 1.6 ? 0.56 + (k - 0.6) ** 2 / 2 : k < 12.99 ? k - 0.54 : 12.45 + 0.115 * ramp(k, 14.42, 14.78));
/** When it passes under them for the i-th time. */
const under = (i: number) => i + 1.04;
/** Skips with a rope, with the arms crossed every now and then, and on one leg after the other when it gets going. */
function rope(s: Stance, { u }: Beat) {
  const k = u * TURNS, a = wound(k) * Math.PI * 2, j = Math.round(k - 1.04), on = j >= 1 && j <= 11, hops = on ? arc(k, under(j) - 0.33, under(j) + 0.33) : arc(k, 14.42, 14.82), runs = on && j >= 8 ? hops : 0, cross = spell(k, 5.48, 5.86, 7.48, 7.86) + spell(k, 9.48, 9.86, 10.48, 10.86), goes = spell(k, 0.5, 1.5, 12.9, 13.0), trips = spell(k, 12.93, 13.30, 13.55, 14.05), looks = spell(k, 13.3, 13.7, 14.3, 14.6);
  const up = 0.15 * hops, dip = goes * 0.05 * (1 - hops);
  s.hip.set([0, up - dip - 0.02 - 0.05 * trips, 0.13 * trips]); s.trunk.set([0.05 + 0.42 * trips + 0.10 * looks, 0, 0]); s.twist = 0; s.gaze = 0; s.head.set([0.10 + 0.5 * looks - 0.3 * trips, 0, 0]);
  for (const i of BOTH) { const free = runs * ((j + i) % 2 ? 1 : 0); s.foot(i, { x: out(i) * (0.075 + 0.02 * (1 - goes)), y: up + 0.13 * free + (i ? 0.05 * arc(k, 12.93, 13.12) : 0), z: -0.13 * free + (i ? 0.17 * ramp(k, 12.93, 13.12) * (1 - ramp(k, 14.42, 14.8)) : 0), pitch: 0.55 * hops + 0.5 * free + 0.12 * goes, turn: out(i) * 0.08, firm: 0 }); }
  // the hands turn the rope from the wrists
  const y = 1.005 + 0.3 * up, ends = BOTH.map((i): V3 => [out(i) * (0.43 - 0.52 * cross), y + 0.035 * Math.cos(a) + (0.05 + out(i) * 0.045) * cross, 0.13 + 0.12 * cross + 0.035 * Math.sin(a) + 0.10 * trips]);
  for (const i of BOTH) s.reach(i, ...ends[i]!, [out(i) * 0.9, -0.5, -0.8]);
  s.toward(trips, (o) => { for (const i of BOTH) o.arm(i, 0.5 - i * 0.5, 1.15, 0.4); });
  s.toward(looks * 0.999, (o) => { for (const i of BOTH) o.reach(i, out(i) * 0.40, 1.03, 0.20, [out(i) * 0.9, -0.5, -0.8]); }); // well, well
  s.jaw = 0.04 + 0.12 * hops + 0.28 * trips;
  const grips = BOTH.map((i): V3 => { const x = out(i) * (0.75 - 0.95 * cross), l = Math.hypot(x, 0.7); return [x / l, (0.7 * Math.cos(a)) / l, (0.7 * Math.sin(a)) / l]; });
  s.prop('play_grip', 'left', [0, 0, 0], { dir: grips[0], edge: [0, 0, 1] }).prop('play_grip', 'right', [0, 0, 0], { dir: grips[1], edge: [0, 0, 1] });
  const f = BOTH.map((i): V3 => { const p = s.where(i), q = outside(s, ...p); return [s.hip[0]! + q[0] + grips[i]![0] * 0.09, HIPS + s.hip[1]! + q[1] + grips[i]![1] * 0.09, s.hip[2]! + q[2] + grips[i]![2] * 0.09]; });
  // from one handle to the other in an arc, of pieces that are all of the same length
  const wide = 0.05 + 0.50 * cross, far = 0.93 + 0.05 * goes, at = (v: number): V3 => { const r = far * Math.sin(v * Math.PI) ** 0.62, p = mid(f[0]!, f[1]!, (1 - Math.cos(v * Math.PI)) / 2); return [p[0] + wide * Math.sin(v * Math.PI * 2), Math.max(0.022, p[1] + r * Math.cos(a)), p[2] + r * Math.sin(a)]; };
  const fine = 56, line = Array.from({ length: fine + 1 }, (_, i) => at(i / fine)), way = [0];
  for (let i = 1; i <= fine; i++) way.push(way[i - 1]! + Math.hypot(...([0, 1, 2].map((c) => line[i]![c]! - line[i - 1]![c]!) as V3)));
  const long = way[fine]! / PIECES;
  let was = line[0]!;
  for (let i = 1, e = 1; i <= PIECES; i++) {
    while (e < fine && way[e]! < long * i) e++;
    const to = mid(line[e - 1]!, line[e]!, (long * i - way[e - 1]!) / (way[e]! - way[e - 1]! || 1)), dir: V3 = [to[0] - was[0], to[1] - was[1], to[2] - was[2]];
    s.prop('play_rope', 'ground', mid(was, to, 0.5), { dir, edge: [0, 0.1, 1], along: 0.5, size: Math.hypot(...dir), moves: true });
    was = to;
  }
}

// ------------------------------------------------------------------ hide and seek, and whatever one child does alone

/** Counts with the face in both hands, peeks once, and looks over the shoulder at the end of a round to see whether everybody is gone. */
function count(s: Stance, { u, n, t, since, seed, sit }: Beat) {
  const sway = Math.sin(since * 4.1), nod = Math.max(0, Math.sin(since * 8.2)) ** 2, side = ((n + Math.round(seed * 7)) % 2) as 0 | 1, peeps = spell(u, 0.38, 0.43, 0.52, 0.57), looks = spell(u, 0.82, 0.88, 0.95, 1), o = out(side);
  if (sit < 0.5) {
    s.hip.set([0.028 * sway, -0.025, -0.02]); s.trunk.set([0.15 - 0.13 * looks, 0, -0.05 * sway]); s.twist = 0;
    for (const i of BOTH) s.foot(i, { x: out(i) * 0.085, z: -0.03 - 0.02 * i, turn: out(i) * -0.10, pitch: i === side ? 0.30 * nod * (1 - looks) : 0 });
  }
  s.gaze = 0; s.head.set([0.24 + 0.07 * nod, 0, 0.05 * sway]);
  for (const i of BOTH) s.hand(i, out(i) * 0.078, 0.80 - 0.012 * nod, 0.262, [out(i), -0.35, 0.25]);
  s.toward(peeps, (q) => { q.hand(side, o * 0.235, 0.82, 0.215, [o, -0.3, 0.1]); q.head.set([0.12, o * 0.42, o * -0.10]); });
  s.toward(looks, (q) => { for (const i of BOTH) q.hand(i, out(i) * 0.13, 0.50, 0.255, [out(i), -0.5, 0]); q.head.set([0.02, keys(u, [0.86, o * 1.05], [0.905, o * 1.05], [0.95, o * -0.95]), 0]); q.trunk[1] = keys(u, [0.86, o * 0.22], [0.905, o * 0.22], [0.95, o * -0.2]); });
  s.jaw = 0.03 + 0.14 * nod * (1 - looks) + 0.1 * peeps + 0.005 * Math.sin(t);
}
/** Seconds for everything: they turn around and around, and then the world goes on turning. Every third time they sit down on it. */
const GIDDY = 7.4, ROUNDS = 4;
function whirl(s: Stance, { u, n, seed }: Beat) {
  const t = u * GIDDY, x = Math.min(1, Math.max(0, (t - 0.55) / 3.05)), way = dice(7, seed) < 0.5 ? 1 : -1, turned = ROUNDS * (x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) ** 2), fast = x > 0 && x < 1 ? 1 - Math.abs(2 * x - 1) : 0, falls = n % 3 === 2, wide = spell(t, 0.1, 0.55, 6.3, 7.2), reels = spell(t, 3.3, 3.7, 4.4, 6.2), a = (t - 3.4) * 5.2;
  s.spin = way * (turned - Math.round(turned)) * Math.PI * 2;
  // round and round on the spot, in small steps
  const step = Math.min(1, fast * 2.4), by = (q: number): [number, number] => [way * keys(q, [3.5, 0], [4.1, 0.20], [4.75, -0.12], [5.4, 0.05], [5.9, 0]), keys(q, [3.5, 0], [4.0, -0.15], [4.6, 0.09], [5.3, -0.03], [5.9, 0])], [X, Z] = by(t);
  for (const i of BOTH) {
    const late = i ? 0.16 : 0, [fx, fz] = by(t - late), [gx, gz] = by(t - late - 0.05), moves = Math.min(1, Math.hypot(fx - gx, fz - gz) * 40);
    s.foot(i, { x: out(i) * (0.11 + 0.05 * reels) + fx, y: 0.075 * step * Math.max(0, Math.sin(turned * Math.PI * 4 + i * Math.PI)) + 0.05 * moves, z: out(i) * way * -0.05 * step + fz, turn: out(i) * 0.14, pitch: 0.25 * step * Math.max(0, Math.sin(turned * Math.PI * 4 + i * Math.PI)) });
  }
  s.hip.set([X + 0.035 * reels * Math.sin(a), -0.03 - 0.05 * reels, Z + 0.03 * reels * Math.cos(a)]);
  s.trunk.set([0.02 + 0.17 * reels * Math.cos(a) - 0.05 * fast, 0, 0.20 * reels * Math.sin(a) + way * 0.10 * fast]); s.gaze = 0; s.head.set([-0.18 * fast + 0.16 * reels * Math.cos(a + 0.9), 0, 0.30 * reels * Math.sin(a + 0.9) + way * 0.10 * fast]);
  for (const i of BOTH) s.arm(i, 0.10 * Math.sin(t * 3 + i), 0.10 + (1.42 - out(i) * way * 0.13 * fast - 0.45 * reels) * wide + 0.14 * reels * Math.sin(a + i * 2), 0.25 - 0.12 * fast);
  s.jaw = 0.03 + 0.24 * ramp(t, 0.8, 1.6) * (1 - ramp(t, 3.4, 4.2));
  if (falls) s.toward(spell(t, 4.15, 4.62, 6.15, 6.85), (o) => { // down they go, with the legs wide apart
    o.hip.set([way * 0.12, 0.10 - HIPS, -0.22]); o.twist = 0; o.trunk.set([-0.14 + 0.07 * reels * Math.cos(a), 0, 0.10 * Math.sin(a) * reels]); o.head.set([0.05 + 0.12 * reels * Math.cos(a), 0, 0.28 * reels * Math.sin(a)]);
    for (const i of BOTH) { o.hang(i, way * 0.12 + out(i) * 0.25, 0.105, 0.38, -0.35, out(i) * 0.35, [out(i) * 0.3, 1, 0.3]); o.reach(i, way * 0.12 + out(i) * 0.30, 0.075, -0.34, [out(i), 0.1, -0.6]); }
  });
  else s.toward(spell(t, 5.7, 6.15, 6.75, 7.3), (o) => { o.hip.set([0, -0.13, -0.10]); o.trunk.set([0.52, 0, 0]); o.head.set([0.05 + 0.05 * Math.sin(t * 15), 0, 0]); for (const i of BOTH) o.reach(i, out(i) * 0.145, 0.53, 0.19, [out(i) * 0.9, 0.2, -0.3]); o.jaw = 0.20 + 0.08 * Math.sin(t * 15); }); // gets the breath back, and laughs
}

/** What they draw into the sand: lines of places, x to their left and z away from them, in centimetres from the middle of the picture. */
const PICTURES: readonly (readonly (readonly (readonly [number, number])[])[])[] = (() => {
  const loop = (r: number, n = 12): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [Math.sin((i / n) * Math.PI * 2) * r, Math.cos((i / n) * Math.PI * 2) * r]), star = [0, 2, 4, 1, 3].map((i): [number, number] => [Math.sin((i / 5) * Math.PI * 2) * 17, Math.cos((i / 5) * Math.PI * 2) * 17]);
  return [
    [[[15, 2], [15, -15]], [[15, -15], [-15, -15]], [[-15, -15], [-15, 2]], [[-15, 2], [15, 2]], [[18, 2], [0, 18]], [[0, 18], [-18, 2]]], // a house
    [loop(15), [[6, 7], [6, 2]], [[-6, 7], [-6, 2]], [[8, -4], [3, -8]], [[3, -8], [-3, -8]], [[-3, -8], [-8, -4]]], // somebody who smiles
    [loop(8), [[0, 12], [0, 19]], [[11, 4], [18, 7]], [[7, -9], [12, -15]], [[-7, -9], [-12, -15]], [[-11, 4], [-18, 7]]], // the sun
    [...star.map((p, i) => [p, star[(i + 1) % 5]!]), [[0, 1], [0, -1]]], // a star in one go
  ];
})();
/** Seconds: one round, and in each of the first two of them they draw three lines. So many rounds make one picture. */
const POKE = 4.8, ACT = 4;
/** How long a bit of a line is, where the middle of the picture is, and how large a centimetre of it gets. */
const BIT = 0.066, SHEET: V3 = [-0.02, 0, 0.63], LARGE = 0.0135;
const along = (line: readonly (readonly [number, number])[], f: number): V3 => { const i = Math.min(line.length - 2, Math.floor(f * (line.length - 1))), g = f * (line.length - 1) - i, a = line[i]!, b = line[i + 1]!; return [SHEET[0] + (a[0] + (b[0] - a[0]) * g) * LARGE, 0, SHEET[2] + (a[1] + (b[1] - a[1]) * g) * LARGE]; };
const length = (line: readonly (readonly [number, number])[]) => line.slice(1).reduce((l, p, i) => l + Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]), 0) * LARGE;
/** So much of a picture is there: some lines, and a part of the next one. What has been wiped away already is not. */
function drawn(s: Stance, picture: (typeof PICTURES)[number], lines: number, part: number, wiped = 1) {
  picture.forEach((line, i) => {
    const till = i < lines ? 1 : i === lines ? part : 0, n = Math.max(1, Math.round(length(line) / BIT));
    for (let j = 0; j < n && (j + 0.5) / n <= till; j++) { const a = along(line, j / n), b = along(line, Math.min(1, (j + 1) / n - 1e-6)); if ((a[0] + b[0]) / 2 < wiped) s.prop('play_furrow', 'ground', mid(a, b, 0.5), { edge: [b[2] - a[2], 0, a[0] - b[0]], size: 1 }); }
  });
}
/** What they have found: something that wriggles, a shell, or something that glitters. */
const FINDS = ['play_worm', 'play_shell', 'play_gem'] as const;
/** In how many metres something is that they do not do anything with: 0 = draws and digs, 1 = only digs, 2 = hides. */
const MODE = { digs: 1, hides: 2 } as const;
/** Squats and draws into the sand with a stick, digs a hole with it, and looks at what turns up. */
function dibble(s: Stance, b: Beat) {
  const { u, n, seed, far } = b, mode = Math.round(far);
  if (mode === MODE.hides) { lurk(s, b); return; }
  const r = mode === MODE.digs ? 2 + (n % 2) : n % ACT, t = u * POKE, picture = PICTURES[Math.floor(dice(Math.floor(n / ACT), seed) * PICTURES.length)]!, old = PICTURES[Math.floor(dice(Math.floor(n / ACT) - 1, seed) * PICTURES.length)]!;
  crouch(s, 0.62); s.hip[1]! -= 0.02; s.gaze = 0;
  let tip: V3, press = 1;
  const rest: V3 = [-0.16, 0.05, 0.50], hole: V3 = [0.13, 0, 0.50];
  if (r < 2) { // one line after the other
    const wipe = r === 0 && n >= ACT ? spell(t, 0.05, 0.35, 0.95, 1.25) : 0, first = r === 0 && n >= ACT ? 1.15 : 0.1, each = (POKE - first - 0.2) / 3, k = Math.min(2, Math.max(0, Math.floor((t - first) / each))), f = Math.max(0, (t - first - k * each) / each), i = r * 3 + k, draws = Math.min(1, Math.max(0, (f - 0.30) / 0.62)), lift = f < 0.30 ? Math.sin((f / 0.30) * Math.PI) * 0.07 : 0, from: V3 = i ? along(picture[i - 1]!, 1 - 1e-6) : rest, to = along(picture[i]!, 0);
    tip = f < 0.30 ? mid(from, to, ramp(f, 0, 0.30)) : along(picture[i]!, Math.min(1 - 1e-6, draws));
    tip[1] += lift; press = lift ? 0 : 1;
    if (r === 1 && t > POKE - 0.2) tip = mid(tip, rest, 0);
    s.reach(0, 0.215, 0.47, 0.17, [0.9, -0.1, -0.5]);
    if (wipe) { const x = keys(t, [0.3, 0.26], [0.62, 0.0], [0.95, 0.24]); s.toward(wipe, (o) => { o.hip[1]! -= 0.04; o.trunk.set([1.12, -0.12, 0]); o.reach(0, x, 0.05, 0.47 + 0.03 * Math.sin(t * 9), [0.9, 0.2, -0.3]); }); drawn(s, old, 6, 1, t < 0.3 ? 1 : t < 0.62 ? 0.26 - (t - 0.3) * 1.6 : -1); }
    drawn(s, picture, i, draws);
  } else { // pokes about in a hole beside it
    const pokes = r === 2 ? spell(t, 0.15, 0.4, 4.2, 4.6) : spell(t, 0.05, 0.2, 1.1, 1.3), a = t * 7.5;
    tip = mid(rest, [hole[0] + 0.035 * Math.sin(a * 0.5), 0.045 * Math.max(0, Math.sin(a)) - 0.02, hole[2] + 0.035 * Math.cos(a * 0.37)], pokes);
    s.reach(0, 0.215, 0.47, 0.17, [0.9, -0.1, -0.5]);
    if (r === 3) { // and there is something
      const grabs = spell(t, 0.95, 1.35, 1.5, 1.95), holds = spell(t, 1.5, 2.0, 4.1, 4.6), what = FINDS[Math.floor(dice(n, seed + 0.4) * 3)]!, wriggles = what === 'play_worm' ? Math.sin(t * 16) : 0;
      s.toward(grabs, (o) => { o.hip[1]! -= 0.04; o.trunk.set([1.14, -0.10, 0]); o.reach(0, hole[0], 0.055, hole[2] - 0.02, [0.9, 0.2, -0.3]); });
      s.toward(holds, (o) => { o.trunk.set([0.24, 0.05, 0]); o.hand(0, 0.075 + 0.006 * wriggles, 0.665 + 0.02 * Math.sin(t * 1.9), 0.365, [0.9, -0.7, 0]); });
      if (t > 1.42 && t < 4.5) { const q = t * 1.6; s.prop(what, 'left', [-0.03, 0.05 * holds + (what === 'play_worm' ? 0 : 0.01), 0.05], { dir: what === 'play_worm' ? [0.35 * wriggles, 1, 0.1] : [0.2, 1, -0.2], edge: what === 'play_worm' ? [1, 0, 0] : [Math.cos(q), 0, Math.sin(q)], size: 1.6 }); }
      s.head.set([0.62 - 0.56 * holds + 0.10 * holds * Math.sin(t * 1.9) - (what === 'play_worm' ? 0.18 * spell(t, 2.0, 2.15, 2.5, 2.8) : 0), 0.12, 0.16 * holds * Math.sin(t * 1.3)]); s.jaw = 0.03 + 0.20 * spell(t, 2.0, 2.2, 2.7, 3.2);
    }
    if (mode !== MODE.digs) drawn(s, picture, 6, 1);
    s.prop('play_hole', 'ground', [hole[0], 0, hole[2]], { edge: [1, 0, 0.3], size: r === 2 && (mode !== MODE.digs || n < 1) ? 0.35 + 0.65 * ramp(t, 0.3, 3.5) : 1, moves: r === 2 });
  }
  if (r !== 3) s.head.set([0.66, Math.atan2(tip[0], tip[2]) * 0.8, 0.06 * Math.sin(u * 6.283)]);
  // the hand goes along with the tip of the stick, but not as far
  const busy = 1 - (r === 3 ? spell(t, 0.95, 1.35, 4.1, 4.6) : 0), at: V3 = [-0.215 + 0.30 * (tip[0] - SHEET[0]), 0.40 + 0.5 * tip[1] + 0.006 * press * Math.sin(t * 23), 0.345 + 0.30 * (tip[2] - SHEET[2])];
  s.trunk[1]! += 0.25 * (tip[0] - SHEET[0]) * busy;
  s.reach(1, ...at, [-0.8, -0.2, -0.5]);
  const H = outside(s, ...s.where(1)), hand: V3 = [s.hip[0]! + H[0], HIPS + s.hip[1]! + H[1], s.hip[2]! + H[2]], dir: V3 = [hand[0] - tip[0], hand[1] - tip[1], hand[2] - tip[2]];
  s.prop('play_twig', 'right', [0, 0, 0], { dir, edge: [1, 0, 0.3], along: Math.hypot(...dir) });
}
/** Keeps low behind something, with a hand in front of the mouth, and now and then a look around the corner. */
function lurk(s: Stance, { u, n, seed, t }: Beat) {
  const side = dice(n, seed) < 0.5 ? 0 : 1, o = out(side as 0 | 1), peeps = spell(u, 0.30, 0.38, 0.62, 0.68), giggles = spell(u, 0.02, 0.1, 0.2, 0.28) + spell(u, 0.72, 0.8, 0.9, 0.98);
  crouch(s, 0.34); s.hip[1]! -= 0.03 - 0.012 * giggles * Math.sin(t * 21); s.gaze = 0; s.head.set([0.10, 0.25 * Math.sin(u * 6.283), 0]);
  s.reach(0, 0.20, 0.46, 0.20, [0.9, -0.1, -0.5]).reach(1, -0.20, 0.46, 0.20, [-0.9, -0.1, -0.5]);
  s.toward(giggles, (q) => { q.hand(0, 0.045, 0.665, 0.275, [0.9, -0.6, 0.1]).hand(1, -0.045, 0.60, 0.285, [-0.9, -0.6, 0.1]); q.head[0] = 0.22; });
  s.toward(peeps, (q) => { q.hip[0]! += o * 0.10; q.hip[1]! += 0.06; q.trunk.set([0.30, o * 0.20, o * -0.30]); q.head.set([-0.02, o * 0.55 * Math.sin(u * 38) * 0.4 + o * 0.25, o * -0.14]); q.reach(0, 0.20 + o * 0.03, 0.47, 0.20, [0.9, -0.1, -0.5]).reach(1, -0.20 + o * 0.03, 0.47, 0.20, [-0.9, -0.1, -0.5]); });
  s.jaw = 0.03 + 0.10 * giggles;
}

// ------------------------------------------------------------------ on the run, and in the wind

/** How large the hoop is, from the middle to the outside. */
const RIM = 0.445;
/** A hoop rolls along on their right, and a stick keeps it going. While they stand there they hold on to it. */
function hoop(s: Stance, { m, t, seed, busy }: Beat) {
  const sways = 0.07 * Math.sin(t * 2.3 + seed * 9) * busy, rocks = Math.sin(t * 1.3 + seed * 5) * (1 - busy), a = m.stride * 0.7 + 0.22 * rocks, c = Math.cos(sways), d = Math.sin(sways), at: V3 = [-0.49 - 0.05 * busy + 0.3 * sways, RIM, 0.13 + 0.49 * busy + 0.10 * rocks];
  const taps = busy * Math.max(0, Math.sin(m.stride * 2)) ** 3, stick = mid([0.12, -0.62, 0.78], [-0.10, -0.42, 0.90], busy);
  s.trunk[0]! += 0.10 * busy; s.trunk[1]! -= 0.10 * busy; s.trunk[2]! += 0.05 * busy; s.head[1]! -= 0.22 * busy + 0.2 * Math.max(0, rocks); s.head[0]! += 0.14 * busy + 0.12 * Math.max(0, rocks); s.jaw = 0.03 + 0.10 * busy;
  s.reach(1, ...mid([-0.47, 2 * RIM + 0.055, 0.12 + 0.10 * rocks], [-0.44, 0.97 - 0.05 * taps, 0.10], busy), [-0.8, -0.3, -0.7]);
  if (busy < 0.5) s.toward(1 - busy * 2, (o) => { o.hand(0, 0.262, 0.125, 0.055, [1, 0.1, -0.35]); o.hip[0] = -0.03; });
  s.prop('play_driver', 'right', [0, 0, 0], { dir: stick, edge: [1, 0, 0], along: 0 });
  s.prop('play_hoop', 'ground', at, { dir: [-d * Math.cos(a), c * Math.cos(a), Math.sin(a)], edge: [c, d, 0], moves: true });
}

/** A kite far up in the wind. How high it is comes along as if it was something in the distance: so many times that. */
const HIGHER = 2.5;
function kite(s: Stance, { since: t, far, seed }: Beat) {
  const up = (far || 3.2) * HIGHER, q = seed * 40, gusts = (v: number) => { const r = v / 11 + seed * 3, n = Math.floor(r); return spell(r - n, 0.30, 0.42, 0.46, 0.66) * (0.5 + 0.5 * dice(n, seed)); }, dips = gusts(t), pulls = Math.max(dips * 0.9, spell((t / 5.3 + seed) % 1, 0.1, 0.16, 0.2, 0.34) * 0.5);
  const where = (v: number): V3 => { const g = gusts(v); return [up * (0.17 * Math.sin(v * 0.47 + q) + 0.06 * Math.sin(v * 1.31 + q) + 0.10 * g * Math.sin(v * 2.2)), 1.5 + up * (0.97 + 0.05 * Math.sin(v * 0.83 + q) + 0.02 * Math.sin(v * 2.3) - 0.27 * g), 1.2 + up * (0.52 + 0.05 * Math.sin(v * 0.61 + q) + 0.05 * g)]; };
  const k = where(t), was = where(t - 0.12), roll = Math.max(-0.9, Math.min(0.9, (k[0] - was[0]) * 1.4)) + 0.10 * Math.sin(t * 3.1), size = 1.3 + 0.55 * Math.min(1, up / 5), dir: V3 = [-Math.sin(roll) * 0.9, Math.cos(roll) * 0.9, -0.44 - 0.1 * Math.sin(t * 1.7)], edge: V3 = [Math.cos(roll), Math.sin(roll), 0];
  // both arms give and take, and now and then it wants all of their weight
  const sways = 0.05 * Math.sin(t * 0.9 + q), pitch = Math.atan2(k[1] - 1.6, k[2]), turn = Math.atan2(k[0], k[2]);
  s.foot(0, { x: 0.15, z: 0.17 - 0.05 * pulls, turn: 0.15 }).foot(1, { x: -0.16, z: -0.15 - 0.08 * pulls, turn: -0.35 });
  s.hip.set([0.3 * sways, -0.035 - 0.10 * pulls, -0.02 - 0.12 * pulls]); s.trunk.set([-0.10 - 0.16 * pulls, 0.5 * turn, 0]); s.twist = 0;
  s.gaze = 0; s.head.set([-0.80 * Math.min(1, pitch), turn, 0.05 * Math.sin(t * 0.7)]); s.jaw = 0.05 + 0.12 * dips;
  const give = 0.03 * Math.sin(t * 2.1);
  s.hand(0, 0.07 + sways * 0.5, 0.60 + give - 0.16 * pulls, 0.37 - 0.13 * pulls, [0.9, -0.7, -0.1]).hand(1, -0.13 + sways * 0.5, 0.33 - give - 0.05 * pulls, 0.30 - 0.05 * pulls, [-0.9, -0.6, -0.4]);
  s.prop('play_reel', 'right', [0, 0, 0.02], { dir: [0, 1, 0.3], edge: [1, 0.1, 0] });
  s.cord('left', k, 1.005 + 0.02 * dips);
  s.prop('play_kite', 'ground', k, { dir, edge, size, moves: true });
  // the tail follows, every part of it a little later than the one before
  const l = Math.hypot(...dir), foot = (v: number): V3 => { const p = where(v); return [p[0] - (dir[0] / l) * 0.84 * size, p[1] - (dir[1] / l) * 0.84 * size, p[2] - (dir[2] / l) * 0.84 * size]; };
  let end = foot(t);
  for (let i = 1; i <= 3; i++) {
    const p = foot(t - i * 0.22), to: V3 = [p[0] + 0.10 * i * size * Math.sin(t * 3.1 - i * 1.5), Math.max(0.16, p[1] - 0.50 * i * size), p[2] + 0.30 * i * size + 0.06 * size * Math.sin(t * 2.5 - i * 1.3)], a: V3 = [to[0] - end[0], to[1] - end[1], to[2] - end[2]];
    s.cord(end, to, 1);
    for (const f of [0.5, 1]) { const q = t * 4 - i * 2 - f * 2; s.prop((['play_bow_red', 'play_bow_yellow', 'play_bow_blue'] as const)[(i * 2 + f * 2) % 3]!, 'ground', mid(end, to, f), { dir: a, edge: [1, 0.5 * Math.sin(q), 0.5 * Math.cos(q)], size, moves: true }); }
    end = to;
  }
}

// ------------------------------------------------------------------ with swords of wood

/** Seconds from one blow to the next, and how far into it they meet. Whoever is told that the other one is this much further away than they are is the second one. */
const CLASH = 1.3, MEETS = 0.84, SECOND = 4;
type Blow = 'high' | 'side' | 'low' | 'press';
/** Who strikes, and how. Then it begins again. */
const BOUT: readonly (readonly [who: 0 | 1, how: Blow])[] = [[0, 'high'], [1, 'high'], [0, 'side'], [1, 'low'], [1, 'side'], [0, 'side'], [0, 'low'], [1, 'press']];
/** What somebody does with the sword in the hand: how they stand, where the hand is, seen from between the feet, and where the blade and its edge point. */
interface Guard { hip: V3; trunk: V3; at: V3; dir: V3; edge: V3; pole?: V3 }
const WARD: Guard = { hip: [0, -0.07, 0], trunk: [0.08, 0.38, 0], at: [-0.17, 1.00, 0.40], dir: [0.10, 0.80, 0.56], edge: [0, -0.56, 0.80] };
const STRIKES: Record<Exclude<Blow, 'press'>, readonly [wind: Guard, hit: Guard]> = {
  high: [{ hip: [-0.02, -0.04, -0.08], trunk: [-0.10, 0.02, 0], at: [-0.33, 1.50, 0.02], dir: [0.10, 0.62, -0.78], edge: [0, 0.78, 0.62] }, { hip: [0.02, -0.10, 0.12], trunk: [0.26, 0.45, 0], at: [-0.08, 1.26, 0.53], dir: [0.07, 0.27, 0.96], edge: [0, -0.96, 0.27] }],
  side: [{ hip: [-0.03, -0.07, -0.06], trunk: [0.02, -0.45, 0.06], at: [-0.52, 1.18, 0.02], dir: [-0.80, 0.42, -0.42], edge: [0.5, 0, -0.9] }, { hip: [0.02, -0.11, 0.12], trunk: [0.16, 0.48, 0], at: [-0.24, 1.08, 0.53], dir: [0.07, 0.06, 0.99], edge: [1, 0, -0.07] }],
  low: [{ hip: [-0.03, -0.16, -0.05], trunk: [0.24, -0.55, 0.10], at: [-0.50, 0.90, 0.10], dir: [-0.85, 0.05, 0.35], edge: [0.4, 0, 0.9] }, { hip: [0.02, -0.27, 0.08], trunk: [0.62, 0.35, 0], at: [-0.16, 0.60, 0.50], dir: [0.06, -0.34, 0.94], edge: [1, 0, -0.06] }],
};
/** After a blow that hits nothing but air the sword swings on. */
const PAST: Guard = { hip: [0.03, -0.22, 0.05], trunk: [0.46, 0.75, 0], at: [0.16, 0.70, 0.42], dir: [0.92, -0.10, 0.36], edge: [0.36, 0, -0.92] };
const PARRIES: Record<Exclude<Blow, 'press'>, Guard> = {
  high: { hip: [0, -0.11, -0.06], trunk: [-0.06, 0.22, 0], at: [-0.33, 1.37, 0.36], dir: [0.97, 0.12, 0.20], edge: [0, 1, 0], pole: [-0.9, 0.2, -0.3] },
  side: { hip: [-0.02, -0.07, -0.05], trunk: [0.02, 0.80, 0], at: [0.08, 0.92, 0.37], dir: [0.20, 0.97, 0.12], edge: [1, -0.2, 0], pole: [-0.5, -0.8, 0] },
  low: { hip: [0, -0.06, -0.05], trunk: [0.10, 0.20, 0], at: [-0.42, 1.26, 0.10], dir: [-0.50, 0.85, 0.10], edge: [0, 0, 1] },
};
const PRESS: Guard = { hip: [0, -0.10, 0.18], trunk: [0.24, 0.42, 0], at: [-0.13, 1.10, 0.55], dir: [0.40, 0.84, 0.28], edge: [0.5, -0.4, 0.7] };
/** Two of them strike and parry in turns. Both begin at the same moment, and both know the order by heart. */
function spar(s: Stance, { since, far, seed }: Beat) {
  const me = far > SECOND - 0.5 ? 1 : 0, e = Math.floor(since / CLASH), t = since - e * CLASH, [who, how] = BOUT[e % BOUT.length]!, mine = who === me, bounce = Math.abs(Math.sin(since * 7.2 + me)) * (1 - spell(t, 0.30, 0.45, 1.0, 1.2));
  let { at, dir, edge } = WARD;
  const go = (k: number, g: Guard) => {
    if (k <= 0) return;
    at = mid(at, g.at, k); dir = mid(dir, g.dir, k); edge = mid(edge, g.edge, k);
    s.toward(k, (o) => { o.hip.set(g.hip); o.trunk.set(g.trunk); o.reach(1, ...g.at, g.pole ?? [-0.7, -0.6, -0.5]); });
  };
  s.foot(0, { x: 0.15, z: -0.17, turn: 0.75 }).foot(1, { x: -0.11, z: 0.15, turn: -0.06 });
  s.hip.set([0, WARD.hip[1] + 0.022 * bounce, 0]); s.trunk.set(WARD.trunk); s.twist = 0; s.reach(1, at[0], at[1] + 0.02 * bounce, at[2], [-0.7, -0.6, -0.5]);
  s.hand(0, 0.43, 0.42 + 0.02 * bounce, -0.17, [0.6, -0.8, 0]);
  s.gaze = 0.7; s.jaw = 0.03;
  const swings = how === 'low' ? 0.58 : 0.65, blow = t < swings ? 0 : t < MEETS ? ((t - swings) / (MEETS - swings)) ** 1.6 : 1, back = ramp(t, 1.02, 1.28), jolt = t > MEETS ? Math.sin((t - MEETS) * 70) * Math.exp(-(t - MEETS) * 16) : 0;
  let lunge = 0, leap = 0;
  if (how === 'press') { // blade against blade, and both of them push
    go(ramp(t, 0.30, 0.56), PRESS);
    const k = spell(t, 0.5, 0.6, 1.04, 1.12), shove = 0.04 * Math.sin(t * 15) * (me ? 1 : -1) * k;
    s.hip[2]! += shove; at = [at[0], at[1] + 0.02 * k * Math.sin(t * 31), at[2] + shove]; s.reach(1, ...at, [-0.7, -0.6, -0.5]);
    s.jaw = 0.03 + 0.2 * k; lunge = spell(t, 0.30, 0.56, 1.04, 1.28);
  } else if (mine) {
    const [wind, hit] = STRIKES[how];
    go(ramp(t, 0.18, 0.54), wind); go(blow, hit); if (how === 'low') go(ramp(t, MEETS, MEETS + 0.16), PAST);
    lunge = spell(t, 0.52, MEETS, 1.0, 1.26); s.jaw = 0.03 + 0.26 * spell(t, 0.56, 0.7, 0.9, 1.1);
  } else {
    go(how === 'low' ? ramp(t, 0.52, 0.74) : ramp(t, 0.50, 0.78), PARRIES[how]);
    if (how === 'low') leap = arc(t, 0.66, 1.08); else { s.hip[2]! -= 0.05 * spell(t, MEETS - 0.02, MEETS + 0.08, 0.98, 1.2); }
  }
  go(back, WARD);
  if (how !== 'low') { at = [at[0], at[1] + 0.02 * jolt, at[2] - 0.02 * jolt]; s.nudge(1, 0, 0.02 * jolt, -0.02 * jolt); }
  s.shift(1, 0, 0.05 * (arc(t, 0.50, MEETS) + arc(t, 1.0, 1.26)) * (lunge > 0 ? 1 : 0), 0.12 * lunge); s.shift(0, 0, 0, 0, 0.45 * lunge);
  if (how === 'low' && !mine) { s.hip[1]! += 0.24 * leap; for (const i of BOTH) s.shift(i, 0, 0.30 * leap, 0, 0.3 * leap); s.loose(); s.jaw = 0.03 + 0.22 * leap; }
  s.head[2]! += 0.05 * Math.sin(since * 2 + seed * 9);
  s.prop('play_sword', 'right', [0, 0, 0], { dir, edge, along: 0 });
}

const snowy = (b: Beat) => b.m.thing === 'snowball';
type Cues = NonNullable<Clip['cues']>;
/** Goes round and round, and unlike most other things equally fast for everybody: two of them are in step that way, and whoever has sent them knows when they are through with it. */
function even(long: number, pose: Clip['pose'], cues: Cues = []): Clip {
  const split = (b: Beat): Beat => { const r = b.since / long, n = Math.floor(r); return { ...b, n, u: r - n }; };
  return {
    pose: (s, b) => pose(s, split(b)),
    cues: cues.map(([at, play]): Cues[number] => { let n = 0; return [(b) => { const q = split(b); n = q.n; return (n + (typeof at === 'number' ? at : at(q))) * long; }, (e) => play({ ...e, n })]; }),
  };
}

export const PLAYS: Partial<Record<Act, Clip>> = {
  throw: {
    bare: true,
    pose(s, b) { if (snowy(b)) pelt(s, b); else pitch(s, b); },
    cues: [
      [(b) => (snowy(b) ? 0.55 : 9e9), (e) => { const at = e.at(0, 0.12, 0.5); e.audio.dig('snow', ...at, 0.3); e.fx.peck(...at, 0, 1, 0, B.SNOW, 5); }],
      ...[1.1, 1.33, 1.55].map((t): Cues[number] => [(b) => (snowy(b) ? t : 9e9), (e) => e.audio.step('snow', ...e.hand(1), 0.2)]),
      [(b) => (snowy(b) ? FLING : GO) - 0.06, (e) => e.audio.play('throw', ...e.hand(1), 0.13, 1.25)],
      [(b) => (snowy(b) && way(b.far) === 2 ? SPLAT + 0.16 : 9e9), (e) => { const at = e.at(0.1, 0.1, e.far + 1.7); e.audio.play('snowHit', ...at, 0.25, 0.9); e.fx.peck(...at, 0, 1, 0, B.SNOW, 9); }],
    ],
  },
  catch: {
    bare: true,
    pose(s, b) { if (snowy(b)) dodge(s, b); else take(s, b); },
    cues: [
      [(b) => (b.far < 0.05 ? 9e9 : snowy(b) ? (way(b.far) === 2 ? 9e9 : SPLAT) : THERE), (e) => {
        if (e.held !== 'snowball') { e.audio.play('smack', ...e.at(0, 1, 0.4), 0.11, 1.35); return; }
        const at = e.at(0, way(e.far) ? 1.58 : 1.15, 0.2);
        e.audio.play('snowHit', ...at, 0.4, 1.05); e.fx.peck(...at, e.ahead[0], 0.3, e.ahead[1], B.SNOW, 14);
      }],
      [(b) => (!snowy(b) && b.far >= 0.05 && way(b.far) === 2 ? THERE + 0.46 : 9e9), (e) => e.audio.play('smack', ...e.at(0, 1, 0.4), 0.10, 1.45)],
    ],
  },
  // over the squares and back again. They stay where they are
  hop: even(COURSE, hopscotch, [
    [1.02 / COURSE, (e) => { if (e.n || e.far >= 0.5) e.audio.dig('stone', ...e.at(0, 0, 1.2), 0.10); }],
    ...ROWS.map((_, i): Cues[number] => [(CHALKED + CHALKS * (i + 0.30)) / COURSE, (e) => { if (!e.n && e.far < 0.5) e.audio.play('brush', ...e.at(0, 0, rowAt(i)), 0.10, 1.3); }]),
    ...COURSES[0]![0]!.stops.slice(1).map((_, i): Cues[number] => [({ n, seed, far }) => { const o = courseOf(n, seed, far).stops[i + 1]; return o ? (o.at + o.long * 0.82) / COURSE : 0.999; }, (e) => { const o = courseOf(e.n, e.seed, e.far).stops[i + 1]; if (o) tread(e, o.long > HOP ? 0.16 : 0.11, o.z); }]),
  ]),
  skip: even(SWING * TURNS, rope, [
    ...Array.from({ length: 11 }, (_, i) => i + 1).flatMap((i): Cues => [
      [(under(i) - 0.10) / TURNS, (e) => e.audio.play('throw', ...e.at(0, 0.1, 0.2), 0.05, 1.7 + 0.06 * (i % 3))],
      [(under(i) + 0.33) / TURNS, (e) => tread(e, 0.08)],
    ]),
    [12.95 / TURNS, (e) => { e.audio.play('rope', ...e.at(0, 0.1, 0.2), 0.14, 1.3); tread(e, 0.12); }], [14.84 / TURNS, (e) => tread(e, 0.07)],
  ]),
  count: even(6.4, count),
  whirl: even(GIDDY, whirl, [[0.32, (e) => e.audio.play('throw', ...e.at(0, 0.9, 0), 0.05, 0.7)], [0.62, (e) => { if (e.n % 3 === 2) { e.audio.play('thud', ...e.at(0, 0.1, -0.2), 0.12, 1.3); e.fx.dust(...e.at(0, 0.02, -0.2), e.voxel(0, -0.2, -0.2), 4); } else tread(e, 0.09); }]]),
  dibble: even(POKE, dibble, [0.14, 0.31, 0.48, 0.65, 0.80].map((at, i): Cues[number] => [at, (e) => {
    const mode = Math.round(e.far), r = mode === MODE.digs ? 2 + (e.n % 2) : e.n % ACT;
    if (mode === MODE.hides || (r === 3 && i)) return;
    const v = e.voxel(0, -0.2, 0.5), spot = e.at(r < 2 ? 0 : 0.13, 0.02, r < 2 ? 0.6 : 0.5), { sound } = B.BLOCKS[v & 255] ?? B.BLOCKS[B.DIRT]!;
    e.audio.step(sound, ...spot, r < 2 ? 0.07 : 0.14); e.fx.peck(...spot, 0, 1, 0, v || B.DIRT, r < 2 ? 1 : 4);
  }])),
  hoop: {
    pose: hoop,
    cues: [[({ since, m }) => (m.gait > 0.3 ? 0.3 + 0.47 * Math.max(0, Math.floor((since - 0.3) / 0.47)) : 9e9), (e) => e.audio.step('wood', ...e.at(-0.5, 0.8, 0.5), 0.10)]],
  },
  spar: {
    pose: spar,
    cues: [
      [({ since, far }) => { const e = Math.max(0, Math.floor((since - MEETS) / CLASH)); return far > SECOND - 0.5 || BOUT[e % BOUT.length]![1] === 'low' ? 9e9 : MEETS + CLASH * e; }, (e) => e.audio.dig('wood', ...e.at(0, 1.3, 0.75), 0.30)], // it is enough to hear it from one of them
      [({ since }) => 0.60 + CLASH * Math.max(0, Math.floor((since - 0.60) / CLASH)), (e) => { if (e.far <= SECOND - 0.5) e.audio.play('throw', ...e.at(0, 1.2, 0.5), 0.07, 1.5); }],
    ],
  },
  kite: { pose: kite, cues: [[({ since }) => 2 + 3.7 * Math.max(0, Math.floor((since - 2) / 3.7)), (e) => e.audio.play('cloth', ...e.at(0, 6, 4), 0.10, 0.9)]] },
};
