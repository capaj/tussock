import * as B from '../../blocks.ts';
import {
  AIR, ASHLAR, BARS, BIRCH, BLACK,
  BLACK_BRICK, BLACK_CRACKED, BLACKSTONE, BLUE, BOOKSHELF, Canvas, CRATE,
  DARK_SLATE, FENCE, furn, GILDED, GLASS, GLASS_BLUE, GLASS_CYAN,
  GLASS_RED, GLASS_WHITE, GLOWSTONE, GOLD, GREEN, HANG_LANTERN, HEDGE, HELIX_Y,
  LAMP_ON, LANTERN, LIGHT_GRAY, OAK, ORANGE, PEACH, PINE,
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

// ------------------------------------------------------------------ 7. Giant Red Among Us / Sunglasses House (f_012..015, pLANAN3IJlQ)

function buildRedSunglassesHouse(c: Canvas) {
  if (!c.hits(-44, -2, -20, 17)) return;
  const Y = HELIX_Y;

  // Bold crimson boxy modern house (X = -42..-22, Z = 0..16, Y = 66..78)
  c.box(-42, Y - 1, 0, -22, Y + 12, 16, RED, OAK, RED);
  // Blue base accent strip on South corner (f_012 left)
  c.fill(-42, Y, 13, -36, Y + 2, 16, BLUE);

  // Iconic giant protruding black-framed tinted-glass sunglasses / visor on East wall (facing Helix's house!)
  const vx = -21;
  // Left & right lens frames
  c.fill(vx, Y + 4, 2, vx, Y + 10, 14, BLACK);
  c.fill(vx, Y + 5, 3, vx, Y + 9, 7, GLASS_RED);
  c.fill(vx, Y + 5, 9, vx, Y + 9, 13, GLASS_RED);
  // Bridge cutout at bottom center between the two sunglasses lenses
  c.fill(vx, Y + 4, 8, vx, Y + 6, 8, AIR);
  // White shine streaks inside the sunglasses lenses (f_012!)
  c.set(vx, Y + 8, 4, GLASS_WHITE); c.set(vx, Y + 7, 5, GLASS_WHITE);
  c.set(vx, Y + 8, 10, GLASS_WHITE); c.set(vx, Y + 7, 11, GLASS_WHITE);
  // Open glass behind the lenses so sunlight streams into the warm oak interior
  c.fill(-22, Y + 5, 3, -22, Y + 9, 7, GLASS);
  c.fill(-22, Y + 5, 9, -22, Y + 9, 13, GLASS);

  // Front entrance under the sunglasses with white steps
  c.door(-22, Y, 8, 1);
  c.fill(-21, Y - 1, 7, -20, Y - 1, 9, WHITE);

  // Warm oak interior (seen in f_013..015!)
  c.set(-39, Y, 3, furn('sofa', { facing: 1, colour: 2 }));
  c.set(-39, Y, 4, furn('sofa', { facing: 1, colour: 2 }));
  c.set(-36, Y, 4, furn('table', { finish: 0 }));
  c.set(-39, Y, 12, B.voxel(CRATE, 1));
  c.set(-39, Y, 13, WORKBENCH);
  c.set(-34, Y, 14, BOOKSHELF);
  c.set(-33, Y, 14, BOOKSHELF);
  c.set(-32, Y + 11, 8, furn('chandelier', {}));
  c.set(-28, Y + 10, 4, HANG_LANTERN);
  c.set(-28, Y + 10, 12, HANG_LANTERN);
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
    // Ground floor crisp white showroom + iconic huge bright-yellow upper wall
    c.box(-85, Y - 1, -10, -53, Y + 5, 10, WHITE, ASHLAR, WHITE);
    c.box(-85, Y + 5, -10, -53, Y + 15, 10, YELLOW, WHITE, BLUE);
    // Bold indigo-blue 3D 'IKEA' letters across the bright yellow South facade (Z = 11, f_018!)
    c.text(-80, Y + 8, 11, 1, 0, 'IKEA', BLUE, 1);
    c.text(-80, Y + 8, 10, 1, 0, 'IKEA', BLUE, 1);
    // Also on the East facade so it is visible from Helix's Villa!
    c.text(-52, Y + 8, -7, 0, 1, 'IKEA', BLUE, 1);

    // Blue-trimmed glass entry doors on South facade
    c.fill(-74, Y, 10, -64, Y + 3, 10, GLASS_BLUE);
    c.door(-70, Y, 10, 0);
    c.door(-69, Y, 10, 0);

    // Front plaza: iconic blue water fountain, pink/red flowerbed, and small green shop beside IKEA (f_018!)
    miniFountain(c, -81, Y, 13, ASHLAR);
    c.fill(-63, Y - 1, 12, -54, Y - 1, 15, TURF);
    for (let z = 12; z <= 15; z++) for (let x = -63; x <= -54; x++) {
      c.set(x, Y, z, B.voxel(B.FLOWER, ((x + z) & 1) === 0 ? 5 : 0));
    }
    // Small bright-green side kiosk with dark pine roof right next to IKEA (seen in f_018!)
    c.box(-61, Y - 1, 4, -52, Y + 4, 11, GREEN, OAK, PINE);
    c.fill(-59, Y + 1, 11, -54, Y + 2, 11, GLASS);
    c.door(-56, Y, 11, 0);

    // IKEA Furniture Showroom interior! (showcasing Tussock's real furniture pieces!)
    c.fill(-82, Y, -7, -75, Y, -2, B.voxel(B.CARPET, 6));
    c.set(-80, Y, -5, furn('sofa', { facing: 0, colour: 1 }));
    c.set(-79, Y, -5, furn('sofa', { facing: 0, colour: 1 }));
    c.set(-79, Y, -3, furn('coffee_table', { finish: 1 }));
    c.set(-72, Y, -6, furn('table', { finish: 0 }));
    c.set(-71, Y, -6, furn('table', { finish: 0 }));
    c.set(-72, Y, -5, furn('chair', { facing: 2, finish: 0 }));
    c.set(-64, Y, -6, furn('bookcase', { facing: 0, finish: 5 }));
    c.set(-63, Y, -6, furn('bookcase', { facing: 0, finish: 5 }));
    c.set(-62, Y, -6, furn('wardrobe', { facing: 0, finish: 5 }));
    c.bed(-80, Y, 4, 0);
    c.bed(-77, Y, 4, 0);
    for (const lx of [-80, -70, -60]) for (const lz of [-5, 4]) c.set(lx, Y + 4, lz, LAMP_ON);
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
    // Warm cream side entrance vestibule (f_018 lower right!)
    c.box(-104, Y - 1, 12, -95, Y + 5, 15, SANDSTONE, WHITE, SANDSTONE);
    c.fill(-100, Y, 12, -99, Y + 2, 12, AIR); // open inner archway from vestibule into TOY showroom
    c.door(-100, Y, 15, 0);
    c.door(-99, Y, 15, 0);
    // Toy displays inside
    c.fill(-108, Y, -5, -92, Y, 8, B.voxel(B.CARPET, 1));
    for (let x = -106; x <= -94; x += 4) {
      c.set(x, Y, 0, furn('table', { finish: 5 }));
      c.set(x, Y + 1, 0, [RED, GOLD, PINK, TEAL_BRIGHT][Math.abs(x) % 4]!);
    }
    for (const lx of [-105, -95]) for (const lz of [-4, 6]) c.set(lx, Y + 14, lz, LAMP_ON);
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
