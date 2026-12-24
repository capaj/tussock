import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import type { Mob } from '../src/entity/mobs.ts';
import { SPECIES } from '../src/entity/species.ts';
import { indoors, room, town, worksite } from '../src/entity/town.ts';
import type { Spot } from '../src/entity/wit.ts';
import { gang } from '../src/entity/wits/folk.ts';
import { IronGolem } from '../src/entity/wits/golems.ts';
import { free } from '../src/game/physics.ts';
import { COATS, JOBS, coatOf, jobOf, trades, type Calling } from '../src/game/trades.ts';
import * as B from '../src/world/blocks.ts';
import { things } from '../src/world/gen/houses.ts';
import { Terrain } from '../src/world/gen/terrain.ts';
import { BEDS, TRADE, onPlot, type HouseKind, type Village } from '../src/world/gen/villages.ts';
import { FLUFF, Land, Workshop } from './workshop.ts';

const seven = new Terrain(7), land = new Land(7);
const all: Village[] = [];
for (let j = -4; j < 4; j++) for (let i = -4; i < 4; i++) { const v = seven.villages.of(i, j); if (v) all.push(v); }
/** Badgerholt, in the woods. */
const holt = seven.villages.of(-1, -1)!;
/** Which work is done in which house. */
const CRAFT: Partial<Record<HouseKind, string>> = { smithy: 'smith', library: 'scribe', mapper: 'mapper', mason: 'mason', weaver: 'weaver', butcher: 'butcher', tanner: 'tanner', fletcher: 'hunter', chapel: 'healer', fisher: 'fisher', farm: 'farmer', field: 'farmer' };
/** What goes on in somebody's head, also what is nobody else's business. */
interface Mind { job: Calling; glad: number; hides: number; lying: boolean; bed: Spot | null; post: Spot | null }
const mind = (m: Mob) => m.wit as unknown as Mind;
const same = (a: readonly number[] | null | undefined, b: readonly number[]) => !!a && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** A village with everybody in it, while somebody looks on from high above. Nobody comes by who was not asked to. */
const alive = (v: Village, clock: number, t = seven, l = land) => {
  const g = new Workshop(v.y - 1, B.TURF, l), p = g.person(v.x + 0.5, v.y + 45, v.z + 0.5), { comers } = g.mobs;
  (g.world as unknown as { terrain: Terrain }).terrain = t;
  (comers as unknown as { tick: unknown }).tick = () => {};
  p.flying = p.creative = true;
  g.clock = clock;
  for (let cz = v.z0 >> 5; cz <= v.z1 >> 5; cz++) for (let cx = v.x0 >> 5; cx <= v.x1 >> 5; cx++) comers.settle(FLUFF(cx, cz));
  const folk = g.mobs.list.filter((m) => m.kind === 'settler'), touched: string[] = [], set = g.world.set.bind(g.world), turn = g.mobs.tick.bind(g.mobs);
  let theirs = false;
  // every block that changes while it is the creatures' turn, except for doors: those are looked at on their own
  (g.world as unknown as { set: unknown }).set = (x: number, y: number, z: number, w: number) => { if (theirs && !B.DOORS.has(w & 255) && (w & 255) !== B.BELL) touched.push(`${B.BLOCKS[g.id(x, y, z)]!.key} to ${B.BLOCKS[w & 255]!.key}`); return set(x, y, z, w); };
  g.mobs.tick = () => { theirs = true; turn(); theirs = false; };
  return { g, p, folk, touched, /** Lets time go by. */ pass: (n: number, each?: (i: number) => void) => g.live(n, (i) => { g.clock = (g.clock + 1) % 24000; each?.(i); }) };
};
/** The kind of house somebody is in. */
const house = (v: Village, m: Mob) => v.plots.find((p) => onPlot(p, Math.floor(m.body.x), Math.floor(m.body.z)))?.kind;
const bell = (v: Village) => things(v, v.plots[0]!).find((t) => (t.v & 255) === B.BELL)!;

