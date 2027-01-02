import * as THREE from 'three';
import { mat } from '../data/materials.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { FurRenderer, PartLight, Skin } from '../render/fur.ts';
import { tone } from '../render/models.ts';
import { modelOf } from '../render/props.ts';
import type { Wings } from '../render/wings.ts';
import { clamp } from '../core/math.ts';
import * as B from '../world/blocks.ts';
import type { World } from '../world/world.ts';
import { CAT_BODIES, CAT_LOOKS } from './bodies/cats.ts';
import { DEEP_BODIES, DEEP_LOOKS } from './bodies/deep.ts';
import { HERD_BODIES, HERD_LOOKS } from './bodies/herds.ts';
import { LITTLE_BODIES, LITTLE_LOOKS } from './bodies/little.ts';
import { NIGHT_BODIES, NIGHT_LOOKS } from './bodies/night.ts';
import { STEED_BODIES, STEED_LOOKS } from './bodies/steeds.ts';
import { WATER_BODIES, WATER_LOOKS } from './bodies/water.ts';
import { BANDIT_BODIES, BANDIT_LOOKS } from './bodies/bandits.ts';
import { CITIZEN_BODIES, CITIZEN_LOOKS } from './bodies/citizen.ts';
import { FOLK_BODIES, FOLK_LOOKS } from './bodies/folk.ts';
import { GIANT_BODIES } from './bodies/giants.ts';
import { GOLEM_BODIES, GOLEM_LOOKS } from './bodies/golems.ts';
import { MOST, place, poseBones } from './bones.ts';
import { giveWay } from './clothes.ts';
import { wear, type Worn } from './collar.ts';
import { BLACK, BRASS, Builder, bare, both, breath, coat, eye, forged, girth, saddle, tan, trot, type Band, type Body, type Motion, type Piece, type V3 } from './flesh.ts';

export * from './flesh.ts';
export { place, poseBones };
export { HORSE_COATS } from './bodies/steeds.ts';

// ------------------------------------------------------------------ species

function drumlin(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.80, 0), head = b.bone(body, 0, 0.20, 0.50), legs = [[0.24, 0.36], [-0.24, 0.36], [0.24, -0.36], [-0.24, -0.36]].map(([x, z]) => b.bone(root, x!, 0.46, z!)), tail = b.bone(body, 0, 0.10, -0.55);
  const wool: Partial<Skin> = { density: 125, wool: 1, clump: 0.55, round: 0.19, comb: [0, -0.12, 0] }, R: V3 = [0.44, 0.37, 0.27], T: V3 = [0.86, 0.80, 0.68], F0: V3 = [0.030, 0.022, 0.019], F1: V3 = [0.105, 0.080, 0.068];
  b.put(body, 0, 0, 0, coat([0.38, 0.33, 0.54], 0.15, R, T, wool), undefined, 'coat');
  b.put(tail, 0, 0, -0.03, coat([0.09, 0.09, 0.07], 0.10, R, T, { ...wool, round: 0.06 }), undefined, 'coat');
  b.put(head, 0, 0.03, 0.20, coat([0.165, 0.18, 0.21], 0.02, F0, F1, { density: 330, comb: [0, -0.3, 0.3] }));
  b.put(head, 0, 0.21, 0.09, coat([0.16, 0.07, 0.14], 0.12, R, T, { ...wool, round: 0.06 }), undefined, 'coat');
  b.put(head, 0, -0.045, 0.415, bare([0.055, 0.032, 0.012], [0.16, 0.085, 0.08], { rough: 0.35 }));
  b.add(both((s) => ({ bone: head, at: [s * 0.24, 0.085, 0.10], tilt: [0.1, 0, s * -0.5], skin: coat([0.10, 0.028, 0.055], 0.022, F0, F1, { density: 330 }) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.150, 0.065, 0.365], skin: eye(0.040) })));
  for (const l of legs) b.put(l, 0, -0.20, 0, coat([0.066, 0.21, 0.066], 0.014, F0, F1, { density: 330 })).put(l, 0, -0.43, 0.005, bare([0.074, 0.032, 0.08], [0.025, 0.02, 0.018], { rough: 0.4 }));
  return { ...b, pose: (m, set) => {
    set(body, 0, 0, Math.sin(m.stride * 5) * 0.03 * m.gait, 0, Math.abs(Math.sin(m.stride * 5)) * 0.035 * m.gait + breath(m));
    set(head, m.headPitch + m.graze * 1.05 + Math.sin(m.time * 7) * 0.05 * m.graze, m.headYaw, 0, 0, -0.16 * m.graze, 0.05 * m.graze);
    trot(m, legs[0]!, 5, 0.62, 0.46, set);
    set(tail, 0, Math.sin(m.time * 9 + m.seed * 9) * 0.35 * Math.max(0, Math.sin(m.time * 0.7 + m.seed * 20)), 0);
  } };
}

