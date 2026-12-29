import { describe, expect, it } from 'vitest';
import { SPECIES } from '../src/entity/species.ts';
import { NEAR } from '../src/game/cages.ts';
import { digRate, item } from '../src/game/items.ts';
import { STORES, hoardAt, stocked } from '../src/game/loot.ts';
import { Mover, travel } from '../src/game/physics.ts';
import { pos } from '../src/game/places.ts';
import { Rng } from '../src/core/math.ts';
import * as B from '../src/world/blocks.ts';
import { CAGED, cageFor } from '../src/world/caged.ts';
import { COVER, carved } from '../src/world/gen/caves.ts';
import { cidx, generateChunk } from '../src/world/gen/generate.ts';
import { findings, ruinsIn, type Box, type Ruin } from '../src/world/gen/ruins.ts';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { SEA, Terrain, newColumn } from '../src/world/gen/terrain.ts';
import { itemModel } from '../src/render/models.ts';
import { HUB } from '../src/world/realms.ts';
import { chunkKey, type Chunk } from '../src/world/world.ts';
import { Land, Play, Workshop } from './workshop.ts';

const SEED = 7, t = new Terrain(SEED), land = new Land(SEED), get = land.get.bind(land), id = (x: number, y: number, z: number) => get(x, y, z) & 255;
type Piece = Box & { kind: string; d: number; bays: number; rails: boolean; webbed: boolean };
const pieces = (q: Ruin) => (q.plan as { pieces: Piece[] }).pieces, open = (q: Ruin) => (q.plan as { open: boolean }).open;
const mines = ruinsIn(t, -1400, -1400, 1400, 1400, 'mine'), dungeons = ruinsIn(t, -900, -900, 900, 900, 'dungeon');
const deep = mines.filter((q) => !open(q)), meets = (a: Box, b: Box) => a.x1 >= b.x0 && a.x0 <= b.x1 && a.z1 >= b.z0 && a.z0 <= b.z1 && a.y1 >= b.y0 && a.y0 <= b.y1;
/** A world with real land that has just come up. */
function world(terrain = t) { const w = new Workshop(10, B.STONE, land); Object.assign(w.world, { terrain, seed: SEED, edits: new Map(), request: () => {} }); return w; }
const dark = (block = 0, sky = 0) => () => ({ sky, block, warm: block, cool: 0 });

it('knows where the caves are without the chunks they are in', () => {
  const c = newColumn();
  let n = 0;
  for (const [cx, cz] of [[-40, 11], [3, 90], [17, -52]] as const) {
    const { blocks } = generateChunk(t, cx, cz), all = ruinsIn(t, cx * 32, cz * 32, cx * 32 + 31, cz * 32 + 31).flatMap((q) => q.rooms ?? [q]);
    for (let z = cz * 32; z < cz * 32 + 32; z++) for (let x = cx * 32; x < cx * 32 + 32; x++) {
      t.sample(x + 0.5, z + 0.5, c);
      if (all.some((b) => x >= b.x0 - 1 && x <= b.x1 + 1 && z >= b.z0 - 1 && z <= b.z1 + 1)) continue;
      for (let y = 4; y < c.h - COVER - 3; y++) { const v = blocks[cidx(x & 31, y, z & 31)]! & 255; if ((!v || v === B.MAGMA || v === B.GLOWCRYSTAL || v === B.MUSHROOM) !== carved(t, x, y, z)) throw new Error(`${x} ${y} ${z}`); n++; }
    }
  }
  expect(n).toBeGreaterThan(20000);
});

