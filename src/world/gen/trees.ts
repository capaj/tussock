import { Rng, hash3, smoothstep } from '../../core/math.ts';
import { homesteadAt } from './structures.ts';
import { Biome, SEA, newColumn, type Column, type Terrain } from './terrain.ts';
import * as B from '../blocks.ts';

export const TreeKind = { Oak: 0, Birch: 1, Pine: 2, Blossom: 3, Maple: 4, Bush: 5 } as const;
export type TreeKindId = (typeof TreeKind)[keyof typeof TreeKind];

export const TREE_LOG = [B.OAK_LOG, B.BIRCH_LOG, B.PINE_LOG, B.BLOSSOM_LOG, B.OAK_LOG, B.OAK_LOG];
export const TREE_LEAF = [B.OAK_LEAVES, B.BIRCH_LEAVES, B.PINE_LEAVES, B.BLOSSOM_LEAVES, B.MAPLE_LEAVES, B.OAK_LEAVES];

/** Ellipsoid of foliage relative to the trunk base. */
export interface Blob { x: number; y: number; z: number; rx: number; ry: number; rz: number }
export interface TreeShape { kind: TreeKindId; trunk: number; leanX: number; leanZ: number; blobs: Blob[] }

/** Largest horizontal reach of any tree, which bounds how far generation has to look. */
export const TREE_REACH = 7;

export function treeShape(kind: TreeKindId, seed: number, big = false): TreeShape {
  const r = new Rng(seed);
  const blobs: Blob[] = [];
  let trunk = 5, leanX = 0, leanZ = 0;
  const add = (x: number, y: number, z: number, rx: number, ry: number, rz = rx) => blobs.push({ x, y, z, rx, ry, rz });
  switch (kind) {
    case TreeKind.Oak: {
      trunk = big ? r.int(7, 10) : r.int(4, 6);
      const R = big ? r.range(3.2, 3.9) : r.range(2.3, 2.9);
      add(0, trunk + R * 0.35, 0, R, R * 0.78);
      const n = big ? 5 : 3;
      const a0 = r.range(0, 6.28);
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * 6.28 + r.range(-0.4, 0.4), d = R * r.range(0.55, 0.85), q = R * r.range(0.5, 0.72);
        add(Math.cos(a) * d, trunk + r.range(-0.9, 1.2), Math.sin(a) * d, q, q * 0.8);
      }
      break;
    }
    case TreeKind.Birch: {
      trunk = r.int(7, 10);
      add(0, trunk - 1.5, 0, r.range(1.9, 2.4), 2.1);
      add(r.range(-0.7, 0.7), trunk + 0.8, r.range(-0.7, 0.7), r.range(1.5, 2), 1.9);
      add(r.range(-1, 1), trunk - 3.2, r.range(-1, 1), r.range(1.3, 1.8), 1.3);
      break;
    }
    case TreeKind.Pine: {
      trunk = big ? r.int(15, 21) : r.int(9, 14);
      const base = Math.max(2, Math.round(trunk * 0.22)), R = big ? 4.1 : 3.1;
      let wide = true;
      for (let y = base; y < trunk + 1; y += 1) {
        const t = (y - base) / (trunk + 1 - base);
        const q = (1 - t) * R + 0.55;
        add(0, y, 0, wide ? q : q * 0.62, 0.62);
        wide = !wide;
      }
      add(0, trunk + 1.4, 0, 0.6, 1.4);
      break;
    }
    case TreeKind.Blossom: {
      trunk = r.int(4, 6);
      const a = r.range(0, 6.28);
      leanX = Math.cos(a) * r.range(0.6, 1.7);
      leanZ = Math.sin(a) * r.range(0.6, 1.7);
      add(leanX, trunk + 0.9, leanZ, r.range(3, 3.8), 1.55, r.range(3, 3.8));
      for (let i = 0; i < 3; i++) {
        const b = a + 1 + i * 2.1, d = r.range(2, 2.9);
        add(leanX + Math.cos(b) * d, trunk + r.range(-0.4, 0.5), leanZ + Math.sin(b) * d, r.range(1.7, 2.3), 1.15);
      }
      add(leanX * 0.7, trunk + 2, leanZ * 0.7, 2.1, 1.2);
      break;
    }
    case TreeKind.Maple: {
      trunk = big ? r.int(7, 9) : r.int(5, 6);
      const R = big ? 3.7 : r.range(2.7, 3.2);
      add(0, trunk + R * 0.4, 0, R, R * 0.95);
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + r.range(0, 1);
        add(Math.cos(a) * R * 0.6, trunk + r.range(-0.6, 0.4), Math.sin(a) * R * 0.6, R * 0.62, R * 0.55);
      }
      break;
    }
    default: {
      trunk = 0;
      const q = r.range(0.9, 1.7);
      add(0, 0.35, 0, q, r.range(0.8, 1.5));
      if (r.chance(0.55)) add(r.range(-1.5, 1.5), 0.2, r.range(-1.5, 1.5), q * 0.8, 0.8);
    }
  }
  return { kind, trunk, leanX, leanZ, blobs };
}

