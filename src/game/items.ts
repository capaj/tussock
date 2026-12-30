import type { Slot, Stack } from './inventory.ts';
import { GLOW, WINGS } from '../data/gear.ts';
import * as B from '../world/blocks.ts';
import type { ToolKind } from '../world/blocks.ts';
import { COVERINGS, COVERS } from '../world/covers.ts';
import * as F from '../world/furniture.ts';
import * as M from '../world/modern.ts';
import { SPECIES, type MobKey } from '../entity/species.ts';
import { SPARK, isDye, rocket, starred } from './fireworks.ts';
import { BREWS, EFFECT, brewName, type Dose } from './potions.ts';

export { GLOW, WINGS };
export type Tab = 'build' | 'home' | 'nature' | 'works' | 'gear' | 'food' | 'brews' | 'goods' | 'beasts';
export interface ToolInfo { kind: ToolKind | 'bow' | 'steel' | 'rod' | 'shield' | 'warp'; tier: number; speed: number; damage: number; /** Attacks per second. */ rate: number; uses: number }
export interface ItemDef {
  key: string;
  name: string;
  stack: number;
  tab: Tab;
  /** What it becomes when placed; orientation is added by the placement code. */
  voxel?: number;
  /** What it puts on a side of a block, see covers.ts. */
  cover?: number;
  tool?: ToolInfo;
  food?: { hunger: number; saturation: number; leaves?: string };
  /** Can be had on a full stomach too. */
  always?: boolean;
  /** What it does to whoever drinks it or gets hit by it. */
  dose?: readonly Dose[];
  /** Is drunk rather than eaten. */
  drink?: boolean;
  /** Seconds of kiln heat. */
  fuel?: number;
  armor?: { slot: 0 | 1 | 2 | 3; points: number; uses: number };
  hint?: string;
  /** Other words people look for it by. */
  also?: string;
  /** Hidden in survival UI and lookup; shown only in creative inventory. */
  creative?: boolean;
}
/** Tools made for digging and fighting; the others only wear out by what they are for. */
export const sturdy = (t: ToolInfo | undefined) => !!t && t.kind !== 'bow' && t.kind !== 'steel' && t.kind !== 'rod' && t.kind !== 'shield' && t.kind !== 'warp';

/** Does somebody hold something of that kind, in whichever hand? */
export const holds = (who: { readonly holding: string | null; readonly aside: string | null }, what: (key: string) => boolean): boolean => (!!who.holding && what(who.holding)) || (!!who.aside && what(who.aside));

export const ITEMS = new Map<string, ItemDef>();
const add = (key: string, name: string, tab: Tab, o: Partial<ItemDef> = {}) => { ITEMS.set(key, { key, name, tab, stack: o.tool || o.armor ? 1 : 64, ...o }); };

// ------------------------------------------------------------------ things that can be placed

