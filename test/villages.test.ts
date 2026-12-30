import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { Chimneys } from '../src/entity/chimneys.ts';
import type { Mob } from '../src/entity/mobs.ts';
import { Comers } from '../src/entity/comers.ts';
import { JOBLESS, Settler, ally, tradeOf } from '../src/entity/wits/folk.ts';
import { ITEMS, RECIPES } from '../src/game/items.ts';
import { STORES, hoardAt, stocked } from '../src/game/loot.ts';
import { Mover, moveBy, rests, solidBoxes } from '../src/game/physics.ts';
import { pos, unX, unY, unZ } from '../src/game/places.ts';
import { TOOLS, teaches } from '../src/game/posts.ts';
import { vista } from '../src/game/spawn.ts';
import { JOBS, priced, trades } from '../src/game/trades.ts';
import { LONGEST, christened } from '../src/game/waystones.ts';
import { itemModel } from '../src/render/models.ts';
import { mat } from '../src/data/materials.ts';
import * as B from '../src/world/blocks.ts';
import { BIOME_NAMES } from '../src/world/gen/biomes.ts';
import { cidx, generateChunk } from '../src/world/gen/generate.ts';
import { called } from '../src/world/gen/names.ts';
import { findings, ruinsIn, type Ruin } from '../src/world/gen/ruins.ts';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { Terrain, newColumn } from '../src/world/gen/terrain.ts';
import { outline } from '../src/world/gen/spires.ts';
import { TREE_CELL, treeSite, type TreeSite } from '../src/world/gen/trees.ts';
import { bedsIn, lotBox, type Hamlet } from '../src/world/gen/hamlets.ts';
import { BEDS, LOOSE, OPEN, entry, extent, front, spot, type Plot } from '../src/world/gen/townplan.ts';
import { VILLAGES, bedsOf, buildVillage, cottages, early, earlyKey, flues, hamletIn, villageIn, type Settlement, type Style, type Village } from '../src/world/gen/villages.ts';
import { LECTERN, LOOM, STONECUTTER } from '../src/world/jobwork.ts';
import { LOD_CELLS, meshLod } from '../src/world/lod.ts';
import { HUB } from '../src/world/realms.ts';
import { skin, skyline, type Hull } from '../src/world/skyline.ts';
import { chunkKey, type Chunk } from '../src/world/world.ts';
import { FLUFF, Land, Play, Workshop } from './workshop.ts';

const SEED = 7, t = new Terrain(SEED), land = new Land(SEED);
const plan = (q: Ruin) => q.plan as Village, FAR = VILLAGES * 13, CELLS = 26 ** 2;
const all = ruinsIn(t, -FAR, -FAR, FAR - 1, FAR - 1, 'village'), alive = all.filter((q) => !plan(q).lost);
/** The same world as those know it who have seen its villages on the first day, see gates.ts. */
const known = new Terrain(SEED), NEAR = VILLAGES * 6;
known.refuse(Array.from({ length: 144 }, (_, i) => earlyKey((i % 12) - 6, Math.floor(i / 12) - 6)));
const hamlets = ruinsIn(known, -NEAR, -NEAR, NEAR - 1, NEAR - 1, 'village');
const STYLES: readonly Style[] = ['plains', 'desert', 'savanna', 'taiga', 'snowy'], of = (style: Style) => alive.filter((q) => plan(q).style === style);
const DX = [0, 1, 0, -1] as const, DZ = [1, 0, -1, 0] as const, SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** Everything that stands in a village: where it stands, where one stands in front of it, its door and the first step behind that, and how many beds there are in it. */
interface Home { what: string; y: number; x0: number; z0: number; x1: number; z1: number; step: readonly [number, number] | null; door: readonly [number, number] | null; within: readonly [number, number]; beds: number }
/** How far back a door is that is not at the edge of the plot. */
const DEEP: Partial<Record<Plot['kind'], number>> = { fletcher: 2 };
function homes(q: Ruin): Home[] {
  const v = q.plan as Settlement;
  if (early(v)) return (v as Hamlet).lots.map((l) => {
    const back = l.what === 'smithy' ? 3 : 0, at = (n: number) => [l.x - DX[l.f]! * n, l.z - DZ[l.f]! * n] as const;
    return { what: l.what, y: l.y, ...lotBox(l), step: l.what === 'pen' ? null : at(-1), door: ['farm', 'pen', 'green'].includes(l.what) ? null : at(back), within: at(back + 1), beds: bedsIn(l) };
  });
  return (v as Village).plots.map((p) => {
    const [w, d] = extent(p), back = p.d - 1 - (DEEP[p.kind] ?? 0);
    return { what: p.kind, y: p.y, x0: p.x, z0: p.z, x1: p.x + w - 1, z1: p.z + d - 1, step: p.kind === 'square' || LOOSE.has(p.kind) ? null : front(p, 1), door: OPEN.has(p.kind) ? null : spot(p, entry(p), back), within: spot(p, entry(p), back - 1), beds: BEDS[p.kind] ?? 0 };
  });
}
const mind = (m: Mob) => m.wit as Settler, first = new Land(known);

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
    expect(all.length).toBeGreaterThan(CELLS * 0.65);
    expect(all.length).toBeLessThan(CELLS * 0.9);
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
  it('have a bell in a square, about a dozen beds, plenty of work, fields, light and more than one street', () => {
    let beds = 0, work = 0;
    for (const q of alive.slice(0, 80)) {
      const { plots, ways, lamps, bell: [bx, by, bz] } = plan(q), l = homes(q);
      beds += bedsOf(plan(q)); work += l.filter((h) => h.door && !h.beds).length;
      expect(bedsOf(plan(q))).toBe(l.reduce((n, h) => n + h.beds, 0));
      expect([l.filter((h) => h.beds).length > 3, l.filter((h) => h.door && !h.beds).length > 2, l.some((h) => h.what === 'farm' || h.what === 'field'), ways.length > 2, lamps.length > 8]).toEqual([true, true, true, true, true]);
      expect([Math.max(Math.abs(bx - q.x), Math.abs(bz - q.z)) < 6, by, plots.filter((p) => p.kind === 'square').length]).toEqual([true, q.y, 1]);
      l.forEach((a, i) => { for (const o of l.slice(i + 1)) expect([q.key, a.what, o.what, a.x1 < o.x0 || a.x0 > o.x1 || a.z1 < o.z0 || a.z0 > o.z1]).toEqual([q.key, a.what, o.what, true]); });
      for (const h of l) expect([q.key, h.what, h.x0 >= q.x0 && h.x1 <= q.x1 && h.z0 >= q.z0 && h.z1 <= q.z1]).toEqual([q.key, h.what, true]);
    }
    expect([beds / 80 > 10, beds / 80 < 16, work / 80 > 5]).toEqual([true, true, true]);
  });
  it('look different from land to land, and never quite the same', () => {
    const looks = new Set<string>();
    for (const q of alive.slice(0, 60)) looks.add(plan(q).plots.map((p) => `${p.kind}${p.x - q.x},${p.z - q.z}`).join());
    expect(looks.size).toBe(60);
    const roofs = new Map(['BroadleafForest', 'LushDesert', 'Prairie', 'Snowfields'].map((k): [string, Set<number>] => [k, new Set()]));
    for (const q of alive) { const set = roofs.get(BIOME_NAMES[plan(q).biome]!.replace(/ /g, '')); if (set && set.size < 1) for (const [x0, y0, z0, x1, , z1] of cottages(q)) for (let y = y0 + 4; y < y0 + 9; y++) { const v = land.get((x0 + x1) >> 1, y, (z0 + z1) >> 1) & 255; if (v) set.add(v); } }
    const seen = [...roofs.values()].map((l) => [...l].sort().join());
    expect([seen.every(Boolean), new Set(seen).size]).toEqual([true, seen.length]);
  });
});

