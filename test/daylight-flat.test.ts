import { describe, expect, it } from 'vitest';
import { wishes } from '../src/cloud/api.ts';
import { start } from '../src/cloud/hills.ts';
import { HIGH, Thing, WIDE, read } from '../src/cloud/view.ts';
import { slimeChunk } from '../src/entity/comers.ts';
import type { MobKey } from '../src/entity/species.ts';
import { vista } from '../src/game/spawn.ts';
import type { FromServer } from '../src/net/wire.ts';
import { Realm } from '../src/server/realm.ts';
import { Solo } from '../src/server/solo.ts';
import * as B from '../src/world/blocks.ts';
import { CS, cidx, generateChunk } from '../src/world/gen/generate.ts';
import { nearestHold, ruinsIn } from '../src/world/gen/ruins.ts';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { Biome, FLAT_Y, SEA, Terrain, WORLD_H, newColumn } from '../src/world/gen/terrain.ts';
import { work } from '../src/world/jobs.ts';
import { lightChunk } from '../src/world/light.ts';
import { meshLod } from '../src/world/lod.ts';
import { END, HUB, NETHER } from '../src/world/realms.ts';
import { packVolume } from '../src/world/volume.ts';
import { Chunk, chunkKey } from '../src/world/world.ts';
import { Basin, Workshop } from './workshop.ts';

/** Generates and lights a real square of chunks around (cx0, cz0) into a Workshop. */
function realWorld(seed: number, cx0: number, cz0: number, radius = 2, flat = false) {
  const t = new Terrain(seed, flat), grid = new Map<number, Chunk>();
  for (let j = -radius - 1; j <= radius + 1; j++) for (let i = -radius - 1; i <= radius + 1; i++) {
    grid.set(chunkKey(cx0 + i, cz0 + j), new Chunk(cx0 + i, cz0 + j, generateChunk(t, cx0 + i, cz0 + j)));
  }
  for (let j = -radius; j <= radius; j++) for (let i = -radius; i <= radius; i++) {
    const around: Chunk[] = [];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) around.push(grid.get(chunkKey(cx0 + i + di, cz0 + j + dj))!);
    grid.get(chunkKey(cx0 + i, cz0 + j))!.shine(lightChunk(packVolume(around)));
  }
  const w = new Workshop();
  const get = (x: number, y: number, z: number) => {
    if (y < 0 || y >= WORLD_H) return 0;
    const c = grid.get(chunkKey(x >> 5, z >> 5));
    return c ? c.at(cidx(x & 31, y, z & 31)) : B.STONE;
  };
  const loaded = (x: number, z: number) => grid.has(chunkKey(x >> 5, z >> 5));
  const lightAt = (x: number, y: number, z: number) => {
    const c = grid.get(chunkKey(x >> 5, z >> 5));
    const l = c && y >= 0 && y < WORLD_H ? c.lit(((z & 31) << 5) | (x & 31), y) : 0xf00;
    const warm = (l >> 4) & 15, cool = l & 15;
    return { sky: l >> 8, block: Math.max(warm, cool), warm, cool };
  };
  const biomeAt = (x: number, z: number) => { const c = grid.get(chunkKey(x >> 5, z >> 5)); return c ? c.biomes[((z & 31) << 5) | (x & 31)]! : Biome.Meadow; };
  const topSolid = (x: number, z: number, trees = true) => {
    const c = grid.get(chunkKey(x >> 5, z >> 5));
    if (!c) return -1;
    const o = cidx(x & 31, 0, z & 31);
    for (let y = c.maxY; y >= 0; y--) { const id = c.at(o + y) & 255; if (B.SOLID[id] && (trees || !(B.IS_LEAF[id] || B.TREE_TRUNKS.has(id)))) return y; }
    return -1;
  };
  Object.assign(w.world, { terrain: t, seed, get, loaded, lightAt, biomeAt, topSolid, chunk: (cx: number, cz: number) => grid.get(chunkKey(cx, cz)) });
  return { w, t, grid };
}

