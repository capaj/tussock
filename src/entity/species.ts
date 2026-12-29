import type { Rng } from '../core/math.ts';
import * as B from '../world/blocks.ts';
import { Biome } from '../world/gen/terrain.ts';
import type { BodyKey } from './body.ts';
import type { Mob } from './mobs.ts';

/** Furry ones, and two that are drawn like the wild birds and insects. */
export type MobKey = BodyKey | 'hen' | 'bee';
export interface Species {
  name: string;
  w: number;
  h: number;
  hp: number;
  /** Metres per second when strolling and when in a hurry. */
  walk: number;
  run: number;
  /** Is out to harm people. */
  hostile: boolean;
  /** What lures it and makes it breed. */
  likes: readonly string[];
  drops: (m: Mob, r: Rng) => [string, number][];
  /** Is at home in the air. */
  flies?: boolean;
  /** Is at home in the water, and helpless on land. */
  swims?: boolean;
  /** Walks along the bottom instead of floating, and needs no air there. */
  sinks?: boolean;
  /** Not alive: what heals others harms it, and the other way round. */
  undead?: boolean;
  /** An insect or a spider. */
  bug?: boolean;
  /** Catches fire in the sun: zombies and skeletons do, apart from those that live where it always shines or where it never does. Nobody else. */
  burns?: boolean;
  /** Neither fire nor magma harms it. */
  fireproof?: boolean;
  /** Comes and goes with the people around, and is not missed. */
  passing?: boolean;
  /** How far a push gets it, 1 = like anybody else. */
  gives?: number;
  /** Lands softly from any height; or falls so many metres further than others before that hurts. */
  light?: boolean;
  sure?: number;
  /** How big those of each coat are, as a share of w and h. */
  sizes?: readonly number[];
  /** Which coat one has that comes into being in such a place. */
  coats?: (r: Rng, biome: number) => number;
  /** Fills a bucket, or a bowl. */
  milk?: boolean;
  stew?: boolean;
  /** Experience for whoever gets the better of it. */
  xp?: number;
  /** Is won over with these, one time in so many. */
  bait?: readonly [keys: readonly string[], odds: number];
  /** Makes no sound of its own accord. */
  quiet?: boolean;
  /** Under a saddle it goes where its rider wants: `any` one does, others only with whoever they trust. */
  mount?: 'any' | 'own';
  /** What goes on its back when that is not a saddle, how high somebody sits there and how far to the front, and how many metres a second it makes with them. */
  tack?: string;
  back?: readonly [high: number, fore: number];
  top?: number;
  /** How big it is when it is born, 0.55 of its full size if nothing else is said. */
  small?: number;
  /** Has the legs of a horse. */
  equine?: boolean;
  /** Has wings as well, and takes to the air with them whenever it likes. On the ground it goes like all the others. */
  winged?: boolean;
  /** Trusts nobody at first. Whoever stays on its back long enough wins it over, and food helps. */
  proud?: boolean;
  /** Carries crates: so many slots, or three for every grade of its strength. */
  loads?: number | 'strong';
  /** How large it is drawn, as a share of how its body was made. */
  scale?: number;
  /** Has no young. */
  barren?: boolean;
  /** Somebody, not something: nobody puts a rope around their neck. */
  proper?: boolean;
  /** One of the giants: its health runs across the top of the screen in this colour, and it is seen and lives on far from everybody. */
  boss?: string;
  /** Ticks it takes to die, 20 if nothing else is said. */
  dying?: number;
  /** Puts its head down to the grass now and then. */
  grazes?: boolean;
  /** Other words people look for it by. */
  also?: string;
  /** The two colours of its egg. */
  egg?: readonly [ground: number, spots: number];
}
const n = (r: Rng, a: number, b: number) => r.int(a, b);
/** Now and then one, and never more. */
const rare = (r: Rng, key: string, odds: number): [string, number] => [key, r.chance(odds) ? 1 : 0];
const MEAT = ['raw_mutton', 'roast_mutton', 'raw_beef', 'roast_beef', 'raw_pork', 'roast_pork', 'raw_hare', 'roast_hare', 'raw_poultry', 'roast_poultry'];
const NONE: string[] = [];

