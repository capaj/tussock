import { Rng } from '../core/math.ts';
import type { Stack } from './inventory.ts';
import { draw, engraved } from './runes.ts';
import { COIN, type Trade } from './trades.ts';

/**
 * The 16 Helix's Town NPC roles indexed directly by `citizen` coat (0..15) so every role's
 * uniform, nameplate, prop, AI behavior, and shop inventory stay in 100% sync across
 * singleplayer and multiplayer without expanding the binary mob snapshot packet.
 */
export const CITIZEN_ROLES = [
  'police',      // 0: Police Officer (POLICE Station, cruiser & street patrols)
  'burger_chef', // 1: McDonald's Chef (cooks & sells Hamburgers, Fries, Shakes)
  'ikea',        // 2: IKEA Salesman (sells real Scandinavian furniture)
  'pizza_chef',  // 3: Pizza Chef (Hello Kitty Pizzeria — sells Pizza Slices & cakes)
  'banker',      // 4: Bank Teller (Gold Bank — exchanges pennies, gold, copper & diamonds)
  'toy_clerk',   // 5: Toy Store Clerk (TOY Store — fireworks, horns, saddles & colorful blocks)
  'teacher',     // 6: School Teacher (ŠKOLA & Red Brick School — books & enchanted tomes)
  'gym_coach',   // 7: Gym Trainer (Black & Cyan GYM — athletic potions & high-protein food)
  'pirate',      // 8: Pirate Captain (Giant Pirate Ship — harpoons, boats & sea treasures)
  'rancher',     // 9: Rancher (Red Barn — farm food, apples, eggs, milk & saddles)
  'barista',     // 10: Cafe Barista (IKEA Green Kiosk & Park — honey drinks, tarts & pastries)
  'gamer',       // 11: Tech Streamer (Red Sunglasses & Mario Ave — lamps, circuits & rockets)
  'lifeguard',   // 12: Lifeguard (Southern Beach & Poolside — aquatic gear & boats)
  'knight',      // 13: Castle Knight (Dark Blackstone Castle — guards & trades armor/weapons)
  'mystic',      // 14: Mansion Mystic (Victorian Haunted Mansion — brews, pearls & tomes)
  'neighbor',    // 15: Town Neighbor (lively locals strolling avenues, parks & homes)
] as const;

export type CitizenRole = (typeof CITIZEN_ROLES)[number];

export const CITIZEN_TITLE: readonly string[] = [
  'Police Officer',
  "McDonald's Chef",
  'IKEA Salesman',
  'Pizza Chef',
  'Bank Teller',
  'Toy Store Clerk',
  'School Teacher',
  'Gym Trainer',
  'Pirate Captain',
  'Barn Rancher',
  'Cafe Barista',
  'Tech Streamer',
  'Lifeguard',
  'Castle Knight',
  'Mansion Mystic',
  'Town Neighbor',
];

/** Accent badge colours for floating role nameplates in Helix's Town. */
export const CITIZEN_BADGE: readonly string[] = [
  '#3476e0', // Police blue
  '#eb3a2a', // McDonald's red
  '#f2ca22', // IKEA yellow
  '#ec6ca8', // Hello Kitty pink
  '#e6b62a', // Bank gold
  '#f47c26', // Toy store orange
  '#a47648', // Teacher tweed
  '#24ccd4', // Gym cyan
  '#c43030', // Pirate crimson
  '#b88636', // Rancher straw
  '#369852', // Barista green
  '#30d2e8', // Tech cyan
  '#e84438', // Lifeguard red
  '#a8b2c2', // Knight steel
  '#9a56d6', // Mystic purple
  '#5ca4e6', // Neighbor sky
];

