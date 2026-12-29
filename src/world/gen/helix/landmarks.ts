import * as B from '../../blocks.ts';
import {
  AIR, AQUA_GLOW, ASHLAR, BARS, BIRCH, BIRCH_STAIRS, BLACK,
  BLACK_BRICK, BLACK_CRACKED, BLACKSTONE, BLUE, BOOKSHELF, Canvas, CRATE,
  DARK_SLATE, DIRT, FENCE, furn, GILDED, GLASS, GLASS_BLACK, GLASS_BLUE, GLASS_CYAN,
  GLASS_RED, GLASS_WHITE, GLOWSTONE, GOLD, GREEN, HANG_LANTERN, HEDGE, HELIX_Y,
  LAMP_ON, LANTERN, LIGHT_GRAY, OAK, OAK_LOG, ORANGE, PEACH, PINE,
  PINE_FENCE, PINE_LEAF, PINE_LOG, PINK, PLASTER, RED,
  ROOF_SLATE, RUNE_TABLE, SANDSTONE, SLATE, SOUL_LANTERN, TEAL_BRIGHT, TURF,
  WATER, WHITE, WORKBENCH, YELLOW,
} from './palette.ts';
import { miniFountain } from './layout.ts';

/** Builds the iconic character, commercial, and tower landmarks of Helix's Town. */
export function buildLandmarks(c: Canvas) {
  buildRedSunglassesHouse(c);
  buildGiantMushroomHouse(c);
  buildIkeaAndToy(c);
  buildBurgerStand(c);
  buildMarioHeadHouse(c);
  buildDarkCastle(c);
  buildOverpassAndSkyscraper(c);
  buildPoliceStation(c);
  buildRedBarn(c);
  buildGiantTreehouse(c);
  buildRainbowTower(c);
}

// ------------------------------------------------------------------ 7. Kevin's Giant Red Sunglasses House + Balcony, Splash Pool & Water Slide (f_012..016, pLANAN3IJlQ, _1JkImb7J5A, J-dOBc-lf74)

function buildRedSunglassesHouse(c: Canvas) {
  if (!c.hits(-45, -2, -19, 28)) return;
  const Y = HELIX_Y;

  // Level lawn pad & clear stray tallgrass/wildflowers under Kevin's South balcony/pool deck so nothing floats
  c.fill(-43, Y - 5, 16, -21, Y - 2, 27, DIRT);
  c.fill(-43, Y - 1, 16, -21, Y - 1, 27, TURF);
  c.fill(-43, Y, 17, -21, Y + 12, 27, AIR);

  // Bold 2-story crimson modern sunglasses house (X = -42..-22, Z = 0..16, Y = 66..78)
  c.box(-42, Y - 1, 0, -22, Y + 12, 16, RED, OAK, RED);
  // Warm oak 2nd-floor slab (Y + 5 = 71) splitting Ground Floor (66..70) & 2nd Floor VIP Lounge (72..77)
  c.fill(-41, Y + 5, 1, -23, Y + 5, 15, OAK);
  // Subtle barrel-curved crimson roof trim along top outer edges (pLANAN3IJlQ_3)
  c.fill(-42, Y + 12, 0, -42, Y + 12, 16, AIR);
  c.fill(-22, Y + 12, 0, -22, Y + 12, 16, AIR);
  c.fill(-41, Y + 12, 0, -23, Y + 12, 16, RED);
  c.fill(-40, Y + 13, 0, -24, Y + 13, 16, RED);
  // Flush recessed ceiling lights on Ground Floor (Y + 5) & 2nd Floor (Y + 12)
  for (const lx of [-38, -32, -26]) for (const lz of [4, 11]) {
    c.set(lx, Y + 5, lz, LAMP_ON);
    c.set(lx, Y + 12, lz, LAMP_ON);
  }

  // Iconic giant protruding black-framed tinted-glass sunglasses / visor on East wall (facing Helix's Villa!)
  const vx = -21;
  c.fill(vx, Y + 4, 2, vx, Y + 10, 14, BLACK);
  c.fill(vx, Y + 5, 3, vx, Y + 9, 7, GLASS_RED);
  c.fill(vx, Y + 5, 9, vx, Y + 9, 13, GLASS_RED);
  c.fill(vx, Y + 4, 8, vx, Y + 6, 8, AIR);
  // White shine streaks inside the sunglasses lenses (f_012!)
  c.set(vx, Y + 8, 4, GLASS_WHITE); c.set(vx, Y + 7, 5, GLASS_WHITE);
  c.set(vx, Y + 8, 10, GLASS_WHITE); c.set(vx, Y + 7, 11, GLASS_WHITE);
  // Glass behind the upper lenses so crimson light streams into the 2nd floor penthouse
  c.fill(-22, Y + 6, 3, -22, Y + 9, 7, GLASS);
  c.fill(-22, Y + 6, 9, -22, Y + 9, 13, GLASS);

  // North facade (Z = 0, facing Giant Red Mushroom House): panoramic glass with signature vertical white louver mullions (pLANAN3IJlQ_3, _1JkImb7J5A!)
  c.fill(-39, Y + 1, 0, -25, Y + 4, 0, GLASS);
  c.fill(-39, Y + 7, 0, -25, Y + 10, 0, GLASS);
  for (const mx of [-38, -35, -32, -29, -26]) {
    c.fill(mx, Y + 1, 0, mx, Y + 4, 0, WHITE);
    c.fill(mx, Y + 7, 0, mx, Y + 10, 0, WHITE);
  }
  // West facade (X = -42, facing IKEA & TOY Store): bright side windows
  c.fill(-42, Y + 1, 10, -42, Y + 3, 14, GLASS);
  c.fill(-42, Y + 7, 3, -42, Y + 10, 13, GLASS);
  // South facade (Z = 16): wide walk-out balcony archway on Ground Floor + panoramic windows & balcony door on 2nd Floor
  c.fill(-33, Y, 16, -29, Y + 3, 16, AIR);
  c.fill(-36, Y + 7, 16, -25, Y + 10, 16, GLASS);
  c.fill(-41, Y + 6, 16, -39, Y + 8, 16, RED);
  c.door(-40, Y + 6, 16, 0);

  // Front entrance under the sunglasses with crisp white entry porch, plant & hanging lanterns (pLANAN3IJlQ/sb_06)
  c.door(-22, Y, 8, 1);
  c.fill(-21, Y - 1, 7, -20, Y - 1, 9, WHITE);
  c.set(-21, Y, 6, furn('houseplant', { style: 1, colour: 2 }));
  c.set(-21, Y + 3, 7, HANG_LANTERN);
  c.set(-21, Y + 3, 9, HANG_LANTERN);

  // ==================== GROUND FLOOR INTERIOR (Y = 66..70) ====================

  // Central crimson-and-white woven foyer rug
  for (let z = 6; z <= 10; z++) for (let x = -31; x <= -26; x++) {
    const border = x === -31 || x === -26 || z === 6 || z === 10;
    c.set(x, Y, z, B.voxel(B.CARPET, border ? 2 : 0));
  }

  // 1. Massive Cinema TV & Red Sofa Lounge along West Wall (_1JkImb7J5A/sb_01 Panels 2, 3, 6-8)
  c.fill(-41, Y + 2, 4, -41, Y + 3, 7, BLACK); // giant cinema bezel frame above smart TV
  for (let z = 4; z <= 7; z++) {
    c.modern(-41, Y, z, 'tv_cabinet', 1);
    c.modern(-41, Y + 1, z, 'flat_tv', 1);
  }
  c.modernTall(-41, Y, 3, 'speaker_tower', 1);
  c.modernTall(-41, Y, 8, 'speaker_tower', 1);
  c.set(-41, Y, 9, furn('table', { finish: 1 }));
  c.modern(-41, Y + 1, 9, 'game_console', 1);
  for (let z = 4; z <= 8; z++) c.set(-36, Y, z, furn('sofa', { facing: 3, colour: 2 }));
  c.set(-38, Y, 5, furn('coffee_table', { finish: 0 }));
  c.set(-38, Y, 6, furn('coffee_table', { finish: 0 }));
  c.set(-38, Y + 1, 5, furn('tea_set', { facing: 1, colour: 0 }));
  c.set(-38, Y + 1, 6, furn('table_lamp', { finish: 0, colour: 2, on: true }));

  // 2. Kevin's RGB Gaming & Streaming Corner (NW corner, _1JkImb7J5A/sb_01 Panel 4!)
  c.set(-41, Y, 1, furn('desk', { facing: 1, finish: 1 }));
  c.set(-41, Y, 2, furn('desk', { facing: 1, finish: 1 }));
  c.modern(-41, Y + 1, 1, 'desktop_pc', 1);
  c.modern(-41, Y + 1, 2, 'dual_monitor_pc', 1);
  c.modern(-40, Y, 1, 'gaming_chair', 3);
  c.modern(-40, Y, 2, 'gaming_chair', 3);
  c.set(-38, Y, 1, BOOKSHELF);
  c.set(-37, Y, 1, BOOKSHELF);
  c.set(-38, Y + 1, 1, LANTERN);

  // 3. Kevin's Cozy Bedroom Corner & Diamond Stash Chests (NE corner, _1JkImb7J5A/sb_01 Panel 1!)
  c.plushBed(-26, Y, 2, 0, 5, 2);
  c.plushBed(-25, Y, 2, 0, 5, 2);
  c.set(-27, Y, 1, furn('nightstand', { facing: 0, finish: 5 }));
  c.set(-27, Y + 1, 1, furn('table_lamp', { finish: 5, colour: 0, on: true }));
  c.set(-24, Y, 1, furn('nightstand', { facing: 0, finish: 5 }));
  c.set(-24, Y + 1, 1, furn('table_lamp', { finish: 5, colour: 0, on: true }));
  c.furnTall(-23, Y, 2, 'wardrobe', { facing: 3, finish: 5 });
  c.set(-23, Y, 3, WORKBENCH);
  c.set(-23, Y, 4, B.voxel(CRATE, 1)); // Pre-stocked Diamond & Ender Pearl Chest!
  c.set(-23, Y, 5, B.voxel(CRATE, 1)); // Pre-stocked Birthday Treasure & Gear Chest!
  c.set(-23, Y, 6, furn('bookcase', { facing: 3, finish: 5 }));

  // 4. Kevin's Modern White Kitchen & Island (SE corner, _1JkImb7J5A/sb_01 Panel 9 & J-dOBc-lf74!)
  c.set(-23, Y, 10, furn('houseplant', { style: 0, colour: 5 }));
  c.modernTall(-23, Y, 11, 'modern_fridge', 3); // Pre-stocked with Kevin's Fridge Feast!
  c.set(-23, Y, 12, furn('counter', { facing: 3, finish: 5 }));
  c.modern(-23, Y + 1, 12, 'microwave', 3);
  c.set(-23, Y, 13, furn('sink', { facing: 3, finish: 5 }));
  c.set(-23, Y, 14, furn('stove', { facing: 3, colour: 0 }));
  c.set(-23, Y + 2, 12, furn('wall_cupboard', { facing: 3, finish: 5 }));
  c.set(-23, Y + 2, 13, furn('wall_cupboard', { facing: 3, finish: 5 }));
  c.set(-23, Y, 15, furn('houseplant', { style: 2, colour: 5 }));
  // White kitchen island + coffee maker, cake & bar stools
  for (let z = 12; z <= 14; z++) c.set(-26, Y, z, furn('counter', { facing: 1, finish: 5 }));
  c.modern(-26, Y + 1, 12, 'coffee_maker', 1);
  c.set(-26, Y + 1, 14, B.CAKE);
  c.set(-27, Y, 12, furn('bar_stool', { finish: 5, colour: 2 }));
  c.set(-27, Y, 14, furn('bar_stool', { finish: 5, colour: 2 }));

  // 5. Iconic Red Pillar + Wooden Ladder to 2nd Floor & Armor / Enchanting Nook (SW corner, pLANAN3IJlQ/sb_05 Panel 3!)
  c.fill(-35, Y, 12, -35, Y + 5, 12, RED);
  c.set(-34, Y + 5, 12, AIR); // open stairwell hatch in 2nd-floor slab
  c.set(-34, Y + 5, 11, AIR);
  for (let ly = Y; ly <= Y + 5; ly++) c.set(-34, ly, 12, B.voxel(B.LADDER, 1));
  c.set(-34, Y, 13, furn('houseplant', { style: 1, colour: 5 }));
  c.modernTall(-41, Y, 12, 'armor_stand_gold', 1);
  c.modernTall(-41, Y, 14, 'armor_stand_diamond', 1);
  c.set(-39, Y, 14, RUNE_TABLE);
  c.fill(-40, Y, 15, -38, Y, 15, BOOKSHELF);
  c.set(-31, Y + 4, 8, furn('chandelier', {}));

  // ==================== 2ND FLOOR VIP PENTHOUSE LOUNGE (Y + 6..Y + 11 = 72..77) ====================

  // Stairwell guardrails beside the ladder opening & cozy central crimson-and-white penthouse rug
  c.set(-35, Y + 6, 12, FENCE);
  c.set(-34, Y + 6, 13, FENCE);
  c.set(-33, Y + 6, 12, FENCE);
  for (let z = 5; z <= 9; z++) for (let x = -36; x <= -30; x++) {
    const border = x === -36 || x === -30 || z === 5 || z === 9;
    c.set(x, Y + 6, z, B.voxel(B.CARPET, border ? 2 : 0));
  }
  c.set(-33, Y + 6, 7, furn('table', { finish: 0 }));
  c.set(-33, Y + 7, 7, furn('tea_set', { facing: 0, colour: 0 }));
  c.set(-34, Y + 6, 7, furn('chair', { facing: 1, finish: 0 }));
  c.set(-32, Y + 6, 7, furn('chair', { facing: 3, finish: 0 }));

  // Plush crimson VIP lounge seating overlooking the giant tinted sunglasses (pLANAN3IJlQ/sb_06 Panel 9!)
  for (const sx of [-27, -26]) {
    c.set(sx, Y + 6, 4, furn('sofa', { facing: 0, colour: 2 }));
    c.set(sx, Y + 6, 7, furn('sofa', { facing: 2, colour: 2 }));
    c.set(sx, Y + 6, 5, furn('coffee_table', { finish: 0 }));
    c.set(sx, Y + 6, 6, furn('coffee_table', { finish: 0 }));
  }
  c.set(-27, Y + 7, 5, furn('table_lamp', { finish: 0, colour: 2, on: true }));
  c.set(-26, Y + 7, 6, B.CAKE);

  // 2nd-floor billiards table & lounge armchairs (SE penthouse corner)
  for (let x = -27; x <= -25; x++) for (let z = 12; z <= 13; z++) c.modern(x, Y + 6, z, 'billiards_table', 0);
  c.set(-27, Y + 6, 10, furn('armchair', { facing: 0, finish: 5, colour: 2 }));
  c.set(-25, Y + 6, 10, furn('armchair', { facing: 0, finish: 5, colour: 2 }));

  // 2nd-floor streaming desk, TV, ebony piano & Diamond Stash Chest (West wing)
  c.set(-41, Y + 6, 4, furn('desk', { facing: 1, finish: 1 }));
  c.modern(-41, Y + 7, 4, 'dual_monitor_pc', 1);
  c.modern(-40, Y + 6, 4, 'gaming_chair', 3);
  c.modern(-41, Y + 6, 6, 'tv_cabinet', 1);
  c.modern(-41, Y + 6, 7, 'tv_cabinet', 1);
  c.modern(-41, Y + 7, 6, 'flat_tv', 1);
  c.modern(-41, Y + 7, 7, 'flat_tv', 1);
  c.set(-41, Y + 6, 9, furn('piano', { facing: 1, finish: 7 }));
  c.set(-40, Y + 6, 9, furn('chair', { facing: 3, finish: 7 }));
  c.set(-40, Y + 6, 2, B.voxel(CRATE, 1)); // Pre-stocked 2nd-Floor Diamond Stash Chest!
  for (let x = -39; x <= -37; x++) c.set(x, Y + 6, 1, furn('bookcase', { facing: 0, finish: 5 }));
  c.set(-23, Y + 6, 1, furn('houseplant', { style: 0, colour: 5 }));
  c.set(-23, Y + 6, 15, furn('houseplant', { style: 2, colour: 5 }));
  c.set(-41, Y + 6, 14, furn('houseplant', { style: 1, colour: 5 }));
  c.set(-32, Y + 11, 8, furn('chandelier', {}));

  // ==================== SOUTH GROUND-LEVEL BALCONY, SUN PATIO & SPLASH POOL (pLANAN3IJlQ_1 & 2!) ====================

  // 1. Walk-out Oak Balcony Deck (X = -42..-28, Z = 17..19) + Crimson Sun Patio Extension (X = -42..-38, Z = 17..26)
  c.fill(-42, Y - 1, 17, -28, Y - 1, 19, OAK);
  c.fill(-42, Y - 1, 17, -38, Y - 1, 26, RED);
  c.fill(-41, Y - 1, 17, -38, Y - 1, 25, OAK);
  // Tinted black-glass balcony railing along the West & South patio edges (pLANAN3IJlQ_1 left!)
  c.fill(-42, Y, 17, -42, Y, 26, GLASS_BLACK);
  c.fill(-42, Y, 26, -38, Y, 26, GLASS_BLACK);
  // Iconic White Beach Umbrella on the crimson patio (pLANAN3IJlQ_1!)
  c.fill(-40, Y, 23, -40, Y + 2, 23, FENCE);
  c.fill(-42, Y + 3, 21, -38, Y + 3, 25, WHITE);
  for (const ux of [-42, -38]) for (const uz of [21, 25]) c.set(ux, Y + 3, uz, AIR);
  // Patio sun loungers & cozy balcony table/chair
  c.modern(-40, Y, 20, 'sun_lounger', 1);
  c.modern(-39, Y, 24, 'sun_lounger', 2);
  c.set(-39, Y, 18, furn('table', { finish: 0 }));
  c.set(-38, Y, 18, furn('chair', { facing: 3, finish: 0 }));
  // Lush green potted balcony tree by the South-West house wall (pLANAN3IJlQ_1 & f_014!)
  c.set(-41, Y, 18, DIRT);
  c.set(-41, Y + 1, 18, OAK_LOG);
  c.set(-41, Y + 2, 18, OAK_LOG);
  c.fill(-42, Y + 2, 17, -40, Y + 4, 19, HEDGE);
  c.set(-41, Y + 1, 18, OAK_LOG);

  // 2. Royal-Blue Splash Pool Basin (X = -37..-27, Z = 19..26, exact match to pLANAN3IJlQ_1 & 2!)
  c.fill(-37, Y - 3, 19, -27, Y - 1, 26, BLUE);
  c.fill(-37, Y, 26, -27, Y, 26, BLUE); // raised royal-blue South outer curb
  c.fill(-27, Y, 19, -27, Y, 26, BLUE); // raised royal-blue East outer curb
  c.fill(-37, Y, 20, -37, Y, 26, BLUE); // raised royal-blue divider curb beside red patio
  // Glowing deep splash pool basin (water at Y - 2..Y - 1, aqua floor lighting at Y - 3)
  c.fill(-36, Y - 3, 20, -28, Y - 3, 25, LIGHT_GRAY);
  c.fill(-34, Y - 3, 22, -30, Y - 3, 23, AQUA_GLOW);
  c.fill(-36, Y - 2, 20, -28, Y - 1, 25, WATER);
  // Signature corner flower pot on the blue pool corner (pLANAN3IJlQ_1 foreground!)
  c.set(-27, Y + 1, 26, furn('houseplant', { style: 0, colour: 1 }));

  // ==================== 2ND FLOOR UPPER BALCONY & GIANT GLASS WATER SLIDE (pLANAN3IJlQ_1 & 2!) ====================

  // 2nd-floor upper balcony (X = -42..-34, Z = 17..19, floor at Y + 5 = 71)
  c.fill(-42, Y + 5, 17, -34, Y + 5, 19, OAK);
  c.fill(-42, Y + 5, 19, -34, Y + 5, 19, RED);
  c.fill(-42, Y + 6, 17, -42, Y + 6, 19, GLASS_CYAN);
  c.fill(-42, Y + 6, 19, -34, Y + 6, 19, GLASS_CYAN);
  c.set(-42, Y + 7, 19, LANTERN);
  c.set(-37, Y + 7, 19, LANTERN);
  c.set(-41, Y + 6, 18, furn('sofa', { facing: 1, colour: 2 }));

  // Three easy oak launch steps climbing from 2nd-floor balcony (Y + 6) up into the slide entrance (Y + 8 -> Y + 9)
  c.fill(-38, Y + 6, 17, -38, Y + 6, 18, OAK);
  c.fill(-37, Y + 6, 17, -37, Y + 7, 18, OAK);
  c.fill(-36, Y + 6, 17, -36, Y + 8, 18, OAK);

  // Translucent cyan-and-blue glass enclosed water slide swooping East across the upper facade,
  // plunging South past the sunglasses corner, and curving West straight into the Royal-Blue Splash Pool!
  // 1) Upper Eastbound Chute (X = -35..-26, Z = 17..18 inner channel, glass walls Z = 16 & 19)
  const leg1: readonly [x: number, dy: number, wet: boolean][] = [
    [-35, 8, false], // dry entry ledge from stairs
    [-34, 7, true], [-33, 7, true],
    [-32, 6, true], [-31, 6, true],
    [-30, 5, true], [-29, 5, true],
    [-28, 4, true], [-27, 4, true], [-26, 4, true],
  ];
  for (const [sx, dy, wet] of leg1) {
    const fy = Y + dy;
    // Translucent blue floor + clear 3-block headroom + cyan glass roof
    c.fill(sx, fy, 17, sx, fy, 18, GLASS_BLUE);
    c.fill(sx, fy + 1, 17, sx, fy + 3, 18, AIR);
    if (wet) c.fill(sx, fy + 1, 17, sx, fy + 1, 18, WATER);
    c.fill(sx, fy + 4, 17, sx, fy + 4, 18, GLASS_CYAN);
    // North & South enclosing cyan glass walls (extended +1 on step transitions so zero gaps!)
    c.fill(sx, fy, 16, sx, fy + 5, 16, GLASS_CYAN);
    if (sx <= -28) c.fill(sx, fy, 19, sx, fy + 5, 19, GLASS_CYAN);
  }
  // East corner back-wall of Leg 1 -> Leg 2 turn (X = -25, Z = 16..19)
  c.fill(-25, Y + 4, 16, -25, Y + 9, 19, GLASS_CYAN);
  c.fill(-27, Y + 9, 17, -26, Y + 9, 18, GLASS_CYAN);

  // 2) Steep Southbound Drop beside the Sunglasses Corner (X = -27..-26 inner channel, Z = 19..23)
  const leg2: readonly [z: number, dy: number][] = [
    [19, 3], [20, 2], [21, 1], [22, 0], [23, 0],
  ];
  for (const [sz, dy] of leg2) {
    const fy = Y + dy;
    c.fill(-27, fy, sz, -26, fy, sz, GLASS_BLUE);
    c.fill(-27, fy + 1, sz, -26, fy + 4, sz, AIR);
    c.fill(-27, fy + 1, sz, -26, fy + 1, sz, WATER);
    c.fill(-27, fy + 5, sz, -26, fy + 5, sz, GLASS_CYAN);
    c.fill(-25, fy, sz, -25, fy + 5, sz, GLASS_CYAN);
    if (sz <= 21) c.fill(-28, fy, sz, -28, fy + 5, sz, GLASS_CYAN);
  }
  // South-East turn back-wall (Z = 24, X = -28..-25) + sleek blue corner support columns down to pool rim
  c.fill(-28, Y, 24, -25, Y + 5, 24, GLASS_CYAN);
  c.fill(-25, Y - 1, 19, -25, Y + 3, 19, BLUE);
  c.fill(-25, Y - 1, 24, -25, Y + 1, 24, BLUE);
  c.fill(-26, Y - 2, 22, -26, Y - 1, 23, BLUE);

  // 3) Final Westbound Splash Exit curving directly into the Royal-Blue Pool (X = -28, Z = 22..23)
  c.fill(-28, Y, 22, -28, Y, 23, GLASS_BLUE);
  c.fill(-28, Y + 1, 22, -28, Y + 3, 23, AIR);
  c.fill(-28, Y + 1, 22, -28, Y + 1, 23, WATER);
  c.fill(-28, Y + 4, 22, -28, Y + 4, 23, GLASS_CYAN);
  c.fill(-28, Y, 21, -28, Y + 4, 21, GLASS_CYAN);
  c.fill(-28, Y, 24, -28, Y + 4, 24, GLASS_CYAN);
  // Open splash mouth above pool water at X = -29, Z = 22..23 so riders splash straight into the pool!
  c.fill(-29, Y, 22, -29, Y + 3, 23, AIR);
}

