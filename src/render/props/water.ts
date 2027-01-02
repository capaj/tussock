import { itemModel, tone, type ItemBox, type V3 } from '../models.ts';
import { ASH, BRASS, DARK, HIDE, IRON, OAK, ROPE, STONE, chain, cm, dyed, part, ring, rod, round, type Look } from './kit.ts';

/** For those who have to do with water: nets, pails and whatever goes with them. */

const white = tone('plaster', 0.85, 0.8, 0.7), red = tone('plaster', 0.7, 0.05, 0.03);
/** How long the pole is, and where the reel sits on it, in metres from its end. */
export const POLE = 1.9, CRANK = 0.34;

const TWINE = dyed('weave', 0.60, 0.50, 0.33), CORK = dyed('plaster', 0.52, 0.27, 0.10), COPPER: Look = { ...BRASS, color: [2.5, 0.95, 0.50] }, DROP = dyed('ice', 0.50, 0.70, 0.80), PEBBLE: Look = { ...STONE, color: [1.9, 1.9, 1.95] };
/** A piece of net between two corners above and two below, with so many meshes across and down. Where the next piece begins, its threads go on. */
const mesh = (a: V3, b: V3, c: V3, d: V3, across: number, down: number, w = 1.3): ItemBox[] => {
  const mix = (p: V3, q: V3, t: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t], at = (i: number, j: number) => mix(mix(a, b, i / across), mix(c, d, i / across), j / down);
  return Array.from({ length: across + down - 1 }, (_, i) => i + 1 - down).flatMap((k) => { const from = Math.max(0, k), to = Math.min(across, down + k); return [rod(at(from, from - k), at(to, to - k), w, TWINE), rod(at(across - from, from - k), at(across - to, to - k), w, TWINE)]; });
};
/** The rope at the end of a net with its corks, one of them painted. */
const corks = (a: V3, b: V3, n: number): ItemBox[] => [rod(a, b, 1.8, ROPE), ...Array.from({ length: n }, (_, i) => { const t = (i + 0.5) / n; return cm(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 6.4, 5.4, 5.4, i === n >> 1 ? red : CORK, [0.2 * i, 0.1 * (i % 3), 0]); })];

/** A fish that hangs by its mouth at that place, its back turned that way, and a block of its model is so many centimetres large. */
const hooked = (key: string, [x, y, z]: V3, size: number, a: number): ItemBox[] => {
  const k = size * 0.01, c = Math.cos(a) * k, s = Math.sin(a) * k, [mx, my, mz] = [2, 7.4, 8]; // its mouth, in the model, where it lies along x
  return itemModel(key).boxes.map((b) => ({ ...b, frame: [0, c, -s, 8 + x * 0.16 - c * my + s * mz, -k, 0, 0, y * 0.16 + k * mx, 0, s, c, 8 + z * 0.16 - s * my - c * mz] }));
};
/** Three of them on a line with a piece of wood at its end, for the fist. */
const caught = (key: string): ItemBox[] => [cm(0, 0, 0, 11, 3, 3, OAK), ...chain(1.2, ROPE, [0, 0, 0], [0.6, -9, 0], [-0.8, -17, 0.6]), ...hooked(key, [3.4, -7, 1.4], 44, 0.5), ...hooked(key, [-3.6, -10, -1.6], 40, 3.4), ...hooked(key, [0.4, -14.5, 3.2], 46, 1.7)];

