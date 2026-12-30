import type { Rng } from '../core/math.ts';
import { findings, ruinsIn, type Hoard } from '../world/gen/ruins.ts';
import type { Terrain } from '../world/gen/terrain.ts';
import type { Slot } from './inventory.ts';
import { item } from './items.ts';
import { draw, engraved, inscribed, type RuneKey } from './runes.ts';

/** What may come out of a chest: the thing, how many, and how likely it is beside the others. `rune`: with enchantments on it; `worn`: somebody has used it. */
interface Find { /** Nothing at all, if it is empty. */ key: string; n?: readonly [number, number]; w: number; rune?: true | RuneKey; /** What it would have taken at the table for those enchantments. */ grade?: readonly [number, number]; worn?: true }
/** Somebody reaches in so many times, and then into the next heap. */
interface Store { rolls: readonly [number, number]; finds: readonly Find[]; more?: readonly Store[] }
const KIT = ['pick', 'axe', 'shovel', 'hoe', 'blade'] as const, ARMS = ['hood', 'coat', 'leggings', 'boots'] as const;
/** The same for several things: all of them of one material, each as likely as the others. */
const each = (of: string, parts: readonly string[], w: number, o: Partial<Find> = {}): Find[] => parts.map((k) => ({ key: `${of}_${k}`, w, ...o }));

/** Seeds of what does not grow wild, or not everywhere. */
const sown = (w: number, n: readonly [number, number]): Find[] => ['beetroot_seeds', 'pumpkin_seeds', 'melon_seeds'].map((key) => ({ key, n, w }));

/**
 * What lies in the chests of all those ruins, after the original, as far as there is such a thing here.
 */
