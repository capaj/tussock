import { hash3, Rng } from '../core/math.ts';
import * as B from '../world/blocks.ts';
import { homesteadAt } from '../world/gen/structures.ts';
import { NETHER, realmOf } from '../world/realms.ts';
import { WORLD_H } from '../world/gen/terrain.ts';
import { growTree, treeShape, type TreeKindId } from '../world/gen/trees.ts';
import type { Chunk } from '../world/world.ts';
import { SHELLS, clean, newKiln, portion, stow, type KilnState, type Slot, type Stack } from './inventory.ts';
import { Cages } from './cages.ts';
import { Circuits, type CircuitSave } from './circuits.ts';
import { Hives, type HiveSave } from './hives.ts';
import { hoardAt, stocked } from './loot.ts';
import { helixStockAt } from './helix_stock.ts';
import { Gates, type GateSave } from './gates.ts';
import { Waystones, type StoneSave } from './waystones.ts';
import { SKULL, bakeTime, bakes, hangs, item, lesson, rots, smelted } from './items.ts';
import { BREW_TICKS, PER_COAL, brewed } from './potions.ts';
import { draw, engraved, inscribed } from './runes.ts';
import { Machines } from './machines.ts';
import { NOTED, Posts } from './posts.ts';
import { FACING, SIDES, pos, unX, unY, unZ } from './places.ts';
import { stands } from './furnish.ts';
import { submergedCell } from './physics.ts';
import { PIECE, ID, type PieceKey } from '../world/furniture.ts';
import type { Person, Stage } from './stage.ts';
import { RAIN } from './weather.ts';

export { FACING, pos };

const SIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const AROUND = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
/** Blocks about which somebody wants to know as soon as they come up with a piece of the world: homes of bees, spawners, and what villages are made of. */
const KEPT = new Uint8Array(256);
for (const id of [...B.HOMES, B.BARS, ...NOTED]) KEPT[id] = 1;
const SOIL = new Set([B.TURF, B.DIRT, B.SNOWTURF, B.LITTER, B.MOSS, B.TILLED]);
const SAND = new Set([B.SAND, B.REDSAND]);
/** What a stem bears once it is grown. */
const FRUIT: Partial<Record<B.Crop, number>> = { pumpkin_stem: B.PUMPKIN, melon_stem: B.MELON };

export interface SimSave { time: number; crates: [number, Slot[]][]; kilns: [number, KilnState][]; circuits?: CircuitSave; signs?: [number, string][]; fires?: [number, Roast[]][]; hives?: HiveSave; shown?: [number, Slot[]][]; packed?: [string, Slot[]][]; stones?: StoneSave; gates?: GateSave }
/** Everything one can look into. Those on wheels go by their number instead of a place. */
export type BoxKind = 'crate' | 'kiln' | 'dispenser' | 'dropper' | 'hopper' | 'crate_cart' | 'hopper_cart' | 'crate_boat' | 'packs' | 'barrel' | 'forge' | 'smoker' | 'still' | 'fridge' | Cupboard;
/** Furniture with something inside. */
export type Cupboard = Extract<PieceKey, 'desk' | 'nightstand' | 'cabinet' | 'drawers' | 'wardrobe' | 'wall_cupboard' | 'counter' | 'icebox' | 'stove'>;
export const CUPBOARDS = ['desk', 'nightstand', 'cabinet', 'drawers', 'wardrobe', 'wall_cupboard', 'counter', 'icebox', 'stove'] as const satisfies readonly Cupboard[];
export const BOXES: Record<BoxKind, number> = { crate: B.CRATE, kiln: B.KILN, dispenser: B.DISPENSER, dropper: B.DROPPER, hopper: B.HOPPER, crate_cart: -1, hopper_cart: -1, crate_boat: -1, packs: -1, barrel: B.BARREL, forge: B.FORGE, smoker: B.SMOKER, still: B.STILL, fridge: B.MODERN_TALL, ...(Object.fromEntries(CUPBOARDS.map((k) => [k, ID[k]!])) as Record<Cupboard, number>) };
/** Slots of an alembic: three vials, what is stirred in, and the coal. */
export const STIR = 3, HEAT = 4;
/** Which window belongs to a vehicle that carries things. */
export const hold = (ride: string): BoxKind => (ride.endsWith('_boat') ? 'crate_boat' : (ride as BoxKind));
/** Longest text a sign takes: four lines. */
export const LINES = 4, WIDTH = 16;
export const wording = (t: string) => t.replace(/[^\P{C}\n]/gu, '').split('\n').slice(0, LINES).map((l) => l.slice(0, WIDTH).trimEnd()).join('\n').trimEnd();
/** Something that hangs over a campfire. */
export interface Roast { key: string; left: number }

const { shell } = B;

/** The upper half of a wardrobe has nothing in it; everything is in the lower one. */
const upper = (v: number) => B.TALL.has(v & 255) && ((v >> 8) & 8) !== 0;

/** Everything that happens to blocks on their own: gravity, water, growth, kilns. */
export class Sim {
  readonly crates = new Map<number, Slot[]>();
  readonly kilns = new Map<number, KilnState>();
  /** What is written on signs, and what roasts over campfires. */
  readonly signs = new Map<number, string>();
  readonly fires = new Map<number, Roast[]>();
  /** What is on show: on plates and shelves, behind glass and on the wall. */
  readonly shown = new Map<number, Slot[]>();
  /** What is in the shulker boxes that somebody carries about, by what is written on them. */
  readonly packed = new Map<string, Slot[]>();
  readonly machines: Machines;
  readonly circuits: Circuits;
  readonly hives: Hives;
  readonly stones: Waystones;
  readonly gates: Gates;
  readonly cages: Cages;
  readonly posts: Posts;
  private readonly game: Stage;
  private dirty: number[] = [];
  private readonly due = new Map<number, number[]>();
  private readonly waiting = new Map<number, number>();
  private now = 0;

  constructor(game: Stage) { this.game = game; this.machines = new Machines(game, this); this.circuits = new Circuits(game, this.machines); this.hives = new Hives(game); this.stones = new Waystones(game); this.gates = new Gates(game); this.cages = new Cages(game); this.posts = new Posts(game); }

  // -------------------------------------------------------------- reacting to change