/** Those that were there first. */
const FIRST = {
  drumlin: { name: 'Drumlin', egg: [0xe8e0cf, 0x4b3a30], w: 0.9, h: 1.25, hp: 8, walk: 1.2, run: 3.6, hostile: false, likes: ['wheat'], grazes: true, drops: (m, r) => [['raw_mutton', n(r, 1, 2)], ...(m.sheared ? [] : [[`wool_${B.DYES[m.dye]![0]}`, 1] as [string, number]])] },
  shagbrow: { name: 'Shagbrow', egg: [0x7a4a26, 0x2e1a0e], w: 1.2, h: 1.5, hp: 16, walk: 1.0, run: 4.4, hostile: false, likes: ['wheat'], gives: 0.5, milk: true, grazes: true, drops: (_m, r) => [['raw_beef', n(r, 1, 3)], ['hide', n(r, 0, 2)], ['bone', n(r, 0, 1)]] },
  lopkin: { name: 'Lopkin', egg: [0xb08d63, 0xf0e6d2], w: 0.45, h: 0.55, hp: 4, walk: 1.6, run: 4.6, hostile: false, likes: ['carrot', 'golden_carrot', 'berries', 'flower_3'], drops: (_m, r) => [['raw_hare', 1], ['hide', n(r, 0, 1)]] },
  cindertail: { name: 'Cindertail', also: 'fox', egg: [0xc2571d, 0x2a1c16], coats: (r, biome) => (biome === Biome.Snowfield || biome === Biome.Alpine || (biome === Biome.Taiga && r.chance(0.25)) ? 1 : 0), w: 0.6, h: 0.75, hp: 10, walk: 1.5, run: 5.2, hostile: false, likes: ['berries'], drops: (_m, r) => [['hide', n(r, 0, 1)]] },
  cragling: { name: 'Cragling', egg: [0x7d7a74, 0x3f5a2c], w: 1.05, h: 1.9, hp: 24, walk: 1.2, run: 2.3, hostile: true, likes: [], gives: 0.5, drops: (_m, r) => [['rubble', n(r, 1, 3)], ['flint', n(r, 0, 2)], [r.chance(0.12) ? 'raw_iron' : 'raw_copper', r.chance(0.35) ? 1 : 0]] },
  wolf: { name: 'Wolf', egg: [0x8d8a86, 0x3a3632], w: 0.6, h: 0.85, hp: 8, walk: 1.5, run: 5.6, hostile: false, likes: MEAT, tack: 'wolf_coat', drops: (m, r) => (m.owner === null ? [['bone', n(r, 0, 2)], ['hide', n(r, 0, 1)]] : []) },
  pig: { name: 'Pig', egg: [0xe29a8e, 0xa3564b], w: 0.85, h: 0.9, hp: 10, walk: 1.1, run: 3.9, hostile: false, likes: ['carrot', 'potato', 'beetroot', 'apple', 'berries', 'mushroom'], mount: 'any', back: [0.87, 0.02], top: 4.4, drops: (_m, r) => [['raw_pork', n(r, 1, 3)], ['bone', n(r, 0, 1)]] },
  horse: { name: 'Horse', egg: [0x8a5427, 0x24160d], w: 1.2, h: 1.6, hp: 22, walk: 1.4, run: 7.2, hostile: false, likes: ['apple', 'aurora_apple', 'golden_carrot'], equine: true, proud: true, grazes: true, mount: 'own', back: [1.485, -0.02], drops: (_m, r) => [['hide', n(r, 0, 2)]] },
  puffcap: { name: 'Puffcap', egg: [0xb3301f, 0xf2e8d6], w: 0.7, h: 1.2, hp: 18, walk: 1.3, run: 4.2, hostile: false, likes: [], drops: (_m, r) => [['spore_dust', n(r, 0, 2)], ['mushroom', n(r, 0, 1)]] },
  hen: { name: 'Hen', egg: [0xd98f4a, 0xb3201a], w: 0.42, h: 0.72, hp: 4, walk: 1.0, run: 4.0, hostile: false, likes: B.SEEDS, light: true, drops: (_m, r) => [['raw_poultry', 1], ['feather', n(r, 0, 2)]] },
  bee: { name: 'Bee', egg: [0xf0b429, 0x2a1d10], w: 0.42, h: 0.4, hp: 6, walk: 2.3, run: 4.6, hostile: false, bug: true, flies: true, likes: B.FLOWERS.map((_, i) => `flower_${i}`), drops: () => [] },
} satisfies Record<string, Species>;