describe('the people of a village', () => {
  it('are as many as there are beds, with a house for everybody and work for those who are grown up', () => {
    for (const v of all) {
      const who = town(v), folk = who.filter((d) => d.kind === 'settler'), works = v.plots.filter((p) => TRADE.has(p.kind)), busy = new Set<string>();
      expect([folk.length, who.filter((d) => d.kind === 'iron_golem').length, who.filter((d) => d.kind === 'cat').length]).toEqual([room(v), 1, Math.max(1, Math.min(5, room(v) >> 2))]);
      for (const d of folk) {
        const { hx, hy, hz, px, py, pz } = d.own!;
        expect(v.plots.some((p) => BEDS[p.kind] && same(indoors(p), [hx!, hy!, hz!]))).toBe(true);
        if (d.young) { expect(px).toBeUndefined(); continue; }
        const at = works.find((p) => same(worksite(p), [px!, py!, pz!]))!;
        expect(jobOf(d.coat!)).toBe(CRAFT[at.kind]);
        busy.add(`${at.x},${at.z}`);
      }
      expect(busy.size, v.name).toBe(Math.min(works.length, folk.filter((d) => !d.young).length)); // nobody shares while there is something left to do
      expect(folk.some((d) => d.young), v.name).toBe(true);
    }
  });
  it('have a coat for every trade, and each coat a trade with something to sell', () => {
    expect(COATS).toBe(JOBS.length * 2);
    expect(new Set(JOBS.flatMap((job) => [coatOf(job), coatOf(job, true)])).size).toBe(COATS);
    for (const job of JOBS) for (const other of [false, true]) { expect(jobOf(coatOf(job, other))).toBe(job); expect(trades(job, 0.3).filter((t) => t.rank === 0).length).toBeGreaterThan(0); }
    // the numbers in species.ts have to keep up with that
    for (const kind of ['settler', 'moonstruck'] as const) { const r = new Rng(3), seen = new Set(Array.from({ length: 2000 }, () => SPECIES[kind].coats!(r, 0))); expect([Math.min(...seen), Math.max(...seen), seen.size]).toEqual([0, COATS - 1, COATS]); }
  });
  it('are there once, each with enough room, when somebody comes to their village for the first time', () => {
    for (const v of all.slice(0, 12)) for (const clock of [6000, 18000]) {
      const { g } = alive(v, clock), others = new Set(g.mobs.list);
      for (const d of town(v)) {
        const at = clock > 12000 ? d.night : d.day, m = [...others].find((q) => q.kind === d.kind && q.body.x === at[0] && q.body.z === at[2] && q.grow > 0 === d.young);
        expect(m, `${d.kind} at ${at.join(' ')} in ${v.name}`).toBeDefined();
        others.delete(m!);
      }
      // a homestead right beside the village has people of its own
      for (const { body } of others) expect(body.x > v.x0 && body.x < v.x1 && body.z > v.z0 && body.z < v.z1).toBe(false);
      for (const m of g.mobs.list) { const { x, y, z, w, h } = m.body; expect(free(g.get, x, y + 0.02, z, w, h), `${m.kind} at ${x} ${y} ${z} in ${v.name}`).toBe(true); }
    }
  });
  it('meet at the bell in the afternoon, sleep in beds of their own behind closed doors, and go to work in the morning', { timeout: 60_000 }, () => {
    const { g, folk, touched, pass } = alive(holt, 9000);
    g.mobs.list = g.mobs.list.filter((m) => !m.spec.grazes && m.kind !== 'bee'); // they may eat the grass and help the wheat grow
    const near = (m: Mob) => m.near({ x: holt.x + 0.5, y: holt.y, z: holt.z + 0.5 }) < 10;
    let most = 0;
    pass(1600, (i) => { if (i % 50 === 0) most = Math.max(most, folk.filter(near).length); });
    expect(most).toBeGreaterThan(folk.length / 3);
    pass(4400); // it gets dark
    expect(folk.map((m) => [mind(m).job, m.dead, mind(m).lying])).toEqual(folk.map((m) => [mind(m).job, false, true]));
    expect(new Set(folk.map((m) => mind(m).bed!.join())).size).toBe(folk.length);
    for (const m of folk) expect(BEDS[house(holt, m)!]).toBeGreaterThan(0);
    for (const p of holt.plots) for (const t of things(holt, p)) if (B.DOORS.has(t.v & 255)) expect(g.state(t.x, t.y, t.z) & 4, `door of the ${p.kind} at ${t.x} ${t.y} ${t.z}`).toBe(0);
    g.clock = 23400; // and light again
    const grown = folk.filter((m) => !m.grow), been = new Set<Mob>();
    let up = 0;
    pass(6000, (i) => { if (i === 2400) up = folk.filter((m) => !mind(m).lying).length; for (const m of grown) { const at = mind(m).post!; if (i > 1500 && Math.hypot(m.body.x - at[0] - 0.5, m.body.z - at[2] - 0.5) < 9) been.add(m); } });
    expect(up).toBe(folk.length);
    expect(been.size, 'at work').toBeGreaterThan(grown.length * 0.8);
    expect(touched).toEqual([]);
  });
  it('run inside when somebody rings the bell, and come out again after a while', () => {
    const { g, folk, pass } = alive(holt, 5000), b = bell(holt), hear = (m: Mob) => m.near({ x: b.x + 0.5, y: b.y, z: b.z + 0.5 }) < 48, inside = () => folk.filter((m) => hear(m) && BEDS[house(holt, m)!]).length;
    pass(300);
    const before = inside(), close = folk.filter(hear).length;
    g.sim.strike(b.x, b.y, b.z);
    expect(folk.filter((m) => mind(m).hides > 0).length).toBe(close);
    pass(360);
    expect(inside()).toBeGreaterThan(Math.max(before + 2, close * 0.6));
    expect(g.id(b.x, b.y, b.z)).toBe(B.BELL);
    expect((g.state(b.x, b.y, b.z) >> 4) & 7).toBe(0); // it hangs still again
    pass(1200);
    expect(folk.some((m) => mind(m).hides > 0)).toBe(false);
    expect(inside()).toBeLessThan(close * 0.6);
  });
  it('do not listen to a bell far away, and those of a lonely homestead do not either', () => {
    const { g, folk } = alive(holt, 5000);
    g.mobs.raids.toll(holt.x + 300, holt.y, holt.z);
    expect(folk.some((m) => mind(m).hides > 0)).toBe(false);
  });
});

