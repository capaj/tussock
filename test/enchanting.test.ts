import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { Act, rest, spot } from '../src/entity/flight.ts';
import { Flier } from '../src/entity/flock.ts';
import { SPECIES, type MobKey } from '../src/entity/species.ts';
import { arrow, thrown } from '../src/entity/things.ts';
import type { Stack } from '../src/game/inventory.ts';
import { ITEMS, RECIPES, TAGS, WINGS, item } from '../src/game/items.ts';
import { SURGE } from '../src/game/player.ts';
import { FEE, HARPOON, MOST_FREED, RUNE, RUNES, bears, crippled, edge, freed, grind, hammer, inscribed, library, offers, open, patched, read, runeName, shelves, swept, tome, type RuneKey } from '../src/game/runes.ts';
import * as B from '../src/world/blocks.ts';
import { Play, Workshop } from './workshop.ts';

const Y = 11;
const thing = (key: string, runes: Partial<Record<RuneKey, number>> = {}, more: Partial<Stack> = {}): Stack => ({ ...inscribed({ key, n: 1 }, { runes: new Map(Object.entries(runes) as [RuneKey, number][]) }), ...more });
const uses = (key: string) => item(key).tool!.uses;

describe('enchantments of weapons', () => {
  const names = (key: string) => RUNES.filter((k) => bears(key, k)).map((k) => runeName(k, RUNE[k].most)).sort();
  it('are those of the original, by name and highest level', () => {
    expect(names('iron_blade')).toEqual(['Bane of Arthropods V', 'Curse of Vanishing', 'Fire Aspect II', 'Knockback II', 'Looting III', 'Mending', 'Sharpness V', 'Smite V', 'Sweeping Edge III', 'Unbreaking III']);
    expect(names('iron_axe')).toEqual(['Bane of Arthropods V', 'Curse of Vanishing', 'Efficiency V', 'Fortune III', 'Mending', 'Sharpness V', 'Silk Touch', 'Smite V', 'Unbreaking III']);
    expect(names('bow')).toEqual(['Curse of Vanishing', 'Flame', 'Infinity', 'Mending', 'Power V', 'Punch II', 'Unbreaking III']);
    expect(names(HARPOON)).toEqual(['Channeling', 'Curse of Vanishing', 'Impaling V', 'Loyalty III', 'Mending', 'Riptide III', 'Unbreaking III']);
  });
  it('come from a table where the original has them there, and only from a book where it has not', () => {
    const table = (key: string) => { const got = new Set<string>(); for (let seed = 1; seed < 900; seed++) for (const o of offers(seed * 7919, key, 15)) for (const k of o?.runes.keys() ?? []) got.add(RUNE[k].name); return [...got].sort(); };
    expect(table('iron_blade')).toEqual(['Bane of Arthropods', 'Fire Aspect', 'Knockback', 'Looting', 'Sharpness', 'Smite', 'Sweeping Edge', 'Unbreaking']);
    expect(table('iron_axe')).toEqual(['Efficiency', 'Fortune', 'Silk Touch', 'Unbreaking']);
    expect(table('bow')).toEqual(['Flame', 'Infinity', 'Power', 'Punch', 'Unbreaking']);
    expect(table(HARPOON)).toEqual(['Channeling', 'Impaling', 'Loyalty', 'Riptide', 'Unbreaking']);
    for (const key of ['shears', 'shield', 'firesteel', WINGS]) expect([key, open(thing(key)), bears(key, 'last')]).toEqual([key, false, true]);
    const sharp = hammer(thing('iron_axe'), tome('keen'), null)!;
    expect(read(sharp.out).runes).toEqual(new Map([['keen', 5]]));
  });
  it('do not mix where the original keeps them apart', () => {
    const pairs: [string, RuneKey[]][] = [['iron_blade', ['keen', 'smite', 'bane']], [HARPOON, ['loyal', 'surge']], [HARPOON, ['channel', 'surge']], ['book', ['keen', 'smite', 'bane', 'impale']], ['book', ['loyal', 'surge']]];
    for (const [key, set] of pairs) for (let seed = 1; seed < 400; seed++) for (const o of offers(seed * 104729, key, 15)) expect(set.filter((k) => o?.runes.has(k)).length).toBeLessThan(2);
    expect(hammer(thing('iron_blade', { keen: 1 }), tome('smite'), null)).toBeNull();
    expect(hammer(thing(HARPOON, { loyal: 1 }), tome('surge'), null)).toBeNull();
    expect(hammer(thing(HARPOON), tome('keen'), null)).toBeNull();
  });
  it('add as much damage as in the original, each to its own kind of enemy', () => {
    const more = (runes: Partial<Record<RuneKey, number>>, kind: MobKey | null) => edge(thing('iron_blade', runes), kind && SPECIES[kind]);
    expect([1, 2, 3, 4, 5].map((keen) => more({ keen }, 'pig'))).toEqual([1, 1.5, 2, 2.5, 3]);
    for (const [rune, on, off] of [['smite', ['zombie', 'skeleton', 'mummy', 'barrow_king', 'nightkite'], ['spider', 'pig', 'witch']], ['bane', ['spider', 'cave_spider', 'silverfish', 'bee', 'glimmermite'], ['zombie', 'pig']], ['impale', ['trout', 'squid', 'turtle', 'axolotl', 'dolphin'], ['tidewalker', 'zombie', 'pig']]] as [RuneKey, MobKey[], MobKey[]][]) {
      expect(on.map((k) => more({ [rune]: 4 }, k)), rune).toEqual(on.map(() => 10));
      expect(off.map((k) => more({ [rune]: 4 }, k)), rune).toEqual(off.map(() => 0));
      expect(more({ [rune]: 4 }, null)).toBe(0);
    }
  });
});

