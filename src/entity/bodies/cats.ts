import type { Skin } from '../../render/fur.ts';
import { BLACK, bare, both, coat, type Band, type Body, type V3 } from '../flesh.ts';
import { quad, stalk, swing, tipped, twitch } from './kin.ts';

/** Cats, and the bears: one is black and white and eats reeds, the other one lives on the ice. */

const W: V3 = [0.90, 0.87, 0.81], W0: V3 = [0.55, 0.51, 0.45], half = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

interface Tom { root: V3; tip: V3; second?: V3; pattern?: number; /** Chest, muzzle and belly. */ bib?: [V3, V3]; paws?: [V3, V3]; /** Face, ears, legs and tail. */ mask?: [V3, V3]; eyes: V3; long?: boolean; rings?: boolean }
const WHITE: [V3, V3] = [W0, W], SOOT: [V3, V3] = [[0.010, 0.009, 0.010], [0.062, 0.055, 0.058]];
const TOMS: Tom[] = [
  { root: [0.105, 0.075, 0.048], tip: [0.47, 0.36, 0.245], second: [0.055, 0.036, 0.024], pattern: 4, bib: [[0.45, 0.37, 0.27], [0.84, 0.76, 0.64]], eyes: [0.36, 0.52, 0.09], rings: true },  // tabby
  { root: [0.26, 0.090, 0.024], tip: [0.90, 0.45, 0.145], second: [0.50, 0.17, 0.040], pattern: 4, bib: WHITE, paws: WHITE, eyes: [0.70, 0.42, 0.05], rings: true },                          // ginger
  { root: SOOT[0], tip: SOOT[1], bib: WHITE, paws: WHITE, eyes: [0.62, 0.62, 0.07] },                                                                                                          // black in a white shirt
  { root: [0.010, 0.009, 0.011], tip: [0.052, 0.047, 0.055], eyes: [0.88, 0.58, 0.04] },                                                                                                       // black
  { root: W0, tip: W, eyes: [0.12, 0.36, 0.72] },                                                                                                                                              // white
  { root: [0.095, 0.105, 0.125], tip: [0.35, 0.375, 0.415], eyes: [0.86, 0.40, 0.03] },                                                                                                        // blue-grey
  { root: [0.42, 0.33, 0.22], tip: [0.90, 0.80, 0.64], mask: [[0.032, 0.020, 0.015], [0.150, 0.098, 0.070]], eyes: [0.10, 0.34, 0.80] },                                                        // pale with a dark face
  { root: W0, tip: W, second: [0.72, 0.31, 0.075], pattern: 2, mask: undefined, bib: WHITE, paws: WHITE, eyes: [0.40, 0.55, 0.10] },                                                           // patches
  { root: [0.15, 0.15, 0.155], tip: [0.70, 0.70, 0.70], second: [0.060, 0.060, 0.066], pattern: 4, bib: WHITE, eyes: [0.20, 0.58, 0.20], rings: true },                                         // silver
  { root: [0.38, 0.27, 0.16], tip: [0.93, 0.80, 0.60], bib: WHITE, eyes: [0.80, 0.44, 0.04], long: true },                                                                                     // long cream-coloured hair
];
export const BLACK_CAT = 3;
const JUNGLE: Tom = { root: [0.24, 0.125, 0.036], tip: [0.86, 0.56, 0.215], second: [0.045, 0.028, 0.018], pattern: 6, bib: WHITE, eyes: [0.66, 0.60, 0.08], rings: true };

