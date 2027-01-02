import type { ItemBox } from '../models.ts';
import { ASH, BARK, BONE, BRASS, DARK, HIDE, IRON, LEAF, LINEN, OAK, RINGS, STEEL, chain, cm, dyed, ring, rod, type Look } from './kit.ts';

/** For those who have some time to themselves: what they eat and drink, play and knit with, and a picture that is not finished yet. */

/** The same somewhere else. */
const moved = (boxes: ItemBox[], x: number, y: number, z: number): ItemBox[] => boxes.map((b) => ({ ...b, from: [b.from[0] + x * 0.16, b.from[1] + y * 0.16, b.from[2] + z * 0.16], to: [b.to[0] + x * 0.16, b.to[1] + y * 0.16, b.to[2] + z * 0.16] }));
/** A slice of a log, a cheese, a plate: something flat with eight sides. */
const disc = (x: number, y: number, z: number, r: number, h: number, look: Look): ItemBox[] => [0, 1, 2, 3].map((i) => cm(x, y - i * 0.03, z, r * 0.83, h - i * 0.02, r * 2, look, [0, (i * Math.PI) / 4, 0]));

// ------------------------------------------------------------------ food. The fist has it at its origin, and bites are taken off at the top

const CRUST = dyed('clay', 0.50, 0.24, 0.075), GOLD = dyed('clay', 0.70, 0.42, 0.17), CRUMB = dyed('plaster', 0.84, 0.70, 0.45), SKIN = dyed('plaster', 0.62, 0.05, 0.025), FLESH = dyed('plaster', 0.88, 0.82, 0.56);
const DOUGH = dyed('clay', 0.62, 0.36, 0.14, { scale: 3 }), CHIP = dyed('plaster', 0.12, 0.045, 0.018), FILLING = dyed('plaster', 0.72, 0.27, 0.035, { scale: 3 }), ROOT = dyed('plaster', 0.86, 0.30, 0.03), BROTH = dyed('plaster', 0.34, 0.13, 0.035);

/** How far each of these sticks out of the fist after so many bites, in centimetres from its middle. */
export const BITES = { bread: [19, 15.4, 12, 9], apple: [13.4, 12.6, 12, 11.6], cookie: [13.4, 11.2, 9.2, 7.6], pumpkin_pie: [18, 15, 12, 9], carrot: [21, 16.5, 12.5, 9] } as const;