describe('the golem of a village', () => {
  it('goes through all of it and not only around the square', () => {
    const { g, pass } = alive(holt, 1000), m = g.mobs.list.find((q) => q.kind === 'iron_golem')!, seen = new Set<string>();
    let far = 0;
    g.mobs.list = [m]; // the others would only take time
    expect(m.wit).toBeInstanceOf(IronGolem);
    pass(6500, (i) => { if (i % 20) return; far = Math.max(far, m.near({ x: holt.x, y: holt.y, z: holt.z })); seen.add(`${Math.round(m.body.x / 12)},${Math.round(m.body.z / 12)}`); });
    expect(far).toBeGreaterThan(24);
    expect(seen.size).toBeGreaterThan(5);
  });
});

describe('whoever comes to a village', () => {
  const comers = (g: Workshop) => g.mobs.comers as unknown as { greet(p: unknown): void };
  it('hears its name and how many live there, but not every time they cross the last street', () => {
    const { g, p, folk } = alive(holt, 6000), go = (x: number) => { p.body.put(x, holt.y + 1, holt.z); comers(g).greet(p); };
    go(holt.x1 + 30);
    expect(p.told).toEqual([]);
    go(holt.x);
    expect(p.told).toEqual([`You have come to Badgerholt, a village of ${folk.length} people`]);
    go(holt.x1 + 30); g.tick += 2000; go(holt.x);
    expect(p.told.length).toBe(1);
    go(holt.x1 + 30); g.tick += 9000; go(holt.x);
    expect(p.told.length).toBe(2);
  });
  it('also hears of those who are far away, and of those whom nobody has met yet', () => {
    const v = holt, g = new Workshop(v.y - 1, B.TURF, land), p = g.person(v.x, v.y + 1, v.z), { comers } = g.mobs;
    (g.world as unknown as { terrain: Terrain }).terrain = seven;
    g.mobs.arrive(FLUFF(v.plots[1]!.x >> 5, v.plots[1]!.z >> 5)); // only one piece of land has come into being
    const met = g.mobs.list.filter((m) => m.kind === 'settler').length;
    expect([met > 0, met < room(v), g.mobs.people(v)]).toEqual([true, true, room(v)]);
    for (let cz = v.z0 >> 5; cz <= v.z1 >> 5; cz++) for (let cx = v.x0 >> 5; cx <= v.x1 >> 5; cx++) g.mobs.leave(FLUFF(cx, cz)); // and is put away again
    expect([g.mobs.list.length, g.mobs.people(v)]).toEqual([0, room(v)]);
    (comers as unknown as { greet(p: unknown): void }).greet(p);
    expect(p.told).toEqual([`You have come to ${v.name}, a village of ${room(v)} people`]);
  });
  it('is told how few are left', () => {
    const { g, p, folk } = alive(holt, 6000);
    for (const m of folk.slice(1)) m.dead = true;
    p.body.put(holt.x, holt.y + 1, holt.z);
    comers(g).greet(p);
    expect(p.told).toEqual(['You have come to Badgerholt. Only one of its people is left']);
  });
  it('finds only the moonstruck and cats where nobody has lived for a long time', () => {
    const t = new Terrain(3), v = t.villages.at(400, 894)!, { g, p, folk } = alive(v, 14000, t, new Land(3));
    p.body.put(v.x, v.y + 1, v.z);
    comers(g).greet(p);
    expect([folk.length, p.told]).toEqual([0, [`This is ${v.name}. Nobody lives here any more`]]);
    expect([...new Set(g.mobs.list.map((m) => m.kind))].sort()).toEqual(['cat', 'moonstruck']);
    expect(g.mobs.list.filter((m) => m.kind === 'moonstruck').every((m) => m.wit!.stays)).toBe(true); // however far away everybody is
  });
  it('learns from the mapmaker where the next one is', () => {
    const v = all.find((w) => w.plots.some((p) => p.kind === 'mapper'))!, { g, p, folk } = alive(v, 5000), m = folk.find((q) => mind(q).job === 'mapper')!;
    p.body.put(m.body.x + 1, m.body.y, m.body.z);
    p.creative = false;
    m.offer(null, p);
    const text = p.told.find((s) => s.startsWith('The mapmaker says'))!, [, name, far, way] = /says: (\w+) lies (\d+) m to the ([\w-]+) of here/.exec(text)!, w = all.find((q) => q.name === name) ?? seven.villages.of(v.i + 1, v.j)!;
    expect(Math.abs(Math.hypot(w.x - m.body.x, w.z - m.body.z) - Number(far))).toBeLessThan(6);
    expect(way!.includes('south')).toBe(w.z - m.body.z > Math.abs(w.x - m.body.x) * 0.42);
    expect(g.mobs.list.includes(m)).toBe(true);
  });
});

