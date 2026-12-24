import { clamp, lerp } from '../../core/math.ts';
import { mat } from '../../data/materials.ts';
import type { Skin } from '../../render/fur.ts';
import { BLACK, Builder, bare, both, breath, coat, forged, type Body, type Motion, type V3 } from '../flesh.ts';
import { cloth, glow, lash, made } from './kin.ts';

/** The two giants: a king who would not stay in his barrow, and the dragon of the High Fells. */

const TAU = Math.PI * 2;

// ------------------------------------------------------------------ the king

/** The cold light in his eyes. */
const COLD: V3 = [0.10, 0.44, 1.0];
/** A skull, `k` times as large as the king's own. */
function skull(b: Builder, head: number, jaw: number, k: number, bone: (h: V3, m?: number) => Skin) {
  const at = (x: number, y: number, z: number): V3 => [x * k, y * k, z * k], h = (x: number, y: number, z: number): V3 => [x * k, y * k, z * k];
  b.put(head, ...at(0, 0.330, -0.020), bone(h(0.235, 0.185, 0.245), 1.05)).put(head, ...at(0, 0.165, 0.120), bone(h(0.160, 0.090, 0.120))).put(head, ...at(0, 0.350, 0.220), bone(h(0.218, 0.036, 0.040), 1.08)).add(both((s) => ({ bone: head, at: at(s * 0.176, 0.190, 0.180), tilt: [0, s * 0.25, 0], skin: bone(h(0.038, 0.036, 0.070), 1.02) })));
  b.add(both((s) => ({ bone: head, at: at(s * 0.102, 0.258, 0.232), tilt: [0, 0, s * 0.16], skin: bare(h(0.066, 0.056, 0.026), [0.008, 0.007, 0.010], { rough: 0.95 }) }))).put(head, ...at(0, 0.168, 0.240), bare(h(0.020, 0.036, 0.012), [0.010, 0.009, 0.010], { rough: 0.95 }), [0, 0, 0.785]);
  b.add(both((s) => ({ bone: head, at: at(s * 0.102, 0.256, 0.254), skin: glow(h(0.027, 0.024, 0.010), COLD, 6), tag: 'glow' })));
  for (let i = -3; i < 4; i++) b.put(head, ...at(i * 0.038, 0.070, 0.216 - Math.abs(i) * 0.008), bone(h(0.0165, 0.032, 0.015), 1.15)).put(jaw, ...at(i * 0.036, 0.008, 0.176 - Math.abs(i) * 0.008), bone(h(0.0155, 0.026, 0.013), 1.1));
  b.put(jaw, ...at(0, -0.038, 0.086), bone(h(0.138, 0.030, 0.108), 0.98)).add(both((s) => ({ bone: jaw, at: at(s * 0.142, 0.036, 0.000), skin: bone(h(0.018, 0.070, 0.038), 0.94) })));
}
function barrowKing(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 1.72, 0), head = b.bone(body, 0, 1.020, 0.040), jaw = b.bone(head, 0, 0.070, 0.030);
  const arms = [1, -1].map((s) => { const a = b.bone(body, s * 0.500, 0.800, 0), f = b.bone(a, 0, -0.560, 0); return [a, f, b.bone(f, 0, -0.560, 0)] as const; }), robe = [b.bone(body, 0, 0.060, 0)], cape = [b.bone(body, 0, 0.860, -0.190)];
  for (let i = 0; i < 2; i++) { robe.push(b.bone(robe[i]!, 0, -0.600, 0)); cape.push(b.bone(cape[i]!, 0, -0.760, 0)); }
  /** Two who went to the grave with him. */
  const heralds = [1, -1].map((s) => { const h = b.bone(body, s * 1.020, 0.900, 0.080); return [h, b.bone(h, 0, 0.045, 0.020)] as const; });
  /** Plates of cold iron that close around him when he has had enough. */
  const mail = [b.bone(body, 0, 0.460, 0), b.bone(body, 0, 0.460, 0), b.bone(body, 0, 0.780, 0), b.bone(body, 0, 0.780, 0)];
  const B = (h: V3, m = 1): Skin => made('plaster', h, 0.60 * m, 0.55 * m, 0.44 * m, { rough: 0.62, round: Math.min(...h) * 0.7 }), night = (h: V3, m = 1, o: Partial<Skin> = {}) => cloth(h, 0.030 * m, 0.028 * m, 0.052 * m, o), wine = (h: V3, m = 1, o: Partial<Skin> = {}) => cloth(h, 0.105 * m, 0.010 * m, 0.020 * m, o), silver = (h: V3, m = 1) => forged(h, [0.78 * m, 0.76 * m, 0.98 * m]), iron = (h: V3, m = 1) => forged(h, [0.42 * m, 0.52 * m, 0.70 * m]);
  const ermine = (h: V3, l: number, comb: V3): Skin => coat(h, l, [0.42, 0.40, 0.38], [0.93, 0.91, 0.87], { density: 170, clump: 0.7, pattern: 6, second: [0.030, 0.026, 0.026], comb }), wisp = (h: V3, l: number, comb: V3): Skin => coat(h, l, [0.05, 0.20, 0.62], [0.50, 0.82, 1.0], { glow: 2.2, density: 110, clump: 1, comb });
  // an open chest with a cold light in it
  for (let i = 0; i < 9; i++) b.put(body, 0, 0.060 + i * 0.105, -0.080 - 0.020 * Math.sin(i * 0.5), B([0.048, 0.046, 0.052], 0.9 + (i % 2) * 0.1));
  for (let i = 0; i < 5; i++) {
    const y = 0.320 + i * 0.112, w = [0.200, 0.255, 0.285, 0.285, 0.240][i]!, d = [0.130, 0.165, 0.180, 0.175, 0.145][i]!;
    b.add(both((s) => ({ bone: body, at: [s * w * 0.58, y + 0.022, d], tilt: [0, s * -0.22, s * 0.13], skin: B([w * 0.44, 0.021, 0.018]) }))).add(both((s) => ({ bone: body, at: [s * w, y + 0.006, 0.004], skin: B([0.019, 0.022, d * 0.94]) }))).put(body, 0, y - 0.008, -0.150, B([w * 0.92, 0.021, 0.018], 0.92));
  }
  b.put(body, 0, 0.540, 0.186, B([0.038, 0.250, 0.020], 1.04)).put(body, 0, 0.880, 0.020, B([0.400, 0.036, 0.050])).put(body, 0, 0.960, -0.010, B([0.052, 0.080, 0.052], 0.9)).put(body, 0, 0.500, 0.010, glow([0.070, 0.115, 0.055], COLD, 5), [0, 0.6, 0.2]);
  // his head, his beard and what he would not give away
  skull(b, head, jaw, 1.06, B);
  b.put(jaw, 0, -0.075, 0.150, coat([0.120, 0.020, 0.050], 0.460, [0.36, 0.37, 0.42], [0.86, 0.88, 0.95], { density: 150, clump: 1, comb: [0, -1.3, 0.25] })).put(head, 0, 0.420, -0.250, coat([0.210, 0.120, 0.020], 0.520, [0.36, 0.37, 0.42], [0.86, 0.88, 0.95], { density: 110, clump: 1, comb: [0, -1.3, -0.35] }));
  for (const [x, z, w, d] of [[0, 0.262, 0.262, 0.018], [0, -0.262, 0.262, 0.018], [0.262, 0, 0.018, 0.262], [-0.262, 0, 0.018, 0.262]] as const) b.put(head, x, 0.500, z - 0.020, silver([w, 0.052, d])).put(head, x, 0.455, z - 0.020, silver([w + 0.006, 0.010, d + 0.006], 1.5));
  for (const [x, z, h] of [[-0.250, 0.240, 0.110], [-0.125, 0.264, 0.090], [0, 0.268, 0.190], [0.125, 0.264, 0.090], [0.250, 0.240, 0.110], [0.264, 0, 0.130], [-0.264, 0, 0.130], [0.180, -0.262, 0.100], [-0.180, -0.262, 0.100]] as const) b.put(head, x, 0.545 + h * 0.5, z - 0.020, silver([0.028, h * 0.55, 0.018]), [z * -0.35, 0, x * -0.35]).put(head, x * 1.05, 0.550 + h * 1.12, z * 1.05 - 0.020, B([0.017, 0.042, 0.015], 1.3), [z * -0.35, 0, x * -0.35]);
  b.put(head, 0, 0.520, 0.262, glow([0.034, 0.034, 0.012], COLD, 6), [0, 0, 0.785]).add(both((s) => ({ bone: head, at: [s * 0.264, 0.505, -0.020], tilt: [0.785, 0, 0], skin: glow([0.010, 0.022, 0.022], COLD, 5) })));
  // ermine over his shoulders, a cape that the moths have been at, a robe that ends in shreds
  b.put(body, 0, 0.900, -0.050, ermine([0.460, 0.075, 0.245], 0.105, [0, -0.7, 0])).add(both((s) => ({ bone: body, at: [s * 0.480, 0.800, -0.030], tilt: [0, 0, s * -0.55], skin: ermine([0.150, 0.062, 0.230], 0.110, [s * 0.3, -1.0, 0]) }))).add(both((s) => ({ bone: body, at: [s * 0.200, 0.700, 0.215], tilt: [0.12, 0, s * 0.35], skin: ermine([0.055, 0.230, 0.030], 0.080, [0, -1.0, 0.2]) }))).put(body, 0, 0.885, 0.205, silver([0.060, 0.060, 0.022], 1.2), [0, 0, 0.785]).put(body, 0, 0.885, 0.228, glow([0.026, 0.026, 0.010], COLD, 5), [0, 0, 0.785]);
  cape.forEach((c, i) => {
    const w = 0.520 + i * 0.090, h = 0.400;
    b.put(c, 0, -0.380, 0, wine([w, h, 0.022], 1 - i * 0.14, { cut: [0.12, 0, 4] })).add(both((s) => ({ bone: c, at: [s * (w + 0.030), i < 2 ? -0.380 : -0.190, 0.012], skin: ermine([0.045, i < 2 ? h : h * 0.55, 0.030], 0.070, [s * 0.4, -0.9, 0]) })));
    if (i === 2) [-0.52, -0.30, -0.06, 0.20, 0.46].forEach((x, j) => b.put(c, x, -0.86 - (j % 2) * 0.07, 0, wine([0.090, 0.140 + (j % 3) * 0.045, 0.014], 0.62, { cut: [-0.5, 0, 6] }), [0, 0, (j - 2) * 0.05]));
  });
  robe.forEach((r, i) => {
    const w = 0.340 + i * 0.055, d = 0.215 + i * 0.045, h = 0.330, m = 1 - i * 0.12;
    b.put(r, 0, -0.300, d, night([w, h, 0.030], m, { cut: [0.12, 0, 5] })).put(r, 0, -0.300, -d, night([w, h, 0.030], m * 0.85, { cut: [0.12, 0, 5] })).add(both((s) => ({ bone: r, at: [s * w, -0.300, 0], skin: night([0.030, h, d], m * 0.92, { cut: [0, 0.12, 5] }) })));
    b.put(r, 0, -0.300, d + 0.034, wine([0.085, h, 0.010], 1.2 - i * 0.2)).add(both((s) => ({ bone: r, at: [s * 0.100, -0.300, d + 0.036], skin: silver([0.012, h, 0.008], 0.9) })));
    if (i === 2) for (let j = 0; j < 14; j++) { const a = (j / 14) * TAU, long = 0.130 + ((j * 5) % 4) * 0.055; b.put(r, Math.sin(a) * w * 0.98, -0.62 - long * 0.75, Math.cos(a) * d * 1.02, night([0.075, long, 0.014], 0.62 + (j % 3) * 0.12, { cut: [-0.55, 0, 7] }), [0, a, 0]); }
  });
  b.put(robe[2]!, 0, -0.640, 0, wisp([0.250, 0.030, 0.150], 0.420, [0, -1.4, 0]));
  b.put(body, 0, 0.060, 0, silver([0.300, 0.045, 0.190], 0.9)).put(body, 0, 0.060, 0.200, silver([0.075, 0.075, 0.022], 1.3), [0, 0, 0.785]).put(body, 0, 0.060, 0.224, B([0.040, 0.044, 0.014], 1.2));
  // wide sleeves, and hands that have dug their way out
  for (const [i, [a, f, h]] of arms.entries()) {
    const s = i ? -1 : 1;
    b.put(a, 0, -0.020, 0, B([0.066, 0.058, 0.066])).put(a, 0, -0.280, 0, B([0.036, 0.250, 0.036])).put(a, 0, -0.250, 0, night([0.115, 0.260, 0.120], 1.15, { cut: [0.12, 0.12, 5] })).put(f, 0, 0, 0, B([0.050, 0.048, 0.050])).add(both((q) => ({ bone: f, at: [q * 0.026, -0.270, 0], skin: B([0.018, 0.245, 0.022], 0.97) })));
    b.put(f, 0, -0.140, 0, night([0.138, 0.170, 0.146], 1.05, { cut: [0.3, 0.3, 6] })).put(f, 0, -0.310, 0, ermine([0.152, 0.030, 0.158], 0.060, [0, -0.7, 0])).put(f, 0, -0.420, 0, silver([0.052, 0.050, 0.046], 1.1)).put(h, 0, -0.050, 0.004, B([0.062, 0.062, 0.030]));
    b.add([-1.5, -0.5, 0.5, 1.5].flatMap((j) => [{ bone: h, at: [j * 0.034, -0.165, 0.012] as V3, tilt: [-0.12, 0, j * 0.07] as V3, skin: B([0.0135, 0.066, 0.0135], 1.05) }, { bone: h, at: [j * 0.043, -0.275, 0.042] as V3, tilt: [-0.42, 0, j * 0.07] as V3, skin: B([0.0115, 0.056, 0.0115], 1.1) }])).put(h, s * -0.078, -0.110, 0.030, B([0.014, 0.062, 0.014]), [-0.3, 0, s * -0.7]).put(h, 0.017, -0.150, 0.014, silver([0.018, 0.012, 0.018], 1.6));
  }
  for (const [h, q] of heralds) { skull(b, h, q, 0.70, B); b.put(h, 0, 0.060, -0.030, wisp([0.110, 0.020, 0.110], 0.420, [0, -1.4, -0.25])).put(h, 0, 0.300, -0.130, wisp([0.100, 0.070, 0.020], 0.200, [0, -0.5, -1.2])).put(h, 0, 0.274, -0.014, silver([0.174, 0.016, 0.182], 0.8)); for (const [x, z] of [[-0.10, 0.168], [0, 0.172], [0.10, 0.168], [-0.172, 0], [0.172, 0], [-0.10, -0.190], [0.10, -0.190]] as const) b.put(h, x, 0.312, z, silver([0.013, 0.030, 0.010], 0.9), [z * -0.5, 0, x * -0.5]); }
  const [front, back, left, right] = mail as [number, number, number, number];
  b.put(front, 0, 0, 0, iron([0.290, 0.300, 0.040])).put(front, 0, 0.060, 0.044, iron([0.045, 0.250, 0.020], 1.6)).add(both((s) => ({ bone: front, at: [s * 0.170, 0.090, 0.042], tilt: [0, 0, s * -0.5], skin: iron([0.110, 0.022, 0.014], 1.5) }))).put(front, 0, -0.330, -0.010, iron([0.240, 0.060, 0.036], 0.8)).put(front, 0, 0.060, 0.066, glow([0.018, 0.070, 0.008], COLD, 6));
  b.put(back, 0, 0, 0, iron([0.290, 0.330, 0.036], 0.9)).put(back, 0, 0, -0.038, iron([0.040, 0.300, 0.018], 1.4));
  for (const [q, s] of [[left, 1], [right, -1]] as const) b.put(q, 0, 0.060, 0, iron([0.150, 0.075, 0.190], 1.1), [0, 0, s * -0.35]).put(q, s * 0.080, -0.060, 0, iron([0.110, 0.055, 0.165], 0.9), [0, 0, s * -0.65]).put(q, s * 0.020, 0.200, 0, iron([0.024, 0.110, 0.024], 1.5), [0, 0, s * -0.25]).put(q, s * 0.080, 0.150, 0.100, iron([0.018, 0.070, 0.018], 1.5), [0.3, 0, s * -0.45]).put(q, s * 0.080, 0.150, -0.100, iron([0.018, 0.070, 0.018], 1.5), [-0.3, 0, s * -0.45]);
  return { ...b, pose: (m, set) => {
    const t = m.time, w = m.seed * 9, low = m.graze, v = m.strike, spit = lash(v, 0.35), fly = m.gait, end = m.fade ?? 0, wide = m.ire * (1 - low) * (1 - end), clad = m.swell;
    set(root, 0, 0, 0, 0, Math.sin(t * 1.5 + w) * 0.07 * (1 - low) - 1.75 * low - 1.2 * end);
    set(body, 0.06 + fly * 0.34 + 0.10 * low + 0.35 * end, Math.sin(t * 0.7 + w) * 0.05, clamp(m.side * 0.05, -0.25, 0.25) + Math.sin(t * 0.9 + w) * 0.03 + end * Math.sin(t * 31) * 0.05);
    set(head, m.headPitch * 0.9 - fly * 0.26 + 0.55 * low - spit * 0.55 - 0.45 * end, m.headYaw, Math.sin(t * 1.1 + w) * 0.04);
    set(jaw, 0.06 + 0.55 * Math.max(0, Math.sin(v * Math.PI)) + 0.06 * m.ire * Math.max(0, Math.sin(t * 7)) + 0.7 * end, 0, 0);
    arms.forEach(([a, f, h], i) => {
      const d = i ? -1 : 1, sway = Math.sin(t * 1.2 + i * 2.1 + w) * 0.07, cast = i ? Math.max(0, spit) : Math.max(0, spit) * 0.45;
      set(a, lerp(0.10 + fly * 0.45 - 0.35 * wide - 1.75 * cast - 0.7 * Math.min(0, spit) * -1 + sway, -0.95, low), d * -0.10, d * lerp(0.18 + 0.62 * wide, -0.30, low)); set(f, lerp(-0.45 - 0.25 * wide - 0.5 * cast + sway, -1.55, low), 0, d * lerp(0, -0.35, low)); set(h, -0.12 - 0.35 * wide + 0.25 * Math.sin(t * 1.9 + i), 0, 0);
    });
    robe.forEach((r, i) => set(r, 0.05 + fly * (0.34 + 0.10 * i) + Math.sin(t * 1.7 - i * 0.9 + w) * 0.055, 0, clamp(m.side * -0.04, -0.2, 0.2) + Math.sin(t * 1.25 - i * 0.8 + w) * 0.05));
    cape.forEach((c, i) => set(c, (i ? 0.03 : 0.16) + fly * (i ? 0.16 : 0.62) + Math.sin(t * 2.0 - i * 1.0 + w) * (0.045 + 0.06 * fly), 0, Math.sin(t * 1.4 - i * 0.9 + w) * 0.045));
    heralds.forEach(([h, q], i) => { const d = i ? -1 : 1, a = t * 1.1 + i * 2.6 + w; set(h, m.headPitch * 0.7 + 0.05, m.headYaw * 0.8 + d * (0.18 + Math.sin(a * 0.7) * 0.25), Math.sin(a * 1.3) * 0.12, d * (Math.sin(a) * 0.09 - 0.55 * low), Math.sin(a * 1.7) * 0.13 - 0.60 * low, Math.cos(a) * 0.14 + 0.12 * wide); set(q, 0.10 + 0.30 * Math.max(0, Math.sin(t * 5.3 + i * 2)) * m.ire, 0, 0); });
    set(front, -0.06, 0, 0, 0, -0.62 * (1 - clad), 0.130 + 0.115 * clad); set(back, 0.04, 0, 0, 0, -0.62 * (1 - clad), -0.130 - 0.105 * clad);
    [left, right].forEach((q, i) => { const d = i ? -1 : 1; set(q, 0, 0, d * 0.05 * Math.sin(t * 1.2 + w), d * (0.18 + 0.34 * clad), -0.42 * (1 - clad) + 0.10 * clad, 0); });
  } };
}

