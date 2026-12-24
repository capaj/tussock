import { clamp } from '../../core/math.ts';
import type { Skin } from '../../render/fur.ts';
import { BLACK, BRASS, Builder, bare, both, breath, coat, eye, felt, forged, girth, saddle, tan, type Body, type Piece, type V3 } from '../flesh.ts';
import { aim, cloth, glow, kin, lash, look, made, mane, quad, stalk, twitch, walk } from './kin.ts';

const TAU = Math.PI * 2, COPPER: V3 = [2.3, 0.92, 0.46];
/** How a bone has to turn so that what stands up on it points this way. */
const to = (x: number, y: number, z: number): V3 => [Math.atan2(z, y), 0, -Math.asin(clamp(x, -1, 1))];
/** Hair on fire. */
const flame = (half: V3, l: number, comb: V3 = [0, 1.5, 0], k = 3.2): Skin => coat(half, l, [1.0, 0.16, 0.015], [1.0, 0.66, 0.14], { glow: k, density: 130, clump: 1, comb });

// ------------------------------------------------------------------ fire that thinks

/** Plates of burnt stone around a burning heart, with a tail instead of legs. */
function kindler(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 1.06, 0), head = b.bone(body, 0, 0.40, 0.02), jaw = b.bone(head, 0, 0.05, 0.03), arms = [1, -1].map((s) => { const a = b.bone(body, s * 0.30, 0.28, 0); return [a, b.bone(a, 0, -0.26, 0)] as const; }), ring = b.bone(root, 0, 0.98, 0), tail = [b.bone(body, 0, -0.16, 0)];
  for (let i = 0; i < 4; i++) tail.push(b.bone(tail[i]!, 0, -0.165, 0));
  const S = (h: V3, k = 1) => made('basalt', h, 0.085 * k, 0.060 * k, 0.054 * k, { wool: 1.6, rough: 0.7 }), hot = (h: V3, k = 4) => glow(h, [1.0, 0.34, 0.05], k), E: V3 = [1.0, 0.78, 0.28];
  // the trunk: a heart that can be seen through the gaps
  b.put(body, 0, 0.120, 0, hot([0.130, 0.170, 0.085], 5)).put(body, 0, 0.275, 0, S([0.250, 0.045, 0.125], 1.1), [0.05, 0, 0]).put(body, 0, -0.085, 0, S([0.150, 0.040, 0.100])).add(both((s) => ({ bone: body, at: [s * 0.110, 0.165, 0.092], tilt: [-0.10, s * 0.25, s * -0.10], skin: S([0.078, 0.082, 0.026], 1.15) }))).add(both((s) => ({ bone: body, at: [s * 0.078, 0.010, 0.088], tilt: [0.06, s * 0.2, s * 0.10], skin: S([0.060, 0.058, 0.024]) }))).add(both((s) => ({ bone: body, at: [s * 0.090, 0.110, -0.095], tilt: [0.05, 0, s * 0.05], skin: S([0.080, 0.140, 0.026], 0.9) }))).add(both((s) => ({ bone: body, at: [s * 0.176, 0.080, 0], tilt: [0, 0, s * 0.12], skin: S([0.022, 0.100, 0.075], 0.95) })));
  // a head like a cracked kiln
  b.put(head, 0, 0.185, -0.010, hot([0.120, 0.120, 0.115], 4)).put(head, 0, 0.245, 0.010, S([0.165, 0.060, 0.160], 1.1)).put(head, 0, 0.155, -0.085, S([0.158, 0.110, 0.075])).add(both((s) => ({ bone: head, at: [s * 0.142, 0.130, 0.060], tilt: [0, 0, s * 0.06], skin: S([0.026, 0.080, 0.090], 1.05) }))).put(head, 0, 0.225, 0.158, S([0.150, 0.026, 0.030], 1.2), [0.30, 0, 0]).put(head, 0, 0.115, 0.140, S([0.034, 0.055, 0.026], 1.1));
  b.add(both((s) => ({ bone: head, at: [s * 0.078, 0.168, 0.140], tilt: [0, 0, s * 0.30], skin: glow([0.042, 0.022, 0.014], E, 9), tag: 'glow' }))).put(jaw, 0, -0.022, 0.050, S([0.125, 0.030, 0.105], 0.95)).put(jaw, 0, 0.012, 0.050, hot([0.105, 0.010, 0.095], 6));
  for (let i = -2; i < 3; i++) b.put(head, i * 0.045, 0.074, 0.148, S([0.013, 0.020, 0.012], 0.9));
  b.put(head, 0, 0.312, -0.020, flame([0.125, 0.012, 0.115], 0.260)).put(head, 0, 0.215, -0.165, flame([0.120, 0.090, 0.012], 0.200, [0, 1.2, -0.7])).add(both((s) => ({ bone: head, at: [s * 0.170, 0.240, -0.040], tilt: [0, 0, s * -0.4], skin: flame([0.010, 0.050, 0.070], 0.130, [s * 0.5, 1.3, 0]) })));
  // arms that end in embers
  arms.forEach(([a, f], i) => { const s = i ? -1 : 1; b.put(a, s * 0.015, 0.015, 0, S([0.088, 0.058, 0.095], 1.15), [0, 0, s * -0.3]).put(a, s * 0.02, 0.070, 0, flame([0.055, 0.010, 0.060], 0.100)).put(a, 0, -0.130, 0, hot([0.026, 0.110, 0.026], 4)).put(a, 0, -0.150, 0, S([0.046, 0.050, 0.048])).put(f, 0, -0.120, 0, S([0.066, 0.110, 0.070], 1.05)).put(f, 0, -0.245, 0.010, hot([0.036, 0.022, 0.034], 6)).add([-1, 0, 1].map((q) => ({ bone: f, at: [q * 0.036, -0.305, 0.022] as V3, tilt: [-0.35, 0, q * 0.15] as V3, skin: S([0.013, 0.050, 0.016], 0.9) }))).put(f, 0, -0.300, 0.030, glow([0.050, 0.050, 0.050], [1.0, 0.45, 0.08], 8, { round: 0.03 }), [0.4, 0.5, 0], 'mad').put(f, 0, -0.300, 0.030, flame([0.040, 0.012, 0.040], 0.150), undefined, 'mad'); });
  tail.forEach((t, i) => { const w = [0.110, 0.088, 0.066, 0.046, 0.028][i]!; b.put(t, 0, -0.020, 0, hot([w * 0.62, 0.060, w * 0.62], 5)).put(t, 0, -0.085, 0, S([w, 0.046, w * 0.86], 1 + (i % 2) * 0.15), [0, i * 0.4, 0]); });
  b.put(tail[4]!, 0, -0.150, 0, flame([0.020, 0.012, 0.020], 0.130, [0, -1.3, 0]));
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU, r = 0.42 + (i % 2) * 0.05; b.put(ring, Math.sin(a) * r, (i % 3) * 0.13 - 0.12, Math.cos(a) * r, S([0.040, 0.030, 0.028], 1.2), [i, a, i * 0.7]).put(ring, Math.sin(a) * r, (i % 3) * 0.13 - 0.12, Math.cos(a) * r, hot([0.030, 0.034, 0.018], 4), [i, a, i * 0.7]); }
  return { ...b, pose: (m, set) => {
    const t = m.time, w = m.seed * 9, hot = Math.max(m.swell, m.ire * 0.4), v = lash(m.strike, 0.4), shake = m.swell * 0.012;
    set(root, 0, 0, 0, 0, Math.sin(t * 2.1 + w) * 0.05);
    set(body, 0.10 + m.gait * 0.30, 0, Math.sin(t * 1.3 + w) * 0.05 + clamp(m.side * 0.06, -0.3, 0.3), Math.sin(t * 61) * shake, 0, Math.cos(t * 53) * shake);
    set(head, m.headPitch * 0.9 - m.gait * 0.20, m.headYaw, Math.sin(t * 1.7 + w) * 0.05);
    set(jaw, 0.10 + 0.35 * hot + 0.08 * Math.sin(t * 5), 0, 0);
    set(ring, 0, t * (1.1 + 3.4 * m.swell) + w, 0.10 * Math.sin(t * 0.7), 0, Math.sin(t * 1.6 + w) * 0.05);
    tail.forEach((q, i) => set(q, 0.10 + m.gait * 0.16 + Math.sin(t * 2.6 - i * 0.9 + w) * 0.14, 0, Math.cos(t * 2.0 - i * 0.8 + w) * 0.12));
    arms.forEach(([a, f], i) => { const d = i ? -1 : 1; set(a, -0.25 - 1.15 * m.swell - 1.5 * Math.max(0, v) - 0.5 * Math.min(0, v) + 0.10 * Math.sin(t * 1.9 + i * 2), 0, d * (0.30 + 0.35 * m.swell + 0.08 * Math.sin(t * 2.3 + i))); set(f, -0.50 - 0.45 * hot, 0, 0); });
  } };
}

// ------------------------------------------------------------------ balloons, one sad and one glad

