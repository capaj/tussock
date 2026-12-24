import { TAU } from '../../core/math.ts';
import type { Skin } from '../../render/fur.ts';
import { BLACK, BRASS, Builder, bare, both, breath, coat, eye, forged, girth, saddle, tan, type Body, type V3 } from '../flesh.ts';
import { BACK, go, LIMBS, TOP } from '../gait.ts';
import { glow, made } from './kin.ts';

/** Horses and everything that has their legs: donkeys, mules, and two that should lie in their graves. */

function rig() {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, BACK, 0), neck = b.bone(body, 0, 0.10, 0.50), head = b.bone(neck, 0, 0.60, 0.02), ears = [1, -1].map((s) => b.bone(head, s * 0.058, 0.115, -0.045)), jaw = b.bone(head, 0, -0.055, 0.21);
  const legs = LIMBS.map((l) => { const top = b.bone(root, l.x, TOP, l.z), knee = b.bone(top, 0, -l.up, 0); return [top, knee, b.bone(knee, 0, -l.low, 0)] as const; }), tail = b.bone(body, 0, 0.20, -0.66), brush = b.bone(tail, 0, -0.30, -0.02);
  return { b, root, body, neck, head, ears, jaw, legs, tail, brush };
}
type Rig = ReturnType<typeof rig>;

/** Seat, girth and bridle. */
function harness({ b, body, head }: Rig) {
  saddle(b, body, 0.272, 0.270, -0.02, 1);
  girth(b, body, 0.26, -0.272, 0.274, 0.12);
  const strap = (bone: number, x: number, y: number, z: number, half: V3, tilt?: V3) => b.put(bone, x, y, z, tan(half, 0.5), tilt, 'saddle');
  strap(head, 0, 0.000, 0.305, [0.094, 0.099, 0.013]); strap(head, 0, 0.158, 0.012, [0.112, 0.010, 0.016]);
  for (const s of [1, -1]) { strap(head, s * 0.119, 0.050, 0.020, [0.006, 0.112, 0.014]); strap(head, s * 0.103, 0.010, 0.190, [0.006, 0.011, 0.125], [0, s * 0.16, 0]); b.put(head, s * 0.100, -0.030, 0.312, forged([0.008, 0.026, 0.026], BRASS), undefined, 'saddle'); }
}
/** Two crates and a strap across the back. `w`: half the width of the barrel, `y`: how high its back is above the bone. */
export function packs(b: Builder, bone: number, w: number, y: number, z: number, k = 1) {
  const wood = (h: V3, m = 1): Skin => made('oak_planks', h, 0.50 * m, 0.34 * m, 0.20 * m), on = (x: number, h: number, d: number, s: Skin, tilt?: V3) => b.put(bone, x, y + h, z + d, s, tilt, 'packs');
  on(0, 0.012, 0, tan([w * 0.98, 0.014, 0.040 * k], 0.6)); on(0, 0.006, 0, made('weave', [w * 0.97, 0.014, 0.215 * k], 0.42, 0.33, 0.22, { wool: 3 }));
  for (const s of [1, -1]) {
    const x = s * (w + 0.105 * k);
    on(x, -0.215 * k, 0, wood([0.098 * k, 0.150 * k, 0.185 * k])); on(x, -0.055 * k, 0, wood([0.106 * k, 0.028 * k, 0.196 * k], 0.72)); on(x, -0.352 * k, 0, wood([0.104 * k, 0.018 * k, 0.192 * k], 0.62));
    on(x + s * 0.100 * k, -0.120 * k, 0, forged([0.010, 0.036 * k, 0.026 * k], BRASS)); on(x, -0.200 * k, 0, tan([0.103 * k, 0.165 * k, 0.020 * k], 0.6)); on(s * (w + 0.010), -0.075 * k, 0, tan([0.012, 0.100 * k, 0.040 * k], 0.6));
  }
}

