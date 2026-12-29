import { describe, expect, it } from 'vitest';
import type { Chunk } from '../src/world/world.ts';
import { chunkKey } from '../src/world/world.ts';
import { WINGS } from '../src/data/gear.ts';
import { craft, smelted } from '../src/game/items.ts';
import { hoardAt } from '../src/game/loot.ts';
import { repainted } from '../src/game/fireworks.ts';
import { stow } from '../src/game/inventory.ts';
import { free } from '../src/game/physics.ts';
import { pos } from '../src/game/places.ts';
import { inscribed, read } from '../src/game/runes.ts';
import * as B from '../src/world/blocks.ts';
import { cageFor } from '../src/world/caged.ts';
import { ID } from '../src/world/furniture.ts';
import { BASTIONS, type Keep } from '../src/world/gen/bastions.ts';
import { cidx } from '../src/world/gen/generate.ts';
import { findings, ruinsIn, type Mark, type Ruin } from '../src/world/gen/ruins.ts';
import type { City } from '../src/world/gen/spires.ts';
import { Biome, Terrain, newColumn } from '../src/world/gen/terrain.ts';
import { Works } from '../src/world/gen/works.ts';
import { END, HUB, NETHER } from '../src/world/realms.ts';
import { Land, Workshop } from './workshop.ts';

const SEED = 7, t = new Terrain(SEED), land = new Land(SEED), get = land.get.bind(land);
const near = (kind: 'bastion' | 'spire', r = 2500): Ruin[] => { const X = HUB[kind === 'spire' ? END : NETHER]; return ruinsIn(t, X - r, -r, X + r, r, kind); };
const bastion = (kind: string) => near('bastion').find((q) => (q.plan as Keep).kind === kind)!;
const parts = (q: Ruin) => (q.plan as City).parts.map((p) => p.part);
const ships = near('spire').filter((q) => parts(q).some((p) => p.kind === 'ship'));
const marked = (q: Ruin, what: Mark) => findings(t, q).marks.filter((m) => m.what === what);
const id = (x: number, y: number, z: number) => get(x, y, z) & 255;

/** Everywhere somebody gets to on foot who starts there: steps and jumps of one block, and drops that hurt nobody. */
function walk(q: Ruin, start: [number, number, number]): Set<string> {
  const feet = (x: number, y: number, z: number) => [0, 0.5].map((h) => y + h).find((h) => free(get, x + 0.5, h, z + 0.5, 0.6, 1.8) && !free(get, x + 0.5, h - 0.1, z + 0.5, 0.6, 1.8));
  const seen = new Map<string, number>(), todo: [number, number, number][] = [];
  const to = (x: number, y: number, z: number, from: number) => { const k = `${x},${y},${z}`, h = seen.has(k) ? undefined : feet(x, y, z); if (h !== undefined && h <= from + 1.2 && h >= from - 3.1) { seen.set(k, h); todo.push([x, y, z]); } };
  to(...start, start[1]);
  for (let at = todo.pop(); at; at = todo.pop()) {
    const [x, y, z] = at, h = seen.get(`${x},${y},${z}`)!;
    if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (let k = 1; k >= -3; k--) to(x + a, y + k, z + b, h);
  }
  return new Set(seen.keys());
}
const beside = (seen: Set<string>, c: { x: number; y: number; z: number }) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => [-1, 0, 1].some((k) => seen.has(`${c.x + a!},${c.y + k},${c.z + b!}`)));
/** A world with real land, and all chunks of a ruin arriving in it. */
function world() { const w = new Workshop(10, B.STONE, land); Object.assign(w.world, { terrain: t, seed: SEED, edits: new Map(), request: () => {} }); return w; }
function settle(w: Workshop, q: Ruin) { for (let cz = q.z0 >> 5; cz <= q.z1 >> 5; cz++) for (let cx = q.x0 >> 5; cx <= q.x1 >> 5; cx++) w.mobs.arrive({ cx, cz } as Chunk); }
const wrong = (q: Ruin) => findings(t, q).chests.filter((c) => id(c.x, c.y, c.z) !== B.CRATE || hoardAt(t, c.x, c.y, c.z) !== c.hoard);

