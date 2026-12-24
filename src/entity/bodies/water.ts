import { clamp } from '../../core/math.ts';
import type { Skin } from '../../render/fur.ts';
import { BLACK, bare, both, breath, Builder, coat, eye, saddle, type Body, type Motion, type V3 } from '../flesh.ts';
import { glow, made, mane, swing } from './kin.ts';

/** Whatever swims: shoals and squids, dolphins, axolotls, nautiluses, and what lurks where it is deep. */

const Q = Math.PI / 2;
const times = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
/** Wet skin with a pattern of fine scales, and skin as smooth as rubber. */
const scaly = (h: V3, c: V3, o: Partial<Skin> = {}): Skin => made('leather', h, ...c, { rough: 0.24, wool: 8, round: Math.min(...h) * 0.7, ...o });
const sleek = (h: V3, c: V3, o: Partial<Skin> = {}): Skin => bare(h, c, { rough: 0.2, round: Math.min(...h) * 0.8, ...o });
const web = (h: V3, c: V3, o: Partial<Skin> = {}): Skin => bare(h, c, { rough: 0.35, round: Math.min(...h) * 0.5, ...o });
/** How far a fish has got with the beat of its tail. Out of the water it beats faster, and to no avail. */
const beat = (m: Motion, rate: number) => m.stride * rate * (1 - m.graze) + m.time * (1.6 + 17 * m.graze) + m.seed * 9;

// ------------------------------------------------------------------ shoals