/** Signature held item displayed in the NPC's right hand while tending their post. */
export const CITIZEN_PROP: readonly (string | null)[] = [
  'iron_blade',    // Police Officer
  'hamburger',     // McDonald's Chef
  'table_birch',   // IKEA Salesman
  'pizza_slice',   // Pizza Chef
  'gold_ingot',    // Bank Teller
  'rocket',        // Toy Store Clerk
  'book',          // School Teacher
  'potion_swift',  // Gym Trainer
  'harpoon',       // Pirate Captain
  'wheat',         // Barn Rancher
  'honey',         // Cafe Barista
  'glowcrystal',   // Tech Streamer
  'rod',           // Lifeguard
  'iron_blade',    // Castle Knight
  'flicker_pearl', // Mansion Mystic
  null,            // Town Neighbor
];

/** Default patrol/roam radius in blocks around their home post. */
export const CITIZEN_RADIUS: readonly number[] = [
  14, // Police Officer — patrols precinct & nearby streets
  3,  // McDonald's Chef — stays right behind/at the burger counter
  7,  // IKEA Salesman — strolls the showroom & front plaza
  6,  // Pizza Chef — tends Hello Kitty Pizzeria
  3,  // Bank Teller — stays behind/at the teller counter
  7,  // Toy Store Clerk — walks the TOY aisles
  7,  // School Teacher — walks the classroom & hall
  6,  // Gym Trainer — paces inside the GYM
  6,  // Pirate Captain — paces the Pirate Ship deck
  9,  // Barn Rancher — tends barn & yard
  5,  // Cafe Barista — tends kiosk & nearby plaza
  10, // Tech Streamer — hangs out on avenue
  8,  // Lifeguard — patrols the beach & cove
  11, // Castle Knight — patrols castle gate & courtyard
  7,  // Mansion Mystic — prowls haunted manor
  16, // Town Neighbor — strolls lively town avenues
];

/** Roles that actively fight off hostile monsters in Helix's Town. */
export const CITIZEN_GUARD = new Set<CitizenRole>(['police', 'knight']);

/** Roles that perform a lively cooking animation near stoves/counters. */
export const CITIZEN_COOK = new Set<CitizenRole>(['burger_chef', 'pizza_chef', 'barista']);

/** School Warden variant (uses `citizen` coat 6 + `poor = true`, zero extra wire bytes!). */
export const WARDEN_COAT = 6;
export const WARDEN_TITLE = 'School Warden';
export const WARDEN_BADGE = '#d9483b';
export const WARDEN_PROP = 'lantern';
export const isSchoolWarden = (m: { kind: string; coat: number; poor: boolean }): boolean =>
  m.kind === 'citizen' && (m.coat & 15) === WARDEN_COAT && m.poor;

/** Cheesy short 3-line school monologues spoken by School Teachers & School Wardens. */
export const TEACHER_MONOLOGUES: readonly (readonly string[])[] = [
  [
    'School Teacher: "Ah, a student! Pop quiz: what is 2 + 2 blocks?"',
    'School Teacher: "Wrong! In Helix\'s Town, that\'s already a skyscraper before lunch!"',
    'School Teacher: "Now take a seat, sharpen your diamond pencil, and NO McDonald\'s burgers in class!"',
  ],
  [
    'School Teacher: "Welcome to Geometry! Lesson one: everything in this universe is a cube."',
    'School Teacher: "Except my patience when somebody rings the school bell ten times!"',
    'School Teacher: "Open your spellbooks to page 64 — there WILL be a test before the next tsunami!"',
  ],
];

export const WARDEN_MONOLOGUES: readonly (readonly string[])[] = [
  [
    'School Warden: "HOLD IT RIGHT THERE! No running in MY spotless school hallways!"',
    'School Warden: "I\'ve guarded these lockers since the blocks were still flat — nothing gets past these eyes!"',
    'School Warden: "Show me your hall pass... or one fresh apple, and maybe I\'ll look the other way!"',
  ],
  [
    'School Warden: "Attention, students! Curfew and hall rules are STRICTLY enforced in ŠKOLA!"',
    'School Warden: "No sneaking off to IKEA, no lava pranks, and NO smuggling creepers into detention!"',
    'School Warden: "Keep your boots off the desks, stay in school, and respect the Warden\'s badge!"',
  ],
];

