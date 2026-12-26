import { beforeEach, describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { ITEMS, RECIPES, digRate, item } from '../src/game/items.ts';
import { Inventory, portion, same, type Stack } from '../src/game/inventory.ts';
import { BREWS, BREW_TICKS, EFFECT, EFFECTS, ESSENCE, PER_COAL, STIRS, brewed, lasting } from '../src/game/potions.ts';
import { LIMIT, NAME, RUNE, RUNES, TOMES, bears, draw, engraved, grind, hammer, inscribed, needed, offers, open, proper, read, rune, runic, shelves, titled, tome, type RuneKey } from '../src/game/runes.ts';
import { HEAT, STIR } from '../src/game/sim.ts';
import * as B from '../src/world/blocks.ts';
import { ID, PIECE, write } from '../src/world/furniture.ts';
import { Workshop } from './workshop.ts';

const Y = 11;
const thing = (key: string, runes: Partial<Record<RuneKey, number>> = {}, more: Partial<Stack> = {}): Stack => ({ ...inscribed({ key, n: 1 }, { runes: new Map(Object.entries(runes) as [RuneKey, number][]) }), ...more });
const uses = (key: string) => item(key).tool?.uses ?? item(key).armor!.uses;

describe('runes', () => {
  it('are written on a thing and read again', () => {
    const s = inscribed({ key: 'iron_blade', n: 1, wear: 4 }, { runes: new Map([['last', 3], ['keen', 2]]), worked: 2, name: 'Old Tooth' });
    expect(read(s)).toEqual({ runes: new Map([['last', 3], ['keen', 2]]), worked: 2, name: 'Old Tooth', fire: '', pack: '' });
    expect([rune(s, 'keen'), rune(s, 'shove'), titled(s), runic(s), s.wear]).toEqual([2, 0, 'Old Tooth', true, 4]);
    expect(inscribed(s, {})).toEqual({ key: 'iron_blade', n: 1, wear: 4 });
    expect(runic(inscribed({ key: 'coal', n: 1 }, { name: 'Lump' }))).toBe(false);
    expect(rune(tome('keen'), 'keen')).toBe(0); // a book only carries them
  });
  it('from strangers are put in order', () => {
    expect(proper('keen9.nonsense4.last1|99|A |B\u0007')).toBe('last1.keen5|40|A');
    expect(proper('')).toBeUndefined();
    expect(proper({})).toBeUndefined();
    expect(proper('x'.repeat(300))).toBeUndefined();
    expect(proper(`||${'n'.repeat(60)}`)).toBe(`||${'n'.repeat(NAME)}`);
  });
  it('keep things apart that are not the same', () => {
    expect(same(thing('iron_blade', { keen: 1 }), thing('iron_blade'))).toBe(false);
    expect(same(thing('iron_blade', { keen: 1 }), thing('iron_blade', { keen: 1 }))).toBe(true);
  });
  it('offered are always the same three until one is taken', () => {
    const a = offers(1234, 'iron_pick', 15);
    expect(offers(1234, 'iron_pick', 15)).toEqual(a);
    expect(offers(77, 'iron_pick', 15)).not.toEqual(a);
    expect(a).toHaveLength(3);
  });
  it('offered fit the thing, tolerate each other and stay within their bounds', () => {
    const r = new Rng(9);
    let strongest = 0, weakest = 99;
    for (const key of ['iron_blade', 'aurorite_pick', 'bow', 'hide_boots', 'copper_hood', 'rod', 'book', 'shield', 'shears']) for (let i = 0; i < 300; i++) {
      const n = r.int(0, 15), list = offers(r.int(1, 1e9), key, n);
      list.forEach((o) => {
        if (!o) return;
        expect(o.runes.size).toBeGreaterThan(0);
        if (n === 15) strongest = Math.max(strongest, o.level);
        if (n === 0) weakest = Math.min(weakest, o.level);
        expect(o.level).toBeLessThanOrEqual(30);
        for (const [k, l] of o.runes) {
          expect(key === 'book' || RUNE[k].on(item(key))).toBe(true);
          expect(RUNE[k].found).toBeFalsy();
          expect(l).toBeGreaterThan(0);
          expect(l).toBeLessThanOrEqual(RUNE[k].most);
          for (const q of o.runes.keys()) if (q !== k) expect(RUNE[k].not ?? []).not.toContain(q);
        }
      });
    }
    expect([strongest, weakest]).toEqual([30, 1]);
  });
  it('are bound to a thing once, and to a book as a book of runes', () => {
    const runes = draw(new Rng(3), 'book', 20), b = engraved({ key: 'book', n: 5 }, runes);
    expect(b).toMatchObject({ key: 'rune_book', n: 1 });
    expect(read(b).runes).toEqual(runes);
    expect([open({ key: 'iron_pick', n: 1 }), open(thing('iron_pick', { deft: 1 })), open({ key: 'dirt', n: 1 }), open({ key: 'book', n: 3 }), open(null)]).toEqual([true, false, false, true, false]);
  });
  it('get stronger with bookshelves that are not walled off', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.RUNE_TABLE);
    expect(shelves(w.get, 0, Y, 0)).toBe(0);
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (Math.max(Math.abs(x), Math.abs(z)) === 2) for (const y of [Y, Y + 1]) w.put(x, y, z, B.BOOKSHELF);
    expect(shelves(w.get, 0, Y, 0)).toBe(15);
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) if (x || z) for (const y of [Y, Y + 1]) w.put(x, y, z, B.STONE);
    expect(shelves(w.get, 0, Y, 0)).toBe(0);
  });
  it('take a bookcase of the joiner\'s for one as soon as there are three books in it', () => {
    const w = new Workshop(), full = (n: number) => write(PIECE[ID.bookcase!]!, { more: n });
    for (const [x, n] of [[-1, 0], [0, 2], [1, 3], [2, 7]] as const) w.put(x, Y, -2, ID.bookcase!, full(n));
    expect(shelves(w.get, 0, Y, 0)).toBe(2);
  });
  it('each do something, and there is a book for each', () => {
    expect(TOMES()).toHaveLength(RUNES.length);
    for (const k of RUNES) expect([...ITEMS.values()].some((d) => (d.tool || d.armor) && RUNE[k].on(d)), k).toBe(true);
    expect(bears('rune_book', 'keen')).toBe(true);
  });
  it('make tools dig faster, last longer and shield their wearer', () => {
    const pick = item('iron_pick').tool!;
    expect(digRate(B.BLOCKS[B.STONE]!, pick, false, 5)).toBeGreaterThan(digRate(B.BLOCKS[B.STONE]!, pick, false) * 1.5);
    const wear = (s: Stack) => { const i = new Inventory(); i.held = s; let n = 0; while (!i.wear() && n < 5000) n++; return n; };
    expect(wear(thing('stone_pick', { last: 3 }))).toBeGreaterThan(wear(thing('stone_pick')) * 2.5);
    const i = new Inventory();
    i.armor = [thing('iron_hood', { ward: 4 }), thing('iron_coat', { ward: 4 }), thing('iron_leggings', { fireward: 4 }), thing('iron_boots', { feather: 4 })];
    expect(i.ward()).toBeCloseTo(1 - 8 * 0.04);
    expect(i.ward('fire')).toBeCloseTo(1 - 16 * 0.04);
    expect(i.ward('fall')).toBeCloseTo(1 - 20 * 0.04);
  });
  it('bring whole blocks or more of them out of the ground', () => {
    const w = new Workshop(), dig = (id: number, skill: object) => { w.things.drops = []; w.put(0, Y, 0, id); w.breakBlock(0, Y, 0, { drops: true, skill }); return w.things.drops.map((d) => d.s); };
    expect(dig(B.STONE, { gentle: true })).toEqual([{ key: 'stone', n: 1 }]);
    expect(dig(B.COAL_ORE, { gentle: true })).toEqual([{ key: 'coal_ore', n: 1 }]);
    expect(w.things.orbs).toEqual([]);
    let n = 0;
    for (let i = 0; i < 200; i++) n += dig(B.COAL_ORE, { bounty: 3 }).reduce((k, s) => k + s.n, 0);
    expect(n).toBeGreaterThan(300);
    expect(w.things.orbs.length).toBeGreaterThan(20);
  });
});

