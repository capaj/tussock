import { ALLOY, CHROME, DYED, FINISH, GLAZE, GOLD, HIDE, LIME, NERO, SHELLAC, STEEL, WRAPPER } from '../data/palette.ts';
import { Kit } from './joinery.ts';
import type { Link, ModelBox } from './shapes.ts';

/*
 * Modern interior props (desktop PCs, flat-screen TVs, modern fridge, kitchen appliances, billiards table,
 * gaming chairs, studio speakers, armor display stands). Packed into two compact block IDs (MODERN and
 * MODERN_TALL) and kept hidden in survival — visible only in creative inventory and built into Helix's Town.
 */

export interface ModernMeta {
  readonly key: string;
  readonly name: string;
  readonly hint: string;
  readonly also: string;
  readonly tex: string;
  readonly sound: 'wood' | 'metal' | 'stone' | 'cloth' | 'glass';
  /** Sits flush on desks, counters, and tables via rests(). */
  readonly petty?: boolean;
  /** Emits subtle cool screen glow (0..15). */
  readonly cool?: number;
}

/** Single-block modern interior pieces: state = (kind << 2) | facing. */
export const MODERN_PIECES: readonly ModernMeta[] = [
  { key: 'desktop_pc', name: 'Desktop PC', tex: 'metal', sound: 'metal', petty: true, cool: 5, hint: 'Modern gaming desktop PC with widescreen monitor, RGB tower, keyboard and mouse', also: 'computer gaming setup monitor pc desk helix electronics' },
  { key: 'flat_tv', name: 'Flat-Screen TV', tex: 'metal', sound: 'glass', cool: 5, hint: 'Wall-mounted smart TV. Place two side by side for a wide cinema screen', also: 'television screen monitor wall tv electronics living room helix' },
  { key: 'microwave', name: 'Microwave', tex: 'plaster', sound: 'metal', petty: true, hint: 'Countertop microwave oven for modern kitchens', also: 'kitchen appliance oven electronics helix' },
  { key: 'coffee_maker', name: 'Coffee Maker', tex: 'metal', sound: 'metal', petty: true, hint: 'Modern red espresso and coffee machine for kitchen islands', also: 'espresso kitchen appliance helix' },
  { key: 'gaming_chair', name: 'Gaming Chair', tex: 'leather', sound: 'cloth', hint: 'Ergonomic swivel racing gaming chair', also: 'seat desk office chair computer helix' },
  { key: 'billiards_table', name: 'Billiards Table', tex: 'fine_wood', sound: 'wood', hint: 'Green-felt pool table. Place in a rectangle and the rails join into one table', also: 'pool table snooker game room helix' },
  { key: 'game_console', name: 'Game Console', tex: 'plaster', sound: 'metal', petty: true, cool: 3, hint: 'Modern gaming console with wireless controller', also: 'playstation xbox console tv electronics helix' },
  { key: 'dual_monitor_pc', name: 'Streaming PC Setup', tex: 'metal', sound: 'metal', petty: true, cool: 6, hint: 'Twin-monitor streaming PC desk setup with boom microphone and backlit keyboard', also: 'desktop pc computer streaming dual monitor gaming helix' },
  { key: 'tv_cabinet', name: 'Media Console', tex: 'fine_wood', sound: 'wood', hint: 'Low modern TV stand and media cabinet. Several side by side become one unit', also: 'tv stand cabinet entertainment console living room helix' },
  { key: 'sun_lounger', name: 'Pool Lounger', tex: 'plaster', sound: 'wood', hint: 'Reclining poolside sun lounger with headrest cushion', also: 'beach chair pool patio deck helix' },
  { key: 'bench_press', name: 'Weight Bench Press', tex: 'metal', sound: 'metal', hint: 'Heavy-duty weight bench with a big racked Olympic barbell. Right-click to sit and bench heavy reps', also: 'gym bench press barbell weights workout lift bar fitness helix' },
  { key: 'dumbbell_rack', name: 'Dumbbell Weight Rack', tex: 'metal', sound: 'metal', hint: 'Two-tier steel gym rack loaded with graduated hexagonal dumbbells. Right-click to curl reps', also: 'gym dumbbells bells weights fitness workout helix' },
  { key: 'loaded_barbell', name: 'Heavy Loaded Barbell', tex: 'metal', sound: 'metal', hint: 'Olympic floor barbell loaded with heavy bumper plates for deadlifts and cleans. Right-click to lift', also: 'gym barbell big bar deadlift weights plates lift fitness helix' },
  { key: 'kettlebell_set', name: 'Kettlebells & Plates', tex: 'metal', sound: 'metal', hint: 'Cast-iron kettlebells and stacked Olympic bumper weight plates on a gym mat. Right-click to train', also: 'gym kettlebells bells weights plates fitness workout helix' },
  { key: 'teddy_bear', name: 'Plush Teddy Bear', tex: 'wool', sound: 'cloth', petty: true, hint: 'Cuddly sitting plush teddy bear with a bright red bow tie. Right-click to hug', also: 'toy plushie bear stuffed animal doll kids store helix' },
  { key: 'toy_robot', name: 'Retro Toy Robot', tex: 'metal', sound: 'metal', petty: true, cool: 3, hint: 'Classic wind-up tin toy robot with glowing cyan visor eyes and chrome antenna. Right-click to activate', also: 'toy robot action figure mecha kids store helix' },
  { key: 'toy_racecar', name: 'RC Turbo Race Car', tex: 'plaster', sound: 'metal', petty: true, hint: 'Red remote-control turbo race car with white racing stripes and spoiler wing. Right-click to rev', also: 'toy car rc racer vehicle hot wheels kids store helix' },
  { key: 'toy_train', name: 'Wooden Toy Train', tex: 'fine_wood', sound: 'wood', petty: true, hint: 'Brightly painted classic wooden steam locomotive toy with yellow wheels. Right-click to blow the whistle', also: 'toy train locomotive wooden railway kids store helix' },
  { key: 'toy_blocks', name: 'Toy Building Blocks', tex: 'plaster', sound: 'wood', petty: true, hint: 'Colorful stacked LEGO-style studded bricks and rainbow ring stacker. Right-click to play', also: 'toy lego bricks blocks stacker cubes kids store helix' },
  { key: 'toy_rocket', name: 'Space Toy Rocket', tex: 'plaster', sound: 'metal', petty: true, cool: 2, hint: 'Retro red-and-white space rocket toy with glowing porthole and tail fins. Right-click to launch', also: 'toy rocket spaceship space kids store helix' },
] as const;

/** Two-block-tall modern interior pieces: state = (kind << 4) | (up ? 8 : 0) | facing. */
export const MODERN_TALL_PIECES: readonly ModernMeta[] = [
  { key: 'modern_fridge', name: 'Modern Fridge', tex: 'plaster', sound: 'metal', hint: 'Two blocks high. Sleek white modern double-door refrigerator with 27 slots for food and drinks', also: 'refrigerator freezer kitchen appliance helix' },
  { key: 'speaker_tower', name: 'Studio Speaker', tex: 'metal', sound: 'wood', hint: 'Two blocks high. Tall black speaker tower with dual red woofers', also: 'music audio sound system subwoofer electronics helix' },
  { key: 'armor_stand_netherite', name: 'Netherite Armor Stand', tex: 'metal', sound: 'metal', hint: 'Two blocks high. Wooden display stand fitted with full netherite armour', also: 'armour display statue trophy helix' },
  { key: 'armor_stand_diamond', name: 'Diamond Armor Stand', tex: 'ice', sound: 'metal', hint: 'Two blocks high. Wooden display stand fitted with full diamond armour', also: 'armour aurorite display statue trophy helix' },
  { key: 'armor_stand_iron', name: 'Iron Armor Stand', tex: 'metal', sound: 'metal', hint: 'Two blocks high. Wooden display stand fitted with full iron armour', also: 'armour display statue trophy helix' },
  { key: 'armor_stand_gold', name: 'Gold Armor Stand', tex: 'metal', sound: 'metal', hint: 'Two blocks high. Wooden display stand fitted with full golden armour', also: 'armour display statue trophy helix' },
  { key: 'squat_rack', name: 'Power Squat Rack', tex: 'metal', sound: 'metal', hint: 'Two blocks high. Olympic steel power cage with a loaded squat barbell, weight horns and pull-up bar. Right-click to lift', also: 'gym squat rack power cage barbell pullup weights fitness helix' },
  { key: 'claw_machine', name: 'Arcade Claw Machine', tex: 'plaster', sound: 'glass', hint: 'Two blocks high. Glass arcade prize claw machine stuffed with colorful plushies and toys. Right-click to play', also: 'toy claw machine arcade game plushie prizes kids store helix' },
  { key: 'toy_shelf', name: 'Loaded Toy Shelf', tex: 'fine_wood', sound: 'wood', hint: 'Two blocks high. Bright four-tier toy store display shelf packed with boxed toys, plushies, cars and games', also: 'toy shelf rack aisle boxes games dolls kids store helix' },
] as const;

export const MODERN_BY_KEY = new Map(MODERN_PIECES.map((m, i) => [m.key, i]));
export const MODERN_TALL_BY_KEY = new Map(MODERN_TALL_PIECES.map((m, i) => [m.key, i]));

/** Steps in world coordinates for a piece facing `facing` (+z = 0, +x = 1, -z = 2, -x = 3). */
function step(facing: number, dx: number, dz: number): [number, number] {
  for (let i = 0; i < facing; i++) [dx, dz] = [dz, -dx];
  return [dx, dz];
}

/** 4-way neighbor mask for same block id & kind: bit 0 = +x (local right), bit 1 = -x (local left), bit 2 = +z (front), bit 3 = -z (back). */
function sameNeighbors(id: number, kind: number, facing: number, link: Link, matchFacing: boolean): number {
  let m = 0;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  for (let i = 0; i < 4; i++) {
    const [wx, wz] = step(facing, dirs[i]![0], dirs[i]![1]);
    const n = link(wx, 0, wz);
    if ((n & 255) !== id) continue;
    const ns = n >> 8;
    if ((ns >> 2) !== kind) continue;
    if (matchFacing && (ns & 3) !== facing) continue;
    m |= 1 << i;
  }
  return m;
}

const singleCache = new Map<number, ModelBox[]>();
const tallCache = new Map<number, ModelBox[]>();

