/** What the land is made up of. It stands on its own, so that everything that shapes the land can use it. */
export const SEA = 64;
export const WORLD_H = 256;

export const Biome = {
  Ocean: 0,
  Beach: 1,
  Meadow: 2,
  Broadleaf: 3,
  Birchwood: 4,
  Blossom: 5,
  Maple: 6,
  Taiga: 7,
  Snowfield: 8,
  Alpine: 9,
  Dunes: 10,
  Canyon: 11,
  Marsh: 12,
} as const;
export type BiomeId = (typeof Biome)[keyof typeof Biome];

export const BIOME_NAMES = [
  'Open Water', 'Shoreline', 'Wind Meadow', 'Broadleaf Forest', 'Birchwood', 'Blossom Terraces', 'Maple Hollow',
  'Pine Reach', 'Snowfields', 'High Fells', 'Dunes', 'Red Canyon', 'Reed Marsh',
];

/** Everything the generator knows about one column of the world. */
export interface Column {
  /** Ground height; solid blocks fill every y below it. */
  h: number;
  /** Amplitude in blocks of the 3D noise that breaks cliffs up. */
  crag: number;
  biome: BiomeId;
  temp: number;
  moist: number;
  /** 0..1 how mountainous this place is. */
  mountain: number;
  /** 0..1 strength of a river or lake bed. */
  bed: number;
  /** 0..1 density of trees. */
  forest: number;
}
export const newColumn = (): Column => ({ h: 0, crag: 0, biome: 0, temp: 0, moist: 0, mountain: 0, bed: 0, forest: 0 });
