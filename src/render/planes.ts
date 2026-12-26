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
  for (let k = 0; k < p.length; k += 4) if (p[k]! * (p[k]! > 0 ? x1 : x0) + p[k + 1]! * (p[k + 1]! > 0 ? y1 : y0) + p[k + 2]! * (p[k + 2]! > 0 ? z1 : z0) + p[k + 3]! < 0) return false;
  return true;
}
/** Is a box in the picture, or in what a mirror in the picture shows? */
export function inSight(f: Watched, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean { return boxInside(f.planes, x0, y0, z0, x1, y1, z1) || inMirror(f, x0, y0, z0, x1, y1, z1); }
/** Does a mirror in the picture show it? */
export function inMirror(f: Watched, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  for (const m of f.mirrors) if (boxInside(m.planes, x0, y0, z0, x1, y1, z1)) return true;
  return false;
}
/** Is any of a box within one of several sets of planes? */
export function boxInAny(all: readonly Float64Array[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  for (const p of all) if (boxInside(p, x0, y0, z0, x1, y1, z1)) return true;
  return false;
}

/**
 * Whatever can cast a shadow on something in a picture is within these planes: they go around all that is seen, and on from there towards the light, however far that is.
 * `wide`: what is this close to the picture counts as being in it.
 */
export function casting(seen: Float64Array, light: { x: number; y: number; z: number }, wide = 0): number[] {
  const out: number[] = [], n = 5; // no need for the plane at the far end: shadow maps end long before
  // does the way to the light lead further in behind a plane, or out through it?
  const inward = (i: number) => seen[i * 4]! * light.x + seen[i * 4 + 1]! * light.y + seen[i * 4 + 2]! * light.z, off = (i: number) => seen[i * 4 + 3]! + wide * Math.hypot(seen[i * 4]!, seen[i * 4 + 1]!, seen[i * 4 + 2]!);
  for (let i = 0; i < n; i++) {
    const a = inward(i);
    if (a < 0) continue;
    out.push(seen[i * 4]!, seen[i * 4 + 1]!, seen[i * 4 + 2]!, off(i));
    // the edges where such a plane meets one of the others are the outline that the light sees. From each of them another plane goes straight to the light
    for (let j = 0; j < n; j++) {
      const b = -inward(j);
      if (b > 0 && i >> 1 !== j >> 1) out.push(b * seen[i * 4]! + a * seen[j * 4]!, b * seen[i * 4 + 1]! + a * seen[j * 4 + 1]!, b * seen[i * 4 + 2]! + a * seen[j * 4 + 2]!, b * off(i) + a * off(j));
    }
  }
  return out;
}