/** `long` from snout to tail, `deep` and `wide` as half of what it measures; how high its fins stand, and whether its tail is forked. */
interface Cut { long: number; deep: number; wide: number; fin: number; tail: number; fork?: boolean; hook?: boolean; plume?: number }
/** Stripes across: from where to where, as shares of its length from the snout. */
interface Paint { back: V3; side: V3; belly: V3; fin: V3; bars?: [from: number, to: number, c: V3][]; spots?: V3; halo?: V3; hem?: V3; tail?: V3; line?: V3; lips?: V3; iris?: V3 }
function fish(high: number, k: Cut, c: Paint): Body {
  const L = k.long, D = k.deep, W = k.wide, b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, high, 0), head = b.bone(body, 0, 0, L * 0.17), rear = b.bone(body, 0, 0, -L * 0.10), stem = b.bone(rear, 0, 0, -L * 0.19), tail = b.bone(stem, 0, 0, -L * 0.10), jaw = b.bone(head, 0, -D * 0.22, L * 0.08), fins = [1, -1].map((s) => b.bone(body, s * W * 0.86, -D * 0.28, L * 0.11));
  // three tones from the back to the belly, on every part of it; `to` and `at`: how much of the full depth is left there
  const part = (bone: number, z: number, half: number, at: number, w = at) => {
    b.put(bone, 0, D * at * 0.40, z, scaly([W * w * 0.80, D * at * 0.60, half], c.back)).put(bone, 0, 0, z, scaly([W * w, D * at * 0.66, half * 1.01], c.side)).put(bone, 0, -D * at * 0.46, z, scaly([W * w * 0.76, D * at * 0.54, half * 0.97], c.belly));
    if (c.line) b.add(both((s) => ({ bone, at: [s * W * w * 0.985, D * at * 0.06, z], skin: sleek([0.003, D * 0.085, half * 0.98], c.line!, { round: 0.002 }) })));
  };
  part(body, L * 0.035, L * 0.160, 1); part(head, L * 0.050, L * 0.075, 0.86, 0.90); part(head, L * 0.130, L * 0.045, 0.60, 0.68); part(rear, -L * 0.070, L * 0.110, 0.80, 0.82); part(stem, -L * 0.040, L * 0.080, 0.44, 0.52);
  b.put(jaw, 0, -D * 0.06, L * (k.hook ? 0.055 : 0.045), scaly([W * 0.50, D * 0.13, L * 0.055], c.belly)); if (k.hook) b.put(jaw, 0, D * 0.10, L * 0.108, scaly([W * 0.30, D * 0.14, L * 0.014], c.side), [0.4, 0, 0]);
  if (c.lips) b.put(head, 0, -D * 0.10, L * 0.176, sleek([W * 0.46, D * 0.10, L * 0.014], c.lips)); b.put(head, 0, -D * 0.16, L * 0.150, bare([W * 0.62, D * 0.022, L * 0.032], times(c.side, 0.22), { rough: 0.5 }));
  // gills, and an eye on each side
  b.add(both((s) => ({ bone: head, at: [s * W * 0.905, -D * 0.05, L * 0.012], tilt: [0.10, 0, 0], skin: bare([0.0022, D * 0.40, L * 0.006], times(c.side, 0.38), { rough: 0.5 }) }))).add(both((s) => ({ bone: head, at: [s * W * 0.80, D * 0.16, L * 0.100], skin: sleek([W * 0.10, D * 0.175, D * 0.175], c.iris ?? [0.80, 0.62, 0.20]) }))).add(both((s) => ({ bone: head, at: [s * W * 0.875, D * 0.16, L * 0.103], skin: sleek([W * 0.055, D * 0.105, D * 0.105], BLACK, { rough: 0.05 }) })));
  for (const [from, to, col] of c.bars ?? []) { const z = L * (0.5 - (from + to) / 2), half = (L * (to - from)) / 2, [bone, off, at, w] = z > L * 0.185 ? [head, L * 0.17, z > L * 0.27 ? 0.60 : 0.86, z > L * 0.27 ? 0.68 : 0.90] : z > -L * 0.12 ? [body, 0, 1, 1] : [rear, -L * 0.10, z > -L * 0.28 ? 0.80 : 0.46, z > -L * 0.28 ? 0.82 : 0.54]; b.put(bone, 0, D * at * -0.02, z - off, scaly([W * w * 1.02 + 0.001, D * at * 0.70, half], col)).put(bone, 0, D * at * 0.40, z - off, scaly([W * w * 0.83 + 0.001, D * at * 0.61, half], col)).put(bone, 0, -D * at * 0.46, z - off, scaly([W * w * 0.79 + 0.001, D * at * 0.55, half], col)); }
  // fins: a sail on the back, one below, one on each side, and the tail
  const F = k.fin, T = k.tail, edge = c.hem ?? times(c.fin, 0.7), Z = c.tail ?? c.fin;
  for (const [z, h, half, lean] of [[0.10, 0.80, 0.045, -0.35], [0.03, 1.00, 0.045, -0.45], [-0.04, 0.85, 0.045, -0.55]] as const) {
    const y = D * 0.92 + F * h * 0.42, up = F * h * 0.56;
    b.put(body, 0, y, L * z, web([W * 0.11, up, L * half], c.fin), [lean, 0, 0]).put(body, 0, y + up * Math.cos(lean), L * z + up * Math.sin(lean), web([W * 0.14, F * 0.060, L * half * 1.04], edge), [lean, 0, 0]);
  }
  // a long streamer that trails behind the sail
  if (k.plume) for (let i = 0, y = D * 0.92 + F * 0.90, z = L * 0.03 - F * 0.24; i < 6; i++) { const lean = -0.55 - i * 0.24, half = k.plume * 0.125, dy = Math.cos(lean) * half * 0.92, dz = Math.sin(lean) * half * 0.92; y += dy; z += dz; b.put(body, 0, y, z, web([W * (0.10 - i * 0.010), half, L * (0.022 - i * 0.0022)], edge), [lean, 0, 0]); y += dy; z += dz; }
  b.put(rear, 0, D * 0.74 + F * 0.26, -L * 0.080, web([W * 0.10, F * 0.38, L * 0.055], c.fin), [-0.5, 0, 0]).put(rear, 0, -D * 0.74 - F * 0.26, -L * 0.060, web([W * 0.10, F * 0.42, L * 0.055], c.fin), [0.5, 0, 0]).put(body, 0, -D * 0.92 - F * 0.16, L * 0.020, web([W * 0.12, F * 0.32, L * 0.032], c.fin), [0.6, 0, 0]);
  fins.forEach((f, i) => { const s = i ? -1 : 1; b.put(f, s * F * 0.10, -F * 0.10, -L * 0.055, web([0.0035, F * 0.42, L * 0.065], c.fin), [0.35, s * -0.35, 0]).put(f, s * F * 0.20, -F * 0.16, -L * 0.115, web([0.0045, F * 0.36, L * 0.016], edge), [0.35, s * -0.35, 0]); });
  for (const s of [1, -1]) { const lean = k.fork ? 0.62 : 0.28; b.put(tail, 0, s * T * 0.40, -L * 0.075, web([W * 0.10, T * 0.50, L * 0.055], Z), [s * lean, 0, 0]).put(tail, 0, s * T * (k.fork ? 0.62 : 0.44), -L * (k.fork ? 0.135 : 0.128), web([W * 0.12, T * (k.fork ? 0.36 : 0.44), L * 0.016], c.hem ?? times(Z, 0.7)), [s * lean, 0, 0]); } b.put(tail, 0, 0, -L * 0.030, web([W * 0.16, T * 0.34, L * 0.040], Z));
  if (c.spots) b.fine(() => { for (const [z, y, r] of [[0.150, 0.40, 1], [0.090, 0.16, 0.8], [0.060, 0.52, 1.1], [0.010, 0.02, 0.9], [-0.010, 0.38, 1], [-0.060, 0.18, 0.8], [-0.080, 0.50, 0.9], [0.120, -0.08, 0.7]] as const) for (const s of [1, -1]) { const j = s > 0 ? 0 : 0.028, q = D * 0.085 * r; if (c.halo) b.put(body, s * W * (y > 0.3 ? 0.86 : 0.985), D * y, L * (z - j), sleek([0.0040, q * 1.55, q * 1.55], c.halo)); b.put(body, s * W * (y > 0.3 ? 0.88 : 1.005), D * y, L * (z - j), sleek([0.0042, q, q], c.spots!)); } });
  return { ...b, knot: { bone: body, at: [0, 0, L * 0.1] }, pose: (m, set) => {
    const p = beat(m, 6.2), dry = m.graze, a = 0.35 + 0.65 * Math.min(1, m.gait * 1.4) + 0.5 * dry, w = (l: number) => Math.sin(p - l) * a;
    set(body, m.tilt * 0.85 * (1 - dry), w(0) * 0.07, 1.46 * dry + 0.10 * Math.sin(m.time * 0.9 + m.seed * 7) * (1 - dry), 0, 0.012 * Math.sin(m.time * 1.3 + m.seed * 5) * (1 - dry) - (high - W * 1.1) * dry);
    set(head, 0, w(-0.5) * -0.11 + m.headYaw * 0.10 * (1 - dry), 0); set(rear, 0, w(0.8) * 0.17, 0); set(stem, 0, w(1.5) * 0.30, 0); set(tail, 0, w(2.3) * 0.46, 0); set(jaw, 0.12 + 0.12 * Math.sin(m.time * (3 + 6 * dry) + m.seed * 6), 0, 0);
    fins.forEach((f, i) => { const s = i ? -1 : 1; set(f, 0.25 * Math.sin(m.time * 5 + i * 2.4 + m.seed * 4), s * (0.30 + 0.38 * Math.sin(m.time * 4.4 + i * 1.7 + m.seed * 5)), s * 0.25); });
  } };
}
const TROUT = fish(0.15, { long: 0.74, deep: 0.100, wide: 0.058, fin: 0.080, tail: 0.110 }, { back: [0.150, 0.155, 0.060], side: [0.560, 0.470, 0.230], belly: [0.880, 0.820, 0.660], fin: [0.480, 0.330, 0.140], hem: [0.80, 0.66, 0.42], spots: [0.52, 0.060, 0.040], halo: [0.78, 0.74, 0.66] });
const CHAR = fish(0.19, { long: 0.98, deep: 0.128, wide: 0.074, fin: 0.092, tail: 0.150, fork: true, hook: true }, { back: [0.095, 0.150, 0.150], side: [0.560, 0.130, 0.095], belly: [0.800, 0.500, 0.400], fin: [0.420, 0.085, 0.060], hem: [0.90, 0.86, 0.80], spots: [0.86, 0.72, 0.62], iris: [0.86, 0.72, 0.34] });
const K0: V3 = [0.020, 0.020, 0.026], W1: V3 = [0.92, 0.91, 0.86], LONG: Cut = { long: 0.56, deep: 0.090, wide: 0.046, fin: 0.072, tail: 0.090 }, TALL: Cut = { long: 0.50, deep: 0.150, wide: 0.040, fin: 0.085, tail: 0.100 };
/** What lives where the water is warm. */
const REEF: [Cut, Paint][] = [
  [LONG, { back: [0.92, 0.26, 0.030], side: [0.98, 0.33, 0.040], belly: [0.98, 0.42, 0.080], fin: [0.98, 0.35, 0.040], hem: K0, bars: [[0.235, 0.25, K0], [0.25, 0.33, W1], [0.33, 0.345, K0], [0.475, 0.49, K0], [0.49, 0.585, W1], [0.585, 0.60, K0], [0.735, 0.75, K0], [0.75, 0.80, W1]], iris: [0.90, 0.40, 0.06] }],
  [TALL, { back: [0.022, 0.050, 0.280], side: [0.030, 0.130, 0.720], belly: [0.050, 0.210, 0.820], fin: [0.030, 0.110, 0.640], hem: K0, tail: [0.96, 0.76, 0.060], bars: [[0.42, 0.62, [0.018, 0.024, 0.090]]], iris: [0.05, 0.10, 0.40] }],
  [TALL, { back: [0.92, 0.62, 0.050], side: [0.98, 0.76, 0.080], belly: [0.98, 0.86, 0.300], fin: [0.98, 0.72, 0.060], hem: W1, bars: [[0.165, 0.235, K0], [0.68, 0.72, K0]], iris: [0.70, 0.66, 0.50] }],
  [{ ...TALL, plume: 0.20 }, { back: W1, side: W1, belly: [0.94, 0.90, 0.72], fin: [0.92, 0.82, 0.32], hem: W1, bars: [[0.20, 0.34, K0], [0.52, 0.69, K0], [0.69, 0.75, [0.96, 0.76, 0.08]]], tail: K0, lips: [0.90, 0.46, 0.08], iris: [0.42, 0.20, 0.06] }],
  [LONG, { back: [0.300, 0.040, 0.460], side: [0.440, 0.070, 0.620], belly: [0.580, 0.190, 0.740], fin: [0.420, 0.080, 0.640], tail: [0.98, 0.72, 0.050], bars: [[0.56, 0.64, [0.80, 0.42, 0.22]], [0.64, 0.86, [0.98, 0.72, 0.050]]], iris: [0.90, 0.80, 0.50] }],
  [{ ...LONG, deep: 0.108 }, { back: [0.020, 0.300, 0.320], side: [0.030, 0.520, 0.460], belly: [0.120, 0.660, 0.440], fin: [0.940, 0.330, 0.400], hem: [0.040, 0.360, 0.760], line: [0.94, 0.42, 0.42], lips: [0.96, 0.46, 0.46], iris: [0.96, 0.66, 0.20] }],
  [TALL, { back: [0.045, 0.110, 0.440], side: [0.060, 0.220, 0.680], belly: [0.080, 0.300, 0.720], fin: [0.960, 0.680, 0.080], hem: [0.09, 0.44, 0.86], line: [0.98, 0.76, 0.10], bars: [[0.15, 0.24, [0.98, 0.78, 0.16]]], tail: [0.98, 0.74, 0.08], iris: K0 }],
  [{ ...LONG, deep: 0.112, fork: true }, { back: [0.440, 0.030, 0.024], side: [0.680, 0.070, 0.050], belly: [0.880, 0.360, 0.300], fin: [0.620, 0.050, 0.040], bars: [[0.30, 0.37, W1], [0.60, 0.67, W1]], iris: [0.90, 0.30, 0.10] }],
  [LONG, { back: [0.022, 0.026, 0.040], side: [0.040, 0.050, 0.075], belly: [0.74, 0.78, 0.80], fin: [0.16, 0.30, 0.44], line: [0.06, 0.62, 0.96], hem: [0.10, 0.56, 0.88], iris: [0.10, 0.50, 0.80] }],
  [{ ...LONG, fork: true }, { back: [0.86, 0.230, 0.300], side: [0.98, 0.440, 0.360], belly: [0.98, 0.700, 0.520], fin: [0.96, 0.300, 0.520], hem: [0.98, 0.80, 0.30], iris: [0.50, 0.20, 0.66] }],
  [TALL, { back: W1, side: W1, belly: W1, fin: [0.90, 0.90, 0.86], hem: K0, spots: K0, tail: W1, bars: [[0.86, 0.90, K0]], iris: [0.90, 0.70, 0.10] }],
  [LONG, { back: [0.060, 0.400, 0.230], side: [0.180, 0.700, 0.420], belly: [0.620, 0.900, 0.640], fin: [0.280, 0.720, 0.460], hem: [0.72, 0.94, 0.60], iris: [0.20, 0.30, 0.16] }],
];
const reef = REEF.map(([k, c]) => fish(0.20, k, c));