/** How any of them moves. */
const alive = (k: Rig): Body => {
  const { b, body, neck, head, ears, jaw, legs, tail, brush } = k;
  return { ...b, knot: { bone: head, at: [0, -0.095, 0.12] }, pose: (m, set) => {
    const { v, mix: [trot, canter, gallop], tip, rear, loft } = go(m, body, legs, breath(m) * 1.4, set), busy = Math.min(1, v), run = canter * (0.75 + 0.25 * gallop), p = m.stride * TAU;
    // the head nods with every step of a walk, is carried still at a trot and swings with the leaps of a gallop
    const nod = busy * (1 - loft) * ((1 - trot) * 0.055 * Math.cos(2 * p - 1.3) + trot * (1 - canter) * 0.014 * Math.cos(2 * p) + canter * 0.085 * Math.cos(p - 3.6));
    set(neck, 0.62 - 0.05 * trot + 0.27 * run + m.graze * 1.74 + nod + 0.62 * rear - tip * 0.65 + m.headPitch * 0.35, m.headYaw * 0.45 + Math.max(-0.35, Math.min(0.35, m.veer * 0.11)), 0, 0, -0.05 * m.graze);
    set(head, 0.20 + m.headPitch * 0.5 - m.graze * (0.98 + 0.05 * Math.sin(m.time * 5)) - nod * 0.75 - 0.20 * run - 0.30 * rear, m.headYaw * 0.45, 0);
    set(jaw, m.graze * 0.12 * (0.5 + 0.5 * Math.sin(m.time * 9)) + 0.18 * rear, 0, 0);
    const mood = m.mad || rear > 0.1 ? 1 : 0, tw = Math.max(0, Math.sin(m.time * 0.7 + m.seed * 19)) ** 16;
    set(ears[0]!, 0.12 - 0.75 * mood - 0.25 * run + 0.3 * tw, 0.2 * tw, -0.10); set(ears[1]!, 0.12 - 0.75 * mood - 0.25 * run, 0, 0.10);
    const swish = Math.sin(m.time * 1.6 + m.seed * 9) * 0.22 * (1 - 0.6 * run) + Math.sin(m.time * 5) * 0.35 * tw + busy * (1 - run) * 0.10 * Math.sin(p) - m.veer * 0.10, bounce = busy * (trot * (1 - canter) * 0.10 * Math.cos(2 * p - 4.6) + canter * 0.13 * Math.cos(p - 5.0));
    set(tail, 0.18 + 0.24 * trot + 0.62 * run + 0.35 * loft + bounce, 0, swish); set(brush, -0.05 + 0.18 * run - bounce * 1.3, 0, swish * 0.8);
  } };
};

