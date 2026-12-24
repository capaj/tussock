import { Biome } from '../world/gen/terrain.ts';
import type { CritterKey } from './birds.ts';
import type { Motion } from './flight.ts';

/** Where a kind likes to be, and what it does there. */
export type Haunt = 'tree' | 'ground' | 'trunk' | 'water' | 'shore' | 'reeds' | 'sky' | 'sweep' | 'pass' | 'bloom' | 'air' | 'lamp';
/** Kinds that share one table: only so many of a guild live around one person. */
export type Guild = 'song' | 'large' | 'fowl' | 'bug' | 'night';

/** One kind of the small creatures that come and go on their own. */
export interface Wild {
  name: string;
  guild: Guild;
  /** What it may look like. */
  looks: readonly CritterKey[];
  scale: number;
  /** How likely it is where. */
  home: Partial<Record<number, number>>;
  likes: Partial<Record<Haunt, number>>;
  awake: 'day' | 'night';
  /** So many come together. */
  band: readonly [number, number];
  /** Nobody may come closer than this, in metres, and it is seen from as far as `far`. */
  shy: number;
  far: number;
  /** Metres per tick on the wing. */
  speed: number;
  move: Motion;
  /** How it beats its wings, and how often a second. */
  style: 'bound' | 'row' | 'glide' | 'soar' | 'flutter' | 'hum';
  beat: number;
  /** 0..1 how much it sings, and how many ticks apart. */
  sings?: number;
  every?: number;
  /** Picks up seeds. */
  seeds?: boolean;
  /** Item, how many at least and at most. */
  drops?: readonly (readonly [string, number, number])[];
}

const { Ocean, Beach, Meadow, Broadleaf, Birchwood, Blossom, Maple, Taiga, Snowfield, Alpine, Dunes, Canyon, Marsh } = Biome;
const HOP: Motion = { quick: 7, wave: [0.24, 5.2], hops: true, step: 0.2, idle: 26 }, FEATHER = [['feather', 0, 1]] as const;
const song = { guild: 'song', scale: 1.3, awake: 'day', shy: 5.5, far: 80, speed: 0.33, move: HOP, style: 'bound', beat: 12, seeds: true, drops: FEATHER } as const;

