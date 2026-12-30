import { Rng, hash3, smoothstep } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { NETHER, realmOf } from '../realms.ts';
import { habitat, landscape } from './biomes.ts';
import { first, hollow, second } from './caves.ts';
import { gourdAt, LIVED, subsoil, surface, tended, understory } from './ground.ts';
import { generateEnd } from './end.ts';
import { generateHelixChunk } from './helix/district.ts';
import { generateNether } from './nether.ts';
import { placeRuins, ruinsIn } from './ruins.ts';
import { Biome, FLAT_Y, SEA, WORLD_H, newColumn, type Terrain } from './terrain.ts';
import { TREE_CELL, TREE_REACH, TreeKind, growTree, nestOn, newSite, podsOn, treeShape, treeSite, type NestSite, type PodSite } from './trees.ts';
import { placeHomestead } from './structures.ts';

export const CS = 32;
export const CS2 = CS * CS;
export const CV = CS2 * WORLD_H;
/** Voxels are stored as vertical runs, so a whole column is contiguous. */
export const cidx = (x: number, y: number, z: number) => (((z << 5) | x) << 8) | y;

export interface GenResult { blocks: Uint16Array; biomes: Uint8Array; climate: Uint8Array; maxY: number }

const M = 34; // columns are sampled with a one block border so slopes are known at the edges
const LY = WORLD_H / 4 + 1;

/** Surface climate as a byte: 0 = parched, 128 = temperate, 255 = lush. Drives grass and leaf colour. */
export function climateByte(temp: number, moist: number, biome: number = Biome.Meadow): number {
  const local = 128 + moist * 210 - Math.max(0, temp) * 170 - Math.max(0, -temp - 0.2) * 60;
  const region = landscape(biome);
  return Math.max(0, Math.min(255, Math.round(region ? 0.75 * region.green + 0.25 * local : local)));
}

/** Rock strata of the canyon lands, a fixed sequence of bands shifted by a gentle fold. */
export function strata(y: number, fold: number): number {
  const b = (((y + fold) % 27) + 27) % 27;
  if (b < 3) return B.OCHRE;
  if (b < 4) return B.SANDSTONE;
  if (b > 14 && b < 17) return B.OCHRE;
  return B.REDROCK;
}

