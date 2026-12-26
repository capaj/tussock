import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { arrow, picked } from '../src/entity/things.ts';
import { UPGRADES, bakes, craft, digging, item, smith } from '../src/game/items.ts';
import { stocked } from '../src/game/loot.ts';
import { pickBoxes, solidBoxes } from '../src/game/physics.ts';
import { noInput } from '../src/game/player.ts';
import { draw, engraved, hammer, inscribed, rune, tome } from '../src/game/runes.ts';
import { tidy } from '../src/server/guest.ts';
import { wayTo } from '../src/ui/way.ts';
import * as B from '../src/world/blocks.ts';
import { HUB, NETHER } from '../src/world/realms.ts';
import { Land, Play, Workshop } from './workshop.ts';

const one = (key: string) => ({ key, n: 1 });
const block = (key: string) => item(key).voxel!;
const make = (...grid: (string | null)[]) => {
  const r = craft([...grid, ...Array(9 - grid.length).fill(null)], 3);
  return r && [r.out, r.count];
};
const touch = (w: Play, key: string) => {
  w.world.set(0, 11, -2, block(key));
  w.face(0, 11, -2);
  w.act(1, { use: true });
};

describe('netherite', () => {
  it('lies in rare pockets near the floor of the Nether and takes a diamond pick or better', () => {
    const land = new Land(7), v = block('ancient_debris'), ys: number[] = [];
    for (let cx = 0; cx < 12; cx++) {
      const c = land.chunk((HUB[NETHER] >> 5) + cx, 7);
      for (let i = 0; i < 32 * 32 * 128; i++) if (c.at((i >> 7) * 256 + (i & 127)) === v) ys.push(i & 127);
    }
    expect(ys.length).toBeGreaterThan(20);
    expect(ys.length).toBeLessThan(140);
    expect(ys.filter((y) => y >= 7 && y <= 23).length).toBeGreaterThan(ys.length / 2);
    for (const b of [v, block('netherite_block')]) {
      expect(['iron', 'gold', 'aurorite', 'netherite'].map((k) => digging(B.dugAs(b), item(k + '_pick').tool).harvest)).toEqual([false, false, true, true]);
    }
  });
  it('smelts into scrap, combines with gold, packs and unpacks', () => {
    for (const id of [B.KILN, B.FORGE]) expect(bakes(id, 'ancient_debris')).toBe('netherite_scrap');
    const s = 'netherite_scrap', g = 'gold_ingot', i = 'netherite_ingot', d = 'aurorite';
    expect(make(s, g, g, s, null, g, s, s, g)).toEqual([i, 1]);
    expect(make(...Array(9).fill(i))).toEqual(['netherite_block', 1]);
    expect(make('netherite_block')).toEqual([i, 9]);
    expect(make(d, 'netherite_upgrade', d, d, 'netherrack', d, d, d, d)).toEqual(['netherite_upgrade', 2]);
    expect(make(i, i, i, null, 'stick', null, null, 'stick')).toBeNull();
  });
  it('upgrades only diamond equipment, keeping wear, name and enchantments', () => {
    const w = new Play(), t = one('netherite_upgrade'), i = one('netherite_ingot');
    touch(w, 'smithing_table');
    expect(w.opened).toEqual(['smith']);
    expect(UPGRADES.size).toBe(9);
    for (const [key, better] of UPGRADES) {
      const was = inscribed({ key, n: 1, wear: 33 }, { runes: new Map([['last', 2]]), name: 'Fenn', worked: 2 });
      expect(smith([t, was, i])).toEqual({ ...was, key: better });
      expect(smith([null, was, i])).toBeNull();
      expect(hammer({ ...was, key: better }, i, null)?.out.wear ?? 0).toBe(0);
    }
    expect(smith([t, one('iron_pick'), i])).toBeNull();
    expect(item('netherite_blade').tool?.damage).toBe(8);
    w.player.inv.armor = ['hood', 'coat', 'leggings', 'boots'].map((k) => one('netherite_' + k));
    expect(w.player.inv.knockback).toBeCloseTo(0.6);
  });
  it('floats as debris, scrap, ingots, blocks and equipment in magma', () => {
    const w = new Workshop(), fireproof = ['ancient_debris', 'netherite_scrap', 'netherite_ingot', 'netherite_block', 'netherite_blade', 'netherite_boots'];
    [...fireproof, 'gold_ingot', 'netherite_upgrade'].forEach((key, x) => {
      w.put(x, 11, 0, B.MAGMA);
      w.things.drop(x + 0.5, 11.1, 0.5, one(key), [0, 0, 0]);
    });
    w.run(15);
    expect(w.things.drops.map((d) => d.s.key)).toEqual(fireproof);
    expect(w.things.drops.every((d) => d.m.y > 11.3)).toBe(true);
  });
  it('guarantees templates at the hoard and a lodestone at the bridge', () => {
    const r = new Rng(8);
    for (let i = 0; i < 30; i++) {
      expect(stocked('treasure', r, Array(27).fill(null))).toContainEqual({ key: 'netherite_upgrade', n: 2 });
      expect(stocked('bridge', r, Array(27).fill(null))).toContainEqual(one('lodestone'));
    }
  });
});

