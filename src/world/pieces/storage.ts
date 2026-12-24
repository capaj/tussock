import { CHROME, DYED, GOLD, HIDE, NERO, SILVER, VERDE } from '../../data/palette.ts';
import type { Kit } from '../joinery.ts';
import type { Link } from '../shapes.ts';
import { beside, dice, mates, openly, piece, room, type Look, type Piece } from './piece.ts';

/** Slabs of stone somebody can have on top. */
export const TOPS = [['wood', 'Wooden'], ['marble', 'Marble'], ['black', 'Black Marble'], ['green', 'Green Marble']] as const;
export function slab(k: Kit, style: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { if (style) k.part(x0, y0, z0, x1, y1, z1, 'marble', [0, 0, NERO, VERDE][style]!, { cut: 255 }); else k.board(x0, y0, z0, x1, y1, z1, { soft: 1, grain: 0, tint: k.top }); }

/** The same piece above, below, and to both sides: 1 right, 2 left, 4 up, 8 down. */
export const stacked = (v: Look, link: Link, id: number, mask = 31): number => {
  const is = (n: number) => (n & 255) === id && ((n >> 8) & mask) === ((v.facing | (v.finish << 2)) & mask);
  return (is(beside(link, v.facing, 1, 0, 0)) ? 1 : 0) | (is(beside(link, v.facing, -1, 0, 0)) ? 2 : 0) | (is(link(0, 1, 0)) ? 4 : 0) | (is(link(0, -1, 0)) ? 8 : 0);
};
/** Open sides for such a number. */
export const stackOpen = (j: number) => (j & 3) | (j & 12);

/** Bindings: the dye of the leather or the cloth, and how often it turns up. */
const BINDINGS = [2, 2, 6, 6, 4, 5, 7, 1, 2, 4, 6, 0];
/** Books on a shelf from x0 to x1, standing, leaning or lying about; `full` of the run is taken. */
function books(k: Kit, x0: number, x1: number, y: number, h: number, z: number, deep: number, full: number, rnd: () => number) {
  let x = x0; const end = x0 + (x1 - x0) * full, spine = (a: number, b: number, c: number, d: number, tint: number, lying = false) => {
    const t = rnd(), out = z + deep * (0.78 + 0.22 * rnd()), o = { soft: 1, hide: 0b101000, grain: 1 as const };
    k.part(a, c, z, b, d, out, t > 0.45 ? 'leather' : 'weave', (t > 0.45 ? HIDE : DYED) + tint, o);
    if (!lying && d - c > 2.4 && b - a > 0.75 && rnd() > 0.35) { const g = c + (d - c) * 0.72; k.metal(a + 0.02, g, out - 0.1, b - 0.02, g + 0.16, out + 0.07, GOLD, { hide: 0b101011 }); if (rnd() > 0.5) k.metal(a + 0.02, c + (d - c) * 0.24, out - 0.1, b - 0.02, c + (d - c) * 0.24 + 0.16, out + 0.07, GOLD, { hide: 0b101011 }); }
  };
  while (x < end - 0.6) {
    const kind = rnd(), left = end - x;
    if (kind < 0.13 && left > 3.6) { // a pile
      const w = 3.2 + rnd() * 0.5; let up = y; for (let i = 0, n = 2 + Math.floor(rnd() * 3); i < n && up + 1 < y + h; i++) { const t = 0.55 + rnd() * 0.4, in0 = rnd() * 0.4; spine(x + in0, x + w - rnd() * 0.4, up, up + t, BINDINGS[Math.floor(rnd() * BINDINGS.length)]!, true); up += t; } x += w + 0.25; continue;
    }
    const w = 0.62 + rnd() * 0.85, tall = Math.min(h - 0.25, h * (0.66 + 0.3 * rnd())), tint = BINDINGS[Math.floor(rnd() * BINDINGS.length)]!;
    if (kind > 0.93 && left > 2.4) { k.group([1, -0.32, 0, x + 0.32 * tall + 0.1, 0, 1, 0, y, 0, 0, 1, 0], () => k.part(0, 0, z, w, tall * 0.96, z + deep * 0.85, 'leather', HIDE + tint, { hide: 0b101000, grain: 1 })); x += w + 0.32 * tall + 0.3; continue; }
    // a set of volumes that look alike
    const set = kind < 0.42 ? Math.min(4, Math.floor(left / (w + 0.05))) : 1; for (let i = 0; i < set; i++) { spine(x, x + w, y, y + tall, tint); x += w + 0.06; }
    if (rnd() > 0.9) x += 0.7;
  }
}

/** A box with a plinth and a top, for whatever goes into it. */
function carcass(k: Kit, style: number, x0: number, x1: number, deep: number, top = 14.7) {
  k.board(x0 + 0.5, 0, 1, x1 - 0.5, 1.5, deep - 1.2); k.board(x0, 1.5, 0.4, x1, top, deep, { grain: 1 }); slab(k, style, 0, top, 0, 16, 16, deep + 1.5);
}

export const STORAGE: Piece[] = [
  piece('cabinet', 'Cabinet', 'storage', {
    bits: { facing: 0, finish: 2, style: 5 }, styles: TOPS, put: 'floor', room: 27, cost: [['planks', 7], ['copper_ingot', 1]], also: 'sideboard cupboard dresser chest credenza', hint: 'Holds 27 stacks behind two doors',
    build(k, v) { carcass(k, v.style, 0.4, 15.6, 12.6); k.panel(1, 2, 7.9, 14.2, 13.5); k.panel(8.1, 2, 15, 14.2, 13.5); k.knob(7.1, 8.6, 13.5, 0.5); k.knob(8.9, 8.6, 13.5, 0.5); },
    solid: () => [room(0, 0, 0, 16, 16, 14)],
  }),
  piece('drawers', 'Chest of Drawers', 'storage', {
    bits: { facing: 0, finish: 2, style: 5 }, styles: TOPS, put: 'floor', room: 27, cost: [['planks', 7], ['copper_ingot', 1]], also: 'dresser commode chest bedroom', hint: 'Holds 27 stacks in four drawers',
    build(k, v) {
      for (const [x, z] of [[1.9, 2], [14.1, 2], [1.9, 11.7], [14.1, 11.7]] as const) k.lathe(x, z, [[0, 0.75], [0.9, 1.15], [1.7, 0.8], [2.2, 1.1]], undefined, undefined, 8);
      k.board(0.5, 2.1, 0.4, 15.5, 14.7, 12.8, { grain: 1 }); slab(k, v.style, 0, 14.7, 0, 16, 16, 14.1);
      [[2.6, 5.8, 'knobs'], [6.1, 9.1, 'knobs'], [9.4, 12, 'knobs']].forEach(([a, b, h]) => k.drawer(1.2, a as number, 14.8, b as number, 13.35, h as 'knobs')); k.drawer(1.2, 12.3, 7.9, 14.4, 13.35, 'knob'); k.drawer(8.1, 12.3, 14.8, 14.4, 13.35, 'knob');
    },
    solid: () => [room(0, 0, 0, 16, 16, 14)],
  }),
  piece('wardrobe', 'Wardrobe', 'storage', {
    bits: { facing: 0, finish: 4, style: 2 }, styles: [['plain', 'Plain'], ['mirrored', 'Mirrored']], put: 'floor', tall: true, room: 27, cost: [['planks', 8], ['copper_ingot', 1]], also: 'closet clothes cupboard armoire', hint: 'Two blocks high. Holds 27 stacks',
    build(k, v) {
      const face = v.style ? { tex: 'metal', tint: SILVER } : null;
      if (!v.up) {
        k.board(0.6, 0, 1, 15.4, 1.8, 11); k.board(0.3, 1.8, 0.4, 15.7, 16, 11.4, { grain: 1 }); k.drawer(1, 2.3, 7.85, 5.4, 12, 'knob'); k.drawer(8.15, 2.3, 15, 5.4, 12, 'knob'); k.board(0.1, 5.6, 0.2, 15.9, 6.3, 12.4, { soft: 2, grain: 0 });
        for (const [a, b] of [[1, 7.9], [8.1, 15]] as const) { k.board(a, 6.6, 11.3, a + 1.5, 16, 12.2, { grain: 1 }); k.board(b - 1.5, 6.6, 11.3, b, 16, 12.2, { grain: 1 }); k.board(a + 1.5, 6.6, 11.3, b - 1.5, 8.1, 12.2); if (face) k.part(a + 1.5, 8.1, 11.1, b - 1.5, 16, 11.6, face.tex, face.tint); else { k.board(a + 1.5, 8.1, 11.1, b - 1.5, 16, 11.6, { grain: 1 }); k.board(a + 2.4, 9, 11.6, b - 2.4, 16, 11.9, { soft: 2, grain: 1 }); } }
        k.pull(7.15, 14.4, 12.2, 2.2, true); k.pull(8.85, 14.4, 12.2, 2.2, true);
      } else {
        k.board(0.3, 0, 0.4, 15.7, 13.4, 11.4, { grain: 1 });
        for (const [a, b] of [[1, 7.9], [8.1, 15]] as const) { k.board(a, 0, 11.3, a + 1.5, 12.9, 12.2, { grain: 1 }); k.board(b - 1.5, 0, 11.3, b, 12.9, 12.2, { grain: 1 }); k.board(a + 1.5, 11.4, 11.3, b - 1.5, 12.9, 12.2); if (face) k.part(a + 1.5, 0, 11.1, b - 1.5, 11.4, 11.6, face.tex, face.tint); else { k.board(a + 1.5, 0, 11.1, b - 1.5, 11.4, 11.6, { grain: 1 }); k.board(a + 2.4, 0, 11.6, b - 2.4, 10.5, 11.9, { soft: 2, grain: 1 }); } }
        k.board(0.1, 13.2, 0.2, 15.9, 14, 12.6, { soft: 2, grain: 0 }); k.board(0, 14, 0, 16, 15, 13.3, { soft: 3, grain: 0 }); k.board(0.5, 15, 0.4, 15.5, 15.6, 12.4, { soft: 1, grain: 0 });
      }
    },
    solid: () => [room(0, 0, 0, 16, 16, 12.6)],
  }),
  piece('bookcase', 'Bookcase', 'storage', {
    bits: { facing: 0, finish: 2, more: [5, 3] }, put: 'floor', cost: [['planks', 5]], also: 'bookshelf shelf books library study', hint: 'Use books on it to fill it, seven in all. Goes on to every side',
    joint: stacked, open: stackOpen, drops: (v) => (v.more ? [['book', v.more]] : []),
    build(k, v, j, salt) {
      const x0 = 0.2, x1 = 15.8, up = (j & 4) !== 0, down = (j & 8) !== 0, y0 = down ? 0 : 1.6, top = up ? 16 : 14.7, d = 7.6, rnd = dice(salt * 31 + v.more + j * 7 + 5);
      k.board(x0, down ? 0 : 0.2, 0.3, x1, top, 0.9, { grain: 0 }); for (const x of [x0, x1 - 1]) k.board(x, down ? 0 : 0.2, 0.9, x + 1, top, d, { grain: 1 });
      if (!down) { k.board(0.7, 0, 0.8, 15.3, 1.2, d - 0.6); k.board(0, 0, d - 0.6, 16, 1.6, d + 0.4, { soft: 2, grain: 0 }); }
      if (!up) { k.board(0, 14.7, 0, 16, 16, d + 0.9, { soft: 3, grain: 0 }); k.board(0.2, 14, d - 0.4, 15.8, 14.7, d + 0.35, { soft: 2, grain: 0 }); }
      const shelves = down ? [0, 5.4, 10.7] : [y0 - 0.8, 6, 10.9], tops = [shelves[1]!, shelves[2]!, up ? 16 : 14.4];
      shelves.forEach((y) => k.board(x0 + 1, y, 0.9, x1 - 1, y + 0.8, d - 0.2, { soft: 1, grain: 0 }));
      // three shelves; the more books there are, the less room is left
      const each = [v.more / 7 * 3, v.more / 7 * 3 - 0.75, v.more / 7 * 3 - 1.6].map((f) => Math.max(0, Math.min(1, f)));
      [1, 0, 2].forEach((i, n) => { const y = shelves[i]! + 0.8, h = tops[i]! - y; if (each[n]!) books(k, x0 + 1.15, x1 - 1.1, y, h, 1, d - 2.2, each[n]!, rnd); });
    },
    solid: () => [room(0, 0, 0, 16, 16, 8)],
  }),
  piece('wall_shelf', 'Wall Shelf', 'storage', {
    bits: { facing: 0, finish: 2 }, put: 'wall', cost: [['planks', 1], ['stick', 1]], makes: 2, also: 'shelves board display kitchen', hint: 'Use up to three things on it to put them there, and it with an empty hand to take them off',
    show: { places: [[3.2, 8.9, 3.3], [8, 8.9, 3.3], [12.8, 8.9, 3.3]], size: 4.4 }, top: 9,
    joint: (v, link, id) => mates(link, id, v.facing, (s) => (s & 31) === (v.facing | (v.finish << 2))) & 3, open: openly,
    build(k, _v, j) {
      k.board(0, 7.8, 0, 16, 8.9, 6.4, { soft: 2, grain: 0 }); k.board(j & 2 ? 0 : 1.2, 6.8, 0, j & 1 ? 16 : 14.8, 7.8, 0.95, { grain: 0 });
      for (const [x, on] of [[2.6, !(j & 2)], [13.4, !(j & 1)]] as const) if (on) { k.board(x - 0.5, 3, 0, x + 0.5, 7.8, 1); k.board(x - 0.5, 6.7, 1, x + 0.5, 7.8, 5.2, { grain: 2 }); k.wire([[x, 3.7, 0.9], [x, 4.4, 2.2], [x, 5.5, 3.6], [x, 6.9, 4.6]], 0.45, k.wood, 6, 'fine_wood'); }
    },
    solid: () => [room(0, 7.6, 0, 16, 9, 6.4)], pick: () => [room(0, 3, 0, 16, 9, 6.4), room(0, 9, 0, 16, 14.5, 2)],
  }),
  piece('showcase', 'Glass Cabinet', 'storage', {
    bits: { facing: 0, finish: 2 }, put: 'floor', cost: [['planks', 4], ['glass', 2], ['copper_ingot', 1]], also: 'display vitrine china museum trophy', hint: 'Use up to four things on it to put them on show, and it with an empty hand to take them out', light: () => 5,
    show: { places: [[4.4, 2.6, 6], [11.6, 2.6, 6], [4.4, 9, 6], [11.6, 9, 6]], size: 5 },
    joint: stacked, open: stackOpen,
    build(k, _v, j) {
      const up = (j & 4) !== 0, down = (j & 8) !== 0, d = 11, top = up ? 16 : 14.8;
      if (!down) k.board(0.5, 0, 0.8, 15.5, 1.4, d - 0.6); k.board(0.2, down ? 0 : 1.4, 0.3, 15.8, 2.4, d, { grain: 0 }); if (!up) { k.board(0, 14.8, 0, 16, 16, d + 0.9, { soft: 3, grain: 0 }); k.board(0.2, 14, 0.3, 15.8, 14.8, d, { grain: 0 }); }
      k.board(0.2, 2.4, 0.3, 15.8, top, 0.9, { grain: 0 }); for (const x of [0.2, 14.8]) { k.board(x, 2.4, 0.9, x + 1, top, 1.9, { grain: 1 }); k.board(x, 2.4, d - 1, x + 1, top, d, { grain: 1 }); }
      k.board(7.55, 2.4, d - 0.9, 8.45, top, d + 0.05, { grain: 1 }); k.board(1.2, 8.2, 0.9, 14.8, 8.8, d - 1.3, { soft: 1, grain: 0 }); k.metal(1.2, top - (up ? 0.6 : 1.3), 1, 14.8, top - (up ? 0.2 : 0.9), 1.7, CHROME, { glow: 3 });
      k.glass(1.2, 2.4, d - 0.55, 14.8, up ? 16 : 14, d - 0.3, { hide: 0b101111 }); k.glass(0.55, 2.4, 1.9, 0.8, up ? 16 : 14, d - 1, { hide: 0b111101 }); k.glass(15.2, 2.4, 1.9, 15.45, up ? 16 : 14, d - 1, { hide: 0b111110 }); k.knob(7.2, 7.4, d, 0.4); k.knob(8.8, 7.4, d, 0.4);
    },
    solid: () => [room(0, 0, 0, 16, 16, 11.4)],
  }),
  piece('wall_cupboard', 'Wall Cupboard', 'storage', {
    bits: { facing: 0, finish: 2, style: 5 }, styles: [['panel', 'Panelled'], ['glazed', 'Glazed']], put: 'wall', room: 27, cost: [['planks', 5], ['copper_ingot', 1]], also: 'kitchen cabinet hanging', hint: 'Holds 27 stacks and hangs on the wall above a counter',
    build(k, v, _j, salt) {
      const d = 6.6; if (!v.style) k.board(0.1, 1.4, 0, 15.9, 15, d, { grain: 1 }); else {
        k.board(0.1, 1.4, 0, 15.9, 15, 0.95, { grain: 0 }); for (const x of [0.1, 15]) k.board(x, 1.4, 0.95, x + 0.9, 15, d, { grain: 1 }); for (const y of [1.4, 7.7, 14.2]) k.board(1, y, 0.95, 15, y + 0.8, d, { grain: 0 });
        const rnd = dice(salt + 3); for (const y of [2.2, 8.5]) for (let x = 2.6; x < 13.6; x += 2.9) { const t = rnd(); if (t < 0.4) k.lathe(x, 3.6, [[y, 0.6], [y + 0.4, 0.9], [y + 2.1, 1.05]], 'plaster', 32 + (t < 0.2 ? 0 : 5), 8); else if (t < 0.75) { for (let i = 0; i < 3; i++) k.lathe(x, 3.6, [[y + i * 0.4, 0.9], [y + 0.35 + i * 0.4, 1.4]], 'plaster', 32, 9); } }
      }
      k.board(0, 14.9, 0, 16, 16, d + 1.2, { soft: 3, grain: 0 }); k.board(0, 0.8, 0, 16, 1.4, d + 0.3, { soft: 1, grain: 0 });
      const f = v.style ? { tex: 0, tint: 0, glass: true } : null; k.panel(0.7, 1.9, 7.9, 14.5, d + 0.9, 1.4, f); k.panel(8.1, 1.9, 15.3, 14.5, d + 0.9, 1.4, f); k.knob(7.2, 4, d + 0.9, 0.45); k.knob(8.8, 4, d + 0.9, 0.45);
    },
    solid: () => [room(0, 0.8, 0, 16, 16, 7.8)],
  }),
];
