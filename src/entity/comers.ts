import { rand3 } from '../core/math.ts';
import { furnish, isPoor, neglect } from '../game/homes.ts';
import { free } from '../game/physics.ts';
import { pos } from '../game/places.ts';
import type { Person, Stage } from '../game/stage.ts';
import { RAIN } from '../game/weather.ts';
import { JOBS, RUSTIC } from '../game/trades.ts';
import * as B from '../world/blocks.ts';
import { CS } from '../world/gen/generate.ts';
import { homesteadAt, type Homestead } from '../world/gen/structures.ts';
import { habitat } from '../world/gen/biomes.ts';
import { Biome, SEA, newColumn } from '../world/gen/terrain.ts';
import { PIECE } from '../world/furniture.ts';
import type { Village } from '../world/gen/villages.ts';
import { realmOf } from '../world/realms.ts';
import { chunkKey, type Chunk } from '../world/world.ts';
import type { Mob, Mobs } from './mobs.ts';
import { populateHelixChunk } from './helix_npcs.ts';
import { Outland } from './outland.ts';
import { SPECIES, type MobKey } from './species.ts';
import { lure } from './wits/land.ts';
import { Pegasus, meadow } from './wits/pegasus.ts';

type Weights = readonly (readonly [MobKey, number])[];
/** Who lives where: weights per biome. */
export const FAUNA: Partial<Record<number, Weights>> = {
  [Biome.Meadow]: [['drumlin', 5], ['shagbrow', 3], ['lopkin', 3], ['horse', 5], ['pig', 3], ['hen', 4], ['donkey', 1.5], ['pixie', 0.5]],
  [Biome.Broadleaf]: [['shagbrow', 3], ['cindertail', 2], ['lopkin', 2], ['pig', 4], ['wolf', 5], ['hen', 4], ['parrot', 2], ['ocelot', 1.5]],
  [Biome.Birchwood]: [['drumlin', 3], ['lopkin', 3], ['cindertail', 1], ['pig', 2], ['horse', 2], ['wolf', 4], ['hen', 3], ['pixie', 1]],
  [Biome.Blossom]: [['lopkin', 4], ['drumlin', 3], ['cindertail', 2], ['horse', 3], ['pig', 2], ['hen', 4], ['panda', 3], ['parrot', 2], ['pixie', 1.5]],
  [Biome.Maple]: [['cindertail', 4], ['shagbrow', 2], ['lopkin', 1], ['wolf', 5], ['pig', 2], ['hen', 3], ['mossback', 1]],
  [Biome.Taiga]: [['cindertail', 3], ['shagbrow', 3], ['lopkin', 2], ['wolf', 6], ['hen', 1], ['mossback', 0.7]],
  [Biome.Snowfield]: [['lopkin', 2], ['shagbrow', 2], ['wolf', 3], ['polar_bear', 2]],
  [Biome.Alpine]: [['drumlin', 3], ['horse', 1], ['wolf', 1], ['goat', 5], ['llama', 3]],
  [Biome.Canyon]: [['lopkin', 1], ['drumlin', 1], ['horse', 1], ['hen', 1], ['armadillo', 3], ['llama', 2], ['donkey', 1]],
  [Biome.Marsh]: [['shagbrow', 3], ['pig', 3], ['hen', 2], ['frog', 5], ['sporebrow', 1.5], ['cat', 0.6]],
  [Biome.Dunes]: [['camel', 3], ['armadillo', 2]],
  [Biome.Beach]: [['turtle', 4]],
};
/** Those that came into the world later than the others: worlds explored before get theirs when one comes back to a place. */
export const LATEST = new Set<MobKey>(['cat', 'ocelot', 'panda', 'polar_bear', 'goat', 'llama', 'donkey', 'camel', 'armadillo', 'mossback', 'parrot', 'sporebrow', 'frog', 'turtle', 'pixie']), NEWEST = new Set<MobKey>(['hen', ...LATEST]), LATER = new Set<MobKey>(['wolf', 'pig', 'horse', ...NEWEST]);
export const HERDS: Partial<Record<MobKey, readonly [number, number]>> = { cindertail: [1, 2], wolf: [2, 4], pig: [2, 4], horse: [2, 5], hen: [3, 6], cat: [1, 1], ocelot: [1, 3], panda: [1, 2], polar_bear: [1, 2], goat: [1, 3], llama: [3, 5], donkey: [1, 3], camel: [1, 2], armadillo: [2, 3], mossback: [1, 2], pixie: [1, 2], parrot: [1, 2], sporebrow: [2, 4], frog: [2, 5], turtle: [2, 5] };
const SANDY = new Set<number>([B.SAND, B.REDSAND]), ROCKY = new Set<number>([B.STONE, B.GRAVEL, B.DIRT, B.SNOW, B.BASALT]);
/** Ground on which some are at home and most others are not. */
export const HOMELY: Partial<Record<MobKey, ReadonlySet<number>>> = { camel: SANDY, armadillo: SANDY, turtle: SANDY, goat: ROCKY, llama: ROCKY, polar_bear: new Set([B.SNOW, B.ICE, B.GRAVEL]), frog: new Set([B.CLAY, B.DIRT]) };
/** Ground on which wolves turn up, so that nobody finds them on a roof. */
const LAIR = new Set<number>([B.TURF, B.DIRT, B.LITTER, B.MOSS, B.SNOWTURF, B.SAND, B.REDSAND, B.GRAVEL]);