const loaf = (k: number): ItemBox[] => {
  const top = BITES.bread[k]!;
  return [cm(0, (top - 7) / 2, 0, 9, top + 7, 7.6, CRUST), cm(0, (top - 7) / 2, 0.5, 6.4, top + 6, 8, CRUST), cm(0, -7.6, 0, 6.6, 1.8, 5.6, CRUST), ...[16, 11.4, 7].filter((y) => y < top - 1).flatMap((y) => [cm(0, y, 4.3, 7.4, 1.5, 0.9, GOLD, [0, 0, 0.55])]), ...(k ? [cm(0, top + 0.1, 0, 7.8, 0.9, 6.4, CRUMB), cm(-2.2, top + 0.9, 0.3, 3, 1.5, 5.6, CRUMB), cm(3.7, top + 0.7, 0, 1.4, 2, 6.6, CRUST), cm(-4, top + 0.5, 0, 0.9, 2.6, 5.8, CRUST)] : [cm(0, top + 0.6, 0, 6.4, 1.8, 5.4, CRUST)])];
};
const pome = (k: number): ItemBox[] => [
  cm(0, 14, 0, 0.9, 2.8, 0.9, DARK, [0, 0, 0.3]), cm(1.9, 14.4, 0, 3.8, 0.6, 2.2, LEAF, [0, 0, 0.3]),
  ...(k === 0 ? [cm(0, 9, 0, 9, 8, 9, SKIN), cm(0, 9, 0, 7.2, 9.4, 7.2, SKIN)]
    : k === 1 ? [cm(0, 9, 1.4, 9, 8, 6.2, SKIN), cm(0, 9, 1, 7.2, 9.4, 5.4, SKIN), cm(0, 6.3, -1.4, 8, 2.8, 6, SKIN), cm(0, 9.6, -2, 6, 4.8, 2.4, FLESH)]
      : k === 2 ? [cm(0, 9, 2.4, 8, 7.4, 3.6, SKIN), cm(0, 5.6, 0, 7, 2, 7, SKIN), cm(0, 12.6, 0, 6.6, 1.8, 6.6, SKIN), cm(0, 9.2, 0, 5.2, 5.4, 4, FLESH)]
        : [cm(0, 5.8, 0, 6, 1.8, 6, SKIN), cm(0, 12.5, 0, 5.6, 1.6, 5.6, SKIN), cm(0, 9.2, 0, 2.8, 5.4, 2.8, FLESH), cm(0.9, 9, -1.2, 1, 1.8, 0.8, CHIP)]),
];
const biscuit = (k: number): ItemBox[] => {
  const top = BITES.cookie[k]!, y = 8.6, turned = [0.2, 0.985, 1.77, 2.556], rows = k ? [[9.4, 4, top]] : [];
  return [...(k ? rows.map(([w, a, b]) => cm(0, (a! + b!) / 2, 0, w! - k * 0.5, b! - a!, 2, DOUGH)) : turned.map((r, i) => cm(0, y, i * 0.03, 9.6, 4, 1.9 - i * 0.05, DOUGH, [0, 0, r]))), ...(k ? [cm(-2.6, top + 0.5, 0, 2.6, 1.6, 1.8, DOUGH), cm(3.2, top + 0.4, 0, 1.8, 1.2, 1.8, DOUGH)] : []),
    ...([[-2.6, 10.6], [1.4, 11.2], [3, 7.8], [-0.4, 7.6], [-3, 6.6], [0.8, 5.6]] as const).filter(([, h]) => h < top - 0.6).map(([x, h], i) => cm(x, h, 0, 1.6, 1.5, 2.6, CHIP, [0, 0, i * 0.7]))];
};
const wedge = (k: number): ItemBox[] => {
  const top = BITES.pumpkin_pie[k]!;
  return [cm(0, 3.4, 0.6, 12.6, 3.4, 5.6, GOLD), ...[[6.5, 11.4], [9.5, 8.8], [12.5, 6.2], [15.5, 3.6]].filter(([y]) => y! < top).flatMap(([y, w]) => [cm(0, y!, 0.9, w!, 3.1, 2.8, FILLING), cm(0, y!, -1.2, w! + 0.3, 3.1, 1.4, DOUGH)]), ...(k ? [cm(-1.2, top, 0.5, 2.6, 1.2, 2.4, FILLING)] : [cm(0, 17.4, 0.5, 1.8, 1.4, 2.4, FILLING)]), ...(k < 2 ? [cm(0.4, 8, 2.9, 4, 3.6, 1.6, LINEN, [0, 0, 0.5])] : [])];
};
const root = (k: number): ItemBox[] => {
  const top = BITES.carrot[k]!;
  return [...[[-5, 5.6], [-1, 5.5], [3, 5.2], [7, 4.8], [11, 4.1], [15, 3.3], [18.6, 2.3]].filter(([y]) => y! < top).map(([y, w]) => { const h = Math.min(4.2, top - y! + 2.1); return cm(0, y! - 2.1 + h / 2, 0, w!, h, w!, ROOT); }), ...[4, 9, 13].filter((y) => y < top - 2).map((y, i) => cm(i % 2 ? 0.8 : -0.8, y, 0, 3.6 - i * 0.4, 0.5, 5.3 - i * 0.7, CRUST)), ...(k ? [cm(0, top + 0.1, 0, 2.6, 0.5, 2.6, GOLD)] : []), ...[0, 1, 2, 3, 4].map((i) => cm(Math.cos(i * 2.4) * 2.2, -12, Math.sin(i * 2.4) * 2.2, 1.5, 11, 1.5, LEAF, [0.32 * Math.sin(i * 2.4) * -1, 0, 0.32 * Math.cos(i * 2.4)]))];
};
const stages = (name: string, make: (k: number) => ItemBox[]): Record<string, ItemBox[]> => Object.fromEntries([0, 1, 2, 3].map((k) => [`rest_${name}_${k}`, make(k)]));

