import { describe, expect, it } from 'vitest';
import { mat } from '../src/data/materials.ts';
import * as B from '../src/world/blocks.ts';
import { ASIDE, COVERS, coverOf } from '../src/world/covers.ts';
import { ID, ORDER, PIECE, fresh, pieceOf } from '../src/world/furniture.ts';
import { CS, cidx, generateChunk, type GenResult } from '../src/world/gen/generate.ts';
import { BIOME_NAMES, Terrain, WORLD_H, newColumn } from '../src/world/gen/terrain.ts';
import { work, type Job } from '../src/world/jobs.ts';
import { PAD, PW, floodLight, lightChunk } from '../src/world/light.ts';
import { meshChunk, type MeshResult } from '../src/world/mesher.ts';
import { WorkerPool, type Helper } from '../src/world/pool.ts';
import { Shades } from '../src/world/shade.ts';
import { packVolume } from '../src/world/volume.ts';
import { HUB } from '../src/world/realms.ts';
import { Chunk, World } from '../src/world/world.ts';

const terrain = new Terrain(7), made = new Map<string, GenResult>();
const chunk = (x: number, z: number) => { const k = `${x},${z}`; let g = made.get(k); if (!g) made.set(k, (g = generateChunk(terrain, x, z))); return g; };
const at = (x: number, y: number, z: number) => chunk(x >> 5, z >> 5).blocks[cidx(x & 31, y, z & 31)]!;

