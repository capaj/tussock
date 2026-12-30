import * as B from '../world/blocks.ts';
import type { Get } from '../game/physics.ts';
import { PIECE } from '../world/furniture.ts';

const R = 28, RY = 12, W = R * 2 + 1, HY = RY * 2 + 1, N = W * W * HY;
const cost = new Float32Array(N), from = new Int32Array(N), stamp = new Uint32Array(N);
let run = 0;
const heap = new Int32Array(4096), rank = new Float32Array(4096);
let size = 0;
function push(c: number, f: number) {
  if (size >= heap.length - 1) return;
  let i = size++;
  while (i > 0) { const p = (i - 1) >> 1; if (rank[p]! <= f) break; heap[i] = heap[p]!; rank[i] = rank[p]!; i = p; }
  heap[i] = c; rank[i] = f;
}
function pop(): number {
  const top = heap[0]!, c = heap[--size]!, f = rank[size]!;
  let i = 0;
  for (;;) { let k = i * 2 + 1; if (k >= size) break; if (k + 1 < size && rank[k + 1]! < rank[k]!) k++; if (rank[k]! >= f) break; heap[i] = heap[k]!; rank[i] = rank[k]!; i = k; }
  heap[i] = c; rank[i] = f;
  return top;
}
/** The cell from which a search sets out, in the middle of all it can look at. */
let ox = 0, oy = 0, oz = 0;
const START = RY * W * W + R * W + R;
const cell = (x: number, y: number, z: number) => (y - oy + RY) * W * W + (z - oz + R) * W + (x - ox + R);
function begin(x: number, y: number, z: number, f: number) { run++; size = 0; ox = x; oy = y; oz = z; cost[START] = 0; from[START] = -1; stamp[START] = run; push(START, f); }
/** One step on from cell c: worth remembering if nothing cheaper has led there yet. */
function step(c: number, x: number, y: number, z: number, g: number, h: number) {
  const k = cell(x, y, z);
  if (stamp[k] === run && cost[k]! <= g) return;
  stamp[k] = run; cost[k] = g; from[k] = c;
  push(k, g + h);
}
/** The way to a cell, x, y, z from the first step on. */
function trace(end: number): number[] {
  const out: number[] = [];
  for (let c = end; c !== START && c >= 0; c = from[c]!) out.push((Math.floor(c / W) % W) - R + oz, Math.floor(c / (W * W)) - RY + oy, (c % W) - R + ox);
  return out.reverse();
}

/** 0 open, 1 blocked, 2 water, 3 deadly. Open doors and gates are open, unless they are to count as `solid` all the same. */
function kind(get: Get, x: number, y: number, z: number, solid = false): number {
  const v = get(x, y, z), id = v & 255;
  if (B.WET[id]) return 2;
  if (id === B.MAGMA || id === B.CACTUS) return 3;
  return B.SOLID[id] && (solid || !B.ajar(v)) ? 1 : 0;
}
/** The side of its cell on which the leaf of an open door stands: 0 -z, 1 -x, 2 +z, 3 +x. -1 for everything else. */
const leaf = (v: number) => (B.ajar(v) && B.DOORS.has(v & 255) ? ((v >> 8) + 1) & 3 : -1);
/** The same for the directions in which a path goes on: +x -x +z -z. */
const SIDE = [3, 1, 2, 0], SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** Does this cell lie in an open door or gate, or straight in front of one, up to two steps away? There one has to be slim, but only there. */
function doorway(get: Get, x: number, y: number, z: number): boolean {
  if (B.ajar(get(x, y, z))) return true;
  for (let d = 0; d < 4; d++) for (let k = 1; k <= 2; k++) {
    const X = x + (d === 0 ? k : d === 1 ? -k : 0), Z = z + (d === 2 ? k : d === 3 ? -k : 0);
    // the way through goes along x if it faces that way; it may be a step higher or lower
    for (let j = -1; j <= 1; j++) { const v = get(X, y + j, Z); if (B.ajar(v) && ((v >> 8) & 1) === (d < 2 ? 1 : 0)) return true; }
    if (kind(get, X, y, Z) === 1) break;
  }
  return false;
}
/** Taller than a block, whatever it looks like. */
const fenced = (id: number) => B.FENCES.has(id) || B.WALLS.has(id) || B.GATES.has(id);
/**
 * Can a body of this size stand with its feet in the cell? Returns the extra cost, or -1. A wide one keeps clear of whatever is beside it,
 * except, if it minds its `steps`, of a single block: it only just touches that, and climbs up there or has come down from it. And
 * except at an open door: there it draws in its sides.
 */