describe('daylight enemy mobs', () => {
  it('zombies and skeletons flee the sun into shade or water and survive daylight', () => {
    for (const kind of ['zombie', 'skeleton'] as const) {
      const Y = 64, g = new Workshop(Y - 1), p = g.person(-20.5, Y, 0.5);
      (g.mobs.comers as unknown as { tick: unknown }).tick = () => {};
      p.creative = true;
      g.clock = 6000; g.dim = 0;
      // shade patch starting 4 blocks east
      g.world.lightAt = ((x: number) => ({ sky: x >= 4 && x <= 8 ? 6 : 15, block: 0, warm: 0, cool: 0 })) as never;
      const m = g.mobs.add(kind, 0.5, Y, 0.5);
      m.wit!.stays = true;
      g.live(400);
      expect([kind, m.dead, m.body.x >= 4 && m.body.x <= 9, m.sunlit]).toEqual([kind, false, true, false]);
      // once shaded, they stay in shade instead of wandering back out into direct sun
      g.live(400);
      expect([kind, m.dead, m.sunlit, m.burning]).toEqual([kind, false, false, false]);
    }
  });

  it('a shaded skeleton shoots arrows in daylight without stepping into the sun', () => {
    const Y = 64, g = new Workshop(Y - 1), p = g.person(-6.5, Y, 0.5);
    (g.mobs.comers as unknown as { tick: unknown }).tick = () => {};
    g.clock = 6000; g.dim = 0;
    // a 3x3 tree shadow around (2, 0)
    g.world.lightAt = ((x: number, _y: number, z: number) => ({ sky: x >= 1 && x <= 3 && z >= -1 && z <= 1 ? 8 : 15, block: 0, warm: 0, cool: 0 })) as never;
    const m = g.mobs.add('skeleton', 2.5, Y, 0.5);
    m.wit!.stays = true;
    g.live(400, () => p.body.put(-6.5, Y, 0.5));
    expect(p.hurts.length).toBeGreaterThan(2);
    expect([m.dead, m.burning, m.sunlit]).toEqual([false, false, false]);
  });

  it('open-sky night spawning works so daylight survivors exist in meadows and deserts', () => {
    const Y = 64, g = new Workshop(Y - 1, B.SAND), p = g.person(0.5, Y, 0.5);
    (g.world as unknown as { biomeAt: unknown }).biomeAt = () => Biome.Dunes;
    g.world.lightAt = () => ({ sky: 15, block: 0, warm: 0, cool: 0 }) as never;
    p.creative = true;
    g.clock = 18000; g.dim = 11;
    expect(g.mobs.comers.dark(30, Y, 0)).toBe(true);
    const seen = new Set<MobKey>();
    for (let i = 0; i < 600; i++) {
      g.tick += 4;
      g.mobs.comers.tick(p);
      for (const m of g.mobs.list) seen.add(m.kind);
    }
    expect(seen.has('mummy') || seen.has('dustbones')).toBe(true);
    // morning arrives: mummies and dustbones survive in broad daylight
    const sturdy = g.mobs.list.filter((m) => m.kind === 'mummy' || m.kind === 'dustbones' || m.kind === 'spider' || m.kind === 'witch');
    for (const m of sturdy) if (m.wit) m.wit.stays = true;
    g.clock = 6000; g.dim = 0;
    g.live(400);
    expect(sturdy.length).toBeGreaterThan(0);
    expect(sturdy.every((m) => !m.dead && !m.burning)).toBe(true);
  });

  it('hostile mobs spawn in dark overhangs and cave mouths during daylight (sky <= 7)', () => {
    const Y = 64, g = new Workshop(Y - 1), p = g.person(0.5, Y, 0.5);
    p.creative = true;
    g.clock = 6000; g.dim = 0;
    g.world.lightAt = ((x: number) => ({ sky: x > 24 ? 7 : 15, block: 0, warm: 0, cool: 0 })) as never;
    expect(g.mobs.comers.dark(30, Y, 0)).toBe(true);
    expect(g.mobs.comers.dark(10, Y, 0)).toBe(false);
    g.live(800);
    const hostiles = g.mobs.list.filter((m) => m.spec.hostile);
    expect(hostiles.length).toBeGreaterThan(0);
    expect(hostiles.every((m) => m.body.x > 20)).toBe(true);
  });

  it('tidewalkers (drowned) spawn in deep rivers and oceans during daylight', () => {
    const g = new Workshop(SEA - 8, B.SAND, new Basin(7, 80, Biome.Ocean)), p = g.person(0.5, SEA, 0.5);
    // realistic water absorption (7 blocks deep -> sky = 8)
    g.world.lightAt = (() => ({ sky: 8, block: 0, warm: 0, cool: 0 })) as never;
    p.creative = true;
    g.clock = 6000; g.dim = 0;
    for (let i = 0; i < 600; i++) { g.tick += 4; g.mobs.comers.tick(p); }
    const drowned = g.mobs.list.filter((m) => m.kind === 'tidewalker');
    expect(drowned.length).toBeGreaterThan(0);
    expect(drowned.every((m) => !m.burning)).toBe(true);
  });

  it('slimes spawn in deterministic slime chunks below y = 40 in broad daylight', () => {
    let hits = 0;
    for (let cz = 0; cz < 40; cz++) for (let cx = 0; cx < 40; cx++) if (slimeChunk(7, cx * 16, cz * 16)) hits++;
    expect(hits / 1600).toBeGreaterThan(0.06);
    expect(hits / 1600).toBeLessThan(0.14);

    const { w } = realWorld(7, 0, 0, 2, true), p = w.person(0.5, FLAT_Y, 0.5);
    p.creative = true;
    w.clock = 6000; w.dim = 0;
    w.live(1800);
    const slimes = w.mobs.list.filter((m) => m.kind === 'slime');
    expect(slimes.length).toBeGreaterThan(0);
    expect(slimes.every((m) => !m.burning && m.body.y < 40)).toBe(true);
  });
});

