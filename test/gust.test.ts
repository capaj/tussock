import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Mob } from '../src/entity/mobs.ts';
import { Steed } from '../src/entity/rides.ts';
import { noInput, type Input } from '../src/game/player.ts';
import { Pen, STATE, putPerson } from '../src/net/wire.ts';
import type { Guest } from '../src/server/guest.ts';
import { hire } from '../src/server/hire.ts';
import { Realm, type RealmOptions } from '../src/server/realm.ts';
import * as B from '../src/world/blocks.ts';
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
  it('is thrown with the speed of whatever carries them', () => {
    const g = thrower(), { player: p } = g, m = g.mobs.add('horse', 0.5, 40, 0.5);
    m.owner = 'fern'; m.saddled = true;
    g.rides.mount(m.seat, p); g.rides.tick();
    Object.assign(m.body, { vx: 0.5, vy: -0.7, vz: 0.2, onGround: false });
    tick(g, true);
    const { vx, vy, vz } = g.things.shots[0]!;
    expect([vx, vy, vz]).toEqual([expect.closeTo(0.5, 1), expect.closeTo(-2.2, 1), expect.closeTo(0.2, 1)]);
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