const NATURE = new Set([B.TURF, B.SNOWTURF, B.DIRT, B.SAND, B.REDSAND, B.GRAVEL, B.SNOW, B.ICE, B.CLAY, B.MOSS, B.LITTER, B.STONE, B.SLATE, B.BASALT, B.REDROCK, B.OCHRE, B.SANDSTONE, B.COAL_ORE, B.COPPER_ORE, B.IRON_ORE, B.AURORITE_ORE, B.LAPIS_ORE, B.THRUM_ORE, B.GLOWCRYSTAL, B.CACTUS, B.TALLGRASS, B.FERN, B.DRYGRASS, B.REED, B.MUSHROOM, B.SEAGRASS, B.KELP, B.SNOW_LAYER, B.BEE_NEST, B.OBSIDIAN, B.NETHERRACK, B.SOUL_SAND, B.GLOWSTONE, B.END_STONE, B.CHORUS_PLANT, B.DRAGON_EGG]);
const HIDDEN = new Set([B.CAKE, B.AIR, B.WATER, B.MAGMA, B.ROOTROCK, B.TILLED, B.WHEAT, B.BERRYBUSH, B.FLOWER, B.CORAL, B.SAPLING, B.WOOL, B.CARPET, B.PISTON_HEAD, B.MOVING, ...B.PASSAGES, B.FUNGUS, B.GOURD, B.MODERN, B.MODERN_TALL]);
/** Signals, machines and everything that moves. */
const WORKS = new Set([B.DUST, B.THRUM_BLOCK, B.THRUM_TORCH, B.LEVER, B.STONE_BUTTON, B.WOOD_BUTTON, ...B.PLATES, B.REPEATER, B.COMPARATOR, B.LAMP, B.PISTON, B.STICKY_PISTON, B.WATCHER, B.DISPENSER, B.DROPPER, B.HOPPER, B.CHIME, B.DAYLIGHT, B.BLAST_KEG, B.IRON_DOOR, B.IRON_TRAPDOOR, ...B.RAIL_KINDS, B.RESIN_BLOCK]);
const FUEL: Record<string, number> = { ...Object.fromEntries(['birch', 'pine', 'blossom'].flatMap((k) => [[`${k}_fence`, 15], [`${k}_gate`, 15], [`${k}_door`, 10], [`${k}_trapdoor`, 15]])), birch_slab: 7.5, blossom_slab: 7.5, hive: 15, mirror: 15, birch_stairs: 15, blossom_stairs: 15, barrel: 15, composter: 15, workbench: 15, crate: 15, ladder: 15, fence: 15, door: 10, oak_slab: 7.5, pine_slab: 7.5, oak_stairs: 15, pine_stairs: 15, bed: 15, trapdoor: 15, gate: 15, bookshelf: 15, sign: 10, chime_block: 15, daylight_plate: 15, wood_plate: 15, wood_button: 5 };
const HINTS: Record<string, string> = {
  workbench: 'Use it to craft on a 3 by 3 grid', kiln: 'Smelts ore, bakes clay and roasts food', crate: 'Holds 27 stacks', torch: 'Keeps the night creatures from appearing nearby. In the left hand it lights the way while the right one digs',
  bed: 'Skip the night and move your spawn point here', ladder: 'Climb straight walls', lantern: 'Hang it from a ceiling, set it down or carry it in the left hand',
  thrum_dust: 'Lay it out to carry signals, up to 15 blocks far. Use a lone heap to make it point nowhere', thrum_block: 'Always hums. A signal on every side', thrum_torch: 'Sends a signal. Goes out while the block it hangs on gets one', lever: 'Switches a signal on and off', stone_button: 'A signal for one second', wood_button: 'A signal for a second and a half',
  stone_plate: 'A signal while somebody stands on it', wood_plate: 'A signal while anything lies on it', copper_plate: 'Counts what lies on it, up to 15', iron_plate: 'Counts what lies on it in tens', repeater: 'Freshens up a signal and passes it on later. Use it to set the delay', comparator: 'Compares signals and tells how full a crate behind it is. Use it to subtract',
  thrum_lamp: 'Lights up on a signal', piston: 'Pushes up to 12 blocks when it gets a signal', sticky_piston: 'Pushes, and pulls the block back again', watcher: 'Gives a short signal when the block before its eye changes', dispenser: 'Shoots, pours, lights or throws what is in it', dropper: 'Hands out one thing at a time, also into crates',
  hopper: 'Takes things in from above and passes them on. A signal stops it', chime_block: 'Use it to tune it. The block below decides how it sounds', daylight_plate: 'A signal as strong as the daylight. Use it to count the darkness', blast_keg: 'Light it with a firesteel, a signal or a burning arrow, then run. It goes off after four seconds', iron_door: 'Opens only on a signal', iron_trapdoor: 'Opens only on a signal',
  rail: 'Bends around corners and climbs by itself. A signal throws the switch where three meet', drive_rail: 'Speeds carts up on a signal and stops them without', sensor_rail: 'Gives a signal while a cart is on it', campfire: 'Use raw food on it to roast up to four pieces', resin_block: 'Sticks to what is next to it when a piston moves it', sign: 'Write something on it',
  barrel: 'Holds 27 stacks and opens even with something on top', forge: 'Smelts ore twice as fast as a kiln', smoker: 'Roasts food twice as fast as a kiln. In a village a settler without a trade learns to be a butcher at it', composter: 'Turns plants and seeds into bone meal', pot: 'Use a flower or a sapling on it', cake: 'Put it down and eat it slice by slice. Seven in all',
  trigger_rail: 'On a signal it throws out riders, lights TNT and holds hoppers shut', rune_table: 'Puts enchantments on tools, weapons, armour and books, for lapis lazuli and experience. Up to 15 bookshelves around it make them stronger', anvil: 'Mends, joins and renames things for experience. Wears out in time', whetstone: 'Mends two worn things into one, and takes enchantments off for some of their experience', still: 'Brews potions from vials of water',
  aurorite_ore: 'Glows faintly. Most of it lies below a height of 20, and it takes an iron pick', iron_ore: 'Lies nearly everywhere below ground. Takes a stone pick', coal_ore: 'Lies everywhere from the hills down to a height of 20', lapis_ore: 'Lies deep below ground, most of it between a height of 16 and 44. Takes a stone pick',
  cobweb: 'Holds everybody but spiders. A blade cuts it into twine, shears take it whole',
  mirror: 'Two blocks high. Step in front of it and change what you look like',
  path: 'Use a shovel on turf to tread one', waystone: 'Touch it once and you remember it. From then on any waystone brings you to any other you know. That costs experience, more for a longer way',
  obsidian: 'Where water runs over still magma. Takes a diamond or netherite pick. Build a frame of it, at least 4 wide and 5 high, and light it inside: that is the way to the Nether',
  soul_sand: 'Whoever walks on it is slow', glowstone: 'Hangs from the ceilings of the Nether', end_portal_frame: 'Twelve of them stand around the way to the End. Each wants an eye of ender', dragon_egg: 'It does not like to be touched. Let it fall onto a torch, and it is yours', chorus: 'Grows on the outer islands of the End. Break it at the foot, and all of it comes down',
  end_crystal: 'Goes off at a touch. Four of them, one at each side of the portal that leads out of the End, call the dragon back. It stands on obsidian only', reinforced_slate: 'Nobody knows what the frame in the deepest cities was for',
  bee_nest: 'Up to three bees live in it. Dripping with honey? Use shears for the comb or a vial for the honey, with a campfire below to keep the bees calm', hive: 'Bees move in by themselves. With flowers around it fills with honey, which the window shows',
  seagrass: 'Grows in meadows on submerged seabeds. Plant it under water', kelp: 'Grows in tall forests in deep water. Plant it on the seabed under water',
};
const ALSO: Record<string, string> = {
  seagrass: 'seaweed eelgrass underwater plant flora', kelp: 'seaweed underwater plant flora',
  thrum_dust: 'redstone', thrum_ore: 'redstone', thrum_block: 'redstone', thrum_torch: 'redstone', thrum_lamp: 'redstone', repeater: 'redstone', comparator: 'redstone', watcher: 'observer redstone', chime_block: 'note music', daylight_plate: 'sensor detector sunlight', blast_keg: 'blast keg explosive bomb dynamite', drive_rail: 'powered golden booster', sensor_rail: 'detector',
  barrel: 'chest box crate', forge: 'blast furnace', smoker: 'furnace oven smoker butcher villager job', composter: 'composter fertilizer', pot: 'plant', trigger_rail: 'activator powered', rune_table: 'rune table runes enchantment magic', anvil: 'repair rename smith enchanting', whetstone: 'whetstone repair disenchant', still: 'brewing stand potion', cake: 'birthday', bee_nest: 'beehive honey', hive: 'beehive bee nest honey', comb_block: 'honeycomb wax',
  obsidian: 'nether portal frame', end_portal_frame: 'ender eye stronghold', end_crystal: 'ender dragon', reinforced_slate: 'ancient city warden portal', dragon_egg: 'ender', glowstone: 'lamp light', soul_sand: 'nether slow', chorus: 'end plant',
  mirror: 'looking glass skin clothes hair wardrobe avatar character', waystone: 'teleport teleporter warp portal fast travel way stone', resin_block: 'slime honey', stone_plate: 'pressure', wood_plate: 'pressure', copper_plate: 'pressure weighted', iron_plate: 'pressure weighted', trapdoor: 'hatch', iron_trapdoor: 'hatch', gate: 'fence', crate: 'chest box', kiln: 'furnace oven', workbench: 'crafting table', aurorite_ore: 'aurorite', lapis_ore: 'blue', aurorite_block: 'aurorite', rubble: 'cobblestone', glowcrystal: 'glowstone quartz',
};
for (const b of B.BLOCKS) {
  if (HIDDEN.has(b.id) || F.PIECE[b.id]) continue;
  const wood = b.key.endsWith('_log') || b.key.endsWith('_planks');
  add(b.key, b.name, b.leaves || B.TREE_TRUNKS.has(b.id) || NATURE.has(b.id) ? 'nature' : WORKS.has(b.id) ? 'works' : 'build', { voxel: b.leaves ? B.voxel(b.id, 1) : b.id, fuel: wood ? 15 : FUEL[b.key], hint: HINTS[b.key], also: ALSO[b.key], stack: b.id === B.BED ? 1 : 64 });
}
B.DYES.forEach(([k, n], i) => add(`wool_${k}`, `${n} Wool`, 'build', { voxel: B.voxel(B.WOOL, i), fuel: 5 }));
B.DYES.forEach(([k, n], i) => add(`carpet_${k}`, `${n} Carpet`, 'build', { voxel: B.voxel(B.CARPET, i), fuel: 3 }));
B.FLOWERS.forEach((n, i) => add(`flower_${i}`, n, 'nature', { voxel: B.voxel(B.FLOWER, i) }));
B.CORALS.forEach((n, i) => add(`coral_${i}`, n, 'nature', { voxel: B.voxel(B.CORAL, i), hint: i === 5 ? 'Glows softly on the seabed. Plant it under water' : 'Grows on reefs and rocky seabeds. Plant it under water', also: i === 5 ? 'sea pickle glow underwater coral light' : 'reef underwater coral flora' }));
B.SAPLING_KINDS.forEach((k, i) => add(`${k}_sapling`, `${k[0]!.toUpperCase()}${k.slice(1)} Sapling`, 'nature', { voxel: B.voxel(B.SAPLING, i), fuel: 5 }));
// and the states of blocks that go by a name of their own
const ALIAS: Record<string, { tab?: Tab; hint?: string; also?: string }> = {
  ancient_debris: { tab: 'nature', hint: 'Hidden in the Nether, most often around height 15. Mine with a diamond or netherite pick, then smelt for scrap', also: 'netherite ore' },
  soul_soil: { tab: 'nature', hint: 'Soul Speed works here just as on soul sand' },
  netherite_block: { hint: 'Nine ingots. Stands up to blasts and magma' },
  smithing_table: { hint: 'Upgrade a diamond tool or piece of armour with a template and a netherite ingot. It keeps its enchantments', also: 'netherite upgrade smithy' },
  ender_chest: { hint: 'All Ender chests open your own 27 slots, even in another world. Silk Touch lifts it whole' },
  pumpkin: { tab: 'nature', hint: 'Shears cut a face into it. It lies about in woods and meadows, and grows beside a stem', also: 'halloween gourd' },
  melon: { tab: 'nature', hint: 'Falls into slices when it is cut. It lies about in jungles, and grows beside a stem', also: 'watermelon gourd' },
  carved_pumpkin: { hint: 'The head of a golem: put it on four blocks of iron in the shape of a T, on two of snow or on one of copper', also: 'halloween face golem' },
  jack_o_lantern: { hint: 'As bright as a lantern, under water too, and as good a head for a golem', also: 'halloween pumpkin lamp light' },
  chain: { hint: 'Place on a wall to run it sideways, or hang a lantern below it' },
  spawner: { hint: 'Empty until you use an egg on it. Then those creatures come out of it whenever somebody is within 16 blocks and it is dark enough for them. Nobody can carry one away', also: 'mob cage dungeon' },
  lectern: { hint: 'A settler without a trade learns to be a scribe at it', also: 'librarian villager job library' },
  loom: { hint: 'A settler without a trade learns to be a weaver at it', also: 'shepherd villager job' },
  stonecutter: { hint: 'A settler without a trade learns to be a mason at it', also: 'villager job saw' },
  fletching_table: { hint: 'A settler without a trade learns to be a hunter at it', also: 'fletcher villager job' },
  bell: { hint: 'The people of a village meet around it. Ring it, or shoot at it: everybody runs home, and robbers show up through every wall for a moment. A signal rings it as well. Smiths sell it', also: 'village alarm raid' },
  lodestone: { hint: 'Use to mark it on your compass in this world. Use it again to forget it', also: 'compass navigation' },
  crying_obsidian: { tab: 'nature', hint: 'Shines, but no portal holds in it' }, crimson_nylium: { tab: 'nature', also: 'nether grass' }, warped_nylium: { tab: 'nature', also: 'nether grass' }, crimson_stem: { tab: 'nature', also: 'nether wood log fungus' }, warped_stem: { tab: 'nature', also: 'nether wood log fungus' },
  crimson_cap: { tab: 'nature', also: 'fungus' }, warped_cap: { tab: 'nature', also: 'fungus' }, quartz_ore: { tab: 'nature', hint: 'Lies in the netherrack, and any pick takes it' }, sculk: { tab: 'nature', hint: 'Spreads where it is dark and quiet. Take it with a gentle hand', also: 'ancient city deep dark' }, end_bricks: { also: 'ender' },
  gold_ore: { tab: 'nature', hint: 'Lies deep below ground, and high up in the walls of canyons. Takes an iron pick', also: 'golden' }, nether_gold_ore: { tab: 'nature', hint: 'Lies in the netherrack, and any pick takes it. Brocks do not like to see that', also: 'golden' }, gold_block: { hint: 'Brocks cannot take their eyes off it', also: 'golden bell' },
  blackstone: { tab: 'nature', also: 'nether bastion rubble' }, polished_blackstone: { also: 'nether bastion' }, blackstone_bricks: { also: 'nether bastion' }, cracked_blackstone: { also: 'nether bastion' }, gilded_blackstone: { hint: 'Now and then some nuggets come out of it instead of the stone', also: 'gold nether bastion' },
  purpur: { also: 'end city chorus' }, purpur_pillar: { also: 'end city chorus' }, end_rod: { hint: 'A cold light that stands, hangs, or sticks out of a wall', also: 'end city lamp light' }, dragon_head: { hint: 'From the bow of a ship that sails through the End', also: 'ender skull' }, glass_magenta: { hint: 'The windows of the cities in the End are made of it', also: 'coloured pink purple' },
};
for (const key of B.SHULKER_BOXES) ALIAS[key] = { hint: 'Holds 27 stacks, and keeps them when you break it and carry it away', also: 'chest crate portable backpack' };
for (const [key, v] of B.ALIASES) {
  const id = v & 255;
  if (id === B.MODERN) {
    const m = M.MODERN_PIECES[v >> 10]!;
    add(key, m.name, 'build', { voxel: v, creative: true, hint: m.hint, also: m.also });
  } else if (id === B.MODERN_TALL) {
    const m = M.MODERN_TALL_PIECES[v >> 12]!;
    add(key, m.name, 'build', { voxel: v, creative: true, hint: m.hint, also: m.also });
  } else {
    add(key, B.nameOf(v), ALIAS[key]?.tab ?? 'build', { voxel: v, hint: ALIAS[key]?.hint, also: ALIAS[key]?.also });
  }
}
add('soul_lantern', 'Soul Lantern', 'build', { voxel: B.voxel(B.LANTERN, 2), hint: 'Burns with a cold light' });
add('chorus_flower', 'Chorus Flower', 'nature', { voxel: B.voxel(B.CHORUS_PLANT, 1), also: 'end plant' });
add('seeds', 'Wheat Seeds', 'nature', { voxel: B.WHEAT, hint: 'Sow on tilled soil near water, or feed hens with them' });
add('beetroot_seeds', 'Beetroot Seeds', 'nature', { voxel: B.crop('beetroots'), hint: 'Sow on tilled soil near water, or feed hens with them. Old chests hold some' });
add('pumpkin_seeds', 'Pumpkin Seeds', 'nature', { voxel: B.crop('pumpkin_stem'), hint: 'Sow on tilled soil and leave room beside it: the stem bears one pumpkin after the other there' });
add('melon_seeds', 'Melon Seeds', 'nature', { voxel: B.crop('melon_stem'), hint: 'Sow on tilled soil and leave room beside it: the stem bears one melon after the other there', also: 'watermelon' });
add('nether_wart', 'Nether Wart', 'nature', { voxel: B.crop('nether_wart'), hint: 'Turns water into the plain brew that nearly every potion begins with. Lies in the beds of fortresses and bastions in the Nether, and grows on soul sand, in the dark as well. Nothing makes it grow faster', also: 'fungus brewing awkward' });
add('cocoa_beans', 'Cocoa Beans', 'nature', { voxel: B.crop('cocoa'), hint: 'Grow in pods on the trunks of jungle trees. Use them on the side of any trunk to grow more', also: 'chocolate' });