const BONES = (_m: Mob, r: Rng): [string, number][] => [['bone', n(r, 0, 2)], ['arrow', n(r, 0, 2)]];
const ROT = (_m: Mob, r: Rng): [string, number][] => [['rotten_meat', n(r, 0, 2)], rare(r, 'raw_iron', 0.02), rare(r, 'carrot', 0.02), rare(r, 'potato', 0.02)];
const WEB = (_m: Mob, r: Rng): [string, number][] => [['twine', n(r, 0, 2)], rare(r, 'spider_eye', 0.33)];
/** A third of each size, more or less. */
const thirds = (r: Rng) => { const k = r.next(); return k < 0.3 ? 0 : k < 0.7 ? 1 : 2; };
/** Those that come at night, and those that live where it always is. */
const NIGHT = {
  skeleton: { name: 'Skeleton', also: 'archer', egg: [0xd9d3c0, 0x5a5548], w: 0.6, h: 1.95, hp: 20, walk: 1.3, run: 2.7, hostile: true, likes: NONE, undead: true, sinks: true, burns: true, drops: BONES },
  rimebones: { name: 'Rimebones', also: 'stray skeleton', egg: [0xa9c4cc, 0x4c6b7a], w: 0.6, h: 1.95, hp: 20, walk: 1.3, run: 2.7, hostile: true, likes: NONE, undead: true, sinks: true, burns: true, drops: BONES },
  mirebones: { name: 'Mirebones', also: 'bogged skeleton', egg: [0x7d8b56, 0x3a4a24], w: 0.6, h: 1.95, hp: 16, walk: 1.2, run: 2.5, hostile: true, likes: NONE, undead: true, sinks: true, burns: true, drops: BONES },
  dustbones: { name: 'Dustbones', also: 'parched skeleton', egg: [0xc79f62, 0x7a4d23], w: 0.6, h: 1.95, hp: 16, walk: 1.3, run: 2.7, hostile: true, likes: NONE, undead: true, sinks: true, drops: BONES },
  sootbones: { name: 'Sootbones', also: 'wither skeleton', egg: [0x2b2a2c, 0xe2581a], w: 0.7, h: 2.35, hp: 20, walk: 1.4, run: 3.2, hostile: true, likes: NONE, undead: true, sinks: true, fireproof: true, drops: (_m, r) => [['bone', n(r, 0, 2)], ['coal', n(r, 0, 1)], rare(r, 'soot_skull', 0.08)] },
  zombie: { name: 'Zombie', egg: [0x5f8a4e, 0x2f4f7a], w: 0.6, h: 1.95, hp: 20, walk: 1.1, run: 2.3, hostile: true, likes: NONE, undead: true, sinks: true, burns: true, coats: (r) => r.int(0, 2), drops: ROT },
  mummy: { name: 'Mummy', also: 'husk zombie', egg: [0xcdb98a, 0x6e5a35], w: 0.62, h: 1.95, hp: 20, walk: 1.1, run: 2.3, hostile: true, likes: NONE, undead: true, sinks: true, drops: (_m, r) => [['rotten_meat', n(r, 0, 2)], ['twine', n(r, 0, 1)]] },
  tidewalker: { name: 'Tidewalker', also: 'drowned zombie', egg: [0x4f8f88, 0x24504e], w: 0.6, h: 1.95, hp: 20, walk: 1.0, run: 2.3, hostile: true, likes: NONE, undead: true, sinks: true, burns: true, coats: (r) => (r.chance(0.12) ? 1 : 0), drops: (m, r) => [['rotten_meat', n(r, 0, 2)], rare(r, 'copper_ingot', 0.11), rare(r, 'nautilus_shell', 0.03), rare(r, 'harpoon', m.coat ? 0.3 : 0)] },
  draugr: { name: 'Draugr', also: 'frostbite zombie', egg: [0x9cc3d6, 0x40565f], w: 0.65, h: 2.0, hp: 24, walk: 1.0, run: 2.0, hostile: true, likes: NONE, undead: true, sinks: true, burns: true, coats: (r) => (r.chance(0.25) ? 1 : 0), drops: (_m, r) => [['rotten_meat', n(r, 0, 2)], ['ice', n(r, 0, 1)]] },
  moonstruck: { name: 'Moonstruck Settler', also: 'zombie villager', egg: [0x6d8f63, 0x6a4a2c], w: 0.6, h: 1.95, hp: 20, walk: 1.1, run: 2.3, hostile: true, likes: NONE, undead: true, sinks: true, burns: true, coats: (r) => r.int(0, 15), drops: ROT },
  spider: { name: 'Spider', egg: [0x2c2320, 0xb3171b], w: 1.3, h: 0.85, hp: 16, walk: 1.6, run: 3.9, hostile: true, bug: true, likes: NONE, drops: WEB },
  cave_spider: { name: 'Cave Spider', egg: [0x16383d, 0x9a1c3a], w: 0.7, h: 0.5, hp: 12, walk: 1.6, run: 3.9, hostile: true, bug: true, likes: NONE, drops: WEB },
  silverfish: { name: 'Silverfish', egg: [0x9aa0a4, 0x4c5156], w: 0.4, h: 0.3, hp: 8, walk: 1.4, run: 2.8, hostile: true, bug: true, likes: NONE, drops: () => [] },
  glimmermite: { name: 'Glimmermite', also: 'endermite', egg: [0x2a1a3a, 0x9b5de0], w: 0.4, h: 0.3, hp: 8, walk: 1.4, run: 2.8, hostile: true, bug: true, likes: NONE, xp: 3, drops: () => [] },
  nightkite: { name: 'Nightkite', also: 'phantom', egg: [0x2a3a66, 0x8fd0c0], w: 0.9, h: 0.5, hp: 20, walk: 6, run: 14, hostile: true, likes: NONE, undead: true, flies: true, drops: (_m, r) => [['kite_membrane', n(r, 0, 1)]] },
  slime: { name: 'Slime', egg: [0x74b04c, 0x3f7a2a], w: 2.04, h: 1.9, hp: 16, walk: 1.6, run: 3.2, hostile: true, likes: NONE, sizes: [0.25, 0.5, 1], coats: thirds, drops: (m, r) => [['resin', m.coat ? 0 : n(r, 0, 2)]] },
  magma_slime: { name: 'Magma Slime', also: 'magma cube', egg: [0x2c1a14, 0xff7a1c], w: 2.04, h: 1.9, hp: 16, walk: 1.8, run: 3.6, hostile: true, likes: NONE, sizes: [0.25, 0.5, 1], coats: thirds, fireproof: true, light: true, drops: (m, r) => [['magma_cream', m.coat ? r.int(0, 1) : 0]] },
  brimstone: { name: 'Brimstone Jelly', also: 'sulfur cube slime', egg: [0xd8c23a, 0x7a6a1c], w: 0.98, h: 0.9, hp: 8, walk: 1.3, run: 2.6, hostile: false, passing: true, likes: NONE, sizes: [0.5, 1], coats: (r) => (r.chance(0.4) ? 0 : 1), drops: () => [] },
  witch: { name: 'Witch', egg: [0x3c2450, 0x7a9a3c], w: 0.6, h: 1.95, hp: 26, walk: 1.2, run: 2.7, hostile: true, likes: NONE, drops: (_m, r) => [['thrum_dust', n(r, 0, 4)], ['spore_dust', n(r, 0, 2)], ['vial', n(r, 0, 2)], rare(r, 'spider_eye', 0.3), ['stick', n(r, 0, 2)], rare(r, 'glowcrystal', 0.25)] },
  lankin: { name: 'Lankin', also: 'enderman', egg: [0x17151c, 0x46d8c8], w: 0.6, h: 2.9, hp: 40, walk: 1.5, run: 7.6, hostile: false, passing: true, xp: 5, likes: NONE, drops: (_m, r) => [['flicker_pearl', n(r, 0, 1)]] },
} satisfies Record<string, Species>;

