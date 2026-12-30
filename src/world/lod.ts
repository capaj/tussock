import { hash3, smoothstep } from '../core/math.ts';
import { mat } from '../data/materials.ts';
import * as B from './blocks.ts';
import { island } from './gen/end.ts';
import { climateByte, strata } from './gen/generate.ts';
import { LIVED, surface, tended } from './gen/ground.ts';
import { HELIX_FOOTPRINTS } from './gen/helix/layout.ts';
import { BASE, HEIGHT, directions } from './gen/pyramids.ts';
import { ruinsIn, type Ruin } from './gen/ruins.ts';
import type { Settlement } from './gen/villages.ts';
import { outline } from './gen/spires.ts';
import { Biome, FLAT_Y, SEA, newColumn, type Terrain } from './gen/terrain.ts';
import { TREE_CELL, TREE_LEAF, TREE_LOG, TreeKind, canopyHeight, canopyKind, newSite, treeShape, treeSite } from './gen/trees.ts';
import { BIT, DIRS, TAN, packFace, type QuadMesh } from './mesher.ts';
import { END, NETHER, pillars, realmOf } from './realms.ts';
import { skin, skyline, type Light, type Skyline } from './skyline.ts';

export const LOD_CELLS = 32;
export interface LodResult { solid: QuadMesh; fluid: QuadMesh; yMin: number; yMax: number }

/** Tree crowns reach across tile borders, so x and z are stored one whole tile (32 cells) to the positive side. */
const LOD_BIAS = LOD_CELLS * 128;
const M = LOD_CELLS + 4; // two cells of border for slopes and horizon shading
const DIRT = mat('dirt'), PURPUR = mat('purpur');
let cap = 16384;
let pos = new Uint16Array(cap * 16), face = new Uint32Array(cap * 4), light = new Uint8Array(cap * 16), extra = new Uint8Array(cap * 16), nq = 0;

function reserve() {
  if (nq < cap) return;
  cap *= 2;
  const p = new Uint16Array(cap * 16), f = new Uint32Array(cap * 4), l = new Uint8Array(cap * 16), e = new Uint8Array(cap * 16);
  p.set(pos); f.set(face); l.set(light); e.set(extra);
  pos = p; face = f; light = l; extra = e;
}
const cut = (): QuadMesh => ({ pos: pos.slice(0, nq * 16), face: face.slice(0, nq * 4), light: light.slice(0, nq * 16), extra: extra.slice(0, nq * 16), quads: nq });
const u8 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);

/** Warm light on what is drawn next (0..255), or how much of it there is at a place. */
let warm = 0, heat: ((x: number, y: number, z: number) => number) | null = null;
/** What glows of a village: the glass of a lamp as in models, and a window behind which somebody lives. */
const GLASS = 3, HOME = 34;

/** One axis aligned rectangle. lo/hi are the light at the bottom and top edge (or uniform for level faces). `glow` as in models. */
function rect(d: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, layer: number, lo: number, hi: number, clim: number, tint: number, k: number, fringe = 0, glow = 0) {
  reserve();
  const n = DIRS[d]!, t = TAN[d]!, b = BIT[d]!, q = nq++;
  const f = packFace(layer, 0, 0, 16, 16, d, fringe);
  for (let i = 0; i < 4; i++) {
    const u = i === 1 || i === 2, w = i > 1;
    const px = n[0] ? (n[0] > 0 ? x1 : x0) : (t[0] ? (t[0] > 0 ? u : !u) : (b[0] > 0 ? w : !w)) ? x1 : x0;
    const py = n[1] ? (n[1] > 0 ? y1 : y0) : w ? y1 : y0;
    const pz = n[2] ? (n[2] > 0 ? z1 : z0) : (t[2] ? (t[2] > 0 ? u : !u) : (b[2] > 0 ? w : !w)) ? z1 : z0;
    const o = (q * 4 + i) * 4, s = n[1] ? hi : w ? hi : lo;
    pos[o] = px * k + LOD_BIAS; pos[o + 1] = Math.max(0, py * k); pos[o + 2] = pz * k + LOD_BIAS; pos[o + 3] = glow ? (u ? 16 : 0) | ((w ? 16 : 0) << 5) | (glow << 10) : 31 | (31 << 5); // 31 marks "no edge bevel"
    face[q * 4 + i] = f;
    const g = Math.sqrt(1.6 * (1.05 - s) * 0.16);
    light[o] = u8(s); light[o + 1] = u8(g * 0.95); light[o + 2] = u8(g); light[o + 3] = u8(g * 0.7);
    extra[o] = heat ? heat(px, py, pz) : warm; extra[o + 1] = 0; extra[o + 2] = tint; extra[o + 3] = clim;
  }
}