describe('a blow', () => {
  /** What a blow takes away from a creature of this kind that stands right in front. */
  const blow = (s: Stack | null, kind: MobKey, w = new Play()) => {
    w.hands(s, null); w.act(30);
    const m = w.mobs.add(kind, 0.5, Y, -1.2); m.hp = 500;
    w.aim(0.5, Y + m.body.h * 0.6, -1.2); w.act(1, { dig: true });
    return { w, m, lost: 500 - m.hp };
  };
  const { damage } = item('iron_blade').tool!;
  it('has everything in it that is written on the weapon', () => {
    expect(blow(thing('iron_blade'), 'zombie').lost).toBeCloseTo(damage);
    expect(blow(thing('iron_blade', { smite: 5 }), 'zombie').lost).toBeCloseTo(damage + 12.5);
    expect(blow(thing('iron_blade', { smite: 5 }), 'pig').lost).toBeCloseTo(damage);
    expect(blow(thing('iron_axe', { keen: 5 }), 'pig').lost).toBeCloseTo(item('iron_axe').tool!.damage + 3);
    expect(blow(thing(HARPOON, { impale: 2 }), 'turtle').lost).toBeCloseTo(9 + 5);
  });
  it('with Bane of Arthropods nails a spider to the spot for a while, as Slowness IV does', () => {
    const { w, m } = blow(thing('iron_blade', { bane: 3 }), 'spider');
    expect(m.has('slow')).toBe(4);
    expect(m.haste).toBeCloseTo(0.4);
    let n = 0;
    while (m.has('slow') && n < 200) { w.live(1); n++; }
    expect(n).toBeGreaterThanOrEqual(18);
    expect(n).toBeLessThanOrEqual(50);
    expect(blow(thing('iron_blade', { bane: 3 }), 'pig').m.has('slow')).toBe(0);
    const r = new Rng(4), all = Array.from({ length: 400 }, () => crippled(thing('iron_blade', { bane: 5 }), SPECIES.spider, r));
    expect([Math.min(...all), Math.max(...all)]).toEqual([20, 70]);
  });

  /** A pig is struck, and others stand around it. Returns what each has lost. */
  const crowd = (s: Stack, others: readonly (readonly [MobKey, number, number])[], before: (w: Play) => void = () => {}) => {
    const w = new Play();
    w.hands(s, null); w.act(30);
    const list = [['pig', 0.5, -1.2] as const, ...others].map(([kind, x, z]) => { const m = w.mobs.add(kind, x, Y, z); m.hp = 500; return m; });
    before(w);
    w.aim(0.5, Y + 0.5, -1.2); w.act(1, { dig: true });
    return { w, list, lost: list.map((m) => Math.round((500 - m.hp) * 100) / 100) };
  };
  const around = [['pig', 1.6, -1.2], ['zombie', -0.5, -1.2], ['pig', 0.5, -4.4], ['pig', 3.9, -1.2]] as const;
  it('with a sword is a wide one: 1 for everybody next to the enemy, more with Sweeping Edge', () => {
    expect(crowd(thing('iron_blade'), around).lost).toEqual([damage, 1, 1, 0, 0]);
    expect(crowd(thing('iron_blade', { sweep: 3 }), around).lost).toEqual([damage, 1 + damage * 0.75, 1 + damage * 0.75, 0, 0]);
    expect(crowd(thing('iron_blade', { sweep: 1, smite: 2 }), around).lost).toEqual([damage, 1 + damage / 2, 1 + damage / 2 + 5, 0, 0]); // the other enchantments count for each of them
    expect([0, 1, 2, 3].map((sweep) => swept(thing('iron_blade', sweep ? { sweep } : {}), 6))).toEqual([1, 4, 5, 5.5]);
    expect(crowd(thing('iron_blade'), around).w.heard).toContain('sweep');
  });
  it('is not a wide one with anything else, in a hurry, in a leap or on the run', () => {
    const none = (s: Stack, before?: (w: Play) => void) => { const { w, lost } = crowd(s, around, before); expect(lost.slice(1)).toEqual([0, 0, 0, 0]); expect(lost[0]).toBeGreaterThan(0); expect(w.heard).not.toContain('sweep'); };
    none(thing('iron_axe', { keen: 1 }));
    none(thing(HARPOON));
    none(thing('iron_blade'), (w) => { w.use.rest = 5; });
    none(thing('iron_blade'), (w) => { w.player.body.onGround = false; w.player.body.y += 0.4; w.player.body.vy = -0.2; });
  });
  it('never hits by the way whom nobody means to hit', () => {
    const others = [['wolf', 1.6, -1.2], ['settler', -0.6, -1.2], ['iron_golem', 0.5, -2.4], ['cat', 1.4, -1.9]] as const, { list, lost } = crowd(thing('iron_blade', { sweep: 3 }), others, (w) => { for (const m of w.mobs.list) if (m.kind === 'wolf' || m.kind === 'cat') m.owner = w.player.name.toLowerCase(); });
    expect(list.slice(1).map((m) => m.kind)).toEqual(others.map(([k]) => k));
    expect(lost).toEqual([damage, 0, 0, 0, 0]);
  });
});

