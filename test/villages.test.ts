import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import type { Mob } from '../src/entity/mobs.ts';
import { JOBLESS, Settler, ally, tradeOf } from '../src/entity/wits/folk.ts';
import { ITEMS, RECIPES } from '../src/game/items.ts';
import { STORES, hoardAt, stocked } from '../src/game/loot.ts';
import { Mover, moveBy, rests, solidBoxes } from '../src/game/physics.ts';
import { pos, unX, unY, unZ } from '../src/game/places.ts';
import { TOOLS, teaches } from '../src/game/posts.ts';
import { vista } from '../src/game/spawn.ts';
import { JOBS, priced, trades } from '../src/game/trades.ts';
import { itemModel } from '../src/render/models.ts';
import { mat } from '../src/data/materials.ts';
import * as B from '../src/world/blocks.ts';
import { cidx, generateChunk } from '../src/world/gen/generate.ts';
import { findings, ruinsIn, type Ruin } from '../src/world/gen/ruins.ts';
import { Terrain, newColumn } from '../src/world/gen/terrain.ts';
import { outline } from '../src/world/gen/spires.ts';
import { VILLAGES, afar, bedsIn, cottages, lotBox, type Lot, type Style, type Village } from '../src/world/gen/villages.ts';
import { LECTERN, LOOM, STONECUTTER } from '../src/world/jobwork.ts';
import { LOD_CELLS, meshLod } from '../src/world/lod.ts';
import { HUB } from '../src/world/realms.ts';
import { chunkKey, type Chunk } from '../src/world/world.ts';
import { FLUFF, Land, Play, Workshop } from './workshop.ts';

const SEED = 7, t = new Terrain(SEED), land = new Land(SEED);
const plan = (q: Ruin) => q.plan as Village;
const all = ruinsIn(t, -9000, -9000, 9000, 9000, 'village'), alive = all.filter((q) => !plan(q).lost);
const STYLES: readonly Style[] = ['plains', 'desert', 'savanna', 'taiga', 'snowy'], of = (style: Style) => alive.filter((q) => plan(q).style === style);
const DX = [0, 1, 0, -1] as const, DZ = [1, 0, -1, 0] as const, SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const OPEN = new Set(['farm', 'pen', 'green']);
const mind = (m: Mob) => m.wit as Settler;

/** Where somebody gets on foot from a place in the land: they open doors, go up one step at a time, and do not jump over fences. */
function reached(get: (x: number, y: number, z: number) => number, from: readonly [number, number, number], box: { x0: number; z0: number; x1: number; z1: number }): Set<number> {
  const free = (x: number, y: number, z: number) => { const id = get(x, y, z) & 255; return B.DOORS.has(id) || B.GATES.has(id) || !B.SOLID[id] || id === B.CARPET; };
  const floor = (x: number, y: number, z: number) => { const id = get(x, y, z) & 255; return !!B.SOLID[id] && !B.FENCES.has(id) && !B.DOORS.has(id); };
  const seen = new Set<number>(), next: (readonly [number, number, number])[] = [from];
  while (next.length) {
    const [x, y, z] = next.pop()!, k = pos(x, y, z);
    if (seen.has(k) || x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) continue;
    seen.add(k);
    for (const [dx, dz] of SIDES) for (const h of [0, 1, -1]) {
      const X = x + dx, Y = y + h, Z = z + dz;
      if (!free(X, Y, Z) || !free(X, Y + 1, Z) || !floor(X, Y - 1, Z) || (h === 1 && !free(x, y + 2, z)) || (h === -1 && !free(X, y + 1, Z))) continue;
      next.push([X, Y, Z]);
      break;
    }
  }
  return seen;
}
/** A village that has just come up around somebody, with everybody in it. */
function town(q: Ruin) {
  const v = plan(q), w = new Workshop(q.y - 1, B.TURF, land);
  Object.assign(w.world, { terrain: t, seed: SEED, edits: new Map() });
  (w.mobs.comers as unknown as { tick: unknown }).tick = () => {};
  const p = w.person(v.bell[0] + 0.5, q.y + 14, v.bell[2] + 0.5);
  p.creative = true; p.name = 'Fern';
  w.clock = 1000; w.days = 1;
  for (let cx = q.x0 >> 5; cx <= q.x1 >> 5; cx++) for (let cz = q.z0 >> 5; cz <= q.z1 >> 5; cz++) { const c = land.chunk(cx, cz); w.mobs.comers.lodge(Object.assign(c, { cx, cz }) as Chunk); w.sim.arrive(c); }
  const folk = () => w.mobs.list.filter((m) => m.kind === 'settler' && !m.dead);
  const live = (n: number) => { for (let i = 0; i < n; i++) { w.live(1); if (++w.clock >= 24000) { w.clock = 0; w.days++; } } };
  return { w, p, v, folk, live };
}

// ------------------------------------------------------------------ where they are

