import { Rng, hash3 } from '../core/math.ts';
import { PICTURES } from '../data/pictures.ts';
import * as B from '../world/blocks.ts';
import { UNDER, coverOf } from '../world/covers.ts';
import { ID, PIECE, fresh, pieceOf, type Look, type PieceKey } from '../world/furniture.ts';
import type { Homestead } from '../world/gen/structures.ts';
import { coverable, covers, otherHalf, stands, type Cell } from './furnish.ts';
import type { Get } from './physics.ts';
import { FACING, pos, unX, unY, unZ } from './places.ts';

/*
 * How the people of the homesteads have furnished their houses. A house gets its furniture once, when somebody comes near it for the first time, and
 * from then on that is a change like any other: worlds keep it, and houses that somebody already knows stay the way they are. Everything is drawn
 * from the seed of the house, but nothing is put where it does not fit: each group of pieces is tried in its place, and taken back as a whole if
 * something was there already, if it hangs on nothing, or if one could not walk from the door to everything in the house any more.
 */

/** What is to be done in a house, in this order. */
export interface Plan {
  sets: [x: number, y: number, z: number, v: number][];
  lays: [x: number, y: number, z: number, side: number, v: number][];
  shows: [x: number, y: number, z: number, keys: (string | null)[]][];
  /** Where one can stand afterwards, the best places first. */
  free: Cell[];
}

/** Under a roof of thatch live people of whom many have next to nothing. */
export const isPoor = (s: Homestead) => s.style === 2 && hash3(s.x, 4711, s.z, s.seed) % 100 < 55;

type Dress = Partial<Look>;
const [OAK, BIRCH, PINE, CHERRY, WALNUT, WHITE, SAGE, EBONY] = [0, 1, 2, 3, 4, 5, 6, 7], DYE = ['white', 'ochre', 'russet', 'rose', 'moss', 'teal', 'indigo', 'charcoal'], [CHALK, OCHRE, RUSSET, ROSE, MOSS, TEAL, INDIGO] = [0, 1, 2, 3, 4, 5, 6];
/** Colours, woods and patterns that go together in one house. */
interface Taste { wood: number; second: number; main: number; accent: number }

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const, CEILING = 14;

/** A house while it is being furnished. Everything is counted from its north west corner: x to the east, h up from the floor, z to the south, where the door is. */
class House {
  readonly s: Homestead; readonly r: Rng; readonly t: Taste; readonly mid: number;
  private readonly world: Get;
  private now = new Map<number, number>();
  private rugs = new Map<number, number>();
  private things = new Map<number, (string | null)[]>();
  private bad = false;
  /** The least number of places to stand, so that nobody lives in a store room. */
  private readonly least: number;
  constructor(s: Homestead, world: Get, r: Rng, t: Taste) { this.s = s; this.world = world; this.r = r; this.t = t; this.mid = s.w >> 1; this.least = Math.max(11, Math.round((s.w - 2) * (s.d - 2) * 0.36)); }

  readonly get: Get = (x, y, z) => this.now.get(pos(x, y, z)) ?? this.world(x, y, z);
  at(x: number, h: number, z: number) { const { s } = this; return this.get(s.x + x, s.y + h, s.z + z); }
  private inside(x: number, z: number) { return x > 0 && z > 0 && x < this.s.w - 1 && z < this.s.d - 1; }