function lopkin(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.25, -0.02), head = b.bone(body, 0, 0.13, 0.17), ears = [1, -1].map((s) => b.bone(head, s * 0.055, 0.12, -0.01)), front = [1, -1].map((s) => b.bone(root, s * 0.075, 0.17, 0.12)), back = [1, -1].map((s) => b.bone(root, s * 0.115, 0.16, -0.13));
  const R: V3 = [0.15, 0.10, 0.066], T: V3 = [0.56, 0.42, 0.28], W: V3 = [0.88, 0.82, 0.73], f: Partial<Skin> = { density: 290, clump: 0.35, second: W };
  b.put(body, 0, 0, 0, coat([0.125, 0.125, 0.20], 0.05, R, T, { ...f, pattern: 1, comb: [0, -0.15, -0.55], round: 0.085 }));
  b.put(body, 0, 0.02, -0.225, coat([0.038, 0.038, 0.03], 0.062, [0.6, 0.55, 0.48], W, { ...f, comb: [0, 0.1, -0.2] }));
  b.put(head, 0, 0.045, 0.075, coat([0.10, 0.095, 0.115], 0.034, R, T, { ...f, pattern: 1, comb: [0, -0.1, -0.35], round: 0.05 }));
  b.put(head, 0, 0.005, 0.185, coat([0.05, 0.036, 0.02], 0.022, [0.6, 0.55, 0.48], W, { ...f, comb: [0, -0.2, 0] })).put(head, 0, 0.04, 0.213, bare([0.018, 0.013, 0.008], [0.55, 0.22, 0.21], { rough: 0.35 }));
  b.add(both((s) => ({ bone: head, at: [s * 0.094, 0.072, 0.152], skin: eye(0.029) })));
  ears.forEach((e) => b.put(e, 0, 0.17, 0, coat([0.034, 0.165, 0.017], 0.018, R, T, { ...f, density: 340, comb: [0, 0.4, 0] })).put(e, 0, 0.17, 0.018, coat([0.020, 0.13, 0.006], 0.008, [0.42, 0.20, 0.17], [0.72, 0.42, 0.37], { density: 360, comb: [0, 0.3, 0] })));
  front.forEach((l) => b.put(l, 0, -0.08, 0, coat([0.030, 0.085, 0.034], 0.022, R, T, f)));
  back.forEach((l) => b.put(l, 0, 0.0, 0, coat([0.05, 0.08, 0.085], 0.034, R, T, f)).put(l, 0, -0.125, 0.045, coat([0.036, 0.028, 0.11], 0.018, [0.4, 0.33, 0.25], W, f)));
  return { ...b, pose: (m, set) => {
    const up = Math.max(-1, Math.min(1, m.air * 0.22));
    set(body, -up * 0.45 + (m.graze ? 0.1 : 0), 0, 0, 0, breath(m));
    set(head, m.headPitch + up * 0.4 + m.graze * 0.7, m.headYaw, 0, 0, -0.05 * m.graze);
    const tw = Math.max(0, Math.sin(m.time * 0.9 + m.seed * 13)) ** 12;
    set(ears[0]!, -0.18 - m.gait * 0.5 + Math.sin(m.time * 31) * 0.12 * tw, 0, -0.16);
    set(ears[1]!, -0.22 - m.gait * 0.5, 0, 0.16 + 0.2 * tw);
    for (const l of front) set(l, m.air ? -0.9 * Math.sign(up || 1) : 0, 0, 0);
    for (const l of back) set(l, m.air ? 1.0 : 0, 0, 0);
  } };
}

/** Red ones, and white ones where the snow never melts. */
const BRUSHES: { root: V3; tip: V3; ears: [V3, V3]; bib: V3; snout: V3; end: number }[] = [
  { root: [0.20, 0.052, 0.014], tip: [0.86, 0.33, 0.075], ears: [[0.012, 0.010, 0.010], [0.055, 0.045, 0.042]], bib: [0.5, 0.42, 0.33], snout: [0.28, 0.09, 0.03], end: 3 },
  { root: [0.56, 0.56, 0.57], tip: [0.94, 0.95, 0.96], ears: [[0.30, 0.30, 0.31], [0.70, 0.71, 0.73]], bib: [0.60, 0.60, 0.60], snout: [0.50, 0.50, 0.51], end: 0 },
];
function cindertail(c: (typeof BRUSHES)[number]): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.47, 0), head = b.bone(body, 0, 0.15, 0.33), legs = [[0.10, 0.23], [-0.10, 0.23], [0.10, -0.23], [-0.10, -0.23]].map(([x, z]) => b.bone(root, x!, 0.36, z!)), t1 = b.bone(body, 0, 0.06, -0.33), t2 = b.bone(t1, 0, 0, 0.33);
  const { root: R, tip: T, bib: W0, ears: [C0, C1] } = c, W: V3 = c.end ? [0.86, 0.77, 0.65] : [0.95, 0.95, 0.95], f: Partial<Skin> = { density: 270, clump: 0.55, second: W };
  b.put(body, 0, 0, 0, coat([0.135, 0.135, 0.32], 0.068, R, T, { ...f, pattern: 1, comb: [0, -0.25, -0.6], round: 0.075 }));
  b.put(body, 0, -0.015, 0.30, coat([0.10, 0.12, 0.05], 0.095, W0, W, { ...f, comb: [0, -0.7, 0.15] }));
  b.put(head, 0, 0.055, 0.09, coat([0.135, 0.115, 0.125], 0.045, R, T, { ...f, comb: [0, -0.15, -0.45], round: 0.05 }));
  b.add(both((s) => ({ bone: head, at: [s * 0.115, 0.005, 0.13], tilt: [0, s * 0.3, 0], skin: coat([0.035, 0.06, 0.05], 0.06, W0, W, { ...f, comb: [s * 0.5, -0.4, -0.5] }) })));
  b.put(head, 0, 0.0, 0.275, coat([0.055, 0.046, 0.085], 0.014, c.snout, T, { ...f, density: 340, pattern: 1, comb: [0, -0.1, -0.5] })).put(head, 0, 0.026, 0.367, bare([0.024, 0.019, 0.014], BLACK, { rough: 0.22 }));
  b.add(both((s) => ({ bone: head, at: [s * 0.093, 0.083, 0.224], skin: eye(0.030) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.088, 0.225, 0.045], tilt: [-0.1, s * -0.15, s * -0.14], skin: coat([0.046, 0.075, 0.018], 0.024, C0, C1, { ...f, density: 330, comb: [0, 0.5, 0] }) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.088, 0.215, 0.064], tilt: [-0.1, s * -0.15, s * -0.14], skin: coat([0.028, 0.055, 0.006], 0.022, W0, W, { ...f, comb: [0, 0.5, 0.2] }) })));
  for (const l of legs) b.put(l, 0, -0.17, 0, coat([0.038, 0.18, 0.042], 0.022, C0, C1, { ...f, density: 330 }));
  b.put(t1, 0, 0, 0.16, coat([0.075, 0.075, 0.18], 0.125, R, T, { ...f, density: 210, comb: [0, -0.1, 0.8], round: 0.05 })).put(t2, 0, 0, 0.13, coat([0.07, 0.07, 0.17], 0.13, R, T, { ...f, density: 210, pattern: c.end, comb: [0, -0.1, 0.8], round: 0.05 }));
  return { ...b, pose: (m, set) => {
    set(body, m.air * -0.05, 0, 0, 0, Math.abs(Math.sin(m.stride * 6)) * 0.025 * m.gait + breath(m));
    set(head, m.headPitch + m.graze * 0.8 - m.strike * 0.6, m.headYaw, 0, 0, -0.03 * m.gait);
    trot(m, legs[0]!, 6, 0.75, 0.36, set);
    const s = Math.sin(m.time * 1.6 + m.seed * 8);
    set(t1, 0.42 - m.gait * 0.36, Math.PI + s * 0.22, 0);
    set(t2, -0.25 + m.gait * 0.18, s * 0.28, 0);
  } };
}

