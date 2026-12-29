import { describe, expect, it } from 'vitest';
import type { Mob } from '../src/entity/mobs.ts';
import { SPECIES, called, type MobKey } from '../src/entity/species.ts';
import { ITEMS } from '../src/game/items.ts';
import * as B from '../src/world/blocks.ts';
import { Biome } from '../src/world/gen/terrain.ts';
import { chunkKey } from '../src/world/world.ts';
import { Basin, Workshop, type Dummy } from './workshop.ts';

const Y = 11;
type Placed = { body: { x: number; y: number; z: number } };
const apart = (p: Placed, q: Placed) => Math.hypot(p.body.x - q.body.x, p.body.z - q.body.z);
const night = (g: Workshop) => { g.clock = 18000; g.dim = 11; };
const day = (g: Workshop) => { g.clock = 6000; g.dim = 0; };
/** Somebody on a plain of stone at midnight, and a creature some way east of them. */
const scene = (kind: MobKey, x = 10, coat?: number, young = false) => {
  const g = new Workshop(Y - 1), p = g.person(0.5, Y, 0.5);
  (g.mobs.comers as unknown as { tick: unknown }).tick = () => {};
  night(g);
  const m = g.mobs.add(kind, x + 0.5, Y, 0.5, young, coat);
  m.wit!.stays = true;
  return { g, p, m };
};
/** Another one that does not leave either. */
const also = (g: Workshop, kind: MobKey, x: number, z = 0.5, coat?: number) => { const m = g.mobs.add(kind, x, Y, z, false, coat); if (m.wit) m.wit.stays = true; return m; };
const stay = (p: Dummy) => () => { p.body.put(0.5, Y, 0.5); };
const causes = (p: Dummy) => [...new Set(p.hurts.map(([, by]) => by))];
const doses = (p: Dummy) => [...new Set(p.doses.map(([e]) => e))].sort();
/** The place of everything in the world, to see that nothing of it is gone or new. */
const cells = (g: Workshop) => JSON.stringify([...g.cells]);

