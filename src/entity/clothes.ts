import { mat } from '../data/materials.ts';
import { WINGS } from '../game/items.ts';
import type { Skin } from '../render/fur.ts';
import { tone } from '../render/models.ts';
import { Builder, bare, both, coat, forged, type Bone, type Piece, type V3 } from './body.ts';
import { BEARDS, CLOTHS, EYES, HAIRS, HATS, SKINS, TINTS, TWEEDS, WEARS, has, type Look } from './look.ts';

/**
 * The bones of a person. The last ones only carry something on those who have long hair, a skirt or a cloak: a closed skirt hangs from one
 * bone, the tails of a coat from one for each leg.
 */
export const ROOT = 0, HIPS = 1, HEAD = 2, ARM_R = 3, ARM_L = 4, LEG_R = 5, LEG_L = 6, HAND = 7, TAIL = 8, PLAIT_R = 9, PLAIT_L = 10, SKIRT = 11, FLAP_R = 12, FLAP_L = 13, CLOAK = 14, TRAIN = 15, HAND_L = 16, FAN = 17;
/**
 * A wing is a fan of ribs that start at the shoulder: the first is the front edge of the open wing, and each of the others hangs from the one
 * before. Between two of them is the bone of the skin that joins them. The right wing comes first, from FAN on, and then the left one.
 */
export const RIBS = 5, WING = RIBS * 2 - 1, BONES = FAN + WING * 2;
/** Heights of the hips above the ground, and of the shoulders above the hips. */
export const HIP = 0.78, SHOULDER = 0.56;

/** One storey of the trunk: from where to where above the hips, and how far it reaches to the sides and to the front, at the bottom and at the top. */
interface Tier { y0: number; y1: number; x: [number, number]; z: [number, number] }
interface Frame { tiers: Tier[]; /** Where a belt goes. */ waist: number; /** How far out the arms and legs are, and half their width and depth. */ arm: number; sleeve: [number, number]; leg: number; thigh: [number, number]; /** Half the width of the head. */ face: number; bones: Bone[] }
const frame = (f: Omit<Frame, 'bones'>): Frame => {
  const b = new Builder();
  b.bone(-1, 0, 0, 0); b.bone(ROOT, 0, HIP, 0); b.bone(HIPS, 0, 0.64, 0);
  b.bone(HIPS, -f.arm, SHOULDER, 0); b.bone(HIPS, f.arm, SHOULDER, 0);
  b.bone(ROOT, -f.leg, HIP, 0); b.bone(ROOT, f.leg, HIP, 0);
  b.bone(ARM_R, 0, -0.545, 0);
  b.bone(HEAD, 0, 0.345, -0.200); b.bone(HEAD, -0.186, 0.130, 0.120); b.bone(HEAD, 0.186, 0.130, 0.120);
  b.bone(HIPS, 0, 0, 0); b.bone(HIPS, 0, 0, 0); b.bone(HIPS, 0, 0, 0);
  b.bone(HIPS, 0, 0.610, -0.150); b.bone(CLOAK, 0, -0.36, 0);
  b.bone(ARM_L, 0, -0.545, 0);
  for (const s of [-1, 1]) { let rib = b.bone(HIPS, s * 0.125, 0.545, -f.tiers.at(-1)!.z[1] - 0.052); for (let i = 1; i < RIBS; i++) { b.bone(rib, 0, 0, 0); rib = b.bone(rib, 0, 0, 0); } }
  return { ...f, bones: b.bones };
};
const MAN = frame({ tiers: [{ y0: 0, y1: 0.64, x: [0.212, 0.226], z: [0.127, 0.132] }], waist: 0.085, arm: 0.306, sleeve: [0.079, 0.085], leg: 0.112, thigh: [0.104, 0.114], face: 0.190 });
const WOMAN = frame({ tiers: [{ y0: 0, y1: 0.212, x: [0.198, 0.171], z: [0.122, 0.108] }, { y0: 0.204, y1: 0.638, x: [0.171, 0.191], z: [0.108, 0.124] }], waist: 0.206, arm: 0.262, sleeve: [0.065, 0.072], leg: 0.100, thigh: [0.093, 0.104], face: 0.184 });
export const frameOf = (l: Look) => (l.frame === 1 ? WOMAN : MAN);

/** What the trunk is like between two heights: the middle, half the height, width and depth, how it is cut, and how far its front leans back. */
interface Slice { y: number; h: number; x: number; z: number; cut: V3; lean: number }
/** Goes through the storeys of the trunk between two heights. The lowest reaches as far down as anyone asks, the uppermost as far up. */
function slices(f: Frame, y0: number, y1: number, out = 0): Slice[] {
  const list: Slice[] = [];
  f.tiers.forEach((t, i) => {
    const a = i ? Math.max(y0, t.y0) : y0, e = i < f.tiers.length - 1 ? Math.min(y1, t.y1) : y1;
    if (e - a < 0.006) return;
    const at = (w: [number, number], y: number) => w[0] + ((w[1] - w[0]) * (y - t.y0)) / (t.y1 - t.y0) + out, xa = at(t.x, a), xe = at(t.x, e), za = at(t.z, a), ze = at(t.z, e);
    list.push({ y: (a + e) / 2, h: (e - a) / 2, x: (xa + xe) / 2, z: (za + ze) / 2, cut: [(xa - xe) / (xa + xe), (za - ze) / (za + ze), 0], lean: Math.atan((ze - za) / (e - a)) });
  });
  return list;
}
const FLAT: V3 = [0, 0, 0];

// ------------------------------------------------------------------ cloth

type Make = (half: V3, o?: Partial<Skin>) => Skin;
/** Woven, knitted or tanned: a texture brought to a colour. `fine` repeats it more often than on blocks. */
const cloth = (half: V3, tex: string, r: number, g: number, b: number, fine: number, o: Partial<Skin> = {}): Skin => bare(half, tone(tex, r, g, b).color as V3, { layer: mat(tex), wool: fine, round: Math.min(...half) * 0.32, ...o });
const spun = (tex: string, fine: number) => ([r, g, b]: V3, k = 1): Make => (half, o) => cloth(half, tex, r * k, g * k, b * k, fine, o);
/** Stocking stitch, twill, and blankets. */
const yarn = spun('knit', 5.5), linen = spun('weave', 7), felted = spun('wool', 2.6);
const tan = (half: V3, k = 1, o?: Partial<Skin>) => cloth(half, 'leather', 0.27 * k, 0.110 * k, 0.041 * k, 3.4, o);
const hide = (k: number): Make => (half, o) => tan(half, k, o);
const fleece = (half: V3, fur = 0.034): Skin => coat(half, fur, [0.42, 0.37, 0.28], [0.86, 0.80, 0.68], { density: 420, wool: 0.75, clump: 0.6, round: Math.min(...half) * 0.7, comb: [0, 0.1, 0] });
const METAL: Record<string, V3> = { copper: [2.7, 1.16, 0.6], iron: [1.85, 1.86, 1.92], gold: [3.4, 2.3, 0.75] };
const metal = (half: V3, kind: string, k = 1): Skin => bare(half, (METAL[kind] ?? METAL.iron!).map((c) => c * k) as V3, { layer: mat('metal'), wool: 0.9, round: Math.min(...half) * 0.35 });
const horn = (half: V3): Skin => bare(half, [0.50, 0.36, 0.20], { rough: 0.4 });
const mixed = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const CREAM: V3 = [0.62, 0.57, 0.47];
/** Skin in this light, `k` times as bright. */
const flesh = ([r, g, b]: V3, k = 1): Make => (half, o) => bare(half, [r * 0.82 * k, g * 0.77 * k, b * 0.72 * k], { tip: [r * k, g * k, b * k], rough: 0.76, clump: 0.10, ...o });

export interface Outfit { pieces: Piece[]; /** Pieces from here on are too small to be seen from afar. */ from: number; /** The bones that carry something. */ used: number[]; /** Wears a closed skirt, and takes shorter steps. */ skirted: boolean; /** Wears wings. */ winged: boolean }

