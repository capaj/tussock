import { describe, expect, it } from 'vitest';
import type { Mob, MobKey, Mobs } from '../src/entity/mobs.ts';
import { COCK } from '../src/entity/yard.ts';
import { ROOMY } from '../src/game/hives.ts';
import { pos } from '../src/game/places.ts';
import * as B from '../src/world/blocks.ts';
import { cidx } from '../src/world/gen/generate.ts';
import { Land, Workshop } from './workshop.ts';

const Y = 11, s = (key: string, n = 1) => ({ key, n });
const scene = (kind: MobKey, x = 2) => { const w = new Workshop(10, B.TURF), p = w.person(0.5, Y, 0.5); return { w, p, m: w.mobs.add(kind, x + 0.5, Y, 0.5) }; };
const eggs = (w: Workshop) => w.things.drops.filter((d) => d.s.key === 'egg').length;

describe('hens', () => {
  it('lay eggs, which neither cocks nor chicks do', () => {
    const { w, m } = scene('hen'), cock = w.mobs.add('hen', 5.5, Y, 0.5), chick = w.mobs.add('hen', 8.5, Y, 0.5, true);
    m.coat = chick.coat = 0; cock.coat = COCK;
    m.egg = cock.egg = chick.egg = 5;
    w.live(30);
    expect(eggs(w)).toBe(1);
    expect(m.egg).toBeGreaterThan(5900);
    expect(w.heard).toContain('lay');
  });
  it('flutter down from any height without harm', () => {
    const { w, m } = scene('hen');
    let wings = 0, fastest = 0;
    m.body.put(2.5, Y + 30, 0.5);
    w.live(600, () => { wings = Math.max(wings, m.swell); fastest = Math.min(fastest, m.body.vy); });
    expect([m.body.onGround, m.hp]).toEqual([true, m.full]);
    expect(wings).toBeGreaterThan(0.9);
    expect(fastest).toBeGreaterThan(-0.25);
  });
  it('have a chick when two of them were given seeds', () => {
    const { w, p, m } = scene('hen'), n = w.mobs.add('hen', 4.5, Y, 1.5);
    expect(m.offer(s('wheat'), p)).toBe(false);
    expect([m.offer(s('seeds'), p), n.offer(s('seeds'), p)]).toEqual([true, true]);
    w.live(400);
    const young = w.mobs.list.filter((q) => q.grow > 0);
    expect(young.map((q) => q.kind)).toEqual(['hen']);
    expect(young[0]!.body.h).toBeLessThan(m.body.h * 0.7);
  });
  it('are hunted by foxes', () => {
    let near = 99;
    for (let i = 0; i < 6 && near > 1.5; i++) { // a fox may stroll off before it notices the hen
      const { w, m } = scene('hen'), fox = w.mobs.add('cindertail', 9.5, Y, 0.5);
      w.people[0]!.body.put(-40, Y, 0.5);
      until(w, () => { near = Math.min(near, Math.hypot(fox.body.x - m.body.x, fox.body.z - m.body.z)); return near < 1.5; }, 900);
    }
    expect(near).toBeLessThan(1.5);
  });
  it('leave meat, and feathers now and then', () => {
    const w = new Workshop(10, B.TURF), p = w.person(0.5, Y, 0.5);
    for (let i = 0; i < 40; i++) w.mobs.add('hen', 2.5 + i * 3, Y, 0.5).hurt(99, p, [0, 0], 0);
    const sum = (key: string) => w.things.drops.filter((d) => d.s.key === key).reduce((n, d) => n + d.s.n, 0);
    expect(sum('raw_poultry')).toBe(40);
    expect(sum('feather')).toBeGreaterThan(20);
  });
  it('hatch from one egg in eight', () => {
    const w = new Workshop(10, B.TURF), p = w.person(0.5, Y, 0.5);
    for (let i = 0; i < 1200; i++) w.things.shoot({ kind: 'flask', item: 'egg', x: (i % 40) * 2, y: Y + 1, z: 9 + Math.floor(i / 40) * 2, vx: 0, vy: -0.3, vz: 0, by: p, damage: 0, keep: false });
    w.run(20);
    expect(w.things.shots.length).toBe(0);
    expect(w.mobs.list.every((m) => m.kind === 'hen' && m.grow > 0)).toBe(true);
    expect(w.mobs.list.length).toBeGreaterThan(105);
    expect(w.mobs.list.length).toBeLessThan(230);
  });
  it('keep their colour and their next egg when the world is put away', () => {
    const { w, m } = scene('hen'), again = new Workshop();
    m.coat = 2; m.egg = 777;
    again.mobs.restore(JSON.parse(JSON.stringify(w.mobs.save())) as ReturnType<Mobs['save']>);
    again.mobs.arrive({ cx: 0, cz: 0 } as Parameters<Mobs['arrive']>[0]);
    expect(again.mobs.list.map((q) => [q.kind, q.coat, q.egg])).toEqual([['hen', 2, 777]]);
  });
});

