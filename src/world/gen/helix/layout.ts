import { clamp, hash3, lerp, smoothstep } from '../../../core/math.ts';
import * as B from '../../blocks.ts';
import { Biome, type BiomeId } from '../biomes.ts';
import { ASPHALT, Canvas, GLASS_WHITE, HEDGE, HELIX_SEA as SEA, HELIX_Y, LANTERN, PINE_FENCE, TURF, WHITE } from './palette.ts';

/** Choreographed spawn in the heart of Helix's Town: standing on Center Avenue with an unobstructed hero view of Helix's Blue Villa, Pool, Pink Hello Kitty Pizza & Red Sunglasses House. */
export const HELIX_SPAWN = { x: -17, y: HELIX_Y, z: -21, yaw: -2.42 } as const;

/** Coarse building footprints used by distant LOD tiles (lod.ts) and cloud world preview (hills.ts). */
export interface HelixFootprint {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  block: number;
}

export const HELIX_FOOTPRINTS: readonly HelixFootprint[] = [
  // Helix's Blue Modern Villa
  { x0: -11, y0: HELIX_Y, z0: 0, x1: 11, y1: HELIX_Y + 13, z1: 17, block: B.voxel(B.WOOL, 5) },
  // White Suburban House on 4-tier green hill
  { x0: -11, y0: HELIX_Y + 4, z0: -48, x1: 11, y1: HELIX_Y + 14, z1: -34, block: B.SNOW },
  // Pink Hello Kitty House + Pizza Slice
  { x0: 23, y0: HELIX_Y, z0: -12, x1: 46, y1: HELIX_Y + 14, z1: 12, block: B.voxel(B.WOOL, 3) },
  { x0: 30, y0: HELIX_Y + 14, z0: -5, x1: 41, y1: HELIX_Y + 25, z1: -3, block: B.COMB_BLOCK },
  // Bank with Gold $
  { x0: 58, y0: HELIX_Y, z0: -6, x1: 78, y1: HELIX_Y + 11, z1: 13, block: B.SNOW },
  // Kevin's Giant Red Sunglasses House + South Balcony, Splash Pool & Water Slide
  { x0: -42, y0: HELIX_Y, z0: 0, x1: -22, y1: HELIX_Y + 14, z1: 16, block: B.voxel(B.FUNGUS, 2) },
  { x0: -42, y0: HELIX_Y, z0: 17, x1: -25, y1: HELIX_Y + 12, z1: 26, block: B.voxel(B.WOOL, 6) },
  // Giant Red Mushroom House
  { x0: -41, y0: HELIX_Y, z0: -18, x1: -23, y1: HELIX_Y + 16, z1: -1, block: B.voxel(B.FUNGUS, 2) },
  // IKEA Store & TOY Store
  { x0: -85, y0: HELIX_Y, z0: -10, x1: -53, y1: HELIX_Y + 16, z1: 11, block: B.COMB_BLOCK },
  { x0: -111, y0: HELIX_Y, z0: -9, x1: -89, y1: HELIX_Y + 17, z1: 12, block: B.voxel(B.WOOL, 6) },
  // Giant Mario Head House
  { x0: -41, y0: HELIX_Y, z0: -46, x1: -25, y1: HELIX_Y + 16, z1: -30, block: B.voxel(B.FUNGUS, 2) },
  // Dark Blackstone Fortress / Castle
  { x0: 22, y0: HELIX_Y, z0: -52, x1: 48, y1: HELIX_Y + 16, z1: -27, block: B.voxel(B.SLATE, 2) },
  // Tall Glass Skyscraper
  { x0: 58, y0: HELIX_Y, z0: -54, x1: 73, y1: HELIX_Y + 64, z1: -39, block: B.ASHLAR },
  // POLICE Station
  { x0: 21, y0: HELIX_Y, z0: -88, x1: 47, y1: HELIX_Y + 15, z1: -68, block: B.voxel(B.WOOL, 6) },
  // Classic Red Barn
  { x0: -12, y0: HELIX_Y, z0: -85, x1: 4, y1: HELIX_Y + 15, z1: -69, block: B.voxel(B.FUNGUS, 2) },
  // Giant Multi-Tier Treehouse
  { x0: -14, y0: HELIX_Y, z0: -123, x1: 14, y1: HELIX_Y + 56, z1: -95, block: B.OAK_LEAVES },
  // Tall Rainbow LEGO Tower
  { x0: -40, y0: HELIX_Y, z0: -83, x1: -26, y1: HELIX_Y + 43, z1: -69, block: B.THRUM_BLOCK },
  // Victorian Haunted Mansion
  { x0: -110, y0: HELIX_Y, z0: -54, x1: -86, y1: HELIX_Y + 26, z1: -28, block: B.ASHLAR },
  // Colorful Pixel Long House
  { x0: -80, y0: HELIX_Y, z0: -55, x1: -53, y1: HELIX_Y + 10, z1: -45, block: B.voxel(B.WOOL, 4) },
  // Yellow ŠKOLA School
  { x0: -80, y0: HELIX_Y, z0: -87, x1: -62, y1: HELIX_Y + 14, z1: -66, block: B.COMB_BLOCK },
  // Grand Red Brick School / Town Hall
  { x0: -83, y0: HELIX_Y, z0: -120, x1: -53, y1: HELIX_Y + 19, z1: -98, block: B.BRICK },
  // Cozy Chest Cottage
  { x0: -40, y0: HELIX_Y, z0: -114, x1: -22, y1: HELIX_Y + 11, z1: -99, block: B.OCHRE },
  // Black & Cyan GYM
  { x0: 59, y0: HELIX_Y, z0: -34, x1: 81, y1: HELIX_Y + 13, z1: -25, block: B.voxel(B.WOOL, 7) },
  // Modern White Villa
  { x0: 60, y0: HELIX_Y, z0: 26, x1: 83, y1: HELIX_Y + 12, z1: 39, block: B.SNOW },
  // Giant Pirate Ship in the Bay
  { x0: -12, y0: SEA, z0: 51, x1: 18, y1: SEA + 22, z1: 61, block: B.OAK_PLANKS },
  // Orange Cat Head House
  { x0: 27, y0: HELIX_Y, z0: 26, x1: 41, y1: HELIX_Y + 14, z1: 40, block: B.voxel(B.WOOL, 1) },
];