const loose: Skin = { ...bare([0, 0, 0], FLAT), cut: [0, 0, 0] };
/** Cloth around the legs gives way to them: it opens, the further down the more, by `along` to the front and the back and by `aside` to the sides. */
export function giveWay(p: Piece, along: number, aside: number): Skin {
  const s = p.skin, c = s.cut ?? FLAT, [hx, hy, hz] = s.half, top = Math.max(0, -p.at[1] - hy), low = Math.max(0, hy - p.at[1]), half: V3 = loose.half, cut: V3 = loose.cut!;
  Object.assign(loose, s);
  for (const [i, k, w] of [[0, aside, hx], [2, along, hz]] as const) { const j = i >> 1, a = w * (1 - c[j]!) + top * k, e = w * (1 + c[j]!) + low * k; half[i] = (a + e) / 2; cut[j] = (e - a) / (a + e); }
  half[1] = hy; cut[2] = c[2];
  loose.half = half; loose.cut = cut;
  return loose;
}
const taut: Skin = { ...loose, half: [0, 0, 0] };
/** The skin between two ribs of a wing that are `step` radians apart. */
export function spanned(p: Piece, step: number): Skin {
  const s = p.skin, { half } = taut;
  Object.assign(taut, s);
  half[0] = 0.002 - p.at[1] * Math.tan(step / 2); half[1] = s.half[1]; half[2] = s.half[2];
  taut.half = half;
  return taut;
}

/** How long the ribs of a wing are. */
const SPAN: readonly number[] = [1.16, 1.24, 1.13, 0.96, 0.76];