/**
 * A box of a building, in the coordinates of a tile that may hold only part of it. Everything of it is drawn once, however many tiles it is spread over: roofs are cut at the border, and a wall belongs to the tile the house behind it lies in.
 * Returns whether there was anything to draw. `under`: how light it is below, for what hangs in the air.
 */
function crate(span: number, k: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, top: number, side: number, lo: number, hi: number, under?: number): boolean {
  const a = Math.max(0, x0), b = Math.max(0, z0), c = Math.min(span, x1), e = Math.min(span, z1);
  if (a >= c || b >= e) return false;
  rect(2, a, y1, b, c, y1, e, top, 1, 1, 128, 0, k);
  if (under !== undefined) rect(3, a, y0, b, c, y0, e, side, under, under, 128, 0, k);
  if (x1 <= span) rect(0, x1, y0, b, x1, y1, e, side, lo, hi, 128, 0, k);
  if (x0 >= 0) rect(1, x0, y0, b, x0, y1, e, side, lo, hi, 128, 0, k);
  if (z1 <= span) rect(4, a, y0, z1, c, y1, z1, side, lo, hi, 128, 0, k);
  if (z0 >= 0) rect(5, a, y0, z0, c, y1, z0, side, lo, hi, 128, 0, k);
  return true;
}

/** The islands of the End from afar. Nothing is under them, so they have an underside too. */
function isles(t: Terrain, X0: number, Z0: number, size: number): LodResult {
  const k = 128 / size, W = LOD_CELLS + 2, top = new Float32Array(W * W), low = new Float32Array(W * W), stone = B.FACE_TEX[B.END_STONE * 6]!, glass = B.FACE_TEX[B.OBSIDIAN * 6]!;
  let yMin = 255, yMax = 0;
  nq = 0;
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) { const q = island(t, X0 + (x - 0.5) * size, Z0 + (z - 0.5) * size); if (q.top > q.bottom) { top[z * W + x] = q.top; low[z * W + x] = q.bottom; } }
  for (let z = 0; z < LOD_CELLS; z++) for (let x = 0; x < LOD_CELLS; x++) {
    const i = (z + 1) * W + x + 1, h = top[i]!, l = low[i]!;
    if (!h) continue;
    yMin = Math.min(yMin, l); yMax = Math.max(yMax, h);
    const x0 = x * size, x1 = x0 + size, z0 = z * size, z1 = z0 + size;
    rect(2, x0, h, z0, x1, h, z1, stone, 1, 1, 128, 0, k);
    rect(3, x0, l, z0, x1, l, z1, stone, 0.25, 0.25, 128, 0, k);
    for (const d of [0, 1, 4, 5]) {
      const n = DIRS[d]!, ni = i + n[2] * W + n[0], nh = top[ni]!, nl = low[ni]!, X = d === 0 ? x1 : x0, X2 = d === 1 ? x0 : x1, Z = d === 4 ? z1 : z0, Z2 = d === 5 ? z0 : z1;
      const wall = (a: number, b: number) => { if (b > a) rect(d, X, a, Z, X2, b, Z2, stone, 0.3, 0.75, 128, 0, k); };
      if (!nh) wall(l, h); else { wall(Math.max(l, nh), h); wall(l, Math.min(h, nl)); }
    }
  }
  const span = size * LOD_CELLS;
  for (const p of pillars(t.seed)) {
    const x = p.x - X0 + 0.5, z = p.z - Z0 + 0.5, r = p.r + 0.3;
    if (crate(span, k, x - r, 50, z - r, x + r, p.top, z + r, glass, glass, 0.7, 0.9)) { yMin = Math.min(yMin, 50); yMax = Math.max(yMax, p.top); }
  }
  for (const q of ruinsIn(t, X0, Z0, X0 + span, Z0 + span, 'spire')) for (const [x0, y0, z0, x1, y1, z1] of outline(q)) if (crate(span, k, x0 - X0, y0, z0 - Z0, x1 - X0, y1, z1 - Z0, PURPUR, PURPUR, 0.7, 0.9, 0.4)) { yMin = Math.min(yMin, y0); yMax = Math.max(yMax, y1); }
  const solid = cut();
  nq = 0;
  return { solid, fluid: cut(), yMin: Math.max(0, Math.min(yMin, yMax) - 2), yMax: yMax + 2 };
}

