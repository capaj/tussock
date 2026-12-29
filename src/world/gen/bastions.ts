import { Rng, hash3, rand3 } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { cageFor } from '../caged.ts';
import { HUB, LAVA, NETHER, realmOf } from '../realms.ts';
import { netherBiome } from './nether.ts';
import type { Hand, Ruin } from './ruins.ts';
import { Biome, type Terrain } from './terrain.ts';
import { LEAVE, Works } from './works.ts';

/**
 * What the brocks have built in the Nether when they were many: a bridge that leads into a face of stone, stables, houses around a court, and a hall with a hoard in it.
 * They stand where no fortress does, and nowhere among the deltas.
 */
export const BASTIONS = ['bridge', 'stables', 'houses', 'hoard'] as const;
export type BastionKind = (typeof BASTIONS)[number];
export interface Keep { kind: BastionKind; /** The side from which one comes in. */ f: number }

const alias = (key: string) => B.ALIASES.get(key)!;
const BRICKS = alias('blackstone_bricks'), CRACKED = alias('cracked_blackstone'), STONE = alias('blackstone'), POLISHED = alias('polished_blackstone'), GILDED = alias('gilded_blackstone'), GOLD = alias('gold_block');
const STEP = B.cut('blackstone_brick', 'stairs'), RAIL = B.cut('blackstone_brick', 'wall'), SLAB = B.cut('blackstone_brick', 'slab');
/** How far the largest of them reaches from its middle, and from one storey to the next. */
const REACH = 46, STOREY = 8;

/** `i`, `j`: the square of the map, the same as for the fortresses. */
export function bastionAt(t: Terrain, i: number, j: number, size: number, key: string): Ruin | null {
  const seed = hash3(i, 720, j, t.seed), r = new Rng(seed);
  if (r.chance(0.4)) return null; // a fortress has it
  const x = HUB[NETHER] + i * size + r.int(0, 367), z = j * size + r.int(0, 367), own = new Rng(hash3(i, 740, j, t.seed)), y = LAVA + own.int(4, 7), plan: Keep = { kind: own.pick([...BASTIONS]), f: own.int(0, 3) };
  if (realmOf(x - 80) !== NETHER || netherBiome(t, x, z) === Biome.Deltas) return null;
  return { kind: 'bastion', key, seed: hash3(i, 741, j, t.seed), x, y, z, x0: x - REACH, y0: LAVA - 6, z0: z - REACH, x1: x + REACH, y1: y + 40, z1: z + REACH, plan };
}