function cragling(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.92, 0), top = b.bone(body, 0, 0.44, 0.02), arms = [1, -1].map((s) => b.bone(body, s * 0.56, 0.32, 0.02)), legs = [1, -1].map((s) => b.bone(root, s * 0.22, 0.46, 0));
  const rock = (half: V3, name: string, k = 1): Skin => bare(half, [k, k, k], { layer: mat(name), round: Math.min(...half) * 0.28 }), G0: V3 = [0.018, 0.036, 0.008], G1: V3 = [0.13, 0.215, 0.032], moss = (half: V3, fur: number): Skin => coat(half, fur, G0, G1, { density: 150, wool: 0.55, clump: 0.7, comb: [0, -0.35, 0], round: 0.03 });
  b.put(body, 0, 0, 0, rock([0.44, 0.38, 0.36], 'stone')).put(body, 0.06, 0.12, -0.30, rock([0.30, 0.24, 0.16], 'slate')).put(body, 0, 0.36, -0.05, moss([0.40, 0.035, 0.31], 0.11)).put(body, -0.30, -0.02, 0.33, moss([0.09, 0.13, 0.02], 0.06));
  b.put(top, 0, 0.17, 0, rock([0.31, 0.22, 0.29], 'mossy_rubble')).put(top, 0, 0.10, 0.27, rock([0.22, 0.10, 0.06], 'slate', 0.8)).put(top, 0.02, 0.385, 0, moss([0.27, 0.03, 0.25], 0.12));
  b.add(both((s) => ({ bone: top, at: [s * 0.115, 0.205, 0.292], skin: bare([0.055, 0.022, 0.012], [0.25, 0.85, 1.0], { glow: 7, rough: 0.2 }), tag: 'glow' })));
  arms.forEach((a, i) => b.put(a, 0, -0.18, 0, rock([0.13, 0.25, 0.14], i ? 'stone' : 'slate')).put(a, 0, -0.56, 0.03, rock([0.19, 0.17, 0.19], 'stone')).put(a, 0, 0.075, 0, moss([0.12, 0.02, 0.13], 0.09)));
  legs.forEach((l) => b.put(l, 0, -0.185, 0, rock([0.17, 0.275, 0.18], 'slate')));
  return { ...b, pose: (m, set) => {
    const p = m.stride * 3, a = 0.62 * Math.min(1, m.gait * 1.6);
    set(body, 0, Math.sin(p) * 0.1 * m.gait, Math.sin(p) * 0.05 * m.gait, 0, Math.abs(Math.cos(p)) * 0.05 * m.gait + breath(m));
    set(top, m.headPitch * 0.6, m.headYaw, 0);
    set(legs[0]!, Math.sin(p) * a, 0, 0); set(legs[1]!, -Math.sin(p) * a, 0, 0);
    const throwing = m.strike > 0 ? -2.7 * Math.sin(Math.min(1, m.strike * 1.6) * Math.PI * 0.5) + (m.strike > 0.62 ? (m.strike - 0.62) * 8.5 : 0) : 0;
    set(arms[0]!, throwing || -Math.sin(p) * a, 0, 0.08); set(arms[1]!, throwing * 0.9 || Math.sin(p) * a, 0, -0.08);
  } };
}

function puffcap(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.40, 0), cap = b.bone(body, 0, 0.36, 0), feet = [[0.13, 0.11], [-0.13, 0.11], [0.13, -0.11], [-0.13, -0.11]].map(([x, z]) => b.bone(root, x!, 0.16, z!));
  const S0: V3 = [0.36, 0.27, 0.17], S1: V3 = [0.72, 0.60, 0.43], C0: V3 = [0.16, 0.022, 0.012], C1: V3 = [0.50, 0.085, 0.035], W: V3 = [0.86, 0.76, 0.60];
  b.put(body, 0, 0.02, 0, coat([0.20, 0.30, 0.20], 0.022, S0, S1, { density: 280, comb: [0, -0.4, 0], round: 0.075 }));
  b.put(cap, 0, 0.13, 0, coat([0.47, 0.17, 0.47], 0.02, C0, C1, { density: 300, pattern: 6, second: W, comb: [0, -0.2, 0], round: 0.15 })).put(cap, 0, 0.33, 0, coat([0.29, 0.09, 0.29], 0.02, C0, C1, { density: 300, pattern: 6, second: W, comb: [0, -0.2, 0], round: 0.085 })).put(cap, 0, -0.045, 0, bare([0.40, 0.02, 0.40], [0.62, 0.48, 0.30], { rough: 0.7 }));
  b.put(body, 0, 0.235, 0, coat([0.24, 0.022, 0.24], 0.045, S0, W, { density: 240, comb: [0, -0.9, 0] }));
  // big round eyes with a glint in them, red cheeks and a smile
  b.add(both((s) => ({ bone: body, at: [s * 0.087, 0.088, 0.207], skin: bare([0.034, 0.047, 0.016], BLACK, { rough: 0.07, round: 0.016 }) })));
  b.add(both((s) => ({ bone: body, at: [s * 0.087 + 0.013, 0.110, 0.223], skin: bare([0.010, 0.012, 0.004], [0.92, 0.92, 0.88], { rough: 0.3 }) })));
  b.add(both((s) => ({ bone: body, at: [s * 0.145, 0.018, 0.196], skin: coat([0.028, 0.019, 0.010], 0.022, [0.50, 0.17, 0.12], [0.84, 0.42, 0.33], { density: 280, comb: [0, -0.4, 0] }) })));
  b.put(body, 0, 0.012, 0.215, bare([0.021, 0.0075, 0.009], [0.085, 0.022, 0.018], { rough: 0.5 }));
  b.add(both((s) => ({ bone: body, at: [s * 0.030, 0.021, 0.214], tilt: [0, 0, s * 0.65], skin: bare([0.014, 0.0075, 0.009], [0.085, 0.022, 0.018], { rough: 0.5 }) })));
  for (const f of feet) b.put(f, 0, -0.08, 0.01, coat([0.065, 0.08, 0.075], 0.02, S0, S1, { density: 280 }));
  return { ...b, pose: (m, set) => {
    // its face is on the stem: that turns to whoever it looks at, leans back to see more of them, and tilts now to one side, now to the other
    const p = m.stride * 7, tilt = m.beg * 0.19 * Math.tanh(2.4 * Math.sin(m.time * 1.25));
    set(body, m.headPitch * 0.7 + 0.08 * m.gait, m.headYaw * 0.6, Math.sin(p) * 0.09 * m.gait + tilt, 0, Math.abs(Math.sin(p)) * 0.03 * m.gait);
    set(cap, m.headPitch * 0.2 + Math.sin(m.time * 1.4) * 0.03, m.headYaw * 0.2, tilt * 0.6 - Math.sin(p) * 0.11 * m.gait, 0, 0.02 * Math.sin(m.time * 2.1) - clamp(m.air * 0.3, -0.06, 0.06));
    trot(m, feet[0]!, 7, 0.7, 0.16, set);
  } };
}

