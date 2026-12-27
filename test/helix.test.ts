import { describe, expect, it } from 'vitest';
import { wishes } from '../src/cloud/api.ts';
import { start } from '../src/cloud/hills.ts';
import { HIGH, Thing, WIDE, read } from '../src/cloud/view.ts';
import { ITEMS, RECIPES } from '../src/game/items.ts';
import { WARES } from '../src/game/joiner.ts';
import { finder, shelved } from '../src/game/lookup.ts';
import { rests, solidBoxes } from '../src/game/physics.ts';
import { vista } from '../src/game/spawn.ts';
import type { FromServer } from '../src/net/wire.ts';
import { Realm } from '../src/server/realm.ts';
import { Solo } from '../src/server/solo.ts';
import * as B from '../src/world/blocks.ts';
import * as F from '../src/world/furniture.ts';
import { cidx, generateChunk } from '../src/world/gen/generate.ts';
import { HELIX_FOOTPRINTS, HELIX_SPAWN } from '../src/world/gen/helix/layout.ts';
import { HELIX_Y } from '../src/world/gen/helix/palette.ts';
import { nearestHold, ruinsIn } from '../src/world/gen/ruins.ts';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { Biome, SEA, Terrain, newColumn } from '../src/world/gen/terrain.ts';
import { work } from '../src/world/jobs.ts';
import { meshLod } from '../src/world/lod.ts';
import { MODERN_PIECES, MODERN_TALL_PIECES } from '../src/world/modern.ts';
import { END, HUB, NETHER } from '../src/world/realms.ts';

function blockAt(t: Terrain, cache: Map<string, Uint16Array>, x: number, y: number, z: number): number {
  const cx = x >> 5, cz = z >> 5, key = `${cx}:${cz}`;
  let blocks = cache.get(key);
  if (!blocks) {
    blocks = generateChunk(t, cx, cz).blocks;
    cache.set(key, blocks);
  }
  return blocks[cidx(x & 31, y, z & 31)]!;
}