/** Those that live in the depths, close to the magma, and a few that come up from there. */
const DEEP = {
  kindler: { name: 'Kindler', also: 'blaze', egg: [0x2e2320, 0xffa92e], w: 0.6, h: 1.8, hp: 20, walk: 1.8, run: 3.6, hostile: true, likes: NONE, flies: true, fireproof: true, xp: 10, drops: (_m, r) => [['ember_rod', n(r, 0, 1)]] },
  dirge: { name: 'Dirge', also: 'ghast', egg: [0xc9c4cc, 0x5a4c58], w: 4, h: 4, hp: 10, walk: 2.2, run: 3.6, hostile: true, likes: NONE, flies: true, fireproof: true, gives: 0.1, drops: (_m, r) => [['tear', n(r, 0, 1)], ['spore_dust', n(r, 0, 2)]] },
  lilt: { name: 'Lilt', also: 'happy ghast', egg: [0xa9d6f0, 0xf3e6c4], w: 4, h: 4, small: 0.24, hp: 20, walk: 1.6, run: 4.6, hostile: false, likes: ['snowball'], flies: true, gives: 0.2, mount: 'any', tack: 'harness', back: [3.93, -0.05], top: 5, drops: () => [] },
  brock: { name: 'Brock', also: 'piglin', egg: [0x5a5550, 0xe8dfcc], w: 0.6, h: 1.8, hp: 16, walk: 1.4, run: 3.4, hostile: true, likes: NONE, fireproof: true, coats: (r) => r.int(0, 1), drops: (m, r) => (m.coat ? [rare(r, 'gold_blade', 0.085)] : [['arrow', n(r, 0, 2)]]) },
  brock_guard: { name: 'Brock Guard', also: 'piglin brute', egg: [0x1c1917, 0xd98a4a], w: 0.65, h: 1.95, hp: 50, walk: 1.4, run: 3.5, hostile: true, likes: NONE, fireproof: true, gives: 0.4, xp: 20, drops: (_m, r) => [rare(r, 'gold_axe', 0.085)] },
  hollow_brock: { name: 'Hollow Brock', also: 'zombified piglin', egg: [0x7d8562, 0x3a3428], w: 0.6, h: 1.8, hp: 20, walk: 1.0, run: 3.0, hostile: false, passing: true, likes: NONE, undead: true, sinks: true, fireproof: true, xp: 5, drops: (_m, r) => [['rotten_meat', n(r, 0, 1)], ['gold_nugget', n(r, 0, 1)], rare(r, 'gold_ingot', 0.025), rare(r, 'gold_blade', 0.085)] },
  razorback: { name: 'Razorback', also: 'hoglin', egg: [0x7a3b22, 0xd9c08a], w: 1.3, h: 1.4, hp: 40, walk: 1.4, run: 4.4, hostile: true, likes: NONE, gives: 0.4, xp: 5, drops: (_m, r) => [['raw_pork', n(r, 2, 4)], ['hide', n(r, 0, 1)]] },
  grave_boar: { name: 'Grave Boar', also: 'zoglin', egg: [0x9a917c, 0x4a2c26], w: 1.3, h: 1.4, hp: 40, walk: 1.4, run: 4.4, hostile: true, likes: NONE, gives: 0.4, xp: 5, undead: true, sinks: true, fireproof: true, drops: (_m, r) => [['rotten_meat', n(r, 1, 3)]] },
  ember_heron: { name: 'Ember Heron', also: 'strider', egg: [0x6e1f16, 0xff9a3a], w: 0.9, h: 1.8, hp: 20, walk: 1.6, run: 4.2, hostile: false, passing: true, likes: ['mushroom', 'spider_eye'], fireproof: true, mount: 'any', back: [1.47, -0.02], top: 5.4, drops: (_m, r) => [['twine', n(r, 2, 5)]] },
  limpet: { name: 'Cave Limpet', also: 'shulker', egg: [0x6d5f78, 0xe08aa8], w: 0.98, h: 0.98, hp: 30, walk: 0, run: 0, hostile: true, likes: NONE, gives: 0, light: true, xp: 5, drops: (_m, r) => [['limpet_shell', n(r, 0, 1)]] },
  gnarl: { name: 'Gnarl', also: 'creaking', egg: [0xcfc8ba, 0xe07a1c], w: 0.8, h: 2.65, hp: 20, walk: 1.2, run: 6.4, hostile: true, likes: NONE, gives: 0, fireproof: true, quiet: true, drops: () => [] },
  delver: { name: 'Delver', also: 'warden', egg: [0x0f2126, 0x52e6d8], w: 1.0, h: 2.85, hp: 500, walk: 1.6, run: 5.4, hostile: true, likes: NONE, gives: 0, fireproof: true, xp: 50, drops: (_m, r) => [['aurorite', n(r, 1, 3)], ['glowcrystal', n(r, 2, 6)]] },
  dust_devil: { name: 'Dust Devil', also: 'breeze', egg: [0xd8b06a, 0x3fdcc8], w: 0.6, h: 1.77, hp: 30, walk: 2, run: 4, hostile: true, likes: NONE, light: true, xp: 10, drops: (_m, r) => [['gust', n(r, 1, 3)]] },
} satisfies Record<string, Species>;

