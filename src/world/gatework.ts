import { GOLD, STEEL, CHORUS, BLOOM, GLAZE, IRIS, JADE, SHELL, VIOLET, WARDED } from '../data/palette.ts';
import { box, rotateBoxes, type Link, type ModelBox, type V3 } from './shapes.ts';

/** What the ways into other worlds are made of, and what stands about there. Numbers of `glow` from here on are pictures that move, see render/terrain.ts. */
export const STARS = 32, TEARS = 33, BEACON = 34;

/** A sheet of light in the middle of its cell. State bit 0: which way the frame runs, 0 along x, 1 along z. */
export const veil = (s: number): ModelBox[] => [{ ...(s & 1 ? box([6, 0, 0], [10, 16, 16], 'ice') : box([0, 0, 6], [16, 16, 10], 'ice')), glass: true, veil: true }];

/** The night behind an end portal lies a little below the rim, and fills all of a gateway. */
export const NIGHT: ModelBox[] = [box([0, 0, 0], [16, 12, 16], 'obsidian', { glow: STARS })];
export const VOID: ModelBox[] = [box([0, 0, 0], [16, 16, 16], 'obsidian', { glow: STARS })];

/** Where the eye sits in a frame, in sixteenths. */
const SOCKET = { a: 4, b: 12, top: 13 } as const;
/** Frame state: bits 0-1 the side it faces, bit 2 an eye in it. */
export function endFrame(s: number): ModelBox[] {
  const { a, b, top } = SOCKET, j = { tint: JADE }, d = { tint: SHELL }, lid = 13.05;
  const out: ModelBox[] = [
    box([0, 0, 0], [16, top - 1, 16], 'end_stone'),
    // a lid of green stone with a dark socket in its middle, and claws at the corners that reach down
    box([0, top - 1, 0], [16, top, a], 'end_stone', j), box([0, top - 1, b], [16, top, 16], 'end_stone', j), box([0, top - 1, a], [a, top, b], 'end_stone', j), box([b, top - 1, a], [16, top, b], 'end_stone', j),
    box([a, top - 1, a], [b, top - 0.7, b], 'obsidian', d),
    ...[0, 12.6].flatMap((x) => [0, 12.6].map((z) => ({ ...box([x, top - 3.4, z], [x + 3.4, top + 0.05, z + 3.4], 'end_stone', j), from: [x - 0.08, top - 3.4, z - 0.08] as V3, to: [x + 3.48, lid, z + 3.48] as V3 }))),
    // the side that looks at the portal has a step cut into it
    box([5, 3, 15.9], [11, 8, 16.06], 'end_stone', j), box([6.6, 4.4, 15.95], [9.4, 6.6, 16.12], 'obsidian', d),
  ];
  if (s & 4) {
    const eye = { tint: IRIS };
    out.push(box([a + 0.2, top - 0.8, a + 0.2], [b - 0.2, top + 2.2, b - 0.2], 'crystal', eye), box([a + 1.2, top + 2.2, a + 1.2], [b - 1.2, top + 2.9, b - 1.2], 'crystal', eye), box([7, top + 2.8, a + 1.6], [9, top + 3.04, b - 1.6], 'obsidian', d));
  }
  return rotateBoxes(out, s & 3);
}

/** Width of the egg on its way up: from, to, how far from its middle. */
const EGG = [[0, 1, 5], [1, 3, 6.4], [3, 8, 7], [8, 11, 6], [11, 13, 5], [13, 14, 4], [14, 15, 2.8], [15, 16, 1.6]] as const;
export const EGG_BOXES: ModelBox[] = EGG.flatMap(([y0, y1, r]) => [box([8 - r, y0, 8 - r * 0.72], [8 + r, y1, 8 + r * 0.72], 'obsidian', { tint: SHELL }), box([8 - r * 0.72, y0, 8 - r], [8 + r * 0.72, y1, 8 + r], 'obsidian', { tint: SHELL })]);

