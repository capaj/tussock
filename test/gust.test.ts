import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Mob } from '../src/entity/mobs.ts';
import { Ride, Steed } from '../src/entity/rides.ts';
import { thrown } from '../src/entity/things.ts';
import { noInput, type Input } from '../src/game/player.ts';
import { Pen, STATE, putPerson } from '../src/net/wire.ts';
import type { Guest } from '../src/server/guest.ts';
import { hire } from '../src/server/hire.ts';
import { Realm, type RealmOptions } from '../src/server/realm.ts';
import * as B from '../src/world/blocks.ts';
import { ID, PIECE, read } from '../src/world/furniture.ts';
import { WorkerPool } from '../src/world/pool.ts';
import { network, person } from './computer.ts';
import { Play, Workshop } from './workshop.ts';

const DOWN = -Math.PI / 2;
/** A player with sixteen wind charges in the right hand, who looks at their feet. */
function thrower(soil: number = B.STONE) {
  const g = new Play(10, soil), p = g.player;
  p.mode = 'survival';
  g.hands({ key: 'gust', n: 16 }, null);
  g.act(10);
  p.yaw = 0; p.pitch = DOWN;
  return g;
}
/** One tick for somebody who plays alone, in the order of the real game. */
const tick = (g: Play, press = false, input: Partial<Input> = {}) => { const u = g.use; u.useHeld = press; if (press) u.usePressed = true; g.tick++; g.player.tick({ ...noInput(), ...input }); u.tick(); g.mobs.tick(); g.things.tick(); };
/** So many ticks in which `act` is done, and how much life that costs, before anything heals again. */
function cost(g: Play, n: number, act: (i: number) => void) { const { player: p } = g, whole = p.health; let least = whole; for (let i = 0; i < n; i++) { act(i); least = Math.min(least, p.health); } return whole - least; }
/** Throws one `wait` ticks after jumping, before it if that is less than nothing, or without a jump. How high it takes them, how many ticks they are up there, and what it costs them. */
function leap(g: Play, wait: number | null) {
  const { body: b } = g.player, y = b.y, jump = Math.max(0, -(wait ?? 0));
  let high = 0, up = 0;
  const lost = cost(g, 80, (i) => { tick(g, i === Math.max(0, wait ?? 0), { jump: wait !== null && i >= jump && i < jump + 3 }); high = Math.max(high, b.y - y); if (!b.onGround) up++; });
  return { high, up, lost };
}
const left = (g: Play) => g.has('gust');

describe('a wind charge at one\'s own feet', () => {
  it('carries six blocks up, nine with a jump, and nobody is hurt when they come down', () => {
    for (const [wait, from, to] of [[null, 6, 6.3], [0, 8.8, 9.3], [1, 6.7, 7.2]] as const) {
      const g = thrower(), { high, lost } = leap(g, wait);
      expect([wait, high > from && high < to, lost, left(g)]).toEqual([wait, true, 0, 15]);
      expect(g.player.body.onGround).toBe(true);
      expect(g.heard.filter((k) => k === 'gust')).toHaveLength(1);
    }
  });
  it('a jump never takes anything away from it, whichever comes first', () => {
    const bare = leap(thrower(), null).high;
    for (let i = 1; i < 9; i++) expect([i, leap(thrower(), -i).high > bare - 0.05]).toEqual([i, true]);
    expect(leap(thrower(), -1).high).toBeGreaterThan(9);
    for (let i = 0; i < 9; i++) expect([i, leap(thrower(), i).high > 3]).toEqual([i, true]);
  });
  it('nor does the leap of an animal that they ride', () => {
    for (let late = 0; late < 4; late++) {
      const g = thrower(), { player: p } = g, m = g.mobs.add('horse', 0.5, 11, 0.5);
      let high = 0;
      m.owner = 'fern'; m.saddled = true;
      g.rides.mount(m.seat, p);
      for (let i = 0; i < 60; i++) { tick(g, i === 15, { jump: i > 0 && i < 15 + late }); g.rides.tick(); high = Math.max(high, m.body.y - 11); }
      expect([late, high > 5]).toEqual([late, true]);
    }
  });
  it('does so on any ground, however high it is', () => {
    for (const soil of [B.PATH, B.TILLED, B.voxel(B.SLABS[0]!, 0), B.voxel(B.SLABS[0]!, 1)]) { const { high, lost } = leap(thrower(soil), null); expect([soil, high, lost]).toEqual([soil, expect.closeTo(6.08, 1), 0]); }
  });
  it('nobody sinks into a field that they come down on', () => {
    const g = thrower(B.TILLED);
    expect(g.player.body.y).toBeLessThan(11);
    leap(g, null);
    expect([g.id(0, 10, 0), g.player.body.y, g.player.body.onGround]).toEqual([B.DIRT, 11, true]);
  });
  it('bursts on the ground and not in the grass or the flowers on it', () => {
    const bare = leap(thrower(B.TURF), null).high;
    for (const id of [B.TALLGRASS, B.FERN, B.FLOWER]) { const g = thrower(B.TURF); g.put(0, 11, 0, id); expect([id, leap(g, null).high]).toEqual([id, expect.closeTo(bare, 1)]); expect(g.id(0, 11, 0)).toBe(id); }
  });
  it('protects from the fall back to where it took hold of them, and from nothing below', () => {
    const fall = (deep: number) => {
      const g = thrower(), { player: p } = g;
      for (let y = 10; y > 10 - deep; y--) for (let i = 1; i < 4; i++) for (let j = -1; j < 2; j++) g.world.set(i, y, j, 0);
      let high = 0;
      const lost = cost(g, 100, (i) => { tick(g, i === 0); high = Math.max(high, p.body.y); if (i === 10) p.body.x += 2; }); // a step to the side, over the pit
      expect([p.body.onGround, Math.round(p.body.y), high > 17]).toEqual([true, 11 - deep, true]);
      return lost;
    };
    expect([0, 3, 5, 8].map(fall)).toEqual([0, 0, 2, 5]); // as if they had simply stepped into it
  });
  it('protects only until they have footing again', () => {
    const g = thrower(), { player: p } = g;
    expect(leap(g, null).lost).toBe(0);
    p.body.y += 8; p.body.fallen = 0;
    expect(cost(g, 40, () => { tick(g); })).toBe(5);
    // water is footing as well
    p.health = 20;
    for (let y = 11; y < 14; y++) g.put(0, y, 0, B.WATER);
    for (let i = 0; i < 4; i++) tick(g);
    p.shove(0, 1.1, 0, true);
    for (let i = 0; i < 40; i++) { expect(p.body.lofted).toBeLessThan(20); tick(g); } // but nobody has it who has just been blown off
    for (let i = 0; i < 40 && !p.body.wet && !p.body.onGround; i++) tick(g);
    tick(g);
    expect(p.body.lofted).toBe(Infinity);
  });
  it('protects nobody who is suddenly somewhere else', () => {
    const g = thrower(), { player: p } = g;
    for (let i = 0; i < 9; i++) tick(g, i === 0);
    expect(p.body.lofted).toBe(11);
    p.body.put(4.5, 21, 0.5);
    expect(cost(g, 60, () => { tick(g); })).toBe(7);
  });
  it('climbing a ladder ends it, and being blown past one does not', () => {
    const wall = (tall: number) => { const g = thrower(); for (let y = 11; y < 11 + tall; y++) { g.put(0, y, -1, B.STONE); g.put(0, y, 0, B.voxel(B.LADDER, 0)); } return g; };
    const past = wall(3), { body: b } = past.player;
    let high = 0;
    expect(cost(past, 90, (i) => { tick(past, i === 0); high = Math.max(high, b.y - 11); if (i === 12) b.x += 3; })).toBe(0); // to the side, away from the ladder
    expect([high > 5, b.onGround, b.x > 3]).toEqual([true, true, true]);
    for (const gust of [false, true]) {
      const g = wall(17), { body: c } = g.player;
      let off = 0;
      const lost = cost(g, 260, (i) => { if (off || c.y > 26) off++; tick(g, gust && i === 0, !off ? { forward: 1 } : off < 8 ? { forward: -1, jump: true } : {}); });
      expect([gust, off > 40, c.onGround, lost > 11]).toEqual([gust, true, true, true]);
    }
  });
  it('saves whoever falls, however fast, if it bursts right before the ground', () => {
    const fall = (deep: number, at: number) => { const g = thrower(), { body: b } = g.player; let end = 0; b.put(0.5, 11 + deep, 0.5); return { lost: cost(g, 160, (i) => { tick(g, i === at); if (b.onGround) end ||= i; }), end }; };
    for (const deep of [12, 23, 60, 100]) { const { lost, end } = fall(deep, -1); expect([deep, lost, fall(deep, end - 2).lost]).toEqual([deep, Math.min(20, deep - 3), 0]); }
  });
  it('another one that bursts beside them up there counts from there', () => {
    const g = thrower(), { player: p } = g, { body: b } = p;
    for (let i = 0; i < 9; i++) tick(g, i === 0);
    const at = b.y;
    expect(at).toBeGreaterThan(15);
    g.puff(b.x, b.y - 0.1, b.z, p);
    expect(b.lofted).toBe(at);
    let high = 0;
    const lost = cost(g, 100, () => { tick(g); high = Math.max(high, b.y); });
    expect([high - at > 5, b.onGround, lost]).toEqual([true, true, Math.ceil(at - 11 - 3)]);
  });
  it('takes a horse along that they sit on, and does not hurt it', () => {
    const g = thrower(), { player: p } = g, m = g.mobs.add('horse', 0.5, 11, 0.5);
    m.owner = 'fern'; m.saddled = true;
    expect(g.rides.mount(m.seat, p)).toBe(true);
    const go = (press: boolean) => { tick(g, press); g.rides.tick(); };
    for (let i = 0; i < 20; i++) go(false);
    const { hp } = m;
    let high = 0;
    const lost = cost(g, 80, (i) => { go(i === 0); high = Math.max(high, m.body.y - 11); });
    expect([high > 5, m.hp, lost, m.body.onGround, p.ride instanceof Steed, left(g)]).toEqual([true, hp, 0, true, true, 15]);
    // and nobody is hurt who gets off up there
    let from = 0;
    expect(cost(g, 100, (i) => { if (i === 16) { from = m.body.y - 11; g.rides.alight(p); } go(i === 0); })).toBe(0);
    expect([from > 4, p.ride, p.body.onGround, p.body.y, m.hp]).toEqual([true, null, true, 11, hp]);
  });
  it('saves whoever falls in the saddle too, and the animal with them', () => {
    const fall = (kind: 'horse' | 'pig', deep: number, at: number) => {
      const g = thrower(), { player: p } = g, m = g.mobs.add(kind, 0.5, 11, 0.5), { hp, body: b } = m;
      let end = 0;
      m.owner = 'fern'; m.saddled = true;
      g.rides.mount(m.seat, p); g.rides.tick();
      b.put(0.5, 11 + deep, 0.5); b.onGround = false;
      const lost = cost(g, 120, (i) => { tick(g, i === at); g.rides.tick(); if (b.onGround) end ||= i; });
      return { lost, hurt: hp - m.hp, end };
    };
    for (const kind of ['horse', 'pig'] as const) for (const deep of [12, 23, 60]) { const bare = fall(kind, deep, -1); expect([kind, deep, bare.lost > 2, bare.hurt > 2, fall(kind, deep, bare.end - 3)]).toEqual([kind, deep, true, true, expect.objectContaining({ lost: 0, hurt: 0 })]); }
  });
  it('does not protect an animal with wings for ever', () => {
    const g = thrower(), { player: p } = g, m = g.mobs.add('pegasus', 0.5, 11, 0.5), go = (n: number) => { for (let i = 0; i < n; i++) { tick(g); g.rides.tick(); } };
    m.owner = 'fern'; m.saddled = true;
    g.rides.mount(m.seat, p);
    go(20);
    g.puff(m.body.x, 11.25, m.body.z, null);
    go(10);
    expect([m.body.y > 13, m.body.lofted]).toEqual([true, 11]);
    go(300);
    expect([m.body.onGround, m.body.lofted]).toEqual([true, Infinity]);
  });
  it('sixteen of them can be thrown at two a second, and they fly through the air in a straight line', () => {
    const g = thrower();
    g.player.pitch = 0;
    const way = new Map<number, number>();
    for (let i = 0; i < 40; i++) { tick(g, true); for (const a of g.things.shots) { expect(a.vy).toBe(way.get(a.id) ?? a.vy); way.set(a.id, a.vy); } }
    expect([left(g), way.size]).toEqual([12, 4]);
  });
});

