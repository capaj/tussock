import { hash3, smoothstep } from '../core/math.ts';
import { mat } from '../data/materials.ts';
import * as B from './blocks.ts';
import { climateByte, strata } from './gen/generate.ts';
import { Biome, SEA, newColumn, type Terrain } from './gen/terrain.ts';
import { TREE_CELL, TREE_LEAF, TreeKind, newSite, treeShape, treeSite } from './gen/trees.ts';
import type { Village } from './gen/villages.ts';
import { BIT, DIRS, TAN, packFace, type QuadMesh } from './mesher.ts';
import { skin, skyline, type Light, type Skyline } from './skyline.ts';

export const LOD_CELLS = 32;
export interface LodResult { solid: QuadMesh; fluid: QuadMesh; yMin: number; yMax: number }

/** Tree crowns reach across tile borders, so x and z are stored one whole tile (32 cells) to the positive side. */
const LOD_BIAS = LOD_CELLS * 128;
const M = LOD_CELLS + 4; // two cells of border for slopes and horizon shading
const DIRT = mat('dirt');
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

/** One axis aligned rectangle. lo/hi are the light at the bottom and top edge (or uniform for level faces). `glow` as for models: 3 = the glass of a lamp, 4 = a window behind which somebody lives. */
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

/** Builds distant terrain straight from the height function. Tile origin and cell size in blocks. */
export function meshLod(t: Terrain, X0: number, Z0: number, size: number): LodResult {
  const c = newColumn(), n = t.detail, k = 128 / size;
  const H = new Float32Array(M * M), bio = new Uint8Array(M * M), temp = new Float32Array(M * M), moist = new Float32Array(M * M), forest = new Float32Array(M * M);
  nq = 0;
  let yMax = SEA, yMin = 255;
  for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) {
    const i = z * M + x;
    t.sample(X0 + (x - 1.5) * size, Z0 + (z - 1.5) * size, c);
    H[i] = Math.ceil(c.h); bio[i] = c.biome; temp[i] = c.temp; moist[i] = c.moist; forest[i] = c.forest;
  }
  const horizon = (i: number) => {
    // how much of the sky the surrounding columns hide, from two rings of neighbours
    const h = H[i]!;
    let o = 0;
    for (const [dx, dz] of RING) { const e = (H[i + dz * M + dx]! - h) / (size * Math.hypot(dx, dz)); if (e > 0) o += e / (1 + e); }
    return 1 - (o / RING.length) * 0.85;
  };
  const water: number[] = [], pools: number[][] = [], reach = size * LOD_CELLS, towns = t.villages.within(X0, Z0, X0 + reach - 1, Z0 + reach - 1).map((v) => [v, skyline(v, (x, z, out) => t.sample(x, z, out))] as const);
  for (let z = 0; z < LOD_CELLS; z++) for (let x = 0; x < LOD_CELLS; x++) {
    const i = (z + 2) * M + x + 2, wx = X0 + (x + 0.5) * size, wz = Z0 + (z + 0.5) * size, biome = bio[i]!;
    let h = H[i]!;
    const slope = Math.max(Math.abs(H[i + 1]! - H[i - 1]!), Math.abs(H[i + M]! - H[i - M]!)) / (2 * size);
    const dither = (hash3(wx, 3, wz, t.seed) & 255) / 255, patch = n.n2(wx / 17 + 31, wz / 17), snowAt = t.snowline(wx, wz, temp[i]!);
    const canyon = biome === Biome.Canyon, fold = canyon ? Math.round(4 * n.n2(wx / 120, wz / 120)) : 0;
    let top: number, soil = DIRT, fringe = 0;
    if (h < SEA) { water.push(x, z); top = B.SAND; soil = mat('sand'); }
    else if (canyon) { top = slope < 1.3 ? (patch > 0.12 ? B.TURF : B.REDSAND) : B.REDROCK; soil = -1; }
    else if (biome === Biome.Dunes || biome === Biome.Beach || biome === Biome.Ocean) { top = temp[i]! < -0.2 && biome !== Biome.Dunes ? B.GRAVEL : B.SAND; soil = mat('sand'); }
    else if (h > snowAt) { top = slope > 2 + dither ? B.STONE : B.SNOW; soil = top === B.SNOW ? mat('snow') : mat('stone'); }
    else if (slope > 1.3 + dither * 0.5) { top = patch > 0.3 ? B.MOSS : B.STONE; soil = mat('stone'); }
    else if (h > snowAt - 30) { top = patch > 0.1 ? B.TURF : B.STONE; soil = mat('stone'); }
    else { top = biome === Biome.Snowfield ? B.SNOWTURF : biome === Biome.Taiga && patch > -0.05 ? B.LITTER : B.TURF; fringe = top === B.TURF ? 1 : top === B.SNOWTURF ? 2 : 3; }
    let clim = climateByte(temp[i]!, moist[i]!), layer = B.FACE_TEX[top * 6 + 2]!;
    warm = 0;
    let laid = 0;
    for (const [v, line] of towns) laid ||= trodden(v, line, X0 + x * size, Z0 + z * size, size);
    if (laid) { top = laid; layer = laid === B.WHEAT ? RIPE : laid === B.BERRYBUSH ? B.FACE_TEX[B.OAK_LEAVES * 6]! : B.FACE_TEX[laid * 6 + 2]!; soil = DIRT; fringe = 0; if (laid === B.WATER) { h--; layer = DIRT; pools.push([x * size, z * size, (x + 1) * size, (z + 1) * size, h + 0.89]); } }
    const sky = horizon(i);
    // the coarsest rings are too far for single trees; the forest becomes a rougher, darker canopy surface
    if (size >= 16 && forest[i]! > 0.3 && top !== B.SAND && (hash3(x, 1, z, X0 ^ Z0) & 255) / 255 < forest[i]!) {
      const kind = biome === Biome.Taiga || biome === Biome.Snowfield ? TreeKind.Pine : biome === Biome.Blossom ? TreeKind.Blossom : biome === Biome.Maple ? TreeKind.Maple : TreeKind.Oak;
      h += 6 + (hash3(x, 2, z, X0) & 3); layer = B.FACE_TEX[TREE_LEAF[kind]! * 6]!; soil = layer; fringe = 0; clim = 128;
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
  if (size < 16) plantTrees(t, X0, Z0, size, k, (y) => { if (y > yMax) yMax = y; });
  for (const [v, line] of towns) buildHouses(v, line, X0, Z0, size, k, pools, (y) => { if (y > yMax) yMax = y; });
  const solid = cut();

  // water: merge cells into runs along x
  nq = 0;
  for (let i = 0; i < water.length;) {
    const x = water[i]!, z = water[i + 1]!;
    let e = i + 2;
    while (e < water.length && water[e + 1] === z && water[e] === x + (e - i) / 2) e += 2;
    rect(2, x * size, SEA - 1 + 14.2 / 16, z * size, (x + (e - i) / 2) * size, SEA - 1 + 14.2 / 16, (z + 1) * size, 0, 1, 1, 128, 7 | (7 << 4), k);
    i = e;
  }
  for (const [x0, z0, x1, z1, y] of pools) rect(2, x0!, y!, z0!, x1!, y!, z1!, 0, 1, 1, 128, 7 | (7 << 4), k);
  return { solid, fluid: cut(), yMin: Math.max(0, yMin - 2), yMax: yMax + 2 };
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
    const trunk = (h: number) => { const l = B.FACE_TEX[[B.OAK_LOG, B.BIRCH_LOG, B.PINE_LOG, B.BLOSSOM_LOG, B.OAK_LOG, B.OAK_LOG][site.kind]! * 6]!; for (const d of [0, 1, 4, 5]) rect(d, d === 0 ? x + 1 : x, y, d === 4 ? z + 1 : z, d === 1 ? x : x + 1, y + h, d === 5 ? z : z + 1, l, 0.25, 0.3, 128, 0, k); };
    if (site.kind === TreeKind.Pine) {
      const h = s.trunk, R = s.blobs[0]!.rx;
      if (size <= 4) { trunk(h * 0.3); canopy(0, h * 0.36, 0, R * 0.85, h * 0.14, R * 0.85, 0.85); canopy(0, h * 0.62, 0, R * 0.56, h * 0.14, R * 0.56, 0.95); canopy(0, h * 0.9, 0, R * 0.27, h * 0.17, R * 0.27, 1); }
      else { canopy(0, h * 0.42, 0, R * 0.75, h * 0.22, R * 0.75, 0.85); canopy(0, h * 0.82, 0, R * 0.36, h * 0.2, R * 0.36, 1); }
      continue;
    }
    if (size <= 4 && s.trunk) trunk(s.trunk);
    const count = size === 2 ? s.blobs.length : size === 4 ? Math.min(2, s.blobs.length) : 1;
    for (let b = 0; b < count; b++) { const q = s.blobs[b]!, f = size >= 8 ? 1.05 : 0.86; canopy(q.x, q.y, q.z, q.rx * f, q.ry * f, q.rz * f, b ? 0.85 : 1); }
  }
}

