import { clamp } from '../../core/math.ts';
import type { Skin } from '../../render/fur.ts';
import { BLACK, BRASS, Builder, bare, both, breath, coat, felt, forged, tan, type Body, type V3 } from '../flesh.ts';
import { SORTS, sick } from './folk.ts';
import { aim, cloth, kin, lash, look, made, walk, type Kin } from './kin.ts';

const glow = (half: V3, c: V3, k: number): Skin => bare(half, c, { glow: k, rough: 0.25 });

// ------------------------------------------------------------------ bones

interface Bony { bone: V3; eyes: V3; cloth: V3; kind: 'wood' | 'rime' | 'mire' | 'dust' | 'soot' }
/** A yew bow in the left hand. It points along the arm, and stands upright when that is held out. */
function bow(k: Kin, wood: V3) {
  const h = k.arms[0]![1], w = (half: V3) => made('oak_bark', half, ...wood, { rough: 0.6 }), { b } = k;
  b.put(h, 0, -0.350, 0, tan([0.028, 0.030, 0.052], 0.7));
  for (const s of [1, -1]) b.put(h, 0, -0.366, s * 0.155, w([0.024, 0.023, 0.118]), [s * -0.16, 0, 0]).put(h, 0, -0.312, s * 0.345, w([0.020, 0.019, 0.098]), [s * -0.46, 0, 0]).put(h, 0, -0.262, s * 0.432, w([0.022, 0.018, 0.018]), [s * 0.1, 0, 0]);
  b.put(h, 0, -0.256, 0, bare([0.0065, 0.0065, 0.425], [0.80, 0.76, 0.64]));
  // the arrow on the string, as broad as it is in flight
  const x = 0.034, z = 0.012, vane: V3 = [0.80, 0.78, 0.70];
  b.put(h, x, -0.115, z, bare([0.014, 0.330, 0.014], [0.46, 0.31, 0.15]), undefined, 'nock').put(h, x, -0.470, z, bare([0.032, 0.040, 0.032], [0.34, 0.35, 0.38], { rough: 0.35 }), undefined, 'nock');
  for (const half of [[0.070, 0.060, 0.006], [0.006, 0.060, 0.070]] as V3[]) b.put(h, x, 0.145, z, bare(half, vane), undefined, 'nock');
}
function skeleton(c: Bony): Body {
  const soot = c.kind === 'soot', K = soot ? 1.18 : 1, k = kin({ hip: 0.86 * K, neck: 1.42 * K, shoulder: [0.225 * K, 0.47 * K], arm: [0.30 * K, 0.30 * K], leg: [0.43 * K, 0.43 * K], stance: 0.095 * K, jaw: [0, 0.045, 0.02] }), { b, body, head, jaw } = k;
  const B = (h: V3, m = 1): Skin => made('plaster', h, c.bone[0] * m, c.bone[1] * m, c.bone[2] * m, { rough: 0.62, round: Math.min(...h) * 0.7 }), rag = (h: V3, m = 1, o: Partial<Skin> = {}) => cloth(h, c.cloth[0] * m, c.cloth[1] * m, c.cloth[2] * m, o), at = (x: number, y: number, z: number): V3 => [x * K, y * K, z * K];
  // the trunk: hips, spine and an open cage of ribs
  b.put(body, ...at(0, 0.020, -0.005), B([0.120 * K, 0.042, 0.060])).add(both((s) => ({ bone: body, at: at(s * 0.105, 0.055, 0), tilt: [0, 0, s * -0.35], skin: B([0.030, 0.062, 0.066], 0.94) })));
  for (let i = 0; i < 6; i++) b.put(body, ...at(0, 0.095 + i * 0.079, -0.030 - 0.010 * Math.sin(i * 0.6)), B([0.030, 0.031, 0.034], 0.90 + (i % 2) * 0.1));
  for (let i = 0; i < 4; i++) {
    const y = 0.222 + i * 0.077, w = [0.118, 0.150, 0.162, 0.140][i]!, d = [0.074, 0.094, 0.098, 0.082][i]!;
    b.add(both((s) => ({ bone: body, at: at(s * w * 0.58, y + 0.014, d), tilt: [0, s * -0.22, s * 0.13], skin: B([w * 0.44 * K, 0.013, 0.011]) }))).add(both((s) => ({ bone: body, at: at(s * w, y + 0.004, 0.004), skin: B([0.012, 0.014, d * 0.92 * K]) }))).put(body, ...at(0, y - 0.004, -0.080), B([w * 0.92 * K, 0.013, 0.011], 0.92));
  }
  b.put(body, ...at(0, 0.350, 0.104), B([0.024, 0.130 * K, 0.013], 1.04)).put(body, ...at(0, 0.500, 0.012), B([0.205 * K, 0.022, 0.030])).put(body, ...at(0, 0.545, -0.010), B([0.030, 0.048, 0.030], 0.9));
  b.add(both((s) => ({ bone: body, at: at(s * 0.130, 0.430, -0.092), tilt: [0.1, 0, s * 0.2], skin: B([0.056, 0.080, 0.010], 0.96) })));
  // the skull
  b.put(head, 0, 0.215, -0.006, B([0.158, 0.128, 0.166], 1.05)).put(head, 0, 0.108, 0.080, B([0.108, 0.060, 0.082])).put(head, 0, 0.232, 0.150, B([0.146, 0.024, 0.026], 1.08)).add(both((s) => ({ bone: head, at: [s * 0.118, 0.128, 0.120], tilt: [0, s * 0.25, 0], skin: B([0.026, 0.024, 0.046], 1.02) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.068, 0.172, 0.158], tilt: [0, 0, s * 0.10], skin: bare([0.044, 0.037, 0.016], [0.010, 0.008, 0.008], { rough: 0.95 }) }))).put(head, 0, 0.112, 0.162, bare([0.013, 0.024, 0.008], [0.012, 0.010, 0.009], { rough: 0.95 }), [0, 0, 0.785]);
  b.add(both((s) => ({ bone: head, at: [s * 0.068, 0.172, 0.172], skin: glow([0.0145, 0.0130, 0.006], c.eyes, 7), tag: 'glow' })));
  for (let i = -2; i < 3; i++) b.put(head, i * 0.030, 0.046, 0.146 - Math.abs(i) * 0.006, B([0.0125, 0.020, 0.010], 1.15)).put(jaw, i * 0.028, 0.002, 0.120 - Math.abs(i) * 0.006, B([0.0115, 0.017, 0.009], 1.12));
  b.put(jaw, 0, -0.026, 0.062, B([0.092, 0.020, 0.072], 0.98)).add(both((s) => ({ bone: jaw, at: [s * 0.095, 0.020, 0.000], skin: B([0.012, 0.046, 0.026], 0.94) })));
  // long bones with knobs at their ends
  for (const [a, f] of k.arms) b.put(a, 0, 0, 0, B([0.042, 0.036, 0.042])).put(a, 0, -0.150 * K, 0, B([0.0225, 0.125 * K, 0.0225])).put(a, 0, -0.290 * K, 0, B([0.032, 0.026, 0.030])).add(both((s) => ({ bone: f, at: [s * 0.0165, -0.140 * K, 0], skin: B([0.0115, 0.120 * K, 0.0135], 0.97) }))).put(f, 0, -0.300 * K, 0, B([0.030, 0.032, 0.022])).add([-1, 0, 1].map((i) => ({ bone: f, at: [i * 0.019, -0.348 * K, 0.004] as V3, tilt: [-0.25, 0, 0] as V3, skin: B([0.0075, 0.032, 0.0085]) })));
  for (const [l, q] of k.legs) b.put(l, 0, -0.030, 0, B([0.040, 0.040, 0.040])).put(l, 0, -0.215 * K, 0, B([0.0265, 0.180 * K, 0.0265])).put(l, 0, -0.420 * K, 0.006, B([0.038, 0.034, 0.040], 1.05)).put(q, 0.007, -0.205 * K, 0, B([0.0195, 0.180 * K, 0.0205])).put(q, -0.022, -0.200 * K, -0.012, B([0.0085, 0.160 * K, 0.0085], 0.94)).put(q, 0, -0.400 * K, 0.036, B([0.040, 0.020, 0.086]));
  // what is left of its clothes
  b.put(body, ...at(0, 0.085, 0), tan([0.140 * K, 0.022, 0.086 * K], 0.55)).put(body, ...at(0.030, 0.085, 0.086), forged([0.022, 0.022, 0.008], BRASS));
  b.put(body, ...at(0.006, -0.062, 0.080), rag([0.070, 0.125, 0.008], 1, { cut: [-0.25, 0, 5] }), [0.08, 0, 0]).put(body, ...at(-0.010, -0.075, -0.082), rag([0.090, 0.140, 0.008], 0.85, { cut: [-0.2, 0, 5] }), [-0.06, 0, 0]);
  if (c.kind === 'wood' || c.kind === 'rime' || soot) { // a hood and what hangs from it
    b.put(head, 0, 0.352, -0.014, rag([0.172, 0.026, 0.166])).put(head, 0, 0.215, -0.178, rag([0.172, 0.140, 0.018], 0.9)).add(both((s) => ({ bone: head, at: [s * 0.170, 0.225, -0.040], tilt: [0, 0, s * 0.03], skin: rag([0.016, 0.130, 0.128], 0.95) }))).put(head, 0, 0.352, 0.140, rag([0.166, 0.022, 0.030], 1.1), [0.35, 0, 0]);
    b.put(body, ...at(0, 0.528, -0.030), rag([0.225 * K, 0.030, 0.112])).put(body, ...at(-0.020, 0.375, -0.118), rag([0.170 * K, 0.165 * K, 0.010], 0.85, { cut: [0.25, 0, 5.5] }), [0.12, 0, 0]).put(body, ...at(0.110, 0.200, -0.140), rag([0.060, 0.070, 0.008], 0.8), [0.16, 0, 0.14]);
  }
  const F0: V3 = [0.30, 0.38, 0.46], F1: V3 = [0.86, 0.94, 1.0], G0: V3 = [0.020, 0.040, 0.009], G1: V3 = [0.16, 0.26, 0.045];
  if (c.kind === 'rime') { // frost on everything that points up, ice on everything that hangs down
    const ice = (h: V3) => made('ice', h, 0.55, 0.75, 0.92, { rough: 0.12, clear: 0.35 });
    b.put(head, 0, 0.384, -0.010, coat([0.130, 0.008, 0.130], 0.024, F0, F1, { density: 320, comb: [0, 0, 0] })).add(both((s) => ({ bone: body, at: at(s * 0.170, 0.562, -0.030), skin: coat([0.050, 0.008, 0.080], 0.022, F0, F1, { density: 320, comb: [0, 0, 0] }) })));
    for (const [x, y, z, l] of [[-0.10, 0.17, 0.10, 0.050], [0.055, 0.185, 0.10, 0.070], [0.15, 0.21, 0, 0.055], [-0.15, 0.22, -0.03, 0.07]] as const) b.put(body, ...at(x, y - l, z), ice([0.009, l, 0.009]));
    for (const [, f] of k.arms) b.put(f, 0.020, -0.115, -0.022, ice([0.008, 0.045, 0.008]), [0.1, 0, 0]).put(f, 0, -0.040, 0, coat([0.034, 0.020, 0.030], 0.016, F0, F1, { density: 320 }));
    for (let i = -1; i < 2; i++) b.put(head, i * 0.075, 0.345 - 0.012, 0.176, ice([0.008, 0.030, 0.008]));
  }
  if (c.kind === 'mire') { // grown over, with mushrooms that somebody could pick
    const moss = (h: V3, l: number) => coat(h, l, G0, G1, { density: 190, clump: 0.8, comb: [0, -0.8, 0] }), cap: V3 = [0.42, 0.055, 0.030];
    b.put(head, -0.040, 0.345, -0.030, moss([0.110, 0.012, 0.120], 0.045)).put(body, ...at(0.100, 0.528, -0.010), moss([0.110, 0.012, 0.070], 0.060)).put(body, ...at(-0.060, 0.250, 0.092), moss([0.060, 0.060, 0.008], 0.040)).put(body, ...at(0, 0.060, 0), moss([0.150, 0.014, 0.095], 0.170));
    for (const [, f] of k.arms) b.put(f, 0, -0.045, 0, moss([0.028, 0.035, 0.026], 0.075));
    const shroom = (bone: number, x: number, y: number, z: number, q: number, tilt: V3) => b.put(bone, x, y + 0.045 * q, z, made('plaster', [0.016 * q, 0.050 * q, 0.016 * q], 0.72, 0.62, 0.46), tilt, 'crop').put(bone, x + tilt[2] * -0.09 * q, y + 0.100 * q, z + tilt[0] * 0.09 * q, coat([0.058 * q, 0.026 * q, 0.058 * q], 0.010, [0.16, 0.022, 0.012], cap, { density: 300, pattern: 6, second: [0.86, 0.76, 0.60], comb: [0, 0, 0] }), tilt, 'crop');
    shroom(head, 0.060, 0.350, 0.020, 1.15, [0.1, 0, -0.25]); shroom(head, 0.110, 0.330, -0.075, 0.75, [-0.2, 0, -0.5]); shroom(body, -0.170, 0.520, -0.02, 0.95, [0, 0, 0.35]);
  }
  if (c.kind === 'dust') { // a cloth against the sun and a scarf
    b.put(head, 0, 0.350, -0.010, rag([0.176, 0.030, 0.178])).put(head, 0, 0.290, 0.010, rag([0.186, 0.026, 0.186], 0.7)).put(head, 0, 0.170, -0.186, rag([0.150, 0.170, 0.012], 0.95, { cut: [0.15, 0, 5] }), [-0.06, 0, 0]);
    b.put(body, ...at(0, 0.548, 0.000), rag([0.105, 0.050, 0.100], 0.8)).put(body, ...at(0.080, 0.420, 0.128), rag([0.038, 0.115, 0.010], 0.9), [0, 0, 0.12]).put(body, ...at(0, 0.150, 0), rag([0.105, 0.030, 0.080], 0.75));
  }
  if (soot) { // a heavy blade of black stone instead of a bow
    const h = k.arms[1]![1], y = -0.375;
    b.put(h, 0, y, 0.020, tan([0.018, 0.022, 0.075], 0.5)).put(h, 0, y, 0.110, made('slate', [0.028, 0.055, 0.020], 0.07, 0.065, 0.07)).put(h, 0, y - 0.004, 0.440, made('basalt', [0.014, 0.046, 0.320], 0.045, 0.042, 0.047, { rough: 0.4 })).put(h, 0, y + 0.030, 0.740, made('basalt', [0.012, 0.030, 0.070], 0.045, 0.042, 0.047, { rough: 0.4 }), [0.5, 0, 0]);
    for (const z of [0.24, 0.42, 0.58]) b.put(h, 0, y - 0.006, z, glow([0.0155, 0.007, 0.030], [1.0, 0.30, 0.05], 2.2), undefined, 'glow');
    b.add(both((s) => ({ bone: body, at: at(s * 0.215, 0.525, 0), skin: made('basalt', [0.070, 0.040, 0.085], 0.07, 0.065, 0.07) })));
  } else {
    bow(k, [0.20, 0.105, 0.042]);
    b.put(body, ...at(-0.085, 0.340, -0.165), tan([0.050, 0.165, 0.044], 0.75), [0.05, 0, -0.42]).add([0, 1, 2].map((i) => ({ bone: body, at: [-0.158 + i * 0.024, 0.530 + (i % 2) * 0.02, -0.176 + (i % 2) * 0.02] as V3, tilt: [0.05, 0, -0.42] as V3, skin: coat([0.008, 0.032, 0.008], 0.012, [0.35, 0.33, 0.30], [0.82, 0.80, 0.72], { density: 300 }) })));
  }
  return { ...b, pose: (m, set) => {
    const [s] = walk(m, k, set, { rate: 3.4 / K, lean: soot ? 0.10 : 0.03 });
    look(m, k, set, Math.sin(m.stride * 3.4) * 0.05 * m.gait);
    set(jaw, 0.05 + 0.10 * Math.max(0, Math.sin(m.time * 2.3 + m.seed * 9)) * (0.3 + m.ire) + Math.abs(Math.sin(m.time * 14)) * 0.12 * m.ire * Math.max(0, Math.sin(m.time * 1.1)), 0, 0);
    if (soot) { const v = lash(m.strike), [a, f] = k.arms[1]!; set(a, -0.55 * m.ire - 2.1 * Math.max(0, v) + 0.9 * Math.min(0, v) + s * 0.4 * (1 - m.ire), 0, -0.10); set(f, -0.55 * m.ire - 0.2, 0, 0); } else aim(m, k, set);
  } };
}
const BONES: Bony[] = [
  { kind: 'wood', bone: [0.66, 0.60, 0.46], eyes: [1.0, 0.32, 0.05], cloth: [0.105, 0.115, 0.060] },
  { kind: 'rime', bone: [0.58, 0.68, 0.76], eyes: [0.35, 0.85, 1.0], cloth: [0.13, 0.19, 0.27] },
  { kind: 'mire', bone: [0.40, 0.42, 0.25], eyes: [0.75, 1.0, 0.25], cloth: [0.075, 0.065, 0.035] },
  { kind: 'dust', bone: [0.74, 0.58, 0.36], eyes: [1.0, 0.62, 0.15], cloth: [0.52, 0.42, 0.27] },
  { kind: 'soot', bone: [0.060, 0.055, 0.056], eyes: [1.0, 0.26, 0.04], cloth: [0.030, 0.026, 0.030] },
];