  /** Called for every block that changes. */
  changed(x: number, y: number, z: number, now: number, before: number) {
    for (const [dx, dy, dz] of AROUND) this.dirty.push(x + dx, y + dy, z + dz);
    const was = before & 255, is = now & 255;
    this.circuits.touch(x, y, z, now, before);
    this.hives.changed(x, y, z, now, before);
    this.stones.changed(x, y, z, now, before);
    this.gates.changed(x, y, z, now, before);
    this.cages.changed(x, y, z, now, before);
    this.posts.changed(x, y, z, now, before);
    if (was !== is || (was === B.MODERN_TALL && (before >> 12) !== (now >> 12))) {
      if (B.roomOf(before) && !upper(before)) { const box = shell(before); if (box) this.pack(x, y, z, box); else this.spillCrate(x, y, z, before); }
    }
    if (was !== is) {
      if (PIECE[was]?.show) { const l = this.shown.get(pos(x, y, z)); if (l) { this.shown.delete(pos(x, y, z)); this.scatter(x, y, z, l); this.game.exhibited(x, y, z); } }
      if (was === B.SIGN) this.signs.delete(pos(x, y, z));
      if (was === B.CAMPFIRE) { const l = this.fires.get(pos(x, y, z)); this.fires.delete(pos(x, y, z)); if (l) this.scatter(x, y, z, l.map((r) => ({ key: r.key, n: 1 }))); }
      if (B.HEARTHS.has(was)) { const k = this.kilns.get(pos(x, y, z)); this.kilns.delete(pos(x, y, z)); if (k) { this.scatter(x, y, z, k.slots); if (k.xp) this.game.things.shed(x + 0.5, y + 0.4, z + 0.5, portion(k.xp, this.game.rng.next())); } }
      if (B.TREE_TRUNKS.has(was) && !B.TREE_TRUNKS.has(is)) this.felled(x, y, z);
    }
  }
  private spillCrate(x: number, y: number, z: number, before: number) {
    const k = pos(x, y, z), c = this.crates.get(k) ?? this.loot(x, y, z, before);
    this.crates.delete(k);
    this.scatter(x, y, z, c);
  }
  /** A shulker box comes along with everything that is in it. */
  private pack(x: number, y: number, z: number, key: string) {
    const k = pos(x, y, z), c = this.crates.get(k), full = !!c?.some(Boolean), r = this.game.rng;
    this.crates.delete(k);
    if (!full && this.game.creative) return;
    const no = Array.from({ length: 10 }, () => r.int(0, 35).toString(36)).join('');
    if (full) this.packed.set(no, c!);
    this.scatter(x, y, z, [full ? inscribed({ key, n: 1 }, { pack: no }) : { key, n: 1 }]);
  }
  /** And once it stands somewhere again, they are in there. */
  unpack(x: number, y: number, z: number, no: string): boolean {
    const c = this.packed.get(no);
    if (!c || !shell(this.game.get(x, y, z)) || this.crate(x, y, z).some(Boolean)) return false;
    this.packed.delete(no);
    this.crates.set(pos(x, y, z), c);
    return true;
  }
  private scatter(x: number, y: number, z: number, slots: Slot[]) { for (const s of slots) if (s) this.game.things.drop(x + 0.5, y + 0.4, z + 0.5, s); }

  private schedule(x: number, y: number, z: number, delay: number) {
    const k = pos(x, y, z), at = this.now + delay, old = this.waiting.get(k);
    if (old !== undefined && old <= at) return;
    this.waiting.set(k, at);
    const l = this.due.get(at);
    if (l) l.push(k); else this.due.set(at, [k]);
  }

  /** A piece of the world has come up. */
  arrive(c: Chunk) {
    this.circuits.arrive(c);
    for (let o = 0; o < 1024; o++) for (let i = o << 8, end = i + c.maxY; i <= end; i++) {
      const v = c.at(i);
      if (!KEPT[v & 255]) continue;
      const k = pos((c.cx << 5) + (o & 31), i & 255, (c.cz << 5) + (o >> 5));
      if (B.HOMES.has(v & 255)) this.hives.found(k); else if (B.caged(v) >= 0) this.cages.found(k); else this.posts.found(k, v);
    }
    this.stones.arrive(c);
  }

  tick() {
    this.now++;
    const g = this.game;
    // what the last changes set in motion
    if (this.dirty.length) {
      const d = this.dirty;
      this.dirty = [];
      const seen = new Set<number>();
      for (let i = 0; i < d.length; i += 3) { const k = pos(d[i]!, d[i + 1]!, d[i + 2]!); if (!seen.has(k)) { seen.add(k); this.check(d[i]!, d[i + 1]!, d[i + 2]!); } }
    }
    const list = this.due.get(this.now);
    if (list) {
      this.due.delete(this.now);
      for (const k of list) if (this.waiting.get(k) === this.now) { this.waiting.delete(k); this.act(unX(k), unY(k), unZ(k)); }
    }
    this.circuits.tick();
    this.hives.tick();
    this.stones.tick();
    this.gates.tick();
    this.cages.tick();
    this.posts.tick();
    this.grow();
    this.cook();
    this.roast();
    if (this.decay.length && g.tick % 4 === 0) this.shed();
  }