describe('the world', () => {
  it('is the same every time for the same seed, and different for another', () => {
    expect(generateChunk(new Terrain(7), 3, -2).blocks).toEqual(chunk(3, -2).blocks);
    expect(generateChunk(new Terrain(8), 3, -2).blocks).not.toEqual(chunk(3, -2).blocks);
  });
  it('stands on rootrock and has ores', () => {
    const seen = new Set<number>();
    for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) for (const v of chunk(x, z).blocks) seen.add(v & 255);
    for (let i = 0; i < CS * CS; i++) expect(chunk(0, 0).blocks[i << 8]).toBe(B.ROOTROCK);
    for (const id of [B.COAL_ORE, B.COPPER_ORE, B.IRON_ORE, B.AURORITE_ORE, B.LAPIS_ORE, B.MAGMA, B.TURF, B.WATER]) expect(seen.has(id), B.BLOCKS[id]!.key).toBe(true);
  });
  it('has iron nearly everywhere below ground, lapis lazuli half way down, and diamonds deep down where a tunnel comes upon them', () => {
    const n = new Map<number, number[]>([[B.IRON_ORE, []], [B.AURORITE_ORE, []], [B.LAPIS_ORE, []]]), rock = new Array<number>(256).fill(0);
    for (const list of n.values()) for (let y = 0; y < 256; y++) list.push(0);
    for (let z = 0; z < 6; z++) for (let x = 0; x < 6; x++) chunk(x, z).blocks.forEach((v, i) => { const id = v & 255; if (B.SOLID[id]) rock[i & 255]!++; const l = n.get(id); if (l) l[i & 255]!++; });
    const share = (id: number, lo: number, hi: number) => { let a = 0, b = 0; for (let y = lo; y < hi; y++) { a += n.get(id)![y]!; b += rock[y]!; } return (a / b) * 1000; };
    for (const [lo, hi] of [[8, 20], [20, 32], [32, 44], [44, 56]] as const) expect([lo, share(B.IRON_ORE, lo, hi) > 10]).toEqual([lo, true]);
    expect([share(B.AURORITE_ORE, 6, 19) > 5, share(B.AURORITE_ORE, 22, 34) > 0.5, share(B.AURORITE_ORE, 6, 19) > 3 * share(B.AURORITE_ORE, 22, 34), share(B.AURORITE_ORE, 37, 200)]).toEqual([true, true, true, 0]);
    // lapis lazuli above them, most of it where its description says
    expect([share(B.LAPIS_ORE, 16, 44) > 1.5, share(B.LAPIS_ORE, 16, 44) > 1.5 * share(B.LAPIS_ORE, 46, 64), share(B.LAPIS_ORE, 66, 200)]).toEqual([true, true, 0]);
    // a tunnel one wide and two high, at the best height
    const far: number[] = [];
    for (let z = 2; z < 190; z += 5) { let x = 1; while (x < 190 && ![[0, -1], [0, 2], [-1, 0], [-1, 1], [1, 0], [1, 1], [0, 0], [0, 1]].some(([c, y]) => (at(x, 12 + y!, z + c!) & 255) === B.AURORITE_ORE)) x++; far.push(x); }
    expect(far.sort((a, b) => a - b)[far.length >> 1]).toBeLessThan(60);
  });
  it('has every biome within a long walk, in its own world', () => {
    const seen = new Set<number>(), c = newColumn();
    for (const hub of HUB) for (let z = -4000; z <= 4000; z += 80) for (let x = -4000; x <= 4000; x += 80) seen.add(terrain.sample(hub + x, z, c).biome);
    expect([...BIOME_NAMES.keys()].filter((b) => !seen.has(b)).map((b) => BIOME_NAMES[b])).toEqual([]);
  });
  it('has bees in some of its trees: every nest hangs on a trunk and has a free way out, also where chunks meet', { timeout: 30_000 }, () => {
    let n = 0, edge = 0;
    for (let cz = 3; cz <= 13; cz++) for (let cx = 16; cx <= 25; cx++) for (let i = 0; i < CS * CS; i++) for (let y = 60; y < 120; y++) {
      const v = chunk(cx, cz).blocks[(i << 8) | y]!;
      if ((v & 255) !== B.BEE_NEST) continue;
      const x = cx * CS + (i & 31), z = cz * CS + (i >> 5), [dx, , dz] = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]][(v >> 8) & 3]! as [number, number, number], where = `${x} ${y} ${z}`;
      expect(B.TREE_TRUNKS.has(at(x - dx, y, z - dz) & 255), where).toBe(true);
      expect(B.SOLID[at(x + dx, y, z + dz) & 255], where).toBe(0);
      expect(B.honeyIn(v), where).toBeLessThan(B.BRIM);
      n++;
      if (x >> 5 !== (x - dx) >> 5 || z >> 5 !== (z - dz) >> 5 || x >> 5 !== (x + dx) >> 5 || z >> 5 !== (z + dz) >> 5) edge++;
    }
    expect(n).toBeGreaterThan(5);
    expect(edge).toBeLessThan(n);
  });
  it('grows whole trees: no crown hangs without its trunk, also where chunks meet', () => {
    const N = 7 * CS, X0 = 7 * CS, Z0 = -4 * CS, seen = new Set<number>(), key = (x: number, y: number, z: number) => ((z * N + x) << 8) | y;
    let crowns = 0;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) for (let y = 60; y < 150; y++) {
      if (!B.IS_LEAF[at(X0 + x, y, Z0 + z) & 255] || seen.has(key(x, y, z))) continue;
      const todo = [[x, y, z] as const], first = `${X0 + x} ${y} ${Z0 + z}`;
      let logs = 0, cut = false;
      seen.add(key(x, y, z));
      for (let c = todo.pop(); c; c = todo.pop()) for (let k = 0; k < 27; k++) {
        const a = c[0] + (k % 3) - 1, b = c[1] + (Math.floor(k / 3) % 3) - 1, d = c[2] + Math.floor(k / 9) - 1;
        if (a < 0 || d < 0 || a >= N || d >= N) { cut = true; continue; }
        const id = at(X0 + a, b, Z0 + d) & 255;
        if (B.BLOCKS[id]!.key.endsWith('_log')) logs++;
        else if (B.IS_LEAF[id] && !seen.has(key(a, b, d))) { seen.add(key(a, b, d)); todo.push([a, b, d]); }
      }
      if (cut) continue; // goes on outside of what we look at
      crowns++;
      expect(logs, `leaves at ${first}`).toBeGreaterThan(0);
    }
    expect(crowns).toBeGreaterThan(50);
  });
  it('keeps lakes tight: water never hangs beside or above open air', () => {
    let wet = 0;
    for (let z = -96; z < 96; z++) for (let x = 192; x < 384; x++) for (let y = 20; y < 63; y++) {
      if (at(x, y, z) !== B.WATER) continue;
      wet++;
      for (const [i, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]] as const) if (at(x + i, y + j, z + k) === 0) throw new Error(`open side at ${x + i},${y + j},${z + k}`);
    }
    expect(wet).toBeGreaterThan(1000);
  });
});

