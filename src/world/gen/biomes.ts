import { hash3 } from '../../core/math.ts';

// The first nineteen IDs are also used by existing worlds and the two other realms.
const original = {
  Ocean: 0, Beach: 1, Meadow: 2, Broadleaf: 3, Birchwood: 4, Blossom: 5, Maple: 6,
  Taiga: 7, Snowfield: 8, Alpine: 9, Dunes: 10, Canyon: 11, Marsh: 12,
  Wastes: 13, Crimson: 14, Warped: 15, Souls: 16, Deltas: 17, End: 18,
} as const;
const regions = {
  AspenGlade: 19, Bayou: 20, Bog: 21, ColdDesert: 22, ConiferousForest: 23, Crag: 24,
  DeadForest: 25, Dryland: 26, DuneBeach: 27, Field: 28, FirClearing: 29, Floodplain: 30,
  FungalJungle: 31, GravelBeach: 32, Highland: 33, JadeCliffs: 34, LavenderField: 35,
  LushDesert: 36, LushSavanna: 37, MediterraneanForest: 38, Moor: 39, Muskeg: 40,
  OldGrowthWoodland: 41, OminousWoods: 42, Prairie: 43, Rainforest: 44, RedwoodForest: 45,
  RockyRainforest: 46, RockyShrubland: 47, Scrubland: 48, SeasonalForest: 49, Shrubland: 50,
  SnowblossomGrove: 51, SnowyConiferousForest: 52, SnowyMapleWoods: 53, Tropics: 54,
  Tundra: 55, VolcanicPlains: 56, Wasteland: 57, Wetland: 58,
} as const;
export const Biome = { ...original, ...regions };
export type BiomeId = (typeof Biome)[keyof typeof Biome];
type Region = (typeof regions)[keyof typeof regions];
export const BIOME_NAMES = [
  'Open Water', 'Shoreline', 'Wind Meadow', 'Broadleaf Forest', 'Birchwood', 'Blossom Terraces', 'Maple Hollow',
  'Pine Reach', 'Snowfields', 'High Fells', 'Dunes', 'Red Canyon', 'Reed Marsh',
  'Nether Wastes', 'Crimson Forest', 'Warped Forest', 'Soul Sand Valley', 'Basalt Deltas', 'The End',
];
for (const [name, id] of Object.entries(regions)) BIOME_NAMES[id] = name.replace(/([a-z])([A-Z])/g, '$1 $2');

export const TreeKind = {
  Oak: 0, Birch: 1, Pine: 2, Blossom: 3, Maple: 4, Bush: 5, Aspen: 6, Fir: 7,
  Redwood: 8, Willow: 9, Palm: 10, Acacia: 11, Snag: 12, Kapok: 13,
} as const;
export type TreeKindId = (typeof TreeKind)[keyof typeof TreeKind];

