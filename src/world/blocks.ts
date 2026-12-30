import { DEBRIS, ALLOY, SOIL, CARVED, DARKRIND, RIND, BLACKBRICK, BLACKRUBBLE, BLACKSTONE, CAPS, CRIMSON, DYED, DYES, GOLD, NERO, PAGE, PALE, POLISHED, SHELLAC, SILVER, STEMS, WARPED, WRAPPER } from '../data/palette.ts';
import { MATERIALS } from '../data/materials.ts';
import * as F from './furniture.ts';
import * as J from './jobwork.ts';
import * as W from './gatework.ts';
import * as D from './minework.ts';
import { gourd } from './cropwork.ts';
import * as M from './modern.ts';
import { aimBoxes, box, faces, moved, rotateBoxes, type Link, type ModelBox, type V3 } from './shapes.ts';

/**
 * A voxel is a 16 bit number: low byte = block id, high byte = block state
 * (facing, growth, fluid level, colour...).
 */
export const idOf = (v: number) => v & 255;
export const stateOf = (v: number) => v >> 8;
export const voxel = (id: number, state = 0) => (state << 8) | id;

export { DYES, POLISHED, SILVER };
export { aimBoxes, moved, placed, rotateBoxes, type Frame, type Link, type ModelBox } from './shapes.ts';

export type ToolKind = 'pick' | 'axe' | 'shovel' | 'hoe' | 'shears' | 'blade';
export type SoundKind = 'stone' | 'wood' | 'grass' | 'dirt' | 'sand' | 'snow' | 'cloth' | 'glass' | 'metal' | 'leaf' | 'water' | 'gravel';
export type Drop = [item: string, count: number, chance?: number];

export interface BlockDef {
  id: number;
  key: string;
  name: string;
  kind: 'air' | 'cube' | 'model' | 'plant' | 'fluid' | 'glass';
  /** Entities collide with it. */
  solid: boolean;
  /** Full cube that hides its neighbours' faces and stops light. */
  opaque: boolean;
  /** Materials for +x -x +y -y +z -z. */
  tex: number[];
  hardness: number;
  tool: ToolKind | null;
  /** Lowest tool tier that yields drops (0 = bare hands). */
  tier: number;
  light: [warm: number, cool: number];
  /** Warm light where it depends on the state. */
  glows?: (state: number) => number;
  /** And the cold light of crystals and portals, likewise. */
  chills?: (state: number) => number;
  /** Extra light lost when passing through. */
  absorb: number;
  sound: SoundKind;
  drops: (state: number) => Drop[];
  /** Its parts. `salt` tells blocks of the same kind apart. */
  model?: (state: number, link: Link, salt?: number) => ModelBox[];
  replaceable: boolean;
  /** Falls when unsupported. */
  falls: boolean;
  /** Needs a solid or matching block below. */
  rooted: boolean;
  leaves: boolean;
  /** Friction of the surface. */
  slip: number;
  /** How much of their speed people keep who walk on it. */
  mire: number;
  /** Colour used by the map and by distant terrain. */
  mean: number[];
}

export const BLOCKS: BlockDef[] = [];
export const BY_KEY = new Map<string, BlockDef>();

type Opts = Partial<Omit<BlockDef, 'tex' | 'drops' | 'id' | 'key' | 'name'>> & { tex?: string | string[]; drops?: Drop[] | ((state: number) => Drop[]) };

function def(key: string, name: string, o: Opts): number {
  const id = BLOCKS.length;
  const kind = o.kind ?? 'cube';
  const drops = o.drops ?? [[key, 1] as Drop];
  const b: BlockDef = {
    id, key, name, kind,
    solid: o.solid ?? (kind === 'cube' || kind === 'model' || kind === 'glass'),
    opaque: o.opaque ?? kind === 'cube',
    tex: faces(o.tex),
    hardness: o.hardness ?? 1,
    tool: o.tool ?? null,
    tier: o.tier ?? 0,
    light: o.light ?? [0, 0],
    glows: o.glows,
    chills: o.chills,
    absorb: o.absorb ?? 0,
    sound: o.sound ?? 'stone',
    drops: typeof drops === 'function' ? drops : () => drops,
    model: o.model,
    replaceable: o.replaceable ?? (kind === 'air' || kind === 'fluid'),
    falls: o.falls ?? false,
    rooted: o.rooted ?? kind === 'plant',
    leaves: o.leaves ?? false,
    slip: o.slip ?? 0.6,
    mire: o.mire ?? 1,
    mean: [0.5, 0.5, 0.5],
  };
  BLOCKS.push(b);
  BY_KEY.set(key, b);
  return id;
}

// ------------------------------------------------------------------ registry

export const AIR = def('air', 'Air', { kind: 'air', hardness: 0 });

// ground
export const STONE = def('stone', 'Fellstone', { tex: 'stone', hardness: 1.5, tool: 'pick', tier: 1, drops: [['rubble', 1]] });
/** What the bastions of the Nether are built of, as states of slate: 1 as it was found, then as masonry, cracked, polished, and with gold in it. */
export const BLACK = ['slate', 'blackstone', 'blackstone_bricks', 'cracked_blackstone', 'polished_blackstone', 'gilded_blackstone'] as const;
export const SLATE = def('slate', 'Deep Slate', { tex: 'slate', hardness: 2.6, tool: 'pick', tier: 1, drops: (s) => (s === 5 ? [['gilded_blackstone', 1], ['gold_nugget', 2, 0.1]] : [[BLACK[s] ?? 'slate', 1]]) });
export const DIRT = def('dirt', 'Loam', { tex: 'dirt', hardness: 0.5, tool: 'shovel', sound: 'dirt' });
export const TURF = def('turf', 'Turf', { tex: ['grass_ground', 'dirt', 'dirt'], hardness: 0.6, tool: 'shovel', sound: 'grass', drops: [['dirt', 1]] });
export const SNOWTURF = def('snowturf', 'Snowy Turf', { tex: ['snow', 'dirt', 'dirt'], hardness: 0.6, tool: 'shovel', sound: 'snow', drops: [['dirt', 1]] });
export const SAND = def('sand', 'Sand', { tex: 'sand', hardness: 0.5, tool: 'shovel', sound: 'sand', falls: true });
export const SANDSTONE = def('sandstone', 'Sandstone', { tex: 'sandstone', hardness: 0.9, tool: 'pick', tier: 1 });
export const REDSAND = def('redsand', 'Red Sand', { tex: 'redsand', hardness: 0.5, tool: 'shovel', sound: 'sand', falls: true });
export const REDROCK = def('redrock', 'Canyon Rock', { tex: 'redrock', hardness: 1.2, tool: 'pick', tier: 1 });
export const OCHRE = def('ochre', 'Ochre Rock', { tex: 'ochre', hardness: 1.2, tool: 'pick', tier: 1 });
export const GRAVEL = def('gravel', 'River Gravel', { tex: 'gravel', hardness: 0.6, tool: 'shovel', sound: 'gravel', falls: true, drops: [['gravel', 1], ['flint', 1, 0.18]] });
export const SNOW = def('snow', 'Packed Snow', { tex: 'snow', hardness: 0.3, tool: 'shovel', sound: 'snow' });
export const ICE = def('ice', 'Ice', { tex: 'ice', hardness: 0.5, tool: 'pick', sound: 'glass', slip: 0.96, drops: [] });
export const CLAY = def('clay', 'Clay', { tex: 'clay', hardness: 0.6, tool: 'shovel', sound: 'dirt', drops: [['clay_lump', 4]] });
/** Moss state: 1 = sculk, which grows where it is dark and quiet. */
export const MOSS = def('moss', 'Moss', { tex: 'moss', hardness: 0.4, tool: 'hoe', sound: 'grass', chills: (s) => (s === 1 ? 3 : 0), drops: (s) => (s === 1 ? [] : [['moss', 1]]) });
export const LITTER = def('litter', 'Forest Floor', { tex: ['forest_floor', 'dirt', 'dirt'], hardness: 0.5, tool: 'shovel', sound: 'dirt', drops: [['dirt', 1]] });
export const BASALT = def('basalt', 'Basalt', { tex: 'basalt', hardness: 1.6, tool: 'pick', tier: 1 });
export const ROOTROCK = def('rootrock', 'Rootrock', { tex: 'basalt', hardness: Infinity, drops: [] });

const LOW_TOP = (top: string) => () => [box([0, 0, 0], [16, 15, 16], [top, 'dirt', 'dirt'])];
export const TILLED = def('tilled', 'Tilled Soil', { kind: 'model', tex: ['farmland', 'dirt', 'dirt'], hardness: 0.6, tool: 'shovel', sound: 'dirt', drops: [['dirt', 1]], model: LOW_TOP('farmland') });
export const PATH = def('path', 'Trodden Path', { kind: 'model', tex: ['path', 'dirt', 'dirt'], hardness: 0.6, tool: 'shovel', sound: 'dirt', drops: [['dirt', 1]], model: LOW_TOP('path') });

// fluids: state 0 = source, 1..7 = flow distance, bit 3 (8) = falling
export const WATER = def('water', 'Water', { kind: 'fluid', hardness: Infinity, absorb: 1, sound: 'water', drops: [], replaceable: true });
export const MAGMA = def('magma', 'Magma', { kind: 'fluid', hardness: Infinity, light: [15, 0], absorb: 15, sound: 'water', drops: [], replaceable: true });

// timber
const LOG = { hardness: 2, tool: 'axe', sound: 'wood' } as const;
export const OAK_LOG = def('oak_log', 'Oak Log', { ...LOG, tex: ['rings_light', 'oak_bark', 'rings_light'] });
export const BIRCH_LOG = def('birch_log', 'Birch Log', { ...LOG, tex: ['rings_light', 'birch_bark', 'rings_light'] });
export const PINE_LOG = def('pine_log', 'Pine Log', { ...LOG, tex: ['rings_dark', 'pine_bark', 'rings_dark'] });
export const BLOSSOM_LOG = def('blossom_log', 'Blossom Log', { ...LOG, tex: ['rings_dark', 'blossom_bark', 'rings_dark'] });

const LEAF = { hardness: 0.25, tool: 'shears', sound: 'leaf', leaves: true, absorb: 2 } as const;
const leafDrops = (sapling: string, extra: Drop[] = []): Drop[] => [[sapling, 1, 0.06], ['stick', 1, 0.05], ...extra];
export const OAK_LEAVES = def('oak_leaves', 'Oak Leaves', { ...LEAF, tex: 'leaves_oak', drops: leafDrops('oak_sapling', [['apple', 1, 0.04]]) });
export const BIRCH_LEAVES = def('birch_leaves', 'Birch Leaves', { ...LEAF, tex: 'leaves_birch', drops: leafDrops('birch_sapling') });
export const PINE_LEAVES = def('pine_leaves', 'Pine Needles', { ...LEAF, tex: 'leaves_pine', drops: leafDrops('pine_sapling', [['resin', 1, 0.1]]) });
export const BLOSSOM_LEAVES = def('blossom_leaves', 'Blossom', { ...LEAF, tex: 'leaves_blossom', drops: leafDrops('blossom_sapling') });
export const MAPLE_LEAVES = def('maple_leaves', 'Maple Leaves', { ...LEAF, tex: 'leaves_maple', drops: leafDrops('maple_sapling') });

const PLANK = { hardness: 2, tool: 'axe', sound: 'wood' } as const;
export const OAK_PLANKS = def('oak_planks', 'Oak Planks', { ...PLANK, tex: 'oak_planks' });
export const BIRCH_PLANKS = def('birch_planks', 'Birch Planks', { ...PLANK, tex: 'birch_planks' });
export const PINE_PLANKS = def('pine_planks', 'Pine Planks', { ...PLANK, tex: 'pine_planks' });
export const BLOSSOM_PLANKS = def('blossom_planks', 'Blossom Planks', { ...PLANK, tex: 'blossom_planks' });

// masonry
const MASON = { hardness: 2, tool: 'pick', tier: 1 } as const;
export const RUBBLE = def('rubble', 'Rubble', { ...MASON, tex: 'rubble' });
export const MOSSY_RUBBLE = def('mossy_rubble', 'Mossy Rubble', { ...MASON, tex: 'mossy_rubble' });
export const ASHLAR = def('ashlar', 'Ashlar', { ...MASON, tex: 'ashlar', drops: (s) => [[s === 1 ? 'chiseled_bricks' : 'ashlar', 1]] });
/** Bricks state: 1 = of the Nether. */
export const BRICK = def('brick', 'Clay Bricks', { ...MASON, tex: 'brick', drops: (s) => [[s === 1 ? 'nether_bricks' : 'brick', 1]] });
export const PLASTER = def('plaster', 'Limewash', { ...MASON, hardness: 1, tex: 'plaster' });
export const ROOF_TILE = def('roof_tile', 'Roof Tiles', { ...MASON, hardness: 1.2, tex: 'roof_tile' });
export const ROOF_SLATE = def('roof_slate', 'Slate Shingles', { ...MASON, hardness: 1.2, tex: 'roof_slate' });
export const THATCH = def('thatch', 'Thatch', { tex: 'thatch', hardness: 0.6, tool: 'hoe', sound: 'grass' });
/** Glass state: 1 to 8 = stained in the colours of the dyes, 9 = the magenta of the cities in the End. */
export const GLASS = def('glass', 'Glass', { kind: 'glass', opaque: false, tex: 'ice', hardness: 0.3, sound: 'glass', drops: [] });

export const WOOL = def('wool', 'Wool', { tex: 'wool', hardness: 0.8, tool: 'shears', sound: 'cloth', drops: (s) => [[`wool_${DYES[s & 7]![0]}`, 1]] });

// ores and minerals
const ORE = { hardness: 3, tool: 'pick' } as const;
/** Coal ore state: 1 = quartz in netherrack, 2 = gold in it. */
export const COAL_ORE = def('coal_ore', 'Coal Ore', { ...ORE, tex: 'coal_ore', tier: 1, drops: (s) => (s === 1 ? [['quartz', 1]] : s === 2 ? [['gold_nugget', 2], ['gold_nugget', 1, 0.8], ['gold_nugget', 1, 0.6], ['gold_nugget', 1, 0.4], ['gold_nugget', 1, 0.2]] : [['coal', 1], ['coal', 1, 0.35]]) });
export const COPPER_ORE = def('copper_ore', 'Copper Ore', { ...ORE, tex: 'copper_ore', tier: 1, drops: [['raw_copper', 2]] });
export const IRON_ORE = def('iron_ore', 'Iron Ore', { ...ORE, tex: 'iron_ore', tier: 2, drops: [['raw_iron', 1]] });
/** Diamonds. They were called aurorite once, and still are in saved worlds. */
export const AURORITE_ORE = def('aurorite_ore', 'Diamond Ore', { ...ORE, hardness: 4, tex: 'aurorite_ore', tier: 3, light: [0, 6], drops: [['aurorite', 1]] });
export const COPPER_BLOCK = def('copper_block', 'Copper Block', { tex: 'metal', hardness: 3, tool: 'pick', tier: 1, sound: 'metal' });
/** Iron block state: 1 = of gold, 2 = of netherite. */
export const IRON_BLOCK = def('iron_block', 'Iron Block', { tex: 'metal', hardness: 4, tool: 'pick', tier: 2, sound: 'metal', drops: (s) => [[s === 2 ? 'netherite_block' : s === 1 ? 'gold_block' : 'iron_block', 1]] });
export const AURORITE_BLOCK = def('aurorite_block', 'Diamond Block', { tex: 'crystal', hardness: 5, tool: 'pick', tier: 3, sound: 'glass', light: [0, 11] });

// furniture
/** Freestanding workstations. Low two bits face the player. None has a world inventory:
 * even the Ender chest opens the player's own slots, out of reach of hoppers. A bell that gets a signal is a state of its own. */
