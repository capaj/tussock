import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Mover, fluidLevel, sense } from '../src/game/physics.ts';
import { shelters } from '../src/game/weather.ts';
import { seaDetailed, Vegetation } from '../src/render/detail.ts';
import { G } from '../src/render/globals.ts';
import { buildSea } from '../src/render/plants.ts';
import type { FrameInfo } from '../src/render/engine.ts';
import type { Tile } from '../src/render/worldview.ts';
import * as B from '../src/world/blocks.ts';
import { CS, generateChunk } from '../src/world/gen/generate.ts';
import { Biome, SEA, Terrain, newColumn } from '../src/world/gen/terrain.ts';
import { PAD, PW } from '../src/world/light.ts';
import { meshChunk } from '../src/world/mesher.ts';
import { Workshop } from './workshop.ts';

function padded(H: number, fill: (x: number, y: number, z: number) => number) {
  const blocks = new Uint16Array(PW * PW * H);
  for (let z = -PAD; z < CS + PAD; z++) for (let x = -PAD; x < CS + PAD; x++) {
    const o = ((z + PAD) * PW + x + PAD) * H;
    for (let y = 0; y < H; y++) blocks[o + y] = fill(x, y, z);
  }
  return { blocks, H, cx: 0, cz: 0, climate: new Uint8Array(CS * CS).fill(128), seed: 1 };
}