// ------------------------------------------------------------------ 8. Giant Red Mushroom House (f_012, f_019, f_027, hvUcb4T_iOM, Qn1LYmly8X8)

function buildGiantMushroomHouse(c: Canvas) {
  if (!c.hits(-43, -21, -21, 1)) return;
  const Y = HELIX_Y, cx = -32, cz = -10;

  // Curved white mushroom stem (Y = 66..73, radius 5.5)
  c.cylinder(cx, Y - 1, cz, 5.5, 1, OAK, false);
  c.cylinder(cx, Y, cz, 5.5, 8, PLASTER, true);
  c.cylinder(cx, Y, cz, 4.2, 8, AIR, false);

  // Giant domed crimson red mushroom cap (Y = 73..81, radius up to 9.5)
  const capLayers: readonly [dy: number, r: number][] = [
    [7, 9.2], [8, 9.5], [9, 9.0], [10, 8.2], [11, 7.2], [12, 5.8], [13, 4.0], [14, 2.2],
  ];
  for (const [dy, r] of capLayers) {
    const rr = Math.ceil(r), r2 = r * r, in2 = dy <= 9 ? (r - 1.5) * (r - 1.5) : (r - 1.4) * (r - 1.4);
    for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) {
      const d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;
      if (dy < 13 && d2 < in2) {
        if (dy === 7) c.set(cx + dx, Y + dy, cz + dz, BIRCH); // warm ceiling inside cap
        else c.set(cx + dx, Y + dy, cz + dz, AIR);
        continue;
      }
      // Iconic white mushroom cap spots!
      const spot =
        (Math.abs(dx - 5) <= 1 && Math.abs(dz - 4) <= 1 && dy >= 9 && dy <= 11) ||
        (Math.abs(dx + 5) <= 1 && Math.abs(dz - 3) <= 1 && dy >= 9 && dy <= 11) ||
        (Math.abs(dx - 4) <= 1 && Math.abs(dz + 5) <= 1 && dy >= 9 && dy <= 11) ||
        (Math.abs(dx + 4) <= 1 && Math.abs(dz + 5) <= 1 && dy >= 9 && dy <= 11) ||
        (Math.abs(dx) <= 1 && Math.abs(dz - 7) <= 1 && dy >= 8 && dy <= 10) ||
        (Math.abs(dx) <= 1 && Math.abs(dz + 7) <= 1 && dy >= 8 && dy <= 10) ||
        (Math.abs(dx) <= 1 && Math.abs(dz) <= 1 && dy >= 13);
      c.set(cx + dx, Y + dy, cz + dz, spot ? WHITE : RED);
    }
  }

  // Front doorway on South-East side & iconic wooden ladder climbing up the mushroom front (f_012!)
  c.fill(cx + 4, Y, cz, cx + 4, Y + 1, cz, AIR);
  c.door(cx + 5, Y, cz, 1);
  // Tall wooden ladder up the South face onto the red mushroom cap (f_012)
  for (let dy = 0; dy <= 11; dy++) {
    c.set(cx, Y + dy, cz + 6, OAK);
    c.set(cx, Y + dy, cz + 7, B.voxel(B.LADDER, 0));
  }
  // Small red fence rooftop terrace on top of mushroom cap (Qn1LYmly8X8!)
  for (let dx = -2; dx <= 2; dx++) { c.set(cx + dx, Y + 15, cz - 2, FENCE); c.set(cx + dx, Y + 15, cz + 2, FENCE); }
  for (let dz = -2; dz <= 2; dz++) { c.set(cx - 2, Y + 15, cz + dz, FENCE); c.set(cx + 2, Y + 15, cz + dz, FENCE); }

  // Cozy mushroom interior
  c.bed(cx - 3, Y, cz - 1, 2);
  c.set(cx - 2, Y, cz + 2, WORKBENCH);
  c.set(cx - 1, Y, cz + 2, B.voxel(CRATE, 2));
  c.set(cx, Y, cz - 3, furn('table', { finish: 0 }));
  c.set(cx, Y + 6, cz, HANG_LANTERN);
}