/** Builds the 3D geometry for a single-block modern interior piece. */
export function buildModern(id: number, s: number, link: Link): ModelBox[] {
  const kind = s >> 2, facing = s & 3;
  const meta = MODERN_PIECES[kind];
  if (!meta) return [];
  let mask = 0;
  if (kind === 1 || kind === 8) mask = sameNeighbors(id, kind, facing, link, true) & 3;
  else if (kind === 5) mask = sameNeighbors(id, kind, facing, link, false);
  const key = (s << 4) | mask;
  let cached = singleCache.get(key);
  if (cached) return cached;

  const k = new Kit(FINISH + 7, DYED + 7);
  switch (kind) {
    case 0: buildDesktopPc(k); break;
    case 1: buildFlatTv(k, mask); break;
    case 2: buildMicrowave(k); break;
    case 3: buildCoffeeMaker(k); break;
    case 4: buildGamingChair(k); break;
    case 5: buildBilliardsTable(k, mask); break;
    case 6: buildGameConsole(k); break;
    case 7: buildDualMonitorPc(k); break;
    case 8: buildTvCabinet(k, mask); break;
    case 9: buildSunLounger(k); break;
    case 10: buildBenchPress(k); break;
    case 11: buildDumbbellRack(k); break;
    case 12: buildLoadedBarbell(k); break;
    case 13: buildKettlebellSet(k); break;
    case 14: buildTeddyBear(k); break;
    case 15: buildToyRobot(k); break;
    case 16: buildToyRacecar(k); break;
    case 17: buildToyTrain(k); break;
    case 18: buildToyBlocks(k); break;
    case 19: buildToyRocket(k); break;
  }
  const boxes = k.done(facing);
  if (singleCache.size > 1024) singleCache.clear();
  singleCache.set(key, boxes);
  return boxes;
}

/** Builds the 3D geometry for a 2-block-tall modern interior piece. */
export function buildModernTall(s: number): ModelBox[] {
  const kind = s >> 4, up = (s & 8) !== 0, facing = s & 3;
  if (!MODERN_TALL_PIECES[kind]) return [];
  let cached = tallCache.get(s);
  if (cached) return cached;

  const k = new Kit(FINISH, DYED);
  switch (kind) {
    case 0: buildModernFridge(k, up); break;
    case 1: buildSpeakerTower(k, up); break;
    case 2: buildArmorStand(k, up, 'metal', ALLOY, STEEL); break;
    case 3: buildArmorStand(k, up, 'crystal', 0, CHROME, 4); break;
    case 4: buildArmorStand(k, up, 'metal', CHROME, 2); break;
    case 5: buildArmorStand(k, up, 'metal', GOLD, GOLD); break;
    case 6: buildSquatRack(k, up); break;
    case 7: buildClawMachine(k, up); break;
    case 8: buildToyShelf(k, up); break;
  }
  const boxes = k.done(facing);
  if (tallCache.size > 512) tallCache.clear();
  tallCache.set(s, boxes);
  return boxes;
}

// ------------------------------------------------------------------ single-block piece builders (facing +z)

function buildDesktopPc(k: Kit) {
  // Wide monitor on left-center (x = 0.6..10.6, z = 2.6..4.4)
  k.metal(3.4, 0, 2.2, 7.8, 0.7, 5.2, STEEL); // stand foot
  k.metal(5.1, 0.7, 2.8, 6.1, 4.4, 3.8, STEEL); // stand neck
  k.part(0.6, 3.6, 3.4, 10.6, 11.4, 4.3, 'plaster', SHELLAC, { soft: 2 }); // matte black bezel
  k.part(1.1, 4.2, 4.25, 10.1, 10.8, 4.5, 'crystal', 0, { glow: 4 }); // bright glowing cyan OLED desktop screen
  k.part(1.6, 4.8, 4.46, 5.2, 7.8, 4.58, 'plaster', GLAZE + 6); // cobalt desktop app window
  k.part(5.8, 5.4, 4.46, 9.6, 9.8, 4.58, 'plaster', GLAZE + 5); // teal code/game pane
  k.part(1.1, 4.2, 4.46, 10.1, 4.65, 4.58, 'plaster', SHELLAC); // taskbar strip

  // Sleek RGB Gaming PC Tower on right side (x = 11.4..15.4, z = 1.6..10.8) — inspired by Helix's tempered-glass RGB case!
  k.part(11.4, 0, 1.6, 15.4, 9.8, 10.6, 'plaster', SHELLAC, { soft: 2 }); // black tower shell
  k.metal(11.25, 0.8, 2.4, 11.45, 9.0, 9.8, NERO); // dark tempered glass side window
  // Glowing internal RGB fans & rainbow front strip (crystal glow:4 = electric cyan, thrum = neon magenta-purple!)
  k.part(11.18, 2.2, 3.4, 11.35, 4.2, 5.4, 'crystal', 0, { glow: 4 }); // cyan rear fan
  k.part(11.18, 5.4, 5.8, 11.35, 7.4, 7.8, 'thrum', 0); // neon purple-pink CPU cooler glow
  k.part(11.7, 1.0, 10.55, 12.3, 8.8, 10.85, 'crystal', 0, { glow: 4 }); // vertical cyan RGB bar
  k.part(12.6, 6.2, 10.55, 14.9, 8.4, 10.78, 'thrum', 0); // top neon magenta RGB fan ring
  k.part(12.6, 3.6, 10.55, 14.9, 5.6, 10.78, 'crystal', 0, { glow: 4 }); // middle electric cyan RGB fan ring
  k.part(12.6, 1.2, 10.55, 14.9, 3.1, 10.78, 'plaster', GLAZE + 4); // lower emerald RGB fan ring

  // Desk mat, backlit gaming keyboard, and RGB mouse
  k.part(0.8, 0, 7.6, 10.8, 0.2, 13.8, 'plaster', NERO); // dark gaming mousepad
  k.part(1.2, 0.2, 8.4, 7.8, 0.9, 11.6, 'plaster', SHELLAC, { soft: 1 }); // mechanical keyboard frame
  k.part(1.5, 0.85, 8.8, 7.5, 1.05, 11.2, 'crystal', 0, { glow: 4 }); // cyan RGB keycap backlight
  k.part(8.6, 0.2, 9.2, 10.3, 1.0, 11.6, 'plaster', SHELLAC, { soft: 4 }); // gaming mouse
  k.part(9.2, 0.95, 9.6, 9.7, 1.12, 10.3, 'crystal', 0, { glow: 4 }); // glowing scroll wheel
}

function buildDualMonitorPc(k: Kit) {
  // Twin angled widescreen streaming monitors + mic boom arm + keyboard (seen in Helix's 2nd floor studio!)
  k.metal(4.2, 0, 1.8, 11.8, 0.6, 4.4, STEEL);
  k.metal(7.4, 0.6, 2.2, 8.6, 5.2, 3.2, STEEL);
  // Left angled monitor
  k.group([0.96, 0, 0.28, 0.4, 0, 1, 0, 0, -0.28, 0, 0.96, 3.4], () => {
    k.part(0, 3.8, 0, 7.6, 11.2, 0.9, 'plaster', SHELLAC, { soft: 1 });
    k.part(0.5, 4.3, 0.82, 7.1, 10.7, 1.05, 'crystal', 0, { glow: 4 });
    k.part(1.0, 5.0, 1.02, 4.4, 9.8, 1.12, 'plaster', GLAZE + 5);
  });
  // Right angled monitor
  k.group([0.96, 0, -0.28, 8.1, 0, 1, 0, 0, 0.28, 0, 0.96, 1.4], () => {
    k.part(0, 3.8, 0, 7.6, 11.2, 0.9, 'plaster', SHELLAC, { soft: 1 });
    k.part(0.5, 4.3, 0.82, 7.1, 10.7, 1.05, 'crystal', 0, { glow: 4 });
    k.part(1.2, 5.4, 1.02, 6.4, 9.6, 1.12, 'thrum', 0);
  });
  // Streaming boom microphone on left edge
  k.rod([1.4, 0.4, 4.8], [2.4, 6.8, 7.2], 0.24, 'metal', STEEL, 6);
  k.rod([2.4, 6.8, 7.2], [5.4, 6.0, 9.4], 0.22, 'metal', STEEL, 6);
  k.lathe(5.7, 9.6, [[4.7, 0.65], [6.7, 0.65], [7.0, 0.4]], 'metal', STEEL, 8);
  // Keyboard + mouse
  k.part(2.0, 0, 8.2, 13.8, 0.2, 13.8, 'plaster', NERO);
  k.part(2.6, 0.2, 8.8, 10.2, 0.9, 12.0, 'plaster', SHELLAC, { soft: 1 });
  k.part(3.0, 0.85, 9.2, 9.8, 1.05, 11.6, 'thrum', 0);
  k.part(11.2, 0.2, 9.4, 13.0, 1.0, 11.8, 'plaster', SHELLAC, { soft: 4 });
  k.part(11.85, 0.95, 9.8, 12.35, 1.12, 10.5, 'crystal', 0, { glow: 4 });
}

function buildFlatTv(k: Kit, mask: number) {
  const R = (mask & 1) !== 0, L = (mask & 2) !== 0;
  const x0 = L ? 0 : 0.6, x1 = R ? 16 : 15.4;
  // Wall mount bracket
  k.metal(L ? 2 : 4, 5.5, 0, R ? 14 : 12, 10.5, 1.2, STEEL);
  // Thin matte black outer bezel
  k.part(x0, 2.2, 1.0, x1, 14.4, 2.2, 'plaster', SHELLAC, { soft: 1 });
  // Glowing vibrant cool-blue Smart-TV OLED display panel
  const sx0 = L ? 0 : 1.3, sx1 = R ? 16 : 14.7;
  k.part(sx0, 3.0, 2.1, sx1, 13.6, 2.42, 'crystal', 0, { glow: 4 });
  // Crisp Smart-TV streaming tiles (clean dark-blue UI bar + colorful app cards, zero fire glow!)
  k.part(sx0 + 0.5, 3.4, 2.38, sx1 - 0.5, 6.8, 2.50, 'plaster', SHELLAC);
  k.part(sx0 + 0.9, 3.8, 2.48, (sx0 + sx1) * 0.48, 6.4, 2.58, 'plaster', GLAZE + 5);
  k.part((sx0 + sx1) * 0.53, 3.8, 2.48, sx1 - 0.9, 6.4, 2.58, 'thrum', 0);
  // Sleek slim soundbar mounted just beneath the TV
  k.part(L ? 0 : 2.2, 0.4, 0.8, R ? 16 : 13.8, 1.8, 2.5, 'metal', STEEL, { soft: 2 });
  if (!L) k.part(3.0, 0.9, 2.45, 3.8, 1.3, 2.65, 'crystal', 0, { glow: 4 }); // cyan power LED
}

