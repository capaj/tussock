import { Rng, hash3 } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { realmOf } from '../realms.ts';
import { Biome, SEA, WORLD_H, newColumn, type Terrain } from './terrain.ts';

const CELL = 224; // one possible homestead per cell of this size
const c = newColumn();

/** What grows in the garden of a homestead, each in its own bed. */
const BEDS = ['wheat', 'carrots', 'potatoes', 'beetroots', 'wheat', 'potatoes', 'carrots'] as const satisfies readonly B.Crop[];
export interface Homestead { x: number; y: number; z: number; w: number; d: number; tall: number; style: number; seed: number }
const cache = new Map<string, Homestead | null>();

/** Finds the abandoned homestead of a lattice cell, if the ground there is level enough. */
export function homesteadAt(t: Terrain, i: number, j: number): Homestead | null {
  if (t.flat || t.helix) return null;
  const key = `${t.seed}:${i}:${j}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let found: Homestead | null = null;
  if (realmOf(i * CELL - CELL) || realmOf(i * CELL + 2 * CELL)) return null;
  const seed = hash3(i, 909, j, t.seed), r = new Rng(seed);
  if (r.chance(0.7)) for (let k = 0; k < 14 && !found; k++) {
    const x = i * CELL + r.int(20, CELL - 34), z = j * CELL + r.int(20, CELL - 34), w = r.int(7, 9), d = r.int(8, 11);
    t.sample(x + w / 2, z + d / 2, c, true);
    const mid = c.h, biome = c.biome;
    if (mid < SEA + 2 || mid > 120 || (biome !== Biome.Meadow && biome !== Biome.Birchwood && biome !== Biome.Blossom && biome !== Biome.Broadleaf && biome !== Biome.Maple)) continue;
    let lo = mid, hi = mid;
    for (const [dx, dz] of [[-1, -1], [w, -1], [-1, d], [w, d], [w / 2, d + 4]] as const) {
      t.sample(x + dx, z + dz, c, true);
      lo = Math.min(lo, c.h); hi = Math.max(hi, c.h);
    }
    if (hi - lo < 2.6) found = { x, z, y: Math.ceil((lo + hi) / 2), w, d, tall: r.int(4, 5), style: r.int(0, 2), seed };
  }
  if (cache.size > 4000) cache.clear();
  cache.set(key, found);
  return found;
}

/** Builds the part of any nearby homestead that falls inside this chunk. */
export function placeHomestead(t: Terrain, cx: number, cz: number, blocks: Uint16Array) {
  const X0 = cx * 32, Z0 = cz * 32;
  for (let j = Math.floor((Z0 - 24) / CELL); j <= Math.floor((Z0 + 40) / CELL); j++) for (let i = Math.floor((X0 - 24) / CELL); i <= Math.floor((X0 + 40) / CELL); i++) {
    const s = homesteadAt(t, i, j);
    if (!s || s.x - 8 > X0 + 32 || s.x + s.w + 8 < X0 || s.z - 8 > Z0 + 32 || s.z + s.d + 10 < Z0) continue;
    build(t, s, (x, y, z, v) => {
      const px = x - X0, pz = z - Z0;
      if (px >= 0 && pz >= 0 && px < 32 && pz < 32 && y > 0 && y < WORLD_H) blocks[(((pz << 5) | px) << 8) | y] = v;
    }, (x, y, z) => {
      const px = x - X0, pz = z - Z0;
      return px >= 0 && pz >= 0 && px < 32 && pz < 32 && y > 0 && y < WORLD_H ? blocks[(((pz << 5) | px) << 8) | y]! : B.STONE;
    });
  }
}

/** A timber framed cottage with a steep gable roof, stone footing, porch, chimney and a kitchen garden. */
function build(t: Terrain, s: Homestead, set: (x: number, y: number, z: number, v: number) => void, get: (x: number, y: number, z: number) => number) {
  const { x, y, z, w, d, tall } = s;
  const r = new Rng(s.seed);
  const wall = [B.PLASTER, B.BRICK, B.PLASTER][s.style]!, roof = [0, 1, 2][s.style]!; // clay tiles, slate, thatch
  const slab = B.SLABS[4 + roof]!, stairs = B.STAIRS[4 + roof]!, full = [B.ROOF_TILE, B.ROOF_SLATE, B.THATCH][roof]!;
  const mid = x + (w >> 1);
  for (let dz = -2; dz < d + 5; dz++) for (let dx = -2; dx < w + 2; dx++) {
    for (let k = 0; k < tall + w; k++) set(x + dx, y + k, z + dz, B.AIR);
    const inside = dx >= 0 && dz >= 0 && dx < w && dz < d;
    for (let k = 1; k < 5; k++) { const g = B.idOf(get(x + dx, y - k, z + dz)); if (B.SOLID[g]) break; set(x + dx, y - k, z + dz, inside ? B.RUBBLE : k === 1 ? B.TURF : B.DIRT); }
    if (!inside && !B.OPAQUE[B.idOf(get(x + dx, y - 1, z + dz))]) set(x + dx, y - 1, z + dz, B.TURF);
  }
  for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) {
    set(x + dx, y - 1, z + dz, B.OAK_PLANKS);
    const ex = dx === 0 || dx === w - 1, ez = dz === 0 || dz === d - 1;
    if (!ex && !ez) continue;
    const post = (ex && ez) || (ex && dz % 4 === 0) || (ez && dx === w >> 1 && dz === 0);
    for (let k = 0; k < tall; k++) {
      let v = k === 0 ? B.RUBBLE : post ? B.PINE_LOG : k === tall - 1 ? B.PINE_PLANKS : wall;
      if (!post && k === 2 && ((ex && dz % 4 === 2) || (ez && dz === 0 && (dx === 2 || dx === w - 3)) || (dz === d - 1 && (dx === 1 || dx === w - 2)))) v = B.GLASS;
      set(x + dx, y + k, z + dz, v);
    }
  }
  // gable roof running along z
  const half = (w + 2) / 2;
  for (let k = 0; k < half; k++) for (let dz = -1; dz <= d; dz++) {
    const a = x - 1 + k, b = x + w - k, ry = y + tall - 1 + k;
    if (a > b) break;
    if (a === b) set(a, ry, z + dz, slab);
    else { set(a, ry, z + dz, B.voxel(stairs, 3)); set(b, ry, z + dz, B.voxel(stairs, 1)); }
    if (k > 0) { set(a, ry - 1, z + dz, full); set(b, ry - 1, z + dz, full); }
    if (dz === 0 || dz === d - 1) for (let gx = a + 1; gx < b; gx++) set(gx, ry, z + dz, k < 2 && Math.abs(gx - mid) < 1 && dz ? B.GLASS : wall);
  }
  // chimney
  const chx = x + w - 2;
  for (let k = 0; k < tall + half + 1; k++) set(chx, y + k, z + 1, k === 0 ? B.voxel(B.KILN, 0) : B.RUBBLE);
  // door and porch
  set(mid, y, z + d - 1, B.voxel(B.DOOR, 0)); set(mid, y + 1, z + d - 1, B.voxel(B.DOOR, 8));
  for (let dx = -1; dx <= 1; dx++) { set(mid + dx, y - 1, z + d, B.ASHLAR); set(mid + dx, y - 1, z + d + 1, B.PATH); }
  for (let k = 2; k < 5; k++) if (B.OPAQUE[B.idOf(get(mid, y - 1, z + d + k))]) set(mid, y - 1, z + d + k, B.PATH);
  set(mid + 2, y, z + d, B.FENCE); set(mid + 2, y + 1, z + d, B.LANTERN);
  // furniture
  set(x + 1, y, z + 2, B.voxel(B.BED, 2)); set(x + 1, y, z + 1, B.voxel(B.BED, 2 | 4));
  set(x + w - 2, y, z + d - 3, B.voxel(B.CRATE, 3)); set(x + w - 2, y, z + d - 4, B.voxel(B.WORKBENCH, 3));
  set(x + 1, y + 2, z + d - 3, B.voxel(B.TORCH, 2));
  // garden
  const gx = x + w + 1;
  for (let dz = 1; dz < 6; dz++) for (let dx = 0; dx < 4; dx++) {
    if (!B.OPAQUE[B.idOf(get(gx + dx, y - 1, z + dz))]) continue;
    set(gx + dx, y, z + dz, B.AIR); set(gx + dx, y + 1, z + dz, B.AIR);
    if (dx === 0 || dx === 3 || dz === 1 || dz === 5) set(gx + dx, y, z + dz, dz === 5 && dx === 1 ? B.AIR : B.FENCE);
    else { const age = r.int(4, 7), what = t.lived(gx + dx, z + dz) ? 'wheat' : BEDS[(s.seed + dx * 5) % BEDS.length]!; set(gx + dx, y - 1, z + dz, B.TILLED); set(gx + dx, y, z + dz, B.crop(what, what === 'beetroots' ? age - 4 : age)); }
  }
}
