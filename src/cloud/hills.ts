import { smoothstep } from '../core/math.ts';
import { vista } from '../game/spawn.ts';
import * as B from '../world/blocks.ts';
import { habitat } from '../world/gen/biomes.ts';
import { surface } from '../world/gen/ground.ts';
import { HELIX_FOOTPRINTS, type HelixFootprint } from '../world/gen/helix/layout.ts';
import { ruinsIn } from '../world/gen/ruins.ts';
import { homesteadAt, type Homestead } from '../world/gen/structures.ts';
import { cottages } from '../world/gen/villages.ts';
import { Biome, FLAT_Y, SEA, Terrain, newColumn, type WorldKind } from '../world/gen/terrain.ts';
import { TREE_CELL, TREE_LEAF, TREE_LOG, TreeKind, canopyHeight, canopyKind, growTree, newSite, treeShape, treeSite, type TreeSite } from '../world/gen/trees.ts';
import { FINE, HIGH, LEVEL, Thing, WIDE, cell, depthOf, written, type ThingId } from './view.ts';

export type Spot = [x: number, y: number, z: number, yaw: number];

/** Where everybody starts who comes into the world of this seed, and what they see from there. */
export function start(seed: number, kind: boolean | WorldKind = false): { spawn: Spot; view: string } {
  const t = new Terrain(seed, kind), v = vista(t), spawn: Spot = [v.x + 0.5, v.y, v.z + 0.5, v.yaw];
  return { spawn, view: written(painted(t, spawn)) };
}

/** From the feet to the horizon. Single trees stand as far as the second, and with each of their leaves up to the first. */
const NEAR = 9, FAR = 1700, LEAVES = 130, TREES = 420;
const CROWN = TREE_LEAF.map((id) => [Thing.Oak, Thing.Birch, Thing.Pine, Thing.Blossom, Thing.Maple][id - B.OAK_LEAVES]!);
const STEM = TREE_LOG.map((id) => id === B.BIRCH_LOG ? Thing.Bark : Thing.Trunk);

