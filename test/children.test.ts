import { describe, expect, it } from 'vitest';
import type { Mob } from '../src/entity/mobs.ts';
import { isChild } from '../src/entity/outland.ts';
import { JOBLESS, Settler, tradeOf } from '../src/entity/wits/folk.ts';
import { pos } from '../src/game/places.ts';
import { JOBS, RUSTIC } from '../src/game/trades.ts';
import * as B from '../src/world/blocks.ts';
import { findings, ruinsIn, type Ruin } from '../src/world/gen/ruins.ts';
import { Terrain } from '../src/world/gen/terrain.ts';
import { chunkKey, type Chunk } from '../src/world/world.ts';
import { Land, Workshop } from './workshop.ts';

const SEED = 7, terrain = new Terrain(SEED), land = new Land(SEED), mind = (m: Mob) => m.wit as Settler, job = (m: Mob) => JOBS[tradeOf(m)] ?? null;
const all = ruinsIn(terrain, -6000, -6000, 6000, 6000, 'village').filter((q) => !(q.plan as { lost: boolean }).lost);
/** Everybody who has always lived there: which mark, which bed of the house, and whether it is a child. */
const residents = (q: Ruin) => findings(terrain, q).marks.map((m, i) => ({ ...m, i, child: isChild(q, i, m.f) })).filter((m) => m.what === 'folk');
const calm = (g: Workshop) => { (g.mobs.comers as unknown as { tick: unknown }).tick = () => {}; return g; };
/** A village that comes up around somebody, with everybody in it unless they have been there before. */
function town(q: Ruin, saved?: ReturnType<Workshop['mobs']['save']>) {
  const [x, , z] = (q.plan as { bell: [number, number, number] }).bell, g = calm(new Workshop(q.y - 1, B.TURF, land));
  Object.assign(g.world, { terrain, seed: SEED, edits: new Map() });
  const p = g.person(x + 0.5, q.y + 14, z + 0.5);
  p.creative = true; g.clock = 1000; g.days = 1;
  if (saved) { for (let cx = q.x0 >> 5; cx <= q.x1 >> 5; cx++) for (let cz = q.z0 >> 5; cz <= q.z1 >> 5; cz++) saved.chunks.push(chunkKey(cx, cz)); g.mobs.restore(saved); } // no animals come up with the land
  for (let cx = q.x0 >> 5; cx <= q.x1 >> 5; cx++) for (let cz = q.z0 >> 5; cz <= q.z1 >> 5; cz++) { const c = Object.assign(land.chunk(cx, cz), { cx, cz }) as Chunk; if (saved) g.mobs.arrive(c); else g.mobs.comers.lodge(c); g.sim.arrive(c); }
  const folk = () => g.mobs.list.filter((m) => m.kind === 'settler' && !m.dead), live = (n: number) => { for (let i = 0; i < n; i++) { g.live(1); if (++g.clock >= 24000) { g.clock = 0; g.days++; } } };
  return { g, p, folk, live };
}
const lively = all.find((q) => residents(q).filter((m) => m.child).length >= 3)!;

const Y = 11;
const meadow = () => { const g = calm(new Workshop(Y - 1, B.TURF)), p = g.person(20.5, Y, 20.5); g.clock = 3000; return { g, p }; };
const settler = (g: Workshop, x: number, z: number, young = false) => { const m = g.mobs.add('settler', x + 0.5, Y, z + 0.5, young, 3); mind(m).home = [x, Y, z]; mind(m).enroll(); return m; };