/** A strap around something with round corners: eight straight pieces. `flat`: how far the flat part of a side reaches, `r`: how round the corners are. */
const band = (bone: number, y: number, flat: number, r: number, high: number, thick: number, skin: (h: V3) => Skin): Piece[] => {
  const k = Math.tan(Math.PI / 8) * r;
  return Array.from({ length: 8 }, (_, i) => { const a = (i * TAU) / 8, d = (i % 2 ? flat * Math.SQRT2 : flat) + r; return { bone, at: [Math.sin(a) * d, y, Math.cos(a) * d], tilt: [0, a, 0], skin: skin([(i % 2 ? 0 : flat) + k, high, thick]), tag: 'saddle' }; });
};
interface Bell { top: V3; tip: V3; under: V3; belly: V3; wool: number; sad: boolean }
function balloon(c: Bell): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 2.42, 0), jaw = b.bone(body, 0, -0.52, 1.30), arms: number[][] = [], W = c.sad ? 1.42 : 1.60, H = c.sad ? 1.22 : 1.28;
  const fur = (h: V3, l: number, o: Partial<Skin> = {}) => coat(h, l, c.top, c.tip, { density: 34, clump: 0.6, wool: c.wool, comb: [0, -0.5, 0], second: c.belly, ...o }), thread = (h: V3, l: number, comb: V3) => coat(h, l, c.under, c.belly, { density: 26, clump: 1, comb });
  b.put(body, 0, 0.10, 0, fur([W, H * 0.92, W], c.sad ? 0.12 : 0.20, { round: 0.95, pattern: 1 })).put(body, 0, H * 0.86, 0, fur([W * 0.72, 0.26, W * 0.72], c.sad ? 0.11 : 0.22, { round: 0.24 })).put(body, 0, -H * 0.70, 0, coat([W * 0.88, 0.24, W * 0.88], 0.10, c.under, c.belly, { density: 34, round: 0.22, comb: [0, -0.6, 0] }));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.39; b.put(body, Math.sin(a) * W * 0.62, H * 0.72, Math.cos(a) * W * 0.62, fur([0.10, 0.10, 0.46], 0.10, { density: 40, round: 0.08 }), [0.95, a, 0]); }
  for (const [x, z, h] of [[0, W * 0.80, [W * 0.78, 0.04, 0.06]], [0, -W * 0.80, [W * 0.78, 0.04, 0.06]], [W * 0.80, 0, [0.06, 0.04, W * 0.78]], [-W * 0.80, 0, [0.06, 0.04, W * 0.78]]] as [number, number, V3][]) b.put(body, x, -H * 0.82, z, thread(h, c.sad ? 0.75 : 0.34, [x * 0.1, -1.4, z * 0.1]));
  const F = W + (c.sad ? 0.10 : 0.16);
  if (c.sad) { // a mask that has wept for a thousand years
    const dark = (h: V3, k = 1): Skin => bare(h, [0.035 * k, 0.030 * k, 0.040 * k], { rough: 0.8 }), pale = (h: V3, k = 1) => made('plaster', h, 0.62 * k, 0.60 * k, 0.60 * k, { round: 0.05 });
    b.put(body, 0, 0.06, F - 0.10, pale([0.98, 0.74, 0.10]), [0, 0, 0]).add(both((s) => ({ bone: body, at: [s * 0.46, 0.20, F + 0.005], tilt: [0, 0, s * -0.26], skin: dark([0.27, 0.105, 0.03]) }))).add(both((s) => ({ bone: body, at: [s * 0.46, 0.36, F + 0.02], tilt: [0.1, 0, s * -0.30], skin: pale([0.31, 0.055, 0.05], 0.86) }))).add(both((s) => ({ bone: body, at: [s * 0.54, -0.14, F + 0.005], skin: dark([0.055, 0.25, 0.012], 2.6) }))).add(both((s) => ({ bone: body, at: [s * 0.36, -0.08, F + 0.005], skin: dark([0.030, 0.17, 0.012], 2.6) })));
    b.add(both((s) => ({ bone: body, at: [s * 0.46, 0.195, F + 0.030], tilt: [0, 0, s * -0.26], skin: glow([0.19, 0.050, 0.012], [1.0, 0.14, 0.05], 5), tag: 'mad' }))).put(body, 0, -0.44, F + 0.004, dark([0.26, 0.030, 0.012])).put(body, 0, -0.60, F - 0.05, glow([0.22, 0.12, 0.05], [1.0, 0.36, 0.06], 6), undefined, 'mad').put(jaw, 0, -0.02, F - 1.36, pale([0.40, 0.14, 0.11], 0.92)).put(jaw, 0, -0.17, F - 1.34, thread([0.30, 0.02, 0.05], 0.34, [0, -1.3, 0]));
  } else { // two happy eyes, and cheeks
    const dark = (h: V3): Skin => bare(h, [0.045, 0.028, 0.022], { rough: 0.5 });
    b.add(both((s) => ({ bone: body, at: [s * 0.52, 0.16, F], skin: dark([0.15, 0.040, 0.03]) }))).add(both((s) => ({ bone: body, at: [s * 0.52 - 0.175, 0.105, F], tilt: [0, 0, 0.75], skin: dark([0.085, 0.038, 0.03]) }))).add(both((s) => ({ bone: body, at: [s * 0.52 + 0.175, 0.105, F], tilt: [0, 0, -0.75], skin: dark([0.085, 0.038, 0.03]) })));
    b.put(body, 0, -0.17, F, dark([0.075, 0.030, 0.03])).add(both((s) => ({ bone: body, at: [s * 0.115, -0.140, F], tilt: [0, 0, s * 0.70], skin: dark([0.060, 0.028, 0.03]) }))).add(both((s) => ({ bone: body, at: [s * 0.86, -0.06, F - 0.08], tilt: [0, s * 0.35, 0], skin: coat([0.16, 0.10, 0.03], 0.09, [0.62, 0.22, 0.20], [0.95, 0.50, 0.44], { density: 60, comb: [0, -0.4, 0] }) }))).put(body, 0, H * 1.02, 0.30, fur([0.16, 0.04, 0.16], 0.42, { comb: [0.2, 1.1, 0.5], clump: 1 }));
    // a harness: straps, a blanket and goggles pushed up
    const strap = (h: V3): Skin => tan(h, 0.9);
    b.add(band(body, -0.46, 0.65, 1.12, 0.060, 0.030, strap)).add(band(body, 0.70, 0.65, 1.07, 0.034, 0.026, strap));
    for (const z of [-0.42, 0.42]) b.add(both((s) => ({ bone: body, at: [s * 1.80, -0.05, z], skin: strap([0.030, 0.40, 0.055]), tag: 'saddle' }))).add(both((s) => ({ bone: body, at: [s * 1.47, 1.15, z], tilt: [0, 0, s * -0.785], skin: strap([0.49, 0.030, 0.055]), tag: 'saddle' })));
    b.put(body, 0, H * 1.10, 0, felt([W * 0.74, 0.035, W * 0.74], 0.30, 0.055, 0.045), undefined, 'saddle').put(body, 0, H * 1.10 + 0.02, 0, felt([W * 0.60, 0.035, W * 0.60], 0.62, 0.50, 0.28), undefined, 'saddle').add(both((s) => ({ bone: body, at: [s * 0.30, H * 0.56, F * 0.93], tilt: [-0.35, 0, 0], skin: forged([0.22, 0.17, 0.06], BRASS), tag: 'saddle' }))).add(both((s) => ({ bone: body, at: [s * 0.30, H * 0.56, F * 0.93 + 0.055], tilt: [-0.35, 0, 0], skin: bare([0.16, 0.115, 0.03], [0.05, 0.16, 0.20], { rough: 0.05, clear: 0.2 }), tag: 'saddle' })));
    for (const [x, z] of [[0.45, 0.35], [-0.45, 0.35], [0.45, -0.45], [-0.45, -0.45]] as const) b.put(body, x, H * 1.10 + 0.08, z, tan([0.26, 0.055, 0.24], 1.1), undefined, 'saddle');
  }
  const n = c.sad ? 11 : 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.2, r = W * (i % 2 ? 0.66 : 0.42), long = (c.sad ? 0.52 : 0.26) * (0.85 + ((i * 7) % 5) * 0.09), links = [b.bone(body, Math.sin(a) * r, -H * 0.86, Math.cos(a) * r)];
    for (let k = 1; k < 3; k++) links.push(b.bone(links[k - 1]!, 0, -long, 0));
    links.forEach((l, k) => b.put(l, 0, -long * 0.5, 0, coat([0.13 - k * 0.030, long * 0.56, 0.13 - k * 0.030], 0.05, c.under, c.belly, { density: 60, clump: 0.7, comb: [0, -0.8, 0], round: 0.06 })));
    arms.push(links);
  }
  return { ...b, pose: (m, set) => {
    const t = m.time, w = m.seed * 11, puff = Math.sin(t * 1.35 + w), v = m.strike > 0 ? Math.sin(m.strike * Math.PI) : 0;
    set(root, 0, 0, 0, 0, Math.sin(t * 0.8 + w) * 0.12);
    set(body, m.headPitch * 0.25 + m.gait * 0.14 - m.swell * 0.12 + m.tilt * 0.3, m.headYaw * 0.2, Math.sin(t * 0.6 + w) * 0.04 + clamp(m.veer * 0.08, -0.25, 0.25) + (c.sad ? 0 : m.beg * Math.sin(t * 6) * 0.07));
    set(jaw, 0, 0, 0, 0, -0.30 * m.swell - 0.18 * v);
    arms.forEach((links, i) => links.forEach((l, k) => set(l, m.gait * 0.32 + Math.sin(t * 1.35 + w - k * 0.9 + i) * 0.16 * (k + 1) * 0.6 - puff * 0.04, 0, Math.cos(t * 1.1 + i * 1.7 - k * 0.8) * 0.13)));
  } };
}

// ------------------------------------------------------------------ badger folk

