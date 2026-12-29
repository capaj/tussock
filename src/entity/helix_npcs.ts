import { CITIZEN_PROP, CITIZEN_ROLES, WARDEN_PROP, type CitizenRole } from '../game/citizen_trades.ts';
import { free } from '../game/physics.ts';
import type { Stage } from '../game/stage.ts';
import * as B from '../world/blocks.ts';
import { HELIX_Y } from '../world/gen/helix/palette.ts';
import type { Chunk } from '../world/world.ts';
import type { Mobs } from './mobs.ts';
import { SPECIES, type MobKey } from './species.ts';
import { Citizen } from './wits/citizen.ts';

export interface HelixNpcSpot {
  readonly role: CitizenRole;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Optional override roam radius around this post (tight for counter staff, wider for patrols). */
  readonly radius?: number;
  /** Optional initial facing yaw in radians so counter staff face customers cleanly. */
  readonly yaw?: number;
  /** School Warden variant (uses `teacher` coat with `poor = true`). */
  readonly warden?: boolean;
}

const ROLE_INDEX = new Map<CitizenRole, number>(CITIZEN_ROLES.map((r, i) => [r, i]));

/**
 * Curated living population of Helix's Town: 35 distinct citizens stationed across the Police Station,
 * McDonald's, IKEA, TOY Store, Hello Kitty Pizzeria, Gold Bank, GYM, Schools, Red Barn, Pirate Ship,
 * Dark Castle, Haunted Mansion, parks & main avenues so the whole town feels bustling and alive.
 */