const stack = (text: string): Stack => {
  const [a, b] = text.trim().split(' ');
  return b ? { key: b, n: Number(a) } : { key: a!, n: 1 };
};

function parse(line: string, rank: number, seed: number): Trade {
  const [from, to] = line.split(' = ') as [string, string];
  const fine = to.endsWith('*');
  const give = from.split(' + ').map(stack);
  const sells = give[0]!.key === COIN;
  let get = stack(fine ? to.slice(0, -1) : to);
  if (fine) {
    const book = get.key === 'rune_book';
    const key = book ? 'book' : get.key;
    const r = new Rng(seed);
    let runes = draw(r, key, 12 + rank * 5, book);
    for (let i = 0; i < 20 && !runes.size; i++) runes = draw(r, key, 14 + rank * 5, book);
    get = engraved({ key, n: 1 }, runes);
  }
  const dear = fine || /_(coat|leggings|hood|boots|bucket|boat)$/.test(get.key) || ['bow', 'shield', 'saddle', 'harness', 'aurora_apple', 'enchanted_apple'].includes(get.key);
  return {
    give,
    get,
    rank,
    uses: !sells ? 24 : dear ? 6 : 18,
    xp: (sells ? [4, 8, 12, 18, 30] : [5, 10, 15, 25, 30])[rank]!,
  };
}