describe('private storage and bearings', () => {
  it('keeps 27 slots per player through death, broken chests and a server save', () => {
    const w = new Play(), p = w.player, before = p.save(), other = new Play();
    touch(w, 'ender_chest');
    expect(w.opened).toEqual(['ender']);
    const boots = engraved(one('netherite_boots'), new Map([['soul', 2]]));
    p.inv.ender[26] = boots;
    expect(p.inv.spill()).toEqual([]);
    w.breakBlock(0, 11, -2, { drops: true });
    expect(w.things.drops.map((d) => d.s)).toEqual([{ key: 'obsidian', n: 8 }]);
    expect(other.player.inv.ender.every((s) => !s)).toBe(true);
    other.player.restore(tidy(JSON.parse(JSON.stringify(p.save())))!);
    expect(other.player.inv.ender[26]).toEqual(boots);
    expect(other.player.inv.ender).toHaveLength(27);
    expect(w.sim.crates.size).toBe(0);
    other.player.restore(before);
    expect(other.player.inv.ender[26]).toBeNull();
  });
  it('needs room for the lid and Silk Touch to lift the chest whole', () => {
    const w = new Play(), o = 'obsidian';
    expect(make(o, o, o, o, 'ender_eye', o, o, o, o)).toEqual(['ender_chest', 1]);
    w.put(0, 12, -2, B.STONE);
    touch(w, 'ender_chest');
    expect(w.opened).toEqual([]);
    w.breakBlock(0, 11, -2, { drops: true, skill: { gentle: true } });
    expect(w.things.drops.map((d) => d.s)).toEqual([one('ender_chest')]);
  });
  it('binds the compass, hides the mark across realms, and forgets a removed stone', () => {
    const w = new Play(), p = w.player, q = new Play().player, b = 'chiseled_bricks';
    expect(make(b, b, b, b, 'iron_ingot', b, b, b, b)).toEqual(['lodestone', 1]);
    touch(w, 'lodestone');
    expect(p.bearing).toEqual({ x: 0.5, y: 11, z: -1.5 });
    q.restore(tidy(p.save())!);
    expect(q.lodestone).toEqual([0, 11, -2]);
    expect(wayTo({ x: HUB[NETHER], y: 11, z: 0 }, 0, p.bearing!).away).toBe(Infinity);
    w.put(0, 11, -2, B.AIR);
    expect(p.bearing).toBeNull();
    expect(p.lodestone).toBeUndefined();
  });
});

