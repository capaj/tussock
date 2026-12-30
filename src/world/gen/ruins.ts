import { Rng, hash3, rand3 } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { cageFor } from '../caged.ts';
import { ID as PIECE } from '../furniture.ts';
import { bastionAt, buildBastion } from './bastions.ts';
import { DUNGEONS, MINES, buildDungeon, buildMine, dungeonAt, mineAt, type Taken } from './mines.ts';
import { PYRAMIDS, buildPyramid, pyramidAt } from './pyramids.ts';
import { VILLAGES, buildVillage, villageIn } from './villages.ts';
import { SPIRES, SPRAWL, buildSpire, spireAt } from './spires.ts';
import { END, HUB, LAVA, NETHER, OVERWORLD, realmOf, type Realm } from '../realms.ts';
import { homesteadAt } from './structures.ts';
import { Biome, SEA, WORLD_H, newColumn, type Terrain } from './terrain.ts';

/**
 * What others have built, or left behind, in all worlds: villages, old mines and dungeons, desert pyramids, broken portals, strongholds, fortresses and bastions in the Nether, cities in the deep and cities in the End.
 * Each lies somewhere in its own large square of the map, so that whoever asks about a place has to look at few of them.
 */
export type RuinKind = 'village' | 'mine' | 'dungeon' | 'pyramid' | 'portal' | 'hold' | 'fort' | 'city' | 'bastion' | 'spire';
/** Everything between two corners, both included. */
export interface Box { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
export interface Ruin {
  kind: RuinKind;
  /** The same in every session, for worlds that have to do without it. */
  key: string;
  seed: number;
  /** Its middle, and the lowest floor of it. */
  x: number; y: number; z: number;
  /** Everything it consists of lies in here. */
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number;
  /** What the builder wants to remember about it. */
  plan: unknown;
  /** The parts of one that is spread out so far that most of what lies between its corners is not touched by it. */
  rooms?: readonly Box[];
}
/** What lies in a chest, see game/loot.ts. */
export type Hoard = 'pyramid' | 'portal' | 'hold' | 'library' | 'fort' | 'city' | 'ice' | 'bastion' | 'bridge' | 'stable' | 'treasure' | 'spire' | 'mine' | 'dungeon'
  | 'home_plains' | 'home_desert' | 'home_savanna' | 'home_taiga' | 'home_snowy' | 'smithy' | 'mapmaker' | 'weavery' | 'masonry' | 'chapel' | 'fishery' | 'lodge' | 'butcher';
/** Places that creatures or people care about: the portal of a stronghold, platforms of blazes, the middle of a city, spawners, carts that have been left behind; in a village the bell, homes of its people, of those who are none any more, and of their animals. */
export type Mark = 'gate' | 'nest' | 'blaze' | 'heart' | 'slime' | 'brock' | 'guard' | 'hog' | 'limpet' | 'wings' | 'brew' | 'cage' | 'cart' | 'bell' | 'folk' | 'lost' | 'golem' | 'cat' | 'beast';
export interface Findings { chests: { x: number; y: number; z: number; hoard: Hoard }[]; marks: { what: Mark; x: number; y: number; z: number; f: number }[] }

/** Whoever builds something: into a chunk, or only in thought, to find out where the chests are. */
export interface Hand { put(x: number, y: number, z: number, v: number): void; get(x: number, y: number, z: number): number; chest(x: number, y: number, z: number, f: number, hoard: Hoard): void; mark(what: Mark, x: number, y: number, z: number, f?: number): void; /** Is anything between these to be built at all? */ near(x0: number, z0: number, x1: number, z1: number): boolean; /** Only the chests and marks are wanted. */ dry?: boolean; /** Hears about the top of every chimney with a fire below. */ smoke?(x: number, y: number, z: number): void }

const DX = [0, 1, 0, -1] as const, DZ = [1, 0, -1, 0] as const;
const c = newColumn();
const memo = new Map<string, Ruin | null>();
/** Asks once and remembers. */
function once(key: string, find: () => Ruin | null): Ruin | null {
  let r = memo.get(key);
  if (r === undefined) { if (memo.size > 3000) memo.clear(); memo.set(key, (r = find())); }
  return r;
}

// ------------------------------------------------------------------ ruined portals

const PORTALS = 640;
interface Wreck { w: number; h: number; axis: number; under: boolean; cold: boolean; moss: number; giant: boolean }
/** Is there a homestead within so many blocks? */
function peopled(t: Terrain, x: number, z: number, r: number): boolean {
  const i0 = Math.floor((x - r) / 224), i1 = Math.floor((x + r) / 224), j0 = Math.floor((z - r) / 224), j1 = Math.floor((z + r) / 224);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const s = homesteadAt(t, i, j); if (s && x > s.x - r && x < s.x + s.w + r && z > s.z - r && z < s.z + s.d + r) return true; }
  return false;
}
function portalAt(t: Terrain, realm: Realm, i: number, j: number): Ruin | null {
  const key = `p${realm}:${i}:${j}`;
  return once(`${t.seed}${key}`, () => {
    const seed = hash3(i, 700 + realm, j, t.seed), r = new Rng(seed);
    for (let tries = 0; tries < 6; tries++) {
      const x = HUB[realm] + i * PORTALS + r.int(8, 408), z = j * PORTALS + r.int(8, 408), giant = r.chance(0.05), w = giant ? r.int(6, 8) : r.int(4, 5), h = giant ? r.int(8, 9) : r.int(5, 6), axis = r.int(0, 1), under = realm === OVERWORLD && r.chance(0.4);
      if (realmOf(x - 16) !== realm || realmOf(x + 16) !== realm) return null;
      let y: number, cold = false, moss = 0.2;
      if (realm === NETHER) y = r.int(LAVA + 1, 90);
      else {
        t.sample(x, z, c, true);
        const h0 = Math.ceil(c.h), b = c.biome;
        cold = c.temp < -0.2; moss = b === Biome.Ocean || b === Biome.Marsh ? 0.8 : b === Biome.Broadleaf ? 0.5 : 0.2;
        if (under) y = Math.max(12, Math.min(h0 - h - 6, r.int(15, 60)));
        else {
          if (peopled(t, x, z, 14)) continue;
          let lo = h0, hi = h0;
          for (const [dx, dz] of [[-5, -5], [5, -5], [-5, 5], [5, 5]] as const) { t.sample(x + dx, z + dz, c, true); lo = Math.min(lo, c.h); hi = Math.max(hi, c.h); }
          if (hi - lo > 7 && tries < 5) continue;
          y = Math.max(8, Math.round((lo + h0) / 2)) - (b === Biome.Dunes ? r.int(1, 3) : 0);
        }
      }
      const plan: Wreck = { w, h, axis, under: under || realm === NETHER, cold, moss, giant }, reach = 7 + (giant ? 4 : 0);
      return { kind: 'portal', key, seed, x, y, z, x0: x - reach, y0: y - 6, z0: z - reach, x1: x + reach, y1: y + h + 3, z1: z + reach, plan };
    }
    return null;
  });
}
function buildPortal(t: Terrain, q: Ruin, o: Hand) {
  const p = q.plan as Wreck, r = new Rng(q.seed ^ 0x5bd1), reach = q.x1 - q.x, half = Math.floor(p.w / 2), nether = realmOf(q.x) === NETHER, own = nether ? (x: number, y: number, z: number) => B.ALIASES.get(rand3(x, y, z, q.seed) < 0.6 ? 'blackstone_bricks' : 'blackstone')! : null;
  const at = (a: number, y: number, b: number, v: number) => { if (p.axis) o.put(q.x + b, y, q.z + a, v); else o.put(q.x + a, y, q.z + b, v); };
  const old = (x: number, y: number, z: number) => own?.(x, y, z) ?? (rand3(x, y, z, q.seed) < p.moss ? B.MOSSY_RUBBLE : rand3(z, y, x, q.seed) < 0.25 ? B.RUBBLE : B.ASHLAR);
  // a patch of the Nether that has spread into the ground, thinner towards its edge
  for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) {
    const X = q.x + (p.axis ? b : a), Z = q.z + (p.axis ? a : b), d = Math.hypot(a * 0.9, b) / reach + 0.35 * (rand3(X, 1, Z, q.seed) - 0.5);
    const core = Math.abs(a) <= half + 1 && Math.abs(b) <= 1;
    if (core || d < 0.78) for (let k = 0; k < p.h + 2; k++) { const v = o.get(X, q.y + k, Z); if (p.under ? core || d < 0.55 : B.idOf(v) !== B.WATER && (core || d < 0.5)) at(a, q.y + k, b, !p.under && q.y + k < SEA - 1 && !nether ? B.WATER : B.AIR); }
    if (d > 0.9 && !core) continue;
    const roll = rand3(X, 2, Z, q.seed);
    if (d < 0.7 || core || roll < 0.5) at(a, q.y - 1, b, roll < 0.07 && !core && !p.cold ? (nether || q.y > SEA || p.under ? B.MAGMA : B.NETHERRACK) : roll > 0.82 ? old(X, q.y - 1, Z) : B.NETHERRACK);
    for (let k = 2; k < 7; k++) { const v = o.get(X, q.y - k, Z); if (B.SOLID[v & 255] && k > 2) break; if (d < 0.75 || core) at(a, q.y - k, b, roll < 0.4 ? old(X, q.y - k, Z) : B.NETHERRACK); }
  }
  // the frame, or what is left of it
  const left = -half, right = left + p.w - 1, top = q.y + p.h - 1, holes = r.int(2, p.giant ? 9 : 5), ring: [number, number][] = [];
  for (let a = left; a <= right; a++) { ring.push([a, q.y - 1]); ring.push([a, top - 1]); }
  for (let y = q.y; y < top - 1; y++) ring.push([left, y], [right, y]);
  const gone = new Set<number>();
  for (let k = 0; k < holes; k++) { const n = r.int(0, ring.length - 1); if (ring[n]![1] > q.y || r.chance(0.3)) gone.add(n); }
  ring.forEach(([a, y], n) => { const weeps = r.chance(0.15); if (!gone.has(n)) at(a, y, 0, B.voxel(B.OBSIDIAN, weeps ? 1 : 0)); });
  // the walls it was set into
  for (const side of [left - 1, right + 1]) { const tall = r.int(1, p.h - 1); for (let k = 0; k < tall; k++) at(side, q.y + k, 0, old(q.x + side, q.y + k, q.z)); if (r.chance(0.5)) at(side, q.y, r.chance(0.5) ? 1 : -1, old(q.x, q.y, q.z + side)); }
  for (let k = r.int(0, p.giant ? 6 : 3); k > 0; k--) at(r.int(left - 1, right + 1), q.y + (r.chance(0.6) ? 0 : p.h - 1), r.chance(0.5) ? 2 : -2, r.chance(0.55) ? B.ALIASES.get('gold_block')! : B.voxel(B.OBSIDIAN, r.int(0, 1)));
  if (r.chance(0.6)) for (const [a, k] of [[left - 2, 0], [right + 2, 0], [right + 2, 1]] as const) at(a, q.y + k, 0, old(q.x + a, q.y + k, q.z));
  if (!p.giant || r.chance(0.5)) for (let a = left; a <= right; a++) if (r.chance(0.35)) at(a, top, 0, B.SLABS[2]!);
  const a = r.chance(0.5) ? left - 2 : right + 2, b = r.chance(0.5) ? 1 : -1, X = q.x + (p.axis ? b : a), Z = q.z + (p.axis ? a : b);
  o.put(X, q.y - 1, Z, old(X, q.y - 1, Z)); o.put(X, q.y + 1, Z, B.AIR);
  o.chest(X, q.y, Z, p.axis ? (b > 0 ? 1 : 3) : b > 0 ? 0 : 2, 'portal');
}