export const HELIX_NPCS: readonly HelixNpcSpot[] = [
  // --- POLICE Station & Town Patrols ---
  { role: 'police', x: 28, y: HELIX_Y, z: -65, radius: 12, yaw: 0 },       // Precinct front officer by the Police Cruiser
  { role: 'police', x: 38, y: HELIX_Y, z: -76, radius: 6, yaw: 0 },        // Inside Police Station reception & jail cells
  { role: 'police', x: -17, y: HELIX_Y, z: -15, radius: 16, yaw: 0 },      // Center Ave patrol near Spawn & Helix's Villa
  { role: 'police', x: 54, y: HELIX_Y, z: 3, radius: 14, yaw: -1.57 },     // Bank Street patrol guarding the Gold Bank
  { role: 'police', x: -66, y: HELIX_Y, z: -93, radius: 12, yaw: 1.57 },   // School zone officer by Red Brick School cruiser

  // --- McDonald's Burger Restaurant (across South Ave from IKEA!) ---
  { role: 'burger_chef', x: -58, y: HELIX_Y, z: 27, radius: 2, yaw: Math.PI }, // Head McDonald's Chef behind the serving counter!
  { role: 'burger_chef', x: -56, y: HELIX_Y, z: 27, radius: 2, yaw: Math.PI }, // Grill Chef flipping burgers & fries!
  { role: 'neighbor', x: -58, y: HELIX_Y, z: 23, radius: 8, yaw: 0 },          // Hungry customer at the McDonald's front counter

  // --- IKEA Store (2-Story Furniture Showroom, Swedish Bistro & Green Side Kiosk) ---
  { role: 'ikea', x: -70, y: HELIX_Y, z: 2, radius: 7, yaw: 0 },           // IKEA Showroom Salesman right inside entrance
  { role: 'ikea', x: -65, y: HELIX_Y, z: -2, radius: 7, yaw: -1.2 },       // IKEA Furniture Advisor by kitchen & dining hall
  { role: 'ikea', x: -71, y: HELIX_Y + 6, z: -1, radius: 8, yaw: 0 },      // 2nd-Floor IKEA Design Gallery Salesman!
  { role: 'barista', x: -62, y: HELIX_Y + 6, z: 6, radius: 4, yaw: -1.57 },// 2nd-Floor IKEA Swedish Bistro Barista!
  { role: 'ikea', x: -73, y: HELIX_Y, z: 13, radius: 7, yaw: 0 },          // IKEA Plaza Greeter by the blue water fountain
  { role: 'barista', x: -56, y: HELIX_Y, z: 8, radius: 3, yaw: 0 },        // Cafe Barista in the green kiosk right beside IKEA

  // --- TOY Store ---
  { role: 'toy_clerk', x: -100, y: HELIX_Y, z: 8, radius: 6, yaw: 0 },      // TOY Store Clerk welcoming inside entrance
  { role: 'toy_clerk', x: -100, y: HELIX_Y, z: 0, radius: 6, yaw: 0 },      // TOY Store Clerk tending the toy showcase aisles
  { role: 'toy_clerk', x: -102, y: HELIX_Y + 8, z: -2, radius: 6, yaw: 0 }, // Upstairs TOY Mezzanine Clerk by the arcade claw machines!

  // --- Hello Kitty Pizzeria ---
  { role: 'pizza_chef', x: 39, y: HELIX_Y, z: -2, radius: 5, yaw: -1.57 }, // Hello Kitty Pizza Chef behind the cake counter
  { role: 'pizza_chef', x: 20, y: HELIX_Y, z: 0, radius: 7, yaw: -1.57 },  // Pizza Greeter on the Hello Kitty steps

  // --- The Bank ($) ---
  { role: 'banker', x: 62, y: HELIX_Y, z: 3, radius: 3, yaw: -1.57 },      // Head Bank Teller in the lobby
  { role: 'banker', x: 67, y: HELIX_Y, z: 3, radius: 3, yaw: -1.57 },      // Vault Teller behind the counter

  // --- Black & Cyan GYM ---
  { role: 'gym_coach', x: 70, y: HELIX_Y, z: -29, radius: 6, yaw: 0 },     // Head Gym Trainer inside the GYM
  { role: 'gym_coach', x: 64, y: HELIX_Y, z: -29, radius: 5, yaw: 1.57 },  // Fitness Coach spotting at the bench presses

  // --- Yellow ŠKOLA & Grand Red Brick School (Teachers + School Wardens!) ---
  { role: 'teacher', x: -71, y: HELIX_Y, z: -84, radius: 5, yaw: 0 },                   // School Teacher at the ŠKOLA blackboard
  { role: 'teacher', x: -70, y: HELIX_Y, z: -68, radius: 6, yaw: 0, warden: true },     // School Warden patrolling ŠKOLA front hall!
  { role: 'teacher', x: -68, y: HELIX_Y, z: -107, radius: 6, yaw: 0 },                  // School Teacher inside Grand Red Brick School
  { role: 'teacher', x: -68, y: HELIX_Y, z: -100, radius: 6, yaw: 0, warden: true },    // School Warden guarding Grand Red Brick School hall!
  { role: 'neighbor', x: -71, y: HELIX_Y, z: -63, radius: 10, yaw: 0 },                 // Student outside ŠKOLA gate

  // --- Classic Red Barn ---
  { role: 'rancher', x: -4, y: HELIX_Y, z: -75, radius: 8, yaw: 0 },       // Barn Rancher tending inside the Red Barn
  { role: 'rancher', x: -4, y: HELIX_Y, z: -65, radius: 10, yaw: 0 },      // Farmhand in the barn forecourt

  // --- Giant Pirate Ship & Southern Beach ---
  { role: 'pirate', x: 5, y: 66, z: 55, radius: 5, yaw: -1.57 },           // Pirate Captain on the main deck!
  { role: 'pirate', x: -2, y: 66, z: 57, radius: 4, yaw: 1.57 },           // First Mate by the captain's cabin
  { role: 'lifeguard', x: 12, y: HELIX_Y, z: 22, radius: 9, yaw: 0 },      // Lifeguard watching Southern Beach & Bay

  // --- Dark Blackstone Castle & Haunted Mansion ---
  { role: 'knight', x: 35, y: HELIX_Y, z: -24, radius: 10, yaw: 0 },       // Castle Gate Knight guarding the archway
  { role: 'knight', x: 35, y: HELIX_Y, z: -38, radius: 9, yaw: 0 },        // Castle Courtyard Knight
  { role: 'mystic', x: -84, y: HELIX_Y, z: -40, radius: 7, yaw: 1.57 },    // Haunted Mansion Mystic on the gothic porch

  // --- Center Avenue, Parks, Hangouts & Neighborhoods ---
  { role: 'gamer', x: -20, y: HELIX_Y, z: 8, radius: 10, yaw: 1.57 },      // Tech Streamer outside Red Sunglasses House
  { role: 'gamer', x: -33, y: HELIX_Y, z: -25, radius: 10, yaw: 0 },       // Streamer outside Giant Mario Head House
  { role: 'barista', x: -44, y: HELIX_Y, z: -100, radius: 8, yaw: 0 },     // Park Fountain Barista
  { role: 'neighbor', x: -4, y: HELIX_Y, z: -21, radius: 15, yaw: 1.57 },  // Center Avenue stroller by Helix's Pool
  { role: 'neighbor', x: 17, y: HELIX_Y, z: -9, radius: 14, yaw: 0 },      // Helix-East Ave neighbor
  { role: 'neighbor', x: -58, y: HELIX_Y, z: -31, radius: 8, yaw: 0 },     // Playground visitor
  { role: 'neighbor', x: 70, y: HELIX_Y, z: 24, radius: 12, yaw: Math.PI },// Modern White Villa neighbor
];

