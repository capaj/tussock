import type { ItemBox } from '../models.ts';
import { ASH, BRASS, CLAY, DARK, EMBER, HIDE, IRON, OAK, RINGS, ROPE, STEEL, WICKER, chain, cm, dyed, ring, rod, round, type Look } from './kit.ts';

/** For the house, the kitchen and the evening. */

const twig = dyed('oak_bark', 0.25, 0.155, 0.07), straw = dyed('weave', 0.60, 0.43, 0.15), sacking = dyed('weave', 0.47, 0.36, 0.20), cabbage = dyed('moss', 0.22, 0.36, 0.08), turnip = dyed('plaster', 0.72, 0.62, 0.62), apple = dyed('plaster', 0.60, 0.06, 0.03);
const around = (n: number, put: (c: number, s: number, i: number) => ItemBox[]): ItemBox[] => Array.from({ length: n }, (_, i) => put(Math.cos((i / n) * Math.PI * 2), Math.sin((i / n) * Math.PI * 2), i)).flat();

// ------------------------------------------------------------------ heavy things

/** A box of light boards in a dark frame, 46 wide, 34 high and deep, with a handle of rope on both sides. */
const crate = (...fill: ItemBox[]): ItemBox[] => [
  cm(0, 1.5, 0, 43, 2, 31, OAK), ...[6, 17, 28].flatMap((y) => [cm(0, y, 15.6, 43, 9.6, 1.8, ASH), cm(0, y, -15.6, 43, 9.6, 1.8, ASH), cm(21.6, y, 0, 1.8, 9.6, 30, ASH), cm(-21.6, y, 0, 1.8, 9.6, 30, ASH)]),
  ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => cm(x! * 21.4, 17, z! * 15.4, 4.4, 34, 4.4, DARK)), ...[1, -1].map((z) => rod([-19, 4, z * 16.9], [19, 30, z * 16.9], 4, DARK, 1)),
  ...[1, -1].flatMap((x) => chain(2.2, ROPE, [x * 22.6, 25, -8], [x * 26.4, 20, -5], [x * 26.4, 20, 5], [x * 22.6, 25, 8])), ...fill,
];
const jug = (x: number, z: number, y: number, tip: number): ItemBox[] => [cm(x, y, z, 9, 11, 9, CLAY, [tip, 0.4, tip]), cm(x + tip * -7, y + 7.4, z + tip * 7, 4.6, 5, 4.6, CLAY, [tip, 0.4, tip]), cm(x + tip * -10, y + 10.2, z + tip * 10, 3.4, 2, 3.4, DARK, [tip, 0.4, tip])];
/** Staves that are widest in the middle, held together by four hoops. */
const keg = (): ItemBox[] => [
  ...ring(14.4, 6, 8, 2.4, 12.4, OAK), ...ring(16.2, 22, 8, 2.4, 20.4, OAK), ...ring(14.4, 38, 8, 2.4, 12.4, OAK), ...round(0, 22, 0, 14, 40, OAK), ...round(0, 42.2, 0, 13.4, 0.8, RINGS), ...[[3.4, 15.9], [13, 17.6], [31, 17.6], [40.6, 15.9]].flatMap(([y, r]) => ring(r!, y!, 8, 0.9, 2.8, IRON)),
  cm(17.8, 22, 0, 1.4, 4.4, 4.4, DARK), cm(5, 43.2, 4, 3.4, 1.6, 3.4, DARK),
];

// ------------------------------------------------------------------ washing

