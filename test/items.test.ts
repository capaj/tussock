import { describe, expect, it } from 'vitest';
import { Inventory, count, same, stow, take, type Slot } from '../src/game/inventory.ts';
import { ITEMS, RECIPES, SMELT, craft, digRate, digging, fits, item, sample, smelted } from '../src/game/items.ts';
import * as B from '../src/world/blocks.ts';

/** Lays a recipe out on a 3x3 bench. */
const layout = (r: (typeof RECIPES)[number], ox = 0, oy = 0) => {
  const grid: (string | null)[] = Array(9).fill(null);
  if (r.shapeless) r.cells.forEach((c, i) => { grid[i] = sample(c!); });
  else for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const c = r.cells[y * r.w + x]; grid[(y + oy) * 3 + x + ox] = c ? sample(c) : null; }
  return grid;
};

describe('recipes', () => {
  it('only mention items that exist', () => {
    for (const r of RECIPES) {
      expect(ITEMS.has(r.out), r.out).toBe(true);
      expect(r.count).toBeGreaterThan(0);
      expect(r.count).toBeLessThanOrEqual(item(r.out).stack);
      for (const c of r.cells) if (c) expect([...ITEMS.keys()].some((k) => fits(c, k)), `${r.out} needs ${c}`).toBe(true);
    }
  });
  it('each make what they promise and never hide one another', () => {
    for (const r of RECIPES) expect(craft(layout(r), 3)?.out, r.out).toBe(r.out);
  });
  it('work anywhere on the bench', () => {
    for (const r of RECIPES) if (!r.shapeless && r.w < 3 && r.h < 3) expect(craft(layout(r, 1, 1), 3)?.out, r.out).toBe(r.out);
  });
  it('make a full set of armour from 24 ingots or diamonds', () => {
    for (const [key, of, name] of [['iron', 'iron_ingot', 'Iron'], ['aurorite', 'aurorite', 'Diamond']] as const) {
      const all = ['hood', 'coat', 'leggings', 'boots'].map((k) => RECIPES.find((r) => r.out === `${key}_${k}`)!), used = all.flatMap((r) => r.cells.filter((c) => c));
      expect([used.length, new Set(used)]).toEqual([24, new Set([of])]);
      for (const r of all) expect([craft(layout(r), 3)?.out, item(r.out).name.startsWith(name), item(r.out).armor!.points > 0]).toEqual([r.out, true, true]);
    }
  });
  it('call diamonds diamonds, and find them under their old name as well', () => {
    expect(item(B.BLOCKS[B.AURORITE_ORE]!.drops(0)[0]![0]).name).toBe('Diamond');
    for (const [key, d] of ITEMS) { expect(d.name).not.toMatch(/aurorite/i); if (/^aurorite(_ore|_block)?$/.test(key)) expect(d.also).toContain('aurorite'); }
    for (const [what, key] of [['helmet', 'iron_hood'], ['chestplate', 'aurorite_coat'], ['pickaxe', 'iron_pick'], ['sword', 'aurorite_blade']] as const) expect(item(key).also).toContain(what);
  });
  it('make nothing from an empty or senseless grid', () => {
    expect(craft(Array(9).fill(null), 3)).toBeNull();
    expect(craft(['bread', 'torch', 'bone', null], 2)).toBeNull();
  });
  it('lead from a tree to stone tools and a kiln', () => {
    expect(craft(['oak_log', null, null, null], 2)).toMatchObject({ out: 'oak_planks', count: 4 });
    expect(craft(['oak_planks', null, 'oak_planks', null], 2)?.out).toBe('stick');
    expect(craft(Array(4).fill('oak_planks'), 2)?.out).toBe('workbench');
    expect(craft(['rubble', 'rubble', 'rubble', null, 'stick', null, null, 'stick', null], 3)?.out).toBe('stone_pick');
    expect(craft(['rubble', 'rubble', 'rubble', 'rubble', null, 'rubble', 'rubble', 'rubble', 'rubble'], 3)?.out).toBe('kiln');
  });
  it('smelt into items that exist', () => {
    for (const [from, to] of Object.entries(SMELT)) { expect(ITEMS.has(from), from).toBe(true); expect(ITEMS.has(to), to).toBe(true); }
    expect(smelted('birch_log')).toBe('charcoal');
    expect(smelted('torch')).toBeNull();
  });
});

