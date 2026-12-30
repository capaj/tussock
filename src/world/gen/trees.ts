import { Rng, hash3, smoothstep } from '../../core/math.ts';
import { Biome, TreeKind, habitat, landscape, type TreeKindId } from './biomes.ts';
import { JUNGLE, surface } from './ground.ts';
import { ruinsIn } from './ruins.ts';
import { homesteadAt } from './structures.ts';
import { SEA, newColumn, type Column, type Terrain } from './terrain.ts';
import * as B from '../blocks.ts';

export { TreeKind, type TreeKindId } from './biomes.ts';

const wood = {
  [TreeKind.Oak]: [B.OAK_LOG, B.OAK_LEAVES], [TreeKind.Birch]: [B.BIRCH_LOG, B.BIRCH_LEAVES],
  [TreeKind.Pine]: [B.PINE_LOG, B.PINE_LEAVES], [TreeKind.Blossom]: [B.BLOSSOM_LOG, B.BLOSSOM_LEAVES],
  [TreeKind.Maple]: [B.OAK_LOG, B.MAPLE_LEAVES], [TreeKind.Bush]: [B.OAK_LOG, B.OAK_LEAVES],
  [TreeKind.Aspen]: [B.BIRCH_LOG, B.BIRCH_LEAVES], [TreeKind.Fir]: [B.PINE_LOG, B.PINE_LEAVES],
  [TreeKind.Redwood]: [B.PINE_LOG, B.PINE_LEAVES], [TreeKind.Willow]: [B.OAK_LOG, B.OAK_LEAVES],
  [TreeKind.Palm]: [B.BLOSSOM_LOG, B.BIRCH_LEAVES], [TreeKind.Acacia]: [B.OAK_LOG, B.OAK_LEAVES],
  [TreeKind.Snag]: [B.PINE_LOG, B.PINE_LEAVES], [TreeKind.Kapok]: [B.BLOSSOM_LOG, B.OAK_LEAVES],
} satisfies Record<TreeKindId, [number, number]>;
export const TREE_LOG = Object.values(wood).map(([log]) => log);
export const TREE_LEAF = Object.values(wood).map(([, leaf]) => leaf);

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
    case TreeKind.Aspen: {
      trunk = r.int(8, 13);
      add(0, trunk - 1, 0, 1.65, 3.8);
      add(0, trunk + 1.8, 0, 1.2, 1.9);
      break;
    }
    case TreeKind.Fir: case TreeKind.Redwood: {
      const giant = kind === TreeKind.Redwood;
      trunk = giant ? (big ? r.int(29, 36) : r.int(22, 28)) : big ? r.int(14, 19) : r.int(9, 13);
      const start = Math.round(trunk * (giant ? 0.48 : 0.19)), width = giant ? 4.2 : big ? 3.4 : 2.6;
      for (let y = start; y <= trunk; y += 2) {
        const radius = 0.9 + (trunk - y) / (trunk - start) * width;
        add(giant ? 0.5 : 0, y, giant ? 0.5 : 0, radius, 1.35);
      }
      add(0, trunk + 1, 0, 1.15, 2.3);
      break;
    }
    case TreeKind.Willow: {
      trunk = r.int(5, 8);
      add(0, trunk, 0, 4.2, 2.1);
      // Curtains of leaves, with gaps to walk through.
      for (let i = 0; i < 13; i++) {
        const angle = i * 2.4, drop = r.range(1.0, trunk * 0.43);
        add(3.4 * Math.cos(angle), trunk - drop, 3.4 * Math.sin(angle), 1.05, drop + 0.65);
      }
      break;
    }
    case TreeKind.Palm: {
      trunk = r.int(6, 11);
      const angle = r.next() * 6.28;
      leanX = 1.8 * Math.cos(angle); leanZ = 1.8 * Math.sin(angle);
      add(leanX, trunk + 1, leanZ, 1.7, 1.1);
      for (let i = 0; i < 6; i++) for (let j = 1; j <= 3; j++) {
        const a = angle + i * 1.047;
        add(leanX + Math.cos(a) * j, trunk + 1 - 0.19 * j * j, leanZ + Math.sin(a) * j, 1.12, 0.94);
      }
      break;
    }
    case TreeKind.Acacia: case TreeKind.Kapok: {
      const tall = kind === TreeKind.Kapok;
      trunk = tall ? (big ? r.int(16, 23) : r.int(10, 15)) : big ? r.int(7, 9) : r.int(4, 6);
      const a = r.next() * 6.28;
      leanX = Math.cos(a); leanZ = Math.sin(a);
      add(leanX, trunk + 1, leanZ, tall ? 4.3 : 3.6, tall ? 2.9 : 1.18);
      for (let i = 0; i < 3; i++) {
        const angle = a + i * 2.1;
        add(3 * Math.cos(angle), trunk - r.range(0, tall ? 2 : 1), 3 * Math.sin(angle), 2.65, tall ? 2.1 : 1.1);
      }
      break;
    }
    case TreeKind.Snag: trunk = big ? r.int(8, 12) : r.int(3, 7); break;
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
  const soft = (v: number) => B.BLOCKS[B.idOf(v)]!.replaceable && !B.WET[B.idOf(v)];
  for (const b of s.blobs) {
    const x0 = Math.floor(b.x - b.rx), x1 = Math.ceil(b.x + b.rx), z0 = Math.floor(b.z - b.rz), z1 = Math.ceil(b.z + b.rz);
    const y0 = Math.max(s.kind === TreeKind.Bush ? 0 : 1, Math.floor(b.y - b.ry)), y1 = Math.ceil(b.y + b.ry);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const dx = (x - b.x) / b.rx, dy = (y - b.y) / b.ry, dz = (z - b.z) / b.rz;
      const ragged = ((hash3(x, y, z, seed) & 255) / 255 - 0.5) * 0.42;
      if (dx * dx + dy * dy + dz * dz < 1 + ragged && soft(get(x, y, z))) set(x, y, z, leaf);
    }
  }
  const timber = (x: number, y: number, z: number) => {
    const v = get(x, y, z);
    if (soft(v) || B.IS_LEAF[B.idOf(v)]) set(x, y, z, log);
  };
  if (s.kind === TreeKind.Snag) {
    for (let i = 0; i < 2; i++) {
      const d = (seed + i * 3) & 3, x = [0, 1, 0, -1][d]!, z = [1, 0, -1, 0][d]!, y = s.trunk - i * 2 - 1;
      timber(x, y, z); timber(x, y + 1, z);
      if (s.trunk > 6) timber(2 * x, y + 1, 2 * z);
    }
  }
  for (let y = 0; y <= s.trunk; y++) {
    const t = s.trunk ? y / s.trunk : 0;
    const x = Math.round(s.leanX * t * t), z = Math.round(s.leanZ * t * t);
    timber(x, y, z);
    if (s.kind === TreeKind.Redwood && t < 0.82) { timber(1, y, 0); timber(0, y, 1); timber(1, y, 1); }
    if (s.kind === TreeKind.Kapok && y < 3) { timber(1, y, 0); timber(-1, y, 0); timber(0, y, 1); timber(0, y, -1); }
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
  if (biome > Biome.End) {
    const floor = surface(biome, patch, (hash3(x, 3, z, t.seed) & 255) / 255, slope, y > t.snowline(x, z, temp));
    if (floor === B.GRAVEL || floor === B.STONE || floor === B.SLATE || floor === B.ICE || floor === B.OCHRE || floor === B.REDROCK) return false;
  } else if (biome === Biome.Canyon && y > 42) { if (slope >= 1.4 || patch <= 0.12) return false; }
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
  if (c.bare < 1) return out; // where people have levelled the ground, only what they plant themselves grows
  const region = landscape(c.biome);
  const bush = region ? 0 : c.biome === Biome.Meadow || c.biome === Biome.Broadleaf || c.biome === Biome.Birchwood ? 0.06 : 0.015;
  if ((region && !c.forest) || roll > c.forest + bush || c.h < SEA + 1 || c.crag > 0.9 || c.biome === Biome.Beach || c.biome === Biome.Dunes) return out;
  const pick = ((h >>> 14) & 255) / 255, sz = ((h >>> 22) & 255) / 255;
  let kind: TreeKindId, big = false;
  if (region) {
    kind = pick < region.share ? region.other : region.tree;
    big = sz < region.big;
  } else if (roll > c.forest) kind = TreeKind.Bush;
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
  // The oasis trees have to agree across the boundary even when only their crowns touch the masonry.
  if (c.biome === Biome.LushDesert && ruinsIn(t, x - 3, z - 3, x + 3, z + 3, 'pyramid').length) return out;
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
  const share = s.kind === TreeKind.Bush || s.kind === TreeKind.Snag || s.kind === TreeKind.Redwood ? 0 : BEES[habitat(s.biome)] ?? 0;
  if (!share) return null;
  const h = hash3(s.x, 91, s.z, t.seed);
  if ((h & 0xffff) / 65535 > share * (0.4 + 1.6 * smoothstep(0, 0.55, t.detail.n2(s.x / 38 - 60, s.z / 38 + 12)))) return null;
  const y = Math.max(2, Math.min(3, shape.trunk - 2)), u = shape.trunk ? y / shape.trunk : 0, f = (h >>> 16) & 3;
  return { x: s.x + Math.round(shape.leanX * u * u) + [0, 1, 0, -1][f]!, y: s.y + y, z: s.z + Math.round(shape.leanZ * u * u) + [1, 0, -1, 0][f]!, f, honey: (h >>> 18) % 4 };
}

