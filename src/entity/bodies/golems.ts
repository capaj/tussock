import { clamp } from '../../core/math.ts';
import type { Skin } from '../../render/fur.ts';
import { BLACK, BRASS, Builder, bare, both, breath, coat, forged, tan, type Body, type V3 } from '../flesh.ts';
import { glow, kin, knit, look, made, mane, swing, walk } from './kin.ts';

/** Those that people have built, and a small one that has always lived on the meadows. */

const LEAF0: V3 = [0.020, 0.045, 0.012], LEAF1: V3 = [0.135, 0.245, 0.050];

// ------------------------------------------------------------------ iron

/** A giant of iron plates with a lantern for a head. `worn` 0..3: how many cracks it has. */
function ironGolem(worn: number): Body {
  const k = kin({ hip: 1.02, neck: 2.06, shoulder: [0.655, 0.880], arm: [0.56, 0.58], leg: [0.50, 0.50], stance: 0.265, jaw: [0, 0.100, 0.060] }), { b, body, head, jaw } = k, vine = b.bone(body, 0.300, 1.000, 0.335), ring = b.bone(head, 0, 0.560, 0);
  const I = (h: V3, m = 1, o: Partial<Skin> = {}): Skin => made('metal', h, 0.300 * m, 0.292 * m, 0.280 * m, { rough: 0.52, round: Math.min(...h) * 0.28, ...o }), R = (h: V3, m = 1): Skin => made('metal', h, 0.230 * m, 0.105 * m, 0.050 * m, { rough: 0.85 }), rivet = (bone: number, x: number, y: number, z: number, s: V3 = [0.017, 0.017, 0.010]) => b.put(bone, x, y, z, I(s, 1.5));
  const F: V3 = [1.0, 0.55, 0.16], leaves = (h: V3, l = 0.055, comb: V3 = [0, -0.9, 0.1]) => coat(h, l, LEAF0, LEAF1, { density: 120, clump: 1, comb, second: LEAF1 });
  // hips, a waist that gives a little, and a chest like a boiler
  b.put(body, 0, 0.040, 0, I([0.300, 0.120, 0.215], 0.82)).put(body, 0, 0.040, 0.218, I([0.130, 0.095, 0.014], 1.05)).add(both((s) => ({ bone: body, at: [s * 0.265, 0.045, 0], skin: I([0.070, 0.090, 0.150], 0.66) })));
  for (let i = 0; i < 3; i++) b.put(body, 0, 0.190 + i * 0.058, 0, i % 2 ? tan([0.225, 0.026, 0.160], 0.55) : I([0.250, 0.022, 0.182], 0.6));
  b.put(body, 0, 0.440, 0, I([0.375, 0.110, 0.250], 0.9)).put(body, 0, 0.760, -0.010, I([0.520, 0.250, 0.310], 1, { round: 0.06 })).put(body, 0, 1.030, -0.010, I([0.380, 0.045, 0.240], 0.8)).put(body, 0, 0.555, 0, I([0.440, 0.026, 0.278], 0.7));
  for (const s of [1, -1]) { b.put(body, s * 0.300, 0.780, 0.304, I([0.196, 0.200, 0.022], 1.12)).put(body, s * 0.300, 0.780, -0.324, I([0.196, 0.200, 0.022], 1.05)); for (const x of [0.135, 0.465]) for (const y of [0.615, 0.945]) rivet(body, s * x, y, 0.330); for (const x of [0.150, 0.300]) rivet(body, s * x, 0.440, 0.254); b.put(body, s * 0.455, 0.540, 0.300, R([0.012, 0.060, 0.004])).put(body, s * 0.180, 0.420, 0.2525, R([0.009, 0.060, 0.003], 0.9)); }
  // a fire behind bars where others have a heart
  b.put(body, 0, 0.760, 0.296, I([0.110, 0.180, 0.016], 0.7)).put(body, 0, 0.760, 0.310, glow([0.074, 0.140, 0.006], F, 1.9)).add([-1, 0, 1].map((i) => ({ bone: body, at: [i * 0.042, 0.760, 0.322] as V3, skin: I([0.009, 0.150, 0.010], 0.55) }))).put(body, 0, 0.920, 0.324, I([0.110, 0.016, 0.018], 0.9)).put(body, 0, 0.600, 0.324, I([0.110, 0.016, 0.018], 0.9)).put(body, 0, 0.700, 0.324, I([0.078, 0.009, 0.010], 0.55));
  // the head: a lantern as large as a bucket, with a face plate
  b.put(head, 0, -0.010, 0, I([0.110, 0.060, 0.110], 0.55)).put(head, 0, 0.060, 0, I([0.216, 0.026, 0.206], 0.85)).put(head, 0, 0.245, -0.012, glow([0.140, 0.150, 0.130], F, 1.25)).add([[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => ({ bone: head, at: [x! * 0.176, 0.240, z! * 0.164] as V3, skin: I([0.026, 0.170, 0.026], 0.9) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.180, 0.240, 0], skin: I([0.012, 0.160, 0.012], 0.7) }))).add(both((s) => ({ bone: head, at: [s * 0.182, 0.240, 0], skin: I([0.010, 0.012, 0.150], 0.7) }))).put(head, 0, 0.240, -0.166, I([0.012, 0.160, 0.012], 0.7)).put(head, 0, 0.240, -0.168, I([0.160, 0.012, 0.010], 0.7));
  b.put(head, 0, 0.424, 0, I([0.236, 0.022, 0.224], 0.85)).put(head, 0, 0.468, 0, I([0.164, 0.030, 0.156], 0.95)).put(head, 0, 0.514, 0, I([0.088, 0.022, 0.084], 0.8)).add(both((s) => ({ bone: ring, at: [s * 0.050, 0.010, 0], tilt: [0, 0, s * -0.2], skin: I([0.010, 0.040, 0.012], 0.8) }))).put(ring, 0, 0.052, 0, I([0.058, 0.011, 0.012], 0.8));
  b.put(head, 0, 0.268, 0.178, I([0.158, 0.118, 0.018], 1.08)).add(both((s) => ({ bone: head, at: [s * 0.076, 0.262, 0.194], skin: bare([0.050, 0.052, 0.006], [0.020, 0.014, 0.010], { rough: 0.7 }) }))).add(both((s) => ({ bone: head, at: [s * 0.076, 0.262, 0.200], skin: glow([worn > 2 && s > 0 ? 0.018 : 0.034, worn > 2 && s > 0 ? 0.010 : 0.036, 0.005], [1.0, 0.66, 0.24], 5), tag: 'glow' }))).put(head, 0, 0.340, 0.200, I([0.168, 0.026, 0.024], 0.75), [0.25, 0, 0]).put(head, 0, 0.236, 0.206, I([0.016, 0.070, 0.022], 1.2)).add(both((s) => ({ bone: head, at: [s * 0.142, 0.180, 0.198], skin: I([0.012, 0.012, 0.008], 1.5) })));
  b.put(jaw, 0, 0.020, 0.080, I([0.150, 0.042, 0.052], 0.95)).add([-2, -1, 0, 1, 2].map((i) => ({ bone: jaw, at: [i * 0.050, 0.026, 0.134] as V3, skin: bare([0.012, 0.022, 0.003], BLACK, { rough: 0.8 }) })));
  // arms that reach down to the knees
  k.arms.forEach(([a, f], i) => {
    const s = i ? -1 : 1, bent = worn > 2 && i === 1;
    b.put(a, 0, 0, 0, I([0.150, 0.150, 0.160], 0.6)).put(a, s * 0.030, 0.105, 0, I([0.205, 0.066, 0.246], 1.1), [0, 0, s * -0.12]);
    if (bent) b.put(a, s * 0.110, 0.010, 0.050, I([0.215, 0.034, 0.230], 0.9), [0.22, 0, s * -0.95]); else b.put(a, s * 0.056, 0.020, 0, I([0.216, 0.040, 0.262], 0.9), [0, 0, s * -0.16]);
    rivet(a, s * 0.100, 0.165, 0.110, [0.017, 0.012, 0.017]); rivet(a, s * 0.100, 0.165, -0.110, [0.017, 0.012, 0.017]);
    b.put(a, 0, -0.280, 0, I([0.104, 0.210, 0.114], 0.78)).put(a, 0, -0.220, 0, R([0.108, 0.020, 0.118], 0.8)).put(f, 0, 0, 0, I([0.128, 0.104, 0.134], 0.62)).put(f, 0, 0, 0, I([0.140, 0.040, 0.052], 1.05));
    b.put(f, 0, -0.310, 0, I([0.158, 0.205, 0.172])).put(f, 0, -0.130, 0, I([0.180, 0.036, 0.194], 0.82)).put(f, 0, -0.490, 0, I([0.182, 0.040, 0.196], 0.82)).put(f, 0, -0.310, 0.172, I([0.090, 0.130, 0.012], 1.15)).put(f, s * 0.160, -0.330, 0.050, R([0.004, 0.070, 0.014]));
    b.put(f, 0, -0.620, 0.004, I([0.148, 0.106, 0.156], 0.88)).add([-1, 0, 1].map((n) => ({ bone: f, at: [0.004 + n * 0.096, -0.750, 0.060] as V3, tilt: [-0.45, 0, 0] as V3, skin: I([0.042, 0.080, 0.050], 0.76) }))).add([-1, 0, 1].map((n) => ({ bone: f, at: [0.004 + n * 0.096, -0.824, 0.022] as V3, tilt: [0.35, 0, 0] as V3, skin: I([0.040, 0.050, 0.046], 0.9) }))).put(f, -s * 0.158, -0.640, 0.080, I([0.042, 0.092, 0.050], 0.8), [-0.3, 0, -s * 0.3]);
  });
  // legs like pillars
  for (const [l, q] of k.legs) b.put(l, 0, -0.220, 0, I([0.136, 0.235, 0.150], 0.76)).put(l, 0, -0.160, 0.150, I([0.096, 0.130, 0.014], 1)).put(q, 0, 0.020, 0.020, I([0.152, 0.086, 0.164], 1.05)).put(q, 0, -0.220, 0, I([0.170, 0.170, 0.184], 0.92)).put(q, 0, -0.080, 0, I([0.180, 0.026, 0.194], 0.7)).put(q, 0, -0.435, 0.050, I([0.192, 0.062, 0.268], 0.8)).put(q, 0, -0.420, 0.270, I([0.166, 0.050, 0.062], 1.05)).put(q, 0.172, -0.250, 0.040, R([0.004, 0.070, 0.012]));
  // what has grown over it in the years of standing guard
  b.put(k.arms[0]![0], 0.020, 0.176, -0.020, leaves([0.150, 0.012, 0.180], 0.060, [0.3, -0.3, 0.2])).put(k.arms[0]![0], 0.200, 0.080, 0.060, leaves([0.030, 0.090, 0.110], 0.070, [0.4, -1, 0])).put(body, 0.330, 1.080, -0.040, leaves([0.150, 0.012, 0.150], 0.050, [0, -0.4, 0.4])).put(body, 0.420, 0.900, -0.336, leaves([0.070, 0.200, 0.014], 0.060)).put(k.legs[1]![1], 0, -0.390, 0.060, leaves([0.196, 0.012, 0.200], 0.040, [0, 0.3, 0.3]));
  b.put(vine, 0, -0.100, 0.010, leaves([0.050, 0.110, 0.012], 0.060)).put(vine, 0.030, -0.260, 0.014, leaves([0.032, 0.080, 0.010], 0.055)).put(vine, 0.015, -0.380, 0.016, leaves([0.020, 0.060, 0.008], 0.050));
  for (const [bone, x, y, z, c] of [[vine, -0.026, -0.080, 0.062, 0], [vine, 0.050, -0.215, 0.060, 1], [k.arms[0]![0], 0.110, 0.225, 0.080, 1], [k.arms[0]![0], -0.050, 0.225, -0.040, 0]] as const) { const p: V3 = c ? [0.86, 0.82, 0.72] : [0.72, 0.13, 0.09]; b.put(bone, x, y, z, bare([0.030, 0.030, 0.007], p), [bone === vine ? 0 : -1.2, 0, 0.785]).put(bone, x, y + (bone === vine ? 0 : 0.007), z + (bone === vine ? 0.008 : 0.003), bare([0.011, 0.011, 0.007], [0.80, 0.52, 0.08]), [bone === vine ? 0 : -1.2, 0, 0]); }
  // cracks, wide enough in the end for the fire to shine through
  const seam = (bone: number, at: V3, line: [number, number][], w: number, hot: number, back = false) => line.slice(1).forEach(([x, y], i) => { const [u, v] = line[i]!, dx = x - u, dy = y - v, l = Math.hypot(dx, dy) / 2 + w * 0.6, t: V3 = [0, 0, -Math.atan2(dx, dy)], z = at[2] * (back ? -1 : 1), c: V3 = [at[0] + (u + x) / 2, at[1] + (v + y) / 2, z]; b.put(bone, ...c, bare([w, l, 0.004], [0.012, 0.010, 0.010], { rough: 0.95 }), t); if (hot) b.put(bone, c[0], c[1], z + (back ? -0.003 : 0.003), glow([w * 0.45, l * 0.92, 0.003], F, hot), t); });
  if (worn > 0) { seam(body, [0.330, 0.780, 0.3245], [[-0.150, 0.170], [-0.060, 0.070], [-0.090, 0.010], [0.040, -0.080], [0.020, -0.190]], 0.011, worn > 1 ? 1.4 : 0); seam(k.arms[1]![1], [0, -0.310, 0.1825], [[0.060, 0.120], [-0.020, 0.030], [0.030, -0.040], [-0.050, -0.120]], 0.009, 0); }
  if (worn > 1) { seam(body, [-0.300, 0.780, 0.3245], [[0.160, 0.130], [0.050, 0.090], [0.070, 0.000], [-0.080, -0.060], [-0.060, -0.170], [-0.170, -0.195]], 0.013, 1.6); seam(head, [0.060, 0.330, 0.1945], [[0.080, 0.056], [0.040, 0.010], [0.062, -0.030], [0.044, -0.150]], 0.007, 1.6); seam(k.legs[0]![1], [0, -0.220, 0.1825], [[-0.090, 0.130], [0.020, 0.060], [-0.020, -0.040], [0.080, -0.130]], 0.010, 0); seam(body, [0.200, 0.780, 0.3435], [[-0.100, 0.170], [0.030, 0.040], [-0.040, -0.060], [0.070, -0.180]], 0.012, 1.4, true); }
  if (worn > 2) { seam(body, [0.050, 0.440, 0.2505], [[-0.300, 0.080], [-0.160, 0.010], [-0.080, 0.050], [0.060, -0.050], [0.150, 0.030], [0.270, -0.070]], 0.017, 2.4); b.put(body, -0.390, 0.655, 0.322, bare([0.070, 0.066, 0.008], [0.014, 0.010, 0.010], { rough: 0.95 }), [0, 0, 0.35]).put(body, -0.392, 0.650, 0.328, glow([0.046, 0.040, 0.004], F, 2.4), [0, 0, 0.35]); seam(k.arms[0]![1], [0, -0.310, 0.1825], [[-0.050, 0.130], [0.040, 0.050], [-0.010, -0.010], [0.060, -0.120]], 0.012, 1.8); }
  // a flower for whoever is small and kind
  b.put(k.arms[1]![1], -0.020, -0.780, 0.150, made('moss', [0.009, 0.150, 0.009], 0.10, 0.22, 0.05), [1.45, 0, 0.1], 'held').put(k.arms[1]![1], -0.034, -0.768, 0.310, bare([0.062, 0.062, 0.012], [0.78, 0.10, 0.07]), [0, 0, 0.785], 'held').put(k.arms[1]![1], -0.034, -0.768, 0.312, bare([0.062, 0.062, 0.012], [0.86, 0.14, 0.09]), undefined, 'held').put(k.arms[1]![1], -0.034, -0.768, 0.326, bare([0.020, 0.020, 0.008], [0.05, 0.04, 0.03]), undefined, 'held');
  return { ...b, knot: { bone: head, at: [0, 0.02, 0] }, pose: (m, set) => {
    const [s, c, busy] = walk(m, k, set, { rate: 3.5, swing: 0.46, bend: 0.62, arms: 0.55, bob: 0.05 }), v = m.strike, t = m.time, kind = m.held ? 1 : 0, sag = worn > 2 ? 0.10 : 0;
    // a blow goes from below to above, and lifts whoever is in its way off the ground
    const up = v <= 0 ? 0 : v < 0.22 ? -0.32 * Math.sin((v / 0.22) * 1.57) : v < 0.52 ? -0.32 + 1.32 * Math.sin(((v - 0.22) / 0.30) * 1.57) : 1 - Math.sin(((v - 0.52) / 0.48) * 1.57), low = kind * (1 - busy);
    set(k.body, 0.07 * busy + sag + 0.10 * m.ire - 0.16 * Math.max(0, up) + 0.20 * low, s * 0.10 * busy, s * 0.065 * busy, 0, (Math.abs(c) * 0.055 - 0.027) * busy + breath(m) - 0.10 * low);
    look(m, k, set, Math.sin(t * 0.5 + m.seed * 6) * 0.03 + sag * 0.8, -0.05 - sag + 0.10 * low);
    set(jaw, 0.04 + 0.30 * m.ire * Math.max(0, Math.sin(t * 5)) + 0.35 * Math.max(0, up), 0, 0);
    set(ring, 0.25 * Math.sin(t * 1.9 + m.seed * 4) * (0.2 + busy), 0, s * 0.18 * busy);
    k.arms.forEach(([a, f], i) => {
      const d = i ? -1 : 1, give = i ? kind : 0;
      set(a, (-d * s * 0.34 * busy) * (1 - m.ire * 0.4) - 0.42 * m.ire - 2.35 * up - 0.95 * give, 0, d * (0.10 + 0.10 * m.ire + 0.12 * Math.max(0, up)));
      set(f, -0.16 - 0.30 * busy * Math.max(0, d * s) - 0.55 * m.ire * (1 - Math.max(0, up)) - 0.30 * give + (worn > 2 && i ? 0.08 * Math.sin(t * 7) : 0), 0, 0);
    });
    set(vine, 0.06 * Math.sin(t * 1.4 + m.seed * 9) - 0.10 * busy * c, 0, 0.05 * Math.sin(t * 1.1) - s * 0.16 * busy);
  } };
}