/** Wildlife habitat, grass colour (dry to lush), tree density in gaps and groves, and the mix of trees. */
function land(home: BiomeId, green: number, low = 0, high = 0, tree: TreeKindId = TreeKind.Bush,
              other: TreeKindId = tree, share = 0, big = 0) {
  return { home, green, low, high, tree, other, share, big };
}
const B = Biome, T = TreeKind;
const lands = {
  [B.AspenGlade]: land(B.Birchwood, 172, 0.13, 0.61, T.Aspen, T.Birch, 0.18),
  [B.Bayou]: land(B.Marsh, 205, 0.24, 0.55, T.Willow, T.Snag, 0.15),
  [B.Bog]: land(B.Marsh, 88, 0.02, 0.18, T.Snag, T.Bush, 0.4),
  [B.ColdDesert]: land(B.Snowfield, 36),
  [B.ConiferousForest]: land(B.Taiga, 144, 0.64, 0.96, T.Fir, T.Pine, 0.34, 0.55),
  [B.Crag]: land(B.Alpine, 86),
  [B.DeadForest]: land(B.Taiga, 32, 0.25, 0.73, T.Snag, T.Bush, 0.06, 0.42),
  [B.Dryland]: land(B.Canyon, 20, 0.01, 0.06, T.Acacia, T.Bush, 0.7),
  [B.DuneBeach]: land(B.Beach, 52),
  [B.Field]: land(B.Meadow, 156, 0.01, 0.07, T.Birch),
  [B.FirClearing]: land(B.Taiga, 176, 0.01, 0.32, T.Fir, T.Bush, 0.12),
  [B.Floodplain]: land(B.Marsh, 215, 0.02, 0.14, T.Willow, T.Oak, 0.45),
  [B.FungalJungle]: land(B.Marsh, 245, 0.51, 0.85, T.Kapok, T.Willow, 0.3, 0.35),
  [B.GravelBeach]: land(B.Beach, 80),
  [B.Highland]: land(B.Alpine, 170, 0.01, 0.21, T.Pine, T.Bush, 0.6),
  [B.JadeCliffs]: land(B.Broadleaf, 247, 0.28, 0.71, T.Pine, T.Birch, 0.21),
  [B.LavenderField]: land(B.Meadow, 128, 0.01, 0.09, T.Blossom, T.Oak, 0.2),
  [B.LushDesert]: land(B.Dunes, 99, 0.05, 0.25, T.Palm, T.Bush, 0.34),
  [B.LushSavanna]: land(B.Meadow, 89, 0.05, 0.24, T.Acacia, T.Bush, 0.15, 0.46),
  [B.MediterraneanForest]: land(B.Broadleaf, 105, 0.24, 0.62, T.Acacia, T.Pine, 0.37),
  [B.Moor]: land(B.Meadow, 83, 0.03, 0.25, T.Bush, T.Birch, 0.09),
  [B.Muskeg]: land(B.Snowfield, 104, 0.06, 0.32, T.Fir, T.Snag, 0.35),
  [B.OldGrowthWoodland]: land(B.Broadleaf, 219, 0.39, 0.75, T.Oak, T.Birch, 0.18, 1),
  [B.OminousWoods]: land(B.Maple, 60, 0.64, 0.94, T.Fir, T.Snag, 0.23, 0.9),
  [B.Prairie]: land(B.Meadow, 48, 0, 0.12, T.Oak),
  [B.Rainforest]: land(B.Broadleaf, 255, 0.67, 0.96, T.Kapok, T.Palm, 0.25, 0.64),
  [B.RedwoodForest]: land(B.Taiga, 189, 0.39, 0.74, T.Redwood, T.Fir, 0.26, 0.43),
  [B.RockyRainforest]: land(B.Broadleaf, 234, 0.43, 0.86, T.Kapok, T.Bush, 0.23),
  [B.RockyShrubland]: land(B.Alpine, 66, 0.18, 0.54, T.Bush),
  [B.Scrubland]: land(B.Canyon, 24, 0.1, 0.32, T.Bush, T.Snag, 0.12),
  [B.SeasonalForest]: land(B.Maple, 102, 0.44, 0.88, T.Maple, T.Aspen, 0.4, 0.44),
  [B.Shrubland]: land(B.Meadow, 129, 0.22, 0.67, T.Bush, T.Oak, 0.17),
  [B.SnowblossomGrove]: land(B.Snowfield, 160, 0.19, 0.56, T.Blossom, T.Birch, 0.12),
  [B.SnowyConiferousForest]: land(B.Snowfield, 118, 0.49, 0.86, T.Fir, T.Pine, 0.39, 0.43),
  [B.SnowyMapleWoods]: land(B.Snowfield, 88, 0.28, 0.68, T.Maple, T.Pine, 0.14, 0.27),
  [B.Tropics]: land(B.Broadleaf, 228, 0.25, 0.55, T.Palm, T.Kapok, 0.12),
  [B.Tundra]: land(B.Snowfield, 54, 0.01, 0.15, T.Bush),
  [B.VolcanicPlains]: land(B.Canyon, 18),
  [B.Wasteland]: land(B.Dunes, 0, 0, 0.035, T.Snag),
  [B.Wetland]: land(B.Marsh, 188, 0.09, 0.34, T.Birch, T.Willow, 0.4),
} satisfies Record<Region, ReturnType<typeof land>>;
export const landscape = (biome: number) => biome > B.End ? lands[biome as Region] : undefined;
export const habitat = (biome: number) => landscape(biome)?.home ?? biome;
export const desert = (b: number) => b === B.Dunes || b === B.LushDesert || b === B.ColdDesert;
export const arid = (b: number) => desert(b) || b === B.Canyon || b === B.Dryland || b === B.Scrubland || b === B.Wasteland || b === B.VolcanicPlains;
export const snowy = (b: number) => habitat(b) === B.Snowfield && b !== B.Tundra && b !== B.ColdDesert;