interface Brock { fur: V3; tip: V3; pale: V3; dark: V3; cloth: V3; eyes: V3; kind: 'bow' | 'blade' | 'guard' | 'hollow' }
function brock(c: Brock): Body {
  const guard = c.kind === 'guard', hollow = c.kind === 'hollow', K = guard ? 1.08 : 1, k = kin({ hip: 0.64 * K, neck: 1.24 * K, shoulder: [0.285 * K, 0.46 * K], arm: [0.25 * K, 0.25 * K], leg: [0.32 * K, 0.32 * K], stance: 0.145 * K, jaw: [0, 0.070, 0.10] }), { b, body, head, jaw } = k, ears = [1, -1].map((s) => b.bone(head, s * 0.165, 0.300, -0.030)), tail = b.bone(body, 0, 0.02, -0.20);
  const f = (h: V3, l = 0.05, o: Partial<Skin> = {}) => coat(h, l, c.fur, c.tip, { density: 200, clump: 0.6, comb: [0, -0.8, -0.1], ...o }), dark = (h: V3, l = 0.03) => coat(h, l, [c.dark[0] * 0.3, c.dark[1] * 0.3, c.dark[2] * 0.3], c.dark, { density: 240, clump: 0.5, comb: [0, -0.8, 0] }), white = (h: V3, l = 0.025, o: Partial<Skin> = {}) => coat(h, l, [c.pale[0] * 0.6, c.pale[1] * 0.6, c.pale[2] * 0.6], c.pale, { density: 280, comb: [0, 0.1, -0.8], ...o }), wear = (h: V3, q = 1, o: Partial<Skin> = {}) => cloth(h, c.cloth[0] * q, c.cloth[1] * q, c.cloth[2] * q, o), claw = (h: V3): Skin => bare(h, [0.09, 0.07, 0.055], { rough: 0.35 });
  const at = (x: number, y: number, z: number): V3 => [x * K, y * K, z * K], H = (x: number, y: number, z: number): V3 => [x * K, y * K, z * K];
  // a stout trunk in a leather apron
  b.put(body, ...at(0, 0.080, -0.005), f(H(0.235, 0.130, 0.190), 0.050, { round: 0.10 * K })).put(body, ...at(0, 0.350, -0.010), f(H(0.262, 0.215, 0.190), 0.055, { round: 0.11 * K })).put(body, ...at(0, 0.300, 0.170), dark(H(0.170, 0.235, 0.040), 0.040));
  b.put(body, ...at(0, 0.180, 0.030), wear(H(0.255, 0.170, 0.186), 1, { round: 0.09 * K })).put(body, ...at(0, -0.075, 0.205), wear(H(0.150, 0.150, 0.012), 0.9, { cut: [0.12, 0, 4] }), [-0.05, 0, 0]).put(body, ...at(0, 0.130, 0.020), tan(H(0.272, 0.032, 0.205), 0.7)).put(body, ...at(0.020, 0.130, 0.228), forged(H(0.046, 0.042, 0.012), COPPER)).put(body, ...at(0.165, 0.420, 0.110), tan(H(0.034, 0.200, 0.110), 0.8), [0, 0, 0.35]).put(body, ...at(0.10, 0.460, 0.195), forged(H(0.036, 0.036, 0.012), COPPER), [0, 0, 0.785]);
  b.put(body, ...at(-0.175, 0.060, 0.150), tan(H(0.058, 0.062, 0.050), 0.9)).put(body, ...at(0, 0.560, -0.020), f(H(0.190, 0.070, 0.150), 0.090));
  // the striped head: long, low and curious
  b.put(head, 0, 0.185 * K, 0.010, white(H(0.180, 0.145, 0.185), 0.035, { round: 0.08 * K })).put(head, 0, 0.130 * K, 0.225 * K, white(H(0.092, 0.075, 0.130), 0.018, { round: 0.045 * K })).add(both((s) => ({ bone: head, at: at(s * 0.098, 0.232, 0.060), tilt: [0.32, s * 0.05, s * -0.30], skin: dark(H(0.046, 0.100, 0.175), 0.022) }))).add(both((s) => ({ bone: head, at: at(s * 0.060, 0.172, 0.262), tilt: [0.18, s * 0.12, s * -0.4], skin: dark(H(0.026, 0.036, 0.080), 0.012) }))).add(both((s) => ({ bone: head, at: at(s * 0.182, 0.120, 0.020), tilt: [0, 0, s * 0.10], skin: white(H(0.030, 0.090, 0.110), 0.070, { comb: [s * 0.4, -1.0, -0.4] }) })));
  b.put(head, 0, 0.158 * K, 0.362 * K, bare(H(0.048, 0.036, 0.024), hollow ? [0.20, 0.12, 0.10] : BLACK, { rough: 0.18 })).add(both((s) => hollow && s > 0 ? { bone: head, at: at(s * 0.112, 0.222, 0.176), skin: bare(H(0.040, 0.036, 0.016), [0.02, 0.012, 0.010], { rough: 0.9 }) } : { bone: head, at: at(s * 0.112, 0.222, 0.182), skin: hollow ? glow(H(0.024, 0.024, 0.014), c.eyes, 3) : { ...eye(0.026 * K), half: H(0.024, 0.030, 0.016) } })).add(both((s) => ({ bone: head, at: at(s * 0.118, 0.234, 0.199), skin: hollow ? glow(H(0.006, 0.006, 0.004), c.eyes, 6) : bare(H(0.007, 0.007, 0.004), [0.95, 0.95, 0.9], { rough: 0.2 }), tag: 'glow' })));
  b.put(jaw, 0, -0.018 * K, 0.095 * K, white(H(0.078, 0.024, 0.120), 0.014)).put(jaw, 0, 0.008 * K, 0.090 * K, bare(H(0.064, 0.008, 0.108), [0.28, 0.07, 0.07], { rough: 0.4 })).add(both((s) => ({ bone: jaw, at: at(s * 0.050, 0.026, 0.186), skin: bare(H(0.010, 0.026, 0.010), [0.80, 0.74, 0.58], { rough: 0.3 }) }))).add(both((s) => ({ bone: head, at: at(s * 0.054, 0.058, 0.300), skin: bare(H(0.010, 0.030, 0.011), [0.80, 0.74, 0.58], { rough: 0.3 }) })));
  ears.forEach((e, i) => { const s = i ? -1 : 1; b.put(e, s * 0.020 * K, 0.034 * K, 0, dark(H(0.050, 0.050, 0.024), 0.020)).put(e, s * 0.020 * K, 0.054 * K, 0.004, white(H(0.044, 0.026, 0.020), 0.020)).put(e, s * 0.018 * K, 0.026 * K, 0.026 * K, bare(H(0.028, 0.028, 0.006), [0.34, 0.16, 0.14])); });
  b.put(ears[1]!, -0.060 * K, 0.020 * K, 0.004, forged(H(0.008, 0.026, 0.026), COPPER));
  // digging claws and bandy legs
  for (const [a, q] of k.arms) b.put(a, 0, -0.105 * K, 0, f(H(0.088, 0.140, 0.095), 0.050)).put(q, 0, -0.110 * K, 0, dark(H(0.074, 0.130, 0.080), 0.040)).put(q, 0, -0.220 * K, 0, tan(H(0.080, 0.026, 0.086), 0.6)).put(q, 0, -0.270 * K, 0.012, dark(H(0.076, 0.044, 0.066), 0.016)).add([-1.5, -0.5, 0.5, 1.5].map((n) => ({ bone: q, at: at(n * 0.034, -0.330, 0.036), tilt: [-0.45, 0, n * 0.08] as V3, skin: claw(H(0.011, 0.046, 0.013)) })));
  for (const [l, q] of k.legs) b.put(l, 0, -0.130 * K, 0, wear(H(0.112, 0.170, 0.128), 0.8)).put(q, 0, -0.130 * K, 0, dark(H(0.088, 0.140, 0.098), 0.035)).put(q, 0, -0.285 * K, 0.050 * K, dark(H(0.092, 0.034, 0.135), 0.014)).add([-1, 0, 1].map((n) => ({ bone: q, at: at(n * 0.050, -0.300, 0.200), tilt: [0.25, 0, 0] as V3, skin: claw(H(0.013, 0.014, 0.036)) })));
  b.put(tail, 0, -0.01, -0.060 * K, f(H(0.060, 0.050, 0.080), 0.085, { comb: [0, -0.2, -1.2] }));
  const L = k.arms[0]![1], R = k.arms[1]![1], y = -0.290 * K;
  if (c.kind === 'bow') { // a crossbow held in both hands, along the forearm
    b.put(R, 0.02, y - 0.24, 0.05, made('oak_planks', [0.030, 0.270, 0.026], 0.24, 0.13, 0.06)).put(R, 0.02, y - 0.40, 0.080, forged([0.250, 0.016, 0.012], COPPER)).add(both((s) => ({ bone: R, at: [0.02 + s * 0.235, y - 0.345, 0.080], tilt: [0, 0, s * 0.5], skin: forged([0.016, 0.070, 0.010], COPPER) }))).put(R, 0.02, y - 0.275, 0.080, bare([0.225, 0.004, 0.004], [0.62, 0.58, 0.46])).put(R, 0.02, y - 0.40, 0.092, bare([0.007, 0.160, 0.007], [0.30, 0.20, 0.10]), undefined, 'mad').put(R, 0.02, y - 0.570, 0.092, forged([0.013, 0.026, 0.009], COPPER), undefined, 'mad');
  } else if (c.kind === 'guard') { // an axe that is as long as others are tall
    b.put(R, 0, y, 0.300, made('oak_bark', [0.024, 0.026, 0.480], 0.13, 0.075, 0.045)).put(R, 0, y, 0.700, forged([0.034, 0.060, 0.075], COPPER)).put(R, 0, y - 0.135, 0.700, forged([0.018, 0.110, 0.135], COPPER)).put(R, 0, y - 0.245, 0.700, forged([0.010, 0.030, 0.170], [2.6, 1.3, 0.8])).put(R, 0, y + 0.110, 0.700, forged([0.016, 0.055, 0.040], COPPER));
    b.put(head, 0, 0.345, -0.020, forged([0.186, 0.050, 0.176], COPPER)).put(head, 0, 0.300, 0.165, forged([0.180, 0.022, 0.026], COPPER)).put(head, 0, 0.265, 0.205, forged([0.022, 0.090, 0.012], COPPER), [0.35, 0, 0]).add(both((s) => ({ bone: body, at: [s * 0.330, 0.560, -0.010], tilt: [0, 0, s * -0.35], skin: forged([0.120, 0.034, 0.140], COPPER) }))).add(both((s) => ({ bone: body, at: [s * 0.365, 0.500, -0.010], tilt: [0, 0, s * -0.25], skin: forged([0.095, 0.030, 0.125], [1.7, 0.66, 0.34]) })));
  } else { // a broad copper blade
    b.put(R, 0, y, 0.030, tan([0.022, 0.026, 0.070], 0.6)).put(R, 0, y, 0.115, forged([0.030, 0.085, 0.020], COPPER)).put(R, 0, y, 0.330, forged([0.013, 0.050, 0.200], hollow ? [1.1, 1.5, 1.15] : COPPER)).put(R, 0, y + 0.012, 0.545, forged([0.011, 0.034, 0.045], hollow ? [1.1, 1.5, 1.15] : COPPER), [0.55, 0, 0]);
  }
  b.put(L, 0, -0.345 * K, 0.055, forged([0.070, 0.036, 0.045], COPPER), [0.2, 0.3, 0], 'held');
  if (hollow) { // what the time underground has left of it
    const bone = (h: V3): Skin => bare(h, [0.56, 0.50, 0.38], { rough: 0.6 });
    b.put(head, 0.105, 0.110, 0.080, bone([0.080, 0.040, 0.110]), [0, 0.1, 0.1]).put(head, 0.050, 0.120, 0.265, bone([0.052, 0.036, 0.080])).put(body, 0.150, 0.330, 0.185, bone([0.090, 0.014, 0.012]), [0, 0, -0.1]).put(body, 0.150, 0.395, 0.185, bone([0.085, 0.014, 0.012]), [0, 0, -0.1]).put(body, 0.150, 0.265, 0.185, bone([0.080, 0.014, 0.012]), [0, 0, -0.1]).put(k.arms[0]![1], 0, -0.130, 0.030, bone([0.034, 0.090, 0.050]));
    b.put(body, -0.120, 0.590, -0.040, mane([0.090, 0.012, 0.080], 0.100, [0.018, 0.034, 0.010], [0.12, 0.20, 0.05], [0, -1, 0]));
  }
  return { ...b, pose: (m, set) => {
    const [s, , busy] = walk(m, k, set, { rate: 4.6, swing: 0.62, bend: 0.8, arms: 0.55, bob: 0.05, lean: 0.12 }), v = lash(m.strike, 0.4), sniff = Math.max(0, Math.sin(m.time * 0.8 + m.seed * 7)) ** 6, held = m.held ? 1 : 0;
    set(k.body, 0.10 + 0.08 * busy, s * 0.10 * busy, s * 0.07 * busy, 0, breath(m) * 1.6 + Math.abs(Math.cos(m.stride * 4.6)) * 0.03 * busy - (k.hip - 0.12) * m.sit);
    look(m, k, set, (hollow ? 0.16 : 0) + m.beg * 0.18 * Math.sin(m.time * 1.7) + s * 0.04 * busy, -0.06 + 0.05 * Math.sin(m.time * 21) * sniff + 0.45 * held);
    set(jaw, 0.04 + 0.30 * m.ire * Math.max(0, Math.sin(m.time * 3.1)) + 0.3 * Math.max(0, v) + 0.05 * Math.sin(m.time * 23) * sniff, 0, 0);
    ears.forEach((e, i) => set(e, -0.2 * m.ire + twitch(m, i) * 0.2, 0, (i ? -1 : 1) * (0.1 + 0.25 * m.ire)));
    set(tail, 0.35 + 0.1 * Math.sin(m.time * 2.1), Math.sin(m.time * 5) * 0.12 * (0.3 + busy), 0);
    if (held) { set(k.arms[0]![0], -1.15, -0.35, 0.10); set(k.arms[0]![1], -1.05 + 0.06 * Math.sin(m.time * 7), 0, 0); }
    if (c.kind === 'bow' && !held) { const up = m.ire; aim({ ...m, strike: 0 }, k, set); set(k.arms[1]![0], -0.35 - 1.12 * up + m.headPitch * up + (m.strike > 0.86 ? 0.25 * (1 - m.strike) * 7 : 0), 0.18 * up, -0.07); set(k.arms[1]![1], -0.45 + 0.35 * up, 0, 0); } else if (c.kind !== 'bow') { const [a, q] = k.arms[1]!; set(a, -0.35 - 0.40 * m.ire - 2.0 * Math.max(0, v) + 0.9 * Math.min(0, v) + s * 0.35 * (1 - m.ire) * busy, 0, -0.10); set(q, -0.75 - 0.2 * m.ire + 0.5 * Math.max(0, v), 0, 0); if (guard && !held) { set(k.arms[0]![0], -0.35 - 0.40 * m.ire - 1.6 * Math.max(0, v), -0.45, 0.05); set(k.arms[0]![1], -1.0, 0, 0); } }
  } };
}