/** A bowl on the palm of a hand, and the spoon that goes with it, empty and full. */
const bowl: ItemBox[] = [cm(0, 6.8, 0, 7, 1.6, 7, DARK), cm(0, 8, 0, 11, 1.8, 11, OAK), ...ring(6.7, 11, 8, 1.5, 5.4, OAK), ...ring(7.2, 13.4, 8, 0.8, 1.2, DARK), ...disc(0, 11.6, 0, 6.4, 1, BROTH), ...([[-2.6, 1.4, ROOT], [2.4, 2.6, ROOT], [0.6, -2.8, GOLD], [3.4, -1, LEAF], [-1.6, -1.8, GOLD], [-3.6, -1.2, ROOT]] as const).map(([x, z, look], i) => cm(x, 12.3, z, 1.9, 1, 1.7, look, [0, i, 0]))];
const ladle: ItemBox[] = [rod([0, -5, 0], [0, 14, 0], 1.3, ASH, 1), cm(0, 16.4, 0, 3.8, 5.6, 1.1, ASH), cm(0, 16.4, 0.7, 2.6, 4.4, 0.8, DARK)];

// ------------------------------------------------------------------ on the table

const ALE = dyed('plaster', 0.86, 0.80, 0.62);
const mug: ItemBox[] = [cm(0, 0.8, 0, 7.4, 1.6, 7.4, DARK), ...ring(4.3, 6.4, 8, 1.4, 12.4, OAK), ...disc(0, 10.8, 0, 4, 1, ALE), ...ring(4.95, 2.6, 8, 0.7, 1.5, IRON), ...ring(4.95, 10.2, 8, 0.7, 1.5, IRON), ...chain(1.9, DARK, [-4.8, 10.4, 0], [-9.4, 10.6, 0], [-10.8, 8.4, 0], [-10.8, 4.2, 0], [-9.4, 2.2, 0], [-4.8, 2.4, 0])];
const POT = dyed('plaster', 0.50, 0.22, 0.11, { scale: 3 }), GLAZE = dyed('plaster', 0.16, 0.30, 0.36, { scale: 3 });
const jug: ItemBox[] = [...disc(0, 1.5, 0, 6.2, 3, POT), ...disc(0, 9, 0, 8.6, 12, POT), ...disc(0, 16.2, 0, 6.6, 3, GLAZE), ...disc(0, 20.4, 0, 4.4, 6, GLAZE), ...disc(0, 23.8, 0, 5.4, 1.4, POT), ...disc(0, 24.4, 0, 3.8, 0.5, CHIP), ...disc(0, 11, 0, 8.9, 1.4, GLAZE), ...chain(2, POT, [4.6, 22, 0], [10, 20, 0], [11.4, 14, 0], [8, 7, 0])];
const CHECK = dyed('weave', 0.78, 0.33, 0.28), RED = dyed('weave', 0.56, 0.055, 0.04), WHITE = dyed('weave', 0.88, 0.85, 0.77), CHEESE = dyed('plaster', 0.86, 0.60, 0.13), RIND = dyed('plaster', 0.62, 0.30, 0.05);
/** How high the board is on which a picnic is spread, and how long and wide it is. It has to look out of the grass. */
const BOARD = 35, LONG = 104;
/** One side of the cloth that hangs down from there. */
const hem = (a: number): ItemBox[] => { const at = (along: number, y: number, w: number, h: number, d: number, look: Look): ItemBox => { const out = LONG / 2 + 0.9 + (BOARD - y) * 0.10; return a % 2 ? cm((a - 2) * out, y, along, d, h, w, look, [0, 0, (a - 2) * 0.10]) : cm(along, y, (a - 1) * out, w, h, d, look, [(1 - a) * 0.10, 0, 0]); }; return [at(0, BOARD - 6.6, LONG + 1, 14, 1, WHITE), ...[-31, 0, 31].map((x) => at(x, BOARD - 6.6, 15, 14.1, 1.3, CHECK)), at(0, BOARD - 13.4, LONG + 2, 2, 1.6, RED)]; };
/** What there is to eat at a picnic, in the middle of whoever sits around it: on a checked cloth over a board that lies on two logs. */
const spread: ItemBox[] = [
  ...[-27, 27].flatMap((x) => disc(x, (BOARD - 4) / 2, 0, 13, BOARD - 4, BARK)), cm(0, BOARD - 2.6, 0, LONG - 2, 2.6, LONG - 2, OAK), ...[0, 1, 2, 3].flatMap(hem), ...[-1, 1].flatMap((a) => [-1, 1].map((c) => cm(a * (LONG / 2 + 1.1), BOARD - 6.6, c * (LONG / 2 + 1.1), 2.2, 13.2, 2.2, WHITE))), ...moved([
  cm(0, -0.5, 0, LONG + 1, 1.2, LONG + 1, WHITE), ...[-31, 0, 31].flatMap((a) => [cm(a, -0.4, 0, 15, 1.3, LONG + 1, CHECK), cm(0, -0.4, a, LONG + 1, 1.36, 15, CHECK)]), ...[-31, 0, 31].flatMap((a) => [-31, 0, 31].map((c) => cm(a, -0.3, c, 15, 1.5, 15, RED))),
  // bread on a board, and a knife
  cm(-21, 2, -15, 40, 2, 21, OAK, [0, 0.35, 0]), cm(-23, 7.2, -15, 23, 8.4, 11, CRUST, [0, 0.35, 0]), cm(-23, 11, -15, 19, 2.6, 8.4, CRUST, [0, 0.35, 0]), ...[-7, -1, 5].map((x) => cm(-23 + x * 0.94, 12.2, -15 - x * 0.34, 1.7, 1.2, 7.6, GOLD, [0, 0.95, 0])), cm(-8.6, 5.2, -19.6, 1.8, 7, 9.6, CRUMB, [0, 0.35, -0.9]), cm(-10.6, 7.3, -18.8, 1, 7.6, 9.8, CRUMB, [0, 0.35, 0]),
  cm(-4, 3.3, -8, 15, 0.5, 2.6, STEEL, [0, -0.5, 0]), cm(4.6, 3.4, -4.1, 7, 1.6, 2, DARK, [0, -0.5, 0]),
  // cheese with a piece cut out of it
  cm(27, 1.9, -19, 27, 1.4, 27, OAK, [0, 0.2, 0]), ...disc(27, 6, -20, 10.4, 7, CHEESE), ...disc(27, 9.8, -20, 10.4, 0.9, RIND), cm(20.4, 6.4, -12.4, 9, 8.4, 9, CHEESE, [0, 0.785, 0]), cm(13.4, 4.2, -25, 10, 5, 4.4, CHEESE, [0, 0.9, 0]), cm(13.1, 4.2, -27.4, 10, 5.1, 0.8, RIND, [0, 0.9, 0]),
  // apples in a bowl, a pie, and a jug
  ...moved([cm(0, 1.6, 0, 10, 1.6, 10, DARK), ...ring(9.4, 4.8, 8, 1.6, 6, OAK), ...([[-4, 2], [4, 3], [0, -4.4], [0.4, 0.6]] as const).flatMap(([x, z], i) => [cm(x, i === 3 ? 12 : 7.8, z, 7.6, 6.8, 7.6, SKIN, [0.1, i, 0.1]), cm(x, i === 3 ? 16.2 : 12, z, 0.9, 2.4, 0.9, DARK)])], 6, 1, 23),
  ...moved([...disc(0, 2, 0, 13, 3, DOUGH), ...disc(0, 3.9, 0, 11.4, 1.4, FILLING), ...ring(12.6, 4.2, 12, 2.6, 2.2, GOLD), cm(0, 5, 0, 4.6, 1.4, 4.6, WHITE, [0, 0.6, 0])], -29, 0, 24), ...moved(jug, 35, 0, 15),
  ], 0, BOARD, 0),
];

