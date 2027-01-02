import { TAU, clamp, lerp } from '../../core/math.ts';
import { ASTRIDE, EDGE, FAR, type Act } from '../acts.ts';
import { shows, type Deed } from '../fade.ts';
import type { Motion, Set, V3 } from '../flesh.ts';
import { CLIPS, type Beat, type Clip } from './clips.ts';
import type { Kin } from './kin.ts';
import { HIPS, Stance, graspOf, type Shape } from './stance.ts';
import { arc, dice, keys, mid, ramp, soft, spell } from './timing.ts';

/*
 * How people stand, walk, run, sit and sleep, how they carry things and what they do with their hands while they talk or have nothing to do. Whatever
 * they are at besides comes on top of that, see clips.ts.
 */

/** Metres that two steps cover at this share of their full speed. */
export const strideOf = (gait: number) => (gait < 0.44 ? 1.34 * Math.sqrt(Math.max(gait, 0.08) / 0.44) : lerp(1.34, 2.09, clamp((gait - 0.6) / 0.4, 0, 1)));
/** Under the spell of the moon, or with a whole shop on the back. */
export type Manner = 'ill' | 'laden' | null;

const now = new Stance(), then = new Stance(), plain = new Stance(), free = new Stance(), beat: Beat = { m: null!, t: 0, since: 0, u: 0, n: 0, seed: 0, sit: 0, busy: 0, far: 0, level: 0 };
const BOTH = [0, 1] as const, out = (i: number) => (i ? -1 : 1);

export function pose(k: Kin, m: Motion, set: Set, look: Shape, manner: Manner = null): void {
  const s = now.clear(), { sit, time: t, seed, deeds } = m, act = m.act ?? 'none', busy = clamp(m.gait * 5, 0, 1) * (1 - soft(sit)), go = (m.idle === undefined ? busy : 1 - soft(m.idle)) * (1 - soft(sit)), into = deeds ? shows(deeds, 'none', soft) : act === 'none' ? 0 : soft(m.into ?? 1);
  const ill = manner === 'ill', full = ill ? 0 : m.grips ? shows(m.grips, null, soft) : m.held && m.thing ? 1 : 0; // how much they have to do, and how much they have in their hands
  upright(s, m, busy, manner, look.gown);
  if (ill) spellbound(s, m, busy); else {
    const idle = (m.idle === undefined ? 1 - busy : soft(m.idle)) * (1 - into) * (1 - clamp(sit * 2, 0, 1)) * (1 - clamp(m.aloft, 0, 1)) * (1 - m.beg) * (1 - m.ire) * (1 - full) * (1 - spell(m.strike, 0, 0.15, 0.85, 1));
    if (idle > 0.01) (manner === 'laden' ? burdened : loiter)(s, t, seed, idle);
  }
  if (sit > 0.001) s.blend(seated(then.copy(s), m, into), soft(sit));
  if (full > 0) grasp(s, m, busy);
  if (into > 0) { // from what they did before to what they do now
    plain.copy(s);
    if (deeds) for (const d of deeds) s.blend(doing(d.it, during(m, d), d.since, go), soft(d.into)); else s.blend(doing(act, m, m.since ?? 0, go), soft(m.into ?? 1));
  }
  if (m.strike > 0 && into < 1) lunge(s, m.strike, !!m.held, 1 - into);
  if (!ill) {
    if (m.beg > 0.01) talk(s, t, seed, m.beg * (1 - busy) * (1 - into * 0.6), 1 - Math.max(full, into));
    if (m.ire > 0.01) for (const i of BOTH) fright(s, i, t, m.ire, i ? full : 0);
  }
  if (m.graze > 0.001) s.blend(asleep(then.clear(), m), soft(m.graze));
  s.settle(k, m, set, look);
}
/** How somebody looks who has been doing that for so many seconds, as long as they do nothing else. */
function doing(act: Act, m: Motion, since: number, busy: number): Stance {
  const clip = CLIPS[act];
  then.copy(plain);
  if (!clip) return then;
  frame(beat, m, clip, busy, since);
  then.bare = !!clip.bare;
  clip.pose(then, beat);
  return then;
}
/** What somebody is like for one of the things they do, no matter what they have put away or whether they have got up in the meantime. */
export const during = (m: Motion, d: Deed): Motion => { const sit = d.sits ? 1 : 0, swell = d.far / FAR; return m.act === d.it && m.thing === d.thing && m.sit === sit && m.swell === swell && m.level === d.level ? m : { ...m, act: d.it, thing: d.thing, held: !!d.thing, sit, swell, level: d.level }; };
/** How far somebody has got with what they are doing. Everybody is a little faster or slower at whatever goes round and round than the others, unless they keep in step. */
export function frame(b: Beat, m: Motion, { round = 0, clock }: Clip, busy: number, at: number, time = m.time): Beat {
  const since = round && !clock ? at * (0.94 + 0.12 * dice(1, m.seed)) : at, r = round ? (clock ? time - m.seed * 100 : since) / round : 0; // every creature is a hundred times its seed ahead, see Mob.motion
  b.m = m; b.t = clock ? time - m.seed * 100 : time; b.since = since; b.n = Math.floor(r); b.u = r - b.n; b.seed = m.seed; b.sit = m.sit; b.busy = busy; b.far = m.swell * FAR; b.level = m.level ?? 0;
  return b;
}

