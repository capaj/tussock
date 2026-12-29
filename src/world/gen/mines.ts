import { Rng, hash3, rand3 } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { cageFor } from '../caged.ts';
import { realmOf } from '../realms.ts';
import { COVER, carved } from './caves.ts';
import type { Box, Hand, Ruin } from './ruins.ts';
import { Biome, SEA, newColumn, type Terrain } from './terrain.ts';

/**
 * Abandoned mines and dungeons under the Overworld, both after the original: a mine starts from one room and goes on in corridors, crossings and stairs,
 * a dungeon is a small room of rubble with a spawner in it, somewhere at the side of a cave.
 */

const DX = [0, 1, 0, -1] as const, DZ = [1, 0, -1, 0] as const;
const c = newColumn();
/** Is there something of another ruin between these corners? */
export type Taken = (b: Box) => boolean;

// ------------------------------------------------------------------ mines

/** One mine in each square of so many blocks, which it never leaves: the original has one in 250 chunks, which is the same. */
export const MINES = 256;
/** How far from its start and how many pieces after it another one may begin; blocks from one support to the next. */
const FAR = 80, DEEP = 8, BAY = 5;
/** Magma stands in the caves below this height, and so far below the sea an ordinary mine has to stay. */
const LOWEST = 11, BELOW = 10;
/** Rock that has to be left between a mine and whatever is above it. */
const ROOFING = 5;

/** `d`: which way it leads: 0 +z, 1 +x, 2 -z, 3 -x. */
interface Piece extends Box {
  kind: 'room' | 'corridor' | 'crossing' | 'stairs';
  d: number;
  /** After how many others it comes. */
  after: number;
  seed: number;
  /** Corridors: so many bays, whether there are rails in it, and whether cave spiders live there. */
  bays: number; rails: boolean; webbed: boolean;
  /** Rooms: the ways out of it. */
  ways: Box[];
  /** Which supports of a corridor have a ceiling above them. */
  held?: readonly boolean[];
}
interface Mine { pieces: Piece[]; /** One of the canyon lands, which may come out into the open. */ open: boolean }

const meets = (a: Box, b: Box) => a.x1 >= b.x0 && a.x0 <= b.x1 && a.z1 >= b.z0 && a.z0 <= b.z1 && a.y1 >= b.y0 && a.y0 <= b.y1;
/** So many blocks ahead from a place, three wide unless told otherwise: whichever way it leads, the numbers across go up from the place itself. */
function ahead(x: number, z: number, d: number, long: number, before = 0, after = 2): Pick<Box, 'x0' | 'z0' | 'x1' | 'z1'> {
  return d === 0 ? { x0: x - before, x1: x + after, z0: z, z1: z + long - 1 } : d === 2 ? { x0: x - before, x1: x + after, z0: z - long + 1, z1: z }
    : d === 1 ? { x0: x, x1: x + long - 1, z0: z - before, z1: z + after } : { x0: x - long + 1, x1: x, z0: z - before, z1: z + after };
}