// ------------------------------------------------------------------ the walking dead

interface Dead { skin: V3; shirt: V3; legs: V3; hair: [V3, V3] | null; eyes: V3; kind: 'plain' | 'wraps' | 'tide' | 'frost' }
function zombie(c: Dead, spear = false): Body {
  const wraps = c.kind === 'wraps', K = wraps ? 1.05 : 1, k = kin({ hip: 0.80 * K, neck: 1.42 * K, shoulder: [0.285, 0.485 * K], arm: [0.28, 0.30], leg: [0.40 * K, 0.40 * K], stance: 0.115, jaw: [0, 0.070, -0.02] }), { b, body, head, jaw } = k;
  const [r, g, u] = c.skin, S = (h: V3, m = 1): Skin => (wraps ? cloth(h, r * m, g * m, u * m, { wool: 3.2 }) : made('clay', h, r * m, g * m, u * m, { rough: 0.72, wool: 1.6, round: Math.min(...h) * 0.4 })), shirt = (h: V3, m = 1, o: Partial<Skin> = {}) => cloth(h, c.shirt[0] * m, c.shirt[1] * m, c.shirt[2] * m, o), pants = (h: V3, m = 1) => cloth(h, c.legs[0] * m, c.legs[1] * m, c.legs[2] * m), dark: V3 = [r * 0.16, g * 0.15, u * 0.14];
  // trunk
  b.put(body, 0, 0.055, 0, pants([0.205, 0.090, 0.122])).put(body, 0, 0.345 * K, 0, shirt([0.232, 0.245, 0.138])).put(body, 0, 0.555 * K, 0, shirt([0.200, 0.040, 0.118], 0.92)).put(body, 0, 0.575 * K, 0.020, S([0.085, 0.050, 0.080], 0.9));
  if (wraps) { for (let i = 0; i < 6; i++) b.put(body, 0, 0.150 + i * 0.082, 0, S([0.238 - Math.abs(i - 3) * 0.004, 0.022, 0.146], i % 2 ? 0.72 : 1.05), [0, 0, (i % 2 ? 1 : -1) * 0.09]); b.put(body, 0.120, 0.060, 0.128, S([0.030, 0.150, 0.007], 0.9), [0.06, 0, 0.1]).put(body, -0.150, 0.180, -0.150, S([0.026, 0.170, 0.007], 0.8), [-0.1, 0, -0.1]).put(body, 0, 0.440, 0.146, forged([0.060, 0.060, 0.012], BRASS), [0, 0, 0.785]).put(body, 0, 0.440, 0.158, glow([0.020, 0.020, 0.006], c.eyes, 3), [0, 0, 0.785], 'glow'); } else {
    b.put(body, 0, 0.120, 0, tan([0.222, 0.018, 0.142], 0.5)); // a rope for a belt, and a torn hem
    for (const [x, l, z] of [[-0.16, 0.055, 0.135], [-0.03, 0.075, 0.138], [0.11, 0.048, 0.136], [0.17, 0.070, -0.132], [-0.08, 0.060, -0.134]] as const) b.put(body, x, 0.105 - l, z, shirt([0.052, l, 0.007], 0.85), [z > 0 ? 0.05 : -0.05, 0, x * 0.3]);
    b.put(body, 0.110, 0.420, 0.1385, S([0.052, 0.060, 0.004], 0.8), [0, 0, 0.2]).put(body, -0.10, 0.27, 0.140, shirt([0.055, 0.045, 0.005], 0.6), [0, 0, -0.1]); // a hole, and a patch
  }
  // head: a heavy brow, sunken eyes, a jaw that hangs
  b.put(head, 0, 0.245, 0, S([0.196, 0.165, 0.190])).put(head, 0, 0.302, 0.176, S([0.180, 0.034, 0.034], 0.94), [0.25, 0, 0]).put(head, 0, 0.125, 0.045, S([0.160, 0.045, 0.140], 0.96)).put(head, 0, 0.205, 0.204, S([0.030, 0.050, 0.034], 1.05));
  b.add(both((s) => ({ bone: head, at: [s * 0.088, 0.245, 0.184], skin: bare([0.052, 0.034, 0.012], dark, { rough: 0.9 }) }))).add(both((s) => ({ bone: head, at: [s * 0.088, 0.242 - (s > 0 ? 0.004 : 0), 0.194], skin: glow([s > 0 ? 0.024 : 0.020, 0.018, 0.007], c.eyes, c.kind === 'plain' ? 0.9 : 3), tag: 'glow' }))).add(both((s) => ({ bone: head, at: [s * 0.202, 0.225, -0.010], skin: S([0.018, 0.045, 0.034], 0.9) })));
  b.put(jaw, 0, -0.012, 0.115, S([0.142, 0.030, 0.092], 0.92)).put(jaw, 0, 0.020, 0.115, bare([0.120, 0.008, 0.080], [0.045, 0.012, 0.012], { rough: 0.7 }));
  for (const x of [-0.075, -0.020, 0.052]) b.put(jaw, x, 0.034, 0.190, bare([0.013, 0.018, 0.009], [0.55, 0.48, 0.30], { rough: 0.45 }));
  b.put(head, 0.050, 0.092, 0.182, bare([0.013, 0.017, 0.008], [0.55, 0.48, 0.30], { rough: 0.45 }));
  if (c.hair) b.put(head, -0.010, 0.412, -0.030, coat([0.160, 0.012, 0.135], c.kind === 'tide' ? 0.22 : 0.075, ...c.hair, { density: 170, clump: 0.9, comb: c.kind === 'tide' ? [0, -1.3, 0] : [0.35, 0.2, 0.3] })).put(head, 0.020, 0.300, -0.198, coat([0.140, 0.080, 0.008], c.kind === 'tide' ? 0.20 : 0.055, ...c.hair, { density: 170, clump: 0.9, comb: [0, -1.1, -0.2] }));
  // arms and legs
  k.arms.forEach(([a, f], i) => {
    if (wraps) b.put(a, 0, -0.12, 0, S([0.078, 0.165, 0.082])).put(f, 0, -0.13, 0, S([0.066, 0.150, 0.070], 0.92)).put(f, 0, -0.310, 0.010, made('clay', [0.054, 0.052, 0.056], 0.16, 0.105, 0.060)).put(f, i ? 0.045 : -0.045, -0.245, -0.050, S([0.007, 0.140, 0.026], 0.85), [0.2, 0, 0]).put(a, 0, -0.18, 0, S([0.083, 0.018, 0.087], 0.72), [0, 0, 0.12]).put(f, 0, -0.10, 0, S([0.071, 0.016, 0.075], 0.72), [0, 0, -0.14]);
    else b.put(a, 0, -0.080, 0, shirt([0.084, 0.115, 0.092])).put(a, 0, -0.225, 0, i ? S([0.066, 0.075, 0.070]) : shirt([0.080, 0.065, 0.088], 0.85)).put(f, 0, -0.130, 0, S([0.062, 0.150, 0.066])).put(f, 0, -0.315, 0.006, S([0.064, 0.050, 0.060], 0.94)).add([-1, 0, 1].map((q) => ({ bone: f, at: [q * 0.042, -0.385, 0.018] as V3, tilt: [-0.35, 0, q * 0.1] as V3, skin: S([0.016, 0.040, 0.018], 0.85) })));
  });
  k.legs.forEach(([l, q], i) => {
    if (wraps) { b.put(l, 0, -0.205, 0, S([0.094, 0.215, 0.100])).put(q, 0, -0.190, 0, S([0.080, 0.195, 0.086], 0.93)).put(q, 0, -0.385, 0.040, S([0.082, 0.034, 0.126], 0.85)); for (const y of [-0.12, -0.30]) b.put(l, 0, y, 0, S([0.099, 0.018, 0.105], 0.72), [0, 0, y * 0.5]); } else b.put(l, 0, -0.195, 0, pants([0.098, 0.210, 0.104])).put(q, 0, -0.130, 0, i ? pants([0.090, 0.130, 0.096], 0.9) : S([0.070, 0.180, 0.076])).put(q, 0, -0.290, 0, S([0.068, 0.090, 0.074])).put(q, 0, -0.372, 0.045, S([0.078, 0.030, 0.124], 0.92));
  });
  if (wraps) b.put(head, 0, 0.250, 0.186, forged([0.168, 0.158, 0.020], BRASS)).put(head, 0, 0.436, 0.030, forged([0.120, 0.030, 0.110], BRASS)).add(both((s) => ({ bone: head, at: [s * 0.075, 0.262, 0.209], skin: bare([0.044, 0.021, 0.004], BLACK, { rough: 0.9 }) }))).add(both((s) => ({ bone: head, at: [s * 0.075, 0.262, 0.2135], skin: glow([0.022, 0.011, 0.003], c.eyes, 5), tag: 'glow' }))).put(head, 0, 0.190, 0.214, forged([0.016, 0.058, 0.014], BRASS)).put(head, 0, 0.118, 0.208, bare([0.050, 0.007, 0.004], BLACK, { rough: 0.9 }));
  if (c.kind === 'tide') { // weed, shells and a torn net
    const W0: V3 = [0.012, 0.040, 0.020], W1: V3 = [0.075, 0.190, 0.070], weed = (h: V3, l: number) => coat(h, l, W0, W1, { density: 140, clump: 1, comb: [0, -1.4, 0] });
    b.put(body, 0.100, 0.590, 0.020, weed([0.120, 0.012, 0.100], 0.240)).put(body, 0, 0.125, 0, weed([0.215, 0.016, 0.135], 0.130)).put(k.arms[1]![1], 0, -0.060, 0, weed([0.060, 0.016, 0.064], 0.150));
    for (const [x, y, z, h] of [[-0.12, 0.40, 0.146, 0.026], [-0.17, 0.33, 0.144, 0.018], [0.15, 0.28, 0.146, 0.022]] as const) b.put(body, x, y, z, made('plaster', [h, h, 0.016], 0.52, 0.50, 0.42), [0, 0, 0.4]).put(body, x, y, z + 0.015, bare([h * 0.4, h * 0.4, 0.004], BLACK));
  }
  if (c.kind === 'frost') { // a collar of fur, an iron cap and a frozen beard
    const F0: V3 = [0.34, 0.40, 0.46], F1: V3 = [0.90, 0.95, 1.0];
    b.put(body, 0, 0.575, -0.010, coat([0.235, 0.045, 0.150], 0.095, [0.075, 0.060, 0.050], [0.36, 0.32, 0.29], { density: 190, clump: 0.8, comb: [0, -0.7, 0] })).put(head, 0, 0.420, -0.004, forged([0.204, 0.040, 0.198], [1.05, 1.12, 1.25])).put(head, 0, 0.372, 0, forged([0.210, 0.020, 0.204], [0.85, 0.90, 1.0])).put(head, 0, 0.330, 0.203, forged([0.020, 0.060, 0.012], [0.85, 0.90, 1.0]));
    b.put(jaw, 0, -0.040, 0.170, coat([0.120, 0.024, 0.030], 0.130, F0, F1, { density: 190, clump: 1, comb: [0, -1.2, 0.2] })).put(head, 0, 0.140, 0.196, coat([0.110, 0.016, 0.012], 0.060, F0, F1, { density: 200, clump: 1, comb: [0, -1.2, 0.2] }));
    b.add(both((s) => ({ bone: body, at: [s * 0.235, 0.640, 0], skin: coat([0.050, 0.006, 0.090], 0.020, F0, F1, { density: 300, comb: [0, 0, 0] }) })));
    if (spear) b.put(k.arms[1]![1], 0, -0.400, 0.010, made('ice', [0.075, 0.075, 0.075], 0.55, 0.75, 0.92, { rough: 0.15, clear: 0.3 }), [0.3, 0.4, 0.2], 'mad');
  }
  if (c.kind === 'tide' && spear) { // three barbs on a long shaft
    const h = k.arms[1]![1];
    b.put(h, 0, -0.340, 0.180, made('metal', [0.013, 0.013, 0.700], 0.30, 0.42, 0.36)).put(h, 0, -0.340, 0.900, made('metal', [0.085, 0.012, 0.014], 0.30, 0.42, 0.36));
    for (const x of [-0.075, 0, 0.075]) b.put(h, x, -0.340, 1.010 + (x ? 0 : 0.045), made('metal', [0.010, 0.010, 0.110], 0.42, 0.62, 0.55, { rough: 0.3 }));
  }
  return { ...b, pose: (m, set) => {
    const [s, , busy] = walk(m, k, set, { rate: 3.7, swing: 0.55, bend: 0.7, arms: 0.35, bob: 0.03, lean: 0.10 }), v = lash(m.strike, 0.4), sway = Math.sin(m.time * 1.3 + m.seed * 7), up = 0.25 + 0.75 * m.ire;
    // one shoulder hangs lower, and the head lolls
    set(k.body, 0.10 + 0.06 * busy, s * 0.10 * busy, 0.05 + s * 0.05 * busy, 0, (Math.abs(Math.cos(m.stride * 3.7)) * 0.03 - 0.015) * busy + breath(m) - (k.hip - 0.12) * m.sit);
    look(m, k, set, 0.13 + sway * 0.05 - s * 0.05 * busy, -0.04);
    set(jaw, 0.16 + 0.10 * sway + 0.22 * m.ire * Math.max(0, Math.sin(m.time * 2.1)) + 0.4 * Math.max(0, v), 0, 0);
    k.arms.forEach(([a, f], i) => {
      const d = i ? -1 : 1, throwing = spear && i === 1 && m.strike > 0 ? 1 : 0;
      set(a, throwing ? -2.7 + 2.0 * Math.max(0, m.strike - 0.42) * 1.7 : -1.36 * up + 0.10 * sway * d + d * s * 0.10 * busy - 0.75 * Math.max(0, v) - 0.55 * Math.min(0, v), d * -0.10 * up, d * 0.05);
      set(f, throwing ? -0.4 : -0.22 - 0.14 * d * sway - 0.25 * Math.max(0, v), 0, 0);
    });
  } };
}
const DEAD: Dead[] = [
  { kind: 'plain', skin: [0.205, 0.265, 0.150], shirt: [0.30, 0.215, 0.110], legs: [0.085, 0.075, 0.066], hair: [[0.17, 0.11, 0.04], [0.55, 0.42, 0.18]], eyes: [0.95, 0.85, 0.45] },
  { kind: 'plain', skin: [0.255, 0.275, 0.200], shirt: [0.090, 0.110, 0.135], legs: [0.140, 0.095, 0.055], hair: [[0.020, 0.016, 0.014], [0.095, 0.075, 0.062]], eyes: [0.95, 0.85, 0.45] },
  { kind: 'plain', skin: [0.180, 0.235, 0.165], shirt: [0.265, 0.075, 0.050], legs: [0.110, 0.105, 0.095], hair: null, eyes: [0.95, 0.85, 0.45] },
];
const MUMMY: Dead = { kind: 'wraps', skin: [0.60, 0.50, 0.34], shirt: [0.56, 0.46, 0.31], legs: [0.50, 0.41, 0.27], hair: null, eyes: [0.10, 0.95, 0.80] };
const TIDE: Dead = { kind: 'tide', skin: [0.120, 0.265, 0.250], shirt: [0.095, 0.120, 0.105], legs: [0.060, 0.080, 0.085], hair: [[0.012, 0.045, 0.024], [0.085, 0.215, 0.085]], eyes: [0.35, 1.0, 0.85] };
const FROST: Dead = { kind: 'frost', skin: [0.330, 0.425, 0.500], shirt: [0.100, 0.085, 0.080], legs: [0.120, 0.105, 0.095], hair: [[0.34, 0.40, 0.46], [0.90, 0.95, 1.0]], eyes: [0.45, 0.85, 1.0] };