describe('the anvil', () => {
  it('mends with the material a thing is made of, a quarter at a time', () => {
    const w = hammer({ key: 'iron_pick', n: 1, wear: uses('iron_pick') - 1 }, { key: 'iron_ingot', n: 64 }, null)!;
    expect(w.out).toEqual({ key: 'iron_pick', n: 1, lore: '|1' });
    expect([w.eats, w.cost]).toEqual([4, 4]);
    expect(hammer({ key: 'iron_pick', n: 1, wear: 10 }, { key: 'copper_ingot', n: 1 }, null)).toBeNull();
    expect(hammer({ key: 'iron_pick', n: 1 }, { key: 'iron_ingot', n: 1 }, null)).toBeNull();
    for (const [key, by] of [['wood_axe', 'oak_planks'], ['stone_axe', 'rubble'], ['aurorite_axe', 'aurorite'], ['hide_coat', 'hide'], ['shield', 'pine_planks'], ['bow', 'twine']]) expect(hammer({ key: key!, n: 1, wear: 5 }, { key: by!, n: 1 }, null), key).not.toBeNull();
  });
  it('joins two of a kind with their runes', () => {
    const u = uses('iron_blade'), w = hammer(thing('iron_blade', { keen: 3, last: 1 }, { wear: u - 50 }), thing('iron_blade', { keen: 3, shove: 2 }, { wear: u - 40 }), null)!;
    expect(read(w.out).runes).toEqual(new Map([['last', 1], ['keen', 4], ['shove', 2]]));
    expect(w.out.wear).toBe(u - 50 - 40 - Math.floor(u * 0.12));
  });
  it('lays the runes of a book on things that can bear them', () => {
    expect(read(hammer({ key: 'iron_pick', n: 1 }, tome('mend'), null)!.out).runes).toEqual(new Map([['mend', 1]]));
    expect(hammer({ key: 'iron_pick', n: 1 }, tome('keen'), null)).toBeNull();
    expect(read(hammer({ key: 'iron_pick', n: 1 }, tome('keen'), null, true)!.out).runes.size).toBe(1); // whoever has everything may
    expect(hammer(thing('iron_pick', { gentle: 1 }), tome('bounty'), null)).toBeNull(); // they do not tolerate each other
    expect(read(hammer(tome('deft', 2), tome('deft', 2), null)!.out).runes.get('deft')).toBe(3);
    expect(hammer(tome('deft', 5), tome('deft', 5), null)).toBeNull();
    expect(hammer({ key: 'iron_pick', n: 1 }, { key: 'book', n: 1 }, null)).toBeNull();
  });
  it('gives names and takes them away', () => {
    const w = hammer({ key: 'crate', n: 12 }, null, '  My   things ')!;
    expect(titled(w.out)).toBe('My things');
    expect([w.out.n, w.cost]).toEqual([12, 1]);
    expect(hammer(w.out, null, 'My things')).toBeNull();
    expect(hammer(w.out, null, '')!.out).toEqual({ key: 'crate', n: 12 });
    expect(hammer({ key: 'crate', n: 1 }, null, 'Crate')).toBeNull();
  });
  it('costs more every time until it is too much', () => {
    let s: Stack = { key: 'aurorite_pick', n: 1 }, last = 0, n = 0;
    for (; n < 20; n++) { const w = hammer({ ...s, wear: 100 }, { key: 'aurorite', n: 1 }, null)!; expect(w.cost).toBeGreaterThan(last); last = w.cost; if (w.cost >= LIMIT) break; s = w.out; }
    expect(n).toBeGreaterThan(3);
    expect(n).toBeLessThan(8);
  });
});

