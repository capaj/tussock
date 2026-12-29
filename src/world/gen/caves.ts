import { smoothstep } from '../../core/math.ts';
import type { Noise } from '../../core/noise.ts';
import type { Terrain } from './terrain.ts';

/**
 * The hollows under the Overworld: winding tunnels where two fields are both near zero, and rare wide halls deep down.
 * Both fields are worked out on a lattice of four blocks and read back in between.
 */
export const first = (n: Noise, x: number, y: number, z: number) => n.n3(x / 52 + 7, y / 27, z / 52) + (y < 20 ? (20 - y) * 0.004 : 0);
export const second = (n: Noise, x: number, y: number, z: number) => Math.max(n.n3(x / 50 - 31, y / 25 + 9, z / 50 + 77), -1);
/** Is there a hollow where the fields are so large, at this height? */
export const hollow = (a: number, b: number, y: number) => a * a + b * b < 0.0075 + 0.012 * smoothstep(60, 14, y) || (y < 44 && a > 0.56 - smoothstep(30, 10, y) * 0.08);

/** How far below the ground a place has to be for `carved` to be right about it. Closer to it, lakes and rivers keep the tunnels away. */
export const COVER = 10;

const TALL = 65, KEPT = 6000;
/** Both fields along the upright lines of the lattice, as far as anybody has asked for them. */
const lines = new WeakMap<Terrain, Map<number, Float32Array>>();
function line(t: Terrain, all: Map<number, Float32Array>, i: number, k: number): Float32Array {
  const key = (i + 0x200000) * 0x400000 + k + 0x200000;
  let l = all.get(key);
  if (!l) { if (all.size > KEPT) all.clear(); all.set(key, (l = new Float32Array(TALL * 2).fill(NaN))); }
  return l;
}
const four = [0, 0, 0, 0, 0, 0, 0, 0].map(() => [0, 0] as [number, number]);
/** Is there a cave at this place? The same answer for everybody, without the chunk it lies in. */
export function carved(t: Terrain, x: number, y: number, z: number): boolean {
  if (y <= 3 || y >= 252) return false;
  let all = lines.get(t);
  if (!all) lines.set(t, (all = new Map()));
  const i = x >> 2, j = y >> 2, k = z >> 2, u = (x & 3) / 4, v = (y & 3) / 4, w = (z & 3) / 4, n = t.detail;
  for (let c = 0; c < 4; c++) {
    const a = i + (c & 1), b = k + (c >> 1), l = line(t, all, a, b);
    for (let d = 0; d < 2; d++) {
      const J = j + d, out = four[c * 2 + d]!;
      if (Number.isNaN(l[J]!)) { l[J] = first(n, a * 4, J * 4, b * 4); l[J + TALL] = second(n, a * 4, J * 4, b * 4); }
      out[0] = l[J]!; out[1] = l[J + TALL]!;
    }
  }
  const at = (f: 0 | 1) => {
    const level = (d: number) => (four[d]![f] * (1 - u) + four[2 + d]![f] * u) * (1 - w) + (four[4 + d]![f] * (1 - u) + four[6 + d]![f] * u) * w, low = level(0);
    return low + (level(1) - low) * v;
  };
  return hollow(at(0), at(1), y);
}