describe('bastions in the Nether', () => {
  it('come in four kinds, far from any fortress, with a chest wherever they say so', () => {
    const all = near('bastion');
    expect(new Set(all.map((q) => (q.plan as Keep).kind))).toEqual(new Set(BASTIONS));
    expect(all.length).toBeGreaterThan(30);
    for (const q of all) expect(ruinsIn(t, q.x0, q.z0, q.x1, q.z1, 'fort').filter((f) => Math.hypot(f.x - q.x, f.z - q.z) < 60)).toEqual([]);
    for (const kind of BASTIONS) { const q = bastion(kind); expect(findings(t, q).chests.length, kind).toBeGreaterThan(2); expect(wrong(q), kind).toEqual([]); }
    expect(findings(t, bastion('hoard')).chests.some((c) => c.hoard === 'treasure')).toBe(true);
  });
  it('can be walked through from their way in to every chest', () => {
    for (const [kind, k, b] of [['bridge', 8, -12], ['stables', 8, -20], ['houses', 0, -15], ['hoard', 22, -20]] as const) {
      const q = bastion(kind), w = new Works(null as never, q.x, q.y, q.z, (q.plan as Keep).f), seen = walk(q, [w.X(0, b), q.y + k, w.Z(0, b)]);
      expect(findings(t, q).chests.filter((c) => !beside(seen, c)).map((c) => [kind, c.x - q.x, c.y - q.y, c.z - q.z])).toEqual([]);
    }
  }, 30_000);
  it('have been lived in all along: everybody moves in once, stays, and is remembered', () => {
    const w = world(), stables = bastion('stables'), hoard = bastion('hoard');
    settle(w, stables); settle(w, hoard);
    const of = (g: Workshop, kind: string) => g.mobs.list.filter((m) => m.kind === kind);
    expect(of(w, 'razorback').length).toBeGreaterThan(3);
    expect(of(w, 'razorback').length).toBe(marked(stables, 'hog').length);
    expect(of(w, 'brock').length).toBeGreaterThan(9);
    expect(of(w, 'brock_guard').length).toBeGreaterThan(3);
    expect(w.mobs.list.every((m) => m.wit!.stays && !B.SOLID[id(Math.floor(m.body.x), Math.floor(m.body.y), Math.floor(m.body.z))])).toBe(true);
    const n = w.mobs.list.length;
    settle(w, hoard);
    expect(w.mobs.list.length).toBe(n);
    for (const m of of(w, 'brock_guard')) m.hurt(999, null, null, 0);
    const later = world();
    later.mobs.restore(JSON.parse(JSON.stringify(w.mobs.save())));
    settle(later, stables); settle(later, hoard);
    expect(of(later, 'brock_guard')).toHaveLength(0);
    expect(of(later, 'brock')).toHaveLength(of(w, 'brock').length);
  });
  it('are empty in a peaceful world, until it is one no longer', () => {
    const w = world(), q = bastion('houses');
    w.peaceful = true;
    settle(w, q);
    expect(w.mobs.list).toHaveLength(0);
    w.peaceful = false;
    settle(w, q);
    expect(w.mobs.list.length).toBeGreaterThan(5);
  });
  it('have magma slimes around the hoard as long as its spawner is there', () => {
    const w = world(), q = bastion('hoard'), [fire] = marked(q, 'slime'), come = () => { let most = 0; w.run(3000, () => { most = Math.max(most, w.mobs.list.filter((m) => m.kind === 'magma_slime').length); }); return most; };
    w.person(fire!.x + 2.5, fire!.y, fire!.z + 0.5);
    expect(w.get(fire!.x, fire!.y, fire!.z)).toBe(cageFor('magma_slime'));
    w.sim.arrive(land.chunk(fire!.x >> 5, fire!.z >> 5));
    expect(come()).toBeGreaterThan(1);
    w.mobs.list.length = 0;
    w.world.set(fire!.x, fire!.y, fire!.z, B.AIR);
    expect(come()).toBe(0);
  });
});