/** Everything on and of a person who wears this gear (helmet, chest, legs, boots) over their own clothes. */
export function dressed(gear: readonly (string | null)[], look: Look): Outfit {
  const b = new Builder(), tiny: Piece[] = [], winged = gear[1] === WINGS, [hood, , legs, boots] = gear, chest = winged ? null : gear[1], f = frameOf(look), woman = look.frame === 1, wear = WEARS[look.wear]!, W = f.waist, bust = f.tiers.at(-1)!, bx = bust.x[1], bz = bust.z[1], hx = f.tiers[0]!.x[0], hz = f.tiers[0]!.z[0], k = bx / 0.222;
  const top = CLOTHS[look.top]!.rgb, low = TWEEDS[look.legs]!.rgb, trim = CLOTHS[look.trim]!.rgb, light = SKINS[look.skin]!, knit = yarn(top), rib = yarn(top, 0.76), weave = linen(top), tweed = linen(low), sash = linen(trim), sheet = linen(CREAM), skin = flesh(light);
  const detail = (bone: number, x: number, y: number, z: number, s: Skin, tilt?: V3) => { tiny.push({ bone, at: [x, y, z], tilt, skin: s }); };
  /** Cloth all around the trunk, `out` metres away from it. */
  const wrap = (make: Make, y0: number, y1: number, out = 0, o?: Partial<Skin>) => { for (const s of slices(f, y0, y1, out)) b.put(HIPS, 0, s.y, 0, make([s.x, s.h, s.z], { cut: s.cut, ...o })); };
  /** A flat piece on the front (1) or the back (-1) of the trunk. */
  const panel = (side: number, make: Make, x: number, wide: number, y0: number, y1: number, lift = 0.004, thick = 0.014) => { for (const s of slices(f, y0, y1)) b.put(HIPS, x, s.y, side * (s.z + lift), make([wide, s.h, thick]), [side * s.lean, 0, 0]); };
  const deep = (y: number) => slices(f, y - 0.004, y + 0.004)[0]!.z, scarf = has(look, 'Scarf'), cloak = has(look, 'Cloak') && !winged; // wings leave no room for anything else on the back
  const belt = (make: Make, y: number, half: number, out: number) => { wrap(make, y - half, y + half, out); b.put(HIPS, 0, y, deep(y) + out + 0.003, metal([0.034, half + 0.004, 0.007], 'copper')); };

  // ---- trunk

  /**
   * A skirt hangs down from the hips by `long` metres and gets wider by `flare`. It is one box that opens as far as the legs need it to, see
   * giveWay. A coat has two halves, one for each leg.
   */
  let covered = false;
  const skirt = (make: Make, long: number, flare: number, folds: number, hem: Make | null, coat = false) => {
    if (legs) return; // armour goes over trousers
    covered = true;
    const x0 = hx + 0.006, z0 = hz + 0.007, up = 0.02, part = (bone: number, at: number, half: number, more: number, mk: Make, a: number, e: number, out: number, o?: Partial<Skin>) => {
      const wide = (y: number, w: number) => w + (flare * (up - y)) / (long + up) + out, xa = wide(a, half), xe = wide(e, half), za = wide(a, z0) + more, ze = wide(e, z0) + more;
      b.put(bone, at, (a + e) / 2, 0, mk([(xa + xe) / 2, (e - a) / 2, (za + ze) / 2], { round: 0.014, cut: [(xa - xe) / (xa + xe), (za - ze) / (za + ze), folds], ...o }), undefined, 'hem');
    };
    const half = (bone: number, at: number, wide: number, more = 0) => { part(bone, at, wide, more, make, -long, up, 0); if (hem) part(bone, at, wide, more, hem, -long - 0.002, -long + 0.022, 0.003, { round: 0.006 }); };
    if (coat) { half(FLAP_R, -x0 / 2 - 0.004, x0 / 2 - 0.004); half(FLAP_L, x0 / 2 + 0.004, x0 / 2 - 0.004, 0.003); } else half(SKIRT, 0, x0);
  };
  if (wear === 'Traveller') {
    wrap(knit, 0, 0.64, 0, { round: 0.045 });
    if (!chest) { // a leather waistcoat, open in front
      const gap = 0.046 * k;
      for (const s of slices(f, 0.108, 0.585, 0.013)) b.add(both((e) => ({ bone: HIPS, at: [(e * (s.x + gap)) / 2, s.y, 0], skin: tan([(s.x - gap) / 2, s.h, s.z], 1, { cut: [s.cut[0], s.cut[1], 0], round: 0.012 }) })));
      panel(-1, hide(0.94), 0, gap + 0.012, 0.112, 0.580, 0.001);
      for (const y of woman ? [0.290, 0.375, 0.460] : [0.24, 0.35, 0.46]) { const z = deep(y) + 0.018; detail(HIPS, 0, y, z, tan([0.052 * k, 0.008, 0.005], 0.45)); detail(HIPS, 0.036 * k, y, z + 0.006, horn([0.011, 0.011, 0.007])); }
    }
    belt(hide(0.42), W, 0.026, chest ? 0.011 : 0.017);
    if (!scarf) b.put(HIPS, 0, 0.625, -0.01, fleece([0.150 * k, 0.040, bz - 0.005], 0.045));
  } else if (wear === 'Jumper') {
    wrap(knit, 0, 0.64, 0, { round: 0.045 });
    wrap(rib, -0.012, 0.048, 0.006);
    if (!chest) {
      wrap(rib, 0.425, 0.527, 0.0020);
      wrap(yarn(trim), 0.415, 0.427, 0.0035); wrap(yarn(trim), 0.525, 0.537, 0.0035);
      for (let i = -3; i <= 3; i++) for (const s of [1, -1]) detail(HIPS, i * 0.058 * k, 0.476, s * (deep(0.476) + 0.001), yarn(trim)([0.016, 0.016, 0.003]), [0, 0, 0.785]);
    }
    if (!scarf) b.put(HIPS, 0, 0.624, 0, rib([0.138 * k, 0.032, bz + 0.014], { round: 0.028 }));
  } else if (wear === 'Shirt') {
    wrap(weave, 0, 0.64, 0, { round: 0.040 });
    if (!chest) {
      panel(1, linen(top, 1.08), 0, 0.016, W + 0.02, 0.605, 0.0005, 0.004);
      for (const y of woman ? [0.29, 0.37, 0.45, 0.53] : [0.20, 0.30, 0.40, 0.50]) detail(HIPS, 0, y, deep(y) + 0.005, horn([0.007, 0.007, 0.004]));
      for (const s of [1, -1]) { panel(1, hide(0.62), s * 0.112 * k, 0.017, W + 0.01, 0.63, 0.002, 0.005); panel(-1, hide(0.62), s * 0.090 * k, 0.017, W + 0.01, 0.63, 0.002, 0.005); detail(HIPS, s * 0.112 * k, W + 0.050, deep(W + 0.05) + 0.008, metal([0.013, 0.010, 0.004], 'copper')); }
      if (!scarf) for (const s of [1, -1]) b.put(HIPS, s * 0.052, 0.607, bz + 0.007, linen(top, 1.12)([0.050, 0.021, 0.008]), [0, 0, s * 0.36]);
    }
    wrap(tweed, -0.02, W + 0.026, 0.006, { round: 0.020 });
  } else if (wear === 'Dungarees') {
    wrap(knit, 0, 0.64, 0, { round: 0.045 });
    wrap(tweed, -0.02, woman ? 0.226 : 0.185, 0.007, { round: 0.020 });
    if (!chest) {
      const y0 = woman ? 0.215 : 0.175;
      panel(1, tweed, 0, 0.142 * k, y0, 0.505, 0.002, 0.012); panel(1, linen(low, 1.22), 0, 0.062, 0.345, 0.440, 0.011, 0.006);
      for (const s of [1, -1]) { panel(1, tweed, s * 0.118 * k, 0.021, 0.49, 0.645, 0.004, 0.009); panel(-1, tweed, s * 0.100 * k, 0.021, y0, 0.645, 0.003, 0.009); detail(HIPS, s * 0.118 * k, 0.483, deep(0.483) + 0.016, metal([0.013, 0.013, 0.005], 'copper')); }
      for (const y of [0.09, 0.15]) detail(HIPS, slices(f, y, y + 0.01)[0]!.x + 0.009, y, 0.03, metal([0.004, 0.009, 0.009], 'copper'));
    }
    if (!scarf) b.put(HIPS, 0, 0.622, 0, rib([0.130 * k, 0.030, bz + 0.010], { round: 0.026 }));
  } else if (wear === 'Tunic') {
    wrap(weave, legs ? 0 : -0.05, 0.64, 0, { round: 0.034 });
    if (!chest) {
      panel(1, sash, 0, 0.011, 0.44, 0.60, 0.0015, 0.005);
      for (const y of [0.47, 0.52, 0.57]) detail(HIPS, 0, y, deep(y) + 0.007, tan([0.028, 0.005, 0.003], 0.5), [0, 0, 0.35]);
      if (!scarf) wrap(sash, 0.594, 0.634, 0.004);
    }
    belt(hide(0.45), W + 0.012, 0.026, 0.010);
    b.put(HIPS, 0.066, W - 0.070, deep(W - 0.07) + 0.018, tan([0.014, 0.066, 0.005], 0.45), [-0.16, 0, 0.10]);
    skirt(weave, 0.215, 0.024, 10, sash);
  } else if (wear === 'Dress') {
    wrap(weave, legs ? 0 : -0.05, 0.64, 0, { round: 0.034 });
    if (!chest) {
      for (const y of [0.33, 0.41, 0.49]) detail(HIPS, 0, y, deep(y) + 0.002, sheet([0.009, 0.009, 0.005]));
      if (!scarf) for (const s of [1, -1]) b.put(HIPS, s * 0.060, 0.604, bz + 0.005, sheet([0.060, 0.025, 0.010], { round: 0.010 }), [0, 0, s * 0.20]);
    }
    const back = -deep(W) - 0.019;
    wrap(sash, W - 0.030, W + 0.030, 0.008);
    b.add(both((s) => ({ bone: HIPS, at: [s * 0.046, W + 0.006, back], tilt: [0, 0, s * 0.30], skin: sash([0.040, 0.027, 0.012]) }))).add(both((s) => ({ bone: HIPS, at: [s * 0.030, W - 0.092, back - 0.016], tilt: [0.14, 0, s * 0.16], skin: sash([0.015, 0.080, 0.005]) }))).put(HIPS, 0, W + 0.004, back - 0.010, sash([0.013, 0.016, 0.012]));
    skirt(weave, 0.420, 0.058, 13, sheet);
  } else { // a long coat, open at the top
    wrap(weave, legs ? 0 : -0.05, 0.64, 0.003, { round: 0.034 });
    if (!chest) {
      panel(1, sash, 0, 0.038, 0.36, 0.62, 0.0045, 0.004);
      for (const s of [1, -1]) {
        b.put(HIPS, s * 0.060, 0.490, deep(0.49) + 0.011, linen(top, 0.80)([0.028, 0.130, 0.009]), [slices(f, 0.4, 0.6)[0]!.lean, 0, s * -0.16]);
        for (const y of woman ? [0.27, 0.34] : [0.18, 0.27, 0.36]) detail(HIPS, s * 0.060, y, deep(y) + 0.008, metal([0.012, 0.012, 0.007], 'copper'));
      }
    }
    if (!scarf) b.put(HIPS, 0, 0.612, -0.012, linen(top, 0.80)([0.172 * k, 0.048, bz + 0.012], { round: 0.022 }));
    belt(linen(top, 0.70), W + 0.004, 0.026, 0.011);
    skirt(weave, 0.435, 0.040, 5, null, true);
    if (!legs) for (const s of [1, -1]) tiny.push({ bone: s < 0 ? FLAP_R : FLAP_L, at: [s * 0.125, -0.085, hz + 0.030], tilt: [-0.09, 0, 0], skin: linen(top, 0.80)([0.052, 0.020, 0.006]) });
  }
  if (!covered || wear === 'Long coat') wrap(tweed, -0.025, 0.060, -0.008, { round: 0.012 });

  // ---- arms hang down from the shoulder

  const [ax, az] = f.sleeve, gloves = has(look, 'Gloves'), slim: V3 = [-0.05, -0.05, 0];
  for (const [bone, s] of [[ARM_R, -1], [ARM_L, 1]] as const) {
    const ring = (make: Make, y0: number, y1: number, out = 0, o?: Partial<Skin>) => { b.put(bone, 0, (y0 + y1) / 2, 0, make([ax + out, (y1 - y0) / 2, az + out], o)); };
    if (wear === 'Shirt') { ring(weave, -0.250, 0.055, 0, { round: 0.030 }); ring(linen(top, 1.10), -0.292, -0.238, 0.007); ring(skin, -0.475, -0.270, -0.010, { round: 0.026, cut: slim }); }
    else if (wear === 'Dress') { ring(weave, -0.135, 0.062, 0.010, { round: 0.030, cut: [0.06, 0.06, 26] }); ring(sash, -0.150, -0.128, 0.004); ring(skin, -0.475, -0.130, -0.008, { round: 0.026, cut: slim }); }
    else {
      ring(wear === 'Tunic' || wear === 'Long coat' ? weave : knit, -0.445, 0.055, 0, { round: 0.032, cut: slim });
      if (wear === 'Traveller') b.put(bone, 0, -0.440, 0, fleece([ax + 0.003, 0.024, az + 0.003]));
      else if (wear === 'Tunic') ring(sash, -0.462, -0.424, 0.003);
      else if (wear === 'Long coat') ring(linen(top, 0.80), -0.462, -0.375, 0.006);
      else ring(rib, -0.466, -0.420, 0.001);
    }
    if (gloves) {
      b.put(bone, 0, -0.530, 0, tan([ax - 0.008, 0.075, az - 0.008], 1.1, { round: 0.028 })).put(bone, s * -(ax - 0.032), -0.515, az - 0.012, tan([0.022, 0.038, 0.024], 1.05), [0.35, 0, 0]);
      if (wear === 'Shirt' || wear === 'Dress') ring(hide(0.9), -0.472, -0.432, -0.001);
    } else b.put(bone, 0, -0.528, 0, skin([ax - 0.014, 0.070, az - 0.014], { round: 0.028 })).put(bone, s * -(ax - 0.033), -0.512, az - 0.017, skin([0.019, 0.035, 0.020]), [0.35, 0, 0]);
  }

  // ---- legs

  const [lx, lz] = f.thigh, thin = wear === 'Dress' && !legs ? 0.012 : 0, warm = wear === 'Traveller' || wear === 'Long coat';
  for (const bone of [LEG_R, LEG_L]) {
    if (covered) b.put(bone, 0, -0.305, 0, (thin ? yarn(low) : tweed)([lx - 0.012, 0.275, lz - 0.012], { round: 0.030, cut: [0.03, 0.03, 0] })); // stays below cloth that turns with the trunk
    else b.put(bone, 0, -0.27, 0, tweed([lx, 0.31, lz], { round: 0.030, cut: [-0.03, -0.03, 0] }));
    if (!boots) {
      const o = thin * 0.6;
      b.put(bone, 0, -0.610, 0, tan([lx + 0.006 - o, 0.135, lz + 0.006 - o], 0.55, { round: 0.028, cut: [-0.03, -0.03, 0] })).put(bone, 0, -0.705, lz + 0.026 - o, tan([lx + 0.003 - o, 0.050, 0.068], 0.55, { round: 0.03 }));
      b.put(bone, 0, -0.470, 0, warm ? fleece([lx + 0.012, 0.024, lz + 0.012]) : tan([lx + 0.013 - o, 0.020, lz + 0.013 - o], 0.72));
      if (!warm) for (const y of [-0.53, -0.58, -0.63]) detail(bone, 0, y, lz + 0.009 - o, tan([0.030, 0.005, 0.004], 1.3));
    }
    b.put(bone, 0, -0.765, 0.035, bare([lx + 0.008, 0.015, lz + 0.062], [0.020, 0.015, 0.012], { rough: 0.6 }));
  }

  // ---- what they carry along

  const long = HAIRS[look.hair] === 'Long', beside = hx + (covered ? 0.020 : 0.004);
  if (has(look, 'Satchel')) {
    b.put(HIPS, beside + 0.046, 0.005, -0.015, tan([0.040, 0.105, 0.118], 0.75)).put(HIPS, beside + 0.054, 0.062, -0.015, tan([0.042, 0.054, 0.124], 0.95)); detail(HIPS, beside + 0.096, 0.012, -0.015, metal([0.005, 0.018, 0.016], 'copper'));
    for (const s of [1, -1]) if (s > 0 || !cloak) b.put(HIPS, 0.02 * k, 0.345, s * (chest ? 0.176 : bz + 0.022), tan([0.018, 0.355, 0.005], 0.45), [0, 0, woman ? 0.58 : 0.62]);
  }
  if (has(look, 'Bedroll') && !cloak && !winged) {
    const y = long ? 0.40 : 0.545, z = -bz - 0.092;
    b.put(HIPS, 0, y, z, felted(trim)([0.205 * (k + 1) * 0.5, 0.076, 0.076], { round: 0.06 })).add(both((s) => ({ bone: HIPS, at: [s * 0.112, y, z], skin: tan([0.014, 0.082, 0.082], 0.4, { round: 0.06 }) })));
  }
  if (scarf) {
    b.put(HIPS, 0, 0.618, -0.002, yarn(trim)([0.170 * k, 0.038, bz + 0.032], { round: 0.032 })).put(HIPS, 0, 0.590, 0.004, yarn(trim, 0.84)([0.158 * k, 0.026, bz + 0.038], { round: 0.024 }), [0, 0, 0.07]);
    if (!chest) b.put(HIPS, 0.080 * k, 0.480, bz + 0.030, yarn(trim)([0.036, 0.115, 0.012]), [-0.05, 0, 0.06]).put(HIPS, 0.074 * k, 0.362, bz + 0.024, strands([0.034, 0.006, 0.008], 0.036, trim));
  }
  if (cloak) {
    const x = bx + 0.034, falls = 11;
    b.put(CLOAK, 0, -0.175, -0.012, sash([x, 0.195, 0.014], { cut: [0.07, 0, falls] })).put(TRAIN, 0, -0.165, -0.012, sash([x + 0.032, 0.185, 0.013], { cut: [0.06, 0, falls] })).put(TRAIN, 0, -0.342, -0.012, linen(trim, 0.6)([x + 0.048, 0.012, 0.016]));
    b.put(HIPS, 0, 0.618, -0.020, sash([x - 0.010, 0.034, bz + 0.024], { round: 0.022 })); detail(HIPS, 0, 0.600, bz + 0.010, metal([0.020, 0.020, 0.007], 'copper'));
  }
  if (winged) { // what dragons leave behind: dark ribs with claws, and skin that lets the sun through, on straps over the shoulders
    const back = -bz - 0.030, out = wear === 'Traveller' || wear === 'Long coat' ? 0.019 : 0.009, x = 0.122 * k;
    const rib = (half: V3, c = 1, o?: Partial<Skin>): Skin => bare(half, [0.088 * c, 0.060 * c, 0.092 * c], { rough: 0.42, round: Math.min(...half) * 0.7, ...o }), claw = (half: V3): Skin => bare(half, [0.44, 0.34, 0.24], { rough: 0.35, round: Math.min(...half) * 0.6, cut: [-0.45, -0.45, 0] });
    const web = (half: V3, c: number, cut: V3): Skin => bare(half, tone('leather', 0.25 * c, 0.105 * c, 0.170 * c).color as V3, { layer: mat('leather'), wool: 0.9, thin: true, rough: 0.5, round: 0.003, cut });
    for (const [side, s] of [[0, -1], [1, 1]] as const) {
      SPAN.forEach((long, i) => {
        const bone = FAN + side * WING + i * 2, r = 0.0175 - i * 0.0016, next = SPAN[i + 1];
        b.put(bone, 0, -long / 2, 0, rib([r, long / 2, r], 1, { cut: [-0.32, -0.32, 0] })).put(bone, 0, -long - 0.024, 0, claw([r * 0.66, 0.036, r * 0.66]));
        if (next) { const from = 0.045, to = Math.min(long, next) * 0.955; b.put(bone + 1, 0, -(from + to) / 2, 0, web([0.1, (to - from) / 2, 0.0035], 1 - i * 0.05, [(to - from) / (to + from), 0, 0]), undefined, 'web'); }
      });
      b.put(HIPS, s * 0.125, 0.545, back - 0.020, rib([0.036, 0.046, 0.034], 1.2, { round: 0.024 })).put(HIPS, s * x, 0.640, -0.012, tan([0.021, 0.010, bz + 0.026], 0.5));
      panel(1, hide(0.5), s * x, 0.020, W + 0.06, 0.645, out, 0.006); panel(-1, hide(0.5), s * x, 0.020, 0.40, 0.645, 0.006, 0.006);
    }
    b.put(HIPS, 0, 0.520, back, tan([0.112, 0.062, 0.016], 0.62, { round: 0.012 }));
    panel(1, hide(0.5), 0, x, 0.400, 0.436, out + 0.003, 0.006); detail(HIPS, 0, 0.418, deep(0.418) + out + 0.011, metal([0.022, 0.026, 0.005], 'copper'));
  }

  // ---- head

  face(b, detail, look, f);
  crown(b, detail, look, f, hood === 'crown' ? 'bare' : hood ? 'hood' : look.hat ? 'hat' : 'bare', sash);
  if (hood === 'crown') wearCrown(b); else if (hood === 'turtle_hood') wearShell(b); else if (hood) wearHood(b, hood); else hat(b, detail, look, sash, trim);

  // ---- armour

  if (chest) wearCoat(b, chest, f);
  if (legs) for (const bone of [LEG_R, LEG_L]) b.put(bone, 0, -0.165, 0, plate([lx + 0.009, 0.150, lz + 0.009], legs)).put(bone, 0, -0.345, lz - 0.010, plate([lx - 0.034, 0.056, 0.026], legs, 0.85));
  if (boots) for (const bone of [LEG_R, LEG_L]) {
    b.put(bone, 0, -0.600, 0, plate([lx + 0.017, 0.150, lz + 0.017], boots)).put(bone, 0, -0.705, lz + 0.031, plate([lx + 0.012, 0.054, 0.076], boots, 0.92));
    if (boots.startsWith('hide')) b.put(bone, 0, -0.445, 0, fleece([lx + 0.020, 0.024, lz + 0.020]));
  }
  const from = b.pieces.length;
  b.add(tiny);
  return { pieces: b.pieces, from, used: [...new Set([HIPS, HEAD, ARM_R, ARM_L, LEG_R, LEG_L, ...b.pieces.map((p) => p.bone)])], skirted: covered && wear !== 'Long coat', winged };
}

