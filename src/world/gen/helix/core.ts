import * as B from '../../blocks.ts';
import {
  AIR, AQUA_GLOW, ASHLAR, ASHLAR_STAIRS, BARS, BLACK, BOOKSHELF, BRICK,
  Canvas, CRATE, CYAN, DIRT, FENCE, furn, GLASS, GLASS_CYAN, GLASS_PINK, GLASS_WHITE,
  GLOWSTONE, GOLD, HANG_LANTERN, HEDGE, HELIX_Y, LAMP_ON, LANTERN,
  LIGHT_GRAY, OAK, OAK_STAIRS, ORANGE, PINE, PINE_LOG, PINK, PLASTER, RED,
  SAND, SANDSTONE, TEAL_BRIGHT, TURF, WATER, WHITE, WORKBENCH, YELLOW,
} from './palette.ts';

/** Builds the central iconic core of Helix's Town: Helix's Blue Modern Villa, Backyard Pool, Secret Underwater Aquarium Bunker, White Hill House, Pink Hello Kitty Pizza House, and The Bank. */
export function buildCore(c: Canvas) {
  buildHelixVillaAndPool(c);
  buildUnderwaterBunker(c);
  buildWhiteHillHouse(c);
  buildHelloKittyPizza(c);
  buildBank(c);
}

// ------------------------------------------------------------------ 1 & 2. Helix's Blue Modern Villa & Backyard Pool

