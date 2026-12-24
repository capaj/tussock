import { describe, expect, it } from 'vitest';
import type { Mob } from '../src/entity/mobs.ts';
import { Steed } from '../src/entity/rides.ts';
import { SPECIES } from '../src/entity/species.ts';
import type { Pegasus } from '../src/entity/wits/pegasus.ts';
import { ITEMS, craft } from '../src/game/items.ts';
import { noInput, type Input } from '../src/game/player.ts';
import { trades } from '../src/game/trades.ts';
import * as B from '../src/world/blocks.ts';
import { Biome } from '../src/world/gen/terrain.ts';
import { Dummy, Land, Play, Workshop } from './workshop.ts';

const Y = 11, s = (key: string, n = 1) => ({ key, n }), EAST = -Math.PI / 2; // people look along +x like this
const apart = (m: Mob, p: { body: { x: number; y: number; z: number } }) => Math.hypot(m.body.x - p.body.x, m.body.z - p.body.z);
const mind = (m: Mob) => m.wit as Pegasus;
/** On a meadow, with somebody next to it. */
const scene = (x = 2.5) => { const w = new Workshop(Y - 1, B.TURF), p = w.person(0.5, Y, 0.5), m = w.mobs.add('pegasus', x, Y, 0.5); m.wit!.stays = true; return { w, p, m }; };
/** The same, with a saddle on its back and somebody in that. */
const ridden = (gift: [number, number] = [0, 0]) => { const all = scene(), { p, m } = all; m.owner = 'dummy'; m.saddled = true; m.gift = gift; expect(m.offer(null, p)).toBe(true); return all; };
/** Looks somewhere and goes there. */
const point = (p: Dummy, yaw: number, pitch: number, forward = 1) => { p.steer = { forward, strafe: 0, yaw }; p.gaze = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]; };
const lift = (m: Mob, y: number) => { m.body.put(m.body.x, y, m.body.z); m.body.onGround = false; m.body.fallen = 3; };
/** How far it gets in a second: along x, up, along z. */
const second = (w: Workshop, m: Mob) => { const { x, y, z } = m.body; w.live(20); return [m.body.x - x, m.body.y - y, m.body.z - z] as const; };

