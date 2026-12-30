import { Rng, hash3, rand3, smoothstep } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { ID, fresh, pieceOf, type Look as Shape, type PieceKey } from '../furniture.ts';
import { Biome, TreeKind, type TreeKindId } from './biomes.ts';
import { FIELDS, forlorn } from './hamlets.ts';
import type { Hand, Hoard, Mark, Ruin } from './ruins.ts';
import { growTree, treeShape } from './trees.ts';
import type { Part } from '../skyline.ts';
import { HALF, LOOSE, entry, extent, middle, onPlot, spot, type HouseKind, type Plot, type Way } from './townplan.ts';
import type { Style, Village } from './villages.ts';

const id = (key: string): number => B.BY_KEY.get(key)!.id;

// ------------------------------------------------------------------ what people build with

interface Wood { log: number; plank: number; stairs: number; slab: number; fence: number; gate: number; door: number; hatch: number; /** What furniture of it is called. */ finish: number }
const timber = (k: string, finish: number): Wood => ({ log: id(`${k}_log`), plank: id(`${k}_planks`), stairs: id(`${k}_stairs`), slab: id(`${k}_slab`), fence: id(`${k}_fence`), gate: id(`${k}_gate`), door: id(`${k}_door`), hatch: id(`${k}_trapdoor`), finish });
const OAK: Wood = { log: B.OAK_LOG, plank: B.OAK_PLANKS, stairs: id('oak_stairs'), slab: id('oak_slab'), fence: B.FENCE, gate: B.GATE, door: B.DOOR, hatch: B.TRAPDOOR, finish: 0 }, BIRCH = timber('birch', 1), PINE = timber('pine', 2), BLOSSOM = timber('blossom', 3);
interface Cover { stairs: number; slab: number; full: number }
const cover = (k: string, full: number): Cover => ({ stairs: id(`${k}_stairs`), slab: id(`${k}_slab`), full });
const TILES = cover('roof_tile', B.ROOF_TILE), SHINGLES = cover('roof_slate', B.ROOF_SLATE), STRAW = cover('thatch', B.THATCH), BOARDS = cover('pine', B.PINE_PLANKS), ROCK = cover('sandstone', B.SANDSTONE);

/** How they build in a kind of land. Of what is listed twice every house picks one. */
export interface Land {
  style: Style; frame: Wood; trim: Wood; walls: readonly number[]; low: readonly number[]; covers: readonly Cover[]; floor: number; flat?: boolean;
  /** Streets, what lies in them here and there, and steps in them. */ pave: number; grit: number; step: number; /** The ground around them. */ soil: number;
  cloth: readonly number[]; tree: TreeKindId; /** How fire places look, see pieces/decor.ts. */ hearth: number; hoard: Hoard;
}
const HILL: Land = { style: 'plains', frame: PINE, trim: OAK, walls: [B.PLASTER, B.PLASTER, B.BRICK], low: [B.RUBBLE], covers: [TILES, STRAW, TILES], floor: B.OAK_PLANKS, pave: B.PATH, grit: B.GRAVEL, step: id('rubble_stairs'), soil: B.TURF, cloth: [2, 1, 6], tree: TreeKind.Oak, hearth: 0, hoard: 'home_plains' };
const WOODS: Land = { ...HILL, style: 'taiga', trim: PINE, walls: [B.PINE_PLANKS, B.OAK_PLANKS, B.PINE_PLANKS], low: [B.RUBBLE, B.MOSSY_RUBBLE], covers: [SHINGLES, BOARDS], floor: B.PINE_PLANKS, step: id('mossy_rubble_stairs'), cloth: [5, 2, 4], tree: TreeKind.Pine, hearth: 4, hoard: 'home_taiga' };
const WINTER: Land = { ...WOODS, style: 'snowy', walls: [B.PINE_PLANKS, B.PLASTER, B.ASHLAR], low: [B.ASHLAR], covers: [SHINGLES], step: id('ashlar_stairs'), soil: B.SNOWTURF, cloth: [6, 0, 5], hearth: 1, hoard: 'home_snowy' };
const DESERT: Land = { ...HILL, style: 'desert', frame: OAK, trim: OAK, walls: [B.SANDSTONE], low: [B.SANDSTONE, B.OCHRE], covers: [ROCK], floor: B.SANDSTONE, flat: true, pave: B.SANDSTONE, grit: B.SAND, step: id('sandstone_stairs'), soil: B.SAND, cloth: [5, 1, 6], tree: TreeKind.Palm, hearth: 5, hoard: 'home_desert' };
const STEPPE: Land = { ...HILL, style: 'savanna', frame: BIRCH, trim: BIRCH, walls: [B.OCHRE, B.OCHRE, B.PLASTER], low: [B.BRICK, B.SANDSTONE], covers: [STRAW, STRAW, TILES], floor: B.BIRCH_PLANKS, step: id('brick_stairs'), cloth: [1, 2, 5], tree: TreeKind.Acacia, hearth: 7, hoard: 'home_savanna' };
/** The lands people settle in, and how they build there. */
const LANDS: Partial<Record<number, Land>> = {
  [Biome.Meadow]: HILL,
  [Biome.Field]: { ...HILL, covers: [STRAW, TILES], walls: [B.PLASTER, B.BRICK], cloth: [1, 2, 4], tree: TreeKind.Birch },
  [Biome.LavenderField]: { ...HILL, frame: BLOSSOM, walls: [B.PLASTER], low: [B.ASHLAR], covers: [SHINGLES, TILES], step: id('ashlar_stairs'), cloth: [6, 3, 0], tree: TreeKind.Blossom },
  [Biome.Prairie]: { ...HILL, frame: OAK, walls: [B.OAK_PLANKS, B.PLASTER], covers: [STRAW, BOARDS], cloth: [1, 5, 2] },
  [Biome.Moor]: { ...HILL, walls: [B.RUBBLE, B.PLASTER, B.RUBBLE], low: [B.MOSSY_RUBBLE], covers: [STRAW, SHINGLES], step: id('mossy_rubble_stairs'), cloth: [4, 5, 7], tree: TreeKind.Birch, hearth: 4 },
  [Biome.Shrubland]: { ...HILL, frame: OAK, trim: PINE, walls: [B.PLASTER, B.OAK_PLANKS], covers: [TILES, BOARDS], cloth: [4, 2, 1] },
  [Biome.Broadleaf]: { ...HILL, frame: OAK, trim: PINE, walls: [B.PLASTER, B.OAK_PLANKS, B.PLASTER], low: [B.MOSSY_RUBBLE, B.RUBBLE], covers: [STRAW, SHINGLES], step: id('mossy_rubble_stairs'), cloth: [4, 1, 2] },
  [Biome.Birchwood]: { ...HILL, frame: BIRCH, trim: BIRCH, walls: [B.PLASTER], low: [B.ASHLAR], covers: [SHINGLES, STRAW], floor: B.BIRCH_PLANKS, step: id('ashlar_stairs'), cloth: [5, 1, 0], tree: TreeKind.Birch, hearth: 1 },
  [Biome.Blossom]: { ...HILL, frame: BLOSSOM, trim: BLOSSOM, walls: [B.PLASTER], low: [B.ASHLAR], covers: [SHINGLES, SHINGLES, TILES], floor: B.BIRCH_PLANKS, step: id('ashlar_stairs'), cloth: [3, 6, 0], tree: TreeKind.Blossom, hearth: 1 },
  [Biome.Maple]: { ...HILL, walls: [B.BRICK, B.PLASTER], covers: [TILES, SHINGLES], cloth: [2, 1, 4], tree: TreeKind.Maple },
  [Biome.Taiga]: WOODS,
  [Biome.FirClearing]: { ...WOODS, walls: [B.PINE_PLANKS, B.PLASTER], covers: [BOARDS, SHINGLES, STRAW], cloth: [4, 2, 1], tree: TreeKind.Fir },
  [Biome.Snowfield]: WINTER,
  [Biome.Tundra]: { ...WINTER, walls: [B.PINE_PLANKS, B.RUBBLE], low: [B.RUBBLE], covers: [SHINGLES, STRAW], step: id('rubble_stairs'), cloth: [5, 2, 7], tree: TreeKind.Fir },
  [Biome.SnowblossomGrove]: { ...WINTER, frame: BLOSSOM, trim: BLOSSOM, walls: [B.PLASTER, B.PINE_PLANKS], cloth: [3, 6, 0], tree: TreeKind.Blossom },
  [Biome.Dunes]: DESERT,
  [Biome.LushDesert]: { ...DESERT, walls: [B.SANDSTONE, B.PLASTER], cloth: [3, 5, 1] },
  [Biome.Canyon]: { ...DESERT, style: 'savanna', frame: PINE, trim: PINE, walls: [B.SANDSTONE, B.OCHRE, B.PLASTER], low: [B.REDROCK, B.SANDSTONE], pave: B.PATH, grit: B.GRAVEL, soil: B.TURF, cloth: [2, 1, 5], tree: TreeKind.Acacia, hoard: 'home_savanna' },
  [Biome.LushSavanna]: STEPPE,
  [Biome.Dryland]: { ...STEPPE, frame: OAK, trim: OAK, walls: [B.OCHRE, B.SANDSTONE], low: [B.SANDSTONE], covers: [STRAW, TILES], cloth: [2, 1, 7] },
  [Biome.Scrubland]: { ...STEPPE, walls: [B.PLASTER, B.OCHRE], covers: [TILES, STRAW], cloth: [5, 1, 2] },
};
export const landOf = (biome: number): Land | undefined => LANDS[biome];
/** What one house is made of. */
interface Look { frame: Wood; trim: Wood; wall: number; low: number; cover: Cover; floor: number; flat: boolean; cloth: readonly number[]; tree: TreeKindId; cold: boolean; dry: boolean; soil: number; hearth: number; hoard: Hoard }

