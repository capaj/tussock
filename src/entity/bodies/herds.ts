import { mat } from '../../data/materials.ts';
import type { Skin } from '../../render/fur.ts';
import { BLACK, bare, both, breath, coat, eye, forged, girth, saddle, tan, trot, BRASS, Builder, type Body, type V3 } from '../flesh.ts';
import { glow, made, mane, quad, stalk, swing, twitch } from './kin.ts';
import { packs } from './steeds.ts';

/** Goats, llamas, camels, and the shaggy cattle with and without mushrooms on their backs. */

const IVORY: V3 = [0.62, 0.53, 0.38], STRAW: V3 = [0.93, 0.90, 0.83];

/** Lives where it is steep, and puts its head down when it means it. */
function goat([R, T, H]: [V3, V3, V3]): Body {
  const q = quad({ mid: 0.70, legs: [0.125, 0.235, -0.255, 0.500, 0.235], neck: [0, 0.110, 0.300], head: [0, 0.215, 0.105], jaw: [0, -0.040, 0.075], ears: [0.085, 0.045, -0.015], tail: [0, 0.150, -0.365] }), { b, body, neck, head, jaw, ears, tail, legs } = q, f: Partial<Skin> = { density: 170, clump: 0.92, comb: [0, -1.0, -0.25] }, short: Partial<Skin> = { density: 300, clump: 0.4, comb: [0, -0.3, -0.5] };
  b.put(body, 0, 0, 0, coat([0.180, 0.195, 0.330], 0.105, R, T, { ...f, round: 0.10 })).put(body, 0, 0.180, 0, coat([0.030, 0.018, 0.330], 0.070, R, T, { ...f, comb: [0, 0.6, -0.7] })).put(body, 0, -0.010, 0.270, coat([0.150, 0.190, 0.085], 0.110, R, T, f));
  b.put(neck, 0, 0.085, 0.035, coat([0.085, 0.155, 0.098], 0.070, R, T, { ...f, round: 0.05 }), [0.42, 0, 0]).put(neck, 0, -0.035, 0.110, coat([0.055, 0.080, 0.022], 0.150, R, T, { ...f, comb: [0, -1.2, 0.1] }));
  b.put(head, 0, 0.022, 0.030, coat([0.080, 0.078, 0.092], 0.020, R, T, { ...short, round: 0.040 })).put(head, 0, -0.012, 0.165, coat([0.052, 0.050, 0.075], 0.012, R, T, { ...short, round: 0.026 })).put(head, 0, 0.006, 0.243, bare([0.034, 0.024, 0.010], [0.20, 0.115, 0.105], { rough: 0.35 })).put(head, 0, 0.098, 0.040, coat([0.050, 0.014, 0.040], 0.070, R, T, { ...f, comb: [0, 0.2, 1.0] }));
  b.put(jaw, 0, -0.012, 0.060, coat([0.040, 0.016, 0.075], 0.010, R, T, short)).put(jaw, 0, -0.030, 0.095, mane([0.020, 0.012, 0.014], 0.155, R, T, [0, -1.3, 0.05], { density: 210 }));
  // eyes with a bar across
  b.add(both((s) => ({ bone: head, at: [s * 0.077, 0.038, 0.076], skin: bare([0.010, 0.019, 0.021], [0.72, 0.42, 0.06], { rough: 0.08, round: 0.008 }) }))).add(both((s) => ({ bone: head, at: [s * 0.0845, 0.038, 0.076], skin: bare([0.004, 0.0065, 0.0155], BLACK, { rough: 0.08 }) })));
  ears.forEach((e, i) => { const s = i ? -1 : 1; b.put(e, s * 0.060, -0.005, 0, coat([0.066, 0.012, 0.026], 0.014, R, T, { ...short, comb: [s * 0.6, -0.2, 0] })).put(e, s * 0.055, -0.006, 0.018, bare([0.045, 0.006, 0.010], [0.50, 0.28, 0.25], { rough: 0.7 })); });
  // horns bent back over the neck; one breaks off now and then
  for (const s of [1, -1]) { const tag = s > 0 ? 'crop' : 'last', arc: [number, number, number, number, number][] = [[0.030, 0.120, 0.012, 0.030, -0.15], [0.036, 0.185, -0.012, 0.027, -0.55], [0.046, 0.232, -0.062, 0.024, -1.05], [0.058, 0.246, -0.122, 0.020, -1.60], [0.070, 0.226, -0.176, 0.015, -2.10]]; arc.forEach(([x, y, z, r, t], i) => b.put(head, s * (x + 0.006), y, z, bare([r, 0.040, r * 1.15], half(H, 1 - i * 0.10), { rough: 0.42 }), [t, 0, s * -0.12], tag).put(head, s * (x + 0.006), y - 0.012, z, bare([r + 0.003, 0.007, r * 1.15 + 0.003], half(H, 0.62), { rough: 0.5 }), [t, 0, s * -0.12], tag)); }
  legs.forEach(([u, l], i) => { const back = i > 1; b.put(u, 0, -0.075, back ? 0.006 : 0, coat([0.066, 0.150, back ? 0.092 : 0.072], 0.070, R, T, { ...f, round: 0.030 })).put(l, 0, -0.095, 0, coat([0.034, 0.130, 0.040], 0.016, R, T, { ...short, comb: [0, -0.7, 0] })).add(both((s) => ({ bone: l, at: [s * 0.021, -0.240, 0.010], skin: bare([0.019, 0.026, 0.046], [0.055, 0.045, 0.040], { rough: 0.4 }) }))); });
  b.put(tail[0]!, 0, 0.035, -0.020, coat([0.030, 0.050, 0.020], 0.055, R, T, { ...f, comb: [0, 0.4, -0.5] }));
  return { ...b, knot: { bone: neck, at: [0, 0.06, 0.03] }, pose: (m, set) => {
    const [s, , busy] = stalk(m, q, set, { rate: 4.6, reach: 0.95, bend: 1.0, bob: 0.030 }), ram = m.ire, butt = swing(m.strike), run = m.gait, paw = ram * (1 - Math.min(1, run * 4)) * Math.max(0, Math.sin(m.time * 7));
    if (paw > 0) { set(legs[0]![0], -0.55 * paw, 0, 0); set(legs[0]![1], 1.0 * paw, 0, 0); }
    set(body, 0.10 * ram + 0.09 * Math.sin(m.stride * 9.2) * run * busy - m.air * 0.030, 0, s * 0.03 * busy, 0, breath(m) + Math.abs(s) * 0.03 * busy);
    // its head bobs with every step; before a charge it points its forehead at whatever is in the way
    set(neck, -0.05 + 1.05 * m.graze + 0.80 * ram - 0.55 * butt + 0.07 * s * busy + m.headPitch * 0.4, m.headYaw * 0.5, 0, 0, -0.10 * m.graze - 0.06 * ram, 0.03 * m.graze);
    set(head, m.headPitch * 0.4 + 0.55 * m.graze + 0.35 * ram + 0.10 * Math.sin(m.time * 6) * m.graze - 0.30 * butt, m.headYaw * 0.5, 0.06 * Math.sin(m.time * 0.6 + m.seed * 8));
    set(jaw, 0.05 + 0.16 * m.graze * (0.5 + 0.5 * Math.sin(m.time * 9)) + 0.45 * m.swell, 0, 0);
    ears.forEach((e, i) => set(e, 0, (i ? -1 : 1) * 0.30 * ram, (i ? 1 : -1) * (0.15 + 0.30 * ram) + twitch(m, i, 0.8) * 0.35)); set(tail[0]!, 0.2 + 0.4 * run, twitch(m, 3, 0.6) * 0.5, 0);
  } };
}
function half(c: V3, k: number): V3 { return [c[0] * k, c[1] * k, c[2] * k]; }
const GOATS: [V3, V3, V3][] = [[[0.50, 0.46, 0.39], STRAW, [0.33, 0.27, 0.20]], [[0.085, 0.048, 0.026], [0.40, 0.255, 0.145], [0.20, 0.16, 0.12]], [[0.060, 0.060, 0.064], [0.265, 0.265, 0.275], [0.12, 0.11, 0.10]]];