// ------------------------------------------------------------------ animals that get to know people

/** Grey, brown, pale and black wolves. */
export const BLACK_WOLF = 3;
const PELTS: [V3, V3, V3, V3][] = [ // root, tip, belly and cheeks, back
  [[0.085, 0.080, 0.078], [0.42, 0.40, 0.375], [0.80, 0.76, 0.69], [0.055, 0.050, 0.050]],
  [[0.095, 0.050, 0.026], [0.44, 0.275, 0.150], [0.76, 0.64, 0.48], [0.060, 0.032, 0.020]],
  [[0.34, 0.33, 0.32], [0.90, 0.88, 0.84], [0.93, 0.92, 0.90], [0.50, 0.49, 0.48]],
  [[0.011, 0.010, 0.013], [0.090, 0.082, 0.096], [0.250, 0.222, 0.215], [0.007, 0.007, 0.009]],
];
function wolf([R, T, W, D]: [V3, V3, V3, V3]): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.56, -0.02), head = b.bone(body, 0, 0.15, 0.36), legs = [[0.095, 0.24], [-0.095, 0.24], [0.095, -0.26], [-0.095, -0.26]].map(([x, z]) => b.bone(root, x!, 0.42, z!)), tail = b.bone(body, 0, 0.085, -0.31), jaw = b.bone(head, 0, -0.030, 0.185);
  const f: Partial<Skin> = { density: 260, clump: 0.65, second: W }, P0: V3 = [W[0] * 0.55, W[1] * 0.52, W[2] * 0.48];
  b.put(body, 0, -0.012, -0.12, coat([0.115, 0.125, 0.225], 0.062, R, T, { ...f, pattern: 1, comb: [0, -0.35, -0.65], round: 0.07 }));
  b.put(body, 0, 0.012, 0.17, coat([0.148, 0.158, 0.145], 0.115, R, T, { ...f, density: 215, clump: 0.85, pattern: 1, comb: [0, -0.35, -0.75], round: 0.075 }));
  b.put(body, 0, 0.128, -0.05, coat([0.070, 0.018, 0.26], 0.055, D, [T[0] * 0.55, T[1] * 0.52, T[2] * 0.5], { ...f, comb: [0, 0.05, -0.9] }));
  b.put(body, 0, -0.03, 0.305, coat([0.085, 0.115, 0.030], 0.105, P0, W, { ...f, comb: [0, -0.8, 0.2] }));
  b.put(head, 0, 0.055, 0.065, coat([0.118, 0.108, 0.105], 0.040, R, T, { ...f, comb: [0, -0.1, -0.5], round: 0.045 }));
  b.add(both((s) => ({ bone: head, at: [s * 0.108, 0.010, 0.080], tilt: [0, s * 0.35, 0], skin: coat([0.034, 0.066, 0.046], 0.062, P0, W, { ...f, comb: [s * 0.45, -0.45, -0.55] }) })));
  b.put(head, 0, 0.018, 0.240, coat([0.052, 0.042, 0.090], 0.014, R, T, { ...f, density: 340, pattern: 1, comb: [0, -0.05, -0.5] })).put(head, 0, 0.040, 0.336, bare([0.026, 0.021, 0.014], BLACK, { rough: 0.22 }));
  b.put(jaw, 0, -0.012, 0.052, coat([0.040, 0.014, 0.080], 0.010, P0, W, { ...f, density: 340 })).put(jaw, 0, 0.004, 0.070, bare([0.024, 0.005, 0.070], [0.55, 0.14, 0.13], { rough: 0.25 }), undefined, 'tame');
  b.add(both((s) => ({ bone: head, at: [s * 0.030, -0.030, 0.300], skin: bare([0.008, 0.016, 0.008], [0.78, 0.74, 0.62], { rough: 0.25 }), tag: 'mad' })));
  b.add(both((s) => ({ bone: head, at: [s * 0.092, 0.080, 0.166], skin: eye(0.025) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.0925, 0.082, 0.1665], skin: bare([0.0160, 0.031, 0.0285], [T[0] * 0.62, T[1] * 0.60, T[2] * 0.58], { rough: 0.85, round: 0.012 }), tag: 'lid' }))).add(both((s) => ({ bone: head, at: [s * 0.0940, 0.070, 0.1690], tilt: [0.25, 0, 0], skin: bare([0.0165, 0.0042, 0.0265], BLACK, { rough: 0.6 }), tag: 'lid' })));
  b.add(both((s) => ({ bone: head, at: [s * 0.0935, 0.081, 0.178], skin: bare([0.016, 0.009, 0.010], [0.95, 0.34, 0.05], { glow: 3, rough: 0.2 }), tag: 'gleam' })));
  b.add(both((s) => ({ bone: head, at: [s * 0.078, 0.200, 0.030], tilt: [-0.12, s * -0.12, s * -0.12], skin: coat([0.038, 0.062, 0.017], 0.024, D, T, { ...f, density: 330, comb: [0, 0.5, 0] }) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.078, 0.192, 0.047], tilt: [-0.12, s * -0.12, s * -0.12], skin: coat([0.022, 0.044, 0.006], 0.018, P0, W, { ...f, comb: [0, 0.5, 0.2] }) })));
  for (const [i, l] of legs.entries()) b.put(l, 0, -0.175, 0, coat([0.036, 0.185, 0.042], 0.024, R, T, { ...f, density: 320, pattern: 1 })).put(l, 0, -0.392, 0.022, coat([0.044, 0.026, 0.062], 0.014, P0, W, { ...f, density: 320 })).put(l, 0, -0.03, i < 2 ? 0 : -0.012, coat([0.050, 0.080, 0.064], 0.045, R, T, { ...f, comb: [0, -0.6, -0.3] }));
  b.put(tail, 0, 0, -0.16, coat([0.046, 0.046, 0.165], 0.088, R, T, { ...f, density: 215, comb: [0, -0.15, -0.85], round: 0.035 })).put(tail, 0, 0, -0.325, coat([0.036, 0.036, 0.030], 0.080, D, D, { ...f, comb: [0, -0.1, -0.8] }));
  const plate = (bone: number, x: number, y: number, z: number, h: V3, k = 1, tilt?: V3) => b.put(bone, x, y, z, bare(h, tone('leather', 0.40 * k, 0.185 * k, 0.125 * k).color as V3, { layer: mat('leather'), wool: 3.2, rough: 0.5, round: Math.min(...h) * 0.5 }), tilt, 'saddle');
  for (let i = 0; i < 4; i++) { // plates that lie over one another like those of the animal they came from
    const z = 0.235 - i * 0.150, big = i < 2 ? 1 : 0.80, k = i % 2 ? 0.72 : 1, y = i < 2 ? 0.012 : -0.012;
    plate(body, 0, y + 0.262 * big, z, [0.150 * big, 0.020, 0.088], k, [-0.10, 0, 0]);
    for (const s of [1, -1]) plate(body, s * 0.200 * big, y + 0.188 * big, z, [0.020, 0.086 * big, 0.086], k * 0.94, [-0.06, 0, s * 0.74]), plate(body, s * 0.242 * big, y + 0.040 * big, z, [0.018, 0.105 * big, 0.083], k * 0.86, [-0.04, 0, s * 0.06]);
  }
  plate(body, 0, 0.004, 0.440, [0.105, 0.120, 0.018], 0.9, [-0.22, 0, 0]); plate(head, 0, 0.196, 0.050, [0.072, 0.014, 0.078], 1, [0.10, 0, 0]); plate(head, 0, 0.140, 0.186, [0.062, 0.040, 0.012], 0.8, [-0.5, 0, 0]);
  for (const s of [1, -1]) b.put(body, s * 0.128, -0.172, 0.140, tan([0.010, 0.158, 0.022], 0.6), [0, 0, s * -0.92], 'saddle').put(body, s * 0.264, 0.085, 0.140, forged([0.010, 0.018, 0.018], BRASS), undefined, 'saddle');
  // the collar lies around the ruff, from behind the ears to the chest
  const band: Band = { bone: body, at: [0, 0.055, 0.290], tilt: [-0.52, 0, 0], flare: 0.2, radius: 0.0175, tag: [0.026, 0.032, 0.006] };
  return { ...b, band, knot: { bone: head, at: [0, 0.10, -0.06] }, pose: (m, set) => {
    const lie = m.nap ?? 0, sit = m.graze * (1 - lie), up = 1 - m.graze, turn = m.seed < 0.5 ? -1 : 1, wet = m.swell, w = Math.sin(m.time * 42) * 0.30 * wet, joy = m.bliss ?? 0, beat = Math.sin(m.time * 17), rub = Math.sin(m.time * 4.2 + m.seed * 6), wag = (m.tame ? Math.sin(m.time * (7 + 7 * m.mood)) * (0.25 + 0.4 * m.mood) : Math.sin(m.time * 1.3 + m.seed * 8) * 0.12) * (1 - joy) + beat * 0.85 * joy;
    // a hand on its head: it leans into that with closed eyes, and everything behind wags along
    set(body, m.air * -0.05 - 0.66 * sit, beat * 0.055 * joy, w + rub * 0.035 * joy, 0, Math.abs(Math.sin(m.stride * 5.2)) * 0.030 * m.gait * up + breath(m) * (1 + lie) - 0.155 * sit - 0.385 * lie, -0.03 * sit);
    set(head, m.headPitch * (1 - lie) + 0.60 * sit + 0.16 * lie - (m.mad ? 0.05 : 0) - m.strike * 0.5 - joy * (0.26 + 0.07 * Math.sin(m.time * 5.6)), m.headYaw * (1 - 0.4 * joy) * (1 - lie) + rub * 0.16 * joy + 0.38 * turn * lie, m.beg * 0.42 * (1 - joy) - w * 0.6 + rub * 0.24 * joy, 0, -0.05 * m.gait - (m.mad ? 0.05 : 0) + 0.02 * sit - 0.165 * lie, m.strike * 0.10 - 0.02 * sit + 0.03 * lie);
    set(jaw, 0.05 + (m.tame ? 0.16 + 0.05 * Math.sin(m.time * 9) : 0) * (0.35 + 0.65 * Math.min(1, m.gait + 0.4 * sit)) * (1 - lie) + (m.mad ? 0.16 : 0) + 0.7 * m.strike, 0, 0);
    // asleep it lies flat, with its chin on its paws
    if (m.graze <= 0.01) trot(m, legs[0]!, 5.2, 0.78, 0.42, set); else { for (const i of [0, 1]) set(legs[i]!, -0.10 * sit - 1.46 * lie, (i ? 0.10 : -0.10) * lie, 0, 0, -0.365 * lie, -0.045 * sit + 0.02 * lie); for (const i of [2, 3]) set(legs[i]!, -1.36 * sit - 1.44 * lie, (i === 2 ? -0.22 : 0.22) * sit + (i === 2 ? 0.16 : -0.16) * lie, 0, (i === 2 ? 0.05 : -0.05) * lie, -0.315 * sit - 0.365 * lie, 0.02 * sit + 0.04 * lie); }
    // a tame one carries its tail the higher the better it feels
    const lift = m.mad ? 0.05 : m.tame ? -1.05 + 1.45 * m.mood : -0.85 + 0.5 * m.gait;
    set(tail, -lift * up + (0.42 + 0.66) * sit - 0.52 * lie, wag * (1 - 0.9 * lie) + 1.05 * turn * lie, 0);
  } };
}