// ------------------------------------------------------------------ whatever crawls

interface Eightlegs { root: V3; tip: V3; band: V3; eyes: V3; mark: V3 }
function spider(c: Eightlegs): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.46, 0), tail = b.bone(body, 0, 0.03, -0.16), jaws = [1, -1].map((s) => b.bone(body, s * 0.062, -0.045, 0.375)), legs: [number, number, number, number][] = [];
  const f: Partial<Skin> = { density: 200, clump: 0.35, second: c.mark }, hair = (h: V3, l: number, o: Partial<Skin> = {}) => coat(h, l, c.root, c.tip, { ...f, comb: [0, 0.1, -0.5], ...o });
  b.put(body, 0, 0.000, 0.060, hair([0.185, 0.110, 0.215], 0.040, { round: 0.08 })).put(body, 0, 0.020, 0.300, hair([0.140, 0.098, 0.075], 0.030, { round: 0.05 }));
  b.put(tail, 0, 0.075, -0.290, hair([0.255, 0.215, 0.310], 0.062, { round: 0.17, pattern: 4 })).put(tail, 0, -0.010, -0.585, hair([0.070, 0.050, 0.050], 0.030)).add(both((s) => ({ bone: tail, at: [s * 0.032, -0.010, -0.650], skin: bare([0.015, 0.015, 0.032], c.root, { rough: 0.5 }) })));
  // eight eyes, two of them big
  b.add(both((s) => ({ bone: body, at: [s * 0.052, 0.058, 0.382], skin: glow([0.031, 0.031, 0.012], c.eyes, 1.6), tag: 'glow' }))).add(both((s) => ({ bone: body, at: [s * 0.052, 0.060, 0.394], skin: bare([0.012, 0.014, 0.004], BLACK, { rough: 0.05 }) }))).add(both((s) => ({ bone: body, at: [s * 0.114, 0.072, 0.366], skin: glow([0.017, 0.017, 0.010], c.eyes, 1.6), tag: 'glow' }))).add(both((s) => ({ bone: body, at: [s * 0.036, 0.108, 0.360], skin: glow([0.014, 0.014, 0.012], c.eyes, 1.6), tag: 'glow' }))).add(both((s) => ({ bone: body, at: [s * 0.092, 0.112, 0.336], skin: glow([0.012, 0.012, 0.012], c.eyes, 1.6), tag: 'glow' })));
  jaws.forEach((j, i) => b.put(j, 0, -0.040, 0.012, hair([0.046, 0.062, 0.036], 0.018)).put(j, i ? 0.010 : -0.010, -0.125, 0.026, bare([0.012, 0.040, 0.014], [0.020, 0.012, 0.012], { rough: 0.12 }), [0.35, 0, 0]));
  [1, -1].forEach((s) => [0.72, 0.24, -0.26, -0.78].forEach((a, i) => {
    const h = b.bone(body, s * 0.150, 0.000, 0.190 - i * 0.105), q = b.bone(h, s * 0.430, 0, 0), e = b.bone(q, s * 0.440, 0, 0);
    legs.push([h, q, e, a]);
    b.put(h, s * 0.215, 0, 0, hair([0.225, 0.040, 0.043], 0.034, { comb: [s * 0.4, 0.2, 0] })).put(h, s * 0.425, 0, 0, coat([0.036, 0.043, 0.045], 0.030, c.band, c.band, { density: 240 })).put(q, s * 0.215, 0, 0, hair([0.215, 0.030, 0.032], 0.026, { comb: [s * 0.4, 0.2, 0] })).put(q, s * 0.425, 0, 0, coat([0.026, 0.031, 0.032], 0.020, c.band, c.band, { density: 240 })).put(e, s * 0.150, 0, 0, hair([0.150, 0.018, 0.019], 0.016)).put(e, s * 0.305, 0, 0, bare([0.018, 0.010, 0.010], BLACK, { rough: 0.2 }));
  }));
  // feelers beside the jaws
  const palps = [1, -1].map((s) => b.bone(body, s * 0.110, -0.035, 0.330));
  palps.forEach((p, i) => b.put(p, i ? -0.02 : 0.02, 0.010, 0.095, hair([0.021, 0.021, 0.100], 0.020), [0.2, 0, 0]).put(p, i ? -0.02 : 0.02, -0.050, 0.200, hair([0.019, 0.060, 0.020], 0.018), [0.3, 0, 0]));
  return { ...b, pose: (m, set) => {
    const p = m.stride * 5.2, busy = Math.min(1, m.gait * 4), v = m.strike > 0 ? Math.sin(Math.min(1, m.strike * 1.3) * Math.PI) : 0, climb = clamp(m.air * 4, -0.6, 0.9) * m.aloft;
    set(body, -climb - 0.30 * v, Math.sin(p) * 0.03 * busy, 0, 0, breath(m) * 1.5 + 0.05 * v + Math.abs(Math.sin(p)) * 0.015 * busy, 0.10 * v);
    set(tail, 0.10 + 0.05 * Math.sin(m.time * 1.7 + m.seed * 5) - 0.1 * v, 0, 0);
    legs.forEach(([h, q, e, a], i) => {
      const s = i < 4 ? 1 : -1, n = i % 4, ph = p + ((n + (i < 4 ? 0 : 1)) % 2) * Math.PI, step = Math.sin(ph) * 0.34 * busy, lift = Math.max(0, Math.cos(ph)) * 0.34 * busy + (n === 0 ? 0.75 * v + 0.35 * m.ire * (1 - busy) * Math.max(0, Math.sin(m.time * 3 + i)) : 0), idle = Math.sin(m.time * 1.3 + i * 2.1) * 0.02;
      set(h, 0, -s * (a + step), s * (0.62 + lift + idle)); set(q, 0, 0, -s * (1.30 + lift * 0.35)); set(e, 0, 0, -s * (0.42 - lift * 0.2));
    });
    jaws.forEach((j, i) => set(j, -0.5 * v - 0.15 * m.ire * (0.5 + 0.5 * Math.sin(m.time * 9)), 0, (i ? -1 : 1) * (0.05 + 0.3 * v)));
    palps.forEach((q, i) => set(q, Math.sin(m.time * 4.3 + i * 2) * 0.18 - 0.4 * v, 0, 0));
  } };
}
/** Plates one behind the other. */
function crawler(plate: (i: number) => Skin, feeler: V3, eyes: V3 | null): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), seg: number[] = [];
  for (let i = 0; i < 6; i++) seg.push(b.bone(i ? seg[i - 1]! : root, 0, i ? 0 : 0.075, i ? -0.088 : 0.170));
  seg.forEach((s, i) => { const w = [0.052, 0.082, 0.092, 0.078, 0.056, 0.032][i]!; const k = plate(i); b.put(s, 0, 0, -0.030, { ...k, half: [w, w * 0.62, 0.050], round: w * 0.3 }).put(s, 0, w * 0.45, -0.050, { ...k, half: [w * 0.72, w * 0.30, 0.044], round: w * 0.18 }); if (i && i < 5) b.add(both((q) => ({ bone: s, at: [q * (w + 0.016), -0.040, -0.02], tilt: [0, 0, q * 0.5], skin: bare([0.018, 0.006, 0.006], feeler) }))); });
  b.add(both((s) => ({ bone: seg[0]!, at: [s * 0.030, 0.026, 0.075], tilt: [-0.3, s * 0.45, 0], skin: bare([0.004, 0.004, 0.070], feeler) }))).add(both((s) => ({ bone: seg[0]!, at: [s * 0.030, 0.020, 0.022], skin: eyes ? glow([0.010, 0.010, 0.006], eyes, 5) : bare([0.010, 0.010, 0.006], BLACK, { rough: 0.05 }) }))).add([-1, 0, 1].map((s) => ({ bone: seg[5]!, at: [s * 0.030, 0.006, -0.140] as V3, tilt: [0, s * -0.35, 0] as V3, skin: bare([0.004, 0.004, 0.080], feeler) })));
  return { ...b, pose: (m, set) => { const p = m.stride * 13 + m.time * 0.8, a = 0.10 + 0.22 * Math.min(1, m.gait * 2); seg.forEach((s, i) => set(s, i ? Math.sin(p * 0.5 - i) * 0.05 : -0.2 * Math.sin(m.strike * Math.PI), Math.sin(p - i * 1.05) * a * (i ? 1 : 0.6), 0, i ? 0 : Math.sin(p) * 0.012, 0, i ? 0 : 0.06 * Math.sin(m.strike * Math.PI))); } };
}

