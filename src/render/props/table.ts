import { TAU } from '../../core/math.ts';
import { mat } from '../../data/materials.ts';
import { bowBoxes, flightBoxes, tone, type ItemBox, type V3 } from '../models.ts';
import { ASH, BARK, BONE, BRASS, CLAY, DARK, HIDE, IRON, LEAF, OAK, PAPER, RINGS, ROPE, STEEL, chain, cm, dyed, ring, rod, type Look } from './kit.ts';

/** What lies on a table or in a lap while somebody works there. */

const INK = dyed('plaster', 0.022, 0.020, 0.035), RED = dyed('plaster', 0.50, 0.035, 0.025), WHITE = dyed('plaster', 0.90, 0.89, 0.84), GLASS: Look = { ...tone('ice', 0.62, 0.84, 0.90), scale: 1 }, GREY = dyed('marble', 0.50, 0.48, 0.45, { scale: 1.5 });
/** The wall of a vessel, from `a` centimetres around its middle at `y` to `b` at `y + h`, in `n` pieces. */
const wall = (a: number, b: number, y: number, h: number, n: number, w: number, look: Look): ItemBox[] => Array.from({ length: n }, (_, i) => {
  const t = (i / n) * TAU, r = (a + b) / 2;
  return cm(Math.cos(t) * r, y + h / 2, Math.sin(t) * r, w, Math.hypot(h, b - a), 2 * Math.max(a, b) * Math.tan(Math.PI / n) + 0.3, look, [0, -t, -Math.atan2(b - a, h)]);
});
/** Something flat and round, or a plug. Its eight corners are where its sides meet, and none of them sticks out. */
const disc = (x: number, y: number, z: number, r: number, h: number, look: Look): ItemBox[] => [0, 1, 2, 3].map((i) => cm(x, y, z, r * 1.848, h - i * 0.06, r * 0.765, look, [0, (i * Math.PI) / 4, 0]));
/** The same thing in `n` + 1 stages, one key for each of them. */
const stages = (name: string, n: number, make: (k: number) => ItemBox[]): Record<string, ItemBox[]> => Object.fromEntries(Array.from({ length: n + 1 }, (_, k) => [`${name}_${k}`, make(k)]));

// ------------------------------------------------------------------ paper

/** What fits on a page: so many lines with so many words in each. On a loose sheet they take up so many metres across and from top to bottom. */
export const PAGE = { lines: 6, words: 5, wide: 0.19, deep: 0.145 };
const FULL = PAGE.lines * PAGE.words;
/** The first `n` words on a page. `put` gets how far from the left and from the top each of them has its middle, and how long it is, all of it 0..1. */
const text = (n: number, put: (across: number, down: number, long: number) => ItemBox): ItemBox[] => Array.from({ length: n }, (_, i) => {
  const long = (0.56 + 0.36 * ((i * 0.618 + 0.3) % 1)) / PAGE.words;
  return put((i % PAGE.words) / PAGE.words + long / 2, Math.floor(i / PAGE.words) / (PAGE.lines - 1), long);
});
const OLD = dyed('plaster', 0.74, 0.64, 0.44);
/** A sheet that lies there, with its top towards the front, and `n` words on it. */
const sheet = (n: number): ItemBox[] => [cm(0, 0.3, 0, 25, 0.6, 20, PAPER), cm(0, 0.9, 10.4, 25, 1.8, 1.8, OLD), cm(0, 0.7, -10.4, 25, 1.4, 1.4, OLD), ...text(n, (x, y, l) => cm(19 * (0.5 - x), 0.68, 14.5 * (0.5 - y), 19 * l, 0.2, 1.1, INK))];
/** How far each half of an open book rises towards whoever reads it, in radians. */
export const OPEN = 0.20;
/** Where something is on the right page of such a book: 0..1 from the left and from the top of what is written there, and `up` metres above the paper. In metres, seen from the lower end of its back. */
export const onPage = (across: number, down: number, up: number): V3 => { const u = 0.024 + 0.126 * across, d = 0.025 + up; return [d * Math.sin(OPEN) - u * Math.cos(OPEN), 0.196 - 0.16 * down, -u * Math.sin(OPEN) - d * Math.cos(OPEN)]; };
/** A book that is open. Its back goes along y from the lower edge upwards, and whoever reads it is on the -z side, with the left page on the +x side. So many words are on the two pages. */
const tome = (cover: Look, left: number, right: number, picture: Look | null = null): ItemBox[] => {
  const c = Math.cos(OPEN), q = Math.sin(OPEN), half = (s: 1 | -1, u: number, y: number, d: number, w: number, h: number, t: number, look: Look) => cm(s * (u * c - d * q), y, -u * q - d * c, w, h, t, look, [0, s * OPEN, 0]);
  const page = (s: 1 | -1, n: number) => text(n, (x, y, l) => half(s, s > 0 ? 15 - 12.6 * x : 2.4 + 12.6 * x, 19.6 - 16 * y, 2.35, 12.6 * l, 1.1, 0.2, INK));
  return [
    ...([1, -1] as const).flatMap((s) => [half(s, 8.7, 11.7, -0.1, 17, 23.4, 0.8, cover), half(s, 8.3, 11.7, 1.1, 15.4, 21.6, 1.8, PAPER), half(s, 8.5, 11.7, 1.9, 15.4, 21.2, 0.6, WHITE)]), cm(0, 11.7, 0.3, 2.6, 23.4, 1.3, cover), cm(0, 3, 1.1, 2.8, 1, 0.3, BRASS), cm(0, 20, 1.1, 2.8, 1, 0.3, BRASS),
    ...chain(1, RED, [0.5, 22, -0.4], [0.9, 0, -0.9], [1.6, -7, -1.3]),
    ...page(1, left), ...page(-1, right), ...(picture ? [half(1, 8.8, 14.6, 2.5, 11.6, 11, 0.5, OLD), half(1, 8.8, 13.2, 2.8, 10, 6, 0.4, picture), half(1, 8.8, 17.6, 2.8, 10, 3, 0.4, dyed('plaster', 0.42, 0.60, 0.72)), half(1, 11, 14.2, 3.1, 2.6, 5, 0.3, RED), half(1, 6.4, 15.6, 3.1, 1.6, 7, 0.3, dyed('plaster', 0.72, 0.50, 0.10))] : []),
  ];
};
/** A piece of a page that turns about y and reaches as far as `w` from there, with something written on both sides. */
const leaf = (w: number, h: number): ItemBox[] => [cm(w / 2, h / 2, 0, w + 0.3, h, 0.35, WHITE), ...[-1, 1].flatMap((s) => Array.from({ length: 6 }, (_, i) => cm(w * 0.48, h * (0.87 - i * 0.145), s * 0.26, w * (i % 3 === 2 ? 0.5 : 0.78), h * 0.045, 0.12, INK)))];