/** What hangs over a rail: what one sees of it from in front, and how far down it goes on the other side. `z` is where that side of it is. */
type Cloth = (z: number, behind?: boolean) => ItemBox[];
const wool = (r: number, g: number, b: number): Look => dyed('weave', r, g, b);
const white = wool(0.80, 0.77, 0.68), lake = wool(0.10, 0.24, 0.44), berry = wool(0.46, 0.07, 0.05), ochre = wool(0.62, 0.38, 0.08), fern = wool(0.17, 0.27, 0.08), bark = wool(0.24, 0.15, 0.08), dusk = wool(0.30, 0.16, 0.34);
const sheet = (c: Look, line: Look): Cloth => (z, behind) => { const l = behind ? 34 : 52; return [...[-1, 0, 1].map((i) => cm(i * 19.6, -l / 2, z, 21, l - (i ? 0 : 1.4), 1.3, c, [0, i ? i * 0.10 : 0, 0])), ...[6, 11].map((y) => cm(0, -l + y, z, 60.6, 2.2, 3, line))]; };
const shirt = (c: Look, line: Look): Cloth => (z, behind) => { const l = behind ? 30 : 40; return [cm(0, -l / 2, z, 29, l, 2, c), cm(0, -l + 1.6, z, 29.6, 3.2, 2.5, line), ...[1, -1].flatMap((x) => [cm(x * 18.4, -13, z, 9.6, 27, 2.2, c, [0, 0, x * 0.20]), cm(x * 21, -25.4, z, 10.2, 3.4, 2.7, line, [0, 0, x * 0.20])]), cm(0, -3, z + (behind ? 0.5 : -0.5), 9.6, 6, 2, line), cm(0, -11, z + (behind ? 0.7 : -0.7), 1.6, 12, 1.6, line)]; };
const trousers = (c: Look, line: Look): Cloth => (z, behind) => (behind ? [cm(0, -5, z, 29, 10, 2.4, c), ...[1, -1].map((x) => cm(x * 8.2, -19, z, 12.4, 20, 2.2, c, [0, 0, x * 0.045]))] : [cm(0, -5, z, 29, 10, 2.4, c), cm(0, -1.4, z, 29.6, 2.8, 3, line), ...[1, -1].flatMap((x) => [cm(x * 8.2, -27, z, 12.4, 38, 2.2, c, [0, 0, x * 0.045]), cm(x * 9.2, -45, z, 13, 2.6, 2.7, line, [0, 0, x * 0.045])]), cm(6.5, -26, z - 1.2, 7, 7, 0.8, line, [0, 0, 0.2])]);
const towel = (c: Look, line: Look): Cloth => (z, behind) => { const l = behind ? 26 : 40; return [cm(0, -l / 2, z, 28, l, 1.6, c), ...[7, 12, 17].map((y) => cm(0, -l + y, z, 28.6, 2.4, 2.1, line)), ...[-11, -5.5, 0, 5.5, 11].map((x) => cm(x, -l - 1.6, z, 2, 3.6, 1, c))]; };
/** A pair of long socks with stripes, each of them with a foot that looks at whoever hangs it up. */
const socks = (c: Look, line: Look): Cloth => (z, behind) => [6.6, -6.6].flatMap((x, i) => (behind ? [cm(x, -3, z, 8, 6, 2.2, c)] : [cm(x, -12 - i, z, 8, 24 + i * 2, 3.4, c), ...[4, 11, 18].map((y) => cm(x, -y - i, z, 8.6, 3, 4, line)), cm(x, -25.6 - i * 2, z - 3.6, 8.2, 6, 10.4, c), cm(x, -25.6 - i * 2, z - 8, 8.7, 6.5, 3, line)]));
/** A piece of it three times: held by its two upper corners, over a rail 12.5 deep, and folded into a square. */
const washing = (key: string, cloth: Cloth, w: number, c: Look, line: Look, rail = 7.3): Record<string, ItemBox[]> => ({
  [`home_${key}`]: cloth(0), [`home_${key}_up`]: [...cloth(-rail), ...cloth(rail, true), cm(0, 0.5, 0, w, 1.3, rail * 2 + 1.2, c)],
  [`home_${key}_folded`]: [cm(0, 1.8, 0, 25, 3.6, 19, c), cm(0, 5, 0.6, 24, 3, 18, c), cm(0, 3.4, 9.8, 24.4, 2, 1, line), cm(5, 6.7, 0, 3.4, 0.8, 18.4, line)],
});
/** What lies in the basket of the washing, by how many pieces are left in it. */
const wet = [white, berry, lake, ochre], tub = (left: number, dry = false): ItemBox[] => [
  cm(0, 1.2, 0, 46, 2.4, 28, WICKER), cm(0, 10.5, 15.4, 50, 18.5, 2, WICKER, [0.16, 0, 0]), cm(0, 10.5, -15.4, 50, 18.5, 2, WICKER, [-0.16, 0, 0]), cm(25, 10.5, 0, 2, 18.5, 31, WICKER, [0, 0, -0.16]), cm(-25, 10.5, 0, 2, 18.5, 31, WICKER, [0, 0, 0.16]),
  cm(0, 20, 17, 55, 2.6, 2.8, DARK), cm(0, 20, -17, 55, 2.6, 2.8, DARK), cm(26.8, 20, 0, 2.8, 2.6, 34, DARK), cm(-26.8, 20, 0, 2.8, 2.6, 34, DARK), ...[1, -1].flatMap((x) => chain(2.4, DARK, [x * 27, 20, -8], [x * 30.5, 25, -5], [x * 30.5, 25, 5], [x * 27, 20, 8])),
  ...(left ? [cm(0, 7 + left * 2, 0, 44, 2, 27, dry ? HIDE : white)] : []),
  ...Array.from({ length: left }, (_, i) => { const x = i % 2 ? 11 : -11, z = i < 2 ? 5.5 : -5.5, y = 9 + left * 2.4; return dry ? [cm(x, 14 + (i >> 1) * 6, 0, 20, 5.6, 24, wet[i]!, [0, 0.07 * (i - 1.5), 0]), cm(x, 14 + (i >> 1) * 6, 10.6, 20.6, 1.4, 4, white, [0, 0.07 * (i - 1.5), 0])] : [cm(x, y, z, 17, 9, 11, wet[i]!, [0.25, i * 0.9 - 1.2, 0.3 * (i - 1.5)]), cm(x * 0.55, y + 3.4, -z * 0.5, 13, 7, 9, wet[i]!, [-0.35, i * 1.7, 0.35 - 0.2 * i]), cm(x * 1.2, y + 2.6, z * 0.5, 8, 6, 13, wet[i]!, [0.4, 0.6 - i, -0.3])]; }).flat(),
];

