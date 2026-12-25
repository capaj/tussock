// The view from where everybody starts in a world, as a small picture made of blocks. This says how it is written down; hills.ts paints it, and site/window.ts puts it into the light of a time of day.

/** Blocks from side to side and from bottom to top. */
export const WIDE = 224, HIGH = 64;
/** How many of them one sees under one radian, and how many lie below the horizon. */
export const FINE = 120, LEVEL = 16;

/** What a block of it shows. 0 = the sky. */
export const Thing = { Sky: 0, Water: 1, Sand: 2, Grass: 3, Wood: 4, Marsh: 5, Needles: 6, Snow: 7, Rock: 8, Clay: 9, Earth: 10, Oak: 11, Birch: 12, Pine: 13, Blossom: 14, Maple: 15, Trunk: 16, Bark: 17, Wall: 18, Roof: 19, Pane: 20 } as const;
export type ThingId = (typeof Thing)[keyof typeof Thing];

/** How far away it is, in doublings of a dozen metres. */
export const depthOf = (away: number) => Math.max(0, Math.min(7, Math.round(Math.log2(away / 12))));
export const cell = (thing: ThingId, depth: number) => (thing << 3) | depth;

/** Letters for the blocks, from the lower left on, and how often each one repeats. */
export function written(cells: Uint8Array): string {
  let out = '';
  for (let i = 0, j = 0; i < cells.length; i = j) { while (j < cells.length && cells[j] === cells[i]) j++; out += String.fromCharCode(0x100 + cells[i]!) + (j - i > 1 ? j - i : ''); }
  return out;
}
/** Null if that is not a picture of ours. */
export function read(text: string): Uint8Array | null {
  const cells = new Uint8Array(WIDE * HIGH);
  let at = 0;
  for (const [, c, n] of text.matchAll(/(\D)(\d*)/g)) { const to = at + (n ? Number(n) : 1); if (to > cells.length) return null; cells.fill(c!.charCodeAt(0) - 0x100, at, to); at = to; }
  return at === cells.length ? cells : null;
}