const FROZEN = [B.SnowblossomGrove, B.SnowyConiferousForest, B.SnowyMapleWoods, B.Muskeg, B.Tundra];
const BOREAL = [B.AspenGlade, B.FirClearing, B.ConiferousForest, B.RedwoodForest, B.Moor, B.SeasonalForest];
const WOODS = [B.OldGrowthWoodland, B.AspenGlade, B.SeasonalForest, B.RedwoodForest, B.OminousWoods, B.LavenderField];
const JUNGLE = [B.Rainforest, B.FungalJungle, B.RockyRainforest, B.Tropics];
const PLAINS = [B.Field, B.LavenderField, B.Prairie, B.Shrubland, B.Moor, B.OldGrowthWoodland];
const WARM = [B.LushSavanna, B.MediterraneanForest, B.Dryland, B.Scrubland, B.RockyShrubland, B.Prairie];
const DESERT = [B.Dunes, B.LushDesert, B.LushDesert, B.Wasteland, B.VolcanicPlains];
const WET = [B.Wetland, B.Bayou, B.Bog, B.Floodplain];

/** Select a district on the same warped coordinates as the hills. Each jittered seed owns
 * a broad patch, while the actual shoreline, river banks and tree line follow the terrain. */
export function district(seed: number, x: number, z: number, base: BiomeId, alt: number, cold: number, moist: number, bed: number): BiomeId {
  if (base === B.Ocean || base === B.Canyon) return base;
  x /= 156; z /= 156;
  const u = Math.floor(x), v = Math.floor(z);
  let nearest = Infinity, roll = 0;
  for (let j = v - 1; j <= v + 1; j++) for (let i = u - 1; i <= u + 1; i++) {
    const h = hash3(i, 991, j, seed), a = x - i - 0.2 - (h & 255) / 425, b = z - j - 0.2 - ((h >>> 8) & 255) / 425;
    const d = a * a + b * b;
    if (d < nearest) { nearest = d; roll = h >>> 16; }
  }
  if (roll < 20000) return base;
  if (base === B.Dunes) return DESERT[roll % DESERT.length]!;
  if (base === B.Beach) return cold < -0.07 || roll % 3 === 0 ? B.GravelBeach : B.DuneBeach;
  if (base === B.Marsh || (alt < 7 && (bed > 0.12 || moist > 0.16))) {
    if (cold < -0.24) return B.Muskeg;
    if (bed > 0.14 && roll % 2) return B.Floodplain;
    return WET[roll % WET.length]!;
  }
  if (base === B.Alpine) return roll % 3 ? B.Crag : base;
  if (alt > 32) return moist > 0.05 ? B.JadeCliffs : roll % 3 ? B.Highland : B.RockyShrubland;
  if (base === B.Snowfield) return moist < -0.13 ? B.ColdDesert : FROZEN[roll % FROZEN.length]!;
  if (base === B.Taiga) {
    if (moist < -0.12) return roll % 3 === 0 ? B.ColdDesert : roll % 3 === 1 ? B.Tundra : B.DeadForest;
    return BOREAL[roll % BOREAL.length]!;
  }
  if (cold > 0.08 && moist > 0.12) return JUNGLE[roll % JUNGLE.length]!;
  if (cold > 0.13 || (cold > 0.02 && moist < -0.17)) return WARM[roll % WARM.length]!;
  if (base === B.Meadow || base === B.Blossom) return PLAINS[roll % PLAINS.length]!;
  return WOODS[roll % WOODS.length]!;
}
