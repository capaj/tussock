import { BRASS, CHROME, DYED, GLAZE, SOOT, STEEL } from '../../data/palette.ts';
import type { Extra, Kit } from '../joinery.ts';
import type { Link, V3 } from '../shapes.ts';
import { beside, piece, room, type Look, type Piece } from './piece.ts';
import { TOPS, slab } from './storage.ts';

/** Which pieces make one worktop: their ids are filled in when they are registered. */
export const WORKTOPS = new Set<number>();
/** 1 and 2: it goes on to the right and to the left. 4 and 8: it turns a corner here, towards a front on the left or on the right. */
function rowJoint(v: Look, link: Link): number {
  const at = (x: number, z: number) => { const n = beside(link, v.facing, x, 0, z); return WORKTOPS.has(n & 255) ? ((n >> 8) & 3) - v.facing + 4 & 3 : -1; };
  const front = at(0, 1), right = at(1, 0), left = at(-1, 0);
  return (right === 0 || right === 3 ? 1 : 0) | (left === 0 || left === 1 ? 2 : 0) | (front === 1 ? 4 : front === 3 ? 8 : 0);
}
const rowOpen = (j: number) => (j & 3) | (j & 12 ? 16 : 0);
const DEPTH = 13;

/** The cupboards under a worktop. */
function below(k: Kit, j: number, drawers: boolean) {
  const corner = j & 12; k.board(0, 0, 0, 16, 1.7, corner ? 16 : DEPTH - 1.6);
  if (corner) { k.board(0, 1.7, 0, 16, 14.4, 16, { grain: 1 }); return; }
  k.board(0.05, 1.7, 0, 15.95, 14.4, DEPTH - 0.4, { grain: 1 });
  if (drawers) { [[2, 5.9], [6.1, 10], [10.2, 14.2]].forEach(([a, b]) => k.drawer(0.4, a!, 15.6, b!, DEPTH, 'pull')); } else { k.drawer(0.4, 11.4, 15.6, 14.2, DEPTH, 'pull'); k.panel(0.4, 2, 7.9, 11.2, DEPTH + 0.05, 1.4); k.panel(8.1, 2, 15.6, 11.2, DEPTH + 0.05, 1.4); k.knob(7.2, 9.6, DEPTH, 0.45); k.knob(8.8, 9.6, DEPTH, 0.45); }
}
/** A tap that bends over. */
function tap(k: Kit, x: number, y: number, z: number, h = 3.4, out = 3, tint = CHROME) {
  k.lathe(x, z, [[y, 0.85], [y + 0.35, 0.6]], 'metal', tint, 8); k.wire([[x, y + 0.3, z], [x, y + h * 0.75, z], [x, y + h, z + out * 0.22], [x, y + h * 1.03, z + out * 0.6], [x, y + h * 0.86, z + out * 0.94], [x, y + h * 0.66, z + out]], 0.34, tint, 7);
  for (const d of [-1.7, 1.7]) { k.lathe(x + d, z, [[y, 0.55], [y + 0.7, 0.4], [y + 1, 0.5]], 'metal', tint, 7); k.rod([x + d - 0.75, y + 1.15, z], [x + d + 0.75, y + 1.15, z], 0.22, 'metal', tint, 5); k.rod([x + d, y + 1.15, z - 0.75], [x + d, y + 1.15, z + 0.75], 0.22, 'metal', tint, 5); }
}
/** What runs out of it. */
const jet = (k: Kit, x: number, y0: number, y1: number, z: number) => k.lathe(x, z, [[y0, 0.36], [y0 + (y1 - y0) * 0.5, 0.26], [y1, 0.32]], 'ice', GLAZE, 6);