/** `k`: how big it is, `wild`: longer legs, round black ears with a white spot. */
function cat(c: Tom, k = 1, wild = false): Body {
  const S = (x: number, y: number, z: number): V3 => [x * k, y * k, z * k], up = wild ? 0.045 : 0, L = c.long ? 1.9 : 1;
  const q = quad({ mid: (0.33 + up) * k, legs: [0.058 * k, 0.150 * k, -0.150 * k, (0.285 + up) * k, (0.135 + up * 0.5) * k], neck: S(0, 0.052, 0.172), head: S(0, 0.088, 0.045), jaw: S(0, -0.026, 0.055), ears: S(0.047, 0.066, -0.004), tail: S(0, 0.058, -0.200), links: [S(0, 0, -0.140), S(0, 0, -0.135)] }), { b, body, neck, head, jaw, ears, tail, legs } = q;
  const f: Partial<Skin> = { density: 300, clump: 0.35 + (L > 1 ? 0.4 : 0), second: c.second ?? W, pattern: c.pattern ?? 0, comb: [0, -0.25, -0.6] }, far = k * L, [M0, M1] = c.mask ?? [c.root, c.tip], [B0, B1] = c.bib ?? [c.root, c.tip], [P0, P1] = c.paws ?? c.bib ?? [M0, M1], [T0, T1]: [V3, V3] = c.rings ? [half(c.second!, 0.7), c.second!] : [M0, M1], own = c.pattern === 2 ? f : { ...f, pattern: 0 };
  const F = (bone: number, x: number, y: number, z: number, h: V3, l: number, r: V3, t: V3, o: Partial<Skin> = {}, tilt?: V3) => b.put(bone, x * k, y * k, z * k, coat(S(...h), l * far, r, t, { ...own, ...o }), tilt);
  // a slender trunk, deeper at the chest
  F(body, 0, 0, -0.015, [0.074, 0.076, 0.185], 0.020, c.root, c.tip, { ...f, round: 0.045 * k }); F(body, 0, 0.004, 0.120, [0.071, 0.083, 0.080], 0.024, c.root, c.tip, f); F(body, 0, -0.004, -0.150, [0.073, 0.080, 0.070], 0.022, c.root, c.tip, f);
  F(body, 0, -0.062, 0, [0.052, 0.026, 0.150], 0.024, B0, B1, { comb: [0, -0.5, -0.4] });
  F(neck, 0, 0.034, 0.008, [0.050, 0.066, 0.048], 0.022, c.root, c.tip, f, [0.35, 0, 0]); F(neck, 0, -0.012, 0.046, [0.043, 0.060, 0.020], 0.030, B0, B1, { comb: [0, -0.8, 0.2] });
  // head: broad cheeks, a short nose, big eyes
  F(head, 0, 0.028, 0.026, [0.074, 0.060, 0.062], 0.016, c.root, c.tip, { ...f, pattern: c.pattern === 4 ? 4 : own.pattern, comb: [0, -0.05, -0.5], round: 0.032 * k });
  if (c.mask) F(head, 0, 0.012, 0.070, [0.054, 0.046, 0.030], 0.012, M0, M1);
  for (const s of [1, -1]) F(head, s * 0.058, 0.004, 0.040, [0.022, 0.030, 0.030], 0.024, B0, B1, { comb: [s * 0.6, -0.3, -0.5] }, [0, s * 0.35, 0]);
  F(head, 0, 0.001, 0.098, [0.033, 0.021, 0.018], 0.008, c.mask ? M0 : B0, c.mask ? M1 : B1, { density: 360, comb: [0, -0.2, 0] }); F(jaw, 0, -0.004, 0.026, [0.024, 0.009, 0.026], 0.006, B0, B1, { density: 360 });
  b.put(head, 0, 0.019 * k, 0.1165 * k, bare(S(0.0105, 0.007, 0.005), c.mask ? [0.10, 0.05, 0.045] : [0.62, 0.27, 0.25], { rough: 0.35 }));
  b.add(both((s) => ({ bone: head, at: S(s * 0.0365, 0.040, 0.0855), tilt: [0, s * 0.22, s * 0.14], skin: bare(S(0.0195, 0.0165, 0.008), c.eyes, { rough: 0.06, round: 0.0075 * k }) })));
  // closed: a lid in the colour of its face, and the line where the two meet
  b.add(both((s) => ({ bone: head, at: S(s * 0.0365, 0.040, 0.0900), tilt: [0, s * 0.22, s * 0.14], skin: bare(S(0.0208, 0.0178, 0.0085), half(c.mask ? M1 : c.tip, 0.8), { rough: 0.85, round: 0.0075 * k }), tag: 'lid' }))).add(both((s) => ({ bone: head, at: S(s * 0.0365, 0.0335, 0.0925), tilt: [0, s * 0.22, s * 0.20], skin: bare(S(0.0165, 0.0026, 0.0082), BLACK, { rough: 0.6 }), tag: 'lid' })));
  b.add(both((s) => ({ bone: head, at: S(s * 0.0365, 0.040, 0.0925), tilt: [0, s * 0.22, 0], skin: bare(S(0.0055, 0.0145, 0.0035), BLACK, { rough: 0.06 }) })));
  b.add(both((s) => ({ bone: head, at: S(s * 0.0365, 0.040, 0.0935), skin: bare(S(0.014, 0.012, 0.004), c.eyes, { glow: 1.6, rough: 0.2 }), tag: 'gleam' })));
  b.fine(() => { for (const s of [1, -1]) for (const r of [-0.16, 0.02, 0.20]) b.put(head, s * 0.066 * k, (0.003 - r * 0.02) * k, 0.104 * k, bare(S(0.040, 0.0009, 0.0009), [0.85, 0.83, 0.78], { rough: 0.5 }), [0, s * 0.35, s * r]); });
  b.from = 1e9;
  ears.forEach((e, i) => {
    const s = i ? -1 : 1, [A0, A1] = wild ? SOOT : [M0, M1];
    if (wild) { F(e, 0, 0.022, 0, [0.027, 0.028, 0.010], 0.012, A0, A1, { comb: [0, 0.5, 0] }); F(e, 0, 0.024, -0.010, [0.011, 0.011, 0.004], 0.008, W0, W); }
    else { F(e, 0, 0.014, 0, [0.026, 0.020, 0.0095], 0.010, A0, A1, { comb: [0, 0.6, 0] }); F(e, s * 0.002, 0.041, -0.001, [0.0165, 0.013, 0.0075], 0.010, A0, A1, { comb: [0, 0.7, 0] }); F(e, s * 0.003, 0.060, -0.002, [0.0075, 0.009, 0.005], 0.008, A0, A1, { comb: [0, 0.8, 0] }); }
    b.put(e, 0, 0.018 * k, 0.0095 * k, bare(S(0.016, 0.017, 0.003), [0.66, 0.36, 0.32], { rough: 0.6 }));
  });
  legs.forEach(([u, l], i) => {
    const back = i > 1, rings = c.rings && !wild;
    if (back) F(u, 0, -0.040, 0.004, [0.034, 0.074, 0.056], 0.016, c.root, c.tip, { ...f, pattern: f.pattern === 4 ? 0 : f.pattern!, comb: [0, -0.6, -0.4] }); else F(u, 0, -0.050, 0, [0.030, 0.080, 0.036], 0.015, c.root, c.tip, { ...f, pattern: f.pattern === 4 ? 0 : f.pattern!, comb: [0, -0.7, -0.2] });
    if (rings) F(u, 0, -0.088, 0, [0.0315, 0.009, back ? 0.044 : 0.0345], 0.012, T0, T1);
    F(l, 0, -0.058 - up * 0.3, 0, [0.0225, 0.068 + up * 0.3, 0.025], 0.011, M0, M1, { ...(wild ? f : {}), comb: [0, -0.7, 0] }); if (rings) F(l, 0, -0.045, 0, [0.0235, 0.008, 0.026], 0.011, T0, T1);
    F(l, 0, -0.132 - up * 0.5, 0.012, [0.027, 0.0165, 0.037], 0.009, P0, P1, { comb: [0, -0.2, 0.3], density: 340 });
  });
  tail.forEach((t, i) => {
    F(t, 0, 0, -0.066, [0.0185 - i * 0.001, 0.0185 - i * 0.001, 0.074], c.long ? 0.034 : 0.013, c.mask ? M0 : c.root, c.mask ? M1 : c.tip, { comb: [0, -0.05, -0.8], density: c.long ? 220 : 300 });
    if (c.rings) for (const z of i === 2 ? [-0.035, -0.090, -0.125] : [-0.035, -0.095]) F(t, 0, 0, z, [0.0195, 0.0195, i === 2 && z < -0.1 ? 0.018 : 0.011], 0.013, T0, T1, { comb: [0, 0, -0.8] });
  });
  const band: Band | undefined = wild ? undefined : { bone: neck, at: S(0, 0.045, 0.016), tilt: [-1.40, 0, 0], flare: 0.2, radius: 0.0090 * k, tag: S(0.012, 0.014, 0.0035) };
  return { ...b, ...(band && { band }), knot: { bone: neck, at: S(0, 0.03, 0.01) }, pose: (m, set) => {
    // it sits on its haunches with its tail around its feet, creeps up on its prey with bent knees, and then leaps
    const down = m.sit * (1 - Math.min(1, m.gait * 3)), lie = (m.nap ?? 0) * down, sit = down - lie, on = 1 - down, low = (wild ? 0.085 : 0.07) * k * m.ire * on * (m.aloft > 0.5 ? 0 : 1), [s, , busy] = stalk(m, q, set, { rate: 7.4 / k / (1 + up * 2), reach: 1.05, bend: 1.15, bob: 0.022 * k, rest: down, low }), T = 0.66 * sit, run = m.gait, lick = m.graze * sit;
    set(body, -T + 0.05 * Math.sin(m.stride * 14.8 / k) * run * busy + m.air * -0.045, 0, 0, 0, -low - 0.128 * k * sit - 0.232 * k * lie + Math.abs(s) * 0.018 * k * busy + 0.0035 * k * (1 + lie) * Math.sin(m.time * 2.1 + m.seed * 6), -0.012 * k * sit);
    if (down > 0.01) { // asleep it lies on its folded legs, its chin on its paws and its tail around them
      for (const i of [0, 1]) set(legs[i]![0], -0.06 * sit - (i ? 0 : 1.25 * lick) - 1.44 * lie, 0, 0, 0, 0.012 * k * sit - 0.236 * k * lie, -0.030 * k * sit - 0.050 * k * lie);
      set(legs[0]![1], 1.9 * lick * (0.92 + 0.08 * Math.sin(m.time * 11)), 0, 0); if (lie) set(legs[1]![1], 0, 0, 0);
      for (const i of [2, 3]) { set(legs[i]![0], -1.36 * sit - 1.46 * lie, (i === 2 ? 0.20 : -0.20) * down, 0, 0, -(0.122 + up) * k * sit - (0.232 + up) * k * lie, 0.012 * k * down); set(legs[i]![1], 1.36 * sit - 0.05 * lie, 0, 0); }
    }
    // under a hand it pushes its head up with closed eyes, now with this cheek and now with that one
    const joy = m.bliss ?? 0, rub = Math.sin(m.time * 3.6 + m.seed * 6);
    set(neck, -0.16 * joy + 0.10 * m.graze * on * 7 + 0.42 * T - 0.35 * m.ire * on + 0.25 * lick - 0.15 * run + 1.10 * lie, m.headYaw * 0.35 * (1 - lie) + rub * 0.14 * joy, 0, 0, -0.02 * k * m.ire * on - 0.050 * k * lie);
    set(head, m.headPitch * (1 - lie) - 0.92 * lie + 0.60 * T + 0.30 * m.ire * on + 0.35 * m.graze * on + lick * (0.45 + 0.20 * Math.sin(m.time * 11)) + 0.10 * run - swing(m.strike) * 0.35 - joy * (0.22 + 0.10 * Math.sin(m.time * 5.0)), m.headYaw * 0.65 * (1 - 0.5 * joy) * (1 - lie) + rub * 0.16 * joy, 0.22 * m.beg * (1 - joy) + rub * 0.34 * joy + 0.16 * lie);
    set(jaw, 0.55 * swing(m.strike) + 0.12 * m.graze * (0.5 + 0.5 * Math.sin(m.time * 12)), 0, 0);
    ears.forEach((e, i) => set(e, -0.10 - 0.55 * m.ire * (m.mad ? 1 : 0.3) + twitch(m, i) * 0.4, (i ? 1 : -1) * 0.12, (i ? 1 : -1) * (0.10 + 0.55 * (m.mad ? m.ire : 0))));
    // a tame one greets with its tail straight up; a wild one lets it hang and swings the end of it
    const idle = Math.sin(m.time * 1.5 + m.seed * 9), proud = (m.tame ? 1.18 : -0.55 + 0.35 * run + 1.6 * joy) * on + 0.05 * Math.sin(m.time * 26) * joy * on, whip = m.ire * Math.sin(m.time * 7) * 0.35;
    set(tail[0]!, proud + T - 0.10 * sit - 0.62 * lie, 1.15 * down + (idle * 0.16 + whip * 0.5) * on, 0); set(tail[1]!, (m.tame ? 0.10 : 0.42) * on + 0.30 * lie, 0.95 * down + (idle * 0.22 + whip) * on, 0); set(tail[2]!, (m.tame ? -0.55 + 0.2 * idle : 0.35) * on, 0.90 * down + idle * 0.25 * (1 - 0.7 * lie) + whip, 0.25 * idle * sit);
  } };
}