describe("Helix's Town world", () => {
  it('generates the Helix town terrain, roads, coastal bay, and all iconic landmarks cleanly', () => {
    const t = new Terrain(7, 'helix');
    expect(t.kind).toBe('helix');
    expect(t.helix).toBe(true);
    expect(t.flat).toBe(false);

    const spawn = vista(t);
    expect(spawn).toEqual(HELIX_SPAWN);

    const cache = new Map<string, Uint16Array>();
    const at = (x: number, y: number, z: number) => blockAt(t, cache, x, y, z);

    // Spawn stands on clear open black asphalt crossroads at HELIX_Y
    expect(at(spawn.x, HELIX_Y - 1, spawn.z)).toBe(B.voxel(B.SLATE, 1));
    expect(at(spawn.x, HELIX_Y, spawn.z)).toBe(B.AIR);
    expect(at(spawn.x, HELIX_Y + 1, spawn.z)).toBe(B.AIR);

    // 1. Helix's Blue Modern Villa (cyan walls + front door + cantilevered 2nd floor + indoor glowing aqua floor)
    expect(at(0, HELIX_Y, 1)).toBe(B.voxel(B.DOOR, 2));
    expect(at(0, HELIX_Y + 3, 1)).toBe(B.voxel(B.WOOL, 5));
    expect(at(-12, HELIX_Y + 8, 3)).toBe(B.voxel(B.FUNGUS, 3));
    expect(at(2, HELIX_Y - 1, 11)).toBe(B.AURORITE_BLOCK);

    // 2. Helix's Backyard Swimming Pool (water basin + oak sun deck + hedges)
    expect(at(-2, HELIX_Y - 1, -11)).toBe(B.WATER);
    expect(at(-10, HELIX_Y - 1, -11)).toBe(B.OAK_PLANKS);
    expect(at(-12, HELIX_Y, -11)).toBe(B.voxel(B.OAK_LEAVES, 1));

    // 3. Secret Underground Underwater Glass Aquarium Bunker beneath Helix's house
    expect(at(0, 55, 13)).toBe(B.voxel(B.LADDER, 0));
    expect(at(0, 54, 8)).toBe(B.SAND);
    expect(at(0, 55, 8)).toBe(B.AIR);
    expect(at(0, 59, 8)).toBe(B.GLASS);
    expect(at(0, 60, 8)).toBe(B.WATER);
    expect(at(0, 55, 11)).toBe(B.voxel(B.IRON_DOOR, 2));

    // 4. White Suburban House on 4-tier stepped green hill + checkered floor + white roof
    expect(at(-12, HELIX_Y, -31)).toBe(B.TURF);
    expect(at(0, HELIX_Y + 3, -40)).toBe(B.SNOW);
    expect(at(0, HELIX_Y + 15, -41)).toBe(B.SNOW);

    // 5. Pink Hello Kitty House + Giant Pixel Pizza Slice on roof
    expect(at(25, HELIX_Y + 5, -11)).toBe(B.voxel(B.WOOL, 3));
    expect(at(27, HELIX_Y + 20, 0)).not.toBe(B.AIR);

    // 6. Bank with Gold vault & $ sign
    expect(at(73, HELIX_Y, -1)).toBe(B.voxel(B.IRON_BLOCK, 1));
    expect(at(59, HELIX_Y + 11, 2)).toBe(B.voxel(B.IRON_BLOCK, 1));

    // 7 & 8. Red Sunglasses House & Giant Red Mushroom House
    expect(at(-21, HELIX_Y + 7, 5)).toBe(B.voxel(B.GLASS, 1));
    expect(at(-32, HELIX_Y + 13, -10)).toBe(B.SNOW);

    // 9 & 10. IKEA Store & TOY Store
    expect(at(-70, HELIX_Y + 14, 10)).toBe(B.COMB_BLOCK);
    expect(at(-100, HELIX_Y + 15, 12)).toBe(B.voxel(B.WOOL, 6));

    // 11. Giant Mario Head House
    expect(at(-33, HELIX_Y + 11, -29)).toBe(B.voxel(B.FUNGUS, 2)); // protruding red cap brim
    expect(at(-33, HELIX_Y + 7, -28)).toBe(B.OCHRE); // protruding 3D nose

    // 12, 13 & 14. Dark Blackstone Castle (with gold stripe), Skyscraper & POLICE Station
    expect(at(23, HELIX_Y + 5, -41)).toBe(B.voxel(B.IRON_BLOCK, 1));
    expect(at(65, HELIX_Y + 60, -54)).not.toBe(B.AIR);
    expect(at(34, HELIX_Y + 10, -68)).toBe(B.voxel(B.WOOL, 6));

    // 15, 16 & 17. Red Barn, Giant Treehouse & Tall Rainbow LEGO Tower
    expect(at(-4, HELIX_Y + 4, -85)).toBe(B.voxel(B.FUNGUS, 2));
    expect(at(0, HELIX_Y + 30, -109)).toBe(B.PINE_LOG);
    expect(at(0, HELIX_Y + 55, -109)).toBe(B.voxel(B.OAK_LEAVES, 1));
    expect(at(-33, HELIX_Y + 40, -76)).toBe(B.voxel(B.FUNGUS, 3));

    // 18, 19, 20 & 21. Haunted Mansion, ŠKOLA School + Czech flag, Red Brick School & Chest Cottage
    expect(at(-86, HELIX_Y + 10, -41)).toBe(B.voxel(B.GLASS, 3));
    expect(at(-63, HELIX_Y + 19, -74)).toBe(B.voxel(B.WOOL, 6)); // Czech flag blue wedge
    expect(at(-74, HELIX_Y + 10, -98)).toBe(B.ASHLAR); // Red Brick School stone tower
    expect(at(-32, HELIX_Y + 2, -103)).toBe(B.SNOW); // Giant chest latch inside Chest Cottage

    // 22. GYM & Pirate Ship anchored in the Southern Ocean Bay
    expect(at(70, HELIX_Y + 6, -34)).toBe(B.voxel(B.WOOL, 7));
    expect(at(2, SEA - 1, 44)).toBe(B.WATER);
    expect(at(2, SEA + 10, 56)).toBe(B.PINE_LOG); // Pirate ship main mast
    expect(at(4, SEA + 12, 56)).not.toBe(B.AIR); // Pirate ship Jolly Roger sail

    // Overworld ruins/homesteads suppressed; Nether and End still work
    expect(homesteadAt(t, 0, 0)).toBeNull();
    expect(ruinsIn(t, -2000, -2000, 2000, 2000)).toEqual([]);
    expect(nearestHold(t, 0, 0)).toBeNull();
    expect(generateChunk(t, HUB[NETHER] >> 5, 0).maxY).toBeGreaterThan(100);
    expect(generateChunk(t, HUB[END] >> 5, 0).maxY).toBeGreaterThan(40);

    // Coastal bay & outer countryside sampling
    const col = newColumn();
    t.sample(0, 52, col);
    expect(col.biome).toBe(Biome.Ocean);
    expect(col.h).toBeLessThan(SEA);
    t.sample(0, -10, col);
    expect(col.h).toBe(HELIX_Y);
    expect(col.biome).toBe(Biome.Meadow);
  });

  it('builds distant LOD with Helix skyline silhouettes and isolates worker terrain cache', () => {
    expect(HELIX_FOOTPRINTS.length).toBeGreaterThanOrEqual(20);
    const lod = meshLod(new Terrain(7, 'helix'), -128, -128, 8);
    expect(lod.solid.quads).toBeGreaterThan(200);
    expect(lod.fluid.quads).toBeGreaterThan(0);
    expect(lod.yMax).toBeGreaterThan(HELIX_Y + 40);

    const gHelix = work({ type: 'gen', id: 1, seed: 7, helix: true, cx: 0, cz: 0 }).r as { maxY: number };
    const gFlat = work({ type: 'gen', id: 2, seed: 7, flat: true, cx: 0, cz: 0 }).r as { maxY: number };
    const gNorm = work({ type: 'gen', id: 3, seed: 7, cx: 0, cz: 0 }).r as { maxY: number };
    expect(gHelix.maxY).toBeGreaterThan(HELIX_Y + 10);
    expect(gFlat.maxY).toBe(3);
    expect(gNorm.maxY).toBeGreaterThan(SEA - 1);
  });

  it('renders Helix cloud preview, validates wishes, and preserves helix across Realm welcome and save', () => {
    const { spawn, view } = start(7, 'helix'), cells = read(view)!;
    expect(spawn[1]).toBe(HELIX_Y);
    expect(cells).toHaveLength(WIDE * HIGH);
    expect([...cells].some((v) => (v >> 3) === Thing.Wall || (v >> 3) === Thing.Roof)).toBe(true);

    expect(wishes({ name: "Helix's Town", helix: true })).toMatchObject({ name: "Helix's Town", helix: true });
    expect('helix' in wishes({ name: 'Hills' })).toBe(false);

    const pool = new Solo(), realm = new Realm(pool, { name: "Helix's Town", seed: 7, helix: true, mode: 'creative', peaceful: false, duel: false, most: 4 });
    expect(realm.spawn[1]).toBe(HELIX_Y);
    expect(realm.save().helix).toBe(true);
    const heard: FromServer[] = [];
    realm.enter('Fern', { backlog: 0, ping: -1, me: 'test', probe: () => Promise.resolve(true), close: () => {}, send: (d) => { if (typeof d === 'string') heard.push(JSON.parse(d) as FromServer); } });
    const welcome = heard.find((m) => m[0] === 'welcome')![1] as { helix?: boolean; spawn: number[] };
    expect(welcome.helix).toBe(true);
    expect(welcome.spawn[1]).toBe(HELIX_Y);
    pool.dispose();
  });

  it("accurately furnishes every room of Helix's Blue Modern Villa with custom modern interior blocks", () => {
    const t = new Terrain(7, 'helix'), cache = new Map<string, Uint16Array>();
    const at = (x: number, y: number, z: number) => blockAt(t, cache, x, y, z);
    const key = (x: number, y: number, z: number) => B.keyOf(at(x, y, z));

    // Ground floor North wing: 4 armor stands, 3x2 billiards table, brick+vines oak PC corner, modern kitchen + island
    expect([key(-8, HELIX_Y, 2), key(-7, HELIX_Y, 2), key(-6, HELIX_Y, 2), key(-5, HELIX_Y, 2)]).toEqual([
      'armor_stand_netherite', 'armor_stand_diamond', 'armor_stand_iron', 'armor_stand_gold',
    ]);
    expect(key(-6, HELIX_Y, 4)).toBe('billiards_table');
    expect(key(-7, HELIX_Y + 1, 8)).toBe('desktop_pc');
    expect(key(-7, HELIX_Y, 7)).toBe('gaming_chair');
    expect(at(-8, HELIX_Y - 1, 8)).toBe(B.OAK_PLANKS);
    expect(at(-8, HELIX_Y + 1, 9)).toBe(B.BRICK);
    expect(key(9, HELIX_Y, 2)).toBe('modern_fridge');
    expect(key(9, HELIX_Y + 1, 2)).toBe('modern_fridge');
    expect(key(9, HELIX_Y + 1, 3)).toBe('microwave');
    expect(key(5, HELIX_Y + 1, 4)).toBe('coffee_maker');

    // Ground floor South/Bay wing: glowing aqua floor, living room wide flat-screen TV, console, speakers & stone stairs
    expect(at(0, HELIX_Y - 1, 12)).toBe(B.voxel(B.GLASS, 6));
    expect(at(0, HELIX_Y - 2, 12)).toBe(B.AURORITE_BLOCK);
    expect(key(-9, HELIX_Y + 1, 12)).toBe('flat_tv');
    expect(key(-9, HELIX_Y + 1, 13)).toBe('flat_tv');
    expect(key(-9, HELIX_Y + 1, 14)).toBe('game_console');
    expect(key(-9, HELIX_Y, 11)).toBe('speaker_tower');
    expect(at(8, HELIX_Y, 15)).toBe(B.voxel(B.STAIRS[2]!, 0));
    expect(at(8, HELIX_Y + 5, 10)).toBe(B.voxel(B.STAIRS[2]!, 0));

    // 2nd floor: Master Bedroom (wide double bed, bedroom TV, desktop PC), Bathroom (tub, toilet, washbasin), Panoramic Gaming Studio + Piano
    expect(at(-10, HELIX_Y + 6, 5) & 255).toBe(F.ID.bed_foot);
    expect(at(-11, HELIX_Y + 6, 5) & 255).toBe(F.ID.bed_head);
    expect(key(-2, HELIX_Y + 7, 5)).toBe('flat_tv');
    expect(key(-4, HELIX_Y + 7, 3)).toBe('desktop_pc');
    expect(at(-11, HELIX_Y + 6, 11) & 255).toBe(F.ID.toilet);
    expect(at(-9, HELIX_Y + 6, 11) & 255).toBe(F.ID.washbasin);
    expect(at(-9, HELIX_Y + 6, 15) & 255).toBe(F.ID.tub);
    expect(at(-10, HELIX_Y + 6, 15) & 255).toBe(F.ID.tub);
    expect(key(11, HELIX_Y + 7, 4)).toBe('desktop_pc');
    expect(key(11, HELIX_Y + 7, 5)).toBe('dual_monitor_pc');
    expect(key(4, HELIX_Y + 7, 3)).toBe('dual_monitor_pc');
    expect(at(3, HELIX_Y + 6, 15) & 255).toBe(F.ID.piano);

    // Backyard pool loungers
    expect(key(9, HELIX_Y, -14)).toBe('sun_lounger');
  });

  it('keeps custom modern interior blocks hidden in survival and visible only in creative', () => {
    const modernKeys = [...MODERN_PIECES, ...MODERN_TALL_PIECES].map((m) => m.key);
    expect(modernKeys).toContain('desktop_pc');
    expect(modernKeys).toContain('flat_tv');
    expect(modernKeys).toContain('modern_fridge');
    expect(modernKeys).toContain('billiards_table');

    const survivalKeys = new Set(shelved(false).map((d) => d.key));
    const creativeKeys = new Set(shelved(true).map((d) => d.key));
    const recipeOuts = new Set(RECIPES.map((r) => r.out));
    const wareKeys = new Set(WARES.map((w) => w.key(0, 0)));

    for (const k of modernKeys) {
      const def = ITEMS.get(k);
      expect(def, k).toBeDefined();
      expect(def!.creative, k).toBe(true);
      expect(survivalKeys.has(k), `${k} hidden in survival lookup`).toBe(false);
      expect(creativeKeys.has(k), `${k} visible in creative lookup`).toBe(true);
      expect(recipeOuts.has(k), `${k} not craftable in survival`).toBe(false);
      expect(wareKeys.has(k), `${k} not on survival joiner bench`).toBe(false);
      // Breaking yields no survival drops
      const v = def!.voxel!;
      expect(B.BLOCKS[v & 255]!.drops(v >> 8), `${k} drops`).toEqual([]);
      // Valid collision bounds
      expect(solidBoxes(() => 0, 0, 10, 0, v).length, `${k} solid`).toBeGreaterThan(0);
    }

    // Survival search returns none of the creative-only interior props; creative search finds them
    expect(shelved(false).filter(finder('desktop pc'))).toEqual([]);
    expect(shelved(true).filter(finder('desktop pc')).map((d) => d.key)).toContain('desktop_pc');
    expect(shelved(false).filter(finder('modern fridge'))).toEqual([]);
    expect(shelved(true).filter(finder('modern fridge')).map((d) => d.key)).toContain('modern_fridge');

    // Petty appliances settle flush onto a writing desk (top = 13/16 -> dy = -3/16)
    const desk = B.voxel(F.ID.desk!, F.fresh(F.pieceOf('desk'), { facing: 0, finish: 5 }));
    const pc = B.modernVoxel('desktop_pc', 0);
    expect(rests((_x, y) => (y === 10 ? desk : 0), 0, 11, 0, pc)?.[1]).toBeCloseTo(-3 / 16, 4);
  });
});
