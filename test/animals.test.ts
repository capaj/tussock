import { describe, expect, it } from 'vitest';
import type { BodyKey } from '../src/entity/body.ts';
import { LATER, LATEST, NEWEST } from '../src/entity/comers.ts';
import { Mob, Mobs } from '../src/entity/mobs.ts';
import { Steed } from '../src/entity/rides.ts';
import { Post, SNAP, TAUT } from '../src/entity/tethers.ts';
import type { Steer } from '../src/game/stage.ts';
import * as B from '../src/world/blocks.ts';
import { FLUFF, Workshop, type Dummy } from './workshop.ts';

const Y = 11, FENCE = [...B.FENCES][0]!;
const s = (key: string, n = 1) => ({ key, n });
const go = (more: Partial<Steer> = {}): Steer => ({ forward: 1, strafe: 0, yaw: 0, ...more }) as Steer;
const apart = (p: { body: { x: number; z: number } }, q: { body: { x: number; z: number } }) => Math.hypot(p.body.x - q.body.x, p.body.z - q.body.z);
const own = (m: Mob, who: Dummy) => { m.owner = who.name.toLowerCase(); m.hp = m.full; return m; };
const NOON = 6000, MIDNIGHT = 18000, bitten = (p: Dummy) => p.hurts.filter(([, why]) => why === 'a wolf').length;
const scene = (kind: BodyKey, x = 2) => { const w = new Workshop(), p = w.person(0.5, Y, 0.5); return { w, p, m: w.mobs.add(kind, x + 0.5, Y, 0.5) }; };

