import * as B from './blocks.ts';
import { ASIDE, UNDER } from './covers.ts';
import { CS, cidx, type GenResult } from './gen/generate.ts';
import { Terrain, WORLD_H } from './gen/terrain.ts';
import type { MeshResult } from './mesher.ts';
import type { WorkerPool } from './pool.ts';
import { Shades } from './shade.ts';
import { packVolume } from './volume.ts';

/** Does a block hold what lies on this side of it? Papers need a whole one, and rugs lie under furniture. */
export const keeps = (v: number, side: number) => (side === UNDER ? B.KIND[v & 255] === 2 && !B.RUGS.has(v & 255) : B.OPAQUE[v & 255] === 1);

export const chunkKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

export class Chunk {
  readonly cx: number;
  readonly cz: number;
  blocks: Uint16Array;
  biomes: Uint8Array;
  climate: Uint8Array;
  maxY: number;
  /** sky << 4 | light of fires, columns of lightH, and the light of crystals, two places to a byte, where there is any. */
  light: Uint8Array | null = null;
  cool: Uint8Array | null = null;
  lightH = 0;
  /** Bumped on every change that affects how the chunk looks. */
  version = 1;
  /** Version of the newest mesh handed to the renderer, 0 = none yet. */
  meshed = 0;
  /** Version currently being built. */
  building = 0;
  urgent = false;
  touched = 0;
  constructor(cx: number, cz: number, g: GenResult) {
    this.cx = cx;
    this.cz = cz;
    this.blocks = g.blocks;
    this.biomes = g.biomes;
    this.climate = g.climate;
    this.maxY = g.maxY;
  }
}

export type BlockListener = (x: number, y: number, z: number, now: number, before: number) => void;

/** Voxel storage: streams chunks in, applies the player's edits on top and answers queries about blocks and light. */
export class World {
  readonly seed: number;
  readonly terrain: Terrain;
  readonly pool: WorkerPool;
  readonly chunks = new Map<number, Chunk>();
  private readonly loading = new Set<number>();
  /** Player made changes per chunk: voxel index -> value. This is all a save file needs. */
  readonly edits = new Map<number, Map<number, number>>();
  readonly dirtyEdits = new Set<number>();
  /** What was put on the sides of blocks, and the rugs that furniture stands on: per chunk, voxel index * 8 + side -> what it is, see covers.ts. */
  readonly laid = new Map<number, Map<number, number>>();
  onMesh: (c: Chunk, m: MeshResult) => void = () => {};
  onChunk: (c: Chunk) => void = () => {};
  onBlock: BlockListener = () => {};
  onTorn: (x: number, y: number, z: number, side: number, v: number) => void = () => {};
  /** Light for whatever moves. */
  readonly shades = new Shades(this);
  /** Camera column, used to rank work. */
  focusX = 0;
  focusZ = 0;
  /** On a server: everybody's place instead of the camera's. */
  crowd: readonly { x: number; z: number }[] | null = null;
  /** A server needs light to reckon with, but no pictures. */
  dark = false;
  private lastKey = -1;
  private last: Chunk | undefined;

  constructor(seed: number, pool: WorkerPool) {
    this.seed = seed >>> 0;
    this.terrain = new Terrain(this.seed);
    this.pool = pool;
  }

  chunk(cx: number, cz: number): Chunk | undefined {
    const k = chunkKey(cx, cz);
    if (k === this.lastKey) return this.last;
    const c = this.chunks.get(k);
    if (c) { this.lastKey = k; this.last = c; }
    return c;
  }

  /** Voxel at integer world coordinates. Unloaded space reads as solid rock so nothing falls out of the world. */
  get(x: number, y: number, z: number): number {
    if (y >= WORLD_H) return 0;
    if (y < 0) return B.ROOTROCK;
    const c = this.chunk(x >> 5, z >> 5);
    return c ? c.blocks[cidx(x & 31, y, z & 31)]! : B.STONE;
  }
  loaded(x: number, z: number) {
    return this.chunk(x >> 5, z >> 5) !== undefined;
  }