// ------------------------------------------------------------------ a ray in the night sky

function nightkite(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.25, 0), jaw = b.bone(body, 0, -0.028, 0.340), wings = [1, -1].map((s) => { const w = b.bone(body, s * 0.130, 0.010, 0.040); return [w, b.bone(w, s * 0.620, 0, -0.020)] as const; }), tail = [b.bone(body, 0, 0.010, -0.360)];
  for (let i = 0; i < 3; i++) tail.push(b.bone(tail[i]!, 0, 0, -0.300));
  const R: V3 = [0.028, 0.036, 0.066], T: V3 = [0.155, 0.200, 0.330], P: V3 = [0.42, 0.50, 0.62], f: Partial<Skin> = { density: 260, second: P, pattern: 1, comb: [0, -0.05, -0.8] }, fringe: Partial<Skin> = { density: 170, clump: 0.95, comb: [0, -0.15, -1.3] }, E: V3 = [0.45, 1.0, 0.35];
  b.put(body, 0, 0, 0, coat([0.150, 0.068, 0.370], 0.026, R, T, { ...f, round: 0.055 })).put(body, 0, 0.010, 0.350, coat([0.120, 0.056, 0.100], 0.018, R, T, { ...f, round: 0.04 })).put(body, 0, 0.074, -0.030, coat([0.022, 0.020, 0.320], 0.055, R, P, { ...fringe, comb: [0, 0.3, -1.2] }));
  b.put(jaw, 0, -0.014, 0.050, coat([0.092, 0.014, 0.092], 0.010, P, P, { density: 300 })).put(jaw, 0, 0.004, 0.050, bare([0.080, 0.006, 0.084], [0.16, 0.03, 0.05]));
  for (const x of [-0.07, -0.025, 0.025, 0.07]) b.put(body, x, -0.050, 0.440, bare([0.007, 0.020, 0.007], [0.80, 0.78, 0.68], { rough: 0.3 }));
  b.add(both((s) => ({ bone: body, at: [s * 0.088, 0.036, 0.434], tilt: [0, 0, s * 0.35], skin: glow([0.030, 0.013, 0.012], E, 6), tag: 'glow' }))).add(both((s) => ({ bone: body, at: [s * 0.060, 0.090, 0.330], tilt: [-0.9, 0, s * -0.3], skin: coat([0.012, 0.060, 0.010], 0.014, R, T, { density: 280 }) })));
  wings.forEach(([w, o], i) => {
    const s = i ? -1 : 1;
    b.put(w, s * 0.310, 0, -0.010, coat([0.320, 0.026, 0.270], 0.018, R, T, { ...f, round: 0.024 })).put(w, s * 0.310, 0.006, 0.255, coat([0.330, 0.034, 0.034], 0.022, R, T, f)).put(w, s * 0.310, -0.004, -0.300, coat([0.300, 0.010, 0.030], 0.120, R, T, fringe)).put(w, s * 0.200, -0.030, -0.02, bare([0.012, 0.008, 0.230], P, { rough: 0.6 }));
    b.put(o, s * 0.260, 0, 0.020, coat([0.265, 0.019, 0.190], 0.016, R, T, { ...f, round: 0.018 })).put(o, s * 0.270, 0.004, 0.200, coat([0.280, 0.026, 0.028], 0.020, R, T, f), [0, s * -0.14, 0]).put(o, s * 0.250, -0.004, -0.190, coat([0.240, 0.008, 0.026], 0.130, R, T, fringe)).put(o, s * 0.580, 0, 0.060, coat([0.090, 0.013, 0.080], 0.050, R, T, { ...fringe, comb: [s * 0.8, 0, -0.9] }), [0, s * -0.35, 0]);
  });
  tail.forEach((t, i) => b.put(t, 0, 0, -0.150, coat([0.050 - i * 0.010, 0.026 - i * 0.005, 0.160], 0.020, R, T, f)));
  b.add(both((s) => ({ bone: tail[3]!, at: [s * 0.075, 0, -0.330], tilt: [0, s * -0.55, 0], skin: coat([0.030, 0.008, 0.130], 0.060, R, P, fringe) })));
  return { ...b, pose: (m, set) => {
    const dive = clamp(m.tilt * 1.4, 0, 1), beat = m.time * (4.2 - 1.6 * dive) + m.seed * 30, a = (0.36 + 0.20 * clamp(-m.tilt * 2, 0, 1)) * (1 - 0.8 * dive), v = m.strike;
    set(body, m.tilt, 0, clamp(m.veer * 0.18, -0.7, 0.7), 0, -Math.sin(beat) * 0.05 * (1 - dive));
    wings.forEach(([w, o], i) => { const s = i ? -1 : 1; set(w, 0, s * 0.55 * dive, s * (Math.sin(beat) * a + 0.10 - 0.05 * dive)); set(o, 0, s * 0.45 * dive, s * (Math.sin(beat - 0.9) * a * 1.25 + 0.06)); });
    tail.forEach((t, i) => set(t, Math.sin(beat - 1.2 - i * 0.7) * 0.13 - 0.03, Math.sin(m.time * 1.9 - i * 0.8) * 0.12, 0));
    set(jaw, 0.10 + 0.35 * dive + 0.5 * Math.sin(v * Math.PI), 0, 0);
  } };
}

