import { describe, expect, it } from 'vitest';
import type { Settler } from '../src/entity/wits/folk.ts';
import { seatAt } from '../src/game/furnish.ts';
import { furnish, isPoor, neglect } from '../src/game/homes.ts';
import { ITEMS } from '../src/game/items.ts';
import { pos } from '../src/game/places.ts';
import * as B from '../src/world/blocks.ts';
import { COVERS, UNDER } from '../src/world/covers.ts';
import { ORDER, PIECE } from '../src/world/furniture.ts';
import { cidx } from '../src/world/gen/generate.ts';
import { homesteadAt, type Homestead } from '../src/world/gen/structures.ts';
import { Terrain } from '../src/world/gen/terrain.ts';
import { chunkKey } from '../src/world/world.ts';
import { FLUFF, Land, Workshop } from './workshop.ts';

const lands = new Land(7), terrain = new Terrain(7), homes: Homestead[] = [], get = (x: number, y: number, z: number) => lands.get(x, y, z);
for (let j = -5; j < 5; j++) for (let i = -5; i < 5; i++) { const s = homesteadAt(terrain, i, j); if (s) homes.push(s); }
const rich = homes.filter((s) => !isPoor(s)), poor = homes.filter(isPoor), here = (s: Homestead) => FLUFF(s.x >> 5, s.z >> 5);
const at = (s: Homestead) => { const g = new Workshop(s.y - 1, B.TURF, lands), p = g.person(s.x + 3, s.y + 40, s.z + 3); (g.world as unknown as { terrain: Terrain }).terrain = terrain; (g.mobs.comers as unknown as { tick: unknown }).tick = () => {}; p.flying = p.creative = true; g.clock = 1000; return g; };
const within = (s: Homestead, x: number, z: number) => x > s.x && x < s.x + s.w - 1 && z > s.z && z < s.z + s.d - 1;
/** The numbers of all pieces in a house. */
const pieces = (g: Workshop, s: Homestead) => { const out: string[] = []; for (let x = s.x; x < s.x + s.w; x++) for (let z = s.z; z < s.z + s.d; z++) for (let y = s.y; y < s.y + 14; y++) { const p = PIECE[g.get(x, y, z) & 255]; if (p) out.push(p.key); } return out; };