/** Paints the real hills, trees and old houses from the back to the front, by the same rules as the distant land in the game. */
function painted(t: Terrain, [px, py, pz, yaw]: Spot): Uint8Array {
  const out = new Uint8Array(WIDE * HIGH), c = newColumn(), eye = py + 1.62, sin = Math.sin(yaw), cos = Math.cos(yaw);
  /** Fills from one place to another, given in blocks of the picture. What is not even half in there stays out. */
  const fill = (x0: number, x1: number, y0: number, y1: number, v: number) => {
    const a = Math.max(0, Math.round(x0)), b = Math.min(WIDE, Math.round(x1)), e = Math.min(HIGH, Math.round(y1));
    for (let y = Math.max(0, Math.round(y0)); y < e; y++) out.fill(v, y * WIDE + a, Math.max(y * WIDE + a, y * WIDE + b));
  };
  /** Where something is: how far to the right in the picture, and how far away. */
  const seen = (x: number, z: number) => { const dx = x - px, dz = z - pz, front = -dx * sin - dz * cos, right = dx * cos - dz * sin; return { at: WIDE / 2 + Math.atan2(right, front) * FINE, away: Math.hypot(dx, dz) }; };
  const row = (y: number, away: number) => LEVEL + ((y - eye) / away) * FINE;

  // everything that stands on the ground, the farthest last
  const things: { away: number; paint: () => void }[] = [], half = WIDE / 2 / FINE + 0.12;
  if (t.helix) {
    for (const fp of HELIX_FOOTPRINTS) {
      const mx = (fp.x0 + fp.x1) * 0.5, mz = (fp.z0 + fp.z1) * 0.5, { away } = seen(mx, mz);
      if (away < TREES && away > 3) things.push({ away, paint: () => blockBox(fp) });
    }
    things.sort((a, b) => a.away - b.away);
  } else if (!t.flat) {
    const i0 = Math.floor((px - TREES) / TREE_CELL), i1 = Math.floor((px + TREES) / TREE_CELL), j0 = Math.floor((pz - TREES) / TREE_CELL), j1 = Math.floor((pz + TREES) / TREE_CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = (i + 0.5) * TREE_CELL - px, dz = (j + 0.5) * TREE_CELL - pz, front = -dx * sin - dz * cos, away = Math.hypot(dx, dz);
      if (away > TREES || away < 5 || Math.acos(front / away) > half) continue;
      const s = treeSite(t, i, j, newSite());
      if (s.ok) { const at = seen(s.x + 0.5, s.z + 0.5); things.push({ away: at.away, paint: () => tree(s, at.away) }); }
    }
    for (let j = -2; j <= 1; j++) for (let i = -2; i <= 1; i++) { const s = homesteadAt(t, Math.floor(px / 224 + 0.5) + i, Math.floor(pz / 224 + 0.5) + j); if (s) { const { away } = seen(s.x + s.w / 2, s.z + s.d / 2); if (away < TREES) things.push({ away, paint: () => house(s) }); } }
    for (const q of ruinsIn(t, px - TREES, pz - TREES, px + TREES, pz + TREES, 'village')) for (const [x0, y0, z0, x1, y1, z1] of cottages(q)) { const { away } = seen((x0 + x1) / 2, (z0 + z1) / 2); if (away < TREES && away > 12) things.push({ away, paint: () => house({ x: x0, y: y0, z: z0, w: x1 - x0, d: z1 - z0, tall: y1 - y0 }) }); }
    things.sort((a, b) => a.away - b.away);
  }

  function tree(s: TreeSite, away: number) {
    const shape = treeShape(s.kind, s.seed, s.big), size = FINE / away, d = depthOf(away), leaf = cell(CROWN[s.kind]!, d), stem = cell(STEM[s.kind]!, d);
    if (away > LEAVES) {
      const { at } = seen(s.x + 0.5, s.z + 0.5);
      for (const b of shape.blobs) for (let k = -1; k < 1; k += 0.34) { const w = Math.sqrt(1 - (k + 0.17) ** 2) * b.rx * size; fill(at - w, at + w + 0.2, row(s.y + b.y + k * b.ry, away), row(s.y + b.y + (k + 0.34) * b.ry, away) + 0.2, leaf); }
      return;
    }
    const all: [x: number, y: number, z: number, v: number][] = [];
    growTree(shape, s.seed, () => 0, (x, y, z, v) => all.push([x, y, z, B.IS_LEAF[v] ? leaf : stem]));
    const placed = all.map(([x, y, z, v]) => ({ ...seen(s.x + x + 0.5, s.z + z + 0.5), y: s.y + y, v })).sort((a, b) => b.away - a.away);
    for (const b of placed) { const w = FINE / b.away / 2, lo = row(b.y, b.away); fill(b.at - w, b.at + w, lo, lo + w * 2, b.v); }
  }
  function house(s: Pick<Homestead, 'x' | 'y' | 'z' | 'w' | 'd' | 'tall'>) {
    const corners = [[0, 0], [s.w, 0], [0, s.d], [s.w, s.d]].map(([x, z]) => seen(s.x + x!, s.z + z!)), away = Math.min(...corners.map((k) => k.away)), l = Math.min(...corners.map((k) => k.at)), r = Math.max(...corners.map((k) => k.at)), size = FINE / away, d = depthOf(away);
    if (r - l > WIDE) return;
    const eaves = row(s.y + s.tall, away);
    fill(l, r, row(s.y - 1, away), eaves, cell(Thing.Wall, d));
    for (let k = 0; k < 4; k++) fill(l + (k - 0.6) * size, r - (k - 0.6) * size, eaves + k * size, eaves + (k + 1) * size, cell(Thing.Roof, d));
    for (const f of [0.28, 0.72]) { const x = l + (r - l) * f; fill(x - size / 2, x + size / 2, row(s.y + 1.4, away), row(s.y + 2.6, away), cell(Thing.Pane, d)); }
  }
  function blockBox(fp: HelixFootprint) {
    const corners = [[fp.x0, fp.z0], [fp.x1 + 1, fp.z0], [fp.x0, fp.z1 + 1], [fp.x1 + 1, fp.z1 + 1]].map(([x, z]) => seen(x!, z!));
    const away = Math.min(...corners.map((k) => k.away)), l = Math.min(...corners.map((k) => k.at)), r = Math.max(...corners.map((k) => k.at));
    if (away < 3 || r - l > WIDE) return;
    const d = depthOf(away), id = B.idOf(fp.block);
    const kind = id === B.OAK_LEAVES ? Thing.Oak : id === B.BRICK || id === B.FUNGUS ? Thing.Roof : id === B.ASHLAR || id === B.SLATE ? Thing.Rock : Thing.Wall;
    fill(l, r, row(fp.y0, away), row(fp.y1, away), cell(kind, d));
  }

  const rings: number[] = [];
  for (let d = NEAR; d < FAR; d *= d < 60 ? 1.035 : 1.05) rings.push(d);
  const heights = rings.map(() => new Float32Array(WIDE)), lands = rings.map(() => new Uint8Array(WIDE));
  rings.forEach((d, i) => {
    if (t.flat) { heights[i]!.fill(FLAT_Y); lands[i]!.fill(Thing.Grass); return; }
    for (let k = 0; k < WIDE; k++) {
      const a = yaw - (k + 0.5 - WIDE / 2) / FINE, x = Math.floor(px - Math.sin(a) * d) + 0.5, z = Math.floor(pz - Math.cos(a) * d) + 0.5;
      t.sample(x, z, c);
      const h = Math.ceil(c.h), before = i ? heights[i - 1]![k]! : h, steep = i ? Math.abs(h - before) / Math.max(1, d - rings[i - 1]!) : 0, snow = t.snowline(x, z, c.temp);
      let v: ThingId = h < SEA ? Thing.Water : c.biome === Biome.Canyon ? (steep > 0.8 || t.detail.n2(x / 17 + 31, z / 17) < 0.12 ? Thing.Clay : Thing.Grass) : c.biome === Biome.Dunes || c.biome === Biome.Beach || c.biome === Biome.Ocean ? Thing.Sand
        : h > snow ? (steep > 2.2 ? Thing.Rock : Thing.Snow) : steep > 1.4 ? Thing.Rock : h > snow - 30 ? (t.detail.n2(x / 17 + 31, z / 17) > 0.1 ? Thing.Grass : Thing.Rock)
        : c.biome === Biome.Snowfield ? Thing.Snow : c.biome === Biome.Taiga ? Thing.Needles : c.biome === Biome.Marsh ? Thing.Marsh : c.biome === Biome.Broadleaf || c.biome === Biome.Birchwood ? Thing.Wood : Thing.Grass;
      if (h >= SEA && c.biome > Biome.End) {
        const top = surface(c.biome, t.detail.n2(x / 17 + 31, z / 17), 0.5, steep, h - 1 > snow);
        v = top === B.SAND || top === B.SANDSTONE ? Thing.Sand : top === B.REDSAND || top === B.REDROCK || top === B.OCHRE || top === B.CLAY ? Thing.Clay
          : top === B.SNOWTURF || top === B.SNOW || top === B.ICE ? Thing.Snow : top === B.LITTER ? Thing.Needles : top === B.MOSS ? Thing.Wood
          : top === B.TURF || top === B.DIRT ? (habitat(c.biome) === Biome.Marsh ? Thing.Marsh : Thing.Grass) : Thing.Rock;
      }
      let y = Math.max(h, SEA);
      if (d > TREES && c.forest > 0.3 && h > SEA && h < snow && ((k * 7 + i * 13) % 10) / 10 < c.forest) {
        const kind = canopyKind(c.biome);
        y += canopyHeight(kind) + ((k * 5 + i * 3) & 3);
        v = kind === TreeKind.Snag ? Thing.Trunk : CROWN[kind]!;
      }
      heights[i]![k] = y; lands[i]![k] = v;
    }
  });
  for (let i = rings.length - 1; i >= 0; i--) {
    const d = rings[i]!, next = rings[i + 1] ?? d * 1.05, depth = depthOf(d), bare = smoothstep(150, 60, d) > 0;
    for (let k = 0; k < WIDE; k++) {
      const y = heights[i]![k]!, v = lands[i]![k]! as ThingId, front = row(y, d), rise = i ? y - heights[i - 1]![k]! : 0;
      fill(k, k + 1, 0, Math.max(front, row(y, next)), cell(v, depth));
      if (bare && rise >= 1 && (v === Thing.Grass || v === Thing.Wood || v === Thing.Needles)) fill(k, k + 1, row(y - rise, d), front - 0.3 * (FINE / d), cell(Thing.Earth, depth));
    }
    while (things.length && things.at(-1)!.away >= d) things.pop()!.paint();
  }
  return out;
}