// ------------------------------------------------------------------ 9 & 10. Giant IKEA Store & TOY Store (f_017..018, S46R1tR98nY)

function buildIkeaAndToy(c: Canvas) {
  const Y = HELIX_Y;

  // --- IKEA Store (X = -85..-53, Z = -10..+14, facing South onto South Commercial Ave) ---
  if (c.hits(-87, -12, -51, 18)) {
    const Y2 = Y + 6; // 2nd-floor Showroom, Design Gallery & Swedish Bistro standing level (slab at Y + 5 = 71)

    // Ground floor crisp white showroom + iconic huge bright-yellow 2nd floor with royal-blue roof
    c.box(-85, Y - 1, -10, -53, Y + 5, 10, WHITE, ASHLAR, WHITE);
    c.box(-85, Y + 5, -10, -53, Y + 15, 10, YELLOW, WHITE, BLUE);
    // Bold indigo-blue 3D 'IKEA' letters across the bright yellow South facade (Z = 11, f_018!)
    c.text(-80, Y + 8, 11, 1, 0, 'IKEA', BLUE, 1);
    // Also on the East facade so it is visible from Helix's Villa!
    c.text(-52, Y + 8, -7, 0, 1, 'IKEA', BLUE, 1);

    // Blue-trimmed glass entry doors + wide street-facing Living Room showcase window on South facade
    c.fill(-74, Y, 10, -64, Y + 3, 10, GLASS_BLUE);
    c.door(-70, Y, 10, 0);
    c.door(-69, Y, 10, 0);
    c.fill(-83, Y + 1, 10, -76, Y + 3, 10, GLASS);

    // Subtle inset white-glass roof skylights flooding the cathedral-height 2nd floor with Nordic daylight
    for (const sx of [-80, -79, -70, -69, -60, -59]) c.fill(sx, Y + 15, -5, sx, Y + 15, 5, GLASS_WHITE);

    // Front plaza: iconic blue water fountain, pink/red flowerbed, and furnished green café kiosk beside IKEA (f_018!)
    miniFountain(c, -81, Y, 13, ASHLAR);
    c.fill(-63, Y - 1, 12, -54, Y - 1, 15, TURF);
    for (let z = 12; z <= 15; z++) for (let x = -63; x <= -54; x++) {
      c.set(x, Y, z, B.voxel(B.FLOWER, ((x + z) & 1) === 0 ? 5 : 0));
    }
    // Small bright-green side café kiosk with dark pine roof right next to IKEA (seen in f_018!)
    c.box(-61, Y - 1, 4, -52, Y + 4, 11, GREEN, OAK, PINE);
    c.fill(-59, Y + 1, 11, -54, Y + 2, 11, GLASS);
    c.door(-56, Y, 11, 0);
    // Cozy Café Kiosk interior for the Barista
    for (let x = -60; x <= -54; x++) c.set(x, Y, 5, furn('counter', { facing: 0, finish: 1, style: 1 }));
    c.modern(-59, Y + 1, 5, 'coffee_maker', 0);
    c.set(-57, Y + 1, 5, B.CAKE);
    c.set(-55, Y + 1, 5, furn('fruit_bowl', { style: 0, colour: 1 }));
    c.furnTall(-53, Y, 5, 'icebox', { facing: 3, colour: 0 });
    c.set(-59, Y, 9, furn('round_table', { finish: 1 }));
    c.set(-59, Y + 1, 9, furn('tea_set', { facing: 0, colour: 6 }));
    c.set(-59, Y, 8, furn('chair', { facing: 0, finish: 1, colour: 1 }));
    c.set(-54, Y, 9, furn('round_table', { finish: 1 }));
    c.set(-54, Y + 1, 9, furn('vase', { colour: 1, more: 1 }));
    c.set(-54, Y, 8, furn('chair', { facing: 0, finish: 1, colour: 6 }));
    c.set(-60, Y, 10, furn('houseplant', { style: 4, colour: 0 }));
    c.set(-56, Y + 3, 7, furn('pendant', { style: 3, colour: 0, on: true }));

    // ==================== GROUND FLOOR FLOORING & SHOWROOM PADS (Y - 1 = 65) ====================
    // Seamless pale showroom screed, warm wood/tile vignettes & iconic IKEA royal-blue guided aisle stripes
    c.fill(-84, Y - 1, -9, -54, Y - 1, 3, PLASTER);
    c.fill(-84, Y - 1, 4, -62, Y - 1, 9, PLASTER);
    c.fill(-84, Y - 1, 1, -73, Y - 1, 9, BIRCH);     // Living Room & Chair Gallery birch pad
    c.fill(-84, Y - 1, -9, -73, Y - 1, -3, OAK);     // Bedroom Showroom warm oak pad
    c.fill(-72, Y - 1, -9, -66, Y - 1, -3, BIRCH);   // Dining Hall birch pad
    c.fill(-65, Y - 1, -9, -59, Y - 1, -3, WHITE);   // Dream Kitchen bright white pad
    for (let z = -9; z <= -3; z++) for (let x = -58; x <= -54; x++) {
      c.set(x, Y - 1, z, ((x + z) & 1) === 0 ? WHITE : TEAL_BRIGHT); // Bathroom & Spa tile pad
    }
    // Iconic IKEA blue guided walkway lines (keeps entrance, cross-aisle & NPC paths open and crisp)
    c.fill(-70, Y - 1, 0, -69, Y - 1, 9, BLUE);
    c.fill(-83, Y - 1, -1, -55, Y - 1, -1, BLUE);

    // ==================== GROUND FLOOR ZONE 1: LIVING ROOM & CHAIR GALLERY (SW: X = -84..-73, Z = 1..9) ====================
    // 1A. Nordic Indigo Living Room & Media Wall (facing West toward the giant flat-screen entertainment wall!)
    c.furnTall(-84, Y, 3, 'floor_lamp', { style: 3, colour: 1, on: true });
    for (const tz of [4, 5, 6]) c.modern(-84, Y, tz, 'tv_cabinet', 1);
    c.modern(-84, Y + 1, 4, 'game_console', 1);
    c.modern(-84, Y + 1, 5, 'flat_tv', 1);
    c.modern(-84, Y + 1, 6, 'flat_tv', 1);
    c.modernTall(-84, Y, 7, 'speaker_tower', 1);
    c.set(-84, Y, 8, furn('houseplant', { style: 0, colour: 0 }));
    for (let py = Y + 2; py <= Y + 3; py++) for (const pz of [4, 5, 6]) {
      c.set(-84, py, pz, furn('picture', { facing: 1, more: 2 }));
    }
    // Indigo sectional sofa + ochre armchair + knitted pouf + glass coffee table + woven Nordic rug
    for (const sz of [4, 5, 6]) c.set(-79, Y, sz, furn('sofa', { facing: 3, finish: 1, colour: 6 }));
    c.set(-81, Y, 3, furn('armchair', { facing: 0, finish: 1, colour: 1 }));
    c.set(-81, Y, 7, furn('pouf', { style: 0, colour: 1 }));
    c.set(-81, Y, 5, furn('coffee_table', { finish: 1, style: 1 }));
    c.set(-81, Y, 6, furn('coffee_table', { finish: 1, style: 1 }));
    c.set(-81, Y + 1, 5, furn('tea_set', { facing: 1, colour: 6 }));
    c.set(-81, Y + 1, 6, furn('book_stack', { facing: 1, more: 2 }));
    for (const rz of [4, 5, 6]) {
      c.set(-82, Y, rz, furn('rug', { facing: 0, style: 1, colour: 6 }));
      c.set(-80, Y, rz, furn('rug', { facing: 0, style: 1, colour: 6 }));
    }
    // Street-facing South Display Window Showcase Ledge (visible from outside on South Commercial Ave!)
    c.set(-83, Y, 9, furn('rocking_chair', { facing: 2, finish: 0, colour: 0 }));
    c.set(-81, Y, 9, furn('pouf', { style: 1, colour: 1 }));
    c.set(-79, Y, 9, furn('armchair', { facing: 2, finish: 4, colour: 5 }));
    c.set(-78, Y, 9, furn('round_table', { finish: 1 }));
    c.set(-78, Y + 1, 9, furn('vase', { colour: 6, more: 2 }));
    c.set(-76, Y, 9, furn('houseplant', { style: 2, colour: 0 }));

    // 1B. Signature IKEA Chair Bar & Bistro Vignette (flanking the main entrance aisle)
    c.set(-75, Y, 7, furn('armchair', { facing: 1, finish: 1, colour: 1 }));
    c.set(-75, Y, 6, furn('nightstand', { facing: 1, finish: 0 }));
    c.set(-75, Y + 1, 6, furn('table_lamp', { style: 1, colour: 6, on: true }));
    c.set(-75, Y, 5, furn('spindle_chair', { facing: 1, finish: 0 }));
    c.set(-75, Y, 4, furn('rocking_chair', { facing: 1, finish: 3, colour: 3 }));
    c.set(-75, Y, 3, furn('pouf', { style: 3, colour: 5 }));
    c.set(-73, Y, 7, furn('pet_basket', { facing: 1, colour: 1 }));
    c.set(-73, Y, 5, furn('round_table', { finish: 5 }));
    c.set(-73, Y + 1, 5, furn('fruit_bowl', { style: 1 }));
    c.set(-73, Y, 4, furn('chair', { facing: 0, finish: 5, colour: 6 }));
    c.set(-73, Y, 6, furn('chair', { facing: 2, finish: 5, colour: 6 }));
    c.set(-73, Y, 2, furn('houseplant', { style: 3, colour: 5 }));

    // ==================== GROUND FLOOR ZONE 2: BEDROOM SHOWROOM (NW: X = -84..-73, Z = -9..-3) ====================
    // Sleek crisp white showroom divider wall separating Bedrooms from Dining Hall
    c.fill(-73, Y, -9, -73, Y + 3, -5, WHITE);

    // 2A. Scandinavian Birch & Indigo Master Bed Vignette
    c.plushBed(-82, Y, -8, 0, 1, 6);
    c.plushBed(-81, Y, -8, 0, 1, 6);
    c.set(-83, Y, -9, furn('nightstand', { facing: 0, finish: 1 }));
    c.set(-83, Y + 1, -9, furn('table_lamp', { style: 1, colour: 0, on: true }));
    c.set(-80, Y, -9, furn('nightstand', { facing: 0, finish: 1 }));
    c.set(-80, Y + 1, -9, furn('table_lamp', { style: 1, colour: 0, on: true }));
    for (let py = Y + 1; py <= Y + 2; py++) for (const px of [-82, -81]) {
      c.set(px, py, -9, furn('picture', { facing: 0, more: 5 }));
    }
    c.set(-82, Y, -6, furn('bench', { facing: 0, finish: 1 }));
    c.set(-81, Y, -6, furn('bench', { facing: 0, finish: 1 }));
    for (let rx = -82; rx <= -80; rx++) for (const rz of [-5, -4]) {
      c.set(rx, Y, rz, furn('rug', { facing: 0, style: 1, colour: 6 }));
    }
    c.furnTall(-84, Y, -8, 'wardrobe', { facing: 1, finish: 5, style: 1 });
    c.furnTall(-84, Y, -7, 'wardrobe', { facing: 1, finish: 5, style: 1 });
    c.set(-84, Y, -5, furn('drawers', { facing: 1, finish: 1, style: 1 }));
    c.set(-84, Y + 1, -5, furn('vase', { colour: 5, more: 5 }));
    c.set(-84, Y + 2, -5, furn('wall_lamp', { facing: 1, style: 0, colour: 0, on: true }));
    c.furnTall(-84, Y, -3, 'screen', { facing: 1, finish: 1, style: 0 });
    c.furnTall(-79, Y, -9, 'floor_lamp', { style: 0, colour: 0, on: true });

    // 2B. Sage & Blush Guest Bedroom Vignette
    c.plushBed(-76, Y, -8, 0, 6, 3);
    c.plushBed(-75, Y, -8, 0, 6, 3);
    c.set(-77, Y, -9, furn('nightstand', { facing: 0, finish: 6 }));
    c.set(-77, Y + 1, -9, furn('candles', { more: 2, colour: 0, on: true }));
    c.set(-74, Y, -9, furn('nightstand', { facing: 0, finish: 6 }));
    c.set(-74, Y + 1, -9, furn('table_lamp', { style: 2, colour: 1, on: true }));
    c.set(-77, Y, -5, furn('drawers', { facing: 1, finish: 5, style: 0 }));
    c.set(-77, Y + 1, -5, furn('gramophone', { facing: 1, finish: 3, on: true }));
    c.set(-76, Y, -6, furn('rug', { facing: 0, style: 0, colour: 3 }));
    c.set(-75, Y, -6, furn('rug', { facing: 0, style: 0, colour: 3 }));
    c.furnTall(-74, Y, -5, 'wardrobe', { facing: 3, finish: 4, style: 0 });

    // ==================== GROUND FLOOR ZONE 3: GRAND DINING HALL & DREAM KITCHEN (N-Center: X = -72..-59, Z = -9..-3) ====================
    // 3A. 6-Seat Banquet Dining Table with Tableware, Glass Vitrine Showcases & Grandfather Clock
    for (let x = -70; x <= -68; x++) for (const z of [-7, -6]) c.set(x, Y, z, furn('table', { finish: 4 }));
    c.set(-70, Y + 1, -7, furn('plate', { facing: 0, colour: 6 }));
    c.set(-69, Y + 1, -7, furn('candles', { more: 3, colour: 0, on: true }));
    c.set(-68, Y + 1, -7, furn('plate', { facing: 0, colour: 6 }));
    c.set(-70, Y + 1, -6, furn('plate', { facing: 2, colour: 0 }));
    c.set(-69, Y + 1, -6, furn('fruit_bowl', { style: 0, colour: 0 }));
    c.set(-68, Y + 1, -6, furn('tea_set', { facing: 2, colour: 1 }));
    c.set(-70, Y, -8, furn('chair', { facing: 0, finish: 1, colour: 1 }));
    c.set(-69, Y, -8, furn('spindle_chair', { facing: 0, finish: 1 }));
    c.set(-68, Y, -8, furn('chair', { facing: 0, finish: 1, colour: 1 }));
    c.set(-70, Y, -5, furn('chair', { facing: 2, finish: 1, colour: 6 }));
    c.set(-69, Y, -5, furn('spindle_chair', { facing: 2, finish: 1 }));
    c.set(-68, Y, -5, furn('chair', { facing: 2, finish: 1, colour: 6 }));
    // Dining back-wall sideboards, stacked glass display cabinets, glowing aquarium & grandfather clock
    c.set(-71, Y, -9, furn('showcase', { facing: 0, finish: 0 }));
    c.set(-71, Y + 1, -9, furn('showcase', { facing: 0, finish: 0 }));
    c.set(-70, Y, -9, furn('cabinet', { facing: 0, finish: 5, style: 1 }));
    c.set(-70, Y + 1, -9, furn('vase', { colour: 6, more: 1 }));
    c.set(-69, Y, -9, furn('cabinet', { facing: 0, finish: 5, style: 1 }));
    c.set(-69, Y + 1, -9, furn('aquarium', { finish: 0, on: true }));
    c.furnTall(-68, Y, -9, 'grandfather_clock', { facing: 0, finish: 4 });
    c.set(-67, Y, -9, furn('showcase', { facing: 0, finish: 0 }));
    c.set(-67, Y + 1, -9, furn('showcase', { facing: 0, finish: 0 }));

    // 3B. Complete Sage & Marble IKEA Dream Kitchen + White Island Bar
    c.modernTall(-65, Y, -9, 'modern_fridge', 0); // Pre-stocked IKEA Kitchen Showroom Fridge!
    c.set(-64, Y, -9, furn('counter', { facing: 0, finish: 6, style: 1, on: true }));
    c.modern(-64, Y + 1, -9, 'microwave', 0);
    c.set(-64, Y + 2, -9, furn('wall_cupboard', { facing: 0, finish: 6, style: 1 }));
    c.set(-63, Y, -9, furn('sink', { facing: 0, finish: 6, style: 1, on: true }));
    c.set(-63, Y + 2, -9, furn('wall_cupboard', { facing: 0, finish: 6, style: 1 }));
    c.set(-62, Y, -9, furn('stove', { facing: 0, colour: 0, on: true }));
    c.set(-62, Y + 2, -9, furn('wall_shelf', { facing: 0, finish: 1 }));
    c.set(-61, Y, -9, furn('counter', { facing: 0, finish: 6, style: 1 }));
    c.modern(-61, Y + 1, -9, 'coffee_maker', 0);
    c.set(-61, Y + 2, -9, furn('wall_cupboard', { facing: 0, finish: 6, style: 0 }));
    c.furnTall(-60, Y, -9, 'icebox', { facing: 0, colour: 5 });
    // White kitchen island with stools, cake & tea set
    for (let x = -64; x <= -61; x++) c.set(x, Y, -6, furn('counter', { facing: 2, finish: 5, style: 0 }));
    c.set(-64, Y + 1, -6, furn('fruit_bowl', { style: 2 }));
    c.set(-63, Y + 1, -6, B.CAKE);
    c.set(-61, Y + 1, -6, furn('tea_set', { facing: 2, colour: 5 }));
    for (const sx of [-64, -62, -61]) c.set(sx, Y, -5, furn('bar_stool', { style: 2, colour: 6 }));

    // ==================== GROUND FLOOR ZONE 4: BATHROOM & SPA SHOWROOM (NE: X = -58..-54, Z = -9..-3) ====================
    c.fill(-59, Y, -9, -59, Y + 3, -6, WHITE);
    c.tub(-55, Y, -8, 0, 5, true);  // Filled teal clawfoot tub
    c.tub(-57, Y, -8, 0, 0, false); // Crisp white clawfoot tub
    c.set(-54, Y, -7, furn('washbasin', { facing: 3, colour: 0, on: true }));
    c.set(-54, Y + 2, -7, furn('wall_lamp', { facing: 3, style: 2, colour: 0, on: true }));
    c.set(-54, Y + 1, -6, furn('towel_rail', { facing: 3, style: 2, colour: 5 }));
    c.set(-54, Y, -5, furn('toilet', { facing: 3, finish: 0, colour: 0 }));
    c.set(-54, Y, -4, furn('washbasin', { facing: 3, colour: 5, on: false }));
    c.set(-54, Y, -3, furn('houseplant', { style: 5, colour: 0 }));
    c.set(-57, Y, -5, furn('cabinet', { facing: 1, finish: 5, style: 1 }));
    c.set(-57, Y + 1, -5, furn('candles', { more: 1, colour: 0, on: true }));

    // ==================== GROUND FLOOR ZONE 5: CHECKOUT, JOINER'S WORKSHOP & GRAND STAIRCASE ====================
    // L-shaped IKEA Checkout Counter, Catalogs, Flat-Pack Chests & Assembly Workshop (X = -67..-62, Z = 4..9)
    for (let x = -65; x <= -63; x++) c.set(x, Y, 6, furn('counter', { facing: 2, finish: 5, style: 0 }));
    for (let z = 7; z <= 8; z++) c.set(-63, Y, z, furn('counter', { facing: 3, finish: 5, style: 0 }));
    c.modern(-64, Y + 1, 6, 'desktop_pc', 2);
    c.set(-65, Y + 1, 6, furn('houseplant', { style: 7, colour: 1 }));
    c.set(-63, Y + 1, 7, furn('book_stack', { facing: 3, more: 3 }));
    c.set(-65, Y, 8, furn('joiners_bench', { facing: 2 }));
    c.set(-63, Y, 9, B.voxel(CRATE, 2)); // Pre-stocked IKEA Flat-Pack Furniture Chest!
    c.set(-62, Y, 9, B.voxel(CRATE, 2));
    c.set(-67, Y, 9, furn('houseplant', { style: 6, colour: 0 }));
    c.set(-62, Y + 2, 6, furn('wall_clock', { facing: 3, finish: 1 }));

    // Bookcase & Display Shelf Row along the Green Kiosk North divider wall (X = -60..-54, Z = 3)
    for (let x = -60; x <= -56; x++) {
      c.set(x, Y, 3, furn('bookcase', { facing: 2, finish: 1, more: 5 + ((x + 60) & 1) * 2 }));
      c.set(x, Y + 1, 3, furn('bookcase', { facing: 2, finish: 1, more: 4 + ((x + 60) & 1) * 2 }));
    }
    c.set(-55, Y, 3, furn('houseplant', { style: 1, colour: 1 }));

    // East-wall framed gallery & bench between Bathroom and Grand Staircase (X = -54, Z = -2..0)
    c.set(-54, Y, -2, furn('bench', { facing: 3, finish: 1 }));
    c.set(-54, Y, -1, furn('bench', { facing: 3, finish: 1 }));
    c.set(-54, Y, 0, furn('houseplant', { style: 6, colour: 0 }));
    for (let py = Y + 1; py <= Y + 2; py++) for (const pz of [-2, -1]) {
      c.set(-54, py, pz, furn('picture', { facing: 3, more: 4 }));
    }

    // Wide Birch Staircase climbing East from Ground Floor (X = -60, Y) cleanly up to the 2nd Floor Showroom (X = -54, Y2)
    for (let step = 0; step < 6; step++) {
      const sx = -60 + step, sy = Y + step;
      for (const sz of [1, 2]) {
        if (step >= 1) c.fill(sx, Y, sz, sx, sy - 1, sz, WHITE); // crisp architectural white stair stringer underneath
        c.set(sx, sy, sz, B.voxel(BIRCH_STAIRS, 1));
        c.fill(sx, sy + 1, sz, sx, sy + 4, sz, AIR);
      }
    }

    // Ground-floor warm architectural lighting (chandeliers, pendants & recessed ceiling lamps)
    c.set(-69, Y + 4, -6, furn('chandelier', { style: 0, on: true }));
    c.set(-81, Y + 4, 5, furn('pendant', { style: 1, colour: 0, on: true }));
    c.set(-81, Y + 4, -7, furn('pendant', { style: 1, colour: 6, on: true }));
    c.set(-76, Y + 4, -7, furn('pendant', { style: 3, colour: 0, on: true }));
    c.set(-63, Y + 4, -6, furn('pendant', { style: 0, colour: 1, on: true }));
    c.set(-61, Y + 4, -6, furn('pendant', { style: 0, colour: 1, on: true }));
    for (const lx of [-83, -76, -70, -64, -56]) for (const lz of [-8, -1, 7]) {
      if (lz === 7 && lx > -63) continue; // skip inside green kiosk roof
      if (lz === -1 && lx >= -60 && lx <= -55) continue;
      if (c.get(lx, Y + 4, lz) === AIR && c.get(lx, Y + 5, lz) !== AIR) c.set(lx, Y + 4, lz, LAMP_ON);
    }

    // ==================== 2ND FLOOR (Y2 = Y + 6 = 72..80): DESIGN GALLERY, OFFICE, MUSIC, BISTRO & WAREHOUSE ====================
    // Flush 2nd-floor showroom pads & IKEA blue promenade inlays on the Y + 5 = 71 floor slab
    c.fill(-84, Y + 5, -9, -73, Y + 5, -3, OAK);     // Home Office & Library walnut/oak pad
    c.fill(-84, Y + 5, 1, -72, Y + 5, 9, BIRCH);     // Music, Lighting & Luxury Sofa Gallery birch pad
    c.fill(-70, Y + 5, -9, -54, Y + 5, -3, BIRCH);   // Upper Bedroom & Wardrobe Gallery birch pad
    c.fill(-68, Y + 5, 4, -60, Y + 5, 9, OAK);       // Swedish Meatball Bistro warm oak pad
    c.fill(-59, Y + 5, 4, -54, Y + 5, 9, ASHLAR);    // Self-Serve Warehouse concrete pad
    c.fill(-83, Y + 5, -1, -55, Y + 5, -1, BLUE);    // Main East-West 2nd-floor promenade stripe
    c.fill(-71, Y + 5, -8, -71, Y + 5, 8, BLUE);     // Central North-South 2nd-floor aisle stripe
    // Keep stairwell opening clear & wrap it with sleek blue safety glass railings on 3 sides
    c.fill(-59, Y + 5, 1, -56, Y + 5, 2, AIR);
    c.set(-55, Y + 5, 1, B.voxel(BIRCH_STAIRS, 1));
    c.set(-55, Y + 5, 2, B.voxel(BIRCH_STAIRS, 1));
    c.fill(-60, Y2, 0, -55, Y2, 0, GLASS_BLUE);
    c.fill(-60, Y2, 0, -60, Y2, 3, GLASS_BLUE);
    c.fill(-60, Y2, 3, -55, Y2, 3, GLASS_BLUE);

    // --- U1. Home Office, Gaming & Fireplace Parlor (NW 2F: X = -84..-73, Z = -9..-3) ---
    // Executive Walnut Study + Floor-to-Ceiling Bookcase Wall
    for (let x = -84; x <= -80; x++) {
      c.set(x, Y2, -9, furn('bookcase', { facing: 0, finish: 4, more: 7 }));
      c.set(x, Y2 + 1, -9, furn('bookcase', { facing: 0, finish: 4, more: 7 }));
    }
    c.set(-83, Y2, -7, furn('desk', { facing: 0, finish: 4, colour: 4 }));
    c.set(-82, Y2, -7, furn('desk', { facing: 0, finish: 4, colour: 4 }));
    c.set(-83, Y2 + 1, -7, furn('globe', { facing: 0, finish: 4 }));
    c.set(-82, Y2 + 1, -7, furn('table_lamp', { style: 0, colour: 4, on: true }));
    c.set(-82, Y2, -6, furn('armchair', { facing: 2, finish: 4, colour: 4 }));
    c.set(-83, Y2, -8, furn('chair', { facing: 0, finish: 4, colour: 4 }));
    c.furnTall(-84, Y2, -7, 'grandfather_clock', { facing: 1, finish: 3 });

    // Modern RGB Gaming & Study Desk Row
    c.furnTall(-79, Y2, -9, 'floor_lamp', { style: 1, colour: 5, on: true });
    c.set(-78, Y2, -9, furn('desk', { facing: 0, finish: 5, colour: 6 }));
    c.set(-77, Y2, -9, furn('desk', { facing: 0, finish: 5, colour: 6 }));
    c.modern(-78, Y2 + 1, -9, 'dual_monitor_pc', 0);
    c.modern(-77, Y2 + 1, -9, 'desktop_pc', 0);
    c.modern(-78, Y2, -8, 'gaming_chair', 2);
    c.modern(-77, Y2, -8, 'gaming_chair', 2);
    c.set(-75, Y2, -9, furn('desk', { facing: 0, finish: 1, colour: 1 }));
    c.set(-75, Y2 + 1, -9, furn('table_lamp', { style: 3, colour: 1, on: true }));
    c.set(-75, Y2, -8, furn('spindle_chair', { facing: 2, finish: 1 }));
    c.set(-74, Y2, -9, furn('bookcase', { facing: 0, finish: 1, more: 6 }));
    c.set(-74, Y2 + 1, -9, furn('bookcase', { facing: 0, finish: 1, more: 5 }));

    // Cozy Marble Fireplace Parlor
    c.set(-84, Y2, -5, furn('fireplace', { facing: 1, style: 2, on: true }));
    c.set(-84, Y2, -4, furn('fireplace', { facing: 1, style: 2, on: true }));
    for (let py = Y2 + 1; py <= Y2 + 2; py++) for (const pz of [-5, -4]) {
      c.set(-84, py, pz, furn('picture', { facing: 1, more: 1 }));
    }
    for (let rx = -82; rx <= -80; rx++) for (const rz of [-5, -4]) {
      if (rx === -81 && rz === -4) continue;
      c.set(rx, Y2, rz, furn('rug', { facing: 0, style: 0, colour: 2 }));
    }
    c.set(-81, Y2, -4, furn('coffee_table', { finish: 4, style: 2 }));
    c.set(-81, Y2 + 1, -4, furn('candles', { more: 3, colour: 0, on: true }));
    c.set(-79, Y2, -5, furn('armchair', { facing: 3, finish: 1, colour: 2 }));
    c.set(-79, Y2, -4, furn('armchair', { facing: 3, finish: 1, colour: 2 }));
    c.set(-76, Y2, -4, furn('cabinet', { facing: 0, finish: 3, style: 0 }));
    c.set(-76, Y2 + 1, -4, furn('gramophone', { facing: 0, finish: 3, on: true }));

    // Center 2nd-Floor Designer Lounge Island (fills the atrium promenade cleanly while keeping 2-wide walkways!)
    for (let x = -68; x <= -63; x++) for (const z of [1, 2]) c.set(x, Y + 5, z, BIRCH);
    c.set(-68, Y2, 1, furn('houseplant', { style: 2, colour: 0 }));
    c.set(-67, Y2, 1, furn('armchair', { facing: 1, finish: 1, colour: 6 }));
    c.set(-67, Y2, 2, furn('armchair', { facing: 1, finish: 1, colour: 1 }));
    c.set(-65, Y2, 1, furn('round_table', { finish: 5 }));
    c.set(-65, Y2 + 1, 1, furn('table_lamp', { style: 1, colour: 1, on: true }));
    c.set(-65, Y2, 2, furn('coffee_table', { finish: 1, style: 1 }));
    c.set(-65, Y2 + 1, 2, furn('tea_set', { facing: 0, colour: 1 }));
    c.set(-64, Y2, 1, furn('pouf', { style: 0, colour: 5 }));
    c.set(-63, Y2, 1, furn('rocking_chair', { facing: 3, finish: 1, colour: 0 }));
    c.set(-63, Y2, 2, furn('armchair', { facing: 3, finish: 1, colour: 6 }));
    c.set(-66, Y2, 1, furn('rug', { facing: 0, style: 1, colour: 6 }));
    c.set(-66, Y2, 2, furn('rug', { facing: 0, style: 1, colour: 6 }));

    // --- U2. Music, Aquarium, Designer Sofas & Lighting Gallery (SW 2F: X = -84..-72, Z = 1..9) ---
    // 3-Octave Ebony Concert Piano & 2-Octave Birch Upright Piano + 3-Block Glowing Aquarium Credenza
    for (let x = -83; x <= -81; x++) c.set(x, Y2, 9, furn('piano', { facing: 2, finish: 7 }));
    c.set(-82, Y2, 8, furn('stool', { finish: 7, colour: 2 }));
    c.set(-81, Y2, 8, furn('stool', { finish: 7, colour: 2 }));
    for (const pz of [5, 6]) {
      c.set(-84, Y2, pz, furn('piano', { facing: 1, finish: 1 }));
      c.set(-83, Y2, pz, furn('bench', { facing: 1, finish: 1 }));
    }
    for (const az of [1, 2, 3]) {
      c.set(-84, Y2, az, furn('cabinet', { facing: 1, finish: 5, style: 2 }));
      c.set(-84, Y2 + 1, az, furn('aquarium', { finish: 7, on: true }));
    }
    // Designer Rose Velvet & Moss Green Sofa Suites facing each other across marble & oak coffee tables
    for (let x = -79; x <= -77; x++) {
      c.set(x, Y2, 7, furn('sofa', { facing: 2, finish: 3, colour: 3 }));
      c.set(x, Y2, 5, furn('coffee_table', { finish: 7, style: 3 }));
      c.set(x, Y2, 2, furn('sofa', { facing: 0, finish: 0, colour: 4 }));
      c.set(x, Y2, 4, furn('coffee_table', { finish: 0, style: 0 }));
    }
    c.set(-78, Y2 + 1, 5, furn('vase', { colour: 3, more: 4 }));
    c.set(-78, Y2 + 1, 4, furn('tea_set', { facing: 0, colour: 4 }));
    c.set(-80, Y2, 5, furn('pouf', { style: 0, colour: 0 }));
    c.set(-76, Y2, 5, furn('pouf', { style: 3, colour: 6 }));
    c.furnTall(-80, Y2, 7, 'floor_lamp', { style: 0, colour: 3, on: true });
    c.furnTall(-80, Y2, 2, 'floor_lamp', { style: 3, colour: 4, on: true });
    c.set(-76, Y2, 2, furn('houseplant', { style: 0, colour: 4 }));
    // IKEA Lighting & Tabletop Lamp Bar (X = -74..-73, Z = 2..8)
    const lampSpecs: readonly [number, number, number][] = [
      [2, 0, 1], [4, 1, 6], [6, 2, 3], [8, 3, 0],
    ];
    for (const [lz, style, colour] of lampSpecs) {
      c.set(-74, Y2, lz, furn('round_table', { finish: style === 3 ? 4 : 5 }));
      c.set(-74, Y2 + 1, lz, furn('table_lamp', { style, colour, on: true }));
    }
    c.set(-74, Y2, 3, furn('nightstand', { facing: 1, finish: 1 }));
    c.set(-74, Y2 + 1, 3, furn('globe', { facing: 1, finish: 1 }));
    c.set(-74, Y2, 7, furn('nightstand', { facing: 1, finish: 1 }));
    c.set(-74, Y2 + 1, 7, furn('candles', { more: 3, colour: 1, on: true }));

    // --- U3. Upper Bedroom, Kids Room & Wardrobe/Curtain Market (N-Center & NE 2F: X = -70..-54, Z = -9..-3) ---
    // Royal Walnut & Teal Double Bed Display
    c.plushBed(-67, Y2, -8, 0, 4, 5);
    c.plushBed(-66, Y2, -8, 0, 4, 5);
    c.set(-68, Y2, -9, furn('nightstand', { facing: 0, finish: 4 }));
    c.set(-68, Y2 + 1, -9, furn('table_lamp', { style: 0, colour: 5, on: true }));
    c.set(-65, Y2, -9, furn('nightstand', { facing: 0, finish: 4 }));
    c.set(-65, Y2 + 1, -9, furn('table_lamp', { style: 0, colour: 5, on: true }));
    c.set(-67, Y2, -6, furn('bench', { facing: 0, finish: 4 }));
    c.set(-66, Y2, -6, furn('bench', { facing: 0, finish: 4 }));
    for (let x = -68; x <= -65; x++) c.set(x, Y2, -5, furn('rug', { facing: 0, style: 1, colour: 1 }));
    c.furnTall(-69, Y2, -8, 'wardrobe', { facing: 1, finish: 4, style: 1 });
    c.furnTall(-69, Y2, -7, 'wardrobe', { facing: 1, finish: 4, style: 1 });
    c.set(-69, Y2, -6, furn('drawers', { facing: 1, finish: 4, style: 3 }));
    c.set(-69, Y2 + 1, -6, furn('vase', { colour: 1, more: 3 }));

    // Scandinavian Kids Twin Beds & Toy Play Corner
    c.modernTall(-63, Y2, -9, 'toy_shelf', 0);
    c.plushBed(-62, Y2, -8, 0, 5, 1); // White & yellow kids bed
    c.plushBed(-59, Y2, -8, 0, 5, 5); // White & teal kids bed
    c.set(-61, Y2, -9, furn('nightstand', { facing: 0, finish: 5 }));
    c.modern(-61, Y2 + 1, -9, 'teddy_bear', 0);
    c.set(-60, Y2, -9, furn('nightstand', { facing: 0, finish: 5 }));
    c.modern(-60, Y2 + 1, -9, 'toy_blocks', 0);
    c.set(-61, Y2, -5, furn('table', { finish: 1 }));
    c.set(-60, Y2, -5, furn('table', { finish: 1 }));
    c.modern(-61, Y2 + 1, -5, 'toy_train', 0);
    c.modern(-60, Y2 + 1, -5, 'toy_racecar', 0);
    c.set(-62, Y2, -5, furn('stool', { finish: 5, colour: 3 }));
    c.set(-59, Y2, -5, furn('stool', { finish: 5, colour: 6 }));
    c.set(-58, Y2, -9, furn('bookcase', { facing: 0, finish: 5, more: 6 }));
    c.set(-58, Y2 + 1, -9, furn('bookcase', { facing: 0, finish: 5, more: 5 }));

    // Wardrobe Finish Showcase, Screens, Pet Baskets & Curtain Display Wall (NE 2F: X = -57..-54, Z = -9..-3)
    c.furnTall(-57, Y2, -9, 'wardrobe', { facing: 0, finish: 0, style: 0 });
    c.furnTall(-56, Y2, -9, 'wardrobe', { facing: 0, finish: 1, style: 1 });
    c.furnTall(-55, Y2, -9, 'wardrobe', { facing: 0, finish: 3, style: 0 });
    c.furnTall(-54, Y2, -9, 'wardrobe', { facing: 0, finish: 6, style: 1 });
    c.furnTall(-54, Y2, -8, 'wardrobe', { facing: 3, finish: 7, style: 1 });
    for (let z = -7; z <= -4; z++) {
      c.set(-54, Y2 + 2, z, furn('curtain', { facing: 3, style: 1, colour: z < -5 ? 6 : 1, on: true }));
      c.set(-54, Y2 + 1, z, furn('curtain', { facing: 3, style: 1, colour: z < -5 ? 6 : 1, on: true }));
    }
    c.furnTall(-57, Y2, -5, 'screen', { facing: 0, finish: 5, style: 1 });
    c.set(-56, Y2, -4, furn('pet_basket', { facing: 2, colour: 3 }));
    c.set(-55, Y2, -4, furn('pet_basket', { facing: 2, colour: 5 }));

    // --- U4. Swedish Meatball Bistro, Indoor Plant Market & Self-Serve Flat-Pack Warehouse (SE 2F: X = -68..-54, Z = 4..9) ---
    // IKEA Swedish Bistro Counter & Dining Tables
    c.modernTall(-68, Y2, 9, 'modern_fridge', 2); // Pre-stocked Swedish Bistro Fridge flush in the counter row!
    for (let x = -67; x <= -63; x++) {
      if (x === -65) c.set(x, Y2, 9, furn('stove', { facing: 2, colour: 6, on: true }));
      else c.set(x, Y2, 9, furn('counter', { facing: 2, finish: 1, style: 1 }));
    }
    c.modern(-67, Y2 + 1, 9, 'coffee_maker', 2);
    c.set(-64, Y2 + 1, 9, B.CAKE);
    c.set(-63, Y2 + 1, 9, furn('fruit_bowl', { style: 0, colour: 6 }));
    for (let x = -68; x <= -62; x++) c.set(x, Y2 + 3, 9, furn('fairy_lights', { facing: 2, style: 0, on: true }));
    for (let py = Y2 + 2; py <= Y2 + 3; py++) for (const px of [-77, -76, -75]) {
      c.set(px, py, 9, furn('picture', { facing: 2, more: 3 }));
    }
    for (let py = Y2 + 2; py <= Y2 + 3; py++) for (const px of [-67, -66]) {
      c.set(px, py, -9, furn('picture', { facing: 0, more: 6 }));
    }
    const bistroTables: readonly [number, number, number, 'tea_set' | 'plate' | 'vase'][] = [
      [-67, 5, 7, 'tea_set'], [-64, 5, 2, 'plate'], [-66, 7, 2, 'vase'], [-63, 7, 7, 'tea_set'],
    ];
    for (const [bx, bz, cloth, deco] of bistroTables) {
      c.set(bx, Y2, bz, furn('round_table', { finish: 1, more: cloth }));
      if (deco === 'tea_set') c.set(bx, Y2 + 1, bz, furn('tea_set', { facing: 0, colour: 6 }));
      else if (deco === 'plate') c.set(bx, Y2 + 1, bz, furn('plate', { facing: 0, colour: 1 }));
      else c.set(bx, Y2 + 1, bz, furn('vase', { colour: 6, more: 1 }));
      c.set(bx - 1, Y2, bz, furn('chair', { facing: 1, finish: 1, colour: 6 }));
      c.set(bx + 1, Y2, bz, furn('spindle_chair', { facing: 3, finish: 1 }));
    }

    // Lush IKEA Indoor Plant Market (showcasing all 8 potted plant species along X = -61, Z = 4..9!)
    for (let i = 0; i < 6; i++) {
      const pz = 4 + i;
      c.set(-61, Y2, pz, furn('coffee_table', { finish: 1, style: 0 }));
      c.set(-61, Y2 + 1, pz, furn('houseplant', { style: i, colour: i % 2 === 0 ? 0 : 1 }));
    }
    c.set(-60, Y2, 9, furn('houseplant', { style: 6, colour: 5 }));
    c.set(-60, Y2, 8, furn('houseplant', { style: 7, colour: 0 }));

    // Self-Serve Flat-Pack Furniture Warehouse Racks (SE corner: X = -59..-54, Z = 4..9)
    for (const rx of [-58, -54]) for (const rz of [5, 9]) c.fill(rx, Y2, rz, rx, Y2 + 4, rz, OAK_LOG);
    c.fill(-58, Y2 + 2, 5, -54, Y2 + 2, 5, BIRCH);
    c.fill(-58, Y2 + 2, 9, -54, Y2 + 2, 9, BIRCH);
    c.fill(-58, Y2 + 4, 5, -54, Y2 + 4, 5, BIRCH);
    c.fill(-58, Y2 + 4, 9, -54, Y2 + 4, 9, BIRCH);
    for (const rx of [-57, -56, -55]) {
      c.set(rx, Y2, 5, B.voxel(CRATE, 0));
      c.set(rx, Y2 + 3, 5, B.voxel(CRATE, 0));
      c.set(rx, Y2, 9, B.voxel(CRATE, 2));
      c.set(rx, Y2 + 3, 9, rx === -56 ? BOOKSHELF : B.voxel(CRATE, 2));
    }
    c.set(-55, Y2, 8, B.voxel(CRATE, 2)); // Pre-stocked 2nd-Floor Self-Serve Flat-Pack Furniture Chest!
    c.set(-57, Y2, 7, furn('joiners_bench', { facing: 1 }));
    c.set(-55, Y2, 7, WORKBENCH);

    // 2nd Floor Dramatic Suspended Lighting Canopy (chandeliers, pendants & colorful paper lanterns hanging from blue roof!)
    const hang = (x: number, z: number, key: 'chandelier' | 'pendant' | 'paper_lantern', look: Parameters<typeof furn>[1]) => {
      const v = furn(key, look);
      c.set(x, Y + 14, z, v);
      c.set(x, Y + 13, z, v);
      c.set(x, Y + 12, z, v);
    };
    hang(-78, -6, 'chandelier', { style: 0, on: true });
    hang(-64, -6, 'chandelier', { style: 2, on: true });
    hang(-78, 5, 'pendant', { style: 2, colour: 0, on: true });
    hang(-65, 6, 'pendant', { style: 0, colour: 1, on: true });
    hang(-74, 3, 'paper_lantern', { style: 0, colour: 1, on: true });
    hang(-74, 6, 'paper_lantern', { style: 1, colour: 6, on: true });
    hang(-73, 8, 'paper_lantern', { style: 0, colour: 3, on: true });
    hang(-56, 7, 'pendant', { style: 0, colour: 6, on: true });
    for (const lx of [-82, -74, -66, -56]) for (const lz of [-7, -1, 7]) {
      if (c.get(lx, Y + 14, lz) === AIR) c.set(lx, Y + 14, lz, LAMP_ON);
    }
  }

  // --- Giant TOY Store (X = -111..-89, Z = -9..+14, immediately West of IKEA, f_018!) ---
  if (c.hits(-113, -11, -87, 17)) {
    c.box(-111, Y - 1, -9, -89, Y + 16, 12, BLUE, WHITE, BLUE);
    // Gridded cyan-tinted windows across the deep blue TOY facade (f_018!)
    for (let y = Y + 2; y <= Y + 13; y += 3) for (let x = -109; x <= -91; x += 3) {
      c.fill(x, y, 12, x + 1, y + 1, 12, GLASS_CYAN);
    }
    // Giant colorful 3D 'TOY' letters in Red, Orange, Gold/Yellow!
    c.text(-106, Y + 9, 13, 1, 0, 'TOY', [RED, ORANGE, GOLD], 1);
    // Warm cream side entrance vestibule (f_018 lower right!) with showcase window toys
    c.box(-104, Y - 1, 12, -95, Y + 5, 15, SANDSTONE, WHITE, SANDSTONE);
    c.fill(-100, Y, 12, -99, Y + 2, 12, AIR); // open inner archway from vestibule into TOY showroom
    c.door(-100, Y, 15, 0);
    c.door(-99, Y, 15, 0);
    c.set(-103, Y, 13, furn('table', { finish: 5 }));
    c.modern(-103, Y + 1, 13, 'teddy_bear', 1);
    c.set(-96, Y, 13, furn('table', { finish: 5 }));
    c.modern(-96, Y + 1, 13, 'toy_rocket', 3);
    c.set(-100, Y + 4, 13, LAMP_ON);

    // Seamless bright colorful floor pattern (flush at Y - 1 so zero cutouts under toys & shelves!)
    c.fill(-109, Y - 1, -7, -91, Y - 1, 10, WHITE);
    const aisleColors = [RED, ORANGE, GOLD, GREEN, TEAL_BRIGHT, PINK] as const;
    for (let i = 0; i < aisleColors.length; i++) {
      c.fill(-108 + i * 3, Y - 1, -7, -108 + i * 3, Y - 1, 10, aisleColors[i]!);
    }

    // --- Ground Floor: Arcade Claw Machine Row (West-South Wall) ---
    for (const cz of [4, 6, 8, 10]) c.modernTall(-110, Y, cz, 'claw_machine', 1);

    // --- Ground Floor: Loaded 2-Block-Tall Toy Shelves Lining All Three Walls ---
    for (const wz of [-7, -5, -3, -1, 1]) c.modernTall(-110, Y, wz, 'toy_shelf', 1);
    for (const nx of [-108, -106, -104, -102, -100, -98, -96, -94, -92]) c.modernTall(nx, Y, -8, 'toy_shelf', 0);
    for (const ez of [-7, -5, -3, -1, 1]) c.modernTall(-90, Y, ez, 'toy_shelf', 3);

    // --- Ground Floor: Center Hero Toy Showcase Island (every toy on crisp display tables!) ---
    const heroToys: readonly [number, number, string, number][] = [
      [-103, 5, 'teddy_bear', 0], [-101, 5, 'toy_robot', 0], [-99, 5, 'toy_racecar', 0], [-97, 5, 'toy_rocket', 0],
      [-103, 2, 'toy_train', 2], [-101, 2, 'toy_blocks', 2], [-99, 2, 'teddy_bear', 2], [-97, 2, 'toy_robot', 2],
      // Back-center double display aisle bursting with cars, trains, blocks, robots & bears!
      [-106, -2, 'toy_racecar', 0], [-104, -2, 'toy_train', 0], [-102, -2, 'toy_blocks', 0],
      [-98, -2, 'teddy_bear', 0], [-96, -2, 'toy_rocket', 0], [-94, -2, 'toy_robot', 0],
      [-106, -5, 'toy_blocks', 2], [-104, -5, 'teddy_bear', 2], [-102, -5, 'toy_rocket', 2],
      [-98, -5, 'toy_train', 2], [-96, -5, 'toy_racecar', 2], [-94, -5, 'toy_blocks', 2],
      // Extra floor play spots right in front of the center island!
      [-105, 8, 'toy_blocks', 1], [-105, 6, 'toy_train', 1],
    ];
    for (const [tx, tz, toy, facing] of heroToys) {
      c.set(tx, Y, tz, furn('table', { finish: 5 }));
      c.modern(tx, Y + 1, tz, toy, facing);
    }

    // --- Ground Floor: Checkout Counter, Toy Gift Wrap & Stocked Toy Prize Chest (SE corner) ---
    for (let z = 6; z <= 9; z++) c.set(-93, Y, z, furn('counter', { facing: 3, finish: 5 }));
    c.modern(-93, Y + 1, 6, 'teddy_bear', 3);
    c.modern(-93, Y + 1, 8, 'toy_blocks', 3);
    c.set(-93, Y + 1, 9, B.CAKE);
    c.set(-90, Y, 9, B.voxel(CRATE, 1)); // Pre-stocked Toy Store Gift & Prize Chest!
    c.set(-90, Y, 7, furn('houseplant', { style: 0, colour: 5 }));

    // --- 2nd Floor Mezzanine Gallery & Upstairs Toy Play Zone (Y + 7 = 73 slab, Y + 8 = 74 standing) ---
    c.fill(-110, Y + 7, -8, -90, Y + 7, -1, WHITE);
    c.fill(-110, Y + 7, -1, -104, Y + 7, 11, WHITE);
    // Colorful safety glass balcony railings overlooking the ground-floor toy atrium!
    c.fill(-104, Y + 8, -1, -93, Y + 8, -1, GLASS_CYAN);
    c.fill(-104, Y + 8, -1, -104, Y + 8, 11, GLASS_CYAN);
    // Wide colorful rainbow staircase climbing cleanly from Ground Floor (Z = 6) up to the 2nd Floor Mezzanine (Z = -1)!
    for (let step = 0; step < 8; step++) {
      const sy = Y + step, sz = 6 - step;
      c.fill(-92, sy, sz, -91, sy, sz, aisleColors[step % aisleColors.length]!);
      c.fill(-92, sy + 1, sz, -91, sy + 4, sz, AIR);
    }
    // 2nd Floor Loaded Toy Shelves, Arcade Claw Machines & RC Car / Train Play Tables!
    for (const nx of [-108, -106, -104, -102, -100, -98, -96, -94]) c.modernTall(nx, Y + 8, -8, 'toy_shelf', 0);
    for (const wz of [2, 5, 8]) c.modernTall(-110, Y + 8, wz, 'claw_machine', 1);
    const upperToys: readonly [number, number, string, number][] = [
      [-108, -4, 'toy_racecar', 0], [-106, -4, 'toy_train', 0], [-104, -4, 'toy_robot', 0],
      [-100, -4, 'teddy_bear', 0], [-98, -4, 'toy_blocks', 0], [-96, -4, 'toy_rocket', 0],
      [-107, 4, 'toy_blocks', 1], [-107, 6, 'teddy_bear', 1], [-107, 8, 'toy_racecar', 1],
    ];
    for (const [tx, tz, toy, facing] of upperToys) {
      c.set(tx, Y + 8, tz, furn('table', { finish: 5 }));
      c.modern(tx, Y + 9, tz, toy, facing);
    }
    // Cozy plushie reading seats upstairs
    c.set(-108, Y + 8, 10, furn('armchair', { facing: 2, finish: 5, colour: 3 }));
    c.set(-106, Y + 8, 10, furn('armchair', { facing: 2, finish: 5, colour: 5 }));

    // Bright overhead store lighting on BOTH levels so every toy & back shelf gleams!
    for (const lx of [-107, -100, -93]) for (const lz of [-5, 3, 9]) {
      c.set(lx, Y + 15, lz, LAMP_ON);
    }
    for (const lx of [-109, -105, -100, -95, -91]) c.set(lx, Y + 7, -6, LAMP_ON);
    for (const lx of [-107, -100, -94]) c.set(lx, Y + 7, -2, LAMP_ON);
    c.set(-107, Y + 7, 5, LAMP_ON);
    c.set(-107, Y + 7, 9, LAMP_ON);
  }
}

