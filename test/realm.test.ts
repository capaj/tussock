import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AVATARS, pack, same, unpack, type Look } from '../src/entity/look.ts';
import type { Mob } from '../src/entity/mobs.ts';
import { STEED } from '../src/entity/rides.ts';
import type { Settler } from '../src/entity/wits/folk.ts';
import type { Dragon } from '../src/entity/wits/giants.ts';
import { newKiln } from '../src/game/inventory.ts';
import { pos, unX, unZ } from '../src/game/places.ts';
import type { PlayerSave } from '../src/game/player.ts';
import { EchoMobs } from '../src/net/echo.ts';
import type { Link } from '../src/net/link.ts';
import { ABSENT, Eye, Pen, SNAPSHOT, STATE, getSnapshot, putPerson, type FromClient, type FromServer, type PersonState, type Snapshot } from '../src/net/wire.ts';
import { proper, tidy, type Guest } from '../src/server/guest.ts';
import { readCall } from '../src/server/lan.ts';
import { Realm, type Likeness, type RealmOptions } from '../src/server/realm.ts';
import { Store, readWorld } from '../src/server/store.ts';
import { homely } from '../src/server/web.ts';
import * as B from '../src/world/blocks.ts';
import { cageFor } from '../src/world/caged.ts';
import { ASIDE, UNDER, coverOf } from '../src/world/covers.ts';
import { ID, PIECE } from '../src/world/furniture.ts';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { WorkerPool } from '../src/world/pool.ts';
import { local, realmOf } from '../src/world/realms.ts';
import { hire } from '../src/server/hire.ts';
import { Play } from './workshop.ts';

const options: RealmOptions = { name: 'Testing', seed: 7, mode: 'survival', peaceful: true, duel: true, most: 4 };

class Someone {
  readonly g: Guest;
  readonly heard: FromServer[] = [];
  last: Snapshot | null = null;
  closed: string | null = null;
  answers = true;
  ping = -1;
  constructor(realm: Realm, name: string, like?: Likeness) {
    const took = () => this.ping;
    this.g = realm.enter(name, { backlog: 0, get ping() { return took(); }, me: `browser of ${name}`, probe: () => Promise.resolve(this.answers), close: (why) => { this.closed = why; }, send: (d) => { if (typeof d === 'string') this.heard.push(JSON.parse(d) as FromServer); else { const e = new Eye(d); if (e.u8() === SNAPSHOT) this.last = getSnapshot(e); } } }, like);
  }
  got<K extends FromServer[0]>(kind: K) { return this.heard.filter((m): m is Extract<FromServer, [K, ...unknown[]]> => m[0] === kind); }
}
const say = (r: Realm, s: Someone, m: FromClient) => r.hear(s.g, JSON.stringify(m));
const stand = (r: Realm, s: Someone, x: number, y: number, z: number, more: Partial<PersonState> = {}) => {
  const p = new Pen();
  p.u8(STATE);
  putPerson(p, { id: 0, x, y, z, vy: 0, yaw: 0, pitch: 0, walked: 0, pace: 0, eye: 1.62, swing: 0, draw: -1, eat: -1, health: 20, item: null, aside: null, gear: [null, null, null, null], sneaking: false, flying: false, grounded: true, climbing: false, swimming: false, dead: false, asleep: false, hurt: false, sprinting: false, burning: false, runed: false, runedLeft: false, swingsLeft: false, usesLeft: false, pets: false, sits: false, gliding: false, boosting: false, prone: false, surging: false, ride: 0, turn: 0, push: 0, side: 0, raft: 0, rx: 0, rz: 0, ...more });
  r.hear(s.g, p.done());
};
/** Is it a look that exists? */
const CHOSEN = (l: Look) => same(unpack(pack(l), AVATARS[0]!.look), l) && same(unpack(pack(l), AVATARS[5]!.look), l);
const steps = async (r: Realm, n: number) => { for (let i = 0; i < n; i++) { r.step(); await new Promise((ok) => setImmediate(ok)); } };