// ------------------------------------------------------------------ strongholds

/** In eight rings around the middle of the world: how many in each, and between which distances. */
const RINGS = [[3, 1280, 2816], [6, 4352, 5888], [10, 7424, 8960], [15, 10496, 12032], [21, 13568, 15104], [28, 16640, 18176], [36, 19712, 21248], [9, 22784, 24320]] as const;
const HOLDS = new Map<number, readonly { x: number; z: number }[]>();
/** Where the strongholds of a world are, the innermost first. */
export function strongholds(seed: number): readonly { x: number; z: number }[] {
  let all = HOLDS.get(seed >>> 0);
  if (!all) {
    const r = new Rng(hash3(77, 710, 3, seed)), out: { x: number; z: number }[] = [];
    for (const [n, near, far] of RINGS) { const turn = r.range(0, Math.PI * 2); for (let k = 0; k < n; k++) { const a = turn + ((k + r.range(-0.12, 0.12)) / n) * Math.PI * 2, d = r.range(near, far); out.push({ x: Math.round(Math.cos(a) * d), z: Math.round(Math.sin(a) * d) }); } }
    HOLDS.set(seed >>> 0, (all = out));
  }
  return all;
}
/** From wall to wall of one room, and how high above the lower floor the upper one is. */
const PITCH = 14, STOREY = 10, REACH = 3;
type RoomKind = 'way' | 'cross' | 'cells' | 'books' | 'store' | 'stairs' | 'gate';
/** Sides: bits 0-3 which of its walls have a door, in the order +z +x -z -x. */
interface Room { i: number; j: number; up: number; kind: RoomKind; doors: number; from: number; style: number }
function holdAt(t: Terrain, n: number): Ruin {
  const { x, z } = strongholds(t.seed)[n]!, key = `h${n}`;
  return once(`${t.seed}${key}`, () => {
    const seed = hash3(n, 711, 0, t.seed), r = new Rng(seed), y = 12, rooms = new Map<string, Room>(), id = (i: number, j: number, up: number) => `${i},${j},${up}`;
    const first: Room[] = [0, 1].map((up) => { const q: Room = { i: 0, j: 0, up, kind: 'stairs', doors: 0, from: 0, style: r.int(0, 3) }; rooms.set(id(0, 0, up), q); return q; });
    const far = new Map<Room, number>(first.map((q) => [q, 0]));
    for (const up of [0, 1]) {
      const want = up ? r.int(5, 7) : r.int(12, 15), grown = [first[up]!];
      for (let guard = 0; grown.length < want && guard < 400; guard++) {
        const at = r.chance(0.65) ? grown[grown.length - 1]! : r.pick(grown), f = r.int(0, 3), i = at.i + DX[f]!, j = at.j + DZ[f]!;
        if (Math.abs(i) > REACH || Math.abs(j) > REACH || rooms.has(id(i, j, up))) continue;
        const roll = r.next(), q: Room = { i, j, up, kind: roll < 0.42 ? 'way' : roll < 0.68 ? 'cross' : roll < 0.84 ? 'cells' : 'store', doors: 1 << ((f + 2) & 3), from: (f + 2) & 3, style: r.int(0, 3) };
        at.doors |= 1 << f; rooms.set(id(i, j, up), q); far.set(q, far.get(at)! + 1); grown.push(q);
      }
      const ends = grown.filter((q) => q.kind !== 'stairs' && !(q.doors & (q.doors - 1))).sort((a, b) => far.get(b)! - far.get(a)!);
      if (!up) { ends[0]!.kind = 'gate'; if (ends[1]) ends[1].kind = 'books'; if (ends[2]) ends[2].kind = 'store'; } else if (ends[0]) ends[0].kind = 'books';
    }
    for (const q of rooms.values()) if (q.doors === 15 && (q.kind === 'cells' || q.kind === 'store')) q.kind = 'cross'; // these need one wall without a door
    const all = [...rooms.values()], xs = all.map((q) => q.i), zs = all.map((q) => q.j), h = 8;
    return { kind: 'hold', key, seed, x, y, z, x0: x + Math.min(...xs) * PITCH - 1, y0: y - 1, z0: z + Math.min(...zs) * PITCH - 1, x1: x + (Math.max(...xs) + 1) * PITCH + 1, y1: y + STOREY + h + 1, z1: z + (Math.max(...zs) + 1) * PITCH + 1, plan: all };
  })!;
}
/** Old masonry, the same whichever room it is asked for. */
const masonry = (x: number, y: number, z: number, seed: number) => { const n = rand3(x, y, z, seed); return n < 0.46 ? B.ASHLAR : n < 0.76 ? B.MOSSY_RUBBLE : B.RUBBLE; };
function buildHold(t: Terrain, q: Ruin, o: Hand) {
  const rooms = q.plan as Room[], W = (x: number, y: number, z: number) => o.put(x, y, z, masonry(x, y, z, q.seed));
  const seen = rooms.filter((m) => { const x = q.x + m.i * PITCH, z = q.z + m.j * PITCH; return o.near(x, z, x + PITCH, z + PITCH); });
  /** Walls, floor and ceiling around whatever `open` says, up to `h` above the floor. */
  const hollow = (x: number, y: number, z: number, h: number, open: (a: number, b: number) => boolean) => {
    for (let b = 0; b <= PITCH; b++) for (let a = 0; a <= PITCH; a++) {
      const free = a > 0 && b > 0 && a < PITCH && b < PITCH && open(a, b);
      let edge = false;
      if (!free) for (let k = -1; k <= 1 && !edge; k++) for (let i = -1; i <= 1; i++) if (a + i > 0 && b + k > 0 && a + i < PITCH && b + k < PITCH && open(a + i, b + k)) { edge = true; break; }
      if (!free && !edge) continue;
      for (let k = -1; k <= h; k++) if (free && k >= 0 && k < h) o.put(x + a, y + k, z + b, B.AIR); else W(x + a, y + k, z + b);
    }
  };
  const mid = PITCH / 2;
  for (const m of seen) {
    const x = q.x + m.i * PITCH, y = q.y + m.up * STOREY, z = q.z + m.j * PITCH, r = new Rng(hash3(m.i, 712 + m.up, m.j, q.seed)), arm = (a: number, b: number, wide: number) => Math.abs(a - mid) <= wide && Math.abs(b - mid) <= wide || [0, 1, 2, 3].some((f) => m.doors & (1 << f) && (DX[f] ? Math.abs(b - mid) <= 1 && (a - mid) * DX[f]! >= 0 : Math.abs(a - mid) <= 1 && (b - mid) * DZ[f]! >= 0));
    // what is placed in a room is turned so that one comes in from its lower side
    const turn = m.from, T = (a: number, k: number, b: number, v: number) => { const [X, Z] = around(a, b, turn); o.put(x + X, y + k, z + Z, v); }, face = (f: number) => (f + turn + 2) & 3;
    const torch = (a: number, k: number, b: number, f: number) => T(a, k, b, B.voxel(B.TORCH, 1 + face(f)));
    switch (m.kind) {
      case 'way': {
        hollow(x, y, z, 4, (a, b) => arm(a, b, 1));
        if (m.style === 0) o.chest(x + mid, y, z + mid, m.from, 'hold'); else if (m.style === 1) o.put(x + mid, y + 2, z + mid + 1, m.doors & 1 ? B.AIR : B.voxel(B.TORCH, 3));
        break;
      }
      case 'cross': {
        hollow(x, y, z, 6, (a, b) => arm(a, b, 5));
        if (m.style === 1) { // a fountain
          for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) o.put(x + mid + a, y, z + mid + b, Math.max(Math.abs(a), Math.abs(b)) === 2 ? B.SLABS[2]! : B.WATER);
          for (let k = 0; k < 3; k++) W(x + mid, y + k, z + mid);
          o.put(x + mid, y + 3, z + mid, B.WATER);
        } else if (m.style === 2) { // boards to climb up to, and something in a chest
          for (let b = 2; b <= PITCH - 2; b++) for (let a = 2; a <= PITCH - 2; a++) if (Math.max(Math.abs(a - mid), Math.abs(b - mid)) > 2) o.put(x + a, y + 3, z + b, B.OAK_PLANKS);
          for (const [a, b] of [[4, 4], [10, 4], [4, 10], [10, 10]] as const) for (let k = 0; k < 3; k++) o.put(x + a, y + k, z + b, B.PINE_LOG);
          for (let k = 0; k < 4; k++) o.put(x + 2, y + k, z + 3, B.voxel(B.LADDER, 1));
          o.chest(x + 3, y + 4, z + 11, 1, 'hold');
        } else { for (let k = 0; k < 6; k++) W(x + mid, y + k, z + mid); for (let f = 0; f < 4; f++) o.put(x + mid + DX[f]!, y + 3, z + mid + DZ[f]!, B.voxel(B.TORCH, 1 + f)); }
        break;
      }
      case 'store': {
        hollow(x, y, z, 5, (a, b) => arm(a, b, 4));
        for (let k = 0; k < 3; k++) for (const [a, b] of [[4, 4], [10, 4], [4, 10], [10, 10]] as const) W(x + a, y + k, z + b);
        const f = [0, 1, 2, 3].find((d) => !(m.doors & (1 << d))) ?? 0;
        if (m.style & 1) for (let k = 0; k < 5; k++) o.put(x + (r.chance(0.5) ? 3 : 11), y, z + r.int(4, 10), B.voxel(B.BARREL, 0));
        o.chest(x + mid + DX[f]! * 4, y, z + mid + DZ[f]! * 4, (f + 2) & 3, 'hold');
        o.put(x + mid, y + 4, z + mid, B.voxel(B.LANTERN, 1));
        break;
      }
      case 'cells': { // three cells along one side, behind bars
        hollow(x, y, z, 5, (a, b) => arm(a, b, 5));
        const f = [0, 1, 2, 3].find((d) => !(m.doors & (1 << d))) ?? 0, C = (a: number, k: number, b: number, v: number) => { const [X, Z] = around(a, b, (f + 2) & 3); o.put(x + X, y + k, z + Z, v); };
        for (let a = 2; a <= 12; a++) for (let k = 0; k < 5; k++) { const wall = k > 2 || a === 5 || a === 9; const [X, Z] = around(a, 9, (f + 2) & 3); if (wall || a === 2 || a === 12) W(x + X, y + k, z + Z); else C(a, k, 9, B.BARS); }
        for (const a of [5, 9]) for (let b = 10; b <= 12; b++) for (let k = 0; k < 5; k++) { const [X, Z] = around(a, b, (f + 2) & 3); W(x + X, y + k, z + Z); }
        for (const a of [3, 7, 11]) { C(a, 0, 9, B.voxel(B.IRON_DOOR, (f + 2) & 3)); C(a, 1, 9, B.voxel(B.IRON_DOOR, ((f + 2) & 3) | 8)); }
        break;
      }
      case 'books': {
        const tall = m.up ? 7 : 8;
        hollow(x, y, z, tall, () => true);
        for (let b = 2; b <= 12; b++) for (const a of [1, 13]) for (let k = 0; k < tall - 1; k++) T(a, k, b, b % 4 === 0 ? B.PINE_LOG : k === 3 ? B.OAK_PLANKS : B.BOOKSHELF);
        for (let a = 2; a <= 12; a++) for (let k = 0; k < tall - 1; k++) T(a, k, 13, a % 4 === 3 ? B.PINE_LOG : k === 3 ? B.OAK_PLANKS : B.BOOKSHELF);
        for (const b of [4, 7, 10]) for (let a = 4; a <= 10; a++) if (a !== mid) for (let k = 0; k < 3; k++) T(a, k, b, B.BOOKSHELF);
        for (let b = 2; b <= 12; b++) for (let a = 2; a <= 12; a++) if (a < 4 || a > 10 || b > 11) T(a, 3, b, B.OAK_PLANKS);
        for (let b = 2; b <= 11; b++) for (const a of [3, 11]) T(a, 4, b, B.FENCE);
        for (let a = 3; a <= 11; a++) T(a, 4, 12, a === mid ? B.AIR : B.FENCE);
        for (let k = 0; k < 4; k++) T(2, k, 1, B.voxel(B.LADDER, face(0)));
        T(2, 3, 2, B.OAK_PLANKS);
        for (const b of [4, 10]) for (let k = 1; k < 3; k++) T(mid, tall - k, b, k === 1 ? B.FENCE : B.voxel(B.LANTERN, 1));
        chest(2, 4, 12, 2, 'library'); chest(12, 0, 12, 2, 'library');
        T(mid, 0, 12, B.CARPET); T(6, 0, 12, PIECE.armchair ? B.voxel(PIECE.armchair, face(2)) : B.AIR);
        break;
      }
      case 'stairs': { // both storeys in one shaft, around a pillar
        if (m.up) hollow(x, y, z, 6, (a, b) => arm(a, b, 3)); else hollow(x, y, z, 5, (a, b) => arm(a, b, 3));
        break;
      }
      case 'gate': {
        hollow(x, y, z, 8, () => true);
        // two channels of magma along the walls, behind a kerb, and the pool under the portal
        for (const a of [1, 13]) for (let b = 2; b <= 6; b++) { T(a, -1, b, b === 2 || b === 6 ? B.ASHLAR : B.MAGMA); T(a + (a === 1 ? 1 : -1), 0, b, B.SLABS[2]!); }
        for (let b = 6; b <= 12; b++) for (let a = 4; a <= 10; a++) { const rim = Math.max(Math.abs(a - 7), Math.abs(b - 9)); if (rim === 3) for (let k = 0; k < 3; k++) TW(a, k, b); else if (rim === 2) for (let k = 0; k < 3; k++) TW(a, k, b); else { T(a, 0, b, B.MAGMA); } }
        for (let s = 0; s < 3; s++) for (let a = 6; a <= 8; a++) { T(a, s, 3 + s, B.voxel(B.STAIRS[2]!, face(2))); for (let k = 0; k < s; k++) TW(a, k, 3 + s); }
        for (let a = 4; a <= 10; a++) for (let b = 6; b <= 12; b++) if (Math.max(Math.abs(a - 7), Math.abs(b - 9)) === 3 && (b > 6 || a < 6 || a > 8)) T(a, 3, b, a % 2 && b % 2 ? B.SLABS[2]! : B.AIR);
        for (let k = -1; k <= 1; k++) for (const [a, b, f] of [[7 + k, 7, 0], [7 + k, 11, 2], [5, 9 + k, 1], [9, 9 + k, 3]] as const) T(a, 3, b, B.voxel(B.END_FRAME, face(f) | (rand3(q.x + a, 713, q.z + b, q.seed) < 0.1 ? 4 : 0)));
        // light falls through bars onto it
        for (const a of [1, 13]) for (const b of [8, 10, 12]) { T(a, 3, b, B.voxel(B.LANTERN, 0)); TW(a, 2, b); }
        torch(5, 3, 1, 0); torch(9, 3, 1, 0);
        { const [X, Z] = around(7, 9, turn), [sx, sz] = around(7, 4, turn); o.mark('gate', x + X, y + 3, z + Z, turn); o.put(x + sx, y + 2, z + sz, cageFor('silverfish')); o.mark('nest', x + sx, y + 2, z + sz); }
        break;
      }
    }
    function TW(a: number, k: number, b: number) { const [X, Z] = around(a, b, turn); W(x + X, y + k, z + Z); }
    function chest(a: number, k: number, b: number, f: number, hoard: Hoard) { const [X, Z] = around(a, b, turn); o.chest(x + X, y + k, z + Z, face(f), hoard); }
  }
  for (const m of seen) if (m.kind === 'stairs' && !m.up) { // steps wind up around the pillar, eight to a turn
    const x = q.x + mid, z = q.z + mid, LOOP = [[-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0]] as const;
    for (let k = 5; k < STOREY; k++) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (Math.max(Math.abs(a), Math.abs(b)) < 2) o.put(x + a, q.y + k, z + b, B.AIR); else if (k < STOREY - 1) W(x + a, q.y + k, z + b);
    for (let k = 0; k < STOREY + 3; k++) W(x, q.y + k, z);
    for (let k = 0; k < STOREY * 2; k++) { const [a, b] = LOOP[(k + 1) & 7]!; o.put(x + a, q.y + (k >> 1), z + b, B.voxel(B.SLABS[2]!, k & 1)); if (k & 1) for (let up = 1; up < 3; up++) if ((k >> 1) + up < STOREY + 3) o.put(x + a, q.y + (k >> 1) + up, z + b, B.AIR); }
  }
  // doorways last, because two rooms share the wall
  for (const m of seen) for (let f = 0; f < 2; f++) if (m.doors & (1 << f)) {
    const x = q.x + m.i * PITCH + mid + DX[f]! * mid, y = q.y + m.up * STOREY, z = q.z + m.j * PITCH + mid + DZ[f]! * mid, other = rooms.find((n) => n.up === m.up && n.i === m.i + DX[f]! && n.j === m.j + DZ[f]!), roll = rand3(x, 714, z, q.seed), gate = m.kind === 'gate' || other?.kind === 'gate';
    for (let s = -1; s <= 1; s++) for (let k = -1; k < 4; k++) { const X = x + s * DZ[f]!, Z = z + s * DX[f]!; if (k < 0 || k > 2 || (s && !gate && roll < 0.7)) W(X, y + k, Z); else o.put(X, y + k, Z, s && roll < 0.85 ? B.BARS : B.AIR); }
    if (roll < 0.3 && !gate) { o.put(x, y, z, B.voxel(B.DOOR, f)); o.put(x, y + 1, z, B.voxel(B.DOOR, f | 8)); W(x, y + 2, z); }
  }
}
/** Turns a place in a room, seen from its door in the lower wall, so that the door is on side `f`. */
const around = (a: number, b: number, f: number): [number, number] => (f === 2 ? [a, b] : f === 0 ? [PITCH - a, PITCH - b] : f === 3 ? [b, PITCH - a] : [PITCH - b, a]);