// ------------------------------------------------------------------ 11. McDonald's Burger Restaurant (BP9_UdxabQc)

function buildBurgerStand(c: Canvas) {
  if (!c.hits(-65, 22, -51, 34)) return;
  const Y = HELIX_Y;
  // Clean concrete patio pad & welcoming red/gold fast-food restaurant facing IKEA
  c.fill(-63, Y - 1, 23, -53, Y - 1, 32, ASHLAR);
  c.box(-62, Y - 1, 25, -54, Y + 4, 31, RED, WHITE, RED);
  // Wide open serving counter facing South Commercial Ave & IKEA
  c.fill(-61, Y + 1, 25, -55, Y + 2, 25, AIR);
  c.fill(-61, Y, 25, -55, Y, 25, OAK);
  // Side glass window & staff back door on East wall so chefs or players can step inside
  c.fill(-62, Y + 1, 27, -62, Y + 2, 29, GLASS);
  c.door(-54, Y, 28, 1);
  // Iconic red-and-gold striped McDonald's awning overhang
  for (let x = -63; x <= -53; x++) {
    const stripe = (x & 1) === 0 ? RED : GOLD;
    c.set(x, Y + 4, 24, stripe);
    c.set(x, Y + 3, 23, stripe);
  }
  // Bold red roof billboard with gleaming 5-wide 3D Golden Arches 'M' standing cleanly above the awning!
  c.fill(-62, Y + 5, 25, -54, Y + 11, 26, RED);
  const arches: readonly string[] = [
    '.#.#.',
    '#####',
    '#.#.#',
    '#.#.#',
    '#.#.#',
  ];
  for (let row = 0; row < arches.length; row++) {
    const line = arches[arches.length - 1 - row]!;
    for (let col = 0; col < line.length; col++) {
      if (line[col] !== '#') continue;
      c.set(-60 + col, Y + 6 + row, 24, GOLD);
      c.set(-60 + col, Y + 6 + row, 25, GOLD);
    }
  }
  // Kitchen grill, prep counters, coffee/shake dispenser & illuminated menu wall inside
  c.set(-60, Y, 30, furn('counter', { facing: 2, finish: 5 }));
  c.modern(-60, Y + 1, 30, 'coffee_maker', 2);
  c.set(-58, Y, 30, furn('stove', { facing: 2, colour: 0 }));
  c.set(-56, Y, 30, furn('counter', { facing: 2, finish: 5 }));
  c.set(-56, Y + 1, 30, B.CAKE);
  c.set(-61, Y + 2, 30, LAMP_ON);
  c.set(-55, Y + 2, 30, LAMP_ON);
  // Front dining bar stools & cozy ceiling lanterns
  c.set(-60, Y, 24, furn('bar_stool', { finish: 5, colour: 2 }));
  c.set(-58, Y, 24, furn('bar_stool', { finish: 5, colour: 1 }));
  c.set(-56, Y, 24, furn('bar_stool', { finish: 5, colour: 2 }));
  c.set(-58, Y + 3, 28, HANG_LANTERN);
}