/** A garden: flowers, a hive that faces them, and somebody at some distance. */
const garden = () => {
  const w = new Workshop(10, B.TURF), p = w.person(-14.5, Y, 0.5), beds = [[5, 0], [6, 1], [5, 2], [7, -1], [4, -2]] as const, k = pos(0, Y, 0);
  for (const [x, z] of beds) w.put(x, Y, z, B.FLOWER, 1);
  w.put(0, Y, 0, B.HIVE, 1);
  w.flock.meadow.near = (x, _y, z, r) => beds.filter(([a, b]) => (w.get(a, Y, b) & 255) === B.FLOWER && Math.hypot(a + 0.5 - x, b + 0.5 - z) < r).map(([a, b]) => [a, Y, b] as const);
  const lodge = (n: number) => { const l = w.sim.hives.all.get(k)!; for (let i = 0; i < n; i++) { const m = w.mobs.add('bee', 0.5, Y + 1, 0.5); w.mobs.list.pop(); l.push({ bee: m.save(), left: 10, laden: false }); } };
  return { w, p, k, lodge, honey: () => B.honeyIn(w.get(0, Y, 0)), bees: () => w.mobs.list.filter((m) => m.kind === 'bee' && !m.dead) };
};
const until = (w: Workshop, done: () => boolean, most: number) => { let n = 0; while (!done() && n < most) { w.live(1); n++; } return n; };