// ------------------------------------------------------------------ fortresses in the Nether

const FORTS = 432, SPAN = 18, FORT_REACH = 3;
type FortKind = 'bridge' | 'cross' | 'blaze' | 'wart' | 'chest' | 'ruin';
interface Wing { i: number; j: number; kind: FortKind; doors: number; from: number }
function fortAt(t: Terrain, i: number, j: number): Ruin | null {
  const key = `f${i}:${j}`;
  return once(`${t.seed}${key}`, () => {
    const seed = hash3(i, 720, j, t.seed), r = new Rng(seed);
    if (!r.chance(0.4)) return null;
    const x = HUB[NETHER] + i * FORTS + r.int(0, 367), z = j * FORTS + r.int(0, 367), y = r.int(56, 64), wings = new Map<string, Wing>(), far = new Map<Wing, number>();
    if (realmOf(x - 80) !== NETHER) return null;
    const first: Wing = { i: 0, j: 0, kind: 'cross', doors: 0, from: 0 }, grown = [first], want = r.int(16, 23);
    wings.set('0,0', first); far.set(first, 0);
    for (let guard = 0; grown.length < want && guard < 500; guard++) {
      const at = r.chance(0.55) ? grown[grown.length - 1]! : r.pick(grown), f = r.int(0, 3), a = at.i + DX[f]!, b = at.j + DZ[f]!;
      if (Math.abs(a) > FORT_REACH || Math.abs(b) > FORT_REACH || wings.has(`${a},${b}`)) continue;
      const w: Wing = { i: a, j: b, kind: r.chance(0.24) ? 'cross' : 'bridge', doors: 1 << ((f + 2) & 3), from: (f + 2) & 3 };
      at.doors |= 1 << f; wings.set(`${a},${b}`, w); far.set(w, far.get(at)! + 1); grown.push(w);
    }
    const ends = grown.filter((w) => w !== first && !(w.doors & (w.doors - 1))).sort((a, b) => far.get(b)! - far.get(a)!);
    ends.forEach((w, k) => { w.kind = (['blaze', 'wart', 'chest', 'blaze', 'chest'] as const)[k] ?? 'ruin'; });
    const all = [...wings.values()], xs = all.map((q) => q.i), zs = all.map((q) => q.j);
    return { kind: 'fort', key, seed, x, y, z, x0: x + Math.min(...xs) * SPAN, y0: LAVA - 12, z0: z + Math.min(...zs) * SPAN, x1: x + (Math.max(...xs) + 1) * SPAN, y1: y + 14, z1: z + (Math.max(...zs) + 1) * SPAN, plan: all };
  });
}
function buildFort(t: Terrain, q: Ruin, o: Hand) {
  const bricks = B.voxel(B.BRICK, 1), rail = B.NETHER_WALL, mid = SPAN / 2;
  for (const m of q.plan as Wing[]) {
    const x = q.x + m.i * SPAN, z = q.z + m.j * SPAN, y = q.y;
    if (!o.near(x, z, x + SPAN, z + SPAN)) continue;
    /** One column: what lies at floor height, how high above it is room, and whether a pillar goes down from here. */
    const col = (a: number, b: number, floor: number, room: number, down = false) => {
      for (let k = 0; k < room; k++) o.put(x + a, y + floor + k, z + b, B.AIR);
      o.put(x + a, y + floor - 1, z + b, bricks); o.put(x + a, y + floor - 2, z + b, bricks);
      if (down) for (let k = y + floor - 3; k > LAVA - 12; k--) { const v = o.get(x + a, k, z + b); if (B.OPAQUE[v & 255] && v !== bricks) break; o.put(x + a, k, z + b, bricks); }
    };
    const tower = m.kind !== 'bridge' && m.kind !== 'ruin', R = m.kind === 'cross' ? 7 : 6;
    for (let b = 0; b <= SPAN; b++) for (let a = 0; a <= SPAN; a++) {
      const da = a - mid, db = b - mid, on = [0, 1, 2, 3].some((f) => m.doors & (1 << f) && (DX[f] ? Math.abs(db) <= 2 && da * DX[f]! >= -2 : Math.abs(da) <= 2 && db * DZ[f]! >= -2)), far = Math.max(Math.abs(da), Math.abs(db));
      if (tower && far <= R) { col(a, b, 0, 6, (Math.abs(da) > R - 2 && Math.abs(db) > R - 2) || (Math.abs(da) < 2 && Math.abs(db) < 2)); continue; }
      if (!on) continue;
      const along = Math.abs(da) > Math.abs(db) ? Math.abs(db) : Math.abs(da), out = far;
      if (m.kind === 'ruin' && out < 5 && rand3(x + a, 721, z + b, q.seed) < 0.25 + (5 - out) * 0.17) continue; // here it broke off
      col(a, b, 0, 5, out % 9 >= 7 && along < 2);
      if (along === 2 && (far > 2 || !edgeOpen(m.doors, da, db))) o.put(x + a, y, z + b, rail);
      // the arch below the deck
      if (out % 9 === 6 || out % 9 === 0) o.put(x + a, y - 3, z + b, bricks);
    }
    const wall = (a: number, k: number, b: number) => o.put(x + mid + a, y + k, z + mid + b, bricks), put = (a: number, k: number, b: number, v: number) => o.put(x + mid + a, y + k, z + mid + b, v);
    if (m.kind === 'cross' || m.kind === 'wart' || m.kind === 'chest') {
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
        const far = Math.max(Math.abs(a), Math.abs(b)), door = far === R && Math.min(Math.abs(a), Math.abs(b)) <= 1 && [0, 1, 2, 3].some((f) => m.doors & (1 << f) && (DX[f] ? a * DX[f]! === R : b * DZ[f]! === R));
        if (far === R) for (let k = 0; k < 6; k++) if (!(door && k < 4)) { if (k > 0 && k < 4 && !door && (a + b + 40) % 4 === 0 && Math.min(Math.abs(a), Math.abs(b)) < R - 1) put(a, k, b, B.BARS); else wall(a, k, b); }
        wall(a, 6, b);
        if (far === R && (a + b) % 2 === 0) wall(a, 7, b);
      }
    }
    if (m.kind === 'cross') for (const a of [-3, 3]) for (const b of [-3, 3]) { for (let k = 0; k < 6; k++) wall(a, k, b); put(a, 5, b + (b > 0 ? 1 : -1), B.GLOWSTONE); }
    if (m.kind === 'wart') { // stairs up to a balcony, and two beds of soul sand beside them
      const F = turned(m.from);
      for (let b = -4; b <= 4; b++) for (const s of [-1, 1]) for (let a = 2; a <= 4; a++) { const [X, Z] = F(a * s, b); if (a === 2 || Math.abs(b) === 4) wall(X, 0, Z); else { put(X, -1, Z, B.MAGMA); put(X, 0, Z, B.SOUL_SAND); if (rand3(x + X, 722, z + Z, q.seed) < 0.7) put(X, 1, Z, B.crop('nether_wart', hash3(x + X, 723, z + Z, q.seed) & 3)); } }
      const [X, Z] = F(0, 4); o.chest(x + mid + X, y, z + mid + Z, (m.from + 0) & 3, 'fort'); put(...at3(F(0, 0), 5), B.GLOWSTONE);
    }
    if (m.kind === 'chest') { const F = turned(m.from), [X, Z] = F(3, 4), [X2, Z2] = F(-3, 4); o.chest(x + mid + X, y, z + mid + Z, m.from, 'fort'); if (rand3(x, 723, z, q.seed) < 0.5) o.chest(x + mid + X2, y, z + mid + Z2, m.from, 'fort'); put(0, 5, 0, B.GLOWSTONE); }
    if (m.kind === 'blaze') { // open to the sky, if there was one: steps up to a platform behind a parapet
      const F = turned(m.from);
      for (let b = -2; b <= 5; b++) for (let a = -4; a <= 4; a++) { const [X, Z] = F(a, b); for (let k = 0; k < 3; k++) wall(X, k, Z); for (let k = 3; k < 9; k++) put(X, k, Z, B.AIR); if (Math.abs(a) === 4 || b === 5 || (b === -2 && Math.abs(a) > 1)) put(X, 3, Z, rail); }
      for (let s = 0; s < 3; s++) for (let a = -1; a <= 1; a++) { const [X, Z] = F(a, -5 + s); put(X, s, Z, B.NETHER_STAIRS | (m.from << 8)); for (let k = 0; k < s; k++) wall(X, k, Z); for (let k = s + 1; k < 9; k++) put(X, k, Z, B.AIR); }
      const [X, Z] = F(0, 2); wall(X, 3, Z); put(X, 4, Z, cageFor('kindler')); o.mark('blaze', x + mid + X, y + 4, z + mid + Z);
    }
  }
}
const at3 = ([a, b]: [number, number], k: number): [number, number, number] => [a, k, b];
/** Turns places around the middle of a wing so that one enters it from below, at side `f`. */
const turned = (f: number) => (a: number, b: number): [number, number] => (f === 2 ? [a, b] : f === 0 ? [-a, -b] : f === 3 ? [b, -a] : [-b, a]);
/** Does a way lead out here, so that no parapet may stand in it? */
const edgeOpen = (doors: number, a: number, b: number) => (Math.abs(a) === 2 && Math.abs(b) < 2 && doors & (a > 0 ? 2 : 8)) || (Math.abs(b) === 2 && Math.abs(a) < 2 && doors & (b > 0 ? 1 : 4));

