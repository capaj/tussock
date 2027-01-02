import { clamp } from '../../../core/math.ts';
import * as B from '../../../world/blocks.ts';
import type { Act } from '../../acts.ts';
import type { V3 } from '../../flesh.ts';
import type { Beat, Clip, Scene } from '../clips.ts';
import { HIPS, type Stance } from '../stance.ts';
import { arc, dice, keys, mid, path, ramp, spell } from '../timing.ts';
import { crouch, kneel } from './woods.ts';

/*
 * With the animals. Whoever strokes or brushes one stands beside it and looks at its flank: `far` is how high its back is, in metres, and 4 more when
 * its head is to their right and not to their left. Places are said as if it was to their left, and the other way round everything is mirrored: there is a
 * hand on the side of the tail that does the work, and one on the side of the head.
 */
const RIGHT = 4;
const backOf = (far: number): [high: number, q: 1 | -1] => { const q = far >= RIGHT ? -1 : 1, high = q < 0 ? far - RIGHT : far; return [high ? clamp(high, 0.36, 1.85) : 0.42, q]; };
/** How far ahead the flank of one is that is as tall as they are: nobody gets as close to a camel as to a horse. */
const wall = (high: number) => 0.58 + 0.08 * ramp(high, 1.64, 1.76);
type Reach = (at: V3, pole?: V3) => void;
/** The hand that works, and the one on the side of the head. */
function pair(s: Stance, q: 1 | -1): [work: Reach, help: Reach] {
  const to = (i: 0 | 1, out: number): Reach => ([x, y, z], [a, b, c] = [out * 0.6, -0.6, -0.5]) => { s.reach(i, q * x, y, z, [q * a, b, c]); };
  return [to(q > 0 ? 1 : 0, -1), to(q > 0 ? 0 : 1, 1)];
}
/** On both knees. */
function knees(s: Stance, lean: number) {
  s.hip.set([0, 0.475 - HIPS, -0.04]); s.twist = 0; s.trunk.set([lean, 0, 0]);
  for (const i of [0, 1] as const) { const o = i ? -1 : 1; s.hang(i, o * 0.125, 0.115, -0.32, 1.25, o * 0.06, [o * 0.25, -0.2, 1]); }
}
/** One stroke between two moments: how far along it is, 0..1, and how high above the coat on its way back. */
const stroke = (u: number, a: number, b: number): [along: number, lift: number] => { const d = b - a; return [ramp(u, a + d * 0.08, a + d * 0.72) * (1 - ramp(u, b - d * 0.20, b)), 0.05 * (1 - spell(u, a, a + d * 0.12, a + d * 0.66, a + d * 0.78)) + 0.05 * arc(u, b - d * 0.26, b)]; };

/** What they do in the second half of a round: 0 one more stroke, 1 behind the ears, 2 a few pats, 3 they tell it something. */
const petting = (n: number, seed: number) => (n ? (n + Math.floor(seed * 4)) % 4 : 0);
/** When the hand comes down on it for a pat, and how long it takes from one to the next. */
const PAT = 0.095, PATS = [0.67, 0.67 + PAT, 0.67 + PAT * 2];
/** The same for whoever has a brush: 0 once more further down, 1 knocks it clean, 2 praises the animal; and when the brush hits the other hand. */
const brushing = (n: number, seed: number) => [0, 0, 1, 0, 2][(n + Math.floor(seed * 5)) % 5]!;
const KNOCK = 0.085, KNOCKS = [0.67, 0.67 + KNOCK, 0.67 + KNOCK * 2];
/** Seconds it takes until both hands have pulled once. */
const MILK = 1.3;
/** Every so many handfuls of grain they call the animals instead. And when one of them takes a bite, in two rounds that belong together. */
const CALLS = 5, BITES = [0.27, 0.38, 0.49, 0.60];
/** How they drive somebody away: 0 both arms, 1 clapping, 2 with one arm that shows the way; and when the hands meet. */
const driving = (n: number, seed: number) => [0, 0, 1, 0, 2, 0][(n + Math.floor(seed * 6)) % 6]!;
const CLAPS = [0.30, 0.50, 0.70];

