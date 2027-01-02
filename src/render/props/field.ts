import { mat } from '../../data/materials.ts';
import type { ItemBox, V3 } from '../models.ts';
import { ASH, BARK, BRASS, DARK, HIDE, IRON, LEAF, OAK, RINGS, ROPE, STEEL, STONE, WICKER, chain, cm, dyed, ring, rod, type Look } from './kit.ts';

/** For those who work in the fields and in the gardens. */

const SPRING = dyed('moss', 0.13, 0.25, 0.04), GOLD = dyed('plaster', 0.80, 0.58, 0.05), ROOT = dyed('weave', 0.42, 0.31, 0.17);
const STRAW = dyed('thatch', 0.66, 0.46, 0.15, { scale: 4 }), EAR = dyed('thatch', 0.62, 0.36, 0.07, { scale: 4 }), RIPE = dyed('thatch', 0.80, 0.56, 0.18, { scale: 4 }), THATCH = dyed('thatch', 0.60, 0.41, 0.13, { scale: 3 });
const HAY = dyed('thatch', 0.25, 0.28, 0.07), CUT = dyed('thatch', 0.19, 0.27, 0.05), DRY = dyed('thatch', 0.44, 0.38, 0.12), MEADOW = dyed('thatch', 0.17, 0.21, 0.05, { scale: 3 }), BURLAP = dyed('weave', 0.50, 0.38, 0.21);
const SOIL: Look = { tex: mat('farmland'), color: [1.5, 1.5, 1.5] }, EARTH: Look = { tex: mat('dirt') }, GRAIN = dyed('plaster', 0.60, 0.38, 0.12), HUSK = dyed('thatch', 0.56, 0.40, 0.14), RIND = dyed('plaster', 0.62, 0.205, 0.022), GROOVE = dyed('plaster', 0.44, 0.125, 0.014), BAKED = dyed('clay', 0.33, 0.12, 0.07);

/** An ear of wheat at the end of a stalk that comes from `a`: where it begins and the way it points, a little further down than the stalk. */
const ear = (a: V3, at: V3, i: number, size = 1): ItemBox[] => {
  const d = [at[0] - a[0], at[1] - a[1], at[2] - a[2]], l = Math.hypot(...d) || 1, go = (k: number, sag = 0): V3 => [at[0] + (d[0]! / l) * k * size, at[1] + (d[1]! / l) * k * size - sag, at[2] + (d[2]! / l) * k * size];
  return [rod(go(-2), go(12), 4.2 * size, i % 2 ? EAR : RIPE, 3 * size), rod(go(6), go(21, 1), 1.3 * size, RIPE, 0.8)];
};
/** So many stalks of wheat in a bundle, which is as wide as `low` at the bottom and as `high` at the top, where the ears are. */
const straws = (n: number, low: number, high: number, from: number, to: number, w: number, size = 1): ItemBox[] => Array.from({ length: n }, (_, i) => {
  const a = i * 2.4, r = Math.sqrt((i + 0.5) / n), t = to - (i % 4) * 3, x = Math.cos(a) * r, z = Math.sin(a) * r, foot: V3 = [-x * low, from + (i % 3) * 2, -z * low], top: V3 = [x * high, t, z * high];
  return [rod(foot, top, w, i % 3 ? STRAW : HUSK), ...ear(foot, top, i, size)];
}).flat();
/** A weed with its root, `tip` is how far it has fallen over. */
const weed = (x: number, y: number, z: number, tip: number, way = 0): ItemBox[] => {
  const c = Math.cos(tip), q = Math.sin(tip), at = (a: number, b: number, d: number): V3 => { const X = a * c + b * q; return [x + X * Math.cos(way) + d * Math.sin(way), y + b * c - a * q, z - X * Math.sin(way) + d * Math.cos(way)]; };
  return [
    ...[0, 1, 2, 3, 4, 5].map((i) => { const a = i * 1.05, r = 6.5 + (i % 2) * 2.5; return rod(at(0, 1, 0), at(Math.cos(a) * r, 11 + (i % 3) * 3, Math.sin(a) * r), 3.4, i % 2 ? LEAF : SPRING, 1); }),
    rod(at(0, 0, 0), at(1, 17, 0), 1.3, SPRING), rod(at(1, 16.4, 0), at(1.1, 19.2, 0), 4, GOLD), rod(at(0, 2, 0), at(0.6, -9, 0.4), 2, ROOT), rod(at(0, -2, 0), at(4, -6.4, 1), 1.1, ROOT), rod(at(0, -3, 0), at(-3.4, -7.4, -1.4), 1.1, ROOT),
  ];
};

