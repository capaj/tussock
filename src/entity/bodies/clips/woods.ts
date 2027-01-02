import * as B from '../../../world/blocks.ts';
import type { Act } from '../../acts.ts';
import type { V3 } from '../../flesh.ts';
import type { Clip, Scene } from '../clips.ts';
import { HIPS, type Stance } from '../stance.ts';
import { arc, keys, mid, path, ramp, spell } from '../timing.ts';

/** Cutting wood, and looking for whatever else grows around a village. */

/** On the right knee, with the left foot in front. `low`: how much further down than they have to, for something on the ground. */
export function kneel(s: Stance, lean = 0.35, low = 0): Stance {
  s.hip.set([0, 0.475 - HIPS - low, -0.02]); s.twist = 0; s.trunk.set([lean, 0, 0]);
  return s.foot(0, { x: 0.135, z: 0.33, turn: 0.12, knee: [0.2, 1, 1], firm: 0 }).hang(1, -0.13, 0.115, -0.30 + 2.4 * low, 1.25, 0, [-0.1, -0.2, 1]);
}
/** Deep down on both feet, with the heels off the ground. */
export function crouch(s: Stance, lean = 0.45): Stance {
  s.hip.set([0, 0.355 - HIPS, -0.12]); s.twist = 0; s.trunk.set([lean, 0, 0]);
  for (const i of [0, 1] as const) { const o = i ? -1 : 1; s.foot(i, { x: o * 0.135, z: 0.06, pitch: 0.42, turn: o * 0.28, knee: [o * 0.45, 0.5, 1], firm: 0 }); }
  return s;
}
/** Down with a straight back to something in front of their feet, 0..1. At 1 the hands get down to about 0.18 m above the ground, 0.42 m ahead. */
export function bend(s: Stance, k: number): Stance {
  s.hip[1]! += -0.37 * k; s.hip[2]! += -0.16 * k; s.trunk[0]! += 1.06 * k; s.head[0]! += 0.15 * k;
  return s;
}
/** What a tool hits there, or wood if that is nothing. */
const wood = (e: Scene, side: number, up: number, ahead: number) => { const v = e.voxel(side, up, ahead); return B.BLOCKS[v & 255]?.key.endsWith('_log') ? v : B.OAK_LOG; };

/** From the cut in a trunk to far back over the right shoulder, 0..1, and how the axe is held on the way. */
const blow = (u: number) => (u < 0.47 ? keys(u, [0, 0.3], [0.33, 1], [0.44, 1.05]) : u < 0.58 ? 1.05 * (1 - ((u - 0.47) / 0.11) ** 2) : keys(u, [0.74, 0], [1, 0.3]));
const REST = 6; // every so many blows they catch their breath