// ------------------------------------------------------------------ the face

type Detail = (bone: number, x: number, y: number, z: number, s: Skin, tilt?: V3) => void;
/** Threads hanging down, as at the end of a scarf. */
const strands = (half: V3, long: number, c: V3): Skin => coat(half, long, [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6], c, { density: 200, clump: 0.7, comb: [0, -1, 0], round: 0.004 });
const PUPIL: V3 = [0.006, 0.005, 0.005];

function face(b: Builder, detail: Detail, look: Look, f: Frame) {
  const light = SKINS[look.skin]!, woman = look.frame === 1, tint = TINTS[look.tint]!, W = f.face, deeper = (k: number) => flesh(light, k);
  b.put(HEAD, 0, 0.195, 0, flesh(light)([W, 0.195, 0.186], { round: 0.045 }));
  b.add(both((s) => ({ bone: HEAD, at: [s * (W + 0.008), 0.190, 0.005], skin: deeper(0.92)([0.017, 0.040, 0.027]) })));
  b.put(HEAD, 0, woman ? 0.160 : 0.158, woman ? 0.199 : 0.203, deeper(1.07)(woman ? [0.020, 0.033, 0.020] : [0.026, 0.042, 0.026]));
  // eyes: white, iris, pupil, a glint, and lashes above; the lid only shows while they blink
  const iris = EYES[look.eyes]!.rgb, lash: V3 = [0.018, 0.012, 0.010], x = 0.083, y = 0.206, h = 0.032;
  b.add(both((s) => ({ bone: HEAD, at: [s * x, y, 0.1845], skin: bare([0.037, h, 0.004], [0.66, 0.64, 0.60], { rough: 0.22, density: 0.7, round: 0.0035, clump: 0 }) })));
  b.add(both((s) => ({ bone: HEAD, at: [s * (x - 0.004), y, 0.1865], skin: bare([0.0210, h * 0.94, 0.004], [iris[0] * 0.55, iris[1] * 0.55, iris[2] * 0.55], { tip: iris, rough: 0.12, density: 0.7, round: 0.0035 }) })));
  b.add(both((s) => ({ bone: HEAD, at: [s * (x - 0.004), y + 0.001, 0.1885], skin: bare([0.0112, 0.0165, 0.004], PUPIL, { rough: 0.08, density: 0.5, round: 0.0035 }) })));
  for (const s of [1, -1]) {
    detail(HEAD, s * (x - 0.004) + 0.008, y + 0.010, 0.1915, bare([0.0042, 0.0042, 0.002], [0.9, 0.9, 0.9], { rough: 0.3, round: 0.001, glow: 0.25 }));
    detail(HEAD, s * x, y + h + 0.001, 0.188, bare([0.0385, woman ? 0.0046 : 0.0032, 0.006], lash, { rough: 0.6 }));
    if (woman) detail(HEAD, s * (x + 0.041), y + h + 0.0045, 0.187, bare([0.0095, 0.0036, 0.005], lash, { rough: 0.6 }), [0, 0, s * 0.50]);
  }
  b.pieces.push(...both((s) => ({ bone: HEAD, at: [s * x, y, 0.187], tag: 'lid', skin: deeper(0.94)([0.039, h + 0.002, 0.008], { round: 0.0015 }) })));
  b.add(both((s) => ({ bone: HEAD, at: [s * 0.126, 0.136, 0.1840], skin: bare([0.029, 0.018, 0.0030], [light[0] * 0.97, light[1] * 0.85, light[2] * 0.85], { rough: 0.76, clump: 0.10, round: 0.0028 }) })));
  // mouth
  if (woman) {
    const lips = mixed([light[0] * 0.80, light[1] * 0.42, light[2] * 0.46], [0.36, 0.055, 0.060], 0.45);
    b.put(HEAD, 0, 0.0855, 0.1865, bare([0.030, 0.0062, 0.0050], lips, { rough: 0.34 })).put(HEAD, 0, 0.0735, 0.1870, bare([0.024, 0.0068, 0.0056], lips.map((c) => c * 1.15) as V3, { rough: 0.30 }));
    b.add(both((s) => ({ bone: HEAD, at: [s * 0.035, 0.0880, 0.1860], tilt: [0, 0, s * 0.55], skin: bare([0.009, 0.0045, 0.0040], lips, { rough: 0.4 }) })));
  } else {
    const lip: V3 = [light[0] * 0.32, light[1] * 0.20, light[2] * 0.24];
    b.put(HEAD, 0, 0.082, 0.185, bare([0.040, 0.0055, 0.004], lip, { rough: 0.5 })).add(both((s) => ({ bone: HEAD, at: [s * 0.046, 0.087, 0.185], tilt: [0, 0, s * 0.6], skin: bare([0.011, 0.0055, 0.004], lip, { rough: 0.5 }) })));
  }
  const brow = (half: V3, fur: number, comb: V3): Skin => coat(half, fur, tint.root, mixed(tint.root, tint.tip, 0.7), { density: 300, clump: 0.7, comb, round: Math.min(...half) * 0.6 });
  if (woman) b.add(both((s) => ({ bone: HEAD, at: [s * 0.088, 0.287, 0.187], tilt: [0, 0, s * -0.10], skin: brow([0.033, 0.0048, 0.004], 0.008, [s * 0.7, 0, 0]) })));
  else b.add(both((s) => ({ bone: HEAD, at: [s * 0.086, 0.284, 0.187], tilt: [0, 0, s * -0.07], skin: brow([0.037, 0.0078, 0.005], 0.012, [s * 0.6, -0.05, 0]) })));
  if (has(look, 'Freckles')) for (const [dx, dy] of [[0.052, 0.142], [0.073, 0.128], [0.090, 0.146], [0.110, 0.130], [0.062, 0.117], [0.128, 0.148]] as const) for (const s of [1, -1]) detail(HEAD, s * dx + 0.004, dy + s * 0.003, 0.1850, deeper(0.52)([0.0046, 0.0042, 0.0025]));
  if (has(look, 'Earrings')) for (const s of [1, -1]) { b.put(HEAD, s * (W + 0.022), 0.128, 0.008, metal([0.0045, 0.020, 0.0045], 'gold')); detail(HEAD, s * (W + 0.022), 0.103, 0.008, metal([0.010, 0.009, 0.010], 'gold')); }
  if (has(look, 'Glasses')) {
    const rim = (half: V3) => bare(half, [0.050, 0.022, 0.010], { rough: 0.25 }), z = 0.214;
    for (const s of [1, -1]) {
      b.put(HEAD, s * 0.084, y + 0.044, z, rim([0.054, 0.0050, 0.005])).put(HEAD, s * 0.084, y - 0.044, z, rim([0.054, 0.0042, 0.005])).put(HEAD, s * 0.135, y, z, rim([0.0046, 0.046, 0.005])).put(HEAD, s * 0.033, y, z, rim([0.0046, 0.046, 0.005]));
      b.put(HEAD, s * (W + 0.006), y + 0.030, 0.106, rim([0.004, 0.0052, 0.110]));
      detail(HEAD, s * 0.162, y + 0.034, z, rim([0.028, 0.0050, 0.005]));
    }
    b.put(HEAD, 0, y + 0.018, z + 0.002, rim([0.031, 0.0048, 0.005]));
  }
  if (!woman && look.beard) {
    const hair = (half: V3, fur: number, comb: V3, density = 300): Skin => coat(half, fur, tint.root, tint.tip, { density, clump: 0.7, comb, round: Math.min(...half) * 0.6 }), kind = BEARDS[look.beard]!;
    const lip = (fur: number) => b.add(both((s) => ({ bone: HEAD, at: [s * 0.040, 0.107, 0.193], tilt: [0, 0, s * -0.22], skin: hair([0.040, 0.0085, 0.007], fur, [s * 0.8, -0.55, 0.15]) })));
    const jaw = (fur: number, density = 300, up = 0) => {
      b.put(HEAD, 0, 0.030, 0.178, hair([W - 0.006, 0.034, 0.016], fur, [0, -1, 0.12], density));
      b.add(both((s) => ({ bone: HEAD, at: [s * 0.122, 0.082 + up, 0.180], skin: hair([W - 0.126, 0.026, 0.012], fur * 0.9, [s * 0.1, -1, 0.05], density) })));
      b.add(both((s) => ({ bone: HEAD, at: [s * (W - 0.006), 0.075 + up, 0.045], skin: hair([0.014, 0.078, 0.120], fur * 0.9, [s * 0.1, -1, 0.1], density) })));
    };
    if (kind === 'Stubble') { // more of the skin shows than of the hair
      const shade = (half: V3): Skin => coat(half, 0.0045, mixed(light, tint.root, 0.32).map((c) => c * 0.9) as V3, mixed(light, tint.root, 0.36), { density: 620, clump: 0.2, comb: [0, -0.6, 0], round: Math.min(...half) * 0.6 });
      b.put(HEAD, 0, 0.030, 0.178, shade([W - 0.012, 0.032, 0.0105])).add(both((s) => ({ bone: HEAD, at: [s * 0.128, 0.084, 0.180], skin: shade([W - 0.140, 0.026, 0.0078]) }))).add(both((s) => ({ bone: HEAD, at: [s * (W - 0.006), 0.070, 0.050], skin: shade([0.0085, 0.070, 0.112]) }))).put(HEAD, 0, 0.108, 0.186, shade([0.070, 0.009, 0.0022]));
    }
    else if (kind === 'Moustache') lip(0.034);
    else if (kind === 'Short beard') { jaw(0.020, 420); lip(0.017); }
    else { jaw(0.044); lip(0.026); b.put(HEAD, 0, -0.012, 0.150, hair([0.125, 0.030, 0.040], 0.046, [0, -1, 0.1])); if (kind === 'Long beard') b.put(HEAD, 0, -0.085, 0.168, hair([0.092, 0.095, 0.026], 0.062, [0, -1, 0.05])).put(HEAD, 0, -0.200, 0.172, hair([0.048, 0.030, 0.016], 0.060, [0, -1, 0])); }
  }
}