  private one(x: number, h: number, z: number, v: number) { if (!this.inside(x, z) || this.at(x, h, z)) this.bad = true; else this.now.set(pos(this.s.x + x, this.s.y + h, this.s.z + z), v); }
  put(key: PieceKey, x: number, z: number, h: number, look: Dress = {}) {
    if (this.bad) return;
    const { s, get } = this, p = pieceOf(key), v = B.voxel(ID[key]!, fresh(p, look)), o = otherHalf(v), [X, Y, Z] = [s.x + x, s.y + h, s.z + z], [dx, dz] = p.bits.facing === undefined ? [0, 0] : FACING[look.facing ?? 0]!;
    if (!stands(get, X, Y, Z, v, true) || (o && p.put === 'floor' && !p.tall && !stands(get, X + o.at[0], Y, Z + o.at[2], o.v, true))) { this.bad = true; return; }
    // nothing goes in front of a window except curtains, and what hangs there needs a proper wall
    if (key !== 'curtain' && p.bits.facing !== undefined && (this.at(x - dx, h, z - dz) & 255) === B.GLASS) { this.bad = true; return; }
    this.one(x, h, z, v);
    if (o) this.one(x + o.at[0], h + o.at[1], z + o.at[2], o.v);
  }
  show(x: number, z: number, h: number, i: number, key: string) {
    const v = this.at(x, h, z), places = PIECE[v & 255]?.show?.places, k = pos(this.s.x + x, this.s.y + h, this.s.z + z);
    if (!places || i >= places.length) { this.bad = true; return; }
    const l = [...(this.things.get(k) ?? places.map(() => null))]; l[i] = key; this.things.set(k, l);
  }
  /** Hangs something from the ceiling, on as long a chain as it takes. `low`: how high above the floor it ends. */
  hang(key: PieceKey, x: number, z: number, low: number, look: Dress) {
    let top = low;
    while (top < CEILING && !this.at(x, top, z)) top++;
    if (top === low || top === CEILING || !B.SOLID[this.at(x, top, z) & 255]) { this.bad = true; return; }
    for (let h = top - 1; h >= low; h--) this.put(key, x, z, h, look);
  }
  /** A rug, also under whatever stands there already. */
  carpet(x0: number, z0: number, x1: number, z1: number, look: Dress) {
    const v = B.voxel(ID.rug!, fresh(pieceOf('rug'), look));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const on = this.at(x, 0, z), k = pos(this.s.x + x, this.s.y, this.s.z + z);
      if (!this.inside(x, z) || (on && !covers(on)) || this.rugs.has(k)) { this.bad = true; return; }
      if (on) this.rugs.set(k, v); else this.one(x, 0, z, v);
    }
  }

  /** Does something, or nothing at all if any of it does not fit. */
  attempt(make: () => void): boolean {
    const { now, rugs, things, bad } = this;
    this.now = new Map(now); this.rugs = new Map(rugs); this.things = new Map(things); this.bad = false;
    make();
    const fits = !this.bad && this.livable();
    if (!fits) { this.now = now; this.rugs = rugs; this.things = things; }
    this.bad = bad;
    return fits;
  }
  /** Everywhere one gets to from the door, the nearest first. */
  walk(): [x: number, z: number][] {
    const { s, mid } = this, out: [number, number][] = [], seen = new Set<number>(), open = (x: number, z: number) => this.inside(x, z) && [0, 1].every((h) => !B.SOLID[this.at(x, h, z) & 255]), go = (x: number, z: number) => { const k = x * 32 + z; if (!seen.has(k) && open(x, z)) { seen.add(k); out.push([x, z]); } };
    go(mid, s.d - 2);
    for (let i = 0; i < out.length; i++) for (const [dx, dz] of STEPS) go(out[i]![0] + dx, out[i]![1] + dz);
    return out;
  }
  private livable(): boolean {
    const { s, mid } = this, way = this.walk(), on = new Set(way.map(([x, z]) => x * 32 + z)), can = (...l: [number, number][]) => l.some(([x, z]) => on.has(x * 32 + z));
    if (way.length < this.least || !can([mid, s.d >> 1]) || !can([s.w - 2, 2], [s.w - 3, 1]) || !can([s.w - 3, s.d - 4]) || !can([s.w - 3, s.d - 3]) || !can([2, 2], [1, 3]) || !can([2, 1], [2, 2])) return false;
    for (const [k, v] of this.now) if (PIECE[v & 255]?.seat && unY(k) === s.y) { const x = unX(k) - s.x, z = unZ(k) - s.z; if (!way.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 6)) return false; }
    return true;
  }

  /** Paper, paint, tiles and floors: on everything one sees from inside. */
  private lays(d: Walls): Plan['lays'] {
    const { s, mid, world } = this, out: Plan['lays'] = [], done = new Set<string>(), seen = new Set<number>(), go: Cell[] = [[mid, 0, s.d >> 1]];
    const lay = (x: number, h: number, z: number, side: number, key: string | undefined) => { const c = key ? coverOf(key) : 0, at = [s.x + x, s.y + h, s.z + z] as const, k = `${x},${h},${z},${side}`; if (c && !done.has(k) && coverable(world(...at))) { done.add(k); out.push([...at, side, c]); } };
    while (go.length) {
      const [x, h, z] = go.pop()!, k = (x * 32 + z) * 32 + h;
      if (seen.has(k) || !this.inside(x, z) || h < 0 || h > CEILING || B.OPAQUE[world(s.x + x, s.y + h, s.z + z) & 255]) continue;
      seen.add(k);
      const wall = d.low && h < d.low[0] ? d.low[1] : d.walls, north = d.splash && h === 1 && x > 2 ? d.splash : d.north ?? wall;
      if (h === 0) lay(x, -1, z, 2, d.floor);
      if (x === 1) lay(0, h, z, 0, wall);
      if (x === s.w - 2) lay(s.w - 1, h, z, 1, wall);
      if (z === 1) lay(x, h, 0, 4, north);
      if (z === s.d - 2) lay(x, h, s.d - 1, 5, wall);
      for (const [dx, dz] of STEPS) go.push([x + dx, h, z + dz]);
      go.push([x, h + 1, z], [x, h - 1, z]);
    }
    return out;
  }
  plan(d: Walls): Plan {
    const { s, mid } = this, sets: Plan['sets'] = [...this.now].map(([k, v]) => [unX(k), unY(k), unZ(k), v]), lays = this.lays(d), way = this.walk();
    for (const [k, v] of this.rugs) lays.push([unX(k), unY(k), unZ(k), UNDER, v]);
    return { sets, lays, shows: [...this.things].map(([k, l]) => [unX(k), unY(k), unZ(k), l]), free: way.sort((a, b) => Math.hypot(a[0] - mid, a[1] - (s.d >> 1)) - Math.hypot(b[0] - mid, b[1] - (s.d >> 1))).map(([x, z]): Cell => [s.x + x, s.y, s.z + z]) };
  }
}
/** What is on the walls and on the floor. */
interface Walls { walls?: string; /** Another one up to some height. */ low?: [rows: number, key: string]; /** The wall opposite the door. */ north?: string; /** Behind the worktop. */ splash?: string; floor: string }

// ------------------------------------------------------------------ along the walls

