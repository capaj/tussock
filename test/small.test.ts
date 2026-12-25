import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { Solo } from '../src/server/solo.ts';
import * as B from '../src/world/blocks.ts';
import { Folded } from '../src/world/fold.ts';
import { CS, CV, cidx, generateChunk } from '../src/world/gen/generate.ts';
import { Terrain, WORLD_H } from '../src/world/gen/terrain.ts';
import { lightChunk } from '../src/world/light.ts';
import { packVolume } from '../src/world/volume.ts';
import { Chunk, SmallChunk, World } from '../src/world/world.ts';

// A public server has a single thread and 128 MB for everything. The land it keeps there has to be the same as everywhere else.

const terrain = new Terrain(7), apart = (a: ArrayLike<number>, at: (i: number) => number) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== at(i)) n++; return n; };

describe('land written down in short', () => {
  it('is the same land, in much less room', () => {
    for (const [x, z] of [[0, 0], [7, -4], [-30, 12]] as const) {
      const { blocks } = generateChunk(terrain, x, z), f = new Folded(blocks), out = new Uint16Array(WORLD_H);
      expect(apart(blocks, (i) => f.at(i))).toBe(0);
      for (const c of [0, 500, 1023]) for (const H of [16, 112, WORLD_H]) { out.fill(9); f.run(c, H, out, 0); expect(apart(out, (y) => (y < H ? blocks[(c << 8) | y]! : 9))).toBe(0); }
      expect(f.size).toBeLessThan(blocks.byteLength / 5);
    }
  });
  it('takes in whatever somebody builds, however many kinds of things that are', () => {
    const { blocks } = generateChunk(terrain, 1, 1), f = new Folded(blocks), r = new Rng(3), mine = blocks.slice();
    // first a few new things, then so many that no list has room for them any more
    for (const kinds of [12, 200, 60000]) {
      for (let k = 0; k < 9000; k++) { const i = cidx(r.int(0, 31), 64 + r.int(0, 20), r.int(0, 31)), v = r.int(0, kinds); mine[i] = v; f.put(i, v); }
      expect(apart(mine, (i) => f.at(i))).toBe(0);
    }
    const out = new Uint16Array(40);
    f.run(77, 32, out, 4);
    expect(apart(out, (y) => (y >= 4 && y < 36 ? mine[(77 << 8) | (y - 4)]! : 0))).toBe(0);
  });
  it('keeps nothing of what it was made from, and knows the same light', () => {
    const paper = new Uint16Array(CV), around: Chunk[] = [], small: Chunk[] = [];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      around.push(new Chunk(2 + i, 3 + j, generateChunk(terrain, 2 + i, 3 + j)));
      small.push(new SmallChunk(2 + i, 3 + j, generateChunk(terrain, 2 + i, 3 + j, paper))); // all of them on the same sheet
    }
    for (const l of [around, small]) l[4]!.put(cidx(16, 90, 16), B.TORCH);
    const v = packVolume(around), w = packVolume(small), lit = lightChunk(v), [a, b] = [around[4]!, small[4]!];
    expect(w.H).toBe(v.H);
    expect(apart(v.blocks, (i) => w.blocks[i]!)).toBe(0);
    a.shine(lit);
    b.shine({ ...lit, light: lit.light.slice(), cool: lit.cool?.slice() ?? null });
    const seen = new Set<number>();
    let bad = 0;
    for (let c = 0; c < CS * CS; c++) for (let y = 0; y < WORLD_H; y++) { const l = a.lit(c, y); seen.add(l); if (b.lit(c, y) !== l) bad++; }
    expect(bad).toBe(0);
    expect(seen.size).toBeGreaterThan(20);
    expect(b.maxY).toBe(a.maxY);
    expect([...b.biomes]).toEqual([...a.biomes]);
  });
});

describe('a server with a single thread', () => {
  const world = () => { const pool = new Solo(), w = new World(7, pool); w.dark = true; w.crowd = [{ x: 16, z: 16 }]; return { pool, w }; };
  it('raises what is closest first, one piece at a time, and only when it is told to', () => {
    const { pool, w } = world(), came: number[] = [];
    w.onChunk = (c) => came.push(c.cx);
    for (const x of [4, 0, -3, 1]) w.request(x, 0);
    pool.pump();
    expect(came).toEqual([]);
    while (pool.work());
    expect(came).toEqual([0, 1, -3, 4]);
    expect(w.get(5, 0, 5)).toBe(B.ROOTROCK);
    expect(pool.work()).toBe(false);
  });
  it('lights the land around somebody', () => {
    const { pool, w } = world();
    for (let i = 0; i < 40 && !w.ensureMesh(0, 0, i); i++) while (pool.work());
    const y = w.topSolid(8, 8, false);
    expect(w.lightAt(8, 200, 8).sky).toBe(15);
    expect(w.lightAt(8, Math.max(1, y - 30), 8).sky).toBe(0);
  });
  it('forgets what somebody has long left behind, and raises it all the same when they come back', () => {
    const { pool, w } = world(), dropped: number[] = [];
    for (let far = 0; far < 60; far++) { w.crowd = [{ x: far * 5000, z: 0 }]; for (let i = -2; i <= 2; i++) w.request(((far * 5000) >> 5) + i, 0); }
    expect(pool.pending).toBe(300);
    w.evict(100, 160, (c) => dropped.push(c.cx));
    expect(pool.pending).toBe(5);
    w.crowd = [{ x: 16, z: 16 }];
    w.request(0, 0);
    expect(pool.pending).toBe(6);
    pool.work();
    expect(w.loaded(5, 5)).toBe(true);
  });
});