function buildMicrowave(k: Kit) {
  // Sleek white countertop microwave oven (Helix's kitchen counter in tbr5atDHlQs sb_00)
  k.part(1.4, 0, 1.4, 14.6, 8.8, 11.4, 'plaster', GLAZE, { soft: 3 }); // white enamel body
  k.metal(2.0, 0.9, 11.2, 10.6, 7.9, 11.7, STEEL, { soft: 1 }); // door frame
  k.part(2.6, 1.5, 11.55, 10.0, 7.3, 11.9, 'plaster', NERO); // dark tinted glass window
  k.glass(2.6, 1.5, 11.82, 10.0, 7.3, 12.0, { hide: 0b101111 });
  k.metal(10.0, 2.2, 11.8, 10.6, 6.8, 12.5, CHROME); // vertical chrome handle
  // Right digital control panel with glowing clock
  k.part(11.1, 1.0, 11.25, 14.0, 7.8, 11.65, 'plaster', SHELLAC);
  k.part(11.5, 5.8, 11.6, 13.6, 7.1, 11.85, 'crystal', 0, { glow: 4 }); // glowing cyan digital clock
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
    k.metal(11.55 + col * 0.72, 2.6 + row * 0.85, 11.62, 12.05 + col * 0.72, 3.15 + row * 0.85, 11.8, CHROME);
  }
  k.part(11.6, 1.4, 11.62, 13.5, 2.1, 11.82, 'plaster', GLAZE + 4); // green start button
}

function buildCoffeeMaker(k: Kit) {
  // Iconic red modern coffee/espresso machine on Helix's white kitchen island (tbr5atDHlQs sb_00, sb_01!)
  k.part(3.8, 0, 3.2, 12.2, 1.4, 12.4, 'plaster', SHELLAC, { soft: 2 }); // black base & drip tray
  k.metal(4.6, 1.35, 7.4, 11.4, 1.6, 11.8, CHROME); // chrome drip grate
  k.part(4.0, 1.4, 3.2, 12.0, 10.6, 7.4, 'plaster', WRAPPER, { soft: 4 }); // bold glossy red rear tank & body
  k.part(4.0, 7.6, 7.4, 12.0, 10.8, 11.8, 'plaster', WRAPPER, { soft: 4 }); // red brew head overhang
  k.metal(6.2, 6.2, 8.6, 9.8, 7.6, 11.0, CHROME); // grouphead
  k.metal(7.2, 5.6, 9.4, 8.8, 6.3, 10.4, STEEL); // double spout
  k.rod([10.6, 7.4, 8.6], [11.4, 3.8, 10.4], 0.25, 'metal', CHROME, 6); // steam wand
  // Glass coffee carafe + dark coffee inside
  k.part(5.5, 1.6, 8.0, 10.5, 4.4, 11.2, 'plaster', SHELLAC, { soft: 3 }); // rich brewed coffee
  k.glass(5.3, 1.6, 7.8, 10.7, 5.8, 11.4); // carafe glass
  k.part(10.5, 2.2, 9.1, 11.5, 5.2, 10.1, 'plaster', SHELLAC); // carafe handle
  // Status LED + dial on red front fascia
  k.part(5.2, 8.8, 11.75, 6.2, 9.6, 12.0, 'crystal', 0, { glow: 4 });
  k.metal(7.4, 8.5, 11.75, 9.0, 9.9, 12.15, CHROME);
}

function buildGamingChair(k: Kit) {
  // Swivel 5-star caster base
  k.lathe(8, 8, [[1.1, 1.0], [5.8, 0.85]], 'metal', CHROME, 10);
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    const ex = 8 + Math.sin(a) * 5.6, ez = 8 + Math.cos(a) * 5.6;
    k.rod([8, 2.2, 8], [ex, 1.2, ez], 0.55, 'metal', STEEL, 6);
    k.lathe(ex, ez, [[0, 0.65], [1.2, 0.65]], 'metal', STEEL, 8);
  }
  // Contoured black-and-cyan racing seat cushion
  k.part(2.6, 5.8, 2.6, 13.4, 7.6, 13.6, 'leather', HIDE + 7, { soft: 5 });
  k.part(2.2, 6.2, 3.0, 3.8, 8.2, 13.2, 'plaster', GLAZE + 5, { soft: 4 }); // left cyan bolster
  k.part(12.2, 6.2, 3.0, 13.8, 8.2, 13.2, 'plaster', GLAZE + 5, { soft: 4 }); // right cyan bolster
  // T-armrests
  for (const ax of [2.4, 12.4]) {
    k.metal(ax + 0.2, 7.2, 6.2, ax + 1.0, 11.2, 7.4, STEEL);
    k.part(ax - 0.3, 11.0, 4.6, ax + 1.5, 12.0, 11.4, 'plaster', SHELLAC, { soft: 3 });
  }
  // High winged racing backrest (extends slightly above 16 for authentic tall gaming chair silhouette!)
  k.part(3.2, 7.2, 2.0, 12.8, 19.6, 4.2, 'leather', HIDE + 7, { soft: 5 });
  k.part(2.2, 8.2, 2.4, 3.8, 18.4, 5.0, 'plaster', GLAZE + 5, { soft: 4 }); // left cyan wing
  k.part(12.2, 8.2, 2.4, 13.8, 18.4, 5.0, 'plaster', GLAZE + 5, { soft: 4 }); // right cyan wing
  k.part(4.8, 16.4, 4.0, 11.2, 18.4, 5.2, 'plaster', GLAZE + 5, { soft: 6 }); // headrest pillow
  k.part(4.4, 8.8, 4.0, 11.6, 11.0, 5.0, 'plaster', GLAZE + 2, { soft: 6 }); // red lumbar pillow accent
}

function buildBilliardsTable(k: Kit, mask: number) {
  const R = (mask & 1) !== 0, L = (mask & 2) !== 0, F = (mask & 4) !== 0, B = (mask & 8) !== 0;
  const wood = FINISH + 4; // rich dark walnut wood rails & legs
  const rail = 1.6;
  const x0 = L ? 0 : 0.4, x1 = R ? 16 : 15.6, z0 = B ? 0 : 0.4, z1 = F ? 16 : 15.6;

  // Solid apron & slate table bed
  k.part(x0 + (L ? 0 : 0.6), 9.4, z0 + (B ? 0 : 0.6), x1 - (R ? 0 : 0.6), 12.2, z1 - (F ? 0 : 0.6), 'fine_wood', wood, { grain: 0 });
  // Lush green baize playing felt
  k.part(L ? 0 : rail, 12.1, B ? 0 : rail, R ? 16 : 16 - rail, 12.8, F ? 16 : 16 - rail, 'weave', DYED + 4, { soft: 1 });

  // Raised wooden cushion rails ONLY on outer edges, plus green cushion bumpers
  if (!B) {
    k.part(x0, 12.0, z0, x1, 13.7, rail, 'fine_wood', wood, { soft: 2, grain: 0 });
    k.part(L ? 0 : rail, 12.6, rail, R ? 16 : 16 - rail, 13.4, rail + 0.5, 'weave', DYED + 4);
  }
  if (!F) {
    k.part(x0, 12.0, 16 - rail, x1, 13.7, z1, 'fine_wood', wood, { soft: 2, grain: 0 });
    k.part(L ? 0 : rail, 12.6, 16 - rail - 0.5, R ? 16 : 16 - rail, 13.4, 16 - rail, 'weave', DYED + 4);
  }
  if (!L) {
    k.part(x0, 12.0, z0, rail, 13.7, z1, 'fine_wood', wood, { soft: 2, grain: 2 });
    k.part(rail, 12.6, B ? 0 : rail, rail + 0.5, 13.4, F ? 16 : 16 - rail, 'weave', DYED + 4);
  }
  if (!R) {
    k.part(16 - rail, 12.0, z0, x1, 13.7, z1, 'fine_wood', wood, { soft: 2, grain: 2 });
    k.part(16 - rail - 0.5, 12.6, B ? 0 : rail, 16 - rail, 13.4, F ? 16 : 16 - rail, 'weave', DYED + 4);
  }

  // Carved walnut legs & dark corner pockets ONLY on outer corners
  const corners = [
    [2.0, 2.0, !L && !B],
    [14.0, 2.0, !R && !B],
    [2.0, 14.0, !L && !F],
    [14.0, 14.0, !R && !F],
  ] as const;
  for (const [cx, cz, isCorner] of corners) {
    if (!isCorner) continue;
    k.lathe(cx, cz, [[0, 1.0], [1.4, 1.35], [4.0, 1.0], [7.2, 1.35], [9.6, 1.45]], 'fine_wood', wood, 10);
    // Dark circular corner pocket + brass corner trim
    const px = cx < 8 ? 1.5 : 14.5, pz = cz < 8 ? 1.5 : 14.5;
    k.lathe(px, pz, [[12.6, 1.15], [13.85, 1.15]], 'plaster', SHELLAC, 10);
  }

  // Billiard balls & cue stick (placed cleanly so multi-block tables get a cue ball on one end and colored rack on the other!)
  const ball = (x: number, z: number, tint: number) => k.lathe(x, z, [[12.8, 0.3], [13.15, 0.58], [13.55, 0.58], [13.9, 0.25]], 'plaster', tint, 8);
  if (!L && !B) {
    // White cue ball + wooden cue stick resting on the rail
    ball(8.4, 8.6, LIME);
    k.rod([2.4, 13.95, 1.0], [14.8, 13.95, 1.0], 0.26, 'fine_wood', FINISH + 1, 6, { thin: 0.65 });
  } else if (!R && !F) {
    // Colorful racked billiard balls (red, yellow, blue, black 8-ball, rose)
    ball(6.2, 7.6, WRAPPER);
    ball(7.5, 6.8, GLAZE + 1);
    ball(7.5, 8.4, GLAZE + 6);
    ball(8.8, 6.0, GLAZE + 3);
    ball(8.8, 7.6, SHELLAC); // 8-ball!
    ball(8.8, 9.2, GLAZE + 5);
  } else if (mask === 0) {
    // Standalone 1x1 preview / icon shows full rack + white cue ball + cue stick
    ball(5.0, 8.0, LIME);
    ball(9.2, 8.0, WRAPPER);
    ball(10.5, 7.2, GLAZE + 1);
    ball(10.5, 8.8, SHELLAC);
    ball(11.8, 8.0, GLAZE + 6);
    k.rod([2.2, 13.95, 1.0], [13.8, 13.95, 1.0], 0.26, 'fine_wood', FINISH + 1, 6, { thin: 0.65 });
  }
}