/** What is washed, by its colour, and a shirt is easily told from everything else one could wash. */
const WASH = { white: dyed('weave', 0.76, 0.74, 0.68), blue: dyed('weave', 0.13, 0.25, 0.42), red: dyed('weave', 0.50, 0.11, 0.07), ochre: dyed('weave', 0.62, 0.38, 0.10) };
const washed = Object.entries(WASH).flatMap(([name, look]): [string, ItemBox[]][] => {
  const shade = { ...look, color: look.color!.map((v) => v * 0.72) as V3 };
  return [
    // squeezed together between two fists
    [`wash_wad_${name}`, [cm(0, 0, 0, 20, 9, 12, look, [0.1, 0.2, 0.1]), cm(-4, 3, 2, 11, 9, 10, shade, [0.3, 0.5, -0.3]), cm(6, -3, -1, 11, 9, 11, look, [-0.3, 0.3, 0.4]), cm(1, -7, 3, 9, 8, 7, shade, [0.2, -0.4, 0.2])]],
    // wrung out: it lies along x, and its ends hang down
    [`wash_twist_${name}`, [...[-15, -9, -3, 3, 9, 15].map((x, i) => cm(x, -0.6 * Math.cos(x / 10), 0, 7.4, 6.4 - 0.1 * Math.abs(x), 6.4 - 0.1 * Math.abs(x), i % 2 ? shade : look, [i * 0.62, 0, 0.12])), cm(-23, -4, 0, 8, 11, 5, look, [0.2, 0, 0.5]), cm(23, -4, 0, 8, 11, 5, look, [-0.2, 0, -0.5])]],
    // held up by its shoulders, which are 34 cm apart
    [`wash_shirt_${name}`, [cm(0, -23, 0, 37, 50, 2.4, look), cm(0, 0.6, 0, 14, 3, 3.4, shade), cm(0, -2, 0.9, 9, 4, 2.4, shade), ...[-12, -3, 8].map((x, i) => cm(x, -27, 0.9, 3.4, 42, 2, i % 2 ? look : shade)), ...[1, -1].flatMap((s) => [cm(s * 21.5, -13, 0.2, 9.4, 33, 2.8, look, [0, 0, s * 0.22]), cm(s * 24.8, -28, 0.2, 10, 4, 3.4, shade, [0, 0, s * 0.22])]), cm(0, -47.6, 0.2, 38, 2, 3, shade)]],
  ];
});
/** A tub of staves with two hoops and two handles. */
const tub = (...fill: ItemBox[]): ItemBox[] => [...ring(20, 11.5, 10, 2.6, 23, OAK), ...round(0, 1.4, 0, 20, 2, DARK), ...ring(21, 5, 10, 1.2, 2.2, IRON), ...ring(21, 18, 10, 1.2, 2.2, IRON), ...[1, -1].flatMap((s) => [cm(s * 20.4, 26, 5.4, 2.6, 8, 3, OAK), cm(s * 20.4, 26, -5.4, 2.6, 8, 3, OAK), cm(s * 20.4, 30, 0, 3, 3, 14, OAK)]), ...fill];

/** A watering can: its spout points to the front. Where the hand behind it goes, the one on top and the one underneath, and where the water comes out, all in metres from the middle of its bottom, y and z. */
export const CAN = { rear: [0.13, -0.225], top: [0.315, 0], foot: [0, 0.02], rose: [0.262, 0.362] } as const;
/** Half as wide as a yoke is, and how long the ropes on it are down to the handles of the pails, in metres. */
export const YOKE = 0.66, ROPES = 0.58;
/** One side of a yoke: a rope with a hook, and a pail on it. */
const hung = (key: string): ItemBox[] => [cm(0, 0.6, 0, 4.4, 3, 8, ROPE), rod([0, 0, 0], [0, -ROPES * 100 + 7, 0], 2.6, ROPE), ...chain(1.5, IRON, [0, -ROPES * 100 + 8, 0], [0, -ROPES * 100 + 2, 2.4], [0, -ROPES * 100 - 1.4, 0], [0, -ROPES * 100 + 1.5, -2.2]), ...part(key, [0, -ROPES * 100 - 44 * 1.035, 0], 44)];

