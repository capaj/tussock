import type * as THREE from 'three';

/** What is looked at: a picture, and what the mirrors in it show. */
export interface Watched { planes: Float64Array; mirrors: readonly { planes: Float64Array }[] }

/** Six inward facing planes (a, b, c, d) from a view-projection matrix. */
export function frustumPlanes(m: THREE.Matrix4, out: Float64Array = new Float64Array(24)): Float64Array {
  const e = m.elements;
  for (let i = 0; i < 3; i++) for (let s = 0; s < 2; s++) {
    const k = (i * 2 + s) * 4, g = s ? -1 : 1;
    for (let c = 0; c < 4; c++) out[k + c] = e[c * 4 + 3]! + g * e[c * 4 + i]!;
  }
  return out;
}
/** Is any of a box on the inner side of all of them? */
export function boxInside(p: Float64Array, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  for (let k = 0; k < 24; k += 4) if (p[k]! * (p[k]! > 0 ? x1 : x0) + p[k + 1]! * (p[k + 1]! > 0 ? y1 : y0) + p[k + 2]! * (p[k + 2]! > 0 ? z1 : z0) + p[k + 3]! < 0) return false;
  return true;
}
/** Is a box in the picture, or in what a mirror in the picture shows? */
export function inSight(f: Watched, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean { return boxInside(f.planes, x0, y0, z0, x1, y1, z1) || inMirror(f, x0, y0, z0, x1, y1, z1); }
/** Does a mirror in the picture show it? */
export function inMirror(f: Watched, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  for (const m of f.mirrors) if (boxInside(m.planes, x0, y0, z0, x1, y1, z1)) return true;
  return false;
}