describe('the whetstone', () => {
  it('takes runes off and gives back some of the experience', () => {
    const q = grind(thing('iron_blade', { keen: 5 }, { wear: 9 }), null)!;
    expect(q.out).toEqual({ key: 'iron_blade', n: 1, wear: 9 });
    expect(q.xp).toBeGreaterThan(10);
    expect(grind(null, tome('mend'))!.out).toEqual({ key: 'book', n: 1 });
    expect(grind({ key: 'iron_blade', n: 1, wear: 9 }, null)).toBeNull();
  });
  it('makes one good thing of two worn ones', () => {
    const u = uses('iron_axe');
    expect(grind({ key: 'iron_axe', n: 1, wear: u - 20 }, { key: 'iron_axe', n: 1, wear: u - 30 })).toEqual({ out: { key: 'iron_axe', n: 1, wear: u - 50 - Math.floor(u * 0.05) }, xp: 0 });
    expect(grind({ key: 'iron_axe', n: 1 }, { key: 'iron_pick', n: 1 })).toBeNull();
  });
});

describe('potions', () => {
  it('can all be brewed from water with what the list says', () => {
    const got = new Set(['water_vial']);
    for (let more = true; more;) { more = false; for (const v of [...got]) for (const by of STIRS) { const k = brewed(v, by); if (k && !got.has(k)) { got.add(k); more = true; } } }
    expect([...BREWS.keys()].filter((k) => !got.has(k))).toEqual([]);
    for (const k of got) expect(ITEMS.has(k), k).toBe(true);
    for (const k of [...STIRS, ...Object.keys(ESSENCE)]) expect(ITEMS.has(k), k).toBe(true);
    for (const e of EFFECTS) expect(EFFECT[e].what(1)).not.toMatch(/undefined|NaN/);
  });
  it('get longer or stronger, never both, and turn sour', () => {
    expect(brewed('potion_swift', 'thrum_dust')).toBe('potion_swift_long');
    expect(brewed('potion_swift_long', 'crystal_shard')).toBeNull();
    expect(brewed('potion_swift_long', 'spore_dust')).toBe('flask_swift_long');
    expect(brewed('potion_mend_strong', 'bitter_paste')).toBe('potion_harm_strong');
    expect(brewed('potion_owl', 'crystal_shard')).toBeNull();
    expect(lasting(3600)).toBe('3:00');
  });
  let w: Workshop;
  beforeEach(() => { w = new Workshop(); w.put(0, Y, 0, B.STILL); });
  it('come out of the alembic three at a time', () => {
    const k = w.sim.kiln(0, Y, 0);
    expect(k.slots).toHaveLength(5);
    for (const i of [0, 1, 2]) k.slots[i] = { key: 'water_vial', n: 1 };
    k.slots[STIR] = { key: 'mushroom', n: 2 };
    w.run(BREW_TICKS + 5);
    expect(k.slots[0]!.key).toBe('water_vial'); // no fire yet
    k.slots[HEAT] = { key: 'coal', n: 2 };
    w.run(20);
    expect(w.state(0, Y, 0)).toBe(15);
    w.run(BREW_TICKS);
    expect(k.slots.slice(0, 3).map((s) => s!.key)).toEqual(['potion_base', 'potion_base', 'potion_base']);
    expect(k.slots[STIR]).toEqual({ key: 'mushroom', n: 1 });
    expect([k.slots[HEAT]!.n, k.burn]).toEqual([1, PER_COAL - 1]);
    expect(w.state(0, Y, 0)).toBe(7);
    w.run(BREW_TICKS * 2);
    expect(k.slots[STIR]!.n).toBe(1); // a mushroom does nothing to a plain brew
    expect(w.heard).toContain('brew');
  });
  it('are served by hoppers', () => {
    w.put(0, Y + 1, 0, B.HOPPER, 3); w.put(1, Y, 0, B.HOPPER, 1);
    w.sim.crate(0, Y + 1, 0)[0] = { key: 'mushroom', n: 1 };
    for (const i of [0, 1, 2]) w.sim.crate(1, Y, 0)[i] = { key: 'water_vial', n: 1 };
    w.sim.crate(1, Y, 0)[3] = { key: 'coal', n: 1 };
    w.run(BREW_TICKS + 120);
    const k = w.sim.kiln(0, Y, 0);
    expect(k.slots.slice(0, 3).map((s) => s?.key)).toEqual(['potion_base', 'potion_base', 'potion_base']);
  });
  it('go on where they were after the world was closed', () => {
    const k = w.sim.kiln(0, Y, 0);
    k.slots[0] = { key: 'potion_base', n: 1 }; k.slots[STIR] = { key: 'berries', n: 1 }; k.slots[HEAT] = { key: 'charcoal', n: 1 };
    w.run(200);
    const q = new Workshop();
    q.put(0, Y, 0, B.STILL);
    q.sim.restore(JSON.parse(JSON.stringify(w.sim.save())) as ReturnType<typeof w.sim.save>);
    q.run(BREW_TICKS - 200 + 5);
    expect(q.sim.kiln(0, Y, 0).slots[0]!.key).toBe('potion_swift');
  });
  it('fall out when the alembic breaks', () => {
    w.sim.kiln(0, Y, 0).slots[1] = { key: 'potion_leap', n: 1 };
    w.breakBlock(0, Y, 0, { drops: true });
    expect(w.things.drops.map((d) => d.s.key).sort()).toEqual(['potion_leap', 'still']);
  });
  it('burst where a flask lands, strongest in the middle', () => {
    const near = w.person(6.5, Y, 0.5), far = w.person(6.5, Y, 3.2), away = w.person(6.5, Y, 9);
    w.things.shoot({ kind: 'flask', item: 'flask_mend', x: 5, y: Y + 1, z: 0.5, vx: 0.6, vy: 0, vz: 0, damage: 0, by: null, keep: false });
    w.run(30);
    expect(near.doses).toHaveLength(1);
    expect(near.doses[0]![0]).toBe('mend');
    expect(near.doses[0]![1]).toBeGreaterThan(far.doses[0]![1]);
    expect(away.doses).toEqual([]);
    expect(w.things.shots).toEqual([]);
    expect(w.heard).toContain('smash');
  });
  it('fly out of a dispenser as flasks and stay whole as potions', () => {
    w.put(3, Y, 3, B.DISPENSER, 0);
    w.sim.crate(3, Y, 3)[0] = { key: 'flask_venom', n: 1 };
    w.put(2, Y, 3, B.LEVER, 2); w.put(2, Y, 3, B.LEVER, 10);
    w.run(8);
    expect(w.things.shots.map((s) => s.item)).toEqual(['flask_venom']);
  });
  it('work on creatures', () => {
    w.person(12, Y, 12);
    const m = w.mobs.add('drumlin', 3.5, Y, 3.5), hp = m.hp;
    m.dose({ effect: 'venom', level: 1, ticks: 900 }, 1, null);
    for (let i = 0; i < 400; i++) { w.tick++; m.tick(); }
    expect(m.hp).toBeLessThan(hp);
    expect(m.hp).toBeGreaterThan(0);
    m.dose({ effect: 'mend', level: 2, ticks: 0 }, 1, null);
    expect(m.hp).toBeGreaterThan(1);
    m.dose({ effect: 'harm', level: 2, ticks: 0 }, 1, null);
    expect(m.dead).toBe(true);
  });
});

