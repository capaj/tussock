import * as B from '../blocks.ts';
import { hash3 } from '../../core/math.ts';
import { Biome as L, arid, snowy } from './biomes.ts';

/** The same ground for a close-up, a distant hill and a tree choosing where to root.
 * Patch is a smooth field about seventeen blocks across. Grit roughens its edges. */
export function surface(b: number, patch: number, grit: number, slope: number, aboveSnow: boolean): number {
  const p = patch + (grit - 0.5) * 0.18;
  if (b === L.GravelBeach) return p > 0.44 ? B.STONE : B.GRAVEL;
  if (b === L.DuneBeach) return p > 0.46 ? B.SANDSTONE : B.SAND;
  if (b === L.ColdDesert) return p < -0.22 ? B.GRAVEL : p > 0.42 ? B.SANDSTONE : B.SAND;
  if (b === L.LushDesert) return p > 0.24 ? B.TURF : p < -0.44 ? B.OCHRE : B.SAND;
  if (b === L.VolcanicPlains) return p < -0.34 ? B.SLATE : p > 0.35 ? B.GRAVEL : B.BASALT;
  if (b === L.Wasteland) return p < -0.18 ? B.GRAVEL : p > 0.19 ? B.REDROCK : B.REDSAND;
  if (b === L.Crag) return aboveSnow && slope < 1.4 ? B.SNOW : p < 0 ? B.SLATE : B.STONE;
  if (b === L.JadeCliffs) return slope > 2.4 ? B.STONE : p > -0.22 ? B.MOSS : B.TURF;
  if (slope > 1.35 + grit * 0.5) return p > 0.25 && !arid(b) ? B.MOSS : B.STONE;
  if (aboveSnow || snowy(b)) return b === L.Muskeg && p < -0.24 ? B.ICE : B.SNOWTURF;
  switch (b) {
    case L.Bayou: return p < -0.08 ? B.CLAY : p > 0.3 ? B.MOSS : B.TURF;
    case L.Bog: return p < -0.32 ? B.CLAY : p > 0.28 ? B.LITTER : B.MOSS;
    case L.Floodplain: return p < -0.22 ? B.CLAY : p > 0.45 ? B.SAND : B.TURF;
    case L.Wetland: return p < -0.34 ? B.MOSS : B.TURF;
    case L.DeadForest: return p > 0.29 ? B.GRAVEL : p < -0.1 ? B.LITTER : B.DIRT;
    case L.Dryland: return p > 0.1 ? B.REDSAND : p < -0.37 ? B.OCHRE : B.TURF;
    case L.Scrubland: return p > 0.33 ? B.SAND : p < -0.22 ? B.REDSAND : B.DIRT;
    case L.Highland: return p < -0.39 ? B.STONE : p > 0.42 ? B.GRAVEL : B.TURF;
    case L.RockyShrubland: return p < -0.06 ? B.STONE : p > 0.34 ? B.GRAVEL : B.TURF;
    case L.RockyRainforest: return p < -0.14 ? B.STONE : p > 0.17 ? B.MOSS : B.TURF;
    case L.FungalJungle: return p > 0 ? B.LITTER : B.MOSS;
    case L.Rainforest: case L.OldGrowthWoodland: return p < -0.18 ? B.MOSS : p > 0.24 ? B.LITTER : B.TURF;
    case L.RedwoodForest: case L.ConiferousForest: return p > -0.38 ? B.LITTER : B.MOSS;
    case L.OminousWoods: return p > -0.25 ? B.LITTER : B.SLATE;
    case L.SeasonalForest: return p > 0 ? B.LITTER : B.TURF;
    case L.Tropics: return p > 0.08 ? B.SAND : B.TURF;
    case L.Moor: return p < -0.19 ? B.MOSS : B.TURF;
    case L.Tundra: return p > 0.35 ? B.SNOWTURF : p < -0.19 ? B.GRAVEL : B.TURF;
    default: return B.TURF;
  }
}

/** Where people live there is no clay, gravel or rock between the houses: grass grows on it, except where there is hardly any. */
export const tended = (top: number, b: number): number => (arid(b) && b !== L.VolcanicPlains) || !BLEAK.has(top) ? top : snowy(b) ? B.SNOWTURF : B.TURF;
const BLEAK: ReadonlySet<number> = new Set([B.CLAY, B.GRAVEL, B.STONE, B.ICE, B.SLATE, B.BASALT]);
/** From which `bare` of a column on. */
export const LIVED = 0.6;

export function subsoil(top: number, depth: number, rock: number): number {
  switch (top) {
    case B.SAND: return depth < 3 ? B.SAND : B.SANDSTONE;
    case B.REDSAND: return depth < 2 ? B.REDSAND : B.REDROCK;
    case B.OCHRE: case B.REDROCK: case B.BASALT: case B.SLATE: case B.SANDSTONE: return top;
    case B.STONE: return rock;
    case B.GRAVEL: case B.CLAY: return depth < 3 ? top : rock;
    default: return depth < 4 ? B.DIRT : rock;
  }
}