describe('a harpoon', () => {
  const toss = (s: Stack, before: (w: Play) => void = () => {}) => { const w = new Play(); w.hands(s, null); w.act(6); before(w); w.aim(0.5, Y + 2, -8); w.act(1, { use: true }); return w; };
  it('with Loyalty comes back into the hand, the sooner the more of it, also after it has hit somebody', () => {
    const time = (loyal: number, target = false) => {
      const w = toss(thing(HARPOON, { loyal }), (g) => { for (let y = Y; y < Y + 6; y++) for (let x = -2; x <= 3; x++) g.put(x, y, -14, B.STONE); if (target) g.mobs.add('pig', 0.5, Y + 1.6, -7).hp = 500; });
      expect([w.player.inv.held, w.things.shots.length]).toEqual([null, 1]);
      let n = 0;
      while (!w.player.inv.held && n < 400) { w.act(1); n++; }
      expect(w.player.inv.held).toMatchObject({ key: HARPOON, lore: `loyal${loyal}` });
      expect([w.things.shots, w.things.drops]).toEqual([[], []]);
      expect(w.heard).toContain('recall');
      return n;
    };
    const [one, three] = [time(1), time(3)];
    expect(one).toBeGreaterThan(three);
    expect(one).toBeLessThan(200);
    expect(time(3, true)).toBeLessThan(three);
  });
  it('without it stays where it is until somebody fetches it', () => {
    const w = toss(thing(HARPOON, { impale: 1 }));
    w.act(200);
    expect(w.things.shots).toMatchObject([{ kind: 'harpoon', stuck: true }]);
    expect(w.player.inv.held).toBeNull();
  });
  it('falls to the ground if the wall it is in goes, no matter how long it has been in there', () => {
    const w = toss(thing(HARPOON, { impale: 1 }), (g) => { for (let y = Y; y < Y + 6; y++) for (let x = -2; x <= 3; x++) g.put(x, y, -14, B.STONE); });
    w.act(700);
    expect(w.things.shots[0]!.y).toBeGreaterThan(Y + 0.5);
    for (let y = Y; y < Y + 6; y++) for (let x = -2; x <= 3; x++) w.put(x, y, -14, 0);
    w.act(100);
    expect(w.things.shots).toMatchObject([{ kind: 'harpoon', stuck: true }]);
    expect(w.things.shots[0]!.y).toBeLessThan(Y + 0.1);
  });
  it('circles around somebody whose bags are full, until there is room', () => {
    const w = toss(thing(HARPOON, { loyal: 3 }), (g) => { for (let y = Y; y < Y + 6; y++) g.put(0, y, -10, B.STONE); }), { inv, body: b } = w.player;
    inv.slots.fill({ key: 'dirt', n: 64 }); inv.slots = inv.slots.map((s) => ({ ...s! }));
    w.act(300);
    const [a] = w.things.shots;
    expect(a).toMatchObject({ home: true });
    expect(Math.hypot(a!.x - b.x, a!.z - b.z)).toBeLessThan(2);
    inv.slots[4] = null;
    w.act(20);
    expect([w.things.shots.length, inv.slots.at(4)?.key]).toEqual([0, HARPOON]);
  });
  it('that nobody waits for any more falls to the ground where it is', () => {
    const w = toss(thing(HARPOON, { loyal: 1 }), (g) => { for (let y = Y; y < Y + 6; y++) g.put(0, y, -14, B.STONE); });
    while (!w.things.shots[0]?.home) w.act(1);
    w.player.dead = true;
    w.run(3);
    expect(w.things.shots).toEqual([]);
    expect(w.things.drops.map((d) => d.s)).toMatchObject([{ key: HARPOON, lore: 'loyal1' }]);
  });
  it('that hits a bird drops to the ground along with it, keeping its enchantments, and with Loyalty comes back', () => {
    const bird = (g: Play, y = Y + 4) => { const f = new Flier(1, 'crow', 0, 0.5, { x: 0.5, z: -7, lead: null, young: false }, rest(Act.Perch, 0, 600, 0.5, y, -7, 0)); g.flock.list = [f]; return f; };
    const aim = (g: Play, y = Y + 4) => g.aim(0.5, y + 0.45, -7);
    const plain = new Play(); plain.hands(thing(HARPOON, { impale: 2 }, { wear: 7 }), null); plain.act(6);
    const f = bird(plain); aim(plain); plain.act(1, { use: true });
    plain.act(60);
    const landed = f.at(plain.tick, spot()), drop = plain.things.drops.find((d) => d.s.key === HARPOON);
    expect([f.dead, plain.things.shots.length]).toEqual([true, 0]);
    expect(drop?.s).toMatchObject({ key: HARPOON, n: 1, lore: 'impale2', wear: 8 });
    expect(Math.hypot(drop!.m.x - landed.x, drop!.m.z - landed.z)).toBeLessThan(2);
    expect(drop!.m.y).toBeLessThan(Y + 0.2);
    // with Loyalty it still comes back to the hand, or drops with the bird if its owner is dead
    const loyal = new Play(); loyal.hands(thing(HARPOON, { loyal: 3 }), null); loyal.act(6);
    const f2 = bird(loyal); aim(loyal); loyal.act(1, { use: true });
    for (let i = 0; i < 120 && !loyal.player.inv.held; i++) loyal.act(1);
    expect([f2.dead, loyal.player.inv.held?.lore, loyal.things.drops]).toEqual([true, 'loyal3', []]);
    const fallen = new Play(); fallen.hands(thing(HARPOON, { loyal: 2 }), null); fallen.act(6);
    const f3 = bird(fallen); aim(fallen); fallen.act(1, { use: true }); fallen.player.dead = true;
    fallen.run(60);
    expect([f3.dead, fallen.things.shots, fallen.things.drops.map((d) => d.s)]).toEqual([true, [], [expect.objectContaining({ key: HARPOON, lore: 'loyal2' })]]);
    // creative harpoons and arrows are still not dropped
    const free = new Play(); free.player.mode = 'creative'; free.hands(thing(HARPOON), null); free.act(6);
    const f4 = bird(free); aim(free); free.act(1, { use: true }); free.act(60);
    expect([f4.dead, free.things.drops]).toEqual([true, []]);
    const shot = new Play(); const f5 = bird(shot, Y + 1.6);
    shot.things.shoot({ ...arrow(), x: 0.5, y: Y + 1.95, z: 0.5, vx: 0, vy: 0, vz: -2, by: shot.player, damage: 2, keep: true });
    shot.run(30);
    expect([f5.dead, shot.things.shots, shot.things.drops]).toEqual([true, [], []]);
  });
  it('stays in the hand if it would not come back in one piece', () => {
    const w = toss(thing(HARPOON, {}, { wear: uses(HARPOON) - 1 }));
    expect([w.things.shots.length, w.player.inv.held?.key]).toEqual([0, HARPOON]);
    expect(w.said.join()).toContain('too worn');
    expect(thrown(thing(HARPOON, {}, { wear: uses(HARPOON) }), true).keep).toBe(false);
  });

  /** Somebody stands up to the waist in a wide pool. */
  const pool = (g: Play) => { for (let x = -4; x <= 5; x++) for (let z = -4; z <= 5; z++) for (const y of [Y, Y + 1]) g.put(x, y, z, B.WATER); g.act(10); };
  it('with Riptide pulls whoever throws it out of the water, the further the more of it', () => {
    const far = (surge: number) => {
      const w = toss(thing(HARPOON, { surge }), pool), { player: p } = w;
      expect([w.things.shots.length, p.inv.held?.key, p.inv.held?.wear]).toEqual([0, HARPOON, 1]);
      expect(p.surging).toBeGreaterThan(SURGE - 3);
      expect(w.heard).toContain('surge');
      w.act(SURGE + 2);
      expect(p.surging).toBe(0);
      return -p.body.z;
    };
    const way = [1, 2, 3].map(far);
    expect(way[0]!).toBeGreaterThan(4);
    expect(way[1]!).toBeGreaterThan(way[0]! + 2);
    expect(way[2]!).toBeGreaterThan(way[1]! + 2);
  });
  it('with Riptide does nothing on dry land', () => {
    const w = toss(thing(HARPOON, { surge: 3 }));
    expect([w.things.shots.length, w.player.surging, w.player.inv.held?.key, w.player.inv.held?.wear]).toEqual([0, 0, HARPOON, undefined]);
    expect(w.said.join()).toContain('water');
  });
  it('with Riptide runs through the first one in the way, and that is where the ride ends', () => {
    let horse: { hp: number } | null = null;
    const w = toss(thing(HARPOON, { surge: 1 }), (g) => { pool(g); const m = g.mobs.add('horse', 0.5, Y, -6); m.hp = 500; horse = m; }), { player: p } = w;
    let n = 0;
    while (p.surging && n < 30) { w.act(1); n++; }
    expect(500 - horse!.hp).toBe(8);
    expect(n).toBeLessThan(SURGE - 10);
    expect(p.body.vz).toBeGreaterThanOrEqual(0); // thrown back a little
  });
  it('with Riptide ends its ride at a wall', () => {
    const w = toss(thing(HARPOON, { surge: 3 }), (g) => { pool(g); for (let y = Y; y < Y + 6; y++) for (let x = -3; x <= 3; x++) g.put(x, y, -6, B.STONE); });
    w.act(6);
    expect([w.player.surging, w.player.body.z > -5]).toEqual([0, true]);
  });
});