// ------------------------------------------------------------------ boars with a grudge

interface Boar { fur: V3; tip: V3; crest: V3; crestTip: V3; hide: V3; eyes: V3; grave: boolean }
function boar(c: Boar): Body {
  const k = quad({ mid: 0.86, legs: [0.27, 0.42, -0.44, 0.60, 0.29], neck: [0, 0.10, 0.55], head: [0, -0.05, 0.18], jaw: [0, -0.10, 0.10], ears: [0.22, 0.20, 0.02], tail: [0, 0.14, -0.74], links: [[0, -0.16, -0.05]] }), { b, body, neck, head, jaw } = k;
  const f = (h: V3, l = 0.045, o: Partial<Skin> = {}) => coat(h, l, c.fur, c.tip, { density: 150, clump: 0.75, comb: [0, -0.4, -0.7], ...o }), crest = (h: V3, l: number, comb: V3 = [0, 1.0, -0.8]) => coat(h, l, c.crest, c.crestTip, { density: 110, clump: 1, comb }), skin = (h: V3, m = 1): Skin => made('clay', h, c.hide[0] * m, c.hide[1] * m, c.hide[2] * m, { rough: 0.55, wool: 1.4 }), tusk = (h: V3): Skin => bare(h, [0.76, 0.68, 0.50], { rough: 0.3 });
  b.put(body, 0, 0.060, 0.260, f([0.425, 0.400, 0.400], 0.060, { round: 0.20 })).put(body, 0, 0.000, -0.380, f([0.365, 0.330, 0.360], 0.050, { round: 0.17 })).put(body, 0, -0.300, -0.020, skin([0.290, 0.070, 0.560], 0.8));
  b.put(body, 0, 0.470, 0.200, crest([0.070, 0.030, 0.460], 0.300)).put(body, 0, 0.340, -0.480, crest([0.050, 0.030, 0.260], 0.190)).add(both((s) => ({ bone: body, at: [s * 0.340, 0.300, 0.360], tilt: [0, 0, s * -0.5], skin: crest([0.090, 0.030, 0.220], 0.150, [s * 0.5, -0.3, -1.0]) })));
  b.put(neck, 0, 0.060, 0.060, f([0.290, 0.270, 0.180], 0.060, { round: 0.12 })).put(neck, 0, 0.345, 0.020, crest([0.060, 0.030, 0.170], 0.300, [0, 1.1, -0.4]));
  // a wedge of a head, and what it digs with
  b.put(head, 0, 0.060, 0.130, f([0.215, 0.190, 0.210], 0.030, { round: 0.08 })).put(head, 0, -0.010, 0.410, skin([0.140, 0.125, 0.180])).put(head, 0, 0.115, 0.390, f([0.120, 0.034, 0.170], 0.020)).put(head, 0, 0.000, 0.605, skin([0.155, 0.120, 0.034], 1.15)).add(both((s) => ({ bone: head, at: [s * 0.060, 0.010, 0.640], skin: bare([0.024, 0.040, 0.006], BLACK, { rough: 0.6 }) }))).add(both((s) => ({ bone: head, at: [s * 0.150, 0.185, 0.330], tilt: [0.2, 0, s * -0.3], skin: f([0.060, 0.036, 0.070], 0.030) })));
  b.add(both((s) => c.grave ? { bone: head, at: [s * 0.196, 0.120, 0.260], skin: bare([0.020, 0.042, 0.048], [0.02, 0.012, 0.010], { rough: 0.9 }) } : { bone: head, at: [s * 0.226, 0.128, 0.262], skin: eye(0.036) })).add(both((s) => ({ bone: head, at: [s * (c.grave ? 0.216 : 0.260), 0.122, 0.272], skin: glow([0.008, 0.016, 0.018], c.eyes, c.grave ? 6 : 3), tag: c.grave ? 'glow' : 'mad' })));
  b.add(both((s) => ({ bone: head, at: [s * 0.175, -0.080, 0.480], tilt: [0, 0, s * -0.55], skin: tusk([0.030, 0.090, 0.034]) }))).add(both((s) => ({ bone: head, at: [s * 0.232, 0.040, 0.500], tilt: [0.25, 0, s * 0.10], skin: tusk([0.024, 0.085, 0.028]) }))).add(both((s) => ({ bone: head, at: [s * 0.218, 0.140, 0.515], tilt: [0.3, 0, s * 0.45], skin: tusk([0.015, 0.050, 0.018]) })));
  b.put(jaw, 0, -0.050, 0.200, skin([0.115, 0.050, 0.260], 0.85)).put(jaw, 0, 0.004, 0.210, bare([0.090, 0.008, 0.220], [0.26, 0.06, 0.06], { rough: 0.4 })).add(both((s) => ({ bone: jaw, at: [s * 0.098, 0.050, 0.380], tilt: [0, 0, s * -0.4], skin: tusk([0.018, 0.060, 0.020]) }))).put(jaw, 0, -0.100, 0.150, crest([0.050, 0.012, 0.120], 0.130, [0, -1.2, 0]));
  k.ears.forEach((e, i) => { const s = i ? -1 : 1; b.put(e, s * 0.080, 0.050, 0, f([0.100, 0.070, 0.026], 0.030)).put(e, s * 0.080, 0.040, 0.024, skin([0.070, 0.045, 0.006], 0.8)); if (!i || !c.grave) b.put(e, s * 0.170, 0.075, 0, crest([0.020, 0.040, 0.014], 0.080, [s, 0.6, 0])); });
  k.legs.forEach(([l, q], i) => b.put(l, 0, -0.110, 0, f([0.105, 0.190, i > 1 ? 0.150 : 0.120], 0.040)).put(q, 0, -0.110, 0, f([0.070, 0.130, 0.076], 0.022, { density: 220 })).put(q, 0, -0.255, 0.016, bare([0.082, 0.052, 0.090], [0.045, 0.036, 0.034], { rough: 0.45 })).put(q, 0, -0.255, 0.092, bare([0.012, 0.050, 0.022], BLACK, { rough: 0.8 })));
  b.put(k.tail[0]!, 0, -0.080, 0, skin([0.022, 0.100, 0.022])).put(k.tail[1]!, 0, -0.060, 0, crest([0.018, 0.040, 0.018], 0.120, [0, -1.2, 0]));
  if (c.grave) { const bone = (h: V3): Skin => bare(h, [0.60, 0.54, 0.42], { rough: 0.6 }), hole = (h: V3): Skin => bare(h, [0.075, 0.026, 0.024], { rough: 0.8 }); b.put(body, 0.412, 0.020, 0.200, hole([0.022, 0.200, 0.210])); for (let i = 0; i < 4; i++) b.put(body, 0.436, 0.030, 0.050 + i * 0.100, bone([0.014, 0.190, 0.020]), [0.1, 0, 0]); b.put(body, -0.352, 0.060, -0.420, hole([0.022, 0.140, 0.150])).put(body, -0.372, 0.080, -0.420, bone([0.014, 0.026, 0.130])).put(head, 0.150, 0.000, 0.400, bone([0.022, 0.090, 0.130])); }
  return { ...b, knot: { bone: neck, at: [0, 0.02, 0.02] }, pose: (m, set) => {
    const [s, , busy] = stalk(m, k, set, { rate: 3.6, reach: 0.80, bob: 0.05 }), v = m.strike, toss = v > 0 ? (v < 0.4 ? Math.sin((v / 0.4) * 1.57) * 0.45 : 0.45 - Math.sin(Math.min(1, (v - 0.4) / 0.3) * 1.57) * 1.35 * (v < 0.7 ? 1 : (1 - v) / 0.3)) : 0;
    set(neck, 0.10 + m.graze * 0.55 + 0.20 * m.ire + s * 0.04 * busy + toss, m.headYaw * 0.4, 0);
    set(head, m.headPitch * 0.7 + 0.10 + m.graze * 0.35 + toss * 0.7, m.headYaw * 0.6, 0.03 * s * busy);
    set(jaw, 0.05 + 0.25 * m.ire * Math.max(0, Math.sin(m.time * 2.7)) + (v > 0.4 ? 0.4 : 0) + m.graze * 0.12 * Math.max(0, Math.sin(m.time * 9)), 0, 0);
    k.ears.forEach((e, i) => set(e, 0, (i ? -1 : 1) * (0.2 + 0.5 * m.ire), (i ? 1 : -1) * (0.15 + 0.35 * m.ire) + twitch(m, i) * 0.25));
    set(k.tail[0]!, 0.25 + 0.3 * m.ire, 0, Math.sin(m.time * 4.1) * 0.35); set(k.tail[1]!, 0.1, 0, Math.sin(m.time * 4.1 - 0.8) * 0.4);
  } };
}