/** The state that turns a block towards one of the four sides. */
const turned = (what: number, f: number): number => (what === B.TORCH ? f + 1 : what === B.BARREL ? [4, 0, 5, 1][f]! : f);
const OUT = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;

// ------------------------------------------------------------------ the tools of the trade

/** A plot seen from its front: u runs from the left to the right, y up from the ground, and v from the back to the front, where the door is. Sides: 0 to the front, 1 to the right, 2 to the back, 3 to the left. */
class Site {
  readonly p: Plot;
  readonly l: Look;
  readonly r: Rng;
  readonly w: number;
  readonly d: number;
  readonly o: Hand;
  readonly style: Style;
  readonly lost: boolean;
  /** Where in the front the door is, or -1. */
  private way = -1;

  constructor(v: Village, land: Land, p: Plot, o: Hand) {
    this.p = p; this.w = p.w; this.d = p.d; this.o = o; this.style = v.style; this.lost = v.lost;
    const r = (this.r = new Rng(p.seed)), { style } = land;
    this.l = { ...land, wall: r.pick(land.walls), low: r.pick(land.low), cover: r.pick(land.covers), flat: !!land.flat, cold: style === 'taiga' || style === 'snowy', dry: land.soil === B.SAND };
  }

  at(u: number, v: number) { return spot(this.p, u, v); }
  set(u: number, y: number, v: number, what: number, to = -1, more = 0) {
    const [x, z] = this.at(u, v);
    this.o.put(x, this.p.y + y, z, to < 0 ? what : B.voxel(what, turned(what, (to + this.p.f) & 3) | more));
  }
  box(u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, what: number, to = -1, more = 0) { for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) for (let y = y0; y <= y1; y++) this.set(u, y, v, what, to, more); }
  /** A block at which people work. */
  bench(u: number, v: number, which: Parameters<typeof B.station>[0], to: number) { this.set(u, 0, v, B.station(which, (to + this.p.f) & 3)); }
  /** Furniture of the wood that is common here. */
  piece(u: number, y: number, v: number, key: PieceKey, to = 0, look: Partial<Shape> = {}) { this.set(u, y, v, B.voxel(ID[key]!, fresh(pieceOf(key), { facing: (to + this.p.f) & 3, finish: this.l.trim.finish, ...look }))); }
  chest(u: number, v: number, to: number, hoard: Hoard, y = 0) { const [x, z] = this.at(u, v); this.o.chest(x, this.p.y + y, z, (to + this.p.f) & 3, hoard); }
  mark(what: Mark, u: number, v: number, f = 0) { const [x, z] = this.at(u, v); this.o.mark(what, x, this.p.y, z, f); }
  /** Everybody who sleeps here, at a place from which one gets everywhere. */
  folk(...places: (readonly [u: number, v: number])[]) { places.forEach(([u, v], n) => this.mark('folk', u, v, n)); }
  beasts(kind: number, places: readonly (readonly [u: number, v: number])[]) { if (!this.lost) for (const [u, v] of places) this.mark('beast', u, v, kind); }
  /** A log that lies on its side, from the left to the right or from the back to the front. */
  log(u: number, y: number, v: number, across: boolean) { this.set(u, y, v, B.voxel(this.l.frame.log, (this.p.f & 1) === (across ? 0 : 1) ? 1 : 2)); }

  /** Four walls on a footing, with posts at the corners and a beam all around on top. */
  walls(u0: number, v0: number, w: number, d: number, tall: number, o: { wall?: number; low?: number; post?: number; beam?: number; floor?: number; every?: number } = {}) {
    const { l } = this, wall = o.wall ?? l.wall, low = o.low ?? l.low, post = o.post ?? (l.flat ? wall : l.frame.log), beam = o.beam ?? (l.flat ? wall : l.trim.plank), floor = o.floor ?? l.floor, every = o.every ?? 0;
    for (let v = 0; v < d; v++) for (let u = 0; u < w; u++) {
      const eu = u === 0 || u === w - 1, ev = v === 0 || v === d - 1;
      this.set(u0 + u, -1, v0 + v, eu || ev ? low : floor);
      if (!eu && !ev) { this.box(u0 + u, 0, v0 + v, u0 + u, tall, v0 + v, B.AIR); continue; }
      const up = (eu && ev) || (every > 0 && ((eu && v % every === 0) || (ev && u % every === 0)));
      for (let y = 0; y < tall; y++) this.set(u0 + u, y, v0 + v, up ? post : y === 0 ? low : y === tall - 1 ? beam : wall);
    }
  }
  /** A roof with two slopes. The ridge runs from the back to the front, or `along` the house from the left to the right. Returns how high it is. */
  gable(u0: number, v0: number, w: number, d: number, y: number, along: boolean, o: { fill?: number; open?: boolean } = {}): number {
    const c = this.l.cover, fill = o.fill ?? this.l.wall, span = along ? d : w, len = along ? w : d;
    const on = (a: number, h: number, t: number, what: number, to = -1) => (along ? this.set(u0 + t, h, v0 + a, what, to) : this.set(u0 + a, h, v0 + t, what, to));
    for (let k = 0; ; k++) {
      const a = k - 1, b = span - k;
      if (a > b) return y + k - 1;
      for (let t = -1; t <= len; t++) {
        if (a === b) on(a, y + k, t, c.slab); else { on(a, y + k, t, c.stairs, along ? 2 : 3); on(b, y + k, t, c.stairs, along ? 0 : 1); }
        if (k > 1) { on(a, y + k - 1, t, c.full); if (b !== a) on(b, y + k - 1, t, c.full); }
        if (k > 0 && !o.open && (t === 0 || t === len - 1)) for (let g = a + 1; g < b; g++) on(g, y + k, t, fill);
      }
    }
  }
  /** A flat roof with a low wall around it, as they build where it never rains. */
  terrace(u0: number, v0: number, w: number, d: number, y: number) {
    const { l } = this;
    for (let v = 0; v < d; v++) for (let u = 0; u < w; u++) {
      this.set(u0 + u, y, v0 + v, l.wall);
      if (u === 0 || v === 0 || u === w - 1 || v === d - 1) this.set(u0 + u, y + 1, v0 + v, (u === 0 || u === w - 1) && (v === 0 || v === d - 1) ? l.low : l.cover.slab);
    }
    for (let u = 1; u < w - 1; u += 2) this.set(u0 + u, y - 1, v0 + d, l.frame.slab); // the ends of the beams
  }
  /** Whatever covers a house here. Returns the height of the ridge. */
  roof(u0: number, v0: number, w: number, d: number, tall: number, along: boolean, o: { fill?: number } = {}): number {
    if (this.l.flat) { this.terrace(u0, v0, w, d, tall); return tall + 1; }
    return this.gable(u0, v0, w, d, tall - 1, along, o);
  }

  door(u: number, v: number) { const { door } = this.l.trim; this.set(u, 0, v, door, 0); this.set(u, 1, v, door, 0, 8); this.way = u; }
  /** A little roof over the door, and a light beside it. `side`: where, if there is glass on the other one. */
  porch(u: number, v: number, side = 0) {
    const { l, r } = this, any = r.chance(0.5) ? 1 : -1;
    for (let k = -1; k <= 1; k++) if (l.flat) this.set(u + k, 2, v, l.trim.hatch, 0, 8); else this.set(u + k, 2, v, l.cover.stairs, 0);
    this.light = u + (side || any);
    this.set(this.light, 1, v, B.TORCH, 0);
  }
  private light = -1;
  /** Glass in a wall, with shutters on both sides of it and sometimes a box of flowers below. */
  window(u: number, v: number, to: 0 | 1 | 2 | 3, y = 1, high = 1, shut = true, pane: number = B.PANE) {
    const { l, r } = this, [du, dv] = OUT[to], box = shut && y === 1 && r.chance(0.42), kind = r.int(1, B.FLOWERS.length);
    for (let k = 0; k < high; k++) {
      this.set(u, y + k, v, pane);
      if (shut && !l.flat) for (const s of [1, -1]) { // none before the door, and none where a torch hangs already
        const a = u + du + (dv ? s : 0);
        if (to || (a !== this.way && a !== this.light)) this.set(a, y + k, v + dv + (du ? s : 0), l.trim.hatch, to, 4);
      }
    }
    if (shut && l.flat && high === 1) this.set(u + du, y + 1, v + dv, l.trim.hatch, to, 8);
    if (box) { this.set(u + du, 0, v + dv, B.voxel(l.trim.slab, 1)); this.set(u + du, 1, v + dv, B.voxel(B.POT, kind)); }
  }
  /** The foot at this place, the pillow one further. */
  bed(u: number, v: number, to: 0 | 1 | 2 | 3) { const [du, dv] = OUT[to]; this.set(u, 0, v, B.BED, to); this.set(u + du, 0, v + dv, B.BED, to, 4); }
  /** A fire with a chimney above it, up to `top`. */
  hearth(u: number, v: number, to: number, top: number, what: number | 'fireplace' = B.KILN, stone = this.l.flat ? this.l.wall : B.RUBBLE) {
    if (what === 'fireplace') this.piece(u, 0, v, what, to, { style: stone === B.BRICK ? 0 : this.l.hearth, on: !this.lost }); else this.set(u, 0, v, what, to);
    this.box(u, 1, v, u, top, v, stone);
    this.set(u, top + 1, v, stone === B.BRICK ? id('brick_wall') : this.l.flat ? this.l.cover.slab : id('rubble_wall'));
    const [x, z] = this.at(u, v);
    this.o.smoke?.(x, this.p.y + top + 1, z);
  }
  lamp(u: number, y: number, v: number, hangs = true) { this.set(u, y, v, B.voxel(B.LANTERN, hangs ? 1 : 0)); }
  /** A beam from wall to wall with a lantern on it. */
  beam(u0: number, u1: number, y: number, v: number, at = (u0 + u1) >> 1) { this.box(u0, y, v, u1, y, v, this.l.trim.plank); this.lamp(at, y - 1, v); }
  /** A table with a cloth on it or without, and something that stands there. */
  table(u: number, v: number, on: PieceKey | null, look: Partial<Shape> = {}) { this.piece(u, 0, v, 'table', 0, { more: this.r.chance(0.5) ? 1 + this.l.cloth[0]! : 0 }); if (on) this.piece(u, 1, v, on, 0, look); }
  chair(u: number, v: number, to: number, key: PieceKey = 'chair') { this.piece(u, 0, v, key, to, { colour: this.l.cloth[1]! }); }
  rug(u0: number, v0: number, u1: number, v1: number, colour = this.l.cloth[1]!, style = 1) { for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) this.piece(u, 0, v, 'rug', 0, { style, colour }); }
  /** A fence around a piece of ground, with a gate at the front. */
  ring(u0: number, v0: number, u1: number, v1: number, gate: number) {
    const { fence, gate: way } = this.l.trim;
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) if (u === u0 || u === u1 || v === v0 || v === v1) this.set(u, 0, v, fence);
    this.set(gate, 0, v1, way, 0);
  }
  /** A place where animals can drink, or where somebody rinses what they have made. */
  trough(u: number, v: number) { this.set(u, -1, v, B.WATER); this.set(u, -2, v, B.DIRT); this.set(u, 0, v, B.AIR); }
  /** Grows in the middle of whatever is already there. */
  tree(u: number, y: number, v: number, kind: TreeKindId, big = false) {
    const [x, z] = this.at(u, v), Y = this.p.y + y, seed = this.r.int(0, 1e9), { o } = this;
    this.set(u, y - 1, v, B.DIRT); this.set(u, y, v, B.AIR);
    if (!o.dry) growTree(treeShape(kind, seed, big), seed, (a, b, c) => o.get(x + a, Y + b, z + c), (a, b, c, k) => o.put(x + a, Y + b, z + c, B.IS_LEAF[k & 255] ? B.voxel(k & 255, 1) : k));
  }
  flowers(u: number, v: number, chance = 1) { const { r, l } = this, k = r.int(0, B.FLOWERS.length - 1), fern = r.chance(0.5); if (r.next() < chance) { this.set(u, -1, v, l.soil); this.set(u, 0, v, l.dry ? B.DRYGRASS : l.cold && fern ? B.FERN : B.voxel(B.FLOWER, k)); } }
}

