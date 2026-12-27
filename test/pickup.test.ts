import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { pack, stranger } from '../src/entity/look.ts';
import { take, type Stack } from '../src/game/inventory.ts';
import { EchoFlock, EchoMobs, EchoRides, EchoTethers, EchoThings } from '../src/net/echo.ts';
import { Link } from '../src/net/link.ts';
import { Eye, Pen, SNAPSHOT, STATE, getSnapshot, putPerson, type DropState, type FromClient, type FromServer, type PersonState, type ShotState, type Snapshot } from '../src/net/wire.ts';
import type { Guest } from '../src/server/guest.ts';
import { hire } from '../src/server/hire.ts';
import { Realm, type RealmOptions } from '../src/server/realm.ts';
import { WorkerPool } from '../src/world/pool.ts';
import { Play } from './workshop.ts';

const Y = 11, ME = 1, FERN = 2;
const person = (id: number, x: number, y: number, z: number, o: Partial<PersonState> = {}): PersonState => ({ id, x, y, z, vy: 0, yaw: 0, pitch: 0, walked: 0, pace: 0, eye: 1.62, swing: 0, draw: -1, eat: -1, health: 20, item: null, aside: null, gear: [null, null, null, null], sneaking: false, flying: false, grounded: true, climbing: false, swimming: false, dead: false, asleep: false, hurt: false, sprinting: false, burning: false, runed: false, runedLeft: false, swingsLeft: false, usesLeft: false, pets: false, sits: false, gliding: false, boosting: false, prone: false, surging: false, ride: 0, turn: 0, push: 0, side: 0, raft: 0, rx: 0, rz: 0, ...o });
const coal = (o: Partial<DropState> = {}): DropState => ({ id: 7, x: 0.9, y: Y, z: 0.5, key: 'coal', n: 5, wear: 0, age: 30, seed: 0, ready: true, lore: 0, by: 0, ...o });
const stuck = (o: Partial<ShotState> = {}): ShotState => ({ id: 9, kind: 'arrow', x: 0.9, y: Y, z: 0.5, vx: 0, vy: -1, vz: 0, age: 30, seed: 0, stuck: true, keep: true, ...o });

/** One player's computer. What it says goes into `said`, and what the server says is put straight into its ears. */
function computer(id = ME) {
  const said: FromClient[] = [], shown: [string, number][] = [];
  const ws = { readyState: 1, send: (d: string | Uint8Array) => { if (typeof d === 'string') said.push(JSON.parse(d) as FromClient); } };
  const g = Object.assign(new Play(10), { follow() {}, settled: false, asleep: 0, picked: (key: string, n: number) => { shown.push([key, n]); } });
  const link = new (Link as unknown as new (...a: unknown[]) => Link)(ws, { id, people: [[ME, 'Moss', pack(stranger(0))], [FERN, 'Fern', pack(stranger(1))]] }, new Map());
  const inside = link as unknown as { game: unknown; receive(d: string | ArrayBuffer): void; reserve: { put(s: Snapshot): void } };
  Object.assign(g.ui, { owe: (s: Stack) => { take(g.player.inv.slots, (k) => k === s.key, s.n); }, holding: () => [] });
  g.mobs = new EchoMobs(g, link); g.things = new EchoThings(g, link); g.rides = new EchoRides(g, link); g.tethers = new EchoTethers(g); g.flock = new EchoFlock(g);
  inside.game = g;
  let clock = 100;
  return {
    g, link, said, shown, inside,
    has: (key: string) => g.has(key),
    lying: () => g.things.drops.filter((d) => d.taken < 0).map((d) => [d.id, d.s.n]),
    flying: () => g.things.drops.filter((d) => d.taken >= 0).map((d) => d.id),
    hear: (m: FromServer) => inside.receive(JSON.stringify(m)),
    /** A tick, with a report or without. Returns which tick of the server the report was about. */
    tick: (s: Partial<Snapshot> | null = {}) => { if (s) inside.reserve.put({ tick: ++clock, clock: 0, days: 0, sky: [0, 0], people: [], mobs: [], drops: [], falling: [], shots: [], rides: [], orbs: [], tethers: [], ...s }); g.tick++; link.step(); return clock; },
  };
}