describe('chains and Soul Speed', () => {
  it('runs along all three axes and supports a lantern', () => {
    const w = new Workshop(), n = 'iron_nugget';
    expect(make(n, null, null, 'iron_ingot', null, null, n)).toEqual(['chain', 1]);
    for (const [i, axis] of [1, 0, 2].entries()) {
      const v = B.voxel(B.BARS, i + 1);
      expect(B.guiseOf(v)?.key).toBe('chain');
      const [box] = solidBoxes(w.get, 0, 11, 0, v);
      expect(pickBoxes(w.get, 0, 11, 0, v)).toEqual([box]);
      expect(box![axis + 3]! - box![axis]!).toBe(1);
      expect(B.BLOCKS[B.BARS]!.drops(i + 1)).toEqual([['chain', 1]]);
    }
    w.world.set(0, 14, 0, block('chain'));
    expect(w.sim.supported(0, 13, 0, B.voxel(B.LANTERN, 1))).toBe(true);
  });
  it('comes from treasure and goes on boots through the anvil, never from the table', () => {
    const r = new Rng(111);
    for (let i = 0; i < 100; i++) expect(draw(r, 'iron_boots', 30).has('soul')).toBe(false);
    expect(Array.from({ length: 60 }, () => stocked('bastion', r, Array(27).fill(null))).flat().some((s) => rune(s, 'soul') > 0)).toBe(true);
    expect(rune(hammer(one('iron_boots'), tome('soul', 3), null)?.out, 'soul')).toBe(3);
    expect(hammer(one('iron_hood'), tome('soul'), null)).toBeNull();
  });
  it('wears only the boots and only while moving on soul ground', () => {
    const w = new Play(10, B.SOUL_SAND), p = w.player;
    p.inv.armor[0] = one('iron_hood');
    p.inv.armor[3] = engraved(one('iron_boots'), new Map([['soul', 1]]));
    w.rng.chance = () => true;
    for (let i = 0; i < 10; i++) p.tick(noInput());
    expect(p.inv.armor[3]?.wear).toBeUndefined();
    for (let i = 0; i < 15; i++) p.tick({ ...noInput(), forward: 1 });
    expect(p.inv.armor[3]?.wear).toBeGreaterThan(0);
    expect(p.inv.armor[0]?.wear).toBeUndefined();
  });
  it('overcomes slow sand and boosts soil only, with three levels', () => {
    const speed = (ground: number, level: number) => {
      const p = new Play(10, ground).player;
      if (level) p.inv.armor[3] = engraved(one('iron_boots'), new Map([['soul', level]]));
      for (let i = 0; i < 40; i++) p.tick({ ...noInput(), forward: 1 });
      return Math.abs(p.body.vz);
    };
    const normal = speed(B.STONE, 0);
    expect(speed(B.STONE, 3)).toBeCloseTo(normal);
    expect(speed(B.SOUL_SAND, 0)).toBeLessThan(normal);
    expect(speed(block('soul_soil'), 0)).toBeCloseTo(normal);
    for (const level of [1, 2, 3]) for (const v of [B.SOUL_SAND, block('soul_soil')]) expect(speed(v, level) / normal).toBeCloseTo(1.3 + level * 0.105);
  });
});

describe('spectral arrows', () => {
  it('uses the offhand before plain arrows, even with Infinity, and gives a miss back', () => {
    const w = new Play(), d = 'glowstone_dust';
    expect(make(null, d, null, d, 'arrow', d, null, d)).toEqual(['spectral_arrow', 2]);
    w.hands(engraved(one('bow'), new Map([['endless', 1]])), one('spectral_arrow'));
    w.player.inv.slots[2] = one('arrow');
    w.put(0, 12, -5, B.STONE);
    w.face(0, 12, -5);
    w.act(21, { use: true });
    expect(w.use.spectral).toBe(true);
    w.act(3);
    expect(w.player.inv.off).toBeNull();
    expect(w.has('arrow')).toBe(1);
    expect(w.things.shots[0]).toMatchObject({ keep: true, stuck: true, item: 'spectral_arrow' });
    expect(picked(w.things.shots[0]!)).toEqual(one('spectral_arrow'));
  });
  it('marks a living target for ten seconds and spends the arrow', () => {
    const w = new Workshop(), m = w.mobs.add('drumlin', 2.5, 11, 0.5);
    w.person(-3, 11, 0);
    w.things.shoot({ ...arrow('spectral_arrow'), x: 0, y: 11.5, z: 0.5, vx: 1.4, vy: 0, vz: 0, damage: 2, by: null, keep: true });
    w.run(3);
    expect(m.has('glowing')).toBe(1);
    expect(w.things.drops).toEqual([]);
    w.live(199);
    expect(m.has('glowing')).toBe(1);
    w.live(1);
    expect(m.has('glowing')).toBe(0);
  });
});
