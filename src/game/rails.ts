import * as B from '../world/blocks.ts';
import type { Get } from './physics.ts';

type Spot = [x: number, y: number, z: number];
type Put = (x: number, y: number, z: number, v: number) => unknown;

export const isRail = (v: number) => B.RAIL_KINDS.has(v & 255);
export const shapeOf = (v: number) => Math.min(9, (v >> 8) & 15);
const bends = (id: number) => id === B.RAIL;

/** The rail of a neighbouring column, which may lie a step higher or lower. */
export function railNear(get: Get, x: number, y: number, z: number): Spot | null { for (const d of [0, 1, -1]) if (isRail(get(x, y + d, z))) return [x, y + d, z]; return null; }
/** Rails to which this one really leads, and which lead back. */
function linked(get: Get, [x, y, z]: Spot): Spot[] {
  const out: Spot[] = [];
  for (const [dx, dy, dz] of B.RAIL_ENDS[shapeOf(get(x, y, z))]!) { const n = railNear(get, x + dx, y + dy, z + dz); if (n && leads(get, n, x, z)) out.push(n); }
  return out;
}
/** Does one end of this rail point at that column? */
const leads = (get: Get, [x, y, z]: Spot, tx: number, tz: number) => B.RAIL_ENDS[shapeOf(get(x, y, z))]!.some(([dx, , dz]) => x + dx === tx && z + dz === tz);

const N = 1, S = 2, W = 4, E = 8; // -z +z -x +x
/** Shape for ends on the given sides, or -1 when they do not decide it. */
const exact = (m: number, curves: boolean) => (!m ? -1 : !(m & (W | E)) ? 0 : !(m & (N | S)) ? 1 : curves ? { [S | E]: 6, [S | W]: 7, [N | W]: 8, [N | E]: 9 }[m] ?? -1 : -1);
function climb(get: Get, x: number, y: number, z: number, shape: number): number {
  if (shape === 0) return isRail(get(x, y + 1, z - 1)) ? 4 : isRail(get(x, y + 1, z + 1)) ? 5 : 0;
  if (shape === 1) return isRail(get(x + 1, y + 1, z)) ? 2 : isRail(get(x - 1, y + 1, z)) ? 3 : 1;
  return shape;
}
const write = (get: Get, put: Put, x: number, y: number, z: number, shape: number) => { const v = get(x, y, z); if (shapeOf(v) !== shape) put(x, y, z, B.voxel(v & 255, ((v >> 8) & 16) | shape)); };

/** Which sides hold a rail that would let this one join. */
function open(get: Get, x: number, y: number, z: number): number {
  let m = 0;
  for (const [bit, dx, dz] of [[N, 0, -1], [S, 0, 1], [W, -1, 0], [E, 1, 0]] as const) { const n = railNear(get, x + dx, y, z + dz); if (n && (linked(get, n).length !== 2 || linked(get, n).some((q) => q[0] === x && q[2] === z))) m |= bit; }
  return m;
}
/** Fits a rail into the track around it and bends its neighbours towards it. `signal` throws the switch where three tracks meet. */
export function layRail(get: Get, put: Put, x: number, y: number, z: number, signal: boolean) {
  const id = get(x, y, z) & 255, curves = bends(id), m = open(get, x, y, z);
  let shape = exact(m, curves);
  if (shape < 0 && m) {
    shape = !(m & (W | E)) ? 0 : !(m & (N | S)) ? 1 : -1;
    if (curves) for (const [q, s] of signal ? [[S | E, 6], [S | W, 7], [N | E, 9], [N | W, 8]] as const : [[N | W, 8], [N | E, 9], [S | W, 7], [S | E, 6]] as const) if ((m & q) === q) shape = s;
  }
  if (shape < 0) shape = shapeOf(get(x, y, z)) === 1 ? 1 : shapeOf(get(x, y, z)) > 5 ? shapeOf(get(x, y, z)) : shapeOf(get(x, y, z)) === 2 || shapeOf(get(x, y, z)) === 3 ? 1 : 0;
  write(get, put, x, y, z, climb(get, x, y, z, shape));
  for (const [dx, dy, dz] of B.RAIL_ENDS[shapeOf(get(x, y, z))]!) {
    const n = railNear(get, x + dx, y + dy, z + dz);
    if (!n) continue;
    const others = linked(get, n).filter((q) => q[0] !== x || q[2] !== z);
    if (others.length > 1) continue;
    let k = 0;
    for (const [qx, , qz] of [...others, [x, y, z] as Spot]) k |= qx > n[0] ? E : qx < n[0] ? W : qz > n[2] ? S : N;
    const s = exact(k, bends(get(...n) & 255));
    if (s >= 0) write(get, put, ...n, climb(get, ...n, s));
  }
}
/** How many tracks could meet here. */
export const meeting = (get: Get, x: number, y: number, z: number) => [[0, -1], [0, 1], [-1, 0], [1, 0]].filter(([dx, dz]) => railNear(get, x + dx!, y, z + dz!)).length;

/** The rail that follows when this one is left through end `e` (0 or 1), with the end one enters it by, or -1 where it does not lead back. */
export function onwards(get: Get, x: number, y: number, z: number, e: 0 | 1): { x: number; y: number; z: number; enter: number } | null {
  const [dx, dy, dz] = B.RAIL_ENDS[shapeOf(get(x, y, z))]![e]!, nx = x + dx, nz = z + dz;
  for (const ny of dy ? [y + 1, y] : [y, y - 1]) if (isRail(get(nx, ny, nz))) return { x: nx, y: ny, z: nz, enter: B.RAIL_ENDS[shapeOf(get(nx, ny, nz))]!.findIndex(([ax, , az]) => nx + ax === x && nz + az === z) };
  return null;
}
/** A point on the track, t = 0..1 from end 0 to end 1: place relative to the cell, then direction of travel. */
export function along(shape: number, t: number): { x: number; y: number; z: number; dx: number; dy: number; dz: number } {
  const [a, b] = B.RAIL_ENDS[shape]! as [readonly [number, number, number], readonly [number, number, number]], base = 2.8 / 16;
  if (shape < 6) { const u = t - 0.5, dx = b[0], dz = b[2]; return { x: 0.5 + dx * u, y: base + (a[1] ? 1 - t : 0), z: 0.5 + dz * u, dx, dy: a[1] ? -1 : 0, dz }; }
  // a quarter circle around the corner between the two ends
  const cx = 0.5 + (a[0] + b[0]) * 0.5, cz = 0.5 + (a[2] + b[2]) * 0.5, w = t * Math.PI * 0.5, s = Math.sin(w), c = Math.cos(w);
  return { x: cx - b[0] * 0.5 * c - a[0] * 0.5 * s, y: base, z: cz - b[2] * 0.5 * c - a[2] * 0.5 * s, dx: b[0] * s - a[0] * c, dy: 0, dz: b[2] * s - a[2] * c };
}
/** Length of the way through a cell, seen from above. */
export const reach = (shape: number) => (shape > 5 ? Math.PI / 4 : 1);
