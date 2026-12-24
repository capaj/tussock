import { describe, expect, it } from 'vitest';
import { FAUNA, HERDS, HOMELY, LATEST } from '../src/entity/comers.ts';
import { Mob } from '../src/entity/mobs.ts';
import { SPECIES, called, type MobKey } from '../src/entity/species.ts';
import { Post } from '../src/entity/tethers.ts';
import { lure } from '../src/entity/wits/land.ts';
import { ITEMS } from '../src/game/items.ts';
import type { Stack } from '../src/game/inventory.ts';
import * as B from '../src/world/blocks.ts';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { Biome, Terrain, newColumn } from '../src/world/gen/terrain.ts';
import { chunkKey } from '../src/world/world.ts';
import { FLUFF, Land, Workshop, type Dummy } from './workshop.ts';

const Y = 11;
const one = (key: string, n = 1): Stack => ({ key, n });
const apart = (p: { body: { x: number; z: number } }, q: { body: { x: number; z: number } }) => Math.hypot(p.body.x - q.body.x, p.body.z - q.body.z);
const scene = (kind: MobKey, x = 6, coat = 0, soil: number = B.TURF) => { const g = new Workshop(Y - 1, soil), p = g.person(0.5, Y, 0.5); g.clock = 6000; const m = g.mobs.add(kind, x + 0.5, Y, 0.5, false, coat); return { g, p, m }; };
const stay = (p: Dummy) => () => { p.body.put(0.5, Y, 0.5); };
/** Offers the same thing until something comes of it. */
const until = (g: Workshop, p: Dummy, m: Mob, key: string, done: () => boolean, most = 90) => { let n = 0; while (!done() && n < most) { if (m.offer(one(key), p)) n++; g.live(1); } return n; };
const dropped = (g: Workshop, key: string) => g.things.drops.filter((d) => d.s.key === key).reduce((n, d) => n + d.s.n, 0);
const count = (n: number, one: (i: number) => boolean) => { let k = 0; for (let i = 0; i < n; i++) if (one(i)) k++; return k; };

describe('cats', () => {
  it('keep away from people, unless those have a fish or tread softly', () => {
    for (const [how, near] of [['walks', false], ['fish', true], ['sneaks', true]] as const) {
      const { g, p, m } = scene('cat', 4);
      if (how === 'fish') p.holding = 'raw_trout'; if (how === 'sneaks') p.sneaking = true;
      let shy = false;
      g.live(120, () => { stay(p)(); shy ||= m.fear > 0; });
      expect([how, !shy]).toEqual([how, near]);
      if (shy) expect(apart(p, m)).toBeGreaterThan(7);
    }
  });
  it('are won over with one fish in three, and sit down to say so', () => {
    const tries = Array.from({ length: 40 }, () => { const { g, p, m } = scene('cat', 1), n = until(g, p, m, 'raw_char', () => m.owner !== null); expect([m.owner, m.sits]).toEqual(['dummy', true]); return n; });
    const mean = tries.reduce((a, b) => a + b, 0) / tries.length;
    expect(mean).toBeGreaterThan(1.8);
    expect(mean).toBeLessThan(4.6);
  });
  it('do as they are told, and come along', () => {
    const { g, p, m } = scene('cat', 1);
    m.befriend(p);
    expect(m.sits).toBe(true);
    p.body.put(12.5, Y, 0.5);
    g.live(200);
    expect(apart(p, m)).toBeGreaterThan(9);
    p.body.put(m.body.x + 1, Y, 0.5);
    expect(m.offer(null, p)).toBe(true);
    expect(m.sits).toBe(false);
    p.body.put(12.5, Y, 0.5);
    g.live(160);
    expect(apart(p, m)).toBeLessThan(6);
    p.body.put(60.5, Y, 0.5); p.body.onGround = true;
    g.live(20);
    expect(apart(p, m)).toBeLessThan(6);
    const other = g.person(m.body.x, Y, 1.5); other.name = 'Rowan';
    expect(m.accepts(null, other)).toBe(null);
  });
  it('bring something in the morning to whoever slept', () => {
    const got = count(30, () => {
      const { g, p, m } = scene('cat', 1);
      m.befriend(p); m.sits = false;
      g.live(5, stay(p));
      g.clock = 60; g.days++; g.slept.set('dummy', g.days);
      g.live(5, stay(p));
      expect(g.things.drops.length).toBeLessThan(2);
      for (const d of g.things.drops) expect(ITEMS.has(d.s.key)).toBe(true);
      return g.things.drops.length === 1;
    });
    expect(got).toBeGreaterThan(12);
    expect(got).toBeLessThan(29);
  });
  it('like to sit on crates', () => {
    const { g, p, m } = scene('cat', 1);
    m.befriend(p); m.sits = false;
    g.put(4, Y, 2, B.CRATE);
    let on = 0;
    for (let i = 0; i < 20000 && on <= 200; i++) { stay(p)(); g.live(1); if (m.sits && m.body.y > Y + 0.5) on++; }
    expect(on).toBeGreaterThan(200);
    expect(g.id(4, Y, 2)).toBe(B.CRATE);
  });
  it('catch lopkins, and never fall hard', () => {
    const { g, p, m } = scene('cat', 6);
    p.body.put(200, Y, 200);
    g.person(40, Y, 0.5).creative = true;
    const hare = g.mobs.add('lopkin', 10.5, Y, 0.5);
    for (let i = 0; i < 6000 && !hare.dead; i++) { if (apart(m, hare) > 12) hare.body.put(m.body.x + 5, Y, m.body.z); if (hare.hp < hare.full) { hare.hurtTime = 0; hare.hp = 1; } g.live(1); }
    expect(hare.dead).toBe(true);
    m.body.put(20.5, Y + 30, 0.5);
    g.live(80);
    expect([m.dead, m.hp]).toEqual([false, m.full]);
  });
  it('one belongs to most homesteads', () => {
    const land = new Land(7), terrain = new Terrain(7);
    let cottages = 0, cats = 0;
    for (let j = -4; j < 4; j++) for (let i = -4; i < 4; i++) {
      const s = homesteadAt(terrain, i, j);
      if (!s) continue;
      cottages++;
      const g = new Workshop(10, B.STONE, land);
      (g.world as unknown as { terrain: Terrain }).terrain = terrain;
      g.person(s.x, s.y, s.z);
      const c = FLUFF(s.x >> 5, s.z >> 5);
      g.mobs.comers.settle(c);
      g.mobs.comers.settle(FLUFF((s.x >> 5) + 3, s.z >> 5));
      const all = g.mobs.list.filter((m) => m.kind === 'cat');
      expect(all.length).toBeLessThan(2);
      for (const m of all) { cats++; expect(Math.hypot(m.body.x - s.x, m.body.z - s.z)).toBeLessThan(20); }
    }
    expect(cottages).toBeGreaterThan(8);
    expect(cats).toBeGreaterThan(cottages * 0.4);
    expect(cats).toBeLessThan(cottages);
  });
  it('an ocelot loses its fear for a fish, and belongs to nobody', () => {
    const { g, p, m } = scene('ocelot', 5);
    g.live(60, stay(p));
    expect(apart(p, m)).toBeGreaterThan(8);
    m.body.put(1.5, Y, 0.5); m.fear = 0;
    p.holding = 'raw_trout';
    const n = until(g, p, m, 'raw_trout', () => m.laden);
    expect([m.laden, m.owner]).toEqual([true, null]);
    expect(n).toBeGreaterThan(0);
    p.holding = null;
    m.body.put(4.5, Y, 0.5);
    g.live(100, stay(p));
    expect(m.fear).toBe(0);
    expect(m.accepts(one('raw_trout'), p)).toBe('feed');
  });
});