describe('cities in the End', () => {
  it('stand on firm ground far out, and many have a ship', () => {
    const all = near('spire');
    expect(all.length).toBeGreaterThan(50);
    expect(ships.length).toBeGreaterThan(all.length * 0.3);
    for (const q of all) { expect(Math.hypot(q.x - HUB[END], q.z)).toBeGreaterThan(700); expect(q.y1).toBeLessThan(250); expect(parts(q).filter((p) => p.kind === 'ship').length).toBeLessThan(2); }
    for (const q of all.slice(0, 4)) expect(wrong(q)).toEqual([]);
  });
  it('never build one house into another', () => {
    for (const q of near('spire')) { const l = (q.plan as City).parts.filter((p) => p.part.kind === 'house' || p.part.kind === 'ship' || p.part.kind === 'stout').map((p) => p.box); l.forEach((p, i) => { for (const o of l.slice(i + 1)) if (!(p[0] > o[3] || o[0] > p[3] || p[1] > o[4] || o[1] > p[4] || p[2] > o[5] || o[2] > p[5])) expect([q.key, p, o]).toEqual([]); }); }
  });
  it('can be climbed on foot from the door on the ground up to every chest but those of the ship', () => {
    const far = near('spire').filter((q) => parts(q).some((p) => p.kind === 'stout') && parts(q).length > 20 && parts(q).length < 50).slice(0, 3);
    expect(far).toHaveLength(3);
    for (const q of far) {
      const { f } = q.plan as City, w = new Works(null as never, q.x, q.y, q.z, f), seen = walk(q, [w.X(0, -4), q.y + 1, w.Z(0, -4)]), aboard = marked(q, 'wings')[0];
      const { chests } = findings(t, q), lost = chests.filter((c) => !beside(seen, c) && !(aboard && Math.hypot(c.x - aboard.x, c.z - aboard.z) < 6));
      expect(chests.length).toBeGreaterThan(1);
      expect(lost.map((c) => [q.key, c.x - q.x, c.y - q.y, c.z - q.z])).toEqual([]);
    }
  }, 30_000);
  it('are kept by shulkers, who all have room to open', () => {
    const w = world(), q = ships[0]!;
    settle(w, q);
    const l = w.mobs.list;
    expect(l.length).toBe(marked(q, 'limpet').length);
    expect(l.length).toBeGreaterThan(5);
    for (const m of l) { expect(m.kind).toBe('limpet'); const { x, y, z } = m.body; expect([free(get, x, y, z, 0.9, 0.95), free(get, x, y - 0.1, z, 0.9, 0.95)]).toEqual([true, false]); }
  });
  it('have wings and two strong potions aboard their ships, also in a peaceful world, but only once', () => {
    const w = world(), q = ships[0]!, [wings] = marked(q, 'wings'), [brew] = marked(q, 'brew'), at = pos(wings!.x, wings!.y, wings!.z);
    w.peaceful = true;
    settle(w, q);
    expect(id(wings!.x, wings!.y, wings!.z)).toBe(ID.display_frame);
    expect(w.sim.shown.get(at)).toEqual([{ key: WINGS, n: 1 }]);
    expect(w.sim.kiln(brew!.x, brew!.y, brew!.z).slots.filter(Boolean)).toEqual([{ key: 'potion_mend_strong', n: 1 }, { key: 'potion_mend_strong', n: 1 }]);
    expect(w.mobs.list).toHaveLength(0);
    w.sim.shown.delete(at);
    settle(w, q);
    expect(w.sim.shown.has(at)).toBe(false);
  });
});

describe('older worlds', () => {
  it('do without the towns that would come up in the middle of what somebody has built', () => {
    const [mine, theirs] = near('bastion') as [Ruin, Ruin], city = ships[0]!, own = new Terrain(SEED), gates = (towns: boolean) => {
      const w = world();
      Object.assign(w.world, { terrain: own });
      own.refuse([]);
      for (const [q, v] of [[mine, B.OAK_PLANKS], [theirs, B.voxel(B.MUSHROOM, 0)], [city, B.STONE]] as const) w.world.edits.set(chunkKey(q.x >> 5, q.z >> 5), new Map([[cidx(q.x & 31, q.y + 2, q.z & 31), v]]));
      w.sim.gates.restore({ ways: [], without: ['x'], ...(towns ? { towns: true } : {}) });
      return [...own.without].sort();
    };
    expect(gates(false)).toEqual(['x', mine.key, city.key].sort());
    expect(gates(true)).toEqual(['x']);
    expect(world().sim.gates.save().towns).toBe(true);
  });
});