/** Draws the plan of a mine around a room at height 0, all of it on the land between these corners. */
function dig(r: Rng, x: number, z: number, x0: number, z0: number, x1: number, z1: number): Piece[] {
  const start: Piece = { kind: 'room', d: 0, after: 0, seed: 0, bays: 0, rails: false, webbed: false, ways: [], x0: x, z0: z, x1: x + 7 + r.int(0, 5), z1: z + 7 + r.int(0, 5), y0: 0, y1: 4 + r.int(0, 5) }, out = [start];
  const grow = (x: number, y: number, z: number, d: number, after: number): Piece | null => {
    if (after > DEEP || Math.abs(x - start.x0) > FAR || Math.abs(z - start.z0) > FAR) return null;
    const roll = r.int(0, 99), room = (b: Box) => b.x0 > x0 && b.x1 < x1 && b.z0 > z0 && b.z1 < z1 && !out.some((q) => meets(q, b));
    const p: Piece = { kind: 'corridor', d, after: after + 1, seed: r.int(0, 0x7fffffff), bays: 0, rails: false, webbed: false, ways: [], x0: 0, y0: y, z0: 0, x1: 0, y1: y + 2, z1: 0 };
    if (roll >= 80) {
      p.kind = 'crossing';
      Object.assign(p, ahead(x, z, d, 5, 1, 3));
      if (r.chance(0.25)) p.y1 = y + 6;
      if (!room(p)) return null;
    } else if (roll >= 70) {
      p.kind = 'stairs';
      Object.assign(p, ahead(x, z, d, 9));
      p.y0 = y - 5;
      if (!room(p)) return null;
    } else {
      let n = r.int(2, 4);
      for (; n > 0; n--) if (room(Object.assign(p, ahead(x, z, d, n * BAY)))) break;
      if (!n) return null;
      p.bays = n; p.rails = r.int(0, 2) === 0; p.webbed = !p.rails && r.int(0, 22) === 0;
    }
    out.push(p);
    branch(p);
    return p;
  };
  const branch = (p: Piece) => {
    const { d, after: n } = p;
    /** Straight on from the end of it. */
    const on = (y: number) => grow(d === 1 ? p.x1 + 1 : d === 3 ? p.x0 - 1 : p.x0, y, d === 0 ? p.z1 + 1 : d === 2 ? p.z0 - 1 : p.z0, d, n);
    /** Out through one of its sides, towards the smaller numbers or the larger ones, so many blocks from its smaller end. */
    const side = (less: boolean, along: number, y: number, more = 0) => (d & 1 ? grow(p.x0 + along, y, less ? p.z0 - 1 : p.z1 + 1, less ? 2 : 0, n + more) : grow(less ? p.x0 - 1 : p.x1 + 1, y, p.z0 + along, less ? 3 : 1, n + more));
    if (p.kind === 'corridor') {
      const long = p.bays * BAY, turn = r.int(0, 3), y = p.y0 + r.int(-1, 1);
      if (turn < 2) on(y); else side(turn === 2, d === 0 || d === 1 ? long - 4 : 0, y);
      if (n < DEEP) for (let k = 3; k + 3 < long; k += BAY) { const roll = r.int(0, 4); if (roll < 2) side(roll === 0, k, p.y0, 1); }
    } else if (p.kind === 'stairs') on(p.y0);
    else {
      for (const way of [0, 1, 2, 3]) if (way !== ((d + 2) & 3)) leave(p, way, p.y0, n);
      if (p.y1 > p.y0 + 3) for (const way of [2, 3, 1, 0]) if (r.chance(0.5)) leave(p, way, p.y0 + 4, n);
    }
  };
  /** From the middle of one side of a crossing. */
  const leave = (p: Piece, way: number, y: number, n: number) => grow(way === 1 ? p.x1 + 1 : way === 3 ? p.x0 - 1 : p.x0 + 1, y, way === 0 ? p.z1 + 1 : way === 2 ? p.z0 - 1 : p.z0 + 1, way, n);
  const tall = Math.max(1, start.y1 - start.y0 + 1 - 4), w = start.x1 - x + 1, l = start.z1 - z + 1;
  for (const way of [2, 0, 3, 1]) {
    const wide = way & 1 ? l : w;
    for (let k = 0; k < wide; k += 4) {
      k += r.int(0, wide - 1);
      if (k + 3 > wide) break;
      const y = r.int(0, tall - 1) + 1, q = way === 2 ? grow(x + k, y, z - 1, 2, 0) : way === 0 ? grow(x + k, y, start.z1 + 1, 0, 0) : way === 3 ? grow(x - 1, y, z + k, 3, 0) : grow(start.x1 + 1, y, z + k, 1, 0);
      if (q) start.ways.push(way === 2 ? { ...cut(q), z0: z, z1: z + 1 } : way === 0 ? { ...cut(q), z0: start.z1 - 1, z1: start.z1 } : way === 3 ? { ...cut(q), x0: x, x1: x + 1 } : { ...cut(q), x0: start.x1 - 1, x1: start.x1 });
    }
  }
  return out;
}
const cut = ({ x0, y0, z0, x1, y1, z1 }: Box): Box => ({ x0, y0, z0, x1, y1, z1 });

