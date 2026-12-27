import { describe, expect, it } from 'vitest';
import { item } from '../src/game/items.ts';
import { hoardAt } from '../src/game/loot.ts';
import { travel } from '../src/game/physics.ts';
import * as B from '../src/world/blocks.ts';
import { cidx, generateChunk } from '../src/world/gen/generate.ts';
import { directions, VAULT } from '../src/world/gen/pyramids.ts';
import { findings, ruinsIn } from '../src/world/gen/ruins.ts';
import { BIOME_NAMES, Biome, Terrain, newColumn } from '../src/world/gen/terrain.ts';
import { work } from '../src/world/jobs.ts';
import type { LodResult } from '../src/world/lod.ts';
import { HUB } from '../src/world/realms.ts';
import { chunkKey } from '../src/world/world.ts';
import { Land, Workshop } from './workshop.ts';

const t = new Terrain(7);
const biome = (x: number, z: number) => t.sample(x + 0.5, z + 0.5, newColumn()).biome;

it('grows all forty new landscapes in real overworld chunks with their own ground and plants', () => {
  const seen = new Set<number>();
  for (let z = -4000; z <= 4000; z += 80) for (let x = -4000; x <= 4000; x += 80) {
    const b = biome(x, z);
    if (b <= Biome.End || seen.has(b)) continue;
    const { blocks, biomes } = generateChunk(t, x >> 5, z >> 5);
    expect(biomes[(z & 31) * 32 + (x & 31)]).toBe(b);
    seen.add(b);
    if (b === Biome.LavenderField) expect(blocks.includes(B.voxel(B.FLOWER, 6))).toBe(true);
    if (b === Biome.VolcanicPlains) expect(blocks.includes(B.BASALT)).toBe(true);
    if (b === Biome.RedwoodForest) {
      let run = 0, tallest = 0;
      for (const v of blocks) {
        run = B.TREE_TRUNKS.has(v & 255) ? run + 1 : 0;
        tallest = Math.max(run, tallest);
      }
      expect(tallest).toBeGreaterThan(21);
    }
  }
  expect(new Set([...seen].map((id) => BIOME_NAMES[id])).size).toBe(40);
  expect(item('flower_6').voxel).toBe(B.voxel(B.FLOWER, 6));
  expect(B.POTTED[7]).toBe('oak_sapling');
  expect(B.POTTED[16]).toBe('flower_6');
});

const pyramids = ruinsIn(t, -3500, -3500, 3500, 3500, 'pyramid');
const world = (terrain: Terrain) => {
  const w = new Workshop(10, B.STONE, new Land(terrain.seed));
  Object.assign(w.world, { terrain });
  return w;
};

