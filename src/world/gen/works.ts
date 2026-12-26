import * as B from '../blocks.ts';
import type { Hand, Hoard, Mark } from './ruins.ts';

/** What belongs at a place of a building; LEAVE for whatever is there already. */
export type Stuff = number | ((a: number, k: number, b: number) => number);
export const LEAVE = -1;
const DX = [0, 1, 0, -1] as const, DZ = [1, 0, -1, 0] as const;

/** Builds in coordinates of its own, whichever way the building is turned: `a` to the right and `b` ahead of whoever comes in, `k` up from its ground floor. Sides: 0 ahead, 1 right, 2 back, 3 left. */
export class Works {
  readonly o: Hand;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The side of the world from which one comes in. */
  readonly f: number;
  constructor(o: Hand, x: number, y: number, z: number, f: number) { this.o = o; this.x = x; this.y = y; this.z = z; this.f = f; }
  X(a: number, b: number): number { const { f } = this; return this.x + (f === 2 ? a : f === 0 ? -a : f === 3 ? b : -b); }
  Z(a: number, b: number): number { const { f } = this; return this.z + (f === 2 ? b : f === 0 ? -b : f === 3 ? -a : a); }
  /** Which side of the world a side of the building is. */
  face(d: number): number { return (d + this.f + 2) & 3; }
  put(a: number, k: number, b: number, v: number) { if (v !== LEAVE) this.o.put(this.X(a, b), this.y + k, this.Z(a, b), v); }
  get(a: number, k: number, b: number): number { return this.o.get(this.X(a, b), this.y + k, this.Z(a, b)); }
  /** Fills everything between two corners. */
  box(a0: number, k0: number, b0: number, a1: number, k1: number, b1: number, what: Stuff) {
    const { o } = this, fixed = typeof what === 'number';
    if (!o.near(Math.min(this.X(a0, b0), this.X(a1, b1)), Math.min(this.Z(a0, b0), this.Z(a1, b1)), Math.max(this.X(a0, b0), this.X(a1, b1)), Math.max(this.Z(a0, b0), this.Z(a1, b1)))) return;
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const x = this.X(a, b), z = this.Z(a, b);
      if (!o.near(x, z, x, z)) continue;
      for (let k = k0; k <= k1; k++) { const v = fixed ? what : what(a, k, b); if (v !== LEAVE) o.put(x, this.y + k, z, v); }
    }
  }
  /** Steps that lead `n` blocks up towards side `d`, each `wide` blocks broad, to the right of where one begins. `under` is what they rest on; the way is free above them, so many blocks high. */
  flight(a: number, k: number, b: number, d: number, n: number, wide: number, step: number, under: Stuff, head = 4) {
    const ra = DZ[d]!, rb = -DX[d]!;
    for (let s = 0; s < n; s++) for (let w = 0; w < wide; w++) {
      const A = a + DX[d]! * s + ra * w, C = b + DZ[d]! * s + rb * w;
      for (let q = 0; q < s; q++) this.put(A, k + q, C, typeof under === 'number' ? under : under(A, k + q, C));
      this.put(A, k + s, C, step | (this.face((d + 2) & 3) << 8));
      for (let q = 1; q <= head; q++) this.put(A, k + s + q, C, B.AIR);
    }
  }
  chest(a: number, k: number, b: number, d: number, hoard: Hoard) { this.o.chest(this.X(a, b), this.y + k, this.Z(a, b), this.face(d), hoard); }
  mark(what: Mark, a: number, k: number, b: number, f = 0) { this.o.mark(what, this.X(a, b), this.y + k, this.Z(a, b), f); }
}