describe('a curse', () => {
  it('of vanishing takes the thing along when its owner dies, and nothing else', () => {
    const w = new Play(), { inv } = w.player;
    inv.slots[0] = thing('iron_blade', { vanish: 1, keen: 2 }); inv.slots[1] = thing('iron_blade', { keen: 2 }); inv.off = thing('shield', { vanish: 1 }); inv.armor[0] = thing('iron_hood', { ward: 1 });
    expect(inv.spill().map((s) => s.key)).toEqual(['iron_blade', 'iron_hood']);
    expect([...inv.slots, ...inv.armor, inv.off].every((s) => s === null)).toBe(true);
  });
  it('is never offered, and stays on whatever a grindstone or two hands do', () => {
    for (let seed = 1; seed < 500; seed++) for (const o of offers(seed * 31337, 'book', 15)) for (const k of o?.runes.keys() ?? []) expect(RUNE[k].curse ?? RUNE[k].found).toBeFalsy();
    const clean = grind(inscribed(thing('iron_blade', { keen: 3, vanish: 1 }), { runes: new Map([['keen', 3], ['vanish', 1]]), name: 'Old Tooth', worked: 3 }), null)!;
    expect(read(clean.out)).toMatchObject({ runes: new Map([['vanish', 1]]), name: 'Old Tooth' });
    expect(grind(thing('iron_blade', { vanish: 1 }), null)).toBeNull();
    const worn = (runes: Partial<Record<RuneKey, number>>) => thing('iron_pick', runes, { wear: 200 });
    expect(read(grind(worn({ deft: 3 }), worn({ vanish: 1 }))!.out).runes).toEqual(new Map([['vanish', 1]]));
    expect(read(patched([worn({ deft: 3 }), null, worn({ vanish: 1 }), null])!).runes).toEqual(new Map([['vanish', 1]]));
    expect(patched([worn({ deft: 3 }), worn({ last: 1 })])!.lore).toBeUndefined();
  });
});