/** `spare`: where the blocks go, for whoever is done with those of the chunk before. */
export function generateChunk(t: Terrain, cx: number, cz: number, spare?: Uint16Array): GenResult {
  const X0 = cx * CS, Z0 = cz * CS;
  const blocks = spare?.fill(0) ?? new Uint16Array(CV), biomes = new Uint8Array(CS2), climate = new Uint8Array(CS2);
  const realm = realmOf(X0);
  if (realm) {
    const maxY = (realm === NETHER ? generateNether : generateEnd)(t, cx, cz, blocks, biomes, climate);
    return { blocks, biomes, climate, maxY: Math.max(maxY, placeRuins(t, cx, cz, blocks)) };
  }
  if (t.flat) {
    biomes.fill(Biome.Meadow);
    climate.fill(climateByte(0, 0.1));
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const base = cidx(x, 0, z);
      blocks[base] = B.ROOTROCK;
      blocks[base + 1] = B.DIRT;
      blocks[base + 2] = B.DIRT;
      blocks[base + 3] = B.TURF;
    }
    return { blocks, biomes, climate, maxY: FLAT_Y - 1 };
  }
  if (t.helix) {
    const maxY = generateHelixChunk(t, cx, cz, blocks, biomes, climate);
    return { blocks, biomes, climate, maxY };
  }
  const H = new Float32Array(M * M), crag = new Float32Array(M * M), bio = new Uint8Array(M * M), temp = new Float32Array(M * M), mst = new Float32Array(M * M), bed = new Float32Array(M * M), bare = new Float32Array(M * M);
  const c = newColumn();
  let maxH = 0, maxCrag = 0;
  for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) {
    t.sample(X0 + x - 0.5, Z0 + z - 0.5, c);
    const k = z * M + x;
    H[k] = c.h; crag[k] = c.crag; bio[k] = c.biome; temp[k] = c.temp; mst[k] = c.moist; bed[k] = c.bed; bare[k] = c.bare;
    if (c.h > maxH) maxH = c.h;
    if (c.crag > maxCrag) maxCrag = c.crag;
  }
  const n = t.detail;

  // 3D fields on a 4 block lattice, read back with trilinear interpolation
  const L = 9, topL = Math.min(LY, Math.ceil((maxH + maxCrag) / 4) + 2);
  const fc = new Float32Array(L * L * LY), f1 = new Float32Array(L * L * LY), f2 = new Float32Array(L * L * LY);
  for (let k = 0; k < L; k++) for (let i = 0; i < L; i++) {
    const wx = X0 + i * 4, wz = Z0 + k * 4, o = (k * L + i) * LY;
    for (let j = 0; j < topL; j++) {
      const wy = j * 4;
      if (maxCrag > 0.3 && wy > 50) fc[o + j] = 0.75 * n.n3(wx / 21, wy / 13, wz / 21) + 0.45 * n.n3(wx / 9.5 + 40, wy / 8, wz / 9.5);
      f1[o + j] = first(n, wx, wy, wz);
      f2[o + j] = second(n, wx, wy, wz);
    }
  }
  const lat = (f: Float32Array, x: number, y: number, z: number) => {
    const i = x >> 2, j = y >> 2, k = z >> 2, u = (x & 3) / 4, v = (y & 3) / 4, w = (z & 3) / 4;
    const a = (k * L + i) * LY + j, b = a + LY, d = a + L * LY, e = d + LY;
    const y0 = (f[a]! * (1 - u) + f[b]! * u) * (1 - w) + (f[d]! * (1 - u) + f[e]! * u) * w;
    const y1 = (f[a + 1]! * (1 - u) + f[b + 1]! * u) * (1 - w) + (f[d + 1]! * (1 - u) + f[e + 1]! * u) * w;
    return y0 + (y1 - y0) * v;
  };

  let maxY = SEA;
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const k = (z + 1) * M + x + 1, h = H[k]!, cr = crag[k]!, biome = bio[k]!, wx = X0 + x, wz = Z0 + z;
    const slope = Math.max(Math.abs(H[k + 1]! - H[k - 1]!), Math.abs(H[k + M]! - H[k - M]!)) * 0.5 * bare[k]!;
    const base = cidx(x, 0, z), lived = bare[k]! < LIVED;
    biomes[z * CS + x] = biome;
    climate[z * CS + x] = climateByte(temp[k]!, mst[k]!, biome);
    const dither = (hash3(wx, 3, wz, t.seed) & 255) / 255;
    const fold = biome === Biome.Canyon ? Math.round(4 * n.n2(wx / 120, wz / 120) + 1.2 * n.n2(wx / 17, wz / 17)) : 0;
    const snowAt = t.snowline(wx, wz, temp[k]!);
    const patch = n.n2(wx / 17 + 31, wz / 17);
    // the lowest ground around this column: tunnels must not break through the side of a lake
    let low = h;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) low = Math.min(low, H[k + j * M + i]!);
    const wetland = low < SEA;
    const scan = Math.max(SEA, Math.min(WORLD_H - 2, Math.ceil(h + cr * 1.2) + 1)); // deep water has to fill up to the surface
    let depth = 0, top = 0;
    let open = true; // still under open sky
    let carved = false; // tunnels that reach daylight stay dry, whatever their depth
    for (let y = scan; y >= 0; y--) {
      let solid = y < h;
      if (cr > 0.3 && y > h - cr * 1.3 - 1) solid = y < h + lat(fc, x, y, z) * cr;
      if (solid && y > 3) {
        const roof = h - y;
        if (roof > (bed[k]! > 0.02 || h < SEA + 2 ? 9 : 1.5) && (!wetland || y < low - 4)) {
          if (hollow(lat(f1, x, y, z), lat(f2, x, y, z), y)) { solid = false; carved = true; }
        }
      }
      if (!solid) {
        if (open && !carved && y < SEA) blocks[base + y] = y === SEA - 1 && temp[k]! < -0.36 ? B.ICE : B.WATER;
        else if (y < 10) blocks[base + y] = B.MAGMA;
        if (depth > 0) depth = 0;
        continue;
      }
      let v: number;
      if (biome === Biome.Canyon && y > 42) {
        v = strata(y, fold);
        if (depth === 0 && open && slope < 1.4) v = patch > 0.12 ? B.TURF : B.REDSAND;
        else if (depth < 3 && open && slope < 1.2) v = patch > 0.12 ? B.DIRT : B.REDSAND;
      } else {
        v = y < 34 + 5 * n.n2(wx / 40, wz / 40) ? B.SLATE : B.STONE;
        if (open && depth < 5) {
          const wet = y < SEA + 1;
          if (wet && y < SEA - 1) v = depth < 3 ? (patch > 0.35 ? B.CLAY : patch < -0.25 || biome === Biome.Taiga ? B.GRAVEL : B.SAND) : v;
          else if (biome > Biome.End) {
            if (!depth) { top = surface(biome, patch, dither, slope, y > snowAt); if (lived) top = tended(top, biome); }
            v = depth ? subsoil(top, depth, v) : top;
          } else switch (biome) {
            case Biome.Dunes: v = depth < 4 ? B.SAND : B.SANDSTONE; break;
            case Biome.Beach: case Biome.Ocean: v = depth < 3 ? (temp[k]! < -0.2 ? B.GRAVEL : B.SAND) : B.SANDSTONE; break;
            case Biome.Marsh: v = depth === 0 ? (patch > 0.3 && !lived ? B.CLAY : B.TURF) : depth < 4 ? B.DIRT : v; break;
            default: {
              const steep = slope > 1.35 + dither * 0.5 || (cr > 1.8 && slope > 0.9);
              if (y > snowAt) v = slope > 2.1 + dither ? v : depth < 3 ? B.SNOW : v;
              else if (steep) { if (depth === 0 && patch > 0.3 && slope < 2.6) v = B.MOSS; }
              else if (y > snowAt - 26 - dither * 10 && !lived) v = depth < 2 ? (patch > 0.1 ? B.TURF : patch < -0.3 ? B.GRAVEL : B.STONE) : v;
              else if (depth < 4) {
                const floor = biome === Biome.Taiga ? (patch > -0.05 ? B.LITTER : B.TURF) : biome === Biome.Snowfield ? B.SNOWTURF : biome === Biome.Maple && patch > 0.18 ? B.LITTER : B.TURF;
                v = depth === 0 ? floor : B.DIRT;
              }
            }
          }
          if (depth > 0 && v === B.TURF) v = B.DIRT;
        }
      }
      if (y < 3 && (y === 0 || (hash3(wx, y, wz, t.seed) & 3) >= y)) v = B.ROOTROCK;
      blocks[base + y] = v;
      if (y > maxY) maxY = y;
      depth++;
      if (depth > 6) open = false;
    }
  }

  const dice = new Rng(hash3(cx, 11, cz, t.seed)), more: [at: number, ore: number][] = [];
  veins(dice, VEINS, (at, ore) => { if (rocky(blocks[at]!)) blocks[at] = ore; });
  veins(dice, MORE, (at, ore) => { if (rocky(blocks[at]!)) more.push([at, ore]); });
  veins(dice, CANYON, (at, ore) => { if (biomes[at >> 8] === Biome.Canyon && rocky(blocks[at]!)) more.push([at, ore]); });
  placeHomestead(t, cx, cz, blocks);

  // trees may lean in from neighbouring chunks, so look past the border
  const site = newSite(), nests: NestSite[] = [], pods: PodSite[] = [];
  const lo = (v: number) => Math.floor((v - TREE_REACH) / TREE_CELL), hi = (v: number) => Math.floor((v + CS + TREE_REACH) / TREE_CELL);
  for (let j = lo(Z0); j <= hi(Z0); j++) for (let i = lo(X0); i <= hi(X0); i++) {
    if (!treeSite(t, i, j, site).ok) continue;
    const ox = site.x - X0, oz = site.z - Z0, oy = site.y;
    if (ox >= 0 && oz >= 0 && ox < CS && oz < CS) { // the neighbours count on this tree, so it always gets its soil
      const at = cidx(ox, oy - 1, oz), g = B.idOf(blocks[at]!);
      if (site.biome <= Biome.End && g !== B.TURF && g !== B.LITTER && g !== B.SNOWTURF && g !== B.DIRT && g !== B.MOSS) blocks[at] = B.DIRT;
    }
    const shape = treeShape(site.kind, site.seed, site.big), nest = nestOn(t, site, shape);
    if (nest) nests.push(nest);
    podsOn(t, site, shape, pods);
    growTree(shape, site.seed, (x, y, z) => {
      const px = ox + x, pz = oz + z, py = oy + y;
      return px < 0 || pz < 0 || px >= CS || pz >= CS || py >= WORLD_H ? 0 : blocks[cidx(px, py, pz)]!;
    }, (x, y, z, v) => {
      const px = ox + x, pz = oz + z, py = oy + y;
      if (px < 0 || pz < 0 || px >= CS || pz >= CS || py >= WORLD_H - 1) return;
      blocks[cidx(px, py, pz)] = v;
      if (py > maxY) maxY = py;
      if (site.kind === TreeKind.Bush) return;
      if (y === 0 && B.idOf(blocks[cidx(px, py - 1, pz)]!) === B.TURF) blocks[cidx(px, py - 1, pz)] = B.DIRT;
    });
  }

  decorate(t, X0, Z0, blocks, biomes, temp, bed);
  for (const [at, ore] of more) if (rocky(blocks[at]!)) blocks[at] = ore;
  for (const q of nests) {
    const free = (x: number, z: number) => { if (x < 0 || z < 0 || x >= CS || z >= CS || q.y >= WORLD_H - 1) return -1; const at = cidx(x, q.y, z), id = B.idOf(blocks[at]!); return id === B.AIR || B.IS_LEAF[id] ? at : -1; };
    const at = free(q.x - X0, q.z - Z0), front = free(q.x - X0 + [0, 1, 0, -1][q.f]!, q.z - Z0 + [1, 0, -1, 0][q.f]!);
    if (at >= 0) blocks[at] = B.withHoney(B.voxel(B.BEE_NEST, q.f), q.honey);
    if (front >= 0) blocks[front] = B.AIR; // no twigs before the door
  }
  for (const { x, y, z, v } of pods) if (x >= X0 && z >= Z0 && x < X0 + CS && z < Z0 + CS && !blocks[cidx(x - X0, y, z - Z0)] && !ruinsIn(t, x - 1, z - 1, x + 1, z + 1, 'portal').some((q) => y >= q.y0 && y <= q.y1)) blocks[cidx(x - X0, y, z - Z0)] = v;
  maxY = Math.max(maxY, placeRuins(t, cx, cz, blocks));
  for (let i = 0; i < CS2; i++) for (let y = WORLD_H - 1; y > maxY; y--) if (blocks[(i << 8) | y]) { maxY = y; break; }
  return { blocks, biomes, climate, maxY };
}