// ------------------------------------------------------------------ the dragon

/** The neck of a dragon: how long each link is, and where the first one begins. The trunk hangs from a point `HIGH` above its feet. */
const LINK = 0.56, HIGH = 1.56, NAPE: V3 = [0, 0.34, 1.52];
type Bent = Pick<Motion, 'sit' | 'graze' | 'swell' | 'strike' | 'headYaw' | 'headPitch' | 'veer'>;
/** Radians by which it leans into a turn. */
const bank = (m: Pick<Motion, 'veer' | 'sit'>) => clamp(m.veer * 0.42, -0.70, 0.70) * (1 - m.sit);
/** Radians by which each link points further down and to the left than the one before. The last one is the head. */
export function nape({ sit, graze, swell, strike, headYaw, headPitch, veer }: Bent): [number, number][] {
  const doze = sit * graze, snap = lash(strike, 0.45), back = Math.max(0, snap), out = Math.max(0, -snap) * 2;
  const flying = [-0.26, -0.12, 0.08, 0.16, 0.12, 0.02], high = [-1.02, -0.34, 0.20, 0.50, 0.42, 0.16], low = [-0.36, -0.06, 0.20, 0.26, 0.10, 0.06], asleep = [0.58, 0.28, -0.86, 0, 0, -0.04], curl = [0.40, 0, 0, 0.72, 0.66, 0.46]; // down to the ground first, and around only there
  return flying.map((f, i) => {
    const awake = lerp(f, lerp(high[i]!, low[i]!, Math.max(swell, out)), sit) + (i < 2 ? -0.30 : i < 5 ? 0.24 : -0.10) * back - (i < 3 ? 0 : 0.06) * out;
    return [lerp(awake + (i === 5 ? 0.75 : 0.05) * headPitch, asleep[i]!, doze), lerp(headYaw * (i === 5 ? 0.30 : 0.14) - veer * 0.05 * (1 - sit), curl[i]!, doze)];
  });
}
/** Where the middle of its head is, seen from its feet: to the left, up and to the front. */
export function crest(m: Bent & { tilt: number }): V3 {
  const at: V3 = [...NAPE], left: V3 = [1, 0, 0], up: V3 = [0, 1, 0], fore: V3 = [0, 0, 1];
  nape(m).forEach(([d, l], i) => { for (let k = 0; k < 3; k++) {
    const f = fore[k]! * Math.cos(l) + left[k]! * Math.sin(l), u = up[k]!;
    left[k] = left[k]! * Math.cos(l) - fore[k]! * Math.sin(l); fore[k] = f * Math.cos(d) - u * Math.sin(d); up[k] = u * Math.cos(d) + f * Math.sin(d);
    at[k]! += fore[k]! * (i < 5 ? LINK : 0.42) + (i < 5 ? 0 : up[k]! * 0.05);
  } });
  const t = m.tilt * 0.75 * (1 - m.sit) - 0.10 * m.swell * m.sit, r = bank(m), x = at[0] * Math.cos(r) - at[1] * Math.sin(r), y = at[1] * Math.cos(r) + at[0] * Math.sin(r), z = at[2];
  return [x, HIGH - 0.84 * m.sit * m.graze + y * Math.cos(t) - z * Math.sin(t), z * Math.cos(t) + y * Math.sin(t)];
}
const ROSE: V3 = [1.0, 0.13, 0.55];
function dragon(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, HIGH, 0), neck = [b.bone(body, ...NAPE)], tail = [b.bone(body, 0, 0.10, -1.50)];
  for (let i = 0; i < 4; i++) neck.push(b.bone(neck[i]!, 0, 0, LINK));
  const head = b.bone(neck[4]!, 0, 0, LINK), jaw = b.bone(head, 0, -0.050, 0.200);
  for (let i = 0; i < 7; i++) tail.push(b.bone(tail[i]!, 0, 0, -0.68));
  const A = 2.05, F = 2.50, wings = [1, -1].map((s) => { const a = b.bone(body, s * 0.560, 0.520, 0.850), f = b.bone(a, s * A, 0, 0); return [a, f, b.bone(f, s * F, 0, 0)] as const; });
  const legs = ([[1, 1], [-1, 1], [1, -1], [-1, -1]] as const).map(([s, e]) => { const l = b.bone(body, s * 0.600, -0.290, e > 0 ? 1.020 : -0.900); return [l, b.bone(l, 0, -0.600, 0)] as const; });
  const S0: V3 = [0.016, 0.026, 0.042], S1: V3 = [0.100, 0.150, 0.215], P: V3 = [0.72, 0.75, 0.80], M0: V3 = [0.30, 0.34, 0.42], M1: V3 = [0.92, 0.95, 1.0];
  const hide = (h: V3, l = 0.055, o: Partial<Skin> = {}) => coat(h, l, S0, S1, { density: 62, clump: 0.75, second: P, comb: [0, -0.15, -1.0], ...o }), hair = (h: V3, l: number, comb: V3, o: Partial<Skin> = {}) => coat(h, l, M0, M1, { density: 46, clump: 1, comb, ...o });
  const scale = (h: V3, k = 1) => made('plaster', h, 0.56 * k, 0.53 * k, 0.47 * k, { rough: 0.45, wool: 1.2, round: Math.min(...h) * 0.6 }), horn = (h: V3, k = 1): Skin => bare(h, [0.36 * k, 0.25 * k, 0.135 * k], { rough: 0.34, round: Math.min(...h) * 0.8 }), thorn = (h: V3, k = 1): Skin => bare(h, [0.060 * k, 0.080 * k, 0.110 * k], { rough: 0.4, round: Math.min(...h) * 0.8 });
  const web = (h: V3, k = 1): Skin => bare(h, [0.34 * k, 0.085 * k, 0.165 * k], { layer: mat('leather'), wool: 0.9, thin: true, rough: 0.5, round: 0.006 }), hot = (h: V3, k: number): Skin => glow(h, ROSE, k);
  // the trunk: a deep chest, a lean belly under plates, and a ridge of thorns
  b.put(body, 0, 0.080, 0.780, hide([0.660, 0.640, 0.780], 0.070, { round: 0.30, pattern: 1 })).put(body, 0, 0.020, -0.220, hide([0.580, 0.540, 0.640], 0.060, { round: 0.24, pattern: 1 })).put(body, 0, 0.050, -1.000, hide([0.500, 0.480, 0.560], 0.055, { round: 0.22, pattern: 1 })).add(both((s) => ({ bone: body, at: [s * 0.480, 0.360, 0.800], tilt: [0, 0, s * -0.5], skin: hide([0.300, 0.260, 0.480], 0.070, { round: 0.16 }) }))).add(both((s) => ({ bone: body, at: [s * 0.440, -0.060, -0.900], skin: hide([0.220, 0.380, 0.420], 0.060, { round: 0.15 }) })));
  for (let i = 0; i < 7; i++) { const z = 1.350 - i * 0.400, w = 0.440 - Math.abs(i - 1.5) * 0.030; b.put(body, 0, -0.560 + (i > 3 ? (i - 3) * 0.040 : 0), z, scale([w, 0.070, 0.185], 1 - (i % 2) * 0.07), [0.10, 0, 0]).put(body, 0, -0.570 + (i > 3 ? (i - 3) * 0.040 : 0), z - 0.200, hot([w * 0.86, 0.050, 0.030], i < 4 ? 2.6 : 1.2)); if (i < 4) b.put(body, 0, -0.600, z - 0.200, hot([w * 0.80, 0.036, 0.040], 9), undefined, 'mad'); }
  for (let i = 0; i < 6; i++) b.put(body, 0, 0.740 - i * 0.030 - (i > 3 ? 0.05 : 0), 1.050 - i * 0.440, thorn([0.050, 0.190 - Math.abs(i - 2) * 0.018, 0.130]), [-0.55, 0, 0]).put(body, 0, 0.850 - i * 0.030 - (i > 3 ? 0.05 : 0), 0.930 - i * 0.440, thorn([0.030, 0.130, 0.070], 1.6), [-0.85, 0, 0]);
  // a mane like snow on a ridge
  b.put(body, 0, 0.660, 1.180, hair([0.280, 0.060, 0.300], 0.480, [0, 0.35, -1.1])).add(both((s) => ({ bone: body, at: [s * 0.560, 0.260, 1.260], tilt: [0, 0, s * -0.15], skin: hair([0.050, 0.300, 0.230], 0.420, [s * 0.45, -0.5, -1.0]) }))).put(body, 0, -0.340, 1.500, hair([0.300, 0.150, 0.050], 0.360, [0, -1.0, -0.4]));
  neck.forEach((n, i) => {
    const w = 0.330 - i * 0.030, h = 0.350 - i * 0.030, long = 0.460 - i * 0.045;
    b.put(n, 0, 0, LINK * 0.5, hide([w, h, LINK * 0.62], 0.045, { round: w * 0.55 })).put(n, 0, h * 0.94, LINK * 0.42, hair([0.085, 0.050, LINK * 0.52], long, [0, 0.55, -1.0])).add(both((s) => ({ bone: n, at: [s * w * 0.90, h * 0.42, LINK * 0.40], tilt: [0, 0, s * -0.35], skin: hair([0.036, h * 0.46, LINK * 0.46], long * 0.86, [s * 0.40, -0.25, -1.1]) })));
    for (const z of [0.16, 0.44]) b.put(n, 0, -h * 0.93, z, scale([w * 0.70, 0.045, 0.125], z < 0.3 ? 1 : 0.93), [0.12, 0, 0]).put(n, 0, -h * 0.95, z + 0.135, hot([w * 0.60, 0.030, 0.020], 2)).put(n, 0, -h * 1.02, z + 0.135, hot([w * 0.56, 0.020, 0.030], 9), undefined, 'mad');
    b.put(n, 0, h + 0.040, 0.240, thorn([0.034, 0.120 - i * 0.012, 0.085], 1.2), [-0.7, 0, 0]);
  });
  // the head: a crown of horns, a long snout, teeth, and an ember in the throat
  b.put(head, 0, 0.080, 0.180, hide([0.270, 0.240, 0.300], 0.036, { round: 0.12 })).put(head, 0, 0.050, 0.620, hide([0.185, 0.145, 0.300], 0.022, { round: 0.07 })).put(head, 0, 0.040, 0.930, hide([0.160, 0.115, 0.130], 0.016, { round: 0.06 })).put(head, 0, 0.180, 0.560, scale([0.080, 0.036, 0.360], 0.92), [0.16, 0, 0]).put(head, 0, 0.135, 0.960, thorn([0.100, 0.042, 0.085], 1.4));
  b.add(both((s) => ({ bone: head, at: [s * 0.185, 0.235, 0.400], tilt: [0.22, s * 0.16, s * -0.30], skin: scale([0.080, 0.036, 0.170], 0.86) }))).add(both((s) => ({ bone: head, at: [s * 0.222, 0.150, 0.420], tilt: [0, s * -0.18, 0], skin: bare([0.014, 0.056, 0.092], [0.010, 0.008, 0.010], { rough: 0.6 }) }))).add(both((s) => ({ bone: head, at: [s * 0.232, 0.150, 0.424], tilt: [0, s * -0.18, 0], skin: hot([0.010, 0.038, 0.062], 8), tag: 'glow' }))).add(both((s) => ({ bone: head, at: [s * 0.241, 0.150, 0.428], tilt: [0, s * -0.18, 0], skin: bare([0.006, 0.038, 0.012], BLACK, { rough: 0.2 }) }))).add(both((s) => ({ bone: head, at: [s * 0.244, 0.150, 0.424], tilt: [0, s * -0.18, 0], skin: hide([0.012, 0.060, 0.096], 0.012), tag: 'lid' })));
  b.add(both((s) => ({ bone: head, at: [s * 0.066, 0.100, 1.062], skin: bare([0.026, 0.020, 0.010], BLACK, { rough: 0.8 }) }))).add(both((s) => ({ bone: head, at: [s * 0.066, 0.100, 1.068], skin: hot([0.017, 0.012, 0.008], 6), tag: 'mad' })));
  for (const s of [1, -1]) {
    let [x, y, z, up] = [s * 0.170, 0.290, 0.020, -0.42];
    for (let i = 0; i < 6; i++) { const l = 0.150 - i * 0.006, r = 0.082 - i * 0.011; b.put(head, x, y, z, horn([r, r, l], 0.75 + i * 0.13), [Math.PI - up, s * -0.20, 0]); x += s * Math.sin(0.20) * l * 1.6; y += Math.sin(-up) * l * 1.6; z -= Math.cos(up) * l * 1.6; up += i < 3 ? 0.20 : -0.26; } // sweeps back, and turns up at its end
    b.put(head, s * 0.300, 0.020, 0.020, horn([0.044, 0.044, 0.160], 0.9), [0, s * (Math.PI - 0.62), 0]).put(head, s * 0.268, -0.075, 0.120, horn([0.034, 0.034, 0.120], 1.0), [0, s * (Math.PI - 0.75), 0]).put(head, s * 0.262, 0.060, -0.060, hair([0.030, 0.120, 0.100], 0.330, [s * 0.65, -0.35, -1.0])).put(head, s * 0.120, 0.225, 0.830, horn([0.024, 0.070, 0.030], 1.1), [-0.5, 0, s * -0.2]);
    for (let i = 0; i < 6; i++) b.put(head, s * (0.166 - i * 0.004), -0.108, 0.420 + i * 0.112, scale([0.016, 0.046 + (i === 4 ? 0.030 : 0), 0.018], 1.45)); for (let i = 0; i < 5; i++) b.put(jaw, s * (0.128 - i * 0.004), 0.058, 0.290 + i * 0.112, scale([0.014, 0.038 + (i === 3 ? 0.022 : 0), 0.016], 1.4));
  }
  b.put(head, 0, 0.320, -0.080, hair([0.190, 0.040, 0.160], 0.440, [0, 0.45, -1.1])).put(jaw, 0, -0.030, 0.420, hide([0.140, 0.052, 0.400], 0.018, { round: 0.04, root: M0, tip: P })).put(jaw, 0, 0.024, 0.430, bare([0.110, 0.008, 0.370], [0.21, 0.030, 0.060], { rough: 0.3 })).put(jaw, 0, 0.044, 0.420, bare([0.052, 0.014, 0.270], [0.52, 0.090, 0.150], { rough: 0.3 })).put(jaw, 0, -0.060, 0.260, hair([0.105, 0.020, 0.220], 0.330, [0, -1.0, -0.55])).put(head, 0, -0.070, 0.240, hot([0.090, 0.030, 0.060], 7)).put(head, 0, -0.092, 0.660, bare([0.130, 0.006, 0.330], [0.17, 0.030, 0.050], { rough: 0.35 }));
  // the tail, with a fan of skin at its end
  tail.forEach((t, i) => {
    const w = 0.400 * (1 - i * 0.105), h = 0.380 * (1 - i * 0.105);
    b.put(t, 0, 0, -0.330, hide([w, h, 0.400], 0.050, { round: Math.min(w, h) * 0.5, pattern: 1 })).put(t, 0, h + 0.050, -0.260, thorn([0.036, 0.140 - i * 0.012, 0.100]), [-0.75, 0, 0]);
    if (i < 6) b.put(t, 0, -h * 0.96, -0.330, scale([w * 0.55, 0.030, 0.300], 0.9));
  });
  b.put(tail[7]!, 0, 0.040, -0.560, hair([0.080, 0.050, 0.160], 0.460, [0, 0.10, -1.3])).add(both((s) => ({ bone: tail[7]!, at: [s * 0.270, 0, -0.700], tilt: [0, s * -0.55, s * 0.10], skin: web([0.190, 0.012, 0.400]) }))).add(both((s) => ({ bone: tail[7]!, at: [s * 0.400, 0.004, -0.720], tilt: [0, s * -0.55, s * 0.10], skin: thorn([0.026, 0.026, 0.470], 1.3) })));
  // wings that let the sun through
  wings.forEach(([a, f, h], i) => {
    const s = i ? -1 : 1, along = (l: number, q: number, y = 0): V3 => [s * Math.cos(q) * l, y, -Math.sin(q) * l];
    b.put(a, s * 0.160, 0, 0, hide([0.330, 0.200, 0.250], 0.060, { round: 0.12 })).put(a, s * A * 0.5, 0, 0, hide([A * 0.52, 0.115, 0.135], 0.050, { round: 0.07, comb: [s * 0.8, -0.1, -0.6] })).put(a, s * A * 0.34, 0.100, -0.050, hair([A * 0.32, 0.030, 0.070], 0.300, [s * 0.4, 0.15, -1.1])).put(a, s * A * 0.50, -0.030, -0.900, web([A * 0.52, 0.013, 0.850])).put(a, s * A * 0.30, -0.020, -1.600, web([A * 0.30, 0.012, 0.230], 0.92));
    b.put(f, 0, 0, 0, hide([0.150, 0.130, 0.150], 0.045, { round: 0.08 })).put(f, s * F * 0.5, 0, 0, hide([F * 0.51, 0.082, 0.095], 0.038, { round: 0.05, comb: [s * 0.8, -0.1, -0.5] })).put(f, s * F * 0.27, -0.028, -0.980, web([F * 0.265, 0.012, 0.940], 0.96)).put(f, s * F * 0.75, -0.028, -1.060, web([F * 0.250, 0.012, 1.020])).put(f, s * F * 0.02, 0.010, -1.000, thorn([0.040, 0.040, 1.080], 1.5), [0.02, s * 0.06, 0]).put(f, s * F * 0.51, 0.006, -1.040, thorn([0.034, 0.034, 1.090], 1.6)).put(f, s * F, 0.060, 0.170, horn([0.046, 0.046, 0.150], 1.1), [-0.35, s * 0.25, 0]);
    b.put(h, 0, 0, 0, hide([0.120, 0.095, 0.120], 0.034, { round: 0.06 }));
    for (const [q, l, r] of [[0.06, 2.35, 0.050], [0.55, 2.30, 0.040], [1.05, 2.15, 0.036], [1.50, 2.02, 0.034]] as const) b.put(h, ...along(l * 0.5, q), thorn([l * 0.5, r, r], 1.6), [0, s * q, 0]).put(h, ...along(l + 0.08, q), horn([0.080, r * 0.8, r * 0.8], 1.2), [0, s * q, 0]);
    for (const [q, l] of [[0.305, 2.12], [0.800, 2.02], [1.275, 1.90]] as const) b.put(h, ...along(l * 0.66, q, -0.012), web([l * 0.34, 0.010, l * 0.235], 1.04), [0, s * q, 0]).put(h, ...along(l * 0.26, q, -0.012), web([l * 0.16, 0.010, l * 0.110], 0.98), [0, s * q, 0]);
  });
  // legs that end in talons
  legs.forEach(([l, q], i) => {
    const hind = i > 1, k = hind ? 1.14 : 1;
    b.put(l, 0, -0.180, 0, hide([0.200 * k, 0.360, 0.250 * k], 0.052, { round: 0.11 })).put(q, 0, -0.260, hind ? -0.030 : 0, hide([0.125 * k, 0.330, 0.145 * k], 0.036, { round: 0.07 })).put(q, 0, -0.140, hind ? -0.160 : -0.130, hair([0.080, 0.130, 0.026], 0.240, [0, -0.7, -0.9])).put(q, 0, -0.600, 0.080, hide([0.180, 0.080, 0.240], 0.022, { round: 0.05 }));
    for (const x of [-0.115, 0, 0.115]) b.put(q, x, -0.600, 0.340, hide([0.052, 0.060, 0.090], 0.012, { round: 0.03 })).put(q, x, -0.625, 0.450, horn([0.030, 0.038, 0.080], 0.8), [0.35, 0, 0]);
    b.put(q, 0, -0.620, -0.200, horn([0.030, 0.036, 0.080], 0.8), [-0.35, Math.PI, 0]);
  });
  return { ...b, knot: { bone: neck[1]!, at: [0, 0, 0.2] }, pose: (m, set) => {
    const t = m.time, sit = m.sit, up = 1 - sit, end = m.fade ?? 0, doze = sit * m.graze, sink = clamp(m.tilt * 1.8, 0, 1) * up, climb = clamp(-m.tilt * 1.8, 0, 1) * up;
    const beat = t * 4.3 + m.seed * 30, a = up * (0.50 - 0.38 * sink + 0.16 * climb) * (1 - 0.7 * end), flap = Math.sin(beat), fold = Math.max(0, Math.cos(beat)) * a, v = m.strike, roar = Math.sin(Math.min(1, v) * Math.PI), slow = breath(m) * 5 * sit;
    set(body, m.tilt * 0.75 * up - 0.10 * m.swell * sit - 0.45 * end, 0, bank(m) + end * Math.sin(t * 23) * 0.03, 0, -flap * 0.32 * a - 0.84 * doze + slow);
    neck.concat(head).forEach((n, i) => { const [d, l] = nape(m)[i]!; set(n, d + Math.sin(beat - 0.7 - i * 0.5) * 0.045 * up + Math.sin(t * 1.0 - i * 0.55) * 0.028 * sit * (1 - doze) - (i < 5 ? 0.16 : 0.30) * end, l + Math.sin(t * 0.8 - i * 0.5 + m.seed * 5) * 0.035 * (1 - doze), 0); });
    set(jaw, 0.05 + 0.62 * m.swell + 0.60 * roar + 0.05 * m.ire + 0.55 * end + 0.02 * Math.sin(t * 1.7) * (1 - doze), 0, 0);
    tail.forEach((q, i) => {
      const flying = Math.sin(beat - 1.3 - i * 0.55) * 0.075 - 0.02 + m.tilt * 0.03, sat = [-0.52, -0.16, 0.24, 0.24, 0.10, 0.04, 0, 0][i]!, lies = [-0.26, -0.22, 0.18, 0.22, 0.06, 0, 0, 0][i]!;
      set(q, lerp(flying, lerp(sat, lies, doze), sit), lerp(Math.sin(t * 1.2 - i * 0.6 + m.seed * 6) * 0.055 + clamp(m.veer * 0.07, -0.12, 0.12), lerp(0.20 + Math.sin(t * 0.9 - i * 0.55 + m.seed * 6) * 0.075, 0.42, doze), sit), 0);
    });
    wings.forEach(([w, f, h], i) => {
      const s = i ? -1 : 1, open = 0.30 * m.swell * sit + 0.25 * roar * sit, stir = Math.sin(t * 1.0 + i * 0.4) * 0.025 * sit, shake = end * Math.sin(t * 19 + i) * 0.06;
      set(w, lerp(-0.10 * m.tilt, 0, sit), s * lerp(0.10 + fold * 0.55 + 0.30 * sink, lerp(0.78 - open, 1.10, doze), sit), s * (lerp(flap * a + 0.10 + 0.10 * sink + 0.35 * end, lerp(0.92 + open, 0.24, doze), sit) + stir + shake));
      set(f, 0, s * lerp(fold * 0.55 + 0.10 * sink, lerp(0.40 - open, 0.52, doze), sit), s * (lerp(Math.sin(beat - 0.75) * a * 0.80 + 0.04, lerp(-1.42 + open, -0.62, doze), sit) + shake));
      set(h, 0, s * lerp(fold * 0.60 - 0.02, lerp(0.42, 0.40, doze), sit), s * (lerp(Math.sin(beat - 1.45) * a * 0.95 + 0.05 * sink, lerp(-0.52, -0.16, doze), sit) + shake));
    });
    legs.forEach(([l, q], i) => {
      const hind = i > 1, d = i % 2 ? -1 : 1, dangle = Math.sin(beat - 0.9 - i * 0.4) * 0.06 * up;
      set(l, lerp(hind ? 1.12 : 0.85, lerp(0, hind ? -1.18 : -1.24, doze), sit) - 0.45 * roar * up + dangle, 0, d * lerp(0.10, lerp(0.05, 0.16, doze), sit)); set(q, lerp(hind ? 0.42 : -1.15, lerp(0, hind ? 2.45 : -0.18, doze), sit) + dangle, 0, 0);
    });
  } };
}

export const GIANT_BODIES = { barrow_king: barrowKing(), dragon: dragon() };