export const BEASTS: Partial<Record<Act, Clip>> = {
  // along the back from the neck to the tail, and then once more, or behind the ears, or a few pats, or a word with it
  pet: {
    round: 3.6,
    pose(s, { far, u, n, t, seed }) {
      const [high, q] = backOf(far), small = high < 0.6, low = !small && high < 1, mild = !small && !low && high < 1.35, kind = petting(n, seed), S = wall(high), more = ramp(high, 1.64, 1.76), squat = small && seed < 0.5;
      const [v, lift] = stroke(u < 0.5 ? u : u - 0.5, 0, 0.5), w = kind ? spell(u, 0.50, 0.59, 0.90, 0.995) : 0;
      if (squat) crouch(s, 0.72); else if (small) kneel(s, 0.78); else if (low) knees(s, 0.56); else { s.foot(0, { x: 0.17, z: q * 0.06, turn: 0.20 }).foot(1, { x: -0.17, z: q * -0.06, turn: -0.20 }); s.hip.set([0, mild ? -0.05 : -0.02, mild ? -0.03 : 0]); s.trunk.set([mild ? 0.34 : 0.30 + 0.12 * more, 0, 0]); }
      // a place on its coat, so many metres towards its head, and how far above the coat; and where the other hand lies meanwhile
      const on = (x: number, over = 0): V3 => (small ? [x, high + 0.045 + over, 0.57] : low ? [x, high + 0.03 + over, 0.60] : mild ? [x, high - 0.03 + over, 0.50] : [x, 1.28 + 0.16 * (x + 0.1), S - 0.055 - over]);
      const rest: V3 = small ? (squat ? [0.24, 0.48, 0.25] : q > 0 ? [0.17, 0.49, 0.32] : [0.20, 0.34, 0.16]) : mild || low ? on(0.30) : [0.29, 1.21, S - 0.055], elbow: V3 | undefined = small ? [0.9, 0.2, -0.3] : undefined;
      const begin = small ? 0.02 : 0.10, end = small ? -0.34 : -0.45, look = small ? 0.90 : low ? 0.72 : mild ? 0.50 : 0.16;
      s.trunk[1] = q * (small ? 0.16 - 0.22 * v : 0.24 - 0.34 * v); s.hip[0]! += q * (0.025 - 0.06 * v); s.gaze = 0; s.head.set([look, q * (0.25 - 0.40 * v), q * 0.05]); s.jaw = 0.03;
      const [work, help] = pair(s, q);
      work(on(begin + (end - begin) * v, lift + (small ? 0.05 * ramp(v, 0.85, 1) : 0))); help(rest, elbow);
      s.toward(w, (o) => {
        const [work, help] = pair(o, q), x = 0.014 * Math.sin(t * 21), y = 0.012 * Math.cos(t * 21);
        if (kind === 1) { // behind the ears
          o.trunk[1] = q * (small ? 0.16 : -0.12); o.head.set([look - 0.08, q * 0.45, q * 0.14]);
          if (small) work([0.08 + x, high + 0.18 + y, 0.57]);
          else { help(low ? (high < 0.79 ? [0.25 + x, high + 0.30 + y, 0.62] : [0.33 + x, high + 0.045 + y, 0.58]) : mild ? [0.45 + x, high + 0.04 + y, 0.54] : [0.36 + x, 1.40 + y, S - 0.02]); work(on(-0.22)); }
        } else if (kind === 2) { // well done
          o.trunk[1] = q * 0.14; o.head.set([look - 0.06, q * 0.30, q * -0.06]);
          work(on(-0.06, 0.005 + 0.055 * Math.max(0, Math.sin((u - PATS[0]!) / PAT * Math.PI * 2 + Math.PI)) * spell(u, 0.60, 0.61, 0.88, 0.90)));
        } else { // what a face
          o.trunk[1] = q * (mild ? 0.20 : 0.05); o.head.set([mild ? 0.30 : look - 0.16, q * (0.50 + 0.05 * Math.sin(t * 1.4)), q * 0.16 * Math.sin(t * 2.6)]); o.jaw = 0.06 + 0.12 * Math.max(0, Math.sin(t * 8)) * Math.max(0, Math.sin(t * 1.9));
          work(on(-0.14 + 0.03 * Math.sin(t * 1.3)));
        }
      });
    },
    cues: [[0.07, rub], [0.57, (e) => { if (!petting(e.n, e.seed)) rub(e); }], ...PATS.map((at) => [at, (e: Scene) => { if (petting(e.n, e.seed) === 2) e.audio.dig('cloth', ...e.at(0, Math.min(1.3, backOf(e.far)[0]), 0.55), 0.13); }] as const)],
  },
  // long strokes with the brush, one further up and one further down, and the other hand lies on its shoulder. Every now and then the brush has to be cleaned
  groom: {
    round: 3.3,
    pose(s, { far, u, n, t, seed }) {
      const [back, q] = backOf(far), high = Math.max(back, 1.40), S = wall(high), more = ramp(high, 1.64, 1.76), kind = brushing(n, seed), second = u > 0.5, [v, lift] = stroke(second ? u - 0.5 : u, 0, 0.5), low = kind ? 0 : spell(u, 0.46, 0.56, 0.90, 1), w = kind ? spell(u, 0.49, 0.58, 0.89, 0.99) : 0, top = Math.min(high - 0.04, 1.46), down = top - 0.33 + 0.15 * more;
      s.foot(0, { x: 0.20, z: q * 0.07, turn: 0.24 }).foot(1, { x: -0.20, z: q * -0.07, turn: -0.24 });
      s.hip.set([q * (0.04 - 0.10 * v), -0.03 - 0.11 * low, 0]); s.trunk.set([0.27 + 0.12 * more + 0.06 * low, q * (0.27 - 0.38 * v), q * 0.05 * v]); s.gaze = 0; s.head.set([0.18 + 0.28 * low, q * (0.22 - 0.48 * v), 0]); s.jaw = 0.03;
      const [work, help] = pair(s, q), way: V3 = [1, 0.30, 0];
      work([0.05 - 0.52 * v, mid([top, 0, 0], [down, 0, 0], low)[0] - 0.20 * v, S - 0.105 - lift]); help([0.29, 1.20 - 0.09 * low, S - 0.055]);
      let face: V3 = [0, 0, 1];
      s.toward(w, (o) => {
        const [work, help] = pair(o, q);
        if (kind === 1) { // knocks the hair out of it
          const hit = 0.07 * Math.max(0, Math.sin((u - KNOCKS[0]!) / KNOCK * Math.PI * 2 + Math.PI)) * spell(u, 0.60, 0.61, 0.86, 0.88);
          o.hip.set([0, -0.02, -0.02]); o.trunk.set([0.10, q * -0.12, 0]); o.head.set([0.48, 0, 0]);
          work([-0.085 - hit * 0.6, 1.10 + hit, 0.34], [-0.8, -0.5, -0.3]); help([0.065, 1.055, 0.34], [0.8, -0.6, -0.3]);
        } else { // and is that not a fine animal
          o.head.set([-0.06, q * (0.55 + 0.06 * Math.sin(t * 1.5)), q * 0.14]); o.jaw = 0.06 + 0.12 * Math.max(0, Math.sin(t * 8)) * Math.max(0, Math.sin(t * 2.1)); o.trunk[1] = q * 0.10;
          work([-0.20, 1.14, S - 0.12]); help([0.33, 1.34 + 0.04 * Math.sin(t * 2.2), S - 0.03]);
        }
      });
      if (kind === 1) face = mid(face, [q * 0.72, -0.62, 0.3], w);
      s.prop('beast_brush', q > 0 ? 'right' : 'left', [face[0] * 0.035, face[1] * 0.035, face[2] * 0.035], { dir: face, edge: [way[0], q * way[1], 0] });
    },
    cues: [[0.05, bristles], [0.55, (e) => { if (!brushing(e.n, e.seed)) bristles(e); }], ...KNOCKS.map((at) => [at, (e: Scene) => { if (brushing(e.n, e.seed) !== 1) return; const p = e.at(0, 1.08, 0.38); e.audio.place('wood', ...p, 0.14); e.fx.peck(...p, 0, -1, 0, B.DIRT, 2); }] as const)],
  },
  // on the stool, with the head against the flank: one hand pulls, and then the other, and it gets fuller and fuller
  milk: {
    round: MILK,
    pose(s, { m, u, n, t, seed, since }) {
      const turns = n % 11, rests = turns === 9 || turns === 10 ? spell(turns - 9 + u, 0.05, 0.45, 1.5, 1.95) : 0, y = s.hip[1]! + HIPS, over = 1 - rests;
      for (const i of [0, 1] as const) { const o = i ? -1 : 1; s.foot(i, { x: o * 0.33, z: i ? 0.20 : 0.26, turn: o * 0.55, pitch: 0.06, knee: [o * 1.1, 1, 0.9], firm: 0 }); }
      const pull = (i: number) => { const k = (u + i * 0.5) % 1; return keys(k, [0, 0], [0.30, 1], [0.58, 0], [1, 0]); }, l = pull(0), r = pull(1);
      s.trunk.set([0.46 + 0.02 * (l + r), 0.05 * (r - l), 0.03]); s.hip[0] = 0.008 * (l - r); s.gaze = 0; s.head.set([0.20, 0.85, -0.10 + 0.02 * (l - r)]);
      s.reach(0, 0.058, 0.555 - 0.10 * l, 0.52, [0.9, -0.5, 0]).reach(1, -0.058, 0.555 - 0.10 * r, 0.52, [-0.9, -0.5, 0]);
      const full = 0.05 + 0.20 * (1 - Math.exp(-since / 30)), C: V3 = [0, 0, 0.53];
      s.prop('beast_stool', 'ground', [0, (m.seat || 0.24) - 0.305, 0.04], { edge: [Math.cos(seed * 7), 0, Math.sin(seed * 7)] }).prop('beast_pail', 'ground', C).prop('beast_milk', 'ground', [0, full, C[2]], { moves: true });
      s.toward(rests, (o) => {
        if (n % 22 < 11) { o.trunk[0] = 0.10; o.head.set([0.12, 0.1, 0.05]); o.hand(1, keys(turns - 9 + u, [0.45, 0.03], [1.3, -0.16]), 0.80, 0.245, [-1, 0.25, 0.2]); o.reach(0, 0.16, y + 0.14, 0.27); } // wipes the forehead
        else { o.trunk[0] = 0.16; o.head.set([-0.10, 0.75, 0.05]); o.jaw = 0.10 * Math.max(0, Math.sin(t * 8)); o.reach(0, 0.26, 0.98 + 0.03 * Math.sin(t * 4), 0.40, [0.9, -0.6, 0]); o.reach(1, -0.16, y + 0.14, 0.27); } // and a good word
      });
      for (const [x, k] of [[0.058, u], [-0.058, (u + 0.5) % 1]] as const) if (over > 0.97 && k > 0.07 && k < 0.36) { const top = 0.505 - 0.10 * keys(k, [0, 0], [0.30, 1]), long = (top - full) * ramp(k, 0.07, 0.12), from = k > 0.30 ? (k - 0.30) / 0.06 * long : 0; s.prop('beast_jet', 'ground', [x, top - from, C[2] - 0.02], { dir: [x * 0.4, -1, 0.10], size: Math.max(0.02, long - from), moves: true }); }
    },
    cues: [[0.08, (e) => squirt(e, 2.3)], [0.58, (e) => squirt(e, 2.6)]],
  },
  // with grain they throw it to all sides, or over a fence if it is to land that `far` away. Anything else they hold out to one, and `far` is how high its mouth is
  feed: {
    round: 3.4, bare: true,
    pose(s, b) { const thing = b.m.thing ?? 'seeds'; if (thing === 'seeds') scatter(s, b); else if (thing.startsWith('flower')) present(s, b, thing); else offer(s, b, thing); },
    cues: [
      [0.10, (e) => { if (e.held === 'seeds' || !e.held) e.audio.play('shake', ...e.at(0.1, 1.1, 0.3), 0.06, 1.7); }],
      [(b) => (b.far > 1.5 ? 0.74 : 0.66), (e) => { if ((e.held === 'seeds' || !e.held) && e.n % CALLS !== CALLS - 1) e.audio.step('sand', ...e.at(0, 0, e.far || 1.35), 0.12); }],
      ...BITES.map((at, i) => [(at * 2) % 1, (e: Scene) => { if (!e.held || e.held === 'seeds' || e.held.startsWith('flower') || e.n % 2 !== Math.floor(at * 2)) return; const p = e.hand(1); e.audio.play('eat', ...p, 0.10, 0.8 + 0.1 * i); e.fx.crumbs(...p, e.held); }] as const),
    ],
  },
  // big steps towards it, and both arms as wide as they go. They clap their hands as well, or show it where it belongs
  shoo: {
    round: 1.24,
    pose(s, { u, n, busy, seed }) {
      const a = u * Math.PI * 2, up = Math.sin(a * 2), still = 1 - ramp(busy, 0.1, 0.5), kind = driving(n, seed), w = kind ? spell(u, 0, 0.16, 0.84, 1) : 0;
      s.toward(still, (o) => {
        for (const i of [0, 1] as const) { const d = i ? -1 : 1, k = Math.max(0, Math.sin(a + i * Math.PI)) * (kind === 2 ? 1 - 0.85 * w : 1); o.foot(i, { x: d * 0.17, y: 0.26 * k, z: 0.02 + 0.12 * k, turn: d * 0.20, pitch: 0.25 * k, knee: [d * 0.3, 1, 1] }); }
        o.hip.set([-0.06 * Math.sin(a), -0.07 + 0.03 * Math.cos(a * 2), 0.03]); o.trunk.set([0.20 + 0.05 * Math.cos(a * 2), 0.12 * Math.sin(a), 0.08 * Math.sin(a)]);
      });
      s.gaze = 0.6; s.head.set([0.10, 0, 0.05 * Math.sin(a)]); s.jaw = 0.06 + 0.26 * spell(u, 0.05, 0.15, 0.4, 0.5);
      for (const i of [0, 1] as const) s.arm(i, 0.35 + 0.15 * Math.sin(a), 1.35 + 0.42 * up, 0.30 + 0.25 * Math.cos(a * 2), 0.15);
      s.toward(w, (o) => {
        if (kind === 1) { const open = Math.abs(Math.sin((u - CLAPS[0]!) / (CLAPS[1]! - CLAPS[0]!) * Math.PI)); for (const i of [0, 1] as const) { const d = i ? -1 : 1; o.hand(i, d * (0.045 + 0.26 * open), 0.44 + 0.05 * open, 0.38 - 0.05 * open, [d, -0.6, -0.1]); } o.trunk[1] = 0; o.trunk[0]! += 0.04; o.jaw = 0.10; } // and off with you
        else { const far = 0.02 * Math.sin(u * 38); o.trunk.set([0.06, 0.34, 0.02]); o.hip.set([-0.03, -0.02, 0.03]); o.hand(1, -0.235 + far, 0.56 + far, 0.475, [-0.6, -1, 0]).hand(0, 0.262, 0.12, 0.05, [1, 0.1, -0.35]); o.head.set([0.02, 0, 0.06]); o.jaw = 0.05 + 0.22 * Math.max(0, Math.sin(u * 25)); } // that way
      });
    },
    cues: [
      [0.02, (e) => stomp(e, 0.17)], [0.52, (e) => stomp(e, -0.17)], [0.12, (e) => { if (e.n % 2 === 0) e.audio.play('hiss', ...e.at(0, 1.5, 0.2), 0.07, 1.6); }],
      ...CLAPS.map((at) => [at, (e: Scene) => { if (driving(e.n, e.seed) === 1) e.audio.play('smack', ...e.hand(0), 0.09, 1.7 + 0.1 * (e.n % 3)); }] as const),
    ],
  },
};
function rub(e: Scene) { e.audio.play('cloth', ...e.at(0, Math.min(1.3, backOf(e.far)[0]), 0.55), 0.05, 1 + 0.06 * (e.n % 3)); }
function bristles(e: Scene) { const at = e.at(0, 1.25, 0.5); e.audio.play('brush', ...at, 0.07, 0.82 + 0.05 * (e.n % 4)); if (e.n % 2) e.fx.peck(...at, -e.ahead[0], 0.3, -e.ahead[1], B.DIRT, 1); }
function squirt(e: Scene, rate: number) { if (e.n % 11 > 8) return; e.audio.play('hiss', ...e.at(0, 0.3, 0.5), 0.035, rate + 0.1 * (e.n % 3)); }
function stomp(e: Scene, side: number) { const at = e.at(side, 0, 0.05), v = e.voxel(side, -0.3, 0.05); e.audio.step(B.BLOCKS[v & 255]?.sound ?? 'grass', ...at, 0.20); if (v & 255) e.fx.dust(...at, v, 2); }
/** A hand into the bowl, back, and out with it low over the ground, or up and over the fence. */
function scatter(s: Stance, { far, u, n, t, seed }: Beat) {
  const calls = n % CALLS === CALLS - 1, wide = far || 1.35, over = ramp(far, 1.5, 1.8), back = calls ? 0 : spell(u, 0.16, 0.34, 0.36, 0.50), out = calls ? 0 : spell(u, 0.38, 0.50, 0.58, 0.78);
  s.foot(0, { x: 0.15, z: 0.16, turn: 0.10 }).foot(1, { x: -0.17, z: -0.14, turn: -0.35, pitch: 0.30 * out });
  s.hip.set([0.02 * out, -0.03 - 0.06 * out * (1 - over), 0.02 - 0.05 * back + 0.07 * out]); s.trunk.set([0.10 + 0.06 * back + (0.34 - 0.18 * over) * out, 0.10 - 0.55 * back + 0.28 * out, 0]); s.gaze = 0.2; s.head.set([0.25 - 0.05 * back - 0.12 * over * out, 0.10 + 0.15 * back, 0]);
  s.hand(0, 0.165, 0.125, 0.30, [0.8, -0.7, -0.3]).prop('beast_bowl', 'trunk', [0.155, 0.185, 0.285], { dir: [0, Math.cos(s.trunk[0]!), -Math.sin(s.trunk[0]!)] });
  const go = mid([-0.30, 0.10, 0.32], [-0.24, 0.42, 0.40], over), on = mid([-0.13, 0.26, 0.41], [-0.15, 0.68, 0.33], over);
  s.hand(1, ...path(u, [0, 0.10, 0.33, 0.29], [0.10, 0.13, 0.31, 0.28], [0.20, -0.10, 0.34, 0.28], [0.36, -0.45, 0.02, -0.06], [0.50, ...go], [0.60, ...on], [0.82, 0, 0.36, 0.33], [1, 0.10, 0.33, 0.29]), [-0.8, -0.5, -0.4]);
  if (calls) s.toward(spell(u, 0.06, 0.20, 0.80, 0.96), (o) => { o.gaze = 0.5; o.head.set([-0.05, 0.35 * Math.sin(u * 9), 0]); o.jaw = 0.32 * Math.max(0, Math.sin((u - 0.2) * 31)) * spell(u, 0.2, 0.25, 0.75, 0.8); o.hand(1, -0.15, 0.68, 0.24, [-1, -0.2, 0.1]); o.trunk[0] = 0.02; o.hand(0, 0.165, 0.125 + 0.012 * Math.sin(t * 24), 0.30, [0.8, -0.7, -0.3]); }); // come, come
  for (const k of [0, 1, 2]) sow(s, k, calls ? 9 : u, n, seed, wide, over);
}
/** A part of a handful of grain: it flies out of the hand, comes down a little later `wide` metres ahead, and is there until the next one. */
function sow(s: Stance, k: number, u: number, n: number, seed: number, wide: number, over: number) {
  const OUT = 0.49 + 0.02 * k, LAND = 0.68 + 0.07 * over, w = (u - OUT) / (LAND - OUT), at = (r: number): V3 => [-0.45 + 0.42 * k + 0.22 * (dice(r * 3 + k, seed) - 0.5), 0.005, wide - 0.20 + 0.45 * dice(r * 3 + k, seed + 0.4)];
  if (u <= 1 && w > 0 && w < 1) { const [x, y, z] = mid([-0.22 + 0.05 * k, 0.62 + 0.42 * over, 0.46 + 0.14 * over], at(n), w); s.prop('beast_grain', 'ground', [x, y + (0.9 + 1.0 * over) * w * (1 - w), z], { dir: [Math.sin(w * 3 + k), 1, 0.4], size: 0.6 + 0.9 * w, moves: true }); }
  const last = u <= 1 && w >= 1 ? n : n - 1, gone = u > 1 || w >= 1 ? 0 : ramp(u, 0.1, 0.4);
  if (last >= 0 && gone < 1) s.prop('beast_grains', 'ground', at(last), { edge: [Math.cos(k * 2), 0, Math.sin(k * 2)], size: 1 - 0.9 * gone, moves: true });
}
/** How far ahead the open hand is when a mouth is that high up. */
const palm = (high: number) => (high < 0.8 ? 0.48 : 0.52 - 0.18 * ramp(high, 1.25, 1.65));
/** Out of the pocket with it and onto the flat hand, and there it is, patiently, until it has been eaten. They get down to small ones, and children get up on their toes for a horse. */
function offer(s: Stance, { far, u, n, t, seed }: Beat, thing: string) {
  const v = ((n % 2) + u) / 2, k = Math.floor(n / 2), high = Math.min(far || 1.05, 1.7), up = ramp(high, 1.25, 1.65), low = high < 0.8, deep = high < 0.45, Z = palm(high), there = spell(v, 0.05, 0.17, 0.66, 0.80), pats = (k + Math.floor(seed * 3)) % 3, pat = spell(v, 0.24, 0.34, 0.58, 0.68), near = pats === 1 ? 0 : pat;
  if (deep) crouch(s, 0.58 + 0.32 * there); else if (low) kneel(s, 0.30 + 0.48 * there); else { s.foot(0, { x: 0.13, z: 0.15, turn: 0.10, pitch: 0.55 * up * there }).foot(1, { x: -0.16, z: -0.12 + 0.20 * up, turn: -0.30 * (1 - up), pitch: 0.18 + 0.37 * up * there }); const dip = there * ramp(1.10 - high, 0, 0.25); s.hip.set([0, -0.03 + 0.09 * up * there - 0.11 * dip, 0.05 * there]); s.trunk.set([(0.10 + 0.05 * there + 0.13 * near + 0.16 * dip) * (1 - up) - 0.04 * up, 0, 0]); }
  s.gaze = 0; s.head.set([mid([0.75, 0, 0], [low ? 0.45 : 0.34 - 0.90 * up, 0, 0], there)[0], 0.05, 0.06 * Math.sin(t * 0.9 + seed * 9)]); s.jaw = 0.03;
  s.trunk[1] = low ? 0.14 * there - 0.10 * near : -0.06 + 0.40 * there - 0.46 * near * there;
  let gone = 0, nudge = 0;
  BITES.forEach((at, i) => { gone += ramp(v, at, at + 0.02) * (i === 3 ? 0.34 : 0.22); nudge += arc(v, at - 0.03, at + 0.05); });
  s.hand(1, -0.262, 0.045, -0.03, [-1, 0.1, -0.7]); // where the next one comes from
  s.toward(there, (o) => o.reach(1, low ? -0.10 : -0.05, high - 0.10 - 0.025 * nudge, Z - 0.015 * nudge, [-0.7, -0.8, -0.3]));
  if (pats === 1) s.toward(there, (o) => { o.hand(0, 0.262, 0.11, 0.05, [1, 0.1, -0.4]); o.jaw = 0.04 + 0.11 * Math.max(0, Math.sin(t * 8)) * Math.max(0, Math.sin(t * 1.7)) * pat; }); // has something to tell it
  else s.toward(pat, (o) => o.reach(0, 0.13, Math.min(high + 0.21 + 0.035 * Math.sin(t * 4.5) * (pats ? 1 : 0.3), 1.53), Z + 0.07 - 0.05 * up + 0.03 * Math.cos(t * 4.5), [0.9, -0.3, -0.2]));
  const shown = ramp(v, 0.045, 0.075), size = shown * (1 - gone), dir: V3 = thing === 'apple' ? [0, 1, 0] : mid([0, 1, 0.2], [0, thing === 'wheat' ? 0.45 : 0.06, 1], there);
  if (size > 0.03) s.prop(thing, 'right', [0, 0.055 * there, 0.03 * there], { dir, edge: [1, 0, 0], size: (thing === 'wheat' ? 0.52 : thing === 'apple' ? 0.21 : 0.30) * (thing === 'wheat' ? 0.35 + 0.65 * size : size), along: thing === 'apple' ? 0 : 0.18 });
}
/** Somebody small has a flower for somebody very large: first behind the back, and then as high up as it goes. */
function present(s: Stance, { u, n, t, seed }: Beat, flower: string) {
  const v = ((n % 2) + u) / 2, up = spell(v, 0.20, 0.34, 0.86, 0.98), shy = (1 - up) * (n < 2 ? 1 : 0.6), sway = Math.sin(t * 2.1 + seed * 5), toes = up * (0.75 + 0.25 * Math.sin(t * 3.3));
  s.foot(0, { x: 0.10, z: 0.03, pitch: 0.55 * toes, turn: 0.10 - 0.25 * shy }).foot(1, { x: -0.10, z: -0.02, pitch: 0.55 * toes, turn: -0.10 + 0.25 * shy });
  s.hip.set([0.035 * sway * shy, 0.08 * toes, 0.03 * up]); s.trunk.set([0.04 - 0.08 * up, 0.28 * sway * shy, 0.05 * sway * shy]); s.gaze = 0; s.head.set([-0.35 - 0.25 * up, -0.28 * sway * shy, 0.12 * sway]); s.jaw = 0.04 + 0.06 * up;
  s.hand(1, ...path(up, [0, -0.05, 0.11, -0.205], [0.18, -0.30, 0.10, -0.16], [0.45, -0.42, 0.34, 0.10], [1, -0.13, 0.82 + 0.012 * Math.sin(t * 9), 0.26]), mid([-1, -0.3, -0.5], [-1, -0.2, 0.2], up)).hand(0, ...path(up, [0, 0.06, 0.08, -0.205], [0.18, 0.30, 0.08, -0.16], [0.45, 0.40, 0.24, 0.10], [1, 0.10, 0.345, 0.215]), mid([1, -0.3, -0.5], [0.9, -0.7, 0.1], up)); // around themselves, and one of them onto the heart
  s.prop(flower, 'right', [0, 0, 0], { dir: mid([0.2, 1, -0.5], [0.05, 0.92, 0.40], up), edge: [1, 0, 0], size: 0.62, along: 0.16 });
}
