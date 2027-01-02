import type { ItemBox } from '../models.ts';
import { ASH, BARK, DARK, HIDE, LEAF, OAK, RINGS, ROPE, STEEL, WICKER, chain, cm, dyed, ring, rod, round } from './kit.ts';

/** For those who cut wood, and for those who look for berries, herbs and mushrooms. */

const berry = dyed('plaster', 0.34, 0.02, 0.07), cap = dyed('plaster', 0.56, 0.10, 0.05), stalk = dyed('plaster', 0.80, 0.74, 0.60), apple = dyed('plaster', 0.62, 0.05, 0.03);
/** A basket with a handle, and something in it. */
const basket = (...fill: ItemBox[]): ItemBox[] => [
  cm(0, 1, 0, 30, 2, 20, WICKER), cm(0, 9, 11, 34, 16, 2, WICKER, [0.14, 0, 0]), cm(0, 9, -11, 34, 16, 2, WICKER, [-0.14, 0, 0]), cm(17, 9, 0, 2, 16, 22, WICKER, [0, 0, -0.14]), cm(-17, 9, 0, 2, 16, 22, WICKER, [0, 0, 0.14]),
  cm(0, 17, 12.4, 38, 2.4, 2.6, DARK), cm(0, 17, -12.4, 38, 2.4, 2.6, DARK), cm(18.4, 17, 0, 2.6, 2.4, 25, DARK), cm(-18.4, 17, 0, 2.6, 2.4, 25, DARK),
  ...chain(2.4, DARK, [18, 16, 0], [16, 28, 0], [9, 35, 0], [-9, 35, 0], [-16, 28, 0], [-18, 16, 0]), ...fill,
];
/** `n` of them lie in there, next to each other and a little on top of each other. */
const heap = (n: number, put: (x: number, y: number, z: number, i: number) => ItemBox[]): ItemBox[] => Array.from({ length: n }, (_, i) => { const a = i * 2.4, r = Math.sqrt((i + 0.4) / n); return put(Math.cos(a) * r * 12.5, 15 + (1 - r) * 3.5, Math.sin(a) * r * 7.5, i); }).flat();
const bed = (r: number, g: number, b: number, tex = 'moss') => cm(0, 13, 0, 31, 1.6, 20, dyed(tex, r, g, b));