describe('skeletons', () => {
  const ARCHERS: [MobKey, string | null, number][] = [['skeleton', null, 60], ['rimebones', 'slow', 60], ['mirebones', 'venom', 90], ['dustbones', 'weak', 90]];
  it('shoot from a distance and keep it, and what their arrows carry depends on where they come from', () => {
    for (const [kind, dose, every] of ARCHERS) {
      const { g, p } = scene(kind, 10), m = g.mobs.list[0]!;
      let least = Infinity, most = 0;
      g.live(1200, (i) => { stay(p)(); if (i > 100) { const d = apart(p, m); least = Math.min(least, d); most = Math.max(most, d); } });
      expect([kind, least > 2, most < 17]).toEqual([kind, true, true]);
      expect(causes(p), kind).toEqual(['an arrow']);
      expect(doses(p), kind).toEqual(dose ? [dose] : []);
      const shots = g.heard.filter((h) => h === 'bow').length;
      expect(shots, kind).toBeGreaterThan((1200 / every) * 0.75);
      expect(shots, kind).toBeLessThan((1200 / every) * 1.15);
      expect(p.hurts.length, kind).toBeGreaterThan(shots * 0.25);
      expect(p.hurts.every(([n]) => n >= 1 && n <= 6), kind).toBe(true);
    }
  });
  it('back away from whoever comes too close', () => {
    for (const [kind] of ARCHERS) for (const x of [3, -4]) {
      const { g, p, m } = scene(kind, x), from = apart(p, m);
      g.live(140, stay(p));
      expect(from, kind).toBeLessThan(4.1);
      expect(apart(p, m), kind).toBeGreaterThan(5);
    }
  });
  it('never stand still for long while somebody looks at them', () => {
    const { g, p, m } = scene('skeleton', 9);
    let way = 0, x = m.body.x, z = m.body.z;
    g.live(100, stay(p));
    g.live(400, () => { stay(p)(); way += Math.hypot(m.body.x - x, m.body.z - z); x = m.body.x; z = m.body.z; });
    expect(way).toBeGreaterThan(10);
  });
  it('do not shoot at those who play without harm, nor through a wall', () => {
    for (const how of ['creative', 'wall'] as const) {
      const { g, p } = scene('skeleton', 9);
      if (how === 'creative') p.creative = true; else for (let z = -30; z < 31; z++) for (let y = 0; y < 6; y++) g.put(4, Y + y, z, B.STONE);
      g.live(300, stay(p));
      expect([how, p.hurts.length, g.heard.filter((h) => h === 'bow').length]).toEqual([how, 0, 0]);
    }
  });
  it('hit people through grass and flowers, and arrows that miss end up in the ground under them', () => {
    const { g, p, m } = scene('skeleton', 30);
    p.body.put(0.5, Y, 0.5);
    for (let x = 2; x < 8; x++) { g.put(x, Y - 1, 0, B.TURF); g.put(x, Y, 0, x % 2 ? B.TALLGRASS : B.FLOWER); }
    for (const kind of ['arrow', 'bolt', 'harpoon', 'snowball', 'stone'] as const) {
      const had = p.hurts.length + p.shoves;
      g.things.shoot({ kind, x: 8.9, y: Y + 0.75, z: 0.5, vx: -1.5, vy: 0, vz: 0, by: m, damage: 2, keep: false });
      g.live(12);
      expect(p.hurts.length + p.shoves, kind).toBe(had + 1);
    }
    const down = g.things.shoot({ kind: 'arrow', x: 4.5, y: Y + 1.9, z: 0.5, vx: 0, vy: -1, vz: 0, by: m, damage: 2, keep: true });
    g.live(90);
    expect([down.stuck, Math.abs(down.y - Y) < 0.1, g.get(4, Y, 0) & 255, g.get(5, Y, 0)]).toEqual([true, true, B.FLOWER, B.TALLGRASS]);
  });
  it('one with soot on its bones comes close, and its blade withers', () => {
    const { g, p } = scene('sootbones', 12);
    g.live(300, stay(p));
    expect(causes(p)).toEqual(['a sootbones']);
    expect(p.hurts.every(([n]) => n === 6)).toBe(true);
    expect(p.hurts.length).toBeGreaterThan(4);
    expect(doses(p)).toEqual(['blight']);
  });
  it('moss can be shorn off the ones from the marsh, once', () => {
    const { g, p, m } = scene('mirebones', 2), shears = { key: 'shears', n: 1 };
    expect(m.offer(shears, p)).toBe(true);
    expect(g.things.drops.map((d) => [d.s.key, d.s.n])).toEqual([['mushroom', 2]]);
    expect(p.paid).toContain('wear');
    expect(m.offer(shears, p)).toBe(false);
  });
  it('run from wolves, and no wolf lets one go', () => {
    for (const tame of [false, true]) {
      const { g, p, m } = scene('skeleton', 10), wolf = g.mobs.add('wolf', 1.5, Y, 2.5);
      p.creative = true;
      if (tame) { wolf.befriend(p); wolf.sits = false; }
      let least = Infinity, afraid = false;
      for (let i = 0; i < 1600 && !m.dead; i++) { stay(p)(); if (wolf.hp < wolf.full) wolf.hp = wolf.full; g.live(1); least = Math.min(least, apart(wolf, m)); afraid ||= m.fear > 0; }
      expect([tame, afraid, least < 2, m.dead || m.hp < m.full]).toEqual([tame, true, true, true]);
      expect(p.hurts.length).toBe(0);
    }
    const { g, p, m } = scene('skeleton', 6), wolf = g.mobs.add('wolf', 1.5, Y, 2.5);
    p.creative = true;
    wolf.befriend(p);
    expect(wolf.sits).toBe(true); // it was told to
    g.live(200, stay(p));
    expect([wolf.sits, m.hp]).toEqual([true, m.full]);
  });
});