/** Pink, spotted and woolly pigs. */
const SWINE: { root: V3; tip: V3; second: V3; pattern: number; fur: number; wool: number; skin: V3 }[] = [
  { root: [0.52, 0.235, 0.195], tip: [0.93, 0.66, 0.58], second: [0.95, 0.72, 0.64], pattern: 1, fur: 0.020, wool: 0, skin: [0.66, 0.30, 0.255] },
  { root: [0.50, 0.235, 0.195], tip: [0.93, 0.68, 0.60], second: [0.060, 0.045, 0.042], pattern: 2, fur: 0.022, wool: 0, skin: [0.58, 0.27, 0.23] },
  { root: [0.30, 0.150, 0.070], tip: [0.88, 0.62, 0.36], second: [0.90, 0.70, 0.46], pattern: 1, fur: 0.075, wool: 0.75, skin: [0.36, 0.185, 0.150] },
];
function pig(c: (typeof SWINE)[number]): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.56, 0), head = b.bone(body, 0, 0.045, 0.42), legs = [[0.155, 0.27], [-0.155, 0.27], [0.155, -0.28], [-0.155, -0.28]].map(([x, z]) => b.bone(root, x!, 0.34, z!)), tail = b.bone(body, 0, 0.12, -0.44), ears = [1, -1].map((s) => b.bone(head, s * 0.125, 0.165, 0.035));
  const f: Partial<Skin> = { density: c.wool ? 170 : 190, clump: 0.7, wool: c.wool, second: c.second, comb: [0, -0.35, -0.7] }, hoof: V3 = [0.075, 0.048, 0.040];
  b.put(body, 0, 0, -0.02, coat([0.245, 0.235, 0.415], c.fur, c.root, c.tip, { ...f, pattern: c.pattern, round: 0.15 }));
  b.put(body, 0, 0.225, 0.04, coat([0.040, 0.016, 0.30], c.fur * 1.5 + 0.020, c.root, c.tip, { ...f, wool: 0, comb: [0, 0.4, -0.8] }));
  b.put(head, 0, 0.020, 0.105, coat([0.178, 0.168, 0.150], c.fur * 0.7, c.root, c.tip, { ...f, pattern: c.pattern === 1 ? 0 : c.pattern, round: 0.075 }));
  b.put(head, 0, -0.030, 0.285, bare([0.098, 0.076, 0.062], c.skin, { rough: 0.42, round: 0.030 })).put(head, 0, -0.022, 0.352, bare([0.106, 0.083, 0.014], c.skin.map((v) => v * 1.12) as V3, { rough: 0.34, round: 0.012 }));
  b.add(both((s) => ({ bone: head, at: [s * 0.040, -0.020, 0.3655], skin: bare([0.017, 0.026, 0.006], c.skin.map((v) => v * 0.25) as V3, { rough: 0.5 }) })));
  b.put(head, 0, -0.108, 0.262, bare([0.070, 0.020, 0.052], c.skin.map((v) => v * 0.9) as V3, { rough: 0.5, round: 0.015 }));
  b.add(both((s) => ({ bone: head, at: [s * 0.142, 0.062, 0.238], skin: eye(0.026) })));
  ears.forEach((e, i) => b.put(e, 0, 0.022, 0.045, coat([0.062, 0.012, 0.072], c.fur * 0.6, c.root, c.tip, { ...f, pattern: 0, comb: [0, 0, 0.5] }), [0.55, i ? 0.35 : -0.35, i ? 0.3 : -0.3]));
  for (const l of legs) b.put(l, 0, -0.125, 0, coat([0.074, 0.140, 0.082], c.fur * 0.8, c.root, c.tip, { ...f, pattern: c.pattern === 1 ? 0 : c.pattern, comb: [0, -0.7, -0.2] })).add(both((s) => ({ bone: l, at: [s * 0.036, -0.298, 0.008], skin: bare([0.031, 0.042, 0.068], hoof, { rough: 0.4 }) })));
  // a tail with a curl
  const curl: [number, number, number, number][] = [[0, 0.005, -0.035, 0.2], [0.030, 0.035, -0.055, 1.0], [0.020, 0.072, -0.050, 2.2], [-0.020, 0.068, -0.062, 3.6], [-0.018, 0.030, -0.085, 4.8]];
  for (const [x, y, z, r] of curl) b.put(tail, x, y, z, bare([0.013, 0.013, 0.030], c.skin.map((v) => v * 1.1) as V3, { rough: 0.55 }), [r * 0.4, r, 0]);
  saddle(b, body, 0.238, 0.252, 0.03, 0.78);
  girth(b, body, 0.23, -0.246, 0.256, 0.03);
  return { ...b, knot: { bone: head, at: [0, 0.02, -0.06] }, pose: (m, set) => {
    set(body, m.air * -0.04, 0, Math.sin(m.stride * 6.2) * 0.030 * m.gait, 0, Math.abs(Math.sin(m.stride * 6.2)) * 0.022 * m.gait + breath(m));
    set(head, m.headPitch * 0.8 + m.graze * 0.72 + Math.sin(m.time * 5) * 0.06 * m.graze - m.strike * 0.5, m.headYaw * 0.8, 0, 0, -0.10 * m.graze, 0.03 * m.graze);
    trot(m, legs[0]!, 6.2, 0.60, 0.34, set);
    const flick = Math.max(0, Math.sin(m.time * 0.8 + m.seed * 17)) ** 14;
    ears.forEach((e, i) => set(e, Math.sin(m.stride * 6.2) * 0.14 * m.gait + Math.sin(m.time * 27) * 0.22 * flick, 0, i ? -0.05 : 0.05));
    set(tail, 0, Math.sin(m.time * 6.5 + m.seed * 9) * 0.35, Math.sin(m.time * 6.5) * 0.15);
  } };
}