// ------------------------------------------------------------------ hair

/** `over`: what sits on top of it. A helmet leaves little room, a hat only takes the place of what grows above its brim. */
function crown(b: Builder, detail: Detail, look: Look, f: Frame, over: 'bare' | 'hat' | 'hood', sash: Make) {
  const style = HAIRS[look.hair]!, tint = TINTS[look.tint]!, W = f.face, room = over === 'hood' ? 0.55 : 1, free = over === 'bare' || HATS[look.hat] === 'Wreath' && over !== 'hood', most = over === 'hood' ? 0.24 : HATS[look.hat] === 'Knitted cap' || HATS[look.hat] === 'Headscarf' ? 0.30 : 0.325;
  if (style === 'Bald') return;
  const hair = (half: V3, fur: number, comb: V3, o: Partial<Skin> = {}): Skin => coat(half, fur, tint.root, tint.tip, { density: 270, clump: 0.85, comb, round: Math.min(...half) * 0.6, ...o });
  /** Hair at the sides and the back of the head, cut off where a hat begins. */
  const lock = (x: number, y: number, z: number, [hx, hy, hz]: V3, fur: number, comb: V3, o?: Partial<Skin>) => {
    const top = free ? y + hy : Math.min(y + hy, most), h = (top - (y - hy)) / 2;
    if (h > 0.012) b.put(HEAD, x * (over === 'hood' ? 0.965 : 1), top - h, z * (over === 'hood' ? 0.985 : 1), hair([hx, h, hz], fur * room, comb, o));
  };
  const sides = (x: number, y: number, z: number, half: V3, fur: number, comb: (s: number) => V3, o?: Partial<Skin>) => { for (const s of [1, -1]) lock(s * x, y, z, half, fur, comb(s), o); };
  const above = (x: number, y: number, z: number, half: V3, fur: number, comb: V3, o?: Partial<Skin>) => { if (free) b.put(HEAD, x, y, z, hair(half, fur, comb, o)); };
  /** A thin lock beside each cheek of those who wear their hair up. */
  const wisps = () => { if (over !== 'hood') for (const s of [1, -1]) b.put(HEAD, s * (W + 0.003), 0.205, 0.158, hair([0.009, 0.082, 0.014], 0.017, [s * 0.10, -1.1, 0.12])); };
  const ribbon = (bone: number, x: number, y: number, z: number, half: V3) => b.put(bone, x, y, z, sash(half, { round: Math.min(...half) * 0.6 }));

  if (style === 'Cropped') {
    const o = { density: 430, clump: 0.35 };
    above(0, 0.389, -0.012, [W - 0.004, 0.013, 0.178], 0.024, [0.1, -0.3, 0.4], o); above(0, 0.372, 0.172, [W - 0.016, 0.018, 0.012], 0.014, [0.1, -0.7, 0.1], o);
    sides(W - 0.002, 0.300, -0.048, [0.010, 0.084, 0.126], 0.015, () => [0, -1, -0.2], o); lock(0, 0.265, -0.181, [W - 0.010, 0.120, 0.010], 0.020, [0, -1, 0], o);
  } else if (style === 'Tousled') {
    lock(0, 0.235, -0.176, [W - 0.004, 0.130, 0.030], 0.055, [0.1, -1.0, -0.1]); sides(W - 0.004, 0.292, -0.055, [0.022, 0.080, 0.118], 0.040, () => [0, -1.0, -0.25]);
    above(0, 0.382, -0.012, [W - 0.002, 0.034, 0.182], 0.085, [0.55, -0.35, 0.45]); above(0.035, 0.362, 0.168, [0.140, 0.022, 0.022], 0.070, [0.75, -0.55, 0.55]);
  } else if (style === 'Parted') {
    above(-0.036, 0.394, -0.012, [W - 0.038, 0.030, 0.182], 0.064, [-0.95, -0.40, 0.10]); above(W - 0.040, 0.386, -0.012, [0.036, 0.020, 0.180], 0.036, [0.85, -0.75, 0]);
    above(-0.058, 0.374, 0.170, [W - 0.062, 0.022, 0.020], 0.054, [-1.15, -0.60, 0.25]); sides(W - 0.002, 0.292, -0.048, [0.014, 0.088, 0.124], 0.028, () => [0, -1, -0.2]); lock(0, 0.250, -0.180, [W - 0.008, 0.130, 0.018], 0.036, [0, -1, 0]);
  } else if (style === 'Bob') {
    above(0, 0.392, -0.014, [W + 0.002, 0.026, 0.186], 0.044, [0.1, -0.45, 0.15]); above(0, 0.345, 0.181, [W - 0.010, 0.037, 0.013], 0.024, [0, -1.1, 0.05], { density: 320 });
    if (!free && over === 'hat') b.put(HEAD, 0, 0.300, 0.182, hair([W - 0.012, 0.018, 0.010], 0.018, [0, -1.1, 0.05], { density: 320 }));
    sides(W + 0.010, 0.200, -0.030, [0.022, 0.176, 0.152], 0.034, (s) => [s * 0.05, -1.1, 0.05]); lock(0, 0.190, -0.190, [W + 0.008, 0.186, 0.028], 0.040, [0, -1.1, 0]);
  } else if (style === 'Long' || style === 'Plaits') {
    for (const s of [1, -1]) { above(s * W * 0.5, 0.391, -0.012, [W * 0.5, 0.027, 0.184], 0.044, [s * 0.95, -0.55, 0]); above(s * W * 0.60, 0.374, 0.174, [W * 0.36, 0.022, 0.014], 0.036, [s * 1.1, -0.75, 0.15]); }
    if (style === 'Long') {
      sides(W + 0.012, 0.165, 0.020, [0.020, 0.215, 0.100], 0.034, (s) => [s * 0.04, -1.15, 0.05]); sides(W + 0.007, 0.175, -0.125, [0.020, 0.205, 0.075], 0.036, (s) => [s * 0.04, -1.1, 0]);
      lock(0, 0.235, -0.180, [W - 0.004, 0.145, 0.016], 0.026, [0, -1.1, 0], { density: 200 }); // what shows of the head once the wind lifts the rest
      const y = over === 'hood' ? -0.36 : 0; // it comes out below the helmet
      if (y) b.put(TAIL, 0, -0.415, 0.004, hair([W, 0.130, 0.026], 0.034, [0, -1.2, 0])); else b.put(TAIL, 0, -0.225, 0.002, hair([W + 0.006, 0.255 - (free ? 0 : 0.03), 0.030], 0.050, [0, -1.2, 0]));
    } else {
      sides(W + 0.002, 0.255, -0.030, [0.016, 0.125, 0.136], 0.026, () => [0, -1, 0.35]); lock(0, 0.235, -0.184, [W - 0.002, 0.145, 0.020], 0.032, [0, -1.1, 0]);
      for (const [bone, s] of [[PLAIT_R, -1], [PLAIT_L, 1]] as const) {
        for (let i = 0; i < 5; i++) b.put(bone, 0.006 * (i % 2 ? 1 : -1), 0.010 - i * 0.056, 0.030, hair([0.034 - i * 0.0018, 0.035, 0.032 - i * 0.0018], 0.013, [i % 2 ? 0.8 : -0.8, -0.8, 0.2], { density: 330, round: 0.018 }), [0, 0, (i % 2 ? 0.42 : -0.42) * s]);
        ribbon(bone, 0, -0.262, 0.030, [0.024, 0.012, 0.024]); b.put(bone, 0, -0.290, 0.030, hair([0.018, 0.020, 0.018], 0.042, [0, -1.1, 0]));
      }
    }
  } else if (style === 'Curls') {
    const o = { wool: 1, density: 150, clump: 0.55 };
    above(0, 0.400, -0.022, [W + 0.012, 0.066, 0.186], 0.092, [0, 0.1, 0], { ...o, round: 0.055 }); above(0, 0.378, 0.160, [W - 0.034, 0.030, 0.026], 0.056, [0, -0.1, 0.1], { ...o, round: 0.022 });
    sides(W + 0.018, 0.250, -0.050, [0.034, 0.140, 0.140], 0.074, () => [0, -0.1, 0], { ...o, round: 0.030 }); lock(0, 0.215, -0.205, [W + 0.004, 0.170, 0.040], 0.080, [0, -0.1, 0], { ...o, round: 0.034 });
  } else { // combed to the back, and perhaps gathered there
    const back = style === 'Swept back', o = { density: 320 };
    above(0, 0.393, -0.014, [W - 0.006, 0.026, 0.182], back ? 0.050 : 0.030, [0, 0.10, -1.2], o); above(0, 0.383, 0.162, [W - 0.026, 0.020, 0.018], back ? 0.034 : 0.022, [0, 0.55, -0.9], o);
    sides(W, 0.292, -0.036, [0.014, 0.094, 0.130], 0.024, () => [0, back ? 0 : 0.25, -1.1], o); lock(0, 0.255, -0.182, [W - 0.008, 0.132, 0.018], back ? 0.046 : 0.024, [0, back ? -0.95 : 0.5, back ? -0.3 : 0], o);
    if (style === 'Ponytail') {
      if (free) { // tied up high, it rises a little before it falls
        ribbon(TAIL, 0, 0.082, 0.042, [0.036, 0.016, 0.036]);
        b.put(TAIL, 0, 0.112, 0.012, hair([0.050, 0.030, 0.052], 0.046, [0, -0.2, -1.0])).put(TAIL, 0, 0.032, -0.062, hair([0.054, 0.080, 0.034], 0.058, [0, -1.1, -0.25])).put(TAIL, 0, -0.130, -0.070, hair([0.050, 0.120, 0.034], 0.068, [0, -1.2, 0])).put(TAIL, 0, -0.290, -0.064, hair([0.030, 0.050, 0.022], 0.072, [0, -1.2, 0]));
      } else { // from below the helmet or the hat
        const y = over === 'hood' ? -0.280 : -0.060, z = over === 'hood' ? -0.022 : -0.018;
        ribbon(TAIL, 0, y, z, [0.034, 0.024, 0.028]);
        b.put(TAIL, 0, y - 0.040, z - 0.052, hair([0.046, 0.050, 0.040], 0.050, [0, -0.9, -0.35])).put(TAIL, 0, y - 0.170, z - 0.056, hair([0.048, 0.125, 0.038], 0.066, [0, -1.15, 0])).put(TAIL, 0, y - 0.325, z - 0.052, hair([0.030, 0.050, 0.024], 0.070, [0, -1.15, 0]));
      }
      wisps();
    } else if (style === 'Bun' && free) {
      b.put(HEAD, 0, 0.446, -0.128, hair([0.084, 0.066, 0.080], 0.028, [0.75, 0.05, 0.35], { density: 360, round: 0.058 })); ribbon(HEAD, 0, 0.398, -0.128, [0.066, 0.014, 0.063]); wisps();
    } else if (style === 'Bun') b.put(HEAD, 0, 0.150, -0.232, hair([0.070, 0.056, 0.044], 0.026, [0.75, 0.05, 0.1], { density: 360, round: 0.040 }));
  }
}

