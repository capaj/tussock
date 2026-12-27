import { lush } from '../core/lattice.ts';
import { TAU, clamp } from '../core/math.ts';
import { holds } from '../game/items.ts';
import { clear, fluidLevel, pickBoxes, rayBox } from '../game/physics.ts';
import type { Person, Stage } from '../game/stage.ts';
import * as B from '../world/blocks.ts';
import { Biome, habitat } from '../world/gen/biomes.ts';
import { realmOf } from '../world/realms.ts';
import { Act, flight, legsOf, rest, spot, trace, type Plan, type Spot } from './flight.ts';
import { Meadow, TALL, bloomOf, type Cell } from './meadow.ts';
import type { Mob } from './mobs.ts';
import type { Drop } from './things.ts';
import { WILDS, tiny, wild, type Guild, type Haunt, type Wild, type WildKey } from './wild.ts';

/** Those who came together stay together. */
export interface Band { x: number; z: number; lead: Flier | null; /** Swims with ducklings. */ young: boolean }
/** Somewhere to go, and what to do there. */
interface Place { x: number; y: number; z: number; act: number; yaw: number; /** The block it rests on. */ on: Cell | null; dice: number; meal?: Drop; dive?: boolean }

/** So dark that day is over. */
const DUSK = 7;
const S = spot(), T = spot();
const { Ocean, Beach, Meadow: Lea, Broadleaf, Birchwood, Blossom, Maple, Taiga, Snowfield, Alpine, Dunes, Canyon, Marsh } = Biome;
const table = (l: [number, number][], other: number) => { const t = new Array<number>(16).fill(other); for (const [b, n] of l) t[b] = n; return t; };
/** So many birds live around one person, by landscape. */
const SONGBIRDS = table([[Ocean, 0], [Beach, 4], [Lea, 13], [Broadleaf, 15], [Birchwood, 15], [Blossom, 15], [Maple, 15], [Taiga, 12], [Snowfield, 8], [Alpine, 8], [Dunes, 3], [Canyon, 6], [Marsh, 12]], 8);
const LARGE = table([[Ocean, 5], [Beach, 8], [Alpine, 2], [Dunes, 3], [Canyon, 3], [Marsh, 2]], 1);
/** How far around a person they count, and where new ones turn up: at first, and later on. */
const RANGE: Record<Guild, { r: number; first: [number, number]; later: [number, number] }> = {
  song: { r: 64, first: [7, 44], later: [36, 58] }, large: { r: 180, first: [24, 90], later: [60, 95] }, fowl: { r: 78, first: [9, 50], later: [40, 66] }, bug: { r: 40, first: [3, 26], later: [17, 32] }, night: { r: 34, first: [4, 22], later: [16, 28] },
};
const GUILDS = Object.keys(RANGE) as Guild[];
const SOIL = new Set([B.TURF, B.SNOWTURF, B.DIRT, B.SAND, B.REDSAND, B.PATH, B.LITTER, B.MOSS, B.GRAVEL, B.SNOW, B.TILLED, B.OCHRE, B.REDROCK, B.SANDSTONE, B.CLAY, B.STONE]);
/** What birds come for. */
const GRAIN = new Set(['seeds', 'wheat', 'berries', 'bread', 'crumbs']);

/** One of the small creatures that live around people without belonging to anybody. */
export class Flier {
  readonly id: number;
  readonly kind: WildKey;
  readonly wild: Wild;
  /** Which of its looks it has. */
  readonly look: number;
  /** 0..1, no two alike. */
  readonly seed: number;
  readonly band: Band;
  plan: Plan;
  /** What it does until the new plan begins. */
  last: Plan | null = null;
  /** Counts its plans. */
  news = 0;
  /** What it will do where it flies to. */
  then: Place | null = null;
  on: Cell | null = null;
  /** The tick at which it takes fright, or -1. */
  alarm = -1;
  leaving = false;
  dead = false;
  gone = false;
  /** Follows this one: the duckling's mother and its place behind her. */
  parent: Flier | null = null;
  place = 0;
  /** Where it was when it last looked around. */
  x = 0; y = 0; z = 0;
  /** Has found no place several times. */
  lost = 0;
  constructor(id: number, kind: WildKey, look: number, seed: number, band: Band, plan: Plan) { this.id = id; this.kind = kind; this.wild = wild(kind); this.look = look; this.seed = seed; this.band = band; this.plan = plan; this.x = plan.x; this.y = plan.y; this.z = plan.z; }

  /** What it is doing at a moment. */
  doing(now: number): Plan { return this.last && now < this.plan.t0 ? this.last : this.plan; }
  at(now: number, o: Spot): Spot { return trace(this.doing(now), now, this.wild.move, o); }
  begin(p: Plan) { this.last = this.plan; this.plan = p; this.news++; }
  get model() { return this.wild.looks[this.look % this.wild.looks.length]!; }
}

/** Birds, butterflies, bumblebees and the like: they turn up where somebody is, live their lives and go again. Nobody keeps count of them. */
export class Flock {
  list: Flier[] = [];
  readonly meadow: Meadow;
  protected readonly game: Stage;
  private next = 1;
  /** Where people were when life last gathered around them. */
  private readonly known = new WeakMap<Person, [number, number]>();
  constructor(game: Stage) { this.game = game; this.meadow = new Meadow(game.world); }

  /** The moment that is shown between two ticks. */
  now(alpha: number) { return this.game.tick - 1 + alpha; }

  tick() {
    const g = this.game, now = g.tick;
    if (!g.people.length) return;
    g.people.forEach((p, i) => { if ((now + i * 3) % 20 === 0) this.gather(p); });
    for (const f of this.list) {
      if (!f.dead && (now + f.id) % 3 === 0) this.watch(f);
      if (f.gone) continue;
      if (f.alarm >= 0 && now >= f.alarm && !f.dead) { f.alarm = -1; const who = g.nearest(f); this.flee(f, f.at(now, S), who.body.x, who.body.z); } else if (now >= f.plan.t0 + f.plan.span) this.decide(f);
    }
    this.list = this.list.filter((f) => !f.gone);
  }

  // ------------------------------------------------------------ who is there