/** Where melons grow wild, and cocoa on the trees. */
export const JUNGLE: ReadonlySet<number> = new Set([L.Rainforest, L.FungalJungle, L.RockyRainforest, L.Tropics, L.JadeCliffs]);
/** How deep somebody stands in a patch of something rare: 0 outside, 1 in the middle. At most one lies in each square of the map, and never across its edge. */
function patch(x: number, z: number, seed: number, salt: number, size: number, chance: number, r: number): number {
  const i = Math.floor(x / size), j = Math.floor(z / size), h = hash3(i, salt, j, seed);
  if ((h & 0xfff) / 4096 >= chance) return 0;
  const free = size - 2 * r, d = Math.hypot(x - i * size - r - ((h >>> 12) & 0x3ff) / 1024 * free, z - j * size - r - (h >>> 22) / 1024 * free) / r;
  return d < 1 ? 1 - d : 0;
}
const SOILS = new Set([B.TURF, B.SNOWTURF, B.LITTER, B.MOSS]);
/** A pumpkin or a melon that lies about there, or 0. */
export function gourdAt(b: number, ground: number, x: number, z: number, seed: number): number {
  if (!SOILS.has(ground)) return 0;
  const melon = JUNGLE.has(b), deep = melon ? patch(x, z, seed, 61, 40, 0.6, 6) : patch(x, z, seed, 62, 96, 0.17, 7);
  return deep && (hash3(x, 63, z, seed) & 0xffff) / 65536 < 0.03 + 0.13 * deep ? (melon ? B.MELON : B.PUMPKIN) : 0;
}

const flower = (kind: number) => B.voxel(B.FLOWER, kind);
const BERRIES = B.voxel(B.BERRYBUSH, 3);
/** Wild plants, in drifts rather than at a uniform rate. A zero leaves the ground bare. */
export function understory(b: number, ground: number, shade: boolean, drift: number, p: number, q: number): number {
  if (ground === B.SNOWTURF) {
    if (b === L.SnowblossomGrove && p < 0.06) return flower(5);
    if (b === L.SnowyMapleWoods && p < 0.027) return BERRIES;
    if (b === L.Muskeg && p < 0.11) return B.REED;
    return shade && p < 0.1 ? B.SNOW_LAYER : 0;
  }
  if (ground === B.SAND || ground === B.REDSAND) {
    if (b === L.LushDesert) return p < 0.014 ? B.CACTUS : p > 0.87 ? B.DRYGRASS : p < 0.05 ? flower(3) : 0;
    if (b === L.Tropics || b === L.Floodplain) return p < 0.13 ? B.REED : 0;
    return p < (b === L.ColdDesert ? 0.012 : b === L.DuneBeach ? 0.09 : 0.045) ? B.DRYGRASS : 0;
  }
  if (ground === B.CLAY) return p < 0.21 ? B.REED : 0;
  if (ground !== B.TURF && ground !== B.MOSS && ground !== B.DIRT && ground !== B.LITTER) return 0;
  const lush = drift > 0.08, bank = p < (lush ? 0.33 : 0.1);
  switch (b) {
    case L.LavenderField: return p < (lush ? 0.45 : 0.17) ? flower(6) : p > 0.85 ? B.TALLGRASS : 0;
    case L.Field: return p < (lush ? 0.22 : 0.06) ? flower(q < 0.5 ? 0 : q < 0.7 ? 1 : 2) : p > 0.74 ? B.TALLGRASS : 0;
    case L.Prairie: return p < 0.025 ? flower(3) : p > 0.57 ? q > 0.4 ? B.DRYGRASS : B.TALLGRASS : 0;
    case L.Shrubland: return p < 0.032 ? BERRIES : bank ? B.TALLGRASS : 0;
    case L.Dryland: case L.Scrubland: case L.DeadForest: return p < 0.13 ? B.DRYGRASS : 0;
    case L.RockyShrubland: case L.Tundra: return p < 0.08 ? B.DRYGRASS : p > 0.98 ? flower(4) : 0;
    case L.Bog: return p < 0.09 ? B.MUSHROOM : p > 0.78 ? B.REED : 0;
    case L.Bayou: case L.Wetland: return p < (b === L.Bayou ? 0.3 : 0.18) ? B.REED : p > 0.77 ? B.FERN : 0;
    case L.Floodplain: return bank ? B.REED : p > 0.65 ? B.TALLGRASS : 0;
    case L.Moor: return bank ? (q < 0.65 ? flower(4) : B.DRYGRASS) : p > 0.975 ? BERRIES : 0;
    case L.FungalJungle: return p < 0.23 ? B.MUSHROOM : p > 0.986 ? B.GLOWCRYSTAL : p > 0.75 ? B.FERN : 0;
    case L.OminousWoods: return p < 0.08 ? B.MUSHROOM : p > 0.995 ? B.GLOWCRYSTAL : 0;
    case L.Rainforest: case L.RockyRainforest: case L.JadeCliffs: case L.Tropics:
      return p < 0.42 ? B.FERN : p > 0.95 ? flower(q > 0.5 ? 0 : 5) : 0;
    case L.OldGrowthWoodland: case L.RedwoodForest: case L.ConiferousForest:
      return p < 0.042 ? B.MUSHROOM : p > 0.982 ? BERRIES : bank ? B.FERN : 0;
    case L.SeasonalForest: return p < 0.06 ? B.MUSHROOM : p > 0.88 ? B.FERN : 0;
    case L.FirClearing: case L.AspenGlade: return p < 0.048 ? flower(b === L.AspenGlade ? 2 : 5) : bank ? B.FERN : p > 0.98 ? BERRIES : 0;
    case L.Highland: return p < 0.045 ? flower(1) : p > 0.63 ? B.TALLGRASS : 0;
    case L.LushSavanna: return p < 0.37 ? B.TALLGRASS : p > 0.87 ? B.DRYGRASS : 0;
    case L.MediterraneanForest: return p < 0.07 ? flower(6) : bank ? B.DRYGRASS : 0;
    default: return bank ? B.TALLGRASS : 0;
  }
}
