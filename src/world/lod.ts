import { hash3, smoothstep } from '../core/math.ts';
import { mat } from '../data/materials.ts';
import * as B from './blocks.ts';
import { island } from './gen/end.ts';
import { climateByte, strata } from './gen/generate.ts';
import { surface } from './gen/ground.ts';
import { HELIX_FOOTPRINTS } from './gen/helix/layout.ts';
import { BASE, HEIGHT, directions } from './gen/pyramids.ts';
import { ruinsIn } from './gen/ruins.ts';
import { afar } from './gen/villages.ts';
import { outline } from './gen/spires.ts';
import { Biome, FLAT_Y, SEA, newColumn, type Terrain } from './gen/terrain.ts';
import { TREE_CELL, TREE_LEAF, TREE_LOG, TreeKind, canopyHeight, canopyKind, newSite, treeShape, treeSite } from './gen/trees.ts';
import { BIT, DIRS, TAN, packFace, type QuadMesh } from './mesher.ts';
import { END, NETHER, pillars, realmOf } from './realms.ts';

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

/** One axis aligned rectangle. lo/hi are the light at the bottom and top edge (or uniform for level faces). */
function rect(d: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, layer: number, lo: number, hi: number, clim: number, tint: number, k: number, fringe = 0) {
  reserve();
  const n = DIRS[d]!, t = TAN[d]!, b = BIT[d]!, q = nq++;
  const f = packFace(layer, 0, 0, 16, 16, d, fringe);
  for (let i = 0; i < 4; i++) {
    const u = i === 1 || i === 2, w = i > 1;
    const px = n[0] ? (n[0] > 0 ? x1 : x0) : (t[0] ? (t[0] > 0 ? u : !u) : (b[0] > 0 ? w : !w)) ? x1 : x0;
    const py = n[1] ? (n[1] > 0 ? y1 : y0) : w ? y1 : y0;
    const pz = n[2] ? (n[2] > 0 ? z1 : z0) : (t[2] ? (t[2] > 0 ? u : !u) : (b[2] > 0 ? w : !w)) ? z1 : z0;
    const o = (q * 4 + i) * 4, s = n[1] ? hi : w ? hi : lo;
    pos[o] = px * k + LOD_BIAS; pos[o + 1] = Math.max(0, py * k); pos[o + 2] = pz * k + LOD_BIAS; pos[o + 3] = 31 | (31 << 5); // 31 marks "no edge bevel"
    face[q * 4 + i] = f;
    const g = Math.sqrt(1.6 * (1.05 - s) * 0.16);
    light[o] = u8(s); light[o + 1] = u8(g * 0.95); light[o + 2] = u8(g); light[o + 3] = u8(g * 0.7);
    extra[o] = 0; extra[o + 1] = 0; extra[o + 2] = tint; extra[o + 3] = clim;
  }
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
    const x = p.x - X0, z = p.z - Z0, r = p.r + 0.3;
    if (x < 0 || z < 0 || x >= span || z >= span) continue;
    const x0 = Math.max(0, x + 0.5 - r), x1 = x + 0.5 + r, z0 = Math.max(0, z + 0.5 - r), z1 = z + 0.5 + r;
    rect(2, x0, p.top, z0, x1, p.top, z1, glass, 1, 1, 128, 0, k);
    for (const d of [0, 1, 4, 5]) rect(d, d === 0 ? x1 : x0, 50, d === 4 ? z1 : z0, d === 1 ? x0 : x1, p.top, d === 5 ? z0 : z1, glass, 0.7, 0.9, 128, 0, k);
    yMin = Math.min(yMin, 50); yMax = Math.max(yMax, p.top);
  }
  for (const q of ruinsIn(t, X0, Z0, X0 + span, Z0 + span, 'spire')) for (const [a, y0, b, c, y1, e] of outline(q)) {
    const x0 = a - X0, z0 = b - Z0, x1 = c - X0, z1 = e - Z0, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    if (x < 0 || z < 0 || x >= span || z >= span) continue; // belongs to the tile next door
    rect(2, x0, y1, z0, x1, y1, z1, PURPUR, 1, 1, 128, 0, k);
    rect(3, x0, y0, z0, x1, y0, z1, PURPUR, 0.4, 0.4, 128, 0, k);
    for (const d of [0, 1, 4, 5]) rect(d, d === 0 ? x1 : x0, y0, d === 4 ? z1 : z0, d === 1 ? x0 : x1, y1, d === 5 ? z0 : z1, PURPUR, 0.7, 0.9, 128, 0, k);
    yMin = Math.min(yMin, y0); yMax = Math.max(yMax, y1);
  }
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
  const water: number[] = [];
  for (let z = 0; z < LOD_CELLS; z++) for (let x = 0; x < LOD_CELLS; x++) {
    const i = (z + 2) * M + x + 2, wx = X0 + (x + 0.5) * size, wz = Z0 + (z + 0.5) * size, biome = bio[i]!;
    let h = H[i]!;
    const slope = Math.max(Math.abs(H[i + 1]! - H[i - 1]!), Math.abs(H[i + M]! - H[i - M]!)) / (2 * size);
    const dither = (hash3(wx, 3, wz, t.seed) & 255) / 255, patch = n.n2(wx / 17 + 31, wz / 17), snowAt = t.snowline(wx, wz, temp[i]!);
    const canyon = biome === Biome.Canyon, fold = canyon ? Math.round(4 * n.n2(wx / 120, wz / 120)) : 0;
    let top: number, soil = DIRT, fringe = 0;
    if (h < SEA) { water.push(x, z); top = B.SAND; soil = mat('sand'); }
    else if (biome > Biome.End) {
      top = surface(biome, patch, dither, slope, h - 1 > snowAt);
      fringe = top === B.TURF ? 1 : top === B.SNOWTURF ? 2 : top === B.LITTER ? 3 : 0;
      if (!fringe) soil = B.FACE_TEX[top * 6]!;
    }
    else if (canyon) { top = slope < 1.3 ? (patch > 0.12 ? B.TURF : B.REDSAND) : B.REDROCK; soil = -1; }
    else if (biome === Biome.Dunes || biome === Biome.Beach || biome === Biome.Ocean) { top = temp[i]! < -0.2 && biome !== Biome.Dunes ? B.GRAVEL : B.SAND; soil = mat('sand'); }
    else if (h > snowAt) { top = slope > 2 + dither ? B.STONE : B.SNOW; soil = top === B.SNOW ? mat('snow') : mat('stone'); }
    else if (slope > 1.3 + dither * 0.5) { top = patch > 0.3 ? B.MOSS : B.STONE; soil = mat('stone'); }
    else if (h > snowAt - 30) { top = patch > 0.1 ? B.TURF : B.STONE; soil = mat('stone'); }
    else { top = biome === Biome.Snowfield ? B.SNOWTURF : biome === Biome.Taiga && patch > -0.05 ? B.LITTER : B.TURF; fringe = top === B.TURF ? 1 : top === B.SNOWTURF ? 2 : 3; }
    let clim = climateByte(temp[i]!, moist[i]!, biome), layer = B.FACE_TEX[top * 6 + 2]!;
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
    if (x < 0 || z < 0 || x >= span || z >= span) continue;
    const course = (x: number, z: number, radius: number, low: number, high: number, block: number) => {
      const a = x - radius, b = z - radius, c = x + radius + 1, e = z + radius + 1, layer = B.FACE_TEX[block * 6]!;
      rect(2, a, high, b, c, high, e, layer, 1, 1, 128, 0, k);
      for (const d of [0, 1, 4, 5]) rect(d, d === 0 ? c : a, low, d === 4 ? e : b, d === 1 ? a : c, high, d === 5 ? b : e, layer, 0.6, 0.85, 128, 0, k);
    };
    const accent = q.seed & 1 ? B.REDROCK : B.OCHRE;
    for (let h = 0; h < HEIGHT; h++) course(x, z, BASE - h, q.y + (h === 0 ? -5 : h), q.y + h + 1, h === 2 || h === 8 ? accent : B.SANDSTONE);
    const [dx, dz] = directions[q.plan as number]!;
    for (const s of [-7, 7]) course(x + 10 * dx + s * dz, z + 10 * dz - s * dx, 1, q.y - 5, q.y + 9, B.SANDSTONE);
    yMax = Math.max(yMax, q.y + HEIGHT);
  }
  if (size <= 16) for (const q of ruinsIn(t, X0, Z0, X0 + span - 1, Z0 + span - 1, 'village')) for (const [ax, y0, az, bx, y1, bz, block] of afar(q, size > 4)) {
    const x0 = ax - X0, z0 = az - Z0, x1 = bx - X0, z1 = bz - Z0, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    if (x < 0 || z < 0 || x >= span || z >= span) continue; // belongs to the tile next door
    rect(2, x0, y1, z0, x1, y1, z1, B.faceTex(block, 2), 1, 1, 128, 0, k);
    for (const d of [0, 1, 4, 5]) rect(d, d === 0 ? x1 : x0, y0, d === 4 ? z1 : z0, d === 1 ? x0 : x1, y1, d === 5 ? z0 : z1, B.faceTex(block, 0), 0.6, 0.85, 128, 0, k);
    yMax = Math.max(yMax, y1);
  }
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