describe('villages', () => {
  it('are there in most squares of the map, in the open country only, and none in worlds that are flat or somewhere else', () => {
    const cells = Math.floor(18000 / VILLAGES) ** 2;
    expect(all.length).toBeGreaterThan(cells * 0.6);
    expect(all.length).toBeLessThan(cells * 1.05);
    for (const style of STYLES) expect([style, of(style).length > 5]).toEqual([style, true]);
    expect(all.length - alive.length).toBeGreaterThan(0);
    expect(all.length - alive.length).toBeLessThan(all.length * 0.06);
    for (const q of all) {
      expect([q.x0, q.x1].map((x) => Math.floor(x / VILLAGES))).toEqual([Math.floor(q.x / VILLAGES), Math.floor(q.x / VILLAGES)]);
      expect([q.z0, q.z1].map((z) => Math.floor(z / VILLAGES))).toEqual([Math.floor(q.z / VILLAGES), Math.floor(q.z / VILLAGES)]);
    }
    for (const x of HUB.slice(1)) expect(ruinsIn(t, x - 2000, -2000, x + 2000, 2000, 'village')).toEqual([]);
    expect(ruinsIn(new Terrain(SEED, 'flat'), -2000, -2000, 2000, 2000, 'village')).toEqual([]);
  });
  it('leave everything where it was that had been there before', () => {
    const bare = new Terrain(SEED);
    bare.without = new Set(all.map((q) => q.key));
    const old = (terrain: Terrain) => ruinsIn(terrain, -2200, -2200, 2200, 2200).filter((q) => q.kind !== 'village').map((q) => `${q.key} ${q.x} ${q.y} ${q.z} ${q.x0} ${q.z1}`);
    expect(old(t)).toEqual(old(bare));
    for (const q of all.slice(0, 40)) for (const o of ruinsIn(t, q.x0, q.z0, q.x1, q.z1)) if (o !== q) expect([q.key, (o.rooms ?? [o]).some((b) => b.x1 >= q.x0 && b.x0 <= q.x1 && b.z1 >= q.z0 && b.z0 <= q.z1 && b.y1 >= q.y0 && b.y0 <= q.y1), o.key]).toEqual([q.key, false, o.key]);
  }, 30000);
  it('and a world that has to do without one has the same land there as ever', () => {
    const q = of('plains')[0]!, bare = new Terrain(SEED), a = newColumn(), b = newColumn();
    bare.without = new Set([q.key]);
    let moved = 0;
    for (let z = q.z0 - 12; z <= q.z1 + 12; z += 3) for (let x = q.x0 - 12; x <= q.x1 + 12; x += 3) {
      bare.sample(x, z, a); bare.bare(x, z, b);
      expect(a.h).toBe(b.h);
      if (t.sample(x, z, a).h !== b.h) { moved++; expect(x >= q.x0 && x <= q.x1 + 1 && z >= q.z0 && z <= q.z1 + 1).toBe(true); }
    }
    expect(moved).toBeGreaterThan(200);
    const { blocks } = generateChunk(bare, q.x >> 5, q.z >> 5);
    expect(blocks.some((v) => [B.WORKBENCH, B.BED, B.LANTERN, B.DOOR].includes(v & 255))).toBe(false);
  });
  it('have a bell, at least two dozen things to do and see, and more than three houses', () => {
    let beds = 0;
    for (const q of alive.slice(0, 80)) {
      const { lots, bell: [bx, by, bz] } = plan(q);
      beds += lots.reduce((n, l) => n + bedsIn(l), 0);
      expect(lots.filter((l) => bedsIn(l)).length).toBeGreaterThan(2);
      expect(lots.filter((l) => l.what === 'farm').length).toBeGreaterThan(0);
      expect(Math.max(Math.abs(bx - q.x), Math.abs(bz - q.z))).toBeLessThan(6);
      expect(by).toBe(q.y);
      lots.forEach((l, i) => { const a = lotBox(l); for (const o of lots.slice(i + 1)) { const b = lotBox(o); expect(a.x1 < b.x0 || a.x0 > b.x1 || a.z1 < b.z0 || a.z0 > b.z1).toBe(true); } });
    }
    expect(beds / 80).toBeGreaterThan(8);
  });
});

// ------------------------------------------------------------------ what they are made of

describe.each(STYLES)('a %s village', (style) => {
  const q = of(style)[0]!, v = plan(q), get = land.get.bind(land), way = reached(get, [v.bell[0], v.bell[1], v.bell[2] + Math.sign(q.z - v.bell[2])], q);
  const beside = (x: number, y: number, z: number) => SIDES.some(([dx, dz]) => way.has(pos(x + dx, y, z + dz)));
  const inner = function* (l: Lot): Iterable<[number, number, number, number]> { const b = lotBox(l); for (let y = l.y; y < l.y + 8; y++) for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) yield [x, y, z, get(x, y, z)]; };
  it('has a bell in the square, and a way from there through every door', () => {
    expect(B.stationOf(get(...(v.bell as [number, number, number])))).toBe('bell');
    for (const l of v.lots) if (l.what !== 'pen') expect([l.what, way.has(pos(l.x + DX[l.f]!, l.y, l.z + DZ[l.f]!))]).toEqual([l.what, true]);
    for (const l of v.lots) if (!OPEN.has(l.what)) {
      const from = l.what === 'smithy' ? 3 : 0, x = l.x - DX[l.f]! * from, z = l.z - DZ[l.f]! * from;
      expect([l.what, B.DOORS.has(get(x, l.y, z) & 255), get(x, l.y + 1, z) >> 8 & 8]).toEqual([l.what, true, 8]);
      expect([l.what, way.has(pos(x - DX[l.f]!, l.y, z - DZ[l.f]!))]).toEqual([l.what, true]);
    }
  });
  it('has as many beds as it is said to, and one gets to each of them, to all blocks to work at and to all chests', () => {
    for (const l of v.lots) {
      let beds = 0;
      for (const [x, y, z, val] of inner(l)) {
        const id = val & 255;
        if (id === B.BED && !((val >> 8) & 4)) { beds++; expect([l.what, 'bed', beside(x, y, z) || y > l.y]).toEqual([l.what, 'bed', true]); }
        if (teaches(val) >= 0) expect([l.what, B.keyOf(val), beside(x, y, z) || beside(x, y - 1, z)]).toEqual([l.what, B.keyOf(val), true]);
        if (id === B.CRATE) expect([l.what, B.OPAQUE[get(x, y + 1, z) & 255], beside(x, y, z) || y > l.y]).toEqual([l.what, 0, true]);
      }
      expect([l.what, beds]).toEqual([l.what, bedsIn(l)]);
    }
  });
  it('fills its chests with things that exist, and marks places where people can stand', () => {
    const { chests, marks } = findings(t, q);
    expect(chests.length).toBeGreaterThan(1);
    for (const { x, y, z, hoard } of chests) {
      expect(get(x, y, z) & 255).toBe(B.CRATE);
      expect(hoardAt(t, x, y, z)).toBe(hoard);
      const slots = stocked(hoard, new Rng(x * 31 + z), Array(27).fill(null));
      expect((slots ?? []).filter(Boolean).every((s) => ITEMS.has(s!.key))).toBe(true);
      expect(STORES[hoard]).toBeDefined();
    }
    for (const m of marks) if (m.what === 'folk') expect([m.what, B.SOLID[get(m.x, m.y, m.z) & 255], B.SOLID[get(m.x, m.y + 1, m.z) & 255], B.SOLID[get(m.x, m.y - 1, m.z) & 255]]).toEqual([m.what, 0, 0, 1]);
    expect(marks.filter((m) => m.what === 'folk').length).toBe(v.lots.reduce((n, l) => n + bedsIn(l), 0));
    expect(marks.filter((m) => m.what === 'golem').length).toBe(1);
  });
  it('looks the same from afar, only coarser', () => {
    const span = 4 * LOD_CELLS, X = Math.floor(q.x / span) * span, Z = Math.floor(q.z / span) * span, bare = new Terrain(SEED);
    bare.without = new Set([q.key]);
    const plain = (terrain: Terrain) => { const { solid } = meshLod(terrain, X, Z, 4), n = new Set<number>(); for (let i = 0; i < solid.quads; i++) n.add(solid.face[i * 4]! & 1023); return n; };
    const now = plain(t), then = plain(bare);
    expect([...now].some((layer) => !then.has(layer))).toBe(true); // walls and roofs of something that is not there without it
    for (const [x0, y0, z0, x1, y1, z1] of cottages(q)) { // under the eaves there are walls all around
      expect(B.SOLID[get(x0, y1 - 1, z0) & 255]).toBe(1); expect(B.SOLID[get(x1 - 1, y1 - 1, z1 - 1) & 255]).toBe(1); expect(y0).toBeLessThan(y1);
    }
  });
});