  /** Does this block still have what holds it up? */
  supported(x: number, y: number, z: number, v: number): boolean {
    const g = this.game, id = v & 255, s = v >> 8, below = g.get(x, y - 1, z), bid = below & 255;
    if (PIECE[id]) return stands(g.get, x, y, z, v, false, (a, b) => g.world.loaded(a, b));
    const wall = (d: number) => { const [dx, dy, dz] = SIDES[d]!, m = g.get(x + dx, y + dy, z + dz), n = m & 255; return B.OPAQUE[n] === 1 || n === B.GLASS || n === B.BLAST_KEG || n === B.RESIN_BLOCK || B.caged(m) >= 0; };
    const top = B.OPAQUE[bid] || B.caged(below) >= 0 || B.FENCES.has(bid) || B.WALLS.has(bid) || bid === B.GLASS || B.STAIRS.includes(bid) || B.SLABS.includes(bid) || bid === B.WORKBENCH || B.KILNS.has(bid) || bid === B.RUNE_TABLE || bid === B.ANVIL || bid === B.HOPPER || bid === B.RESIN_BLOCK || bid === B.BLAST_KEG || bid === B.GOURD || ((bid === B.PISTON || bid === B.STICKY_PISTON) && (below >> 8) !== 10) || (bid === B.PISTON_HEAD && ((below >> 8) & 7) === 2);
    const low = bid === B.WORKBENCH && B.stationOf(below) === 'stonecutter'; // half a block high: only what comes down onto its table may stand on it
    const board = bid === B.CRATE || (!!PIECE[bid] && B.SOLID[bid] === 1); // small things settle on whatever is there
    if (id === B.WAYSTONE) return (g.get(x, s & 8 ? y - 1 : y + 1, z) & 255) === id; // far too heavy to need anything below
    if (B.TALL.has(id)) return s & 8 ? bid === id : B.SOLID[bid] === 1 && (g.get(x, y + 1, z) & 255) === id;
    switch (id) {
      case B.TORCH: {
        if (s === 0) return !!top || board;
        const [fx, fz] = FACING[(s - 1) & 3]!, n = g.get(x - fx, y, z - fz);
        return B.OPAQUE[n & 255] === 1 || (n & 255) === B.GLASS || B.caged(n) >= 0;
      }
      case B.LADDER: { const [fx, fz] = FACING[s & 3]!; return B.OPAQUE[g.get(x - fx, y, z - fz) & 255] === 1; }
      case B.LANTERN: { const a = g.get(x, y + 1, z) & 255; return s & 1 ? B.SOLID[a] === 1 : B.SOLID[bid] === 1; }
      case B.THRUM_TORCH: return (s & 7) === 0 ? !!top || board : wall([5, 1, 4, 0][((s & 7) - 1) & 3]!);
      case B.LEVER: case B.STONE_BUTTON: case B.WOOD_BUTTON: return (s & 7) === 2 ? !!top || bid === B.CRATE : wall((s & 7) ^ 1);
      case B.DUST: case B.REPEATER: case B.COMPARATOR: case B.RAIL: case B.DRIVE_RAIL: case B.SENSOR_RAIL: case B.TRIGGER_RAIL: return !!top && !low;
      case B.STONE_PLATE: case B.WOOD_PLATE: case B.COPPER_PLATE: case B.IRON_PLATE: return (!!top && !low) || bid === B.CRATE;
      case B.CARPET: case B.CAMPFIRE: return bid !== 0 && B.KIND[bid] !== 4;
      case B.SIGN: { if (!(s & 16)) return B.SOLID[bid] === 1; const [fx, fz] = FACING[s & 3]!; return B.SOLID[g.get(x - fx, y, z - fz) & 255] === 1; }
      case B.PISTON: case B.STICKY_PISTON: { if (!(s & 8) || this.circuits.moves.has(pos(x, y, z))) return true; const [dx, dy, dz] = SIDES[s & 7]!, n = g.get(x + dx, y + dy, z + dz), nid = n & 255; return nid === B.MOVING || (nid === B.PISTON_HEAD && ((n >> 8) & 7) === (s & 7)); }
      case B.PISTON_HEAD: { const [dx, dy, dz] = SIDES[s & 7]!, n = g.get(x - dx, y - dy, z - dz), nid = n & 255; return (nid === B.PISTON || nid === B.STICKY_PISTON) && ((n >> 8) & 15) === ((s & 7) | 8); }
      case B.BED: { const [fx, fz] = FACING[s & 3]!, k = s & 4 ? -1 : 1; return (g.get(x + fx * k, y, z + fz * k) & 255) === B.BED; }
      case B.WHEAT: switch (B.cropOf(v)) {
        case 'cocoa': { const [fx, fz] = FACING[s >> 6]!; return !g.world.loaded(x - fx, z - fz) || B.TREE_TRUNKS.has(g.get(x - fx, y, z - fz) & 255); }
        case 'nether_wart': return below === B.SOUL_SAND; // not on soul soil
        default: return bid === B.TILLED;
      }
      case B.REED: return bid === B.REED || ((SOIL.has(bid) || SAND.has(bid) || bid === B.CLAY || bid === B.GRAVEL) && (g.get(x, y, z) & 255) === B.REED);
      case B.CACTUS: return bid === B.CACTUS || SAND.has(bid);
      case B.MUSHROOM: return B.OPAQUE[bid] === 1;
      case B.SEAGRASS: case B.CORAL: return B.OPAQUE[bid] === 1 && !B.IS_LEAF[bid] && submergedCell(g.get, x, y, z);
      case B.KELP: return (bid === B.KELP || (B.OPAQUE[bid] === 1 && !B.IS_LEAF[bid])) && submergedCell(g.get, x, y, z);
      case B.CHORUS_PLANT: return bid === B.END_STONE || bid === B.CHORUS_PLANT || SIDE.some(([dx, dz]) => { const n = g.get(x + dx, y, z + dz) & 255, u = g.get(x + dx, y - 1, z + dz) & 255; return n === B.CHORUS_PLANT && (u === B.CHORUS_PLANT || u === B.END_STONE); });
      case B.END_CRYSTAL: return bid === B.OBSIDIAN || bid === B.ROOTROCK;
      case B.DRYGRASS: return SAND.has(bid) || SOIL.has(bid) || bid === B.REDROCK || bid === B.OCHRE;
      case B.SNOW_LAYER: return (!!top && !low) || !!B.IS_LEAF[bid];
      case B.CAKE: return B.SOLID[bid] === 1;
      case B.GLOWCRYSTAL: { if (s > 7 && s & 4) { const [fx, fz] = FACING[s & 3]!; return B.SOLID[g.get(x - fx, y, z - fz) & 255] === 1; } return (s > 0 && s < 8) || B.SOLID[bid] === 1; } // rods need nothing to hold on to
      default: return B.KIND[id] === 3 ? SOIL.has(bid) || SAND.has(bid) || bid === B.CLAY : true;
    }
  }

  private check(x: number, y: number, z: number) {
    const g = this.game, v = g.get(x, y, z), id = v & 255;
    if (!v || !g.world.loaded(x, z)) return;
    const b = B.BLOCKS[id]!;
    if (id === B.WATER) { if (realmOf(x) === NETHER) this.boil(x, y, z); else this.schedule(x, y, z, 5); }
    else if (B.UNDERWATER[id]) {
      if (realmOf(x) === NETHER) { g.breakBlock(x, y, z, { drops: true, quiet: true }); this.boil(x, y, z); }
      else if (!this.supported(x, y, z, v)) g.breakBlock(x, y, z, { drops: true });
      else {
        if (id === B.KELP) {
          const ends = ((g.get(x, y + 1, z) & 255) === B.KELP ? 0 : 1) | ((g.get(x, y - 1, z) & 255) === B.KELP ? 0 : 2) | ((v >> 8) & 4);
          if (ends !== v >> 8) g.world.set(x, y, z, B.voxel(B.KELP, ends));
        }
        if ((y > 0 && this.open(g.get(x, y - 1, z), B.WATER)) || SIDE.some(([dx, dz]) => this.open(g.get(x + dx, y, z + dz), B.WATER))) this.schedule(x, y, z, 5);
      }
    }
    else if (id === B.REED && this.supported(x, y, z, v)) { const ends = ((g.get(x, y + 1, z) & 255) === B.REED ? 0 : 1) | ((g.get(x, y - 1, z) & 255) === B.REED ? 0 : 2); if (ends !== v >> 8) g.world.set(x, y, z, B.voxel(B.REED, ends)); }
    else if (id === B.MAGMA) { if (!this.quench(x, y, z, v)) this.schedule(x, y, z, realmOf(x) === NETHER ? 7 : 20); }
    else if (b.falls) this.schedule(x, y, z, 2);
    else if (id === B.COMPOSTER) { if (v >> 8 === 7) this.schedule(x, y, z, 20); }
    else if ((id === B.TILLED || id === B.PATH) && (B.OPAQUE[g.get(x, y + 1, z) & 255] || (g.get(x, y + 1, z) & 255) === B.GOURD)) g.world.set(x, y, z, B.DIRT);
    else if (B.bears(v) >= 0 && this.supported(x, y, z, v)) { // the fruit has been taken, or has got a face: the stem stands up again
      const [fx, fz] = FACING[B.bears(v)]!;
      if (g.world.loaded(x + fx, z + fz) && g.get(x + fx, y, z + fz) !== FRUIT[B.cropOf(v)!]) g.world.set(x, y, z, B.crop(B.cropOf(v)!, 7));
    }
    else if ((b.kind === 'plant' || b.kind === 'model') && !this.supported(x, y, z, v)) g.breakBlock(x, y, z, { drops: true, quiet: B.HALVED.has(id) || id === B.PISTON_HEAD });
  }