function buildHelixVillaAndPool(c: Canvas) {
  if (!c.hits(-14, -18, 14, 30)) return;
  const Y = HELIX_Y;

  // --- Front stone-brick plaza (Z = -4..+1) ---
  c.fill(-12, Y - 1, -4, 12, Y - 1, 1, ASHLAR);
  c.fill(-12, Y, -4, 12, Y + 14, 1, AIR);

  // Raised stone-brick flower planter on left of front entrance (seen in tbr5atDHlQs sb_01..02)
  c.fill(-7, Y, -3, -3, Y, -1, ASHLAR);
  c.fill(-6, Y, -2, -4, Y, -2, TURF);
  c.set(-6, Y + 1, -2, B.voxel(B.FLOWER, 0));
  c.set(-5, Y + 1, -2, B.voxel(B.FLOWER, 1));
  c.set(-4, Y + 1, -2, B.voxel(B.FLOWER, 3));

  // Mini water-slide ladder fountain tower on west side of patio (m4uvvyyvQ-c f_010)
  c.fill(-11, Y - 1, -2, -7, Y - 1, 1, WHITE);
  c.fill(-10, Y - 1, -1, -8, Y - 1, 0, WATER);
  c.fill(-10, Y, 0, -9, Y + 5, 0, WHITE);
  for (let dy = 0; dy <= 5; dy++) c.set(-9, Y + dy, -1, B.voxel(B.LADDER, 2));
  c.fill(-10, Y + 1, -1, -10, Y + 4, -1, WATER);

  // West white archway leading to Helix-West Street & Red Sunglasses House (f_011)
  c.fill(-13, Y - 1, 3, -11, Y - 1, 9, ASHLAR);
  c.fill(-13, Y, 3, -13, Y + 4, 3, WHITE);
  c.fill(-13, Y, 9, -13, Y + 4, 9, WHITE);
  c.fill(-13, Y + 4, 3, -11, Y + 4, 9, WHITE);
  c.set(-12, Y + 3, 4, HANG_LANTERN);
  c.set(-12, Y + 3, 8, HANG_LANTERN);

  // South white covered pergola with golden-yellow carpet path leading to Sandy Bay & Pirate Ship (f_021)
  c.fill(-4, Y - 1, 17, 4, Y - 1, 27, WHITE);
  c.fill(-2, Y - 1, 17, 2, Y - 1, 27, YELLOW);
  c.fill(-4, Y, 17, 4, Y + 4, 27, AIR);
  for (const pz of [19, 23, 27]) {
    c.fill(-4, Y, pz, -4, Y + 3, pz, WHITE);
    c.fill(4, Y, pz, 4, Y + 3, pz, WHITE);
  }
  c.fill(-4, Y + 4, 17, 4, Y + 4, 27, WHITE);
  c.fill(-4, Y, 18, -4, Y, 26, WHITE); // low white side rails
  c.fill(4, Y, 18, 4, Y, 26, WHITE);
  c.set(-3, Y + 3, 21, HANG_LANTERN);
  c.set(3, Y + 3, 21, HANG_LANTERN);
  c.set(-3, Y + 3, 25, HANG_LANTERN);
  c.set(3, Y + 3, 25, HANG_LANTERN);

  // --- Ground floor of Helix's Blue Modern Villa (X = -10..+10, Z = +1..+17, Y = 66..71) ---
  // Smooth matte light-gray plaster floor matching Helix's Light Gray Concrete interior (walkthrough_a, sb_00..01)
  c.box(-10, Y - 1, 1, 10, Y + 5, 17, CYAN, PLASTER, CYAN);

  // Big panoramic glass windows on North (patio), West, East (bay-side), and South (bay) facades
  // Keep East kitchen wall (X = 10, Z = 2..7) & West TV wall (X = -10, Z = 11..15) solid cyan for appliances/TV!
  c.fill(-8, Y, 1, -2, Y + 3, 1, GLASS);
  c.fill(3, Y, 1, 8, Y + 3, 1, GLASS);
  c.fill(-10, Y + 1, 3, -10, Y + 3, 6, GLASS);
  c.fill(10, Y + 1, 9, 10, Y + 3, 15, GLASS);
  c.fill(-8, Y + 1, 17, -3, Y + 3, 17, GLASS);
  c.fill(3, Y + 1, 17, 8, Y + 3, 17, GLASS);

  // Front double entrance (North) & rear exit to pergola & Pirate Ship bay (South) — snugly framed in cyan wall!
  c.fill(0, Y, 1, 1, Y + 1, 1, AIR);
  c.door(0, Y, 1, 2);
  c.door(1, Y, 1, 2);
  c.fill(0, Y, 17, 0, Y + 1, 17, AIR);
  c.door(0, Y, 17, 0);

  // Signature dark pine horizontal canopy overhang around the 1st-floor roofline (tbr5atDHlQs sb_01, f_010)
  c.fill(-11, Y + 4, 0, 11, Y + 5, 0, PINE);
  c.fill(-11, Y + 4, 18, 11, Y + 5, 18, PINE);
  c.fill(-11, Y + 4, 0, -11, Y + 5, 18, PINE);
  c.fill(11, Y + 4, 0, 11, Y + 5, 18, PINE);
  for (const cx of [-10, 10]) for (const cz of [1, 17]) c.fill(cx, Y, cz, cx, Y + 4, cz, PINE_LOG);

  // Central cyan partition wall dividing Front Lounge/Kitchen (Z = 2..9) from Bay Aquarium/TV Wing (Z = 11..16)
  // Matches walkthrough_a.jpg (a_12..a_18) & tbr5atDHlQs sb_01..03!
  c.fill(-9, Y, 10, 6, Y + 4, 10, CYAN);
  c.fill(-2, Y, 10, 2, Y + 3, 10, AIR); // wide open central passage between both ground-floor wings
  // Iconic dark-oak side utility doorway right beside the stone-brick stairs (tbr5atDHlQs sb_01 bottom-right!)
  c.door(5, Y, 10, 0);

  // --- GROUND FLOOR NORTH WING (Z = 2..9): 4 Armor Stands, Billiards Table, Modern Kitchen & Brick+Vines PC Corner ---
  // Warm Oak Plank floor alcove + Red Brick wall draped in hanging green vines (walkthrough_a a_19..22, sb_09 mid-right!)
  c.fill(-9, Y - 1, 7, -4, Y - 1, 9, OAK);
  c.fill(-9, Y, 9, -5, Y + 4, 9, BRICK);
  c.fill(-9, Y, 7, -9, Y + 4, 9, BRICK);
  c.fill(-8, Y + 3, 8, -5, Y + 4, 8, HEDGE); // hanging leafy vines across top of brick corner
  c.set(-8, Y + 2, 8, HEDGE);
  c.set(-6, Y + 2, 8, HEDGE);

  // Row of 4 Armor Display Stands along the North glass window: Netherite, Diamond, Iron, Gold (sb_00 top-left, sb_01!)
  c.modernTall(-8, Y, 2, 'armor_stand_netherite', 0);
  c.modernTall(-7, Y, 2, 'armor_stand_diamond', 0);
  c.modernTall(-6, Y, 2, 'armor_stand_iron', 0);
  c.modernTall(-5, Y, 2, 'armor_stand_gold', 0);

  // Green-felt 3x2 Billiards / Pool Table right in the front lounge (sb_00 top-left, sb_01, sb_09 mid-right!)
  for (let bx = -7; bx <= -5; bx++) for (let bz = 4; bz <= 5; bz++) c.modern(bx, Y, bz, 'billiards_table', 0);

  // Oak-plank Study Alcove with Helix's downstairs Desktop PC + Gaming Chair + Bookshelves (sb_09 mid-right!)
  c.set(-7, Y, 8, furn('desk', { facing: 2, finish: 5 }));
  c.set(-6, Y, 8, furn('desk', { facing: 2, finish: 5 }));
  c.modern(-7, Y + 1, 8, 'desktop_pc', 2);
  c.set(-6, Y + 1, 8, furn('table_lamp', { finish: 5, colour: 0, on: true }));
  c.modern(-7, Y, 7, 'gaming_chair', 0);
  c.set(-9, Y, 5, BOOKSHELF);
  c.set(-9, Y + 1, 5, BOOKSHELF);
  c.set(-9, Y, 6, BOOKSHELF);
  c.set(-9, Y + 1, 6, BOOKSHELF);

  // Modern White Kitchen on East wall (X = 4..9, Z = 2..8 — exact layout of tbr5atDHlQs sb_00 top-left & sb_01!)
  c.modernTall(9, Y, 2, 'modern_fridge', 3); // tall sleek white modern double-door fridge in the corner!
  c.set(9, Y, 3, furn('counter', { facing: 3, finish: 5 }));
  c.modern(9, Y + 1, 3, 'microwave', 3); // countertop microwave right beside the fridge!
  c.set(9, Y, 4, furn('sink', { facing: 3, finish: 5 }));
  c.set(9, Y, 5, furn('stove', { facing: 3, colour: 0 }));
  c.set(9, Y, 6, furn('counter', { facing: 3, finish: 5 }));
  c.set(9, Y + 1, 6, furn('fruit_bowl', { finish: 5 }));
  c.set(9, Y, 7, furn('counter', { facing: 3, finish: 5 }));
  c.set(9, Y + 1, 7, furn('tea_set', { facing: 3, colour: 0 }));
  c.set(9, Y, 8, furn('houseplant', { style: 2, colour: 0 }));
  // Overhead birch/oak wall cupboards mounted on the cyan kitchen wall (sb_00 top-left!)
  c.set(9, Y + 2, 4, furn('wall_cupboard', { facing: 3, finish: 1 }));
  c.set(9, Y + 2, 5, furn('wall_cupboard', { facing: 3, finish: 1 }));
  // White Kitchen Island topped with Helix's iconic Red Coffee Maker, fresh Cream Cake + bar stools (sb_00 top-left, sb_01!)
  for (let iz = 3; iz <= 6; iz++) c.set(5, Y, iz, furn('counter', { facing: 3, finish: 5 }));
  c.modern(5, Y + 1, 4, 'coffee_maker', 3);
  c.set(5, Y + 1, 5, B.CAKE);
  c.set(4, Y, 4, furn('bar_stool', { finish: 5, colour: 5 }));
  c.set(4, Y, 5, furn('bar_stool', { finish: 5, colour: 5 }));

  // --- GROUND FLOOR SOUTH / BAY WING (Z = 11..16): Glowing Aqua Glass Floor, Living Room TV & Stone-Brick Stairs ---
  // Glowing cyan/aqua floor over the Secret Underwater Bunker (walkthrough_a a_16..18, sb_03 mid-left, sb_09!)
  c.fill(-3, Y - 1, 11, 4, Y - 1, 16, AQUA_GLOW);
  c.fill(-2, Y - 1, 12, 3, Y - 1, 15, GLASS_CYAN);
  // Open shaft at (0, Y-1, 13) with wooden ladder going straight down to the underground bunker
  c.set(0, Y - 1, 13, AIR);

  // Bay-side Modern Living Room: 2-block Wide Flat-Screen Wall TV, Media Console, Game Console, Speakers & Sofa (sb_03!)
  c.modernTall(-9, Y, 11, 'speaker_tower', 1);
  c.modern(-9, Y, 12, 'tv_cabinet', 1);
  c.modern(-9, Y, 13, 'tv_cabinet', 1);
  c.modern(-9, Y, 14, 'tv_cabinet', 1);
  c.modern(-9, Y + 1, 12, 'flat_tv', 1); // seamlessly joins with (13) into a giant 2-block cinema flat-screen TV!
  c.modern(-9, Y + 1, 13, 'flat_tv', 1);
  c.modern(-9, Y + 1, 14, 'game_console', 1); // rests flush on media console!
  c.modernTall(-9, Y, 15, 'speaker_tower', 1);
  // Modern sofa & glass coffee table facing the wall TV
  c.set(-5, Y, 12, furn('sofa', { facing: 3, colour: 7 }));
  c.set(-5, Y, 13, furn('sofa', { facing: 3, colour: 7 }));
  c.set(-5, Y, 14, furn('sofa', { facing: 3, colour: 7 }));
  c.set(-7, Y, 12, furn('coffee_table', { finish: 5, style: 1 }));
  c.set(-7, Y, 13, furn('coffee_table', { finish: 5, style: 1 }));
  // Neat storage crates & workbench in east bay corner
  c.set(5, Y, 16, B.voxel(CRATE, 2));
  c.set(6, Y, 16, WORKBENCH);

  // Wide 2-block Stone-Brick Staircase climbing cleanly NORTH to the 2nd-floor landing at Z = 9 (X = 8..9, Z = 15..10!)
  for (let i = 0; i < 6; i++) {
    const sz = 15 - i;
    c.set(9, Y + i, sz, B.voxel(ASHLAR_STAIRS, 0));
    c.set(8, Y + i, sz, B.voxel(ASHLAR_STAIRS, 0));
    c.fill(8, Y + i + 1, sz, 9, Y + 5, sz, AIR);
  }
  // Warm ceiling lanterns throughout both wings (sb_00, sb_03, walkthrough_a)
  for (const [lx, lz] of [[-6, 4], [2, 4], [7, 4], [7, 7], [-6, 13], [1, 13], [6, 13]] as const) {
    c.set(lx, Y + 4, lz, HANG_LANTERN);
  }

  // --- Cantilevered 2nd floor of Helix's Blue Modern Villa (Y = 72..78, X = -12..+12, Z = 2..16) ---
  // Bright cyan/teal studio floor matching SUNTV1BF7FI_2, b0MjuUgJSfY_2, GLHzNhZ9jb8_2!
  c.box(-12, Y + 5, 2, 12, Y + 12, 16, TEAL_BRIGHT, TEAL_BRIGHT, CYAN);
  // Keep stairwell opening clear (Z = 11..14) and place the top step cleanly at Z = 10 so you walk straight onto Z = 9!
  c.fill(8, Y + 5, 11, 9, Y + 5, 14, AIR);
  c.set(8, Y + 5, 10, B.voxel(ASHLAR_STAIRS, 0));
  c.set(9, Y + 5, 10, B.voxel(ASHLAR_STAIRS, 0));
  for (let gz = 11; gz <= 15; gz++) c.set(7, Y + 6, gz, B.PANE);
  for (let gz = 11; gz <= 15; gz++) c.set(10, Y + 6, gz, B.PANE);
  c.set(8, Y + 6, 15, B.PANE);
  c.set(9, Y + 6, 15, B.PANE);

  // Bold modern wrap-around panoramic glass windows overlooking IKEA, Pool & Pirate Ship Bay!
  c.fill(-6, Y + 7, 2, -3, Y + 10, 2, GLASS_CYAN);
  c.fill(3, Y + 7, 2, 10, Y + 10, 2, GLASS_CYAN);
  c.fill(-2, Y + 7, 2, 2, Y + 10, 2, GLASS);
  c.fill(-12, Y + 7, 4, -12, Y + 10, 9, GLASS_CYAN);
  c.fill(12, Y + 7, 4, 12, Y + 10, 14, GLASS_CYAN); // panoramic IKEA view! (SUNTV1BF7FI_2)
  c.fill(-5, Y + 7, 16, 6, Y + 10, 16, GLASS);
  // Tall decorative vertical cyan pillars framing the overhanging wings (sYLgzIvkGPA, u9Uv8L5Lp6E)
  for (const px of [-12, 12]) {
    c.fill(px, Y, 2, px, Y + 5, 2, CYAN);
    c.fill(px, Y, 16, px, Y + 5, 16, CYAN);
  }

  // --- 2ND FLOOR ROOM 1 (NW, X = -11..-2, Z = 3..9): Helix's Master Bedroom (SUNTV1BF7FI_3, 7T2Ok3BSCiA_2, ibqz9r7n34Y_3) ---
  c.fill(-11, Y + 5, 3, -2, Y + 5, 9, OAK); // warm oak bedroom floor (SUNTV1BF7FI_3!)
  c.fill(-1, Y + 6, 3, -1, Y + 11, 9, CYAN); // bedroom partition wall
  c.fill(-1, Y + 6, 7, -1, Y + 8, 8, AIR); // open modern doorway into upstairs hall
  // Plush wide double red bed facing East toward the wall-mounted Bedroom TV!
  c.plushBed(-10, Y + 6, 5, 1, 5, 2);
  c.plushBed(-10, Y + 6, 6, 1, 5, 2);
  c.set(-11, Y + 6, 4, furn('nightstand', { facing: 1, finish: 5 }));
  c.set(-11, Y + 7, 4, furn('table_lamp', { finish: 5, colour: 0, on: true }));
  c.set(-11, Y + 6, 7, furn('nightstand', { facing: 1, finish: 5 }));
  c.set(-11, Y + 7, 7, furn('table_lamp', { finish: 5, colour: 0, on: true }));
  // Bedroom red-and-white rug
  for (let rx = -8; rx <= -5; rx++) for (let rz = 5; rz <= 6; rz++) c.set(rx, Y + 6, rz, B.voxel(B.CARPET, rx === -7 || rx === -6 ? 2 : 0));
  // Wall-mounted Bedroom 2-block Flat-Screen TV + White Media Console facing the bed!
  c.modern(-2, Y + 6, 5, 'tv_cabinet', 3);
  c.modern(-2, Y + 6, 6, 'tv_cabinet', 3);
  c.modern(-2, Y + 7, 5, 'flat_tv', 3);
  c.modern(-2, Y + 7, 6, 'flat_tv', 3);
  // Tall white wardrobe, bookshelves & Helix's bedroom RGB Desktop PC (ibqz9r7n34Y_3!)
  c.furnTall(-10, Y + 6, 3, 'wardrobe', { facing: 0, finish: 5 });
  c.set(-8, Y + 6, 3, BOOKSHELF); c.set(-8, Y + 7, 3, BOOKSHELF);
  c.set(-7, Y + 6, 3, BOOKSHELF); c.set(-7, Y + 7, 3, BOOKSHELF);
  c.set(-5, Y + 6, 3, furn('desk', { facing: 0, finish: 5 }));
  c.set(-4, Y + 6, 3, furn('desk', { facing: 0, finish: 5 }));
  c.modern(-4, Y + 7, 3, 'desktop_pc', 0);
  c.modern(-4, Y + 6, 4, 'gaming_chair', 2);

  // --- 2ND FLOOR ROOM 2 (SW, X = -11..-7, Z = 11..15): Modern Tiled Bathroom ---
  for (let bx = -11; bx <= -7; bx++) for (let bz = 11; bz <= 15; bz++) {
    c.set(bx, Y + 5, bz, ((bx + bz) & 1) === 0 ? WHITE : PLASTER);
  }
  c.fill(-11, Y + 6, 10, -6, Y + 11, 10, CYAN); // north bathroom wall
  c.fill(-6, Y + 6, 10, -6, Y + 11, 15, CYAN); // east bathroom wall
  c.fill(-6, Y + 6, 12, -6, Y + 7, 12, AIR);
  c.door(-6, Y + 6, 12, 1, B.BY_KEY.get('birch_door')!.id);
  c.set(-11, Y + 6, 11, furn('toilet', { facing: 1, finish: 5, colour: 0 }));
  c.set(-9, Y + 6, 11, furn('washbasin', { facing: 0, colour: 0 }));
  c.set(-9, Y + 8, 11, furn('wall_lamp', { facing: 0, on: true }));
  c.set(-8, Y + 7, 11, furn('towel_rail', { facing: 0, colour: 5 }));
  c.set(-7, Y + 6, 11, B.voxel(B.MIRROR, 0));
  c.set(-7, Y + 7, 11, B.voxel(B.MIRROR, 8));
  c.fill(-12, Y + 9, 12, -12, Y + 10, 14, GLASS_WHITE); // high frosted privacy window
  c.tub(-9, Y + 6, 15, 1, 0, true); // filled white porcelain bathtub along south bathroom wall!

  // --- 2ND FLOOR ROOM 3 (East Wing, X = 1..11, Z = 3..15): Helix's Panoramic RGB Gaming / Streaming Studio + Grand Piano! ---
  // Iconic corner gaming/streaming desk right in front of the East panoramic window looking at IKEA (SUNTV1BF7FI_2!)
  c.set(11, Y + 6, 4, furn('desk', { facing: 3, finish: 5 }));
  c.set(11, Y + 6, 5, furn('desk', { facing: 3, finish: 5 }));
  c.set(11, Y + 6, 6, furn('desk', { facing: 3, finish: 5 }));
  c.modern(11, Y + 7, 4, 'desktop_pc', 3);
  c.modern(11, Y + 7, 5, 'dual_monitor_pc', 3);
  c.modern(11, Y + 7, 6, 'game_console', 3);
  c.modern(10, Y + 6, 4, 'gaming_chair', 1);
  c.modern(10, Y + 6, 5, 'gaming_chair', 1);

  // Multi-PC LAN Gaming Row along the North panoramic window (7T2Ok3BSCiA_2, GLHzNhZ9jb8_2!)
  c.set(3, Y + 6, 3, furn('desk', { facing: 0, finish: 5 }));
  c.set(4, Y + 6, 3, furn('desk', { facing: 0, finish: 5 }));
  c.set(5, Y + 6, 3, furn('desk', { facing: 0, finish: 5 }));
  c.modern(3, Y + 7, 3, 'desktop_pc', 0);
  c.modern(4, Y + 7, 3, 'dual_monitor_pc', 0);
  c.modern(5, Y + 7, 3, 'desktop_pc', 0);
  c.modern(3, Y + 6, 4, 'gaming_chair', 2);
  c.modern(5, Y + 6, 4, 'gaming_chair', 2);

  // Ebony Grand Piano on the bright cyan floor (GLHzNhZ9jb8_3!)
  c.set(3, Y + 6, 15, furn('piano', { facing: 2, finish: 7 }));
  c.set(4, Y + 6, 15, furn('piano', { facing: 2, finish: 7 }));
  c.set(3, Y + 6, 14, furn('stool', { finish: 7 }));

  // --- 2ND FLOOR ROOM 4 (South-Center, X = -5..+2, Z = 10..15): Upstairs Lounge, Red/White Rug & Studio Speakers! ---
  for (let rx = -4; rx <= 0; rx++) for (let rz = 12; rz <= 14; rz++) {
    c.set(rx, Y + 6, rz, B.voxel(B.CARPET, rx === -2 ? 0 : 2)); // red-and-white rug (b0MjuUgJSfY_2!)
  }
  c.set(-4, Y + 6, 11, furn('sofa', { facing: 0, colour: 6 }));
  c.set(-3, Y + 6, 11, furn('sofa', { facing: 0, colour: 6 }));
  c.set(-2, Y + 6, 11, furn('sofa', { facing: 0, colour: 6 }));
  c.set(-3, Y + 6, 13, furn('coffee_table', { finish: 5, style: 1 }));
  c.modernTall(-5, Y + 6, 15, 'speaker_tower', 2);
  c.modernTall(1, Y + 6, 15, 'speaker_tower', 2);

  // Indoor rooftop ladder inside the upstairs hall climbing cleanly into the rooftop sky-box!
  c.fill(0, Y + 12, 8, 0, Y + 12, 8, AIR);
  for (let ly = Y + 6; ly <= Y + 13; ly++) c.set(0, ly, 8, B.voxel(B.LADDER, 0));
  c.fill(0, Y + 6, 9, 0, Y + 12, 9, CYAN); // sleek central support column backing the rooftop ladder

  // Upstairs chandelier & warm ceiling lanterns
  c.set(0, Y + 11, 11, furn('chandelier', {}));
  for (const [lx, lz] of [[-8, 6], [-9, 13], [4, 7], [9, 7], [4, 12], [-3, 13]] as const) {
    c.set(lx, Y + 11, lz, HANG_LANTERN);
  }

  // Rooftop sky-box & iconic ladder up the North-East facade onto the roof (m4uvvyyvQ-c f_023..024!)
  c.fill(-5, Y + 13, 6, 5, Y + 15, 12, CYAN);
  c.fill(-4, Y + 13, 7, 4, Y + 15, 11, AIR);
  c.fill(-4, Y + 14, 6, 4, Y + 14, 6, GLASS_CYAN);
  c.fill(-5, Y + 16, 6, 5, Y + 16, 12, TEAL_BRIGHT);
  c.set(0, Y + 12, 8, B.voxel(B.LADDER, 0));
  c.set(0, Y + 13, 8, B.voxel(B.LADDER, 0));
  for (let y = Y; y <= Y + 12; y++) c.set(11, y, 1, B.voxel(B.LADDER, 2));
  for (let y = Y + 13; y <= Y + 15; y++) c.set(-4, y, 5, B.voxel(B.LADDER, 2));

  // --- 2. Helix's Backyard Swimming Pool (X = -12..+12, Z = -17..-5, seen in tbr5atDHlQs sb_00..05 & f_030) ---
  c.fill(-12, Y, -17, 12, Y + 8, -5, AIR);
  // Warm oak plank sun deck
  c.fill(-11, Y - 1, -16, 11, Y - 1, -5, OAK);
  // White quartz coping rim around the L-shaped pool
  c.fill(-9, Y - 1, -15, 6, Y - 1, -7, WHITE);
  // Deep clear swimming pool basin (Y = 63..65 water, Y = 62 light-gray/cyan floor)
  c.fill(-8, Y - 4, -14, 5, Y - 4, -8, LIGHT_GRAY);
  c.fill(-8, Y - 3, -14, 5, Y - 1, -8, WATER);
  // Corner L cutout on SE of pool (like f_030)
  c.fill(2, Y - 4, -10, 6, Y - 1, -7, WHITE);
  // Underwater pool lights so the pool shimmers at dusk
  for (const [px, pz] of [[-7, -13], [4, -13], [-7, -9], [0, -9]] as const) c.set(px, Y - 4, pz, GLOWSTONE);

  // Diving board on the pool edge (tbr5atDHlQs sb_00)
  c.set(2, Y, -11, TEAL_BRIGHT);
  c.set(1, Y, -11, WHITE);
  c.set(0, Y, -11, WHITE);
  c.set(2, Y + 1, -12, GLASS_WHITE);
  c.set(2, Y + 1, -10, GLASS_WHITE);

  // Sandy beach lounge corner with umbrella & reclining Pool Loungers (X = 7..10, Z = -15..-7, sb_00!)
  c.fill(7, Y - 1, -15, 10, Y - 1, -7, SAND);
  c.set(8, Y, -11, FENCE);
  c.set(8, Y + 1, -11, FENCE);
  c.set(8, Y + 2, -11, FENCE);
  c.fill(7, Y + 3, -12, 9, Y + 3, -10, GLASS_CYAN);
  c.set(8, Y + 3, -11, WHITE);
  c.modern(9, Y, -14, 'sun_lounger', 3);
  c.modern(9, Y, -12, 'sun_lounger', 3);

  // 2-block-tall manicured leaf hedges enclosing the backyard pool
  c.fill(-12, Y, -17, -12, Y + 1, -5, HEDGE);
  c.fill(12, Y, -17, 12, Y + 1, -5, HEDGE);
  c.fill(-12, Y, -17, 12, Y + 1, -17, HEDGE);
  // Entry opening toward Center Avenue & White Hill House
  c.fill(-1, Y, -17, 1, Y + 1, -17, AIR);
  // Two iconic palm trees at the pool corners (f_030, tbr5atDHlQs sb_04)
  c.palm(-11, Y, -15, 8, 1, 1);
  c.palm(11, Y, -15, 8, -1, 1);
}