describe('blocks', () => {
  it('drop items that exist, in every state', () => {
    for (const b of B.BLOCKS) {
      if (!b?.key || b.id === 0) continue;
      const drops = typeof b.drops === 'function' ? Array.from({ length: 16 }, (_, s) => (b.drops as (s: number) => [string, number, number?][])(s)).flat() : b.drops ?? [];
      for (const [key] of drops) if (!/_\d+$|undefined/.test(key)) expect(ITEMS.has(key), `${b.key} drops ${key}`).toBe(true);
    }
  });
  it('need the right tool', () => {
    const iron = B.BLOCKS[B.IRON_ORE]!;
    expect(digging(iron, item('wood_pick').tool).harvest).toBe(false);
    expect(digging(iron, item('stone_pick').tool).harvest).toBe(true);
    expect(digRate(B.BLOCKS[B.STONE]!, item('iron_pick').tool, false)).toBeGreaterThan(digRate(B.BLOCKS[B.STONE]!, item('wood_pick').tool, false));
    expect(digRate(B.BLOCKS[B.ROOTROCK]!, item('aurorite_pick').tool, false)).toBeLessThanOrEqual(0);
  });
});

describe('inventory', () => {
  it('fills started stacks first and returns what does not fit', () => {
    const slots: Slot[] = [null, { key: 'dirt', n: 60 }];
    expect(stow(slots, { key: 'dirt', n: 10 })).toBe(0);
    expect(slots).toEqual([{ key: 'dirt', n: 6 }, { key: 'dirt', n: 64 }]);
    expect(stow(slots, { key: 'dirt', n: 100 })).toBe(42);
  });
  it('never merges tools', () => {
    const slots: Slot[] = [null, null, null];
    expect(stow(slots, { key: 'iron_pick', n: 1, wear: 5 })).toBe(0);
    expect(stow(slots, { key: 'iron_pick', n: 1, wear: 5 })).toBe(0);
    expect(slots.filter(Boolean)).toHaveLength(2);
    expect(same({ key: 'iron_pick', n: 1, wear: 1 }, { key: 'iron_pick', n: 1 })).toBe(false);
  });
  it('counts and takes across stacks', () => {
    const slots: Slot[] = [{ key: 'arrow', n: 3 }, null, { key: 'arrow', n: 4 }], arrow = (k: string) => k === 'arrow';
    expect(count(slots, arrow)).toBe(7);
    expect(take(slots, arrow, 5)).toBe(5);
    expect(count(slots, arrow)).toBe(2);
  });
  it('gives back the very same thing, or one that has been used since, but never one that is less worn or has something else written on it', () => {
    const inv = new Inventory(), blade = (wear: number, lore = ''): Slot => ({ key: 'iron_blade', n: 1, ...(wear && { wear }), ...(lore && { lore }) }), dear = blade(3, 'sharp5||Widowmaker');
    inv.slots[0] = dear; inv.slots[1] = blade(9); inv.slots[2] = blade(3); inv.slots[3] = blade(1); inv.off = blade(5);
    const owe = () => inv.owe(blade(3)!), left = () => [...inv.slots.slice(0, 4), inv.off].map((s) => s?.wear ?? 0);
    expect([owe(), left()]).toEqual([0, [3, 9, 0, 1, 5]]);
    expect([owe(), left()]).toEqual([0, [3, 9, 0, 1, 0]]);
    expect([owe(), left()]).toEqual([0, [3, 0, 0, 1, 0]]);
    expect([owe(), inv.slots[0], inv.slots[3]]).toEqual([1, dear, blade(1)]);
    inv.slots[4] = { key: 'coal', n: 3 }; inv.off = { key: 'coal', n: 4 };
    expect([inv.owe({ key: 'coal', n: 5 }), inv.slots[4], inv.off]).toEqual([0, null, { key: 'coal', n: 2 }]);
    expect([inv.owe({ key: 'coal', n: 5 }), inv.off]).toEqual([3, null]);
    const crate: Slot[] = [null, { key: 'coal', n: 9 }, blade(3), blade(2)];
    inv.slots[4] = { key: 'coal', n: 3 }; inv.slots[5] = blade(4); inv.armor[0] = { key: 'iron_hood', n: 1, wear: 2 };
    expect([inv.owe({ key: 'coal', n: 5 }, crate), inv.owe(blade(3)!, crate), inv.slots[4], inv.slots[5], crate]).toEqual([0, 0, null, blade(4), [null, { key: 'coal', n: 7 }, null, blade(2)]]);
    expect([inv.owe({ key: 'iron_hood', n: 1 }), inv.armor[0]]).toEqual([0, null]); // they have put it on meanwhile
  });
  it('wears tools out', () => {
    const inv = new Inventory(), uses = item('wood_pick').tool!.uses;
    inv.held = { key: 'wood_pick', n: 1 };
    for (let i = 1; i < uses; i++) expect(inv.wear()).toBe(false);
    expect(inv.wear()).toBe(true);
    expect(inv.held).toBeNull();
  });
});