// ------------------------------------------------------------------ on their feet

/** Standing, walking and running. A foot that carries them goes back as fast as they get ahead, so that it stays where it is on the ground. */
function upright(s: Stance, m: Motion, busy: number, manner: Manner, gown: boolean) {
  const { time: t, seed, stride: p } = m, up = clamp(m.aloft, 0, 1), go = busy * (1 - up), run = clamp((m.gait - 0.6) / 0.4, 0, 1), c = Math.cos(p), still = (1 - busy) * (1 - up);
  const over = clamp(Math.sin(t * 0.37 + seed * 40) * 2.4, -1, 1) * still, duty = lerp(0.54, 0.35, run), far = (strideOf(m.gait) * duty) / 2, turns = clamp(Math.abs(m.veer) / 2.5, 0, 1) * still, drag = manner === 'ill' ? 0.5 : 1;
  for (const i of BOTH) {
    const o = out(i), q = p / TAU + i / 2, at = q - Math.floor(q), rests = Math.max(0, -over * o);
    let y = 0, z: number, pitch: number;
    if (at < duty) { const u = at / duty; z = far * (1 - 2 * u); pitch = -0.35 * (1 - ramp(u, 0, 0.16)) + 0.7 * ramp(u, 0.58, 1.02); }
    else { const u = (at - duty) / (1 - duty); z = far * (2 * soft(u) - 1); y = (0.05 + (gown ? 0.02 : 0.17) * run) * Math.sin(Math.PI * u) * drag; pitch = lerp(0.7, -0.35, soft(u)) + (gown ? 0 : 0.5) * run * Math.sin(Math.PI * u); } // in a gown nobody lifts their knees as high
    s.foot(i, { x: o * lerp(0.108, 0.078, go), y: y * go + turns * 0.05 * Math.max(0, Math.sin(t * 11 + i * Math.PI)) + up * (i ? 0.20 : 0.09), z: lerp(o * 0.015 + 0.035 * rests, z, go) + up * (i ? -0.08 : 0.10), pitch: pitch * go * drag + up * 0.45, turn: o * lerp(0.12 + 0.10 * rests, 0.05, go), firm: 1 - up });
    const swing = -o * c * (0.42 + 0.35 * run) * go;
    s.arm(i, swing + 0.12 * run * go + 0.02 * Math.sin(t * 0.9 + i * 2 + seed * 9) * still + 0.15 * up, 0.085 + 0.04 * run * go + 0.55 * up, 0.24 + 0.10 * go + 1.15 * run * go + 0.5 * Math.max(0, swing) + 0.4 * up, 0.2 * run * go);
  }
  s.hip[0] = 0.022 * Math.sin(p) * go + 0.022 * over;
  s.hip[1] = -0.004 - (0.020 + 0.020 * run) * go + 0.035 * run * go * Math.cos(2 * p - 1.7 * Math.PI) - 0.004 * Math.abs(over);
  s.twist = -0.22 * c * go;
  s.trunk[0] = (0.04 + 0.14 * run) * go + (manner === 'laden' ? 0.12 : 0); s.trunk[1] = 0.11 * c * go; s.trunk[2] = 0.02 * Math.sin(p) * go - 0.03 * over;
  s.jaw = 0.02;
}
/** Under such a load they hold on to its straps and bend forward. */
function burdened(s: Stance, t: number, seed: number, k: number) {
  then.copy(s);
  for (const i of BOTH) then.hand(i, out(i) * 0.165, 0.40 + 0.01 * Math.sin(t * 1.7 + seed * 6), 0.205, [out(i) * 0.8, -1, -0.1]);
  s.blend(then, k * spell((t / 14 + seed * 5) % 1, 0, 0.06, 0.66, 0.72));
}
/** Arms out towards the moon, and a tilt of the head. */
function spellbound(s: Stance, m: Motion, busy: number) {
  const { time: t, seed, ire } = m, up = 0.25 + 0.75 * ire, sway = Math.sin(t * 1.2 + seed * 7), v = m.strike > 0 ? keys(m.strike, [0, 0], [0.38, 1], [0.5, -0.8], [1, 0]) : 0;
  s.trunk[0] += 0.08 - 0.10 * Math.max(0, v) + 0.20 * Math.max(0, -v); s.trunk[2] += 0.05 + 0.04 * Math.sin(m.stride) * busy;
  s.head.set([-0.10, 0, 0.20 + sway * 0.05]);
  s.jaw = 0.10 + 0.08 * sway + 0.3 * Math.max(0, v);
  for (const i of BOTH) s.arm(i, 1.30 * up - 0.10 * sway * out(i) + 0.75 * Math.max(0, v) - 0.45 * Math.max(0, -v), 0.05, 0.25 + 0.12 * out(i) * sway, 0.08);
}

