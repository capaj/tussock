import { describe, expect, it } from 'vitest';
import { angleDelta } from '../src/core/math.ts';
import type { Mob } from '../src/entity/mobs.ts';
import { SPECIES, type MobKey } from '../src/entity/species.ts';
import { CAPTAIN, Imp, Raider, Warlock } from '../src/entity/wits/bandits.ts';
import { Merchant, Settler, ally, gang } from '../src/entity/wits/folk.ts';
import { IronGolem, Porter } from '../src/entity/wits/golems.ts';
import { count as held, type Slot, type Stack } from '../src/game/inventory.ts';
import { ITEMS, item } from '../src/game/items.ts';
import { COIN, JOBS, RANKS, RUSTIC, STEPS, barter, booked, entry, lacking, priced, trades, type Job } from '../src/game/trades.ts';
import * as B from '../src/world/blocks.ts';
import { homesteadAt, type Homestead } from '../src/world/gen/structures.ts';
import { Biome, Terrain } from '../src/world/gen/terrain.ts';
import { chunkKey } from '../src/world/world.ts';
import { cidx } from '../src/world/gen/generate.ts';
import { FLUFF, Land, Workshop, type Dummy } from './workshop.ts';

const Y = 11;
const one = (key: string, n = 1): Stack => ({ key, n });
const apart = (p: { body: { x: number; z: number } }, q: { body: { x: number; z: number } }) => Math.hypot(p.body.x - q.body.x, p.body.z - q.body.z);
/** Nobody comes by who was not asked to. */
const still = <T extends Workshop>(g: T) => { (g.mobs.comers as unknown as { tick: unknown }).tick = () => {}; return g; };
const scene = (kind: MobKey, x = 6, coat = 0, soil: number = B.TURF) => { const g = still(new Workshop(Y - 1, soil)), p = g.person(0.5, Y, 0.5); g.clock = 6000; const m = g.mobs.add(kind, x + 0.5, Y, 0.5, false, coat); return { g, p, m }; };
const stay = (p: Dummy, x = 0.5, z = 0.5) => () => { p.body.put(x, Y, z); };
const dropped = (g: Workshop, key: string) => g.things.drops.filter((d) => d.s.key === key).reduce((n, d) => n + d.s.n, 0);
const wake = (g: Workshop, m: Mob) => g.mobs.wake(JSON.parse(JSON.stringify(m.save())))!;
/** Notes every block that changes while it is the creatures' turn, and that of whatever they have thrown. Doors do not count, they are looked at on their own. */
const guard = (g: Workshop) => {
  const touched: string[] = [], set = g.world.set.bind(g.world);
  let theirs = false;
  (g.world as unknown as { set: unknown }).set = (x: number, y: number, z: number, v: number) => { if (theirs && !B.DOORS.has(v & 255)) touched.push(`${B.BLOCKS[g.id(x, y, z)]!.key} to ${B.BLOCKS[v & 255]!.key}`); return set(x, y, z, v); };
  for (const part of [g.mobs, g.things]) { const turn = part.tick.bind(part); part.tick = () => { theirs = true; turn(); theirs = false; }; }
  return touched;
};
/** A hut with one room, a door towards +z at (3, 6) and a bed in the corner. */
const hut = (g: Workshop, beds = 1) => {
  for (let x = 0; x <= 6; x++) for (let z = 0; z <= 6; z++) {
    g.put(x, Y - 1, z, B.OAK_PLANKS);
    g.put(x, Y + 3, z, B.OAK_PLANKS);
    if (x === 0 || x === 6 || z === 0 || z === 6) for (let y = 0; y < 3; y++) if (x !== 3 || z !== 6 || y > 1) g.put(x, Y + y, z, B.BRICK);
  }
  g.put(3, Y, 6, B.DOOR); g.put(3, Y + 1, 6, B.DOOR, 8);
  for (let i = 0; i < beds; i++) { g.put(1 + i * 4, Y, 2, B.BED, 2); g.put(1 + i * 4, Y, 1, B.BED, 6); }
};
const open = (g: Workshop) => !!(g.state(3, Y, 6) & 4);
const mind = (m: Mob) => m.wit as Settler;

describe('offers', () => {
  const all: Job[] = [...JOBS, 'pedlar'];
  it('are about things that exist, in numbers that exist', () => {
    let fine = 0;
    for (const job of all) for (let s = 0; s < 256; s++) {
      const list = trades(job, s / 255);
      expect(list.length).toBeLessThan(11);
      expect(list).toBe(trades(job, s / 255)); // the same for everybody
      for (const t of list) {
        for (const q of [...t.give, t.get]) if (!ITEMS.has(q.key) || q.n < 1 || q.n > item(q.key).stack) throw new Error(`${job}: ${q.n} ${q.key}`);
        if (t.get.lore) fine++;
        expect([t.uses > 0, t.xp > 0, t.rank >= 0 && t.rank < RANKS.length]).toEqual([true, true, true]);
        expect(t.give.length).toBeLessThan(3);
      }
      if (job !== 'pedlar') { expect(list[0]!.get.key).toBe(COIN); expect(list.map((t) => t.rank)).toEqual([...list.map((t) => t.rank)].sort()); }
    }
    expect(fine).toBeGreaterThan(200);
  });
  it('are not the same everywhere', () => { for (const job of all) expect(new Set(Array.from({ length: 40 }, (_, i) => JSON.stringify(trades(job, i / 40).map((t) => [t.give, t.get.key])))).size).toBeGreaterThan(5); });
  it('cost those less who have done something for them', () => {
    const t = trades('farmer', 0.5)[0]!, n = t.give[0]!.n;
    expect([0, 1, 2, 3, 9].map((k) => priced(t, k)[0]!.n)).toEqual([n, Math.round(n * 0.8), Math.round(n * 0.6), Math.round(n * 0.4), Math.round(n * 0.4)]);
    for (const job of all) for (const q of trades(job, 0.3)) for (const s of priced(q, 3)) expect(s.n).toBeGreaterThan(0);
  });
  it('are paid for and handed over, or nothing happens at all', () => {
    const t = { give: [one('wheat', 20)], get: one(COIN), uses: 16, xp: 2, rank: 0 }, slots: Slot[] = [one('wheat', 30), null, one('wheat', 25), null];
    expect(barter(slots, t, t.give, 64)).toBe(2);
    expect([held(slots, (k) => k === 'wheat'), held(slots, (k) => k === COIN)]).toEqual([15, 2]);
    expect(lacking(slots, t.give)).toEqual(one('wheat', 20));
    expect(barter(slots, t, t.give, 1)).toBe(0);
    const full: Slot[] = [one('wheat', 21), one('stone', 64)], was = JSON.stringify(full);
    expect(barter(full, t, t.give, 5)).toBe(0); // no room for the penny
    expect(JSON.stringify(full)).toBe(was);
    const exact: Slot[] = [one('wheat', 20), one('stone', 64)];
    expect(barter(exact, t, t.give, 5)).toBe(1); // it goes where the wheat was
    expect(exact[0]).toEqual(one(COIN));
  });
  it('and how things stand with them fits into two bytes', () => { for (const b of [{ out: 0, rank: 0, way: 0 }, { out: 1023, rank: 4, way: 1 }, { out: 517, rank: 2, way: 3 / 7 }]) expect(booked(entry(b))).toEqual(b); });
});