describe('bears', () => {
  it('a panda sits down with a reed and eats it', () => {
    const { g, p, m } = scene('panda', 2);
    expect(m.accepts(one('reed'), p)).toBe('feed');
    expect(m.offer(one('reed'), p)).toBe(true);
    let sat = 0;
    g.live(100, () => { stay(p)(); if (m.sits && m.held === 'reed') sat++; });
    expect(sat).toBeGreaterThan(80);
    expect(p.paid).toEqual(['one']);
    m.love = 0; m.rest = 100;
    g.live(60);
    expect(m.accepts(one('reed'), p)).toBe('give');
  });
  it('turns somersaults, lies about, and never bites first', () => {
    const seen = { roll: 0, nap: 0, meal: 0 };
    for (let k = 0; k < 14; k++) {
      const g = new Workshop(Y - 1, B.TURF), p = g.person(0.5, Y, 0.5), m = new Mob(g, 'panda', 4.5, Y, 0.5, k % 4 === 0, k / 14);
      g.mobs.list.push(m);
      let was = 0;
      g.live(2600, () => { stay(p)(); if (was && !m.swell) seen.roll++; was = m.swell; if (m.sits && m.begs) seen.nap++; if (m.held) seen.meal++; });
      expect(p.hurts).toEqual([]);
    }
    expect(seen.roll).toBeGreaterThan(5);
    expect(seen.nap).toBeGreaterThan(50);
    expect(seen.meal).toBeGreaterThan(500);
  });
  it('a panda bites back, once', () => {
    const g = new Workshop(Y - 1, B.TURF), p = g.person(0.5, Y, 0.5), m = new Mob(g, 'panda', 2.5, Y, 0.5, false, 0.05);
    g.mobs.list.push(m);
    m.hurt(2, p, null, 0);
    g.live(300, stay(p));
    expect(p.hurts).toHaveLength(1);
    expect(p.hurts[0]![0]).toBe(6);
    expect(p.hurts[0]![1]).toBe('a panda');
  });
  it('everybody jumps when a small one sneezes', () => {
    const g = new Workshop(Y - 1, B.TURF), p = g.person(20.5, Y, 0.5), small = new Mob(g, 'panda', 4.5, Y, 0.5, true, 0.05), big = new Mob(g, 'panda', 7.5, Y, 0.5, false, 0.05);
    g.mobs.list.push(small, big);
    let up = 0;
    small.begin(18);
    g.live(18, () => { p.body.put(20.5, Y, 0.5); up = Math.max(up, big.body.y - Y); });
    expect(up).toBeGreaterThan(0.5);
    // and small ones do that by themselves
    for (let i = 0; i < 40000 && !small.strike; i++) { g.live(1); p.body.put(small.body.x + 20, Y, small.body.z); }
    expect(small.strike).toBeGreaterThan(0);
  });
  it('an ice bear minds nobody who leaves its cubs alone', () => {
    for (const cub of [false, true]) {
      const { g, p, m } = scene('polar_bear', 5);
      if (cub) g.mobs.add('polar_bear', 6.5, Y, 2.5, true);
      let up = 0;
      g.live(260, () => { stay(p)(); if (m.sits && m.foe) up++; });
      expect([cub, p.hurts.length > 0, up > 15]).toEqual([cub, cub, cub]);
      if (cub) expect(p.hurts[0]).toEqual([6, 'a polar bear']);
    }
  });
  it('and all of them mind it when somebody strikes one', () => {
    const { g, p, m } = scene('polar_bear', 3), other = g.mobs.add('polar_bear', 9.5, Y, 0.5);
    m.hurt(1, p, null, 0);
    g.live(3, stay(p));
    expect([m.foe, other.foe]).toEqual([p, p]);
    p.creative = true;
    g.live(3, stay(p));
    expect([m.foe, other.foe]).toEqual([null, null]);
  });
});