describe('cave darkness spawning', () => {
  it('spawns hostile mobs reliably in real dark caves even with ambient crystal glow, while torches stop them', () => {
    const t = new Terrain(7), v = vista(t), { w } = realWorld(7, v.x >> 5, v.z >> 5, 2, false);
    // locate a real pitch-dark cave floor near spawn
    let cave: [number, number, number] | null = null;
    for (let dz = -24; dz <= 24 && !cave; dz++) for (let dx = -24; dx <= 24 && !cave; dx++) {
      const x = v.x + dx, z = v.z + dz;
      for (let y = 48; y >= 28; y--) {
        if (B.OPAQUE[w.get(x, y - 1, z) & 255] && !B.SOLID[w.get(x, y, z) & 255] && !B.SOLID[w.get(x, y + 1, z) & 255] && w.world.lightAt(x, y, z).sky === 0) {
          cave = [x + 0.5, y, z + 0.5]; break;
        }
      }
    }
    expect(cave).not.toBeNull();
    const p = w.person(...cave!);
    p.creative = true;
    w.clock = 6000; w.dim = 0; // bright noon outside
    w.live(2000);
    const underground = w.mobs.list.filter((m) => m.spec.hostile && w.world.lightAt(Math.floor(m.body.x), Math.floor(m.body.y + 0.5), Math.floor(m.body.z)).sky === 0);
    expect(underground.length).toBeGreaterThan(4);
    const kinds = new Set(underground.map((m) => m.kind));
    expect(kinds.size).toBeGreaterThanOrEqual(2);

    // ambient cool crystal glow <= 7 still counts as dark; warm torch light > 0 blocks spawning
    const lit = new Workshop(20);
    lit.clock = 6000; lit.dim = 0;
    lit.world.lightAt = (() => ({ sky: 0, block: 6, warm: 0, cool: 6 })) as never;
    expect(lit.mobs.comers.dark(0, 21, 0)).toBe(true);
    lit.world.lightAt = (() => ({ sky: 0, block: 6, warm: 6, cool: 0 })) as never;
    expect(lit.mobs.comers.dark(0, 21, 0)).toBe(false);
  });
});

