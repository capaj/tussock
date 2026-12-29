import { DARKRIND, FLESH, HOLLOW, PALERIND, RIND, STALK } from '../data/palette.ts';
import { Kit } from './joinery.ts';
import { rotateBoxes, type ModelBox, type V3 } from './shapes.ts';

/** What grows on the ground and is as large as a block: pumpkins, melons, and pumpkins with a face. */

/** How far out the skin is at this angle: not a circle but halfway to a square, so that one lies snugly beside or on top of the next. */
const out = (a: number, r: number) => r / (Math.abs(Math.sin(a)) ** 3.4 + Math.abs(Math.cos(a)) ** 3.4) ** (1 / 3.4);
/** A body in ribs. `profile`: from the bottom to the top, how wide it is there; `groove`: how much narrower between two ribs; `tint`: the colour of each strip, two to a rib. */
function ribbed(k: Kit, ribs: number, profile: readonly (readonly [y: number, r: number])[], groove: number, tint: (strip: number, row: number) => number) {
  const n = ribs * 2, half = Math.PI / n, at = (i: number, row: number): V3 => {
    // a strip runs from the middle of a rib to the groove beside it
    const a = i * half * 2, [y, r] = profile[row]!, d = out(a, r) * (i & 1 ? groove : 1), sink = i & 1 ? 0 : row === profile.length - 1 ? 0 : 0.12;
    return [8 + Math.sin(a) * d, y + (y > 8 ? sink : 0), 8 + Math.cos(a) * d];
  };
  for (let row = 0; row + 1 < profile.length; row++) {
    const [y0, r0] = profile[row]!, [y1, r1] = profile[row + 1]!, [y2, r2] = profile[row + 2] ?? [y1, r1], turn = Math.atan2(r1 - r2, y2 - y1 || 1e-6) - Math.atan2(r0 - r1, y1 - y0 || 1e-6);
    for (let i = 0; i < n; i++) k.facet(at(i, row), at(i + 1, row), at(i + 1, row + 1), at(i, row + 1), 'plaster', tint(i, row), { bend: 180 / n + 3, swell: Math.max(0, Math.min(24, (turn * 180) / Math.PI / 4)), cut: 16 * i + row });
  }
}

const BODY = [[0, 5.6], [1, 6.9], [4, 7.8], [10.4, 7.85], [13.4, 7.1], [14.9, 5.2], [15, 3.2], [13.9, 1.3]] as const;
const pumpkin = (() => {
  const k = new Kit();
  ribbed(k, 12, BODY, 0.915, () => RIND);
  // the stalk stands in a hollow, and leans
  k.tube([[8, 13.6, 8], [8.1, 14.7, 8], [8.6, 15.9, 8.3]], 0.95, 'pine_bark', STALK, 5);
  for (const [x, z] of [[1.7, 0.4], [-1.5, 0.9], [0.2, -1.8], [-0.4, 1.9]] as const) k.rod([8, 14.5, 8], [8 + x, 13.75, 8 + z], 0.45, 'pine_bark', STALK, 4, { thin: 0.5 });
  return k.parts;
})();
const melon = (() => {
  const k = new Kit(), wide = [[0, 5.9], [0.9, 7], [4, 7.85], [11.6, 7.85], [14.8, 6.9], [15.7, 5.4], [15.95, 2.6], [15.9, 0.02]] as const;
  ribbed(k, 10, wide, 0.985, (i) => (i & 1 ? PALERIND : DARKRIND));
  k.rod([8, 15.5, 8], [8.25, 16, 8.1], 0.6, 'pine_bark', STALK, 5);
  return k.parts;
})();

/** Two eyes, a nose, and a mouth with teeth missing. They stick out of the skin by as much as nobody notices, dark as a hole or with a light behind them. */
function face(lit: boolean): ModelBox[] {
  const k = new Kit(), o = lit ? { glow: 7 } : {}, tint = lit ? FLESH : HOLLOW, cut = (x0: number, y0: number, x1: number, y1: number, taper: number) => k.part(x0, y0, 13.4, x1, y1, 15.98, 'plaster', tint, { ...(taper === 1 ? {} : { taper: [taper, 1] as const }), hide: 0b100000, ...o });
  for (const x of [4.7, 11.3]) cut(x - 1.75, 8.6, x + 1.75, 11.9, 0.08);
  cut(7.25, 7.1, 8.75, 8.6, 0.1);
  // the mouth climbs towards its corners
  cut(4.6, 3.2, 11.4, 5, 1.1);
  for (const x of [3, 11.7]) cut(x, 4.1, x + 1.3, 6.4, 1);
  for (const [x, y] of [[4.3, 5], [10.4, 5]] as const) cut(x, y, x + 1.3, y + 0.9, 0.3);
  cut(7.3, 5, 8.7, 5.9, 0.3);
  return k.parts;
}
const carved = [0, 1, 2, 3].map((f) => rotateBoxes([...pumpkin, ...face(false)], f)), lamp = [0, 1, 2, 3].map((f) => rotateBoxes([...pumpkin, ...face(true)], f));

/** By their state: 0 a pumpkin, 1 a melon, from 4 on a carved pumpkin and from 8 on a jack o'lantern, with the side they look to. */
export const gourd = (s: number): ModelBox[] => (s === 1 ? melon : s >> 2 === 1 ? carved[s & 3]! : s >> 2 === 2 ? lamp[s & 3]! : pumpkin);
