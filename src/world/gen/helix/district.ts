import { hash3 } from '../../../core/math.ts';
import * as B from '../../blocks.ts';
import { landscape } from '../biomes.ts';
import { SEA, WORLD_H, type Terrain } from '../terrain.ts';
import { buildCore } from './core.ts';
import { buildLandmarks } from './landmarks.ts';
import { helixColumn, miniFountain, paintRoadsAndParks } from './layout.ts';

const CS = 32;
const climateByte = (temp: number, moist: number, biome: number) => {
  const local = 128 + moist * 210 - Math.max(0, temp) * 170 - Math.max(0, -temp - 0.2) * 60;
  const region = landscape(biome);
  return Math.max(0, Math.min(255, Math.round(region ? 0.75 * region.green + 0.25 * local : local)));
};
import {
  AIR, AQUA_GLOW, ASHLAR, BARS, BIRCH, BLACK, BLACK_BRICK, BLUE,
  BOOKSHELF, BRICK, Canvas, CRATE, CYAN, DIRT, FENCE, furn, GLASS,
  GLASS_CYAN, GLASS_RED, GLASS_WHITE, GLOWSTONE, GOLD, GREEN, HANG_LANTERN,
  HELIX_Y, LAMP_ON, LANTERN, LIGHT_GRAY, OAK, OAK_LOG, ORANGE,
  PEACH, PINE, PINE_LOG, PINK, PURPLE, RED, ROOF_SLATE,
  ROOF_TILE, ROOTROCK, RUNE_TABLE, SAND, SANDSTONE, SLATE, SOUL_LANTERN, STONE,
  TEAL_BRIGHT, TURF, WATER, WHITE, WHITE_WOOL, YELLOW,
} from './palette.ts';

/** Builds the Western, Northern, Eastern, and Southern Bay districts of Helix's Town. */
export function buildDistricts(c: Canvas) {
  buildHauntedMansion(c);
  buildPixelLongHouse(c);
  buildPlaygroundAndPurpleStudio(c);
  buildSkolaAndBlueHouse(c);
  buildRedBrickSchool(c);
  buildChestCottage(c);
  buildGym(c);
  buildModernWhiteVilla(c);
  buildOrangeCatHouse(c);
  buildBayAndPirateShip(c);
}

// ------------------------------------------------------------------ 19. Spooky Victorian Haunted Mansion (f_027, f_034, TRADgLUhcW0)

function buildHauntedMansion(c: Canvas) {
  if (!c.hits(-113, -57, -83, -24)) return;
  const Y = HELIX_Y;
  const x0 = -110, x1 = -86, z0 = -54, z1 = -28;

  // Grand 3-story gray stone-brick gothic manor facing East down Center Ave!
  c.box(x0, Y - 1, z0, x1, Y + 16, z1, ASHLAR, DARK_SLATE_OR_SLATE(), ASHLAR);
  // Corner stone pilasters
  for (const px of [x0, x1]) for (const pz of [z0, z1]) c.fill(px, Y, pz, px, Y + 17, pz, SLATE);

  // Iconic dark-teal/cyan mansard gothic roof + central pointed spire (f_027, f_034!)
  for (let k = 0; k < 6; k++) {
    c.walls(x0 - 1 + k, Y + 17 + k, z0 - 1 + k, x1 + 1 - k, Y + 17 + k, z1 + 1 - k, CYAN);
  }
  c.fill(x0 + 5, Y + 22, z0 + 5, x1 - 5, Y + 22, z1 - 5, ROOF_SLATE);
  // Central gothic tower & spire
  c.box(x1 - 7, Y + 17, -45, x1 + 1, Y + 25, -37, ASHLAR, ASHLAR, CYAN);
  for (let k = 0; k < 5; k++) {
    c.fill(x1 - 7 + k, Y + 26 + k, -45 + k, x1 + 1 - k, Y + 26 + k, -37 - k, CYAN);
  }
  c.fill(x1 - 3, Y + 31, -41, x1 - 3, Y + 34, -41, BARS);

  // Glowing eerie crimson/red stained-glass gothic windows on East & South facades (f_027, f_034!)
  for (const wz of [-49, -41, -33]) {
    c.fill(x1, Y + 2, wz - 1, x1, Y + 5, wz + 1, GLASS_RED);
    c.fill(x1, Y + 9, wz - 1, x1, Y + 13, wz + 1, GLASS_RED);
  }
  c.fill(x1 + 1, Y + 19, -42, x1 + 1, Y + 22, -40, GLASS_RED);

  // Front stone porch & double doors facing East (X = x1)
  c.fill(x1 + 1, Y - 1, -44, x1 + 3, Y - 1, -38, SLATE);
  c.fill(x1 + 1, Y + 4, -44, x1 + 3, Y + 4, -38, SLATE);
  c.fill(x1 + 3, Y, -44, x1 + 3, Y + 3, -44, SLATE);
  c.fill(x1 + 3, Y, -38, x1 + 3, Y + 3, -38, SLATE);
  c.fill(x1, Y, -42, x1, Y + 2, -39, ASHLAR);
  c.door(x1, Y, -41, 1);
  c.door(x1, Y, -40, 1);

  // Spooky parlor interior
  c.fill(x0 + 2, Y, z0 + 2, x1 - 2, Y, z1 - 2, B.voxel(B.CARPET, 2));
  c.set(x0 + 4, Y, -41, furn('fireplace', { facing: 1 }));
  c.set(x0 + 8, Y, -41, furn('piano', { facing: 3, finish: 7 }));
  c.set(x0 + 12, Y, -46, furn('grandfather_clock', { facing: 0 }));
  c.set(x0 + 12, Y + 14, -41, furn('chandelier', {}));
  c.set(x1 - 4, Y + 5, -41, SOUL_LANTERN);
}

