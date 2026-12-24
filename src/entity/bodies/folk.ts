import { COATS, jobOf, type Job } from '../../game/trades.ts';
import type { Skin } from '../../render/fur.ts';
import { BLACK, BRASS, bare, both, breath, coat, felt, forged, tan, type Body, type V3 } from '../flesh.ts';
import { CLOTHS, EYES, SKINS, TINTS, TWEEDS } from '../look.ts';
import { cloth, glow, kin, knit, lash, look, made, walk } from './kin.ts';

const by = <T extends { name: string }>(list: readonly T[], name: string): T => list.find((q) => q.name === name) ?? list[0]!;
const top = (name: string) => by(CLOTHS, name).rgb, tweed = (name: string) => by(TWEEDS, name).rgb;

interface Folk { skin: number; hair: string; eyes: string; tunic: string; trim: string; legs: string; beard?: number; plait?: boolean }
/** In the order of their coats: `jobOf` knows what they do. Each kind of work is there twice, for two sorts of people. Pedlars come last. */
const PEOPLE: Folk[] = [
  { skin: 1, hair: 'Honey', eyes: 'Blue', tunic: 'Lake', trim: 'Cream', legs: 'Twill' }, { skin: 2, hair: 'Silver', eyes: 'Grey', tunic: 'Slate', trim: 'Ochre', legs: 'Charcoal', beard: 0.15 },
  { skin: 3, hair: 'Black', eyes: 'Brown', tunic: 'Rowanberry', trim: 'Bark', legs: 'Charcoal', beard: 0.09 }, { skin: 0, hair: 'White', eyes: 'Blue', tunic: 'Heather', trim: 'Ochre', legs: 'Plum', beard: 0.22 },
  { skin: 1, hair: 'Copper', eyes: 'Green', tunic: 'Fern', trim: 'Cream', legs: 'Stone', plait: true }, { skin: 2, hair: 'Brown', eyes: 'Hazel', tunic: 'Ochre', trim: 'Slate', legs: 'Stone', beard: 0.05 },
  { skin: 5, hair: 'Black', eyes: 'Brown', tunic: 'Teal', trim: 'Snow', legs: 'Olive', plait: true }, { skin: 3, hair: 'Dark brown', eyes: 'Amber', tunic: 'Moss', trim: 'Bark', legs: 'Olive', beard: 0.07 },
  { skin: 5, hair: 'Black', eyes: 'Brown', tunic: 'Ember', trim: 'Ochre', legs: 'Denim', plait: true }, { skin: 1, hair: 'Copper', eyes: 'Green', tunic: 'Teal', trim: 'Snow', legs: 'Denim', plait: true },
  { skin: 0, hair: 'Auburn', eyes: 'Blue', tunic: 'Bark', trim: 'Slate', legs: 'Rust', beard: 0.14 }, { skin: 4, hair: 'Black', eyes: 'Hazel', tunic: 'Midnight', trim: 'Snow', legs: 'Charcoal', plait: true },
  { skin: 6, hair: 'Black', eyes: 'Brown', tunic: 'Foxglove', trim: 'Ochre', legs: 'Plum', beard: 0.06 }, { skin: 4, hair: 'Black', eyes: 'Brown', tunic: 'Rose', trim: 'Slate', legs: 'Stone', plait: true },
  { skin: 0, hair: 'Blond', eyes: 'Grey', tunic: 'Rowanberry', trim: 'Cream', legs: 'Sand', beard: 0.18 }, { skin: 6, hair: 'Dark brown', eyes: 'Hazel', tunic: 'Rust', trim: 'Bark', legs: 'Twill', plait: true },
  { skin: 1, hair: 'Blond', eyes: 'Blue', tunic: 'Rose', trim: 'Rowanberry', legs: 'Denim', beard: 0.11 }, { skin: 4, hair: 'Dark brown', eyes: 'Hazel', tunic: 'Bark', trim: 'Ochre', legs: 'Rust', beard: 0.08 }, { skin: 2, hair: 'White', eyes: 'Grey', tunic: 'Midnight', trim: 'Ochre', legs: 'Sand', beard: 0.26 },
  { skin: 6, hair: 'Black', eyes: 'Brown', tunic: 'Snow', trim: 'Lake', legs: 'Charcoal', plait: true }, { skin: 0, hair: 'Chestnut', eyes: 'Green', tunic: 'Moss', trim: 'Cream', legs: 'Twill', plait: true }, { skin: 5, hair: 'Black', eyes: 'Amber', tunic: 'Fern', trim: 'Rose', legs: 'Stone', plait: true },
  { skin: 3, hair: 'Silver', eyes: 'Amber', tunic: 'Teal', trim: 'Ochre', legs: 'Plum', beard: 0.13 }, { skin: 4, hair: 'Black', eyes: 'Green', tunic: 'Foxglove', trim: 'Ochre', legs: 'Olive', plait: true },
];
/** As many sorts of people live in the homesteads and villages. */
export const SORTS = COATS;