// ------------------------------------------------------------------ houses to live in

/** One room, one bed. */
function cot(s: Site) {
  const { w, d, r, l } = s, c = w >> 1, along = r.chance(0.5), far = r.chance(0.5) ? 1 : w - 2, near = w - 1 - far;
  s.walls(0, 0, w, d, 4);
  const top = s.roof(0, 0, w, d, 4, along);
  s.door(c, d - 1); s.porch(c, d);
  s.window(1, d - 1, 0); s.window(w - 2, d - 1, 0); s.window(0, d >> 1, 3); s.window(w - 1, d >> 1, 1);
  if (!along && !l.flat) s.window(c, d - 1, 0, 4, 1, false);
  s.beam(1, w - 2, 3, d >> 1);
  s.hearth(c, 1, 0, Math.max(top + 1, 5));
  s.bed(far, 2, 2);
  if (r.chance(0.6)) s.chest(near, 1, 0, l.hoard); else s.piece(near, 0, 1, 'cabinet', 0);
  s.table(near, 3, r.pick<PieceKey>(['candles', 'fruit_bowl', 'plate']), { on: !s.lost, colour: l.cloth[2]! }); s.chair(near, 4, 2);
  if (r.chance(0.5)) s.set(far, 0, d - 2, B.WORKBENCH, far === 1 ? 1 : 3); else s.piece(far, 0, d - 2, 'houseplant', 0, { style: 5, colour: l.cloth[0]! });
  s.rug(c, 3, c, 4);
  s.folk([c, 2]);
}
/** Two people share this one. */
function house(s: Site) {
  const { w, d, r, l } = s, c = w >> 1, along = r.chance(0.65);
  s.walls(0, 0, w, d, 4, { every: l.flat ? 0 : 4 });
  const top = s.roof(0, 0, w, d, 4, along);
  s.door(c, d - 1); s.porch(c, d);
  s.window(c - 2, d - 1, 0); if (c + 2 < w - 1) s.window(c + 2, d - 1, 0);
  for (const v of [2, d - 3]) { s.window(0, v, 3); s.window(w - 1, v, 1); }
  if (!along && !l.flat) { s.window(c, d - 1, 0, 4, 2, false); s.window(c, 0, 2, 5, 1, false); }
  s.beam(1, w - 2, 3, d >> 1);
  s.hearth(c, 1, 0, Math.max(top + 1, 5), 'fireplace', r.chance(0.3) && !l.flat ? B.BRICK : undefined);
  s.bed(1, 2, 2); s.bed(w - 2, 2, 2);
  if (r.chance(0.6)) s.chest(2, 1, 0, l.hoard); else s.piece(2, 0, 1, 'bookcase', 0);
  if (w > 8) s.piece(w - 3, 0, 1, 'drawers', 0);
  s.table(1, d - 3, r.pick<PieceKey>(['tea_set', 'fruit_bowl', 'candles']), { on: !s.lost, colour: l.cloth[2]! }); s.chair(1, d - 2, 2); s.chair(1, d - 4, 0);
  s.set(w - 2, 0, d - 2, B.WORKBENCH, 3); s.piece(w - 2, 0, d - 3, 'cabinet', 3);
  s.rug(c - 1, 3, c, 4, l.cloth[1], 2);
  s.folk([1, 3], [w - 2, 3]);
}
/** Two of them live upstairs here. */
function loft(s: Site) {
  const { w, d, r, l } = s, c = w >> 1, along = r.chance(0.4);
  s.walls(0, 0, w, d, 8);
  if (!l.flat) for (let u = 0; u < w; u++) for (let v = 0; v < d; v++) if (u === 0 || v === 0 || u === w - 1 || v === d - 1) s.set(u, 3, v, l.trim.plank); // between the floors
  s.box(1, 3, 1, w - 2, 3, d - 2, l.trim.plank);
  const top = s.roof(0, 0, w, d, 8, along);
  s.door(c, d - 1); s.porch(c, d);
  for (const y of [1, 5]) { s.window(1, d - 1, 0, y); s.window(w - 2, d - 1, 0, y); s.window(0, 3, 3, y); s.window(w - 1, 3, 1, y); }
  s.window(c, 0, 2, 5); if (!along && !l.flat) s.window(c, d - 1, 0, 8, 2, false);
  for (let y = 0; y < 4; y++) s.set(w - 2, y, 1, B.LADDER, 0);
  s.bed(1, 2, 2); s.bed(3, 2, 2);
  s.hearth(w - 2, d - 2, 3, Math.max(top + 1, 10));
  s.table(1, d - 3, 'plate', { colour: l.cloth[0]! }); s.chair(2, d - 3, 3); s.lamp(c, 2, 4);
  s.piece(1, 4, d - 2, 'desk', 1, { colour: l.cloth[0]! }); s.piece(2, 4, d - 2, 'chair', 3, { colour: l.cloth[1]! }); s.piece(1, 5, d - 2, 'book_stack', 1);
  for (const v of [4, 5]) s.piece(1, 4, v, 'bookcase', 1);
  for (const v of [3, 4]) s.piece(c, 4, v, 'rug', 0, { style: 2, colour: l.cloth[1]! });
  s.chest(1, 1, 0, l.hoard, 4); s.beam(1, w - 2, 7, 4);
  s.folk([1, 3], [3, 3]);
}
/** A long house for four, with a table at which all of them can sit. */
function hall(s: Site) {
  const { w, d, r, l } = s, c = w >> 1, m = d >> 1;
  s.walls(0, 0, w, d, 5, { every: l.flat ? 0 : c > 5 ? 3 : 5 });
  const top = s.roof(0, 0, w, d, 5, true);
  s.door(c, d - 1); s.porch(c, d);
  for (const u of [c - 2, c + 2, c - 4, c + 4]) if (u > 0 && u < w - 1) s.window(u, d - 1, 0, 1, 2);
  for (const u of [2, w - 3]) s.window(u, 0, 2, 2, 1, false);
  for (const [u, to] of [[0, 3], [w - 1, 1]] as const) { s.window(u, 3, to, 1, 2); s.window(u, d - 3, to, 1, 2); if (!l.flat) s.window(u, m, to, 6, 2, false); }
  s.beam(1, w - 2, 4, m, c - 2); s.lamp(c + 2, 3, m);
  s.hearth(c, 1, 0, Math.max(top + 1, 6), 'fireplace', l.flat ? undefined : B.BRICK);
  for (const u of [1, 3, w - 4, w - 2]) s.bed(u, 2, 2);
  s.chest(2, 1, 0, l.hoard); s.piece(w - 3, 0, 1, 'drawers', 0);
  // the table
  s.piece(w - 4, 0, d - 4, 'table', 0, { more: 1 }); s.piece(w - 3, 0, d - 4, 'table', 0, { more: 1 }); s.chair(w - 4, d - 3, 2); s.chair(w - 3, d - 3, 2); s.chair(w - 2, d - 4, 3); s.chair(w - 3, d - 5, 0);
  s.piece(w - 4, 1, d - 4, 'fruit_bowl', 0, { style: 1 }); s.piece(w - 3, 1, d - 4, 'candles', 0, { on: !s.lost, more: 2 });
  s.set(1, 0, d - 2, B.WORKBENCH, 1); s.piece(1, 0, d - 3, 'cabinet', 1); s.piece(1, 0, d - 4, 'bookcase', 1);
  if (r.chance(0.6)) s.piece(c + 1, 2, 1, 'picture', 0, { more: r.int(0, 9) });
  s.rug(c - 2, 4, c, 6, l.cloth[1], 0);
  s.folk([1, 3], [3, 3], [w - 4, 3], [w - 2, 3]);
}

