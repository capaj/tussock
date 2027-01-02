import { seatAt } from '../game/furnish.ts';
import { pos } from '../game/places.ts';
import type { Stage } from '../game/stage.ts';
import * as B from '../world/blocks.ts';
import { ID, PIECE, type PieceKey } from '../world/furniture.ts';
import { chunkKey } from '../world/world.ts';
import { standable } from './path.ts';
import type { Mob } from './mobs.ts';
import type { Spot } from './wit.ts';

/*
 * Where there is something to do around the houses of people: a tree to fell, a bench to sit on, a bank from which one can throw out a line. Nobody
 * puts any of that there for them. They look around for it, one piece of land after the other, and remember it for a while.
 */

/** Something to do something at: what that is, and where one stands or sits for it, if it matters. */
export interface Place { readonly on: Spot; readonly at?: Spot }

const piece = (...keys: PieceKey[]) => keys.map((k) => ID[k]!);
/** What can be told from a block alone. */
const BY_BLOCK = {
  flower: [B.FLOWER],
  fern: [B.FERN, B.TALLGRASS],
  mushroom: [B.MUSHROOM],
  berry: [B.BERRYBUSH],
  reed: [B.REED],
  /** What grows on a field, and the soil it grows on. */
  crop: [B.WHEAT],
  soil: [B.TILLED],
  gourd: [B.GOURD],
  /** Bales and heaps of straw and hay, and roofs, which are out of reach. */
  hay: [B.THATCH],
  compost: [B.COMPOSTER],
  hive: [B.HIVE, B.BEE_NEST],
  /** Where things are kept: chests and barrels. */
  store: [B.CRATE, B.BARREL],
  /** Where it is warm. */
  fire: [B.CAMPFIRE, ...piece('fireplace')],
  /** Where something cooks. */
  stove: [B.SMOKER, ...piece('stove')],
  table: piece('table', 'round_table', 'coffee_table', 'desk', 'counter'),
  books: [B.BOOKSHELF, ...piece('bookcase', 'book_stack')],
  /** Plants in pots, which want water now and then. */
  pot: [B.POT, ...piece('houseplant', 'vase')],
  lamp: [B.LANTERN, B.TORCH, ...piece('candles')],
  window: [B.PANE],
  fence: [B.FENCE],
  path: [B.PATH],
  anvil: [B.ANVIL],
  whetstone: [B.WHETSTONE],
  bed: [B.BED],
} as const satisfies Record<string, readonly number[]>;
/** What takes a second look: living trees by the foot of their trunk, a bank with open water in front of it, a well, logs in a heap, and chairs and benches. */
type Looked = 'trunk' | 'shore' | 'well' | 'pile' | 'seat';
export type Haunt = keyof typeof BY_BLOCK | Looked;

const KINDS: (Haunt[] | undefined)[] = Array(256).fill(undefined), add = (id: number, k: Haunt) => { (KINDS[id] ??= []).push(k); };
for (const [k, ids] of Object.entries(BY_BLOCK)) for (const id of ids) add(id, k as Haunt);
for (const id of B.TREE_TRUNKS) { add(id, 'trunk'); add(id, 'pile'); }
add(B.WATER, 'shore'); add(B.WATER, 'well');
for (const [id, p] of PIECE.entries()) if (p?.seat && p.group === 'seats') add(id, 'seat');

const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const, SOIL = new Set<number>([B.TURF, B.DIRT, B.LITTER, B.SNOWTURF, B.MOSS, B.TILLED, B.PATH]), EARTH = new Set<number>([...SOIL, B.SAND, B.REDSAND, B.GRAVEL]);
/** So many of a kind are remembered in one piece of land, how far below and above people are, how long that holds, and for how long at least nobody looks again. */
const MOST = 40, BELOW = 14, ABOVE = 11, HOLDS = 12000, LEAST = 400;
/** How far people get from where they live for any of this. */
export const ROAMS = 56;

/** Whoever wants a place to themselves. */
export interface Holder { readonly m: Mob }
/** What was found in one piece of land, when, and how high the lowest and the highest home is from which somebody has looked. */
interface Found { at: number; changes: number; low: number; high: number; lists: Map<Haunt, Place[]> }

export class Haunts {
  private readonly game: Stage;
  private readonly known = new Map<number, Found>();
  /** When somebody looked around last. Once a tick is enough. */
  private looked = -1;
  /** What somebody has set their mind on, by place: nobody else gets in their way there. */
  readonly taken = new Map<number, Holder>();
  constructor(game: Stage) { this.game = game; }