function DARK_SLATE_OR_SLATE() { return SLATE; }

// ------------------------------------------------------------------ 20. Colorful Rainbow Pixel Long House (f_034, f_045..046, kRouISlMQC4)

function buildPixelLongHouse(c: Canvas) {
  if (!c.hits(-83, -57, -51, -43)) return;
  const Y = HELIX_Y;
  const x0 = -80, x1 = -53, z0 = -55, z1 = -45;

  // Vibrant pixel-mosaic rectangular house along the avenue behind Mario!
  for (let y = Y; y <= Y + 8; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const edge = x === x0 || x === x1 || z === z0 || z === z1 || y === Y + 8;
    c.set(x, y, z, edge ? c.mosaic(x, y, z, 77) : AIR);
  }
  c.fill(x0, Y - 1, z0, x1, Y - 1, z1, WHITE);
  // Wide colorful glass windows & East entrance
  c.fill(-76, Y + 2, z1, -58, Y + 5, z1, GLASS);
  c.door(x1, Y, -50, 1);
  c.set(-72, Y, -50, furn('sofa', { facing: 0, colour: 5 }));
  c.set(-71, Y, -50, furn('sofa', { facing: 0, colour: 3 }));
  c.set(-64, Y, -50, furn('table', { finish: 5 }));
  c.set(-60, Y + 7, -50, LAMP_ON);
  c.set(-72, Y + 7, -50, LAMP_ON);
}

// ------------------------------------------------------------------ 21. Red & Yellow Playground House + Purple-Yellow Studio + White Mini-House (f_027, f_034, mCyKGC9OKps)

function buildPlaygroundAndPurpleStudio(c: Canvas) {
  const Y = HELIX_Y;

  // Purple Building with bright Yellow Flat Roof (X = -81..-69, Z = -42..-27, seen in f_027 & f_034!)
  if (c.hits(-82, -43, -68, -26)) {
    c.box(-81, Y - 1, -42, -69, Y + 7, -27, PURPLE, WHITE, YELLOW);
    c.fill(-82, Y + 7, -43, -68, Y + 8, -26, GOLD); // bold overhanging yellow roof slab (f_027!)
    c.door(-69, Y, -35, 1, B.IRON_DOOR);
    c.set(-75, Y, -35, furn('aquarium', { facing: 1 }));
    c.set(-75, Y + 6, -35, LAMP_ON);
  }

  // Red & Yellow Playground House with Rainbow Arch & Slide (X = -66..-52, Z = -40..-26, f_027, f_034, VYOqQ8-uq5k!)
  if (c.hits(-67, -42, -50, -25)) {
    c.fill(-66, Y - 1, -40, -52, Y - 1, -26, ASHLAR);
    // Open red-pillar & yellow-gable playground pavilion (mCyKGC9OKps, VYOqQ8-uq5k)
    for (const px of [-64, -54]) for (const pz of [-38, -28]) c.fill(px, Y, pz, px + 1, Y + 6, pz + 1, RED);
    c.fill(-64, Y + 6, -38, -53, Y + 6, -27, GOLD);
    c.gableX(-64, Y + 7, -38, -53, -27, RED, GOLD, 1);
    // Colorful rainbow slide descending on the East side
    for (let s = 0; s < 5; s++) {
      c.fill(-53 + s, Y + 4 - s, -34, -53 + s, Y + 4 - s, -32, [RED, ORANGE, GOLD, GREEN, BLUE][s]!);
    }
    // Cute White Mini-Cottage tucked in the corner (f_027 foreground left!)
    c.box(-66, Y - 1, -30, -61, Y + 3, -26, WHITE, OAK, WHITE);
    c.door(-61, Y, -28, 1);
    c.set(-59, Y + 5, -33, HANG_LANTERN);
  }
}

// ------------------------------------------------------------------ 22. Yellow ŠKOLA School + Czech Flag + Blue-White House (f_049..050, K8WXMha30UE, Gbj6knz3qss)