// ------------------------------------------------------------------ houses to work in

function smithy(s: Site) {
  const { w, d, l } = s, stone = l.flat ? l.wall : B.RUBBLE;
  s.walls(0, 0, 6, d, 4, { wall: l.flat ? l.wall : B.BRICK });
  // the forge is open to the front, so that the heat can get out
  s.box(6, -1, 0, w - 1, -1, d - 1, B.ASHLAR); s.box(6, 0, 1, w - 1, 4, d - 1, B.AIR); s.box(6, 0, 0, w - 1, 3, 0, stone); s.box(w - 1, 0, 1, w - 1, 3, 2, stone);
  for (const u of [6, w - 1]) s.box(u, 0, d - 1, u, 2, d - 1, l.frame.log); s.box(w - 1, 0, 4, w - 1, 0, 5, l.trim.fence); s.box(6, 3, d - 1, w - 1, 3, d - 1, l.trim.plank);
  const top = s.roof(0, 0, w, d, 4, true);
  s.door(2, d - 1); s.porch(2, d); s.window(4, d - 1, 0); s.window(0, 3, 3); s.window(2, 0, 2, 1, 1, false);
  s.set(5, 0, 5, B.AIR); s.set(5, 1, 5, B.AIR); s.set(5, 2, 5, l.trim.plank); // a way through to the forge
  s.hearth(7, 1, 0, Math.max(top + 1, 5), B.FORGE, stone); s.set(8, 0, 1, B.KILN, 0); s.set(8, 1, 1, l.flat ? ROCK.slab : id('rubble_slab'));
  s.set(9, 0, 1, B.MAGMA); s.set(9, 0, 2, B.BARS); s.set(9, 1, 1, stone); s.set(8, -1, 2, B.BASALT);
  s.set(7, 0, 4, B.ANVIL, 1); s.set(9, 0, 5, B.WHETSTONE, 0); s.bench(6, 3, 'smithing_table', 1); s.set(6, -1, 1, B.WATER); s.set(6, -2, 1, B.ASHLAR);
  s.lamp(8, 2, 5); s.box(6, 3, 5, w - 1, 3, 5, l.trim.plank);
  s.chest(1, 1, 0, 'smithy'); s.piece(2, 0, 1, 'cabinet', 0); s.set(4, 0, 1, B.WORKBENCH, 0); s.table(4, 3, 'plate'); s.chair(4, 4, 2); s.beam(1, 4, 3, 3); s.rug(1, 4, 2, 5);
}
function library(s: Site) {
  const { w, d, l } = s, c = w >> 1;
  s.walls(0, 0, w, d, 5, { low: l.flat ? l.low : B.ASHLAR, every: l.flat ? 0 : 4 });
  s.roof(0, 0, w, d, 5, false);
  s.door(c, d - 1); s.porch(c, d);
  for (const u of [2, w - 3]) { s.window(u, d - 1, 0, 1, 2); s.window(u, 0, 2, 1, 2, false); }
  for (const v of [2, 6]) { s.window(0, v, 3, 1, 2); s.window(w - 1, v, 1, 1, 2); }
  if (!l.flat) { s.window(c, d - 1, 0, 5, 3, false); s.window(c, 0, 2, 5, 3, false); }
  // books up to the beams, but none before the windows
  for (const u of [1, w - 2]) for (const v of [1, 3, 4, 5, 7, 8]) s.box(u, 0, v, u, v === 3 || v === 5 ? 1 : 2, v, B.BOOKSHELF);
  for (const u of [c - 1, c + 1]) s.bench(u, 3, 'lectern', 0);
  s.piece(c, 0, 1, 'desk', 0, { colour: l.cloth[0]! }); s.piece(c, 1, 1, 'globe', 0); for (const u of [c - 1, c + 1]) s.piece(u, 0, 1, 'bookcase', 0, { more: 5 });
  s.chest(c - 2, 1, 0, 'mapmaker');
  s.rug(c, 4, c, 7, l.cloth[0], 0); s.chair(c - 2, 6, 1, 'armchair'); s.chair(c + 2, 6, 3, 'armchair');
  s.beam(1, w - 2, 4, 3); s.beam(1, w - 2, 4, 6);
}
function mason(s: Site) {
  const { w, d, l, r } = s;
  s.walls(0, 0, 6, d, 4, { wall: l.flat ? l.wall : B.BRICK, low: l.flat ? l.low : B.ASHLAR });
  const top = s.roof(0, 0, 6, d, 4, false);
  s.door(2, d - 1); s.porch(2, d, -1); s.window(4, d - 1, 0); s.window(0, 2, 3); s.window(0, 5, 3); s.window(5, 5, 1);
  s.hearth(3, 1, 0, Math.max(top + 1, 5)); s.chest(1, 1, 0, 'masonry'); s.set(4, 0, 1, B.WORKBENCH, 0); s.table(1, 4, 'vase', { colour: l.cloth[2]! }); s.chair(1, 5, 2); s.beam(1, 4, 3, 3); s.rug(2, 3, 3, 4);
  // the yard, where the noise is
  const wall = l.flat ? ROCK.slab : id('rubble_wall');
  s.box(6, -1, 0, w - 1, -1, d - 1, B.GRAVEL); s.box(6, -2, 0, w - 1, -2, d - 1, B.RUBBLE); s.box(6, 0, 0, w - 1, 2, d - 1, B.AIR); s.box(6, 0, 0, w - 1, 0, 0, wall); s.box(w - 1, 0, 0, w - 1, 0, d - 2, wall);
  s.bench(7, 3, 'stonecutter', 0); s.box(8, 0, 1, 8, 1, 1, B.ASHLAR); s.set(7, 0, 1, B.BRICK); s.set(7, 1, 1, id('brick_slab')); s.set(8, 0, 5, r.pick([B.SANDSTONE, B.OCHRE, B.SLATE])); s.set(8, 0, 6, B.STONE); s.set(8, 1, 6, id('stone_slab')); s.set(6, 0, 1, B.CLAY);
  s.set(w - 1, 0, d - 1, l.trim.fence); s.set(w - 1, 1, d - 1, l.trim.fence); s.lamp(w - 1, 2, d - 1, false);
}
/** A house on the left with a yard beside it. Returns how high its chimney goes. */
function croft(s: Site, wide: number, wall?: number): number {
  const { d, w } = s, c = wide >> 1;
  s.box(wide, 0, 0, w - 1, 2, d - 1, B.AIR);
  s.walls(0, 0, wide, d, 4, { wall });
  const top = s.roof(0, 0, wide, d, 4, false, { fill: wall });
  s.door(c, d - 1); s.porch(c, d, wide < 7 ? -1 : 0); s.window(1, d - 1, 0); s.window(wide - 2, d - 1, 0); s.window(0, 3, 3); s.window(wide - 1, 5, 1, 1, 1, false); if (!s.l.flat) s.window(c, d - 1, 0, 4, 1, false);
  s.beam(1, wide - 2, 3, 3);
  return Math.max(top + 1, 5);
}
function weaver(s: Site) {
  const { w, d, l } = s, top = croft(s, 7);
  s.hearth(3, 1, 0, top); s.bench(1, 3, 'loom', 1); s.chest(1, 1, 0, 'weavery');
  s.set(5, 0, 1, B.voxel(B.WOOL, l.cloth[0]!)); s.set(5, 1, 1, B.voxel(B.WOOL, l.cloth[1]!)); s.set(5, 0, 2, B.voxel(B.WOOL, l.cloth[2]!)); s.table(5, 4, 'vase', { colour: l.cloth[1]! }); s.chair(5, 5, 2, 'stool');
  s.rug(2, 4, 4, 5, l.cloth[2], 0);
  // wool on the hoof
  s.ring(7, 1, w - 1, d - 1, 9); s.box(10, 0, 2, 10, 1, 2, B.THATCH); s.trough(8, 2);
  s.beasts(0, [[9, 4], [10, 5]]);
}
function butcher(s: Site) {
  const { w, d, l } = s, top = croft(s, 7, l.flat ? undefined : B.PLASTER);
  s.hearth(3, 1, 0, top, B.SMOKER, l.flat ? undefined : B.BRICK); s.chest(1, 1, 0, 'butcher'); s.set(4, 0, 1, B.WORKBENCH, 0); s.piece(1, 0, 2, 'cabinet', 1);
  s.box(2, -1, 2, 4, -1, 5, B.ASHLAR); s.box(3, -1, 6, 3, -1, 6, B.ASHLAR);
  for (const v of [2, 3, 4]) s.piece(5, 0, v, 'counter', 3); s.piece(5, 1, 3, 'plate', 3); s.piece(1, 0, 5, 'table'); s.piece(1, 1, 5, 'plate', 1); s.chair(1, 4, 0);
  s.ring(7, 1, w - 1, d - 1, 9); s.trough(8, 2); s.box(10, 0, 2, 10, 1, 2, B.THATCH);
  s.beasts(s.style === 'desert' ? 0 : 2, [[9, 4], [10, 5]]);
}
function fletcher(s: Site) {
  const { w, d, l } = s, c = w >> 1;
  s.walls(0, 0, w, d - 2, 4);
  s.box(0, -1, d - 2, w - 1, -1, d - 1, l.flat ? l.wall : l.trim.plank); s.box(0, 0, d - 2, w - 1, 3, d - 1, B.AIR);
  const top = s.roof(0, 0, w, d, 4, true); // reaches over the porch, too
  for (const u of [0, w - 1]) s.box(u, 0, d - 1, u, 3, d - 1, l.frame.log); s.box(1, 3, d - 1, w - 2, 3, d - 1, l.trim.plank);
  s.set(0, 3, d - 2, l.trim.plank); s.set(w - 1, 3, d - 2, l.trim.plank);
  s.door(c, d - 3); s.window(1, d - 3, 0, 1, 1, false); s.window(w - 2, d - 3, 0, 1, 1, false); s.window(0, 2, 3); s.window(w - 1, 2, 1);
  s.piece(1, 0, d - 2, 'bench', 0); s.piece(2, 0, d - 2, 'bench', 0); s.box(w - 1, 0, d - 2, w - 1, 1, d - 2, B.THATCH); s.lamp(c - 1, 2, d - 1);
  s.hearth(c, 1, 0, Math.max(top + 1, 5)); s.chest(1, 1, 0, 'lodge'); s.bench(w - 2, 1, 'fletching_table', 3); s.table(1, 3, 'candles', { on: !s.lost, colour: 0 }); s.chair(1, 4, 2); s.piece(w - 2, 0, 3, 'cabinet', 3); s.beam(1, w - 2, 3, 2); s.rug(c - 1, 3, c, 4);
}
function chapel(s: Site) {
  const { w, l, r } = s, stone = l.flat ? l.wall : B.ASHLAR, c = w >> 1, n = 9, tint = r.pick([1, 3, 5, 6, 7]), glass = B.voxel(B.GLASS, tint);
  s.walls(0, 0, w, n, 5, { low: stone, wall: l.flat ? l.wall : r.chance(0.5) ? B.ASHLAR : B.PLASTER, floor: l.flat ? l.floor : B.ASHLAR, every: l.flat ? 0 : 4 });
  s.roof(0, 0, w, n, 5, false, { fill: l.flat ? undefined : B.ASHLAR });
  // the tower with the way in
  s.walls(2, n - 1, 5, 5, 10, { wall: stone, low: stone, post: stone, beam: stone });
  s.box(3, 0, n - 1, 5, 2, n - 1, B.AIR); s.box(3, -1, n - 1, 5, -1, n - 1, l.floor); s.box(3, 6, n, 5, 6, n + 2, l.trim.plank); s.lamp(c, 5, n + 1);
  for (const [u, v] of [[c, n + 3], [2, n + 1], [6, n + 1], [c, n - 1]] as const) s.box(u, 8, v, u, 9, v, B.AIR);
  if (l.flat) { s.box(2, 10, n - 1, 6, 10, n + 3, stone); s.set(c, 11, n + 1, stone); for (const u of [2, 6]) for (const v of [n - 1, n + 3]) s.set(u, 11, v, ROCK.slab); }
  else for (let k = 0; k < 4; k++) for (let v = n - 2 + k; v <= n + 4 - k; v++) for (let u = 1 + k; u <= 7 - k; u++) { // a steep little hat
    const eu = u === 1 + k ? 3 : u === 7 - k ? 1 : -1, ev = v === n - 2 + k ? 2 : v === n + 4 - k ? 0 : -1;
    if (k === 3) s.set(u, 13, v, l.cover.slab); else if (ev >= 0) s.set(u, 10 + k, v, l.cover.stairs, ev); else if (eu >= 0) s.set(u, 10 + k, v, l.cover.stairs, eu); else if (k > 0 || (u > 2 && u < 6 && v > n - 1 && v < n + 3)) s.set(u, 10 + k, v, k === 0 ? l.trim.plank : l.cover.full);
  }
  s.lamp(c, 9, n + 1); // seen from far away at night
  s.door(c, n + 3); s.porch(c, n + 4); s.window(c, n + 3, 0, 4, 2, false, glass);
  for (const v of [2, 6]) { s.window(0, v, 3, 1, 3, false, glass); s.window(w - 1, v, 1, 1, 3, false, glass); }
  if (!l.flat) s.window(c, 0, 2, 3, 4, false, glass);
  // benches, an aisle, and at its end what heals people
  for (const v of [5, 7]) for (const u of [1, 2, w - 3, w - 2]) s.piece(u, 0, v, 'bench', 2);
  for (let v = 3; v <= n + 2; v++) s.set(c, 0, v, B.voxel(B.CARPET, tint));
  s.box(c - 1, 0, 1, c + 1, 0, 1, B.voxel(stone, stone === B.ASHLAR ? 1 : 0)); s.piece(c - 1, 1, 1, 'candles', 0, { on: !s.lost, colour: 0, more: 2 }); s.piece(c + 1, 1, 1, 'candles', 0, { on: !s.lost, colour: 0, more: 2 }); s.set(c, 1, 1, B.voxel(B.POT, r.int(1, 6)));
  s.set(1, 0, 2, B.STILL); s.chest(1, 1, 0, 'chapel'); s.set(w - 2, 0, 1, B.BOOKSHELF); s.piece(w - 2, 0, 2, 'houseplant', 0, { style: 6 }); s.beam(1, w - 2, 4, 4);
}
function fisher(s: Site) {
  const { w, d, l } = s, top = croft(s, 6), { plank, fence } = l.trim;
  s.hearth(2, 1, 0, top); s.chest(4, 1, 0, 'fishery'); s.set(1, 0, 1, B.BARREL, 0); s.table(1, 4, 'plate'); s.chair(1, 5, 2); s.rug(3, 3, 3, 5, 5);
  // a pond with a landing stage
  s.box(6, -1, 0, w - 1, -1, d - 1, plank);
  for (let v = 1; v < d - 2; v++) for (let u = 7; u < w - 1; u++) { s.set(u, -1, v, B.WATER); s.set(u, -2, v, B.WATER); s.set(u, -3, v, B.SAND); }
  for (let v = 0; v < d - 1; v++) for (const u of [6, w - 1]) s.set(u, -2, v, B.DIRT); s.box(7, -2, 0, w - 2, -2, 0, B.DIRT); s.box(7, -2, d - 2, w - 2, -2, d - 2, B.DIRT);
  s.box(6, 0, 0, w - 1, 0, 0, fence); s.box(w - 1, 0, 0, w - 1, 0, d - 1, fence); s.lamp(w - 1, 1, d - 1, false); s.set(6, 0, 1, B.BARREL, 1); s.set(w - 2, 0, d - 2, B.THATCH);
}