/** Builds distant terrain straight from the height function. Tile origin and cell size in blocks. */
export function meshLod(t: Terrain, X0: number, Z0: number, size: number): LodResult {
  const realm = realmOf(X0);
  if (realm === END) return isles(t, X0, Z0, size);
  if (realm === NETHER) { nq = 0; return { solid: cut(), fluid: cut(), yMin: 0, yMax: 2 }; } // there one never sees that far
  if (t.flat) {
    const k = 128 / size, span = size * LOD_CELLS, clim = climateByte(0, 0.1), layer = B.FACE_TEX[B.TURF * 6 + 2]!;
    nq = 0;
    rect(2, 0, FLAT_Y, 0, span, FLAT_Y, span, layer, 1, 1, clim, 0, k);
    const solid = cut();
    nq = 0;
    return { solid, fluid: cut(), yMin: 0, yMax: FLAT_Y + 2 };
  }
  const c = newColumn(), n = t.detail, k = 128 / size;
  const H = new Float32Array(M * M), bio = new Uint8Array(M * M), temp = new Float32Array(M * M), moist = new Float32Array(M * M), forest = new Float32Array(M * M), bare = new Float32Array(M * M);
  nq = 0;
  let yMax = SEA, yMin = 255;
  for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) {
    const i = z * M + x;
    t.sample(X0 + (x - 1.5) * size, Z0 + (z - 1.5) * size, c);
    H[i] = Math.ceil(c.h); bio[i] = c.biome; temp[i] = c.temp; moist[i] = c.moist; forest[i] = c.forest; bare[i] = c.bare;
  }
  const horizon = (i: number) => {
    // how much of the sky the surrounding columns hide, from two rings of neighbours
    const h = H[i]!;
    let o = 0;
    for (const [dx, dz] of RING) { const e = (H[i + dz * M + dx]! - h) / (size * Math.hypot(dx, dz)); if (e > 0) o += e / (1 + e); }
    return 1 - (o / RING.length) * 0.85;
  };
  const water: number[] = [], pools: number[][] = [], reach = size * LOD_CELLS, towns = size > 16 ? [] : ruinsIn(t, X0, Z0, X0 + reach - 1, Z0 + reach - 1, 'village').map((q) => [q, skyline(q)] as const);
  for (let z = 0; z < LOD_CELLS; z++) for (let x = 0; x < LOD_CELLS; x++) {
    const i = (z + 2) * M + x + 2, wx = X0 + (x + 0.5) * size, wz = Z0 + (z + 0.5) * size, biome = bio[i]!;
    let h = H[i]!;
    const slope = Math.max(Math.abs(H[i + 1]! - H[i - 1]!), Math.abs(H[i + M]! - H[i - M]!)) / (2 * size) * bare[i]!;
    const dither = (hash3(wx, 3, wz, t.seed) & 255) / 255, patch = n.n2(wx / 17 + 31, wz / 17), snowAt = t.snowline(wx, wz, temp[i]!);
    const canyon = biome === Biome.Canyon, fold = canyon ? Math.round(4 * n.n2(wx / 120, wz / 120)) : 0;
    let top: number, soil = DIRT, fringe = 0;
    if (h < SEA) { water.push(x, z); top = B.SAND; soil = mat('sand'); }
    else if (biome > Biome.End) {
      top = surface(biome, patch, dither, slope, h - 1 > snowAt); if (bare[i]! < LIVED) top = tended(top, biome);
      fringe = top === B.TURF ? 1 : top === B.SNOWTURF ? 2 : top === B.LITTER ? 3 : 0;
      if (!fringe) soil = B.FACE_TEX[top * 6]!;
    }
    else if (canyon) { top = slope < 1.3 ? (patch > 0.12 ? B.TURF : B.REDSAND) : B.REDROCK; soil = -1; }
    else if (biome === Biome.Dunes || biome === Biome.Beach || biome === Biome.Ocean) { top = temp[i]! < -0.2 && biome !== Biome.Dunes ? B.GRAVEL : B.SAND; soil = mat('sand'); }
    else if (h > snowAt) { top = slope > 2 + dither ? B.STONE : B.SNOW; soil = top === B.SNOW ? mat('snow') : mat('stone'); }
    else if (slope > 1.3 + dither * 0.5) { top = patch > 0.3 ? B.MOSS : B.STONE; soil = mat('stone'); }
    else if (h > snowAt - 30 && bare[i]! >= LIVED) { top = patch > 0.1 ? B.TURF : B.STONE; soil = mat('stone'); }
    else { top = biome === Biome.Snowfield ? B.SNOWTURF : biome === Biome.Taiga && patch > -0.05 ? B.LITTER : B.TURF; fringe = top === B.TURF ? 1 : top === B.SNOWTURF ? 2 : 3; }
    let clim = climateByte(temp[i]!, moist[i]!, biome), layer = B.FACE_TEX[top * 6 + 2]!, laid = 0;
    warm = 0;
    for (const [, line] of towns) { const g = trodden(line, X0 + x * size, Z0 + z * size, size); laid ||= g; }
    if (laid) { layer = laid === B.WHEAT ? RIPE : B.FACE_TEX[laid * 6 + (B.TREE_TRUNKS.has(laid) ? 0 : 2)]!; fringe = 0; if (laid === B.WATER) { h--; layer = DIRT; pools.push([x * size, z * size, (x + 1) * size, (z + 1) * size, h + 0.89]); } }
    const sky = horizon(i);
    // the coarsest rings are too far for single trees; the forest becomes a rougher, darker canopy surface
    if (size >= 16 && forest[i]! > 0.3 && h > SEA && (hash3(x, 1, z, X0 ^ Z0) & 255) / 255 < forest[i]!) {
      const kind = canopyKind(biome), height = canopyHeight(kind);
      if (height) {
        h += height + (hash3(x, 2, z, X0) & 3); layer = B.FACE_TEX[TREE_LEAF[kind]! * 6]!; soil = layer; fringe = 0; clim = 128;
      }
    }
    if (h > yMax) yMax = h;
    if (h < yMin) yMin = h;
    rect(2, x * size, h, z * size, (x + 1) * size, h, (z + 1) * size, layer, sky, sky, clim, 0, k);
    if (size > 4) warm = 0; // lamps do not light up whole cliffs
    for (let q = 0; q < 4; q++) {
      const d = q < 2 ? q : q + 2, dn = DIRS[d]!, ni = i + dn[2] * M + dn[0];
      const edge = (d === 0 && x === LOD_CELLS - 1) || (d === 1 && x === 0) || (d === 4 && z === LOD_CELLS - 1) || (d === 5 && z === 0);
      let nh = H[ni]!;
      if (edge) nh -= size * 1.5 + 4; // skirt that hides seams between detail levels
      if (nh >= h) continue;
      if (nh < yMin) yMin = Math.max(0, nh);
      const x0 = (d === 0 ? x + 1 : x) * size, x1 = (d === 1 ? x : x + 1) * size, z0 = (d === 4 ? z + 1 : z) * size, z1 = (d === 5 ? z : z + 1) * size;
      let y = h;
      const wall = (to: number, lay: number, fr = 0) => {
        if (to >= y) return;
        const f = (yy: number) => 0.5 * sky * (0.35 + 0.65 * smoothstep(-2, 10, yy - H[ni]!));
        rect(d, x0, to, z0, x1, y, z1, lay, f(to), f(y), clim, 0, k, fr);
        y = to;
      };
      if (soil === -1) {
        let g = 0;
        while (y > nh && g++ < 40) { const s = strata(y - 1, fold); let e = y - 1; while (e > nh && strata(e - 1, fold) === s) e--; wall(e, B.FACE_TEX[s * 6]!); }
      } else {
        if (fringe) wall(Math.max(nh, h - 1), DIRT, fringe);
        if (soil !== DIRT || y - nh < 5) wall(Math.max(nh, h - (soil === DIRT ? 4 : 400)), soil);
        else wall(Math.max(nh, h - 3), DIRT);
        wall(nh, mat('stone'));
      }
    }
  }
  warm = 0;
  // Keep the stepped silhouette visible before the individual blocks load.
  const span = size * LOD_CELLS;
  if (t.helix) {
    for (const fp of HELIX_FOOTPRINTS) {
      // Clip strictly to [0, span] of each tile so LOD silhouettes never overhang neighboring real chunks and Z-fight.
      const a = Math.max(0, fp.x0 - X0), b = Math.max(0, fp.z0 - Z0);
      const c2 = Math.min(span, fp.x1 + 1 - X0), e = Math.min(span, fp.z1 + 1 - Z0);
      if (a >= c2 || b >= e) continue;
      const layer = B.faceTex(fp.block, 2), sideLayer = B.faceTex(fp.block, 0), tint = B.cubeTint(fp.block);
      rect(2, a, fp.y1, b, c2, fp.y1, e, layer, 1, 1, 128, tint, k);
      for (const d of [0, 1, 4, 5]) rect(d, d === 0 ? c2 : a, fp.y0, d === 4 ? e : b, d === 1 ? a : c2, fp.y1, d === 5 ? b : e, sideLayer, 0.65, 0.92, 128, tint, k);
      yMax = Math.max(yMax, fp.y1);
    }
  }
  if (size <= 16) for (const q of ruinsIn(t, X0, Z0, X0 + span - 1, Z0 + span - 1, 'pyramid')) {
    const x = q.x - X0, z = q.z - Z0;
    const course = (x: number, z: number, radius: number, low: number, high: number, block: number) => {
      const layer = B.FACE_TEX[block * 6]!;
      if (crate(span, k, x - radius, low, z - radius, x + radius + 1, high, z + radius + 1, layer, layer, 0.6, 0.85)) yMax = Math.max(yMax, high);
    };
    const accent = q.seed & 1 ? B.REDROCK : B.OCHRE;
    for (let h = 0; h < HEIGHT; h++) course(x, z, BASE - h, q.y + (h === 0 ? -5 : h), q.y + h + 1, h === 2 || h === 8 ? accent : B.SANDSTONE);
    const [dx, dz] = directions[q.plan as number]!;
    for (const s of [-7, 7]) course(x + 10 * dx + s * dz, z + 10 * dz - s * dx, 1, q.y - 5, q.y + 9, B.SANDSTONE);
  }
  for (const [q, line] of towns) buildHouses(q, line, X0, Z0, size, k, pools, (y) => { if (y > yMax) yMax = y; });
  if (size < 16) plantTrees(t, X0, Z0, size, k, (y) => { if (y > yMax) yMax = y; });
  const solid = cut();

  // water: merge cells into runs along x
  nq = 0;
  for (let i = 0; i < water.length;) {
    const x = water[i]!, z = water[i + 1]!;
    let e = i + 2;
    while (e < water.length && water[e + 1] === z && water[e] === x + (e - i) / 2) e += 2;
    rect(2, x * size, SEA - 1 + 14.2 / 16, z * size, (x + (e - i) / 2) * size, SEA - 1 + 14.2 / 16, (z + 1) * size, 0, 1, 1, 255, 7 | (7 << 4), k); // deep: so far away one does not look through it
    i = e;
  }
  for (const [x0, z0, x1, z1, y] of pools) rect(2, x0!, y!, z0!, x1!, y!, z1!, 0, 1, 1, 128, 7 | (7 << 4), k);
  return { solid, fluid: cut(), yMin: Math.max(0, yMin - 2), yMax: yMax + 2 };
}