// ------------------------------------------------------------------ 12. Giant Mario Head House (f_026, f_034..036, sb_01)

function buildMarioHeadHouse(c: Canvas) {
  if (!c.hits(-44, -49, -22, -24)) return;
  const Y = HELIX_Y;
  // Iconic cube-shaped Giant Mario Head at the main crossroad West of the White Hill House (X = -41..-25, Z = -46..-30)
  const x0 = -41, x1 = -25, z0 = -46, z1 = -30;
  c.box(x0, Y - 1, z0, x1, Y + 14, z1, PINE, OAK, RED);
  // Clear interior & warm lights
  c.fill(x0 + 1, Y, z0 + 1, x1 - 1, Y + 13, z1 - 1, AIR);

  // Iconic Mario Front Face on the South wall (Z = z1 = -30), 17 blocks wide x 15 tall!
  // Rows bottom (dy=0) to top (dy=14):
  const face: readonly string[] = [
    'RRRRRRRRRRRRRRRRR', // 14 cap crown
    'RRRRRRWWWWWRRRRRR', // 13 cap with white M patch
    'RRRRRRWRWRWRRRRRR', // 12 red M inside white circle
    'RRRRRRRRRRRRRRRRR', // 11 cap brim (protrudes +1 in Z!)
    'BBBBPPPPPPPPPBBBB', // 10 hair + forehead
    'BBPPPPBPPPBPPPPBB', // 9 eyes top (blue)
    'BBPPPBPPPPPBPPPBB', // 8 eyes mid
    'BBPPPBPPNPPBPPPBB', // 7 eyes + nose top
    'BBPPPPPPNPPPPPPBB', // 6 cheeks + nose
    'BBPPPMMMMMMMPPPBB', // 5 mustache top
    'BBPPMMMMMMMMMMPBB', // 4 mustache wide
    'BBPPPPPPPPPPPPPBB', // 3 chin
    'BBPPPPPPPPPPPPPBB', // 2 chin
    'BPPPPPPPPPPPPPPPB', // 1 lower face
    'PPPPPPPPPPPPPPPPP', // 0 base
  ];
  const fH = face.length;
  for (let row = 0; row < fH; row++) {
    const line = face[fH - 1 - row]!;
    for (let col = 0; col < line.length; col++) {
      const ch = line[col]!;
      if (ch === '.') continue;
      let v = PEACH;
      if (ch === 'R') v = RED;
      else if (ch === 'W') v = WHITE;
      else if (ch === 'B') v = col >= 4 && col <= 12 && row >= 7 && row <= 9 ? BLUE : PINE;
      else if (ch === 'M') v = PINE_LOG;
      else if (ch === 'N') v = PEACH;
      c.set(x0 + col, Y + row, z1, v);
      // Protruding 3D red cap brim & protruding 3D nose (f_034!)
      if (row === 11 && ch === 'R') c.set(x0 + col, Y + row, z1 + 1, RED);
      if (ch === 'N') {
        c.fill(x0 + col - 1, Y + row, z1 + 1, x0 + col + 1, Y + row + 1, z1 + 2, PEACH);
      }
    }
  }
  // Red Mario cap wrapping top 4 layers around all sides & brown hair on sides/back
  c.walls(x0, Y + 11, z0, x1, Y + 14, z1 - 1, RED);
  c.fill(x0 + 1, Y + 15, z0 + 1, x1 - 1, Y + 15, z1 - 1, RED);
  // Ears / sideburn relief on West & East sides
  c.fill(x0, Y + 4, z0 + 5, x0, Y + 9, z1 - 5, PEACH);
  c.fill(x1, Y + 4, z0 + 5, x1, Y + 9, z1 - 5, PEACH);

  // Wooden front door at bottom-left of Mario's face (exact position seen in f_034!)
  c.fill(x0 + 2, Y, z1, x0 + 2, Y + 1, z1, AIR);
  c.door(x0 + 2, Y, z1, 0);
  c.fill(x0 + 1, Y - 1, z1 + 1, x0 + 3, Y - 1, z1 + 4, ASHLAR);

  // Mario House interior
  c.fill(x0 + 2, Y, z0 + 2, x1 - 2, Y, z1 - 2, B.voxel(B.CARPET, 2));
  c.bed(x0 + 3, Y, z0 + 4, 2);
  c.set(x1 - 3, Y, z0 + 4, furn('table', { finish: 0 }));
  c.set(x1 - 3, Y, z0 + 6, B.voxel(CRATE, 3));
  c.set(x0 + 8, Y + 12, z0 + 8, furn('chandelier', {}));
  c.set(x0 + 4, Y + 6, z0 + 4, HANG_LANTERN);
  c.set(x1 - 4, Y + 6, z1 - 4, HANG_LANTERN);
}

