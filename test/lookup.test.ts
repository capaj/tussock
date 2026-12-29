import { describe, expect, it } from 'vitest';
import { DYES, FINISHES } from '../src/data/palette.ts';
import { SPECIES } from '../src/entity/species.ts';
import { ITEMS, RECIPES, SMELT, TAGS, craft, item } from '../src/game/items.ts';
import { WARES, price } from '../src/game/joiner.ts';
import { CRAFTS, TABS, everything, finder, lacks, maker, members, shelved, sources, uses, type Craft, type Way } from '../src/game/lookup.ts';
import { DEALS } from '../src/game/trades.ts';

const all = (Object.keys(CRAFTS) as Craft[]).flatMap((c) => everything(c));
const found = (text: string, creative = false) => shelved(creative).filter(finder(text)).map((d) => d.key);
const by = (l: Way[], c: Craft) => l.filter((w) => w.craft === c);

describe('looking things up', () => {
  it('knows every recipe from both sides', () => {
    for (const r of RECIPES) {
      const [way] = sources(r.out).filter((w) => w.recipe === r);
      expect([way?.craft, way?.gives[0]!.n, way?.takes.map((n) => n?.key ?? null)]).toEqual(['craft', r.count, [...r.cells]]);
      for (const c of new Set(r.cells)) if (c) expect(uses(members(c)[0]!).some((w) => w.recipe === r)).toBe(true);
      if (r.shapeless || r.w > 3) continue;
      const grid = Array.from({ length: 9 }, (_, i) => (i % 3 < r.w && Math.floor(i / 3) < r.h ? r.cells[Math.floor(i / 3) * r.w + (i % 3)] : null)).map((c) => (c ? members(c)[0]! : null));
      expect(craft(grid, 3)?.out).toBe(r.out); // it is shown the way it works
    }
  });
  it('names only things there are, and says so many of them as really come out', () => {
    const real = (key: string) => ITEMS.has(key) || !!TAGS[key];
    expect(all.flatMap((w) => [...w.takes.flatMap((n) => (n ? [n.key] : [])), ...w.gives.map((s) => s.key), ...w.by]).filter((k) => !real(k))).toEqual([]);
    for (const w of all) { expect(w.takes.some((n) => n)).toBe(true); expect(w.cols).toBeGreaterThan(0); for (const s of [...w.takes, ...w.gives]) if (s) expect(s.n).toBeGreaterThan(0); }
  });
  it('covers every craft: fires, brews, trades, creatures and what one does by hand', () => {
    for (const c of Object.keys(CRAFTS) as Craft[]) {
      if (c === 'smith') expect(everything(c)).toHaveLength(9);
      else expect(everything(c).length, c).toBeGreaterThan(9);
    }
    for (const [from, to] of Object.entries(SMELT)) expect(by(sources(to), 'bake').some((w) => w.takes[0]!.key === from)).toBe(true);
    expect(by(sources('iron_ingot'), 'bake')[0]).toMatchObject({ takes: [{ key: 'raw_iron', n: 1 }], by: expect.arrayContaining(['kiln', 'forge']), says: '10 seconds in a kiln, 5 in the others' });
    expect(by(uses('penny'), 'trade').length).toBeGreaterThan(40);
    expect(by(everything('trade'), 'trade').length).toBe(DEALS.length);
    for (const kind of Object.keys(SPECIES)) for (const w of by(uses(`egg_${kind}`), 'prey')) expect(w.gives.length).toBeGreaterThan(0);
    expect([by(sources('bone'), 'prey').length > 0, by(sources('milk_bucket'), 'knack').length, by(sources('water_vial'), 'knack').length, by(sources('rune_book'), 'knack')[0]!.by]).toEqual([true, 1, 1, ['rune_table']]);
    expect(by(uses('iron_pick'), 'mend')[0]!.takes.map((n) => n!.key)).toEqual(['iron_pick', 'iron_ingot']);
    expect([by(uses('coal'), 'fuel').length, by(uses('seeds'), 'rot').length, by(sources('flint'), 'dig')[0]!.gives[0]!.odds]).toEqual([1, 1, expect.stringMatching(/%$/)]);
  });
  it('leaves nobody alone with a thing: there is a way to it, a word about it, or it lies about in the world', () => {
    const lost = [...ITEMS.values()].filter((d) => d.tab !== 'beasts' && d.tab !== 'nature' && !d.hint && !sources(d.key).length).map((d) => d.key);
    expect(lost).toEqual([]);
  });
  it('knows what a piece of furniture is made from, in every wood and every colour', () => {
    let n = 0;
    for (const w of WARES) for (let f = 0; f < (w.finish ? FINISHES.length : 1); f++) for (let c = 0; c < (w.colour ? DYES.length : 1); c++) {
      const key = w.key(f, c), [way] = by(sources(key), 'join');
      expect(maker(key)![0]).toBe(w);
      expect([way!.gives[0], way!.takes.map((q) => [q!.key, q!.n])]).toEqual([{ key, n: w.makes }, price(w, f, c)]);
      n++;
    }
    expect(n).toBeGreaterThan(1000);
    expect(maker('torch')).toBeNull();
    const pine = by(uses('pine_planks'), 'join'); // whoever asks for a wood sees what comes out of that
    expect(pine.length).toBeGreaterThan(30);
    expect(pine.every((w) => w.takes.some((q) => q!.key === 'pine_planks' || TAGS[q!.key]?.('pine_planks')))).toBe(true);
  });
  it('tells which needs cannot be met, and never counts one thing twice', () => {
    const n = (key: string, k = 1) => ({ key, n: k });
    expect(lacks([n('stick'), null, n('#planks', 2)], [n('stick', 4), n('oak_planks'), n('pine_planks')])).toEqual([false, false, false]);
    expect(lacks([n('#planks'), n('oak_planks')], [n('oak_planks')])).toEqual([true, false]); // the one that asks for it by name comes first
    expect(lacks([n('stick'), n('stick'), n('stick')], [n('stick', 2), null])).toEqual([false, false, true]);
    expect(lacks([], [])).toEqual([]);
  });
});

