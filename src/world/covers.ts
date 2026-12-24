import { mat } from '../data/materials.ts';
import { DYED, DYES, FINISH, FINISHES, GLAZE, LIME, NERO, ROSY, VERDE } from '../data/palette.ts';
import { Kit } from './joinery.ts';
import { aimBoxes, type ModelBox } from './shapes.ts';

/*
 * What one puts on the side of a block without building anything anew: paper, paint, tiles, panels, parquet. It lies on one side only, so a house can
 * have flowers on the inside and still show its planks to the world. The seventh place in a cell is for a rug on which somebody has put furniture.
 */

/** Number of the place for a rug under furniture; the six before it are the sides +x -x +y -y +z -z. */
export const UNDER = 6;
/** Not a covering at all: the furniture in this cell moves and is drawn by somebody else for the moment. Nobody saves that or tells others about it. */
export const ASIDE = 7;

export type CoverKind = 'wallpaper' | 'paint' | 'tiles' | 'panelling' | 'parquet' | 'marble';
export interface Cover {
  key: string;
  name: string;
  kind: CoverKind;
  /** Which way of making it, which wood and which colour, as with furniture. */
  style: number;
  finish: number;
  colour: number;
  /** Picture, colour in the palette, and the pattern of it, as the mesher wants them. */
  tex: number;
  tint: number;
  glow: number;
  sound: 'cloth' | 'wood' | 'stone';
}
/** What there is, how it is made and what eight of them take. `wool` and `planks` stand for those of the colour and of the wood. */
export const COVERINGS: Readonly<Record<CoverKind, { name: string; styles?: readonly (readonly [key: string, name: string])[]; finish?: true; colour?: true; sound: Cover['sound']; cost: readonly (readonly [item: string, n: number])[]; hint: string; also: string }>> = {
  wallpaper: { name: 'Wallpaper', styles: [['damask', 'Damask'], ['leafy', 'Leafy'], ['fans', 'Fan'], ['striped', 'Striped']], colour: true, sound: 'cloth', cost: [['paper', 3], ['wool', 1]], hint: 'Use it on a wall. Sneak to do the whole wall at once. Shears take it off again', also: 'wall paper pattern decorate' },
  paint: { name: 'Wall Paint', colour: true, sound: 'cloth', cost: [['clay_lump', 1], ['wool', 1]], hint: 'Use it on a wall or a ceiling. Sneak to do the whole of it at once. Shears take it off again', also: 'wall colour color dye' },
  tiles: { name: 'Tiles', styles: [['plain', 'Plain'], ['checkered', 'Checkered']], colour: true, sound: 'stone', cost: [['clay_lump', 4]], hint: 'For walls and floors. Sneak to lay the whole floor at once. Shears take them off again', also: 'bathroom kitchen floor wall ceramic chess' },
  panelling: { name: 'Panelling', finish: true, sound: 'wood', cost: [['planks', 3]], hint: 'Dresses walls and ceilings in wood. Sneak to do the whole wall at once. Shears take it off again', also: 'wainscot wood wall panel coffer ceiling' },
  parquet: { name: 'Parquet', finish: true, sound: 'wood', cost: [['planks', 2]], hint: 'Use it on the floor. Sneak to lay the whole floor at once. Shears take it off again', also: 'floor wood herringbone' },
  marble: { name: 'Marble Slabs', styles: [['white', 'White'], ['black', 'Black'], ['green', 'Green'], ['rosy', 'Rosy']], sound: 'stone', cost: [['stone', 2], ['sand', 1]], hint: 'For floors and walls. Sneak to lay the whole floor at once. Shears take them off again', also: 'floor wall stone palace' },
};
/** So many at once. */
export const COVERS_MADE = 8;

/** Everything by its number. Worlds know it by that: new ones go to the end. */
export const COVERS: (Cover | null)[] = [null];
const NUMBER = new Map<string, number>();
function add(kind: CoverKind, tex: string, tint: (i: number) => number, o: { style?: number; glow?: number } = {}) {
  const c = COVERINGS[kind], many = c.colour ? DYES : c.finish ? FINISHES : null, style = o.style ?? 0, way = c.styles?.[style];
  for (let i = 0; i < (many?.length ?? 1); i++) {
    const words = [many?.[i]![1], way?.[1]].filter((w) => w), key = [kind, way?.[0], many?.[i]![0]].filter((w) => w).join('_');
    NUMBER.set(key, COVERS.length);
    COVERS.push({ key, name: `${c.name}, ${words.join(' ').toLowerCase()}`, kind, style, finish: c.finish ? i : 0, colour: c.colour ? i : 0, tex: mat(tex), tint: tint(i), glow: o.glow ?? 0, sound: c.sound });
  }
}
for (let style = 0; style < 4; style++) add('wallpaper', 'wallpaper', (i) => DYED + i, { style, glow: 8 + style });
add('paint', 'plaster', (i) => (i ? DYED + i : LIME));
add('tiles', 'tiles', (i) => GLAZE + i, { style: 0 });
add('tiles', 'tiles', (i) => GLAZE + i, { style: 1, glow: 10 });
add('panelling', 'fine_wood', (i) => FINISH + i);
add('parquet', 'parquet', (i) => FINISH + i);
[0, NERO, VERDE, ROSY].forEach((tint, style) => add('marble', 'marble', () => tint, { style }));

/** Number of the covering an item is, or 0. */
export const coverOf = (key: string) => NUMBER.get(key) ?? 0;
/** Name of the item one gets back. */
export const coverKey = (n: number) => COVERS[n]?.key ?? null;

// ------------------------------------------------------------------ what stands out from the wall

const made = new Map<number, ModelBox[]>();
const from = (code: number, make: () => ModelBox[]) => { let m = made.get(code); if (!m) made.set(code, (m = make())); return m; };
/** A panel on this side of a block, in the block's own sixteenths: a frame around a field that stands back, with a raised middle. */
export const panels = (tint: number, d: number): ModelBox[] => from(d * 256 + tint, () => {
  const k = new Kit(tint); k.panel(0, 0, 16, 16, 16.75, 2.1); return aimBoxes(k.done(), d);
});
const WHITE = FINISH + 5;
/** Where a papered or painted wall meets the floor and the ceiling: a skirting board (1) and a cornice (2). `l`, `r`: the wall ends there, and the board goes around the corner. */
export const trims = (which: number, d: number, l: boolean, r: boolean): ModelBox[] => from(4096 + d * 16 + which * 4 + (l ? 1 : 0) + (r ? 2 : 0), () => {
  const k = new Kit(WHITE), e = (out: number): [number, number] => [l ? -out : 0, r ? 16 + out : 16], bar = (y0: number, y1: number, out: number, soft = 0) => { const [a, b] = e(out); k.board(a, y0, 15.9, b, y1, 16 + out, { soft, grain: 0, hide: 32 }); };
  if (which === 1) { bar(0, 2.1, 0.55); bar(2.1, 2.6, 0.32, 2); } else { bar(15.1, 16, 1.1, 1); bar(14.3, 15.1, 0.7, 2); bar(13.9, 14.3, 0.35); }
  return aimBoxes(k.done(), d);
});