/** Writes a tree into any voxel store. Leaves only ever replace air or soft plants. */
export function growTree(
  s: TreeShape, seed: number,
  get: (x: number, y: number, z: number) => number, set: (x: number, y: number, z: number, v: number) => void,
) {
  const log = TREE_LOG[s.kind]!, leaf = TREE_LEAF[s.kind]!;
  const soft = (v: number) => B.BLOCKS[B.idOf(v)]!.replaceable && B.idOf(v) !== B.WATER;
  for (const b of s.blobs) {
    const x0 = Math.floor(b.x - b.rx), x1 = Math.ceil(b.x + b.rx), z0 = Math.floor(b.z - b.rz), z1 = Math.ceil(b.z + b.rz);
    const y0 = Math.max(s.kind === TreeKind.Bush ? 0 : 1, Math.floor(b.y - b.ry)), y1 = Math.ceil(b.y + b.ry);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const dx = (x - b.x) / b.rx, dy = (y - b.y) / b.ry, dz = (z - b.z) / b.rz;
      const ragged = ((hash3(x, y, z, seed) & 255) / 255 - 0.5) * 0.42;
      if (dx * dx + dy * dy + dz * dz < 1 + ragged && soft(get(x, y, z))) set(x, y, z, leaf);
    }
  }
  for (let y = 0; y <= s.trunk; y++) {
    const t = s.trunk ? y / s.trunk : 0;
    const x = Math.round(s.leanX * t * t), z = Math.round(s.leanZ * t * t);
    const v = get(x, y, z);
    if (soft(v) || B.IS_LEAF[B.idOf(v)]) set(x, y, z, log);
  }
}

export interface TreeSite { ok: boolean; x: number; y: number; z: number; kind: TreeKindId; big: boolean; seed: number; biome: number }
export const newSite = (): TreeSite => ({ ok: false, x: 0, y: 0, z: 0, kind: 0, big: false, seed: 0, biome: 0 });

export const TREE_CELL = 5;
const col: Column = newColumn();

const near: Column = newColumn();
/**
 * Whether roots find soil in the topmost block `y` of a column. Follows the rules that lay the ground in generate.ts,
 * but asks only the terrain functions, so that every chunk a tree reaches into comes to the same answer.
 */
function soil(t: Terrain, x: number, z: number, y: number, top: number, biome: number, crag: number, temp: number): boolean {
  const n = t.detail, patch = n.n2(x / 17 + 31, z / 17);
  if (biome === Biome.Ocean || (biome === Biome.Marsh && patch > 0.3)) return false; // sand, clay
  if (crag > 0.3 && y > top - crag * 1.3 - 1 && y >= top + looseRock(t, x, y, z) * crag) return false;
  const h = (dx: number, dz: number) => t.sample(x + 0.5 + dx, z + 0.5 + dz, near).h;
  const slope = Math.max(Math.abs(h(1, 0) - h(-1, 0)), Math.abs(h(0, 1) - h(0, -1))) * 0.5;
  if (biome === Biome.Canyon && y > 42) { if (slope >= 1.4 || patch <= 0.12) return false; }
  else if (biome !== Biome.Marsh) {
    const dither = (hash3(x, 3, z, t.seed) & 255) / 255, snow = t.snowline(x, z, temp);
    if (y > snow) return false;
    if (slope > 1.35 + dither * 0.5) { if (patch <= 0.3 || slope >= 2.6) return false; } // bare rock, unless mossy
    else if (y > snow - 26 - dither * 10 && patch <= 0.1) return false;
  }
  const s = homesteadAt(t, Math.floor(x / 224), Math.floor(z / 224));
  if (!s) return true;
  // the yard around a house was levelled; nothing grows in the house, on its doorstep or between the vegetables
  const u = x - s.x, v = z - s.z;
  if (u >= -2 && u <= s.w + 1 && v >= -2 && v <= s.d + 4 && y !== s.y - 1) return false;
  return !((u >= -2 && u <= s.w + 1 && v >= -2 && v <= s.d + 1) || (Math.abs(u - (s.w >> 1)) <= 1 && v > 0 && v <= s.d + 5) || (u > s.w && u <= s.w + 4 && v >= 1 && v <= 5));
}
/** The field that roughens cliffs, read like the generator reads it: from a lattice of four blocks. */
function looseRock(t: Terrain, x: number, y: number, z: number): number {
  const n = t.detail, i = Math.floor(x / 4) * 4, j = Math.floor(y / 4) * 4, k = Math.floor(z / 4) * 4, u = (x - i) / 4, v = (y - j) / 4, w = (z - k) / 4;
  let r = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1, b = (c >> 1) & 1, d = c >> 2, X = i + a * 4, Y = j + b * 4, Z = k + d * 4;
    if (Y > 50) r += (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w) * (0.75 * n.n3(X / 21, Y / 13, Z / 21) + 0.45 * n.n3(X / 9.5 + 40, Y / 8, Z / 9.5));
  }
  return r;
}