interface Wool { root: V3; tip: V3; face: [V3, V3]; second?: V3; pattern?: number }
const LLAMAS: Wool[] = [
  { root: [0.42, 0.33, 0.21], tip: [0.92, 0.80, 0.60], face: [[0.36, 0.28, 0.18], [0.86, 0.72, 0.52]] },
  { root: [0.52, 0.49, 0.43], tip: [0.95, 0.93, 0.87], face: [[0.50, 0.46, 0.40], [0.93, 0.90, 0.84]] },
  { root: [0.095, 0.045, 0.022], tip: [0.42, 0.225, 0.115], face: [[0.050, 0.028, 0.018], [0.230, 0.135, 0.085]], second: [0.90, 0.85, 0.76], pattern: 1 },
  { root: [0.130, 0.128, 0.130], tip: [0.52, 0.51, 0.50], face: [[0.075, 0.072, 0.074], [0.330, 0.320, 0.315]], second: [0.88, 0.86, 0.82], pattern: 2 },
];
/** Woolly, proud, and it spits. `pack`: belongs to somebody who travels, and shows it. */
function llama(c: Wool, pack = false): Body {
  const q = quad({ mid: 1.02, legs: [0.150, 0.275, -0.290, 0.760, 0.370], neck: [0, 0.130, 0.345], head: [0, 0.640, 0.085], jaw: [0, -0.030, 0.085], ears: [0.050, 0.075, -0.030], tail: [0, 0.150, -0.420] }), { b, body, neck, head, jaw, ears, tail, legs } = q, f: Partial<Skin> = { density: 150, wool: 0.85, clump: 0.6, comb: [0, -0.35, -0.1], second: c.second ?? STRAW, pattern: c.pattern ?? 0 }, short: Partial<Skin> = { density: 300, clump: 0.35, comb: [0, -0.3, -0.4] }, [F0, F1] = c.face;
  b.put(body, 0, 0, 0, coat([0.230, 0.225, 0.370], 0.115, c.root, c.tip, { ...f, round: 0.14 })).put(body, 0, 0.020, 0.300, coat([0.190, 0.215, 0.115], 0.115, c.root, c.tip, { ...f, round: 0.10 }));
  b.put(neck, 0, 0.060, 0.010, coat([0.130, 0.160, 0.130], 0.105, c.root, c.tip, { ...f, pattern: 0, round: 0.07 }), [0.18, 0, 0]).put(neck, 0, 0.330, 0.045, coat([0.092, 0.240, 0.096], 0.085, c.root, c.tip, { ...f, pattern: 0, round: 0.055 }), [0.08, 0, 0]).put(neck, 0, 0.560, 0.065, coat([0.082, 0.080, 0.086], 0.070, c.root, c.tip, { ...f, pattern: 0, round: 0.05 }));
  b.put(head, 0, 0.035, 0.020, coat([0.088, 0.078, 0.092], 0.032, c.root, c.tip, { ...f, pattern: 0, round: 0.042 })).put(head, 0, 0.000, 0.155, coat([0.052, 0.046, 0.072], 0.012, F0, F1, { ...short, round: 0.024 })).put(head, 0, 0.108, 0.030, coat([0.060, 0.018, 0.050], 0.085, c.root, c.tip, { ...f, pattern: 0, comb: [0, 0.5, 0.5] }));
  b.put(head, 0, 0.004, 0.232, bare([0.036, 0.024, 0.009], [0.075, 0.045, 0.042], { rough: 0.4 })).add(both((s) => ({ bone: head, at: [s * 0.015, 0.010, 0.2415], tilt: [0, 0, s * 0.5], skin: bare([0.0055, 0.011, 0.002], BLACK, { rough: 0.6 }) }))).put(jaw, 0, -0.012, 0.055, coat([0.040, 0.016, 0.068], 0.011, F0, F1, short));
  // long lashes
  b.add(both((s) => ({ bone: head, at: [s * 0.090, 0.040, 0.085], skin: eye(0.034) }))).add(both((s) => ({ bone: head, at: [s * 0.100, 0.082, 0.085], tilt: [0, 0, s * 0.5], skin: coat([0.012, 0.004, 0.034], 0.022, [0.02, 0.015, 0.012], [0.05, 0.04, 0.035], { density: 240, comb: [s * 1.0, 0.3, 0] }) })));
  ears.forEach((e, i) => { const s = i ? -1 : 1; b.put(e, 0, 0.045, 0, coat([0.021, 0.052, 0.014], 0.012, F0, F1, { ...short, comb: [0, 0.5, 0] }), [0, 0, s * -0.12]).put(e, s * -0.008, 0.112, 0, coat([0.016, 0.032, 0.011], 0.011, F0, F1, { ...short, comb: [0, 0.6, 0] }), [0, 0, s * 0.30]).put(e, 0, 0.055, 0.013, bare([0.011, 0.044, 0.004], [0.42, 0.24, 0.21], { rough: 0.7 }), [0, 0, s * -0.10]); });
  legs.forEach(([u, l], i) => { const back = i > 1; b.put(u, 0, -0.110, back ? 0.004 : 0, coat([0.080, 0.200, back ? 0.110 : 0.088], 0.080, c.root, c.tip, { ...f, pattern: 0, comb: [0, -0.7, 0], round: 0.04 })).put(l, 0, -0.165, 0, coat([0.040, 0.190, 0.046], 0.020, F0, F1, { ...short, comb: [0, -0.7, 0] })).add(both((s) => ({ bone: l, at: [s * 0.023, -0.368, 0.022], skin: bare([0.021, 0.022, 0.054], [0.060, 0.045, 0.040], { rough: 0.45 }) }))); });
  b.put(tail[0]!, 0, -0.050, -0.030, coat([0.050, 0.090, 0.035], 0.095, c.root, c.tip, { ...f, pattern: 0 }));
  // a rug across its back, with stripes and fringes
  const y = 0.300, w = 0.312, rug = (x: number, yy: number, z: number, h: V3, k: V3 | number, tilt?: V3) => { const v: V3 = typeof k === 'number' ? [k, k, k] : k; b.put(body, x, yy, z, pack ? made('weave', h, ...v, { wool: 3 }) : { ...bare(h, v), layer: mat('wool'), wool: 2.4, round: Math.min(...h) * 0.4 }, tilt, pack ? undefined : 'rug'); };
  const [A, B, C]: (V3 | number)[] = pack ? [[0.07, 0.24, 0.36], [0.80, 0.42, 0.10], [0.62, 0.10, 0.07]] : [0.92, 0.45, 1.6];
  rug(0, y, 0, [w, 0.014, 0.265], A!); for (const z of [-0.200, 0.200]) rug(0, y + 0.005, z, [w * 0.99, 0.013, 0.024], B!); rug(0, y + 0.006, 0, [w * 0.98, 0.013, 0.050], C!);
  for (const s of [1, -1]) { rug(s * w, y - 0.170, 0, [0.013, 0.178, 0.265], A!); for (const z of [-0.200, 0.200]) rug(s * (w + 0.005), y - 0.170, z, [0.012, 0.177, 0.024], B!); rug(s * (w + 0.006), y - 0.170, 0, [0.012, 0.177, 0.050], C!); rug(s * (w + 0.004), y - 0.335, 0, [0.014, 0.018, 0.268], B!); for (let i = 0; i < 9; i++) rug(s * (w + 0.002), y - 0.382, -0.240 + i * 0.060, [0.006, 0.032, 0.011], i % 2 ? C! : B!); }
  packs(b, body, w - 0.008, 0.318, 0, 0.92);
  if (pack) { // a head-stall with tassels, and a bell
    b.put(head, 0, 0.004, 0.170, bare([0.060, 0.054, 0.012], [0.42, 0.075, 0.045], { layer: mat('wool'), wool: 3 })).put(head, 0, -0.012, 0.062, bare([0.098, 0.105, 0.011], [0.42, 0.075, 0.045], { layer: mat('wool'), wool: 3 })); for (const s of [1, -1]) b.put(head, s * 0.108, -0.055, 0.062, mane([0.010, 0.018, 0.010], 0.060, [0.30, 0.10, 0.02], [0.86, 0.45, 0.09], [0, -1.3, 0])).put(head, s * 0.108, -0.020, 0.062, bare([0.014, 0.012, 0.014], [0.07, 0.24, 0.36], { layer: mat('wool'), wool: 3 }));
    b.put(neck, 0, 0.120, 0.036, bare([0.170, 0.020, 0.168], [0.42, 0.075, 0.045], { layer: mat('wool'), wool: 3, round: 0.018 }), [0.18, 0, 0]).put(neck, 0, 0.040, 0.215, forged([0.030, 0.036, 0.024], BRASS));
  }
  return { ...b, knot: { bone: neck, at: [0, 0.42, 0.05] }, pose: (m, set) => {
    const [s, , busy] = stalk(m, q, set, { rate: 3.0, reach: 0.72, bend: 0.85, bob: 0.035 }), v = m.strike, back = v > 0 ? (v < 0.45 ? Math.sin((v / 0.45) * Math.PI / 2) : Math.max(0, 1 - (v - 0.45) * 6)) : 0, forth = v > 0.45 ? Math.max(0, 1 - Math.abs(v - 0.62) * 4) : 0, run = m.gait;
    set(body, 0.04 * Math.sin(m.stride * 6) * run * busy, 0, s * 0.025 * busy, 0, breath(m) + Math.abs(s) * 0.025 * busy);
    set(neck, 0.10 + 0.05 * s * busy + 0.30 * run + 1.75 * m.graze - 0.30 * back + 0.35 * forth - 0.10 * m.ire + m.headPitch * 0.2, m.headYaw * 0.35, 0, 0, -0.06 * m.graze);
    set(head, -0.10 - 0.05 * s * busy - 0.25 * run + m.headPitch * 0.7 - 0.85 * m.graze - 0.35 * back + 0.10 * forth - 0.12 * m.ire + 0.06 * Math.sin(m.time * 5) * m.graze, m.headYaw * 0.65, 0.05 * Math.sin(m.time * 0.8 + m.seed * 7));
    // it always chews on something
    set(jaw, 0.05 + 0.05 * Math.sin(m.time * 5.5 + m.seed * 9) + 0.35 * forth, 0.07 * Math.sin(m.time * 2.75), 0);
    const flat = Math.max(m.ire, back); ears.forEach((e, i) => set(e, 0.10 - 0.95 * flat - 0.2 * run + twitch(m, i, 0.7) * 0.4, 0, (i ? 1 : -1) * 0.14)); set(tail[0]!, 0.20 + 0.25 * run, Math.sin(m.time * 1.4 + m.seed * 5) * 0.16, 0);
  } };
}