export function standable(get: Get, x: number, y: number, z: number, wide: number, tall: number, steps = false): number {
  let extra = 0, close = 0, lifted = false, door: boolean | null = null;
  for (let dz = -wide; dz <= wide; dz++) for (let dx = -wide; dx <= wide; dx++) for (let dy = 0; dy < tall; dy++) {
    const k = kind(get, x + dx, y + dy, z + dz);
    if (k === 1 && steps && !dy && (dx || dz) && !fenced(get(x + dx, y, z + dz) & 255)) { close = Math.max(close, 0.3); lifted ||= kind(get, x + dx, y + 1, z + dz) !== 1; continue; }
    if (k === 1 && (dx || dz) && (door ??= doorway(get, x, y, z))) { close = 0.5; continue; }
    if (k === 1 || k === 3) return -1;
    if (k === 2) extra = 6;
  }
  // what it touches lifts it up, and under the eaves of a house there is no room for that: it would never get out again
  if (lifted) for (let dz = -wide; dz <= wide; dz++) for (let dx = -wide; dx <= wide; dx++) if (kind(get, x + dx, y + tall, z + dz) === 1 && !(door ??= doorway(get, x, y, z))) return -1;
  const under = get(x, y - 1, z), below = under & 255;
  if (fenced(below) || below === B.MAGMA || below === B.CACTUS || B.PITS.has(below)) return -1;
  if ((!B.SOLID[below] || B.ajar(under)) && !extra) return -1;
  return extra + close + (PIECE[below] ? 3 : 0); // not across the table if there is a way around it
}

/**
 * A* over standing places. Returns x, y, z triples from the first step to the goal, or to the place
 * that came closest to it when the goal is out of reach. A wide body that is `wedged`, because somebody has closed the door on it, gets
 * out of there first.
 */
export function findPath(get: Get, sx: number, sy: number, sz: number, tx: number, ty: number, tz: number, wide: number, tall: number, limit = 700, wedged = false): number[] {
  const guess = (x: number, y: number, z: number) => Math.hypot(x - tx, (y - ty) * 1.2, z - tz);
  let best = START, bestAt = guess(sx, sy, sz);
  begin(sx, sy, sz, bestAt);
  for (let n = 0; size > 0 && n < limit; n++) {
    const c = pop(), y = Math.floor(c / (W * W)) - RY + sy, z = (Math.floor(c / W) % W) - R + sz, x = (c % W) - R + sx, g = cost[c]!, h = guess(x, y, z), here = get(x, y, z), beside = leaf(here);
    if (h < bestAt) { bestAt = h; best = c; }
    if (h < 1.1) break;
    for (let d = 0; d < 8; d++) {
      const dx = d < 4 ? (d === 0 ? 1 : d === 1 ? -1 : 0) : d & 1 ? 1 : -1, dz = d < 4 ? (d === 2 ? 1 : d === 3 ? -1 : 0) : d & 2 ? 1 : -1, nx = x + dx, nz = z + dz;
      if (Math.abs(nx - sx) >= R || Math.abs(nz - sz) >= R) continue;
      if (d >= 4 && (kind(get, x + dx, y, z, true) || kind(get, x, y, z + dz, true) || kind(get, x + dx, y + 1, z, true) === 1 || kind(get, x, y + 1, z + dz, true) === 1 || B.ajar(here) || B.ajar(get(nx, y, nz)))) continue; // no cutting corners, and straight through doors
      if (d < 4 && beside === SIDE[d]) continue; // not through the leaf of an open door
      const broad = wedged && Math.abs(nx - sx) <= 2 && Math.abs(nz - sz) <= 2 ? 0 : wide;
      let ny = y, e = standable(get, nx, y, nz, broad, tall, d < 4);
      if (e < 0) {
        if (d < 4 && kind(get, x, y + tall, z) !== 1 && (e = standable(get, nx, y + 1, nz, broad, tall, true)) >= 0) { ny = y + 1; e += 0.6; } // hop up one block
        else if (kind(get, nx, y, nz) !== 1 && kind(get, nx, y + tall - 1, nz) !== 1) for (let k = 1; k <= 3 && e < 0; k++) { e = standable(get, nx, y - k, nz, broad, tall, d < 4); if (e >= 0) { ny = y - k; e += k * 0.5; } else if (kind(get, nx, y - k, nz) === 1) break; }
      }
      if (e < 0 || Math.abs(ny - sy) >= RY || (d < 4 && leaf(get(nx, ny, nz)) === ((SIDE[d]! + 2) & 3))) continue;
      step(c, nx, ny, nz, g + (d < 4 ? 1 : 1.414) + e, guess(nx, ny, nz));
    }
  }
  return trace(best);
}

/**
 * The same through the air, for a body that takes up `tall` cells one above the other: over a roof, through a hole in the wall, or in by
 * an open door. Empty when there is no way.
 */