/** Small and shy as long as nobody comes too close. How round it is, whoever draws it knows. */
function puffer(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.350, 0), tail = b.bone(body, 0, 0.020, -0.270), fins = [1, -1].map((s) => b.bone(body, s * 0.290, -0.010, 0.050)), top = b.bone(body, 0, 0.180, -0.170), jaw = b.bone(body, 0, -0.030, 0.270), quills = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(() => b.bone(body, 0, 0, 0));
  const G: V3 = [0.560, 0.360, 0.080], S: V3 = [0.840, 0.640, 0.250], P: V3 = [0.930, 0.900, 0.820], F: V3 = [0.920, 0.640, 0.140], D: V3 = [0.150, 0.080, 0.030], I: V3 = [0.90, 0.84, 0.66];
  b.put(body, 0, 0.060, 0, scaly([0.215, 0.215, 0.245], G, { round: 0.15 })).put(body, 0, 0.020, 0, scaly([0.265, 0.170, 0.225], S, { round: 0.13 })).put(body, 0, -0.080, 0.005, scaly([0.225, 0.190, 0.235], P, { round: 0.15 })).put(body, 0, 0.000, 0.205, scaly([0.165, 0.115, 0.070], S, { round: 0.06 }));
  b.put(jaw, 0, 0.016, 0.018, bare([0.058, 0.018, 0.024], I, { rough: 0.3 })).put(jaw, 0, -0.020, 0.014, bare([0.052, 0.015, 0.022], times(I, 0.86), { rough: 0.3 })).put(jaw, 0, -0.002, 0.010, scaly([0.076, 0.046, 0.018], S));
  b.add(both((s) => ({ bone: body, at: [s * 0.205, 0.090, 0.165], skin: sleek([0.050, 0.062, 0.062], [0.96, 0.92, 0.74], { round: 0.045 }) }))).add(both((s) => ({ bone: body, at: [s * 0.238, 0.092, 0.180], skin: sleek([0.030, 0.036, 0.036], [0.030, 0.075, 0.090], { rough: 0.05, round: 0.028 }) }))).add(both((s) => ({ bone: body, at: [s * 0.262, 0.104, 0.194], skin: bare([0.007, 0.008, 0.008], [0.9, 0.95, 1.0], { rough: 0.3 }) })));
  b.put(tail, 0, 0, -0.030, scaly([0.060, 0.070, 0.060], S)).put(tail, 0, 0, -0.120, web([0.010, 0.095, 0.062], F)).put(tail, 0, 0, -0.180, web([0.012, 0.085, 0.012], D)); b.put(top, 0, 0.045, -0.040, web([0.010, 0.070, 0.050], F), [-0.5, 0, 0]).put(body, 0, -0.200, -0.200, web([0.010, 0.050, 0.045], F), [0.6, 0, 0]); fins.forEach((f, i) => { const s = i ? -1 : 1; b.put(f, s * 0.055, 0, -0.020, web([0.060, 0.062, 0.008], F), [0, s * 0.5, 0]).put(f, s * 0.112, 0, -0.050, web([0.010, 0.058, 0.010], D), [0, s * 0.5, 0]); });
  b.fine(() => { for (const [x, y, z, r] of [[0.060, 0.276, 0.060, 0.034], [-0.080, 0.272, -0.010, 0.040], [0.030, 0.274, -0.100, 0.036], [-0.050, 0.270, -0.160, 0.026], [0.120, 0.262, -0.050, 0.026], [-0.110, 0.264, 0.100, 0.026]] as const) b.put(body, x, y, z, sleek([r, 0.006, r * 0.9], D)); for (const s of [1, -1]) for (const [y, z, r] of [[0.110, 0.020, 0.030], [0.060, -0.080, 0.036], [0.130, -0.130, 0.026], [0.010, 0.060, 0.020]] as const) b.put(body, s * 0.262, y, z, sleek([0.006, r, r], D)); });
  // quills on all sides
  const quill = (bone: number, x: number, y: number, z: number, tilt: V3) => b.put(bone, x, y, z, bare([0.0085, 0.040, 0.0085], I, { rough: 0.35, round: 0.004 }), tilt);
  for (const x of [-0.130, 0, 0.130]) for (const z of [-0.140, 0, 0.140]) { quill(quills[0]!, x, 0.262 - Math.abs(x) * 0.15, z, [z * 2.4, 0, x * -2.6]); quill(quills[1]!, x, -0.262 + Math.abs(x) * 0.15, z, [z * -2.4, 0, x * 2.6]); }
  for (const s of [1, -1]) for (const y of [-0.110, 0.020, 0.140]) for (const z of [-0.140, 0, 0.130]) quill(quills[s > 0 ? 2 : 3]!, s * 0.252, y, z, [0, 0, s * -(Q - y * 2.2)]);
  return { ...b, knot: { bone: body, at: [0, 0.1, 0] }, pose: (m, set) => {
    const dry = m.graze, u = m.swell, p = beat(m, 6), out = 0.050 * u - 0.030, t = m.time;
    set(body, m.tilt * 0.5 * (1 - dry), Math.sin(p) * 0.05, 0.9 * dry + 0.14 * Math.sin(t * 1.4 + m.seed * 6) * (1 - dry), 0, 0.014 * Math.sin(t * 2 + m.seed * 5)); set(tail, 0, Math.sin(p - 1) * (0.25 + 0.35 * m.gait + 0.3 * dry), 0); set(jaw, 0, 0, 0, 0, 0, 0.012 * u); set(top, 0, 0.35 * Math.sin(p * 1.4), 0);
    quills.forEach((q, i) => set(q, 0, 0, 0, i === 2 ? out : i === 3 ? -out : 0, i === 0 ? out : i === 1 ? -out : 0)); fins.forEach((f, i) => { const s = i ? -1 : 1, v = Math.sin(t * (15 + 8 * u) + i * 1.2 + m.seed * 5); set(f, 0.25 * v, s * (0.25 + 0.55 * v), s * 0.12); });
  } };
}

// ------------------------------------------------------------------ squids