/** Every few blocks along a piece, what the ground above it looks like. */
function* above(t: Terrain, p: Box) {
  const nx = Math.max(1, Math.round((p.x1 - p.x0 + 4) / 6)), nz = Math.max(1, Math.round((p.z1 - p.z0 + 4) / 6));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) yield t.sample(p.x0 - 2 + ((p.x1 - p.x0 + 4) * i) / nx + 0.5, p.z0 - 2 + ((p.z1 - p.z0 + 4) * j) / nz + 0.5, c);
}

export function mineAt(t: Terrain, i: number, j: number, key: string, taken: Taken): Ruin | null {
  const seed = hash3(i, 771, j, t.seed), r = new Rng(seed), x = i * MINES + r.int(64, MINES - 65), z = j * MINES + r.int(64, MINES - 65);
  if (realmOf((i - 1) * MINES) || realmOf((i + 2) * MINES)) return null;
  t.sample(x + 0.5, z + 0.5, c);
  const open = c.biome === Biome.Canyon && c.h > SEA + 1, all = dig(r, x, z, i * MINES, j * MINES, (i + 1) * MINES - 1, (j + 1) * MINES - 1), low = Math.min(...all.map((p) => p.y0)), high = Math.max(...all.map((p) => p.y1)), tall = high - low + 1;
  let shift: number;
  if (open) { // its middle lies somewhere between the sea and the ground
    t.sample((Math.min(...all.map((p) => p.x0)) + Math.max(...all.map((p) => p.x1))) / 2, (Math.min(...all.map((p) => p.z0)) + Math.max(...all.map((p) => p.z1))) / 2, c);
    shift = (c.h <= SEA ? SEA : r.int(SEA, Math.floor(c.h))) - Math.round((low + high) / 2);
  } else { const top = tall + LOWEST, most = SEA - BELOW; shift = (top < most ? r.int(top, most) : top) - high; }
  const pieces: Piece[] = [];
  for (const p of all) {
    p.y0 += shift; p.y1 += shift;
    for (const w of p.ways) { w.y0 += shift; w.y1 += shift; }
    if (p.y0 < LOWEST || taken({ x0: p.x0 - 1, y0: p.y0 - 1, z0: p.z0 - 1, x1: p.x1 + 1, y1: p.y1 + 1, z1: p.z1 + 1 })) continue;
    let fits = true;
    for (const s of above(t, p)) if (s.h < p.y1 + ROOFING && (!open || (p.y0 <= SEA + 1 && s.h < SEA + 2))) { fits = false; break; }
    if (fits) pieces.push(p);
  }
  if (pieces.length < 5) return null;
  const box = pieces.reduce((b, p) => ({ x0: Math.min(b.x0, p.x0), y0: Math.min(b.y0, p.y0), z0: Math.min(b.z0, p.z0), x1: Math.max(b.x1, p.x1), y1: Math.max(b.y1, p.y1), z1: Math.max(b.z1, p.z1) }), cut(pieces[0]!));
  return { kind: 'mine', key, seed, x, y: box.y0, z, ...box, plan: { pieces, open } satisfies Mine, rooms: pieces };
}

/** What a mine is made of, and must not be dug away again by the next piece of it. */
const OWN = new Set<number>([B.OAK_PLANKS, B.PINE_PLANKS, B.FENCE, B.OAK_LOG, B.PINE_LOG, B.BARS, B.BY_KEY.get('pine_fence')!.id]);
const CHAIN = B.ALIASES.get('chain')!;
/** What a pillar passes on its way down: anything one could walk through, but for magma. */
const passes = (v: number) => !B.SOLID[v & 255] && (v & 255) !== B.MAGMA;
const grows = (v: number) => B.TREE_TRUNKS.has(v & 255) || B.IS_LEAF[v & 255] === 1 || B.KIND[v & 255] === 3;