export function findAirway(get: Get, sx: number, sy: number, sz: number, tx: number, ty: number, tz: number, tall: number, limit = 2400): number[] {
  const guess = (x: number, y: number, z: number) => Math.hypot(x - tx, y - ty, z - tz) * 1.4; // rather soon than the shortest there is
  const airy = (x: number, y: number, z: number, solid = false) => { for (let k = 0; k < tall; k++) if (kind(get, x, y + k, z, solid)) return false; return true; };
  begin(sx, sy, sz, guess(sx, sy, sz));
  for (let n = 0; size > 0 && n < limit; n++) {
    const c = pop(), y = Math.floor(c / (W * W)) - RY + sy, z = (Math.floor(c / W) % W) - R + sz, x = (c % W) - R + sx, g = cost[c]!, here = get(x, y, z), beside = leaf(here);
    if (guess(x, y, z) < 1.8) return trace(c);
    for (let d = 0; d < 10; d++) {
      const dy = d === 8 ? 1 : d === 9 ? -1 : 0, dx = dy ? 0 : d < 4 ? (d === 0 ? 1 : d === 1 ? -1 : 0) : d & 1 ? 1 : -1, dz = dy ? 0 : d < 4 ? (d === 2 ? 1 : d === 3 ? -1 : 0) : d & 2 ? 1 : -1, X = x + dx, Y = y + dy, Z = z + dz;
      if (Math.abs(X - sx) >= R || Math.abs(Z - sz) >= R || Math.abs(Y - sy) >= RY || !airy(X, Y, Z)) continue;
      if (d < 4 && (beside === SIDE[d] || leaf(get(X, Y, Z)) === ((SIDE[d]! + 2) & 3))) continue;
      if (d >= 4 && !dy && (!airy(X, y, z, true) || !airy(x, y, Z, true) || B.ajar(here) || B.ajar(get(X, Y, Z)))) continue;
      step(c, X, Y, Z, g + (d < 4 || dy ? 1 : 1.414), guess(X, Y, Z));
    }
  }
  return [];
}

/** A path ends one step before its goal, but nobody stops in a doorway: they go right through, or stay in front of it. */
export function clearDoorway(get: Get, path: number[], x: number, y: number, z: number, tall: number) {
  while (path.length && B.ajar(get(path.at(-3)!, path.at(-2)!, path.at(-1)!))) {
    const [X, Y, Z] = path.slice(-3) as [number, number, number], d = SIDES.findIndex(([dx, dz]) => X + dx === x && Z + dz === z);
    if (Y === y && d >= 0 && leaf(get(X, Y, Z)) !== SIDE[d] && !B.ajar(get(x, y, z)) && standable(get, x, y, z, 0, tall) >= 0) { path.push(x, y, z); return; }
    path.length -= 3;
  }
}

/**
 * Pulls a path straight wherever the ground is open and level, because its cells only know eight directions. x and z are where the
 * walker is, counted like the path itself from the middle of a cell. The points stay about a metre apart. A slim walker needs `room` on
 * either side of the line, or it runs into whatever stands just beside it; around a wide one all cells are looked at anyway.
 */
export function straighten(get: Get, path: readonly number[], x: number, y: number, z: number, wide: number, tall: number, room = 0): number[] {
  const out: number[] = [], open = (px: number, pz: number) => {
    if (standable(get, Math.floor(px), y, Math.floor(pz), wide, tall) !== 0 || B.ajar(get(Math.floor(px), y, Math.floor(pz)))) return false; // through a door it goes right in the middle
    if (room) for (let i = 0; i < 4; i++) for (let dy = 0; dy < tall; dy++) if (kind(get, Math.floor(px + (i & 1 ? room : -room)), y + dy, Math.floor(pz + (i & 2 ? room : -room)), true)) return false;
    return true;
  };
  for (let i = 0; i < path.length;) {
    let last = i;
    while (last + 3 < path.length && last < i + 33 && path[last + 1] === y && path[last + 4] === y) last += 3;
    // the farthest place that can be reached on a straight line
    for (; last > i; last -= 3) {
      const dx = path[last]! - x, dz = path[last + 2]! - z, n = Math.ceil(Math.hypot(dx, dz) * (room ? 4 : 2));
      let k = 1;
      while (k < n && open(x + (dx * k) / n + 0.5, z + (dz * k) / n + 0.5)) k++;
      if (k >= n) break;
    }
    const tx = path[last]!, tz = path[last + 2]!, n = last > i ? Math.max(1, Math.round(Math.hypot(tx - x, tz - z))) : 1;
    y = path[last + 1]!;
    for (let k = 1; k <= n; k++) out.push(x + ((tx - x) * k) / n, y, z + ((tz - z) * k) / n);
    x = tx; z = tz;
    i = last + 3;
  }
  return out;
}
