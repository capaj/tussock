import type { ItemBox } from '../models.ts';
import { BONE, BRASS, DARK, HIDE, IRON, OAK, ROPE, chain, cm, dyed, ring, rod, round, type Look } from './kit.ts';

/** What people make music with, and whatever else they need for each other. */

const SPRUCE = dyed('birch_planks', 0.60, 0.42, 0.20), MAPLE = dyed('oak_planks', 0.34, 0.125, 0.05), YEW = dyed('oak_planks', 0.20, 0.065, 0.028), PEAR = dyed('birch_planks', 0.42, 0.19, 0.075), BOXWOOD = dyed('birch_planks', 0.80, 0.56, 0.25), SKIN = dyed('leather', 0.70, 0.60, 0.43), PAINT = dyed('plaster', 0.46, 0.055, 0.035);

/** Something round that stands upright, `r` from the middle to each of its eight sides. */
const tub = (y: number, r: number, h: number, look: Look): ItemBox[] => [0, 1, 2, 3].map((i) => cm(0, y, 0, r * 2, h, r * 0.83, look, [0, (i * Math.PI) / 4, 0]));

// ------------------------------------------------------------------ a lute

/* It is held at the rose, and that is where the middle of its front is. */

/** One layer of its belly: round below, and narrower and narrower up to the neck. `r` is how far it gets from the middle, `z` where its front is, and `d` how thick it is. */
const belly = (r: number, z: number, d: number, look: Look): ItemBox[] => [
  ...[0, 1, 2, 3].map((i) => cm(0, -4, z - d / 2 - i * 0.06, r * 2, r * 0.83, d, look, [0, 0, (i * Math.PI) / 4])),
  ...[-1, 1].map((s) => cm(s * r * 0.34, r * 0.66 - 1, z - d / 2 - 0.3 + s * 0.03, r * 0.72, r * 1.16, d, look, [0, 0, s * 0.52])), cm(0, 15.5, z - d / 2 - 0.4, r * 0.58, 12, d, look),
];
const lute: ItemBox[] = [
  // the belly, its dark edge, and the round back of staves, light and dark ones side by side
  ...belly(17.4, 0, 1.6, SPRUCE), ...belly(18.6, -1.2, 4.6, MAPLE), ...belly(16, -5.6, 3.6, YEW), ...belly(12, -9, 3, MAPLE), cm(0, -3.5, -12.6, 12, 14, 1.6, YEW),
  // the rose, a hole with a lattice in it, and the bridge
  cm(0, 1, 0.2, 9.6, 9.6, 0.4, DARK), cm(0, 1, 0.2, 9.6, 9.6, 0.38, DARK, [0, 0, 0.785]), cm(0, 1, 0.5, 6.4, 6.4, 0.3, PEAR, [0, 0, 0.785]), cm(0, 1, 0.55, 3.6, 3.6, 0.4, DARK, [0, 0, 0.785]), ...[0.39, -0.39, 1.18, -1.18].map((a) => cm(0, 1, 0.6, 12, 0.7, 0.3, PEAR, [0, 0, a])),
  cm(0, -13, 0.8, 15, 2.4, 1.6, DARK),
  // the neck with its frets, and the head that is bent back, with a peg for each string
  cm(0, 36, -2, 5.6, 29, 3.2, MAPLE), cm(0, 35, -0.1, 5.8, 31, 0.9, DARK), ...[27, 31, 35, 39, 43, 47].map((y) => cm(0, y, 0.5, 6.2, 0.6, 0.7, ROPE)), cm(0, 50.4, 0.3, 6.2, 1.2, 1.8, BONE),
  rod([0, 50, -2], [0, 54, -17], 5.4, MAPLE, 3), cm(0, 54.6, -18, 6.4, 3.4, 3.4, DARK, [0.3, 0, 0]),
  ...[0, 1, 2].flatMap((i) => [-1, 1].flatMap((s) => [cm(s * 5, 51 + i * 1.3, -5 - i * 4.4, 5.4, 1, 1, DARK), cm(s * 8, 51 + i * 1.3, -5 - i * 4.4, 1.4, 2.8, 2, DARK)])),
  // five strings
  ...[-2, -1, 0, 1, 2].map((i) => rod([i * 2.1, -13, 1.9], [i * 1.05, 50.4, 1.3], 0.34, BONE)),
];