export const WILD = {
  robin: { ...song, name: 'Robin', looks: ['robin'], home: { [Meadow]: 2, [Broadleaf]: 3, [Birchwood]: 3, [Blossom]: 3, [Maple]: 4, [Taiga]: 1 }, likes: { tree: 3, ground: 4 }, band: [1, 2], shy: 4, sings: 0.75, every: 84 },
  tit: { ...song, name: 'Blue Tit', looks: ['tit'], home: { [Broadleaf]: 4, [Birchwood]: 4, [Blossom]: 3, [Maple]: 3, [Taiga]: 1, [Meadow]: 1, [Marsh]: 1 }, likes: { tree: 6, ground: 1 }, band: [2, 4], shy: 4.5, sings: 0.5, every: 58 },
  finch: { ...song, name: 'Chaffinch', looks: ['finch'], home: { [Meadow]: 2, [Broadleaf]: 3, [Blossom]: 4, [Maple]: 3, [Birchwood]: 2 }, likes: { tree: 3, ground: 3 }, band: [1, 3], sings: 0.6, every: 96 },
  sparrow: { ...song, name: 'Sparrow', looks: ['sparrow'], home: { [Meadow]: 4, [Blossom]: 2, [Canyon]: 2, [Dunes]: 1, [Marsh]: 1, [Beach]: 1 }, likes: { ground: 5, tree: 2 }, band: [3, 6], shy: 4, sings: 0.6, every: 40 },
  blackbird: { ...song, name: 'Blackbird', looks: ['blackbird'], home: { [Meadow]: 2, [Broadleaf]: 3, [Birchwood]: 2, [Maple]: 3, [Blossom]: 1 }, likes: { ground: 4, tree: 3 }, band: [1, 2], shy: 6, speed: 0.36, move: { quick: 7, hops: true, step: 0.3, idle: 34 }, style: 'row', beat: 8.5, sings: 0.7, every: 104 },
  thrush: { ...song, name: 'Song Thrush', looks: ['thrush'], home: { [Meadow]: 1, [Broadleaf]: 2, [Birchwood]: 2, [Maple]: 2, [Taiga]: 2 }, likes: { ground: 3, tree: 3 }, band: [1, 1], shy: 6, speed: 0.36, move: { quick: 7, hops: true, step: 0.28, idle: 34 }, style: 'row', beat: 8.5, sings: 0.8, every: 92 },
  crossbill: { ...song, name: 'Crossbill', looks: ['crossbill'], home: { [Taiga]: 5, [Alpine]: 1, [Snowfield]: 1 }, likes: { tree: 6, ground: 1 }, band: [2, 4], sings: 0.5, every: 60 },
  bunting: { ...song, name: 'Snow Bunting', looks: ['bunting'], home: { [Snowfield]: 6, [Alpine]: 5, [Taiga]: 1 }, likes: { ground: 6, tree: 1 }, band: [3, 7], sings: 0.4, every: 70 },
  woodpecker: { ...song, name: 'Woodpecker', looks: ['woodpecker'], home: { [Broadleaf]: 2, [Birchwood]: 2, [Taiga]: 2, [Maple]: 1.4 }, likes: { trunk: 6, tree: 1 }, band: [1, 1], shy: 7, speed: 0.35, move: { quick: 7, wave: [0.55, 9], hops: true, step: 0.2, idle: 40 }, beat: 9, seeds: false, sings: 0.3, every: 120 },
  kingfisher: { ...song, name: 'Kingfisher', looks: ['kingfisher'], home: { [Marsh]: 3, [Meadow]: 1.5, [Broadleaf]: 1.5, [Birchwood]: 1.5, [Blossom]: 1.5, [Maple]: 1 }, likes: { reeds: 1 }, band: [1, 1], shy: 7, speed: 0.52, move: { quick: 6, hops: true, step: 0.12, idle: 60 }, style: 'row', beat: 11, seeds: false, sings: 0.2, every: 140 },
  swallow: { ...song, name: 'Swallow', looks: ['swallow'], home: { [Meadow]: 4, [Marsh]: 3, [Blossom]: 1, [Beach]: 1 }, likes: { sweep: 1 }, band: [2, 5], shy: 0, speed: 0.5, move: { quick: 8, step: 0.1, idle: 40 }, style: 'glide', beat: 7, seeds: false, sings: 0.25, every: 50 },
  crow: { ...song, name: 'Crow', looks: ['crow'], scale: 1.12, home: { [Meadow]: 2, [Broadleaf]: 1, [Maple]: 2, [Taiga]: 2, [Canyon]: 3, [Snowfield]: 2, [Alpine]: 2, [Dunes]: 2, [Marsh]: 1 }, likes: { ground: 4, tree: 3, sky: 0.6 }, band: [1, 3], shy: 8, far: 170, speed: 0.4, move: { quick: 11, step: 0.045, idle: 44 }, style: 'row', beat: 3.9, sings: 0.6, every: 78, drops: [['feather', 0, 2]] },
  magpie: { ...song, name: 'Magpie', looks: ['magpie'], scale: 1.1, home: { [Meadow]: 2, [Birchwood]: 2, [Maple]: 1, [Broadleaf]: 1, [Blossom]: 1 }, likes: { ground: 4, tree: 4 }, band: [1, 2], shy: 7.5, far: 130, speed: 0.36, move: { quick: 9, step: 0.05, idle: 34 }, style: 'row', beat: 7, sings: 0.45, every: 90, drops: [['feather', 0, 2]] },

  gull: { ...song, guild: 'large', name: 'Gull', looks: ['gull'], scale: 1.12, home: { [Beach]: 8, [Ocean]: 8, [Marsh]: 1 }, likes: { sky: 5, shore: 2, water: 2 }, band: [2, 4], shy: 7, far: 190, speed: 0.42, move: { quick: 13, step: 0.04, idle: 50 }, style: 'glide', beat: 2.6, sings: 0.5, every: 90, drops: [['feather', 0, 2]] },
  heron: { ...song, guild: 'large', name: 'Heron', looks: ['heron'], scale: 1.08, home: { [Marsh]: 5, [Beach]: 1, [Meadow]: 1.5, [Broadleaf]: 1, [Birchwood]: 1, [Blossom]: 1 }, likes: { shore: 1 }, band: [1, 1], shy: 11, far: 200, speed: 0.36, move: { quick: 18, step: 0.018, idle: 110 }, style: 'row', beat: 2.1, seeds: false, sings: 0.1, every: 300, drops: [['feather', 1, 2]] },
  hawk: { ...song, guild: 'large', name: 'Hawk', looks: ['hawk'], scale: 1.18, home: { [Meadow]: 2, [Canyon]: 4, [Alpine]: 5, [Taiga]: 2, [Maple]: 1, [Broadleaf]: 1, [Snowfield]: 1, [Birchwood]: 1 }, likes: { sky: 6, tree: 1 }, band: [1, 1], shy: 14, far: 340, speed: 0.4, move: { quick: 15, step: 0.04, idle: 90 }, style: 'soar', beat: 2.8, seeds: false, sings: 0.35, every: 260, drops: [['feather', 1, 2]] },
  vulture: { ...song, guild: 'large', name: 'Vulture', looks: ['vulture'], scale: 1.12, home: { [Dunes]: 5, [Canyon]: 5 }, likes: { sky: 8, tree: 1 }, band: [1, 3], shy: 14, far: 360, speed: 0.4, move: { quick: 18, step: 0.03, idle: 110 }, style: 'soar', beat: 2.2, seeds: false, drops: [['feather', 1, 2]] },
  goose: { ...song, guild: 'large', name: 'Wild Goose', looks: ['goose'], scale: 1.12, home: { [Meadow]: 1, [Marsh]: 2, [Snowfield]: 2, [Alpine]: 1, [Beach]: 1, [Ocean]: 1, [Birchwood]: 1, [Taiga]: 1, [Maple]: 1 }, likes: { pass: 1 }, band: [5, 11], shy: 0, far: 360, speed: 0.52, move: { quick: 14, step: 0.03, idle: 60 }, style: 'row', beat: 4.2, seeds: false, sings: 0.6, every: 30, drops: [['feather', 1, 3], ['raw_poultry', 1, 1]] },
  owl: { ...song, guild: 'large', name: 'Tawny Owl', looks: ['owl'], scale: 1.16, home: { [Broadleaf]: 3, [Birchwood]: 3, [Maple]: 3, [Taiga]: 3, [Blossom]: 2, [Meadow]: 1, [Marsh]: 1 }, likes: { tree: 1 }, awake: 'night', band: [1, 2], shy: 6, far: 120, speed: 0.28, move: { quick: 14, step: 0.03, idle: 80 }, style: 'row', beat: 2.8, seeds: false, sings: 0.7, every: 190, drops: [['feather', 1, 2]] },
  snowowl: { ...song, guild: 'large', name: 'Snowy Owl', looks: ['snowowl'], scale: 1.16, home: { [Snowfield]: 4, [Alpine]: 2, [Taiga]: 0.7 }, likes: { tree: 2, ground: 1 }, band: [1, 1], shy: 9, far: 150, speed: 0.32, move: { quick: 14, step: 0.02, idle: 90 }, style: 'row', beat: 2.8, seeds: false, sings: 0.2, every: 260, drops: [['feather', 1, 2]] },

  duck: { ...song, guild: 'fowl', name: 'Duck', looks: ['drake', 'duck', 'duckling'], scale: 1.18, home: { [Marsh]: 4, [Meadow]: 3, [Broadleaf]: 3, [Birchwood]: 3, [Blossom]: 3, [Maple]: 3, [Taiga]: 2, [Beach]: 1, [Alpine]: 1 }, likes: { water: 8, shore: 1 }, band: [2, 6], shy: 6, far: 120, speed: 0.46, move: { quick: 12, step: 0.03, idle: 50 }, style: 'row', beat: 7.5, sings: 0.4, every: 84, drops: [['feather', 0, 2], ['raw_poultry', 1, 1]] },

  bumblebee: { guild: 'bug', name: 'Bumblebee', looks: ['bufftail', 'redtail', 'carder'], scale: 0.86, home: { [Meadow]: 4, [Broadleaf]: 3, [Birchwood]: 3, [Blossom]: 4, [Maple]: 2, [Marsh]: 2, [Taiga]: 1, [Alpine]: 2 }, likes: { bloom: 1 }, awake: 'day', band: [1, 2], shy: 0.9, far: 34, speed: 0.13, move: { quick: 5, step: 0.02, idle: 30 }, style: 'hum', beat: 0 },
  butterfly: { guild: 'bug', name: 'Butterfly', looks: ['brimstone', 'white', 'tortoiseshell', 'peacock', 'blue', 'swallowtail', 'milkweed'], scale: 1.12, home: { [Meadow]: 6, [Broadleaf]: 4, [Birchwood]: 4, [Blossom]: 6, [Maple]: 3, [Marsh]: 3, [Canyon]: 1, [Taiga]: 1, [Alpine]: 2 }, likes: { bloom: 4, air: 1 }, awake: 'day', band: [1, 2], shy: 1.7, far: 46, speed: 0.075, move: { quick: 5, step: 0.02, idle: 40 }, style: 'flutter', beat: 7.5 },
  dragonfly: { guild: 'bug', name: 'Dragonfly', looks: ['darter', 'hawker', 'emerald'], scale: 1.1, home: { [Marsh]: 6, [Meadow]: 2, [Broadleaf]: 2, [Birchwood]: 2, [Blossom]: 2, [Maple]: 1, [Taiga]: 1 }, likes: { reeds: 1 }, awake: 'day', band: [1, 2], shy: 1.6, far: 38, speed: 0.34, move: { quick: 4, step: 0.02, idle: 40 }, style: 'hum', beat: 0 },
  moth: { guild: 'night', name: 'Moth', looks: ['moth'], scale: 1.0, home: { [Meadow]: 3, [Broadleaf]: 3, [Birchwood]: 3, [Blossom]: 3, [Maple]: 3, [Marsh]: 3, [Taiga]: 2, [Beach]: 1, [Canyon]: 2, [Dunes]: 1, [Alpine]: 1 }, likes: { lamp: 1 }, awake: 'night', band: [1, 3], shy: 0.6, far: 34, speed: 0.09, move: { quick: 5, step: 0.02, idle: 40 }, style: 'flutter', beat: 9 },
  moonmoth: { guild: 'night', name: 'Moon Moth', looks: ['moonmoth'], scale: 1.25, home: { [Broadleaf]: 2, [Birchwood]: 2, [Blossom]: 3, [Maple]: 1, [Meadow]: 1, [Marsh]: 1 }, likes: { bloom: 1, air: 2 }, awake: 'night', band: [1, 2], shy: 1.6, far: 46, speed: 0.06, move: { quick: 5, step: 0.02, idle: 60 }, style: 'flutter', beat: 4.2 },
} satisfies Record<string, Wild>;
export type WildKey = keyof typeof WILD;
export const WILDS = Object.keys(WILD) as WildKey[];
export const wild = (k: WildKey): Wild => WILD[k];
/** Insects: too small to aim at. */
export const tiny = (k: Wild) => k.guild === 'bug' || k.guild === 'night';
