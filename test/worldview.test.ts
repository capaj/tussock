import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WorldView } from '../src/render/worldview.ts';
import type { MeshResult } from '../src/world/mesher.ts';
import { World, chunkKey, type Chunk } from '../src/world/world.ts';

/** The real bookkeeping of world and view, with chunks and meshes that are ready at once and empty. */
function setup() {
  const none = { quads: 0 }, detail = { count: 0 }, chunks = new Map();
  let built = 0;
  const world = Object.assign(Object.create(World.prototype), {
    chunks, focusX: 0, focusZ: 0, lastKey: -1, wanted: [],
    pool: { submit: (_job: unknown, done: (r: unknown) => void) => done({ yMin: 0, yMax: 1, solid: none, fluid: none }) },
    request(cx: number, cz: number) { const k = chunkKey(cx, cz); if (!chunks.has(k)) chunks.set(k, { cx, cz, version: 1, meshed: 0, building: 0, urgent: false, touched: 0 }); },
    build(this: World, c: Chunk) { built++; c.meshed = c.version; c.building = 0; this.onMesh(c, { yMin: 0, yMax: 1, surfaceQuads: 0, grass: detail, leaves: detail, plants: detail, sea: detail, seaTop: new Uint8Array(16), emitters: new Float32Array(0), solid: none, fluid: none } as unknown as MeshResult); },
  }) as World;
  const view = new WorldView(world, {} as WebGL2RenderingContext), eye = new THREE.Vector3(0, 70, 0);
  let now = 1;
  return {
    view, chunks, get built() { return built; },
    /** Stands somewhere for some seconds. */
    stay(x: number, seconds: number) { eye.x = x; for (let i = 0; i < seconds * 4; i++) { now += 0.25; view.update(eye, now, 1e9); if (i % 8 === 7) view.collect(); } },
    /** The coarse tiles, which have no grass, next to the player. */
    bare(x: number) { return view.active.filter((t) => t.level > 0 && x > t.x - 100 && x < t.x + t.span + 100 && t.z < 100 && t.z + t.span > -100).length; },
  };
}

describe('the view of the world', () => {
  it('shows everything near the player in full detail', () => {
    const s = setup();
    s.stay(16, 3);
    expect(s.view.active.length).toBeGreaterThan(50);
    expect(s.bare(16)).toBe(0);
  });
  it('brings the grass back when somebody returns to a place that is still in memory', () => {
    const s = setup();
    s.stay(16, 3);
    s.stay(16 + s.view.near + 60, 14); // far enough to put the tiles away, not far enough to forget the chunks
    expect(s.chunks.has(chunkKey(0, 0))).toBe(true);
    s.stay(16, 3);
    expect(s.bare(16)).toBe(0);
  });
  it('does not build anything twice while nothing changes', () => {
    const s = setup();
    s.stay(16, 3);
    const n = s.built;
    s.stay(16, 20);
    expect(s.built).toBe(n);
  });
});