// ------------------------------------------------------------------ a heron that wades in magma

function emberHeron(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 1.14, 0), n0 = b.bone(body, 0, 0.12, 0.34), n1 = b.bone(n0, 0, 0.26, 0.06), head = b.bone(n1, 0, 0.25, -0.02), jaw = b.bone(head, 0, 0.02, 0.10), tail = b.bone(body, 0, 0.10, -0.42), wings = [1, -1].map((s) => b.bone(body, s * 0.300, 0.140, 0.12)), legs = [1, -1].map((s) => { const l = b.bone(root, s * 0.190, 1.00, -0.02), q = b.bone(l, 0, -0.42, 0); return [l, q, b.bone(q, 0, -0.48, 0)] as const; });
  const R: V3 = [0.070, 0.022, 0.020], T: V3 = [0.42, 0.095, 0.060], P: V3 = [0.96, 0.46, 0.14], S = (h: V3, k = 1): Skin => made('basalt', h, 0.12 * k, 0.085 * k, 0.075 * k, { wool: 1.8 }), f = (h: V3, l = 0.045, o: Partial<Skin> = {}) => coat(h, l, R, T, { density: 170, clump: 0.8, second: P, comb: [0, -0.4, -0.8], ...o }), ember = (h: V3, l: number, comb: V3) => coat(h, l, T, [1.0, 0.52, 0.12], { glow: 0.55, density: 140, clump: 1, comb });
  b.put(body, 0, 0, 0, f([0.300, 0.255, 0.420], 0.050, { round: 0.17, pattern: 1 })).put(body, 0, 0.030, 0.360, f([0.200, 0.190, 0.090], 0.060, { round: 0.07, pattern: 1 })).put(body, 0, -0.080, 0.420, ember([0.120, 0.060, 0.012], 0.240, [0, -1.2, 0.25]));
  wings.forEach((w, i) => { const s = i ? -1 : 1; b.put(w, s * 0.030, -0.110, -0.140, f([0.036, 0.170, 0.300], 0.035, { round: 0.03 })).put(w, s * 0.040, -0.200, -0.360, ember([0.020, 0.060, 0.090], 0.170, [0, -0.3, -1.2])).put(w, s * 0.052, -0.080, -0.020, S([0.016, 0.060, 0.090], 1.4)); });
  b.put(tail, 0, 0, -0.080, f([0.130, 0.036, 0.120], 0.080, { comb: [0, 0, -1.2] })).put(tail, 0, 0.010, -0.180, ember([0.110, 0.016, 0.020], 0.260, [0, -0.1, -1.4]));
  b.put(n0, 0, 0.120, 0.030, f([0.100, 0.170, 0.110], 0.040)).put(n1, 0, 0.110, 0.000, f([0.080, 0.160, 0.085], 0.032)).put(n0, 0, 0.080, 0.130, ember([0.050, 0.120, 0.010], 0.130, [0, -1.2, 0.2]));
  b.put(head, 0, 0.060, 0.030, f([0.092, 0.080, 0.125], 0.026, { round: 0.045 })).put(head, 0, 0.050, 0.290, S([0.040, 0.026, 0.180], 1.6)).put(head, 0, 0.068, 0.200, S([0.030, 0.020, 0.090], 1.9)).put(jaw, 0, -0.004, 0.170, S([0.032, 0.015, 0.170], 1.3)).put(jaw, 0, 0.012, 0.150, glow([0.022, 0.005, 0.130], [1.0, 0.35, 0.06], 2));
  b.add(both((s) => ({ bone: head, at: [s * 0.090, 0.078, 0.082], skin: bare([0.010, 0.030, 0.030], [0.95, 0.60, 0.12], { rough: 0.15, glow: 0.5 }) }))).add(both((s) => ({ bone: head, at: [s * 0.098, 0.078, 0.086], skin: bare([0.006, 0.015, 0.014], BLACK, { rough: 0.05 }) }))).put(head, 0, 0.140, -0.050, ember([0.030, 0.014, 0.070], 0.300, [0, 0.5, -1.3]));
  for (const [l, q, foot] of legs) b.put(l, 0, -0.130, 0, f([0.090, 0.190, 0.105], 0.045)).put(l, 0, -0.360, 0, S([0.044, 0.090, 0.048], 1.2)).put(q, 0, 0.000, 0, S([0.056, 0.050, 0.060], 1.5)).put(q, 0, -0.240, 0, S([0.036, 0.240, 0.040])).put(q, 0, -0.300, 0.042, glow([0.008, 0.120, 0.004], [1.0, 0.35, 0.05], 2.2)).put(foot, 0, -0.060, 0.040, S([0.048, 0.034, 0.060], 1.3)).add([-1, 0, 1].map((t) => ({ bone: foot, at: [t * 0.090, -0.076, 0.150] as V3, tilt: [0, t * 0.45, 0] as V3, skin: S([0.030, 0.022, 0.120], 1.1) }))).put(foot, 0, -0.080, 0.120, S([0.120, 0.010, 0.090], 0.8)).put(foot, 0, -0.076, -0.090, S([0.024, 0.020, 0.070]));
  saddle(b, body, 0.262, 0.305, -0.02, 0.86); girth(b, body, 0.15, -0.262, 0.30, 0.02);
  return { ...b, knot: { bone: n0, at: [0, 0.06, 0.03] }, pose: (m, set) => {
    const p = m.stride * 2.9, busy = Math.min(1, m.gait * 4), s = Math.sin(p), c = Math.cos(p), cold = m.graze, shiver = Math.sin(m.time * 44) * 0.014 * cold, a = busy * (0.36 + 0.26 * m.gait), bobs = Math.sin(p * 2) * busy;
    set(root, 0, 0, 0, 0, -0.13 * m.swell);
    set(body, 0.04 + 0.08 * m.gait, s * 0.04 * busy, s * 0.03 * busy, shiver, Math.abs(c) * 0.04 * busy + breath(m) * 1.5 - 0.10 * cold - 0.86 * m.sit);
    legs.forEach(([l, q, foot], i) => { const d = i ? -1 : 1, up = busy * Math.max(0, -d * c); set(l, d * s * a - 0.55 * up - 0.10 - 0.9 * m.sit, 0, 0); set(q, 0.22 + 1.05 * up + 1.7 * m.sit, 0, 0); set(foot, -0.12 - d * s * a - 0.40 * up - 0.8 * m.sit, 0, 0); });
    set(n0, -0.30 + 0.10 * bobs + 0.35 * cold + 0.30 * m.gait, m.headYaw * 0.3, shiver * 3); set(n1, 0.42 - 0.12 * bobs - 0.30 * m.gait + 0.2 * cold, m.headYaw * 0.3, 0);
    set(head, 0.02 + m.headPitch * 0.8 + 0.03 * bobs - 0.18 * cold, m.headYaw * 0.4, twitch(m, 1) * 0.1);
    set(jaw, 0.04 + 0.10 * cold * (0.5 + 0.5 * Math.sin(m.time * 60)) + 0.3 * Math.sin(m.strike * Math.PI), 0, 0);
    wings.forEach((w, i) => { const q = i ? -1 : 1; set(w, 0.05 + 0.1 * m.aloft, 0, q * (0.05 + 0.10 * m.gait * Math.max(0, s * q) + 1.1 * m.aloft * (0.6 + 0.4 * Math.sin(m.time * 14)) + 0.04 * Math.sin(m.time * 44) * cold)); });
    set(tail, 0.05 * Math.sin(m.time * 1.7) + 0.05 * bobs, 0.12 * Math.sin(m.time * 1.1 + m.seed * 5), 0);
  } };
}

// ------------------------------------------------------------------ a shell on a rock