describe('a wind charge next to others', () => {
  const pig = (w: Workshop, kind: 'pig' | 'wolf' = 'pig', owner: string | null = null) => { const m = w.mobs.add(kind, 0.5, 11, 0.5); m.owner = owner; w.live(5); m.body.put(0.5, 11, 0.5); return m; };
  const flight = (w: Workshop, m: Mob) => { let high = 0; const hp = m.hp; w.live(80, () => { high = Math.max(high, m.body.y - 11); }); return { high, lost: hp - m.hp }; };
  it('throws up creatures, which fall like from anywhere else, unless they belong to somebody', () => {
    for (const [owner, hurts] of [[null, true], ['fern', false]] as const) {
      const w = new Workshop(10), who = w.person(20.5, 11, 0.5), m = pig(w, 'wolf', owner);
      w.puff(0.5, 11.25, 0.5, who);
      const { high, lost } = flight(w, m);
      expect([owner, high > 5, lost > 0]).toEqual([owner, true, hurts]);
    }
  });
  it('pushes the harder the closer they are, away from it, and nobody more than two and a half blocks away', () => {
    const w = new Workshop(10), pushes: number[][] = [], who = w.person(0.5, 11, 0.5);
    who.shove = ((...v: number[]) => { pushes.push(v); }) as () => void;
    const at = (d: number) => { pushes.length = 0; w.puff(0.5 - d, 11.25, 0.5, null); return pushes[0]; };
    const near = at(0.5)!, far = at(1.5)!;
    expect([near[0]! > 0, near[1]! > far[1]!, Math.abs(near[2]!) < 1e-9, near[3]]).toEqual([true, true, true, true]);
    expect(at(2.6)).toBeUndefined();
    who.flying = true;
    expect(at(0.5)).toBeUndefined();
  });
  it('a wall in between keeps the wind off', () => {
    const w = new Workshop(10), who = w.person(1.6, 11, 0.5);
    let n = 0;
    who.shove = () => { n++; };
    for (let y = 11; y < 14; y++) for (let z = -3; z < 4; z++) w.put(0, y, z, B.STONE);
    w.puff(-0.25, 11.25, 0.5, null);
    expect(n).toBe(0);
  });
  it('takes along lit TNT, blocks that fall, experience and arrows, but nothing that lies around', () => {
    const w = new Workshop(10), { things } = w;
    w.person(30.5, 11, 0.5);
    things.prime(1, 11, 0, 80); things.fall(1, 13, 0, B.SAND); things.shed(1.5, 11, 0.5, 1);
    things.shoot({ kind: 'arrow', x: 1.5, y: 11.6, z: 0.5, vx: -1, vy: 0, vz: 0, by: null, damage: 2, keep: false });
    const sticks = things.shoot({ kind: 'arrow', x: 1.5, y: 11.1, z: 0.5, vx: 0, vy: -1, vz: 0, by: null, damage: 2, keep: false });
    sticks.stuck = true;
    const lies = things.drop(1.2, 11, 0.5, { key: 'coal', n: 1 }, [0, 0, 0]), [tnt, sand] = things.falling, orb = things.orbs[0]!, a = things.shots[0]!;
    for (const m of [tnt!.m, sand!.m, orb.m]) { m.put(1.5, m.y, 0.5); }
    sand!.m.y = 11.4;
    w.puff(0.5, 11.25, 0.5, null);
    expect([tnt!.m.vx, tnt!.m.vy, tnt!.fuse]).toEqual([expect.closeTo(0.675, 2), expect.closeTo(-0.169, 2), 80]); // it slides and does not hop
    expect([sand!.m.vx > 0.4, sand!.m.vy > 0.3, orb.m.vx > 0.5, a.vx > -0.6, lies.m.vx, lies.m.vy, sticks.vx, sticks.vy]).toEqual([true, true, true, true, 0, 0, 0, -1]);
    // sand comes down where it has been blown
    let at: number[] = [];
    w.world.set = ((x: number, y: number, z: number, v: number) => { if (v === B.SAND) at = [x, y, z]; return true; }) as typeof w.world.set;
    w.run(40);
    expect([at[0]! > 3, at[1], at[2], tnt!.m.x > 3, tnt!.m.y]).toEqual([true, 11, 0, true, 11]);
    // a dust devil moves none of that
    const { vx } = orb.m;
    w.puff(orb.m.x - 0.5, orb.m.y, orb.m.z, w.mobs.add('dust_devil', 20.5, 11, 0.5));
    expect(orb.m.vx).toBe(vx);
  });
  it('bursts on lit TNT and blows it away', () => {
    const w = new Workshop(10), who = w.person(0.5, 11, 4.5);
    w.things.prime(0, 11, 0, 80);
    const { m } = w.things.falling[0]!;
    w.run(20);
    m.put(0.5, 11, 0.5);
    w.things.shoot({ ...thrown({ key: 'gust', n: 1 }, false), x: 0.5, y: 11.5, z: 4, vx: 0, vy: 0, vz: -1.5, by: who });
    w.run(30);
    expect([w.things.shots, w.heard.filter((k) => k === 'gust').length, m.z < -0.5, m.x]).toEqual([[], 1, true, expect.closeTo(0.5, 1)]);
  });
  it('flies through End Crystals, and as fast in the water as in the air', () => {
    const w = new Workshop(10), cracked: number[] = [];
    w.sim.gates.crack = (x: number) => { cracked.push(x); };
    w.put(3, 10, 0, B.OBSIDIAN); w.put(3, 11, 0, B.END_CRYSTAL);
    for (let x = 5; x < 12; x++) for (let z = -1; z < 2; z++) for (let y = 11; y < 13; y++) w.put(x, y, z, B.WATER);
    w.things.shoot({ ...thrown({ key: 'gust', n: 1 }, false), x: 0.5, y: 11.5, z: 0.5, vx: 1.5, vy: 0, vz: 0, by: null });
    w.run(6);
    expect([w.things.shots.map((a) => [a.x, a.y, a.vx]), cracked]).toEqual([[[9.5, 11.5, 1.5]], []]);
  });
  it('one that a dust devil sends can be struck back, and is then as good as thrown, but nobody strikes those of people', () => {
    const g = thrower(), { player: p, use: u } = g, devil = g.mobs.add('dust_devil', 40.5, 11, 0.5), other = g.person(30.5, 11, 0.5);
    g.mobs.list = []; // it does not get to send any others
    p.pitch = 0;
    door(g, 0, 11, -13);
    /** One comes flying, and they strike at it once it is close. */
    const strike = (by: Mob | Play['player'] | typeof other | null) => {
      const a = g.things.shoot({ kind: 'gust', x: 0.5, y: p.eyeY, z: -7, vx: 0, vy: 0, vz: 1, by, damage: 1, keep: false, push: 0.9 });
      for (let i = 0; i < 9 && a.z < -2.5; i++) tick(g);
      u.digPressed = true;
      tick(g);
      const { vz } = a, struck = a.by === p && by !== p;
      if (!struck) g.things.shots = [];
      for (let i = 0; i < 12; i++) tick(g);
      expect([g.things.shots, p.health]).toEqual([[], 20]);
      return [struck, Math.round(vz * 10) / 10, open(g, 0, 11, -13)];
    };
    expect([p, other, null].map((by) => strike(by))).toEqual(Array(3).fill([false, 1, false]));
    expect(strike(devil)).toEqual([true, -1.5, true]);
  });
  it('the wind of a dust devil is as it was, and does not break anybody\'s fall', () => {
    const w = new Workshop(10), who = w.person(0.5, 11, 0.5), devil = w.mobs.add('dust_devil', 9.5, 11, 0.5), got: unknown[][] = [];
    who.shove = ((...v: unknown[]) => { got.push(v); }) as () => void;
    w.puff(0.5, 11, 0.5, devil);
    w.puff(-1.5, 11, 0.5, devil);
    const k = 1 - 0.4 / 3.4, d = Math.hypot(2, 0.4), j = 1 - d / 3.4;
    expect(got[0]).toEqual([0, expect.closeTo(0.35 * k + 0.5 * k, 6), 0, false]);
    expect(got[1]).toEqual([expect.closeTo((2 / d) * j * 0.7, 6), expect.closeTo(0.35 * j + 0.5 * j * (0.4 / d), 6), 0, false]);
  });
});