describe('the dead', () => {
  it('come close and strike, each in its own way', () => {
    for (const [kind, dose] of [['zombie', null], ['mummy', 'hunger'], ['draugr', 'slow'], ['moonstruck', null], ['tidewalker', null]] as const) {
      const { g, p, m } = scene(kind, 12, 0);
      g.live(400, stay(p));
      expect(causes(p), kind).toEqual([called(kind)]);
      expect(p.hurts.every(([n]) => n === 3), kind).toBe(true);
      expect(p.hurts.length, kind).toBeGreaterThan(5);
      expect(doses(p), kind).toEqual(dose ? [dose] : []);
      expect(apart(p, m), kind).toBeLessThan(1.6);
    }
  });
  it('the young ones are a good deal faster', () => {
    const [grown, young] = [false, true].map((small) => { const { g, p } = scene('zombie', 16, 0, small); let n = 0; while (!p.hurts.length && n < 800) { stay(p)(); g.live(1); n++; } return n; }) as [number, number];
    expect(young).toBeLessThan(grown * 0.72);
    expect(grown).toBeLessThan(500);
  });
  it('some from the snow throw ice, some from the sea a harpoon', () => {
    for (const [kind, thrown, cause, harm] of [['draugr', 'iceball', 'a ball of ice', 3], ['tidewalker', 'harpoon', 'a harpoon', 8]] as const) {
      const { g, p, m } = scene(kind, 9, 1), kinds = new Set<string>();
      let from = 0;
      for (let i = 0; i < 400 && p.hurts.length < 2; i++) { stay(p)(); g.live(1); for (const s of g.things.shots) if (s.by === m) { kinds.add(s.kind); from = Math.max(from, apart(p, m)); } }
      expect([kind, [...kinds]]).toEqual([kind, [thrown]]);
      expect(from).toBeGreaterThan(4);
      expect(p.hurts.length, kind).toBeGreaterThan(0);
      expect(p.hurts[0]![0]).toBe(harm);
      expect(p.hurts[0]![1]).toBe(cause);
    }
  });
  it('under water a mummy gets wet through, and a zombie takes to the sea', () => {
    for (const [kind, next] of [['mummy', 'zombie'], ['zombie', 'tidewalker']] as const) {
      const g = new Workshop(Y, B.STONE, new Basin(10, 40)), p = g.person(0.5, 60, 0.5), m = g.mobs.add(kind, 5.5, 54, 0.5), dead = () => g.mobs.list.filter((q) => q.spec.undead && !q.dead && !q.lost && q.wit?.stays).map((q) => q.kind);
      p.creative = true; night(g);
      m.wit!.stays = true;
      g.live(500, () => p.body.put(0.5, 60, 0.5));
      expect(dead()).toEqual([kind]);
      g.live(200, () => p.body.put(0.5, 60, 0.5));
      expect(dead()).toEqual([next]);
    }
  });
  it('those from the sea swim up to whoever is in the water', () => {
    const g = new Workshop(Y, B.STONE, new Basin(12, 40)), p = g.person(0.5, 61, 0.5), m = g.mobs.add('tidewalker', 9.5, 52, 0.5, false, 0);
    day(g);
    m.wit!.stays = true;
    let high = 0;
    g.live(700, () => { p.body.put(0.5, 61, 0.5); p.body.wet = 1.5; high = Math.max(high, m.body.y); });
    expect(high).toBeGreaterThan(58);
    expect(causes(p)).toEqual(['a tidewalker']);
  });
  it('have it in for an iron golem as well', () => {
    const { g, p, m } = scene('zombie', 9), golem = also(g, 'iron_golem', 14.5);
    p.creative = true;
    let after = false;
    for (let i = 0; i < 300 && !m.dead; i++) { g.live(1); after ||= m.foe === golem; }
    expect(after).toBe(true);
  });
  it('do not think all the time about how to get at somebody they cannot reach', () => {
    const looks = (high: number) => { // how often twelve of them look at a block, in one tick
      const g = new Workshop(Y - 1), p = g.person(0.5, Y + high, 0.5), get = g.world.get.bind(g.world);
      night(g);
      for (let y = 0; y < high; y++) g.put(0, Y + y, 0, B.STONE);
      for (let i = 0; i < 12; i++) also(g, 'zombie', Math.cos(i / 2) * 9 + 0.5, Math.sin(i / 2) * 9 + 0.5);
      let n = 0;
      g.live(60, () => { p.body.put(0.5, Y + high, 0.5); });
      g.world.get = (x, y, z) => { n++; return get(x, y, z); };
      g.live(200, () => { p.body.put(0.5, Y + high, 0.5); });
      expect(g.mobs.list.filter((m) => m.foe === p).length).toBeGreaterThan(8);
      return n / 200;
    };
    expect(looks(0)).toBeLessThan(2000);
    expect(looks(4)).toBeLessThan(30000); // 216000 if each of them searched in every tick
  });
  it('pay no attention to anybody in a peaceful world, and leave it', () => {
    const { g, p, m } = scene('zombie', 5);
    m.wit!.stays = false;
    (g as unknown as { peaceful: boolean }).peaceful = true;
    g.live(100, stay(p));
    expect(p.hurts.length).toBe(0);
    expect(g.mobs.list.includes(m) && !m.dead).toBe(false);
  });
});