const STATIONS = ['workbench', 'smithing_table', 'ender_chest', 'lodestone', 'lectern', 'loom', 'stonecutter', 'fletching_table', 'bell', 'bell'] as const;
/** Which of them a bell is that gets a signal. */
export const TOLLED = 9;
export const WORKBENCH = def('workbench', 'Workbench', {
  kind: 'model', tex: ['oak_planks', 'oak_bark', 'oak_planks'], hardness: 2, tool: 'axe', sound: 'wood',
  chills: (s) => s >> 2 === 2 ? 7 : 0,
  drops: (s) => s >> 2 === 2 ? [['obsidian', 8]] : [[STATIONS[s >> 2] ?? 'workbench', 1]],
  model: (s) => rotateBoxes([null, W.SMITHY, W.ENDER_CHEST, W.LODESTONE, J.LECTERN, J.LOOM, J.STONECUTTER, J.FLETCHING, J.BELFRY, J.BELFRY][s >> 2] ?? [
    box([0, 12, 0], [16, 16, 16], 'oak_planks'), box([1, 0, 1], [4, 12, 4], 'pine_planks'), box([12, 0, 1], [15, 12, 4], 'pine_planks'),
    box([1, 0, 12], [4, 12, 15], 'pine_planks'), box([12, 0, 12], [15, 12, 15], 'pine_planks'), box([2, 3, 2], [14, 4.5, 14], 'birch_planks'),
    box([2, 9.5, 14.2], [14, 12, 15.2], 'pine_planks'), box([9, 16, 3], [14, 17, 7], 'metal'), box([10.5, 17, 4], [12.5, 18.5, 6], 'metal'),
    box([2, 16, 9.5], [10, 16.6, 10.6], 'pine_planks'), box([2, 16, 9.2], [4.4, 17.2, 10.9], 'metal'), box([4, 4.5, 5], [9, 8, 11], 'thatch'),
  ], s & 3),
});
export const KILN = def('kiln', 'Kiln', {
  kind: 'model', tex: ['ashlar', 'rubble', 'ashlar'], hardness: 3.5, tool: 'pick', tier: 1, glows: (s) => (s & KILN_LIT_STATE ? 13 : 0),
  model: (s) => rotateBoxes([
    box([0, 0, 0], [16, 4, 16], 'ashlar'), box([0, 4, 0], [4, 12, 16], 'brick'), box([12, 4, 0], [16, 12, 16], 'brick'), box([4, 4, 0], [12, 12, 6], 'brick'),
    box([0, 12, 0], [16, 16, 16], 'ashlar'), box([4, 10.5, 13], [12, 12, 16], 'ashlar'),
    box([4.5, 4, 7], [7, 6, 14], 'pine_bark'), box([9, 4, 7.5], [11.5, 6, 13], 'pine_bark'), box([5.5, 6, 8.5], [10.5, 7.6, 11], 'pine_bark'),
    ...(s & 4 ? [box([4, 4, 6], [12, 5, 15], 'coal_ore', { glow: 2 })] : [box([4, 4, 6], [12, 4.6, 15], 'basalt')]),
  ], s & 3),
});
export const KILN_LIT_STATE = 4;
/** Crate state: bits 0-1 facing, above that 0 = a crate, 1 = a shulker box, and more for its colours: 2 to 9 are the dyes. What is in a shulker box stays in it, see Sim.spillCrate, so it has no drops here. */
export const CRATE = def('crate', 'Crate', {
  kind: 'model', tex: 'pine_planks', hardness: 2.5, tool: 'axe', sound: 'wood', drops: (s) => (s >> 2 ? [] : [['crate', 1]]),
  model: (s) => rotateBoxes(s >> 2 ? W.shulkerBox((s >> 2) - 1) : [
    box([1, 0, 1], [15, 10, 15], 'pine_planks'), box([0.6, 10, 0.6], [15.4, 14, 15.4], 'oak_planks'),
    box([2.5, 0, 0.6], [4.5, 10, 15.4], 'metal'), box([11.5, 0, 0.6], [13.5, 10, 15.4], 'metal'),
    box([2.5, 10, 0.3], [4.5, 14.3, 15.7], 'metal'), box([11.5, 10, 0.3], [13.5, 14.3, 15.7], 'metal'), box([7, 8, 15], [9, 11.5, 16], 'metal'),
  ], s & 3),
});
/** Torch state: 0 = standing, 1..4 = leaning from the wall at facing (state - 1). */
export const TORCH = def('torch', 'Torch', {
  kind: 'model', solid: false, tex: 'pine_planks', hardness: 0, sound: 'wood', light: [14, 0], rooted: false,
  model: (s) => (s === 0
    ? [box([7.1, 0, 7.1], [8.9, 9, 8.9], 'pine_bark'), box([6.6, 8.4, 6.6], [9.4, 11.4, 9.4], 'thatch', { glow: 1 })]
    : rotateBoxes([box([7.1, 3, 0], [8.9, 5, 2.4], 'pine_bark'), box([7.1, 3.4, 1.8], [8.9, 12, 3.6], 'pine_bark'), box([6.6, 11.4, 1.3], [9.4, 14.4, 4.1], 'thatch', { glow: 1 })], s - 1)),
});
export const LANTERN = def('lantern', 'Copper Lantern', {
  kind: 'model', tex: 'metal', hardness: 1.5, tool: 'pick', sound: 'metal', glows: (s) => (s & 2 ? 0 : 15), chills: (s) => (s & 2 ? 10 : 0), drops: (s) => [[s & 2 ? 'soul_lantern' : 'lantern', 1]],
  model: (s) => {
    const y = s & 1 ? 3 : 0; // hangs when state bit 0 is set, and the fire of souls is in it with bit 1
    if (s & 2) return [
      box([4.5, y, 4.5], [11.5, y + 1.2, 11.5], 'metal', { tint: DARK }), box([5.6, y + 1.2, 5.6], [10.4, y + 7.4, 10.4], 'crystal', { glow: 4 }), ...[4.8, 10.2].flatMap((x) => [4.8, 10.2].map((z) => box([x, y + 1.2, z], [x + 1, y + 7.4, z + 1], 'metal', { tint: DARK }))),
      box([4.2, y + 7.4, 4.2], [11.8, y + 9, 11.8], 'metal', { tint: DARK }), box([6, y + 9, 6], [10, y + 11, 10], 'metal', { tint: DARK }), ...(s & 1 ? [box([7.4, 14, 7.4], [8.6, 16, 8.6], 'metal', { tint: DARK })] : []),
    ];
    const b = [
      box([4.5, y, 4.5], [11.5, y + 1.2, 11.5], 'metal', { tint: 1 }), box([5.4, y + 1.2, 5.4], [10.6, y + 8, 10.6], 'crystal', { glow: 3 }),
      box([4.8, y + 1.2, 4.8], [5.8, y + 8, 5.8], 'metal', { tint: 1 }), box([10.2, y + 1.2, 4.8], [11.2, y + 8, 5.8], 'metal', { tint: 1 }),
      box([4.8, y + 1.2, 10.2], [5.8, y + 8, 11.2], 'metal', { tint: 1 }), box([10.2, y + 1.2, 10.2], [11.2, y + 8, 11.2], 'metal', { tint: 1 }),
      box([4.2, y + 8, 4.2], [11.8, y + 9.4, 11.8], 'metal', { tint: 1 }), box([6, y + 9.4, 6], [10, y + 11, 10], 'metal', { tint: 1 }),
    ];
    if (s & 1) b.push(box([7.4, 14, 7.4], [8.6, 16, 8.6], 'metal'));
    return b;
  },
});
/** Glow crystal state: 1 to 6 = an end rod that points to +x -x +y -y +z -z, from 8 on the head of a dragon, bits 0-1 facing, bit 2 on a wall. */
export const GLOWCRYSTAL = def('glowcrystal', 'Glow Crystals', {
  kind: 'model', solid: false, tex: 'crystal', hardness: 0.6, tool: 'pick', sound: 'glass', light: [0, 12], glows: (s) => (s && s < 8 ? 9 : 0), chills: (s) => (s ? (s < 8 ? 10 : 0) : 12), rooted: true,
  drops: (s) => (s ? [[s < 8 ? 'end_rod' : 'dragon_head', 1]] : [['crystal_shard', 2], ['crystal_shard', 1, 0.5]]),
  model: (s) => s ? (s < 8 ? aimBoxes(W.END_ROD, s - 1) : W.dragonHead(s)) : [
    box([6, 0, 6], [9.5, 13, 9.5], 'crystal', { glow: 4 }), box([10, 0, 7], [12.5, 8, 9.6], 'crystal', { glow: 4 }), box([3, 0, 8], [5.6, 9, 10.6], 'crystal', { glow: 4 }),
    box([7, 0, 11], [9, 6, 13], 'crystal', { glow: 4 }), box([8, 0, 3], [10.2, 7, 5.2], 'crystal', { glow: 4 }), box([4, 0, 4], [5.6, 4.6, 5.6], 'crystal', { glow: 4 }),
  ],
});
export const LADDER = def('ladder', 'Ladder', {
  kind: 'model', solid: false, tex: 'oak_planks', hardness: 0.5, tool: 'axe', sound: 'wood',
  model: (s) => rotateBoxes([
    box([2, 0, 0], [4, 16, 1.8], 'oak_planks'), box([12, 0, 0], [14, 16, 1.8], 'oak_planks'),
    ...[1.5, 5.5, 9.5, 13.5].map((y) => box([1.4, y, 0.6], [14.6, y + 1.5, 2.4], 'pine_planks')),
  ], s & 3),
});
/** Door state: bits 0-1 facing, bit 2 open, bit 3 upper half. */
export const DOOR = def('door', 'Oak Door', {
  kind: 'model', tex: 'oak_planks', hardness: 3, tool: 'axe', sound: 'wood', drops: (s) => (s & 8 ? [] : [['door', 1]]),
  model: woodDoor('pine_planks', 'oak_planks'),
});
function woodDoor(rail: string, field: string) {
  return (s: number): ModelBox[] => {
    const up = (s & 8) !== 0, facing = ((s & 3) + (s & 4 ? 1 : 0)) & 3;
    const b = up
      ? [box([0, 0, 0], [3, 16, 3], rail), box([13, 0, 0], [16, 16, 3], rail), box([3, 12.5, 0], [13, 16, 3], rail), box([3, 0, 0.5], [13, 5, 2.5], field), box([7.2, 5, 0.6], [8.8, 12.5, 2.4], rail), box([3, 8, 0.6], [13, 9.4, 2.4], rail)]
      : [box([0, 0, 0], [3, 16, 3], rail), box([13, 0, 0], [16, 16, 3], rail), box([3, 0, 0], [13, 3, 3], rail), box([3, 3, 0.5], [13, 16, 2.5], field), box([13.6, 14, 3], [15, 15.4, 4.2], 'metal'), box([13.6, 14, -1.2], [15, 15.4, 0], 'metal')];
    return rotateBoxes(b, facing);
  };
}
const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** The sides on which a fence goes on: +x -x +z -z. */
export const fenceArms = (link: Link): boolean[] => WAYS.map(([dx, dz]) => { const n = BLOCKS[idOf(link(dx, 0, dz))]!; return FENCES.has(n.id) || GATES.has(n.id) || n.opaque; });
function woodFence(tex: string, cap: string) {
  return (_s: number, link: Link): ModelBox[] => {
    const b = [box([6, 0, 6], [10, 16, 10], tex), box([5.6, 15, 5.6], [10.4, 16.6, 10.4], cap)], [px, nx, pz, nz] = fenceArms(link);
    for (const y of [5, 11]) {
      if (px) b.push(box([10, y, 7], [16, y + 2.6, 9], tex));
      if (nx) b.push(box([0, y, 7], [6, y + 2.6, 9], tex));
      if (pz) b.push(box([7, y, 10], [9, y + 2.6, 16], tex));
      if (nz) b.push(box([7, y, 0], [9, y + 2.6, 6], tex));
    }
    return b;
  };
}
export const FENCE = def('fence', 'Oak Fence', { kind: 'model', tex: 'oak_planks', hardness: 2, tool: 'axe', sound: 'wood', model: woodFence('oak_planks', 'pine_planks') });
/** Bed state: bits 0-1 facing (towards the pillow), bit 2 = head half. */
export const BED = def('bed', 'Bedroll', {
  kind: 'model', tex: ['wool', 'pine_planks', 'pine_planks'], hardness: 0.4, tool: 'axe', sound: 'wood', drops: (s) => (s & 4 ? [] : [['bed', 1]]),
  model: (s) => rotateBoxes(s & 4
    ? [box([0, 2, 0], [16, 5, 16], 'pine_planks'), box([1, 5, 0], [15, 8, 15], 'wool', { tint: 10 }), box([2, 8, 8], [14, 10.4, 14], 'wool', { tint: 10 }), box([0, 0, 13], [3, 12, 16], 'pine_planks'), box([13, 0, 13], [16, 12, 16], 'pine_planks'), box([3, 5, 14.4], [13, 11, 15.6], 'oak_planks'), box([0.5, 5, 0], [15.5, 8.8, 5], 'wool', { tint: 12 })]
    : [box([0, 2, 0], [16, 5, 16], 'pine_planks'), box([1, 5, 1], [15, 8, 16], 'wool', { tint: 10 }), box([0.5, 5, 1.6], [15.5, 8.8, 16], 'wool', { tint: 12 }), box([0, 0, 0], [3, 7.5, 3], 'pine_planks'), box([13, 0, 0], [16, 7.5, 3], 'pine_planks')], s & 3),
});

// slabs (state 0 bottom, 1 top) and stairs (state bits 0-1 facing, bit 2 upside down)
const SHAPED: [string, string, string, Opts][] = [
  ['oak', 'Oak', 'oak_planks', PLANK], ['pine', 'Pine', 'pine_planks', PLANK], ['ashlar', 'Ashlar', 'ashlar', MASON], ['rubble', 'Rubble', 'rubble', MASON],
  ['roof_tile', 'Roof Tile', 'roof_tile', MASON], ['roof_slate', 'Slate Shingle', 'roof_slate', MASON], ['thatch', 'Thatch', 'thatch', { hardness: 0.6, tool: 'hoe', sound: 'grass' }],
];
export const SLABS: number[] = [];
export const STAIRS: number[] = [];
/** Slabs, stairs and walls of clay bricks are of something else where these three bits of their state, from this one on, say so. */
const OTHERLY = { slab: 1, stairs: 3, wall: 0 } as const;
/** What that is: what their keys and names begin with, the material and its tint, and the state of the whole block they are cut from. */
export const CUTS = [
  { key: 'brick', name: 'Brick', tex: 'brick', tint: 0, whole: 'brick' },
  { key: 'nether_brick', name: 'Nether Brick', tex: 'nether_brick', tint: 0, whole: 'nether_bricks' },
  { key: 'blackstone_brick', name: 'Polished Blackstone Brick', tex: 'ashlar', tint: BLACKBRICK, whole: 'blackstone_bricks' },
  { key: 'blackstone', name: 'Blackstone', tex: 'stone', tint: BLACKSTONE, whole: 'blackstone' },
  { key: 'purpur', name: 'Purpur', tex: 'purpur', tint: 0, whole: 'purpur' },
  { key: 'end_brick', name: 'End Stone Brick', tex: 'ashlar', tint: PALE, whole: 'end_bricks' },
] as const;
const cutOf = (s: number, what: keyof typeof OTHERLY) => CUTS[(s >> OTHERLY[what]) & 7] ?? CUTS[0];
function shapes(key: string, name: string, tex: string, o: Opts) {
  const own = key === 'brick', drops = (what: 'slab' | 'stairs') => (s: number): Drop[] => [[`${own ? cutOf(s, what).key : key}_${what}`, 1]], look = (s: number, what: 'slab' | 'stairs'): [string, Partial<ModelBox>?] => { if (!own) return [tex]; const c = cutOf(s, what); return [c.tex, c.tint ? { tint: c.tint } : {}]; };
  SLABS.push(def(`${key}_slab`, `${name} Slab`, { ...o, kind: 'model', tex, drops: drops('slab'), model: (s) => [s & 1 ? box([0, 8, 0], [16, 16, 16], ...look(s, 'slab')) : box([0, 0, 0], [16, 8, 16], ...look(s, 'slab'))] }));
  STAIRS.push(def(`${key}_stairs`, `${name} Stairs`, {
    ...o, kind: 'model', tex, drops: drops('stairs'),
    model: (s) => { const t = look(s, 'stairs'); return rotateBoxes(s & 4 ? [box([0, 8, 0], [16, 16, 16], ...t), box([0, 0, 0], [16, 8, 8], ...t)] : [box([0, 0, 0], [16, 8, 16], ...t), box([0, 8, 0], [16, 16, 8], ...t)], s & 3); },
  }));
}
for (const s of SHAPED) shapes(...s);

export const SNOW_LAYER = def('snow_layer', 'Snow Cover', { kind: 'model', solid: false, tex: 'snow', hardness: 0.1, tool: 'shovel', sound: 'snow', replaceable: true, rooted: true, drops: [], model: () => [box([0, 0, 0], [16, 2, 16], 'snow')] });
/** Offsets of the ribs along each side of a cactus, in sixteenths; the vegetation system plants spines on them. */
export const CACTUS_RIBS = [3.4, 7, 10.6] as const;
export const CACTUS = def('cactus', 'Barrel Cactus', {
  kind: 'model', tex: 'leather', hardness: 0.4, sound: 'cloth', rooted: true,
  model: () => [box([3.2, 0, 3.2], [12.8, 15.7, 12.8], 'leather', { tint: 4 }), ...CACTUS_RIBS.flatMap((o) => [box([2, 0, o], [14, 16, o + 2], 'leather', { tint: 3 }), box([o, 0, 2], [o + 2, 16, 14], 'leather', { tint: 3 })])],
});

