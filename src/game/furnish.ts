import * as B from '../world/blocks.ts';
import { UNDER, coverKey } from '../world/covers.ts';
import { ID, PIECE, read, write, type Look, type Piece, type PieceKey } from '../world/furniture.ts';
import { halves, way } from '../world/pieces/piece.ts';
import { FACES, free, type Get, type Hit } from './physics.ts';
import { FACING, heading } from './places.ts';

/*
 * How furniture stands: what holds a piece up, which pieces are one thing, where a new one goes and which way it looks. Nothing in here changes the
 * world; the hands do that, see housework.ts.
 */

export type Cell = readonly [x: number, y: number, z: number];
/** Several kinds of pieces as the numbers of their blocks. */
const some = (...keys: PieceKey[]): ReadonlySet<number> => new Set(keys.map((k) => ID[k]!));

// ------------------------------------------------------------------ what holds it up

/** Where the other half of something two blocks high or long is, and what has to be there; null for everything else. */
export function otherHalf(v: number): { at: Cell; v: number } | null {
  const id = v & 255, p = PIECE[id];
  if (!p) return null;
  if (p.tall) return { at: [0, (v >> 8) & 8 ? -1 : 1, 0], v: v ^ 0x800 };
  const look = read(p, v >> 8), far = id === B.BED_HEAD || look.up;
  if (!p.twin && id !== B.BED_HEAD) return null;
  const [dx, dz] = way(look.facing, 0, far ? 1 : -1);
  return { at: [dx, 0, dz], v: p.twin === p.key ? v ^ 0x800 : B.voxel(far ? B.BED_FOOT : B.BED_HEAD, v >> 8) };
}
const half = (a: number, b: number) => (a & 255) === (b & 255) && (!halves(PIECE[a & 255]!) || ((a ^ b) & 0x800) === 0);
/** A wall one would hang something on without being told to. */
const wall = (v: number) => B.OPAQUE[v & 255] === 1 || B.KIND[v & 255] === 5;

/**
 * Does a piece have what it needs? Those that hang need a wall or a ceiling, and small ones something to stand on. Everything large stays where it
 * is when the floor is dug away, but nobody can put it down on nothing: that is what `anew` asks.
 */
export function stands(get: Get, x: number, y: number, z: number, v: number, anew = false, loaded: (x: number, z: number) => boolean = () => true): boolean {
  const id = v & 255, p = PIECE[id]!, look = read(p, v >> 8), other = anew ? null : otherHalf(v), solid = (dx: number, dy: number, dz: number) => B.SOLID[get(x + dx, y + dy, z + dz) & 255] === 1;
  if (other) { const [dx, dy, dz] = other.at; if (loaded(x + dx, z + dz) && !half(get(x + dx, y + dy, z + dz), other.v)) return false; }
  if (p.put === 'wall') {
    const [dx, dz] = way(look.facing, 0, -1);
    return solid(dx, 0, dz) || (p.key === 'curtain' && hangs(get(x, y + 1, z), id, look.facing));
  }
  if (p.put === 'ceiling') return solid(0, 1, 0) || (get(x, y + 1, z) & 255) === id;
  if (look.up && p.tall) return true;
  if (!anew && !B.petty(v) && !B.RUGS.has(id)) return true;
  const below = get(x, y - 1, z) & 255;
  return B.RUGS.has(id) ? below !== 0 && B.KIND[below] !== 4 : B.SOLID[below] === 1;
}
const hangs = (v: number, id: number, facing: number) => (v & 255) === id && ((v >> 8) & 3) === facing;

// ------------------------------------------------------------------ what belongs together