describe('goats', () => {
  it('charge at whoever stands around, and not at whoever walks', () => {
    const hits = [true, false].map((still) => count(6, () => {
      const { g, p, m } = scene('goat', 8);
      let k = 0;
      g.live(4400, (i) => { p.body.put(0.5, Y, still ? 0.5 : 0.5 + Math.sin(i / 20) * 3); if (!still) { p.body.pz = p.body.z - 0.15; } if (apart(p, m) > 14) m.body.put(8.5, Y, 0.5); k = Math.max(k, p.hurts.length); });
      if (k) expect(p.hurts[0]).toEqual([2, 'a goat']);
      return k > 0;
    }));
    expect(hits[0]).toBeGreaterThan(4);
    expect(hits[1]).toBe(0);
  });
  it('lose a horn when they hit something harder than themselves, and have only two', () => {
    const { g, m } = scene('goat', 8), p = g.people[0]!, was = [m.sheared, m.dye];
    for (let y = Y; y < Y + 3; y++) for (let z = -8; z < 9; z++) g.put(3, y, z, B.STONE);
    expect(was).toEqual([false, 0]);
    const horns: number[] = [], w = m.wit as unknown as { rush: object | null; wait: number };
    for (let i = 0; i < 4; i++) { m.body.put(8.5, Y, 0.5); m.yaw = -Math.PI / 2; m.foe = p; m.anger = 100; w.rush = { x: -1, z: 0, left: 40, gone: 0 }; g.live(60, stay(p)); horns.push(dropped(g, 'goat_horn')); }
    expect(horns).toEqual([1, 2, 2, 2]);
    expect([m.sheared, m.dye]).toEqual([true, 1]);
    expect(g.id(3, Y, 0)).toBe(B.STONE);
  });
  it('leap where nobody could walk, and land on their feet', () => {
    const { g, p, m } = scene('goat', 8);
    p.creative = true; p.body.put(60, Y, 60);
    g.person(40, Y, 0.5).creative = true;
    for (let k = 0; k < 9; k++) for (let x = -20; x < 40; x += 4) for (let y = 0; y < 3; y++) g.put(x + (k % 2), Y + y, k * 3 - 12, B.STONE);
    let high = 0;
    g.live(9000, () => { const b = m.body; if (b.onGround) { high = Math.max(high, b.y - Y); if (Math.hypot(b.x - 8, b.z) > 11) { m.halt(); b.put(8.5, Y, 0.5); } } });
    expect(high).toBeGreaterThan(2.5);
    expect(m.hp).toBe(m.full);
  });
  it('fall ten metres further than others, give milk, and like wheat', () => {
    const { g, p, m } = scene('goat', 2);
    p.creative = true;
    m.body.put(2.5, Y + 12, 0.5);
    g.live(60, stay(p));
    expect(m.hp).toBe(m.full);
    m.body.put(2.5, Y + 20, 0.5);
    g.live(60, stay(p));
    expect(m.hp).toBeLessThan(m.full);
    m.hp = m.full;
    expect(m.accepts(one('bucket'), p)).toBe('fill');
    expect(m.accepts(one('wheat'), p)).toBe('feed');
  });
});

