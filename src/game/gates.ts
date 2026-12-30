import type { Mob, MobSave } from '../entity/mobs.ts';
import type { Drop } from '../entity/things.ts';
import * as B from '../world/blocks.ts';
import { gateway, island, platform, type Put } from '../world/gen/end.ts';
import { props } from '../world/gen/mines.ts';
import { ruinsIn, type RuinKind } from '../world/gen/ruins.ts';
import { WORLD_H, landKey } from '../world/gen/terrain.ts';
import { VILLAGES, earlyKey, hamletIn, villageIn } from '../world/gen/villages.ts';
import { END, HUB, NETHER, OUTER, OVERWORLD, PLATFORM, ROOF, across, realmOf, type Realm } from '../world/realms.ts';
import { chunkKey } from '../world/world.ts';
import { Fight, type FightSave } from './endfight.ts';
import { beside } from './landing.ts';
import { free, type Get, type Mover } from './physics.ts';
import { SIDES, pos, unX, unY, unZ } from './places.ts';
import type { Person, Stage } from './stage.ts';
import { VIOLET } from './violet.ts';

/** For how many ticks one has to stand in a nether portal. Whoever has everything goes at once, and so does everybody through the others. */
export const WAIT = 80;
/** Ticks that somebody who has just come has to be out of the portal before it takes them back, and the same for creatures and things. */
const REST = 10, AGAIN = 300;
/** The largest opening of a frame, and the smallest. */
const MOST = 21, WIDE = 2, HIGH = 3;
/** How far from where one ought to come out another portal may be to be used: in the Overworld, and in the Nether. */
const SEEK = 128, NEAR = 16;
/** How far away a new one in the Nether may stand: so close that the way back is sure to end at the portal somebody came through. */
const CLOSE = 14;
/** Ticks for which the land on the other side is kept ready. */
const READY = 200;
/** One in so many ticks somebody comes out of a portal by themselves, for every block along its bottom. */
const STRAYS = 60000;

/** The names of places as they stand in a sentence. */
export const PLACES = ['the Overworld', 'the Nether', 'the End'] as const;

/** The opening of a frame: its lowest cell on the side of the smaller numbers, how wide and high it is, and whether it runs along x (0) or z (1). */
export interface Frame { x: number; y: number; z: number; w: number; h: number; axis: 0 | 1 }
const ALONG = [[1, 0], [0, 1]] as const;
/** Weeping obsidian does not count. */
const stone = (v: number) => v === B.OBSIDIAN, clear = (v: number) => v === 0 || (v & 255) === B.NETHER_PORTAL;

/** The frame of obsidian around a cell, or null if there is none or a piece is missing. Its corners do not matter. */
export function frameAt(get: Get, x: number, y: number, z: number, axis: 0 | 1): Frame | null {
  const [dx, dz] = ALONG[axis];
  if (!clear(get(x, y, z))) return null;
  for (let i = 0; i < MOST && clear(get(x, y - 1, z)); i++) y--;
  const edge = (X: number, Z: number, s: number): number => {
    for (let i = 0; i <= MOST; i++) {
      const a = X + dx * s * i, b = Z + dz * s * i, v = get(a, y, b);
      if (!clear(v)) return stone(v) ? i : 0;
      if (!stone(get(a, y - 1, b))) return 0;
    }
    return 0;
  };
  const left = edge(x, z, -1), X = x - dx * (left - 1), Z = z - dz * (left - 1), w = left ? edge(X, Z, 1) : 0;
  if (w < WIDE || w > MOST) return null;
  const row = (h: number, ok: (v: number) => boolean) => { for (let i = 0; i < w; i++) if (!ok(get(X + dx * i, y + h, Z + dz * i))) return false; return true; };
  let h = 0;
  for (; h <= MOST && row(h, clear); h++) if (!stone(get(X - dx, y + h, Z - dz)) || !stone(get(X + dx * w, y + h, Z + dz * w))) return null;
  return h >= HIGH && h <= MOST && row(h, stone) ? { x: X, y, z: Z, w, h, axis } : null;
}
/** Every cell in it. */
export function* cellsOf(f: Frame): Iterable<[number, number, number]> { const [dx, dz] = ALONG[f.axis]; for (let h = 0; h < f.h; h++) for (let i = 0; i < f.w; i++) yield [f.x + dx * i, f.y + h, f.z + dz * i]; }
/** The dark frame that a flame on this block of obsidian would light, whichever side of it was struck. */
export function tinder(get: Get, x: number, y: number, z: number): Frame | null {
  if (!stone(get(x, y, z)) || realmOf(x) === END) return null;
  for (const [a, b, c] of SIDES) if (get(x + a, y + b, z + c) === 0) for (const axis of [0, 1] as const) { const f = frameAt(get, x + a, y + b, z + c, axis); if (f) return f; }
  return null;
}
/** The twelve places around the middle of an end portal. */
const TWELVE = Array.from({ length: 25 }, (_, i) => [(i % 5) - 2, Math.floor(i / 5) - 2] as const).filter(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) === 2 && Math.abs(x) !== Math.abs(z));