describe('desert pyramids', () => {
  it('places them only in deserts, with a walkable door and four accessible chests across chunk boundaries', () => {
    const deserts = new Set(pyramids.map((q) => biome(q.x, q.z)));
    expect(deserts).toEqual(new Set([Biome.Dunes, Biome.ColdDesert, Biome.LushDesert]));
    for (const x of HUB.slice(1)) expect(ruinsIn(t, x - 900, -900, x + 900, 900, 'pyramid')).toEqual([]);
    const w = world(t);
    for (let f = 0; f < 4; f++) {
      const q = pyramids.find((p) => p.plan === f && (p.x0 >> 5 !== p.x1 >> 5 || p.z0 >> 5 !== p.z1 >> 5))!;
      const [dx, dz] = directions[f]!;
      for (let r = 0; r <= 15; r++) {
        const x = q.x + dx * r, z = q.z + dz * r;
        expect(w.id(x, q.y, z)).toBe(B.AIR);
        expect(w.id(x, q.y + 1, z)).toBe(B.AIR);
        expect(B.SOLID[w.id(x, q.y - 1, z)]).toBe(1);
      }
      const { chests } = findings(t, q);
      expect(chests).toHaveLength(4);
      for (const { x, y, z } of chests) {
        expect(w.id(x, y, z)).toBe(B.CRATE);
        expect(hoardAt(t, x, y, z)).toBe('pyramid');
        const [fx, fz] = directions[w.state(x, y, z)]!;
        expect([x + 3 * fx, y, z + 3 * fz]).toEqual([q.x, q.y + VAULT, q.z]);
        expect([w.id(x, y + 1, z), w.id(x + fx, y, z + fz)]).toEqual([B.AIR, B.AIR]);
        expect(w.sim.crate(x, y, z).filter(Boolean).length).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('lets a player loot the chamber and climb back out, and remembers empty chests', () => {
    const w = world(t), q = pyramids.find((p) => p.plan === 2)!;
    const x = q.x - 2, z = q.z + 2, y = q.y + VAULT;
    expect(w.id(x, q.y - 1, z)).toBe(B.TRAPDOOR);
    for (let k = y; k < q.y - 1; k++) {
      expect(w.id(x, k, z)).toBe(B.LADDER);
      expect(w.sim.supported(x, k, z, w.get(x, k, z))).toBe(true);
    }
    const p = w.person(x + 0.5, y, z + 0.5);
    w.run(5);
    expect(w.id(q.x, y - 2, q.z)).toBe(B.BLAST_KEG);
    const c = findings(t, q).chests[0]!, loot = w.sim.crate(c.x, c.y, c.z);
    expect(loot.some(Boolean)).toBe(true);
    loot.fill(null);
    const later = world(t);
    later.sim.restore(JSON.parse(JSON.stringify(w.sim.save())));
    expect(later.sim.crate(c.x, c.y, c.z).some(Boolean)).toBe(false);
    w.world.set(x, q.y - 1, z, w.get(x, q.y - 1, z) | 0x400);
    for (let i = 0; i < 100 && p.body.y < q.y; i++) travel(w.get, p.body, { wx: 0, wz: 0, speed: 0.1, air: 0.02, jump: true, sneak: false, step: 0.6 });
    expect(p.body.y).toBeGreaterThanOrEqual(q.y);
  });

  it('triggers the buried kegs on the center plate and can be disarmed', () => {
    const { x, y: top, z } = pyramids[0]!, y = top + VAULT;
    for (const disarmed of [true, false]) {
      const w = world(t);
      expect(w.id(x, y, z)).toBe(B.STONE_PLATE);
      if (disarmed) w.put(x, y, z, B.AIR);
      w.person(x + 0.5, y, z + 0.5);
      w.run(100);
      expect(w.heard.includes('fuse')).toBe(!disarmed);
      expect(w.id(x, y - 2, z)).toBe(disarmed ? B.BLAST_KEG : B.AIR);
    }
  });

  it('omits a retired pyramid from distant terrain, even when a worker switches worlds', () => {
    const { x, z, key } = pyramids[0]!;
    const quads = (without: string[]) => (work({ type: 'lod', id: 1, seed: 7, x: x - 256, z: z - 256, size: 16, without }).r as LodResult).solid.quads;
    const visible = quads([]);
    expect(quads([key])).toBeLessThan(visible);
    expect(quads([])).toBe(visible);
  });

  it('keeps new pyramids off older builds without erasing ones players have explored', () => {
    const q = pyramids[0]!;
    for (const old of [true, false]) {
      const terrain = new Terrain(7), w = world(terrain);
      w.world.edits.set(chunkKey(q.x >> 5, q.z >> 5), new Map([[cidx(q.x & 31, q.y, q.z & 31), B.OAK_PLANKS]]));
      w.sim.gates.restore(old ? { ways: [], without: [], towns: true } : w.sim.gates.save());
      expect(terrain.without.has(q.key)).toBe(old);
      expect(ruinsIn(terrain, q.x, q.z, q.x, q.z, 'pyramid')).toHaveLength(old ? 0 : 1);
    }
  });
});