// ------------------------------------------------------------------ hats

function hat(b: Builder, detail: Detail, look: Look, sash: Make, trim: V3) {
  const kind = HATS[look.hat]!;
  if (kind === 'Straw hat') {
    const straw = (half: V3, k = 1, o?: Partial<Skin>) => cloth(half, 'thatch', 0.50 * k, 0.355 * k, 0.140 * k, 3.4, o);
    b.put(HEAD, 0, 0.338, 0, straw([0.330, 0.011, 0.322])).put(HEAD, 0, 0.330, 0, straw([0.340, 0.008, 0.332], 0.78)).put(HEAD, 0, 0.400, -0.004, straw([0.202, 0.060, 0.197], 1.04)).put(HEAD, 0, 0.466, -0.004, straw([0.160, 0.016, 0.155], 0.96));
    b.put(HEAD, 0, 0.366, -0.004, sash([0.207, 0.017, 0.202]));
  } else if (kind === 'Felt hat') {
    const felt = (half: V3, k = 1, o?: Partial<Skin>) => cloth(half, 'wool', 0.115 * k, 0.074 * k, 0.046 * k, 6, o);
    b.put(HEAD, 0, 0.340, 0, felt([0.268, 0.012, 0.264])).add(both((s) => ({ bone: HEAD, at: [s * 0.262, 0.352, 0], tilt: [0, 0, s * 0.5], skin: felt([0.020, 0.010, 0.262], 0.9) })));
    b.put(HEAD, 0, 0.412, -0.004, felt([0.200, 0.072, 0.195], 1.05)).add(both((s) => ({ bone: HEAD, at: [s * 0.105, 0.492, -0.004], skin: felt([0.076, 0.014, 0.172], 1.05) }))).put(HEAD, 0, 0.368, -0.004, sash([0.205, 0.018, 0.200]));
    b.put(HEAD, 0.216, 0.440, -0.050, bare([0.005, 0.085, 0.020], [0.62, 0.58, 0.50], { tip: trim, rough: 0.6 }), [-0.55, 0, -0.18]);
  } else if (kind === 'Knitted cap') {
    b.put(HEAD, 0, 0.332, 0, yarn(trim, 0.76)([0.206, 0.038, 0.201], { round: 0.030 })).put(HEAD, 0, 0.396, -0.004, yarn(trim)([0.198, 0.058, 0.193], { round: 0.055 })).put(HEAD, 0, 0.460, -0.010, yarn(trim)([0.146, 0.022, 0.142], { round: 0.022 }));
    b.put(HEAD, 0, 0.512, -0.010, fleece([0.036, 0.034, 0.036], 0.040));
  } else if (kind === 'Headscarf') {
    b.put(HEAD, 0, 0.360, -0.006, sash([0.200, 0.056, 0.197], { round: 0.040 })).put(HEAD, 0, 0.250, -0.196, sash([0.178, 0.080, 0.016])).put(HEAD, 0, 0.130, -0.202, sash([0.110, 0.055, 0.014])).put(HEAD, 0, 0.052, -0.204, sash([0.050, 0.030, 0.012]));
    b.put(HEAD, 0, 0.316, 0.192, linen(trim, 0.8)([0.196, 0.010, 0.008]));
    for (let i = -3; i <= 3; i++) for (const [y, z] of [[0.352, 0.192], [0.392, 0.192]] as const) detail(HEAD, i * 0.056 + (y > 0.37 ? 0.028 : 0), y, z, linen(CREAM)([0.007, 0.007, 0.004]));
  } else if (kind === 'Wreath') {
    const leaf = (half: V3) => cloth(half, 'leaves_oak', 0.055, 0.115, 0.022, 3), y = 0.338, R = 0.226;
    b.put(HEAD, 0, y, R - 0.008, leaf([0.214, 0.015, 0.013])).put(HEAD, 0, y, -R - 0.008, leaf([0.214, 0.015, 0.013])).add(both((s) => ({ bone: HEAD, at: [s * R, y, -0.008], skin: leaf([0.013, 0.015, 0.222]) })));
    const petal: V3[] = [trim, [0.82, 0.80, 0.74], [0.78, 0.52, 0.06]], at: [number, number][] = [[0, R], [0.105, R], [-0.105, R], [0.205, R - 0.02], [-0.205, R - 0.02], [R, 0.08], [-R, 0.08], [R, -0.05], [-R, -0.05], [R, -0.17], [-R, -0.17], [0.10, -R - 0.012], [-0.10, -R - 0.012]];
    at.forEach(([x, z], i) => { const c = petal[i % 3]!, turn: V3 = [0.5, 0.4 + i, 0.3]; b.put(HEAD, x, y + 0.008, z, bare([0.020, 0.013, 0.020], c, { rough: 0.7, round: 0.008 }), turn); detail(HEAD, x * 1.03, y + 0.014, z * 1.06, bare([0.0075, 0.012, 0.0075], i % 3 === 2 ? [0.25, 0.10, 0.02] : [0.80, 0.55, 0.05], { rough: 0.7 }), turn); });
  }
}