/** Puts up a door two blocks high. */
const door = (g: Workshop, x: number, y: number, z: number, id: number = B.DOOR, s = 0) => { g.put(x, y, z, id, s); g.put(x, y + 1, z, id, s | 8); };
/** Is that open, or switched on? */
const open = (g: Workshop, x: number, y: number, z: number) => (g.state(x, y, z) & 4) !== 0, on = (g: Workshop, x: number, y: number, z: number) => (g.state(x, y, z) & 8) !== 0;
/** The state of a lever or a button that stands on the ground. */
const GROUND = 2;
const NOISES = ['doorOpen', 'doorShut', 'switchOn', 'switchOff', 'hiss'], noises = (l: string[]) => l.splice(0).filter((k) => NOISES.includes(k));

describe('a wind charge and the house around it', () => {
  it('opens every door, hatch and gate, and the next one shuts it again', () => {
    for (const id of [...B.DOORS, ...B.HATCHES, ...B.GATES]) {
      const g = new Workshop(10), moves = !B.LOCKED.has(id);
      if (B.DOORS.has(id)) door(g, 1, 11, 0, id, 1); else g.put(1, 11, 0, id, 1);
      for (const now of [true, false, true]) {
        g.rattle(0.5, 11.25, 0.5);
        expect([B.keyOf(id), open(g, 1, 11, 0), g.state(1, 11, 0) & 3]).toEqual([B.keyOf(id), moves && now, 1]);
        if (B.DOORS.has(id)) expect(g.state(1, 12, 0)).toBe(g.state(1, 11, 0) | 8);
        expect(noises(g.heard)).toEqual(moves ? [now ? 'doorOpen' : 'doorShut'] : []);
      }
    }
  });
  it('leaves alone what a signal holds', () => {
    const g = new Workshop(10);
    door(g, 1, 11, 0); g.put(1, 11, -1, B.THRUM_BLOCK); g.put(0, 11, 1, B.TRAPDOOR); g.put(0, 11, 2, B.THRUM_BLOCK);
    g.run(3);
    expect([open(g, 1, 11, 0), open(g, 0, 11, 1)]).toEqual([true, true]);
    noises(g.heard);
    g.rattle(0.5, 11.25, 0.5);
    g.run(3);
    expect([open(g, 1, 11, 0), open(g, 0, 11, 1), noises(g.heard)]).toEqual([true, true, []]);
  });
  it('pulls a lever to and fro, presses a button only once, and blows candles out', () => {
    const g = new Workshop(10), candles = ID.candles!, burns = () => read(PIECE[candles]!, g.state(1, 11, 1)).on, blow = () => { g.rattle(0.5, 11.25, 0.5); return [on(g, 1, 11, 0), on(g, 0, 11, 1), burns(), noises(g.heard).sort()]; };
    g.put(1, 11, 0, B.LEVER, GROUND); g.put(0, 11, 1, B.STONE_BUTTON, GROUND); g.put(1, 11, 1, candles, 0b111); g.put(0, 11, -1, ID.table_lamp!, 1);
    expect([burns(), read(PIECE[candles]!, 0b111).more]).toEqual([true, 3]);
    expect(blow()).toEqual([true, true, false, ['hiss', 'switchOn', 'switchOn']]);
    expect(read(PIECE[candles]!, g.state(1, 11, 1)).more).toBe(3);
    expect(blow()).toEqual([false, true, false, ['switchOff']]);
    expect(g.state(0, 11, -1)).toBe(1); // a lamp has nothing to blow out
    g.run(30); // the button comes out again by itself
    expect([on(g, 0, 11, 1), noises(g.heard)]).toEqual([false, ['switchOff']]);
  });
  it('so a lever or a button opens what is of iron', () => {
    for (const id of [B.LEVER, B.WOOD_BUTTON]) {
      const g = new Workshop(10);
      door(g, 1, 11, 0, B.IRON_DOOR); g.put(1, 11, -1, id, GROUND);
      g.rattle(0.5, 11.25, -0.5);
      g.run(3);
      expect([id, open(g, 1, 11, 0)]).toEqual([id, true]);
    }
  });
  it('reaches through walls, but not far', () => {
    for (const [off, way] of [[0.2, true], [1.2, true], [1.9, false], [2.6, false]] as const) for (let i = 0; i < 8; i++) {
      const g = new Workshop(10);
      door(g, 3, 11, 0);
      for (let y = 11; y < 14; y++) for (let z = -2; z < 3; z++) g.put(2, y, z, B.STONE);
      g.rattle(3 - off, 11.25, 0.5);
      expect([off, open(g, 3, 11, 0)]).toEqual([off, way]);
    }
    for (let i = 0; i < 8; i++) {
      const g = new Workshop(10);
      door(g, 3, 11, 0);
      for (let y = 9; y < 16; y++) for (let z = -4; z < 5; z++) g.put(2, y, z, B.ROOTROCK); // nothing gets through that
      g.rattle(1.8, 11.25, 0.5);
      expect(open(g, 3, 11, 0)).toBe(false);
    }
  });
  it('moves a door by its lower half', () => {
    for (const [y, way] of [[13.2, true], [14, false]] as const) { const g = new Workshop(10); door(g, 1, 11, 0); g.rattle(0.9, y, 0.5); expect([y, open(g, 1, 11, 0), open(g, 1, 12, 0)]).toEqual([y, way, way]); }
  });
  it('whoever throws it opens the door in front of them, and a dust devil does not', () => {
    const g = thrower(), { player: p } = g;
    door(g, 0, 11, -9); // farther away than a hand reaches
    p.pitch = 0;
    tick(g, true);
    for (let i = 0; i < 9; i++) tick(g);
    expect([open(g, 0, 11, -9), open(g, 0, 12, -9), left(g)]).toEqual([true, true, 15]);
    const w = new Workshop(10), devil = w.mobs.add('dust_devil', 5.5, 11, 0.5);
    door(w, 0, 11, -3);
    for (const [by, now] of [[devil, false], [null, true]] as const) {
      w.things.shoot({ kind: 'gust', x: 0.5, y: 11.5, z: 0.5, vx: 0, vy: 0, vz: -1, by, damage: 1, keep: false });
      w.run(6);
      expect([open(w, 0, 11, -3), w.heard.includes('gust')]).toEqual([now, true]);
    }
  });
});