// ------------------------------------------------------------------ jellies, drawn at their full size

const EYES = (b: Builder, bone: number, y: number, z: number, k: number, c: V3 = [0.02, 0.018, 0.012]) => b.add(both((s) => ({ bone, at: [s * 0.32 * k, y, z], skin: bare([0.105 * k, 0.125 * k, 0.035], c, { rough: 0.06, round: 0.03 }) }))).add(both((s) => ({ bone, at: [s * 0.32 * k + 0.035 * k, y + 0.055 * k, z + 0.036], skin: bare([0.028 * k, 0.030 * k, 0.008], [0.95, 0.95, 0.90], { rough: 0.3 }) })));
function slime(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.94, 0), core = b.bone(body, 0, -0.10, 0), J: V3 = [0.36, 0.50, 0.06], jelly = (h: V3, k: number, clear: number): Skin => bare(h, [J[0] * k, J[1] * k, J[2] * k], { rough: 0.07, clear, round: 0.22, density: 1, clump: 0.2 });
  b.put(body, 0, 0, 0, jelly([1.0, 0.92, 1.0], 1, 0.66)).put(core, 0, 0, 0, jelly([0.62, 0.56, 0.62], 0.62, 0.34));
  // what it has rolled over in its life
  const leaf = (x: number, y: number, z: number, t: V3, k: number, c: V3) => b.put(core, x, y, z, made('moss', [0.13 * k, 0.016, 0.20 * k], ...c), t);
  leaf(-0.62, 0.36, 0.40, [0.5, 0.3, 0.6], 1, [0.42, 0.16, 0.03]); leaf(0.66, -0.20, 0.30, [0.9, 0.9, 0.1], 0.9, [0.30, 0.20, 0.04]); leaf(0.30, 0.60, -0.46, [0.2, 1.8, 0.5], 1.1, [0.16, 0.24, 0.05]); leaf(-0.44, -0.50, -0.56, [1.3, 0.2, 0.7], 0.8, [0.40, 0.12, 0.03]);
  b.put(core, 0.56, 0.32, -0.30, made('oak_bark', [0.026, 0.300, 0.026], 0.12, 0.075, 0.04), [0.5, 0, 0.8]).put(core, -0.50, 0.02, -0.40, made('stone', [0.09, 0.07, 0.08], 0.18, 0.18, 0.18), [0.4, 0.6, 0.2]);
  EYES(b, body, 0.10, 0.985, 1).put(body, 0.02, -0.260, 0.990, bare([0.130, 0.030, 0.026], [0.05, 0.06, 0.012], { rough: 0.2 }));
  return { ...b, pose: (m, set) => { const w = Math.sin(m.time * 2.3 + m.seed * 11) * 0.02; set(body, m.headPitch * 0.15, 0, w); set(core, w * 2 + clamp(m.air * -0.15, -0.2, 0.2), Math.sin(m.time * 0.7 + m.seed * 5) * 0.25, -w * 3, 0, clamp(m.air * -0.35, -0.16, 0.16)); } };
}
function magmaSlime(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), layer = [0.26, 0.72, 1.18, 1.60].map((y) => b.bone(root, 0, y, 0)), crust = (h: V3, k = 1) => made('basalt', h, 0.075 * k, 0.055 * k, 0.050 * k, { wool: 1.1, round: 0.08 }), hot = (h: V3) => made('basalt', h, 1.0, 0.30, 0.035, { glow: 2.6, rough: 0.4 });
  b.put(layer[0]!, 0, 0, 0, crust([1.0, 0.235, 1.0])).put(layer[1]!, 0, 0, 0, crust([0.97, 0.205, 0.97], 1.2)).put(layer[2]!, 0, 0, 0, crust([1.0, 0.205, 1.0], 0.9)).put(layer[3]!, 0, 0.04, 0, crust([0.90, 0.200, 0.90], 1.15)).put(layer[0]!, 0, 0.23, 0, hot([0.86, 0.20, 0.86])).put(layer[1]!, 0, 0.23, 0, hot([0.86, 0.20, 0.86])).put(layer[2]!, 0, 0.21, 0, hot([0.82, 0.20, 0.82]));
  for (const [i, x, z, w, d] of [[0, 0.5, 1.0, 0.16, 0.01], [0, -1.0, -0.3, 0.01, 0.2], [3, 0.3, 0.9, 0.14, 0.01], [3, -0.2, -0.3, 0.3, 0.14]] as const) b.put(layer[i]!, x, i === 3 && d > 0.1 ? 0.24 : 0, z, hot([w, i === 3 && d > 0.1 ? 0.006 : 0.05, d]));
  b.add(both((s) => ({ bone: layer[2]!, at: [s * 0.34, 0.02, 0.995], tilt: [0, 0, s * 0.22], skin: glow([0.150, 0.070, 0.020], [1.0, 0.55, 0.08], 6), tag: 'glow' })));
  return { ...b, pose: (m, set) => { const up = clamp(m.aloft, 0, 1), sink = m.swell; layer.forEach((l, i) => set(l, 0, Math.sin(m.time * 1.1 + i) * 0.03, 0, 0, i * (0.12 * up - 0.055 * sink))); } };
}
function brimstone(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.46, 0), J: V3 = [0.98, 0.52, 0.02], jelly = (h: V3, k: number, clear: number): Skin => bare(h, [J[0] * k, J[1] * k, J[2] * k], { rough: 0.12, clear, round: 0.16, clump: 0.3 });
  b.put(body, 0, 0, 0, jelly([0.49, 0.44, 0.49], 1, 0.42)).put(body, 0, -0.30, 0, jelly([0.470, 0.13, 0.470], 0.55, 0.15)).put(body, 0, 0.01, 0, made('sandstone', [0.22, 0.20, 0.22], 1.0, 0.60, 0.05, { glow: 0.35, rough: 0.4, round: 0.06 }), [0.2, 0.5, 0.1], 'calm').put(body, 0, 0, 0, made('stone', [0.27, 0.27, 0.27], 0.45, 0.42, 0.36), undefined, 'held');
  // yellow crystals that have grown out of it in tufts, and pale crusts around them
  for (const [x, y, z, k, t] of [[0.26, 0.44, 0.10, 1.25, [0.15, 0.2, -0.35]], [0.33, 0.42, 0.24, 0.8, [0.45, 0.6, -0.5]], [0.15, 0.45, 0.22, 0.7, [0.5, 0.1, 0.1]], [-0.24, 0.45, -0.24, 1.5, [-0.3, 0.7, 0.25]], [-0.34, 0.41, -0.10, 0.9, [0, 0.3, 0.65]], [-0.10, 0.45, -0.34, 0.8, [-0.6, 0.2, 0.05]], [0.485, -0.10, -0.22, 0.9, [0, 0.4, -1.45]], [-0.485, -0.18, 0.20, 0.75, [0.1, 0.4, 1.45]]] as [number, number, number, number, V3][]) b.put(body, x, y, z, bare([0.036 * k, 0.092 * k, 0.036 * k], [1.0, 0.74, 0.06], { rough: 0.12, clear: 0.25, glow: 0.12 }), t);
  for (const [x, z, w, d] of [[0.25, 0.18, 0.17, 0.15], [-0.24, -0.23, 0.19, 0.17]] as const) b.put(body, x, 0.435, z, made('plaster', [w, 0.018, d], 0.95, 0.80, 0.32));
  EYES(b, body, 0.05, 0.482, 0.52, [0.10, 0.030, 0.012]).put(body, 0, -0.085, 0.487, bare([0.030, 0.012, 0.010], [0.22, 0.07, 0.02])).add(both((s) => ({ bone: body, at: [s * 0.040, -0.072, 0.487], tilt: [0, 0, s * 0.7], skin: bare([0.018, 0.010, 0.010], [0.22, 0.07, 0.02]) }))).add(both((s) => ({ bone: body, at: [s * 0.300, -0.050, 0.485], skin: bare([0.050, 0.030, 0.008], [0.95, 0.28, 0.06]) })));
  return { ...b, pose: (m, set) => { set(body, m.held ? m.stride * 2.1 : 0, 0, Math.sin(m.time * 2.6 + m.seed * 9) * 0.03); } };
}