  /** A scheduled moment has come for this block. */
  private act(x: number, y: number, z: number) {
    const g = this.game, v = g.get(x, y, z), id = v & 255;
    if (!g.world.loaded(x, z)) return;
    if (B.BLOCKS[id]!.falls) {
      if (y > 0 && this.passable(g.get(x, y - 1, z))) { g.world.set(x, y, z, B.AIR); g.things.fall(x, y, z, v); }
    } else if (B.KIND[id] === 4) this.flow(x, y, z, v);
    else if (B.UNDERWATER[id]) this.flow(x, y, z, B.WATER);
    else if (id === B.COMPOSTER && v >> 8 === 7) { g.world.set(x, y, z, B.voxel(id, 8)); g.audio.play('grow', x + 0.5, y + 1, z + 0.5, 0.5); }
  }
  passable(v: number) { const id = v & 255; return id === 0 || B.KIND[id] === 4 || B.BLOCKS[id]!.replaceable; }

  // -------------------------------------------------------------- fluids

  /** Water is gone at once in the heat of the Nether. */
  private boil(x: number, y: number, z: number) {
    const g = this.game;
    g.world.set(x, y, z, B.AIR);
    g.audio.play('hiss', x + 0.5, y + 0.5, z + 0.5, 0.7);
    g.fx.smoke(x + 0.5, y + 0.6, z + 0.5, 8);
  }
  private quench(x: number, y: number, z: number, v: number): boolean {
    const g = this.game, wet = SIDE.some(([dx, dz]) => B.WET[g.get(x + dx, y, z + dz) & 255] === 1) || B.WET[g.get(x, y + 1, z) & 255] === 1;
    if (!wet) return false;
    g.world.set(x, y, z, v >> 8 === 0 ? B.OBSIDIAN : B.RUBBLE);
    g.audio.play('hiss', x + 0.5, y + 0.5, z + 0.5, 0.7);
    g.fx.smoke(x + 0.5, y + 1, z + 0.5, 6);
    return true;
  }
  /** Can a current of this fluid run into the cell? */
  private open(n: number, id: number): boolean {
    const nid = n & 255, k = B.KIND[nid];
    if (nid === id) return (n >> 8) !== 0;
    if (id === B.WATER && B.UNDERWATER[nid]) return false;
    return k === 0 || k === 3 || k === 4 || nid === B.TORCH || nid === B.SNOW_LAYER || nid === B.COBWEB;
  }
  private pour(x: number, y: number, z: number, id: number, state: number) {
    const g = this.game, n = g.get(x, y, z), nid = n & 255;
    if (nid === id) { const a = n >> 8; if (a === 0 || a === state || (a & 8 && !(state & 8)) || (!(state & 8) && (a & 7) <= state)) return; }
    else if (B.KIND[nid] === 4 || (id === B.MAGMA && B.UNDERWATER[nid])) { // water meets magma
      g.world.set(x, y, z, nid === B.MAGMA ? (n >> 8 === 0 ? B.OBSIDIAN : B.RUBBLE) : B.STONE);
      g.audio.play('hiss', x + 0.5, y + 0.5, z + 0.5, 0.7);
      g.fx.smoke(x + 0.5, y + 1, z + 0.5, 6);
      return;
    } else if (nid) g.breakBlock(x, y, z, { drops: true, quiet: true });
    g.world.set(x, y, z, B.voxel(id, state));
  }
  private flow(x: number, y: number, z: number, v: number) {
    const g = this.game, id = v & 255, wet = id === B.WATER, swift = wet || realmOf(x) === NETHER, loss = swift ? 1 : 2;
    const same = (n: number) => (wet ? B.WET[n & 255] === 1 : (n & 255) === id);
    let s = v >> 8;
    if (s !== 0) {
      let low = 99, springs = 0;
      for (const [dx, dz] of SIDE) { const n = g.get(x + dx, y, z + dz); if (!same(n)) continue; const a = B.UNDERWATER[n & 255] ? 0 : n >> 8; if (a === 0) springs++; low = Math.min(low, a & 8 ? 0 : a & 7); }
      let want = low + loss <= 7 ? low + loss : -1;
      if (same(g.get(x, y + 1, z))) want = 8;
      const below = g.get(x, y - 1, z);
      if (wet && springs >= 2 && (B.SOLID[below & 255] || below === B.WATER || B.UNDERWATER[below & 255])) want = 0;
      if (want < 0) { g.world.set(x, y, z, B.AIR); return; }
      if (want !== s) { s = want; g.world.set(x, y, z, B.voxel(id, s)); }
    }
    const below = g.get(x, y - 1, z);
    if (y > 0 && this.open(below, id)) { this.pour(x, y - 1, z, id, 8); if (s !== 0) return; }
    else if (same(below) && s !== 0) return; // a falling column does not spread inside its own pool
    const next = (s & 8 ? 0 : s & 7) + loss;
    if (next > 7) return;
    // run towards the nearest drop if there is one close by
    const far = swift ? 4 : 2;
    let best = 99;
    const cost = SIDE.map(([dx, dz]) => {
      if (!this.open(g.get(x + dx, y, z + dz), id)) return 99;
      const c = this.drop(x + dx, y, z + dz, id, 0, far, -dx, -dz);
      best = Math.min(best, c);
      return c;
    });
    SIDE.forEach(([dx, dz], i) => { if (cost[i]! < 99 && cost[i] === best) this.pour(x + dx, y, z + dz, id, next); });
  }
  private drop(x: number, y: number, z: number, id: number, depth: number, far: number, bx: number, bz: number): number {
    const g = this.game, below = g.get(x, y - 1, z);
    if (this.open(below, id) || (id === B.WATER ? B.WET[below & 255] === 1 : (below & 255) === id)) return depth;
    if (depth >= far) return 98;
    let best = 98;
    for (const [dx, dz] of SIDE) { if ((dx === bx && dz === bz) || !this.open(g.get(x + dx, y, z + dz), id)) continue; best = Math.min(best, this.drop(x + dx, y, z + dz, id, depth + 1, far, -dx, -dz)); }
    return best;
  }

  // -------------------------------------------------------------- growth