describe('llamas', () => {
  it('spit at whoever strikes them, and are content with that', () => {
    const { g, p, m } = scene('llama', 5);
    m.hurt(1, p, null, 0);
    const shots = new Set<object>();
    g.live(200, () => { stay(p)(); for (const s of g.things.shots) shots.add(s); });
    expect(shots.size).toBe(1);
    expect(m.foe).toBe(null);
    expect(p.hurts).toEqual([[1, 'spittle']]);
  });
  it('trust whoever stays on their back, and carry a crate then', () => {
    const { g, p, m } = scene('llama', 1);
    expect(m.accepts(one('crate'), p)).toBe('mount');
    expect(m.offer(null, p)).toBe(true);
    let falls = 0;
    for (let i = 0; i < 20000 && m.owner === null; i++) { g.live(1); if (!m.rider && m.owner === null) { falls++; p.body.put(m.body.x + 1, Y, m.body.z); m.offer(null, p); } }
    expect(m.owner).toBe('dummy');
    expect(falls).toBeLessThan(20);
    m.rider = null;
    expect([m.gift[0] >= 1 && m.gift[0] <= 5, m.room]).toEqual([true, 3 * m.gift[0]]);
    expect(m.accepts(one('saddle'), p)).toBe('mount');
    expect(m.offer(one('crate'), p)).toBe(true);
    expect(m.packs).toEqual(Array(m.room).fill(null));
    m.packs![0] = one('aurorite', 3);
    p.sneaking = true;
    expect(m.accepts(null, p)).toBe('open');
    p.sneaking = false;
    const again = g.mobs.wake(JSON.parse(JSON.stringify(m.save())))!;
    expect([again.packs![0], again.packs!.length, again.gift]).toEqual([one('aurorite', 3), m.room, m.gift]);
    expect(m.offer(one('shears'), p)).toBe(true);
    expect([m.packs, dropped(g, 'crate'), dropped(g, 'aurorite')]).toEqual([null, 1, 3]);
    again.hurt(99, p, null, 0);
    expect([dropped(g, 'crate'), dropped(g, 'aurorite')]).toEqual([2, 6]);
  });
  it('wear any carpet, and give the old one back', () => {
    const { g, p, m } = scene('llama', 1);
    expect(m.accepts(one('carpet_teal'), p)).toBe('mount');
    m.befriend(p);
    expect(m.offer(one('carpet_teal'), p)).toBe(true);
    const teal = B.DYES.findIndex((d) => d[0] === 'teal');
    expect([m.dye, m.motion(1, 0).dye]).toEqual([teal + 1, teal]);
    expect(m.accepts(one('carpet_teal'), p)).toBe(null);
    expect(m.offer(one('carpet_white'), p)).toBe(true);
    expect([m.dye, dropped(g, 'carpet_teal')]).toEqual([1, 1]);
    expect(m.offer(one('shears'), p)).toBe(true);
    expect([m.dye, dropped(g, 'carpet_white'), m.motion(1, 0).dye]).toEqual([0, 1, -1]);
  });
  it('walk in single file behind the one that is led', () => {
    const { g, p, m } = scene('llama', 3), more = [1, 2, 3, 4].map((i) => g.mobs.add('llama', 3.5 + i * 2, Y, 0.5 + (i % 2)));
    for (const q of [m, ...more]) q.befriend(p);
    p.holding = 'rope';
    expect(g.tethers.use(p, m, 'rope')).not.toBe(null);
    p.holding = null;
    g.live(80);
    for (let i = 0; i < 700; i++) { p.body.x = 0.5 - i * 0.07; p.body.px = p.body.x + 0.07; p.body.onGround = true; g.live(1); }
    expect(p.body.x).toBeLessThan(-45);
    for (const q of [m, ...more]) expect(apart(p, q)).toBeLessThan(26);
    const far = [m, ...more].map((q) => apart(p, q)).sort((a, b) => a - b);
    for (let i = 1; i < far.length; i++) expect(far[i]! - far[i - 1]!).toBeLessThan(7);
    expect(far.at(-1)! - far[0]!).toBeGreaterThan(4); // one behind the other, not all at once
    // whoever is let go no longer leads anybody
    g.tethers.release(g.tethers.of(m)!, p);
    p.body.put(-120, Y, 60);
    g.live(200);
    for (const q of more) expect((q.wit as unknown as { ahead: Mob | null }).ahead).toBe(null);
  });
  it('go along on a rope, walkers, hoppers and fliers alike, and stay where they are tied up', () => {
    for (const kind of ['lilt', 'parrot', 'panda', 'frog', 'camel', 'hollow_brock', 'porter', 'pixie', 'bat', 'mossback'] as const) for (const young of [false, true]) {
      const g = new Workshop(10, B.TURF), p = g.person(0.5, 11, 0.5), m = g.mobs.add(kind, 4.5, 11, 0.5, young), what = `${young ? 'young ' : ''}${kind}`;
      p.hurt = () => false;
      expect(g.tethers.use(p, m, 'rope'), what).toBe('lead');
      for (let i = 0; i < 400; i++) { p.body.px = p.body.x; p.body.x += 0.1; p.body.onGround = true; g.live(1); }
      expect([g.tethers.of(m) !== null, apart(p, m) < 9], what).toEqual([true, true]);
      const post = new Post(Math.floor(p.body.x) + 1, 11, 0);
      g.put(post.x, post.y, post.z, B.FENCE);
      expect(g.tethers.use(p, post, null), what).toBe('tie');
      p.body.put(p.body.x + 50, 11, 0.5);
      g.live(500);
      expect([g.tethers.of(m) !== null, Math.hypot(m.body.x - post.x, m.body.y - post.y, m.body.z - post.z) < 9], what).toEqual([true, true]);
    }
  });
  it('do not like wolves, and wolves do not like that', () => {
    const { g, p, m } = scene('llama', 4), wolf = g.mobs.add('wolf', 9.5, Y, 0.5);
    p.body.put(40, Y, 40); p.creative = true;
    for (let i = 0; i < 400 && wolf.hp === wolf.full; i++) g.live(1);
    expect(wolf.hp).toBeLessThan(wolf.full);
    expect(m.hp).toBe(m.full);
  });
});