function limpet(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), foot = b.bone(root, 0, 0.06, 0), shell = b.bone(root, 0, 0.14, 0), soft = b.bone(root, 0, 0.20, 0), ball = b.bone(soft, 0, 0.12, 0.05), feel = [0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * TAU + 0.52, f = b.bone(soft, Math.sin(a) * 0.30, 0.02, Math.cos(a) * 0.30); return [f, b.bone(f, 0, 0.13, 0), a] as const; });
  const S = (h: V3, k = 1, o: Partial<Skin> = {}) => made('slate', h, 0.42 * k, 0.34 * k, 0.46 * k, { wool: 1.6, rough: 0.6, ...o }), pearl = (h: V3): Skin => bare(h, [0.62, 0.50, 0.66], { rough: 0.18 }), flesh = (h: V3, k = 1): Skin => bare(h, [0.70 * k, 0.40 * k, 0.52 * k], { rough: 0.22, clear: 0.12 });
  b.put(foot, 0, 0, 0, S([0.440, 0.060, 0.440], 0.55)).put(foot, 0, 0.060, 0, flesh([0.360, 0.030, 0.360], 0.6));
  // rings that grow narrower, with ribs running up to the tip
  [[0.480, 0.105, 0.105], [0.420, 0.100, 0.285], [0.335, 0.090, 0.455], [0.235, 0.075, 0.600], [0.125, 0.055, 0.710]].forEach(([w, h, y], i) => b.put(shell, i * -0.012, y!, i * -0.016, S([w!, h!, w!], i % 2 ? 1.15 : 0.92, { round: w! * 0.30 }), [0, i * 0.10, 0]));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; b.put(shell, Math.sin(a) * 0.330, 0.340, Math.cos(a) * 0.330, S([0.040, 0.330, 0.034], i % 2 ? 1.35 : 0.75), [-0.62 * Math.cos(a), 0, 0.62 * Math.sin(a)]); }
  b.put(shell, 0, 0.012, 0, pearl([0.400, 0.016, 0.400])).add([0, 1, 2, 3, 4].map((i) => ({ bone: shell, at: [Math.sin(i * 1.4) * 0.43, 0.16 + (i % 3) * 0.10, Math.cos(i * 1.4) * 0.43] as V3, skin: made('plaster', [0.040, 0.034, 0.040], 0.62, 0.60, 0.54), tilt: [0.3, i, 0.2] as V3 })));
  b.put(shell, 0.20, 0.52, 0.16, mane([0.110, 0.014, 0.090], 0.075, [0.012, 0.050, 0.050], [0.09, 0.32, 0.28], [0, -0.7, 0.2]), [0.5, 0, -0.5]).put(shell, -0.02, 0.775, -0.06, bare([0.030, 0.012, 0.030], [0.30, 0.95, 0.95], { glow: 2 }));
  b.put(soft, 0, 0.060, 0, flesh([0.270, 0.110, 0.270], 0.9)).put(ball, 0, 0.050, 0.010, flesh([0.170, 0.125, 0.165])).put(ball, 0, 0.060, 0.150, bare([0.105, 0.080, 0.040], [0.90, 0.86, 0.80], { rough: 0.08 })).put(ball, 0, 0.060, 0.182, glow([0.052, 0.056, 0.014], [0.30, 0.95, 0.95], 2.4), undefined, 'glow').put(ball, 0, 0.060, 0.194, bare([0.018, 0.040, 0.006], BLACK, { rough: 0.05 })).put(ball, 0, 0.142, 0.130, flesh([0.120, 0.024, 0.055], 0.8), [0.3, 0, 0]);
  for (const [f, g] of feel) b.put(f, 0, 0.060, 0, flesh([0.026, 0.080, 0.026])).put(g, 0, 0.060, 0, flesh([0.018, 0.070, 0.018], 1.1)).put(g, 0, 0.135, 0, glow([0.022, 0.020, 0.022], [0.72, 0.50, 1.0], 3));
  return { ...b, pose: (m, set) => {
    const o = clamp(m.swell, 0, 1), t = m.time, v = m.strike > 0 ? Math.sin(m.strike * Math.PI) : 0;
    set(shell, -0.16 * o + 0.02 * Math.sin(t * 1.3) * o, 0.10 * Math.sin(t * 0.7) * o, 0.02 * Math.sin(t * 2.1) * o, 0, 0.42 * o + breath(m) * (1 - o) * 0.6, -0.06 * o);
    set(soft, 0, 0, 0, 0, -0.10 + 0.13 * o); set(ball, m.headPitch * o - 0.25 * v, m.headYaw + 0.25 * Math.sin(t * 0.9) * o, 0, 0, 0.05 * o - 0.04 * v, 0.05 * v);
    feel.forEach(([f, g, a], i) => { const out = 0.35 + 0.75 * o + 0.18 * Math.sin(t * 2.4 + i * 1.9) * o - 0.5 * v; set(f, ...to(Math.sin(a) * Math.sin(out), Math.cos(out), Math.cos(a) * Math.sin(out))); set(g, 0.3 * Math.sin(t * 2.4 + i * 1.9 - 0.8) * o + 0.3 * Math.cos(a), 0, 0.3 * Math.sin(a)); });
  } };
}

// ------------------------------------------------------------------ old wood that walks when nobody looks

function gnarl(): Body {
  const k = kin({ hip: 1.22, neck: 2.02, shoulder: [0.300, 0.72], arm: [0.56, 0.58], leg: [0.60, 0.62], stance: 0.17, jaw: [0, 0.10, 0.06] }), { b, body, head, jaw } = k;
  const W = (h: V3, m = 1, o: Partial<Skin> = {}) => made('birch_bark', h, 0.62 * m, 0.58 * m, 0.54 * m, { rough: 0.8, wool: 1.5, ...o }), D = (h: V3, m = 1) => made('oak_bark', h, 0.20 * m, 0.17 * m, 0.155 * m, { rough: 0.85, wool: 1.6 }), rings = (h: V3) => made('rings_light', h, 0.62, 0.50, 0.36), moss = (h: V3, l: number, comb: V3 = [0, -1.1, 0]) => mane(h, l, [0.050, 0.060, 0.050], [0.34, 0.38, 0.30], comb, { density: 130 }), E: V3 = [1.0, 0.46, 0.06];
  const twig = (bone: number, x: number, y: number, z: number, l: number, t: V3, m = 1) => b.put(bone, x, y, z, D([0.016 * m, l, 0.016 * m]), t).put(bone, x - Math.sin(t[2]) * l * 0.7 + 0.03, y + Math.cos(t[2]) * l * 0.5, z + Math.sin(t[0]) * l * 0.6, D([0.010 * m, l * 0.42, 0.010 * m]), [t[0] + 0.5, 0, t[2] - 0.8]);
  b.put(body, 0, 0.040, 0, D([0.200, 0.110, 0.130])).put(body, 0.020, 0.280, 0, W([0.165, 0.180, 0.120]), [0, 0, 0.06]).put(body, -0.010, 0.560, 0, W([0.225, 0.190, 0.140], 1.06), [0.05, 0, -0.05]).put(body, 0, 0.735, -0.010, D([0.310, 0.055, 0.115]), [0, 0, 0.05]);
  b.put(body, 0.060, 0.500, 0.128, bare([0.075, 0.115, 0.022], [0.03, 0.02, 0.016], { rough: 0.95 }), [0, 0, -0.12]).put(body, 0.060, 0.480, 0.140, glow([0.040, 0.060, 0.012], E, 4), [0, 0, -0.12], 'mad').put(body, -0.110, 0.300, 0.115, D([0.026, 0.260, 0.024]), [0.05, 0, 0.35]).put(body, 0.090, 0.260, -0.118, D([0.030, 0.300, 0.024]), [-0.04, 0, -0.30]);
  b.put(body, 0, 0.780, -0.020, moss([0.260, 0.020, 0.120], 0.260)).put(body, -0.130, 0.620, 0.142, moss([0.080, 0.012, 0.012], 0.210)); twig(body, 0.260, 0.860, -0.060, 0.170, [-0.3, 0, -0.45]); twig(body, -0.230, 0.900, -0.040, 0.210, [-0.25, 0, 0.35]);
  // a stump with a face that somebody might take for knots in the bark
  b.put(head, 0, 0.060, 0, D([0.090, 0.090, 0.085])).put(head, 0, 0.250, 0, W([0.170, 0.160, 0.150], 1.02)).put(head, 0, 0.425, -0.005, W([0.150, 0.036, 0.135], 0.92), [0.06, 0, 0.10]).put(head, 0, 0.462, -0.005, rings([0.120, 0.008, 0.105]), [0.06, 0, 0.10]).put(head, 0, 0.325, 0.142, D([0.150, 0.026, 0.026]), [0.2, 0, 0.05]);
  b.add(both((s) => ({ bone: head, at: [s * 0.078, 0.268 + (s > 0 ? 0.012 : 0), 0.142], tilt: [0, 0, s * 0.35], skin: bare([0.046, s > 0 ? 0.040 : 0.028, 0.016], [0.022, 0.015, 0.012], { rough: 0.95 }) }))).add(both((s) => ({ bone: head, at: [s * 0.078, 0.268 + (s > 0 ? 0.012 : 0), 0.154], tilt: [0, 0, s * 0.35], skin: glow([0.026, s > 0 ? 0.020 : 0.013, 0.010], E, 8), tag: 'mad' })));
  b.put(head, 0, 0.145, 0.138, bare([0.100, 0.040, 0.020], [0.022, 0.015, 0.012], { rough: 0.95 })).put(jaw, 0, -0.012, 0.050, W([0.130, 0.034, 0.100], 0.86)); for (let i = -2; i < 3; i++) b.put(head, i * 0.040, 0.172, 0.150, D([0.011, 0.026 + (i & 1) * 0.010, 0.010], 1.3), [0, 0, i * 0.06]).put(jaw, i * 0.040 + 0.015, 0.030, 0.140, D([0.010, 0.022, 0.010], 1.3));
  twig(head, 0.105, 0.560, -0.020, 0.190, [0.05, 0, -0.50]); twig(head, -0.095, 0.600, -0.030, 0.230, [-0.15, 0, 0.38], 1.1); twig(head, 0.010, 0.570, -0.080, 0.170, [-0.55, 0, -0.05]); b.put(head, -0.010, 0.455, -0.060, moss([0.090, 0.012, 0.060], 0.110, [0, -0.8, -0.5]));
  k.arms.forEach(([a, f], i) => { const s = i ? -1 : 1; b.put(a, 0, -0.020, 0, D([0.085, 0.080, 0.085], 1.1)).put(a, 0, -0.280, 0, W([0.050, 0.260, 0.054], 0.95), [0, 0, s * 0.04]).put(f, 0, 0, 0, D([0.062, 0.056, 0.062], 1.2)).put(f, 0, -0.260, 0, W([0.044, 0.250, 0.048]), [0.04, 0, 0]).put(f, 0, -0.530, 0, D([0.056, 0.060, 0.050])).add([-1, 0, 1].map((n) => ({ bone: f, at: [n * 0.042, -0.680, 0.030] as V3, tilt: [-0.30, 0, n * 0.16] as V3, skin: D([0.013, 0.125, 0.015]) }))); twig(f, s * 0.050, -0.180, -0.040, 0.120, [0.8, 0, -s * 0.8]); b.put(a, 0, -0.300, 0, moss([0.050, 0.030, 0.054], 0.170)); });
  k.legs.forEach(([l, q], i) => b.put(l, 0, -0.020, 0, D([0.090, 0.075, 0.095])).put(l, 0, -0.310, 0, W([0.062, 0.290, 0.070], 0.92), [0, 0, (i ? -1 : 1) * -0.03]).put(q, 0, 0, 0, D([0.076, 0.064, 0.080], 1.15)).put(q, 0, -0.300, 0, W([0.052, 0.290, 0.058])).put(q, 0, -0.580, 0.030, D([0.070, 0.036, 0.090])).add([-1, 0, 1].map((n) => ({ bone: q, at: [n * 0.066, -0.596, 0.140] as V3, tilt: [0.10, n * 0.35, 0] as V3, skin: D([0.020, 0.018, 0.090]) }))).put(q, 0.02, -0.592, -0.090, D([0.022, 0.020, 0.080]), [-0.1, 0.4, 0]));
  return { ...b, pose: (m, set) => {
    const [s, , busy] = walk(m, k, set, { rate: 2.5, swing: 0.60, bend: 0.85, arms: 0.30, bob: 0.07, lean: 0.20 }), v = lash(m.strike), creep = m.ire, jerk = Math.sign(s) * Math.abs(s) ** 0.5;
    set(k.body, 0.06 + 0.24 * creep * busy, jerk * 0.10 * busy, jerk * 0.06 * busy + 0.03, 0, Math.abs(Math.cos(m.stride * 2.5)) * 0.06 * busy - 0.02 - (k.hip - 0.12) * m.sit);
    look(m, k, set, 0.10 - jerk * 0.10 * busy, 0.02 - 0.12 * creep);
    set(jaw, 0.10 + 0.40 * creep + 0.2 * Math.max(0, v), 0, 0);
    k.arms.forEach(([a, f], i) => { const d = i ? -1 : 1, lead = i ? 1 : 0.7; set(a, -0.15 - 1.05 * creep * lead - 1.1 * Math.max(0, v) - 0.6 * Math.min(0, v) + d * jerk * 0.25 * busy, 0, d * (0.16 - 0.10 * creep)); set(f, -0.22 - 0.45 * creep, 0, d * 0.05); });
  } };
}