/** A stretch of wall: what stands there counts from its left end along it, and away from it into the room. */
interface Wall { len: number; facing: number; /** Which way it goes on. */ along: number; at(i: number, out: number): [x: number, z: number] }
const wallsOf = ({ w, d }: Homestead): Record<'west' | 'east' | 'north' | 'left' | 'right', Wall> => {
  const mid = w >> 1;
  return {
    west: { len: d - 4, facing: 1, along: 0, at: (i, out) => [1 + out, 3 + i] }, east: { len: d - 7, facing: 3, along: 0, at: (i, out) => [w - 2 - out, 3 + i] }, north: { len: w - 4, facing: 0, along: 1, at: (i, out) => [2 + i, 1 + out] },
    left: { len: mid - 1, facing: 2, along: 1, at: (i, out) => [1 + i, d - 2 - out] }, right: { len: w - 2 - mid, facing: 2, along: 1, at: (i, out) => [mid + 1 + i, d - 2 - out] },
  };
};

/** One place at a wall, from which a group of pieces is put together. */
class Spot {
  readonly h: House; private readonly w: Wall; private readonly i: number;
  /** Cells left along the wall. */
  readonly room: number;
  /** The place so many cells further on. */
  next(n: number) { return new Spot(this.h, this.w, this.i + n); }
  /** Is there something already? */
  over(i: number, out: number, h: number) { const [x, z] = this.w.at(this.i + i, out); return this.h.at(x, h, z) !== 0; }
  constructor(h: House, w: Wall, i: number) { this.h = h; this.w = w; this.i = i; this.room = w.len - i; }
  get r() { return this.h.r; }
  get t() { return this.h.t; }
  /** `turn`: quarter turns away from looking into the room; 'on' and 'back' look along the wall. */
  put(key: PieceKey, i: number, out: number, h: number, look: Dress = {}, turn: 0 | 2 | 'on' | 'back' = 0) { const { w } = this; this.h.put(key, ...w.at(this.i + i, out), h, { facing: turn === 'on' ? w.along : turn === 'back' ? (w.along + 2) & 3 : (w.facing + turn) & 3, ...look }); }
  row(key: PieceKey, n: number, out: number, h: number, look: Dress = {}, turn: 0 | 2 = 0) { for (let i = 0; i < n; i++) this.put(key, i, out, h, look, turn); }
  show(i: number, out: number, h: number, at: number, key: string) { this.h.show(...this.w.at(this.i + i, out), h, at, key); }
  hang(key: PieceKey, i: number, out: number, low: number, look: Dress) { this.h.hang(key, ...this.w.at(this.i + i, out), low, look); }
  carpet(i0: number, out0: number, i1: number, out1: number, look: Dress) { const [a, b] = this.w.at(this.i + i0, out0), [c, d] = this.w.at(this.i + i1, out1); this.h.carpet(Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d), look); }
  /** One large picture, made of the same one several times. */
  mural(i: number, n: number, h: number, rows: number) { const more = this.r.int(0, PICTURES.length - 1); return this.also(() => { for (let k = 0; k < rows; k++) for (let j = 0; j < n; j++) this.put('picture', i + j, 0, h + k, { more }); }); }
  /** Something that is nice to have, but may as well be missing. */
  also(make: () => void) { return this.h.attempt(make); }
  /** A small thing on top of something. */
  top(i: number, out: number, h: number, what: readonly Small[] = SMALL) { const w = this.r.pick(what); this.also(() => w(this, i, out, h)); }
}
type Small = (p: Spot, i: number, out: number, h: number) => void;
const plant: Small = (p, i, o, h) => p.put('houseplant', i, o, h, { style: p.r.int(3, 7), colour: p.r.pick([p.t.main, p.t.accent, CHALK]) });
const vase: Small = (p, i, o, h) => p.put('vase', i, o, h, { colour: p.r.pick([p.t.main, p.t.accent, CHALK]), more: p.r.int(1, 6) });
const candles: Small = (p, i, o, h) => p.put('candles', i, o, h, { on: true, more: p.r.int(1, 3) });
const books: Small = (p, i, o, h) => p.put('book_stack', i, o, h, { more: p.r.int(1, 3) });
const globe: Small = (p, i, o, h) => p.put('globe', i, o, h, { finish: p.t.wood });
const fruit: Small = (p, i, o, h) => p.put('fruit_bowl', i, o, h, { style: p.r.int(0, 2), colour: p.t.accent });
const tea: Small = (p, i, o, h) => p.put('tea_set', i, o, h, { colour: p.t.accent });
const lamp: Small = (p, i, o, h) => p.put('table_lamp', i, o, h, { on: true, style: p.r.int(0, 3), colour: p.r.pick([p.t.accent, OCHRE, CHALK]) });
const meal: Small = (p, i, o, h) => { p.put('plate', i, o, h, { colour: p.t.accent }); p.show(i, o, h, 0, p.r.pick(['bread', 'berry_tart', 'cake', 'apple', 'roast_trout'])); };
const record: Small = (p, i, o, h) => p.put('gramophone', i, o, h, { finish: p.t.wood, more: p.r.int(0, 3) });
const SMALL = [plant, vase, candles, books, globe, fruit] as const, TABLEWARE = [meal, vase, fruit, candles, tea] as const, COSY = [candles, vase, plant, books] as const;

/** Puts a group of pieces there and says how many cells of the wall it takes, 0 = it does not fit. */
type Group = (p: Spot) => number;
const all = (p: Spot, n: number, make: () => void) => (p.room >= n && p.also(make) ? n : 0);
/** The first of several numbers with which it works. */
const most = (p: Spot, sizes: readonly number[], make: (n: number) => void) => sizes.find((n) => all(p, n, () => make(n))) ?? 0;

