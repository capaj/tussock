import { Rng, hash3 } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { Biome, WORLD_H } from './biomes.ts';
import { TreeKind, growTree, treeShape, type TreeKindId } from './trees.ts';
import { entry, extent, middle, onPlot, spot, type HouseKind, type Plot, type Village } from './villages.ts';

export type Put = (x: number, y: number, z: number, v: number) => void;
export type Get = (x: number, y: number, z: number) => number;

const id = (key: string): number => B.BY_KEY.get(key)!.id;

// ------------------------------------------------------------------ what people build with

interface Wood { log: number; plank: number; stairs: number; slab: number; fence: number; gate: number; door: number; hatch: number }
const timber = (k: string): Wood => ({ log: id(`${k}_log`), plank: id(`${k}_planks`), stairs: id(`${k}_stairs`), slab: id(`${k}_slab`), fence: id(`${k}_fence`), gate: id(`${k}_gate`), door: id(`${k}_door`), hatch: id(`${k}_trapdoor`) });
const OAK: Wood = { log: B.OAK_LOG, plank: B.OAK_PLANKS, stairs: id('oak_stairs'), slab: id('oak_slab'), fence: B.FENCE, gate: B.GATE, door: B.DOOR, hatch: B.TRAPDOOR }, PINE = timber('pine'), BIRCH = timber('birch'), BLOSSOM = timber('blossom');
interface Cover { stairs: number; slab: number; full: number }
const cover = (k: string, full: number): Cover => ({ stairs: id(`${k}_stairs`), slab: id(`${k}_slab`), full });
const TILES = cover('roof_tile', B.ROOF_TILE), SHINGLES = cover('roof_slate', B.ROOF_SLATE), STRAW = cover('thatch', B.THATCH), BOARDS = cover('pine', B.PINE_PLANKS), ROCK = cover('sandstone', B.SANDSTONE);

/** How they build in a kind of land. Of what is listed twice every house picks one. */
interface Style { frame: Wood; trim: Wood; walls: number[]; low: number[]; covers: Cover[]; floor: number; flat?: boolean; /** Streets, and what lies in them here and there. */ pave: number; grit: number; cloth: number[]; tree: TreeKindId }
const HILL: Style = { frame: PINE, trim: OAK, walls: [B.PLASTER, B.PLASTER, B.BRICK], low: [B.RUBBLE], covers: [TILES, STRAW, TILES], floor: B.OAK_PLANKS, pave: B.PATH, grit: B.GRAVEL, cloth: [2, 1, 6], tree: TreeKind.Oak };
const STYLES: Partial<Record<number, Style>> = {
  [Biome.Meadow]: HILL,
  [Biome.Broadleaf]: { ...HILL, frame: OAK, trim: PINE, walls: [B.PLASTER, B.OAK_PLANKS, B.PLASTER], low: [B.MOSSY_RUBBLE, B.RUBBLE], covers: [STRAW, SHINGLES], cloth: [4, 1, 2] },
  [Biome.Birchwood]: { ...HILL, frame: BIRCH, trim: BIRCH, walls: [B.PLASTER], low: [B.ASHLAR], covers: [SHINGLES, STRAW], floor: B.BIRCH_PLANKS, cloth: [5, 1, 0], tree: TreeKind.Birch },
  [Biome.Blossom]: { ...HILL, frame: BLOSSOM, trim: BLOSSOM, walls: [B.PLASTER], low: [B.ASHLAR], covers: [SHINGLES, SHINGLES, TILES], floor: B.BIRCH_PLANKS, cloth: [3, 6, 0], tree: TreeKind.Blossom },
  [Biome.Maple]: { ...HILL, walls: [B.BRICK, B.PLASTER], covers: [TILES, SHINGLES], cloth: [2, 1, 4], tree: TreeKind.Maple },
  [Biome.Taiga]: { ...HILL, frame: PINE, trim: PINE, walls: [B.PINE_PLANKS, B.OAK_PLANKS, B.PINE_PLANKS], low: [B.RUBBLE, B.MOSSY_RUBBLE], covers: [SHINGLES, BOARDS], floor: B.PINE_PLANKS, cloth: [5, 2, 4], tree: TreeKind.Pine },
  [Biome.Snowfield]: { ...HILL, frame: PINE, trim: PINE, walls: [B.PINE_PLANKS, B.PLASTER, B.ASHLAR], low: [B.ASHLAR], covers: [SHINGLES], floor: B.PINE_PLANKS, cloth: [6, 0, 5], tree: TreeKind.Pine },
  [Biome.Dunes]: { ...HILL, frame: OAK, trim: OAK, walls: [B.SANDSTONE], low: [B.SANDSTONE, B.OCHRE], covers: [ROCK], floor: B.SANDSTONE, flat: true, pave: B.SANDSTONE, grit: B.SAND, cloth: [5, 1, 6], tree: TreeKind.Bush },
  [Biome.Canyon]: { ...HILL, frame: PINE, trim: PINE, walls: [B.SANDSTONE, B.OCHRE, B.PLASTER], low: [B.REDROCK, B.SANDSTONE], covers: [ROCK], floor: B.SANDSTONE, flat: true, pave: B.PATH, grit: B.GRAVEL, cloth: [2, 1, 5], tree: TreeKind.Oak },
};
interface Look { frame: Wood; trim: Wood; wall: number; low: number; cover: Cover; floor: number; flat: boolean; cloth: number[]; tree: TreeKindId; cold: boolean; dry: boolean; /** In what flowers grow. */ soil: number }

/** The state that turns a block towards one of the four sides. */
const turned = (v: number, f: number): number => (v === B.TORCH ? f + 1 : v === B.BARREL ? [4, 0, 5, 1][f]! : v === B.HAY ? (f & 1 ? 1 : 2) : f);
/** What does not outlast the years in which nobody looks after a village, and what falls off with whatever it lay on. */
const GONE = new Set<number>([B.LANTERN, B.TORCH, B.CHIMNEY, ...B.DOORS]), LYING = new Set<number>([B.CARPET, B.POT, B.CAKE]), FRAIL = new Set<number>([B.PANE, B.CARPET, B.POT, B.WHEAT, B.THATCH, ...B.STAIRS, ...B.SLABS, B.PLASTER, B.OAK_PLANKS, B.PINE_PLANKS, B.BIRCH_PLANKS, B.BLOSSOM_PLANKS]);

// ------------------------------------------------------------------ the tools of the trade

/** A plot seen from its front: u runs from the left to the right, y up from the ground, and v from the back to the front, where the door is. Sides: 0 to the front, 1 to the right, 2 to the back, 3 to the left. */
class Site {
  readonly p: Plot;
  readonly l: Look;
  readonly r: Rng;
  readonly w: number;
  readonly d: number;
  /** Where one goes in, or -1. */
  entry = -1;
  private readonly out: Put;
  private readonly get: Get;
  private readonly lost: boolean;