describe('settlers', () => {
  const buys = (m: Mob) => m.wit!.wares.findIndex((t) => t.rank === 0 && t.get.key === COIN);
  it('sell and buy until they have enough, and have new goods half a day later', () => {
    const { g, p, m } = scene('settler', 1.5), i = buys(m), { uses } = m.wit!.wares[i]!;
    g.live(3);
    expect(m.accepts(null, p)).toBe('ask');
    expect(m.wit!.deal(i, p, 3)).toBe(3);
    expect(m.held).toBe(COIN);
    expect(m.wit!.deal(i, p, 64)).toBe(uses - 3);
    expect(m.wit!.deal(i, p, 1)).toBe(0);
    g.live(12);
    expect(booked(m.gift).out & (1 << i)).toBeGreaterThan(0);
    g.live(80);
    expect(m.held).not.toBe(COIN);
    g.clock = 6001; g.live(12);
    expect(booked(m.gift).out & (1 << i)).toBe(0);
    expect(m.wit!.deal(i, p, 1)).toBe(1);
    expect(dropped(g, COIN)).toBe(0); // the wares go from hand to hand, not over the ground
  });
  it('stop and look at whoever they talk to', () => {
    const { g, p, m } = scene('settler', 3);
    g.live(3);
    expect(m.offer(null, p)).toBe(true);
    const { x, z } = m.body;
    g.live(100);
    expect(Math.hypot(m.body.x - x, m.body.z - z)).toBeLessThan(0.6);
    expect([m.begs, Math.abs(angleDelta(m.yaw, Math.atan2(p.body.x - m.body.x, p.body.z - m.body.z))) < 0.3]).toEqual([true, true]);
    g.live(120);
    expect(m.begs).toBe(false);
  });
  it('learn from it, step by step, and have more to offer then', () => {
    const { g, p, m } = scene('settler', 1.5), w = m.wit!, i = buys(m);
    g.live(3);
    const next = w.wares.findIndex((t) => t.rank === 1);
    expect(w.deal(next, p, 1)).toBe(0);
    let n = 0;
    while (mind(m).rank < 1 && n++ < 40) { w.deal(i, p, 1); if (n % 14 === 0) { g.clock = g.clock > 6000 ? 5000 : 7000; g.live(12); } }
    expect(n * w.wares[i]!.xp).toBeGreaterThanOrEqual(STEPS[1]);
    expect(p.told.at(-1)).toMatch(/has learnt something and is an apprentice now/);
    expect(booked(m.gift).rank).toBe(1);
    expect(w.deal(next, p, 1)).toBe(1);
  });
  it('do not talk to whoever has struck them, for a while', () => {
    const { g, p, m } = scene('settler', 1.5), q = g.person(3.5, Y, 3.5), i = buys(m);
    q.name = 'Rowan';
    g.live(3);
    expect(m.hurt(2, p, [0, 0], 0.2)).toBe(true);
    expect(p.told.at(-1)).toMatch(/will not talk to you for a while/);
    g.live(10);
    expect([m.fear > 0, m.aim === p, m.accepts(null, q)]).toEqual([true, true, null]);
    g.live(200);
    m.body.put(2.5, Y, 2.5); m.halt();
    expect([m.accepts(null, q), m.wit!.deal(i, p, 1), m.wit!.deal(i, q, 1)]).toEqual(['ask', 0, 1]);
    g.live(4700, () => { p.body.put(m.body.x + 3, Y, m.body.z); });
    expect([m.aim, m.wit!.deal(i, p, 1)]).toEqual([null, 1]);
  });
  it('remember all of that, and where they live', () => {
    const { g, p, m } = scene('settler', 1.5, 11), i = buys(m);
    g.live(3);
    m.wit!.deal(i, p, 5);
    mind(m).cured = 2;
    g.live(12);
    const q = wake(g, m);
    g.live(12);
    expect([q.coat, q.seed, q.gift, q.collar, mind(q).job, mind(q).home, mind(q).rank]).toEqual([11, m.seed, m.gift, 2, 'scribe', mind(m).home, mind(m).rank]);
    expect(q.wit!.deal(i, p, 64)).toBe(q.wit!.wares[i]!.uses - 5);
  });
  it('run from whatever comes for them, and it is no use to follow them with a rope', () => {
    const { g, p, m } = scene('settler', 6);
    g.clock = 18000;
    mind(m).home = [-14, Y, 0];
    const z = g.mobs.add('zombie', 12.5, Y, 0.5);
    g.live(12);
    expect(m.fear).toBeGreaterThan(0);
    expect(m.accepts(null, p)).toBe(null);
    g.live(60);
    expect(Math.hypot(m.body.x - 6.5, m.body.z - 0.5)).toBeGreaterThan(5);
    expect(m.dead || z.dead).toBe(false);
    expect(SPECIES.settler.proper && SPECIES.pedlar.proper).toBe(true);
  });
  it('fall under a zombie, and are themselves again when the sun has been up for a while', () => {
    const { g, p, m } = scene('settler', 8, 5), { seed } = m, z = g.mobs.add('zombie', 9.2, Y, 0.5);
    stay(p, 40)();
    g.clock = 18000;
    g.live(3);
    mind(m).cured = 0; m.wit!.deal(buys(m), p, 1);
    m.hp = 2;
    let k: Mob | undefined;
    g.live(200, () => { stay(p, 40)(); if (!k) { m.body.put(z.body.x + 0.9, Y, z.body.z); k = g.mobs.list.find((q) => q.kind === 'moonstruck'); } });
    expect([m.lost, m.dead, k?.coat, k?.seed]).toEqual([true, false, 5, seed]);
    z.lost = true;
    k = wake(g, k!); // even if nobody was around in the meantime
    g.mobs.list = [k];
    g.live(2000, stay(p, 40));
    expect(g.mobs.list.map((q) => q.kind)).toEqual(['moonstruck']); // not at night
    g.clock = 1000;
    g.live(1900, () => { p.body.put(k!.body.x + 30, Y, k!.body.z); });
    const back = g.mobs.list.find((q) => q.kind === 'settler');
    expect([back?.coat, back?.seed, back && !back.dead]).toEqual([5, seed, true]);
  });
  it('or sooner with some help, and are grateful for that', () => {
    const { g, p, m } = scene('settler', 3, 2);
    g.clock = 18000;
    g.live(3);
    const k = g.mobs.become(m, 'moonstruck');
    k.wit!.stays = true;
    expect(k.accepts(one('aurora_apple'), p)).toBe(null);
    k.dose({ effect: 'weak', level: 1, ticks: 1800 }, 1, null);
    g.live(4, stay(p, 60));
    expect(k.offer(one('aurora_apple'), p)).toBe(true);
    g.live(6100, () => { p.body.put(k.body.x + 30, Y, k.body.z); });
    const back = g.mobs.list.find((q) => q.kind === 'settler')!;
    expect([back.coat, back.collar >= 2]).toEqual([2, true]);
    const t = back.wit!.wares[0]!;
    expect(priced(t, back.collar)[0]!.n).toBeLessThan(t.give[0]!.n);
  });
  it('lie down when they have had enough, and get up again later', () => {
    const { g, p, m } = scene('settler', 30, 0), foe = g.mobs.add('marauder', 32.5, Y, 0.5);
    g.live(3, stay(p));
    m.hp = 3;
    let down = 0, least = 99;
    g.live(400, () => { stay(p)(); if (!mind(m).down && !down) m.body.put(foe.body.x + 1.2, Y, foe.body.z); if (mind(m).down) down++; least = Math.min(least, m.hp); });
    expect([m.dead, m.lost, down > 100, least]).toEqual([false, false, true, 1]);
    expect(m.sits).toBe(true);
    expect(foe.foe).not.toBe(m); // lets them be
    foe.lost = true;
    g.live(520, stay(p));
    expect([mind(m).down, m.sits, m.hp >= m.full / 2]).toEqual([false, false, true]);
  });
  it('sleep in a bed at night, come and go through the door, and leave everything as it was', () => {
    const g = still(new Workshop(Y - 1, B.TURF)), p = g.person(3.5, Y, 20.5);
    hut(g);
    g.put(1, Y, 4, B.WORKBENCH);
    const m = g.mobs.add('settler', 3.5, Y, 3.5, false, JOBS.indexOf('hunter')), touched = guard(g);
    g.clock = 3000;
    g.live(5);
    expect(mind(m).home).toEqual([3, Y, 3]);
    m.body.put(3.5, Y, 10.5); // outside, when it gets dark
    g.clock = 13500;
    let swings = 0, was = false;
    g.live(700, () => { const now = open(g); if (now !== was) swings++; was = now; });
    expect([mind(m).lying, open(g), swings]).toEqual([true, false, 2]);
    expect([Math.abs(m.body.x - 1.5) < 0.05, m.body.y, Math.floor(m.body.z)]).toEqual([true, Y + 0.5625, 2]);
    expect(m.graze).toBeGreaterThan(0.95);
    expect(m.accepts(null, p)).toBe(null); // is asleep
    m.hurt(1, null, null, 0);
    g.clock = 900;
    g.live(60);
    expect([mind(m).lying, m.graze < 0.1]).toEqual([false, true]);
    swings = 0;
    p.holding = 'bread';
    p.body.put(3.5, Y, 11.5); // calls it out of the house
    g.live(200, () => { if (open(g)) swings++; });
    expect([swings > 5, m.body.z > 7, open(g)]).toEqual([true, true, false]);
    expect(touched).toEqual([]);
  });
  it('leave a door alone that somebody else has opened', () => {
    const g = still(new Workshop(Y - 1, B.TURF));
    g.person(3.5, Y, 30.5);
    hut(g);
    g.world.set(3, Y, 6, B.voxel(B.DOOR, 4)); g.world.set(3, Y + 1, 6, B.voxel(B.DOOR, 12));
    for (let i = 0; i < 5; i++) { g.mobs.doors.pass(3, Y, 6); g.live(30); }
    expect(open(g)).toBe(true);
    g.world.set(3, Y, 6, B.voxel(B.DOOR, 0)); g.world.set(3, Y + 1, 6, B.voxel(B.DOOR, 8));
    g.mobs.doors.pass(3, Y + 1, 6); // by the upper half
    expect(open(g)).toBe(true);
    const later = JSON.parse(JSON.stringify(g.mobs.save()));
    g.live(30);
    expect(open(g)).toBe(false);
    g.mobs.doors.pass(3, Y, 6);
    const h = still(new Workshop(Y - 1, B.TURF)); // the world was put away while it stood open
    h.person(0.5, Y, 30.5); hut(h);
    h.world.set(3, Y, 6, B.voxel(B.DOOR, 4)); h.world.set(3, Y + 1, 6, B.voxel(B.DOOR, 12));
    h.mobs.restore(later);
    h.live(10);
    expect(open(h)).toBe(false);
  });
  it('have children when there is bread for everybody', () => {
    const { g, p, m } = scene('settler', 2), q = g.mobs.add('settler', 3.5, Y, 1.5, false, 6);
    g.live(3);
    for (const k of [m, q]) { expect(k.accepts(one('bread'), p)).toBe('feed'); expect(k.offer(one('bread'), p)).toBe(true); }
    g.live(400);
    const kid = g.mobs.list.find((k) => k.grow > 0)!;
    expect([kid.kind, mind(kid).home, kid.accepts(null, p)]).toEqual(['settler', mind(m).home, null]);
    expect(m.accepts(one('bread'), p)).toBe('ask'); // not again so soon
    kid.grow = 1;
    g.live(3);
    expect(kid.accepts(null, p)).toBe('ask');
  });
  it('come along with whoever has bread to give', () => {
    const { g, p, m } = scene('settler', 7);
    g.live(3);
    p.holding = 'bread';
    g.live(160);
    expect(apart(p, m)).toBeLessThan(3.2);
  });

  const lands = new Land(7), terrain = new Terrain(7), homes: Homestead[] = [];
  for (let j = -4; j < 4; j++) for (let i = -4; i < 4; i++) { const s = homesteadAt(terrain, i, j); if (s) homes.push(s); }
  const at = (s: Homestead, real = true) => { const g = still(new Workshop(s.y - 1, B.TURF, real ? lands : undefined)); (g.world as unknown as { terrain: Terrain }).terrain = terrain; const p = g.person(s.x + 3, s.y + 40, s.z + 3); p.flying = p.creative = true; g.clock = 1000; return g; };
  it('live in the homesteads, two or three grown-ups of different trades in each', () => {
    let kids = 0, guards = 0, trades = new Set<string>();
    for (const s of homes) {
      const g = at(s, false);
      g.mobs.comers.settle(FLUFF(s.x >> 5, s.z >> 5));
      const all = g.mobs.list.filter((m) => m.kind === 'settler'), grown = all.filter((m) => !m.grow), iron = g.mobs.list.filter((m) => m.kind === 'iron_golem');
      expect([grown.length === 2 || grown.length === 3, all.length - grown.length < 2, iron.length < 2, new Set(grown.map((m) => mind(m).job)).size]).toEqual([true, true, true, grown.length]);
      kids += all.length - grown.length; guards += iron.length;
      for (const m of grown) trades.add(mind(m).job);
      for (const m of all) expect([m.body.x > s.x && m.body.x < s.x + s.w, m.body.z > s.z && m.body.z < s.z + s.d - 1, m.body.y]).toEqual([true, true, s.y]);
      g.live(4);
      for (const m of all) expect(mind(m).home).toEqual([s.x + (s.w >> 1), s.y, s.z + (s.d >> 1)]);
    }
    expect(homes.length).toBeGreaterThan(20);
    expect([...trades].every((k) => JOBS.indexOf(k as (typeof JOBS)[number]) < RUSTIC)).toBe(true); // the others are only learned at a block
    expect([kids > homes.length * 0.15, kids < homes.length * 0.7, guards > homes.length * 0.1, guards < homes.length * 0.6, trades.size > 5]).toEqual([true, true, true, true, true]);
  });
  it('in rooms with enough space for all of them', () => {
    for (const s of homes.slice(0, 6)) {
      const g = at(s), mid = s.x + (s.w >> 1);
      for (let z = s.z + 1; z < s.z + 6; z++) for (const dy of [0, 1]) expect([z - s.z, B.SOLID[g.id(mid, s.y + dy, z)] ?? 0]).toEqual([z - s.z, 0]);
      for (const dy of [0, 1, 2]) for (const dx of [-1, 0, 1]) for (const dz of [1, 2, 3]) expect([dx, dy, dz, B.SOLID[g.id(mid + dx, s.y + dy, s.z + s.d + dz)] ?? 0]).toEqual([dx, dy, dz, 0]); // and in front of the door for the one that keeps watch
    }
  });
  it('but not where somebody has begun to build', () => {
    const s = homes[0]!;
    for (const [x, y, z, v, free] of [[s.x + 2, s.y, s.z + 2, B.CRATE, false], [s.x, s.y + 1, s.z, 0, false], [s.x + (s.w >> 1), s.y, s.z + s.d - 1, B.voxel(B.DOOR, 4), true], [s.x - 3, s.y, s.z, B.STONE, true], [s.x + 2, s.y + 20, s.z + 2, B.STONE, true]] as const) {
      const g = at(s);
      g.world.edits.set(chunkKey(x >> 5, z >> 5), new Map([[cidx(x & 31, y, z & 31), v]]));
      g.mobs.comers.settle(FLUFF(s.x >> 5, s.z >> 5));
      expect([x, y, z, g.mobs.list.some((m) => m.kind === 'settler')]).toEqual([x, y, z, free]);
    }
  });
  it('and wait for the rest of their house to come into being', () => {
    const s = homes.find((h) => h.z >> 5 !== (h.z + 3) >> 5) ?? homes[0]!, g = at(s), near = (s.z + 1) >> 5, whole = g.world.loaded;
    (g.world as unknown as { loaded: unknown }).loaded = () => false;
    g.mobs.comers.settle(FLUFF(s.x >> 5, s.z >> 5));
    expect(g.mobs.list.filter((m) => m.kind === 'settler').length).toBe(0);
    (g.world as unknown as { loaded: unknown }).loaded = whole;
    for (let cz = near; cz <= near + 1; cz++) for (let cx = s.x >> 5; cx <= (s.x + s.w) >> 5; cx++) (g.mobs as unknown as { settled: Set<number> }).settled.add(chunkKey(cx, cz));
    for (let cz = near; cz <= near + 1; cz++) for (let cx = s.x >> 5; cx <= (s.x + s.w) >> 5; cx++) g.mobs.arrive(FLUFF(cx, cz));
    expect(g.mobs.list.filter((m) => m.kind === 'settler' && !m.grow).length).toBeGreaterThan(1);
  });
  it('spend an evening at home without breaking anything', () => {
    const s = homes[2]!, g = at(s), mid = s.x + (s.w >> 1);
    g.mobs.comers.settle(FLUFF(s.x >> 5, s.z >> 5));
    g.live(2); // by then their furniture is there
    const all = g.mobs.list.filter((m) => m.kind === 'settler'), touched = guard(g);
    all.forEach((m, i) => { m.body.put(mid - 1.5 + i * 1.5, s.y, s.z + s.d + 3.5); });
    g.clock = 13300;
    g.live(1500, () => { g.clock++; });
    const inside = all.filter((m) => m.body.x > s.x && m.body.x < s.x + s.w && m.body.z > s.z && m.body.z < s.z + s.d);
    expect([inside.length, all.filter((m) => mind(m).lying).length, all.some((m) => m.dead || m.hp < m.full)]).toEqual([all.length, 1, false]);
    expect(g.state(mid, s.y, s.z + s.d - 1) & 4).toBe(0);
    expect(touched).toEqual([]);
  });
});