/** Pulls its arms together to shoot forward, mantle first. The other kind glows until somebody hurts it. */
function squid(lit = false): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.420, 0), head = b.bone(body, 0, -0.090, 0), skirts = [1, -1].map((s) => [0.230, 0.140, 0.050, -0.030].map((y) => b.bone(body, s * 0.140, y, 0)));
  const arms = Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) * (Math.PI / 4), l = b.bone(head, Math.sin(a) * 0.066, -0.075, Math.cos(a) * 0.058); return [l, b.bone(l, 0, -0.145, 0), a] as const; }), whips = [1, -1].map((s) => { const l = b.bone(head, s * 0.030, -0.080, 0.020); return [l, b.bone(l, 0, -0.230, 0), s * 0.5] as const; });
  const M: V3 = lit ? [0.016, 0.200, 0.200] : [0.300, 0.070, 0.050], N: V3 = lit ? [0.040, 0.400, 0.380] : [0.540, 0.210, 0.150], P: V3 = lit ? [0.180, 0.620, 0.560] : [0.780, 0.520, 0.420], E: V3 = lit ? [0.95, 0.62, 0.90] : [0.90, 0.60, 0.12];
  b.put(body, 0, 0.110, 0, scaly([0.145, 0.190, 0.120], M, { round: 0.085 })).put(body, 0, 0.100, -0.014, scaly([0.126, 0.180, 0.116], N, { round: 0.080 })).put(body, 0, 0.300, 0, scaly([0.104, 0.060, 0.088], M, { round: 0.048 })).put(body, 0, 0.366, 0, scaly([0.058, 0.044, 0.052], M, { round: 0.034 })).put(body, 0, -0.062, 0.004, scaly([0.128, 0.022, 0.108], N, { round: 0.016 }));
  skirts.forEach((row, i) => { const s = i ? -1 : 1; row.forEach((k, j) => { const w = [0.040, 0.062, 0.068, 0.050][j]!; b.put(k, s * (w + 0.006), 0, 0, web([w, 0.048, 0.0055], N), [0, 0, s * (0.30 - j * 0.16)]).put(k, s * (w * 2 + 0.004), -0.004, 0, web([0.007, 0.044, 0.0070], P), [0, 0, s * (0.30 - j * 0.16)]); }); });
  b.put(head, 0, -0.012, 0, scaly([0.108, 0.072, 0.092], M, { round: 0.048 }));
  b.add(both((s) => ({ bone: head, at: [s * 0.104, -0.004, 0.022], skin: sleek([0.020, 0.052, 0.052], P, { round: 0.018 }) }))).add(both((s) => ({ bone: head, at: [s * 0.117, -0.004, 0.024], skin: sleek([0.014, 0.041, 0.041], E, { rough: 0.05, round: 0.012 }) }))).add(both((s) => ({ bone: head, at: [s * 0.126, -0.002, 0.024], skin: sleek([0.009, 0.011, 0.031], BLACK, { rough: 0.04, round: 0.006 }) })));
  for (const [l, z] of arms) b.put(l, 0, -0.075, 0, scaly([0.026, 0.086, 0.024], M, { round: 0.018 })).put(l, 0, -0.080, -0.017, web([0.015, 0.072, 0.010], P)).put(z, 0, -0.064, 0, scaly([0.018, 0.076, 0.017], N, { round: 0.013 })).put(z, 0, -0.066, -0.012, web([0.010, 0.066, 0.008], P)).put(z, 0, -0.158, 0, scaly([0.010, 0.036, 0.010], N, { round: 0.008 }));
  for (const [l, z] of whips) b.put(l, 0, -0.115, 0, scaly([0.0105, 0.125, 0.0105], P, { round: 0.008 })).put(z, 0, -0.090, 0, scaly([0.0095, 0.100, 0.0095], P, { round: 0.007 })).put(z, 0, -0.215, 0, scaly([0.024, 0.052, 0.013], N, { round: 0.011 }));
  if (lit) { // rows of lights, until somebody hurts it
    const L: V3 = [0.25, 1.0, 0.86], O = (bone: number, x: number, y: number, z: number, r: number) => b.put(bone, x, y, z, glow([r, r, r * 0.6], L, 5, { round: r * 0.5 }), undefined, 'calm');
    for (const s of [1, -1]) for (const [x, y, r] of [[0.050, 0.250, 0.012], [0.095, 0.190, 0.014], [0.060, 0.130, 0.016], [0.110, 0.080, 0.013], [0.045, 0.030, 0.012], [0.090, -0.020, 0.011], [0.030, 0.330, 0.010]] as const) for (const z of [1, -1]) O(body, s * x, y, z * (y > 0.29 ? 0.090 : 0.121), r); for (const [l, z] of arms) { O(l, 0, -0.050, 0.024, 0.010); O(l, 0, -0.110, 0.022, 0.009); O(z, 0, -0.050, 0.017, 0.008); O(z, 0, -0.120, 0.015, 0.007); } for (const [, z] of whips) O(z, 0, -0.220, 0.013, 0.015);
  } else b.fine(() => { for (const s of [1, -1]) for (const [x, y, r] of [[0.060, 0.240, 0.016], [0.090, 0.150, 0.020], [0.030, 0.170, 0.013], [0.070, 0.060, 0.016], [0.110, 0.010, 0.012], [0.025, 0.060, 0.012]] as const) b.put(body, s * x, y, 0.119, sleek([r, r, 0.004], times(M, 0.45))); });
  return { ...b, knot: { bone: body, at: [0, 0, 0] }, pose: (m, set) => {
    const dry = m.graze, go = Math.min(1, m.gait * 1.8) * (1 - dry), lay = Math.max(go, dry), u = m.swell, t = m.time, wave = (i: number, l: number) => Math.sin(t * 2.6 + i * 0.9 - l + m.seed * 8);
    set(body, (Q + m.tilt * 0.9) * lay + 0.05 * Math.sin(t * 0.8 + m.seed * 5) * (1 - lay), 0, 0.10 * Math.sin(t * 0.6 + m.seed * 9) * (1 - dry), 0, 0.03 * Math.sin(t * 1.1 + m.seed * 4) * (1 - dry) - 0.300 * dry); set(head, 0.10 * lay * -1 + m.headPitch * 0.2, 0, 0, 0, 0.018 * u);
    arms.forEach(([l, z, a], i) => { const open = (0.16 + 0.62 * (1 - u)) * (1 - 0.35 * go) + 0.35 * dry + (m.strike > 0 ? 0.5 * swing(m.strike) : 0); set(l, -open - 0.07 * wave(i, 0), a, 0); set(z, 0.55 * open + 0.16 * wave(i, 1.1) + 0.25 * dry * Math.sin(t * 9 + i), 0, 0.10 * wave(i, 2)); });
    whips.forEach(([l, z, a], i) => { set(l, -0.10 - 0.14 * (1 - u) - 0.08 * wave(i * 3, 0.5), a, 0); set(z, 0.16 + 0.18 * wave(i * 3, 1.6), 0, 0.12 * wave(i * 2, 2.2)); });
    skirts.forEach((row, i) => { const s = i ? -1 : 1; row.forEach((k, j) => set(k, 0, s * 0.62 * Math.sin(t * 5.5 + j * 1.15 + i * 0.4 + m.seed * 6), 0)); });
  } };
}

// ------------------------------------------------------------------ those that like company

/** Swims by beating its tail up and down, and smiles whatever happens. */
function dolphin(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.300, 0.080), head = b.bone(body, 0, 0.000, 0.330), jaw = b.bone(head, 0, -0.052, 0.190), aft = b.bone(body, 0, 0.000, -0.300), stem = b.bone(aft, 0, 0.010, -0.340), fluke = b.bone(stem, 0, 0.004, -0.300), fins = [1, -1].map((s) => b.bone(body, s * 0.170, -0.100, 0.200));
  const D: V3 = [0.078, 0.110, 0.150], G: V3 = [0.230, 0.300, 0.370], P: V3 = [0.780, 0.820, 0.830], skin = (h: V3, c: V3, r = 0.8) => bare(h, c, { rough: 0.13, round: Math.min(...h) * r });
  b.put(body, 0, 0.070, 0, skin([0.168, 0.125, 0.330], D)).put(body, 0, 0.000, 0, skin([0.196, 0.120, 0.330], G)).put(body, 0, -0.085, 0, skin([0.158, 0.110, 0.320], P));
  b.put(aft, 0, 0.060, -0.150, skin([0.130, 0.105, 0.225], D)).put(aft, 0, 0.004, -0.150, skin([0.150, 0.098, 0.220], G)).put(aft, 0, -0.066, -0.130, skin([0.112, 0.084, 0.200], P)); b.put(stem, 0, 0.026, -0.150, skin([0.064, 0.078, 0.200], D)).put(stem, 0, -0.020, -0.150, skin([0.070, 0.068, 0.195], G));
  b.put(head, 0, 0.050, 0.050, skin([0.138, 0.112, 0.140], D)).put(head, 0, 0.036, 0.120, skin([0.110, 0.098, 0.100], G)).put(head, 0, -0.020, 0.050, skin([0.158, 0.086, 0.140], G)).put(head, 0, -0.070, 0.060, skin([0.120, 0.064, 0.150], P)).put(head, 0, -0.018, 0.270, skin([0.052, 0.030, 0.120], G)).put(head, 0, 0.158, 0.010, sleek([0.022, 0.008, 0.014], [0.010, 0.012, 0.016]));
  b.put(jaw, 0, -0.012, 0.080, skin([0.046, 0.022, 0.112], P)).put(jaw, 0, 0.010, 0.070, bare([0.036, 0.004, 0.100], [0.58, 0.24, 0.24], { rough: 0.3 })); b.add(both((s) => ({ bone: head, at: [s * 0.050, -0.047, 0.262], skin: bare([0.0045, 0.0045, 0.115], [0.020, 0.028, 0.036], { rough: 0.3 }) }))).add(both((s) => ({ bone: head, at: [s * 0.098, -0.024, 0.150], tilt: [-0.72, s * 0.62, 0], skin: bare([0.0045, 0.0045, 0.052], [0.020, 0.028, 0.036], { rough: 0.3 }) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.151, 0.014, 0.105], skin: eye(0.022) }))).add(both((s) => ({ bone: head, at: [s * 0.150, 0.014, 0.070], skin: skin([0.008, 0.030, 0.062], times(D, 0.8)) }))).add(both((s) => ({ bone: head, at: [s * 0.1625, 0.024, 0.113], skin: bare([0.0022, 0.0050, 0.0050], [0.9, 0.94, 1.0], { rough: 0.3 }) })));
  b.put(body, 0, 0.215, -0.060, skin([0.018, 0.070, 0.092], D, 0.7), [-0.55, 0, 0]).put(body, 0, 0.285, -0.125, skin([0.014, 0.055, 0.052], D, 0.7), [-0.85, 0, 0]); fins.forEach((f, i) => { const s = i ? -1 : 1; b.put(f, s * 0.075, -0.020, -0.030, skin([0.092, 0.015, 0.058], D, 0.7), [0, s * 0.45, s * -0.18]).put(f, s * 0.170, -0.040, -0.085, skin([0.050, 0.011, 0.036], D, 0.7), [0, s * 0.75, s * -0.20]); });
  for (const s of [1, -1]) b.put(fluke, s * 0.075, 0, -0.050, skin([0.095, 0.014, 0.060], D, 0.7), [0, s * 0.42, 0]).put(fluke, s * 0.180, 0, -0.112, skin([0.055, 0.011, 0.036], D, 0.7), [0, s * 0.70, 0]);
  return { ...b, knot: { bone: body, at: [0, 0.05, 0.25] }, pose: (m, set) => {
    const dry = m.graze, p = m.stride * 3.0 * (1 - dry) + m.time * (1.3 + 5 * dry), a = 0.42 + 0.58 * Math.min(1, m.gait * 1.3), w = (l: number) => Math.sin(p - l) * a, bite = swing(m.strike), chat = m.beg * (0.5 + 0.5 * Math.sin(m.time * 14)), arc = clamp(m.rise * 1.6, -0.7, 0.7) * m.swell;
    set(body, m.tilt + w(0) * 0.07 - 0.25 * m.beg * (1 - dry), 0, 0.10 * Math.sin(m.time * 0.7 + m.seed * 8) * (1 - dry) + 0.5 * dry, 0, w(1.2) * 0.022 - 0.09 * dry); set(head, w(-0.6) * -0.09 + m.headPitch * 0.5 - 0.18 * m.beg - 0.25 * bite + arc * 0.3, m.headYaw * 0.55, 0.10 * m.beg * Math.sin(m.time * 5), 0, 0, 0.05 * bite); set(jaw, 0.02 + 0.32 * chat + 0.42 * bite + 0.14 * dry, 0, 0);
    set(aft, w(0.8) * 0.17 + arc * 0.35, 0, 0); set(stem, w(1.5) * 0.27 + arc * 0.35, 0, 0); set(fluke, w(2.3) * 0.44, 0, 0); fins.forEach((f, i) => { const s = i ? -1 : 1; set(f, 0.10 * Math.sin(m.time * 1.7 + i), s * (0.10 + 0.30 * m.gait), s * (-0.12 + 0.18 * Math.sin(m.time * 1.3 + i * 2) - 0.3 * bite)); });
  } };
}