describe('underwater flora', () => {
  it('generates seagrass, stacked kelp and corals naturally on submerged seabeds', () => {
    const terrain = new Terrain(19), col = newColumn();
    const oceanChunks: [number, number][] = [];
    for (let cz = -30; cz <= 30 && oceanChunks.length < 24; cz += 2) {
      for (let cx = -30; cx <= 30 && oceanChunks.length < 24; cx += 2) {
        const c = terrain.sample(cx * CS + 16, cz * CS + 16, col);
        if (c.biome === Biome.Ocean || c.h < SEA - 3) oceanChunks.push([cx, cz]);
      }
    }
    expect(oceanChunks.length).toBeGreaterThan(8);

    let seagrass = 0, kelp = 0, tallKelp = 0, coral = 0, pickles = 0;
    const coralKinds = new Set<number>(), seagrassKinds = new Set<number>();
    for (const [cx, cz] of oceanChunks) {
      const g = generateChunk(terrain, cx, cz);
      for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
        const base = ((z << 5) | x) << 8;
        for (let y = 1; y < SEA; y++) {
          const v = g.blocks[base + y]!, id = v & 255;
          if (!B.UNDERWATER[id]) continue;
          const below = g.blocks[base + y - 1]! & 255, above = g.blocks[base + y + 1]! & 255;
          // every underwater plant sits on solid seabed (or kelp below) and stays below sea level
          expect(y).toBeLessThan(SEA);
          if (id === B.KELP) {
            expect(below === B.KELP || B.OPAQUE[below] === 1).toBe(true);
            // kelp always stops below the water surface
            expect(B.WET[above] === 1 || above === B.ICE).toBe(true);
            kelp++;
            if (below === B.KELP) tallKelp++;
          } else {
            expect(B.OPAQUE[below]).toBe(1);
            if (id === B.SEAGRASS) { seagrass++; seagrassKinds.add(v >> 8); }
            if (id === B.CORAL) { coral++; coralKinds.add(v >> 8); if ((v >> 8) === 5) pickles++; }
          }
        }
        // never generated in open dry air above sea level
        for (let y = SEA; y < g.maxY; y++) expect(B.UNDERWATER[g.blocks[base + y]! & 255]).toBe(0);
      }
    }
    expect(seagrass).toBeGreaterThan(40);
    expect(seagrassKinds.size).toBeGreaterThanOrEqual(2);
    expect(kelp).toBeGreaterThan(20);
    expect(tallKelp).toBeGreaterThan(10);
    expect(coral).toBeGreaterThan(5);
    expect(coralKinds.size).toBeGreaterThanOrEqual(2);
    expect(pickles).toBeGreaterThan(0);
  });

  it('builds both full-detail and much lower-poly sea flora meshes', () => {
    const full = buildSea(false), low = buildSea(true);
    const keys = ['seagrass0', 'seagrass1', 'seagrass2', 'kelp', 'coral0', 'coral1', 'coral2', 'coral3', 'coral4', 'coral5'];
    let fullTris = 0, lowTris = 0;
    for (const k of keys) {
      const f = full.get(k), l = low.get(k);
      expect(f, `full ${k}`).toBeDefined();
      expect(l, `low ${k}`).toBeDefined();
      const ft = f!.idx.length / 3, lt = l!.idx.length / 3;
      expect(lt).toBeGreaterThan(4);
      expect(lt, `${k} low-poly should have far fewer triangles than full`).toBeLessThan(ft * 0.45);
      fullTris += ft;
      lowTris += lt;
    }
    expect(lowTris).toBeLessThan(fullTris * 0.25);

    // Sea pickle contains bioluminescent Part.Glow (6) vertices
    const pickle = full.get('coral5')!;
    let glowVerts = 0;
    for (let i = 3; i < pickle.col.length; i += 4) if (pickle.col[i] === 6) glowVerts++;
    expect(glowVerts).toBeGreaterThan(0);
  });

  it('meshes underwater flora without air pockets, tracks seaTop and kelp stack height, and lights sea pickles', () => {
    // 5-block deep water column (y = 20..24) over sand (y = 19) with seagrass, 3-tall kelp, and a sea pickle
    const m = meshChunk(padded(32, (x, y, z) => {
      if (y < 20) return B.SAND;
      if (y <= 24) {
        if (x === 4 && z === 4 && y === 20) return B.SEAGRASS;
        if (x === 5 && z === 4 && y >= 20 && y <= 22) return B.voxel(B.KELP, (y === 22 ? 1 : 0) | (y === 20 ? 2 : 0));
        if (x === 6 && z === 4 && y === 20) return B.voxel(B.CORAL, 5);
        return B.WATER;
      }
      return B.AIR;
    }));
    // Water surface is a clean 32x32 sheet at y = 24 with ZERO underwater air-pocket walls around the flora
    expect(m.fluid.quads).toBe(CS * CS);
    // 1 seagrass + 3 kelp + 1 coral = 5 sea instances, 0 land plant instances
    expect(m.plants.data.length).toBe(0);
    expect(m.sea.data.length / 4).toBe(5);
    // Tile 0 (x 0..7, z 0..7) records the water surface at y = 25 (top of y = 24 water)
    expect(m.seaTop[0]).toBe(25);
    expect(m.seaTop[1]).toBe(0);

    // Check kelp heightBelow packing (bits 3..6 of st) for y = 20, 21, 22
    const kelpHeights: number[] = [];
    for (let i = 0; i < m.sea.data.length; i += 4) {
      const c = m.sea.data[i + 2]!;
      if ((c & 255) === B.KELP) kelpHeights.push(((c >> 8) >> 3) & 15);
    }
    expect(kelpHeights.sort((a, b) => a - b)).toEqual([0, 1, 2]);

    // Sea pickle emits cool light (packed 2 nibbles per byte in m.cool)
    expect(m.cool).not.toBeNull();
    const ci = (4 * 32 + 6) * 32 + 20;
    const pickleCool = (m.cool![ci >> 1]! >> ((ci & 1) * 4)) & 15;
    expect(pickleCool).toBe(9);

    // 1-block-deep water with seagrass still emits the top water surface quad seamlessly
    const shallow = meshChunk(padded(32, (x, y, z) => {
      if (y < 20) return B.SAND;
      if (y === 20) return x === 4 && z === 4 ? B.SEAGRASS : B.WATER;
      return B.AIR;
    }));
    expect(shallow.fluid.quads).toBe(CS * CS);
    expect(shallow.seaTop[0]).toBe(21);
  });

  it('switches underwater flora between full detail and low-poly based on submersion, height above water and distance', () => {
    const lod = { under: 24, surface: 8, near: 20 };
    // Underwater: full detail nearby, low-poly far
    expect(seaDetailed(55, true, 63, 10, lod)).toBe(true);
    expect(seaDetailed(55, true, 63, 30, lod)).toBe(false);
    // Close to water surface: full detail nearby, low-poly far
    expect(seaDetailed(65, false, 63, 12, lod)).toBe(true);
    expect(seaDetailed(65, false, 63, 25, lod)).toBe(false);
    // High above water (e.g. on a cliff or flying): always low-poly even directly overhead
    expect(seaDetailed(78, false, 63, 15, lod)).toBe(false);
    expect(seaDetailed(90, false, 63, 28, lod)).toBe(false);

    // Verify Vegetation.update actually routes tile instances into full vs low-poly batches
    const veg = new Vegetation(1);
    const mesh = meshChunk(padded(32, (x, y, z) => (y < 20 ? B.SAND : y <= 24 ? (x === 4 && z === 4 && y === 20 ? B.SEAGRASS : B.WATER) : B.AIR)));
    const tile = { level: 0, x: 0, z: 0, span: 32, yMin: mesh.yMin, yMax: mesh.yMax, chunk: {} as Tile['chunk'], grass: mesh.grass, leaves: mesh.leaves, plants: mesh.plants, sea: mesh.sea, seaTop: mesh.seaTop } as unknown as Tile;
    // Wide-open frustum planes (all boxes inside)
    const planes = new Float64Array(24);
    for (let i = 0; i < 6; i++) { planes[i * 4] = 0; planes[i * 4 + 1] = 0; planes[i * 4 + 2] = 0; planes[i * 4 + 3] = 1e6; }
    const origin = new THREE.Vector3();
    const runAt = (eye: THREE.Vector3, submerged: boolean) => {
      G.uSubmerged.value = submerged ? 1 : 0;
      veg.update({ eye, origin, planes, view: { visible: [tile] } } as unknown as FrameInfo);
      const seen = (veg as unknown as { seen: { sea: Map<string, { n: number }>; seaAfar: Map<string, { n: number }> } }).seen;
      const fullCount = [...seen.sea.values()].reduce((s, b) => s + b.n, 0);
      const lowCount = [...seen.seaAfar.values()].reduce((s, b) => s + b.n, 0);
      return { fullCount, lowCount };
    };

    // Underwater nearby -> full detail
    expect(runAt(new THREE.Vector3(4, 22, 4), true)).toEqual({ fullCount: 1, lowCount: 0 });
    // Just above water surface nearby -> full detail
    expect(runAt(new THREE.Vector3(4, 27, 4), false)).toEqual({ fullCount: 1, lowCount: 0 });
    // High above the water (20 blocks above seaTop = 25) -> low-poly
    expect(runAt(new THREE.Vector3(4, 45, 4), false)).toEqual({ fullCount: 0, lowCount: 1 });
    // Far across the water surface (35m away) -> low-poly
    expect(runAt(new THREE.Vector3(39, 27, 4), false)).toEqual({ fullCount: 0, lowCount: 1 });
    G.uSubmerged.value = 0;
  });

  it('keeps underwater physics, waterlogged breaking, shelter, water flow and kelp growth working seamlessly', () => {
    const g = new Workshop(10, B.SAND);
    // Build a walled 6-deep water tank above y = 10
    for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) {
      g.world.set(x, 10, z, B.SAND);
      const wall = Math.abs(x) === 4 || Math.abs(z) === 4;
      for (let y = 11; y <= 16; y++) g.world.set(x, y, z, wall ? B.STONE : B.WATER);
    }
    g.world.set(0, 11, 0, B.SEAGRASS);
    g.world.set(1, 11, 0, B.voxel(B.KELP, 2));
    g.world.set(1, 12, 0, B.voxel(B.KELP, 1));
    g.world.set(-1, 11, 0, B.voxel(B.CORAL, 5));

    // Swimming through underwater flora keeps body.wet > 0 and full water height
    const m = new Mover(0.6, 1.8);
    m.put(0.5, 11.1, 0.5);
    sense(g.get, m);
    expect(m.wet).toBeGreaterThan(1.5);
    expect(fluidLevel(g.get, 0, 11, 0, g.get(0, 11, 0))).toBe(1);

    // Rain/snow considers underwater flora sheltered
    expect(shelters(B.SEAGRASS)).toBe(true);
    expect(shelters(B.KELP)).toBe(true);
    expect(shelters(B.voxel(B.CORAL, 5))).toBe(true);

    // Flowing water does not wash away underwater flora
    g.live(15);
    expect(g.get(0, 11, 0) & 255).toBe(B.SEAGRASS);
    expect(g.get(1, 11, 0) & 255).toBe(B.KELP);
    expect(g.get(1, 12, 0) & 255).toBe(B.KELP);
    expect(g.get(-1, 11, 0) & 255).toBe(B.CORAL);

    // Bone meal grows kelp taller underwater and grows flora on submerged sand
    expect(g.sim.nourish(1, 12, 0)).toBe(true);
    expect(g.get(1, 13, 0) & 255).toBe(B.KELP);
    expect(g.sim.nourish(2, 10, 2)).toBe(true);
    let sprouted = 0;
    for (let z = -1; z <= 3; z++) for (let x = -1; x <= 3; x++) if (B.UNDERWATER[g.get(x, 11, z) & 255]) sprouted++;
    expect(sprouted).toBeGreaterThan(3);

    // Breaking underwater flora restores B.WATER (never air) and drops the right item
    g.breakBlock(-1, 11, 0, { drops: true });
    expect(g.get(-1, 11, 0)).toBe(B.WATER);
    expect(g.things.drops.some((d) => d.s.key === 'coral_5')).toBe(true);

    // Breaking bottom kelp cascades up the stack and leaves water everywhere
    g.breakBlock(1, 11, 0, { drops: true });
    g.live(4);
    expect(g.get(1, 11, 0)).toBe(B.WATER);
    expect(g.get(1, 12, 0)).toBe(B.WATER);
    expect(g.get(1, 13, 0)).toBe(B.WATER);

    // Opening a side wall next to a waterlogged plant lets water flow out while keeping the plant intact
    g.world.set(3, 11, 0, B.SEAGRASS);
    g.world.set(4, 11, 0, B.AIR);
    g.live(10);
    expect(g.get(3, 11, 0) & 255).toBe(B.SEAGRASS);
    expect(g.get(4, 11, 0) & 255).toBe(B.WATER);
  });
});