describe('robbers in a village', () => {
  it('are after all of it: the bell rings, its people hide, and the waves come from outside', () => {
    const { g, p, folk, pass } = alive(holt, 5000);
    p.creative = p.flying = false;
    p.body.put(holt.x + 0.5, holt.y, holt.z + 4.5);
    g.mobs.raids.mark(p);
    for (let i = 0; i < 60 && !g.mobs.raids.raid; i++) { p.body.put(folk[0]!.body.x + 1, folk[0]!.body.y, folk[0]!.body.z); pass(1); }
    const raid = g.mobs.raids.raid!;
    expect([raid.town, Math.hypot(raid.home[0] - holt.x, raid.home[2] - holt.z) < 9]).toEqual([holt, true]);
    expect(p.told.at(-1)).toBe('A horn! The band has followed you, and it is after the people of Badgerholt. Drive it off');
    expect(g.heard).toContain('bell');
    expect(folk.filter((m) => mind(m).hides > 0).length).toBeGreaterThan(folk.length / 2);
    const at = () => { p.body.put(holt.x + 0.5, holt.y + 30, holt.z + 0.5); };
    for (let i = 0; i < 500 && !raid.band.length; i++) { at(); pass(1); }
    expect(raid.band.length).toBe(4);
    for (const q of raid.band) expect(q.near({ x: holt.x, y: holt.y, z: holt.z })).toBeGreaterThan(26);
    // once the last of them is gone the whole village is grateful
    for (let i = 0; i < 4000 && g.mobs.raids.raid; i++) { at(); pass(1); for (const q of g.mobs.list) if (gang(q) && !q.dead) q.hurt(500, null, [0, 0], 0); }
    expect(p.told.at(-1)).toBe('Badgerholt is safe. For a day its people ask for less, and they will not forget who helped them');
    expect(folk.filter((m) => !m.dead && !m.grow).every((m) => mind(m).glad > 0)).toBe(true);
  });
  it('are counted by whoever rings the bell', () => {
    const { g, p } = alive(holt, 5000), b = bell(holt), foe = g.mobs.add('bandit', b.x + 30.5, holt.y, b.z + 0.5);
    p.body.put(b.x + 1.5, b.y, b.z + 0.5);
    g.sim.strike(b.x, b.y, b.z);
    expect(p.told).toEqual(['One of the robbers is close, to the east']);
    foe.body.put(b.x + 0.5, holt.y, b.z - 25.5);
    g.mobs.add('marauder', b.x + 0.5, holt.y, b.z - 28.5);
    g.run(40); // until it hangs still
    g.sim.strike(b.x, b.y, b.z);
    expect(p.told.at(-1)).toBe('2 robbers are close, most of them to the north');
  });
});