export function buildBastion(t: Terrain, q: Ruin, o: Hand) {
  const { kind, f } = q.plan as Keep, w = new Works(o, q.x, q.y, q.z, f), n = t.detail, down = LAVA - 5 - q.y;
  /** The masonry at a place, by its age. */
  const W = (a: number, k: number, b: number): number => { const v = rand3(w.X(a, b), k, w.Z(a, b), q.seed); return v < 0.56 ? BRICKS : v < 0.78 ? CRACKED : v < 0.955 ? STONE : v < 0.995 ? B.BASALT : GILDED; };
  /** Time has gnawed at it: by so many blocks a wall is lower here than it was. */
  const worn = (a: number, b: number, much = 1): number => Math.max(0, Math.round((n.n2(w.X(a, b) / 7 + 90, w.Z(a, b) / 7) - 0.12) * 13 * much));
  /** Rock under everything, down into the magma. */
  const base = (a0: number, b0: number, a1: number, b1: number) => w.box(a0, down, b0, a1, -1, b1, W);
  /** Room for a building in whatever was there, with uneven walls around it. */
  const room = (a0: number, b0: number, a1: number, b1: number, h: number, from = 0) => w.box(a0 - 5, from, b0 - 5, a1 + 5, h, b1 + 5, (a, k, b) => {
    const out = Math.max(a0 - a, a - a1, b0 - b, b - b1, 0);
    return !out || (k >= from + out - 2 && k < h - out * 2 && out + 2.4 * n.n2(w.X(a, b) / 5, w.Z(a, b) / 5 + k / 6) < 4) ? B.AIR : LEAVE;
  });
  /** A block of a house with thick walls and a storey every eight blocks, slits for windows, piers at its corners and a parapet around its roof. */
  const keep = (a0: number, b0: number, a1: number, b1: number, h: number) => {
    base(a0, b0, a1, b1);
    w.box(a0, 0, b0, a1, h + 1, b1, (a, k, b) => {
      const A = Math.min(a - a0, a1 - a), C = Math.min(b - b0, b1 - b), side = Math.min(A, C), top = h - (side < 2 ? worn(a, b) : 0), s = k % STOREY;
      if (k > top) return k === h + 1 && !side && top === h && (a + b) % 4 > 1 ? W(a, k, b) : B.AIR;
      if (A < 3 && C < 3) return A + C ? W(a, k, b) : B.BASALT;
      if (s === STOREY - 1) return side ? W(a, k, b) : POLISHED;
      if (side > 1) return B.AIR;
      const along = A < C ? b - b0 : a - a0;
      return (s === 3 || s === 4) && along % 6 === 3 && A + C > 4 ? (side ? B.AIR : B.BARS) : W(a, k, b);
    });
  };
  const door = (a0: number, k0: number, b0: number, a1: number, k1: number, b1: number) => w.box(a0, k0, b0, a1, k1, b1, B.AIR);
  /** A lantern that hangs under a ceiling. */
  const lamp = (a: number, k: number, b: number) => w.put(a, k, b, B.voxel(B.LANTERN, 1));
  /** And one that stands on something. */
  const light = (a: number, k: number, b: number) => w.put(a, k, b, B.voxel(B.LANTERN, 0));
  /** A bowl of stone with magma in it. */
  const bowl = (a: number, k: number, b: number) => { w.box(a - 1, k, b - 1, a + 1, k + 1, b + 1, (A, h, C) => { const far = Math.abs(A - a) + Math.abs(C - b); return far > 1 ? (h > k ? B.AIR : POLISHED) : far ? POLISHED : h > k ? B.MAGMA : POLISHED; }); };
  const up = (a: number, k: number, b: number, d: number) => w.flight(a, k, b, d, STOREY, 2, STEP, W);

  if (kind === 'bridge') {
    room(-18, -16, 18, 5, 30, -4);
    room(-6, -40, 6, -16, 18, -2);
    keep(-15, 6, 15, 19, 24);
    // two decks, one above the other, on pillars that go down into the magma
    w.box(-4, down, -40, 4, 8, 5, (a, k, b) => {
      const far = Math.abs(a), pier = (b + 40) % 9, stands = pier < 2 && far > 1, gone = n.n2(w.X(a, b) / 6 + 40, w.Z(a, b) / 6) * 0.9 + (-b - 14) / 34;
      if (b < -28 && gone > 0.62) return k < -1 && stands && k < -2 - ((b + 40) & 1) ? W(a, k, b) : LEAVE;
      if (k < -2) return stands ? W(a, k, b) : LEAVE;
      if (k < 0) return W(a, k, b);
      const broken = gone > 0.34;
      if (k === 7) return broken ? B.AIR : far === 4 ? POLISHED : W(a, k, b);
      if (k === 8) return far === 4 && !broken ? RAIL : B.AIR;
      if (far === 4) return stands || (k > 4 && !broken && (pier === 2 || pier === 8) && k > 5) || (k === 6 && !broken) ? W(a, k, b) : k === 0 ? RAIL : B.AIR;
      return B.AIR;
    });
    // the face: a gate for a mouth, gold in the nostrils, and two eyes that glow
    w.box(-5, 14, 2, 5, 19, 5, (a, k, b) => (Math.abs(a) === 5 && (k === 14 || k === 19) ? B.AIR : k === 19 && b === 2 ? B.AIR : k > 14 && k < 18 && Math.abs(a) > 1 && Math.abs(a) < 4 && b < 4 ? (b === 3 && k < 17 ? GOLD : B.AIR) : b === 2 || k === 14 ? POLISHED : W(a, k, b)));
    door(-2, 8, 5, 2, 12, 7); door(-1, 0, 5, 1, 3, 7);
    for (const s of [-1, 1]) {
      for (let k = 8; k < 14; k++) { w.put(s * 3, k, 5, POLISHED); w.put(s * 5, k - 1 + (k > 11 ? 1 : 0), 4, k > 9 ? POLISHED : LEAVE); }
      w.box(Math.min(s * 8, s * 11), 20, 6, Math.max(s * 8, s * 11), 22, 7, (a, k, b) => (b === 6 ? (k === 22 ? GILDED : B.AIR) : B.GLOWSTONE));
      // ears of stone, and magma that runs out of the wall below them
      w.box(Math.min(s * 16, s * 20), 14, 8, Math.max(s * 16, s * 20), 25, 14, (a, k) => (Math.abs(a) - 15 <= (k < 19 ? (k - 13) * 0.9 : (26 - k) * 0.8) ? W(a, k, 0) : LEAVE));
      w.put(s * 13, 16, 7, B.MAGMA); w.put(s * 13, 16, 6, B.MAGMA);
      for (let k = 16; q.y + k > LAVA; k--) w.put(s * 13, k, 5, B.voxel(B.MAGMA, 8));
    }
    up(-12, 0, 17, 1); up(12, 8, 16, 3); up(-12, 16, 17, 1);
    for (const a of [-7, 7]) for (const b of [10, 14]) for (let k = 0; k < 23; k++) if (k % STOREY !== 7) w.put(a, k, b, B.BASALT);
    for (const k of [6, 14, 22]) for (const a of [-11, -4, 4, 11]) lamp(a, k, 11);
    for (const s of [-1, 1]) for (const b of [-4, -13, -22]) light(s * 4, 9, b);
    for (const b of [-6, -15, -24]) lamp(0, 6, b);
    w.chest(12, 0, 9, 3, 'bridge'); w.chest(-12, 16, 9, 1, 'bridge'); w.chest(12, 8, 9, 3, 'bastion'); w.chest(-3, 0, -17, 1, 'bastion');
    for (const [a, k, b] of [[0, 8, -7], [2, 8, -13], [-2, 0, -9], [4, 8, 11], [-4, 16, 11], [4, 0, 11], [9, 16, 12]] as const) w.mark('brock', a, k, b);
    w.mark('guard', 0, 8, 3); w.mark('guard', 1, 16, 9);
  } else if (kind === 'stables') {
    room(-21, -27, 21, 24, 28);
    base(-21, -27, 21, 24);
    for (const s of [-1, 1]) {
      const S = (a0: number, k0: number, b0: number, a1: number, k1: number, b1: number, v: (a: number, k: number, b: number) => number) => w.box(Math.min(s * a0, s * a1), k0, b0, Math.max(s * a0, s * a1), k1, b1, v);
      S(5, -1, -26, 19, -1, 11, (a, _k, b) => { const v = rand3(w.X(a, b), 742, w.Z(a, b), q.seed); return v < 0.72 ? B.voxel(B.NETHERRACK, 1) : v < 0.9 ? B.NETHERRACK : STONE; });
      // walls around three stables, half of them under a roof one can walk on
      S(5, 0, -27, 21, 9, 12, (a, k, b) => {
        const A = Math.abs(a), end = (b + 27) % 13 === 0, h = 8 - (A > 19 ? worn(a, b, 0.7) : 0);
        if (A > 19 || b === -27) return k <= h ? (k === 4 && (b + 100) % 5 === 2 && A === 21 ? B.BARS : k === 4 && (b + 100) % 5 === 2 && A === 20 ? B.AIR : W(a, k, b)) : k === 9 && A === 21 && h === 8 && (b + 100) % 4 > 1 ? RAIL : B.AIR;
        if (k === 7 && A > 13) return A === 14 ? POLISHED : n.n2(w.X(a, b) / 5, w.Z(a, b) / 5 + 70) > 0.42 ? B.AIR : W(a, k, b);
        if (k === 8 && A === 14) return RAIL;
        if (A === 14 && end && k < 7) return B.BASALT;
        return end && k < 2 && A < 20 ? (k ? RAIL : W(a, k, b)) : B.AIR;
      });
    }
    // a way above them, on arches
    w.box(-4, 0, -27, 4, 8, 12, (a, k, b) => {
      const far = Math.abs(a), arch = (b + 27) % 13;
      if (k === 8) return far === 4 ? RAIL : B.AIR;
      if (k === 7) return far === 4 ? POLISHED : W(a, k, b);
      return far > 2 && (arch < 4 || arch > 11 || k > 4) ? W(a, k, b) : B.AIR;
    });
    for (const s of [-1, 1]) for (const b of [-19, -6, 7]) { w.flight(s * 12, 0, b + (s > 0 ? 0 : 1), s > 0 ? 3 : 1, STOREY, 2, STEP, W); for (const c of [0, 1]) for (const a of [4, 5]) { w.put(s * a, 7, b + c, W(a, 7, b)); for (let k = 8; k < 11; k++) w.put(s * a, k, b + c, B.AIR); } }
    base(-3, -35, 3, -28); room(-3, -35, 3, -28, 14); w.flight(-2, 0, -35, 0, STOREY, 5, STEP, W);
    w.box(-2, 7, -27, 2, 7, -27, W); door(-2, 8, -27, 2, 11, -27);
    keep(-21, 13, -8, 24, 16); keep(8, 13, 21, 24, 16); keep(-8, 13, 8, 24, 24);
    door(-1, 8, 12, 1, 11, 14); door(-1, 0, 12, 1, 3, 14);
    for (const s of [-1, 1]) for (const k of [0, 8]) { door(Math.min(s * 7, s * 10), k, 20, Math.max(s * 7, s * 10), k + 2, 20); lamp(s * 14, k + 6, 18); }
    up(-5, 0, 22, 1); up(5, 8, 21, 3); up(-5, 16, 16, 1); lamp(0, 14, 18); lamp(0, 22, 18);
    for (const a of [-17, 17]) for (const b of [-23, -17, -10, -4, 3, 9]) lamp(a, 6, b);
    for (const s of [-1, 1]) for (const b of [-25, -14, -1, 11]) light(s * 4, 9, b);
    for (const s of [-1, 1]) for (const k of [6, 14]) { lamp(s * 18, k, 18); lamp(s * 11, k, 18); } for (const k of [6, 14, 22]) { lamp(-4, k, 17); lamp(4, k, 17); }
    for (const s of [-1, 1]) { w.put(s * 5, 16, 18, GILDED); w.put(s * 5, 17, 18, GOLD); }
    w.chest(-18, 0, 21, 1, 'stable'); w.chest(18, 8, 21, 3, 'stable'); w.chest(-18, 8, 16, 1, 'bastion'); w.chest(4, 16, 21, 3, 'bastion');
    for (const s of [-1, 1]) for (const b of [-22, -16, -9, -4, 5]) if (rand3(s, 743, b, q.seed) < 0.75) w.mark('hog', s * (b & 1 ? 9 : 16), 0, b);
    for (const [a, k, b] of [[0, 8, -20], [2, 8, -8], [-2, 8, 3], [0, 8, 17], [14, 8, 18], [-14, 0, 18]] as const) w.mark('brock', a, k, b);
    w.mark('guard', 0, 16, 18); w.mark('guard', 0, 8, 9);
  } else if (kind === 'houses') {
    room(-23, -24, 23, 24, 29);
    base(-23, -24, 23, 24);
    keep(-23, 13, 23, 24, 24);
    for (const s of [-1, 1]) {
      w.box(Math.min(s * 11, s * 23), 0, -22, Math.max(s * 11, s * 23), 25, 12, (a, k, b) => { // galleries towards the court, and rooms behind them
        const A = Math.abs(a), c = k % STOREY, outer = Math.min(23 - A, b + 22), h = 24 - worn(a, b, outer < 2 || A < 13 ? 1.2 : 0.5);
        if (k > h) return k === 25 && !outer && h === 24 && (a + b + 90) % 4 > 1 ? W(a, k, b) : B.AIR;
        if (c === 7) return A === 11 || !outer ? POLISHED : W(a, k, b);
        if (outer < 2) return (c === 3 || c === 4) && (outer === 23 - A ? b + 100 : a + 100) % 6 === 3 && 23 - A !== b + 22 ? (outer ? B.AIR : B.BARS) : W(a, k, b);
        if (A === 11) return (b + 22) % 5 === 0 ? B.BASALT : c === 0 && k ? RAIL : B.AIR;
        if (A === 16) return c < 3 && (b + 22) % 11 > 4 && (b + 22) % 11 < 7 ? B.AIR : W(a, k, b);
        return A > 16 && (b + 22) % 11 === 0 ? W(a, k, b) : B.AIR;
      });
      up(s * (s > 0 ? 14 : 13), 0, -18, 0); up(s * (s > 0 ? 14 : 13), 8, -4, 0);
      for (const k of [6, 14, 22]) { for (const b of [-16, -5, 6]) lamp(s * 19, k, b); for (const b of [-19, -10, 0, 9]) lamp(s * 12, k, b); }
      bowl(s * 8, 0, -20); bowl(s * 8, 0, 9);
      for (const k of [0, 8]) door(Math.min(s * 12, s * 15), k, 12, Math.max(s * 12, s * 15), k + 2, 14);
      for (const k of [0, 8, 16]) for (const b of [-13, -2, 9]) if (rand3(s, k, b, q.seed) < 0.6) w.put(s * 21, k, b, rand3(s, k, b, q.seed) < 0.25 ? B.voxel(B.BARREL, 0) : rand3(s, k, b, q.seed) < 0.45 ? B.SLABS[2]! : B.voxel(B.CARPET, 2));
    }
    // two bridges across the court
    for (const [k, b] of [[7, 7], [15, 2]] as const) { w.box(-10, k, b, 10, k + 1, b + 3, (a, h, c) => (n.n2(w.X(a, c) / 4 + 20, w.Z(a, c) / 4) > 0.5 && Math.abs(a) < 8 ? B.AIR : h === k ? W(a, h, c) : c === b || c === b + 3 ? RAIL : B.AIR)); for (const s of [-1, 1]) for (let c = 1; c < 3; c++) w.put(s * 11, k + 1, b + c, B.AIR); }
    // the wall at the front, with a gate in it
    w.box(-10, 0, -24, 10, 11, -22, (a, k, b) => (Math.abs(a) < 4 - (k > 5 ? k - 5 : 0) && k < 8 ? B.AIR : k > 10 - worn(a, b, 0.8) ? (k === 11 && b === -24 && worn(a, b, 0.8) === 0 && (a + 90) % 4 > 1 ? W(a, k, b) : B.AIR) : W(a, k, b)));
    // beds of soul sand on both sides of the way to a pillar with a lump of gold on it
    w.box(-8, -1, -17, 8, 0, 3, (a, k, b) => {
      const A = Math.abs(a), bed = A > 2 && (b < -9 || b > -4), rim = bed && (A === 3 || A === 8 || b === -17 || b === -10 || b === -3 || b === 3);
      return !bed ? LEAVE : rim ? (k ? SLAB : W(a, k, b)) : k ? (rand3(w.X(a, b), 744, w.Z(a, b), q.seed) < 0.62 ? B.crop('nether_wart', hash3(w.X(a, b), 745, w.Z(a, b), q.seed) & 3) : B.AIR) : B.SOUL_SAND;
    });
    w.box(-2, 0, -9, 2, 0, -5, (a, _k, b) => (Math.max(Math.abs(a), Math.abs(b + 7)) === 2 ? SLAB : POLISHED));
    for (let k = 1; k < 5; k++) w.put(0, k, -7, k === 4 ? GOLD : k === 1 ? GILDED : B.BASALT);
    for (const s of [-1, 1]) w.put(s, 1, -7, B.voxel(B.LANTERN, 0));
    for (const s of [-1, 1]) for (const b of [-17, -10, -3, 3]) light(s * 3, 1, b);
    door(-1, 0, 12, 1, 3, 14); up(-6, 0, 22, 1); up(6, 8, 21, 3); up(-6, 16, 16, 1); for (const k of [6, 14, 22]) for (const a of [-17, -9, 0, 9, 17]) lamp(a, k, 18);
    w.chest(20, 0, -17, 3, 'bastion'); w.chest(-20, 8, 1, 1, 'bastion'); w.chest(20, 16, -6, 3, 'bastion'); w.chest(9, 8, 21, 2, 'bastion'); if (rand3(1, 745, 1, q.seed) < 0.6) w.chest(-20, 16, -17, 1, 'bastion');
    for (const [a, k, b] of [[0, 0, -14], [5, 0, -7], [-13, 0, -2], [13, 8, 5], [-14, 8, -7], [13, 16, -9], [3, 8, 18], [-12, 8, 18]] as const) w.mark('brock', a, k, b);
    w.mark('guard', 0, 0, 6); w.mark('guard', 2, 16, 18);
  } else {
    const R = 17, H = 34, piece = new Rng(q.seed ^ 0x3c1);
    room(-R, -R, R, R, H + 3); room(-4, -45, 4, -R - 1, 30, 18);
    base(-R, -R, R, R);
    // a hall over a pool of magma: walls with bands and slits, and what is left of a roof
    w.box(-R, 0, -R, R, H + 1, R, (a, k, b) => {
      const A = Math.abs(a), C = Math.abs(b), far = Math.max(A, C), top = H - worn(a, b, 0.8);
      if (far < R - 1) return k < 2 ? B.MAGMA : k === H && far > 8 + 5 * n.n2(w.X(a, b) / 6, w.Z(a, b) / 6) + (A + C) / 9 ? W(a, k, b) : A > 11 && A < 14 && C > 11 && C < 14 ? (k % 10 === 1 ? POLISHED : B.BASALT) : B.AIR;
      if (k > top) return k === H + 1 && far === R && top === H && (a + b + 90) % 4 > 1 ? W(a, k, b) : B.AIR;
      if (A > R - 3 && C > R - 3) return far === R ? B.BASALT : W(a, k, b);
      if (k % 10 === 1) return far === R ? POLISHED : W(a, k, b);
      return k % 10 > 4 && k % 10 < 8 && (A < C ? a + 90 : b + 90) % 6 === 0 ? (far === R ? B.BARS : B.AIR) : W(a, k, b);
    });
    // two galleries around it and a bridge across it from each, hung from the roof
    w.box(-15, 11, -15, 15, 12, 15, (a, k, b) => { const A = Math.abs(a), C = Math.abs(b), far = Math.max(A, C); return far < 12 ? (C < 2 && k === 11 ? W(a, k, b) : LEAVE) : A > 11 && A < 14 && C > 11 && C < 14 ? LEAVE : k === 11 ? (far === 12 ? POLISHED : W(a, k, b)) : far === 12 && !(C < 2) ? RAIL : LEAVE; });
    w.box(-15, 21, -15, 15, 22, 15, (a, k, b) => { const A = Math.abs(a), C = Math.abs(b); return C < 12 ? (A < 2 && k === 21 ? W(a, k, b) : LEAVE) : A > 11 && A < 14 && C < 14 ? LEAVE : k === 21 ? (C === 12 ? POLISHED : W(a, k, b)) : C === 12 && A > 1 ? RAIL : LEAVE; });
    for (const s of [-1, 1]) for (const e of [-1, 1]) { for (let k = 12; k < 33; k++) if (k !== 21) w.put(s * 5, k, e * 2, B.voxel(B.BARS, 1)); w.put(s * 5, 11, e * 2, POLISHED); for (let k = 22; k < 33; k++) w.put(s * 2, k, e * 7, B.voxel(B.BARS, 1)); w.put(s * 2, 21, e * 7, POLISHED); }
    // the hoard itself, on steps in the middle of the pool
    w.box(-6, 0, -6, 6, 3, 6, (a, k, b) => { const far = Math.max(Math.abs(a), Math.abs(b)); return far > (k < 2 ? 6 : 8 - k - 1) ? LEAVE : far === (k < 2 ? 6 : 7 - k) ? (k === 1 || k === 3 ? POLISHED : W(a, k, b)) : k === 3 && rand3(a, 746, b, q.seed) < 0.12 ? GILDED : W(a, k, b); });
    for (let d = 0; d < 4; d++) for (const [k, far] of [[2, 6], [3, 5]] as const) for (let e = -1; e <= 1; e++) w.put([0, far, 0, -far][d]! + (d & 1 ? 0 : e), k, [far, 0, -far, 0][d]! + (d & 1 ? e : 0), STEP | (w.face(d) << 8));
    const heap = [-1, 1].flatMap((s) => [-1, 1].flatMap((e) => ([[3, 4, 3], [2, 4, 3], [3, 4, 2], [3, 5, 3], [2, 5, 2]] as const).map(([a, k, b]) => [a * s, k, b * e] as const)));
    for (const s of [-1, 1]) for (const e of [-1, 1]) w.put(2 * s, 4, 2 * e, POLISHED);
    for (let much = piece.int(12, 19); much > 0; much--) { const [a, k, b] = heap.splice(piece.int(0, heap.length - 1), 1)[0]!; if (k === 5 && a * a === 9) w.put(a, 4, b, GOLD); w.put(a, k, b, GOLD); }
    w.put(0, 4, 0, cageFor('magma_slime')); w.mark('slime', 0, 4, 0);
    w.chest(0, 4, 3, 2, 'treasure'); if (piece.chance(0.7)) w.chest(0, 4, -3, 0, 'treasure');
    // ways up: from the hoard to the lower gallery, and from there to the upper one
    w.box(4, 0, -11, 15, 1, -9, (a, k, b) => (k ? POLISHED : W(a, k, b))); w.box(4, 0, -9, 6, 1, -6, W);
    w.flight(14, 2, -10, 0, 10, 2, STEP, W);
    w.flight(-14, 12, 2, 0, 10, 2, STEP, LEAVE); door(-15, 22, 12, -14, 24, 12);
    // and the bridge by which one comes in, high above everything
    w.box(-3, down, -45, 3, 22, -R - 1, (a, k, b) => {
      const far = Math.abs(a), pier = (b + 45) % 10, gone = n.n2(w.X(a, b) / 5 + 40, w.Z(a, b) / 5) * 0.8 + (-b - 22) / 26;
      if (k < 20) return pier < 3 && (far < 3 || k > 17) && b > -44 + (k & 1) ? W(a, k, b) : k > 17 && pier === 3 + (19 - k) && far < 3 ? W(a, k, b) : LEAVE;
      if (gone > 0.62) return k === 22 ? B.AIR : LEAVE;
      return k === 22 ? (far === 3 ? RAIL : B.AIR) : far === 3 ? POLISHED : W(a, k, b);
    });
    door(-1, 22, -R, 1, 26, -R + 1); w.box(-3, 22, -R, 3, 28, -R, (a, k) => (Math.abs(a) < 2 && k < 27 ? LEAVE : POLISHED));
    w.chest(-15, 12, -14, 1, 'bastion'); w.chest(15, 22, 14, 3, 'bastion'); for (const s of [-1, 1]) {
      for (const e of [-1, 1]) { light(s * 6, 13, e * 12); light(s * 6, 23, e * 12); light(e * 12, 13, s * 6); lamp(s * 8, 20, e * 13); }
      lamp(s * 6, 10, 0); lamp(0, 20, s * 6); light(s * 11, 23, 12); light(s * 11, 23, -12); light(s * 3, 23, -20); light(s * 3, 23, -27);
    }
    for (const [a, k, b] of [[14, 12, 8], [-14, 12, -6], [7, 22, -14], [-7, 22, -14], [0, 22, -24], [4, 22, 14], [-6, 12, 14]] as const) w.mark('brock', a, k, b);
    w.mark('guard', -4, 4, 0); w.mark('guard', 4, 4, -1); w.mark('guard', 0, 12, 0);
  }
}