describe('pedlars', () => {
  const plain = () => { const g = still(new Workshop(63, B.TURF)), p = g.person(0.5, 64, 0.5); g.clock = 500; return { g, p }; };
  it('come by on some mornings, one at a time, with two llamas on a rope', () => {
    const { g, p } = plain(), days: number[] = [];
    for (let d = 0; d < 60; d++) {
      g.days = d;
      const before = g.mobs.list.length;
      for (let i = 0; i < 5; i++) g.mobs.raids.morning(p);
      if (g.mobs.list.length > before) days.push(d);
      const all = g.mobs.list.map((m) => m.kind).sort();
      if (all.length) { expect(all).toEqual(['pack_llama', 'pack_llama', 'pedlar']); if (days.length === 1 && days[0] === d) { g.live(100); const q = g.mobs.list.find((m) => m.kind === 'pedlar')!; expect(g.tethers.all(q).length).toBe(2); expect(apart(p, q)).toBeGreaterThan(12); } }
      if (d % 3 === 2) g.mobs.list = [];
    }
    expect(days.length).toBeGreaterThan(8);
    expect(days.length).toBeLessThan(45);
    expect(days).not.toContain(0); // somebody has only just come into the world
  });
  it('have something for everybody, and move on after a while', () => {
    const { g, p } = plain(), q = g.mobs.raids.pedlar(0, 64, 0, 0, 3)!;
    g.live(100);
    expect(q.accepts(null, p)).toBe('ask');
    expect(q.wit!.wares.length).toBe(9);
    expect(q.wit!.deal(8, p, 1)).toBe(1);
    const own = g.tethers.all(q).map((t) => g.tethers.other(t, q));
    expect(own.length).toBe(2);
    (q.wit as unknown as { left: number }).left = 1;
    g.live(2400);
    expect([g.mobs.list.includes(q), own.some((o) => g.mobs.list.includes(o as Mob)), g.things.drops.filter((d) => d.s.key !== 'rope').length]).toEqual([false, false, 0]);
  });
});