/** Something that hangs on a trunk. */
export interface PodSite { x: number; y: number; z: number; v: number }
/** Cocoa on every fourth of the jungle's great trees, low enough on the trunk to be picked. */
export function podsOn(t: Terrain, s: TreeSite, shape: TreeShape, out: PodSite[]) {
  if (s.kind !== TreeKind.Kapok || !JUNGLE.has(s.biome) || hash3(s.x, 93, s.z, t.seed) & 3) return;
  for (let y = 3; y < 6; y++) {
    const u = y / shape.trunk, x = s.x + Math.round(shape.leanX * u * u), z = s.z + Math.round(shape.leanZ * u * u);
    if (t.lived(x, z)) continue; // the trunk may have been felled long ago
    for (let f = 0; f < 4; f++) {
      const h = hash3(x + f * 7, 94 + y, z, t.seed), px = x + [0, 1, 0, -1][f]!, pz = z + [1, 0, -1, 0][f]!;
      if ((h & 0xff) < 80 && !t.lived(px, pz)) out.push({ x: px, y: s.y + y, z: pz, v: B.crop('cocoa', (h >>> 8) % 3, f) });
    }
  }
}

/** The crown most likely to be visible when single trees are too far away to resolve. */
export function canopyKind(b: number): TreeKindId {
  return landscape(b)?.tree ?? (b === Biome.Taiga || b === Biome.Snowfield ? TreeKind.Pine
    : b === Biome.Blossom ? TreeKind.Blossom : b === Biome.Maple ? TreeKind.Maple : TreeKind.Oak);
}
export const canopyHeight = (tree: TreeKindId) => tree === TreeKind.Redwood ? 28 : tree === TreeKind.Kapok ? 17
  : tree === TreeKind.Fir ? 13 : tree === TreeKind.Bush ? 2 : tree === TreeKind.Snag ? 0 : 6;