function buildSkolaAndBlueHouse(c: Canvas) {
  if (!c.hits(-83, -90, -50, -62)) return;
  const Y = HELIX_Y;

  // Bright Yellow 2-story ŠKOLA School Building (X = -80..-62, Z = -87..-66)
  c.box(-80, Y - 1, -87, -62, Y + 10, -66, YELLOW, OAK, WHITE);
  c.fill(-81, Y + 10, -88, -61, Y + 11, -65, WHITE); // crisp white roof cornice (f_049!)
  // Two rows of tall school classroom windows
  for (let wx = -78; wx <= -64; wx += 4) {
    c.fill(wx, Y + 1, -66, wx + 2, Y + 3, -66, GLASS);
    c.fill(wx, Y + 6, -66, wx + 2, Y + 8, -66, GLASS);
  }
  // Gray stone entrance gate arch in front (f_049!)
  c.fill(-74, Y, -64, -74, Y + 4, -64, ASHLAR);
  c.fill(-68, Y, -64, -68, Y + 4, -64, ASHLAR);
  c.fill(-74, Y + 4, -64, -68, Y + 4, -64, ASHLAR);
  c.fill(-72, Y, -66, -69, Y + 3, -66, YELLOW);
  c.door(-71, Y, -66, 0);
  c.door(-70, Y, -66, 0);

  // Iconic bold royal-blue 'SKOLA' rooftop letters (K8WXMha30UE, Gbj6knz3qss!)
  c.text(-80, Y + 12, -65, 1, 0, 'SKOLA', BLUE, 1);

  // Waving Czech Flag on rooftop flagpole (K8WXMha30UE middle!)
  for (let y = Y + 12; y <= Y + 20; y++) c.set(-64, y, -74, FENCE);
  c.fill(-63, Y + 19, -74, -58, Y + 20, -74, WHITE);
  c.fill(-63, Y + 17, -74, -58, Y + 18, -74, RED);
  c.fill(-63, Y + 17, -74, -62, Y + 20, -74, BLUE);
  c.set(-61, Y + 18, -74, BLUE);
  c.set(-61, Y + 19, -74, BLUE);

  // Schoolroom interior: desks & blackboard
  c.fill(-79, Y + 5, -86, -63, Y + 5, -67, BIRCH);
  c.fill(-76, Y + 1, -86, -66, Y + 3, -86, BLACK); // chalkboard
  for (const dz of [-81, -76, -71]) for (const dx of [-76, -71, -66]) {
    c.set(dx, Y, dz, furn('desk', { facing: 2, finish: 0 }));
    c.set(dx, Y, dz + 1, furn('chair', { facing: 2, finish: 0 }));
  }
  for (const [lx, lz] of [[-76, -84], [-71, -84], [-66, -84], [-76, -72], [-71, -76], [-66, -72]] as const) {
    c.set(lx, Y + 4, lz, LAMP_ON);
  }
  c.set(-71, Y + 9, -76, LAMP_ON);

  // Neighboring Blue-and-White Gable House right East of ŠKOLA (seen on right of f_049!)
  c.box(-60, Y - 1, -83, -51, Y + 7, -69, CYAN, OAK, WHITE);
  c.fill(-59, Y, -69, -52, Y + 6, -69, WHITE);
  c.gableZ(-60, Y + 7, -83, -51, -69, WHITE, WHITE, 1);
  c.fill(-57, Y + 1, -69, -54, Y + 2, -69, GLASS);
  c.door(-55, Y, -69, 0);
  c.set(-55, Y + 6, -76, HANG_LANTERN);
}

// ------------------------------------------------------------------ 23. Grand Red Brick School / Town Hall + Parked Police Car + Fountain (f_051..058)