it('is a sad sight when nobody has lived in it for ages: no light, no doors, and only the undead', () => {
  const q = all.find((o) => plan(o).lost)!, { marks } = findings(t, q), seen = new Set<number>();
  for (let cx = q.x0 >> 5; cx <= q.x1 >> 5; cx++) for (let cz = q.z0 >> 5; cz <= q.z1 >> 5; cz++) { const c = land.chunk(cx, cz); for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) for (let y = q.y0; y <= q.y1; y++) { const X = cx * 32 + x, Z = cz * 32 + z; if (X >= q.x0 && X <= q.x1 && Z >= q.z0 && Z <= q.z1) seen.add(c.at(cidx(x, y, z)) & 255); } }
  expect([seen.has(B.LANTERN), seen.has(B.TORCH), seen.has(B.DOOR), seen.has(B.COBWEB)]).toEqual([false, false, false, true]);
  expect([marks.some((m) => m.what === 'folk'), marks.some((m) => m.what === 'golem'), marks.some((m) => m.what === 'lost')]).toEqual([false, false, true]);
  const { w } = town(q), dead = w.mobs.list.filter((m) => m.kind === 'moonstruck');
  expect(dead.length).toBe(marks.filter((m) => m.what === 'lost').length);
  expect(w.mobs.list.some((m) => m.kind === 'settler')).toBe(false);
  // healed, they have no trade yet
  const m = w.mobs.become(dead[0]!, 'settler');
  expect([m.dye, mind(m).jobless, mind(m).wares]).toEqual([JOBLESS, true, []]);
});

it('stays away from where people have built in worlds that are older, and stands wherever nobody has', () => {
  const [q, o] = of('plains') as [Ruin, Ruin], terrain = new Terrain(SEED), w = new Workshop(10, B.STONE, land), edits = new Map<number, Map<number, number>>();
  Object.assign(w.world, { terrain, seed: SEED, edits });
  const build = (x: number, y: number, z: number, v: number) => { const k = chunkKey(x >> 5, z >> 5); if (!edits.has(k)) edits.set(k, new Map()); edits.get(k)!.set(cidx(x & 31, y, z & 31), v); };
  build(q.x + 10, q.y + 1, q.z + 6, B.OAK_PLANKS);
  build(o.x + 10, o.y, o.z + 6, B.TURF); // grass has only spread there
  w.sim.gates.restore({ ways: [], without: [], towns: true, pyramids: true, mines: true });
  expect([terrain.without.has(q.key), terrain.without.has(o.key)]).toEqual([true, false]);
  const saved = JSON.parse(JSON.stringify(w.sim.gates.save()));
  expect(saved.villages).toBe(true);
  const again = new Terrain(SEED);
  (w.world as unknown as { terrain: Terrain }).terrain = again;
  build(o.x + 10, o.y + 1, o.z + 6, B.OAK_PLANKS); // from now on they may build in it
  w.sim.gates.restore(saved);
  expect([again.without.has(q.key), again.without.has(o.key)]).toEqual([true, false]);
});