const INK0: V3 = [0.010, 0.009, 0.010], INK1: V3 = [0.060, 0.054, 0.054];
/** Black and white, or brown: round, slow and always hungry. */
function panda([K0, K1, L0, L1]: [V3, V3, V3, V3]): Body {
  const q = quad({ mid: 0.60, legs: [0.235, 0.300, -0.330, 0.400, 0.195], neck: [0, 0.110, 0.440], head: [0, 0.070, 0.095], jaw: [0, -0.115, 0.170], ears: [0.185, 0.185, 0.020], tail: [0, 0.120, -0.470] }), { b, root, body, neck, head, jaw, ears, tail, legs } = q;
  const f: Partial<Skin> = { density: 200, clump: 0.5, wool: 0.25, comb: [0, -0.45, -0.45] };
  b.put(body, 0, 0, -0.080, coat([0.335, 0.325, 0.400], 0.070, L0, L1, { ...f, round: 0.20 })).put(body, 0, 0.012, 0.285, coat([0.325, 0.320, 0.155], 0.072, K0, K1, { ...f, round: 0.13 }));
  b.put(neck, 0, 0.010, 0.030, coat([0.215, 0.205, 0.130], 0.065, L0, L1, { ...f, round: 0.09 }));
  b.put(head, 0, 0.030, 0.045, coat([0.245, 0.205, 0.180], 0.032, L0, L1, { ...f, density: 240, comb: [0, -0.1, -0.4], round: 0.100 })).add(both((s) => ({ bone: head, at: [s * 0.205, -0.055, 0.060], tilt: [0, s * 0.3, 0], skin: coat([0.065, 0.100, 0.095], 0.062, L0, L1, { ...f, comb: [s * 0.5, -0.4, -0.4] }) })));
  b.put(head, 0, -0.066, 0.258, coat([0.098, 0.066, 0.060], 0.016, L0, L1, { ...f, density: 300, comb: [0, -0.2, -0.3], round: 0.040 })).put(head, 0, -0.026, 0.326, bare([0.044, 0.028, 0.017], BLACK, { rough: 0.24, round: 0.013 })).put(head, 0, -0.072, 0.3300, bare([0.005, 0.022, 0.002], [0.10, 0.05, 0.045], { rough: 0.6 }));
  b.put(jaw, 0, -0.012, 0.055, coat([0.066, 0.020, 0.050], 0.014, L0, L1, { ...f, density: 300 })).put(jaw, 0, 0.012, 0.055, bare([0.044, 0.008, 0.044], [0.55, 0.17, 0.16], { rough: 0.3 }));
  b.add(both((s) => ({ bone: head, at: [s * 0.112, 0.026, 0.234], tilt: [0, s * 0.20, s * 0.40], skin: coat([0.056, 0.070, 0.028], 0.020, K0, half(K1, 0.75), { ...f, density: 340, wool: 0, round: 0.027, comb: [0, -0.4, 0] }) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.100, 0.040, 0.278], tilt: [0, s * 0.2, 0], skin: bare([0.018, 0.021, 0.010], [0.016, 0.010, 0.008], { rough: 0.05, round: 0.010 }) }))).add(both((s) => ({ bone: head, at: [s * 0.100 + 0.006, 0.049, 0.2875], skin: bare([0.006, 0.006, 0.002], W, { rough: 0.3 }) })));
  ears.forEach((e) => b.put(e, 0, 0.045, 0, coat([0.066, 0.060, 0.030], 0.034, K0, K1, { ...f, comb: [0, 0.4, 0], round: 0.028 })));
  legs.forEach(([u, l], i) => { b.put(u, 0, -0.075, 0, coat([0.122, 0.145, i > 1 ? 0.150 : 0.126], 0.050, K0, K1, { ...f, comb: [0, -0.8, -0.1], round: 0.055 })).put(l, 0, -0.085, 0.004, coat([0.110, 0.105, 0.118], 0.046, K0, K1, { ...f, comb: [0, -0.8, 0], round: 0.045 })).put(l, 0, -0.178, 0.040, coat([0.112, 0.026, 0.128], 0.022, K0, K1, { ...f, density: 280 })); if (i > 1) b.put(l, 0, -0.200, 0.030, bare([0.055, 0.006, 0.065], [0.30, 0.17, 0.15], { rough: 0.7 })); });
  b.put(tail[0]!, 0, 0, -0.020, coat([0.060, 0.055, 0.035], 0.060, L0, L1, { ...f, comb: [0, 0, -0.4] }));
  // what it nibbles at, held across its mouth with both paws
  const stalkOf = (x: number, y: number, z: number, h: V3, c: V3, tilt?: V3) => b.put(head, x, y, z, bare(h, c, { rough: 0.6 }), tilt, 'held');
  stalkOf(0.040, -0.128, 0.352, [0.300, 0.0135, 0.0135], [0.44, 0.42, 0.13], [0, 0, 0.22]); for (const x of [-0.14, 0.02, 0.18]) stalkOf(x, -0.128 + (x - 0.04) * 0.22, 0.352, [0.007, 0.0165, 0.0165], [0.30, 0.27, 0.08], [0, 0, 0.22]);
  for (const [x, y, z, a, r] of [[0.375, -0.020, 0.362, 0.75, 0.2], [0.365, -0.075, 0.372, 0.05, -0.3], [0.330, -0.020, 0.345, 1.35, 0.4]] as const) stalkOf(x, y, z, [0.085, 0.0032, 0.024], [0.17, 0.33, 0.060], [r, 0, a]);
  return { ...b, knot: { bone: neck, at: [0, 0.05, 0] }, pose: (m, set) => {
    const sit = m.sit, on = 1 - sit, sneeze = !m.mad && m.strike > 0 ? m.strike : 0, blow = m.mad ? swing(m.strike) : 0, roll = m.swell, lazy = sit * m.beg, T = 1.14 * sit, [s, , busy] = stalk(m, q, set, { rate: 4.4, reach: 0.62, bend: 0.75, bob: 0.030, rest: Math.max(sit, roll > 0 ? 1 : 0) }), puff = Math.sin(m.time * 1.5 + m.seed * 6) * 0.007;
    // a somersault: all of it turns about its middle; a lazy one lies down on its back
    const turn = roll * Math.PI * 2 - 0.92 * lazy, mid = 0.46, tuck = roll > 0 ? Math.sin(roll * Math.PI) : 0;
    set(root, turn, 0, 0, 0, mid - mid * Math.cos(turn) - 0.05 * lazy, -mid * Math.sin(turn));
    set(body, -T, 0, s * 0.045 * busy, 0, puff - 0.045 * sit, -0.02 * sit);
    if (sit > 0.01) {
      const chew = Math.sin(m.time * 7), [, dz] = tipped(-0.10, 0.28, T), h = 0.60 - 0.045 - 0.10 * Math.cos(T) + 0.28 * Math.sin(T);
      for (const i of [0, 1]) { const d = i ? -1 : 1; set(legs[i]![0], (-0.95 - 0.62 * m.graze) * sit, -d * 0.45 * m.graze, d * 0.10, 0, (h - 0.40) * sit, (dz - 0.02) * sit); set(legs[i]![1], (-0.45 - 0.75 * m.graze - 0.10 * m.graze * chew) * sit, -d * 0.35 * m.graze, 0); }
      for (const i of [2, 3]) { const d = i === 2 ? 1 : -1; set(legs[i]![0], -1.42 * sit, d * 0.42 * sit, 0, 0, -0.265 * sit, 0.105 * sit); set(legs[i]![1], (-0.10 + 0.08 * Math.sin(m.time * 1.7 + i)) * sit, 0, 0); }
    }
    if (tuck > 0) legs.forEach(([u, l], i) => { set(u, (i < 2 ? -1.0 : -1.3) * tuck, 0, 0, 0, 0.05 * tuck, 0); set(l, 1.5 * tuck, 0, 0); });
    set(neck, 0.55 * T + (0.60 * m.graze) * on - 0.40 * blow + 0.8 * tuck + (sneeze ? (sneeze < 0.6 ? -0.45 * Math.sin(sneeze / 0.6 * Math.PI / 2) : 0.55 * (1 - (sneeze - 0.6) / 0.4)) : 0), m.headYaw * 0.4, 0, 0, 0, 0.05 * blow);
    set(head, 0.50 * T + m.headPitch * 0.8 + 0.35 * m.graze * on + 0.25 * m.ire + (sit * m.graze) * 0.10 * Math.sin(m.time * 7), m.headYaw * 0.5, 0.10 * Math.sin(m.time * 0.7 + m.seed * 9) * on + s * 0.06 * busy);
    set(jaw, m.graze * (0.13 + 0.11 * Math.sin(m.time * 7)) + 0.45 * blow + (sneeze > 0.55 ? 0.4 : 0), 0, 0);
    ears.forEach((e, i) => set(e, -0.3 * m.ire + twitch(m, i, 0.6) * 0.3, 0, (i ? 1 : -1) * 0.30));
    set(tail[0]!, 0, Math.sin(m.time * 5) * 0.3 * m.beg, 0);
  } };
}