describe('the search field', () => {
  it('finds things by their names here and by those they have elsewhere', () => {
    expect(found('torch')).toEqual(['torch', 'thrum_torch']);
    expect(found('IRON pick')).toEqual(['iron_pick']);
    expect(found('teleport')).toEqual(expect.arrayContaining(['waystone', 'warp_stone', 'warp_scroll', 'return_scroll', 'flicker_pearl']));
    expect([found('furnace'), found('diamond').includes('aurorite'), found('xyzzy')]).toEqual([expect.arrayContaining(['kiln']), true, []]);
  });
  it('understands the signs people know from elsewhere', () => {
    expect(found('#planks')).toEqual(members('#planks'));
    expect(found('@gear blade').sort()).toEqual(['aurorite_blade', 'copper_blade', 'gold_blade', 'iron_blade', 'netherite_blade', 'stone_blade', 'wood_blade']);
    expect(found('blade -iron')).toEqual(found('blade').filter((k) => k !== 'iron_blade'));
    expect(found('cake | stew').sort()).toEqual(['cake', 'hare_stew', 'stew']);
    expect([found('"iron ingot"'), found('"iron ing')]).toEqual([['iron_ingot'], ['iron_ingot']]); // not finished yet
  });
  it('does not empty the list while somebody is still typing a sign', () => {
    const every = shelved(false).length;
    expect(['', '  ', '-', '@', '#', '|', '- |'].map((q) => found(q).length)).toEqual(Array(7).fill(every));
    expect([found('blade -'), found('blade |'), found('blade @')]).toEqual([found('blade'), found('blade'), found('blade')]);
  });
  it('keeps creatures for those who may put them into the world, and furniture out of the long list', () => {
    expect([shelved(false).some((d) => d.tab === 'beasts'), shelved(true).some((d) => d.tab === 'beasts'), shelved(true).some((d) => d.tab === 'home')]).toEqual([false, true, false]);
    expect(new Set(shelved(true).map((d) => d.tab))).toEqual(new Set(TABS.map(([t]) => t).filter((t) => t !== 'home')));
    expect(shelved(true).every((d) => item(d.key) === d)).toBe(true);
  });
});
