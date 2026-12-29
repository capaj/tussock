import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { Act, rest } from '../src/entity/flight.ts';
import { Flier } from '../src/entity/flock.ts';
import { arrow, thrown } from '../src/entity/things.ts';
import type { Stack } from '../src/game/inventory.ts';
import { pos } from '../src/game/sim.ts';
import type { EchoMobs } from '../src/net/echo.ts';
import { Pen, STATE, putPerson, type FromClient, type FromServer } from '../src/net/wire.ts';
import type { Guest } from '../src/server/guest.ts';
import { hire } from '../src/server/hire.ts';
import { Realm, type RealmOptions } from '../src/server/realm.ts';
import * as B from '../src/world/blocks.ts';
import { WorkerPool } from '../src/world/pool.ts';
import { FERN, computer, network, person, slow, type Computer } from './computer.ts';

/** What the player sees of loose things, wherever it comes from. */
const seen = (c: Computer) => c.g.things.drops.filter((d) => d.taken < 0).map((d) => ({ id: d.id, key: d.s.key, n: d.s.n, at: [d.m.x, d.m.y, d.m.z] as const }));
const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const bow = (c: Computer, v: [number, number, number], o: { fire?: number } = {}) => { const { body: b } = c.g.player; return c.g.things.shoot({ ...arrow(), x: b.x, y: b.y + 1.5, z: b.z, vx: v[0], vy: v[1], vz: v[2], by: c.g.player, damage: 2, keep: true, push: 0.4, ...o }); };
const lob = (c: Computer, s: Stack, v: [number, number, number]) => { const { body: b } = c.g.player; return c.g.things.shoot({ ...thrown(s, true), x: b.x, y: b.y + 1.5, z: b.z, vx: v[0], vy: v[1], vz: v[2], by: c.g.player }); };