describe('a wolf', () => {
  it('is won over with bones, one for each try', () => {
    let bones = 0;
    for (let i = 0; i < 60; i++) {
      const { p, m } = scene('wolf');
      let n = 0;
      while (m.owner === null) { expect(m.offer(s('bone'), p)).toBe(true); n++; }
      expect([m.owner, m.sits, m.hp, m.full]).toEqual(['dummy', true, m.full, 40]);
      expect(p.paid).toEqual(Array(n).fill('one'));
      expect([p.told.length, p.told.at(-1)]).toEqual([n, expect.stringContaining('ally')]);
      bones += n;
    }
    expect(bones / 60).toBeGreaterThan(1.8);
    expect(bones / 60).toBeLessThan(4.6);
  });
  it('takes nothing but bones from strangers, and a bone at any time', () => {
    const { w, p, m } = scene('wolf');
    expect([m.accepts(s('raw_beef'), p), m.accepts(null, p), m.accepts(s('bone'), p)]).toEqual([null, null, 'tame']);
    m.hurt(1, p, null, 0);
    expect([m.foe, m.mad, m.accepts(s('bone'), p)]).toEqual([p, true, 'tame']);
    m.foe = w.mobs.add('lopkin', 6, Y, 6);
    expect(m.accepts(s('bone'), p)).toBe('tame');
  });
  it('lets go of somebody it was after as soon as it gets a bone', () => {
    let calmed = 0;
    for (let i = 0; i < 30; i++) {
      const { w, p, m } = scene('wolf');
      w.clock = MIDNIGHT;
      m.hurt(1, p, null, 0);
      m.offer(s('bone'), p);
      expect([m.foe, m.mad]).toEqual([null, false]);
      if (m.owner !== null) continue;
      w.live(200);
      calmed++;
      expect([m.foe, bitten(p)]).toEqual([null, 0]);
    }
    expect(calmed).toBeGreaterThan(5);
  });
  it('leaves people alone by day, whatever they do but strike it', () => {
    const { w, p, m } = scene('wolf', 1), more = [0, 1, 2].map((i) => w.mobs.add('wolf', i * 2, Y, 3)), prey = w.mobs.add('drumlin', 4, Y, 2);
    for (const c of [24000 - 500, 0, 300, NOON, 12500]) { w.clock = c; w.live(500); }
    expect([bitten(p), prey.hp, [m, ...more].map((q) => q.foe)]).toEqual([0, prey.full, [null, null, null, null]]);
    [m, ...more].forEach((q, i) => q.body.put(p.body.x + 2, Y, p.body.z + i));
    m.hurt(1, p, null, 0);
    expect(more.map((q) => q.foe === p)).toEqual([true, true, true]);
    w.live(100);
    expect(bitten(p)).toBeGreaterThan(0);
  });
  it('hunts people at night together with its pack, and stops at daybreak without catching fire', () => {
    const { w, p, m } = scene('wolf', 8), more = [0, 1].map((i) => w.mobs.add('wolf', 10, Y, i * 2));
    w.clock = MIDNIGHT;
    w.live(120);
    expect(bitten(p)).toBeGreaterThan(1);
    expect([m, ...more].map((q) => [q.foe, q.mad])).toEqual([[p, true], [p, true], [p, true]]);
    expect(w.heard).toContain('voice wolf');
    w.clock = 23461;
    w.live(1); // a bite on its way still lands
    p.hurts = [];
    w.live(4);
    expect([m, ...more].map((q) => [q.foe, q.mad])).toEqual([[null, false], [null, false], [null, false]]);
    for (const c of [23461, 0, 400, 1000, NOON]) { w.clock = c; w.live(200); for (const q of [m, ...more]) expect([q.hp, q.burning, q.fire]).toEqual([q.full, false, 0]); }
    expect(bitten(p)).toBe(0);
  });
  it('is harmless at night for the peaceful, the creative, and whoever holds out a bone', () => {
    for (const how of ['peaceful', 'creative', 'bone'] as const) {
      const { w, p, m } = scene('wolf', 6);
      w.clock = MIDNIGHT;
      if (how === 'peaceful') w.peaceful = true; else if (how === 'creative') p.creative = true; else p.holding = 'bone';
      w.live(300);
      expect([how, bitten(p), m.foe]).toEqual([how, 0, null]);
      if (how !== 'bone') continue;
      expect([m.begs, apart(m, p) < 3]).toEqual([true, true]); // it came for it
      p.holding = 'iron_blade';
      w.live(60);
      expect(bitten(p)).toBeGreaterThan(0);
    }
  });
  it('that comes with the night goes with the day, unless somebody won it over', () => {
    const { w, p, m } = scene('wolf', 6), kept = own(w.mobs.add('wolf', 3, Y, 3), p), other = w.mobs.add('wolf', 60, Y, 4);
    kept.sits = true;
    m.stray = other.stray = true;
    w.clock = NOON;
    w.live(300);
    expect(apart(m, p)).toBeGreaterThan(10);
    w.live(2500);
    expect(w.mobs.list).toEqual([kept]);
    const n = w.mobs.add('wolf', 3, Y, 0);
    n.stray = true;
    while (n.owner === null) n.offer(s('bone'), p);
    expect([n.stray, 'stray' in n.save()]).toEqual([false, false]);
  });
  it('comes by in packs, only at night, over natural ground, and never close to anybody', () => {
    /** How many there are at most within six minutes, and how close one was when it turned up. */
    const come = (soil: number, clock: number, set?: (w: Workshop) => void) => {
      const w = new Workshop(10, soil), p = w.person(0.5, Y, 0.5), known = new Set<Mob>();
      let most = 0, close = 1e9;
      w.clock = clock;
      p.creative = true;
      set?.(w);
      w.live(7200, () => {
        most = Math.max(most, w.mobs.list.length);
        for (const m of w.mobs.list) if (!known.has(m)) { known.add(m); close = Math.min(close, apart(m, p)); expect([m.kind, m.stray, m.owner]).toEqual(['wolf', true, null]); }
      });
      return { most, close };
    };
    const night = [1, 2, 3].map(() => come(B.TURF, MIDNIGHT)), most = night.map((n) => n.most);
    expect(Math.max(...most)).toBeGreaterThan(1);
    expect(Math.max(...most)).toBeLessThanOrEqual(6);
    expect(Math.min(...night.map((n) => n.close))).toBeGreaterThan(22);
    expect([come(B.TURF, NOON), come(B.OAK_PLANKS, MIDNIGHT), come(B.TURF, MIDNIGHT, (w) => { w.peaceful = true; })].map((n) => n.most)).toEqual([0, 0, 0]);
  });
  it('that joins somebody in trouble does not sit down first', () => {
    const { w, p, m } = scene('wolf', 1), foe = w.mobs.add('wolf', 5, Y, 0);
    w.clock = MIDNIGHT;
    w.live(20);
    expect(foe.foe).toBe(p);
    while (m.owner === null) m.offer(s('bone'), p);
    expect([m.sits, m.foe]).toEqual([false, foe]);
    w.live(100);
    expect(foe.hp).toBeLessThan(foe.full);
  });
  it('sits down and gets up for nobody but its human', () => {
    const { w, p, m } = scene('wolf'), other = w.person(3, Y, 3);
    other.name = 'Moss';
    own(m, p);
    other.sneaking = p.sneaking = true;
    m.offer(null, other); // may stroke it, but has nothing to say
    expect(m.sits).toBe(false);
    m.fondled = 0;
    expect([m.offer(null, p), m.sits]).toEqual([true, true]);
    p.body.put(12.5, Y, 0.5);
    w.live(80);
    expect(m.body.x).toBeCloseTo(2.5, 0);
    m.offer(null, p);
    w.live(160);
    expect(apart(m, p)).toBeLessThan(7.5);
  });
  it('comes along over any distance', () => {
    const { w, p, m } = scene('wolf');
    own(m, p);
    p.body.put(60.5, Y, 0.5);
    p.body.onGround = true;
    w.live(60);
    expect(apart(m, p)).toBeLessThan(6);
  });
  it('goes for whomever its human strikes and whoever strikes them', () => {
    const { w, p, m } = scene('wolf'), foe = w.mobs.add('cragling', 5.5, Y, 0.5), sitting = own(w.mobs.add('wolf', 2.5, Y, 3.5), p);
    own(m, p);
    sitting.sits = true;
    foe.hurt(1, p, [0, 0], 0);
    expect([m.foe, sitting.foe]).toEqual([foe, null]);
    const hp = foe.hp;
    w.live(80);
    expect(foe.hp).toBeLessThan(hp);
  });
  it('is healed with meat, and two well-fed ones have a pup that belongs to the same person', () => {
    const { w, p, m } = scene('wolf'), n = own(w.mobs.add('wolf', 3.5, Y, 1.5), p);
    own(m, p);
    m.hp = 10;
    expect(m.accepts(s('raw_beef'), p)).toBe('heal');
    m.offer(s('raw_beef'), p);
    expect(m.hp).toBe(14);
    m.hp = m.full;
    m.sits = n.sits = false;
    for (const q of [m, n]) expect(q.offer(s('roast_mutton'), p)).toBe(true);
    m.collar = 5;
    w.live(300);
    const pup = w.mobs.list.find((q) => q.grow > 0)!;
    expect(pup.owner).toBe('dummy');
    expect([5, 2]).toContain(pup.collar);
  });
  it('wears a collar that takes on colour', () => {
    const { p, m } = scene('wolf');
    own(m, p);
    expect([m.offer(s('flower_1'), p), B.DYES[m.collar]![0], m.sits]).toEqual([true, 'indigo', false]);
    expect(m.accepts(s('flower_1'), p)).toBe('pet');
    p.sneaking = true;
    expect(m.accepts(s('flower_1'), p)).toBe('sit');
  });
});