// ------------------------------------------------------------------ a game

/** One square of the board, in centimetres, and how high board and men are. */
const SQUARE = 6.2, PALE = dyed('birch_planks', 0.62, 0.46, 0.26), MAROON = dyed('plaster', 0.30, 0.035, 0.022);
const man = (look: Look, top: Look): ItemBox[] => [...disc(0, 1.1, 0, 2.7, 2.2, look), cm(0, 2.3, 0, 2.6, 0.5, 2.6, top)];

// ------------------------------------------------------------------ wool

/** Two colours each, for the one who knits. */
const WOOL: readonly (readonly [Look, Look])[] = [[dyed('weave', 0.52, 0.10, 0.05), dyed('weave', 0.84, 0.76, 0.58)], [dyed('weave', 0.07, 0.27, 0.28), dyed('weave', 0.80, 0.56, 0.16)], [dyed('weave', 0.20, 0.27, 0.07), dyed('weave', 0.82, 0.78, 0.64)], [dyed('weave', 0.13, 0.13, 0.36), dyed('weave', 0.74, 0.34, 0.40)]];
/** A strip of the scarf, as wide as it is and so many centimetres long. It goes down from the needle and over whatever is in its way, strip after strip. */
export const ROW = 4.2;
const knitted = (look: Look): ItemBox[] => [cm(0, 0, 0, 17, ROW + 0.5, 1.3, look), ...[-6.9, -2.3, 2.3, 6.9].map((x) => cm(x, 0, 0, 2.2, ROW + 0.2, 2.2, look))];
/** The stitches on the needle, which goes along x. */
const loops = (look: Look): ItemBox[] => Array.from({ length: 8 }, (_, i) => cm(-7.3 + i * 2.08, -0.5, 0, 1.3, 2.7, 2.3, look, [0, 0, 0.18]));
const clew = ([a, b]: readonly [Look, Look]): ItemBox[] => [cm(0, 0, 0, 9, 9, 9, a), cm(0, 0, 0, 9.2, 9.2, 8.8, a, [0.785, 0.3, 0]), cm(0, 0, 0, 8.8, 9.2, 9.2, a, [0, 0.3, 0.785]), ...[0.2, 0.9, 1.7, 2.5].map((r, i) => cm(0, 0, 0, 11.4, 1, 1.1, i % 2 ? b : a, [r, r * 2, r])), ...[0.5, 1.3, 2.1].map((r) => cm(0, 0, 0, 1.1, 11, 1.1, a, [r, r, 0.4])), ...[-2.4, 0, 2.4].map((x) => cm(x, 5.2, 0, 1, 0.8, 8, b, [0, 0.35, 0]))];