describe('a grindstone', () => {
  it('sets half to all of the least levels free that the enchantments took', () => {
    const { out, xp } = grind(thing('iron_blade', { keen: 3, last: 2 }), null)!, least = 1 + 11 * 2 + (5 + 8), r = new Rng(2);
    expect(out).toEqual({ key: 'iron_blade', n: 1 });
    expect(xp).toBe(Math.ceil(least / 2));
    const all = Array.from({ length: 2000 }, () => freed(xp, r));
    expect([Math.min(...all), Math.max(...all)]).toEqual([xp, 2 * xp - 1]);
    expect(freed(0, r)).toBe(0);
  });
  it('never sets more free than a server lets anybody say', () => {
    const cost = (k: RuneKey) => RUNE[k].need[0] + RUNE[k].need[1] * (RUNE[k].most - 1), clash = (a: RuneKey, b: RuneKey) => !!RUNE[a].not?.includes(b) || !!RUNE[b].not?.includes(a);
    const most = [...ITEMS.keys()].filter((key) => bears(key, 'last')).map((key) => {
      // of those that exclude each other, the dearest one
      const all = RUNES.filter((k) => bears(key, k)).sort((a, b) => cost(b) - cost(a)).reduce<RuneKey[]>((l, k) => (l.some((q) => clash(q, k)) ? l : [...l, k]), []);
      const s = thing(key, Object.fromEntries(all.map((k) => [k, RUNE[k].most])));
      return grind(s, key === 'rune_book' ? null : s)!.xp * 2 - 1;
    });
    expect(most.length).toBeGreaterThan(20);
    expect(Math.max(...most)).toBeGreaterThan(400);
    expect(Math.max(...most)).toBeLessThanOrEqual(MOST_FREED);
  });
});