describe('the morning in a village', () => {
  it('brings the pedlar to the square, and now and then another cat, but never more than there is room for', () => {
    const { g, p } = alive(holt, 1000), cats = () => g.mobs.list.filter((m) => m.kind === 'cat').length;
    p.body.put(holt.x + 20.5, holt.y + 2, holt.z + 0.5);
    let pedlar: Mob | undefined;
    for (let d = 0; d < 60; d++) { g.days = d; g.mobs.raids.morning(p); pedlar ??= g.mobs.list.find((m) => m.kind === 'pedlar'); }
    expect(pedlar!.near({ x: holt.x, y: holt.y, z: holt.z })).toBeLessThan(12);
    expect(cats()).toBe(Math.min(5, room(holt) >> 2));
    g.mobs.list = g.mobs.list.filter((m) => m.kind !== 'cat');
    for (let d = 60; d < 120; d++) { g.days = d; g.mobs.raids.morning(p); }
    expect(cats()).toBe(Math.min(5, room(holt) >> 2));
    expect(g.mobs.list.filter((m) => m.kind === 'iron_golem').length).toBe(1); // one is enough
    // it may only be too far away to be seen: nobody builds another one, and no cat moves in, before all of the village is there
    g.mobs.list = g.mobs.list.filter((m) => m.kind === 'settler');
    (g.world as unknown as { loaded: unknown }).loaded = (x: number) => x < holt.x1 - 20;
    for (let d = 120; d < 180; d++) { g.days = d; g.mobs.raids.morning(p); }
    expect(g.mobs.list.filter((m) => m.kind === 'iron_golem' || m.kind === 'cat')).toEqual([]);
    (g.world as unknown as { loaded: unknown }).loaded = () => true;
    for (let d = 180; d < 240; d++) { g.days = d; g.mobs.raids.morning(p); }
    expect(g.mobs.list.filter((m) => m.kind === 'iron_golem').length).toBe(1);
  });
});