// ------------------------------------------------------------------ a picture

/** The colours on the palette, in the order in which the brush knows them. */
export const PAINTS: readonly (readonly [number, number, number])[] = [[0.22, 0.45, 0.72], [0.14, 0.34, 0.07], [0.60, 0.07, 0.035], [0.90, 0.62, 0.08], [0.90, 0.87, 0.78], [0.24, 0.12, 0.05]];
const ink = (r: number, g: number, b: number) => dyed('plaster', r, g, b, { scale: 3 });
/** One touch of the brush: something flat on the canvas, which is 62 wide and 46 high, with its middle at x and y. x is to the left of whoever stands in front of it. */
export interface Touch { x: number; y: number; w: number; h: number; box: ItemBox }
/** What is painted with one colour before the brush gets another one. */
export interface Stroke { paint: number; touches: readonly Touch[] }
/** `layer`: how many layers of paint are below it. */
const dab = (x: number, y: number, w: number, h: number, layer: number, look: Look, turned = 0): Touch => ({ x, y, w, h, box: cm(x, y, -1.3 - layer * 0.14, w, h, 0.5, look, [0, 0, turned]) });
/** From one edge to the other, in four goes. */
const band = (y: number, h: number, layer: number, look: Look, tilt = 0): Touch[] => [23.2, 7.7, -7.7, -23.2].map((x) => dab(x, y + x * tilt, 15.7, h, layer, look));
const step = (paint: number, ...touches: Touch[]): Stroke => ({ paint, touches });
const SKY = ink(0.38, 0.62, 0.84), HAZE = ink(0.72, 0.82, 0.86), FAR = ink(0.24, 0.40, 0.44), HILL = ink(0.20, 0.38, 0.10), LAWN = ink(0.34, 0.52, 0.10), SUN = ink(0.95, 0.74, 0.16), WALL = ink(0.86, 0.80, 0.64), ROOF = ink(0.56, 0.11, 0.05), BEAM = ink(0.20, 0.10, 0.045), TREE = ink(0.07, 0.22, 0.05), CLOUD = ink(0.95, 0.94, 0.90), WAY = ink(0.66, 0.50, 0.28);
const DUSK = ink(0.36, 0.20, 0.42), GLOW = ink(0.90, 0.40, 0.16), SHINE = ink(0.96, 0.70, 0.30), SEA = ink(0.08, 0.17, 0.36), WAVE = ink(0.18, 0.34, 0.54), SAIL = ink(0.94, 0.90, 0.78), ISLE = ink(0.13, 0.11, 0.20);
const FLEECE = ink(0.90, 0.86, 0.76), FACE = ink(0.13, 0.09, 0.07), PINK = ink(0.80, 0.34, 0.36), MEADOW = ink(0.26, 0.46, 0.10);
/** What they paint: a house among hills, a boat at sunset, and somebody they know from the meadow. */
export const PICTURES: readonly (readonly Stroke[])[] = [
  [
    step(0, ...band(17, 12, 0, SKY), ...band(7, 9, 0, SKY)), step(4, ...band(1, 6, 1, HAZE)), step(0, dab(18, -2, 27, 9, 2, FAR, 0.12), dab(-4, -3, 22, 8, 2, FAR, -0.05), dab(-22, -2.4, 18, 9, 2, FAR, -0.12)),
    step(1, ...band(-9, 11, 3, HILL, 0.04)), step(1, ...band(-17.6, 10.8, 4, LAWN)), step(3, dab(-18, 15, 7.4, 7.4, 1, SUN), dab(-18, 15, 7, 7, 1.5, SUN, 0.785)),
    step(4, dab(15, -7.5, 9, 11, 5, WALL), dab(7, -7.5, 9, 11, 5, WALL)), step(2, dab(11, -0.6, 21, 4, 6, ROOF), dab(11, 2.4, 15, 3.2, 6, ROOF), dab(11, 4.6, 9, 2.4, 6, ROOF), dab(15.6, 5, 2.6, 5, 5.4, ROOF)),
    step(5, dab(8.4, -9.6, 4, 7, 6, BEAM), dab(14.6, -7, 4.4, 4, 6, BEAM)), step(3, dab(14.6, -7, 3, 2.8, 7, SUN), dab(7.4, -14.6, 4.4, 4.4, 5, WAY), dab(4.6, -18.2, 5.6, 4.6, 5, WAY), dab(0.4, -21.4, 8, 3.4, 5, WAY)),
    step(5, dab(-15, -9, 2.8, 14, 7, BEAM), dab(-17.4, -4.6, 5, 1.4, 7, BEAM, 0.5)), step(1, dab(-15, 1.6, 13, 9, 8, TREE), dab(-13, 6.4, 9, 5, 8, TREE), dab(-19.6, 2.6, 6, 6, 8.4, HILL)),
    step(4, dab(13, 15, 12, 3.4, 2, CLOUD), dab(10, 17, 6, 3, 2, CLOUD), dab(0, 11, 7, 2, 2, CLOUD)), step(2, ...[23, 18, -6, -11, -19, -24].map((x, i) => dab(x, -18 - (i % 3) * 1.6, 1.7, 1.7, 6, i % 2 ? ROOF : SUN, 0.6))),
  ],
  [
    step(0, ...band(17, 12, 0, DUSK)), step(2, ...band(8.4, 7, 0, GLOW)), step(3, ...band(3, 5, 0, SHINE)), step(3, dab(-9, 3.4, 11, 8, 1, SUN), dab(-9, 3.6, 8, 10.6, 1, SUN)),
    step(0, ...band(-5.5, 11, 2, SEA), ...band(-17, 12.2, 2, SEA)), step(5, dab(21, 1.4, 18, 3.4, 2.5, ISLE), dab(23, 3.8, 10, 2.6, 2.5, ISLE)), step(0, ...[[16, -4.6], [20, -13], [2, -10], [6, -18], [-14, -14], [-22, -20], [-20, -6]].map(([x, y]) => dab(x!, y!, 11, 1.3, 3, WAVE))),
    step(3, ...[[-9, -2.4, 10], [-8, -5, 7.4], [-10, -7.8, 8.6], [-8.6, -11, 5.4], [-9.6, -14.6, 6.4]].map(([x, y, w]) => dab(x!, y!, w!, 1.4, 4, SHINE))),
    step(5, dab(9, -8.6, 17, 3.2, 5, BEAM), dab(9, -10.8, 12, 2, 5, BEAM), dab(17.6, -6.8, 3, 1.8, 5, BEAM, 0.5), dab(9, 2, 1.2, 19, 5, BEAM)), step(4, dab(5.4, -2.6, 6, 4.4, 5.5, SAIL), dab(6.2, 1.6, 4.4, 4.4, 5.5, SAIL), dab(7, 5.6, 2.8, 4, 5.5, SAIL), dab(12, -1.8, 4.4, 5.6, 5.5, SAIL), dab(11.2, 3, 2.8, 4.4, 5.5, SAIL)),
    step(2, dab(7, 12, 4, 1.8, 6, ROOF)), step(5, ...[[-10, 18], [-15, 15], [-21, 17]].flatMap(([x, y]) => [dab(x! - 1.3, y!, 3, 0.8, 3, ISLE, 0.5), dab(x! + 1.3, y!, 3, 0.8, 3, ISLE, -0.5)])),
  ],
  [
    step(0, ...band(15, 16, 0, SKY), ...band(2, 11, 0, SKY)), step(1, dab(18, -4, 30, 7, 0.5, HILL, -0.08), dab(-16, -3.6, 32, 7, 0.5, HILL, 0.06)), step(1, ...band(-9, 9.6, 1, MEADOW), ...band(-18.3, 9.4, 1, MEADOW)), step(4, dab(-18, 16, 12, 3.6, 1, CLOUD), dab(-16, 18, 6, 2.6, 1, CLOUD)),
    step(5, ...[10.4, 5, -4.6, -10].map((x) => dab(x, -15, 2.6, 9, 2, FACE))), step(4, dab(8, -3, 13, 14, 3, FLEECE), dab(-1, -2.6, 13, 15, 3, FLEECE), dab(-9.6, -3, 11, 13, 3, FLEECE), dab(-1, 4.6, 21, 4, 3, FLEECE)), step(4, ...[[7.4, -5], [4, 1.6], [1, -2.6], [-3, 3.4], [-6, -4], [-9, 1]].map(([x, y]) => dab(x!, y!, 3.6, 1, 4, CLOUD, 0.4))),
    step(5, dab(15, 4, 9, 12, 5, FACE), dab(9.6, 7.6, 4.4, 2.6, 5, FACE, 0.4), dab(20.4, 7.6, 4.4, 2.6, 5, FACE, -0.4)), step(4, dab(15, 10.4, 8, 4.4, 6, FLEECE), dab(17, 6, 1.8, 2, 6, CLOUD), dab(13, 6, 1.8, 2, 6, CLOUD)), step(5, dab(16.8, 5.8, 0.9, 1.2, 7, FACE), dab(13.2, 5.8, 0.9, 1.2, 7, FACE)), step(2, dab(15, 0.6, 3.4, 1.5, 6, PINK)),
    step(3, dab(20.6, -0.2, 7, 0.8, 7, LAWN, -0.3), dab(24, -1, 3, 3, 8, SUN, 0.4), dab(24, -1, 1.2, 1.2, 8.5, ROOF)), step(2, ...[26, 22, 15, 1, -13, -18, -25].map((x, i) => dab(x, -17 - (i % 3) * 2, 1.8, 1.8, 4, [ROOF, SUN, CLOUD][i % 3]!, 0.6))),
  ],
];