  constructor(v: Village, p: Plot, out: Put, get: Get) {
    this.p = p; this.w = p.w; this.d = p.d; this.out = out; this.get = get; this.lost = v.lost;
    const r = (this.r = new Rng(p.seed)), s = STYLES[v.biome] ?? HILL;
    this.l = { frame: s.frame, trim: s.trim, wall: r.pick(s.walls), low: r.pick(s.low), cover: r.pick(s.covers), floor: s.floor, flat: !!s.flat, cloth: s.cloth, tree: s.tree, cold: v.biome === Biome.Taiga || v.biome === Biome.Snowfield, dry: !!s.flat, soil: s.flat ? B.SAND : v.biome === Biome.Snowfield ? B.SNOWTURF : B.TURF };
  }

  at(u: number, v: number) { return spot(this.p, u, v); }
  set(u: number, y: number, v: number, what: number, to = -1, more = 0) {
    const [x, z] = this.at(u, v), Y = this.p.y + y;
    let b = to < 0 ? what : B.voxel(what, turned(what, (to + this.p.f) & 3) | more);
    if (this.lost) {
      const k = b & 255, dice = hash3(x, Y, z, 77) & 255;
      if (GONE.has(k) || (y >= 0 && FRAIL.has(k) && dice < 40) || (LYING.has(k) && (hash3(x, Y - 1, z, 77) & 255) < 40)) b = B.AIR; else if (k === B.RUBBLE && dice < 190) b = B.MOSSY_RUBBLE;
    }
    this.out(x, Y, z, b);
  }
  box(u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, what: number, to = -1, more = 0) { for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) for (let y = y0; y <= y1; y++) this.set(u, y, v, what, to, more); }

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
  gable(u0: number, v0: number, w: number, d: number, y: number, along: boolean, o: { cover?: Cover; fill?: number; over?: number; open?: boolean } = {}): number {
    const c = o.cover ?? this.l.cover, fill = o.fill ?? this.l.wall, over = o.over ?? 1, span = along ? d : w, len = along ? w : d;
    const on = (a: number, h: number, t: number, what: number, to = -1) => (along ? this.set(u0 + t, h, v0 + a, what, to) : this.set(u0 + a, h, v0 + t, what, to));
    let k = 0;
    for (; ; k++) {
      const a = k - 1, b = span - k;
      if (a > b) break;
      for (let t = -over; t < len + over; t++) {
        if (a === b) on(a, y + k, t, c.slab); else { on(a, y + k, t, c.stairs, along ? 2 : 3); on(b, y + k, t, c.stairs, along ? 0 : 1); }
        if (k > 1) { on(a, y + k - 1, t, c.full); if (b !== a) on(b, y + k - 1, t, c.full); }
        if (k > 0 && !o.open && (t === 0 || t === len - 1)) for (let g = a + 1; g < b; g++) on(g, y + k, t, fill);
      }
    }
    return y + k - 1;
  }
  /** A flat roof with a low wall around it, as they build where it never rains. */
  terrace(u0: number, v0: number, w: number, d: number, y: number) {
    const { l } = this;
    for (let v = 0; v < d; v++) for (let u = 0; u < w; u++) {
      this.set(u0 + u, y, v0 + v, l.wall);
      if (u === 0 || v === 0 || u === w - 1 || v === d - 1) this.set(u0 + u, y + 1, v0 + v, (u === 0 || u === w - 1) && (v === 0 || v === d - 1) ? l.low : l.cover.slab);
    }
    for (let u = 1; u < w - 1; u += 2) this.set(u0 + u, y - 1, v0 + d, l.frame.slab, -1); // the ends of the beams
  }
  /** Whatever covers a house here. Returns the height of the ridge. */
  roof(u0: number, v0: number, w: number, d: number, tall: number, along: boolean, o: { cover?: Cover; fill?: number } = {}): number {
    if (this.l.flat) { this.terrace(u0, v0, w, d, tall); return tall + 1; }
    return this.gable(u0, v0, w, d, tall - 1, along, o);
  }

  door(u: number, v: number, to = 0) { const { door } = this.l.trim; this.set(u, 0, v, door, to); this.set(u, 1, v, door, to, 8); if (to === 0) this.entry = u; }
  /** A little roof over the door, and a light beside it. `side`: where, if there is glass on the other one. */
  porch(u: number, v: number, side = 0) {
    const { l, r } = this, any = r.chance(0.5) ? 1 : -1;
    if (l.flat) for (let k = -1; k <= 1; k++) this.set(u + k, 2, v, l.trim.hatch, 0, 8); else for (let k = -1; k <= 1; k++) this.set(u + k, 2, v, l.cover.stairs, 0);
    this.set(u + (side || any), 1, v, B.TORCH, 0);
  }
  /** Glass in a wall, with shutters on both sides of it and sometimes a box of flowers below. */
  window(u: number, v: number, to: number, y = 1, high = 1, shut = true) {
    const { l, r } = this, [du, dv] = [[0, 1], [1, 0], [0, -1], [-1, 0]][to]!, box = shut && y === 1 && r.chance(0.35), kind = r.int(1, B.FLOWERS.length);
    for (let k = 0; k < high; k++) {
      this.set(u, y + k, v, B.PANE);
      if (shut && !l.flat) for (const s of [1, -1]) { // none before the door, and none where a torch hangs already
        const a = u + du! + (dv ? s : 0), b = v + dv! + (du ? s : 0), [x, z] = this.at(a, b);
        if ((to || a !== this.entry) && (this.get(x, this.p.y + y + k, z) & 255) !== B.TORCH) this.set(a, y + k, b, l.trim.hatch, to, 4);
      }
    }
    if (shut && l.flat && high === 1) this.set(u + du!, y + 1, v + dv!, l.trim.hatch, to, 8);
    if (box) { this.set(u + du!, 0, v + dv!, B.voxel(l.trim.slab, 1)); this.set(u + du!, 1, v + dv!, B.voxel(B.POT, kind)); }
  }
  /** The foot at this place, the pillow one further. */
  bed(u: number, v: number, to: number) { const [du, dv] = [[0, 1], [1, 0], [0, -1], [-1, 0]][to]!; this.set(u, 0, v, B.BED, to); this.set(u + du!, 0, v + dv!, B.BED, to, 4); }
  /** A fire place with a chimney above it. */
  hearth(u: number, v: number, to: number, top: number, what: number = B.KILN, stone = this.l.flat ? this.l.wall : B.RUBBLE) { this.set(u, 0, v, what, to); this.box(u, 1, v, u, top, v, stone); this.set(u, top + 1, v, B.CHIMNEY); }
  lamp(u: number, y: number, v: number, hangs = true) { this.set(u, y, v, B.voxel(B.LANTERN, hangs ? 1 : 0)); }
  /** A beam from wall to wall with a lantern on it. */
  beam(u0: number, u1: number, y: number, v: number, at = (u0 + u1) >> 1) { this.box(u0, y, v, u1, y, v, this.l.trim.plank); this.lamp(at, y - 1, v); }
  table(u: number, v: number, on = 0) { this.set(u, 0, v, this.l.trim.fence); if (on) this.set(u, 1, v, on); else this.set(u, 1, v, B.voxel(B.CARPET, this.l.cloth[0]!)); }
  chair(u: number, v: number, to: number) { this.set(u, 0, v, this.l.trim.stairs, to); }
  rug(u0: number, v0: number, u1: number, v1: number, colour = this.l.cloth[1]!, edge = colour) { for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) this.set(u, 0, v, B.voxel(B.CARPET, u === u0 || u === u1 || v === v0 || v === v1 ? edge : colour)); }
  /** A fence around a piece of ground, with a gate at the front. */
  ring(u0: number, v0: number, u1: number, v1: number, gate: number) {
    const { fence, gate: way } = this.l.trim;
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) if (u === u0 || u === u1 || v === v0 || v === v1) this.set(u, 0, v, fence);
    if (gate >= 0) this.set(gate, 0, v1, way, 0);
  }
  /** Grows in the middle of whatever is already there. */
  tree(u: number, v: number, kind: TreeKindId, big = false) {
    const [x, z] = this.at(u, v), { y } = this.p, seed = this.r.int(0, 1e9);
    this.set(u, -1, v, B.DIRT);
    growTree(treeShape(kind, seed, big), seed, (a, b, c) => this.get(x + a, y + b, z + c), (a, b, c, k) => this.out(x + a, y + b, z + c, B.IS_LEAF[k & 255] ? B.voxel(k & 255, 1) : k));
  }
  flowers(u: number, v: number, chance = 1) { const { r, l } = this, k = r.int(0, B.FLOWERS.length - 1); if (r.next() < chance) { this.set(u, -1, v, l.soil); this.set(u, 0, v, l.dry ? B.DRYGRASS : l.cold && r.chance(0.5) ? B.FERN : B.voxel(B.FLOWER, k)); } }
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
  s.bed(far, 2, 2); s.set(near, 0, 1, B.CRATE, 0); s.table(near, 3, r.chance(0.4) ? B.voxel(B.POT, r.int(1, 6)) : 0); s.chair(near, 4, 2);
  s.set(far, 0, d - 2, r.chance(0.5) ? B.WORKBENCH : B.BARREL, far === 1 ? 1 : 3);
  s.rug(c, 3, c, 4);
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
  s.hearth(c, 1, 0, Math.max(top + 1, 5), B.KILN, r.chance(0.3) && !l.flat ? B.BRICK : undefined);
  s.bed(1, 2, 2); s.bed(w - 2, 2, 2);
  s.set(2, 0, 1, r.chance(0.5) ? B.BOOKSHELF : B.CRATE, 0); if (w > 8) s.set(w - 3, 0, 1, B.BARREL, 0);
  s.table(1, d - 3, r.chance(0.5) ? B.voxel(B.POT, r.int(1, 6)) : 0); s.chair(1, d - 2, 2); s.chair(1, d - 4, 0);
  s.set(w - 2, 0, d - 2, B.WORKBENCH, 3); s.set(w - 2, 0, d - 3, B.CRATE, 3);
  s.rug(c - 1, 3, c, 4, l.cloth[1], l.cloth[0]);
}
/** A long house for four, with a table at which all of them can sit. */
function hall(s: Site) {
  const { w, d, r, l } = s, c = w >> 1;
  s.walls(0, 0, w, d, 5, { every: l.flat ? 0 : c > 5 ? 3 : 5 });
  const top = s.roof(0, 0, w, d, 5, true);
  s.door(c, d - 1); s.porch(c, d);
  for (const u of [c - 2, c + 2, c - 4, c + 4]) if (u > 0 && u < w - 1) s.window(u, d - 1, 0, 1, 2);
  for (const u of [2, w - 3]) s.window(u, 0, 2, 2, 1, false);
  for (const [u, to] of [[0, 3], [w - 1, 1]] as const) { s.window(u, 3, to, 1, 2); s.window(u, d - 3, to, 1, 2); if (!l.flat) s.window(u, d >> 1, to, 6, 2, false); }
  s.beam(1, w - 2, 4, d >> 1, c - 2); s.lamp(c + 2, 3, d >> 1);
  s.hearth(c, 1, 0, Math.max(top + 1, 6), B.KILN, l.flat ? undefined : B.BRICK);
  for (const u of [1, 3, w - 4, w - 2]) s.bed(u, 2, 2);
  s.set(2, 0, 1, B.CRATE, 0); s.set(w - 3, 0, 1, B.CRATE, 0);
  // the table
  s.box(w - 4, 0, d - 4, w - 3, 0, d - 4, l.trim.fence); s.box(w - 4, 1, d - 4, w - 3, 1, d - 4, B.voxel(B.CARPET, 0)); s.chair(w - 4, d - 3, 2); s.chair(w - 3, d - 3, 2); s.chair(w - 2, d - 4, 3);
  if (r.chance(0.5)) s.set(w - 4, 1, d - 4, B.CAKE);
  s.set(1, 0, d - 2, B.WORKBENCH, 1); s.set(1, 0, d - 3, B.BARREL, 1); s.set(1, 0, d - 4, B.BOOKSHELF); s.set(1, 1, d - 4, B.voxel(B.POT, r.int(1, 6)));
  s.rug(c - 2, 4, c, 6, l.cloth[1], l.cloth[2]);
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
  s.set(9, 0, 1, B.MAGMA); s.set(9, 0, 2, B.BARS); s.set(9, 1, 1, B.BARS); s.set(8, -1, 2, B.BASALT);
  s.set(7, 0, 4, B.ANVIL, 1); s.set(9, 0, 5, B.WHETSTONE, 0); s.set(6, 0, 1, B.voxel(B.CAULDRON, 3)); s.set(6, 0, 3, B.TOOL_BENCH, 1);
  s.lamp(8, 2, 5); s.box(6, 3, 5, w - 1, 3, 5, l.trim.plank);
  s.set(1, 0, 1, B.CRATE, 0); s.set(2, 0, 1, B.BARREL, 0); s.set(4, 0, 1, B.WORKBENCH, 0); s.table(4, 3); s.chair(4, 4, 2); s.beam(1, 4, 3, 3); s.rug(1, 4, 2, 5);
}
function library(s: Site) {
  const { w, d, l, r } = s, c = w >> 1;
  s.walls(0, 0, w, d, 5, { low: l.flat ? l.low : B.ASHLAR, every: l.flat ? 0 : 4 });
  s.roof(0, 0, w, d, 5, false);
  s.door(c, d - 1); s.porch(c, d);
  for (const u of [2, w - 3]) { s.window(u, d - 1, 0, 1, 2); s.window(u, 0, 2, 1, 2, false); }
  for (const v of [2, 6]) { s.window(0, v, 3, 1, 2); s.window(w - 1, v, 1, 1, 2); }
  if (!l.flat) { s.window(c, d - 1, 0, 5, 3, false); s.window(c, 0, 2, 5, 3, false); }
  // books up to the beams, but none before the windows
  for (const u of [1, w - 2]) for (const v of [1, 3, 4, 5, 7, 8]) s.box(u, 0, v, u, v === 3 || v === 5 ? 1 : 2, v, B.BOOKSHELF);
  for (const u of [c - 1, c + 1]) s.set(u, 0, 3, B.LECTERN, 0);
  s.box(c - 1, 0, 1, c + 1, 0, 1, l.trim.stairs, 0, 4); s.set(c, 1, 1, B.voxel(B.POT, r.int(1, 6))); s.set(c - 2, 0, 1, B.CRATE, 0);
  s.rug(c, 4, c, 7, l.cloth[0]); s.chair(c - 2, 6, 1); s.chair(c + 2, 6, 3);
  s.beam(1, w - 2, 4, 3); s.beam(1, w - 2, 4, 6);
}
function mapper(s: Site) {
  const { w, d, l, r } = s, c = w >> 1;
  s.walls(0, 0, w, d, 4, { low: l.flat ? l.low : B.ASHLAR });
  const top = s.roof(0, 0, w, d, 4, true);
  s.door(c, d - 1); s.porch(c, d); s.window(1, d - 1, 0); s.window(w - 2, d - 1, 0); s.window(0, 3, 3, 1, 2); s.window(w - 1, 3, 1, 1, 2); s.window(c - 2, 0, 2, 1, 1, false);
  s.set(w - 2, 0, 2, B.MAP_TABLE, 3); s.set(w - 2, 0, 1, B.BOOKSHELF); s.set(w - 2, 1, 1, B.voxel(B.POT, r.int(1, 6))); s.table(1, 3); s.chair(1, 4, 2); s.chair(1, 2, 0); s.set(1, 0, 1, B.CRATE, 0); s.set(1, 0, d - 2, B.BARREL, 1);
  s.hearth(c, 1, 0, Math.max(top + 1, 5));
  // land and sea, for want of paper that is large enough
  for (let v = 3; v <= 5; v++) for (let u = 3; u <= w - 3; u++) s.set(u, 0, v, B.voxel(B.CARPET, hash3(u >> 1, 3, v >> 1, s.p.seed) & 1 ? 5 : 4));
  s.beam(1, w - 2, 3, 3);
}
function mason(s: Site) {
  const { w, d, l, r } = s;
  s.walls(0, 0, 6, d, 4, { wall: l.flat ? l.wall : B.BRICK, low: l.flat ? l.low : B.ASHLAR });
  const top = s.roof(0, 0, 6, d, 4, false);
  s.door(2, d - 1); s.porch(2, d); s.window(4, d - 1, 0); s.window(0, 2, 3); s.window(0, 5, 3); s.window(5, 5, 1);
  s.hearth(3, 1, 0, Math.max(top + 1, 5)); s.set(1, 0, 1, B.CRATE, 0); s.set(4, 0, 1, B.WORKBENCH, 0); s.table(1, 4, B.voxel(B.POT, r.int(1, 6))); s.chair(1, 5, 2); s.beam(1, 4, 3, 3);
  // the yard, where the noise is
  const wall = l.flat ? ROCK.slab : id('rubble_wall');
  s.box(6, -1, 0, w - 1, -1, d - 1, B.GRAVEL); s.box(6, 0, 0, w - 1, 0, 0, wall); s.box(w - 1, 0, 0, w - 1, 0, d - 2, wall);
  s.set(7, 0, 3, B.STONE_SAW, 0); s.box(8, 0, 1, 8, 1, 1, B.ASHLAR); s.set(7, 0, 1, B.BRICK); s.set(7, 1, 1, id('brick_slab')); s.set(8, 0, 5, r.pick([B.SANDSTONE, B.OCHRE, B.SLATE])); s.set(8, 0, 6, B.STONE); s.set(8, 1, 6, id('stone_slab')); s.set(6, 0, 1, B.CLAY);
  s.set(w - 1, 0, d - 1, l.trim.fence); s.set(w - 1, 1, d - 1, l.trim.fence); s.lamp(w - 1, 2, d - 1, false);
}
/** A house on the left with a yard beside it. */
function croft(s: Site, wide: number, o: { wall?: number } = {}): number {
  const { d } = s, c = wide >> 1;
  s.walls(0, 0, wide, d, 4, o);
  const top = s.roof(0, 0, wide, d, 4, false, { fill: o.wall });
  s.door(c, d - 1); s.porch(c, d, wide < 7 ? -1 : 0); s.window(1, d - 1, 0); s.window(wide - 2, d - 1, 0); s.window(0, 3, 3); s.window(wide - 1, 5, 1); if (!s.l.flat) s.window(c, d - 1, 0, 4, 1, false);
  s.beam(1, wide - 2, 3, 3);
  return Math.max(top + 1, 5);
}
function weaver(s: Site) {
  const { w, d, l } = s, top = croft(s, 7);
  s.hearth(3, 1, 0, top); s.set(1, 0, 2, B.LOOM, 1); s.set(1, 0, 4, B.LOOM, 1); s.set(1, 0, 1, B.CRATE, 0);
  s.set(5, 0, 1, B.voxel(B.WOOL, l.cloth[0]!)); s.set(5, 1, 1, B.voxel(B.WOOL, l.cloth[1]!)); s.set(5, 0, 2, B.voxel(B.WOOL, l.cloth[2]!)); s.table(5, 4, B.voxel(B.CARPET, 3)); s.rug(3, 3, 3, 5, l.cloth[2]);
  s.ring(7, 1, w - 1, d - 1, 9); s.set(10, 0, 2, B.HAY, 1); s.set(8, 0, 2, B.voxel(B.CAULDRON, 3));
}
function butcher(s: Site) {
  const { w, d, l } = s, top = croft(s, 7, l.flat ? {} : { wall: B.PLASTER });
  s.hearth(3, 1, 0, top, B.SMOKER, l.flat ? undefined : B.BRICK); s.set(4, 0, 1, B.SMOKER, 0); s.set(1, 0, 1, B.BARREL, 0); s.set(1, 1, 1, B.BARREL, 0); s.set(1, 0, 2, B.CRATE, 1);
  s.box(5, 0, 2, 5, 0, 4, l.trim.stairs, 3, 4); s.set(5, 1, 3, B.voxel(B.CARPET, 2)); s.set(1, 0, 5, B.BARREL, 1); s.box(2, -1, 2, 4, -1, 5, B.ASHLAR);
  s.ring(7, 1, w - 1, d - 1, 9); s.set(8, 0, 2, B.voxel(B.CAULDRON, 3)); s.set(10, 0, 2, B.HAY, 0);
}
function tanner(s: Site) {
  const { w, d, l, r } = s, top = croft(s, 6);
  s.hearth(2, 1, 0, top); s.set(4, 0, 1, B.CRATE, 0); s.set(1, 0, 1, B.WORKBENCH, 0); s.table(1, 4, B.voxel(B.CARPET, 2)); s.chair(1, 5, 2); s.rug(3, 3, 3, 5, 2);
  // pots under a roof of their own, and hides that hang out to dry
  s.box(6, -1, 0, w - 1, -1, d - 1, l.flat ? l.wall : B.ASHLAR); s.box(6, 0, 0, w - 1, 3, d - 1, B.AIR);
  for (const v of [0, 4]) s.box(w - 1, 0, v, w - 1, 2, v, l.frame.log); s.box(6, 3, 0, w - 1, 3, 4, l.flat ? l.wall : l.cover.slab); s.lamp(8, 2, 2);
  s.set(6, 0, 1, B.voxel(B.CAULDRON, 3)); s.set(7, 0, 0, B.voxel(B.CAULDRON, 2)); s.set(8, 0, 0, B.voxel(B.CAULDRON, 1)); s.set(6, 0, 3, B.BARREL, 1);
  for (const u of [6, 8]) { s.set(u, 0, d - 2, l.trim.fence); s.set(u, 1, d - 2, B.voxel(B.CARPET, r.pick([1, 2, 7]))); } s.set(7, 0, d - 2, l.trim.fence); s.set(7, 1, d - 2, B.voxel(B.CARPET, 2));
}
function fletcher(s: Site) {
  const { w, d, l, r } = s, c = w >> 1;
  s.walls(0, 0, w, d - 2, 4);
  s.box(0, -1, d - 2, w - 1, -1, d - 1, l.flat ? l.wall : l.trim.plank);
  const top = s.roof(0, 0, w, d, 4, true); // reaches over the porch, too
  for (const u of [0, w - 1]) s.box(u, 0, d - 1, u, 3, d - 1, l.frame.log); s.box(1, 3, d - 1, w - 2, 3, d - 1, l.trim.plank);
  s.box(0, 3, d - 2, 0, 3, d - 2, l.trim.plank); s.box(w - 1, 3, d - 2, w - 1, 3, d - 2, l.trim.plank);
  s.door(c, d - 3); s.entry = c; s.window(1, d - 3, 0, 1, 1, false); s.window(w - 2, d - 3, 0, 1, 1, false); s.window(0, 2, 3); s.window(w - 1, 2, 1);
  s.set(1, 0, d - 2, B.ARROW_BENCH, 0); s.set(w - 1, 0, d - 2, B.HAY, 0); s.lamp(c - 1, 2, d - 1);
  s.hearth(c, 1, 0, Math.max(top + 1, 5)); s.set(1, 0, 1, B.CRATE, 0); s.set(w - 2, 0, 1, B.ARROW_BENCH, 3); s.table(1, 3, B.voxel(B.POT, r.int(1, 6))); s.set(w - 2, 0, 3, B.BARREL, 3); s.beam(1, w - 2, 3, 2); s.rug(c - 1, 3, c, 4);
  s.set(w - 1, 1, d - 2, B.HAY, 0);
}
function chapel(s: Site) {
  const { w, l, r } = s, stone = l.flat ? l.wall : B.ASHLAR, c = w >> 1, n = 9;
  s.walls(0, 0, w, n, 5, { low: stone, wall: l.flat ? l.wall : r.chance(0.5) ? B.ASHLAR : B.PLASTER, every: l.flat ? 0 : 4 });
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
  s.set(c, 9, n + 1, B.BELL, 0, B.HANGS << 2);
  s.door(c, n + 3); s.porch(c, n + 4); s.window(c, n + 3, 0, 4, 2, false);
  for (const v of [2, 6]) { s.window(0, v, 3, 1, 3, false); s.window(w - 1, v, 1, 1, 3, false); }
  if (!l.flat) s.window(c, 0, 2, 3, 4, false);
  // benches, an aisle, and at its end what heals people
  for (const v of [5, 7]) for (const u of [1, 2, w - 3, w - 2]) s.chair(u, v, 2);
  s.rug(c, 3, c, n + 2, l.cloth[0]); s.box(c - 1, 0, 1, c + 1, 0, 1, stone); s.lamp(c - 1, 1, 1, false); s.lamp(c + 1, 1, 1, false); s.set(c, 1, 1, B.voxel(B.POT, r.int(1, 6)));
  s.set(1, 0, 2, B.STILL); s.set(1, 0, 1, B.CRATE, 0); s.set(w - 2, 0, 1, B.BOOKSHELF); s.set(w - 2, 0, 2, B.voxel(B.CAULDRON, 3)); s.beam(1, w - 2, 4, 4);
}
function fisher(s: Site) {
  const { w, d, l } = s, top = croft(s, 6), plank = l.trim.plank;
  s.hearth(2, 1, 0, top, B.SMOKER); s.set(4, 0, 1, B.CRATE, 0); s.set(1, 0, 1, B.BARREL, 0); s.table(1, 4); s.chair(1, 5, 2); s.rug(3, 3, 3, 5, 5);
  // a pond with a landing stage
  s.box(6, -1, 0, w - 1, -1, d - 1, plank); s.box(6, 0, 0, w - 1, 1, d - 1, B.AIR);
  for (let v = 1; v < d - 2; v++) for (let u = 7; u < w - 1; u++) { s.set(u, -1, v, B.WATER); s.set(u, -2, v, B.WATER); s.set(u, -3, v, B.SAND); }
  s.box(6, 0, 0, w - 1, 0, 0, l.trim.fence); s.box(w - 1, 0, 0, w - 1, 0, d - 1, l.trim.fence); s.lamp(w - 1, 1, d - 1, false); s.set(6, 0, 1, B.BARREL, 1); s.set(6, 1, 1, B.BARREL, 1); s.set(6, 0, d - 2, B.BARREL, 2); s.set(7, 0, 0, B.BARREL, 0);
}