describe('donkeys, mules and what else can be ridden', () => {
  it('a donkey carries fifteen things and a rider', () => {
    const { p, m } = scene('donkey', 1);
    m.befriend(p);
    expect(m.offer(one('crate'), p)).toBe(true);
    expect(m.packs).toHaveLength(15);
    expect(m.offer(one('saddle'), p)).toBe(true);
    expect(m.offer(null, p)).toBe(true);
    expect([m.rider, m.guided]).toEqual([p, true]);
  });
  it('a horse and a donkey have a mule, and mules have nobody', () => {
    const { g, p, m } = scene('horse', 2), q = g.mobs.add('donkey', 4.5, Y, 0.5);
    for (const a of [m, q]) { a.befriend(p); expect(a.offer(one('apple'), p) && a.love > 0).toBe(true); }
    for (let i = 0; i < 400 && g.mobs.list.length < 3; i++) g.live(1, stay(p));
    const kid = g.mobs.list[2]!;
    expect([kid?.kind, kid?.grow! > 0, kid?.owner]).toEqual(['mule', true, 'dummy']);
    kid.grow = 0;
    expect(kid.accepts(one('apple'), p)).not.toBe('feed');
  });
  it('a camel lies down now and then, and gets up when its rider wants to leave', () => {
    const { g, p, m } = scene('camel', 2, 0, B.SAND);
    let down = 0;
    g.live(4000, () => { stay(p)(); if (m.sits) down++; });
    expect(down).toBeGreaterThan(400);
    expect(down).toBeLessThan(3500);
    m.saddled = true; m.sits = true;
    p.body.put(m.body.x + 1, Y, m.body.z);
    expect(m.offer(null, p)).toBe(true);
    p.steer = { forward: 0, strafe: 0, yaw: 0 };
    g.live(40);
    expect(m.sits).toBe(true);
    p.steer = { forward: 1, strafe: 0, yaw: 0 };
    const z = m.body.z;
    g.live(60);
    expect(m.sits).toBe(false);
    expect(Math.abs(m.body.z - z)).toBeGreaterThan(6);
  });
  it('and covers a dozen metres in one bound, but not twice in a row', () => {
    const { g, p, m } = scene('camel', 2, 0, B.SAND);
    m.saddled = true;
    p.body.put(3.5, Y, 0.5);
    m.offer(null, p);
    p.steer = { forward: 0, strafe: 0, yaw: Math.PI };
    m.yaw = 0;
    g.live(20);
    const leap = () => { const { x, z } = m.body; p.steer = { forward: 0, strafe: 0, yaw: Math.PI, leap: 1 }; g.live(1); p.steer = { forward: 0, strafe: 0, yaw: Math.PI }; g.live(1); const v = m.strike; g.live(28); return [Math.hypot(m.body.x - x, m.body.z - z), v] as const; };
    const [far, v] = leap(), [again] = leap();
    expect(far).toBeGreaterThan(7);
    expect(far).toBeLessThan(15);
    expect(v).toBeGreaterThan(0);
    expect(again).toBeLessThan(3);
    g.live(40);
    expect(leap()[0]).toBeGreaterThan(7);
  });
  it('a camel climbs steps no horse could', () => {
    for (const [kind, over] of [['camel', true], ['bone_horse', false]] as const) {
      const { g, p, m } = scene(kind, 2);
      for (let z = 5; z < 30; z++) for (let x = -3; x < 9; x++) { g.put(x, Y, z, B.STONE); g.put(x, Y + 1, z, B.SLABS[0]!); }
      m.saddled = true;
      p.body.put(3.5, Y, 0.5);
      m.offer(null, p);
      p.steer = { forward: 1, strafe: 0, yaw: Math.PI };
      g.live(100);
      expect([kind, m.body.y > Y + 1.3]).toEqual([kind, over]);
    }
  });
  it('horses of bones need nobody to trust, only a saddle, and no air', () => {
    const { g, p, m } = scene('bone_horse', 1);
    expect(m.accepts(null, p)).toBe(null);
    expect(m.offer(one('saddle'), p)).toBe(true);
    expect(m.offer(null, p)).toBe(true);
    expect(m.guided).toBe(true);
    for (let x = -3; x < 6; x++) for (let z = -3; z < 6; z++) for (let y = Y; y < Y + 6; y++) g.put(x, y, z, B.WATER);
    m.rider = null;
    g.live(200);
    expect([m.hp, m.body.y < Y + 0.5]).toEqual([m.full, true]);
  });
  it('a lone one in the dark is a trap', () => {
    const { g, p, m } = scene('bone_horse', 14);
    g.clock = 18000;
    lure(m);
    g.live(60, stay(p));
    expect(g.mobs.list.filter((q) => q.kind === 'bone_horse' || q.kind === 'skeleton')).toHaveLength(1);
    m.body.put(8.5, Y, 0.5);
    g.live(12, stay(p));
    const horses = g.mobs.list.filter((q) => q.kind === 'bone_horse'), riders = g.mobs.list.filter((q) => q.kind === 'skeleton');
    expect([horses.length, riders.length]).toEqual([4, 4]);
    for (const r of riders) { expect(r.on?.kind).toBe('bone_horse'); expect(r.foe).toBe(p); }
    g.live(200, stay(p));
    expect(p.hurts.length).toBeGreaterThan(0);
    expect(new Set(p.hurts.map(([, by]) => by))).toEqual(new Set(['an arrow']));
    const last = horses.find((h) => h.bears && !h.dead)!;
    last.bears!.hurtTime = 0;
    last.bears!.hurt(99, p, null, 0);
    g.live(5, stay(p));
    expect([last.bears, last.dead]).toEqual([null, false]);
  });
  it('the dead ride as well, one on a hen', () => {
    const { g, p } = scene('grave_horse', 20), mount = g.mobs.list[0]!, rider = g.mobs.add('zombie', 20.5, Y, 0.5), hen = g.mobs.add('hen', 14.5, Y, 3.5), small = g.mobs.add('zombie', 14.5, Y, 3.5, true);
    g.clock = 18000;
    rider.climb(mount); small.climb(hen);
    for (const z of [rider, small]) z.wit!.stays = true;
    g.live(500, stay(p));
    expect([rider.on === mount, small.on === hen]).toEqual([true, true]);
    expect(apart(p, mount)).toBeLessThan(2.2);
    expect(apart(p, hen)).toBeLessThan(1.6);
    expect(p.hurts.length).toBeGreaterThan(10);
  });
  it('a rider reaches over the side of whatever carries it', () => {
    for (const up of [false, true]) {
      const { g, p, m } = scene('grave_horse', 0), rider = g.mobs.add('zombie', 0.5, Y, 0.5), far = (m.body.w + 0.6) / 2 + 0.9, wit = rider.wit as unknown as { bite: (foe: Dummy, n: number) => boolean };
      if (up) rider.climb(m);
      p.body.put(0.5 + far, Y, 0.5);
      expect([up, wit.bite(p, 3)]).toEqual([up, up]);
    }
  });
  it('they get close enough to strike, from wherever they come', () => {
    for (const [kind, on, young, coat] of [['zombie', 'grave_horse', false, 0], ['mummy', 'grave_camel', false, 0], ['zombie', 'hen', true, 0], ['brock', 'ember_heron', false, 1]] as const) {
      const gaps = [[14.5, 3.5], [-9.5, -12.5], [0.5, 16.5], [-15.5, 0.5]].map(([x, z]) => {
        const k = kind === 'brock' ? 0.7 : 1, g = new Workshop(Y - 1), p = g.person(0.5, Y, 0.5), mount = g.mobs.add(on, x! * k, Y, z! * k), rider = g.mobs.add(kind, x! * k, Y, z! * k, young, coat); // brocks do not see that far
        let gap = Infinity;
        g.clock = 18000;
        rider.climb(mount);
        mount.wit && (mount.wit.stays = true); rider.wit!.stays = true;
        g.live(360, (i) => { stay(p)(); if (i > 240) gap = Math.min(gap, apart(p, mount) - (mount.body.w + 0.6) / 2); });
        expect([on, x, rider.on === mount, p.hurts.length > 2]).toEqual([on, x, true, true]);
        expect(new Set(p.hurts.map(([, by]) => by))).toEqual(new Set([called(kind)]));
        return gap;
      });
      expect(Math.max(...gaps), on).toBeLessThan(0.75); // each time as close as an arm is long
      if (on !== 'hen') expect(Math.min(...gaps), on).toBeLessThan(0.3); // and now and then right up to them
    }
  });
});