// ------------------------------------------------------------------ furniture, and what one puts on walls and floors

for (const p of F.PIECES) {
  if (!p.hint) continue; // the far half of a bed
  const burns = (p.sound ?? 'wood') === 'wood' && p.cost.some(([k]) => k === 'planks');
  for (const { key, name, look } of F.variants(p)) add(key, name, p.cost.length ? 'home' : 'build', { voxel: B.voxel(F.ID[p.key]!, F.fresh(p, look)), hint: p.hint, also: p.also, fuel: burns || !p.cost.length ? 15 : undefined });
}
COVERS.forEach((c, i) => { if (c) add(c.key, c.name, 'home', { cover: i, hint: COVERINGS[c.kind].hint, also: COVERINGS[c.kind].also }); });
add('paintbrush', 'Paintbrush', 'gear', { stack: 1, hint: 'Use it on furniture, wool or a papered wall for the next colour, and while sneaking for the next kind of wood', also: 'dye colour color paint recolor decorate' });

// ------------------------------------------------------------------ materials

add('stick', 'Stick', 'goods', { fuel: 5 });
add('coal', 'Coal', 'goods', { fuel: 80 });
add('charcoal', 'Charcoal', 'goods', { fuel: 80 });
add('raw_copper', 'Raw Copper', 'goods', { hint: 'Smelt it in a kiln' });
add('raw_iron', 'Raw Iron', 'goods', { hint: 'Smelt it in a kiln' });
add('raw_gold', 'Raw Gold', 'goods', { hint: 'Smelt it in a kiln' });
add('copper_ingot', 'Copper Ingot', 'goods');
add('iron_ingot', 'Iron Ingot', 'goods');
add('iron_nugget', 'Iron Nugget', 'goods');
add('netherite_scrap', 'Netherite Scrap', 'goods', { hint: 'Four scraps and four gold ingots make a netherite ingot' });
add('netherite_ingot', 'Netherite Ingot', 'goods', { hint: 'Upgrades diamond gear at a smithing table and mends netherite gear at an anvil' });
add('netherite_upgrade', 'Netherite Upgrade Smithing Template', 'goods', { hint: 'Found in bastions. Copy it with seven diamonds and netherrack before using it up' });
add('gold_ingot', 'Gold Ingot', 'goods', { hint: 'Brocks swap things for it. Tools and armour made of it do not last, but take enchantments better than any other', also: 'golden bar piglin barter' });
add('gold_nugget', 'Gold Nugget', 'goods', { hint: 'Nine of them make an ingot', also: 'golden' });
add('aurorite', 'Diamond', 'goods', { hint: 'Makes strong tools and armour. Upgrade them to netherite at a smithing table', also: 'aurorite' });
add('lapis', 'Lapis Lazuli', 'goods', { hint: 'An enchanting table takes it as payment. It also dyes wool and fireworks indigo', also: 'blue dye enchanting' });
add('crystal_shard', 'Crystal Shard', 'goods');
add('flint', 'Flint', 'goods');
add('clay_lump', 'Lump of Clay', 'goods', { hint: 'Bake it in a kiln' });
add('fired_brick', 'Fired Brick', 'goods');
add('twine', 'Twine', 'goods', { also: 'string' });
add('resin', 'Resin', 'goods', { hint: 'Sticky. Drips from pine needles', also: 'slime' });
add('paper', 'Paper', 'goods');
add('book', 'Book', 'goods');
add('hide', 'Hide', 'goods');
add('bone', 'Bone', 'goods', { hint: 'Grind it to meal, brew might from it, or feed a wolf until it is your ally' });
add('bone_meal', 'Bone Meal', 'goods', { hint: 'Makes plants grow at once' });
add('spore_dust', 'Gunpowder', 'goods', { hint: 'Puffcaps leave it behind. Makes TNT with sand and rockets with paper, and a potion burst when it is stirred in', also: 'spore dust' });
add('wheat', 'Wheat', 'goods', { hint: 'Drumlins and shagbrows love it, and it makes horses trust you' });
add('saddle', 'Saddle', 'goods', { stack: 1, hint: 'Put it on a pig, or on a horse that knows you, and ride. Shears take it off again', also: 'horse pig ride mount' });
add('rope', 'Rope', 'goods', { hint: 'Leads an animal or tows a boat. Tie it to a fence, or tie two fences together', also: 'lead leash lasso string' });
add('feather', 'Feather', 'goods', { hint: 'Steadies an arrow' });
add('egg', 'Egg', 'goods', { stack: 16, hint: 'Hens lay them. Bake with it, roast it, or throw it and with some luck a chick comes out', also: 'chicken' });
add('honeycomb', 'Honeycomb', 'goods', { hint: 'Cut from a full nest with shears. A hive takes three', also: 'wax bee' });
add('snowball', 'Snowball', 'goods', { stack: 16, hint: 'Throw it. A lilt likes to eat them' });
add('flicker_pearl', 'Ender Pearl', 'goods', { stack: 16, hint: 'Throw it, and you are where it lands. With blaze powder it turns into an eye of ender', also: 'flicker teleport' });
add('gust', 'Wind Charge', 'goods', { hint: 'Throw it at your feet, and it carries you six blocks up, more if you jump, and sets you down unharmed. It knocks others back and swings doors', also: 'bottled gust breeze jump' });
add('kite_membrane', 'Kite Membrane', 'goods', { hint: 'Stir it into a brew for drifting, or mend an elytra with it on an anvil', also: 'phantom' });
add('ember_rod', 'Blaze Rod', 'goods', { fuel: 120, hint: 'Burns for a long time, brews might, and makes blaze powder', also: 'ember rod' });
add('magma_cream', 'Magma Cream', 'goods', { hint: 'Stir it into a brew for fireproofing' });
add('tear', "Dirge's Tear", 'goods', { hint: 'Brews renewal. Four of them around some moss make a dry lilt', also: 'ghast' });
add('soot_skull', 'Soot Skull', 'goods', { hint: 'Hang three of them over a campfire, and be ready for what comes', also: 'wither skeleton boss' });
add('ink', 'Ink', 'goods', { hint: 'Dyes wool black', also: 'squid' });
add('glow_ink', 'Glowing Ink', 'goods', { hint: 'Fills a lantern', also: 'squid' });
add('nautilus_shell', 'Nautilus Shell', 'goods', { hint: 'Some settlers pay well for it' });
add('limpet_shell', 'Limpet Shell', 'goods', { hint: 'Two of them around a crate make a box that keeps what is in it when you carry it away. Some settlers pay well for it', also: 'shulker' });
add('scute', 'Turtle Scute', 'goods', { hint: 'Left behind by turtles that grow up. Five make a hood' });
add('plate', 'Armadillo Plate', 'goods', { hint: 'Six make armour for a wolf', also: 'scute' });
add('penny', 'Silver Penny', 'goods', { hint: 'Settlers and pedlars trade for it', also: 'emerald coin money' });
add('goat_horn', 'Goat Horn', 'goods', { stack: 1, hint: 'Blow it, and everybody hears it far away. Look up for a higher note' });
add('dry_lilt', 'Dry Lilt', 'goods', { stack: 1, hint: 'Put it into water', also: 'dried ghast' });
add('dragon_heart', "Dragon's Heart", 'goods', { stack: 1, hint: 'Lights the way in the left hand, and whoever carries it there falls softly', also: 'egg' });
add('blaze_powder', 'Blaze Powder', 'goods', { hint: 'Turns an ender pearl into an eye of ender', also: 'ember' });
add('ender_eye', 'Eye of Ender', 'goods', { hint: 'Throw it, and it flies towards the nearest stronghold. Twelve of them open the portal that stands there', also: 'end portal find stronghold' });
add('fire_charge', 'Fire Charge', 'goods', { hint: 'Lights a fire, a portal or TNT, once', also: 'flint steel fireball' });
add('glowstone_dust', 'Glowstone Dust', 'goods', { hint: 'Four heaps make a block of light. Stirred into a potion it makes it stronger' });
add('quartz', 'Nether Quartz', 'goods', { hint: 'As good as crystal shards in anything that watches or reckons' });
add('popped_chorus', 'Popped Chorus Fruit', 'goods', { hint: 'No good to eat any more, but four of them make a block of purpur', also: 'end city' });
add('nether_brick', 'Nether Brick', 'goods', { hint: 'Baked from netherrack' });
add('star', 'Firework Star', 'goods', { hint: 'Put up to seven of them into a rocket. Mix one with a dye, and that is the colour it turns to', also: 'fireworks' });
add('bowl', 'Wooden Bowl', 'goods', { fuel: 5 });
add('chipped_anvil', 'Chipped Anvil', 'build', { voxel: B.voxel(B.ANVIL, 4), hint: 'It has seen better days' });
add('worn_anvil', 'Battered Anvil', 'build', { voxel: B.voxel(B.ANVIL, 8), hint: 'It will not last much longer' });

// ------------------------------------------------------------------ food