describe('golems', () => {
  const T = (g: Workshop, x: number, z: number, along: 'x' | 'z' = 'x', skip = -1) => {
    ([[0, 0, 0], [0, 1, 0], [-1, 1, 0], [1, 1, 0]] as const).forEach(([a, y], i) => { if (i !== skip) g.put(x + (along === 'x' ? a : 0), Y + y, z + (along === 'z' ? a : 0), B.IRON_BLOCK); });
    g.put(x, Y + 2, z, B.LANTERN); g.sim.placed(x, Y + 2, z, B.LANTERN);
  };
  const world = (soil: number = B.TURF) => { const g = still(new Workshop(Y - 1, soil)), p = g.person(8.5, Y, 0.5); g.clock = 6000; return { g, p }; };
  it('of iron are built out of four blocks and a lantern, which are used up', () => {
    for (const along of ['x', 'z'] as const) {
      const { g } = world();
      T(g, 0, 0, along);
      g.live(2);
      const m = g.mobs.list[0]!;
      expect([g.mobs.list.length, m.kind, m.body.y, (m.wit as IronGolem).made, m.wit!.stays]).toEqual([1, 'iron_golem', Y, true, true]);
      expect([...g.cells.values()].filter((v) => v === B.IRON_BLOCK || (v & 255) === B.LANTERN)).toEqual([]);
      expect(g.things.drops).toEqual([]);
    }
  });
  it('and by nothing less', () => {
    for (const skip of [0, 1, 2, 3]) { const { g } = world(); T(g, 0, 0, 'x', skip); g.live(3); expect([skip, g.mobs.list.length]).toEqual([skip, 0]); }
    const { g } = world();
    g.put(1, Y, 0, B.STONE); // no room for its shoulders
    T(g, 0, 0); g.live(3);
    expect(g.mobs.list.length).toBe(0);
  });
  it('of snow and copper take a pot for a head', () => {
    const { g } = world();
    g.put(0, Y, 0, B.SNOW); g.put(0, Y + 1, 0, B.SNOW); g.put(0, Y + 2, 0, B.POT);
    g.put(4, Y, 0, B.COPPER_BLOCK); g.put(4, Y + 1, 0, B.POT);
    g.put(8, Y, 4, B.SNOW); g.put(8, Y + 1, 4, B.POT);
    for (const [x, y, z] of [[0, Y + 2, 0], [4, Y + 1, 0], [8, Y + 1, 4]] as const) g.sim.placed(x, y, z, B.POT);
    g.live(2);
    expect(g.mobs.list.map((m) => m.kind).sort()).toEqual(['porter', 'snowman']);
    expect([g.id(8, Y, 4), g.id(8, Y + 1, 4), g.id(0, Y, 0), g.id(4, Y, 0)]).toEqual([B.SNOW, B.POT, 0, 0]);
  });
  it('throw whatever comes for the settlers high into the air', () => {
    const { g, p } = world(), m = g.mobs.add('iron_golem', 0.5, Y, 0.5), all = (['zombie', 'skeleton', 'marauder'] as const).map((k, i) => g.mobs.add(k, 6.5 + i, Y, 4.5));
    p.creative = true;
    g.clock = 18000;
    let high = 0;
    g.live(1400, () => { for (const q of all) if (!q.dead) high = Math.max(high, q.body.y); });
    expect(all.map((q) => q.dead)).toEqual([true, true, true]);
    expect(high).toBeGreaterThan(Y + 1.5);
    expect(m.dead).toBe(false);
  });
  it('spare those who are only moonstruck, and people', () => {
    const { g, p } = world(), m = g.mobs.add('iron_golem', 0.5, Y, 0.5), s = g.mobs.add('settler', 5.5, Y, 0.5);
    g.clock = 18000;
    g.live(3);
    const k = g.mobs.become(s, 'moonstruck');
    k.wit!.stays = true;
    g.live(300, () => { p.body.put(m.body.x - 3, Y, m.body.z); p.creative = true; if (!k.foe) { k.foe = m; k.anger = 200; } });
    expect([k.dead, k.hp, p.hurts.length, m.foe, m.hp < m.full]).toEqual([false, k.full, 0, null, true]); // even though it strikes at them
  });
  it('go after whoever strikes a settler, unless they have built it themselves', () => {
    for (const made of [false, true]) {
      const { g, p } = world(), m = g.mobs.add('iron_golem', 3.5, Y, 4.5), s = g.mobs.add('settler', 1.5, Y, 0.5);
      (m.wit as IronGolem).made = made;
      stay(p)();
      g.live(3);
      s.hurt(1, p, [0, 0], 0);
      g.live(160, stay(p));
      expect([made, p.hurts.length > 0]).toEqual([made, !made]);
    }
  });
  it('do not reach anybody who stands three blocks above them, wherever they stand themselves', () => {
    for (const [tower, ground, safe] of [[0, 0, false], [2, 0, false], [3, 0, true], [4, 0, true], [4, 1, true], [4, 2, false]] as const) {
      const { g, p, m } = scene('iron_golem', 4), up = () => { p.body.put(0.5, Y + tower, 0.5); m.foe = p; m.anger = 300; };
      for (let x = -3; x <= 6; x++) for (let z = -3; z <= 3; z++) for (let y = 0; y < (x || z ? ground : tower); y++) g.put(x, Y + y, z, B.STONE);
      m.body.put(4.5, Y + ground, 0.5);
      let blows = 0;
      g.live(260, () => { up(); if (m.strike > 0) blows++; });
      expect([tower, ground, apart(m, p) < 2.5, p.hurts.length === 0, blows === 0]).toEqual([tower, ground, true, safe, safe]);
    }
  });
  it('miss somebody who gets up there while they lift their arms', () => {
    const { g, p, m } = scene('iron_golem', 1.5);
    m.foe = p; m.anger = 300;
    for (let i = 0; i < 60 && !(m.strike > 0); i++) g.live(1);
    expect(m.strike).toBeGreaterThan(0);
    g.live(30, () => { p.body.put(0.5, Y + 3, 0.5); });
    expect(p.hurts.length).toBe(0);
  });
  it('show their cracks, and are repaired with iron', () => {
    const { g, p, m } = scene('iron_golem', 1.5);
    g.live(2);
    expect([m.coat, m.accepts(one('iron_ingot'), p)]).toEqual([0, null]);
    for (const [hp, coat] of [[70, 1], [45, 2], [20, 3]] as const) { m.hp = hp; g.live(2); expect(m.coat).toBe(coat); }
    expect(m.offer(one('iron_ingot'), p)).toBe(true);
    expect([m.hp, p.paid]).toEqual([45, ['one']]);
    g.live(2);
    expect(m.coat).toBe(2);
    const q = wake(g, m);
    g.live(2);
    expect([q.coat, q.hp]).toEqual([2, 45]);
  });
  it('of snow drive others away without hurting them, and melt in the desert', () => {
    const { g, p } = world(), m = g.mobs.add('snowman', 0.5, Y, 0.5), z = g.mobs.add('zombie', 9.5, Y, 0.5), touched = guard(g);
    stay(p, 30)();
    g.clock = 18000;
    let near = 99;
    g.live(400, () => { stay(p, 30)(); near = Math.min(near, apart(m, z)); });
    expect(near).toBeGreaterThan(4);
    expect([z.hp, m.dead, g.heard.filter((n) => n === 'throw').length > 5]).toEqual([z.full, false, true]);
    expect(touched).toEqual([]); // and leave no snow behind either
    z.lost = true;
    (g.world as unknown as { biomeAt: unknown }).biomeAt = () => Biome.Dunes;
    g.live(140, stay(p, 30));
    expect(m.dead).toBe(true);
  });
  it('of snow can do without their pot', () => {
    const { g, p, m } = scene('snowman', 1.5);
    expect([m.accepts(one('shears'), p), m.offer(one('shears'), p), m.sheared, dropped(g, 'pot'), p.paid]).toEqual(['shear', true, true, 1, ['wear']]);
    expect([m.accepts(one('shears'), p), m.accepts(one('pot'), p), m.offer(one('pot'), p), m.sheared]).toEqual([null, 'give', true, false]);
  });
  it('of copper put away what is in the barrels', () => {
    const { g, p, m } = scene('porter', 0);
    stay(p, 20)();
    g.put(5, Y, 0, B.BARREL); g.put(-6, Y, 0, B.CRATE); g.put(-6, Y, 3, B.CRATE); g.put(0, Y, -8, B.CRATE); g.put(2, Y, 4, B.CRATE, 4); // the last one is a shulker box
    const from = g.sim.crate(5, Y, 0), iron = g.sim.crate(-6, Y, 0), apples = g.sim.crate(-6, Y, 3), none = g.sim.crate(0, Y, -8), touched = guard(g);
    from[0] = one('iron_ingot', 40); from[3] = one('wheat', 5); iron[2] = one('iron_ingot', 3); apples[0] = one('apple');
    let most = 0;
    g.live(2600, () => { most = Math.max(most, m.wit!.freight?.n ?? 0); });
    const sum = (c: Slot[], key: string) => held(c, (k) => k === key);
    expect(g.sim.crate(2, Y, 4).some(Boolean)).toBe(false);
    expect([sum(iron, 'iron_ingot'), sum(none, 'wheat'), sum(apples, 'apple'), from.every((s) => !s), most, m.held]).toEqual([43, 5, 1, true, 16, null]);
    expect(touched).toEqual([]);
  });
  it('of copper lose nothing when a crate is almost full', () => {
    const { g, p, m } = scene('porter', 0);
    stay(p, 20)();
    g.put(5, Y, 0, B.BARREL); g.put(-6, Y, 0, B.CRATE);
    const from = g.sim.crate(5, Y, 0), to = g.sim.crate(-6, Y, 0);
    from[0] = one('iron_ingot', 40);
    for (let i = 0; i < to.length; i++) to[i] = one('dirt', 64);
    to[7] = one('iron_ingot', 50);
    const all = () => held(from, (k) => k === 'iron_ingot') + held(to, (k) => k === 'iron_ingot') + (m.wit!.freight?.key === 'iron_ingot' ? m.wit!.freight.n : 0);
    g.live(2600, () => { expect(all()).toBe(90); });
    expect([held(to, (k) => k === 'iron_ingot'), m.wit!.freight?.n]).toEqual([64, 2]); // and stand there with what is left
  });
  it('of copper keep what they carry, and give it to whoever asks with an empty hand', () => {
    const { g, p, m } = scene('porter', 1.5);
    m.wit!.freight = one('coal', 7);
    g.live(2);
    expect(m.held).toBe('coal');
    const q = wake(g, m);
    g.live(2);
    expect([q.wit!.freight, q.held]).toEqual([one('coal', 7), 'coal']);
    expect([q.offer(null, p), q.wit!.freight, dropped(g, 'coal')]).toEqual([true, null, 7]);
    m.hurt(99, null, null, 0);
    expect(dropped(g, 'coal')).toBe(14);
  });
  it('of copper turn green with the years, if nobody puts wax on them', () => {
    const { g, p, m } = scene('porter', 1.5), age = (n: number) => { (m.wit as unknown as { age: number }).age = n; };
    age(503999); g.live(1);
    expect(m.coat).toBe(1);
    expect(m.offer(one('honeycomb'), p)).toBe(true);
    age(503999); g.live(5);
    expect([m.coat, m.laden]).toEqual([1, true]);
    expect([m.offer(one('stone_axe'), p), m.laden, m.coat, m.offer(one('stone_axe'), p), m.coat]).toEqual([true, false, 1, true, 0]);
    m.coat = 3;
    const { x, z } = m.body;
    g.live(300);
    expect(Math.hypot(m.body.x - x, m.body.z - z)).toBeLessThan(0.05); // like a statue
    expect(m.wit).toBeInstanceOf(Porter);
  });
});