export interface HelixColumn {
  h: number;
  biome: BiomeId;
  coastal: boolean;
}

/** Smooth deterministic terrain profile for Helix's Town: manicured plateau, southern Pirate Ship Bay & beach, and scenic rolling meadow countryside beyond. */
export function helixColumn(x: number, z: number): HelixColumn {
  // Southern ocean bay behind Helix's Blue Villa (seen through the white pergola in m4uvvyyvQ-c f_021)
  // Coastline runs smoothly near Z = 25..31 across X in [-56..+54], opening out to sea to the South.
  const bayCurve = 28 + 5.5 * Math.sin((x + 6) * 0.055) + 3.5 * Math.cos((x - 14) * 0.09);
  const inBayX = 1 - smoothstep(42, 68, Math.abs(x - 1));
  const bayDepth = smoothstep(bayCurve - 2, bayCurve + 14, z) * inBayX;
  const openSea = smoothstep(92, 138, z) * (1 - smoothstep(140, 220, Math.abs(x)));
  const waterMask = Math.max(bayDepth, openSea);

  if (waterMask > 0.01) {
    const beachSlope = lerp(HELIX_Y, SEA - 7.5 + 1.4 * Math.sin(x * 0.14) * Math.cos(z * 0.14), waterMask);
    const h = clamp(beachSlope, SEA - 9, HELIX_Y);
    const biome: BiomeId = h < SEA - 1 ? Biome.Ocean : h < SEA + 1.5 ? Biome.Beach : Biome.Meadow;
    return { h, biome, coastal: true };
  }

  // Soft coastal sand dunes flanking the bay sides
  const nearBeach = smoothstep(bayCurve - 8, bayCurve + 2, z) * (1 - smoothstep(48, 72, Math.abs(x - 1)));
  if (nearBeach > 0.35 && z > 22 && x > -52 && x < 24) {
    return { h: HELIX_Y - nearBeach * 1.2, biome: Biome.Beach, coastal: true };
  }

  // Flat manicured town plateau inside [-122..+96] x [-132..+35] (except southern Pirate Ship Bay)
  const dxOut = Math.max(0, -122 - x, x - 96);
  const dzOut = Math.max(0, -132 - z, z - 36);
  const outside = Math.hypot(dxOut, dzOut);
  if (outside <= 0.5) {
    return { h: HELIX_Y, biome: Biome.Meadow, coastal: false };
  }

  // Beyond the town: scenic gentle rolling green meadows & distant hills
  const blend = smoothstep(2, 48, outside);
  const hill =
    7.5 * Math.sin(x * 0.017 + 0.7) * Math.cos(z * 0.019 - 0.4) +
    4.0 * Math.sin((x + z) * 0.031) +
    2.2 * Math.cos((x - z * 0.8) * 0.055);
  const distantRise = smoothstep(80, 260, outside) * (12 + 10 * Math.sin(x * 0.008) * Math.cos(z * 0.009));
  const h = clamp(HELIX_Y + blend * (hill + distantRise + 3), SEA + 1.5, 132);
  const biome: BiomeId = h > 92 ? Biome.Birchwood : outside > 90 && ((Math.floor(x / 120) + Math.floor(z / 120)) & 1) === 0 ? Biome.Blossom : Biome.Meadow;
  return { h, biome, coastal: false };
}