export function buildMine(t: Terrain, q: Ruin, o: Hand) {
  const { pieces, open } = q.plan as Mine, planks = open ? B.PINE_PLANKS : B.OAK_PLANKS, fence = open ? B.BY_KEY.get('pine_fence')!.id : B.FENCE, log = open ? B.PINE_LOG : B.OAK_LOG;
  /** Is there still rock or earth over this place? Only mines in the canyons ever come out from under it. */
  const under = (x: number, y: number, z: number) => { if (!open) return true; for (let k = 1; k < 48; k++) { const v = o.get(x, y + k, z); if (B.SOLID[v & 255] && !grows(v)) return true; } return false; };
  /** Takes a column of rock away, but leaves trees standing on the ground they grow on. */
  const clear = (x: number, y0: number, y1: number, z: number) => {
    let kept = open && grows(o.get(x, y1 + 1, z));
    if (!open && (o.get(x, y1 + 1, z) & 255) === B.GLOWCRYSTAL && B.OPAQUE[o.get(x, y1, z) & 255]) o.put(x, y1 + 1, z, B.AIR);
    for (let y = y1; y >= y0; y--) {
      const v = o.get(x, y, z), id = v & 255;
      if (open && grows(v)) { kept = true; continue; }
      if (!v || OWN.has(id) || id === B.WATER || kept) { kept = false; continue; }
      o.put(x, y, z, B.AIR);
    }
  };
  /** A floor of planks wherever there is none. */
  const floor = (x: number, y: number, z: number) => { if (B.OPAQUE[o.get(x, y, z) & 255] !== 1 && under(x, y, z)) o.put(x, y, z, planks); };
  /** What carries it over a gap: a pillar if the ground is near, or else chains from the ceiling. Neither goes through another part of the mine. */
  const carry = (x: number, y: number, z: number) => {
    if ((o.get(x, y, z) & 255) !== planks) return;
    let top = 256, firm = false, foot = 0;
    for (const p of pieces) if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) {
      const floor = p.kind === 'room' ? p.y0 : p.y0 - 1;
      if (floor > y && floor < top) { top = floor; firm = p.kind !== 'stairs'; } else if (p.y0 <= y) foot = Math.max(foot, p.y1);
    }
    for (let k = 1, down = true, up = true; (down || up) && k <= 50; k++) {
      if (down) {
        const v = o.get(x, y - k, z);
        if (y - k > foot && !passes(v) && B.OPAQUE[v & 255] === 1) { for (let n = 1; n < k; n++) o.put(x, y - n, z, log); return; }
        down = y - k > foot && passes(v) && k <= 20;
      }
      if (up) {
        const v = o.get(x, y + k, z), end = y + k === top;
        if (k > 1 && (end ? firm : B.OPAQUE[v & 255] === 1)) { o.put(x, y + 1, z, fence); for (let n = 2; n < k; n++) o.put(x, y + n, z, CHAIN); return; }
        up = !end && passes(v);
      }
    }
  };
  // at first everything is dug out, and only then built in, or a corridor would take away the ground under another one above it
  if (!o.dry) for (const p of pieces) if (o.near(p.x0, p.z0, p.x1, p.z1)) hew(p);
  for (const p of pieces) {
    const carts = p.kind === 'corridor' ? stores(p) : [];
    for (const [a, b] of carts) { const [x, z] = at(p, a, b); o.mark('cart', x, p.y0, z, p.d & 1); }
    if (o.dry || !o.near(p.x0, p.z0, p.x1, p.z1)) continue;
    if (p.kind === 'corridor') fit(p, carts);
    else if (p.kind !== 'stairs') for (let z = p.z0; z <= p.z1; z++) for (let x = p.x0; x <= p.x1; x++) floor(x, p.kind === 'room' ? p.y0 : p.y0 - 1, z);
    if (p.kind === 'crossing') for (const x of [p.x0 + 1, p.x1 - 1]) for (const z of [p.z0 + 1, p.z1 - 1]) { const v = o.get(x, p.y1 + 1, z); if (B.SOLID[v & 255] && !grows(v)) for (let y = p.y0; y <= p.y1; y++) o.put(x, y, z, planks); }
  }

  /** Digs one of them out of the rock. */
  function hew(p: Piece) {
    if (p.kind === 'room') {
      const w = p.x1 - p.x0 + 1, l = p.z1 - p.z0 + 1, mx = p.x0 + w / 2, mz = p.z0 + l / 2, spring = p.y0 + 4, rise = p.y1 - spring + 1;
      for (let z = p.z0; z <= p.z1; z++) for (let x = p.x0; x <= p.x1; x++) {
        let top = Math.min(p.y0 + 3, p.y1);
        const a = (x - mx) / (w / 2), b = (z - mz) / (l / 2);
        for (let y = spring; y <= p.y1; y++) { const k = (y - spring) / rise; if (a * a + b * b + k * k <= 1.05) top = y; }
        clear(x, p.y0 + 1, top, z);
      }
      for (const e of p.ways) for (let z = e.z0; z <= e.z1; z++) for (let x = e.x0; x <= e.x1; x++) clear(x, e.y1 - 2, e.y1, z);
    } else if (p.kind === 'crossing') {
      const storeys = p.y1 > p.y0 + 3;
      for (let z = p.z0; z <= p.z1; z++) for (let x = p.x0; x <= p.x1; x++) {
        const edge = x === p.x0 || x === p.x1, rim = z === p.z0 || z === p.z1;
        if (edge && rim) continue;
        if (storeys && (edge || rim)) { clear(x, p.y0, p.y0 + 2, z); clear(x, p.y1 - 2, p.y1, z); } else clear(x, p.y0, p.y1, z);
      }
    } else if (p.kind === 'stairs') {
      const steps = (b: number, y0: number, y1: number) => { for (let a = 0; a < 3; a++) { const [x, z] = at(p, a, b); clear(x, p.y0 + y0, p.y0 + y1, z); } };
      for (const b of [0, 1]) steps(b, 5, 7);
      for (let i = 0; i < 5; i++) steps(2 + i, 5 - i - (i < 4 ? 1 : 0), 7 - i);
      for (const b of [7, 8]) steps(b, 0, 2);
    } else for (let b = 0; b < p.bays * BAY; b++) for (let a = 0; a < 3; a++) { const [x, z] = at(p, a, b); clear(x, p.y0, luck(p, a, 2, b) < 0.8 ? p.y0 + 2 : p.y0 + 1, z); }
  }

  /** Puts everything into a corridor that miners need, and that has moved in since. */
  function fit(p: Piece, carts: readonly (readonly [number, number])[]) {
    const long = p.bays * BAY, { y0: y } = p, axis = p.d & 1;
    const put = (a: number, k: number, b: number, v: number) => { const [x, z] = at(p, a, b); o.put(x, y + k, z, v); };
    if (p.webbed) for (let b = 0; b < long; b++) for (let a = 0; a < 3; a++) for (const k of [0, 1]) { const [x, z] = at(p, a, b); if (luck(p, a, k, b) < 0.6 && !o.get(x, y + k, z) && under(x, y + k, z)) o.put(x, y + k, z, B.COBWEB); }
    const held = (p.held ??= supports(t, p, open));
    let nested = false;
    for (let n = 0; n < p.bays; n++) {
      const b = 2 + n * BAY;
      if (held[n]) {
        for (const a of [0, 2]) for (const k of [0, 1]) put(a, k, b, fence);
        const whole = luck(p, 1, 9, b) >= 0.25;
        for (const a of whole ? [0, 1, 2] : [0, 2]) put(a, 2, b, planks);
        if (whole) for (const s of [-1, 1]) if (luck(p, 1, 10 + s, b) < 0.05) { const [x, z] = at(p, 1, b + s); if (!o.get(x, y + 2, z)) o.put(x, y + 2, z, B.voxel(B.TORCH, 1 + (s > 0 ? p.d : (p.d + 2) & 3))); } // the floor of another corridor may be there
      }
      for (const a of [0, 2]) for (const s of [-2, -1, 1, 2]) if (luck(p, a, 20 + s, b) < (Math.abs(s) === 1 ? 0.1 : 0.05)) web(p, a, b + s, held[n]! && Math.abs(s) === 1);
      if (p.webbed && !nested) { const k = b - 1 + Math.floor(luck(p, 1, 30, b) * 3), [x, z] = at(p, 1, k); if (covered(t, x, y + 3, z, open) && under(x, y, z)) { nested = true; put(1, 0, k, cageFor('cave_spider')); } }
    }
    for (let b = 0; b < long; b++) for (let a = 0; a < 3; a++) { const [x, z] = at(p, a, b); floor(x, y - 1, z); }
    for (const b of p.bays > 1 ? [2, long - 3] : [2]) for (const a of [0, 2]) { const [x, z] = at(p, a, b); carry(x, y - 1, z); }
    const track = (a: number, b: number) => { const [x, z] = at(p, a, b), v = o.get(x, y, z); if ((!v || (v & 255) === B.COBWEB) && B.OPAQUE[o.get(x, y - 1, z) & 255] === 1) o.put(x, y, z, B.voxel(B.RAIL, axis)); };
    if (p.rails) for (let b = 0; b < long; b++) if (luck(p, 1, 31, b) < 0.9) track(1, b);
    for (const [a, b] of carts) track(a, b);
  }

  /** Spiders have been at work below the ceiling, where a web has at least two things to hold on to. */
  function web(p: Piece, a: number, b: number, beam: boolean) {
    const [x, z] = at(p, a, b), y = p.y0 + 2, [u, v] = at(p, a ? 3 : -1, b);
    if (o.get(x, y, z) || !under(x, y, z)) return;
    if ((beam ? 1 : 0) + (carved(t, x, y + 1, z) ? 0 : 1) + (carved(t, u, y, v) ? 0 : 1) >= 2) o.put(x, y, z, B.COBWEB);
  }
}
/** What has become of a place in it by chance, from 0 to 1; `k` tells the chances apart. */
function luck(p: Piece, a: number, k: number, b: number): number { const [x, z] = at(p, a, b); return rand3(x, p.y0 + k, z, p.seed); }
/** A place in a corridor or on stairs: `a` across, 0 to 2, and `b` from where it begins. */
function at(p: Piece, a: number, b: number): [number, number] {
  return p.d === 0 ? [p.x0 + a, p.z0 + b] : p.d === 2 ? [p.x0 + a, p.z1 - b] : p.d === 1 ? [p.x0 + b, p.z0 + a] : [p.x1 - b, p.z0 + a];
}
/** Everywhere a mine may stand on pillars or hang on chains: at both ends of its corridors, far above and below them. */
export function props(q: Ruin): Box[] {
  return (q.plan as Mine).pieces.flatMap((p) => (p.kind !== 'corridor' ? [] : (p.bays > 1 ? [2, p.bays * BAY - 3] : [2]).flatMap((b) => [0, 2].map((a): Box => { const [x, z] = at(p, a, b); return { x0: x - 1, x1: x + 1, z0: z - 1, z1: z + 1, y0: p.y0 - 21, y1: p.y0 + 49 }; }))));
}
/** Where carts with a chest have been left standing: one chance in a hundred at either side of every support. */
function stores(p: Piece): [a: number, b: number][] {
  const r = new Rng(p.seed ^ 0x3a17), out: [number, number][] = [];
  for (let n = 0; n < p.bays; n++) { const b = 2 + n * BAY; if (r.int(0, 99) === 0) out.push([2, b - 1]); if (r.int(0, 99) === 0) out.push([0, b + 1]); }
  return out;
}
/** Which supports of a corridor there are: those with something to hold up. */
function supports(t: Terrain, p: Piece, open: boolean): boolean[] {
  return Array.from({ length: p.bays }, (_, n) => [0, 1, 2].every((a) => {
    const [x, z] = at(p, a, 2 + n * BAY), y = p.y1 + 1;
    return covered(t, x, y, z, open) && !carved(t, x, y, z);
  }));
}
/** Is this place below the ground, whatever caves there are? Only mines in the canyons ever come out from under it. */
function covered(t: Terrain, x: number, y: number, z: number, open: boolean): boolean {
  if (!open) return true;
  t.sample(x + 0.5, z + 0.5, c);
  return y + 1 < c.h - (c.crag > 0.3 ? 1.3 * c.crag + 1 : 0);
}

