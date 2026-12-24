import type { Rng } from '../core/math.ts';
import * as B from '../world/blocks.ts';
import { Biome } from '../world/gen/biomes.ts';
import type { HouseKind, Plot, Village } from '../world/gen/villages.ts';
import type { Slot } from './inventory.ts';
import { item } from './items.ts';
import { draw, engraved } from './runes.ts';

/** What lies in a crate: how often compared to the others, and how many there are of it. */
type Row = readonly [key: string, weight: number, least: number, most: number];

/** What every household has, whatever the land around it is like. */
const HOME: readonly Row[] = [['bread', 10, 1, 4], ['penny', 3, 1, 4], ['book', 1, 1, 1], ['feather', 2, 1, 3], ['torch', 3, 2, 6]];
const MILD: readonly Row[] = [['apple', 10, 1, 5], ['berries', 8, 1, 6], ['seeds', 4, 2, 6], ['egg', 2, 1, 3], ['flower_0', 1, 1, 1], ['flower_3', 1, 1, 1]];
const COLD: readonly Row[] = [['berries', 7, 1, 7], ['pine_log', 8, 1, 5], ['pine_sapling', 5, 1, 4], ['coal', 6, 1, 4], ['snowball', 5, 1, 7], ['fern', 2, 1, 3], ['stew', 1, 1, 1]];
const DRY: readonly Row[] = [['wheat', 10, 1, 7], ['cactus', 8, 1, 4], ['clay_lump', 3, 1, 3], ['drygrass', 2, 1, 3], ['bucket', 1, 1, 1]];
/** And what belongs to a trade, or to a place that is not a house at all. */
const WORK: Partial<Record<HouseKind, readonly Row[]>> = {
  smithy: [['iron_ingot', 12, 1, 5], ['copper_ingot', 6, 2, 6], ['coal', 8, 2, 6], ['stick', 6, 1, 3], ['bread', 9, 1, 3], ['apple', 7, 1, 3], ['iron_pick', 5, 1, 1], ['iron_blade', 5, 1, 1], ['iron_shovel', 3, 1, 1], ['iron_hood', 3, 1, 1], ['iron_coat', 3, 1, 1], ['iron_leggings', 3, 1, 1], ['iron_boots', 3, 1, 1], ['aurorite', 4, 1, 3], ['saddle', 3, 1, 1]],
  library: [['paper', 10, 2, 6], ['book', 8, 1, 3], ['bread', 6, 1, 4], ['feather', 4, 1, 3], ['ink', 3, 1, 2], ['crystal_shard', 3, 1, 3], ['penny', 2, 1, 3]],
  mapper: [['paper', 15, 1, 5], ['bread', 11, 1, 4], ['stick', 5, 1, 2], ['ink', 4, 1, 2], ['feather', 4, 1, 3], ['clock', 2, 1, 1], ['penny', 2, 1, 3]],
  mason: [['bread', 8, 1, 4], ['clay_lump', 5, 1, 4], ['fired_brick', 5, 2, 6], ['stone', 4, 1, 4], ['ashlar', 4, 1, 4], ['pot', 2, 1, 1], ['wool_ochre', 1, 1, 1], ['penny', 2, 1, 2]],
  weaver: [['wool_white', 6, 1, 8], ['wheat', 6, 1, 6], ['twine', 5, 2, 6], ['wool_charcoal', 3, 1, 3], ['wool_russet', 2, 1, 3], ['wool_indigo', 2, 1, 3], ['shears', 2, 1, 1], ['penny', 2, 1, 2]],
  butcher: [['raw_pork', 6, 1, 3], ['raw_beef', 6, 1, 3], ['raw_mutton', 6, 1, 3], ['wheat', 5, 1, 3], ['coal', 4, 1, 3], ['bone', 2, 1, 3], ['penny', 2, 1, 2]],
  tanner: [['bread', 5, 1, 4], ['hide', 5, 1, 4], ['hide_coat', 2, 1, 1], ['hide_hood', 2, 1, 1], ['hide_leggings', 2, 1, 1], ['hide_boots', 2, 1, 1], ['rope', 3, 1, 2], ['saddle', 2, 1, 1], ['penny', 2, 1, 4]],
  fletcher: [['arrow', 6, 2, 8], ['feather', 6, 1, 3], ['flint', 6, 1, 3], ['stick', 6, 1, 3], ['egg', 2, 1, 3], ['twine', 3, 1, 3], ['bow', 1, 1, 1], ['penny', 2, 1, 2]],
  chapel: [['bread', 7, 1, 4], ['rotten_meat', 4, 1, 4], ['crystal_shard', 4, 1, 4], ['vial', 4, 1, 3], ['thrum_dust', 3, 1, 4], ['copper_ingot', 2, 1, 4], ['potion_mend', 2, 1, 1], ['penny', 3, 1, 4]],
  fisher: [['raw_trout', 5, 1, 3], ['raw_char', 3, 1, 3], ['twine', 4, 1, 3], ['seeds', 3, 1, 3], ['coal', 3, 1, 3], ['rod', 1, 1, 1], ['water_bucket', 1, 1, 1], ['nautilus_shell', 1, 1, 1], ['penny', 2, 1, 2]],
  stable: [['wheat', 10, 2, 8], ['apple', 5, 1, 3], ['rope', 5, 1, 2], ['bread', 3, 1, 3], ['saddle', 3, 1, 1], ['hide', 2, 1, 2]],
  stall: [['apple', 6, 1, 5], ['bread', 6, 1, 3], ['berries', 5, 2, 7], ['egg', 3, 1, 4], ['wheat', 4, 1, 5], ['honey', 1, 1, 1], ['penny', 3, 1, 3]],
  stack: [['wheat', 10, 2, 9], ['seeds', 9, 2, 8], ['bone_meal', 4, 1, 4], ['apple', 3, 1, 3], ['stick', 3, 1, 4]],
  square: [['apple', 5, 1, 4], ['wheat', 6, 1, 6], ['torch', 5, 2, 6], ['rope', 2, 1, 1], ['bread', 4, 1, 2]],
};
const dry = (v: Village) => v.biome === Biome.Dunes || v.biome === Biome.Canyon, cold = (v: Village) => v.biome === Biome.Taiga || v.biome === Biome.Snowfield;
/** What the people of a house may have put into their crates and barrels. */
export const table = (v: Village, kind: HouseKind): readonly Row[] => WORK[kind] ?? [...HOME, ...(dry(v) ? DRY : cold(v) ? COLD : MILD)];