// ------------------------------------------------------------------ cities in the deep

const CITIES = 768, HALL = 50, CITY_FLOOR = 14;
/** The portal in the middle, that nobody has ever seen lit: how wide and how high its frame is. */
export const GREAT = { w: 22, h: 8 } as const;
interface Borough { axis: number; houses: { x: number; z: number; w: number; d: number; h: number; f: number; kind: number }[] }
function cityAt(t: Terrain, i: number, j: number): Ruin | null {
  const key = `c${i}:${j}`;
  return once(`${t.seed}${key}`, () => {
    const seed = hash3(i, 730, j, t.seed), r = new Rng(seed);
    if (!r.chance(0.7)) return null;
    for (let tries = 0; tries < 12; tries++) {
      const x = i * CITIES + r.int(60, CITIES - 60), z = j * CITIES + r.int(60, CITIES - 60);
      if (realmOf(x - 60) !== OVERWORLD || realmOf(x + 60) !== OVERWORLD || strongholds(t.seed).some((s) => Math.abs(s.x - x) < 120 && Math.abs(s.z - z) < 120)) continue;
      let low = Infinity;
      for (const [dx, dz] of [[0, 0], [-HALL, -HALL], [HALL, -HALL], [-HALL, HALL], [HALL, HALL], [0, HALL], [HALL, 0], [-HALL, 0], [0, -HALL]] as const) { t.sample(x + dx, z + dz, c, true); low = Math.min(low, c.h); }
      if (low < 72) continue; // only below high land
      const axis = r.int(0, 1), houses: Borough['houses'] = [];
      for (let k = 0; k < 60 && houses.length < 13; k++) {
        const w = r.int(7, 12), d = r.int(7, 12), hx = r.int(-42, 42 - w), hz = r.int(-42, 42 - d), [a, b] = axis ? [hz + d / 2, hx + w / 2] : [hx + w / 2, hz + d / 2];
        if (Math.hypot(a / 17, b / 11) < 1.35 || Math.abs(b) < 7.5 || Math.hypot(hx + w / 2, hz + d / 2) > 41 || houses.some((q) => hx < q.x + q.w + 3 && hx + w + 3 > q.x && hz < q.z + q.d + 3 && hz + d + 3 > q.z)) continue;
        houses.push({ x: hx, z: hz, w, d, h: r.int(5, 9), f: r.int(0, 3), kind: houses.length === 0 ? 3 : r.int(0, 2) });
      }
      return { kind: 'city', key, seed, x, y: CITY_FLOOR, z, x0: x - HALL, y0: CITY_FLOOR - 4, z0: z - HALL, x1: x + HALL, y1: CITY_FLOOR + 27, z1: z + HALL, plan: { axis, houses } satisfies Borough };
    }
    return null;
  });
}
function buildCity(t: Terrain, q: Ruin, o: Hand) {
  const { axis, houses } = q.plan as Borough, n = t.detail, Y = q.y, grey = B.voxel(B.WOOL, 0), sculk = B.voxel(B.MOSS, 1), soul = (up: boolean) => B.voxel(B.LANTERN, up ? 3 : 2), candle = PIECE.candles!;
  const tile = (x: number, y: number, z: number) => { const v = rand3(x, y, z, q.seed); return v < 0.5 ? B.ROOF_SLATE : v < 0.88 ? B.SLATE : B.BASALT; };
  /** Along the great frame, and away from it. */
  const G = (a: number, y: number, b: number, v: number) => (axis ? o.put(q.x + b, y, q.z + a, v) : o.put(q.x + a, y, q.z + b, v));
  for (let z = q.z - HALL; z <= q.z + HALL; z++) for (let x = q.x - HALL; x <= q.x + HALL; x++) {
    if (!o.near(x, z, x, z)) continue;
    const dx = x - q.x, dz = z - q.z, edge = Math.hypot(dx, dz) / (HALL - 4 + 5 * n.n2(x / 17, z / 17 + 5)), a = axis ? dz : dx, b = axis ? dx : dz;
    if (edge >= 1) continue;
    // a dome of rock over a floor that rises towards its edge
    const top = Y + 3 + 23 * Math.sqrt(1 - edge * edge) + 2.5 * n.n2(x / 9 + 40, z / 9), low = Y + Math.max(0, Math.round((edge - 0.86) * 26 + 2 * n.n2(x / 7, z / 7)));
    for (let y = low; y < Math.min(top, Y + 27); y++) o.put(x, y, z, B.AIR);
    const spread = n.n2(x / 11 - 9, z / 11 + 30) + 0.5 * n.n2(x / 4, z / 4), road = Math.abs(b) <= 3 || (Math.abs(a) <= 2 && Math.abs(b) < 40), square = Math.hypot(a / 17, b / 11) < 1;
    for (let k = 1; k <= 3; k++) o.put(x, low - k, z, B.SLATE);
    if (low === Y) { o.put(x, Y - 1, z, square || road ? (spread > 0.5 && !square ? sculk : square && Math.hypot(a / 15.5, b / 9.5) > 1 ? grey : tile(x, Y - 1, z)) : spread > 0.08 ? sculk : B.SLATE); if (road && !square && Math.abs(b) <= 1 && Math.abs(a) > 12) o.put(x, Y - 1, z, spread > 0.5 ? sculk : grey); }
    else if (spread > 0) o.put(x, low - 1, z, sculk);
    if (!square && !road && low === Y && spread > 0.35 && rand3(x, 731, z, q.seed) < 0.03) o.put(x, Y, z, B.voxel(B.GLOWCRYSTAL, 0));
  }
  // the frame of reinforced deepslate on its step: the heart of the city
  const w = GREAT.w / 2;
  for (let b = -3; b <= 3; b++) for (let a = -w - 3; a <= w + 2; a++) if (Math.abs(b) < 3 || (a > -w && a < w - 1)) G(a, Y, b, Math.abs(b) === 3 ? B.voxel(B.STAIRS[5]!, axis ? (b > 0 ? 1 : 3) : b > 0 ? 0 : 2) : tile(q.x + a, Y, q.z + b));
  for (let a = -w; a < w; a++) for (let k = 0; k < GREAT.h; k++) { const rim = a === -w || a === w - 1 || k === 0 || k === GREAT.h - 1; G(a, Y + 1 + k, 0, rim ? B.REINFORCED : B.AIR); }
  for (const s of [-1, 1]) { // two arms of slate that hold it, like the sides of a warden's head
    const A = (k: number) => (s < 0 ? -w - 1 - k : w + k);
    for (let y = 0; y < 13; y++) for (let b = -1; b <= 1; b++) for (let k = 0; k < (y > 8 ? 4 : 2); k++) if (y < 9 || k > (y - 9) / 2) G(A(k), Y + 1 + y, b, tile(q.x + a7(s, k), Y + y, q.z + b));
    for (const b of [-2, 2]) { G(A(0), Y + 1, b, soul(false)); G(A(2), Y + 8, b === 2 ? 1 : -1, soul(true)); }
    G(A(3), Y + 14, 0, soul(false));
  }
  for (let a = -w + 2; a < w - 2; a += 3) for (const b of [-2, 2]) G(a, Y + 1, b, rand3(a, 732, b, q.seed) < 0.5 ? B.voxel(candle, 0) : B.AIR);
  o.mark('heart', q.x, Y + 1, q.z, axis);
  if (o.near(q.x - 3, q.z - 3, q.x + 3, q.z + 3)) for (const s of [-1, 1]) G(s * 5, Y + 1, 2 * s, B.voxel(B.THRUM_TORCH, 0));
  // pillars along the avenue, with lights of soul fire
  for (let a = -36; a <= 36; a += 9) if (Math.abs(a) > 17) for (const b of [-5, 5]) { const tall = 5 + (hash3(a, 733, b, q.seed) % 4); for (let k = 0; k < tall; k++) G(a, Y + k, b, k === tall - 2 ? B.voxel(B.ROOF_SLATE, 0) : tile(q.x + a, Y + k, q.z + b)); G(a, Y + tall, b, soul(false)); }
  for (const h of houses) {
    const X = q.x + h.x, Z = q.z + h.z, r = new Rng(hash3(h.x, 734, h.z, q.seed)), ice = h.kind === 3;
    const crates: [number, number, number, Hoard][] = [];
    crates.push([X + (h.w >> 1), Z + 1, 0, ice ? 'ice' : 'city']);
    if (!ice && r.chance(0.45)) crates.push([X + h.w - 2, Z + h.d - 2, 3, 'city']);
    if (o.near(X, Z, X + h.w, Z + h.d)) for (let b = 0; b < h.d; b++) for (let a = 0; a < h.w; a++) {
      const x = X + a, z = Z + b, side = a === 0 || b === 0 || a === h.w - 1 || b === h.d - 1, corner = (a === 0 || a === h.w - 1) && (b === 0 || b === h.d - 1), fall = Math.round(2.6 * (1 + n.n2(x / 3.3, z / 3.3)) * (h.kind === 2 ? 1.7 : 1)), tall = corner ? h.h : h.h - fall;
      o.put(x, Y - 1, z, ice && !side ? B.ICE : tile(x, Y - 1, z));
      const door = side && !corner && (h.f & 1 ? a === (h.f === 1 ? h.w - 1 : 0) && Math.abs(b - (h.d >> 1)) < 2 : b === (h.f === 0 ? h.d - 1 : 0) && Math.abs(a - (h.w >> 1)) < 2);
      for (let k = 0; k < h.h + 2; k++) o.put(x, Y + k, z, side && k < tall && !(door && k < 3) ? (k === 3 && !corner && (a + b) % 3 === 0 ? B.AIR : tile(x, Y + k, z)) : B.AIR);
      if (!side && h.kind === 1 && rand3(x, 735, z, q.seed) < 0.55) o.put(x, Y + h.h - 3, z, B.PINE_PLANKS);
      if (!side && !ice) o.put(x, Y, z, rand3(x, 736, z, q.seed) < 0.18 ? B.voxel(B.CARPET, 0) : rand3(x, 736, z, q.seed) > 0.97 ? B.voxel(candle, 0) : B.AIR);
      if (corner && h.kind !== 2) o.put(x, Y + h.h, z, soul(false));
    }
    if (ice) for (let k = 0; k < 9; k++) { const a = r.int(1, h.w - 2), b = r.int(2, h.d - 2); for (let y = r.int(1, 3); y >= 0; y--) o.put(X + a, Y + y, Z + b, r.chance(0.3) ? B.SNOW : B.ICE); }
    for (const [x, z, f, hoard] of crates) o.chest(x, Y, z, f, hoard);
  }
}
const a7 = (s: number, k: number) => s * (12 + k);