function buildRedBrickSchool(c: Canvas) {
  const Y = HELIX_Y;

  // Symmetrical 3-story Red Brick School / Firehouse with twin Ashlar stone-brick towers (f_054!)
  if (c.hits(-85, -123, -51, -95)) {
    const x0 = -83, x1 = -53, z0 = -120, z1 = -98;
    // Left & right 2-story wings
    c.box(x0, Y - 1, z0 + 2, x1, Y + 10, z1, BRICK, OAK, PINE);
    // Tall 3-story central hall
    c.box(-74, Y - 1, z0, -62, Y + 15, z1, BRICK, OAK, PINE);
    // Iconic twin Ashlar stone-brick towers framing the central facade (exact detail from f_054!)
    c.fill(-75, Y, z1 - 2, -73, Y + 16, z1 + 1, ASHLAR);
    c.fill(-63, Y, z1 - 2, -61, Y + 16, z1 + 1, ASHLAR);
    // White horizontal cornice trim belt between stories
    c.fill(x0, Y + 5, z1, x1, Y + 5, z1, WHITE);
    // Warm timber gable roofs on wings & central hall
    c.gableX(x0, Y + 10, z0 + 2, -75, z1, OAK, BRICK, 1);
    c.gableX(-61, Y + 10, z0 + 2, x1, z1, OAK, BRICK, 1);
    c.gableX(-74, Y + 15, z0, -62, z1, OAK, BRICK, 1);

    // Tall symmetric gridded glass windows across all 3 stories (f_054!)
    for (const wx of [-80, -77, -59, -56]) {
      c.fill(wx, Y + 1, z1, wx + 1, Y + 3, z1, GLASS);
      c.fill(wx, Y + 7, z1, wx + 1, Y + 8, z1, GLASS);
    }
    for (const wx of [-71, -67]) {
      c.fill(wx, Y + 3, z1, wx + 2, Y + 6, z1, GLASS);
      c.fill(wx, Y + 8, z1, wx + 2, Y + 11, z1, GLASS);
      c.fill(wx, Y + 13, z1, wx + 2, Y + 14, z1, GLASS);
    }

    // Double oak entrance doors & stone approach
    c.fill(-70, Y, z1, -66, Y + 2, z1, BRICK);
    c.door(-69, Y, z1, 0);
    c.door(-68, Y, z1, 0);
    c.fill(-70, Y - 1, z1 + 1, -66, Y - 1, -96, ASHLAR);

    // Interior hall & warm lighting
    c.fill(-73, Y + 6, z0 + 1, -63, Y + 6, z1 - 1, OAK);
    c.set(-68, Y + 4, -108, furn('chandelier', {}));
    c.set(-78, Y + 4, -108, HANG_LANTERN);
    c.set(-58, Y + 4, -108, HANG_LANTERN);
  }

  // Parked Police Car right outside the Red Brick School on Far North Avenue (f_055, f_058!)
  c.policeCar(-60, Y, -93, true);

  // Iconic Red-Rimmed Park Water Fountain Plaza (seen in f_051!)
  if (c.hits(-47, -108, -41, -102)) {
    miniFountain(c, -44, Y, -105, RED);
  }
}

// ------------------------------------------------------------------ 24. Cozy Yellow/Oak Chest Cottage (homage to m4uvvyyvQ-c!)

function buildChestCottage(c: Canvas) {
  if (!c.hits(-43, -118, -19, -96)) return;
  const Y = HELIX_Y;

  // Warm ochre & oak cottage with terracotta clay-tile roof (m4uvvyyvQ-c sheet_01 row 4-5!)
  c.box(-40, Y - 1, -114, -22, Y + 5, -99, PEACH, BLACK_BRICK, OAK);
  for (const px of [-40, -22]) for (const pz of [-114, -99]) c.fill(px, Y, pz, px, Y + 5, pz, OAK_LOG);
  c.gableX(-40, Y + 5, -114, -22, -99, ROOF_TILE, PEACH, 1);

  // Front windows & door
  c.fill(-37, Y + 1, -99, -35, Y + 2, -99, GLASS);
  c.fill(-27, Y + 1, -99, -25, Y + 2, -99, GLASS);
  c.door(-31, Y, -99, 0);

  // Interior from m4uvvyyvQ-c: dark floor, stone fireplace chimney, enchanting table, gold piles & GIANT CHEST!
  c.fill(-25, Y, -112, -23, Y + 11, -110, ASHLAR);
  c.set(-24, Y, -110, B.CAMPFIRE);
  c.set(-24, Y + 1, -110, AIR);
  c.set(-37, Y, -111, RUNE_TABLE);
  c.set(-38, Y, -112, BOOKSHELF);
  c.set(-37, Y, -112, BOOKSHELF);
  c.set(-36, Y, -112, BOOKSHELF);
  c.set(-27, Y, -105, GOLD);
  c.set(-26, Y, -104, GOLD);
  c.set(-26, Y, -105, AQUA_GLOW);
  // Giant walk-in oak Chest centerpiece (direct nod to 'POSTAVIL NEJMENŠÍ DŮM V TRUHLE!'!)
  c.box(-35, Y - 1, -108, -29, Y + 4, -103, OAK, OAK, OAK);
  c.walls(-35, Y + 3, -108, -29, Y + 3, -103, PINE);
  c.set(-32, Y + 2, -103, WHITE); // silver chest latch!
  c.door(-32, Y, -103, 0);
  c.bed(-34, Y, -106, 2); // tiny cozy bed inside the giant chest!
  c.set(-31, Y + 4, -106, HANG_LANTERN);
  c.set(-26, Y + 4, -102, HANG_LANTERN);
}

// ------------------------------------------------------------------ 25. Black & Cyan GYM Building (ERM2vBwC9-g)

