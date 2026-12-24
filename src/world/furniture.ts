import { DYES, FINISHES } from '../data/palette.ts';
import { Kit } from './joinery.ts';
import { DECOR } from './pieces/decor.ts';
import { KITCHEN, WORKTOPS } from './pieces/kitchen.ts';
import { LAMPS } from './pieces/lamps.ts';
import { cloth, piece, read, room, wood, write, type Look, type Piece, type Room } from './pieces/piece.ts';
import { SEATS } from './pieces/seats.ts';
import { STORAGE } from './pieces/storage.ts';
import { TABLES } from './pieces/tables.ts';
import { TEXTILES } from './pieces/textiles.ts';
import type { Link, ModelBox } from './shapes.ts';

export { GROUPS, read, write, type Group, type Look, type Piece } from './pieces/piece.ts';

/** Where all of this is made. */
const BENCH = piece('joiners_bench', "Joiner's Bench", 'tables', {
  bits: { facing: 0 }, put: 'floor', cost: [], also: 'furniture carpenter workbench crafting sofa chair table lamp shelf cabinet decorate house', hint: 'Use it to make furniture: seats, tables, cupboards, lamps and all that makes a house a home',
  build(k) {
    k.wood = 21; for (let i = 0; i < 3; i++) k.board(0, 11.8, 1 + i * 4.2, 16, 14, 1 + (i + 1) * 4.2, { soft: 2, grain: 0 }); k.board(0, 11, 13.6, 16, 14, 15.2, { soft: 2, grain: 0 });
    for (const x of [1.4, 12.4]) { for (const z of [2, 11.4]) k.board(x, 0, z, x + 2.2, 11.8, z + 2.2, { grain: 1 }); k.board(x + 0.4, 1.6, 4.2, x + 1.8, 3.2, 11.4, { grain: 2 }); } k.board(0.8, 3.2, 3, 15.2, 4, 13, { grain: 0 }); k.board(3.6, 8.6, 2.4, 12.4, 11, 3.4);
    // a vice at one end, and what lies about: a plane, a mallet, a saw, shavings
    k.board(15.9, 9.4, 3, 17.4, 14, 9.6, { soft: 2, grain: 2 }); k.rod([15, 11.4, 6.3], [19, 11.4, 6.3], 0.55, 'metal', 29, 8); k.rod([18.6, 11.4, 4.2], [18.6, 11.4, 8.4], 0.3, 'fine_wood', 24, 6);
    k.wood = 24; k.board(3, 14, 4, 9.4, 15.4, 6.2, { soft: 2, grain: 0 }); k.lathe(7.8, 5.1, [[15.4, 0.4], [16, 0.35], [16.6, 0.7], [17.2, 0.4]], undefined, undefined, 8); k.group([0.86, -0.5, 0, 4.2, 0.5, 0.86, 0, 15.2, 0, 0, 1, 5.1], () => k.board(-0.4, 0, -0.7, 0.4, 2.2, 0.7, { soft: 4 })); k.metal(5.4, 14.8, 4.5, 5.7, 16.2, 5.7, 30);
    k.wood = 20; k.group([0.9, 0, 0.44, 10.4, 0, 1, 0, 14, -0.44, 0, 0.9, 9.8], () => { k.board(-1.5, 0, -1, 1.5, 1.9, 1, { soft: 3 }); k.rod([1.4, 0.95, 0], [5.4, 0.7, 0], 0.4, 'fine_wood', 20, 7); });
    k.group([0.98, 0, -0.2, 2.6, 0, 1, 0, 14, 0.2, 0, 0.98, 11.2], () => { k.metal(0, 0, 0, 6.6, 0.15, 1.7, 30); k.board(-2, 0, -0.2, 0.2, 0.6, 1.9, { soft: 7 }); }); for (const [x, z, a] of [[10.5, 5.2, 0.4], [11.8, 4, 1.8], [12.9, 6.2, 2.9], [4.6, 8.2, 1]] as const) k.ring(x, 14.35, z, 0.5 + a * 0.08, 0.16, 21, 7, 'fine_wood');
    k.wood = 22; k.board(3, 4, 5, 13, 5.2, 9, { grain: 0 }); k.board(2.4, 5.2, 5.4, 12.4, 6.2, 8, { grain: 0 }); k.part(3.8, 11, 3.5, 4.1, 5.6, 5, 'metal', 29);
  },
  solid: () => [room(0, 0, 1, 16, 14, 15.2)],
});

