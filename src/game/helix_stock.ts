import * as B from '../world/blocks.ts';
import * as F from '../world/furniture.ts';
import type { Slot, Stack } from './inventory.ts';
import { WINGS, item } from './items.ts';
import { engraved, type RuneKey } from './runes.ts';

/*
 * Pre-stocked treasures, armor sets, and kitchen food for Helix's Town.
 * Populated lazily the first time each container is opened or broken in Sim.loot(),
 * working identically across singleplayer and multiplayer servers without touching
 * non-Helix worlds.
 */

type Entry = readonly [key: string, n?: number, runes?: ReadonlyArray<readonly [RuneKey, number]>];

function pack(entries: readonly Entry[]): Slot[] {
  const slots: Slot[] = Array(27).fill(null);
  for (let i = 0; i < entries.length && i < 27; i++) {
    const [key, count = 1, runes] = entries[i]!;
    const def = item(key);
    let s: Stack = { key, n: Math.min(def.stack, count) };
    if (runes && runes.length) s = engraved(s, new Map(runes));
    slots[i] = s;
  }
  return slots;
}

/** Precious metals, diamonds, gold, copper, silver pennies & gems (Basement Vault). */
const TREASURE_METALS: readonly Entry[] = [
  ['aurorite', 64], ['aurorite', 32], ['aurorite_block', 16],
  ['gold_ingot', 64], ['gold_block', 24], ['gold_nugget', 64],
  ['copper_ingot', 64], ['copper_block', 32], ['copper_ingot', 32],
  ['penny', 64], ['penny', 64], ['iron_ingot', 64],
  ['iron_block', 24], ['iron_nugget', 64], ['netherite_ingot', 12],
  ['netherite_block', 4], ['netherite_scrap', 16], ['netherite_upgrade', 4],
  ['lapis', 64], ['crystal_shard', 48], ['glowstone_dust', 32],
  ['aurora_apple', 16], ['enchanted_apple', 4], ['flicker_pearl', 16],
  ['ender_eye', 12], ['charm', 1], ['clock', 1],
];

/** Second vault hoard: sparkling blocks, coins, jewels, and enchanted tomes. */
const TREASURE_VAULT: readonly Entry[] = [
  ['aurorite_block', 24], ['aurorite', 64], ['gold_block', 32],
  ['gold_ingot', 64], ['copper_block', 32], ['copper_ingot', 64],
  ['penny', 64], ['penny', 48], ['iron_block', 32],
  ['iron_ingot', 64], ['netherite_ingot', 8], ['netherite_scrap', 12],
  ['lapis', 64], ['crystal_shard', 32], ['quartz', 64],
  ['enchanted_apple', 3], ['aurora_apple', 16], ['sky_apple', 8],
  ['dragon_heart', 1], ['charm', 1], ['warp_stone', 1],
  ['warp_scroll', 8], ['return_scroll', 8], ['rocket', 32],
  ['rune_book', 1, [['ward', 4], ['last', 3]]], ['rune_book', 1, [['keen', 5], ['mend', 1]]], ['rune_book', 1, [['bounty', 3], ['deft', 5]]],
];