describe('a wild pegasus', () => {
  it('is won over by sky apples and nothing else', () => {
    const { p, m } = scene(), trust = m.temper;
    expect([m.accepts(null, p), m.accepts(s('saddle'), p), m.accepts(s('dirt'), p), m.accepts(s('sky_apple'), p)]).toEqual([null, null, null, 'tame']);
    for (const key of ['apple', 'wheat', 'aurora_apple']) for (let i = 0; i < 40; i++) expect(m.offer(s(key), p)).toBe(true); // it is not above eating them
    expect([m.owner, m.temper, m.rider]).toEqual([null, trust, null]);
    expect(p.told.at(-1)).toContain('sky apple');
    p.sneaking = true;
    expect([m.offer(null, p), m.rider]).toEqual([false, null]); // nor does it let anybody climb on
  });
  it('takes one to four of them, about two', () => {
    let all = 0;
    const most: number[] = [0, 0, 0, 0, 0];
    for (let i = 0; i < 300; i++) {
      const { p, m } = scene();
      let n = 0;
      while (m.owner === null) { expect(m.offer(s('sky_apple'), p)).toBe(true); n++; }
      expect([m.owner, p.paid]).toEqual(['dummy', Array(n).fill('one')]);
      expect(p.told.at(-1)).toContain('trusts you now');
      all += n; most[n]!++;
    }
    expect(all / 300).toBeGreaterThan(1.6);
    expect(all / 300).toBeLessThan(2.1);
    expect(Math.min(...most.slice(1, 4))).toBeGreaterThan(10);
  });
  it('flies off from whoever comes too close, and comes down again elsewhere', () => {
    for (const [sneaking, far] of [[false, 9], [true, 4.5]] as const) {
      const { w, p, m } = scene(20.5);
      p.sneaking = sneaking;
      w.live(60);
      p.body.put(m.body.x - far - 0.6, Y, m.body.z);
      for (let i = 0; i < 40; i++) { p.body.put(m.body.x - far - 0.6, Y, m.body.z); w.live(1); expect(mind(m).flies).toBe(false); }
      let high = 0;
      for (let i = 0; i < 40 && !mind(m).flies; i++) { p.body.put(m.body.x - far + 0.6, Y, m.body.z); w.live(1); }
      expect(mind(m).flies).toBe(true);
      w.live(400, () => { high = Math.max(high, m.body.y); });
      expect(high).toBeGreaterThan(Y + 5);
      expect([m.body.onGround, mind(m).flies, p.told.filter((t) => t.includes('sky apple')).length]).toEqual([true, false, 1]);
      expect(apart(m, p)).toBeGreaterThan(14);
      expect(m.hp).toBe(m.full);
    }
  });
  it('is not afraid of people who are not really there, and flies off when somebody strikes it', () => {
    const { w, p, m } = scene();
    p.creative = true;
    w.live(100);
    expect(mind(m).flies).toBe(false);
    m.hurt(2, p, [p.body.x, p.body.z], 0.4);
    expect(mind(m).flies).toBe(true);
  });
  it('comes to whoever holds a sky apple, over the heads of nobody else', () => {
    const { w, p, m } = scene(18.5);
    p.holding = 'apple';
    let near = 99;
    w.live(300, () => { near = Math.min(near, apart(m, p)); });
    expect(near).toBeGreaterThan(6); // it does not care for this one
    m.halt(); m.body.put(18.5, Y, 0.5);
    p.holding = 'sky_apple';
    w.live(200);
    expect(apart(m, p)).toBeLessThan(2.6);
    expect(m.body.y).toBe(Y);
    // it has had one and takes its time before it is afraid again
    m.temper = -200;
    expect([m.offer(s('sky_apple'), p), m.owner]).toEqual([true, null]);
    p.holding = null;
    w.live(300);
    expect(mind(m).flies).toBe(false);
  });
  it('may be led on a rope, and stays on its feet then', () => {
    const { w, p, m } = scene();
    m.owner = 'dummy';
    w.tethers.use(p, m, 'rope');
    let high = 0;
    w.live(300, (i) => { p.body.put(0.5 + i * 0.05, Y, 0.5); high = Math.max(high, m.body.y); });
    expect(apart(m, p)).toBeLessThan(5);
    expect(high).toBeLessThan(Y + 1.3);
  });
});