// plants are drawn by the vegetation system, not by the chunk mesh
const PLANT = { kind: 'plant', solid: false, opaque: false, hardness: 0, sound: 'grass' } as const;
export const TALLGRASS = def('tallgrass', 'Tall Grass', { ...PLANT, replaceable: true, drops: [['seeds', 1, 0.2]] });
export const FERN = def('fern', 'Fern', { ...PLANT, replaceable: true, drops: [['seeds', 1, 0.1]] });
export const DRYGRASS = def('drygrass', 'Dry Grass', { ...PLANT, replaceable: true, drops: [['stick', 1, 0.15]] });
export const REED = def('reed', 'Reeds', { ...PLANT, drops: [['reed', 1]] });
/** Flower species live in the state byte. */
export const FLOWERS = ['Field Poppy', 'Cornflower', 'Oxeye Daisy', 'Buttercup', 'Meadow Violet', 'Fireweed', 'Lavender'] as const;
export const FLOWER = def('flower', 'Wildflower', { ...PLANT, drops: (s) => [[`flower_${s}`, 1]] });
export const MUSHROOM = def('mushroom', 'Fell Mushroom', { ...PLANT, light: [0, 0], drops: [['mushroom', 1]] });
/** Berry bush state: 0..3 growth, 3 = ripe. */
export const BERRYBUSH = def('berrybush', 'Bramble', { ...PLANT, hardness: 0.2, sound: 'leaf', drops: (s) => (s >= 3 ? [['berries', 3]] : [['berries', 1, 0.3]]) });
/** Whatever is sown, all of it under one number: how far it has grown is in the lower three bits of its state, which of these it is in the next three. */
export const CROPS = ['wheat', 'carrots', 'potatoes', 'beetroots', 'nether_wart', 'pumpkin_stem', 'melon_stem', 'cocoa'] as const;
export type Crop = (typeof CROPS)[number];
/** How far each of them grows. */
const GROWN: Record<Crop, number> = { wheat: 7, carrots: 7, potatoes: 7, beetroots: 3, nether_wart: 3, pumpkin_stem: 7, melon_stem: 7, cocoa: 2 };
const NAMED: Record<Crop, string> = { wheat: 'Wheat', carrots: 'Carrots', potatoes: 'Potatoes', beetroots: 'Beetroots', nether_wart: 'Nether Wart', pumpkin_stem: 'Pumpkin Stem', melon_stem: 'Melon Stem', cocoa: 'Cocoa' };
/** Two for sure and up to three more, as with everything that is sown again as it is. */
const several = (key: string, n: number): Drop[] => [[key, n], ...[0, 1, 2].map((): Drop => [key, 1, 4 / 7])];
export const WHEAT = def('wheat', 'Wheat', { ...PLANT, drops: (s) => {
  const age = s & 7, what = CROPS[(s >> 3) & 7]!, ripe = age >= GROWN[what];
  switch (what) {
    case 'carrots': return ripe ? several('carrot', 2) : [['carrot', 1]];
    case 'potatoes': return ripe ? [...several('potato', 2), ['poisonous_potato', 1, 0.02]] : [['potato', 1]];
    case 'beetroots': return ripe ? [['beetroot', 1], ...several('beetroot_seeds', 1)] : [['beetroot_seeds', 1]];
    case 'nether_wart': return ripe ? [['nether_wart', 2], ['nether_wart', 1, 0.5], ['nether_wart', 1, 0.5]] : [['nether_wart', 1]];
    case 'cocoa': return [['cocoa_beans', ripe ? 3 : 1]];
    case 'pumpkin_stem': case 'melon_stem': return [0, 1, 2].map((): Drop => [what === 'pumpkin_stem' ? 'pumpkin_seeds' : 'melon_seeds', 1, ((s & 64 ? 7 : age) + 1) / 15]);
    default: return ripe ? [['wheat', 1], ['wheat', 1, 0.4], ['seeds', 2]] : [['seeds', 1]];
  }
} });
/** One of those, so far grown. Cocoa hangs on a trunk, and what it hangs on is behind it: `f` is where it looks. */
export const crop = (what: Crop, age = 0, f = 0): number => voxel(WHEAT, (CROPS.indexOf(what) << 3) | age | (what === 'cocoa' ? f << 6 : 0));
/** What one sows to get it. */
export const SOWN: Record<Crop, string> = { wheat: 'seeds', carrots: 'carrot', potatoes: 'potato', beetroots: 'beetroot_seeds', nether_wart: 'nether_wart', pumpkin_stem: 'pumpkin_seeds', melon_stem: 'melon_seeds', cocoa: 'cocoa_beans' };
/** What birds peck at. */
export const SEEDS: readonly string[] = ['seeds', 'beetroot_seeds', 'pumpkin_seeds', 'melon_seeds'];
/** Which of them this is, or null. */
export const cropOf = (v: number): Crop | null => ((v & 255) === WHEAT ? CROPS[(v >> 11) & 7]! : null);
/** The fruit that a stem has borne lies on this side of it (as in FACING), or -1 if there is none. */
export const bears = (v: number): number => ((v & 255) === WHEAT && (((v >> 11) & 7) === 5 || ((v >> 11) & 7) === 6) && (v >> 14) & 1 ? (v >> 8) & 3 : -1);
/** A stem bent towards its fruit. */
export const bearing = (v: number, f: number): number => (v & 0x38ff) | ((64 | f) << 8);
/** How far it has grown, and how far it can. */
export const growth = (v: number): readonly [age: number, of: number] => { const what = cropOf(v); return what ? [bears(v) < 0 ? (v >> 8) & 7 : 7, GROWN[what]] : [(v >> 8) & 3, 3]; };
/** Can it be brought in? */
export const ripe = (v: number): boolean => { const [age, of] = growth(v); return age >= of; };
/** What a crop or a bramble turns into as it goes on growing by `n`, or null if it is grown. */
export const ripens = (v: number, n = 1): number | null => {
  if ((v & 255) !== WHEAT && (v & 255) !== BERRYBUSH) return null;
  const [age, of] = growth(v); return age >= of ? null : v + (Math.min(n, of - age) << 8);
};
/** The same where bees and bumblebees have been: neither wart nor cocoa waits for them. */
export const pollinated = (v: number): number | null => { const what = cropOf(v); return what === 'nether_wart' || what === 'cocoa' ? null : ripens(v); };
export const SAPLING_KINDS = ['oak', 'birch', 'pine', 'blossom', 'maple'] as const;
export const SAPLING = def('sapling', 'Sapling', { ...PLANT, drops: (s) => [[`${SAPLING_KINDS[s] ?? 'oak'}_sapling`, 1]] });

// ------------------------------------------------------------------ thrum: signals and the machines they drive

/** Boxes glow with a signal of 0..15 when their glow is this much higher. */
export const THRUM_GLOW = 16;
const thrum = (level: number): Partial<ModelBox> => ({ glow: THRUM_GLOW + level });
const DARK = 6, HONEY = 7, RESIN = 8, RED = 9;
const PART = { kind: 'model', solid: false, opaque: false, hardness: 0 } as const;
const GADGET = { hardness: 2.5, tool: 'pick', tier: 1, sound: 'stone', kind: 'model' } as const;

/** Thrum ore state: 1 = gold. */
export const THRUM_ORE = def('thrum_ore', 'Thrum Ore', { ...ORE, tex: 'thrum_ore', tier: 3, drops: (s) => (s === 1 ? [['raw_gold', 1]] : [['thrum_dust', 4], ['thrum_dust', 1, 0.5]]) });
/** Dust state: bits 0-3 signal, bit 4 = a lone heap that points nowhere. */
export const DUST = def('thrum_dust', 'Thrum Dust', {
  ...PART, tex: 'thrum', sound: 'sand',
  model: (s, link) => {
    const g = thrum(s & 15), [px, nx, pz, nz] = dustArms(s, link) as [number, number, number, number], b = [box([5.6, 0, 5.6], [10.4, 0.5, 10.4], 'thrum', g), box([4.9, 0, 6.6], [11.1, 0.35, 9.4], 'thrum', g), box([6.6, 0, 4.9], [9.4, 0.35, 11.1], 'thrum', g)];
    // grains spill a little beside every line
    if (px) b.push(box([10.4, 0, 6.8], [16, 0.42, 9.2], 'thrum', g), box([12.2, 0, 6.2], [13.6, 0.3, 6.9], 'thrum', g), box([14.1, 0, 9.1], [15.1, 0.3, 9.8], 'thrum', g));
    if (nx) b.push(box([0, 0, 6.8], [5.6, 0.42, 9.2], 'thrum', g), box([2.2, 0, 9.1], [3.7, 0.3, 9.8], 'thrum', g), box([0.8, 0, 6.1], [1.8, 0.3, 6.9], 'thrum', g));
    if (pz) b.push(box([6.8, 0, 10.4], [9.2, 0.42, 16], 'thrum', g), box([9.1, 0, 12.3], [9.8, 0.3, 13.7], 'thrum', g), box([6.2, 0, 14.2], [6.9, 0.3, 15.1], 'thrum', g));
    if (nz) b.push(box([6.8, 0, 0], [9.2, 0.42, 5.6], 'thrum', g), box([6.2, 0, 2.3], [6.9, 0.3, 3.8], 'thrum', g), box([9.1, 0, 0.9], [9.8, 0.3, 1.8], 'thrum', g));
    if (px === 2) b.push(box([15.58, 0, 6.8], [16, 16, 9.2], 'thrum', g));
    if (nx === 2) b.push(box([0, 0, 6.8], [0.42, 16, 9.2], 'thrum', g));
    if (pz === 2) b.push(box([6.8, 0, 15.58], [9.2, 16, 16], 'thrum', g));
    if (nz === 2) b.push(box([6.8, 0, 0], [9.2, 16, 0.42], 'thrum', g));
    return b;
  },
});
export const THRUM_BLOCK = def('thrum_block', 'Thrum Block', { tex: 'thrum', hardness: 5, tool: 'pick', tier: 1, sound: 'glass' });
/** As a torch, bit 3 = gone out. */
export const THRUM_TORCH = def('thrum_torch', 'Thrum Torch', {
  ...PART, tex: 'pine_planks', sound: 'wood', drops: [['thrum_torch', 1]], glows: (s) => (s & 8 ? 0 : 6),
  model: (s) => {
    const g = thrum(s & 8 ? 0 : 15);
    return (s & 7) === 0
      ? [box([7.1, 0, 7.1], [8.9, 8, 8.9], 'pine_bark'), box([6.7, 7.4, 6.7], [9.3, 10.6, 9.3], 'thrum', g), box([7.3, 10.6, 7.3], [8.7, 11.6, 8.7], 'thrum', g)]
      : rotateBoxes([box([7.1, 3, 0], [8.9, 5, 2.4], 'pine_bark'), box([7.1, 3.4, 1.8], [8.9, 11, 3.6], 'pine_bark'), box([6.7, 10.4, 1.4], [9.3, 13.6, 4], 'thrum', g), box([7.3, 13.6, 2], [8.7, 14.6, 3.4], 'thrum', g)], (s & 7) - 1);
  },
});
/** Lever and button state: bits 0-2 the side they stick out to (+x -x +y -y +z -z), bit 3 on, bit 4 turned a quarter on floor or ceiling. */
const stuck = (s: number, boxes: ModelBox[]) => { const d = s & 7, b = aimBoxes(boxes, d); return s & 16 && (d === 2 || d === 3) ? rotateBoxes(b, 1) : b; };
export const LEVER = def('lever', 'Lever', {
  ...PART, hardness: 0.5, tex: 'rubble', sound: 'wood', drops: [['lever', 1]],
  model: (s) => { const k = s & 8 ? -0.75 : 0.75; return stuck(s, [box([5, 3.6, 0], [11, 12.4, 2.6], 'rubble'), box([6.2, 6.2, 2.6], [9.8, 9.8, 3.4], 'metal', { tint: DARK }), box([7.2, 7.2, 2], [8.8, 8.8, 11], 'pine_planks', { warp: ([x, y, z]) => [x, y + (z - 2) * k, z] }), box([6.8, 6.8, 9.6], [9.2, 9.2, 12], 'leather', { warp: ([x, y, z]) => [x, y + (z - 2) * k, z] })]); },
});
const button = (tex: string) => (s: number) => stuck(s, [box([5, 6, 0], [11, 10, s & 8 ? 0.9 : 2], tex)]);
export const STONE_BUTTON = def('stone_button', 'Stone Button', { ...PART, hardness: 0.5, tex: 'ashlar', drops: [['stone_button', 1]], model: button('ashlar') });
export const WOOD_BUTTON = def('wood_button', 'Wooden Button', { ...PART, hardness: 0.5, tex: 'oak_planks', sound: 'wood', drops: [['wood_button', 1]], model: button('oak_planks') });
/** Plate state: signal 0..15. */
const plate = (tex: string, tint = 0) => (s: number) => [box([1, 0, 1], [15, s ? 0.5 : 1.1, 15], tex, { tint })];
export const STONE_PLATE = def('stone_plate', 'Stone Plate', { ...PART, hardness: 0.5, tool: 'pick', tex: 'ashlar', drops: [['stone_plate', 1]], model: plate('ashlar') });
export const WOOD_PLATE = def('wood_plate', 'Wooden Plate', { ...PART, hardness: 0.5, tool: 'axe', tex: 'oak_planks', sound: 'wood', drops: [['wood_plate', 1]], model: plate('oak_planks') });
export const COPPER_PLATE = def('copper_plate', 'Copper Scale', { ...PART, hardness: 0.5, tool: 'pick', tex: 'metal', sound: 'metal', drops: [['copper_plate', 1]], model: plate('metal', 1) });
export const IRON_PLATE = def('iron_plate', 'Iron Scale', { ...PART, hardness: 0.5, tool: 'pick', tex: 'metal', sound: 'metal', drops: [['iron_plate', 1]], model: plate('metal', 2) });
const post = (x: number, z: number, level: number) => [box([x - 0.8, 2, z - 0.8], [x + 0.8, 4.6, z + 0.8], 'pine_bark'), box([x - 1.15, 4.4, z - 1.15], [x + 1.15, 6.6, z + 1.15], 'thrum', thrum(level))];
const tray = [box([0, 0, 0], [16, 2, 16], 'ashlar')];
/** Repeater state: bits 0-1 where it passes the signal on to, bits 2-3 delay, bit 4 on, bit 5 locked. */
export const REPEATER = def('repeater', 'Repeater', {
  ...PART, solid: true, tex: 'ashlar', drops: [['repeater', 1]],
  model: (s) => { const on = s & 16 ? 15 : 0, z = 10 - ((s >> 2) & 3) * 2.2; return rotateBoxes([...tray, box([7, 2, 2], [9, 2.35, 12], 'thrum', thrum(on)), ...post(8, 13, on), ...(s & 32 ? [box([2, 2, z - 1], [14, 4, z + 1], 'metal', { tint: DARK })] : post(8, z, on))], s & 3); },
});
/** Comparator state: bits 0-1 where the signal goes, bit 2 subtracts, bits 4-7 signal. */
export const COMPARATOR = def('comparator', 'Comparator', {
  ...PART, solid: true, tex: 'ashlar', drops: [['comparator', 1]],
  model: (s) => { const l = s >> 4, on = l ? 15 : 0; return rotateBoxes([...tray, box([4, 2, 3], [5.6, 2.35, 12], 'thrum', thrum(l)), box([10.4, 2, 3], [12, 2.35, 12], 'thrum', thrum(l)), box([5.6, 2, 10.4], [10.4, 2.35, 12], 'thrum', thrum(l)), ...post(4.8, 3.4, on), ...post(11.2, 3.4, on), box([7.2, 2, 12.4], [8.8, 3, 14], 'pine_bark'), box([6.85, s & 4 ? 3.4 : 2.4, 12.05], [9.15, s & 4 ? 5.6 : 3.2, 14.35], 'thrum', thrum(s & 4 ? 15 : 0))], s & 3); },
});
const beams = (tex: string, tint: number, w = 2): ModelBox[] => { const out: ModelBox[] = [], e = 16 - w; for (const a of [0, e]) for (const b of [0, e]) out.push(box([a, b, 0], [a + w, b + w, 16], tex, { tint }), box([a, w, b], [a + w, e, b + w], tex, { tint }), box([w, a, b], [e, a + w, b + w], tex, { tint })); return out; };
export const LAMP = def('thrum_lamp', 'Thrum Lamp', {
  kind: 'model', opaque: true, tex: 'metal', hardness: 0.3, sound: 'glass', glows: (s) => (s & 1 ? 15 : 0), drops: [['thrum_lamp', 1]],
  model: (s) => [...beams('metal', DARK, 1.6), box([0.7, 0.7, 0.7], [15.3, 15.3, 15.3], 'ice', s & 1 ? { glow: 3 } : { tint: 5 })],
});