const library: Group = (p) => { for (const rows of [4, 3, 2]) { const n = most(p, [3, 2], (k) => { for (let h = 0; h < rows; h++) for (let i = 0; i < k; i++) p.put('bookcase', i, 0, h, { finish: p.t.wood, more: p.r.int(3, 7) }); }); if (n) return n; } return 0; };
const shelves: Group = (p) => { const n = most(p, [2, 1], (k) => p.row('bookcase', k, 0, 0, { finish: p.t.wood, more: p.r.int(4, 7) })); for (let i = 0; i < n; i++) p.top(i, 0, 1); if (n && p.r.chance(0.6)) p.mural(0, n, 2, 1); return n; };
const desk: Group = (p) => { const n = all(p, 2, () => { p.row('desk', 2, 0, 0, { finish: p.t.wood, colour: p.t.main }); p.put('chair', 0, 1, 0, { finish: p.t.wood, colour: p.t.accent }, 2); }); if (n) { p.top(0, 0, 1, [lamp]); p.top(1, 0, 1, [globe, books, candles, vase]); p.mural(0, 2, 2, 1); } return n; };
const sofa: Group = (p) => {
  const n = most(p, [3, 2], (k) => p.row('sofa', k, 0, 0, { finish: p.t.wood, colour: p.t.main })), m = n > 2 ? 1 : 0, style = p.r.int(0, 3);
  if (!n) return 0;
  const low = () => p.put('coffee_table', m, 2, 0, { finish: p.t.wood, style });
  if (p.also(() => { low(); p.carpet(0, 1, n - 1, 3, { colour: p.t.accent, style: p.r.int(0, 3) }); }) || p.also(low)) p.top(m, 2, 1, [fruit, tea, candles, books]);
  if (!p.mural(0, 2, 2, 2)) p.mural(0, 2, 2, 1);
  return n + bedside(p.next(n));
};
const bedside: Group = (p) => { const n = all(p, 1, () => p.put('nightstand', 0, 0, 0, { finish: p.t.wood })); if (n) p.top(0, 0, 1, [lamp]); return n; };
const reading: Group = (p) => { const colour = p.r.pick([p.t.main, p.t.accent]), n = all(p, 1, () => (p.r.chance(0.6) ? p.put('armchair', 0, 0, 0, { finish: p.t.wood, colour }) : p.put('rocking_chair', 0, 0, 0, { finish: p.t.wood, colour }))); return n && n + (p.r.chance(0.6) ? standing : bedside)(p.next(1)); };
const standing: Group = (p) => all(p, 1, () => p.put('floor_lamp', 0, 0, 0, { on: true, style: p.r.int(0, 3), colour: p.r.pick([OCHRE, CHALK, p.t.accent]) }));
/** A long table with chairs on both sides, away from the wall, or else against it. */
const dining: Group = (p) => {
  const cloth = p.r.chance(0.6) ? p.t.accent + 1 : 0, set = (n: number, out: number) => { for (let i = 0; i < n; i++) p.top(i, out, 1, n > 2 && i === 1 ? [vase, candles, fruit] : TABLEWARE); p.also(() => p.hang('pendant', (n - 1) >> 1, out, 3, { on: true, style: p.r.int(0, 3), colour: p.t.accent })); return n; };
  const n = most(p, [3, 2], (k) => { p.row('table', k, 1, 0, { finish: p.t.wood, more: cloth }); p.row('spindle_chair', k, 0, 0, { finish: p.t.second }); p.row('spindle_chair', k, 2, 0, { finish: p.t.second }, 2); });
  if (n) { if (!p.mural(0, 2, 2, 2)) p.mural(0, 2, 2, 1); return set(n, 1); }
  const k = most(p, [3, 2], (q) => { p.row('table', q, 0, 0, { finish: p.t.wood, more: cloth }); p.row('spindle_chair', q, 1, 0, { finish: p.t.second }, 2); });
  return k && set(k, 0);
};
const round: Group = (p) => {
  const look = { finish: p.t.wood, colour: p.t.main }, n = all(p, 3, () => { p.put('round_table', 1, 1, 0, { finish: p.t.wood, more: p.t.accent + 1 }); p.put('chair', 1, 0, 0, look); p.put('chair', 1, 2, 0, look, 2); p.put('chair', 0, 1, 0, look, 'on'); p.put('chair', 2, 1, 0, look, 'back'); });
  if (!n) return breakfast(p);
  p.top(1, 1, 1, TABLEWARE); p.also(() => p.carpet(0, 0, 2, 2, { colour: p.t.accent, style: p.r.int(0, 3) })); p.also(() => p.hang('pendant', 1, 1, 3, { on: true, style: p.r.int(0, 3), colour: p.t.accent }));
  if (!p.mural(0, 2, 2, 2)) p.mural(1, 2, 2, 1);
  return n;
};
/** Room for two. */
const breakfast: Group = (p) => { const n = all(p, 2, () => { p.put('round_table', 0, 0, 0, { finish: p.t.wood, more: p.r.chance(0.5) ? p.t.accent + 1 : 0 }); p.put('spindle_chair', 0, 1, 0, { finish: p.t.second }, 2); p.put('spindle_chair', 1, 0, 0, { finish: p.t.second }, 'back'); }); if (n) p.top(0, 0, 1, TABLEWARE); return n; };
const hearth: Group = (p) => { const n = all(p, 2, () => p.row('fireplace', 2, 0, 0, { on: true, style: p.r.int(0, 7) })); if (!n) return 0; p.top(0, 0, 1, COSY); p.top(1, 0, 1, [candles, vase, meal]); if (!p.mural(0, 2, 2, 2)) p.mural(0, 2, 2, 1); return n + (p.r.chance(0.5) ? basket(p.next(2)) : 0); };
const basket: Group = (p) => all(p, 1, () => p.put('pet_basket', 0, 0, 0, { colour: p.t.accent }));
const FINDS = ['copper_ingot', 'flint', 'bone', 'egg', 'honeycomb', 'feather', 'fired_brick', 'reed', 'arrow', 'seeds'] as const, LARDER = ['honey', 'pot', 'mushroom', 'berries', 'egg', 'bread', 'apple'] as const;
const showcases: Group = (p) => { const n = most(p, [2, 1], (k) => { for (let h = 0; h < 2; h++) p.row('showcase', k, 0, h, { finish: p.t.wood }); }); for (let i = 0; i < n; i++) for (let h = 0; h < 2; h++) for (let q = 0; q < 4; q++) if (p.r.chance(0.6)) p.also(() => p.show(i, 0, h, q, p.r.pick(FINDS))); return n; };
const tank: Group = (p) => most(p, [2, 1], (k) => { const style = p.r.int(0, 3); p.row(p.r.chance(0.5) ? 'drawers' : 'cabinet', k, 0, 0, { finish: p.t.wood, style }); p.row('aquarium', k, 0, 1, { finish: p.t.wood }); });
const music: Group = (p) => { const finish = p.r.pick([EBONY, p.t.wood]), n = all(p, 2, () => { p.row('piano', 2, 0, 0, { finish }); p.put('stool', 1, 1, 0, { finish, colour: p.t.accent }); }); if (n) { p.top(0, 0, 1, [candles]); p.top(1, 0, 1, [vase, books, plant]); if (!p.mural(0, 2, 2, 2)) p.mural(0, 2, 2, 1); } return n; };
const gramophone: Group = (p) => { const n = all(p, 1, () => { p.put('cabinet', 0, 0, 0, { finish: p.t.wood, style: p.r.int(0, 3) }); record(p, 0, 0, 1); }); if (n) p.also(() => p.put('wall_lamp', 0, 0, 2, { on: true, style: p.r.int(0, 3), colour: p.t.accent })); return n; };
const wardrobes: Group = (p) => { const n = most(p, [2, 1], (k) => { for (let i = 0; i < k; i++) p.put('wardrobe', i, 0, 0, { finish: p.t.wood, style: i ^ 1 }); }); return n + (p.r.chance(0.6) ? chest(p.next(n)) : 0); };
const chest: Group = (p) => { const n = all(p, 1, () => p.put('drawers', 0, 0, 0, { finish: p.t.wood, style: p.r.int(0, 3) })); if (n) { p.top(0, 0, 1); p.top(0, 0, 2, [picture]); } return n; };
const cabinet: Group = (p) => { const style = p.r.int(0, 3), n = most(p, [2, 1], (k) => p.row('cabinet', k, 0, 0, { finish: p.t.wood, style })); for (let i = 0; i < n; i++) p.top(i, 0, 1); if (n) p.top(0, 0, 2, [picture, frame, clock]); return n; };
const picture: Small = (p, i, o, h) => p.put('picture', i, o, h, { more: p.r.int(0, PICTURES.length - 1) });
const frame: Small = (p, i, o, h) => { p.put('display_frame', i, o, h, { finish: p.t.wood, colour: p.t.accent }); p.show(i, o, h, 0, p.r.pick(FINDS)); };
const clock: Small = (p, i, o, h) => p.put('wall_clock', i, o, h, { finish: p.t.wood });
const kitchen: Group = (p) => {
  const style = p.r.int(0, 3), finish = p.t.second, top = { finish, style }, n = most(p, [4, 3], (k) => { p.put('counter', 0, 0, 0, top); p.put('sink', 1, 0, 0, top); p.put('stove', 2, 0, 0, { on: false, colour: p.t.main }); if (k > 3) p.put('counter', 3, 0, 0, top); });
  if (!n) return 0;
  p.top(0, 0, 1, [tea, fruit, plant]); if (n > 3) p.top(3, 0, 1, [plant, books, meal]);
  for (let i = 0; i < n; i++) p.also(() => p.put('wall_cupboard', i, 0, 2, { finish, style: i & 1 }));
  return n;
};
const larder: Group = (p) => { const n = all(p, 1, () => p.put('icebox', 0, 0, 0, { colour: p.t.main })); return n && n + counter(p.next(1)); };
const counter: Group = (p) => {
  const n = most(p, [2, 1], (k) => p.row('counter', k, 0, 0, { finish: p.t.second, style: p.r.int(0, 3) }));
  for (let i = 0; i < n; i++) { p.top(i, 0, 1, TABLEWARE); if (p.also(() => p.put('wall_shelf', i, 0, 2, { finish: p.t.wood }))) for (let q = 0; q < 3; q++) if (p.r.chance(0.7)) p.also(() => p.show(i, 0, 2, q, p.r.pick(LARDER))); }
  if (n > 1 && p.r.chance(0.6)) p.also(() => { const style = p.r.int(0, 2); for (let i = 0; i < n; i++) p.put('bar_stool', i, 1, 0, { style, colour: p.t.main }); });
  return n;
};
const bath: Group = (p) => {
  const n = all(p, 3, () => { p.put('tub', 1, 0, 0, { on: true, colour: CHALK }, 'on'); p.put('washbasin', 2, 0, 0, { colour: CHALK }); });
  if (!n) return 0;
  p.also(() => p.put('towel_rail', 2, 0, 2, { style: p.r.int(0, 2), colour: p.t.accent })); p.also(() => { for (let o = 0; o < 2; o++) p.put('screen', 3, o, 0, { finish: p.t.wood, style: 0 }, 'on'); });
  const q = p.next(4); return n + 1 + all(q, 1, () => q.put('toilet', 0, 0, 0, { finish: p.t.wood, colour: CHALK }));
};
const cushions: Group = (p) => {
  const look = (colour: number) => ({ style: 2, colour }), n = all(p, 3, () => { p.put('coffee_table', 1, 1, 0, { finish: p.t.wood, style: 3 }); p.put('pouf', 1, 0, 0, look(p.t.main)); p.put('pouf', 1, 2, 0, look(p.t.main)); p.put('pouf', 0, 1, 0, look(p.t.accent)); p.put('pouf', 2, 1, 0, look(p.t.accent)); });
  if (!n) return 0;
  p.top(1, 1, 1, [tea]); p.also(() => candles(p, 0, 0, 0)); p.also(() => p.carpet(0, 0, 2, 2, { colour: p.t.accent, style: 1 })); p.also(() => p.hang('paper_lantern', 1, 1, 3, { on: true, style: 0, colour: p.t.main })); if (!p.mural(0, 2, 2, 2)) p.mural(0, 2, 2, 1);
  return n;
};
/** One more bed, a wide one where there is room. */
const bed: Group = (p) => { const n = most(p, [2, 1], (k) => p.row('bed_foot', k, 1, 0, { finish: p.t.wood, colour: p.t.main })); return n && n + bedside(p.next(n)); };
const nook: Group = (p) => all(p, 1, () => { for (let o = 0; o < 2; o++) p.put('screen', 0, o, 0, { finish: p.t.wood, style: 0 }, 'on'); });
const bench: Group = (p) => { const n = most(p, [2, 1], (k) => p.row('bench', k, 0, 0, { finish: p.t.wood })); if (n > 1) p.mural(0, 2, 2, 1); return n; };
const potted: Group = (p) => all(p, 1, () => p.put('houseplant', 0, 0, 0, { style: p.r.int(0, 3), colour: p.r.pick([p.t.accent, CHALK, RUSSET]) }));
const tallClock: Group = (p) => all(p, 1, () => p.put('grandfather_clock', 0, 0, 0, { finish: p.t.wood }));
const pedestal: Group = (p) => { const n = all(p, 1, () => p.put('column', 0, 0, 0, { style: p.r.int(0, 7) })); if (n) p.top(0, 0, 1, [vase, globe, plant]); return n; };
/** Two columns up to the ceiling with a seat between them. */
const columns: Group = (p) => all(p, 3, () => { const style = p.r.int(0, 3); for (const i of [0, 2]) { let h = 0; do p.put('column', i, 0, h++, { style }); while (h < CEILING && !p.over(i, 0, h)); } p.put('armchair', 1, 0, 0, { finish: p.t.wood, colour: p.t.main }); });
const seat: Group = (p) => all(p, 1, () => (p.r.chance(0.5) ? p.put('pouf', 0, 0, 0, { style: p.r.int(0, 3), colour: p.t.main }) : p.put('stool', 0, 0, 0, { finish: p.t.wood, colour: p.t.main })));
const joiner: Group = (p) => { const n = all(p, 1, () => p.put('joiners_bench', 0, 0, 0)); if (n) p.also(() => { p.put('wall_shelf', 0, 0, 2, { finish: p.t.wood }); p.show(0, 0, 2, 0, 'pot'); p.show(0, 0, 2, 2, 'twine'); }); return n; };