/** What hands do that have nothing to do: every now and then something else, and mostly nothing. */
function loiter(s: Stance, t: number, seed: number, k: number) {
  const slot = t / 9 + seed * 17, n = Math.floor(slot), u = slot - n, w = k * spell(u, 0.05, 0.13, 0.66, 0.76), which = Math.floor(dice(n, seed) * 18);
  if (w < 0.005 || which > 9) return;
  const o = then.copy(s);
  switch (which) {
    case 0: case 1: for (const i of BOTH) o.hand(i, out(i) * 0.262, 0.125, 0.055, [out(i), 0.1, -0.35]); o.trunk[0] -= 0.03; break; // on the hips
    case 2: case 3: folded(o); if (which === 3) o.shift(1, 0, 0, 0.03, -0.24 * Math.max(0, Math.sin(t * 9)) * spell(u, 0.2, 0.25, 0.5, 0.55)); break; // folded, one of them with a foot that taps
    case 4: o.hand(1, -0.165 + 0.02 * Math.sin(t * 13), 0.83 + 0.012 * Math.cos(t * 13), 0.09, [-1, 0.2, 0.1]); o.head.set([0.10, 0.1, 0.16]); break; // scratches the head
    case 5: { const x = keys(u, [0.2, 0.02], [0.45, -0.17]); o.hand(1, x, 0.80, 0.245, [-1, 0.25, 0.2]); o.head[0] = 0.12; o.trunk[0] += 0.05; break; } // wipes the forehead
    case 6: o.hand(1, -0.13, 0.845, 0.235, [-1, 0.2, 0.2]); o.head.set([-0.32, 0.35 * Math.sin(u * 7), 0]); o.gaze = 0.3; o.trunk[0] -= 0.05; break; // looks up at the sky
    case 7: for (const i of BOTH) o.hand(i, out(i) * 0.055, 0.10 + i * 0.03, -0.195, [out(i), -0.3, -0.5]); o.trunk[0] -= 0.04; break; // behind the back
    case 8: for (const i of BOTH) o.hand(i, out(i) * 0.058, 0.235 + 0.012 * out(i) * Math.sin(t * 9), 0.275 + 0.03 * out(i) * Math.sin(t * 9), [out(i) * 0.9, -0.7, -0.3]); o.trunk[0] += 0.05; break; // rubs them
    case 9: o.head.set([0.02, 0.75 * Math.sin(u * 9.5), 0]); o.gaze = 0.2; break; // looks around
  }
  s.blend(o, w);
}
/** Both arms in front of the chest. */
export const folded = (s: Stance) => s.hand(0, -0.105, 0.285, 0.235, [0.75, -0.75, 0.35]).hand(1, 0.120, 0.335, 0.215, [-0.75, -0.55, 0.35]);