/** Pistons: bits 0-2 the way they push (+x -x +y -y +z -z), bit 3 extended. The head: bits 0-2 the same, bit 3 sticky. */
const pistonBody = (long: boolean, sticky: boolean) => [
  box([0, 0, 0], [16, 16, long ? 12 : 11.9], 'rubble'), box([0, 0, 2], [16, 16, 3.4], 'metal', { tint: DARK }), box([0, 0, 9.6], [16, 16, 11], 'metal', { tint: DARK }), ...(long ? [box([6, 6, 12], [10, 10, 16], 'pine_planks')] : pistonFace(sticky)),
].map((b, i) => (i === 1 || i === 2 ? { ...b, from: [-0.02, -0.02, b.from[2]] as V3, to: [16.02, 16.02, b.to[2]] as V3 } : b));
const pistonFace = (sticky: boolean) => [box([0, 0, 12], [16, 16, sticky ? 15.3 : 16], 'oak_planks'), ...(sticky ? [box([1.2, 1.2, 15.3], [14.8, 14.8, 16], 'ice', { tint: RESIN })] : [])];
export const PISTON = def('piston', 'Piston', { ...GADGET, hardness: 1.5, tier: 0, tex: 'rubble', drops: [['piston', 1]], model: (s) => aimBoxes(pistonBody((s & 8) !== 0, false), s & 7) });
export const STICKY_PISTON = def('sticky_piston', 'Sticky Piston', { ...GADGET, hardness: 1.5, tier: 0, tex: 'rubble', drops: [['sticky_piston', 1]], model: (s) => aimBoxes(pistonBody((s & 8) !== 0, true), s & 7) });
export const PISTON_HEAD = def('piston_head', 'Piston Head', { ...GADGET, hardness: 1.5, tier: 0, tex: 'oak_planks', drops: [], model: (s) => aimBoxes([...pistonFace((s & 8) !== 0), box([6, 6, 0], [10, 10, 12], 'pine_planks')], s & 7) });
/** Holds the place of something a piston is moving; the thing itself is drawn separately. */
export const MOVING = def('moving', 'Moving Block', { kind: 'model', hardness: Infinity, tex: 'stone', drops: [], model: () => [] });
/** Watcher state: bits 0-2 the side it watches, bit 3 while it passes on that something changed there. */
export const WATCHER = def('watcher', 'Watcher', {
  ...GADGET, opaque: true, hardness: 3, tex: 'slate', drops: [['watcher', 1]],
  model: (s) => aimBoxes([box([0, 0, 0.5], [16, 16, 15], 'slate'), box([0, 0, 15], [16, 3, 16], 'ashlar'), box([0, 13, 15], [16, 16, 16], 'ashlar'), box([0, 3, 15], [3, 13, 16], 'ashlar'), box([13, 3, 15], [16, 13, 16], 'ashlar'), box([4, 6, 15], [12, 10, 15.5], 'plaster'), box([6.6, 5.6, 15.4], [9.4, 10.4, 15.8], 'crystal'), box([0, 0, 0], [16, 5, 0.5], 'ashlar'), box([0, 11, 0], [16, 16, 0.5], 'ashlar'), box([0, 5, 0], [5, 11, 0.5], 'ashlar'), box([11, 5, 0], [16, 11, 0.5], 'ashlar'), box([6, 6, 0.1], [10, 10, 0.5], 'thrum', thrum(s & 8 ? 15 : 0))], s & 7),
});
const mouth = (tex: string, a: number, rim: Partial<ModelBox>, out: number): ModelBox[] => [
  box([0, 0, 0], [16, 16, 12], tex), box([0, 0, 12], [16, a, 16], tex), box([0, 16 - a, 12], [16, 16, 16], tex), box([0, a, 12], [a, 16 - a, 16], tex), box([16 - a, a, 12], [16, 16 - a, 16], tex), box([a, a, 12], [16 - a, 16 - a, 12.4], 'basalt', { tint: DARK }),
  ...[[a - 1, a - 1, 17 - a, a], [a - 1, 16 - a, 17 - a, 17 - a], [a - 1, a, a, 16 - a], [16 - a, a, 17 - a, 16 - a]].map(([x0, y0, x1, y1]) => box([x0!, y0!, 15], [x1!, y1!, 16 + out], 'metal', rim)),
];
/** Dispenser and dropper: bits 0-2 the side of the mouth, bit 3 while a signal is on. */
export const DISPENSER = def('dispenser', 'Dispenser', { ...GADGET, opaque: true, hardness: 3.5, tex: 'rubble', drops: [['dispenser', 1]], model: (s) => aimBoxes(mouth('rubble', 5, { tint: 1 }, 0.5), s & 7) });
export const DROPPER = def('dropper', 'Dropper', { ...GADGET, opaque: true, hardness: 3.5, tex: 'rubble', drops: [['dropper', 1]], model: (s) => aimBoxes(mouth('rubble', 6.4, { tint: 2 }, 0), s & 7) });
/** Hopper state: bits 0-2 the way out (never up), bit 3 held shut by a signal. */
export const HOPPER = def('hopper', 'Hopper', {
  ...GADGET, hardness: 3, tex: 'metal', sound: 'metal', drops: [['hopper', 1]],
  model: (s) => {
    const m = (a: V3, b: V3) => box(a, b, 'metal', { tint: DARK }), d = s & 7, b = [m([0, 10, 0], [16, 11, 16]), m([0, 11, 0], [16, 16, 2]), m([0, 11, 14], [16, 16, 16]), m([0, 11, 2], [2, 16, 14]), m([14, 11, 2], [16, 16, 14]), m([4, 4, 4], [12, 10, 12])];
    return [...b, ...(d === 3 ? [m([6, 0, 6], [10, 4, 10])] : aimBoxes([m([6, 4, 12], [10, 8, 16])], d))];
  },
});
/** Chime block: bits 0-4 the note, bit 5 while a signal is on. */
export const CHIME = def('chime_block', 'Chime Block', {
  kind: 'model', opaque: true, tex: 'pine_planks', hardness: 0.8, tool: 'axe', sound: 'wood', drops: [['chime_block', 1]],
  model: () => [...beams('oak_planks', 0, 2), box([0.8, 0.8, 0.8], [15.2, 15.2, 15.2], 'pine_planks'), ...[3, 5.6, 8.2, 10.8].flatMap((x, i) => [box([x, 15.2, 3.4 + i * 0.7], [x + 1.9, 16, 12.6 - i * 0.7], 'metal', { tint: 1 }), box([x, 4 + i, 15.2], [x + 1.9, 12 - i * 0.6, 15.8], 'metal', { tint: 1 })])],
});
/** Daylight plate: bits 0-3 signal, bit 4 counts the darkness instead. */
export const DAYLIGHT = def('daylight_plate', 'Daylight Plate', {
  kind: 'model', tex: 'oak_planks', hardness: 0.2, tool: 'axe', sound: 'wood', drops: [['daylight_plate', 1]],
  model: (s) => { const t = s & 16 ? 'thrum' : 'crystal'; return [box([0, 0, 0], [16, 5.4, 16], 'oak_planks'), ...[1, 6, 11].flatMap((x) => [1, 6, 11].map((z) => box([x, 5.4, z], [x + 4, 6, z + 4], t, s & 16 ? thrum(s & 15) : {})))]; },
});
const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
/** What is written on the band around it, for each of the four sides that have one: +x -x +z -z. */
const TNT_NAME = (() => {
  const top = 10.3, low = 5.8, ink = (x0: number, y0: number, x1: number, y1: number, o: Partial<ModelBox> = {}) => box([x0, y0, 15.9], [x1, y1, 16.2], 'plaster', { tint: SHELLAC, hide: 0b101111, ...o });
  const tee = (x: number) => [ink(x, top - 1.05, x + 3.5, top), ink(x + 1.2, low, x + 2.3, top - 1.05)], a = 0.52, c = Math.cos(a), s = Math.sin(a), mid = (top + low) / 2;
  const lean = moved(([x, y, z]) => [8 + (x - 8) * c - (y - mid) * s, mid + (x - 8) * s + (y - mid) * c, z]);
  const front = [...tee(1.7), ink(6.2, low, 7.2, top), ink(8.8, low, 9.8, top), ink(7.58, mid - 2.35, 8.42, mid + 2.35, { frame: lean }), ...tee(10.8)];
  return [1, 3, 0, 2].map((facing) => rotateBoxes(front, facing));
})();
/** TNT: sixteen sticks in red paper, held together by a band. Bit 0 = about to go off. People pile it up by the hundred, so there is nothing of it behind another block. */
export const BLAST_KEG = def('blast_keg', 'TNT', {
  kind: 'model', opaque: true, tex: 'plaster', hardness: 0, sound: 'grass', drops: [['blast_keg', 1]],
  model: (_, link) => {
    const open = SIX.map(([x, y, z]) => !BLOCKS[idOf(link(x, y, z))]!.opaque), out: ModelBox[] = [], [px, nx, up, down, pz, nz] = open as [boolean, boolean, boolean, boolean, boolean, boolean];
    for (let i = 0; i < 16; i++) {
      const a = i & 3, b = i >> 2, x = a * 4, z = b * 4, seen = [px && a === 3, nx && a === 0, up, down, pz && b === 3, nz && b === 0], hide = seen.reduce((h, on, d) => (on ? h : h | (1 << d)), 0);
      if (hide !== 63) out.push(box([x || 0.01, 0, z || 0.01], [Math.min(x + 4, 15.99), 16, Math.min(z + 4, 15.99)], 'plaster', { tint: WRAPPER, cut: i * 5, grain: 1, soft: 12, hide })); // as good as the whole cell, but a stick ends where the block does
      if (up) out.push(box([x + 1.05, 15.9, z + 1.05], [x + 2.95, 16.06, z + 2.95], 'plaster', { tint: PAGE, cut: i * 7, soft: 15, hide: 0b111011 }));
    }
    if (px || nx || pz || nz) out.push(box([nx ? -0.1 : 0, 4.7, nz ? -0.1 : 0], [px ? 16.1 : 16, 11.4, pz ? 16.1 : 16], 'plaster', { tint: PAGE, hide: 0b001100 | (px ? 0 : 1) | (nx ? 0 : 2) | (pz ? 0 : 16) | (nz ? 0 : 32) }));
    [px, nx, pz, nz].forEach((on, i) => { if (on) out.push(...TNT_NAME[i]!); });
    if (!link(0, 1, 0)) out.push(box([7.6, 15.9, 7.6], [8.4, 17.7, 8.4], 'wool', { tint: DYED }), box([7.65, 17.3, 7.65], [8.35, 19.4, 8.35], 'wool', { tint: DYED, frame: moved(([x, y, z]) => [x + (y - 17.3) * 0.55, y, z + (y - 17.3) * 0.3]) }));
    return out;
  },
});

// ------------------------------------------------------------------ doors, gates and hatches

/** All that opens: bits 0-1 facing, bit 2 open, bit 4 held by a signal. Doors: bit 3 upper half. Hatches: bit 3 at the top of the cell. */
export const HELD = 16;
export const IRON_DOOR = def('iron_door', 'Iron Door', {
  kind: 'model', tex: 'metal', hardness: 5, tool: 'pick', tier: 1, sound: 'metal', drops: (s) => (s & 8 ? [] : [['iron_door', 1]]),
  model: (s) => {
    const m = (a: V3, b: V3, tint = 2) => box(a, b, 'metal', { tint }), up = (s & 8) !== 0;
    return rotateBoxes([m([0, 0, 0], [3, 16, 3]), m([13, 0, 0], [16, 16, 3]), ...(up
      ? [m([3, 13, 0], [13, 16, 3]), m([3, 0, 0], [13, 6, 3]), ...[4.4, 7.4, 10.4].map((x) => m([x, 6, 0.9], [x + 1.2, 13, 2.1], DARK))]
      : [m([3, 0, 0], [13, 2.6, 3]), m([3, 2.6, 0.5], [13, 16, 2.5]), m([4.4, 4, 0.2], [11.6, 9, 2.8]), m([13.6, 13.4, -0.8], [15, 15.4, 3.8], DARK)])], ((s & 3) + (s & 4 ? 1 : 0)) & 3);
  },
});
const hatch = (rail: string, field: string, tint: number) => (s: number): ModelBox[] => {
  // laid flat, or folded up against the wall it hangs from
  const flat = (a: V3, b: V3, t: string): ModelBox => (s & 4 ? box([a[0], a[2], a[1]], [b[0], b[2], b[1]], t, { tint }) : s & 8 ? box([a[0], a[1] + 13, a[2]], [b[0], b[1] + 13, b[2]], t, { tint }) : box(a, b, t, { tint }));
  return rotateBoxes([flat([0, 0, 0], [16, 3, 3], rail), flat([0, 0, 13], [16, 3, 16], rail), flat([0, 0, 3], [3, 3, 13], rail), flat([13, 0, 3], [16, 3, 13], rail), flat([3, 0.6, 3], [13, 2.4, 13], field), flat([7, 0.2, 3], [9, 2.8, 13], rail)], s & 3);
};
export const TRAPDOOR = def('trapdoor', 'Oak Trapdoor', { kind: 'model', tex: 'oak_planks', hardness: 3, tool: 'axe', sound: 'wood', drops: [['trapdoor', 1]], model: hatch('pine_planks', 'oak_planks', 0) });
export const IRON_TRAPDOOR = def('iron_trapdoor', 'Iron Trapdoor', { kind: 'model', tex: 'metal', hardness: 5, tool: 'pick', tier: 1, sound: 'metal', drops: [['iron_trapdoor', 1]], model: hatch('metal', 'metal', 2) });
export const GATE = def('gate', 'Oak Gate', {
  kind: 'model', tex: 'oak_planks', hardness: 2, tool: 'axe', sound: 'wood', drops: [['gate', 1]], model: woodGate('oak_planks', 'pine_planks'),
});
function woodGate(o: string, p: string) {
  return (s: number): ModelBox[] => rotateBoxes([box([0, 4, 7], [2, 16, 9], p), box([14, 4, 7], [16, 16, 9], p), ...(s & 4
      ? [box([0, 5, 9], [2, 7.6, 15], o), box([0, 11, 9], [2, 13.6, 15], o), box([0, 5, 14], [2, 13.6, 16], o), box([14, 5, 9], [16, 7.6, 15], o), box([14, 11, 9], [16, 13.6, 15], o), box([14, 5, 14], [16, 13.6, 16], o)]
      : [box([2, 5, 7], [14, 7.6, 9], o), box([2, 11, 7], [14, 13.6, 9], o), box([5.8, 7.6, 7.1], [10.2, 11, 8.9], o)])], s & 3);
}

// ------------------------------------------------------------------ rails

/** Rail shapes: 0 along z, 1 along x, 2 climbing to +x, 3 to -x, 4 to -z, 5 to +z, curves 6 +z+x, 7 +z-x, 8 -z-x, 9 -z+x. Bit 4 = driven, or a cart is on it. */
export const RAIL_ENDS: readonly (readonly [number, number, number])[][] = [
  [[0, 0, 1], [0, 0, -1]], [[1, 0, 0], [-1, 0, 0]], [[1, 1, 0], [-1, 0, 0]], [[-1, 1, 0], [1, 0, 0]], [[0, 1, -1], [0, 0, 1]], [[0, 1, 1], [0, 0, -1]],
  [[0, 0, 1], [1, 0, 0]], [[0, 0, 1], [-1, 0, 0]], [[0, 0, -1], [-1, 0, 0]], [[0, 0, -1], [1, 0, 0]],
];
const RAIL_TURN = [0, 1, 1, 3, 2, 0, 0, 3, 2, 1];
function track(shape: number, tint: number, middle: ModelBox[]): ModelBox[] {
  const curve = shape > 5, climb = shape > 1 && !curve;
  const warp = curve ? ([x, y, z]: V3): V3 => { const r = 16 - x, a = (1 - z / 16) * Math.PI * 0.5; return [16 - r * Math.cos(a), y, 16 - r * Math.sin(a)]; } : climb ? ([x, y, z]: V3): V3 => [x, y + z, z] : undefined;
  const out: ModelBox[] = [], n = curve ? 5 : 1;
  for (const z of curve ? [0.6, 5, 9.4, 13.4] : [0.9, 4.9, 8.9, 12.9]) out.push(box([1.4, 0, z], [14.6, 1, z + 2.2], 'pine_planks'));
  for (const x of [2.6, 11.9]) for (let i = 0; i < n; i++) { const a = (i / n) * 16, b = ((i + 1) / n) * 16; out.push(box([x + 0.35, 1, a], [x + 1.15, 2, b], 'metal', { tint }), box([x, 2, a], [x + 1.5, 2.8, b], 'metal', { tint })); }
  return rotateBoxes([...out, ...middle].map((b) => (warp ? { ...b, warp } : b)), RAIL_TURN[shape]!);
}
const RAILS = { ...PART, hardness: 0.7, tool: 'pick', sound: 'metal' } as const;
export const RAIL = def('rail', 'Rail', { ...RAILS, tex: 'metal', drops: [['rail', 1]], model: (s) => track(Math.min(9, s & 15), 2, []) });
export const DRIVE_RAIL = def('drive_rail', 'Drive Rail', { ...RAILS, tex: 'metal', drops: [['drive_rail', 1]], model: (s) => track(Math.min(5, s & 15), 1, [box([7, 0.2, 0], [9, 1.5, 16], 'thrum', thrum(s & 16 ? 15 : 0))]) });
export const SENSOR_RAIL = def('sensor_rail', 'Sensor Rail', { ...RAILS, tex: 'metal', drops: [['sensor_rail', 1]], model: (s) => track(Math.min(5, s & 15), 2, [box([5.4, 0.2, 3.4], [10.6, s & 16 ? 1.2 : 1.9, 12.6], 'ashlar'), box([7, 0.2, 5], [9, s & 16 ? 1.5 : 2.2, 11], 'thrum', thrum(s & 16 ? 15 : 0))]) });

// ------------------------------------------------------------------ more for the house

/** Does a pane or grating reach over to its neighbour? */
const meets = (v: number) => { const n = BLOCKS[idOf(v)]!; return n.opaque || n.kind === 'glass' || n.id === PANE || v === BARS || WALLS.has(n.id); };
/** The four sides on which panes and gratings go on: +x -x +z -z. */
export const paneArms = (link: (dx: number, dy: number, dz: number) => number): boolean[] => [meets(link(1, 0, 0)), meets(link(-1, 0, 0)), meets(link(0, 0, 1)), meets(link(0, 0, -1))];
export const PANE = def('glass_pane', 'Glass Pane', {
  kind: 'model', tex: 'ice', hardness: 0.3, sound: 'glass', drops: [],
  model: (_s, link) => { const g = { glass: true }, [a, b, c, d] = paneArms(link), all = !a && !b && !c && !d, out = [box([7.2, 0, 7.2], [8.8, 16, 8.8], 'ice', g)]; if (a || all) out.push(box([8.8, 0, 7.2], [16, 16, 8.8], 'ice', g)); if (b || all) out.push(box([0, 0, 7.2], [7.2, 16, 8.8], 'ice', g)); if (c || all) out.push(box([7.2, 0, 8.8], [8.8, 16, 16], 'ice', g)); if (d || all) out.push(box([7.2, 0, 0], [8.8, 16, 7.2], 'ice', g)); return out; },
});
/** Bars state: 1 to 3 = a chain along y, x or z. Bit 3 = the cage of a spawner, then the other bits say who comes out of it, see `caged`. */
export const BARS = def('iron_bars', 'Iron Bars', {
  kind: 'model', tex: 'metal', hardness: 5, tool: 'pick', tier: 1, sound: 'metal', drops: (s) => (s & 8 ? [] : [[s ? 'chain' : 'iron_bars', 1]]),
  model: (s, link) => {
    if (s & 8) return D.CAGE;
    if (s) return W.chain(s);
    const m = (a: V3, b: V3) => box(a, b, 'metal', { tint: DARK }), [a, b, c, d] = paneArms(link), all = !a && !b && !c && !d, out = [m([7.3, 0, 7.3], [8.7, 16, 8.7])];
    for (const y of [1.2, 13.6]) { if (a || all) out.push(m([8.7, y, 7.6], [16, y + 1.2, 8.4])); if (b || all) out.push(m([0, y, 7.6], [7.3, y + 1.2, 8.4])); if (c || all) out.push(m([7.6, y, 8.7], [8.4, y + 1.2, 16])); if (d || all) out.push(m([7.6, y, 0], [8.4, y + 1.2, 7.3])); }
    for (const k of [11.2, 14.4]) { if (a || all) out.push(m([k, 0, 7.45], [k + 1.1, 16, 8.55])); if (c || all) out.push(m([7.45, 0, k], [8.55, 16, k + 1.1])); }
    for (const k of [0.5, 3.7]) { if (b || all) out.push(m([k, 0, 7.45], [k + 1.1, 16, 8.55])); if (d || all) out.push(m([7.45, 0, k], [8.55, 16, k + 1.1])); }
    return out;
  },
});
/** Sign state: bits 0-3 which way it is read from, in sixteenths of a turn from +z over +x; bit 4 = on a wall, then bits 0-1 facing. */
export const SIGN = def('sign', 'Oak Sign', {
  ...PART, hardness: 1, tool: 'axe', tex: 'oak_planks', sound: 'wood', drops: [['sign', 1]],
  model: (s) => {
    if (s & 16) return rotateBoxes([box([0, 4, 0], [16, 12.6, 1.6], 'oak_planks'), box([-0.2, 3.7, 0], [16.2, 4.7, 1.9], 'pine_planks'), box([-0.2, 12.1, 0], [16.2, 13.1, 1.9], 'pine_planks')], s & 3);
    const q = Math.round((s & 15) / 4), a = ((s & 15) - q * 4) * (Math.PI / 8), c = Math.cos(a), k = Math.sin(a), warp = ([x, y, z]: V3): V3 => [8 + (x - 8) * c + (z - 8) * k, y, 8 + (z - 8) * c - (x - 8) * k];
    return rotateBoxes([box([7.1, 0, 7.1], [8.9, 8, 8.9], 'pine_bark'), box([0, 7.4, 7.2], [16, 16, 8.8], 'oak_planks'), box([-0.1, 7.1, 6.9], [16.1, 8.1, 9.1], 'pine_planks'), box([-0.1, 15.5, 6.9], [16.1, 16.5, 9.1], 'pine_planks')], q & 3).map((b) => ({ ...b, warp }));
  },
});
export const BOOKSHELF = def('bookshelf', 'Bookshelf', {
  kind: 'model', opaque: true, tex: ['oak_planks', 'pine_planks', 'oak_planks'], hardness: 1.5, tool: 'axe', sound: 'wood', drops: [['book', 3]],
  model: () => {
    const out = [box([0, 0, 0], [16, 1.4, 16], 'oak_planks'), box([0, 7.3, 0], [16, 8.7, 16], 'oak_planks'), box([0, 14.6, 0], [16, 16, 16], 'oak_planks'), box([1.6, 1.4, 1.6], [14.4, 14.6, 14.4], 'pine_planks')];
    for (const [x, z] of [[0, 0], [14.6, 0], [0, 14.6], [14.6, 14.6]] as const) out.push(box([x, 1.4, z], [x + 1.4, 14.6, z + 1.4], 'oak_planks'));
    for (let f = 0; f < 4; f++) for (const [row, y] of [[0, 1.4], [1, 8.7]] as const) { let x = 1.6; for (let i = 0; x < 13.4; i++) { const w = [1.5, 2.1, 1.2, 1.8, 1.4][(i * 3 + row + f) % 5]!, h = [5, 4.3, 5.4, 4.7][(i + row * 2 + f) % 4]!; out.push(...rotateBoxes([box([x, y, 13.4], [Math.min(14.4, x + w), y + h, 15.4 - ((i * 7 + row) % 3) * 0.2], 'leather', { tint: 10 + [1, 6, 2, 5, 4, 7, 3][(i * 2 + row * 3 + f) % 7]! })], f)); x += w + 0.08; } }
    return out;
  },
});
export const CARPET = def('carpet', 'Carpet', { ...PART, hardness: 0.1, tex: 'wool', sound: 'cloth', rooted: true, drops: (s) => [[`carpet_${DYES[s & 7]![0]}`, 1]], model: (s) => [box([0, 0, 0], [16, 1, 16], 'wool', { tint: 10 + (s & 7) })] });
/** Campfire state: bits 0-1 facing, bit 2 gone out. */
export const CAMPFIRE = def('campfire', 'Campfire', {
  kind: 'model', solid: true, tex: 'pine_bark', hardness: 2, tool: 'axe', sound: 'wood', glows: (s) => (s & 4 ? 0 : 15), drops: [['charcoal', 2]],
  model: (s) => {
    const lit = !(s & 4), ember = lit ? { glow: 2 } : {};
    return rotateBoxes([box([1, 0, 0], [5, 4, 16], 'pine_bark'), box([11, 0, 0], [15, 4, 16], 'pine_bark'), box([0, 3, 1], [16, 7, 5], 'oak_bark'), box([0, 3, 11], [16, 7, 15], 'oak_bark'), box([5, 0, 1], [11, 1, 15], 'basalt', ember), box([5.6, 1, 3.4], [10.4, 2.6, 12.6], 'coal_ore', ember), ...(lit ? [box([6, 2.6, 5.4], [10, 7.6, 10.6], 'thatch', { glow: 1 })] : [])], s & 3);
  },
});
export const RESIN_BLOCK = def('resin_block', 'Resin Block', { kind: 'model', opaque: false, tex: 'ice', hardness: 0, sound: 'cloth', drops: [['resin_block', 1]], model: () => [box([0, 0, 0], [16, 16, 16], 'ice', { tint: RESIN })] });