// ------------------------------------------------------------------ all of them

const BUILD: Record<RuinKind, (t: Terrain, q: Ruin, o: Hand) => void> = { village: buildVillage, mine: buildMine, dungeon: buildDungeon, pyramid: buildPyramid, portal: buildPortal, hold: buildHold, fort: buildFort, city: buildCity, bastion: buildBastion, spire: buildSpire };

/** Whatever touches a part of the map, but for what this world has to do without. */
export function ruinsIn(t: Terrain, x0: number, z0: number, x1: number, z1: number, only?: RuinKind): Ruin[] {
  return touching(t, x0, z0, x1, z1, only ? (k) => k === only : () => true, t.without);
}
const NONE: ReadonlySet<string> = new Set();
/** Whether there is anything where somebody would like to settle. All of it was there before the villages, and none of it looks at them. */
export const spoken = (t: Terrain, b: Box): boolean => takenBy(t, b.x0, b.z0, b.x1, b.z1, true)(b);
/** Where mines and dungeons must not be, because something else is there, or was before this world had to do without it. */
function takenBy(t: Terrain, x0: number, z0: number, x1: number, z1: number, mines: boolean): Taken {
  const all: Box[] = touching(t, x0, z0, x1, z1, (k) => k !== 'village' && k !== 'dungeon' && (mines || k !== 'mine'), NONE).flatMap((q) => q.rooms ?? [q]);
  // mines in the canyons come up to where people live
  for (let j = Math.floor((z0 - 24) / 224); j <= Math.floor((z1 + 24) / 224); j++) for (let i = Math.floor((x0 - 24) / 224); i <= Math.floor((x1 + 24) / 224); i++) { const s = homesteadAt(t, i, j); if (s) all.push({ x0: s.x - 3, y0: s.y - 5, z0: s.z - 3, x1: s.x + s.w + 5, y1: s.y + s.tall + s.w, z1: s.z + s.d + 6 }); }
  return (b) => all.some((q) => q.x1 >= b.x0 && q.x0 <= b.x1 && q.z1 >= b.z0 && q.z0 <= b.z1 && q.y1 >= b.y0 && q.y0 <= b.y1);
}
function touching(t: Terrain, x0: number, z0: number, x1: number, z1: number, wanted: (kind: RuinKind) => boolean, without: ReadonlySet<string>): Ruin[] {
  const out: Ruin[] = [], realm = realmOf(x0), add = (q: Ruin | null) => { if (q && q.x1 >= x0 && q.x0 <= x1 && q.z1 >= z0 && q.z0 <= z1 && !without.has(q.key)) out.push(q); };
  const cells = (size: number, reach: number, at: (i: number, j: number) => Ruin | null) => { const X = HUB[realm]; for (let j = Math.floor((z0 - reach) / size); j <= Math.floor((z1 + reach) / size); j++) for (let i = Math.floor((x0 - X - reach) / size); i <= Math.floor((x1 - X + reach) / size); i++) add(at(i, j)); };
  if (realm === END) { if (wanted('spire')) cells(SPIRES, SPRAWL + 8, (i, j) => { const key = `s${i}:${j}`; return once(`${t.seed}${key}`, () => spireAt(t, i, j, key)); }); return out; }
  if (realm === OVERWORLD && (t.flat || t.helix)) return out;
  // these come first, so that nothing else has to make way for them
  if (realm === OVERWORLD) {
    if (wanted('mine')) cells(MINES, 0, (i, j) => { const key = `m${i}:${j}`; return once(`${t.seed}${key}`, () => mineAt(t, i, j, key, takenBy(t, i * MINES, j * MINES, (i + 1) * MINES, (j + 1) * MINES, false))); });
    if (wanted('dungeon')) cells(DUNGEONS, 0, (i, j) => { const key = `r${i}:${j}`; return once(`${t.seed}${key}`, () => dungeonAt(t, i, j, key, takenBy(t, i * DUNGEONS, j * DUNGEONS, (i + 1) * DUNGEONS, (j + 1) * DUNGEONS, true))); });
  }
  if (realm === OVERWORLD && wanted('village')) cells(VILLAGES, 0, (i, j) => villageIn(t, i, j));
  if (wanted('portal')) cells(PORTALS, 16, (i, j) => portalAt(t, realm, i, j));
  if (realm === NETHER) {
    if (wanted('fort')) cells(FORTS, 80, (i, j) => fortAt(t, i, j));
    if (wanted('bastion')) cells(FORTS, 80, (i, j) => { const key = `b${i}:${j}`; return once(`${t.seed}${key}`, () => bastionAt(t, i, j, FORTS, key)); });
    return out;
  }
  if (wanted('pyramid')) cells(PYRAMIDS, 0, (i, j) => {
    const key = `d${i}:${j}`;
    return once(`${t.seed}${key}`, () => pyramidAt(t, i, j, key, (x, z) => {
      if (peopled(t, x, z, 23)) return true;
      // Use the original portal sites even in worlds that have retired a portal.
      for (let a = Math.floor((x - 30) / PORTALS); a <= Math.floor((x + 30) / PORTALS); a++) {
        for (let b = Math.floor((z - 30) / PORTALS); b <= Math.floor((z + 30) / PORTALS); b++) {
          const p = portalAt(t, OVERWORLD, a, b);
          if (p && Math.abs(p.x - x) <= 30 && Math.abs(p.z - z) <= 30) return true;
        }
      }
      return false;
    }));
  });
  if (wanted('hold')) strongholds(t.seed).forEach((s, n) => { if (s.x + 64 >= x0 && s.x - 64 <= x1 && s.z + 64 >= z0 && s.z - 64 <= z1) add(holdAt(t, n)); });
  if (wanted('city')) cells(CITIES, 60, (i, j) => cityAt(t, i, j));
  return out;
}
/** The stronghold that is nearest to a place, for eyes that know the way. */
export function nearestHold(t: Terrain, x: number, z: number): Ruin | null {
  if (t.flat || t.helix) return null;
  let best = Infinity, n = -1;
  strongholds(t.seed).forEach((s, i) => { const d = Math.hypot(s.x - x, s.z - z); if (d < best && !t.without.has(`h${i}`)) { best = d; n = i; } });
  return n < 0 ? null : holdAt(t, n);
}