describe('a visit', () => {
  const SEED = 7, land = new Land(SEED), [X, Z] = [-600, -200], BESIDE = [[0, 0], [0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]] as const;
  const wild = (x = X, z = Z) => { const w = new Workshop(10, B.TURF, land), p = w.person(x + 0.5, land.topSolid(x, z, false) + 1, z + 0.5); return { w, p, comers: w.mobs.comers as unknown as { marvel(q: Dummy): void } }; };
  /** Comes down near somebody it does not mind. Otherwise it might take fright while it grazes, and be in the air again. */
  const come = (w: Workshop, p: Dummy) => { p.creative = true; for (let i = 0; i < 40; i++) { const m = w.mobs.comers.descend(p, X + 30, Z + 10); if (m) return m; } throw new Error('there is no meadow'); };
  it('comes about once in eight sunny days, more often to meadows, and never at night or below ground', () => {
    const { w, p, comers } = wild(), all = 1.5e6, days = 11880 / 4; // five times a second for as long as the sun shines
    let here: number = Biome.Meadow, k = 0;
    (w.world as unknown as { biomeAt: () => number }).biomeAt = () => here;
    w.mobs.comers.descend = () => { k++; return {} as Mob; };
    const came = (n: number) => { k = 0; for (let i = 0; i < n; i++) comers.marvel(p); return k; };
    w.clock = 6000;
    const often = all / came(all) / days;
    expect(often).toBeGreaterThan(6);
    expect(often).toBeLessThan(11);
    here = Biome.Taiga;
    const seldom = all / came(all) / days;
    expect(seldom).toBeGreaterThan(15);
    expect(seldom).toBeLessThan(60);
    here = Biome.Meadow; w.clock = 18000;
    expect(came(all / 5)).toBe(0);
    w.clock = 6000; p.body.y = 40;
    expect(came(all / 5)).toBe(0);
    p.body.y = 70; w.mobs.add('pegasus', X + 40, 70, Z); // one at a time
    expect(came(all / 5)).toBe(0);
  });
  it('finds a place to land nearly everywhere, high up in the fells as well', () => {
    const of = (biome: number) => {
      let n = 0, landed = 0;
      for (let i = 0; i < 4000 && n < 6; i++) {
        const x = Math.round(2200 * Math.cos(i * 2.399) * Math.sqrt(i / 4000)), z = Math.round(2200 * Math.sin(i * 2.399) * Math.sqrt(i / 4000));
        if (land.biomeAt(x, z) !== biome || land.topSolid(x, z, false) < 60) continue;
        const { w, p, comers } = wild(x, z), { chance } = w.rng;
        w.clock = 6000; n++;
        w.rng.chance = (k) => k < 1e-3 || chance.call(w.rng, k); // now, and not once in a blue moon
        comers.marvel(p);
        landed += w.mobs.list.length;
      }
      expect(n).toBe(6);
      return landed;
    };
    for (const biome of [Biome.Meadow, Biome.Blossom, Biome.Alpine]) expect(of(biome), `region ${biome}`).toBeGreaterThan(4);
  }, 30000);
  it('comes down out of the sky, grazes for three days and flies on', () => {
    const { w, p } = wild(), m = come(w, p);
    expect(m.kind).toBe('pegasus');
    expect(m.body.y).toBeGreaterThan(land.topSolid(X, Z, false) + 15);
    expect(apart(m, p)).toBeGreaterThan(25);
    expect(p.told.at(-1)).toContain('out of the sky');
    w.live(600);
    for (let i = 0; i < 40 && !m.body.onGround; i++) w.live(1); // it may be hopping up a step just then
    expect([w.mobs.list.includes(m), mind(m).flies, m.body.onGround, BESIDE.some(([x, z]) => B.SOLID[w.id(Math.floor(m.body.x + x), Math.floor(m.body.y - 0.5), Math.floor(m.body.z + z))])]).toEqual([true, false, true, true]);
    expect([m.save().wit, m.stray]).toEqual([{ until: 3 }, false]);
    w.days = 2;
    w.live(40);
    expect(mind(m).flies).toBe(false);
    w.days = 3;
    const { y } = m.body;
    w.live(100);
    expect(mind(m).flies).toBe(true);
    expect(m.body.y).toBeGreaterThan(y + 8);
    w.live(500);
    expect(w.mobs.list.includes(m)).toBe(false);
  }, 20000);
  it('lasts for good once it has tasted a sky apple', () => {
    const { w, p } = wild(), m = come(w, p);
    w.live(400);
    m.temper = -200;
    m.offer(s('sky_apple'), p);
    expect([m.owner, m.save().wit]).toEqual([null, undefined]);
    w.days = 9;
    p.body.put(X - 30, p.body.y, Z);
    w.live(100);
    expect([w.mobs.list.includes(m), mind(m).flies]).toEqual([true, false]);
  }, 20000);
  it('is over when somebody comes back to that place after days', () => {
    const w = new Workshop(Y - 1, B.TURF), a = w.mobs.add('pegasus', 0.5, Y, 0.5), b = w.mobs.add('pegasus', 9.5, Y, 0.5);
    mind(a).visit([0.5, Y, 0.5]);
    const saved = a.save();
    expect(saved.wit).toEqual({ until: 3 });
    w.days = 2; b.resume(saved);
    expect(b.lost).toBe(false);
    w.days = 5; b.resume(saved);
    expect(b.lost).toBe(true);
  });
});