describe('without a word from the server', () => {
  it('what comes out of a block lies there at once, falls, and can be picked up', () => {
    const c = computer();
    c.g.put(1, 11, 0, B.STONE);
    c.dig(1, 11, 0);
    expect(seen(c)).toMatchObject([{ key: 'rubble', n: 1 }]);
    expect(c.said).toEqual([['break', 1, 1, 11, 0, B.STONE, 3, expect.any(Number)]]);
    const start = seen(c)[0]!.at[1];
    for (let i = 0; i < 9; i++) c.tick(null);
    expect([c.has('rubble'), seen(c).length]).toEqual([0, 1]); // it has only just come out
    expect(seen(c)[0]!.at[1]).not.toBe(start);
    c.g.player.body.put(c.g.things.drops[0]!.m.x, 11, c.g.things.drops[0]!.m.z);
    c.tick(null);
    expect([c.has('rubble'), c.shown, c.said.at(-1)]).toEqual([1, [['rubble', 1]], ['take', c.flying()[0], 1, true]]);
    c.hear(['lies', 1, [77], 105]);
    c.tick({ tick: 106, drops: [{ id: 77, x: 0.5, y: 10, z: 0.5, key: 'rubble', n: 1, wear: 0, age: 3, seed: 0, ready: false, lore: 0, by: 0 }] });
    expect(seen(c)).toEqual([]); // the server has yet to hear that they have it
    c.hear(['took', c.said.at(-1)![1] as number, 1, 108]);
    c.tick({ tick: 109 });
    expect([c.has('rubble'), seen(c)]).toEqual([1, []]);
  });
  it('nothing comes out where nothing would, and nobody is told of any dice', () => {
    const c = computer();
    c.dig(0, 10, 0, { drops: false });
    c.g.creative = true;
    c.dig(1, 10, 0);
    expect([seen(c), c.said.map((m) => m.length)]).toEqual([[], [7, 7]]);
  });
  it('what never was there vanishes again, and goes back if it is in the satchel already', () => {
    const c = computer();
    c.g.put(1, 11, 0, B.STONE);
    c.g.player.body.put(0.7, 11, 0.5);
    c.dig(3, 10, 0); c.dig(1, 11, 0);
    c.hear(['lies', 1, [], 101]);
    expect(seen(c)).toHaveLength(1);
    for (let i = 0; i < 12 && !c.has('rubble'); i++) { const [d] = c.g.things.drops; c.g.player.body.put(d!.m.x, 11, d!.m.z); c.tick(null); }
    expect(c.has('rubble')).toBe(1);
    c.hear(['lies', 2, [], 102]); c.hear(['took', c.said.at(-1)![1] as number, 0, 103]);
    c.tick();
    expect([c.has('rubble'), seen(c)]).toEqual([0, []]);
  });
  it('somebody else who may have been digging there too makes them wait for the first word', () => {
    for (const [off, waits] of [[4, true], [12, false]] as const) {
      const c = computer(), people = [person(FERN, 1.5 + off, 11, 0.5)];
      c.g.put(1, 11, 0, B.STONE);
      c.tick({ people });
      c.dig(1, 11, 0);
      const step = (s: { people: typeof people } | null) => { const [d] = c.g.things.drops; if (d) c.g.player.body.put(d.m.x, 11, d.m.z); c.tick(s); };
      for (let i = 0; i < 14; i++) step({ people });
      expect([off, c.has('rubble'), seen(c).length]).toEqual([off, waits ? 0 : 1, waits ? 1 : 0]);
      c.hear(['lies', 1, [77], 200]);
      step(null);
      expect([off, c.has('rubble') + c.said.filter((m) => m[0] === 'take').length]).toEqual([off, 2]);
    }
  });
  it('what they have used up although it was never theirs goes back as soon as they have some again', () => {
    const c = computer(), coal = { id: 7, x: 0.9, y: 11, z: 0.5, key: 'coal', n: 5, wear: 0, age: 30, seed: 0, ready: true, lore: 0, by: 0 };
    c.tick({ drops: [coal] });
    expect(c.has('coal')).toBe(5);
    c.g.player.inv.spend(4);
    c.hear(['took', 7, 0, 101]);
    expect([c.has('coal'), c.owes('coal')]).toEqual([0, 4]);
    c.g.player.inv.add({ key: 'coal', n: 3 });
    for (let i = 0; i < 2000; i++) c.tick();
    expect([c.has('coal'), c.owes('coal')]).toEqual([0, 1]); // nobody is let off, however long it takes: it would be in the world twice
    c.g.player.inv.add({ key: 'coal', n: 3 });
    c.tick(); c.tick();
    expect([c.has('coal'), c.owes('coal')]).toEqual([2, 0]);
  });
  /** They have two stones and pick up piles of so many, 7 and 8 by number. Of all that they throw `n` away at once, before the server has said a word about it. */
  const thrownAway = (n: number, piles: readonly number[], lore = '') => {
    const c = computer(), { inv } = c.g.player, all = piles.reduce((k, q) => k + q, 2);
    inv.add({ key: 'rubble', n: 2 });
    c.tick({ drops: piles.map((q, i) => ({ id: 7 + i, x: 0.9, y: 11, z: 0.5, key: 'rubble', n: q, wear: 0, age: 30, seed: 0, ready: true, lore: 0, by: 0 })) });
    expect(c.has('rubble')).toBe(all);
    c.toss({ key: 'rubble', n, ...(lore && { lore }) });
    inv.spend(lore ? all : n);
    c.tick();
    c.said.length = 0;
    const tag = c.g.things.drops.find((d) => d.id < 0)!.id;
    return { c, tag, now: () => [c.has('rubble'), c.owes('rubble'), seen(c).map((d) => d.n)], quicker: (id: number, o?: Parameters<Computer['tick']>[0]) => { c.hear(['took', id, 0, 101]); c.tick(o); } };
  };
  it('what they have thrown away although it was never theirs comes back from where it lies, whoever stands there', () => {
    for (const people of [[], [person(FERN, 0.5, 11, -1.5)]]) {
      const { c, tag, now, quicker } = thrownAway(6, [5]);
      quicker(7, { people });
      expect([now(), c.said]).toEqual([[0, 0, [2]], [['take', tag, 4, true]]]); // the one that they still had went back first
      c.hear(['took', tag, 4, 102]);
      for (let i = 0; i < 9; i++) c.tick({ people });
      expect([now(), c.said.length]).toEqual([[0, 0, [2]], 1]);
    }
  });
  it('nothing comes flying back as long as they have more of it', () => {
    const { c, now, quicker } = thrownAway(2, [5]);
    quicker(7);
    expect([now(), c.said]).toEqual([[0, 0, [2]], []]);
  });
  it('and more of it once the server has answered, if that was not all', () => {
    const { c, tag, now, quicker } = thrownAway(10, [5, 3]);
    quicker(7); quicker(8);
    expect([now(), c.said]).toEqual([[0, 3, [5]], [['take', tag, 5, true]]]);
    c.hear(['took', tag, 5, 102]);
    c.tick(); c.tick(); c.tick();
    expect([now(), c.said]).toEqual([[0, 0, [2]], [['take', tag, 5, true], ['take', tag, 3, true]]]);
  });
  it('but no more than that, however many piles they have made of it, and also if there is no room for it', () => {
    const { c, now, quicker } = thrownAway(3, [5]), { inv } = c.g.player;
    for (const n of [2, 2]) { c.toss({ key: 'rubble', n }); inv.spend(n); }
    inv.slots.fill({ key: 'dirt', n: 64 });
    c.shown.length = 0;
    expect(now()).toEqual([0, 0, [3, 2, 2]]);
    quicker(7);
    expect([now(), c.said.filter((m) => m[0] === 'take').map((m) => m[2]), c.shown]).toEqual([[0, 0, [2]], [3, 2], []]); // nor does it look as if they had got something
  });
  it('a tool comes back from there as well, and they never lose one of their own for it, however worn that is', () => {
    for (const [lore, own] of [['', 1], ['', 3], ['', 5], ['', 9], ['keen2', 1]] as const) {
      const c = computer(), blade = (wear: number): Stack => ({ key: 'iron_blade', n: 1, ...(wear && { wear }), ...(lore && { lore }) }), has = () => c.g.player.inv.slots.filter(Boolean);
      c.g.player.inv.slots[0] = blade(own);
      c.toss(blade(5));
      c.hear(['owe', 'iron_blade', 1, 3, lore]); // somebody else was quicker at the crate, and it has been used since
      c.tick();
      expect([lore, has(), c.said.at(-1), seen(c)]).toEqual([lore, [blade(own)], ['take', -32, 1, true], []]);
      if (lore) c.hear(['give', 'iron_blade', 1, 5, false, lore]); // as always with something that has more to it
      c.hear(['took', -32, 1, 102]);
      c.tick();
      expect([lore, has(), c.link.owed(blade(9)), c.shown]).toEqual([lore, [blade(own)], 0, []]);
    }
  });
  it('armour that they have put on meanwhile goes back as well, but their own stays on while the other one can still come back', () => {
    const hood = (wear = 0): Stack => ({ key: 'iron_hood', n: 1, ...(wear && { wear }) });
    for (const [own, done, on] of [[null, 'wears', null], [hood(), 'throws', hood()], [hood(50), 'throws', hood(50)], [hood(50), 'burns', null]] as const) {
      const c = computer(), { armor, slots } = c.g.player.inv;
      armor[0] = own;
      c.tick({ drops: [{ id: 7, x: 0.9, y: 11, z: 0.5, key: 'iron_hood', n: 1, wear: 0, age: 30, seed: 0, ready: true, lore: 0, by: 0 }] });
      if (done === 'wears') armor[0] = { ...slots[0]!, wear: 1 }; else if (done === 'throws') c.toss(slots[0]!);
      slots[0] = null;
      c.hear(['took', 7, 0, 101]);
      c.tick();
      expect([done, armor[0], c.has('iron_hood'), seen(c), c.owes('iron_hood')]).toEqual([done, on, 0, [], 0]);
    }
  });
  it('whatever else they get pays it first, and they see no more coming than what stays with them', () => {
    const c = computer(), rubble = (id: number, n: number) => ({ drops: [{ id, x: 0.9, y: 11, z: 0.5, key: 'rubble', n, wear: 0, age: 30, seed: 0, ready: true, lore: 0, by: 0 }] }), now = () => [c.has('rubble'), c.owes('rubble'), c.shown.splice(0)];
    c.tick(rubble(7, 9));
    c.g.player.inv.spend(9);
    c.shown.length = 0;
    c.hear(['took', 7, 0, 101]);
    expect(now()).toEqual([0, 9, []]);
    c.tick(rubble(8, 4));
    c.hear(['took', 8, 4, 102]);
    expect(now()).toEqual([0, 5, []]);
    c.hear(['give', 'rubble', 2, 0, true]); c.hear(['give', 'rubble', 1, 0, false]);
    expect(now()).toEqual([0, 2, []]);
    c.tick(rubble(9, 5));
    expect(now()).toEqual([3, 0, [['rubble', 3]]]);
    c.hear(['took', 9, 0, 104]); // not even that was theirs
    expect(now()).toEqual([0, 2, []]);
  });
  it('what they have put into the crate that is open goes out of there again, but no older debt does', () => {
    const c = computer(), crate = () => c.g.sim.crates.get(pos(3, 11, 0))!, now = () => [c.has('coal'), c.owes('coal'), crate().reduce((n, s) => n + (s?.n ?? 0), 0)];
    c.link.open('crate', [3, 11, 0], () => {});
    c.hear(['box', 0, [null, { key: 'coal', n: 9 }, null], 0, 0, 0]);
    c.tick({ drops: [{ id: 7, x: 0.9, y: 11, z: 0.5, key: 'coal', n: 5, wear: 0, age: 30, seed: 0, ready: true, lore: 0, by: 0 }] });
    crate()[2] = c.g.player.inv.slots[0]!; c.g.player.inv.slots[0] = null;
    c.inside.sync();
    c.said.length = 0;
    c.hear(['took', 7, 0, 101]);
    c.tick(); c.inside.sync();
    expect([now(), c.said]).toEqual([[0, 0, 9], [['shift', expect.any(Number), [[1, 'coal', 0, -5, '']]]]]);
    c.toss({ key: 'coal', n: 2 });
    c.said.length = 0;
    c.hear(['owe', 'coal', 2, 0, '']);
    c.tick(); c.inside.sync();
    expect([now(), c.said, seen(c)]).toEqual([[0, 0, 9], [['take', expect.any(Number), 2, true]], []]); // but if that lies on the ground it comes from there
    c.link.shut();
    c.hear(['owe', 'coal', 3, 0, '']);
    c.tick();
    c.link.open('crate', [3, 11, 0], () => {});
    c.hear(['box', 9, [null, { key: 'coal', n: 9 }, null], 0, 0, 0]);
    for (let i = 0; i < 9; i++) c.tick();
    expect(now()).toEqual([0, 3, 9]);
  });
  it('if somebody else has that by now they owe it, and so they do if it is not the same thing', () => {
    const { c, tag, now, quicker } = thrownAway(7, [5]);
    quicker(7);
    expect(c.said).toEqual([['take', tag, 5, true]]);
    c.hear(['took', tag, 0, 102]);
    for (let i = 0; i < 9; i++) c.tick(null);
    expect([now(), c.said.length]).toEqual([[0, 5, [2]], 1]); // they ask only once
    c.hear(['lies', 1, [77], 101]);
    c.tick();
    c.dig(4, 10, 0);
    for (let i = 0; i < 30; i++) c.tick(null);
    expect([now(), c.said.map((m) => m[0])]).toEqual([[0, 5, [1]], ['take', 'break']]); // nor does anything come flying that they have dug out
    const other = thrownAway(1, [5], '||A present');
    other.quicker(7);
    expect([other.now(), other.c.said]).toEqual([[0, 5, [1]], []]);
  });
  it('a pile does not count what they have in the satchel already', () => {
    const c = computer(), coal = { x: 2.9, y: 11, z: 0.5, key: 'coal', wear: 0, age: 30, seed: 0, ready: true, lore: 0, by: 0 };
    c.g.player.body.put(1.2, 11, 0.5);
    c.tick({ drops: [{ ...coal, id: 7, n: 5 }, { ...coal, id: 8, n: 3, x: 2.3 }] });
    expect([c.has('coal'), seen(c).map((d) => [d.id, d.n])]).toEqual([3, [[7, 5]]]);
    c.tick({ drops: [{ ...coal, id: 7, n: 8 }] }); // the server has put them together before it heard of that
    expect(seen(c).map((d) => [d.id, d.n])).toEqual([[7, 5]]);
    c.hear(['took', 8, 3, 103]);
    c.tick({ tick: 103, drops: [{ ...coal, id: 7, n: 8 }] });
    expect(seen(c)[0]!.n).toBe(5);
    c.tick({ tick: 104, drops: [{ ...coal, id: 7, n: 5 }] });
    expect(seen(c)[0]!.n).toBe(5);
  });
  it('it does not lie there for ever if the server never says a word about it', () => {
    const c = computer();
    c.dig(4, 10, 0); bow(c, [0, 0, -1]);
    for (let i = 0; i < 390; i++) c.tick();
    expect([seen(c).length, c.g.things.shots.length]).toEqual([1, 1]);
    for (let i = 0; i < 20; i++) c.tick();
    expect([seen(c), c.g.things.shots]).toEqual([[], []]);
  });
});