  /** Clouds make nobody sleepy. */
  private isNight() { const { game: g } = this; return (g.weather.closed ? g.dusk : g.dim) > DUSK; }
  /** Rain comes down on the land around there. Nothing small flies then, and few birds do. */
  private pours(x: number, y: number, z: number) { return this.game.skies.over(x, y, z) !== 0; }
  private gather(who: Person) {
    const g = this.game, r = g.rng, { x, y, z } = who.body, X = Math.floor(x), Z = Math.floor(z);
    for (const [dx, dz] of [[0, 0], [24, 0], [-24, 0], [0, 24], [0, -24]] as const) if (!g.world.loaded(X + dx, Z + dz)) return;
    const was = this.known.get(who), first = !was || Math.hypot(was[0] - x, was[1] - z) > 90, biome = habitat(g.world.biomeAt(X, Z)), night = this.isNight();
    this.known.set(who, [x, z]);
    if (realmOf(x) || y < g.world.topSolid(X, Z, false) - 14) return; // deep below nobody would see them
    for (const guild of GUILDS) {
      const { r: far } = RANGE[guild];
      let n = 0;
      for (const f of this.list) if (f.wild.guild === guild && !f.leaving && Math.abs(f.x - x) < far && Math.abs(f.z - z) < far) n++;
      const want = Math.floor(this.room(guild, biome, x, y, z, night) * (guild === 'fowl' || !this.pours(x, y, z) ? 1 : guild === 'song' || guild === 'large' ? 0.5 : 0));
      for (let tries = first ? 14 : 1; tries > 0 && n < want; tries--) {
        const all = WILDS.filter((k) => { const w = wild(k); return w.guild === guild && !w.likes.pass && (w.home[biome] ?? 0) > 0 && (w.awake === 'night') === night; });
        if (!all.length) break;
        n += this.bring(this.pick(all, (k) => wild(k).home[biome]!), who, first);
      }
    }
    if (!night && !this.pours(x, y, z) && r.chance(first ? 0.25 : 1 / 300) && (wild('goose').home[biome] ?? 0) > 0) this.flyover(who);
  }
  private room(guild: Guild, biome: number, x: number, y: number, z: number, night: boolean): number {
    if (guild === 'song') return night ? 0 : SONGBIRDS[biome]!;
    if (guild === 'large') return night ? (biome === Lea || biome === Marsh ? 1 : 2) : LARGE[biome]!;
    if (guild === 'fowl') return night ? 0 : 6;
    if (guild === 'bug') return night ? 0 : Math.min(17, 2 + Math.floor(this.meadow.near(x, y, z, 26, this.game.tick).length / 3.5));
    return night ? 5 : 0;
  }
  private pick<K>(l: readonly K[], weight: (k: K) => number): K { let s = 0; for (const k of l) s += weight(k); let q = this.game.rng.next() * s; for (const k of l) if ((q -= weight(k)) <= 0) return k; return l.at(-1)!; }
  private haunt(k: Wild): Haunt { return this.pick(Object.keys(k.likes) as Haunt[], (h) => k.likes[h]!); }

  /** Lets some of a kind turn up around somebody. Returns how many came. */
  bring(kind: WildKey, who: Person, first = false, at?: readonly [number, number]): number {
    const g = this.game, r = g.rng, k = wild(kind), [lo, hi] = RANGE[k.guild][first ? 'first' : 'later'], band: Band = { x: 0, z: 0, lead: null, young: false }, haunt = this.haunt(k), n = r.int(...k.band), now = g.tick;
    let home: Place | null = null;
    for (let i = 0; i < 7 && !home; i++) {
      const a = r.next() * TAU, d = at ? r.next() * 3 : Math.max(k.shy + 1.5, r.range(lo, hi)), x = at?.[0] ?? who.body.x + Math.cos(a) * d, z = at?.[1] ?? who.body.z + Math.sin(a) * d;
      if (!g.world.loaded(Math.floor(x), Math.floor(z))) continue;
      home = haunt === 'sky' || haunt === 'sweep' || haunt === 'air' ? { x, y: this.floor(x, z) + (haunt === 'sky' ? (k.style === 'soar' ? r.range(20, 34) : r.range(9, 16)) : r.range(1.5, 4)), z, act: Act.Fly, yaw: r.next() * TAU, on: null, dice: 1 } : this.find(haunt, x, z, at ? 5 : k.guild === 'fowl' ? 16 : 8, who, k);
    }
    if (!home) return 0;
    band.x = home.x; band.z = home.z;
    let came = 0, mother: Flier | null = null;
    for (let i = 0; i < n; i++) {
      const look = kind === 'duck' ? Math.min(2, i) : kind === 'butterfly' && came ? band.lead!.look : r.int(0, k.looks.length - 1), p: Place | null = !i || home.act === Act.Fly ? { ...home, x: home.x + i * 1.7, y: home.y + i * 0.6 } : kind === 'duck' && i > 1 ? { ...home, x: home.x + r.range(-0.6, 0.6), z: home.z + r.range(-0.6, 0.6) } : this.find(haunt, home.x, home.z, 5, who, k);
      if (!p || (kind === 'duck' && i > 1 && (home.act !== Act.Swim || !mother))) continue;
      const f = new Flier(this.next++, kind, look, r.next(), band, rest(Act.Hover, now, 1, p.x, p.y, p.z, p.yaw, 1));
      this.next &= 0xffffff;
      if (!band.lead) band.lead = f;
      if (kind === 'duck' && i === 1) mother = f;
      if (kind === 'duck' && i > 1) { f.parent = mother; f.place = i - 1; band.young = true; }
      this.list.push(f);
      if (haunt === 'lamp') { const a = r.next() * TAU; f.on = home.on; f.plan = rest(Act.Hover, now, r.int(1, 12), home.x + Math.cos(a) * 0.9, home.y + r.range(0, 1), home.z + Math.sin(a) * 0.9, a, r.int(1, 60000)); } else if (p.act === Act.Fly) { const v = k.speed, a = p.yaw; f.plan = flight(now, { x: p.x, y: p.y, z: p.z, vx: Math.sin(a) * v, vy: 0, vz: Math.cos(a) * v }, { x: p.x + Math.sin(a) * 5, y: p.y, z: p.z + Math.cos(a) * 5, vx: Math.sin(a) * v, vy: 0, vz: Math.cos(a) * v }, v, 0, k.move); } else { this.arrive(f, p); f.plan.t0 = Math.max(0, f.plan.t0 - r.int(0, 30)); }
      f.last = null;
      came++;
    }
    return came;
  }
  /** Wild geese pass over in a wedge. */
  flyover(who: Person) {
    const g = this.game, r = g.rng, k = wild('goose'), n = r.int(...k.band), a = r.next() * TAU, dx = Math.sin(a), dz = Math.cos(a), side = r.range(-26, 26), v = k.speed, band: Band = { x: 0, z: 0, lead: null, young: false }, x0 = who.body.x - dx * 170 + dz * side, z0 = who.body.z - dz * 170 - dx * side, y0 = Math.max(this.floor(who.body.x, who.body.z), who.body.y) + r.range(24, 34);
    for (let i = 0; i < n; i++) {
      const row = Math.ceil(i / 2), s = i % 2 ? 1 : -1, x = x0 - dx * row * 1.5 + dz * s * row * 1.35 + r.range(-0.2, 0.2), z = z0 - dz * row * 1.5 - dx * s * row * 1.35 + r.range(-0.2, 0.2), y = y0 + r.range(-0.3, 0.3);
      const f = new Flier(this.next++, 'goose', 0, r.next(), band, flight(g.tick, { x, y, z, vx: dx * v, vy: 0, vz: dz * v }, { x: x + dx * 340, y: y + 3, z: z + dz * 340, vx: dx * v, vy: 0, vz: dz * v }, v, 0, k.move));
      band.lead ??= f;
      f.leaving = true;
      this.list.push(f);
    }
  }