/** Chorus state: 0 a stem, 1 its flower. It holds on to what is next to it. */
export const CHORUS_ARMS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
export function chorus(s: number, holds: (v: number, down: boolean) => boolean, link: Link): ModelBox[] {
  const p = { tint: CHORUS }, q = { tint: BLOOM };
  if (s & 1) return [box([2, 2, 2], [14, 14, 14], 'wart', q), ...[[0, 4, 4, 2, 12, 12], [14, 4, 4, 16, 12, 12], [4, 14, 4, 12, 16, 12], [4, 0, 4, 12, 2, 12], [4, 4, 0, 12, 12, 2], [4, 4, 14, 12, 12, 16]].map((b) => box(b.slice(0, 3) as V3, b.slice(3) as V3, 'wart', p))];
  const [e, w, u, d, f, b] = CHORUS_ARMS.map(([x, y, z]) => holds(link(x, y, z), y < 0)), out = [box([4, 4, 4], [12, 12, 12], 'wart', p)];
  const arm = (on: boolean | undefined, from: V3, to: V3, k0: V3, k1: V3) => out.push(on ? box(from, to, 'wart', p) : box(k0, k1, 'wart', p));
  arm(e, [12, 4, 4], [16, 12, 12], [12, 5.5, 5.5], [13, 10.5, 10.5]); arm(w, [0, 4, 4], [4, 12, 12], [3, 5.5, 5.5], [4, 10.5, 10.5]);
  arm(u, [4, 12, 4], [12, 16, 12], [5.5, 12, 5.5], [10.5, 13, 10.5]); arm(d, [4, 0, 4], [12, 4, 12], [5.5, 3, 5.5], [10.5, 4, 10.5]);
  arm(f, [4, 4, 12], [12, 12, 16], [5.5, 5.5, 12], [10.5, 10.5, 13]); arm(b, [4, 4, 0], [12, 12, 4], [5.5, 5.5, 3], [10.5, 10.5, 4]);
  return out;
}

/** Slate in a cage of dark iron, that nobody has ever been able to break. */
export const REINFORCED: ModelBox[] = (() => {
  const m = { tint: WARDED }, lit = { glow: 4 }, out: ModelBox[] = [box([0.6, 0.6, 0.6], [15.4, 15.4, 15.4], 'slate')];
  for (const x of [0, 13.4]) for (const y of [0, 13.4]) out.push(box([x, y, 0], [x + 2.6, y + 2.6, 16], 'metal', m), box([x, 2.6, y], [x + 2.6, 13.4, y + 2.6], 'metal', m), box([2.6, x, y], [13.4, x + 2.6, y + 2.6], 'metal', m));
  // a cold light in the middle of each side
  for (const [a, b] of [[[0.35, 6.6, 6.6], [15.65, 9.4, 9.4]], [[6.6, 0.35, 6.6], [9.4, 15.65, 9.4]], [[6.6, 6.6, 0.35], [9.4, 9.4, 15.65]]] as [V3, V3][]) out.push(box(a, b, 'crystal', lit));
  for (const [a, b] of [[[0.2, 5.4, 7.2], [15.8, 6.6, 8.8]], [[0.2, 9.4, 7.2], [15.8, 10.6, 8.8]], [[7.2, 5.4, 0.2], [8.8, 6.6, 15.8]], [[7.2, 9.4, 0.2], [8.8, 10.6, 15.8]]] as [V3, V3][]) out.push(box(a, b, 'metal', m));
  return out;
})();

/** The foot of an end crystal. What floats above it moves, so somebody else draws it. */
export const CRYSTAL_FOOT: ModelBox[] = [box([2, 0, 2], [14, 2.6, 14], 'basalt'), box([3.4, 2.6, 3.4], [12.6, 3.6, 12.6], 'obsidian', { tint: SHELL }), box([5.6, 3.6, 5.6], [10.4, 3.9, 10.4], 'crystal', { glow: 4 })];