// ------------------------------------------------------------------ fields and yards

/** Rows of wheat on both sides of a ditch. */
function field(s: Site) {
  const { w, d, r, l } = s, ditch = w > 10 ? [3, w - 4] : [w >> 1], edge = l.dry ? B.SANDSTONE : l.trim.plank;
  for (let v = 0; v < d; v++) for (let u = 0; u < w; u++) {
    s.box(u, 0, v, u, 2, v, B.AIR);
    if (u === 0 || v === 0 || u === w - 1 || v === d - 1) { s.set(u, -1, v, edge); continue; }
    if (ditch.includes(u)) { s.set(u, -1, v, B.WATER); s.set(u, -2, v, B.DIRT); continue; }
    const bush = l.cold && (u < 2 || u > w - 3);
    s.set(u, -2, v, B.DIRT); s.set(u, -1, v, bush ? B.TURF : B.TILLED); s.set(u, 0, v, bush ? B.voxel(B.BERRYBUSH, r.int(1, 3)) : B.voxel(B.WHEAT, Math.min(7, r.int(3, 9))));
  }
  for (const [u, v] of [[0, 0], [w - 1, d - 1]] as const) { s.set(u, 0, v, l.trim.fence); s.lamp(u, 1, v, false); }
  s.set(0, 0, d - 1, B.COMPOSTER); if (w > 10) s.set(w - 1, 0, 0, B.COMPOSTER); else s.set(w - 1, 0, 0, B.HAY, 0);
  if (w > 10) { // somebody has to keep the crows away
    const u = w >> 1, v = d >> 1;
    s.set(u, -1, v, B.DIRT); s.set(u, 0, v, l.trim.fence); s.set(u, 1, v, l.trim.fence); s.set(u - 1, 1, v, l.trim.fence); s.set(u + 1, 1, v, l.trim.fence); s.set(u, 2, v, B.HAY, 0);
  }
}
function pen(s: Site) {
  const { w, d, l, r } = s, c = w >> 1;
  s.ring(0, 0, w - 1, d - 1, c); s.entry = c;
  s.set(1, 0, 1, B.HAY, r.int(0, 1)); s.set(2, 0, 1, B.HAY, 1); if (r.chance(0.5)) s.set(1, 1, 1, B.HAY, 0); s.set(1, 0, d - 3, B.voxel(B.CAULDRON, 3));
  // shelter from the rain
  for (const [u, v] of [[w - 2, 1], [w - 5, 1], [w - 2, 4], [w - 5, 4]] as const) s.box(u, 0, v, u, 1, v, l.frame.fence);
  s.box(w - 6, 2, 0, w - 1, 2, 5, l.flat ? l.trim.slab : l.cover.slab); for (let k = 0; k < 7; k++) s.set(r.int(1, w - 2), -1, r.int(1, d - 2), l.dry ? B.SAND : k < 4 ? B.PATH : B.DIRT);
  s.lamp(w - 1, 1, d - 1, false);
}
function stable(s: Site) {
  const { w, d, l } = s, c = w >> 1, stone = l.flat ? l.wall : B.RUBBLE;
  s.box(0, -1, 0, w - 1, -1, 4, B.PATH); s.box(0, 0, 0, w - 1, 3, 4, B.AIR); s.box(0, 0, 0, w - 1, 0, 0, stone); s.box(0, 1, 0, w - 1, 2, 0, l.trim.plank);
  for (const u of [0, w - 1]) { s.box(u, 0, 1, u, 0, 4, stone); s.box(u, 1, 1, u, 2, 4, l.trim.plank); }
  for (const u of [0, c, w - 1]) for (const v of [0, 4]) s.box(u, 0, v, u, 2, v, l.frame.log); s.box(c, 0, 1, c, 0, 3, l.trim.fence); s.box(0, 3, 0, w - 1, 3, 4, l.trim.plank); s.box(1, 3, 1, w - 2, 3, 3, B.AIR);
  if (l.flat) s.box(0, 3, 0, w - 1, 3, 4, l.wall); else s.gable(0, 0, w, 5, 3, true, { fill: l.trim.plank });
  for (const u of [1, w - 2]) { s.set(u, 0, 1, B.HAY, 0); s.set(u, 1, 1, B.HAY, 1); } s.set(c - 1, 0, 1, B.voxel(B.CAULDRON, 3)); s.set(c + 1, 0, 1, B.voxel(B.CAULDRON, 3)); s.set(2, 0, 1, B.CRATE, 0); s.lamp(c - 2, 2, 4); s.lamp(c + 2, 2, 4);
  s.box(c - 3, 3, 4, c + 3, 3, 4, l.flat ? l.wall : l.trim.plank);
  // a yard in which they can stretch their legs
  s.ring(0, 5, w - 1, d - 1, c); s.entry = c; s.box(1, 0, 5, w - 2, 0, 5, B.AIR); s.box(1, -1, 5, w - 2, -1, d - 2, l.dry ? B.SAND : B.TURF); s.box(c - 1, -1, 5, c + 1, -1, d - 1, B.PATH);
}
function stall(s: Site) {
  const { l, r } = s, a = r.pick(l.cloth), goods = [B.voxel(B.POT, r.int(1, 6)), B.voxel(B.POT, r.int(7, 11)), B.CAKE, B.voxel(B.CARPET, a), B.voxel(B.LANTERN, 0)];
  for (const u of [0, 4]) for (const v of [0, 3]) s.box(u, 0, v, u, 2, v, l.trim.fence);
  for (let v = 0; v < 4; v++) for (let u = 0; u < 5; u++) s.set(u, 3, v, B.voxel(B.WOOL, u % 2 ? 0 : a));
  for (let u = 1; u < 4; u++) { s.set(u, 0, 3, l.trim.stairs, 0, 4); s.set(u, 1, 3, goods.splice(r.int(0, goods.length - 1), 1)[0]!); }
  s.set(1, 0, 0, B.BARREL, 0); s.set(3, 0, 0, B.CRATE, 0); s.box(0, -1, 0, 4, -1, 3, l.dry ? B.SANDSTONE : B.PATH);
}
/** A tree somebody planted, and a bench under it. */
function grove(s: Site) {
  const { l, r } = s;
  if (l.dry) { // water, and what grows beside it
    for (let v = 1; v < 4; v++) for (let u = 1; u < 4; u++) { s.set(u, -1, v, B.WATER); s.set(u, -2, v, B.SAND); }
    for (const [u, v] of [[0, 1], [0, 2], [4, 3], [1, 0], [3, 4]] as const) { s.set(u, -1, v, B.SAND); s.set(u, 0, v, B.REED); if (r.chance(0.6)) { s.set(u, 0, v, B.voxel(B.REED, 0)); s.set(u, 1, v, B.REED); } }
    return;
  }
  s.tree(2, 2, l.tree, false);
  s.chair(2, 4, 0); for (const [u, v] of [[0, 1], [4, 2], [1, 0], [3, 0], [0, 3], [4, 4]] as const) s.flowers(u, v, 0.8);
  if (r.chance(0.25)) s.set(4, 0, 1, B.HIVE, 0);
}
function stack(s: Site) {
  const { r, l } = s;
  switch (r.int(0, 2)) {
    case 0: s.set(0, 0, 0, B.HAY, 1); s.set(1, 0, 0, B.HAY, 1); s.set(0, 0, 1, B.HAY, 1); s.set(1, 0, 1, B.HAY, 0); s.set(0, 1, 0, B.HAY, 0); s.set(2, 0, 0, B.HAY, 0); if (r.chance(0.5)) s.set(1, 1, 0, B.HAY, 1); break;
    case 1: s.box(0, 0, 0, 2, 0, 1, l.frame.log); s.box(0, 1, 0, 1, 1, 0, l.frame.log); s.set(3, 0, 1, B.WORKBENCH, 0); s.set(3, 0, 0, l.trim.plank); break; // wood for the winter
    default: s.set(0, 0, 0, B.BARREL, 0); s.set(1, 0, 0, B.BARREL, 1); s.set(0, 1, 0, B.voxel(B.BARREL, 2)); s.set(2, 0, 1, B.COMPOSTER); s.set(0, 0, 1, B.voxel(B.BARREL, 2)); s.set(3, 0, 0, B.HAY, 0);
  }
}
/** Flowers between low hedges. */
function garden(s: Site) {
  const { w, d, l, r } = s, hedge = B.voxel([B.OAK_LEAVES, B.BIRCH_LEAVES, B.PINE_LEAVES, B.BLOSSOM_LEAVES, B.MAPLE_LEAVES, B.OAK_LEAVES][l.tree]!, 1), c = w >> 1;
  if (l.dry) { for (let v = 0; v < d; v++) for (let u = 0; u < w; u++) { s.set(u, -1, v, B.SAND); if (r.chance(0.16)) { s.set(u, 0, v, B.CACTUS); if (r.chance(0.5)) s.set(u, 1, v, B.CACTUS); } else if (r.chance(0.2)) s.set(u, 0, v, B.DRYGRASS); } return; }
  for (let v = 0; v < d; v++) for (let u = 0; u < w; u++) {
    const edge = u === 0 || v === 0 || u === w - 1 || v === d - 1;
    if (u === c) { s.set(u, -1, v, B.PATH); if (v === 0) s.set(u, 0, v, hedge); continue; }
    s.set(u, -1, v, B.TURF);
    if (edge) s.set(u, 0, v, hedge); else s.flowers(u, v, 0.85);
  }
  s.chair(c, 1, 0);
}