/** `gill` root and tip of the feathers, `dots` what it is speckled with. */
interface Tint { back: V3; side: V3; gill: [V3, V3]; dots: V3; fin: V3 }
const TINTS: Tint[] = [
  { back: [0.900, 0.560, 0.540], side: [0.960, 0.700, 0.660], gill: [[0.50, 0.050, 0.090], [0.92, 0.200, 0.280]], dots: [0.80, 0.40, 0.40], fin: [0.940, 0.600, 0.600] },
  { back: [0.150, 0.076, 0.032], side: [0.330, 0.190, 0.090], gill: [[0.16, 0.030, 0.026], [0.44, 0.110, 0.090]], dots: [0.050, 0.030, 0.018], fin: [0.230, 0.130, 0.060] },
  { back: [0.900, 0.580, 0.080], side: [0.960, 0.720, 0.220], gill: [[0.62, 0.180, 0.040], [0.96, 0.440, 0.260]], dots: [0.98, 0.86, 0.50], fin: [0.960, 0.660, 0.180] },
  { back: [0.460, 0.620, 0.660], side: [0.700, 0.840, 0.860], gill: [[0.40, 0.040, 0.260], [0.82, 0.170, 0.520]], dots: [0.24, 0.40, 0.48], fin: [0.580, 0.760, 0.800] },
  { back: [0.070, 0.110, 0.460], side: [0.150, 0.220, 0.680], gill: [[0.62, 0.200, 0.030], [0.98, 0.520, 0.110]], dots: [0.40, 0.56, 0.95], fin: [0.120, 0.180, 0.600] },
];
/** Wide mouth, feathers for gills, and four hands that are of little use to it. */
function axolotl(c: Tint): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.125, 0), head = b.bone(body, 0, 0.015, 0.190), jaw = b.bone(head, 0, -0.030, 0.010), t1 = b.bone(body, 0, 0.005, -0.190), t2 = b.bone(t1, 0, 0.000, -0.190), legs = [[0.095, 0.130], [-0.095, 0.130], [0.090, -0.140], [-0.090, -0.140]].map(([x, z]) => b.bone(body, x!, -0.030, z!)), gills = [1, -1].map((s) => [0.055, 0.020, -0.018].map((y) => b.bone(head, s * 0.118, y, 0.010)));
  const skin = (h: V3, k: V3, r = 0.8) => bare(h, k, { rough: 0.36, round: Math.min(...h) * r }), f: Partial<Skin> = { density: 260, clump: 0.75, rough: 0.4 };
  b.put(body, 0, 0.018, 0, skin([0.082, 0.062, 0.215], c.back)).put(body, 0, -0.014, 0, skin([0.090, 0.050, 0.205], c.side)); b.put(head, 0, 0.022, 0.080, skin([0.128, 0.052, 0.104], c.back)).put(head, 0, -0.002, 0.092, skin([0.138, 0.034, 0.106], c.side)).put(jaw, 0, -0.012, 0.086, skin([0.124, 0.022, 0.100], c.side)).put(jaw, 0, 0.006, 0.090, bare([0.112, 0.004, 0.092], [0.62, 0.20, 0.22], { rough: 0.3 }));
  b.put(head, 0, -0.029, 0.196, bare([0.082, 0.0034, 0.0040], times(c.back, 0.22), { rough: 0.4 })).add(both((s) => ({ bone: head, at: [s * 0.110, -0.022, 0.176], tilt: [0, s * 0.95, s * 0.30], skin: bare([0.034, 0.0034, 0.0040], times(c.back, 0.22), { rough: 0.4 }) }))).add(both((s) => ({ bone: head, at: [s * 0.122, 0.030, 0.128], skin: eye(0.016) }))).add(both((s) => ({ bone: head, at: [s * 0.040, 0.010, 0.197], skin: bare([0.004, 0.003, 0.003], times(c.back, 0.4), { rough: 0.4 }) })));
  // three feathers on each side
  gills.forEach((row, i) => { const s = i ? -1 : 1; row.forEach((g, j) => { const l = [0.074, 0.084, 0.070][j]!; b.put(g, s * l * 0.95, 0, 0, bare([l, 0.0085, 0.0085], c.gill[0], { rough: 0.3 })).put(g, s * l * 1.05, 0, -0.002, mane([l * 0.92, 0.005, 0.005], 0.052, c.gill[0], c.gill[1], [s * 0.7, 0.2, -0.6], { ...f, second: c.gill[1] })); }); });
  b.put(t1, 0, 0.004, -0.085, skin([0.050, 0.048, 0.115], c.back)).put(t2, 0, 0.004, -0.070, skin([0.026, 0.034, 0.100], c.back)); b.put(body, 0, 0.088, -0.080, web([0.0050, 0.026, 0.150], c.fin), [0.08, 0, 0]).put(t1, 0, 0.066, -0.095, web([0.0052, 0.036, 0.120], c.fin)).put(t1, 0, -0.054, -0.110, web([0.0052, 0.026, 0.100], c.fin)).put(t2, 0, 0.048, -0.090, web([0.0054, 0.042, 0.110], c.fin)).put(t2, 0, -0.036, -0.090, web([0.0054, 0.034, 0.110], c.fin)).put(t2, 0, 0.004, -0.205, web([0.0052, 0.030, 0.034], c.fin));
  for (const [i, l] of legs.entries()) { const s = i % 2 ? -1 : 1; b.put(l, s * 0.022, -0.034, 0, skin([0.022, 0.046, 0.024], c.side), [0, 0, s * 0.45]).put(l, s * 0.044, -0.080, 0.014, skin([0.024, 0.011, 0.026], c.side)); for (const x of [-0.016, 0, 0.016]) b.put(l, s * 0.044 + x, -0.084, 0.046, skin([0.0055, 0.0055, 0.014], c.side), [0, x * 16, 0]); }
  b.fine(() => { for (const [x, y, z, r] of [[0.030, 0.080, 0.100, 0.011], [-0.040, 0.079, 0.030, 0.013], [0.044, 0.078, -0.060, 0.010], [-0.026, 0.080, -0.130, 0.012]] as const) b.put(body, x, y, z, sleek([r, 0.003, r], c.dots)); for (const [x, z, r] of [[0.050, 0.060, 0.012], [-0.060, 0.090, 0.010], [-0.030, 0.030, 0.013], [0.020, 0.120, 0.009]] as const) b.put(head, x, 0.0745, z, sleek([r, 0.003, r], c.dots)); });
  return { ...b, knot: { bone: body, at: [0, 0.02, 0.15] }, pose: (m, set) => {
    // on land it crawls with a bend in its back; in the water its legs lie along its sides; hurt, it lies on its back and does not stir
    const dead = m.sit, up = 1 - dead, swim = m.aloft * up, land = (1 - m.aloft) * up, busy = Math.min(1, m.gait * 4), p = m.stride * 11, q = m.stride * 7 + m.time * 1.8, bend = Math.sin(p) * busy * land, w = (l: number) => Math.sin(q - l) * swim * (0.4 + 0.6 * Math.min(1, m.gait * 1.5)), bite = swing(m.strike), t = m.time;
    set(body, m.tilt * swim - 0.10 * bite, bend * 0.10 + w(0) * 0.08, Math.PI * dead, 0, breath(m) + 0.015 * swim * Math.sin(t * 1.4 + m.seed * 5) + 0.03 * dead); set(head, m.headPitch * 0.5 * up - 0.20 * bite, m.headYaw * 0.5 * up - bend * 0.18 - w(-0.6) * 0.10, 0.10 * m.beg * Math.sin(t * 2.2)); set(jaw, 0.50 * bite + 0.05 * m.beg + 0.10 * dead, 0, 0);
    set(t1, -0.04, -bend * 0.26 + w(0.9) * 0.34 + 0.10 * Math.sin(t * 0.9 + m.seed * 5) * land, 0); set(t2, 0, -bend * 0.34 + w(1.8) * 0.52 + 0.14 * Math.sin(t * 0.9 - 0.8 + m.seed * 5) * land, 0); gills.forEach((row, i) => { const s = i ? -1 : 1; row.forEach((g, j) => { const v = Math.sin(t * 2.1 + j * 0.8 + i + m.seed * 7) * (1 - 0.8 * dead); set(g, 0, s * (0.42 + 0.20 * v + 0.35 * m.gait * swim), s * ([0.55, 0.12, -0.32][j]! + 0.14 * v)); }); });
    legs.forEach((l, i) => { const s = i % 2 ? -1 : 1, d = i === 0 || i === 3 ? 1 : -1; set(l, land * d * Math.sin(p) * 0.55 * busy + swim * (1.15 + 0.16 * Math.sin(q + i)) - 0.25 * dead * Math.sin(t * 1.3 + i), s * -0.15 * swim, s * (0.10 * swim + 0.25 * dead), 0, land * 0.030 * busy * Math.max(0, d * Math.cos(p))); });
  } };
}