export const BODIES = { drumlin: drumlin(), lopkin: lopkin(), cindertail: cindertail(BRUSHES[0]!), cragling: cragling(), puffcap: puffcap(), wolf: wolf(PELTS[0]!), pig: pig(SWINE[0]!), ...HERD_BODIES, ...CAT_BODIES, ...LITTLE_BODIES, ...STEED_BODIES, ...NIGHT_BODIES, ...DEEP_BODIES, ...WATER_BODIES, ...FOLK_BODIES, ...CITIZEN_BODIES, ...GOLEM_BODIES, ...BANDIT_BODIES, ...GIANT_BODIES };
export type BodyKey = keyof typeof BODIES;
/** Those that come in several colours. */
export const LOOKS: Partial<Record<BodyKey, Body[]>> = { wolf: PELTS.map(wolf), pig: SWINE.map(pig), cindertail: BRUSHES.map(cindertail), ...HERD_LOOKS, ...CAT_LOOKS, ...LITTLE_LOOKS, ...STEED_LOOKS, ...NIGHT_LOOKS, ...DEEP_LOOKS, ...WATER_LOOKS, ...FOLK_LOOKS, ...CITIZEN_LOOKS, ...GOLEM_LOOKS, ...BANDIT_LOOKS };
/** How much of its size a creature shows: some are half as big as long as nobody comes too close. */
export const plump = (kind: string, swell: number) => (kind === 'pufferfish' ? 0.5 + 0.5 * swell : 1);
/** Where a rope is tied to those that do not say so themselves. */
const COLLAR: Partial<Record<BodyKey, { bone: number; at: V3 }>> = { drumlin: { bone: 2, at: [0, -0.10, 0.06] }, lopkin: { bone: 2, at: [0, -0.02, 0] }, cindertail: { bone: 2, at: [0, -0.04, 0] }, puffcap: { bone: 1, at: [0, 0.15, 0] } };