/** Somebody from one of the homesteads or villages, broad in the shoulders and round in the face. `ill`: under the spell of the moon. */
export function settler(n: number, ill = false): Body {
  const who = PEOPLE[n % PEOPLE.length]!, job: Job = n < SORTS ? jobOf(n) : 'pedlar', robed = job === 'scribe' || job === 'healer' || job === 'mapper' || job === 'pedlar', k = kin({ hip: 0.76, neck: 1.34, shoulder: [0.275, 0.475], arm: [0.26, 0.27], leg: [0.38, 0.38], stance: 0.110, jaw: [0, 0.045, 0.02] }), { b, body, head, jaw } = k;
  const skirt = robed ? b.bone(body, 0, 0.02, 0) : -1, plaits = who.plait ? [1, -1].map((s) => b.bone(head, s * 0.196, 0.140, -0.040)) : [], load = job === 'pedlar' ? b.bone(body, 0, 0.100, -0.170) : -1, dangles = load < 0 ? [] : [b.bone(load, -0.330, 0.960, 0.300), b.bone(load, 0.262, 0.330, -0.180), b.bone(load, -0.262, 0.400, -0.160)];
  const sk = SKINS[who.skin]!, pale: V3 = ill ? [sk[0] * 0.35 + 0.115, sk[1] * 0.45 + 0.150, sk[2] * 0.40 + 0.115] : [...sk], dim = ill ? 0.55 : 1, hair = by(TINTS, who.hair), eyes = by(EYES, who.eyes).rgb;
  const S = (h: V3, m = 1, o: Partial<Skin> = {}): Skin => bare(h, [pale[0] * m, pale[1] * m, pale[2] * m], { rough: 0.55, round: Math.min(...h) * 0.5, ...o }), dyed = (c: readonly [number, number, number], m: number): V3 => [c[0] * m * dim, c[1] * m * dim, c[2] * m * dim];
  const wool = (h: V3, m = 1, o: Partial<Skin> = {}) => knit(h, ...dyed(top(who.tunic), m), o), trim = (h: V3, m = 1, o: Partial<Skin> = {}) => cloth(h, ...dyed(top(who.trim), m), o), pants = (h: V3, m = 1) => cloth(h, ...dyed(tweed(who.legs), m)), H = (h: V3, l: number, o: Partial<Skin> = {}) => coat(h, l, [...hair.root] as V3, [...hair.tip] as V3, { density: 230, clump: 0.7, comb: [0, -0.8, 0], ...o });
  // trunk: a jumper over a shirt, a belt, and what the work asks for
  b.put(body, 0, 0.060, 0, pants([0.205, 0.085, 0.130])).put(body, 0, 0.330, 0, wool([0.232, 0.225, 0.148], 1, { cut: [0.05, 0.02, 0] })).put(body, 0, 0.535, 0, wool([0.196, 0.040, 0.124], 0.95)).put(body, 0, 0.115, 0, wool([0.238, 0.030, 0.154], 0.62)).put(body, 0, 0.572, 0.012, trim([0.100, 0.034, 0.096]));
  b.put(body, 0, 0.160, 0, tan([0.242, 0.022, 0.158], 0.7)).put(body, 0.012, 0.160, 0.160, forged([0.028, 0.026, 0.008], BRASS));
  // head: broad cheeks, a round nose, thick brows and a mouth that can open
  b.put(head, 0, 0.205, 0, S([0.196, 0.172, 0.186], 1, { round: 0.06 })).put(head, 0, 0.172, 0.200, S([0.040, 0.044, 0.046], 1.04)).add(both((s) => ({ bone: head, at: [s * 0.120, 0.138, 0.172], skin: S([0.052, 0.040, 0.024], ill ? 0.92 : 1.05) }))).add(both((s) => ({ bone: head, at: [s * 0.206, 0.190, -0.012], skin: S([0.020, 0.046, 0.034], 0.94) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.084, 0.226, 0.184], skin: bare([0.035, 0.026, 0.008], ill ? [0.30, 0.34, 0.36] : [0.82, 0.80, 0.74], { rough: 0.25 }) }))).add(both((s) => ({ bone: head, at: [s * 0.080, 0.226, 0.1905], skin: ill ? bare([0.018, 0.020, 0.004], [0.45, 0.70, 1.0], { glow: 5 }) : bare([0.0155, 0.0205, 0.004], [...eyes] as V3, { rough: 0.15 }), tag: ill ? 'glow' : 'eye' })));
  if (!ill) b.add(both((s) => ({ bone: head, at: [s * 0.080, 0.226, 0.1938], skin: bare([0.007, 0.011, 0.002], BLACK, { rough: 0.08 }), tag: 'eye' }))).add(both((s) => ({ bone: head, at: [s * 0.084, 0.226, 0.187], skin: S([0.040, 0.030, 0.011], 0.9), tag: 'lid' })));
  b.add(both((s) => ({ bone: head, at: [s * 0.084, 0.276, 0.187], tilt: [0, 0, s * (ill ? 0.25 : -0.10)], skin: H([0.046, 0.010, 0.010], 0.020, { density: 320, comb: [s * 0.5, 0.2, 0.2] }) })));
  b.put(jaw, 0, -0.004, 0.090, S([0.140, 0.036, 0.092], 0.96)).put(jaw, 0, 0.034, 0.168, bare([0.062, 0.006, 0.016], [0.26, 0.055, 0.050], { rough: 0.5 })).put(head, 0, 0.078, 0.170, S([0.080, 0.012, 0.018], ill ? 0.75 : 0.86));
  // hair and beard
  b.put(head, 0, 0.372, -0.020, H([0.186, 0.016, 0.170], 0.040, { comb: [0, 0.1, -0.4] })).put(head, 0, 0.250, -0.184, H([0.180, 0.120, 0.014], who.plait ? 0.050 : 0.075, { comb: [0, -1, -0.1] })).add(both((s) => ({ bone: head, at: [s * 0.194, 0.290, -0.070], skin: H([0.012, 0.082, 0.110], 0.034, { comb: [0, -1, -0.3] }) }))).put(head, 0, 0.360, 0.176, H([0.170, 0.016, 0.014], 0.045, { comb: [0.6, -0.5, 0.2] }));
  plaits.forEach((p, i) => { const s = i ? -1 : 1; for (let j = 0; j < 4; j++) b.put(p, s * 0.006 * j, -0.030 - j * 0.066, 0.030 + j * 0.006, H([0.030 - j * 0.002, 0.034, 0.028 - j * 0.002], 0.016, { comb: [0, -1.2, 0] })); b.put(p, s * 0.022, -0.275, 0.050, trim([0.026, 0.012, 0.024])).put(p, s * 0.024, -0.300, 0.052, H([0.018, 0.018, 0.016], 0.050, { comb: [0, -1.4, 0] })); });
  if (who.beard) b.put(jaw, 0, -0.024, 0.150, H([0.128, 0.030, 0.034], who.beard, { density: 200, clump: 0.95, comb: [0, -1.2, 0.25] })).add(both((s) => ({ bone: jaw, at: [s * 0.140, 0.020, 0.060], skin: H([0.012, 0.040, 0.070], who.beard! * 0.6, { density: 200, clump: 0.95, comb: [0, -1.1, 0.1] }) }))).put(head, 0, 0.096, 0.194, H([0.080, 0.010, 0.012], 0.040, { density: 230, clump: 0.95, comb: [0, -0.9, 0.3] }));
  // sleeves and hands, trousers and boots
  for (const [a, f] of k.arms) b.put(a, 0, -0.110, 0, wool([0.084, 0.150, 0.092], 0.97)).put(f, 0, -0.080, 0, wool([0.076, 0.105, 0.084], 0.92)).put(f, 0, -0.180, 0, trim([0.080, 0.022, 0.088])).put(f, 0, -0.248, 0.004, S([0.060, 0.056, 0.064], 0.98)).put(f, 0, -0.236, 0.066, S([0.022, 0.032, 0.020], 0.94));
  for (const [l, q] of k.legs) b.put(l, 0, -0.185, 0, pants([0.096, 0.200, 0.104])).put(q, 0, -0.090, 0, pants([0.090, 0.110, 0.098], 0.94)).put(q, 0, -0.235, 0, tan([0.098, 0.090, 0.108], 0.55)).put(q, 0, -0.340, 0.034, tan([0.100, 0.038, 0.140], 0.42)).put(q, 0, -0.150, 0, tan([0.104, 0.020, 0.114], 0.85));
  if (robed) b.put(skirt, 0, -0.250, 0, wool([0.250, 0.290, 0.180], 0.95, { cut: [0.16, 0.10, 2.5] })).put(skirt, 0, -0.525, 0, trim([0.288, 0.026, 0.198])).put(skirt, 0, -0.250, 0.186, trim([0.060, 0.280, 0.010]), [-0.05, 0, 0]);
  const hat = head, on = 0.384;
  switch (job) {
    case 'farmer': { // straw against the sun, and dungarees
      const straw = (h: V3) => coat(h, 0.012, [0.20, 0.125, 0.030], [0.78, 0.56, 0.21], { density: 210, clump: 0.3, wool: 0.6, comb: [0.7, 0, 0.3], round: 0.01 });
      b.put(hat, 0, on, 0, straw([0.330, 0.012, 0.320]), [0.06, 0, 0.03]).put(hat, 0, on + 0.060, -0.004, straw([0.180, 0.060, 0.172])).put(hat, 0, on + 0.030, -0.004, trim([0.188, 0.018, 0.180]));
      b.put(body, 0, 0.300, 0.150, pants([0.135, 0.130, 0.012], 1.1)).put(body, 0, 0.330, 0.165, pants([0.075, 0.060, 0.008], 1.35)).add(both((s) => ({ bone: body, at: [s * 0.125, 0.480, 0.110], tilt: [-0.5, 0, 0], skin: pants([0.026, 0.110, 0.010], 1.1) }))).add(both((s) => ({ bone: body, at: [s * 0.110, 0.410, 0.164], skin: forged([0.014, 0.014, 0.006], BRASS) })));
      break;
    }
    case 'fisher': // a knitted cap, and an oilskin against the spray
      b.put(hat, 0, on + 0.018, -0.008, knit([0.200, 0.060, 0.194], ...dyed(top(who.trim), 0.9))).put(hat, 0, on - 0.030, -0.004, knit([0.212, 0.030, 0.206], ...dyed(top(who.trim), 0.65))).put(hat, 0, on + 0.092, -0.016, knit([0.130, 0.028, 0.126], ...dyed(top(who.trim), 0.95)));
      b.add(both((s) => ({ bone: body, at: [s * 0.142, 0.345, 0.156], skin: made('leather', [0.098, 0.215, 0.012], 0.42 * dim, 0.25 * dim, 0.03 * dim, { rough: 0.35 }) }))).put(body, 0, 0.345, -0.156, made('leather', [0.238, 0.215, 0.012], 0.42 * dim, 0.25 * dim, 0.03 * dim, { rough: 0.35 })).add(both((s) => ({ bone: body, at: [s * 0.050, 0.420, 0.172], skin: made('oak_planks', [0.010, 0.022, 0.008], 0.40, 0.26, 0.12) })));
      break;
    case 'smith': // a heavy apron, and a cloth around the forehead
      b.put(body, 0, 0.220, 0.160, tan([0.190, 0.270, 0.012], 0.85)).put(body, 0, 0.500, 0.146, tan([0.110, 0.050, 0.010], 0.85)).put(hat, 0, 0.318, 0, cloth([0.206, 0.030, 0.196], ...dyed(top('Rowanberry'), 0.8))).put(hat, -0.206, 0.270, -0.120, cloth([0.010, 0.062, 0.022], ...dyed(top('Rowanberry'), 0.8)), [0.2, 0, 0.12]);
      for (const [, f] of k.arms) b.put(f, 0, -0.248, 0.004, tan([0.070, 0.066, 0.074], 0.6)).put(f, 0, -0.165, 0, tan([0.088, 0.036, 0.096], 0.7));
      b.put(body, 0.236, 0.060, 0.060, made('metal', [0.022, 0.022, 0.050], 0.32, 0.32, 0.34)).put(body, 0.236, -0.030, 0.060, made('oak_planks', [0.012, 0.090, 0.012], 0.30, 0.19, 0.09));
      break;
    case 'scribe': { // round glasses, a flat cap and a satchel full of paper
      b.put(hat, 0, on + 0.010, -0.010, felt([0.206, 0.030, 0.200], ...dyed(top(who.tunic), 0.7))).put(hat, 0, on + 0.044, -0.010, felt([0.236, 0.014, 0.230], ...dyed(top(who.tunic), 0.8)), [0, 0.6, 0]).put(hat, 0.215, on + 0.010, -0.060, trim([0.007, 0.052, 0.007]));
      b.add(both((s) => ({ bone: head, at: [s * 0.084, 0.222, 0.204], skin: forged([0.050, 0.006, 0.005], BRASS) }))).add(both((s) => ({ bone: head, at: [s * 0.084, 0.180, 0.204], skin: forged([0.050, 0.006, 0.005], BRASS) }))).add(both((s) => ({ bone: head, at: [s * 0.132, 0.202, 0.204], skin: forged([0.006, 0.024, 0.005], BRASS) }))).put(head, 0, 0.212, 0.214, forged([0.036, 0.005, 0.005], BRASS));
      b.put(body, -0.262, 0.080, 0.020, tan([0.036, 0.100, 0.120], 1)).put(body, -0.030, 0.360, 0.158, tan([0.260, 0.014, 0.006], 0.8), [0, 0, 0.95]).put(body, -0.262, 0.190, 0.010, made('plaster', [0.022, 0.030, 0.090], 0.70, 0.62, 0.45)).put(body, -0.262, 0.220, 0.050, coat([0.006, 0.060, 0.012], 0.016, [0.5, 0.5, 0.5], [0.92, 0.92, 0.90], { density: 300 }), [0.2, 0, -0.1]);
      break;
    }
    case 'weaver': // a waistcoat of fleece, and a felt hat with a feather
      b.put(hat, 0, on, 0, felt([0.270, 0.012, 0.255], ...dyed(top(who.trim), 0.55)), [0.05, 0, -0.04]).put(hat, 0, on + 0.060, -0.006, felt([0.172, 0.060, 0.160], ...dyed(top(who.trim), 0.62))).put(hat, 0, on + 0.026, -0.006, tan([0.180, 0.014, 0.168], 0.8)).put(hat, 0.172, on + 0.090, -0.040, coat([0.008, 0.090, 0.018], 0.024, [0.20, 0.06, 0.02], [0.86, 0.42, 0.14], { density: 300, comb: [0, 0.8, -0.3] }), [-0.5, 0, 0.15]);
      b.add(both((s) => ({ bone: body, at: [s * 0.146, 0.360, 0.152], skin: coat([0.092, 0.190, 0.012], 0.030, [0.42 * dim, 0.37 * dim, 0.28 * dim], [0.86 * dim, 0.80 * dim, 0.68 * dim], { density: 380, wool: 0.75, clump: 0.6, comb: [0, 0.1, 0] }) }))).put(body, 0, 0.360, -0.152, coat([0.232, 0.190, 0.012], 0.030, [0.42 * dim, 0.37 * dim, 0.28 * dim], [0.86 * dim, 0.80 * dim, 0.68 * dim], { density: 380, wool: 0.75, clump: 0.6, comb: [0, 0.1, 0] }));
      break;
    case 'mason': // a cap with a peak, white with dust, and an apron with a chisel in it
      b.put(hat, 0, on + 0.014, -0.012, cloth([0.200, 0.036, 0.192], 0.34 * dim, 0.31 * dim, 0.27 * dim)).put(hat, 0, on - 0.006, 0.220, cloth([0.130, 0.010, 0.062], 0.26 * dim, 0.24 * dim, 0.21 * dim), [0.12, 0, 0]);
      b.put(body, 0, 0.190, 0.160, cloth([0.180, 0.200, 0.010], 0.40 * dim, 0.36 * dim, 0.30 * dim)).put(body, 0.060, 0.260, 0.176, cloth([0.076, 0.050, 0.008], 0.34 * dim, 0.31 * dim, 0.26 * dim)).put(body, 0.090, 0.320, 0.180, made('metal', [0.010, 0.050, 0.006], 0.42, 0.42, 0.45)).put(body, 0.040, 0.315, 0.180, made('oak_planks', [0.012, 0.050, 0.010], 0.34, 0.22, 0.10));
      break;
    case 'healer': // a hood, and dried herbs on the belt
      b.put(hat, 0, on + 0.008, -0.020, wool([0.210, 0.026, 0.196], 0.8)).put(hat, 0, 0.215, -0.204, wool([0.206, 0.190, 0.016], 0.78)).add(both((s) => ({ bone: hat, at: [s * 0.216, 0.215, -0.050], skin: wool([0.016, 0.190, 0.150], 0.8) }))).put(body, 0, 0.520, 0, wool([0.262, 0.056, 0.176], 0.8)).put(body, 0, 0.480, 0.166, trim([0.040, 0.040, 0.010]), [0, 0, 0.785]);
      for (const [x, c] of [[-0.170, [0.30, 0.42, 0.10]], [-0.110, [0.52, 0.30, 0.55]], [0.130, [0.62, 0.48, 0.10]]] as [number, V3][]) b.put(body, x, 0.080, 0.170, coat([0.020, 0.030, 0.014], 0.045, [c[0] * 0.3, c[1] * 0.3, c[2] * 0.3], c, { density: 170, clump: 0.9, comb: [0, -1.2, 0.2] }));
      b.put(body, 0.200, 0.070, 0.120, bare([0.026, 0.036, 0.026], [0.60, 0.10, 0.16], { rough: 0.05, glow: 0.15 }));
      break;
    case 'hunter': // fur on the head, leather on the chest and arrows on the back
      b.put(hat, 0, on + 0.016, -0.006, coat([0.196, 0.036, 0.186], 0.036, [0.060, 0.034, 0.016], [0.34, 0.21, 0.11], { density: 260, clump: 0.6, comb: [0, -0.1, -0.5] })).put(hat, 0, 0.300, -0.226, coat([0.040, 0.130, 0.036], 0.040, [0.060, 0.034, 0.016], [0.46, 0.30, 0.16], { density: 240, clump: 0.7, comb: [0, -1, 0], second: [0.05, 0.035, 0.025], pattern: 4 }), [0.12, 0, 0]);
      b.add(both((s) => ({ bone: body, at: [s * 0.128, 0.350, 0.156], skin: tan([0.106, 0.200, 0.012], 1.1) }))).put(body, 0, 0.350, -0.156, tan([0.236, 0.200, 0.012], 1.05)).put(body, 0.080, 0.360, -0.205, tan([0.056, 0.180, 0.046], 0.6), [0.05, 0, 0.35]).add([0, 1, 2].map((i) => ({ bone: body, at: [0.120 + i * 0.026, 0.565 + (i % 2) * 0.02, -0.215 + (i % 2) * 0.02] as V3, tilt: [0.05, 0, 0.35] as V3, skin: coat([0.007, 0.034, 0.007], 0.014, [0.35, 0.33, 0.30], [0.86, 0.84, 0.76], { density: 300 }) })));
      break;
    case 'butcher': // a kerchief knotted at the back, a white apron that has seen a lot, and a cleaver
      b.put(hat, 0, on - 0.004, -0.004, cloth([0.204, 0.034, 0.194], ...dyed(top('Rowanberry'), 0.95))).put(hat, 0, on + 0.036, -0.014, cloth([0.166, 0.018, 0.160], ...dyed(top('Rowanberry'), 1.05))).put(hat, 0.012, 0.336, -0.250, cloth([0.034, 0.028, 0.030], ...dyed(top('Rowanberry'), 0.8))).add([[-0.036, 0.42], [0.056, -0.36]].map(([x, t]) => ({ bone: hat, at: [x!, 0.268, -0.268] as V3, tilt: [0.16, 0, t!] as V3, skin: cloth([0.024, 0.066, 0.010], ...dyed(top('Rowanberry'), 0.92)) })));
      b.put(body, 0, 0.215, 0.160, cloth([0.196, 0.265, 0.011], 0.60 * dim, 0.57 * dim, 0.52 * dim)).put(body, 0, 0.495, 0.146, cloth([0.118, 0.050, 0.010], 0.60 * dim, 0.57 * dim, 0.52 * dim)).put(body, 0, 0.160, 0.170, cloth([0.200, 0.014, 0.008], 0.44 * dim, 0.42 * dim, 0.38 * dim));
      for (const [x, y, w, h, m] of [[0.070, 0.090, 0.040, 0.034, 0.9], [-0.060, 0.030, 0.052, 0.026, 0.7], [-0.110, 0.280, 0.024, 0.030, 0.6]] as const) b.put(body, x, y, 0.1722, cloth([w, h, 0.0015], 0.30 * m * dim, 0.055 * m * dim, 0.040 * m * dim));
      b.put(body, -0.244, 0.010, 0.050, made('metal', [0.007, 0.070, 0.056], 0.50, 0.50, 0.53)).put(body, -0.244, 0.108, 0.030, made('oak_planks', [0.012, 0.042, 0.014], 0.26, 0.15, 0.07));
      for (const [, f] of k.arms) b.put(f, 0, -0.120, 0, cloth([0.081, 0.050, 0.089], 0.58 * dim, 0.55 * dim, 0.50 * dim));
      break;
    case 'tanner': // everything on them is leather, down to the gloves, and there is a rolled up hide on the back
      b.put(hat, 0, on + 0.016, -0.006, tan([0.198, 0.040, 0.188], 0.75)).put(hat, 0, on + 0.062, -0.010, tan([0.150, 0.014, 0.142], 0.85)).add(both((s) => ({ bone: hat, at: [s * 0.208, 0.262, -0.020], tilt: [0, 0, s * 0.06], skin: tan([0.012, 0.100, 0.076], 0.70) })));
      b.add(both((s) => ({ bone: body, at: [s * 0.124, 0.330, 0.156], skin: tan([0.104, 0.215, 0.013], 0.95) }))).put(body, 0, 0.330, -0.156, tan([0.236, 0.215, 0.013], 0.9)).add([0.230, 0.330, 0.430].map((y) => ({ bone: body, at: [0, y, 0.171] as V3, skin: tan([0.030, 0.006, 0.004], 0.4) }))).put(body, 0, 0.025, 0.158, tan([0.196, 0.110, 0.012], 0.62));
      b.put(body, 0, 0.440, -0.222, coat([0.200, 0.052, 0.052], 0.030, [0.10 * dim, 0.055 * dim, 0.026 * dim], [0.44 * dim, 0.27 * dim, 0.14 * dim], { density: 300, clump: 0.5, comb: [0, -0.6, 0.2] })).add(both((s) => ({ bone: body, at: [s * 0.110, 0.440, -0.222], skin: tan([0.012, 0.060, 0.060], 0.45) }))).add(both((s) => ({ bone: body, at: [s * 0.202, 0.440, -0.222], skin: tan([0.004, 0.044, 0.044], 1.3) })));
      for (const [, f] of k.arms) b.put(f, 0, -0.248, 0.004, tan([0.069, 0.064, 0.072], 0.85)).put(f, 0, -0.150, 0, tan([0.092, 0.060, 0.100], 0.80));
      break;
    case 'mapper': { // a soft wide hat, a lens before one eye, and a quiver full of the world on the back
      const scroll = (h: V3, m = 1) => made('plaster', h, 0.66 * m, 0.54 * m, 0.34 * m);
      b.put(hat, 0.012, on, -0.004, felt([0.262, 0.013, 0.250], ...dyed(top(who.trim), 0.60)), [0.05, 0, 0.07]).put(hat, 0.004, on + 0.056, -0.012, felt([0.180, 0.056, 0.170], ...dyed(top(who.trim), 0.70)), [-0.06, 0, 0.05]).put(hat, 0, on + 0.024, -0.008, cloth([0.186, 0.016, 0.176], ...dyed(top(who.tunic), 0.8))).put(hat, -0.186, on + 0.070, -0.050, coat([0.008, 0.080, 0.020], 0.030, [0.10, 0.10, 0.11], [0.82, 0.82, 0.84], { density: 300, comb: [0, 0.6, -0.6] }), [-0.7, 0, -0.18]);
      b.put(head, 0.084, 0.226, 0.206, bare([0.034, 0.034, 0.004], [0.30, 0.42, 0.50], { rough: 0.03, clear: 0.72 })).add([[0, 0.040, 0.044, 0.006], [0, -0.040, 0.044, 0.006], [0.040, 0, 0.006, 0.044], [-0.040, 0, 0.006, 0.044]].map(([x, y, w, h]) => ({ bone: head, at: [0.084 + x!, 0.226 + y!, 0.207] as V3, skin: forged([w!, h!, 0.006], BRASS) }))).put(head, 0.138, 0.140, 0.196, forged([0.003, 0.070, 0.003], BRASS), [0, 0, -0.16]);
      b.put(body, 0.040, 0.350, -0.215, tan([0.078, 0.200, 0.058], 0.72), [0.04, 0, 0.30]).put(body, -0.020, 0.360, 0.158, tan([0.260, 0.014, 0.006], 0.8), [0, 0, 0.95]);
      for (const [x, y, z, t, m] of [[0.070, 0.610, -0.200, 0.30, 1], [0.130, 0.585, -0.235, 0.36, 0.9], [0.100, 0.640, -0.245, 0.25, 0.95]] as const) b.put(body, x, y, z, scroll([0.021, 0.100, 0.021], m), [0.04, 0, t]).put(body, x - Math.sin(t) * 0.060, y + Math.cos(t) * 0.060, z, cloth([0.023, 0.009, 0.023], ...dyed(top('Rowanberry'), 0.9)), [0.04, 0, t]);
      b.put(body, -0.150, 0.250, 0.160, scroll([0.062, 0.046, 0.005])).put(body, -0.150, 0.250, 0.166, made('plaster', [0.030, 0.006, 0.002], 0.30, 0.12, 0.08), [0, 0, 0.5]).put(body, 0.190, 0.090, 0.160, forged([0.034, 0.034, 0.010], BRASS)).put(body, 0.190, 0.090, 0.171, bare([0.024, 0.024, 0.002], [0.75, 0.74, 0.70], { rough: 0.2 })).put(body, 0.190, 0.090, 0.174, forged([0.004, 0.018, 0.001], [1.6, 0.25, 0.15]), [0, 0, 0.6]);
      break;
    }
  }
  if (job === 'pedlar') { // a whole shop on a frame of ash wood, patches on the coat, and coins on the hat
    const [lamp, pan, kettle] = dangles as [number, number, number], ash = (h: V3, m = 1) => made('birch_planks', h, 0.46 * m, 0.32 * m, 0.17 * m), rug = (h: V3, c: readonly [number, number, number], m = 1) => knit(h, c[0] * m, c[1] * m, c[2] * m), ends = (y: number, z: number, h: number) => both((s) => ({ bone: load, at: [s * 0.330, y, z] as V3, skin: rug([0.006, h * 0.66, h * 0.66], top('Cream')) }));
    b.put(hat, 0, on, 0, felt([0.318, 0.013, 0.300], ...dyed(top('Bark'), 1.0)), [0.07, 0, 0.05]).put(hat, 0, on + 0.066, -0.008, felt([0.176, 0.066, 0.168], ...dyed(top('Bark'), 1.15)), [0, 0, 0.03]).put(hat, 0, on + 0.026, -0.006, cloth([0.184, 0.018, 0.176], ...dyed(top('Rowanberry'), 0.9))).add([-2, -1, 0, 1, 2].map((i) => ({ bone: hat, at: [i * 0.066, on + 0.020 - Math.abs(i) * 0.002, 0.176 - Math.abs(i) * 0.003] as V3, tilt: [0, 0, 0.785 * (i % 2)] as V3, skin: forged([0.019, 0.019, 0.004], [2.0, 2.05, 2.2]) })));
    for (const [x, y, z, w, h, c, t] of [[0.120, 0.250, 0.150, 0.060, 0.070, 'Rowanberry', 0.1], [-0.130, 0.400, 0.150, 0.054, 0.050, 'Cream', -0.08], [-0.070, 0.225, 0.152, 0.044, 0.048, 'Moss', 0.05]] as const) b.put(body, x, y, z, cloth([w, h, 0.005], ...dyed(top(c), 0.9)), [0, 0, t]);
    for (const [x, y, z, w, h, c, t] of [[-0.140, -0.300, 0.196, 0.066, 0.060, 'Ochre', 0.1], [0.150, -0.420, 0.206, 0.060, 0.072, 'Lake', -0.1], [0.140, -0.160, 0.186, 0.050, 0.046, 'Rose', 0.06]] as const) b.put(skirt, x, y, z, cloth([w, h, 0.006], ...dyed(top(c), 0.9)), [-0.09, 0, t]);
    b.put(body, 0, 0.560, 0.010, knit([0.140, 0.046, 0.130], ...dyed(top('Rowanberry'), 0.85))).put(body, 0.090, 0.420, 0.164, knit([0.040, 0.120, 0.010], ...dyed(top('Rowanberry'), 0.8)), [0, 0, 0.1]).add(both((s) => ({ bone: body, at: [s * 0.158, 0.370, 0.156], skin: tan([0.024, 0.215, 0.008], 0.8) }))).add(both((s) => ({ bone: body, at: [s * 0.158, 0.578, -0.010], skin: tan([0.024, 0.008, 0.166], 0.8) })));
    // the frame, a chest at the bottom, rolled rugs on top of it
    b.add(both((s) => ({ bone: load, at: [s * 0.180, 0.420, -0.030], skin: ash([0.018, 0.480, 0.020]) }))).add([0.020, 0.360, 0.700].map((y) => ({ bone: load, at: [0, y, -0.030] as V3, skin: ash([0.200, 0.016, 0.014], 0.9) }))).put(load, 0, -0.050, -0.150, ash([0.200, 0.016, 0.130], 0.85));
    b.put(load, 0, 0.115, -0.170, made('oak_planks', [0.196, 0.145, 0.116], 0.26, 0.145, 0.065)).put(load, 0, 0.268, -0.170, made('oak_planks', [0.204, 0.022, 0.124], 0.22, 0.12, 0.055)).add(both((s) => ({ bone: load, at: [s * 0.130, 0.115, -0.170], skin: tan([0.020, 0.150, 0.121], 0.6) }))).put(load, 0, 0.215, -0.292, forged([0.030, 0.036, 0.008], BRASS)).add(both((s) => ({ bone: load, at: [s * 0.184, 0.000, -0.276], skin: forged([0.024, 0.032, 0.022], BRASS) })));
    b.put(load, 0, 0.380, -0.160, rug([0.325, 0.082, 0.082], top('Rowanberry'))).add(ends(0.380, -0.160, 0.082)).add([-0.14, 0.14].map((x) => ({ bone: load, at: [x, 0.380, -0.160] as V3, skin: tan([0.016, 0.088, 0.088], 0.7) }))).put(load, 0, 0.545, -0.140, rug([0.310, 0.074, 0.074], top('Lake'), 1.3)).add(ends(0.545, -0.140, 0.074)).add([-0.13, 0.13].map((x) => ({ bone: load, at: [x, 0.545, -0.140] as V3, skin: tan([0.016, 0.080, 0.080], 0.7) }))).put(load, 0, 0.545, -0.140, rug([0.040, 0.0755, 0.0755], top('Cream'))).put(load, 0, 0.380, -0.160, rug([0.050, 0.0835, 0.0835], top('Ochre')));
    b.put(load, 0.040, 0.700, -0.130, tan([0.180, 0.080, 0.090], 1.2)).put(load, 0.040, 0.720, -0.224, tan([0.110, 0.050, 0.008], 0.8)).put(load, -0.120, 0.850, -0.100, made('plaster', [0.024, 0.110, 0.024], 0.62, 0.52, 0.34), [0.1, 0, 0.2]).put(load, -0.060, 0.860, -0.110, made('plaster', [0.022, 0.120, 0.022], 0.66, 0.56, 0.38), [-0.05, 0, -0.12]).put(load, 0.110, 0.820, -0.110, bare([0.036, 0.050, 0.036], [0.16, 0.42, 0.30], { rough: 0.06, clear: 0.2 })).put(load, 0.110, 0.880, -0.110, made('oak_planks', [0.014, 0.018, 0.014], 0.34, 0.22, 0.11));
    // a lantern on a crook, a pan and a kettle that swing with every step
    b.put(load, -0.196, 0.900, -0.020, ash([0.014, 0.200, 0.014])).put(load, -0.250, 1.080, 0.110, ash([0.014, 0.014, 0.210]), [0, -0.42, 0]).put(lamp, 0, -0.036, 0, forged([0.004, 0.040, 0.004], BRASS)).put(lamp, 0, -0.092, 0, forged([0.046, 0.014, 0.046], BRASS)).put(lamp, 0, -0.158, 0, glow([0.034, 0.052, 0.034], [1.0, 0.62, 0.22], 3.2), undefined, 'glow').add([[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => ({ bone: lamp, at: [x! * 0.038, -0.158, z! * 0.038] as V3, skin: forged([0.006, 0.056, 0.006], BRASS) }))).put(lamp, 0, -0.218, 0, forged([0.048, 0.010, 0.048], BRASS));
    b.put(pan, 0, -0.040, 0, forged([0.010, 0.080, 0.016], [0.62, 0.61, 0.64])).put(pan, 0.004, -0.180, 0, forged([0.014, 0.080, 0.080], [0.62, 0.61, 0.64])).put(pan, 0.004, -0.180, 0, forged([0.016, 0.056, 0.106], [0.62, 0.61, 0.64])).put(kettle, 0, -0.020, 0, forged([0.006, 0.030, 0.006], [0.62, 0.61, 0.64])).put(kettle, -0.010, -0.120, 0, forged([0.056, 0.060, 0.064], [2.3, 0.92, 0.46])).put(kettle, -0.010, -0.052, 0, forged([0.040, 0.012, 0.046], [2.3, 0.92, 0.46])).put(kettle, -0.010, -0.100, 0.082, forged([0.012, 0.014, 0.034], [2.3, 0.92, 0.46]), [-0.6, 0, 0]);
  }
  return { ...b, knot: { bone: head, at: [0, 0, 0] }, grip: { bone: k.arms[1]![1], at: [0, -0.300, 0.070], size: 0.34 }, pose: (m, set) => {
    const [s, , busy] = walk(m, k, set, { rate: 3.75, swing: ill ? 0.5 : 0.58, bend: 0.85, arms: ill ? 0.3 : 0.7 }), v = lash(m.strike), t = m.time;
    plaits.forEach((p, i) => set(p, -0.06 * busy + 0.05 * Math.sin(t * 1.7 + i), 0, (i ? -1 : 1) * (0.05 + Math.abs(s) * 0.10 * busy)));
    if (robed) set(skirt, -0.05 * busy - 0.3 * m.sit, 0, s * 0.05 * busy);
    if (load >= 0) { // under such a burden people lean forward, and everything on it swings along
      set(k.body, 0.12 + 0.05 * busy, s * 0.06 * busy, s * 0.03 * busy, 0, breath(m) - (k.hip - 0.12) * m.sit);
      set(load, -0.04 + 0.03 * Math.abs(s) * busy, 0, s * 0.05 * busy);
      dangles.forEach((q, i) => set(q, -0.08 + 0.10 * Math.sin(t * 1.9 + i * 2) + 0.30 * s * busy * (i % 2 ? -1 : 1), 0, 0.06 * Math.sin(t * 1.4 + i) + 0.22 * s * busy));
    }
    if (m.graze > 0.01) { // in bed, on the back, with the feet where it got in
      const z = m.graze, deep = Math.sin(t * 1.15 + m.seed * 6);
      set(k.root, -1.5708 * z, 0, 0, 0, 0.165 * z, -0.16 * z); set(k.body, -0.02 * z, 0, 0, 0, 0, 0.012 * deep * z); set(head, 0.16 * z, 0.35 * Math.sin(m.seed * 40) * z, 0);
      k.arms.forEach(([a, f], i) => { const d = i ? -1 : 1; set(a, -0.42 * z + 0.02 * deep, d * -0.35 * z, d * 0.05); set(f, -1.15 * z, 0, d * -0.35 * z); });
      k.legs.forEach(([l, q], i) => { set(l, -0.06 * i * z, 0, (i ? -1 : 1) * 0.04); set(q, 0.10 * i * z, 0, 0); });
      return;
    }
    if (ill) { // like all of the walking dead, with a tilt of the head towards the moon
      const up = 0.25 + 0.75 * m.ire, sway = Math.sin(t * 1.2 + m.seed * 7);
      set(k.body, 0.08, s * 0.08 * busy, 0.05 + s * 0.04 * busy, 0, breath(m) - (k.hip - 0.12) * m.sit);
      look(m, k, set, 0.20 + sway * 0.05, -0.10);
      set(jaw, 0.10 + 0.08 * sway + 0.3 * Math.max(0, v), 0, 0);
      k.arms.forEach(([a, f], i) => { const d = i ? -1 : 1; set(a, -1.30 * up + 0.10 * sway * d - 0.75 * Math.max(0, v) - 0.5 * Math.min(0, v), d * -0.08, d * 0.05); set(f, -0.25 - 0.12 * d * sway, 0, 0); });
      return;
    }
    // talks with its hands while somebody trades with it, and wipes its forehead now and then
    const talk = m.beg * (1 - busy), chat = Math.sin(t * 7.3 + m.seed * 9) * Math.max(0, Math.sin(t * 1.3 + m.seed * 4)), wipe = Math.max(0, Math.sin(t * 0.23 + m.seed * 40)) ** 24 * (1 - busy) * (1 - m.beg) * (1 - m.sit);
    look(m, k, set, m.beg * 0.08 * Math.sin(t * 1.1 + m.seed * 5), 0.03 * chat * talk - (load < 0 ? 0 : 0.10) + 0.34 * m.sit * (0.85 + 0.15 * Math.sin(t * 1.1)));
    set(jaw, 0.02 + 0.22 * Math.max(0, chat) * talk + 0.35 * m.ire * Math.max(0, Math.sin(t * 9)), 0, 0);
    // at work: up with the tool, down with it, and the back goes along
    const lift = Math.max(0, v), blow = Math.max(0, -v) * 2;
    if (v && load < 0) set(k.body, 0.05 * busy - 0.07 * lift + 0.26 * blow, 0.16 * lift - 0.10 * blow, 0, 0, breath(m) - 0.03 * blow - (k.hip - 0.12) * m.sit);
    if (talk > 0.02 || wipe > 0.02 || m.ire > 0.02 || m.held || v) k.arms.forEach(([a, f], i) => {
      const d = i ? -1 : 1, g = talk * (0.55 + 0.35 * Math.sin(t * 2.2 + i * 2.4)), w = i && !m.held ? wipe : 0, h = m.held && i ? 1 : 0, up = i ? lift : 0, dn = i ? blow : 0;
      set(a, -d * s * 0.42 * busy * (1 - m.ire) - 0.55 * g - 2.05 * w - 2.5 * m.ire - 0.75 * h - 1.10 * up + 0.30 * dn, 0, d * (0.08 + 0.25 * m.ire) - w * 0.35 * d); set(f, -0.18 - 0.95 * g - 1.25 * w + 0.6 * m.ire * Math.sin(t * 11 + i) * 0.4 - 0.75 * h - 0.45 * up + 0.55 * dn, 0, -d * 0.35 * g);
    });
  } };
}
/** One that the moon has touched. */
export const sick = (n: number): Body => settler(n, true);
const people = Array.from({ length: SORTS }, (_, i) => settler(i)), pedlars = [settler(SORTS), settler(SORTS + 1)];
export const FOLK_BODIES = { settler: people[0]!, pedlar: pedlars[0]! };
export const FOLK_LOOKS = { settler: people, pedlar: pedlars };
