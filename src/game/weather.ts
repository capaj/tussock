import { Rng, clamp, lerp, smoothstep } from '../core/math.ts';
import type { Mob } from '../entity/mobs.ts';
import * as B from '../world/blocks.ts';
import { arid, snowy } from '../world/gen/biomes.ts';
import { Biome, newColumn, type Terrain } from '../world/gen/terrain.ts';
import { realmOf } from '../world/realms.ts';
import { chunkKey, type World } from '../world/world.ts';
import { solidBoxes, type Mover } from './physics.ts';
import type { Person, Stage } from './stage.ts';

/** What comes down out of the clouds at a place: nothing over the dunes and the canyons, snow where it is cold, and rain everywhere else. */
export const DRY = 0, RAIN = 1, SNOW = 2;
export type Fall = typeof DRY | typeof RAIN | typeof SNOW;

type Span = readonly [least: number, most: number];
/** For how many ticks it rains and does not rain, and for how many it thunders and does not thunder, as in the original. Two clocks of their own: only when it rains while it thunders is there a storm. */
const WET: Span = [12000, 24000], FAIR: Span = [12000, 180000], WILD: Span = [3600, 15600], CALM: Span = [12000, 180000];
/** Nobody waits for hours for the first rain of a world. */
const FIRST: Span = [8000, 40000];
/** Ticks in which the sky closes, and in which it turns black. */
const GATHER = 700, DARKEN = 500;
/** How far it has to be closed for the first drops to fall. */
const DROPS = 0.42;

export const SKIES = ['clear', 'rain', 'thunder'] as const;
export type Sky = (typeof SKIES)[number];
/** What to call them in a sentence. */
export const MADE: Record<Sky, string> = { clear: 'a clear sky', rain: 'rain', thunder: 'a thunderstorm' };
export const isSky = (s: unknown): s is Sky => (SKIES as readonly unknown[]).includes(s);
/** What somebody who writes `/weather rain` wants, null = nothing that has to do with the weather, '' = something that nobody understands. */
export function wished(text: string): Sky | '' | null { const [, how] = /^\/weather\b\s*(\S*)/i.exec(text) ?? []; if (how === undefined) return null; const k = how.toLowerCase(); return isSky(k) ? k : k === 'sun' || k === 'sunny' ? 'clear' : k === 'storm' ? 'thunder' : k === 'snow' ? 'rain' : ''; }

export interface WeatherSave { rain: boolean; thunder: boolean; /** Ticks until either of them changes its mind. */ next: [rain: number, thunder: number]; /** How far the sky has closed, and how black it is. */ sky: [closed: number, black: number] }

/** The weather, which is the same all over a world. Clouds gather before the first drop falls, and thin out after the last one. */
export class Weather {
  raining = false;
  thundering = false;
  private next: [number, number] | null = null;
  /** 0..1: how far the sky has closed, and how black it is. */
  closed = 0;
  black = 0;
  /** Somebody has asked for it, so it does not take its time. */
  private haste = 1;
  readonly rng: Rng;
  constructor(seed = (Math.random() * 4294967296) >>> 0) { this.rng = new Rng(seed); }

  /** 0..1: how much comes down. */
  get falling() { return smoothstep(DROPS, 1, this.closed); }
  /** It rains, and whoever stands outside gets wet. */
  get wet() { return this.closed > DROPS + 0.12; }
  /** There is a thunderstorm. */
  get wild() { return this.wet && this.black > 0.6; }
  /** What the clouds leave of the daylight: noon counts for 12 of 15 in the rain, and for 10 in a thunderstorm. */
  get shade() { return (1 - (this.closed * 5) / 16) * (1 - this.black * 0.26); }