// ------------------------------------------------------------------ 3. Secret Underground Underwater Glass Aquarium Bunker

function buildUnderwaterBunker(c: Canvas) {
  if (!c.hits(-11, 1, 11, 18)) return;
  const B0 = 54; // bunker floor top at y = 54, standing y = 55, ceiling y = 60

  // Outer 360-degree underwater coral reef water tank first so foyer & vault walls stay crisp and uniform
  c.box(-10, B0 - 1, 1, 10, B0 + 9, 12, TEAL_BRIGHT, SAND, TEAL_BRIGHT);
  c.fill(-9, B0, 2, 9, B0 + 7, 11, WATER);
  // Reef floor decorations: colorful corals, glowing sea pickles, kelp & bright aqua crystal lights
  for (let z = 2; z <= 11; z++) for (let x = -9; x <= 9; x++) {
    const insideGlass = x >= -5 && x <= 5 && z >= 5 && z <= 11;
    if (insideGlass) continue;
    if (((x + z) & 1) === 0) c.set(x, B0 - 1, z, AQUA_GLOW);
    const kind = Math.abs(x * 7 + z * 13) % 9;
    if (kind < 6) c.set(x, B0, z, B.voxel(B.CORAL, kind));
    else if (kind === 6) {
      c.set(x, B0, z, B.voxel(B.KELP, 2));
      c.set(x, B0 + 1, z, B.KELP);
      c.set(x, B0 + 2, z, B.voxel(B.KELP, 1));
    }
  }
  // Glowing aqua strips along the upper tank walls so the aquarium shimmers bright blue-cyan
  for (const ax of [-8, -4, 0, 4, 8]) { c.set(ax, B0 + 7, 2, AQUA_GLOW); c.set(ax, B0 + 3, 1, AQUA_GLOW); }
  for (const az of [4, 7, 10]) { c.set(-10, B0 + 3, az, AQUA_GLOW); c.set(10, B0 + 3, az, AQUA_GLOW); }

  // Glowing aqua crystal backing directly beneath the indoor cyan glass floor so it shines vibrant aqua (no dirt showing!)
  c.fill(-3, HELIX_Y - 2, 11, 4, HELIX_Y - 2, 16, AQUA_GLOW);
  // Vertical ladder shaft descending from Helix's indoor aqua glass floor (0, 65, 13) down to y = 55
  c.fill(-1, B0, 12, 1, HELIX_Y - 3, 14, ASHLAR);
  c.fill(0, B0 + 1, 13, 0, HELIX_Y - 1, 13, AIR);
  for (let y = B0 + 1; y <= HELIX_Y - 1; y++) c.set(0, y, 13, B.voxel(B.LADDER, 0));

  // Stone-brick foyer / landing hall (X = -4..+4, Z = 12..17 -> interior X = -3..3, Z = 13..16, Y = 55..58)
  c.box(-4, B0, 12, 4, B0 + 5, 17, ASHLAR, WHITE, ASHLAR);
  c.fill(0, B0 + 1, 13, 0, B0 + 5, 13, AIR);
  for (let y = B0 + 1; y <= B0 + 5; y++) c.set(0, y, 13, B.voxel(B.LADDER, 0));
  // Row of 4 Treasure & Armory Chests along the south foyer wall (diamonds, gold, copper, silver & armor!)
  c.set(-3, B0 + 1, 16, B.voxel(CRATE, 2));
  c.set(-2, B0 + 1, 16, B.voxel(CRATE, 2));
  c.set(2, B0 + 1, 16, B.voxel(CRATE, 2));
  c.set(3, B0 + 1, 16, B.voxel(CRATE, 2));
  // Gleaming treasure centerpiece & twin armor stands flanking the south foyer wall
  c.modernTall(-1, B0 + 1, 16, 'armor_stand_diamond', 2);
  c.set(0, B0 + 1, 16, GOLD);
  c.set(0, B0 + 2, 16, LANTERN);
  c.modernTall(1, B0 + 1, 16, 'armor_stand_gold', 2);
  // Cozy foyer carpet runners, bookshelves + warm glowing lamps, potted plant, signs & hanging lanterns
  for (let cx = -2; cx <= 2; cx++) for (let cz = 14; cz <= 15; cz++) {
    c.set(cx, B0 + 1, cz, B.voxel(B.CARPET, Math.abs(cx) <= 1 ? 2 : 0));
  }
  c.set(-3, B0 + 1, 13, BOOKSHELF);
  c.set(-3, B0 + 2, 13, furn('table_lamp', { finish: 5, colour: 0, on: true }));
  c.set(3, B0 + 1, 13, BOOKSHELF);
  c.set(3, B0 + 2, 13, furn('table_lamp', { finish: 5, colour: 0, on: true }));
  c.set(3, B0 + 1, 14, furn('houseplant', { style: 0, colour: 5 }));
  c.set(-3, B0 + 3, 16, B.voxel(B.SIGN, 16 | 2));
  c.set(-2, B0 + 3, 16, B.voxel(B.SIGN, 16 | 2));
  c.set(2, B0 + 3, 16, B.voxel(B.SIGN, 16 | 2));
  c.set(3, B0 + 3, 16, B.voxel(B.SIGN, 16 | 2));
  c.set(-2, B0 + 4, 14, HANG_LANTERN);
  c.set(2, B0 + 4, 14, HANG_LANTERN);
  c.set(0, B0 + 4, 16, HANG_LANTERN);

  // Hidden side treasury & pantry room (X = -9..-4, Z = 12..17 -> interior X = -8..-5, Z = 13..16, tbr5atDHlQs sb_07)
  c.box(-9, B0, 12, -4, B0 + 5, 17, WHITE, WHITE, WHITE);
  c.door(-4, B0 + 1, 15, 1, B.IRON_DOOR);
  c.set(-3, B0 + 1, 14, B.voxel(B.LEVER, 0)); // outside foyer lever for vault door
  c.set(-5, B0 + 1, 14, B.voxel(B.LEVER, 1)); // inside vault lever so nobody gets locked in
  // Gleaming Gold & Diamond precious-block showcase in the vault corner
  c.set(-8, B0 + 1, 13, GOLD);
  c.set(-8, B0 + 2, 13, B.AURORITE_BLOCK);
  // Cozy basement pantry counters, fresh cake, fruit bowl & cooking stove along west wall
  c.set(-8, B0 + 1, 14, furn('counter', { facing: 1, finish: 5 }));
  c.set(-8, B0 + 2, 14, B.CAKE);
  c.set(-8, B0 + 1, 15, furn('stove', { facing: 1, colour: 0 }));
  c.set(-8, B0 + 1, 16, furn('counter', { facing: 1, finish: 5 }));
  c.set(-8, B0 + 2, 16, furn('fruit_bowl', { finish: 5 }));
  // Five accessible treasure, armory & pantry chests inside the secret vault
  c.set(-7, B0 + 1, 13, B.voxel(CRATE, 0));
  c.set(-6, B0 + 1, 13, B.voxel(CRATE, 0));
  c.set(-5, B0 + 1, 13, B.voxel(CRATE, 0));
  c.set(-7, B0 + 1, 16, B.voxel(CRATE, 2));
  c.set(-6, B0 + 1, 16, B.voxel(CRATE, 2));
  for (let cx = -7; cx <= -6; cx++) for (let cz = 14; cz <= 15; cz++) c.set(cx, B0 + 1, cz, B.voxel(B.CARPET, 2));
  c.set(-5, B0 + 1, 16, furn('houseplant', { style: 5, colour: 0 }));
  c.set(-7, B0 + 4, 14, HANG_LANTERN);
  c.set(-6, B0 + 4, 15, HANG_LANTERN);

  // Inner dry underwater glass living box (X = -5..+5, Z = 5..11, Y = 55..59, tbr5atDHlQs sb_05..10!)
  c.fill(-5, B0, 5, 5, B0, 11, SAND);
  c.fill(-5, B0 - 1, 5, 5, B0 - 1, 11, SANDSTONE); // solid support under sand
  c.fill(-5, B0 + 1, 5, 5, B0 + 4, 11, AIR);
  // Lower cyan rim + full glass walls & glass ceiling looking out into the glowing coral tank
  c.walls(-5, B0 + 1, 5, 5, B0 + 1, 11, CYAN);
  c.walls(-5, B0 + 2, 5, 5, B0 + 4, 11, GLASS);
  c.fill(-5, B0 + 5, 5, 5, B0 + 5, 11, GLASS);
  // Corner cyan pillars
  for (const cx of [-5, 5]) for (const cz of [5, 11]) c.fill(cx, B0 + 1, cz, cx, B0 + 5, cz, CYAN);

  // Entry tunnel & iconic white iron door + levers on both sides from foyer into underwater glass room
  c.fill(-1, B0, 11, 1, B0, 12, WHITE);
  c.fill(-1, B0 + 1, 11, 1, B0 + 3, 12, WHITE);
  c.fill(0, B0 + 1, 11, 0, B0 + 2, 12, AIR);
  c.door(0, B0 + 1, 11, 2, B.IRON_DOOR);
  c.set(-1, B0 + 1, 12, B.voxel(B.LEVER, 4));
  c.set(-1, B0 + 1, 10, B.voxel(B.LEVER, 5));

  // Cozy furnishings inside underwater chamber: plush beds, nightstands + warm lamps, 4 treasure & armory chests, armchairs, rugs & plants (tbr5atDHlQs sb_06)
  c.plushBed(-4, B0 + 1, 7, 0, 5, 2);
  c.plushBed(4, B0 + 1, 7, 0, 5, 2);
  c.set(-3, B0 + 1, 6, furn('nightstand', { facing: 0, finish: 5 }));
  c.set(-3, B0 + 2, 6, furn('table_lamp', { finish: 5, colour: 0, on: true }));
  c.set(3, B0 + 1, 6, furn('nightstand', { facing: 0, finish: 5 }));
  c.set(3, B0 + 2, 6, furn('table_lamp', { finish: 5, colour: 0, on: true }));
  // Row of 4 Treasure & Armor Chests facing the cozy underwater lounge
  c.set(-2, B0 + 1, 6, B.voxel(CRATE, 0));
  c.set(-1, B0 + 1, 6, B.voxel(CRATE, 0));
  c.set(0, B0 + 1, 6, B.voxel(CRATE, 0));
  c.set(1, B0 + 1, 6, B.voxel(CRATE, 0));
  c.set(2, B0 + 1, 6, WORKBENCH);
  // Warm side rugs, plush armchairs, potted plants & glowing lanterns (keeps (0, 55, 8) clear!)
  for (const [rx, rz] of [[-3, 8], [-2, 8], [-3, 9], [-2, 9], [2, 8], [3, 8], [2, 9], [3, 9]] as const) {
    c.set(rx, B0 + 1, rz, B.voxel(B.CARPET, Math.abs(rx) === 2 ? 2 : 0));
  }
  c.set(-4, B0 + 1, 10, furn('houseplant', { style: 2, colour: 5 }));
  c.set(4, B0 + 1, 10, furn('houseplant', { style: 0, colour: 5 }));
  c.set(-3, B0 + 1, 10, furn('armchair', { facing: 2, finish: 5, colour: 2 }));
  c.set(3, B0 + 1, 10, furn('armchair', { facing: 2, finish: 5, colour: 2 }));
  c.set(-2, B0 + 1, 10, LANTERN);
  c.set(2, B0 + 1, 10, LANTERN);
  c.set(-3, B0 + 4, 8, HANG_LANTERN);
  c.set(3, B0 + 4, 8, HANG_LANTERN);
}