// ------------------------------------------------------------------ the one below

/** A mole as tall as a house door, that has never seen anything. Its nose is a star. */
function delver(): Body {
  const k = kin({ hip: 1.02, neck: 1.90, shoulder: [0.500, 0.68], arm: [0.52, 0.50], leg: [0.50, 0.50], stance: 0.26, jaw: [0, 0.02, 0.10] }), { b, body, head, jaw } = k, star: [number, number][] = [], back = b.bone(body, 0, 0.62, -0.16), nose = b.bone(head, 0, 0.110, 0.560);
  const R: V3 = [0.008, 0.013, 0.020], T: V3 = [0.062, 0.092, 0.120], L: V3 = [0.16, 0.95, 0.85], fur = (h: V3, l = 0.060, o: Partial<Skin> = {}) => coat(h, l, R, T, { density: 130, clump: 0.7, comb: [0, -0.9, 0], ...o }), skin = (h: V3, m = 1): Skin => made('clay', h, 0.46 * m, 0.25 * m, 0.27 * m, { rough: 0.45, wool: 1.2 }), claw = (h: V3): Skin => bare(h, [0.50, 0.44, 0.36], { rough: 0.35 });
  b.put(body, 0, 0.120, 0, fur([0.420, 0.240, 0.330], 0.075, { round: 0.18 })).put(body, 0, 0.520, 0.010, fur([0.500, 0.330, 0.370], 0.085, { round: 0.22 })).put(body, 0, 0.800, 0.030, fur([0.360, 0.130, 0.290], 0.080, { round: 0.10 })).put(back, 0, 0.040, 0, fur([0.390, 0.240, 0.240], 0.110, { round: 0.18 }));
  // moss that glimmers, and stones that have grown into its back
  for (const [x, y, z, s] of [[0.20, 0.250, -0.06, 0.10], [-0.24, 0.210, 0.02, 0.085], [0.02, 0.285, 0.05, 0.075], [-0.10, 0.130, -0.225, 0.090], [0.26, 0.020, -0.180, 0.070]] as const) b.put(back, x, y, z, made('slate', [s, s * 0.6, s * 0.8], 0.16, 0.17, 0.19), [x, z * 3, x * 2]).put(back, x, y + s * 0.62, z, coat([s * 0.7, 0.008, s * 0.6], 0.050, [0.02, 0.16, 0.15], L, { glow: 1.1, density: 160, clump: 0.8, comb: [0, 0.2, 0] }));
  for (let i = 0; i < 5; i++) b.put(body, (i - 2) * 0.115, 0.310 + Math.abs(i - 2) * 0.040, 0.378, coat([0.022, 0.090, 0.008], 0.030, [0.02, 0.16, 0.15], L, { glow: 0.9, density: 200, comb: [0, -0.8, 0] }), undefined, 'gleam');
  // no eyes, only a brow of fur; everything else is nose
  b.put(head, 0, 0.150, 0.020, fur([0.300, 0.225, 0.290], 0.065, { round: 0.14 })).put(head, 0, 0.120, 0.330, fur([0.180, 0.145, 0.150], 0.035, { round: 0.09, comb: [0, -0.2, -0.9] })).put(head, 0, 0.110, 0.490, skin([0.105, 0.085, 0.060])).put(head, 0, 0.330, 0.090, fur([0.200, 0.030, 0.200], 0.110)).add(both((s) => ({ bone: head, at: [s * 0.290, 0.170, -0.060], tilt: [0, s * 0.4, s * 0.2], skin: skin([0.024, 0.080, 0.070], 0.7) })));
  b.put(nose, 0, 0, 0.004, skin([0.070, 0.060, 0.030], 1.3)).add(both((s) => ({ bone: nose, at: [s * 0.026, 0, 0.036], skin: bare([0.013, 0.016, 0.006], BLACK) })));
  for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU, q = b.bone(nose, Math.sin(a) * 0.060, Math.cos(a) * 0.052, 0.010), e = b.bone(q, 0, 0.110, 0); star.push([q, e]); b.put(q, 0, 0.055, 0, skin([0.019, 0.062, 0.019], 1.45)).put(e, 0, 0.040, 0, skin([0.014, 0.046, 0.014], 1.7)).put(e, 0, 0.088, 0, glow([0.015, 0.013, 0.015], [1.0, 0.45, 0.60], 2.2)).put(e, 0, 0.088, 0, glow([0.021, 0.019, 0.021], L, 7), undefined, 'mad'); }
  b.put(jaw, 0, -0.040, 0.190, fur([0.150, 0.050, 0.200], 0.030)).put(jaw, 0, 0.010, 0.190, bare([0.125, 0.014, 0.180], [0.22, 0.05, 0.07], { rough: 0.35 })); for (const s of [1, -1]) for (let i = 0; i < 3; i++) b.put(jaw, s * 0.115, 0.045, 0.120 + i * 0.095, claw([0.014, 0.040 - i * 0.006, 0.014])).put(head, s * 0.110, 0.000, 0.150 + i * 0.100, claw([0.014, 0.042 - i * 0.004, 0.014]));
  // spades instead of hands
  k.arms.forEach(([a, f], i) => { const s = i ? -1 : 1; b.put(a, 0, -0.050, 0, fur([0.200, 0.190, 0.220], 0.080, { round: 0.10 })).put(a, 0, -0.300, 0, fur([0.155, 0.240, 0.170], 0.060)).put(f, 0, -0.180, 0.010, fur([0.165, 0.230, 0.180], 0.055)).put(f, 0, -0.440, 0.030, skin([0.210, 0.130, 0.090])).add([-2, -1, 0, 1, 2].map((n) => ({ bone: f, at: [n * 0.088, -0.640 - (2 - Math.abs(n)) * 0.030, 0.060] as V3, tilt: [-0.22, 0, n * 0.13] as V3, skin: claw([0.030, 0.140, 0.026]) }))).put(f, s * -0.02, -0.560, 0.045, skin([0.215, 0.030, 0.060], 0.85)); });
  k.legs.forEach(([l, q]) => b.put(l, 0, -0.180, 0, fur([0.190, 0.260, 0.220], 0.065, { round: 0.10 })).put(q, 0, -0.180, 0, fur([0.140, 0.220, 0.160], 0.050)).put(q, 0, -0.450, 0.080, skin([0.150, 0.050, 0.220], 0.8)).add([-1, 0, 1].map((n) => ({ bone: q, at: [n * 0.090, -0.460, 0.330] as V3, tilt: [0.2, 0, 0] as V3, skin: claw([0.024, 0.024, 0.075]) }))));
  return { ...b, pose: (m, set) => {
    const [s, c, busy] = walk(m, k, set, { rate: 2.7, swing: 0.55, bend: 0.7, arms: 0.55, bob: 0.08, lean: 0.12 }), v = lash(m.strike, 0.4), sniff = m.graze, dig = m.swell, t = m.time, roar = m.beg;
    set(k.root, 0, 0, 0, 0, -3.0 * dig); // comes out of the ground, and goes back there
    set(k.body, 0.30 + 0.06 * busy - 0.35 * roar - 0.25 * Math.max(0, v) + 0.35 * dig, s * 0.12 * busy, s * 0.06 * busy, Math.sin(t * 40) * 0.01 * roar, breath(m) * 4 + Math.abs(c) * 0.06 * busy - (k.hip - 0.2) * m.sit);
    set(back, Math.sin(t * 1.1 + m.seed * 5) * 0.03, 0, 0);
    look(m, k, set, Math.sin(t * 0.7 + m.seed * 4) * 0.10 * (1 - m.ire), -0.12 - 0.40 * roar + 0.15 * sniff);
    set(jaw, 0.06 + 0.60 * roar + 0.35 * Math.max(0, v) + 0.05 * Math.sin(t * 2), 0, 0);
    set(nose, 0, 0, Math.sin(t * 1.3) * 0.2);
    star.forEach(([q, e], i) => { const a = (i / 11) * TAU, open = 0.75 - 0.35 * roar + 0.30 * Math.sin(t * (sniff > 0.3 ? 19 : 3.2) + i * 1.7) * (0.35 + sniff * 0.65); set(q, ...to(Math.sin(a) * Math.cos(open), Math.cos(a) * Math.cos(open), Math.sin(open))); set(e, 0.35 * Math.sin(t * 5 + i * 2.1) * (0.4 + sniff), 0, 0); });
    k.arms.forEach(([a, f], i) => { const d = i ? -1 : 1; set(a, -0.42 - d * s * 0.34 * busy - 1.9 * Math.max(0, v) - 0.7 * Math.min(0, v) - 1.4 * dig * (0.6 + 0.4 * Math.sin(t * 13 + i * 3)) + 0.5 * roar, 0, d * (0.12 + 0.35 * roar)); set(f, -0.62 - 0.25 * Math.max(0, v) + 0.35 * roar, 0, 0); });
  } };
}
// ------------------------------------------------------------------ wind with a face