// ------------------------------------------------------------------ light and meshes, on a hand made volume

const H = 32, floorY = 8;
const volume = (put: (set: (x: number, y: number, z: number, v: number) => void) => void) => {
  const blocks = new Uint16Array(PW * PW * H);
  const set = (x: number, y: number, z: number, v: number) => { blocks[((z + PAD) * PW + x + PAD) * H + y] = v; };
  put(set);
  return blocks;
};
const lit = (blocks: Uint16Array) => {
  const n = PW * PW * H, sky = new Uint8Array(n), warm = new Uint8Array(n), cool = new Uint8Array(n);
  floodLight(blocks, H, sky, warm, cool);
  const read = (a: Uint8Array) => (x: number, y: number, z: number) => a[((z + PAD) * PW + x + PAD) * H + y]!;
  return { sky: read(sky), warm: read(warm), cool: read(cool) };
};
const ground = (set: (x: number, y: number, z: number, v: number) => void) => { for (let z = -PAD; z < 32 + PAD; z++) for (let x = -PAD; x < 32 + PAD; x++) for (let y = 0; y <= floorY; y++) set(x, y, z, B.STONE); };

describe('light', () => {
  it('falls straight down and creeps under a roof', () => {
    const l = lit(volume((set) => { ground(set); for (let z = 4; z <= 12; z++) for (let x = 4; x <= 12; x++) set(x, floorY + 3, z, B.STONE); }));
    expect(l.sky(20, floorY + 1, 20)).toBe(15);
    expect(l.sky(4, floorY + 1, 8)).toBe(14);
    expect(l.sky(8, floorY + 1, 8)).toBe(10);
    expect(l.sky(8, floorY, 8)).toBe(0);
  });
  it('spreads from a torch and stops at walls', () => {
    const l = lit(volume((set) => { ground(set); set(8, floorY + 1, 8, B.TORCH); for (let y = 0; y < H; y++) for (let z = -PAD; z < 32 + PAD; z++) set(12, y, z, B.STONE); }));
    const s = l.warm(8, floorY + 1, 8);
    expect(s).toBeGreaterThan(12);
    expect(l.warm(5, floorY + 1, 8)).toBe(s - 3);
    expect(l.warm(8, floorY + 1, 11)).toBe(s - 3);
    expect(l.warm(13, floorY + 1, 8)).toBe(0);
  });
});