// ------------------------------------------------------------------ 4. White Suburban House on 4-Tier Stepped Green Hill

function buildWhiteHillHouse(c: Canvas) {
  if (!c.hits(-14, -56, 14, -24)) return;
  const Y = HELIX_Y;

  // 4-tier stepped grassy terrace mound (seen in m4uvvyyvQ-c f_025, f_030, tbr5atDHlQs sb_04..05)
  for (let tier = 0; tier < 4; tier++) {
    const x0 = -12 + tier, x1 = 12 - tier, z0 = -52 + tier, z1 = -31 - tier;
    c.fill(x0, Y + tier, z0, x1, Y + tier, z1, TURF);
    if (tier > 0) c.fill(x0 + 1, Y + tier - 1, z0 + 1, x1 - 1, Y + tier - 1, z1 - 1, DIRT);
  }
  const HY = Y + 4; // house floor level at y = 70

  // Wide bright-white front staircase climbing from Center Avenue up the stepped hill
  for (let step = 0; step < 4; step++) {
    c.fill(-2, Y + step, -30 - step, 2, Y + step, -30 - step, WHITE);
    c.fill(-2, Y, -30 - step, 2, Y + step - 1, -30 - step, WHITE);
    // Clear air above steps
    c.fill(-2, Y + step + 1, -30 - step, 2, Y + 6, -30 - step, AIR);
  }
  // White entry landing at top of stairs
  c.fill(-2, HY - 1, -34, 2, HY - 1, -33, WHITE);
  // Side white steps on West & East (f_025, f_030)
  for (let step = 0; step < 4; step++) {
    c.fill(-12 + step, Y + step, -42, -12 + step, Y + step, -40, WHITE);
    c.fill(12 - step, Y + step, -42, 12 - step, Y + step, -40, WHITE);
  }

  // Light-gray concrete suburban house with crisp white corner columns & gable roof (X = -8..+8, Z = -47..-35)
  c.box(-8, HY - 1, -47, 8, HY + 4, -35, ASHLAR, WHITE, WHITE);
  // Iconic black-and-white checkered floor (visible through the front window in f_025!)
  for (let z = -46; z <= -36; z++) for (let x = -7; x <= 7; x++) {
    c.set(x, HY - 1, z, ((x + z) & 1) === 0 ? WHITE : BLACK);
  }
  // Crisp white corner pillars
  for (const px of [-8, 8]) for (const pz of [-47, -35]) c.fill(px, HY, pz, px, HY + 4, pz, WHITE);
  // Large glass windows & double oak front doors
  c.fill(-6, HY + 1, -35, -3, HY + 2, -35, GLASS);
  c.fill(3, HY + 1, -35, 6, HY + 2, -35, GLASS);
  c.fill(-6, HY + 1, -47, 6, HY + 2, -47, GLASS);
  c.fill(-8, HY + 1, -44, -8, HY + 2, -38, GLASS);
  c.fill(8, HY + 1, -44, 8, HY + 2, -38, GLASS);
  c.fill(0, HY, -35, 1, HY + 1, -35, AIR);
  c.door(0, HY, -35, 0);
  c.door(1, HY, -35, 0);

  // Iconic bright-white stepped gable roof with raised side parapet caps (f_025)
  c.gableX(-8, HY + 4, -47, 8, -35, WHITE, ASHLAR, 1);
  // Twin white parapet accents on roof ends
  c.fill(-8, HY + 5, -43, -8, HY + 10, -39, WHITE);
  c.fill(8, HY + 5, -43, 8, HY + 10, -39, WHITE);

  // Furnishings inside Kevin's / Majty's White Hill House
  c.set(-6, HY, -43, furn('sofa', { facing: 2, colour: 2 }));
  c.set(-5, HY, -43, furn('sofa', { facing: 2, colour: 2 }));
  c.set(-5, HY, -44, furn('coffee_table', { finish: 5 }));
  c.modern(-6, HY + 1, -46, 'flat_tv', 0);
  c.modern(-5, HY + 1, -46, 'flat_tv', 0);
  c.modernTall(4, HY, -46, 'modern_fridge', 0);
  c.set(5, HY, -46, furn('counter', { facing: 0, finish: 5 }));
  c.modern(5, HY + 1, -46, 'microwave', 0);
  c.set(6, HY, -46, furn('sink', { facing: 0, finish: 5 }));
  c.set(7, HY, -46, furn('stove', { facing: 0, colour: 0 }));
  c.set(7, HY, -38, furn('desk', { facing: 3, finish: 5 }));
  c.modern(7, HY + 1, -38, 'desktop_pc', 3);
  c.modern(6, HY, -38, 'gaming_chair', 1);
  c.bed(-6, HY, -38, 1);
  c.set(0, HY + 3, -41, furn('chandelier', {}));
  c.set(-5, HY + 3, -41, HANG_LANTERN);
  c.set(5, HY + 3, -41, HANG_LANTERN);

  // Private front swimming pool right below the stairs (X = 3..11, Z = -30..-25, f_030, sb_05!)
  c.fill(3, Y - 1, -30, 12, Y - 1, -25, OAK);
  c.fill(4, Y - 1, -29, 9, Y - 1, -26, WHITE);
  c.fill(5, Y - 3, -28, 8, Y - 3, -27, LIGHT_GRAY);
  c.fill(5, Y - 2, -28, 8, Y - 1, -27, WATER);
  // Two white sun loungers beside the pool
  c.modern(11, Y, -29, 'sun_lounger', 3);
  c.modern(11, Y, -27, 'sun_lounger', 3);
}