/** Lives in its own little boat. `dead`: it no longer does, but that does not stop it. */
function nautilus(dead = false): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.500, -0.030), head = b.bone(body, 0, -0.150, 0.250), hood = b.bone(body, 0, -0.010, 0.250), arms = [-0.110, -0.056, 0, 0.056, 0.110].flatMap((x, i) => [0, 1].map((j) => { const l = b.bone(head, x, j ? -0.075 + Math.abs(x) * 0.25 : 0.000, 0.080); return [l, b.bone(l, 0, 0, 0.105), i, j] as const; }));
  const S: V3 = dead ? [0.300, 0.330, 0.240] : [0.880, 0.800, 0.660], R: V3 = dead ? [0.120, 0.140, 0.080] : [0.520, 0.130, 0.040], F: V3 = dead ? [0.250, 0.330, 0.190] : [0.640, 0.190, 0.070], T: V3 = dead ? [0.190, 0.260, 0.140] : [0.500, 0.115, 0.042], H: V3 = dead ? [0.170, 0.220, 0.120] : [0.420, 0.130, 0.060], shell = (h: V3, c: V3, o: Partial<Skin> = {}) => dead ? made('ashlar', h, ...times(c, 1.25), { rough: 0.55, wool: 0.7, round: Math.min(...h) * 0.55, ...o }) : bare(h, c, { rough: 0.24, round: Math.min(...h) * 0.55, ...o });
  // the chambers wind from the mouth over the top to the middle, each a little smaller than the last
  for (let i = 0; i < 17; i++) {
    const a = 0.35 + i * 0.44, k = Math.exp(-0.074 * i), d = 0.262 * k, r = 0.178 * k, y = Math.sin(a) * d, z = Math.cos(a) * d, w = 0.232 * Math.pow(k, 0.72), gap = dead && (i === 5 || i === 9), tilt: V3 = [-a, 0, 0];
    b.put(body, 0, y, z, shell([gap ? w * 0.70 : w, 0.128 * k + 0.006, r], gap ? times(S, 0.22) : S, { round: 0.052 * k }), tilt);
    if (i % 2 === 0 && i < 12 && !gap) b.put(body, 0, y, z, shell([w + 0.005, 0.030 * k, r + 0.006], R, { round: 0.024 * k }), tilt); // rust-red flames
  }
  b.add(both((s) => ({ bone: body, at: [s * 0.150, -0.004, -0.002], skin: shell([0.036, 0.074, 0.074], dead ? times(S, 0.7) : [0.93, 0.88, 0.80], { round: 0.030 }) }))).add(both((s) => ({ bone: body, at: [s * 0.180, -0.004, -0.002], skin: shell([0.012, 0.036, 0.036], R, { round: 0.010 }) })));
  b.put(hood, 0, 0.030, 0.020, scaly([0.196, 0.062, 0.120], H, { round: 0.050 }), [0.30, 0, 0]).put(hood, 0, 0.005, 0.105, scaly([0.160, 0.040, 0.060], times(H, 1.35), { round: 0.032 }), [0.60, 0, 0]); b.put(head, 0, -0.020, -0.010, scaly([0.172, 0.110, 0.120], F, { round: 0.070 })).put(head, 0, -0.110, 0.050, scaly([0.056, 0.036, 0.080], times(F, 0.8), { round: 0.030 }), [0.45, 0, 0]);
  b.add(both((s) => (dead && s < 0 ? { bone: head, at: [s * 0.172, 0.030, 0.022], skin: bare([0.012, 0.044, 0.044], [0.020, 0.024, 0.016], { rough: 0.9 }) } : { bone: head, at: [s * 0.172, 0.030, 0.022], skin: sleek([0.026, 0.052, 0.052], dead ? [0.60, 0.62, 0.40] : [0.94, 0.86, 0.66], { round: 0.022 }) }))).add(both((s) => (dead && s < 0 ? { bone: head, at: [s * 0.176, 0.030, 0.022], skin: glow([0.008, 0.012, 0.012], [0.60, 1.0, 0.30], 4) } : { bone: head, at: [s * 0.190, 0.030, 0.024], skin: sleek([0.012, 0.012, 0.030], BLACK, { rough: 0.05 }) })));
  for (const [l, z, , j] of arms) b.put(l, 0, 0, 0.050, scaly([0.022, 0.020, 0.062], F, { round: 0.015 })).put(z, 0, 0, 0.044, scaly([0.0165, 0.0150, 0.056], T, { round: 0.011 })).put(z, 0, j ? -0.006 : 0.010, 0.116, scaly([0.0110, 0.0100, 0.030], times(T, 0.62), { round: 0.008 }), [j ? 0.42 : -0.62, 0, 0]).put(z, 0, j ? -0.022 : 0.034, 0.150, scaly([0.0065, 0.0060, 0.016], times(T, 0.42), { round: 0.005 }), [j ? 0.75 : -1.05, 0, 0]);
  if (dead) { const M0: V3 = [0.020, 0.070, 0.020], M1: V3 = [0.110, 0.260, 0.060]; for (const [x, y, z, w, d] of [[0.060, 0.400, -0.020, 0.090, 0.070], [-0.110, 0.330, -0.160, 0.070, 0.060], [0.120, 0.250, 0.180, 0.060, 0.050]] as const) b.put(body, x, y, z, coat([w, 0.014, d], 0.110, M0, M1, { density: 150, clump: 0.9, comb: [0, -0.9, -0.4] })); for (const [x, y, z, r] of [[0.225, 0.120, -0.120, 0.030], [0.215, 0.180, -0.070, 0.022], [-0.222, -0.110, -0.130, 0.028], [-0.226, 0.150, 0.080, 0.024]] as const) b.put(body, x, y, z, made('sandstone', [r * 0.8, r, r], 0.62, 0.60, 0.52)).put(body, x * 1.10, y, z, bare([r * 0.3, r * 0.45, r * 0.45], [0.03, 0.03, 0.03], { rough: 0.9 })); }
  saddle(b, body, 0.408, 0.205, -0.060, 0.60);
  return { ...b, knot: { bone: body, at: [0, 0.38, 0.12] }, pose: (m, set) => {
    // it swings to and fro below its own weight; in a dash the arms fold into a point
    const dry = m.graze, t = m.time, dash = Math.max(swing(m.strike), 0), go = Math.min(1, m.gait * 1.3), rock = Math.sin(t * 1.5 + m.seed * 7) * (0.06 + 0.05 * go), hide = m.sit;
    set(body, m.tilt * 0.6 * (1 - dry) + rock * (1 - dry) + 0.20 * dash, 0, 0.04 * Math.sin(t * 1.1 + m.seed * 3) + 0.35 * dry, 0, 0.022 * Math.sin(t * 1.5 + 0.8 + m.seed * 7) * (1 - dry) - 0.05 * dry); set(head, m.headPitch * 0.3, m.headYaw * 0.35 * (1 - hide), 0, 0, 0, -0.120 * hide); set(hood, 0.10 + 0.34 * hide - 0.10 * Math.sin(t * 1.5 + m.seed * 7), 0, 0);
    arms.forEach(([l, z, i, j]) => { const v = Math.sin(t * 2.3 + i * 0.9 + j * 1.8 + m.seed * 5), out = (i - 2) * 0.24 * (1 - dash) * (1 - 0.4 * go); set(l, (j ? 0.34 : -0.16) * (1 - dash) + 0.16 * v * (1 - 0.7 * dash) + 0.3 * dry, out + 0.10 * v, 0, 0, 0, 0.03 * dash); set(z, 0.18 * Math.sin(t * 2.3 + i * 0.9 + j * 1.8 - 1 + m.seed * 5) + (j ? 0.10 : 0.16), -out * 0.5, 0); });
  } };
}