export const WOODS: Record<string, ItemBox[]> = {
  basket: basket(cm(0, 6, 0, 31, 1, 20, HIDE)),
  basket_berries: basket(bed(0.16, 0.01, 0.035, 'plaster'), ...heap(16, (x, y, z, i) => [cm(x, y, z, 4.2, 3.8, 4.2, berry, [0.3, i, 0.2])]), ...heap(4, (x, y, z, i) => [cm(x * 0.9, y + 1.6, z * 0.9, 6, 0.8, 3.4, LEAF, [0.2, i * 1.3, 0.3])])),
  basket_mushrooms: basket(bed(0.10, 0.11, 0.03), ...heap(8, (x, y, z, i) => [cm(x, y, z, 2.6, 5, 2.6, stalk, [0.5 * Math.cos(i), 0, 0.5 * Math.sin(i)]), cm(x + Math.sin(i), y + 2.8, z + Math.cos(i), 7, 2.8, 7, i % 3 ? cap : dyed('plaster', 0.52, 0.36, 0.20), [0.5 * Math.cos(i), 0, 0.5 * Math.sin(i)])])),
  basket_herbs: basket(bed(0.07, 0.13, 0.03), ...heap(14, (x, y, z, i) => [cm(x, y + 3, z, 1.6, 12 + (i % 3) * 3, 1.2, i % 4 ? LEAF : dyed('moss', 0.16, 0.26, 0.05), [0.5 * Math.cos(i * 2), i, 0.5 * Math.sin(i * 2)])]), ...heap(5, (x, y, z, i) => [cm(x * 0.8, y + 9, z * 0.8, 3, 3, 3, i % 2 ? dyed('plaster', 0.50, 0.24, 0.62) : dyed('plaster', 0.86, 0.66, 0.10), [0, i, 0.5])])),
  basket_apples: basket(bed(0.17, 0.08, 0.035, 'leather'), ...heap(9, (x, y, z, i) => [cm(x, y, z, 7, 6.6, 7, apple, [0.2, i, 0.15]), cm(x, y + 4, z, 0.9, 2.4, 0.9, DARK, [0, 0, 0.3])])),
  // what one holds between two fingers before it gets in there
  sprig: [rod([0, -4, 0], [0, 12, 0], 1, LEAF), ...[0, 1, 2, 3, 4].map((i) => cm(i % 2 ? 3 : -3, 2 + i * 2.6, 0, 5, 0.8, 2.8, LEAF, [0, 0, i % 2 ? 0.5 : -0.5])), ...[0, 1, 2].map((i) => cm(Math.cos(i * 2) * 2.4, 11 + i, Math.sin(i * 2) * 2.4, 2.8, 2.8, 2.8, berry))],
  toadstool: [cm(0, 3, 0, 3, 7, 3, stalk), cm(0, 7.5, 0, 9, 3, 9, cap), cm(0, 9.4, 0, 6, 1.6, 6, cap), cm(2.4, 9.4, 3, 1.8, 1, 1.8, stalk), cm(-2, 10.3, -1, 1.8, 0.6, 1.8, stalk)],
  fruit: [cm(0, 0, 0, 7, 6.6, 7, apple, [0, 0.4, 0]), cm(0, 0, 0, 5.4, 7.4, 5.4, apple), cm(0, 4.4, 0, 0.9, 2.6, 0.9, DARK, [0, 0, 0.3]), cm(1.8, 4.6, 0, 3.6, 0.6, 2, LEAF, [0, 0, 0.3])],
  // a block to split logs on, with the marks of many blows, and a log that stands on it
  stump: [...round(0, 19, 0, 23, 38, BARK), ...round(0, 38.4, 0, 21, 1, RINGS), cm(3, 39.05, -2, 20, 0.3, 1.2, DARK, [0, 0.5, 0]), cm(-4, 39.05, 3, 14, 0.3, 1, DARK, [0, -0.3, 0]), cm(1, 39.05, 6, 16, 0.3, 0.9, DARK, [0, 0.1, 0])],
  billet: [...round(0, 15, 0, 8.5, 30, BARK), ...round(0, 30.2, 0, 7.8, 0.6, RINGS)],
  // the two halves of one, with the fresh wood towards the middle
  half_left: [cm(4, 15, 0, 7.4, 30, 15, BARK), cm(0.5, 15, 0, 1.4, 29.4, 14.4, RINGS), cm(4, 30.2, 0, 6.6, 0.6, 14, RINGS)],
  half_right: [cm(-4, 15, 0, 7.4, 30, 15, BARK), cm(-0.5, 15, 0, 1.4, 29.4, 14.4, RINGS), cm(-4, 30.2, 0, 6.6, 0.6, 14, RINGS)],
  // three logs for the shoulder, tied together, lying along z
  logs: [...([[-7, 7], [7, 7], [0, 19]] as const).flatMap(([x, y]) => [cm(x, y, 0, 12.6, 12.6, 92, { ...BARK, grain: 2 }), cm(x, y, 46.4, 11, 11, 1, RINGS), cm(x, y, -46.4, 11, 11, 1, RINGS)]), ...[-24, 24].flatMap((z) => chain(2, ROPE, [-13.6, 1, z], [-14.4, 12, z], [-6, 25.6, z], [6, 25.6, z], [14.4, 12, z], [13.6, 1, z], [-13.6, 0.4, z]))],
  log: [cm(0, 0, 0, 13, 13, 46, { ...BARK, grain: 2 }), cm(0, 0, 23.3, 11.4, 11.4, 0.8, RINGS), cm(0, 0, -23.3, 11.4, 11.4, 0.8, RINGS)],
  // a trestle with a long log across it, which lies along x
  trestle: [...[-26, 26].flatMap((x) => [rod([x, 0, -24], [x, 66, 15], 5, OAK), rod([x, 0, 24], [x, 66, -15], 5, OAK), cm(x, 22, 0, 4, 4, 34, OAK)]), cm(0, 22, 0, 52, 4, 4, OAK), cm(4, 56.5, 0, 120, 15, 15, { ...BARK, grain: 0 }), cm(64.4, 56.5, 0, 1, 13, 13, RINGS), cm(-56.4, 56.5, 0, 1, 13, 13, RINGS)],
  // a bow saw: its blade runs along y, the teeth are on the +x side
  saw: [cm(9, 0, 0, 3.4, 74, 0.7, STEEL), ...Array.from({ length: 12 }, (_, i) => cm(11, -33 + i * 6, 0, 1.8, 2.6, 0.6, STEEL, [0, 0, 0.785])), rod([9, 37, 0], [-9, 36, 0], 3, ASH), rod([9, -37, 0], [-9, -36, 0], 3, ASH), ...chain(3.2, ASH, [-8, 36, 0], [-13, 20, 0], [-14, 0, 0], [-13, -20, 0], [-8, -36, 0])],
  // brushwood in a bundle
  bundle: [...Array.from({ length: 9 }, (_, i) => cm(Math.cos(i * 2.4) * Math.sqrt(i) * 3.2, 8 + Math.sin(i * 2.4) * Math.sqrt(i) * 3.2, 0, 4, 4, 62 + (i % 3) * 8, { ...BARK, grain: 2 }, [0.03 * ((i % 3) - 1), 0.04 * ((i % 4) - 1.5), 0])), ...ring(11.5, 8, 8, 1.4, 2.6, ROPE, true)],
};