describe('beasts with armour', () => {
  it('an armadillo rolls up for the dead and for people in a hurry', () => {
    for (const [who, up] of [['zombie', true], ['sprint', true], ['walk', false], ['sneak', false]] as const) {
      const { g, p, m } = scene('armadillo', 4);
      if (who === 'zombie') { p.body.put(60, Y, 0.5); g.person(30, Y, 0.5).creative = true; g.mobs.add('zombie', 8.5, Y, 0.5).wit!.stays = true; }
      if (who === 'sprint') p.sprinting = true;
      if (who === 'sneak') { p.sneaking = true; p.sprinting = true; }
      g.live(30, who === 'zombie' ? undefined : stay(p));
      expect([who, m.sits]).toEqual([who, up]);
      const hp = m.hp;
      if (up) { m.hurtTime = 0; m.hurt(7, p, null, 0); expect(hp - m.hp).toBe(3); }
      g.mobs.list.length = 1; p.sprinting = false; p.sneaking = true; m.halt();
      g.live(140);
      expect(m.sits).toBe(false);
    }
  });
  it('and leaves a plate behind every few minutes', () => {
    const { g, p, m } = scene('armadillo', 4);
    g.live(26000, () => { p.body.put(m.body.x + 30, Y, m.body.z); for (const d of g.things.drops) d.age = 0; }); // too far away to pick them up
    expect(dropped(g, 'plate')).toBeGreaterThanOrEqual(2);
    expect(dropped(g, 'plate')).toBeLessThanOrEqual(5);
    expect(m.dead).toBe(false);
  });
  it('a wolf in armour feels nothing until that is worn out', () => {
    const { g, p, m } = scene('wolf', 2);
    m.befriend(p);
    expect(m.accepts(one('wolf_coat'), p)).toBe('saddle');
    m.offer(one('wolf_coat'), p);
    expect(m.saddled).toBe(true);
    const foe = g.mobs.add('zombie', 30.5, Y, 0.5), blow = (n: number) => { m.hurtTime = 0; m.hurt(n, foe, null, 0); };
    for (let i = 0; i < 6; i++) blow(10);
    expect([m.hp, m.saddled]).toEqual([m.full, true]);
    expect(m.offer(one('plate'), p)).toBe(true);
    blow(10);
    expect([m.hp, m.saddled]).toEqual([m.full, true]);
    const again = g.mobs.wake(JSON.parse(JSON.stringify(m.save())))!;
    expect([again.saddled, again.mail]).toEqual([true, m.mail]);
    blow(10);
    expect([m.hp < m.full, m.saddled]).toEqual([true, false]);
    expect(dropped(g, 'wolf_coat')).toBe(0);
    m.hurt(1, null, null, 0, { kind: 'fire' });
    expect(again.offer(one('shears'), p)).toBe(true);
    expect([again.saddled, dropped(g, 'wolf_coat')]).toEqual([false, 1]);
  });
});