/** Colours: coat, mane, lower legs, and white on the face and the feet. `ears`: how long they are; `ass`: a mane that stands up, a tassel at the end of the tail and a pale nose; `rot`: it has been dead for a while. */
interface Hide { root: V3; tip: V3; second?: V3; pattern?: number; mane: [V3, V3]; sock: V3; blaze: boolean; feet: boolean; ears?: number; ass?: boolean; rot?: boolean }
const STEEDS: Hide[] = [
  { root: [0.115, 0.034, 0.012], tip: [0.41, 0.150, 0.048], mane: [[0.012, 0.009, 0.008], [0.060, 0.046, 0.040]], sock: [0.030, 0.021, 0.017], blaze: true, feet: false },          // bay
  { root: [0.150, 0.046, 0.014], tip: [0.53, 0.205, 0.062], mane: [[0.36, 0.20, 0.080], [0.86, 0.62, 0.34]], sock: [0.33, 0.125, 0.040], blaze: true, feet: true },              // chestnut with a light mane
  { root: [0.010, 0.008, 0.008], tip: [0.062, 0.050, 0.046], mane: [[0.008, 0.007, 0.007], [0.050, 0.042, 0.040]], sock: [0.026, 0.021, 0.019], blaze: false, feet: true },    // black
  { root: [0.46, 0.44, 0.415], tip: [0.92, 0.90, 0.865], mane: [[0.50, 0.485, 0.46], [0.95, 0.94, 0.91]], sock: [0.70, 0.67, 0.63], blaze: false, feet: false },               // white
  { root: [0.150, 0.150, 0.155], tip: [0.50, 0.50, 0.505], second: [0.86, 0.85, 0.83], pattern: 6, mane: [[0.060, 0.060, 0.064], [0.30, 0.30, 0.31]], sock: [0.12, 0.12, 0.125], blaze: false, feet: false }, // dapple grey
  { root: [0.36, 0.205, 0.075], tip: [0.84, 0.575, 0.265], mane: [[0.60, 0.52, 0.38], [0.95, 0.89, 0.74]], sock: [0.55, 0.36, 0.165], blaze: true, feet: true },              // palomino
  { root: [0.120, 0.042, 0.018], tip: [0.43, 0.180, 0.072], second: [0.90, 0.87, 0.80], pattern: 2, mane: [[0.35, 0.33, 0.30], [0.90, 0.87, 0.80]], sock: [0.78, 0.74, 0.67], blaze: true, feet: true }, // pinto
];
export const HORSE_COATS = STEEDS.length;
const DONKEYS: Hide[] = [
  { root: [0.155, 0.125, 0.105], tip: [0.50, 0.43, 0.375], second: [0.86, 0.82, 0.76], pattern: 1, mane: [[0.030, 0.024, 0.021], [0.135, 0.108, 0.090]], sock: [0.42, 0.36, 0.31], blaze: false, feet: false, ears: 1.95, ass: true },
  { root: [0.100, 0.056, 0.032], tip: [0.360, 0.225, 0.135], second: [0.80, 0.72, 0.60], pattern: 1, mane: [[0.022, 0.015, 0.012], [0.105, 0.070, 0.048]], sock: [0.29, 0.18, 0.11], blaze: false, feet: false, ears: 1.95, ass: true },
];
const MULE: Hide = { root: [0.050, 0.026, 0.015], tip: [0.225, 0.120, 0.066], second: [0.62, 0.45, 0.30], pattern: 1, mane: [[0.012, 0.009, 0.008], [0.060, 0.044, 0.036]], sock: [0.070, 0.040, 0.026], blaze: false, feet: false, ears: 1.5, ass: true };
const GRAVE: Hide = { root: [0.060, 0.082, 0.050], tip: [0.245, 0.300, 0.185], second: [0.115, 0.045, 0.038], pattern: 2, mane: [[0.020, 0.030, 0.020], [0.090, 0.120, 0.080]], sock: [0.060, 0.070, 0.050], blaze: false, feet: false, rot: true };

