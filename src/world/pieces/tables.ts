import { DYED, DYES, HIDE, NERO } from '../../data/palette.ts';
import type { Kit } from '../joinery.ts';
import { mates, openly, piece, room, type Look, type Piece } from './piece.ts';

/** The cloth on it is given back. */
const linen = (v: Look): readonly (readonly [string, number])[] => { const dye = DYES[v.more - 1]; return dye ? [[`carpet_${dye[0]}`, 1]] : []; };
/** A cloth over a table: what lies on it, and what hangs down on the sides where the table ends. */
function tablecloth(k: Kit, j: number, y: number, tint: number, drop: number) {
  const R = j & 1, L = j & 2, F = j & 4, N = j & 8, x0 = L ? 0 : -0.15, x1 = R ? 16 : 16.15, z0 = N ? 0 : -0.15, z1 = F ? 16 : 16.15, hem = [0.8, tint === DYED ? DYED + 1 : DYED] as const, on = (n: number) => (n ? 0 : 1);
  const side = (a: readonly [number, number], b: readonly [number, number], ends: readonly [number, number]) => k.folds(a, b, y - drop, y + 0.3, 4, 0.8, { flare: 0.75, ends, hem, lies: true, tint });
  k.part(x0, y, z0, x1, y + 0.3, z1, 'weave', tint, { hide: 8 | (F ? 0 : 16) | (N ? 0 : 32) | (R ? 0 : 1) | (L ? 0 : 2) });
  if (!F) side([x0, z1], [x1, z1], [on(L), on(R)]); if (!R) side([x1, z1], [x1, z0], [on(F), on(N)]); if (!N) side([x1, z0], [x0, z0], [on(R), on(L)]); if (!L) side([x0, z0], [x0, z1], [on(N), on(F)]);
}
const sameTable = (mask: number) => (v: Look, link: (x: number, y: number, z: number) => number, id: number) => mates(link, id, 0, (s) => ((s ^ (v.finish << 0)) & mask) === 0);