// ------------------------------------------------------------------ what they are made of

describe.each([...STYLES.map((style) => [style, 'now'] as const), ...STYLES.map((style) => [style, 'on the first day'] as const)])('a %s village as it is built %s', (style, when) => {
  const T = when === 'now' ? t : known, ground = when === 'now' ? land : first, some = when === 'now' ? alive : hamlets.filter((o) => !plan(o).lost);
  const q = some.find((o) => plan(o).style === style)!, v = plan(q), l = homes(q), get = ground.get.bind(ground), way = reached(get, [v.bell[0], v.bell[1], v.bell[2] + Math.sign(q.z - v.bell[2])], q);
  const beside = (x: number, y: number, z: number) => SIDES.some(([dx, dz]) => way.has(pos(x + dx, y, z + dz)));
  const inner = function* (h: Home): Iterable<[number, number, number, number]> { for (let y = h.y; y < h.y + 8; y++) for (let z = h.z0; z <= h.z1; z++) for (let x = h.x0; x <= h.x1; x++) yield [x, y, z, get(x, y, z)]; };
  it('has a bell in the square, and a way from there through every door', () => {
    expect(early(v)).toBe(when !== 'now');
    expect(B.stationOf(get(...(v.bell as [number, number, number])))).toBe('bell');
    for (const h of l) if (h.step) expect([h.what, way.has(pos(h.step[0], h.y, h.step[1]))]).toEqual([h.what, true]);
    for (const h of l) if (h.door) {
      const [x, z] = h.door;
      expect([h.what, B.DOORS.has(get(x, h.y, z) & 255), get(x, h.y + 1, z) >> 8 & 8]).toEqual([h.what, true, 8]);
      expect([h.what, way.has(pos(h.within[0], h.y, h.within[1]))]).toEqual([h.what, true]);
    }
  });
  it('has as many beds as it is said to, and one gets to each of them, to all blocks to work at and to all chests', () => {
    for (const h of l) {
      let beds = 0;
      for (const [x, y, z, val] of inner(h)) {
        const id = val & 255;
        if (id === B.BED && !((val >> 8) & 4)) { beds++; expect([h.what, 'bed', beside(x, y, z) || y > h.y]).toEqual([h.what, 'bed', true]); }
        if (teaches(val) >= 0) expect([h.what, B.keyOf(val), beside(x, y, z) || beside(x, y - 1, z)]).toEqual([h.what, B.keyOf(val), true]);
        if (id === B.CRATE) expect([h.what, B.OPAQUE[get(x, y + 1, z) & 255], beside(x, y, z) || y > h.y]).toEqual([h.what, 0, true]);
      }
      expect([h.what, beds]).toEqual([h.what, h.beds]);
    }
  });
  it('fills its chests with things that exist, and marks places where people can stand', () => {
    const { chests, marks } = findings(T, q);
    expect(chests.length).toBeGreaterThan(1);
    for (const { x, y, z, hoard } of chests) {
      expect(get(x, y, z) & 255).toBe(B.CRATE);
      expect(hoardAt(T, x, y, z)).toBe(hoard);
      const slots = stocked(hoard, new Rng(x * 31 + z), Array(27).fill(null));
      expect((slots ?? []).filter(Boolean).every((s) => ITEMS.has(s!.key))).toBe(true);
      expect(STORES[hoard]).toBeDefined();
    }
    for (const m of marks) if (m.what === 'folk') expect([m.what, B.SOLID[get(m.x, m.y, m.z) & 255], B.SOLID[get(m.x, m.y + 1, m.z) & 255], B.SOLID[get(m.x, m.y - 1, m.z) & 255]]).toEqual([m.what, 0, 0, 1]);
    expect(marks.filter((m) => m.what === 'folk').length).toBe(bedsOf(v));
    if (when === 'now') { const at = marks.filter((m) => m.what === 'folk').map((m) => pos(m.x, m.y, m.z)); expect(new Set(at).size).toBe(at.length); } // everybody has a place of their own
    expect(marks.filter((m) => m.what === 'golem').length).toBe(1);
  });
  it('sends smoke up from chimneys that stand there, with nothing on top', () => {
    const l = flues(q);
    expect(l.length).toBeGreaterThan(2);
    for (const [x, y, z] of l) expect([x, y, z, (get(x, y, z) & 255) > 0, get(x, y + 1, z)]).toEqual([x, y, z, true, 0]);
  });
  it('looks the same from afar, only coarser', () => {
    const span = 4 * LOD_CELLS, X = Math.floor(q.x / span) * span, Z = Math.floor(q.z / span) * span, bare = new Terrain(SEED);
    bare.refuse([...T.without, q.key]);
    const plain = (terrain: Terrain) => { const { solid } = meshLod(terrain, X, Z, 4), n = new Set<number>(); for (let i = 0; i < solid.quads; i++) n.add(solid.face[i * 4]! & 1023); return n; };
    const now = plain(T), then = plain(bare);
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
  for (const q of alive.slice(0, 30)) for (const [x, y, z] of plan(q).lamps) { n++; expect([q.key, x, y, z, land.get(x, y + 2, z) & 255]).toEqual([q.key, x, y, z, B.LANTERN]); }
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

it('is called something that goes with where it lies, that nobody around it is called too, and that everybody knows before they have been there', () => {
  for (const q of all) {
    const name = called(t, q);
    expect([name, christened(name), name.length <= LONGEST, /^[A-Z][a-z]+$/.test(name), /(.)\1\1/.test(name)]).toEqual([name, name, true, true, false]);
    expect(called(new Terrain(SEED), { x: q.x, z: q.z })).toBe(name);
  }
  const names = new Map<string, Ruin[]>();
  for (const q of all) { const l = names.get(called(t, q)) ?? []; names.set(called(t, q), [...l, q]); }
  for (const [name, l] of names) for (const a of l) for (const b of l) if (a !== b) expect([name, Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) > VILLAGES * 8]).toEqual([name, true]);
  expect(names.size).toBeGreaterThan(all.length * 0.6);
  expect([called(t, of('desert')[0]!), called(t, of('snowy')[0]!)]).toEqual(['Figstow', 'Juniperstead']);
  expect(alive.slice(0, 40).some((q) => called(new Terrain(SEED + 1), q) !== called(t, q))).toBe(true); // another world, other names
});

describe('the waystone in the square', () => {
  /** A village without its people, and the stone that comes up in it. */
  const quiet = (q: Ruin) => {
    const [bx, y, bz] = plan(q).bell, x = q.x * 2 - bx, z = q.z * 2 - bz, w = new Workshop(q.y - 1, B.TURF, land), { stones } = w.sim;
    Object.assign(w.world, { terrain: t, seed: SEED, edits: new Map() });
    return { w, stones, k: pos(x, y, z), rise: () => { stones.arrive(Object.assign(land.chunk(x >> 5, z >> 5), { cx: x >> 5, cz: z >> 5 })); w.live(20); return stones.all.get(pos(x, y, z))!; } };
  };
  it('is called like the village, and the village like the stone once somebody has given that another name', () => {
    const q = of('plains')[1]!, { stones, k, rise } = quiet(q), name = called(t, q);
    expect([stones.townOf(q), rise().name, stones.all.get(k)!.owner, stones.all.get(k)!.known.size]).toEqual([name, name, null, 0]);
    stones.all.get(k)!.name = 'Home at last';
    expect(stones.townOf(q)).toBe('Home at last');
  });
  it('gets any other name when that one is taken, and one that has stood there for long keeps its own', () => {
    const q = of('plains')[1]!, name = called(t, q), one = quiet(q), two = quiet(q);
    one.stones.all.set(pos(5, 80, 5), { name: name.toUpperCase(), owner: 'fern', known: new Set() });
    expect([one.rise().name.toLowerCase() === name.toLowerCase(), one.stones.townOf(q)]).toEqual([false, one.stones.all.get(one.k)!.name]);
    two.stones.all.set(two.k, { name: 'Old Oak', owner: null, known: new Set() });
    expect([two.rise().name, two.stones.townOf(q)]).toEqual(['Old Oak', 'Old Oak']);
  });
});

describe('whoever comes to a village', () => {
  /** Somebody in the land around a village, and what they are told as time goes by. */
  const guest = (q: Ruin) => {
    const w = new Workshop(q.y - 1, B.TURF, land), p = w.person(q.x1 + 40.5, q.y, q.z + 0.5), { comers } = w.mobs;
    Object.assign(w.world, { terrain: t, seed: SEED, edits: new Map() });
    const at = (x: number, y = q.y, ticks = 4) => { p.body.put(x + 0.5, y, q.z + 0.5); w.tick += ticks; (comers as unknown as { greet(p: unknown): void }).greet(p); return p.told.splice(0); };
    return { w, p, at, away: () => at(q.x1 + 40) };
  };
  const q = of('plains')[2]!, hello = [`You have come to ${called(t, q)}`];
  it('reads its name once, and again only when they have been away for a while', () => {
    const { at, away } = guest(q);
    expect([away(), at(q.x), at(q.x + 3), away(), at(q.x)]).toEqual([[], hello, [], [], []]);
    expect([at(q.x, q.y, 5000), at(q.x, q.y, 5000), away(), at(q.x, q.y, 5000)]).toEqual([[], [], [], []]); // they have been there all the time
    expect([away(), at(q.x, q.y, 6100), away(), at(q.x)]).toEqual([[], hello, [], []]);
  });
  it('is not told where they are when they wake up there, fly over it or pass by its fields', () => {
    const one = guest(q), two = guest(q);
    expect([one.at(q.x), one.away(), one.at(q.x)]).toEqual([[], [], []]);
    expect([two.away(), two.at(q.x, q.y1 + 20), two.at(q.x, q.y1 - 3), two.at(q.x1 - 1), two.at(q.x)]).toEqual([[], [], [], [], hello]);
  });
  it('has other things to think about during a raid', () => {
    const { w, at, away } = guest(q);
    away();
    w.mobs.raids.raid = { home: [q.x, q.y, q.z], bell: pos(...plan(q).bell), wave: 0, pause: 200, left: 9999, band: [], beaten: 0, alone: 0 };
    expect(at(q.x)).toEqual([]);
    w.mobs.raids.raid = null;
    expect([away(), at(q.x)]).toEqual([[], []]);
  });
  it('sees at once when nobody lives there any more, and reads the name somebody gave it', () => {
    const lost = all.find((q) => plan(q).lost)!, one = guest(lost), two = guest(q), [bx, y, bz] = plan(q).bell;
    one.away(); two.away();
    expect(one.at(lost.x)).toEqual([`This is ${called(t, lost)}. Nobody lives here any more`]);
    two.w.sim.stones.all.set(pos(q.x * 2 - bx, y, q.z * 2 - bz), { name: 'Fern End', owner: 'fern', known: new Set() });
    expect(two.at(q.x)).toEqual(['You have come to Fern End']);
  });
  it('is greeted in the course of the day, without anybody asking for it', () => {
    const { w, p } = guest(q);
    p.creative = true;
    w.live(8);
    p.body.put(q.x + 0.5, q.y + 2, q.z + 0.5);
    w.live(8);
    expect(p.told).toEqual(hello);
    expect(Comers.prototype.tick).toBe(w.mobs.comers.tick);
  });
});

describe('the scribe', () => {
  /** One in the square of a village, who has a desk, and somebody who talks to them. */
  const desk = (q: Ruin, terrain = t) => {
    const w = still(new Workshop(q.y - 1, B.TURF, land)), [bx, y, bz] = plan(q).bell, p = w.person(bx + 0.5, y, bz + 2.5), m = w.mobs.add('settler', bx + 0.5, y, bz + 1.5, false, JOBS.indexOf('scribe'));
    Object.assign(w.world, { terrain, seed: SEED, edits: new Map() });
    mind(m).home = [bx, y, bz];
    const ask = () => { m.offer(null, p); return p.told.splice(0); };
    return { w, p, m, ask };
  };
  const q = alive.find((q) => [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => i === 0 && j === 0 || alive.some((o) => Math.floor(o.x / VILLAGES) === Math.floor(q.x / VILLAGES) + i && Math.floor(o.z / VILLAGES) === Math.floor(q.z / VILLAGES) + j))))!;
  const next = (from: Ruin, l = alive) => l.filter((o) => o !== from).sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0]!;
  it('says where the next village is when a talk begins, and only then', () => {
    const { w, m, ask } = desk(q), o = next(q), [said, ...more] = ask(), [, name, far, way] = /^The scribe says: (\w+) lies (\d+) m to the ([a-z-]+) of here$/.exec(said!)!;
    expect([name, more]).toEqual([called(t, o), []]);
    expect(Math.abs(+far! - Math.hypot(o.x - m.body.x, o.z - m.body.z))).toBeLessThan(6);
    expect([way!.includes('north'), way!.includes('south')].map((v, i) => !v || (i ? o.z > q.z : o.z < q.z))).toEqual([true, true]);
    expect(m.wit!.wares.length).toBeGreaterThan(1); // and is there to trade as ever
    expect([ask(), ask()]).toEqual([[], []]);
    (m.wit as unknown as { partner: unknown }).partner = null;
    w.tick += 3000; expect(ask()).toEqual([]);
    (m.wit as unknown as { partner: unknown }).partner = null;
    w.tick += 6000; expect(ask()).toEqual([said]);
  });
  it('knows neither those that are not there nor those nobody lives in, and nobody else says anything', () => {
    const o = next(q), bare = new Terrain(SEED);
    bare.without = new Set([o.key]);
    expect(desk(q, bare).ask()[0]).toContain(`: ${called(t, next(q, alive.filter((v) => v !== o)))} lies`);
    const lost = all.filter((v) => plan(v).lost).map((v) => ({ v, from: next(v) })).find(({ v, from }) => next(from, all) === v && Math.abs(Math.floor(from.x / VILLAGES) - Math.floor(v.x / VILLAGES)) < 2 && Math.abs(Math.floor(from.z / VILLAGES) - Math.floor(v.z / VILLAGES)) < 2)!;
    expect(desk(lost.from).ask().join()).not.toContain(called(t, lost.v));
    for (const job of ['farmer', 'smith'] as const) { const { m, ask } = desk(q); m.coat = JOBS.indexOf(job); expect(ask()).toEqual([]); }
    const idle = desk(q);
    mind(idle.m).enroll(); // might become one, but has not learned it yet
    expect([mind(idle.m).jobless, idle.ask()]).toEqual([true, []]);
  });
});

describe('where people start', () => {
  /** Somebody who starts in another world: the villages close by, how far away the closest is, and whether one of them can be seen. */
  const start = (s: number) => {
    const o = new Terrain(s * 7919), v = vista(o), c = newColumn(), eye = o.sample(v.x, v.z, c).h + 1.6, l = ruinsIn(o, v.x - 220, v.z - 220, v.x + 220, v.z + 220, 'village');
    const seen = l.some((q) => {
      const dx = q.x - v.x, dz = q.z - v.z, d = Math.hypot(dx, dz), a = Math.atan2(-dx, -dz) - v.yaw;
      let hill = -Infinity;
      for (let k = 8; k < d - 20; k += 12) { o.sample(v.x + (dx / d) * k, v.z + (dz / d) * k, c); hill = Math.max(hill, (c.h - eye) / k); }
      return !plan(q).lost && (q.y + 6 - eye) / d > hill && Math.cos(a) > 0.8;
    });
    return { o, v, l, seen, gap: Math.min(Infinity, ...l.map((q) => Math.max(q.x0 - v.x, v.x - q.x1, q.z0 - v.z, v.z - q.z1))) };
  };
  it('there is often a village in sight, and nobody starts anywhere near the houses', () => {
    const all = Array.from({ length: 12 }, (_, s) => start(s + 1));
    expect(all.filter((a) => a.l.length).length).toBeGreaterThan(7);
    expect(all.filter((a) => a.seen).length).toBeGreaterThan(4);
    for (const { gap } of [...all, start(14)]) expect(gap).toBeGreaterThanOrEqual(23); // the place is rounded; in worlds 2, 5 and 14 the finest one is right beside the houses
  });
  it('one behind a hill does not count as much as one in sight', () => {
    for (const s of [6, 9]) expect([s, start(s).seen]).toEqual([s, true]);
  });
  it('and one where nobody lives any more does not count at all', () => {
    const { o, v, l } = start(1), was = l.map((q) => plan(q).lost);
    expect(was).toContain(false);
    try { for (const q of l) plan(q).lost = true; const n = vista(o); expect(Math.hypot(n.x - v.x, n.z - v.z)).toBeGreaterThan(100); } finally { l.forEach((q, i) => { plan(q).lost = was[i]!; }); }
  });
});

describe('a village at night, seen from far away', () => {
  /** How many windows and lamps shine there, and how much light lies on its walls and streets, in all the tiles it reaches into. */
  const shine = (q: Ruin, size: number) => {
    const span = size * LOD_CELLS, n = { windows: 0, lamps: 0, warm: 0 };
    for (let z = Math.floor(q.z0 / span) * span; z <= q.z1; z += span) for (let x = Math.floor(q.x0 / span) * span; x <= q.x1; x += span) {
      const { solid: m } = meshLod(t, x, z, size);
      for (let i = 0; i < m.quads; i++) {
        const w = m.pos[i * 16 + 3]!, glow = (w >> 10) & 63, wx = x + (m.pos[i * 16]! * size) / 128 - span, wz = z + (m.pos[i * 16 + 2]! * size) / 128 - span;
        if (wx < q.x0 || wx > q.x1 || wz < q.z0 || wz > q.z1) continue;
        if ((w & 1023) !== 1023 && glow === 34) n.windows++; else if ((w & 1023) !== 1023 && glow === 3) n.lamps++;
        if (m.extra[i * 16]! > 60) n.warm++;
      }
    }
    return n;
  };
  it('has light in its windows, on its lamps and in its streets, except when nobody has lived there for ages', () => {
    const q = of('plains')[0]!, dead = all.find((o) => plan(o).lost)!;
    for (const size of [2, 4]) {
      const { windows, lamps, warm } = shine(q, size);
      expect([size, windows > 20, lamps >= plan(q).lamps.length, warm > 100]).toEqual([size, true, true, true]);
      expect([size, shine(dead, size)]).toEqual([size, { windows: 0, lamps: 0, warm: 0 }]);
    }
    expect(shine(q, 8).lamps).toBeGreaterThan(plan(q).lamps.length);
  });
  /** The tiles of a size a village reaches into, by where they begin. */
  const tiles = (q: Ruin, size: number) => { const span = size * LOD_CELLS, l: [number, number][] = []; for (let z = Math.floor(q.z0 / span) * span; z <= q.z1; z += span) for (let x = Math.floor(q.x0 / span) * span; x <= q.x1; x += span) l.push([x, z]); return l; };
  /** Every corner of whatever is drawn there: the number of its face, where it is, what it glows with, its picture and which way it looks. */
  const corners = function* (T: Terrain, x: number, z: number, size: number) {
    const { solid: m } = meshLod(T, x, z, size), span = size * LOD_CELLS;
    for (let i = 0; i < m.quads * 4; i++) yield { face: i >> 2, x: x + (m.pos[i * 4]! * size) / 128 - span, y: (m.pos[i * 4 + 1]! * size) / 128, z: z + (m.pos[i * 4 + 2]! * size) / 128 - span, glow: (m.pos[i * 4 + 3]! >> 10) & 63, plain: (m.pos[i * 4 + 3]! & 1023) === 1023, layer: m.face[i]! & 1023, warm: m.extra[i * 4]! };
  };
  it('has no lamp that disappears in the wall it hangs on', () => {
    let n = 0;
    for (const q of [of('plains')[0]!, of('taiga')[0]!]) {
      const { lights, hulls } = skyline(q), out: [number, number][] = [];
      for (const [x, z] of tiles(q, 8)) for (const c of corners(t, x, z, 8)) if (!c.plain && c.glow === 3) out.push([c.x, c.z]);
      for (const l of lights) { n++; expect([q.key, l.x, l.z, out.some(([x, z]) => Math.max(Math.abs(x - l.x), Math.abs(z - l.z)) < 1 && !hulls.some((h) => l.y > h.y0 && l.y < h.y1 && x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1))]).toEqual([q.key, l.x, l.z, true]); }
    }
    expect(n).toBeGreaterThan(60);
  });
  it('is as bright beside another village as on its own', () => {
    const size = 16, near = (q: Ruin, o: Ruin) => tiles(q, size).some(([x, z]) => tiles(o, size).some(([a, b]) => a === x && b === z));
    const pairs = alive.flatMap((q) => alive.filter((o) => q !== o && near(q, o)).map((o) => [q, o] as const));
    expect(pairs.length).toBeGreaterThan(4);
    for (const [q, o] of pairs.slice(0, 6)) {
      const alone = new Terrain(SEED), lit = (T: Terrain) => { let n = 0; for (const [x, z] of tiles(q, size)) for (const c of corners(T, x, z, size)) if (c.x >= q.x0 && c.x <= q.x1 && c.z >= q.z0 && c.z <= q.z1 && c.warm > 0) n++; return n; };
      alone.refuse([o.key]);
      expect([q.key, lit(t)]).toEqual([q.key, lit(alone)]);
    }
  });
  it('stands on sand in the desert, not on earth', () => {
    const earth = mat('dirt');
    const dunes = of('desert').filter((q) => [[q.x0, q.z0], [q.x1, q.z0], [q.x0, q.z1], [q.x1, q.z1], [q.x, q.z]].every(([x, z]) => BIOME_NAMES[t.sample(x!, z!, newColumn()).biome] === 'Dunes'));
    expect(dunes.length).toBeGreaterThan(0);
    for (const q of dunes.slice(0, 4)) {
      let n = 0;
      for (const [x, z] of tiles(q, 2)) { const l = [...corners(t, x, z, 2)]; for (let i = 0; i < l.length; i += 4) { const f = l.slice(i, i + 4), ys = f.map((c) => c.y); if (f[0]!.layer === earth && Math.max(...ys) - Math.min(...ys) > 0.5 && f.every((c) => c.x >= q.x0 && c.x <= q.x1 && c.z >= q.z0 && c.z <= q.z1)) n++; } }
      expect([q.key, n]).toEqual([q.key, 0]);
    }
  });
  it('is made of boxes without gaps between them from very far away, and whatever stands on posts is not a block of grass', () => {
    const grass = B.FACE_TEX[B.TURF * 6 + 2]!, bark = new Set([...B.TREE_TRUNKS].map((k) => B.FACE_TEX[k * 6]!)), within = (h: Hull, p: { x0: number; z0: number; x1: number; z1: number }) => h.x0 >= p.x0 && h.x1 <= p.x1 && h.z0 >= p.z0 && h.z1 <= p.z1;
    let high = 0, stalls = 0;
    for (const q of [...alive.slice(0, 30), ...hamlets]) {
      const l = skyline(q).hulls;
      l.forEach((h, i) => {
        expect([q.key, h.wall === grass, h.y1 > h.y0]).toEqual([q.key, false, true]);
        const under = l[i - 1];
        if (under && within(h, under)) { high++; expect([q.key, h.y0]).toEqual([q.key, under.y1]); }
      });
      if (!early(plan(q))) for (const p of plan(q).plots) if (p.kind === 'stall' || p.kind === 'square') {
        const [w, d] = extent(p), on = l.filter((h) => within(h, { x0: p.x, z0: p.z, x1: p.x + w, z1: p.z + d }));
        expect([q.key, p.kind, on.some((h) => h.y0 < p.y + 2 || bark.has(h.wall))]).toEqual([q.key, p.kind, false]);
        if (p.kind === 'stall') { stalls++; expect([q.key, on.length, on[0]!.tint > 0]).toEqual([q.key, 1, true]); }
      }
    }
    expect([high > 60, stalls > 30]).toEqual([true, true]);
  });
  it('has a light in the distance wherever there is a lamp, and none where there is not', () => {
    const q = of('desert')[0]!, { lights, posts } = skyline(q);
    expect(posts.length).toBe(plan(q).lamps.length);
    for (const { x, y, z } of lights) expect([B.LANTERN, B.TORCH]).toContain(land.get(Math.floor(x), Math.floor(y), Math.floor(z)) & 255);
  });
});

// ------------------------------------------------------------------ what could go wrong in them

describe('nobody comes to harm in a village', () => {
  const some = alive.slice(0, 40);
  /** Every place of these kinds, and all cells in it from the ground upwards. */
  const each = function* (...kinds: Plot['kind'][]): Iterable<{ q: Ruin; p: Plot; cells: [number, number, number, number][] }> {
    for (const q of some) for (const p of plan(q).plots) if (kinds.includes(p.kind)) {
      const [w, d] = extent(p), cells: [number, number, number, number][] = [];
      for (let y = p.y - 1; y < p.y + 9; y++) for (let z = p.z; z < p.z + d; z++) for (let x = p.x; x < p.x + w; x++) cells.push([x, y, z, land.get(x, y, z)]);
      yield { q, p, cells };
    }
  };
  it('whoever falls into the well climbs out again', () => {
    const wells = some.filter((q) => { const p = plan(q).plots[0]!; return (land.get(p.x + 7, p.y - 3, p.z + 7) & 255) === B.WATER; });
    expect(wells.length).toBeGreaterThan(5);
    for (const q of wells) { const p = plan(q).plots[0]!; expect([q.key, land.get(p.x + 7, p.y, p.z + 7) & 255, B.SOLID[land.get(p.x + 5, p.y, p.z + 7) & 255]]).toEqual([q.key, B.WATER, 1]); }
    const q = wells[0]!, p = plan(q).plots[0]!, { w, folk } = town(q), l = folk().slice(0, 6);
    l.forEach((m, k) => m.body.put(p.x + 6.5 + (k % 3), p.y - 0.6, p.z + 6.5 + ((k / 3) | 0)));
    w.live(2);
    expect(l.filter((m) => m.body.wet > 0.3).length).toBe(6);
    const dry = new Set<Mob>();
    for (let n = 0; n < 4000 && dry.size < 6; n++) { w.live(1); for (const m of l) if (m.body.wet < 0.1 && m.body.onGround) dry.add(m); }
    expect(dry.size).toBe(6);
  });
  it('nor into the magma of the forge', () => {
    let n = 0;
    for (const { q, cells } of each('smithy')) for (const [x, y, z, v] of cells) if ((v & 255) === B.MAGMA) { n++; expect([q.key, B.OPAQUE[land.get(x, y + 1, z) & 255]]).toEqual([q.key, 1]); }
    expect(n).toBeGreaterThan(10);
  });
  it('and animals stay behind their fence: there is nothing beside it to climb, and none that jump over it', () => {
    let n = 0;
    for (const { q, p } of each('pen', 'stable', 'weaver', 'butcher')) {
      const [w, d] = extent(p), l = findings(t, q).marks.filter((m) => m.what === 'beast' && m.x >= p.x && m.z >= p.z && m.x < p.x + w && m.z < p.z + d);
      expect(l.length).toBeGreaterThan(1);
      if (p.kind === 'stable' && !['desert', 'savanna'].includes(plan(q).style)) for (let u = 1; u < p.w - 1; u++) { const [x, z] = spot(p, u, 5); expect([q.key, u, land.get(x, p.y + 3, z) & 255]).not.toEqual([q.key, u, 0]); } // clearing the yard leaves the eaves of the roof alone
      const next = l.map((m) => [m.x, m.z] as const), seen = new Set<string>(), fence = (x: number, z: number) => B.FENCES.has(land.get(x, p.y, z) & 255) || B.GATES.has(land.get(x, p.y, z) & 255);
      while (next.length) {
        const [x, z] = next.pop()!, k = `${x},${z}`;
        if (seen.has(k)) continue;
        seen.add(k); n++;
        expect([p.kind, x >= p.x && z >= p.z && x < p.x + w && z < p.z + d]).toEqual([p.kind, true]); // there is no gap in it
        for (const [dx, dz] of SIDES) {
          const X = x + dx, Z = z + dz;
          if (!B.SOLID[land.get(X, p.y, Z) & 255]) next.push([X, Z]);
          else if (!fence(X, Z) && !B.SOLID[land.get(X, p.y + 1, Z) & 255]) expect([q.key, p.kind, B.BLOCKS[land.get(X, p.y, Z) & 255]!.key, SIDES.some(([a, b]) => fence(X + a, Z + b) && !B.SOLID[land.get(X + a, p.y + 1, Z + b) & 255])]).toEqual([q.key, p.kind, expect.any(String), false]);
        }
      }
    }
    expect(n).toBeGreaterThan(2000);
    for (const q of some.slice(0, 12)) expect(town(q).w.mobs.list.filter((m) => m.kind === 'goat')).toEqual([]);
  });
  it('and nothing grows in it but what somebody has planted, down to the ground', () => {
    const site = { ok: false } as TreeSite, c = newColumn();
    let n = 0, m = 0;
    for (const q of alive) for (let i = Math.floor(q.x0 / TREE_CELL); i <= q.x1 / TREE_CELL; i++) for (let j = Math.floor(q.z0 / TREE_CELL); j <= q.z1 / TREE_CELL; j++) if (t.sample(i * TREE_CELL + 2.5, j * TREE_CELL + 2.5, c).bare < 0.5) { n++; expect([q.key, i, j, treeSite(t, i, j, site).ok]).toEqual([q.key, i, j, false]); }
    expect(n).toBeGreaterThan(10000);
    for (const { q, cells } of each('grove', 'square')) for (const [x, y, z, v] of cells) if (B.TREE_TRUNKS.has(v & 255)) { m++; const under = land.get(x, y - 1, z) & 255; expect([q.key, x, y, z, !under || !!B.SOLID[under]]).toEqual([q.key, x, y, z, true]); }
    expect(m).toBeGreaterThan(50);
  });
});

// ------------------------------------------------------------------ those somebody knows already

describe('a village somebody has seen before villages looked like this', () => {
  const was = { ways: [] as [number, number][], without: [] as string[], towns: true as const, pyramids: true as const, mines: true as const, villages: true as const, crops: true as const }, chunk = (x: number, z: number) => chunkKey(x >> 5, z >> 5);
  const world = () => { const terrain = new Terrain(SEED), w = new Workshop(10, B.STONE, land), edits = new Map<number, Map<number, number>>(); Object.assign(w.world, { terrain, seed: SEED, edits }); return { terrain, w, edits, gates: w.sim.gates }; };
  /** Which kind stands in the square of the map around a place. */
  const there = (terrain: Terrain, i: number, j: number) => { const q = villageIn(terrain, i, j); return q && !terrain.without.has(q.key) ? (early(plan(q)) ? 'old' : 'new') : 'none'; };
  const cells = Array.from({ length: 81 }, (_, k) => [(k % 9) - 4, Math.floor(k / 9) - 4] as const), both = cells.filter(([i, j]) => hamletIn(t, i, j) && villageIn(t, i, j)), [i, j] = both[0]!, [a, b] = both[5]!, old = hamletIn(t, i, j)!;
  it('stays as it is, with everybody in it, and only those look different where nobody has been', () => {
    const { terrain, gates } = world();
    gates.restore({ ...was }, [chunk(old.x, old.z)]);
    expect([there(terrain, i, j), there(terrain, a, b)]).toEqual(['old', 'new']);
    const q = villageIn(terrain, i, j)!;
    expect([q.key, q.x, q.y, q.z, plan(q)]).toEqual([old.key, old.x, old.y, old.z, plan(old)]);
    expect(findings(terrain, q).marks).toEqual(findings(known, old).marks); // everybody is remembered by the number of a mark
    // and it is settled once and for all
    const saved = JSON.parse(JSON.stringify(gates.save())), again = world(), c = hamletIn(t, a, b)!;
    expect(saved.dressed).toBe(true);
    again.gates.restore(saved, [chunk(old.x, old.z), chunk(c.x, c.z)]);
    expect([there(again.terrain, i, j), there(again.terrain, a, b)]).toEqual(['old', 'new']);
  });
  it('is not put on land somebody knows either, nor on what they have built there', () => {
    const now = villageIn(t, i, j)!, empty = cells.find(([k, l]) => !hamletIn(t, k, l) && villageIn(t, k, l))!, [k, l] = empty, field = villageIn(t, k, l)!;
    const seen = world(), built = world();
    seen.gates.restore({ ...was }, [chunk(now.x0 + 2, now.z0 + 2), chunk(field.x, field.z)]);
    built.edits.set(chunk(now.x, now.z), new Map([[cidx(now.x & 31, now.y, now.z & 31), B.CRATE]]));
    built.gates.restore({ ...was });
    expect([there(seen.terrain, i, j), there(seen.terrain, k, l), there(built.terrain, i, j), there(built.terrain, k, l)]).toEqual(['old', 'none', 'old', 'new']);
  });
  it('is not brought back where the world has to do without it', () => {
    const { terrain, gates } = world();
    gates.restore({ ...was, without: [old.key] }, [chunk(old.x, old.z)]);
    expect(there(terrain, i, j)).toBe('none');
    expect(ruinsIn(terrain, old.x0, old.z0, old.x1, old.z1, 'village').filter((q) => q.key === old.key)).toEqual([]);
  });
  it('is the same down to the last block as on the first day', () => {
    const hash = createHash('sha256'), write = (...n: number[]) => { hash.update(`${n.join()};`); };
    for (const q of hamlets) {
      const blocks = new Map<string, number>();
      buildVillage(known, q, { put: (x, y, z, v) => { blocks.set(`${x},${y},${z}`, v); write(x, y, z, v); }, get: (x, y, z) => blocks.get(`${x},${y},${z}`) ?? 0, chest: (x, y, z, f, hoard) => { write(x, y, z, f); hash.update(hoard); }, mark: (what, x, y, z, f = 0) => { write(x, y, z, f); hash.update(what); }, near: () => true });
    }
    expect([hamlets.length, hash.digest('hex').slice(0, 16)]).toEqual([118, 'f8689484964a9633']);
  });
});

it('chimneys smoke while they stand, the closest ones first, and none of a village nobody lives in', () => {
  const smoke = (q: Ruin, change: (l: readonly (readonly [number, number, number])[], gone: Set<string>, lid: Set<string>) => void = () => {}, away = 0) => {
    const gone = new Set<string>(), lid = new Set<string>(), at = new Set<string>(), more: ((f: never, puff: boolean) => void)[] = [];
    change(flues(q), gone, lid);
    const world = { terrain: t, get: (x: number, y: number, z: number) => (gone.has(`${x},${y},${z}`) ? 0 : lid.has(`${x},${y - 1},${z}`) ? B.STONE : land.get(x, y, z)) };
    new Chimneys(world as never, { more, plume: (x: number, y: number, z: number) => { at.add(`${x - 0.5},${Math.round(y - 1.05)},${z - 0.5}`); } } as never);
    for (const puff of [true, false]) more[0]!({ now: 5, eye: { x: q.x + away, y: q.y + 2, z: q.z } } as never, puff);
    return at;
  };
  const q = of('plains')[0]!, l = flues(q);
  expect([...smoke(q)].sort()).toEqual(l.map((c) => c.join()).sort());
  const less = smoke(q, (c, gone, lid) => { gone.add(c[0]!.join()); lid.add(c[1]!.join()); });
  expect([less.size, less.has(l[0]!.join()), less.has(l[1]!.join())]).toEqual([l.length - 2, false, false]);
  expect([smoke(q, undefined, 400).size, smoke(all.find((o) => plan(o).lost)!).size]).toEqual([0, 0]);
});

// ------------------------------------------------------------------ who lives there

describe('the people of a village', () => {
  it('have one bed and at most one block to work at each, and trades that go with those', () => {
    for (const style of ['plains', 'desert'] as const) {
      const q = of(style)[0]!, { w, folk, live, v } = town(q), l = folk();
      expect(l.length).toBe(bedsOf(v));
      expect(l.every((m) => mind(m).jobless && !mind(m).wares.length)).toBe(true);
      live(120);
      const at = l.map((m) => mind(m).post).filter((k) => k !== null), grown = l.filter((m) => !m.grow), { jobs, beds, bells } = w.sim.posts;
      expect(new Set(at).size).toBe(at.length);
      expect(at.length).toBe(Math.min(grown.length, jobs.size)); // children do not work
      expect(l.every((m) => !m.grow || mind(m).jobless)).toBe(true);
      for (const m of l) { const { post, jobless } = mind(m); expect([jobless, post === null ? -1 : jobs.get(post)]).toEqual([post === null, tradeOf(m)]); if (!jobless) expect(mind(m).wares.length).toBeGreaterThan(1); }
      expect([bells.size, beds.size >= l.length]).toEqual([1, true]); // a homestead may be close by
      expect(w.mobs.list.filter((m) => m.kind === 'iron_golem').length).toBe(1);
      expect(w.mobs.list.filter((m) => m.kind === 'cat').length).toBeGreaterThan(1);
      const n = w.mobs.list.length;
      for (let cx = q.x0 >> 5; cx <= q.x1 >> 5; cx++) for (let cz = q.z0 >> 5; cz <= q.z1 >> 5; cz++) w.mobs.comers.lodge(land.chunk(cx, cz));
      expect(w.mobs.list.length).toBe(n); // they do not come twice
    }
  });
  it('work, meet at the bell in the afternoon and sleep in their beds at night, and no block changes but the doors and the grass their sheep eat', () => {
    const q = of('taiga')[0]!, { w, folk, live, v } = town(q), touched: string[] = [], set = w.world.set.bind(w.world), turn = w.mobs.tick.bind(w.mobs);
    let theirs = false;
    w.mobs.tick = () => { theirs = true; turn(); theirs = false; };
    (w.world as unknown as { set: unknown }).set = (x: number, y: number, z: number, val: number) => { if (theirs && !B.DOORS.has(val & 255) && !B.GATES.has(val & 255) && !(val === B.DIRT && w.get(x, y, z) === B.TURF && w.mobs.list.some((m) => m.near({ x: x + 0.5, y: y + 1, z: z + 0.5 }) < 2 && m.kind !== 'settler'))) touched.push(`${B.keyOf(w.get(x, y, z))} to ${B.keyOf(val)}`); return set(x, y, z, val); };
    live(2000);
    w.clock = 9000;
    live(1100);
    const grown = folk().filter((m) => !m.grow), near = grown.filter((m) => Math.hypot(m.body.x - v.bell[0], m.body.z - v.bell[2]) < 12).length; // the children play
    expect(near).toBeGreaterThan(grown.length * 0.7);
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
    expect([[...posts.beds].filter((k) => unX(k) >= q.x0 && unX(k) <= q.x1 && unZ(k) >= q.z0 && unZ(k) <= q.z1).length, posts.jobs.size, posts.bells.size]).toEqual([bedsOf(plan(q)), 0, 0]);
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

describe('the guard of a village', () => {
  /** Where it has stood for a while, how far apart those places are, and what it stood on. */
  const watched = (w: Workshop, m: Mob, n: number) => {
    const stops: [number, number, number][] = [];
    let { x, z } = m.body, since = 0;
    w.live(n, (i) => { const b = m.body; if (Math.hypot(b.x - x, b.z - z) > 3) { x = b.x; z = b.z; since = i; } if (i - since === 100) stops.push([Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z)]); });
    return stops;
  };
  const wide = (l: [number, number, number][]) => Math.max(0, ...l.flatMap((a) => l.map((b) => Math.hypot(a[0] - b[0], a[2] - b[2]))));
  it('goes from house to house, and stands in the open there, not in anybody\'s way or crops, and changes nothing', () => {
    let crops = 0;
    for (const style of ['plains', 'taiga', 'desert'] as const) {
      const q = of(style)[3]!, { w, v } = town(q), m = w.mobs.list.find((m) => m.kind === 'iron_golem')!, touched: string[] = [], set = w.world.set.bind(w.world), turn = w.mobs.tick.bind(w.mobs), [bx, , bz] = v.bell;
      let its = false;
      w.mobs.list = [m]; // everybody else only makes this take longer
      w.mobs.tick = () => { its = true; turn(); its = false; };
      (w.world as unknown as { set: unknown }).set = (x: number, y: number, z: number, val: number) => { if (its) touched.push(`${B.keyOf(w.get(x, y, z))} to ${B.keyOf(val)}`); return set(x, y, z, val); };
      const l = watched(w, m, 7000);
      expect([style, l.length > 3, wide(l) > 25, m.dead]).toEqual([style, true, true, false]);
      for (const [x, y, z] of l) {
        const sky = SIDES.some(([dx, dz]) => w.world.topSolid(x + dx, z + dz, false) < y + 1); // it may stand under the eaves of a house, but not in there
        expect([style, x, y, z, Math.hypot(x - bx, z - bz) < 62, sky]).toEqual([style, x, y, z, true, true]);
        expect([pos(...v.bell), ...w.sim.posts.around(pos(...v.bell))].some((k) => Math.hypot(unX(k) - x, unZ(k) - z) < 18)).toBe(true);
        if (w.id(x, y - 1, z) === B.TILLED) crops++;
      }
      expect(touched).toEqual([]);
    }
    expect(crops).toBeLessThan(3); // it never goes there, but now and then it strolls a few steps while it waits
  }, 60000);
  /** A meadow with two beds far apart, a bell if there is to be one, and a golem at one of the ends. */
  const field = (bell: boolean, made = false) => {
    const g = still(new Workshop(Y - 1, B.TURF)), p = g.person(0.5, Y + 20, 0.5);
    p.creative = true; g.clock = 3000;
    for (const x of [-30, 30]) { g.world.set(x, Y, 0, B.voxel(B.BED, 0)); g.world.set(x, Y, 1, B.voxel(B.BED, 4)); }
    if (bell) station(g, 0, 0, 'bell');
    const m = g.mobs.add('iron_golem', -24.5, Y, 4.5);
    (m.wit as unknown as { made: boolean }).made = made;
    return { g, m };
  };
  it('stays where it is as long as there is no bell, and so does one somebody has built until people live there', () => {
    const plain = field(false), own = field(true, true), lived = field(true, true), natural = field(true);
    expect(wide(watched(plain.g, plain.m, 5000))).toBeLessThan(45);
    expect(own.m.body.x < 0 && wide(watched(own.g, own.m, 5000)) < 45).toBe(true);
    const s = lived.g.mobs.add('settler', 0.5, Y, 3.5);
    mind(s).home = [0, Y, 3];
    for (const { g, m } of [lived, natural]) { let far = -99; g.live(6000, () => { far = Math.max(far, m.body.x); }); expect(far).toBeGreaterThan(18); }
  }, 30000);
  it('sees after somebody else when there is no way to a house, and does not look for one all the time', () => {
    const { g, m } = field(true);
    for (let x = 18; x <= 42; x++) for (let z = -12; z <= 13; z++) if (x === 18 || x === 42 || z === -12 || z === 13) for (let y = 0; y < 3; y++) g.put(x, Y + y, z, B.STONE); // a wall around one of them
    const { go } = m;
    let tried = 0, home = 0, out = 0, inside = 0, most = 0;
    m.go = (...a) => { tried++; most = Math.max(most, a[3] ?? 500); go.apply(m, a); };
    g.live(9000, () => { const { x, z } = m.body; if (x > 19 && x < 42 && z > -11 && z < 13) inside++; if (x > 10) out++; else if (x < -18 && out) home++; });
    expect([out > 0, home > 0, inside]).toEqual([true, true, 0]);
    expect(tried).toBeLessThan(400);
    expect(most).toBeLessThanOrEqual(260); // no more of the land in one go than when it strolls about: a body as wide as this one takes its time over each step
  }, 30000);
  it('stands beside a house, not on its roof, nor in front of the door or among the crops', () => {
    const { g, m } = meadow(), at = pos(0, Y, 0);
    g.world.set(0, Y, 0, B.voxel(B.BED, 0)); g.world.set(0, Y, 1, B.voxel(B.BED, 4));
    station(g, 40, 0, 'bell');
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) g.put(x, Y + 3, z, B.STONE);
    g.put(0, Y, 4, B.DOOR); g.put(0, Y + 1, 4, B.DOOR, 1);
    Object.assign(g.world, { topSolid: (x: number, z: number) => { let y = Y + 5; while (!B.SOLID[g.id(x, y, z)]) y--; return y; } }); // the meadow itself knows nothing of roofs
    for (let x = -11; x <= 11; x++) for (let z = -11; z <= 1; z++) if (Math.abs(x) > 3 || z < -3) { g.put(x, Y - 1, z, B.TILLED); g.put(x, Y, z, B.WHEAT); }
    const guard = g.mobs.add('iron_golem', 12.5, Y, 12.5).wit as unknown as { beside(bell: number): [number, number, number] | null };
    expect([m.dead, g.sim.posts.around(pos(40, Y, 0))]).toEqual([false, [at]]);
    for (let i = 0; i < 60; i++) {
      const [x, y, z] = guard.beside(pos(40, Y, 0))!;
      expect([x, y, z, Math.abs(x) < 3 && Math.abs(z - 4) < 3, z < 3]).toEqual([x, Y, z, false, false]);
    }
  });
  it('minds only a bell close by when it lives on a homestead', () => {
    let s: ReturnType<typeof homesteadAt> = null;
    for (let i = 0; !s; i++) s = homesteadAt(t, i, 0);
    const at = [Math.floor(s.x + s.w / 2), Y, Math.floor(s.z + s.d / 2)] as const;
    for (const [there, far, minds] of [[true, 35, false], [true, 15, true], [false, 35, true]] as const) {
      const g = still(new Workshop(Y - 1, B.TURF)), x = at[0], z = at[2];
      if (there) Object.assign(g.world, { terrain: t });
      station(g, x + far, z, 'bell');
      const wit = g.mobs.add('iron_golem', x + 0.5, Y, z + 0.5).wit as unknown as { home: readonly number[]; village(): number | null };
      wit.home = at;
      expect([there, far, wit.village() !== null]).toEqual([there, far, minds]);
    }
  });
  it('throws whoever threatens somebody into the air, wherever it is on its way to', () => {
    const { g, m } = field(true);
    g.clock = 18000;
    let z: Mob | null = null;
    g.live(3000, (i) => { if (!z && i > 200 && m.walking) z = g.mobs.add('zombie', m.body.x + 6, Y, m.body.z); });
    expect((z as Mob | null)?.dead).toBe(true);
  }, 30000);
});

describe('a pedlar in a village', () => {
  const square = (bell = true) => { const g = still(new Workshop(63, B.TURF)), p = g.person(0.5, 64, 0.5); g.clock = 500; if (bell) g.world.set(36, 64, 0, B.station('bell', 0)); return { g, p }; };
  const off = (q: Mob) => Math.hypot(q.body.x - 36.5, q.body.z - 0.5);
  it('comes to the bell, not to whoever is there, and stays around it', () => {
    for (let i = 0; i < 4; i++) {
      const { g } = square(), q = g.mobs.raids.pedlar(0, 64, 0)!;
      expect(off(q)).toBeLessThan(21);
      let far = 0;
      g.live(3000, (i) => { if (i > 400) far = Math.max(far, off(q)); });
      expect([far < 18, g.tethers.all(q).length]).toEqual([true, 2]);
    }
    const { g } = square(false), q = g.mobs.raids.pedlar(0, 64, 0)!; // and as ever where there is none
    expect(Math.hypot(q.body.x, q.body.z)).toBeGreaterThan(18);
    expect((q.wit as unknown as { bell: number | null }).bell).toBe(null);
  }, 30000);
  it('goes back there when they have got too far away, also after they have been put away for a while', () => {
    const { g } = square(), q = g.mobs.raids.pedlar(0, 64, 0)!, saved = JSON.parse(JSON.stringify(q.save())) as ReturnType<Mob['save']>;
    g.mobs.list = [];
    const again = g.mobs.wake(saved)!;
    again.body.put(66.5, 64, 20.5);
    g.live(1200);
    expect(off(again)).toBeLessThan(17);
  });
  it('strolls about as well when the bell hangs behind a wall, and does not stand in front of that until they leave', () => {
    const { g } = square();
    for (let x = 26; x <= 46; x++) for (let z = -10; z <= 10; z++) if (x === 26 || x === 46 || Math.abs(z) === 10) for (let y = 64; y < 67; y++) g.put(x, y, z, B.STONE);
    const q = g.mobs.raids.pedlar(0, 64, 0)!, been = new Set<string>();
    q.body.put(8.5, 64, 0.5);
    g.live(4000, (i) => { if (i > 1000) been.add(`${Math.floor(q.body.x / 2)} ${Math.floor(q.body.z / 2)}`); });
    expect(been.size).toBeGreaterThan(8);
  });
  it('forgets about it when it is gone, and gets out of nobody\'s fence to be there', () => {
    const { g } = square(), q = g.mobs.raids.pedlar(0, 64, 0)!;
    g.world.set(36, 64, 0, 0);
    g.live(5);
    expect((q.wit as unknown as { bell: number | null }).bell).toBe(null);
    const pen = square();
    for (let x = 24; x <= 30; x++) for (let z = -3; z <= 3; z++) if (x === 24 || x === 30 || Math.abs(z) === 3) pen.g.put(x, 64, z, B.FENCE);
    for (let i = 0; i < 30; i++) { const m = pen.g.mobs.raids.pedlar(0, 64, 0)!, { x, z } = m.body; expect(x > 25 && x < 30 && Math.abs(z) < 3).toBe(false); pen.g.mobs.list = []; }
  });
});

describe('a bell', () => {
  const ringing = () => { const { g, p, m } = meadow(); station(g, 5, 0, 'bell'); return { g, p, m }; };
  it('sends everybody home and shows who means no good, for a while', () => {
    const { g, m } = ringing(), foe = g.mobs.add('bandit', 30.5, Y, 0.5), far = g.mobs.add('bandit', 70.5, Y, 0.5), goat = g.mobs.add('goat', 6.5, Y, 6.5);
    m.body.put(14.5, Y, 0.5);
    g.sim.posts.ring(5, Y, 0);
    expect(g.heard).toContain('bell');
    expect([foe, far, goat].map((q) => q.has('glowing') > 0)).toEqual([true, false, false]);
    const was = m.near({ x: 0.5, y: Y, z: 0.5 });
    g.live(100, () => { g.things.shots.length = 0; }); // an arrow that hits the bell rings it again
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
  const PLASTERED = B.faceTex(B.PLASTER, 0), q = of('plains').find((o) => skyline(o).hulls.some((h) => h.wall === PLASTERED))!, pyramid = ruinsIn(t, -4000, -4000, 4000, 4000, 'pyramid')[0]!, city = ruinsIn(t, HUB[2] - 2500, -2500, HUB[2] + 2500, 2500, 'spire')[0]!;
  let split = 0;
  for (const size of [2, 4, 8]) {
    const line = skyline(q), a = seen(q, new Set([PLASTERED]), size, [0, 1, 4, 5]);
    const stone = size > 4 ? line.hulls.filter((h) => h.wall === PLASTERED).reduce((n, h) => n + walls([h.x0, h.y0, h.z0, h.x1, h.y1, h.z1]), 0)
      : line.parts.flatMap((o) => skin(o, size === 2).faces).filter((f) => f.d !== 2 && f.d !== 3 && f.layer === PLASTERED).reduce((n, f) => n + (f.y1 - f.y0) * (f.x1 - f.x0 + f.z1 - f.z0), 0);
    expect(stone).toBeGreaterThan(100);
    expect(a.area / stone).toBeCloseTo(1, 1);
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
