import { GOLD, STEEL } from '../data/palette.ts';
import { box, moved, type ModelBox, type V3 } from './shapes.ts';

/** What the people of a village work with, and the bell that calls them together. All of it looks towards +z. */

/** Tips a box about an axis along x, as the desk of somebody who reads standing. */
const tipped = (b: ModelBox, y: number, z: number, angle: number): ModelBox => { const c = Math.cos(angle), s = Math.sin(angle); return { ...b, frame: moved(([X, Y, Z]) => [X, y + (Y - y) * c - (Z - z) * s, z + (Y - y) * s + (Z - z) * c]) }; };
/** Turns a box about an axis along z. */
const turned = (b: ModelBox, x: number, y: number, angle: number): ModelBox => { const c = Math.cos(angle), s = Math.sin(angle); return { ...b, frame: moved(([X, Y, Z]) => [x + (X - x) * c - (Y - y) * s, y + (X - x) * s + (Y - y) * c, Z]) }; };

/** A desk to read at, with an open book on it. */
export const LECTERN: ModelBox[] = [
  box([0, 0, 0], [16, 2, 16], 'oak_planks'), box([1, 2, 1], [15, 3, 15], 'pine_planks'),
  box([4, 3, 4], [12, 11.4, 11], 'oak_planks'), box([4.6, 4.2, 10.8], [11.4, 10, 11.4], 'pine_planks'), box([3.4, 3, 3.4], [5, 11.8, 5], 'pine_planks'), box([11, 3, 3.4], [12.6, 11.8, 5], 'pine_planks'),
  ...[box([1, 12.6, 1.6], [15, 14, 14.4], 'oak_planks'), box([1, 14, 13.4], [15, 15.2, 14.6], 'pine_planks'), box([2.6, 14, 3.4], [13.4, 14.5, 12.8], 'leather', { tint: 12 }), box([3, 14.5, 3.8], [7.8, 15.1, 12.4], 'plaster'), box([8.2, 14.5, 3.8], [13, 15.1, 12.4], 'plaster'),
    ...[5, 6.4, 7.8, 9.2, 10.6].flatMap((z) => [box([3.6, 15.1, z], [7.2, 15.14, z + 0.4], 'basalt'), box([8.8, 15.1, z], [12.4 - (z > 10 ? 1.6 : 0), 15.14, z + 0.4], 'basalt')])].map((b) => tipped(b, 13, 8, 0.36)),
];

/** A frame with threads in it, and the cloth that grows out of them. */
export const LOOM: ModelBox[] = [
  ...[0.6, 12.8].flatMap((x) => [box([x, 0, 1], [x + 2.6, 16, 3.6], 'oak_planks'), box([x, 0, 12.4], [x + 2.6, 13, 15], 'oak_planks'), box([x + 0.3, 1.6, 3.6], [x + 2.3, 3.6, 12.4], 'pine_planks'), box([x + 0.3, 10.6, 3.6], [x + 2.3, 12.6, 12.4], 'pine_planks')]),
  box([0, 14, 0.4], [16, 16, 4.2], 'pine_planks'), box([2.4, 10.4, 12.2], [13.6, 13.4, 15.2], 'wool', { tint: 11 }), box([1.8, 9.6, 12.8], [14.2, 11, 14.6], 'pine_bark'), box([3.2, 1.8, 6.2], [12.8, 3.4, 9.8], 'pine_planks'),
  // the threads come down from the beam at the back, and are cloth where they have met the shuttle
  ...Array.from({ length: 9 }, (_, i) => { const b = box([3.3 + i * 1.12, 12.7, 3.6], [3.7 + i * 1.12, 13, 9], 'wool', { tint: 10 }); return tipped(b, 12.8, 9, -0.12); }),
  box([3, 12.6, 8.6], [13, 13, 12.6], 'wool', { tint: 12 }), box([3, 13, 9.4], [13, 13.05, 10], 'wool', { tint: 10 }), box([3, 13, 11], [13, 13.05, 11.6], 'wool', { tint: 11 }), box([2.6, 12.4, 7.8], [13.4, 14.2, 8.6], 'oak_planks'), box([5.4, 13, 7], [9, 13.7, 7.8], 'pine_bark'),
];