const FISH = ['raw_trout', 'raw_char'], TREATS = ['apple', 'aurora_apple', 'golden_carrot'], HIDE = (_m: Mob, r: Rng): [string, number][] => [['hide', n(r, 0, 2)]];
const cold = (biome: number) => biome === Biome.Taiga || biome === Biome.Snowfield || biome === Biome.Alpine, dry = (biome: number) => biome === Biome.Dunes || biome === Biome.Canyon;
/** More of those that live on the land by day, and three that should not be alive any more. */
const LAND = {
  cat: { name: 'Cat', also: 'kitten', egg: [0x8f6a45, 0xf0e2cc], w: 0.5, h: 0.6, hp: 10, walk: 1.4, run: 5.6, hostile: false, likes: FISH, bait: [FISH, 1 / 3], light: true, small: 0.5, coats: (r, biome) => (biome === Biome.Marsh ? 3 : r.int(0, 9)), drops: (_m, r) => [['twine', n(r, 0, 2)]] },
  ocelot: { name: 'Ocelot', also: 'jungle cat', egg: [0xdba552, 0x2a1c12], w: 0.6, h: 0.75, hp: 10, walk: 1.5, run: 6.2, hostile: false, likes: FISH, bait: [FISH, 1 / 3], light: true, small: 0.5, drops: () => [] },
  panda: { name: 'Panda', also: 'bear', egg: [0xf0ece2, 0x141214], w: 1.25, h: 1.2, hp: 20, walk: 1.0, run: 2.4, hostile: false, likes: ['reed'], gives: 0.5, small: 0.45, coats: (r) => (r.chance(0.05) ? 1 : 0), drops: () => [['reed', 1]] },
  polar_bear: { name: 'Polar Bear', also: 'ice bear', egg: [0xf2efe6, 0x9aa3a8], w: 1.35, h: 1.4, hp: 30, walk: 1.3, run: 4.6, hostile: false, likes: NONE, gives: 0.3, small: 0.45, drops: (_m, r) => (r.chance(0.75) ? [['raw_trout', n(r, 0, 2)]] : [['raw_char', n(r, 0, 2)]]) },
  goat: { name: 'Goat', egg: [0xe6dfd0, 0x5c4a38], w: 0.85, h: 1.25, hp: 10, walk: 1.3, run: 4.0, hostile: false, likes: ['wheat'], milk: true, grazes: true, sure: 10, coats: (r) => (r.chance(0.65) ? 0 : r.int(1, 2)), drops: () => [] },
  llama: { name: 'Llama', also: 'alpaca', egg: [0xcbb28c, 0x7a5a3a], w: 0.9, h: 1.87, hp: 22, walk: 1.2, run: 4.8, hostile: false, likes: ['wheat'], proud: true, loads: 'strong', grazes: true, back: [1.30, -0.04], coats: (r) => r.int(0, 3), drops: HIDE },
  pack_llama: { name: 'Pack Llama', also: 'trader llama', egg: [0xe6dcc6, 0x1f5c86], w: 0.9, h: 1.87, hp: 22, walk: 1.2, run: 4.8, hostile: false, likes: ['wheat'], proud: true, loads: 'strong', grazes: true, back: [1.30, -0.04], coats: (r) => r.int(0, 3), drops: HIDE },
  donkey: { name: 'Donkey', egg: [0x80695a, 0xe0d6c8], w: 1.1, h: 1.4, scale: 0.86, hp: 22, walk: 1.3, run: 5.6, hostile: false, likes: TREATS, equine: true, proud: true, loads: 15, grazes: true, mount: 'own', back: [1.277, -0.02], coats: (r) => (r.chance(0.7) ? 0 : 1), drops: HIDE },
  mule: { name: 'Mule', egg: [0x4a2c1a, 0xa8764a], w: 1.15, h: 1.5, scale: 0.94, hp: 22, walk: 1.3, run: 5.8, hostile: false, likes: TREATS, equine: true, proud: true, barren: true, loads: 15, grazes: true, mount: 'own', back: [1.396, -0.02], drops: HIDE },
  pegasus: { name: 'Pegasus', also: 'winged horse', egg: [0xf2efe8, 0xc9a24a], w: 1.2, h: 1.6, hp: 40, walk: 1.4, run: 7.2, hostile: false, likes: ['apple', 'aurora_apple', 'carrot', 'golden_carrot', 'wheat', 'sky_apple'], bait: [['sky_apple'], 1], equine: true, winged: true, light: true, barren: true, grazes: true, mount: 'own', back: [1.485, -0.02], drops: (_m, r) => [['feather', n(r, 2, 5)]] },
  bone_horse: { name: 'Bone Horse', also: 'skeleton horse', egg: [0xd6d0bd, 0x5fd0f0], w: 1.2, h: 1.6, hp: 15, walk: 1.4, run: 7.2, hostile: false, likes: NONE, undead: true, sinks: true, equine: true, mount: 'any', back: [1.485, -0.02], drops: (_m, r) => [['bone', n(r, 0, 2)]] },
  grave_horse: { name: 'Grave Horse', also: 'zombie horse', egg: [0x5a7348, 0x7a2c22], w: 1.2, h: 1.6, hp: 25, walk: 1.4, run: 6.4, hostile: false, likes: NONE, undead: true, sinks: true, equine: true, mount: 'any', back: [1.485, -0.02], drops: (_m, r) => [['rotten_meat', n(r, 0, 2)]] },
  camel: { name: 'Camel', egg: [0xd8a45c, 0x7a4a24], w: 1.5, h: 2.35, hp: 32, walk: 1.5, run: 4.2, hostile: false, likes: ['cactus'], gives: 0.5, small: 0.45, mount: 'any', back: [1.905, -0.01], top: 5.2, drops: () => [] },
  grave_camel: { name: 'Grave Camel', also: 'camel husk zombie', egg: [0x8f7f5e, 0x4a2a20], w: 1.5, h: 2.35, hp: 32, walk: 1.5, run: 4.2, hostile: false, likes: NONE, gives: 0.5, undead: true, sinks: true, mount: 'any', back: [1.905, -0.01], top: 5.2, drops: (_m, r) => [['rotten_meat', n(r, 2, 3)]] },
  armadillo: { name: 'Armadillo', egg: [0x9a6048, 0xe0b090], w: 0.6, h: 0.5, scale: 1.15, hp: 12, walk: 1.0, run: 2.2, hostile: false, likes: ['spider_eye'], small: 0.6, drops: () => [] },
  mossback: { name: 'Mossback', also: 'sniffer', egg: [0x9c5c34, 0x4a7a22], w: 1.7, h: 1.7, hp: 14, walk: 0.9, run: 1.8, hostile: false, likes: ['fern', 'moss'], gives: 0.3, small: 0.4, drops: (_m, r) => [['moss', n(r, 1, 2)]] },
  parrot: { name: 'Parrot', also: 'bird', egg: [0xd8241a, 0x2a56c8], w: 0.4, h: 0.55, hp: 6, walk: 1.0, run: 5.2, hostile: false, flies: true, likes: NONE, bait: [B.SEEDS, 1 / 10], coats: (r) => r.int(0, 4), drops: (_m, r) => [['feather', n(r, 1, 2)]] },
  bat: { name: 'Bat', egg: [0x4a2e20, 0x1c1210], w: 0.4, h: 0.5, hp: 6, walk: 3.4, run: 5.0, hostile: false, flies: true, passing: true, xp: 0, likes: NONE, drops: () => [] },
  sporebrow: { name: 'Sporebrow', also: 'mooshroom mushroom cow', egg: [0xa8241a, 0xeadcc4], w: 1.2, h: 1.5, hp: 16, walk: 1.0, run: 4.4, hostile: false, likes: ['wheat'], gives: 0.5, milk: true, stew: true, coats: (r) => (r.chance(0.06) ? 1 : 0), drops: (_m, r) => [['raw_beef', n(r, 1, 3)], ['hide', n(r, 0, 2)]] },
  frog: { name: 'Frog', also: 'toad', egg: [0xc07a2a, 0x5a8a24], w: 0.5, h: 0.42, scale: 1.3, hp: 10, walk: 1.6, run: 3.2, hostile: false, likes: ['resin'], light: true, coats: (_r, biome) => (cold(biome) ? 2 : dry(biome) ? 1 : 0), drops: () => [] },
  turtle: { name: 'Turtle', egg: [0x4f6a30, 0xd8c890], w: 1.1, h: 0.42, hp: 30, walk: 0.55, run: 0.9, hostile: false, likes: ['reed'], swims: true, gives: 0.4, small: 0.28, drops: (_m, r) => [['reed', n(r, 0, 2)]] },
} satisfies Record<string, Species>;