describe('old mines', () => {
  it('are there once in every 256 blocks, deep below the sea and away from everything else', () => {
    expect(mines.length).toBeGreaterThan(100);
    expect(new Set(mines.map((q) => q.key)).size).toBe(mines.length);
    for (const x of HUB.slice(1)) expect(ruinsIn(t, x - 900, -900, x + 900, 900).filter((q) => q.kind === 'mine' || q.kind === 'dungeon')).toEqual([]);
    for (const q of mines) expect([q.x0 >> 8, q.z0 >> 8, q.x1 >> 8, q.z1 >> 8]).toEqual([q.x >> 8, q.z >> 8, q.x >> 8, q.z >> 8]);
    for (const q of deep) { expect(q.y0).toBeGreaterThan(10); expect(q.y1).toBeLessThanOrEqual(SEA - 10); }
    const c = newColumn();
    for (const q of deep.slice(0, 30)) for (const p of pieces(q)) expect(t.sample((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2, c).h).toBeGreaterThan(p.y1 + 4);
    for (const q of mines) for (const o of ruinsIn(t, q.x0, q.z0, q.x1, q.z1)) if (o.kind !== 'mine') expect(pieces(q).filter((p) => meets(p, o)).map(() => [q.key, o.key])).toEqual([]);
  });
  it('are corridors, crossings and stairs that hang together, and none is dug into another', () => {
    for (const q of deep.slice(0, 40)) {
      const all = pieces(q);
      all.forEach((a, i) => { for (let j = i + 1; j < all.length; j++) if (meets(a, all[j]!)) throw new Error(`${q.key}: ${i} and ${j}`); });
      expect(all.filter((p) => p.kind === 'corridor').length).toBeGreaterThan(all.length * 0.4);
    }
    const all = mines.flatMap(pieces), halls = all.filter((p) => p.kind === 'corridor'), share = (l: Piece[], of = halls) => l.length / of.length;
    expect(all.length / mines.length).toBeGreaterThan(60);
    expect(share(halls.filter((p) => p.rails))).toBeGreaterThan(0.28);
    expect(share(halls.filter((p) => p.rails))).toBeLessThan(0.39);
    const webbed = halls.filter((p) => p.webbed).length / halls.filter((p) => !p.rails).length;
    expect(webbed).toBeGreaterThan(0.03);
    expect(webbed).toBeLessThan(0.06);
    expect(new Set(all.map((p) => p.kind))).toEqual(new Set(['room', 'corridor', 'crossing', 'stairs']));
  });
  it('can be walked along, have a floor everywhere and are held up by timber, across all borders of chunks', () => {
    let timber = 0, rails = 0, webs = 0;
    for (const q of deep.slice(0, 6)) for (const p of pieces(q).filter((p) => p.kind === 'corridor')) {
      for (let x = p.x0; x <= p.x1; x++) for (let z = p.z0; z <= p.z1; z++) {
        expect([x, z, B.SOLID[id(x, p.y0 - 1, z)]]).toEqual([x, z, 1]);
        for (let y = p.y0; y <= p.y1; y++) { const v = id(x, y, z); if (v === B.FENCE || v === B.OAK_PLANKS) timber++; if (v === B.RAIL) rails++; if (v === B.COBWEB) webs++; }
        if (!p.webbed) for (const y of [p.y0, p.y0 + 1]) expect([0, B.FENCE, B.RAIL, B.BARS]).toContain(id(x, y, z)); // the chains that carry a floor go up along its sides
      }
      // the way down the middle is never blocked by anything but webs and the cage of the spiders
      const along = p.x1 - p.x0 > p.z1 - p.z0, n = Math.max(p.x1 - p.x0, p.z1 - p.z0) + 1;
      for (let k = 0; k < n; k++) for (const y of [p.y0, p.y0 + 1]) { const v = get(along ? p.x0 + k : p.x0 + 1, y, along ? p.z0 + 1 : p.z0 + k), solid = B.SOLID[v & 255] === 1 && B.caged(v) < 0; expect([p.x0, p.z0, k, solid]).toEqual([p.x0, p.z0, k, false]); }
    }
    expect(timber).toBeGreaterThan(1000);
    expect(rails).toBeGreaterThan(300);
    expect(webs).toBeGreaterThan(60);
  });
  it('have one cage of cave spiders in every corridor full of webs, and nowhere else', () => {
    let n = 0;
    for (const q of deep.slice(0, 12)) for (const p of pieces(q).filter((p) => p.kind === 'corridor' && (p.webbed || n % 7 === 0))) {
      const cages: number[] = [];
      let webs = 0, cells = 0;
      for (let x = p.x0; x <= p.x1; x++) for (let z = p.z0; z <= p.z1; z++) for (let y = p.y0; y <= p.y0 + 1; y++) { const v = get(x, y, z); cells++; if (B.caged(v) >= 0) cages.push(v); if ((v & 255) === B.COBWEB) webs++; }
      expect(cages).toEqual(p.webbed ? [cageFor('cave_spider')] : []);
      if (p.webbed) { expect(webs / cells).toBeGreaterThan(0.35); n++; }
    }
    expect(n).toBeGreaterThan(5);
  });
  it('have no such cage under the open sky, nor a torch in the floor of another corridor', () => {
    let webbed = 0, cages = 0;
    for (const seed of [1, 3]) {
      const t = new Terrain(seed), land = new Land(seed);
      for (const q of ruinsIn(t, -1500, -1500, 1500, 1500, 'mine').filter(open)) for (const p of pieces(q).filter((p) => p.webbed)) {
        webbed++;
        for (let x = p.x0; x <= p.x1; x++) for (let z = p.z0; z <= p.z1; z++) if (B.caged(land.get(x, p.y0, z)) >= 0) { cages++; let roof = false; for (let y = p.y0 + 1; y < 140; y++) roof ||= B.OPAQUE[land.get(x, y, z) & 255] === 1; expect([seed, x, p.y0, z, roof]).toEqual([seed, x, p.y0, z, true]); }
      }
    }
    expect(webbed).toBeGreaterThan(10);
    expect(cages).toBeGreaterThan(3);
    for (const q of deep.slice(0, 12)) for (const p of pieces(q)) if (p.kind === 'corridor') for (let x = p.x0; x <= p.x1; x++) for (let z = p.z0; z <= p.z1; z++) expect(id(x, p.y0 - 1, z)).not.toBe(B.TORCH);
  });
  it('make way for the houses people live in', () => {
    const t = new Terrain(35), s = homesteadAt(t, 6, -7)!, near = ruinsIn(t, s.x, s.z, s.x + s.w, s.z + s.d, 'mine');
    expect([s.x, s.z]).toEqual([1380, -1421]);
    expect(near.some(open)).toBe(true);
    for (const q of near) expect(pieces(q).filter((p) => meets(p, { x0: s.x - 2, x1: s.x + s.w + 4, z0: s.z - 2, z1: s.z + s.d + 5, y0: s.y - 4, y1: s.y + s.tall + s.w }))).toEqual([]);
  });
  it('have carts full of what the miners left, once and for all', () => {
    const w = world(), q = deep.find((m) => findings(t, m).marks.length > 3)!, carts = findings(t, q).marks;
    const settle = (g: Workshop) => { for (let cz = q.z0 >> 5; cz <= q.z1 >> 5; cz++) for (let cx = q.x0 >> 5; cx <= q.x1 >> 5; cx++) g.mobs.comers.lodge(land.chunk(cx, cz)); };
    settle(w);
    expect(carts.every((m) => m.what === 'cart' && id(m.x, m.y, m.z) === B.RAIL)).toBe(true);
    const here = w.rides.list.filter((r) => meets({ x0: r.m.x, y0: r.m.y, z0: r.m.z, x1: r.m.x, y1: r.m.y, z1: r.m.z }, q));
    expect(here.length).toBeGreaterThanOrEqual(carts.length);
    for (const m of carts) { const r = w.rides.over(m.x, m.y, m.z, true)!; expect(r.kind).toBe('crate_cart'); expect(r.slots!.filter(Boolean).length).toBeGreaterThan(3); }
    const n = w.rides.list.length;
    w.run(100);
    for (const m of carts) expect(w.rides.over(m.x, m.y, m.z, true)).not.toBeNull(); // and there they stand
    settle(w);
    expect(w.rides.list.length).toBe(n);
    const later = world();
    later.mobs.restore(JSON.parse(JSON.stringify(w.mobs.save())));
    settle(later);
    expect(later.rides.list).toHaveLength(0);
  });
  it('have carts that sleep while nobody is around, and are not counted among those people put down', () => {
    const w = world(), q = deep.find((m) => findings(t, m).marks.length > 3)!, all: Chunk[] = [];
    for (let cz = q.z0 >> 5; cz <= q.z1 >> 5; cz++) for (let cx = q.x0 >> 5; cx <= q.x1 >> 5; cx++) all.push(land.chunk(cx, cz));
    for (const c of all) w.mobs.comers.lodge(c);
    const before = w.rides.list.map((r) => [r.kind, r.m.x, r.m.y, r.m.z, r.slots]), n = before.length, m = findings(t, q).marks[0]!;
    expect(n).toBeGreaterThan(3);
    expect(w.rides.launched).toBe(0);
    const own = w.rides.launch('oak_boat', m.x + 0.5, m.y + 1, m.z + 0.5, 1)!, sits = w.person(m.x + 0.5, m.y + 1, m.z + 0.5);
    expect(w.rides.launched).toBe(1);
    w.rides.mount(own, sits);
    for (const c of all) w.rides.leave(c);
    expect(w.rides.list).toEqual([own]); // nobody falls out of a boat because of that
    w.rides.alight(sits);
    w.rides.leave(land.chunk(m.x >> 5, m.z >> 5));
    expect([w.rides.list.length, w.rides.launched, w.rides.save().length]).toEqual([0, 1, n + 1]);
    // the same after a night's sleep
    const later = world();
    later.world.loaded = () => false;
    later.rides.restore(JSON.parse(JSON.stringify(w.rides.save())));
    expect([later.rides.list.length, later.rides.launched]).toEqual([0, 1]);
    for (const g of [w, later]) {
      g.world.loaded = () => true;
      for (const c of all) g.rides.arrive(c);
      const key = (l: unknown[][]) => l.map((r) => JSON.stringify(r)).sort();
      expect(key(g.rides.list.filter((r) => !r.boat).map((r) => [r.kind, r.m.x, r.m.y, r.m.z, r.slots]))).toEqual(key(before));
      expect(g.rides.list.filter((r) => r.boat)).toHaveLength(1);
      for (const c of all) g.rides.arrive(c);
      expect(g.rides.list).toHaveLength(n + 1);
    }
  });
  it('come out into the open in the canyons, of darker wood, and leave the trees above them standing', () => {
    const all = mines.filter(open);
    expect(all.length).toBeGreaterThan(0);
    let wood = 0, light = 0;
    for (const q of all) {
      expect(q.y1).toBeGreaterThan(SEA);
      for (const p of pieces(q)) for (let x = p.x0; x <= p.x1; x++) for (let z = p.z0; z <= p.z1; z++) {
        for (let y = p.y0; y <= p.y1; y++) { const v = id(x, y, z); if (v === B.PINE_PLANKS) wood++; if (v === B.OAK_PLANKS) light++; }
        const above = id(x, p.y1 + 1, z);
        if (B.KIND[above] === 3) expect([x, z, B.SOLID[id(x, p.y1, z)] === 1 || B.KIND[id(x, p.y1, z)] === 3]).toEqual([x, z, true]);
      }
    }
    expect([wood > 100, light]).toEqual([true, 0]);
  });
});

describe('dungeons', () => {
  it('lie at the side of a cave, with a spawner in the middle and chests along the walls', () => {
    expect(dungeons.length).toBeGreaterThan(60);
    const who = new Map<number, number>();
    for (const q of dungeons.slice(0, 40)) {
      const cage = get(q.x, q.y, q.z);
      who.set(cage, (who.get(cage) ?? 0) + 1);
      let ways = 0;
      for (let x = q.x0; x <= q.x1; x++) for (let z = q.z0; z <= q.z1; z++) {
        const wall = x === q.x0 || x === q.x1 || z === q.z0 || z === q.z1;
        expect([B.RUBBLE, B.MOSSY_RUBBLE]).toContain(id(x, q.y - 1, z));
        expect(B.SOLID[id(x, q.y + 4, z)]).toBe(1);
        if (!wall) { for (let k = 1; k < 4; k++) expect(id(x, q.y + k, z)).toBe(0); continue; }
        if (carved(t, x, q.y, z)) ways++; else expect(id(x, q.y, z)).toBe(B.RUBBLE);
      }
      expect(ways).toBeGreaterThan(0);
      expect(ways).toBeLessThan(6);
      const { chests } = findings(t, q);
      expect(chests.length).toBeLessThan(3);
      for (const c of chests) {
        expect([id(c.x, c.y, c.z), hoardAt(t, c.x, c.y, c.z)]).toEqual([B.CRATE, 'dungeon']);
        const f = get(c.x, c.y, c.z) >> 8, dx = [0, 1, 0, -1][f]!, dz = [1, 0, -1, 0][f]!;
        expect(B.SOLID[id(c.x - dx, c.y, c.z - dz)]).toBe(1); // its back to the wall
        expect(id(c.x + dx, c.y, c.z + dz) === 0 || B.caged(get(c.x + dx, c.y, c.z + dz)) > 0).toBe(true);
      }
    }
    expect([...who.keys()].sort()).toEqual([cageFor('zombie'), cageFor('skeleton'), cageFor('spider')].sort());
    expect(who.get(cageFor('zombie'))!).toBeGreaterThan(who.get(cageFor('spider'))!);
  });
  it('hold what they hold in the original, as far as it exists here', () => {
    for (const kind of ['dungeon', 'mine'] as const) {
      const all = [STORES[kind], ...STORES[kind].more!], known = new Set(all.flatMap((s) => s.finds.map((f) => f.key)));
      for (const k of known) if (k) expect(item(k), k).toBeDefined();
      const n = new Map<string, number>(), rng = new Rng(5);
      for (let i = 0; i < 400; i++) { const slots = stocked(kind, rng, Array(27).fill(null)); for (const k of new Set(slots.filter(Boolean).map((s) => s!.key))) n.set(k, (n.get(k) ?? 0) + 1); expect(slots.filter(Boolean).length).toBeGreaterThan(2); }
      const often = (k: string) => (n.get(k) ?? 0) / 400;
      if (kind === 'mine') { expect(often('rail')).toBeGreaterThan(0.7); expect(often('aurora_apple')).toBeGreaterThan(0.2); expect(often('aurora_apple')).toBeLessThan(0.36); expect(often('aurorite')).toBeLessThan(0.2); }
      else { expect(often('bone')).toBeGreaterThan(0.4); expect(often('aurora_apple')).toBeLessThan(0.3); expect(often('enchanted_apple')).toBeLessThan(0.08); }
    }
  });
});

describe('worlds from before there were any', () => {
  it('do without a mine that comes through what somebody has built, but not without one that only lies around it', () => {
    const q = deep[0]!, p = pieces(q).find((p) => p.kind === 'corridor')!, dig = (x: number, y: number, z: number, saved: object) => {
      const own = new Terrain(SEED), w = world(own);
      w.world.edits.set(chunkKey(x >> 5, z >> 5), new Map([[cidx(x & 31, y, z & 31), B.voxel(B.BRICK)]]));
      w.sim.gates.restore(saved as never);
      return own.without.has(q.key);
    };
    const old = { ways: [], without: [], towns: true, pyramids: true };
    expect(dig(p.x0 + 1, p.y0, p.z0 + 1, old)).toBe(true);
    expect(dig(p.x0 + 1, p.y0, p.z0 + 1, { ...old, mines: true })).toBe(false);
    expect(dig(p.x0 + 1, 200, p.z0 + 1, old)).toBe(false);
    // where one of its pillars would come down, or a chain go up
    const post = p.d & 1 ? [p.d === 1 ? p.x0 + 2 : p.x1 - 2, p.z0] : [p.x0, p.d ? p.z1 - 2 : p.z0 + 2];
    for (const y of [p.y0 - 15, p.y0 + 40]) expect(dig(post[0]!, y, post[1]!, old)).toBe(true);
    // somewhere between its corridors
    let free: [number, number] | null = null;
    for (let x = q.x0; x <= q.x1 && !free; x++) for (let z = q.z0; z <= q.z1; z++) if (!pieces(q).some((b) => x >= b.x0 - 2 && x <= b.x1 + 2 && z >= b.z0 - 2 && z <= b.z1 + 2)) { free = [x, z]; break; }
    expect(dig(free![0], p.y0, free![1], old)).toBe(false);
    expect(world().sim.gates.save().mines).toBe(true);
  });
});

describe('spawners', () => {
  /** A dark hall with a cage in it, and somebody beside it. */
  function hall(who: Parameters<typeof cageFor>[0], light = 0) {
    const w = new Workshop();
    w.world.lightAt = dark(light);
    w.world.set(0, 12, 0, cageFor(who));
    return { w, p: w.person(3.5, 11, 0.5), of: () => w.mobs.list.filter((m) => m.kind === who) };
  }
  it('let up to four out at a time as long as somebody is near, and no more once there are six', () => {
    const { w, p, of } = hall('zombie');
    p.body.x = 0.5 + NEAR + 1;
    w.run(400);
    expect(of()).toHaveLength(0);
    p.body.x = 3.5;
    w.run(25);
    expect(of().length).toBeGreaterThan(0);
    expect(of().length).toBeLessThanOrEqual(4);
    let most = 0;
    w.run(20 * 200, () => { most = Math.max(most, of().length); });
    expect(most).toBeGreaterThanOrEqual(6);
    expect(most).toBeLessThan(10);
    for (const m of of()) { expect(Math.abs(m.body.x - 0.5)).toBeLessThanOrEqual(4); expect(Math.abs(m.body.z - 0.5)).toBeLessThanOrEqual(4); expect(Math.abs(m.body.y - 12)).toBeLessThanOrEqual(1); }
  });
  it('wait between ten and forty seconds from one time to the next', () => {
    const { w, of } = hall('spider');
    const times: number[] = [];
    w.run(20 * 600, (i) => { if (of().length) { times.push(i); w.mobs.list.length = 0; } });
    const gaps = times.slice(1).map((v, i) => v - times[i]!);
    expect(gaps.length).toBeGreaterThan(12);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(200);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(830);
  });
  it('are stopped by a single torch, by peace and by breaking them, but some bear more light than others', () => {
    for (const [who, light, comes] of [['zombie', 1, false], ['cave_spider', 1, false], ['kindler', 11, true], ['kindler', 12, false], ['silverfish', 12, false], ['magma_slime', 15, true], ['pig', 15, true]] as const) {
      const { w, of } = hall(who, light);
      w.run(300);
      expect([who, light, of().length > 0]).toEqual([who, light, comes]);
    }
    const calm = hall('skeleton');
    calm.w.peaceful = true;
    calm.w.run(300);
    expect(calm.of()).toHaveLength(0);
    calm.w.peaceful = false;
    calm.w.world.set(0, 12, 0, 0);
    calm.w.run(300);
    expect([calm.of().length, calm.w.sim.cages.all.size]).toEqual([0, 0]);
  });
  it('are found again with the land they stand in', () => {
    const w = world(), q = dungeons[0]!;
    w.sim.arrive(land.chunk(q.x >> 5, q.z >> 5));
    expect(w.sim.cages.all.has(pos(q.x, q.y, q.z))).toBe(true);
    w.world.loaded = () => false;
    w.run(1);
    expect(w.sim.cages.all.size).toBe(0);
  });
  it('go dark with torches on top of them and around them', () => {
    const w = new Workshop();
    w.world.set(0, 12, 0, cageFor('zombie'));
    const { sim } = w, at = [[0, 13, 0, 0], [0, 12, 1, 1], [1, 12, 0, 2], [0, 12, -1, 3], [-1, 12, 0, 4]] as const;
    for (const torch of [B.TORCH, B.THRUM_TORCH]) expect(at.map(([x, y, z]) => [0, 1, 2, 3, 4].filter((s) => sim.supported(x, y, z, B.voxel(torch, s))).length)).toEqual([1, 1, 1, 1, 1]);
    for (const [x, y, z, s] of at) expect([s, sim.supported(x, y, z, B.voxel(B.TORCH, s))]).toEqual([s, true]);
    w.world.set(0, 12, 0, B.voxel(B.BARS, 0));
    expect(sim.supported(0, 12, 1, B.voxel(B.TORCH, 1))).toBe(false);
  });
  it('take an egg of anybody, and keep their number in a block for good', () => {
    const eggs = Object.keys(SPECIES);
    expect(eggs.filter((k) => !(CAGED as readonly string[]).includes(k))).toEqual([]);
    expect(CAGED.slice(1).filter((k) => !eggs.includes(k))).toEqual([]);
    expect(CAGED.slice(0, 8)).toEqual(['', 'zombie', 'skeleton', 'spider', 'cave_spider', 'silverfish', 'kindler', 'magma_slime']);
    CAGED.forEach((who, i) => { const v = cageFor(who); expect([v & 255, B.caged(v)]).toEqual([B.BARS, i]); expect(v).toBeLessThan(65536); });
    for (const v of [B.voxel(B.BARS, 0), B.voxel(B.BARS, 1), B.voxel(B.BARS, 3), B.STONE, 0]) expect(B.caged(v)).toBe(-1);
    const g = new Play();
    g.world.set(2, 11, 0, B.ALIASES.get('spawner')!);
    expect(B.caged(g.get(2, 11, 0))).toBe(0);
  });
  it('drop nothing but experience, and are not pushed around by pistons', () => {
    expect(B.BLOCKS[B.BARS]!.drops!(cageFor('zombie') >> 8)).toEqual([]);
    expect(B.BLOCKS[B.BARS]!.drops!(0)).toEqual([['iron_bars', 1]]);
    expect(item('spawner').name).toBe('Monster Spawner');
    for (const gentle of [false, true]) {
      const w = new Workshop();
      w.world.set(0, 12, 0, cageFor('zombie'));
      let shed = 0;
      w.things.shed = (_x: number, _y: number, _z: number, n: number) => { shed += n; };
      w.breakBlock(0, 12, 0, { drops: true, skill: { gentle } });
      expect(shed).toBeGreaterThanOrEqual(15);
      expect(shed).toBeLessThanOrEqual(43);
    }
  });
});

describe('cobwebs', () => {
  /** How far somebody gets in so many ticks who walks ahead, or falls. */
  function through(web: boolean, nimble = false) {
    const g = (_x: number, y: number) => (y < 11 ? B.STONE : web ? B.COBWEB : 0), m = new Mover(0.6, 1.8);
    m.put(0.5, 11, 0.5); m.nimble = nimble; m.onGround = true;
    for (let i = 0; i < 60; i++) travel(g, m, { wx: 0, wz: 1, speed: 0.1, air: 0.02, jump: false, sneak: false, step: 0.6 } as Parameters<typeof travel>[2]);
    const fall = new Mover(0.6, 1.8);
    fall.put(0.5, 60, 0.5); fall.nimble = nimble;
    let hurt = 0;
    for (let i = 0; i < 60; i++) hurt = Math.max(hurt, travel(g, fall, { wx: 0, wz: 0, speed: 0.1, air: 0.02, jump: false, sneak: false, step: 0.6 } as Parameters<typeof travel>[2]) || 0);
    return { walk: m.z - 0.5, fall: 60 - fall.y, hurt };
  }
  it('hold on to whoever gets into them, but not to spiders', () => {
    const free = through(false), caught = through(true), spider = through(true, true);
    expect(caught.walk).toBeLessThan(free.walk * 0.27);
    expect(caught.walk).toBeGreaterThan(0.1);
    expect(caught.fall).toBeLessThan(0.5);
    expect(caught.hurt).toBe(0);
    expect(spider.walk).toBeCloseTo(free.walk, 5);
  });
  it('break a fall from any height, even a single one', () => {
    const drop = (from: number, web: number, nimble = false) => {
      const g = (_x: number, y: number) => (y < 11 ? B.STONE : y === web ? B.COBWEB : 0), m = new Mover(0.6, 1.8);
      m.put(0.5, from, 0.5); m.nimble = nimble;
      let fell = 0;
      for (let i = 0; i < 1500 && !m.onGround; i++) fell = Math.max(fell, travel(g, m, { wx: 0, wz: 0, speed: 0.1, air: 0.02, jump: false, sneak: false, step: 0.6 } as Parameters<typeof travel>[2]) || 0);
      expect(m.onGround).toBe(true);
      return fell;
    };
    for (let h = 1; h <= 60; h += 0.25) {
      expect([h, drop(11 + h, 11) < 0.5]).toEqual([h, true]);
      expect(drop(11 + h, 11, true)).toBeCloseTo(drop(11 + h, -1), 3);
      if (h > 6) expect([h, drop(11 + h, 13) < 3]).toEqual([h, true]); // one that hangs in the way
    }
  });
  it('are seen as a web when one holds them', () => {
    const { boxes, pose } = itemModel('cobweb'), to = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => (b.from[i]! + b.to[i]!) / 2)) - Math.min(...boxes.map((b) => (b.from[i]! + b.to[i]!) / 2)));
    expect(pose).toBe('flat');
    expect(to[0]).toBeGreaterThan(7);
    expect(to[1]).toBeGreaterThan(7);
  });
  it('are cut by a blade for string, and taken down whole only with shears', () => {
    expect(B.BLOCKS[B.COBWEB]!.drops!(0)).toEqual([['twine', 1]]);
    const rate = (key: string) => digRate(B.BLOCKS[B.COBWEB]!, item(key).tool, false);
    expect(rate('shears')).toBe(rate('iron_blade'));
    expect(rate('iron_pick')).toBeLessThan(rate('shears') / 20);
    const w = new Workshop();
    w.world.set(0, 11, 0, B.COBWEB);
    w.world.set(1, 11, 0, B.WATER);
    w.run(40);
    expect(w.id(0, 11, 0)).toBe(B.WATER);
    expect(w.things.drops.some((d) => d.s.key === 'twine')).toBe(true);
  });
});