describe('a pig', () => {
  it('carries somebody only under a saddle, and trots where they look', () => {
    const { w, p, m } = scene('pig');
    expect(m.accepts(null, p)).toBe(null);
    expect([m.offer(s('saddle'), p), m.saddled, p.paid]).toEqual([true, true, ['one']]);
    expect([m.offer(null, p), m.rider]).toEqual([true, p]);
    p.steer = go({ yaw: -Math.PI / 2 }); // people look along +x like this
    const x = m.body.x;
    w.live(100);
    expect(m.body.x - x).toBeGreaterThan(14);
    expect(m.body.x - x).toBeLessThan(24);
    expect(apart(m, p)).toBeLessThan(0.3);
    expect(p.body.y - m.body.y).toBeGreaterThan(0);
  });
  it('gives the saddle back', () => {
    const { w, p, m } = scene('pig');
    m.saddled = true;
    p.sneaking = true;
    expect([m.offer(null, p), m.saddled, w.things.drops.map((d) => d.s.key)]).toEqual([true, false, ['saddle']]);
    w.things.drops = [];
    m.saddled = true;
    m.hurt(99, p, null, 0);
    w.live(25);
    expect(w.things.drops.map((d) => d.s.key)).toContain('saddle');
    expect(w.things.drops.map((d) => d.s.key)).toContain('raw_pork');
  });
});