const RIPE = mat('thatch');
const seen = new Uint8Array(256);
/** What people have done to a piece of ground: whatever there is most of, if it is worth mentioning at all. Also sees to the light that falls on it. */
function trodden(l: Skyline, X: number, Z: number, size: number): number {
  const x0 = Math.max(X - l.x, 0), z0 = Math.max(Z - l.z, 0), x1 = Math.min(X - l.x + size, l.wide), z1 = Math.min(Z - l.z + size, l.deep);
  if (x0 >= x1 || z0 >= z1) return 0;
  let best = 0, n = 0, light = 0;
  for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
    const i = z * l.wide + x, g = l.ground[i]!;
    light += l.glim[i]! * l.glim[i]!;
    if (g) { n++; if (++seen[g]! > seen[best]! || !best) best = g; }
  }
  warm = Math.max(warm, Math.sqrt(light / (size * size)) * 17);
  if (!n) return 0;
  for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) seen[l.ground[z * l.wide + x]!] = 0;
  return n * 4 >= size * size ? best : 0;
}

/** Houses, and lamps. Every tile draws what lies inside its own borders: the next one may show the other half of a house with every nail in it. */
function buildHouses(q: Ruin, line: Skyline, X0: number, Z0: number, size: number, k: number, pools: number[][], grow: (y: number) => void) {
  const { lost } = q.plan as Settlement, X1 = X0 + size * LOD_CELLS, Z1 = Z0 + size * LOD_CELLS, mine = (x: number, z: number) => x >= X0 && z >= Z0 && x < X1 && z < Z1;
  const wall = (d: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, layer: number, lo: number, hi: number, tint: number, glow = 0) => {
    // a wall belongs to the tile in which the house stands that is behind it
    if (d < 2) { const x = x0 + (d ? 0.25 : -0.25); if (x < X0 || x >= X1) return; } else { x0 = Math.max(x0, X0); x1 = Math.min(x1, X1); if (x0 >= x1) return; }
    if (d > 3) { const z = z0 + (d === 5 ? 0.25 : -0.25); if (z < Z0 || z >= Z1) return; } else { z0 = Math.max(z0, Z0); z1 = Math.min(z1, Z1); if (z0 >= z1) return; }
    rect(d, x0 - X0, y0, z0 - Z0, x1 - X0, y1, z1 - Z0, layer, lo, hi, 128, tint, k, 0, glow);
  };
  const block = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, top: number, glow = 0, tint = 0) => {
    grow(y1);
    wall(2, x0, y1, z0, x1, y1, z1, top, 1, 1, tint, glow);
    for (const d of [0, 1, 4, 5]) wall(d, d === 0 ? x1 : x0, y0, d === 4 ? z1 : z0, d === 1 ? x0 : x1, y1, d === 5 ? z0 : z1, side, 0.3, 0.5, side === top ? tint : 0, glow);
  };
  const glass = B.FACE_TEX[B.LANTERN * 6]!, post = B.FACE_TEX[B.PINE_PLANKS * 6]!, far = size < 8 ? 0.2 + size * 0.02 : Math.max(0.7, size * 0.055); // a light is seen from further away than whatever it hangs on
  const lit = (l: Light) => { if (mine(l.x, l.z)) block(l.x - far, l.y - far, l.z - far, l.x + far, l.y + far, l.z + far, glass, glass, GLASS); };
  if (size > 4) { for (const h of line.hulls) block(h.x0, h.y0, h.z0, h.x1, h.y1, h.z1, h.wall, h.roof, 0, h.tint); }
  else for (const p of line.parts) {
    if (p.x - 7 >= X1 || p.z - 7 >= Z1 || p.x + p.w + 7 <= X0 || p.z + p.d + 7 <= Z0) continue;
    const s = skin(p, size === 2), near = [...s.lights, ...line.lights.filter((l) => l.x > p.x - 16 && l.z > p.z - 16 && l.x < p.x + p.w + 16 && l.z < p.z + p.d + 16)];
    const bright = (x: number, y: number, z: number) => { let n = 0; for (const l of near) n = Math.max(n, l.level + 0.5 - Math.abs(l.x - X0 - x) - Math.abs(l.y - y) - Math.abs(l.z - Z0 - z)); return n > 0 ? Math.min(255, n * 17) : 0; };
    for (const f of s.faces) {
      const foot = (y: number) => f.sky * (0.55 + 0.45 * smoothstep(-1, 5, y - p.y));
      if (f.d === 2) grow(f.y1);
      if (f.pane) warm = lost ? 0 : 255; else heat = bright;
      wall(f.d, f.x0, f.y0, f.z0, f.x1, f.y1, f.z1, f.layer, f.d === 2 ? f.sky : foot(f.y0), f.d === 2 ? f.sky : foot(f.y1), f.pane ? 0 : f.tint, f.pane && !lost ? HOME : 0);
      warm = 0; heat = null;
    }
    for (const [x0, z0, x1, z1, y] of s.pools) { const a = Math.max(x0, X0), b = Math.max(z0, Z0), c = Math.min(x1, X1), e = Math.min(z1, Z1); if (a < c && b < e) pools.push([a - X0, b - Z0, c - X0, e - Z0, y]); }
    for (const l of s.lights) if (!line.lights.some((q) => q.x === l.x && q.y === l.y && q.z === l.z)) lit(l);
  }
  for (const l of line.lights) lit(l);
  if (size === 2) { warm = 200; for (const { x, y, z } of line.posts) block(x + 0.34, y, z + 0.34, x + 0.66, y + 2, z + 0.66, post, post); warm = 0; }
}