export const STORES: Record<Hoard, Store> = {
  pyramid: { rolls: [2, 4], finds: [
    { key: 'gold_ingot', n: [2, 6], w: 22 }, { key: 'iron_ingot', n: [1, 5], w: 19 }, { key: 'penny', n: [3, 9], w: 14 },
    { key: 'lapis', n: [4, 9], w: 11 }, { key: 'saddle', w: 8 }, { key: 'aurorite', n: [1, 3], w: 6 },
    { key: 'rune_book', rune: true, w: 8 }, { key: 'aurora_apple', w: 4 }, { key: 'enchanted_apple', w: 1 },
  ], more: [{ rolls: [2, 4], finds: [
    { key: 'bone', n: [2, 8], w: 4 }, { key: 'spore_dust', n: [1, 6], w: 3 }, { key: 'twine', n: [1, 5], w: 3 }, { key: 'sand', n: [2, 6], w: 2 },
  ] }] },
  portal: { rolls: [4, 8], finds: [
    { key: 'lodestone', w: 5 },
    { key: 'obsidian', n: [1, 2], w: 40 }, { key: 'flint', n: [1, 4], w: 40 }, { key: 'iron_ingot', n: [1, 3], w: 40 }, { key: 'firesteel', w: 40 }, { key: 'fire_charge', w: 40 }, { key: 'aurora_apple', w: 15 },
    { key: 'gold_nugget', n: [4, 24], w: 15 }, ...each('gold', [...KIT, ...ARMS], 15, { rune: true }),
    { key: 'golden_carrot', n: [4, 12], w: 5 }, { key: 'glistering_melon', n: [4, 12], w: 5 }, { key: 'clock', w: 5 }, { key: 'gold_ingot', n: [2, 8], w: 5 }, { key: 'penny', n: [2, 8], w: 5 }, { key: 'gold_block', n: [1, 2], w: 1 },
  ] },
  hold: { rolls: [2, 4], finds: [
    { key: 'flicker_pearl', w: 50 }, { key: 'bread', n: [1, 3], w: 75 }, { key: 'apple', n: [1, 3], w: 75 }, { key: 'iron_ingot', n: [1, 5], w: 50 }, { key: 'gold_ingot', n: [1, 3], w: 25 }, { key: 'thrum_dust', n: [4, 9], w: 25 }, { key: 'coal', n: [3, 8], w: 25 },
    { key: 'aurorite', n: [1, 3], w: 15 }, { key: 'obsidian', n: [2, 4], w: 12 }, ...['pick', 'blade', 'hood', 'coat', 'leggings', 'boots'].map((k): Find => ({ key: `iron_${k}`, w: 20, worn: true })), { key: 'aurora_apple', w: 5 }, { key: 'saddle', w: 5 }, { key: 'rune_book', w: 6, rune: true },
  ] },
  library: { rolls: [2, 10], finds: [{ key: 'book', n: [1, 3], w: 100 }, { key: 'paper', n: [2, 7], w: 100 }, { key: 'warp_scroll', w: 5 }, { key: 'clock', w: 5 }, { key: 'rune_book', w: 60, rune: true }] },
  fort: { rolls: [2, 4], finds: [
    { key: 'gold_ingot', n: [1, 3], w: 15 }, { key: 'iron_ingot', n: [1, 5], w: 5 }, { key: 'aurorite', n: [1, 3], w: 5 }, { key: 'gold_blade', w: 5 }, { key: 'gold_coat', w: 5 }, { key: 'firesteel', w: 5 }, { key: 'magma_cream', n: [1, 3], w: 5 }, { key: 'nether_wart', n: [3, 7], w: 5 },
    { key: 'obsidian', n: [2, 4], w: 2 }, { key: 'saddle', w: 10 }, { key: 'wolf_coat', w: 3 }, { key: 'ember_rod', w: 4 }, { key: 'soot_skull', w: 1 },
  ] },
  city: { rolls: [5, 10], finds: [
    { key: 'coal', n: [6, 15], w: 7 }, { key: 'bone', n: [1, 15], w: 5 }, { key: 'soul_lantern', n: [1, 3], w: 5 }, { key: 'book', n: [3, 10], w: 5 }, { key: 'potion_renew', n: [1, 3], w: 5 }, { key: 'rune_book', w: 5, rune: true }, { key: 'sculk', n: [4, 10], w: 3 }, { key: 'candles_white', n: [1, 4], w: 3 },
    { key: 'flicker_pearl', n: [1, 2], w: 3 }, { key: 'crystal_shard', n: [1, 15], w: 3 }, { key: 'rune_book', w: 3, rune: 'mend' }, { key: 'aurorite_leggings', w: 2, rune: true }, { key: 'aurorite_hoe', w: 2, rune: true }, { key: 'rope', w: 2 }, { key: 'saddle', w: 2 }, { key: 'aurora_apple', n: [1, 2], w: 1 },
  ] },
  ice: { rolls: [4, 10], finds: [{ key: 'potion_renew', n: [1, 1], w: 1 }, { key: 'aurora_apple', w: 1 }, { key: 'stew', n: [1, 1], w: 2 }, { key: 'roast_beef', n: [1, 4], w: 3 }, { key: 'ice', n: [2, 7], w: 4 }, { key: 'snowball', n: [2, 6], w: 4 }, { key: 'golden_carrot', n: [1, 10], w: 1 }, { key: 'baked_potato', n: [1, 10], w: 1 }] },
  // name tags, records and armour for horses do not exist here: whoever would have found some goes away empty-handed, so that everything else is as rare as in the original
  dungeon: { rolls: [1, 3], finds: [{ key: 'saddle', w: 20 }, { key: 'hide', n: [1, 5], w: 20 }, { key: 'aurora_apple', w: 15 }, { key: 'rune_book', w: 10, rune: true }, { key: 'enchanted_apple', w: 2 }, { key: '', w: 77 }], more: [
    { rolls: [1, 4], finds: [
      { key: 'wheat', n: [1, 4], w: 20 }, { key: 'bread', w: 20 }, { key: 'coal', n: [1, 4], w: 15 }, { key: 'thrum_dust', n: [1, 4], w: 15 }, { key: 'iron_ingot', n: [1, 4], w: 10 }, { key: 'bucket', w: 10 }, ...sown(10, [2, 4]), { key: 'gold_ingot', n: [1, 4], w: 5 },
    ] },
    { rolls: [3, 3], finds: [{ key: 'bone', n: [1, 8], w: 10 }, { key: 'spore_dust', n: [1, 8], w: 10 }, { key: 'rotten_meat', n: [1, 8], w: 10 }, { key: 'twine', n: [1, 8], w: 10 }] },
  ] },
  mine: { rolls: [1, 1], finds: [{ key: 'aurora_apple', w: 20 }, { key: 'rune_book', w: 10, rune: true }, { key: 'iron_pick', w: 5 }, { key: '', w: 35 }, { key: 'enchanted_apple', w: 1 }], more: [
    { rolls: [2, 4], finds: [
      { key: 'berries', n: [3, 6], w: 15 }, { key: 'bread', n: [1, 3], w: 15 }, { key: 'coal', n: [3, 8], w: 10 }, { key: 'iron_ingot', n: [1, 5], w: 10 }, ...sown(10, [2, 4]), { key: 'lapis', n: [4, 9], w: 5 }, { key: 'thrum_dust', n: [4, 9], w: 5 }, { key: 'gold_ingot', n: [1, 3], w: 5 }, { key: 'aurorite', n: [1, 2], w: 3 },
    ] },
    { rolls: [3, 3], finds: [{ key: 'rail', n: [4, 8], w: 20 }, { key: 'torch', n: [1, 16], w: 15 }, { key: 'drive_rail', n: [1, 4], w: 5 }, { key: 'sensor_rail', n: [1, 4], w: 5 }, { key: 'trigger_rail', n: [1, 4], w: 5 }] },
  ] },
  // villages: what is in a house depends on the land around it, and workshops keep what their people work with
  home_plains: { rolls: [3, 8], finds: [{ key: 'apple', n: [1, 5], w: 10 }, { key: 'potato', n: [1, 7], w: 10 }, { key: 'bread', n: [1, 4], w: 10 }, { key: 'oak_sapling', n: [1, 2], w: 5 }, { key: 'penny', n: [1, 4], w: 2 }, { key: 'flower_1', w: 2 }, { key: 'gold_nugget', n: [1, 3], w: 1 }, { key: 'feather', w: 1 }, { key: 'book', w: 1 }, { key: 'flower_0', w: 1 }] },
  home_desert: { rolls: [3, 8], finds: [{ key: 'wheat', n: [1, 7], w: 10 }, { key: 'cactus', n: [1, 4], w: 10 }, { key: 'bread', n: [1, 4], w: 10 }, { key: 'penny', n: [1, 3], w: 1 }, { key: 'clay_lump', w: 1 }, { key: 'book', w: 1 }] },
  home_savanna: { rolls: [3, 8], finds: [{ key: 'birch_sapling', n: [1, 2], w: 10 }, { key: 'seeds', n: [1, 5], w: 15 }, { key: 'bread', n: [1, 4], w: 10 }, { key: 'penny', n: [1, 4], w: 2 }, { key: 'gold_nugget', n: [1, 3], w: 1 }, { key: 'saddle', w: 1 }, { key: 'bucket', w: 1 }, { key: 'torch', n: [1, 2], w: 1 }] },
  home_snowy: { rolls: [3, 8], finds: [{ key: 'snowball', n: [1, 7], w: 10 }, { key: 'bread', n: [1, 4], w: 10 }, { key: 'potato', n: [1, 7], w: 10 }, { key: 'beetroot_seeds', n: [1, 5], w: 10 }, { key: 'coal', n: [1, 4], w: 5 }, { key: 'snow', w: 4 }, { key: 'kiln', w: 1 }, { key: 'beetroot_soup', w: 1 }, { key: 'penny', n: [1, 4], w: 1 }, { key: 'ice', w: 1 }] },
  home_taiga: { rolls: [3, 8], finds: [{ key: 'pine_log', n: [1, 5], w: 10 }, { key: 'bread', n: [1, 4], w: 10 }, { key: 'potato', n: [1, 7], w: 10 }, { key: 'pine_sapling', n: [1, 5], w: 5 }, { key: 'berries', n: [1, 7], w: 5 }, { key: 'pumpkin_seeds', n: [1, 5], w: 5 }, { key: 'pumpkin_pie', w: 1 }, { key: 'penny', n: [1, 4], w: 2 }, { key: 'iron_nugget', n: [1, 5], w: 1 }] },
  smithy: { rolls: [3, 8], finds: [{ key: 'apple', n: [1, 3], w: 15 }, { key: 'bread', n: [1, 3], w: 15 }, { key: 'iron_ingot', n: [1, 5], w: 10 }, { key: 'obsidian', n: [3, 7], w: 5 }, { key: 'gold_ingot', n: [1, 3], w: 5 }, { key: 'oak_sapling', n: [3, 7], w: 5 }, ...['blade', 'pick', 'hood', 'coat', 'leggings', 'boots'].map((k): Find => ({ key: `iron_${k}`, w: 5 })), { key: 'aurorite', n: [1, 3], w: 3 }, { key: 'saddle', w: 3 }] },
  mapmaker: { rolls: [1, 5], finds: [{ key: 'paper', n: [1, 5], w: 15 }, { key: 'bread', n: [1, 4], w: 15 }, { key: 'book', n: [1, 3], w: 10 }, { key: 'stick', n: [1, 2], w: 5 }, { key: 'clock', w: 5 }] },
  weavery: { rolls: [1, 5], finds: [{ key: 'wheat', n: [1, 6], w: 6 }, { key: 'wool_white', n: [1, 8], w: 6 }, { key: 'twine', n: [1, 3], w: 5 }, { key: 'wool_charcoal', n: [1, 3], w: 3 }, { key: 'wool_russet', n: [1, 3], w: 2 }, { key: 'shears', w: 1 }, { key: 'penny', w: 1 }] },
  masonry: { rolls: [1, 5], finds: [{ key: 'bread', n: [1, 4], w: 4 }, { key: 'stone', w: 2 }, { key: 'ashlar', w: 2 }, { key: 'clay_lump', n: [1, 3], w: 1 }, { key: 'pot', w: 1 }, { key: 'penny', w: 1 }] },
  chapel: { rolls: [3, 8], finds: [{ key: 'rotten_meat', n: [1, 4], w: 7 }, { key: 'bread', n: [1, 4], w: 7 }, { key: 'thrum_dust', n: [1, 4], w: 2 }, { key: 'lapis', n: [1, 4], w: 1 }, { key: 'gold_ingot', n: [1, 4], w: 1 }, { key: 'penny', n: [1, 4], w: 1 }] },
  fishery: { rolls: [1, 5], finds: [{ key: 'seeds', n: [1, 3], w: 3 }, { key: 'raw_trout', n: [1, 3], w: 2 }, { key: 'raw_char', n: [1, 3], w: 1 }, { key: 'coal', n: [1, 3], w: 2 }, { key: 'water_bucket', w: 1 }, { key: 'barrel', n: [1, 3], w: 1 }, { key: 'penny', w: 1 }] },
  lodge: { rolls: [1, 5], finds: [{ key: 'stick', n: [1, 3], w: 6 }, { key: 'feather', n: [1, 3], w: 6 }, { key: 'flint', n: [1, 3], w: 6 }, { key: 'raw_beef', n: [1, 3], w: 4 }, { key: 'hide', n: [1, 3], w: 4 }, { key: 'arrow', n: [1, 3], w: 2 }, { key: 'penny', w: 1 }] },
  butcher: { rolls: [1, 5], finds: [{ key: 'raw_pork', n: [1, 3], w: 6 }, { key: 'wheat', n: [1, 3], w: 6 }, { key: 'raw_beef', n: [1, 3], w: 6 }, { key: 'raw_mutton', n: [1, 3], w: 6 }, { key: 'coal', n: [1, 3], w: 3 }, { key: 'penny', w: 1 }] },
  // what the brocks have hoarded: anywhere in a bastion, at the foot of a bridge, beside the stables, and in the middle of the hall
  bastion: { rolls: [1, 1], finds: [
    { key: 'ancient_debris', w: 8 }, { key: 'netherite_scrap', w: 4 }, { key: 'rune_book', w: 8, rune: 'soul' }, { key: 'iron_boots', w: 8, rune: 'soul' },
    { key: 'aurorite_pick', w: 6, rune: true }, { key: 'aurorite_shovel', w: 6 }, { key: 'bow', w: 6, rune: true, worn: true }, { key: 'aurora_apple', w: 10 }, { key: 'spectral_arrow', n: [10, 22], w: 10 }, { key: 'honey', n: [1, 3], w: 8 }, { key: 'golden_carrot', n: [6, 17], w: 12 },
  ], more: [
    { rolls: [2, 2], finds: [{ key: 'iron_blade', w: 2, rune: true, worn: true }, { key: 'iron_block', w: 2 }, { key: 'gold_block', w: 2 }, { key: 'iron_ingot', n: [1, 6], w: 3 }, { key: 'gold_ingot', n: [1, 6], w: 3 }, { key: 'gold_blade', w: 1 }, { key: 'gold_coat', w: 1 }, { key: 'gold_hood', w: 1 }, { key: 'gold_leggings', w: 1 }, { key: 'gold_boots', w: 1, rune: true }, { key: 'crying_obsidian', n: [1, 5], w: 2 }] },
    { rolls: [3, 4], finds: [{ key: 'gilded_blackstone', n: [1, 5], w: 2 }, { key: 'chain', n: [2, 10], w: 1 }, { key: 'magma_cream', n: [2, 6], w: 2 }, { key: 'bone', n: [3, 6], w: 1 }, { key: 'gold_nugget', n: [2, 8], w: 1 }, { key: 'obsidian', n: [4, 6], w: 1 }, { key: 'twine', n: [4, 6], w: 1 }, { key: 'spectral_arrow', n: [5, 17], w: 1 }, { key: 'roast_pork', w: 1 }] },
  ] },
  spire: { rolls: [2, 6], finds: [
    { key: 'gold_ingot', n: [2, 7], w: 15 }, { key: 'iron_ingot', n: [4, 8], w: 10 }, { key: 'beetroot_seeds', n: [1, 10], w: 5 }, { key: 'aurorite', n: [2, 7], w: 5 }, { key: 'penny', n: [2, 6], w: 2 }, { key: 'saddle', w: 3 },
    ...['iron', 'aurorite'].flatMap((of) => each(of, ['pick', 'shovel', 'blade', ...ARMS], 3, { rune: true, grade: [20, 39] })),
  ] },
  bridge: { rolls: [1, 1], finds: [{ key: 'lodestone', w: 1 }], more: [
    { rolls: [1, 1], finds: [{ key: 'warp_stone', w: 1 }] },
    { rolls: [1, 2], finds: [{ key: 'bow', w: 1, rune: true, worn: true }, { key: 'spectral_arrow', n: [10, 28], w: 1 }, { key: 'gilded_blackstone', n: [8, 12], w: 1 }, { key: 'crying_obsidian', n: [3, 8], w: 1 }, { key: 'gold_block', w: 1 }, { key: 'gold_ingot', n: [4, 9], w: 1 }, { key: 'iron_ingot', n: [4, 9], w: 1 }, ...each('gold', ['blade', ...ARMS], 1, { rune: true })] },
    { rolls: [2, 4], finds: [{ key: 'twine', n: [1, 6], w: 1 }, { key: 'hide', n: [1, 3], w: 1 }, { key: 'spectral_arrow', n: [5, 17], w: 1 }, { key: 'iron_ingot', n: [1, 3], w: 1 }, { key: 'gold_nugget', n: [2, 6], w: 1 }] },
  ] },
  stable: { rolls: [1, 1], finds: [
    { key: 'ancient_debris', w: 6 }, { key: 'netherite_scrap', w: 5 },
    { key: 'aurorite_shovel', w: 15, rune: true }, { key: 'aurorite_pick', w: 12, rune: true }, { key: 'saddle', w: 12 }, { key: 'aurora_apple', w: 10 }, { key: 'gold_block', n: [2, 4], w: 16 }, { key: 'honey', n: [2, 5], w: 10 }, { key: 'golden_carrot', n: [8, 17], w: 10 },
  ], more: [{ rolls: [3, 4], finds: [{ key: 'crying_obsidian', n: [1, 5], w: 1 }, { key: 'glowstone', n: [3, 6], w: 1 }, { key: 'gilded_blackstone', n: [2, 5], w: 1 }, { key: 'soul_sand', n: [2, 7], w: 1 }, { key: 'crimson_nylium', n: [2, 7], w: 1 }, { key: 'gold_nugget', n: [2, 8], w: 1 }, { key: 'hide', n: [1, 3], w: 1 }, { key: 'spectral_arrow', n: [5, 17], w: 1 }, { key: 'twine', n: [3, 8], w: 1 }, { key: 'raw_pork', n: [2, 5], w: 1 }, { key: 'roast_pork', n: [2, 5], w: 1 }] }] },
  treasure: { rolls: [3, 3], finds: [
    { key: 'netherite_ingot', w: 4 }, { key: 'ancient_debris', n: [1, 2], w: 10 }, { key: 'netherite_scrap', w: 4 },
    { key: 'aurorite', n: [2, 6], w: 15 }, ...each('aurorite', ['blade', ...ARMS], 6, { rune: true }), { key: 'enchanted_apple', w: 2 }, { key: 'gold_block', n: [2, 5], w: 6 },
  ], more: [{ rolls: [3, 4], finds: [{ key: 'spectral_arrow', n: [12, 25], w: 1 }, { key: 'gold_block', n: [2, 5], w: 1 }, { key: 'iron_block', n: [2, 5], w: 1 }, { key: 'gold_ingot', n: [3, 9], w: 1 }, { key: 'iron_ingot', n: [3, 9], w: 1 }, { key: 'crying_obsidian', n: [3, 5], w: 1 }, { key: 'quartz', n: [8, 23], w: 1 }, { key: 'gilded_blackstone', n: [5, 15], w: 1 }, { key: 'magma_cream', n: [3, 8], w: 1 }] }] },
};