// ------------------------------------------------------------------ whole houses

type Lights = 'pendant' | 'chandelier' | 'paper_lantern';
interface Theme { tastes: readonly Taste[]; papers: readonly (readonly [kind: string, by: 'main' | 'accent' | 'none'])[]; floors: readonly string[]; low?: 'panelling' | 'tiles'; splash?: true; lights: Lights; fairy?: true; west: readonly Group[]; east: readonly Group[]; north: readonly Group[] }
const taste = (wood: number, second: number, main: number, accent: number): Taste => ({ wood, second, main, accent }), wooden = ['parquet_oak', 'parquet_birch', 'parquet_pine', 'parquet_blossom', 'parquet_walnut'] as const;
/** What sort of people live there, seen from what matters to them. */
const THEMES: readonly Theme[] = [
  { tastes: [taste(WALNUT, WALNUT, MOSS, RUSSET), taste(OAK, WALNUT, INDIGO, OCHRE), taste(CHERRY, CHERRY, RUSSET, TEAL)], papers: [['wallpaper_damask', 'main'], ['wallpaper_leafy', 'main']], floors: ['parquet_walnut', 'parquet_oak'], lights: 'chandelier', west: [library, desk, tallClock], east: [reading, shelves], north: [cabinet, pedestal] }, // books
  { tastes: [taste(WHITE, WHITE, OCHRE, TEAL), taste(BIRCH, BIRCH, ROSE, MOSS), taste(PINE, WHITE, INDIGO, CHALK)], papers: [['paint_white', 'none'], ['wallpaper_leafy', 'accent'], ['wallpaper_striped', 'main']], floors: ['parquet_birch', 'parquet_pine'], lights: 'pendant', west: [bed, wardrobes, chest], east: [hearth, reading], north: [cabinet, bench] }, // sleep
  { tastes: [taste(WALNUT, EBONY, RUSSET, INDIGO), taste(EBONY, EBONY, TEAL, OCHRE)], papers: [['wallpaper_damask', 'accent'], ['wallpaper_fans', 'main']], floors: ['parquet_blossom', 'marble_white', 'parquet_walnut'], lights: 'chandelier', west: [gramophone, sofa, shelves], east: [columns, reading], north: [music, pedestal] }, // music
  { tastes: [taste(OAK, OAK, MOSS, OCHRE), taste(PINE, WHITE, TEAL, RUSSET), taste(BIRCH, SAGE, ROSE, INDIGO)], papers: [['paint_white', 'none'], ['paint', 'accent'], ['wallpaper_leafy', 'main']], floors: wooden, lights: 'pendant', west: [sofa, chest, shelves], east: [breakfast, tank], north: [hearth, cabinet] }, // company
  { tastes: [taste(OAK, SAGE, TEAL, RUSSET), taste(PINE, WHITE, RUSSET, OCHRE), taste(BIRCH, BIRCH, MOSS, ROSE)], papers: [['paint_white', 'none'], ['paint', 'accent']], floors: ['tiles_checkered_charcoal', 'tiles_checkered_teal', 'tiles_plain_russet'], splash: true, lights: 'pendant', west: [dining, bench], east: [larder, counter], north: [kitchen, counter] }, // cooking
  { tastes: [taste(WALNUT, WHITE, TEAL, OCHRE), taste(WHITE, WHITE, INDIGO, ROSE), taste(SAGE, WHITE, MOSS, CHALK), taste(PINE, WHITE, RUSSET, OCHRE)], papers: [['paint_white', 'none']], low: 'tiles', floors: ['marble_white', 'marble_green', 'tiles_checkered_white'], lights: 'paper_lantern', west: [bath, seat], east: [tank, cabinet], north: [chest, potted] }, // bathing
  { tastes: [taste(PINE, WHITE, MOSS, OCHRE), taste(OAK, OAK, RUSSET, TEAL)], papers: [['wallpaper_striped', 'accent'], ['wallpaper_fans', 'accent']], floors: ['parquet_pine', 'parquet_oak'], splash: true, fairy: true, lights: 'pendant', west: [round, chest, basket], east: [larder, joiner], north: [kitchen, cabinet] }, // children
  { tastes: [taste(OAK, OAK, RUSSET, OCHRE), taste(PINE, PINE, MOSS, RUSSET)], papers: [['paint_white', 'none']], low: 'panelling', floors: ['parquet_oak', 'parquet_pine'], lights: 'chandelier', west: [hearth, breakfast, chest], east: [reading, seat], north: [bench, shelves] }, // the fire
  { tastes: [taste(WALNUT, WALNUT, TEAL, OCHRE), taste(EBONY, WALNUT, INDIGO, RUSSET)], papers: [['wallpaper_fans', 'main'], ['wallpaper_damask', 'main']], floors: ['parquet_walnut', 'marble_black', 'marble_rosy'], lights: 'pendant', west: [showcases, tank, pedestal], east: [reading, showcases], north: [pedestal, desk] }, // things
  { tastes: [taste(EBONY, EBONY, ROSE, INDIGO), taste(WALNUT, WALNUT, TEAL, ROSE)], papers: [['wallpaper_fans', 'main'], ['wallpaper_leafy', 'accent']], floors: ['parquet_birch', 'parquet_blossom'], lights: 'paper_lantern', west: [nook, cushions, potted], east: [gramophone, cabinet], north: [cabinet, pedestal] }, // tea
  { tastes: [taste(PINE, OAK, OCHRE, MOSS), taste(BIRCH, PINE, TEAL, RUSSET)], papers: [['paint_white', 'none'], ['panelling', 'none']], low: 'panelling', floors: ['parquet_pine', 'tiles_plain_charcoal'], lights: 'pendant', west: [joiner, cabinet, breakfast], east: [shelves, seat], north: [hearth, bench] }, // making things
];
const SOUTH: readonly Group[] = [shelves, bench, potted, tallClock, cabinet, pedestal, seat, basket, gramophone, standing, chest], WOODS = ['oak', 'birch', 'pine', 'blossom', 'walnut', 'white', 'sage', 'ebony'];