describe('whoever walks over a thing on the ground', () => {
  it('has it at once when nobody else is around, whatever the line is like', () => {
    const c = computer();
    c.tick({ drops: [coal()] });
    expect([c.has('coal'), c.shown, c.said]).toEqual([5, [['coal', 5]], [['take', 7, 5, true]]]);
    expect([c.lying(), c.flying()]).toEqual([[], [7]]);
    const way: number[] = [];
    for (let i = 0; i < 4; i++) { c.tick(null); const d = c.g.things.drops[0]; if (d) way.push(Math.hypot(d.m.x - 0.5, d.m.y - Y - 0.9)); } // not a word from the server, and yet it flies into the pocket
    expect(way).toHaveLength(3);
    expect(way[2]!).toBeLessThan(way[0]! / 2);
    expect(c.g.things.drops).toEqual([]);
  });
  it('neither sees it again nor gets it twice while the server has yet to hear of it', () => {
    const c = computer();
    let now = 0;
    for (let i = 0; i < 30; i++) { now = c.tick({ drops: [coal()] }); expect(c.lying()).toEqual([]); }
    c.hear(['took', 7, 5, now + 2]);
    for (let i = 0; i < 2; i++) { c.tick({ drops: [coal()] }); expect(c.lying()).toEqual([]); }
    for (let i = 0; i < 4; i++) { c.tick({ drops: [coal({ by: ME })] }); expect([c.lying(), c.flying()]).toEqual([[], []]); } // it has already seen that
    c.tick();
    expect([c.has('coal'), c.shown.length, c.said.length]).toEqual([5, 1, 1]);
  });
  it('gives it back if it was gone after all, and asks the next time', () => {
    const c = computer();
    const now = c.tick({ drops: [coal()] });
    expect(c.has('coal')).toBe(5);
    c.hear(['took', 7, 0, now]);
    expect(c.has('coal')).toBe(0);
    c.tick({ drops: [coal()] });
    expect([c.has('coal'), c.lying(), c.said.at(-1)]).toEqual([0, [[7, 5]], ['take', 7, 5]]);
  });
  it('gives back only what is missing', () => {
    const c = computer();
    c.hear(['took', 7, 2, c.tick({ drops: [coal()] })]);
    expect(c.has('coal')).toBe(2);
  });
  it('leaves lying what there is no room for', () => {
    const c = computer(), { inv } = c.g.player;
    inv.slots.fill({ key: 'dirt', n: 64 }); inv.slots[4] = { key: 'coal', n: 62 };
    let now = c.tick({ drops: [coal()] });
    expect([c.has('coal'), c.lying(), c.said]).toEqual([64, [[7, 3]], [['take', 7, 2, true]]]);
    now = c.tick({ drops: [coal()] });
    expect([c.lying(), c.said.length]).toEqual([[[7, 3]], 1]);
    c.hear(['took', 7, 2, now]);
    inv.slots[5] = null;
    c.tick({ drops: [coal({ n: 3 })] });
    expect([c.has('coal'), c.lying(), c.said.at(-1)]).toEqual([67, [], ['take', 7, 3, true]]);
  });
  it('asks if somebody else might be there first, and not if they are farther away or dead', () => {
    for (const [x, dead, asks] of [[1.5, false, true], [3.5, false, true], [6, false, false], [1.5, true, false]] as const) {
      const c = computer();
      c.tick({ people: [person(FERN, x, Y, 0.5, { dead })], drops: [coal()] });
      expect([x, dead, c.has('coal'), c.said]).toEqual([x, dead, asks ? 0 : 5, [asks ? ['take', 7, 5] : ['take', 7, 5, true]]]);
      if (!asks) continue;
      c.hear(['give', 'coal', 5, 0, true, '']);
      expect([c.has('coal'), c.shown]).toEqual([5, [['coal', 5]]]);
    }
  });
  it('sees something enchanted go into the pocket at once, and gets it with all that is written on it', () => {
    const c = computer();
    c.tick({ drops: [coal({ key: 'iron_blade', n: 1, wear: 3, lore: 1 })] });
    expect([c.shown, c.flying(), c.has('iron_blade')]).toEqual([[['iron_blade', 1]], [7], 0]);
    c.hear(['give', 'iron_blade', 1, 3, false, 'keen2']); c.hear(['took', 7, 1, 101]);
    expect([c.shown.length, c.g.player.inv.slots.filter(Boolean)]).toEqual([1, [{ key: 'iron_blade', n: 1, wear: 3, lore: 'keen2' }]]);
  });
  it('pulls out an arrow at once', () => {
    const c = computer();
    for (let i = 0; i < 5; i++) { c.tick({ shots: [stuck()] }); expect(c.g.things.shots).toEqual([]); }
    expect([c.has('arrow'), c.said]).toEqual([1, [['pluck', 9, true]]]);
    c.hear(['took', 9, 1, 105]);
    c.tick();
    expect(c.has('arrow')).toBe(1);
  });
  it('catches their own harpoon on its way back, but not that of somebody else', () => {
    for (const to of [ME, FERN]) {
      const c = computer();
      c.tick({ people: [person(FERN, 1.5, Y, 0.5)], shots: [stuck({ kind: 'harpoon', stuck: false, home: true, to })] });
      expect([c.said, c.shown, c.g.things.shots.length]).toEqual(to === ME ? [[['pluck', 9, true]], [['harpoon', 1]], 0] : [[], [], 1]);
    }
  });
});