/** A white rod on a small foot, that points to +z. It lights the cities of the End. */
export const END_ROD: ModelBox[] = [box([5.4, 5.4, 0], [10.6, 10.6, 1], 'end_stone', { tint: SHELL }), box([6, 6, 1], [10, 10, 1.7], 'plaster', { tint: VIOLET }), box([7, 7, 1.7], [9, 9, 15.4], 'ice', { glow: 3 }), box([7.4, 7.4, 15.4], [8.6, 8.6, 16], 'ice', { glow: 3 })];

/** A shell that opens at the top. dye: 0 as it grew, more for the dyes. */
export function shulkerBox(dye: number): ModelBox[] {
  const t = { tint: dye ? GLAZE + dye - 1 : VIOLET }, dark = { tint: SHELL }, p = (a: V3, b: V3) => box(a, b, 'plaster', t), out = [
    p([0.6, 0, 0.6], [15.4, 5.2, 15.4]), box([1, 5.2, 1], [15, 6.4, 15], 'obsidian', dark), p([0.4, 6.4, 0.4], [15.6, 14.6, 15.6]), p([2, 14.6, 2], [14, 15.6, 14]), box([5, 15.5, 5], [11, 15.8, 11], 'obsidian', dark), p([5.8, 15.6, 5.8], [10.2, 16, 10.2]),
  ];
  // the two halves take hold of each other at the corners and in the middle of each side
  for (const x of [0, 12.4]) for (const z of [0, 12.4]) out.push(p([x, 0, z], [x + 3.6, 4, z + 3.6]), p([x, 4.4, z], [x + 3.6, 15, z + 3.6]));
  for (const [a, b] of [[[6, 3.4, 0.1], [10, 9, 15.9]], [[0.1, 3.4, 6], [15.9, 9, 10]]] as [V3, V3][]) out.push(p(a, b));
  return out;
}

/** What is left of a dragon: bits 0-1 the side it looks to, bit 2 on a wall rather than on the ground. */
export function dragonHead(s: number): ModelBox[] {
  const h = s & 4 ? 3 : 0, d = { tint: SHELL }, b = (a: V3, c: V3, o: Partial<ModelBox> = d, tex = 'obsidian') => box([a[0], a[1] + h, a[2]], [c[0], c[1] + h, c[2]], tex, o), horn = (x: number) => [b([x, 9.6, 1], [x + 2, 11.4, 4.4]), b([x + 0.2, 10.6, -1.6], [x + 1.8, 12.2, 2]), b([x + 0.4, 11.6, -3.6], [x + 1.6, 12.8, -1])];
  const eye = (x: number) => [b([x, 6.6, 7.4], [x + 0.4, 8.6, 10.4], { glow: 31 }, 'thrum'), b([x - 0.3, 8.6, 6.6], [x + 0.7, 9.4, 11])];
  return rotateBoxes([
    b([2, 0.4, 0], [14, 9.8, 11]), b([3, 9.6, 1.4], [13, 10.6, 9.6]), ...eye(1.8), ...eye(13.8), ...horn(2.6), ...horn(11.4),
    // the snout with its nostrils, and the lower jaw a little open
    b([4, 3.4, 11], [12, 8, 20]), b([4.6, 8, 11], [11.4, 8.8, 18]), b([5, 7.8, 17.2], [6.6, 9.2, 19.4]), b([9.4, 7.8, 17.2], [11, 9.2, 19.4]), { ...b([4.4, 0.6, 9], [11.6, 2.2, 19.4]), warp: ([x, y, z]: V3): V3 => [x, y - Math.max(0, z - 9) * 0.09, z] },
    ...[4.3, 6.4, 8.6, 10.7].map((x) => b([x, 2.5, 18.6], [x + 0.9, 3.6, 19.5], {}, 'plaster')), ...[12.6, 15, 17].flatMap((z) => [4.15, 10.95].map((x) => b([x, 2.6, z], [x + 0.9, 3.6, z + 0.9], {}, 'plaster'))),
  ], s & 3);
}