function buildGameConsole(k: Kit) {
  // Sleek white-and-black vertical next-gen console + glowing blue light bar + wireless controller
  k.metal(2.6, 0, 4.4, 7.8, 0.7, 9.6, STEEL); // base stand
  k.part(3.6, 0.7, 4.8, 6.8, 10.6, 9.2, 'plaster', SHELLAC, { soft: 2 }); // glossy black core
  k.part(3.0, 0.7, 4.4, 3.8, 11.2, 9.6, 'plaster', GLAZE, { soft: 4 }); // curved white left wing
  k.part(6.6, 0.7, 4.4, 7.4, 11.2, 9.6, 'plaster', GLAZE, { soft: 4 }); // curved white right wing
  k.part(3.75, 2.0, 9.1, 4.15, 9.6, 9.35, 'crystal', 0, { glow: 4 }); // glowing blue LED strip
  k.part(6.25, 2.0, 9.1, 6.65, 9.6, 9.35, 'crystal', 0, { glow: 4 }); // glowing blue LED strip
  // Wireless gamepad controller beside it
  k.part(9.2, 0.2, 7.4, 13.8, 1.4, 10.0, 'plaster', GLAZE, { soft: 4 });
  k.part(9.0, 0.1, 9.4, 10.5, 1.2, 11.8, 'plaster', GLAZE, { soft: 4 });
  k.part(12.5, 0.1, 9.4, 14.0, 1.2, 11.8, 'plaster', GLAZE, { soft: 4 });
  k.part(10.5, 1.2, 7.8, 12.5, 1.55, 9.2, 'plaster', SHELLAC); // touchpad
  k.part(10.6, 1.45, 7.6, 12.4, 1.62, 7.9, 'crystal', 0, { glow: 4 }); // controller light bar
}

function buildTvCabinet(k: Kit, mask: number) {
  const R = (mask & 1) !== 0, L = (mask & 2) !== 0;
  const x0 = L ? 0 : 0.4, x1 = R ? 16 : 15.6;
  // Modern low white media console with dark recessed shelf & chrome legs
  if (!L) { k.metal(1.2, 0, 2.0, 2.2, 1.8, 3.0, CHROME); k.metal(1.2, 0, 12.0, 2.2, 1.8, 13.0, CHROME); }
  if (!R) { k.metal(13.8, 0, 2.0, 14.8, 1.8, 3.0, CHROME); k.metal(13.8, 0, 12.0, 14.8, 1.8, 13.0, CHROME); }
  k.part(x0, 1.8, 1.2, x1, 3.0, 13.8, 'plaster', GLAZE, { soft: 2 }); // lower plinth
  k.part(x0, 7.8, 1.2, x1, 9.0, 13.8, 'plaster', GLAZE, { soft: 2 }); // crisp white top surface (y=9 -> rests!)
  k.part(x0, 3.0, 1.2, x1, 7.8, 2.6, 'plaster', GLAZE); // back panel
  if (!L) k.part(x0, 3.0, 1.2, x0 + 1.2, 7.8, 13.8, 'plaster', GLAZE);
  if (!R) k.part(x1 - 1.2, 3.0, 1.2, x1, 7.8, 13.8, 'plaster', GLAZE);
  // Dark interior media shelf & sleek drawers
  k.part(L ? 0 : 1.6, 3.0, 2.6, R ? 16 : 14.4, 5.4, 13.6, 'fine_wood', FINISH + 7, { soft: 1 });
  k.metal(L ? 4 : 5, 4.1, 13.5, R ? 12 : 11, 4.5, 14.0, CHROME); // sleek handle
  k.part(L ? 0 : 2.2, 5.5, 4.2, R ? 16 : 13.8, 6.8, 12.4, 'plaster', SHELLAC); // dark set-top media box
  k.part(7.2, 6.0, 12.35, 8.8, 6.4, 12.55, 'crystal', 0, { glow: 4 }); // media LED
}

function buildSunLounger(k: Kit) {
  // Crisp white poolside sun lounger with reclined backrest (seen at Helix's backyard pool!)
  const w = FINISH + 1; // pale birch frame
  for (const [x, z] of [[2.2, 1.6], [13.8, 1.6], [2.2, 14.0], [13.8, 14.0]] as const) {
    k.part(x - 0.6, 0, z - 0.6, x + 0.6, 4.4, z + 0.6, 'fine_wood', w);
  }
  k.part(1.8, 4.0, 1.0, 14.2, 5.0, 15.2, 'fine_wood', w, { soft: 1 }); // deck frame
  k.part(2.2, 5.0, 5.6, 13.8, 6.4, 15.0, 'plaster', LIME, { soft: 5 }); // crisp white lower mattress
  // Reclined angled backrest + rolled cushion
  k.group([1, 0, 0, 0, 0, 0.82, -0.57, 5.4, 0, 0.57, 0.82, 5.6], () => {
    k.part(2.0, 0, -5.8, 14.0, 1.1, 0.4, 'fine_wood', w, { soft: 1 });
    k.part(2.3, 1.1, -5.4, 13.7, 2.4, 0.2, 'plaster', LIME, { soft: 5 });
    k.part(3.8, 2.3, -4.8, 12.2, 3.6, -2.8, 'plaster', GLAZE + 5, { soft: 6 }); // aqua headrest pillow
  });
}

// ------------------------------------------------------------------ gym equipment builders (facing +z)

/** Draws a massive loaded Olympic barbell centered along X at (y, z) with triple-stacked bumper plates & chrome collars. */
function olympicBarbell(k: Kit, cy: number, cz: number, span = 5.2) {
  const xL = -span, xR = 16 + span;
  // Gleaming chrome Olympic shaft + dark knurled grip bands + inner sleeves
  k.rod([xL, cy, cz], [xR, cy, cz], 0.42, 'metal', CHROME, 10);
  k.rod([3.4, cy, cz], [6.2, cy, cz], 0.46, 'metal', STEEL, 8);
  k.rod([9.8, cy, cz], [12.6, cy, cz], 0.46, 'metal', STEEL, 8);
  for (const s of [-1, 1]) {
    const cx = (off: number) => (s < 0 ? 0.6 - off : 15.4 + off);
    const plate = (off: number, thick: number, r: number, tint: number) => {
      const a = cx(off), b = cx(off + thick);
      k.rod([a, cy, cz], [b, cy, cz], r, 'plaster', tint, 12);
      k.rod([a - s * 0.06, cy, cz], [b + s * 0.06, cy, cz], r * 0.34, 'metal', CHROME, 8);
    };
    // Chrome sleeve flange + 45 lb black, 35 lb red, 25 lb cyan competition bumper plates + locking collar
    k.rod([cx(-0.5), cy, cz], [cx(0.2), cy, cz], 0.85, 'metal', CHROME, 8);
    plate(0.3, 1.1, 3.35, SHELLAC); // 45 lb heavy black bumper plate
    plate(1.55, 0.95, 2.85, WRAPPER); // 35 lb crimson competition plate
    plate(2.65, 0.85, 2.3, GLAZE + 5); // 25 lb cyan plate
    k.rod([cx(3.65), cy, cz], [cx(4.25), cy, cz], 0.78, 'metal', CHROME, 8); // spring collar
  }
}

function buildBenchPress(k: Kit) {
  // Heavy-duty black steel Olympic Bench Press with twin J-hook uprights & massive racked barbell!
  k.part(1.6, 0, 1.0, 14.4, 1.1, 3.2, 'plaster', SHELLAC, { soft: 1 }); // rear base crossbar
  k.part(5.0, 0, 13.4, 11.0, 1.1, 15.4, 'plaster', SHELLAC, { soft: 1 }); // front foot bar
  k.part(7.1, 0.9, 2.6, 8.9, 2.2, 14.2, 'plaster', SHELLAC); // heavy steel spine beam
  k.part(7.2, 2.0, 12.6, 8.8, 5.8, 14.2, 'plaster', SHELLAC); // front bench post
  k.part(7.2, 2.0, 2.8, 8.8, 5.8, 4.4, 'plaster', SHELLAC); // rear bench post
  // Thick padded leather weight bench cushion + crimson racing trim stripes
  k.part(4.8, 5.6, 1.4, 11.2, 7.5, 15.2, 'leather', HIDE + 7, { soft: 5 });
  k.part(4.5, 5.8, 1.8, 5.1, 7.2, 14.8, 'plaster', WRAPPER, { soft: 3 });
  k.part(10.9, 5.8, 1.8, 11.5, 7.2, 14.8, 'plaster', WRAPPER, { soft: 3 });
  // Twin upright barbell rack posts & chrome J-hooks behind head
  for (const ux of [2.0, 12.6]) {
    k.part(ux, 1.0, 1.6, ux + 1.4, 14.8, 3.0, 'plaster', SHELLAC, { soft: 1 });
    k.rod([ux + 0.7, 1.2, 4.2], [ux + 0.7, 6.2, 2.4], 0.45, 'metal', STEEL, 6); // angled stabilizer brace
    k.metal(ux + 0.1, 12.6, 2.8, ux + 1.3, 13.4, 4.2, CHROME); // J-hook lower cradle
    k.metal(ux + 0.1, 13.0, 3.8, ux + 1.3, 14.4, 4.3, CHROME); // J-hook front lip
  }
  k.metal(3.4, 3.4, 2.0, 12.6, 4.4, 2.8, STEEL); // lower rack crossbrace
  // Big loaded Olympic barbell resting solidly in the J-hooks!
  olympicBarbell(k, 13.9, 3.3, 5.2);
}

function buildDumbbellRack(k: Kit) {
  // Sleek 2-tier heavy-duty steel A-frame Dumbbell Rack loaded with 6 hexagonal cast-iron dumbbells!
  for (const sx of [1.0, 13.8]) {
    k.part(sx, 0, 2.2, sx + 1.2, 1.2, 13.8, 'plaster', SHELLAC); // rubberized base rails
    k.rod([sx + 0.6, 1.0, 3.2], [sx + 0.6, 12.2, 5.8], 0.65, 'plaster', SHELLAC, 6); // back upright
    k.rod([sx + 0.6, 1.0, 12.8], [sx + 0.6, 11.4, 6.2], 0.65, 'plaster', SHELLAC, 6); // front angled leg
    k.part(sx + 0.2, 2.4, 5.4, sx + 1.0, 10.6, 6.0, 'plaster', GLAZE + 5); // cyan gym accent stripe
  }
  // Lower & upper steel dumbbell trays
  k.metal(1.6, 4.4, 7.6, 14.4, 5.2, 12.4, STEEL);
  k.metal(1.6, 9.8, 3.6, 14.4, 10.6, 8.2, STEEL);
  k.part(1.6, 4.6, 12.0, 14.4, 5.7, 12.6, 'plaster', SHELLAC); // front lip
  k.part(1.6, 10.0, 7.8, 14.4, 11.1, 8.4, 'plaster', SHELLAC); // upper lip

  // Helper drawing a hexagonal cast-iron dumbbell oriented front-to-back along Z
  const bell = (cx: number, cy: number, cz: number, r: number, band: number) => {
    k.rod([cx, cy, cz - 2.1], [cx, cy, cz + 2.1], 0.34, 'metal', CHROME, 8); // knurled chrome handle
    k.rod([cx, cy, cz - 2.3], [cx, cy, cz - 1.1], r, 'plaster', SHELLAC, 6); // rear hex iron weight
    k.rod([cx, cy, cz + 1.1], [cx, cy, cz + 2.3], r, 'plaster', SHELLAC, 6); // front hex iron weight
    k.rod([cx, cy, cz - 1.15], [cx, cy, cz - 0.9], r * 0.82, 'plaster', band, 6); // weight color ring
    k.rod([cx, cy, cz + 0.9], [cx, cy, cz + 1.15], r * 0.82, 'plaster', band, 6);
  };
  // Upper tier: 3 light/medium dumbbells (15 lb, 20 lb, 25 lb)
  bell(3.9, 11.8, 5.8, 1.2, GLAZE + 5);
  bell(8.0, 11.9, 5.8, 1.35, GLAZE + 5);
  bell(12.1, 12.0, 5.8, 1.45, WRAPPER);
  // Lower tier: 3 heavy cast-iron dumbbells (40 lb, 50 lb, 60 lb)
  bell(3.9, 6.7, 10.0, 1.55, WRAPPER);
  bell(8.0, 6.8, 10.0, 1.68, WRAPPER);
  bell(12.1, 6.9, 10.0, 1.78, GOLD);
}