/** Leaves one of itself, and now and then something that was inside. */
const catchOf = (key: string) => (_m: Mob, r: Rng): [string, number][] => [[key, 1], rare(r, 'bone_meal', 0.05)];
/** Those that live in the water. Most of them come and go like the birds. */
const WATER = {
  trout: { name: 'Trout', also: 'cod fish', egg: [0x8a7638, 0xd9cda6], w: 0.5, h: 0.3, hp: 3, walk: 1.2, run: 3.6, hostile: false, passing: true, swims: true, likes: NONE, drops: catchOf('raw_trout') },
  char: { name: 'Char', also: 'salmon fish', egg: [0x9c3a2c, 0x2c4444], w: 0.7, h: 0.4, hp: 3, walk: 1.4, run: 4.2, hostile: false, passing: true, swims: true, likes: NONE, sizes: [0.6, 1, 1.4], coats: thirds, drops: catchOf('raw_char') },
  reef_fish: { name: 'Reef Fish', also: 'tropical fish clownfish', egg: [0xf08a24, 0x2456c8], w: 0.5, h: 0.4, hp: 3, walk: 1.2, run: 3.8, hostile: false, passing: true, swims: true, likes: NONE, coats: (r) => r.int(0, 11), drops: catchOf('reef_fish') },
  pufferfish: { name: 'Pufferfish', also: 'puffer fish', egg: [0xe8b23a, 0xf0ead8], w: 0.7, h: 0.7, hp: 3, walk: 0.9, run: 2.2, hostile: false, passing: true, swims: true, likes: NONE, drops: catchOf('pufferfish') },
  squid: { name: 'Squid', also: 'octopus', egg: [0x7a2a20, 0xe0a890], w: 0.8, h: 0.8, hp: 10, walk: 1.2, run: 3.4, hostile: false, passing: true, swims: true, likes: NONE, drops: (_m, r) => [['ink', n(r, 1, 3)]] },
  glow_squid: { name: 'Glow Squid', also: 'glowing octopus', egg: [0x0f5c5c, 0x7ff0d8], w: 0.8, h: 0.8, hp: 10, walk: 1.2, run: 3.4, hostile: false, passing: true, swims: true, likes: NONE, drops: (_m, r) => [['glow_ink', n(r, 1, 3)]] },
  dolphin: { name: 'Dolphin', egg: [0x3c4e60, 0xd4dcde], w: 0.9, h: 0.6, hp: 10, walk: 2.8, run: 7.4, hostile: false, passing: true, swims: true, likes: NONE, drops: (_m, r) => [['raw_trout', n(r, 0, 1)]] },
  axolotl: { name: 'Axolotl', also: 'salamander', egg: [0xf0aaa4, 0xb01e3c], w: 0.75, h: 0.42, hp: 14, walk: 1.0, run: 4.0, hostile: false, swims: true, likes: ['reef_fish'], coats: (r) => r.int(0, 3), drops: () => [] },
  nautilus: { name: 'Nautilus', also: 'shell', egg: [0xe6d6b4, 0xa83a18], w: 0.9, h: 0.95, hp: 15, walk: 1.4, run: 6.0, hostile: false, swims: true, gives: 0.4, small: 0.45, likes: ['pufferfish'], bait: [['pufferfish'], 1 / 3], mount: 'own', back: [0.97, -0.06], top: 6.5, drops: (_m, r) => [rare(r, 'nautilus_shell', 0.05)] },
  grave_nautilus: { name: 'Grave Nautilus', also: 'zombie nautilus', egg: [0x59604a, 0x2f4a1c], w: 0.9, h: 0.95, hp: 15, walk: 1.4, run: 6.0, hostile: true, swims: true, undead: true, gives: 0.4, likes: NONE, bait: [['pufferfish'], 1 / 3], mount: 'own', back: [0.97, -0.06], top: 6.5, drops: (_m, r) => [['rotten_meat', n(r, 0, 3)]] },
  tadpole: { name: 'Tadpole', egg: [0x3a2818, 0x8a6a44], w: 0.4, h: 0.3, hp: 6, walk: 1.0, run: 2.8, hostile: false, swims: true, likes: ['resin'], drops: () => [] },
  anglerfish: { name: 'Anglerfish', also: 'guardian', egg: [0x1c1618, 0x58e8ff], w: 0.85, h: 0.85, hp: 30, walk: 1.2, run: 4.4, hostile: true, swims: true, gives: 0.6, xp: 10, likes: NONE, drops: (_m, r) => [['raw_trout', n(r, 0, 1)], ['glow_ink', n(r, 0, 2)], rare(r, 'glowcrystal', 0.4)] },
  great_angler: { name: 'Great Angler', also: 'elder guardian boss', egg: [0x8a8070, 0xc890ff], w: 2, h: 2, scale: 2.35, hp: 80, walk: 1.0, run: 3.6, hostile: true, swims: true, gives: 0.15, xp: 10, likes: NONE, drops: (_m, r) => [['nautilus_shell', 1], ['glowcrystal', n(r, 2, 5)], ['raw_char', n(r, 1, 3)]] },
} satisfies Record<string, Species>;