/** Every piece there is. */
export const PIECES: readonly Piece[] = [BENCH, ...SEATS, ...TABLES, ...STORAGE, ...KITCHEN, ...LAMPS, ...TEXTILES, ...DECOR];
/** The order in which they get their numbers. Worlds know them by those: new ones go to the end, and none may ever change its place. */
export const ORDER = [
  'joiners_bench', 'chair', 'spindle_chair', 'armchair', 'sofa', 'stool', 'bar_stool', 'bench', 'rocking_chair', 'pouf', 'table', 'round_table', 'coffee_table', 'desk', 'nightstand',
  'cabinet', 'drawers', 'wardrobe', 'bookcase', 'wall_shelf', 'showcase', 'wall_cupboard', 'counter', 'sink', 'stove', 'icebox', 'tub', 'washbasin', 'toilet', 'towel_rail',
  'table_lamp', 'floor_lamp', 'wall_lamp', 'pendant', 'chandelier', 'candles', 'paper_lantern', 'fairy_lights', 'bed_foot', 'bed_head', 'curtain', 'rug', 'pet_basket',
  'picture', 'display_frame', 'vase', 'houseplant', 'wall_clock', 'grandfather_clock', 'fireplace', 'aquarium', 'gramophone', 'piano', 'screen', 'tea_set', 'book_stack', 'fruit_bowl', 'plate', 'globe', 'column',
] as const;
export type PieceKey = (typeof ORDER)[number];

const byKey = new Map(PIECES.map((p) => [p.key, p]));
export const pieceOf = (key: PieceKey): Piece => byKey.get(key)!;
/** The piece a block is, by its number. */
export const PIECE: (Piece | undefined)[] = Array(256).fill(undefined);
export const ID: Record<string, number> = {};
/** Tells a piece under which number it goes. */
export function enlist(p: Piece, id: number) { PIECE[id] = p; ID[p.key] = id; if (p.key === 'counter' || p.key === 'sink' || p.key === 'stove') WORKTOPS.add(id); }

/** Name of the item a state is, or was made from: the piece with its finish, its style and its colour, or which one of its kind it is. */
export function itemOf(p: Piece, v: Partial<Look>): string {
  const { bits: b } = p; return p.key + (b.finish === undefined ? '' : `_${FINISHES[v.finish ?? 0]![0]}`) + (b.style === undefined ? '' : `_${p.styles![Math.min(p.styles!.length - 1, v.style ?? 0)]![0]}`) + (b.colour === undefined ? '' : `_${DYES[v.colour ?? 0]![0]}`) + (p.kinds ? `_${Math.min(p.kinds.length - 1, v.more ?? 0)}` : '');
}
/** Every way in which one can have a piece. */
export function* variants(p: Piece): Generator<{ key: string; name: string; look: Partial<Look> }> {
  const { bits: b } = p;
  if (p.kinds) { for (const [more, name] of p.kinds.entries()) yield { key: itemOf(p, { more }), name: `${p.name}, “${name}”`, look: { more } }; return; }
  for (let finish = 0; finish < (b.finish === undefined ? 1 : FINISHES.length); finish++) for (let style = 0; style < (b.style === undefined ? 1 : p.styles!.length); style++) for (let colour = 0; colour < (b.colour === undefined ? 1 : DYES.length); colour++) {
    const look = { finish, style, colour }, words = [b.colour === undefined ? '' : DYES[colour]![1], b.style === undefined ? '' : p.styles![style]![1], b.finish === undefined ? '' : FINISHES[finish]![1]].filter((w) => w);
    yield { key: itemOf(p, look), name: `${p.name}${words.length ? `, ${words.join(' ').toLowerCase()}` : ''}`, look };
  }
}
/** The state a new one has. */
export const fresh = (p: Piece, look: Partial<Look>): number => write(p, look, p.fresh ?? 0);

/** Quarter turns from the way it is drawn to the way it stands there. */
const quarters = (p: Piece, v: Look) => (v.facing + (p.turned ? 2 : 0)) & 3;
const made = new Map<number, ModelBox[]>();
/** Parts of a piece as it stands there, next to whatever it stands next to. `salt` tells pieces of a kind apart. */
export function build(id: number, s: number, link: Link, salt = 0): ModelBox[] {
  const p = PIECE[id]!, v = read(p, s), j = p.joint ? p.joint(v, link, id) : 0, some = p.build.length > 3 ? salt & 7 : 0, at = ((id << 8 | s) * 256 + j) * 8 + some;
  let m = made.get(at);
  if (!m) { const k = new Kit(p.bits.finish === undefined ? undefined : wood(v), p.bits.colour === undefined ? undefined : cloth(v)); p.build(k, v, j, some); if (made.size > 6000) made.clear(); made.set(at, (m = k.done(quarters(p, v), p.open?.(j) ?? 0))); }
  return m;
}
const shaped = new Map<number, readonly Room[]>();
/** What one bumps into, or what one can point at, in sixteenths and turned to where it stands. */
export function shape(id: number, s: number, link: Link, pick: boolean): readonly Room[] {
  const p = PIECE[id]!, v = read(p, s), j = p.joint ? p.joint(v, link, id) : 0, at = ((id << 8 | s) * 256 + j) * 2 + (pick ? 1 : 0);
  let r = shaped.get(at);
  if (!r) shaped.set(at, (r = ((pick && p.pick) || p.solid)(v, j).map((b) => { let [x0, y0, z0, x1, y1, z1] = b; for (let i = 0; i < quarters(p, v); i++) [x0, z0, x1, z1] = [z0, 16 - x1, z1, 16 - x0]; return room(x0, y0, z0, x1, y1, z1); })));
  return r;
}