  // ------------------------------------------------------------ places

  /** The ground, or the water above it. */
  private floor(x: number, z: number): number { const { world } = this.game, X = Math.floor(x), Z = Math.floor(z); if (!world.loaded(X, Z)) return 66; let y = world.topSolid(X, Z, false); while (B.WET[world.get(X, y + 1, Z) & 255]) y++; return y + 1; }
  /** Top of a block that something small can stand on. */
  private seat(x: number, y: number, z: number): [number, number, number] | null {
    const { get } = this.game, v = get(x, y, z), up = get(x, y + 1, z);
    if (!B.SOLID[v & 255] || B.SOLID[up & 255] || B.KIND[up & 255] === 4) return null;
    let top: readonly number[] | null = null;
    for (const b of pickBoxes(get, x, y, z, v)) if (!top || b[4] > top[4]!) top = b;
    return top && [x + (top[0]! + top[3]!) / 2, y + top[4]!, z + (top[2]! + top[5]!) / 2];
  }
  private water(x: number, y: number, z: number) { return B.WET[this.game.get(x, y, z) & 255] === 1; }

  /** Looks for a good spot of some sort around a place. Best are those that somebody can see. */
  find(haunt: Haunt, cx: number, cz: number, r: number, who: Person | null, k: Wild): Place | null {
    const g = this.game, { world, get, rng } = g, e = who?.body, tries = haunt === 'trunk' ? 70 : haunt === 'water' || haunt === 'shore' || haunt === 'reeds' ? 26 : 13, dice = rng.int(1, 60000);
    if (haunt === 'bloom') {
      const l = this.meadow.near(cx, e?.y ?? world.topSolid(Math.floor(cx), Math.floor(cz), false), cz, r, g.tick).filter((c) => !this.taken(c)), f = l.length ? rng.pick(l) : null;
      return f && { x: f[0] + 0.5, y: f[1] + TALL[Math.max(0, bloomOf(get(...f)))]!, z: f[2] + 0.5, act: Act.Bloom, yaw: rng.next() * TAU, on: f, dice };
    }
    if (haunt === 'lamp') return this.lamp(cx, cz, r, e?.y ?? 66);
    let best: Place | null = null, score = -Infinity;
    for (let i = 0; i < tries; i++) {
      const a = rng.next() * TAU, d = r * Math.sqrt(rng.next()), x = Math.floor(cx + Math.cos(a) * d), z = Math.floor(cz + Math.sin(a) * d);
      if (!world.loaded(x, z)) continue;
      const ground = world.topSolid(x, z, false);
      let s = rng.range(0, 2.4), p: Place | null = null;
      if (haunt === 'tree') {
        const top = world.topSolid(x, z);
        let y = top;
        if (top > ground + 2) for (let q = top, n = rng.int(0, 2); q > ground + 1; q--) if (B.SOLID[get(x, q, z) & 255] && !get(x, q + 1, z) && !get(x, q + 2, z)) { y = q; if (n-- <= 0) break; }
        const at = this.seat(x, y, z), leaf = B.IS_LEAF[get(x, y, z) & 255];
        if (!at || (top === ground && (get(x, y, z) & 255) === B.TURF)) continue;
        if (leaf) at[1] += 0.07; // on the twigs
        let deep = 0; // steps down beside it
        for (const [i2, j2] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (!B.SOLID[get(x + i2, y, z + j2) & 255] && !B.SOLID[get(x + i2, y - 1, z + j2) & 255]) deep++;
        if (!deep) s -= 2.5;
        if (!leaf && deep > 1) s += 1.6; // a post, a roof, a rock
        s -= Math.max(0, y - ground - 7) * 0.3 + (leaf ? Math.max(0, 3 - (y - ground)) * 0.5 : 0);
        if (leaf && e) { const dx = e.x - at[0], dz = e.z - at[2], l = Math.hypot(dx, dz) || 1; at[0] += (dx / l) * 0.33; at[2] += (dz / l) * 0.33; } else if (leaf) { at[0] += rng.range(-0.3, 0.3); at[2] += rng.range(-0.3, 0.3); }
        p = { x: at[0], y: at[1], z: at[2], act: Act.Perch, yaw: rng.next() * TAU, on: [x, y, z], dice };
      } else if (haunt === 'ground') {
        const id = get(x, ground, z) & 255, over = get(x, ground + 1, z) & 255, at = SOIL.has(id) && (!over || over === B.SNOW_LAYER) ? this.seat(x, ground, z) : null;
        if (!at || B.SOLID[get(x, ground + 2, z) & 255]) continue;
        for (let j = -1; j <= 1; j++) for (let i2 = -1; i2 <= 1; i2++) if ((i2 || j) && world.topSolid(x + i2, z + j, false) === ground) s += 0.22;
        s += id === B.TURF ? 1.5 - 4.5 * lush(x + 0.5, z + 0.5) : 1.4; // not where it would vanish in the grass
        p = { x: x + rng.range(0.2, 0.8), y: at[1] + (over ? 0.12 : 0), z: z + rng.range(0.2, 0.8), act: Act.Walk, yaw: rng.next() * TAU, on: [x, ground, z], dice };
      } else if (haunt === 'water') {
        if (!this.water(x, ground + 1, z)) continue;
        let y = ground + 1;
        while (this.water(x, y + 1, z)) y++;
        if (get(x, y + 1, z) || get(x, y + 2, z)) continue;
        for (const [i2, j2] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (this.water(x + i2, y, z + j2)) s += 0.5;
        p = { x: x + 0.5, y: y + fluidLevel(get, x, y, z, get(x, y, z)), z: z + 0.5, act: Act.Swim, yaw: rng.next() * TAU, on: null, dice };
      } else if (haunt === 'shore' || haunt === 'reeds') {
        const id = get(x, ground, z) & 255, reed = haunt === 'reeds' && (get(x, ground + 1, z) & 255) === B.REED, by = ([[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]] as const).find(([i2, j2]) => this.water(x + i2, ground, z + j2));
        if (!by) continue;
        if (reed) { let y = ground + 1; while ((get(x, y + 1, z) & 255) === B.REED) y++; s += 2; p = { x: x + 0.5, y: y + 0.96, z: z + 0.5, act: Act.Perch, yaw: Math.atan2(by[0], by[1]), on: [x, y, z], dice }; }
        else { const at = SOIL.has(id) && !get(x, ground + 1, z) ? this.seat(x, ground, z) : null; if (!at) continue; p = { x: at[0] + Math.sign(by[0]) * 0.28, y: at[1], z: at[2] + Math.sign(by[1]) * 0.28, act: Act.Perch, yaw: Math.atan2(by[0], by[1]) + rng.range(-0.5, 0.5), on: [x, ground, z], dice }; }
      } else if (haunt === 'trunk') {
        const y = ground + rng.int(2, 5), [i2, j2] = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]] as const);
        if (!B.TREE_TRUNKS.has(get(x, y, z) & 255) || !B.TREE_TRUNKS.has(get(x, y + 1, z) & 255) || get(x + i2, y, z + j2) || get(x + i2, y + 1, z + j2)) continue;
        s += e ? ((i2 * (e.x - x) + j2 * (e.z - z)) / (Math.hypot(e.x - x, e.z - z) || 1)) * 2 : 0;
        p = { x: x + 0.5 + i2 * 0.58, y: y + 0.1, z: z + 0.5 + j2 * 0.58, act: Act.Cling, yaw: Math.atan2(-i2, -j2), on: [x, y, z], dice };
      }
      if (!p) continue;
      if (e) {
        const d2 = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z);
        if (d2 < k.shy + 1.5) continue;
        s -= Math.abs(d2 - 15) * 0.05;
        if (d2 < 60 && clear(get, p.x, p.y + 0.35, p.z, e.x, who!.eyeY, e.z)) s += 2.6;
      }
      if (s > score) { score = s; best = p; }
    }
    return best;
  }
  /** Somebody sits on this flower already or is on the way there. */
  private taken(c: Cell) { return this.list.some((f) => { const on = f.then?.on ?? f.on; return !!on && on[0] === c[0] && on[2] === c[2] && on[1] === c[1]; }); }
  /** The nearest light that burns in the dark. */
  private lamp(cx: number, cz: number, r: number, about: number): Place | null {
    const g = this.game, { world, rng } = g, glow = (x: number, y: number, z: number) => world.lightAt(x, y, z).block;
    for (let i = 0; i < 16; i++) {
      let x = Math.floor(cx + rng.range(-r, r)), y = Math.floor(about + rng.range(-3, 5)), z = Math.floor(cz + rng.range(-r, r)), l = world.loaded(x, z) ? glow(x, y, z) : 0;
      if (l < 6) continue;
      for (let n = 0; n < 15; n++) { let better = false; for (const [i2, j2, k2] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) { const q = glow(x + i2, y + j2, z + k2); if (q > l) { l = q; x += i2; y += j2; z += k2; better = true; break; } } if (!better) break; }
      if (l >= 11 && world.lightAt(x, y + 1, z).sky > 7) return { x: x + 0.5, y: y + 0.6, z: z + 0.5, act: Act.Fly, yaw: 0, on: [x, y, z], dice: 1 };
    }
    return null;
  }

  // ------------------------------------------------------------ getting there

  /** Nothing solid lies in the way of a plan, apart from its two ends. */
  private open(p: Plan, k: Wild): boolean {
    const { world, get } = this.game, n = clamp(Math.ceil(Math.hypot(p.X - p.x, p.Y - p.y, p.Z - p.z) / 0.75), 4, 60);
    for (let i = 1; i < n; i++) {
      const s = trace(p, p.t0 + (p.span * i) / n, k.move, T), X = Math.floor(s.x), Y = Math.floor(s.y + 0.12), Z = Math.floor(s.z);
      if (Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z) < 0.8 || Math.hypot(s.x - p.X, s.y - p.Y, s.z - p.Z) < 0.9 || !world.loaded(X, Z)) continue;
      const id = get(X, Y, Z) & 255;
      if (B.SOLID[id] || B.KIND[id] === 4) return false;
    }
    return true;
  }
  /** Flies somewhere to rest there. Returns false if the way is blocked. */
  private go(f: Flier, to: Place, hurry = 1): boolean {
    const k = f.wild, now = this.game.tick, s = f.at(now, S), dx = to.x - s.x, dz = to.z - s.z, l = Math.hypot(dx, dz) || 1, up = to.y - s.y, hop = s.air ? 0 : 0.05;
    const from = { x: s.x, y: s.y, z: s.z, vx: s.vx + (dx / l) * hop, vy: s.vy + hop * (up > l ? 1.6 : 0.8), vz: s.vz + (dz / l) * hop }, bark = to.act === Act.Cling, end = { x: to.x, y: to.y, z: to.z, vx: bark ? Math.sin(to.yaw) * 0.05 : (dx / l) * 0.05, vy: bark ? 0.02 : -0.018, vz: bark ? Math.cos(to.yaw) * 0.05 : (dz / l) * 0.05 };
    if (to.dive) { end.vx = (dx / l) * 0.2; end.vz = (dz / l) * 0.2; end.vy = -0.24; }
    for (const arc of to.dive ? [0] : [0.25 + l * 0.05, 1 + l * 0.13, 2.5 + l * 0.22]) {
      const p = flight(now, from, end, k.speed * hurry * clamp(0.55 + l * 0.05, 0.6, 1), arc, k.move);
      if (!this.open(p, k)) continue;
      f.then = to; f.on = null;
      f.begin(p);
      return true;
    }
    return false;
  }
  /** Flies on through the air to a point and past it. */
  private soar(f: Flier, s: Spot, x: number, y: number, z: number, dx: number, dy: number, dz: number, hurry = 1): boolean {
    const k = f.wild, l = Math.hypot(dx, dy, dz) || 1, v = k.speed * hurry, off = s.air ? 0 : 0.06, ax = x - s.x, az = z - s.z, al = Math.hypot(ax, az) || 1;
    for (const lift of [0, 4, 9]) {
      const p = flight(this.game.tick, { x: s.x, y: s.y, z: s.z, vx: s.vx + (ax / al) * off, vy: s.vy + off, vz: s.vz + (az / al) * off }, { x, y: y + lift, z, vx: (dx / l) * v, vy: (dy / l) * v, vz: (dz / l) * v }, v, lift * 0.2, k.move);
      if (lift < 9 && !this.open(p, k)) continue;
      f.then = null; f.on = null;
      f.begin(p);
      return true;
    }
    return false;
  }
  /** The fluttering way of insects. */
  private flit(f: Flier, s: Spot, x: number, y: number, z: number, amp: number, dice: number, on = false, hurry = 1): boolean {
    const k = f.wild, dx = x - s.x, dy = y - s.y, dz = z - s.z, l = Math.hypot(dx, dy, dz) || 0.01, v = on ? 0 : k.speed * 0.6, span = Math.max(9, Math.ceil((l / (k.speed * hurry)) * 1.2)), p: Plan = { act: Act.Flit, t0: this.game.tick, span, x: s.x, y: s.y, z: s.z, u: s.vx, v: s.air ? s.vy : 0.03, w: s.vz, X: x, Y: y, Z: z, U: (dx / l) * v, V: on ? -0.02 : 0, W: (dz / l) * v, a: Math.min(amp, l * 0.35), b: dice };
    if (!this.open(p, k)) return false;
    f.then = null; f.on = null;
    f.begin(p);
    return true;
  }

  // ------------------------------------------------------------ resting

  /** Settles down where it has arrived. */
  private arrive(f: Flier, to: Place) {
    const g = this.game, r = g.rng, now = g.tick, k = f.wild;
    f.on = to.on;
    if (to.dive) { // in and out again with a fish
      g.fx.splash(to.x, to.y, to.z, 0.35); g.audio.play('plop', to.x, to.y, to.z, 0.5);
      const back = this.find('reeds', f.band.x, f.band.z, 9, null, k) ?? this.find('tree', f.band.x, f.band.z, 10, null, k);
      f.plan = { ...rest(Act.Hover, now, 1, to.x, to.y, to.z, to.yaw, 1), u: 0, v: 0.1, w: 0 };
      if (back && this.go(f, back)) return;
      this.leave(f, f.at(now, S));
      return;
    }
    if (to.meal) { f.begin(rest(Act.Feed, now, r.int(24, 44), to.x, to.y, to.z, to.yaw, to.dice)); f.then = to; return; }
    if (to.act === Act.Walk || to.act === Act.Swim) { f.on = null; if (this.stroll(f, to.x, to.y, to.z, to.yaw, to.act)) return; }
    if (to.act === Act.Swim) { f.begin(rest(Act.Paddle, now, r.int(20, 50), to.x, to.y, to.z, to.yaw, 0)); return; }
    const sings = to.act === Act.Perch && !!k.sings && r.chance(k.sings), long = to.act === Act.Bloom ? (f.kind === 'bumblebee' ? r.int(26, 80) : r.int(60, 190)) : to.act === Act.Cling ? r.int(140, 260) : Math.round(r.range(70, 190) * (sings ? 1.5 : 1) * (k.move.idle > 60 ? 2.2 : 1));
    f.begin(rest(to.act === Act.Walk ? Act.Perch : to.act, now, long, to.x, to.y, to.z, to.yaw, to.act === Act.Perch && !sings ? -to.dice : to.dice));
  }
  /** Wanders about on foot or on the water: of several ways the one that leads furthest. */
  private stroll(f: Flier, x: number, y: number, z: number, yaw: number, act: number): boolean {
    const g = this.game, { world, get, rng } = g, k = f.wild, swims = act === Act.Swim, Y = swims ? Math.floor(y - 0.05) : Math.ceil(y - 0.2) - 1, person = g.nearest({ x, y, z }).body;
    const fits = swims
      ? (nx: number, nz: number) => { const X = Math.floor(nx), Z = Math.floor(nz); return this.water(X, Y, Z) && !get(X, Y + 1, Z) && this.water(Math.floor(nx + 0.35), Y, Math.floor(nz + 0.35)) && this.water(Math.floor(nx - 0.35), Y, Math.floor(nz - 0.35)); }
      : (nx: number, nz: number) => { const X = Math.floor(nx), Z = Math.floor(nz), over = get(X, Y + 1, Z) & 255; return world.loaded(X, Z) && SOIL.has(get(X, Y, Z) & 255) && (!over || over === B.SNOW_LAYER) && Math.hypot(nx - person.x, nz - person.z) > k.shy + 0.5; };
    let best: Plan | null = null;
    for (let i = 0; i < 7 && (best?.span ?? 0) < 70; i++) { const p = rest(act, g.tick, rng.int(90, 220), x, y, z, yaw + (i ? rng.range(-3.1, 3.1) : 0), rng.int(1, 60000)); if (legsOf(p, k.move, fits).length && p.span > (best?.span ?? 0)) best = p; }
    if (best) f.begin(best);
    return !!best;
  }

  // ------------------------------------------------------------ making up its mind

  private decide(f: Flier) {
    const g = this.game, r = g.rng, now = g.tick, k = f.wild, p = f.plan, s = f.at(now, S);
    if (f.dead) { this.remains(f, s); return; }
    if (f.leaving) { f.gone = true; return; }
    if (p.act === Act.Feed && f.then?.meal) { const m = f.then.meal; if (m.taken < 0 && --m.s.n <= 0) g.things.gone(m); f.then = null; }
    if (f.then) { const to = f.then; f.then = null; this.arrive(f, to); return; }
    if (f.band.lead?.gone || f.band.lead?.dead) f.band.lead = f;
    if (((k.awake === 'night') !== this.isNight() && f.kind !== 'snowowl') || (tiny(k) && this.pours(s.x, s.y, s.z))) { this.leave(f, s); return; }
    if (f.parent) { this.trail(f, s); return; }
    if (tiny(k)) { this.flutter(f, s); return; }
    if (k.likes.sweep) { this.sweep(f, s); return; }
    if (!s.air && ((f.band.young && s.swim) || r.chance(p.act === Act.Perch ? 0.42 : 0.62)) && this.stay(f, s)) return;
    if (f.kind === 'kingfisher' && !s.air && r.chance(0.6)) { const w = this.find('water', s.x, s.z, 6, null, k); if (w && w.y < s.y && this.go(f, { ...w, dive: true })) return; }
    if (k.seeds && this.forage(f, s)) return;
    if (f.band.lead === f && r.chance(0.3)) this.wander(f);
    for (let i = 0; i < 3; i++) {
      const h = this.haunt(k), who = g.nearest(s), near = h === 'water' ? 14 : h === 'trunk' ? 13 : i ? 12 : 7;
      if (h === 'sky') { if (this.circle(f, s)) { f.lost = 0; return; } continue; }
      const to = this.find(h, f.band.x, f.band.z, near, who, k);
      if (to && this.go(f, to)) { f.lost = 0; return; }
    }
    if (!s.air) { if (!this.stay(f, s)) f.begin(rest(Act.Perch, now, r.int(30, 80), s.x, s.y, s.z, s.yaw, -r.int(1, 60000))); return; }
    // still in the air with nowhere to go
    if (++f.lost > 4) { this.leave(f, s); return; }
    const a = Math.atan2(s.vx, s.vz) + r.range(-1, 1), d = r.range(10, 18), x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d;
    f.band.x = x; f.band.z = z;
    this.soar(f, s, x, Math.max(this.floor(x, z) + r.range(3, 7), s.y - 5), z, Math.sin(a), 0, Math.cos(a));
  }
  /** Goes on with what it is doing. */
  private stay(f: Flier, s: Spot): boolean {
    const g = this.game, r = g.rng, act = f.plan.act;
    if (act === Act.Walk || s.swim) return this.stroll(f, s.x, s.y, s.z, s.yaw, s.swim ? Act.Swim : Act.Walk);
    if (act === Act.Cling && (r.chance(0.5) || !B.TREE_TRUNKS.has(g.get(f.on![0], Math.floor(s.y + 1), f.on![2]) & 255))) return false;
    if (act !== Act.Perch && act !== Act.Cling) return false;
    this.arrive(f, { x: s.x, y: s.y, z: s.z, act, yaw: act === Act.Cling ? s.yaw : s.yaw + r.range(-0.8, 0.8), on: f.on, dice: r.int(1, 60000) });
    return true;
  }
  /** Moves the whole company somewhere else, but never far from people. */
  private wander(f: Flier) {
    const g = this.game, r = g.rng, b = g.nearest({ x: f.x, y: f.y, z: f.z }).body, a = r.next() * TAU, d = r.range(f.wild.shy + 4, 34), x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d;
    if (!f.band.young && g.world.loaded(Math.floor(x), Math.floor(z))) { f.band.x = x; f.band.z = z; }
  }
  /** Comes for seeds on the ground, if nobody stands too close. */
  private forage(f: Flier, s: Spot): boolean {
    const g = this.game;
    let best: Drop | null = null, near = 15;
    for (const d of g.things.drops) if (GRAIN.has(d.s.key) && d.age > 15 && d.taken < 0 && d.m.onGround && Math.abs(d.m.y - s.y) < 9) { const l = Math.hypot(d.m.x - s.x, d.m.z - s.z); if (l < near && !g.people.some((q) => Math.hypot(q.body.x - d.m.x, q.body.z - d.m.z) < (q.sneaking ? 1.6 : f.wild.shy * 0.65))) { near = l; best = d; } }
    if (!best) return false;
    const r = g.rng, a = r.next() * TAU, x = best.m.x + Math.sin(a) * 0.3, z = best.m.z + Math.cos(a) * 0.3, to: Place = { x, y: best.m.y, z, act: Act.Walk, yaw: a + Math.PI, on: null, dice: r.int(1, 60000), meal: best };
    if (near > 0.7) return this.go(f, to);
    this.arrive(f, { ...to, x: s.x, y: s.y, z: s.z, yaw: Math.atan2(best.m.x - s.x, best.m.z - s.z) });
    return true;
  }
  /** Circles up high, or glides around over the water. */
  private circle(f: Flier, s: Spot): boolean {
    const g = this.game, r = g.rng, k = f.wild, high = k.style === 'soar', v = Math.hypot(s.vx, s.vz), b = g.nearest(s).body, away = Math.hypot(b.x - s.x, b.z - s.z), up = high ? r.range(17, 34) : k.style === 'glide' ? r.range(6, 14) : r.range(9, 16);
    if (!s.air || v < k.speed * 0.5 || away > (high ? 80 : 52)) {
      const a = Math.atan2(b.x - s.x, b.z - s.z) + r.range(-0.8, 0.8) + (away < 20 ? Math.PI : 0), d = away > 52 ? Math.min(60, away * 0.6) : r.range(18, 30), x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d, q = a + r.range(-0.7, 0.7);
      return this.soar(f, s, x, Math.max(this.floor(x, z) + up, s.y - 8), z, Math.sin(q), 0, Math.cos(q));
    }
    const side = r.chance(0.5) ? 1 : -1, R = high ? r.range(10, 19) : k.style === 'glide' ? r.range(6, 12) : r.range(9, 14), cx = s.x - (s.vz / v) * side * R, cz = s.z + (s.vx / v) * side * R, w = (side * v) / R;
    let base = 0;
    for (let i = 0; i < 8; i++) base = Math.max(base, this.floor(cx + Math.cos(i * 0.785) * R, cz + Math.sin(i * 0.785) * R));
    if (s.y < base + 3) return this.soar(f, s, s.x + s.vx * 40, base + up, s.z + s.vz * 40, s.vx, 0.1, s.vz);
    const p = rest(Act.Ring, g.tick, Math.round((r.range(0.6, high ? 2.4 : 1.5) * TAU) / Math.abs(w)), s.x, s.y, s.z, w, r.range(0.3, high ? 1.2 : 0.8));
    p.X = cx; p.Z = cz; p.Y = clamp(base + up, s.y - 9, s.y + 9);
    f.on = null;
    f.begin(p);
    return true;
  }
  /** Swallows: low over the land, always on the wing. */
  private sweep(f: Flier, s: Spot) {
    const g = this.game, r = g.rng, b = g.nearest(s).body, dx = b.x - s.x, dz = b.z - s.z, away = Math.hypot(dx, dz), h = Math.atan2(s.vx, s.vz), to = away > 34 ? Math.atan2(dx, dz) + r.range(-0.7, 0.7) : h + r.range(0.4, 1.5) * (r.chance(0.5) ? 1 : -1), d = r.range(11, 21);
    for (let i = 0; i < 4; i++) {
      const a = to + i * 1.1, x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d, y = this.floor(x, z) + (r.chance(0.45) ? r.range(0.9, 2.2) : r.range(3, 9)), q = a + r.range(-0.6, 0.6), v = f.wild.speed * r.range(0.88, 1.12), p = flight(g.tick, { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz }, { x, y, z, vx: Math.sin(q) * v, vy: 0, vz: Math.cos(q) * v }, v, 0, f.wild.move);
      if (i < 3 && !this.open(p, f.wild)) continue;
      f.begin(p);
      return;
    }
  }
  /** Butterflies, bumblebees, dragonflies and moths. */
  private flutter(f: Flier, s: Spot) {
    const g = this.game, r = g.rng, now = g.tick, k = f.wild, p = f.plan, bee = f.kind === 'bumblebee', dice = r.int(1, 60000);
    if (f.kind === 'dragonfly') {
      if (p.act === Act.Fly || p.act === Act.Perch) { f.begin(rest(Act.Hover, now, r.int(7, 34), s.x, s.y, s.z, s.yaw, dice)); return; }
      if (r.chance(0.12)) { const to = this.find('reeds', f.band.x, f.band.z, 9, g.nearest(s), k); if (to && this.go(f, to)) return; }
      for (let i = 0; i < 5; i++) { const w = this.find('water', f.band.x, f.band.z, 9, null, k), d = r.range(2, 7), a = w ? Math.atan2(w.x - s.x, w.z - s.z) + r.range(-0.8, 0.8) : r.next() * TAU, x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d; if (this.go(f, { x, y: this.floor(x, z) + r.range(0.4, 1.7), z, act: Act.Hover, yaw: a, on: null, dice })) return; }
      f.begin(rest(Act.Hover, now, 20, s.x, s.y, s.z, s.yaw, dice));
      if (++f.lost > 6) this.leave(f, s);
      return;
    }
    if (f.kind === 'moth') {
      const l = f.on && g.world.lightAt(...f.on).block > 9 ? { on: f.on } : (this.lamp(f.band.x, f.band.z, 5, s.y) ?? this.lamp(f.band.x, f.band.z, 12, s.y));
      if (!l?.on) { this.leave(f, s); return; }
      const on = l.on, a = r.next() * TAU, R = r.range(0.45, 1.5);
      f.band.x = on[0]; f.band.z = on[2];
      if (!this.flit(f, s, on[0] + 0.5 + Math.cos(a) * R, on[1] + r.range(0.3, 1.7), on[2] + 0.5 + Math.sin(a) * R, 0.24, dice)) f.begin(rest(Act.Hover, now, 12, s.x, s.y, s.z, s.yaw, dice));
      f.on = on;
      return;
    }
    if (bee && p.act === Act.Bloom && r.chance(0.35)) this.pollinate(s);
    if (f.band.lead === f && r.chance(0.12)) this.wander(f);
    const home = Math.hypot(f.band.x - s.x, f.band.z - s.z) > 16;
    for (let i = 0; i < 5; i++) {
      if (r.chance(bee ? 0.92 : k.likes.bloom! / (k.likes.bloom! + k.likes.air!))) {
        const l = this.meadow.near(home ? f.band.x : s.x, s.y, home ? f.band.z : s.z, bee ? 9 : 14, now), old = p.act === Act.Bloom ? p : null, c = l.length ? r.pick(l) : null, close = bee && l.length > 3 ? [c!, r.pick(l), r.pick(l)].sort((a, q) => Math.hypot(a[0] - s.x, a[2] - s.z) - Math.hypot(q[0] - s.x, q[2] - s.z)).find((q) => !old || q[0] !== Math.floor(old.x) || q[2] !== Math.floor(old.z)) : c;
        if (!close || (old && close[0] === Math.floor(old.x) && close[2] === Math.floor(old.z)) || this.taken(close)) continue;
        const to: Place = { x: close[0] + 0.5, y: close[1] + TALL[Math.max(0, bloomOf(g.get(...close)))]!, z: close[2] + 0.5, act: Act.Bloom, yaw: r.next() * TAU, on: close, dice };
        if (this.flit(f, s, to.x, to.y, to.z, bee ? 0.12 : 0.42, dice, true)) { f.then = to; f.lost = 0; return; }
      }
      const a = home ? Math.atan2(f.band.x - s.x, f.band.z - s.z) + r.range(-0.5, 0.5) : r.next() * TAU, d = r.range(2, 7), x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d;
      if (this.flit(f, s, x, this.floor(x, z) + r.range(0.6, bee ? 1.8 : 3), z, bee ? 0.15 : 0.5, dice)) { if (++f.lost > 14) this.leave(f, s); return; }
    }
    f.begin(rest(Act.Hover, now, 16, s.x, s.y, s.z, s.yaw, dice));
    if (++f.lost > 14) this.leave(f, s);
  }
  /** Fields and brambles beside flowers bear sooner where bumblebees are at work. */
  private pollinate(s: Spot) {
    const g = this.game, r = g.rng, x = Math.floor(s.x) + r.int(-4, 4), z = Math.floor(s.z) + r.int(-4, 4);
    for (let y = Math.floor(s.y) + 1; y > s.y - 3; y--) { const v = g.get(x, y, z), id = v & 255, n = v >> 8; if ((id === B.WHEAT && n < 7) || (id === B.BERRYBUSH && n < 3)) { g.world.set(x, y, z, B.voxel(id, n + 1)); g.fx.sparkle(x + 0.5, y + 0.5, z + 0.5, 4, [0.95, 0.75, 0.2]); return; } }
  }
  /** Ducklings swim after their mother in a row. */
  private trail(f: Flier, s: Spot) {
    const g = this.game, now = g.tick, m = f.parent!;
    if (m.gone || m.dead) { f.parent = null; f.band.young = false; this.leave(f, s); return; }
    const n = 12, q = m.at(now + n, T), back = 0.34 + 0.29 * f.place, sway = Math.sin(now * 0.05 + f.place * 1.9) * 0.1, X = q.x - Math.sin(q.yaw) * back + Math.cos(q.yaw) * sway, Z = q.z - Math.cos(q.yaw) * back - Math.sin(q.yaw) * sway, d = Math.hypot(X - s.x, Z - s.z), k = Math.min(1, (0.07 * n) / Math.max(d, 1e-3)), x = s.x + (X - s.x) * k, z = s.z + (Z - s.z) * k, ok = this.water(Math.floor(x), Math.floor(s.y - 0.05), Math.floor(z));
    f.begin({ ...rest(Act.Paddle, now, n, s.x, s.y, s.z, d < 0.12 ? q.yaw : Math.atan2(x - s.x, z - s.z), f.place), u: s.vx, w: s.vz, X: ok ? x : s.x, Z: ok ? z : s.z, U: ok ? ((x - s.x) / n) * 0.8 : 0, W: ok ? ((z - s.z) / n) * 0.8 : 0 });
  }

  // ------------------------------------------------------------ danger

  /** Looks around: who is near, does the twig still hold? */
  private watch(f: Flier) {
    const g = this.game, r = g.rng, now = g.tick, k = f.wild, s = f.at(now, S), small = tiny(k);
    f.x = s.x; f.y = s.y; f.z = s.z;
    const far = g.distance(s.x, s.z);
    if (far > (small ? 60 : k.guild === 'large' ? 250 : 112)) { f.gone = true; return; }
    if (f.leaving || f.alarm >= 0) return;
    const p = g.nearest(s), b = p.body, pace = Math.hypot(b.x - b.px, b.z - b.pz), limit = k.shy * (p.sneaking ? 0.42 : pace > 0.24 ? 1.25 : pace > 0.02 ? 1 : 0.72) * (k.seeds && holds(p, (key) => key === 'seeds') ? 0.6 : 1);
    if (!s.air) {
      if (Math.hypot(b.x - s.x, b.y + 0.9 - s.y, b.z - s.z) < limit + (small ? 0 : 0.6)) { f.alarm = now + r.int(0, 2); if (!small) for (const q of this.list) if (q.band === f.band && q !== f && q.alarm < 0 && !q.dead && Math.hypot(q.x - f.x, q.z - f.z) < 14) q.alarm = now + r.int(1, 9); } else if (f.on && f.plan.act !== Act.Feed && !(f.plan.act === Act.Bloom ? bloomOf(g.get(...f.on)) >= 0 : g.get(...f.on))) f.alarm = now;
    } else if (f.then && !f.then.dive && !small && Math.hypot(b.x - f.then.x, b.y + 0.9 - f.then.y, b.z - f.then.z) < limit && f.plan.t0 + f.plan.span - now > 5) f.alarm = now;
    else if (small && f.plan.act === Act.Hover && Math.hypot(b.x - s.x, b.y + 0.9 - s.y, b.z - s.z) < limit) f.alarm = now;
    if (k.seeds && !s.air && !s.swim && f.alarm < 0 && f.plan.act !== Act.Feed && !f.parent && r.chance(0.02)) this.forage(f, s); // has spied something
  }
  /** Something loud or sudden happened here. */
  startle(x: number, y: number, z: number, r: number) { const now = this.game.tick; for (const f of this.list) if (!f.dead && !f.leaving && Math.hypot(f.x - x, f.y - y, f.z - z) < r) f.alarm = now + this.game.rng.int(0, 5); }
  private flee(f: Flier, s: Spot, px: number, pz: number) {
    const g = this.game, r = g.rng, k = f.wild, a = Math.atan2(s.x - px, s.z - pz) + r.range(-0.7, 0.7), sx = Math.sin(a), sz = Math.cos(a), was = f.then;
    f.then = null;
    if (f.parent) { this.trail(f, s); return; }
    if (tiny(k)) {
      const on = f.on;
      for (let i = 0; i < 4; i++) { const q = a + r.range(-0.6, 0.6) * i, d = r.range(2, 5), x = s.x + Math.sin(q) * d, z = s.z + Math.cos(q) * d; if (f.kind === 'dragonfly' ? this.go(f, { x, y: this.floor(x, z) + r.range(0.8, 2), z, act: Act.Hover, yaw: q, on: null, dice: 1 }) : this.flit(f, s, x, Math.max(s.y, this.floor(x, z)) + r.range(0.5, 1.8), z, 0.4, r.int(1, 60000), false, 1.7)) { if (f.kind === 'moth') f.on = on; return; } }
      f.begin(rest(Act.Hover, g.tick, 10, s.x, s.y, s.z, s.yaw, 3));
      return;
    }
    if (f.band.young && s.swim) { // stays with her young
      for (let i = 0; i < 6; i++) { const q = a + r.range(-0.4, 0.4) * i, d = r.range(3, 6), x = s.x + Math.sin(q) * d, z = s.z + Math.cos(q) * d, Y = Math.floor(s.y - 0.05); if (!this.water(Math.floor(x), Y, Math.floor(z)) || !this.water(Math.floor((x + s.x) / 2), Y, Math.floor((z + s.z) / 2))) continue; f.begin({ ...rest(Act.Paddle, g.tick, Math.ceil(d / 0.075), s.x, s.y, s.z, q, 0), u: s.vx, w: s.vz, X: x, Z: z }); return; }
      if (this.stroll(f, s.x, s.y, s.z, a, Act.Swim)) return;
    }
    const d = r.range(15, 28), x = s.x + sx * d, z = s.z + sz * d, hs: Haunt[] = k.guild === 'fowl' ? ['water', 'shore'] : k.guild === 'large' && k.likes.sky ? [] : k.likes.trunk ? ['trunk', 'tree'] : ['tree', 'tree', 'ground'];
    f.band.x = x; f.band.z = z;
    for (const h of hs) { const to = this.find(h, x, z, h === 'water' ? 16 : 11, null, k); if (to && Math.hypot(to.x - px, to.z - pz) > k.shy + 5 && this.go(f, to, 1.14)) return; }
    if (was && s.air && this.circle(f, s)) return;
    this.soar(f, s, x, Math.max(s.y + 3, this.floor(x, z) + r.range(6, 12)), z, sx, 0.05, sz, 1.1);
  }
  /** Flies off for good. */
  private leave(f: Flier, s: Spot) {
    const g = this.game, r = g.rng, k = f.wild, b = g.nearest(s).body;
    f.then = null; f.leaving = true;
    if (tiny(k) || f.parent || k.guild === 'fowl' && !s.air && f.look === 2) { if (tiny(k)) this.flit(f, s, s.x + r.range(-3, 3), s.y + r.range(1.5, 3), s.z + r.range(-3, 3), 0.3, r.int(1, 60000)); return; }
    const a = Math.atan2(s.x - b.x, s.z - b.z) + r.range(-0.8, 0.8), d = 85, x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d;
    this.soar(f, s, x, Math.max(s.y + 6, this.floor(x, z) + 14), z, Math.sin(a), 0.05, Math.cos(a));
  }

  // ------------------------------------------------------------ hunted

  /** The first bird a missile would hit within `len`, and how far away that is. */
  struck(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, len: number): { f: Flier; t: number } | null {
    let best: { f: Flier; t: number } | null = null;
    for (const f of this.list) {
      if (f.dead || tiny(f.wild)) continue;
      const t0 = clamp((f.x - ox) * dx + (f.y - oy) * dy + (f.z - oz) * dz, 0, len);
      if (Math.abs(ox + dx * t0 - f.x) + Math.abs(oy + dy * t0 - f.y) + Math.abs(oz + dz * t0 - f.z) > 5) continue;
      const s = f.at(this.game.tick, T), r = 0.16 + 0.11 * f.wild.scale * (f.wild.guild === 'song' && f.wild.far < 100 ? 0.6 : 2), k = rayBox(ox, oy, oz, dx, dy, dz, s.x - r, s.y - 0.1, s.z - r, s.x + r, s.y + r * 1.5, s.z + r);
      if (k <= len && k < (best?.t ?? Infinity)) best = { f, t: k };
    }
    return best;
  }
  /** An arrow found it. */
  hit(f: Flier, by: Mob | Person | null, vx: number, vy: number, vz: number) {
    const g = this.game, now = g.tick, s = f.at(now, S), X = Math.floor(s.x), Z = Math.floor(s.z);
    if (f.dead) return;
    let y = Math.floor(s.y);
    while (y > 0 && !B.SOLID[g.get(X, y - 1, Z) & 255] && !this.water(X, y - 1, Z)) y--;
    f.dead = true; f.then = null; f.on = null; f.alarm = -1;
    const p = { ...rest(Act.Fall, now, 60, s.x, s.y, s.z, s.yaw, g.rng.next()), u: s.vx * 0.5 + vx * 0.07, v: s.vy * 0.4 + Math.max(0, vy) * 0.05 + 0.06, w: s.vz * 0.5 + vz * 0.07, Y: Math.min(s.y, this.water(X, y - 1, Z) ? y - 0.15 : y) };
    p.span = Math.ceil((p.v + Math.sqrt(p.v * p.v + 0.088 * (p.y - p.Y))) / 0.044) + 24;
    f.begin(p);
    g.fx.feathers(s.x, s.y + 0.1, s.z, f.wild.far < 100 ? 8 : 15, f.model);
    this.startle(s.x, s.y, s.z, 13);
    if (by && 'learn' in by) g.hunted(by);
  }
  private remains(f: Flier, s: Spot) {
    const g = this.game, r = g.rng;
    f.gone = true;
    g.fx.poof(s.x, s.y, s.z, 0.2, 0.2, 0.7);
    if (f.model === 'duckling') return;
    for (const [key, lo, hi] of f.wild.drops ?? []) { const n = r.int(lo, hi); if (n) g.things.drop(s.x, s.y + 0.15, s.z, { key, n }); }
    g.things.shed(s.x, s.y + 0.2, s.z, 1);
  }
}