const GOLD = B.ALIASES.get('gold_ore')!;
const VEINS: [block: number, tries: number, size: number, lo: number, hi: number][] = [
  [B.COAL_ORE, 46, 13, 20, 150], [B.COPPER_ORE, 26, 9, 12, 92], [B.IRON_ORE, 34, 8, 5, 72], [B.AURORITE_ORE, 7, 5, 4, 20],
  [B.GRAVEL, 7, 26, 8, 90], [B.DIRT, 7, 26, 20, 100], [B.BASALT, 7, 30, 4, 40], [B.CLAY, 3, 20, 30, 62],
  [B.THRUM_ORE, 16, 8, 4, 30], // last, so that worlds already begun keep every vein they had
];
/** What was added later, and is put in when everything else stands, so that worlds already begun lose nothing and only have more of it. */
const MORE: typeof VEINS = [[B.IRON_ORE, 34, 9, 5, 64], [B.AURORITE_ORE, 16, 6, 4, 18], [B.AURORITE_ORE, 8, 5, 14, 36], [B.IRON_ORE, 68, 9, 5, 72], [B.LAPIS_ORE, 6, 8, 16, 44], [B.LAPIS_ORE, 12, 7, 4, 64], [GOLD, 14, 9, 4, 40], [GOLD, 5, 9, 4, 18]];
/** Only in the canyons, where the rock is full of it. */
const CANYON: typeof VEINS = [[GOLD, 70, 9, 40, 140]];
const rocky = (id: number) => id === B.STONE || id === B.SLATE || id === B.REDROCK;