/** The tree, if any, that owns one cell of the placement lattice. Deterministic for a seed. */
export function treeSite(t: Terrain, i: number, j: number, out: TreeSite): TreeSite {
  out.ok = false;
  const h = hash3(i, 77, j, t.seed);
  const x = i * TREE_CELL + 1 + (h & 3) % 3, z = j * TREE_CELL + 1 + ((h >>> 2) & 3) % 3;
  const roll = ((h >>> 4) & 1023) / 1023;
  if (roll > 0.97) return out;
  const c = t.sample(x + 0.5, z + 0.5, col);
  const bush = c.biome === Biome.Meadow || c.biome === Biome.Broadleaf || c.biome === Biome.Birchwood ? 0.06 : 0.015;
  if (roll > c.forest + bush || c.h < SEA + 1 || c.crag > 0.9 || c.biome === Biome.Beach || c.biome === Biome.Dunes) return out;
  const pick = ((h >>> 14) & 255) / 255, sz = ((h >>> 22) & 255) / 255;
  let kind: TreeKindId, big = false;
  if (roll > c.forest) kind = TreeKind.Bush;
  else switch (c.biome) {
    case Biome.Broadleaf: kind = pick < 0.78 ? TreeKind.Oak : pick < 0.92 ? TreeKind.Birch : TreeKind.Bush; big = sz > 0.72; break;
    case Biome.Birchwood: kind = pick < 0.85 ? TreeKind.Birch : TreeKind.Oak; break;
    case Biome.Blossom: kind = pick < 0.86 ? TreeKind.Blossom : pick < 0.94 ? TreeKind.Birch : TreeKind.Bush; break;
    case Biome.Maple: kind = pick < 0.82 ? TreeKind.Maple : TreeKind.Birch; big = sz > 0.7; break;
    case Biome.Taiga: case Biome.Snowfield: kind = TreeKind.Pine; big = sz > 0.62; break;
    case Biome.Alpine: kind = TreeKind.Pine; break;
    case Biome.Canyon: kind = pick < 0.5 ? TreeKind.Oak : TreeKind.Bush; break;
    default: kind = pick < 0.7 ? TreeKind.Oak : TreeKind.Bush; big = sz > 0.85;
  }
  out.y = Math.ceil(c.h);
  if (!soil(t, x, z, out.y - 1, c.h, c.biome, c.crag, c.temp)) return out;
  out.ok = true;
  out.x = x;
  out.z = z;
  out.kind = kind;
  out.big = big;
  out.seed = h;
  out.biome = c.biome;
  return out;
}

/** How many of the trees in a land have bees. */
const BEES: Partial<Record<number, number>> = { [Biome.Meadow]: 0.12, [Biome.Blossom]: 0.012, [Biome.Broadleaf]: 0.005, [Biome.Birchwood]: 0.01, [Biome.Maple]: 0.004, [Biome.Marsh]: 0.02 };
/** A nest of wild bees: its place in the world, where it faces (0 +z, 1 +x, 2 -z, 3 -x), and the honey in it. */
export interface NestSite { x: number; y: number; z: number; f: number; honey: number }
/** The nest on a tree, if bees have settled there: beside the trunk, below the crown, and rather where much is in bloom. */
export function nestOn(t: Terrain, s: TreeSite, shape: TreeShape): NestSite | null {
  const share = s.kind === TreeKind.Bush ? 0 : BEES[s.biome] ?? 0;
  if (!share) return null;
  const h = hash3(s.x, 91, s.z, t.seed);
  if ((h & 0xffff) / 65535 > share * (0.4 + 1.6 * smoothstep(0, 0.55, t.detail.n2(s.x / 38 - 60, s.z / 38 + 12)))) return null;
  const y = Math.max(2, Math.min(3, shape.trunk - 2)), u = shape.trunk ? y / shape.trunk : 0, f = (h >>> 16) & 3;
  return { x: s.x + Math.round(shape.leanX * u * u) + [0, 1, 0, -1][f]!, y: s.y + y, z: s.z + Math.round(shape.leanZ * u * u) + [1, 0, -1, 0][f]!, f, honey: (h >>> 18) % 4 };
}