/** Royal Armory 1: Enchanted Netherite & Diamond armor sets + legendary tools. */
const ARMORY_ELITE: readonly Entry[] = [
  // Full Enchanted Netherite Armor
  ['netherite_hood', 1, [['ward', 4], ['last', 3], ['mend', 1]]],
  ['netherite_coat', 1, [['ward', 4], ['last', 3], ['mend', 1]]],
  ['netherite_leggings', 1, [['ward', 4], ['last', 3], ['mend', 1]]],
  ['netherite_boots', 1, [['ward', 4], ['feather', 4], ['mend', 1]]],
  // Full Enchanted Diamond Armor
  ['aurorite_hood', 1, [['ward', 4], ['breath', 3], ['last', 3]]],
  ['aurorite_coat', 1, [['ward', 4], ['last', 3]]],
  ['aurorite_leggings', 1, [['ward', 4], ['last', 3]]],
  ['aurorite_boots', 1, [['ward', 4], ['feather', 4], ['stride', 3]]],
  // Spare Diamond Armor Set for a friend
  ['aurorite_hood', 1], ['aurorite_coat', 1], ['aurorite_leggings', 1], ['aurorite_boots', 1],
  // Crown, Elytra, Shield & Weapons
  ['crown', 1],
  [WINGS, 1, [['last', 3], ['mend', 1]]],
  ['shield', 1, [['last', 3]]],
  ['netherite_blade', 1, [['keen', 5], ['spoils', 3], ['mend', 1]]],
  ['netherite_pick', 1, [['deft', 5], ['bounty', 3], ['mend', 1]]],
  ['aurorite_blade', 1, [['keen', 4], ['scorch', 2]]],
  ['aurorite_pick', 1, [['deft', 4], ['gentle', 1]]],
  ['aurorite_axe', 1, [['deft', 4], ['last', 3]]],
  ['aurorite_shovel', 1, [['deft', 4]]],
  ['bow', 1, [['force', 5], ['endless', 1], ['flame', 1]]],
  ['spectral_arrow', 64], ['arrow', 64], ['rocket', 64],
  ['aurorite', 32], ['penny', 32],
];

/** Royal Armory 2: Full Golden, Iron & Copper armor sets + aquatic/pet gear. */
const ARMORY_METALS: readonly Entry[] = [
  // Full Enchanted Golden Armor
  ['gold_hood', 1, [['ward', 3], ['last', 3]]],
  ['gold_coat', 1, [['ward', 3], ['last', 3]]],
  ['gold_leggings', 1, [['ward', 3], ['last', 3]]],
  ['gold_boots', 1, [['ward', 3], ['feather', 3]]],
  // Full Iron Armor
  ['iron_hood', 1, [['ward', 2]]],
  ['iron_coat', 1, [['ward', 2]]],
  ['iron_leggings', 1, [['ward', 2]]],
  ['iron_boots', 1, [['ward', 2]]],
  // Full Copper Armor
  ['copper_hood', 1, [['ward', 2]]],
  ['copper_coat', 1, [['ward', 2]]],
  ['copper_leggings', 1, [['ward', 2]]],
  ['copper_boots', 1, [['ward', 2]]],
  // Extra Iron & Golden pieces + specialty gear
  ['turtle_hood', 1, [['breath', 3]]],
  ['wolf_coat', 1],
  ['wolf_coat', 1],
  ['shield', 1],
  ['harpoon', 1, [['loyal', 3], ['last', 3]]],
  ['iron_blade', 1], ['iron_pick', 1], ['copper_pick', 1],
  ['gold_blade', 1, [['keen', 3]]],
  ['saddle', 1], ['harness', 1], ['goat_horn', 1],
  ['gold_ingot', 32], ['copper_ingot', 32], ['iron_ingot', 32],
];

/** Underwater Chamber Treasure Chest: mixed diamonds, gold, copper, silver & armor. */
const AQUARIUM_TREASURE: readonly Entry[] = [
  ['aurorite', 48], ['aurorite_block', 12], ['gold_ingot', 48],
  ['gold_block', 16], ['copper_ingot', 48], ['copper_block', 16],
  ['penny', 64], ['iron_ingot', 48], ['iron_block', 12],
  ['netherite_ingot', 6], ['lapis', 48], ['crystal_shard', 32],
  ['aurora_apple', 12], ['enchanted_apple', 2], ['nautilus_shell', 16],
  ['limpet_shell', 8], ['flicker_pearl', 16], ['ender_eye', 8],
  ['aurorite_hood', 1, [['breath', 3], ['ward', 3]]],
  ['aurorite_coat', 1, [['ward', 3]]],
  ['aurorite_leggings', 1, [['ward', 3]]],
  ['aurorite_boots', 1, [['stride', 3], ['ward', 3]]],
  ['turtle_hood', 1], ['charm', 1], ['potion_gills', 1],
  ['potion_owl', 1], ['potion_renew', 1],
];