// ------------------------------------------------------------------ witches and a tall stranger

function witch(): Body {
  const k = kin({ hip: 0.80, neck: 1.38, shoulder: [0.235, 0.465], arm: [0.27, 0.27], leg: [0.40, 0.40], stance: 0.09, jaw: [0, 0.05, 0.02] }), { b, body, head, jaw } = k, skirt = b.bone(k.root, 0, 0.80, 0), tip = b.bone(head, 0, 0.62, -0.02);
  const S = (h: V3, m = 1): Skin => made('clay', h, 0.50 * m, 0.39 * m, 0.25 * m, { rough: 0.6, wool: 1.4 }), robe = (h: V3, m = 1, o: Partial<Skin> = {}) => cloth(h, 0.085 * m, 0.045 * m, 0.105 * m, o), hat = (h: V3, m = 1) => felt(h, 0.040 * m, 0.036 * m, 0.046 * m), H0: V3 = [0.16, 0.15, 0.14], H1: V3 = [0.62, 0.60, 0.55];
  b.put(skirt, 0, -0.330, 0, robe([0.220, 0.400, 0.170], 1, { cut: [0.34, 0.12, 4.2], round: 0.06 })).put(skirt, 0, -0.700, 0, robe([0.292, 0.030, 0.226], 0.55)).put(skirt, 0, -0.360, 0.196, cloth([0.115, 0.300, 0.010], 0.20, 0.17, 0.10, { cut: [0.2, 0, 4] }), [-0.10, 0, 0]);
  b.put(body, 0, 0.250, 0, robe([0.205, 0.270, 0.135], 1, { round: 0.06 })).put(body, 0, 0.060, 0, tan([0.216, 0.024, 0.146], 0.7)).put(body, 0.020, 0.060, 0.146, forged([0.030, 0.030, 0.010], BRASS));
  for (const [x, z, c, t] of [[-0.150, 0.150, [0.15, 0.62, 0.12], 0.1], [-0.095, 0.158, [0.75, 0.10, 0.45], -0.05], [0.125, 0.154, [0.12, 0.42, 0.80], 0.08], [0.210, 0.040, [0.85, 0.42, 0.05], 0.12]] as [number, number, V3, number][]) b.put(body, x, -0.005, z, bare([0.022, 0.034, 0.022], c, { rough: 0.05, glow: 0.35 }), [0, 0, t]).put(body, x - t * 0.03, 0.040, z, made('oak_planks', [0.010, 0.014, 0.010], 0.30, 0.20, 0.10));
  b.put(body, 0, 0.505, 0.000, coat([0.235, 0.038, 0.150], 0.085, [0.050, 0.060, 0.026], [0.24, 0.27, 0.12], { density: 180, clump: 0.7, wool: 0.4, comb: [0, -0.8, 0] })).put(body, 0.050, 0.370, 0.146, coat([0.055, 0.110, 0.008], 0.050, [0.050, 0.060, 0.026], [0.24, 0.27, 0.12], { density: 180, clump: 0.7, comb: [0, -0.9, 0] }), [0, 0, 0.2]);
  // face
  b.put(head, 0, 0.215, 0.010, S([0.165, 0.165, 0.165])).put(head, 0, 0.198, 0.200, S([0.034, 0.036, 0.055], 1.08), [0.45, 0, 0]).put(head, 0, 0.150, 0.246, S([0.027, 0.036, 0.022], 1.02), [0.2, 0, 0]).put(head, 0.026, 0.178, 0.258, bare([0.010, 0.010, 0.008], [0.24, 0.13, 0.08])).put(head, 0, 0.288, 0.172, S([0.140, 0.022, 0.022], 0.86), [0.1, 0, 0]);
  b.add(both((s) => ({ bone: head, at: [s * 0.074, 0.240, 0.172], skin: bare([0.030, 0.020, 0.010], [0.85, 0.82, 0.70], { rough: 0.2 }) }))).add(both((s) => ({ bone: head, at: [s * 0.070, 0.240, 0.181], skin: glow([0.0125, 0.0155, 0.005], [0.35, 0.95, 0.20], 1.4), tag: 'glow' }))).add(both((s) => ({ bone: head, at: [s * 0.074, 0.268, 0.180], tilt: [0, 0, s * -0.35], skin: coat([0.034, 0.008, 0.008], 0.018, H0, H1, { density: 300 }) })));
  b.put(jaw, 0, 0.005, 0.105, S([0.090, 0.030, 0.082], 0.95)).put(jaw, 0, -0.018, 0.182, S([0.036, 0.024, 0.024], 1.03)).put(jaw, 0, 0.040, 0.176, bare([0.060, 0.006, 0.010], [0.20, 0.05, 0.05])).put(jaw, 0.022, 0.050, 0.182, bare([0.010, 0.013, 0.006], [0.75, 0.70, 0.50]));
  b.add(both((s) => ({ bone: head, at: [s * 0.168, 0.180, -0.030], skin: coat([0.012, 0.150, 0.120], 0.150, H0, H1, { density: 150, clump: 0.95, comb: [0, -1.4, 0.1] }) }))).put(head, 0, 0.180, -0.170, coat([0.150, 0.150, 0.012], 0.170, H0, H1, { density: 150, clump: 0.95, comb: [0, -1.4, -0.1] }));
  // a hat that has seen some weather
  b.put(head, 0, 0.392, 0.000, hat([0.330, 0.016, 0.320]), [0.05, 0, 0.03]).put(head, 0, 0.440, -0.004, hat([0.178, 0.050, 0.176], 1.1)).put(head, 0, 0.462, -0.002, tan([0.184, 0.020, 0.182], 1.3)).put(head, 0.020, 0.462, 0.180, forged([0.034, 0.030, 0.008], BRASS)).put(head, 0, 0.535, -0.010, hat([0.132, 0.062, 0.130], 1.05), [-0.10, 0, 0.05]).put(tip, 0.005, 0.030, -0.018, hat([0.088, 0.070, 0.086]), [-0.30, 0, 0.10]).put(tip, 0.030, 0.120, -0.070, hat([0.050, 0.062, 0.048], 1.1), [-0.75, 0, -0.25]).put(tip, 0.055, 0.160, -0.140, hat([0.026, 0.048, 0.026], 1.2), [-1.35, 0, -0.3]);
  b.put(head, -0.150, 0.530, -0.050, coat([0.010, 0.110, 0.022], 0.030, [0.05, 0.05, 0.07], [0.30, 0.32, 0.42], { density: 280, comb: [0, 0.6, -0.4] }), [-0.45, 0, 0.35]);
  for (const [a, f] of k.arms) b.put(a, 0, -0.110, 0, robe([0.078, 0.145, 0.086], 1.1)).put(f, 0, -0.095, 0, robe([0.086, 0.120, 0.098], 1, { cut: [0.30, 0, 5] })).put(f, 0, -0.215, 0, robe([0.108, 0.012, 0.122], 0.5)).put(f, 0, -0.265, 0.010, S([0.040, 0.046, 0.038])).add([-1, 0, 1].map((q) => ({ bone: f, at: [q * 0.026, -0.322, 0.022] as V3, tilt: [-0.4, 0, q * 0.12] as V3, skin: S([0.010, 0.034, 0.011], 0.9) })));
  const h = k.arms[1]![1];
  b.put(h, 0, -0.330, 0.050, bare([0.042, 0.050, 0.042], [0.30, 0.75, 0.16], { rough: 0.05, glow: 0.5, clear: 0.2 }), undefined, 'flask').put(h, 0, -0.268, 0.050, made('oak_planks', [0.016, 0.018, 0.016], 0.30, 0.20, 0.10), undefined, 'flask');
  for (const [, q] of k.legs) b.put(q, 0, -0.290, 0, cloth([0.050, 0.100, 0.055], 0.16, 0.12, 0.09)).put(q, 0, -0.365, 0.040, tan([0.066, 0.036, 0.108], 0.5)).put(q, 0, -0.350, 0.160, tan([0.034, 0.024, 0.034], 0.5), [-0.5, 0, 0]);
  return { ...b, grip: { bone: k.arms[0]![1], at: [0, -0.330, 0.060], size: 0.36 }, pose: (m, set) => {
    const [s, , busy] = walk(m, k, set, { rate: 4.4, swing: 0.5, bend: 0.6, arms: 0.4, lean: 0.10 }), v = m.strike, sip = m.graze, wind = Math.sin(m.time * 1.4 + m.seed * 8), up = v > 0 ? (v < 0.55 ? Math.sin((v / 0.55) * 1.57) : 1 - (v - 0.55) * 2.6) : 0;
    look(m, k, set, wind * 0.03, 0.10 - 0.42 * sip);
    set(skirt, -0.06 * busy + 0.02 * wind, s * 0.06 * busy, s * 0.05 * busy, 0, -(k.hip - 0.12) * m.sit);
    set(tip, 0.10 * wind - 0.15 * busy, 0, 0.12 * Math.sin(m.time * 1.1 + m.seed * 3) + s * 0.10 * busy);
    set(jaw, 0.05 + 0.12 * Math.max(0, Math.sin(m.time * 1.9 + m.seed * 5)) + 0.25 * (v > 0 ? 1 : 0), 0, 0);
    set(k.arms[0]![0], -0.50 - 0.15 * wind * (1 - sip) - 0.62 * sip, -0.25 - 0.62 * sip, 0.10); set(k.arms[0]![1], -1.05 - 0.95 * sip + 0.05 * sip * Math.sin(m.time * 14), 0, 0); // a bottle goes to her mouth
    set(k.arms[1]![0], -0.55 - 0.35 * m.ire - 1.9 * up + 0.2 * wind, 0.15, -0.10); set(k.arms[1]![1], -0.90 + 0.3 * m.ire - 0.4 * Math.max(0, up), 0, 0);
  } };
}
function lankin(): Body {
  const k = kin({ hip: 1.36, neck: 2.24, shoulder: [0.225, 0.780], arm: [0.68, 0.70], leg: [0.69, 0.67], stance: 0.10, jaw: [0, 0.095, -0.04] }), { b, body, head, jaw } = k, ears = [1, -1].map((s) => b.bone(head, s * 0.150, 0.330, -0.040));
  const R: V3 = [0.012, 0.010, 0.020], T: V3 = [0.072, 0.060, 0.115], M: V3 = [0.24, 0.20, 0.36], E: V3 = [0.80, 0.45, 1.0], f: Partial<Skin> = { density: 320, comb: [0, -0.7, 0] }, fur = (h: V3, l = 0.012, o: Partial<Skin> = {}) => coat(h, l, R, T, { ...f, ...o });
  b.put(body, 0, 0.080, 0, fur([0.120, 0.105, 0.085])).put(body, 0, 0.300, 0, fur([0.105, 0.160, 0.075])).put(body, 0, 0.590, 0, fur([0.170, 0.205, 0.105], 0.016, { round: 0.06 }));
  b.put(body, 0, 0.800, -0.010, coat([0.215, 0.050, 0.130], 0.170, R, M, { density: 170, clump: 0.95, comb: [0, -1.1, 0] })).put(body, 0, 0.640, 0.100, coat([0.080, 0.110, 0.014], 0.130, R, M, { density: 170, clump: 0.95, comb: [0, -1.2, 0.1] })).put(body, 0, 0.560, -0.108, coat([0.110, 0.200, 0.014], 0.140, R, M, { density: 170, clump: 0.95, comb: [0, -1.2, -0.1] }));
  b.put(head, 0, 0.055, 0, fur([0.052, 0.075, 0.052])).put(head, 0, 0.270, 0.000, fur([0.178, 0.140, 0.176], 0.010, { round: 0.06 })).put(head, 0, 0.142, 0.004, fur([0.166, 0.020, 0.164], 0.008));
  b.add(both((s) => ({ bone: head, at: [s * 0.092, 0.262, 0.182], tilt: [0, 0, s * 0.10], skin: glow([0.060, 0.013, 0.007], E, 6), tag: 'glow' }))).add(both((s) => ({ bone: head, at: [s * 0.096, 0.262, 0.187], skin: glow([0.022, 0.016, 0.006], [1.0, 0.86, 1.0], 9), tag: 'glow' })));
  b.put(jaw, 0, -0.024, 0.044, fur([0.160, 0.022, 0.158], 0.008)).put(jaw, 0, 0.004, 0.044, glow([0.130, 0.004, 0.130], [0.55, 0.20, 0.85], 1.6), undefined, 'mad');
  for (let i = -2; i < 3; i++) b.put(head, i * 0.058, 0.108, 0.158, bare([0.009, 0.020, 0.007], [0.70, 0.66, 0.76], { rough: 0.3 }), undefined, 'mad');
  ears.forEach((e, i) => b.put(e, (i ? -1 : 1) * 0.050, 0.040, -0.030, fur([0.018, 0.090, 0.036], 0.014), [-0.35, 0, (i ? 1 : -1) * 0.75]));
  for (const [a, q] of k.arms) b.put(a, 0, -0.030, 0, fur([0.055, 0.060, 0.058])).put(a, 0, -0.340, 0, fur([0.038, 0.330, 0.040])).put(q, 0, -0.300, 0, fur([0.034, 0.320, 0.036])).put(q, 0, -0.080, 0, coat([0.036, 0.060, 0.038], 0.060, R, M, { density: 200, clump: 0.9, comb: [0, -1, 0] })).put(q, 0, -0.655, 0.004, fur([0.044, 0.052, 0.030])).add([-1, 0, 1].map((s) => ({ bone: q, at: [s * 0.030, -0.780, 0.014] as V3, tilt: [-0.15, 0, s * 0.08] as V3, skin: fur([0.010, 0.090, 0.012], 0.006) })));
  for (const [l, q] of k.legs) b.put(l, 0, -0.330, 0, fur([0.046, 0.340, 0.050])).put(q, 0, -0.310, 0, fur([0.038, 0.330, 0.042])).put(q, 0, -0.080, 0, coat([0.040, 0.060, 0.042], 0.060, R, M, { density: 200, clump: 0.9, comb: [0, -1, 0] })).put(q, 0, -0.645, 0.050, fur([0.050, 0.024, 0.115]));
  return { ...b, knot: { bone: head, at: [0, 0.06, 0] }, pose: (m, set) => {
    const [s, , busy] = walk(m, k, set, { rate: 2.15, swing: 0.60, bend: 0.75, arms: 0.55, bob: 0.06, lean: 0.04 }), rage = m.ire, j = rage * 0.022, v = lash(m.strike), t = m.time * 47;
    set(k.body, 0.05 + 0.16 * rage * busy, s * 0.06 * busy, 0, Math.sin(t) * j, breath(m) * 2 + Math.abs(Math.cos(m.stride * 2.15)) * 0.05 * busy - (k.hip - 0.12) * m.sit, Math.cos(t * 1.3) * j);
    look(m, k, set, Math.sin(m.time * 0.6 + m.seed * 6) * 0.10 * (1 - rage) + Math.sin(t * 0.7) * j * 2);
    set(jaw, 0.55 * rage + 0.2 * Math.max(0, v), 0, 0, 0, -0.045 * rage);
    k.arms.forEach(([a, f], i) => { const d = i ? -1 : 1; set(a, -d * s * 0.32 * busy * (1 - rage) - 0.62 * rage - 1.4 * Math.max(0, v) - 0.6 * Math.min(0, v), 0, d * (0.05 + 0.10 * rage)); set(f, -0.10 - 0.55 * rage - 0.3 * Math.max(0, v), 0, 0); });
    ears.forEach((e, i) => { const d = i ? -1 : 1, q = Math.max(0, Math.sin(m.time * 0.9 + m.seed * 17 + i)) ** 14; set(e, -0.35 * rage + 0.15 * Math.sin(m.time * 30) * q, 0, d * (-0.15 * rage + 0.2 * q)); });
  } };
}