// ------------------------------------------------------------------ more shapes and woods

for (const [k, name, tex, o] of [
  ['birch', 'Birch', 'birch_planks', PLANK], ['blossom', 'Blossom', 'blossom_planks', PLANK], ['stone', 'Fellstone', 'stone', MASON], ['brick', 'Brick', 'brick', MASON], ['sandstone', 'Sandstone', 'sandstone', MASON], ['mossy_rubble', 'Mossy Rubble', 'mossy_rubble', MASON],
] as const) shapes(k, name, tex, o);

/** The sides on which a wall goes on: +x -x +z -z. */
export const wallArms = (link: Link): boolean[] => WAYS.map(([dx, dz]) => { const n = BLOCKS[idOf(link(dx, 0, dz))]!; return WALLS.has(n.id) || GATES.has(n.id) || n.opaque; });
/** A wall that runs on straight needs no post, unless something stands on it. */
export const postless = (arms: readonly boolean[], above: number): boolean => { const [a, b, c, d] = arms; return idOf(above) === 0 && ((a && b && !c && !d) || (c && d && !a && !b)) === true; };
export const WALLS = new Set<number>();
for (const [key, name, stuff, lid] of [['rubble', 'Rubble', 'rubble', 'rubble'], ['mossy_rubble', 'Mossy Rubble', 'mossy_rubble', 'mossy_rubble'], ['ashlar', 'Ashlar', 'ashlar', 'ashlar'], ['brick', 'Brick', 'brick', 'ashlar']] as const) WALLS.add(def(`${key}_wall`, `${name} Wall`, {
  ...MASON, kind: 'model', tex: stuff, drops: (s) => { const of = key === 'brick' ? cutOf(s, 'wall').key : key; return [[of === 'purpur' ? of : `${of}_wall`, 1]]; },
  model: (s, link) => {
    const cut = key === 'brick' && s & 7 ? cutOf(s, 'wall') : null, [tex, cap] = cut ? [cut.tex, cut.tex] : [stuff, lid], dye = cut?.tint ? { tint: cut.tint } : {}, arms = wallArms(link), [a, b, c, d] = arms, out: ModelBox[] = [], no = postless(arms, link(0, 1, 0)), h = 13;
    if (!no) out.push(box([4, 0, 4], [12, 15, 12], tex, dye), box([3.5, 15, 3.5], [12.5, 16, 12.5], cap, dye));
    const run = (from: V3, to: V3, lip: V3, end: V3) => out.push(box(from, to, tex, dye), box(lip, end, cap, dye));
    if (no) { if (a) run([0, 0, 5], [16, h, 11], [0, h, 4.6], [16, h + 1.2, 11.4]); else run([5, 0, 0], [11, h, 16], [4.6, h, 0], [11.4, h + 1.2, 16]); return out; }
    if (a) run([12, 0, 5], [16, h, 11], [12, h, 4.6], [16, h + 1.2, 11.4]);
    if (b) run([0, 0, 5], [4, h, 11], [0, h, 4.6], [4, h + 1.2, 11.4]);
    if (c) run([5, 0, 12], [11, h, 16], [4.6, h, 12], [11.4, h + 1.2, 16]);
    if (d) run([5, 0, 0], [11, h, 4], [4.6, h, 0], [11.4, h + 1.2, 4]);
    return out;
  },
}));

/** All that closes a gap in a fence, all fences, all that folds up. */
export const FENCES = new Set([FENCE]), GATES = new Set([GATE]), HATCHES = new Set([TRAPDOOR, IRON_TRAPDOOR]);
/** Every door, and those that need a signal. */
export const DOORS = new Set([DOOR, IRON_DOOR]), LOCKED = new Set([IRON_DOOR, IRON_TRAPDOOR]);
for (const [k, name, tex, cap] of [['birch', 'Birch', 'birch_planks', 'oak_planks'], ['pine', 'Pine', 'pine_planks', 'pine_bark'], ['blossom', 'Blossom', 'blossom_planks', 'pine_planks']] as const) {
  const o = { kind: 'model', tex, hardness: 2, tool: 'axe', sound: 'wood' } as const;
  FENCES.add(def(`${k}_fence`, `${name} Fence`, { ...o, model: woodFence(tex, cap) }));
  GATES.add(def(`${k}_gate`, `${name} Gate`, { ...o, drops: [[`${k}_gate`, 1]], model: woodGate(tex, cap) }));
  DOORS.add(def(`${k}_door`, `${name} Door`, { ...o, hardness: 3, drops: (s) => (s & 8 ? [] : [[`${k}_door`, 1]]), model: woodDoor(cap, tex) }));
  HATCHES.add(def(`${k}_trapdoor`, `${name} Trapdoor`, { ...o, hardness: 3, drops: [[`${k}_trapdoor`, 1]], model: hatch(cap, tex, 0) }));
}
/** Does it open and shut? */
export const hinged = (id: number) => DOORS.has(id) || HATCHES.has(id) || GATES.has(id);
/** A door or a gate that stands open. No creature has to stay outside because of one of those. */
export const ajar = (v: number) => ((v >> 8) & 4) !== 0 && (DOORS.has(v & 255) || GATES.has(v & 255));

// ------------------------------------------------------------------ workshops

/** Barrel state: bits 0-2 the side of the lid. */
export const BARREL = def('barrel', 'Barrel', {
  kind: 'model', opaque: true, tex: 'pine_planks', hardness: 2.5, tool: 'axe', sound: 'wood', drops: [['barrel', 1]],
  model: (s) => aimBoxes([
    box([0, 0, 0], [16, 16, 15], 'pine_planks'), ...[2, 11.4].map((z) => ({ ...box([0, 0, z], [16, 16, z + 1.8], 'metal', { tint: DARK }), from: [-0.03, -0.03, z] as V3, to: [16.03, 16.03, z + 1.8] as V3 })),
    box([0, 0, 15], [16, 1.6, 16], 'pine_planks'), box([0, 14.4, 15], [16, 16, 16], 'pine_planks'), box([0, 1.6, 15], [1.6, 14.4, 16], 'pine_planks'), box([14.4, 1.6, 15], [16, 14.4, 16], 'pine_planks'),
    box([1.6, 1.6, 15], [14.4, 14.4, 15.5], 'oak_planks'), box([6.4, 6.9, 15.5], [9.6, 9.1, 16], 'metal', { tint: DARK }),
  ], s & 7),
});
/** The forge and the smoker are kilns that do one thing twice as fast. State as there. */
export const FORGE = def('forge', 'Forge', {
  kind: 'model', tex: ['ashlar', 'slate', 'ashlar'], hardness: 3.5, tool: 'pick', tier: 1, glows: (s) => (s & 4 ? 13 : 0), drops: [['forge', 1]],
  model: (s) => {
    const m = (a: V3, b: V3, tint = DARK) => box(a, b, 'metal', { tint });
    return rotateBoxes([
      box([0, 0, 0], [16, 2, 16], 'slate'), box([0, 2, 0], [4, 8, 16], 'slate'), box([12, 2, 0], [16, 8, 16], 'slate'), box([4, 2, 0], [12, 8, 8], 'basalt'), box([0, 8, 0], [16, 16, 16], 'slate'),
      m([-0.1, 7.6, -0.1], [16.1, 9.2, 16.1]), m([-0.1, 14.5, -0.1], [16.1, 16.05, 16.1]), m([4.6, 10.4, 15.6], [11.4, 13.4, 16.3], 2), m([5.4, 11.2, 16], [10.6, 11.8, 16.5]), m([5.4, 12.2, 16], [10.6, 12.8, 16.5]),
      ...[5, 7.5, 10].map((x) => m([x, 2, 14.6], [x + 1, 7.6, 15.6])), box([4, 2, 8], [12, 4.4, 14], 'coal_ore', s & 4 ? { glow: 2 } : {}),
    ], s & 3);
  },
});
export const SMOKER = def('smoker', 'Smokehouse', {
  kind: 'model', tex: ['rings_dark', 'pine_bark', 'rings_dark'], hardness: 3.5, tool: 'axe', sound: 'wood', glows: (s) => (s & 4 ? 13 : 0), drops: [['smoker', 1]],
  model: (s) => rotateBoxes([
    ...[[0, 0], [12.6, 0], [0, 12.6], [12.6, 12.6]].map(([x, z]) => box([x!, 0, z!], [x! + 3.4, 16, z! + 3.4], ['rings_dark', 'pine_bark', 'rings_dark'])),
    box([0.7, 0, 0.7], [15.3, 2, 15.3], 'rubble'), box([0.7, 2, 0.7], [3.8, 9, 15.3], 'rubble'), box([12.2, 2, 0.7], [15.3, 9, 15.3], 'rubble'), box([3.8, 2, 0.7], [12.2, 9, 7], 'rubble'), box([0.7, 9, 0.7], [15.3, 14, 15.3], 'oak_planks'),
    box([0.4, 14, 0.4], [15.6, 15.4, 15.6], 'pine_planks'), ...[4.2, 7.2, 10.2].map((x) => box([x, 15.4, 4], [x + 1.6, 15.7, 12], 'basalt', { tint: DARK })), ...[10, 11.6].map((y) => box([5, y, 15.2], [11, y + 0.7, 15.6], 'basalt', { tint: DARK })),
    box([3.8, 2, 7], [12.2, 3.6, 14], 'coal_ore', s & 4 ? { glow: 2 } : {}), box([4.6, 3.6, 8.4], [11.4, 5.2, 10.2], 'pine_bark'), box([5.4, 3.6, 11], [10.8, 5, 12.6], 'pine_bark'),
  ], s & 3),
});
/** Compost bin: bits 0-3 how full, 7 = rotting, 8 = done. */
export const COMPOSTER = def('composter', 'Compost Bin', {
  kind: 'model', tex: 'oak_planks', hardness: 0.6, tool: 'axe', sound: 'wood', drops: (s) => (s === 8 ? [['composter', 1], ['bone_meal', 1]] : [['composter', 1]]),
  model: (s) => {
    const w = (a: V3, b: V3) => box(a, b, 'oak_planks'), n = Math.min(7, s & 15), top = 2 + n * 1.75;
    return [
      box([0.6, 0, 0.6], [15.4, 2, 15.4], 'pine_planks'), w([0.6, 1, 0.4], [15.4, 15, 2]), w([0.6, 1, 14], [15.4, 15, 15.6]), w([0.4, 1, 2], [2, 15, 14]), w([14, 1, 2], [15.6, 15, 14]),
      ...[[0, 0], [13.4, 0], [0, 13.4], [13.4, 13.4]].map(([x, z]) => box([x!, 0, z!], [x! + 2.6, 16, z! + 2.6], 'pine_planks')),
      ...(n ? [box([2, 2, 2], [14, top, 14], (s & 15) === 8 ? 'farmland' : 'forest_floor')] : []), ...((s & 15) === 8 ? [[4, 5], [9, 3.6], [6.4, 10], [11, 9.4]].map(([x, z]) => box([x!, top, z!], [x! + 1.5, top + 0.5, z! + 1.1], 'plaster')) : []),
    ];
  },
});
/** Open at the top and hollow: whoever walks over the rim falls in, and has to jump to get out again. */
export const PITS = new Set([COMPOSTER]);
/** Pot states are saved in worlds. Keep the original six flowers and five saplings in place. */
export const POTTED = ['', ...FLOWERS.slice(0, 6).map((_, i) => `flower_${i}`), ...SAPLING_KINDS.map((k) => `${k}_sapling`), 'mushroom', 'fern', 'cactus', 'drygrass', 'flower_6'] as const;
export const POT = def('pot', 'Flower Pot', {
  ...PART, solid: true, tex: 'plaster', sound: 'stone', drops: (s) => (s && POTTED[s] ? [['pot', 1], [POTTED[s]!, 1]] : [['pot', 1]]),
  model: (s) => {
    const c = (a: V3, b: V3) => box(a, b, 'plaster', { tint: 1 });
    return [
      c([5.4, 0, 5.4], [10.6, 1, 10.6]), c([5, 1, 5], [11, 4, 6]), c([5, 1, 10], [11, 4, 11]), c([5, 1, 6], [6, 4, 10]), c([10, 1, 6], [11, 4, 10]), c([4.6, 4, 4.6], [11.4, 6, 6]), c([4.6, 4, 10], [11.4, 6, 11.4]), c([4.6, 4, 6], [6, 6, 10]), c([10, 4, 6], [11.4, 6, 10]), box([6, 1, 6], [10, 5, 10], 'dirt'),
      ...(POTTED[s] === 'cactus' ? [box([6.4, 5, 6.4], [9.6, 13, 9.6], 'leather', { tint: 4 }), ...[6.6, 7.6, 8.6].flatMap((o) => [box([6, 5, o], [10, 13.2, o + 0.8], 'leather', { tint: 3 }), box([o, 5, 6], [o + 0.8, 13.2, 10], 'leather', { tint: 3 })])] : []),
    ];
  },
});
/** Cake state: slices that are gone, 0..6. */
export const CAKE = def('cake', 'Cream Cake', {
  ...PART, solid: true, hardness: 0.5, tex: 'plaster', sound: 'cloth', rooted: true, drops: (s) => (s ? [] : [['cake', 1]]),
  model: (s) => {
    const x = 1 + s * 2, out = [box([x, 0, 1], [15, 2.4, 15], 'ochre'), box([x, 2.4, 1.1], [14.9, 3.2, 14.9], 'wool', { tint: 13 }), box([x, 3.2, 1], [15, 5.6, 15], 'ochre'), box([x, 5.6, 0.8], [15.2, 7.2, 15.2], 'plaster'), box([15, 3.6, 0.8], [15.3, 5.6, 15.2], 'plaster'), box([x, 4.4, 15], [15.2, 5.6, 15.3], 'plaster'), box([x, 4, 0.7], [15.2, 5.6, 1], 'plaster')];
    for (const [a, b] of [[3, 3.4], [7.2, 2.6], [11.6, 3.6], [2.8, 7.6], [7.4, 7.2], [12, 8], [3.4, 11.8], [8, 12], [12.2, 12.2]] as const) if (a > x) out.push(box([a - 0.8, 7.2, b - 0.8], [a + 0.8, 8.5, b + 0.8], 'wool', { tint: 12 }));
    return out;
  },
});
export const TRIGGER_RAIL = def('trigger_rail', 'Trigger Rail', { ...RAILS, tex: 'metal', drops: [['trigger_rail', 1]], model: (s) => track(Math.min(5, s & 15), DARK, [box([7.3, 0.2, 0], [8.7, 1.3, 16], 'thrum', thrum(s & 16 ? 15 : 0)), ...[2.4, 6.4, 10.4].map((z) => box([5.2, 1, z], [10.8, 1.9, z + 1.1], 'metal', { tint: s & 16 ? RED : DARK }))]) });