describe('an enchanting table', () => {
  it('is made of a book, two diamonds and four blocks of stone as hard as obsidian, and draws from the shelves around it', () => {
    const r = RECIPES.find((q) => q.out === 'rune_table')!;
    expect(r.cells).toEqual([null, 'book', null, 'aurorite', '#basalt', 'aurorite', '#basalt', '#basalt', '#basalt']);
    expect(['obsidian', 'basalt'].every(TAGS['#basalt']!)).toBe(true);
    const w = new Workshop();
    w.put(0, Y, 0, B.RUNE_TABLE); w.put(2, Y, 0, B.BOOKSHELF); w.put(-2, Y + 1, 1, B.BOOKSHELF); w.put(0, Y, 3, B.BOOKSHELF); w.put(0, Y, -2, B.BOOKSHELF); w.put(0, Y, -1, B.STONE);
    expect(library(w.get, 0, Y, 0)).toEqual([[2, 0, 0], [-2, 1, 1]]);
    expect(shelves(w.get, 0, Y, 0)).toBe(2);
  });
});

describe('lapis lazuli', () => {
  it('comes out of its ore as in the original, more of it with Fortune, and not with a wooden pick', () => {
    const w = new Workshop(), dig = (skill: object = {}) => { w.things.drops = []; w.things.orbs = []; w.put(0, Y, 0, B.LAPIS_ORE); w.breakBlock(0, Y, 0, { drops: true, skill }); return { n: w.things.drops.reduce((k, d) => k + (d.s.key === FEE ? d.s.n : 0), 0), xp: w.things.orbs.reduce((k, o) => k + o.n, 0) }; };
    const plain = Array.from({ length: 600 }, () => dig()), rich = Array.from({ length: 600 }, () => dig({ bounty: 3 })), mean = (l: { n: number }[]) => l.reduce((k, d) => k + d.n, 0) / l.length;
    expect([Math.min(...plain.map((d) => d.n)), Math.max(...plain.map((d) => d.n))]).toEqual([4, 9]);
    expect([Math.min(...plain.map((d) => d.xp)), Math.max(...plain.map((d) => d.xp))]).toEqual([2, 5]);
    expect(mean(rich) / mean(plain)).toBeGreaterThan(1.9);
    expect(mean(rich) / mean(plain)).toBeLessThan(2.5);
    expect(Math.max(...rich.map((d) => d.n))).toBeLessThanOrEqual(36);
    expect([B.BLOCKS[B.LAPIS_ORE]!.tier, B.BLOCKS[B.LAPIS_ORE]!.tool, item('stone_pick').tool!.tier, item('wood_pick').tool!.tier]).toEqual([2, 'pick', 2, 1]);
  });
});