const FLAT: readonly Cell[] = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]], UPDOWN: readonly Cell[] = [[0, 1, 0], [0, -1, 0]];
const AROUND: readonly Cell[] = Array.from({ length: 27 }, (_, i): Cell => [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1]).filter(([x, y, z]) => x || y || z);
/** Everything one gets to from a cell in such steps, as long as it counts as the same; the nearest come first. */
export function joined(get: Get, at: Cell, steps: readonly Cell[], like: (v: number, at: Cell) => boolean, most = 64): Cell[] {
  const out: Cell[] = [at], seen = new Set([at.join()]);
  for (let i = 0; i < out.length && out.length < most; i++) for (const [dx, dy, dz] of steps) {
    const [x, y, z] = out[i]!, n: Cell = [x + dx, y + dy, z + dz], k = n.join();
    if (seen.has(k)) continue;
    seen.add(k);
    if (out.length < most && like(get(...n), n)) out.push(n);
  }
  return out;
}
/** To the sides of something that looks that way, as steps in the world. */
const aside = (facing: number): Cell[] => { const [dx, dz] = way(facing, 1, 0); return [[dx, 0, dz], [-dx, 0, -dz]]; };

/** Pieces that are switched, drawn or lit as one: all lights on a string, both wings of a curtain, a wide hearth, a long tank, every link of a lamp on a chain. */
export function together(get: Get, at: Cell): Cell[] {
  const v = get(...at), id = v & 255, p = PIECE[id]!, look = read(p, v >> 8), same = (n: number) => (n & 255) === id;
  switch (p.key as PieceKey) {
    case 'pendant': case 'paper_lantern': case 'chandelier': return joined(get, at, UPDOWN, same);
    case 'fairy_lights': return joined(get, at, AROUND, same);
    case 'aquarium': return joined(get, at, FLAT, same);
    case 'curtain': return joined(get, at, [...aside(look.facing), ...UPDOWN], (n) => hangs(n, id, look.facing));
    case 'fireplace': return joined(get, at, aside(look.facing), (n) => hangs(n, id, look.facing) && read(p, n >> 8).style === look.style);
    case 'picture': return joined(get, at, [...aside(look.facing), ...UPDOWN], (n) => n === v, 16);
    default: { const o = otherHalf(v); return o ? [at, [at[0] + o.at[0], at[1] + o.at[1], at[2] + o.at[2]]] : [at]; }
  }
}
/** What grows into one piece with others of its kind, and so gets a new colour with them. */
const GROWS = some('sofa', 'bench', 'table', 'coffee_table', 'desk', 'bookcase', 'wall_shelf', 'showcase', 'counter', 'sink', 'stove', 'rug', 'curtain', 'aquarium', 'piano', 'screen'), KITCHEN = some('counter', 'sink', 'stove');
/** Everything a brush paints at once: the piece in both its halves, and whatever it has grown together with, as long as that looks the same. */
export function alike(get: Get, at: Cell): Cell[] {
  const v = get(...at), id = v & 255, p = PIECE[id]!, look = read(p, v >> 8), hue = (n: number) => { const q = PIECE[n & 255]!, l = read(q, n >> 8); return `${q.bits.finish === undefined ? '' : l.finish}/${q.bits.colour === undefined ? '' : l.colour}`; };
  const kin = (n: number) => (KITCHEN.has(id) ? KITCHEN.has(n & 255) : (n & 255) === id) && hue(n) === hue(v), all = GROWS.has(id) ? joined(get, at, p.put === 'wall' ? [...aside(look.facing), ...UPDOWN] : p.key === 'bookcase' || p.key === 'showcase' ? [...FLAT, ...UPDOWN] : FLAT, kin) : [at];
  const out = new Map(all.map((c) => [c.join(), c]));
  for (const c of all) { const o = otherHalf(get(...c)); if (o) { const n: Cell = [c[0] + o.at[0], c[1] + o.at[1], c[2] + o.at[2]]; if (half(get(...n), o.v)) out.set(n.join(), n); } }
  return [...out.values()];
}

// ------------------------------------------------------------------ where a new one goes

/** What somebody has in mind: what they point at, what they hold, and the facing that looks back at them. */
export interface Wish { get: Get; hit: Hit; voxel: number; toward: number }
/** One block of it, and the rug it comes to stand on, 0 = none. */
export interface Put { at: Cell; v: number; rug: number }