describe('those that follow their nose or their ears', () => {
  it('a mossback digs things out and leaves the ground as it was', () => {
    const { g, p, m } = scene('mossback', 4);
    p.sneaking = true;
    let sniffs = 0, digs = 0;
    const before = g.cells.size;
    g.live(26000, () => { p.body.put(m.body.x + 6, Y, m.body.z); if (m.begs) sniffs++; if (m.graze > 0.8) digs++; for (const d of g.things.drops) d.age = 0; });
    expect(sniffs).toBeGreaterThan(70);
    expect(digs).toBeGreaterThan(80);
    expect(g.things.drops.length).toBeGreaterThan(1);
    for (const d of g.things.drops) expect([d.s.key, ITEMS.has(d.s.key)]).toEqual([d.s.key, true]);
    expect(g.cells.size).toBe(before);
  });
  it('a parrot is won over with seeds, sits on a shoulder and gets off again', () => {
    const { g, p, m } = scene('parrot', 1), n = until(g, p, m, 'seeds', () => m.owner !== null, 200);
    expect(m.owner).toBe('dummy');
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < 6000 && !m.borne; i++) { stay(p)(); p.body.onGround = true; g.live(1); }
    expect(m.borne).toBe(p);
    for (let i = 0; i < 100; i++) { p.body.x += 0.2; g.live(1); }
    expect([m.borne, apart(p, m) < 0.6, Math.abs(m.body.y - (p.body.y + 1.4)) < 0.2]).toEqual([p, true, true]);
    const other = g.mobs.add('parrot', p.body.x + 1, Y, 0.5);
    other.befriend(p);
    other.sits = false;
    g.live(900, () => { p.body.onGround = true; });
    expect([other.borne, m.borne]).toEqual([null, p]); // there is room for one
    p.sneaking = true;
    g.live(2);
    expect([m.borne, m.laden]).toEqual([null, false]);
  });
  it('dances when there is music, and only then', () => {
    const { g, p, m } = scene('parrot', 3);
    m.befriend(p); m.sits = true;
    g.live(60, stay(p));
    expect(m.begs).toBe(false);
    g.hark(4, Y, 4);
    g.live(20, stay(p));
    expect(m.begs).toBe(true);
    g.live(80, stay(p));
    expect(m.begs).toBe(false);
  });
  it('flies up into trees and comes down again', () => {
    const { g, p, m } = scene('parrot', 6);
    p.creative = true;
    for (let k = -3; k < 4; k++) for (let i = -2; i < 3; i++) { for (let y = 0; y < 5; y++) g.put(k * 9, Y + y, i * 9 + 4, B.OAK_LOG); for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) g.put(k * 9 + x, Y + 5, i * 9 + 4 + z, B.OAK_LEAVES); }
    let high = 0, sat = 0;
    g.live(9000, () => { p.body.put(-6, Y, 0.5); if (m.body.onGround) { sat++; if (m.body.y > Y + 4) high++; } });
    expect(sat).toBeGreaterThan(3000);
    expect(high).toBeGreaterThan(1500);
    expect([m.hp, Math.hypot(m.body.x, m.body.z) < 120]).toEqual([m.full, true]);
  });
  it('says what others say', () => {
    const { g, p, m } = scene('parrot', 6);
    p.creative = true;
    m.befriend(p); m.sits = true;
    g.mobs.add('zombie', 14.5, Y, 0.5).wit!.stays = true;
    g.heard.length = 0;
    const own = () => g.heard.filter((h) => h === 'voice zombie').length;
    g.live(6000, stay(p));
    expect(own()).toBeGreaterThan(0);
  });
  it('a bat hangs under the ceiling until somebody comes', () => {
    const g = new Workshop(Y - 1), p = g.person(20.5, Y, 0.5);
    for (let x = -28; x < 29; x++) for (let z = -28; z < 29; z++) g.put(x, Y + 5, z, B.STONE);
    const m = g.mobs.add('bat', 0.5, Y + 2, 0.5);
    let hung = 0, flew = 0;
    g.live(4000, () => { p.body.put(20.5, Y, 0.5); if (m.sits) { hung++; expect(m.body.y + m.body.h).toBeCloseTo(Y + 5, 1); } else flew++; });
    expect(hung).toBeGreaterThan(1000);
    expect(flew).toBeGreaterThan(10);
    for (let i = 0; i < 4000 && !m.sits; i++) g.live(1);
    p.body.put(m.body.x, Y, m.body.z);
    g.live(20);
    expect(m.sits).toBe(false);
  });
});

describe('meadow and marsh', () => {
  it('a sporebrow gives its mushrooms and is a shagbrow after that', () => {
    const { g, p, m } = scene('sporebrow', 1);
    expect(m.accepts(one('bowl'), p)).toBe('fill');
    expect(m.accepts(one('bucket'), p)).toBe('fill');
    expect(m.offer(one('shears'), p)).toBe(true);
    g.live(2);
    expect(g.mobs.list.map((q) => q.kind)).toEqual(['shagbrow']);
    expect(dropped(g, 'mushroom')).toBe(5);
    expect(p.paid).toEqual(['wear']);
  });
  it('a frog gets about in leaps', () => {
    const { g, p, m } = scene('frog', 4);
    let air = 0, leaps = 0, was = true, far = 0;
    g.live(3000, () => { stay(p)(); if (!m.body.onGround) air++; if (was && !m.body.onGround) leaps++; was = m.body.onGround; far = Math.max(far, Math.hypot(m.body.x - 4.5, m.body.z - 0.5)); });
    expect(leaps).toBeGreaterThan(10);
    expect(air / leaps).toBeGreaterThan(5);
    expect(far).toBeGreaterThan(3);
    expect(m.hp).toBe(m.full);
  });
  it('and catches small slimes with its tongue', () => {
    for (const [kind, leaves] of [['slime', 'resin'], ['magma_slime', 'glowcrystal']] as const) {
      const { g, p, m } = scene('frog', 4), prey = g.mobs.add(kind, 9.5, Y, 0.5, false, 0);
      g.clock = 18000; // the sun would be faster
      p.creative = true; prey.wit!.stays = true;
      for (let i = 0; i < 1200 && !prey.dead; i++) { if (prey.near(m.body) > 9) prey.body.put(m.body.x + 5, Y, m.body.z); g.live(1); }
      expect([kind, prey.dead]).toEqual([kind, true]);
      g.live(2);
      if (kind === 'magma_slime') expect(dropped(g, leaves)).toBe(1);
      const big = g.mobs.add(kind, m.body.x + 4, Y, 0.5, false, 2);
      big.wit!.stays = true;
      g.live(100);
      expect(big.hp).toBe(big.full);
    }
  });
  it('a frog keeps its feet out of magma and off cacti', () => {
    const { g, p, m } = scene('frog', 0);
    p.creative = true; p.body.put(-40, Y, 0);
    (g.mobs.comers as { tick: unknown }).tick = () => {}; // no herons that push it about
    for (let x = -30; x < 31; x++) for (let z = -30; z < 31; z++) if (Math.hypot(x, z) > 5 && (x + z) % 3) g.put(x, Y - 1, z, B.MAGMA);
    g.live(3000);
    expect([m.dead, m.hp]).toEqual([false, m.full]);
  });
  it('turtles live in the water, and bury their eggs in the sand', () => {
    const g = new Workshop(Y - 1, B.SAND), p = g.person(40.5, Y, 0.5);
    for (let x = -14; x < 9; x++) for (let z = -12; z < 13; z++) { for (let y = Y - 5; y < Y; y++) g.put(x, y, z, y === Y - 5 ? B.SAND : B.WATER); }
    const a = g.mobs.add('turtle', 0.5, Y - 3, 0.5), b = g.mobs.add('turtle', 3.5, Y - 3, 0.5);
    let wet = 0;
    g.live(500, () => { p.body.put(40.5, Y, 0.5); if (a.body.wet > 0.3) wet++; });
    expect(wet).toBeGreaterThan(400);
    a.love = b.love = 600; b.body.put(a.body.x + 1, a.body.y, a.body.z);
    for (let i = 0; i < 300 && !a.rest; i++) g.live(1);
    expect([a.rest > 0, g.mobs.list.length]).toEqual([true, 2]);
    type T = { nest: { x: number; y: number; z: number; n: number; left: number } | null };
    const mum = () => [a, b].find((q) => (q.wit as unknown as T).nest);
    for (let i = 0; i < 9000 && !mum(); i++) { p.body.put(40.5, Y, 0.5); g.live(1); }
    const m = mum()!, { nest } = m.wit as unknown as T;
    expect(nest).toBeTruthy();
    expect([g.id(Math.floor(nest!.x), Math.floor(nest!.y) - 1, Math.floor(nest!.z)), g.id(Math.floor(nest!.x), Math.floor(nest!.y + 0.2), Math.floor(nest!.z))]).toEqual([B.SAND, 0]);
    const again = g.mobs.wake(JSON.parse(JSON.stringify(m.save())))!;
    expect((again.wit as unknown as T).nest?.n).toBe(nest!.n);
    again.lost = true;
    nest!.left = 5;
    g.live(10);
    const small = g.mobs.list.filter((q) => q.grow);
    expect(small).toHaveLength(nest!.n);
    expect(small.every((q) => q.kind === 'turtle')).toBe(true);
    // the way to the water is theirs to find
    g.live(1500, () => p.body.put(40.5, Y, 0.5));
    expect(count(small.length, (i) => small[i]!.body.wet > 0.05)).toBeGreaterThan(small.length * 0.6);
    small[0]!.grow = 1;
    g.live(3);
    expect(dropped(g, 'scute')).toBe(1);
  });
});