export const POND: Record<string, ItemBox[]> = {
  // a fishing rod without its line, which is drawn by itself
  pole: [
    rod([0, 0, 0], [0, 46, 0], 3.4, HIDE), cm(0, 1, 0, 4, 2, 4, IRON), cm(0, 46.6, 0, 3.8, 1.4, 3.8, BRASS), rod([0, 46, 0], [0, 110, 0], 2.3, OAK), rod([0, 108, 0], [0, 190, 0], 1.5, ASH),
    cm(0, 34, 4.2, 3.6, 6.4, 6.4, IRON, [0.785, 0, 0]), cm(3.4, 34, 4.2, 3.4, 1, 1, BRASS), cm(5, 34, 6, 1, 1, 4.6, BRASS), cm(5.8, 34, 8, 2.2, 1.6, 1.6, OAK),
    ...[78, 118, 156, 189].flatMap((y) => ring(1.7, 0, 6, 0.5, 0.8, IRON).map((b) => ({ ...b, from: [b.from[0], b.from[1] + y * 0.16, b.from[2] + 0.34] as ItemBox['from'], to: [b.to[0], b.to[1] + y * 0.16, b.to[2] + 0.34] as ItemBox['to'] }))),
  ],
  // it floats with its middle on the water
  float: [cm(0, -2.5, 0, 6.4, 5, 6.4, white), cm(0, 2.2, 0, 6.4, 4.4, 6.4, red), cm(0, 8, 0, 1.6, 8, 1.6, red)],

  // a net over the thighs of somebody on a chair or an edge, seen from the middle of the hips. It hangs down in front of the shins
  net_lap: [...mesh([-29, 7.5, 16], [29, 7.5, 16], [-29, -5, 41], [29, -5, 41], 7, 3), ...mesh([-29, -5, 41], [29, -5, 41], [-29, -13, 49], [29, -13, 49], 7, 1), ...mesh([-29, -13, 49], [29, -13, 49], [-27, -47, 50], [29, -45, 48], 7, 4), rod([-29, 7.5, 16], [29, 7.5, 16], 1.8, ROPE), ...corks([-27, -47, 50], [29, -45, 48], 6)],
  // over the knees of somebody who sits on the ground, and from there on spread out in front of them, seen from between the feet
  net_knees: [...mesh([-29, 40, 10], [29, 40, 10], [-29, 48, 27], [29, 48, 27], 7, 2), ...mesh([-29, 48, 27], [29, 48, 27], [-30, 41, 38], [30, 41, 38], 7, 1), ...mesh([-30, 41, 38], [30, 41, 38], [-32, 1.6, 68], [33, 1.6, 70], 7, 4), ...mesh([-32, 1.6, 68], [33, 1.6, 70], [-36, 1.2, 96], [38, 1.2, 104], 7, 3), ...corks([-36, 2.6, 96], [38, 2.6, 104], 7)],
  // over the front of a crate or a barrel, 1 m ahead of whoever mends it
  net_block: [...mesh([-34, 101.4, 92], [32, 101.4, 96], [-30, 101.4, 50], [30, 101.4, 50], 7, 4), ...mesh([-30, 101.4, 50], [30, 101.4, 50], [-30, 97, 46], [30, 97, 46], 7, 1), ...mesh([-30, 97, 46], [30, 97, 46], [-29, 40, 46.4], [31, 44, 45.6], 7, 6), ...corks([-29, 40, 45], [31, 44, 44.6], 6), rod([-34, 102, 92], [32, 102, 96], 1.8, ROPE)],
  // what the left hand lifts up of it, hanging down from there
  net_peak: [...mesh([-1.5, 1, 0], [1.5, 1, 0], [-22, -50, 2], [20, -50, 4], 5, 6), ...mesh([0, 0, -1], [0, 0, 1], [4, -50, -10], [-4, -50, 16], 3, 6)],
  // and a whole one, when there is nothing it could lie on: it hangs down to the ground
  net_hang: [...mesh([-3, 2, 0], [3, 2, 0], [-25, -50, 4], [22, -50, 3], 6, 5), ...mesh([-25, -50, 4], [22, -50, 3], [-34, -108, 8], [30, -108, 5], 6, 6), ...mesh([0, 0, -2], [0, 0, 2], [6, -104, -13], [-8, -104, 20], 3, 9), ...corks([-34, -107, 8], [30, -107, 5], 6)],
  // and one that lies over a shoulder, seen from there, with an end in front and one behind
  net_load: [...[0, 4.4].flatMap((o) => [...mesh([-13 - o * 0.3, 3.6 + o * 0.4, -2], [11, 3.6 + o * 0.4, -2], [-13, 0.4, 14 + o], [12, 0.4, 14 + o], 5, 2), ...mesh([-13, 0.4, 14 + o], [12, 0.4, 14 + o], [-15 + o, -46 + o * 2.4, 17 + o], [13 - o, -50 + o * 2.4, 16 + o], 5, 5), ...mesh([-13, 3.6 + o * 0.4, -2], [11, 3.6 + o * 0.4, -2], [-13, -1, -15 - o], [12, -1, -15 - o], 5, 2), ...mesh([-13, -1, -15 - o], [12, -1, -15 - o], [-13 + o, -54 + o * 2.4, -19 - o], [14 - o, -48 + o * 2.4, -18 - o], 5, 5)]), ...corks([-15, -46, 18], [13, -50, 17], 5), ...corks([-13, -54, -20], [14, -48, -19], 5), rod([-15, -46, 18], [-13, 1, 15], 1.8, ROPE), rod([14, -48, -19], [12, 0, -15], 1.8, ROPE)],
  // a flat wooden needle with the twine around it
  net_yarn: [cm(0, 50, 0, 0.9, 100, 0.9, white)],
  net_needle: [cm(0, 0, 0, 3.4, 20, 1.2, ASH), cm(0, 11.4, 0, 2, 4, 1.2, ASH), cm(0, 14, 0, 1, 2.4, 1, ASH), cm(1.2, -11, 0, 1, 3.6, 1.2, ASH), cm(-1.2, -11, 0, 1, 3.6, 1.2, ASH), cm(0, 0.5, 0, 4.2, 12, 2.6, white)],

  catch_trout: caught('raw_trout'), catch_char: caught('raw_char'),

  watering_can: [
    ...round(0, 10.5, 0, 11, 21, COPPER), ...round(0, 0.8, 0, 11.8, 1.6, BRASS), ...round(0, 21, 0, 11.6, 1.6, BRASS), cm(0, 22, 4.4, 15, 1.2, 9, COPPER), ...round(0, 21.9, -4, 6, 0.3, DARK),
    rod([0, 5, 9], [0, 15, 23], 4.4, COPPER), rod([0, 14, 21.6], [0, 25, 34], 3.4, COPPER), rod([0, 19, 10], [0, 18.5, 25], 1.2, BRASS), cm(0, 26.2, 35.4, 8.6, 2.6, 8.6, BRASS, [0.86, 0, 0]), cm(0, 26.2, 35.4, 6.2, 2.5, 11, BRASS, [0.86, 0, 0]),
    ...chain(2.2, BRASS, [0, 21, 9.6], [0, 29, 6], [0, 31.5, 0], [0, 29, -6], [0, 21, -10]), ...chain(2.2, BRASS, [0, 20, -10], [0, 20, -19], [0, 13, -22.5], [0, 5.5, -18], [0, 4, -10]),
  ],
  // some of the water on its way down, along y, and a stream out of a pail
  shower: [cm(0, 0, 0, 1, 7, 1, DROP), cm(3.4, 2.4, 0.6, 0.9, 6, 0.9, DROP), cm(-3.2, -2, 0.4, 0.9, 6, 0.9, DROP), cm(1.4, -1, 3, 0.9, 6, 0.9, DROP), cm(-1.8, 3, -2.8, 0.9, 6, 0.9, DROP)],
  trickle: [cm(0, 0, 0, 1.3, 5, 1.3, DROP), cm(6, 4, 0, 1.1, 4, 1.1, DROP), cm(-7, -3, 0, 1.1, 4, 1.1, DROP)],
  gush: [cm(0, 0, 0, 7, 13, 2.6, DROP), cm(1.4, 3, 0.8, 4, 11, 3.4, { ...DROP, color: DROP.color!.map((v) => v * 1.25) as V3 })],

  ...Object.fromEntries(washed),
  wash_tub: tub(...([['white', -7, 24, -4, 0.3], ['blue', 8, 24.5, 3, 0.9], ['red', 0, 25, 8, -0.4], ['white', 4, 26, -9, 1.3], ['ochre', -9, 25, 7, 0.7]] as const).map(([c, x, y, z, a]) => cm(x, y, z, 17, 8, 14, WASH[c], [0.14, a, 0.1]))),

  // it lies on both shoulders, with a hollow for the neck, and is measured from the middle of it
  yoke: [...chain(6.4, ASH, [-YOKE * 100, -1, 1], [-46, 4, 0], [-25, 4.6, -5], [-14, 2.4, -19], [14, 2.4, -19], [25, 4.6, -5], [46, 4, 0], [YOKE * 100, -1, 1]), ...[1, -1].map((s) => cm(s * (YOKE * 100 - 2), -0.4, 1, 3, 8, 8, DARK))],
  yoke_pail: hung('water_bucket'), yoke_empty: hung('bucket'),
  // a flat stone to skim, and a rope that lies on the ground in rings; and a piece of it that hangs down in the water
  skimmer: [cm(0, 0, 0, 15, 3.4, 11, PEBBLE), cm(0, 0, 0, 11, 3.9, 14, PEBBLE)],
  ring: ring(17, 0, 10, 2, 0.6, DROP),
  rope_coil: [0, 1, 2].flatMap((i) => ring(15 - i * 2.2, 2 + i * 3.4, 8, 3.8, 3.6, ROPE)),
  well_rope: [cm(0, 15, 0, 3.4, 30, 3.4, ROPE, [0, 0.4, 0])],
};