// ------------------------------------------------------------------ 13. Dark Blackstone Medieval Fortress / Castle (f_024, f_025, f_030, sb_00..01)

function buildDarkCastle(c: Canvas) {
  if (!c.hits(20, -56, 50, -24)) return;
  const Y = HELIX_Y, cx = 35, cz = -40;

  // Imposing octagonal/circular dark blackstone & deepslate castle right NE of Helix's pool!
  c.cylinder(cx, Y - 1, cz, 12.5, 1, DARK_SLATE, false);
  c.cylinder(cx, Y, cz, 12.5, 12, BLACK_BRICK, true);
  c.cylinder(cx, Y, cz, 10.5, 12, AIR, false);

  // Vertical crenellated buttresses & tall medieval battlements around the perimeter (f_024..025!)
  for (let a = 0; a < 16; a++) {
    const ang = (a / 16) * Math.PI * 2;
    const bx = Math.round(cx + Math.cos(ang) * 12.5);
    const bz = Math.round(cz + Math.sin(ang) * 12.5);
    c.fill(bx, Y, bz, bx, Y + 13, bz, a % 2 === 0 ? BLACKSTONE : BLACK_CRACKED);
    if (a % 2 === 0) c.set(bx, Y + 14, bz, LANTERN);
  }
  // Signature vertical GOLD stripe running up the castle's West wall (unmistakable in f_024, f_025, f_030!)
  c.fill(cx - 12, Y, cz - 1, cx - 12, Y + 11, cz - 1, GOLD);
  c.fill(cx - 12, Y, cz, cx - 12, Y + 11, cz, GILDED);

  // Castle walkway parapet & crenellations
  c.cylinder(cx, Y + 10, cz, 11.8, 1, BLACKSTONE, true);
  c.cylinder(cx, Y + 10, cz, 10.2, 1, SLATE, true);

  // South castle gatehouse arch facing Helix's Pool / Center Ave
  c.fill(cx - 2, Y, cz + 10, cx + 2, Y + 4, cz + 13, AIR);
  c.fill(cx - 2, Y + 4, cz + 11, cx + 2, Y + 4, cz + 12, BARS);
  c.fill(cx - 1, Y - 1, cz + 12, cx + 1, Y - 1, cz + 15, DARK_SLATE);

  // Inner dark keep tower & glowing brazier courtyard
  c.box(cx - 5, Y - 1, cz - 5, cx + 5, Y + 15, cz + 4, BLACK_BRICK, DARK_SLATE, BLACKSTONE);
  c.fill(cx - 1, Y, cz + 4, cx + 1, Y + 2, cz + 4, AIR);
  c.set(cx, Y, cz, B.CAMPFIRE);
  c.set(cx - 3, Y, cz - 3, B.voxel(CRATE, 0));
  c.set(cx + 3, Y, cz - 3, RUNE_TABLE);
  c.set(cx - 3, Y + 14, cz - 3, SOUL_LANTERN);
  c.set(cx + 3, Y + 14, cz + 2, SOUL_LANTERN);
  // Palm tree right at the castle's SW lawn corner (exact detail from f_024 & f_030!)
  c.palm(cx - 11, Y, cz + 11, 7, 1, 1);
}