function horse(c: Hide): Body {
  const k = rig(), { b, body, neck, head, ears, jaw, legs, tail, brush } = k, long: Partial<Skin> = { density: 190, clump: 0.95 };
  const W: V3 = [0.92, 0.89, 0.83], f: Partial<Skin> = { density: 330, clump: 0.25, second: c.second ?? W, pattern: c.pattern ?? 0, comb: [0, -0.3, -0.5] }, dark = c.sock, plain = c.pattern === 1 ? 0 : f.pattern!, muzzle: V3 = c.ass ? [0.62, 0.55, 0.48] : c.blaze ? [0.42, 0.29, 0.26] : [dark[0] * 1.6 + 0.02, dark[1] * 1.6 + 0.02, dark[2] * 1.6 + 0.02];
  // barrel, shoulders, quarters
  b.put(body, 0, 0, 0, coat([0.262, 0.262, 0.46], 0.016, c.root, c.tip, { ...f, round: 0.16 }));
  b.put(body, 0, 0.012, 0.40, coat([0.250, 0.300, 0.200], 0.016, c.root, c.tip, { ...f, round: 0.13 }));
  b.put(body, 0, 0.030, -0.44, coat([0.268, 0.292, 0.235], 0.016, c.root, c.tip, { ...f, round: 0.15 }));
  // neck, crest and mane
  b.put(neck, 0, 0.21, 0.015, coat([0.118, 0.330, 0.178], 0.015, c.root, c.tip, { ...f, pattern: plain, round: 0.075 }), [0.10, 0, 0]);
  b.put(neck, 0, 0.44, 0.03, coat([0.098, 0.190, 0.140], 0.015, c.root, c.tip, { ...f, pattern: plain, round: 0.065 }));
  if (c.ass) { // bristles that stand up, and a dark cross over the shoulders
    b.put(neck, 0, 0.30, -0.165, coat([0.026, 0.300, 0.018], 0.085, ...c.mane, { density: 230, clump: 0.7, comb: [0, 0.5, -1.0] }), [0.10, 0, 0]).put(head, 0, 0.155, 0.030, coat([0.026, 0.014, 0.050], 0.080, ...c.mane, { density: 230, clump: 0.7, comb: [0, 0.9, 0.5] }));
    b.put(body, 0, 0.312, 0.395, coat([0.254, 0.010, 0.026], 0.018, ...c.mane, { density: 330 })).put(body, 0, 0.286, 0, coat([0.024, 0.012, 0.640], 0.018, ...c.mane, { density: 330, comb: [0, 0, -0.8] })).add(both((s) => ({ bone: body, at: [s * 0.256, 0.160, 0.395], skin: coat([0.008, 0.150, 0.022], 0.016, ...c.mane, { density: 330 }) })));
  } else {
    b.put(neck, 0.030, 0.30, -0.178, coat([0.044, 0.310, 0.026], 0.235, ...c.mane, { ...long, ...(c.rot ? { density: 90 } : {}), comb: [1.15, -1.0, -0.15] }), [0.10, 0, 0]);
    b.put(head, 0.012, 0.150, 0.045, coat([0.042, 0.018, 0.060], 0.185, ...c.mane, { ...long, comb: [0.22, -0.7, 1.0] }));
  }
  // head
  b.put(head, 0, 0.030, 0.055, coat([0.108, 0.120, 0.150], 0.013, c.root, c.tip, { ...f, pattern: c.blaze ? 5 : plain, round: 0.05 }));
  b.put(head, 0, 0.000, 0.265, coat([0.080, 0.086, 0.135], 0.011, c.root, c.tip, { ...f, pattern: c.blaze ? 5 : plain, round: 0.036 }));
  if (c.ass) b.put(head, 0, -0.004, 0.385, coat([0.084, 0.080, 0.062], 0.012, [0.5, 0.45, 0.40], W, { density: 330, comb: [0, -0.2, -0.4], round: 0.036 }));
  b.put(head, 0, -0.012, 0.425, bare([0.079, 0.073, 0.056], muzzle, { rough: 0.55, round: 0.034 }));
  b.add(both((s) => ({ bone: head, at: [s * 0.046, 0.012, 0.474], tilt: [0, s * 0.35, s * 0.35], skin: bare([0.015, 0.022, 0.010], BLACK, { rough: 0.5 }) })));
  b.put(jaw, 0, -0.030, 0.115, coat([0.060, 0.028, 0.125], 0.010, c.root, c.tip, { ...f, pattern: 0 })).put(jaw, 0, -0.026, 0.225, bare([0.056, 0.026, 0.034], muzzle.map((v) => v * 0.85) as V3, { rough: 0.55 }));
  if (c.rot) b.add(both((s) => ({ bone: head, at: [s * 0.102, 0.062, 0.130], skin: bare([0.016, 0.040, 0.040], [0.030, 0.016, 0.014], { rough: 0.8 }) }))).add(both((s) => ({ bone: head, at: [s * 0.112, 0.062, 0.134], skin: glow([0.008, 0.018, 0.018], [0.95, 0.24, 0.05], 4), tag: 'glow' })));
  else b.add(both((s) => ({ bone: head, at: [s * 0.102, 0.062, 0.130], skin: eye(0.034) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.104, 0.104, 0.130], tilt: [0, 0, s * 0.25], skin: coat([0.014, 0.012, 0.044], 0.010, c.root, c.tip, { ...f, pattern: 0 }) })));
  const l = c.ears ?? 1, wide = 1 + (l - 1) * 0.35;
  ears.forEach((e, i) => { if (c.rot && i) return; b.put(e, 0, 0.068 * l, 0, coat([0.027 * wide, 0.070 * l, 0.017], 0.012, c.root, c.tip, { ...f, pattern: 0, comb: [0, 0.4, 0] })).put(e, 0, 0.066 * l, 0.016, coat([0.015 * wide, 0.052 * l, 0.005], 0.012, [0.20, 0.13, 0.10], [0.55, 0.42, 0.34], { density: 330, comb: [0, 0.4, 0.2] })); if (l > 1) b.put(e, 0, 0.130 * l, 0, coat([0.021 * wide, 0.020, 0.016], 0.014, ...c.mane, { density: 330, comb: [0, 0.6, 0] })); });
  // legs: strong at the top, dry further down, with long hair above the hoof
  const S0: V3 = c.feet ? [0.5, 0.48, 0.44] : [dark[0] * 0.4, dark[1] * 0.4, dark[2] * 0.4], S1: V3 = c.feet ? W : [dark[0] * 1.6, dark[1] * 1.6, dark[2] * 1.6], half = (p: V3, q: V3): V3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], J: [V3, V3] = [half(dark, c.root), half(dark, c.tip)];
  legs.forEach(([q, n, h], i) => {
    const back = i > 1, down: Partial<Skin> = { ...f, pattern: plain, comb: [0, -0.7, -0.2] };
    if (back) {
      b.put(q, 0, -0.045, 0.010, coat([0.106, 0.170, 0.152], 0.014, c.root, c.tip, { ...down, round: 0.06 }));
      b.put(q, 0, -0.265, -0.004, coat([0.076, 0.130, 0.092], 0.013, c.root, c.tip, { ...down, round: 0.04 }));
      b.put(q, 0, -0.420, -0.014, coat([0.058, 0.066, 0.076], 0.012, ...J, { ...f, pattern: 0 }));
    } else {
      b.put(q, 0, -0.070, 0, coat([0.092, 0.170, 0.116], 0.014, c.root, c.tip, { ...down, round: 0.05 }));
      b.put(q, 0, -0.275, 0, coat([0.070, 0.120, 0.080], 0.013, c.root, c.tip, { ...down, round: 0.036 }));
      b.put(q, 0, -0.415, 0.004, coat([0.059, 0.058, 0.064], 0.012, ...J, { ...f, pattern: 0 }));
    }
    b.put(n, 0, back ? -0.195 : -0.190, back ? -0.004 : 0, coat([0.044, 0.190, 0.052], 0.012, c.feet ? c.root : S0, c.feet ? c.tip : S1, { ...f, pattern: 0, comb: [0, -0.8, 0] }));
    b.put(n, 0, back ? -0.352 : -0.346, -0.006, coat([0.053, 0.050, 0.060], c.ass ? 0.020 : 0.056, S0, S1, { ...long, density: 230, comb: [0, -1.1, -0.15] }));
    b.put(h, 0, -0.048, 0.010, bare([0.066, 0.048, 0.080], [0.060, 0.047, 0.038], { rough: 0.38, round: 0.018 }));
  });
  if (c.ass) b.put(tail, 0, -0.14, -0.030, coat([0.024, 0.160, 0.024], 0.014, c.root, c.tip, { ...f, pattern: 0, comb: [0, -0.7, 0] })).put(brush, 0, -0.10, -0.01, coat([0.026, 0.120, 0.026], 0.120, ...c.mane, { ...long, comb: [0, -1.1, -0.1] }));
  else b.put(tail, 0, -0.13, -0.045, coat([0.036, 0.165, 0.036], 0.130, ...c.mane, { ...long, comb: [0, -1.0, -0.25] })).put(brush, 0, -0.14, -0.03, coat([0.040, 0.180, 0.040], 0.160, ...c.mane, { ...long, comb: [0, -1.1, -0.1] }));
  if (c.rot) wounds(k);
  harness(k);
  if (c.ass) packs(b, body, 0.268, 0.300, -0.42);
  return alive(k);
}
const RIB = (h: V3): Skin => bare(h, [0.62, 0.55, 0.42], { rough: 0.6 }), HOLE = (h: V3): Skin => bare(h, [0.080, 0.026, 0.024], { rough: 0.8 });
/** What is left of a horse when nobody has looked after it. */
function wounds({ b, body, neck, head, legs }: Rig) {
  b.put(body, 0.262, 0.010, 0.000, HOLE([0.018, 0.170, 0.250])); for (let i = 0; i < 5; i++) b.put(body, 0.280, 0.015, -0.190 + i * 0.095, RIB([0.013, 0.170, 0.018]), [0.08, 0, 0]);
  b.put(body, -0.262, 0.070, -0.440, HOLE([0.018, 0.120, 0.130])).put(body, -0.280, 0.080, -0.440, RIB([0.013, 0.024, 0.115])).put(neck, -0.112, 0.300, 0.040, HOLE([0.016, 0.130, 0.090]), [0.1, 0, 0]).put(neck, -0.122, 0.300, 0.040, RIB([0.013, 0.110, 0.030]), [0.1, 0, 0]);
  b.put(head, 0.078, 0.000, 0.300, RIB([0.012, 0.064, 0.105])); for (let i = 0; i < 4; i++) b.put(head, 0.088, -0.058, 0.225 + i * 0.042, RIB([0.007, 0.016, 0.014]));
  b.put(legs[1]![0], -0.060, -0.180, 0.020, HOLE([0.040, 0.090, 0.080])).put(legs[1]![0], -0.092, -0.180, 0.020, RIB([0.014, 0.085, 0.026])).put(legs[2]![1], 0, -0.170, 0.012, RIB([0.030, 0.140, 0.052]));
}