export const FIELD: Record<string, ItemBox[]> = {
  // a lump of earth
  clod: [cm(0, 5, 0, 14, 10, 12, SOIL, [0.1, 0.3, 0.05]), cm(5, 6, 3, 9, 8, 9, EARTH, [0.5, 0.2, 0.3]), cm(-5, 4, -3, 8, 8, 10, SOIL, [0.1, 0.8, 0.2])],
  // what a hoe has broken loose
  tilth: [cm(0, 3, 0, 36, 7, 16, SOIL, [0, 0.1, 0]), cm(-10, 6, 1, 14, 9, 12, SOIL, [0.3, 0.5, 0.2]), cm(9, 6, -1, 15, 9, 11, EARTH, [0.2, -0.4, -0.25]), cm(1, 9, 1, 11, 8, 10, SOIL, [0.4, 0.9, 0.3]), cm(-18, 3, -2, 10, 7, 10, EARTH, [0.2, 0.3, 0.6]), cm(18, 3, 2, 11, 7, 9, SOIL, [0.5, 0.2, -0.5]), cm(3, 3, 9, 12, 7, 9, EARTH, [0.5, 0.7, 0])],
  // and the same with a spade
  dug: [cm(0, 4, 0, 46, 9, 30, SOIL, [0, 0.12, 0]), cm(0, 9, 0, 32, 9, 22, SOIL, [0.06, -0.25, 0.05]), cm(-14, 8, 6, 15, 11, 14, EARTH, [0.3, 0.5, 0.25]), cm(14, 8, -5, 17, 11, 13, SOIL, [0.25, -0.4, -0.3]), cm(8, 11, 7, 13, 10, 11, EARTH, [0.4, 0.9, 0.2]), cm(-6, 12, -7, 14, 9, 12, SOIL, [0.5, 0.2, 0.4]), cm(-23, 3.5, -6, 12, 9, 12, SOIL, [0.3, 0.4, 0.5]), cm(23, 3.5, 7, 12, 8, 11, EARTH, [0.4, 0.3, -0.4])],
  // what lies on the spade: earth, and what grew on top of it
  sod: [cm(0, 5, 0, 25, 10, 24, SOIL, [0.03, 0.1, 0.03]), cm(7, 7, 6, 13, 10, 12, EARTH, [0.3, 0.5, 0.2]), cm(-7, 6, -5, 13, 11, 13, SOIL, [0.2, 0.9, 0.3]), cm(-4, 10.5, 6, 11, 5, 9, EARTH, [0.2, 0.2, 0.3]), rod([3, 8, -4], [9, 15, -7], 1.3, ROOT), rod([-5, 9, 1], [-10, 15, 4], 1.1, ROOT)],
  // a shallow basket with seeds in it that hangs in front of them, on a strap over the right shoulder. It is made for somebody's trunk, seen from the hips
  seedlip: [
    cm(13, 9, 29, 40, 2, 22, WICKER), cm(13, 15, 40.6, 43, 12, 2, WICKER, [0.16, 0, 0]), cm(13, 15, 17.6, 43, 12, 2, WICKER), cm(34, 15, 29, 2, 12, 24, WICKER, [0, 0, -0.16]), cm(-8, 15, 29, 2, 12, 24, WICKER, [0, 0, 0.16]),
    cm(13, 21, 41.6, 46, 2.4, 2.6, DARK), cm(13, 21, 17, 46, 2.4, 2.4, DARK), cm(35, 21, 29.4, 2.6, 2.4, 26, DARK), cm(-9, 21, 29.4, 2.6, 2.4, 26, DARK),
    cm(13, 16.6, 29, 40, 2, 21.4, GRAIN), cm(16, 18.2, 28, 24, 2, 14, GRAIN, [0.05, 0.3, 0.05]), ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => cm(13 + Math.cos(i * 2.4) * (5 + i * 1.6), 18.4, 29 + Math.sin(i * 2.4) * (3 + i * 0.7), 2.4, 1.4, 1.6, i % 2 ? HUSK : GRAIN, [0.2, i, 0.2])),
    ...chain(4, HIDE, [-8, 20, 19], [-14, 34, 18], [-19, 52, 15], [-20, 61, 6], [-19, 60, -8], [-10, 48, -17], [8, 28, -17.5], [26, 17, -12], [33, 18, 6], [34, 20, 20]),
  ],
  // a few grains that fly
  grains: Array.from({ length: 12 }, (_, i) => cm(Math.cos(i * 2.4) * (3 + i * 1.5), Math.sin(i * 1.7) * 6, Math.sin(i * 2.4) * (3 + i * 1.5), 2.6, 1.7, 2.1, i % 3 ? GRAIN : HUSK, [i, i * 2, 0])),
  // something that grows where it should not, with its root; and a heap of them
  weed: weed(0, 0, 0, 0),
  weeds: [cm(0, 3, 0, 40, 6, 30, dyed('moss', 0.07, 0.13, 0.03), [0, 0.4, 0]), cm(2, 7, 1, 26, 7, 22, dyed('moss', 0.10, 0.19, 0.04), [0.1, 1.1, 0.1]), ...[0, 1, 2, 3, 4].flatMap((i) => weed(Math.cos(i * 2.4) * (4 + i * 2.4), 7 + (i % 2) * 2, Math.sin(i * 2.4) * (3 + i * 1.8), 1.1 + i * 0.2, i * 1.9))],
  // a sickle, held in the middle of its handle; the blade bends towards +x
  sickle: [cm(0, 0, 0, 4, 17, 4, OAK), cm(0, 9, 0, 5, 3, 5, BRASS), ...[[0, 9, 5], [-4.5, 18, 6], [-2.5, 30, 6.4], [6, 40, 6], [18, 44.5, 5], [30, 42, 3.6], [39, 34, 2]].slice(1).map(([x, y, w], i, all) => { const [u, v] = i ? all[i - 1]! : [0, 9]; return rod([u!, v!, 0], [x!, y!, 0], w!, STEEL, 1.1, 2); })],
  // what fits into one hand, the cut ends at the bottom, and a lot of it on the ground, lying along y with its upper side towards +z
  stalks: [...straws(11, 2.6, 9, 0, 58, 1.5), cm(0, 17, 0, 6, 9, 6, HUSK)],
  gavel: [cm(0, 30, 5, 31, 56, 10, THATCH), cm(-2, 29, 11, 22, 52, 7, THATCH, [0, 0, 0.06]), ...Array.from({ length: 15 }, (_, i) => { const x = ((i * 7) % 15) * 2 - 14, z = 5 + (1 - Math.abs(x) / 16) * 11, foot: V3 = [x * 0.8, (i % 4) * 2, z], top: V3 = [x * 1.15, 58 - (i % 3) * 4, z + 1]; return [rod(foot, top, 1.5, i % 3 ? STRAW : HUSK), ...ear(foot, top, i, 1.1)]; }).flat()],
  // a scythe as it is when its blade is in front of somebody's feet, seen from between them: the left hand has the upper grip, the right one the lower one
  scythe: [
    ...chain(4.4, OAK, [-30, 8, 95], [-27, 22, 87], [-18, 50, 66], [-5, 80, 46], [9, 103, 33], [15, 114, 28]), rod([-14, 60, 58], [-22, 79, 41], 3.6, DARK), rod([7, 100, 34], [24, 104, 35], 3.6, DARK),
    cm(-29, 10, 93, 7, 9, 8, IRON, [0.5, 0.2, 0]), ...([[-33, 7, 96, 7], [-14, 5, 103, 8.5], [10, 4, 105.5, 8], [33, 4, 102, 6.5], [51, 4, 94, 4.5], [64, 4, 84, 2.4]] as const).slice(1).map(([x, y, z, w], i, all) => { const [a, b, c] = i ? all[i - 1]! : [-33, 7, 96]; const l = Math.hypot(x - a, z - c); return cm((x + a) / 2, (y + b) / 2, (z + c) / 2, l + 1.5, 1.4, w * 1.1, STEEL, [0, Math.atan2(c - z, x - a), 0]); }),
    ...([[-33, 7, 96], [-14, 5, 103], [10, 4, 105.5], [33, 4, 102], [51, 4, 94]] as const).slice(1).map(([x, y, z], i, all) => { const [a, b, c] = i ? all[i - 1]! : [-33, 7, 96]; return rod([a, b + 0.9, c + 3], [x, y + 0.9, z + 3], 1.8, IRON); }),
  ],
  scythe_stone: [cm(0, 0, 0, 3.4, 20, 2.4, STONE), cm(0, 0, 0, 2.6, 23, 1.6, STONE)],
  // grass in a row, as it falls
  swath: [cm(0, 4, 0, 34, 8, 74, HAY), cm(-3, 9, 4, 22, 6, 60, CUT, [0.03, 0.1, 0.05]), ...Array.from({ length: 22 }, (_, i) => cm(Math.cos(i * 2.4) * (4 + (i % 5) * 3.6), 8 + (i % 4) * 1.6, -36 + i * 3.4, 1.8, 1, 26, i % 3 ? CUT : LEAF, [0.25 * Math.sin(i * 1.3), 0.9 * Math.sin(i * 2.1), 0]))],
  // a sheaf that stands on its cut ends, with a rope around it
  sheaf: [
    cm(0, 18, 0, 25, 36, 25, { ...THATCH, taper: [0.6, 0.6] }), cm(0, 18, 0, 25, 35, 25, { ...THATCH, taper: [0.6, 0.6] }, [0, 0.785, 0]), cm(0, 50, 0, 15, 30, 15, { ...THATCH, taper: [1.7, 1.7] }), cm(0, 50, 0, 15, 29, 15, { ...THATCH, taper: [1.7, 1.7] }, [0, 0.785, 0]),
    ...Array.from({ length: 15 }, (_, i) => { const a = i * 2.4, r = 0.35 + 0.65 * Math.sqrt((i + 0.5) / 15), foot: V3 = [Math.cos(a) * 8 * r, 40, Math.sin(a) * 8 * r], top: V3 = [Math.cos(a) * 16 * r, 65 - (i % 3) * 3, Math.sin(a) * 16 * r]; return [rod(foot, top, 1.5, STRAW), ...ear(foot, top, i, 1.25)]; }).flat(), ...ring(9.4, 36, 8, 3, 5, ROPE),
  ],
  // a sack full of grain that hangs over the right shoulder, made for somebody's trunk and seen from the hips
  sack: [
    cm(-8, 32, -32, 46, 34, 30, BURLAP, [0.05, 0, 0.04]), cm(-8, 32, -32, 33, 36, 33, BURLAP, [0.05, 0.785, 0]), cm(-8, 13.5, -31, 36, 6, 24, BURLAP, [0.05, 0, 0.04]), cm(-9, 54, -28, 44, 14, 27, { ...BURLAP, taper: [0.62, 0.7] }, [0.14, 0, 0.04]), cm(-9, 54, -28, 31, 14, 31, { ...BURLAP, taper: [0.62, 0.7] }, [0.14, 0.785, 0]),
    rod([-10, 56, -28], [-17, 70, -9], 24, { ...BURLAP, taper: [0.7, 0.75] }, 18), rod([-15.5, 68, -14], [-19.5, 67, 6], 15, BURLAP, 11), rod([-19, 69, 1], [-20.5, 54, 18.5], 11, BURLAP, 9), rod([-20.5, 47, 21.5], [-20.5, 37, 25], 13, BURLAP, 7),
    cm(-20, 58.5, 15, 13, 3, 12, ROPE, [0.85, 0, 0]), cm(0, 36, -50.2, 15, 13, 1.2, HIDE, [0.05, 0, 0.14]), ...[-1, 1].flatMap((x) => [-1, 1].map((y) => cm(x * 6, 36 + y * 5 + x * 0.9, -50.6, 1.6, 1.6, 1.2, ROPE))),
  ],
  // the same sack as it stands on the ground, seen from its middle
  sack_full: [cm(0, -1, 0, 42, 38, 28, BURLAP), cm(0, -1, 0, 30, 40, 31, BURLAP, [0, 0.785, 0]), cm(0, -20.5, 0, 37, 5, 24, BURLAP), cm(0, 21, 0, 34, 9, 22, { ...BURLAP, taper: [0.5, 0.6] }), cm(0, 26.6, 0, 11, 3, 10, ROPE), cm(0, 31, 0, 12, 7, 11, { ...BURLAP, taper: [1.5, 1.4] }), cm(0, 3, 15.2, 15, 13, 1.2, HIDE, [0, 0, 0.14])],
  // hay in a bundle that is as wide as somebody's back and more, seen from its middle, and the ropes with which it hangs over both shoulders, seen from the hips
  hay: [
    cm(0, 0, 0, 74, 34, 30, MEADOW), cm(0, 0, 0, 70, 24, 40, MEADOW, [0.1, 0, 0.02]), cm(0, 0, 0, 66, 42, 22, MEADOW, [-0.05, 0, -0.02]),
    ...Array.from({ length: 44 }, (_, i) => { const a = i * 2.4, side = i % 2 ? 1 : -1, r = 9 + (i % 5) * 3.2, y = Math.cos(a) * r, z = Math.sin(a) * r, k = 0.45 + 0.1 * (i % 4); return rod([side * (i % 3) * 6, y, z], [side * (50 + (i % 7) * 2.4), y * (1.25 + k * 0.5), z * (1.25 + k * 0.4)], 2.6, i % 3 ? CUT : i % 2 ? HAY : DRY, 1); }),
    ...[-18, 18].flatMap((x) => chain(3, ROPE, [x, 22, 4], [x, 22, -6], [x, 10, -22], [x, -10, -22], [x, -22, -5], [x, -22, 6], [x, -8, 21], [x, 10, 21], [x, 22, 4])),
  ],
  hay_ropes: [-17, 17].flatMap((x) => chain(3, ROPE, [x, 40, 19], [x, 56, 17.5], [x, 64, 4], [x * 1.05, 73, -22], [x * 1.05, 74, -34])),
  // a wheelbarrow as it is while somebody pushes it, seen from its axle: the handles are behind that, and the board in front leans over the wheel
  barrow: [
    ...[-1, 1].flatMap((o) => [
      ...chain(4.4, OAK, [o * 7, 0, 0], [o * 24.5, 27, -47], [o * 26.5, 52, -88]), rod([o * 26.5, 51.5, -87], [o * 26.5, 58, -104], 3.6, DARK), rod([o * 24.6, 29, -52], [o * 27, -13, -58], 4.2, OAK), cm(o * 27, -11, -58, 5, 4, 5, IRON),
      rod([o * 21.4, 25, -40], [o * 23, 37, -40], 1.8, ASH, 47), cm(o * 23.1, 37.6, -40, 3, 2.4, 49, DARK, [0, 0, -o * 0.13]), ...[-24, -54].map((z) => rod([o * 22.8, 23, z], [o * 24.5, 36, z], 2, IRON, 3)),
    ]),
    cm(0, 22.6, -40, 41, 2.6, 46, ASH), cm(0, 20.4, -56, 44, 3, 4, DARK), cm(0, 20, -26, 40, 3, 4, DARK), cm(0, 4, -57.5, 52, 3, 2.6, OAK),
    rod([0, 22, -18], [0, 41, 1], 41, ASH, 1.8), rod([0, 39.5, -0.6], [0, 42.5, 2.4], 44, DARK, 2.6), ...[-13, 13].map((x) => rod([x, 24, -17.4], [x, 40, -1.4], 3, IRON, 2.6)),
    cm(0, 27.4, -62.5, 41, 7.6, 1.8, ASH), cm(0, 0, 0, 20, 2.2, 2.2, IRON),
  ],
  barrow_wheel: [...ring(18, 0, 12, 4.4, 4.4, OAK, true), ...ring(20.4, 0, 12, 1.1, 4.8, IRON, true), cm(0, 0, 0, 9, 7.4, 7.4, DARK), cm(0, 0, 0, 8.8, 7.4, 7.4, DARK, [0.785, 0, 0]), ...[0, 1, 2].map((i) => cm(0, 0, 0, 2.6, 34, 3, ASH, [i * 1.047, 0, 0]))],
  // what goes into it, a piece at a time
  barrow_hay: [cm(0, 9, 0, 38, 17, 26, MEADOW, [0, 0.1, 0]), cm(1, 11, 1, 30, 20, 20, MEADOW, [0.1, -0.2, 0.05]), ...Array.from({ length: 16 }, (_, i) => { const a = i * 2.4, r = 20 + (i % 4) * 4; return rod([Math.cos(a + 2) * 7, 6 + (i % 5) * 3, Math.sin(a + 2) * 7], [Math.cos(a) * r, 8 + (i % 6) * 3.4, Math.sin(a) * r * 0.75], 2.2, i % 3 ? CUT : i % 2 ? HAY : DRY, 1); })],
  barrow_sheaf: [cm(0, 24, 0, 18, 46, 17, THATCH), cm(0, 24, 0, 17, 45, 16, THATCH, [0, 0.785, 0]), ...straws(8, 8, 13, 2, 58, 1.7, 1.25), ...ring(9.6, 27, 6, 2.4, 5, ROPE)],
  barrow_log: [cm(0, 7, 0, 14, 14, 62, { ...BARK, grain: 2 }), ...[-1, 1].map((o) => cm(0, 7, o * 31.2, 12.4, 12.4, 0.9, RINGS)), rod([5, 12, 8], [10, 17.5, 12], 3.6, BARK)],
  barrow_stone: [cm(0, 7, 0, 25, 14, 19, STONE, [0, 0.1, 0]), cm(0, 7, 0, 23.4, 15.2, 17.6, STONE, [0, 0.1, 0]), cm(1, 17, 1, 17, 7, 14, STONE, [0.04, 0.5, 0])],
  barrow_bricks: [0, 1, 2].flatMap((h) => [-1, 1].map((o) => (h % 2 ? cm(o * 6.2, 3.4 + h * 6.6, 0, 11, 6, 23, BAKED, [0, 0.03 * o, 0]) : cm(0, 3.4 + h * 6.6, o * 6.2, 23, 6, 11, BAKED, [0, 0.04 * o, 0])))),
  barrow_pumpkin: [...[0, 1, 2, 3].map((i) => cm(0, 11.5, 0, 27 - (i % 2) * 0.8, 19, 12, i % 2 ? GROOVE : RIND, [0, i * 0.785, 0])), ...[0, 1].map((i) => cm(0, 11.5, 0, 20, 23, 20, i ? GROOVE : RIND, [0, i * 0.785 + 0.39, 0])), rod([0, 21, 0], [2, 28, 1], 3.6, HUSK), rod([1.8, 27, 1], [6, 29, 2], 2.6, HUSK)],
  barrow_sack: [cm(0, 8.5, 0, 36, 16, 22, BURLAP), cm(0, 8.5, 0, 31, 18, 24, BURLAP), cm(0, 8.5, 0, 38, 11, 17, BURLAP), cm(21, 9.5, 0, 5, 6, 8, ROPE), cm(25.5, 10, 0, 6, 9, 12, BURLAP, [0, 0, 0.2])],
  barrow_earth: [cm(0, 6, 0, 30, 13, 24, SOIL, [0.05, 0.1, 0.05]), cm(-4, 10, 3, 18, 10, 17, SOIL, [0.2, 0.7, 0.15]), cm(8, 9, -4, 15, 10, 13, EARTH, [0.3, -0.4, -0.25]), cm(-12, 5, -6, 13, 9, 12, EARTH, [0.2, 0.3, 0.5]), rod([-4, 13, 2], [-11, 20, 6], 1.3, ROOT), rod([6, 13, -3], [12, 18, 2], 1.3, DRY)],
};