const easel: ItemBox[] = [rod([6, 166, 9], [33, 0, -6], 4, OAK), rod([-6, 166, 9], [-33, 0, -6], 4, OAK), rod([0, 160, 11], [0, 0, 56], 4, OAK), cm(0, 164, 8.6, 18, 5, 4, DARK), cm(0, 50, 0.2, 52, 3.4, 3, OAK), cm(0, 86.4, 0.2, 66, 3, 9, DARK), cm(0, 88.6, -3.8, 66, 1.6, 1.4, DARK), cm(0, 139.6, 5.4, 9, 5, 7, DARK), rod([0, 50, 1.6], [0, 40, 42], 1.2, IRON)];
const palette: ItemBox[] = [cm(0, 0, 0, 27, 1.2, 17, ASH), cm(1, 0, 0, 21, 1.1, 21, ASH), cm(-3, 0, 0, 26, 1, 12, ASH, [0, 0.5, 0]), ...PAINTS.map(([r, g, b], i) => { const a = -0.5 + i * 0.72; return cm(Math.cos(a) * 8.6, 1, Math.sin(a) * 6.8, 4, 1.4, 3.4, ink(r, g, b), [0, a, 0]); }), cm(-4, 0.9, -3, 4.4, 0.7, 3, ink(0.44, 0.52, 0.42), [0, 0.4, 0])];
const brush = (k: number): ItemBox[] => [rod([0, -8, 0], [0, 17, 0], 1.3, DARK), cm(0, 18.4, 0, 1.9, 3.4, 1.9, BRASS), cm(0, 21.6, 0, 2.1, 3.6, 1.7, HIDE), cm(0, 23.6, 0, 1.9, 2.6, 1.6, ink(...PAINTS[k]!))];