/** Turns a box about the upright line through the middle of the block. */
const spun = (b: ModelBox, a: number): ModelBox => { const c = Math.cos(a), k = Math.sin(a); return { ...b, warp: ([x, y, z]) => [8 + (x - 8) * c + (z - 8) * k, y, 8 + (z - 8) * c - (x - 8) * k] }; };
/** Turns a box about a line along x. */
const wheeled = (b: ModelBox, a: number, cy: number, cz: number): ModelBox => { const c = Math.cos(a), k = Math.sin(a); return { ...b, warp: ([x, y, z]) => [x, cy + (y - cy) * c - (z - cz) * k, cz + (z - cz) * c + (y - cy) * k] }; };
/** The sign on the sides of an enchanting table, a stem with two shoots: from, bottom, to, top. */
const SPRIG = [[7.65, 2.6, 8.35, 7], [5.7, 3.3, 7.65, 4], [5.7, 4, 6.4, 5.5], [8.35, 4.3, 10.3, 5], [9.6, 5, 10.3, 6.4]] as const;
/** How the cloth on it hangs over an edge: from, lower end, to, upper end. */
const DRAPE = [[3.4, 10.2, 12.6, 12], [4.7, 9.2, 11.3, 10.2], [6, 8.2, 10, 9.2], [7.2, 7.2, 8.8, 8.2]] as const;
/** Dark stone with a red cloth over it and a diamond in every corner. The book above it moves, see entity/grimoire.ts. */
export const RUNE_TABLE = def('rune_table', 'Enchanting Table', {
  kind: 'model', tex: ['basalt', 'slate', 'slate'], hardness: 5, tool: 'pick', tier: 1, light: [0, 7], drops: [['rune_table', 1]],
  model: () => {
    const lit = { glow: 4 }, red = { tint: WRAPPER }, gold = { tint: GOLD };
    const gem = (x: number, z: number): ModelBox => ({ ...box([x - 1.2, 12, z - 1.2], [x + 1.2, 13.3, z + 1.2], 'crystal', lit), warp: ([a, y, c]) => { const k = y > 12.6 ? 0.42 : 1; return [x + (a - x) * k, y, z + (c - z) * k]; } });
    const side = (f: number) => rotateBoxes([
      ...DRAPE.flatMap(([x, y, to, top]) => [box([x, y, 15.72], [to, top, 16.02], 'weave', red), box([x - 0.45, y - 0.45, 15.5], [to + 0.45, top, 15.86], 'metal', gold)]),
      ...SPRIG.map(([x, y, to, top]) => box([x, y, 13.4], [to, top, 13.8], 'crystal', lit)),
    ], f);
    return [
      box([1, 0, 1], [15, 2, 15], 'basalt'), box([2.6, 2, 2.6], [13.4, 8.6, 13.4], 'slate'), box([0.4, 8.6, 0.4], [15.6, 11.8, 15.6], 'basalt'), ...[[1.8, 1.8], [12, 1.8], [1.8, 12], [12, 12]].map(([x, z]) => box([x!, 2, z!], [x! + 2.2, 8.6, z! + 2.2], 'basalt')),
      box([3.4, 11.7, 0], [12.6, 12.04, 16], 'weave', red), box([0, 11.7, 3.4], [16, 12.02, 12.6], 'weave', red), box([2.95, 11.6, 0.1], [13.05, 11.94, 15.9], 'metal', gold), box([0.1, 11.6, 2.95], [15.9, 11.92, 13.05], 'metal', gold),
      ...[0, 1, 2, 3].flatMap(side), ...[1.6, 14.4].flatMap((x) => [1.6, 14.4].flatMap((z) => [box([x - 1.5, 11.4, z - 1.5], [x + 1.5, 12.1, z + 1.5], 'metal', gold), gem(x, z)])),
    ];
  },
});
/** Anvil state: bits 0-1 facing, bits 2-3 how battered it is. */
export const ANVIL = def('anvil', 'Anvil', {
  kind: 'model', tex: 'metal', hardness: 5, tool: 'pick', tier: 1, sound: 'metal', falls: true, drops: (s) => [[['anvil', 'chipped_anvil', 'worn_anvil'][Math.min(2, (s >> 2) & 3)]!, 1]],
  model: (s) => {
    const m = (a: V3, b: V3, tint = DARK) => box(a, b, 'metal', { tint }), w = (s >> 2) & 3;
    const horn = (p: V3): V3 => { const k = Math.max(0, (p[2] - 12) / 4.6); return [8 + (p[0] - 8) * (1 - k * 0.72), 15 - (15 - p[1]) * (1 - k * 0.62), p[2]]; };
    return rotateBoxes([
      m([2, 0, 1.6], [14, 2.6, 14.4]), m([3.6, 2.6, 3], [12.4, 4.2, 13]), m([5.4, 4.2, 4.4], [10.6, 9, 11.6]), m([4, 9, 2.6], [12, 11, 12.6]), m([3.4, 11, 1], [12.6, 14.6, 12]),
      m(w ? [w > 1 ? 4.6 : 3.4, 14.6, w > 1 ? 2.2 : 1] : [3.4, 14.6, 1], w ? [w > 1 ? 12.6 : 11.6, 15, 12] : [12.6, 15, 12], w > 1 ? DARK : 2), { ...m([4.6, 10.6, 12], [11.4, 15, 16.6], w > 1 ? DARK : 2), warp: horn }, box([6.4, 14.9, 2.6], [7.8, 15.06, 4], 'basalt', { tint: DARK }),
      ...(w ? [box([8.4, 14.8, 5], [8.8, 15.05, 10.4], 'basalt', { tint: DARK }), box([12.4, 11.6, 5], [12.7, 14.2, 6.6], 'redrock')] : []), ...(w > 1 ? [box([5, 14.9, 7.4], [11, 15.08, 7.9], 'basalt', { tint: DARK }), box([3.3, 11.4, 3], [3.6, 13.8, 8], 'redrock')] : []),
    ], s & 3);
  },
});
/** Grindstone state: bits 0-1 facing. */
export const WHETSTONE = def('whetstone', 'Grindstone', {
  kind: 'model', tex: 'ashlar', hardness: 2, tool: 'pick', tier: 1, drops: [['whetstone', 1]],
  model: (s) => rotateBoxes([
    ...[1.6, 12.2].flatMap((x) => [box([x, 0, 3], [x + 2.2, 1.6, 13], 'pine_planks'), box([x + 0.2, 1.6, 6], [x + 2, 11, 10], 'oak_planks'), box([x - 0.3, 8.4, 6.8], [x + 2.5, 10.8, 9.2], 'metal', { tint: DARK })]),
    ...[0, 1, 2, 3].map((i) => wheeled(box([5, 3, 6.7 - 0.35], [11, 15.8, 9.3 + 0.35], 'ashlar'), (i * Math.PI) / 4, 9.4, 8)), ...[0.3927, 1.178, 1.963, 2.749].map((a) => wheeled(box([5.02, 3.1, 6.75], [10.98, 15.7, 9.25], 'ashlar'), a, 9.4, 8)),
    box([3.6, 8.9, 7.5], [12.4, 9.9, 8.5], 'metal', { tint: 2 }), box([14.4, 9, 7.6], [16, 9.8, 8.4], 'metal', { tint: 2 }), box([15.2, 9, 7.6], [16, 13.4, 8.4], 'pine_planks'),
  ], s & 3),
});
/** Alembic state: bits 0-2 which vials stand in it, bit 3 while it bubbles. */
export const STILL = def('still', 'Alembic', {
  kind: 'model', tex: 'metal', hardness: 0.5, tool: 'pick', sound: 'metal', light: [0, 0], glows: (s) => (s & 8 ? 7 : 0), drops: [['still', 1]],
  model: (s) => {
    const cu = (a: V3, b: V3) => box(a, b, 'metal', { tint: 1 }), busy = (s & 8) !== 0, spots: V3[] = [[3.4, 0, 3.6], [12.6, 0, 3.6], [8, 0, 13.2]];
    return [
      box([1, 0, 1], [15, 1.6, 15], 'ashlar'), box([5.2, 1.6, 5.2], [10.8, 2.8, 10.8], 'coal_ore', busy ? { glow: 2 } : {}), ...[[5, 5], [10, 5], [5, 10], [10, 10]].map(([x, z]) => box([x!, 1.6, z!], [x! + 1, 4.6, z! + 1], 'metal', { tint: DARK })),
      cu([4.6, 4.4, 4.6], [11.4, 9, 11.4]), spun(cu([4.8, 4.8, 4.8], [11.2, 8.8, 11.2]), 0.785), cu([5.8, 9, 5.8], [10.2, 10.6, 10.2]), cu([7, 10.6, 7], [9, 13.4, 9]), cu([6.4, 13.2, 6.4], [9.6, 14.8, 9.6]), cu([7.5, 14.8, 7.5], [8.5, 15.8, 8.5]),
      ...spots.flatMap(([x, , z], i) => {
        const dx = 8 - x, dz = 8 - z, l = Math.hypot(dx, dz), a = Math.atan2(-dx, -dz), arm = { ...cu([7.6, 13.4, 8], [8.4, 14.2, 8 + l]), warp: ([px, py, pz]: V3): V3 => [8 + (pz - 8) * Math.sin(a) + (px - 8) * Math.cos(a), py, 8 + (pz - 8) * Math.cos(a) - (px - 8) * Math.sin(a)] };
        return [arm, cu([x - 0.4, 9.6, z - 0.4], [x + 0.4, 14.2, z + 0.4]), ...(s & (1 << i) ? [box([x - 1.7, 1.6, z - 1.7], [x + 1.7, 5.6, z + 1.7], 'ice', { glass: true }), box([x - 1.3, 1.9, z - 1.3], [x + 1.3, 4.4, z + 1.3], 'crystal', { glow: 4 }), box([x - 0.7, 5.6, z - 0.7], [x + 0.7, 8.4, z + 0.7], 'ice', { glass: true }), box([x - 1, 8, z - 1], [x + 1, 8.6, z + 1], 'ice', { glass: true })] : [])];
      }),
    ];
  },
});

// ------------------------------------------------------------------ bees

/** Homes of bees: bits 0-1 the side of the entrance, bits 2-4 how much honey is in, up to 5. */
export const BRIM = 5;
export const honeyIn = (v: number) => Math.min(BRIM, (v >> 10) & 7);
export const withHoney = (v: number, n: number) => (v & ~(7 << 10)) | (n << 10);
/** A layer of a rounded body: three boxes that leave out the corners, all but the front when something opens there. */
const round = (y0: number, y1: number, r: number, tex: string, front = 8 + r): ModelBox[] => {
  const a = r * 0.68, b = r * 0.88, f = (z: number) => Math.min(front, 8 + z);
  return [box([8 - r, y0, 8 - a], [8 + r, y1, f(a)], tex), box([8 - a, y0, 8 - r], [8 + a, y1, f(r)], tex), box([8 - b, y0, 8 - b], [8 + b, y1, f(b)], tex)];
};
/** Wild bees hang theirs on the trunk of a tree, layer upon layer of chewed wood. */
export const BEE_NEST = def('bee_nest', 'Wild Bee Nest', {
  kind: 'model', tex: 'nest', hardness: 0.3, tool: 'axe', sound: 'wood', drops: [],
  model: (s) => {
    const n = honeyIn(s << 8), p = (a: V3, b: V3) => box(a, b, 'nest'), h = (a: V3, b: V3) => box(a, b, 'ice', { tint: HONEY });
    return rotateBoxes([
      ...round(14.2, 16, 2.6, 'nest'), ...round(12.5, 14.6, 4.7, 'nest'), ...round(10.6, 12.9, 6.3, 'nest'), ...round(4.4, 10.8, 7.1, 'nest', 12.6), ...round(2.6, 4.7, 6.1, 'nest'), ...round(1.1, 2.9, 4.5, 'nest'), ...round(0, 1.4, 2.5, 'nest'),
      // skirts of paper where one layer ends and the next begins
      ...round(10.3, 11, 7.5, 'nest', 12.6), ...round(4.2, 5, 7.5, 'nest', 12.6), ...round(12.3, 12.9, 5.4, 'nest'), ...round(2.4, 3, 5.2, 'nest'), p([4.4, 6, 0], [11.6, 13, 2.4]),
      // the front with the way in
      p([3.2, 4.2, 12.6], [12.8, 5.7, 15.1]), p([3.2, 9.5, 12.6], [12.8, 11, 15.1]), p([3.2, 5.7, 12.6], [5.4, 9.5, 15.1]), p([10.6, 5.7, 12.6], [12.8, 9.5, 15.1]), p([1.8, 4.4, 12.6], [3.2, 10.8, 14.2]), p([12.8, 4.4, 12.6], [14.2, 10.8, 14.2]),
      p([4.9, 4.9, 15], [11.1, 5.8, 15.7]), p([5.2, 9.4, 15], [10.8, 10.2, 15.6]), p([4.7, 5.6, 15], [5.6, 9.6, 15.5]), p([10.4, 5.6, 15], [11.3, 9.6, 15.5]),
      box([5.4, 5.7, 12.5], [10.6, 9.5, 12.9], 'comb'), ...(n ? [h([5.4, 5.7, 12.8], [10.6, 5.7 + n * 0.62, 13.2])] : []),
      ...(n === BRIM ? [h([5.6, 5.6, 13], [10.4, 6.3, 15.8]), h([6, 3.4, 15.3], [7.3, 6.1, 16]), h([8.7, 2, 15.3], [9.8, 6.1, 15.95]), h([8.5, 1.1, 15.2], [10, 2.5, 16.1]), h([7.3, -1.5, 7.3], [8.7, 0.3, 8.7]), h([7.6, -2.3, 7.6], [8.4, -1.3, 8.4])] : []),
    ], s & 3);
  },
});
/** A box for bees with a straw roof and a window one can tell the honey by. */
export const HIVE = def('hive', 'Box Hive', {
  kind: 'model', tex: ['thatch', 'oak_planks', 'pine_planks'], hardness: 0.6, tool: 'axe', sound: 'wood', drops: [['hive', 1]],
  model: (s) => {
    const n = honeyIn(s << 8), o = (a: V3, b: V3) => box(a, b, 'oak_planks'), l = (a: V3, b: V3) => box(a, b, 'birch_planks'), d = (a: V3, b: V3) => box(a, b, 'pine_planks'), h = (a: V3, b: V3) => box(a, b, 'ice', { tint: HONEY });
    return rotateBoxes([
      ...[[1.6, 1.6], [12.4, 1.6], [1.6, 12.4], [12.4, 12.4]].map(([x, z]) => d([x!, 0, z!], [x! + 2, 2.2, z! + 2])), d([0.8, 2, 0.8], [15.2, 3.2, 15.2]), d([3.4, 2.2, 15.2], [12.6, 3, 16]),
      // the room for the brood with a slot to fly in and out
      o([1.4, 6, 1.4], [14.6, 8.8, 14.6]), o([1.4, 3.2, 1.4], [14.6, 6, 12.6]), o([1.4, 3.2, 12.6], [4.4, 6, 14.6]), o([11.6, 3.2, 12.6], [14.6, 6, 14.6]), box([4.4, 3.2, 12.5], [11.6, 6, 12.8], 'comb'), d([1.1, 8.6, 1.1], [14.9, 9.3, 14.9]),
      ...[1.1, 14.6].map((x) => d([x - (x < 8 ? 0.5 : 0), 6.6, 5.6], [x + (x < 8 ? 0.3 : 0.8), 7.5, 10.4])),
      // and the one for the honey
      l([1.4, 9.3, 1.4], [14.6, 13.2, 12.8]), l([1.4, 9.3, 12.8], [3.8, 13.2, 14.6]), l([12.2, 9.3, 12.8], [14.6, 13.2, 14.6]), l([3.8, 9.3, 12.8], [12.2, 9.9, 14.6]), l([3.8, 12.6, 12.8], [12.2, 13.2, 14.6]),
      box([3.8, 9.9, 12.7], [12.2, 12.6, 13.1], 'comb'), ...(n ? [h([3.8, 9.9, 13], [12.2, 9.9 + n * 0.54, 13.5])] : []), box([3.8, 9.9, 14], [12.2, 12.6, 14.3], 'ice', { glass: true }), d([7.6, 9.9, 14.2], [8.4, 12.6, 14.7]),
      box([0.4, 13.1, 0.4], [15.6, 14.3, 15.1], 'thatch'), box([1.6, 14.2, 1.6], [14.4, 15.3, 13.9], 'thatch'), box([3.4, 15.2, 3.4], [12.6, 16, 12.2], 'thatch'),
      ...(n === BRIM ? [h([5.2, 3, 12.9], [10.8, 3.6, 15.9]), h([5.8, 1.2, 15.8], [6.9, 3.4, 16.3]), h([8.8, 0.3, 15.8], [9.8, 3.4, 16.25])] : []),
    ], s & 3);
  },
});
export const COMB_BLOCK = def('comb_block', 'Comb Block', { tex: 'comb', hardness: 0.6, sound: 'cloth' });
/** The glass of a mirror that faces +z, in sixteenths above its lower half: from the left to the right, from the bottom to the top, and how far in front of its back. */
export const PANEL = { x0: 2.6, x1: 13.4, y0: 3.2, y1: 29.6, z: 2.5 } as const;
/** Mirror state: bits 0-1 facing, bit 3 upper half. */
export const MIRROR = def('mirror', 'Mirror', {
  kind: 'model', tex: 'pine_planks', hardness: 1, tool: 'axe', sound: 'glass', drops: (s) => (s & 8 ? [] : [['mirror', 1]]),
  model: (s) => {
    const up = s & 8 ? 16 : 0, { x0, x1, y0, y1, z } = PANEL, c = { tint: 1 }, out: ModelBox[] = [];
    // drawn as a whole and cut in two at the height of a block
    const part = (a: V3, b: V3, tex: string, o: Partial<ModelBox> = {}) => { const lo = Math.max(0, a[1] - up), hi = Math.min(16, b[1] - up); if (hi - lo > 0.05) out.push(box([a[0], lo, a[2]], [b[0], hi, b[2]], tex, o)); };
    part([x0, y0, 1.2], [x1, y1, z], 'metal', { tint: SILVER });
    part([1.9, 2, 0.5], [14.1, 30.4, 1.3], 'oak_planks');
    for (const x of [1.1, 13.4]) { part([x, 1.2, 0.9], [x + 1.5, 30.8, 3.5], 'pine_planks', { upright: true }); part([x - 0.3, 0, 0.2], [x + 1.8, 1.3, 7.4], 'pine_planks'); part([x - 0.15, 1.3, 0.7], [x + 1.65, 3.4, 4.3], 'pine_planks'); part([x + 0.15, 30.8, 1.6], [x + 1.35, 32, 2.8], 'metal', c); part([x + 0.35, 15.2, 3.5], [x + 1.15, 16, 4], 'metal', c); part([x + 0.35, 16, 3.5], [x + 1.15, 16.8, 4], 'metal', c); }
    part([2.6, 1.7, 0.9], [13.4, y0, 3.5], 'pine_planks');
    part([2.6, y1, 0.9], [13.4, 31.2, 3.5], 'pine_planks');
    part([5, 31.2, 1.2], [11, 32, 3.2], 'pine_planks');
    // a thin edge of copper around the glass
    const edge = { tint: POLISHED };
    for (const x of [x0, x1 - 0.35]) part([x, y0, z - 0.2], [x + 0.35, y1, 3.05], 'metal', edge); part([x0, y0, z - 0.2], [x1, y0 + 0.35, 3.05], 'metal', edge); part([x0, y1 - 0.35, z - 0.2], [x1, y1, 3.05], 'metal', edge);
    return rotateBoxes(out, s & 3);
  },
});
/** Signs on the shaft of a waystone: how high, and the strokes of which each is made, by where they start, how wide and how tall they are. */
const WAYMARKS: [number, [number, number, number][]][] = [
  [6.2, [[6.2, 0.7, 3.8], [6.9, 2.4, 0.7], [9.1, 0.7, 2.2]]],
  [12.8, [[7.65, 0.7, 4.6], [6, 1.7, 0.7], [8.3, 1.7, 0.7]]],
];
/** Where moss has settled on an old one. */
const OVERGROWN: [V3, V3][] = [[[0.2, 1.2, 0.2], [6.4, 2.9, 4]], [[10.6, 2, 9], [15.8, 2.9, 15.8]], [[3, 5, 3], [6.4, 9.6, 3.6]], [[12.4, 7, 7], [12.95, 14, 11.6]], [[1.9, 29.6, 2], [9, 30.5, 6]], [[8, 31.2, 7], [12.1, 31.9, 12.1]], [[1.9, 26.6, 1.9], [4, 30.2, 3.2]]];
// ------------------------------------------------------------------ furniture, see furniture.ts