// ------------------------------------------------------------------ drawing

const pool = Array.from({ length: MOST }, () => new THREE.Matrix4()), euler = new THREE.Euler(), vec = new THREE.Vector3();
const COATS: Partial<Record<number, Skin>>[] = [];

/** How far a spot on the back of a creature has moved since it stood still, seen from the creature itself, and how far its trunk is tilted: nose down, and over to its right. */
export interface Sway { x: number; y: number; z: number; tip: number; roll: number }
const still = new THREE.Matrix4(), spine = [new THREE.Matrix4(), new THREE.Matrix4()];
export function swayOf(body: Body, m: Motion, y: number, z: number): Sway {
  const two = body.bones.slice(0, 2), { at } = two[1]!;
  poseBones(two, still, spine, (set) => body.pose(m, set));
  euler.setFromRotationMatrix(spine[1]!, 'YXZ');
  const { x: tip, z: roll } = euler, to = vec.set(-at[0], y - at[1], z - at[2]).applyMatrix4(spine[1]!);
  return { x: to.x, y: to.y - y, z: to.z - z, tip, roll };
}
/** Which bones anything hangs on, the trunk first. */
export const usedBones = (...on: readonly (readonly { bone: number }[])[]): readonly number[] => [...new Set(on.flat().map((p) => p.bone))].sort((a, b) => a - b);