/** A saw as high as half a block runs in a bed of stone. */
export const STONECUTTER: ModelBox[] = [
  box([0, 0, 0], [16, 8, 16], 'ashlar'), box([0.4, 8, 0.4], [15.6, 9, 15.6], 'slate'), box([1.2, 1.4, 15.8], [14.8, 6.6, 16.1], 'pine_planks'), box([2.4, 9, 6.9], [13.6, 9.2, 9.1], 'metal', { tint: STEEL }),
  ...Array.from({ length: 8 }, (_, i) => turned(box([4.2, 7.4, 7.78 + (i % 2) * 0.03], [11.8, 10.6, 8.22 - (i % 2) * 0.03], 'metal'), 8, 9, (i * Math.PI) / 8)), box([7.2, 8.4, 7.4], [8.8, 10, 8.6], 'metal', { tint: STEEL }),
  box([1, 9, 1.2], [6, 11.4, 5.4], 'stone'), box([10.6, 9, 11], [14.6, 10, 14.8], 'stone'),
];

/** Arrows half finished, feathers and a knife. */
export const FLETCHING: ModelBox[] = [
  box([0, 13, 0], [16, 16, 16], 'birch_planks'), box([1, 2, 1], [15, 13, 15], 'birch_planks'), box([0, 0, 0], [16, 2, 16], 'pine_planks'), ...[0, 13.4].flatMap((x) => [0, 13.4].map((z) => box([x, 2, z], [x + 2.6, 13, z + 2.6], 'pine_planks'))),
  // a rack with arrows on the front, and what lies on top
  ...[4, 6.4, 8.8, 11.2].flatMap((x) => [box([x, 4, 15.1], [x + 0.6, 11, 15.6], 'pine_bark'), box([x - 0.5, 9.6, 15], [x + 1.1, 11.6, 15.5], 'wool', { tint: 10 }), box([x - 0.3, 3.4, 15], [x + 0.9, 4.4, 15.7], 'metal')]), box([3, 6.6, 15], [13, 7.6, 15.9], 'pine_planks'),
  box([2, 16, 3], [11, 16.6, 3.6], 'pine_bark'), box([10.4, 16, 2.7], [12, 16.7, 3.9], 'metal'), box([1.2, 16, 2.5], [3.2, 16.3, 4.1], 'wool', { tint: 10 }), box([4, 16, 6], [12.6, 16.6, 6.6], 'pine_bark'), box([3, 16, 5.5], [5, 16.3, 7.1], 'wool', { tint: 12 }),
  box([9, 16, 10], [13, 17.2, 13], 'thatch'), box([2.6, 16, 11], [6.4, 16.3, 12], 'metal'), box([6.4, 16, 10.8], [8.6, 16.8, 12.2], 'pine_bark'),
];

/** The posts and the beam from which a bell hangs. The bell itself swings, so somebody else draws it, see entity/bells.ts. */
export const BELFRY: ModelBox[] = [
  ...[0, 13].flatMap((x) => [box([x, 0, 5.4], [x + 3, 15.4, 10.6], 'ashlar'), box([x, 0, 4.4], [x + 3, 2.4, 11.6], 'ashlar')]), box([0, 13.4, 6.6], [16, 15.6, 9.4], 'pine_planks'),
];
/** A bell that hangs from the origin, and its clapper, in sixteenths. The sound bow at the bottom is the widest part of it. */
const turnedPart = (r: number, y0: number, y1: number, top: number, tint = GOLD, o: Partial<ModelBox> = {}): ModelBox => box([-r, y0, -r], [r, y1, r], 'metal', { tint, round: 16, taper: [top, top], ...o });
export const BELL: ModelBox[] = [
  box([-0.8, -1.8, -1.5], [0.8, 0.5, 1.5], 'metal', { tint: STEEL }), turnedPart(1.5, -2.1, -1.5, 0.8), turnedPart(2.7, -3.3, -2.1, 0.55), turnedPart(3.25, -7.6, -3.3, 0.83), turnedPart(3.45, -4.5, -4.1, 0.96), turnedPart(3.75, -7.9, -7.5, 0.97), turnedPart(4.5, -10, -7.9, 0.76), turnedPart(3.8, -10.06, -9.9, 1, STEEL),
];
export const CLAPPER: ModelBox[] = [box([-0.35, -9.8, -0.35], [0.35, -4, 0.35], 'metal', { tint: STEEL }), turnedPart(1.05, -11.6, -9.8, 0.8, STEEL)];
/** From where in the block it hangs, and the whole of it as something one can hold. */
export const HANGS: V3 = [8, 13.4, 8];
export const HUNG: ModelBox[] = [...BELFRY, ...[...BELL, ...CLAPPER].map((b) => ({ ...b, from: b.from.map((v, i) => v + HANGS[i]!) as V3, to: b.to.map((v, i) => v + HANGS[i]!) as V3 }))];