const food = (key: string, name: string, hunger: number, saturation: number, o: Partial<ItemDef> = {}, leaves?: string) => add(key, name, 'food', { food: { hunger, saturation, leaves }, ...o });
food('apple', 'Apple', 4, 2.4, { hint: 'Pigs like them, and a few win a wild horse over' });
food('berries', 'Brambleberries', 2, 0.4, { voxel: B.BERRYBUSH, hint: 'Eat them, or plant them on turf' });
food('bread', 'Bread', 5, 6);
food('carrot', 'Carrot', 3, 3.6, { voxel: B.crop('carrots'), hint: 'Eat it, or put it into tilled soil and get several. Pigs, lopkins and horses like it' });
food('potato', 'Potato', 1, 0.6, { voxel: B.crop('potatoes'), hint: 'Better baked. Put it into tilled soil and get several, or give it to a pig' });
food('baked_potato', 'Baked Potato', 5, 6);
food('poisonous_potato', 'Poisonous Potato', 2, 1.2, { dose: [{ effect: 'venom', level: 1, ticks: 100 }], hint: 'Now and then one is among the others. It does not grow, and it does not do one good' });
food('beetroot', 'Beetroot', 1, 1.2, { hint: 'Pigs like it, and it dyes things red', also: 'red dye' });
food('beetroot_soup', 'Beetroot Soup', 6, 7.2, { stack: 1, also: 'borscht' }, 'bowl');
food('melon_slice', 'Melon Slice', 2, 1.2, { also: 'watermelon' });
food('pumpkin_pie', 'Pumpkin Pie', 8, 4.8);
food('cookie', 'Cookie', 2, 0.4, { also: 'biscuit chocolate' });
food('hare_stew', 'Hare Stew', 10, 12, { stack: 1, also: 'rabbit' }, 'bowl');
food('golden_carrot', 'Golden Carrot', 6, 14.4, { hint: 'Nothing keeps one from getting hungry for longer. Stirred into a brew it lets one see in the dark, and horses trust whoever has some' });
food('berry_tart', 'Bramble Tart', 8, 4.8);
food('stew', 'Mushroom Stew', 6, 7.2, { stack: 1 }, 'bowl');
food('raw_mutton', 'Raw Mutton', 2, 1.2);
food('roast_mutton', 'Roast Mutton', 6, 9.6);
food('raw_beef', 'Raw Beef', 3, 1.8);
food('roast_beef', 'Roast Beef', 8, 12.8);
food('raw_pork', 'Raw Pork', 3, 1.8);
food('roast_pork', 'Roast Pork', 8, 12.8);
food('raw_trout', 'Raw Trout', 2, 0.4, { also: 'fish' });
food('roast_trout', 'Roast Trout', 5, 6, { also: 'fish' });
food('raw_char', 'Raw Char', 2, 0.4, { also: 'fish salmon' });
food('roast_char', 'Roast Char', 6, 9.6, { also: 'fish salmon' });
food('reef_fish', 'Reef Fish', 1, 0.2, { hint: 'Axolotls cannot say no to it', also: 'tropical fish clownfish' });
food('pufferfish', 'Pufferfish', 1, 0.2, { dose: [{ effect: 'venom', level: 2, ticks: 1200 }, { effect: 'hunger', level: 3, ticks: 300 }], hint: 'Better not. In an alembic it lets one breathe under water', also: 'fish' });
food('raw_hare', 'Raw Hare', 2, 1.2);
food('roast_hare', 'Roast Hare', 5, 6);
food('raw_poultry', 'Raw Poultry', 2, 1.2, { also: 'chicken hen' });
food('roast_poultry', 'Roast Poultry', 6, 7.2, { also: 'chicken hen' });
food('fried_egg', 'Fried Egg', 4, 3.2);
food('hamburger', 'Hamburger', 10, 14, { hint: "Freshly grilled at McDonald's in Helix's Town", also: 'burger cheeseburger mcdonalds fast food' });
food('fries', 'French Fries', 6, 7.2, { hint: "Crispy golden fries from McDonald's in Helix's Town", also: 'chips mcdonalds fast food' });
food('pizza_slice', 'Pizza Slice', 8, 10.4, { hint: "Hot pepperoni slice from Hello Kitty Pizzeria in Helix's Town", also: 'pizza pepperoni' });
food('rotten_meat', 'Rotten Meat', 4, 0.8, { dose: [{ effect: 'hunger', level: 1, ticks: 600 }], hint: 'A wolf does not mind. You will', also: 'flesh zombie' });
food('spider_eye', 'Spider Eye', 2, 3.2, { dose: [{ effect: 'venom', level: 1, ticks: 100 }], hint: 'Stir it into a brew for venom' });
food('honey', 'Vial of Honey', 6, 1.2, { stack: 16, always: true, drink: true, hint: 'Ends venom. Use a vial on a nest or hive that drips', also: 'bottle bee' }, 'vial');
add('glistering_melon', 'Glistering Melon Slice', 'goods', { hint: 'Stirred into a brew it heals', also: 'golden watermelon' });
add('cake', 'Cream Cake', 'food', { voxel: B.CAKE, stack: 1, hint: HINTS.cake });
add('milk_bucket', 'Bucket of Milk', 'food', { stack: 1, food: { hunger: 0, saturation: 0, leaves: 'bucket' }, always: true, drink: true, hint: 'Ends every effect, good or bad. Use a bucket on a shagbrow' });
food('aurora_apple', 'Golden Apple', 4, 9.6, { always: true, dose: [{ effect: 'renew', level: 2, ticks: 100 }, { effect: 'stout', level: 1, ticks: 2400 }], hint: 'Heals quickly and gives two extra hearts for a while', also: 'aurora apple gold' });
food('enchanted_apple', 'Enchanted Golden Apple', 4, 9.6, { always: true, dose: [{ effect: 'renew', level: 2, ticks: 400 }, { effect: 'stout', level: 4, ticks: 2400 }, { effect: 'fireproof', level: 1, ticks: 6000 }, { effect: 'tough', level: 1, ticks: 6000 }], hint: 'Nobody knows how to make one. It lies in old chests, if you are very lucky', also: 'notch gold' });
food('chorus_fruit', 'Chorus Fruit', 4, 2.4, { always: true, hint: 'Whoever eats it finds themselves a few steps away', also: 'end teleport' });
food('sky_apple', 'Sky Apple', 4, 9.6, { always: true, dose: [{ effect: 'drift', level: 1, ticks: 1200 }], hint: 'The only thing a pegasus cannot resist. Whoever eats it falls softly for a minute', also: 'pegasus winged horse' });

// ------------------------------------------------------------------ brews

add('vial', 'Vial', 'brews', { hint: 'Use it on water to fill it', also: 'glass bottle' });
add('water_vial', 'Vial of Water', 'brews', { stack: 1, food: { hunger: 0, saturation: 0, leaves: 'vial' }, always: true, drink: true, hint: 'Put it into an alembic with a mushroom', also: 'bottle' });
add('potion_base', 'Plain Brew', 'brews', { stack: 1, food: { hunger: 0, saturation: 0, leaves: 'vial' }, always: true, drink: true, hint: 'Does nothing yet. In an alembic berries, resin, bones and other things give it a purpose', also: 'awkward potion' });
add('bitter_paste', 'Bitter Paste', 'brews', { hint: 'Turns what is good about a potion into its opposite', also: 'fermented spider eye' });
for (const b of BREWS.values()) {
  const e = EFFECT[b.effect];
  add(b.key, brewName(b), 'brews', { stack: 1, dose: [b.dose], also: `${e.also} ${e.name.toLowerCase()}${b.vessel === 'flask' ? ' splash' : ''}`, ...(b.vessel === 'potion' ? { food: { hunger: 0, saturation: 0, leaves: 'vial' }, always: true, drink: true } : { hint: 'Throw it. It bursts and takes hold of everybody close by' }) });
}

// ------------------------------------------------------------------ gear

