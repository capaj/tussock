import { mat } from '../data/materials.ts';

/** Box in sixteenths of a block with a material per face: +x -x +y -y +z -z. */
export interface ModelBox {
  from: V3;
  to: V3;
  tex: number | number[];
  tint?: number;
  glow?: number;
  /** Clear like a window. */
  glass?: boolean;
  /** Not glass but the light in a portal. */
  veil?: boolean;
  /** Water that stands still in something. */
  fluid?: boolean;
  /** Wood of which the grain runs from the bottom to the top. */
  upright?: boolean;
  /** Bends the finished box: slopes, curves, tilted levers. */
  warp?: (p: V3) => V3;
  // ---- fine work, see joinery.ts
  /** The texture is cut for this part alone, with the grain along its longest side; the number picks the piece. */
  cut?: number;
  /** The side the grain runs along, where it is not the longest: 0 x, 1 y, 2 z. */
  grain?: 0 | 1 | 2;
  /** How far the edges of such a part are rounded: 0 crisp .. 15 like a cushion. */
  soft?: number;
  /** Sides nobody sees: a bit for each of +x -x +y -y +z -z. */
  hide?: number;
  /** A turned part with so many sides. The box is what it fits into, its line runs from the bottom to the top. */
  round?: number;
  /** How wide the top is compared with the bottom, along x and z. */
  taper?: readonly [number, number];
  /** How far a turned part bulges between its ends: half the angle its line turns through on the way up, in degrees. */
  swell?: number;
  /** How far a flat part curves across, half the angle in degrees, less than nothing if it is hollow. Folds in cloth. */
  bend?: number;
  /** A turned part seen from inside: a shade, a bowl. */
  inside?: boolean;
  /** Where the part goes in the end: three rows of a matrix, in sixteenths. Parts with one are shaded by the way they really lean. */
  frame?: Frame;
}

export type Frame = readonly number[];
/** What is next to a block, by how far it is away. */
export type Link = (dx: number, dy: number, dz: number) => number;

/** Materials of the six sides, named as one, as top, side and bottom, or all six. */
export function faces(t: string | string[] | undefined): number[] {
  if (!t) return [0, 0, 0, 0, 0, 0];
  if (typeof t === 'string') return Array(6).fill(mat(t));
  if (t.length === 3) return [t[1]!, t[1]!, t[0]!, t[2]!, t[1]!, t[1]!].map(mat); // top, side, bottom
  return t.map(mat);
}

export type V3 = [number, number, number];
export const box = (from: V3, to: V3, tex: string | string[], extra: Partial<ModelBox> = {}): ModelBox => ({ from, to, tex: typeof tex === 'string' ? mat(tex) : faces(tex), ...extra });

const UNMOVED: Frame = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
/** Where a frame takes a point. */
export const placed = (f: Frame, x: number, y: number, z: number): V3 => [f[0]! * x + f[1]! * y + f[2]! * z + f[3]!, f[4]! * x + f[5]! * y + f[6]! * z + f[7]!, f[8]! * x + f[9]! * y + f[10]! * z + f[11]!];
/** Moves a frame on by a turn or a shift. */
export const moved = (to: (p: V3) => V3, f: Frame = UNMOVED): Frame => { const o = to(placed(f, 0, 0, 0)), a = to(placed(f, 1, 0, 0)), b = to(placed(f, 0, 1, 0)), c = to(placed(f, 0, 0, 1)); return [0, 1, 2].flatMap((i) => [a[i]! - o[i]!, b[i]! - o[i]!, c[i]! - o[i]!, o[i]!]); };
/** Moves boxes by a rotation; `sides` names for every new side the old one that comes to lie there. */
const mapped = (boxes: ModelBox[], to: (p: V3) => V3, back: (p: V3) => V3, sides: number[]): ModelBox[] => boxes.map((b) => {
  if (b.frame || b.round || b.taper) return { ...b, frame: moved(to, b.frame) };
  const p = to(b.from), q = to(b.to), { tex, warp } = b;
  return { ...b, from: [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2])], to: [Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2])], tex: typeof tex === 'number' ? tex : sides.map((f) => tex[f]!), ...(b.hide ? { hide: sides.reduce((h, f, i) => h | (((b.hide! >> f) & 1) << i), 0) } : {}), ...(b.grain !== undefined ? { grain: (sides[b.grain * 2]! >> 1) as 0 | 1 | 2 } : {}), ...(warp ? { warp: (r: V3) => to(warp(back(r))) } : {}) };
});
/** Rotates boxes authored facing +z (south). Facing: 0 = +z, 1 = +x, 2 = -z, 3 = -x. */
export function rotateBoxes(boxes: ModelBox[], facing: number): ModelBox[] {
  for (let i = 0; i < facing; i++) boxes = mapped(boxes, ([x, y, z]) => [z, y, 16 - x], ([x, y, z]) => [16 - z, y, x], [4, 5, 2, 3, 1, 0]);
  return boxes;
}
/** Turns boxes authored facing +z towards any of the six sides: +x -x +y -y +z -z. */
export function aimBoxes(boxes: ModelBox[], d: number): ModelBox[] {
  if (d === 2) return mapped(boxes, ([x, y, z]) => [x, z, 16 - y], ([x, y, z]) => [x, 16 - z, y], [0, 1, 4, 5, 3, 2]);
  if (d === 3) return mapped(boxes, ([x, y, z]) => [x, 16 - z, y], ([x, y, z]) => [x, z, 16 - y], [0, 1, 5, 4, 2, 3]);
  return rotateBoxes(boxes, [1, 3, 0, 0, 0, 2][d] ?? 0);
}