describe('pixies', () => {
  it('bring more of what they were given', () => {
    const { g, p, m } = scene('pixie', 3);
    g.live(3);
    expect(m.accepts(one('iron_pick'), p)).toBe(null);
    expect([m.offer(one('wheat'), p), m.held, m.owner]).toEqual([true, 'wheat', 'dummy']);
    g.things.drop(12.5, Y + 0.3, 9.5, one('wheat', 7), [0, 0, 0]);
    g.things.drop(-9.5, Y + 0.3, 9.5, one('apple', 2), [0, 0, 0]);
    p.grab = ((s: Stack) => s.n) as never; // has no room for it
    const near = () => g.things.drops.some((d) => d.s.key === 'wheat' && d.s.n === 7 && Math.hypot(d.m.x - 0.5, d.m.z - 0.5) < 3);
    let got = -1;
    g.live(500, (i) => { stay(p)(); if (got < 0 && near()) got = i; });
    expect(got).toBeGreaterThan(20);
    expect(g.things.drops.find((d) => d.s.key === 'apple')!.m.x).toBeCloseTo(-9.5, 0);
    g.live(200, stay(p));
    expect(near()).toBe(true); // and does not take it away again
  });
  it('go where their friend goes, and nobody has to fear hurting them by mistake', () => {
    const { g, p, m } = scene('pixie', 3);
    m.offer(one('wheat'), p);
    p.body.put(30.5, Y, 0.5);
    g.live(200);
    expect(apart(p, m)).toBeLessThan(8);
    expect([m.hurt(5, p, [0, 0], 0.2), m.hp]).toEqual([false, m.full]);
    const q = wake(g, m);
    expect([q.held, q.owner]).toEqual(['wheat', 'dummy']);
    expect([q.offer(null, p), q.held, q.owner, dropped(g, 'wheat')]).toEqual([true, null, null, 1]);
  });
  it('dance to music, and then one can become two', () => {
    const { g, p, m } = scene('pixie', 3);
    expect(m.accepts(one('crystal_shard'), p)).toBe('give');
    g.live(80, () => { stay(p)(); g.hark(0, Y, 2); });
    expect([m.begs, m.accepts(one('crystal_shard'), p), m.offer(one('crystal_shard'), p)]).toEqual([true, 'feed', true]);
    expect(g.mobs.list.map((q) => q.kind)).toEqual(['pixie', 'pixie']);
    g.live(20, () => g.hark(0, Y, 2));
    for (const q of g.mobs.list) expect(q.accepts(one('crystal_shard'), p)).not.toBe('feed');
    g.live(200);
    expect(m.begs).toBe(false);
  });
});