it('stays away from caves somebody lives in far below, and from where people start, in worlds that are older', () => {
  const [q, o] = of('plains') as [Ruin, Ruin], w = new Workshop(10, B.STONE, land), was = { ways: [], without: [], towns: true, pyramids: true, mines: true } as const;
  const without = (cell: readonly [number, number, number] | null, start: readonly [number, number, number] | null) => {
    const terrain = new Terrain(SEED), edits = new Map<number, Map<number, number>>();
    if (cell) edits.set(chunkKey(cell[0] >> 5, cell[2] >> 5), new Map([[cidx(cell[0] & 31, cell[1], cell[2] & 31), B.CRATE]]));
    Object.assign(w.world, { terrain, seed: SEED, edits });
    Object.defineProperty(w, 'cradle', { value: start, configurable: true });
    w.sim.gates.restore({ ...was, ways: [], without: [] });
    return [terrain.without.has(q.key), terrain.without.has(o.key)];
  };
  expect(without([q.x + 5, q.y0 - 10, q.z + 5], null)).toEqual([true, false]);
  expect(without([q.x + 5, q.y0 - 30, q.z + 5], null)).toEqual([false, false]);
  expect(without(null, [o.x + 3, o.y, o.z + 3])).toEqual([false, true]);
});
it('comes up below the feet of whoever was there before', () => {
  const later = (high: number) => {
    const w = new Workshop(70, B.TURF), away = (v: boolean) => { (w.world as unknown as { loaded: unknown }).loaded = () => !v; }, dog = w.mobs.add('wolf', 0.5, 71, 0.5), sleeper = w.mobs.add('settler', 8.5, 71, 0.5);
    dog.owner = 'fern'; dog.sits = true;
    w.rides.launch('oak_crate_boat', 4.5, 71, 4.5, 0);
    const mobs = JSON.parse(JSON.stringify(w.mobs.save())), rides = JSON.parse(JSON.stringify(w.rides.save()));
    w.mobs.remove(w.mobs.list); w.rides.list.length = 0;
    away(true); w.mobs.restore(mobs); w.rides.restore(rides); away(false);
    for (let y = 71; y < 71 + high; y++) for (let x = -1; x < 7; x++) for (let z = -1; z < 7; z++) w.put(x, y, z, B.DIRT);
    for (const y of [73, 74]) w.put(8, y, 0, B.OAK_PLANKS); // a low ceiling is no reason to end up on the roof
    w.mobs.arrive(FLUFF(0, 0)); w.rides.arrive(FLUFF(0, 0));
    return [w.mobs.list.find((m) => m.kind === 'wolf')!.body.y, w.rides.list[0]!.m.y, w.mobs.list.find((m) => m.kind === 'settler')!.body.y - sleeper.body.y];
  };
  expect(later(0)).toEqual([71, 71, 0]);
  expect(later(4)).toEqual([75, 75, 0]);
});
it('has a light on every lamp', () => {
  let n = 0;
  for (const q of alive.slice(0, 60)) for (const [x, y, z] of plan(q).lamps) { n++; expect([q.key, x, y, z, land.get(x, y + 2, z) & 255]).toEqual([q.key, x, y, z, B.LANTERN]); }
  expect(n).toBeGreaterThan(300);
});
it('has a waystone in its square, across from the bell', () => {
  const q = of('plains')[1]!, v = plan(q), w = new Workshop(q.y - 1, B.TURF, land), [bx, y, bz] = v.bell, x = q.x * 2 - bx, z = q.z * 2 - bz;
  Object.assign(w.world, { terrain: t, seed: SEED, edits: new Map() });
  w.sim.stones.arrive(Object.assign(land.chunk(x >> 5, z >> 5), { cx: x >> 5, cz: z >> 5 }));
  const floor = w.get(x, y - 1, z);
  w.live(20);
  expect([w.id(x, y, z), w.id(x, y + 1, z), w.get(x, y - 1, z)]).toEqual([B.WAYSTONE, B.WAYSTONE, floor]);
  const p = w.person(x + 0.5, y, z + 2.5);
  expect(w.sim.stones.wake(p, pos(x, y, z))?.known.size).toBe(1);
});

it('can often be seen from where people start, and nobody starts in the middle of one', () => {
  let near = 0;
  for (let s = 1; s <= 8; s++) {
    const o = new Terrain(s * 7919), v = vista(o), l = ruinsIn(o, v.x - 220, v.z - 220, v.x + 220, v.z + 220, 'village');
    if (l.length) near++;
    expect(l.some((q) => v.x >= q.x0 && v.x <= q.x1 && v.z >= q.z0 && v.z <= q.z1)).toBe(false);
  }
  expect(near).toBeGreaterThan(2);
});

// ------------------------------------------------------------------ who lives there

describe('the people of a village', () => {
  it('have one bed and at most one block to work at each, and trades that go with those', () => {
    for (const style of ['plains', 'desert'] as const) {
      const q = of(style)[0]!, { w, folk, live, v } = town(q), l = folk();
      expect(l.length).toBe(v.lots.reduce((n, o) => n + bedsIn(o), 0));
      expect(l.every((m) => mind(m).jobless && !mind(m).wares.length)).toBe(true);
      live(120);
      const at = l.map((m) => mind(m).post).filter((k) => k !== null), { jobs, beds, bells } = w.sim.posts;
      expect(new Set(at).size).toBe(at.length);
      expect(at.length).toBe(Math.min(l.length, jobs.size));
      for (const m of l) { const { post, jobless } = mind(m); expect([jobless, post === null ? -1 : jobs.get(post)]).toEqual([post === null, tradeOf(m)]); if (!jobless) expect(mind(m).wares.length).toBeGreaterThan(1); }
      expect([bells.size, beds.size >= l.length]).toEqual([1, true]); // a homestead may be close by
      expect(w.mobs.list.filter((m) => m.kind === 'iron_golem').length).toBe(1);
      expect(w.mobs.list.filter((m) => m.kind === 'cat').length).toBeGreaterThan(1);
      const n = w.mobs.list.length;
      for (let cx = q.x0 >> 5; cx <= q.x1 >> 5; cx++) for (let cz = q.z0 >> 5; cz <= q.z1 >> 5; cz++) w.mobs.comers.lodge(land.chunk(cx, cz));
      expect(w.mobs.list.length).toBe(n); // they do not come twice
    }
  });
  it('work, meet at the bell in the afternoon and sleep in their beds at night, and no block changes but the doors', () => {
    const q = of('taiga')[0]!, { w, folk, live, v } = town(q), touched: string[] = [], set = w.world.set.bind(w.world), turn = w.mobs.tick.bind(w.mobs);
    let theirs = false;
    w.mobs.tick = () => { theirs = true; turn(); theirs = false; };
    (w.world as unknown as { set: unknown }).set = (x: number, y: number, z: number, val: number) => { if (theirs && !B.DOORS.has(val & 255) && !B.GATES.has(val & 255)) touched.push(`${B.keyOf(w.get(x, y, z))} to ${B.keyOf(val)}`); return set(x, y, z, val); };
    live(2000);
    w.clock = 9000;
    live(1100);
    const near = folk().filter((m) => Math.hypot(m.body.x - v.bell[0], m.body.z - v.bell[2]) < 12).length;
    expect(near).toBeGreaterThan(folk().length * 0.7);
    w.clock = 12300;
    live(2600);
    expect(folk().map((m) => mind(m).lying)).toEqual(folk().map(() => true));
    expect(new Set(folk().map((m) => mind(m).own)).size).toBe(folk().length);
    expect(touched).toEqual([]);
    expect(w.mobs.list.some((m) => m.kind === 'iron_golem')).toBe(true);
  }, 30000);
});