/** What was put into the chest at this place long ago, or null when none of the ruins has one there. */
export function hoardAt(t: Terrain, x: number, y: number, z: number): Hoard | null {
  for (const r of ruinsIn(t, x, z, x, z)) for (const c of findings(t, r).chests) if (c.x === x && c.y === y && c.z === z) return c.hoard;
  return null;
}
/** Lays it out, everything wherever there is still room. */
export function stocked(hoard: Hoard, r: Rng, slots: Slot[]): Slot[] {
  if (hoard === 'treasure' || (['bridge', 'bastion', 'stable'].includes(hoard) && r.chance(0.1))) {
    const n = hoard === 'treasure' ? 2 : 1;
    reach({ rolls: [1, 1], finds: [{ key: 'netherite_upgrade', n: [n, n], w: 1 }] }, r, slots);
  }
  for (const heap of [STORES[hoard], ...(STORES[hoard].more ?? [])]) reach(heap, r, slots);
  return slots;
}
function reach({ rolls: [a, b], finds }: Store, r: Rng, slots: Slot[]) {
  const all = finds.reduce((n, f) => n + f.w, 0);
  for (let i = r.int(a, b); i > 0; i--) {
    let w = r.next() * all;
    const f = finds.find((q) => (w -= q.w) < 0) ?? finds[0]!;
    if (!f.key) continue;
    const d = item(f.key), uses = d.tool?.uses, at = r.int(0, slots.length - 1);
    let s: NonNullable<Slot> = { key: f.key, n: Math.min(d.stack, f.n ? r.int(f.n[0], f.n[1]) : 1) };
    if (f.worn && uses) s = { ...s, wear: Math.floor(uses * r.range(0.1, 0.6)) };
    if (f.rune === 'soul') s = engraved(s, new Map([['soul', r.int(1, 3)]]));
    else if (f.key === 'rune_book') s = typeof f.rune === 'string' ? inscribed(s, { runes: new Map([[f.rune, 1]]) }) : engraved({ key: 'book', n: 1 }, some(r));
    else if (f.rune) s = engraved(s, draw(r, f.key, r.int(...(f.grade ?? [12, 30])), true));
    const free = slots[at] ? slots.indexOf(null) : at;
    if (free >= 0) slots[free] = s;
  }
}
/** Enchantments for a book, and never none. */
function some(r: Rng) { for (let i = 0; i < 8; i++) { const got = draw(r, 'book', r.int(14, 30), true); if (got.size) return got; } return new Map<RuneKey, number>([['last', 1]]); }