// ------------------------------------------------------------------ the kitchen

const SOUPS: readonly (readonly [V3, Look, Look])[] = [[[0.40, 0.155, 0.035], dyed('plaster', 0.82, 0.27, 0.03), dyed('plaster', 0.80, 0.66, 0.34)], [[0.27, 0.29, 0.07], dyed('plaster', 0.52, 0.11, 0.06), dyed('moss', 0.12, 0.30, 0.03)], [[0.38, 0.03, 0.055], dyed('plaster', 0.86, 0.80, 0.72), dyed('plaster', 0.56, 0.05, 0.10)]];
const broth = ([c, a, b]: (typeof SOUPS)[number], r = 11.6): ItemBox[] => [...disc(0, 0, 0, r, 1.2, { ...tone('ice', ...c), scale: 1.5 }), ...Array.from({ length: 11 }, (_, i) => { const t = i * 2.4, q = Math.sqrt((i + 0.6) / 11) * r * 0.82; return cm(Math.cos(t) * q, 0.9, Math.sin(t) * q, 3.2, 1.2, 2.6, i % 3 === 2 ? LEAF : i % 3 ? a : b, [0.1, i, 0.1]); })];
/** A pot with two handles that is not quite full. */
const pot = (look: Look, trim: Look): ItemBox[] => [
  ...disc(0, 1.2, 0, 11.6, 2.4, look), ...wall(12, 13.6, 2, 13.4, 10, 1.7, look), ...ring(14, 16.2, 10, 2.6, 1.8, trim), ...disc(0, 9, 0, 11.8, 1, INK),
  ...[1, -1].flatMap((s) => chain(1.8, trim, [s * 14, 12.5, -4], [s * 18.4, 13.4, -3], [s * 18.4, 13.4, 3], [s * 14, 12.5, 4])),
];
const COALS: Look = { tex: mat('basalt'), glow: 2 }, blaze = (r: number, g: number, b: number): Look => ({ ...tone('plaster', r, g, b), glow: 7 });
/** How high the bottom of a pot hangs over such a fire, in metres. */
export const HANGS = 0.18;
const DOUGH = dyed('plaster', 0.80, 0.67, 0.45), CREASE = dyed('plaster', 0.60, 0.47, 0.28), FLOUR = dyed('plaster', 0.95, 0.93, 0.88);
const blob = (w: number, h: number, d: number): ItemBox[] => [cm(0, h * 0.42, 0, w, h * 0.84, d, DOUGH), cm(0, h * 0.5, 0, w * 0.80, h, d * 0.78, DOUGH), cm(0, h * 0.38, 0, w * 1.12, h * 0.6, d * 0.70, DOUGH), cm(0, h * 0.36, 0, w * 0.72, h * 0.56, d * 1.10, DOUGH)];