describe('experience', () => {
  it('takes more for every level', () => {
    expect([0, 15, 16, 30, 31].map(needed)).toEqual([7, 37, 42, 112, 121]);
    let n = 0;
    for (let l = 0; l < 30; l++) n += needed(l);
    expect(n).toBe(1395);
  });
  it('flies to whoever is close and joins on the way', () => {
    const w = new Workshop(), p = w.person(2, Y, 0.5);
    w.things.shed(0.5, Y + 0.3, 0.5, 37);
    expect(w.things.orbs.reduce((n, o) => n + o.n, 0)).toBe(37);
    w.run(120);
    expect(p.learnt).toBe(37);
    expect(w.things.orbs).toEqual([]);
  });
  it('comes from what is baked, and counts what is left over as a chance', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.KILN);
    const k = w.sim.kiln(0, Y, 0);
    k.slots[0] = { key: 'raw_iron', n: 3 }; k.slots[1] = { key: 'coal', n: 1 };
    w.run(610);
    expect(k.slots[2]).toEqual({ key: 'iron_ingot', n: 3 });
    expect(k.xp).toBeCloseTo(2.1);
    expect([portion(2.1, 0.05), portion(2.1, 0.5)]).toEqual([3, 2]);
    w.breakBlock(0, Y, 0, { drops: true });
    expect(w.things.orbs.length).toBeGreaterThan(0);
  });
  it('has recipes for everything it needs', () => {
    for (const out of ['rune_table', 'anvil', 'whetstone', 'still', 'vial', 'bitter_paste', 'aurora_apple', 'bookshelf', 'book']) expect(RECIPES.some((r) => r.out === out), out).toBe(true);
  });
});