describe('where they all come from', () => {
  it('every one of them is at home somewhere, on ground it can stand on', () => {
    const homes = new Set(Object.values(FAUNA).flatMap((w) => w!.map(([k]) => k)));
    expect([...LATEST].filter((k) => !homes.has(k))).toEqual([]);
    for (const k of LATEST) { expect([k, HERDS[k]]).not.toEqual([k, undefined]); expect(SPECIES[k].hostile).toBe(false); }
    expect(HOMELY.camel!.has(B.SAND) && HOMELY.turtle!.has(B.SAND)).toBe(true);
    expect(FAUNA[Biome.Dunes]!.map(([k]) => k)).toEqual(['camel', 'armadillo']);
  });
  it('they are there in a new land', () => {
    const rare = new Map<number, number>([[Biome.Marsh, 200], [Biome.Broadleaf, 130], [Biome.Maple, 170], [Biome.Taiga, 170]]); // where the rarest live
    const terrain = new Terrain(3), land = new Land(3), w = new Workshop(10, B.STONE, land), c = newColumn(), chance = w.rng.chance.bind(w.rng), some = new Map<number, number>(), met = new Map<MobKey, number>();
    w.rng.chance = (p) => p === 0.26 || chance(p); // there is a herd in each of them
    for (let k = 0; k < 160000; k++) { // so many pieces of every kind of country
      const cx = ((k * 37) % 401) - 200, cz = (Math.floor(k / 401) * 7) % 401 - 200, { biome } = terrain.sample(cx * 32 + 16, cz * 32 + 16, c), n = some.get(biome) ?? 0;
      if (n >= (rare.get(biome) ?? 70) || !FAUNA[biome]) continue;
      some.set(biome, n + 1);
      w.mobs.arrive(FLUFF(cx, cz));
    }
    for (const m of w.mobs.list) met.set(m.kind, (met.get(m.kind) ?? 0) + 1);
    expect([...some.values()].every((n) => n >= 70)).toBe(true);
    expect([...LATEST].filter((k) => k !== 'cat' && !met.has(k))).toEqual([]); // most cats live with people, and are counted there
  }, 60000);
  it('bats are there even in peaceful caves, zombies are not', () => {
    const g = new Workshop(Y - 1), p = g.person(0.5, Y, 0.5);
    g.world.lightAt = () => ({ sky: 0, block: 0 }) as never;
    for (let x = -50; x < 51; x++) for (let z = -50; z < 51; z++) g.put(x, Y + 6, z, B.STONE);
    (g as unknown as { peaceful: boolean }).peaceful = true;
    g.live(1500, stay(p));
    const kinds = new Set(g.mobs.list.map((m) => m.kind));
    expect([...kinds]).toEqual(['bat']);
    expect(g.mobs.list.length).toBeLessThan(9);
  });
  it('what they carry with them survives being put away', () => {
    const g = new Workshop(Y - 1, B.TURF), key = chunkKey(0, 0);
    g.person(5, Y, 5);
    for (const k of LATEST) { const m = g.mobs.add(k, 8.5, Y, 8.5), s = JSON.parse(JSON.stringify(m.save())), q = g.mobs.wake(s)!; expect([k, q.kind, q.coat, q.seed]).toEqual([k, k, m.coat, m.seed]); }
    const n = g.mobs.list.length;
    g.mobs.leave(FLUFF(0, 0));
    expect(g.mobs.list.length).toBe(0);
    g.mobs.arrive(FLUFF(0, 0));
    expect(g.mobs.list.length).toBeGreaterThanOrEqual(n);
    expect(key).toBe(chunkKey(0, 0));
  });
});