export const GEAR = [
  { key: 'wood', name: 'Wooden', from: '#planks', tier: 1, speed: 2, uses: 59, hit: 0, armor: null },
  { key: 'stone', name: 'Stone', from: '#stone', tier: 2, speed: 4, uses: 131, hit: 1, armor: null },
  { key: 'copper', name: 'Copper', from: 'copper_ingot', tier: 2, speed: 5, uses: 190, hit: 1, armor: { points: [2, 4, 3, 1], uses: 11 } },
  { key: 'iron', name: 'Iron', from: 'iron_ingot', tier: 3, speed: 6, uses: 250, hit: 2, armor: { points: [2, 6, 5, 2], uses: 15 } },
  { key: 'gold', name: 'Golden', from: 'gold_ingot', tier: 1, speed: 12, uses: 32, hit: 0, armor: { points: [2, 5, 3, 1], uses: 7 } },
  { key: 'aurorite', name: 'Diamond', from: 'aurorite', tier: 4, speed: 8, uses: 1561, hit: 3, armor: { points: [3, 8, 6, 3], uses: 33 } },
  { key: 'netherite', name: 'Netherite', from: 'netherite_ingot', tier: 5, speed: 9, uses: 2031, hit: 4, armor: { points: [3, 8, 6, 3], uses: 37 } },
] as const;
for (const g of GEAR) {
  const fuel = g.key === 'wood' ? 10 : undefined;
  const t = (kind: ToolKind, name: string, damage: number, rate: number, also?: string) => add(`${g.key}_${kind}`, `${g.name} ${name}`, 'gear', { fuel, also, tool: { kind, tier: g.tier, speed: g.speed, damage, rate, uses: g.uses } });
  t('pick', 'Pick', 2 + g.hit, 1.2, 'pickaxe');
  t('axe', 'Axe', g.tier === 1 ? 7 : g.tier === 5 ? 10 : 9, g.tier < 3 && g.key !== 'gold' ? 0.8 : 1);
  t('shovel', 'Spade', 2.5 + g.hit, 1, 'shovel');
  t('hoe', 'Hoe', 1, Math.min(4, 1 + g.hit));
  t('blade', 'Blade', 4 + g.hit, 1.6, 'sword');
}
add('shears', 'Shears', 'gear', { tool: { kind: 'shears', tier: 1, speed: 5, damage: 1, rate: 2, uses: 238 }, hint: 'Use on a drumlin for wool, or on a nest that drips with honey for its comb' });
add('bow', 'Yew Bow', 'gear', { tool: { kind: 'bow', tier: 0, speed: 1, damage: 1, rate: 4, uses: 384 }, hint: 'Hold to draw, release to loose an arrow' });
add('arrow', 'Arrow', 'gear');
add('spectral_arrow', 'Spectral Arrow', 'gear', { hint: 'Outlines the target through walls for ten seconds. Even Infinity uses one up', also: 'glowing bow' });
add('shield', 'Shield', 'gear', { tool: { kind: 'shield', tier: 0, speed: 1, damage: 1, rate: 4, uses: 336 }, hint: 'Hold it up against blows and arrows from the front' });
add('firesteel', 'Firesteel', 'gear', { tool: { kind: 'steel', tier: 0, speed: 1, damage: 1, rate: 4, uses: 64 }, hint: 'Lights TNT and campfires', also: 'flint and steel lighter' });
add('rocket', 'Firework Rocket', 'gear', { hint: 'Use it while you glide and it pulls you along. From the ground it climbs and bursts. More gunpowder makes it fly longer', also: 'fireworks' });
add('rod', 'Fishing Rod', 'gear', { fuel: 15, tool: { kind: 'rod', tier: 0, speed: 1, damage: 1, rate: 4, uses: 64 }, hint: 'Cast it into water and pull when the float goes under' });
add('rune_book', 'Enchanted Book', 'gear', { stack: 1, hint: 'On an anvil its enchantments go over to something that can have them', also: 'book of runes enchantment' });
add('clock', 'Clock', 'gear', { hint: 'Tells the time, also underground' });
const BOAT = { stack: 1, fuel: 60, hint: 'Put it on water and get in. Sneak to get out', also: 'ship raft' };
for (const [k, n] of [['oak', 'Oak'], ['birch', 'Birch'], ['pine', 'Pine'], ['blossom', 'Blossom']] as const) add(`${k}_boat`, `${n} Boat`, 'works', BOAT);
for (const [k, n] of [['oak', 'Oak'], ['birch', 'Birch'], ['pine', 'Pine'], ['blossom', 'Blossom']] as const) add(`${k}_crate_boat`, `${n} Boat with Crate`, 'works', { stack: 1, fuel: 60, hint: 'Carries one person and 27 stacks. On board the satchel key opens the crate, on land sneak and use it', also: 'ship raft chest' });
add('cart', 'Mine Cart', 'works', { stack: 1, hint: 'Put it on rails and get in. Sneak to get out', also: 'minecart wagon' });
add('crate_cart', 'Cart with Crate', 'works', { stack: 1, hint: 'Carries 27 stacks', also: 'minecart chest' });
add('kiln_cart', 'Cart with Kiln', 'works', { stack: 1, hint: 'Use coal on it and it drives by itself', also: 'minecart furnace' });
add('hopper_cart', 'Cart with Hopper', 'works', { stack: 1, hint: 'Picks up what lies on its way', also: 'minecart' });
add('keg_cart', 'Cart with TNT', 'works', { stack: 1, hint: 'Goes off on a trigger rail with a signal', also: 'minecart blast keg' });
add('bucket', 'Bucket', 'gear', { stack: 16, hint: 'Scoops up still water or magma' });
add('water_bucket', 'Bucket of Water', 'gear', { stack: 1 });
add('magma_bucket', 'Bucket of Magma', 'gear', { stack: 1, fuel: 1000 });
/** Creatures that fit into a bucket of water, by the item that then has them in it. */
export const SCOOPED: Readonly<Record<string, string>> = { trout_bucket: 'trout', char_bucket: 'char', reef_bucket: 'reef_fish', puffer_bucket: 'pufferfish', axolotl_bucket: 'axolotl', tadpole_bucket: 'tadpole' };
for (const [key, name] of [['trout', 'a Trout'], ['char', 'a Char'], ['reef', 'a Reef Fish'], ['puffer', 'a Pufferfish'], ['axolotl', 'an Axolotl'], ['tadpole', 'a Tadpole']] as const) add(`${key}_bucket`, `Bucket with ${name}`, 'gear', { stack: 1, hint: 'Pour it out, and it swims again', also: 'fish' });
add('harpoon', 'Harpoon', 'gear', { tool: { kind: 'blade', tier: 3, speed: 1, damage: 9, rate: 1.1, uses: 250 }, hint: 'Use it to throw it, and go and fetch it again', also: 'trident spear' });
add('harness', 'Harness', 'gear', { stack: 1, hint: 'Put it on a grown lilt, get on and fly', also: 'happy ghast' });
add('wolf_coat', 'Wolf Armour', 'gear', { stack: 1, hint: 'Put it on your wolf. Shears take it off again' });
add('warp_stone', 'Warp Stone', 'gear', { tool: { kind: 'warp', tier: 0, speed: 1, damage: 1, rate: 4, uses: 128 }, hint: 'Hold it up for a moment, and it brings you to any waystone you know. That costs experience, more for a longer way', also: 'waystone teleport travel portable' });
add('warp_scroll', 'Warp Scroll', 'gear', { hint: 'Hold it up for a moment, and it brings you to any waystone you know. It costs no experience, but works only once', also: 'waystone teleport travel' });
add('return_scroll', 'Return Scroll', 'gear', { hint: 'Hold it up for a moment, and it brings you back to the closest waystone you know. It costs no experience, but works only once', also: 'waystone teleport travel recall home' });
add('charm', 'Charm of Second Breath', 'gear', { stack: 1, hint: 'Hold it in either hand. It takes a deadly blow for you, once', also: 'totem undying' });

export const ARMOR_NAMES = ['Hood', 'Coat', 'Leggings', 'Boots'] as const;
export const ARMOR_KEYS = ['hood', 'coat', 'leggings', 'boots'] as const;
/** What else people look for. */
const ARMOR_ALSO = ['helmet cap armour armor', 'chestplate tunic armour armor', 'trousers armour armor', 'shoes armour armor'] as const;
const DURABLE = [11, 16, 15, 13];
const armor = (key: string, name: string, points: readonly number[], uses: number) => ARMOR_KEYS.forEach((k, i) => add(`${key}_${k}`, `${name} ${ARMOR_NAMES[i]}`, 'gear', { also: ARMOR_ALSO[i], armor: { slot: i as 0, points: points[i]!, uses: uses * DURABLE[i]! } }));
armor('hide', 'Hide', [1, 3, 2, 1], 5);
for (const g of GEAR) if (g.armor) armor(g.key, g.name, g.armor.points, g.armor.uses);
add('turtle_hood', 'Turtle Hood', 'gear', { armor: { slot: 0, points: 2, uses: 275 }, hint: 'Ten more seconds of air under water' });
add(WINGS, 'Elytra', 'gear', { armor: { slot: 1, points: 0, uses: 432 }, hint: 'Wear it instead of a coat. Jump, and press jump again in the air to glide. Look down to gain speed and up to climb, and a rocket pulls you along', also: 'wings glider fly flying' });
add('crown', 'Barrow Crown', 'gear', { armor: { slot: 0, points: 3, uses: 600 }, hint: 'Swift, strong and safe from fire for as long as you wear it', also: 'nether star beacon' });

const EQUIPMENT = ['pick', 'axe', 'shovel', 'hoe', 'blade', ...ARMOR_KEYS];
export const UPGRADES = new Map(EQUIPMENT.map((k) => [`aurorite_${k}`, `netherite_${k}`]));
export function smith([template, gear, ingot]: readonly Slot[]): Stack | null {
  const key = gear && UPGRADES.get(gear.key);
  return gear && key && template?.key === 'netherite_upgrade' && ingot?.key === 'netherite_ingot' ? { ...gear, key, n: 1 } : null;
}

// ------------------------------------------------------------------ creatures

/** Puts a creature into the world, for those who build one. */
for (const [k, s] of Object.entries(SPECIES)) add(`egg_${k}`, s.name, 'beasts', { hint: 'Use it on the ground, and there it is', also: `egg spawn ${s.also ?? ''}` });
/** Which creature comes out of it when somebody puts it down: out of an egg, or out of a bucket. */
export const hatches = (key: string): MobKey | null => { const k = key.startsWith('egg_') ? key.slice(4) : key === 'dry_lilt' ? 'lilt' : SCOOPED[key]; return k && k in SPECIES ? k as MobKey : null; };

export function item(key: string): ItemDef {
  const d = ITEMS.get(key);
  if (!d) throw new Error(`unknown item ${key}`);
  return d;
}

// ------------------------------------------------------------------ tags and recipes

export const TAGS: Record<string, (key: string) => boolean> = {
  '#planks': (k) => k.endsWith('_planks'),
  '#log': (k) => k.endsWith('_log'),
  '#wool': (k) => k.startsWith('wool_'),
  '#stone': (k) => k === 'rubble' || k === 'mossy_rubble' || k === 'slate' || k === 'basalt' || k === 'blackstone',
  '#basalt': (k) => k === 'basalt' || k === 'obsidian',
  '#crystal': (k) => k === 'crystal_shard' || k === 'quartz',
  '#glow': (k) => k === 'glowcrystal' || k === 'glowstone',
  '#coal': (k) => k === 'coal' || k === 'charcoal',
  '#sand': (k) => k === 'sand' || k === 'redsand',
  '#dye': isDye,
  '#flower': (k) => k.startsWith('flower_'),
  '#woodslab': (k) => k === 'oak_slab' || k === 'pine_slab' || k === 'birch_slab' || k === 'blossom_slab',
};
export const fits = (need: string, key: string) => (need[0] === '#' ? TAGS[need]!(key) : need === key);
/** An item to show for a need, for recipe pictures. */
export const sample = (need: string) => (need[0] === '#' ? [...ITEMS.keys()].find(TAGS[need]!)! : need);

export interface Recipe { out: string; count: number; /** Written on what comes out, see runes.ts. */ lore?: string; /** Only an example: what comes out has something of what went in. */ varies?: boolean; w: number; h: number; cells: (string | null)[]; shapeless: boolean }
export const RECIPES: Recipe[] = [];