// ------------------------------------------------------------------ dungeons

/** One dungeon at most in each square of so many blocks, and how often one looks for a place for it. */
export const DUNGEONS = 72;
const TRIES = 90, HEAD = 4;
/** Half its width and half its length without the middle; the chests and which way they open. */
interface Cellar { a: number; b: number; who: 'zombie' | 'skeleton' | 'spider'; chests: { x: number; z: number; f: number }[] }

export function dungeonAt(t: Terrain, i: number, j: number, key: string, taken: Taken): Ruin | null {
  const seed = hash3(i, 773, j, t.seed), r = new Rng(seed);
  if (realmOf((i - 1) * DUNGEONS) || realmOf((i + 2) * DUNGEONS)) return null;
  t.sample((i + 0.5) * DUNGEONS, (j + 0.5) * DUNGEONS, c);
  const roof = Math.max(40, Math.floor(c.h) - COVER - HEAD);
  search: for (let n = 0; n < TRIES; n++) {
    const a = r.int(2, 3), b = r.int(2, 3), x = i * DUNGEONS + r.int(5, DUNGEONS - 6), z = j * DUNGEONS + r.int(5, DUNGEONS - 6), y = r.int(LOWEST + 1, r.chance(0.6) ? 40 : roof);
    // open to the caves around it in one to five places, and at least one of them is high enough to walk in
    let gaps = 0, ways = 0;
    for (let v = -b - 1; v <= b + 1; v++) for (let u = -a - 1; u <= a + 1; u++) if ((Math.abs(u) > a || Math.abs(v) > b) && carved(t, x + u, y, z + v)) { if (++gaps > 5) continue search; if (carved(t, x + u, y + 1, z + v)) ways++; }
    if (!ways) continue;
    for (let v = -b - 1; v <= b + 1; v++) for (let u = -a - 1; u <= a + 1; u++) if (carved(t, x + u, y - 1, z + v) || carved(t, x + u, y + HEAD, z + v)) continue search;
    const box: Box = { x0: x - a - 1, y0: y - 1, z0: z - b - 1, x1: x + a + 1, y1: y + HEAD, z1: z + b + 1 };
    for (const s of above(t, box)) if (s.h < box.y1 + COVER) continue search;
    if (taken(box)) continue;
    const roll = r.next(), plan: Cellar = { a, b, who: roll < 0.5 ? 'zombie' : roll < 0.75 ? 'skeleton' : 'spider', chests: [] };
    for (let k = 0; k < 2; k++) for (let tries = 0; tries < 3; tries++) {
      const u = r.int(-a, a), v = r.int(-b, b), X = x + u, Z = z + v, firm = [0, 1, 2, 3].filter((f) => {
        const U = u + DX[f]!, V = v + DZ[f]!;
        return (Math.abs(U) > a || Math.abs(V) > b) && !carved(t, x + U, y, z + V);
      }), f = (firm[0]! + 2) & 3;
      if (firm.length !== 1 || plan.chests.some((o) => Math.abs(o.x - X) + Math.abs(o.z - Z) < (o.f === f ? 1 : 2))) continue;
      plan.chests.push({ x: X, z: Z, f });
      break;
    }
    return { kind: 'dungeon', key, seed, x, y, z, ...box, plan };
  }
  return null;
}