describe('light for whatever moves', () => {
  /** Reads it the way World.lightAt does. */
  const read = (put: (set: (x: number, y: number, z: number, v: number) => void) => void) => { const m = lightChunk({ blocks: volume(put), H }); return { m, at: (x: number, y: number, z: number) => { const i = ((z << 5) | x) * m.H + y, l = m.light[i]!; return { sky: l >> 4, warm: l & 15, cool: m.cool ? (m.cool[i >> 1]! >> ((i & 1) * 4)) & 15 : 0 }; } }; };
  const cave = (set: (x: number, y: number, z: number, v: number) => void) => { ground(set); for (let z = -PAD; z < 32 + PAD; z++) for (let x = -PAD; x < 32 + PAD; x++) set(x, floorY + 5, z, B.STONE); };
  it('keeps the blue of crystals apart from the glow of fires', () => {
    const { at } = read((set) => { cave(set); set(5, floorY + 1, 5, B.TORCH); set(26, floorY + 1, 26, B.GLOWCRYSTAL); });
    const near = at(6, floorY + 1, 5), blue = at(26, floorY + 1, 25), odd = at(26, floorY + 2, 25);
    expect(near).toMatchObject({ sky: 0, cool: 0 }); expect(near.warm).toBeGreaterThan(11);
    expect(blue).toMatchObject({ sky: 0, warm: 0 }); expect(blue.cool).toBeGreaterThan(8);
    expect(odd.cool).toBe(blue.cool - 1); // two places share a byte
  });
  it('is as much of the sky as one sees from there, and has the colour of the walls', () => {
    const room = (wall: number, open: boolean) => {
      const blocks = volume((set) => { ground(set); for (let z = 4; z <= 12; z++) for (let x = 4; x <= 12; x++) for (let y = 1; y <= 5; y++) if (x === 4 || x === 12 || z === 4 || z === 12 || y === 5) set(x, floorY + y, z, open && z === 12 && x > 5 && x < 11 && y > 1 && y < 5 ? B.GLASS : wall); });
      const m = lightChunk({ blocks, H }), get = (x: number, y: number, z: number) => (y < 0 || y >= H ? 0 : blocks[((z + PAD) * PW + x + PAD) * H + y]!);
      return new Shades({ get, lightAt: (x, y, z) => { if (y >= m.H) return { sky: 15, block: 0 }; const l = m.light[(((z & 31) << 5) | (x & 31)) * m.H + y]!; return { sky: l >> 4, block: l & 15 }; } });
    };
    const red = B.voxel(B.WOOL, 3), shut = room(red, false).at(8, floorY + 2, 8), lit = room(red, true), near = lit.at(8, floorY + 2, 11), far = lit.at(8, floorY + 2, 5), out = lit.at(24, floorY + 2, 24);
    expect([shut.sky, shut.r, shut.g, shut.b]).toEqual([0, 0, 0, 0]);
    expect(out.sky).toBeGreaterThan(0.85);
    expect(near.sky).toBeGreaterThan(far.sky); expect(far.sky).toBeGreaterThan(0.01); expect(near.sky).toBeLessThan(out.sky * 0.7);
    const wood = room(B.OAK_PLANKS, true).at(8, floorY + 2, 9), stone = room(B.BASALT, true).at(8, floorY + 2, 9);
    expect(wood.r / wood.b).toBeGreaterThan(stone.r / stone.b * 1.1); // warm wood all around
    expect(wood.r).toBeGreaterThan(stone.r); // and a dark cellar
  });
  it('costs nothing extra where no crystal shines', () => {
    expect(read((set) => { cave(set); set(5, floorY + 1, 5, B.TORCH); }).m.cool).toBeNull();
  });
});