describe('the children of a village', () => {
  it('have one in three of the beds that are not the first of their house, and leave enough grown-ups to trade with', () => {
    let kids = 0, spare = 0;
    for (const q of all) {
      const l = residents(q), grown = l.filter((m) => !m.child).length;
      for (const m of l) if (m.f === 0) expect(m.child).toBe(false);
      expect([q.key, grown >= l.filter((m) => m.f === 0).length, grown >= Math.max(3, l.length / 3)]).toEqual([q.key, true, true]);
      kids += l.length - grown; spare += l.filter((m) => m.f > 0).length;
    }
    expect(kids / spare).toBeGreaterThan(0.29);
    expect(kids / spare).toBeLessThan(0.38);
  });
  it('are the same ones for everybody, wherever their house stands', () => {
    for (const q of all.slice(0, 20)) for (let i = 0; i < 40; i++) expect(isChild({ seed: q.seed }, i, 1)).toBe(isChild(q, i, 2));
    expect(all.slice(0, 20).map((q) => Array.from({ length: 40 }, (_, i) => +isChild(q, i, 1)).join('')).filter((s, i, l) => l.indexOf(s) === i).length).toBe(20);
  });
  it('are there from the first day, and have no trade as long as they are children', () => {
    const { g, p, folk, live } = town(lively), l = folk(), who = residents(lively);
    expect(l.length).toBe(who.length);
    expect(l.every((m) => m.coat < RUSTIC * 2)).toBe(true); // faces there are for settlers: the next two are those of pedlars
    expect(l.filter((m) => m.grow > 0).length).toBe(who.filter((m) => m.child).length);
    for (const m of who) expect([m.i, l.some((o) => o.grow > 0 === m.child && o.near({ x: m.x + 0.5, y: m.y, z: m.z + 0.5 }) < 3)]).toEqual([m.i, true]);
    const others = town(lively).folk();
    expect(others.map((m) => [m.coat, m.grow > 0, m.poor])).toEqual(l.map((m) => [m.coat, m.grow > 0, m.poor]));
    live(300);
    for (const m of l) if (m.grow) expect([m.dye, mind(m).post, mind(m).wares, m.accepts(null, p), m.body.h < 1.2]).toEqual([JOBLESS, null, [], null, true]);
    expect(l.filter((m) => !m.grow && !mind(m).jobless).length).toBe(Math.min(l.filter((m) => !m.grow).length, g.sim.posts.jobs.size));
  });
  it('sleep in a bed of their own at night like all the others', () => {
    const { g, folk, live } = town(lively), touched: string[] = [], set = g.world.set.bind(g.world), turn = g.mobs.tick.bind(g.mobs);
    let theirs = false;
    g.mobs.tick = () => { theirs = true; turn(); theirs = false; };
    (g.world as unknown as { set: unknown }).set = (x: number, y: number, z: number, v: number) => { if (theirs && !B.DOORS.has(v & 255) && !B.GATES.has(v & 255)) touched.push(B.keyOf(v)); return set(x, y, z, v); };
    live(600);
    g.clock = 12300;
    live(2600);
    const kids = folk().filter((m) => m.grow > 0);
    expect(kids.length).toBeGreaterThan(2);
    expect(kids.map((m) => mind(m).lying)).toEqual(kids.map(() => true));
    expect(new Set(folk().map((m) => mind(m).own)).size).toBe(folk().length);
    expect(touched).toEqual([]);
  }, 30000);
  it('run home when the bell rings, and stay there for a while', () => {
    const { g, folk, live } = town(lively), [x, y, z] = (lively.plan as { bell: [number, number, number] }).bell;
    live(100);
    const kids = folk().filter((m) => m.grow > 0), away = (m: Mob) => { const [a, b, c] = mind(m).home!; return Math.round(m.near({ x: a + 0.5, y: b, z: c + 0.5 })); };
    expect(kids.length).toBeGreaterThan(2);
    kids.forEach((m, i) => m.body.put(x + 1.5, y, z - 0.5 + i)); // they play around it
    const before = kids.map(away);
    for (let i = 0; i < 3; i++) { g.sim.posts.ring(x, y, z); live(200); } // it is a long way for some
    expect(Math.min(...before)).toBeGreaterThan(8);
    expect(kids.map((m) => [away(m) < 8, m.walking])).toEqual(kids.map(() => [true, false]));
  });
  it('are nobody who has lived there before: whoever has moved in stays as they are', () => {
    const was = town(lively);
    for (const m of was.folk()) { m.grow = 0; m.fit(); }
    was.live(200);
    const saved = JSON.parse(JSON.stringify(was.g.mobs.save())), now = town(lively, saved), names = (l: Mob[]) => l.map((m) => `${m.seed} ${m.coat} ${job(m)} ${mind(m).post} ${m.grow}`).sort();
    expect(names(now.folk())).toEqual(names(was.folk()));
    now.live(20);
    expect(now.folk().some((m) => m.grow > 0)).toBe(false);
  });
});