describe('honeybees', () => {
  it('gather at the flowers, carry it home and make honey of it', () => {
    const { w, k, honey } = garden(), m = w.mobs.add('bee', 3.5, Y + 1, 0.5);
    let sat = 0;
    until(w, () => { if (m.graze > 0.9) sat++; return m.laden; }, 4000);
    expect(m.laden).toBe(true);
    expect(sat).toBeGreaterThan(250);
    expect(until(w, () => m.lost, 3000)).toBeLessThan(3000);
    expect(w.mobs.list).toHaveLength(0);
    expect(w.sim.hives.all.get(k)!.map((l) => l.laden)).toEqual([true]);
    expect(honey()).toBe(0);
    until(w, () => honey() > 0, 3000);
    expect(honey()).toBe(1);
    expect(w.mobs.list.map((q) => [q.kind, q.laden, q.mind!.home])).toEqual([['bee', false, k]]);
  });
  it('stay in at night and as long as nobody can get through the door', () => {
    const { w, k, lodge, bees } = garden(), l = w.sim.hives.all.get(k)!;
    lodge(ROOMY);
    w.dim = 11;
    w.live(200);
    expect([l.length, bees().length]).toEqual([3, 0]);
    w.dim = 0;
    w.put(1, Y, 0, B.STONE);
    w.live(200);
    expect(l.length).toBe(3);
    w.world.set(1, Y, 0, 0);
    w.live(200);
    expect(bees().length).toBeGreaterThan(0);
    w.dim = 11;
    until(w, () => bees().length === 0, 2500);
    expect([l.length, bees().length]).toEqual([3, 0]);
  });
  it('stay in while it rains, and come home when it begins', () => {
    const { w, k, lodge, bees } = garden(), l = w.sim.hives.all.get(k)!;
    w.weather.set('rain', true);
    lodge(ROOMY);
    w.live(200);
    expect([l.length, bees().length]).toEqual([3, 0]);
    w.weather.set('clear', true);
    w.live(200);
    expect(bees().length).toBeGreaterThan(0);
    w.weather.set('rain', true);
    until(w, () => bees().length === 0, 2500);
    expect([l.length, bees().length]).toEqual([3, 0]);
  });
  it('sting whoever takes the honey, once, and do not live long after that', () => {
    const { w, p, lodge, bees } = garden();
    lodge(3);
    p.body.put(2.5, Y, 1.5);
    w.world.set(0, Y, 0, B.withHoney(w.get(0, Y, 0), B.BRIM));
    w.world.set(0, Y, 0, B.withHoney(w.get(0, Y, 0), 0));
    w.live(2);
    expect(bees().map((m) => m.foe)).toEqual([p, p, p]);
    until(w, () => bees().every((m) => m.mind!.stung > 0), 400);
    expect(p.hurts.map((h) => h[1])).toEqual(['a bee', 'a bee', 'a bee']);
    expect(p.doses.map((d) => d[0])).toEqual(['venom', 'venom', 'venom']);
    w.live(1250);
    expect(bees()).toHaveLength(0);
  });
  it('take no notice of it in the smoke of a campfire', () => {
    const { w, p, k, lodge } = garden(), l = w.sim.hives.all.get(k)!;
    p.body.put(2.5, Y, 1.5);
    w.world.set(0, Y, 0, 0);
    w.put(0, Y, 0, B.CAMPFIRE);
    w.put(0, Y + 3, 0, B.HIVE, 1 | (B.BRIM << 2));
    const high = pos(0, Y + 3, 0), home = w.sim.hives.all.get(high)!;
    expect(w.sim.hives.all.has(k)).toBe(false);
    lodge.call(null, 0);
    for (let i = 0; i < 3; i++) { const m = w.mobs.add('bee', 0.5, Y + 5, 0.5); w.mobs.list.pop(); home.push({ bee: m.save(), left: 1e6, laden: false }); }
    w.world.set(0, Y + 3, 0, B.withHoney(w.get(0, Y + 3, 0), 0));
    w.live(60);
    expect([l.length, home.length, w.mobs.list.length, p.hurts.length]).toEqual([0, 3, 0, 0]);
  });
  it('come out of a home that is broken, and are only cross with a rough hand', () => {
    for (const gentle of [false, true]) {
      const { w, p, lodge, bees } = garden();
      lodge(3);
      p.body.put(2.5, Y, 1.5);
      w.breakBlock(0, Y, 0, { drops: true, skill: { gentle } });
      w.live(3);
      expect(bees().map((m) => [m.mind!.home, m.foe === p])).toEqual(Array(3).fill([null, !gentle]));
      expect(w.sim.hives.all.size).toBe(0);
    }
  });
  it('leave no nest behind for whoever breaks it with bare hands, but one for gentle ones', () => {
    for (const gentle of [false, true]) {
      const w = new Workshop();
      w.person(9, Y, 9);
      w.put(0, Y, 0, B.BEE_NEST, 1);
      w.breakBlock(0, Y, 0, { drops: true, skill: { gentle } });
      expect(w.things.drops.map((d) => d.s.key)).toEqual(gentle ? ['bee_nest'] : []);
    }
  });
  it('help along what grows below their way home', () => {
    const { w } = garden(), m = w.mobs.add('bee', 6.5, Y + 2, 0.5);
    let ripe = 0;
    for (let x = -14; x < 24; x++) for (let z = -18; z < 20; z++) { w.world.set(x, Y - 1, z, B.TILLED); w.world.set(x, Y, z, B.voxel(B.WHEAT, 0)); } // no home far and wide: it cruises about
    m.laden = true;
    w.live(1500);
    for (let x = -14; x < 24; x++) for (let z = -18; z < 20; z++) ripe += w.state(x, Y, z);
    expect(ripe).toBe(10);
  });
  it('dance around whoever carries flowers, and have young when they are fed with them', () => {
    const { w, p } = garden(), [m, n] = [w.mobs.add('bee', -12.5, Y + 1, 0.5), w.mobs.add('bee', -11.5, Y + 1, 2.5)] as const;
    p.holding = 'flower_2';
    w.live(220);
    for (const q of [m, n]) expect(Math.hypot(q.body.x - p.body.x, q.body.z - p.body.z)).toBeLessThan(2.5);
    expect([m.offer(s('flower_2'), p), n.offer(s('flower_2'), p)]).toEqual([true, true]);
    until(w, () => w.mobs.list.length > 2, 400);
    expect(w.mobs.list.filter((q) => q.grow > 0).map((q) => q.kind)).toEqual(['bee']);
  });
  it('find their way around walls', () => {
    const { w, k } = garden(), m = w.mobs.add('bee', 9.5, Y + 0.5, 0.5);
    for (let z = -4; z <= 4; z++) for (let y = 0; y < 4; y++) w.put(3, Y + y, z, B.STONE);
    m.laden = true;
    m.mind!.home = k;
    expect(until(w, () => m.lost, 2400)).toBeLessThan(2400);
  });
  it('do not fall, come out of the water by themselves, and drown where they cannot', () => {
    for (const lid of [false, true]) {
      const { w } = garden(), m = w.mobs.add('bee', 3.5, Y + 6, 0.5);
      w.live(40);
      expect(m.hp).toBe(m.full);
      for (let x = -9; x < 16; x++) for (let z = -12; z < 13; z++) { for (let y = 0; y < 3; y++) w.cells.set(`${x},${Y + y},${z}`, B.WATER); if (lid) w.cells.set(`${x},${Y + 3},${z}`, B.STONE); }
      m.body.put(3.5, Y + 1, 0.5);
      w.live(5);
      expect(m.body.wet).toBeGreaterThan(0.1);
      if (!lid) expect(until(w, () => m.body.wet < 0.1, 100)).toBeLessThan(100);
      w.live(260);
      expect(m.dead).toBe(lid);
    }
  });
  it('and the smallest of animals keeps its nose out of water that is no deeper than a trough', () => {
    const { w } = garden(), lamb = w.mobs.add('drumlin', 3.5, Y, 0.5, true);
    for (const [x, z] of [[2, 0], [4, 0], [3, -1], [3, 1], [2, -1], [2, 1], [4, -1], [4, 1]] as const) for (let y = 0; y < 4; y++) w.put(x, Y + y, z, B.STONE);
    w.cells.set(`3,${Y},0`, B.WATER);
    let under = 0;
    w.live(1200, () => { if (lamb.body.wet > lamb.body.h) under++; });
    expect([under > 20, lamb.hp]).toEqual([true, lamb.full]);
  });
  it('remember who they are over night and in the drawer', () => {
    const { w, k } = garden(), again = garden(), m = w.mobs.add('bee', 3.5, Y + 1, 0.5);
    m.laden = true; m.mind!.home = k; m.mind!.stung = 500;
    w.sim.hives.all.get(k)!.push({ bee: m.save(), left: 100, laden: true });
    const save = JSON.parse(JSON.stringify({ mobs: w.mobs.save(), hives: w.sim.hives.save() })) as { mobs: ReturnType<Mobs['save']>; hives: ReturnType<typeof w.sim.hives.save> };
    again.w.mobs.restore(save.mobs);
    again.w.sim.hives.all.clear();
    again.w.sim.hives.restore(save.hives);
    again.w.mobs.arrive({ cx: 0, cz: 0 } as Parameters<Mobs['arrive']>[0]);
    const q = again.w.mobs.list[0] as Mob;
    expect([q.kind, q.laden, q.mind!.home, q.mind!.stung]).toEqual(['bee', true, k, 500]);
    expect(again.w.sim.hives.all.get(k)!.map((l) => [l.left, l.laden, l.bee.home])).toEqual([[100, true, k]]);
  });
});