describe('a wind charge next to boats and carts', () => {
  const Y = 11;
  /** Rails from west to east, with a cart on them. */
  const line = () => { const w = new Workshop(10); for (let x = -40; x <= 40; x++) w.put(x, Y, 0, B.RAIL, 1); const r = w.rides.launch('cart', 0.5, Y + 0.06, 0.5, 0)!; w.run(5); return { w, r }; };
  it('throws them as fast, as far and as high as in the original', () => {
    // how far away it bursts, how fast that makes them, sideways and upwards, how far they get, and how high
    for (const [kind, how] of [['oak_boat', [[0.5, 0.794, 0.496, 4.4, 2.83], [1, 0.664, 0.208, 2.8, 0.44], [1.5, 0.438, 0.091, 1.2, 0.06], [2, 0.193, 0.03, 0.3, 0]]], ['cart', [[0.5, 0.77, 0.531, 2.1, 0.74], [1, 0.658, 0.227, 1.2, 0.15], [1.5, 0.436, 0.1, 0.75, 0.03], [2, 0.193, 0.033, 0.2, 0]]]] as const) for (const [d, vx, vy, far, high] of how) {
      const w = new Workshop(10), r = w.rides.launch(kind, 0.5, Y, 0.5, 0)!, { m } = r;
      let up = 0;
      w.run(5);
      w.puff(0.5 - d, Y + 0.25, 0.5, null);
      expect([kind, d, m.vx, m.vy, m.vz]).toEqual([kind, d, expect.closeTo(vx, 2), expect.closeTo(vy, 2), 0]);
      w.run(150, () => { up = Math.max(up, m.y - Y); });
      expect([kind, d, m.x - 0.5, up, m.y, w.rides.list, r.harm]).toEqual([kind, d, expect.closeTo(far, 0.7), expect.closeTo(high, 1.5), Y, [r], 0]);
    }
  });
  it('moves boats on the water as well', () => {
    const w = new Workshop(10);
    for (let x = -5; x < 25; x++) for (let z = -5; z < 6; z++) w.put(x, 10, z, B.WATER);
    const { m } = w.rides.launch('oak_boat', 0.5, Y, 0.5, 0)!;
    w.run(20);
    const { y } = m;
    w.puff(-0.4, y + 0.05, 0.5, null);
    w.run(100);
    expect([m.x > 4, m.y, m.lofted]).toEqual([true, expect.closeTo(y, 1), Infinity]); // whoever rows it falls as hard as ever again
  });
  it('sends a cart along its rails and never off them, with all its might from wherever it comes', () => {
    for (const [dx, dz, way] of [[-1, 0, 1], [1, 0, -1], [0.3, 0.8, -1], [-0.3, 0.8, 1]] as const) {
      const { w, r } = line(), { m } = r;
      w.puff(0.5 + dx, Y + 0.3, 0.5 + dz, null);
      expect([dx, dz, Math.abs(r.v) > 0.55, m.vx, m.vy, m.vz]).toEqual([dx, dz, true, 0, 0, 0]);
      let fast = 0;
      w.run(150, () => { fast = Math.max(fast, Math.abs(m.x - m.px)); });
      expect([dx, dz, (m.x - 0.5) * way > 11 && (m.x - 0.5) * way < 17, m.z, r.rail !== null, fast, r.v]).toEqual([dx, dz, true, 0.5, true, expect.closeTo(0.4, 6), expect.closeTo(0, 1)]); // no faster than it ever goes, but for longer
    }
    const { w, r } = line();
    for (let i = 0; i < 9; i++) w.puff(r.m.x + 0.6, Y + 0.3, 0.5, null);
    expect(Math.abs(r.v)).toBe(2);
  });
  it('one that comes off its rails still has all of its speed, and only the ground takes it away', () => {
    for (const end of [true, false]) {
      const { w, r } = line(), { m } = r;
      for (let x = -40; x <= 40; x++) if (!end || Math.abs(x) > 2) w.put(x, Y, 0, 0); // they end there, or they are gone altogether
      r.v = 0.3;
      for (let i = 0; i < 40 && end && r.rail; i++) w.run(1);
      const from = m.x, v = end ? Math.abs(m.vx) : 0.3;
      w.run(40);
      expect(Math.abs(m.x - from) / v).toBeCloseTo(3.755, 2);
    }
  });
  it('bursts on one that it hits, but not on the one its thrower sits in', () => {
    const { w, r } = line(), who = w.person(8.5, Y, 0.5), shot = (key: 'gust' | 'snowball', up: number) => { w.things.shoot({ ...thrown({ key, n: 1 }, false), x: 5.5, y: Y + up, z: 0.5, vx: -1.5, vy: 0, vz: 0, by: who }); };
    shot('snowball', 0.7);
    let far = 9;
    w.run(12, () => { for (const a of w.things.shots) far = Math.min(far, a.x); });
    expect([w.things.shots, r.v, r.harm, far < -1, w.heard.includes('gust')]).toEqual([[], 0, 0, true, false]); // which flies past
    shot('gust', 0.4);
    w.run(5);
    expect([w.things.shots, r.m.x < 0, w.heard.filter((k) => k === 'gust').length]).toEqual([[], true, 1]);
    const boat = w.rides.launch('oak_boat', 0.5, Y, 8.5, 0)!;
    expect(w.rides.mount(boat, who)).toBe(true);
    w.run(3);
    w.things.shoot({ ...thrown({ key: 'gust', n: 1 }, false), x: 0.5, y: who.eyeY - 0.1, z: 8.5, vx: 0, vy: 0, vz: -1.5, by: who });
    w.run(3);
    expect([w.things.shots.length, boat.m.x, boat.m.z]).toEqual([1, 0.5, 8.5]);
    w.things.shots = [];
    w.things.shoot({ ...thrown({ key: 'gust', n: 1 }, false), x: 1.15, y: Y + 0.3, z: 18.5, vx: 0, vy: 0, vz: -1, by: who }); // from far away it is like any other, and right beside them
    w.run(12);
    expect([w.things.shots.length, boat.m.z < 8]).toEqual([0, true]);
  });
  it('hurts one that it hits as little as anybody else, and only five at once break it, or one of somebody who can build whatever they like', () => {
    const hit = (n: number, creative = false) => {
      const w = new Workshop(10), who = w.person(0.5, Y, 4.5), r = w.rides.launch('oak_boat', 0.5, Y, 0.5, 0)!;
      who.creative = creative;
      w.run(5);
      for (let i = 0; i < n; i++) w.things.shoot({ ...thrown({ key: 'gust', n: 1 }, false), x: 0.5, y: Y + 0.3, z: 2.5, vx: 0, vy: 0, vz: -1.5, by: who });
      w.run(1);
      return [w.rides.list.includes(r), r.harm, w.things.drops.map((d) => d.s.key)];
    };
    expect([1, 4, 5].map((n) => hit(n))).toEqual([[true, 9, []], [true, 39, []], [false, 50, ['oak_boat']]]);
    expect(hit(1, true)).toEqual([false, 10, []]);
    // and whoever sits in it is not hit as well
    const w = new Workshop(10), who = w.person(0.5, Y, 4.5), sits = w.person(0.5, Y, 0.5), r = w.rides.launch('oak_boat', 0.5, Y, 0.5, 0)!;
    w.rides.mount(r, sits);
    w.run(5);
    w.things.shoot({ ...thrown({ key: 'gust', n: 1 }, false), x: 0.5, y: Y + 0.5, z: 1.9, vx: 0, vy: 0, vz: -1.5, by: who });
    w.run(1);
    expect([r.harm, sits.hurts]).toEqual([9, []]);
  });
  it('takes up whoever rows, together with the boat, and nobody is hurt when they come down, in it or without it', () => {
    for (const out of [-1, 14]) {
      const g = thrower(), { player: p } = g, r = g.rides.launch('oak_boat', 0.5, Y, 0.5, 0)!, go = (press: boolean) => { tick(g, press); g.rides.tick(); };
      expect(g.rides.mount(r, p)).toBe(true);
      for (let i = 0; i < 5; i++) go(false);
      let high = 0, from = 0;
      const lost = cost(g, 140, (i) => { if (i === out) { from = r.m.y - Y; g.rides.alight(p); } go(i === 0); high = Math.max(high, r.m.y - Y); });
      expect([out, high > 6, lost, r.m.onGround, r.m.lofted, p.body.onGround, p.ride, left(g)]).toEqual([out, true, 0, true, Infinity, true, out < 0 ? r : null, 15]);
      if (out > 0) expect(from).toBeGreaterThan(6);
    }
    // whoever simply falls out of one that high up is hurt as from anywhere else
    const g = thrower(), { player: p } = g, r = g.rides.launch('oak_boat', 0.5, Y + 12, 0.5, 0)!;
    g.rides.mount(r, p);
    tick(g); g.rides.tick();
    g.rides.alight(p);
    expect(cost(g, 80, () => { tick(g); g.rides.tick(); })).toBeGreaterThan(5);
  });
  it('nobody but whoever rows it is asked, and the wind of a dust devil leaves boats and carts where they are', () => {
    const { w, r } = line(), rows = w.person(4.5, Y, 6.5), sits = w.person(4.5, Y, 6.5), boat = w.rides.launch('oak_boat', 4.5, Y, 6.5, 0)!, devil = w.mobs.add('dust_devil', 20.5, Y, 0.5), got: [string, ...number[]][] = [];
    w.rides.mount(boat, rows); w.rides.mount(boat, sits);
    const rolls = w.person(0.5, Y, 0.5);
    expect(w.rides.mount(r, rolls)).toBe(true);
    expect([rows, sits, rolls].map((q) => w.steered(q))).toEqual([boat, null, null]);
    rows.shove = (...v) => { got.push(['rows', ...v.slice(0, 3) as number[]]); }; sits.shove = (...v) => { got.push(['sits', ...v.slice(0, 3) as number[]]); };
    w.run(2);
    w.puff(boat.m.x, Y + 0.05, boat.m.z - 1, devil); w.puff(r.m.x + 0.7, Y + 0.3, 0.5, devil);
    expect([boat.m.vx, boat.m.vy, boat.m.vz, r.v]).toEqual([0, 0, 0, 0]);
    got.length = 0;
    w.puff(boat.m.x, Y + 0.05, boat.m.z - 1, null);
    const { vx, vy, vz } = boat.m;
    expect([vz > 0.2, got.filter(([k]) => k === 'rows'), got.filter(([k]) => k === 'sits').length]).toEqual([true, [['rows', vx, vy, vz]], 1]); // the boat's own push, for whoever rows takes it along
    expect(got.find(([k]) => k === 'sits')!.slice(1)).not.toEqual([vx, vy, vz]);
  });
});