  private span([a, b]: Span) { return this.rng.int(a, b); }
  tick() {
    const n = (this.next ??= [this.span(FIRST), this.span(CALM)]);
    if (--n[0] <= 0) { this.raining = !this.raining; n[0] = this.span(this.raining ? WET : FAIR); }
    if (--n[1] <= 0) { this.thundering = !this.thundering; n[1] = this.span(this.thundering ? WILD : CALM); }
    const glide = (now: number, to: number, ticks: number) => now + clamp(to - now, -this.haste / ticks, this.haste / ticks), closed = this.raining ? 1 : 0, black = this.raining && this.thundering ? 1 : 0;
    this.closed = glide(this.closed, closed, GATHER);
    this.black = glide(this.black, black, DARKEN);
    if (this.closed === closed && this.black === black) this.haste = 1;
  }
  /** Makes it so from now on, for as long as it lasts by itself. `now`: without a while in which the clouds gather. */
  set(sky: Sky, now = false) {
    this.raining = sky !== 'clear';
    this.thundering = sky === 'thunder';
    this.next = [this.span(this.raining ? WET : FAIR), this.span(this.thundering ? WILD : CALM)];
    this.haste = 6;
    if (now) { this.closed = this.raining ? 1 : 0; this.black = this.thundering ? 1 : 0; }
  }
  /** Everybody has slept, and the sky is clear in the morning. */
  pass() { if (this.raining || this.closed > 0) this.set('clear', true); }
  /** What a server says about it. */
  follow(closed: number, black: number) { this.closed = closed; this.black = black; this.raining = closed > DROPS; this.thundering = black > 0.5; }

  save(): WeatherSave { return { rain: this.raining, thunder: this.thundering, next: this.next ?? [this.span(FIRST), this.span(CALM)], sky: [this.closed, this.black] }; }
  /** Worlds from before there was any have a clear sky. */
  restore(s: WeatherSave | undefined) {
    if (!s) return;
    const part = (v: unknown) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : 0), ticks = (v: unknown, most: Span) => (typeof v === 'number' && v >= 1 && v <= most[1] ? Math.floor(v) : this.span(most));
    this.raining = !!s.rain; this.thundering = !!s.thunder;
    this.next = [ticks(s.next?.[0], FAIR), ticks(s.next?.[1], CALM)];
    this.closed = part(s.sky?.[0]); this.black = part(s.sky?.[1]);
  }
}

/** How far apart the places are at which the warmth of the land is asked for. It changes over kilometres. */
const GRAIN = 16, node = newColumn();
/** Colder than this there is ice on the sea. */
const FROST = -0.36;
/** Where rain turns into snow: about there where the land is white anyway. */
export class Climes {
  private readonly terrain: Terrain | undefined;
  private readonly warm = new Map<number, number>();
  /** Forces snow everywhere regardless of biome (used by Helix's Town Snowstorm event). */
  freeze = false;
  constructor(terrain: Terrain | undefined) { this.terrain = terrain; }
  private at(t: Terrain, i: number, j: number): number {
    const k = (i + 1048576) * 2097152 + j + 1048576;
    let v = this.warm.get(k);
    if (v === undefined) { if (this.warm.size > 20000) this.warm.clear(); this.warm.set(k, (v = t.sample(i * GRAIN, j * GRAIN, node).temp)); }
    return v;
  }
  /** From this height on it snows. */
  snowline(x: number, z: number, biome: number): number {
    if (this.freeze || snowy(biome)) return -1;
    const t = this.terrain;
    if (!t) return biome === Biome.Alpine ? 128 : 999;
    const u = x / GRAIN, v = z / GRAIN, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, temp = lerp(lerp(this.at(t, i, j), this.at(t, i + 1, j), a), lerp(this.at(t, i, j + 1), this.at(t, i + 1, j + 1), a), b);
    return temp < FROST ? -1 : t.snowline(x, z, temp);
  }
  /** What would come down there, if the sky was closed. */
  kind(x: number, y: number, z: number, biome: number): Fall { return arid(biome) || realmOf(x) ? DRY : y >= this.snowline(x, z, biome) ? SNOW : RAIN; }
}