const Y = 11, still = <T extends Workshop>(g: T) => { (g.mobs.comers as unknown as { tick: unknown }).tick = () => {}; return g; };
/** A meadow with somebody on it who has not learned anything. */
const meadow = () => { const g = still(new Workshop(Y - 1, B.TURF)), p = g.person(20.5, Y, 20.5); g.clock = 3000; const m = g.mobs.add('settler', 0.5, Y, 0.5, false, 3); mind(m).home = [0, Y, 0]; mind(m).enroll(); return { g, p, m }; };
const station = (g: Workshop, x: number, z: number, which: string) => g.world.set(x, Y, z, B.station(which as Parameters<typeof B.station>[0], 0));

describe('a trade', () => {
  it('is learned at a block close by, which nobody else can use from then on', () => {
    const { g, m } = meadow();
    g.live(300);
    expect([mind(m).jobless, tradeOf(m)]).toEqual([true, -1]);
    station(g, 6, 3, 'lectern');
    for (let i = 0; i < 900 && mind(m).jobless; i++) g.live(1);
    expect([JOBS[tradeOf(m)], mind(m).post, m.near({ x: 6.5, y: Y, z: 3.5 }) < 2]).toEqual(['scribe', pos(6, Y, 3), true]);
    expect(g.heard).toContain('cured');
    const o = g.mobs.add('settler', 2.5, Y, 2.5);
    mind(o).home = [2, Y, 2]; mind(o).enroll();
    g.live(500);
    expect(mind(o).jobless).toBe(true);
    station(g, -4, 2, 'loom');
    g.live(700);
    expect(JOBS[tradeOf(o)]).toBe('weaver');
  });
  it('is known by every block that is said to teach it, and all of those can be made or bought', () => {
    for (const [job, keys] of Object.entries(TOOLS)) for (const key of keys) {
      expect([key, JOBS[teaches(ITEMS.get(key)!.voxel!)]]).toEqual([key, job]);
      expect([key, RECIPES.some((r) => r.out === key)]).toEqual([key, true]);
    }
    expect(teaches(ITEMS.get('bell')!.voxel!)).toBe(-1);
    expect(teaches(ITEMS.get('workbench')!.voxel!)).toBe(-1);
    const sells = (learned: boolean) => Array.from({ length: 256 }, (_, s) => trades('smith', s / 255, learned)).filter((l) => l.some((o) => o.get.key === 'bell')).length;
    expect(sells(true)).toBeGreaterThan(20);
    expect(sells(false)).toBe(0); // on a homestead nobody has other things to sell all of a sudden
  });
  it('is forgotten when the block goes, but not once somebody has traded with them', () => {
    for (const traded of [false, true]) {
      const { g, p, m } = meadow();
      station(g, 3, 1, 'lectern');
      g.live(500);
      expect(JOBS[tradeOf(m)]).toBe('scribe');
      const first = mind(m).wares;
      if (traded) mind(m).deal(0, p);
      g.world.set(3, Y, 1, 0);
      g.live(10);
      expect([traded, JOBS[tradeOf(m)] ?? null, mind(m).post]).toEqual([traded, traded ? 'scribe' : null, null]);
      station(g, 3, 1, 'lectern');
      g.live(700);
      expect([JOBS[tradeOf(m)], mind(m).post]).toEqual(['scribe', pos(3, Y, 1)]);
      if (traded) expect(mind(m).wares).toEqual(first); else expect(mind(m).wares).not.toBe(first); // whoever learns it anew has other things to offer
      const saved = JSON.parse(JSON.stringify(m.save())), again = g.mobs.wake(saved)!;
      expect([tradeOf(again), mind(again).post, mind(again).wares]).toEqual([tradeOf(m), mind(m).post, mind(m).wares]);
    }
  });
  it('stays with whoever works at the block, though they come back later than somebody who would like to', () => {
    const { g, p, m } = meadow();
    station(g, 3, 1, 'lectern');
    g.live(500);
    mind(m).deal(0, p);
    const saved = JSON.parse(JSON.stringify(m.save())), wares = mind(m).wares, o = g.mobs.add('settler', 2.5, Y, 2.5), k = pos(3, Y, 1);
    mind(o).home = [2, Y, 2]; mind(o).enroll();
    // their land is still put away: the block is theirs all the same
    const real = g.world.loaded;
    g.mobs.remove([m]);
    (g.world as unknown as { loaded: unknown }).loaded = () => false;
    g.mobs.lay(saved);
    (g.world as unknown as { loaded: unknown }).loaded = real;
    expect([...g.mobs.dreams('settler')].length).toBe(1);
    g.live(400);
    expect([mind(o).jobless, mind(o).post]).toEqual([true, null]);
    // somebody has their eyes on it already, and gives way
    mind(o).post = k;
    const back = g.mobs.wake(saved)!;
    expect(back.id).toBeGreaterThan(o.id);
    g.live(60);
    expect([mind(back).post, mind(back).wares, mind(o).post]).toEqual([k, wares, null]);
  });
  it('is not lost for good when there is no way to the block for a while', () => {
    const { g, m } = meadow(), wall = (v: number) => { for (let x = 9; x <= 13; x++) for (let z = 1; z <= 5; z++) if (x === 9 || x === 13 || z === 1 || z === 5) for (let y = Y; y < Y + 3; y++) g.world.set(x, y, z, v); };
    wall(B.STONE);
    station(g, 11, 3, 'lectern');
    const tries = mind(m) as unknown as { vain: Map<number, number> };
    for (let i = 0; i < 4000 && !tries.vain.size; i++) { g.live(1); g.clock = 3000; }
    expect([mind(m).jobless, tries.vain.size]).toEqual([true, 1]);
    wall(0);
    for (let i = 0; i < 3000 && mind(m).jobless; i++) { g.live(1); g.clock = 3000; }
    expect(JOBS[tradeOf(m)] ?? null).toBe('scribe');
  });
  it('stays what it was on a homestead, whatever stands around there', () => {
    const g = still(new Workshop(Y - 1, B.TURF)), m = g.mobs.add('settler', 0.5, Y, 0.5, false, 3);
    g.person(20.5, Y, 20.5); g.clock = 3000;
    const { wares } = mind(m);
    station(g, 3, 1, 'loom');
    g.live(900);
    expect([m.dye, JOBS[tradeOf(m)], mind(m).post]).toEqual([0, 'scribe', null]);
    expect(mind(m).wares).toBe(wares);
  });
  it('does not draw the people of a homestead to the bell of a village far away', () => {
    for (const [far, goes] of [[50, false], [12, true]] as const) {
      const g = still(new Workshop(Y - 1, B.TURF)), m = g.mobs.add('settler', 0.5, Y, 0.5, false, 3);
      g.person(20.5, Y, 20.5);
      mind(m).home = [0, Y, 0];
      station(g, far, 0, 'bell');
      let near = Infinity;
      for (let i = 0; i < 1200; i++) { g.clock = 10400; g.live(1); near = Math.min(near, m.near({ x: far + 0.5, y: Y, z: 0.5 })); }
      expect([far, near < 6]).toEqual([far, goes]);
    }
  });
  it('gets them new goods at their block twice a day, and prices know nothing about how often they have learned', () => {
    const { g, p, m } = meadow();
    station(g, 3, 1, 'lectern');
    g.live(500);
    const w = mind(m) as unknown as { used: number[] };
    mind(m).deal(0, p, 2);
    expect(w.used[0]).toBe(2);
    g.clock = 6100;
    g.live(3000);
    expect(w.used.some(Boolean)).toBe(false);
    m.collar = 4 | 1;
    const thanks = m.collar & 3, offer = mind(m).wares[0]!;
    expect(priced(offer, thanks)).toEqual(priced(offer, 1));
  });
});