describe('bands', () => {
  const night = (kind: MobKey, x: number, coat = 0) => { const s = scene(kind, x, coat); s.g.clock = 18000; return s; };
  it('have some who shoot from afar', () => {
    const { g, p, m } = night('bandit', 11);
    let near = 99;
    g.live(500, () => { stay(p)(); near = Math.min(near, apart(p, m)); });
    expect(p.hurts.length).toBeGreaterThan(3);
    expect(new Set(p.hurts.map((h) => h[1]))).toEqual(new Set(['a crossbow bolt']));
    expect(near).toBeGreaterThan(3);
  });
  it('some who come with an axe', () => {
    const { g, p, m } = night('marauder', 9);
    g.live(260, stay(p));
    expect([p.hurts.length > 1, p.hurts[0]]).toEqual([true, [10, 'a marauder']]);
    expect(m.mad).toBe(true);
  });
  it('and one who lets thorns come out of the ground and calls for imps', () => {
    const { g, p, m } = night('warlock', 10), touched = guard(g);
    let most = 0;
    g.live(1600, () => { stay(p)(); most = Math.max(most, g.mobs.list.filter((q) => q.kind === 'imp').length); });
    const thorns = p.hurts.filter((h) => h[1] === 'a warlock');
    expect([thorns.length > 1, thorns.every((h) => h[0] === 6)]).toEqual([true, true]);
    expect(most).toBeGreaterThan(2);
    expect(most).toBeLessThan(10);
    expect(p.hurts.some((h) => h[1] === 'an imp')).toBe(true);
    expect(m.wit).toBeInstanceOf(Warlock);
    expect(touched).toEqual([]);
  });
  it('whose thorns one can step aside from', () => {
    const { g, p, m } = night('warlock', 10);
    let side = 0, seen = 0, free = 0;
    g.live(500, () => {
      const { fangs } = m.wit as unknown as { fangs: { x: number; z: number }[] };
      if (!seen && fangs.length) { seen = 1; free = p.hurts.length; }
      if (seen) side = Math.min(3, side + 0.21); // walks off as soon as they show
      p.body.put(0.5, Y, 0.5 + side);
      g.mobs.list = g.mobs.list.filter((q) => q.kind !== 'imp');
      if (seen && !fangs.length && side >= 3 && ++seen > 20) m.lost = true;
    });
    expect([seen > 1, p.hurts.length - free]).toEqual([true, 0]);
  });
  it('imps come through walls, and fade after a while', () => {
    const { g, p } = night('imp', 40);
    g.mobs.list = [];
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (let y = 0; y < 4; y++) if (Math.abs(x) === 2 || Math.abs(z) === 2 || y === 3) g.put(x, Y + y, z, B.STONE);
    const m = g.mobs.add('imp', 8.5, Y + 1, 0.5), touched = guard(g);
    m.foe = p; m.anger = 400;
    (m.wit as Imp).fades = 300;
    g.live(280, stay(p));
    expect(p.hurts[0]).toEqual([9, 'an imp']);
    expect(wake(g, m).wit).toMatchObject({ fades: (m.wit as Imp).fades });
    g.mobs.list = [m];
    g.live(360, stay(p));
    expect([m.dead, touched]).toEqual([true, []]);
  });
  it('war oxen throw everybody back', () => {
    const { g, p, m } = night('war_ox', 7);
    let far = 0;
    p.shove = () => { far++; };
    g.live(420, stay(p));
    expect(p.hurts.some((h) => h[0] === 12)).toBe(true);
    expect([far > 0, p.hurts.some((h) => h[0] === 6), m.dead]).toEqual([true, true, false]);
  });
  it('never harm each other, and leave those in peace who live in a peaceful world', () => {
    const { g, p, m } = night('bandit', 8), q = g.mobs.add('marauder', 5.5, Y, 0.5);
    expect([m.hurt(5, q, [0, 0], 0.1), q.hurt(5, m, [0, 0], 0.1), m.hp, q.hp]).toEqual([false, false, 24, 24]);
    g.live(200, stay(p));
    expect([m.foe === q || q.foe === m, q.hp]).toEqual([false, 24]);
    const calm = night('bandit', 8);
    calm.g.peaceful = true;
    calm.g.live(200, stay(calm.p));
    expect(calm.p.hurts).toEqual([]);
  });
  it('wander about from the sixth day on, by day and by night, a captain and those who follow', () => {
    const g = still(new Workshop(63, B.TURF)), p = g.person(0.5, 64, 0.5), tries = () => { for (let i = 0; i < 400000 && !g.mobs.list.length; i++) g.mobs.raids.patrol(p); };
    g.days = 4; tries();
    expect(g.mobs.list).toEqual([]);
    g.days = 6;
    for (g.clock of [18000, 3000]) { g.mobs.list = []; tries(); expect([g.clock, g.mobs.list.length > 1]).toEqual([g.clock, true]); }
    const [first, ...rest] = g.mobs.list;
    expect([first!.kind, first!.coat, rest.length > 0 && rest.length < 4, rest.every((q) => gang(q) && q.coat !== CAPTAIN)]).toEqual(['bandit', CAPTAIN, true, true]);
    expect(apart(p, first!)).toBeGreaterThan(19);
    const { x, z } = first!.body, n = g.mobs.list.length;
    for (let i = 0; i < 90000; i++) g.mobs.raids.patrol(p);
    expect(g.mobs.list.length).toBe(n); // one band at a time
    let bands = 0;
    g.mobs.list = [];
    for (let i = 0; i < 600000; i++) { g.mobs.raids.patrol(p); if (g.mobs.list.length) { bands++; g.mobs.list = []; } }
    expect([bands > 18, bands < 66]).toEqual([true, true]); // once in a dozen minutes, about
    g.mobs.list = [first!, ...rest];
    // and it goes on until nobody sees it any more, so that there is room for the next one
    for (g.clock of [18000, 6000]) {
      const w = still(new Workshop(63, B.TURF)), q = w.person(0.5, 64, 0.5), lead = w.mobs.add('bandit', 80.5, 64, 0.5, false, CAPTAIN);
      q.creative = true; w.clock = g.clock;
      (lead.wit as Raider).goal = [480, 64, 0];
      for (let i = 0; i < 40 && w.mobs.list.length; i++) w.live(100);
      expect([g.clock, w.mobs.list.length]).toEqual([g.clock, 0]);
    }
    p.creative = true;
    g.live(400);
    expect(Math.hypot(first!.body.x - x, first!.body.z - z)).toBeGreaterThan(12);
    for (const q of rest) expect(apart(first!, q)).toBeLessThan(14);
  });

  const village = (days = 6) => {
    const g = still(new Workshop(63, B.TURF)), p = g.person(4.5, 64, 6.5), folk = [0, 1, 2].map((c) => g.mobs.add('settler', c * 2 + 0.5, 64, 0.5, false, c));
    p.name = 'Fern'; g.clock = 3000; g.days = days;
    const strike = (i: number, reach = 48) => { if (i % 10) return; const q = g.mobs.list.filter((m) => ally(m) && !m.dead && m.near(p.body) < reach).sort((a, b) => a.near(p.body) - b.near(p.body))[0]; if (q) { q.hurtTime = 0; q.hurt(9, p, [p.body.x, p.body.z], 0.2); } };
    return { g, p, folk, strike };
  };
  it('do not forget who has beaten their captain', () => {
    const { g, p, m } = night('bandit', 5, CAPTAIN);
    p.name = 'Fern';
    m.hurt(99, p, [0, 0], 0);
    expect([[...g.mobs.raids.grudges], p.told.at(-1)]).toEqual([[['fern', 120000]], expect.stringMatching(/The others will follow you/)]);
    g.live(40);
    const h = new Workshop(Y - 1, B.TURF);
    h.mobs.restore(JSON.parse(JSON.stringify(g.mobs.save())));
    expect(h.mobs.raids.grudges.get('fern')).toBe(119960);
    for (const [coat, by, creative] of [[0, true, false], [CAPTAIN, false, false], [CAPTAIN, true, true]] as const) { const o = night('bandit', 5, coat); o.p.creative = creative; o.m.hurt(99, by ? o.p : null, [0, 0], 0); expect(o.g.mobs.raids.grudges.size).toBe(0); }
  });
  it('follow them to the next homestead, wave after wave, and its people are grateful to whoever drives them off', () => {
    const { g, p, folk, strike } = village(14), touched = guard(g), seen = new Set<Mob>();
    g.live(60);
    expect(g.mobs.raids.raid).toBe(null);
    g.mobs.raids.mark(p);
    g.live(21);
    expect(g.mobs.raids.raid).not.toBe(null);
    expect(p.told.at(-1)).toMatch(/A horn!/);
    let n = 0;
    while (g.mobs.raids.raid && n++ < 9000) { g.live(1); strike(n); for (const q of g.mobs.list) if (ally(q)) seen.add(q); }
    const kinds = [...seen].map((q) => q.kind);
    expect(p.told.at(-1)).toMatch(/The homestead is safe/);
    expect([kinds.filter((k) => k === 'bandit').length, kinds.filter((k) => k === 'marauder').length, kinds.filter((k) => k === 'warlock').length, kinds.filter((k) => k === 'war_ox').length]).toEqual([14, 5, 1, 1]);
    expect([3, 4]).toContain(kinds.filter((k) => k === 'witch').length);
    expect(folk.map((m) => [m.dead, m.collar > 0])).toEqual([[false, true], [false, true], [false, true]]);
    expect(p.learnt).toBeGreaterThan(19);
    expect(['bread', 'roast_trout', 'iron_ingot'].every((k) => dropped(g, k) > 0)).toBe(true);
    expect(g.mobs.raids.grudges.size).toBe(0);
    expect(touched).toEqual([]);
    g.live(200);
    expect(g.mobs.raids.raid).toBe(null); // and that is that
  });
  it('come at any time of the day, and neither the sunrise nor the sun is the end of them', () => {
    for (const from of [22000, 3000]) {
      const { g, p, folk } = village();
      p.creative = false; p.hurt = () => false;
      g.clock = from;
      g.mobs.raids.mark(p);
      p.body.put(24.5, 64, 24.5);
      for (let i = 0; i < 900 && !g.mobs.raids.raid?.band.length; i++) g.live(1);
      const { raid } = g.mobs.raids, band = [...raid!.band];
      expect([from, band.length]).toEqual([from, 4]);
      if (from > 12000) g.clock = 60;
      let fire = false;
      g.live(900, () => { for (const m of folk) m.hp = m.full; for (const q of band) fire ||= q.burning; });
      expect([from, fire, band.map((q) => [q.hp, g.mobs.list.includes(q)]), g.mobs.raids.raid === raid]).toEqual([from, false, band.map((q) => [q.full, true]), true]);
    }
  });
  it('move on when everybody lies on the ground', () => {
    const { g, p, folk } = village();
    p.creative = false;
    g.mobs.raids.mark(p);
    p.body.put(24.5, 64, 24.5); p.hurt = () => false;
    g.live(500);
    expect(g.mobs.raids.raid?.band.length).toBe(4);
    const band = [...g.mobs.raids.raid!.band];
    for (const m of folk) { m.hurtTime = 0; m.hp = 1; m.hurt(5, band[0]!, [0, 0], 0); }
    expect(folk.every((m) => mind(m).down && !m.dead)).toBe(true);
    g.live(160, () => { for (const m of folk) if (!mind(m).down) { m.hurtTime = 0; m.hp = 1; m.hurt(5, band[0]!, [0, 0], 0); } });
    expect([g.mobs.raids.raid, p.told.at(-1)]).toEqual([null, expect.stringMatching(/The band has what it came for/)]);
    const was = band.map((q) => Math.hypot(q.body.x, q.body.z));
    g.live(300);
    expect(band.every((q, i) => q.lost || !g.mobs.list.includes(q) || Math.hypot(q.body.x, q.body.z) > was[i]! + 5)).toBe(true);
    expect(band.every((q) => q.foe === null && (q.wit as Raider).leaves)).toBe(true);
    expect(g.mobs.raids.grudges.size).toBe(0);
  });
  /** A witch in the middle of a raid on a homestead, with whoever else has come along. */
  const coven = (...band: [MobKey, number, number][]) => {
    const v = village(), { g, p } = v, [witch, ...others] = ([['witch', 20.5, 0.5], ...band] as [MobKey, number, number][]).map(([kind, x, z]) => g.mobs.add(kind, x, 64, z)) as [Mob, ...Mob[]];
    g.clock = 18000; g.dim = 11;
    p.creative = false; p.body.put(14.5, 64, 0.5);
    for (const q of [witch, ...others]) { const w = q.wit as Raider; w.raids = true; w.goal = [0, 64, 0]; q.wit!.stays = true; }
    g.mobs.raids.raid = { home: [0, 64, 0], wave: 2, pause: 0, left: 9000, band: [witch, ...others], beaten: 0, alone: 0 };
    /** The flasks she throws, and when. */
    const flasks: [string, number][] = [], known = new Set<number>();
    const run = (n: number, each?: () => void) => g.live(n, () => { p.body.put(14.5, 64, 0.5); each?.(); for (const s of g.things.shots) if (s.by === witch && !known.has(s.id)) { known.add(s.id); flasks.push([s.item!, g.tick]); } });
    return { ...v, witch, others, flasks, run };
  };
  it('bring three witches in the wave before the last, and none before that', () => {
    let more = 0;
    for (let i = 0; i < 24; i++) {
      const { g, p } = village(), count: number[] = [];
      p.creative = true;
      g.mobs.raids.start([0, 64, 0]);
      for (let w = 0; w < 4; w++) { const raid = g.mobs.raids.raid!; g.mobs.list = g.mobs.list.filter((q) => !ally(q)); Object.assign(raid, { band: [], wave: w, pause: 20 }); for (let k = 0; k < 200 && !raid.band.length; k++) { g.tick++; g.mobs.raids.tick(); } count.push(raid.band.filter((q) => q.kind === 'witch').length); }
      expect(count.slice(0, 3)).toEqual([0, 0, 3]);
      expect(count[3]).toBeLessThan(2);
      more += count[3]!;
    }
    expect([more > 3, more < 21]).toEqual([true, true]); // every other time, about
  });
  it('are looked after by their witches every ten seconds, who mind nobody else meanwhile', () => {
    const { p, folk, others, flasks, run } = coven(['war_ox', 21.5, 6.5]), [ox] = others as [Mob];
    ox.wit!.live = () => 0;
    let healed = 0;
    run(1000, () => { healed = Math.max(healed, ox.has('renew')); });
    expect(new Set(flasks.map(([k]) => k))).toEqual(new Set(['flask_renew']));
    expect(flasks.length).toBeGreaterThan(3);
    for (let i = 1; i < flasks.length; i++) { const gap = flasks[i]![1] - flasks[i - 1]![1]; expect(gap).toBeGreaterThan(185); expect(gap).toBeLessThan(250); }
    expect(healed).toBe(1);
    expect(p.doses.filter(([e]) => e !== 'renew')).toEqual([]);
    expect(folk.every((m) => m.hp === m.full)).toBe(true);
    ox.hp = 4;
    run(260, () => { if (flasks.at(-1)![0] !== 'flask_mend') ox.hp = 4; });
    expect(flasks.some(([k]) => k === 'flask_mend')).toBe(true);
  });
  it('and by nobody else than the witches who came with them', () => {
    const { g, p, others, flasks, run } = coven(['war_ox', 21.5, 6.5]);
    others[0]!.wit!.live = () => 0;
    g.mobs.raids.raid = null;
    run(400);
    expect(flasks.length).toBeGreaterThan(3);
    expect(flasks.some(([k]) => k === 'flask_renew' || k === 'flask_mend')).toBe(false);
    expect(p.doses.length).toBeGreaterThan(0);
  });
  it('and those witches turn on whoever hurts them, or when they are the last', () => {
    const one = coven(['war_ox', 21.5, 6.5]);
    one.others[0]!.wit!.live = () => 0;
    one.run(20);
    one.witch.hurt(1, one.p, [14.5, 0.5], 0);
    one.run(90);
    expect(one.flasks[0]![0]).toBe('flask_venom');
    const last = coven();
    last.run(200);
    expect(last.flasks.length).toBeGreaterThan(1);
    expect(last.flasks[0]![0]).toBe('flask_venom');
    expect(last.folk.every((m) => m.foe !== last.witch && last.witch.foe !== m)).toBe(true);
  });
  it('and nobody of the band holds it against a witch when a flask goes astray', () => {
    const { witch, others } = coven(['bandit', 21.5, 6.5], ['marauder', 22.5, 6.5], ['imp', 23.5, 6.5]);
    for (const q of others) { q.hurtTime = 0; q.dose({ effect: 'harm', level: 1, ticks: 0 }, 0.5, witch); expect([q.kind, q.foe]).toEqual([q.kind, null]); }
    witch.hurtTime = 0;
    expect([witch.hurt(5, others[0]!, [0, 0], 0), witch.hp, witch.foe]).toEqual([false, 26, null]);
  });
  it('and a homestead that is big enough may get a guard of its own', () => {
    const { g, p } = village(1);
    g.clock = 500;
    g.live(3);
    let n = 0;
    for (let d = 1; d < 80 && !g.mobs.list.some((m) => m.kind === 'iron_golem'); d++) { g.days = d; g.mobs.raids.morning(p); n++; }
    expect(n).toBeGreaterThan(1);
    expect(n).toBeLessThan(60);
    for (let d = 80; d < 120; d++) { g.days = d; g.mobs.raids.morning(p); }
    expect(g.mobs.list.filter((m) => m.kind === 'iron_golem').length).toBe(1);
  });
  it('are merchants not', () => { const { m } = night('bandit', 5); expect([m.wit instanceof Merchant, m.wit!.wares, m.wit!.deal(0, null as never)]).toEqual([false, [], 0]); });
});