// ------------------------------------------------------------------ snow

/** Three balls of snow. What sits on top is what it was made with: a flower pot, or a pumpkin with a face. */
function snowman(gourd: boolean): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), base = b.bone(root, 0, 0.330, 0), mid = b.bone(base, 0, 0.490, 0), head = b.bone(mid, 0, 0.395, 0), tail = b.bone(head, 0.130, -0.150, 0.225), arms = [1, -1].map((s) => { const a = b.bone(mid, s * 0.250, 0.110, 0.010); return [a, b.bone(a, 0, -0.260, 0)] as const; });
  const S = (h: V3, m = 1, o: Partial<Skin> = {}): Skin => made('snow', h, 0.80 * m, 0.85 * m, 0.93 * m, { rough: 0.85, wool: 1.4, ...o }), coal = (h: V3): Skin => made('stone', h, 0.030, 0.028, 0.030, { rough: 0.45 }), twig = (h: V3, m = 1): Skin => made('oak_bark', h, 0.17 * m, 0.10 * m, 0.055 * m, { rough: 0.8 }), P0: V3 = [0.62, 0.70, 0.84], P1: V3 = [0.93, 0.96, 1.0], powder = (h: V3, l = 0.020) => coat(h, l, P0, P1, { density: 300, clump: 0.3, comb: [0, 0.2, 0] });
  // three balls that somebody has rolled, one on top of the other
  b.put(base, 0, 0, 0, S([0.365, 0.330, 0.365], 1, { round: 0.20 })).put(base, 0, -0.235, 0, S([0.330, 0.080, 0.330], 0.92, { round: 0.06 })).put(base, 0, 0.290, 0, powder([0.230, 0.030, 0.230], 0.024));
  b.put(mid, 0, 0, 0, S([0.290, 0.250, 0.285], 1.02, { round: 0.16 })).put(mid, 0, 0.210, 0, powder([0.190, 0.026, 0.185], 0.022));
  b.put(head, 0, 0.010, 0, S([0.228, 0.198, 0.218], 1.04, { round: 0.12 })).put(head, 0, 0.190, 0, coat([0.110, 0.012, 0.100], 0.070, [0.30, 0.20, 0.06], [0.80, 0.62, 0.26], { density: 130, clump: 0.95, comb: [0.2, 0.7, 0.1] }));
  // a face of coal, and a carrot
  b.add(both((s) => ({ bone: head, at: [s * 0.086, 0.052, 0.213], tilt: [0, 0, s * 0.15], skin: coal([0.030, 0.034, 0.020]) }))).add(both((s) => ({ bone: head, at: [s * 0.086 - 0.008, 0.066, 0.232], skin: bare([0.007, 0.007, 0.003], [0.9, 0.92, 0.95], { rough: 0.2 }) }))).add(both((s) => ({ bone: head, at: [s * 0.092, 0.120, 0.212], tilt: [0, 0, s * -0.20], skin: twig([0.040, 0.009, 0.010]) })));
  b.add([-2, -1, 0, 1, 2].map((i) => ({ bone: head, at: [i * 0.038, -0.098 + i * i * 0.010, 0.212 - Math.abs(i) * 0.004] as V3, tilt: [0, 0, i * 0.3] as V3, skin: coal([0.014, 0.013, 0.012]) }))).put(head, 0.004, -0.004, 0.244, made('ochre', [0.027, 0.027, 0.046], 0.72, 0.24, 0.03), [0.06, 0, 0]).put(head, 0.008, 0.000, 0.318, made('ochre', [0.020, 0.020, 0.040], 0.78, 0.28, 0.04), [-0.05, 0.08, 0]).put(head, 0.016, 0.006, 0.380, made('ochre', [0.011, 0.011, 0.032], 0.84, 0.34, 0.05), [-0.10, 0.12, 0]);
  for (const y of [0.110, 0.000, -0.115]) b.put(mid, 0.004, y, 0.282 - Math.abs(y) * 0.10, coal([0.024, 0.024, 0.016]), [y * -0.5, 0, y * 4]);
  // a scarf with fringes
  const wool = (h: V3, m = 1): Skin => knit(h, 0.36 * m, 0.060 * m, 0.045 * m);
  b.put(head, 0, -0.158, 0.004, wool([0.252, 0.046, 0.248])).put(head, 0, -0.106, 0.004, wool([0.236, 0.018, 0.232], 0.75)).put(head, 0.130, -0.150, 0.244, wool([0.056, 0.050, 0.030], 0.9)).put(tail, 0.010, -0.150, 0.045, wool([0.052, 0.140, 0.013])).put(tail, 0.010, -0.080, 0.045, knit([0.054, 0.016, 0.015], 0.70, 0.62, 0.48)).put(tail, 0.010, -0.230, 0.045, knit([0.054, 0.016, 0.015], 0.70, 0.62, 0.48)).put(tail, 0.010, -0.294, 0.045, mane([0.050, 0.006, 0.011], 0.060, [0.20, 0.03, 0.02], [0.50, 0.10, 0.07], [0, -1.3, 0]));
  // twigs for arms, with twigs for fingers and a mitten on one of them
  arms.forEach(([a, f], i) => {
    const s = i ? -1 : 1;
    b.put(a, 0, -0.120, 0, twig([0.019, 0.145, 0.019])).put(a, s * 0.030, -0.170, 0.010, twig([0.008, 0.050, 0.008], 1.2), [0, 0, s * 0.7]).put(f, 0, -0.105, 0, twig([0.015, 0.115, 0.015]));
    if (i) b.put(f, 0, -0.240, 0.004, wool([0.050, 0.054, 0.032])).put(f, 0, -0.180, 0.002, knit([0.046, 0.016, 0.034], 0.70, 0.62, 0.48)).put(f, 0.048, -0.224, 0.012, wool([0.017, 0.032, 0.020], 0.9), [0, 0, 0.5]).put(f, 0, -0.330, 0.020, powder([0.064, 0.064, 0.064], 0.010), undefined, 'nock');
    else b.add([-1, 0, 1].map((n) => ({ bone: f, at: [n * 0.034, -0.246, 0] as V3, tilt: [0, 0, n * 0.5] as V3, skin: twig([0.008, 0.050, 0.008], 1.1) })));
  });
  if (gourd) {
    // a pumpkin over its head, in ribs all around, with the same face as one that stands on the ground
    const rind = (h: V3, m = 1): Skin => made('plaster', h, 0.80 * m, 0.285 * m, 0.045 * m, { rough: 0.55, round: Math.min(...h) * 0.85 }), hole = (h: V3): Skin => bare(h, [0.035, 0.012, 0.004], { rough: 0.9, round: 0.002 }), Y = 0.080;
    b.put(head, 0, Y, 0, rind([0.262, 0.222, 0.256], 0.80), undefined, 'crop');
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, wide = 0.232 + 0.012 * Math.cos(a * 4); b.put(head, Math.sin(a) * wide, Y, Math.cos(a) * wide, rind([0.066, 0.228, 0.052], i & 1 ? 0.96 : 1.04), [0, a, 0], 'crop'); }
    for (const [x, z] of [[0.090, 0.090], [-0.090, 0.090], [0.090, -0.090], [-0.090, -0.090]] as const) b.put(head, x, Y + 0.196, z, rind([0.092, 0.040, 0.092], 0.95), undefined, 'crop');
    b.put(head, 0.006, Y + 0.262, 0, made('pine_bark', [0.028, 0.058, 0.028], 0.20, 0.24, 0.07, { rough: 0.8 }), [0.10, 0.4, -0.22], 'crop');
    for (const s of [1, -1]) b.put(head, s * 0.098, Y + 0.056, 0.282, hole([0.050, 0.016, 0.012]), undefined, 'crop').put(head, s * 0.098, Y + 0.086, 0.281, hole([0.026, 0.018, 0.012]), undefined, 'crop');
    b.put(head, 0, Y - 0.004, 0.290, hole([0.020, 0.018, 0.010]), undefined, 'crop').put(head, 0, Y - 0.084, 0.284, hole([0.128, 0.022, 0.014]), undefined, 'crop');
    for (const s of [1, -1]) b.put(head, s * 0.124, Y - 0.056, 0.270, hole([0.022, 0.026, 0.014]), undefined, 'crop').put(head, s * 0.052, Y - 0.072, 0.292, rind([0.018, 0.014, 0.010], 1), undefined, 'crop');
    b.put(head, 0, Y - 0.098, 0.292, rind([0.018, 0.012, 0.010], 1), undefined, 'crop');
  } else {
    // the pot that everything began with, upside down, with a sprig of berries
    const pot = (h: V3, m = 1): Skin => made('clay', h, 0.42 * m, 0.175 * m, 0.090 * m, { rough: 0.75 });
    b.put(head, 0.008, 0.196, -0.010, pot([0.236, 0.036, 0.232], 1.1), [0, 0, -0.07], 'crop').put(head, 0.018, 0.306, -0.010, pot([0.196, 0.084, 0.192]), [0, 0, -0.07], 'crop').put(head, 0.027, 0.400, -0.010, pot([0.168, 0.018, 0.164], 0.85), [0, 0, -0.07], 'crop').put(head, 0.028, 0.418, -0.010, bare([0.030, 0.003, 0.030], [0.05, 0.02, 0.01]), [0, 0, -0.07], 'crop').put(head, 0.030, 0.412, -0.060, powder([0.110, 0.014, 0.080], 0.022), [0, 0, -0.07], 'crop');
    for (const [x, z, t] of [[-0.130, 0.216, 0.7], [-0.076, 0.224, -0.6]] as const) b.put(head, x, 0.262, z, made('moss', [0.040, 0.017, 0.007], 0.09, 0.19, 0.045), [0, 0, t], 'crop'); for (const [x, y] of [[-0.112, 0.246], [-0.088, 0.262], [-0.102, 0.276]] as const) b.put(head, x, y, 0.232, bare([0.013, 0.013, 0.013], [0.62, 0.045, 0.035], { rough: 0.2 }), undefined, 'crop');
  }
  return { ...b, knot: { bone: head, at: [0, -0.20, 0] }, pose: (m, set) => {
    // it hops along on its lowest ball, and the rest of it follows a moment later
    const p = m.stride * 2.9, busy = Math.min(1, m.gait * 4), hop = Math.abs(Math.sin(p)), late = Math.abs(Math.sin(p - 0.55)), s = Math.sin(p - 0.3), t = m.time, v = m.strike, melt = m.swell, sway = Math.sin(t * 1.5 + m.seed * 7) * 0.02 * (1 - busy);
    set(base, 0.10 * busy * (hop - 0.4), s * 0.16 * busy, s * 0.10 * busy, 0, 0.130 * hop * busy - 0.10 * melt);
    set(mid, -0.10 * busy * (late - 0.5) + 0.03 * Math.sin(t * 1.1), 0, -s * 0.13 * busy + sway, 0, -0.050 * busy * (hop - late) - 0.08 * melt - 0.016 * busy);
    const throws = v <= 0 ? 0 : v < 0.5 ? Math.sin((v / 0.5) * 1.57) : Math.max(-0.45, 1 - ((v - 0.5) / 0.18) * 1.45) * (1 - Math.max(0, (v - 0.72) / 0.28));
    set(head, m.headPitch * 0.8 + 0.10 * busy * (late - 0.5) + breath(m), m.headYaw * 0.9 - 0.25 * throws, s * 0.07 * busy - sway * 2 + 0.05 * Math.sin(t * 0.7 + m.seed * 3), 0, -0.030 * busy * (hop - late) - 0.03 * melt);
    set(tail, -0.10 - 0.35 * busy * (1 - late) + 0.05 * Math.sin(t * 2.3), 0, 0.08 * Math.sin(t * 1.7) + s * 0.25 * busy);
    arms.forEach(([a, f], i) => {
      const d = i ? -1 : 1, wave = 0.10 * Math.sin(t * 1.9 + i * 2 + m.seed * 5), up = i ? Math.max(0, throws) : 0, out = i ? Math.min(0, throws) : 0, flap = busy * (0.35 * hop - 0.10);
      set(a, -d * s * 0.30 * busy - 0.25 * m.ire + 2.75 * up + 2.7 * out, 0, d * (0.92 + wave + flap + 0.35 * m.ire) * (1 - 0.55 * Math.abs(i ? throws : 0)));
      set(f, -0.20 - 0.5 * m.ire * (i ? 0.4 : 1) - 1.1 * up, 0, d * (0.35 + wave));
    });
  } };
}