const BOARDS = some('table', 'round_table', 'desk', 'counter', 'sink', 'piano', 'joiners_bench'), DRAWN_UP = some('chair', 'spindle_chair', 'bench'), LOUNGE = some('armchair', 'sofa', 'rocking_chair'), LOW = some('coffee_table', 'fireplace'), IN_LINE = some('rug', 'bench', 'screen');
/** Which way a piece looks that was put down there: a chair looks at the table, a rug lies like the one next to it, and everything else looks at whoever put it there. */
export function facingFor(get: Get, x: number, y: number, z: number, voxel: number, toward: number): number {
  const id = voxel & 255, p = PIECE[id]!, around = [(toward + 2) & 3, toward, (toward + 1) & 3, (toward + 3) & 3], next = (f: number) => { const [dx, dz] = FACING[f]!; return get(x + dx, y, z + dz); };
  const to = DRAWN_UP.has(id) ? around.find((f) => BOARDS.has(next(f) & 255)) : LOUNGE.has(id) ? around.find((f) => LOW.has(next(f) & 255)) : undefined;
  if (to !== undefined) return to;
  if (IN_LINE.has(id)) for (const f of around) { const n = next(f); if ((n & 255) === id && write(p, { facing: 0 }, n >> 8) === write(p, { facing: 0 }, voxel >> 8)) return read(p, n >> 8).facing; }
  return toward;
}

const gives = (v: number) => { const id = v & 255; return id === 0 || B.KIND[id] === 4 || B.BLOCKS[id]!.replaceable; };
/** Something with room for a rug under it. */
export const covers = (v: number) => { const p = PIECE[v & 255]; return !!p && p.put === 'floor' && !B.RUGS.has(v & 255); };

/**
 * Finds the place for a piece. Returns its blocks, the near or lower one first, a few words on why it cannot go there, or null when there is
 * nothing to be said about it.
 */
export function plan({ get, hit: h, voxel, toward }: Wish): Put[] | string | null {
  const id = voxel & 255, p = PIECE[id]!, own = (h.v & 255) === id, f = FACES[h.face]!, onRug = p.put === 'floor' && B.RUGS.has(h.v & 255), into = B.BLOCKS[h.v & 255]!.replaceable;
  const cell: Cell = onRug || into ? [h.x, h.y, h.z] : [h.x + f[0], h.y + f[1], h.z + f[2]], look = (facing: number, more: Partial<Look> = {}) => B.voxel(id, write(p, { facing, ...more }, voxel >> 8));
  if (p.put === 'wall') return onWall(get, h, voxel, p, toward, cell, own, look);
  if (p.put === 'ceiling') {
    let [x, y, z] = own ? [h.x, h.y, h.z] : cell;
    if (own) while ((get(x, y, z) & 255) === id) y--; // on goes the chain
    if (!gives(get(x, y, z))) return null;
    return stands(get, x, y, z, voxel, true) ? [{ at: [x, y, z], v: own ? B.voxel(id, write(p, { on: read(p, h.v >> 8).on }, voxel >> 8)) : voxel, rug: 0 }] : 'It needs something above it to hang from';
  }
  const rugAt = (x: number, y: number, z: number) => { const n = get(x, y, z); return !B.RUGS.has(id) && B.RUGS.has(n & 255) ? n : 0; }, room = (x: number, y: number, z: number) => gives(get(x, y, z)) || rugAt(x, y, z) !== 0;
  const [x, y, z] = cell;
  if (!room(x, y, z)) return null;
  const facing = facingFor(get, x, y, z, voxel, toward), v = look(facing);
  if (!stands(get, x, y, z, v, true)) return 'It needs something to stand on';
  if (p.tall) return gives(get(x, y + 1, z)) ? [{ at: cell, v, rug: rugAt(x, y, z) }, { at: [x, y + 1, z], v: v | 0x800, rug: 0 }] : 'There is not enough room above it';
  if (!p.twin) return [{ at: cell, v, rug: rugAt(x, y, z) }];
  // two blocks long: away from whoever puts it there, or else towards them
  const { at: [dx, , dz], v: far } = otherHalf(v)!;
  for (const k of [0, 1]) {
    const near: Cell = [x - dx * k, y, z - dz * k], back: Cell = [near[0] + dx, y, near[2] + dz];
    if ([near, back].every((c) => room(...c) && stands(get, ...c, v, true))) return [{ at: near, v, rug: rugAt(...near) }, { at: back, v: far, rug: rugAt(...back) }];
  }
  return 'There is not enough room for it';
}