// ------------------------------------------------------------------ 5. Pink Hello Kitty Cat House + Giant Pixel Pizza Slice on Roof

function buildHelloKittyPizza(c: Canvas) {
  if (!c.hits(20, -15, 50, 16)) return;
  const Y = HELIX_Y;

  // Rounded magenta/pink cat-head shaped two-story building (X = 23..46, Z = -12..+12, f_001..002)
  c.box(23, Y - 1, -11, 46, Y + 12, 11, PINK, PLASTER, PINK);
  // Soft rounded corners for the cute cat-head silhouette
  for (const cz of [-11, 11]) {
    c.fill(23, Y, cz, 24, Y + 12, cz, AIR);
    c.fill(45, Y, cz, 46, Y + 12, cz, AIR);
    c.fill(25, Y, cz, 44, Y + 12, cz, PINK);
  }
  c.fill(24, Y, -10, 24, Y + 12, -10, PINK);
  c.fill(24, Y, 10, 24, Y + 12, 10, PINK);
  c.fill(45, Y, -10, 45, Y + 12, -10, PINK);
  c.fill(45, Y, 10, 45, Y + 12, 10, PINK);

  // White inner face frame & huge storefront glass window facing Helix's house (West, X = 23)
  c.fill(23, Y, -8, 23, Y + 9, 8, WHITE);
  c.fill(23, Y + 1, -7, 23, Y + 8, 7, GLASS);
  // Pink-framed white doorway + crisp white quartz steps (f_002!)
  c.fill(23, Y, -2, 23, Y + 3, 2, WHITE);
  c.door(23, Y, 0, 3);
  c.fill(22, Y - 1, -1, 22, Y - 1, 1, WHITE);
  c.fill(21, Y - 1, -1, 21, Y - 1, 1, WHITE);

  // Cute white stripe motif on the South pink side wall (visible in f_002!)
  c.fill(29, Y + 2, 11, 30, Y + 8, 11, WHITE);
  c.fill(35, Y + 2, 11, 36, Y + 8, 11, WHITE);
  c.fill(30, Y + 5, 11, 35, Y + 5, 11, WHITE);

  // Pointed Cat Ears rising on top of the pink facade (Y = 79..84)
  for (let k = 0; k < 5; k++) {
    c.fill(25 + k, Y + 13 + k, -9 + k, 31 - k, Y + 13 + k, -4, PINK);
    c.fill(25 + k, Y + 13 + k, 4, 31 - k, Y + 13 + k, 9 - k, PINK);
    if (k < 3) {
      c.fill(26 + k, Y + 13 + k, -8 + k, 29 - k, Y + 13 + k, -5, WHITE);
      c.fill(26 + k, Y + 13 + k, 5, 29 - k, Y + 13 + k, 8 - k, WHITE);
    }
  }
  // Pink Hello Kitty bow accent by the right ear
  c.fill(25, Y + 13, 2, 27, Y + 15, 5, RED);
  c.set(25, Y + 14, 3, PINK);

  // Giant diagonal pixel-art PIZZA SLICE facing West toward Helix's Villa & Spawn (5QKMQuT7w8U, b0MjuUgJSfY, f_002!)
  const pizza: readonly string[] = [
    '....######..',
    '...#OOOOOO#.',
    '..#OYYYYYYO#',
    '..#YYRRYYYY#',
    '.#YYYYYYRRY#',
    '.#YRRYYYYYY#',
    '#YYYYYRRYYY#',
    '#YYYRRYYYY#.',
    '.#YYYYYYY#..',
    '..#YYRYY#...',
    '...#YYY#....',
    '....###.....',
  ];
  const pH = pizza.length;
  for (let row = 0; row < pH; row++) {
    const line = pizza[pH - 1 - row]!;
    for (let col = 0; col < line.length; col++) {
      const ch = line[col]!;
      if (ch === '.') continue;
      const v = ch === '#' ? BLACK : ch === 'O' ? ORANGE : ch === 'R' ? RED : GOLD;
      // Oriented along Z facing Helix's Villa & Center Avenue so the full pizza face is unmistakable!
      c.set(27, Y + 13 + row, -6 + col, v);
      c.set(28, Y + 13 + row, -6 + col, v);
    }
  }

  // Cozy interior (bookshelves along left wall as seen through the glass in f_002!)
  c.fill(28, Y, -10, 38, Y + 4, -10, BOOKSHELF);
  c.fill(26, Y, -6, 42, Y, 6, B.voxel(B.CARPET, 3)); // rose pink carpet
  c.set(35, Y, 6, furn('sofa', { facing: 2, colour: 3 }));
  c.set(36, Y, 6, furn('sofa', { facing: 2, colour: 3 }));
  c.set(35, Y, 4, furn('coffee_table', { finish: 5 }));
  c.set(42, Y, -4, furn('counter', { facing: 3, finish: 5 }));
  c.set(42, Y, -3, furn('counter', { facing: 3, finish: 5 }));
  c.set(42, Y + 1, -3, B.CAKE);
  c.set(42, Y, 2, B.voxel(CRATE, 3));
  c.set(42, Y, 4, furn('table_lamp', { colour: 3 }));
  // 2nd floor loft inside Hello Kitty house
  c.fill(34, Y + 5, -10, 45, Y + 5, 10, OAK);
  c.fill(34, Y + 6, -10, 34, Y + 6, 6, GLASS_PINK);
  for (let i = 0; i < 6; i++) c.set(34 + i, Y + i, 8, B.voxel(OAK_STAIRS, 1));
  c.bed(41, Y + 6, -6, 1);
  c.set(34, Y + 11, 0, furn('chandelier', {}));
  c.set(28, Y + 9, 0, HANG_LANTERN);
  c.set(40, Y + 9, 0, HANG_LANTERN);
}