function dustDevil(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), rings = [0.10, 0.30, 0.54, 0.80, 1.04].map((y) => b.bone(root, 0, y, 0)), head = b.bone(root, 0, 1.36, 0), orbit = b.bone(head, 0, 0.02, 0), hands = [1, -1].map((s) => b.bone(root, s * 0.46, 1.02, 0.06));
  const S = (h: V3, k = 1) => made('sandstone', h, 0.62 * k, 0.44 * k, 0.26 * k, { wool: 1.6 }), sand = (h: V3, l: number, comb: V3, o: Partial<Skin> = {}) => coat(h, l, [0.36, 0.23, 0.11], [0.86, 0.66, 0.40], { density: 90, clump: 0.9, comb, ...o }), G: V3 = [0.25, 0.95, 0.85];
  rings.forEach((r, i) => {
    const w = [0.085, 0.135, 0.200, 0.275, 0.340][i]!, n = 5 + i;
    b.put(r, 0, 0, 0, bare([w * 0.86, 0.075, w * 0.86], [0.70, 0.52, 0.30], { clear: 0.78, rough: 0.6, round: w * 0.5 }));
    for (let q = 0; q < n; q++) { const a = (q / n) * TAU; b.put(r, Math.sin(a) * w, ((q * 3) % 4) * 0.022 - 0.03, Math.cos(a) * w, q % 3 ? sand([w * 0.34, 0.020, 0.020], 0.050, [1.2, 0.1, 0]) : S([0.036, 0.024, 0.026], 0.8 + (q % 2) * 0.4), [0, a, 0.12]); }
  });
  // a mask that floats on top
  b.put(head, 0, 0.180, 0, S([0.165, 0.165, 0.130])).put(head, 0, 0.365, -0.010, S([0.120, 0.040, 0.100], 0.9)).put(head, 0, 0.232, 0.132, S([0.150, 0.026, 0.026], 1.15), [0.2, 0, 0]).put(head, 0, 0.150, 0.140, S([0.026, 0.060, 0.020], 1.1)).add(both((s) => ({ bone: head, at: [s * 0.082, 0.178, 0.130], tilt: [0, 0, s * 0.38], skin: bare([0.052, 0.025, 0.012], [0.03, 0.022, 0.016], { rough: 0.9 }) }))).add(both((s) => ({ bone: head, at: [s * 0.080, 0.178, 0.139], tilt: [0, 0, s * 0.38], skin: glow([0.034, 0.012, 0.007], G, 6), tag: 'glow' }))).put(head, 0, 0.060, 0.128, bare([0.050, 0.020, 0.010], [0.03, 0.022, 0.016], { rough: 0.9 })).add(both((s) => ({ bone: head, at: [s * 0.170, 0.260, -0.010], tilt: [0, 0, s * -0.45], skin: S([0.026, 0.110, 0.044], 1.1) }))).add(both((s) => ({ bone: head, at: [s * 0.115, 0.100, 0.132], tilt: [0, 0, s * -0.2], skin: bare([0.030, 0.007, 0.006], G, { glow: 1.6 }) })));
  b.put(head, 0, 0.400, -0.030, sand([0.080, 0.010, 0.070], 0.170, [0.8, 0.7, 0], { density: 130 })).put(head, 0, 0.020, 0, bare([0.120, 0.050, 0.100], [0.70, 0.52, 0.30], { clear: 0.7, rough: 0.6 }));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.put(orbit, Math.sin(a) * 0.300, (i % 2) * 0.05, Math.cos(a) * 0.300, i % 2 ? S([0.030, 0.020, 0.024], 1.2) : sand([0.090, 0.014, 0.014], 0.045, [1.2, 0.1, 0]), [0, a, 0.1]); }
  hands.forEach((h, i) => { const s = i ? -1 : 1; b.put(h, 0, 0, 0, S([0.058, 0.062, 0.044], 1.05)).add([-1, 0, 1].map((n) => ({ bone: h, at: [n * 0.034, 0.090, 0.004] as V3, tilt: [0.1, 0, n * -0.12] as V3, skin: S([0.013, 0.042, 0.014], 0.9) }))).put(h, s * 0.030, -0.080, 0, bare([0.030, 0.034, 0.030], [0.70, 0.52, 0.30], { clear: 0.6 })).put(h, 0, 0.030, 0.090, glow([0.040, 0.040, 0.040], G, 2.5, { clear: 0.4 }), [0.5, 0.5, 0], 'mad'); });
  return { ...b, pose: (m, set) => {
    const t = m.time, w = m.seed * 9, fast = 6 + 8 * m.gait + 5 * m.graze, crouch = m.graze, v = m.strike > 0 ? Math.sin(m.strike * Math.PI) : 0, lean = m.gait * 0.34 - m.air * 0.5;
    rings.forEach((r, i) => set(r, 0, t * (fast - i * 0.7) + i * 1.3, 0, Math.sin(t * 2.9 + i * 0.9 + w) * 0.045 * (1 - i * 0.12), -crouch * 0.075 * i, Math.cos(t * 2.4 + i * 1.1 + w) * 0.045 + lean * 0.10 * i));
    set(head, m.headPitch + lean * 0.4 - 0.25 * v, m.headYaw, Math.sin(t * 1.9 + w) * 0.07, Math.sin(t * 2.9 + 4.5 + w) * 0.02, Math.sin(t * 2.2 + w) * 0.035 - crouch * 0.36, lean * 0.55);
    set(orbit, 0.12, -t * 3.1, 0);
    hands.forEach((h, i) => { const s = i ? -1 : 1; set(h, -0.3 - 0.9 * v - 0.4 * crouch, s * -0.3, s * (0.15 + 0.2 * Math.sin(t * 1.7 + i * 2)), s * -0.14 * v, Math.sin(t * 2.4 + i * 1.8) * 0.06 - crouch * 0.28 + 0.18 * v, lean * 0.45 + 0.34 * v + 0.05 * Math.cos(t * 2.1 + i)); });
  } };
}

const SETT: Brock = { kind: 'bow', fur: [0.085, 0.080, 0.076], tip: [0.40, 0.385, 0.370], pale: [0.90, 0.87, 0.80], dark: [0.060, 0.052, 0.050], cloth: [0.235, 0.110, 0.045], eyes: [1, 1, 1] };
const GRIEF: Bell = { sad: true, top: [0.36, 0.34, 0.37], tip: [0.72, 0.70, 0.73], under: [0.26, 0.24, 0.28], belly: [0.60, 0.57, 0.62], wool: 0.2 }, JOY: Bell = { sad: false, top: [0.20, 0.36, 0.50], tip: [0.56, 0.78, 0.94], under: [0.56, 0.50, 0.40], belly: [0.96, 0.92, 0.80], wool: 1 };
const bow = brock(SETT), blade = brock({ ...SETT, kind: 'blade', cloth: [0.105, 0.155, 0.135] });
export const DEEP_BODIES = {
  kindler: kindler(), dirge: balloon(GRIEF), lilt: balloon(JOY), brock: bow,
  brock_guard: brock({ ...SETT, kind: 'guard', fur: [0.030, 0.027, 0.028], tip: [0.170, 0.155, 0.150], cloth: [0.060, 0.050, 0.048] }),
  hollow_brock: brock({ ...SETT, kind: 'hollow', fur: [0.110, 0.120, 0.085], tip: [0.330, 0.350, 0.250], pale: [0.66, 0.68, 0.52], dark: [0.085, 0.090, 0.066], cloth: [0.130, 0.095, 0.060], eyes: [1.0, 0.45, 0.12] }),
  razorback: boar({ grave: false, fur: [0.120, 0.046, 0.026], tip: [0.46, 0.215, 0.115], crest: [0.030, 0.016, 0.014], crestTip: [0.72, 0.36, 0.13], hide: [0.52, 0.27, 0.23], eyes: [1.0, 0.45, 0.10] }),
  grave_boar: boar({ grave: true, fur: [0.135, 0.120, 0.095], tip: [0.42, 0.39, 0.32], crest: [0.05, 0.05, 0.045], crestTip: [0.55, 0.56, 0.48], hide: [0.50, 0.42, 0.36], eyes: [1.0, 0.30, 0.10] }),
  ember_heron: emberHeron(), limpet: limpet(), gnarl: gnarl(), delver: delver(), dust_devil: dustDevil(),
};
export const DEEP_LOOKS = { brock: [bow, blade] };