const RING = [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;

const site = newSite();
function plantTrees(t: Terrain, X0: number, Z0: number, size: number, k: number, grow: (y: number) => void) {
  const span = size * LOD_CELLS, i0 = Math.floor(X0 / TREE_CELL), i1 = Math.floor((X0 + span - 1) / TREE_CELL), j0 = Math.floor(Z0 / TREE_CELL), j1 = Math.floor((Z0 + span - 1) / TREE_CELL);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (!treeSite(t, i, j, site).ok) continue;
    const x = site.x - X0, z = site.z - Z0, y = site.y;
    if (x < 0 || z < 0 || x >= span || z >= span || y <= SEA) continue;
    if (site.kind === TreeKind.Bush && size > 2) continue;
    if (size >= 8 && (site.seed & 3) === 0) continue;
    const s = treeShape(site.kind, site.seed, site.big), leaf = B.FACE_TEX[TREE_LEAF[site.kind]! * 6]!;
    const canopy = (bx: number, by: number, bz: number, rx: number, ry: number, rz: number, shade: number) => {
      const x0 = x + bx - rx + 0.5, x1 = x + bx + rx + 0.5, z0 = z + bz - rz + 0.5, z1 = z + bz + rz + 0.5, y0 = y + by - ry, y1 = y + by + ry;
      grow(y1);
      rect(2, x0, y1, z0, x1, y1, z1, leaf, shade, shade, 128, 0, k);
      for (const d of [0, 1, 4, 5]) rect(d, d === 0 ? x1 : x0, y0, d === 4 ? z1 : z0, d === 1 ? x0 : x1, y1, d === 5 ? z0 : z1, leaf, 0.22 * shade, 0.62 * shade, 128, 0, k);
    };
    const trunk = (h: number) => { const l = B.FACE_TEX[TREE_LOG[site.kind]! * 6]!; for (const d of [0, 1, 4, 5]) rect(d, d === 0 ? x + 1 : x, y, d === 4 ? z + 1 : z, d === 1 ? x : x + 1, y + h, d === 5 ? z : z + 1, l, 0.25, 0.3, 128, 0, k); };
    if (site.kind === TreeKind.Snag) { trunk(s.trunk); grow(y + s.trunk); continue; }
    if (site.kind === TreeKind.Redwood) {
      const h = s.trunk;
      trunk(h * 0.6);
      canopy(0, h * 0.62, 0, 4.5, h * 0.17, 4.5, 0.87);
      canopy(0, h * 0.87, 0, 2.8, h * 0.19, 2.8, 1);
      continue;
    }
    if (site.kind === TreeKind.Pine || site.kind === TreeKind.Fir) {
      const h = s.trunk, R = s.blobs[0]!.rx;
      if (size <= 4) { trunk(h * 0.3); canopy(0, h * 0.36, 0, R * 0.85, h * 0.14, R * 0.85, 0.85); canopy(0, h * 0.62, 0, R * 0.56, h * 0.14, R * 0.56, 0.95); canopy(0, h * 0.9, 0, R * 0.27, h * 0.17, R * 0.27, 1); }
      else { canopy(0, h * 0.42, 0, R * 0.75, h * 0.22, R * 0.75, 0.85); canopy(0, h * 0.82, 0, R * 0.36, h * 0.2, R * 0.36, 1); }
      continue;
    }
    if ((size <= 4 || site.kind === TreeKind.Kapok || site.kind === TreeKind.Palm) && s.trunk) trunk(s.trunk);
    const count = size === 2 ? s.blobs.length : size === 4 ? Math.min(2, s.blobs.length) : 1;
    for (let b = 0; b < count; b++) { const q = s.blobs[b]!, f = size >= 8 ? 1.05 : 0.86; canopy(q.x, q.y, q.z, q.rx * f, q.ry * f, q.rz * f, b ? 0.85 : 1); }
  }
}