// ------------------------------------------------------------------ copper

/** Bright copper, and what the air makes of it. */
const AGES: V3[] = [[2.35, 0.95, 0.47], [1.55, 0.86, 0.56], [0.92, 1.10, 0.80], [0.52, 1.28, 1.02]];
/** A small porter with a boiler for a belly and a seedling on its head. `age` 0..3: how green it has become. */
function porter(age: number): Body {
  const k = kin({ hip: 0.270, neck: 0.625, shoulder: [0.205, 0.275], arm: [0.150, 0.150], leg: [0.125, 0.140], stance: 0.092, jaw: [0, 0.050, 0.120] }), { b, body, head, jaw } = k, pot = b.bone(head, 0, 0.226, -0.010), sprig = b.bone(pot, 0, 0.130, 0), hand = b.bone(body, 0.040, 0.168, 0.168);
  const base = AGES[age]!, C = (h: V3, m = 1): Skin => forged(h, [base[0] * m, base[1] * m, base[2] * m]), bright = (h: V3): Skin => forged(h, age > 2 ? [0.80, 1.35, 1.05] : BRASS), wood = (h: V3, m = 1): Skin => made('oak_planks', h, 0.30 * m, 0.18 * m, 0.085 * m), green = (h: V3): Skin => made('metal', h, 0.16, 0.42, 0.33, { rough: 0.9 });
  b.put(body, 0, 0.010, 0, C([0.112, 0.044, 0.092], 0.62)).put(body, 0, 0.165, 0, { ...C([0.180, 0.142, 0.156]), round: 0.055 }).put(body, 0, 0.310, 0, C([0.120, 0.026, 0.104], 0.8)).add([0.080, 0.250].map((y) => ({ bone: body, at: [0, y, 0] as V3, skin: C([0.187, 0.013, 0.163], 0.66) }))).add([-1, 0, 1].flatMap((i) => both((s) => ({ bone: body, at: [i * 0.130, s > 0 ? 0.250 : 0.080, 0.165], skin: C([0.009, 0.009, 0.006], 1.5) }))));
  // a pressure gauge, and what it says
  b.put(body, 0.040, 0.168, 0.158, bright([0.056, 0.056, 0.010])).put(body, 0.040, 0.168, 0.166, bare([0.043, 0.043, 0.005], [0.80, 0.77, 0.68], { rough: 0.25 })).put(hand, 0, 0.015, 0.006, bare([0.0045, 0.022, 0.0025], [0.55, 0.05, 0.03])).put(hand, 0, 0, 0.007, bright([0.008, 0.008, 0.004])).put(body, -0.096, 0.180, 0.158, C([0.026, 0.040, 0.010], 0.7)).put(body, -0.096, 0.166, 0.170, bright([0.019, 0.006, 0.006]));
  // two lamps for eyes under a visor, and a slot to hum through
  b.put(head, 0, 0.024, 0, C([0.070, 0.030, 0.066], 0.5)).put(head, 0, 0.126, 0, { ...C([0.162, 0.090, 0.138]), round: 0.040 }).put(head, 0, 0.052, 0.004, C([0.166, 0.012, 0.142], 0.66)).add(both((s) => ({ bone: head, at: [s * 0.076, 0.136, 0.136], skin: bright([0.055, 0.055, 0.014]) }))).add(both((s) => ({ bone: head, at: [s * 0.076, 0.136, 0.148], skin: age > 2 ? bare([0.042, 0.042, 0.008], [0.060, 0.090, 0.085], { rough: 0.2 }) : glow([0.042, 0.042, 0.008], [0.50, 0.92, 1.0], 1.5), tag: 'glow' }))).add(both((s) => ({ bone: head, at: [s * 0.076 + 0.012, 0.150, 0.157], skin: bare([0.010, 0.010, 0.003], [1, 1, 1], { rough: 0.1, glow: age > 2 ? 0 : 2 }) }))).add(both((s) => ({ bone: head, at: [s * 0.076, 0.136, 0.156], skin: C([0.048, 0.046, 0.007], 0.8), tag: 'lid' })));
  b.put(head, 0, 0.204, 0.130, C([0.150, 0.012, 0.040], 0.75), [0.30, 0, 0]).put(jaw, 0, 0.002, 0.014, C([0.066, 0.020, 0.012], 0.6)).add([-1, 0, 1].map((i) => ({ bone: jaw, at: [i * 0.036, 0.004, 0.027] as V3, skin: bare([0.011, 0.012, 0.003], BLACK, { rough: 0.8 }) }))).add(both((s) => ({ bone: head, at: [s * 0.168, 0.126, 0], skin: bright([0.016, 0.040, 0.040]) }))).add(both((s) => ({ bone: head, at: [s * 0.186, 0.126, 0], skin: C([0.010, 0.022, 0.022], 0.8) })));
  // the pot
  const clay = (h: V3, m = 1): Skin => made('clay', h, 0.42 * m, 0.175 * m, 0.090 * m, { rough: 0.75 });
  b.put(pot, 0, 0.046, 0, clay([0.074, 0.050, 0.074])).put(pot, 0, 0.106, 0, clay([0.094, 0.020, 0.094], 1.12)).put(pot, 0, 0.122, 0, made('dirt', [0.078, 0.008, 0.078], 0.055, 0.034, 0.020)).put(sprig, 0, 0.050, 0, made('moss', [0.007, 0.062, 0.007], 0.10, 0.22, 0.05));
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4, r = 0.046; b.put(sprig, Math.sin(a) * r, 0.040 + (i % 2) * 0.034, Math.cos(a) * r, made('moss', [0.018, 0.005, 0.040], 0.13 + (i % 2) * 0.05, 0.30, 0.065), [-0.45, a, 0]); }
  if (age < 3) b.put(sprig, 0, 0.122, 0, bare([0.026, 0.008, 0.026], [0.88, 0.84, 0.76]), [0.2, 0.785, 0]).put(sprig, 0, 0.126, 0, bare([0.026, 0.008, 0.026], [0.88, 0.84, 0.76]), [0.2, 0, 0]).put(sprig, 0, 0.136, 0, bare([0.012, 0.007, 0.012], [0.85, 0.55, 0.08])); else b.put(sprig, 0, 0.120, 0, coat([0.030, 0.010, 0.030], 0.040, LEAF0, LEAF1, { density: 130, clump: 1, comb: [0, 0.3, 0] }));
  // a carrying frame on its back
  b.add(both((s) => ({ bone: body, at: [s * 0.110, 0.220, -0.186], tilt: [0.08, 0, 0], skin: wood([0.014, 0.220, 0.016]) }))).put(body, 0, 0.040, -0.240, wood([0.150, 0.012, 0.070], 1.1)).add([0.150, 0.280, 0.400].map((y) => ({ bone: body, at: [0, y, -0.196] as V3, skin: wood([0.128, 0.011, 0.010], 0.9) }))).add(both((s) => ({ bone: body, at: [s * 0.110, 0.200, 0.158], skin: tan([0.018, 0.130, 0.006], 0.9) }))).add(both((s) => ({ bone: body, at: [s * 0.110, 0.336, -0.010], skin: tan([0.018, 0.006, 0.170], 0.9) }))).put(body, 0.020, 0.096, -0.244, made('plaster', [0.084, 0.044, 0.050], 0.42, 0.29, 0.16), [0, 0.2, 0]).put(body, 0.020, 0.096, -0.244, bare([0.086, 0.046, 0.006], [0.52, 0.42, 0.26]), [0, 0.2, 0]);
  k.arms.forEach(([a, f], i) => { const s = i ? -1 : 1; b.put(a, 0, 0, 0, C([0.046, 0.046, 0.050], 0.7)).put(a, 0, -0.078, 0, C([0.030, 0.064, 0.033])).put(f, 0, 0, 0, C([0.037, 0.034, 0.040], 0.7)).put(f, 0, -0.080, 0, C([0.040, 0.060, 0.044], 1.05)).put(f, 0, -0.138, 0, bright([0.045, 0.010, 0.049])).add([-1, 1].map((n) => ({ bone: f, at: [n * 0.024, -0.174, 0.006] as V3, tilt: [0, 0, n * 0.15] as V3, skin: C([0.012, 0.034, 0.028], 0.75) }))).put(f, -s * 0.040, -0.150, 0.030, C([0.010, 0.026, 0.012], 0.75), [-0.5, 0, 0]); });
  for (const [l, q] of k.legs) b.put(l, 0, -0.060, 0, C([0.035, 0.062, 0.037], 0.7)).put(q, 0, 0, 0, C([0.043, 0.030, 0.046], 0.9)).put(q, 0, -0.066, 0, C([0.040, 0.056, 0.044])).put(q, 0, -0.118, 0.024, C([0.058, 0.024, 0.090], 0.75)).put(q, 0, -0.112, 0.090, bright([0.050, 0.020, 0.030]));
  // green runs down from every seam long before the rest turns
  if (age === 1 || age === 2) { b.add(both((s) => ({ bone: body, at: [s * 0.130, 0.205, 0.1585], skin: green([0.012, 0.044, 0.003]) }))).put(body, 0.020, 0.060, 0.1595, green([0.026, 0.016, 0.003])).put(head, 0.110, 0.066, 0.1405, green([0.016, 0.022, 0.003])).put(head, -0.030, 0.190, 0.1405, green([0.030, 0.012, 0.003])); }
  return { ...b, knot: { bone: body, at: [0, 0.33, 0] }, grip: { bone: body, at: [0, 0.165, 0.335], size: 0.30 }, pose: (m, set) => {
    const [s, c, busy] = walk(m, k, set, { rate: 7.6, swing: 0.80, bend: 0.9, arms: 0.8, bob: 0.030 }), t = m.time, still = age > 2 ? 0 : 1, tick = Math.sin(t * 6.283) > 0.6 ? 1 : 0, load = m.held ? 1 : 0, nod = Math.max(0, Math.sin(t * 0.7 + m.seed * 9)) ** 10 * still * (1 - busy);
    set(k.body, 0.06 * busy - 0.08 * load, s * 0.14 * busy, s * 0.12 * busy, 0, (Math.abs(c) * 0.034 - 0.017) * busy + Math.sin(t * 21) * 0.0016 * still - 0.10 * m.sit);
    look(m, k, set, -s * 0.10 * busy + 0.22 * nod, 0.10 * nod);
    set(jaw, 0, 0, 0, 0, -0.012 * m.beg * Math.max(0, Math.sin(t * 9)) - 0.010 * nod);
    set(pot, 0, 0, s * 0.05 * busy, 0, 0.012 * Math.abs(c) * busy); set(sprig, 0.10 * Math.sin(t * 1.7 + m.seed * 6) * still - 0.25 * busy, 0, 0.10 * Math.sin(t * 1.3) * still + s * 0.30 * busy);
    set(hand, 0, 0, still ? -0.9 + 0.12 * Math.sin(t * 3.1) - 1.5 * m.gait + 0.10 * tick : 2.0);
    const lift = m.strike > 0 ? swing(m.strike) : 0;
    k.arms.forEach(([a, f], i) => { const d = i ? -1 : 1; if (load) { set(a, -0.95 + 0.05 * s * busy, 0, d * -0.10); set(f, -0.60, 0, d * -0.30); } else { set(a, -d * s * 0.75 * busy - 1.75 * lift - 0.10 * nod, 0, d * (0.14 + 0.10 * busy)); set(f, -0.25 - 0.35 * busy - 0.45 * lift, 0, 0); } });
  } };
}