  set(x: number, y: number, z: number, v: number): boolean {
    if (y < 0 || y >= WORLD_H || !this.loaded(x, z)) return false;
    const before = this.get(x, y, z);
    if (!this.apply(x, y, z, v)) return false;
    this.onBlock(x, y, z, v, before);
    return true;
  }
  /** Changes a block that somebody else is answerable for, also where the world is not loaded. */
  apply(x: number, y: number, z: number, v: number): boolean {
    if (y < 0 || y >= WORLD_H) return false;
    const c = this.chunk(x >> 5, z >> 5), i = cidx(x & 31, y, z & 31), before = c?.blocks[i];
    if (before === v) return false;
    const k = chunkKey(x >> 5, z >> 5), on = this.laid.get(k);
    if (on) { // a block that goes takes along what was on it
      const off = (side: number) => { const was = on.get(i * 8 + side); if (was !== undefined) { on.delete(i * 8 + side); if (was !== v) this.onTorn(x, y, z, side, was); } };
      for (let s = 0; s <= UNDER; s++) if (!keeps(v, s)) off(s);
    }
    let e = this.edits.get(k);
    if (!e) this.edits.set(k, (e = new Map()));
    e.set(i, v);
    this.dirtyEdits.add(k);
    if (!c) return true;
    c.blocks[i] = v;
    if (v !== 0 && y > c.maxY) c.maxY = y;
    this.invalidate(x, z, B.idOf(v) !== B.idOf(before!) || B.lightWarm(v) !== B.lightWarm(before!));
    return true;
  }

  // -------------------------------------------------------------- paper, paint, parquet