describe('more of them', () => {
  const bed = (g: Workshop, x: number, z: number) => { g.put(x, Y, z, B.BED, 0); g.put(x, Y, z + 1, B.BED, 4); };
  it('are born only when there is a bed to spare', () => {
    const { g, p, m } = meadow(), o = g.mobs.add('settler', 2.5, Y, 0.5);
    mind(o).enroll();
    expect(g.sim.posts.roomy(m)).toBe(false);
    expect(m.accepts({ key: 'bread', n: 1 }, p)).not.toBe('feed');
    bed(g, 4, 4); bed(g, 6, 4);
    expect(g.sim.posts.roomy(m)).toBe(false);
    expect(m.accepts({ key: 'bread', n: 1 }, p)).not.toBe('feed');
    bed(g, 8, 4);
    expect(g.sim.posts.roomy(m)).toBe(true);
    for (const k of [m, o]) expect(k.offer({ key: 'bread', n: 1 }, p)).toBe(true);
    for (let i = 0; i < 900 && g.mobs.list.length < 3; i++) g.live(1);
    const child = g.mobs.list[2]!;
    expect([child.kind, child.grow > 0, child.dye]).toEqual(['settler', true, JOBLESS]);
    expect(g.sim.posts.roomy(m)).toBe(false);
  });
  it('and only one for each of those beds, however many of them are in love', () => {
    const { g, p, m } = meadow(), l = [m, ...[2, 4, 6].map((x) => g.mobs.add('settler', x + 0.5, Y, 0.5))];
    for (const o of l) mind(o).enroll();
    for (let i = 0; i < 5; i++) bed(g, i * 2, 4);
    for (const k of l) expect(k.offer({ key: 'bread', n: 1 }, p)).toBe(true);
    g.live(900);
    expect(g.mobs.list.length).toBe(5);
  });
  it('on a homestead as ever: there need not be a bed', () => {
    const g = still(new Workshop(Y - 1, B.TURF)), p = g.person(4.5, Y, 4.5), l = [0, 2].map((x) => g.mobs.add('settler', x + 0.5, Y, 0.5, false, 3));
    for (const k of l) expect(k.accepts({ key: 'bread', n: 1 }, p)).toBe('feed');
    for (let i = 0; i < 6; i++) g.mobs.add('settler', i + 0.5, Y, 3.5, false, 3);
    for (const k of l) expect(k.accepts({ key: 'bread', n: 1 }, p)).not.toBe('feed');
  });
  it('and whoever plays along on another computer knows the beds too, but nothing else', () => {
    const { g, m } = meadow(), { posts } = g.sim, q = of('plains')[0]!;
    posts.deaf = true;
    for (let cx = q.x0 >> 5; cx <= q.x1 >> 5; cx++) for (let cz = q.z0 >> 5; cz <= q.z1 >> 5; cz++) posts.arrive(Object.assign(land.chunk(cx, cz), { cx, cz }) as Chunk);
    expect([[...posts.beds].filter((k) => unX(k) >= q.x0 && unX(k) <= q.x1 && unZ(k) >= q.z0 && unZ(k) <= q.z1).length, posts.jobs.size, posts.bells.size]).toEqual([plan(q).lots.reduce((n, l) => n + bedsIn(l), 0), 0, 0]);
    posts.beds.clear();
    posts.changed(4, Y, 4, B.voxel(B.BED, 0), 0);
    expect(posts.roomy(m)).toBe(false);
    posts.changed(6, Y, 4, B.voxel(B.BED, 0), 0);
    expect(posts.roomy(m)).toBe(true);
  });
  it('and nobody takes the bed somebody sleeps in who is not one of them', () => {
    const { g, p, m } = meadow();
    bed(g, 4, 4);
    expect(g.sim.posts.vacant(m)).toBe(pos(4, Y, 4));
    (p as unknown as { home: unknown }).home = [4, Y, 4];
    expect(g.sim.posts.vacant(m)).toBe(null);
  });
});