/** Underwater Chamber Cozy Armory & Relics Chest. */
const AQUARIUM_ARMORY: readonly Entry[] = [
  ['netherite_hood', 1, [['ward', 4]]], ['netherite_coat', 1, [['ward', 4]]],
  ['netherite_leggings', 1, [['ward', 4]]], ['netherite_boots', 1, [['ward', 4]]],
  ['gold_hood', 1], ['gold_coat', 1], ['gold_leggings', 1], ['gold_boots', 1],
  ['iron_hood', 1], ['iron_coat', 1], ['iron_leggings', 1], ['iron_boots', 1],
  ['copper_hood', 1], ['copper_coat', 1], ['copper_leggings', 1], ['copper_boots', 1],
  [WINGS, 1], ['shield', 1], ['aurorite_blade', 1, [['keen', 4]]],
  ['aurorite_pick', 1, [['deft', 4]]], ['harpoon', 1], ['bow', 1],
  ['arrow', 48], ['rocket', 32], ['aurorite', 24], ['gold_ingot', 24], ['penny', 32],
];

/** Helix's Kitchen Modern Fridge — 27 slots packed full of hearty food, sweets & cold drinks. */
const FRIDGE_FEAST: readonly Entry[] = [
  // Top shelf: hearty roasts & hot dishes
  ['roast_beef', 16], ['roast_pork', 16], ['roast_poultry', 16],
  ['roast_mutton', 16], ['roast_trout', 16], ['roast_char', 16],
  ['roast_hare', 12], ['stew', 1], ['stew', 1],
  // Middle shelf: fresh bakery, fruit, breakfast & sweets
  ['bread', 24], ['berry_tart', 16], ['cake', 1],
  ['cake', 1], ['fried_egg', 16], ['egg', 16],
  ['apple', 24], ['berries', 24], ['honey', 12],
  // Bottom shelf: chilled milk, water, golden treats & fresh ingredients
  ['milk_bucket', 1], ['milk_bucket', 1], ['water_vial', 1],
  ['aurora_apple', 8], ['sky_apple', 4], ['raw_beef', 12],
  ['raw_poultry', 12], ['raw_trout', 12], ['raw_char', 12],
];

/** Cozy kitchen wall cupboards & basement pantry snacks. */
const PANTRY_COZY: readonly Entry[] = [
  ['bread', 16], ['berry_tart', 12], ['apple', 16],
  ['berries', 16], ['honey', 8], ['cake', 1],
  ['stew', 1], ['fried_egg', 12], ['roast_poultry', 12],
  ['roast_beef', 12], ['aurora_apple', 4], ['sky_apple', 2],
  ['milk_bucket', 1], ['water_vial', 1], ['bowl', 8],
  ['wheat', 16], ['egg', 12], ['roast_trout', 8],
];

/** Kevin's Fridge Feast: hamburgers, fries, pizza slices, cakes, fruit & cold drinks. */
const KEVIN_FRIDGE: readonly Entry[] = [
  ['hamburger', 16], ['fries', 16], ['pizza_slice', 16],
  ['cake', 1], ['cake', 1], ['berry_tart', 16],
  ['roast_beef', 16], ['roast_poultry', 16], ['roast_pork', 16],
  ['bread', 24], ['apple', 24], ['berries', 24],
  ['honey', 12], ['fried_egg', 16], ['stew', 1],
  ['milk_bucket', 1], ['milk_bucket', 1], ['water_vial', 1],
  ['aurora_apple', 8], ['sky_apple', 4], ['roast_trout', 12],
  ['roast_mutton', 12], ['roast_hare', 12], ['egg', 16],
  ['raw_beef', 8], ['raw_poultry', 8], ['bowl', 8],
];