/** They talk with their hands as well: every other moment another gesture, and the mouth moves. */
function talk(s: Stance, t: number, seed: number, k: number, free: number) {
  const slot = t / 1.7 + seed * 7, n = Math.floor(slot), u = slot - n, w = k * free * spell(u, 0, 0.25, 0.74, 1), chat = Math.sin(t * 7.3 + seed * 9) * Math.max(0, Math.sin(t * 1.3 + seed * 4)), which = Math.floor(dice(n, seed) * 9), o = then.copy(s);
  s.jaw += 0.22 * Math.max(0, chat) * k;
  s.head[0] += 0.05 * chat * k; s.head[2] += 0.09 * Math.sin(t * 1.1 + seed * 5) * k;
  if (w < 0.005) return;
  const both = (f: (i: 0 | 1, o: number) => void) => { for (const i of BOTH) f(i, out(i)); }, one = (dice(n, seed + 0.3) < 0.7 ? 1 : 0) as 0 | 1, q = out(one);
  switch (which) {
    case 0: case 1: o.hand(one, q * 0.24, 0.235 + 0.02 * chat, 0.345, [q * 0.5, -1, -0.4]); o.trunk[1] -= q * 0.06; break; // an open hand
    case 2: both((i, q) => o.hand(i, q * (0.22 + 0.05 * arc(u, 0.2, 0.9)), 0.225 + 0.02 * chat, 0.325, [q * 0.6, -1, -0.4])); break; // two of them
    case 3: o.hand(one, q * 0.225, 0.52 + 0.025 * Math.sin(t * 11), 0.27, [q * 0.5, -1, 0]); o.head[0] -= 0.05; break; // a finger in the air
    case 4: o.hand(one, q * 0.04, 0.345, 0.205, [q * 0.9, -0.7, 0.1]); o.head[0] += 0.06; break; // on the heart
    case 5: both((i, q) => o.hand(i, q * 0.40, 0.285, 0.20, [q * 0.3, -1, -0.5])); o.head[2] += 0.16; break; // who knows
    case 6: o.hand(one, q * 0.13, 0.27 + 0.05 * Math.sin(t * 10), 0.36, [q * 0.6, -1, -0.3]); o.head[0] += 0.04 * Math.sin(t * 10); break; // one thing after the other
    default: return;
  }
  s.blend(o, w);
}
/** Arms up and waving. */
function fright(s: Stance, i: 0 | 1, t: number, k: number, full: number) {
  then.copy(s);
  then.arm(i, lerp(2.55, 1.3, full), 0.30 + 0.10 * Math.sin(t * 11 + i * 2), 0.45 + 0.35 * Math.sin(t * 11 + i));
  then.jaw = 0.35 * Math.max(0, Math.sin(t * 9)); then.trunk[0] = s.trunk[0]! + 0.04;
  s.blend(then, k);
}
/** Up with the right arm, and down with it in front of them. The back goes along. */
function lunge(s: Stance, v: number, armed: boolean, k: number) {
  const lift = spell(v, 0, 0.36, 0.38, 0.50), blow = spell(v, 0.40, 0.50, 0.62, 1), o = then.copy(s);
  o.hand(1, ...mid([-0.33, 0.66, -0.02], [-0.12, 0.17, 0.43], blow / (lift + blow || 1)), [-0.7, -0.5, -0.5]);
  if (armed) o.hold(...mid2([[-0.1, 0.75, -0.65], [0, 0.65, 0.75]], [[0.05, -0.30, 0.95], [0, -0.95, -0.30]], blow / (lift + blow || 1)));
  o.trunk[0]! += 0.28 * blow - 0.07 * lift; o.trunk[1]! += 0.20 * blow - 0.28 * lift; o.hip[1]! -= 0.035 * blow;
  s.blend(o, Math.min(1, lift + blow) * k);
}
const mid2 = (a: [V3, V3], b: [V3, V3], t: number): [V3, V3] => [mid(a[0], b[0], t), mid(a[1], b[1], t)];