describe('holding the button', () => {
  /** In which ticks something is thrown while the button stays down, or goes down once more in one of them. */
  const thrownAt = (key: string, n: number, how: (g: Play, i: number) => void = () => {}, anew = 0) => { const g = thrower(), u = g.use, at: number[] = []; g.hands({ key, n: 16 }, null); g.player.pitch = 0; let was = 0; for (let i = 0; i < n; i++) { u.useHeld = true; u.usePressed = !i || i === anew; how(g, i); g.tick++; g.player.tick(noInput()); u.tick(); const now = g.heard.filter((k) => k === 'throw').length; if (now > was) at.push(i); was = now; } return at; };
  it('throws one after the other, as fast as it goes, but only one harpoon and one eye', () => {
    expect(thrownAt('gust', 40)).toEqual([0, 12, 24, 36]);
    expect(thrownAt('snowball', 13)).toEqual([0, 4, 8, 12]);
    expect(thrownAt('egg', 13)).toEqual([0, 4, 8, 12]);
    expect(thrownAt('flicker_pearl', 45)).toEqual([0, 20, 40]);
    for (const key of ['harpoon', 'ender_eye']) expect([key, thrownAt(key, 60)]).toEqual([key, [0]]);
  });
  it('goes on only if it went down for a throw: after a door, an animal, a wall or a meal nothing is thrown until they press once more', () => {
    const some = () => ({ key: 'gust', n: 16 }), door = (g: Play) => { for (const up of [0, 1]) g.put(0, 11 + up, -2, B.DOOR, up * 8); }, begins = (act: (g: Play) => void) => (g: Play, i: number) => { if (!i) act(g); };
    for (const right of [null, { key: 'iron_blade', n: 1 }]) expect(thrownAt('gust', 40, (g, i) => { if (!i) g.hands(right, some()); else expect(g.use.swingsLeft).toBe(true); })).toEqual([0, 12, 24, 36]);
    expect(thrownAt('gust', 40, begins((g) => g.hands({ key: 'snowball', n: 1 }, some())))).toEqual([0, 4, 16, 28]); // the left hand goes on where the right one has no more
    let g!: Play;
    const done: Record<string, [how: (g: Play, i: number) => void, was: () => unknown]> = {
      'a door, with one in the right hand': [begins(door), () => g.world.get(0, 11, -2) >> 8 & 4],
      'a door, with one in the left hand': [begins((g) => { g.hands(null, some()); door(g); }), () => g.world.get(0, 11, -2) >> 8 & 4],
      'an animal': [begins((g) => { g.hands({ key: 'wheat', n: 1 }, some()); g.player.pitch = -0.5; g.mobs.add('shagbrow', 0.5, 11, -1.5); }), () => !g.has('wheat')],
      'a wall': [(g, i) => { if (!i) { g.hands({ key: 'stone', n: 9 }, some()); g.player.pitch = -0.8; } if (i === 6) g.player.pitch = 0.9; }, () => g.has('stone') < 9],
      'a meal': [begins((g) => { g.hands({ key: 'bread', n: 1 }, some()); g.player.food = 14; }), () => !g.has('bread')],
    };
    for (const [what, [how, was]] of Object.entries(done)) expect([what, thrownAt('gust', 75, (it, i) => { g = it; how(it, i); }, 60), !!was()]).toEqual([what, [60, 72], true]);
    // what they threw before they pressed or let go does not count
    expect(thrownAt('gust', 60, (g, i) => { if (i === 20) door(g); }, 20)).toEqual([0, 12]);
    expect(thrownAt('gust', 60, (g, i) => { if (i === 20) g.use.useHeld = false; })).toEqual([0, 12]);
  });
});

describe('arrows and whatever else is thrown', () => {
  /** What somebody throws while they move, and how far they, or whatever carries them, have just gone. */
  const under = (key: string, on: 'horse' | 'oak_boat' | 'cart' | null, input: Partial<Input>, ticks = 25, ready: (g: Play) => void = () => {}) => {
    const g = thrower(), { player: p, use: u } = g;
    g.hands({ key, n: 1 }, { key: 'arrow', n: 9 });
    p.pitch = 0;
    ready(g);
    const m = on === 'horse' ? g.mobs.add('horse', 0.5, 11, 0.5) : null, r = m ? m.seat : on === 'cart' || on === 'oak_boat' ? g.rides.launch(on, 0.5, 11.06, 0.5, 0) : null;
    if (m) { m.owner = 'fern'; m.saddled = true; }
    if (r) expect(g.rides.mount(r, p)).toBe(true);
    if (on === 'cart') (r as Ride).v = 0.4;
    const go = (press = false) => { u.useHeld = press || (key === 'bow' && u.useHeld); u.usePressed = press; g.tick++; p.tick({ ...noInput(), ...input }); const { x, y, z, px, py, pz, onGround } = r?.m ?? p.body; u.tick(); g.mobs.tick(); g.rides.tick(); return { v: [x - px, y - py, z - pz], onGround }; };
    for (let i = 0; i < ticks; i++) go(key === 'bow' && !i);
    if (key === 'bow') u.useHeld = false;
    const at = go(key !== 'bow'), a = g.things.shots[0]!;
    return { ...at, off: [a.vx, a.vy, a.vz] };
  };
  const STILL = { bow: [0, 0, -3], snowball: [0, 0, -1.5], gust: [0, 0, -1.5] }, near = (l: readonly number[]) => l.map((k) => expect.closeTo(k, 1) as number);
  it('have the speed of whoever shoots them, on foot, in the saddle, in a boat and in a cart', () => {
    const rails = (g: Play) => { for (let z = -40; z <= 40; z++) g.put(0, 11, z, B.RAIL, 0); }, fast: number[] = [];
    for (const key of ['bow', 'snowball', 'gust'] as const) for (const [on, input, ready] of [[null, { forward: 1 }], [null, { forward: 1, sprint: true }], ['horse', { forward: 1 }], ['oak_boat', { forward: 1 }], ['cart', {}, rails]] as [Parameters<typeof under>[1], Partial<Input>, ((g: Play) => void)?][]) {
      const { v, off } = under(key, on, input, 25, ready), how = Math.hypot(...v as [number, number, number]);
      expect([key, on, how > 0.05, off]).toEqual([key, on, true, near(STILL[key].map((k, i) => k + v[i]!))]);
      fast.push(Math.round(how * 100) / 100);
    }
    expect(fast.slice(5, 7)).toEqual([0.22, 0.28]); // as fast as people walk and run
  });
  it('go up and down with them as well, but not for whoever stands, nor for whoever runs against a wall', () => {
    const drop = (g: Play) => { g.player.body.put(0.5, 60, 0.5); }, wall = (g: Play) => { for (let x = -2; x < 3; x++) for (let y = 11; y < 14; y++) g.put(x, y, -2, B.STONE); };
    for (const key of ['bow', 'snowball', 'gust'] as const) { const falls = under(key, null, {}, 25, drop); expect([key, falls.v[1]! < -1.3, falls.off]).toEqual([key, true, near([0, falls.v[1]!, STILL[key][2]!])]); }
    for (const key of ['snowball', 'gust'] as const) {
      const jumps = under(key, null, { jump: true }, 2);
      expect([key, jumps.v[1]! > 0.2, jumps.off]).toEqual([key, true, near([0, jumps.v[1]!, STILL[key][2]!])]);
      expect([key, under(key, null, { forward: 1, sprint: true }, 25, wall).off]).toEqual([key, near(STILL[key])]);
      expect([key, under(key, null, {}).off]).toEqual([key, near(STILL[key])]);
      // nor for whoever just walks up a step
      const slab = (g: Play) => { for (let x = -2; x < 3; x++) for (let z = -9; z < -1; z++) g.put(x, 11, z, B.SLABS[0]!, 0); }, climbs = Array.from({ length: 20 }, (_, i) => under(key, null, { forward: 1 }, i, slab)).filter((q) => q.v[1]! > 0.4);
      expect(climbs.map((q) => [q.onGround, q.off])).toEqual([[true, near([0, 0, STILL[key][2]! - 0.22])]]);
    }
  });
});

describe('a dispenser with wind charges', () => {
  it('blows them straight ahead, at doors as well, and carries off whoever is there', () => {
    const w = new Workshop(10);
    w.put(0, 12, 0, B.DISPENSER, 0);
    w.sim.crate(0, 12, 0)[0] = { key: 'gust', n: 3 };
    door(w, 5, 11, 0, B.DOOR, 1);
    w.sim.machines.fire(0, 12, 0, w.get(0, 12, 0));
    const [s] = w.things.shots;
    expect([s!.kind, s!.by, w.sim.crate(0, 12, 0)[0], w.heard]).toEqual(['gust', null, { key: 'gust', n: 2 }, ['throw']]);
    const off = [s!.vx - 1, s!.vy, s!.vz].map(Math.abs);
    expect([Math.min(...off) > 0, Math.max(...off) < 0.115]).toEqual([true, true]); // hardly ever dead straight, and never far off
    w.run(12);
    expect([w.things.shots, open(w, 5, 11, 0), noises(w.heard)]).toEqual([[], true, ['doorOpen']]);
    const who = w.person(3.5, 11, 0.5);
    let up = 0;
    who.shove = ((_x: number, y: number) => { up += y; }) as () => void;
    w.world.set(5, 11, 0, 0); w.world.set(5, 12, 0, 0);
    w.sim.machines.fire(0, 12, 0, w.get(0, 12, 0));
    w.run(12);
    expect([who.hurts, up !== 0]).toEqual([[[1, 'a gust of wind']], true]);
    // an empty boat right in front of it gets them as well
    const { m } = w.rides.launch('oak_boat', 2.5, 12, 0.5, 0)!, { x } = m;
    w.people = [];
    w.sim.machines.fire(0, 12, 0, w.get(0, 12, 0));
    w.run(3);
    expect([w.things.shots, m.x > x]).toEqual([[], true]);
  });
});