  /** Random blocks near people get a moment of attention, about once a minute each. */
  private grow() {
    const g = this.game, r = g.rng, near = new Set<Chunk>();
    for (const p of g.people) { const cx = Math.floor(p.body.x) >> 5, cz = Math.floor(p.body.z) >> 5; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const c = g.world.chunk(cx + i, cz + j); if (c) near.add(c); } }
    for (const c of near) {
      const n = Math.ceil((c.maxY + 1) / 16) * 12;
      for (let k = 0; k < n; k++) {
        const h = (r.next() * 4294967296) >>> 0, x = h & 31, z = (h >>> 5) & 31, y = ((h >>> 10) & 0xffff) % (c.maxY + 1), v = c.lives(y >> 4) ? c.at((((z << 5) | x) << 8) | y) : 0;
        if (B.LIVES[v & 255]) this.live((c.cx << 5) + x, y, (c.cz << 5) + z, v, r);
      }
    }
  }
  private lit(x: number, y: number, z: number) { const l = this.game.world.lightAt(x, y, z); return Math.max(l.block, l.sky - this.game.dim); }

  private live(x: number, y: number, z: number, v: number, r: Rng) {
    const g = this.game, id = v & 255, s = v >> 8, w = g.world;
    switch (id) {
      case B.TURF: case B.SNOWTURF: {
        const a = g.get(x, y + 1, z) & 255;
        if (B.OPAQUE[a] || B.WET[a]) { w.set(x, y, z, B.DIRT); return; }
        if (this.lit(x, y + 1, z) < 9) return;
        for (let i = 0; i < 3; i++) {
          const nx = x + r.int(-1, 1), ny = y + r.int(-3, 1), nz = z + r.int(-1, 1), up = g.get(nx, ny + 1, nz) & 255;
          if ((g.get(nx, ny, nz) & 255) === B.DIRT && !B.OPAQUE[up] && B.KIND[up] !== 4 && !B.WET[up]) w.set(nx, ny, nz, id);
        }
        return;
      }
      case B.WHEAT: this.thrive(x, y, z, v, r); return;
      case B.BERRYBUSH: if (s < 3 && r.chance(0.2)) w.set(x, y, z, B.voxel(id, s + 1)); return;
      case B.TILLED: if ((g.get(x, y + 1, z) & 255) === B.GOURD || (!this.moist(x, y, z) && B.KIND[g.get(x, y + 1, z) & 255] !== 3 && r.chance(0.35))) w.set(x, y, z, B.DIRT); return;
      case B.SAPLING: if (this.lit(x, y, z) >= 9 && r.chance(0.14)) this.sprout(x, y, z, s, r); return;
      case B.REED: if (g.get(x, y + 1, z) === 0 && r.chance(0.1)) { let h = 1; while ((g.get(x, y - h, z) & 255) === B.REED) h++; if (h < 3) { w.set(x, y + 1, z, B.voxel(B.REED, 1)); w.set(x, y, z, B.voxel(B.REED, (s & 2) | 0)); } } return;
      case B.KELP:
        if ((s & 1) && !(s & 4) && g.get(x, y + 1, z) === B.WATER && B.WET[g.get(x, y + 2, z) & 255] && r.chance(0.14)) {
          let h = 1;
          while ((g.get(x, y - h, z) & 255) === B.KELP) h++;
          if (h < 10) {
            const done = h >= 9 || r.chance(0.16) ? 4 : 0;
            w.set(x, y + 1, z, B.voxel(B.KELP, 1 | done));
            w.set(x, y, z, B.voxel(B.KELP, s & 2));
          } else w.set(x, y, z, B.voxel(B.KELP, s | 4));
        }
        return;
      case B.ICE: if (this.game.world.lightAt(x, y + 1, z).block > 11) w.set(x, y, z, B.WATER); return;
      case B.SNOW_LAYER: if (this.game.world.lightAt(x, y, z).block > 11) w.set(x, y, z, B.AIR); return;
    }
  }
  /** A crop gets its moment. What stands on tilled soil wants light and grows three times as fast near water; wart and cocoa ask for neither. */
  private thrive(x: number, y: number, z: number, v: number, r: Rng) {
    const w = this.game.world, what = B.cropOf(v)!, next = B.ripens(v);
    if (what === 'nether_wart' || what === 'cocoa') { if (next !== null && r.chance(what === 'cocoa' ? 0.2 : 0.1)) w.set(x, y, z, next); return; }
    const fruit = next === null && B.bears(v) < 0 ? FRUIT[what] : undefined;
    if ((next === null && !fruit) || this.lit(x, y, z) < 9 || !r.chance(this.moist(x, y - 1, z) ? 0.3 : 0.1)) return;
    if (next !== null) { if (what !== 'beetroots' || r.chance(2 / 3)) w.set(x, y, z, next); return; }
    // a stem looks for room on one of its sides
    const f = r.int(0, 3), [fx, fz] = FACING[f]!, a = x + fx, c = z + fz;
    if (!w.loaded(a, c) || this.game.get(a, y, c) !== 0 || !SOIL.has(this.game.get(a, y - 1, c) & 255)) return;
    w.set(a, y, c, fruit!);
    w.set(x, y, z, B.bearing(v, f));
  }
  /** Water within four blocks keeps soil dark and crops quick, and so does rain. */
  moist(x: number, y: number, z: number): boolean {
    if (this.game.skies.at(x, y + 1, z) === RAIN) return true;
    for (let dy = 0; dy <= 1; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (B.WET[this.game.get(x + dx, y + dy, z + dz) & 255]) return true;
    return false;
  }
  sprout(x: number, y: number, z: number, kind: number, r: Rng): boolean {
    const g = this.game, seed = (r.next() * 4294967296) >>> 0, shape = treeShape(kind as TreeKindId, seed);
    for (let k = 1; k <= shape.trunk + 1; k++) { const v = g.get(x, y + k, z); if (v && !B.IS_LEAF[v & 255] && !B.BLOCKS[v & 255]!.replaceable) return false; }
    g.world.set(x, y, z, B.AIR);
    growTree(shape, seed, (a, b, c) => g.get(x + a, y + b, z + c), (a, b, c, v) => { if (y + b < WORLD_H) g.world.set(x + a, y + b, z + c, v); });
    if ((g.get(x, y - 1, z) & 255) === B.TURF) g.world.set(x, y - 1, z, B.DIRT);
    g.audio.play('grow', x + 0.5, y + 1, z + 0.5, 0.8);
    return true;
  }
  private kelpTip(x: number, y: number, z: number): number {
    let top = y;
    while (top - y < 12 && (this.game.get(x, top + 1, z) & 255) === B.KELP) top++;
    let h = 1;
    while (h < 12 && (this.game.get(x, top - h, z) & 255) === B.KELP) h++;
    return h < 10 && this.game.get(x, top + 1, z) === B.WATER && B.WET[this.game.get(x, top + 2, z) & 255] ? top : -1;
  }
  /** Would bone meal do anything here? */
  hungry(x: number, y: number, z: number): boolean {
    const g = this.game, v = g.get(x, y, z), id = v & 255;
    return (B.ripens(v) !== null && B.cropOf(v) !== 'nether_wart') || id === B.SAPLING || (id === B.TURF && !g.get(x, y + 1, z))
      || (id === B.KELP && this.kelpTip(x, y, z) >= 0)
      || (B.OPAQUE[id] === 1 && !B.IS_LEAF[id] && g.get(x, y + 1, z) === B.WATER);
  }
  /** Bone meal. Returns false when nothing here can use it. */
  nourish(x: number, y: number, z: number): boolean {
    const g = this.game, r = g.rng, v = g.get(x, y, z), id = v & 255, s = v >> 8;
    if (!this.hungry(x, y, z)) return false;
    if (id === B.WHEAT || id === B.BERRYBUSH) {
      const what = B.cropOf(v), n = what === 'beetroots' ? (r.chance(0.75) ? 1 : 0) : !what || what === 'cocoa' ? 1 : r.int(2, 5);
      if (n) g.world.set(x, y, z, B.ripens(v, n)!);
    }
    else if (id === B.SAPLING) { if (r.chance(0.45)) this.sprout(x, y, z, s, r); }
    else if (id === B.KELP) {
      const top = this.kelpTip(x, y, z);
      if (top >= 0) { g.world.set(x, top + 1, z, B.voxel(B.KELP, 1)); g.world.set(x, top, z, B.voxel(B.KELP, (g.get(x, top, z) >> 8) & 2)); }
    } else if (id === B.TURF) {
      for (let i = 0; i < 40; i++) {
        const nx = x + Math.round(r.range(-3, 3) * r.next()), nz = z + Math.round(r.range(-3, 3) * r.next());
        for (let ny = y + 1; ny >= y - 1; ny--) if ((g.get(nx, ny, nz) & 255) === B.TURF && g.get(nx, ny + 1, nz) === 0) { g.world.set(nx, ny + 1, nz, r.chance(0.16) ? B.voxel(B.FLOWER, r.int(0, B.FLOWERS.length - 1)) : r.chance(0.1) ? B.FERN : B.TALLGRASS); break; }
      }
    } else {
      for (let i = 0; i < 28; i++) {
        const nx = x + Math.round(r.range(-3, 3) * r.next()), nz = z + Math.round(r.range(-3, 3) * r.next());
        for (let ny = y + 1; ny >= y - 1; ny--) {
          const bid = g.get(nx, ny, nz) & 255;
          if (B.OPAQUE[bid] === 1 && !B.IS_LEAF[bid] && g.get(nx, ny + 1, nz) === B.WATER) {
            const deep = B.WET[g.get(nx, ny + 2, nz) & 255] === 1;
            g.world.set(nx, ny + 1, nz, r.chance(0.14) ? B.voxel(B.CORAL, r.int(0, B.CORALS.length - 1)) : B.voxel(B.SEAGRASS, deep && r.chance(0.4) ? 1 : 0));
            break;
          }
        }
      }
    }
    g.fx.sparkle(x + 0.5, y + 0.5, z + 0.5, 14);
    g.audio.play('grow', x + 0.5, y + 0.5, z + 0.5, 0.5);
    return true;
  }

  // leaves that lost their tree
  private decay: number[] = [];
  private felled(x: number, y: number, z: number) {
    const g = this.game, R = 6, leaves: number[] = [], reach = new Set<number>(), queue: number[] = [];
    for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) for (let i = -R; i <= R; i++) {
      const v = g.get(x + i, y + j, z + k), id = v & 255;
      if (B.IS_LEAF[id] && !(v >> 8)) leaves.push(x + i, y + j, z + k);
      else if (B.TREE_TRUNKS.has(id)) queue.push(x + i, y + j, z + k, 0);
    }
    for (let q = 0; q < queue.length; q += 4) {
      const d = queue[q + 3]!;
      if (d >= 5) continue;
      for (let a = 1; a < 7; a++) {
        const nx = queue[q]! + AROUND[a]![0], ny = queue[q + 1]! + AROUND[a]![1], nz = queue[q + 2]! + AROUND[a]![2], k = pos(nx, ny, nz);
        if (reach.has(k) || !B.IS_LEAF[g.get(nx, ny, nz) & 255]) continue;
        reach.add(k);
        queue.push(nx, ny, nz, d + 1);
      }
    }
    for (let i = 0; i < leaves.length; i += 3) if (!reach.has(pos(leaves[i]!, leaves[i + 1]!, leaves[i + 2]!))) this.decay.push(pos(leaves[i]!, leaves[i + 1]!, leaves[i + 2]!));
  }
  private shed() {
    const g = this.game, n = Math.min(this.decay.length, 1 + (this.decay.length >> 5));
    for (let i = 0; i < n; i++) {
      const j = Math.floor(g.rng.next() * this.decay.length), k = this.decay[j]!;
      this.decay[j] = this.decay[this.decay.length - 1]!;
      this.decay.pop();
      if (B.IS_LEAF[g.get(unX(k), unY(k), unZ(k)) & 255]) g.breakBlock(unX(k), unY(k), unZ(k), { drops: true, quiet: true });
    }
  }

  // -------------------------------------------------------------- crates and kilns

  crate(x: number, y: number, z: number): Slot[] {
    if (upper(this.game.get(x, y, z))) y--;
    const k = pos(x, y, z);
    let c = this.crates.get(k);
    if (!c) this.crates.set(k, (c = this.loot(x, y, z)));
    if (shell(this.game.get(x, y, z))) SHELLS.add(c); else SHELLS.delete(c);
    return c;
  }
  /** A crate nobody has opened yet may belong to Helix's Town, a ruin, or an abandoned homestead and still hold something. */
  private loot(x: number, y: number, z: number, v = this.game.get(x, y, z)): Slot[] {
    const id = v & 255, slots: Slot[] = Array(B.roomOf(v) || 27).fill(null), t = this.game.world.terrain;
    if (t?.helix) {
      const pre = helixStockAt(x, y, z, v);
      if (pre) return pre;
    }
    if (id !== B.CRATE || !t || shell(v)) return slots;
    const old = hoardAt(t, x, y, z);
    if (old) return stocked(old, new Rng(hash3(x, y, z, t.seed)), slots);
    const i = Math.floor(x / 224), j = Math.floor(z / 224), h = homesteadAt(t, i, j);
    if (!h || h.x + h.w - 2 !== x || h.y !== y || h.z + h.d - 3 !== z) return slots;
    const r = new Rng(hash3(x, y, z, t.seed));
    const table: [string, number, number, number][] = [['bread', 1, 4, 0.8], ['apple', 1, 5, 0.6], ['wheat', 2, 9, 0.6], ['seeds', 2, 8, 0.5], ['coal', 2, 9, 0.7], ['torch', 3, 12, 0.6], ['iron_ingot', 1, 4, 0.55], ['copper_ingot', 2, 7, 0.5], ['twine', 1, 5, 0.5], ['stick', 2, 8, 0.4], ['iron_pick', 1, 1, 0.18], ['iron_blade', 1, 1, 0.14], ['bow', 1, 1, 0.2], ['arrow', 4, 14, 0.3], ['bucket', 1, 1, 0.3], ['aurorite', 1, 2, 0.12], ['oak_sapling', 1, 3, 0.3], ['blossom_sapling', 1, 2, 0.25], ['wool_teal', 1, 4, 0.25], ['lantern', 1, 2, 0.35], ['hide_coat', 1, 1, 0.2], ['bone_meal', 2, 6, 0.35]];
    for (const [key, a, b, p] of table) if (r.chance(p)) { const at = r.int(0, 26); if (!slots[at]) slots[at] = { key, n: r.int(a, b), ...(item(key).tool ? { wear: Math.floor(item(key).tool!.uses * r.range(0.1, 0.6)) } : {}) }; }
    // whoever lived here knew a little about enchanting and brews
    for (const [key, a, b, p] of [['crystal_shard', 1, 4, 0.4], ['potion_mend', 1, 1, 0.3], ['potion_swift', 1, 1, 0.15], ['potion_owl', 1, 1, 0.15], ['vial', 1, 3, 0.25]] as const) if (r.chance(p)) { const at = r.int(0, 26); slots[at] ??= { key, n: r.int(a, b) }; }
    // and kept animals
    for (const [key, a, b, p] of [['saddle', 1, 1, 0.3], ['rope', 1, 3, 0.4], ['bone', 1, 5, 0.45]] as const) if (r.chance(p)) { const at = r.int(0, 26); slots[at] ??= { key, n: r.int(a, b) }; }
    if (r.chance(0.35)) { const at = r.int(0, 26), runes = draw(r, 'book', r.int(12, 30), true); if (runes.size) slots[at] ??= engraved({ key: 'book', n: 1 }, runes); }
    // bees and hens among them
    for (const [key, a, b, p] of [['honeycomb', 1, 4, 0.35], ['honey', 1, 2, 0.2], ['egg', 1, 6, 0.4], ['feather', 1, 7, 0.4]] as const) if (r.chance(p)) { const at = r.int(0, 26); slots[at] ??= { key, n: r.int(a, b) }; }
    if (r.chance(0.4)) { const at = r.int(0, 26); slots[at] ??= { key: 'lapis', n: r.int(2, 9) }; }
    // and what they grew
    for (const [key, a, b, p] of [['carrot', 1, 5, 0.4], ['potato', 1, 5, 0.4], ['beetroot_seeds', 1, 4, 0.35], ['pumpkin_seeds', 1, 3, 0.3], ['melon_seeds', 1, 3, 0.2]] as const) if (r.chance(p)) { const at = r.int(0, 26); slots[at] ??= { key, n: r.int(a, b) }; }
    return slots;
  }
  /** Placing a crate starts it empty, and a head may bring something to life. */
  placed(x: number, y: number, z: number, id: number, by?: Person) {
    if (by && id === B.WAYSTONE && !upper(this.game.get(x, y, z))) this.stones.raise(by, pos(x, y, z));
    const v = this.game.get(x, y, z), room = B.roomOf(v);
    if (room && !upper(v)) this.crates.set(pos(x, y, z), Array(room).fill(null));
    if (B.HEARTHS.has(id)) this.kilns.set(pos(x, y, z), this.fresh(id));
    if (id === B.LANTERN || id === B.POT || B.faced(v)) this.game.mobs.crown(x, y, z);
  }
  private fresh(id: number): KilnState { return id === B.STILL ? { slots: Array<Slot>(5).fill(null), burn: 0, burnMax: PER_COAL, cook: 0, id } : id === B.KILN || !B.KILNS.has(id) ? newKiln() : { ...newKiln(), id }; }
  kiln(x: number, y: number, z: number): KilnState {
    const k = pos(x, y, z);
    let s = this.kilns.get(k);
    if (!s) this.kilns.set(k, (s = this.fresh(this.game.get(x, y, z) & 255)));
    return s;
  }
  /** What such a container holds, or null when it is gone. */
  box(kind: BoxKind, [x, y, z]: readonly [number, number, number]): Slot[] | null {
    if (BOXES[kind] < 0) { const r = this.game.rides.bearer(x); return r?.slots && hold(r.kind) === kind ? r.slots : null; }
    const v = this.game.get(x, y, z);
    if ((v & 255) !== BOXES[kind]) return null;
    if (kind === 'fridge' && ((v >> 12) !== 0 || upper(v))) return null;
    return B.HEARTHS.has(BOXES[kind]) ? this.kiln(x, y, z).slots : this.crate(x, y, z);
  }
  private cook() {
    const g = this.game;
    for (const [at, k] of this.kilns) {
      if (k.id === B.STILL) { this.brew(at, k); continue; }
      const [input, fuel, out] = k.slots, was = k.burn > 0, id = k.id ?? B.KILN, speed = id === B.KILN ? 1 : 2;
      const product = input ? bakes(id, input.key) : null, fits = !!product && (!out || (out.key === product && out.n < item(product).stack));
      if (k.burn > 0) k.burn = Math.max(0, k.burn - speed);
      if (k.burn <= 0 && fits && fuel) {
        const heat = item(fuel.key).fuel;
        if (heat) { k.burn = k.burnMax = heat * 20; if (--fuel.n <= 0) k.slots[1] = fuel.key === 'magma_bucket' ? { key: 'bucket', n: 1 } : null; }
      }
      if (k.burn > 0 && fits) {
        if (++k.cook >= bakeTime(id)) {
          k.cook = 0;
          k.xp = (k.xp ?? 0) + lesson(product!);
          if (out) out.n++; else k.slots[2] = { key: product!, n: 1 };
          if (--input!.n <= 0) k.slots[0] = null;
        }
      } else k.cook = Math.max(0, k.cook - 2);
      const lit = k.burn > 0;
      if (lit !== was || g.tick % 40 === 0) {
        const x = unX(at), y = unY(at), z = unZ(at), v = g.get(x, y, z);
        if (B.KILNS.has(v & 255) && !!((v >> 8) & B.KILN_LIT_STATE) !== lit) g.world.set(x, y, z, lit ? v | (B.KILN_LIT_STATE << 8) : v & ~(B.KILN_LIT_STATE << 8));
      }
    }
  }
  /** One tick of an alembic: what is stirred in turns every vial that takes it. */
  private brew(at: number, k: KilnState) {
    const g = this.game, x = unX(at), y = unY(at), z = unZ(at), by = k.slots[STIR], coal = k.slots[HEAT], into = [0, 1, 2].map((i) => (by && k.slots[i] ? brewed(k.slots[i].key, by.key) : null)), useful = into.some(Boolean);
    if (useful && k.burn <= 0 && !k.cook && coal) { k.burn = k.burnMax = PER_COAL; if (--coal.n <= 0) k.slots[HEAT] = null; }
    if (!useful) k.cook = 0;
    else if (k.cook || k.burn > 0) {
      if (!k.cook) k.burn--;
      if (++k.cook % 34 === 1) g.audio.play('simmer', x + 0.5, y + 0.4, z + 0.5, 0.35);
      if (k.cook >= BREW_TICKS) {
        k.cook = 0;
        into.forEach((key, i) => { if (key) k.slots[i] = { key, n: 1 }; });
        if (--by!.n <= 0) k.slots[STIR] = null;
        g.audio.play('brew', x + 0.5, y + 0.6, z + 0.5, 0.7);
      }
    }
    if (!g.world.loaded(x, z)) return;
    const v = g.get(x, y, z), s = [0, 1, 2].reduce((n, i) => n | (k.slots[i] ? 1 << i : 0), k.cook > 0 ? 8 : 0);
    if ((v & 255) === B.STILL && v >> 8 !== s) g.world.set(x, y, z, B.voxel(B.STILL, s));
    if (k.cook > 0 && g.tick % 9 === 0) g.fx.smoke(x + 0.5, y + 1.05, z + 0.5, 1, 0.8);
  }

  // -------------------------------------------------------------- compost

  /** Puts something into a compost bin. Returns whether it went in. */
  compost(x: number, y: number, z: number, key: string): boolean {
    const g = this.game, v = g.get(x, y, z), s = v >> 8, p = rots(key);
    if ((v & 255) !== B.COMPOSTER || s >= 7 || !p) return false;
    const up = s === 0 || g.rng.chance(p);
    if (up) g.world.set(x, y, z, B.voxel(B.COMPOSTER, s + 1));
    g.audio.dig('dirt', x + 0.5, y + 0.8, z + 0.5);
    g.fx.dust(x + 0.5, y + 0.3 + s * 0.11, z + 0.5, B.LITTER, up ? 8 : 3);
    return true;
  }
  /** Takes out what has become of it. */
  reap(x: number, y: number, z: number): boolean {
    const g = this.game;
    if (g.get(x, y, z) !== B.voxel(B.COMPOSTER, 8)) return false;
    g.world.set(x, y, z, B.COMPOSTER);
    g.things.drop(x + 0.5, y + 1.05, z + 0.5, { key: 'bone_meal', n: 1 });
    g.audio.dig('dirt', x + 0.5, y + 0.8, z + 0.5);
    return true;
  }

  // -------------------------------------------------------------- campfires

  /** Hangs something over a campfire; there is room for four pieces. */
  hang(x: number, y: number, z: number, key: string): boolean {
    const v = this.game.get(x, y, z), k = pos(x, y, z), l = this.fires.get(k) ?? [];
    if ((v & 255) !== B.CAMPFIRE || (v >> 8) & 4 || l.length > 3 || !hangs(key)) return false;
    this.fires.set(k, [...l, { key, left: 600 }]);
    if (key === SKULL) this.conjure(k);
    this.game.hung(x, y, z);
    return true;
  }
  /** With three skulls over a fire somebody comes for them, as soon as there is room. Whatever else hangs there stays. */
  private conjure(k: number, again = false): boolean {
    const l = this.fires.get(k)!, rest = l.filter((r) => r.key !== SKULL);
    if (l.length - rest.length < 3 || !this.game.mobs.giants.summon(unX(k), unY(k), unZ(k), again)) return false;
    if (rest.length) this.fires.set(k, rest); else this.fires.delete(k);
    return true;
  }
  private roast() {
    for (const [k, l] of this.fires) {
      const x = unX(k), y = unY(k), z = unZ(k), v = this.game.get(x, y, z);
      if (!this.game.world.loaded(x, z) || (v & 255) !== B.CAMPFIRE || (v >> 8) & 4) continue;
      if (this.game.tick % 40 === 0 && this.conjure(k, true)) { this.game.hung(x, y, z); continue; }
      for (const r of l) if (r.key !== SKULL && --r.left <= 0) { this.game.things.drop(x + 0.5, y + 0.8, z + 0.5, { key: smelted(r.key)!, n: 1 }); this.game.audio.play('hiss', x + 0.5, y + 0.6, z + 0.5, 0.25); }
      const rest = l.filter((r) => r.key === SKULL || r.left > 0);
      if (rest.length === l.length) continue;
      if (rest.length) this.fires.set(k, rest); else this.fires.delete(k);
      this.game.hung(x, y, z);
    }
  }

  // -------------------------------------------------------------- things on show

  /** Puts one of something on show, or takes it off again with null. Returns what was in that place before, or undefined when there is no such place. */
  exhibit(x: number, y: number, z: number, i: number, s: Slot): Slot | undefined {
    const show = PIECE[this.game.get(x, y, z) & 255]?.show, k = pos(x, y, z);
    if (!show || !(i in show.places)) return undefined;
    const now = show.places.map((_, j) => this.shown.get(k)?.[j] ?? null), was = now[i]!;
    now[i] = s && { ...s, n: 1 };
    if (now.some(Boolean)) this.shown.set(k, now); else this.shown.delete(k);
    this.game.exhibited(x, y, z);
    return was;
  }

  /** Puts something into a container as far as it fits. */
  store(slots: Slot[], s: Stack): number { return stow(slots, s); }

  save(): Omit<SimSave, 'time'> { return { crates: [...this.crates], kilns: [...this.kilns], circuits: this.circuits.save(), signs: [...this.signs], fires: [...this.fires], hives: this.hives.save(), shown: [...this.shown], packed: [...this.packed], stones: this.stones.save(), gates: this.gates.save() }; }
  /** `seen`: chunks somebody has been to. */
  restore(s: Omit<SimSave, 'time'>, seen?: readonly number[]) {
    for (const [k, c] of s.crates) this.crates.set(k, clean(c));
    for (const [k, c] of s.kilns) this.kilns.set(k, { ...c, slots: clean(c.slots) });
    if (s.circuits) this.circuits.restore(s.circuits);
    for (const [k, t] of s.signs ?? []) this.signs.set(k, t);
    for (const [k, l] of s.fires ?? []) this.fires.set(k, l);
    for (const [k, l] of s.shown ?? []) this.shown.set(k, clean(l));
    for (const [k, l] of s.packed ?? []) this.packed.set(k, clean(l));
    this.hives.restore(s.hives ?? []);
    this.stones.restore(s.stones ?? []);
    this.gates.restore(s.gates, seen);
  }
}