/** The hands go over from what they had in them to what they have in them now. */
function grasp(s: Stance, { grips, thing, stride, sit }: Motion, busy: number) {
  const c = Math.cos(stride);
  if (!grips || (grips.length === 1 && grips[0]!.into > 0.999)) { const key = grips ? grips[0]!.it : thing; if (key) bring(s, key, busy, c, sit); return; }
  free.copy(s);
  for (const g of grips) { then.copy(free); if (g.it) bring(then, g.it, busy, c, sit); s.blend(then, soft(g.into)); }
}
/** How they carry a thing that they do nothing with at the moment. */
function bring(s: Stance, key: string, busy: number, c: number, sit: number) {
  const { way, size } = graspOf(key), sway = c * 0.05 * busy;
  switch (way) {
    case 'shoulder': // its head behind the shoulder, and the hand that has it in front of the chest
      s.hand(1, -0.235, 0.335 + 0.01 * c * busy, 0.285, [-0.5, -1, -0.1]).hold([-0.20, 0.60 + 0.02 * c * busy, -0.77], [0.12, -0.80, -0.60]);
      if (sit > 0.3) s.hand(1, -0.30, 0.36, 0.30, [-0.6, -1, -0.2]).hold([-0.05, 1, -0.06], [0, 0, 1]);
      break;
    case 'side': s.arm(1, 0.10 + c * 0.25 * busy, 0.13, 0.42).hold([0.02, -0.42, 0.90], [0, -0.90, -0.42]); break;
    case 'hang': s.arm(1, 0.04 + c * 0.14 * busy, 0.05 + size * 0.42, 0.10).hold([0.05 * Math.sin(c * 1.5) * busy, 1, -0.10 * c * busy], [0, 0, 1]); break;
    case 'both': { const w = size * 0.5 + 0.045; for (const i of BOTH) s.hand(i, out(i) * w, 0.165 + 0.01 * c * busy, 0.315, [out(i) * 0.8, -0.8, -0.4]); s.hold([0, 1, 0], [1, 0, 0], [w, 0.03, 0.05]); s.trunk[0]! -= 0.05; break; }
    case 'bunch': s.hand(1, -0.185, 0.265 + sway, 0.315, [-0.5, -1, -0.3]).hold([0.06, 0.95, 0.25], [0, 0, 1]); break;
    default: s.hand(1, -0.165, 0.245 + sway, 0.325, [-0.5, -1, -0.3]).hold([0.02, 1, 0.10], [0.97, 0, 0.25]);
  }
}

