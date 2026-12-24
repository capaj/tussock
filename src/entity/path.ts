import * as B from '../world/blocks.ts';
import type { Get } from '../game/physics.ts';

const R = 28, RY = 12, W = R * 2 + 1, HY = RY * 2 + 1, N = W * W * HY;
const cost = new Float32Array(N), from = new Int32Array(N), stamp = new Uint32Array(N);
let run = 0;
const heap = new Int32Array(4096), rank = new Float32Array(4096);

/** 0 open, 1 blocked, 2 water, 3 deadly. */
function kind(get: Get, x: number, y: number, z: number): number {
  const id = get(x, y, z) & 255;
  if (id === B.WATER) return 2;
  if (id === B.MAGMA || id === B.CACTUS) return 3;
  return B.SOLID[id] ? 1 : 0;
}
/** Taller than a block, whatever it looks like. */
const fenced = (id: number) => B.FENCES.has(id) || B.WALLS.has(id) || B.GATES.has(id);
/**
 * Can a body of this size stand with its feet in the cell? Returns the extra cost, or -1. A wide one keeps clear of whatever is beside it,
 * except, if it minds its `steps`, of a single block: it only just touches that, and climbs up there or has come down from it.
 */
export function standable(get: Get, x: number, y: number, z: number, wide: number, tall: number, steps = false): number {
  let extra = 0, close = 0;
  for (let dz = -wide; dz <= wide; dz++) for (let dx = -wide; dx <= wide; dx++) for (let dy = 0; dy < tall; dy++) {
    const k = kind(get, x + dx, y + dy, z + dz);
    if (k === 1 && steps && !dy && (dx || dz) && !fenced(get(x + dx, y, z + dz) & 255)) { close = 0.3; continue; }
    if (k === 1 || k === 3) return -1;
    if (k === 2) extra = 6;
  }
  const below = get(x, y - 1, z) & 255;
  if (B.FENCES.has(below) || B.WALLS.has(below) || (B.GATES.has(below) && !((get(x, y - 1, z) >> 8) & 4)) || below === B.MAGMA || below === B.CACTUS) return -1;
  if (!B.SOLID[below] && !extra) return -1;
  return extra + close;
}

/**
 * A* over standing places. Returns x, y, z triples from the first step to the goal, or to the place
 * that came closest to it when the goal is out of reach.
 */
export function findPath(get: Get, sx: number, sy: number, sz: number, tx: number, ty: number, tz: number, wide: number, tall: number, limit = 700): number[] {
  run++;
  const cell = (x: number, y: number, z: number) => (y - sy + RY) * W * W + (z - sz + R) * W + (x - sx + R);
  const guess = (x: number, y: number, z: number) => Math.hypot(x - tx, (y - ty) * 1.2, z - tz);
  let size = 0;
  const push = (c: number, f: number) => {
    if (size >= heap.length - 1) return;
    let i = size++;
    while (i > 0) { const p = (i - 1) >> 1; if (rank[p]! <= f) break; heap[i] = heap[p]!; rank[i] = rank[p]!; i = p; }
    heap[i] = c; rank[i] = f;
  };
  const pop = () => {
    const top = heap[0]!, c = heap[--size]!, f = rank[size]!;
    let i = 0;
    for (;;) { let k = i * 2 + 1; if (k >= size) break; if (k + 1 < size && rank[k + 1]! < rank[k]!) k++; if (rank[k]! >= f) break; heap[i] = heap[k]!; rank[i] = rank[k]!; i = k; }
    heap[i] = c; rank[i] = f;
    return top;
  };
  const start = cell(sx, sy, sz);
  cost[start] = 0; from[start] = -1; stamp[start] = run;
  push(start, guess(sx, sy, sz));
  let best = start, bestAt = guess(sx, sy, sz);
  for (let n = 0; size > 0 && n < limit; n++) {
    const c = pop(), y = Math.floor(c / (W * W)) - RY + sy, z = (Math.floor(c / W) % W) - R + sz, x = (c % W) - R + sx, g = cost[c]!, h = guess(x, y, z);
    if (h < bestAt) { bestAt = h; best = c; }
    if (h < 1.1) break;
    for (let d = 0; d < 8; d++) {
      const dx = d < 4 ? (d === 0 ? 1 : d === 1 ? -1 : 0) : d & 1 ? 1 : -1, dz = d < 4 ? (d === 2 ? 1 : d === 3 ? -1 : 0) : d & 2 ? 1 : -1, nx = x + dx, nz = z + dz;
      if (Math.abs(nx - sx) >= R || Math.abs(nz - sz) >= R) continue;
      if (d >= 4 && (kind(get, x + dx, y, z) || kind(get, x, y, z + dz) || kind(get, x + dx, y + 1, z) === 1 || kind(get, x, y + 1, z + dz) === 1)) continue; // no cutting corners
      let ny = y, e = standable(get, nx, y, nz, wide, tall, d < 4);
      if (e < 0) {
        if (d < 4 && kind(get, x, y + tall, z) !== 1 && (e = standable(get, nx, y + 1, nz, wide, tall, true)) >= 0) { ny = y + 1; e += 0.6; } // hop up one block
        else if (kind(get, nx, y, nz) !== 1 && kind(get, nx, y + tall - 1, nz) !== 1) for (let k = 1; k <= 3 && e < 0; k++) { e = standable(get, nx, y - k, nz, wide, tall, d < 4); if (e >= 0) { ny = y - k; e += k * 0.5; } else if (kind(get, nx, y - k, nz) === 1) break; }
      }
      if (e < 0 || Math.abs(ny - sy) >= RY) continue;
      const c2 = cell(nx, ny, nz), g2 = g + (d < 4 ? 1 : 1.414) + e;
      if (stamp[c2] === run && cost[c2]! <= g2) continue;
      stamp[c2] = run; cost[c2] = g2; from[c2] = c;
      push(c2, g2 + guess(nx, ny, nz));
    }
  }
  const out: number[] = [];
  for (let c = best; c !== start && c >= 0; c = from[c]!) out.push((Math.floor(c / W) % W) - R + sz, Math.floor(c / (W * W)) - RY + sy, (c % W) - R + sx);
  return out.reverse();
}

/**
 * Pulls a path straight wherever the ground is open and level, because its cells only know eight directions. x and z are where the
 * walker is, counted like the path itself from the middle of a cell. The points stay about a metre apart. A slim walker needs `room` on
 * either side of the line, or it runs into whatever stands just beside it; around a wide one all cells are looked at anyway.
 */
export function straighten(get: Get, path: readonly number[], x: number, y: number, z: number, wide: number, tall: number, room = 0): number[] {
  const out: number[] = [], open = (px: number, pz: number) => {
    if (standable(get, Math.floor(px), y, Math.floor(pz), wide, tall) !== 0) return false;
    if (room) for (let i = 0; i < 4; i++) for (let dy = 0; dy < tall; dy++) if (kind(get, Math.floor(px + (i & 1 ? room : -room)), y + dy, Math.floor(pz + (i & 2 ? room : -room)))) return false;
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