const TARANTULA: Eightlegs = { root: [0.022, 0.014, 0.011], tip: [0.150, 0.092, 0.060], band: [0.62, 0.225, 0.050], eyes: [1.0, 0.58, 0.10], mark: [0.55, 0.20, 0.05] }, CAVE: Eightlegs = { root: [0.010, 0.020, 0.026], tip: [0.060, 0.125, 0.150], band: [0.10, 0.48, 0.46], eyes: [0.25, 1.0, 0.85], mark: [0.10, 0.42, 0.42] };
const small = (body: Body, k: number): Body => ({ ...body, bones: body.bones.map((b) => ({ ...b, at: b.at.map((v) => v * k) as V3 })), pieces: body.pieces.map((p) => ({ ...p, at: p.at.map((v) => v * k) as V3, skin: { ...p.skin, half: p.skin.half.map((v) => v * k) as V3, round: p.skin.round * k, fur: p.skin.fur * k, density: p.skin.fur ? p.skin.density / Math.sqrt(k) : p.skin.density } })), pose: (m, set) => body.pose({ ...m, stride: m.stride / k }, (b, rx, ry, rz, dx = 0, dy = 0, dz = 0) => set(b, rx, ry, rz, dx * k, dy * k, dz * k)) });

const silver = (i: number): Skin => made('metal', [1, 1, 1], 0.36 + (i % 2) * 0.10, 0.38 + (i % 2) * 0.10, 0.42 + (i % 2) * 0.10, { rough: 0.35 }), violet = (i: number): Skin => made('crystal', [1, 1, 1], 0.20 + (i % 2) * 0.12, 0.07, 0.42 + (i % 2) * 0.16, { rough: 0.2, glow: 0.7 });
const zombies = DEAD.map((d) => zombie(d));
export const NIGHT_BODIES = {
  skeleton: skeleton(BONES[0]!), rimebones: skeleton(BONES[1]!), mirebones: skeleton(BONES[2]!), dustbones: skeleton(BONES[3]!), sootbones: skeleton(BONES[4]!),
  zombie: zombies[0]!, mummy: zombie(MUMMY), tidewalker: zombie(TIDE), draugr: zombie(FROST), moonstruck: sick(0),
  spider: spider(TARANTULA), cave_spider: small(spider(CAVE), 0.55), silverfish: crawler(silver, [0.45, 0.46, 0.48], null), glimmermite: crawler(violet, [0.40, 0.16, 0.70], [0.9, 0.5, 1.0]),
  nightkite: nightkite(), slime: slime(), magma_slime: magmaSlime(), brimstone: brimstone(), witch: witch(), lankin: lankin(),
};
export const NIGHT_LOOKS = { zombie: zombies, tidewalker: [NIGHT_BODIES.tidewalker, zombie(TIDE, true)], draugr: [NIGHT_BODIES.draugr, zombie(FROST, true)], moonstruck: Array.from({ length: SORTS }, (_, i) => sick(i)) };
