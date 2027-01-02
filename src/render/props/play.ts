import type { ItemBox } from '../models.ts';
import { ASH, BONE, DARK, HIDE, OAK, ROPE, chain, cm, dyed, ring, rod, type Look } from './kit.ts';

/** What children play with. */

const RED = dyed('leather', 0.50, 0.055, 0.03), CREAM = dyed('leather', 0.70, 0.56, 0.34), SNOW = dyed('snow', 0.86, 0.90, 0.97), CHALK = dyed('plaster', 0.88, 0.86, 0.80), FURROW = dyed('dirt', 0.040, 0.022, 0.012);
const madder = dyed('weave', 0.56, 0.055, 0.03), weld = dyed('weave', 0.78, 0.50, 0.08), woad = dyed('weave', 0.07, 0.17, 0.36), cord = dyed('weave', 0.64, 0.52, 0.32);

/** Something round with its middle at the origin: three slabs that cross each other, and what bulges out of them on all six sides. */
const orb = (r: number, slabs: readonly [Look, Look, Look], bulges: readonly [Look, Look, Look]): ItemBox[] => {
  const a = r * 0.90, b = r * 1.48, c = r * 2;
  return [cm(0, 0, 0, a, b, b, slabs[0]), cm(0, 0, 0, b, a, b, slabs[1]), cm(0, 0, 0, b, b, a, slabs[2]), cm(0, 0, 0, c, a, a, bulges[0]), cm(0, 0, 0, a, c, a, bulges[1]), cm(0, 0, 0, a, a, c, bulges[2])];
};

/** How large the squares are over which they hop, in centimetres; and the strokes of a figure from 1 to 7, as they are drawn with a stick in the sand: from the left at the bottom to the right at the top. */
const SQUARE = 40;
const FIGURES: readonly (readonly (readonly [number, number, number, number])[])[] = [
  [[0, 0, 0, 2], [-0.5, 1.5, 0, 2]], [[-0.5, 2, 0.5, 2], [0.5, 2, 0.5, 1], [0.5, 1, -0.5, 0], [-0.5, 0, 0.5, 0]], [[-0.5, 2, 0.5, 2], [0.5, 2, 0.5, 0], [-0.3, 1, 0.5, 1], [-0.5, 0, 0.5, 0]], [[-0.5, 2, -0.5, 1], [-0.5, 1, 0.5, 1], [0.4, 2, 0.4, 0]],
  [[0.5, 2, -0.5, 2], [-0.5, 2, -0.5, 1], [-0.5, 1, 0.5, 1], [0.5, 1, 0.5, 0], [0.5, 0, -0.5, 0]], [[0.4, 2, -0.5, 2], [-0.5, 2, -0.5, 0], [-0.5, 0, 0.5, 0], [0.5, 0, 0.5, 1], [0.5, 1, -0.5, 1]], [[-0.5, 2, 0.5, 2], [0.5, 2, 0, 0]],
];
/** A line on the ground, seen from above: x to their left, z to the front. */
const line = (x: number, z: number, X: number, Z: number, w: number, look: Look, h = 0.7): ItemBox => cm((x + X) / 2, h / 2, (z + Z) / 2, w, h, Math.hypot(X - x, Z - z) + w * 0.7, look, [0, Math.atan2(X - x, Z - z), 0]);
const figure = (n: number, x: number, z: number, k: number): ItemBox[] => FIGURES[n - 1]!.map(([a, b, c, d]) => line(x - a * k, z + (b - 1) * k, x - c * k, z + (d - 1) * k, 2.2, CHALK));
/** One row after the other of the squares for hopping, now and then two of them side by side. Each row has its middle at the origin. */
const COURT = [1, 1, 2, 1, 2].map((many, i, rows) => {
  const S = SQUARE, half = S / 2, w = many * half, was = (rows[i - 1] ?? 0) * half, first = rows.slice(0, i).reduce((a, n) => a + n, 1), far = Math.max(w, was);
  const out = [line(-far, -half, far, -half, 2.6, CHALK), line(-w, -half, -w, half, 2.6, CHALK), line(w, -half, w, half, 2.6, CHALK)];
  if (many > 1) out.push(line(0, -half, 0, half, 2.6, CHALK));
  for (let j = 0; j < many; j++) out.push(...figure(first + j, many > 1 ? (j ? -half : half) : 0, 0, 6.5));
  if (i === rows.length - 1) out.push(line(-w, half, w, half, 2.6, CHALK));
  return out;
});