/** A head and a tail, for the time being. */
function tadpole(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.140, 0.030), t1 = b.bone(body, 0, 0, -0.090), t2 = b.bone(t1, 0, 0, -0.100), C: V3 = [0.175, 0.080, 0.028], P: V3 = [0.420, 0.250, 0.110], F: V3 = [0.300, 0.165, 0.070];
  b.put(body, 0, 0.012, 0.010, sleek([0.088, 0.070, 0.106], C, { rough: 0.62, round: 0.058 })).put(body, 0, -0.022, 0.016, sleek([0.076, 0.054, 0.096], P, { rough: 0.66, round: 0.048 })).put(body, 0, -0.018, 0.112, bare([0.030, 0.0035, 0.004], [0.030, 0.020, 0.014], { rough: 0.5 }));
  b.add(both((s) => ({ bone: body, at: [s * 0.074, 0.030, 0.066], skin: sleek([0.018, 0.026, 0.026], [0.72, 0.56, 0.18], { round: 0.016 }) }))).add(both((s) => ({ bone: body, at: [s * 0.086, 0.030, 0.070], skin: sleek([0.010, 0.017, 0.017], BLACK, { rough: 0.05, round: 0.008 }) })));
  b.put(t1, 0, 0, -0.045, sleek([0.026, 0.030, 0.060], C, { rough: 0.62 })).put(t1, 0, 0, -0.052, web([0.0045, 0.058, 0.055], F)).put(t2, 0, 0, -0.050, sleek([0.013, 0.018, 0.060], C)).put(t2, 0, 0, -0.045, web([0.0045, 0.050, 0.055], F)).put(t2, 0, 0, -0.112, web([0.0040, 0.026, 0.020], F));
  return { ...b, knot: { bone: body, at: [0, 0, 0] }, pose: (m, set) => {
    const p = beat(m, 13), dry = m.graze, a = 0.5 + 0.5 * Math.min(1, m.gait * 1.5);
    set(body, m.tilt * 0.8 * (1 - dry), Math.sin(p) * 0.16 * a, 0.9 * dry, 0, 0.010 * Math.sin(m.time * 1.7 + m.seed * 5) - 0.05 * dry); set(t1, 0, Math.sin(p - 1.0) * 0.62 * a, 0); set(t2, 0, Math.sin(p - 2.1) * 0.85 * a, 0);
  } };
}

// ------------------------------------------------------------------ where it is deep