/** Under the open sky at night, in caves, and in the depths near the magma. */
const NIGHTLY: Weights = [['zombie', 30], ['skeleton', 26], ['spider', 21], ['cragling', 10], ['lankin', 5], ['witch', 3], ['puffcap', 6]];
const HOLLOWS: Weights = [['zombie', 26], ['skeleton', 26], ['spider', 16], ['cragling', 17], ['lankin', 3], ['silverfish', 5], ['puffcap', 5], ['witch', 1], ['brimstone', 4]];
const DEPTHS: Weights = [['zombie', 14], ['skeleton', 14], ['cragling', 12], ['cave_spider', 14], ['slime', 9], ['silverfish', 6], ['lankin', 5], ['spider', 6], ['puffcap', 3], ['brimstone', 4], ['limpet', 4]];
const EMBERS: Weights = [['sootbones', 16], ['magma_slime', 15], ['brock', 14], ['kindler', 10], ['razorback', 10], ['hollow_brock', 10], ['cragling', 7], ['skeleton', 5], ['cave_spider', 5], ['lankin', 5], ['limpet', 3], ['grave_boar', 2], ['brock_guard', 2]];
/** Those that are at home where magma glows do not mind a little light. */
const BOLD = new Set<MobKey>(['sootbones', 'magma_slime', 'brock', 'kindler', 'razorback', 'hollow_brock', 'grave_boar', 'brock_guard', 'lankin']);
const BOG: Weights = [...NIGHTLY, ['slime', 24]];
/** How many come at once. */
const BANDS: Partial<Record<MobKey, readonly [number, number]>> = { zombie: [1, 3], mummy: [1, 3], draugr: [2, 3], skeleton: [1, 2], rimebones: [1, 2], dustbones: [1, 2], mirebones: [1, 2], sootbones: [1, 3], silverfish: [2, 4], cave_spider: [1, 2], slime: [1, 2], magma_slime: [1, 2], brimstone: [2, 4], brock: [2, 4], kindler: [1, 3], razorback: [3, 4], hollow_brock: [2, 4], limpet: [1, 2] };
/** How many of them there may be around somebody. */
const CROWD = 17;
/** Under a thundercloud it is only dark enough for some of them to come out. */
const BOLDER = 0.3;
/** Who swims where: cells of water it needs, how much it likes them cold, mild and warm, how many come at once, and how many there may be around somebody. */
interface Water { deep: number; at: readonly [cold: number, mild: number, warm: number]; band: readonly [number, number]; most: number }
const WATERS: Partial<Record<MobKey, Water>> = {
  trout: { deep: 2, at: [8, 11, 4], band: [3, 6], most: 12 },
  char: { deep: 2, at: [11, 5, 0], band: [2, 5], most: 9 },
  reef_fish: { deep: 2, at: [0, 1.5, 16], band: [4, 8], most: 14 },
  pufferfish: { deep: 3, at: [0, 0.4, 4], band: [1, 3], most: 4 },
  squid: { deep: 4, at: [4, 5, 5], band: [2, 4], most: 5 },
  dolphin: { deep: 5, at: [0.4, 3, 4.5], band: [3, 5], most: 5 },
  nautilus: { deep: 7, at: [0.5, 2, 3], band: [1, 2], most: 2 },
  glow_squid: { deep: 8, at: [5, 5, 5], band: [2, 4], most: 4 },
};
/** How many there may be of all of them together. */
const SHOALS = 24;

/**
 * How likely it is, five times a second for as long as the sun shines on somebody, that a pegasus comes down near them: about once in eight days.
 * It likes wide meadows, and takes other land only that often.
 */
const MARVEL = 1 / 24000, ELSEWHERE = 0.3;
const AIRY = new Set<number>([Biome.Meadow, Biome.Blossom, Biome.Alpine]);
/** Ticks after which somebody who comes back to a village reads its name again. */
const AWAY = 6000;

/** Who turns up near people, and when. */
export class Comers {
  private readonly g: Stage;
  private readonly m: Mobs;
  /** Who turns up in the Nether, in the End, and within old walls. */
  private readonly out: Outland;
  constructor(g: Stage, m: Mobs) { this.g = g; this.m = m; this.out = new Outland(g, m, this); }

  /** Those who live in old walls, and which of them have moved in already. */
  get lodgers(): Set<string> { return this.out.lodged; }
  lodge(c: Chunk) { this.out.settle(c); }

  /** A moment in the life of somebody, five times a second. */
  tick(p: Person) {
    if (realmOf(p.body.x)) { this.out.tick(p); return; } // nothing of the Overworld lives there
    this.greet(p);
    this.bats(p);
    this.shoals(p);
    this.m.raids.morning(p);
    this.m.giants.near(p);
    this.waders(p);
    this.marvel(p);
    if (this.g.peaceful) return;
    this.m.raids.patrol(p);
    this.lairs(p);
    this.prowl(p);
    this.slimes(p);
    this.waters(p);
    this.pack(p);
    this.kites(p);
    this.omen(p);
    this.wails(p);
    this.hush(p);
  }

  /** By its key, when somebody was last in which village. */
  private readonly visits = new WeakMap<Person, Map<string, number>>();
  /** Tells whoever comes to a village where they are. */
  private greet(p: Person) {
    const { g } = this, b = p.body, q = this.out.within(b.x, b.y, b.z, 'village');
    let seen = this.visits.get(p);
    const woke = !seen; // whoever comes into the world there has been there before
    if (!seen) this.visits.set(p, (seen = new Map()));
    if (!q || p.dead || b.y > q.y1 - 6 || b.x < q.x0 + 4 || b.x > q.x1 - 4 || b.z < q.z0 + 4 || b.z > q.z1 - 4) return; // its box reaches high up into the air, and a little out into the fields
    const at = seen.get(q.key), { raid } = this.m.raids;
    seen.set(q.key, g.tick);
    if (woke || (at !== undefined && g.tick - at < AWAY) || (raid && Math.hypot(raid.home[0] - b.x, raid.home[2] - b.z) < 128)) return;
    const name = g.sim.stones.townOf(q);
    p.hear((q.plan as Village).lost ? `This is ${name}. Nobody lives here any more` : `You have come to ${name}`);
  }