/** A kite of strips from the top to the bottom, red and white in turns, with its two sticks. What one sees from the ground is its front. */
function kite(): ItemBox[] {
  const wide = [10, 26, 42, 58, 74, 86, 78, 66, 55, 44, 33, 22, 11], out: ItemBox[] = [];
  wide.forEach((w, i) => { const y = 54 - i * 11, over = i < 6; out.push(cm(w / 4, y, 0, w / 2, 11.1, 1.4, over ? madder : weld), cm(-w / 4, y, 0, w / 2, 11.1, 1.4, over ? weld : madder)); });
  out.push(rod([0, -84, 1.6], [0, 63, 1.6], 2.4, OAK), rod([-46, 0, 1.6], [46, 0, 1.6], 2.4, OAK), cm(0, 0, 2.2, 5, 5, 3, ROPE));
  return out;
}

export const PLAY: Record<string, ItemBox[]> = {
  // of leather, sewn together from red and light pieces
  play_ball: orb(15.5, [RED, RED, RED], [CREAM, CREAM, CREAM]),
  play_snowball: orb(9, [SNOW, SNOW, SNOW], [SNOW, SNOW, SNOW]),
  // what is left of one on a chest or in a face
  play_splat: [cm(0, 0, 0, 13, 12, 3.4, SNOW, [0, 0, 0.3]), cm(0, 0, 0, 20, 5, 2.4, SNOW, [0, 0, 0.5]), cm(1, 0, 0, 5, 19, 2.2, SNOW, [0, 0, 0.2]), cm(0, 0, 0, 17, 4, 2, SNOW, [0, 0, -0.9]), cm(9, 8, 0, 3.4, 3.4, 1.6, SNOW, [0, 0, 0.6]), cm(-9.5, 5, 0, 3, 3, 1.6, SNOW, [0, 0, 0.2]), cm(-5, -10, 0, 3.6, 3.6, 1.6, SNOW, [0, 0, 0.9])],
  play_row_1: COURT[0]!, play_row_2: COURT[1]!, play_row_3: COURT[2]!, play_row_4: COURT[3]!, play_row_5: COURT[4]!,
  play_chalk: [cm(0, -2.5, 0, 4.2, 10, 4.2, CHALK)],
  play_pebble: [cm(0, 2, 0, 7, 4, 6, dyed('stone', 0.13, 0.15, 0.19)), cm(0, 2, 0, 5, 5, 4.4, dyed('stone', 0.20, 0.22, 0.27), [0, 0.5, 0])],
  // a metre of rope, and one of the handles at its ends: the rope comes out at the top
  play_rope: [cm(0, 50, 0, 17, 104, 17, cord)],
  play_grip: [cm(0, 0, 0, 4.4, 15, 4.4, madder), cm(0, 8, 0, 5.4, 2.2, 5.4, ASH), cm(0, -7.6, 0, 5.4, 2, 5.4, ASH)],
  // a twig, its thin end at the bottom
  play_twig: [rod([0, 0, 0], [1, 30, 1], 2.4, DARK), rod([1, 29, 1], [0, 78, -1], 3.2, { ...DARK, grain: 1 }), rod([0.6, 46, 0], [8, 57, 2], 1.8, DARK), cm(8.8, 59, 2.4, 3.6, 0.6, 5, dyed('moss', 0.10, 0.22, 0.03), [0.3, 0.4, 0.5])],
  // a bit of a line that is scratched into the ground
  play_furrow: [cm(0, 0.5, 0, 3.6, 1, 7.4, FURROW)],
  // a hole, and what was in it
  play_hole: [cm(0, 0.35, 0, 17, 0.7, 13, FURROW, [0, 0.3, 0]), cm(0, 0.4, 0, 12, 0.8, 17, FURROW, [0, 0.2, 0]), ...[[9, -7, 7, 3.4], [13, 0, 10, 5.6], [12, 7, 8, 3.8], [18, 3, 7, 3], [17, -6, 6, 2.6], [4, 11, 5, 2], [-9, 7, 4, 1.8], [-10, -4, 3.4, 1.4], [14, 3, 5, 8]].map(([x, z, w, h], i) => cm(x!, h! / 2 - 0.3, z!, w!, h!, w! * 0.9, { tex: dyed('dirt', 1, 1, 1).tex }, [0, i * 0.8, 0]))],
  // what turns up when one digs for long enough
  play_worm: chain(1.9, dyed('plaster', 0.62, 0.24, 0.20), [0, 2, 0], [1.6, -2, 0.6], [-0.8, -6, 0], [1.2, -10, -0.6], [-0.4, -13, 0.4]),
  play_shell: [cm(0, 0, 0, 7.4, 7.4, 3.6, BONE), cm(0, 0, 0, 5, 5, 5, dyed('plaster', 0.52, 0.30, 0.15)), cm(0, 0, 0, 2.4, 2.4, 6.2, BONE), cm(3.4, -3.2, 0, 4.6, 3, 4, BONE)],
  play_gem: [cm(0, 0, 0, 5.2, 6.8, 5.2, dyed('ice', 0.18, 0.42, 0.50), [0.3, 0.4, 0.2]), cm(0, 0, 0, 6.8, 4, 4, dyed('ice', 0.42, 0.66, 0.70), [0, 0.6, 0.3])],
  // a hoop that rolls along z, with three bands of cloth by which one sees it turn, and the stick for it
  play_hoop: [...ring(42, 0, 20, 3.2, 5.4, ASH, true), ...[0, 1, 2].flatMap((i) => [-0.16, 0, 0.16].map((d) => { const a = (i * Math.PI * 2) / 3 + d; return cm(0, Math.sin(a) * 42, Math.cos(a) * 42, 6.4, 7, 4.2, i ? (i > 1 ? weld : woad) : madder, [-a, 0, 0]); }))],
  play_driver: [rod([0, -8, 0], [0, 50, 0], 3, OAK), cm(0, 50, 0, 3.6, 4, 9, DARK), cm(0, -4, 0, 3.8, 9, 3.8, HIDE)],
  // a sword of wood, held at the origin: its blade points up, its edges to both sides
  play_sword: [cm(0, 0, 0, 3.6, 13, 3.6, HIDE), cm(0, -8, 0, 5.6, 4, 4.6, OAK), cm(0, 7.6, 0, 21, 3.6, 4.6, OAK), cm(0, 36, 0, 7.2, 54, 2.6, ASH), cm(0, 65, 0, 4.8, 5, 2.4, ASH), cm(0, 68.4, 0, 2.4, 3, 2.2, ASH), cm(0, 34, 0, 1.4, 46, 3.1, OAK)],
  play_kite: kite(),
  // what flutters on its tail
  play_bow_red: bow(madder), play_bow_blue: bow(woad), play_bow_yellow: bow(weld),
  // the stick on which its string is wound
  play_reel: [rod([-9, 0, 0], [9, 0, 0], 2.6, OAK), cm(0, 0, 0, 8, 5.4, 5.4, cord)],
};
function bow(look: Look): ItemBox[] { const wing = (s: number): ItemBox[] => [cm(s * 5, 0, 0, 6, 5, 1.6, look), cm(s * 9, 0, 0, 4, 9, 1.6, look)]; return [...wing(1), ...wing(-1), cm(0, 0, 0, 4, 3.6, 2.6, HIDE)]; }