describe('a horse', () => {
  it('throws its rider until it trusts them; treats help', () => {
    const { w, p, m } = scene('horse');
    let falls = 0;
    m.temper = 0;
    for (let i = 0; i < 60 && m.owner === null; i++) {
      p.body.put(m.body.x + 1, Y, m.body.z);
      expect(m.offer(null, p)).toBe(true);
      expect(m.guided).toBe(false);
      for (let t = 0; t < 2000 && m.rider && m.owner === null; t++) w.live(1);
      if (m.owner === null) falls++;
    }
    expect(m.owner).toBe('dummy');
    expect(falls).toBeGreaterThan(0);
    const n = scene('horse');
    n.m.temper = 0;
    expect(n.m.accepts(s('saddle'), n.p)).toBe('mount');
  });
  it('is won over with apples alone, one for each try, sooner with better ones', () => {
    const tries = (key: string, from = 0) => { let all = 0, most = 0; for (let i = 0; i < 60; i++) { const { p, m } = scene('horse'); m.temper = from; let n = 0; while (m.owner === null) { expect(m.offer(s(key), p)).toBe(true); n++; } expect([m.owner, m.sits, p.paid]).toEqual(['dummy', false, Array(n).fill('one')]); expect(p.told.at(-1)).toContain('trusts you now'); all += n; most = Math.max(most, n); } return [all / 60, most] as const; };
    const [apples, most] = tries('apple'), [wheat] = tries('wheat'), [gold] = tries('aurora_apple');
    expect(apples).toBeGreaterThan(1.8);
    expect(apples).toBeLessThan(4);
    expect(most).toBeLessThan(8); // for certain, some time
    expect(wheat).toBeGreaterThan(apples);
    expect(gold).toBeLessThan(apples);
  });
  it('takes an apple when it is hurt as well, and foals only grow on it', () => {
    const { p, m } = scene('horse');
    m.temper = 100; m.hp = 5;
    expect([m.accepts(s('apple'), p), m.offer(s('apple'), p), m.hp > 5, m.owner]).toEqual(['heal', true, true, 'dummy']);
    const n = scene('horse');
    n.m.grow = 20000; n.m.temper = 100;
    expect([n.m.offer(s('apple'), n.p), n.m.owner, n.m.grow < 20000]).toEqual([true, null, true]);
  });
  it('gallops under a saddle, faster or slower by birth', () => {
    const way = (gift: [number, number]) => { const { w, p, m } = scene('horse'); own(m, p); m.gift = gift; expect(m.offer(s('saddle'), p)).toBe(true); m.offer(null, p); expect(m.guided).toBe(true); p.steer = go(); w.live(60); const z = m.body.z; w.live(40); return Math.abs(m.body.z - z) / 2; };
    expect(way([0, 0])).toBeCloseTo(7, 0);
    expect(way([255, 0])).toBeCloseTo(13, 0);
  });
  it('waits for a saddle before it listens', () => {
    const { w, p, m } = scene('horse');
    own(m, p);
    m.offer(null, p);
    p.steer = go();
    w.live(60);
    expect(Math.hypot(m.body.x - 2.5, m.body.z - 0.5)).toBeLessThan(1);
    expect(m.rider).toBe(p);
  });
  it('leaps as high as it was born to and as long as the key was held', () => {
    const top = (gift: number, leap: number) => { const { w, p, m } = scene('horse'); own(m, p); m.saddled = true; m.gift = [0, gift]; m.offer(null, p); p.steer = go({ forward: 0 }); w.live(5); p.steer = go({ forward: 0, leap }); w.live(1); p.steer = go({ forward: 0 }); let y = 0; w.live(30, () => { y = Math.max(y, m.body.y - Y); }); return y; };
    expect(top(0, 1)).toBeGreaterThan(1.1);
    expect(top(128, 1)).toBeGreaterThan(2.1);
    expect(top(255, 1)).toBeGreaterThan(4);
    expect(top(255, 0.3)).toBeLessThan(top(255, 1) * 0.6);
  });
  it('walks up a block without a jump', () => {
    const { w, p, m } = scene('horse');
    for (let z = -12; z < -2; z++) for (let x = 0; x < 6; x++) w.put(x, Y, z, B.STONE);
    own(m, p); m.saddled = true; m.offer(null, p); p.steer = go();
    w.live(16);
    expect(m.body.y).toBe(Y + 1);
  });
  it('hurts itself and its rider when it falls far', () => {
    const { w, p, m } = scene('horse');
    own(m, p); m.saddled = true; m.offer(null, p);
    m.body.put(2.5, Y + 20, 0.5);
    w.live(60);
    expect(m.hp).toBeLessThan(m.full);
    expect(p.hurts.map(([, why]) => why)).toContain('a long fall');
  });
  it('lets its rider down on free ground', () => {
    const { w, p, m } = scene('horse');
    own(m, p); m.saddled = true; m.offer(null, p); w.live(2);
    expect(w.rides.of(p)).toBeInstanceOf(Steed);
    for (const [x, z] of [[-1, 0], [1, 0], [-1, -1]]) for (const h of [0, 1, 2]) w.put(2 + x!, Y + h, z!, B.STONE);
    w.rides.alight(p);
    expect([m.rider, w.rides.of(p)]).toEqual([null, null]);
    expect(w.id(Math.floor(p.body.x), Math.floor(p.body.y + 0.1), Math.floor(p.body.z))).toBe(0);
  });
});