describe('spiders', () => {
  it('mind nobody where it is bright, in the sun or among lamps, unless they are struck', () => {
    for (const kind of ['spider', 'cave_spider'] as const) for (const sun of [true, false]) {
      const { g, p, m } = scene(kind, 3);
      if (sun) day(g); else g.world.lightAt = () => ({ sky: 0, block: 14 }) as never; // a hall full of lamps
      g.live(400, stay(p));
      expect([kind, p.hurts.length, m.foe]).toEqual([kind, 0, null]);
      m.body.put(2.5, Y, 0.5);
      m.hurt(1, p, null, 0);
      g.live(100, stay(p));
      expect([kind, causes(p)]).toEqual([kind, [called(kind)]]);
    }
  });
  it('stay angry for a while with whoever strikes them in broad daylight', () => {
    for (let k = 0; k < 6; k++) {
      const { g, p, m } = scene('spider', 6);
      day(g);
      g.live(200, stay(p));
      expect([m.foe, p.hurts.length]).toEqual([null, 0]);
      m.hurt(1, p, null, 0);
      g.live(350, stay(p));
      expect(m.foe).toBe(p);
      g.live(1200, stay(p));
      expect(m.foe).toBe(null);
    }
  });
  it('give up in the morning whom they were after all night', () => {
    for (const kind of ['spider', 'cave_spider'] as const) {
      const { g, p, m } = scene(kind, 6);
      g.live(300, stay(p));
      expect([kind, m.foe === p, p.hurts.length > 2]).toEqual([kind, true, true]);
      day(g);
      let n = 0;
      while (m.foe && n < 1200) { stay(p)(); g.live(1); n++; }
      expect([kind, n < 1200]).toEqual([kind, true]);
      const was = p.hurts.length;
      g.live(600, stay(p));
      expect([kind, p.hurts.length - was, m.foe, m.hp, g.mobs.list.includes(m)]).toEqual([kind, 0, null, m.full, true]);
    }
  });
  it('go for people in the dark, and leap at them', () => {
    let leaps = 0;
    for (let k = 0; k < 4; k++) {
      const { g, p, m } = scene('spider', 12);
      g.live(300, () => { stay(p)(); const d = apart(p, m); if (!m.body.onGround && m.body.y > Y + 0.3 && d > 1.5 && d < 5.5) leaps++; });
      expect(causes(p)).toEqual(['a spider']);
      expect(p.hurts.every(([n]) => n === 2)).toBe(true);
      expect(p.hurts.length).toBeGreaterThan(5);
      expect(doses(p)).toEqual([]);
    }
    expect(leaps).toBeGreaterThan(5);
  });
  it('the small ones from the caves are venomous', () => {
    const { g, p } = scene('cave_spider', 10);
    g.live(300, stay(p));
    expect(p.hurts.length).toBeGreaterThan(5);
    expect(doses(p)).toEqual(['venom']);
  });
  it('climb up to whoever feels safe on a wall', () => {
    for (const kind of ['spider', 'cave_spider'] as const) {
      const { g, p, m } = scene(kind, 9), before = 6;
      for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) for (let y = 0; y < before; y++) g.put(x, Y + y, z, B.STONE);
      const was = cells(g);
      m.foe = p; m.anger = 200; // saw them a moment ago
      for (let i = 0; i < 160 && !p.hurts.length; i++) { p.body.put(0.5, Y + before, 0.5); g.live(1); }
      expect([kind, m.body.y > Y + before - 1.5, p.hurts.length > 0]).toEqual([kind, true, true]);
      expect(cells(g)).toBe(was);
    }
  });
  it('only the small ones come through a hole of one block', () => {
    for (const [kind, through] of [['cave_spider', true], ['spider', false]] as const) {
      const { g, p, m } = scene(kind, 9);
      for (let x = -4; x < 5; x++) for (let z = -4; z < 5; z++) for (let y = 0; y < 6; y++) if (Math.max(Math.abs(x), Math.abs(z)) === 4 || y === 5) if (!(x === 4 && z === 0 && y === 0)) g.put(x, Y + y, z, B.STONE);
      m.foe = p; m.anger = 300;
      for (let i = 0; i < 500 && !p.hurts.length; i++) { stay(p)(); m.foe = p; m.anger = 300; g.live(1); }
      expect([kind, p.hurts.length > 0]).toEqual([kind, through]);
    }
  });
  it('run from an armadillo', () => {
    const { g, p, m } = scene('spider', 6);
    p.creative = true;
    also(g, 'armadillo', 8.5);
    let afraid = false;
    g.live(60, () => { afraid ||= m.fear > 0; });
    expect(afraid).toBe(true);
  });
  it('one in a while carries a skeleton, and both do what they do best', () => {
    const { g, p, m } = scene('spider', 14), rider = also(g, 'skeleton', 14.5);
    rider.climb(m);
    g.live(500, stay(p));
    expect([rider.on === m, causes(p).sort()]).toEqual([true, ['a spider', 'an arrow']]);
  });
});