/** Two humps with a seat between them. `grave`: it lies in the sand and should stay there. */
function camel(grave = false): Body {
  const q = quad({ mid: 1.46, legs: [0.225, 0.430, -0.440, 1.160, 0.570], neck: [0, 0.000, 0.560], head: [0, 0.690, 0.560], jaw: [0, -0.050, 0.110], ears: [0.085, 0.085, -0.045], tail: [0, 0.130, -0.640], links: [[0, -0.300, -0.030]] }), { b, body, neck, head, jaw, ears, tail, legs } = q;
  const R: V3 = grave ? [0.115, 0.092, 0.062] : [0.300, 0.170, 0.072], T: V3 = grave ? [0.400, 0.345, 0.245] : [0.860, 0.600, 0.320], D0: V3 = grave ? [0.045, 0.036, 0.026] : [0.110, 0.055, 0.026], D1: V3 = grave ? [0.180, 0.150, 0.110] : [0.430, 0.250, 0.125], f: Partial<Skin> = { density: 220, clump: 0.55, comb: [0, -0.7, -0.3], ...(grave ? { second: [0.13, 0.05, 0.042] as V3, pattern: 2 } : {}) }, long = (h: V3, l: number, comb: V3 = [0, -1.1, 0.05]): Skin => mane(h, l, D0, D1, comb, { density: grave ? 90 : 170 });
  b.put(body, 0, 0, 0, coat([0.310, 0.300, 0.520], 0.050, R, T, { ...f, round: 0.20 })).put(body, 0, 0.000, 0.470, coat([0.250, 0.275, 0.170], 0.055, R, T, { ...f, round: 0.12 })).put(body, 0, 0.030, -0.480, coat([0.270, 0.270, 0.180], 0.050, R, T, { ...f, round: 0.13 }));
  // the humps lean a little, each its own way
  for (const [z, s] of [[0.400, 1], [-0.430, -1]] as const) b.put(body, 0.008 * s, 0.350, z, coat([0.165, 0.130, 0.150], 0.060, R, T, { ...f, comb: [0, -0.8, 0], round: 0.08 })).put(body, 0.020 * s, 0.500, z, coat([0.105, 0.085, 0.100], 0.055, R, T, { ...f, comb: [0, 0.3, 0], round: 0.05 }), [0, 0, -0.08 * s]).put(body, 0.032 * s, 0.590, z, long([0.050, 0.020, 0.060], 0.085, [0.4 * s, 0.7, -0.4]));
  // the neck goes down first and then up
  b.put(neck, 0, 0.015, 0.110, coat([0.150, 0.185, 0.160], 0.050, R, T, { ...f, round: 0.08 }), [-0.45, 0, 0]).put(neck, 0, 0.150, 0.345, coat([0.112, 0.150, 0.170], 0.045, R, T, { ...f, pattern: 0, round: 0.065 }), [-0.75, 0, 0]).put(neck, 0, 0.420, 0.480, coat([0.092, 0.230, 0.100], 0.040, R, T, { ...f, pattern: 0, round: 0.055 }), [0.14, 0, 0]).put(neck, 0, 0.625, 0.525, coat([0.086, 0.090, 0.092], 0.038, R, T, { ...f, pattern: 0, round: 0.05 }));
  b.put(neck, 0, 0.050, 0.420, long([0.045, 0.022, 0.130], 0.170), [-0.55, 0, 0]).put(neck, 0, 0.330, 0.585, long([0.040, 0.200, 0.018], 0.120, [0, -1.1, 0.3]), [0.14, 0, 0]);
  b.put(head, 0, 0.022, 0.030, coat([0.100, 0.095, 0.130], 0.024, R, T, { ...f, pattern: 0, comb: [0, -0.2, -0.5], round: 0.05 })).put(head, 0, -0.012, 0.225, coat([0.070, 0.066, 0.100], 0.014, R, T, { ...f, pattern: 0, density: 300, comb: [0, -0.2, -0.4], round: 0.034 })).put(head, 0, -0.030, 0.318, coat([0.074, 0.056, 0.030], 0.012, R, T, { ...f, pattern: 0, density: 300, round: 0.024 })).put(head, 0, 0.118, -0.020, long([0.050, 0.018, 0.060], 0.075, [0, 0.5, 0.5]));
  b.add(both((s) => ({ bone: head, at: [s * 0.030, 0.000, 0.3475], tilt: [0, 0, s * 0.8], skin: bare([0.0065, 0.018, 0.003], BLACK, { rough: 0.6 }) }))).put(jaw, 0, -0.026, 0.110, coat([0.058, 0.024, 0.115], 0.014, R, T, { ...f, pattern: 0, density: 300 })).put(jaw, 0, -0.022, 0.212, bare([0.050, 0.022, 0.018], [0.32, 0.18, 0.13], { rough: 0.55 }));
  if (grave) b.add(both((s) => ({ bone: head, at: [s * 0.098, 0.045, 0.108], skin: bare([0.012, 0.030, 0.034], [0.030, 0.018, 0.014], { rough: 0.8 }) }))).add(both((s) => ({ bone: head, at: [s * 0.106, 0.045, 0.110], skin: glow([0.007, 0.014, 0.016], [1.0, 0.55, 0.10], 4), tag: 'glow' })));
  else b.add(both((s) => ({ bone: head, at: [s * 0.099, 0.045, 0.108], skin: eye(0.034) }))).add(both((s) => ({ bone: head, at: [s * 0.112, 0.086, 0.108], tilt: [0, 0, s * 0.55], skin: coat([0.016, 0.006, 0.038], 0.026, [0.03, 0.02, 0.015], D1, { density: 260, comb: [s * 1.0, -0.2, 0] }) })));
  ears.forEach((e) => b.put(e, 0, 0.030, 0, coat([0.022, 0.034, 0.014], 0.018, R, T, { ...f, pattern: 0, density: 280, comb: [0, 0.5, 0] })));
  legs.forEach(([u, l], i) => {
    const back = i > 1; b.put(u, 0, -0.115, back ? 0 : 0.004, coat([0.110, 0.235, back ? 0.150 : 0.122], 0.040, R, T, { ...f, round: 0.055 })).put(u, 0, -0.420, 0, coat([0.070, 0.150, 0.078], 0.030, R, T, { ...f, pattern: 0 })).put(l, 0, 0.000, back ? -0.010 : 0.012, bare([0.072, 0.058, 0.074], [0.30, 0.19, 0.115], { rough: 0.8, round: 0.03 }));
    if (!back && !grave) b.put(u, 0, -0.330, -0.030, long([0.075, 0.110, 0.060], 0.075, [0, -1.0, -0.2]));
    b.put(l, 0, -0.270, 0, coat([0.052, 0.260, 0.058], 0.018, R, T, { ...f, pattern: 0, density: 280, comb: [0, -0.8, 0] })).put(l, 0, -0.545, 0.020, coat([0.074, 0.024, 0.090], 0.012, R, T, { ...f, pattern: 0, density: 300 })).add(both((s) => ({ bone: l, at: [s * 0.040, -0.568, 0.030], skin: bare([0.042, 0.024, 0.105], [0.120, 0.080, 0.058], { rough: 0.7, round: 0.016 }) })));
  });
  b.put(tail[0]!, 0, -0.160, -0.020, coat([0.024, 0.170, 0.024], 0.014, R, T, { ...f, pattern: 0 })).put(tail[1]!, 0, -0.060, 0, long([0.024, 0.075, 0.024], 0.090, [0, -1.2, 0]));
  if (grave) { // ribs, and a wound on the thigh
    b.put(body, 0.306, -0.020, 0.030, bare([0.016, 0.170, 0.230], [0.080, 0.028, 0.024], { rough: 0.8 })); for (let i = 0; i < 5; i++) b.put(body, 0.324, -0.015, -0.150 + i * 0.092, bare([0.014, 0.175, 0.020], IVORY, { rough: 0.6 }), [0.06, 0, 0]);
    b.put(legs[3]![0], -0.106, -0.120, 0.010, bare([0.012, 0.110, 0.080], [0.080, 0.028, 0.024], { rough: 0.8 })).put(legs[3]![0], -0.120, -0.130, 0.010, bare([0.012, 0.120, 0.028], IVORY, { rough: 0.6 })).put(neck, 0.094, 0.420, 0.480, bare([0.010, 0.120, 0.055], [0.080, 0.028, 0.024], { rough: 0.8 }), [0.14, 0, 0]);
  }
  saddle(b, body, 0.330, 0.330, -0.015, 0.80); girth(b, body, 0.320, -0.330, 0.352, -0.015);
  const strap = (bone: number, x: number, y: number, z: number, h: V3, tilt?: V3) => b.put(bone, x, y, z, tan(h, 0.55), tilt, 'saddle');
  strap(head, 0, -0.012, 0.250, [0.082, 0.078, 0.012]); strap(head, 0, 0.018, 0.020, [0.120, 0.118, 0.012]); for (const s of [1, -1]) { strap(head, s * 0.100, 0.000, 0.140, [0.005, 0.010, 0.115], [0, s * -0.20, 0]); b.put(head, s * 0.090, -0.030, 0.250, forged([0.008, 0.020, 0.020], BRASS), undefined, 'saddle'); }
  return { ...b, knot: { bone: head, at: [0, -0.02, 0.02] }, pose: (m, set) => {
    // both legs of a side go together, so it sways like a boat. It goes down on its knees to rest, folds everything under itself, and gets up with its hind legs first
    const down = m.sit * (1 - Math.min(1, m.gait * 4)), fore = Math.min(1, down * 1.5), hind = Math.max(0, down * 1.5 - 0.5), dash = swing(m.strike), [s, c, busy] = stalk(m, q, set, { rate: 2.0, reach: 0.62, bend: 0.75, bob: 0.05, pace: true, rest: down }), run = m.gait, drop = 1.120;
    set(body, 0.28 * (fore - hind) * 1.0 - 0.10 * dash + 0.05 * Math.sin(m.stride * 4) * run * busy, 0, s * 0.055 * busy, 0, breath(m) * 1.5 + (Math.abs(c) - 0.5) * 0.05 * busy - (drop - 0.01) * (fore + hind) / 2 - 0.04 * dash);
    if (down > 0.005) legs.forEach(([u, l], i) => { const k = i < 2 ? fore : hind, d = i % 2 ? -1 : 1, a = Math.sin(Math.min(1, k) * Math.PI / 2); set(u, (i < 2 ? -1.42 : -1.30) * a, d * 0.06 * k, 0, 0, -1.020 * k, (i < 2 ? -0.16 : -0.18) * k); set(l, (i < 2 ? 2.92 : 2.80) * a, 0, 0); });
    if (dash > 0) legs.forEach(([u, l], i) => { set(u, (i < 2 ? -0.95 : 0.75) * dash, 0, 0); set(l, (i < 2 ? 0.25 : 0.35) * dash, 0, 0); });
    set(neck, 0.10 + 0.045 * Math.sin(m.stride * 4 + 0.8) * busy + 0.24 * run + 1.00 * m.graze - 0.10 * down + 0.25 * dash + m.headPitch * 0.15 - 0.2 * (fore - hind), m.headYaw * 0.35, 0);
    set(head, 0.02 - 0.045 * Math.sin(m.stride * 4 + 0.8) * busy - 0.20 * run - 0.45 * m.graze - 0.20 * dash + m.headPitch * 0.7 + 0.05 * Math.sin(m.time * 5) * m.graze, m.headYaw * 0.65, 0.03 * Math.sin(m.time * 0.7 + m.seed * 6));
    set(jaw, 0.05 + 0.055 * Math.sin(m.time * 4.4 + m.seed * 9), 0.10 * Math.sin(m.time * 2.2 + m.seed * 9), 0);
    ears.forEach((e, i) => set(e, -0.25 - 0.4 * run + twitch(m, i, 0.7) * 0.5, 0, (i ? 1 : -1) * 0.45)); const sw = Math.sin(m.time * 1.2 + m.seed * 7); set(tail[0]!, 0.15 + 0.30 * run - 0.25 * down, 0, sw * 0.18); set(tail[1]!, 0.05, 0, sw * 0.25);
  } };
}