/** People, those they have built, and those that would rather take than trade. */
const FOLK = {
  settler: { name: 'Settler', also: 'villager', egg: [0x6a4a2c, 0xcf9a6c], w: 0.6, h: 1.95, hp: 20, walk: 1.2, run: 3.2, hostile: false, likes: ['bread'], proper: true, coats: (r) => r.int(0, 15), drops: () => [] },
  pedlar: { name: 'Pedlar', also: 'wandering trader villager', egg: [0x1f6e78, 0xd8a23a], w: 0.6, h: 1.95, hp: 20, walk: 1.2, run: 3.4, hostile: false, likes: NONE, barren: true, proper: true, coats: (r) => r.int(0, 1), drops: () => [] },
  citizen: { name: 'Townsfolk', also: 'npc citizen villager police chef ikea', egg: [0x2b6cb0, 0xf6c945], w: 0.6, h: 1.95, hp: 24, walk: 1.25, run: 3.3, hostile: false, likes: NONE, barren: true, proper: true, coats: (r) => r.int(0, 15), drops: () => [] },
  iron_golem: { name: 'Iron Golem', egg: [0xb4b0a8, 0x5a7a30], w: 1.4, h: 2.7, hp: 100, walk: 1.1, run: 2.9, hostile: false, likes: NONE, gives: 0, light: true, sinks: true, drops: (_m, r) => [['iron_ingot', n(r, 3, 5)], ['flower_0', n(r, 0, 2)]] },
  snowman: { name: 'Snowman', also: 'snow golem', egg: [0xf2f6fc, 0xd8722a], w: 0.7, h: 1.9, hp: 4, walk: 1.1, run: 1.9, hostile: false, likes: NONE, light: true, drops: (_m, r) => [['snowball', n(r, 0, 15)]] },
  porter: { name: 'Copper Porter', also: 'copper golem', egg: [0xd0794a, 0x6a9c80], w: 0.5, h: 1.0, hp: 12, walk: 1.0, run: 1.9, hostile: false, likes: NONE, light: true, sinks: true, drops: (_m, r) => [['copper_ingot', n(r, 1, 3)]] },
  pixie: { name: 'Pixie', also: 'allay fairy', egg: [0xe8a0bc, 0xffd98c], w: 0.35, h: 0.6, hp: 20, walk: 2.0, run: 5.4, hostile: false, likes: NONE, flies: true, drops: () => [] },
  bandit: { name: 'Bandit', also: 'pillager illager', egg: [0x3a4a2a, 0xa02a20], w: 0.6, h: 1.95, hp: 24, walk: 1.4, run: 3.5, hostile: true, likes: NONE, xp: 5, coats: (r) => r.int(0, 2), drops: (_m, r) => [['arrow', n(r, 0, 2)], rare(r, 'penny', 0.4)] },
  marauder: { name: 'Marauder', also: 'vindicator illager', egg: [0x6e6a68, 0x2a4a7c], w: 0.65, h: 1.95, hp: 24, walk: 1.4, run: 4.5, hostile: true, likes: NONE, xp: 5, coats: (r) => r.int(0, 1), drops: (_m, r) => [['penny', n(r, 0, 1)], rare(r, 'iron_axe', 0.085)] },
  warlock: { name: 'Warlock', also: 'evoker illager', egg: [0x1c2434, 0x2ad8b8], w: 0.6, h: 1.95, hp: 24, walk: 1.3, run: 3.2, hostile: true, likes: NONE, xp: 10, drops: (_m, r) => [['charm', 1], ['penny', n(r, 0, 1)]] },
  imp: { name: 'Imp', also: 'vex', egg: [0x4c2c54, 0xff7a2a], w: 0.4, h: 0.8, hp: 14, walk: 2.4, run: 7.0, hostile: true, likes: NONE, flies: true, xp: 5, drops: () => [] },
  war_ox: { name: 'War Ox', also: 'ravager', egg: [0x2a1c16, 0xa83024], w: 1.95, h: 2.2, hp: 100, walk: 1.4, run: 4.0, hostile: true, likes: NONE, gives: 0.25, xp: 20, back: [2.02, -0.16], drops: () => [['saddle', 1]] },
} satisfies Record<string, Species>;

/** One who is called up from below, and one who has always been up there. */
const GIANTS = {
  barrow_king: { name: 'Barrow King', also: 'wither boss', egg: [0x24212e, 0x9cc4ee], w: 1.1, h: 3.5, hp: 300, walk: 2.6, run: 7, hostile: true, likes: NONE, flies: true, undead: true, fireproof: true, sinks: true, gives: 0, xp: 50, boss: '#7f86d8', dying: 60, drops: () => [] },
  dragon: { name: 'Dragon', also: 'ender boss', egg: [0x46586c, 0xff5fae], w: 3, h: 2.5, hp: 200, walk: 11, run: 17, hostile: true, likes: NONE, flies: true, fireproof: true, gives: 0, xp: 0, boss: '#e8619c', dying: 200, drops: () => [] },
} satisfies Record<string, Species>;

export const SPECIES: Record<MobKey, Species> = { ...FIRST, ...NIGHT, ...DEEP, ...LAND, ...WATER, ...FOLK, ...GIANTS };
/** An article and the name, as part of a sentence. */
export const called = (kind: MobKey) => { const s = SPECIES[kind].name.toLowerCase(); return `${'aeiou'.includes(s[0]!) ? 'an' : 'a'} ${s}`; };
