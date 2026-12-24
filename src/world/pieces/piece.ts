import { DYED, DYES, FINISH, FINISHES } from '../../data/palette.ts';
import type { Kit } from '../joinery.ts';
import type { Link, V3 } from '../shapes.ts';

/** The shelves on which the pieces stand at the joiner's. */
export const GROUPS = { seats: 'Seats', tables: 'Tables', storage: 'Storage', kitchen: 'Kitchen and bath', lamps: 'Lamps', textiles: 'Beds and textiles', decor: 'Decoration', pictures: 'Pictures' } as const;
export type Group = keyof typeof GROUPS;

/** What the state of a piece says, taken apart. */
export interface Look {
  /** 0 = +z, 1 = +x, 2 = -z, 3 = -x: where its front looks. */
  facing: number;
  finish: number;
  colour: number;
  style: number;
  /** Switched on, opened, lit, filled. */
  on: boolean;
  /** The upper half of something two blocks high, or the far half of something two blocks long. */
  up: boolean;
  /** Anything else it counts: books, candles, a tablecloth. */
  more: number;
}
/** The lowest bit of each in the state. Two bits for the facing, three for finish and colour, one for `on` and `up`, and as many as they need for the others. */
export interface Bits { facing?: number; finish?: number; colour?: number; style?: number; on?: number; up?: number; more?: readonly [at: number, bits: number] }
/** x0 y0 z0 x1 y1 z1 in sixteenths, looking towards +z. */
export type Room = readonly [number, number, number, number, number, number];

export interface Piece {
  key: string;
  name: string;
  group: Group;
  bits: Bits;
  /** What the numbers of `style` are called. */
  styles?: readonly (readonly [key: string, name: string])[];
  /** What the numbers of `more` are called, if each of them is a thing of its own, like the pictures. */
  kinds?: readonly string[];
  /** Where it goes: anywhere on the ground, on a wall, under the ceiling, or wherever there is something to stand on or hang from. */
  put: 'floor' | 'wall' | 'ceiling' | 'either';
  /** Two blocks high; bit 3 of the state is the upper half, as with doors. */
  tall?: boolean;
  /** Two blocks long: the piece that makes the far half, which may be the same one with bit 3 set. */
  twin?: string;
  /** Small enough to stand on a table, and then it does so at the height of the table. */
  small?: boolean;
  /** How high above the ground its upper side lies on which small things stand. */
  top?: number;
  /** What it looks like next to others: a number under 256 that `build` gets back. */
  joint?: (v: Look, link: Link, id: number) => number;
  /** Drawn from behind: `build`, `joint` and `solid` have its front at -z. */
  turned?: true;
  /** Sides on which it goes on in the next block, for such a number: a bit each for +x -x +y -y +z -z. */
  open?: (j: number) => number;
  build: (k: Kit, v: Look, j: number, salt: number) => void;
  /** What one bumps into, and what one can point at if that is more. */
  solid: (v: Look, j: number) => readonly Room[];
  pick?: (v: Look, j: number) => readonly Room[];
  /** Where somebody sits: how high, and how far from the back; `far`: in the far half of something two blocks long. */
  seat?: { y: number; z: number; far?: boolean };
  /** Stacks that fit into it. */
  room?: number;
  /** Things one can put on show in it: their places, how large they get, and how they stand. */
  show?: { places: readonly V3[]; size: number; flat?: boolean };
  /** Warm light, out of 15. */
  light?: (v: Look) => number;
  /** What the joiner asks for one: `planks` are those of the wood it is made of, `wool` that of its colour. */
  cost: readonly (readonly [item: string, n: number])[];
  /** So many at once. */
  makes?: number;
  hint: string;
  also?: string;
  sound?: 'wood' | 'metal' | 'stone' | 'cloth' | 'glass';
  /** State a new one has besides its finish, colour and style. */
  fresh?: number;
  /** What it leaves behind besides itself. */
  drops?: (v: Look) => readonly (readonly [string, number])[];
}
export const piece = (key: string, name: string, group: Group, o: Omit<Piece, 'key' | 'name' | 'group'>): Piece => ({ key, name, group, ...o });

const cut = (s: number, at: number | undefined, n: number) => (at === undefined ? 0 : (s >> at) & ((1 << n) - 1));
export const widthOf = (n: number) => Math.max(1, Math.ceil(Math.log2(n)));
/** Does bit 3 of its state tell two halves apart? */
export const halves = (p: Piece) => p.tall === true || p.twin === p.key;
/** Takes the state of a piece apart. */
export function read(p: Piece, s: number): Look {
  const { bits: b } = p;
  return { facing: cut(s, b.facing, 2), finish: cut(s, b.finish, 3), colour: cut(s, b.colour, 3), style: cut(s, b.style, widthOf(p.styles?.length ?? 1)), on: cut(s, b.on, 1) === 1, up: halves(p) && (s & 8) !== 0, more: b.more ? cut(s, b.more[0], b.more[1]) : 0 };
}
/** Puts it together again, or changes some of it. */
export function write(p: Piece, v: Partial<Look>, s = 0): number {
  const { bits: b } = p, put = (at: number | undefined, n: number, x: number | undefined) => { if (at !== undefined && x !== undefined) { const m = ((1 << n) - 1) << at; s = (s & ~m) | ((x << at) & m); } };
  put(b.facing, 2, v.facing); put(b.finish, 3, v.finish); put(b.colour, 3, v.colour); put(b.style, widthOf(p.styles?.length ?? 1), v.style); put(b.on, 1, v.on === undefined ? undefined : Number(v.on)); if (halves(p) && v.up !== undefined) s = v.up ? s | 8 : s & ~8; if (b.more) put(b.more[0], b.more[1], v.more);
  return s;
}

/** Steps in the world for a step in front of a piece that looks that way: x to its left hand side as one stands before it is +x. */
export function way(facing: number, dx: number, dz: number): [number, number] { for (let i = 0; i < facing; i++) [dx, dz] = [dz, -dx]; return [dx, dz]; }
/** The block next to a piece, in the piece's own directions. */
export const beside = (link: Link, facing: number, dx: number, dy: number, dz: number): number => { const [x, z] = way(facing, dx, dz); return link(x, dy, z); };
/** Which of the four neighbours are the same: a bit each for +x -x +z -z. `like` says whether a state counts. */
export function mates(link: Link, id: number, facing: number, like: (state: number) => boolean): number {
  let j = 0;
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([x, z], i) => { const n = beside(link, facing, x!, 0, z!); if ((n & 255) === id && like(n >> 8)) j |= 1 << i; });
  return j;
}
/** Bits of `mates` as sides that are open. */
export const openly = (j: number) => (j & 3) | ((j & 12) << 2);

/** A few numbers that look like chance but are the same every time. */
export function dice(seed: number): () => number { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const wood = (v: Look) => FINISH + v.finish, cloth = (v: Look) => DYED + v.colour;
export const N_FINISH = FINISHES.length, N_COLOUR = DYES.length;
/** All eight corners of a box made of two points. */
export const room = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Room => [x0, y0, z0, x1, y1, z1];
