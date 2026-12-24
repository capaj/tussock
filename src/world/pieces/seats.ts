import { BRASS, CHROME, DYED, HIDE, STEEL } from '../../data/palette.ts';
import { lean, spun, type Kit } from '../joinery.ts';
import type { Link, V3 } from '../shapes.ts';
import { beside, openly, piece, room, type Look, type Piece } from './piece.ts';

const WHOLE = { facing: 0, finish: 2, colour: 5 } as const;

/** A cushion to lean on, standing on its lower edge: plump in the middle, thin at the seams, with the corners drawn out. */
function pillow(k: Kit, w: number, h: number, plump: number, tint: number) {
  const N = 4, at = (i: number, j: number, side: number): V3 => {
    const u = i / N * 2 - 1, t = j / N * 2 - 1, full = Math.sqrt((1 - u * u) * (1 - t * t));
    return [(w / 2) * u * (1 - 0.1 * (1 - t * t)), (h / 2) * (1 + t * (1 - 0.1 * (1 - u * u))), side * plump * full];
  };
  for (const side of [1, -1]) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const a = side > 0 ? i : i + 1, b = side > 0 ? i + 1 : i;
    k.facet(at(a, j, side), at(b, j, side), at(b, j + 1, side), at(a, j + 1, side), 'weave', tint, { bend: 13, swell: 13 });
  }
}

/** Four turned feet under something upholstered. */
const feet = (k: Kit, x: number, z0: number, z1: number, h = 1.9) => { for (const z of [z0, z1]) k.both((m) => k.lathe(m(x), z, [[0, 0.62], [h * 0.45, 0.8], [h, 1.15]], undefined, undefined, 8)); };

/** How a sofa goes on: 1 to the right (+x), 2 to the left (-x), then 4 or 8 for a corner with a second back on the left or on the right. */
export function sofaJoint(v: Look, link: Link, id: number): number {
  const at = (x: number, z: number) => { const n = beside(link, v.facing, x, 0, z); return (n & 255) === id && ((n >> 8) & ~3) === ((v.finish << 2) | (v.colour << 5)) ? ((n >> 8) & 3) - v.facing + 4 & 3 : -1; };
  // what stands before it and looks to the side makes a corner of it: the second back goes where the neighbour has its own
  const front = at(0, 1), corner = front === 1 ? 4 : front === 3 ? 8 : 0, right = at(1, 0), left = at(-1, 0);
  // beside it: one that looks the same way, or a corner that looks at it
  return (right === 0 || right === 3 ? 1 : 0) | (left === 0 || left === 1 ? 2 : 0) | corner;
}
function sofa(k: Kit, v: Look, j: number, salt: number) {
  const R = (j & 1) !== 0, L = (j & 2) !== 0, cornerL = (j & 4) !== 0, cornerR = (j & 8) !== 0, corner = cornerL || cornerR;
  const x0 = L || cornerL ? 0 : 0.7, x1 = R || cornerR ? 16 : 15.3, s0 = L ? 0 : cornerL ? 4.4 : 3.9, s1 = R ? 16 : cornerR ? 11.6 : 12.1;
  for (const [x, on] of [[2, !L && !cornerL], [14, !R && !cornerR]] as const) if (on) for (const z of [2.6, 13.6]) k.lathe(x, z, [[0, 0.6], [0.8, 0.75], [1.8, 1.1]], undefined, undefined, 8);
  if (corner) for (const x of [2, 14]) k.lathe(x, 2.4, [[0, 0.6], [0.8, 0.75], [1.8, 1.1]], undefined, undefined, 8);
  const deep = corner ? 16 : 14.7;
  k.pad(x0, 1.7, 1, x1, 5.5, deep, 3);
  // the back, and on it a cushion for each seat
  k.pad(x0, 5.4, 0.9, x1, 14.2, 4.1, 6);
  if (corner) k.pad(cornerL ? 0.9 : 11.9, 5.4, 4, cornerL ? 4.1 : 15.1, 14.2, 16, 6);
  k.pad(s0 + 0.1, 5.4, corner ? 4.4 : 4.2, s1 - 0.1, 8.7, corner ? 16 : 15.4, 9);
  k.group(lean(0, -0.17, 8), () => k.pad(s0 + 0.3, 8.6, 3.9, s1 - 0.3, 15.4, 6.9, 12));
  if (corner) k.group(lean(cornerL ? -0.17 : 0.17, 0, 8), () => k.pad(cornerL ? 3.9 : 9.1, 8.6, 6.6, cornerL ? 6.9 : 12.1, 15.4, 15.7, 12));
  // arms that end in a roll
  for (const [side, on] of [[0, !L && !cornerL], [1, !R && !cornerR]] as const) if (on) {
    const m = (x: number) => (side ? 16 - x : x);
    k.pad(m(0.9), 1.8, 1.4, m(3.7), 9.6, 14.9, 3); k.rod([m(2.2), 9.9, 1.3], [m(2.2), 9.9, 15.2], 1.75, 'weave', k.cloth, 12); k.rod([m(2.2), 9.9, 15.1], [m(2.2), 9.9, 15.5], 0.7, undefined, BRASS, 8);
    // somebody forgot a cushion here
    if ((salt & 3) === side) k.group(spun(side ? 8.7 : 7.3, 8.55, 8.7, side ? -0.3 : 0.3), () => k.group(lean(side ? 0.1 : -0.1, -0.3), () => pillow(k, 6.4, 6, 1.5, DYED + (v.colour + 3 & 7))));
  }
}