const MEAT = dyed('plaster', 0.47, 0.055, 0.045), FRESH = dyed('plaster', 0.62, 0.10, 0.075), FAT = dyed('plaster', 0.84, 0.66, 0.53);

// ------------------------------------------------------------------ what the healer needs

/** The colours of what can be in a flask. */
export const BREWED: readonly V3[] = [[0.10, 0.52, 0.10], [0.38, 0.07, 0.56], [0.80, 0.33, 0.02], [0.66, 0.03, 0.06], [0.04, 0.30, 0.66]];
const pale = ([r, g, b]: V3, k: number): V3 => [r + (1 - r) * k, g + (1 - g) * k, b + (1 - b) * k];

// ------------------------------------------------------------------ bows, arrows and a knife

const FRESHWOOD = dyed('birch_planks', 0.66, 0.50, 0.28);
/** A branch from the hedge. The bark is gone from its upper end down, further with every stage, and the tip gets thinner. */
const branch = (k: number): ItemBox[] => { const bare = 26 - 5.2 * k; return [rod([0, -9, 0], [0, bare, 0], 3, BARK), ...(k ? [cm(0, (bare + 27) / 2, 0, 2.3, 27 - bare, 2.3, { ...FRESHWOOD, taper: [0.45, 0.45] })] : [cm(0, 26.3, 0, 2.6, 0.6, 2.6, RINGS)]), ...(k < 3 ? [rod([1, 4, 0], [3.4, 7, 0.6], 1.2, BARK)] : [])]; };
/** A horse that comes out of a piece of wood. */
const horse = (k: number): ItemBox[] => {
  if (!k) return [cm(0, 0, 0, 7, 20, 15, FRESHWOOD), cm(0, 0, -7.6, 7.2, 20, 0.8, BARK)];
  const rough = k < 2, slim = k > 2;
  return [
    cm(0, 0, 0, slim ? 5 : 6.4, slim ? 15 : 17, slim ? 6 : 7.4, FRESHWOOD), // along y from its tail to its chest
    ...(rough ? [cm(0, 6.5, -5, 6, 6, 4, FRESHWOOD), cm(0, -6, -5, 6, 6, 4, FRESHWOOD)] : [1, -1].flatMap((s) => [cm(s * 1.6, 6, -6.4, slim ? 1.6 : 2.2, slim ? 1.9 : 2.8, 8, FRESHWOOD), cm(s * 1.6, -6, -6.4, slim ? 1.6 : 2.2, slim ? 1.9 : 2.8, 8, FRESHWOOD)])),
    cm(0, 8.6, 5.4, slim ? 2.8 : 4, slim ? 4 : 5.4, 10, FRESHWOOD, [-0.50, 0, 0]), cm(0, 13.2, 9.4, slim ? 2.6 : 3.8, slim ? 8 : 9, slim ? 3.2 : 4.6, FRESHWOOD, [-0.42, 0, 0]),
    ...(slim ? [cm(0.9, 10.2, 12.2, 0.8, 1, 2.6, FRESHWOOD), cm(-0.9, 10.2, 12.2, 0.8, 1, 2.6, FRESHWOOD), cm(0, 7, 6.8, 1.2, 1.6, 9, OAK, [-0.50, 0, 0]), rod([0, -7.2, 2], [0, -11, -4], 1.3, OAK)] : []),
  ];
};
/** How long an arrow for a bow of this size is, from the string to its tip. */
export const SHAFT = 0.84;