describe('small things with many legs', () => {
  it('strike one silverfish and more come out of the stone, which stays as it is', () => {
    const { g, p, m } = scene('silverfish', 3), was = cells(g);
    g.live(60, stay(p));
    expect(p.hurts.every(([n]) => n === 1)).toBe(true);
    expect(g.mobs.list).toHaveLength(1);
    for (let i = 0; i < 12; i++) { m.hp = m.full; m.hurtTime = 0; m.hurt(1, p, null, 0); g.live(2, stay(p)); }
    const all = g.mobs.list.filter((q) => q.kind === 'silverfish');
    expect(all.length).toBeGreaterThan(5);
    expect(all.length).toBeLessThan(10);
    expect(all.every((q) => q.foe === p)).toBe(true);
    expect(cells(g)).toBe(was);
    g.live(100, stay(p));
    expect(causes(p)).toEqual(['a silverfish']);
  });
  it('a glimmermite is gone after two minutes, and a lankin cannot stand one', () => {
    const { g, p, m } = scene('glimmermite', 8);
    p.creative = true;
    g.live(2300);
    expect(g.mobs.list).toHaveLength(1);
    g.live(200);
    expect(g.mobs.list).toHaveLength(0);
    expect(m.lost).toBe(true);
    const two = scene('lankin', 8), mite = also(two.g, 'glimmermite', 16.5);
    two.p.creative = true;
    for (let i = 0; i < 400 && !mite.dead; i++) two.g.live(1);
    expect(mite.dead).toBe(true);
  });
});

describe('a nightkite', () => {
  const above = (cat: boolean) => {
    const g = new Workshop(Y - 1), p = g.person(0.5, Y, 0.5);
    (g.mobs.comers as unknown as { tick: unknown }).tick = () => {};
    night(g);
    const m = g.mobs.add('nightkite', 12.5, Y + 22, 0.5);
    m.wit!.stays = true;
    if (cat) { const c = g.mobs.add('cat', 2.5, Y, 0.5); c.befriend(p); }
    let low = Infinity, high = 0, turns = 0, down = false;
    g.live(1500, (i) => { stay(p)(); const h = m.body.y - Y; low = Math.min(low, h); if (i > 60) high = Math.max(high, h); if (h < 4 && !down) { down = true; turns++; } if (h > 9) down = false; });
    return { g, p, m, low, high, turns };
  };
  it('circles high above somebody and comes down on them again and again', () => {
    const { p, low, high, turns } = above(false);
    expect(causes(p)).toEqual(['a nightkite']);
    expect(p.hurts.every(([n]) => n === 2)).toBe(true);
    expect(low).toBeLessThan(2.5);
    expect(high).toBeGreaterThan(12);
    expect(turns).toBeGreaterThan(3);
    expect(turns).toBeLessThan(12);
  });
  it('stays up there as long as a cat is around', () => {
    const { p, low } = above(true);
    expect(p.hurts.length).toBe(0);
    expect(low).toBeGreaterThan(3);
  });
});