describe('wild nests', () => {
  const land = new Land(7), N = [683, 75, 306] as const, k = pos(...N), chunk = land.chunk(N[0] >> 5, N[2] >> 5);
  const visit = () => { const w = new Workshop(10, B.STONE, land); w.person(N[0] + 0.5, 74, N[2] + 5.5); w.flock.meadow.near = () => []; return w; };
  it('are full of bees when somebody comes by for the first time', { timeout: 30_000 }, () => {
    const w = visit();
    expect(chunk.at(cidx(N[0] & 31, N[1], N[2] & 31)) & 255).toBe(B.BEE_NEST);
    w.sim.arrive(chunk);
    w.run(5);
    const l = w.sim.hives.all.get(k)!;
    expect(l.length).toBeGreaterThan(1);
    l.length = 0;
    w.sim.arrive(chunk);
    w.run(5);
    expect(w.sim.hives.all.get(k)).toHaveLength(0);
  });
  it('are gone where somebody has felled the tree long ago', () => {
    const w = visit();
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (B.TREE_TRUNKS.has(w.id(N[0] + x, N[1], N[2] + z))) w.cells.set(`${N[0] + x},${N[1]},${N[2] + z}`, 0);
    w.sim.arrive(chunk);
    w.run(5);
    expect([w.id(...N), w.sim.hives.all.has(k)]).toEqual([0, false]);
  });
  it('wait for the tree to come up when it stands on the next piece of land', () => {
    const w = visit(), world = w.world as unknown as { loaded(x: number, z: number): boolean; get(x: number, y: number, z: number): number }, get = world.get;
    let there = false;
    world.loaded = (x, z) => there || (x === N[0] && z === N[2]);
    world.get = (x, y, z) => (world.loaded(x, z) ? get(x, y, z) : 0);
    w.sim.arrive(chunk);
    w.run(20);
    expect([w.id(...N), w.sim.hives.all.has(k)]).toEqual([B.BEE_NEST, false]);
    there = true;
    w.run(5);
    expect(w.sim.hives.all.get(k)!.length).toBeGreaterThan(1);
  });
});