export const SEATS: Piece[] = [
  piece('chair', 'Chair', 'seats', {
    bits: WHOLE, put: 'floor', seat: { y: 8.6, z: 8.4 }, cost: [['planks', 2], ['stick', 2], ['wool', 1]], also: 'seat dining kitchen', hint: 'Use it to sit down',
    build(k) {
      k.both((m) => { k.leg([m(2.6), 13.6], [m(3.1), 13], 0, 7.2, 1.1, 1.7); k.leg([m(2.8), 1.6], [m(3.2), 3], 0, 7.2, 1.15, 1.7); k.bar([m(2.95), 2.7, 2.6], [m(2.85), 2.7, 13.2], 0.7, 0.95); k.board(m(2.7), 5.6, 3.6, m(3.6), 7.2, 12.4); });
      k.board(3.9, 5.6, 12.5, 12.1, 7.2, 13.4); k.board(3.9, 5.6, 2.6, 12.1, 7.2, 3.5);
      k.board(1.9, 7.1, 2.3, 14.1, 7.9, 14.3, { soft: 2 }); k.pad(2.5, 7.7, 3.3, 13.5, 9, 13.8, 8);
      k.group(lean(0, -0.17, 8), () => {
        k.both((m) => k.board(m(2.4), 7.9, 2.3, m(3.9), 16.6, 3.7, { soft: 2 }));
        k.board(2.1, 15.7, 2.1, 13.9, 17.9, 3.8, { soft: 5 }); k.board(3.9, 9.9, 2.6, 12.1, 10.9, 3.4); k.pad(4.1, 10.8, 2.2, 11.9, 15.8, 4.3, 7);
      });
    },
    solid: () => [room(2, 0, 2, 14, 9, 14), room(2, 9, 0.6, 14, 17.4, 3.6)],
  }),
  piece('spindle_chair', 'Spindle Chair', 'seats', {
    bits: { facing: 0, finish: 2 }, put: 'floor', seat: { y: 7.6, z: 8.4 }, cost: [['planks', 1], ['stick', 5]], also: 'seat windsor country', hint: 'Turned by hand. Use it to sit down',
    build(k) {
      const turned = (a: readonly [number, number, number], b: readonly [number, number, number], r = 0.6) => {
        const at = (t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], w = k.wood;
        k.rod(at(0), at(0.42), r * 0.72, 'fine_wood', w, 7, { thin: 1.6, hide: 12 }); k.rod(at(0.42), at(0.56), r * 1.15, 'fine_wood', w, 7, { thin: 0.6, hide: 8 }); k.rod(at(0.56), at(1), r * 0.7, 'fine_wood', w, 7, { thin: 1.5, hide: 12 });
      };
      k.both((m) => { turned([m(1.9), 0, 14.4], [m(4.3), 6.8, 12]); turned([m(2.2), 0, 1.4], [m(4.6), 6.8, 4.2]); k.rod([m(2.75), 2.6, 13.5], [m(3.1), 2.6, 2.6], 0.36, 'fine_wood', k.wood, 6, { hide: 12 }); });
      k.rod([2.9, 2.6, 8], [13.1, 2.6, 8], 0.36, 'fine_wood', k.wood, 6, { hide: 12 });
      k.lathe(8, 8.4, [[6.6, 5.6], [7.1, 6.5], [7.6, 6.3]], undefined, undefined, 16, { grain: 0 });
      // the back: spindles under a bow
      const bow = (t: number): [number, number, number] => { const a = (t - 0.5) * 2.5; return [8 + Math.sin(a) * 6 * (1 + 0.1 * Math.cos(a)), 9.4 + Math.cos(a * 1.18) * 8.2, 3.3 - Math.cos(a * 1.18) * 1.7]; };
      k.tube([[3.4, 7.4, 4.6], ...Array.from({ length: 11 }, (_, i) => bow(i / 10)), [12.6, 7.4, 4.6]], 0.54, 'fine_wood', k.wood);
      for (const x of [-3, -1.5, 0, 1.5, 3]) k.rod([8 + x, 7.5, 3.3], [8 + x * 1.3, 16.9 - Math.abs(x) * 0.35, 1.8], 0.32, 'fine_wood', k.wood, 6, { hide: 12 });
    },
    solid: () => [room(2, 0, 2, 14, 7.6, 14.4), room(2, 7.6, 1, 14, 17.4, 4)],
  }),
  piece('armchair', 'Armchair', 'seats', {
    bits: WHOLE, put: 'floor', seat: { y: 8.4, z: 9.4 }, cost: [['planks', 2], ['wool', 4]], also: 'seat couch recliner', hint: 'Use it to sit down. Nobody wants to get up again',
    build(k) {
      feet(k, 2.6, 2.4, 13.6);
      k.pad(1, 1.8, 1.4, 15, 5.6, 14.6, 3); k.pad(4, 5.4, 4.4, 12, 8.9, 15.3, 10);
      k.both((m) => { k.pad(m(1), 5.5, 1.6, m(3.9), 9.8, 14.7, 3); k.rod([m(2.4), 10.1, 1.8], [m(2.4), 10.1, 15.1], 1.75, 'weave', k.cloth, 12); k.rod([m(2.4), 10.1, 15], [m(2.4), 10.1, 15.4], 0.7, undefined, BRASS, 8); });
      k.group(lean(0, -0.14, 6), () => {
        k.pad(2.2, 5.6, 1.4, 13.8, 17.8, 4.4, 7); k.pad(3.5, 8.6, 4.2, 12.5, 17.3, 5.8, 9, { glow: 9 });
        // wings against the draught
        k.both((m) => k.pad(m(1.3), 10.4, 1.7, m(3.3), 17.2, 7.4, 8));
        k.rod([2.4, 17.7, 2.9], [13.6, 17.7, 2.9], 1.3, 'weave', k.cloth, 10);
      });
    },
    solid: () => [room(1, 0, 1, 15, 9, 15), room(1, 9, 1, 3.8, 11.8, 15), room(12.2, 9, 1, 15, 11.8, 15), room(1, 9, 0, 15, 18, 5)],
  }),
  piece('sofa', 'Sofa', 'seats', {
    bits: WHOLE, put: 'floor', seat: { y: 8.3, z: 9.6 }, cost: [['planks', 2], ['wool', 5]], also: 'seat couch settee lounge corner', hint: 'Put several side by side and they become one, around corners too',
    joint: sofaJoint, open: (j) => (j & 3) | (j & 4 ? 2 : 0) | (j & 8 ? 1 : 0) | (j & 12 ? 16 : 0), build: sofa,
    solid: (_v, j) => [room(0, 0, 1, 16, 8.6, 15), room(0, 8.6, 0.8, 16, 15, 4.4), ...(j & 3 & 2 || j & 4 ? [] : [room(0.4, 8.6, 1, 3.9, 11.6, 15)]), ...(j & 1 || j & 8 ? [] : [room(12.1, 8.6, 1, 15.6, 11.6, 15)]), ...(j & 4 ? [room(0.8, 8.6, 4, 4.4, 15, 16)] : []), ...(j & 8 ? [room(11.6, 8.6, 4, 15.2, 15, 16)] : [])],
  }),
  piece('stool', 'Stool', 'seats', {
    bits: { finish: 2, colour: 5 }, put: 'floor', seat: { y: 7.9, z: 8 }, cost: [['planks', 1], ['stick', 2], ['wool', 1]], also: 'seat footstool milking', hint: 'Use it to sit down',
    build(k) {
      for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) k.rod([8 + x * 4.6, 0, 8 + z * 4.6], [8 + x * 3.1, 6.2, 8 + z * 3.1], 0.55, 'fine_wood', k.wood, 8, { thin: 1.5, hide: 12 });
      for (const [a, b] of [[[1, 1], [-1, 1]], [[-1, 1], [-1, -1]], [[-1, -1], [1, -1]], [[1, -1], [1, 1]]] as const) k.rod([8 + a[0] * 4.05, 2.3, 8 + a[1] * 4.05], [8 + b[0] * 4.05, 2.3, 8 + b[1] * 4.05], 0.36, 'fine_wood', k.wood, 6, { hide: 12 });
      k.lathe(8, 8, [[5.9, 5], [6.3, 5.5], [6.9, 5.4]], undefined, undefined, 16, { grain: 0 }); k.lathe(8, 8, [[6.9, 5.1], [7.5, 5.35], [8.1, 4.7], [8.45, 3]], 'weave', k.cloth, 16);
    },
    solid: () => [room(2.8, 0, 2.8, 13.2, 8.3, 13.2)],
  }),
  piece('bar_stool', 'Bar Stool', 'seats', {
    bits: { style: 0, colour: 5 }, styles: [['steel', 'Steel'], ['brass', 'Brass'], ['chrome', 'Chrome']], put: 'floor', seat: { y: 12.4, z: 8 }, cost: [['iron_ingot', 1], ['wool', 1]], also: 'seat high counter pub', hint: 'As high as a counter. Use it to sit down', sound: 'metal',
    build(k, v) {
      const m = [STEEL, BRASS, CHROME][v.style] ?? STEEL;
      k.lathe(8, 8, [[0, 4.9], [0.5, 4.9], [0.8, 4.2], [1.3, 1.6], [1.9, 0.95]], 'metal', m, 16); k.lathe(8, 8, [[1.9, 0.75], [9.6, 0.75], [10, 1.2], [10.7, 1.9], [11, 4.4]], 'metal', m, 10);
      k.ring(8, 4.6, 8, 3.7, 0.36, m, 12); for (const a of [0, 2.094, 4.189]) k.rod([8, 4.6, 8], [8 + Math.sin(a) * 3.7, 4.6, 8 + Math.cos(a) * 3.7], 0.28, 'metal', m, 5, { hide: 12 });
      k.lathe(8, 8, [[11, 4.7], [11.5, 5.2], [12.4, 5.25], [13, 4.6], [13.3, 3]], 'leather', HIDE + v.colour, 16); k.ring(8, 11.2, 8, 5.05, 0.3, m, 14);
    },
    solid: () => [room(3, 0, 3, 13, 13, 13)],
  }),
  piece('bench', 'Bench', 'seats', {
    bits: { facing: 0, finish: 2 }, put: 'floor', seat: { y: 7.6, z: 8 }, cost: [['planks', 2], ['stick', 1]], also: 'seat pew long', hint: 'Put several end to end for a long table',
    joint: (v, link, id) => { let j = 0; for (const [x, bit] of [[1, 1], [-1, 2]] as const) { const n = beside(link, v.facing, x, 0, 0); if ((n & 255) === id && ((n >> 8) & 1) === (v.facing & 1) && ((n >> 8 >> 2) & 7) === v.finish) j |= bit; } return j; }, open: openly,
    build(k, _v, j) {
      const x0 = j & 2 ? 0 : 0.6, x1 = j & 1 ? 16 : 15.4;
      for (const [x, on] of [[2.4, !(j & 2)], [13.6, !(j & 1)]] as const) if (on) {
        k.board(x - 1, 0, 3.2, x + 1, 1.3, 12.8, { soft: 2 }); k.board(x - 0.6, 1.3, 5, x + 0.6, 6.4, 11, { grain: 1 }); k.board(x - 1, 5.3, 3.4, x + 1, 6.5, 12.6, { soft: 2 }); k.board(x < 8 ? x - 1.5 : x + 0.6, 2.9, 7.2, x < 8 ? x - 0.6 : x + 1.5, 4.1, 8.8);
      }
      k.board(x0 + (j & 2 ? 0 : 1.2), 2.9, 7.4, x1 - (j & 1 ? 0 : 1.2), 4.1, 8.6);
      for (const [a, b] of [[2.6, 6.1], [6.2, 9.8], [9.9, 13.4]] as const) k.board(x0, 6.5, a, x1, 7.7, b, { soft: 2, grain: 0 });
    },
    solid: () => [room(0, 0, 2.6, 16, 7.7, 13.4)],
  }),
  piece('rocking_chair', 'Rocking Chair', 'seats', {
    bits: WHOLE, put: 'floor', seat: { y: 8.2, z: 8.6 }, cost: [['planks', 3], ['stick', 3], ['wool', 1]], also: 'seat granny porch', hint: 'It rocks as long as somebody sits in it',
    build(k) {
      const rock = (z: number) => 0.45 + ((z - 7.6) / 8) ** 2 * 1.9;
      k.both((m) => {
        k.tube([-0.6, 2.2, 5.2, 8.2, 11.2, 14, 16.2].map((z): V3 => [m(3), rock(z), z]), 0.64, 'fine_wood', k.wood, 4);
        k.bar([m(3), 0.8, 12.6], [m(2.9), 11, 12.9], 1.2, 1.2, { thin: 0.85 }); k.bar([m(3), 0.8, 3.6], [m(3), 7, 3.2], 1.2, 1.2); k.bar([m(2.7), 11.2, 13.8], [m(2.7), 11.7, 2.4], 1.8, 0.8); k.board(m(2.6), 5.8, 3.6, m(3.5), 7.1, 12.6);
      });
      k.board(3.5, 5.8, 12.3, 12.5, 7.1, 13.2); k.board(2.2, 7, 2.8, 13.8, 7.7, 13.9, { soft: 2 }); k.pad(2.9, 7.5, 3.6, 13.1, 8.8, 13.4, 9);
      k.group(lean(0, -0.24, 7), () => {
        k.both((m) => k.board(m(2.4), 7.1, 2.4, m(3.7), 18.4, 3.6, { soft: 2 })); k.board(2.1, 17, 2.2, 13.9, 19.2, 3.7, { soft: 5 }); k.board(3.7, 9.4, 2.6, 12.3, 10.4, 3.4);
        for (const x of [5.2, 7.1, 8.9, 10.8]) k.board(x - 0.55, 10.4, 2.75, x + 0.55, 17, 3.25, { grain: 1 });
      });
    },
    solid: () => [room(2, 0, 1.4, 14, 8.6, 14), room(2, 8.6, 0, 14, 18, 3.6)],
  }),
  piece('pouf', 'Pouf', 'seats', {
    bits: { style: 0, colour: 5 }, styles: [['knitted', 'Knitted'], ['leather', 'Leather'], ['floor', 'Floor Cushion'], ['drum', 'Upholstered']], put: 'floor', seat: { y: 6.4, z: 8 }, cost: [['wool', 2]], also: 'ottoman footstool hassock cushion seat', hint: 'Use it to sit down', sound: 'cloth',
    build(k, v) {
      if (v.style === 2) { k.pad(1.4, 0, 1.4, 14.6, 3.6, 14.6, 14); k.ring(8, 3.55, 8, 0.6, 0.35, k.cloth, 8, 'weave'); return; }
      const tex = v.style === 1 ? 'leather' : v.style === 3 ? 'weave' : 'knit', dye = v.style === 1 ? HIDE + v.colour : k.cloth;
      if (v.style === 3) { feet(k, 4.2, 4.2, 11.8, 1.2); k.lathe(8, 8, [[1.2, 6], [1.6, 6.3], [5.9, 6.3], [6.6, 6]], tex, k.cloth, 18); k.lathe(8, 8, [[6.6, 6.35], [7.2, 6.2], [7.6, 4.6], [7.7, 2.4]], tex, k.cloth, 18); k.ring(8, 6.6, 8, 6.25, 0.3, BRASS, 18); return; }
      k.lathe(8, 8, [[0, 5], [0.9, 6.2], [2.6, 6.9], [4.4, 6.8], [6, 5.9], [6.9, 4.3], [7.2, 1.2]], tex, dye, 16); if (v.style === 1) { k.lathe(8, 8, [[7.1, 0.9], [7.5, 0.6]], tex, dye, 8); for (let i = 0; i < 8; i++) { const a = i * 0.7854; k.wire([[8 + Math.sin(a) * 5.05, 0.05, 8 + Math.cos(a) * 5.05], [8 + Math.sin(a) * 6.85, 2.6, 8 + Math.cos(a) * 6.85], [8 + Math.sin(a) * 6.75, 4.4, 8 + Math.cos(a) * 6.75], [8 + Math.sin(a) * 4.2, 7, 8 + Math.cos(a) * 4.2], [8 + Math.sin(a) * 0.9, 7.3, 8 + Math.cos(a) * 0.9]], 0.16, k.cloth, 4, 'leather'); } }
    },
    solid: (v) => [v.style === 2 ? room(1.4, 0, 1.4, 14.6, 3.6, 14.6) : room(1.8, 0, 1.8, 14.2, 7.2, 14.2)],
  }),
];