/** Hangs in the dark behind its own lantern. `old`: as large as a boat, and as old as the sea. */
function angler(old = false): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.430, 0), jaw = b.bone(body, 0, -0.080, 0.030), t1 = b.bone(body, 0, 0.010, -0.300), t2 = b.bone(t1, 0, 0, -0.150), fins = [1, -1].map((s) => b.bone(body, s * 0.300, -0.060, 0.020)), rod = [b.bone(body, 0, 0.300, 0.130)]; rod.push(b.bone(rod[0]!, 0, 0.170, 0)); rod.push(b.bone(rod[1]!, 0, 0.150, 0)); const spines = [0, 1, 2].map(() => b.bone(body, 0, 0, 0)), rags = old ? [0.09, -0.07].map((x) => b.bone(body, x, 0.310, 0.060)) : [];
  const D: V3 = old ? [0.330, 0.310, 0.270] : [0.070, 0.056, 0.060], G: V3 = old ? [0.520, 0.480, 0.410] : [0.130, 0.100, 0.095], P: V3 = old ? [0.660, 0.600, 0.500] : [0.250, 0.180, 0.150], F: V3 = old ? [0.420, 0.300, 0.250] : [0.200, 0.070, 0.060], I: V3 = [0.86, 0.82, 0.68], L: V3 = old ? [0.72, 0.40, 1.0] : [0.22, 0.90, 1.0];
  const skin = (h: V3, c: V3, o: Partial<Skin> = {}) => made('leather', h, ...c, { rough: 0.34, wool: 4.5, round: Math.min(...h) * 0.75, ...o });
  b.put(body, 0, 0.080, -0.020, skin([0.270, 0.240, 0.290], D, { round: 0.170 })).put(body, 0, 0.030, -0.050, skin([0.320, 0.185, 0.250], D, { round: 0.140 })).put(body, 0, -0.110, -0.070, skin([0.260, 0.190, 0.240], G, { round: 0.140 })).put(body, 0, 0.030, -0.260, skin([0.170, 0.180, 0.110], D, { round: 0.090 }));
  // brow, cheeks and an upper lip full of teeth
  b.put(body, 0, 0.160, 0.220, skin([0.190, 0.085, 0.080], D, { round: 0.060 }), [0.35, 0, 0]).put(body, 0, 0.040, 0.250, skin([0.235, 0.046, 0.070], G, { round: 0.036 })).add(both((s) => ({ bone: body, at: [s * 0.255, 0.000, 0.150], skin: skin([0.062, 0.110, 0.120], G, { round: 0.050 }) }))).put(body, 0, -0.030, 0.180, bare([0.220, 0.050, 0.120], [0.060, 0.012, 0.014], { rough: 0.35 }));
  b.put(jaw, 0, -0.080, 0.190, skin([0.262, 0.060, 0.170], G, { round: 0.046 })).put(jaw, 0, -0.110, 0.090, skin([0.230, 0.060, 0.170], P, { round: 0.050 })).put(jaw, 0, -0.030, 0.355, skin([0.225, 0.036, 0.024], D, { round: 0.020 })).add(both((s) => ({ bone: jaw, at: [s * 0.250, -0.035, 0.220], tilt: [0, s * 0.10, 0], skin: skin([0.022, 0.036, 0.130], D, { round: 0.018 }) }))).put(jaw, 0, -0.018, 0.180, bare([0.150, 0.014, 0.110], [0.30, 0.050, 0.055], { rough: 0.2, round: 0.012 }));
  const tooth = (bone: number, x: number, y: number, z: number, l: number, t: V3) => { b.put(bone, x, y, z, bare([0.0105, l, 0.0095], I, { rough: 0.28, round: 0.005 }), t).put(bone, x + Math.sin(-t[2]) * l * 0.95, y + l * 1.0 * (bone === jaw ? 1 : -1), z, bare([0.0058, l * 0.42, 0.0055], times(I, 1.08), { rough: 0.28, round: 0.003 }), t); };
  [-0.195, -0.140, -0.088, -0.034, 0.026, 0.080, 0.138, 0.192].forEach((x, i) => { if (!old || i !== 2) tooth(jaw, x, 0.030 + (i % 2) * 0.012, 0.352 - Math.abs(x) * 0.18, 0.036 + (i % 3) * 0.013, [-0.14, 0, x * -0.5]); if (!old || i !== 5) tooth(body, x * 0.92 + 0.014, -0.022 - (i % 2) * 0.008, 0.306 - Math.abs(x) * 0.22, 0.026 + ((i + 1) % 3) * 0.010, [0.10, 0, x * 0.4]); });
  for (const s of [1, -1]) for (const [z, l] of [[0.260, 0.030], [0.180, 0.024]] as const) tooth(jaw, s * 0.240, 0.012, z, l, [0, 0, s * -0.1]);
  // small eyes that have not seen the sun for a long time
  b.add(both((s) => ({ bone: body, at: [s * 0.196, 0.150, 0.232], skin: skin([0.056, 0.056, 0.046], G, { round: 0.036 }) }))).add(both((s) => ({ bone: body, at: [s * 0.206, 0.152, 0.262], skin: old && s < 0 ? sleek([0.036, 0.036, 0.024], [0.56, 0.54, 0.50]) : glow([0.034, 0.034, 0.022], old ? [0.95, 0.62, 0.30] : [0.62, 0.86, 0.48], 0.7, { round: 0.020 }) }))).add(both((s) => ({ bone: body, at: [s * 0.210, 0.152, old && s < 0 ? 0.270 : 0.280], skin: sleek([0.013, 0.016, 0.009], BLACK, { rough: 0.05 }) })));
  // the lantern
  rod.forEach((r, i) => b.put(r, 0, [0.085, 0.075, 0.020][i]!, 0, skin([0.0165 - i * 0.004, [0.095, 0.085, 0.026][i]!, 0.0165 - i * 0.004], D, { round: 0.008 }))); const bulb = rod[2]!; b.put(bulb, 0, 0.066, 0, glow([0.042, 0.046, 0.042], L, 5, { round: 0.030 })).put(bulb, 0, 0.066, 0, glow([0.064, 0.068, 0.064], old ? [1.0, 0.55, 1.0] : [0.85, 0.75, 1.0], 13, { round: 0.045 }), undefined, 'mad').put(bulb, 0, 0.108, 0, skin([0.018, 0.014, 0.018], D)); for (const [x, z] of [[0.050, 0], [-0.050, 0], [0, 0.050], [0, -0.050]] as const) b.put(bulb, x, 0.040, z, glow([0.0045, 0.050, 0.0045], L, 2.2), [z * -9, 0, x * 9]); b.put(rod[1]!, 0, 0.080, 0.020, glow([0.007, 0.007, 0.007], L, 3)).put(rod[0]!, 0, 0.090, 0.020, glow([0.007, 0.007, 0.007], L, 3));
  // rows of lights along its sides
  b.add(both((s) => ({ bone: body, at: [s * 0.312, -0.030, 0.050], skin: glow([0.010, 0.010, 0.010], L, 3) }))).add(both((s) => ({ bone: body, at: [s * 0.318, -0.045, -0.050], skin: glow([0.012, 0.012, 0.012], L, 3) }))).add(both((s) => ({ bone: body, at: [s * 0.300, -0.050, -0.150], skin: glow([0.010, 0.010, 0.010], L, 3) }))).add(both((s) => ({ bone: t1, at: [s * 0.110, -0.030, -0.060], skin: glow([0.008, 0.008, 0.008], L, 3) })));
  b.put(t1, 0, 0, -0.060, skin([0.108, 0.128, 0.120], D, { round: 0.070 })).put(t2, 0, 0, -0.030, skin([0.056, 0.078, 0.080], D, { round: 0.040 })); for (const [y, l, r] of [[0.110, 0.120, 0.42], [0.040, 0.150, 0.14], [-0.040, 0.150, -0.14], [-0.110, 0.120, -0.42]] as const) b.put(t2, 0, y, -0.130, web([0.0085, 0.036, l * 0.62], F), [r, 0, 0]).put(t2, 0, y * 1.45, -0.130 - l * 0.52, web([0.0065, 0.013, l * 0.34], times(F, 0.6)), [r, 0, 0]);
  fins.forEach((f, i) => { const s = i ? -1 : 1; for (const [y, r] of [[0.050, 0.35], [0, 0], [-0.050, -0.35]] as const) b.put(f, s * 0.080, y, -0.050, web([0.090, 0.022, 0.0080], F), [0, s * 0.55, s * r]).put(f, s * 0.160, y + r * 0.075, -0.105, web([0.038, 0.007, 0.0060], times(F, 0.6)), [0, s * 0.55, s * r]); });
  // thorns, which it only puts out when it stands still
  const thorn = (bone: number, x: number, y: number, z: number, l: number, t: V3) => b.put(bone, x, y, z, bare([0.013, l, 0.013], times(I, old ? 0.72 : 0.60), { rough: 0.35, round: 0.006 }), t);
  for (const [x, z, l] of [[0, 0.020, 0.085], [0, -0.120, 0.100], [0, -0.250, 0.075], [0.130, -0.040, 0.070], [-0.130, -0.040, 0.070], [0.120, -0.190, 0.070], [-0.120, -0.190, 0.070]] as const) thorn(spines[0]!, x, 0.325 - Math.abs(x) * 0.25, z, l, [z * 1.4, 0, x * -3.2]); for (const [q, s] of [[spines[1]!, 1], [spines[2]!, -1]] as const) for (const [y, z] of [[0.120, -0.080], [0.020, -0.180], [-0.140, -0.050], [-0.120, -0.190]] as const) thorn(q, s * 0.325, y, z, 0.070, [0, z * 0.9 * s, s * -(Q - y * 2)]);
  b.fine(() => { for (const [x, y, z, r] of [[0.110, 0.300, 0.080, 0.022], [-0.090, 0.306, -0.060, 0.026], [0.170, 0.250, -0.150, 0.024], [-0.180, 0.246, 0.060, 0.020], [0.060, 0.310, -0.180, 0.018]] as const) b.put(body, x, y, z, skin([r, r * 0.6, r], G)); });
  if (old) { b.from = 1e9; const M0: V3 = [0.030, 0.060, 0.024], M1: V3 = [0.150, 0.230, 0.090]; rags.forEach((r, i) => { b.put(r, 0, 0.006, -0.010, coat([0.074, 0.012, 0.084], 0.020, M0, M1, { density: 300, clump: 0.7, second: M1 })); for (const [x, z, l, k] of [[-0.050, 0.030, 0.150, 1], [0.012, -0.040, 0.190, 0.8], [0.052, 0.022, 0.120, 1.2], [-0.020, 0.062, 0.100, 1.35]] as const) for (let j = 0; j < 3; j++) b.put(r, (i ? -x : x) + Math.sin(j * 1.7 + l * 40) * 0.012, 0.016 + l * (0.17 + j * 0.31), z - j * j * 0.013 - j * 0.006, web([0.0150 - j * 0.0036, l * 0.18, 0.0035], times(M1, k * (0.75 + j * 0.2))), [-0.10 - j * 0.17, 0.4 * x * 10, Math.sin(j * 1.7 + l * 40) * 0.12]); }); for (const [x, y, z, r] of [[0.300, 0.120, -0.060, 0.034], [0.285, 0.170, -0.130, 0.024], [-0.305, 0.050, -0.130, 0.036], [-0.230, 0.240, -0.060, 0.026]] as const) b.put(body, x, y, z, made('sandstone', [r, r, r], 0.70, 0.67, 0.60)).put(body, x * 1.08, y * 1.06, z, bare([r * 0.5, r * 0.5, r * 0.5], [0.03, 0.028, 0.026], { rough: 0.9 })); for (const [y, z] of [[0.080, 0.090], [0.030, 0.060], [-0.020, 0.030]] as const) b.put(body, 0.316, y, z, bare([0.006, 0.007, 0.060], [0.20, 0.12, 0.10], { rough: 0.6 }), [0.5, 0, 0]); }
  return { ...b, knot: { bone: bulb, at: [0, 0.066, 0] }, pose: (m, set) => {
    // the longer it stares at somebody, the further its lantern leans towards them
    const t = m.time, dry = m.graze, p = m.stride * 5 + t * 1.4, go = Math.min(1, m.gait * 1.5), stare = m.swell, still = 1 - Math.min(1, m.gait * 4), w = (l: number) => Math.sin(p - l) * (0.35 + 0.65 * go), nod = Math.sin(t * 1.3 + m.seed * 7), bite = swing(m.strike), shake = stare > 0.6 ? Math.sin(t * 40) * 0.012 * (stare - 0.6) * 2.5 : 0;
    set(body, m.tilt * 0.7 * (1 - dry) + m.headPitch * 0.5 * (1 - go) - 0.08 * stare, w(0) * 0.05 + m.headYaw * 0.35, 0.05 * nod * (1 - dry) + 0.7 * dry, shake, 0.022 * Math.sin(t * 1.1 + m.seed * 5) * (1 - dry) - 0.06 * dry); set(jaw, 0.10 + 0.06 * nod + 0.22 * stare + 0.42 * bite + 0.25 * dry * Math.max(0, Math.sin(t * 5)), 0, 0); set(t1, 0, w(1) * 0.24, 0); set(t2, 0, w(1.9) * 0.40, 0);
    set(rod[0]!, 0.42 - 0.30 * stare - 0.35 * go + 0.06 * nod, 0.10 * Math.sin(t * 0.9 + m.seed * 4), 0); set(rod[1]!, 0.62 - 0.35 * stare - 0.40 * go + 0.10 * Math.sin(t * 1.3 - 0.9 + m.seed * 7), 0, 0.12 * Math.sin(t * 0.8)); set(rod[2]!, 0.70 - 0.20 * stare + 0.16 * Math.sin(t * 1.3 - 1.8 + m.seed * 7), 0, 0.10 * Math.sin(t * 1.1));
    fins.forEach((f, i) => { const s = i ? -1 : 1, v = Math.sin(t * 3.4 + i * 0.7 + m.seed * 5); set(f, 0.2 * v, s * (0.15 + 0.38 * v + 0.45 * go), s * 0.08 * v); }); const out = -0.105 * (1 - still); set(spines[0]!, 0, 0, 0, 0, out); set(spines[1]!, 0, 0, 0, out); set(spines[2]!, 0, 0, 0, -out); rags.forEach((r, i) => set(r, 0.15 * Math.sin(t * 1.2 + i * 2), 0, 0));
  } };
}

export const WATER_BODIES = { trout: TROUT, char: CHAR, reef_fish: reef[0]!, pufferfish: puffer(), squid: squid(), glow_squid: squid(true), dolphin: dolphin(), axolotl: axolotl(TINTS[0]!), nautilus: nautilus(), grave_nautilus: nautilus(true), tadpole: tadpole(), anglerfish: angler(), great_angler: angler(true) };
export const WATER_LOOKS = { reef_fish: reef, axolotl: TINTS.map(axolotl) };