function buildLoadedBarbell(k: Kit) {
  // Low charcoal rubber lifting pad + cradles + massive floor Olympic Deadlift Barbell!
  k.part(0.6, 0, 3.0, 15.4, 0.5, 13.0, 'plaster', NERO, { soft: 1 });
  k.part(1.0, 0.45, 3.4, 15.0, 0.6, 4.0, 'plaster', WRAPPER);
  k.part(1.0, 0.45, 12.0, 15.0, 0.6, 12.6, 'plaster', WRAPPER);
  // Rubber plate chocks keeping the heavy floor barbell tidy
  k.part(0.4, 0.5, 5.4, 2.2, 1.3, 10.6, 'plaster', SHELLAC);
  k.part(13.8, 0.5, 5.4, 15.6, 1.3, 10.6, 'plaster', SHELLAC);
  // Big loaded Olympic barbell right on the mat (plates sit flush at y = 0.5..7.2!)
  olympicBarbell(k, 3.85, 8.0, 5.2);
}

function buildKettlebellSet(k: Kit) {
  // Rubber gym mat holding 3 graduated cast-iron Kettlebells + vertical Olympic Weight-Plate Stack!
  k.part(0.8, 0, 1.2, 15.2, 0.5, 14.8, 'plaster', NERO, { soft: 1 });
  // Rear vertical chrome weight-plate tree with 3 stacked bumper plates
  k.lathe(8.0, 4.4, [[0.5, 3.2], [1.7, 3.2]], 'plaster', SHELLAC, 12); // bottom 45 lb plate
  k.lathe(8.0, 4.4, [[1.75, 2.6], [2.8, 2.6]], 'plaster', WRAPPER, 12); // middle 35 lb red plate
  k.lathe(8.0, 4.4, [[2.85, 2.05], [3.8, 2.05]], 'plaster', GLAZE + 5, 12); // top 25 lb cyan plate
  k.lathe(8.0, 4.4, [[0.5, 0.55], [7.2, 0.55]], 'metal', CHROME, 10); // center chrome spindle

  // 3 graduated cast-iron kettlebells across the front (12 kg cyan, 20 kg red, 32 kg black)
  const kb = (cx: number, cz: number, r: number, band: number) => {
    const h = r * 1.9;
    k.lathe(cx, cz, [[0.5, r * 0.65], [0.5 + h * 0.35, r], [0.5 + h * 0.72, r * 0.96], [0.5 + h, r * 0.55]], 'plaster', SHELLAC, 10);
    // Arched steel kettlebell handle + color-coded weight band
    const top = 0.5 + h + r * 0.85, hw = r * 0.72;
    k.rod([cx - hw * 0.85, 0.5 + h * 0.8, cz], [cx - hw, top, cz], 0.28, 'metal', STEEL, 6);
    k.rod([cx + hw * 0.85, 0.5 + h * 0.8, cz], [cx + hw, top, cz], 0.28, 'metal', STEEL, 6);
    k.rod([cx - hw, top, cz], [cx + hw, top, cz], 0.32, 'plaster', band, 6);
  };
  kb(3.5, 10.6, 1.55, GLAZE + 5);
  kb(8.0, 10.6, 1.95, WRAPPER);
  kb(12.6, 10.6, 2.3, GOLD);
}

// ------------------------------------------------------------------ single-block toy builders (facing +z)

function buildTeddyBear(k: Kit) {
  // Adorable sitting caramel plush teddy bear with cream tummy, paws, snout, button eyes & red bow tie!
  const fur = FINISH + 3, cream = FINISH + 1;
  // Plump rounded torso + soft cream belly patch
  k.part(4.2, 0.2, 4.4, 11.8, 7.6, 10.4, 'weave', fur, { soft: 6 });
  k.part(5.5, 1.4, 9.9, 10.5, 6.2, 10.8, 'weave', cream, { soft: 5 });
  // Sitting outstretched teddy legs + light paw pads
  for (const [x0, x1] of [[3.2, 6.4], [9.6, 12.8]] as const) {
    k.part(x0, 0, 8.8, x1, 3.4, 14.0, 'weave', fur, { soft: 5 });
    k.part(x0 + 0.5, 0.6, 13.7, x1 - 0.5, 2.8, 14.3, 'weave', cream, { soft: 4 });
  }
  // Cute stubby outstretched arms
  k.part(2.2, 3.8, 6.2, 4.8, 6.8, 10.8, 'weave', fur, { soft: 5 });
  k.part(11.2, 3.8, 6.2, 13.8, 6.8, 10.8, 'weave', fur, { soft: 5 });
  // Bright red bow tie at the neck!
  k.part(5.8, 6.8, 10.0, 7.6, 8.2, 11.1, 'plaster', WRAPPER, { soft: 3 });
  k.part(8.4, 6.8, 10.0, 10.2, 8.2, 11.1, 'plaster', WRAPPER, { soft: 3 });
  k.part(7.3, 7.1, 10.2, 8.7, 7.9, 11.3, 'plaster', WRAPPER, { soft: 2 });
  // Big cuddly round head + ears + cream snout + glossy button eyes & nose
  k.part(4.4, 7.4, 4.4, 11.6, 13.8, 11.2, 'weave', fur, { soft: 6 });
  for (const [ex0, ex1] of [[3.4, 6.2], [9.8, 12.6]] as const) {
    k.part(ex0, 12.4, 6.2, ex1, 15.0, 8.6, 'weave', fur, { soft: 5 });
    k.part(ex0 + 0.6, 12.9, 8.3, ex1 - 0.6, 14.4, 8.9, 'weave', cream, { soft: 4 });
  }
  k.part(6.2, 8.2, 10.8, 9.8, 10.4, 12.6, 'weave', cream, { soft: 5 }); // snout
  k.part(7.3, 9.4, 12.3, 8.7, 10.3, 13.1, 'plaster', SHELLAC, { soft: 3 }); // button nose
  k.part(5.5, 10.6, 10.9, 6.6, 11.7, 11.6, 'plaster', SHELLAC, { soft: 3 }); // left eye
  k.part(9.4, 10.6, 10.9, 10.5, 11.7, 11.6, 'plaster', SHELLAC, { soft: 3 }); // right eye
}

function buildToyRobot(k: Kit) {
  // Classic retro tin toy robot in cobalt blue, crimson, chrome & glowing cyan visor eyes!
  for (const [lx0, lx1] of [[4.2, 7.0], [9.0, 11.8]] as const) {
    k.part(lx0 - 0.4, 0, 5.4, lx1 + 0.4, 1.8, 11.4, 'plaster', WRAPPER, { soft: 2 }); // red robot boots
    k.metal(lx0 + 0.4, 1.8, 6.6, lx1 - 0.4, 5.4, 9.4, CHROME); // metallic legs
  }
  // Boxy cobalt chest torso + control panel with glowing buttons & dial
  k.part(3.8, 5.2, 5.2, 12.2, 11.0, 10.8, 'plaster', GLAZE + 6, { soft: 2 });
  k.metal(4.8, 6.2, 10.6, 11.2, 9.8, 11.2, STEEL);
  k.part(5.4, 7.8, 11.1, 7.0, 9.2, 11.5, 'crystal', 0, { glow: 4 }); // glowing cyan meter
  k.part(7.6, 8.0, 11.1, 8.8, 9.0, 11.5, 'plaster', WRAPPER); // red button
  k.part(9.4, 8.0, 11.1, 10.6, 9.0, 11.5, 'plaster', GLAZE + 1); // yellow button
  k.part(5.6, 6.6, 11.1, 10.4, 7.2, 11.4, 'plaster', GLAZE + 4); // green status bar
  // Jointed arms with red shoulders & chrome pincer claws
  for (const [sx, ax] of [[2.2, 1.6], [12.2, 13.0]] as const) {
    k.part(sx, 8.8, 6.6, sx + 1.6, 10.8, 9.4, 'plaster', WRAPPER, { soft: 3 });
    k.metal(ax, 5.2, 7.2, ax + 1.4, 9.0, 8.8, CHROME);
    k.part(ax - 0.2, 4.2, 7.0, ax + 1.6, 5.4, 9.6, 'plaster', WRAPPER, { soft: 1 });
  }
  // Neck, boxy robot head, glowing cyan visor eyes & bobble antenna!
  k.metal(6.8, 10.8, 6.8, 9.2, 11.8, 9.2, STEEL);
  k.part(4.8, 11.6, 5.4, 11.2, 15.0, 10.6, 'metal', CHROME, { soft: 2 });
  k.part(5.4, 12.6, 10.45, 10.6, 14.0, 10.9, 'plaster', SHELLAC);
  k.part(5.8, 12.9, 10.8, 7.4, 13.7, 11.05, 'crystal', 0, { glow: 4 }); // left glowing eye
  k.part(8.6, 12.9, 10.8, 10.2, 13.7, 11.05, 'crystal', 0, { glow: 4 }); // right glowing eye
  k.rod([8.0, 15.0, 8.0], [8.0, 16.6, 8.0], 0.24, 'metal', CHROME, 6);
  k.lathe(8.0, 8.0, [[16.2, 0.7], [17.2, 0.7]], 'plaster', WRAPPER, 8); // red antenna tip
}