describe('under a saddle', () => {
  it('goes like a horse as long as nobody takes it into the air', () => {
    const { w, p, m } = ridden();
    expect(m.guided).toBe(true);
    point(p, EAST, 0.1);
    w.live(60);
    const [x, y, z] = second(w, m);
    expect(x).toBeCloseTo(m.top, 0);
    expect([y, Math.abs(z) < 0.01, m.wings!.open < 0.05]).toEqual([0, true, true]);
  });
  it('needs that saddle', () => {
    const { p, m } = scene();
    m.owner = 'dummy';
    expect([m.offer(null, p), m.offer(s('saddle'), p), m.offer(null, p), m.rider === p]).toEqual([false, true, true, true]);
  });
  it('flies exactly where its rider looks, up and down as well', () => {
    for (const yaw of [0, 1, EAST, 3]) for (const pitch of [-1.2, -0.6, -0.2, 0, 0.3, 0.8, 1.3]) {
      const { w, p, m } = ridden();
      lift(m, 120);
      point(p, yaw, pitch);
      w.live(70);
      const way = second(w, m), far = Math.hypot(...way), [gx, gy, gz] = p.gaze, why = `yaw ${yaw}, pitch ${pitch}`;
      expect((way[0] * gx + way[1] * gy + way[2] * gz) / far, why).toBeGreaterThan(0.999); // within three degrees
      expect(far, why).toBeGreaterThan(4.5);
    }
  });
  it('flies at 11 to 16 metres a second, faster than it runs', () => {
    for (const [gift, v] of [[[0, 0], 11], [[255, 0], 16]] as [[number, number], number][]) {
      const { w, p, m } = ridden(gift);
      lift(m, 120);
      point(p, EAST, 0);
      w.live(80);
      expect(second(w, m)[0]).toBeCloseTo(v, 0);
      expect(m.soaring * 20).toBeGreaterThan(m.top);
    }
  });
  it('comes about within two seconds', () => {
    const { w, p, m } = ridden();
    lift(m, 120);
    point(p, EAST, 0);
    w.live(60);
    point(p, EAST - Math.PI * 0.9, 0);
    w.live(40);
    const [x, , z] = second(w, m), [gx, , gz] = p.gaze;
    expect((x * gx + z * gz) / Math.hypot(x, z)).toBeGreaterThan(0.99);
  });
  it('takes off when the key is held, stays where it is without one, and comes down softly with the other', () => {
    const { w, p, m } = ridden(), open: number[] = [];
    point(p, EAST, 0, 0);
    w.live(10);
    p.steer = { ...p.steer!, leap: 1 };
    w.live(60, () => { open.push(m.wings!.open); });
    const top = m.body.y;
    expect(top).toBeGreaterThan(Y + 14);
    expect([m.body.onGround, m.wings!.open > 0.95, open[0]! < 0.5]).toEqual([false, true, true]);
    point(p, EAST, 0, 0);
    w.live(40);
    const { y } = m.body;
    w.live(400);
    expect(m.body.y).toBeCloseTo(y, 1);
    expect(p.body.y).toBeGreaterThan(m.body.y + 0.5); // still in the saddle
    p.steer = { ...p.steer!, sink: true };
    let fast = 0, last = 0;
    for (let i = 0; i < 200 && !m.body.onGround; i++) { w.live(1); last = m.body.y - m.body.py; fast = Math.min(fast, last); }
    expect(m.body.onGround).toBe(true);
    expect([fast < -0.3, last > -0.2]).toEqual([true, true]);
    expect([m.hp, p.hurts]).toEqual([m.full, []]);
    w.live(30);
    expect(m.wings!.open).toBeLessThan(0.05);
  });
  it('takes off at a gallop when its rider looks up, not on every bump', () => {
    const { w, p, m } = ridden();
    point(p, EAST, 0.4);
    w.live(60);
    expect(m.body.y).toBe(Y);
    point(p, EAST, 0.8);
    w.live(60);
    expect(m.body.y).toBeGreaterThan(Y + 8);
  });
  it('lands where its rider points it at the ground, and gallops on', () => {
    const { w, p, m } = ridden([128, 128]);
    lift(m, 60);
    point(p, EAST, -0.6);
    let last = 0, ticks = 0;
    for (; ticks < 300 && !m.body.onGround; ticks++) { w.live(1); last = m.body.y - m.body.py; }
    expect(ticks).toBeLessThan(200);
    expect(last).toBeGreaterThan(-0.25);
    expect([m.hp, p.hurts]).toEqual([m.full, []]);
    w.live(20);
    const [x, y] = second(w, m);
    expect(y).toBe(0);
    expect(x).toBeCloseTo(m.top, 0);
  });
  it('spreads its wings where the ground ends', () => {
    const { w, p, m } = ridden();
    for (let x = -4; x < 14; x++) for (let z = -2; z <= 2; z++) for (let y = Y; y < Y + 30; y++) w.put(x, y, z, B.STONE);
    m.body.put(2.5, Y + 30, 0.5);
    point(p, EAST, 0);
    w.live(80);
    expect(m.body.x).toBeGreaterThan(20);
    expect(m.body.y).toBeGreaterThan(Y + 24);
    // and just the same without anybody on its back
    const n = scene();
    n.m.owner = 'dummy';
    lift(n.m, Y + 40);
    let fast = 0;
    n.w.live(300, () => { fast = Math.min(fast, n.m.body.y - n.m.body.py); });
    expect([n.m.body.y, n.m.hp, fast > -0.6]).toEqual([Y, n.m.full, true]);
  });
  it('goes over what stands in its way, and has room for its rider under a roof', () => {
    const { w, p, m } = ridden();
    for (let y = Y; y < Y + 9; y++) for (let z = -6; z <= 6; z++) w.put(20, y, z, B.STONE);
    lift(m, Y + 3);
    point(p, EAST, 0);
    w.live(100);
    expect(m.body.x).toBeGreaterThan(24);
    const n = ridden();
    for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) n.w.put(x, Y + 6, z, B.STONE);
    point(n.p, EAST, 0, 0);
    n.p.steer = { ...n.p.steer!, leap: 1 };
    n.w.live(100);
    expect(n.m.body.y).toBeGreaterThan(Y + 2);
    expect(n.m.body.y + 2.6).toBeLessThan(Y + 6.01);
  });
  it('stays in the world', () => {
    const { w, p, m } = ridden();
    lift(m, 200);
    point(p, EAST, 1.5);
    w.live(400);
    expect(m.body.y).toBeGreaterThan(235);
    expect(m.body.y).toBeLessThan(251);
    (w.world as unknown as { loaded: (x: number) => boolean }).loaded = (x) => x < 60;
    point(p, EAST, 0);
    w.live(300);
    expect(m.body.x).toBeLessThan(60);
  });
  it('takes off from the water, and swims there like any horse', () => {
    const { w, p, m } = ridden();
    for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) for (let y = Y - 4; y < Y; y++) w.put(x, y, z, B.WATER);
    m.body.put(0.5, Y + 6, 0.5); m.body.onGround = false;
    point(p, EAST, -1.2);
    w.live(60);
    point(p, EAST, 0, 0);
    w.live(100);
    expect(m.body.wet).toBeGreaterThan(0.4);
    p.steer = { ...p.steer!, leap: 1 };
    w.live(60);
    expect(m.body.y).toBeGreaterThan(Y + 8);
    expect(m.body.wet).toBe(0);
  });
  it('lets whoever loses it up there down softly', () => {
    const { w, p, m } = ridden();
    lift(m, 80);
    point(p, EAST, 0);
    w.live(20);
    m.hurt(99, null, null, 0);
    expect([m.dead, m.rider, p.doses]).toEqual([true, null, [['drift', 1]]]);
  });
  it('eats what a horse eats when it is hurt, and only then', () => {
    const { p, m } = scene();
    m.owner = 'dummy';
    expect(m.accepts(s('apple'), p)).toBe(null);
    m.hp = 10;
    for (const [key, hp] of [['wheat', 12], ['apple', 16], ['sky_apple', 40]] as const) { expect([key, m.accepts(s(key), p), m.offer(s(key), p), m.hp]).toEqual([key, 'heal', true, hp]); }
  });
});