  pick(who: Weights): MobKey { let roll = this.g.rng.next() * who.reduce((s, w) => s + w[1], 0); for (const [key, w] of who) { roll -= w; if (roll <= 0) return key; } return who[0]![0]; }
  around(p: Person, who: (m: Mob) => boolean) { const b = p.body; return this.m.list.reduce((k, m) => k + (who(m) && !m.dead && Math.abs(m.body.x - b.x) < 128 && Math.abs(m.body.z - b.z) < 128 ? 1 : 0), 0); }
  /** A place some way off, or null where nothing is loaded. */
  aside(p: Person, near: number, far: number): [number, number] | null {
    const r = this.g.rng, a = r.range(0, Math.PI * 2), d = r.range(near, far), x = Math.floor(p.body.x + Math.cos(a) * d), z = Math.floor(p.body.z + Math.sin(a) * d);
    return this.g.world.loaded(x, z) ? [x, z] : null;
  }

  /** Night creatures gather where neither sky nor fire gives light: outside at night, in shaded hollows and cave mouths by day, and in dark caves at any time. */
  private prowl(p: Person) {
    const g = this.g, r = g.rng, b = p.body, { y: Y } = b, flat = !!g.world.terrain?.flat;
    const px = Math.floor(b.x), py = Math.floor(Y + 0.5), pz = Math.floor(b.z);
    const skyHere = g.world.lightAt(px, py, pz).sky, topHere = g.world.topSolid(px, pz, false);
    const under = !flat && (skyHere === 0 || Y < topHere - 4);
    if (!under || flat) {
      const day = g.murk < 8, tries = day ? 2 : 1;
      if (r.chance(day ? 0.65 : 0.03) && this.crowd(p, false) < CROWD) {
        for (let t = 0; t < tries; t++) {
          const at = this.aside(p, 24, 64);
          if (!at) continue;
          const [x, z] = at, top = g.world.topSolid(x, z, false);
          if (top < 0) continue;
          let y = top + 1;
          if (!this.dark(x, y, z) && !flat && g.murk < 8) {
            const lo = Math.max(4, Math.floor(Y) - 14), hi = Math.min(top - 1, Math.floor(Y) + 12);
            if (hi < lo) continue;
            const mouth = this.caveFloor(x, z, lo, hi, true);
            if (mouth < 0) continue;
            y = mouth;
          }
          if (this.spawnAt(p, x, y, z, Y)) break;
        }
      }
    }
    if (!flat && r.chance(under ? 0.95 : 0.5) && this.crowd(p, true) < CROWD) {
      const tries = under ? 2 : 1;
      for (let t = 0; t < tries; t++) {
        const at = this.aside(p, 24, under ? 56 : 60);
        if (!at) continue;
        const [x, z] = at, top = g.world.topSolid(x, z, false);
        const lo = Math.max(4, Math.floor(Y) - 24), hi = Math.min(top - 2, Math.floor(Y) + 20);
        if (hi < lo) continue;
        const y = this.caveFloor(x, z, lo, hi, false);
        if (y >= 0 && this.spawnAt(p, x, y, z, Y)) break;
      }
    }
  }
  /** Counts prowling creatures near the player in either open-sky places or pitch-dark caves so neither starves the other. */
  private crowd(p: Person, deep: boolean): number {
    const g = this.g, Y = p.body.y;
    return this.around(p, (m) => (m.spec.hostile || m.stray || m.kind === 'lankin' || m.kind === 'brimstone' || m.kind === 'hollow_brock') && !m.spec.swims && !m.spec.flies && !m.wit?.stays && Math.abs(m.body.y - Y) < 48 && (g.world.lightAt(Math.floor(m.body.x), Math.floor(m.body.y + 0.5), Math.floor(m.body.z)).sky === 0) === deep);
  }
  /** Scans a column between `lo` and `hi` for a standable cave floor (with sky light when `mouth` is true, or pitch-dark otherwise). */
  private caveFloor(x: number, z: number, lo: number, hi: number, mouth: boolean): number {
    const g = this.g, y0 = g.rng.int(lo, hi);
    const fits = (y: number) => {
      const under = g.get(x, y - 1, z) & 255, at = g.get(x, y, z) & 255;
      if (B.OPAQUE[under] !== 1 || B.IS_LEAF[under] || B.SOLID[at] || B.KIND[at] === 4 || B.SOLID[g.get(x, y + 1, z) & 255]) return false;
      const sky = g.world.lightAt(x, y, z).sky;
      return mouth ? sky > 0 && sky <= 7 : sky === 0;
    };
    for (let y = y0; y >= lo; y--) if (fits(y)) return y;
    for (let y = y0 + 1; y <= hi; y++) if (fits(y)) return y;
    return -1;
  }
  private spawnAt(p: Person, x: number, y: number, z: number, Y: number): boolean {
    const g = this.g, r = g.rng, deep = g.world.lightAt(x, y, z).sky === 0, most = !g.world.terrain?.flat && y < 27 && deep ? 7 : 0;
    if (Math.abs(y - Y) > 40 || !this.dark(x, y, z, most) || (y < 45 && this.out.within(x, y, z, 'city'))) return false; // nobody but one dares to walk about in a city of the deep
    if (g.murk > g.dim && g.world.lightAt(x, y, z).sky - g.dim > 7 && !r.chance(BOLDER)) return false;
    if (this.crowd(p, deep) >= CROWD) return false;
    const kind = this.whom(x, y, z);
    if (!BOLD.has(kind) && !this.dark(x, y, z)) return false;
    let made = 0;
    for (let i = r.int(...(BANDS[kind] ?? [1, 1])), k = 0; i > 0 && k < 12; k++) if (this.place(kind, k ? x + r.int(-4, 4) : x, y, k ? z + r.int(-4, 4) : z)) { i--; made++; }
    return made > 0;
  }
  /** In one out of ten 16x16 squares, slimes appear below y = 40 in any light — in caves and across flat worlds by day. */
  private slimes(p: Person) {
    const g = this.g, r = g.rng, { terrain } = g.world, { y: Y } = p.body;
    if (!terrain || Y > 60 || !r.chance(terrain.flat ? 0.35 : 0.25) || this.around(p, (m) => m.kind === 'slime') >= 6) return;
    const at = this.aside(p, 24, 56);
    if (!at || !slimeChunk(g.world.seed, at[0], at[1])) return;
    const [x, z] = at;
    let y = -1;
    if (terrain.flat) {
      y = g.world.topSolid(x, z, false) + 1;
    } else {
      const lo = Math.max(4, Math.floor(Y) - 24), hi = Math.min(39, Math.floor(Y) + 20);
      if (hi < lo) return;
      const y0 = r.int(lo, hi);
      const ok = (yy: number) => { const u = g.get(x, yy - 1, z) & 255, a = g.get(x, yy, z) & 255; return B.OPAQUE[u] === 1 && !B.IS_LEAF[u] && !B.SOLID[a] && B.KIND[a] !== 4 && !B.SOLID[g.get(x, yy + 1, z) & 255]; };
      for (let yy = y0; yy >= lo && y < 0; yy--) if (ok(yy)) y = yy;
      for (let yy = y0 + 1; yy <= hi && y < 0; yy++) if (ok(yy)) y = yy;
    }
    if (y < 4 || y >= 40 || Math.abs(y - Y) > 32 || this.out.within(x, y, z, 'city')) return;
    const under = g.get(x, y - 1, z) & 255, cur = g.get(x, y, z) & 255;
    if (B.OPAQUE[under] !== 1 || B.IS_LEAF[under] || B.SOLID[cur] || B.KIND[cur] === 4) return;
    const s = SPECIES.slime, coat = this.m.colour('slime', x, z), k = s.sizes?.[coat] ?? 1;
    if (g.distance3(x + 0.5, y, z + 0.5) < 24 || !free(g.get, x + 0.5, y, z + 0.5, s.w * k, s.h * k)) return;
    this.m.add('slime', x + 0.5, y, z + 0.5, false, coat);
  }
  /** Which kind belongs to a dark place. */
  whom(x: number, y: number, z: number): MobKey {
    const g = this.g, r = g.rng, sky = g.world.lightAt(x, y, z).sky, open = !!g.world.terrain?.flat || sky > 0 || (!g.world.terrain && y > 58), biome = habitat(g.world.biomeAt(x, z));
    let kind = this.pick(open ? (biome === Biome.Marsh ? BOG : NIGHTLY) : y < 60 && this.out.within(x, y, z, 'hold') ? HOLLOWS : y < 27 ? EMBERS : y < 42 ? DEPTHS : HOLLOWS);
    if (kind === 'lankin' && g.skies.over(x, y, z) === RAIN) kind = 'zombie'; // rain burns it
    if (!open) return kind;
    // the dry, the cold and the wet lands have their own
    if (biome === Biome.Birchwood && r.chance(0.14)) return 'gnarl';
    const dry = biome === Biome.Dunes || biome === Biome.Canyon, cold = biome === Biome.Snowfield || biome === Biome.Alpine || (biome === Biome.Taiga && r.chance(0.4));
    if (dry && r.chance(0.10)) return 'dust_devil';
    if (kind === 'zombie') return dry && r.chance(0.8) ? 'mummy' : cold && r.chance(0.7) ? 'draugr' : r.chance(0.05) ? 'moonstruck' : kind;
    if (kind === 'skeleton') return dry && r.chance(0.5) ? 'dustbones' : cold && r.chance(0.8) ? 'rimebones' : biome === Biome.Marsh && r.chance(0.5) ? 'mirebones' : kind;
    return kind;
  }
  /** Puts one down on the floor closest to a place, if it is dark there and there is room. */
  private place(kind: MobKey, x: number, y: number, z: number): Mob | null {
    const g = this.g, s = SPECIES[kind], r = g.rng, coat = this.m.colour(kind, x, z), k = s.sizes?.[coat] ?? 1, flat = !!g.world.terrain?.flat;
    for (let dy = 2; dy >= -2; dy--) {
      const yy = y + dy;
      if (yy < 4 || (yy < 45 && this.out.within(x, yy, z, 'city'))) continue;
      const most = BOLD.has(kind) && !flat && yy < 27 && g.world.lightAt(x, yy, z).sky === 0 ? 7 : 0;
      if (!this.dark(x, yy, z, most) || !free(g.get, x + 0.5, yy, z + 0.5, s.w * k, s.h * k) || g.distance3(x + 0.5, yy, z + 0.5) < 24) continue;
      const m = this.m.add(kind, x + 0.5, yy, z + 0.5, s.undead && !s.flies && kind !== 'sootbones' && ROTTEN.has(kind) && r.chance(0.05), coat);
      m.stray = kind === 'puffcap';
      if (kind === 'spider' && r.chance(0.02)) this.m.add('skeleton', m.body.x, m.body.y, m.body.z).climb(m);
      const mount = m.grow ? (ROTTEN.has(kind) && r.chance(0.05) ? 'hen' : null) : !flat && yy < 58 ? null : kind === 'zombie' && r.chance(0.03) ? 'grave_horse' : kind === 'mummy' && r.chance(0.05) ? 'grave_camel' : null;
      if (mount) this.seat(m, mount);
      return m;
    }
    return null;
  }
  /** Some do not come on their own feet. */
  seat(m: Mob, kind: MobKey) {
    const g = this.g, b = m.body, s = SPECIES[kind];
    if (!free(g.get, b.x, b.y, b.z, s.w, s.h + 1)) return;
    const q = this.m.add(kind, b.x, b.y, b.z);
    q.stray = true;
    if (kind === 'hen') q.coat = 0;
    m.climb(q);
  }
  /** At home from the first day: the people of the homesteads, a cat for most of them, and what reigns over the deepest places in the sea. */
  settle(c: Chunk, first = true) {
    const g = this.g, r = g.rng, { terrain } = g.world;
    if (!terrain) return;
    if (terrain.helix) {
      if (first) populateHelixChunk(c, g, this.m);
      return;
    }
    const deep = g.peaceful ? null : this.lair(c.cx, c.cz), bed = deep ? this.floor(...deep, 6) : 0;
    if (deep && bed) { let y = bed + 1; while (y < SEA - 1 && (g.get(deep[0], y, deep[1]) & 255) !== B.WATER) y++; const m = this.m.add('great_angler', deep[0] + 0.5, y, deep[1] + 0.5); m.wit!.stays = true; }
    const s = homesteadAt(terrain, Math.floor(c.cx / 7), Math.floor(c.cz / 7));
    if (!s || s.x >> 5 !== c.cx || s.z >> 5 !== c.cz) return;
    if (this.people(s) && first) this.homes.add(chunkKey(c.cx, c.cz));
    if (!r.chance(0.7)) return;
    for (let i = 0; i < 40; i++) {
      const x = s.x + r.int(-3, s.w + 2), z = s.z + r.int(-3, s.d + 4), y = g.world.topSolid(x, z, false) + 1;
      if (x >> 5 === c.cx && z >> 5 === c.cz && Math.abs(y - s.y) < 2 && free(g.get, x + 0.5, y, z + 0.5, SPECIES.cat.w, SPECIES.cat.h)) { this.m.add('cat', x + 0.5, y, z + 0.5); return; }
    }
  }
  /** Two or three grown-ups with different trades live there, some of them with a child, and one house in three has a guard. Nobody moves into a house in which somebody has already built or broken something. */
  private people(s: Homestead): boolean {
    const r = this.g.rng, mid = s.x + (s.w >> 1) + 0.5, poor = isPoor(s);
    if (!this.untouched(s)) return false;
    const trades = Array.from({ length: RUSTIC }, (_, i) => i), grown = r.int(2, 3), wet = this.waterside(s);
    if (!wet) trades.splice(JOBS.indexOf('fisher'), 1);
    let k = 1;
    for (let i = 0; i < grown; i++) this.m.lodge('settler', mid, s.y, s.z + 0.5 + k++, false, trades.splice(r.int(0, trades.length - 1), 1)[0]! + (r.chance(0.5) ? RUSTIC : 0), poor);
    if (r.chance(0.4)) this.m.lodge('settler', mid, s.y, s.z + 0.5 + k++, true, r.int(0, RUSTIC * 2 - 1), poor);
    if (r.chance(0.34) && !poor) this.m.lodge('iron_golem', mid, s.y, s.z + s.d + 2.5, false, 0);
    return true;
  }
  /** Is a house still the way it has always been? People may have come and gone through the door. */
  private untouched(s: Homestead): boolean {
    for (let cx = (s.x >> 5); cx <= (s.x + s.w - 1) >> 5; cx++) for (let cz = (s.z >> 5); cz <= (s.z + s.d - 1) >> 5; cz++) for (const [i, v] of this.g.world.edits.get(chunkKey(cx, cz)) ?? []) {
      const y = i & 255, x = cx * CS + ((i >> 8) & (CS - 1)), z = cz * CS + (i >> 13);
      if (x >= s.x && x < s.x + s.w && z >= s.z && z < s.z + s.d && y >= s.y - 1 && y < s.y + s.tall + 2 && !B.DOORS.has(v & 255)) return false;
    }
    return true;
  }
  /** Houses that somebody has just come across and that are still as bare as they were built, by the chunk of their north west corner. */
  readonly homes = new Set<number>();
  /** As soon as all of a new house is there it gets what its people own, one house at a time. That happens once and never again. */
  movers() {
    const { g, homes } = this, { world } = g, { terrain } = world;
    if (terrain) for (const k of homes) {
      const s = homesteadAt(terrain, Math.floor((Math.floor(k / 65536) - 32768) / 7), Math.floor((k % 65536 - 32768) / 7));
      if (s) {
        if (![s.x - 1, s.x + s.w + 5].every((x) => [s.z - 1, s.z + s.d].every((z) => world.loaded(x, z)))) continue;
        if (g.people.some(({ body: b }) => b.x > s.x && b.x < s.x + s.w && b.z > s.z && b.z < s.z + s.d && Math.abs(b.y - s.y) < 4)) continue; // nobody should find themselves inside a cupboard
        if (this.untouched(s)) this.moveIn(s);
      }
      homes.delete(k);
      return;
    }
  }
  private moveIn(s: Homestead) {
    const { g } = this, { sets, lays, shows, free: room } = (isPoor(s) ? neglect : furnish)(s, g.get);
    for (const [x, y, z, v] of sets) { g.world.set(x, y, z, v); if (PIECE[v & 255]) g.sim.placed(x, y, z, v & 255); }
    for (const l of lays) g.clad(...l);
    for (const [x, y, z, keys] of shows) { g.sim.shown.set(pos(x, y, z), keys.map((key) => (key ? { key, n: 1 } : null))); g.exhibited(x, y, z); }
    // whoever stands where there is a table now steps aside
    let k = 0;
    for (const { dead, body: b } of this.m.list) if (!dead && room.length && b.x > s.x && b.x < s.x + s.w && b.z > s.z && b.z < s.z + s.d && Math.abs(b.y - s.y) < 2 && !free(g.get, b.x, b.y, b.z, b.w, b.h)) { const [x, y, z] = room[k++ % room.length]!; b.put(x + 0.5, y, z + 0.5); }
  }
  /** Is there water in which one could fish? */
  private waterside(s: Homestead): boolean { const { terrain } = this.g.world, c = newColumn(); for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283, d = 10 + (i % 3) * 6; if (terrain!.sample(Math.floor(s.x + s.w / 2 + Math.cos(a) * d), Math.floor(s.z + s.d / 2 + Math.sin(a) * d), c).h < SEA - 1) return true; } return false; }
  /** How warm the water is at a place: 0 cold, 1 mild, 2 warm. */
  private warmth(x: number, z: number): 0 | 1 | 2 { const { terrain } = this.g.world, t = terrain ? terrain.sample(x, z, ground).temp : 0; return t < -0.17 ? 0 : t < 0.14 ? 1 : 2; }
  /** Fish and whoever lives on them, in every water that is deep enough. */
  private shoals(p: Person) {
    const g = this.g, r = g.rng;
    if (p.body.y < 40 || p.body.y > 100 || !r.chance(0.3)) return;
    const at = this.aside(p, 18, 46);
    if (!at) return;
    const [x, z] = at, y = this.floor(x, z);
    if (!y) return;
    const deep = SEA - y, marsh = habitat(g.world.biomeAt(x, z)) === Biome.Marsh;
    if (marsh) { // ponds have their own
      if (r.chance(0.25) && this.around(p, (m) => m.kind === 'axolotl') < 3) this.school('axolotl', x, y, z, r.int(1, 3), true);
      return;
    }
    const all = this.around(p, (m) => !!m.spec.swims), warm = this.warmth(x, z), l = g.world.lightAt(x, y, z), who: [MobKey, number][] = [];
    if (all >= SHOALS) return;
    for (const [kind, w] of Object.entries(WATERS) as [MobKey, Water][]) if (deep >= w.deep && w.at[warm] && (kind !== 'glow_squid' || (l.block < 4 && l.sky - g.dim < 7))) who.push([kind, w.at[warm]]);
    const kind = this.pick(who), w = WATERS[kind]!, few = this.around(p, (m) => m.kind === kind);
    if (few < w.most) this.school(kind, x, y, z, Math.min(r.int(...w.band), w.most - few));
  }
  /** Some of a kind next to each other in the water, all of one colour if they are fish. */
  private school(kind: MobKey, x: number, y: number, z: number, n: number, motley = false) {
    const g = this.g, r = g.rng, s = SPECIES[kind], coat = this.m.colour(kind, x, z), Y = kind === 'nautilus' || kind === 'glow_squid' ? y + r.int(0, 2) : r.int(y, SEA - 1);
    for (let k = 0; n > 0 && k < 14; k++) {
      const px = x + (k ? r.range(-2.5, 2.5) : 0.5), py = Y + (k ? r.range(-1, 1) : 0), pz = z + (k ? r.range(-2.5, 2.5) : 0.5), own = motley || s.sizes ? this.m.colour(kind, x, z) : coat;
      if (!B.WET[g.get(Math.floor(px), Math.floor(py), Math.floor(pz)) & 255] || !free(g.get, px, py, pz, s.w, s.h) || g.distance(px, pz) < 14) continue;
      this.m.add(kind, px, py, pz, kind === 'nautilus' && r.chance(0.08), own);
      n--;
    }
  }
  /** Where a great angler lives there are others that would like to be one. */
  private lairs(p: Person) {
    const g = this.g, r = g.rng, b = p.body;
    if (!r.chance(0.06)) return;
    const old = this.m.list.find((m) => m.kind === 'great_angler' && !m.dead && Math.hypot(m.body.x - b.x, m.body.z - b.z) < 64);
    if (!old || this.m.list.filter((m) => m.kind === 'anglerfish' && !m.dead && m.near(old.body) < 48).length >= 5) return;
    const x = Math.floor(old.body.x + r.range(-20, 20)), z = Math.floor(old.body.z + r.range(-20, 20)), y = g.world.loaded(x, z) ? this.floor(x, z, 4) : 0, s = SPECIES.anglerfish;
    if (y && g.distance(x, z) > 16 && free(g.get, x + 0.5, y + 1, z + 0.5, s.w, s.h)) this.m.add('anglerfish', x + 0.5, y + 1, z + 0.5);
  }
  /** Is this the middle of a place where one of them reigns? The sea has to be deep there. */
  lair(cx: number, cz: number): [number, number] | null {
    const { terrain } = this.g.world, i = Math.floor(cx / REALM), j = Math.floor(cz / REALM), x = cx * 32 + 16, z = cz * 32 + 16;
    if (!terrain || cx !== i * REALM + 1 || cz !== j * REALM + 1 || rand3(i, 11, j, g64(this.g.world.seed)) >= REIGNS) return null;
    const c = terrain.sample(x, z, ground);
    return c.biome === Biome.Ocean && c.h < DEEP_SEA ? [x, z] : null;
  }
  /** Bats hang around in caves. They mind nobody, so they are there in peaceful worlds as well. */
  private bats(p: Person) {
    const g = this.g, r = g.rng, b = p.body;
    if (g.world.terrain?.flat || b.y > 66 || !r.chance(0.12) || this.around(p, (m) => m.kind === 'bat') >= 5) return;
    const at = this.aside(p, 14, 48);
    if (!at) return;
    const [x, z] = at;
    let y = r.int(Math.max(5, Math.floor(b.y) - 16), Math.min(62, Math.floor(b.y) + 18));
    if (g.get(x, y, z)) return;
    while (y < 64 && !g.get(x, y + 1, z)) y++;
    if (y >= 64 || !B.OPAQUE[g.get(x, y + 1, z) & 255] || g.world.lightAt(x, y, z).sky > 0 || g.world.lightAt(x, y, z).block > 5) return;
    for (let i = r.int(1, 3); i > 0; i--) { const m = this.m.add('bat', x + 0.5 + r.range(-0.2, 0.2), y + 1 - SPECIES.bat.h, z + 0.5 + r.range(-0.2, 0.2)); m.sits = i === 1; }
  }
  /** Once in a while a horse stands alone in the dark, saddled for nobody. It is better not to go there. */
  private omen(p: Person) {
    const g = this.g, r = g.rng, Y = p.body.y;
    if (!g.isNight || (!g.world.terrain?.flat && Y < 60) || g.days < 2 || !r.chance(1 / 4200) || this.around(p, (m) => m.kind === 'bone_horse') > 0) return;
    const at = this.aside(p, 24, 48);
    if (!at) return;
    const [x, z] = at, y = g.world.topSolid(x, z, false) + 1;
    if (Math.abs(y - Y) <= 20) this.trap(x, y, z);
  }
  /** It stands there from now on, and waits. Lightning leaves one behind as well, once in a while. */
  trap(x: number, y: number, z: number) {
    const { g } = this;
    if (!LAIR.has(g.get(x, y - 1, z) & 255) || !free(g.get, x + 0.5, y, z + 0.5, 1.2, 2.6)) return;
    const m = this.m.add('bone_horse', x + 0.5, y, z + 0.5);
    m.stray = true;
    lure(m);
  }
  /** What walks on the bottom where the light does not reach, and everywhere in the water at night. */
  private waters(p: Person) {
    const g = this.g, r = g.rng;
    if (!r.chance(0.12)) return;
    const at = this.aside(p, 24, 54);
    if (!at || this.around(p, (m) => m.kind === 'tidewalker') >= (this.m.giants.lived(p.body.x, p.body.z) ? 2 : 4)) return;
    const [x, z] = at, Y = Math.floor(p.body.y), y = this.floor(x, z);
    if (!y || Math.abs(y - Y) > 44) return;
    const l = g.world.lightAt(x, y, z), warm = l.warm ?? l.block, cool = l.cool ?? 0;
    if (warm > 0 || cool > 7 || l.sky - g.murk > 10 || !free(g.get, x + 0.5, y, z + 0.5, 0.6, 1.95)) return;
    const m = this.m.add('tidewalker', x + 0.5, y, z + 0.5, r.chance(0.05));
    if (!m.grow && SEA - y > 4 && r.chance(0.06)) { m.coat = 1; this.seat(m, 'grave_nautilus'); } // one that rides has a harpoon
  }
  /** The lowest cell of the open water at a place, 0 where there is none or it is too shallow to hide in. */
  floor(x: number, z: number, deep = 2): number { const g = this.g; let y = SEA - 1; if (!B.WET[g.get(x, y, z) & 255]) y--; const top = y; while (y > 4 && B.WET[g.get(x, y, z) & 255]) y--; return top - y >= deep ? y + 1 : 0; }
  /** A pack of wolves comes by, now and then in the course of a night. */
  private pack(p: Person) {
    const g = this.g, r = g.rng, Y = p.body.y;
    if (!g.isNight || !r.chance(1 / 300) || this.around(p, (m) => m.stray && m.kind === 'wolf') > 2) return;
    const at = this.aside(p, 32, 64);
    if (at) for (let i = r.int(2, 4); i > 0; i--) {
      const px = at[0] + r.int(-3, 3), pz = at[1] + r.int(-3, 3);
      if (!g.world.loaded(px, pz) || g.distance(px, pz) < 24) continue;
      const y = g.world.topSolid(px, pz, false) + 1, l = g.world.lightAt(px, y, pz);
      if (Math.abs(y - Y) > 40 || l.block > 0 || l.sky < 8 || !LAIR.has(g.get(px, y - 1, pz) & 255) || !free(g.get, px + 0.5, y, pz + 0.5, SPECIES.wolf.w, SPECIES.wolf.h)) continue;
      const m = this.m.add('wolf', px + 0.5, y, pz + 0.5);
      m.stray = true;
      m.coat = this.m.colour('wolf', px, pz, true);
    }
  }
  /** Those who have not slept for three days see things in the sky, and they are real. */
  private kites(p: Person) {
    const g = this.g, r = g.rng, b = p.body, x = Math.floor(b.x), z = Math.floor(b.z), y = Math.floor(b.y);
    if (!g.isNight || (!g.world.terrain?.flat && b.y < 62) || !r.chance(1 / 420) || p.dead || p.creative || g.weary(p) < 3 || !r.chance(1 - 2 / g.weary(p)) || g.world.lightAt(x, y + 1, z).sky < 15 || this.around(p, (m) => m.kind === 'nightkite') > 2) return;
    for (let i = r.int(1, 3); i > 0; i--) { const X = b.x + r.range(-10, 10), Z = b.z + r.range(-10, 10), Y = Math.min(245, y + r.int(20, 34)); if (free(g.get, X, Y, Z, 1, 0.6)) this.m.add('nightkite', X, Y, Z); }
  }
  /** Herons stand about on the magma, where nobody else would. */
  private waders(p: Person) {
    const g = this.g, r = g.rng, Y = p.body.y;
    if (g.world.terrain?.flat || Y > 46 || !r.chance(0.2) || this.around(p, (m) => m.kind === 'ember_heron' && !m.saddled) >= 5) return;
    const at = this.aside(p, 18, 56);
    if (at) for (let i = r.int(1, 3); i > 0; i--) {
      const x = at[0] + r.int(-3, 3), z = at[1] + r.int(-3, 3);
      let y = Math.min(30, Math.floor(Y) + 6);
      while (y > 1 && !g.get(x, y - 1, z)) y--;
      if ((g.get(x, y - 1, z) & 255) !== B.MAGMA || !g.world.loaded(x, z) || g.distance(x, z) < 16 || this.out.within(x, y, z, 'city') || !free(g.get, x + 0.5, y, z + 0.5, 0.9, 1.8)) continue;
      const m = this.m.add('ember_heron', x + 0.5, y, z + 0.5);
      if (!g.peaceful && r.chance(0.04)) this.m.add('brock', m.body.x, y, m.body.z).climb(m);
    }
  }
  /** Hardly anybody has ever seen one. */
  private marvel(p: Person) {
    const g = this.g, r = g.rng, b = p.body;
    if (!g.sunny || p.dead || (!g.world.terrain?.flat && b.y < 58) || !r.chance(MARVEL) || !(AIRY.has(habitat(g.world.biomeAt(Math.floor(b.x), Math.floor(b.z)))) || r.chance(ELSEWHERE)) || this.around(p, (m) => m.kind === 'pegasus' && m.owner === null)) return;
    for (let i = 0; i < 6; i++) { const at = this.aside(p, 26, 44); if (at && this.descend(p, ...at)) return; } // woods and steep slopes have few places for it
  }
  /** A pegasus comes down out of the sky to graze somewhere around there. Returns null when there is no meadow for it. */
  descend(p: Person, x: number, z: number): Mob | null {
    const g = this.g, r = g.rng, b = p.body, s = SPECIES.pegasus, to = meadow(g, x, z, 10);
    if (to) for (let i = 0, a = Math.atan2(to[2] - b.z, to[0] - b.x); i < 12; i++) {
      const way = a + r.range(-0.9, 0.9), d = 74 - i * 4, X = to[0] + Math.cos(way) * d, Z = to[2] + Math.sin(way) * d, Y = Math.min(238, Math.max(to[1], g.world.topSolid(Math.floor(X), Math.floor(Z))) + r.range(26, 34));
      if (g.distance(X, Z) > 104 || !g.world.loaded(Math.floor(X), Math.floor(Z)) || !free(g.get, X, Y, Z, s.w, s.h)) continue;
      const m = this.m.add('pegasus', X, Y, Z);
      if (m.wit instanceof Pegasus) m.wit.visit(to);
      m.yaw = m.yawPrev = Math.atan2(to[0] - X, to[2] - Z);
      m.say('alert');
      p.hear('Something with wings comes down out of the sky');
      return m;
    }
    return null;
  }
  /** Over dry land something wails in the night, but not where people live: whoever wants to see one has to go out there. */
  private wails(p: Person) {
    const g = this.g, r = g.rng;
    if (!g.isNight || p.body.y < 58 || !r.chance(1 / 500) || this.around(p, (m) => m.kind === 'dirge') > 0) return;
    const at = this.aside(p, 32, 60);
    if (!at || [[p.body.x, p.body.z] as const, at].some(([x, z]) => this.m.giants.lived(x, z))) return;
    const [x, z] = at, biome = habitat(g.world.biomeAt(x, z)), y = g.world.topSolid(x, z) + r.int(10, 18);
    if ((biome === Biome.Dunes || biome === Biome.Canyon) && y < 240 && free(g.get, x + 0.5, y, z + 0.5, 5, 5)) this.m.add('dirge', x + 0.5, y, z + 0.5);
  }

  /** Where somebody was a moment ago, and what they have already woken: how many noises were too much, and when the last one was. */
  private readonly trail = new WeakMap<Person, [number, number]>();
  private readonly woken = new Map<string, { n: number; at: number }>();
  /** One in ten places far below is hushed. Whoever is loud there gets three warnings. */
  hushed(x: number, z: number) { return rand3(Math.floor(x / 64), 7, Math.floor(z / 64), g64(this.g.world.seed)) < 0.1; }
  private hush(p: Person) {
    const g = this.g, r = g.rng, b = p.body, was = this.trail.get(p), key = p.name.toLowerCase();
    this.trail.set(p, [b.x, b.z]);
    if (g.world.terrain?.flat || b.y > 40 || p.dead || p.creative) return;
    const far = was ? Math.hypot(b.x - was[0], b.z - was[1]) : 0;
    if (far > 0.45 && far < 4 && b.onGround && !p.sneaking) g.din(b.x, b.y, b.z, far > 1 ? 1.2 : 1, p);
    if ((b.y > 26 || !this.hushed(b.x, b.z)) && !this.out.within(b.x, b.y, b.z, 'city')) return;
    const w = this.woken.get(key) ?? { n: 0, at: -1e6 };
    if (r.chance(0.12)) g.fx.sparkle(b.x + r.range(-7, 7), b.y + r.range(0.2, 2.5), b.z + r.range(-7, 7), 1, [0.2, 1.1, 1.0]);
    if (g.tick - w.at < 160 || this.m.list.some((m) => m.kind === 'delver' && !m.dead && m.near(b) < 64)) return;
    const loud = g.dins.some((n) => n.by === p && g.tick - n.at < 5 && r.chance(0.08 * n.loud));
    if (!loud) { if (w.n && g.tick - w.at > 12000) this.woken.set(key, { n: w.n - 1, at: g.tick }); return; }
    const n = w.n + 1;
    this.woken.set(key, { n: n > 3 ? 0 : n, at: g.tick });
    g.audio.play('hearts', b.x, b.y - 4, b.z, 0.3 + 0.2 * n);
    if (n <= 3) { p.hear(['It is so quiet down here that every step echoes', 'Something below has stopped to listen. Go softly', 'It is close now. Not another sound!'][n - 1]!); if (n > 1) p.dose({ effect: 'gloom', level: 1, ticks: 200 }, 1, 'the dark'); return; }
    this.rouse(p);
  }
  /** It comes out of the ground not far from whoever has woken it. */
  rouse(p: Person): Mob | null {
    const g = this.g, r = g.rng, b = p.body, s = SPECIES.delver;
    for (let i = 0; i < 60; i++) {
      const x = Math.floor(b.x + r.range(-13, 13)) + 0.5, z = Math.floor(b.z + r.range(-13, 13)) + 0.5;
      if (Math.hypot(x - b.x, z - b.z) < 5) continue;
      for (let y = Math.floor(b.y) + 4; y > b.y - 6; y--) if (B.SOLID[g.get(Math.floor(x), y - 1, Math.floor(z)) & 255] && free(g.get, x, y, z, s.w, s.h)) return this.m.add('delver', x, y, z);
    }
    return null;
  }

  dark(x: number, y: number, z: number, most = 0): boolean {
    const g = this.g, l = g.world.lightAt(x, y, z), warm = l.warm ?? l.block, cool = l.cool ?? 0, under = g.get(x, y - 1, z) & 255, at = g.get(x, y, z) & 255;
    return warm <= most && cool <= Math.max(most, 7) && l.sky - g.murk <= 7 && B.OPAQUE[under] === 1 && !B.IS_LEAF[under] && !B.SOLID[at] && B.KIND[at] !== 4 && !B.SOLID[g.get(x, y + 1, z) & 255];
  }
}
/** Deterministic slime chunks (10% of 16x16 squares, as in the original). */
export const slimeChunk = (seed: number | undefined, x: number, z: number) => rand3(x >> 4, 41, z >> 4, g64(seed)) < 0.1;
const g64 = (seed: number | undefined) => (seed ?? 0) >>> 0;
/** Side of the squares in which one may find a great angler, in chunks, and how many of them have one if the sea is deep enough there. */
const REALM = 3, REIGNS = 0.3;
/** Lower than this the bed of the sea is deep. */
const DEEP_SEA = 55, ground = newColumn();
/** Those that also come young. */
const ROTTEN = new Set<MobKey>(['zombie', 'mummy', 'tidewalker', 'draugr', 'moonstruck']);