export const TABLE: Record<string, ItemBox[]> = {
  // a goose feather, held with the ink at the bottom
  quill: [rod([0, 0, 0], [0.1, 3.2, 0], 0.9, INK), rod([0.1, 3, 0], [0.8, 12, 0], 1.2, BONE), ...([[0.6, 10, 1.2, 15.4, 4.4], [1.2, 14.8, 2.2, 21, 6.4], [2.2, 20.4, 3.8, 27, 6.8], [3.8, 26.4, 6.4, 32.6, 5.4], [6.4, 32, 8.6, 36, 2.8]] as const).map(([x, y, u, v, w]) => rod([x, y, 0], [u, v, 0], w, WHITE, 0.6)), ...chain(0.7, BONE, [0.8, 12, 0], [1.3, 16, 0], [2.3, 21, 0], [3.9, 27, 0], [6, 32, 0]).map((b) => ({ ...b, from: [b.from[0], b.from[1], b.from[2] - 0.05] as V3, to: [b.to[0], b.to[1], b.to[2] + 0.05] as V3 }))],
  inkwell: [...disc(0, 2.8, 0, 4.2, 5.6, dyed('clay', 0.05, 0.10, 0.24)), ...disc(0, 6.2, 0, 2.7, 1.6, dyed('clay', 0.05, 0.10, 0.24)), ...ring(2.9, 7.2, 8, 1, 1, BRASS), ...disc(0, 7, 0, 2.2, 0.6, INK)],
  // the same for the belt
  ink_horn: [cm(0, -4.6, 0, 5, 7.4, 4.6, HIDE), cm(0, -4.6, 0, 5.3, 1.1, 4.9, BRASS), ...disc(0, -0.4, 0, 2, 1.8, BRASS), cm(0, 0.6, 0, 2.6, 0.3, 2.6, INK)],
  ...stages('sheet', FULL, sheet),
  // what has been finished so far lies on a pile
  ...stages('pile', 4, (k) => [...Array.from({ length: k + 1 }, (_, i) => cm(Math.sin(i * 2.3) * 0.9, 0.35 + i * 0.7, Math.cos(i * 3.1) * 0.7, 25, 0.6, 20, i % 2 ? OLD : PAPER, [0, 0.09 * Math.sin(i * 4.1), 0])), ...text(FULL, (x, y, l) => cm(19 * (0.5 - x), 0.78 + k * 0.7, 14.5 * (0.5 - y), 19 * l, 0.2, 1.1, INK))]),
  ...stages('open_book', 3, (k) => tome([RED, dyed('leather', 0.05, 0.10, 0.24), dyed('leather', 0.07, 0.16, 0.06), HIDE][k]!, k % 2 ? 0 : FULL, FULL, k % 2 ? [LEAF, dyed('plaster', 0.16, 0.34, 0.10)][k >> 1]! : null)),
  ...stages('notebook', FULL, (k) => tome(HIDE, FULL, k)),
  leaf: leaf(8, 21), // two of these make a page that bends while it is turned
  folio: leaf(15, 50),
  // a letter that was folded, with what is left of its seal
  letter: [cm(0, 0, 0, 20, 27, 0.5, PAPER), cm(0, 4.6, -0.3, 20, 0.4, 0.3, OLD), cm(0, -4.6, -0.3, 20, 0.4, 0.3, OLD), ...text(FULL - 2, (x, y, l) => cm(15 * (0.5 - x), 10.5 - 18 * y, -0.35, 15 * l, 1.2, 0.2, INK)), cm(-4.6, -11, -0.5, 4, 4, 0.8, RED, [0, 0, 0.5]), cm(0, 10, 0.5, 4.4, 4.4, 0.8, RED, [0, 0, 0.3])],

  pot_iron: pot(IRON, { ...IRON, color: [1.5, 1.5, 1.55] }), pot_copper: pot({ tex: BRASS.tex, color: [2.5, 1.05, 0.55] }, BRASS),
  ...stages('broth', 2, (k) => broth(SOUPS[k]!)),
  // its bowl at the bottom, and the handle up from there
  ladle: [...disc(0, 0.8, 0, 3.2, 1.4, ASH), ...wall(3.2, 4.6, 1, 3.4, 6, 1, ASH), rod([3.6, 2.6, 0], [0, 15, 0], 2.2, ASH), rod([0, 14, 0], [0, 64, 0], 2, ASH), ...chain(1.8, ASH, [0, 63.4, 0], [1.6, 65.6, 0], [3.6, 64, 0])],
  // a fire between stones, and what the pot hangs from: two forked sticks with a bar across
  kettle_fire: [
    ...Array.from({ length: 10 }, (_, i) => { const t = (i / 10) * TAU + 0.16, r = 24 + (i % 3), w = 9 + (i % 4); return cm(Math.cos(t) * r, 3 + (i % 2), Math.sin(t) * r, 8 + (i % 3), 7 + (i % 2) * 2.4, w + 2, i % 3 ? GREY : dyed('marble', 0.30, 0.29, 0.28, { scale: 1.5 }), [0.12 * Math.sin(i * 2.1), -t, 0.12 * Math.cos(i * 3.3)]); }),
    ...disc(0, 1.2, 0, 18, 2.4, COALS), ...Array.from({ length: 5 }, (_, i) => { const t = i * 1.257 + 0.5, c = Math.cos(t), d = Math.sin(t); return [rod([c * 25, 6.4, d * 25], [c * 9, 7.2, d * 9], 5, BARK), rod([c * 10, 7, d * 10], [c * 1.5, 7.6, d * 1.5], 4.6, i % 2 ? INK : COALS)]; }).flat(),
  ],
  kettle_bar: [
    ...[1, -1].flatMap((s) => [rod([s * 48, 0, 0], [s * 45, 68, 0], 4.2, BARK), rod([s * 45, 66, 0], [s * 44.4, 78, 5], 3, BARK), rod([s * 45, 66, 0], [s * 44.6, 76, -5], 3, BARK)]), rod([-56, 72.4, 0], [55, 71.4, 0], 3.4, OAK),
    ...chain(1.5, IRON, [17.4, 30, 0], [14.6, 40, 0], [6, 47, 0], [0, 48.6, 0], [-6, 47, 0], [-14.6, 40, 0], [-17.4, 30, 0]), ...chain(1.3, IRON, [0, 46.8, 1.6], [0, 50.4, 1.8], [0, 54, 0], [0, 74.6, 0]), ...ring(3.1, 0, 6, 1.2, 1.4, IRON, true).map((b) => ({ ...b, from: [b.from[0], b.from[1] + 11.7, b.from[2]] as V3, to: [b.to[0], b.to[1] + 11.7, b.to[2]] as V3 })),
  ],
  ...stages('flame', 2, (k) => [cm(0, 3.4, 0, 7.4 - k, 6.8, 7.4 - k, blaze(1, 0.80, 0.24), [0, k, 0]), cm(0.5 - 0.5 * k, 9 + k, 0, 5.6 - k, 6.4 + k * 1.4, 5.6 - k, { ...blaze(1, 0.46, 0.07), taper: [0.72, 0.72] }, [0, 0.5 + k, 0]), cm(0.2 * k, 14.6 + 2.2 * k, 0.4, 3.4, 6, 3.4, { ...blaze(0.95, 0.20, 0.03), taper: [0.3, 0.3] }, [0.08, k, 0.1 * k])]),
  // to be held in one arm
  mixing_bowl: [...disc(0, 1, 0, 6.6, 2, CLAY), ...wall(6.8, 13, 1.4, 9.6, 10, 1.6, CLAY), ...ring(13.2, 11.2, 10, 2.2, 1.6, dyed('clay', 0.70, 0.50, 0.32))],
  batter: [...disc(0, 0, 0, 10.4, 1.4, DOUGH), ...disc(1.6, 1, 0, 5.6, 1, dyed('plaster', 0.88, 0.77, 0.55)), cm(2, 1.7, 0, 5.4, 0.8, 1.6, WHITE), cm(-4, 1, 4, 5, 0.8, 1.4, WHITE, [0, 0.9, 0])],
  spoon: [cm(0, 3.6, 0, 4.2, 8, 1.5, ASH), cm(0, 3.6, 0, 6, 5.6, 1.5, ASH), cm(0, 3.6, 0.6, 3.8, 5, 0.8, OAK), rod([0, 7, 0], [0, 34, 0], 1.9, ASH), cm(0, 34.4, 0, 2.6, 1.6, 2.4, OAK)],
  ...stages('spoonful', 2, (k) => [cm(0, 3.6, 1.1, 4.4, 5, 1.4, { ...tone('ice', ...SOUPS[k]![0]), scale: 1.5 }), cm(0.4, 4.4, 1.9, 1.6, 1.6, 1, SOUPS[k]![1])]),

  mortar: [...disc(0, 1.5, 0, 6.6, 3, GREY), ...disc(0, 3.4, 0, 4.6, 1.6, GREY), ...wall(6.2, 9.6, 3.8, 11, 8, 2.6, GREY), ...ring(10, 14.6, 8, 3.2, 1.4, dyed('marble', 0.62, 0.60, 0.56)), ...disc(0, 9, 0, 7.4, 4, dyed('moss', 0.15, 0.23, 0.05)), cm(1.6, 11, 1, 5, 1, 2.4, LEAF, [0.1, 0.7, 0]), cm(-2, 11, -2, 4.4, 1, 2, dyed('moss', 0.20, 0.32, 0.07), [0, 2, 0.1])],
  pestle: [...disc(0, 2.6, 0, 3, 5.2, GREY), cm(0, 6, 0, 4.2, 2.4, 4.2, GREY), rod([0, 6, 0], [0, 22, 0], 2.9, GREY), ...disc(0, 23.2, 0, 2.4, 3.2, GREY)],
  herbs: [...Array.from({ length: 9 }, (_, i) => cm((i % 3) * 2.6 - 2.6, 1.2 + (i % 2) * 1.6, 2 + (i % 4), 1.1, 1, 17, i % 3 ? LEAF : dyed('moss', 0.18, 0.28, 0.07), [0.10 * ((i % 3) - 1), 0.16 * ((i % 4) - 1.5), 0])), ...[0, 1, 2, 3].map((i) => cm(i * 2.8 - 4.4, 2.6 + (i % 2), 11, 2.6, 2.6, 2.6, i % 2 ? dyed('plaster', 0.50, 0.24, 0.62) : dyed('plaster', 0.86, 0.66, 0.10), [0.4, i, 0])), cm(0, 2, -4, 7, 3, 2, ROPE)],
  pinch: [0, 1, 2, 3].map((i) => cm(Math.cos(i * 1.9) * 2, -1 - i * 0.8, Math.sin(i * 1.9) * 2, 3, 0.9, 2, i % 2 ? LEAF : dyed('moss', 0.18, 0.30, 0.06), [0.5, i, 0.4])),

  // the glass of a flask, with its neck up, and what swirls in it
  flask: [...disc(0, 0.5, 0, 5.4, 1, GLASS), ...wall(7.3, 2.6, 10.6, 5.2, 8, 0.8, GLASS), ...disc(0, 19.4, 0, 2.3, 8.4, GLASS), ...ring(2.9, 23.8, 8, 1.2, 1.3, GLASS), cm(4.6, 6, -5.2, 1.4, 6, 0.5, WHITE, [0, 0.785, 0])],
  ...Object.fromEntries(BREWED.flatMap((c, i) => { const shiny = (q: V3): Look => ({ ...tone('ice', ...q), scale: 1 }); return [
    [`brew_${i}`, [...disc(0, 1.8, 0, 6, 2.2, shiny([c[0] * 0.6, c[1] * 0.6, c[2] * 0.6])), ...disc(0, 5.4, 0, 7.6, 5.4, shiny(c)), ...disc(0, 9, 0, 7, 2, shiny(c)), ...disc(0, 10.2, 0, 6.3, 0.6, shiny(pale(c, 0.35)))]],
    [`froth_${i}`, [cm(0, 0, 0, 5, 3.4, 5, dyed('plaster', ...pale(c, 0.55))), cm(1.8, 1.6, 0.6, 3.4, 3, 3.4, dyed('plaster', ...pale(c, 0.7))), cm(-1.6, 1.9, -0.8, 3, 3, 3, dyed('plaster', ...pale(c, 0.6))), cm(0.2, 3.4, 0.2, 2.6, 2.4, 2.6, dyed('plaster', ...pale(c, 0.8)))]],
    [`bubble_${i}`, [cm(0, 0, 0, 2.4, 2.4, 2.4, shiny(pale(c, 0.5)), [0.6, 0.6, 0]), cm(0, 0, 0, 2.2, 2.2, 2.2, shiny(pale(c, 0.5)))]],
  ]; })),
  // a small one with a cork, for what is added drop by drop
  phial: [...disc(0, 3, 0, 3, 6, { ...tone('ice', 0.72, 0.60, 0.16), scale: 1 }), ...disc(0, 7.4, 0, 1.5, 3, GLASS), ...ring(1.8, 9, 6, 0.8, 0.9, GLASS)],
  drip: [cm(0, 0, 0, 1.5, 2.1, 1.5, { ...tone('ice', 0.80, 0.68, 0.20), scale: 1 })],

  // for meat: what is cut lies with its fresh side at 0, the rest of it reaches out to +x and gets shorter with every slice
  chopping_board: [cm(0, 1.6, 0, 50, 3.2, 27, OAK), cm(0, 1.6, 0, 50.6, 1.2, 27.6, DARK), ...[14, -9].map((x) => cm(x, 3.25, 0, 0.5, 0.15, 25, DARK)), cm(-1, 3.25, 3, 0.4, 0.15, 16, DARK, [0, 0.3, 0])],
  ...stages('joint', 6, (k) => { const l = 25 - k * 3.1; return [cm(l / 2, 5.2, 0, l, 9.4, 12.6, MEAT), cm(l / 2, 5.2, 0, l - 0.6, 7, 14.4, MEAT), cm(l / 2 + 0.1, 10.2, 0, l - 0.3, 2.2, 10.6, FAT), cm(l / 2, 7.6, 7, l - 0.8, 4, 1.6, FAT), cm(-0.15, 5, 0, 0.5, 8.4, 11.8, FRESH), cm(-0.4, 6.4, -1.4, 0.3, 1, 7, FAT, [0.5, 0, 0]), cm(-0.5, 3.6, 2.6, 0.6, 3, 3, BONE), cm(l + 1.4, 5, 0, 3.4, 7, 10, MEAT), rod([l, 4.2, 1.6], [l + 9, 5.4, 1.6], 3, BONE), cm(l + 9.6, 5.5, 1.6, 2.6, 4.2, 4.6, BONE)]; }),
  // a slice of it, which stands on its edge like the rest
  slice: [cm(0, 5.2, 0, 2.5, 9.2, 12.4, FRESH), cm(0, 5.2, 0, 2.4, 7, 14.2, FRESH), cm(0, 10.1, 0, 2.5, 2.1, 10.4, FAT), cm(0, 7.4, 6.9, 2.4, 4, 1.5, FAT), cm(0, 6.4, -1.4, 2.7, 1, 7, FAT, [0.5, 0, 0]), cm(0, 3.6, 2.6, 2.8, 3, 3, BONE)],
  cleaver: [rod([0, 0, 0], [0, 14, 0], 3, DARK, 2.6), cm(0, 3, 0, 3.3, 1, 2.9, BRASS), cm(0, 11, 0, 3.3, 1, 2.9, BRASS), cm(0.4, 15, 0, 3, 2.4, 1.6, STEEL), cm(3.4, 25.4, 0, 11, 19.4, 1, STEEL), cm(9.2, 25.4, 0, 1.6, 19.4, 0.5, { ...STEEL, color: [2.5, 2.5, 2.6] }), cm(-0.4, 32.6, 0, 2, 2, 1.2, INK)],
  // what has been cut before lies on a tray, in a heap
  meat_tray: [cm(0, 1, 0, 24, 2, 28, ASH), ...[1, -1].flatMap((k) => [cm(k * 12, 1.8, 0, 1.6, 3.6, 29.6, OAK), cm(0, 1.8, k * 14.2, 25, 3.6, 1.6, OAK)]), ...Array.from({ length: 7 }, (_, i) => { const t = i * 2.4, r = i ? 4.6 : 0, x = Math.cos(t) * r, z = Math.sin(t) * r * 1.3, y = 3.2 + i * 0.95, w: V3 = [0.10 * Math.cos(t * 3), t, 0.16 * Math.sin(t * 2)]; return [cm(x, y, z, 11, 2.4, 12.6, i % 2 ? MEAT : FRESH, w), cm(x, y + 0.1, z, 12.6, 1.9, 9, i % 2 ? MEAT : FRESH, w), cm(x, y + 0.35, z, 2, 2.5, 9.6, FAT, w)]; }).flat()],
  // a thick slice of a trunk on three legs, for somebody who has nothing else to work on
  chopping_block: [...disc(0, 66, 0, 27, 24, BARK), ...disc(0, 78.2, 0, 25.6, 0.9, RINGS), ...[0, 1, 2].map((i) => { const t = 0.5 + (i * TAU) / 3; return rod([Math.cos(t) * 15, 56, Math.sin(t) * 15], [Math.cos(t) * 23, 0, Math.sin(t) * 23], 7, DARK); })],

  // for bread: a board with flour on it, and dough that is pushed away and folded back
  baking_board: [cm(0, 1.2, 0, 56, 2.4, 29, ASH), cm(0, 1.2, 0, 56.6, 0.9, 29.6, OAK), ...[0, 1, 2, 3, 4, 5, 6].map((i) => cm(Math.cos(i * 2.4) * (4 + i * 2.6), 2.5, Math.sin(i * 2.4) * (2 + i * 1.3), 11 - i, 0.3, 7 - i * 0.5, FLOUR, [0, i * 1.3, 0]))],
  ...stages('dough', 8, (k) => { const t = k / 8, h = 10.4 - 4.6 * t, d = 17 + 10 * t; return [...blob(18.4 - t, h, d), ...(k < 5 ? [cm(0, h + 0.05, 0, 1.3 - 0.2 * k, 0.5, d * 0.66, CREASE)] : []), cm(4, h * 0.98, -3, 4, 0.4, 3, FLOUR, [0, 0.5, 0])]; }),
  // its far third comes up and over; then it lies 5 cm closer to whoever does that, and looks like the first stage above turned by a quarter
  ...stages('folded_dough', 8, (k) => { const t = k / 8, a = Math.PI * t; return [
    cm(0, 2.9, -5, 17.4, 5.8, 17, DOUGH), cm(0, 2.6, -5, 19.6, 4.2, 12.4, DOUGH), cm(0, 2.4, -5, 13, 3.6, 18.8, DOUGH), cm(0, 2.9 + 2.2 * t, 3.4, 16.8, 5.6 + 3 * t, 4 + 1.6 * t, DOUGH),
    cm(0, 2.9 + 5.1 * t + Math.sin(a) * 5, 3.5 + Math.cos(a) * 5, 16.4, 5 - 0.4 * t, 10.6, DOUGH, [-a, 0, 0]), ...(k > 5 ? [cm(0, 6, -6.9, 15, 0.7, 0.8, CREASE)] : []),
  ]; }),
  flour_bowl: [...disc(0, 0.8, 0, 5.4, 1.6, OAK), ...wall(5.6, 8.6, 1, 5.6, 8, 1.2, OAK), ...disc(0, 5.6, 0, 6.8, 1.2, FLOUR), cm(0, 6.8, 0, 8, 2.4, 8, FLOUR, [0, 0.4, 0]), cm(0.6, 8.2, 0, 4, 1.8, 4, FLOUR, [0, 0.9, 0])],
  dough_trough: [cm(0, 1, 0, 30, 2, 17, OAK), cm(0, 6, 9.8, 36, 11, 1.8, OAK, [0.30, 0, 0]), cm(0, 6, -9.8, 36, 11, 1.8, OAK, [-0.30, 0, 0]), cm(17, 6, 0, 1.8, 11, 20, OAK, [0, 0, -0.30]), cm(-17, 6, 0, 1.8, 11, 20, OAK, [0, 0, 0.30]), cm(0, 2.4, 0, 30, 1, 17, FLOUR)],

  // the thumb is on the handle, and the blade goes up from there
  knife: [cm(0, 0, 0, 2.6, 11, 2.2, DARK), cm(0, -5, 0, 3, 1.2, 2.6, BRASS), cm(0, 5.6, 0, 3, 1.2, 2.6, BRASS), cm(0.3, 11, 0, 2.6, 10.6, 0.7, STEEL), cm(0.8, 17, 0, 1.7, 2.6, 0.6, STEEL, [0, 0, 0.3])],
  ...stages('branch', 4, branch), ...stages('horse', 3, horse),
  // what falls off while they do that
  ...stages('shavings', 2, (k) => Array.from({ length: 9 + k * 9 }, (_, i) => { const t = i * 2.4, r = Math.sqrt(i + 0.3) * (3.4 - k * 0.3); return cm(Math.cos(t) * r * 1.2, 0.5 + k * 1.6 * Math.max(0, 1 - r / 16) + (i % 3) * 0.5, Math.sin(t) * r, 4.6 - (i % 3), 0.5, 1.9, i % 4 ? FRESHWOOD : BARK, [0.5 * Math.sin(i * 3.1), i * 1.9, 0.6 * Math.cos(i * 2.3)]); })),
  // one that has no head yet
  arrow_shaft: [rod([0, -30, 0], [0, 38, 0], 1.5, FRESHWOOD), cm(0, -25, 0, 5.4, 9, 0.5, WHITE), cm(0, -25, 0, 0.5, 9, 5.4, RED), cm(0, -30.4, 0, 1.9, 1.2, 1.9, DARK)],
  // finished ones, which lie side by side along x
  arrows: Array.from({ length: 4 }, (_, i) => [rod([-26, 0.9, i * 3.4 - 5], [24, 0.9, i * 3.2 - 4.6], 1.3, ASH), cm(26, 0.9, i * 3.2 - 4.6, 5, 1.7, 1.7, INK), cm(-21, 1.2, i * 3.4 - 5, 8, 0.5, 3.4, i % 2 ? RED : WHITE)]).flat(),

  // a bow from slack to fully drawn, with the string on the +x side, and an arrow for it: from the string at 0 up to its tip
  ...stages('bow', 24, (k) => bowBoxes(k / 24)),
  shot: flightBoxes().map((b) => ({ ...b, from: b.from.map((v, i) => (i === 1 ? v * 0.8 : 8 + (v - 8) * 0.8)) as V3, to: b.to.map((v, i) => (i === 1 ? v * 0.8 : 8 + (v - 8) * 0.8)) as V3 })),
  // a round of straw on two legs that leans against something, with its rings towards whoever stands at -z
  target: [...([[42, 0, dyed('weave', 0.50, 0.38, 0.17), 7], [33, -3.4, WHITE, 1.4], [22.5, -4.2, RED, 1.4], [10.5, -5, dyed('plaster', 0.80, 0.55, 0.06), 1.4]] as const).flatMap(([r, z, look, d]) => [0, 1, 2, 3].map((i) => cm(0, 56, z, r * 1.848, r * 0.765, d - i * 0.06, look, [0, 0, (i * Math.PI) / 4]))), ...[1, -1].map((k) => rod([k * 36, 0, 2], [k * 12, 92, 4], 4.4, OAK)), cm(0, 20, 3.4, 62, 4, 3, OAK)],
  quiver: [cm(0, 0, 0, 11, 44, 9, HIDE), cm(0, 21, 0, 12.4, 3, 10.4, DARK), cm(0, -20, 0, 12, 3, 10, DARK), cm(0, 4, 0, 11.8, 1.6, 9.8, BRASS), ...Array.from({ length: 5 }, (_, i) => { const x = Math.cos(i * 2.5) * 3.2, z = Math.sin(i * 2.5) * 2.4, h = 31 + (i % 3) * 2; return [rod([x, 18, z], [x * 1.3, h, z * 1.3], 1.1, ASH), cm(x * 1.3, h - 3, z * 1.3, 4.4, 7, 0.5, i % 2 ? WHITE : RED, [0, i, 0]), cm(x * 1.3, h - 3, z * 1.3, 0.5, 7, 4.4, i % 2 ? WHITE : RED, [0, i, 0])]; }).flat()],
};