/** Rows of single letters, with the letters explained afterwards. */
function shaped(out: string, count: number, rows: string[], legend: Record<string, string>) {
  item(out);
  RECIPES.push({ out, count, w: rows[0]!.length, h: rows.length, cells: rows.flatMap((r) => [...r].map((c) => (c === ' ' ? null : legend[c]!))), shapeless: false });
}
function mix(out: string, count: number, needs: string[], { lore }: { lore?: string } = {}, varies = false) {
  item(out);
  RECIPES.push({ out, count, ...(lore ? { lore } : {}), ...(varies ? { varies } : {}), w: needs.length > 4 ? 3 : Math.min(2, needs.length), h: 1, cells: needs, shapeless: true });
}

for (const k of ['oak', 'birch', 'pine', 'blossom']) mix(`${k}_planks`, 4, [`${k}_log`]);
shaped('stick', 4, ['P', 'P'], { P: '#planks' });
shaped('workbench', 1, ['PP', 'PP'], { P: '#planks' });
for (const k of ['birch', 'pine', 'blossom']) { // before the same things from any planks at all
  const L = { P: `${k}_planks`, S: 'stick' };
  shaped(`${k}_door`, 3, ['PP', 'PP', 'PP'], L);
  shaped(`${k}_fence`, 3, ['PSP', 'PSP'], L);
  shaped(`${k}_gate`, 1, ['SPS', 'SPS'], L);
  shaped(`${k}_trapdoor`, 2, ['PPP', 'PPP'], L);
}
shaped('torch', 4, ['C', 'S'], { C: '#coal', S: 'stick' });
shaped('kiln', 1, ['RRR', 'R R', 'RRR'], { R: '#stone' });
shaped('crate', 1, ['PPP', 'P P', 'PPP'], { P: '#planks' });
for (const g of GEAR) {
  if (g.key === 'netherite') continue; // upgraded at the smithing table
  const L = { M: g.from, S: 'stick' };
  shaped(`${g.key}_pick`, 1, ['MMM', ' S ', ' S '], L);
  shaped(`${g.key}_axe`, 1, ['MM', 'MS', ' S'], L);
  shaped(`${g.key}_shovel`, 1, ['M', 'S', 'S'], L);
  shaped(`${g.key}_hoe`, 1, ['MM', ' S', ' S'], L);
  shaped(`${g.key}_blade`, 1, ['M', 'M', 'S'], L);
}
for (const [key, M] of [['hide', 'hide'], ['copper', 'copper_ingot'], ['iron', 'iron_ingot'], ['gold', 'gold_ingot'], ['aurorite', 'aurorite']] as const) {
  shaped(`${key}_hood`, 1, ['MMM', 'M M'], { M });
  shaped(`${key}_coat`, 1, ['M M', 'MMM', 'MMM'], { M });
  shaped(`${key}_leggings`, 1, ['MMM', 'M M', 'M M'], { M });
  shaped(`${key}_boots`, 1, ['M M', 'M M'], { M });
}
mix('twine', 2, ['reed', 'reed']);
mix('twine', 4, ['#wool']);
shaped('bow', 1, [' ST', 'S T', ' ST'], { S: 'stick', T: 'twine' });
shaped('arrow', 4, ['F', 'S', 'R'], { F: 'flint', S: 'stick', R: 'reed' });
shaped('arrow', 4, ['F', 'S', 'R'], { F: 'flint', S: 'stick', R: 'feather' });
shaped('spectral_arrow', 2, [' D ', 'DAD', ' D '], { A: 'arrow', D: 'glowstone_dust' });
shaped('smithing_table', 1, ['II', 'PP', 'PP'], { I: 'iron_ingot', P: '#planks' });
shaped('netherite_upgrade', 2, ['DTD', 'DND', 'DDD'], { T: 'netherite_upgrade', D: 'aurorite', N: 'netherrack' });
mix('netherite_ingot', 1, [...Array(4).fill('netherite_scrap'), ...Array(4).fill('gold_ingot')]);
shaped('chain', 1, ['N', 'I', 'N'], { N: 'iron_nugget', I: 'iron_ingot' });
shaped('ender_chest', 1, ['OOO', 'OEO', 'OOO'], { O: 'obsidian', E: 'ender_eye' });
shaped('chiseled_bricks', 1, ['S', 'S'], { S: 'ashlar_slab' });
shaped('lectern', 1, ['SSS', ' B ', ' S '], { S: '#woodslab', B: 'bookshelf' });
shaped('loom', 1, ['TT', 'PP'], { T: 'twine', P: '#planks' });
shaped('stonecutter', 1, [' I ', 'SSS'], { I: 'iron_ingot', S: 'stone' });
shaped('fletching_table', 1, ['FF', 'PP', 'PP'], { F: 'flint', P: '#planks' });
shaped('lodestone', 1, ['BBB', 'BIB', 'BBB'], { B: 'chiseled_bricks', I: 'iron_ingot' });
shaped('saddle', 1, [' H ', 'HIH'], { H: 'hide', I: 'iron_ingot' });
shaped('rope', 2, ['TT ', 'TR ', '  T'], { T: 'twine', R: 'resin' });
shaped('shears', 1, [' I', 'I '], { I: 'iron_ingot' });
shaped('bucket', 1, ['I I', ' I '], { I: 'iron_ingot' });
shaped('bed', 1, ['WWW', 'PPP'], { W: '#wool', P: '#planks' });
shaped('door', 3, ['PP', 'PP', 'PP'], { P: '#planks' });
shaped('fence', 3, ['PSP', 'PSP'], { P: '#planks', S: 'stick' });
shaped('ladder', 3, ['S S', 'SSS', 'S S'], { S: 'stick' });
shaped('lantern', 1, ['C', 'T', 'C'], { C: 'copper_ingot', T: 'torch' });
shaped('ashlar', 4, ['SS', 'SS'], { S: 'stone' });
shaped('brick', 1, ['BB', 'BB'], { B: 'fired_brick' });
shaped('roof_tile', 2, ['B B', 'BBB'], { B: 'fired_brick' });
shaped('roof_slate', 4, ['SS', 'SS'], { S: 'slate' });
shaped('thatch', 2, ['RR', 'RR'], { R: 'reed' });
shaped('thatch', 1, ['WW', 'WW'], { W: 'wheat' });
shaped('clay', 1, ['CC', 'CC'], { C: 'clay_lump' });
shaped('sandstone', 1, ['SS', 'SS'], { S: 'sand' });
mix('plaster', 4, ['sand', 'sand', 'clay_lump', 'clay_lump']);
mix('mossy_rubble', 1, ['rubble', 'moss']);
shaped('glowcrystal', 1, ['CC', 'CC'], { C: 'crystal_shard' });
for (const [bar, block] of [['thrum_dust', 'thrum_block'], ['resin', 'resin_block'], ['copper_ingot', 'copper_block'], ['iron_ingot', 'iron_block'], ['iron_nugget', 'iron_ingot'], ['netherite_ingot', 'netherite_block'], ['gold_nugget', 'gold_ingot'], ['gold_ingot', 'gold_block'], ['aurorite', 'aurorite_block']] as const) {
  shaped(block, 1, ['III', 'III', 'III'], { I: bar });
  mix(bar, 9, [block]);
}