export const TABLES: Piece[] = [
  piece('table', 'Dining Table', 'tables', {
    bits: { finish: 0, more: [3, 4] }, put: 'floor', top: 13, cost: [['planks', 3], ['stick', 2]], drops: linen, also: 'desk board kitchen', hint: 'Put several side by side and they become one. Use a carpet on it for a tablecloth',
    joint: sameTable(7), open: openly,
    build(k, v, j) {
      const x0 = j & 2 ? 0 : 0.3, x1 = j & 1 ? 16 : 15.7, z0 = j & 8 ? 0 : 0.3, z1 = j & 4 ? 16 : 15.7, long = (j & 12) !== 0 && (j & 3) === 0;
      for (let i = 0; i < 4; i++) { const a = i * 4, b = a + 4; const o = { soft: 1, grain: long ? 2 : 0, tint: k.top } as const; if (long) k.board(Math.max(x0, a), 11.6, z0, Math.min(x1, b), 13, z1, o); else k.board(x0, 11.6, Math.max(z0, a), x1, 13, Math.min(z1, b), o); }
      for (const [x, z, on] of [[2.2, 2.2, !(j & 2) && !(j & 8)], [13.8, 2.2, !(j & 1) && !(j & 8)], [2.2, 13.8, !(j & 2) && !(j & 4)], [13.8, 13.8, !(j & 1) && !(j & 4)]] as const) if (on) { k.board(x - 1.15, 8.8, z - 1.15, x + 1.15, 11.6, z + 1.15, { grain: 1 }); k.lathe(x, z, [[0, 0.6], [0.9, 0.95], [1.5, 0.6], [5.6, 1], [7.4, 1.15], [7.7, 0.8], [8.1, 1.15], [8.8, 1.15]], undefined, undefined, 10); }
      const a0 = j & 2 ? 0 : 3.3, a1 = j & 1 ? 16 : 12.7, b0 = j & 8 ? 0 : 3.3, b1 = j & 4 ? 16 : 12.7;
      if (!(j & 4)) k.board(a0, 9.4, 13.3, a1, 11.6, 14.3); if (!(j & 8)) k.board(a0, 9.4, 1.7, a1, 11.6, 2.7); if (!(j & 1)) k.board(13.3, 9.4, b0, 14.3, 11.6, b1); if (!(j & 2)) k.board(1.7, 9.4, b0, 2.7, 11.6, b1);
      if (v.more) tablecloth(k, j, 13, DYED + v.more - 1, 4.6);
    },
    solid: () => [room(0, 0, 0, 16, 13, 16)],
  }),
  piece('round_table', 'Round Table', 'tables', {
    bits: { finish: 0, more: [3, 4] }, put: 'floor', top: 13, cost: [['planks', 4]], drops: linen, also: 'pedestal bistro cafe', hint: 'Use a carpet on it for a tablecloth',
    build(k, v) {
      k.lathe(8, 8, [[11.7, 7.2], [12.1, 7.75], [12.6, 7.9], [13, 7.6]], undefined, k.top, 22, { grain: 0 });
      k.lathe(8, 8, [[2.4, 1.1], [3, 1.9], [3.8, 1.9], [4.3, 1.1], [5.2, 0.9], [7, 1.6], [8.6, 1.95], [9.6, 1.2], [10.2, 1], [10.6, 2.2], [11.7, 3.2]], undefined, undefined, 12);
      for (const a of [0.785, 2.356, 3.927, 5.498]) { const s = Math.sin(a), c = Math.cos(a), p = (r: number, y: number): [number, number, number] => [8 + s * r, y, 8 + c * r]; k.bar(p(1, 3), p(3.6, 2.7), 1.3, 1.5, { hide: 12 }); k.bar(p(3.5, 2.75), p(5.6, 1.1), 1.3, 1.4, { hide: 12 }); k.bar(p(5.4, 1.2), p(7, 0.45), 1.3, 0.9, { hide: 8 }); }
      if (v.more) { const tint = DYED + v.more - 1; k.lathe(8, 8, [[13, 8.21], [13.25, 8.21]], 'weave', tint, 16, { hide: 9 }); for (let i = 0; i < 16; i++) { const p = (q: number): [number, number] => [8 + Math.sin(q * 0.3927) * 8.05, 8 + Math.cos(q * 0.3927) * 8.05]; k.folds(p(i), p(i + 1), 7.6, 13.25, 1, 0.8, { flare: 1.1, ends: [0.199, 0.199], hem: [0.8, tint === DYED ? DYED + 1 : DYED], lies: true, tint }); } }
    },
    solid: () => [room(0.4, 11, 0.4, 15.6, 13, 15.6), room(5, 0, 5, 11, 11, 11)],
  }),
  piece('coffee_table', 'Coffee Table', 'tables', {
    bits: { finish: 0, style: 3 }, styles: [['wood', 'Wooden'], ['glass', 'Glass'], ['marble', 'Marble'], ['black', 'Black Marble']], put: 'floor', top: 7, cost: [['planks', 2], ['stick', 2]], also: 'low sofa couch', hint: 'Low, for in front of a sofa. Put several side by side and they become one',
    joint: sameTable(31), open: openly,
    build(k, v, j) {
      const x0 = j & 2 ? 0 : 0.6, x1 = j & 1 ? 16 : 15.4, z0 = j & 8 ? 0 : 0.6, z1 = j & 4 ? 16 : 15.4;
      if (v.style === 1) {
        k.glass(x0 + (j & 2 ? 0 : 0.8), 6.4, z0 + (j & 8 ? 0 : 0.8), x1 - (j & 1 ? 0 : 0.8), 6.85, z1 - (j & 4 ? 0 : 0.8));
        if (!(j & 4)) k.board(x0, 5.8, z1 - 1, x1, 7, z1, { soft: 1 }); if (!(j & 8)) k.board(x0, 5.8, z0, x1, 7, z0 + 1, { soft: 1 }); if (!(j & 1)) k.board(x1 - 1, 5.8, z0 + (j & 8 ? 0 : 1), x1, 7, z1 - (j & 4 ? 0 : 1), { soft: 1 }); if (!(j & 2)) k.board(x0, 5.8, z0 + (j & 8 ? 0 : 1), x0 + 1, 7, z1 - (j & 4 ? 0 : 1), { soft: 1 });
      } else if (v.style > 1) { k.part(x0, 5.9, z0, x1, 7, z1, 'marble', v.style === 3 ? NERO : 0, { cut: 255 }); k.board(j & 2 ? 0 : 1.4, 4.9, j & 8 ? 0 : 1.4, j & 1 ? 16 : 14.6, 5.9, j & 4 ? 16 : 14.6); } else { for (let i = 0; i < 3; i++) k.board(x0, 5.7, Math.max(z0, i * 5.333), x1, 7, Math.min(z1, (i + 1) * 5.333), { soft: 1, grain: 0, tint: k.top }); }
      for (const [x, z, on] of [[2, 2, !(j & 2) && !(j & 8)], [14, 2, !(j & 1) && !(j & 8)], [2, 14, !(j & 2) && !(j & 4)], [14, 14, !(j & 1) && !(j & 4)]] as const) if (on) k.leg([x + (x < 8 ? -0.6 : 0.6), z + (z < 8 ? -0.6 : 0.6)], [x, z], 0, 5.8, 0.9, 1.5);
      // a rail to put magazines on
      k.board(j & 2 ? 0 : 2, 2, j & 8 ? 0 : 2.4, j & 1 ? 16 : 14, 2.6, j & 4 ? 16 : 13.6, { soft: 1 });
    },
    solid: () => [room(0, 0, 0, 16, 7, 16)],
  }),
  piece('desk', 'Writing Desk', 'tables', {
    bits: { facing: 0, finish: 2, colour: 5 }, put: 'floor', top: 13, room: 9, cost: [['planks', 5], ['hide', 1], ['copper_ingot', 1]], also: 'office study bureau', hint: 'With drawers for nine stacks and leather to write on. Two side by side make a large one',
    joint: (v, link, id) => mates(link, id, v.facing, (s) => (s & 31) === (v.facing | (v.finish << 2))) & 3, open: openly,
    build(k, v, j) {
      const R = (j & 1) !== 0, L = (j & 2) !== 0, x0 = L ? 0 : 0.2, x1 = R ? 16 : 15.8;
      const tint = k.top; k.board(x0, 11.7, 0.4, x1, 12.8, 15.2, { soft: 2, grain: 0, tint }); k.part(L ? 0 : 1.6, 12.8, 1.8, R ? 16 : 14.4, 13, 13.8, 'leather', HIDE + v.colour, { cut: 9 });
      for (const [a, b, c, d] of [[x0 + (L ? 0 : 0.2), 0.6, x1 - (R ? 0 : 0.2), 1.8], [x0 + (L ? 0 : 0.2), 13.8, x1 - (R ? 0 : 0.2), 15]] as const) k.board(a, 12.8, b, c, 13, d, { grain: 0, tint });
      if (!L) k.board(0.4, 12.8, 1.8, 1.6, 13, 13.8, { grain: 2, tint }); if (!R) k.board(14.4, 12.8, 1.8, 15.6, 13, 13.8, { grain: 2, tint });
      // a chest of drawers under the right end, or under both ends of a long one
      const chest = (a: number, b: number) => { k.board(a + 0.3, 0, 1.6, b - 0.3, 1.2, 13); k.board(a, 1.2, 1.2, b, 11.7, 13.4, { grain: 1 }); [[1.7, 5], [5.3, 8.3], [8.6, 11.3]].forEach(([p, q]) => k.drawer(a + 0.5, p!, b - 0.5, q!, 13.9, 'pull')); };
      if (!R) chest(9.6, 15.4); if (!L && !R) { k.board(0.6, 0, 1.4, 1.8, 11.7, 13.4, { grain: 1 }); k.drawer(2.2, 9, 9.2, 11.3, 13.9, 'knobs'); k.board(1.8, 8.8, 1.2, 9.6, 11.7, 13.4, { grain: 0 }); } else if (!L) chest(0.6, 6.4);
      k.board(L ? 0 : 1.8, 4.6, 1.4, R ? 16 : 9.6, 11.7, 2);
      if (L || R) { k.board(L ? 0 : 6.4, 9.4, 13, R ? 16 : 9.6, 11.7, 13.5); }
    },
    solid: (_v, j) => [room(0, 11, 0, 16, 13, 15.4), ...(j & 1 ? [] : [room(9.6, 0, 1, 15.6, 11, 14)]), ...(j & 2 ? [] : [room(0.4, 0, 1, j & 1 ? 6.4 : 2, 11, 14)])],
  }),
  piece('nightstand', 'Nightstand', 'tables', {
    bits: { facing: 0, finish: 2 }, put: 'floor', top: 10, room: 9, cost: [['planks', 3], ['copper_ingot', 1]], also: 'bedside table drawer', hint: 'For beside the bed, with a drawer for nine stacks',
    build(k) {
      for (const [x, z] of [[2.8, 2.4], [13.2, 2.4], [2.8, 13], [13.2, 13]] as const) k.leg([x + (x < 8 ? -0.3 : 0.3), z + (z < 8 ? -0.2 : 0.4)], [x, z], 0, 5.6, 0.95, 1.5);
      k.board(2, 5.4, 1.4, 14, 9.2, 13.4, { grain: 0 }); k.board(1.4, 9.2, 0.8, 14.6, 10, 14.4, { soft: 2, grain: 0, tint: k.top }); k.drawer(2.6, 5.9, 13.4, 8.8, 13.95, 'knob'); k.board(2.6, 2.2, 2.2, 13.4, 2.9, 13, { soft: 1, grain: 0 });
      // what somebody is reading just now
      k.part(4, 2.9, 4.4, 10.6, 4, 9.2, 'leather', HIDE + 5, { soft: 1 }); k.part(4.2, 3.05, 4.2, 10.75, 3.85, 9, 'plaster', 43);
    },
    solid: () => [room(1.4, 0, 0.8, 14.6, 10, 14.2)],
  }),
];