for (const key of F.ORDER) {
  const p = F.pieceOf(key), id = BLOCKS.length, sound = p.sound ?? 'wood', light = p.light, state = F.fresh(p, {}), first = (F.enlist(p, id), F.build(id, state, () => 0)[0]!.tex), tex = MATERIALS[typeof first === 'number' ? first : first[2]!]!.name;
  // the farther half of what is two blocks high or long gives nothing, or there would be two of them
  const drops = (s: number): Drop[] => { const v = F.read(p, s); return v.up || key === 'bed_head' ? [] : [[F.itemOf(p, v), 1], ...(p.drops?.(v) ?? []).map(([k, n]): Drop => [k === '$self' ? F.itemOf(p, v) : k, n])]; };
  def(key, p.name, { kind: 'model', solid: p.solid(F.read(p, state), 0).length > 0, tex, hardness: sound === 'stone' || sound === 'metal' ? 0.9 : 0.6, tool: sound === 'stone' || sound === 'metal' ? 'pick' : sound === 'cloth' ? 'shears' : 'axe', sound, drops, model: (s, link, salt) => F.build(id, s, link, salt), ...(light ? { glows: (s: number) => light(F.read(p, s)) } : {}) });
}
/** Defined last of all, for the numbers of blocks follow the order they are defined in, and worlds are full of those numbers. */
export const LAPIS_ORE = def('lapis_ore', 'Lapis Lazuli Ore', { ...ORE, tex: 'lapis_ore', tier: 2, drops: [['lapis', 4], ['lapis', 2, 0.5], ['lapis', 2, 0.5], ['lapis', 1, 0.5]] });
/** The hollow in the head of a waystone, in sixteenths above its lower half, where the crystal is: it moves, so somebody else draws it. */
export const EYE = { y0: 21, y1: 28 } as const;
/** Waystone state: bits 0-1 the side it faces, bit 2 old and overgrown, bit 3 upper half. */
export const WAYSTONE = def('waystone', 'Waystone', {
  kind: 'model', tex: ['ashlar', 'slate', 'ashlar'], hardness: 5, tool: 'pick', tier: 1, light: [0, 7], drops: (s) => (s & 8 ? [] : [['waystone', 1]]),
  model: (s) => {
    const up = s & 8 ? 16 : 0, old = (s & 4) !== 0, out: ModelBox[] = [], dressed = old ? 'mossy_rubble' : 'ashlar', shaft = old ? 'rubble' : 'slate', lit = { glow: 4 }, gold = { tint: GOLD };
    // drawn as a whole and cut in two at the height of a block
    const part = (a: V3, b: V3, tex: string, o: Partial<ModelBox> = {}) => { const lo = Math.max(0, a[1] - up), hi = Math.min(16, b[1] - up); if (hi - lo > 0.05) out.push(box([a[0], lo, a[2]], [b[0], hi, b[2]], tex, o)); };
    const about = (r: number, y0: number, y1: number, tex: string, o: Partial<ModelBox> = {}) => part([8 - r, y0, 8 - r], [8 + r, y1, 8 + r], tex, o);
    about(7.5, 0, 2.6, dressed); about(6.2, 2.6, 5, shaft);
    about(4.8, 5, 12, shaft); about(4.4, 12, 19, shaft);
    // signs cut into its sides, with some of the light in them
    for (const [y, l] of WAYMARKS) for (const [x, w, h] of l) {
      const r = y < 12 ? 4.86 : 4.46;
      part([x, y, 8 - r], [x + w, y + h, 8 + r], 'crystal', lit); part([8 - r, y, 16 - x - w], [8 + r, y + h, 16 - x], 'crystal', lit);
    }
    about(5.6, 19, EYE.y0, dressed); about(5.8, 19.7, 20.3, 'metal', gold);
    for (const x of [2.6, 11.4]) for (const z of [2.6, 11.4]) { part([x, EYE.y0, z], [x + 2, EYE.y1, z + 2], shaft); part([x - 0.15, EYE.y0, z - 0.15], [x + 2.15, EYE.y0 + 0.8, z + 2.15], dressed); }
    about(5.9, EYE.y1, 30, dressed); about(6.1, 28.7, 29.3, 'metal', gold); about(3.9, 30, 31.6, shaft); about(1.5, 31.6, 32, 'metal', gold);
    // a plate where the name would stand, on the side it faces
    part([5, 0.7, 15.3], [11, 2, 15.8], 'metal', gold);
    if (old) for (const [a, b] of OVERGROWN) part(a, b, 'moss');
    return rotateBoxes(out, s & 3);
  },
});
// ------------------------------------------------------------------ of other worlds, see gatework.ts

const GLASSY = { hardness: 50, tool: 'pick', tier: 4 } as const;
/** Obsidian state: 1 = crying. */
export const OBSIDIAN = def('obsidian', 'Obsidian', { ...GLASSY, tex: 'obsidian', chills: (s) => (s === 1 ? 10 : 0), drops: (s) => [[s === 1 ? 'crying_obsidian' : 'obsidian', 1]] });
/** Portal state: bit 0 which way its frame runs, 0 along x, 1 along z. */
export const NETHER_PORTAL = def('nether_portal', 'Nether Portal', { kind: 'model', solid: false, tex: 'obsidian', hardness: Infinity, sound: 'glass', light: [0, 11], drops: [], model: W.veil });
/** Netherrack state: 1 and 2 = overgrown, crimson or warped, 3 = ancient debris. */
export const NETHERRACK = def('netherrack', 'Netherrack', { tex: 'netherrack', hardness: 0.4, tool: 'pick', tier: 1, drops: (s) => [[s === 3 ? 'ancient_debris' : 'netherrack', 1]] });
export const SOUL_SAND = def('soul_sand', 'Soul Sand', { tex: 'soul_sand', hardness: 0.5, tool: 'shovel', sound: 'sand', mire: 0.45, drops: (s) => [[s === 1 ? 'soul_soil' : 'soul_sand', 1]] });
export const GLOWSTONE = def('glowstone', 'Glowstone', { tex: 'glowstone', hardness: 0.3, sound: 'glass', light: [15, 0], drops: [['glowstone_dust', 2], ['glowstone_dust', 1, 0.5], ['glowstone_dust', 1, 0.5]] });
/** What the forests of the Nether are made of. State: bit 0 warped rather than crimson, bit 1 a cap rather than a stem. */
export const FUNGUS = def('fungus', 'Crimson Stem', { tex: ['rings_dark', 'pine_bark', 'rings_dark'], hardness: 1.5, tool: 'axe', sound: 'wood', drops: (s) => [[FUNGI[s & 3]!, 1]] });
export const FUNGI = ['crimson_stem', 'warped_stem', 'crimson_cap', 'warped_cap'] as const;
/** End stone state: 1 = bricks of it, 2 = purpur, 3 to 5 = a pillar of that, which stands or lies along x or z. */
export const END_STONE = def('end_stone', 'End Stone', { tex: 'end_stone', hardness: 3, tool: 'pick', tier: 1, drops: (s) => [[s === 1 ? 'end_bricks' : s === 2 ? 'purpur' : s > 2 ? 'purpur_pillar' : 'end_stone', 1]] });
/** Frame state: bits 0-1 the side it faces, bit 2 an eye in it. */
export const END_FRAME = def('end_portal_frame', 'End Portal Frame', { kind: 'model', tex: ['end_stone', 'end_stone', 'end_stone'], hardness: Infinity, light: [0, 1], drops: [], model: W.endFrame });
export const END_PORTAL = def('end_portal', 'End Portal', { kind: 'model', solid: false, tex: 'obsidian', hardness: Infinity, light: [0, 15], drops: [], model: () => W.NIGHT });
export const END_GATEWAY = def('end_gateway', 'End Gateway', { kind: 'model', solid: false, tex: 'obsidian', hardness: Infinity, light: [0, 15], drops: [], model: () => W.VOID });
export const DRAGON_EGG = def('dragon_egg', 'Dragon Egg', { kind: 'model', tex: 'obsidian', hardness: 3, light: [0, 1], falls: true, model: () => W.EGG_BOXES });
/** Chorus state: 1 = the flower at the end of a branch. */
export const CHORUS_PLANT = def('chorus', 'Chorus Plant', { kind: 'model', tex: 'wart', hardness: 0.4, tool: 'axe', sound: 'wood', drops: (s) => (s === 1 ? [['chorus_flower', 1]] : [['chorus_fruit', 1, 0.5]]), model: (s, link) => W.chorus(s, (v, down) => (v & 255) === CHORUS_PLANT || (down && (v & 255) === END_STONE), link) });
/** Only what guards the deepest cities is made of it, and no piston moves it. */
export const REINFORCED = def('reinforced_slate', 'Reinforced Deepslate', { kind: 'model', opaque: true, tex: 'slate', hardness: 55, drops: [], light: [0, 3], model: () => W.REINFORCED });
/** It goes off at a touch. */
export const END_CRYSTAL = def('end_crystal', 'End Crystal', { kind: 'model', tex: 'basalt', hardness: 0, sound: 'glass', light: [0, 13], drops: [], model: () => W.CRYSTAL_FOOT });

// ------------------------------------------------------------------ underwater flora (waterlogged: each cell holds still water too)

const SEA_PLANT = { ...PLANT, absorb: 1 } as const;
/** Underwater seagrass: state 0 = eelgrass, 1 = tall seagrass, 2 = riverweed. */
export const SEAGRASS = def('seagrass', 'Seagrass', { ...SEA_PLANT, replaceable: true, drops: [['seagrass', 1]] });
/** Stacking underwater kelp: bit 0 = top crown, bit 1 = bottom holdfast, bit 2 = mature (stops growing). */
export const KELP = def('kelp', 'Kelp', { ...SEA_PLANT, drops: [['kelp', 1]] });
/** Benthic corals, anemones and glowing sea pickles live in the state byte. */
export const CORALS = ['Sea Fan', 'Staghorn Coral', 'Tube Coral', 'Sun Coral', 'Sea Anemone', 'Sea Pickle'] as const;
export const CORAL = def('coral', 'Coral', { ...SEA_PLANT, sound: 'stone', chills: (s) => (s === 5 ? 9 : 0), drops: (s) => [[`coral_${Math.min(5, s)}`, 1]] });

// ------------------------------------------------------------------ modern interior blocks (creative-only, packed into two block IDs)

/** Single-block modern interior pieces: state = (kind << 2) | facing. */
export const MODERN: number = def('modern', 'Modern Interior', {
  kind: 'model', tex: 'metal', hardness: 1.5, tool: 'pick', sound: 'metal',
  chills: (s) => M.modernCoolLight(s),
  drops: () => [],
  model: (s, link) => M.buildModern(MODERN, s, link),
});
/** Two-block-tall modern interior pieces: state = (kind << 4) | (up ? 8 : 0) | facing. */
export const MODERN_TALL: number = def('modern_tall', 'Modern Tall Interior', {
  kind: 'model', tex: 'metal', hardness: 1.5, tool: 'pick', sound: 'metal',
  drops: () => [],
  model: (s) => M.buildModernTall(s),
});
/** Helper to construct a voxel for a single-block modern interior prop by key and facing (0=+z, 1=+x, 2=-z, 3=-x). */
export const modernVoxel = (key: string, facing = 0): number => voxel(MODERN, ((M.MODERN_BY_KEY.get(key) ?? 0) << 2) | (facing & 3));
/** Helper to construct a voxel for a two-block-tall modern interior prop by key, facing, and upper half. */
export const modernTallVoxel = (key: string, facing = 0, up = false): number => voxel(MODERN_TALL, ((M.MODERN_TALL_BY_KEY.get(key) ?? 0) << 4) | (up ? 8 : 0) | (facing & 3));

/** Threads across a passage. Whoever walks into them hardly gets on any more, except spiders. */
export const COBWEB = def('cobweb', 'Cobweb', { kind: 'model', solid: false, tex: 'wool', hardness: 4, tool: 'blade', tier: 1, absorb: 1, sound: 'cloth', drops: [['twine', 1]], model: () => D.WEB });

/** Pumpkins and melons, and pumpkins somebody has cut a face into, see cropwork.ts. One can stand on them, but they are not quite as square as a block. */
export const GOURD = def('gourd', 'Pumpkin', { kind: 'model', tex: 'leather', hardness: 1, tool: 'axe', sound: 'wood', glows: (s) => (s >> 2 === 2 ? 15 : 0), model: gourd, drops: (s) => (s === 1 ? [['melon_slice', 3], ...[0, 1, 2, 3].map((): Drop => ['melon_slice', 1, 0.5])] : [[['pumpkin', 'carved_pumpkin', 'jack_o_lantern'][s >> 2] ?? 'pumpkin', 1]]) });
export const PUMPKIN = GOURD, MELON = voxel(GOURD, 1);
/** A pumpkin with a face that looks to that side, with or without a light in it. */
export const headed = (f: number, lit = false): number => voxel(GOURD, (lit ? 8 : 4) | f);
/** Has it got a face? Then it can be the head of a golem. */
export const faced = (v: number): boolean => (v & 255) === GOURD && v >> 10 > 0;