const options: RealmOptions = { name: 'Testing', seed: 7, flat: true, mode: 'survival', peaceful: true, duel: false, most: 4 };

describe('on a slow line', () => {
  let pool: WorkerPool, r: Realm, x = 0, y = 0, z = 0, a: Guest, b: Guest;
  const out = new Map<number, (string | Uint8Array)[]>();
  const enter = (name: string): Guest => { const l: (string | Uint8Array)[] = [], g = r.enter(name, { backlog: 0, ping: -1, me: name, probe: () => Promise.resolve(true), close: () => {}, send: (d) => { l.push(typeof d === 'string' ? d : d.slice()); } }); out.set(g.id, l); return g; };
  const say = (g: Guest, m: FromClient) => r.hear(g, JSON.stringify(m));
  const stand = (g: Guest, X: number, Z: number) => { const p = new Pen(); p.u8(STATE); putPerson(p, person(0, X, y, Z)); r.hear(g, p.done()); };
  beforeAll(() => { pool = new WorkerPool(3, () => hire()); });
  afterAll(() => pool.dispose());
  beforeEach(async () => {
    out.clear();
    r = new Realm(pool, options);
    a = enter('Fern'); b = enter('Moss');
    x = Math.floor(r.spawn[0]); z = Math.floor(r.spawn[2]); y = r.spawn[1];
    const all = () => [-16, 0, 16].every((i) => [-16, 0, 16].every((j) => r.world.loaded(x + i, z + j)));
    for (const g of [a, b]) { stand(g, x + 0.5, z + 0.5); say(g, ['here']); }
    for (let i = 0; i < 600 && !all(); i++) { r.step(); await new Promise((ok) => setTimeout(ok, 5)); }
    y = r.world.topSolid(x, z, false) + 1;
    for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) for (let k = 0; k < 4; k++) if (r.get(x + i, y + k, z + j)) r.world.set(x + i, y + k, z + j, 0); // no flowers
    stand(a, x + 0.5, z + 0.5); stand(b, x + 9.5, z + 0.5);
    r.step();
    r.mobs.list = []; Object.assign(r.flock, { gather() {}, list: [] }); // and no birds in the way, here or there
    out.forEach((l) => { l.length = 0; });
  }, 30000);
  /** Both of them online, with a way there and a way back of so many ticks, once the first reports are in. */
  const open = (lag: number | (() => number) = 4) => { const net = network(r, out, [a, b], typeof lag === 'number' ? () => lag : lag), [me, other] = [net.players[0]!.c, net.players[1]!.c]; for (let i = 0; i < 20; i++) net.round(); for (const c of [me, other]) { c.noticed.length = 0; c.said.length = 0; } return { net, me, other }; };

  it('a mined block and a dropped stack are there at once, and stay where they are when the server has caught up', () => {
    for (const how of ['mined', 'tossed'] as const) for (const lag of [1, 4, 9]) {
      const { net, me, other } = open(lag), way: { id: number; at: readonly number[] }[] = [];
      net.put(x + 3, y, z, B.STONE);
      net.players[0]!.body.put(x + 0.5, y, z + 0.5);
      me.g.player.yaw = -Math.PI / 2; // to the east, away from their own feet
      const key = how === 'mined' ? 'rubble' : 'coal';
      let first = -1;
      for (let i = 0; i < 60; i++) {
        net.round((p) => { if (i || p.c !== me) return; if (how === 'mined') me.dig(x + 3, y, z); else me.toss({ key: 'coal', n: 5 }); });
        const now = seen(me);
        expect([how, lag, i, now.map((d) => [d.key, d.n])]).toEqual([how, lag, i, [[key, how === 'mined' ? 1 : 5]]]); // one at all times, never two
        way.push(now[0]!);
        if (first < 0 && seen(other).length) first = i;
      }
      expect(first).toBeGreaterThanOrEqual(lag * 2); // everybody else has to wait for it
      const own = way.findIndex((w) => w.id > 0), last = r.things.drops[0]!;
      expect([way[0]!.id < 0, own > lag * 2, way.at(-1)!.id]).toEqual([true, true, last.id]);
      expect(far(way[own]!.at, way[own - 1]!.at)).toBeLessThan(0.02); // nobody notices
      expect(far(way.at(-1)!.at, [last.m.x, last.m.y, last.m.z])).toBeLessThan(0.002);
      expect(far(way[0]!.at, way[own]!.at)).toBeGreaterThan(0.2);
      expect(far(way[24]!.at, way.at(-1)!.at)).toBeLessThan(0.01); // it came down in the right place from the start
      for (let i = 1; i < way.length; i++) expect(far(way[i]!.at, way[i - 1]!.at)).toBeLessThan(0.6);
      r.things.drops = [];
      for (let i = 0; i < 20; i++) net.round();
      expect([seen(me), seen(other)]).toEqual([[], []]);
    }
  });
  it('goes on turning evenly, and stays theirs to pick up, when the server takes over', () => {
    const { net, me } = open(6), ages: number[] = [];
    net.players[0]!.body.put(x + 0.5, y, z + 0.5);
    me.g.player.yaw = -Math.PI / 2;
    for (let i = 0; i < 60; i++) { net.round((p) => { if (!i && p.c === me) me.toss({ key: 'coal', n: 5 }); }); ages.push(me.g.things.drops[0]!.age); }
    expect(ages).toEqual(ages.map((_, i) => ages[0]! + i));
    const d = me.g.things.drops[0]!;
    expect([d.id > 0, d.wait]).toEqual([true, 0]);
    net.players[0]!.body.put(d.m.x, y, d.m.z);
    net.round();
    expect(me.has('coal')).toBe(5);
    for (let i = 0; i < 20; i++) net.round();
    expect([me.has('coal'), r.things.drops, seen(me)]).toEqual([5, [], []]);
  });
  it('whoever digs right in front of them has it in the satchel before the server has said a word', () => {
    const { net, me } = open(9);
    net.put(x + 1, y, z, B.STONE);
    net.players[1]!.body.put(x + 20.5, y, z + 0.5);
    for (let i = 0; i < 20; i++) net.round();
    let had = -1;
    for (let i = 0; i < 50; i++) { net.round((p) => { if (p.c !== me) return; if (!i) me.dig(x + 1, y, z); const [d] = me.g.things.drops; if (d) p.body.put(d.m.x, y, d.m.z); }); if (had < 0 && me.g.player.inv.slots.some(Boolean)) had = i; }
    expect(had).toBeLessThanOrEqual(11);
    expect([me.g.player.inv.slots.filter(Boolean).length, r.things.drops, seen(me)]).toEqual([1, [], []]);
    expect(me.said.filter((m) => m[0] === 'take')).toHaveLength(1);
  });
  it('if the server sees another block there, what it says counts', () => {
    const { net, me } = open(4);
    r.world.set(x + 3, y, z, B.STONE); me.g.cells.set(`${x + 3},${y},${z}`, B.OAK_PLANKS); // somebody was quicker
    r.world.set(x + 3, y, z + 2, B.voxel(B.WHEAT, 7)); me.g.cells.set(`${x + 3},${y},${z + 2}`, B.voxel(B.WHEAT, 0)); // it has grown meanwhile
    net.round((p) => { if (p.c === me) { me.dig(x + 3, y, z); me.dig(x + 3, y, z + 2); } });
    expect(seen(me).map((d) => d.key)).toContain('oak_planks');
    for (let i = 0; i < 40; i++) net.round();
    const real = r.things.drops.map((d) => [d.id, d.s.key, d.s.n]);
    expect(r.get(x + 3, y, z)).toBe(B.STONE);
    expect(real.map(([, key]) => key)).toContain('wheat');
    expect(seen(me).map((d) => [d.id, d.key, d.n])).toEqual(real);
    expect(real.map(([, key]) => key)).not.toContain('oak_planks');
  });
  it('piles that become one on the server become one here', () => {
    const { net, me } = open(4);
    me.g.player.yaw = -Math.PI / 2;
    for (let i = 0; i < 80; i++) { net.round((p) => { if (i < 5 && p.c === me) me.toss({ key: 'coal', n: 2 }); }); expect(seen(me).length).toBeLessThanOrEqual(5); if (i === 4) expect(seen(me)).toHaveLength(5); }
    expect(seen(me).map((d) => [d.id, d.n])).toEqual([[r.things.drops[0]!.id, 10]]);
  });
  it('an arrow flies at once and sticks where the server has it, and everybody hears it hit once', () => {
    for (const lag of [0, 1, 5]) { // without any delay the server is even a tick ahead
      const { net, me, other } = open(lag);
      for (let i = 0; i < 4; i++) for (let j = -2; j <= 2; j++) net.put(x - 12, y + i, z + j, B.STONE);
      const way: { id: number; x: number; stuck: boolean }[] = [];
      for (let i = 0; i < 50; i++) {
        net.round((p) => { if (!i && p.c === me) bow(me, [-2.4, 0.1, 0]); });
        expect([lag, i, me.g.things.shots.length]).toEqual([lag, i, 1]);
        const s = me.g.things.shots[0]!;
        way.push({ id: s.id, x: s.x, stuck: s.stuck });
      }
      const [real] = r.things.shots, stuck = way.findIndex((w) => w.stuck), own = way.findIndex((w) => w.id > 0);
      expect(stuck).toBeLessThan(7); // twelve metres at that speed
      expect([way[own]!.id, way[own]!.stuck, own > stuck]).toEqual([real!.id, true, true]);
      expect(Math.abs(way[own]!.x - way[own - 1]!.x)).toBeLessThan(0.01);
      for (let i = 1; i < way.length; i++) expect(way[i]!.x).toBeLessThan(way[i - 1]!.x + 0.01); // never back again
      for (const c of [me, other]) expect(c.noticed.filter((k) => k === 'arrowHit' || k === 'peck')).toHaveLength(2);
      // and out it comes again
      net.players[0]!.body.put(x - 11.2, y, z + 0.5);
      net.round();
      expect(me.has('arrow')).toBe(1);
      for (let i = 0; i < 20; i++) net.round();
      expect([me.has('arrow'), r.things.shots]).toEqual([1, []]);
      me.g.player.inv.spend(1);
      net.players[0]!.body.put(x + 0.5, y, z + 0.5);
      for (let i = 0; i < 20; i++) net.round();
    }
  });
  it('snowballs, eggs and flasks go to pieces at once, and only once', () => {
    for (const lag of [0, 1, 5]) {
      const { net, me, other } = open(lag);
      for (let i = 0; i < 4; i++) for (let j = -2; j <= 2; j++) net.put(x - 5, y + i, z + j, B.STONE);
      for (const [key, noise, dice] of [['snowball', 'peck', {}], ['egg', 'egg', { chance: () => false }], ['egg', 'egg', { chance: () => true }], ['flask_swift', 'smash', {}], ['gust', 'poof', {}]] as const) {
        const at: number[] = [], { rng } = r;
        Object.assign(r, { rng: Object.assign(new Rng(5), dice) }); // with a chick in it and without one, which may be here before the egg breaks
        for (let i = 0; i < 40; i++) { const n = me.noticed.length; net.round((p) => { if (!i && p.c === me) lob(me, { key, n: 1 }, [-1.5, 0.1, 0]); }); if (me.noticed.slice(n).includes(noise)) at.push(i); expect([lag, key, i, me.g.things.shots.length]).toEqual([lag, key, i, at.length ? 0 : 1]); }
        expect([lag, key, at.length, at[0]! < 5]).toEqual([lag, key, 1, true]); // four ticks to the wall, and on a slow line ten more until there is a word of it
        expect([lag, key, other.noticed.filter((k) => k === noise).length]).toEqual([lag, key, 1]);
        other.noticed.length = 0;
        Object.assign(r, { rng });
        r.mobs.list = [];
      }
    }
  });
  it('so they do at a creature, wherever it is by the time the server gets there', () => {
    for (const lag of [0, 1, 5]) for (const [key, noise] of [['egg', 'egg'], ['flask_swift', 'smash'], ['flicker_pearl', 'blink']] as const) for (const there of [true, false]) for (const here of [true, false]) {
      const { net, me, other } = open(lag), horse = r.mobs.add('horse', x - 3.5, y, z + 0.5), at: number[] = [];
      let flies = 0;
      for (let i = 0; i < 4; i++) for (let j = -2; j <= 2; j++) net.put(x - 12, y + i, z + j, B.STONE);
      const herd = me.g.mobs as EchoMobs, follow = herd.follow.bind(herd), stand = () => { horse.body.put(x - 3.5, y, z + (there ? 0.5 : 6.5)); };
      herd.follow = (...news) => { follow(...news); for (const m of herd.list) m.body.put(x - 3.5, y, z + (here ? 0.5 : 6.5)); }; // on their screen it is not always where it is on the server
      net.players[0]!.body.put(x + 0.5, y, z + 0.5); // a pearl may have taken them away
      for (let i = 0; i < 20; i++) net.round(stand);
      for (const c of [me, other]) c.noticed.length = 0;
      for (let i = 0; i < 40; i++) { const n = me.noticed.length; net.round((p) => { stand(); if (!i && p.c === me) lob(me, { key, n: 1 }, [-1.5, 0.05, 0]); }); if (me.noticed.slice(n).includes(noise)) at.push(i); if (me.g.things.shots.length) flies = i + 1; }
      expect([lag, key, there, here, at.length, at[0]! <= (here ? 3 : 10), flies]).toEqual([lag, key, there, here, 1, true, at[0]]);
      expect([lag, key, there, here, other.noticed.filter((k) => k === noise).length]).toEqual([lag, key, there, here, 1]);
      r.mobs.list = []; r.things.drops = [];
    }
  });
  it('an egg that hits a chick out of the one before it breaks only once as well', () => {
    for (const lag of [0, 1, 5]) for (const wait of [2, lag * 2 + 2, lag * 2 + 8]) { // the chick comes while it is on its way, or was there before
      const { net, me, other } = open(lag), { rng } = r, heard = (l: readonly string[]) => l.filter((k) => k === 'egg').length;
      for (let i = 0; i < 4; i++) for (let j = -2; j <= 2; j++) net.put(x - 5, y + i, z + j, B.STONE);
      Object.assign(r, { rng: Object.assign(new Rng(5), { chance: () => true }) });
      for (let i = 0; i < 60; i++) net.round((p) => { for (const m of r.mobs.list) m.body.put(x - 4.2, y + 0.7, z + 0.5); if (p.c === me && (!i || i === wait)) lob(me, { key: 'egg', n: 1 }, [-1.5, 0.1, 0]); });
      expect([lag, wait, r.mobs.list.length > 0, heard(me.noticed), heard(other.noticed), me.g.things.shots]).toEqual([lag, wait, true, 2, 2, []]);
      Object.assign(r, { rng });
      r.mobs.list = [];
    }
  });
  it('what hits a creature is gone at once, hurts or kills it on the server, and does not come back', () => {
    for (const lag of [0, 1, 5]) for (const hp of [500, 1]) {
      const { net, me } = open(lag), pig = r.mobs.add('pig', x - 5.5, y, z + 0.5), there: number[] = [];
      for (let i = 0; i < 4; i++) for (let j = -2; j <= 2; j++) net.put(x - 8, y + i, z + j, B.STONE); // that is where it would get stuck
      pig.hp = hp;
      for (let i = 0; i < 20; i++) net.round(() => { pig.body.put(x - 5.5, y, z + 0.5); });
      expect(me.g.mobs.list).toHaveLength(1);
      me.noticed.length = 0;
      let far = 0;
      for (let i = 0; i < 40; i++) { net.round((p) => { if (!i && p.c === me) bow(me, [-2, -0.3, 0]); }); there.push(me.g.things.shots.length); for (const s of me.g.things.shots) far = Math.max(far, x + 0.5 - s.x); }
      expect([lag, hp, there.slice(0, 2), there.slice(4).some(Boolean), far < 6.6]).toEqual([lag, hp, [1, 1], false, true]); // not on the other side of it either, when it is dead already
      expect([pig.hp < hp, pig.dead, r.things.shots, me.noticed.filter((k) => k === 'arrowHit' || k === 'peck')]).toEqual([true, hp === 1, [], ['arrowHit']]);
      r.mobs.list = [];
    }
  });
  it('a harpoon stays in whoever it has hit until it falls down there', () => {
    for (const lag of [0, 1, 5]) for (const hp of [500, 1]) {
      const { net, me } = open(lag), pig = r.mobs.add('pig', x - 5.5, y, z + 0.5), mine = () => me.g.things.shots.length + seen(me).filter((d) => d.key === 'harpoon').length;
      pig.hp = hp;
      for (let i = 0; i < 20; i++) net.round(() => { pig.body.put(x - 5.5, y, z + 0.5); });
      for (let i = 0; i < 60; i++) { net.round((p) => { if (!i && p.c === me) lob(me, { key: 'harpoon', n: 1, wear: 4 }, [-1.6, -0.25, 0]); }); expect([lag, hp, i, mine()]).toEqual([lag, hp, i, 1]); }
      expect([lag, hp, me.g.things.shots, pig.dead]).toEqual([lag, hp, [], hp === 1]);
      r.mobs.list = []; r.things.drops = [];
    }
  });
  it('a harpoon that hits a bird stays there until it falls down with it, and a loyal one comes back', () => {
    for (const lag of [0, 5]) {
      const { net, me } = open(lag);
      const perch = (id: number) => { const f = new Flier(id, 'crow', 0, 0.5, { x: x - 10.5, z: z + 0.5, lead: null, young: false }, rest(Act.Perch, r.tick, 600, x - 10.5, y + 1.4, z + 0.5, 0)); r.flock.list = [f]; for (let i = 0; i < 15; i++) net.round(); return f; };
      const crow = perch(901);
      expect(me.g.flock.list).toHaveLength(1);
      for (let i = 0; i < 60; i++) { net.round((p) => { if (!i && p.c === me) lob(me, { key: 'harpoon', n: 1, wear: 4, lore: 'impale2' }, [-2.2, 0.1, 0]); }); expect([lag, i, me.g.things.shots.length + seen(me).filter((d) => d.key === 'harpoon').length]).toEqual([lag, i, 1]); }
      expect([crow.dead, r.things.drops.find((d) => d.s.key === 'harpoon')?.s]).toEqual([true, expect.objectContaining({ key: 'harpoon', wear: 4, lore: 'impale2' })]);
      expect(seen(me)).toContainEqual(expect.objectContaining({ key: 'harpoon' }));
      r.things.drops = [];
      for (let i = 0; i < 15; i++) net.round();
      const crow2 = perch(902);
      let back = -1;
      for (let i = 0; i < 120 && back < 0; i++) { net.round((p) => { if (!i && p.c === me) lob(me, { key: 'harpoon', n: 1, lore: 'loyal3' }, [-2.2, 0.1, 0]); }); if (me.shown.length) back = i; else expect([lag, i, me.g.things.shots.length]).toEqual([lag, i, 1]); }
      expect([crow2.dead, back > 5]).toEqual([true, true]);
      for (let i = 0; i < 20; i++) net.round();
      expect([me.g.player.inv.slots.filter(Boolean), me.g.things.shots, r.things.shots]).toEqual([[{ key: 'harpoon', n: 1, lore: 'loyal3' }], [], []]);
    }
  });
  it('a loyal one goes there and back without ever being gone or there twice', () => {
    const { net, me } = open(4);
    for (let i = 0; i < 4; i++) for (let j = -2; j <= 2; j++) net.put(x - 8, y + i, z + j, B.STONE);
    let back = -1;
    for (let i = 0; i < 120 && back < 0; i++) { net.round((p) => { if (!i && p.c === me) lob(me, { key: 'harpoon', n: 1, lore: 'loyal3' }, [-1.6, 0.1, 0]); }); if (me.shown.length) back = i; else expect([i, me.g.things.shots.length]).toEqual([i, 1]); }
    expect(back).toBeGreaterThan(5);
    for (let i = 0; i < 20; i++) net.round();
    expect([me.shown, me.g.player.inv.slots.filter(Boolean), me.g.things.shots, r.things.shots]).toEqual([[['harpoon', 1]], [{ key: 'harpoon', n: 1, lore: 'loyal3' }], [], []]);
  });

  it('two who both have the same pile on their screens, and throw it on before they hear who was first, do not double it', () => {
    for (const [lag, both] of [[3, false], [6, true], [9, true]] as const) for (const runs of [false, true]) { // on a faster line only one of them has it
      const { net, me, other } = open(lag), had = new Set<Computer>(), n = 20;
      r.things.drops = [];
      net.players[0]!.body.put(x - 5.5, y, z + 0.5); net.players[1]!.body.put(x + 6.5, y, z + 0.5);
      r.things.drop(x + 0.5, y, z + 0.5, { key: 'coal', n }, [0, 0, 0], 0);
      for (let i = 0; i < 40; i++) net.round();
      for (let i = 0; i < 24 + 4 * lag; i++) net.round(({ c, body }, k) => {
        if (runs || !had.has(c)) body.x += k ? -0.28 : 0.28; // from both sides, and past each other
        if (!c.has('coal')) return;
        had.add(c);
        c.toss({ key: 'coal', n }); c.g.player.inv.spend(n);
      });
      expect([lag, runs, had.size]).toEqual([lag, runs, both ? 2 : 1]);
      expect([lag, runs, r.things.drops.map((d) => d.s.n), me.owes('coal'), other.owes('coal')]).toEqual([lag, runs, [n], 0, 0]);
      for (const c of [me, other]) expect(seen(c).map((d) => d.n)).toEqual([n]);
    }
  });
  it('they can reach for what they have thrown away themselves from farther off than for anything else, also when it has become part of another pile', () => {
    for (const heap of [0, 20]) for (const [away, own, others] of [[3, 3, 3], [12, 3, 0], [18, 0, 0]] as const) {
      stand(a, x + 0.5, z + 0.5); stand(b, x + 0.5, z + 0.5);
      r.things.drops = [];
      if (heap) say(b, ['drop', ['coal', heap, 0], [x + 0.5, y, z + 0.5], [0, 0, 0], 40, 5, 99]);
      say(a, ['drop', ['coal', 3, 0], [x + 0.5, y, z + 0.5], [0, 0, 0], 40, 5, 99]);
      const { id } = r.things.drops.at(-1)!;
      for (let i = 0; i < 21; i++) r.step();
      const [d] = r.things.drops;
      expect([r.things.drops.length, d!.s.n, d!.id === id]).toEqual([1, 3 + heap, !heap]);
      stand(a, x + 0.5 + away, z + 0.5); stand(b, x + 0.5 + away, z + 0.5);
      out.forEach((l) => { l.length = 0; });
      say(a, ['take', id, 3, true]);
      const got = heard(a, 'took')[0]![2];
      Object.assign(d!, { taken: -1, wait: 0, s: { key: 'coal', n: 3 } });
      say(heap ? a : b, ['take', d!.id, 3, true]); // the heap was never theirs
      expect([heap, away, got, heard(heap ? a : b, 'took').at(-1)![2]]).toEqual([heap, away, own, others]);
    }
  });
  it('what somebody else has thrown there they get just as well once it is part of a pile of theirs that still has to wait', () => {
    stand(a, x + 0.5, z + 0.5); stand(b, x + 0.5, z + 0.5);
    say(a, ['drop', ['coal', 3, 0], [x + 0.5, y, z + 0.5], [0, 0, 0], 40, 6, 99]);
    say(b, ['drop', ['coal', 1, 0], [x + 0.5, y, z + 0.5], [0, 0, 0], 10, 6, 99]);
    const [mine, other] = r.things.drops.map((d) => d.id);
    for (let i = 0; i < 21; i++) r.step();
    const [d] = r.things.drops;
    expect([r.things.drops.length, d!.id === mine, d!.s.n, d!.wait > 0]).toEqual([1, true, 4, true]);
    say(a, ['take', other!, 1, true]);
    expect([heard(a, 'took')[0]![2], d!.s.n]).toEqual([1, 3]);
  });
  it('two who reach for the same stack in a crate do not double it either, wherever they put it', () => {
    const at: [number, number, number] = [x + 2, y, z];
    for (const lag of [0, 5]) for (const first of [0, 1]) for (const both of [false, true]) { // both of them only move it, or one takes it along
      const { net, me, other } = open(lag), crate = (c: Computer) => c.g.sim.crates.get(pos(...at))!, real = r.sim.crate(...at);
      net.put(...at, B.CRATE);
      real.fill(null); real[3] = { key: 'coal', n: 5 };
      net.players.forEach(({ body }, i) => { body.put(x + 1.5 + i, y, z + 1.5); });
      for (let i = 0; i < 20; i++) net.round();
      net.round(({ c }) => { c.link.open('crate', at, () => {}); });
      for (let i = 0; i < 20; i++) net.round();
      for (let i = 0; i < 60; i++) net.round(({ c }, k) => {
        const l = crate(c), s = l[3];
        if (s && i === (k === first ? 0 : 1)) { l[3] = null; if (k !== first || both) l[7 + k] = s; else c.g.player.inv.add(s); }
        c.inside.sync();
      });
      const lies = real.reduce((n, s) => n + (s?.n ?? 0), 0);
      expect([lag, first, both, lies + me.has('coal') + other.has('coal'), me.owes('coal') + other.owes('coal')]).toEqual([lag, first, both, 5, 0]);
      for (const c of [me, other]) expect(crate(c)).toEqual(real);
      net.round(({ c }) => { c.link.shut(); });
      for (let i = 0; i < 9; i++) net.round();
    }
  });
  it('two players who dig, drop, shoot and gather lose nothing and double nothing', () => {
    const rng = new Rng(Number(process.env.DICE ?? 1)), { net, me, other } = open(slow(rng, 2, 9)), all = [me, other], blocks: [number, number, number][] = [];
    const goals = net.players.map(({ body }) => [body.x, body.z] as [number, number]);
    for (let i = 0; i < 120; i++) { const at: [number, number, number] = [x + rng.int(-6, 6), y, z + rng.int(-6, 6)]; if (!blocks.some((q) => q[0] === at[0] && q[2] === at[2])) { blocks.push(at); net.put(...at, B.STONE); } }
    const count = () => r.things.drops.reduce((n, d) => n + (d.s.key === 'rubble' ? d.s.n : 0), 0), LOT = () => blocks.filter(([X, , Z]) => !r.get(X, y, Z)).length;
    let most = 0, arrows = 0, spent = 0;
    const inner = r.things as unknown as { wound(...a: unknown[]): void }, { wound } = inner;
    inner.wound = function (...a) { spent++; wound.apply(this, a); }; // an arrow that hits somebody is gone
    for (let i = 0; i < 1600; i++) net.round(({ c, body }, k) => {
      const to = goals[k]!, dx = to[0] - body.x, dz = to[1] - body.z, l = Math.hypot(dx, dz), step = Math.min(1, 0.28 / (l || 1));
      if (l < 0.3) goals[k] = [x + rng.range(-6, 7), z + rng.range(-6, 7)];
      body.x += dx * step; body.z += dz * step;
      if (i < 1300) {
        const near = blocks.find(([X, , Z]) => c.g.get(X, y, Z) && Math.hypot(X + 0.5 - body.x, Z + 0.5 - body.z) < 3);
        if (near && rng.chance(0.15)) c.dig(...near); // both of them may be after the same one
        if (c.has('rubble') && rng.chance(0.04)) { const s = c.g.player.inv.slots.find((q) => q?.key === 'rubble')!, n = rng.int(1, s.n); c.g.player.yaw = rng.range(-3, 3); c.toss({ key: 'rubble', n }); c.g.player.inv.slots = c.g.player.inv.slots.map((q) => (q !== s ? q : s.n > n ? { ...s, n: s.n - n } : null)); }
        if (i > 500 && rng.chance(0.03)) { const w = rng.range(-3, 3); bow(c, [Math.sin(w) * 0.3, 0.2, Math.cos(w) * 0.3]); arrows++; }
      }
      most = Math.max(most, c.g.things.drops.length);
      r.mobs.list = [];
    });
    for (let i = 0; i < 80; i++) net.round();
    const have = all.map((c) => c.has('rubble')), quiver = all.map((c) => c.has('arrow'));
    if (process.env.TELL) console.log(JSON.stringify({ LOT: LOT(), have, owed: all.map((c) => c.owes('rubble')), lying: count(), arrows, spent, quiver, stuck: r.things.shots.length, most, said: all.map((c) => c.said.length) }));
    expect(count() + have[0]! + have[1]! - me.owes('rubble') - other.owes('rubble')).toBe(LOT());
    expect(quiver[0]! + quiver[1]! + r.things.shots.filter((s) => s.keep).length).toBe(arrows - spent);
    for (const c of all) {
      expect(seen(c).map((d) => [d.id, d.n]).sort()).toEqual(r.things.drops.map((d) => [d.id, d.s.n]).sort());
      expect(c.g.things.shots.map((s) => s.id).sort()).toEqual(r.things.shots.map((s) => s.id).sort());
    }
    expect(Math.min(LOT(), ...all.map((c) => c.shown.length))).toBeGreaterThan(20);
  });
  const heard = (g: Guest, ...kinds: string[]) => out.get(g.id)!.filter((d) => typeof d === 'string').map((d) => JSON.parse(d as string) as FromServer).filter((m) => kinds.includes(m[0]));
  it('the server always answers whoever has something on their screen already, also when it says no', () => {
    out.forEach((l) => { l.length = 0; });
    say(a, ['drop', ['coal', 1, 0], [x + 0.5, y + 1, z + 0.5], null, 10, 5, 99]);
    say(a, ['drop', ['coal', 1, 0], [x + 500, y + 1, z + 0.5], null, 10, 6, 99]);
    say(a, ['shoot', [x + 0.5, y + 1.5, z + 0.5], [1, 0, 0], 2, true, 0, 0.4, false, 7]);
    say(a, ['shoot', [x + 0.5, y + 1.5, z + 0.5], [99, 0, 0], 2, true, 0, 0.4, false, 8]);
    say(a, ['lob', [x + 0.5, y + 1.5, z + 0.5], [1, 0, 0], 'snowball', 0, '', 9]);
    say(a, ['lob', [x + 0.5, y + 1.5, z + 0.5], [1, 0, 0], 'dirt', 0, '', 10]);
    say(a, ['break', 11, x, y + 3, z, B.STONE, 1, 99]);
    say(a, ['drop', ['coal', 1, 0], [x + 0.5, y + 1, z + 0.5], null, 10]);
    const [d] = r.things.drops, [s, t] = r.things.shots;
    expect(heard(a, 'lies')).toEqual([[5, [d!.id]], [6, []], [7, [s!.id]], [8, []], [9, [t!.id]], [10, []], [11, []]].map(([no, ids]) => ['lies', no, ids, r.tick]));
    expect(heard(b, 'lies')).toEqual([]);
  });
  it('whoever dropped something may pick it up when it is time on their own screen, under the number it has there', () => {
    out.forEach((l) => { l.length = 0; });
    const at: [number, number, number] = [x + 0.5, y + 0.2, z + 0.5];
    say(a, ['drop', ['coal', 2, 0], at, [0, 0, 0], 40, 5, 99]);
    const [d] = r.things.drops;
    stand(b, x + 0.5, z + 0.5);
    say(b, ['take', d!.id, 2, true]); say(b, ['take', -160, 2, true]); // for everybody else it is too early, and that number means nothing to them
    say(a, ['take', -160, 2, true]);
    expect([heard(b, 'took'), heard(a, 'took')]).toEqual([[['took', d!.id, 0, r.tick], ['took', -160, 0, r.tick]], [['took', -160, 2, r.tick]]]);
  });
});