/** Whatever hangs on a wall: next to or below its own kind, on the side that was meant, or on any wall there is. */
function onWall(get: Get, h: Hit, voxel: number, p: Piece, toward: number, cell: Cell, own: boolean, look: (facing: number, more?: Partial<Look>) => number): Put[] | string | null {
  const id = voxel & 255, was = own ? read(p, h.v >> 8) : null, fine = (c: Cell, facing: number, any = true) => { const [dx, dz] = way(facing, 0, -1), n = get(c[0] + dx, c[1], c[2] + dz); return gives(get(...c)) && stands(get, ...c, look(facing), true) && (any || wall(n) || hangs(get(c[0], c[1] + 1, c[2]), id, facing)); };
  const out = (c: Cell, facing: number): Put[] => [{ at: c, v: dressed(get, c, p, look, facing, was), rug: 0 }];
  if (was) {
    if (p.key === 'curtain') { let y = h.y; while (hangs(get(h.x, y, h.z), id, was.facing)) y--; if (fine([h.x, y, h.z], was.facing)) return out([h.x, y, h.z], was.facing); }
    // pointing at the left of it means to the left of it
    const [rx, rz] = way(was.facing, 1, 0), side = (h.fx - 0.5) * rx + (h.fz - 0.5) * rz, up = h.fy - 0.5, near: Cell[] = [[h.x + rx, h.y, h.z + rz], [h.x - rx, h.y, h.z - rz], [h.x, h.y + 1, h.z], [h.x, h.y - 1, h.z]], score = [side, -side, up, -up];
    for (const i of [0, 1, 2, 3].sort((a, b) => score[b]! - score[a]!)) if (fine(near[i]!, was.facing)) return out(near[i]!, was.facing);
    return null;
  }
  if (!gives(get(...cell))) return null;
  const f = FACES[h.face]!, meant = f[1] ? -1 : FACING.findIndex(([dx, dz]) => dx === f[0] && dz === f[2]);
  if (meant >= 0 && fine(cell, meant)) return out(cell, meant);
  for (const facing of [toward, (toward + 1) & 3, (toward + 3) & 3, (toward + 2) & 3]) if (fine(cell, facing, false)) return out(cell, facing);
  return p.key === 'curtain' ? 'It needs a wall behind it, or another curtain above' : 'It needs a wall behind it';
}
/** A new curtain hangs open or drawn like the ones it joins, and lights are on or off like the rest. */
function dressed(get: Get, c: Cell, p: Piece, look: (facing: number, more?: Partial<Look>) => number, facing: number, was: Look | null): number {
  const next = was ?? (p.key === 'curtain' || p.key === 'fairy_lights' ? [...aside(facing), ...UPDOWN].map(([dx, dy, dz]) => get(c[0] + dx, c[1] + dy, c[2] + dz)).filter((n) => hangs(n, ID[p.key]!, facing)).map((n) => read(p, n >> 8))[0] : undefined);
  return next && (p.key === 'curtain' || p.key === 'fairy_lights') ? look(facing, { on: next.on }) : look(facing);
}

// ------------------------------------------------------------------ sitting