export const KITCHEN: Piece[] = [
  piece('counter', 'Kitchen Counter', 'kitchen', {
    bits: { facing: 0, finish: 2, style: 5, on: 7 }, styles: TOPS, put: 'floor', room: 27, cost: [['planks', 6], ['copper_ingot', 1]], also: 'worktop cabinet island bar', hint: 'Holds 27 stacks. Several of them make one worktop, around corners too. Use it while sneaking to change doors for drawers', joint: rowJoint, open: rowOpen,
    build(k, v, j) { below(k, j, v.on); slab(k, v.style, 0, 14.4, 0, 16, 16, j & 12 ? 16 : DEPTH + 1.2); if (j & 12) { const m = j & 4 ? (x: number) => x : (x: number) => 16 - x; k.board(m(0), 1.7, 15.9, m(DEPTH), 14.4, 16); } },
    solid: (_v, j) => [room(0, 0, 0, 16, 16, j & 12 ? 16 : 14)],
  }),
  piece('sink', 'Kitchen Sink', 'kitchen', {
    bits: { facing: 0, finish: 2, style: 5, on: 7 }, styles: TOPS, put: 'floor', cost: [['planks', 5], ['iron_ingot', 2]], also: 'water tap basin wash', hint: 'Fills buckets and vials. Use it with an empty hand to turn the tap', joint: rowJoint, open: rowOpen,
    build(k, v, j) {
      const D = DEPTH, z1 = D + 1.2; k.board(0, 0, 0, 16, 1.7, D - 1.6); k.board(0.05, 1.7, 0, 15.95, 9.4, D - 0.4, { grain: 1 }); k.board(0.05, 9.4, 0, 1.6, 14.4, D - 0.4, { grain: 1 }); k.board(14.4, 9.4, 0, 15.95, 14.4, D - 0.4, { grain: 1 });
      k.panel(0.4, 2, 7.9, 9, D + 0.05, 1.4); k.panel(8.1, 2, 15.6, 9, D + 0.05, 1.4); k.knob(7.2, 7.6, D, 0.45); k.knob(8.8, 7.6, D, 0.45);
      slab(k, v.style, 0, 14.4, 0, 16, 16, 3.4); slab(k, v.style, 0, 14.4, 3.4, 1.8, 16, z1); slab(k, v.style, 14.2, 14.4, 3.4, 16, 16, z1);
      // a deep basin of white stoneware whose front one stands at
      const g = (a: number, b: number, c: number, d: number, e: number, f: number, soft = 5) => k.part(a, b, c, d, e, f, 'plaster', GLAZE, { soft }); g(1.7, 9.2, 12.2, 14.3, 15.7, D + 1.9, 8); g(1.7, 9.4, 3.3, 14.3, 10.3, 12.3, 2); g(1.7, 10.3, 3.3, 2.9, 15.7, 12.3); g(13.1, 10.3, 3.3, 14.3, 15.7, 12.3); g(2.9, 10.3, 3.3, 13.1, 15.7, 4.4);
      k.lathe(8, 8.2, [[10.3, 0.8], [10.42, 0.5]], 'metal', CHROME, 8); tap(k, 8, 16, 1.9, 4, 4.6); if (v.on) { jet(k, 8, 11.4, 18.6, 6.5); } k.part(2.9, v.on ? 11.6 : 10.9, 4.4, 13.1, v.on ? 11.9 : 11.2, 12.2, 'ice', 0, { fluid: true, hide: 0b111011 });
    },
    solid: () => [room(0, 0, 0, 16, 16, 14.6)],
  }),
  piece('stove', 'Range Cooker', 'kitchen', {
    bits: { facing: 0, on: 2, colour: 3 }, put: 'floor', cost: [['iron_ingot', 5], ['smoker', 1]], also: 'oven cooker furnace kitchen kiln', hint: 'Roasts food twice as fast as a kiln', sound: 'metal', light: (v) => (v.on ? 11 : 0), joint: rowJoint, open: rowOpen,
    build(k, v) {
      const e = GLAZE + v.colour, D = 13.2, m = (a: number, b: number, c: number, d: number, f: number, g: number, soft = 3) => k.part(a, b, c, d, f, g, 'plaster', e, { soft });
      for (const [x, z] of [[1.8, 2], [14.2, 2], [1.8, 11.8], [14.2, 11.8]] as const) k.lathe(x, z, [[0, 0.8], [1.6, 0.6]], 'metal', STEEL, 8);
      m(0.2, 1.5, 0.2, 15.8, 14.9, D - 0.8); k.metal(0, 14.9, 0, 16, 15.7, D + 0.6, STEEL, { soft: 3 }); m(0, 15.7, 0, 16, 18.4, 1.2, 4);
      // the oven, with a window to look in
      m(0.9, 5, D - 0.9, 3.3, 11.4, D); m(12.7, 5, D - 0.9, 15.1, 11.4, D); m(3.3, 5, D - 0.9, 12.7, 6.4, D); m(3.3, 10.2, D - 0.9, 12.7, 11.4, D); k.metal(3.3, 6.4, D - 0.9, 12.7, 10.2, D - 0.7, v.on ? BRASS : STEEL, v.on ? { glow: 3 } : {}); k.glass(3.3, 6.4, D - 0.5, 12.7, 10.2, D - 0.3, { hide: 0b101111 });
      m(0.9, 2, D - 0.9, 15.1, 4.7, D); k.pull(8, 3.4, D, 5, false, CHROME); k.pull(8, 11, D, 9, false, CHROME);
      for (const x of [2.4, 5.2, 8, 10.8, 13.6]) k.dial(x, 13.1, D - 0.8, [[0, 0.8], [0.9, 0.65]], undefined, STEEL, 9);
      for (const [x, z] of [[4.4, 4.2], [11.6, 4.2], [4.4, 9.6], [11.6, 9.6]] as const) { k.lathe(x, z, [[15.7, 2.3], [16, 2.2]], 'basalt', 6, 14); k.lathe(x, z, [[16, 1.3], [16.35, 1.1]], 'metal', v.on ? BRASS : STEEL, 10, v.on ? { glow: 2 } : {}); for (const a of [0, 1.571]) k.rod([x - Math.cos(a) * 2.5, 16.55, z - Math.sin(a) * 2.5], [x + Math.cos(a) * 2.5, 16.55, z + Math.sin(a) * 2.5], 0.22, 'metal', STEEL, 4, { hide: 0 }); }
      if (v.on) { k.lathe(4.4, 9.6, [[16.7, 1.9], [17.2, 2.2], [19.2, 2.2], [19.4, 2.4]], 'metal', 1, 14); k.lathe(4.4, 9.6, [[19.4, 2.3], [19.9, 1.6], [20.1, 0.5], [20.7, 0.55]], 'metal', 1, 12); k.rod([6.5, 18.6, 9.6], [10, 18.9, 10.4], 0.3, 'metal', STEEL, 6); }
    },
    solid: () => [room(0, 0, 0, 16, 16, 13.8), room(0, 16, 0, 16, 18.4, 1.2)],
  }),
  piece('icebox', 'Icebox', 'kitchen', {
    bits: { facing: 0, colour: 4 }, put: 'floor', tall: true, room: 27, cost: [['iron_ingot', 5], ['ice', 1], ['planks', 2]], also: 'fridge refrigerator freezer kitchen larder', hint: 'Two blocks high. Holds 27 stacks of food, or of anything else', sound: 'metal',
    build(k, v) {
      const e = GLAZE + v.colour, m = (a: number, b: number, c: number, d: number, f: number, g: number, soft: number, o = {}) => k.part(a, b, c, d, f, g, 'plaster', e, { soft, ...o });
      if (!v.up) { k.metal(1.2, 0, 1.4, 14.8, 1.4, 11.4, STEEL); m(0.6, 1.4, 0.6, 15.4, 16, 11.6, 3); m(0.6, 1.8, 11.8, 15.4, 16, 13.8, 7); k.pull(13.6, 13, 13.8, 4.4, true, CHROME); k.metal(0.9, 5.4, 13.7, 15.1, 5.8, 13.95, CHROME, { soft: 1 }); } else {
        m(0.6, 0, 0.6, 15.4, 14, 11.6, 3); m(0.6, 0, 11.8, 15.4, 3.6, 13.8, 5); m(0.6, 4, 11.8, 15.4, 13.6, 13.8, 7);
        m(0.6, 14, 0.6, 15.4, 15.4, 11.6, 3, { taper: [0.9, 0.86], hide: 8 }); m(0.6, 13.6, 11.8, 15.4, 14.6, 13.8, 3, { taper: [0.93, 0.6], hide: 8 }); // rounded shoulders
        k.pull(13.6, 6.6, 13.8, 3, true, CHROME); k.metal(4.6, 10.6, 13.7, 11.4, 11.7, 14.05, CHROME, { soft: 4 }); k.metal(0.9, 3.7, 11.6, 15.1, 3.9, 12.8, STEEL);
        k.part(3.2, 5.4, 13.75, 5.6, 8, 13.95, 'plaster', 43); k.part(6.2, 6.4, 13.75, 7.8, 7.7, 13.95, 'plaster', DYED + 1); // a list and a picture on the door
      }
    },
    solid: () => [room(0.4, 0, 0.4, 15.6, 16, 14)],
  }),
  piece('tub', 'Bathtub', 'kitchen', {
    // the tap is at the near end, the high back at the far one, where somebody leans
    bits: { facing: 0, on: 2, colour: 5 }, twin: 'tub', put: 'floor', seat: { y: 4.6, z: 6.4, far: true }, cost: [['iron_ingot', 6], ['copper_ingot', 2]], also: 'bath bathroom wash water', hint: 'Two blocks long. Use it to get in, and use the tap to let the water in or out', sound: 'metal',
    build(k, v) {
      const far = v.up, out = GLAZE + v.colour, N = 8, top = 11.4, m = far ? 0 : 1.6;
      // half of it, with the round end at the back: how wide and how high it is on its way up, outside and inside, and where the middle of the round end is
      const at = (i: number, r: number, y: number, c: number, up = 0): V3 => { const a = ((i - 1) * Math.PI) / N; return i < 1 ? [8 + r, y, 16] : i > N + 1 ? [8 - r, y, 16] : [8 + r * Math.cos(a), y + (far ? up * Math.sin(a) ** 2 : 0), c - r * Math.sin(a)]; };
      const rows = (steps: readonly (readonly [number, number, number])[], tint: number, hollow: boolean) => {
        for (let j = 1; j < steps.length; j++) for (let i = 0; i <= N + 1; i++) {
          const [r0, y0, c0] = steps[j - 1]!, [r1, y1, c1] = steps[j]!, up = j === steps.length - 1 ? 1.7 : 0, a = at(i, r0, y0, c0), b = at(i + 1, r0, y0, c0), c = at(i + 1, r1, y1, c1, up), d = at(i, r1, y1, c1, up), turn = i && i <= N ? 90 / N : 1;
          k.facet(...(hollow ? [b, a, d, c] as const : [a, b, c, d] as const), 'plaster', tint, { bend: hollow ? -turn : turn, swell: 6, cut: 40 + i * 5 + j });
        }
      };
      const floor = (r: number, y: number, c: number, tex: string, tint: number, o: Extra = {}) => { for (let i = 1; i <= N; i += 2) k.facet([8, y, c], at(i, r, y, c), at(i + 1, r, y, c), at(i + 2, r, y, c), tex, tint, o); k.facet([8 - r, y, 16], [8 + r, y, 16], [8 + r, y, c], [8 - r, y, c], tex, tint, o); };
      const half = () => {
        rows([[3.4, 2.5, 8.6 + m], [4.9, 4.4, 7.9 + m], [6.3, top, 7.2 + m]], out, false); rows([[3.3, 3.7, 8.5 + m], [4.5, 5.2, 7.9 + m], [5.75, top, 7.2 + m]], GLAZE, true); floor(3.32, 3.72, 8.5 + m, 'plaster', GLAZE); k.part(4.6, 2.4, 7 + m, 11.4, 2.9, 16, 'plaster', out, { hide: 4 });
        k.tube(Array.from({ length: N + 3 }, (_, i) => { const p = at(i, 6.1, top, 7.2 + m, 1.7); return [p[0], p[1] + 0.1, p[2]] as V3; }), 0.82, 'plaster', GLAZE, 8);
        for (const s of [-1, 1]) { k.wire([[8 + s * 3.4, 3, 8.4 + m], [8 + s * 4.7, 2.8, 7.4 + m], [8 + s * 4.5, 1.6, 7 + m], [8 + s * 5, 0.7, 6.5 + m]], 0.62, BRASS, 7); k.lathe(8 + s * 5, 6.5 + m, [[0, 0.7], [0.5, 1], [1.1, 0.7]], 'metal', BRASS, 8); }
        if (v.on) floor(5.42, 9.7, 7.3 + m, 'ice', 0, { fluid: true });
      };
      if (far) half(); else k.group([-1, 0, 0, 16, 0, 1, 0, 0, 0, 0, -1, 16], half);
      if (!far) { k.wire([[8, 0, 15.3], [8, 14.4, 15.3], [8, 15.6, 14.6], [8, 15.7, 13.2], [8, 14.7, 12.2]], 0.42, BRASS, 8); for (const d of [-2, 2]) { k.rod([8, 13.4, 15.3], [8 + d, 13.4, 15.3], 0.3, 'metal', BRASS, 6); k.lathe(8 + d, 15.3, [[13.2, 0.5], [14.1, 0.4], [14.3, 0.85], [14.7, 0.85]], 'metal', BRASS, 8); } }
    },
    solid: (v) => [room(1, 0, 0, 15, 4.4, 16), room(0.6, 4.4, 0, 3, 11.8, 16), room(13, 4.4, 0, 15.4, 11.8, 16), v.up ? room(3, 4.4, 0, 13, 13, 3.6) : room(3, 4.4, 12, 13, 12, 15.4)],
    pick: () => [room(0.6, 0, 0, 15.4, 12.6, 16)],
  }),
  piece('washbasin', 'Washbasin', 'kitchen', {
    bits: { facing: 0, on: 2, colour: 3 }, put: 'floor', cost: [['clay_lump', 4], ['copper_ingot', 1]], also: 'sink bathroom water tap pedestal', hint: 'Fills buckets and vials. Use it with an empty hand to turn the tap', sound: 'stone',
    build(k, v) {
      const t = GLAZE + v.colour; k.lathe(8, 5.6, [[0, 3], [0.8, 2.9], [1.6, 2.1], [6, 1.7], [9.4, 2.2], [10.4, 3]], 'plaster', t, 14);
      k.lathe(8, 6.6, [[9.8, 2.8], [11.2, 4.9], [13, 6.4], [14.3, 6.7]], 'plaster', t, 20, { flat: 0.86, hide: 4 }); k.lathe(8, 6.6, [[10.7, 1.2], [11.2, 3.2], [12.5, 5], [14.35, 5.9]], 'plaster', GLAZE, 20, { flat: 0.84, inside: true }); k.lathe(8, 6.6, [[10.6, 1.2], [10.8, 1.1]], 'metal', CHROME, 10, { flat: 0.84 }); k.lathe(8, 6.6, [[10.7, 0.7], [10.86, 0.7]], 'stone', SOOT, 8, { flat: 0.84 });
      k.tube(Array.from({ length: 20 }, (_, i): V3 => [8 + Math.sin(i * 0.31416) * 6.3, 14.35, 6.6 + Math.cos(i * 0.31416) * 5.35]), 0.45, 'plaster', GLAZE, 6, { closed: true });
      k.part(3.4, 13.2, 0, 12.6, 15.1, 2.4, 'plaster', t, { soft: 5 }); tap(k, 8, 15, 1.4, 2.4, 3); if (v.on) { jet(k, 8, 12, 16.5, 4.4); k.lathe(8, 6.6, [[12.1, 4.4], [12.7, 5]], 'ice', 0, 16, { flat: 0.84, fluid: true, hide: 9 }); }
    },
    solid: () => [room(1.6, 10, 0, 14.4, 15, 12.4), room(5, 0, 3, 11, 10, 8.6)],
  }),
  piece('toilet', 'Privy', 'kitchen', {
    bits: { facing: 0, finish: 2, colour: 5 }, put: 'floor', seat: { y: 7.6, z: 9.4 }, cost: [['clay_lump', 4], ['planks', 1], ['copper_ingot', 1]], also: 'toilet loo wc bathroom water closet', hint: 'Use it to sit down', sound: 'stone',
    build(k, v) {
      const t = GLAZE + v.colour; k.lathe(8, 8.4, [[0, 3.4], [0.8, 3.3], [2.4, 2.4], [4.2, 2.8], [6, 4.4], [6.9, 4.7]], 'plaster', t, 16, { flat: 1.18, hide: 4 });
      k.tube(Array.from({ length: 16 }, (_, i): V3 => [8 + Math.sin(i * 0.3927) * 3.95, 7.2, 8.4 + Math.cos(i * 0.3927) * 4.6]), 1, 'fine_wood', k.wood, 8, { closed: true, flat: 0.62 }); k.lathe(8, 8.4, [[2.9, 1.4], [4, 2.5], [6.9, 3.7]], 'plaster', GLAZE, 16, { flat: 1.18, inside: true }); k.lathe(8, 8.4, [[2.7, 1.5], [2.9, 1.5]], 'plaster', GLAZE, 12, { flat: 1.18 }); k.lathe(8, 8.4, [[4, 2.6], [4.4, 2.6]], 'ice', 0, 12, { flat: 1.18, fluid: true, hide: 9 });
      k.part(6, 0, 0.4, 10, 6.6, 4.4, 'plaster', t, { soft: 4 }); k.part(2.8, 6.6, 0.2, 13.2, 13.6, 4, 'plaster', t, { soft: 6 }); k.part(2.4, 13.5, 0, 13.6, 14.5, 4.4, 'plaster', t, { soft: 7 }); k.lathe(4.6, 2.2, [[14.5, 0.9], [14.9, 0.75]], 'metal', BRASS, 10);
      // the lid leans against the cistern
      k.group([1, 0, 0, 0, 0, 1, 0, 0, 0, -0.1, 1, 1], () => k.board(3.9, 7.9, 3.4, 12.1, 13.2, 4.1, { soft: 9, grain: 1 }));
    },
    solid: () => [room(3.4, 0, 2, 12.6, 7.8, 13.6), room(2.6, 0, 0, 13.4, 14.6, 4.2)],
  }),
  piece('towel_rail', 'Towel Rail', 'kitchen', {
    bits: { facing: 0, style: 2, colour: 5 }, styles: [['brass', 'Brass'], ['steel', 'Steel'], ['chrome', 'Chrome']], put: 'wall', cost: [['copper_ingot', 1], ['wool', 1]], also: 'bathroom', hint: 'With a fresh towel on it', sound: 'metal',
    build(k, v) {
      const m = [BRASS, STEEL, CHROME][v.style] ?? BRASS; k.both((s) => { k.dial(s(1.6), 12, 0, [[0, 0.95], [0.7, 0.95], [1, 0.75]], undefined, m); k.rod([s(1.6), 12, 0], [s(1.6), 12, 2.4], 0.34, 'metal', m, 7, { hide: 8 }); }); k.rod([0.9, 12, 2.3], [15.1, 12, 2.3], 0.36, 'metal', m, 8);
      k.part(3.4, 4, 2.65, 11.4, 12.5, 3.15, 'knit', k.cloth, { soft: 5 }); k.part(3.4, 6.2, 1.45, 11.4, 12.5, 1.95, 'knit', k.cloth, { soft: 5 }); k.part(3.4, 12.2, 1.6, 11.4, 12.65, 3, 'knit', k.cloth, { soft: 5 }); for (const y of [4.9, 6]) k.part(3.35, y, 2.7, 11.45, y + 0.5, 3.25, 'weave', v.colour ? DYED : DYED + 5, { soft: 1 });
    },
    solid: () => [room(1, 11.4, 0, 15, 12.6, 3)], pick: () => [room(1, 4, 0, 15, 12.8, 3.4)],
  }),
];