/** Lives on the ice, and stands up when it strikes. */
function polarBear(): Body {
  const q = quad({ mid: 0.80, legs: [0.215, 0.400, -0.420, 0.580, 0.285], neck: [0, 0.050, 0.560], head: [0, 0.060, 0.330], jaw: [0, -0.055, 0.130], ears: [0.108, 0.142, -0.010], tail: [0, 0.140, -0.640] }), { b, body, neck, head, jaw, ears, tail, legs } = q;
  const R: V3 = [0.58, 0.52, 0.41], T: V3 = [0.95, 0.92, 0.84], f: Partial<Skin> = { density: 190, clump: 0.6, comb: [0, -0.55, -0.5] };
  b.put(body, 0, 0.020, -0.230, coat([0.325, 0.320, 0.360], 0.085, R, T, { ...f, round: 0.17 })).put(body, 0, 0, 0.270, coat([0.300, 0.300, 0.290], 0.085, R, T, { ...f, round: 0.15 })).put(body, 0, -0.250, 0, coat([0.240, 0.060, 0.460], 0.120, R, T, { ...f, comb: [0, -0.9, -0.2] }));
  b.put(neck, 0, 0.010, 0.080, coat([0.195, 0.200, 0.230], 0.080, R, T, { ...f, round: 0.10 }), [-0.10, 0, 0]);
  b.put(head, 0, 0.018, 0.040, coat([0.150, 0.128, 0.150], 0.024, R, T, { ...f, density: 280, comb: [0, -0.1, -0.5], round: 0.060 })).add(both((s) => ({ bone: head, at: [s * 0.130, -0.030, 0.000], tilt: [0, s * 0.3, 0], skin: coat([0.045, 0.080, 0.085], 0.060, R, T, { ...f, comb: [s * 0.4, -0.5, -0.5] }) })));
  b.put(head, 0, -0.012, 0.235, coat([0.078, 0.062, 0.095], 0.016, R, T, { ...f, density: 300, comb: [0, -0.1, -0.5], round: 0.034 })).put(head, 0, 0.022, 0.333, bare([0.040, 0.027, 0.015], BLACK, { rough: 0.22, round: 0.012 }));
  b.put(jaw, 0, -0.018, 0.100, coat([0.058, 0.020, 0.085], 0.014, R, T, { ...f, density: 300 })).put(jaw, 0, 0.004, 0.105, bare([0.040, 0.006, 0.078], [0.30, 0.075, 0.085], { rough: 0.3 })).add(both((s) => ({ bone: jaw, at: [s * 0.036, 0.018, 0.168], skin: bare([0.009, 0.020, 0.009], [0.80, 0.74, 0.58], { rough: 0.3 }) }))).add(both((s) => ({ bone: head, at: [s * 0.040, -0.082, 0.305], skin: bare([0.009, 0.022, 0.009], [0.80, 0.74, 0.58], { rough: 0.3 }), tag: 'mad' })));
  b.add(both((s) => ({ bone: head, at: [s * 0.098, 0.052, 0.202], tilt: [0, s * 0.5, 0], skin: bare([0.021, 0.024, 0.012], BLACK, { rough: 0.08, round: 0.011 }) }))).add(both((s) => ({ bone: head, at: [s * 0.092, 0.092, 0.196], tilt: [0, 0, s * 0.35], skin: coat([0.034, 0.011, 0.014], 0.014, R, T, { ...f, density: 280 }) })));
  ears.forEach((e) => b.put(e, 0, 0.022, 0, coat([0.036, 0.034, 0.018], 0.022, R, T, { ...f, density: 280, comb: [0, 0.4, 0], round: 0.016 })).put(e, 0, 0.018, 0.017, bare([0.018, 0.017, 0.006], [0.22, 0.17, 0.15], { rough: 0.7 })));
  legs.forEach(([u, l], i) => {
    const back = i > 1; b.put(u, 0, -0.095, back ? 0.010 : 0, coat([0.128, 0.205, back ? 0.165 : 0.138], 0.075, R, T, { ...f, comb: [0, -0.9, -0.2], round: 0.055 })).put(l, 0, -0.130, 0, coat([0.105, 0.140, 0.112], 0.060, R, T, { ...f, comb: [0, -0.9, -0.1], round: 0.045 })).put(l, 0, -0.262, 0.040, coat([0.116, 0.032, 0.145], 0.026, R, T, { ...f, density: 280, comb: [0, -0.3, 0.3] }));
    for (const x of [-0.075, -0.025, 0.025, 0.075]) b.put(l, x, -0.272, 0.192, bare([0.010, 0.010, 0.024], [0.035, 0.030, 0.030], { rough: 0.3 }), [0.35, 0, 0]);
  });
  b.put(tail[0]!, 0, -0.010, -0.010, coat([0.045, 0.050, 0.030], 0.050, R, T, f));
  return { ...b, knot: { bone: neck, at: [0, 0.03, 0.10] }, pose: (m, set) => {
    const [s, , busy] = stalk(m, q, set, { rate: 3.3, reach: 0.80, bend: 0.85, bob: 0.045 }), up = Math.max(swing(m.strike), m.sit), t = 0.98 * up, hip = [0.22, 0.42] as const, [y, z] = tipped(hip[0], hip[1], t), [fy, fz] = tipped(0, 0.82, t), run = m.gait, slam = m.strike > 0.55 ? (m.strike - 0.55) / 0.45 : 0;
    set(body, -t + 0.07 * Math.sin(m.stride * 3.3 * 2) * run * busy, 0, s * 0.045 * busy, 0, y + Math.sin(m.time * 1.4 + m.seed * 6) * 0.008 + Math.abs(s) * 0.03 * busy, z);
    if (up > 0.01) for (const i of [0, 1]) { const d = i ? -1 : 1; set(legs[i]![0], (-0.95 - 0.55 * Math.sin(m.time * 9 + i) * 0.15) * up + 0.9 * slam, 0, d * 0.22 * up, 0, fy, fz); set(legs[i]![1], -0.65 * up, 0, 0); }
    set(neck, 0.10 + 0.55 * t + 0.62 * m.graze - 0.10 * m.ire + 0.10 * run, m.headYaw * 0.4, -s * 0.07 * busy, 0, -0.03 * busy);
    set(head, m.headPitch * 0.8 + 0.30 * t + 0.20 * m.graze - 0.05 * m.ire + Math.sin(m.time * 5) * 0.05 * m.graze, m.headYaw * 0.5, s * 0.05 * busy);
    set(jaw, 0.05 + 0.36 * m.ire * (0.8 + 0.2 * Math.sin(m.time * 3)) + 0.3 * up, 0, 0);
    ears.forEach((e, i) => set(e, -0.10 - 0.55 * m.ire + twitch(m, i, 0.7) * 0.3, 0, (i ? 1 : -1) * (0.20 + 0.30 * m.ire)));
    set(tail[0]!, 0.3, Math.sin(m.time * 1.1) * 0.15, 0);
  } };
}

const PANDAS: [V3, V3, V3, V3][] = [[INK0, INK1, [0.52, 0.49, 0.43], [0.93, 0.91, 0.85]], [[0.075, 0.034, 0.016], [0.300, 0.155, 0.080], [0.50, 0.38, 0.25], [0.90, 0.78, 0.60]]];
export const CAT_BODIES = { cat: cat(TOMS[0]!), ocelot: cat(JUNGLE, 1.22, true), panda: panda(PANDAS[0]!), polar_bear: polarBear() };
export const CAT_LOOKS = { cat: TOMS.map((c) => cat(c)), panda: PANDAS.map(panda) };