/** Fills a crate or a barrel of a house nobody has looked into yet. */
export function stock(v: Village, p: Plot, id: number, r: Rng): Slot[] {
  const slots: Slot[] = Array(B.ROOM[id] ?? 27).fill(null), rows = table(v, p.kind), all = rows.reduce((n, q) => n + q[1], 0);
  const put = (s: NonNullable<Slot>) => { const at = r.int(0, slots.length - 1); slots[at] ??= s; };
  // the good things are in the crates; into a barrel goes what is left over, if anything is
  for (let n = id === B.BARREL ? Math.max(0, r.int(-1, 3)) : p.kind === 'smithy' || p.kind === 'cot' || p.kind === 'house' ? r.int(3, 8) : r.int(2, 6); n > 0; n--) {
    let k = r.next() * all, i = 0;
    while (i < rows.length - 1 && (k -= rows[i]![1]) >= 0) i++;
    const [key, , a, b] = rows[i]!, { tool, armor, stack } = item(key), uses = tool?.uses ?? armor?.uses;
    put({ key, n: Math.min(stack, r.int(a, b)), ...(uses ? { wear: Math.floor(uses * r.range(0.05, 0.5)) } : {}) });
  }
  // whoever reads a lot has come across a rune or two
  if (p.kind === 'library' && id === B.CRATE && r.chance(0.5)) { const runes = draw(r, 'book', r.int(12, 30), true); if (runes.size) put(engraved({ key: 'book', n: 1 }, runes)); }
  return slots;
}