const lids = new Map<number, boolean>(), nothing = () => 0;
/** Does a block keep rain and snow off whatever is below it? Fences, doors and open shutters do not. */
export function shelters(v: number): boolean {
  const id = v & 255, kind = B.KIND[id];
  if (kind !== 2) return !!B.SOLID[id] || !!B.IS_LEAF[id] || kind === 4 || !!B.WET[id];
  let is = lids.get(v);
  if (is === undefined) { let area = 0; for (const b of solidBoxes(nothing, 0, 0, 0, v)) area = Math.max(area, (b[3] - b[0]) * (b[5] - b[2])); lids.set(v, (is = area > 0.45)); }
  return is;
}
/** The highest block in a column that keeps rain off, -1 = none. */
export function roofOf(w: World, x: number, z: number): number {
  let y = w.topSolid(x, z);
  while (y < 255 && shelters(w.get(x, y + 1, z))) y++;
  while (y >= 0 && !shelters(w.get(x, y, z))) y--;
  return y;
}

/** How far from people lightning strikes, and how likely that is in a tick: as in the original, one in 100000 for every 16 x 16 blocks. */
const AFIELD = 128, BOLT = ((AFIELD * 2) / 16) ** 2 / 100000;
/** What a bolt does to whoever stands next to it. */
const SHOCK = 5, ABLAZE = 160;
/** Around how many chunks in each direction snow settles, every how many ticks one of them has its turn, and how much of it is covered then. */
const DRIFTS = 3, TURN = 8, COVERS = 0.3;
/** Snow does not lie next to a lamp. */
const MELTS = 10;
/** Full blocks on which snow does not lie, or where nobody would see it. */
const BARE = new Set([B.SNOW, B.SNOWTURF, B.ICE, B.TILLED, B.PATH, B.MAGMA]);

/** What the weather does to a world and to those who are out in it. */
export class Skies {
  private readonly g: Stage;
  readonly climes: Climes;
  constructor(g: Stage) { this.g = g; this.climes = new Climes(g.world.terrain); }

  /** The highest block there that keeps rain off. */
  roof(x: number, z: number): number { return roofOf(this.g.world, x, z); }
  /** What comes down into a cell right now. */
  at(x: number, y: number, z: number): Fall {
    const { g } = this;
    if (!g.weather.wet) return DRY;
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    return this.open(x, y, z) ? this.climes.kind(x, y, z, g.world.biomeAt(x, z)) : DRY;
  }
  /** Is there nothing but sky above a cell? */
  private open(x: number, y: number, z: number): boolean { return this.g.world.lightAt(x, y, z).sky >= 15 && this.roof(x, z) < y; }
  /** What comes down on the land around there, no matter whether there is a roof. */
  over(x: number, y: number, z: number): Fall { const { g } = this; return g.weather.wet ? this.climes.kind(x, y, z, g.world.biomeAt(Math.floor(x), Math.floor(z))) : DRY; }
  /** Does it rain on a body? Snow leaves everybody dry. */
  soaks(b: Mover): boolean { return this.g.weather.wet && this.at(b.x, b.y + b.h, b.z) === RAIN; }

  tick() {
    const { g } = this, w = g.weather;
    w.tick();
    if (!w.wet) return;
    if (g.tick % TURN === 0) this.settle();
    if (w.wild) for (const p of g.people) {
      // those who are together share the bolts
      const near = g.people.reduce((n, q) => n + (Math.abs(q.body.x - p.body.x) < AFIELD && Math.abs(q.body.z - p.body.z) < AFIELD ? 1 : 0), 0);
      if (w.rng.chance(BOLT / near)) this.discharge(Math.floor(p.body.x + w.rng.range(-AFIELD, AFIELD)), Math.floor(p.body.z + w.rng.range(-AFIELD, AFIELD)));
    }
  }

  // ------------------------------------------------------------ lightning