/** Nothing but bones, and a little cold light inside. */
function boneHorse(): Body {
  const k = rig(), { b, body, neck, head, ears, jaw, legs, tail, brush } = k, I: V3 = [0.66, 0.61, 0.50], B = (h: V3, m = 1): Skin => made('plaster', h, I[0] * m, I[1] * m, I[2] * m, { rough: 0.6, wool: 1.6, round: Math.min(...h) * 0.6 }), dark = (h: V3): Skin => bare(h, [0.030, 0.026, 0.030], { rough: 0.9 }), L: V3 = [0.35, 0.80, 1.0];
  for (let i = 0; i < 9; i++) b.put(body, 0, 0.215 - Math.abs(i - 4) * 0.006, 0.42 - i * 0.115, B([0.036, 0.034, 0.046], 0.95)).put(body, 0, 0.272, 0.42 - i * 0.115, B([0.011, 0.042, 0.026], 0.85), [-0.35, 0, 0]);
  for (let i = 0; i < 6; i++) { const z = 0.40 - i * 0.115, w = [0.190, 0.225, 0.240, 0.235, 0.215, 0.170][i]!, h = [0.200, 0.225, 0.225, 0.200, 0.165, 0.120][i]!; b.add(both((s) => ({ bone: body, at: [s * w * 0.55, 0.185, z], tilt: [0, 0, s * -0.42], skin: B([w * 0.52, 0.014, 0.020]) }))).add(both((s) => ({ bone: body, at: [s * w, 0.125 - h * 0.52, z + 0.012], tilt: [0.10, 0, s * -0.06], skin: B([0.013, h * 0.56, 0.021]) }))).add(both((s) => ({ bone: body, at: [s * w * 0.60, 0.090 - h, z + 0.020], tilt: [0, 0, s * 0.35], skin: B([w * 0.44, 0.012, 0.018], 0.9) }))); }
  b.put(body, 0, -0.130, 0.260, B([0.030, 0.020, 0.250], 0.9)).put(body, 0, 0.150, -0.500, B([0.105, 0.050, 0.130])).add(both((s) => ({ bone: body, at: [s * 0.150, 0.110, -0.470], tilt: [0.5, 0, s * 0.35], skin: B([0.034, 0.140, 0.080], 1.05) }))).add(both((s) => ({ bone: body, at: [s * 0.190, 0.080, 0.400], tilt: [-0.35, 0, s * -0.12], skin: B([0.018, 0.200, 0.080], 1.05) })));
  b.put(body, 0, 0.000, 0.100, glow([0.070, 0.070, 0.090], L, 1.6, { clear: 0.55, round: 0.05 })); // whatever keeps it going
  for (let i = 0; i < 6; i++) b.put(neck, 0, 0.040 + i * 0.105, 0.010 + Math.sin(i * 0.6) * 0.030, B([0.040 - i * 0.002, 0.040, 0.046]), [0.12 - i * 0.05, 0, 0]).put(neck, 0, 0.045 + i * 0.105, -0.050 + Math.sin(i * 0.6) * 0.030, B([0.010, 0.020, 0.034], 0.9), [0.4, 0, 0]);
  b.put(neck, 0, 0.300, -0.120, coat([0.012, 0.280, 0.012], 0.150, [0.10, 0.13, 0.16], [0.42, 0.52, 0.58], { density: 60, clump: 1, comb: [0.6, -0.9, -0.5] }), [0.10, 0, 0]);
  // a long skull
  b.put(head, 0, 0.045, 0.030, B([0.090, 0.090, 0.110], 1.05)).put(head, 0, 0.055, 0.250, B([0.052, 0.050, 0.170], 1.05)).add(both((s) => ({ bone: head, at: [s * 0.050, 0.005, 0.240], skin: B([0.022, 0.044, 0.160]) }))).put(head, 0, 0.030, 0.425, B([0.060, 0.052, 0.046], 1.05)).put(head, 0, 0.066, 0.400, dark([0.030, 0.018, 0.050])).add(both((s) => ({ bone: head, at: [s * 0.076, 0.062, 0.118], skin: dark([0.022, 0.040, 0.046]) }))).add(both((s) => ({ bone: head, at: [s * 0.086, 0.062, 0.120], skin: glow([0.010, 0.016, 0.018], L, 7), tag: 'glow' })));
  for (let i = 0; i < 6; i++) b.add(both((s) => ({ bone: head, at: [s * 0.045, -0.042, 0.250 + i * 0.034], skin: B([0.010, 0.018, 0.012], 1.2) })));
  b.add(both((s) => ({ bone: jaw, at: [s * 0.046, -0.040, 0.080], skin: B([0.014, 0.034, 0.150]) }))).put(jaw, 0, -0.045, 0.215, B([0.046, 0.024, 0.030])); for (let i = 0; i < 4; i++) b.add(both((s) => ({ bone: jaw, at: [s * 0.042, 0.004, 0.110 + i * 0.036], skin: B([0.009, 0.016, 0.012], 1.2) })));
  ears.forEach((e) => b.put(e, 0, 0.020, 0, B([0.016, 0.026, 0.012], 0.9)));
  legs.forEach(([q, n, h], i) => { const back = i > 1; b.put(q, 0, -0.060, 0, B([0.050, 0.060, 0.060], 1.05)).put(q, 0, -0.220, 0, B([0.028, 0.190, 0.034])).put(q, 0, -0.415, 0, B([0.046, 0.044, 0.056], 1.05)).put(n, 0, -0.190, 0, B([0.024, 0.170, 0.030])).put(n, 0.0, -0.180, -0.040, B([0.010, 0.130, 0.012], 0.85)).put(n, 0, back ? -0.352 : -0.346, 0, B([0.036, 0.034, 0.044], 1.05)).put(h, 0, -0.048, 0.010, bare([0.062, 0.048, 0.076], [0.060, 0.056, 0.060], { rough: 0.4, round: 0.018 })); });
  for (let i = 0; i < 4; i++) b.put(tail, 0, -0.030 - i * 0.078, -0.020 - i * 0.006, B([0.020 - i * 0.002, 0.030, 0.020 - i * 0.002])); b.put(brush, 0, -0.030, 0, B([0.012, 0.040, 0.012])).put(brush, 0, -0.080, -0.02, coat([0.014, 0.090, 0.014], 0.170, [0.10, 0.13, 0.16], [0.42, 0.52, 0.58], { density: 70, clump: 1, comb: [0, -1.1, -0.1] }));
  harness(k);
  return alive(k);
}

export const STEED_BODIES = { horse: horse(STEEDS[0]!), donkey: horse(DONKEYS[0]!), mule: horse(MULE), bone_horse: boneHorse(), grave_horse: horse(GRAVE) };
export const STEED_LOOKS = { horse: STEEDS.map(horse), donkey: DONKEYS.map(horse) };