// ------------------------------------------------------------------ the bell

describe('a bell', () => {
  const ringing = () => { const { g, p, m } = meadow(); station(g, 5, 0, 'bell'); return { g, p, m }; };
  it('sends everybody home and shows who means no good, for a while', () => {
    const { g, m } = ringing(), foe = g.mobs.add('bandit', 30.5, Y, 0.5), far = g.mobs.add('bandit', 70.5, Y, 0.5), goat = g.mobs.add('goat', 6.5, Y, 6.5);
    m.body.put(14.5, Y, 0.5);
    g.sim.posts.ring(5, Y, 0);
    expect(g.heard).toContain('bell');
    expect([foe, far, goat].map((q) => q.has('glowing') > 0)).toEqual([true, false, false]);
    const was = m.near({ x: 0.5, y: Y, z: 0.5 });
    g.live(100);
    expect(m.near({ x: 0.5, y: Y, z: 0.5 })).toBeLessThan(was - 5);
    expect(foe.has('glowing')).toBe(0);
  });
  it('rings when somebody uses it, when an arrow hits it and at the start of every signal', () => {
    const w = still(new Play(Y - 1, B.TURF)), rings = () => w.heard.filter((k) => k === 'bell').length;
    w.world.set(0, Y, 3, B.station('bell', 0));
    w.player.body.put(0.5, Y, 0.5);
    w.face(0, Y, 3);
    w.act(2, { use: true });
    expect([rings(), w.opened]).toEqual([1, []]);
    w.things.shoot({ kind: 'arrow', x: 0.5, y: Y + 0.6, z: 0.6, vx: 0, vy: 0, vz: 1, by: w.player as never, damage: 1, keep: false });
    w.run(20);
    expect(rings()).toBe(2);
    w.put(1, Y, 3, B.LEVER, 2);
    w.run(4);
    const before = rings();
    w.world.set(2, Y, 3, B.THRUM_BLOCK); w.world.set(1, Y, 3, B.voxel(B.DUST, 0));
    w.run(6);
    expect(rings()).toBe(before + 1);
    expect(B.keyOf(w.get(0, Y, 3))).toBe('bell');
    w.run(60);
    expect(rings()).toBe(before + 1); // once, however long that lasts
    w.world.set(2, Y, 3, 0);
    w.run(6);
    expect([rings(), w.get(0, Y, 3)]).toEqual([before + 1, B.station('bell', 0)]);
  });
  it('gets everybody home, though somebody rings it on and on', () => {
    const { g, m } = meadow(), { posts } = g.sim;
    m.body.put(24.5, Y, 0.5);
    posts.heard(18, Y, 0);
    g.live(12);
    let still = 0;
    for (let i = 0; i < 60; i++) { posts.heard(18, Y, 0); g.live(1); if (!m.walking) still++; }
    expect([m.anger > 0, still, m.near({ x: 0.5, y: Y, z: 0.5 }) < 20]).toEqual([true, 0, true]);
  });
  it('is found again with the land it stands in, and forgotten when it is gone', () => {
    const { g } = ringing(), { posts } = g.sim;
    expect([...posts.bells].map((k) => [unX(k), unY(k), unZ(k)])).toEqual([[5, Y, 0]]);
    g.world.set(5, Y, 0, 0);
    expect(posts.bells.size).toBe(0);
    station(g, 5, 0, 'bell');
    (g.world as unknown as { loaded: unknown }).loaded = () => false;
    g.run(700);
    expect(posts.bells.size).toBe(0);
  });
});

it('buildings are drawn once from far away, however many tiles they are spread over, and nothing sticks out of a tile', () => {
  const seen = (q: Ruin, layers: ReadonlySet<number>, size: number, sides: number[]) => {
    const span = size * LOD_CELLS;
    let area = 0, tiles = 0;
    for (let z = Math.floor(q.z0 / span) * span; z <= q.z1; z += span) for (let x = Math.floor(q.x0 / span) * span; x <= q.x1; x += span) {
      const { solid: m } = meshLod(t, x, z, size), was = area;
      for (let n = 0; n < m.quads; n++) {
        if (!layers.has(m.face[n * 4]! & 1023) || !sides.includes((m.face[n * 4]! >>> 24) & 7)) continue;
        const p = [0, 1, 2].map((i) => [0, 1, 2, 3].map((k) => (m.pos[(n * 4 + k) * 4 + i]! * size) / 128 - (i === 1 ? 0 : span))), wide = p.map((c) => Math.max(...c) - Math.min(...c)).filter((w) => w > 0);
        for (const i of [0, 2]) expect([Math.min(...p[i]!) >= 0, Math.max(...p[i]!) <= span]).toEqual([true, true]);
        const [px, pz] = [x + (p[0]![0]! + p[0]![2]!) / 2, z + (p[2]![0]! + p[2]![2]!) / 2];
        if (px > q.x0 - 2 && px < q.x1 + 3 && pz > q.z0 - 2 && pz < q.z1 + 3) area += (wide[0] ?? 0) * (wide[1] ?? 0);
      }
      if (area > was) tiles++;
    }
    return { area, tiles };
  };
  type Crate = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
  const walls = ([x0, y0, z0, x1, y1, z1]: Crate) => 2 * (y1 - y0) * (x1 - x0 + z1 - z0), roof = ([x0, , z0, x1, , z1]: Crate) => (x1 - x0) * (z1 - z0);
  const q = of('plains').find((o) => afar(o, false).some((b) => b[6] === B.PLASTER))!, pyramid = ruinsIn(t, -4000, -4000, 4000, 4000, 'pyramid')[0]!, city = ruinsIn(t, HUB[2] - 2500, -2500, HUB[2] + 2500, 2500, 'spire')[0]!;
  let split = 0;
  for (const size of [2, 4, 8]) {
    const stone = afar(q, size > 4).filter((b) => b[6] === B.PLASTER) as unknown as Crate[], a = seen(q, new Set([B.faceTex(B.PLASTER, 0)]), size, [0, 1, 4, 5]);
    expect(a.area / stone.reduce((n, b) => n + walls(b), 0)).toBeCloseTo(1, 1);
    const rods = outline(city) as unknown as Crate[], b = seen(city, new Set([B.FACE_TEX[B.ALIASES.get('purpur')! * 6]!, mat('purpur')]), size, [0, 1, 4, 5]), c = seen(city, new Set([mat('purpur')]), size, [2, 3]);
    expect(b.area / rods.reduce((n, o) => n + walls(o), 0)).toBeCloseTo(1, 1);
    expect(c.area / rods.reduce((n, o) => n + 2 * roof(o), 0)).toBeCloseTo(1, 1);
    split += +(a.tiles > 1) + +(b.tiles > 1);
  }
  expect(split).toBeGreaterThan(3);
  const areas = [2, 4, 8, 16].map((size) => seen(pyramid, new Set([B.FACE_TEX[B.SANDSTONE * 6]!]), size, [0, 1, 4, 5]).area);
  for (const n of areas) expect(n / areas[3]!).toBeCloseTo(1, 1);
});