  /** Lightning comes down in this column, or next to it if somebody stands out in the open there. Only where it rains. */
  discharge(x: number, z: number): boolean {
    const { g } = this, { rng } = g.weather;
    if (!g.world.loaded(x, z)) return false;
    let at: [number, number, number] = [x + 0.5, this.roof(x, z) + 1, z + 0.5];
    if (this.climes.kind(x, at[1], z, g.world.biomeAt(x, z)) !== RAIN) return false;
    const open = (b: Mover) => Math.abs(b.x - at[0]) < 1.5 + b.w / 2 && Math.abs(b.z - at[2]) < 1.5 + b.w / 2 && b.y > at[1] - 3 && this.soaks(b), all = [...g.people.filter((p) => !p.dead && !p.creative), ...g.mobs.list.filter((m) => !m.dead)].filter((q) => open(q.body));
    if (all.length) { const { body: b } = rng.pick(all); at = [b.x, b.y, b.z]; }
    this.strike(...at);
    if (g.isNight && !g.peaceful && rng.chance(0.04)) g.mobs.comers.trap(Math.floor(at[0]), Math.floor(at[1]), Math.floor(at[2]));
    return true;
  }
  /** Channeling: a harpoon has hit somebody out in the open, and a thunderstorm sends a bolt after it. */
  channel({ body: b }: Mob | Person, by: Person | null) { if (this.g.weather.wild && this.open(Math.floor(b.x), Math.floor(b.y + b.h), Math.floor(b.z))) this.strike(b.x, b.y, b.z, by); }
  /** A bolt strikes. It hurts whoever stands around there in the open, but sets fire to nothing and breaks nothing. */
  strike(x: number, y: number, z: number, by: Person | null = null) {
    const { g } = this, hit = (b: Mover) => Math.abs(b.x - x) < 3 + b.w / 2 && Math.abs(b.z - z) < 3 + b.w / 2 && b.y + b.h > y - 3 && b.y < y + 9 && this.roof(Math.floor(b.x), Math.floor(b.z)) < b.y + b.h;
    g.fx.bolt(x, y, z, g.weather.rng.int(0, 65535));
    g.flock.startle(x, y, z, 48);
    g.din(x, y, z, 3, null);
    for (const p of g.people) if (!p.dead && hit(p.body) && g.allows(by, p)) p.hurt(SHOCK, by && by !== p ? `lightning from ${by.name}` : 'lightning', { from: [x, z], push: 0, fire: ABLAZE });
    for (const m of [...g.mobs.list]) if (!m.dead && hit(m.body)) this.shock(m, by);
  }
  /** What it makes of a creature, as in the original. */
  private shock(m: Mob, by: Person | null) {
    const { g } = this;
    if (m.kind === 'sporebrow' && !m.grow) m.coat = m.coat ? 0 : 1;
    if (m.kind === 'pig' && !g.peaceful && m.owner === null && !m.saddled) { g.mobs.become(m, 'hollow_brock'); return; }
    m.hurt(SHOCK, by, null, 0);
    m.ignite(ABLAZE);
  }

  // ------------------------------------------------------------ snow

  private turn = 0;
  /**
   * Snow comes to lie on what people have built, one layer deep. Everywhere else it is only painted on, or a walk through the mountains
   * would fill the memory of a world with it. A chunk gets a lot of it at once, for it has to be drawn anew each time.
   */
  private settle() {
    const { g } = this, { world: w } = g, { rng } = g.weather, n = DRIFTS * 2 + 1, k = this.turn++ % (n * n), done = new Set<number>();
    for (const p of g.people) {
      const cx = (Math.floor(p.body.x) >> 5) + (k % n) - DRIFTS, cz = (Math.floor(p.body.z) >> 5) + Math.floor(k / n) - DRIFTS, key = chunkKey(cx, cz), edits = w.edits.get(key);
      if (!edits?.size || done.has(key) || !w.loaded(cx << 5, cz << 5)) continue;
      done.add(key);
      const to: [number, number, number][] = [];
      for (const [i, v] of edits) {
        const id = v & 255, y = i & 255;
        if (B.OPAQUE[id] !== 1 || B.IS_LEAF[id] || BARE.has(id) || y > 253 || !rng.chance(COVERS)) continue;
        const x = (cx << 5) + ((i >> 8) & 31), z = (cz << 5) + (i >> 13);
        if (g.get(x, y + 1, z) === 0 && this.at(x, y + 1, z) === SNOW && w.lightAt(x, y + 1, z).block < MELTS) to.push([x, y + 1, z]);
      }
      for (const at of to) w.set(...at, B.SNOW_LAYER);
    }
  }
}
