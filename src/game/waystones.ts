import { hash3, rand3 } from '../core/math.ts';
import type { Mob, MobSave } from '../entity/mobs.ts';
import * as B from '../world/blocks.ts';
import { cidx } from '../world/gen/generate.ts';
import { called as townCalled } from '../world/gen/names.ts';
import { ruinsIn, type Ruin } from '../world/gen/ruins.ts';
import { homesteadAt, type Homestead } from '../world/gen/structures.ts';
import type { Village } from '../world/gen/villages.ts';
import { SEA, WORLD_H, type Terrain } from '../world/gen/terrain.ts';
import { realmOf } from '../world/realms.ts';
import { chunkKey, type Chunk } from '../world/world.ts';
import { before } from './landing.ts';
import { FACING, pos, unX, unY, unZ } from './places.ts';
import type { Person, Stage } from './stage.ts';

/** Longest name one can have, and the most a journey costs, in points of experience. */
export const LONGEST = 24, DEAREST = 27;
/** So many blocks for one point of experience. */
export const PER_POINT = 100;
/** How far away whoever is led, ridden or follows may be to come along. */
const ALONG = 10;

/** What carries somebody to a waystone without another one: how it is used up, and whether it brings them anywhere they know or only to the closest. */
export const WARPS: Readonly<Record<string, { free: boolean; near: boolean }>> = { warp_stone: { free: false, near: false }, warp_scroll: { free: true, near: false }, return_scroll: { free: true, near: true } };
/** Ticks one has to hold it up for that. */
export const WARM = 32;

/** What is known of a waystone: its name, whose it is (null: nobody's so far) and who remembers it, all of them by lower-case names. */
export interface Waymark { name: string; owner: string | null; known: Set<string> }
export type StoneSave = [at: number, name: string, owner: string | null, known: string[]][];

const FIRST = ['Amber', 'Ash', 'Barley', 'Bell', 'Birch', 'Bramble', 'Cinder', 'Clover', 'Copper', 'Crow', 'Dew', 'Elder', 'Fern', 'Flint', 'Fox', 'Frost', 'Gorse', 'Hazel', 'Heron', 'Honey', 'Kestrel', 'Lark', 'Linden', 'Mallow', 'Marten', 'Moss', 'Otter', 'Raven', 'Reed', 'Rowan', 'Sedge', 'Silver', 'Sorrel', 'Stag', 'Thistle', 'Willow', 'Wren', 'Yarrow'];
const THEN = ['Bank', 'Bridge', 'Brook', 'Combe', 'Corner', 'Crossing', 'Dale', 'End', 'Fell', 'Field', 'Ford', 'Gate', 'Glen', 'Grove', 'Haven', 'Heath', 'Hill', 'Hollow', 'Landing', 'Mere', 'Mill', 'Moor', 'Point', 'Reach', 'Rest', 'Ridge', 'Rise', 'Spring', 'Stile', 'Watch', 'Well', 'Wold'];

const called = (p: { readonly name: string }) => p.name.toLowerCase();
/** A name as it may stand on a waystone. */
export const christened = (t: string) => t.replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, LONGEST).trimEnd();
interface Spot { x: number; y: number; z: number }
/** How far it is from here to there, and what the way costs. */
export const away = (from: Spot, k: number) => Math.hypot(unX(k) + 0.5 - from.x, unY(k) - from.y, unZ(k) + 0.5 - from.z);
export const fare = (from: Spot, k: number) => Math.min(DEAREST, Math.floor(away(from, k) / PER_POINT));
/** Whoever is this close to one is there already. */
export const HERE = 8;
/** Where somebody stands who comes to a waystone. */
export interface Doorstep { x: number; y: number; z: number; yaw: number }
/** In front of it, with their back to it, as long as nobody knows what else is there. */
export function doorstep(k: number, v: number): Doorstep { const [dx, dz] = FACING[(v >> 8) & 3]!; return { x: unX(k) + dx + 0.5, y: unY(k), z: unZ(k) + dz + 0.5, yaw: Math.atan2(-dx, -dz) }; }

// ------------------------------------------------------------------ where they stand by themselves