// ------------------------------------------------------------------ fields and yards

/** Rows of crops on both sides of a ditch, each with something else. */
function field(s: Site) {
  const { w, d, r, l } = s, ditches = w > 10 ? [4, 8] : [4], { seed } = s.p, sown = FIELDS[s.style];
  const crops = [0, 1, 2].map((n) => { const roll = rand3(seed & 0xffff, n, 71, 5); return sown.find(([, upTo]) => roll < upTo)![0]; });
  s.box(0, 0, 0, w - 1, 3, d - 1, B.AIR);
  for (let v = 0; v < d; v++) for (let u = 0; u < w; u++) {
    const row = u === 0 || u === w - 1;
    if (row || v === 0 || v === d - 1) { if (l.dry) s.set(u, -1, v, B.SANDSTONE); else s.log(u, -1, v, !row); continue; }
    s.set(u, -2, v, B.DIRT);
    if (ditches.includes(u)) { s.set(u, -1, v, B.WATER); continue; }
    s.set(u, -1, v, B.TILLED);
    const what = crops[u >> 2]!, dice = hash3(u, seed, v), young = dice % 5, on = u & 3;
    if (what !== 'pumpkin_stem' && what !== 'melon_stem') s.set(u, 0, v, B.crop(what, what === 'beetroots' ? (dice >> 4) & 3 : 3 + young));
    else if (on === 2) s.set(u, 0, v, young ? B.crop(what, 3 + young) : B.bearing(B.crop(what), (1 + s.p.f) & 3)); // the stems stand in the middle row, and here and there one has borne something
    else if (on === 3 && !(hash3(u - 1, seed, v) % 5)) s.set(u, 0, v, what === 'pumpkin_stem' ? B.PUMPKIN : B.MELON);
  }
  for (const [u, v] of [[0, 0], [w - 1, d - 1]] as const) { s.set(u, 0, v, l.trim.fence); s.set(u, 1, v, l.trim.fence); s.lamp(u, 2, v, false); }
  s.set(0, 0, d - 1, B.voxel(B.COMPOSTER, seed % 6));
  if (r.chance(0.6)) { s.set(w - 1, 0, 0, B.THATCH); s.set(w - 1, 0, 1, B.THATCH); if (r.chance(0.5)) s.set(w - 1, 1, 0, B.THATCH); }
  if (w > 10) { // somebody has to keep the crows away
    const u = w >> 1, v = d >> 1;
    s.set(u, -1, v, B.DIRT); s.set(u, 0, v, l.trim.fence); s.set(u, 1, v, l.trim.fence); s.set(u - 1, 1, v, l.trim.fence); s.set(u + 1, 1, v, l.trim.fence); s.set(u, 2, v, B.headed(s.p.f));
  }
}
/** By style, who stands in the pens and in the stables: numbers of `STOCK` in entity/outland.ts. */
const KEPT: Record<Style, readonly number[]> = { plains: [0, 1, 2, 0], desert: [0, 0, 4], savanna: [0, 1, 0], taiga: [0, 1, 2], snowy: [2, 6, 0] };
function pen(s: Site) {
  const { w, d, l, r } = s;
  s.box(0, 0, 0, w - 1, 3, d - 1, B.AIR); s.ring(0, 0, w - 1, d - 1, w >> 1);
  r.next(); s.box(1, 0, 1, 2, 1, 1, B.THATCH); s.trough(1, d - 3);
  // shelter from the rain
  for (const [u, v] of [[w - 2, 1], [w - 5, 1], [w - 2, 4], [w - 5, 4]] as const) s.box(u, 0, v, u, 1, v, l.frame.fence);
  s.box(w - 6, 2, 0, w - 1, 2, 5, l.flat ? l.trim.slab : l.cover.slab); for (let k = 0; k < 7; k++) { const u = r.int(1, w - 2), v = r.int(1, d - 2); if (u > 1 || v !== d - 3) s.set(u, -1, v, l.dry ? B.SAND : k < 4 ? B.PATH : B.DIRT); }
  s.lamp(w - 1, 1, d - 1, false);
  s.beasts(r.pick(KEPT[s.style]), ([[2, 3], [3, 4], [2, 5], [3, 2]] as const).slice(0, r.int(2, 4)));
}
function stable(s: Site) {
  const { w, d, l } = s, c = w >> 1, stone = l.flat ? l.wall : B.RUBBLE;
  s.box(0, -1, 0, w - 1, -1, 4, B.PATH); s.box(0, 0, 0, w - 1, 3, 4, B.AIR); s.box(0, 0, 0, w - 1, 0, 0, stone); s.box(0, 1, 0, w - 1, 2, 0, l.trim.plank);
  for (const u of [0, w - 1]) { s.box(u, 0, 1, u, 0, 4, stone); s.box(u, 1, 1, u, 2, 4, l.trim.plank); }
  for (const u of [0, c, w - 1]) for (const v of [0, 4]) s.box(u, 0, v, u, 2, v, l.frame.log); s.box(c, 0, 1, c, 0, 3, l.trim.fence); s.box(0, 3, 0, w - 1, 3, 4, l.trim.plank); s.box(1, 3, 1, w - 2, 3, 3, B.AIR);
  if (l.flat) s.box(0, 3, 0, w - 1, 3, 4, l.wall); else s.gable(0, 0, w, 5, 3, true, { fill: l.trim.plank });
  for (const u of [1, w - 2]) s.box(u, 0, 1, u, 1, 1, B.THATCH); s.trough(c - 1, 1); s.trough(c + 1, 1); s.lamp(c - 2, 2, 4); s.lamp(c + 2, 2, 4);
  s.box(c - 3, 3, 4, c + 3, 3, 4, l.flat ? l.wall : l.trim.plank);
  // a yard in which they can stretch their legs
  s.box(0, 0, 5, w - 1, 2, d - 1, B.AIR); s.ring(0, 5, w - 1, d - 1, c); s.box(1, 0, 5, w - 2, 0, 5, B.AIR); s.box(1, -1, 5, w - 2, -1, d - 2, l.soil); s.box(c - 1, -1, 5, c + 1, -1, d - 1, B.PATH);
  s.beasts(s.style === 'desert' ? 4 : 3, [[2, 3], [w - 3, 3]]);
}
function stall(s: Site) {
  const { l, r } = s, a = r.pick(l.cloth);
  s.box(0, 0, 0, 4, 2, 3, B.AIR);
  for (const u of [0, 4]) for (const v of [0, 3]) s.box(u, 0, v, u, 2, v, l.trim.fence);
  for (let v = 0; v < 4; v++) for (let u = 0; u < 5; u++) s.set(u, 3, v, B.voxel(B.WOOL, u % 2 ? 0 : a));
  const goods: (() => void)[] = [() => s.set(1, 1, 3, B.voxel(B.POT, r.int(1, 6))), () => s.piece(2, 1, 3, 'fruit_bowl', 0, { style: 1 }), () => s.set(3, 1, 3, B.CAKE), () => s.piece(2, 1, 3, 'vase', 0, { colour: a }), () => s.piece(1, 1, 3, 'tea_set', 0), () => s.piece(3, 1, 3, 'plate', 0, { colour: a })];
  for (let u = 1; u < 4; u++) s.set(u, 0, 3, l.trim.stairs, 0, 4);
  for (const g of r.chance(0.5) ? [goods[0]!, goods[1]!, goods[2]!] : [goods[4]!, goods[3]!, goods[5]!]) g();
  s.set(1, 0, 0, B.THATCH); s.set(3, 0, 0, B.voxel(B.WOOL, l.cloth[1]!)); s.box(0, -1, 0, 4, -1, 3, l.dry ? B.SANDSTONE : B.PATH); s.lamp(2, 2, 1);
}
/** A tree somebody planted, and a bench under it. */
function grove(s: Site) {
  const { l, r } = s;
  if (l.dry && r.chance(0.5)) { // water, and what grows beside it
    for (let v = 1; v < 4; v++) for (let u = 1; u < 4; u++) { s.set(u, -1, v, B.WATER); s.set(u, -2, v, B.SAND); s.set(u, 0, v, B.AIR); }
    for (let k = 0; k < 5; k++) { s.set(k, -1, 0, B.SAND); s.set(k, -1, 4, B.SAND); s.set(0, -1, k, B.SAND); s.set(4, -1, k, B.SAND); }
    for (const [u, v] of [[0, 1], [0, 2], [4, 3], [1, 0], [3, 4]] as const) s.box(u, 0, v, u, r.int(0, 1), v, B.REED);
    return;
  }
  s.piece(1, 0, 4, 'bench', 0); s.piece(2, 0, 4, 'bench', 0); for (const [u, v] of [[0, 1], [4, 2], [1, 0], [3, 0], [0, 3], [4, 4]] as const) s.flowers(u, v, 0.8);
  if (r.chance(0.25) && !l.dry) s.set(4, 0, 1, B.HIVE, 0);
  s.tree(2, 0, 2, l.tree);
}
function stack(s: Site) {
  const { r, l } = s;
  switch (r.int(0, l.dry ? 1 : 2)) {
    case 0: s.box(0, 0, 0, 1, 0, 1, B.THATCH); s.set(0, 1, 0, B.THATCH); s.set(2, 0, 0, B.THATCH); if (r.chance(0.5)) s.set(1, 1, 0, B.THATCH); break;
    case 1: for (let v = 0; v < 2; v++) for (let u = 0; u < 3; u++) s.log(u, 0, v, true); s.log(0, 1, 0, true); s.log(1, 1, 0, true); s.set(3, 0, 1, B.WORKBENCH, 0); s.set(3, 0, 0, l.trim.plank); break; // wood for the winter
    default: s.set(0, 0, 0, B.THATCH); s.set(1, 0, 0, B.PUMPKIN); s.set(0, 1, 0, B.PUMPKIN); s.set(2, 0, 1, r.chance(0.5) ? B.headed((s.p.f + r.int(0, 3)) & 3) : B.PUMPKIN); s.set(0, 0, 1, B.MELON);
  }
}
/** Flowers between low hedges. */
function garden(s: Site) {
  const { w, d, l, r } = s, hedge = B.voxel(l.tree === TreeKind.Blossom ? B.BLOSSOM_LEAVES : l.tree === TreeKind.Maple ? B.MAPLE_LEAVES : l.tree === TreeKind.Birch ? B.BIRCH_LEAVES : l.cold ? B.PINE_LEAVES : B.OAK_LEAVES, 1), c = w >> 1;
  if (l.dry) { for (let v = 0; v < d; v++) for (let u = 0; u < w; u++) { s.set(u, -1, v, B.SAND); s.set(u, 0, v, B.AIR); if ((u + v) % 2 && r.chance(0.3)) s.box(u, 0, v, u, r.int(0, 1), v, B.CACTUS); else if (r.chance(0.2)) s.set(u, 0, v, B.DRYGRASS); } return; }
  for (let v = 0; v < d; v++) for (let u = 0; u < w; u++) {
    const edge = u === 0 || v === 0 || u === w - 1 || v === d - 1;
    if (u === c) { s.set(u, -1, v, B.PATH); s.set(u, 0, v, v ? B.AIR : hedge); continue; }
    s.set(u, -1, v, l.soil);
    if (edge) s.set(u, 0, v, hedge); else s.flowers(u, v, 0.85);
  }
  s.piece(c, 0, 1, 'bench', 0);
}

