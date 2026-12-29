import { FINISH } from '../data/palette.ts';
import { box, type ModelBox, type V3 } from './shapes.ts';

/** What stands and hangs about in old mines and dungeons. */

/** Blackened iron, see PALETTE. */
const IRON = 6;
/** As pale as painted wood. */
const SILK = FINISH + 5;

/** A cage of dark iron, as wide as its block, with bars on every side that leave a view of whoever is in it. */
export const CAGE: ModelBox[] = (() => {
  const out: ModelBox[] = [], bar = (a: V3, b: V3) => out.push(box(a, b, 'metal', { tint: IRON }));
  const E = 1.6, F = 16 - E, THIN = 0.7;
  for (const x of [0, F]) for (const y of [0, F]) { bar([x, y, 0], [x + E, y + E, 16]); bar([x, E, y], [x + E, F, y + E]); bar([E, x, y], [F, x + E, y + E]); }
  for (const k of [4.3, 7.65, 11]) for (const at of [0.5, 15.5 - THIN]) {
    // upright on the sides and along the floor and the lid, and others across them
    bar([k, E, at], [k + THIN, F, at + THIN]); bar([at, E, k], [at + THIN, F, k + THIN]); bar([k, at, E], [k + THIN, at + THIN, F]);
    bar([E, k, at + 0.1], [F, k + THIN, at + THIN - 0.1]); bar([at + 0.1, k, E], [at + THIN - 0.1, k + THIN, F]); bar([E, at + 0.1, k], [F, at + THIN - 0.1, k + THIN]);
  }
  return out;
})();

/** How wide and how high half a web is that hangs from corner to corner. */
export const SPAN = [11.1, 7.95] as const;
/** The threads of a web, from one point to another as shares of that: eight from the middle to all sides, and others that go around on them, the outermost of which hang in towards the middle. */
export const THREADS: readonly (readonly [a0: number, b0: number, a1: number, b1: number])[] = (() => {
  const out: [number, number, number, number][] = [], tips = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
  for (const [a, b] of tips) out.push([0, 0, a, b]);
  for (const ring of [0.22, 0.52, 0.86]) tips.forEach(([a, b], i) => {
    const [c, d] = tips[(i + 1) & 7]!, half = (ring - 0.06) / 2, A = (a + c) * half, B = (b + d) * half;
    if (ring < 0.8) out.push([a * ring, b * ring, c * ring, d * ring]); else out.push([a * ring, b * ring, A, B], [A, B, c * ring, d * ring]);
  });
  return out;
})();

/** Two webs that cross in the middle of a passage, from corner to corner. */
export const WEB: ModelBox[] = [1, -1].flatMap((side) => THREADS.map(([p, q, r, t], i) => {
  // each thread is flat, because each web is seen from its front or its back: across from its middle, and up from there
  const [W, H] = SPAN, a0 = p * W, b0 = q * H, a1 = r * W, b1 = t * H, long = Math.hypot(a1 - a0, b1 - b0), c = (a1 - a0) / long, s = (b1 - b0) / long, thick = i < 8 ? 0.09 : 0.065;
  const warp = ([x, y, z]: V3): V3 => { const a = a0 + x * c - y * s, b = b0 + x * s + y * c; return [8 + (a + z * side) * Math.SQRT1_2, 8 + b, 8 + (a * side - z) * Math.SQRT1_2]; };
  return { ...box([0, -thick, -0.02], [long, thick, 0.02], 'fine_wood', { tint: SILK }), hide: 15, warp };
}));