/** Hinged black glass with a green seam and a glowing eye on the clasp. */
export const ENDER_CHEST = [
  box([1, 0, 1], [15, 9, 15], 'obsidian', { tint: SHELL }),
  box([1.3, 9, 1.3], [14.7, 9.55, 14.7], 'crystal', { tint: IRIS, glow: 3 }),
  box([1, 9.55, 1], [15, 14, 15], 'obsidian', { tint: SHELL }),
  ...[1.6, 12.6].flatMap((x) => [box([x, 0, 0.7], [x + 1.8, 8.9, 15.3], 'end_stone', { tint: JADE }), box([x, 9.6, 0.7], [x + 1.8, 14.28, 15.3], 'end_stone', { tint: JADE })]),
  box([6, 7, 15], [10, 11.6, 15.6], 'metal', { tint: GOLD }),
  box([6.5, 8, 15.6], [9.5, 10.6, 15.9], 'crystal', { tint: IRIS, glow: 5 }),
  box([7.5, 8, 15.9], [8.5, 10.6, 16], 'obsidian'),
];

/** A steel platen set on a heavy trestle, with the tongs and hammer hung on the front. */
export const SMITHY = [
  box([0, 13, 0], [16, 16, 16], 'metal', { tint: WARDED }),
  box([1, 2, 1], [15, 13, 15], 'pine_planks'), box([0, 0, 0], [16, 2, 16], 'metal', { tint: STEEL }),
  ...[0, 13].flatMap((x) => [0, 13].map((z) => box([x, 2, z], [x + 3, 13, z + 3], 'pine_bark'))),
  box([5, 4, 15], [6.3, 10, 15.7], 'oak_planks'), box([3.5, 9, 15], [7.8, 11, 16], 'metal'),
  ...[9, 11].map((x) => box([x, 4, 15], [x + 0.8, 11, 16], 'metal', { tint: STEEL })),
  box([9, 8, 15.4], [11.8, 9, 16], 'metal', { tint: GOLD }),
];

/** A compass rose set into concentric bands of dressed stone. */
export const LODESTONE = [
  box([0, 0, 0], [16, 3, 16], 'ashlar'), box([1, 3, 1], [15, 13, 15], 'marble'),
  box([0.6, 7, 0.6], [15.4, 9, 15.4], 'metal', { tint: WARDED }),
  box([0, 13, 0], [16, 15.8, 16], 'ashlar'),
  box([2, 15.8, 2], [14, 15.9, 14], 'metal', { tint: STEEL }),
  box([3, 15.9, 3], [13, 16, 13], 'marble'),
  box([7, 16, 1], [9, 16.15, 15], 'metal', { tint: WARDED }), box([1, 16, 7], [15, 16.16, 9], 'metal', { tint: WARDED }),
  box([6, 16.16, 6], [10, 16.3, 10], 'crystal', { tint: IRIS, glow: 2 }),
];

/** Alternating links run the length of the block. The state is 1 upright, 2 east-west or 3 north-south. */
export function chain(axis: number): ModelBox[] {
  const links: ModelBox[] = [];
  for (let i = 0; i < 4; i++) {
    function point(a: number, b: number, c: number): V3 {
      const x = 8 + (i & 1 ? c : a), y = i * 4 + b, z = 8 + (i & 1 ? a : c);
      return axis === 2 ? [y, x, z] : axis === 3 ? [x, z, y] : [x, y, z];
    }
    const bar = (x: number, y: number, X: number, Y: number) => links.push(box(point(x, y, -0.42), point(X, Y, 0.42), 'metal', { tint: WARDED }));
    for (const x of [-1.6, 0.76]) bar(x, -0.2, x + 0.84, 4.2);
    bar(-1.6, -1, 1.6, -0.2);
    bar(-1.6, 4.2, 1.6, 5);
  }
  return links;
}