// ------------------------------------------------------------------ 14. Elevated White Highway Overpass & Tall Glass Skyscraper (f_024, f_025)

function buildOverpassAndSkyscraper(c: Canvas) {
  const Y = HELIX_Y;

  // Elevated white concrete highway overpass spanning high above the Dark Castle (f_024..025!)
  const OY = Y + 17;
  if (c.hits(10, -61, 64, -52)) {
    c.fill(12, OY, -59, 62, OY + 1, -54, WHITE);
    c.fill(12, OY + 1, -58, 62, OY + 1, -55, ASHLAR);
    // Iconic dark-wood fence railings along both sides of the white bridge deck (f_025!)
    for (let x = 12; x <= 62; x++) {
      c.set(x, OY + 2, -59, PINE_FENCE);
      c.set(x, OY + 2, -54, PINE_FENCE);
      if ((x & 3) === 0) {
        c.set(x, OY + 3, -59, PINE_FENCE);
        c.set(x, OY + 3, -54, PINE_FENCE);
      }
    }
    // Support pillars cleanly in open strips (outside roads & castle)
    for (const px of [13, 50, 61]) {
      c.fill(px, Y, -59, px + 1, OY - 1, -58, LIGHT_GRAY);
      c.fill(px, Y, -55, px + 1, OY - 1, -54, LIGHT_GRAY);
    }
  }

  // Slender Tall Modern Gray & Cyan-Glass Skyscraper soaring behind the Dark Castle (f_024 top-center!)
  if (c.hits(57, -56, 75, -37)) {
    const x0 = 58, x1 = 73, z0 = -54, z1 = -39, top = Y + 64;
    c.box(x0, Y - 1, z0, x1, top, z1, LIGHT_GRAY, ASHLAR, LIGHT_GRAY);
    // Iconic tall vertical cyan-glass ribbon windows running all 64 blocks up every facade!
    for (let y = Y + 2; y <= top - 2; y++) {
      const floorBand = (y - Y) % 5 === 0;
      const v = floorBand ? WHITE : GLASS_CYAN;
      c.fill(x0 + 3, y, z0, x0 + 5, y, z0, v);
      c.fill(x1 - 5, y, z0, x1 - 3, y, z0, v);
      c.fill(x0 + 3, y, z1, x0 + 5, y, z1, v);
      c.fill(x1 - 5, y, z1, x1 - 3, y, z1, v);
      c.fill(x0, y, z0 + 3, x0, y, z0 + 5, v);
      c.fill(x0, y, z1 - 5, x0, y, z1 - 3, v);
      c.fill(x1, y, z0 + 3, x1, y, z0 + 5, v);
      c.fill(x1, y, z1 - 5, x1, y, z1 - 3, v);
    }
    // Lobby entrance facing West
    c.fill(x0, Y, -48, x0, Y + 3, -45, GLASS);
    c.door(x0, Y, -47, 3);
    c.door(x0, Y, -46, 3);
    // Internal floors & central ladder elevator shaft all the way to the observation roof!
    for (let fy = Y + 5; fy < top; fy += 5) {
      c.fill(x0 + 1, fy, z0 + 1, x1 - 1, fy, z1 - 1, ASHLAR);
      c.fill(x0 + 6, fy, z0 + 6, x0 + 8, fy, z0 + 8, AIR);
      c.set(x0 + 3, fy - 1, z0 + 3, LAMP_ON);
      c.set(x1 - 3, fy - 1, z1 - 3, LAMP_ON);
    }
    for (let y = Y; y <= top; y++) {
      c.set(x0 + 7, y, z0 + 6, ASHLAR);
      c.set(x0 + 7, y, z0 + 7, B.voxel(B.LADDER, 0));
    }
    // Rooftop antenna & safety parapet
    c.walls(x0, top + 1, z0, x1, top + 1, z1, WHITE);
    c.fill(65, top + 1, -47, 65, top + 8, -47, BARS);
    c.set(65, top + 9, -47, RED);
  }
}