  /** What is on a side of a block, 0 = nothing. */
  laidAt(x: number, y: number, z: number, side: number): number { return this.laid.size ? this.laid.get(chunkKey(x >> 5, z >> 5))?.get(cidx(x & 31, y, z & 31) * 8 + side) ?? 0 : 0; }
  /** Puts something on a side of a block, or takes it off with 0. */
  cover(x: number, y: number, z: number, side: number, v: number): boolean {
    if (y < 0 || y >= WORLD_H) return false;
    const k = chunkKey(x >> 5, z >> 5), i = cidx(x & 31, y, z & 31) * 8 + side;
    let m = this.laid.get(k);
    if ((m?.get(i) ?? 0) === v) return false;
    if (!v) m!.delete(i); else { if (!m) this.laid.set(k, (m = new Map())); m.set(i, v); }
    this.invalidate(x, z, false);
    return true;
  }
  /** All of it, for a save file or somebody who has just come, and back again. */
  laidOut(): [number, number[]][] { return [...this.laid].map(([k, m]): [number, number[]] => [k, [...m].filter(([i]) => (i & 7) !== ASIDE).flat()]).filter(([, l]) => l.length); }
  layOut(all: readonly (readonly [number, readonly number[]])[]) {
    for (const [k, a] of all) { const m = new Map<number, number>(); for (let i = 0; i + 1 < a.length; i += 2) m.set(a[i]!, a[i + 1]!); this.laid.set(k, m); const c = this.chunks.get(k); if (c) c.version++; }
  }
  /** What the mesher needs of it: x, y, z, side and what it is, of the chunk itself and of the rugs next to it. */
  private laidIn(cx: number, cz: number): Int32Array | undefined {
    if (!this.laid.size) return undefined;
    const out: number[] = [];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const [at, v] of this.laid.get(chunkKey(cx + i, cz + j)) ?? []) {
      const side = at & 7, y = (at >> 3) & 255, x = ((at >> 11) & 31) + i * 32, z = ((at >> 16) & 31) + j * 32;
      if ((i || j) && (side !== UNDER || x < -1 || x > 32 || z < -1 || z > 32)) continue;
      out.push(x, y, z, side, v);
    }
    return out.length ? Int32Array.from(out) : undefined;
  }

  /** Marks meshes for rebuilding: the block's own chunk at once, those its light can reach right after. */
  private invalidate(x: number, z: number, light: boolean) {
    const cx = x >> 5, cz = z >> 5, lx = x & 31, lz = z & 31;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const dx = i < 0 ? lx + 1 : i > 0 ? 32 - lx : 0, dz = j < 0 ? lz + 1 : j > 0 ? 32 - lz : 0, d = Math.max(dx, dz);
      if (d > (light ? 13 : 1)) continue;
      const c = this.chunk(cx + i, cz + j);
      if (!c) continue;
      c.version++;
      if (d <= 1) c.urgent = true;
    }
  }

  /** 0..15 levels of sky and block light at a position; `cool` is what crystals give, `block` the stronger of theirs and that of fires. */
  lightAt(x: number, y: number, z: number): { sky: number; block: number; warm: number; cool: number } {
    const c = this.chunk(x >> 5, z >> 5);
    if (!c?.light || y >= c.lightH || y < 0) return { sky: 15, block: 0, warm: 0, cool: 0 };
    const i = (((z & 31) << 5) | (x & 31)) * c.lightH + y, l = c.light[i]!, warm = l & 15, cool = c.cool ? (c.cool[i >> 1]! >> ((i & 1) * 4)) & 15 : 0;
    return { sky: l >> 4, block: Math.max(warm, cool), warm, cool };
  }

  biomeAt(x: number, z: number): number {
    const c = this.chunk(x >> 5, z >> 5);
    return c ? c.biomes[((z & 31) << 5) | (x & 31)]! : 2;
  }

  /** Highest block that stops movement in a column, or -1. */
  topSolid(x: number, z: number, trees = true): number {
    const c = this.chunk(x >> 5, z >> 5);
    if (!c) return -1;
    const o = cidx(x & 31, 0, z & 31);
    for (let y = c.maxY; y >= 0; y--) { const id = c.blocks[o + y]! & 255; if (B.SOLID[id] && (trees || !(B.IS_LEAF[id] || B.TREE_TRUNKS.has(id)))) return y; }
    return -1;
  }

  // -------------------------------------------------------------- streaming

  private rank(cx: number, cz: number) {
    const x = cx * CS + 16, z = cz * CS + 16;
    if (this.crowd) return this.crowd.reduce((d, p) => Math.min(d, (x - p.x) ** 2 + (z - p.z) ** 2), Infinity);
    return (x - this.focusX) ** 2 + (z - this.focusZ) ** 2;
  }

  request(cx: number, cz: number) {
    const k = chunkKey(cx, cz);
    if (this.chunks.has(k) || this.loading.has(k)) return;
    this.loading.add(k);
    this.pool.submit<GenResult>(
      () => ({ job: { type: 'gen', seed: this.seed, cx, cz }, transfer: [] }),
      (g) => {
        this.loading.delete(k);
        const c = new Chunk(cx, cz, g);
        const e = this.edits.get(k);
        if (e) for (const [i, v] of e) { c.blocks[i] = v; const y = i & 255; if (v && y > c.maxY) c.maxY = y; }
        this.chunks.set(k, c);
        this.lastKey = -1;
        this.onChunk(c);
      },
      () => this.rank(cx, cz) * 0.5,
    );
  }

  /** Makes sure a chunk has an up to date mesh; returns true once one exists. */
  ensureMesh(cx: number, cz: number, now: number): boolean {
    const c = this.chunks.get(chunkKey(cx, cz));
    if (!c) { this.request(cx, cz); return false; }
    c.touched = now;
    if (c.meshed !== c.version && c.building !== c.version) {
      const around: Chunk[] = [];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const n = this.chunks.get(chunkKey(cx + i, cz + j));
        if (!n) this.request(cx + i, cz + j);
        else { n.touched = now; around.push(n); }
      }
      if (around.length === 9 && !(c.building && !c.urgent)) this.build(c, around);
    }
    return c.meshed > 0;
  }

  private build(c: Chunk, around: Chunk[]) {
    c.building = c.version;
    const urgent = c.urgent, target = c.version;
    c.urgent = false;
    this.pool.submit<MeshResult>(
      () => {
        if (!this.chunks.has(chunkKey(c.cx, c.cz)) || c.building !== target) return null;
        c.building = c.version; // pick up edits made while waiting
        const v = packVolume(around), climate = c.climate.slice();
        const version = c.version;
        this.inFlight.set(chunkKey(c.cx, c.cz), version);
        return { job: { type: this.dark ? 'light' : 'mesh', seed: this.seed, cx: c.cx, cz: c.cz, H: v.H, blocks: v.blocks, climate, ...(this.dark ? {} : { laid: this.laidIn(c.cx, c.cz) }) }, transfer: [v.blocks.buffer, climate.buffer] };
      },
      (m) => {
        const k = chunkKey(c.cx, c.cz), version = this.inFlight.get(k) ?? 0;
        if (this.chunks.get(k) !== c || version < c.meshed) return;
        c.meshed = version;
        if (c.building === version) c.building = 0;
        c.light = m.light;
        c.cool = m.cool;
        c.lightH = m.H;
        this.onMesh(c, m);
      },
      () => (urgent ? -1e9 : 0) + this.rank(c.cx, c.cz),
    );
  }
  private readonly inFlight = new Map<number, number>();

  /** Drops chunks nobody has asked for recently. */
  evict(now: number, keepRadius: number, drop: (c: Chunk) => void) {
    for (const [k, c] of this.chunks) {
      if (now - c.touched < 6 || this.rank(c.cx, c.cz) < keepRadius * keepRadius) continue;
      this.chunks.delete(k);
      this.lastKey = -1;
      drop(c);
    }
  }
}