/** Old walls of rubble wherever there is rock, and nothing where a cave has broken in. */
export function buildDungeon(_t: Terrain, q: Ruin, o: Hand) {
  const { a, b, who, chests } = q.plan as Cellar;
  if (!o.dry) for (let z = q.z0; z <= q.z1; z++) for (let x = q.x0; x <= q.x1; x++) {
    const wall = x === q.x - a - 1 || x === q.x + a + 1 || z === q.z - b - 1 || z === q.z + b + 1;
    for (let k = HEAD - 1; k >= 0; k--) {
      if (!wall) { o.put(x, q.y + k, z, B.AIR); continue; }
      const solid = B.SOLID[o.get(x, q.y + k, z) & 255] === 1;
      if (solid) o.put(x, q.y + k, z, B.SOLID[o.get(x, q.y + k - 1, z) & 255] ? B.RUBBLE : B.AIR);
    }
    o.put(x, q.y - 1, z, rand3(x, 774, z, q.seed) < 0.75 ? B.MOSSY_RUBBLE : B.RUBBLE);
  }
  for (const { x, z, f } of chests) o.chest(x, q.y, z, f, 'dungeon');
  o.put(q.x, q.y, q.z, cageFor(who));
  o.mark('cage', q.x, q.y, q.z);
}