describe('the furniture of the homesteads', () => {
  const plans = rich.map((s) => [s, furnish(s, get)] as const);
  it('stands where nothing was, inside the house, and always the same way', () => {
    expect(rich.length).toBeGreaterThan(25);
    for (const [s, p] of plans) {
      expect(p.sets.length).toBeGreaterThan(24);
      for (const [x, y, z, v] of p.sets) expect([within(s, x, z), y >= s.y, get(x, y, z), !!PIECE[v & 255]]).toEqual([true, true, 0, true]);
      expect(new Set(p.sets.map(([x, y, z]) => pos(x, y, z))).size).toBe(p.sets.length);
      expect(furnish(s, get)).toEqual(p);
    }
  });
  it('leaves the way free to the bed, the kiln, the workbench, the crate and the middle of the room, and room to walk about', () => {
    for (const [s, p] of plans) {
      const now = new Map(p.sets.map(([x, y, z, v]) => [pos(x, y, z), v])), on = new Set(p.free.map(([x, , z]) => `${x - s.x},${z - s.z}`)), near = (x: number, z: number) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => on.has(`${x + a!},${z + b!}`));
      expect([near(1, 2), near(s.w - 2, 1), near(s.w - 2, s.d - 4), near(s.w - 2, s.d - 3), on.has(`${s.w >> 1},${s.d >> 1}`), on.has(`${s.w >> 1},${s.d - 2}`), p.free.length > 10]).toEqual([true, true, true, true, true, true, true]);
      for (const [x, y, z] of p.free) for (const dy of [0, 1]) expect(B.SOLID[(now.get(pos(x, y + dy, z)) ?? get(x, y + dy, z)) & 255]).toBe(0);
    }
  });
  it('is not the same in any two of them, and every piece and every covering is in one of them', () => {
    expect(new Set(plans.map(([s, p]) => p.sets.map(([x, y, z, v]) => [x - s.x, y - s.y, z - s.z, v].join()).join(' '))).size).toBe(plans.length);
    const used = new Set(plans.flatMap(([, p]) => p.sets.map(([, , , v]) => PIECE[v & 255]!.key)));
    expect(ORDER.filter((k) => !used.has(k))).toEqual([]);
    expect(new Set(plans.flatMap(([, p]) => p.lays.filter((l) => l[3] !== UNDER).map((l) => COVERS[l[4]]!.kind))).size).toBe(6);
    for (const [, p] of plans) for (const [, , , keys] of p.shows) for (const k of keys) expect(k === null || ITEMS.has(k)).toBe(true);
  });
  it('holds: nothing falls down, and one can sit on every seat', () => {
    for (const [s] of plans.slice(0, 8)) {
      const g = at(s);
      g.mobs.comers.settle(here(s));
      g.live(3);
      const before = pieces(g, s), seats = [];
      g.live(60);
      expect([before.length > 24, pieces(g, s)]).toEqual([true, before]);
      expect(g.things.drops.length).toBe(0);
      for (let x = s.x + 1; x < s.x + s.w - 1; x++) for (let z = s.z + 1; z < s.z + s.d - 1; z++) if (PIECE[g.get(x, s.y, z) & 255]?.seat) seats.push(seatAt(g.get, x, s.y, z));
      expect(seats.every(Boolean)).toBe(true);
    }
  }, 20000);
  it('is not in the way of the people who live there: in the evening they all get in, and one to bed', () => {
    for (const s of rich.slice(0, 5)) {
      const g = at(s), mid = s.x + (s.w >> 1);
      g.mobs.comers.settle(here(s));
      g.live(2);
      const all = g.mobs.list.filter((m) => m.kind === 'settler');
      all.forEach((m, i) => { m.body.put(mid - 1 + i, s.y, s.z + s.d + 3.5); });
      g.clock = 13300;
      g.live(1500, () => { g.clock++; });
      expect([s.x, s.z, all.filter((m) => m.body.x > s.x && m.body.x < s.x + s.w && m.body.z > s.z && m.body.z < s.z + s.d).length, all.filter((m) => (m.wit as Settler).lying).length]).toEqual([s.x, s.z, all.length, 1]);
    }
  }, 20000);
  it('comes when somebody finds the house for the first time, as soon as all of it is there, and nobody ends up inside a cupboard', () => {
    const s = rich[0]!, g = at(s), whole = g.world.loaded;
    g.mobs.comers.settle(here(s));
    (g.world as unknown as { loaded: unknown }).loaded = () => false;
    g.live(3);
    expect(pieces(g, s)).toEqual([]);
    const again = at(s); // somebody closes the world in the meantime
    again.mobs.restore(JSON.parse(JSON.stringify(g.mobs.save())) as ReturnType<typeof g.mobs.save>);
    expect([...again.mobs.comers.homes]).toEqual([chunkKey(s.x >> 5, s.z >> 5)]);
    again.live(3);
    expect(pieces(again, s).length).toBeGreaterThan(24);
    expect(again.mobs.comers.homes.size).toBe(0);
    (g.world as unknown as { loaded: unknown }).loaded = whole;
    g.people[0]!.body.put(s.x + (s.w >> 1) + 0.5, s.y, s.z + 3.5);
    g.live(3);
    expect(pieces(g, s)).toEqual([]); // not in front of somebody's eyes
    g.people[0]!.body.put(s.x + 3, s.y + 40, s.z + 3);
    g.live(3);
    for (const m of g.mobs.list) for (const dy of [0, 1]) expect(B.SOLID[g.get(Math.floor(m.body.x), Math.floor(m.body.y + 0.1) + dy, Math.floor(m.body.z)) & 255]).toBe(0);
  });
  it('stays away from houses that somebody knows already, or has begun to change', () => {
    const s = rich[1]!, known = at(s), changed = at(s);
    known.mobs.comers.settle(here(s), false);
    known.live(3);
    expect(pieces(known, s)).toEqual([]);
    changed.world.edits.set(chunkKey(s.x >> 5, s.z >> 5), new Map([[cidx((s.x + (s.x & 31 ? 0 : 1)) & 31, s.y + 1, s.z & 31), 0]]));
    changed.mobs.comers.settle(here(s));
    changed.live(3);
    expect(pieces(changed, s)).toEqual([]);
  });
});

describe('the poor', () => {
  it('live under thatch, in fewer houses than the others, without furniture, a guard or a lamp at the door', () => {
    expect([poor.length > 2, poor.length < homes.length * 0.3, poor.every((s) => s.style === 2)]).toEqual([true, true, true]);
    for (const s of poor) {
      const g = at(s);
      g.mobs.comers.settle(here(s));
      g.live(5);
      expect([pieces(g, s), g.world.laidAt(s.x, s.y + 1, s.z + 3, 0), g.mobs.list.some((m) => m.kind === 'iron_golem')]).toEqual([[], 0, false]);
      expect([g.id(s.x + 1, s.y, s.z + 2), g.id(s.x + s.w - 2, s.y, s.z + s.d - 3), g.id(s.x + s.w - 2, s.y, s.z + 1)]).toEqual([B.BED, B.CRATE, B.KILN]);
      expect(g.id(s.x + (s.w >> 1) + 2, s.y + 1, s.z + s.d)).toBe(B.AIR);
      const p = neglect(s, get);
      expect([p.sets.some((q) => q[3] === B.PINE_PLANKS), p.sets.some((q) => q[3] === B.MOSSY_RUBBLE), p.lays.length]).toEqual([true, true, 0]);
    }
  });
  it('wear old clothes, their children too, and still do after a night in the save file', () => {
    const s = poor[0]!, g = at(s), t = at(rich[0]!);
    g.mobs.comers.settle(here(s)); t.mobs.comers.settle(here(rich[0]!));
    const [m] = g.mobs.list.filter((q) => q.kind === 'settler');
    expect(g.mobs.list.filter((q) => q.kind === 'settler').every((q) => q.poor && q.guise === q.coat + 16)).toBe(true);
    expect(t.mobs.list.some((q) => q.poor)).toBe(false);
    expect(g.mobs.wake(JSON.parse(JSON.stringify(m!.save())))!.poor).toBe(true);
    const ill = g.mobs.become(m!, 'moonstruck');
    expect([ill.guise % 16, g.mobs.become(ill, 'settler').poor]).toEqual([m!.coat, true]);
  });
});