describe('a child', () => {
  it('takes up a trade when it has grown up, like anybody without one', () => {
    const { g, p } = meadow(), m = settler(g, 0, 0, true), k = pos(4, Y, 2);
    g.put(4, Y, 2, B.SMOKER);
    g.live(600);
    expect([job(m), mind(m).post, m.accepts(null, p)]).toEqual([null, null, null]);
    m.grow = 1;
    g.live(600);
    expect([job(m), mind(m).post, m.accepts(null, p), m.body.h]).toEqual(['butcher', k, 'ask', 1.95]);
  });
  it('goes to bed, even if it was at home before everybody else and has sat down already', () => {
    for (let i = 0; i < 20; i++) {
      const { g } = meadow(), m = Object.assign(settler(g, 0, 0, true), { id: 1000 + i });
      g.put(3, Y, 1, B.BED, 0); g.put(3, Y, 2, B.BED, 4);
      g.clock = 13500;
      let slid = 0;
      for (let t = 0; t < 300; t++) { g.live(1); if (m.sits && Math.hypot(m.body.vx, m.body.vz) > 0.03) slid++; }
      expect([i, mind(m).lying, slid]).toEqual([i, true, 0]); // and gets up before it walks there
    }
  });
  it('is no reason to build a guard, and none for a band to come', () => {
    for (const [grown, comes] of [[2, false], [3, true]] as const) {
      const { g, p } = meadow();
      for (let i = 0; i < 3; i++) settler(g, 20 + i * 2, 16, true);
      g.clock = 500; g.days = 1;
      g.mobs.raids.morning(p);
      p.name = 'Fern'; g.mobs.raids.mark(p);
      g.live(41);
      expect(g.mobs.raids.raid).toBe(null);
      for (let i = 0; i < grown; i++) settler(g, 20 + i * 2, 18);
      g.live(21);
      expect(g.mobs.raids.raid).not.toBe(null);
      g.mobs.raids.raid = null;
      for (g.days = 2; g.days < 80 && !g.mobs.list.some((m) => m.kind === 'iron_golem'); g.days++) { g.clock = 500; g.mobs.raids.morning(p); }
      expect([grown, g.mobs.list.some((m) => m.kind === 'iron_golem')]).toEqual([grown, comes]);
    }
  });
  it('is left alone by robbers, who go after the grown-ups', () => {
    for (const kind of ['bandit', 'marauder', 'warlock', 'imp', 'war_ox'] as const) {
      const { g, p } = meadow(), kid = settler(g, 0, 0, true), foe = g.mobs.add(kind, 6.5, Y, 0.5);
      p.creative = true;
      g.live(60);
      expect([kind, foe.foe]).toEqual([kind, null]);
      const m = settler(g, 14, 0);
      for (let i = 0; i < 80 && !foe.foe; i++) g.live(1);
      expect([kind, foe.foe === m, kid.hp]).toEqual([kind, true, kid.full]);
    }
  });
  it('is far too young to start a family', () => {
    const { g, p } = meadow(), kids = [settler(g, 0, 0, true), settler(g, 2, 0, true)], m = settler(g, 4, 0);
    for (let i = 0; i < 6; i++) { g.put(i * 2, Y, 6, B.BED, 0); g.put(i * 2, Y, 7, B.BED, 4); }
    m.dye = 1;
    g.world.set(2, Y, 3, B.station('bell', 0));
    let love = 0;
    for (let i = 0; i < 4000; i++) { g.clock = 10000; g.live(1); for (const q of g.mobs.list) if (q.love) love++; }
    for (const q of kids) q.offer({ key: 'bread', n: 1 }, p);
    g.live(200);
    expect([love, kids.some((q) => q.love > 0), g.mobs.list.length]).toEqual([0, false, 3]);
  });
});