describe('the server world', () => {
  let pool: WorkerPool, r: Realm, a: Someone, b: Someone, x = 0, y = 0, z = 0;
  beforeAll(() => { pool = new WorkerPool(3, () => hire()); });
  afterAll(() => pool.dispose());
  beforeEach(async () => {
    r = new Realm(pool, options);
    a = new Someone(r, 'Fern'); b = new Someone(r, 'Moss');
    x = Math.floor(r.spawn[0]); z = Math.floor(r.spawn[2]);
    for (const s of [a, b]) { stand(r, s, x + 0.5, r.spawn[1], z + 0.5); say(r, s, ['here']); }
    for (let i = 0; i < 400 && !(r.world.loaded(x, z) && r.world.loaded(x + 20, z)); i++) { await steps(r, 1); await new Promise((ok) => setTimeout(ok, 5)); }
    y = r.world.topSolid(x, z, false) + 1;
    for (let h = 0; h < 3; h++) r.world.set(x + 1, y + h, z, 0);
    for (const s of [a, b]) stand(r, s, x + 0.5, y, z + 0.5);
    await steps(r, 2);
    a.heard.length = b.heard.length = 0;
  }, 30000);

  it('lets everybody hear a bell that one of them rings, and sends the settlers home', async () => {
    r.world.set(x + 1, y, z, B.station('bell', 0));
    const m = r.mobs.add('settler', x + 0.5, y, z + 3.5), hides = () => (m.wit as unknown as { hides: number }).hides;
    await steps(r, 2);
    b.heard.length = 0;
    say(r, a, ['bell', x + 30, y, z]); say(r, a, ['bell', x + 1, y + 1, z]); say(r, a, ['bell', 'x', y, z] as unknown as FromClient); // too far away, not a bell, and nonsense
    expect(hides()).toBe(0);
    say(r, a, ['fx', 'toll', x + 1.5, y + 0.5, z + 0.5]); say(r, a, ['bell', x + 1, y, z]);
    expect(hides()).toBeGreaterThan(200);
    await steps(r, 1);
    expect(b.got('fx').some((k) => k[1] === 'toll')).toBe(true);
  });
  it('shows everybody a block that one of them places', async () => {
    say(r, a, ['set', 1, x + 1, y, z, B.CRATE, 0]);
    await steps(r, 1);
    expect(r.get(x + 1, y, z)).toBe(B.CRATE);
    const [, ack, list] = a.got('sets')[0]!;
    expect(ack).toBe(1);
    expect(list.slice(0, 4)).toEqual([x + 1, y, z, B.CRATE]);
    expect(b.got('sets')[0]![2].slice(0, 4)).toEqual([x + 1, y, z, B.CRATE]);
  });
  it('lets only the first of two break a block, and tells the second the truth', async () => {
    r.world.set(x + 1, y, z, B.STONE);
    await steps(r, 1);
    a.heard.length = b.heard.length = 0;
    say(r, a, ['break', 1, x + 1, y, z, B.STONE, 1]);
    say(r, b, ['break', 1, x + 1, y, z, B.STONE, 1]);
    expect(r.things.drops.length).toBe(1);
    await steps(r, 1);
    expect(b.got('sets')[0]!.slice(1)).toEqual([1, expect.arrayContaining([x + 1, y, z, 0])]);
  });
  it('lets two people share a boat, and the one in front steer it', async () => {
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) for (let h = 0; h < 4; h++) r.world.set(x + i, y + h, z + j, h ? 0 : B.WATER);
    say(r, a, ['launch', 'oak_boat', x + 0.5, y + 0.7, z + 0.5, 0]);
    const boat = r.rides.list[0]!;
    say(r, a, ['ride', boat.id]); say(r, b, ['ride', boat.id]); say(r, b, ['ride', boat.id]);
    expect(boat.riders.map((p) => p?.name)).toEqual(['Fern', 'Moss']);
    await steps(r, 1);
    expect(b.last!.rides[0]).toMatchObject({ id: boat.id, kind: 'oak_boat', riders: [a.g.id, b.g.id] });
    stand(r, a, x + 0.5, y + 0.7, z - 1.5, { ride: boat.id });
    await steps(r, 1);
    expect(boat.m.z).toBeCloseTo(z - 1.5, 0);
    expect(b.g.body.z).toBeGreaterThan(boat.m.z);
    stand(r, b, x + 0.5, y + 0.7, z + 3.5, { ride: boat.id }); // whoever sits behind does not steer
    await steps(r, 1);
    expect(boat.m.z).toBeLessThan(z);
    r.leave(a.g, 'gone');
    await steps(r, 1);
    expect(boat.riders.map((p) => p?.name ?? null)).toEqual(['Moss', null]);
  });
  it('lets somebody win over an animal, saddle and ride it, and shows it to the others', async () => {
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) for (let h = 0; h < 4; h++) r.world.set(x + i, y + h - 1, z + j, h ? 0 : B.STONE);
    const wolf = r.mobs.add('wolf', x + 1.5, y, z + 1.5), horse = r.mobs.add('horse', x + 1.5, y, z - 1.5), seen = (m: { id: number }) => b.last!.mobs.find((q) => q.id === m.id)!;
    for (let i = 0; i < 60 && wolf.owner === null; i++) say(r, a, ['offer', wolf.id, 'bone', 'tame']);
    expect(wolf.owner).toBe('fern');
    expect(a.got('note').at(-1)![1]).toContain('ally');
    say(r, b, ['offer', wolf.id, '', 'sit']); // Moss has nothing to say here
    expect(wolf.sits).toBe(true);
    say(r, a, ['offer', wolf.id, 'bone', 'sit']); // Fern has, whatever is in their hands
    expect([wolf.sits, wolf.waits]).toEqual([false, false]);
    const ears = () => (wolf as unknown as { ears: number }).ears;
    say(r, b, ['offer', wolf.id, '', 'ask']);
    expect(ears()).toBe(0);
    say(r, a, ['offer', wolf.id, '', 'ask']);
    expect(ears()).toBeGreaterThan(0);
    say(r, a, ['offer', wolf.id, '', 'sit']);
    expect([wolf.sits, wolf.waits, ears()]).toEqual([true, true, 0]);
    a.heard.length = b.heard.length = 0;
    say(r, a, ['offer', wolf.id, 'bone', 'tame']); // one click too many: the bone comes back, and the wolf stays where it is
    say(r, b, ['offer', wolf.id, 'bone', 'tame']);
    expect([wolf.sits, a.got('give'), b.got('give')]).toEqual([true, [['give', 'bone', 1, 0, false]], [['give', 'bone', 1, 0, false]]]);
    for (let i = 0; i < 20 && horse.owner === null; i++) say(r, a, ['offer', horse.id, 'apple', 'soothe']);
    expect(horse.owner).toBe('fern');
    say(r, a, ['offer', horse.id, 'saddle', 'saddle']);
    say(r, a, ['ride', STEED + horse.id]);
    say(r, b, ['ride', STEED + horse.id]);
    await steps(r, 1);
    expect(seen(wolf)).toMatchObject({ kind: 'wolf', owner: a.g.id, sits: true, rider: 0 });
    expect(seen(horse)).toMatchObject({ kind: 'horse', owner: a.g.id, saddled: true, rider: a.g.id });
    stand(r, a, x + 1.5, y + 0.7, z - 3.5, { ride: STEED + horse.id }); // the rider's computer moves it
    await steps(r, 1);
    expect(horse.body.z).toBeCloseTo(z - 3.5, 0);
    stand(r, b, x + 1.5, y + 0.7, z + 3.5, { ride: STEED + horse.id });
    await steps(r, 1);
    expect(horse.body.z).toBeLessThan(z - 2);
    r.leave(a.g, 'gone');
    await steps(r, 1);
    expect([horse.rider, seen(horse).rider, seen(horse).owner, wolf.owner]).toEqual([null, 0, ABSENT, 'fern']);
  });
  it('ties ropes for everybody, and gives one back to whoever came too late', async () => {
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) for (let h = 0; h < 4; h++) r.world.set(x + i, y + h - 1, z + j, h ? 0 : B.STONE);
    const pig = r.mobs.add('pig', x + 1.5, y, z + 1.5), post = [x - 1, y, z + 1] as const;
    r.world.set(...post, [...B.FENCES][0]!);
    say(r, a, ['hitch', 'mob', pig.id, 0, 0, 'rope', true]);
    say(r, b, ['hitch', 'mob', pig.id, 0, 0, 'rope', true]);
    expect([a.got('give').length, b.got('give').map((m) => m.slice(1, 3))]).toEqual([0, [['rope', 1]]]);
    await steps(r, 1);
    expect(b.last!.tethers).toMatchObject([{ a: { kind: 'mob', id: pig.id }, b: { kind: 'person', id: a.g.id } }]);
    say(r, a, ['hitch', 'post', post[0], post[1], post[2], '', false]);
    await steps(r, 1);
    expect(b.last!.tethers).toMatchObject([{ a: { kind: 'mob', id: pig.id }, b: { kind: 'post', x: post[0], y: post[1], z: post[2] } }]);
    stand(r, b, x + 30.5, y, z + 0.5);
    say(r, b, ['hitch', 'post', post[0], post[1], post[2], '', false]); // out of reach
    expect(r.tethers.tied(pig)).toEqual([...post]);
    say(r, a, ['hitch', 'post', post[0], post[1], post[2], '', false]);
    expect(r.tethers.tied(pig)).toBe('hand');
    r.leave(a.g, 'gone');
    await steps(r, 1);
    expect([r.tethers.list.length, r.things.drops.map((d) => d.s.key)]).toEqual([0, ['rope']]);
  });
  it('gives a cart back that does not stand on rails, and lets nobody ride from afar', async () => {
    say(r, a, ['launch', 'cart', x + 1.5, y + 0.2, z + 0.5, 0]);
    expect(r.rides.list).toHaveLength(0);
    expect(a.got('give')[0]!.slice(1, 3)).toEqual(['cart', 1]);
    r.world.set(x + 1, y, z, B.RAIL);
    say(r, a, ['launch', 'cart', x + 1.5, y + 0.2, z + 0.5, 0]);
    const cart = r.rides.list[0]!;
    stand(r, b, x + 20.5, y, z + 0.5); await steps(r, 1);
    say(r, b, ['ride', cart.id]);
    expect(cart.riders).toEqual([null]);
    say(r, a, ['launch', 'dragon' as 'cart', x + 1.5, y + 0.2, z + 0.5, 0]);
    expect(r.rides.list).toHaveLength(1);
  });
  it('gives a boat back when there are far too many, not counting the carts that came with the world', () => {
    for (let i = 0; i < 700; i++) r.rides.launch('crate_cart', x + 40, y + 5, z + i, 0)!.old = true;
    say(r, a, ['launch', 'oak_boat', x + 0.5, y + 0.7, z + 0.5, 0]);
    expect([r.rides.launched, a.got('give')]).toEqual([1, []]);
    for (let i = 0; i < 600; i++) r.rides.launch('oak_boat', x + 44, y + 5, z + i * 2, 0);
    say(r, a, ['launch', 'oak_boat', x + 0.5, y + 0.7, z + 0.5, 0]);
    expect([r.rides.launched, a.got('give').map((m) => m.slice(1, 3))]).toEqual([601, [['oak_boat', 1]]]);
  });
  it('lets nobody make a spawner of their own, unless anything goes', () => {
    const cage = cageFor('zombie');
    say(r, a, ['set', 1, x + 1, y, z, cage, 0]);
    expect(r.get(x + 1, y, z)).toBe(0);
    say(r, a, ['set', 2, x + 1, y, z, B.BARS, 0]);
    expect(r.get(x + 1, y, z)).toBe(B.BARS);
  });
  it('shows a sign to everybody, without anything that does not belong on it', async () => {
    r.world.set(x + 1, y, z, B.SIGN);
    say(r, a, ['sign', x + 1, y, z, 'To the\u0007 mine\n>>>\n\n\nand a fifth line']);
    const [, , , , text] = b.got('sign')[0]!;
    expect(text.split('\n').length).toBeLessThanOrEqual(4);
    expect(text).toMatch(/^To the ?mine\n>>>/);
    r.world.set(x + 1, y, z, 0);
    expect(r.sim.signs.size).toBe(0);
  });
  it('refuses to change what is out of reach or was something else', async () => {
    const far = r.get(x + 20, y, z);
    say(r, a, ['set', 1, x + 20, y, z, B.STONE, far]);
    say(r, a, ['set', 2, x + 1, y, z, B.STONE, B.SAND]);
    say(r, a, ['set', 3, x + 1, y, z, 65000 & ~255 | 254, 0]);
    expect(r.get(x + 20, y, z)).toBe(far);
    expect(r.get(x + 1, y, z)).toBe(0);
    await steps(r, 1);
    expect(a.got('sets')[0]![1]).toBe(3);
    expect(a.got('sets')[0]![2]).toEqual(expect.arrayContaining([x + 20, y, z, far]));
  });
  it('gives a thing on the ground to one person only', async () => {
    r.things.drop(x + 0.5, y + 0.2, z + 0.5, { key: 'coal', n: 5 }, [0, 0, 0], 0);
    await steps(r, 1);
    const { id } = r.things.drops[0]!;
    say(r, a, ['take', id, 5]); say(r, b, ['take', id, 5]);
    expect(a.got('give')).toEqual([['give', 'coal', 5, 0, true, '']]);
    expect(b.got('give')).toEqual([]);
  });
  it('settles a crate two people reach into at once', () => {
    say(r, a, ['set', 1, x + 1, y, z, B.CRATE, 0]);
    r.sim.crate(x + 1, y, z)[3] = { key: 'coal', n: 10 };
    say(r, a, ['open', 'crate', x + 1, y, z]); say(r, b, ['open', 'crate', x + 1, y, z]);
    expect(a.got('box')[0]![2][3]).toEqual({ key: 'coal', n: 10 });
    say(r, a, ['shift', 5, [[3, 'coal', 0, -10]]]);
    say(r, b, ['shift', 6, [[3, 'coal', 0, -10]]]);
    expect(a.got('owe')).toEqual([]);
    expect(b.got('owe')).toEqual([['owe', 'coal', 10, 0, '']]);
    say(r, a, ['shift', 7, [[0, 'stone', 0, 40]]]);
    say(r, b, ['shift', 8, [[0, 'dirt', 0, 9]]]);
    const c = r.sim.crate(x + 1, y, z);
    expect(c[0]).toEqual({ key: 'stone', n: 40 });
    expect(c[1]).toEqual({ key: 'dirt', n: 9 });
    expect(b.got('box').at(-1)![1]).toBe(8);
  });
  it('shows a kiln at work', async () => {
    r.world.set(x + 1, y, z, B.KILN);
    r.sim.kiln(x + 1, y, z).slots.splice(0, 3, { key: 'iron_ore', n: 1 }, { key: 'coal', n: 1 }, null);
    say(r, a, ['open', 'kiln', x + 1, y, z]);
    await steps(r, 230);
    const done = a.got('box').at(-1)!;
    expect(r.sim.kiln(x + 1, y, z)).not.toEqual(newKiln());
    expect(done[3]).toBeGreaterThan(0);
    expect(a.got('box').length).toBeGreaterThan(10);
  });
  it('passes on blows between players, unless the house forbids it', () => {
    say(r, a, ['hit', 'person', b.g.id, 6, 0.4, 0, 0, 0]);
    expect(b.got('hurt')[0]!.slice(0, 3)).toEqual(['hurt', 6, 'Fern']);
    const calm = new Realm(r.world.pool, { ...options, duel: false }), c = new Someone(calm, 'Ash'), d = new Someone(calm, 'Elm');
    for (const s of [c, d]) { stand(calm, s, 0, 70, 0); say(calm, s, ['here']); }
    say(calm, c, ['hit', 'person', d.g.id, 6, 0.4, 0, 0, 0]);
    expect(d.got('hurt')).toEqual([]);
  });
  it('sends sounds and sparks to the others only, and only sensible ones', () => {
    say(r, a, ['audio', 'step', 'grass', x, y, z, 0.3]);
    say(r, a, ['fx', 'dust', x, y, z, B.DIRT, 1e9]);
    say(r, a, ['fx', 'constructor', x, y, z]);
    expect(b.got('audio')).toEqual([['audio', 'step', 'grass', x, y, z, 0.3]]);
    expect(b.got('fx')).toEqual([]);
    expect(a.got('audio')).toEqual([]);
  });
  it('turns the night into morning when half of them sleep', async () => {
    r.clock = 14000;
    stand(r, a, x + 0.5, y, z + 0.5, { asleep: true });
    await steps(r, 70);
    expect(b.got('sleep')[0]).toEqual(['sleep', 1, 1]);
    expect(b.got('morning')).toEqual([['morning', 1]]);
    expect(r.clock).toBeLessThan(200);
  });
  it('tells where everybody is', async () => {
    stand(r, a, x + 5.5, y + 1, z + 0.5, { item: 'torch' });
    await steps(r, 1);
    expect(b.last!.people.find((p) => p.id === a.g.id)).toMatchObject({ x: x + 5.5, item: 'torch' });
    expect(b.last!.people.length).toBe(2);
  });
  const line = (me: string) => ({ backlog: 0, ping: -1, me, send: () => {}, close: () => {}, probe: () => Promise.resolve(true) });
  it('keeps names apart, also when they come at the same moment', async () => {
    expect(await r.admit('fern', line('another browser'))).toMatch(/already here/);
    expect(await r.admit('fern', line(''))).toMatch(/already here/);
    expect(a.closed).toBeNull();
    a.answers = false;
    const both = await Promise.all(['x', 'y', 'z'].map((me) => r.admit('fern', line(me))));
    expect(both.filter((g) => typeof g !== 'string').length).toBe(1);
    expect(r.guests.size).toBe(2);
  });
  it('lets the same browser take its place again at once', async () => {
    expect(await r.admit('Fern', line('browser of Fern'))).toMatchObject({ name: 'Fern' });
    expect(a.closed).not.toBeNull();
    expect(r.guests.size).toBe(2);
  });
  it('gives somebody whose computer died everything back', async () => {
    const slots: PlayerSave['slots'] = Array(36).fill(null); slots[0] = { key: 'coal', n: 3 };
    say(r, a, ['keep', { x, y, z, yaw: 0, pitch: 0, health: 15, food: 20, saturation: 1, air: 300, slots, armor: [null, null, null, null], selected: 0, flying: false, home: null }]);
    stand(r, a, x + 3.5, y, z + 2.5, { yaw: 1 }); // the last sign of life
    a.answers = false;
    let you: PlayerSave | null = null;
    expect(await r.admit('fern', { ...line('a borrowed computer'), send: (d) => { if (typeof d === 'string') { const m = JSON.parse(d) as FromServer; if (m[0] === 'welcome') you = m[1].you; } } })).toMatchObject({ name: 'fern' });
    expect(a.closed).not.toBeNull();
    expect(b.got('leave').length).toBe(1);
    expect(you).toMatchObject({ health: 15, x: x + 3.5, z: z + 2.5 });
    expect(you!.slots[0]).toEqual({ key: 'coal', n: 3 });
  });
  const flat = (far = 8) => { for (let i = -far; i <= far; i++) for (let j = -far; j <= far; j++) for (let h = 0; h < 4; h++) r.world.set(x + i, y + h - 1, z + j, h ? 0 : B.STONE); };
  const whisked = (s: Someone) => { const m = s.got('whisk').at(-1)!; return { x: m[1], y: m[2], z: m[3], yaw: m[4], flying: m[5], who: m[6] }; };
  /** A horse of Fern's that stands ready, and Fern on its back. `go` takes it a third of a metre on and reports that. */
  const mounted = () => {
    flat(18);
    const horse = r.mobs.add('horse', x + 0.5, y, z + 0.5), way = { n: 0 };
    horse.owner = 'fern'; horse.saddled = true;
    say(r, a, ['ride', STEED + horse.id]);
    expect(horse.rider).toBe(a.g);
    return { horse, way, go: () => stand(r, a, x + 0.5 + 0.3 * ++way.n, y + 0.7, z + 0.5, { ride: STEED + horse.id, turn: -Math.PI / 2 }) };
  };
  it('lets somebody win over a pegasus with nothing but sky apples, and shows the others how they fly on it', async () => {
    flat();
    const m = r.mobs.add('pegasus', x + 1.5, y, z - 1.5), seen = () => b.last!.mobs.find((q) => q.id === m.id)!, up = (d: number) => stand(r, a, x + 1.5, y + 0.7 + d, z - 1.5 - d, { ride: STEED + m.id, grounded: d === 0 });
    for (const [key, deed] of [['apple', 'give'], ['apple', 'tame'], ['wheat', 'soothe'], ['', 'mount']] as const) for (let i = 0; i < 9; i++) say(r, a, ['offer', m.id, key, deed]);
    say(r, a, ['ride', STEED + m.id]);
    expect([m.owner, m.rider]).toEqual([null, null]);
    for (let i = 0; i < 5 && m.owner === null; i++) say(r, a, ['offer', m.id, 'sky_apple', 'tame']);
    expect(m.owner).toBe('fern');
    expect(a.got('note').at(-1)![1]).toContain('trusts you now');
    say(r, a, ['offer', m.id, 'saddle', 'saddle']);
    say(r, a, ['ride', STEED + m.id]);
    up(0);
    await steps(r, 2);
    expect(seen()).toMatchObject({ kind: 'pegasus', owner: a.g.id, saddled: true, rider: a.g.id, aloft: false });
    for (let i = 1; i <= 40; i++) { up(i * 0.4); await steps(r, 1); }
    expect(seen()).toMatchObject({ rider: a.g.id, aloft: true, y: expect.closeTo(y + 16, 0), z: expect.closeTo(z - 17.5, 0) });
    r.leave(a.g, 'gone'); // in the middle of the air
    await steps(r, 200);
    expect([m.rider, m.body.onGround, m.hp, m.owner, seen().aloft]).toEqual([null, true, m.full, 'fern', false]);
  });
  it('shows a rider going evenly, however unevenly the network brings their reports', async () => {
    const { horse, go } = mounted(), at: number[][] = [];
    for (const news of [1, 1, 0, 2, 1, 0, 2, 0, 2, 1, 1, 0, 2, 2, 0, 0, 2, 1, 0, 2, 1]) {
      for (let i = 0; i < news; i++) go();
      await steps(r, 1);
      at.push([b.last!.mobs.find((q) => q.id === horse.id)!.x, b.last!.people.find((q) => q.id === a.g.id)!.x]);
    }
    // the first gap comes as a surprise; from then on there is something in reserve
    for (const who of [0, 1]) for (const [i, p] of at.entries()) if (i > 2) expect(p[who]! - at[i - 1]![who]!, `tick ${i}`).toBeCloseTo(0.3, 2);
  });
  /** Air above, so that nothing is in the way of what goes up. */
  const open = (far = 3) => { flat(far); for (let i = -far; i <= far; i++) for (let j = -far; j <= far; j++) for (let h = 3; h < 40; h++) r.world.set(x + i, y + h, z + j, 0); };
  it('lets a rocket go up for everybody, and its stars be seen from far away', async () => {
    open();
    say(r, a, ['rocket', [x + 1.5, y + 0.15, z + 0.5], '1,1024']);
    expect(r.things.shots).toMatchObject([{ kind: 'rocket', fill: '1,1024', by: a.g }]);
    await steps(r, 1);
    expect([a.last!.shots, b.last!.shots].map((l) => l.map((s) => s.kind))).toEqual([['rocket'], ['rocket']]);
    for (const s of [a, b]) expect(s.got('audio').filter((m) => m[2] === 'rocket')).toHaveLength(1);
    stand(r, b, x + 280.5, y, z + 0.5); // four times as far as anything else can be heard
    await steps(r, 45);
    expect(r.things.shots).toHaveLength(0);
    for (const s of [a, b]) expect(s.got('fx').filter((m) => m[1] === 'stars').map((m) => [Math.abs((m[2] as unknown as number) - x - 1.5) < 4, m[5]])).toEqual([[true, '1,1024']]);
  });
  it('brings a harpoon with Loyalty back to whoever threw it, and lets nobody else catch it', async () => {
    flat(10);
    for (let h = 0; h < 8; h++) for (let i = -2; i <= 2; i++) r.world.set(x + i, y + h, z - 8, B.STONE);
    stand(r, b, x + 0.5, y, z - 4.5); // right in its way back
    say(r, a, ['lob', [x + 0.5, y + 2.6, z + 0.2], [0, 0.1, -1.6], 'harpoon', 40, 'loyal2.impale2|1|Old Tooth']);
    const shot = () => r.things.shots[0];
    for (let i = 0; i < 40 && !shot()?.home; i++) await steps(r, 1);
    await steps(r, 1);
    expect(b.last!.shots).toMatchObject([{ kind: 'harpoon', home: true, gleam: true }]);
    say(r, b, ['pluck', shot()!.id]);
    expect([r.things.shots.length, b.got('give')]).toEqual([1, []]);
    for (let i = 0; i < 100 && Math.hypot(shot()!.x - x - 0.5, shot()!.z - z - 0.5) > 0.9; i++) await steps(r, 1);
    say(r, a, ['pluck', shot()!.id]);
    expect([r.things.shots, a.got('give')]).toEqual([[], [['give', 'harpoon', 1, 40, true, 'loyal2.impale2|1|Old Tooth']]]);
  });
  it('drops such a harpoon where it is if whoever threw it has gone', async () => {
    flat(10);
    say(r, a, ['lob', [x + 0.5, y + 1.6, z + 0.2], [0, -0.2, -0.8], 'harpoon', 3, 'loyal1']);
    for (let i = 0; i < 40 && !r.things.shots[0]?.home; i++) await steps(r, 1);
    expect(r.things.shots).toHaveLength(1);
    r.leave(a.g, 'gone');
    await steps(r, 2);
    expect([r.things.shots.length, r.things.drops.map((d) => d.s).filter((d) => d.key === 'harpoon')]).toEqual([0, [{ key: 'harpoon', n: 1, wear: 3, lore: 'loyal1' }]]);
  });
  it('sets all the experience free that a grindstone gets out of two swords, but not any amount', () => {
    const free = () => r.things.orbs.reduce((n, o) => n + o.n, 0);
    say(r, a, ['shed', [x + 0.5, y + 0.7, z + 0.5], 403]);
    expect(free()).toBe(403);
    say(r, a, ['shed', [x + 0.5, y + 0.7, z + 0.5], 60000]);
    expect(free()).toBe(403);
  });
  it('lets a guest with Bane of Arthropods slow a spider down, but not for longer than there is', () => {
    flat();
    const spider = r.mobs.add('spider', x + 1.5, y, z + 0.5);
    spider.hp = 100;
    say(r, a, ['hit', 'mob', spider.id, 6, 0.4, 0, 0, 71]);
    expect([spider.hp, spider.has('slow')]).toEqual([100, 0]);
    say(r, a, ['hit', 'mob', spider.id, 6, 0.4, 0, 0, 70]);
    expect([spider.hp, spider.has('slow'), (spider as unknown as { brews: Map<string, { left: number }> }).brews.get('slow')?.left]).toEqual([94, 4, 70]);
  });
  it('lets nobody launch a rocket out of reach or with nonsense in it', () => {
    open();
    say(r, a, ['rocket', [x + 40, y, z], '2']);
    say(r, a, ['rocket', [x, null as unknown as number, z], '2']);
    say(r, a, ['rocket', [x, y, z], 7 as unknown as string]);
    expect(r.things.shots).toEqual([]);
    say(r, a, ['rocket', [x + 0.5, y + 0.2, z + 0.5], '9,constructor']);
    expect(r.things.shots.map((s) => s.fill)).toEqual(['']);
    stand(r, b, x + 0.5, y, z + 0.5, { dead: true });
    say(r, b, ['rocket', [x + 0.5, y + 0.2, z + 0.5], '2']);
    expect(r.things.shots).toHaveLength(1);
  });
  it('lets the stars of a rocket that pulled somebody along hurt them, and others only where people may', () => {
    open();
    const e = new Someone(r, 'Ash'), all = [a, b, e], X = x + 0.5, H = y + 30, Z = z + 0.5;
    for (const duel of [true, false]) {
      (r as unknown as { duel: boolean }).duel = duel;
      for (const [who, dx] of [[a, 0], [b, 2], [e, 30]] as const) { stand(r, who, X + dx, H, Z, { gliding: who === a }); say(r, who, ['here']); who.g.next(); who.heard.length = 0; }
      say(r, a, ['salute', [X, H + 0.3, Z], [1.5, 0, 0], '']); // without a star nothing happens
      say(r, a, ['salute', [X + 60, H + 0.3, Z], [1.5, 0, 0], '1,002']); // that is somewhere else
      say(r, a, ['salute', [X, H + 0.3, Z], [99, 0, 0], '1,002']);
      expect(all.flatMap((q) => q.heard)).toEqual([]);
      say(r, a, ['salute', [X, H + 0.3, Z], [1.5, 0, 0], '1,002']);
      expect(a.got('hurt').map((m) => m.slice(0, 3))).toEqual([['hurt', 7, 'a firework rocket']]);
      expect(b.got('hurt').map((m) => m.slice(1, 3))).toEqual(duel ? [[expect.closeTo(7 * Math.sqrt(1 - Math.hypot(2, 0.3) / 5), 5), 'a firework rocket from Fern']] : []);
      expect(e.got('hurt')).toEqual([]);
      for (const q of all) expect(q.got('fx')).toEqual([['fx', 'stars', X, H + 0.3, Z, '1,002', 1.5, 0, 0]]);
    }
  });
  it('keeps Ender chests private and carries each one over a restart with its own compass mark', () => {
    const chest = B.ALIASES.get('ender_chest')!;
    r.world.set(x + 1, y, z, chest);
    for (const [s, n] of [[a, 2], [b, 7]] as const) {
      say(r, s, ['ender', x + 1, y, z]);
      say(r, s, ['keep', { x, y, z, yaw: 0, pitch: 0, health: 20, food: 20, saturation: 5, air: 300, slots: [], armor: [], selected: 0, flying: false, home: null,
        ender: [{ key: 'netherite_ingot', n }], lodestone: [x + n, y, z] }]);
      expect(s.g.view).toBeNull();
    }
    const next = new Realm(r.world.pool, options);
    next.restore(JSON.parse(JSON.stringify(r.save())));
    for (const [name, n] of [['Fern', 2], ['Moss', 7]] as const) {
      const me = new Someone(next, name).got('welcome')[0]![1].you!;
      expect(me.ender?.[0]).toEqual({ key: 'netherite_ingot', n });
      expect(me.lodestone).toEqual([x + n, y, z]);
    }
  });
  it('passes on a spectral hit and shows the outline to other players', async () => {
    const h = y + 30;
    stand(r, a, x + 0.5, h, z + 0.5);
    stand(r, b, x + 5.5, h, z + 0.5);
    await steps(r, 2);
    say(r, a, ['shoot', [x + 1, h + 1, z + 0.5], [1.5, 0, 0], 2, true, 0, 0.4, true]);
    await steps(r, 5);
    expect(b.got('dose')).toEqual([['dose', 'glowing', 1, 200, 1, 'Fern']]);
    stand(r, b, x + 5.5, h, z + 0.5, { glowing: true });
    await steps(r, 4);
    expect(a.last!.people.find((q) => q.id === b.g.id)?.glowing).toBe(true);
  });
  it('lets a witch know how somebody is and what is at work in them', async () => {
    stand(r, a, x + 0.5, y, z + 0.5, { health: 7, slowed: true, poisoned: true });
    await steps(r, 2);
    expect([a.g.health, a.g.has('slow'), a.g.has('venom'), a.g.has('weak'), a.g.has('swift')]).toEqual([7, 1, 1, 0, 0]);
  });
  it('shows somebody on wings, and remembers them if they go in the middle of a flight', async () => {
    const slots: PlayerSave['slots'] = Array(36).fill(null), mine = (gliding?: unknown) => ({ x, y, z, yaw: 0, pitch: 0, health: 15, food: 20, saturation: 1, air: 300, slots, armor: [null, { key: 'elytra', n: 1, wear: 9 }, null, null], selected: 0, flying: false, home: null, ...(gliding !== undefined && { gliding }) }) as PlayerSave;
    expect([tidy(mine(true))!.gliding, tidy(mine('yes'))!.gliding, tidy(mine())!.armor[1]]).toEqual([true, undefined, { key: 'elytra', n: 1, wear: 9 }]);
    say(r, a, ['keep', mine()]);
    for (let i = 1; i < 5; i++) { stand(r, a, x + 0.5 + i * 1.6, y + 30, z + 0.5, { gliding: true, boosting: i > 2, grounded: false, gear: [null, 'elytra', null, null] }); await steps(r, 1); }
    await steps(r, 3);
    expect(b.last!.people.find((q) => q.id === a.g.id)).toMatchObject({ gliding: true, boosting: true, prone: false, surging: false, gear: [null, 'elytra', null, null] });
    expect(a.g.body.h).toBe(0.6);
    const kept = () => (JSON.parse(JSON.stringify(r.save())) as ReturnType<Realm['save']>).people.find(([n]) => n === 'fern')![1];
    expect(kept()).toMatchObject({ gliding: true, x: expect.closeTo(x + 6.9, 1), y: y + 30 });
    stand(r, a, x + 0.5, y, z + 0.5, { prone: true });
    await steps(r, 1);
    expect([a.g.body.h, 'gliding' in kept()]).toEqual([0.6, false]);
  });
  it('is not behind for longer than it has to be', async () => {
    const at = (d: number) => stand(r, a, x + 0.5 + d, y, z + 0.5), where = () => a.g.body.x - x - 0.5;
    let n = 0;
    at(++n * 0.05); at(++n * 0.05);
    await steps(r, 1);
    const behind: number[] = [];
    for (let i = 0; i < 130; i++) { at(++n * 0.05); await steps(r, 1); behind.push(Math.round((n * 0.05 - where()) / 0.05)); }
    expect([behind[0], behind.at(-1)]).toEqual([1, 0]); // the network has been good for a while
    for (let i = 1; i <= 9; i++) at(n * 0.05 + 0.3 * i); // a whole lot at once
    await steps(r, 4);
    expect(where()).toBeCloseTo(n * 0.05 + 2.7, 2);
    at(0); at(0.3); at(0.6); stand(r, a, x + 15.5, y, z + 0.5); // suddenly somewhere else: that counts at once
    expect(where()).toBe(15);
  });
  it('leaves a horse where its rider got off, and keeps the last place of somebody who goes', async () => {
    const { horse, way, go } = mounted();
    for (let i = 0; i < 3; i++) { go(); await steps(r, 1); }
    go(); go(); go(); say(r, a, ['alight']);
    expect([horse.rider, a.g.body.x]).toEqual([null, expect.closeTo(x + 0.5 + 0.3 * way.n, 2)]);
    expect(horse.body.x).toBeCloseTo(x + 0.5 + 0.3 * way.n, 1); // people sit a little in front of its middle
    expect(Math.hypot(horse.body.vx, horse.body.vz)).toBeLessThan(0.35); // it is not flung ahead for the way it had to make up
    a.g.belongings = { ...tidy({ x, y, z, slots: [], armor: [] })!, health: 20 };
    for (const d of [1, 1.3, 1.6, 1.9]) stand(r, a, x + 0.5 + d, y, z + 0.5);
    r.leave(a.g, 'gone');
    expect(r.belongings.get('fern')!.x).toBeCloseTo(x + 2.4, 2);
  });
  it('brings somebody to somebody else, facing them, and tells both', async () => {
    flat();
    stand(r, a, x + 6.5, y, z + 6.5); stand(r, b, x + 0.5, y, z + 0.5, { yaw: 0 }); // Moss looks towards -z
    say(r, a, ['visit', b.g.id]);
    const w = whisked(a), dx = b.g.body.x - w.x, dz = b.g.body.z - w.z;
    expect([w.who, w.flying, w.y]).toEqual(['Moss', false, y]);
    expect(Math.hypot(dx, dz)).toBeGreaterThan(0.9);
    expect(Math.hypot(dx, dz)).toBeLessThan(3.6);
    expect(w.z).toBeLessThan(b.g.body.z);
    expect(-Math.sin(w.yaw) * dx - Math.cos(w.yaw) * dz).toBeCloseTo(Math.hypot(dx, dz), 5);
    expect(b.got('say')).toEqual([['say', null, 'Fern came to you']]);
    say(r, a, ['visit', b.g.id]); // twice in a moment is an accident
    expect(a.got('whisk').length).toBe(1);
    await steps(r, 10);
    say(r, a, ['visit', b.g.id]);
    expect(a.got('whisk').length).toBe(2);
  });
  it('lets two who visit each other at the same moment meet, and follows somebody who has just been brought elsewhere', async () => {
    flat(20);
    stand(r, a, x - 14.5, y, z + 0.5); stand(r, b, x + 15.5, y, z + 0.5);
    say(r, a, ['visit', b.g.id]); say(r, b, ['visit', a.g.id]);
    const [p, q] = [whisked(a), whisked(b)], d = Math.hypot(p.x - q.x, p.z - q.z);
    expect(d).toBeGreaterThan(0.9); expect(d).toBeLessThan(3.6);
    expect(Math.abs(p.x - x - 15.5)).toBeLessThan(3.6);
    const c = new Someone(r, 'Ash');
    stand(r, c, x + 0.5, y, z + 12.5); say(r, c, ['here']);
    say(r, c, ['visit', a.g.id]); // whose computer still says where they were
    expect(Math.hypot(whisked(c).x - p.x, whisked(c).z - p.z)).toBeLessThan(3.6);
    stand(r, a, p.x, y, p.z); stand(r, a, x - 14.5, y, z + 0.5); // there, and off again on foot
    await steps(r, 10);
    say(r, c, ['visit', a.g.id]);
    expect(Math.hypot(whisked(c).x - x + 14.5, whisked(c).z - z - 0.5)).toBeLessThan(3.6);
  });
  it('takes somebody through a portal into the Nether once the land there has come up, and back again', async () => {
    flat(12);
    for (let i = -1; i <= 2; i++) for (let h = 0; h <= 4; h++) r.world.set(x + 4 + i, y + h, z + 5, i < 0 || i > 1 || !h || h > 3 ? B.OBSIDIAN : 0);
    say(r, a, ['spark', x + 4, y, z + 5]);
    await steps(r, 2);
    expect(r.get(x + 4, y + 1, z + 5) & 255).toBe(B.NETHER_PORTAL);
    const through = async (who: Someone, px: number, py: number, pz: number) => {
      const n = who.got('whisk').length;
      stand(r, who, px, py, pz);
      for (let i = 0; i < 900 && who.got('whisk').length === n; i++) { stand(r, who, px, py, pz); await steps(r, 1); await new Promise((ok) => setTimeout(ok, 3)); }
      expect(who.got('whisk')).toHaveLength(n + 1);
      const m = who.got('whisk').at(-1)!;
      expect([m[5], m[7]]).toEqual([false, true]);
      return m;
    };
    const there = await through(a, x + 5, y + 1, z + 5.5);
    expect([realmOf(there[1]), there[6]]).toEqual([1, 'the Nether']);
    expect(Math.abs(local(there[1]) - x / 8)).toBeLessThan(18);
    expect(r.get(Math.floor(there[1]), Math.floor(there[2]), Math.floor(there[3])) & 255).toBe(B.NETHER_PORTAL);
    // their computer puts them down over there; they step out of it, and in again
    stand(r, a, there[1], there[2], there[3]);
    await steps(r, 20);
    expect(a.g.goal).toBeNull();
    stand(r, a, there[1] + 4, there[2], there[3] + 4);
    await steps(r, 20);
    const back = await through(a, there[1], there[2], there[3]);
    expect([Math.floor(back[1]) - x, back[2], Math.floor(back[3]) - z, back[6]]).toEqual([5, y + 1, 5, 'the Overworld']);
    // the way out of the End is up to their own computer, which knows where their bed is
    stand(r, a, x + 0.5, y, z + 0.5);
    await steps(r, 2);
    r.ferry(a.g, null, 0, 'the Overworld', []);
    expect(a.got('home')).toHaveLength(1);
  }, 60_000);
  it('does not wait forever for somebody who never arrives', async () => {
    flat(20);
    stand(r, a, x - 14.5, y, z + 0.5); stand(r, b, x + 15.5, y, z + 0.5);
    say(r, a, ['visit', b.g.id]); // but a stays, because they fell in that very moment
    await steps(r, 60);
    say(r, b, ['visit', a.g.id]);
    expect(whisked(b).x).toBeLessThan(x - 10);
  });
  it('brings nobody to themselves, to nobody or to the fallen', async () => {
    for (const id of [a.g.id, 99, -1, 0, null, 'Moss', {}] as number[]) say(r, a, ['visit', id]);
    expect([a.got('whisk'), a.got('say')]).toEqual([[], []]);
    stand(r, b, x + 0.5, y, z + 0.5, { dead: true });
    say(r, a, ['visit', b.g.id]);
    expect([a.got('whisk').length, a.got('say').at(-1)![2]]).toEqual([0, 'Moss has just fallen. Try again in a moment']);
    const c = new Someone(r, 'Ash');
    say(r, a, ['visit', c.g.id]);
    expect([a.got('whisk').length, a.got('say').at(-1)![2]]).toEqual([0, 'Ash is still on the way here']);
    say(r, c, ['visit', a.g.id]); // not on screen yet
    say(r, b, ['visit', a.g.id]); // has other worries
    expect([c.got('whisk'), b.got('whisk')]).toEqual([[], []]);
  });
  it('puts a visitor exactly where somebody is if there is no room beside them', () => {
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) for (let h = -1; h < 6; h++) r.world.set(x + i, y + h, z + j, i || j || h < 0 ? B.STONE : 0);
    stand(r, b, x + 0.5, y, z + 0.4);
    say(r, a, ['visit', b.g.id]);
    expect(whisked(a)).toMatchObject({ x: b.g.body.x, y, z: b.g.body.z });
  });
  it('leaves boats and animals behind on a visit, and hands their ropes back', async () => {
    flat();
    const pig = r.mobs.add('pig', x + 1.5, y, z + 1.5), hen = r.mobs.add('hen', x - 1.5, y, z + 1.5);
    say(r, a, ['hitch', 'mob', pig.id, 0, 0, 'rope', true]); say(r, a, ['hitch', 'mob', hen.id, 0, 0, 'rope', true]);
    stand(r, b, x + 4.5, y, z + 0.5);
    say(r, a, ['visit', b.g.id]); // a few steps: they come along
    expect([a.got('whisk').length, r.tethers.all(a.g).length, a.got('give').length]).toEqual([1, 2, 0]);
    await steps(r, 10);
    for (let j = 0; j < 2; j++) for (let i = -2; i <= 2; i++) for (let h = 0; h < 4; h++) r.world.set(x + 20 + i, y + h - 1, z + j, h ? 0 : B.STONE);
    stand(r, b, x + 20.5, y, z + 0.5);
    say(r, a, ['launch', 'oak_boat', x + 0.5, y, z + 0.5, 0]);
    const boat = r.rides.list.find((q) => q.boat)!; // there are carts in the mines below as well
    say(r, a, ['ride', boat.id]);
    expect(boat.riders[0]).toBe(a.g);
    say(r, a, ['visit', b.g.id]);
    expect([a.got('whisk').length, r.tethers.all(a.g).length, a.got('give')]).toEqual([2, 0, [['give', 'rope', 2, 0, false]]]);
    expect(boat.riders).toEqual([null, null]);
    await steps(r, 2);
    expect(r.things.drops.filter((d) => d.s.key === 'rope')).toEqual([]);
  });
  /** Somebody puts up a waystone at a height at which nothing is in its way, and hears about it. */
  const raise = (s: Someone, n: number, i: number, j: number, facing = 0) => {
    say(r, s, ['set', n, x + i, y, z + j, B.voxel(B.WAYSTONE, facing), 0]); say(r, s, ['set', n + 1, x + i, y + 1, z + j, B.voxel(B.WAYSTONE, facing | 8), 0]);
    return [x + i, y, z + j] as const;
  };
  it('tells everybody only about the waystones they know themselves', async () => {
    flat();
    const at = raise(a, 1, 3, 0);
    expect([a.got('stone'), b.got('stone')]).toEqual([[['stone', ...at, expect.stringMatching(/^\w+ \w+$/), true]], []]);
    say(r, b, ['name', ...at, 'Mine']); say(r, a, ['name', ...at, ' Home\n']);
    expect([a.got('stone').at(-1), b.got('stone')]).toEqual([['stone', ...at, 'Home', true], []]);
    say(r, b, ['wake', ...at]); say(r, b, ['name', ...at, 'Mine']);
    expect(b.got('stone')).toEqual([['stone', ...at, 'Home', false]]);
    say(r, b, ['wake', ...at]); // their page has forgotten what it was told
    expect(b.got('stone').length).toBe(2);
    say(r, a, ['name', ...at, 'Old Mill']);
    expect([a.got('stone').at(-1)![4], b.got('stone').at(-1)![4]]).toEqual(['Old Mill', 'Old Mill']);
    r.leave(b.g, 'gone');
    const again = new Someone(r, 'moss'), stones = (s: Someone) => { const [, w] = s.got('welcome')[0]!; return w.stones; };
    expect([stones(again), stones(new Someone(r, 'Ash'))]).toEqual([[[pos(...at), 'Old Mill', false]], []]);
    say(r, a, ['forget', ...at]);
    expect([a.got('stone').at(-1), again.got('stone')]).toEqual([['stone', ...at, null, true], []]);
    say(r, a, ['break', 5, at[0], y + 1, at[2], B.WAYSTONE, 1]);
    await steps(r, 2);
    expect([again.got('stone'), r.sim.stones.all.size, r.get(...at)]).toEqual([[['stone', ...at, null, false]], 0, 0]);
  });
  it('has waystones of old beside homesteads whose people have moved in', async () => {
    const t = r.world.terrain, homes = [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((i) => homesteadAt(t, Math.floor(x / 224) + i, Math.floor(z / 224) + j))).filter((s) => !!s).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z)).slice(0, 4);
    const found: string[] = [];
    for (const s of homes) {
      for (const p of [a, b]) stand(r, p, s.x + s.w / 2, s.y + 30, s.z + s.d + 12.5);
      const settled = () => [-40, 40].every((i) => [-40, 40].every((j) => r.world.loaded(s.x + i, s.z + j))) && !r.mobs.comers.homes.size;
      for (let i = 0; i < 600 && !settled(); i++) { await steps(r, 1); await new Promise((ok) => setTimeout(ok, 5)); }
      await steps(r, 25);
      const lived = [...r.world.edits.values()].some((e) => [...e].some(([, v]) => PIECE[v & 255] || (v & 255) === B.MOSSY_RUBBLE));
      if ([...r.sim.stones.all.keys()].some((k) => Math.hypot(unX(k) - s.x - s.w / 2, unZ(k) - s.z - s.d) < 6)) found.push(lived ? 'lived in' : 'bare');
    }
    expect([homes.length, found.length > 0, found.every((f) => f === 'lived in')]).toEqual([4, true, true]);
  }, 20000);
  it('wakes no waystone from afar, and none that is not there', () => {
    flat(20);
    const at = raise(a, 1, 3, 0);
    stand(r, b, x + 19.5, y, z + 0.5);
    for (const [i, j, h] of [[3, 0, 0], [3, 0, 1], [5, 0, 0]] as const) say(r, b, ['wake', x + i, y + h, z + j]);
    say(r, a, ['wake', x + 5, y, z]);
    for (const bad of [['wake'], ['wake', 'a', y, z], ['name', ...at], ['name', ...at, 5], ['forget', null, 1, 2], ['warp', {}, 0, 0], ['warp', ...at, 1]]) say(r, b, bad as unknown as FromClient);
    expect([b.got('stone').filter((m) => m[4] !== null), b.got('warp'), r.sim.stones.all.size]).toEqual([[], [], 1]);
  });
  it('brings somebody from one waystone to another, and the animals that are with them as soon as they are there', async () => {
    flat(16);
    const from = raise(a, 1, -2, 2), to = [x + 14, y, z - 4] as const;
    stand(r, a, x + 12.5, y, z - 3.5); raise(a, 3, 14, -4, 3); stand(r, a, x + 0.5, y, z + 0.5);
    const cow = r.mobs.add('shagbrow', x + 1.5, y, z + 1.5), dog = r.mobs.add('wolf', x - 1.5, y, z + 0.5), pig = r.mobs.add('pig', x + 2.5, y, z - 1.5), near = (m: { seed: number }) => { const q = r.mobs.list.find((o) => o.seed === m.seed)!.body; return Math.hypot(q.x - to[0] - 0.5, q.z - to[2] - 0.5) < 5; };
    dog.owner = 'fern';
    say(r, a, ['hitch', 'mob', cow.id, 0, 0, 'rope', true]);
    a.heard.length = 0;
    say(r, a, ['warp', ...to]);
    expect([a.got('warp'), b.got('warp'), a.got('give')]).toEqual([[['warp', ...to]], [], []]);
    await steps(r, 4); // on the way: the land there takes its time to come up on their screen
    expect([near(cow), near(dog), near(pig)]).toEqual([false, false, false]);
    stand(r, a, to[0] - 0.5, y, to[2] + 0.5);
    await steps(r, 2);
    expect([near(cow), near(dog), near(pig)]).toEqual([true, true, false]);
    expect(r.tethers.all(a.g).map((t) => (r.tethers.other(t, a.g) as Mob).seed)).toEqual([cow.seed]);
    await steps(r, 20);
    expect([r.tethers.all(a.g).length, a.got('give'), r.things.drops.filter((d) => d.s.key === 'rope')]).toEqual([1, [], []]);
    expect(r.mobs.list.filter((m) => m.seed === cow.seed || m.seed === dog.seed).length).toBe(2);
    say(r, a, ['warp', ...from]); // and back
    expect(a.got('warp').at(-1)).toEqual(['warp', ...from]);
  });
  it('lets nobody travel who neither stands at a waystone nor holds up what carries them, nor to one they do not know', async () => {
    flat(20);
    raise(a, 1, 3, 0); const other = raise(a, 3, 5, 5), there = [x + 3, y, z] as const;
    stand(r, a, x - 17.5, y, z + 0.5);
    say(r, a, ['warp', ...there]);
    expect(a.got('warp')).toEqual([]);
    for (const [i, how] of [{ item: 'warp_stone' }, { aside: 'warp_scroll' }].entries()) { await steps(r, 10); stand(r, a, x - 17.5, y, z + 0.5, how); say(r, a, ['warp', ...there]); expect(a.got('warp').length).toBe(i + 1); }
    say(r, a, ['warp', ...other]); // twice in a moment is an accident
    stand(r, b, x + 3.5, y, z + 1.5, { item: 'warp_stone' });
    say(r, b, ['warp', ...other]);
    expect([a.got('warp').length, b.got('warp'), b.got('stone')]).toEqual([2, [], [['stone', ...other, null, false]]]);
    stand(r, a, x + 3.5, y, z + 1.5, { dead: true }); await steps(r, 10);
    say(r, a, ['warp', ...other]);
    expect(a.got('warp').length).toBe(2);
  });
  it('gives back the ropes of whoever stays behind, and lets the way go when somebody never arrives', async () => {
    flat(16);
    raise(a, 1, 2, 2); stand(r, a, x + 12.5, y, z + 0.5); const to = raise(a, 3, 14, 0); stand(r, a, x + 0.5, y, z + 0.5);
    const hen = r.mobs.add('hen', x + 1.5, y, z + 0.5), cow = r.mobs.add('shagbrow', x - 1.5, y, z + 0.5);
    for (const m of [hen, cow]) say(r, a, ['hitch', 'mob', m.id, 0, 0, 'rope', true]);
    hen.body.put(x - 14.5, y, z + 0.5); // at the end of a long rope
    say(r, a, ['warp', ...to]);
    expect([a.got('warp').length, a.got('give')]).toEqual([1, [['give', 'rope', 1, 0, false]]]);
    await steps(r, 210); // their computer never got there
    expect([a.g.along, r.mobs.list.find((m) => m.seed === cow.seed)!.body.x < x + 8]).toEqual([null, true]);
  });
  it('lets both of them trade with the same settler, and gives back what was paid too much', async () => {
    const m = r.mobs.add('settler', x + 1.5, y, z + 0.5, false, 0), w = m.wit!;
    await steps(r, 3);
    const i = w.wares.findIndex((t) => t.rank === 0 && t.get.key === 'penny'), t = w.wares[i]!, late = w.wares.findIndex((q) => q.rank > 1), [price] = t.give;
    say(r, a, ['offer', m.id, '', 'ask']);
    await steps(r, 2);
    expect(b.last!.mobs.find((q) => q.id === m.id)).toMatchObject({ kind: 'settler', begs: true });
    a.heard.length = b.heard.length = 0;
    say(r, a, ['trade', m.id, i, t.uses - 2]);
    expect([a.got('give'), a.got('owe')]).toEqual([[], []]); // the browser has seen to it already
    say(r, b, ['trade', m.id, i, 5]); // sees the same offer, but there are only two left
    expect([b.got('give'), b.got('owe')]).toEqual([[['give', price!.key, price!.n * 3, 0, false]], [['owe', 'penny', 3, 0, '']]]);
    b.heard.length = 0;
    say(r, b, ['trade', m.id, late, 1]); // nobody has offered that yet
    expect([b.got('give').map((q) => q.slice(1, 3)), b.got('owe').map((q) => q.slice(1, 3))]).toEqual([w.wares[late]!.give.map((q) => [q.key, q.n]), [[w.wares[late]!.get.key, w.wares[late]!.get.n]]]);
    await steps(r, 12);
    expect(b.last!.mobs.find((q) => q.id === m.id)!.gift).toEqual(m.gift);
    expect(m.gift[0] & (1 << i)).toBeGreaterThan(0);
    b.heard.length = 0;
    for (const bad of [[m.id, i, 0], [m.id, i, 65], [m.id, 15, 1], [m.id, -1, 1], [m.id, 0.5, 1], [999999, i, 1], ['x', i, 1], [m.id, i]]) say(r, b, ['trade', ...bad] as unknown as FromClient);
    expect([b.got('give'), b.got('owe')]).toEqual([[], []]);
    m.collar = 2; // is grateful: what comes back is what was paid
    m.body.put(x + 30, y, z);
    say(r, b, ['trade', m.id, i, 2]);
    expect(b.got('give')).toEqual([['give', price!.key, Math.round(price!.n * 0.6) * 2, 0, false]]);
  });
  it('shows everybody a butcher as one, with the same goods, and lets them trade', async () => {
    const m = r.mobs.add('settler', x + 1.5, y, z + 0.5, false, 5), w = m.wit as Settler;
    w.enroll(); m.dye = 10; // has learned it at a smokehouse
    await steps(r, 3);
    const theirs = new EchoMobs(new Play(), { player: null } as unknown as Link);
    theirs.follow(b.last!.mobs, () => null, () => null);
    const q = theirs.list.find((k) => k.id === m.id)!, { wares, job } = q.wit as Settler, i = wares.findIndex((t) => t.rank === 0 && t.get.key === 'penny');
    expect([w.job, job, wares]).toEqual(['butcher', 'butcher', w.wares]);
    say(r, b, ['trade', m.id, i, 1]);
    expect([b.got('give'), b.got('owe')]).toEqual([[], []]);
    await steps(r, 12);
    expect((m.wit!.save() as Record<string, number>)[`u${i}`]).toBe(1);
  });
  it('shows a dragon from afar, keeps its summit in the world, and lets people reach around its size', async () => {
    const m = r.mobs.add('dragon', x + 230.5, y + 30, z + 0.5), goat = r.mobs.add('goat', x + 200.5, y + 30, z + 0.5), far = () => r.world.loaded(x + 230, z), here = (s: Someone, q: { id: number }) => s.last!.mobs.some((k) => k.id === q.id);
    m.tick = goat.tick = () => {}; // both stay where they are
    goat.wit!.stays = true;
    m.wit!.stays = true;
    (m.wit as Dragon).home = [x + 230.5, y, z + 0.5];
    await steps(r, 2);
    expect([here(b, m), here(b, goat)]).toEqual([true, false]);
    for (let i = 0; i < 300 && !far(); i++) { await steps(r, 1); await new Promise((ok) => setTimeout(ok, 5)); }
    expect(far()).toBe(true);
    b.heard.length = 0;
    m.body.put(x + 130.5, y, z + 0.5);
    m.say('howl');
    goat.body.put(x + 130.5, y, z + 0.5);
    goat.say('howl');
    expect(b.heard.filter((q) => q[0] === 'audio').map((q) => q.slice(1, 4))).toEqual([['voice', 'dragon', 'howl']]);
    // its body is long: what is close to a claw is far from its middle
    r.peaceful = false;
    goat.body.put(x + 13, y, z + 0.5);
    m.body.put(x + 13, y, z + 0.5);
    say(r, a, ['hit', 'mob', goat.id, 6, 0, 0, 0, 0]);
    say(r, a, ['hit', 'mob', m.id, 6, 0, 0, 0, 0]);
    expect([goat.hp === goat.full, m.hp < m.full, m.foe === a.g]).toEqual([true, true, true]);
    m.hurtTime = 0;
    m.body.put(x + 16, y, z + 0.5);
    const { hp } = m;
    say(r, a, ['hit', 'mob', m.id, 6, 0, 0, 0, 0]);
    expect(m.hp).toBe(hp);
  });
  it('calls the king of the barrow for whoever hangs up the third skull', async () => {
    for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) for (let h = 0; h < 6; h++) r.world.set(x + i, y + h - 1, z + j, h ? 0 : B.STONE);
    r.world.set(x + 1, y, z, B.CAMPFIRE);
    const king = () => r.mobs.list.find((m) => m.kind === 'barrow_king'), hang = (s: Someone) => say(r, s, ['hang', x + 1, y, z, 'soot_skull']);
    hang(a); hang(b); hang(a);
    await steps(r, 45);
    expect(king()).toBeUndefined(); // not in a peaceful world
    r.peaceful = false;
    await steps(r, 45);
    expect(king()).toBeDefined();
    expect([r.sim.fires.size, b.got('fire').at(-1)]).toEqual([0, ['fire', x + 1, y, z, []]]);
    expect(b.last!.mobs.find((q) => q.kind === 'barrow_king')).toMatchObject({ dead: false });
    expect([a, b].map((s) => s.got('note').some((n) => n[1].includes('ground begins to shake')))).toEqual([true, true]);
    b.heard.length = 0;
    hang(b); // the fire is free again
    expect([b.got('give'), r.sim.fires.size]).toEqual([[], 1]);
  });
  it('starts where it always has, wherever a new world would start', () => {
    const save = JSON.parse(JSON.stringify({ ...r.save(), spawn: [r.spawn[0] + 300, 90, -40.5, 1.25] })), next = new Realm(r.world.pool, options, save.spawn);
    next.restore(save);
    expect([next.spawn, next.save().spawn, new Someone(next, 'Fern').got('welcome')[0]![1].spawn]).toEqual([save.spawn, save.spawn, save.spawn]);
  });
  it('keeps the grudges of the bands with the world', () => {
    r.mobs.raids.grudges.set('fern', 5000);
    const save = JSON.parse(JSON.stringify(r.save())), next = new Realm(r.world.pool, options);
    next.restore(save);
    expect([...next.mobs.raids.grudges]).toEqual([['fern', 5000]]);
    for (const odd of [undefined, null, 5, [[1, 2]], [['a', null]], ['x']]) { const o = new Realm(r.world.pool, options), s = JSON.parse(JSON.stringify(save)); s.mobs.grudges = odd; o.restore(s); expect(o.mobs.raids.grudges.size).toBe(0); }
  });
  it('papers a wall for everybody, and tells whoever came too late what hangs there', async () => {
    const teal = coverOf('wallpaper_damask_teal'), rose = coverOf('paint_rose'), at = [x + 1, y, z, 1] as const;
    r.world.set(x + 1, y, z, B.OAK_PLANKS);
    say(r, a, ['lay', ...at, teal, 0, true]);
    expect([r.world.laidAt(...at), b.got('laid'), a.got('laid')]).toEqual([teal, [['laid', ...at, teal]], []]);
    say(r, b, ['lay', ...at, rose, 0, true]); // Moss has not heard of it yet, and gets the pot of paint back
    expect([r.world.laidAt(...at), b.got('laid').at(-1), b.got('give')]).toEqual([teal, ['laid', ...at, teal], [['give', 'paint_rose', 1, 0, false]]]);
    say(r, b, ['lay', ...at, rose, teal, true]);
    say(r, a, ['lay', ...at, 0, teal, true]); // Fern has pulled down what was not there any more
    expect([r.world.laidAt(...at), a.got('laid').at(-1), a.got('owe')]).toEqual([rose, ['laid', ...at, rose], [['owe', 'wallpaper_damask_teal', 1, 0]]]);
    // nonsense is not listened to
    for (const [side, v, before] of [[2, 9999, 0], [2, 65535, 0], [ASIDE, 1, 0], [-1, 1, 0], [UNDER, ID.rug!, 0], [UNDER, teal, 0]] as const) say(r, a, ['lay', x + 1, y, z, side, v, before, false]);
    r.world.set(x + 1, y + 1, z, B.OAK_LEAVES);
    say(r, a, ['lay', x + 1, y + 1, z, 1, teal, 0, false]);
    stand(r, b, x + 40.5, y, z + 0.5);
    say(r, b, ['lay', ...at, teal, rose, false]);
    expect([...r.world.laid.values()].map((m) => [...m.values()])).toEqual([[rose]]);
  });
  it('keeps what hangs on the walls with the world, and shows it to whoever comes later', () => {
    const teal = coverOf('wallpaper_damask_teal'), at = [x + 1, y, z, 1] as const;
    r.world.set(x + 1, y, z, B.OAK_PLANKS); r.world.set(x + 1, y + 1, z, ID.table!);
    say(r, a, ['lay', ...at, teal, 0, true]);
    say(r, a, ['lay', x + 1, y + 1, z, UNDER, ID.rug!, 0, true]);
    r.world.cover(x + 1, y + 1, z, ASIDE, 1); // only for the one who draws it
    const save = JSON.parse(JSON.stringify(r.save())) as ReturnType<Realm['save']>, next = new Realm(r.world.pool, options);
    next.restore(save);
    expect([next.world.laidAt(...at), next.world.laidAt(x + 1, y + 1, z, UNDER), next.world.laidAt(x + 1, y + 1, z, ASIDE)]).toEqual([teal, ID.rug, 0]);
    const w = new Someone(r, 'Ash').got('welcome')[0]![1];
    expect(w.laid.flatMap(([, l]) => l).filter((_, i) => i % 2).sort((p, q) => p - q)).toEqual([teal, ID.rug]);
    const { laid: _, ...old } = structuredClone(save), before = new Realm(r.world.pool, options); // from before one could paper anything
    before.restore(old as typeof save);
    expect(before.world.laidAt(...at)).toBe(0);
  });
  it('takes paper down with the wall and leaves a rug where a table was', async () => {
    const teal = coverOf('wallpaper_damask_teal');
    r.world.set(x + 1, y, z, B.OAK_PLANKS);
    say(r, a, ['lay', x + 1, y, z, 1, teal, 0, true]);
    b.heard.length = 0;
    say(r, a, ['break', 1, x + 1, y, z, B.OAK_PLANKS, 1]);
    expect([r.world.laidAt(x + 1, y, z, 1), b.got('laid'), r.things.drops.map((d) => d.s.key).sort()]).toEqual([0, [['laid', x + 1, y, z, 1, 0]], ['oak_planks', 'wallpaper_damask_teal']]);
    r.things.drops.length = 0;
    r.world.set(x + 1, y - 1, z, B.STONE); r.world.set(x + 1, y, z, ID.rug!);
    say(r, a, ['set', 2, x + 1, y, z, ID.table!, ID.rug!]);
    expect([r.get(x + 1, y, z) & 255, r.world.laidAt(x + 1, y, z, UNDER), b.got('laid').at(-1)]).toEqual([ID.table, ID.rug, ['laid', x + 1, y, z, UNDER, ID.rug]]);
    say(r, a, ['break', 3, x + 1, y, z, ID.table!, 1]);
    expect([r.get(x + 1, y, z), r.world.laidAt(x + 1, y, z, UNDER), r.things.drops.map((d) => d.s.key)]).toEqual([ID.rug, 0, ['table_oak']]);
  });
  it('puts things on show for everybody, and gives back what found no place', () => {
    const at = [x + 1, y, z] as const, shown = () => b.got('shown').at(-1)?.[4].map((s) => s?.key ?? null);
    r.world.set(x + 1, y - 1, z, B.STONE); r.world.set(...at, ID.showcase!);
    say(r, a, ['show', ...at, 1, ['iron_blade', 1, 7, '']]);
    expect([shown(), r.sim.shown.size, a.got('give')]).toEqual([[null, 'iron_blade', null, null], 1, []]);
    say(r, b, ['show', ...at, 1, null]);
    expect([shown(), r.sim.shown.size, b.got('give')]).toEqual([[], 0, [['give', 'iron_blade', 1, 7, false, '']]]);
    say(r, a, ['show', ...at, 9, ['clock', 1, 0, '']]); say(r, a, ['show', x + 1, y - 1, z, 0, ['clock', 1, 0, '']]);
    expect([r.sim.shown.size, a.got('give').map((m) => m[1])]).toEqual([0, ['clock', 'clock']]);
    say(r, a, ['show', ...at, 0, ['clock', 1, 0, '']]);
    const next = new Realm(r.world.pool, options); next.restore(JSON.parse(JSON.stringify(r.save())));
    expect([...next.sim.shown.values()].map((l) => l.map((s) => s?.key ?? null))).toEqual([['clock', null, null, null]]);
    expect(new Someone(r, 'Ash').got('welcome')[0]![1].shown).toHaveLength(1);
    say(r, a, ['break', 1, ...at, ID.showcase!, 1]);
    expect([r.sim.shown.size, r.things.drops.map((d) => d.s.key).sort()]).toEqual([0, ['clock', 'showcase_oak']]);
  });
  it('lets two people look into one wardrobe, wherever they point at it', () => {
    r.world.set(x + 1, y - 1, z, B.STONE); r.world.set(x + 1, y, z, ID.wardrobe!); r.world.set(x + 1, y + 1, z, B.voxel(ID.wardrobe!, 8));
    say(r, a, ['open', 'wardrobe', x + 1, y, z]);
    expect(a.g.view).toMatchObject({ kind: 'wardrobe', x: x + 1, y, z });
    expect(r.sim.box('wardrobe', [x + 1, y, z])).toHaveLength(27);
    say(r, b, ['open', 'cabinet', x + 1, y, z]);
    expect(b.g.view).toBeNull();
  });
  it('shows somebody who sits, and puts them on their feet when they are gone for a while', async () => {
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let h = 0; h < 4; h++) r.world.set(x + i, y + h - 1, z + j, h ? 0 : B.STONE);
    r.world.set(x + 1, y, z, ID.sofa!);
    stand(r, a, x + 1.5, y, z + 0.6, { sits: true });
    await steps(r, 1);
    expect(b.last!.people.find((p) => p.id === a.g.id)).toMatchObject({ sits: true });
    a.g.belongings = { ...a.g.belongings!, health: 20 } as PlayerSave;
    r.leave(a.g, 'gone');
    const s = r.belongings.get('fern')!;
    expect(r.get(Math.floor(s.x), Math.floor(s.y + 0.01), Math.floor(s.z))).toBe(0);
  });
  it('tells everybody once a second how good all lines are', async () => {
    a.ping = 11.6; b.ping = 0.2;
    await steps(r, 20);
    const all = b.got('pings');
    expect(all.length).toBe(1);
    expect(all[0]![1]).toEqual([a.g.id, 12, b.g.id, 1]);
    a.ping = -1;
    await steps(r, 20);
    expect(a.got('pings').at(-1)![1]).toEqual([a.g.id, -1, b.g.id, 1]);
  });
  it('lets everybody keep their colour, and gives newcomers one of their own', () => {
    const { id } = a.g;
    r.leave(a.g);
    const c = new Someone(r, 'Ash'); // while Fern is away
    expect([id, b.g.id, c.g.id]).toEqual([1, 2, 3]);
    expect(new Someone(r, 'FERN').g.id).toBe(id);
    const big = new Realm(r.world.pool, { ...options, most: 32 }), all = Array.from({ length: 12 }, (_, i) => new Someone(big, `Guest ${i}`));
    expect(new Set(all.map((s) => s.g.look.top)).size).toBe(12);
    for (const s of all.filter((_, i) => i !== 4)) big.leave(s.g);
    const more = Array.from({ length: 11 }, (_, i) => new Someone(big, `Other ${i}`));
    expect(more.every((s) => s.g.id > 12)).toBe(true); // the first twelve may come back
    expect(new Set([all[4]!, ...more].map((s) => s.g.look.top)).size).toBe(12);
    const save = structuredClone(big.save()), next = new Realm(r.world.pool, { ...options, most: 32 });
    next.restore(save);
    expect([new Someone(next, 'Other 4').g.id, new Someone(next, 'guest 7').g.id]).toEqual([more[4]!.g.id, all[7]!.g.id]);
    expect(new Someone(next, 'Other 6').g.look).toEqual(more[6]!.g.look);
  });
  const odile = AVATARS.find((q) => q.name === 'Odile')!.look, bram = AVATARS.find((q) => q.name === 'Bram')!.look, when = 1.79e12;
  it('shows everybody what the others look like, and at once when that changes', () => {
    const c = new Someone(r, 'Ash', { look: pack(odile), since: when });
    expect(c.g.look).toEqual(odile);
    expect(a.got('join').at(-1)).toEqual(['join', c.g.id, 'Ash', pack(odile)]);
    const [, w] = c.got('welcome')[0]!;
    expect(w.people).toEqual([a, b, c].map((s) => [s.g.id, s.g.name, pack(s.g.look)]));
    expect(w.since).toBe(when);
    say(r, a, ['look', pack(bram), when + 5]);
    expect([b.got('look'), c.got('look'), a.got('look')]).toEqual([[['look', a.g.id, pack(bram)]], [['look', a.g.id, pack(bram)]], []]);
    expect(new Someone(r, 'Elm').got('welcome')[0]![1].people[0]).toEqual([a.g.id, 'Fern', pack(bram)]);
  });
  it('takes the look somebody chose last, on whichever computer that was', () => {
    const c = new Someone(r, 'Ash', { look: pack(odile), since: when }), back = (look: Look | null, since: number) => { const s = new Someone(r, 'ash', look ? { look: pack(look), since } : {}); const at = s.got('welcome')[0]![1].since; r.leave(s.g); return [s.g.look, at]; };
    r.leave(c.g);
    expect(back(bram, 0)).toEqual([odile, when]); // a computer on which nobody ever chose anything
    expect(back(null, 0)).toEqual([odile, when]);
    expect(back(bram, when - 1000)).toEqual([odile, when]);
    expect(back(bram, when + 1000)).toEqual([bram, when + 1000]);
    expect(back(odile, when + 500)).toEqual([bram, when + 1000]);
    // the clock of a computer may be slow, but what is chosen in here is always the newest
    const d = new Someone(r, 'Ash', { look: pack(bram), since: 5 });
    say(r, d, ['look', pack(odile), 6]);
    r.leave(d.g);
    expect(back(bram, when + 1000)).toEqual([odile, when + 1001]);
  });
  it('keeps looks with the world, and gets along with one from before there were any', () => {
    say(r, a, ['look', pack(odile), when]);
    const save = JSON.parse(JSON.stringify(r.save())) as ReturnType<Realm['save']>, q = new Realm(r.world.pool, options);
    q.restore(save);
    expect(new Someone(q, 'Fern', { look: pack(bram), since: 9 }).g.look).toEqual(odile);
    const { looks: _, ...old } = save, o = new Realm(r.world.pool, options);
    o.restore(old);
    expect(new Someone(o, 'Fern', { look: pack(bram), since: 9 }).g.look).toEqual(bram);
    const odd = new Realm(r.world.pool, options);
    odd.restore({ ...save, looks: [['fern', 'x', 'y'], [3, [1], 1], ['moss', [1, 99], -4]] as unknown as typeof save.looks });
    expect(CHOSEN(new Someone(odd, 'Fern').g.look) && CHOSEN(new Someone(odd, 'Moss').g.look)).toBe(true);
  });
  it('gives those who never chose a jumper nobody else wears, and leaves the choice of others alone', () => {
    const big = new Realm(r.world.pool, { ...options, most: 32 }), first = new Someone(big, 'One', { look: pack({ ...odile, top: 1 }), since: when }), two = new Someone(big, 'Two', { look: pack({ ...bram, top: 1 }), since: 0 }), three = new Someone(big, 'Three', { look: pack({ ...bram, top: 1 }), since: when });
    expect([first.g.look.top, three.g.look.top]).toEqual([1, 1]);
    expect(two.g.look.top).not.toBe(1);
    expect({ ...two.g.look, top: 0 }).toEqual({ ...bram, top: 0 }); // and otherwise look as their own computer says
  });
  it('lets those who never chose come as their own computer has shown them, as long as nobody else wears that', () => {
    const big = new Realm(r.world.pool, { ...options, most: 32 }), come = (name: string, look: Look) => new Someone(big, name, { look: pack(look), since: 0 }).g.look;
    expect(come('One', bram)).toEqual(bram);
    expect(come('Two', odile)).toEqual(odile);
    const third = come('Three', bram);
    expect([bram.top, odile.top]).not.toContain(third.top);
    expect({ ...third, top: bram.top }).toEqual(bram);
  });
  it('never runs out of numbers, however many have been here', () => {
    const big = new Realm(r.world.pool, { ...options, most: 32 });
    for (let i = 0; i < 600; i++) { const s = new Someone(big, `Guest ${i}`); expect(s.g.id).toBeGreaterThan(0); expect(s.g.id).toBeLessThanOrEqual(250); if (i > 20) big.leave([...big.guests.values()][0]!); }
    expect(new Set(big.guests.keys()).size).toBe(21);
  });
  it('numbers the people of an older world in the order they are kept', () => {
    const keep = (s: Someone, q: Realm) => say(q, s, ['keep', { x, y, z, yaw: 1, pitch: 0, health: 12, food: 9, saturation: 1, air: 300, slots: Array(36).fill(null), armor: [null, null, null, null], selected: 2, flying: false, home: null }]);
    keep(a, r); keep(b, r);
    const { numbers: _, looks: __, ...old } = structuredClone(r.save()), q = new Realm(r.world.pool, options);
    q.restore(old);
    expect([new Someone(q, 'New').g.id, new Someone(q, 'Moss').g.id, new Someone(q, 'Fern').g.id]).toEqual([3, 2, 1]);
  });
  it('is not upset by nonsense', () => {
    const e = vi.spyOn(console, 'error');
    for (const m of ['', '{', '[]', '[1]', '["set"]', '["break",1]', '["shift",1,[null,[1],["a","b","c","d"]]]', '["take"]', '["hit","mob"]', '["hit","person",null,5,1]', '["drop",["coal",1,0],[null,1,2],null,1]', '["shoot"]', '["open","crate"]', '["keep",{}]', '["keep",null]', '["say",{}]', '["fx"]', '["offer",1,"__proto__"]', '["visit"]', '["visit",[2]]', '["look"]', '["look",null,null]', '["look",[99,-1,"a",null,1.5],1e300]', '["look",{"frame":1},"x"]', '["__proto__"]']) r.hear(a.g, m);
    r.hear(a.g, new Uint8Array(3)); r.hear(a.g, new Uint8Array(0));
    r.step();
    expect(e).not.toHaveBeenCalled();
    expect(a.closed).toBeNull();
    expect(CHOSEN(a.g.look)).toBe(true);
    for (const like of [{}, { look: null }, { look: 'x', since: 'y' }, { look: [NaN], since: Infinity }, { look: [1, 2, 99], since: -7 }] as Likeness[]) { const s = new Someone(r, 'Ash', like); expect(CHOSEN(s.g.look)).toBe(true); r.leave(s.g); }
  });
  it('remembers everything over a restart', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'tussock-')), 'deep', 'w.tussock'), store = new Store(path);
    expect(await readWorld(path)).toBeNull();
    say(r, a, ['set', 1, x + 1, y, z, B.CRATE, 0]);
    r.sim.crate(x + 1, y, z)[3] = { key: 'coal', n: 10 };
    const slots: PlayerSave['slots'] = Array(36).fill(null); slots[2] = { key: 'iron_pick', n: 1, wear: 9 };
    say(r, a, ['keep', { x, y, z, yaw: 1, pitch: 0, health: 12, food: 9, saturation: 1, air: 300, slots, armor: [null, null, null, null], selected: 2, flying: false, home: [x, y, z] }]);
    r.clock = 5000; r.days = 3;
    await store.save(r);
    r.world.set(x + 1, y + 1, z, B.STONE);
    await store.save(r);
    const back = (await readWorld(path))!, q = new Realm(r.world.pool, { ...options, seed: back.save.seed }, back.save.spawn);
    for (const [k, m] of back.edits) q.world.edits.set(k, m);
    q.restore(back.save);
    expect(q.world.edits).toEqual(r.world.edits);
    expect([q.clock, q.days]).toEqual([5000, 3]);
    expect(q.sim.crate(x + 1, y, z)[3]).toEqual({ key: 'coal', n: 10 });
    const again = new Someone(q, 'FERN'), w = again.got('welcome')[0]![1];
    expect(w.you).toMatchObject({ health: 12, selected: 2, home: [x, y, z] });
    expect(w.you!.slots[2]).toEqual({ key: 'iron_pick', n: 1, wear: 9 });
    await writeFile(path, (await readFile(path)).subarray(0, 100));
    const told: string[] = [], older = await readWorld(path, (t) => told.push(t)); // the save before it steps in
    expect(older!.save.days).toBe(3);
    expect(told[0]).toMatch(/damaged/);
    await rm(path);
    expect((await readWorld(path))!.save.days).toBe(3); // the power went between two steps of saving
    await writeFile(path, 'x'); await writeFile(`${path}.old`, 'y');
    await expect(readWorld(path)).rejects.toThrow(/damaged/);
  });
});