/** Poses a creature and submits its boxes. `who` it is and how tall lets the picture stay sharp while it moves. */
export function drawBody(fur: FurRenderer, body: Body, m: Motion, root: THREE.Matrix4, light: PartLight, scale: number, hurt: number, glow: number, dye: (i: number) => [number, number, number] | null, who: object, tall: number, hidden = false) {
  poseBones(body.bones, root, pool, (set) => body.pose(m, set));
  const no = fur.movers.of(who, pool, (body.used ??= usedBones(body.pieces, body.plumes ?? [])), tall), shut = m.shut || (m.time * 0.27) % 1 < 0.035, { shape } = body;
  body.pieces.forEach((p, i) => {
    const { tag } = p;
    if ((tag === 'saddle' && !m.saddled) || (tag === 'tame' && !m.tame) || (tag === 'mad' && !m.mad) || (tag === 'gleam' && !m.mad && !m.gleam) || (tag === 'nock' && !(m.strike > 0 && m.strike < 0.86)) || (tag === 'flask' && !m.mad && !(m.strike > 0 && m.strike < 0.55)) || (tag === 'crop' && m.sheared) || (tag === 'last' && m.dye >= 0) || (tag === 'held' && !m.held) || (tag === 'calm' && m.mad) || (tag === 'rug' && m.dye < 0) || (tag === 'packs' && !m.packed) || (tag === 'lid' && !shut) || (tag === 'hat' && m.graze > 0.5) || (shape && (shape.folded ? tag === 'gown' || tag === 'hem' : tag === 'lap' && !shape.tight))) return;
    const at = place(p, pool);
    let skin = p.skin;
    if (tag === 'rug') { let of = RUGS.get(p); if (!of) RUGS.set(p, (of = [])); skin = of[m.dye] ??= woven(p.skin, dye(m.dye) ?? [0.6, 0.6, 0.6]); }
    if (p.tag === 'coat' && (m.sheared || m.dye >= 0)) {
      const key = (m.sheared ? 100 : 0) + m.dye + 1, cache = (COATS[key] ??= {});
      skin = cache[i + p.bone * 64] ??= makeCoat(p.skin, m.sheared, m.dye >= 0 ? dye(m.dye) : null);
    }
    if (tag === 'hem' && shape) skin = giveWay(p, shape.open, shape.wide);
    fur.add(at, skin, light, (m.seed + i * 0.137) % 1, hurt, glow, scale, hidden, false, no[p.bone], who);
  });
}
const RUGS = new WeakMap<Piece, Skin[]>();
const woven = (s: Skin, c: [number, number, number]): Skin => { const { color } = tone('wool', c[0] * s.root[0], c[1] * s.root[1], c[2] * s.root[2]); return { ...s, root: color as V3, tip: color as V3 }; };
/** Puts a tame creature's collar on. After `drawBody`, whose bones it hangs on. */
export function collar(fur: FurRenderer, body: Body, m: Motion, worn: Worn, light: PartLight, scale: number, dye: (i: number) => [number, number, number] | null, who: object, tall: number, now: number) {
  const { band } = body;
  if (band && m.tame) wear(worn, body, band, pool, fur, light, scale, dye(m.collar) ?? [0.6, 0.6, 0.6], fur.movers.of(who, pool, body.used!, tall)[band.bone]!, m.seed, now);
}
const sheet = new THREE.Matrix4(), lies = new THREE.Matrix4();
/** Spreads its feathers, if it has wings. After `drawBody`, whose bones they grow from. */
export function plumage(wings: Wings, fur: FurRenderer, body: Body, m: Motion, light: PartLight, hurt: number, who: object, tall: number) {
  const { plumes, fan } = body;
  if (!plumes || !fan) return;
  const no = fur.movers.of(who, pool, body.used!, tall);
  for (const { bone, side, card } of plumes) {
    const { bend, spread, narrow, sweep } = fan(m, card.sheet);
    wings.add(sheet.multiplyMatrices(pool[bone]!, lies.set(side * narrow, 0, -side * Math.sin(sweep), 0, 0, 1, 0, 0, 0, 0, Math.cos(sweep), 0, 0, 0, 0, 1)), card, light, bend, spread, m.seed, 1, hurt, no[bone]);
  }
}
const thing = new THREE.Matrix4(), shift = new THREE.Matrix4();
/** Draws what a creature holds, and whatever else people have around them while they are at work. `who` lets the picture stay sharp while it moves: one object for each of these things. */
export function handOver(boxes: BoxRenderer, body: Body, m: Motion, root: THREE.Matrix4, light: PartLight, who: object[]) {
  const { grip, shape } = body, key = m.held ? m.thing : null;
  if (!shape && !(grip && key)) return;
  poseBones(body.bones, root, pool, (set) => body.pose(m, set));
  if (shape) for (let i = 0; i < shape.many; i++) {
    const t = shape.things[i]!;
    thing.multiplyMatrices(pool[t.bone]!, t.at);
    boxes.add(thing, modelOf(t.key).boxes, light, t.moves ? { part: boxes.movers.one((who[i] ??= {}), thing, 0.4) } : undefined);
  } else if (grip && key) {
    const model = modelOf(key), size = grip.size * (model.pose === 'block' ? 0.8 : 1);
    thing.makeTranslation(...grip.at).premultiply(pool[grip.bone]!).multiply(shift.makeScale(size, size, size)).multiply(shift.makeTranslation(-0.5, -0.5, -0.5));
    boxes.add(thing, model.boxes, light, { part: boxes.movers.one((who[0] ??= {}), thing, 0.4) });
  }
}
/** A line or a string somebody has in their hands, from one place in the world to another. */
export interface Strung { a: THREE.Vector3; b: THREE.Vector3; loose: number; thick: boolean }
/** Finds out where those are of the one whose things were handed over last. False when there are none. */
export function strung(body: Body, root: THREE.Matrix4, out: Strung[]): boolean {
  const all = body.shape?.cords ?? [];
  out.length = Math.min(out.length, all.length);
  all.forEach((c, i) => { const s = (out[i] ??= { a: new THREE.Vector3(), b: new THREE.Vector3(), loose: 1, thick: false }); s.a.set(...c.from).applyMatrix4(root); s.b.set(...c.to).applyMatrix4(root); s.loose = c.loose; s.thick = c.thick; });
  return all.length > 0;
}
/** Where a rope around the neck of the creature that was drawn last is. */
export const knotOf = (kind: BodyKey, body: Body, out: THREE.Vector3): THREE.Vector3 => { const k = body.knot ?? COLLAR[kind]; return k ? out.set(...k.at).applyMatrix4(pool[k.bone]!) : out.setFromMatrixPosition(pool[1]!); };
function makeCoat(s: Skin, sheared: boolean, c: [number, number, number] | null): Skin {
  const o = { ...s };
  if (c) { o.tip = [c[0] * 0.95, c[1] * 0.95, c[2] * 0.95]; o.root = [c[0] * 0.42, c[1] * 0.42, c[2] * 0.42]; }
  if (sheared) { o.fur = 0.018; o.density = 260; o.wool = 0.25; o.root = [0.45, 0.33, 0.27]; o.tip = [0.72, 0.58, 0.48]; }
  return o;
}

/** Light for something that is at a point of the world, no matter in which cell: it goes over smoothly from one to the next. */
export function lightOn(world: { get(x: number, y: number, z: number): number; lightAt: World['lightAt']; shades?: World['shades'] }, x: number, y: number, z: number, out: PartLight): PartLight {
  const Y = Math.floor(y), { shades } = world;
  if (!shades) return entityLight(world.lightAt(Math.floor(x), Y, Math.floor(z)), out);
  const X = Math.floor(x - 0.5), Z = Math.floor(z - 0.5), u = x - 0.5 - X, w = z - 0.5 - Z, now = performance.now();
  let sum = 0;
  out.sky = out.warm = out.cool = out.r = out.g = out.b = 0;
  for (let i = 0; i < 4; i++) {
    const a = i & 1, b = i >> 1, k = (a ? u : 1 - u) * (b ? w : 1 - w);
    if (k < 0.02 || B.OPAQUE[world.get(X + a, Y, Z + b) & 255]) continue;
    const s = shades.at(X + a, Y, Z + b, now);
    out.sky += s.sky * k; out.warm += s.warm * k; out.cool += s.cool * k; out.r += s.r * k; out.g += s.g * k; out.b += s.b * k; sum += k;
  }
  if (!sum) return entityLight(world.lightAt(Math.floor(x), Y, Math.floor(z)), out); // stuck in a wall
  out.sky /= sum; out.warm /= sum; out.cool /= sum; out.r /= sum; out.g /= sum; out.b /= sum;
  return out;
}
const LEVEL = Float32Array.from({ length: 16 }, (_, i) => Math.pow(i / 15, 1.6));
/** Light of a voxel in the form the entity shaders expect. */
export function entityLight(at: { sky: number; block: number; warm?: number; cool?: number }, out: PartLight): PartLight {
  const s = LEVEL[at.sky]!, b = Math.sqrt(0.13 * s * 1.6);
  out.sky = s * 0.92; out.warm = (at.warm ?? at.block) / 15; out.cool = (at.cool ?? 0) / 15; out.r = b * 0.92; out.g = b; out.b = b * 0.7;
  return out;
}
