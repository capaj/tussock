import type { Rng } from '../core/math.ts';
import { findings, ruinsIn, type Hoard } from '../world/gen/ruins.ts';
import type { Terrain } from '../world/gen/terrain.ts';
import type { Slot } from './inventory.ts';
import { item } from './items.ts';
import { draw, engraved, inscribed, type RuneKey } from './runes.ts';

/** What may come out of a chest: the thing, how many, and how likely it is beside the others. `rune`: with enchantments on it; `worn`: somebody has used it. */
interface Find { key: string; n?: readonly [number, number]; w: number; rune?: true | RuneKey; worn?: true }
/** Somebody reaches in so many times. */
interface Store { rolls: readonly [number, number]; finds: readonly Find[] }

/**
 * What lies in the chests of all those ruins, after the original. There is no gold here: copper takes its place where it is worn or worked, and the apples of
 * the northern lights where it is eaten.
 */
export const STORES: Record<Hoard, Store> = {
  portal: { rolls: [4, 8], finds: [
    { key: 'obsidian', n: [1, 2], w: 40 }, { key: 'flint', n: [1, 4], w: 40 }, { key: 'iron_ingot', n: [1, 3], w: 40 }, { key: 'firesteel', w: 40 }, { key: 'fire_charge', w: 40 }, { key: 'aurora_apple', w: 15 },
    { key: 'copper_ingot', n: [4, 12], w: 15 }, ...['pick', 'axe', 'shovel', 'hoe', 'blade', 'hood', 'coat', 'leggings', 'boots'].map((k): Find => ({ key: `copper_${k}`, w: 15, rune: true })),
    { key: 'clock', w: 5 }, { key: 'penny', n: [2, 8], w: 5 }, { key: 'copper_block', n: [1, 2], w: 1 },
  ] },
  hold: { rolls: [2, 4], finds: [
    { key: 'flicker_pearl', w: 50 }, { key: 'bread', n: [1, 3], w: 75 }, { key: 'apple', n: [1, 3], w: 75 }, { key: 'iron_ingot', n: [1, 5], w: 50 }, { key: 'copper_ingot', n: [1, 3], w: 25 }, { key: 'thrum_dust', n: [4, 9], w: 25 }, { key: 'coal', n: [3, 8], w: 25 },
    { key: 'aurorite', n: [1, 3], w: 15 }, { key: 'obsidian', n: [2, 4], w: 12 }, ...['pick', 'blade', 'hood', 'coat', 'leggings', 'boots'].map((k): Find => ({ key: `iron_${k}`, w: 20, worn: true })), { key: 'aurora_apple', w: 5 }, { key: 'saddle', w: 5 }, { key: 'rune_book', w: 6, rune: true },
  ] },
  library: { rolls: [2, 10], finds: [{ key: 'book', n: [1, 3], w: 100 }, { key: 'paper', n: [2, 7], w: 100 }, { key: 'warp_scroll', w: 5 }, { key: 'clock', w: 5 }, { key: 'rune_book', w: 60, rune: true }] },
  fort: { rolls: [2, 4], finds: [
    { key: 'copper_ingot', n: [2, 6], w: 15 }, { key: 'iron_ingot', n: [1, 5], w: 5 }, { key: 'aurorite', n: [1, 3], w: 5 }, { key: 'copper_blade', w: 5 }, { key: 'copper_coat', w: 5 }, { key: 'firesteel', w: 5 }, { key: 'magma_cream', n: [1, 3], w: 5 },
    { key: 'obsidian', n: [2, 4], w: 2 }, { key: 'saddle', w: 10 }, { key: 'wolf_coat', w: 3 }, { key: 'ember_rod', w: 4 }, { key: 'soot_skull', w: 1 },
  ] },
  city: { rolls: [5, 10], finds: [
    { key: 'coal', n: [6, 15], w: 7 }, { key: 'bone', n: [1, 15], w: 5 }, { key: 'soul_lantern', n: [1, 3], w: 5 }, { key: 'book', n: [3, 10], w: 5 }, { key: 'potion_renew', n: [1, 3], w: 5 }, { key: 'rune_book', w: 5, rune: true }, { key: 'sculk', n: [4, 10], w: 3 }, { key: 'candles_white', n: [1, 4], w: 3 },
    { key: 'flicker_pearl', n: [1, 2], w: 3 }, { key: 'crystal_shard', n: [1, 15], w: 3 }, { key: 'rune_book', w: 3, rune: 'mend' }, { key: 'aurorite_leggings', w: 2, rune: true }, { key: 'aurorite_hoe', w: 2, rune: true }, { key: 'rope', w: 2 }, { key: 'saddle', w: 2 }, { key: 'aurora_apple', n: [1, 2], w: 1 },
  ] },
  ice: { rolls: [4, 10], finds: [{ key: 'potion_renew', n: [1, 1], w: 1 }, { key: 'aurora_apple', w: 1 }, { key: 'stew', n: [1, 1], w: 2 }, { key: 'roast_beef', n: [1, 4], w: 3 }, { key: 'ice', n: [2, 7], w: 4 }, { key: 'snowball', n: [2, 6], w: 4 }] },
};

/** What was put into the chest at this place long ago, or null when none of the ruins has one there. */
export function hoardAt(t: Terrain, x: number, y: number, z: number): Hoard | null {
  for (const r of ruinsIn(t, x, z, x, z)) for (const c of findings(t, r).chests) if (c.x === x && c.y === y && c.z === z) return c.hoard;
  return null;
}
/** Lays it out, everything wherever there is still room. */
export function stocked(hoard: Hoard, r: Rng, slots: Slot[]): Slot[] {
  const { rolls: [a, b], finds } = STORES[hoard], all = finds.reduce((n, f) => n + f.w, 0);
  for (let i = r.int(a, b); i > 0; i--) {
    let w = r.next() * all;
    const f = finds.find((q) => (w -= q.w) < 0) ?? finds[0]!, d = item(f.key), uses = d.tool?.uses, at = r.int(0, slots.length - 1);
    let s: NonNullable<Slot> = { key: f.key, n: Math.min(d.stack, f.n ? r.int(f.n[0], f.n[1]) : 1) };
    if (f.worn && uses) s = { ...s, wear: Math.floor(uses * r.range(0.1, 0.6)) };
    if (f.key === 'rune_book') s = typeof f.rune === 'string' ? inscribed(s, { runes: new Map([[f.rune, 1]]) }) : engraved({ key: 'book', n: 1 }, some(r));
    else if (f.rune) s = engraved(s, draw(r, f.key, r.int(12, 30), true));
    const free = slots[at] ? slots.indexOf(null) : at;
    if (free >= 0) slots[free] = s;
  }
  return slots;
}
/** Enchantments for a book, and never none. */
function some(r: Rng) { for (let i = 0; i < 8; i++) { const got = draw(r, 'book', r.int(14, 30), true); if (got.size) return got; } return new Map<RuneKey, number>([['last', 1]]); }