// ------------------------------------------------------------------ where people meet

function square(s: Site, land: Land) {
  const { l, r, p } = s, C = HALF, stone = l.flat ? B.SANDSTONE : B.ASHLAR, slab = l.flat ? ROCK.slab : id('ashlar_slab'), kind = r.int(0, 3);
  s.box(0, 0, 0, 14, 2, 14, B.AIR);
  for (let j = 0; j < 15; j++) for (let i = 0; i < 15; i++) {
    const far = Math.sqrt((i - C) ** 2 + (j - C) ** 2), dice = hash3(i, 1, j, p.seed) & 255;
    s.set(i, -1, j, far < 4.6 ? (dice > 245 ? l.soil : far > 3.6 ? stone : dice % 11 ? land.pave : land.grit) : far < 7.4 && dice < 205 ? (dice % 11 ? land.pave : land.grit) : l.soil);
  }
  for (const [i, j] of [[2, 2], [12, 2], [2, 12], [12, 12]] as const) { s.box(i, 0, j, i, 1, j, l.trim.fence); s.lamp(i, 2, j, false); s.flowers(i + (i < C ? -1 : 1), j, 0.7); s.flowers(i, j + (j < C ? -1 : 1), 0.7); }
  for (const [i, j, to] of [[4, 1, 0], [10, 1, 0], [13, 5, 3], [1, 9, 1]] as const) if (r.chance(0.7)) { s.piece(i, 0, j, 'bench', to); s.piece(i + (to & 1 ? 0 : 1), 0, j + (to & 1 ? 1 : 0), 'bench', to); }
  if (kind === 0) { // a well under a roof
    for (let j = 5; j <= 9; j++) for (let i = 5; i <= 9; i++) { const rim = i === 5 || j === 5 || i === 9 || j === 9; if (rim) { s.box(i, -4, j, i, -1, j, stone); s.set(i, 0, j, l.flat ? stone : B.RUBBLE); } else { for (let k = 0; k < 5; k++) s.set(i, -k, j, B.WATER); s.set(i, -5, j, stone); } }
    for (const i of [5, 9]) for (const j of [5, 9]) s.box(i, 1, j, i, 2, j, l.trim.fence);
    if (l.flat) s.box(5, 3, 5, 9, 3, 9, ROCK.slab); else for (let k = 0; k < 3; k++) for (let j = 4 + k; j <= 10 - k; j++) for (let i = 4 + k; i <= 10 - k; i++) { const ev = j === 4 + k ? 2 : j === 10 - k ? 0 : -1, eu = i === 4 + k ? 3 : i === 10 - k ? 1 : -1; if (ev >= 0) s.set(i, 3 + k, j, l.cover.stairs, ev); else if (eu >= 0) s.set(i, 3 + k, j, l.cover.stairs, eu); else s.set(i, 3 + k, j, k < 2 ? l.trim.plank : l.cover.full); }
    if (!l.flat) s.set(7, 6, 7, l.cover.slab); s.lamp(7, 2, 7);
  } else if (kind === 1) { // water runs over the top of a pillar into a basin
    for (let j = 4; j <= 10; j++) for (let i = 4; i <= 10; i++) { const a = Math.abs(i - C), b = Math.abs(j - C); if (a + b > 5) continue; s.set(i, -1, j, stone); s.set(i, 0, j, a === 3 || b === 3 || a + b === 5 ? stone : B.WATER); }
    s.box(C, 0, C, C, 2, C, stone); s.set(C, 3, C, B.WATER);
    for (const [a, b] of OUT) { s.set(C + a, 3, C + b, B.voxel(B.WATER, 1)); for (const k of [2, 1]) s.set(C + a, k, C + b, B.voxel(B.WATER, 8)); }
  } else if (kind === 2) { // steps with lights on top, seen from every street
    s.box(5, 0, 5, 9, 0, 9, slab); s.box(6, 0, 6, 8, 0, 8, stone); s.box(C, 1, C, C, 3, C, stone); for (const [a, b] of OUT) { s.set(C + a, 3, C + b, l.trim.fence); s.lamp(C + a, 2, C + b); } s.lamp(C, 4, C, false);
    for (const [i, j] of [[3, 4], [11, 9]] as const) { s.set(i, 0, j, B.THATCH); s.set(i, 0, j + 1, B.THATCH); }
  } else { // older than the village
    for (let j = 5; j <= 9; j++) for (let i = 5; i <= 9; i++) { const rim = Math.max(Math.abs(i - C), Math.abs(j - C)) === 2, k = r.int(0, 5); s.set(i, -1, j, B.DIRT); if (rim) s.set(i, 0, j, slab); else { s.set(i, 0, j, l.dry ? B.SAND : l.soil); if ((i !== C || j !== C) && r.chance(0.6)) s.set(i, 1, j, l.dry ? B.DRYGRASS : B.voxel(B.FLOWER, k)); } }
    s.tree(C, 1, C, l.tree, true);
  }
}