describe('whoever rides it', () => {
  /** Presses keys for a while. */
  const press = (g: Play, n: number, how: Partial<Input> = {}) => { for (let i = 0; i < n; i++) { g.tick++; g.player.tick({ ...noInput(), ...how }); g.mobs.tick(); g.rides.tick(); } };
  const mounted = () => { const g = new Play(Y - 1, B.TURF), { player: p } = g, m = g.mobs.add('pegasus', 2.5, Y, 0.5); m.owner = 'fern'; m.saddled = true; expect(m.offer(null, p)).toBe(true); p.yaw = EAST; press(g, 8); return { g, p, m }; };
  it('is told how, takes off with one key, comes down with the other and gets off on the ground alone', () => {
    const { g, p, m } = mounted();
    expect([p.ride instanceof Steed, m.rider === (p as unknown)]).toEqual([true, true]);
    expect(g.said.at(-1)).toMatch(/Space.*where you look.*Shift/);
    press(g, 60, { jump: true });
    expect(m.body.y).toBeGreaterThan(Y + 14);
    p.pitch = 0.5;
    press(g, 60, { forward: 1 });
    expect(m.body.x).toBeGreaterThan(12);
    expect(m.body.y).toBeGreaterThan(Y + 20);
    p.pitch = 0;
    const { y } = m.body;
    press(g, 30, { sneak: true });
    expect([p.ride instanceof Steed, m.body.y < y - 6]).toEqual([true, true]);
    press(g, 200, { sneak: true }); // held all the way down, and beyond
    expect([m.body.y, m.body.onGround, p.ride instanceof Steed]).toEqual([Y, true, true]);
    press(g, 8);
    press(g, 2, { sneak: true });
    expect([p.ride, m.rider, p.health]).toEqual([null, null, 20]);
  });
  it('comes down softly after leaving the game in mid-air', () => {
    const { g, p, m } = mounted();
    expect(p.save().effects).toEqual([]);
    press(g, 80, { jump: true });
    const s = p.save();
    expect([s.effects, s.y > Y + 18, p.has('drift')]).toEqual([[['drift', 1, 600]], true, 0]);
    // back again, with nobody on its back
    m.rider = null;
    p.restore(s);
    p.ride = null;
    press(g, 500);
    expect([p.body.onGround, p.health, p.dead]).toEqual([true, 20, false]);
    expect([m.body.onGround, m.hp]).toEqual([true, m.full]);
  });
  it('hears the wind up there, and flies on with elytra when it is gone', () => {
    const { g, p, m } = mounted();
    p.inv.armor[1] = { key: 'elytra', n: 1 };
    press(g, 40, { forward: 1 });
    expect([m.body.onGround, p.rush]).toEqual([true, expect.closeTo(0, 2)]); // no louder than a horse at a gallop
    press(g, 60, { jump: true, leap: true });
    press(g, 60, { forward: 1 });
    expect(p.rush).toBeCloseTo((m.soaring * m.soaring) / 4, 2);
    expect([p.gliding, p.ride instanceof Steed]).toEqual([false, true]); // that key is for the pegasus as long as they sit on it
    m.hurt(99, null, null, 0);
    press(g, 3);
    expect([p.ride, p.gliding, p.has('drift')]).toEqual([null, false, 1]);
    press(g, 1, { jump: true, leap: true });
    expect([p.gliding, p.body.y > Y + 10]).toEqual([true, true]);
  });
  it('looks at what they fly to: the tilt of its back does not move their eyes', async () => {
    const { perchOf } = await import('../src/entity/rides.ts'), { w, p, m } = ridden();
    lift(m, 100);
    point(p, EAST, 0.7);
    w.live(60);
    const on = perchOf(m, 1, 0);
    expect(Math.abs(on.tip)).toBeGreaterThan(0.25);
    expect(Math.abs(on.nod)).toBeLessThan(0.02);
  });
});

describe('a sky apple', () => {
  it('takes an aurora apple and what only the night and the desert have', () => {
    const made = (heart: string) => craft(['feather', 'gust', 'feather', 'kite_membrane', heart, 'kite_membrane', 'feather', null, 'feather'], 3)?.out;
    expect([made('aurora_apple'), made('apple')]).toEqual(['sky_apple', undefined]);
    expect(ITEMS.get('sky_apple')).toMatchObject({ always: true, dose: [{ effect: 'drift' }] });
    expect(SPECIES.pegasus.bait![0]).toEqual(['sky_apple']);
  });
  it('can be had in peaceful worlds as well, where nobody leaves a gust behind', () => {
    const sold = Array.from({ length: 256 }, (_, i) => trades('pedlar', i / 255).some((t) => t.get.key === 'gust')).filter(Boolean).length;
    expect(sold).toBeGreaterThan(20); // not every pedlar has one
    expect(sold).toBeLessThan(100);
  });
});