const options: RealmOptions = { name: 'Testing', seed: 7, flat: true, mode: 'survival', peaceful: true, duel: false, most: 4 };

describe('the server', () => {
  let pool: WorkerPool, r: Realm, x = 0, y = 0, z = 0;
  const out = new Map<number, (string | Uint8Array)[]>();
  const enter = (name: string): Guest => { const l: (string | Uint8Array)[] = [], g = r.enter(name, { backlog: 0, ping: -1, me: name, probe: () => Promise.resolve(true), close: () => {}, send: (d) => { l.push(typeof d === 'string' ? d : d.slice()); } }); out.set(g.id, l); return g; };
  const got = (g: Guest, ...kinds: string[]) => out.get(g.id)!.filter((d) => typeof d === 'string').map((d) => JSON.parse(d as string) as FromServer).filter((m) => kinds.includes(m[0]));
  const say = (g: Guest, m: FromClient) => r.hear(g, JSON.stringify(m));
  const stand = (g: Guest, X: number, Z: number) => { const p = new Pen(); p.u8(STATE); putPerson(p, person(0, X, y, Z)); r.hear(g, p.done()); };
  const belongs = (g: Guest, slots: (Stack | null)[] = []) => say(g, ['keep', { x, y, z, yaw: 0, pitch: 0, health: 20, food: 20, saturation: 5, air: 300, slots, armor: [], selected: 0, flying: false, home: null }]);
  let a: Guest, b: Guest;
  beforeAll(() => { pool = new WorkerPool(3, () => hire()); });
  afterAll(() => pool.dispose());
  beforeEach(async () => {
    out.clear();
    r = new Realm(pool, options);
    a = enter('Fern'); b = enter('Moss');
    x = Math.floor(r.spawn[0]); z = Math.floor(r.spawn[2]); y = r.spawn[1];
    for (const g of [a, b]) { stand(g, x + 0.5, z + 0.5); say(g, ['here']); }
    for (let i = 0; i < 400 && !(r.world.loaded(x, z) && r.world.loaded(x + 8, z)); i++) { r.step(); await new Promise((ok) => setTimeout(ok, 5)); }
    y = r.world.topSolid(x, z, false) + 1;
    for (const g of [a, b]) { stand(g, x + 0.5, z + 0.5); belongs(g); }
    r.step();
    out.forEach((l) => { l.length = 0; });
  }, 30000);
  const lay = (n = 5, more: Partial<Stack> = {}, at = 0.5) => { r.things.drop(x + at, y + 0.2, z + 0.5, { key: 'coal', n, ...more }, [0, 0, 0], 0); return r.things.drops.at(-1)!.id; };

  it('only confirms what somebody already has, and tells whoever was too late', () => {
    const id = lay();
    say(a, ['take', id, 5, true]); say(b, ['take', id, 5, true]);
    expect([got(a, 'give', 'took'), got(b, 'give', 'took')]).toEqual([[['took', id, 5, r.tick]], [['took', id, 0, r.tick]]]);
    say(a, ['take', 12345, 5, true]);
    expect(got(a, 'took').at(-1)).toEqual(['took', 12345, 0, r.tick]);
  });
  it('sends along what is written on something', () => {
    const id = lay(1, { key: 'iron_blade', wear: 3, lore: 'keen2' });
    say(a, ['take', id, 1, true]);
    expect(got(a, 'give', 'took')).toEqual([['give', 'iron_blade', 1, 3, false, 'keen2'], ['took', id, 1, r.tick]]);
  });
  it('still knows a pile that has become part of another one', () => {
    const [one, two] = [lay(5), lay(3)];
    for (let i = 0; i < 21; i++) r.step();
    expect(r.things.drops.map((d) => [d.id, d.s.n])).toEqual([[one, 8]]);
    say(a, ['take', two, 3, true]);
    expect([got(a, 'took'), r.things.drops.map((d) => d.s.n)]).toEqual([[['took', two, 3, r.tick]], [5]]);
  });
  it('gives a thing to whoever is closest to it, even if somebody else asked first', () => {
    stand(a, x + 1.3, z + 0.5); stand(b, x + 0.6, z + 0.5);
    r.step(); r.step();
    const id = lay();
    say(a, ['take', id, 5]); say(b, ['take', id, 5]);
    expect([got(a, 'give'), got(b, 'give'), r.things.drops[0]!.by === b]).toEqual([[], [['give', 'coal', 5, 0, true, '']], true]);
  });
  it('passes over somebody who has no room for it, or whose computer has gone silent', () => {
    stand(a, x + 1.3, z + 0.5); stand(b, x + 0.6, z + 0.5);
    r.step(); r.step();
    belongs(b, [{ key: 'coal', n: 62 }, ...Array.from({ length: 35 }, () => ({ key: 'dirt', n: 64 }))]);
    say(a, ['take', lay(), 5]);
    expect([got(a, 'give'), got(b, 'give')]).toEqual([[['give', 'coal', 3, 0, true, '']], [['give', 'coal', 2, 0, true, '']]]);
    belongs(b);
    for (let i = 0; i < 25; i++) { stand(a, x + 1.3, z + 0.5); r.step(); }
    say(a, ['take', lay(4), 4]);
    expect([got(a, 'give').length, got(b, 'give').length]).toEqual([2, 1]);
  });

  it('and two players on slow lines lose nothing and double nothing, whoever picks up what', () => {
    const rng = new Rng(Number(process.env.DICE ?? 1)), TOTAL = 60;
    let clock = 0, instant = 0, waited = 0, laid = 0, owed = 0;
    /** A line that delivers everything in order, but late. */
    const line = <T>(lag: () => number) => { const l: { at: number; d: T }[] = []; let last = 0; return { put: (d: T) => { last = Math.max(last, clock + lag()); l.push({ at: last, d }); }, get: () => { const n: T[] = []; while (l.length && l[0]!.at <= clock) n.push(l.shift()!.d); return n; }, get empty() { return !l.length; } }; };
    const players = [a, b].map((guest, i) => {
      const c = computer(guest.id), up = line<string>(() => rng.int(3, 9)), down = line<string | Uint8Array>(() => rng.int(3, 9)), { body } = c.g.player, { owe } = c.g.ui as unknown as { owe(s: Stack): void };
      (c.g.ui as unknown as { owe(s: Stack): void }).owe = (s) => { owed += s.n; owe(s); };
      body.put(x + 0.5 + i * 3, y, z + 0.5);
      return { guest, c, up, down, body, to: [body.x, body.z] as [number, number] };
    });
    const round = (walk: boolean) => {
      clock++;
      for (const p of players) for (const d of p.up.get()) r.hear(p.guest, d);
      for (const p of players) { const bytes = new Pen(); bytes.u8(STATE); putPerson(bytes, person(0, p.body.x, y, p.body.z)); r.hear(p.guest, bytes.done()); }
      r.step();
      for (const { guest, down } of players) for (const d of out.get(guest.id)!.splice(0)) if (typeof d !== 'string' || /^\["(give|took|owe)"/.test(d)) down.put(d);
      for (const p of players) {
        const { c, body } = p, had = c.said.length;
        for (const d of p.down.get()) if (typeof d === 'string') c.inside.receive(d); else { const e = new Eye(d.slice().buffer); if (e.u8() === SNAPSHOT) c.inside.reserve.put(getSnapshot(e)); }
        if (walk) { const dx = p.to[0] - body.x, dz = p.to[1] - body.z, l = Math.hypot(dx, dz), k = Math.min(1, 0.28 / (l || 1)); if (l < 0.3) p.to = [x + rng.range(-4, 5), z + rng.range(-4, 5)]; body.px = body.x; body.pz = body.z; body.x += dx * k; body.z += dz * k; }
        c.g.tick++; c.link.step();
        for (const m of c.said.slice(had)) if (m[0] === 'take') { if (m[3]) instant++; else waited++; p.up.put(JSON.stringify(m)); } else throw new Error(`said ${m[0]}`);
      }
    };
    for (let i = 0; i < 1500; i++) { if (laid < TOTAL && i % 20 === 0) { r.things.drop(x + rng.range(-4, 5), y + 0.3, z + rng.range(-4, 5), { key: 'coal', n: 3 }, [0, 0, 0], 10); laid++; } round(true); }
    for (let i = 0; i < 60; i++) round(false);
    const lying = r.things.drops.reduce((n, d) => n + d.s.n, 0), have = players.map((p) => p.c.has('coal'));
    expect(lying + have[0]! + have[1]!).toBe(TOTAL * 3);
    expect(have.every((n) => n > 20)).toBe(true);
    for (const p of players) expect(p.c.lying().reduce((n, [, k]) => n + k!, 0)).toBe(lying); // everybody sees the same
    if (process.env.TELL) console.log(JSON.stringify({ instant, waited, owed, lying, have }));
    expect(Math.min(instant, waited)).toBeGreaterThan(10); // both ways have been tried
  });
});