function buildToyRacecar(k: Kit) {
  // Sleek red RC turbo race car with white racing stripes, chrome rims, cockpit & spoiler!
  k.part(3.0, 1.4, 1.4, 13.0, 4.2, 14.8, 'plaster', WRAPPER, { soft: 3 }); // red aerodynamic body
  k.part(2.6, 1.0, 13.6, 13.4, 2.2, 15.4, 'plaster', SHELLAC, { soft: 1 }); // front splitter wing
  // Twin crisp white racing stripes along the hood & roof
  k.part(6.4, 4.1, 1.6, 7.5, 4.4, 14.6, 'plaster', LIME);
  k.part(8.5, 4.1, 1.6, 9.6, 4.4, 14.6, 'plaster', LIME);
  // Tinted cockpit canopy + red roof scoop
  k.part(4.4, 4.2, 4.8, 11.6, 6.8, 10.4, 'plaster', NERO, { soft: 4 });
  k.glass(4.3, 4.3, 4.7, 11.7, 6.7, 10.5);
  k.part(5.2, 6.6, 5.4, 10.8, 7.2, 8.6, 'plaster', WRAPPER, { soft: 2 });
  // Elevated rear spoiler wing
  k.part(3.6, 4.0, 1.8, 4.4, 6.8, 3.0, 'plaster', SHELLAC);
  k.part(11.6, 4.0, 1.8, 12.4, 6.8, 3.0, 'plaster', SHELLAC);
  k.part(2.2, 6.6, 1.0, 13.8, 7.5, 3.4, 'plaster', WRAPPER, { soft: 2 });
  // Glowing cyan headlights + red taillights
  k.part(3.6, 2.2, 14.6, 5.4, 3.4, 15.1, 'crystal', 0, { glow: 4 });
  k.part(10.6, 2.2, 14.6, 12.4, 3.4, 15.1, 'crystal', 0, { glow: 4 });
  k.part(3.6, 2.4, 1.1, 5.6, 3.4, 1.6, 'plaster', GLAZE + 1);
  k.part(10.4, 2.4, 1.1, 12.4, 3.4, 1.6, 'plaster', GLAZE + 1);
  // 4 chunky rubber racing wheels with shiny chrome rims + thin RC antenna!
  for (const wz of [3.8, 12.2]) {
    for (const [wx0, wx1] of [[1.4, 3.2], [12.8, 14.6]] as const) {
      k.rod([wx0, 2.0, wz], [wx1, 2.0, wz], 2.0, 'plaster', SHELLAC, 10);
      k.rod([wx0 - 0.1, 2.0, wz], [wx1 + 0.1, 2.0, wz], 1.0, 'metal', CHROME, 8);
    }
  }
  k.rod([5.2, 6.8, 5.6], [4.6, 12.4, 4.8], 0.16, 'metal', CHROME, 6);
}

function buildToyTrain(k: Kit) {
  // Brightly painted classic wooden steam train locomotive with yellow wheels & cotton steam puff!
  k.part(3.8, 1.8, 1.8, 12.2, 3.4, 14.2, 'plaster', SHELLAC, { soft: 1 }); // chassis base
  // Crimson engineer cab in rear + golden roof
  k.part(3.6, 3.4, 2.0, 12.4, 9.6, 7.2, 'plaster', WRAPPER, { soft: 2 });
  k.part(3.0, 9.6, 1.4, 13.0, 10.8, 7.8, 'plaster', GLAZE + 1, { soft: 3 }); // bright yellow cab roof
  k.glass(4.8, 5.8, 3.0, 11.2, 8.6, 6.4); // cab windows
  // Cobalt round locomotive boiler cylinder along Z!
  k.rod([8.0, 6.0, 7.0], [8.0, 6.0, 13.4], 2.7, 'plaster', GLAZE + 6, 10);
  k.rod([8.0, 6.0, 13.2], [8.0, 6.0, 14.0], 2.8, 'plaster', SHELLAC, 10); // smokebox front
  k.rod([8.0, 6.4, 13.9], [8.0, 6.4, 14.4], 1.1, 'plaster', GLAZE + 1, 8); // yellow headlight
  // Tall black smokestack + cute white steam puff!
  k.lathe(8.0, 11.8, [[8.0, 0.85], [11.2, 1.1], [12.2, 1.65]], 'plaster', SHELLAC, 10);
  k.part(6.8, 12.6, 10.4, 9.2, 14.6, 12.6, 'weave', LIME, { soft: 6 }); // puff of steam
  // Red front cowcatcher bumper + 4 bright yellow wooden wheels!
  k.part(4.2, 1.2, 14.0, 11.8, 3.0, 15.6, 'plaster', WRAPPER, { soft: 2 });
  for (const wz of [4.6, 11.2]) {
    const r = wz < 8 ? 2.3 : 1.8;
    for (const [wx0, wx1] of [[2.4, 3.8], [12.2, 13.6]] as const) {
      k.rod([wx0, r, wz], [wx1, r, wz], r, 'plaster', GLAZE + 1, 10);
      k.rod([wx0 - 0.1, r, wz], [wx1 + 0.1, r, wz], r * 0.42, 'plaster', WRAPPER, 8);
    }
  }
}

function buildToyBlocks(k: Kit) {
  // Playful cluster of colorful LEGO-style studded bricks + rainbow wooden ring stacker!
  const brick = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tint: number) => {
    k.part(x0, y0, z0, x1, y1, z1, 'plaster', tint, { soft: 1 });
    for (let sx = x0 + 1.1; sx <= x1 - 0.9; sx += 2.2) {
      for (let sz = z0 + 1.1; sz <= z1 - 0.9; sz += 2.2) {
        k.lathe(sx, sz, [[y1, 0.55], [y1 + 0.55, 0.55]], 'plaster', tint, 8);
      }
    }
  };
  // Stacked vibrant LEGO bricks on left/back
  brick(1.2, 0, 2.0, 8.2, 2.8, 7.0, WRAPPER); // red base brick
  brick(1.8, 2.8, 2.4, 6.8, 5.6, 6.8, GLAZE + 1); // yellow middle brick
  brick(3.4, 5.6, 2.8, 8.0, 8.4, 6.6, GLAZE + 6); // blue upper brick
  brick(4.4, 8.4, 3.4, 7.0, 10.8, 6.0, GLAZE + 4); // green top cube
  brick(1.4, 0, 8.8, 6.2, 2.6, 13.6, GLAZE + 5); // cyan brick in front
  brick(2.2, 2.6, 9.6, 5.4, 5.0, 12.8, GLAZE + 3); // pink top cube
  // Classic wooden rainbow ring stacker cone on right side!
  k.lathe(11.6, 9.2, [[0, 3.2], [0.9, 3.2]], 'fine_wood', FINISH + 1, 10);
  k.lathe(11.6, 9.2, [[0.9, 0.65], [9.4, 0.45]], 'fine_wood', FINISH + 1, 8);
  const rings: readonly [number, number, number][] = [[0.9, 2.9, WRAPPER], [2.4, 2.55, GLAZE + 1], [3.9, 2.2, GLAZE + 4], [5.4, 1.85, GLAZE + 5], [6.9, 1.5, GLAZE + 6]];
  for (const [ry, rr, tint] of rings) k.lathe(11.6, 9.2, [[ry, rr * 0.85], [ry + 0.75, rr], [ry + 1.45, rr * 0.85]], 'plaster', tint, 10);
  k.lathe(11.6, 9.2, [[8.4, 1.05], [9.6, 1.15], [10.4, 0.6]], 'plaster', GLAZE + 3, 10); // pink ball topper
}

function buildToyRocket(k: Kit) {
  // Retro red-and-white space rocket standing upright on 3 crimson tail fins with glowing cyan porthole!
  // Glowing booster exhaust base
  k.lathe(8.0, 8.0, [[0, 1.8], [1.4, 2.2]], 'plaster', GLAZE + 1, 10);
  // Crisp white streamlined rocket fuselage
  k.lathe(8.0, 8.0, [[1.4, 2.3], [4.5, 3.3], [8.5, 3.3], [11.6, 2.2]], 'plaster', LIME, 12);
  // Bold red nosecone & silver spire tip
  k.lathe(8.0, 8.0, [[11.6, 2.2], [14.6, 0.75], [15.4, 0.25]], 'plaster', WRAPPER, 12);
  k.rod([8.0, 15.2, 8.0], [8.0, 16.8, 8.0], 0.22, 'metal', CHROME, 6);
  // Bold red racing band around lower hull
  k.lathe(8.0, 8.0, [[3.2, 3.35], [4.6, 3.45]], 'plaster', WRAPPER, 12);
  // Round chrome-rimmed porthole window with glowing cyan glass
  k.rod([8.0, 7.6, 10.6], [8.0, 7.6, 11.4], 1.55, 'metal', CHROME, 10);
  k.rod([8.0, 7.6, 11.2], [8.0, 7.6, 11.65], 1.1, 'crystal', 0, 10);
  // 4 sweeping crimson rocket tail fins resting solidly on the base!
  for (const [fx0, fz0, fx1, fz1] of [[2.2, 7.4, 5.2, 8.6], [10.8, 7.4, 13.8, 8.6], [7.4, 2.2, 8.6, 5.2], [7.4, 10.8, 8.6, 13.8]] as const) {
    k.part(fx0, 0, fz0, fx1, 4.8, fz1, 'plaster', WRAPPER, { soft: 2 });
  }
}

// ------------------------------------------------------------------ two-block-tall piece builders (facing +z)

function buildModernFridge(k: Kit, up: boolean) {
  // Sleek white modern double-door refrigerator with stainless bar handles & ice/water dispenser (Helix's kitchen!)
  const body = (a: number, b: number, c: number, d: number, e: number, f: number, soft = 3) =>
    k.part(a, b, c, d, e, f, 'plaster', GLAZE, { soft });
  if (!up) {
    // Lower half: recessed dark plinth + pull-out freezer drawer + bottom of French doors
    k.metal(1.2, 0, 1.2, 14.8, 1.2, 12.8, STEEL);
    body(0.6, 1.2, 0.6, 15.4, 16, 12.4, 2); // main cabinet
    body(0.6, 1.4, 12.6, 15.4, 10.6, 14.4, 4); // wide bottom freezer drawer
    k.metal(4.0, 9.2, 14.4, 12.0, 9.8, 15.1, CHROME); // horizontal chrome freezer handle
    k.metal(0.8, 10.7, 12.4, 15.2, 11.0, 14.0, STEEL); // sleek dark seam between freezer & fridge
    // Lower part of French doors
    body(0.6, 11.1, 12.6, 7.85, 16, 14.4, 3);
    body(8.15, 11.1, 12.6, 15.4, 16, 14.4, 3);
    k.metal(7.85, 11.1, 12.4, 8.15, 16, 14.1, STEEL); // center vertical seam
    k.metal(6.7, 13.0, 14.4, 7.3, 16, 15.1, CHROME); // left vertical handle lower segment
    k.metal(8.7, 13.0, 14.4, 9.3, 16, 15.1, CHROME); // right vertical handle lower segment
  } else {
    // Upper half: French doors continuing seamlessly to y = 15.6 + water/ice dispenser on left door!
    body(0.6, 0, 0.6, 15.4, 15.4, 12.4, 2);
    body(0.6, 0, 12.6, 7.85, 15.4, 14.4, 3);
    body(8.15, 0, 12.6, 15.4, 15.4, 14.4, 3);
    k.metal(7.85, 0, 12.4, 8.15, 15.2, 14.1, STEEL);
    // Vertical brushed chrome bar handles
    k.metal(6.7, 0, 14.4, 7.3, 10.4, 15.1, CHROME);
    k.metal(8.7, 0, 14.4, 9.3, 10.4, 15.1, CHROME);
    // Recessed water & ice dispenser on left door with subtle glowing blue status bar
    k.metal(1.9, 3.2, 14.0, 5.5, 9.4, 14.55, STEEL);
    k.part(2.3, 3.8, 14.3, 5.1, 7.4, 14.62, 'plaster', SHELLAC);
    k.metal(3.3, 6.5, 14.2, 4.1, 7.3, 14.7, CHROME); // water spout
    k.part(2.4, 7.9, 14.5, 5.0, 8.8, 14.7, 'crystal', 0, { glow: 4 }); // glowing temp display
  }
}