// ------------------------------------------------------------------ where people meet

function square(s: Site, v: Village) {
  const { l, r, p } = s, style = STYLES[v.biome] ?? HILL, C = 7, stone = l.flat ? B.SANDSTONE : B.ASHLAR, slab = l.flat ? ROCK.slab : id('ashlar_slab'), kind = r.int(0, 3);
  for (let j = 0; j < 15; j++) for (let i = 0; i < 15; i++) {
    const q = Math.hypot(i - C, j - C), dice = hash3(i, 1, j, p.seed) & 255;
    if (q < 4.6 ? dice < 246 : q < 7.4 && dice < 205) s.set(i, -1, j, q > 3.6 && q < 4.7 ? stone : dice % 11 === 0 ? style.grit : style.pave);
  }
  for (const [i, j] of [[2, 2], [12, 2], [2, 12], [12, 12]] as const) { s.box(i, 0, j, i, 1, j, l.trim.fence); s.lamp(i, 2, j, false); }
  for (const [i, j, to] of [[4, 1, 0], [10, 1, 0], [13, 5, 3], [1, 9, 1]] as const) if (r.chance(0.7)) { s.chair(i, j, to); s.chair(i + (to & 1 ? 0 : 1), j + (to & 1 ? 1 : 0), to); }
  if (kind === 0) { // a well under a roof
    for (let j = 5; j <= 9; j++) for (let i = 5; i <= 9; i++) { const rim = i === 5 || j === 5 || i === 9 || j === 9; if (rim) { s.set(i, -1, j, stone); s.set(i, 0, j, l.flat ? stone : B.RUBBLE); } else for (let k = 1; k < 5; k++) s.set(i, -k, j, B.WATER); }
    for (const i of [5, 9]) for (const j of [5, 9]) s.box(i, 1, j, i, 2, j, l.trim.fence);
    if (l.flat) s.box(5, 3, 5, 9, 3, 9, ROCK.slab); else for (let k = 0; k < 3; k++) for (let j = 4 + k; j <= 10 - k; j++) for (let i = 4 + k; i <= 10 - k; i++) { const ev = j === 4 + k ? 2 : j === 10 - k ? 0 : -1, eu = i === 4 + k ? 3 : i === 10 - k ? 1 : -1; if (ev >= 0) s.set(i, 3 + k, j, l.cover.stairs, ev); else if (eu >= 0) s.set(i, 3 + k, j, l.cover.stairs, eu); else s.set(i, 3 + k, j, k < 2 ? l.trim.plank : l.cover.full); }
    if (!l.flat) s.set(7, 6, 7, l.cover.slab); s.lamp(7, 2, 7);
  } else if (kind === 1) { // water runs over the top of a pillar into a basin
    for (let j = 4; j <= 10; j++) for (let i = 4; i <= 10; i++) { const a = Math.abs(i - C), b = Math.abs(j - C); if (a + b > 5) continue; s.set(i, -1, j, stone); s.set(i, 0, j, a === 3 || b === 3 || a + b === 5 ? stone : B.WATER); }
    s.box(C, 0, C, C, 2, C, stone); s.set(C, 3, C, B.WATER);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { s.set(C + a, 3, C + b, B.voxel(B.WATER, 1)); for (const k of [2, 1]) s.set(C + a, k, C + b, B.voxel(B.WATER, 8)); }
  } else if (kind === 2) { // steps with a light on top, seen from every street
    s.box(5, 0, 5, 9, 0, 9, slab); s.box(6, 0, 6, 8, 0, 8, stone); s.box(C, 1, C, C, 2, C, stone); s.set(C, 3, C, stone); s.box(6, 3, C, 8, 3, C, l.trim.fence); s.box(C, 3, 6, C, 3, 8, l.trim.fence); s.set(C, 3, C, stone);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) s.lamp(C + a, 2, C + b); s.lamp(C, 4, C, false);
    for (const [i, j] of [[3, 4], [11, 9]] as const) { s.set(i, 0, j, B.HAY, 0); s.set(i, 0, j + 1, B.BARREL, 0); }
  } else { // older than the village
    for (let j = 5; j <= 9; j++) for (let i = 5; i <= 9; i++) { const rim = Math.max(Math.abs(i - C), Math.abs(j - C)) === 2; s.set(i, -1, j, B.TURF); if (rim) s.set(i, 0, j, slab); else if (i !== C || j !== C) { s.set(i, 0, j, l.dry ? B.SAND : B.TURF); if (r.chance(0.6)) { const k = r.int(0, 5); s.set(i, 1, j, l.dry ? B.DRYGRASS : B.voxel(B.FLOWER, k)); } } }
    if (l.dry) { s.set(C, 0, C, B.SAND); s.box(C, 1, C, C, 3, C, B.CACTUS); } else s.tree(C, C, l.tree === TreeKind.Pine ? TreeKind.Pine : l.tree, true);
  }
  // the bell, where everybody can hear it
  s.set(C, -1, 12, stone); s.set(C - 1, -1, 12, stone); s.set(C + 1, -1, 12, stone); s.set(C, 0, 12, B.BELL, 0);
}