  // ------------------------------------------------------------ looking around

  /** Somebody who lives there takes a look at the next piece of land they know nothing about, or that has changed. True when they know all of it. */
  look([x, y, z]: Spot): boolean {
    const { game: g, known } = this;
    if (this.looked === g.tick) return false;
    const ox = x >> 5, oz = z >> 5;
    for (const [cx, cz] of [...this.around(x, z, ROAMS - 8)].sort((a, b) => (a[0] - ox) ** 2 + (a[1] - oz) ** 2 - (b[0] - ox) ** 2 - (b[1] - oz) ** 2)) {
      if (!g.world.loaded(cx << 5, cz << 5)) continue;
      const k = chunkKey(cx, cz), was = known.get(k), changes = g.world.chunk?.(cx, cz)?.changes ?? 0;
      const seen = was && y >= was.low - 4 && y <= was.high + 4;
      if (seen && g.tick - was.at < (was.changes === changes ? HOLDS : LEAST)) continue;
      known.set(k, this.survey(cx, cz, was ? Math.min(was.low, y) : y, was ? Math.max(was.high, y) : y, changes));
      this.looked = g.tick;
      if (known.size > 400) for (const [o, f] of known) if (g.tick - f.at > HOLDS) known.delete(o);
      return false;
    }
    return true;
  }
  private *around(x: number, z: number, far: number): Iterable<[number, number]> {
    for (let cz = Math.floor((z - far) / 32); cz <= Math.floor((z + far) / 32); cz++) for (let cx = Math.floor((x - far) / 32); cx <= Math.floor((x + far) / 32); cx++) yield [cx, cz];
  }
  private survey(cx: number, cz: number, low: number, high: number, changes: number): Found {
    const { game: g } = this, { get } = g, lists = new Map<Haunt, Place[]>(), many = new Map<Haunt, number>();
    for (let z = cz << 5; z < (cz + 1) << 5; z++) for (let x = cx << 5; x < (cx + 1) << 5; x++) for (let h = Math.max(1, low - BELOW); h <= high + ABOVE; h++) {
      const v = get(x, h, z), kinds = v ? KINDS[v & 255] : undefined;
      if (!kinds) continue;
      for (const k of kinds) {
        const p = this.see(k, x, h, z, v);
        if (!p) continue;
        const n = (many.get(k) ?? 0) + 1, l = lists.get(k) ?? [];
        many.set(k, n); lists.set(k, l);
        if (l.length < MOST) l.push(p); else { const at = (Math.imul(x, 73856093) ^ Math.imul(h, 83492791) ^ Math.imul(z, 19349663)) >>> 0; if (at % n < MOST) l[at % MOST] = p; } // every one of them has the same chance
      }
    }
    return { at: g.tick, changes, low, high, lists };
  }
  /** Is that there, in a way that is of any use? */
  private see(k: Haunt, x: number, y: number, z: number, v = this.game.get(x, y, z)): Place | null {
    const { get } = this.game, id = v & 255, on: Spot = [x, y, z];
    if (!KINDS[id]?.includes(k)) return null;
    switch (k) {
      case 'trunk': { // stands on soil and has leaves: the post of a house has not
        if (!SOIL.has(get(x, y - 1, z) & 255)) return null;
        let n = 1;
        while (n < 24 && (get(x, y + n, z) & 255) === id) n++;
        return n >= 4 && (B.IS_LEAF[get(x, y + n, z) & 255] || SIDES.some(([dx, dz]) => B.IS_LEAF[get(x + dx, y + n - 1, z + dz) & 255])) ? { on } : null;
      }
      case 'pile': { // lies there under the sky, and not alone
        if (!SOIL.has(get(x, y - 1, z) & 255) && !B.TREE_TRUNKS.has(get(x, y - 1, z) & 255)) return null;
        const bare = (X: number, Z: number) => { const a = get(X, y, Z); return B.TREE_TRUNKS.has(a & 255) && a >> 8 !== 0 && !(get(X, y + 1, Z) & 255); };
        return bare(x, z) && SIDES.some(([dx, dz]) => bare(x + dx, z + dz)) ? { on } : null;
      }
      case 'shore': { // a pond or more, no ditch and no well, and firm ground to stand on
        if (!this.open(x, y, z)) return null;
        for (const [dx, dz] of SIDES) {
          const at: Spot = [x - dx, y + 1, z - dz];
          if (B.WET[get(x - dx, y, z - dz) & 255] || !B.SOLID[get(x - dx * 2, y, z - dz * 2) & 255] || !this.open(x + dx, y, z + dz) || standable(get, ...at, 0, 2) !== 0) continue;
          let n = 0;
          for (let k = 0; k < 3; k++) for (const s of [-1, 0, 1]) if (this.open(x + dx * k + dz * s, y, z + dz * k + dx * s)) n++;
          if (n >= 6) return { on, at };
        }
        return null;
      }
      case 'well': { // one reaches over its stone rim, whether it is a shaft or a fountain basin
        if (!this.open(x, y, z)) return null;
        for (const [dx, dz] of SIDES) {
          const rim = get(x + dx, y, z + dz) & 255, at: Spot = [x + dx * 2, y, z + dz * 2];
          if (B.SOLID[rim] && !EARTH.has(rim) && !(get(x + dx, y + 1, z + dz) & 255) && !(get(x + dx, y + 2, z + dz) & 255) && standable(get, ...at, 0, 2) === 0) return { on, at };
        }
        return null;
      }
      case 'seat': { const s = seatAt(get, x, y, z); return s && s.cell[0] === x && s.cell[1] === y && s.cell[2] === z && !B.SOLID[get(x, y + 1, z) & 255] ? { on } : null; }
      case 'hay': return SOIL.has(get(x, y - 1, z) & 255) && !(get(x, y + 1, z) & 255) ? { on } : null;
      case 'crop': return SOIL.has(get(x, y - 1, z) & 255) ? { on } : null;
      case 'soil': case 'path': return B.SOLID[get(x, y + 1, z) & 255] ? null : { on };
      case 'bed': return (v >> 8) & 4 ? null : { on };
      default: return { on };
    }
  }
  /** Water under the sky or at least under air, and deep enough for a float. */
  private open(x: number, y: number, z: number) { const { get } = this.game, v = get(x, y, z); return (v & 255) === B.WATER && v >> 8 === 0 && !(get(x, y + 1, z) & 255); }