export const WOODS: Partial<Record<Act, Clip>> = {
  // a trunk stands 0.8 m ahead of them and a little to their right. They wind up, and the axe goes in from the side
  chop: {
    round: 1.75,
    pose(s, { u, n, t }) {
      s.foot(0, { x: 0.19, z: 0.10, turn: 0.30 }).foot(1, { x: -0.22, z: -0.13, turn: -0.55 });
      const rests = n % REST === REST - 1, k = blow(rests ? 0 : u), jolt = !rests && u > 0.58 && u < 0.74 ? Math.sin((u - 0.58) * 90) * (0.74 - u) * 0.05 : 0;
      s.hip.set([0.03 - 0.07 * k, -0.045 + 0.03 * k, 0.05 - 0.08 * k]); s.twist = -0.15 * k;
      s.trunk.set([0.20 - 0.10 * k, 0.10 - 1.08 * k, 0.05 * k]);
      s.gaze = 0; s.head.set([0.42, -0.50, 0.02 + jolt]);
      s.wield(mid([-0.14, 0.90 + jolt, 0.36], [-0.33, 1.17, 0.11], k), mid([-0.98, -0.08, 0.18], [-0.28, 0.64, -0.72], k), mid([0.15, 0, 1], [-0.95, -0.1, 0.2], k), -0.155 - 0.14 * k, 0.02 + 0.10 * k, [[0.3, -1, 0.1], [-0.6, -0.9, -0.3]]);
      s.jaw = 0.05 + (rests ? 0 : 0.12 * spell(u, 0.45, 0.55, 0.6, 0.75)); s.head[1]! += 0.02 * Math.sin(t);
      if (rests) s.toward(spell(u, 0.02, 0.24, 0.78, 0.99), (o) => { // lets the axe hang from the right hand and wipes the forehead with the left one
        o.hip.set([0.03, 0, 0]); o.trunk.set([0.08, 0.05, 0]); o.head.set([0.10, 0.15, 0.08]); o.gaze = 0.4;
        o.wield([-0.34, 0.74, 0.12], [-0.05, -0.62, 0.78], [0, -0.78, -0.62], undefined, 0.30);
        o.hand(0, keys(u, [0.26, -0.05], [0.72, 0.17]), 0.80, 0.245, [1, 0.25, 0.2]);
      });
    },
    cues: [[0.585, (e) => {
      if (e.n % REST === REST - 1) return;
      const at = e.at(-0.62, 0.86, 0.78), v = wood(e, -0.5, 0.86, 1.1);
      e.audio.dig('wood', ...at, 0.55); e.fx.peck(...at, -e.ahead[0], 0.2, -e.ahead[1], v, 7);
    }]],
  },
  // a log on a block, 0.95 m ahead. Up over the head, and through
  split: {
    round: 3.4,
    pose(s, { u, n, seed }) {
      const AT = 0.95, hit = 0.60, elbows: [V3, V3] = [[0.8, -0.5, -0.2], [-0.8, -0.5, -0.2]], g = u > 0.5 ? u - 1 : u, far = ramp(g, 0, 0.12);
      s.foot(0, { x: 0.20, z: 0.04, turn: 0.22 }).foot(1, { x: -0.20, z: -0.04, turn: -0.22 });
      // the axe in front of them, ready; up over the head; and down
      s.hip.set([0, -0.05, -0.03]); s.trunk.set([0.20, 0, 0]); s.gaze = 0; s.head.set([0.50, 0, 0]);
      s.wield([-0.08, 0.83, 0.30], [-0.25, -0.42, 0.87], [0, -1, -0.2], -0.155, 0.02, elbows);
      s.toward(u < 0.54 ? ramp(u, 0.26, 0.46) : u < hit ? 1 : 0, (o) => { o.hip.set([0, -0.01, 0]); o.trunk.set([-0.12, 0, 0]); o.head.set([0.10, 0, 0]); o.wield([-0.08, 1.49, 0.285], [-0.30, 0.92, -0.26], [0, 0.26, 0.92], -0.155, 0.02, elbows); });
      s.toward(u < 0.54 ? 0 : u < hit ? ((u - 0.54) / (hit - 0.54)) ** 2 : 1 - ramp(u, 0.70, 0.88), (o) => { o.hip.set([0, -0.14, -0.05]); o.trunk.set([0.48, 0, 0]); o.head.set([0.55, 0, 0]); o.wield([-0.03, 0.72, 0.40], [0, -0.20, 0.98], [0, -1, -0.2], -0.155, 0.02, elbows); });
      s.prop('stump', 'ground', [0, 0, AT]).prop('billet', 'ground', [0.42, 0, 0.36]);
      // the left hand brings the next one, from beside them onto the block
      s.toward(spell(g, -0.16, -0.02, 0.15, 0.27), (o) => { o.hip.set([0.04, -0.30 + 0.14 * far, -0.06 + 0.18 * far]); o.trunk.set([0.88 + 0.02 * far, 0.30 - 0.65 * far, 0]); o.head.set([0.5, 0.2 - 0.2 * far, 0]); o.reach(0, ...path(g, [0, 0.40, 0.33, 0.37], [0.05, 0.30, 0.66, 0.50], [0.12, 0.08, 0.68, AT - 0.10]), [0.8, -0.2, -0.3]); const c = o.where(0); o.wield([-0.40, 0.52 + 0.10 * far, 0.16 + 0.12 * far], [-0.22, 0.10, 0.97], [0, -1, 0.1], undefined, 0.25); o.hand(0, ...c, [0.8, -0.2, -0.3]); });
      const away = (side: number, was: boolean) => { // the halves tumble down to both sides, where they stay until the next ones come
        const d = was ? 1 : (u - hit) / 0.14, f = Math.min(1, d), y = Math.max(0.075, 0.38 + 0.9 * f * (1 - f) - 0.31 * f * f), a = 1.5 * Math.min(1, d * 1.2);
        s.prop(side > 0 ? 'half_left' : 'half_right', 'ground', [side * (0.04 + 0.40 * f + 0.05 * ((seed * 7 + n) % 1)), y, AT + side * 0.06 * f], { dir: [side * Math.sin(a), Math.cos(a), 0.15 * f], edge: [Math.cos(a), -side * Math.sin(a), 0], moves: true });
      };
      if (u >= hit) { away(1, false); away(-1, false); } else if (n > 0) { away(1, true); away(-1, true); }
      if (u < 0.13) s.prop('billet', 'left', [-0.08 * far, -0.30, 0.10 * far]); else if (u < hit) s.prop('billet', 'ground', [0, 0.38, AT]);
    },
    cues: [[0.14, (e) => e.audio.place('wood', ...e.at(0, 0.5, 0.95), 0.25)], [0.60, (e) => { const at = e.at(0, 0.66, 0.9); e.audio.dig('wood', ...at, 0.7); e.audio.play('snap', ...at, 0.35, 0.8); e.fx.peck(...at, 0, 1, 0, B.OAK_LOG, 9); }]],
  },
  // a long log on a trestle 0.65 m ahead, the saw goes back and forth through its right end
  saw: {
    round: 1.15,
    pose(s, { u, since }) {
      const a = Math.sin(u * Math.PI * 2), deep = Math.abs(((since / 20) % 1) * 2 - 1), z = 0.62 + 0.13 * a;
      s.foot(0, { x: 0.16, z: 0.20, turn: 0.15 }).foot(1, { x: -0.19, z: -0.18, turn: -0.40 });
      s.hip.set([0, -0.10, 0.02 + 0.03 * a]); s.trunk.set([0.60 + 0.04 * a, 0.10 + 0.12 * a, 0.03]);
      s.gaze = 0; s.head.set([0.62, -0.20, 0]);
      s.reach(0, 0.19, 0.70, 0.56, [0.8, -0.4, -0.2]).reach(1, -0.27, 0.83 - 0.06 * deep, z - 0.37, [-0.5, 0.3, -1]);
      s.prop('trestle', 'ground', [0.05, 0, 0.66]).prop('saw', 'ground', [-0.27, 0.74 - 0.08 * deep, z], { dir: [0, -0.10, 1], edge: [0, -1, -0.10], moves: true });
    },
    cues: [[0.10, (e) => rasp(e, 0.85)], [0.60, (e) => rasp(e, 1.05)]],
  },
  // three logs on the shoulder
  tote: {
    pose(s, { busy, m }) {
      const step = Math.abs(Math.sin(m.stride)) * busy;
      s.trunk[0]! += 0.05; s.trunk[2]! -= 0.07; s.head[2]! -= 0.10; s.hip[0]! += 0.015;
      s.hand(1, -0.385, 0.605 - 0.006 * step, 0.285, [-0.8, -0.6, 0.1]);
      s.prop('logs', 'trunk', [-0.385, 0.585 + 0.008 * step, 0.02], { dir: [0.05, 1, -0.05], edge: [1, 0, 0], size: 0.92 });
    },
  },
  // once: down and up again, with whatever they have to do there
  stoop: {
    round: 1.7,
    pose(s, { u, n }) {
      s.toward(n ? 0 : spell(u, 0, 0.42, 0.58, 1), (o) => { bend(o, 1); o.gaze = 0; o.head[0]! += 0.3; o.reach(0, 0.12, 0.20, 0.42).reach(1, -0.12, 0.20, 0.42); });
    },
  },
  // from the ground beside them onto a pile in front of them, log after log
  stack: {
    round: 3.2,
    pose(s, { u, seed }) {
      const side = seed < 0.5 ? 1 : -1, k = spell(u, 0.02, 0.24, 0.30, 0.52), on = spell(u, 0.46, 0.66, 0.74, 0.94), full = u > 0.27 && u < 0.71, hug = (o: Stance, x: number, y: number, z: number, a: number) => { for (const i of [0, 1] as const) { const d = (i ? -1 : 1) * 0.165; o.reach(i, x + d * Math.cos(a), y, z - d * Math.sin(a), [(i ? -1 : 1) * 0.8, -0.7, -0.4]); } };
      s.foot(0, { x: 0.16, z: 0.03, turn: 0.16 }).foot(1, { x: -0.16, z: -0.03, turn: -0.16 });
      s.gaze = 0.3; s.head.set([0.35, 0, 0]); hug(s, 0, 0.84, 0.33, 0);
      s.toward(k, (o) => { bend(o, 1); o.trunk[1] = side * 0.50; o.hip[0]! += side * 0.06; o.head.set([0.55, side * 0.3, 0]); hug(o, side * 0.24, 0.20, 0.36, side * 0.5); });
      s.toward(on, (o) => { o.trunk[0]! += 0.30; o.hip[2]! += 0.06; hug(o, 0, 0.92, 0.50, 0); });
      if (full) { const a = s.trunk[1]!; s.prop('log', 'trunk', mid(s.where(0), s.where(1), 0.5), { dir: [0, Math.cos(s.trunk[0]!), -Math.sin(s.trunk[0]!)], edge: [Math.sin(a) * 0, 0, 1], moves: true }); }
    },
    cues: [[0.27, (e) => e.audio.place('wood', ...e.at(0, 0.2, 0.3), 0.18)], [0.70, (e) => e.audio.place('wood', ...e.at(0, 1, 0.6), 0.42)]],
  },
  // on one knee in front of a bush or a patch of mushrooms, with the basket beside them
  forage: {
    round: 2.9, bare: true,
    pose(s, { u, n, m, seed }) {
      const ground = m.thing === 'mushroom' || m.thing === 'toadstool', far: V3 = ground ? [-0.10 + 0.06 * Math.sin(n * 2.4), 0.16, 0.48] : [-0.14 + 0.05 * Math.sin(n * 2.4), 0.54 + 0.06 * Math.sin(n * 1.7), 0.54], rest: V3 = ground ? [-0.20, 0.34, 0.42] : [-0.20, 0.47, 0.42], pluck = spell(u, 0.24, 0.30, 0.38, 0.42) * Math.sin(u * 160) * 0.014;
      const give = spell(u, 0.40, 0.62, 0.74, 0.96), held = u > 0.40 && u < 0.70;
      kneel(s, ground ? 1.06 : 0.70, ground ? 0.07 : 0);
      s.trunk[0]! -= (ground ? 0.34 : 0.06) * give; s.trunk[1] = -0.30 * give; s.gaze = 0; s.head.set([0.55 + (ground ? 0.25 : 0), -0.45 * give, 0]);
      if (ground) s.hand(0, 0.24, 0.02, 0.30, [0.8, -0.2, -0.5]); else s.reach(0, 0.16, 0.56, 0.50); // on the knee, or holding a branch aside
      s.reach(1, ...path(u, [0.02, ...rest], [0.26, ...far], [0.40, far[0], far[1] + 0.02, far[2] - 0.03], [0.62, -0.40, 0.42, 0.32], [0.74, -0.40, 0.39, 0.32], [1, ...rest])); s.nudge(1, pluck, pluck, 0);
      if (held) { const plant = m.thing === 'fern' || m.thing?.startsWith('flower'); s.prop(ground ? 'toadstool' : plant ? m.thing! : 'sprig', 'right', [0, -0.02, 0.05], { dir: [0.1, 0.9, 0.3], size: plant ? 0.36 : 0.9 }); }
      s.prop(ground ? 'basket_mushrooms' : m.thing === 'apple' ? 'basket_apples' : m.thing === 'berries' ? 'basket_berries' : 'basket_herbs', 'ground', [-0.46, 0, 0.30], { edge: [0.9, 0, 0.4 + 0.3 * seed] });
    },
    cues: [[0.38, (e) => { const at = e.at(0, 0.45, 0.62); e.audio.dig('leaf', ...at, 0.16); }], [0.72, (e) => e.audio.play('pop', ...e.at(-0.4, 0.3, 0.3), 0.10, 1.3)]],
  },
  // on their toes, for something that hangs there
  pick: {
    round: 2.8, bare: true,
    pose(s, { u, n, m }) {
      const up = spell(u, 0.06, 0.28, 0.44, 0.62), side = 0.10 * Math.sin(n * 2.4), tug = spell(u, 0.30, 0.34, 0.40, 0.44) * Math.sin(u * 150) * 0.012, give = spell(u, 0.50, 0.66, 0.76, 0.94);
      for (const i of [0, 1] as const) s.foot(i, { x: (i ? -1 : 1) * 0.10, z: i ? -0.05 : 0.05, pitch: 0.62 * up, turn: (i ? -1 : 1) * 0.10 });
      s.hip[1] = -0.005 + 0.085 * up; s.trunk.set([-0.06 * up + 0.10 * give, 0.10 * up + 0.25 * give, -0.10 * up]); s.gaze = 0; s.head.set([-0.55 * up + 0.50 * give, 0.35 * give - 0.15 * up, 0.10 * up]);
      s.hand(0, 0.30, 0.13, 0.17, [0.9, -0.6, -0.5]).reach(1, ...path(u, [0.04, -0.25, 1.0, 0.25], [0.28, side * 0.6 - 0.30, 1.83, 0.13], [0.44, side * 0.6 - 0.30, 1.80, 0.13], [0.66, 0.10, 0.98, 0.31], [0.76, 0.12, 0.94, 0.30], [1, -0.25, 1.0, 0.25])); s.nudge(1, tug, tug, 0);
      s.prop(m.thing === 'berries' ? 'basket_berries' : m.thing === 'apple' ? 'basket_apples' : 'basket_herbs', 'left', [0, 0.02, 0.01], { edge: [0.1, 0, 1], along: 0.345 });
      if (u > 0.42 && u < 0.74) s.prop(m.thing === 'apple' ? 'fruit' : 'sprig', 'right', [0, 0.05, 0.05], { size: 0.9 });
    },
    cues: [[0.42, (e) => { const at = e.at(-0.3, 1.9, 0.2), v = e.voxel(0, 2.3, 0.4); e.audio.dig('leaf', ...at, 0.18); if (B.IS_LEAF[v & 255]) e.fx.peck(...at, 0, -1, 0, v, 2); }], [0.74, (e) => e.audio.play('pop', ...e.at(0.2, 0.9, 0.3), 0.10, 1.2)]],
  },
  // on the way home with what they have found
  basket: {
    bare: true,
    pose(s, { busy, m, seed }) {
      const c = Math.cos(m.stride) * busy;
      s.hand(0, 0.345, 0.105 + 0.008 * Math.abs(c), 0.115, [0.7, -0.6, -0.8]); s.trunk[2]! += 0.03;
      s.prop(m.thing === 'mushroom' ? 'basket_mushrooms' : m.thing === 'apple' ? 'basket_apples' : m.thing === 'berries' ? 'basket_berries' : m.thing ? 'basket_herbs' : ['basket_berries', 'basket_mushrooms', 'basket_herbs', 'basket_apples'][Math.floor(seed * 4)]!, 'left', [0, 0.02, 0], { dir: [0.03, 1, -0.10 * c], edge: [0.08, 0, 1], along: 0.345 });
    },
  },
  // down to a flower with both hands on the knees, and for a while nothing else matters
  smell: {
    round: 5,
    pose(s, { u }) {
      const k = spell(u, 0.05, 0.25, 0.72, 0.92), draw = arc(u, 0.30, 0.48) + arc(u, 0.50, 0.68);
      s.hip[1]! -= 0.16 * k; s.hip[2]! -= 0.12 * k; s.trunk[0]! += 0.80 * k - 0.06 * draw; s.gaze = 1 - k; s.head[0]! += 0.62 * k - 0.16 * draw; s.head[2]! += 0.10 * k;
      if (k < 0.01) return;
      const a = s.where(0), b = s.where(1);
      s.reach(0, 0.155, 0.52, 0.20, [0.9, 0.3, -0.3]).reach(1, -0.155, 0.52, 0.20, [-0.9, 0.3, -0.3]);
      const c = s.where(0), d = s.where(1);
      s.hand(0, ...mid(a, c, k), [0.9, 0.2, -0.4]).hand(1, ...mid(b, d, k), [-0.9, 0.2, -0.4]);
    },
    cues: [[0.34, (e) => e.audio.play('sniff', ...e.at(0, 0.9, 0.5), 0.12)]],
  },
};
function rasp(e: Scene, rate: number) {
  const at = e.at(-0.27, 0.62, 0.66);
  e.audio.play('grind', ...at, 0.14, 1.5 * rate);
  if (rate > 1) e.fx.peck(...at, 0, -1, 0, B.OAK_PLANKS, 2);
}