interface Hide { root: V3; tip: V3; fringe: [V3, V3]; /** Colour of the mushrooms on its back, and of the dots on them. */ caps?: [V3, V3] }
/** Shaggy cattle with wide horns. */
function shagbrow({ root: R, tip: T, fringe, caps }: Hide): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 1.10, 0), head = b.bone(body, 0, 0.22, 0.84), legs = [[0.30, 0.56], [-0.30, 0.56], [0.30, -0.58], [-0.30, -0.58]].map(([x, z]) => b.bone(root, x!, 0.72, z!)), tail = b.bone(body, 0, 0.34, -0.86);
  const long: Partial<Skin> = { density: 165, clump: 0.95, comb: [0, -1.0, -0.12] }, ivory: V3 = [0.62, 0.53, 0.38], tipc: V3 = [0.07, 0.05, 0.04];
  b.put(body, 0, 0, 0, coat([0.42, 0.42, 0.84], 0.27, R, T, { ...long, round: 0.16 }));
  b.put(body, 0, 0.40, 0.46, coat([0.30, 0.13, 0.30], 0.24, R, T, { ...long, comb: [0, -0.8, -0.35] }));
  b.put(head, 0, 0, 0.26, coat([0.235, 0.23, 0.28], 0.085, R, T, { density: 190, clump: 0.8, comb: [0, -0.7, 0.35] }));
  b.put(head, 0, 0.22, 0.27, coat([0.20, 0.05, 0.17], 0.30, ...fringe, { density: 150, clump: 1, comb: [0, -1.5, 0.75] }));
  b.put(head, 0, -0.09, 0.60, bare([0.165, 0.125, 0.085], [0.36, 0.20, 0.165], { rough: 0.38, round: 0.05 }));
  b.add(both((s) => ({ bone: head, at: [s * 0.075, -0.045, 0.685], skin: bare([0.028, 0.022, 0.008], BLACK, { rough: 0.3 }) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.215, 0.03, 0.485], skin: eye(0.046) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.40, 0.19, 0.15], tilt: [0, 0, s * 0.12], skin: bare([0.17, 0.055, 0.055], ivory, { rough: 0.42 }) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.585, 0.30, 0.17], tilt: [0.18, 0, s * -0.28], skin: bare([0.046, 0.13, 0.046], ivory, { rough: 0.42 }) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.645, 0.475, 0.205], tilt: [0.25, 0, s * -0.38], skin: bare([0.032, 0.085, 0.032], tipc, { rough: 0.35 }) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.34, 0.05, 0.09], tilt: [0.2, 0, s * -0.35], skin: coat([0.12, 0.035, 0.065], 0.12, R, T, { ...long, density: 180 }) })));
  for (const l of legs) b.put(l, 0, -0.27, 0, coat([0.115, 0.28, 0.12], 0.14, R, T, { ...long, comb: [0, -0.9, 0] })).put(l, 0, -0.655, 0.01, bare([0.12, 0.062, 0.135], [0.045, 0.034, 0.028], { rough: 0.35 }));
  b.put(tail, 0, -0.27, -0.03, coat([0.035, 0.27, 0.035], 0.045, R, T, long)).put(tail, 0, -0.62, -0.03, coat([0.045, 0.10, 0.045], 0.15, R, T, { ...long, comb: [0, -0.8, 0] }));
  if (caps) { // a few big ones on the back and one behind the fringe, and moss where they grow
    const [C, W] = caps, S: V3 = [0.72, 0.62, 0.46];
    const cap = (bone: number, x: number, y: number, z: number, k: number, lean: number) => { b.put(bone, x, y + 0.10 * k, z, bare([0.045 * k, 0.13 * k, 0.045 * k], S, { rough: 0.7 }), [0, 0, lean], 'crop').put(bone, x - lean * 0.22 * k, y + 0.265 * k, z, bare([0.185 * k, 0.070 * k, 0.185 * k], C, { rough: 0.35, round: 0.060 * k }), [0, 0, lean], 'crop').put(bone, x - lean * 0.22 * k, y + 0.345 * k, z, bare([0.110 * k, 0.034 * k, 0.110 * k], C, { rough: 0.35, round: 0.030 * k }), [0, 0, lean], 'crop').put(bone, x - lean * 0.22 * k, y + 0.196 * k, z, bare([0.160 * k, 0.012 * k, 0.160 * k], half(S, 0.75), { rough: 0.8 }), [0, 0, lean], 'crop'); for (const [dx, dy, dz, r] of [[0.10, 0.340, 0.06, 0.026], [-0.09, 0.340, -0.08, 0.030], [0.02, 0.380, -0.01, 0.028], [-0.12, 0.332, 0.10, 0.020], [0.188, 0.275, -0.05, 0.022], [-0.05, 0.270, 0.188, 0.024], [0.09, 0.275, 0.188, 0.018]] as const) b.put(bone, x - lean * 0.22 * k + dx * k, y + dy * k, z + dz * k, bare([r * k, r * k, r * k], W, { rough: 0.6, round: r * k * 0.5 }), undefined, 'crop'); };
    cap(body, 0.10, 0.62, -0.10, 1.05, -0.12); cap(body, -0.16, 0.60, -0.50, 0.85, 0.16); cap(body, -0.08, 0.72, 0.42, 0.72, 0.10); cap(body, 0.24, 0.52, -0.62, 0.55, -0.30); cap(head, 0.02, 0.32, 0.10, 0.62, 0.05);
    for (const [x, y, z, w] of [[0.05, 0.50, -0.08, 0.26], [-0.12, 0.50, -0.52, 0.20]] as const) b.put(body, x, y + 0.02, z, coat([w, 0.028, w], 0.10, [0.018, 0.036, 0.008], [0.13, 0.215, 0.032], { density: 150, wool: 0.55, clump: 0.7, comb: [0, 0.3, 0] }), undefined, 'crop');
  }
  return { ...b, knot: { bone: head, at: [0, -0.16, 0.10] }, pose: (m, set) => {
    set(body, 0, 0, Math.sin(m.stride * 3.4) * 0.022 * m.gait, 0, Math.abs(Math.sin(m.stride * 3.4)) * 0.03 * m.gait + breath(m) * 1.6);
    set(head, m.headPitch * 0.8 + m.graze * 0.95 + Math.sin(m.time * 6) * 0.04 * m.graze - m.strike * 0.5, m.headYaw * 0.8, 0, 0, -0.30 * m.graze, 0.08 * m.graze);
    trot(m, legs[0]!, 3.4, 0.52, 0.72, set);
    set(tail, 0.12 + 0.1 * m.gait, 0, Math.sin(m.time * 1.9 + m.seed * 9) * 0.28);
  } };
}
const SHAG: Hide = { root: [0.115, 0.034, 0.012], tip: [0.56, 0.235, 0.075], fringe: [[0.16, 0.05, 0.018], [0.68, 0.31, 0.10]] };
const DOTS: V3 = [0.92, 0.86, 0.76], SPORED: Hide[] = [
  { root: [0.170, 0.022, 0.016], tip: [0.640, 0.095, 0.060], fringe: [[0.22, 0.03, 0.02], [0.78, 0.14, 0.08]], caps: [[0.62, 0.050, 0.030], DOTS] },
  { root: [0.060, 0.032, 0.018], tip: [0.315, 0.180, 0.105], fringe: [[0.08, 0.04, 0.022], [0.42, 0.25, 0.15]], caps: [[0.32, 0.165, 0.080], [0.66, 0.50, 0.34]] },
];

export const HERD_BODIES = { shagbrow: shagbrow(SHAG), goat: goat(GOATS[0]!), llama: llama(LLAMAS[0]!), pack_llama: llama(LLAMAS[1]!, true), camel: camel(), grave_camel: camel(true), sporebrow: shagbrow(SPORED[0]!) };
export const HERD_LOOKS = { goat: GOATS.map(goat), llama: LLAMAS.map((c) => llama(c)), pack_llama: LLAMAS.map((c) => llama(c, true)), sporebrow: SPORED.map(shagbrow) };