describe('a rope', () => {
  const post = (w: Workshop, x: number, z: number) => { w.put(x, Y, z, FENCE); return new Post(x, Y, z); };
  it('leads animals and boats, but no monsters and nobody else’s wolf', () => {
    const { w, p, m } = scene('pig'), T = w.tethers, other = w.person(4, Y, 4);
    other.name = 'Moss';
    expect([T.would(p, m, null), T.would(p, m, 'rope'), T.would(p, w.mobs.add('cragling', 4, Y, 4), 'rope')]).toEqual([null, 'lead', null]);
    const wolf = w.mobs.add('wolf', 1, Y, 4);
    expect(T.would(other, wolf, 'rope')).toBe('lead');
    own(wolf, p);
    expect([T.would(other, wolf, 'rope'), T.would(p, wolf, 'rope')]).toEqual([null, 'lead']);
    const boat = w.rides.launch('oak_boat', 3, Y, 3, 0)!, cart = w.rides.launch('cart', 5, Y, 3, 0)!;
    expect([T.would(p, boat, 'rope'), T.would(p, cart, 'rope')]).toEqual(['lead', null]);
  });
  it('brings an animal along', () => {
    const { w, p, m } = scene('pig');
    w.tethers.use(p, m, 'rope');
    for (let i = 0; i < 100; i++) { p.body.x += 0.15; w.live(1); }
    w.live(60);
    expect(w.tethers.list).toHaveLength(1);
    expect(apart(m, p)).toBeLessThan(TAUT + 0.5);
  });
  it('goes from the hand to a post, from there into any hand, and off again', () => {
    const { w, p, m } = scene('pig'), T = w.tethers, f = post(w, 3, 3), other = w.person(4, Y, 4);
    other.name = 'Moss';
    expect([T.use(p, m, 'rope'), T.tied(m), T.use(p, f, null), T.tied(m)]).toEqual(['lead', 'hand', 'tie', [3, Y, 3]]);
    p.body.put(40, Y, 0);
    w.live(300);
    expect(Math.hypot(m.body.x - 3.5, m.body.z - 3.5)).toBeLessThan(TAUT + 0.6);
    expect([T.use(other, f, null), T.tied(m), T.of(other)?.a]).toEqual(['take', 'hand', m]);
    w.things.drops = [];
    expect([T.use(other, m, null), T.list, w.things.drops.map((d) => d.s.key)]).toEqual(['free', [], ['rope']]);
  });
  it('hangs between two posts, and untangles itself when it is tied to the same one', () => {
    const { w, p } = scene('pig'), T = w.tethers, f = post(w, 3, 3), h = post(w, 6, 3);
    expect([T.use(p, f, 'rope'), T.use(p, h, null)]).toEqual(['start', 'tie']);
    expect(T.save()).toEqual([[3, Y, 3, 6, Y, 3]]);
    expect([T.use(p, f, 'rope'), T.would(p, f, null), T.use(p, f, null), T.list.length]).toEqual(['start', 'free', 'free', 1]);
    w.live(5);
    w.things.drops = [];
    w.world.set(6, Y, 3, 0);
    w.live(2);
    expect([T.list, w.things.drops.map((d) => d.s.key)]).toEqual([[], ['rope']]);
  });
  it('snaps when it is pulled too far', () => {
    const { w, p, m } = scene('pig');
    w.tethers.use(p, m, 'rope');
    p.body.put(m.body.x + SNAP + 3, Y, 0.5);
    w.live(1);
    expect([w.tethers.list, w.things.drops.map((d) => d.s.key), w.heard.includes('snap')]).toEqual([[], ['rope'], true]);
  });
  it('comes off an animal that somebody rides away', () => {
    const { w, p, m } = scene('pig');
    m.saddled = true;
    w.tethers.use(p, m, 'rope');
    m.offer(null, p);
    expect([m.rider, w.tethers.list]).toEqual([p, []]);
  });
  it('turns a boat towards whoever tows it', () => {
    const w = new Workshop(), p = w.person(5.5, Y, 0.5);
    for (let x = -3; x < 30; x++) for (let z = -3; z < 4; z++) w.put(x, 10, z, B.WATER);
    const boat = w.rides.launch('oak_boat', 2, Y, 0.5, 1.2)!;
    w.tethers.use(p, boat, 'rope');
    for (let i = 0; i < 160; i++) { p.body.x += 0.1; w.live(1); }
    expect(p.body.x - boat.m.x).toBeLessThan(SNAP - 1);
    expect(Math.abs(Math.atan2(Math.sin(boat.yaw + Math.PI / 2), Math.cos(boat.yaw + Math.PI / 2)))).toBeLessThan(0.3); // -90 degrees faces +x
  });
});