const BUILD: Record<Exclude<HouseKind, 'square'>, (s: Site) => void> = { cot, house, loft, hall, smithy, library, mason, weaver, butcher, fletcher, chapel, fisher, farm: field, field, pen, stable, stall, grove, stack, garden };

/** What lies in the streets, with the dice of a place. */
export const paved = (land: Land, x: number, z: number, seed: number): number => (hash3(x, 2, z, seed) % 9 ? land.pave : land.grit);

export function buildTown(q: Ruin, hand: Hand) {
  const v = q.plan as Village, land = LANDS[v.biome]!, o = v.lost ? forlorn(hand, q.seed) : hand, { seed } = q;
  const clear = (x: number, y: number, z: number, n = 3) => { for (let i = 0; i < n; i++) o.put(x, y + i, z, B.AIR); };
  const near = (p: Plot, by: number) => { const [w, d] = extent(p); return o.near(p.x - by, p.z - by, p.x + w - 1 + by, p.z + d - 1 + by); };
  if (!o.dry) {
    for (const w of v.ways) street(w, land, o, seed, clear);
    for (const p of v.plots) if (p.kind !== 'square' && !LOOSE.has(p.kind) && near(p, 9)) walk(p, v, land, o, seed, clear);
    for (const [x, y, z] of v.lamps) { o.put(x, y - 1, z, land.flat ? B.SANDSTONE : B.RUBBLE); o.put(x, y, z, land.trim.fence); o.put(x, y + 1, z, land.trim.fence); o.put(x, y + 2, z, B.LANTERN); }
  }
  const [bx, by, bz] = v.bell, stone = land.flat ? B.SANDSTONE : B.ASHLAR;
  if (near(v.plots[0]!, 8)) square(new Site(v, land, v.plots[0]!, o), land);
  for (const dx of [-1, 0, 1]) o.put(bx + dx, by - 1, bz, stone);
  o.put(bx, by, bz, B.station('bell', bz > q.z ? 2 : 0));
  o.mark('bell', bx, by, bz);
  if (!v.lost) o.mark('golem', q.x + 4, v.y, q.z);
  for (let n = 0; n < 2 + (seed % 2); n++) o.mark('cat', q.x - 4, v.y, q.z + 1 - n);
  for (const late of [false, true]) for (const p of v.plots) if (p.kind !== 'square' && (p.kind === 'grove') === late && near(p, late ? 8 : 2)) BUILD[p.kind](new Site(v, land, p, o)); // trees grow into whatever is there
}