/** Curated, thematic trades for every Helix's Town NPC role (rank 0 offers are always immediately available!). */
const CATALOG: Record<CitizenRole, readonly (readonly string[])[]> = {
  police: [
    ['1 penny = 2 lantern', '2 penny = goat_horn', '12 rotten_meat = 2 penny'],
    ['4 penny = iron_hood', '6 penny = shield', '10 bone = 2 penny'],
    ['8 penny = iron_coat', '10 penny = iron_blade*'],
    ['12 penny = iron_leggings*', '14 penny = bow*'],
    ['22 penny = aurorite_blade*', '18 penny = aurorite_hood*'],
  ],
  burger_chef: [
    ['1 penny = 2 hamburger', '1 penny = 3 fries', '1 penny = milk_bucket', '4 raw_beef = 2 penny'],
    ['2 penny = 4 hamburger', '1 penny = 3 berry_tart', '1 penny = 4 fried_egg', '10 wheat = 2 penny'],
    ['2 penny = cake', '2 penny = 6 fries', '6 egg = 2 penny'],
    ['4 penny = 2 aurora_apple', '2 penny = 4 roast_poultry'],
    ['8 penny = 4 aurora_apple', '3 penny = 6 hamburger'],
  ],
  ikea: [
    ['2 penny = chair_birch_indigo', '3 penny = table_birch', '3 penny = sofa_birch_indigo', '16 oak_planks = 2 penny'],
    ['3 penny = armchair_birch_ochre', '2 penny = coffee_table_birch_glass', '2 penny = nightstand_birch', '2 penny = table_lamp_porcelain_white'],
    ['4 penny = bookcase_birch', '4 penny = desk_birch_indigo', '3 penny = bar_stool_chrome_indigo', '2 penny = floor_lamp_chrome_white'],
    ['5 penny = wardrobe_birch_mirrored', '3 penny = drawers_white_wood', '3 penny = counter_white_marble'],
    ['1 penny = 4 wool_ochre', '1 penny = 4 wool_indigo', '4 penny = bed'],
  ],
  pizza_chef: [
    ['1 penny = 2 pizza_slice', '1 penny = 4 bread', '2 penny = cake', '12 wheat = 2 penny'],
    ['2 penny = 5 pizza_slice', '1 penny = 3 berry_tart', '2 penny = 4 honey'],
    ['1 penny = milk_bucket', '3 penny = 4 roast_pork'],
    ['4 penny = 2 aurora_apple', '2 penny = 6 pizza_slice'],
    ['6 penny = 3 sky_apple', '3 penny = 2 cake'],
  ],
  banker: [
    ['2 gold_ingot = 4 penny', '2 penny = gold_ingot', '1 aurorite = 4 penny', '4 copper_ingot = 2 penny'],
    ['4 penny = aurorite', '2 penny = 3 copper_ingot', '3 iron_ingot = 2 penny'],
    ['16 penny = gold_block', '8 penny = copper_block', '4 penny = clock'],
    ['28 penny = aurorite_block', '12 penny = iron_block'],
    ['20 penny = netherite_scrap', '10 penny = 2 aurora_apple'],
  ],
  toy_clerk: [
    ['1 penny = 8 rocket', '2 penny = goat_horn', '1 penny = 4 wool_rose', '1 penny = 4 wool_teal'],
    ['3 penny = wall_clock_birch', '3 penny = clock', '1 penny = 6 glass'],
    ['5 penny = saddle', '6 penny = harness'],
    ['2 penny = 8 carpet_ochre', '2 penny = 8 carpet_indigo'],
    ['4 penny = 16 rocket', '8 penny = sky_apple'],
  ],
  teacher: [
    ['1 penny = 3 book', '1 penny = 12 paper', '1 penny = 4 apple', '16 paper = 2 penny'],
    ['4 penny = 2 bookshelf', '2 penny = lantern', '8 penny + 1 book = rune_book*'],
    ['3 penny = clock', '12 penny + 1 book = rune_book*'],
    ['16 penny + 1 book = rune_book*', '3 penny = mirror'],
    ['22 penny + 1 book = rune_book*', '2 penny = 4 glowcrystal'],
  ],
  gym_coach: [
    ['3 penny = potion_swift', '3 penny = potion_leap', '1 penny = 4 roast_poultry', '1 penny = milk_bucket'],
    ['4 penny = potion_might', '4 penny = potion_renew', '2 penny = 3 hamburger'],
    ['4 penny = 2 aurora_apple', '3 penny = bow'],
    ['1 penny = 24 arrow', '5 penny = potion_swift_strong'],
    ['6 penny = potion_might_strong', '8 penny = 4 aurora_apple'],
  ],
  pirate: [
    ['1 penny = 4 roast_trout', '4 penny = oak_crate_boat', '3 penny = clock', '6 raw_trout = 2 penny'],
    ['5 penny = rod*', '4 penny = nautilus_shell', '2 penny = 3 rope'],
    ['10 penny = harpoon*', '4 penny = potion_gills'],
    ['6 penny = turtle_hood', '6 penny = 3 gold_ingot'],
    ['14 penny = harpoon*', '8 penny = 2 aurora_apple'],
  ],
  rancher: [
    ['1 penny = 6 apple', '1 penny = 6 bread', '1 penny = milk_bucket', '16 wheat = 2 penny'],
    ['2 penny = 6 egg', '2 penny = 4 honey', '1 penny = 4 thatch'],
    ['5 penny = saddle', '2 penny = 3 rope', '2 penny = 4 roast_beef'],
    ['6 penny = harness', '2 penny = cake'],
    ['6 penny = 2 aurora_apple', '4 penny = wolf_coat'],
  ],
  barista: [
    ['1 penny = 3 honey', '1 penny = 3 berry_tart', '1 penny = milk_bucket', '1 penny = 4 bread'],
    ['2 penny = cake', '1 penny = 6 berries', '1 penny = 4 apple'],
    ['1 penny = 4 flower_0', '1 penny = 4 flower_3', '2 penny = 3 pizza_slice'],
    ['3 penny = 2 stew', '4 penny = 2 aurora_apple'],
    ['5 penny = 2 sky_apple', '2 penny = 2 cake'],
  ],
  gamer: [
    ['1 penny = 4 glowcrystal', '1 penny = 8 thrum_dust', '1 penny = 6 rocket', '8 coal = 2 penny'],
    ['2 penny = 4 thrum_lamp', '2 penny = 3 repeater', '1 penny = 8 glass'],
    ['3 penny = 2 piston', '3 penny = 2 sticky_piston', '2 penny = 16 lapis'],
    ['5 penny = 2 flicker_pearl', '4 penny = 16 rocket'],
    ['8 penny = warp_scroll', '8 penny = return_scroll'],
  ],
  lifeguard: [
    ['3 penny = potion_gills', '1 penny = 4 roast_char', '4 penny = oak_crate_boat', '6 raw_char = 2 penny'],
    ['4 penny = reef_bucket', '5 penny = axolotl_bucket', '4 penny = rod'],
    ['7 penny = turtle_hood', '3 penny = 2 kelp'],
    ['5 penny = potion_gills_long', '4 penny = nautilus_shell'],
    ['8 penny = turtle_hood*', '6 penny = 2 sky_apple'],
  ],
  knight: [
    ['5 penny = shield', '4 penny = iron_blade', '1 penny = 16 arrow', '12 bone = 2 penny'],
    ['7 penny = iron_coat', '6 penny = iron_leggings', '5 penny = iron_boots'],
    ['11 penny = iron_blade*', '10 penny = bow*'],
    ['18 penny = aurorite_coat*', '16 penny = aurorite_boots*'],
    ['24 penny = aurorite_blade*', '18 penny = aurorite_leggings*'],
  ],
  mystic: [
    ['3 penny = potion_owl', '3 penny = potion_mend', '2 penny = 4 glowstone_dust', '4 spider_eye = 2 penny'],
    ['4 penny = potion_renew', '4 penny = 2 flicker_pearl', '2 penny = 2 lantern'],
    ['5 penny = potion_fireproof', '10 penny + 1 book = rune_book*'],
    ['6 penny = 2 ender_eye', '14 penny + 1 book = rune_book*'],
    ['12 penny = charm', '6 penny = 2 warp_scroll'],
  ],
  neighbor: [
    ['1 penny = 4 bread', '1 penny = 4 apple', '1 penny = hamburger', '1 penny = pizza_slice'],
    ['1 penny = 2 lantern', '3 penny = bed', '16 oak_planks = 2 penny'],
    ['1 penny = 4 flower_2', '2 penny = 4 carpet_russet', '2 penny = 3 berry_tart'],
    ['3 penny = return_scroll', '2 penny = 4 fries'],
    ['5 penny = 2 aurora_apple', '2 penny = cake'],
  ],
};