describe('what comes from outside', () => {
  it('reads calls from other servers with care', () => {
    const c = { tussock: 1, id: 'x', name: 'Here', port: 4270, players: 1, max: 32, mode: 'survival', locked: false, dialect: 'abc' }, as = (v: unknown) => readCall(new TextEncoder().encode(JSON.stringify(v)));
    expect(as(c)).toMatchObject({ name: 'Here', port: 4270 });
    for (const bad of [null, 5, {}, { ...c, port: 0 }, { ...c, port: '80' }, { ...c, name: 'x'.repeat(41) }, { ...c, players: 99 }, { ...c, mode: 'x' }, { ...c, tussock: 2 }]) expect(as(bad)).toBeNull();
    expect(readCall(new Uint8Array(2000))).toBeNull();
  });
  it('knows pages from home', () => {
    for (const o of [undefined, 'http://localhost:5173', 'http://192.168.1.5:4270', 'http://10.0.0.2', 'http://box:4270', 'http://box.local', 'http://[::1]:4270', 'http://100.100.2.3:4270', 'http://game.example.com:4270']) expect(homely(o, 'game.example.com:4270'), o).toBe(true);
    for (const o of ['https://evil.com', 'http://192.168.1.5.evil.com', 'http://8.8.8.8', 'nonsense']) expect(homely(o, '192.168.1.5:4270'), o).toBe(false);
  });
  it('puts belongings in order', () => {
    const t = tidy({ x: 1, y: 2, z: 3, health: 500, slots: [{ key: 'coal', n: 9999 }, { key: 'nothing', n: 1 }, { key: 'coal', n: 5, wear: -3 }, { key: 'compass', n: 2, lore: 'x' }], armor: [{ key: 'coal', n: 1 }], selected: 40 })!;
    expect(t.health).toBe(20);
    expect(t.slots.length).toBe(36);
    expect(t.slots.slice(0, 4)).toEqual([null, null, { key: 'coal', n: 5 }, { key: 'iron_ingot', n: 8 }]); // a compass is no longer a thing
    expect(t.armor).toEqual([null, null, null, null]);
    expect(t.selected).toBe(0);
    expect(t.off).toBeNull(); // from before there was a left hand
    expect(tidy({ x: 'a' })).toBeNull();
    const left = (off: unknown) => tidy({ x: 1, y: 2, z: 3, slots: [], armor: [], off })!.off;
    expect([left({ key: 'torch', n: 12 }), left({ key: 'shield', n: 1, wear: 4 })]).toEqual([{ key: 'torch', n: 12 }, { key: 'shield', n: 1, wear: 4 }]);
    expect([left({ key: 'torch', n: 9999 }), left({ key: 'nothing', n: 1 }), left('torch'), left([])]).toEqual([null, null, null, null]);
  });
  it('lets through what effects need and nothing else', () => {
    expect(proper('fx', 'sparkle', [1, 2, 3, 10, [1, 1, 1]])).toBe(true);
    expect(proper('fx', 'sparkle', [1, 2, 3, 10])).toBe(true);
    expect(proper('fx', 'blast', [1, 2, 3, 3])).toBe(false);
    expect(proper('audio', 'play', ['pop', 1, 2, 3, 0.5])).toBe(true);
    expect(proper('audio', 'play', ['pop', 1, 2])).toBe(false);
    expect(proper('audio', 'play', ['pop', 1, null, 3])).toBe(false);
  });
});