interface Walker { /** Ticks they have been standing in one, and how long they have to keep out of it. */ ticks: number; rest: number; /** From where they have just been sent somewhere else. */ gone: { at: number; x: number; z: number } | null }
/** A cell that takes whoever is in it somewhere else, and what kind it is. */
interface Cell { id: number; x: number; y: number; z: number }
/** Where it leads. `home`: to wherever they wake up. */
interface Way { x: number; y: number; z: number; yaw: number; realm: Realm; home?: boolean }
/** Animals that come along, and by which numbers one knows them again on the other side. */
interface Company { p: Person; with: readonly Mob[]; x: number; z: number; until: number; laid: ReadonlySet<number> | null }
export interface GateSave { /** Which gateway leads to which other one. */ ways: [number, number][]; /** Ruins this world does without, because people had built there before there were any. */ without: string[]; /** Knows of the bastions and of the cities in the End. */ towns?: true; pyramids?: true; /** And of old mines and dungeons. */ mines?: true; /** And of villages. */ villages?: true; /** And of those that look as they do now, see gen/villages.ts. `without` also names the squares of the map that still have the one of the first day. */ dressed?: true; /** And of what grows wild since then. `without` also names the parts of the land that do without it. */ crops?: true; fight?: FightSave }

/** What has been added to the worlds since there are ruins, all at a time. */
const LATER = { towns: ['bastion', 'spire'], pyramids: ['pyramid'], mines: ['mine', 'dungeon'], villages: ['village'] } as const satisfies Record<string, readonly RuinKind[]>;
/** So far below a village caves are filled up, and with them whatever somebody has made of one. */
const CAVED = 15;
/** What grass, snow and hungry animals change by themselves. */
const grown = (v: number) => { const id = v & 255; return id === B.TURF || id === B.SNOWTURF || id === B.DIRT || id === B.SNOW_LAYER || B.KIND[id] === 3; };

/** All portals: how they are lit, when they go out, and where they take whoever goes through. */
export class Gates {
  private readonly game: Stage;
  /** Every cell of light in a frame of obsidian, also where nothing is loaded. */
  readonly lit = new Set<number>();
  private read = false;
  /** Places at which a frame has changed, and at which an eye was put in, to be looked at with the next tick. */
  private loose: number[] = [];
  private eyes: number[] = [];
  private cracked: { x: number; y: number; z: number; by: Person | null }[] = [];
  private readonly walkers = new WeakMap<Person, Walker>();
  /** Until which tick creatures, by the numbers that tell them from all others, and things have to wait. */
  private readonly rests = new Map<number, number>();
  private readonly lain = new WeakMap<Drop, number>();
  private coming: Company[] = [];
  /** Land that is kept ready for somebody, by its middle, and until when. */
  private readonly held = new Map<number, { x: number; z: number; until: number }>();
  readonly ways = new Map<number, number>();
  readonly fight: Fight;
  constructor(game: Stage) { this.game = game; this.fight = new Fight(game, this); }

  // ------------------------------------------------------------ the land over there