/** Kevin's Diamond & Ender Pearl Treasure Stash (homage to pLANAN3IJlQ & _1JkImb7J5A!). */
const KEVIN_STASH: readonly Entry[] = [
  ['aurorite', 64], ['aurorite_block', 12], ['flicker_pearl', 16],
  ['flicker_pearl', 16], ['gold_ingot', 48], ['gold_block', 8],
  ['copper_ingot', 48], ['penny', 64], ['iron_ingot', 48],
  ['aurorite_hood', 1, [['ward', 3]]], ['aurorite_coat', 1, [['ward', 3]]],
  ['aurorite_leggings', 1, [['ward', 3]]], ['aurorite_boots', 1, [['feather', 3]]],
  ['aurorite_blade', 1, [['keen', 4]]], ['aurorite_pick', 1, [['deft', 4]]],
  ['rocket', 48], ['aurora_apple', 12], ['enchanted_apple', 2],
  ['hamburger', 8], ['pizza_slice', 8], ['cake', 1],
  ['lapis', 32], ['crystal_shard', 24], ['ender_eye', 8],
  ['shield', 1], ['bow', 1, [['force', 4]]], ['arrow', 48],
];

/** TOY Store Gift & Prize Chest: fireworks, horns, music discs, sweets & fun toys. */
const TOY_PRIZES: readonly Entry[] = [
  ['rocket', 32], ['rocket', 32], ['goat_horn', 1],
  ['cake', 1], ['cake', 1], ['berry_tart', 16],
  ['penny', 64], ['gold_ingot', 16], ['aurorite', 8],
  ['snowball', 16], ['flicker_pearl', 8], ['clock', 1],
  ['lantern', 8], ['honey', 12], ['apple', 16],
  ['berries', 16], ['aurora_apple', 4], ['saddle', 1],
];

/** IKEA Self-Serve Flat-Pack Furniture Chest: real Scandinavian furniture ready to furnish any home. */
const IKEA_FLATPACK: readonly Entry[] = [
  ['sofa_birch_indigo', 4], ['armchair_birch_ochre', 4], ['chair_birch_indigo', 8],
  ['table_birch', 4], ['coffee_table_birch_glass', 4], ['nightstand_birch', 4],
  ['desk_birch_indigo', 2], ['bookcase_birch', 4], ['wardrobe_birch_mirrored', 2],
  ['drawers_white_wood', 4], ['counter_white_marble', 6], ['bar_stool_chrome_indigo', 4],
  ['table_lamp_porcelain_white', 4], ['floor_lamp_chrome_white', 2], ['wall_clock_birch', 2],
  ['joiners_bench', 1], ['bed', 2], ['carpet_indigo', 16],
  ['carpet_ochre', 16], ['wool_indigo', 16], ['wool_ochre', 16],
  ['birch_planks', 32], ['oak_planks', 32], ['penny', 32],
];

const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;