// ------------------------------------------------------------------ a pipe, a drum, and balls

const turned = (y: number, h: number, r: number, look: Look) => round(0, y, 0, r, h, look);
/** It is held at its beak, and made of light wood. */
const pipe: ItemBox[] = [
  cm(0, 1.6, -0.5, 3.6, 3.6, 2.4, DARK), ...turned(5.5, 5, 2.7, DARK), ...turned(8.8, 1.8, 3.5, BONE), ...turned(32, 46, 2.8, BOXWOOD), ...turned(27, 1.6, 3.3, BRASS), ...turned(48, 1.8, 3.5, BONE), ...turned(52, 7, 3.4, BOXWOOD), ...turned(57, 4, 4.3, BOXWOOD), ...turned(60.2, 3, 5.4, BOXWOOD), ...turned(62.4, 1.8, 6.4, BRASS),
  cm(0, 5.6, 2.6, 2.2, 2.2, 0.7, BONE), ...[13, 17, 21, 31, 35, 39, 43.4].map((y) => cm(0, y, 2.75, 1.5, 1.9, 0.6, DARK)),
];
/** How high the drum is, in metres. It hangs from a strap in front of the belly. */
export const DRUM = 0.255;
const at = (a: number, r: number, y: number): [number, number, number] => [Math.cos(a) * r, y, Math.sin(a) * r];
const drum: ItemBox[] = [
  ...tub(12.5, 15.4, 22, PAINT), ...tub(12.5, 15.7, 2, BRASS), ...ring(15.6, 2, 8, 2.2, 3.4, OAK), ...ring(15.6, 22.4, 8, 2.2, 3.4, OAK), ...tub(24.5, 15.2, 1.8, SKIN), ...tub(0.6, 15.0, 1, SKIN),
  // the cord that keeps the skin tight goes up and down around it
  ...Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return [rod(at(a, 16.6, 21), at(a + Math.PI / 8, 17.2, 4), 0.9, ROPE), rod(at(a + Math.PI / 8, 17.2, 4), at(a + Math.PI / 4, 16.6, 21), 0.9, ROPE)]; }).flat(),
  ...[-1, 1].map((s) => cm(s * 13.2, 20.5, -10.6, 5, 3.6, 2.6, IRON)),
];
/** Over both shoulders, and together between them: seen from the hips. */
const strap: ItemBox[] = [...[-1, 1].flatMap((s) => chain(3.6, HIDE, [s * 13.2, 30.5, 28], [s * 17, 44, 21.5], [s * 19.5, 55.5, 17], [s * 20, 62.4, 8], [s * 20, 62.4, -7], [s * 16, 51, -17.4], [s * 5, 36, -18])), cm(0, 34, -18, 15, 5, 2, HIDE)];
/** Sewn from leather, and filled with grain. */
const ball = (r: number, g: number, b: number): ItemBox[] => { const c = dyed('leather', r, g, b), seam = dyed('leather', r * 0.45, g * 0.45, b * 0.45); return [cm(0, 0, 0, 8.6, 8.6, 8.6, c, [0.4, 0.3, 0.2]), cm(0, 0, 0, 7.4, 10.4, 7.4, c), cm(0, 0, 0, 10.4, 7.4, 7.4, c), cm(0, 0, 0, 7.4, 7.4, 10.4, c), cm(0, 0, 0, 10.6, 1, 7.6, seam), cm(0, 0, 0, 7.6, 1, 10.6, seam)]; };

export const SOCIAL: Record<string, ItemBox[]> = {
  social_lute: lute, social_pipe: pipe, social_drum: drum, social_strap: strap,
  social_ball_0: ball(0.55, 0.07, 0.04), social_ball_1: ball(0.68, 0.42, 0.07), social_ball_2: ball(0.07, 0.22, 0.42),
};