/** Numbers of blocks are few. What some states of a cube are called, look like and shine like, where that is something else altogether. */
export interface Guise { key: string; name: string; /** Its sides: +x -x +y -y +z -z. */ tex: number[]; tint: number; /** Only its upper side has that tint. */ lid: boolean; glow: number; /** How it breaks, where that is not as with the others of its number. */ dug?: BlockDef }
const GUISES = new Map<number, Guise>();
export const DISGUISED = new Uint8Array(256);
const guise = (id: number, state: number, key: string, name: string, o: { tex?: string | string[]; tint?: number; lid?: boolean; glow?: number; dug?: Partial<Pick<BlockDef, 'hardness' | 'tier' | 'tool' | 'sound'>> } = {}) => { DISGUISED[id] = 1; GUISES.set(voxel(id, state), { key, name, tex: o.tex ? faces(o.tex) : BLOCKS[id]!.tex, tint: o.tint ?? 0, lid: o.lid ?? false, glow: o.glow ?? 0, ...(o.dug ? { dug: { ...BLOCKS[id]!, ...o.dug } } : {}) }); };
guise(IRON_BLOCK, 2, 'netherite_block', 'Block of Netherite', { tint: ALLOY, dug: { hardness: 50, tier: 4 } });
guise(NETHERRACK, 3, 'ancient_debris', 'Ancient Debris', { tex: ['rings_dark', 'pine_bark', 'rings_dark'], tint: DEBRIS, dug: { hardness: 30, tier: 4, sound: 'metal' } });
guise(SOUL_SAND, 1, 'soul_soil', 'Soul Soil', { tex: 'dirt', tint: SOIL });
guise(ASHLAR, 1, 'chiseled_bricks', 'Chiseled Stone Bricks', { tex: 'ashlar', tint: CARVED });
for (let f = 3; f >= 0; f--) {
  guise(WORKBENCH, 4 | f, 'smithing_table', 'Smithing Table', { tex: 'metal' });
  guise(WORKBENCH, 8 | f, 'ender_chest', 'Ender Chest', { tex: 'obsidian', dug: { hardness: 22.5, tool: 'pick', tier: 1, sound: 'stone' } });
  guise(WORKBENCH, 12 | f, 'lodestone', 'Lodestone', { tex: 'ashlar', dug: { hardness: 3.5, tool: 'pick', tier: 1, sound: 'stone' } });
  guise(WORKBENCH, 16 | f, 'lectern', 'Lectern', { tex: 'oak_planks', dug: { hardness: 2.5 } });
  guise(WORKBENCH, 20 | f, 'loom', 'Loom', { tex: 'oak_planks', dug: { hardness: 2.5 } });
  guise(WORKBENCH, 24 | f, 'stonecutter', 'Stonecutter', { tex: 'ashlar', dug: { hardness: 3.5, tool: 'pick', tier: 1, sound: 'stone' } });
  guise(WORKBENCH, 28 | f, 'fletching_table', 'Fletching Table', { tex: 'birch_planks', dug: { hardness: 2.5 } });
  for (const s of [36, 32]) guise(WORKBENCH, s | f, 'bell', 'Bell', { tex: 'metal', dug: { hardness: 5, tool: 'pick', tier: 1, sound: 'metal' } });
}
/** Which of the freestanding workstations this is, or null if it is none. */
export const stationOf = (v: number): (typeof STATIONS)[number] | null => ((v & 255) === WORKBENCH ? STATIONS[v >> 10] ?? 'workbench' : null);
/** One of those, with its front to that side. */
export const station = (which: (typeof STATIONS)[number], f = 0): number => voxel(WORKBENCH, (STATIONS.indexOf(which) << 2) | f);
guise(GOURD, 1, 'melon', 'Melon', { tint: DARKRIND });
for (let f = 3; f >= 0; f--) { guise(GOURD, 8 | f, 'jack_o_lantern', "Jack o'Lantern", { tint: RIND }); guise(GOURD, 4 | f, 'carved_pumpkin', 'Carved Pumpkin', { tint: RIND }); }
guise(GOURD, 0, 'pumpkin', 'Pumpkin', { tint: RIND });
for (let axis = 3; axis >= 1; axis--) guise(BARS, axis, 'chain', 'Iron Chain');
/** The cage out of which creatures of one kind come, by their number in game/cages.ts. In number 0 there is nobody yet. */
export const spawner = (who: number): number => voxel(BARS, 8 | (who & 7) | ((who >> 3) << 4));
/** Whose cage it is, or -1 if it is none. */
export const caged = (v: number): number => ((v & 255) === BARS && (v >> 8) & 8 ? ((v >> 8) & 7) | ((v >> 12) << 3) : -1);
for (let who = 127; who >= 0; who--) guise(BARS, spawner(who) >> 8, 'spawner', 'Monster Spawner');
guise(OBSIDIAN, 1, 'crying_obsidian', 'Crying Obsidian', { glow: W.TEARS });
guise(NETHERRACK, 1, 'crimson_nylium', 'Crimson Nylium', { tex: ['moss', 'netherrack', 'netherrack'], tint: CRIMSON, lid: true });
guise(NETHERRACK, 2, 'warped_nylium', 'Warped Nylium', { tex: ['moss', 'netherrack', 'netherrack'], tint: WARPED, lid: true });
FUNGI.forEach((key, i) => guise(FUNGUS, i, key, ['Crimson Stem', 'Warped Stem', 'Nether Wart Block', 'Warped Wart Block'][i]!, { ...(i > 1 ? { tex: 'wart' } : {}), tint: (i > 1 ? CAPS : STEMS) + (i & 1) }));
guise(END_STONE, 1, 'end_bricks', 'End Stone Bricks', { tex: 'ashlar', tint: PALE });
guise(BRICK, 1, 'nether_bricks', 'Nether Bricks', { tex: 'nether_brick' });
guise(COAL_ORE, 1, 'quartz_ore', 'Nether Quartz Ore', { tex: 'nether_quartz' });
guise(COAL_ORE, 2, 'nether_gold_ore', 'Nether Gold Ore', { tex: 'nether_gold' });
guise(THRUM_ORE, 1, 'gold_ore', 'Gold Ore', { tex: 'gold_ore' });
guise(IRON_BLOCK, 1, 'gold_block', 'Gold Block', { tint: GOLD, dug: { hardness: 3, tier: 3 } });
([['Blackstone', 'stone', BLACKSTONE], ['Polished Blackstone Bricks', 'ashlar', BLACKBRICK], ['Cracked Polished Blackstone Bricks', 'rubble', BLACKRUBBLE], ['Polished Blackstone', 'marble', NERO], ['Gilded Blackstone', 'gilded', 0]] as const).forEach(([name, tex, tint], i) => guise(SLATE, i + 1, BLACK[i + 1]!, name, { tex, tint, dug: { hardness: 1.5 } }));
guise(END_STONE, 2, 'purpur', 'Purpur Block', { tex: 'purpur', dug: { hardness: 1.5 } });
for (const [i, tex] of [[2, ['purpur_pillar', 'purpur_pillar', 'purpur_pillar', 'purpur_pillar', 'purpur', 'purpur']], [1, ['purpur', 'purpur', 'purpur_pillar', 'purpur_pillar', 'purpur_pillar', 'purpur_pillar']], [0, ['purpur', 'purpur_pillar', 'purpur']]] as const) guise(END_STONE, 3 + i, 'purpur_pillar', 'Purpur Pillar', { tex: [...tex], dug: { hardness: 1.5 } });
/** Things cut from other bricks than those of clay. How they lie is in their state as well: that part of it is 0 here. */
export const cut = (of: (typeof CUTS)[number]['key'], what: keyof typeof OTHERLY): number => voxel(BLOCKS.find((b) => b.key === `brick_${what}`)!.id, CUTS.findIndex((c) => c.key === of) << OTHERLY[what]);
/** The whole block that two such halves make. */
export const uncut = (v: number): number => ALIASES.get(cutOf(v >> 8, 'slab').whole) ?? BRICK;
export const NETHER_STAIRS = cut('nether_brick', 'stairs'), NETHER_WALL = cut('nether_brick', 'wall');
for (const c of CUTS.slice(1)) for (const [what, name] of [['slab', 'Slab'], ['stairs', 'Stairs'], ['wall', 'Wall']] as const) {
  if (c.key === 'purpur' && what === 'wall') continue; // there are none
  const v = cut(c.key, what);
  for (let k = (1 << OTHERLY[what]) - 1; k >= 0; k--) guise(v & 255, (v >> 8) | k, `${c.key}_${what}`, `${c.name} ${name}`, { tex: c.tex, tint: c.tint });
}
[...DYES.map((d) => [d[0], d[1]] as const), ['magenta', 'Magenta'] as const].forEach(([key, name], i) => guise(GLASS, i + 1, `glass_${key}`, `${name} Stained Glass`));
for (let i = 6; i > 0; i--) if (i !== 3) guise(GLOWCRYSTAL, i, 'end_rod', 'End Rod');
guise(GLOWCRYSTAL, 3, 'end_rod', 'End Rod');
for (let i = 15; i >= 8; i--) guise(GLOWCRYSTAL, i, 'dragon_head', 'Dragon Head', { tex: 'obsidian' });
/** What a shulker box is called, by its colour: 0 undyed, then the dyes. */
export const SHULKER_BOXES = ['shulker_box', ...DYES.map((d) => `shulker_box_${d[0]}`)];
SHULKER_BOXES.forEach((key, i) => { for (let k = 3; k >= 0; k--) guise(CRATE, ((i + 1) << 2) | k, key, i ? `${DYES[i - 1]![1]} Shulker Box` : 'Shulker Box', { tex: 'plaster', dug: { hardness: 2, tool: 'pick', sound: 'stone' } }); });
guise(MOSS, 1, 'sculk', 'Sculk', { tex: 'sculk' });
M.MODERN_PIECES.forEach((m, i) => {
  for (let f = 3; f >= 0; f--) guise(MODERN, (i << 2) | f, m.key, m.name, { tex: m.tex, dug: { sound: m.sound } });
});
M.MODERN_TALL_PIECES.forEach((m, i) => {
  for (const up of [8, 0]) for (let f = 3; f >= 0; f--) guise(MODERN_TALL, (i << 4) | up | f, m.key, m.name, { tex: m.tex, dug: { sound: m.sound } });
});
/** The states of blocks that go by a name of their own, by key. */
export const ALIASES: ReadonlyMap<string, number> = new Map([...GUISES].map(([v, g]) => [g.key, v]));
export const guiseOf = (v: number): Guise | undefined => (DISGUISED[v & 255] ? GUISES.get(v & 0xffff) : undefined);
/** Is it a shulker box? What it is called tells its colour. */
export const shell = (v: number): string | null => ((v & 255) === CRATE && v >> 10 ? guiseOf(v)?.key ?? null : null);
/** How a block breaks: what it is made of may differ from state to state. */
export const dugAs = (v: number): BlockDef => guiseOf(v)?.dug ?? BLOCKS[v & 255]!;
/** What a block is called. */
export const keyOf = (v: number): string => guiseOf(v)?.key ?? BLOCKS[v & 255]!.key;
export const nameOf = (v: number): string => { const what = cropOf(v); return what ? NAMED[what] : guiseOf(v)?.name ?? BLOCKS[v & 255]!.name; };
/** Material of one side of a cube. */
export const faceTex = (v: number, d: number): number => (DISGUISED[v & 255] ? guiseOf(v)?.tex[d] : undefined) ?? BLOCKS[v & 255]!.tex[d]!;
/** Nothing at all can break or move what makes up a portal, but for whoever builds a world. */
export const GATEWORK: ReadonlySet<number> = new Set([NETHER_PORTAL, END_FRAME, END_PORTAL, END_GATEWAY]);
/** One step into it, and somebody is somewhere else. */
export const PASSAGES: ReadonlySet<number> = new Set([NETHER_PORTAL, END_PORTAL, END_GATEWAY]);
const { bed_foot, bed_head, joiners_bench } = F.ID as Record<F.PieceKey, number>;
export const JOINERY = joiners_bench, BED_FOOT = bed_foot, BED_HEAD = bed_head, STOVE = F.ID.stove!;
/** Whatever one can sleep in. */
export const BEDS: ReadonlySet<number> = new Set([BED, BED_FOOT, BED_HEAD]);
/** Everything that heats something in it. */
export const KILNS = new Set([KILN, FORGE, SMOKER, STOVE]);
/** What lies on the ground and stays there when somebody puts furniture on it. */
export const RUGS: ReadonlySet<number> = new Set([CARPET, F.ID.rug!]);

/** Furniture on which something moves, burns, shines or runs: it tells whoever draws that where it stands, as this much plus the voxel. */
export const LIVELY: ReadonlySet<number> = new Set((['stove', 'sink', 'washbasin', 'tub', 'table_lamp', 'floor_lamp', 'wall_lamp', 'pendant', 'chandelier', 'candles', 'paper_lantern', 'fairy_lights', 'wall_clock', 'grandfather_clock', 'fireplace', 'aquarium', 'gramophone', 'tea_set'] satisfies F.PieceKey[]).map((k) => F.ID[k]!));
export const AT_HOME = 1024;

const PETTY: ReadonlySet<number> = new Set([POT, CAKE, STILL, ...F.PIECES.filter((p) => p.small).map((p) => F.ID[p.key]!)]);
/** Is it something small that stands on what is below it, be that a table or a chest of drawers? */
export const petty = (v: number): boolean => { const id = v & 255, s = v >> 8; return PETTY.has(id) || (id === MODERN && M.isModernPetty(s)) || (id === LANTERN && !(s & 1)) || (id === TORCH && s === 0) || (id === THRUM_TORCH && (s & 7) === 0); };

/** What stands two blocks high: both halves are one thing, bit 3 of the state is the upper one. */
export const TALL: ReadonlySet<number> = new Set([...DOORS, MIRROR, WAYSTONE, MODERN_TALL, ...F.PIECES.filter((p) => p.tall).map((p) => F.ID[p.key]!)]);
/** What takes up two blocks, one on top of or behind the other. If one half goes, so does the other. */
export const HALVED: ReadonlySet<number> = new Set([...TALL, ...BEDS, ...F.PIECES.filter((p) => p.twin).map((p) => F.ID[p.key]!)]);
/** Where bees live. */
export const HOMES: ReadonlySet<number> = new Set([BEE_NEST, HIVE]);

/** Everything that works by itself on what one puts into it. */
export const HEARTHS: ReadonlySet<number> = new Set([...KILNS, STILL]);

// ------------------------------------------------------------------ what signals do with blocks

/** Full blocks through which a strong signal passes. */
export const CONDUCT = new Uint8Array(256);
/** Blocks that send out signals of their own; dust reaches over to them. */
export const SOURCE = new Uint8Array(256);
for (const b of BLOCKS) CONDUCT[b.id] = b.opaque && !b.leaves && b.id !== THRUM_BLOCK && b.id !== WATCHER ? 1 : 0;
CONDUCT[BLAST_KEG] = 1;
for (const id of [THRUM_BLOCK, THRUM_TORCH, LEVER, STONE_BUTTON, WOOD_BUTTON, STONE_PLATE, WOOD_PLATE, COPPER_PLATE, IRON_PLATE, COMPARATOR, DAYLIGHT, SENSOR_RAIL]) SOURCE[id] = 1;
export const PLATES = new Set([STONE_PLATE, WOOD_PLATE, COPPER_PLATE, IRON_PLATE]);
export const RAIL_KINDS = new Set([RAIL, DRIVE_RAIL, SENSOR_RAIL, TRIGGER_RAIL]);
/** Stacks that fit into things with room inside. */
export const ROOM: Readonly<Record<number, number>> = { [CRATE]: 27, [DISPENSER]: 9, [DROPPER]: 9, [HOPPER]: 5, [BARREL]: 27, ...Object.fromEntries(F.PIECES.filter((p) => p.room).map((p) => [F.ID[p.key]!, p.room!])) };
/** Slot count for a specific voxel, including state-packed containers like the modern fridge. */
export const roomOf = (v: number): number => ((v & 255) === MODERN_TALL ? ((v >> 12) === 0 ? 27 : 0) : ROOM[v & 255] ?? 0);

/** Does dust reach over to this neighbour, which lies in direction d? */
function joins(v: number, d: number): boolean {
  const id = idOf(v), s = stateOf(v);
  if (id === DUST) return true;
  if (id === REPEATER) return ((s & 1) === 1) === d < 2;
  if (id === WATCHER) return (s & 7) === d;
  return SOURCE[id] === 1;
}
const ARMS = [[1, 0, 0], [-1, 0, 1], [0, 1, 4], [0, -1, 5]] as const;
/** Where a line of dust runs to: +x -x +z -z, each 0 not at all, 1 level or down, 2 up the wall. */
export function dustArms(s: number, link: (dx: number, dy: number, dz: number) => number): number[] {
  const roofed = CONDUCT[idOf(link(0, 1, 0))] === 1, arms = ARMS.map(([dx, dz, d]) => {
    const n = link(dx, 0, dz), solid = CONDUCT[idOf(n)] === 1;
    if (!roofed && n && idOf(link(dx, 1, dz)) === DUST) return solid ? 2 : 1;
    return joins(n, d) || (!solid && idOf(link(dx, -1, dz)) === DUST) ? 1 : 0;
  });
  const [a, b, c, e] = arms as [number, number, number, number];
  if (!a && !b && !c && !e) return s & 16 ? arms : [1, 1, 1, 1];
  // a line that ends here runs on straight
  if (!c && !e) return [a || 1, b || 1, 0, 0];
  if (!a && !b) return [0, 0, c || 1, e || 1];
  return arms;
}

// ------------------------------------------------------------------ fast lookup tables for the hot loops

export const N_BLOCKS = BLOCKS.length;
export const OPAQUE = new Uint8Array(256);
export const SOLID = new Uint8Array(256);
export const ABSORB = new Uint8Array(256);
export const EMIT_WARM = new Uint8Array(256);
/** Warm light per state, for the few blocks where it changes. */
const GLOWS: (Uint8Array | undefined)[] = Array(256).fill(undefined);
export const EMIT_COOL = new Uint8Array(256);
const CHILLS: (Uint8Array | undefined)[] = Array(256).fill(undefined);
/** 0 air, 1 cube, 2 model, 3 plant, 4 fluid, 5 glass */
export const KIND = new Uint8Array(256);
export const IS_LEAF = new Uint8Array(256);
export const FACE_TEX = new Uint8Array(256 * 6);
const KINDS = ['air', 'cube', 'model', 'plant', 'fluid', 'glass'];
for (const b of BLOCKS) {
  OPAQUE[b.id] = b.opaque ? 1 : 0;
  SOLID[b.id] = b.solid ? 1 : 0;
  ABSORB[b.id] = b.absorb;
  EMIT_WARM[b.id] = b.light[0];
  EMIT_COOL[b.id] = b.light[1];
  if (b.glows) GLOWS[b.id] = Uint8Array.from({ length: 256 }, (_, s) => b.glows!(s));
  if (b.chills) CHILLS[b.id] = Uint8Array.from({ length: 256 }, (_, s) => b.chills!(s));
  KIND[b.id] = KINDS.indexOf(b.kind);
  IS_LEAF[b.id] = b.leaves ? 1 : 0;
  for (let f = 0; f < 6; f++) FACE_TEX[b.id * 6 + f] = b.tex[f]!;
}
/** Whatever grows, spreads, withers or melts by itself when its moment comes, see Sim.live. */
export const LIVES = new Uint8Array(256);
for (const id of [TURF, SNOWTURF, WHEAT, BERRYBUSH, TILLED, SAPLING, REED, ICE, SNOW_LAYER, KELP]) LIVES[id] = 1;
/** Plants that grow under water and fill their cell with still water as well. */
export const UNDERWATER = new Uint8Array(256);
for (const id of [SEAGRASS, KELP, CORAL]) UNDERWATER[id] = 1;
/** Plain water, and anything that lives in it and fills its cell with it. */
export const WET = new Uint8Array(256);
WET[WATER] = 1;
for (const id of [SEAGRASS, KELP, CORAL]) WET[id] = 1;
export const lightCool = (v: number) => { const g = CHILLS[v & 255]; return g ? g[v >> 8]! : EMIT_COOL[v & 255]!; };
export const lightWarm = (v: number) => { const g = GLOWS[v & 255]; return g ? g[v >> 8]! : EMIT_WARM[v & 255]!; };

/** Palette index (see render/palette) for whole-cube blocks that recolour a shared material. */
export function cubeTint(v: number, d = 2): number {
  const id = idOf(v);
  if (DISGUISED[id]) { const g = guiseOf(v); return g && (!g.lid || d === 2) ? g.tint : 0; }
  if (id === WOOL) return 10 + (stateOf(v) & 7);
  if (id === COPPER_BLOCK) return 1;
  if (id === IRON_BLOCK) return 2;
  return 0;
}

/** Lies flat on the ground: no grass comes through, and next to it the grass is kept short, so that tracks and signals stay in sight. */
export const LOW = new Uint8Array(256);
for (const id of [GOURD, DUST, REPEATER, COMPARATOR, ...RAIL_KINDS, ...PLATES, ...HATCHES, CARPET, CAMPFIRE, DAYLIGHT, BED, CAKE, POT]) LOW[id] = 1;
/** Furniture in the garden: the grass goes on growing between legs, but not into a sofa. */
const LEGGED: ReadonlySet<string> = new Set(['chair', 'spindle_chair', 'stool', 'bar_stool', 'bench', 'table', 'round_table', 'coffee_table', 'desk', 'floor_lamp'] satisfies F.PieceKey[]);
for (const p of F.PIECES) if (p.put === 'floor' && !LEGGED.has(p.key)) LOW[F.ID[p.key]!] = 1;

export const TREE_TRUNKS = new Set([OAK_LOG, BIRCH_LOG, PINE_LOG, BLOSSOM_LOG]);