/** Friendly neighborhood animals & pets that bring the Red Barn & Villa gardens to life. */
const HELIX_PETS: readonly { kind: MobKey; x: number; y: number; z: number }[] = [
  { kind: 'cat', x: -5, y: HELIX_Y, z: -2 },     // Helix's Villa front garden cat
  { kind: 'cat', x: 20, y: HELIX_Y, z: -4 },     // Hello Kitty Pizzeria cute cat!
  { kind: 'horse', x: -10, y: HELIX_Y, z: -65 }, // Red Barn horse
  { kind: 'hen', x: -7, y: HELIX_Y, z: -66 },    // Red Barn hens
  { kind: 'hen', x: -1, y: HELIX_Y, z: -66 },
];

/** Finds a nearby valid standing spot on solid ground in case furniture or blocks occupy the exact tile. */
function findStandSpot(g: Stage, x: number, y: number, z: number, w: number, h: number): [number, number, number] | null {
  const ok = (ax: number, ay: number, az: number) =>
    B.SOLID[g.get(ax, ay - 1, az) & 255] === 1 &&
    free(g.get, ax + 0.5, ay, az + 0.5, w, h);

  if (ok(x, y, z)) return [x, y, z];
  for (let r = 1; r <= 3; r++) {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
      for (const dy of [0, 1, -1]) {
        if (ok(x + dx, y + dy, z + dz)) return [x + dx, y + dy, z + dz];
      }
    }
  }
  return null;
}

/** Spawns all Helix's Town NPCs and friendly town pets whose home posts fall inside chunk `c`. */
export function populateHelixChunk(c: Chunk, g: Stage, mobs: Mobs) {
  const x0 = c.cx << 5, x1 = x0 + 31, z0 = c.cz << 5, z1 = z0 + 31;
  const spec = SPECIES.citizen;

  for (const spot of HELIX_NPCS) {
    if (spot.x < x0 || spot.x > x1 || spot.z < z0 || spot.z > z1) continue;
    const at = findStandSpot(g, spot.x, spot.y, spot.z, spec.w, spec.h);
    if (!at) continue;
    const coat = ROLE_INDEX.get(spot.role) ?? 15;
    const m = mobs.add('citizen', at[0] + 0.5, at[1], at[2] + 0.5, false, coat);
    if (spot.warden) m.poor = true;
    if (spot.yaw !== undefined) m.yaw = spot.yaw;
    m.held = spot.warden ? WARDEN_PROP : (CITIZEN_PROP[coat] ?? null);
    if (m.wit instanceof Citizen) {
      m.wit.home = [at[0], at[1], at[2]];
      if (spot.radius !== undefined) m.wit.radius = spot.radius;
    }
  }

  for (const pet of HELIX_PETS) {
    if (pet.x < x0 || pet.x > x1 || pet.z < z0 || pet.z > z1) continue;
    const ps = SPECIES[pet.kind];
    const at = findStandSpot(g, pet.x, pet.y, pet.z, ps.w, ps.h);
    if (!at) continue;
    const m = mobs.add(pet.kind, at[0] + 0.5, at[1], at[2] + 0.5);
    if (m.wit) m.wit.stays = true;
  }
}