  /** Has the land around a place come up? If not, it will. */
  ready(x: number, z: number): boolean {
    const { world, tick } = this.game, cx = Math.floor(x) >> 5, cz = Math.floor(z) >> 5;
    this.held.set(chunkKey(cx, cz), { x, z, until: tick + READY });
    world.wanted = [...this.held.values()];
    let all = true;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!world.loaded((cx + i) << 5, (cz + j) << 5)) { all = false; world.request(cx + i, cz + j); }
    return all;
  }
  private forget() {
    const { tick, world } = this.game;
    for (const [k, h] of this.held) if (tick > h.until) this.held.delete(k);
    world.wanted = [...this.held.values()];
    for (const [k, t] of this.rests) if (tick > t) this.rests.delete(k);
  }

  // ------------------------------------------------------------ lit, and gone out

  /** Called for every block that changes. */
  changed(x: number, y: number, z: number, now: number, before: number) {
    const was = before & 255, is = now & 255, eye = (v: number) => (v & 255) === B.END_FRAME && ((v >> 8) & 4) !== 0;
    if (is === B.NETHER_PORTAL) this.lit.add(pos(x, y, z)); else if (was === B.NETHER_PORTAL) this.lit.delete(pos(x, y, z));
    if ((was === B.NETHER_PORTAL && is !== was) || (stone(before) && !stone(now))) this.loose.push(x, y, z);
    if (eye(now) && !eye(before)) this.eyes.push(x, y, z);
    if (is === B.END_CRYSTAL && was !== is) this.fight.placed(x, y, z);
  }
  /** Those that were lit before the world was opened. */
  private recall() {
    this.read = true;
    for (const [k, m] of this.game.world.edits ?? []) for (const [i, v] of m) if ((v & 255) === B.NETHER_PORTAL) this.lit.add(pos(((Math.floor(k / 65536) - 32768) << 5) | ((i >> 8) & 31), i & 255, (((k % 65536) - 32768) << 5) | ((i >> 13) & 31)));
  }
  /** Fire on a block of a frame. Returns whether it caught. */
  kindle(x: number, y: number, z: number): boolean {
    const g = this.game, f = tinder(g.get, x, y, z);
    if (!f) return false;
    this.fill(f);
    g.audio.play('gateLit', x + 0.5, y + 0.5, z + 0.5, 0.9);
    return true;
  }
  private fill(f: Frame) { for (const [x, y, z] of cellsOf(f)) this.game.world.set(x, y, z, B.voxel(B.NETHER_PORTAL, f.axis)); }
  /** Something about a frame has changed next to these. As long as part of it is out of sight nobody can tell. */
  private check(x: number, y: number, z: number): boolean {
    const g = this.game, w = g.world;
    if (![-MOST - 1, 0, MOST + 1].every((d) => w.loaded(x + d, z) && w.loaded(x, z + d))) return !w.loaded(x, z);
    for (const [a, b, c] of SIDES) {
      const v = g.get(x + a, y + b, z + c), axis = ((v >> 8) & 1) as 0 | 1;
      if ((v & 255) !== B.NETHER_PORTAL || (axis ? a : c)) continue;
      const f = frameAt(g.get, x + a, y + b, z + c, axis);
      if (!f || ![...cellsOf(f)].every(([X, Y, Z]) => (g.get(X, Y, Z) & 255) === B.NETHER_PORTAL)) this.fade(x + a, y + b, z + c, axis);
    }
    return true;
  }
  /** The light goes out, all of it. */
  private fade(x: number, y: number, z: number, axis: 0 | 1) {
    const g = this.game, all: [number, number, number][] = [[x, y, z]], seen = new Set([pos(x, y, z)]), [dx, dz] = ALONG[axis];
    for (let i = 0; i < all.length; i++) {
      const [X, Y, Z] = all[i]!;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const nx = X + dx * a, ny = Y + b, nz = Z + dz * a, k = pos(nx, ny, nz); if (!seen.has(k) && (g.get(nx, ny, nz) & 255) === B.NETHER_PORTAL) { seen.add(k); all.push([nx, ny, nz]); } }
    }
    for (const [X, Y, Z] of all) { g.world.set(X, Y, Z, B.AIR); if (all.length < 30 || g.rng.chance(0.3)) g.fx.sparkle(X + 0.5, Y + 0.5, Z + 0.5, 3, VIOLET); }
    g.audio.shatter('glass', x + 0.5, y + 0.5, z + 0.5);
  }
  /** Is this eye the twelfth? */
  private complete(x: number, y: number, z: number) {
    const g = this.game, has = (X: number, Z: number) => { const v = g.get(X, y, Z); return (v & 255) === B.END_FRAME && ((v >> 8) & 4) !== 0; };
    for (const [a, b] of TWELVE) {
      const X = x - a, Z = z - b;
      if (!TWELVE.every(([i, j]) => has(X + i, Z + j))) continue;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = g.get(X + i, y, Z + j); if (v && (v & 255) !== B.END_PORTAL) g.breakBlock(X + i, y, Z + j, { drops: true, quiet: true }); g.world.set(X + i, y, Z + j, B.END_PORTAL); }
      g.audio.play('gateEnd', X + 0.5, y + 0.5, Z + 0.5, 1);
      for (const p of g.people) if (Math.hypot(p.body.x - X, p.body.z - Z) < 40) p.hear('The way to the End is open');
      return;
    }
  }

  // ------------------------------------------------------------ where they lead

  /** The portal closest to where one ought to come out. */
  private closest(x: number, y: number, z: number): number | null {
    const realm = realmOf(x), far = realm === NETHER ? NEAR : SEEK;
    let best: number | null = null, d = Infinity;
    for (const k of this.lit) {
      const X = unX(k), Y = unY(k), Z = unZ(k);
      if (Math.abs(X - x) > far || Math.abs(Z - z) > far || realmOf(X) !== realm) continue;
      const q = (X - x) ** 2 + (Y - y) ** 2 + (Z - z) ** 2;
      if (q < d) { d = q; best = k; }
    }
    return best;
  }
  /** The other side of a nether portal, or null as long as the land there is missing. With `build` a new one comes into being where there is none. */
  private through(c: Cell, b: Mover, yaw: number, build: boolean): Way | null {
    const g = this.game, axis = ((g.get(c.x, c.y, c.z) >> 8) & 1) as 0 | 1, [x, z] = across(Math.floor(b.x), Math.floor(b.z)), y = Math.floor(b.y);
    for (;;) {
      const k = this.closest(x, y, z);
      if (k === null) break;
      if (!this.ready(unX(k), unZ(k))) return null;
      const v = g.get(unX(k), unY(k), unZ(k)), f = (v & 255) === B.NETHER_PORTAL ? frameAt(g.get, unX(k), unY(k), unZ(k), ((v >> 8) & 1) as 0 | 1) : null;
      if (f) return this.before(f, axis, yaw);
      this.lit.delete(k); // it went out while nobody was there
    }
    if (!this.ready(x, z) || !build) return null;
    return this.before(this.raise(x, y, z, axis), axis, yaw);
  }
  /** In the middle of it, looking the same way relative to it as before. */
  private before(f: Frame, axis: 0 | 1, yaw: number): Way { const [dx, dz] = ALONG[f.axis]; return { x: f.x + 0.5 + (dx * (f.w - 1)) / 2, y: f.y, z: f.z + 0.5 + (dz * (f.w - 1)) / 2, yaw: yaw + (axis === f.axis ? 0 : Math.PI / 2), realm: realmOf(f.x) }; }

  /** Builds a portal where there is room for one, as close as possible, or makes room in mid air or in the rock. */
  private raise(x: number, y: number, z: number, axis: 0 | 1): Frame {
    const g = this.game, nether = realmOf(x) === NETHER, [dx, dz] = ALONG[axis], top = nether ? ROOF - 5 : WORLD_H - 6;
    const air = (v: number) => v === 0 || (B.BLOCKS[v & 255]!.replaceable && B.KIND[v & 255] !== 4), firm = (v: number) => B.OPAQUE[v & 255] === 1;
    // four long, `off` to one side, with firm ground below and four blocks of air above
    const fits = (X: number, Y: number, Z: number, off: number) => {
      for (let i = -1; i < 3; i++) for (let h = -1; h < 4; h++) { const v = g.get(X + dx * i + dz * off, Y + h, Z + dz * i + dx * off); if (h < 0 ? !firm(v) : !air(v)) return false; }
      return true;
    };
    let best: [number, number, number] | null = null, d = Infinity, only: [number, number, number] | null = null, e = Infinity;
    const r = nether ? CLOSE : NEAR;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const X = x + i, Z = z + j;
      for (let Y = Math.min(top, g.world.topSolid(X, Z) + 1); Y > 1; Y--) {
        if (!air(g.get(X, Y, Z)) || !firm(g.get(X, Y - 1, Z))) continue;
        const q = i * i + (Y - y) ** 2 + j * j;
        if (q >= d || !fits(X, Y, Z, 0)) continue;
        if (fits(X, Y, Z, 1) && fits(X, Y, Z, -1)) { d = q; best = [X, Y, Z]; } else if (q < e) { e = q; only = [X, Y, Z]; }
      }
    }
    let [X, Y, Z] = best ?? only ?? [x, Math.max(70, Math.min(nether ? 118 : WORLD_H - 10, y)), z];
    if (!best && !only) {
      X -= dx; Z -= dz;
      for (let off = -1; off <= 1; off++) for (let i = 0; i < 2; i++) for (let h = -1; h < 3; h++) this.lay(X + dx * i + dz * off, Y + h, Z + dz * i + dx * off, h < 0 ? B.OBSIDIAN : B.AIR);
    }
    for (let i = -1; i < 3; i++) for (let h = -1; h < 4; h++) if (i < 0 || i > 1 || h < 0 || h > 2) this.lay(X + dx * i, Y + h, Z + dz * i, B.OBSIDIAN); else this.lay(X + dx * i, Y + h, Z + dz * i, B.AIR);
    const f: Frame = { x: X, y: Y, z: Z, w: 2, h: 3, axis };
    this.fill(f);
    return f;
  }
  /** Puts something down, and leaves what was there lying around. */
  private readonly lay: Put = (x, y, z, v) => {
    const g = this.game, was = g.get(x, y, z);
    if (was === v) return;
    if (was && B.KIND[was & 255] !== 4 && Number.isFinite(B.BLOCKS[was & 255]!.hardness)) g.breakBlock(x, y, z, { drops: true, quiet: true });
    g.world.set(x, y, z, v);
  };

  /** The way into the End: always onto the same platform, which is there again whatever has become of it. */
  private toEnd(arrives: boolean): Way | null {
    if (!this.ready(PLATFORM.x, PLATFORM.z)) return null;
    if (arrives) platform(this.lay);
    return { x: PLATFORM.x + 0.5, y: PLATFORM.y + 1, z: PLATFORM.z + 0.5, yaw: Math.PI / 2, realm: END };
  }
  /** From the middle of the End out to the islands around it, and back again. */
  private throughGateway(c: Cell, yaw: number): Way | null {
    const k = pos(c.x, c.y, c.z), to = this.ways.get(k) ?? this.found(k);
    if (to === null || !this.ready(unX(to), unZ(to))) return null;
    const [x, y, z] = this.ledge(unX(to), unY(to), unZ(to));
    return { x: x + 0.5, y, z: z + 0.5, yaw, realm: END };
  }
  /** The first to go through finds out where it leads: the first island in that direction, or a small one that nobody has seen before. */
  private found(k: number): number | null {
    const g = this.game, t = g.world.terrain, X = unX(k), Z = unZ(k), d = Math.hypot(X - HUB[END], Z) || 1, ux = (X - HUB[END]) / d, uz = Z / d, put: Put = (a, b, c, v) => { g.world.set(a, b, c, v); };
    if (!t || d > OUTER / 2) return null; // whoever set one up somewhere else has to do without
    let x = HUB[END] + Math.round(ux * (OUTER + 24)), z = Math.round(uz * (OUTER + 24)), there = false;
    for (let r = OUTER + 24; r < OUTER + 520 && !there; r += 4) { const a = HUB[END] + Math.round(ux * r), b = Math.round(uz * r), q = island(t, a, b); if (q.top > q.bottom && q.in > 0.15) { x = a; z = b; there = true; } }
    if (!this.ready(x, z)) return null;
    let y = -1;
    for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) y = Math.max(y, g.world.topSolid(x + i, z + j, false));
    if (y < 20) { y = 75; this.islet(x, y, z); }
    y = Math.min(WORLD_H - 6, y + 10);
    gateway(x, y, z, put);
    const to = pos(x, y, z);
    this.ways.set(k, to);
    this.ways.set(to, k);
    return to;
  }
  /** A little ground in the void. */
  islet(x: number, y: number, z: number, r = 4) { for (let h = 0; h < r; h++) { const w = r - h - 0.5; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= w * w + 1 && !this.game.get(x + i, y - h, z + j)) this.game.world.set(x + i, y - h, z + j, B.END_STONE); } }
  /** The highest ground close to a gateway. */
  private ledge(x: number, y: number, z: number): [number, number, number] {
    const g = this.game;
    let best: [number, number, number] | null = null;
    const look = () => { for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) for (let Y = WORLD_H - 2; Y > (best?.[1] ?? 1); Y--) { const id = g.get(x + i, Y - 1, z + j) & 255; if ((i || j) && B.OPAQUE[id] && id !== B.ROOTROCK && free(g.get, x + i + 0.5, Y, z + j + 0.5, 0.6, 1.8)) { best = [x + i, Y, z + j]; break; } } };
    look();
    if (!best) { this.islet(x, Math.max(8, y - 8), z); look(); }
    return best ?? [x, y + 3, z];
  }

  /** What there is in a body's way that takes it elsewhere. */
  private inside(b: Mover): Cell | null {
    const { get } = this.game, r = Math.max(0.05, b.w / 2 - 0.05);
    for (let y = Math.floor(b.y); y <= Math.floor(b.y + b.h - 0.05); y++) for (let z = Math.floor(b.z - r); z <= Math.floor(b.z + r); z++) for (let x = Math.floor(b.x - r); x <= Math.floor(b.x + r); x++) {
      const id = get(x, y, z) & 255;
      if (B.PASSAGES.has(id) && (id !== B.END_PORTAL || b.y < y + 0.75)) return { id, x, y, z };
    }
    return null;
  }
  /** Where a cell leads whoever is in it, or null as long as nobody can tell. `build`: they are going now. */
  private way(c: Cell, b: Mover, yaw: number, build: boolean): Way | null {
    if (c.id === B.NETHER_PORTAL) return this.through(c, b, yaw, build);
    if (c.id === B.END_GATEWAY) return build ? this.throughGateway(c, yaw) : null;
    return realmOf(c.x) === END ? { x: 0, y: 0, z: 0, yaw, realm: 0, home: true } : this.toEnd(build);
  }

  // ------------------------------------------------------------ who goes through

  private walk(p: Person) {
    const g = this.game, b = p.body, c = this.inside(b);
    let s = this.walkers.get(p);
    if (!s) this.walkers.set(p, (s = { ticks: 0, rest: c ? REST : 0, gone: null })); // whoever was in one when they left does not leave again
    if (s.gone) {
      if (Math.hypot(b.x - s.gone.x, b.z - s.gone.z) < 40 && g.tick - s.gone.at < 200) return;
      s.gone = null;
      s.rest = REST;
    }
    if (p.dead) { s.ticks = 0; return; }
    if (s.rest) { if (!c) s.rest--; return; }
    if (!c) { s.ticks = Math.max(0, s.ticks - 4); return; }
    this.go(p, s, c);
  }
  private go(p: Person, s: Walker, c: Cell) {
    const g = this.game, b = p.body, yaw = Math.atan2(-p.gaze[0], -p.gaze[2]);
    if (++s.ticks < (c.id === B.NETHER_PORTAL && !p.creative ? WAIT : 1)) { if (s.ticks % 20 === 1) this.way(c, b, yaw, false); return; }
    const to = this.way(c, b, yaw, true);
    if (!to) return;
    const along = g.sim.stones.company(p);
    s.ticks = 0;
    s.gone = { at: g.tick, x: b.x, z: b.z };
    g.fx.sparkle(b.x, b.y + 0.9, b.z, 24, VIOLET);
    g.audio.play('gateGo', b.x, b.y + 1, b.z, 0.45);
    if (along.length) this.coming.push({ p, with: along, x: b.x, z: b.z, until: g.tick + 1200, laid: null });
    g.ferry(p, to.home ? null : [to.x, to.y, to.z], to.yaw, PLACES[to.realm], along);
  }
  /** Something of somebody's has flown into a gateway, and takes them along. */
  drawn(p: Person, x: number, y: number, z: number) { const s = this.walkers.get(p); if (s && !s.gone) this.go(p, s, { id: B.END_GATEWAY, x, y, z }); }

  /** Animals follow whoever has just gone through. Returns true once there is nothing left to do. */
  private follow(c: Company): boolean {
    const g = this.game, b = c.p.body;
    if (!g.people.includes(c.p) || g.tick > c.until) return true;
    if (!c.laid) {
      if (Math.hypot(b.x - c.x, b.z - c.z) < 40) return false;
      const there = c.with.filter((m) => !m.dead && g.mobs.list.includes(m)), saved = there.map((m): MobSave => ({ ...m.save(), x: b.x, y: b.y, z: b.z }));
      g.mobs.remove(there);
      g.tethers.forget(there);
      for (const s of saved) { if (s.tied === 'hand') g.tethers.expect(s.seed, c.p); g.mobs.lay(s); }
      c.laid = new Set(there.map((m) => m.seed));
    }
    if (!c.laid.size) return true;
    if (![-4, 4].every((i) => [-4, 4].every((j) => g.world.loaded(Math.floor(b.x) + i, Math.floor(b.z) + j)))) return false;
    const taken: { x: number; y: number; z: number }[] = [];
    for (const m of g.mobs.list) if (c.laid.has(m.seed)) {
      const at = beside(g.get, { x: b.x, y: b.y, z: b.z, yaw: 0, flying: false }, taken) ?? [b.x, b.y, b.z];
      m.body.put(...at);
      taken.push({ x: at[0], y: at[1], z: at[2] });
      this.rests.set(m.seed, g.tick + AGAIN);
    }
    return true;
  }
  /** Creatures and things that get into one, as long as there is another one for them to come out of. */
  private strays() {
    const g = this.game, { tick } = g;
    /** Takes them there. Returns false when they have to stay for now. */
    const pass = (b: Mover, until: number | undefined, rest: () => void, put: (x: number, y: number, z: number) => void) => {
      const c = this.inside(b);
      if (!c) return;
      if (until !== undefined && until > tick) { rest(); return; } // still in the one it came out of
      if (c.id === B.END_GATEWAY) return;
      let to = c.id === B.NETHER_PORTAL ? this.through(c, b, 0, false) : realmOf(c.x) === END ? null : this.toEnd(true);
      if (c.id === B.END_PORTAL && realmOf(c.x) === END) { const at = g.cradle; if (at && this.ready(at[0], at[2])) to = { x: at[0], y: Math.max(at[1], g.world.topSolid(Math.floor(at[0]), Math.floor(at[2])) + 1), z: at[2], yaw: 0, realm: 0 }; }
      if (!to) return;
      g.fx.sparkle(b.x, b.y + b.h / 2, b.z, 8, VIOLET);
      put(to.x, to.y + 0.02, to.z);
      rest();
    };
    for (const m of g.mobs.list) {
      if (m.dead || m.rider || m.on || m.bears || m.borne || m.spec.boss || g.tethers.of(m)) continue;
      pass(m.body, this.rests.get(m.seed), () => this.rests.set(m.seed, tick + AGAIN), (x, y, z) => { m.body.put(x, y, z); m.foe = null; m.anger = 0; m.halt(); });
    }
    for (const d of g.things.drops) if (d.taken < 0) pass(d.m, this.lain.get(d), () => this.lain.set(d, tick + AGAIN), (x, y, z) => { d.m.put(x, y + 0.3, z); d.m.vx = d.m.vz = 0; });
  }
  /** Now and then somebody from over there looks in. */
  private visitors() {
    const g = this.game;
    if (g.peaceful || !this.lit.size || g.tick % 20) return;
    for (const k of this.lit) {
      const x = unX(k), y = unY(k), z = unZ(k);
      if (realmOf(x) || !g.rng.chance(20 / STRAYS) || g.distance(x, z) > 64 || !g.world.loaded(x, z) || !B.SOLID[g.get(x, y - 1, z) & 255]) continue;
      if (g.mobs.list.filter((m) => m.kind === 'hollow_brock' && Math.hypot(m.body.x - x, m.body.z - z) < 48).length > 3) continue;
      const m = g.mobs.add('hollow_brock', x + 0.5, y, z + 0.5);
      this.rests.set(m.seed, g.tick + AGAIN);
      m.say('idle');
    }
  }

  // ------------------------------------------------------------ odds and ends

  /** A crystal has been hit, and will go off at once. */
  crack(x: number, y: number, z: number, by: Person | null) { if (!this.cracked.some((c) => c.x === x && c.y === y && c.z === z)) this.cracked.push({ x, y, z, by }); }
  private burst({ x, y, z, by }: { x: number; y: number; z: number; by: Person | null }) {
    const g = this.game;
    if ((g.get(x, y, z) & 255) !== B.END_CRYSTAL) return;
    this.fight.lost(x, y, z, by);
    g.world.set(x, y, z, B.AIR);
    g.explode(x + 0.5, y + 0.8, z + 0.5, 6, 'an end crystal');
  }
  /** A dragon egg does not let anybody touch it: it is somewhere else. */
  hop(x: number, y: number, z: number): boolean {
    const g = this.game, r = g.rng, v = g.get(x, y, z);
    if ((v & 255) !== B.DRAGON_EGG) return false;
    for (let i = 0; i < 1000; i++) {
      const X = x + r.int(-15, 15), Y = y + r.int(-7, 7), Z = z + r.int(-15, 15);
      if (Y < 1 || Y >= WORLD_H || !g.world.loaded(X, Z) || g.get(X, Y, Z)) continue;
      g.world.set(x, y, z, B.AIR);
      g.world.set(X, Y, Z, v);
      for (let k = 0; k <= 12; k++) g.fx.sparkle(x + 0.5 + ((X - x) * k) / 12, y + 0.5 + ((Y - y) * k) / 12, z + 0.5 + ((Z - z) * k) / 12, 3, VIOLET);
      g.audio.play('vanish', x + 0.5, y + 0.5, z + 0.5, 0.6);
      return true;
    }
    return false;
  }
  /** Nobody can sleep in the Nether or in the End, and beds there do not put up with anybody who tries. */
  slumber(x: number, y: number, z: number): boolean {
    const g = this.game, v = g.get(x, y, z);
    if (!B.BEDS.has(v & 255) || !realmOf(x)) return false;
    g.world.set(x, y, z, B.AIR);
    for (const [a, b, c] of SIDES) if (!b && B.BEDS.has(g.get(x + a, y, z + c) & 255) && (g.get(x + a, y, z + c) & 255) === (v & 255)) g.world.set(x + a, y, z + c, B.AIR);
    g.explode(x + 0.5, y + 0.5, z + 0.5, 5, 'trying to sleep where nobody can');
    return true;
  }

  // ------------------------------------------------------------ twenty times a second

  tick() {
    const g = this.game;
    if (!this.read) this.recall();
    if (this.loose.length) { const l = this.loose.splice(0); for (let i = 0; i < l.length; i += 3) if (!this.check(l[i]!, l[i + 1]!, l[i + 2]!)) this.loose.push(l[i]!, l[i + 1]!, l[i + 2]!); }
    if (this.eyes.length) { const l = this.eyes.splice(0); for (let i = 0; i < l.length; i += 3) this.complete(l[i]!, l[i + 1]!, l[i + 2]!); }
    if (this.cracked.length) for (const c of this.cracked.splice(0)) this.burst(c);
    for (const p of g.people) this.walk(p);
    if (this.coming.length) this.coming = this.coming.filter((c) => !this.follow(c));
    if (g.tick % 5 === 0) this.strays();
    if (g.tick % 40 === 0 && (this.held.size || this.rests.size)) this.forget();
    this.visitors();
    this.fight.tick();
  }

  // ------------------------------------------------------------ keeping

  save(): GateSave { return { ways: [...this.ways], without: [...(this.game.world.terrain?.without ?? [])], towns: true, pyramids: true, mines: true, villages: true, dressed: true, crops: true, fight: this.fight.save() }; }
  /** Skip newly introduced structures wherever people had already built or dug. `seen`: chunks somebody has been to. */
  restore(s: GateSave | undefined, seen: readonly number[] = []) {
    const { terrain } = this.game.world;
    if (!s) { terrain?.refuse([...this.spoilt(), ...this.tended()]); return; }
    for (const [a, b] of s.ways ?? []) if (Number.isFinite(a) && Number.isFinite(b)) this.ways.set(a, b);
    const without = (s.without ?? []).filter((k) => typeof k === 'string');
    if (!s.towns) without.push(...this.spoilt('towns'));
    if (!s.pyramids) without.push(...this.spoilt('pyramids'));
    if (!s.mines) without.push(...this.spoilt('mines'));
    if (!s.villages) without.push(...this.spoilt('villages'));
    else if (!s.dressed) without.push(...this.familiar(seen));
    if (!s.crops) without.push(...this.tended());
    terrain?.refuse(without);
    this.fight.restore(s.fight);
  }
  /** Where nothing new may grow, because somebody has built, dug or felled something there: the air in a room is not saved with its floor. */
  private tended(): string[] {
    const { terrain, edits } = this.game.world, out: string[] = [];
    if (!terrain || !edits || terrain.kind !== 'normal') return out;
    for (const [k, m] of edits) {
      const cx = Math.floor(k / 65536) - 32768, cz = (k % 65536) - 32768;
      if (realmOf(cx * 32) === OVERWORLD && [...m.values()].some((v) => !grown(v))) out.push(landKey(cx, cz));
    }
    return out;
  }
  /** The squares of the map in which somebody has seen the village of the first day, or knows the land where the one of today would be: there everything stays as they found it. */
  private familiar(seen: readonly number[]): string[] {
    const { terrain, edits } = this.game.world, out = new Set<string>(), S = 32;
    if (!terrain || terrain.kind !== 'normal') return [];
    for (const k of new Set([...seen, ...(edits?.keys() ?? [])])) {
      const X = (Math.floor(k / 65536) - 32768) * S, Z = ((k % 65536) - 32768) * S;
      if (realmOf(X) !== OVERWORLD) continue;
      // one chunk more all around, because farms and trees keep away from villages
      const x0 = X - S, z0 = Z - S, x1 = X + 2 * S - 1, z1 = Z + 2 * S - 1;
      for (let i = Math.floor(x0 / VILLAGES); i <= Math.floor(x1 / VILLAGES); i++) for (let j = Math.floor(z0 / VILLAGES); j <= Math.floor(z1 / VILLAGES); j++) {
        const key = earlyKey(i, j);
        if (!out.has(key) && [hamletIn(terrain, i, j), villageIn(terrain, i, j)].some((q) => q && q.x0 <= x1 && q.x1 >= x0 && q.z0 <= z1 && q.z1 >= z0)) out.add(key);
      }
    }
    return [...out];
  }
  private spoilt(kind: keyof typeof LATER | null = null): string[] {
    const towns = kind === 'towns', kinds: readonly RuinKind[] | null = kind && LATER[kind];
    const { terrain, edits } = this.game.world, out = new Set<string>();
    if (!terrain || !edits) return [];
    for (const [k, m] of edits) {
      const X = (Math.floor(k / 65536) - 32768) * 32, Z = ((k % 65536) - 32768) * 32;
      if (!!realmOf(X) !== towns) continue;
      for (const q of kinds ? kinds.flatMap((k) => ruinsIn(terrain, X, Z, X + 31, Z + 31, k)) : ruinsIn(terrain, X, Z, X + 31, Z + 31)) {
        if (out.has(q.key)) continue;
        const near = (q.rooms ?? [q]).filter((b) => b.x1 >= X - 1 && b.x0 <= X + 32 && b.z1 >= Z - 1 && b.z0 <= Z + 32), by = q.rooms ? 1 : 0, deep = q.kind === 'village' ? CAVED : by;
        if (kind === 'mines') near.push(...props(q).filter((b) => b.x1 >= X && b.x0 <= X + 31 && b.z1 >= Z && b.z0 <= Z + 31));
        for (const [c, v] of m) { const x = X + ((c >> 8) & 31), y = c & 255, z = Z + (c >> 13); if (near.some((b) => x >= b.x0 - by && x <= b.x1 + by && z >= b.z0 - by && z <= b.z1 + by && y >= b.y0 - deep && y <= b.y1 + by) && !grown(v)) { out.add(q.key); break; } }
      }
    }
    // where people come to life has to stay open country, or they would do so on a roof
    const at = this.game.cradle;
    if (at && (!kind || kind === 'villages')) for (const q of ruinsIn(terrain, Math.floor(at[0]) - 10, Math.floor(at[2]) - 10, Math.floor(at[0]) + 10, Math.floor(at[2]) + 10, 'village')) out.add(q.key);
    return [...out];
  }
}