function buildSpeakerTower(k: Kit, up: boolean) {
  // Helix's tall black studio speaker with dual bold red woofers (seen in 2Ml8YPYhRKU_1!)
  const woofer = (y: number, r: number) => {
    k.part(8 - r, y - r, 12.5, 8 + r, y + r, 13.5, 'plaster', WRAPPER, { soft: 4 }); // bold red woofer ring
    k.part(8 - r * 0.62, y - r * 0.62, 12.8, 8 + r * 0.62, y + r * 0.62, 13.7, 'plaster', SHELLAC, { soft: 4 }); // inner dark cone
    k.part(8 - r * 0.25, y - r * 0.25, 13.2, 8 + r * 0.25, y + r * 0.25, 13.9, 'plaster', WRAPPER, { soft: 3 }); // red center dust cap
  };
  if (!up) {
    k.metal(3.2, 0, 3.2, 12.8, 1.0, 12.8, STEEL); // solid rubber foot plinth
    k.part(2.8, 1.0, 2.8, 13.2, 16, 13.2, 'plaster', SHELLAC, { soft: 2 }); // matte black speaker tower
    k.part(4.4, 2.4, 12.7, 11.6, 3.8, 13.35, 'plaster', NERO); // bass reflex port
    woofer(9.4, 3.4); // lower red woofer!
  } else {
    k.part(2.8, 0, 2.8, 13.2, 14.8, 13.2, 'plaster', SHELLAC, { soft: 2 }); // upper cabinet
    woofer(4.6, 3.4); // upper red woofer!
    // Tweeter horn & subtle power LED at top
    k.part(5.2, 10.0, 12.6, 10.8, 12.8, 13.45, 'metal', STEEL, { soft: 2 });
    k.part(6.8, 10.8, 13.1, 9.2, 12.0, 13.6, 'plaster', WRAPPER);
    k.part(11.4, 13.4, 13.15, 12.2, 14.0, 13.35, 'crystal', 0, { glow: 4 });
  }
}

function buildArmorStand(k: Kit, up: boolean, tex: string, tint: number, trimTint: number, glow = 0) {
  // Wooden Minecraft-style armor display stand wearing full armor (exact row of 4 in Helix's villa!)
  const arm = (a: number, b: number, c: number, d: number, e: number, f: number, soft = 2) =>
    k.part(a, b, c, d, e, f, tex, tint, { soft, ...(glow ? { glow } : {}) });
  if (!up) {
    // Smooth stone baseplate
    k.part(2.0, 0, 2.0, 14.0, 1.4, 14.0, 'ashlar', 0, { soft: 1 });
    // Wooden legs of the stand
    k.part(5.0, 1.4, 7.2, 6.6, 12.4, 8.8, 'fine_wood', FINISH);
    k.part(9.4, 1.4, 7.2, 11.0, 12.4, 8.8, 'fine_wood', FINISH);
    // Boots (y = 1.4..6.6)
    arm(4.0, 1.4, 5.4, 7.4, 6.4, 10.6);
    arm(8.6, 1.4, 5.4, 12.0, 6.4, 10.6);
    // Leggings (y = 6.6..15.2)
    arm(4.2, 6.6, 5.8, 7.5, 14.6, 10.2);
    arm(8.5, 6.6, 5.8, 11.8, 14.6, 10.2);
    arm(4.2, 13.2, 5.6, 11.8, 16.0, 10.4); // waist & belt
    k.part(4.1, 14.4, 5.5, 11.9, 15.6, 10.5, 'leather', HIDE + 7);
    k.metal(7.2, 14.3, 10.35, 8.8, 15.7, 10.8, trimTint); // buckle
  } else {
    // Wooden spine & shoulder crossbar
    k.part(7.1, 0, 7.1, 8.9, 11.4, 8.9, 'fine_wood', FINISH);
    k.part(2.4, 7.6, 7.2, 13.6, 9.2, 8.8, 'fine_wood', FINISH);
    // Chestplate torso (y = 0..9.6)
    arm(4.0, 0, 5.2, 12.0, 9.6, 10.8, 3);
    // Padded pauldrons & sleeves
    arm(1.6, 3.2, 5.8, 4.2, 9.8, 10.2, 3);
    arm(11.8, 3.2, 5.8, 14.4, 9.8, 10.2, 3);
    // Front breastplate ridge
    k.part(5.4, 2.2, 10.5, 10.6, 8.2, 11.2, tex, trimTint, { soft: 2, ...(glow ? { glow } : {}) });
    // Helmet on top (y = 9.8..15.8)
    arm(4.6, 9.8, 4.8, 11.4, 15.8, 11.2, 3);
    // Dark visor slit & noseguard
    k.part(5.4, 11.4, 10.9, 10.6, 13.4, 11.35, 'plaster', SHELLAC);
    arm(7.4, 11.2, 11.0, 8.6, 14.0, 11.6, 1);
  }
}

function buildSquatRack(k: Kit, up: boolean) {
  // Two-block-tall Heavy Olympic Power Cage / Squat Rack with loaded squat barbell, weight horns & pull-up bar!
  const posts: readonly [number, number][] = [[1.4, 1.6], [13.2, 1.6], [1.4, 13.0], [13.2, 13.0]];
  if (!up) {
    // Charcoal rubber floor deck + steel base rails
    k.part(0.6, 0, 0.6, 15.4, 0.6, 15.4, 'plaster', NERO, { soft: 1 });
    k.part(1.2, 0.6, 1.4, 2.8, 1.8, 14.6, 'plaster', SHELLAC);
    k.part(13.2, 0.6, 1.4, 14.8, 1.8, 14.6, 'plaster', SHELLAC);
    k.part(1.2, 0.6, 1.4, 14.8, 1.8, 2.8, 'plaster', SHELLAC);
    for (const [px, pz] of posts) k.part(px, 1.4, pz, px + 1.4, 16.0, pz + 1.4, 'plaster', SHELLAC);
    // Horizontal chrome safety spotter bars on left & right sides
    k.rod([2.1, 11.6, 2.2], [2.1, 11.6, 13.8], 0.42, 'metal', CHROME, 8);
    k.rod([13.9, 11.6, 2.2], [13.9, 11.6, 13.8], 0.42, 'metal', CHROME, 8);
    // Rear weight-plate storage horns loaded with spare 45 lb & 25 lb bumper plates!
    for (const [hx, dir] of [[1.4, -1], [14.6, 1]] as const) {
      k.rod([hx, 6.2, 2.3], [hx + dir * 2.6, 6.2, 2.3], 0.35, 'metal', CHROME, 8);
      k.rod([hx + dir * 0.4, 6.2, 2.3], [hx + dir * 1.4, 6.2, 2.3], 2.7, 'plaster', SHELLAC, 10);
      k.rod([hx + dir * 1.55, 6.2, 2.3], [hx + dir * 2.3, 6.2, 2.3], 2.15, 'plaster', WRAPPER, 10);
    }
  } else {
    // Upper steel uprights & top connecting crossbeams
    for (const [px, pz] of posts) k.part(px, 0, pz, px + 1.4, 15.0, pz + 1.4, 'plaster', SHELLAC);
    k.part(1.4, 13.8, 1.6, 2.8, 15.2, 14.4, 'plaster', SHELLAC);
    k.part(13.2, 13.8, 1.6, 14.6, 15.2, 14.4, 'plaster', SHELLAC);
    k.part(1.4, 13.8, 1.6, 14.6, 15.2, 3.0, 'plaster', SHELLAC);
    k.part(2.8, 14.2, 1.8, 13.2, 15.0, 2.8, 'plaster', GLAZE + 5); // cyan top accent stripe
    // High chrome Pull-Up / Chin-Up Bar across the front top!
    k.rod([2.0, 14.4, 13.7], [14.0, 14.4, 13.7], 0.38, 'metal', CHROME, 8);
    k.rod([4.0, 14.4, 13.7], [6.2, 14.4, 13.7], 0.48, 'plaster', SHELLAC, 8);
    k.rod([9.8, 14.4, 13.7], [12.0, 14.4, 13.7], 0.48, 'plaster', SHELLAC, 8);
    // Chrome J-hooks on the front uprights holding a HUGE loaded Olympic Squat Barbell!
    for (const jx of [1.5, 13.3]) {
      k.metal(jx, 5.2, 14.2, jx + 1.2, 6.0, 15.5, CHROME);
      k.metal(jx, 5.6, 15.1, jx + 1.2, 6.9, 15.6, CHROME);
    }
    olympicBarbell(k, 6.5, 14.7, 5.2);
  }
}