// ------------------------------------------------------------------ armour

/** One plate of the material the piece of gear is made of. */
function plate(half: V3, key: string, k = 1, cut?: V3): Skin {
  const kind = key.slice(0, key.indexOf('_')), s = kind === 'hide' ? cloth(half, 'leather', 0.42 * k, 0.235 * k, 0.110 * k, 2.4) : kind === 'aurorite' ? bare(half, [0.42 * k, 1.0 * k, 1.08 * k], { layer: mat('ice'), wool: 1.2, round: Math.min(...half) * 0.35 }) : metal(half, kind, k);
  return cut ? { ...s, cut } : s;
}
function wearHood(b: Builder, key: string) {
  const soft = key.startsWith('hide');
  b.put(HEAD, 0, 0.350, -0.004, plate([0.216, 0.070, 0.212], key)).put(HEAD, 0, 0.420, -0.004, plate([0.165, 0.022, 0.160], key, 0.94));
  b.put(HEAD, 0, 0.205, -0.196, plate([0.212, 0.135, 0.028], key, 0.96));
  b.add(both((s) => ({ bone: HEAD, at: [s * 0.214, 0.200, -0.050], skin: plate([0.022, 0.130, 0.130], key, 0.96) })));
  if (soft) { b.put(HEAD, 0, 0.298, 0.200, fleece([0.200, 0.022, 0.018])).add(both((s) => ({ bone: HEAD, at: [s * 0.212, 0.185, 0.090], skin: fleece([0.018, 0.115, 0.018]) }))); return; }
  b.put(HEAD, 0, 0.290, 0.002, plate([0.224, 0.018, 0.220], key, 0.78)).put(HEAD, 0, 0.236, 0.214, plate([0.022, 0.055, 0.012], key, 0.85));
  b.put(HEAD, 0, 0.440, -0.010, plate([0.026, 0.034, 0.178], key, 0.82));
}
/** A helmet of scutes, much like the back of the turtles that shed them. */
function wearShell(b: Builder) {
  const shell = (half: V3, k = 1) => cloth(half, 'leather', 0.058 * k, 0.108 * k, 0.030 * k, 3), scute = (half: V3, k = 1) => cloth(half, 'leather', 0.150 * k, 0.235 * k, 0.062 * k, 4, { round: 0.008 });
  b.put(HEAD, 0, 0.350, -0.004, shell([0.216, 0.070, 0.212])).put(HEAD, 0, 0.428, -0.004, shell([0.176, 0.022, 0.172], 1.05)).put(HEAD, 0, 0.460, -0.004, shell([0.112, 0.016, 0.110], 1.1)).put(HEAD, 0, 0.480, -0.004, scute([0.062, 0.010, 0.062]));
  b.put(HEAD, 0, 0.205, -0.196, shell([0.212, 0.135, 0.028], 0.9)).add(both((s) => ({ bone: HEAD, at: [s * 0.214, 0.200, -0.050], skin: shell([0.022, 0.130, 0.130], 0.9) }))).put(HEAD, 0, 0.286, 0.004, scute([0.238, 0.015, 0.236], 0.72));
  for (const z of [0.112, -0.120]) b.add(both((s) => ({ bone: HEAD, at: [s * 0.118, 0.452, z], skin: scute([0.044, 0.010, 0.044], 0.95) })));
  for (const x of [-0.140, 0, 0.140]) b.put(HEAD, x, 0.358, 0.212, scute([0.058, 0.044, 0.010])).put(HEAD, x, 0.358, -0.220, scute([0.058, 0.044, 0.010])).put(HEAD, x, 0.180, -0.226, scute([0.058, 0.080, 0.008], 0.88));
  for (const z of [-0.144, -0.004, 0.136]) b.add(both((s) => ({ bone: HEAD, at: [s * 0.216, 0.358, z], skin: scute([0.010, 0.044, 0.058]) })));
  for (const z of [-0.112, 0.012]) b.add(both((s) => ({ bone: HEAD, at: [s * 0.238, 0.180, z], skin: scute([0.008, 0.080, 0.050], 0.88) })));
}
/** The barrow king's own: a band of cold silver with points that end in bone, and in front the light his eyes had. It leaves the hair as it is. */
function wearCrown(b: Builder) {
  const y = 0.352, R = 0.234, Z = -0.006, silver = (half: V3, k = 1) => forged(half, [1.30 * k, 1.27 * k, 1.62 * k]), bone = (half: V3) => cloth(half, 'plaster', 0.62, 0.57, 0.46, 3), cold = (half: V3): Skin => bare(half, [0.10, 0.44, 1.0], { glow: 6, rough: 0.25 });
  for (const [x, z, w, d] of [[0, R, R, 0.012], [0, -R, R, 0.012], [R, 0, 0.012, R], [-R, 0, 0.012, R]] as const) b.put(HEAD, x, y, z + Z, silver([w, 0.036, d])).put(HEAD, x, y - 0.034, z + Z, silver([w + 0.005, 0.007, d + 0.005], 1.5));
  for (const [x, z, h] of [[0, 1, 0.120], [0.5, 1, 0.058], [-0.5, 1, 0.058], [1, 1, 0.082], [-1, 1, 0.082], [1, 0, 0.082], [-1, 0, 0.082], [1, -1, 0.082], [-1, -1, 0.082], [0, -1, 0.082]] as const) b.put(HEAD, x * R, y + 0.030 + h / 2, z * R + Z, silver([0.018, h / 2, 0.018], 0.95)).put(HEAD, x * R, y + 0.044 + h, z * R + Z, bone([0.011, 0.024, 0.011]));
  b.put(HEAD, 0, y + 0.004, R + 0.010, cold([0.024, 0.024, 0.009]), [0, 0, 0.785]).add(both((s) => ({ bone: HEAD, at: [s * (R + 0.014), y + 0.002, Z], tilt: [0.785, 0, 0], skin: cold([0.007, 0.014, 0.014]) })));
}
function wearCoat(b: Builder, key: string, f: Frame) {
  const soft = key.startsWith('hide'), [ax, az] = f.sleeve, slim = f.tiers.length > 1, top = slices(f, 0.40, 0.585, 0.027).at(-1)!, lower = (y0: number, y1: number, out: number, k: number) => { for (const s of slices(f, y0, y1, out)) b.put(HIPS, 0, s.y, 0, plate([s.x, s.h, s.z], key, k, s.cut)); };
  if (slim) { lower(0.330, 0.585, 0.027, 1); lower(0.176, 0.345, 0.023, 0.94); } else lower(0.170, 0.580, 0.027, 1);
  lower(0.112, 0.184, 0.019, 0.88);
  if (soft) { for (const s of slices(f, 0.160, 0.198, 0.026)) b.put(HIPS, 0, s.y, 0, fleece([s.x, s.h, s.z])); b.put(HIPS, 0, 0.440, top.z - 0.001, tan([0.012, 0.110, 0.005], 0.4), [top.lean, 0, 0]); }
  else b.put(HIPS, 0, 0.440, top.z - 0.002, plate([0.030, 0.125, 0.013], key, 0.86), [top.lean, 0, 0]).put(HIPS, 0, 0.562, 0, plate([top.x - 0.034, 0.024, top.z - 0.008], key, 0.80));
  for (const bone of [ARM_R, ARM_L]) {
    b.put(bone, 0, -0.020, 0, plate([ax + 0.018, 0.070, az + 0.018], key, 0.95)).put(bone, 0, -0.105, 0, plate([ax + 0.011, 0.026, az + 0.011], key, 0.82));
    if (soft) b.put(bone, 0, -0.140, 0, fleece([ax + 0.012, 0.016, az + 0.012]));
  }
}