// ------------------------------------------------------------------ 15. Blue & White POLICE Station + Police Cruiser (f_024, sb_05, F6KvSGVDVRM)

function buildPoliceStation(c: Canvas) {
  if (!c.hits(19, -91, 49, -61)) return;
  const Y = HELIX_Y;

  // Ground floor white concrete + garage; upper floor royal-blue fascia with huge white 'POLICE' letters!
  c.box(21, Y - 1, -88, 47, Y + 6, -68, WHITE, ASHLAR, WHITE);
  c.box(21, Y + 6, -88, 47, Y + 14, -68, BLUE, WHITE, LIGHT_GRAY);
  // Huge crisp white 'POLICE' block letters across the South upper wall (Z = -67, f_024, sb_05!)
  c.text(23, Y + 8, -67, 1, 0, 'POLICE', WHITE, 1);

  // Front glass precinct doors & garage bay
  c.fill(25, Y, -68, 31, Y + 3, -68, GLASS_BLUE);
  c.door(28, Y, -68, 0, B.IRON_DOOR);
  c.fill(36, Y, -68, 44, Y + 4, -68, ASHLAR);
  c.fill(37, Y, -68, 43, Y + 3, -68, AIR);

  // Jail cells inside with iron bars & beds!
  for (let x = 23; x <= 33; x += 5) {
    c.fill(x, Y, -86, x, Y + 4, -78, ASHLAR);
    c.fill(x + 1, Y, -78, x + 4, Y + 4, -78, BARS);
    c.door(x + 2, Y, -78, 0, B.IRON_DOOR);
    c.bed(x + 1, Y, -84, 2);
  }
  c.set(39, Y, -82, furn('desk', { facing: 0, finish: 5 }));
  c.set(40, Y, -82, furn('desk', { facing: 0, finish: 5 }));
  for (const lx of [26, 35, 43]) for (const lz of [-82, -73]) c.set(lx, Y + 5, lz, LAMP_ON);

  // Paved precinct forecourt & parked black-and-white Police Cruiser right outside!
  c.fill(21, Y - 1, -67, 47, Y - 1, -62, ASHLAR);
  c.policeCar(34, Y, -64, true);
}

// ------------------------------------------------------------------ 16. Classic Red Barn + Small White Garage & Hot Tub (f_025, f_027, Qn1LYmly8X8)

function buildRedBarn(c: Canvas) {
  if (!c.hits(-15, -90, 14, -62)) return;
  const Y = HELIX_Y;

  // Classic crimson red barn (X = -12..+4, Z = -85..-69)
  c.box(-12, Y - 1, -85, 4, Y + 7, -69, RED, OAK, OAK);
  // Crisp white corner trim & barn-door X-frame facing South
  for (const px of [-12, 4]) for (const pz of [-85, -69]) c.fill(px, Y, pz, px, Y + 7, pz, WHITE);
  c.fill(-6, Y, -69, -2, Y + 4, -69, AIR);
  c.fill(-7, Y, -69, -7, Y + 5, -69, WHITE);
  c.fill(-1, Y, -69, -1, Y + 5, -69, WHITE);
  c.fill(-7, Y + 5, -69, -1, Y + 5, -69, WHITE);

  // Iconic gray pitched gable roof with twin blue-glass attic dormers (exact detail from f_025!)
  c.gableX(-12, Y + 7, -85, 4, -69, ROOF_SLATE, RED, 1);
  // White gable fascia trim
  for (let k = 0; k < 8; k++) {
    c.set(-12, Y + 7 + k, -85 + k, WHITE);
    c.set(-12, Y + 7 + k, -69 - k, WHITE);
    c.set(4, Y + 7 + k, -85 + k, WHITE);
    c.set(4, Y + 7 + k, -69 - k, WHITE);
  }
  // Signature blue attic dormer windows on the gray roof slope (f_025!)
  for (const dx of [-9, -2]) {
    c.fill(dx, Y + 9, -72, dx + 3, Y + 11, -70, WHITE);
    c.fill(dx + 1, Y + 9, -70, dx + 2, Y + 10, -70, GLASS_CYAN);
  }

  // Hay bales & barn stalls inside
  c.fill(-10, Y, -83, -7, Y + 1, -80, B.THATCH);
  c.fill(0, Y, -83, 2, Y + 1, -80, B.THATCH);
  c.set(-4, Y + 6, -77, HANG_LANTERN);

  // Small white garage + steaming backyard hot tub right beside the Red Barn (f_025!)
  c.box(5, Y - 1, -72, 12, Y + 4, -65, WHITE, ASHLAR, WHITE);
  c.fill(7, Y, -65, 10, Y + 2, -65, LIGHT_GRAY); // garage shutter
  // Hot tub on oak terrace beside the garage
  c.fill(-4, Y - 1, -68, 3, Y - 1, -64, OAK);
  c.fill(-3, Y, -67, 2, Y, -65, WHITE);
  c.fill(-2, Y, -66, 1, Y, -66, WATER);
  c.set(-1, Y - 1, -66, GLOWSTONE);
}

// ------------------------------------------------------------------ 17. Giant Multi-Tier Treehouse (f_024, f_025, f_027, sb_00..01, Z36G0V54Zbc)

function buildGiantTreehouse(c: Canvas) {
  if (!c.hits(-18, -128, 18, -92)) return;
  const Y = HELIX_Y, cx = 0, cz = -109;

  // Massive 5x5 dark pine trunk soaring from Y = 66 up to Y = 112 (f_025, f_027!)
  c.fill(cx - 2, Y - 1, cz - 2, cx + 2, Y + 44, cz + 2, PINE_LOG);
  // Flared root buttresses at base
  for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 1], [-3, -1]] as const) {
    c.fill(cx + dx, Y - 1, cz + dz, cx + dx, Y + 3, cz + dz, PINE_LOG);
  }
  // Wooden ladder climbing all the way up the South side of the massive trunk
  for (let y = Y; y <= Y + 38; y++) c.set(cx, y, cz + 3, B.voxel(B.LADDER, 0));

  // Tier 1 cantilevered glass-and-pine treehouse room (Y = 82..87, f_025!)
  c.box(cx - 8, Y + 16, cz - 6, cx + 8, Y + 21, cz + 6, GLASS, OAK, PINE);
  c.walls(cx - 8, Y + 17, cz - 6, cx + 8, Y + 17, cz + 6, PINE);
  c.fill(cx - 2, Y + 16, cz - 2, cx + 2, Y + 21, cz + 2, PINE_LOG);
  c.set(cx, Y + 16, cz + 3, AIR); // ladder pass-through
  c.set(cx, Y + 21, cz + 3, AIR);
  for (let y = Y + 16; y <= Y + 21; y++) c.set(cx, y, cz + 3, B.voxel(B.LADDER, 0));
  c.set(cx - 5, Y + 17, cz, furn('sofa', { facing: 1, colour: 4 }));
  c.set(cx + 5, Y + 17, cz, furn('desk', { facing: 3, finish: 0 }));
  c.set(cx - 6, Y + 20, cz - 4, HANG_LANTERN);
  c.set(cx + 6, Y + 20, cz + 4, HANG_LANTERN);

  // Tier 2 offset panoramic deck & observation cabin (Y = 93..98, f_025!)
  c.box(cx - 10, Y + 27, cz - 5, cx + 5, Y + 32, cz + 5, GLASS, OAK, PINE);
  c.walls(cx - 10, Y + 28, cz - 5, cx + 5, Y + 28, cz + 5, OAK);
  c.fill(cx - 2, Y + 27, cz - 2, cx + 2, Y + 32, cz + 2, PINE_LOG);
  c.set(cx, Y + 27, cz + 3, B.voxel(B.LADDER, 0));
  c.set(cx, Y + 32, cz + 3, B.voxel(B.LADDER, 0));
  // Open sky balcony on East side with fence rail & sunset gaming desk (Z36G0V54Zbc_3!)
  c.fill(cx + 5, Y + 27, cz - 4, cx + 9, Y + 27, cz + 4, OAK);
  for (let dz = -4; dz <= 4; dz++) c.set(cx + 9, Y + 28, cz + dz, FENCE);
  c.set(cx + 8, Y + 28, cz - 1, furn('desk', { facing: 3, finish: 5 }));
  c.set(cx + 8, Y + 28, cz, furn('desk', { facing: 3, finish: 5 }));
  c.modern(cx + 8, Y + 29, cz - 1, 'desktop_pc', 3);
  c.modern(cx + 7, Y + 28, cz - 1, 'gaming_chair', 1);
  c.bed(cx - 8, Y + 28, cz - 2, 2);
  c.set(cx - 5, Y + 31, cz, HANG_LANTERN);

  // Tier 3 upper treetop ring walkway (Y = 104, right under the colossal green canopy!)
  c.cylinder(cx, Y + 38, cz, 8.5, 1, OAK, false);
  c.cylinder(cx, Y + 39, cz, 8.5, 1, FENCE, true);
  c.fill(cx - 2, Y + 38, cz - 2, cx + 2, Y + 40, cz + 2, PINE_LOG);
  c.set(cx, Y + 38, cz + 3, B.voxel(B.LADDER, 0));
  for (const [lx, lz] of [[6, 0], [-6, 0], [0, 6], [0, -6]] as const) c.set(cx + lx, Y + 40, cz + lz, LANTERN);

  // Colossal 28-block-wide leafy green oak crown soaring to Y = 122 (iconic silhouette across the whole town!)
  const crown: readonly [dy: number, rx: number, rz: number][] = [
    [41, 13, 12], [43, 15, 14], [45, 15.5, 14.5], [47, 14.5, 13.5],
    [49, 13, 12], [51, 10.5, 10], [53, 8, 7.5], [55, 5, 4.5],
  ];
  for (const [dy, rx, rz] of crown) {
    const rxi = Math.ceil(rx), rzi = Math.ceil(rz);
    for (let dz = -rzi; dz <= rzi; dz++) for (let dx = -rxi; dx <= rxi; dx++) {
      const d = (dx * dx) / (rx * rx) + (dz * dz) / (rz * rz);
      if (d > 1.0) continue;
      // Leave interior hollow above deck so players can walk inside the canopy dome
      if (d < 0.35 && dy < 49) continue;
      const leaf = ((dx * 3 + dz * 5 + dy) & 7) === 0 ? PINE_LEAF : HEDGE;
      c.set(cx + dx, Y + dy, cz + dz, leaf);
      c.set(cx + dx, Y + dy + 1, cz + dz, leaf);
    }
  }
}

// ------------------------------------------------------------------ 18. Tall Rainbow LEGO / Pixel Block Tower (f_025, f_027, sb_00..01, Qn1LYmly8X8)

function buildRainbowTower(c: Canvas) {
  if (!c.hits(-43, -88, -23, -64)) return;
  const Y = HELIX_Y;
  const x0 = -39, x1 = -27, z0 = -82, z1 = -70;

  // Tall colorful LEGO/pixel patchwork tower (Y = 66..96)
  for (let y = Y; y <= Y + 30; y++) {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      if (edge) c.set(x, y, z, c.mosaic(x, y, z, 31));
      else c.set(x, y, z, AIR);
    }
  }
  c.fill(x0, Y - 1, z0, x1, Y - 1, z1, WHITE);

  // Overhanging wider upper rainbow gallery (Y = 97..103, exact detail from f_025 & f_027!)
  for (let y = Y + 31; y <= Y + 37; y++) {
    for (let z = z0 - 2; z <= z1 + 2; z++) for (let x = x0 - 2; x <= x1 + 2; x++) {
      const edge = x === x0 - 2 || x === x1 + 2 || z === z0 - 2 || z === z1 + 2;
      if (y === Y + 31 || edge) c.set(x, y, z, c.mosaic(x, y, z, 53));
      else c.set(x, y, z, AIR);
    }
  }
  // Panoramic observation windows on the upper gallery
  c.fill(x0, Y + 33, z1 + 2, x1, Y + 35, z1 + 2, GLASS);
  c.fill(x0, Y + 33, z0 - 2, x1, Y + 35, z0 - 2, GLASS);
  c.fill(x0 - 2, Y + 33, z0, x0 - 2, Y + 35, z1, GLASS);
  c.fill(x1 + 2, Y + 33, z0, x1 + 2, Y + 35, z1, GLASS);

  // Teal pyramid cap on top of the Rainbow Tower (exact detail from f_027!)
  for (let k = 0; k < 6; k++) {
    c.fill(x0 - 1 + k, Y + 38 + k, z0 - 1 + k, x1 + 1 - k, Y + 38 + k, z1 + 1 - k, TEAL_BRIGHT);
  }

  // Front doorway & internal ladder all the way to the top observation deck
  c.door(-33, Y, z1, 0);
  for (let fy = Y + 8; fy <= Y + 31; fy += 8) {
    c.fill(x0 + 1, fy, z0 + 1, x1 - 1, fy, z1 - 1, BIRCH);
    c.fill(-34, fy, z0 + 2, -32, fy, z0 + 3, AIR);
    c.set(-33, fy - 1, -76, LAMP_ON);
  }
  for (let y = Y; y <= Y + 34; y++) c.set(-33, y, z0 + 1, B.voxel(B.LADDER, 0));
  c.set(-33, Y + 36, -76, LAMP_ON);
}