/** Exact pre-stocked containers in Helix's Town by lower-half world coordinates. */
const HELIX_STOCK = new Map<string, { id: number; kind?: number; entries: readonly Entry[] }>([
  // --- Helix's Villa Kitchen (Y = 66..68) ---
  [keyOf(9, 66, 2), { id: B.MODERN_TALL, kind: 0, entries: FRIDGE_FEAST }], // Helix's Modern Fridge!
  [keyOf(9, 68, 4), { id: F.ID.wall_cupboard!, entries: PANTRY_COZY }], // Overhead cupboard 1
  [keyOf(9, 68, 5), { id: F.ID.wall_cupboard!, entries: PANTRY_COZY }], // Overhead cupboard 2

  // --- Helix's Basement Foyer Treasure & Armory Row (Y = 55, Z = 16) ---
  [keyOf(-3, 55, 16), { id: B.CRATE, entries: TREASURE_METALS }],
  [keyOf(-2, 55, 16), { id: B.CRATE, entries: TREASURE_VAULT }],
  [keyOf(2, 55, 16), { id: B.CRATE, entries: ARMORY_ELITE }],
  [keyOf(3, 55, 16), { id: B.CRATE, entries: ARMORY_METALS }],

  // --- Helix's Basement Secret Side Vault & Pantry Room (X = -8..-5, Y = 55, Z = 13..16) ---
  [keyOf(-7, 55, 13), { id: B.CRATE, entries: TREASURE_VAULT }],
  [keyOf(-6, 55, 13), { id: B.CRATE, entries: ARMORY_ELITE }],
  [keyOf(-5, 55, 13), { id: B.CRATE, entries: ARMORY_METALS }],
  [keyOf(-7, 55, 16), { id: B.CRATE, entries: PANTRY_COZY }],
  [keyOf(-6, 55, 16), { id: B.CRATE, entries: TREASURE_METALS }],
  [keyOf(-8, 55, 14), { id: F.ID.counter!, entries: PANTRY_COZY }],
  [keyOf(-8, 55, 16), { id: F.ID.counter!, entries: PANTRY_COZY }],

  // --- Helix's Underwater Coral Aquarium Living Chamber (X = -2..1, Y = 55, Z = 6) ---
  [keyOf(-2, 55, 6), { id: B.CRATE, entries: TREASURE_METALS }],
  [keyOf(-1, 55, 6), { id: B.CRATE, entries: ARMORY_ELITE }],
  [keyOf(0, 55, 6), { id: B.CRATE, entries: AQUARIUM_TREASURE }],
  [keyOf(1, 55, 6), { id: B.CRATE, entries: AQUARIUM_ARMORY }],

  // --- White Hill House Kitchen Fridge (Y = 70) ---
  [keyOf(4, 70, -46), { id: B.MODERN_TALL, kind: 0, entries: FRIDGE_FEAST }],

  // --- Kevin's Red Sunglasses House Kitchen & Diamond Stashes (Y = 66..72) ---
  [keyOf(-23, 66, 11), { id: B.MODERN_TALL, kind: 0, entries: KEVIN_FRIDGE }],
  [keyOf(-23, 68, 12), { id: F.ID.wall_cupboard!, entries: PANTRY_COZY }],
  [keyOf(-23, 68, 13), { id: F.ID.wall_cupboard!, entries: PANTRY_COZY }],
  [keyOf(-23, 66, 4), { id: B.CRATE, entries: KEVIN_STASH }],
  [keyOf(-23, 66, 5), { id: B.CRATE, entries: ARMORY_METALS }],
  [keyOf(-40, 72, 2), { id: B.CRATE, entries: KEVIN_STASH }],

  // --- GYM Protein & Hydration Fridge (Y = 66) ---
  [keyOf(71, 66, -33), { id: B.MODERN_TALL, kind: 0, entries: FRIDGE_FEAST }],

  // --- TOY Store Gift & Prize Chest (Y = 66) ---
  [keyOf(-90, 66, 9), { id: B.CRATE, entries: TOY_PRIZES }],

  // --- IKEA Dream Kitchen Fridge, Swedish Bistro Fridge & Flat-Pack Furniture Chests ---
  [keyOf(-65, 66, -9), { id: B.MODERN_TALL, kind: 0, entries: FRIDGE_FEAST }],
  [keyOf(-63, 66, 9), { id: B.CRATE, entries: IKEA_FLATPACK }],
  [keyOf(-68, 72, 9), { id: B.MODERN_TALL, kind: 0, entries: FRIDGE_FEAST }],
  [keyOf(-55, 72, 8), { id: B.CRATE, entries: IKEA_FLATPACK }],
]);

/** Returns pre-stocked 27-slot contents for a known Helix's Town chest, fridge, or pantry container, or null. */
export function helixStockAt(x: number, y: number, z: number, voxel: number): Slot[] | null {
  const hit = HELIX_STOCK.get(keyOf(x, y, z));
  if (!hit || (voxel & 255) !== hit.id) return null;
  if (hit.kind !== undefined && ((voxel >> 12) !== hit.kind || ((voxel >> 8) & 8) !== 0)) return null;
  return pack(hit.entries);
}