// signals and machines
shaped('thrum_torch', 1, ['D', 'S'], { D: 'thrum_dust', S: 'stick' });
shaped('lever', 1, ['S', 'R'], { S: 'stick', R: '#stone' });
mix('stone_button', 1, ['stone']);
mix('wood_button', 1, ['#planks']);
shaped('stone_plate', 1, ['SS'], { S: 'stone' });
shaped('wood_plate', 1, ['PP'], { P: '#planks' });
shaped('copper_plate', 1, ['CC'], { C: 'copper_ingot' });
shaped('iron_plate', 1, ['II'], { I: 'iron_ingot' });
shaped('repeater', 1, ['TDT', 'SSS'], { T: 'thrum_torch', D: 'thrum_dust', S: 'stone' });
shaped('comparator', 1, [' T ', 'TCT', 'SSS'], { T: 'thrum_torch', C: '#crystal', S: 'stone' });
shaped('thrum_lamp', 1, [' D ', 'DGD', ' D '], { D: 'thrum_dust', G: '#glow' });
shaped('piston', 1, ['PPP', 'RIR', 'RDR'], { P: '#planks', R: '#stone', I: 'iron_ingot', D: 'thrum_dust' });
shaped('sticky_piston', 1, ['R', 'P'], { R: 'resin', P: 'piston' });
shaped('watcher', 1, ['RRR', 'DDC', 'RRR'], { R: '#stone', D: 'thrum_dust', C: '#crystal' });
shaped('dispenser', 1, ['RRR', 'RBR', 'RDR'], { R: '#stone', B: 'bow', D: 'thrum_dust' });
shaped('dropper', 1, ['RRR', 'R R', 'RDR'], { R: '#stone', D: 'thrum_dust' });
shaped('hopper', 1, ['I I', 'ICI', ' I '], { I: 'iron_ingot', C: 'crate' });
shaped('chime_block', 1, ['PPP', 'PDP', 'PPP'], { P: '#planks', D: 'thrum_dust' });
shaped('daylight_plate', 1, ['GGG', 'CCC', 'SSS'], { G: 'glass', C: '#crystal', S: '#woodslab' });
shaped('blast_keg', 1, ['DSD', 'SDS', 'DSD'], { D: 'spore_dust', S: '#sand' });
// the shortest ways to a rocket; what else goes into one, and what comes out then, is up to pyrotechnics()
for (const flight of [1, 2, 3]) mix('rocket', 3, ['paper', ...Array<string>(flight).fill('spore_dust')], rocket({ flight, stars: [] }));
mix('star', 1, ['spore_dust', '#dye'], starred(SPARK), true);
mix('rocket', 3, ['paper', 'spore_dust', 'star'], rocket({ flight: 1, stars: [SPARK] }), true);
shaped('iron_door', 3, ['II', 'II', 'II'], { I: 'iron_ingot' });
shaped('iron_trapdoor', 1, ['II', 'II'], { I: 'iron_ingot' });
shaped('trapdoor', 2, ['PPP', 'PPP'], { P: '#planks' });
shaped('gate', 1, ['SPS', 'SPS'], { S: 'stick', P: '#planks' });
// rails, carts and boats
shaped('rail', 16, ['I I', 'ISI', 'I I'], { I: 'iron_ingot', S: 'stick' });
shaped('drive_rail', 6, ['C C', 'CSC', 'CDC'], { C: 'gold_ingot', S: 'stick', D: 'thrum_dust' });
shaped('sensor_rail', 6, ['I I', 'IPI', 'IDI'], { I: 'iron_ingot', P: 'stone_plate', D: 'thrum_dust' });
shaped('cart', 1, ['I I', 'III'], { I: 'iron_ingot' });
mix('crate_cart', 1, ['crate', 'cart']);
mix('kiln_cart', 1, ['kiln', 'cart']);
mix('hopper_cart', 1, ['hopper', 'cart']);
mix('keg_cart', 1, ['blast_keg', 'cart']);
for (const k of ['oak', 'birch', 'pine', 'blossom']) { shaped(`${k}_boat`, 1, ['P P', 'PPP'], { P: `${k}_planks` }); mix(`${k}_crate_boat`, 1, ['crate', `${k}_boat`]); }
shaped('trigger_rail', 6, ['ISI', 'ITI', 'ISI'], { I: 'iron_ingot', S: 'stick', T: 'thrum_torch' });
// workshops
shaped('barrel', 1, ['PSP', 'P P', 'PSP'], { P: '#planks', S: '#woodslab' });
shaped('forge', 1, ['III', 'IKI', 'SSS'], { I: 'iron_ingot', K: 'kiln', S: 'stone' });
shaped('smoker', 1, [' L ', 'LKL', ' L '], { L: '#log', K: 'kiln' });
shaped('composter', 1, ['S S', 'S S', 'SSS'], { S: '#woodslab' });
shaped('rune_table', 1, [' B ', 'ASA', 'SSS'], { B: 'book', A: 'aurorite', S: '#basalt' });
shaped('anvil', 1, ['BBB', ' I ', 'III'], { B: 'iron_block', I: 'iron_ingot' });
shaped('whetstone', 1, ['SWS', 'P P'], { S: 'stick', W: 'stone_slab', P: '#planks' });
shaped('still', 1, [' G ', 'CGC', 'SSS'], { G: 'crystal_shard', C: 'copper_ingot', S: '#stone' });
shaped('pot', 1, ['B B', ' B '], { B: 'fired_brick' });
shaped('hive', 1, ['PPP', 'CCC', 'PPP'], { P: '#planks', C: 'honeycomb' });
shaped('comb_block', 1, ['CC', 'CC'], { C: 'honeycomb' });
// for the house and the road
shaped('glass_pane', 16, ['GGG', 'GGG'], { G: 'glass' });
shaped('iron_bars', 16, ['III', 'III'], { I: 'iron_ingot' });
shaped('mirror', 1, ['PGP', 'PGP', 'PCP'], { P: '#planks', G: 'glass', C: 'copper_ingot' });
// from one waystone to another
shaped('waystone', 1, [' S ', 'SWS', 'OOO'], { S: 'ashlar', W: 'warp_stone', O: '#basalt' });
shaped('warp_stone', 1, ['CPC', 'PMP', 'CPC'], { C: 'crystal_shard', P: 'flicker_pearl', M: 'penny' });
shaped('warp_scroll', 3, ['CIC', ' F ', 'PPP'], { C: 'copper_ingot', I: 'ink', F: 'flicker_pearl', P: 'paper' });
shaped('return_scroll', 3, ['CIC', 'PPP'], { C: 'copper_ingot', I: 'ink', P: 'paper' });
shaped('joiners_bench', 1, [' I ', 'PPP', 'S S'], { I: 'iron_ingot', P: '#planks', S: 'stick' });
shaped('paintbrush', 1, ['W', 'C', 'S'], { W: '#wool', C: 'copper_ingot', S: 'stick' });
shaped('sign', 3, ['PPP', 'PPP', ' S '], { P: '#planks', S: 'stick' });
shaped('paper', 3, ['RRR'], { R: 'reed' });
mix('book', 1, ['paper', 'paper', 'paper', 'hide']);
shaped('bookshelf', 1, ['PPP', 'BBB', 'PPP'], { P: '#planks', B: 'book' });
shaped('campfire', 1, [' S ', 'SCS', 'LLL'], { S: 'stick', C: '#coal', L: '#log' });
for (const [k] of B.DYES) shaped(`carpet_${k}`, 3, ['WW'], { W: `wool_${k}` });
mix('firesteel', 1, ['iron_ingot', 'flint']);
shaped('rod', 1, ['  S', ' ST', 'S T'], { S: 'stick', T: 'twine' });
shaped('shield', 1, ['PIP', 'PPP', ' P '], { P: '#planks', I: 'iron_ingot' });
shaped('clock', 1, [' C ', 'CDC', ' C '], { C: 'gold_ingot', D: 'thrum_dust' });
const PARTS: [string, string][] = [['oak', 'oak_planks'], ['birch', 'birch_planks'], ['pine', 'pine_planks'], ['blossom', 'blossom_planks'], ['stone', 'stone'], ['ashlar', 'ashlar'], ['rubble', 'rubble'], ['mossy_rubble', 'mossy_rubble'], ['brick', 'brick'], ['sandstone', 'sandstone'], ['roof_tile', 'roof_tile'], ['roof_slate', 'roof_slate'], ['thatch', 'thatch'], ['blackstone', 'blackstone'], ['blackstone_brick', 'blackstone_bricks'], ['nether_brick', 'nether_bricks'], ['end_brick', 'end_bricks'], ['purpur', 'purpur']];
for (const [k, from] of PARTS) {
  shaped(`${k}_slab`, 6, ['MMM'], { M: from });
  shaped(`${k}_stairs`, 4, ['M  ', 'MM ', 'MMM'], { M: from });
}
for (const k of ['rubble', 'mossy_rubble', 'ashlar', 'brick']) shaped(`${k}_wall`, 6, ['MMM', 'MMM'], { M: k });
const DYE_FROM: [string, string][] = [['russet', 'flower_0'], ['indigo', 'flower_1'], ['white', 'flower_2'], ['ochre', 'flower_3'], ['rose', 'flower_5'], ['moss', 'fern'], ['charcoal', '#coal']];
for (const [dye, from] of DYE_FROM) mix(`wool_${dye}`, 1, ['#wool', from]);
mix('wool_teal', 1, ['#wool', 'flower_1', 'fern']);
mix('wool_rose', 1, ['#wool', 'flower_4']);
mix('wool_charcoal', 1, ['#wool', 'ink']);
mix('wool_indigo', 1, ['#wool', 'lapis']);
mix('wool_indigo', 1, ['#wool', 'flower_6']);
mix('wool_russet', 1, ['#wool', 'beetroot']);
// what the Nether and the End are good for
mix('blaze_powder', 2, ['ember_rod']);
mix('ender_eye', 1, ['blaze_powder', 'flicker_pearl']);
mix('fire_charge', 3, ['blaze_powder', '#coal', 'spore_dust']);
shaped('end_crystal', 1, ['GGG', 'GEG', 'GTG'], { G: 'glass', E: 'ender_eye', T: 'tear' });
shaped('glowstone', 1, ['DD', 'DD'], { D: 'glowstone_dust' });
shaped('nether_bricks', 1, ['BB', 'BB'], { B: 'nether_brick' });
for (const [k, from] of [['nether_brick', 'nether_bricks'], ['blackstone', 'blackstone'], ['blackstone_brick', 'blackstone_bricks'], ['end_brick', 'end_bricks']] as const) shaped(`${k}_wall`, 6, ['MMM', 'MMM'], { M: from });
shaped('polished_blackstone', 4, ['SS', 'SS'], { S: 'blackstone' });
shaped('blackstone_bricks', 4, ['SS', 'SS'], { S: 'polished_blackstone' });
shaped('end_bricks', 4, ['SS', 'SS'], { S: 'end_stone' });
shaped('purpur', 4, ['CC', 'CC'], { C: 'popped_chorus' });
shaped('purpur_pillar', 1, ['S', 'S'], { S: 'purpur_slab' });
shaped('end_rod', 4, ['R', 'C'], { R: 'ember_rod', C: 'popped_chorus' });
shaped('shulker_box', 1, ['L', 'C', 'L'], { L: 'limpet_shell', C: 'crate' });
const TINCTURE: [string, string][] = [...DYE_FROM, ['teal', 'glow_ink'], ['indigo', 'lapis'], ['rose', 'flower_4'], ['charcoal', 'ink'], ['russet', 'beetroot']];
for (const [dye, from] of TINCTURE) { shaped(`glass_${dye}`, 8, ['GGG', 'GDG', 'GGG'], { G: 'glass', D: from }); mix(`shulker_box_${dye}`, 1, ['shulker_box', from], {}, true); }
mix('glass_magenta', 2, ['glass_rose', 'glass_indigo']);
mix('soul_lantern', 1, ['lantern', 'soul_sand']);
mix('blossom_planks', 4, ['crimson_stem']);
mix('pine_planks', 4, ['warped_stem']);
mix('snowball', 4, ['snow']);
shaped('snow', 1, ['SS', 'SS'], { S: 'snowball' });
shaped('lantern', 1, ['C', 'G', 'C'], { C: 'copper_ingot', G: 'glow_ink' });
shaped('dry_lilt', 1, [' T ', 'TMT', ' T '], { T: 'tear', M: 'moss' });
shaped('harness', 1, ['HHH', 'GWG'], { H: 'hide', G: 'glass', W: '#wool' });
shaped('turtle_hood', 1, ['SSS', 'S S'], { S: 'scute' });
shaped('wolf_coat', 1, ['P  ', 'PPP', 'P P'], { P: 'plate' });
mix('bone_meal', 3, ['bone']);
shaped('bowl', 4, ['P P', ' P '], { P: '#planks' });
shaped('bread', 1, ['WWW'], { W: 'wheat' });
mix('stew', 1, ['mushroom', 'mushroom', 'bowl']);
mix('beetroot_soup', 1, [...Array(6).fill('beetroot'), 'bowl']);
mix('hare_stew', 1, ['roast_hare', 'carrot', 'baked_potato', 'mushroom', 'bowl']);
mix('pumpkin_pie', 1, ['pumpkin', 'berries', 'egg']);
shaped('cookie', 8, ['WCW'], { W: 'wheat', C: 'cocoa_beans' });
mix('pumpkin_seeds', 4, ['pumpkin']);
mix('melon_seeds', 1, ['melon_slice']);
shaped('melon', 1, ['SSS', 'SSS', 'SSS'], { S: 'melon_slice' });
shaped('jack_o_lantern', 1, ['P', 'T'], { P: 'carved_pumpkin', T: 'torch' });
shaped('golden_carrot', 1, ['NNN', 'NCN', 'NNN'], { N: 'gold_nugget', C: 'carrot' });
shaped('glistering_melon', 1, ['NNN', 'NSN', 'NNN'], { N: 'gold_nugget', S: 'melon_slice' });
shaped('crimson_cap', 1, ['WWW', 'WWW', 'WWW'], { W: 'nether_wart' });
shaped('vial', 3, ['G G', ' G '], { G: 'glass' });
mix('bitter_paste', 1, ['spore_dust', 'berries', 'mushroom']);
mix('bitter_paste', 1, ['spider_eye', 'berries', 'mushroom']);
mix('magma_cream', 1, ['resin', 'ember_rod']);
shaped('aurora_apple', 1, ['CCC', 'CAC', 'CCC'], { C: 'gold_ingot', A: 'apple' });
shaped('sky_apple', 1, ['FGF', 'KAK', 'F F'], { F: 'feather', G: 'gust', K: 'kite_membrane', A: 'aurora_apple' });
mix('berry_tart', 1, ['wheat', 'wheat', 'berries', 'berries', 'berries']);
shaped('cake', 1, ['MMM', 'BBB', 'WWW'], { M: 'milk_bucket', B: 'berries', W: 'wheat' });
shaped('cake', 1, ['MMM', 'BEB', 'WWW'], { M: 'milk_bucket', B: 'berries', E: 'egg', W: 'wheat' });