function buildGym(c: Canvas) {
  if (!c.hits(57, -36, 83, -23)) return;
  const Y = HELIX_Y;

  // Sleek charcoal-black & bright cyan modern gym building (X = 59..81, Z = -34..-25, ERM2vBwC9-g!)
  c.box(59, Y - 1, -34, 81, Y + 7, -25, BLACK, ASHLAR, BLACK);
  // Wide cyan-tinted front showcase windows flanking the entrance so the weight benches gleam from Center Ave
  c.fill(61, Y + 1, -25, 65, Y + 4, -25, GLASS_CYAN);
  c.fill(75, Y + 1, -25, 79, Y + 4, -25, GLASS_CYAN);
  // Bright cyan accent entrance arch facing South toward Center Ave
  c.fill(66, Y, -25, 74, Y + 4, -25, TEAL_BRIGHT);
  c.fill(68, Y, -25, 72, Y + 3, -25, GLASS_CYAN);
  c.door(70, Y, -25, 0);
  // Huge bold 3D RED 'GYM' letters standing tall on the roof (exact match to ERM2vBwC9-g!)
  c.text(64, Y + 8, -25, 1, 0, 'GYM', RED, 1);
  c.text(64, Y + 8, -26, 1, 0, 'GYM', RED, 1);

  // Full-length mirrored glass panels & bright overhead LED ceiling lights
  c.fill(61, Y + 1, -34, 66, Y + 4, -34, GLASS_WHITE);
  c.fill(74, Y + 1, -34, 79, Y + 4, -34, GLASS_WHITE);
  for (const lx of [63, 70, 77]) for (const lz of [-32, -28]) c.set(lx, Y + 6, lz, LAMP_ON);

  // Seamless flush rubber training floors (cyan west lifting zone & crimson east powerlifting zone)
  c.fill(60, Y - 1, -33, 67, Y - 1, -26, CYAN);
  c.fill(73, Y - 1, -33, 80, Y - 1, -26, B.voxel(B.WOOL, 2));

  // --- West Lifting Zone: 2 Olympic Bench Presses, Power Squat Rack, Dumbbell Racks, Kettlebells & Deadlift Bar ---
  c.modern(62, Y, -31, 'bench_press', 0);
  c.modern(66, Y, -31, 'bench_press', 0);
  c.modernTall(62, Y, -33, 'squat_rack', 0);
  c.modern(60, Y, -29, 'dumbbell_rack', 1);
  c.modern(60, Y, -27, 'dumbbell_rack', 1);
  c.modern(62, Y, -27, 'kettlebell_set', 2);
  c.modern(65, Y, -27, 'loaded_barbell', 0);

  // --- Center Audio, Wall TV & Stocked Protein Fridge ---
  c.modernTall(68, Y, -33, 'speaker_tower', 0);
  c.modern(69, Y + 2, -33, 'flat_tv', 0);
  c.modern(70, Y + 2, -33, 'flat_tv', 0);
  c.modernTall(71, Y, -33, 'modern_fridge', 0); // Stocked Gym Protein & Hydration Fridge!
  c.modernTall(73, Y, -33, 'speaker_tower', 0);

  // --- East Powerlifting Zone: 2 More Bench Presses, Power Squat Rack, Dumbbell Racks, Kettlebells & Deadlift Bar ---
  c.modern(75, Y, -31, 'bench_press', 0);
  c.modern(79, Y, -31, 'bench_press', 0);
  c.modernTall(78, Y, -33, 'squat_rack', 0);
  c.modern(80, Y, -29, 'dumbbell_rack', 3);
  c.modern(80, Y, -27, 'dumbbell_rack', 3);
  c.modern(75, Y, -27, 'loaded_barbell', 0);
  c.modern(78, Y, -27, 'kettlebell_set', 2);
}

// ------------------------------------------------------------------ 26a. Modern White Glass Villa with Pool (NXd1h3SFbqw, EPsZ30qmRgc, HWf0vzis-VE)

function buildModernWhiteVilla(c: Canvas) {
  if (!c.hits(57, 23, 87, 50)) return;
  const Y = HELIX_Y;

  // Sleek 2-story white luxury coastal villa with panoramic glass & backyard infinity pool
  c.fill(58, Y - 1, 24, 85, Y - 1, 48, TURF);
  c.box(60, Y - 1, 26, 82, Y + 5, 38, WHITE, BIRCH, WHITE);
  c.box(64, Y + 5, 27, 83, Y + 11, 39, WHITE, OAK, WHITE);
  // Floor-to-ceiling modern glass walls
  c.fill(63, Y + 1, 26, 79, Y + 3, 26, GLASS);
  c.fill(63, Y + 1, 38, 79, Y + 3, 38, GLASS);
  c.fill(67, Y + 7, 39, 80, Y + 9, 39, GLASS);
  c.fill(70, Y, 26, 72, Y + 3, 26, WHITE);
  c.door(71, Y, 26, 2);
  // Sun deck & coastal swimming pool (Z = 40..46)
  c.fill(61, Y - 1, 39, 81, Y - 1, 47, WHITE);
  c.fill(64, Y - 3, 41, 78, Y - 3, 45, LIGHT_GRAY);
  c.fill(64, Y - 2, 41, 78, Y - 1, 45, WATER);
  c.set(71, Y - 3, 43, GLOWSTONE);
  // Furnishings
  c.set(64, Y, 32, furn('sofa', { facing: 0, colour: 0 }));
  c.set(65, Y, 32, furn('sofa', { facing: 0, colour: 0 }));
  c.set(76, Y, 32, furn('table', { finish: 5 }));
  c.set(71, Y + 4, 32, furn('chandelier', {}));
  c.palm(83, Y, 45, 7, -1, -1);
}