describe('jellies', () => {
  it('hurt by falling onto people, the bigger the more', () => {
    for (const [kind, harm] of [['slime', [0, 2, 4]], ['magma_slime', [3, 4, 6]]] as const) for (const [coat, n] of harm.entries()) {
      const { g, p, m } = scene(kind, 7, coat);
      g.live(300, stay(p));
      expect([kind, coat, [...new Set(p.hurts.map(([k]) => k))]]).toEqual([kind, coat, n ? [n] : []]);
      expect(m.full).toBe([1, 4, 16][coat]);
    }
  });
  it('fall apart into smaller ones, and only the smallest leave something behind', () => {
    for (const kind of ['slime', 'magma_slime'] as const) {
      const { g, p, m } = scene(kind, 6, 2), alive = () => g.mobs.list.filter((q) => q.kind === kind && !q.dead), was = cells(g);
      p.creative = true;
      const slay = (q: Mob) => { q.hurtTime = 0; q.hurt(99, p, null, 0); };
      slay(m);
      const middle = alive();
      expect(middle.length).toBeGreaterThanOrEqual(2);
      expect(middle.length).toBeLessThanOrEqual(4);
      expect(middle.every((q) => q.coat === 1 && Math.abs(q.body.w - m.body.w / 2) < 0.01)).toBe(true);
      expect(g.things.drops.filter((d) => d.s.key === 'resin')).toHaveLength(0);
      for (const q of middle) slay(q);
      const small = alive();
      expect(small.length).toBeGreaterThanOrEqual(middle.length * 2);
      expect(small.every((q) => q.coat === 0)).toBe(true);
      for (const q of small) slay(q);
      expect(alive()).toHaveLength(0);
      expect(g.things.drops.every((d) => ITEMS.has(d.s.key))).toBe(true);
      expect(cells(g)).toBe(was);
    }
  });
  it('one of magma does not mind magma', () => {
    const { g, p, m } = scene('magma_slime', 3, 1);
    p.creative = true;
    for (let x = 0; x < 8; x++) for (let z = -4; z < 5; z++) g.put(x, Y - 1, z, B.MAGMA);
    g.live(200);
    expect([m.hp, m.burning]).toEqual([m.full, false]);
  });
  it('a brimstone jelly harms nobody, swallows a block, can be kicked about and gives it back', () => {
    const { g, p, m } = scene('brimstone', 2, 1);
    g.live(200, stay(p));
    expect(p.hurts.length).toBe(0);
    m.body.put(1.8, Y, 0.5);
    for (const key of ['stick', 'torch', 'sapling_oak']) expect([key, m.accepts({ key, n: 1 }, p)]).toEqual([key, null]);
    m.wit!.stays = false;
    expect(m.offer({ key: 'oak_planks', n: 1 }, p)).toBe(true);
    expect(m.held).toBe('oak_planks');
    expect(m.offer({ key: 'stone', n: 1 }, p)).toBe(false); // there is room for one
    g.live(20, stay(p));
    const x = m.body.x;
    m.hurtTime = 0;
    m.hurt(4, p, [0.5, 0.5], 0.4);
    let far = 0;
    g.live(60, () => { far = Math.max(far, Math.abs(m.body.x - x)); });
    expect(far).toBeGreaterThan(2);
    expect(m.hp).toBe(m.full);
    const again = g.mobs.wake(JSON.parse(JSON.stringify(m.save())))!;
    expect([again.held, again.wit!.stays]).toEqual(['oak_planks', true]); // it does not vanish with what somebody gave it
    expect(m.offer({ key: 'shears', n: 1 }, p)).toBe(true);
    expect([m.held, g.things.drops.map((d) => [d.s.key, d.s.n])]).toEqual([null, [['oak_planks', 1]]]);
  });
});