export const REST: Record<string, ItemBox[]> = {
  ...stages('bread', loaf), ...stages('apple', pome), ...stages('cookie', biscuit), ...stages('pumpkin_pie', wedge), ...stages('carrot', root),
  rest_bowl: bowl, rest_spoon: ladle, rest_spoon_full: [...ladle, cm(0, 16.4, 1.1, 3, 4.6, 1.2, BROTH), cm(0.5, 17, 1.8, 1.5, 1.4, 0.8, ROOT)],
  rest_mug: mug, rest_jug: jug, rest_cloth: spread,
  // something to sit on, and something to sit around
  rest_stool: [...disc(0, 40, 0, 16, 4, OAK), ...disc(0, 42, 0, 14, 0.4, RINGS), ...[0.5, 2.6, 4.7].map((a) => rod([Math.cos(a) * 8, 39, Math.sin(a) * 8], [Math.cos(a) * 15, 0, Math.sin(a) * 15], 3.6, DARK)), ...[0.5, 2.6, 4.7].map((a, i, l) => { const c = l[(i + 1) % 3]!; return rod([Math.cos(a) * 12, 15, Math.sin(a) * 12], [Math.cos(c) * 12, 15, Math.sin(c) * 12], 2, OAK); })],
  rest_crate: [...[-1, 1].flatMap((a) => [-1, 1].map((c) => cm(a * 30, 28, c * 21, 5, 56, 5, DARK))), ...[9, 23, 37, 51].flatMap((y, i) => [cm(0, y, 24, 64, 11.4, 2.4, i % 2 ? OAK : ASH), cm(0, y, -24, 64, 11.4, 2.4, i % 2 ? ASH : OAK), cm(32.6, y, 0, 2.4, 11.4, 46, i % 2 ? ASH : OAK), cm(-32.6, y, 0, 2.4, 11.4, 46, i % 2 ? OAK : ASH)]), ...[-20.4, -10.2, 0, 10.2, 20.4].map((z, i) => cm(0, 57.4, z, 69, 2.8, 9.8, i % 2 ? ASH : OAK))],
  rest_board: [cm(0, 1, 0, 41.6, 2, 41.6, DARK), cm(0, 1.3, 0, 37.4, 2, 37.4, PALE), ...Array.from({ length: 36 }, (_, i) => i).filter((i) => (Math.floor(i / 6) + i) % 2 === 0).map((i) => cm((2.5 - (i % 6)) * SQUARE, 1.4, (Math.floor(i / 6) - 2.5) * SQUARE, SQUARE, 2, SQUARE, DARK))],
  rest_man_0: man(BONE, LINEN), rest_man_1: man(MAROON, RED),
  // needles with the thumb at their origin, what hangs from one of them, and where the wool comes from
  rest_needle: [rod([0, -10, 0], [0, 24, 0], 0.9, BONE), cm(0, -10.6, 0, 2.4, 1.8, 2.4, RED), cm(0, 24.6, 0, 0.6, 1.6, 0.6, BONE)],
  ...Object.fromEntries(WOOL.flatMap((w, i) => [[`rest_clew_${i}`, clew(w)], [`rest_loops_${i}`, loops(w[0])], [`rest_knit_${i}_0`, knitted(w[0])], [`rest_knit_${i}_1`, knitted(w[1])]] as const)),
  rest_straw: [rod([0, 0, 0], [0, 11, 0], 0.7, LEAF), rod([0, 11, 0], [0.8, 15, 0.6], 1.3, dyed('moss', 0.42, 0.40, 0.12))],
  rest_easel: easel, rest_canvas: [cm(0, 0, 0, 64, 48, 2.2, dyed('weave', 0.86, 0.82, 0.72))], rest_palette: palette,
  ...Object.fromEntries(PAINTS.map((_, i) => [`rest_brush_${i}`, brush(i)])), ...Object.fromEntries(PICTURES.flatMap((p, i) => p.flatMap(({ touches }, k) => [[`rest_art_${i}_${k}`, touches.map((q) => q.box)], ...touches.map((q, j) => [`rest_art_${i}_${k}_${j}`, [q.box]])] as [string, ItemBox[]][]))),
};