/** One of old: beside the path to a homestead, in the square of a village, or somewhere out in the open. */
interface Site { x: number; y: number; z: number; facing: number; house: Homestead | null; /** The village in whose square it is, on a floor that is to stay as it is. */ town?: Ruin }
/** Pieces of land along one side of a cell in which there is at most one homestead, or one waystone in the open. */
const HOME = 7, WILD = 14;
/** Those that somebody may have put there: ground on which one may stand by itself. */
const GROUND = new Set([B.TURF, B.SNOWTURF, B.DIRT, B.LITTER, B.MOSS, B.SAND, B.REDSAND, B.REDROCK, B.OCHRE, B.SANDSTONE, B.STONE, B.GRAVEL, B.SNOW, B.CLAY, B.PATH]);
/** Whatever is there without anybody's doing: grass spreads and withers, is grazed, and snow falls on it. */
const grown = (id: number) => id === B.TURF || id === B.SNOWTURF || id === B.DIRT || id === B.SNOW_LAYER || B.KIND[id] === 3;
/** Tries to find a level spot in the open, and how far from any homestead with one of its own that is. */
const TRIES = 6, APART = 140;

/** That of the homestead in a cell, if there is one. */
function homely(t: Terrain, i: number, j: number): Site | null {
  const s = homesteadAt(t, i, j);
  return !s || (s.seed >>> 7) % 5 > 2 ? null : { x: s.x + (s.w >> 1) - 2, y: s.y, z: s.z + s.d + 2, facing: 1, house: s };
}
function besideHome(t: Terrain, cx: number, cz: number): Site | null { const s = homely(t, Math.floor(cx / HOME), Math.floor(cz / HOME)); return s && s.x >> 5 === cx && s.z >> 5 === cz ? s : null; }
/** That of a village: in the square, across from the bell. */
function square(q: Ruin): Site { const [bx, y, bz] = (q.plan as Village).bell; return { x: q.x * 2 - bx, y, z: q.z * 2 - bz, facing: bz > q.z ? 0 : 2, house: null, town: q }; }
const central = (t: Terrain, x0: number, z0: number, x1: number, z1: number): Site[] => ruinsIn(t, x0, z0, x1, z1, 'village').map(square);
const inVillage = (t: Terrain, cx: number, cz: number): Site | null => central(t, cx * 32, cz * 32, cx * 32 + 31, cz * 32 + 31).find((s) => s.x >> 5 === cx && s.z >> 5 === cz) ?? null;
/** Is this the piece of land in which one stands in the open, and with which dice? Never at the edge of its cell, where it might meet the next one. */
function inTheOpen(seed: number, cx: number, cz: number): number | null {
  if (realmOf(cx * 32) || realmOf(cx * 32 + 31)) return null;
  const i = Math.floor(cx / WILD), j = Math.floor(cz / WILD), h = hash3(i, 7411, j, seed), at = (v: number) => 2 + (v & 255) % (WILD - 4);
  return cx - i * WILD === at(h) && cz - j * WILD === at(h >>> 8) ? hash3(cx, 7412, cz, seed) : null;
}
/** Is there one beside a homestead or in a village that is not far? */
function spare(t: Terrain, x: number, z: number): boolean {
  if (central(t, x - APART, z - APART, x + APART, z + APART).some((s) => Math.hypot(s.x - x, s.z - z) < APART)) return true;
  const i = Math.floor((x >> 5) / HOME), j = Math.floor((z >> 5) / HOME);
  return [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => { const s = homely(t, i + a, j + b); return !!s && Math.hypot(s.x - x, s.z - z) < APART; }));
}

/** Every waystone of the world, what it is called and who has been there; and those that have stood there since before anybody came. */
export class Waystones {
  /** By the place of the lower half. On a page that is linked to a server only those the player remembers. */
  readonly all = new Map<number, Waymark>();
  /** Land that has just come up, and whether a waystone of old belongs there has not been settled. */
  private fresh: { cx: number; cz: number }[] = [];
  private readonly game: Stage;
  constructor(game: Stage) { this.game = game; }

  // ------------------------------------------------------------ who knows what