const BUILD: Record<HouseKind, (s: Site, v: Village) => void> = { square, cot, house, hall, smithy, library, mapper, mason, weaver, butcher, tanner, fletcher, chapel, fisher, farm: field, field, pen, stable, stall, grove, stack, garden };
/** Those that grow into whatever is there have to come last. */
const LATE = new Set<HouseKind>(['grove']);

/** What lies in the streets, with the dice of a place. */
export const paved = (v: Village, dice: number): number => { const s = STYLES[v.biome] ?? HILL; return dice % 9 === 0 ? s.grit : s.pave; };
/** Goes along the streets: every block of them, how high they are there, and the dice of the place. */
export function paving(v: Village, each: (x: number, z: number, h: number, dice: number) => void) {
  for (const w of v.ways) for (let s = 0; s < w.h.length; s++) {
    const [mx, mz] = middle(w, s);
    for (let q = -1; q <= 1; q++) { const x = mx + (w.dx ? 0 : q), z = mz + (w.dx ? q : 0), dice = hash3(x, 2, z, v.seed) & 255; if (q === 0 ? dice > 6 : dice > 34) each(x, z, w.h[s]!, dice); }
  }
}
/** Builds one house, block by block. `walk` hears about the way from its door to the street. Returns whether there is one. */
export function raise(v: Village, p: Plot, out: Put, get: Get = () => B.AIR, walk?: (x: number, z: number, dice: number) => void): boolean {
  const s = new Site(v, p, out, get);
  BUILD[p.kind](s, v);
  if (walk && s.entry >= 0) for (let k = 0; k < 9; k++) {
    const [x, z] = s.at(s.entry, s.d + k);
    if (v.ways.some((w) => { const a = w.dx ? (x - w.x) * w.dx : (z - w.z) * w.dz; if (a < 0 || a >= w.h.length) return false; const [mx, mz] = middle(w, a); return Math.abs(w.dx ? z - mz : x - mx) < 2; }) || v.plots.some((o) => o !== p && onPlot(o, x, z))) break;
    walk(x, z, k ? hash3(x, 2, z, v.seed) & 255 : 1);
  }
  return s.entry >= 0;
}

