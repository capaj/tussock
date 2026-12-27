import { Rng, hash3, rand3 } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { realmOf } from '../realms.ts';
import { desert } from './biomes.ts';
import type { Hand, Ruin } from './ruins.ts';
import { SEA, newColumn, type Terrain } from './terrain.ts';
import { Works } from './works.ts';

/** A pyramid sits well inside its district, including its front steps. */
export const PYRAMIDS = 240, BASE = 11, HEIGHT = BASE + 1, VAULT = -9;
const REACH = 15;
export const directions = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;

/** Look for a dry terrace, turning the entrance towards a walkable approach.
 * All decisions use terrain samples, including those outside the chunk being built. */
export function pyramidAt(t: Terrain, i: number, j: number, key: string, occupied: (x: number, z: number) => boolean): Ruin | null {
  const seed = hash3(i, 761, j, t.seed), r = new Rng(seed), c = newColumn();
  sites: for (let attempt = 0; attempt < 16; attempt++) {
    const x = i * PYRAMIDS + r.int(42, PYRAMIDS - 43), z = j * PYRAMIDS + r.int(42, PYRAMIDS - 43);
    if (realmOf(x - REACH) || realmOf(x + REACH)) continue;
    t.sample(x + 0.5, z + 0.5, c);
    if (!desert(c.biome)) continue;
    let lo = c.h, hi = c.h;
    for (let a = -12; a <= 12; a += 6) for (let b = -12; b <= 12; b += 6) {
      t.sample(x + a + 0.5, z + b + 0.5, c);
      lo = Math.min(lo, c.h); hi = Math.max(hi, c.h);
      if (!desert(c.biome) || lo < SEA + 2 || hi - lo > 6 || c.crag > 0.45) continue sites;
    }
    const y = Math.ceil((lo + hi) / 2);
    const start = r.int(0, 3);
    for (let turn = 0; turn < 4; turn++) {
      const f = (start + turn) & 3, [dx, dz] = directions[f]!;
      t.sample(x + dx * (REACH + 1) + 0.5, z + dz * (REACH + 1) + 0.5, c);
      if (!desert(c.biome) || Math.abs(Math.ceil(c.h) - y) > 1 || c.crag > 0.45) continue;
      if (occupied(x, z)) continue sites;
      return { kind: 'pyramid', key, seed, x, y, z, x0: x - REACH, z0: z - REACH, y0: y + VAULT - 3,
        x1: x + REACH, z1: z + REACH, y1: y + HEIGHT, plan: f };
    }
  }
  return null;
}

/** A lantern at the summit, twin sun pillars at the gate and a compass rose over a sealed shaft. */
export function buildPyramid(_t: Terrain, q: Ruin, o: Hand) {
  const w = new Works(o, q.x, q.y, q.z, q.plan as number);
  const stone = B.SANDSTONE, accent = q.seed & 1 ? B.REDROCK : B.OCHRE;
  const tile = B.voxel(B.ASHLAR, 1), blue = B.voxel(B.GLASS, 7);
  const slab = B.BY_KEY.get('sandstone_slab')!.id;
  const wall = (a: number, k: number, b: number) => rand3(a, k, b, q.seed) < 0.045 ? B.OCHRE : stone;
  // Sink a footing into the dunes and clear sand above the parts cut into higher ground.
  w.box(-BASE, -5, -BASE, BASE, -1, BASE, stone);
  w.box(-BASE, 0, -BASE, BASE, HEIGHT, BASE, B.AIR);
  w.box(-3, -5, -REACH, 3, -1, -BASE, stone);
  w.box(-3, 0, -REACH, 3, HEIGHT, -BASE, B.AIR);
  for (let k = 0; k < HEIGHT; k++) {
    const r = BASE - k;
    w.box(-r, k, -r, r, k, r, (a, y, b) => {
      const d = Math.max(Math.abs(a), Math.abs(b));
      if (d < r - 1) return B.AIR;
      return (y === 2 || y === 8) && d === r ? accent : wall(a, y, b);
    });
  }
  w.put(0, HEIGHT - 1, 0, B.GLOWSTONE);
  w.put(0, HEIGHT, 0, slab);
  // A projecting, corbelled doorway. The flanking pillars repeat the floor motif.
  w.box(-3, 0, -12, 3, 4, -7, stone);
  w.box(-2, 0, -13, 2, 2, -6, B.AIR);
  w.box(-1, 3, -13, 1, 3, -6, B.AIR);
  w.box(-3, 4, -12, 3, 4, -12, accent);
  w.put(0, 4, -12, tile);
  for (const s of [-1, 1]) {
    const x = 7 * s;
    w.box(x - 2, 1, -12, x + 2, HEIGHT, -12, B.AIR);
    w.box(x - 2, -5, -12, x + 2, 0, -8, stone);
    w.box(x - 1, 1, -12, x + 1, 6, -9, wall);
    w.box(x - 2, 7, -12, x + 2, 7, -8, accent);
    w.box(x - 1, 8, -11, x + 1, 8, -9, stone);
    w.put(x, 9, -10, B.LANTERN);
    for (let a = -1; a <= 1; a++) for (let k = 1; k <= 6; k++) {
      const d = Math.abs(a) + Math.abs(k - 4);
      if (d === 1 || (!a && k < 4)) w.put(x + a, k, -12, accent);
      if (!d) w.put(x, k, -12, B.GLOWSTONE);
    }
    w.put(3 * s, 2, -13, B.voxel(B.TORCH, w.face(2) + 1));
    for (const side of [-1, 1]) {
      const a = 4 * s, b = 4 * side;
      w.box(a, 0, b, a, 6, b, (x, y, z) => y === 0 || y === 5 ? tile : wall(x, y, z));
      w.put(a - s, 3, b, B.voxel(B.TORCH, 1 + w.face(s < 0 ? 1 : 3)));
    }
  }
  // A glimpse of the vault through the indigo glass. A side hatch
  // offers a safe way down. The ladder is backed by stone even inside the chamber.
  w.box(-4, VAULT - 3, -4, 4, -2, 4, stone);
  w.box(-3, VAULT, -3, 3, VAULT + 3, 3, B.AIR);
  w.box(-1, VAULT + 4, -1, 1, -2, 1, B.AIR);
  w.box(-4, -1, -4, 4, -1, 4, (a, _k, b) => {
    const d = Math.abs(a) + Math.abs(b);
    return !d ? blue : d === 3 || (!a || !b) && d === 1 ? accent : d === 4 && (!a || !b) ? tile : stone;
  });
  w.put(-2, -1, 2, B.voxel(B.TRAPDOOR, 8 | w.face(1)));
  w.box(-3, VAULT, 2, -3, -2, 2, stone);
  w.box(-2, VAULT, 2, -2, -2, 2, B.voxel(B.LADDER, w.face(1)));
  for (const s of [-1, 1]) {
    w.put(2 * s, VAULT + 4, -2, B.GLOWSTONE);
    w.chest(3 * s, VAULT, 0, s < 0 ? 1 : 3, 'pyramid');
    w.chest(0, VAULT, 3 * s, s < 0 ? 0 : 2, 'pyramid');
  }
  w.box(-1, VAULT - 2, -1, 1, VAULT - 2, 1, B.BLAST_KEG);
  w.put(0, VAULT, 0, B.STONE_PLATE);
}