/** Stands one group after the other along a wall. Where one does not fit, it may a little further on. */
function fill(h: House, w: Wall, groups: readonly Group[]) {
  let i = 0;
  for (const g of groups) for (let j = i; j < w.len; j++) { const n = g(new Spot(h, w, j)); if (n) { i = j + n; break; } }
}
const shuffled = <T>(r: Rng, list: readonly T[]): T[] => { const l = [...list]; for (let i = l.length - 1; i > 0; i--) { const j = r.int(0, i); [l[i], l[j]] = [l[j]!, l[i]!]; } return l; };

/** Furnishes a house. `get`: the blocks as they are there now. */
export function furnish(s: Homestead, get: Get): Plan {
  const r = new Rng(hash3(s.x, 2917, s.z, s.seed)), theme = r.pick(THEMES), t = r.pick(theme.tastes), h = new House(s, get, r, t), w = wallsOf(s), { mid } = h;
  fill(h, w.north, theme.north); fill(h, w.west, theme.west); fill(h, w.east, theme.east);
  const [a, b] = [shuffled(r, SOUTH), shuffled(r, SOUTH)];
  fill(h, w.left, a.slice(0, 2)); fill(h, w.right, b.filter((g) => g !== a[0] && g !== a[1]).slice(0, 2));
  // curtains at every window that has room for them, all of a kind
  const hung = { colour: r.pick([t.main, t.accent, CHALK]), style: r.int(0, 1), on: true };
  for (const [x, z, facing] of [...[2, 6, 10].flatMap((z) => [[1, z, 1], [s.w - 2, z, 3]]), [2, 1, 0], [s.w - 3, 1, 0], [1, s.d - 2, 2], [s.w - 2, s.d - 2, 2]] as [number, number, number][]) {
    const [dx, dz] = FACING[facing]!, at = (k: number) => h.put('curtain', x, z, k, { ...hung, facing });
    if (z < s.d - 1 && (h.at(x - dx, 2, z - dz) & 255) === B.GLASS && !(h.at(x, 2, z) & 255) && h.attempt(() => at(2))) h.attempt(() => at(1));
  }
  // light, a rug if there is none yet, and something on the walls that are still bare
  const colour = r.pick([t.main, t.accent, CHALK]), style = r.int(0, 3), light = (x: number, z: number, low: number) => h.attempt(() => h.hang(theme.lights, x, z, low, theme.lights === 'paper_lantern' ? { on: true, style: style & 1, colour } : theme.lights === 'chandelier' ? { on: true, style } : { on: true, style, colour }));
  for (const [x, z] of theme.lights === 'chandelier' ? [[mid, s.d >> 1]] : [[mid, 3], [mid, s.d - 4]]) light(x!, z!, 4);
  const look = { colour: r.pick([t.main, t.accent]), style: r.int(0, 3), facing: r.int(0, 1) };
  for (const [x0, z0, x1, z1] of [[2, 3, s.w - 3, s.d - 5], [2, 3, s.w - 3, s.d - 6], [3, 3, s.w - 3, s.d - 5], [2, 3, s.w - 4, s.d - 5], [3, 3, s.w - 3, 4], [2, 3, 3, 4]] as const) if (x1 > x0 && z1 > z0 && z1 - z0 < 4 && h.attempt(() => h.carpet(x0, z0, x1, z1, look))) break;
  const walls = Object.values(w);
  if (theme.fairy) for (let i = 0, stars = r.int(0, 3); i < w.west.len; i++) h.attempt(() => new Spot(h, w.west, i).put('fairy_lights', 0, 0, 3, { on: true, style: stars }));
  for (const wall of walls) for (let i = r.int(0, 1); i < wall.len; i += 2) if (r.chance(0.5)) new Spot(h, wall, i).top(0, 0, 2, [picture, picture, frame, clock]);
  const [kind, by] = r.pick(theme.papers), dyed = DYE[by === 'none' ? 0 : t[by]]!, wood = WOODS[t.wood]!, walls1 = kind === 'panelling' ? `panelling_${wood}` : by === 'none' ? kind : `${kind}_${dyed}`;
  return h.plan({ walls: walls1, floor: r.pick(theme.floors), ...(theme.low ? { low: theme.low === 'tiles' ? [2, `tiles_plain_${DYE[t.main]}`] : [1, `panelling_${wood}`] } : {}), ...(theme.splash ? { splash: `tiles_plain_${DYE[t.main]}` } : {}) });
}