describe('a witch', () => {
  /** What she throws, one after the other, at somebody `far` away who lives like this. */
  const flasks = (far: number, n: number, set: (p: Dummy) => void = () => {}) => {
    const { g, p, m } = scene('witch', far), out: string[] = [], when: number[] = [], seen = new Set<number>();
    set(p);
    for (let i = 0; i < n * 60 + 90 && out.length < n; i++) { g.live(1, stay(p)); for (const s of g.things.shots) if (s.by === m && !seen.has(s.id)) { seen.add(s.id); out.push(s.item!); when.push(i); } }
    return { g, p, m, out, when };
  };
  const ill = (...e: string[]) => (p: Dummy) => { for (const k of e) p.brews.add(k); };
  it('throws a flask every three seconds from ten metres away, and the first one takes her as long', () => {
    const { p, m, out, when } = flasks(15, 5);
    expect(out).toHaveLength(5);
    expect(when[0]).toBeGreaterThan(55);
    for (let i = 1; i < 5; i++) expect(Math.abs(when[i]! - when[i - 1]! - 60)).toBeLessThan(3);
    expect(apart(p, m)).toBeGreaterThan(9);
    expect(apart(p, m)).toBeLessThan(10.1);
    expect(p.doses.length).toBeGreaterThan(1);
  });
  it('picks each flask for a reason', () => {
    expect(new Set(flasks(9, 4).out)).toEqual(new Set(['flask_slow']));
    expect(new Set(flasks(9, 4, ill('slow')).out)).toEqual(new Set(['flask_venom']));
    expect(new Set(flasks(6, 4).out)).toEqual(new Set(['flask_venom']));
    expect(new Set(flasks(6, 4, ill('venom')).out)).toEqual(new Set(['flask_harm']));
    expect(new Set(flasks(6, 4, (p) => { p.health = 7; }).out)).toEqual(new Set(['flask_harm']));
    const close = flasks(2.5, 40, ill('venom')).out, weak = close.filter((k) => k === 'flask_weak').length;
    expect(new Set(close)).toEqual(new Set(['flask_weak', 'flask_harm']));
    expect(weak).toBeGreaterThan(2);
    expect(weak).toBeLessThan(20);
    expect(new Set(flasks(2.5, 10, ill('venom', 'weak')).out)).toEqual(new Set(['flask_harm']));
  });
  it('does not run from those who come close', () => {
    const { g, p, m } = scene('witch', 3), x = m.body.x;
    g.live(300, stay(p));
    expect(Math.abs(m.body.x - x)).toBeLessThan(0.5);
  });
  it('takes her time over a potion, stands still for it and throws nothing', () => {
    const { g, p, m } = scene('witch', 10);
    g.live(120, stay(p));
    m.hp = 10;
    for (let i = 0; i < 300 && !m.held; i++) g.live(1, stay(p));
    expect([m.held, m.hp]).toEqual(['potion_mend', 10]);
    const { x, z } = m.body, shots = new Set(g.things.shots.map((s) => s.id));
    let ticks = 0;
    for (; m.held && ticks < 100; ticks++) { g.live(1, stay(p)); expect(g.things.shots.every((s) => shots.has(s.id))).toBe(true); }
    expect([ticks, m.hp, g.things.drops]).toEqual([32, 14, []]);
    expect(Math.hypot(m.body.x - x, m.body.z - z)).toBeLessThan(0.2);
  });
  it('hurries after those who are far away', () => {
    const { g, p, m } = scene('witch', 15);
    for (let i = 0; i < 120 && !m.has('swift'); i++) g.live(1, stay(p));
    expect(m.has('swift')).toBe(1);
  });
  it('nobody inherits the potion in her hand', () => {
    const { g, m } = scene('witch', 10);
    m.held = 'potion_mend';
    m.hurt(500, null, null, 0);
    expect(g.things.drops.some((d) => d.s.key === 'potion_mend')).toBe(false);
  });
  it('drinks something when she burns or bleeds, and shrugs off most magic', () => {
    const { g, p, m } = scene('witch', 10);
    p.creative = true;
    m.ignite(400);
    for (let i = 0; i < 300 && !m.has('fireproof'); i++) g.live(1);
    expect(m.has('fireproof')).toBeGreaterThan(0);
    m.fire = 0;
    m.hp = 5;
    for (let i = 0; i < 600 && m.hp < 9; i++) g.live(1);
    expect(m.hp).toBeGreaterThanOrEqual(9);
    m.hp = m.full; m.hurtTime = 0;
    m.hurt(10, p, null, 0, { kind: 'magic' });
    expect(m.hp).toBeCloseTo(m.full - 1.5, 5);
  });
});