// ------------------------------------------------------------------ 6. The Bank with Giant Gold $ Sign (seen behind Hello Kitty in f_002)

function buildBank(c: Canvas) {
  if (!c.hits(56, -9, 80, 16)) return;
  const Y = HELIX_Y;

  // Sleek white/gray modern bank building (X = 58..78, Z = -6..+13, Y = 66..74)
  c.box(58, Y - 1, -6, 78, Y + 8, 13, WHITE, ASHLAR, WHITE);
  // Wide recessed glass storefront lobby facing West (X = 58)
  c.fill(58, Y, -3, 58, Y + 4, 10, GLASS_WHITE);
  c.fill(58, Y, 2, 58, Y + 2, 5, WHITE);
  c.door(58, Y, 3, 3, B.IRON_DOOR);
  c.door(58, Y, 4, 3, B.IRON_DOOR);
  c.fill(56, Y - 1, 1, 57, Y - 1, 6, WHITE);
  // Roof parapet trim
  c.walls(58, Y + 9, -6, 78, Y + 9, 13, LIGHT_GRAY);

  // Iconic giant 3D Golden '$' Dollar Sign standing tall on the bank roof (f_002!)
  c.text(59, Y + 10, 1, 0, 1, '$', GOLD, 1);
  c.text(60, Y + 10, 1, 0, 1, '$', GOLD, 1);

  // Teller counters & secure vault room packed with gold & diamond blocks
  for (let z = -3; z <= 10; z++) {
    c.set(65, Y, z, ASHLAR);
    if (z !== 3 && z !== 4) c.set(65, Y + 1, z, BARS);
  }
  c.box(70, Y - 1, -4, 77, Y + 5, 11, LIGHT_GRAY, ASHLAR, LIGHT_GRAY);
  c.door(70, Y, 3, 3, B.IRON_DOOR);
  c.fill(72, Y, -2, 75, Y + 1, 1, GOLD);
  c.fill(72, Y, 6, 75, Y + 1, 9, GOLD);
  c.fill(74, Y, 2, 75, Y + 1, 4, AQUA_GLOW);
  c.set(74, Y, -3, B.voxel(CRATE, 3));
  c.set(74, Y, 10, B.voxel(CRATE, 3));
  for (const [lx, lz] of [[62, 0], [62, 7], [73, 3]] as const) c.set(lx, Y + 7, lz, LAMP_ON);
}