function veins(r: Rng, list: typeof VEINS, put: (at: number, ore: number) => void) {
  for (const [ore, tries, size, y0, y1] of list) for (let i = 0; i < tries; i++) {
    let x = r.int(0, 31), z = r.int(0, 31), y = r.int(y0, y1);
    for (let k = 0; k < size; k++) {
      put(cidx(x, y, z), ore);
      const d = r.int(0, 5);
      if (d === 0 && x < 31) x++; else if (d === 1 && x > 0) x--; else if (d === 2 && z < 31) z++;
      else if (d === 3 && z > 0) z--; else if (d === 4 && y < y1) y++; else if (y > 2) y--;
    }
  }
}

const SEABED = new Set([B.SAND, B.REDSAND, B.GRAVEL, B.CLAY, B.DIRT, B.TURF, B.STONE, B.SLATE, B.MOSS]);

function decorate(t: Terrain, X0: number, Z0: number, blocks: Uint16Array, biomes: Uint8Array, temp: Float32Array, bed: Float32Array) {
  const n = t.detail, lived = t.lived(X0, Z0);
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const wx = X0 + x, wz = Z0 + z, base = cidx(x, 0, z), h = hash3(wx, 5, wz, t.seed);
    const p = (h & 0xffff) / 65535, q = ((h >>> 16) & 0xffff) / 65535;
    let y = WORLD_H - 2, under = false;
    for (; y > 1; y--) {
      const id = B.idOf(blocks[base + y]!);
      if (id === B.AIR) continue;
      if (B.IS_LEAF[id]) { under = true; continue; }
      if (B.TREE_TRUNKS.has(id)) { under = true; continue; }
      break;
    }
    const ground = B.idOf(blocks[base + y]!), biome = biomes[z * CS + x]!;
    if (ground === B.WATER || ground === B.ICE) {
      const k = (z + 1) * M + x + 1;
      decorateSea(t, wx, wz, blocks, base, y, ground === B.ICE, biome, temp[k]!, bed[k]!, h, p, q);
      continue;
    }
    if (blocks[base + y + 1] !== B.AIR) { decorateCaves(blocks, base, y - 6, h); continue; }
    const put = (v: number) => { blocks[base + y + 1] = v; };
    const gourd = y >= SEA && !lived ? gourdAt(biome, ground, wx, wz, t.seed) : 0;
    if (gourd) put(gourd);
    else if (biome > Biome.End) {
      const drift = n.n2(wx / 23 + 3, wz / 23 - 8) + 0.5 * n.n2(wx / 7, wz / 7);
      const plant = understory(biome, ground, under, drift, p, q);
      if (plant) put(plant);
      if (plant === B.CACTUS && q > 0.3 && !blocks[base + y + 2]) blocks[base + y + 2] = B.CACTUS;
      if (ground === B.BASALT && biome === Biome.VolcanicPlains && drift > 0.42) {
        const height = Math.round((drift - 0.42) * 6 + q);
        for (let i = 1; i <= height && !blocks[base + y + i]; i++) blocks[base + y + i] = B.BASALT;
      }
    } else if (ground === B.TURF) {
      const meadow = biome === Biome.Meadow || biome === Biome.Blossom || biome === Biome.Birchwood;
      const lush = n.n2(wx / 23 + 3, wz / 23 - 8) + 0.5 * n.n2(wx / 7, wz / 7);
      const bloom = n.n2(wx / 38 - 60, wz / 38 + 12);
      const shore = y <= SEA && n.n2(wx / 9 + 90, wz / 9) > 0.12;
      if (shore && p < 0.5) put(B.REED);
      else if (biome === Biome.Marsh) { if (p < 0.22) put(B.REED); else if (p < 0.5) put(B.TALLGRASS); }
      else if (under && q > 0.985) put(B.MUSHROOM);
      else if (q > 0.996 && (biome === Biome.Broadleaf || biome === Biome.Maple || biome === Biome.Birchwood)) put(B.voxel(B.BERRYBUSH, 3));
      else if (p < (meadow ? 0.055 : 0.018) * (0.25 + 2.6 * smoothstep(0.0, 0.55, bloom))) {
        const species = Math.floor(((n.n2(wx / 64 + 11, wz / 64 + 4) * 0.5 + 0.5) * 5.2 + q * 1.6) % 6);
        put(B.voxel(B.FLOWER, species));
      } else if (p > 1 - (0.05 + 0.34 * smoothstep(0.05, 0.75, lush)) * (biome === Biome.Canyon ? 0.4 : 1)) put(biome === Biome.Broadleaf && q > 0.55 ? B.FERN : B.TALLGRASS);
    } else if (ground === B.LITTER) {
      if (p < 0.12) put(B.FERN); else if (p > 0.988) put(B.MUSHROOM); else if (p > 0.982) put(B.voxel(B.BERRYBUSH, 3));
    } else if (ground === B.SAND && biome === Biome.Dunes) {
      if (p < 0.006) { blocks[base + y + 1] = B.CACTUS; if (q > 0.3) blocks[base + y + 2] = B.CACTUS; if (q > 0.75) blocks[base + y + 3] = B.CACTUS; } else if (p > 0.985) put(B.DRYGRASS);
    } else if (ground === B.REDSAND) { if (p > 0.965) put(B.DRYGRASS); }
    else if (ground === B.SAND && y <= SEA && y >= SEA - 1 && p < 0.08 && temp[(z + 1) * M + x + 1]! > -0.2) put(B.REED);
    decorateCaves(blocks, base, y - 6, h);
  }
}