describe('a lankin', () => {
  /** Turns somebody's eyes to its face, or exactly away from it. */
  const look = (p: Dummy, m: Mob, k: 1 | -1) => { const dx = m.body.x - p.body.x, dy = m.body.y + m.body.h * 0.92 - p.eyeY, dz = m.body.z - p.body.z, d = Math.hypot(dx, dy, dz); p.gaze = [(k * dx) / d, (k * dy) / d, (k * dz) / d]; };
  it('minds its own business until somebody looks it in the face', () => {
    const { g, p, m } = scene('lankin', 10), was = cells(g);
    g.live(600, () => { stay(p)(); look(p, m, -1); });
    expect([p.hurts.length, m.foe]).toEqual([0, null]);
    m.body.put(9.5, Y, 0.5);
    for (let i = 0; i < 60 && !m.foe; i++) { stay(p)(); look(p, m, 1); g.live(1); }
    expect(m.foe).toBe(p);
    for (let i = 0; i < 600 && !p.hurts.length; i++) { stay(p)(); look(p, m, -1); g.live(1); }
    expect(p.hurts[0]).toEqual([7, 'a lankin']);
    expect(cells(g)).toBe(was);
  });
  it('is somewhere else before an arrow gets there', () => {
    const { g, p, m } = scene('lankin', 8);
    p.creative = true;
    for (let i = 0; i < 20; i++) {
      const b = m.body, x = b.x, z = b.z;
      g.things.shoot({ kind: 'arrow', x: b.x - 3, y: b.y + 1.4, z: b.z, vx: 1.6, vy: 0.04, vz: 0, by: p, damage: 6, keep: false });
      g.live(4);
      expect(Math.hypot(b.x - x, b.z - z), String(i)).toBeGreaterThan(0.5);
      g.live(16);
    }
    expect(m.hp).toBe(m.full);
  });
  it('cannot stand water', () => {
    const { g, p, m } = scene('lankin', 8);
    p.creative = true;
    for (let x = 6; x < 11; x++) for (let z = -2; z < 3; z++) g.put(x, Y, z, B.WATER);
    m.body.put(8.5, Y, 0.5);
    for (let i = 0; i < 60 && m.hp === m.full; i++) g.live(1);
    expect(m.hp).toBeLessThan(m.full);
    g.live(60);
    expect(m.body.wet).toBe(0);
  });
});

describe('at night', () => {
  it('somebody who has slept is left in peace by the kites, one who has not for days is not', () => {
    for (const [tired, comes] of [[1, false], [6, true]] as const) {
      const g = new Workshop(70), p = g.person(0.5, 71, 0.5);
      g.world.lightAt = () => ({ sky: 15, block: 0 }) as never;
      g.weary = () => tired;
      let seen = false;
      for (let i = 0; i < 24000 && !seen; i++) { night(g); p.body.put(0.5, 71, 0.5); g.live(1); seen = g.mobs.list.some((m) => m.kind === 'nightkite'); g.mobs.list = g.mobs.list.filter((m) => m.kind === 'nightkite'); }
      expect([tired, seen]).toEqual([tired, comes]);
    }
  });
  it('whoever has built something gets less of what wails and walks out of the water', () => {
    const night = (built: boolean, biome: number, make: () => Workshop) => {
      const g = make(), p = g.person(0.5, 64, 0.5), seen = new Set<number>(), met = new Map<string, number>();
      g.clock = 18000; g.dim = 11; g.days = 3; p.creative = true;
      (g.world as unknown as { biomeAt: unknown }).biomeAt = () => biome;
      g.world.lightAt = () => ({ sky: 12, block: 0 }) as never;
      if (built) g.world.edits.set(chunkKey(0, 0), new Map(Array.from({ length: 90 }, (_, i) => [i, 1])));
      for (let i = 0; i < 6000; i++) { g.mobs.comers.tick(p); if (i % 50 === 0) for (const m of g.mobs.list) if (!seen.has(m.id)) { seen.add(m.id); met.set(m.kind, (met.get(m.kind) ?? 0) + 1); } }
      return met;
    };
    const dry = (built: boolean) => night(built, Biome.Dunes, () => new Workshop(63, B.SAND)).get('dirge') ?? 0, wet = (built: boolean) => night(built, Biome.Ocean, () => new Workshop(63, B.STONE, new Basin(9, 60))).get('tidewalker') ?? 0;
    expect([dry(false), dry(true)]).toEqual([1, 0]);
    expect([wet(false), wet(true)]).toEqual([4, 2]);
  });
  it('everything that comes is one of those with a body, a voice and something to do', () => {
    const g = new Workshop(70), p = g.person(0.5, 71, 0.5), kinds = new Set<string>();
    g.world.lightAt = () => ({ sky: 3, block: 0 }) as never;
    for (let i = 0; i < 6000; i++) { night(g); p.creative = true; g.live(1); for (const m of g.mobs.list) kinds.add(m.kind); if (g.mobs.list.length > 12) g.mobs.list = []; }
    for (const k of ['zombie', 'skeleton', 'spider']) expect([k, kinds.has(k)]).toEqual([k, true]);
    expect([...kinds].every((k) => k in SPECIES)).toBe(true);
    expect(kinds.has('creeper')).toBe(false);
  });
});