// ------------------------------------------------------------------ 26b. Orange Cat / Tiger Head House overlooking the Beach (HWf0vzis-VE, CVM3HKYjfvg)

function buildOrangeCatHouse(c: Canvas) {
  if (!c.hits(25, 23, 45, 43)) return;
  const Y = HELIX_Y;
  const x0 = 27, x1 = 41, z0 = 26, z1 = 40;

  // Bright orange pixel-art Cat/Tiger Head House perched above the beach bluff!
  c.box(x0, Y - 1, z0, x1, Y + 11, z1, ORANGE, OAK, ORANGE);
  // Cute cat ears on top
  for (let k = 0; k < 4; k++) {
    c.fill(x0 + 1 + k, Y + 12 + k, z0 + 1, x0 + 4 - (k >> 1), Y + 12 + k, z0 + 3, ORANGE);
    c.fill(x1 - 4 + (k >> 1), Y + 12 + k, z0 + 1, x1 - 1 - k, Y + 12 + k, z0 + 3, ORANGE);
  }
  // Black tiger stripes on sides & forehead
  for (const sx of [x0 + 6, x0 + 8]) c.fill(sx, Y + 9, z0, sx, Y + 11, z0, BLACK);
  for (const sy of [Y + 4, Y + 7]) {
    c.fill(x0, sy, z0 + 4, x0, sy, z1 - 4, BLACK);
    c.fill(x1, sy, z0 + 4, x1, sy, z1 - 4, BLACK);
  }
  // Cute cat face on North wall (Z = z0, facing town) & South wall (facing beach)
  for (const fz of [z0, z1]) {
    // White muzzle
    c.fill(x0 + 4, Y + 1, fz, x1 - 4, Y + 4, fz, WHITE);
    // Pink nose
    c.fill(x0 + 6, Y + 3, fz, x0 + 8, Y + 4, fz, PINK);
    // Black eyes with white gleam
    c.fill(x0 + 3, Y + 6, fz, x0 + 4, Y + 8, fz, BLACK);
    c.set(x0 + 4, Y + 8, fz, WHITE);
    c.fill(x1 - 4, Y + 6, fz, x1 - 3, Y + 8, fz, BLACK);
    c.set(x1 - 4, Y + 8, fz, WHITE);
  }
  c.fill(x0 + 7, Y, z0, x0 + 7, Y + 1, z0, AIR);
  c.door(x0 + 7, Y, z0, 2);
  c.bed(x0 + 3, Y, z0 + 5, 1);
  c.set(x0 + 7, Y + 9, z0 + 7, HANG_LANTERN);
}

// ------------------------------------------------------------------ 26c. Sandy Ocean Bay, Blue Waterslide & Giant Wooden Pirate Ship (f_021, HWf0vzis-VE, CVM3HKYjfvg)

