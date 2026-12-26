// The top of the red cliff above the lake: a terrace that ends in the air, and far too much TNT on it
import { clearing } from './castle.js';
export const EDGE = -50, BACK = -4, Z = -1250, Y = 112; // Y is the first free height

const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Where the heaps stand: [x, z, half width, layers]. The way between them stays free. */
export const HEAPS = [[-10, -6, 2, 4], [-10, 6, 2, 3], [-18, -6, 2, 3], [-19, 6, 2, 5], [-27, -7, 2, 5], [-27, 6, 2, 3], [-35, -6, 2, 3], [-36, 7, 2, 4], [-43, -7, 1, 3], [-43, 6, 1, 2]];

export function terrace(f, { heaps = true } = {}) {
  const W = 13;
  clearing(f, EDGE - 6, Z - W - 4, BACK + 6, Z + W + 4, () => true);
  for (let z = Z - W; z <= Z + W; z++) for (let x = EDGE; x <= BACK + 4; x++) {
    const rough = Math.abs(z - Z) - W + 3, bite = x < EDGE + 3 ? hash(x, 1, z) * 2.4 + Math.abs(z - Z) * 0.28 : 0;
    if (x - EDGE < bite - 0.6) continue;
    const h = f.top(x, z, false), y = Y - 1 + (rough > 0 ? Math.round(rough * hash(x >> 1, 2, z >> 1)) : 0);
    for (let k = Math.min(h, y); k <= y; k++) f.put(x, k, z, k === y ? (hash(x, 3, z) < 0.35 ? 'REDSAND' : 'REDROCK') : (k % 7 < 2 ? 'OCHRE' : 'REDROCK'));
    for (let k = y + 1; k < Math.max(h, y) + 14; k++) f.put(x, k, z, 'AIR');
  }
  // the works of somebody who dug here: beams, planks and lanterns
  for (const x of [-14, -23, -31, -39]) {
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) f.put(x, Y + k, Z + s * 3, 'OAK_LOG');
    for (let z = -3; z <= 3; z++) f.put(x, Y + 5, Z + z, 'OAK_PLANKS');
    f.put(x, Y + 4, Z, 'LANTERN', 1);
  }
  for (let x = EDGE - 5; x <= BACK; x++) for (const z of [-1, 0, 1]) f.put(x, x < EDGE + 2 ? Y - 1 : Y - 1, Z + z, 'OAK_PLANKS');
  for (const z of [-1, 1]) f.put(EDGE - 5, Y, Z + z, 'FENCE');
  if (heaps) for (const h of HEAPS) heap(f, h, (x, y, z) => f.put(x, y, z, 'BLAST_KEG'));
}
export function heap(f, [x, z, half, layers], each) { for (let y = 0; y < layers; y++) { const r = half - (y > 2 ? 1 : 0); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (y < 2 || hash(x + a, y, z + b) < 0.86) each(x + a, Y + y, Z + z + b); } }
/** A heap goes up: some of its kegs fly off, burning, and with them what stood around it. */
export function goes(f, h, { power = 5, kegs = 5, bits = 26, way = [0, 0, 0], quiet = false } = {}) {
  const { game } = f, [x, z, , n] = h, at = [x + 0.5, Y + n * 0.5, Z + z + 0.5];
  heap(f, h, (a, b, c) => f.put(a, b, c, 'AIR'));
  game.explode(...at, power, 'TNT');
  for (const [a, b, c, k] of [[0, 0.6, 0, 1.6], [1.8, 0.2, 1.1, 1.1], [-1.7, 1.3, -1.2, 1.2], [0.4, 3.2, 0.5, 1.0]]) f.fireball(at[0] + a, at[1] + b, at[2] + c, power * k, { light: k > 1.5 ? 7 : 0, life: 0.6 + 0.3 * k });
  game.fx.embers(...at, 60);
  f.debris(...at, bits, ['REDROCK', 'OCHRE', 'REDSAND', 'OAK_PLANKS', 'REDROCK', 'OAK_LOG'], { out: 0.55, up: 0.75, way });
  for (let i = 0; i < kegs; i++) { const r = game.rng, a = r.next() * 6.283; game.things.prime(Math.floor(at[0]), Math.floor(at[1]) + 1, Math.floor(at[2]), r.int(14, 34)); const { m } = game.things.falling.at(-1); m.vx = Math.sin(a) * 0.35 + way[0]; m.vz = Math.cos(a) * 0.35 + way[2]; m.vy = 0.6 + r.next() * 0.5; }
  if (!quiet) game.audio.play('blast', ...at, 1);
}