it('nobody counts the people of a village, or its guards, before all of it is there', () => {
  const q = of('plains')[0]!, { w, p, v } = town(q), here = (w.world as unknown as { loaded: (x: number, z: number) => boolean }), all = here.loaded;
  w.live(3);
  w.mobs.list = w.mobs.list.filter((m) => m.kind !== 'iron_golem');
  w.rng.chance = () => true;
  const guards = () => w.mobs.list.filter((m) => m.kind === 'iron_golem').length, dawn = () => { w.clock = 500; w.days++; w.mobs.raids.morning(p); };
  dawn(); // the first morning somebody sees does not count
  here.loaded = (x, z) => (x >> 5) !== (q.x0 >> 5) && all.call(w.world, x, z);
  for (let n = 0; n < 5; n++) dawn();
  expect(guards()).toBe(0); // one of them may be standing over there
  here.loaded = all;
  for (let n = 0; n < 5; n++) dawn();
  expect([guards(), v.lost]).toEqual([1, false]);
});

it('a raid is after the whole village: it comes from outside, and the bell warns its people', () => {
  const q = of('plains')[0]!, { w, p, v, folk, live } = town(q), [bx, by, bz] = v.bell;
  live(60);
  p.creative = false; p.hurt = () => false;
  p.body.put(bx + 1.5, by, bz + 1.5);
  w.clock = 3000; w.days = 3;
  w.mobs.raids.mark(p);
  live(21);
  const { raid } = w.mobs.raids;
  expect(raid).not.toBe(null);
  expect([raid!.bell, Math.hypot(raid!.home[0] - bx, raid!.home[2] - bz) < 8]).toEqual([pos(...(v.bell as [number, number, number])), true]);
  expect(w.heard).toContain('bell');
  for (let i = 0; i < 500 && !raid!.band.length; i++) live(1);
  expect(raid!.band.length).toBeGreaterThan(2);
  for (const m of raid!.band) expect(Math.hypot(m.body.x - bx, m.body.z - bz)).toBeGreaterThan(36);
  let n = 0;
  while (w.mobs.raids.raid && n++ < 9000) { live(1); if (n % 10 === 0) { const foe = w.mobs.list.find((m) => ally(m) && !m.dead); if (foe) { foe.hurtTime = 0; foe.hurt(9, p, [bx, bz], 0); } } }
  expect(p.told.at(-1)).toMatch(/The village is safe/);
  expect(folk().filter((m) => m.collar & 3).length).toBeGreaterThan(folk().length * 0.7);
}, 30000);

it('anybody gets from a lower path over a doorstep below a lintel', () => {
  const g = new Workshop(Y - 1, B.STONE), m = new Mover(0.6, 1.8);
  for (let x = -2; x < 0; x++) g.world.set(x, Y - 1, 0, B.PATH);
  g.world.set(0, Y + 2, 0, B.STONE); g.world.set(1, Y + 2, 0, B.STONE);
  m.put(-1.5, Y - 1 / 16, 0.5); m.onGround = true;
  for (let i = 0; i < 40; i++) moveBy(g.get, m, 0.1, -0.05, 0, 0.6);
  expect(m.x).toBeGreaterThan(1);
  expect(m.y).toBeCloseTo(Y, 3);
});

it('a stonecutter is as high as its table, and what stands on that comes down to it', () => {
  const w = new Workshop(Y - 1, B.STONE), v = B.station('stonecutter');
  w.put(0, Y, 0, v);
  expect(solidBoxes(w.get, 0, Y, 0, v)).toEqual([[0, 0, 0, 1, 9 / 16, 1]]);
  expect(rests(w.get, 0, Y + 1, 0, B.TORCH)?.[1]).toBeCloseTo(-7 / 16, 6);
  expect([B.TORCH, B.RAIL, B.STONE_PLATE].map((id) => w.sim.supported(0, Y + 1, 0, id))).toEqual([true, false, false]);
});
it('desks and saws look the same in the hand as they do in the land', () => {
  for (const [key, model] of [['lectern', LECTERN], ['stonecutter', STONECUTTER], ['loom', LOOM]] as const) {
    const turned = model.filter((b) => b.frame).length;
    expect([key, turned > 0, itemModel(key).boxes.filter((b) => b.frame).length]).toEqual([key, true, turned]);
  }
});