const WARDEN_CATALOG: readonly (readonly string[])[] = [
  ['1 penny = 2 lantern', '2 penny = goat_horn', '1 penny = 4 apple', '8 apple = 2 penny'],
  ['1 penny = 6 paper', '1 penny = 3 book', '2 penny = 4 bread'],
  ['3 penny = clock', '5 penny = iron_hood', '4 penny = iron_blade'],
  ['8 penny = iron_coat', '10 penny + 1 book = rune_book*'],
  ['14 penny = iron_blade*', '6 penny = 2 aurora_apple'],
];

const cache = new Map<string, readonly Trade[]>();

/** Deterministic trade offers for a Helix's Town citizen based on role coat (0..15), seed, and warden variant. */
export function citizenTrades(coat: number, seed: number, warden = false): readonly Trade[] {
  const role = CITIZEN_ROLES[coat & 15]!;
  const isWarden = warden && (coat & 15) === WARDEN_COAT;
  const s = Math.floor(seed * 255 + 1e-6);
  const key = `${isWarden ? 'school_warden' : role}:${s}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const r = new Rng(((s * 7919) ^ (((coat & 15) + (isWarden ? 37 : 0)) * 104729 + 911)) >>> 0);
  const source = isWarden ? WARDEN_CATALOG : CATALOG[role];
  const list = source.flatMap((lines, rank) =>
    lines.map((line) => parse(line, rank, r.int(1, 0x7ffffffe))),
  );
  cache.set(key, list);
  return list;
}