describe('what is written down', () => {
  it('holds everything about an animal, its rope included', () => {
    const { w, p, m } = scene('horse'), again = new Workshop();
    own(m, p);
    Object.assign(m, { coat: 4, saddled: true, gift: [10, 200], temper: 77, hp: 13 });
    w.put(3, Y, 3, FENCE);
    w.tethers.use(p, m, 'rope');
    w.tethers.use(p, new Post(3, Y, 3), null);
    const wolf = own(w.mobs.add('wolf', 5, Y, 5), p);
    wolf.sits = true; wolf.collar = 6;
    again.mobs.restore(JSON.parse(JSON.stringify(w.mobs.save())) as ReturnType<Mobs['save']>);
    again.mobs.arrive(FLUFF(0, 0));
    const [h, v] = ['horse', 'wolf'].map((k) => again.mobs.list.find((q) => q.kind === k)!) as [Mob, Mob];
    expect([h.owner, h.coat, h.saddled, h.gift, h.temper, h.hp]).toEqual(['dummy', 4, true, [10, 200], 77, 13]);
    expect([v.owner, v.sits, v.collar]).toEqual(['dummy', true, 6]);
    expect(again.tethers.tied(h)).toEqual([3, Y, 3]);
  });
  it('brings the newcomers to land that was explored before there were any, once', () => {
    const w = new Workshop(10, B.TURF), chunks = Array.from({ length: 900 }, (_, i) => FLUFF(i % 30, Math.floor(i / 30)));
    const old = { chunks: chunks.map((c) => c.key), mobs: [], asleep: [] } as unknown as ReturnType<Mobs['save']>;
    w.mobs.restore(old);
    for (const c of chunks) w.mobs.arrive(c);
    const kinds = new Set(w.mobs.list.map((m) => m.kind));
    expect([...kinds].filter((k) => !LATER.has(k))).toEqual([]);
    expect(kinds.size).toBeGreaterThan(1);
    const n = w.mobs.list.length;
    for (const c of chunks) w.mobs.arrive(c);
    expect(w.mobs.list).toHaveLength(n);
    // whoever has met the wolves already still lacks the hens
    const later = new Workshop(10, B.TURF);
    later.mobs.restore({ ...old, early: [] });
    for (const c of chunks) later.mobs.arrive(c);
    const met = new Set(later.mobs.list.map((m) => m.kind));
    expect([met.has('hen'), [...met].filter((k) => !NEWEST.has(k))]).toEqual([true, []]);
    // and whoever knows the hens lacks the latest ones
    const third = new Workshop(10, B.TURF);
    third.mobs.restore({ ...old, early: [], late: [] });
    for (const c of chunks) third.mobs.arrive(c);
    const found = new Set(third.mobs.list.map((m) => m.kind));
    expect([found.size > 0, [...found].filter((k) => !LATEST.has(k))]).toEqual([true, []]);
    const again = new Workshop(10, B.TURF);
    again.mobs.restore({ ...third.mobs.save(), mobs: [], asleep: [] });
    for (const c of chunks) again.mobs.arrive(c);
    expect(again.mobs.list).toHaveLength(0);
  });
});