// ------------------------------------------------------------------ black asphalt road grid & leafy hedges

interface RoadSeg {
  x0: number; z0: number; x1: number; z1: number;
  axis: 'x' | 'z';
}

const ROADS: readonly RoadSeg[] = [
  // Main East-West Center Avenue (Z = -23..-19)
  { x0: -98, z0: -23, x1: 88, z1: -19, axis: 'x' },
  // North Avenue (Z = -61..-57)
  { x0: -98, z0: -61, x1: 66, z1: -57, axis: 'x' },
  // Far North School Avenue (Z = -95..-91)
  { x0: -92, z0: -95, x1: 16, z1: -91, axis: 'x' },
  // South Commercial Avenue West (past TOY, IKEA, McDonald's up to West Market Ave beside Kevin's balcony)
  { x0: -112, z0: 17, x1: -45, z1: 21, axis: 'x' },
  // South Avenue East (past Hello Kitty & Bank)
  { x0: 15, z0: 17, x1: 82, z1: 21, axis: 'x' },
  // Helix-West North-South Street (X = -19..-15)
  { x0: -19, z0: -95, x1: -15, z1: 21, axis: 'z' },
  // Helix-East North-South Street (X = +15..+19)
  { x0: 15, z0: -95, x1: 19, z1: 21, axis: 'z' },
  // West Market / Mario Avenue (X = -49..-45)
  { x0: -49, z0: -116, x1: -45, z1: 21, axis: 'z' },
  // East Bank / Gym Street (X = +51..+55)
  { x0: 51, z0: -61, x1: 55, z1: 30, axis: 'z' },
];

/** Openings in hedges for building driveways, front steps, and paths. */
const GAPS: readonly [x0: number, z0: number, x1: number, z1: number][] = [
  [-5, -25, 5, -17],       // White Hill House stairs & Helix Pool crossing
  [-21, -7, -13, 12],      // Helix West archway -> Red Sunglasses House & Mushroom
  [13, -7, 22, 12],        // Helix East -> Hello Kitty Pizzeria entrance
  [-36, -25, -28, -23],    // Mario Head House entrance
  [30, -25, 40, -23],      // Dark Blackstone Castle gate
  [-72, -25, -56, -23],    // Red & Yellow House + Purple Studio
  [-92, -25, -82, -17],    // Haunted Mansion front gate
  [-74, 15, -62, 23],      // IKEA front plaza entrance
  [-104, 15, -94, 23],     // TOY store entrance
  [-61, 21, -55, 24],      // Burger Stand entrance
  [50, -3, 59, 8],         // Bank entrance
  [50, -32, 59, -27],      // GYM entrance
  [65, -25, 74, -23],      // GYM Center Ave entrance
  [28, -63, 40, -61],      // POLICE Station driveway
  [-6, -63, 6, -61],       // Red Barn driveway
  [-36, -63, -28, -61],    // Rainbow Tower entry
  [-72, -63, -58, -61],    // Yellow ŠKOLA entrance
  [-74, -97, -62, -95],    // Grand Red Brick School double doors
  [-35, -97, -27, -95],    // Cozy Chest Cottage front yard
  [-6, -97, 6, -95],       // Giant Treehouse path
  [-51, -108, -43, -100],  // Park Fountain & Cottage path
  [65, 19, 75, 26],        // Modern White Villa driveway
  [28, 19, 40, 26],        // Orange Cat Head & Beach access
  [-45, -12, -43, -5],     // Mushroom House West lane
  [-51, -52, -43, -47],    // Rainbow Pixel Long House entry
  [-51, -80, -43, -72],    // ŠKOLA East side walkway
];

function isRoad(x: number, z: number): boolean {
  for (const r of ROADS) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return true;
  return false;
}

function inGap(x: number, z: number): boolean {
  for (const [x0, z0, x1, z1] of GAPS) if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return true;
  return false;
}