const FOUND = new Map<string, Findings>();
/** Where in a ruin the chests are, and other places worth knowing. */
export function findings(t: Terrain, q: Ruin): Findings {
  const key = `${t.seed}${q.key}`;
  let f = FOUND.get(key);
  if (!f) {
    f = { chests: [], marks: [] };
    const { chests, marks } = f;
    BUILD[q.kind](t, q, { dry: true, put: () => {}, get: () => B.STONE, near: () => true, chest: (x, y, z, _f, hoard) => chests.push({ x, y, z, hoard }), mark: (what, x, y, z, f = 0) => marks.push({ what, x, y, z, f }) });
    if (FOUND.size > 300) FOUND.clear();
    FOUND.set(key, f);
  }
  return f;
}

/** Builds whatever of them falls into this chunk, and says up to which height. */
export function placeRuins(t: Terrain, cx: number, cz: number, blocks: Uint16Array): number {
  const X0 = cx * 32, Z0 = cz * 32;
  let top = 0;
  const inside = (x: number, y: number, z: number) => x >= X0 && z >= Z0 && x < X0 + 32 && z < Z0 + 32 && y > 0 && y < WORLD_H;
  const put = (x: number, y: number, z: number, v: number) => {
    if (!inside(x, y, z)) return;
    const i = ((((z - Z0) << 5) | (x - X0)) << 8) | y;
    if ((blocks[i]! & 255) === B.ROOTROCK) return;
    blocks[i] = v;
    if (v && y > top) top = y;
  };
  for (const q of ruinsIn(t, X0, Z0, X0 + 31, Z0 + 31)) BUILD[q.kind](t, q, {
    put, get: (x, y, z) => (inside(x, y, z) ? blocks[((((z - Z0) << 5) | (x - X0)) << 8) | y]! : B.STONE), chest: (x, y, z, f) => put(x, y, z, B.voxel(B.CRATE, f)), mark: () => {},
    near: (x0, z0, x1, z1) => x1 >= X0 - 1 && x0 <= X0 + 32 && z1 >= Z0 - 1 && z0 <= Z0 + 32,
  });
  return top;
}