const RIPE = mat('thatch');
const laid = new Uint8Array(256);
/** What people have done to a piece of ground: whatever there is most of, if it is worth mentioning at all. Also sees to the light that falls on it. */
function trodden(v: Village, l: Skyline, X: number, Z: number, size: number): number {
  if (X + size <= v.x0 || Z + size <= v.z0 || X >= v.x1 || Z >= v.z1) return 0;
  let best = 0, n = 0, light = 0;
  for (let z = Math.max(Z, v.z0); z < Math.min(Z + size, v.z1); z++) for (let x = Math.max(X, v.x0); x < Math.min(X + size, v.x1); x++) {
    const i = (z - v.z0) * l.wide + x - v.x0, g = l.ground[i]!;
    light += l.glim[i]! * l.glim[i]!;
    if (g) { n++; if (++laid[g]! > laid[best]! || !best) best = g; }
  }
  warm = Math.sqrt(light / (size * size)) * 17;
  if (!n) return 0;
  for (let z = Math.max(Z, v.z0); z < Math.min(Z + size, v.z1); z++) for (let x = Math.max(X, v.x0); x < Math.min(X + size, v.x1); x++) laid[l.ground[(z - v.z0) * l.wide + x - v.x0]!] = 0;
  return n * 4 >= size * size ? best : 0;
}