describe('flat world', () => {
  it('generates classic Minecraft superflat layers (bedrock, 2 dirt, grass) in plains with no trees, water, caves, or Overworld ruins', () => {
    const flat = new Terrain(7, true), normal = new Terrain(7, false), col = newColumn();
    expect(vista(flat)).toEqual({ x: 0, y: FLAT_Y, z: 0, yaw: 0 });
    for (const [cx, cz] of [[0, 0], [4, -3], [-7, 9]] as const) {
      const g = generateChunk(flat, cx, cz);
      expect(g.maxY).toBe(FLAT_Y - 1);
      for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
        const base = cidx(x, 0, z);
        expect(g.blocks[base]).toBe(B.ROOTROCK);
        expect(g.blocks[base + 1]).toBe(B.DIRT);
        expect(g.blocks[base + 2]).toBe(B.DIRT);
        expect(g.blocks[base + 3]).toBe(B.TURF);
        expect(g.blocks[base + 4]).toBe(B.AIR);
        expect(g.biomes[z * CS + x]).toBe(Biome.Meadow);
      }
      flat.sample(cx * CS + 5, cz * CS + 7, col);
      expect([col.h, col.biome, col.forest]).toEqual([FLAT_Y, Biome.Meadow, 0]);
    }
    // Overworld structures & ruins absent on flat, without polluting normal Terrain cache for the same seed
    expect(homesteadAt(flat, 0, 0)).toBeNull();
    expect(ruinsIn(flat, -2000, -2000, 2000, 2000)).toEqual([]);
    expect(nearestHold(flat, 0, 0)).toBeNull();
    expect(nearestHold(normal, 0, 0)).not.toBeNull();
    // Nether and End still generate normally on a flat world
    const nether = generateChunk(flat, HUB[NETHER] >> 5, 0), end = generateChunk(flat, HUB[END] >> 5, 0);
    expect(nether.maxY).toBeGreaterThan(100);
    expect(end.maxY).toBeGreaterThan(40);
  });

  it('builds flat LOD tiles without ocean water and isolates worker terrain cache by flat flag', () => {
    const lod = meshLod(new Terrain(7, true), 0, 0, 4);
    expect(lod.solid.quads).toBe(1);
    expect(lod.fluid.quads).toBe(0);
    expect(lod.yMax).toBeLessThanOrEqual(FLAT_Y + 2);

    const gFlat = work({ type: 'gen', id: 1, seed: 7, flat: true, cx: 0, cz: 0 }).r as { maxY: number };
    const gNorm = work({ type: 'gen', id: 2, seed: 7, flat: false, cx: 0, cz: 0 }).r as { maxY: number };
    expect(gFlat.maxY).toBe(FLAT_Y - 1);
    expect(gNorm.maxY).toBeGreaterThan(SEA - 1);
  });

  it('spawns Overworld night mobs on flat worlds without waking underground delvers or spawning magma mobs', () => {
    const { w } = realWorld(7, 0, 0, 2, true), p = w.person(0.5, FLAT_Y, 0.5);
    w.clock = 18000; w.dim = 11;
    p.creative = false;
    // walking around on flat grass at y = 4 must never trigger Delver warnings
    for (let i = 0; i < 60; i++) {
      p.body.put(0.5 + i * 0.8, FLAT_Y, 0.5);
      p.body.onGround = true;
      w.tick += 4;
      w.mobs.comers.tick(p);
    }
    expect(p.told).toEqual([]);
    expect(w.mobs.list.some((m) => m.kind === 'delver')).toBe(false);

    p.body.put(0.5, FLAT_Y, 0.5);
    p.creative = true;
    w.live(1200);
    const kinds = new Set(w.mobs.list.map((m) => m.kind));
    expect(kinds.has('zombie') || kinds.has('skeleton') || kinds.has('spider')).toBe(true);
    for (const underground of ['sootbones', 'magma_slime', 'brock', 'kindler', 'razorback', 'ember_heron', 'bat', 'delver'] as const) {
      expect(kinds.has(underground), underground).toBe(false);
    }
  });

  it('renders flat preview, validates cloud wishes, and preserves flat across Realm welcome and save', () => {
    const { spawn, view } = start(7, true), cells = read(view)!;
    expect(spawn[1]).toBe(FLAT_Y);
    expect(cells).toHaveLength(WIDE * HIGH);
    expect([...cells].some((v) => (v >> 3) === Thing.Water)).toBe(false);
    expect([...cells].some((v) => (v >> 3) === Thing.Grass)).toBe(true);

    expect(wishes({ name: 'Plains', flat: true })).toMatchObject({ name: 'Plains', flat: true });
    expect('flat' in wishes({ name: 'Hills' })).toBe(false);

    const pool = new Solo(), realm = new Realm(pool, { name: 'Flatland', seed: 7, flat: true, mode: 'creative', peaceful: false, duel: false, most: 4 });
    expect(realm.spawn[1]).toBe(FLAT_Y);
    expect(realm.save().flat).toBe(true);
    const heard: FromServer[] = [];
    realm.enter('Fern', { backlog: 0, ping: -1, me: 'test', probe: () => Promise.resolve(true), close: () => {}, send: (d) => { if (typeof d === 'string') heard.push(JSON.parse(d) as FromServer); } });
    const welcome = heard.find((m) => m[0] === 'welcome')![1] as { flat?: boolean; spawn: number[] };
    expect(welcome.flat).toBe(true);
    expect(welcome.spawn[1]).toBe(FLAT_Y);
    pool.dispose();
  });
});