/** Where somebody sits: the cell, the middle and the height of the seat, and the way its front looks as an angle, null where one can sit any way. */
export interface Seat { cell: Cell; x: number; y: number; z: number; turn: number | null }
/** How far the feet of somebody who sits are below the seat, were their legs to hang down. */
export const HIP = 0.65;
export function seatAt(get: Get, x: number, y: number, z: number): Seat | null {
  const v = get(x, y, z), id = v & 255;
  if (id === B.MODERN) {
    const s = v >> 8, kind = s >> 2, facing = s & 3;
    if (kind === 10) {
      const [dx, dz] = way(facing, 0, 1.5 / 16);
      return { cell: [x, y, z], x: x + 0.5 + dx, y: y + 7.5 / 16, z: z + 0.5 + dz, turn: (facing * Math.PI) / 2 };
    }
    return null;
  }
  const p = PIECE[id], s = p?.seat;
  if (!p || !s) return null;
  const look = read(p, v >> 8);
  if (s.far && !look.up) { const { at: [dx, , dz], v: far } = otherHalf(v)!; if (!half(get(x + dx, y, z + dz), far)) return null; x += dx; z += dz; }
  const [dx, dz] = way(look.facing, 0, (s.z - 8) / 16);
  return { cell: [x, y, z], x: x + 0.5 + dx, y: y + s.y / 16, z: z + 0.5 + dz, turn: p.bits.facing === undefined ? null : (look.facing * Math.PI) / 2 };
}

/** Where somebody stands who gets up from there: in front of it if there is room, else to a side, behind it, or on top of it. */
export function upFrom(get: Get, s: Seat, yaw: number): [number, number, number] {
  const [x, y, z] = s.cell, ahead = s.turn === null ? heading(-Math.sin(yaw), -Math.cos(yaw)) : Math.round(s.turn / (Math.PI / 2)) & 3, step = (k: number) => FACING[(ahead + k) & 3]!;
  const around = [0, 1, 3, 2].map((k): readonly [number, number] => step(k)).concat([0, 3, 1, 2].map((k): readonly [number, number] => [step(k)[0] + step(k + 1)[0], step(k)[1] + step(k + 1)[1]]));
  for (const [dx, dz] of around) for (const dy of [0, 0.5, -0.5, -1, 1]) {
    const to = [x + dx + 0.5, y + dy, z + dz + 0.5] as const;
    if (free(get, ...to, 0.6, 1.8) && !free(get, to[0], to[1] - 0.1, to[2], 0.6, 0.1)) return [...to];
  }
  return [s.x, y + 1, s.z];
}

// ------------------------------------------------------------------ paper, paint and parquet

/** The item that lies on that side of a block, or under the furniture there. */
export const sheetKey = (side: number, v: number): string | null => (!v ? null : side === UNDER ? B.BLOCKS[v & 255]!.drops(v >> 8)[0]?.[0] ?? null : coverKey(v));

const LOOSE_GROUND = new Set([B.TURF, B.DIRT, B.SNOWTURF, B.LITTER, B.MOSS, B.CLAY]);
/** Cubes that do something, or that show what is in them. Nobody papers those. */
const BUSY = new Set([B.WORKBENCH, ...B.KILNS, B.BARREL, B.DISPENSER, B.DROPPER, B.CHIME, B.LAMP, B.WATCHER, B.PISTON, B.STICKY_PISTON, B.BLAST_KEG, B.RESIN_BLOCK, B.THRUM_BLOCK, B.BOOKSHELF, B.ROOTROCK, B.MOVING, ...B.HOMES]);
/** Can its sides be papered, painted or tiled? */
export const coverable = (v: number): boolean => { const id = v & 255, b = B.BLOCKS[id]; return B.OPAQUE[id] === 1 && B.KIND[id] === 1 && !b!.falls && !B.IS_LEAF[id] && !BUSY.has(id); };
/** A whole wall, floor or ceiling around the side of a block, the nearest first: everything level with it that shows and has the same on it. Doors are where a floor ends. */
export function surface(get: Get, laid: (x: number, y: number, z: number, side: number) => number, at: Cell, side: number, most = 80): Cell[] {
  const n = FACES[side]!, steps = FACES.filter((f) => f[0] * n[0] + f[1] * n[1] + f[2] * n[2] === 0), was = laid(...at, side), soil = (v: number) => LOOSE_GROUND.has(v & 255), rough = soil(get(...at)), front = ([x, y, z]: Cell) => get(x + n[0], y + n[1], z + n[2]);
  return joined(get, at, steps, (v, c) => coverable(v) && soil(v) === rough && laid(...c, side) === was && B.OPAQUE[front(c) & 255] !== 1 && !(side === 2 && B.DOORS.has(front(c) & 255)), most);
}