/** Houses, and lamps. Every tile draws what lies inside its own borders: the next one may show the other half of a house with every nail in it. */
function buildHouses(v: Village, line: Skyline, X0: number, Z0: number, size: number, k: number, pools: number[][], grow: (y: number) => void) {
  const X1 = X0 + size * LOD_CELLS, Z1 = Z0 + size * LOD_CELLS, mine = (x: number, z: number) => x >= X0 && z >= Z0 && x < X1 && z < Z1;
  const wall = (d: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, layer: number, lo: number, hi: number, tint: number, glow = 0) => {
    // a wall belongs to the tile in which the house stands that is behind it
    if (d < 2) { const x = x0 + (d ? 0.25 : -0.25); if (x < X0 || x >= X1) return; } else { x0 = Math.max(x0, X0); x1 = Math.min(x1, X1); if (x0 >= x1) return; }
    if (d > 3) { const z = z0 + (d === 5 ? 0.25 : -0.25); if (z < Z0 || z >= Z1) return; } else { z0 = Math.max(z0, Z0); z1 = Math.min(z1, Z1); if (z0 >= z1) return; }
    rect(d, x0 - X0, y0, z0 - Z0, x1 - X0, y1, z1 - Z0, layer, lo, hi, 128, tint, k, 0, glow);
  };
  const block = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, top: number, glow = 0) => {
    grow(y1);
    wall(2, x0, y1, z0, x1, y1, z1, top, 1, 1, 0, glow);
    for (const d of [0, 1, 4, 5]) wall(d, d === 0 ? x1 : x0, y0, d === 4 ? z1 : z0, d === 1 ? x0 : x1, y1, d === 5 ? z0 : z1, side, 0.3, 0.5, 0, glow);
  };
  const glass = B.FACE_TEX[B.LANTERN * 6]!, post = B.FACE_TEX[B.PINE_PLANKS * 6]!, far = size < 8 ? 0.2 + size * 0.02 : size * 0.055; // a light is seen from further away than whatever it hangs on
  const lit = (l: Light) => { if (mine(l.x, l.z)) { block(l.x - far, l.y - far, l.z - far, l.x + far, l.y + far, l.z + far, glass, glass, 3); } };
  if (size > 4) { for (const h of line.hulls) block(h.x0, h.y0, h.z0, h.x1, h.y1, h.z1, h.wall, h.roof); }
  else for (const p of v.plots) {
    const w = p.f & 1 ? p.d : p.w, d = p.f & 1 ? p.w : p.d;
    if (p.x - 7 >= X1 || p.z - 7 >= Z1 || p.x + w + 7 <= X0 || p.z + d + 7 <= Z0) continue;
    const s = skin(v, p, size === 2), near = [...s.lights, ...line.lights.filter((l) => l.x > p.x - 16 && l.z > p.z - 16 && l.x < p.x + w + 16 && l.z < p.z + d + 16)];
    const bright = (x: number, y: number, z: number) => { let n = 0; for (const l of near) n = Math.max(n, l.level + 0.5 - Math.abs(l.x - X0 - x) - Math.abs(l.y - y) - Math.abs(l.z - Z0 - z)); return n > 0 ? Math.min(255, n * 17) : 0; };
    for (const f of s.faces) {
      const foot = (y: number) => f.sky * (0.55 + 0.45 * smoothstep(-1, 5, y - p.y));
      if (f.d === 2) grow(f.y1);
      if (f.pane) warm = v.lost ? 0 : 255; else heat = bright;
      wall(f.d, f.x0, f.y0, f.z0, f.x1, f.y1, f.z1, f.layer, f.d === 2 ? f.sky : foot(f.y0), f.d === 2 ? f.sky : foot(f.y1), f.tint, f.pane ? 4 : 0);
      warm = 0; heat = null;
    }
    for (const [x0, z0, x1, z1, y] of s.pools) { const a = Math.max(x0, X0), b = Math.max(z0, Z0), c = Math.min(x1, X1), e = Math.min(z1, Z1); if (a < c && b < e) pools.push([a - X0, b - Z0, c - X0, e - Z0, y]); }
    for (const l of s.lights) if (!line.lights.some((q) => q.x === l.x && q.y === l.y && q.z === l.z)) lit(l);
  }
  for (const l of line.lights) lit(l);
  if (size === 2) for (const { x, y, z } of line.posts) block(x + 0.34, y, z + 0.34, x + 0.66, y + 2, z + 0.66, post, post);
}