// ------------------------------------------------------------------ petals and wings

function pixie(): Body {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.270, 0), head = b.bone(body, 0, 0.110, 0), skirt = b.bone(body, 0, 0.000, 0), feelers = [1, -1].map((s) => b.bone(head, s * 0.034, 0.124, 0.016)), wings = [1, -1].flatMap((s) => [b.bone(body, s * 0.018, 0.076, -0.040), b.bone(body, s * 0.018, 0.034, -0.040)]);
  const arms = [1, -1].map((s) => { const a = b.bone(body, s * 0.058, 0.082, 0); return [a, b.bone(a, 0, -0.072, 0)] as const; }), legs = [1, -1].map((s) => { const l = b.bone(body, s * 0.026, -0.050, 0); return [l, b.bone(l, 0, -0.080, 0)] as const; });
  const S = (h: V3, m = 1): Skin => bare(h, [0.86 * m, 0.52 * m, 0.34 * m], { rough: 0.5, glow: 0.10, round: Math.min(...h) * 0.55 }), petal = (h: V3, m = 1): Skin => made('wool', h, 0.62 * m, 0.17 * m, 0.40 * m, { rough: 0.6, glow: 0.10, wool: 5, round: 0.006 }), W: V3 = [1.0, 0.72, 0.30], wing = (h: V3, m = 1): Skin => bare(h, [W[0] * m, W[1] * m, W[2] * m], { rough: 0.25, glow: 0.55, clear: 0.45, round: 0.003 }), H0: V3 = [0.42, 0.40, 0.30], H1: V3 = [1.0, 0.98, 0.88];
  b.put(body, 0, 0.050, 0, petal([0.046, 0.052, 0.036])).put(body, 0, 0.096, 0, made('moss', [0.050, 0.012, 0.042], 0.16, 0.30, 0.08)).put(body, 0, 0.004, 0, made('moss', [0.044, 0.010, 0.038], 0.13, 0.25, 0.06));
  // a skirt of petals, one overlapping the next
  for (let i = 0; i < 7; i++) { const a = i * 0.898, r = 0.046, m = i % 2 ? 0.86 : 1.06; b.put(skirt, Math.sin(a) * r, -0.044, Math.cos(a) * r * 0.9, petal([0.028, 0.052, 0.005], m), [-0.42, a, 0]).put(skirt, Math.sin(a) * (r + 0.024), -0.092, Math.cos(a) * (r + 0.024) * 0.9, made('wool', [0.018, 0.012, 0.005], 0.95, 0.72, 0.80, { glow: 0.10, wool: 5 }), [-0.62, a, 0]); }
  b.put(head, 0, 0.066, 0, S([0.074, 0.066, 0.068], 1.04)).add(both((s) => ({ bone: head, at: [s * 0.034, 0.066, 0.067], skin: bare([0.0155, 0.0215, 0.004], [0.030, 0.018, 0.040], { rough: 0.08, round: 0.004 }), tag: 'eye' }))).add(both((s) => ({ bone: head, at: [s * 0.034 + 0.005, 0.075, 0.071], skin: bare([0.0045, 0.0055, 0.002], [1, 1, 1], { rough: 0.2, glow: 1 }) }))).add(both((s) => ({ bone: head, at: [s * 0.052, 0.040, 0.066], skin: bare([0.013, 0.008, 0.003], [0.90, 0.30, 0.26]) }))).put(head, 0, 0.030, 0.068, bare([0.012, 0.004, 0.003], [0.42, 0.10, 0.10])).put(head, 0, 0.050, 0.070, S([0.007, 0.007, 0.006], 1.1)).add(both((s) => ({ bone: head, at: [s * 0.092, 0.066, -0.006], tilt: [0, 0, s * 0.42], skin: S([0.028, 0.011, 0.009], 0.98) }))).add(both((s) => ({ bone: head, at: [s * 0.034, 0.066, 0.069], skin: S([0.018, 0.023, 0.005], 0.95), tag: 'lid' })));
  // hair like a dandelion gone to seed, under a cap of leaves
  b.put(head, 0, 0.128, -0.010, coat([0.070, 0.012, 0.062], 0.046, H0, H1, { density: 260, clump: 0.4, comb: [0, 0.5, -0.1], glow: 0.15 })).put(head, 0, 0.076, -0.064, coat([0.070, 0.050, 0.010], 0.040, H0, H1, { density: 260, clump: 0.4, comb: [0, -0.2, -0.6], glow: 0.15 })).add(both((s) => ({ bone: head, at: [s * 0.068, 0.092, -0.020], skin: coat([0.008, 0.038, 0.044], 0.030, H0, H1, { density: 260, clump: 0.4, comb: [s * 0.7, 0, -0.1], glow: 0.15 }) })));
  feelers.forEach((f, i) => { const s = i ? -1 : 1; b.put(f, s * 0.010, 0.034, 0.006, bare([0.0032, 0.040, 0.0032], [0.30, 0.18, 0.10]), [0.18, 0, s * -0.3]).put(f, s * 0.026, 0.078, 0.014, glow([0.010, 0.010, 0.010], [1.0, 0.82, 0.38], 4), undefined, 'glow'); });
  wings.forEach((w, i) => {
    const s = i < 2 ? 1 : -1, low = i % 2, l = low ? 0.092 : 0.140, h = low ? 0.052 : 0.070;
    b.put(w, s * l, low ? -0.024 : 0.026, 0, wing([l * 0.86, h * 0.72, 0.0030]), [0, 0, s * (low ? -0.30 : 0.34)]).put(w, s * l * 1.42, low ? -0.052 : 0.070, 0, wing([l * 0.42, h, 0.0028], 1.08), [0, 0, s * (low ? -0.45 : 0.55)]).put(w, s * l * 0.82, low ? -0.012 : 0.052, 0.003, bare([l * 0.90, 0.0040, 0.0032], [0.42, 0.20, 0.06], { rough: 0.6 }), [0, 0, s * (low ? -0.26 : 0.42)]);
    b.put(w, s * l * 1.52, low ? -0.056 : 0.078, 0.0035, bare([0.014, 0.014, 0.003], low ? [0.62, 0.17, 0.40] : [0.45, 0.16, 0.06]), [0, 0, 0.785]);
  });
  arms.forEach(([a, f]) => b.put(a, 0, -0.030, 0, S([0.0125, 0.040, 0.0125])).put(a, 0, -0.004, 0, petal([0.020, 0.018, 0.020], 0.95)).put(f, 0, -0.032, 0, S([0.0115, 0.036, 0.0115])).put(f, 0, -0.074, 0.002, S([0.0140, 0.013, 0.0130], 1.04)));
  legs.forEach(([l, q]) => b.put(l, 0, -0.040, 0, S([0.0145, 0.044, 0.0145], 0.96)).put(q, 0, -0.036, 0, S([0.0130, 0.040, 0.0130], 0.96)).put(q, 0, -0.078, 0.008, made('moss', [0.017, 0.013, 0.027], 0.12, 0.24, 0.05)).put(q, 0, -0.070, 0.036, made('moss', [0.009, 0.009, 0.011], 0.16, 0.30, 0.07), [-0.6, 0, 0]));
  return { ...b, knot: { bone: body, at: [0, 0.06, 0] }, grip: { bone: body, at: [0, 0.010, 0.140], size: 0.17 }, pose: (m, set) => {
    const t = m.time, beat = t * 24 + m.seed * 40, fast = clamp(m.gait, 0, 1), load = m.held ? 1 : 0, dance = m.beg, p = t * 7.2, spin = dance * Math.sin(p * 0.5) * 0.9, greet = Math.max(0, Math.sin(t * 0.6 + m.seed * 12)) ** 12 * (1 - load) * (1 - fast);
    set(body, m.tilt + 0.55 * fast, spin, clamp(m.veer * 0.12, -0.5, 0.5) + dance * Math.sin(p) * 0.28, 0, Math.sin(t * 2.4 + m.seed * 9) * 0.028 + dance * Math.abs(Math.sin(p)) * 0.07);
    set(head, m.headPitch * 0.8 - 0.42 * fast - m.tilt, m.headYaw * 0.9 - spin * 0.4, 0.10 * Math.sin(t * 1.3 + m.seed * 5) + dance * Math.sin(p + 0.8) * 0.25);
    set(skirt, 0.30 * fast + 0.05 * Math.sin(t * 2.4), 0, 0.06 * Math.sin(t * 1.9));
    feelers.forEach((f, i) => set(f, -0.35 * fast + 0.12 * Math.sin(t * 3 + i), 0, (i ? -1 : 1) * -0.06 + 0.10 * Math.sin(t * 2.2 + i * 2)));
    wings.forEach((w, i) => { const s = i < 2 ? 1 : -1, low = i % 2; set(w, 0, s * (0.55 + Math.sin(beat - low * 0.7) * (0.72 - 0.15 * low)), s * (low ? -0.10 : 0.10)); });
    arms.forEach(([a, f], i) => { const d = i ? -1 : 1, g = i ? 0 : greet; if (load) { set(a, -1.05, 0, d * -0.22); set(f, -0.55, 0, d * -0.35); } else { set(a, 0.35 * fast - 0.25 - 2.5 * g - dance * (1.6 + 0.5 * Math.sin(p + i * 2)), 0, d * (0.35 + 0.15 * Math.sin(t * 2.4 + i) + 0.5 * dance)); set(f, -0.45 - 0.4 * g * Math.sin(t * 14), 0, 0); } });
    legs.forEach(([l, q], i) => { const d = i ? -1 : 1; set(l, 0.25 + 0.35 * fast + 0.14 * Math.sin(t * 2.1 + i * 1.8) + dance * d * Math.sin(p) * 0.5, 0, d * 0.05); set(q, 0.45 + 0.20 * Math.sin(t * 2.6 + i), 0, 0); });
  } };
}

const golems = [0, 1, 2, 3].map(ironGolem), porters = [0, 1, 2, 3].map(porter), snowmen = [false, true].map(snowman);
export const GOLEM_BODIES = { iron_golem: golems[0]!, snowman: snowmen[0]!, porter: porters[0]!, pixie: pixie() };
export const GOLEM_LOOKS = { iron_golem: golems, porter: porters, snowman: snowmen };