/** Builds the part of a village that falls into a chunk. */
export function placeVillage(v: Village, cx: number, cz: number, blocks: Uint16Array) {
  const X0 = cx * 32, Z0 = cz * 32, style = STYLES[v.biome] ?? HILL;
  const put: Put = (x, y, z, b) => { const px = x - X0, pz = z - Z0; if (px >= 0 && pz >= 0 && px < 32 && pz < 32 && y > 0 && y < WORLD_H) blocks[(((pz << 5) | px) << 8) | y] = b; };
  const get: Get = (x, y, z) => { const px = x - X0, pz = z - Z0; return px >= 0 && pz >= 0 && px < 32 && pz < 32 && y > 0 && y < WORLD_H ? blocks[(((pz << 5) | px) << 8) | y]! : B.STONE; };
  const mine = (x: number, z: number) => x >= X0 && z >= Z0 && x < X0 + 32 && z < Z0 + 32;
  /** The highest solid block that is not above this height. */
  const ground = (x: number, z: number, y: number) => { let k = Math.min(WORLD_H - 2, y); while (k > 2 && !B.SOLID[get(x, k, z) & 255]) k--; return k; };
  const tread = (x: number, z: number, y: number, dice: number) => {
    const k = ground(x, z, y), g = get(x, k, z) & 255;
    if (g === B.WATER || g === B.ICE) return;
    put(x, k, z, paved(v, dice));
    if (get(x, k + 1, z)) put(x, k + 1, z, B.AIR);
  };
  /** The street may be higher than a door or lower. Nobody has to climb there, or bump their head on the little roof: the first step comes one block before it, and the next one after that. */
  const steps = (p: Plot) => {
    for (let k = 1; k < 4; k++) {
      const [x, z] = spot(p, entry(p), p.d + k);
      if (!mine(x, z)) continue;
      const g = ground(x, z, p.y + 5), to = Math.max(p.y - 1 - k, Math.min(p.y - 2 + k, g));
      if (to === g || (get(x, g, z) & 255) === B.WATER) continue;
      for (let y = g; y > to; y--) put(x, y, z, B.AIR);
      for (let y = g; y < to; y++) put(x, y, z, style.flat ? B.SANDSTONE : B.DIRT);
      put(x, to, z, style.pave);
    }
  };
  paving(v, (x, z, h, dice) => { if (mine(x, z)) tread(x, z, Math.ceil(h) + 4, dice); });
  const near = (p: Plot, by: number) => { const [w, d] = extent(p); return p.x - by < X0 + 32 && p.z - by < Z0 + 32 && p.x + w + by > X0 && p.z + d + by > Z0; };
  for (const late of [false, true]) for (const p of v.plots) {
    if (LATE.has(p.kind) === late && near(p, 9) && raise(v, p, put, get, (x, z, dice) => { if (mine(x, z)) tread(x, z, p.y, dice); })) steps(p);
  }
  if (!v.lost) for (const { x, y, z } of v.lamps) if (mine(x, z)) { // lights along the streets
    const k = ground(x, z, y + 3), post = style.flat ? id('rubble_wall') : style.trim.fence;
    if (B.KIND[get(x, k, z) & 255] === 4) continue;
    put(x, k + 1, z, post); put(x, k + 2, z, style.trim.fence); put(x, k + 3, z, B.LANTERN);
  }
}

/** Every block of a house that somebody might look for, where it was when the house was new: beds, crates, tools, doors and bells. */
export interface Thing { x: number; y: number; z: number; v: number }
const NOTED = new Set<number>([B.BED, B.CRATE, B.BARREL, B.BELL, B.STILL, B.LECTERN, B.LOOM, B.ARROW_BENCH, B.TOOL_BENCH, B.MAP_TABLE, B.STONE_SAW, B.CAULDRON, B.COMPOSTER, B.ANVIL, B.FORGE, B.SMOKER, B.WHETSTONE, B.HIVE, ...B.DOORS, ...B.GATES]);
const known = new WeakMap<Plot, Thing[]>();
export function things(v: Village, p: Plot): Thing[] {
  let list = known.get(p);
  if (!list) {
    const all = new Map<string, Thing>();
    raise(v, p, (x, y, z, b) => { const k = `${x},${y},${z}`; if (NOTED.has(b & 255)) all.set(k, { x, y, z, v: b }); else all.delete(k); });
    known.set(p, (list = [...all.values()]));
  }
  return list;
}