/** Paints the black asphalt street network, white crosswalk stripes, green leafy hedges, streetlights, and town park trees. */
export function paintRoadsAndParks(c: Canvas) {
  const yFloor = HELIX_Y - 1;
  if (c.hits(-114, -120, 92, 34)) {
    for (let z = c.Z0; z <= c.Z1; z++) for (let x = c.X0; x <= c.X1; x++) {
      if (isRoad(x, z)) {
        // Crosswalk stripes near major intersections
        const xInter = Math.abs(x - -17) === 4 || Math.abs(x - 17) === 4 || Math.abs(x - -47) === 4 || Math.abs(x - 53) === 4;
        const zInter = Math.abs(z - -21) === 4 || Math.abs(z - -59) === 4 || Math.abs(z - 19) === 4 || Math.abs(z - -93) === 4;
        const stripeX = xInter && ((z & 1) === 0) && (Math.abs(z - -21) <= 2 || Math.abs(z - -59) <= 2 || Math.abs(z - 19) <= 2 || Math.abs(z - -93) <= 2);
        const stripeZ = zInter && ((x & 1) === 0) && (Math.abs(x - -17) <= 2 || Math.abs(x - 17) <= 2 || Math.abs(x - -47) <= 2 || Math.abs(x - 53) <= 2);
        c.set(x, yFloor, z, stripeX || stripeZ ? WHITE : ASPHALT);
        continue;
      }
      // 1-block green leaf hedge directly bordering every asphalt road (iconic Helix town signature!)
      const touchesRoad = isRoad(x + 1, z) || isRoad(x - 1, z) || isRoad(x, z + 1) || isRoad(x, z - 1);
      if (touchesRoad && !inGap(x, z)) {
        c.set(x, yFloor, z, TURF);
        c.set(x, HELIX_Y, z, HEDGE);
        // Slightly taller hedges on corners/main avenues
        if (((x + z) & 3) === 0 || Math.abs(z - -21) === 3) {
          c.set(x, HELIX_Y + 1, z, HEDGE);
        }
      }
    }
  }

  // Streetlamps along major boulevards so Helix's Town glows warmly at night
  const lamps: readonly [number, number][] = [
    [-14, -24], [14, -24], [-44, -24], [-50, -24], [20, -24], [50, -24],
    [14, -18], [-44, -18], [-78, -24], [74, -24],
    [-14, -56], [14, -56], [-44, -56], [50, -56], [-78, -56],
    [-14, -62], [14, -62], [-44, -62], [-44, -90], [-78, -90],
    [-20, 16], [-50, 16], [-80, 16], [20, 16], [50, 16],
  ];
  for (const [lx, lz] of lamps) {
    if (!c.hits(lx, lz, lx, lz)) continue;
    c.set(lx, HELIX_Y, lz, PINE_FENCE);
    c.set(lx, HELIX_Y + 1, lz, PINE_FENCE);
    c.set(lx, HELIX_Y + 2, lz, PINE_FENCE);
    c.set(lx, HELIX_Y + 3, lz, LANTERN);
  }

  // Suburban park trees & flowers in open lawn pockets
  const trees: readonly [number, number, boolean][] = [
    [-22, -52, false], [-44, -52, true], [-52, -39, false], [-78, -36, false],
    [-16, -68, true], [14, -76, false], [-22, -74, false], [-43, -72, true],
    [-46, -12, true], [-88, -16, false], [48, -14, true], [56, -16, false],
    [-90, -76, false], [-94, -104, false], [-18, -110, true], [18, -108, false],
    [82, -12, false], [86, 12, true], [-108, -28, false], [-104, 24, true],
  ];
  for (const [tx, tz, birch] of trees) c.tree(tx, HELIX_Y, tz, birch);

  // Wildflowers sprinkled on park strips
  if (c.hits(-118, -125, 92, 26)) {
    for (let z = c.Z0; z <= c.Z1; z++) for (let x = c.X0; x <= c.X1; x++) {
      if (c.get(x, yFloor, z) !== TURF || c.get(x, HELIX_Y, z) !== B.AIR) continue;
      const h = hash3(x, 71, z, 9091);
      const r = (h & 1023) / 1023;
      if (r < 0.018) c.set(x, HELIX_Y, z, B.voxel(B.FLOWER, (h >>> 10) % 6));
      else if (r > 0.965) c.set(x, HELIX_Y, z, B.TALLGRASS);
    }
  }
}

/** Decorative glass beacon/fountain helper for small plazas. */
export function miniFountain(c: Canvas, cx: number, y: number, cz: number, rim: number) {
  if (!c.hits(cx - 3, cz - 3, cx + 3, cz + 3)) return;
  c.fill(cx - 2, y, cz - 2, cx + 2, y, cz + 2, rim);
  c.fill(cx - 1, y, cz - 1, cx + 1, y, cz + 1, B.WATER);
  c.set(cx, y, cz, rim);
  c.set(cx, y + 1, cz, rim);
  c.set(cx, y + 2, cz, GLASS_WHITE);
  c.set(cx, y + 3, cz, B.WATER);
}