const options: RealmOptions = { name: 'Testing', seed: 7, flat: true, mode: 'survival', peaceful: true, duel: false, most: 4 };

describe('a wind charge on a slow line', () => {
  let pool: WorkerPool, r: Realm, x = 0, y = 0, z = 0, a: Guest, b: Guest;
  const out = new Map<number, (string | Uint8Array)[]>();
  const enter = (name: string): Guest => { const l: (string | Uint8Array)[] = [], g = r.enter(name, { backlog: 0, ping: -1, me: name, probe: () => Promise.resolve(true), close: () => {}, send: (d) => { l.push(typeof d === 'string' ? d : d.slice()); } }); out.set(g.id, l); return g; };
  const stand = (g: Guest, X: number, Z: number) => { const p = new Pen(); p.u8(STATE); putPerson(p, person(0, X, y, Z)); r.hear(g, p.done()); };
  beforeAll(() => { pool = new WorkerPool(3, () => hire()); });
  afterAll(() => pool.dispose());
  beforeEach(async () => {
    out.clear();
    r = new Realm(pool, options);
    a = enter('Fern'); b = enter('Moss');
    x = Math.floor(r.spawn[0]); z = Math.floor(r.spawn[2]); y = r.spawn[1];
    const all = () => [-16, 0, 16].every((i) => [-16, 0, 16].every((j) => r.world.loaded(x + i, z + j)));
    for (const g of [a, b]) { stand(g, x + 0.5, z + 0.5); r.hear(g, JSON.stringify(['here'])); }
    for (let i = 0; i < 600 && !all(); i++) { r.step(); await new Promise((ok) => setTimeout(ok, 5)); }
    y = r.world.topSolid(x, z, false) + 1;
    for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) for (let k = 0; k < 4; k++) if (r.get(x + i, y + k, z + j)) r.world.set(x + i, y + k, z + j, 0); // no flowers
    stand(a, x + 0.5, z + 0.5); stand(b, x + 9.5, z + 0.5);
    r.step();
    r.mobs.list = []; Object.assign(r.flock, { gather() {}, list: [] });
    out.forEach((l) => { l.length = 0; });
  }, 30000);
  /** Both of them online, each with a line that takes so many ticks one way. `go` is a tick in which one of them does something, and the other one stands around. */
  const open = (lag: number) => {
    const net = network(r, out, [a, b], () => lag), [me, other] = [net.players[0]!, net.players[1]!], shoves: { who: string; at: number; v: number[]; soft?: boolean }[] = [];
    let now = 0;
    for (const { c, guest } of net.players) {
      const p = c.g.player, shove = p.shove.bind(p);
      p.mode = 'survival';
      p.shove = (vx, vy, vz, soft) => { shoves.push({ who: guest.name, at: now, v: [vx, vy, vz], ...(soft ? { soft } : {}) }); shove(vx, vy, vz, soft); };
    }
    const go = (press = false, input: Partial<Input> = {}) => { net.round((who) => { const { player: p, use: u, rides } = who.c.g, own = who === me; u.useHeld = own && press; u.usePressed ||= own && press; rides.tick(); p.tick({ ...noInput(), ...(own ? input : {}) }); u.tick(); who.pose = p.ride ? { ride: p.ride.id, turn: p.ride.yaw, grounded: p.ride.m.onGround } : {}; }); now++; };
    for (let i = 0; i < 20; i++) go();
    me.c.g.hands({ key: 'gust', n: 16 }, null);
    me.c.g.player.pitch = DOWN;
    for (let i = 0; i < 10; i++) go();
    for (const { c } of net.players) c.noticed.length = 0;
    now = 0;
    return { net, me: me.c, other: other.c, mine: me, theirs: other, shoves, go };
  };
  const count = (l: readonly string[], k: string) => l.filter((q) => q === k).length;

  it('carries its thrower exactly as high as without a server, at once and only once', () => {
    for (const lag of [0, 2, 5]) for (const wait of [null, 0, 1]) {
      const alone = leap(thrower(), wait), { me, other, mine, shoves, go } = open(lag), from = mine.body.y;
      let high = 0, up = 0;
      for (let i = 0; i < 80; i++) { go(i === (wait ?? 0), { jump: wait !== null && i < 3 }); high = Math.max(high, mine.body.y - from); if (!mine.body.onGround) up++; }
      expect([lag, wait, high, up]).toEqual([lag, wait, expect.closeTo(alone.high, 1), expect.closeTo(alone.up, -1)]);
      expect([shoves.length, shoves[0]!.who, shoves[0]!.soft, shoves[0]!.at <= (wait ?? 0) + 2]).toEqual([1, 'Fern', true, true]);
      expect([me.g.player.health, me.has('gust'), mine.body.onGround]).toEqual([20, 15, true]);
      for (const c of [me, other]) expect([count(c.noticed, 'gust'), count(c.noticed, 'poof')]).toEqual([1, 1]);
      expect([r.things.shots, me.g.things.shots]).toEqual([[], []]);
    }
  });
  it('saves whoever falls, and the server believes how fast it was thrown', () => {
    const fall = (at: number) => {
      const { mine: { body: b }, me, other, go } = open(3);
      let end = 0, least = 20;
      b.put(x + 0.5, y + 100, z + 0.5);
      for (let i = 0; i < 100; i++) { go(i === at); if (b.onGround) end ||= i; least = Math.min(least, me.g.player.health); }
      return { end, least, heard: count(other.noticed, 'gust') };
    };
    const { end, least } = fall(-1);
    expect([least, fall(end - 2)]).toEqual([0, expect.objectContaining({ least: 20, heard: 1 })]);
  });
  it('may start a good way from where the server last saw its thrower, who may be falling, but not just anywhere', () => {
    for (const [far, n] of [[1, 1], [14, 1], [17, 0]] as const) {
      r.things.shots.length = 0;
      r.hear(a, JSON.stringify(['lob', [x + 0.5, y + 1 + far, z + 0.5], [0, -1.5, 0], 'gust', 0, '', 50 + far]));
      expect([far, r.things.shots.length]).toEqual([far, n]);
    }
  });
  it('pushes the others from the server, who come down unharmed too, and creatures', () => {
    const { theirs, other, me, shoves, go } = open(3), pig = r.mobs.add('pig', x + 0.5, y, z + 1.6);
    theirs.body.put(x + 1.4, y, z + 0.5);
    for (let i = 0; i < 12; i++) { pig.body.put(x + 0.5, y, z + 1.6); go(); }
    shoves.length = 0;
    let high = 0, far = 0;
    for (let i = 0; i < 90; i++) { go(i === 0); high = Math.max(high, theirs.body.y - y); if (i < 20) far = Math.max(far, pig.body.z - z); }
    expect(shoves.map((s) => [s.who, s.soft, s.v[1]! > 0.3])).toEqual([['Fern', true, true], ['Moss', true, true]]);
    expect(shoves[1]!.v[0]).toBeGreaterThan(0);
    expect([high > 1, far > 3, other.g.player.health, me.g.player.health]).toEqual([true, true, 20, 20]);
  });
  it('one that hits a creature right in front of them throws them back at once, too, also when it kills it', () => {
    for (const lag of [0, 1, 5]) for (const hp of [50, 1]) {
      const { me, mine, shoves, go } = open(lag), pig = r.mobs.add('pig', x - 1.2, y, z + 0.5);
      mine.body.put(x + 0.5, y, z + 0.5);
      pig.hp = hp;
      for (let i = 0; i < 20; i++) { pig.body.put(x - 1.2, y, z + 0.5); go(); }
      expect(me.g.mobs.list).toHaveLength(1);
      shoves.length = 0; me.noticed.length = 0;
      me.g.aim(x - 1.2, y + 0.4, z + 0.5);
      let at = -1;
      for (let i = 0; i < 40; i++) { go(i === 0); if (at < 0 && shoves.length) at = i; }
      expect([lag, hp, at >= 0 && at <= 2, shoves.length, shoves[0]?.v[0]! > 0.1, count(me.noticed, 'gust')]).toEqual([lag, hp, true, 1, true, 1]);
      expect([hp - pig.hp, pig.dead]).toEqual([1, hp === 1]);
      r.mobs.list = [];
    }
  });
  it('takes along what they sit on, and what somebody else sits on, and does not hurt it', () => {
    for (const kind of ['horse', 'pig'] as const) for (const lag of [0, 4]) for (const own of [true, false]) {
      const { net, me, shoves, go } = open(lag), who = net.players[own ? 0 : 1]!, m = r.mobs.add(kind, x + (own ? 0.5 : 1.9), y, z + 0.5), p = who.c.g.player;
      m.owner = kind === 'horse' ? who.guest.name.toLowerCase() : null; m.saddled = true; m.rider = who.guest;
      if (!own) net.players[0]!.body.put(x + 0.5, y, z + 0.5);
      for (let i = 0; i < 30; i++) go();
      expect(p.ride).toBeInstanceOf(Steed);
      const { body: b } = (p.ride as Steed).mob, { hp } = m, from = b.x;
      let high = 0, there = 0;
      shoves.length = 0;
      for (let i = 0; i < 90; i++) { go(i === 0); high = Math.max(high, b.y - y); there = Math.max(there, m.body.y - y); }
      expect([kind, lag, own, high > (own ? 5 : 0.05), Math.abs(there - high) < 0.01, own || b.x > from + 1]).toEqual([kind, lag, own, true, true, true]);
      expect([m.hp, p.health, m.rider, b.onGround, b.lofted, me.has('gust'), shoves.map((q) => q.who)]).toEqual([hp, 20, who.guest, true, Infinity, 15, own ? [] : ['Fern']]); // it has carried off the animal, and nobody besides
      // any other push is meant for them alone
      const { x: X } = b;
      net.round((q) => { if (q === who) who.guest.shove(0.5, 0, 0); });
      for (let i = 0; i < 10; i++) go();
      expect([shoves.at(-1), b.x]).toEqual([expect.objectContaining({ who: who.guest.name, v: [0.5, 0, 0] }), expect.closeTo(X, 5)]);
      r.mobs.list = []; m.rider = null;
      for (let i = 0; i < 20; i++) go();
    }
  });
  it('does not hurt an animal either that was about to come down from a hop', () => {
    for (const kind of ['horse', 'pig'] as const) for (const lag of [2, 4]) {
      const { me, go } = open(lag), m = r.mobs.add(kind, x + 0.5, y, z + 0.5), { hp, body: b } = m;
      m.owner = 'fern'; m.saddled = true; m.rider = a;
      for (let i = 0; i < 30; i++) go();
      let up = 0, high = 0;
      for (let i = 0; i < 30 && !(up > 0.5 && b.y < y + up / 2); i++) { go(false, { jump: i < 6 }); up = Math.max(up, b.y - y); }
      expect([kind, lag, up > 0.5, b.y > y]).toEqual([kind, lag, true, true]); // on its way down, and on the rider's own screen it may stand there already
      r.puff(b.x, b.y - 0.1, b.z, null);
      for (let i = 0; i < 90; i++) { go(); high = Math.max(high, b.y - y); }
      expect([kind, lag, high > (kind === 'horse' ? 6 : 3.5), m.hp, me.g.player.health, b.onGround, b.lofted]).toEqual([kind, lag, true, hp, 20, true, Infinity]);
      r.mobs.list = []; m.rider = null;
      for (let i = 0; i < 20; i++) go();
    }
  });
  it('protects whoever gets off an animal that nobody steers, but not for the rest of the ride', () => {
    for (const lag of [0, 3]) {
      const { me: { g }, mine: { body: b }, go } = open(lag), { player: p } = g, m = r.mobs.add('horse', x + 0.5, y, z + 0.5), lift = () => { r.puff(m.body.x, m.body.y + 0.25, m.body.z, null); };
      m.owner = 'fern'; m.rider = a; // without a saddle it goes where it likes
      for (let i = 0; i < 30; i++) go();
      expect([p.ride instanceof Steed && !p.ride.mob.guided, b.lofted]).toEqual([true, Infinity]);
      lift();
      for (let i = 0; i < 12; i++) go();
      expect([b.y > y + 4, b.lofted < y + 2]).toEqual([true, true]);
      for (let i = 0; i < 80; i++) go();
      expect([b.y < y + 2, b.lofted]).toEqual([true, Infinity]);
      lift();
      let from = 0, least = 20;
      for (let i = 0; i < 90; i++) { const off = i === 12 + lag * 2; if (off) from = b.y - y; go(false, { sneak: off }); least = Math.min(least, p.health); }
      expect([lag, from > 5, p.ride, b.onGround, Math.round(b.y - y), least]).toEqual([lag, true, null, true, 0, 20]);
      r.mobs.list = []; m.rider = null;
      for (let i = 0; i < 20; i++) go();
    }
  });
  it('tells riders where it throws their animal, which is not where it would throw them', () => {
    const pig = r.mobs.add('pig', x + 1.4, y, z + 0.5), word = () => out.get(b.id)!.splice(0).flatMap((d) => (typeof d === 'string' && d.startsWith('["shove"') ? [JSON.parse(d) as unknown[]] : []));
    pig.saddled = true; pig.rider = b;
    word();
    r.puff(x + 0.5, y + 0.25, z + 0.5, a);
    expect(pig.body.vx).toBeGreaterThan(0.3);
    expect(word()).toEqual([['shove', pig.body.vx, pig.body.vy, pig.body.vz, true]]);
  });
  /** Both of them hear each other, as they do in a real game. */
  const loud = (net: ReturnType<typeof network>) => { for (const { c } of net.players) Object.assign(c.g, { audio: c.link.relay('audio', c.g.sound) }); };
  const seen = (get: (x: number, y: number, z: number) => number, X: number, Y: number, Z: number) => ((get(X, Y, Z) >> 8) & 4) !== 0;
  it('opens a door at once for whoever throws it, for everybody else as soon as they hear of it, and only once', () => {
    let alone = 0;
    const single = thrower();
    door(single, 0, 11, -9); single.player.pitch = 0;
    while (alone < 20 && !seen(single.get, 0, 11, -9)) tick(single, !alone++);
    for (const lag of [0, 1, 5]) {
      const { net, me, other, go } = open(lag), at = { me: -1, server: -1, other: -1 }, flips = { me: 0, server: 0, other: 0 }, was = { me: false, server: false, other: false };
      loud(net);
      net.put(x, y, z - 9, B.voxel(B.DOOR, 0)); net.put(x, y + 1, z - 9, B.voxel(B.DOOR, 8));
      me.g.player.pitch = 0; me.g.player.yaw = 0;
      for (let i = 0; i < 40; i++) {
        go(i === 0);
        for (const [who, get] of [['me', me.g.get], ['server', r.get], ['other', other.g.get]] as const) { const now = seen(get, x, y, z - 9); if (now !== was[who]) { flips[who]++; was[who] = now; if (at[who] < 0) at[who] = i + 1; } }
      }
      expect([lag, flips, at.me <= alone + 2, at.server <= at.me + lag + 1, at.other <= at.me + 2 * lag + 2]).toEqual([lag, { me: 1, server: 1, other: 1 }, true, true, true]);
      for (const c of [me, other]) expect([lag, c.g.get(x, y, z - 9) >> 8, c.g.get(x, y + 1, z - 9) >> 8, noises(c.noticed)]).toEqual([lag, 4, 12, ['doorOpen']]);
    }
  });
  it('presses buttons, pulls levers and shuts what is open, also far away and where nobody has been', () => {
    const { net, me, go } = open(3), far = 58, all = [[0, B.voxel(B.LEVER, 2), B.voxel(B.LEVER, 10)], [1, B.voxel(B.STONE_BUTTON, 2), B.voxel(B.STONE_BUTTON, 10)], [-1, B.voxel(B.HATCHES.values().next().value!, 4), B.voxel(B.HATCHES.values().next().value!, 0)]] as const;
    loud(net);
    for (let i = -2; i < 3; i++) for (let j = 0; j < 4; j++) net.put(x + i, y + j, z - far - 1, B.STONE); // a wall behind them
    for (const [i, v] of all) net.put(x + i, y, z - far, v);
    for (let k = z - far; k < z; k++) for (let i = -1; i < 2; i++) for (let j = 0; j < 4; j++) if (r.get(x + i, y + j, k) && k > z - far) net.put(x + i, y + j, k, 0);
    me.g.cells.set(`${x + 1},${y + 1},${z - far}`, all[2][1]); r.world.apply(x + 1, y + 1, z - far, B.STONE); // somebody has changed that, and their page does not know yet
    me.g.aim(x + 0.5, y + 0.9, z - far);
    for (let i = 0; i < 60; i++) go(i === 0);
    expect([me.g.get(x + 1, y + 1, z - far), r.world.known(x + 1, y + 1, z - far)]).toEqual([B.STONE, B.STONE]);
    for (const [i, , to] of all) expect([i, me.g.get(x + i, y, z - far), r.world.known(x + i, y, z - far)]).toEqual([i, to, to]);
  });
  it('moves both halves of a door far away, however far below it bursts', () => {
    for (const [high, down] of [[2, 0], [3, 0.015]] as const) {
      const { net, me, other, go } = open(2), Y = y + high, Z = z - 15, halves = (get: typeof r.get) => [get(x, Y, Z) >> 8, get(x, Y + 1, Z) >> 8];
      for (let k = 0; k < high; k++) net.put(x, y + k, Z, B.STONE);
      net.put(x, Y, Z, B.voxel(B.DOOR, 0)); net.put(x, Y + 1, Z, B.voxel(B.DOOR, 8));
      me.g.player.pitch = -down; me.g.player.yaw = 0;
      let moved = 0, was = 0;
      for (let i = 0; i < 200; i++) {
        go(i < 170 && i % 13 === 0);
        const [low, up] = halves(r.get);
        expect([high, i, up]).toEqual([high, i, low! | 8]);
        if (low !== was) { moved++; was = low!; }
      }
      expect([high, moved > 2, halves(me.g.get), halves(other.g.get)]).toEqual([high, true, halves(r.get), halves(r.get)]);
      for (let k = 0; k < high + 2; k++) net.put(x, y + k, Z, 0);
    }
  });
  it('nobody has more of them out at a time than anybody can throw', () => {
    const { me, net, go } = open(0), lob = (key: string) => { net.round((who) => { if (who.c === me) for (let i = 0; i < 40; i++) me.link.send(['lob', [x + 0.5, y + 1.5, z + 0.5], [0, 1.5, 0], key, 0, '', me.link.deed()]); }); go(); return r.things.shots.splice(0).length; };
    expect([lob('gust'), lob('gust'), lob('snowball')]).toEqual([30, 0, 40]);
    for (let i = 0; i < 160; i++) go();
    expect(lob('gust')).toBe(30);
  });
  it('nobody moves a door that is out of their reach without having thrown one there', () => {
    const { net, me, go } = open(0), X = x, Z = z - 15, hatch = B.HATCHES.values().next().value!, shut = B.voxel(hatch, 0), wide = B.voxel(hatch, 4), does = (what: () => void) => { net.round((who) => { if (who.c === me) what(); }); go(); go(); };
    const claim = (to = wide, before = shut) => { net.put(X, y, Z, before); does(() => { me.g.world.set(X, y, Z, to); }); expect(me.g.get(X, y, Z)).toBe(r.get(X, y, Z)); return r.get(X, y, Z) === to; }; // whatever is refused is as it was on their own page too
    const lob = (v: [number, number, number] = [0, 0, -1.5], far = 0, up = 0, key = 'gust') => { does(() => { me.link.send(['lob', [x + 0.5, y + 1.5 + up, z + 0.5 - far], v, key, 0, '', me.link.deed()]); }); };
    expect(claim()).toBe(false);
    lob([0, 0, -1.5], 0, 0, 'snowball');
    expect(claim()).toBe(false);
    lob([1.5, 0, -1.5]); lob([0, 0, -1.5], 0, 12); lob([0, 0, -0.1]); lob([0, 0, 1.5]); // past it, over it, not that far, and the other way
    lob([0, 0, 1.5], 17); // from where they are not
    expect(claim()).toBe(false);
    lob(); for (let i = 0; i < 5; i++) lob([1.5, 0, -1.5]); // not only the last one counts
    expect([claim(), claim(shut, wide), claim(B.voxel(hatch, 1)), claim(B.STONE), claim(B.AIR)]).toEqual([true, true, false, false, false]);
    r.full = true;
    expect(claim()).toBe(false);
    r.full = false;
    for (let i = 0; i < 170; i++) go();
    expect(claim()).toBe(false); // that was too long ago
  });
  it('takes up whoever rows at once, exactly as high as without a server, and the boat with them', () => {
    const alone = (() => { const g = thrower(), q = g.rides.launch('oak_boat', 0.5, 11, 0.5, 0)!; let high = 0; g.rides.mount(q, g.player); for (let i = 0; i < 150; i++) { tick(g, i === 30); g.rides.tick(); high = Math.max(high, q.m.y - 11); } return high; })();
    for (const lag of [0, 4]) for (const out of [-1, 14]) {
      const { me, mine, shoves, go } = open(lag), { player: p } = me.g, q = r.rides.launch('oak_boat', x + 0.5, y, z + 0.5, 0)!, from = shoves.length;
      expect(r.rides.mount(q, a)).toBe(true);
      for (let i = 0; i < 30; i++) go();
      const own = me.g.rides.list[0]!;
      expect([p.ride, own.m.y]).toEqual([own, expect.closeTo(y, 3)]);
      let high = 0, there = 0, first = -1, least = 20;
      for (let i = 0; i < 150; i++) { go(i === 0, { sneak: i === out }); high = Math.max(high, own.m.y - y); there = Math.max(there, q.m.y - y); if (first < 0 && own.m.y > y + 0.5) first = i; least = Math.min(least, p.health); }
      if (out < 0) expect([lag, high, there, q.riders[0]]).toEqual([lag, expect.closeTo(alone, 0), expect.closeTo(high, 1), a]); else expect([lag, there > 6, p.ride, mine.body.y]).toEqual([lag, true, null, expect.closeTo(y, 1)]);
      expect([lag, out, first <= 3, least, shoves.length - from, count(me.noticed, 'gust')]).toEqual([lag, out, true, 20, 0, 1]);
      r.rides.list = [];
      for (let i = 0; i < 20; i++) go();
    }
  });
  it('pushes a boat that somebody else rows, the one in it that nobody rows, and a cart, which it hurts a little when it hits it', () => {
    const { net, me, theirs, other, shoves, go } = open(3), { player: p } = other.g, rowed = r.rides.launch('oak_boat', x + 1.9, y, z + 0.5, 0)!, empty = r.rides.launch('birch_boat', x - 0.9, y, z + 0.5, 0)!, cart = r.rides.launch('cart', x + 0.5, y, z - 7.5, 0)!;
    r.rides.mount(rowed, b);
    for (let i = 0; i < 30; i++) go();
    const own = other.g.rides.list.find((q) => q.id === rowed.id)!, at = own.m.x;
    expect(p.ride).toBe(own);
    shoves.length = 0;
    for (let i = 0; i < 60; i++) go(i === 0);
    expect([own.m.x - at > 0.4, rowed.m.x, empty.m.x < x - 1.5, theirs.body.x > x + 2, shoves.map((s) => s.who)]).toEqual([true, expect.closeTo(own.m.x, 1), true, true, ['Fern']]);
    net.players[0]!.body.put(x + 0.5, y, z + 0.5);
    for (let i = 0; i < 10; i++) go();
    me.g.aim(x + 0.5, y + 0.3, z - 7.5);
    let harm = 0;
    const from = cart.m.z;
    for (let i = 0; i < 40; i++) { go(i === 0); harm = Math.max(harm, cart.harm); }
    expect([harm > 5 && harm <= 10, cart.m.z < from - 0.5, r.rides.list.length, count(me.noticed, 'gust'), count(other.noticed, 'gust')]).toEqual([true, true, 3, 2, 2]);
  });
  it('out of a dispenser it does everything on the server', () => {
    const { net, me, other, mine, go } = open(2);
    loud(net);
    net.put(x + 5, y + 1, z, B.voxel(B.DISPENSER, 1));
    net.put(x - 3, y, z, B.voxel(B.DOOR, 1)); net.put(x - 3, y + 1, z, B.voxel(B.DOOR, 9));
    mine.body.put(x - 1.8, y, z + 0.9);
    r.sim.crate(x + 5, y + 1, z)[0] = { key: 'gust', n: 1 };
    for (let i = 0; i < 10; i++) go();
    me.noticed.length = other.noticed.length = 0;
    r.sim.machines.fire(x + 5, y + 1, z, r.get(x + 5, y + 1, z));
    r.things.shots[0]!.vy = r.things.shots[0]!.vz = 0; // straight at the door
    for (let i = 0; i < 40; i++) go();
    for (const [name, get, l] of [['server', r.get, null], ['me', me.g.get, me.noticed], ['other', other.g.get, other.noticed]] as const) expect([name, seen(get, x - 3, y, z), l && [noises([...l]), count(l, 'gust')]]).toEqual([name, true, l && [['doorOpen'], 1]]);
  });
  it('one that a dust devil sends can be struck back there too', () => {
    const { me, go } = open(0), devil = r.mobs.add('dust_devil', x + 0.5, y, z - 18.5), eye = me.g.player.eyeY;
    me.g.player.pitch = 0;
    for (let i = 0; i < 5; i++) go();
    const send = (by: Mob | Guest) => r.things.shoot({ kind: 'gust', x: x + 0.5, y: eye, z: z - 7, vx: 0, vy: 0, vz: 0.6, by, damage: 1, keep: false, push: 0.9 }), strike = (q: ReturnType<typeof send>) => { for (let i = 0; i < 20 && q.z < z - 2; i++) go(); me.g.use.digPressed = true; for (let i = 0; i < 3; i++) go(); return [q.by, Math.round(q.vz * 10) / 10]; };
    const blows = () => me.said.filter((m) => m[0] === 'hit' && m[1] === 'shot').length;
    expect([strike(send(b)), blows()]).toEqual([[b, 0.6], 0]); // they did not even try, so that the blow is left for whoever is behind it
    r.things.shots.length = 0;
    expect([strike(send(devil)), blows()]).toEqual([[a, -1.5], 1]);
  });
  it('an arrow may start a good way off as well', () => {
    for (const [far, n] of [[1, 1], [14, 1], [17, 0]] as const) {
      r.things.shots.length = 0;
      r.hear(a, JSON.stringify(['shoot', [x + 0.5, y + 1 + far, z + 0.5], [0, -3, 0], 2, true, 0, 0.4, false, 50 + far]));
      expect([far, r.things.shots.length]).toEqual([far, n]);
    }
  });
  it('does not wait for anybody whose page is out of sight', () => {
    const pushed = () => { r.puff(x + 0.5, y + 0.25, z + 0.5, a); return out.get(b.id)!.splice(0).filter((d) => typeof d === 'string' && d.startsWith('["shove"')).length; }, near = () => { stand(b, x + 0.5, z + 1.5); r.step(); };
    near();
    expect(pushed()).toBe(1);
    for (let i = 0; i < 25; i++) { stand(a, x + 0.5, z + 0.5); r.step(); }
    expect(pushed()).toBe(0);
    near();
    expect(pushed()).toBe(1);
  });
});