function buildBayAndPirateShip(c: Canvas) {
  const Y = HELIX_Y;

  // Blue curved waterslide descending from Helix's garden down into the sandy bay (f_021!)
  if (c.hits(-12, 20, -3, 37)) {
    for (let i = 0; i < 12; i++) {
      const sy = Y + 4 - Math.floor(i * 0.52);
      const sz = 22 + i;
      const sx = -8 + Math.round(Math.sin(i * 0.35) * 1.5);
      c.fill(sx - 1, sy, sz, sx + 1, sy, sz, TEAL_BRIGHT);
      c.set(sx - 1, sy + 1, sz, CYAN);
      c.set(sx + 1, sy + 1, sz, CYAN);
      c.set(sx, sy + 1, sz, WATER);
      if (i % 4 === 0) c.fill(sx, SEA - 2, sz, sx, sy - 1, sz, WHITE);
    }
  }

  // Beach palm trees & hot tub overlooking the cove (f_021, CVM3HKYjfvg)
  c.palm(-20, Y - 1, 29, 7, 1, 1);
  c.palm(-46, Y - 1, 31, 8, 1, 0);
  c.palm(14, Y - 1, 27, 7, -1, 1);
  c.palm(22, Y - 1, 33, 8, -1, 1);

  // Giant Wooden Pirate Ship anchored in the bay (X = -14..+20, Z = 48..66, f_021, HWf0vzis-VE!)
  if (!c.hits(-18, 44, 24, 70)) return;
  const sx = 2, sz = 56, wy = SEA; // water surface is SEA = 64

  // Curved timber ship hull (length 30 blocks along X, beam 11 blocks along Z, bow pointing East +X!)
  for (let dx = -14; dx <= 15; dx++) {
    // Taper hull at stern (-X) and sharp prow (+X)
    const bowTaper = dx > 5 ? Math.max(0, 1 - (dx - 5) / 11) : 1;
    const sternTaper = dx < -8 ? Math.max(0.45, 1 - (-8 - dx) / 10) : 1;
    const halfBeam = Math.max(1, Math.round(5 * bowTaper * sternTaper));
    const sheer = dx > 8 ? Math.floor((dx - 8) / 3) : dx < -7 ? Math.floor((-7 - dx) / 3) : 0;

    for (let dy = -2; dy <= 4 + sheer; dy++) {
      const y = wy + dy;
      const w = dy < 0 ? Math.max(1, halfBeam - (-dy)) : halfBeam;
      for (let dz = -w; dz <= w; dz++) {
        const edge = Math.abs(dz) === w || dx === -14 || dx === 15;
        if (dy <= 1) {
          c.set(sx + dx, y, sz + dz, edge || dy === -2 ? PINE : dy === 1 ? OAK : AIR);
        } else if (dy <= 3 + sheer) {
          if (edge) {
            // Gunwale rail & cannon ports
            const port = dy === 2 && Math.abs(dx) <= 7 && (dx & 3) === 0;
            c.set(sx + dx, y, sz + dz, port ? BLACK : dy === 3 + sheer ? OAK : PINE);
          } else {
            c.set(sx + dx, y, sz + dz, AIR);
          }
        }
      }
    }
  }
  // Raised stern captain's cabin & aft quarterdeck
  c.box(sx - 13, wy + 2, sz - 4, sx - 6, wy + 6, sz + 4, PINE, OAK, OAK);
  c.fill(sx - 13, wy + 4, sz - 2, sx - 13, wy + 5, sz + 2, GLASS_WHITE);
  c.door(sx - 6, wy + 3, sz, 1);
  c.set(sx - 10, wy + 3, sz, B.voxel(CRATE, 1));
  c.set(sx - 11, wy + 3, sz - 2, GOLD);
  c.set(sx - 9, wy + 5, sz, HANG_LANTERN);

  // Slanted bowsprit pointing East (+X) with white triangular jib sail (f_021!)
  for (let i = 0; i < 8; i++) {
    c.set(sx + 15 + i, wy + 4 + (i >> 1), sz, OAK_LOG);
    if (i >= 1 && i <= 6) {
      for (let h = 1; h <= 7 - i; h++) c.set(sx + 13 + i, wy + 6 + h, sz, WHITE_WOOL);
    }
  }

  // Main Mast (cx = sx, cz = sz) & Fore Mast (cx = sx + 8, cz = sz)
  for (let y = wy + 2; y <= wy + 21; y++) c.set(sx, y, sz, PINE_LOG);
  for (let y = wy + 2; y <= wy + 17; y++) c.set(sx + 8, y, sz, PINE_LOG);
  // Crow's nest at top of main mast
  c.fill(sx - 1, wy + 18, sz - 1, sx + 1, wy + 18, sz + 1, OAK);
  c.walls(sx - 1, wy + 19, sz - 1, sx + 1, wy + 19, sz + 1, FENCE);
  c.set(sx, wy + 21, sz, LANTERN);
  // Yardarms
  c.fill(sx, wy + 16, sz - 6, sx, wy + 16, sz + 6, OAK_LOG);
  c.fill(sx, wy + 7, sz - 6, sx, wy + 7, sz + 6, OAK_LOG);
  c.fill(sx + 8, wy + 14, sz - 5, sx + 8, wy + 14, sz + 5, OAK_LOG);

  // Iconic Black JOLLY ROGER Skull-and-Crossbones Mainsail (facing North & South, f_021, HWf0vzis-VE!)
  const skull: readonly string[] = [
    'BBBBBBBBBBB',
    'BBBWWWWWBBB',
    'BBWWWWWWWBB',
    'BBWBBWBBWBB',
    'BBWWWWWWWBB',
    'BBBWWBWWBBB',
    'BBWBBBBBWBB',
    'BBBBWWWBBBB',
    'BBWBBBBBWBB',
    'BBBBBBBBBBB',
  ];
  for (let row = 0; row < skull.length; row++) {
    const line = skull[skull.length - 1 - row]!;
    const billow = row >= 2 && row <= 7 ? 1 : 0; // wind-filled curve!
    for (let col = 0; col < line.length; col++) {
      c.set(sx + 1 + billow, wy + 7 + row, sz - 5 + col, line[col] === 'W' ? WHITE_WOOL : BLACK);
    }
  }

  // Billowing crisp White Fore-Sail on fore mast (f_021!)
  for (let row = 0; row < 8; row++) {
    const billow = row >= 1 && row <= 6 ? 1 : 0;
    for (let dz = -4; dz <= 4; dz++) {
      c.set(sx + 9 + billow, wy + 7 + row, sz + dz, WHITE_WOOL);
    }
  }

  // Pirate flag at top of main mast
  c.fill(sx - 3, wy + 20, sz, sx - 1, wy + 21, sz, BLACK);
  c.set(sx - 2, wy + 21, sz, WHITE_WOOL);
}