  // ------------------------------------------------------------ what there is

  /** Is it still as it was when somebody looked? */
  still(k: Haunt, p: Place): boolean { return this.game.world.loaded(p.on[0], p.on[2]) && this.see(k, ...p.on) !== null; }
  /** Everything of a kind within so many metres of a place, as far as anybody knows, in no order. `fit` picks from it. */
  near(k: Haunt, [x, y, z]: Spot, far: number, fit?: (p: Place, d: number) => boolean): Place[] {
    const out: Place[] = [];
    for (const [cx, cz] of this.around(x, z, far)) for (const p of this.known.get(chunkKey(cx, cz))?.lists.get(k) ?? []) {
      const d = Math.hypot(p.on[0] - x, (p.on[1] - y) * 1.5, p.on[2] - z);
      if (d <= far && (!fit || fit(p, d))) out.push(p);
    }
    return out;
  }
  has(k: Haunt, [x, y, z]: Spot, far: number): boolean {
    for (const [cx, cz] of this.around(x, z, far)) if (this.known.get(chunkKey(cx, cz))?.lists.get(k)?.some((p) => Math.hypot(p.on[0] - x, (p.on[1] - y) * 1.5, p.on[2] - z) <= far)) return true;
    return false;
  }

  // ------------------------------------------------------------ who is where

  /** Somebody has this place to themselves until they let go of it. False when somebody else has it. */
  take(at: Spot, who: Holder): boolean { if (!this.free(at, who)) return false; this.taken.set(pos(...at), who); return true; }
  free(at: Spot, who: Holder): boolean {
    const k = pos(...at), by = this.taken.get(k);
    if (!by || by === who) return true;
    if (!by.m.dead && !by.m.lost && this.game.mobs.list.includes(by.m)) return false;
    this.taken.delete(k); // whoever had it is not around any more
    return true;
  }
  leave(at: Spot, who: Holder) { const k = pos(...at); if (this.taken.get(k) === who) this.taken.delete(k); }
  /** Whoever leaves the loaded world gives back every place they had claimed. */
  drop(m: Mob) { for (const [k, by] of this.taken) if (by.m === m) this.taken.delete(k); }
}