/** Seagrass meadows, kelp forests and coral gardens on river, lake and ocean beds. */
function decorateSea(t: Terrain, wx: number, wz: number, blocks: Uint16Array, base: number, top: number, frozen: boolean, biome: number, tcol: number, riverBed: number, h: number, p: number, q: number) {
  let y = frozen ? top - 1 : top;
  const surface = y;
  while (y > 1 && B.idOf(blocks[base + y]!) === B.WATER) y--;
  const floor = y, depth = surface - floor;
  if (depth >= 1 && blocks[base + floor + 1] === B.WATER && SEABED.has(B.idOf(blocks[base + floor]!))) {
    const n = t.detail;
    const meadow = n.n2(wx / 26 + 14, wz / 26 - 9) + 0.45 * n.n2(wx / 9 - 4, wz / 9 + 7);
    const grove = n.n2(wx / 46 - 31, wz / 46 + 22) + 0.35 * n.n2(wx / 14 + 5, wz / 14 - 12);
    const reef = n.n2(wx / 32 + 73, wz / 32 - 41) + 0.4 * n.n2(wx / 11 + 19, wz / 11 + 3);
    const river = habitat(biome) === Biome.Marsh || riverBed > 0.14;
    let placed = false;
    if (depth >= 4 && !frozen && tcol < 0.25 && grove > 0.18 && p < 0.08 + 0.14 * smoothstep(0.18, 0.72, grove)) {
      const tall = Math.max(2, Math.min(depth - 1, 11, Math.floor(2 + (depth - 2) * (0.35 + 0.55 * q) + n.n2(wx / 7, wz / 7) * 1.6)));
      let clear = true;
      for (let k = 0; k < tall; k++) if (blocks[base + floor + 1 + k] !== B.WATER) { clear = false; break; }
      if (clear) {
        for (let k = 0; k < tall; k++) blocks[base + floor + 1 + k] = B.voxel(B.KELP, (k === tall - 1 ? 1 : 0) | (k === 0 ? 2 : 0) | (k === tall - 1 && q > 0.35 ? 4 : 0));
        placed = true;
      }
    }
    if (!placed && depth >= 2 && depth <= 16 && !frozen && tcol > 0.03 && reef > 0.14 && p < 0.14 + 0.24 * smoothstep(0.14, 0.68, reef)) {
      const sp = q > 0.88 && depth >= 3 ? 5 : Math.floor(((n.n2(wx / 11 - 19, wz / 11 + 27) * 0.5 + 0.5) * 5.4 + q * 1.4) % 5);
      blocks[base + floor + 1] = B.voxel(B.CORAL, sp);
      placed = true;
    }
    if (!placed && depth >= 3 && !frozen && tcol > -0.28 && reef > 0.38 && p < 0.14 * smoothstep(0.38, 0.78, reef)) {
      blocks[base + floor + 1] = B.voxel(B.CORAL, q > 0.78 && depth >= 4 ? 5 : q > 0.38 ? 4 : 0);
      placed = true;
    }
    if (!placed && (depth >= 9 || frozen) && depth >= 2 && reef > 0.25 && q > 0.965) {
      blocks[base + floor + 1] = B.voxel(B.CORAL, 5);
      placed = true;
    }
    if (!placed) {
      let lush = smoothstep(0.06, 0.68, meadow) * (frozen ? 0.35 : 1);
      if (grove > 0.12 && depth >= 3 && !frozen) lush = Math.max(lush, 0.45 * smoothstep(0.12, 0.55, grove));
      if (reef > 0.12 && tcol > 0.03 && !frozen) lush = Math.max(lush, 0.25);
      if (lush > 0 && p > 1 - (0.08 + 0.46 * lush)) {
        const kind = river && depth <= 4 && q > 0.38 ? 2 : depth >= 2 && (meadow > 0.36 || grove > 0.22) && q > 0.52 ? 1 : 0;
        blocks[base + floor + 1] = B.voxel(B.SEAGRASS, kind);
      }
    }
  }
  decorateCaves(blocks, base, floor - 6, h);
}

/** Crystal clusters on cave floors. */
function decorateCaves(blocks: Uint16Array, base: number, from: number, h: number) {
  if ((h >>> 3) % 9 !== 0) return;
  for (let y = Math.min(from, 60); y > 10; y--) {
    if (blocks[base + y] !== B.AIR) continue;
    const g = blocks[base + y - 1]!;
    if ((g === B.STONE || g === B.SLATE || g === B.BASALT) && ((h >>> 7) + y * 7) % 13 === 0) blocks[base + y] = y < 46 ? B.GLOWCRYSTAL : B.MUSHROOM;
  }
}