// ------------------------------------------------------------------ sitting

/** How high the hips are above what they sit on. */
export const SEAT = 0.118;
/** One leg of somebody who sits up here: the knee over the edge, and the foot on the ground if it gets there, or swinging if it does not. */
export function dangle(s: Stance, i: 0 | 1, t: number, seed: number, floor: number, wild = 1) {
  const o = out(i), y = HIPS + s.hip[1]!, z = s.hip[2]!, x = o * 0.125;
  if (y - floor < 0.615) { s.foot(i, { x, y: floor, z: z + 0.285 + 0.02 * o, pitch: 0.70, turn: o * 0.10, knee: [o * 0.1, 1, 0.7], firm: 0 }); return; }
  const lively = soft(Math.sin(t * 0.31 + seed * 30) * 2) * wild, a = -0.04 + 0.05 * Math.sin(t * 0.8 + i * 2 + seed * 9) + 0.30 * lively * Math.sin(t * 4.2 + i * Math.PI), slope = 0.30 + 0.05 * o * lively * Math.sin(t * 4.2);
  s.hang(i, x, y - 0.38 * Math.sin(slope) - 0.30 * Math.cos(a), z + 0.38 * Math.cos(slope) + 0.30 * Math.sin(a), 0.35 + 0.2 * Math.sin(a), o * 0.12, [o * 0.1, 1, 0.9]);
}
/** On the ground, on a chair, on an edge or on the back of something. */
function seated(s: Stance, m: Motion, awake: number): Stance {
  const { time: t, seed, seat = 0 } = m, deep = Math.sin(t * 1.15 + seed * 6);
  s.twist = 0; s.trunk.fill(0); s.hip.fill(0);
  if (seat === ASTRIDE) {
    s.hip[1] = 0.12 - HIPS;
    for (const i of BOTH) { const o = out(i); s.hang(i, o * 0.435, -0.265, 0.30, 0.05, o * 0.30, [o * 1.4, 0.35, 1.6]); s.arm(i, 0.85, 0.12, 0.48, 0.1); }
    return s;
  }
  if (seat > 0) {
    const y = seat === EDGE ? SEAT : seat + SEAT;
    s.hip[1] = y - HIPS; s.hip[2] = seat === EDGE ? 0 : 0.06;
    for (const i of BOTH) { const o = out(i); dangle(s, i, t, seed, seat === EDGE ? -9 : 0); s.reach(i, o * 0.155, y + 0.135, s.hip[2]! + 0.215, [o * 0.9, -0.3, -0.7]); }
    s.trunk[0] = 0.03 + 0.008 * deep;
    return s;
  }
  s.hip[1] = 0.095 - HIPS; s.hip[2] = -0.01;
  const way = dice(3, seed);
  if (awake < 1) hugging(s, t, seed, way, deep);
  return s.toward(awake, (s) => { // on the ground, and wide awake
    s.gaze = 1; s.jaw = 0; s.head.fill(0); s.trunk.set([-0.10 + 0.008 * deep, 0, 0]);
    for (const i of BOTH) { const o = out(i); s.foot(i, { x: o * 0.15, z: 0.40 + 0.03 * o * (way - 0.5), turn: o * 0.14, knee: [o * 0.35, 1, 0.1], firm: 0 }).reach(i, o * 0.175, 0.46, 0.27, [o, -0.4, -0.3]); }
  });
}
/** With the knees drawn up, and asleep: that is how they spend the night when there is no bed. */
function hugging(s: Stance, t: number, seed: number, way: number, deep: number) {
  for (const i of BOTH) { const o = out(i); s.foot(i, { x: o * 0.125, z: 0.385 + 0.02 * o * (way - 0.5), turn: o * 0.10, knee: [o * 0.22, 1, 0.1], firm: 0 }); }
  s.gaze = 0;
  if (way < 0.42) { // arms around the knees, and the head sinks onto them
    s.trunk[0] = 0.27 + 0.015 * deep;
    s.reach(0, 0.035, 0.245, 0.430, [0.9, -0.5, 0.1]).reach(1, -0.055, 0.285, 0.425, [-0.9, -0.5, 0.1]);
    s.head.set([0.52 + 0.03 * deep, 0.10 * out(way < 0.2 ? 0 : 1), 0.06]);
  } else if (way < 0.74) { // the arms on the knees, one hand over the other, and the head on top
    s.trunk[0] = 0.31 + 0.015 * deep;
    s.reach(0, -0.085, 0.525, 0.330, [1, -0.3, 0.1]).reach(1, 0.095, 0.560, 0.340, [-1, -0.3, 0.1]);
    s.head.set([0.62 + 0.02 * deep, 0.20 * out(way < 0.58 ? 0 : 1), 0.05]);
  } else { // the forearms across the knees with hands that hang down, and the chin on the chest
    s.trunk[0] = 0.20 + 0.015 * deep;
    for (const i of BOTH) { const o = out(i); s.reach(i, o * 0.105, 0.435, 0.445, [o, -0.35, -0.2]); }
    s.head.set([0.46 + 0.04 * deep, 0.12 * Math.sin(t * 0.3 + seed * 9), 0.14 * out(way < 0.87 ? 0 : 1)]);
  }
  s.jaw = 0.03 + 0.03 * Math.max(0, deep);
}