  knows(p: Person, k: number): boolean { return this.all.get(k)?.known.has(called(p)) ?? false; }
  /** May they give it another name? */
  owns(p: Person, k: number): boolean { const s = this.all.get(k); return !!s && (p.creative || s.owner === called(p)); }
  /** Those somebody remembers. */
  of(p: Person): [k: number, s: Waymark][] { const n = called(p); return [...this.all].filter(([, s]) => s.known.has(n)); }
  /** The one closest to them among those, if there is any. */
  nearest(p: Person): number | null { let best: number | null = null, d = Infinity; for (const [k] of this.of(p)) { const q = away(p.body, k); if (q < d) { d = q; best = k; } } return best; }

  private get taken() { return new Set([...this.all.values()].map((s) => s.name.toLowerCase())); }
  /** What a village is called: like the waystone in its square, and as long as there is none, what its people have always called it. */
  townOf(q: Ruin): string { const { x, y, z } = square(q); return this.all.get(pos(x, y, z))?.name ?? townCalled(this.game.world.terrain, q); }
  /** A name nobody has given to another one in this world. */
  someName(): string {
    const r = this.game.rng, { taken } = this;
    let name = '';
    for (let i = 0; i < 40; i++) { name = `${FIRST[r.int(0, FIRST.length - 1)]!} ${THEN[r.int(0, THEN.length - 1)]!}`; if (!taken.has(name.toLowerCase())) return name; }
    for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`.toLowerCase())) return `${name} ${n}`;
  }
  /** The place of the lower half, if there is a waystone: whichever half somebody has touched. */
  foot(x: number, y: number, z: number): number | null { const v = this.game.get(x, y, z); return (v & 255) === B.WAYSTONE ? pos(x, v >> 8 & 8 ? y - 1 : y, z) : null; }

  /** Somebody touches one, and will remember it from now on. The first to do so may name it, unless somebody put it there. */
  wake(p: Person, k: number): Waymark | null {
    if (this.foot(unX(k), unY(k), unZ(k)) !== k) return null;
    const s = this.at(k), n = called(p);
    s.owner ??= n;
    if (s.known.has(n)) return s;
    s.known.add(n);
    this.game.marked(k, [n]);
    return s;
  }
  private at(k: number): Waymark { let s = this.all.get(k); if (!s) this.all.set(k, (s = { name: this.someName(), owner: null, known: new Set() })); return s; }
  /** Somebody has put one down: it is theirs, and they need not touch it first. */
  raise(p: Person, k: number) { this.at(k).owner = called(p); this.wake(p, k); }
  rename(p: Person, k: number, name: string): boolean {
    const s = this.all.get(k), to = christened(name);
    if (!s || !to || !this.owns(p, k)) return false;
    if (s.name === to) return true;
    s.name = to;
    this.game.marked(k, [...s.known]);
    return true;
  }
  /** Strikes one off somebody's list. */
  forget(p: Person, k: number) { const n = called(p); if (this.all.get(k)?.known.delete(n)) this.game.marked(k, [n]); }
  /** What the server says about one the player remembers, or no longer does. */
  hear(p: Person, k: number, name: string | null, mine: boolean) { if (name === null) this.all.delete(k); else this.all.set(k, { name, owner: mine ? called(p) : null, known: new Set([called(p)]) }); }

  /** Called for every block that changes. */
  changed(x: number, y: number, z: number, now: number, before: number) {
    const lower = (v: number) => (v & 255) === B.WAYSTONE && !(v >> 8 & 8), was = lower(before), is = lower(now);
    if (was === is) return;
    const k = pos(x, y, z);
    if (is) { this.at(k); return; }
    const s = this.all.get(k);
    this.all.delete(k);
    if (s?.known.size) this.game.marked(k, [...s.known]);
  }

  // ------------------------------------------------------------ those of old

  /** A piece of the world has come up. */
  arrive(c: Chunk) { const { world } = this.game; if (world.terrain && (inTheOpen(world.seed, c.cx, c.cz) !== null || besideHome(world.terrain, c.cx, c.cz) || inVillage(world.terrain, c.cx, c.cz))) this.fresh.push({ cx: c.cx, cz: c.cz }); }
  tick() {
    if (this.fresh.length && this.game.tick % 10 === 0) this.fresh = this.fresh.filter((c) => !this.settle(c.cx, c.cz));
    if (this.coming.length) this.coming = this.coming.filter((c) => !this.seat(c));
  }
  /** Puts them where they belong. Returns false as long as that cannot be told. */
  private settle(cx: number, cz: number): boolean {
    const { world } = this.game, X = cx * 32, Z = cz * 32;
    if (!world.loaded(X, Z)) return true; // it is gone again, and will come back
    const homes = [besideHome(world.terrain, cx, cz), inVillage(world.terrain, cx, cz)], dice = inTheOpen(world.seed, cx, cz);
    // so many blocks away the land around has to be there as well, for whatever somebody may have built
    if (![[-1, 0], [1, 0], [0, -1], [0, 1]].every(([i, j]) => world.loaded(X + i! * 32, Z + j! * 32))) return false;
    for (const home of homes) if (home && !this.put(home)) return false;
    if (dice === null || spare(world.terrain, X + 16, Z + 16)) return true;
    for (let n = 0; n < TRIES; n++) {
      const x = X + 4 + ((hash3(n, 1, 0, dice) >>> 4) % 24), z = Z + 4 + ((hash3(n, 2, 0, dice) >>> 4) % 24), y = world.topSolid(x, z, false) + 1, s: Site = { x, y, z, facing: (dice >>> 20) & 3, house: null };
      if (this.settled(s)) return true;
      if (y <= SEA || !this.level(s)) continue;
      return this.put(s);
    }
    return true;
  }
  /** Has anybody or anything ever changed something above or below there? Then that has been settled for good: it stands there, or stood there once. */
  private settled({ x, z }: Site): boolean {
    const e = this.game.world.edits?.get(chunkKey(x >> 5, z >> 5));
    if (e) for (let y = 0; y < WORLD_H; y++) { const v = e.get(cidx(x & 31, y, z & 31)); if (v !== undefined && !grown(v & 255)) return true; }
    return false;
  }
  /** Has somebody been building around there? What becomes of the house itself does not count: its people furnish it, open its doors, or let it go to ruin. */
  private built({ x, y, z, house: o }: Site): boolean {
    const { edits } = this.game.world;
    if (!edits) return false;
    for (let Z = z - 5; Z <= z + 5; Z++) for (let X = x - 5; X <= x + 5; X++) {
      const e = edits.get(chunkKey(X >> 5, Z >> 5));
      if (!e || (o && X >= o.x - 1 && X <= o.x + o.w && Z >= o.z - 1 && Z <= o.z + o.d)) continue;
      for (let h = -2; h <= 6; h++) { const id = (e.get(cidx(X & 31, y + h, Z & 31)) ?? 0) & 255; if (id && !grown(id)) return true; }
    }
    return false;
  }
  /** Room for it, with nothing there but air, grass and flowers? */
  private free(x: number, y: number, z: number): boolean { return [0, 1].every((h) => { const id = this.game.get(x, y + h, z) & 255; return id === 0 || B.KIND[id] === 3 || id === B.SNOW_LAYER; }); }
  /** Is there firm ground, as high as all around, and nothing on top of it? */
  private level({ x, y, z }: Site): boolean {
    const { world } = this.game;
    if (!this.free(x, y, z)) return false;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const top = world.topSolid(x + i, z + j, false), v = this.game.get(x + i, top + 1, z + j);
      if (Math.abs(top + 1 - y) > (i || j ? 1 : 0) || !GROUND.has(this.game.get(x + i, top, z + j) & 255) || B.KIND[v & 255] === 4 || B.TREE_TRUNKS.has(v & 255)) return false;
    }
    return true;
  }
  /** Sets one down, unless something is in the way for good. Returns false when somebody only happens to stand there. */
  private put(s: Site): boolean {
    const g = this.game, { x, y, z } = s;
    if (this.settled(s) || y < 2 || y + 1 >= WORLD_H || !this.free(x, y, z) || !B.SOLID[g.get(x, y - 1, z) & 255] || this.built(s)) return true;
    if (g.people.some((p) => Math.hypot(p.body.x - x - 0.5, p.body.z - z - 0.5) < 2.5 && Math.abs(p.body.y - y) < 4)) return false;
    if (g.mobs.list.some(({ body: b }) => Math.max(Math.abs(b.x - x - 0.5), Math.abs(b.z - z - 0.5)) < 0.5 + b.w / 2 && b.y < y + 2 && b.y + b.h > y)) return false;
    // whoever put them up laid a few stones around them, and most of those are still there
    if (!s.house && !s.town) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((!i && !j) || rand3(x + i, 5, z + j, y) < (i && j ? 0.35 : 0.8)) { const h = g.world.topSolid(x + i, z + j, false); if (h === y - 1) g.world.set(x + i, h, z + j, B.MOSSY_RUBBLE); }
    if (s.town && !this.all.has(pos(x, y, z))) { const name = townCalled(g.world.terrain, s.town); if (!this.taken.has(name.toLowerCase())) this.all.set(pos(x, y, z), { name, owner: null, known: new Set() }); }
    g.world.set(x, y, z, B.voxel(B.WAYSTONE, s.facing | 4));
    g.world.set(x, y + 1, z, B.voxel(B.WAYSTONE, s.facing | 4 | 8));
    return true;
  }

  // ------------------------------------------------------------ on the way

  /** Whoever comes along when somebody leaves: what they lead, what they ride, and those of their animals that follow them. What lives in water stays there, unless it is on a rope. */
  company(p: Person): Mob[] {
    const g = this.game, b = p.body, led = new Set(g.tethers.all(p).map((t) => g.tethers.other(t, p)));
    return g.mobs.list.filter((m) => !m.dead && !m.on && !m.borne && (!m.rider || m.rider === p) && Math.hypot(m.body.x - b.x, m.body.y - b.y, m.body.z - b.z) < ALONG && (led.has(m) || (!m.spec.swims && !g.tethers.of(m) && (m.rider === p || (m.heeds(p) && m.follows && !m.waits)))));
  }
  /** Is the land around one there, as far as it matters to whoever arrives? */
  there(k: number): boolean { return [-3, 3].every((i) => [-3, 3].every((j) => this.game.world.loaded(unX(k) + i, unZ(k) + j))); }
  /** Where exactly somebody arrives there, or as well as that can be told so far. `along`: somebody of that size who only comes along. */
  landing(k: number, others: readonly { x: number; y: number; z: number }[] = [], along: { w: number; h: number } | null = null): Doorstep {
    const { game: g } = this, v = g.world.known(unX(k), unY(k), unZ(k)) ?? 0;
    return (this.there(k) ? before(g.get, unX(k), unY(k), unZ(k), v >> 8, others, along) : null) ?? doorstep(k, v);
  }
  /** Those on their way to one, by the numbers that tell them from all others, and until when that matters. */
  private coming: { k: number; who: ReadonlySet<number>; until: number }[] = [];
  /** Puts them where there is room for them, as soon as that can be told. */
  private seat(c: { k: number; who: ReadonlySet<number>; until: number }): boolean {
    const g = this.game;
    if (!this.there(c.k)) return g.tick > c.until;
    for (const m of g.mobs.list) if (c.who.has(m.seed)) { const at = this.landing(c.k, [], m.body); m.body.put(at.x + g.rng.range(-0.1, 0.1), at.y, at.z + g.rng.range(-0.1, 0.1)); }
    return true;
  }
  /** Takes them along to where that person has just gone. Where the land is still missing they come up together with it. */
  bring(p: Person, all: readonly Mob[], k: number) {
    const g = this.game, there = all.filter((m) => !m.dead && g.mobs.list.includes(m)), { x, y, z, yaw } = this.landing(k);
    if (!there.length) return;
    const saved = there.map((m): MobSave => ({ ...m.save(), x, y, z, yaw }));
    g.mobs.remove(there);
    g.tethers.forget(there);
    this.coming.push({ k, who: new Set(there.map((m) => m.seed)), until: g.tick + 1200 });
    for (const s of saved) { if (s.tied === 'hand') g.tethers.expect(s.seed, p); g.mobs.lay(s); }
  }

  save(): StoneSave { return [...this.all].map(([k, s]) => [k, s.name, s.owner, [...s.known]]); }
  restore(l: StoneSave) {
    for (const [k, name, owner, known] of l) if (Number.isFinite(k) && typeof name === 'string' && Array.isArray(known)) this.all.set(k, { name: christened(name) || this.someName(), owner: typeof owner === 'string' ? owner : null, known: new Set(known.filter((n) => typeof n === 'string')) });
  }
}