describe('gold', () => {
  it('lies deep in the ground, more of it in the walls of a canyon, and in the Nether', () => {
    const ORE = B.ALIASES.get('gold_ore')!, RED = B.ALIASES.get('nether_gold_ore')!, count = (cx: number, cz: number, v: number) => { const k = land.chunk(cx, cz); let n = 0, high = 0; for (let i = 0; i < 32 * 32 * 256; i++) if (k.at(i) === v) { n++; high = Math.max(high, i & 255); } return { n, high }; };
    let deep = 0;
    for (let c = 0; c < 6; c++) { const { n } = count(c, 3, ORE); deep += n; }
    expect(deep / 6 / 4).toBeGreaterThan(12); // for every sixteen by sixteen, about as much as in the original
    expect(deep / 6 / 4).toBeLessThan(60);
    let red = 0;
    for (let c = 0; c < 4; c++) red += count((HUB[NETHER] >> 5) + c, 2, RED).n;
    expect(red / 4).toBeGreaterThan(30);
    const c = newColumn(), dry = (x: number, z: number) => t.sample(x, z, c).biome === Biome.Canyon;
    let canyon: [number, number] | null = null;
    for (let r = 0; r < 200 && !canyon; r++) for (let a = 0; a < 12 && !canyon; a++) { const x = Math.round(Math.cos(a) * r * 64), z = Math.round(Math.sin(a) * r * 64); if (dry(x, z) && dry(x + 20, z + 20)) canyon = [x >> 5, z >> 5]; }
    expect(canyon).not.toBeNull();
    expect(count(...canyon!, ORE).high).toBeGreaterThan(45);
  }, 30_000);
  it('becomes ingots, nuggets, a block, tools and apples', () => {
    const G = 'gold_ingot', N = 'gold_nugget', _ = null, make = (...l: (string | null)[]) => { const r = craft([...l, ...Array<null>(9 - l.length).fill(null)], 3); return r && [r.out, r.count]; };
    expect(['raw_gold', 'gold_ore', 'nether_gold_ore', 'gold_blade', 'gold_boots'].map(smelted)).toEqual([G, G, G, N, N]);
    expect(make(N, N, N, N, N, N, N, N, N)).toEqual([G, 1]);
    expect(make(G)).toEqual([N, 9]);
    expect(make(G, G, G, G, G, G, G, G, G)).toEqual(['gold_block', 1]);
    expect(make(G, G, G, G, 'apple', G, G, G, G)).toEqual(['aurora_apple', 1]);
    expect(make(G, G, G, _, 'stick', _, _, 'stick', _)).toEqual(['gold_pick', 1]);
    expect(make(G, G, G, G, _, G)).toEqual(['gold_hood', 1]);
  });
});

describe('a shulker box', () => {
  const Y = 11, box = B.ALIASES.get('shulker_box')!, STUFF = [{ key: 'aurorite', n: 5 }, { key: 'gold_blade', n: 1, wear: 3 }];
  it('takes along what is in it, and gives it back where it is put down again, also after a while', () => {
    const w = new Workshop();
    w.world.set(0, Y, 0, box); w.sim.placed(0, Y, 0, box & 255);
    const c = w.sim.crate(0, Y, 0);
    c[3] = { ...STUFF[0]! }; c[9] = { ...STUFF[1]! };
    w.breakBlock(0, Y, 0, { drops: true });
    const [lying] = w.things.drops.map((d) => d.s);
    expect(w.things.drops).toHaveLength(1);
    expect([lying!.key, lying!.n, read(lying!).pack]).toEqual(['shulker_box', 1, expect.any(String)]);
    const later = new Workshop();
    later.sim.restore(JSON.parse(JSON.stringify(w.sim.save())));
    later.world.set(4, Y, 0, box); later.sim.placed(4, Y, 0, box & 255);
    expect(later.sim.unpack(4, Y, 0, read(lying!).pack!)).toBe(true);
    expect([later.sim.crate(4, Y, 0)[3], later.sim.crate(4, Y, 0)[9]]).toEqual(STUFF);
    later.world.set(6, Y, 0, box); later.sim.placed(6, Y, 0, box & 255);
    expect(later.sim.unpack(6, Y, 0, read(lying!).pack!)).toBe(false); // there is only one of everything
  });
  it('is just a box when it is empty, takes a colour with everything in it, and never another box', () => {
    const w = new Workshop();
    w.world.set(0, Y, 0, box); w.sim.placed(0, Y, 0, box & 255);
    w.breakBlock(0, Y, 0, { drops: true });
    expect(w.things.drops.map((d) => d.s)).toEqual([{ key: 'shulker_box', n: 1 }]);
    const full = inscribed({ key: 'shulker_box', n: 1 }, { pack: 'abc123' }), dyed = repainted([full, { key: 'glow_ink', n: 1 }, null, null])!;
    expect([dyed.key, read(dyed).pack]).toEqual(['shulker_box_teal', 'abc123']);
    w.world.set(0, Y, 0, box); w.sim.placed(0, Y, 0, box & 255);
    expect(stow(w.sim.crate(0, Y, 0), full)).toBe(1);
    expect(stow(w.sim.crate(0, Y, 0), { key: 'coal', n: 5 })).toBe(0);
  });
});