function street(w: Way, land: Land, o: Hand, seed: number, clear: (x: number, y: number, z: number) => void) {
  const { d, ys } = w, n = ys.length;
  for (let s = 0; s < n; s++) {
    const [mx, mz] = middle(w, s), y = ys[s]!;
    if (!o.near(mx - 1, mz - 1, mx + 1, mz + 1)) continue;
    const up = s + 1 < n && ys[s + 1]! > y, down = s > 0 && ys[s - 1]! > y;
    for (const l of [-1, 0, 1]) {
      const x = mx + (d & 1 ? 0 : l), z = mz + (d & 1 ? l : 0);
      clear(x, y, z);
      // towards its end it loses itself in the grass
      const worn = l && rand3(x, 5, z, seed) < 0.1 + 0.5 * smoothstep(n - 7, n + 2, s);
      o.put(x, y - 1, z, worn ? land.soil : paved(land, x, z, seed));
      if (up || down) { o.put(x, y - 1, z, B.RUBBLE); o.put(x, y, z, B.voxel(land.step, up ? (d + 2) & 3 : d)); }
    }
  }
}
/** The last steps from the street to a door. */
function walk(p: Plot, v: Village, land: Land, o: Hand, seed: number, clear: (x: number, y: number, z: number) => void) {
  const u = entry(p);
  for (const a of [-1, 0, 1]) for (const b of [0, 1]) { const [x, z] = spot(p, u + a, p.d + b); clear(x, p.y, z); }
  for (let k = 0; k < 7; k++) {
    const [x, z] = spot(p, u, p.d + k);
    if (v.ways.some((w) => { const s = w.d & 1 ? (x - w.x) * (w.d === 1 ? 1 : -1) : (z - w.z) * (w.d === 0 ? 1 : -1); if (s < 0 || s >= w.ys.length) return false; const [mx, mz] = middle(w, s); return Math.abs(w.d & 1 ? z - mz : x - mx) < 2; }) || v.plots.some((q) => q !== p && onPlot(q, x, z))) break;
    clear(x, p.y, z); o.put(x, p.y - 1, z, paved(land, x, z, seed));
  }
}
/** What it is made of, for those who look at it from far away: every plot with what stands on it. */
export function parts(q: Ruin): Part[] {
  const v = q.plan as Village, land = LANDS[v.biome]!;
  return v.plots.map((p): Part => { const [w, d] = extent(p); return { x: p.x, y: p.y, z: p.z, w, d, small: LOOSE.has(p.kind), raise: (hand) => { const s = new Site(v, land, p, v.lost ? forlorn(hand, q.seed) : hand); if (p.kind === 'square') square(s, land); else BUILD[p.kind](s); } }; });
}
/** Hears about every block of its streets, and of the ways that lead from them to the doors. */
export function paving(q: Ruin, each: (x: number, z: number, block: number) => void) {
  const v = q.plan as Village, land = LANDS[v.biome]!;
  for (const w of v.ways) for (let s = 0; s < w.ys.length; s++) { const [x, z] = middle(w, s); for (const l of [-1, 0, 1]) each(x + (w.d & 1 ? 0 : l), z + (w.d & 1 ? l : 0), land.pave); }
  for (const p of v.plots) if (p.kind !== 'square' && !LOOSE.has(p.kind)) for (const k of [0, 1]) { const [x, z] = spot(p, entry(p), p.d + k); each(x, z, land.pave); }
}