// ------------------------------------------------------------------ Master Chunk Entry Point for Helix's Town

/** Generates one 32x32 chunk of Helix's Town + surrounding bay & scenic countryside. */
export function generateHelixChunk(t: Terrain, cx: number, cz: number, blocks: Uint16Array, biomes: Uint8Array, climate: Uint8Array): number {
  const X0 = cx * CS, Z0 = cz * CS;
  const c = new Canvas(cx, cz, blocks);
  let maxY = HELIX_Y;

  // 1. Base terrain strata, coastal bay water, beach sand, and surrounding meadows
  for (let lz = 0; lz < CS; lz++) for (let lx = 0; lx < CS; lx++) {
    const wx = X0 + lx, wz = Z0 + lz;
    const col = helixColumn(wx, wz);
    const top = Math.floor(col.h) - 1;
    const base = (((lz << 5) | lx) << 8);
    biomes[lz * CS + lx] = col.biome;
    climate[lz * CS + lx] = climateByte(0.05, 0.25, col.biome);

    const scan = Math.max(top, SEA - 1);
    if (scan > maxY) maxY = scan;
    for (let y = 0; y <= scan; y++) {
      if (y === 0 || (y < 3 && (hash3(wx, y, wz, t.seed) & 3) >= y)) {
        blocks[base + y] = ROOTROCK;
      } else if (y > top) {
        blocks[base + y] = WATER;
      } else if (y === top) {
        blocks[base + y] = col.coastal && top <= SEA + 1 ? SAND : TURF;
      } else if (y >= top - 3) {
        blocks[base + y] = col.coastal && top <= SEA + 1 ? SANDSTONE : DIRT;
      } else if (y < 30) {
        blocks[base + y] = SLATE;
      } else {
        blocks[base + y] = STONE;
      }
    }

    // Underwater coral & seagrass in the Pirate Ship Bay
    if (col.coastal && top < SEA - 2 && top > SEA - 9 && blocks[base + top + 1] === WATER) {
      const h = hash3(wx, 19, wz, t.seed);
      const p = (h & 255) / 255;
      if (p < 0.14) blocks[base + top + 1] = B.SEAGRASS;
      else if (p < 0.20 && top < SEA - 3) blocks[base + top + 1] = B.voxel(B.CORAL, (h >>> 8) % 6);
    }

    // Natural trees & flowers on the distant countryside hills outside Helix's Town
    const outsideTown = wx < -124 || wx > 98 || wz < -134 || (wz > 34 && !col.coastal);
    if (outsideTown && top >= SEA + 1 && blocks[base + top] === TURF) {
      const h = hash3(wx, 41, wz, t.seed);
      const r = (h & 1023) / 1023;
      if (r < 0.015) blocks[base + top + 1] = B.voxel(B.FLOWER, (h >>> 10) % 6);
      else if (r > 0.92) blocks[base + top + 1] = B.TALLGRASS;
    }
  }

  // Scattered scenic countryside trees outside the town perimeter
  for (let lz = 0; lz < CS; lz += 8) for (let lx = 0; lx < CS; lx += 8) {
    const wx = X0 + lx + (Math.abs(hash3(X0 + lx, 3, Z0 + lz, 11)) % 5);
    const wz = Z0 + lz + (Math.abs(hash3(X0 + lx, 7, Z0 + lz, 17)) % 5);
    const outsideTown = wx < -128 || wx > 102 || wz < -138 || wz > 78;
    if (!outsideTown) continue;
    const col = helixColumn(wx, wz);
    if (col.coastal || col.h < SEA + 2) continue;
    const h = hash3(wx, 83, wz, t.seed);
    if ((h & 7) === 0) c.tree(wx, Math.floor(col.h), wz, ((h >>> 4) & 3) === 0);
  }

  // 2. Town roads, hedges, streetlamps & park lawns
  paintRoadsAndParks(c);

  // 3. All 26 iconic landmarks of Helix's Town (automatically AABB chunk-culled!)
  buildCore(c);
  buildLandmarks(c);
  buildDistricts(c);

  // Compute exact maxY for lighting & meshing
  for (let i = 0; i < CS * CS; i++) {
    const base = i << 8;
    for (let y = WORLD_H - 1; y > maxY; y--) {
      if (blocks[base + y]) { maxY = y; break; }
    }
  }
  return maxY;
}