/** Two worn pieces of the same kind give one that is good for as long as both together, and a little more. */
export function mended(grid: readonly ({ key: string; n: number; wear?: number } | null)[]): { key: string; n: number; wear?: number } | null {
  const [a, b, more] = grid.filter((s) => s), d = a && ITEMS.get(a.key), uses = d?.tool?.uses ?? d?.armor?.uses;
  if (!a || !b || more || a.key !== b.key || !uses) return null;
  const wear = Math.max(0, uses - (uses - (a.wear ?? 0)) - (uses - (b.wear ?? 0)) - Math.floor(uses * 0.05));
  return { key: a.key, n: 1, ...(wear ? { wear } : {}) };
}

/** Finds what a crafting grid makes. */
export function craft(grid: readonly (string | null)[], width: number): Recipe | null {
  const height = grid.length / width;
  let x0 = width, x1 = -1, y0 = height, y1 = -1;
  const got: string[] = [];
  grid.forEach((k, i) => {
    if (!k) return;
    got.push(k);
    const x = i % width, y = (i / width) | 0;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  });
  if (!got.length) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  for (const r of RECIPES) {
    if (r.shapeless) {
      if (r.cells.length !== got.length) continue;
      const left = [...got];
      // most specific needs first, so a tag never takes the item another need asked for by name
      const ok = [...r.cells].sort((a, b) => Number(a![0] === '#') - Number(b![0] === '#')).every((n) => { const i = left.findIndex((k) => fits(n!, k)); if (i < 0) return false; left.splice(i, 1); return true; });
      if (ok) return r;
      continue;
    }
    if (r.w !== w || r.h !== h) continue;
    for (const mirror of [false, true]) {
      let ok = true;
      for (let y = 0; y < h && ok; y++) for (let x = 0; x < w && ok; x++) {
        const need = r.cells[y * w + (mirror ? w - 1 - x : x)]!, have = grid[(y + y0) * width + x + x0]!;
        ok = need ? !!have && fits(need, have) : !have;
      }
      if (ok) return r;
    }
  }
  return null;
}

/** Item left behind in the grid after crafting with it. */
export const leftover = (key: string): string | null => (key.endsWith('_bucket') ? 'bucket' : null);

// ------------------------------------------------------------------ kiln

export const SMELT: Record<string, string> = {
  raw_copper: 'copper_ingot', raw_iron: 'iron_ingot', copper_ore: 'copper_ingot', iron_ore: 'iron_ingot', coal_ore: 'coal', aurorite_ore: 'aurorite', thrum_ore: 'thrum_dust', lapis_ore: 'lapis',
  ancient_debris: 'netherite_scrap', netherrack: 'nether_brick', quartz_ore: 'quartz', chorus_fruit: 'popped_chorus', blackstone_bricks: 'cracked_blackstone', raw_gold: 'gold_ingot', gold_ore: 'gold_ingot', nether_gold_ore: 'gold_ingot',
  ...Object.fromEntries(EQUIPMENT.map((k) => [`gold_${k}`, 'gold_nugget'])),
  sand: 'glass', redsand: 'glass', rubble: 'stone', clay_lump: 'fired_brick', clay: 'plaster', cactus: 'wool_moss',
  raw_mutton: 'roast_mutton', raw_beef: 'roast_beef', raw_pork: 'roast_pork', raw_hare: 'roast_hare', raw_poultry: 'roast_poultry', egg: 'fried_egg', raw_trout: 'roast_trout', raw_char: 'roast_char', potato: 'baked_potato',
};
export const smelted = (key: string): string | null => SMELT[key] ?? (TAGS['#log']!(key) ? 'charcoal' : null);
export const SMELT_SECONDS = 10;
/** Food to roast: a smokehouse and a campfire take nothing else. */
export const roasts = (key: string) => key === 'egg' || key === 'potato' || (key.startsWith('raw_') && !!ITEMS.get(key)?.food);
/** Three of these over a campfire call somebody whom nobody wants to meet. */
export const SKULL = 'soot_skull';
/** Does it hang over a campfire? */
export const hangs = (key: string) => roasts(key) || key === SKULL;
/** What comes out of one of the kilns: a forge takes only ore, a smokehouse and a kitchen stove only food. */
export function bakes(id: number, key: string): string | null {
  const out = smelted(key);
  if (!out || (id === B.FORGE && !/^raw_(copper|iron|gold)$|_ore$/.test(key) && out !== 'netherite_scrap' && out !== 'gold_nugget') || ((id === B.SMOKER || id === B.STOVE) && !roasts(key))) return null;
  return out;
}
/** Experience in one piece of what comes out of the fire. */
export const lesson = (out: string): number => (out === 'netherite_scrap' ? 2 : out === 'aurorite' || out === 'gold_ingot' ? 1 : out === 'copper_ingot' || out === 'iron_ingot' || out === 'thrum_dust' ? 0.7 : out.startsWith('roast_') || out === 'fried_egg' || out === 'baked_potato' ? 0.35 : out === 'fired_brick' ? 0.3 : out === 'wool_moss' ? 0.2 : out === 'charcoal' ? 0.15 : 0.1);
/** Ticks it takes there. */
export const bakeTime = (id: number) => (SMELT_SECONDS * 20) / (id === B.KILN ? 1 : 2);

// ------------------------------------------------------------------ compost

const ROTS: Record<string, number> = {
  pumpkin_pie: 1, baked_potato: 0.85, cookie: 0.85, crimson_cap: 0.85, warped_cap: 0.85, carrot: 0.65, potato: 0.65, beetroot: 0.65, pumpkin: 0.65, carved_pumpkin: 0.65, melon: 0.65, cocoa_beans: 0.65, nether_wart: 0.65, melon_slice: 0.5,
  beetroot_seeds: 0.35, pumpkin_seeds: 0.35, melon_seeds: 0.35,
};
/** How likely something raises the level in a compost bin, or 0 when it does not belong there. */
export function rots(key: string): number {
  const d = ITEMS.get(key);
  if (!d) return 0;
  if (key === 'bread' || key === 'berry_tart' || key === 'stew' || key === 'cake') return key === 'cake' ? 1 : 0.85;
  const more = ROTS[key];
  if (more) return more;
  if (key === 'apple' || key === 'wheat' || key === 'mushroom' || key === 'fern' || key.startsWith('flower_') || key === 'coral_5' || key === 'moss' || key === 'cactus') return 0.65;
  if (key === 'berries' || key === 'seeds' || key === 'tallgrass' || key === 'drygrass' || key === 'reed' || key === 'seagrass' || key === 'kelp' || key.endsWith('_leaves') || key.endsWith('_sapling')) return 0.35;
  return 0;
}

/** Does a tool earn the drops of a block, and how fast does it dig? */
export function digging(b: B.BlockDef, tool: ToolInfo | undefined): { harvest: boolean; speed: number } {
  const right = !!tool && tool.kind === b.tool;
  const harvest = b.tier === 0 || (right && tool.tier >= b.tier) || (b.id === B.COBWEB && tool?.kind === 'shears');
  let speed = right ? tool.speed : 1;
  if (tool?.kind === 'shears') speed = b.leaves || b.id === B.COBWEB ? 15 : b.id === B.WOOL ? 5 : 1;
  if (tool?.kind === 'blade') { if (b.id === B.COBWEB) speed = 15; else if (b.leaves || b.kind === 'plant') speed = 1.5; }
  return { harvest, speed };
}
/** Share of a block dug away per tick of 1/20 s. */
export function digRate(b: B.BlockDef, tool: ToolInfo | undefined, hampered: boolean, deft = 0): number {
  if (b.hardness === 0) return 1;
  if (!Number.isFinite(b.hardness)) return 0;
  const { harvest, speed: plain } = digging(b, tool), speed = plain > 1 && deft ? plain + deft * deft + 1 : plain;
  return (hampered ? speed / 5 : speed) / b.hardness / (harvest ? 30 : 100);
}