// ------------------------------------------------------------------ in bed

/** With the feet where they got in: on the back, or turned to one side with the knees drawn up. */
function asleep(s: Stance, m: Motion): Stance {
  const { time: t, seed } = m, deep = Math.sin(t * 1.15 + seed * 6), way = dice(5, seed), to = dice(6, seed) < 0.5 ? 1 : -1;
  s.lie = 1; s.gaze = 0; s.jaw = 0.03 + 0.04 * Math.max(0, deep);
  s.hip[2] = 0.010 * deep;
  if (way < 0.62) {
    for (const i of BOTH) s.foot(i, { x: out(i) * (0.10 + 0.02 * way), y: 0.01, z: 0, turn: out(i) * 0.25, firm: 0 });
    if (way < 0.40) s.hand(0, 0.035, 0.175, 0.205 + 0.008 * deep, [0.9, -0.5, -0.3]).hand(1, -0.045, 0.215, 0.215 + 0.008 * deep, [-0.9, -0.5, -0.3]); // hands on the belly
    else { s.arm(0, 0.10, 0.12, 0.35).hand(1, -0.02, 0.30, 0.20 + 0.008 * deep, [-0.9, -0.5, -0.3]); s.foot(1, { x: -0.13, y: 0.17, z: 0.02, turn: -0.2, knee: [-0.35, 0.3, 1], firm: 0 }); } // one on the heart, and a knee up
    s.head.set([0.16, 0.45 * to * dice(7, seed), 0]);
    return s;
  }
  s.roll = 1.15 * to;
  const low = to > 0 ? 0 : 1, high = (1 - low) as 0 | 1, l = out(low), h = out(high); // the left side is down when they have turned to the left
  for (const [i, a, b] of [[low, 0.38, 0.80], [high, 0.62, 1.20]] as const) s.hang(i, out(i) * 0.085, HIPS - 0.38 * Math.cos(a) - 0.30 * Math.cos(a - b), 0.38 * Math.sin(a) + 0.30 * Math.sin(a - b), 0.3, 0, [0, 0, 1]);
  s.hand(low as 0 | 1, l * 0.10, 0.60, 0.250, [l * 0.2, -1, 0.35]).hand(high, h * 0.02, 0.36, 0.295 + 0.006 * deep, [h * 0.5, -0.8, 0.5]);
  s.trunk[0] = 0.10; s.head.set([0.14, 0, -l * 0.14]);
  return s;
}