/** What wind and rain have done to the hut of people who cannot afford to mend it: boards for panes, patches in the thatch, moss on the footing, no lamp at the door, and little in the garden. Inside there is nothing but what everybody has. */
export function neglect(s: Homestead, get: Get): Plan {
  const r = new Rng(hash3(s.x, 6133, s.z, s.seed)), sets: Plan['sets'] = [], thatch = B.STAIRS[6]!, boards = B.STAIRS[1]!, free: Cell[] = [];
  let panes = 0;
  for (let x = -1; x <= s.w + 5; x++) for (let z = -1; z <= s.d; z++) for (let h = 0; h < s.tall + s.w; h++) {
    const at = [s.x + x, s.y + h, s.z + z] as const, v = get(...at), id = v & 255, to = (n: number) => sets.push([...at, n]);
    if (x >= 0 && x < s.w && z >= 0 && z < s.d) {
      if (id === B.GLASS && h === 2 && (panes++ % 3 === 0 || r.chance(0.2))) to(B.PINE_PLANKS);
      else if (id === B.RUBBLE && h === 0 && r.chance(0.55)) to(B.MOSSY_RUBBLE);
      if (!h && x > 0 && z > 0 && x < s.w - 1 && z < s.d - 1 && !v) free.push(at);
    }
    if (id === thatch && r.chance(0.13)) to(B.voxel(boards, v >> 8));
    if (id === B.LANTERN) to(B.AIR);
    if (id === B.WHEAT && x > s.w) to(r.chance(0.6) ? B.AIR : (v & ~0x700) | (r.int(0, 3) << 8));
    if (id === B.FENCE && x > s.w && r.chance(0.25)) to(B.AIR);
  }
  return { sets, lays: [], shows: [], free: free.sort((a, b) => Math.abs(a[0] - s.x - (s.w >> 1)) - Math.abs(b[0] - s.x - (s.w >> 1))) };
}
