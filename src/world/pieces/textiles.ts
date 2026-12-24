import { mat } from '../../data/materials.ts';
import { BRASS, DYED } from '../../data/palette.ts';
import type { Link } from '../shapes.ts';
import { beside, mates, openly, piece, room, type Look, type Piece } from './piece.ts';

/** Another bed beside it, as long as it looks the same way, makes one wide bed of the two. */
/** Beds are drawn with their foot at the front, and that is where the head is of the one who looks at them: left and right change places. */
const bedJoint = (v: Look, link: Link, id: number) => { const j = mates(link, id, v.facing, (s) => (s & 31) === (v.facing | (v.finish << 2))); return ((j & 1) << 1) | ((j >> 1) & 1); };
/** How it was made. */
const RUGS = [['oriental', 'Knotted'], ['kilim', 'Woven'], ['plain', 'Plain'], ['striped', 'Striped']] as const;

export const TEXTILES: Piece[] = [
  piece('bed_foot', 'Bed', 'textiles', {
    bits: { facing: 0, finish: 2, colour: 5 }, put: 'floor', twin: 'bed_head', cost: [['planks', 4], ['wool', 3]], also: 'sleep night bedroom double', hint: 'Skip the night and move your spawn point here. Two side by side make a wide one', top: 9, turned: true, joint: bedJoint, open: openly,
    build(k, v, j) {
      const L = (j & 2) !== 0, R = (j & 1) !== 0, x0 = L ? 0 : 0.5, x1 = R ? 16 : 15.5, a0 = L ? 0 : 1.1, a1 = R ? 16 : 14.9;
      for (const [x, on] of [[1.3, !L], [14.7, !R]] as const) if (on) { k.board(x - 0.9, 0, 0.3, x + 0.9, 9.4, 2.1, { soft: 1, grain: 1 }); k.lathe(x, 1.2, [[9.4, 0.7], [9.9, 0.55], [10.4, 0.95], [11.1, 0.8], [11.5, 0.3]], undefined, undefined, 10); }
      k.board(L ? 0 : 2.2, 2.4, 0.7, R ? 16 : 13.8, 7.2, 1.7, { grain: 0 }); k.board(L ? 0 : 2.2, 7.2, 0.5, R ? 16 : 13.8, 8.2, 1.9, { soft: 3, grain: 0 }); if (!L) k.board(0.7, 2.6, 2.1, 1.7, 5, 16, { grain: 2 }); if (!R) k.board(14.3, 2.6, 2.1, 15.3, 5, 16, { grain: 2 });
      k.part(a0 + (L ? 0 : 0.6), 3, 2, a1 - (R ? 0 : 0.6), 5.4, 16, 'weave', DYED);
      // the quilt, tucked in at the end, with a blanket folded over it
      k.part(x0 + (L ? 0 : 0.15), 4.2, 1.9, x1 - (R ? 0 : 0.15), 8.9, 16, 'weave', k.cloth, { soft: 8 }); k.part(x0, 4, 3.6, x1, 9.25, 8.4, 'knit', v.colour === 0 ? DYED + 5 : DYED, { soft: 6 });
    },
    solid: () => [room(0, 0, 0, 16, 9, 16)],
  }),
  piece('bed_head', 'Bed', 'textiles', {
    bits: { facing: 0, finish: 2, colour: 5 }, put: 'floor', cost: [], hint: '', top: 9, turned: true, joint: bedJoint, open: openly,
    build(k, _v, j) {
      const L = (j & 2) !== 0, R = (j & 1) !== 0, x0 = L ? 0 : 0.5, x1 = R ? 16 : 15.5;
      for (const [x, on] of [[1.3, !L], [14.7, !R]] as const) if (on) { k.board(x - 0.9, 0, 13.9, x + 0.9, 15.4, 15.7, { soft: 1, grain: 1 }); k.lathe(x, 14.8, [[15.4, 0.7], [15.9, 0.55], [16.5, 1], [17.3, 0.85], [17.7, 0.3]], undefined, undefined, 10); }
      // a headboard with panels and a rounded top
      const h0 = L ? 0 : 2.2, h1 = R ? 16 : 13.8; k.board(h0, 2.4, 14.6, h1, 13.4, 15.2, { grain: 1 }); k.board(h0, 13, 14.2, h1, 14.8, 15.5, { soft: 3, grain: 0 }); k.board(h0 + (L ? 1 : 2), 14.8, 14.4, h1 - (R ? 1 : 2), 15.8, 15.3, { soft: 4, grain: 0 }); k.board(h0, 9.2, 14.2, h1, 10, 14.6, { soft: 1, grain: 0 }); for (const x of [5.6, 9.4]) k.board(x, 10, 14.2, x + 1, 13, 14.6, { grain: 1 });
      if (!L) k.board(0.7, 2.6, 0, 1.7, 5, 13.9, { grain: 2 }); if (!R) k.board(14.3, 2.6, 0, 15.3, 5, 13.9, { grain: 2 });
      k.part(L ? 0 : 1.6, 3, 0, R ? 16 : 14.4, 7.9, 14.4, 'weave', DYED, { soft: 5 });
      k.part(x0 + (L ? 0 : 0.15), 4.2, 0, x1 - (R ? 0 : 0.15), 8.9, 4.6, 'weave', k.cloth, { soft: 8 }); k.part(x0, 4.1, 3.4, x1, 9.2, 6.6, 'weave', DYED, { soft: 8 });
      k.group([1, 0, 0, 0, 0, 0.94, -0.34, 8.6, 0, 0.34, 0.94, 7.2], () => k.part(2.2, 0, 0.3, 13.8, 3, 6.6, 'weave', DYED, { soft: 14 })); k.group([1, 0, 0, 0, 0, 0.8, 0.6, 8.4, 0, 0.42, 0.9, 7], () => k.part(4.4, 1.6, 0.4, 11.6, 3.9, 4.2, 'weave', k.cloth, { soft: 14 }));
    },
    solid: () => [room(0, 0, 0, 16, 9, 16), room(0, 9, 14.2, 16, 16, 15.8)],
  }),
  piece('curtain', 'Curtain', 'textiles', {
    bits: { facing: 0, on: 2, style: 3, colour: 5 }, styles: [['plain', 'Plain'], ['damask', 'Patterned']], put: 'wall', cost: [['wool', 2], ['stick', 1]], makes: 3, also: 'drapes blinds window', hint: 'Hang them in front of a window, side by side and below each other. Use them to draw them', sound: 'cloth',
    // 1, 2: another to the right, to the left. 4, 8: above and below
    joint: (v, link, id) => { const is = (n: number) => (n & 255) === id && ((n >> 8) & 3) === v.facing; return (is(beside(link, v.facing, 1, 0, 0)) ? 1 : 0) | (is(beside(link, v.facing, -1, 0, 0)) ? 2 : 0) | (is(link(0, 1, 0)) ? 4 : 0) | (is(link(0, -1, 0)) ? 8 : 0); },
    build(k, v, j) {
      const R = j & 1, L = j & 2, up = j & 4, down = j & 8, y0 = down ? 0 : 0.5, y1 = up ? 16 : 14.7, o = { flare: down ? 0 : 0.4, ...(v.style ? { tex: mat('wallpaper'), glow: 8 } : {}) };
      if (!v.on) k.folds([0, 1.5], [16, 1.5], y0, y1, 4, 1.35, o); else { if (!L) k.folds([0.2, 1.4], [4.2, 1.4], y0, y1, 2, 1.6, o); if (!R) k.folds([11.8, 1.4], [15.8, 1.4], y0, y1, 2, 1.6, o); if (!down) { if (!L) k.part(0, 6.4, 1, 4.5, 7.2, 3.5, 'weave', DYED + (v.colour === 1 ? 0 : 1), { soft: 6 }); if (!R) k.part(11.5, 6.4, 1, 16, 7.2, 3.5, 'weave', DYED + (v.colour === 1 ? 0 : 1), { soft: 6 }); } }
      if (up) return;
      k.rod([L ? 0 : -0.6, 15.2, 2.1], [R ? 16 : 16.6, 15.2, 2.1], 0.42, 'metal', BRASS, 8, { hide: 12 }); for (const [x, on] of [[-0.9, !L], [16.9, !R]] as const) if (on) k.lathe(x, 2.1, [[14.3, 0.3], [14.8, 0.8], [15.5, 0.85], [16.1, 0.3]], 'metal', BRASS, 8); for (const [x, on] of [[1.2, !L], [14.8, !R]] as const) if (on) k.board(x - 0.35, 14.6, 0, x + 0.35, 15, 2.4);
      const rings = v.on ? [...(L ? [] : [0.8, 1.9, 3, 4]), ...(R ? [] : [12, 13, 14.1, 15.2])] : [1.3, 4, 6.7, 9.3, 12, 14.7]; for (const x of rings) k.wire([[x, 14.5, 2.1], [x, 15, 1.4], [x, 15.8, 1.6], [x, 15.8, 2.6], [x, 15, 2.8], [x, 14.5, 2.1]], 0.12, BRASS, 4);
    },
    solid: () => [], pick: () => [room(0, 0, 0, 16, 16, 3.4)],
  }),
  piece('rug', 'Rug', 'textiles', {
    bits: { facing: 0, style: 2, colour: 5 }, styles: RUGS, put: 'floor', cost: [['wool', 2], ['twine', 1]], makes: 4, also: 'carpet mat persian floor', hint: 'Lay several side by side and they become one, with a border around it', sound: 'cloth', top: 1,
    joint: (v, link, id) => mates(link, id, v.facing, (s) => (s >> 2) === (v.style | (v.colour << 3)) && ((s ^ v.facing) & 1) === 0), open: openly,
    build(k, v, j) {
      const x0 = j & 2 ? 0 : 0.2, x1 = j & 1 ? 16 : 15.8, z0 = j & 8 ? 0 : 0.2, z1 = j & 4 ? 16 : 15.8; k.part(x0, 0, z0, x1, 0.7, z1, v.style === 1 ? 'rug_kilim' : 'rug_oriental', k.cloth, { cut: 255, grain: v.facing & 1 ? 0 : 2, glow: 8 + (v.style > 1 ? v.style : 0), soft: 0 });
      // tassels at both ends
      for (const [on, z, out] of [[!(j & 4), 15.8, 1.5], [!(j & 8), 0.2, -1.5]] as const) if (on) for (let i = 0; i < 12; i++) { const x = 0.75 + i * 1.32; k.part(x - 0.2 + (i % 3) * 0.05, 0.05, z, x + 0.25, 0.35, z + out * (0.8 + 0.2 * ((i * 7) % 3) / 2), 'knit', v.colour ? DYED : DYED + 1, { hide: 8 }); }
    },
    solid: () => [], pick: () => [room(0, 0, 0, 16, 1, 16)],
  }),
  piece('pet_basket', 'Pet Basket', 'textiles', {
    bits: { facing: 0, colour: 5 }, put: 'floor', cost: [['reed', 4], ['wool', 1]], also: 'dog cat bed wolf wicker', hint: 'Your cats and wolves sleep in it, and go there when you tell them to stay', sound: 'cloth',
    build(k) {
      const oval = (q: number, r: number): [number, number, number] => [8 + Math.sin(q) * r, 0, 8 + Math.cos(q) * r * 0.86]; k.lathe(8, 8, [[0, 6], [1, 6.9], [3, 7.4], [4.2, 7.3]], 'wicker', 44, 20, { flat: 0.86, hide: 4 }); k.lathe(8, 8, [[1.4, 5.8], [4.2, 6.9]], 'wicker', 44, 20, { flat: 0.86, inside: true, hide: 12 });
      k.tube(Array.from({ length: 20 }, (_, i): [number, number, number] => { const a = i * 0.31416, p = oval(a, 7.25); return [p[0], 4.3 - 2.1 * Math.max(0, Math.cos(a)) ** 6, p[2]]; }), 0.62, 'wicker', 44, 7, { closed: true });
      k.lathe(8, 8, [[1, 6], [2.2, 6.1], [2.9, 5.2], [3.1, 3]], 'knit', k.cloth, 18, { flat: 0.85 });
    },
    solid: () => [room(1, 0, 2, 15, 2.6, 14)], pick: () => [room(0.6, 0, 1.6, 15.4, 5, 14.4)],
  }),
];