export const HOME: Record<string, ItemBox[]> = {
  // TEMP
  home_test_fence: [...[-100, 0, 100].flatMap((x) => [cm(x, 50, 0, 25, 100, 25, OAK), cm(x, 102, 0, 30, 4, 30, DARK)]), cm(0, 39.2, 0, 300, 16.5, 12.5, OAK), cm(0, 77, 0, 300, 16, 12.5, OAK)],
  home_test_post: [cm(0, 50, 0, 25, 100, 25, OAK), cm(0, 102, 0, 30, 4, 30, DARK), cm(0, 39.2, 0, 70, 16.5, 12.5, OAK), cm(0, 77, 0, 70, 16, 12.5, OAK)],
  home_test_lamp: [cm(0, 100, 0, 25, 200, 25, OAK), cm(0, 200, 0, 28, 2, 28, DARK), cm(0, 222, 0, 36, 40, 36, { ...EMBER, glow: 2 }), cm(0, 246, 0, 44, 6, 44, IRON)],
  // a broom of birch twigs, upright on them. What is bound around them is willow
  home_broom: [
    ...chain(3.4, ASH, [0, 30, 0], [0.9, 72, 0.5], [0.1, 104, 0], [0.7, 138, -0.3]), cm(0.7, 138.6, -0.3, 2.6, 1.6, 2.6, RINGS), cm(0, 27, 0, 10, 32, 8, twig), ...around(12, (c, s, i) => [rod([c * 4.4, 45, s * 3.6], [c * (11 + (i % 3)), (i % 4) * 0.7, s * (7.5 + (i % 2))], 3, i % 3 ? twig : dyed('oak_bark', 0.38, 0.25, 0.12))]),
    ...around(6, (c, s) => [rod([c * 2, 36, s * 2], [c * 5.5, 0.4, s * 4], 3.4, twig)]), cm(0, 42, 0, 11.6, 3.2, 10, ROPE), cm(0, 34, 0, 13.6, 3.2, 11.4, ROPE),
  ],
  // what they carry with both arms, or on the shoulder
  home_crate: crate(...[-10.6, 0, 10.6].map((z) => cm(0, 33.2, z, 46, 2.2, 9.8, ASH)), ...[1, -1].map((x) => cm(x * 15, 34.6, 0, 4.4, 1.6, 32, DARK)), cm(-7, 18, 17.6, 11, 9, 0.6, dyed('plaster', 0.34, 0.07, 0.04)), cm(-7, 18, 17.9, 4, 4, 0.6, ASH, [0, 0, 0.785])),
  home_crate_roots: crate(cm(0, 27, 0, 40, 2, 28, HIDE), ...[[-13, -7], [12, 6]].flatMap(([x, z]) => [cm(x!, 33, z!, 14, 12, 14, cabbage, [0.2, 0.5, 0]), cm(x!, 34.4, z!, 11, 12.4, 15, cabbage, [0, 0.1, 0.25]), cm(x!, 38.6, z!, 6, 6, 6, dyed('moss', 0.42, 0.52, 0.18), [0.3, 0.6, 0])]), ...[[1, -8], [-2, 9], [14, -8], [-15, 8], [5, 0]].flatMap(([x, z], i) => [cm(x!, 32 + (i % 2) * 2, z!, 8.4, 8, 8.4, i % 2 ? apple : turnip, [0.3, i, 0.3]), cm(x!, 37 + (i % 2) * 2, z!, 1.6, 4, 1.6, i % 2 ? DARK : cabbage, [0.2, 0, 0.2])])),
  home_crate_jugs: crate(cm(0, 28, 0, 40, 3, 28, straw), ...jug(-12, -4, 33, 0.16), ...jug(1, 5, 34, -0.12), ...jug(13, -3, 33, 0.1), ...around(12, (c, s, i) => [cm(c * 15, 31.6, s * 10, 9, 1.4, 1.4, straw, [0.3 * s, i * 1.9, 0.3 * c])])),
  home_keg: keg(),
  // full of grain. It lies over the shoulder, with its knot in front
  home_sack: [
    cm(0, 11, -2, 29, 22, 34, sacking, [0, 0, 0.04]), cm(0, 13, -3, 24, 23, 30, sacking), cm(0.5, 6.5, 19, 26, 20, 16, sacking, [0.42, 0, 0]), cm(0, 6, -25, 31, 24, 22, sacking, [-0.34, 0, 0]), cm(0, 2, -38, 26, 20, 10, sacking, [-0.5, 0, 0]), cm(0, 1.4, 29, 12, 11, 8, sacking, [0.5, 0, 0]), cm(0, -1.6, 32.6, 10, 9.4, 2.6, ROPE, [0.5, 0, 0]), cm(0, -5, 37, 15, 13, 6, sacking, [0.5, 0, 0]),
    cm(8, 18.4, -22, 10, 1, 10, dyed('weave', 0.30, 0.20, 0.11), [-0.36, 0.3, 0]), ...chain(1.4, ROPE, [3, -2, 34], [5, -9, 35], [4, -15, 35]),
  ],
  // the same once it lies on the ground: round, a little slumped, and with its knot and its two ears
  home_sack_flat: [
    cm(0, 9.5, -4, 37, 19, 34, sacking, [0, 0, 0.03]), cm(0, 13, -4, 27, 26, 36, sacking), cm(0, 12.5, -4, 24.5, 24.5, 32, sacking, [0, 0, 0.785]), cm(0, 9.5, -25, 30, 18, 12, sacking, [-0.10, 0, 0]), cm(0, 10.5, -26, 21, 21, 11, sacking, [-0.14, 0, 0]), cm(0, 8, -34, 22, 14, 8, sacking, [-0.2, 0, 0]), ...[1, -1].map((x) => cm(x * 13, 5, -35, 7, 7, 8, sacking, [0.2, x * 0.6, x * 0.5])),
    cm(0, 9.5, 17, 29, 18, 12, sacking, [0.10, 0, 0]), cm(0, 10.5, 18, 20, 21, 11, sacking, [0.16, 0, 0]), cm(0, 9, 26, 18, 14, 8, sacking, [0.24, 0, 0]), cm(0, 7.6, 32, 10, 9.5, 7, sacking, [0.2, 0, 0]), cm(0, 7.2, 34.6, 11.6, 11, 3, ROPE, [0.2, 0, 0]), cm(0, 6.8, 39.5, 15, 10, 7, sacking, [0.15, 0, 0.08]), cm(0, 6.6, 43.4, 18, 11.4, 3, dyed('weave', 0.55, 0.43, 0.25), [0.15, 0, 0.08]),
    cm(8, 24.2, -10, 10, 1, 10, dyed('weave', 0.30, 0.20, 0.11), [0, 0.3, -0.34]), ...chain(1.4, ROPE, [4, 11, 35], [9, 4, 36.5], [13, 0.7, 34], [18, 0.7, 36]),
  ],
  // an open tray with a handle, and everything in it that one needs to mend something
  home_tools: [
    cm(0, 1, 0, 42, 2, 18, OAK), cm(0, 7, 9, 42, 13, 1.8, OAK), cm(0, 7, -9, 42, 13, 1.8, OAK), ...[1, -1].flatMap((x) => [cm(x * 21, 8, 0, 1.8, 16, 19.6, DARK), cm(x * 21, 19, 0, 1.8, 12, 9, DARK)]), rod([-22, 24, 0], [22, 24, 0], 3.2, ASH),
    cm(-4, 11, -4, 30, 9, 0.8, STEEL, [0, 0, 0.16]), cm(13, 14.6, -4, 9, 7, 2.6, OAK, [0, 0, 0.16]), rod([-14, 8, 4], [6, 17, 5], 2.4, ASH), cm(-15, 8, 4, 5, 9, 4.4, IRON, [0, 0, -0.4]), ...around(7, (c, s, i) => [cm(10 + c * 4, 12.4, 4 + s * 2.6, 0.9, 6, 0.9, STEEL, [s * 0.5, i, c * 0.5])]),
  ],
  // its face is on the left side
  home_hammer: [rod([0, 0, 0], [0, 33, 0], 3.2, ASH), cm(0, 2.4, 0, 4, 5, 4, HIDE), cm(0, 35, 0, 11, 6.2, 5.8, IRON), cm(7.4, 35, 0, 4.2, 7.6, 7.6, STEEL), ...[1, -1].map((z) => cm(-9, 33.8, z * 1.8, 8.6, 3, 2.1, STEEL, [0, 0, 0.42]))],
  home_nail: [cm(0, 4, 0, 1.1, 8, 1.1, STEEL), cm(0, 8.3, 0, 2.8, 0.9, 2.8, STEEL)],
  // with this one gets up to a lamp: a cup with a wick at the end of a long pole, and a hook to open the little door
  home_pole: [
    ...chain(2.8, ASH, [0, 0, 0], [0.5, 60, 0.3], [0, 118, 0], [0.3, 152, 0]), cm(0, 1.4, 0, 3.6, 3, 3.6, IRON), cm(0.2, 34, 0.2, 3.8, 15, 3.8, HIDE), cm(0.2, 76, 0.2, 3.8, 15, 3.8, HIDE), cm(0.3, 150, 0, 3.8, 6, 3.8, BRASS), cm(0.3, 155, 0, 7, 4.4, 7, BRASS), cm(0.3, 157.6, 0, 8, 1.2, 8, BRASS), cm(0.3, 159, 0, 1.8, 2.6, 1.8, DARK),
    ...chain(1.5, IRON, [0.3, 148, 2], [0.3, 150, 7], [0.3, 156, 9], [0.3, 160, 7]),
  ],
  home_flame: [cm(0, 3, 0, 4.4, 5, 4.4, EMBER), cm(0, 6.6, 0, 3, 5.4, 3, dyed('plaster', 1.0, 0.56, 0.12, { glow: 10 }), [0, 0.785, 0]), cm(0, 10.4, 0, 1.6, 3.6, 1.6, EMBER)],
  // a leaf as large as an umbrella. Its stalk bends over to the left, so that the leaf is above the head of whoever holds it beside the face
  home_leaf: [
    ...chain(2.8, dyed('moss', 0.36, 0.13, 0.11), [0, -7, 0], [2, 14, 0], [9, 36, 1], [25, 51, 5]), cm(26, 52.4, 5, 32, 1.4, 32, cabbage), ...around(8, (c, s, i) => { const r = 24 + (i % 2) * 2.5, a = (i / 8) * Math.PI * 2; return [cm(26 + c * r, 49.6 - (i % 3) * 0.7, 5 + s * r, 25, 1.3, 22, i % 2 ? cabbage : dyed('moss', 0.17, 0.30, 0.055), [0, -a, -0.22]), rod([26 + c * 2, 53.6, 5 + s * 2], [26 + c * 35, 47.6, 5 + s * 35], 1.7, dyed('moss', 0.50, 0.55, 0.24), 1)]; }),
  ],
  // two corners of it are in their hands, and the middle is on top of the head
  ...Object.fromEntries(([['home_cloth', wool(0.10, 0.24, 0.44), wool(0.62, 0.38, 0.08)], ['home_sacking', sacking, bark]] as const).map(([key, c, line]) => [key, [cm(0, 0, 0, 12, 1.6, 60, c), ...[1, -1].flatMap((x) => [cm(x * 20, -7.2, 0, 34, 1.6, 60, c, [0, 0, -x * 0.43]), cm(x * 36.5, -20, 0, 1.6, 13, 59, c, [0, 0, x * 0.12]), ...[26, -26].map((z) => cm(x * 20, -6.4, z, 35, 1.7, 3, line, [0, 0, -x * 0.43]))]), ...[29.6, -29.6].flatMap((z) => [cm(0, -5, z, 36, 9, 1.5, c, [z > 0 ? -0.1 : 0.1, 0, 0])])]])),
  // washing: full of wet things, or of dry ones that are folded
  ...Object.fromEntries([0, 1, 2, 3, 4].flatMap((n) => [[`home_tub_${n}`, tub(n)], [`home_tub_dry_${n}`, tub(n, true)]])),
  ...washing('sheet', sheet(white, lake), 60, white, lake), ...washing('blanket', sheet(ochre, bark), 60, ochre, bark), ...washing('shirt', shirt(berry, white), 31, berry, white), ...washing('smock', shirt(lake, ochre), 31, lake, ochre), ...washing('trousers', trousers(bark, ochre), 29, bark, ochre), ...washing('breeches', trousers(fern, bark), 29, fern, bark), ...washing('towel', towel(white, berry), 28, white, berry), ...washing('shawl', towel(dusk, ochre), 28, dusk, ochre),
  ...washing('socks', socks(white, berry), 21, white, berry, 15.4), ...washing('stockings', socks(ochre, lake), 21, ochre, lake, 15.4),
};
