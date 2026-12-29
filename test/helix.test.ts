import { describe, expect, it } from 'vitest';
import { wishes } from '../src/cloud/api.ts';
import { start } from '../src/cloud/hills.ts';
import { HIGH, Thing, WIDE, read } from '../src/cloud/view.ts';
import { CITIZEN_PROP, CITIZEN_ROLES, CITIZEN_TITLE, WARDEN_COAT, WARDEN_TITLE, citizenTrades, isSchoolWarden } from '../src/game/citizen_trades.ts';
import { HELIX_NPCS } from '../src/entity/helix_npcs.ts';
import { Citizen } from '../src/entity/wits/citizen.ts';
import { seatAt } from '../src/game/furnish.ts';
import { ITEMS, RECIPES, item } from '../src/game/items.ts';
import { WARES } from '../src/game/joiner.ts';
import { finder, shelved } from '../src/game/lookup.ts';
import { rests, solidBoxes } from '../src/game/physics.ts';
import { bears, read as readLore } from '../src/game/runes.ts';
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
    const helix = new Terrain(7, 'helix');
    const lod = meshLod(helix, -128, -128, 8);
    expect(lod.solid.quads).toBeGreaterThan(200);
    expect(lod.fluid.quads).toBeGreaterThan(0);
    expect(lod.yMax).toBeGreaterThan(HELIX_Y + 40);

    // Every Helix LOD tile clips building silhouettes strictly to [0, span] so buildings straddling tile seams
    // (like IKEA at X = -64 and the Skyscraper at X = 64) never overhang neighboring real chunks and Z-fight.
    for (const [tx, tz] of [[-128, 0], [-64, 0], [-128, -64], [0, -64], [64, -64]] as const) {
      const span = 64, k = 64, bias = 32 * 128;
      const tile = meshLod(helix, tx, tz, 2);
      for (let i = 0; i < tile.solid.quads * 16; i += 4) {
        const py = tile.solid.pos[i + 1]! / k;
        if (py < HELIX_Y + 11) continue; // ignore distant meadow tree crowns outside the town plateau
        const px = (tile.solid.pos[i]! - bias) / k;
        const pz = (tile.solid.pos[i + 2]! - bias) / k;
        expect(px, `LOD (${tx},${tz}) x=${px} y=${py}`).toBeGreaterThanOrEqual(0);
        expect(px, `LOD (${tx},${tz}) x=${px} y=${py}`).toBeLessThanOrEqual(span);
        expect(pz, `LOD (${tx},${tz}) z=${pz} y=${py}`).toBeGreaterThanOrEqual(0);
        expect(pz, `LOD (${tx},${tz}) z=${pz} y=${py}`).toBeLessThanOrEqual(span);
      }
    }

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

  it('frames every door across Helix town with no missing wall blocks or blocked thresholds', () => {
    const t = new Terrain(7, 'helix'), cache = new Map<string, Uint16Array>();
    const at = (x: number, y: number, z: number) => blockAt(t, cache, x, y, z);
    const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
    let doors = 0;

    for (let cz = -4; cz <= 2; cz++) for (let cx = -4; cx <= 2; cx++) {
      const blocks = blockAt(t, cache, cx << 5, 0, cz << 5), _ = blocks;
      void _;
      const raw = cache.get(`${cx}:${cz}`)!;
      for (let lz = 0; lz < 32; lz++) for (let lx = 0; lx < 32; lx++) {
        const base = ((lz << 5) | lx) << 8;
        for (let y = 1; y < 254; y++) {
          const v = raw[base + y]!, id = v & 255;
          if (!B.DOORS.has(id) || ((v >> 8) & 8)) continue;
          doors++;
          const x = (cx << 5) + lx, z = (cz << 5) + lz, f = (v >> 8) & 3;
          const [fx, fz] = DIRS[f]!, [sx, sz] = [fz, -fx];
          const label = `door at (${x},${y},${z}) facing ${f}`;
          // Matching upper half and solid threshold beneath
          const top = at(x, y + 1, z);
          expect(B.DOORS.has(top & 255) && !!((top >> 8) & 8), `${label} top half`).toBe(true);
          expect(B.SOLID[at(x, y - 1, z) & 255], `${label} floor`).toBe(1);
          // No missing air blocks on left/right jambs, lintel above, or upper corners
          expect(at(x, y + 2, z) & 255, `${label} lintel`).not.toBe(B.AIR);
          for (const side of [-1, 1] as const) {
            for (const dy of [0, 1, 2] as const) {
              expect(at(x + sx * side, y + dy, z + sz * side) & 255, `${label} side ${side} dy ${dy}`).not.toBe(B.AIR);
            }
          }
          // Walkable threshold on both inside and outside faces
          for (const dy of [0, 1] as const) {
            expect(B.SOLID[at(x + fx, y + dy, z + fz) & 255], `${label} outside dy ${dy}`).toBe(0);
            expect(B.SOLID[at(x - fx, y + dy, z - fz) & 255], `${label} inside dy ${dy}`).toBe(0);
          }
        }
      }
    }
    expect(doors).toBeGreaterThanOrEqual(40);
  });

  it('generates true Helix and Flat chunks in Solo server pool so mobs stand grounded instead of floating', () => {
    const pool = new Solo();
    const helix = new Realm(pool, { name: "Helix's Town", seed: 7, helix: true, mode: 'creative', peaceful: false, duel: false, most: 4 });
    for (let cz = -3; cz <= 3; cz++) for (let cx = -3; cx <= 3; cx++) helix.world.request(cx, cz);
    while (pool.work()) {}

    // Server world matches Helix's Town geometry (not normal hills)
    expect(helix.world.get(0, HELIX_Y - 1, 0)).toBe(B.ASHLAR);
    expect(helix.world.get(0, HELIX_Y, 1)).toBe(B.voxel(B.DOOR, 2));
    expect(helix.world.get(-22, HELIX_Y, 8)).toBe(B.voxel(B.DOOR, 1));

    // Every spawned land mob sits solidly on solid ground (outdoor herds on surfaceY; indoor citizens on their floor)
    expect(helix.mobs.list.length).toBeGreaterThan(0);
    for (const m of helix.mobs.list) {
      if (m.spec.flies || m.spec.swims) continue;
      const bx = Math.floor(m.body.x), bz = Math.floor(m.body.z);
      if (m.kind !== 'citizen') {
        const surfaceY = helix.world.topSolid(bx, bz, false) + 1;
        expect(m.body.y, `${m.kind} at (${bx},${bz})`).toBeCloseTo(surfaceY, 2);
      }
      expect(B.SOLID[helix.world.get(bx, Math.floor(m.body.y) - 1, bz) & 255], `${m.kind} standing on solid`).toBe(1);
    }

    // Switching the same Solo pool to Flat with the same seed regenerates true flat chunks
    const flat = new Realm(pool, { name: 'Flatland', seed: 7, flat: true, mode: 'creative', peaceful: false, duel: false, most: 4 });
    flat.world.request(0, 0);
    while (pool.work()) {}
    expect(flat.world.topSolid(0, 0, false)).toBe(3);
    pool.dispose();
  });

  it('stocks Helix basement chests with diamonds, gold, copper, silver and armor, fills the fridge with food, and supports multiplayer fridge opening', () => {
    const pool = new Solo();
    const helix = new Realm(pool, { name: "Helix's Town", seed: 7, helix: true, mode: 'survival', peaceful: true, duel: false, most: 4 });
    for (let cz = -2; cz <= 1; cz++) for (let cx = -1; cx <= 1; cx++) helix.world.request(cx, cz);
    while (pool.work()) {}

    // All 13 basement chests (4 foyer + 5 secret side vault + 4 underwater coral chamber) are populated
    const basementChests: [number, number, number][] = [
      [-3, 55, 16], [-2, 55, 16], [2, 55, 16], [3, 55, 16],
      [-7, 55, 13], [-6, 55, 13], [-5, 55, 13], [-7, 55, 16], [-6, 55, 16],
      [-2, 55, 6], [-1, 55, 6], [0, 55, 6], [1, 55, 6],
    ];
    const tallies = new Map<string, number>();
    let armorPieces = 0;
    for (const [x, y, z] of basementChests) {
      expect(helix.world.get(x, y, z) & 255, `crate at (${x},${y},${z})`).toBe(B.CRATE);
      const slots = helix.sim.box('crate', [x, y, z]);
      expect(slots).not.toBeNull();
      expect(slots!.filter(Boolean).length).toBeGreaterThanOrEqual(18);
      for (const s of slots!) {
        if (!s) continue;
        tallies.set(s.key, (tallies.get(s.key) ?? 0) + s.n);
        if (item(s.key).armor) armorPieces++;
        for (const [rk] of readLore(s).runes) expect(bears(s.key, rk), `${s.key} bears ${rk}`).toBe(true);
      }
    }
    // Diamonds, gold, copper, silver pennies, iron, and abundant armor sets
    expect((tallies.get('aurorite') ?? 0) + (tallies.get('aurorite_block') ?? 0)).toBeGreaterThan(100);
    expect((tallies.get('gold_ingot') ?? 0) + (tallies.get('gold_block') ?? 0)).toBeGreaterThan(100);
    expect((tallies.get('copper_ingot') ?? 0) + (tallies.get('copper_block') ?? 0)).toBeGreaterThan(100);
    expect(tallies.get('penny') ?? 0).toBeGreaterThan(100);
    expect((tallies.get('iron_ingot') ?? 0) + (tallies.get('iron_block') ?? 0)).toBeGreaterThan(100);
    expect(armorPieces).toBeGreaterThanOrEqual(40);
    for (const key of ['netherite_coat', 'aurorite_coat', 'gold_coat', 'iron_coat', 'copper_coat', 'crown', 'elytra']) {
      expect(tallies.get(key) ?? 0, key).toBeGreaterThanOrEqual(1);
    }

    // Helix's Kitchen Modern Fridge (9, 66, 2) and White Hill House Fridge (4, 70, -46) are packed full of food
    for (const at of [[9, 66, 2], [4, 70, -46]] as readonly (readonly [number, number, number])[]) {
      const v = helix.world.get(at[0], at[1], at[2]);
      expect(v & 255).toBe(B.MODERN_TALL);
      expect(v >> 12).toBe(0);
      expect(B.roomOf(v)).toBe(27);
      const fridge = helix.sim.box('fridge', at);
      expect(fridge).not.toBeNull();
      expect(fridge!.filter(Boolean).length).toBe(27);
      const edibleCount = fridge!.filter((s) => s && (item(s.key).food || s.key === 'milk_bucket' || s.key === 'water_vial' || s.key === 'cake' || s.key === 'egg')).length;
      expect(edibleCount).toBe(27);
    }
    // Non-fridge MODERN_TALL (armor stand) and upper half of fridge are NOT openable containers
    expect(B.roomOf(helix.world.get(-8, 66, 2))).toBe(0);
    expect(helix.sim.box('fridge', [-8, 66, 2])).toBeNull();
    expect(helix.sim.box('fridge', [9, 67, 2])).toBeNull();

    // Multiplayer guest can open Helix's Modern Fridge over the wire and sees all 27 food slots
    const sent: FromServer[] = [];
    const guest = helix.enter('HelixFan', {
      backlog: 0, ping: 10, me: 'fan-1',
      probe: () => Promise.resolve(true),
      close: () => {},
      send: (d) => { if (typeof d === 'string') sent.push(JSON.parse(d) as FromServer); },
    });
    helix.hear(guest, JSON.stringify(['here']));
    guest.body.x = 8.5; guest.body.y = 66; guest.body.z = 2.5;
    helix.hear(guest, JSON.stringify(['open', 'fridge', 9, 66, 2]));
    const boxMsg = sent.find((m): m is Extract<FromServer, ['box', ...unknown[]]> => m[0] === 'box');
    expect(boxMsg).toBeDefined();
    expect(boxMsg![2].filter(Boolean).length).toBe(27);

    // Cozy kitchen & basement decor stands supported
    expect(helix.world.get(5, HELIX_Y + 1, 5) & 255).toBe(B.CAKE);
    expect(helix.world.get(9, HELIX_Y + 1, 7) & 255).toBe(F.ID.tea_set);
    expect(helix.world.get(-8, 56, 13) & 255).toBe(B.AURORITE_BLOCK);
    expect(helix.world.get(-4, 55, 7) & 255).toBe(F.ID.bed_foot);
    for (let z = 2; z <= 17; z++) for (let x = -10; x <= 10; x++) for (let y = 54; y <= 60; y++) {
      const v = helix.world.get(x, y, z), id = v & 255;
      if (!id || id === B.LADDER) continue;
      const b = B.BLOCKS[id]!;
      if (b.kind === 'plant' || b.kind === 'model') expect(helix.sim.supported(x, y, z, v), `supported ${b.key} at (${x},${y},${z})`).toBe(true);
    }

    // Breaking a never-opened Helix kitchen wall cupboard spills its pantry food
    const beforeDrops = helix.things.drops.length;
    helix.breakBlock(9, 68, 4, { drops: true, quiet: true });
    expect(helix.things.drops.length).toBeGreaterThan(beforeDrops + 10);

    // A freshly placed Modern Fridge starts empty
    helix.world.set(6, 66, 8, B.modernTallVoxel('modern_fridge', 2, false));
    helix.world.set(6, 67, 8, B.modernTallVoxel('modern_fridge', 2, true));
    helix.sim.placed(6, 66, 8, B.MODERN_TALL);
    expect(helix.sim.box('fridge', [6, 66, 8])?.filter(Boolean)).toEqual([]);

    // Non-Helix worlds never receive Helix pre-stocked loot
    const flat = new Realm(pool, { name: 'Flat', seed: 7, flat: true, mode: 'creative', peaceful: true, duel: false, most: 4 });
    flat.world.request(0, 0);
    while (pool.work()) {}
    flat.world.set(9, 66, 2, B.modernTallVoxel('modern_fridge', 3, false));
    flat.world.set(9, 67, 2, B.modernTallVoxel('modern_fridge', 3, true));
    expect(flat.sim.box('fridge', [9, 66, 2])?.filter(Boolean)).toEqual([]);
    pool.dispose();
  });

  it("populates Helix town with role-specific NPCs (Police, McDonald's Chef, IKEA Salesman, Banker, Pizza Chef, etc.) and stays absent on non-Helix worlds", () => {
    // 1. Validate every role prop, trade item, and enchantment across all 16 citizen roles
    for (let i = 0; i < CITIZEN_ROLES.length; i++) {
      const prop = CITIZEN_PROP[i];
      if (prop) expect(ITEMS.has(prop), `prop ${prop}`).toBe(true);
      const list = citizenTrades(i, 0.5);
      expect(list.length, CITIZEN_ROLES[i]).toBeGreaterThanOrEqual(8);
      for (const t of list) {
        for (const s of [...t.give, t.get]) {
          expect(ITEMS.has(s.key), `${CITIZEN_ROLES[i]} item ${s.key}`).toBe(true);
          for (const [rk] of readLore(s).runes) expect(bears(s.key, rk), `${s.key} bears ${rk}`).toBe(true);
        }
      }
    }
    // New fast-food items are real edible foods
    for (const k of ['hamburger', 'fries', 'pizza_slice'] as const) {
      expect(item(k).food?.hunger, k).toBeGreaterThanOrEqual(6);
    }

    // 2. Load Helix's Town and verify all 38 citizens spawn grounded across all landmarks
    const pool = new Solo();
    const helix = new Realm(pool, { name: "Helix's Town", seed: 7, helix: true, mode: 'survival', peaceful: false, duel: false, most: 4 });
    for (let cz = -4; cz <= 3; cz++) for (let cx = -4; cx <= 3; cx++) helix.world.request(cx, cz);
    while (pool.work()) {}

    const citizens = helix.mobs.list.filter((m) => m.kind === 'citizen');
    expect(citizens.length).toBe(HELIX_NPCS.length);
    const roles = new Set(citizens.map((m) => CITIZEN_ROLES[m.coat & 15]!));
    for (const required of ['police', 'burger_chef', 'ikea', 'pizza_chef', 'banker', 'toy_clerk', 'teacher', 'gym_coach', 'pirate', 'rancher', 'barista', 'gamer', 'lifeguard', 'knight', 'mystic', 'neighbor'] as const) {
      expect(roles.has(required), `role ${required} spawned`).toBe(true);
    }
    for (const m of citizens) {
      const bx = Math.floor(m.body.x), by = Math.floor(m.body.y), bz = Math.floor(m.body.z);
      expect(B.SOLID[helix.world.get(bx, by - 1, bz) & 255], `${CITIZEN_TITLE[m.coat & 15]} at (${bx},${by},${bz})`).toBe(1);
      expect(m.wit).toBeInstanceOf(Citizen);
    }

    // 3. McDonald's Chef sells fresh Hamburgers & Fries; IKEA Salesman sells furniture; Pizza Chef sells Pizza Slices
    const chef = citizens.find((m) => CITIZEN_ROLES[m.coat & 15] === 'burger_chef')!;
    const ikea = citizens.find((m) => CITIZEN_ROLES[m.coat & 15] === 'ikea')!;
    const pizza = citizens.find((m) => CITIZEN_ROLES[m.coat & 15] === 'pizza_chef')!;
    const cop = citizens.find((m) => CITIZEN_ROLES[m.coat & 15] === 'police')!;
    expect(chef.wit!.roleTitle).toBe("McDonald's Chef");
    expect(chef.wit!.wares.some((t) => t.get.key === 'hamburger')).toBe(true);
    expect(chef.wit!.wares.some((t) => t.get.key === 'fries')).toBe(true);
    expect(ikea.wit!.roleTitle).toBe('IKEA Salesman');
    expect(ikea.wit!.wares.some((t) => t.get.key === 'sofa_birch_indigo')).toBe(true);
    expect(pizza.wit!.wares.some((t) => t.get.key === 'pizza_slice')).toBe(true);
    expect(cop.wit!.roleTitle).toBe('Police Officer');

    // 4. Police Officer actively targets a nearby zombie to defend the town
    const z = helix.mobs.add('zombie', cop.body.x + 2, cop.body.y, cop.body.z + 2);
    for (let i = 0; i < 25; i++) { helix.tick++; cop.wit!.live(); }
    expect(cop.foe).toBe(z);

    // 5. Both schools have a School Teacher AND a School Warden with bespoke trades and cheesy short monologues
    const wardens = citizens.filter((m) => isSchoolWarden(m));
    const teachers = citizens.filter((m) => CITIZEN_ROLES[m.coat & 15] === 'teacher' && !isSchoolWarden(m));
    expect(wardens.length).toBeGreaterThanOrEqual(2);
    expect(teachers.length).toBeGreaterThanOrEqual(2);
    expect(wardens[0]!.guise).toBe(16);
    expect(wardens[0]!.wit!.roleTitle).toBe(WARDEN_TITLE);
    for (const t of citizenTrades(WARDEN_COAT, 0.5, true)) {
      for (const s of [...t.give, t.get]) expect(ITEMS.has(s.key), `warden item ${s.key}`).toBe(true);
    }

    // Walking near / interacting with a School Warden and a School Teacher triggers their 3-line cheesy monologues
    const heard: string[] = [];
    const listener = helix.enter('Student', {
      backlog: 0, ping: 10, me: 'student-1',
      probe: () => Promise.resolve(true),
      close: () => {},
      send: (d) => { if (typeof d === 'string') { const msg = JSON.parse(d) as FromServer; if (msg[0] === 'note') heard.push(msg[1]); } },
    });
    helix.hear(listener, JSON.stringify(['here']));
    const skolaWarden = wardens[0]!;
    listener.body.x = skolaWarden.body.x; listener.body.y = skolaWarden.body.y; listener.body.z = skolaWarden.body.z + 2;
    (skolaWarden.wit as Citizen).startMonologue(listener, true);
    for (let i = 0; i < 160; i++) { helix.tick++; skolaWarden.wit!.live(); }
    expect(heard.filter((l) => l.startsWith('School Warden:')).length).toBe(3);

    const skolaTeacher = teachers[0]!;
    listener.body.x = skolaTeacher.body.x; listener.body.y = skolaTeacher.body.y; listener.body.z = skolaTeacher.body.z + 2;
    (skolaTeacher.wit as Citizen).startMonologue(listener, true);
    for (let i = 0; i < 160; i++) { helix.tick++; skolaTeacher.wit!.live(); }
    expect(heard.filter((l) => l.startsWith('School Teacher:')).length).toBe(3);

    // 6. Normal & Flat worlds spawn ZERO Helix citizens
    const flat = new Realm(pool, { name: 'Flat', seed: 7, flat: true, mode: 'survival', peaceful: true, duel: false, most: 4 });
    for (let cz = -2; cz <= 2; cz++) for (let cx = -2; cx <= 2; cx++) flat.world.request(cx, cz);
    while (pool.work()) {}
    expect(flat.mobs.list.filter((m) => m.kind === 'citizen')).toEqual([]);
    pool.dispose();
  });

  it("furnishes Kevin's Red Sunglasses House across both floors with balcony, splash pool, glass water slide & stocked containers", () => {
    const pool = new Solo();
    const helix = new Realm(pool, { name: "Helix's Town", seed: 7, helix: true, mode: 'survival', peaceful: true, duel: false, most: 4 });
    for (let cz = -1; cz <= 1; cz++) for (let cx = -2; cx <= 0; cx++) helix.world.request(cx, cz);
    while (pool.work()) {}

    const Y = HELIX_Y;
    const at = (x: number, y: number, z: number) => helix.world.get(x, y, z);

    // Ground floor: Cinema TV, RGB Gaming PCs, Plush Bed, Modern Kitchen + Fridge, Ladder to 2nd floor
    expect(at(-41, Y + 1, 5) & 255).toBe(B.MODERN); // 4-wide Cinema Flat TV
    expect(at(-41, Y + 1, 2) & 255).toBe(B.MODERN); // Dual-monitor streaming PC
    expect(at(-40, Y, 2) & 255).toBe(B.MODERN); // Gaming chair
    expect(at(-26, Y, 2) & 255).toBe(F.ID.bed_foot); // Plush red double bed
    expect(at(-23, Y, 11) & 255).toBe(B.MODERN_TALL); // Modern Fridge
    expect(at(-26, Y + 1, 12) & 255).toBe(B.MODERN); // Coffee maker on white island
    expect(at(-34, Y + 2, 12) & 255).toBe(B.LADDER); // Wooden ladder to 2nd floor

    // 2nd floor VIP lounge: Billiards table, streaming PC, piano, balcony door
    expect(at(-26, Y + 6, 12) & 255).toBe(B.MODERN); // 2nd-floor Billiards table
    expect(at(-41, Y + 7, 4) & 255).toBe(B.MODERN); // 2nd-floor Dual-monitor PC
    expect(at(-41, Y + 6, 9) & 255).toBe(F.ID.piano); // Ebony piano
    expect(at(-40, Y + 6, 16) & 255).toBe(B.DOOR); // 2nd-floor balcony exit door

    // South balcony sun patio, white beach umbrella, royal-blue splash pool & enclosed cyan-glass water slide
    expect(at(-40, Y + 3, 23)).toBe(B.SNOW); // White beach umbrella canopy
    expect(at(-40, Y, 20) & 255).toBe(B.MODERN); // Sun lounger
    expect(at(-32, Y - 1, 22) & 255).toBe(B.WATER); // Royal-blue splash pool water
    expect(at(-32, Y, 26)).toBe(B.voxel(B.WOOL, 6)); // Royal-blue pool rim
    expect(at(-31, Y + 7, 17) & 255).toBe(B.WATER); // Upper glass water slide flow
    expect(at(-31, Y + 6, 17)).toBe(B.voxel(B.GLASS, 7)); // Blue glass slide floor
    expect(at(-26, Y + 3, 20) & 255).toBe(B.WATER); // Steep drop water flow
    expect(at(-28, Y + 1, 22) & 255).toBe(B.WATER); // Splash exit curving into pool

    // Stocked fridge & diamond/ender-pearl stash chests
    const fridge = helix.sim.box('fridge', [-23, Y, 11]);
    expect(fridge).not.toBeNull();
    expect(fridge!.some((s) => s?.key === 'hamburger')).toBe(true);
    expect(fridge!.some((s) => s?.key === 'pizza_slice')).toBe(true);
    const stash = helix.sim.box('crate', [-23, Y, 4]);
    expect(stash).not.toBeNull();
    expect(stash!.some((s) => s?.key === 'aurorite')).toBe(true);
    expect(stash!.some((s) => s?.key === 'flicker_pearl')).toBe(true);

    // Every non-air block across Kevin's house, balcony, pool & water slide is structurally supported
    for (let y = Y; y <= Y + 13; y++) {
      for (let z = 0; z <= 26; z++) {
        for (let x = -42; x <= -20; x++) {
          const v = at(x, y, z);
          if (!v || (v & 255) === B.WATER) continue;
          expect(helix.sim.supported(x, y, z, v), `supported at (${x},${y},${z}) block=${B.BLOCKS[v & 255]?.key}`).toBe(true);
        }
      }
    }
    pool.dispose();
  });

  it("equips Helix's Town GYM with bench presses, big loaded barbells, dumbbell racks, kettlebells & power squat racks", () => {
    const pool = new Solo();
    const helix = new Realm(pool, { name: "Helix's Town", seed: 7, helix: true, mode: 'survival', peaceful: true, duel: false, most: 4 });
    for (let cz = -2; cz <= 0; cz++) for (let cx = 1; cx <= 3; cx++) helix.world.request(cx, cz);
    while (pool.work()) {}

    const Y = HELIX_Y;
    const at = (x: number, y: number, z: number) => helix.world.get(x, y, z);
    const key = (x: number, y: number, z: number) => B.keyOf(at(x, y, z));

    // 4 Olympic Bench Presses with big bars, 2 Power Squat Racks, 4 Dumbbell Racks, Kettlebells & Deadlift Barbells
    expect(key(62, Y, -31)).toBe('bench_press');
    expect(key(66, Y, -31)).toBe('bench_press');
    expect(key(75, Y, -31)).toBe('bench_press');
    expect(key(79, Y, -31)).toBe('bench_press');
    expect(key(62, Y, -33)).toBe('squat_rack');
    expect(key(62, Y + 1, -33)).toBe('squat_rack');
    expect(key(78, Y, -33)).toBe('squat_rack');
    expect(key(60, Y, -29)).toBe('dumbbell_rack');
    expect(key(80, Y, -29)).toBe('dumbbell_rack');
    expect(key(65, Y, -27)).toBe('loaded_barbell');
    expect(key(75, Y, -27)).toBe('loaded_barbell');
    expect(key(62, Y, -27)).toBe('kettlebell_set');
    expect(key(78, Y, -27)).toBe('kettlebell_set');
    expect(key(71, Y, -33)).toBe('modern_fridge');

    // Bench Press is sittable via seatAt() and Gym Protein Fridge is pre-stocked
    const seat = seatAt(helix.get, 62, Y, -31);
    expect(seat).not.toBeNull();
    expect(seat!.cell).toEqual([62, Y, -31]);
    const gymFridge = helix.sim.box('fridge', [71, Y, -33]);
    expect(gymFridge).not.toBeNull();
    expect(gymFridge!.filter(Boolean).length).toBeGreaterThanOrEqual(20);

    // Every non-air block inside the GYM is structurally supported
    for (let y = Y; y <= Y + 7; y++) {
      for (let z = -34; z <= -25; z++) {
        for (let x = 59; x <= 81; x++) {
          const v = at(x, y, z);
          if (!v) continue;
          expect(helix.sim.supported(x, y, z, v), `gym supported at (${x},${y},${z})`).toBe(true);
        }
      }
    }
    pool.dispose();
  });

  it("packs Helix's Town TOY Store across two floors with teddy bears, robots, race cars, trains, blocks, rockets, claw machines & loaded toy shelves", () => {
    const pool = new Solo();
    const helix = new Realm(pool, { name: "Helix's Town", seed: 7, helix: true, mode: 'survival', peaceful: true, duel: false, most: 4 });
    for (let cz = -1; cz <= 1; cz++) for (let cx = -4; cx <= -2; cx++) helix.world.request(cx, cz);
    while (pool.work()) {}

    const Y = HELIX_Y;
    const at = (x: number, y: number, z: number) => helix.world.get(x, y, z);
    const key = (x: number, y: number, z: number) => B.keyOf(at(x, y, z));

    // Count all 8 toy block varieties across the entire 2-story TOY Store + entrance vestibule
    const counts = new Map<string, number>();
    for (let y = Y; y <= Y + 15; y++) {
      for (let z = -9; z <= 15; z++) {
        for (let x = -111; x <= -89; x++) {
          const v = at(x, y, z);
          if (!v) continue;
          expect(helix.sim.supported(x, y, z, v), `toy store supported at (${x},${y},${z})`).toBe(true);
          const k = key(x, y, z);
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
      }
    }

    for (const toy of ['teddy_bear', 'toy_robot', 'toy_racecar', 'toy_train', 'toy_blocks', 'toy_rocket', 'claw_machine', 'toy_shelf']) {
      expect(counts.get(toy) ?? 0, `TOY Store should contain ${toy}`).toBeGreaterThanOrEqual(4);
    }
    expect(key(-110, Y, 4)).toBe('claw_machine');
    expect(key(-110, Y + 1, 4)).toBe('claw_machine');
    expect(key(-100, Y, -8)).toBe('toy_shelf');
    expect(key(-100, Y + 8, -8)).toBe('toy_shelf'); // 2nd-floor mezzanine shelves!

    // Pre-stocked Toy Store Gift & Prize Chest
    const prizeChest = helix.sim.box('crate', [-90, Y, 9]);
    expect(prizeChest).not.toBeNull();
    expect(prizeChest!.some((s) => s?.key === 'rocket')).toBe(true);
    pool.dispose();
  });

  it("fills Helix's Town IKEA across two floors and its green café kiosk with diverse furniture, stocked fridges & flat-pack chests", () => {
    const pool = new Solo();
    const helix = new Realm(pool, { name: "Helix's Town", seed: 7, helix: true, mode: 'survival', peaceful: true, duel: false, most: 4 });
    for (let cz = -1; cz <= 1; cz++) for (let cx = -3; cx <= -1; cx++) helix.world.request(cx, cz);
    while (pool.work()) {}

    const Y = HELIX_Y, Y2 = Y + 6;
    const at = (x: number, y: number, z: number) => helix.world.get(x, y, z);
    const pieceKinds = new Set<string>();
    const modernKinds = new Set<string>();
    let furnTotal = 0;

    // Every non-air block across both IKEA floors & the green café kiosk must be structurally supported
    for (let y = Y; y <= Y + 14; y++) {
      for (let z = -10; z <= 11; z++) {
        for (let x = -85; x <= -52; x++) {
          const v = at(x, y, z);
          if (!v) continue;
          expect(helix.sim.supported(x, y, z, v), `IKEA supported at (${x},${y},${z}) id=${v & 255}`).toBe(true);
          const id = v & 255;
          if (F.PIECE[id]) { pieceKinds.add(F.PIECE[id]!.key); furnTotal++; }
          else if (id === B.MODERN || id === B.MODERN_TALL) { modernKinds.add(B.keyOf(v)); furnTotal++; }
        }
      }
    }

    // Rich showroom diversity across living rooms, bedrooms, dining, kitchen, bath, office, music, lighting & warehouse
    expect(furnTotal).toBeGreaterThanOrEqual(220);
    expect(pieceKinds.size).toBeGreaterThanOrEqual(35);
    for (const k of [
      'sofa', 'armchair', 'chair', 'spindle_chair', 'rocking_chair', 'pouf', 'bench', 'bar_stool', 'stool',
      'table', 'round_table', 'coffee_table', 'desk', 'nightstand', 'joiners_bench',
      'cabinet', 'drawers', 'wardrobe', 'bookcase', 'showcase', 'wall_cupboard', 'wall_shelf',
      'counter', 'sink', 'stove', 'icebox', 'tub', 'washbasin', 'toilet', 'towel_rail',
      'table_lamp', 'floor_lamp', 'wall_lamp', 'pendant', 'chandelier', 'candles', 'paper_lantern', 'fairy_lights',
      'bed_foot', 'bed_head', 'curtain', 'rug', 'pet_basket',
      'picture', 'vase', 'houseplant', 'wall_clock', 'grandfather_clock', 'fireplace', 'aquarium', 'gramophone', 'piano', 'screen', 'tea_set', 'book_stack', 'fruit_bowl', 'plate', 'globe',
    ]) {
      expect(pieceKinds.has(k), `IKEA should showcase ${k}`).toBe(true);
    }
    for (const m of ['flat_tv', 'tv_cabinet', 'modern_fridge', 'desktop_pc', 'dual_monitor_pc', 'gaming_chair', 'coffee_maker', 'microwave']) {
      expect(modernKinds.has(m), `IKEA should include ${m}`).toBe(true);
    }

    // Birch staircase climbs cleanly from Ground Floor (X = -60, Y) to 2nd Floor (X = -55, Y + 5)
    for (let step = 0; step < 6; step++) {
      expect(B.STAIRS.includes(at(-60 + step, Y + step, 1) & 255), `IKEA stair step ${step}`).toBe(true);
    }
    // 2nd Floor Showroom & Bistro highlights
    expect(at(-82, Y2, 9) & 255).toBe(F.ID.piano);
    expect(at(-84, Y2, -5) & 255).toBe(F.ID.fireplace);
    expect(at(-84, Y2 + 1, 2) & 255).toBe(F.ID.aquarium);
    expect(at(-66, Y2, -8) & 255).toBe(F.ID.bed_foot);

    // Stocked IKEA Showroom Kitchen Fridge, 2nd-Floor Bistro Fridge & Flat-Pack Furniture Chests
    for (const [fx, fy, fz] of [[-65, Y, -9], [-68, Y2, 9]] as const) {
      const fridge = helix.sim.box('fridge', [fx, fy, fz]);
      expect(fridge, `IKEA fridge (${fx},${fy},${fz})`).not.toBeNull();
      expect(fridge!.filter(Boolean).length).toBeGreaterThanOrEqual(20);
    }
    for (const [cx, cy, cz] of [[-63, Y, 9], [-55, Y2, 8]] as const) {
      const chest = helix.sim.box('crate', [cx, cy, cz]);
      expect(chest, `IKEA flat-pack chest (${cx},${cy},${cz})`).not.toBeNull();
      expect(chest!.some((s) => s?.key === 'sofa_birch_indigo')).toBe(true);
      expect(chest!.some((s) => s?.key === 'joiners_bench')).toBe(true);
    }
    pool.dispose();
  });
});