describe('meshes', () => {
  const build = (put: (set: (x: number, y: number, z: number, v: number) => void) => void, laid?: number[]) => meshChunk({ blocks: volume(put), H, cx: 0, cz: 0, climate: new Uint8Array(CS * CS), seed: 1, laid: laid && Int32Array.from(laid) });
  it('contain only faces that can be seen', () => {
    expect(build((set) => set(5, 10, 5, B.STONE)).solid.quads).toBe(6);
    expect(build((set) => { set(5, 10, 5, B.STONE); set(6, 10, 5, B.STONE); }).solid.quads).toBe(10);
    expect(build((set) => { for (let x = 4; x < 7; x++) for (let y = 9; y < 12; y++) for (let z = 4; z < 7; z++) set(x, y, z, B.STONE); }).solid.quads).toBe(54);
  });
  it('grow blades on turf, but not under another block', () => {
    expect(build((set) => set(5, 10, 5, B.TURF)).grass.data.length).toBe(4);
    expect(build((set) => { set(5, 10, 5, B.TURF); set(5, 11, 5, B.STONE); }).grass.data.length).toBe(0);
  });
  it('show paper only on the side on which it hangs, and no grass grows through tiles', () => {
    const paper = coverOf('wallpaper_damask_teal'), tiles = coverOf('tiles_plain_white'), sides = (m: ReturnType<typeof build>, tex: number) => new Set([...Array(m.solid.quads).keys()].map((q) => m.solid.face[q * 4]!).filter((f) => (f & 255) === tex).map((f) => (f >>> 24) & 7));
    const block = (set: (x: number, y: number, z: number, v: number) => void) => set(5, 10, 5, B.OAK_PLANKS), plain = build(block), dressed = build(block, [5, 10, 5, 4, paper]);
    expect([sides(plain, COVERS[paper]!.tex).size, sides(plain, mat('oak_planks')).size]).toEqual([0, 6]);
    expect([[...sides(dressed, COVERS[paper]!.tex)], sides(dressed, mat('oak_planks')).has(4)]).toEqual([[4], false]);
    const turf = (set: (x: number, y: number, z: number, v: number) => void) => set(5, 10, 5, B.TURF), floor = build(turf, [5, 10, 5, 2, tiles]);
    expect([build(turf).grass.data.length, floor.grass.data.length, [...sides(floor, COVERS[tiles]!.tex)]]).toEqual([4, 0, [2]]);
  });
  it('hold every piece of furniture, and lights where lamps stand', () => {
    const light = new Set<string>();
    for (const key of ORDER) {
      const v = B.voxel(ID[key]!, fresh(pieceOf(key), { on: true })), m = build((set) => { ground(set); set(9, floorY + 1, 9, v); }), bare = build(ground);
      expect(m.solid.quads + m.fluid.quads - bare.solid.quads, key).toBeGreaterThan(4);
      const own = [...Array(m.emitters.length / 4).keys()].filter((i) => m.emitters[i * 4 + 3]! >= B.AT_HOME);
      if (own.length) { light.add(key); expect(m.emitters[own[0]! * 4 + 3], key).toBe(B.AT_HOME + v); expect(own, key).toHaveLength(1); }
    }
    expect([...B.LIVELY].filter((id) => !light.has(PIECE[id]!.key)).map((id) => PIECE[id]!.key)).toEqual([]);
  });
  it('leave out what somebody else draws for the moment: a rocking chair that rocks', () => {
    const v = B.voxel(ID.rocking_chair!, 0), put = (set: (x: number, y: number, z: number, v: number) => void) => { ground(set); set(9, floorY + 1, 9, v); };
    expect(build(put, [9, floorY + 1, 9, ASIDE, 1]).solid.quads).toBe(build(ground).solid.quads);
    expect(build(put).solid.quads).toBeGreaterThan(build(ground).solid.quads + 50);
  });
  it('match along the border of two chunks', () => {
    const mesh = (cx: number, cz: number) => { const n: GenResult[] = []; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) n.push(chunk(cx + i, cz + j)); return meshChunk({ ...packVolume(n.map((g) => new Chunk(0, 0, g))), cx, cz, climate: n[4]!.climate, seed: 7 }); };
    const m = mesh(9, -2);
    expect(m.solid.quads).toBeGreaterThan(1000);
    expect(m.H).toBeLessThanOrEqual(WORLD_H);
    expect(m.solid.pos.length).toBe(m.solid.quads * 16);
  });
  it('do not depend on what was in the room before that their blocks are put into, and give it back', () => {
    // a worker without a thread, which gets what it is handed over, and hands over what it gives back
    const helper: Helper = { onmessage: null, onerror: null, terminate() {}, postMessage(m, transfer) { const j = structuredClone(m, { transfer }) as Job, { r, room, transfer: back } = work(j); this.onmessage?.({ data: structuredClone({ id: j.id, r: r as never, room }, { transfer: back as ArrayBuffer[] }) }); } };
    const pool = new WorkerPool(1, () => helper), w = new World(7, pool), got = new Map<number, MeshResult>();
    w.onMesh = (c, m) => got.set(c.cx, m);
    for (let i = 0; got.size < 3 && i < 200; i++) { for (const x of [9, 10, 11]) w.ensureMesh(x, -2, i); pool.pump(1); }
    for (const x of [9, 10, 11]) {
      const n: Chunk[] = [];
      for (let j = -3; j < 0; j++) for (let i = -1; i < 2; i++) n.push(new Chunk(x + i, j, chunk(x + i, j)));
      const { light, cool, solid, fluid, H } = meshChunk({ ...packVolume(n), cx: x, cz: -2, climate: n[4]!.climate, seed: 7 }), m = got.get(x)!;
      expect({ light: m.light, cool: m.cool, solid: m.solid, fluid: m.fluid, H: m.H }).toEqual({ light, cool, solid, fluid, H });
    }
    expect(pool.room()?.length).toBeGreaterThanOrEqual(64 * 64 * 96); // a single one did for all of them
    expect(pool.room()).toBeUndefined();
  });
  it('still get enough room where the land is higher than what was there before', () => {
    const n = Array.from({ length: 9 }, () => new Chunk(0, 0, chunk(9, -2))), { H, blocks } = packVolume(n), small = new Uint16Array(blocks.length - 1), big = new Uint16Array(blocks.length + 99).fill(7);
    expect(packVolume(n, small).blocks).toEqual(blocks);
    expect(packVolume(n, big)).toEqual({ blocks: big, H });
    expect(big.subarray(0, blocks.length)).toEqual(blocks);
  });
});