function buildClawMachine(k: Kit, up: boolean) {
  // Two-block-tall Neon Arcade Claw Machine stuffed with colorful plushies, prizes & chrome 3-prong claw!
  if (!up) {
    // Vibrant pink & cobalt arcade cabinet base + prize chute + joystick control shelf
    k.part(0.8, 0, 0.8, 15.2, 16.0, 13.6, 'plaster', GLAZE + 3, { soft: 2 }); // bright arcade pink cabinet
    k.part(1.4, 1.2, 13.4, 14.6, 11.2, 14.1, 'plaster', GLAZE + 6, { soft: 2 }); // cobalt front panel
    // Prize drop chute & coin door
    k.part(2.2, 2.2, 13.8, 7.8, 8.0, 14.4, 'plaster', SHELLAC, { soft: 1 });
    k.glass(2.6, 2.8, 14.2, 7.4, 7.4, 14.55); // clear prize flap
    k.metal(9.6, 4.4, 13.9, 13.4, 8.4, 14.5, STEEL); // coin mechanism
    k.part(10.6, 6.4, 14.4, 12.4, 7.4, 14.65, 'crystal', 0, { glow: 4 }); // glowing coin slot
    // Front arcade control deck with red ball-top joystick & glowing grab button!
    k.part(1.0, 11.4, 13.2, 15.0, 13.2, 15.6, 'plaster', GLAZE + 1, { soft: 2 });
    k.rod([4.8, 13.2, 14.4], [4.8, 14.8, 14.4], 0.28, 'metal', CHROME, 6);
    k.lathe(4.8, 14.4, [[14.4, 0.75], [15.6, 0.75]], 'plaster', WRAPPER, 8); // red arcade joystick ball
    k.lathe(10.4, 14.4, [[13.2, 0.9], [13.85, 0.9]], 'crystal', 0, 8); // glowing cyan GRAB button!
  } else {
    // Upper glass showcase chamber framed by bright pink/gold corner posts + glowing top marquee!
    for (const [px, pz] of [[0.8, 0.8], [13.8, 0.8], [0.8, 12.6], [13.8, 12.6]] as const) {
      k.part(px, 0, pz, px + 1.4, 12.4, pz + 1.4, 'plaster', GLAZE + 3);
    }
    k.part(0.8, 12.2, 0.8, 15.2, 15.8, 14.2, 'plaster', GLAZE + 3, { soft: 2 }); // bright top header box
    k.part(2.2, 12.8, 14.0, 13.8, 15.0, 14.5, 'crystal', 0, { glow: 4 }); // glowing neon cyan marquee!
    // Clear 4-sided glass display panels
    k.glass(2.2, 0, 13.2, 13.8, 12.2, 13.8); // front glass
    k.glass(2.2, 0, 1.0, 13.8, 12.2, 1.6); // back glass
    k.glass(1.0, 0, 2.2, 1.6, 12.2, 12.6); // left glass
    k.glass(14.4, 0, 2.2, 15.0, 12.2, 12.6); // right glass
    // Pile of colorful plushies & toy prizes inside the glass case!
    k.part(2.4, 0.2, 2.4, 13.6, 1.2, 12.4, 'plaster', LIME); // bright prize floor
    const prizes: readonly [number, number, number, number][] = [
      [4.2, 2.2, 5.2, FINISH + 3], [7.6, 2.4, 4.4, WRAPPER], [11.2, 2.2, 5.6, GLAZE + 5],
      [5.4, 2.0, 9.6, GLAZE + 1], [9.4, 2.4, 9.2, GLAZE + 3], [11.6, 2.0, 9.8, GLAZE + 4],
      [6.4, 4.0, 6.8, GLAZE + 6], [9.8, 3.8, 6.4, FINISH + 3],
    ];
    for (const [px, py, pz, tint] of prizes) {
      k.part(px - 1.3, py - 1.1, pz - 1.3, px + 1.3, py + 1.1, pz + 1.3, 'weave', tint, { soft: 6 });
    }
    // Overhead chrome gantry rail & dangling 3-prong mechanical arcade claw!
    k.rod([2.0, 11.4, 7.6], [14.0, 11.4, 7.6], 0.35, 'metal', CHROME, 6);
    k.rod([8.0, 11.4, 7.6], [8.0, 8.2, 7.6], 0.22, 'metal', STEEL, 6);
    k.lathe(8.0, 7.6, [[7.4, 0.9], [8.4, 0.9]], 'metal', CHROME, 8);
    k.rod([8.0, 7.6, 7.6], [6.4, 5.6, 7.6], 0.22, 'metal', CHROME, 6);
    k.rod([8.0, 7.6, 7.6], [9.6, 5.6, 7.6], 0.22, 'metal', CHROME, 6);
    k.rod([8.0, 7.6, 7.6], [8.0, 5.6, 9.2], 0.22, 'metal', CHROME, 6);
  }
}

function buildToyShelf(k: Kit, up: boolean) {
  // Two-block-tall Bright Toy Store Display Shelving Unit PACKED with colorful boxed toys, plushies, cars & games!
  const frame = (y0: number, y1: number) => {
    k.part(0.4, y0, 1.0, 15.6, y1, 2.2, 'plaster', GLAZE); // crisp white backboard
    k.part(0.4, y0, 1.0, 1.4, y1, 13.4, 'plaster', GLAZE + 5); // bright sky-blue left upright
    k.part(14.6, y0, 1.0, 15.6, y1, 13.4, 'plaster', GLAZE + 5); // bright sky-blue right upright
  };
  const shelf = (y: number) => {
    k.part(1.0, y, 2.0, 15.0, y + 0.9, 13.6, 'plaster', GLAZE, { soft: 1 });
    k.part(1.0, y + 0.1, 13.4, 15.0, y + 0.8, 13.9, 'plaster', GLAZE + 1); // yellow price-tag strip
  };
  if (!up) {
    frame(0, 16.0);
    shelf(1.0);
    shelf(8.4);
    // Bottom tier: Big colorful toy boxes & board game stacks
    k.part(2.0, 1.9, 3.6, 6.2, 6.6, 11.4, 'plaster', WRAPPER, { soft: 2 }); // red LEGO box
    k.part(2.6, 3.0, 11.2, 5.6, 5.6, 11.6, 'plaster', GLAZE + 1); // yellow box art
    k.part(6.8, 1.9, 4.0, 10.6, 5.8, 11.6, 'plaster', GLAZE + 6, { soft: 2 }); // blue robot box
    k.part(7.4, 3.2, 11.4, 10.0, 5.0, 11.8, 'crystal', 0, { glow: 4 }); // glowing window front
    k.part(11.2, 1.9, 3.8, 14.2, 6.4, 11.4, 'plaster', GLAZE + 4, { soft: 2 }); // green dino/playset box
    // Second tier: Row of cute mini plushies & miniature race cars!
    k.part(2.2, 9.3, 4.8, 5.0, 13.2, 10.4, 'weave', FINISH + 3, { soft: 6 }); // plush bear
    k.part(5.8, 9.3, 4.6, 8.8, 13.6, 10.4, 'weave', GLAZE + 3, { soft: 6 }); // pink bunny plush
    k.part(9.6, 9.3, 4.4, 14.0, 11.6, 11.2, 'plaster', WRAPPER, { soft: 3 }); // red toy car
    k.part(10.2, 11.6, 5.6, 13.4, 13.0, 9.8, 'plaster', LIME, { soft: 2 });
  } else {
    frame(0, 15.2);
    k.part(0.4, 14.4, 1.0, 15.6, 15.6, 13.8, 'plaster', WRAPPER, { soft: 2 }); // bold red top canopy header
    shelf(0.6);
    shelf(7.6);
    // Third tier: Mini robots, wooden trains & stacked toy cubes!
    k.part(2.0, 1.5, 5.2, 4.8, 6.0, 9.8, 'plaster', GLAZE + 5, { soft: 2 }); // mini robot
    k.part(2.5, 4.6, 9.6, 4.3, 5.4, 10.0, 'crystal', 0, { glow: 4 });
    k.part(5.6, 1.5, 4.2, 9.8, 5.2, 11.2, 'plaster', GLAZE + 1, { soft: 2 }); // yellow truck box
    k.part(10.6, 1.5, 4.4, 14.0, 4.4, 10.8, 'plaster', GLAZE + 3, { soft: 2 }); // pink doll box
    k.part(11.0, 4.4, 5.2, 13.6, 6.6, 9.8, 'plaster', GLAZE + 6, { soft: 2 }); // stacked game box
    // Top tier: Plushie parade & rocket display!
    k.part(2.2, 8.5, 5.0, 5.2, 12.6, 10.2, 'weave', FINISH + 3, { soft: 6 }); // teddy
    k.part(6.0, 8.5, 4.8, 9.2, 13.0, 10.4, 'weave', GLAZE + 5, { soft: 6 }); // aqua plush
    k.lathe(12.2, 8.0, [[8.5, 1.6], [12.0, 1.4], [13.8, 0.3]], 'plaster', WRAPPER, 10); // toy rocket!
  }
}

// ------------------------------------------------------------------ hitboxes (in sixteenths, facing +z, rotated by physics.ts)

export type RawBox = readonly [number, number, number, number, number, number];

export function modernBounds(kind: number): readonly RawBox[] {
  switch (kind) {
    case 0: return [[0.6, 0, 1.6, 15.4, 11.4, 13.8]]; // desktop_pc
    case 1: return [[0, 0.4, 0, 16, 14.4, 3.0]]; // flat_tv
    case 2: return [[1.4, 0, 1.4, 14.6, 8.8, 12.5]]; // microwave
    case 3: return [[3.8, 0, 3.2, 12.2, 10.8, 12.4]]; // coffee_maker
    case 4: return [[2.2, 0, 2.0, 13.8, 16.0, 13.6]]; // gaming_chair
    case 5: return [[0, 0, 0, 16, 13.7, 16]]; // billiards_table
    case 6: return [[2.6, 0, 4.4, 14.0, 11.2, 11.8]]; // game_console
    case 7: return [[0.6, 0, 1.4, 15.4, 11.4, 13.8]]; // dual_monitor_pc
    case 8: return [[0, 0, 1.2, 16, 9.0, 14.0]]; // tv_cabinet
    case 9: return [[1.8, 0, 0.4, 14.2, 9.6, 15.2]]; // sun_lounger
    case 10: return [[1.6, 0, 1.0, 14.4, 15.0, 15.4]]; // bench_press
    case 11: return [[1.0, 0, 2.2, 15.0, 13.5, 13.8]]; // dumbbell_rack
    case 12: return [[0.4, 0, 3.0, 15.6, 7.4, 13.0]]; // loaded_barbell
    case 13: return [[0.8, 0, 1.2, 15.2, 7.2, 14.8]]; // kettlebell_set
    case 14: return [[2.2, 0, 4.4, 13.8, 15.0, 14.2]]; // teddy_bear
    case 15: return [[1.6, 0, 5.2, 14.4, 16.0, 11.4]]; // toy_robot
    case 16: return [[1.4, 0, 1.0, 14.6, 7.8, 15.4]]; // toy_racecar
    case 17: return [[2.4, 0, 1.4, 13.6, 14.6, 15.6]]; // toy_train
    case 18: return [[1.2, 0, 2.0, 14.8, 10.8, 13.6]]; // toy_blocks
    case 19: return [[2.2, 0, 2.2, 13.8, 16.0, 13.8]]; // toy_rocket
    default: return [[0, 0, 0, 16, 16, 16]];
  }
}

export function modernTallBounds(kind: number): readonly RawBox[] {
  switch (kind) {
    case 0: return [[0.6, 0, 0.6, 15.4, 16, 14.8]]; // modern_fridge
    case 1: return [[2.8, 0, 2.8, 13.2, 16, 13.5]]; // speaker_tower
    case 6: return [[0.6, 0, 0.6, 15.4, 16, 15.4]]; // squat_rack
    case 7: return [[0.8, 0, 0.8, 15.2, 16, 15.2]]; // claw_machine
    case 8: return [[0.4, 0, 1.0, 15.6, 16, 13.9]]; // toy_shelf
    default: return [[2.0, 0, 3.0, 14.0, 16, 13.0]]; // armor stands
  }
}

export const isModernPetty = (s: number): boolean => !!MODERN_PIECES[s >> 2]?.petty;
export const modernCoolLight = (s: number): number => MODERN_PIECES[s >> 2]?.cool ?? 0;
