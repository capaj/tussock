import { BRASS, CHROME, CLAY, CLEAR, DYED, FINISH, GLAZE, GOLD, STEEL, WAX } from '../../data/palette.ts';
import type { Kit } from '../joinery.ts';
import type { V3 } from '../shapes.ts';
import { piece, room, type Piece } from './piece.ts';

/** Cloth stretched over a frame, bright from inside when the lamp is on. */
function shade(k: Kit, x: number, y0: number, y1: number, z: number, r0: number, r1: number, on: boolean, tint = k.cloth, n = 18, tex = 'weave') {
  const o = on ? { glow: 7 } : {}; k.lathe(x, z, [[y0, r0], [y1, r1]], tex, tint, n, { hide: 12, ...o }); k.lathe(x, z, [[y0, r0 - 0.12], [y1, r1 - 0.12]], tex, DYED, n, { hide: 12, inside: true, ...o });
  for (const [y, r] of [[y0, r0], [y1, r1]] as const) k.ring(x, y, z, r, 0.17, BRASS, n);
}
/** The bulb in the middle. */
const bulb = (k: Kit, x: number, y: number, z: number, on: boolean, r = 0.8) => { k.lathe(x, z, [[y - 0.9, 0.42], [y, 0.42]], 'metal', BRASS, 7); k.lathe(x, z, [[y, 0.45], [y + r * 0.7, r], [y + r * 1.6, r * 0.8], [y + r * 2.1, r * 0.2]], on ? 'crystal' : 'plaster', on ? 0 : GLAZE, 9, on ? { glow: 3 } : {}); };
/** A flame that stands still but flickers. */
export const flame = (k: Kit, x: number, y: number, z: number, h = 1.7) => k.lathe(x, z, [[y, 0.12], [y + h * 0.3, 0.38], [y + h * 0.6, 0.26], [y + h, 0.03]], 'crystal', 0, 6, { glow: 3 });
/** A candle with its flame, if it burns. */
export function candle(k: Kit, x: number, y: number, z: number, h: number, on: boolean, tint = WAX, r = 0.62) {
  k.lathe(x, z, [[y, r], [y + h - 0.15, r * 0.97], [y + h, r * 0.8]], 'plaster', tint, 9, on ? { glow: 0 } : {}); k.lathe(x, z, [[y + h, 0.1], [y + h + 0.5, 0.08]], 'basalt', 6, 4); if (on) flame(k, x, y + h + 0.35, z, 1.8);
}
/** How one to four candles stand on their plate: across, deep, and how tall. */
const STANDS = [[[8, 8, 6]], [[6.3, 8.6, 6.4], [9.8, 7.4, 4.2]], [[6.2, 6.8, 6.8], [9.9, 7.2, 4.6], [7.8, 10.2, 3.2]], [[6, 6.4, 7], [9.9, 6.2, 5.2], [6.4, 10, 4.2], [10.2, 9.8, 2.9]]] as const;
/** The six arms of a chandelier. */
const arm = (i: number) => i * 1.0472 + 0.26;
/** The feet of the flames on a plate of candles, or on a chandelier. */
export const wicks = (v: { more: number } | null): V3[] => (v ? STANDS[v.more]!.map(([x, z, h]): V3 => [x, h + 0.75, z]) : Array.from({ length: 6 }, (_, i): V3 => [8 + Math.sin(arm(i)) * 6.2, 9.25, 8 + Math.cos(arm(i)) * 6.2]));
/** Where the bulbs of fairy lights hang. */
export const bulbs = (): V3[] => Array.from({ length: 6 }, (_, i): V3 => { const x = 1.4 + i * 2.64, t = (x % 8) / 8; return [x, 13.8 - 10.4 * t * (1 - t), 0.9]; });
const METALS = [['brass', 'Brass'], ['steel', 'Steel'], ['chrome', 'Chrome'], ['gold', 'Gilded']] as const, METAL = [BRASS, STEEL, CHROME, GOLD];
const lit = (n: number) => (v: { on: boolean }) => (v.on ? n : 0);

export const LAMPS: Piece[] = [
  piece('table_lamp', 'Table Lamp', 'lamps', {
    bits: { on: 0, style: 1, colour: 5 }, styles: [['brass', 'Brass'], ['porcelain', 'Porcelain'], ['clay', 'Clay'], ['walnut', 'Walnut']], fresh: 1, put: 'floor', small: true, light: lit(14), cost: [['copper_ingot', 1], ['wool', 1], ['torch', 1]], also: 'light bedside desk', hint: 'Stands on tables, too. Use it to switch it on and off', sound: 'metal',
    build(k, v) {
      if (v.style === 0) { k.lathe(8, 8, [[0, 2.7], [0.5, 2.6], [0.9, 1.5], [1.4, 0.6], [4.4, 0.5], [4.9, 0.95], [5.5, 0.5], [8, 0.45]], 'metal', BRASS, 14); } else if (v.style === 3) k.lathe(8, 8, [[0, 2.4], [0.7, 2.4], [1.1, 1.3], [1.7, 1.75], [2.6, 1.5], [3.2, 0.8], [5.6, 1.25], [7, 0.7], [8, 0.6]], 'fine_wood', FINISH + 4, 12); else {
        const t = v.style === 1 ? GLAZE : CLAY; k.lathe(8, 8, [[0, 1.8], [0.5, 1.75]], 'fine_wood', FINISH + 4, 14); k.lathe(8, 8, v.style === 1 ? [[0.5, 1.5], [1.6, 2.4], [3.4, 2.9], [5, 2.5], [6.2, 1.4], [6.9, 1]] : [[0.5, 2.1], [1.8, 3.1], [3, 3.2], [4.4, 2.3], [5.6, 1.1], [6.9, 0.8]], 'plaster', t, 16); k.lathe(8, 8, [[6.9, 0.9], [7.3, 0.5], [8, 0.4]], 'metal', BRASS, 8);
        if (v.style === 1) { k.ring(8, 2.2, 8, 2.62, 0.16, GLAZE + 6, 16, 'plaster'); k.ring(8, 5, 8, 2.52, 0.16, GLAZE + 6, 16, 'plaster'); }
      }
      bulb(k, 8, 8.8, 8, v.on); shade(k, 8, 7.6, 13.6, 8, 4.7, 3, v.on); k.lathe(8, 8, [[13.4, 0.2], [13.9, 0.35], [14.4, 0.2]], 'metal', BRASS, 6); for (const a of [0, 2.094, 4.189]) k.rod([8, 13.4, 8], [8 + Math.sin(a) * 3, 13.5, 8 + Math.cos(a) * 3], 0.12, 'metal', BRASS, 4, { hide: 12 });
    },
    solid: () => [room(4.6, 0, 4.6, 11.4, 13.6, 11.4)], pick: () => [room(4, 0, 4, 12, 14, 12)],
  }),
  piece('floor_lamp', 'Floor Lamp', 'lamps', {
    bits: { on: 0, style: 1, colour: 5 }, styles: [['brass', 'Brass'], ['steel', 'Steel'], ['chrome', 'Chrome'], ['tripod', 'Tripod']], fresh: 1, put: 'floor', tall: true, light: (v) => (v.on ? (v.up ? 14 : 9) : 0), cost: [['copper_ingot', 2], ['wool', 1], ['torch', 1]], also: 'standing light reading', hint: 'Two blocks high. Use it to switch it on and off', sound: 'metal',
    build(k, v) {
      const m = METAL[v.style] ?? BRASS, tripod = v.style === 3;
      if (!v.up) { if (tripod) for (const a of [0.52, 2.62, 4.71]) k.rod([8 + Math.sin(a) * 6.4, 0, 8 + Math.cos(a) * 6.4], [8 + Math.sin(a) * 2.2, 16, 8 + Math.cos(a) * 2.2], 0.62, 'fine_wood', FINISH + 4, 8, { hide: 12 }); else k.lathe(8, 8, [[0, 4.2], [0.6, 4.1], [1, 3], [1.5, 1], [2.2, 0.55], [16, 0.5]], 'metal', m, 18, { hide: 0 }); } else {
        if (tripod) { for (const a of [0.52, 2.62, 4.71]) k.rod([8 + Math.sin(a) * 2.2, 0, 8 + Math.cos(a) * 2.2], [8 + Math.sin(a) * 1.2, 3.6, 8 + Math.cos(a) * 1.2], 0.62, 'fine_wood', FINISH + 4, 8, { hide: 12 }); k.lathe(8, 8, [[3.2, 1.9], [4, 1.8], [4.4, 0.6], [6, 0.5]], 'metal', BRASS, 12); } else k.lathe(8, 8, [[0, 0.5], [3.6, 0.5], [4, 0.95], [4.5, 0.5], [6.2, 0.45]], 'metal', m, 10);
        bulb(k, 8, 7.2, 8, v.on, 0.95); shade(k, 8, 5.4, 13.4, 8, 6.3, 4.4, v.on, k.cloth, 20); for (const a of [0, 2.094, 4.189]) k.rod([8, 13.2, 8], [8 + Math.sin(a) * 4.4, 13.3, 8 + Math.cos(a) * 4.4], 0.13, 'metal', m, 4, { hide: 12 }); k.lathe(8, 8, [[9, 0.14], [13.4, 0.14], [13.8, 0.4], [14.3, 0.15]], 'metal', m, 6);
        k.rod([10.6, 5.4, 9], [10.6, 1.8, 9], 0.09, 'metal', m, 4, { hide: 12 }); k.lathe(10.6, 9, [[1.3, 0.12], [1.6, 0.3], [1.9, 0.12]], 'metal', m, 6);
      }
    },
    solid: (v) => [v.up ? room(3, 5, 3, 13, 13.6, 13) : room(5, 0, 5, 11, 16, 11)], pick: (v) => [v.up ? room(2, 0, 2, 14, 14, 14) : room(4, 0, 4, 12, 16, 12)],
  }),
  piece('wall_lamp', 'Wall Lamp', 'lamps', {
    bits: { facing: 0, on: 2, style: 3, colour: 5 }, styles: METALS, fresh: 4, put: 'wall', light: lit(13), cost: [['copper_ingot', 1], ['wool', 1], ['torch', 1]], also: 'sconce light', hint: 'Use it to switch it on and off', sound: 'metal',
    build(k, v) {
      const m = METAL[v.style]!; k.dial(8, 6.6, 0, [[0, 1.9], [0.35, 1.8], [0.7, 1.1], [1.1, 0.5]], 'metal', m, 14, { flat: 1.4 }); k.wire([[8, 6.2, 0.6], [8, 5.6, 2.2], [8, 5.7, 3.8], [8, 6.7, 4.8], [8, 7.8, 5]], 0.32, m, 7); k.lathe(8, 5, [[7.4, 0.9], [7.9, 1], [8.2, 0.5]], 'metal', m, 9);
      bulb(k, 8, 9, 5, v.on, 0.7); shade(k, 8, 8.2, 13.2, 5, 3.9, 2.5, v.on, k.cloth, 16); for (const a of [0, 2.094, 4.189]) k.rod([8, 13, 5], [8 + Math.sin(a) * 2.5, 13.1, 5 + Math.cos(a) * 2.5], 0.12, 'metal', m, 4, { hide: 12 });
    },
    solid: () => [], pick: () => [room(4, 4.6, 0, 12, 13.6, 9)],
  }),
  piece('pendant', 'Hanging Lamp', 'lamps', {
    bits: { on: 0, style: 1, colour: 5 }, styles: [['enamel', 'Enamel'], ['drum', 'Cloth'], ['globe', 'Glass'], ['basket', 'Wicker']], fresh: 1, put: 'ceiling', light: lit(15), cost: [['copper_ingot', 1], ['twine', 1], ['torch', 1]], also: 'pendant ceiling light kitchen dining', hint: 'Hang several below each other for a longer cord. Use it to switch it on and off', sound: 'metal',
    // with another one below it, all that is left of it is the cord
    joint: (_v, link, id) => ((link(0, -1, 0) & 255) === id ? 1 : 0) | ((link(0, 1, 0) & 255) === id ? 2 : 0),
    build(k, v, j) {
      const cord = (y: number) => k.lathe(8, 8, [[y, 0.17], [16, 0.17]], 'weave', DYED + 7, 5, { hide: 12 }); if (!(j & 2)) k.lathe(8, 8, [[14.9, 0.6], [15.5, 1.5], [16, 1.6]], 'metal', v.style ? BRASS : STEEL, 12); if (j & 1) { cord(0); return; }
      cord(10); const tint = v.colour;
      if (v.style === 0) { k.lathe(8, 8, [[3.4, 6.2], [4, 5.9], [6, 4.2], [7.6, 1.8], [8.4, 1.2], [9.4, 1.1]], 'plaster', GLAZE + tint, 20, { hide: 8 }); k.lathe(8, 8, [[3.4, 6.05], [4, 5.75], [6, 4.05], [7.5, 1.6]], 'plaster', GLAZE, 20, { inside: true, ...(v.on ? { glow: 7 } : {}), hide: 12 }); k.ring(8, 3.45, 8, 6.15, 0.2, STEEL, 20); k.lathe(8, 8, [[9.4, 0.8], [10.4, 0.6], [10.8, 0.2]], 'metal', BRASS, 8); bulb(k, 8, 4.4, 8, v.on, 0.95); } else if (v.style === 1) { shade(k, 8, 3, 8.6, 8, 5.8, 5.4, v.on, k.cloth, 20); bulb(k, 8, 5, 8, v.on, 0.95); for (const a of [0, 2.094, 4.189]) k.rod([8, 8.8, 8], [8 + Math.sin(a) * 5.4, 8.6, 8 + Math.cos(a) * 5.4], 0.13, 'metal', BRASS, 4, { hide: 12 }); k.lathe(8, 8, [[7, 0.45], [10.2, 0.3]], 'metal', BRASS, 7); } else if (v.style === 2) {
        k.lathe(8, 8, [[2.2, 1.6], [2.8, 2.9], [4.2, 4], [5.8, 4.2], [7.2, 3.5], [8.2, 2.1], [8.6, 1.5]], 'plaster', GLAZE + tint, 18, v.on ? { glow: 7 } : {}); k.lathe(8, 8, [[8.5, 1.7], [9.3, 1.6], [9.8, 0.8], [10.4, 0.5]], 'metal', BRASS, 12);
      } else { k.lathe(8, 8, [[2.6, 5], [4, 5.8], [5.6, 5.4], [7.4, 3.9], [8.8, 1.8], [9.4, 1]], 'wicker', tint ? DYED + tint : 44, 18, { hide: 12, ...(v.on ? { glow: 7 } : {}) }); k.lathe(8, 8, [[2.6, 4.85], [4, 5.65], [5.6, 5.25], [7.4, 3.75], [8.8, 1.65]], 'wicker', 44, 18, { inside: true, hide: 12, ...(v.on ? { glow: 7 } : {}) }); k.ring(8, 2.6, 8, 4.95, 0.3, 44, 18, 'wicker'); bulb(k, 8, 4.6, 8, v.on, 0.95); k.lathe(8, 8, [[5.4, 0.3], [10.2, 0.2]], 'metal', BRASS, 6); }
    },
    solid: () => [], pick: (_v, j) => [j & 1 ? room(6.5, 0, 6.5, 9.5, 16, 9.5) : room(2, 2, 2, 14, 11, 14), room(6.5, 11, 6.5, 9.5, 16, 9.5)],
  }),
  piece('chandelier', 'Chandelier', 'lamps', {
    bits: { on: 0, style: 1, more: [3, 1] }, styles: METALS, fresh: 1, put: 'ceiling', light: lit(15), cost: [['copper_ingot', 4], ['crystal_shard', 2], ['torch', 3]], also: 'ceiling light candles crystal hall ballroom', hint: 'Six candles and a shower of crystal. Use it to light it or put it out', sound: 'metal',
    joint: (_v, link, id) => ((link(0, -1, 0) & 255) === id ? 1 : 0) | ((link(0, 1, 0) & 255) === id ? 2 : 0),
    build(k, v, j) {
      const m = METAL[v.style]!, links = (y0: number) => { for (let y = y0, i = 0; y < 16; y += 1.3, i++) { const a = i % 2 * 1.571, s = Math.sin(a) * 0.32, c = Math.cos(a) * 0.32; k.wire([[8 - c, y + 0.25, 8 - s], [8 - c, y + 1.15, 8 - s], [8 + c, y + 1.15, 8 + s], [8 + c, y + 0.25, 8 + s], [8 - c, y + 0.25, 8 - s]], 0.12, m, 4); } };
      if (!(j & 2)) k.lathe(8, 8, [[15.2, 0.8], [15.6, 1.8], [16, 1.9]], 'metal', m, 14); if (j & 1) { links(0); return; } links(12.4);
      k.lathe(8, 8, [[2.2, 0.15], [2.6, 0.7], [3.2, 0.5], [3.8, 1.5], [4.6, 1.9], [5.4, 1], [6, 0.6], [8.6, 0.55], [9.2, 1.3], [10, 0.9], [11, 0.5], [12, 0.7], [12.6, 0.3]], 'metal', m, 12);
      const drop = (x: number, y: number, z: number, s = 1) => k.lathe(x, z, [[y - 1.5 * s, 0.04], [y - 0.9 * s, 0.34 * s], [y - 0.3 * s, 0.2 * s], [y, 0.06]], 'ice', CLEAR, 6, { hide: 12 });
      for (let i = 0; i < 6; i++) {
        const a = arm(i), s = Math.sin(a), c = Math.cos(a), p = (r: number, y: number): V3 => [8 + s * r, y, 8 + c * r];
        k.wire([p(1.2, 4.6), p(2.8, 3.4), p(4.6, 3.3), p(5.9, 4.4), p(6.2, 5.6)], 0.26, m, 6); const [x, , z] = p(6.2, 0); k.lathe(x, z, [[5.4, 0.35], [5.8, 1.15], [6.1, 1.2], [6.2, 0.6], [6.7, 0.65]], 'metal', m, 10); candle(k, x, 6.3, z, 2.6, v.on, WAX, 0.46);
        drop(x, 5.5, z); const [u, , w] = p(3.7, 0); drop(u, 3.3, w, 0.85); const b = a + 0.5236, q = (r: number, y: number): V3 => [8 + Math.sin(b) * r, y, 8 + Math.cos(b) * r]; k.wire([[x, 6, z], q(5.1, 4.5), p(6.2, 0).map((_, n) => [8 + Math.sin(a + 1.0472) * 6.2, 6, 8 + Math.cos(a + 1.0472) * 6.2][n]!) as V3], 0.09, m, 4); const [f, , g] = q(5.1, 0); drop(f, 4.5, g, 0.8);
        k.wire([p(0.7, 11.6), p(2.6, 8.4), p(5.6, 6.8)], 0.08, m, 4); drop(...p(2.6, 8.4), 0.7);
      }
      drop(8, 2.3, 8, 1.3);
    },
    solid: () => [], pick: (_v, j) => [j & 1 ? room(6.5, 0, 6.5, 9.5, 16, 9.5) : room(1, 1, 1, 15, 11, 15), room(6.5, 11, 6.5, 9.5, 16, 9.5)],
  }),
  piece('candles', 'Candle', 'lamps', {
    bits: { on: 0, more: [1, 2], colour: 5 }, fresh: 1, put: 'floor', small: true, light: (v) => (v.on ? 5 + v.more * 3 : 0), cost: [['honeycomb', 1], ['twine', 1]], makes: 2, also: 'light wax romantic', hint: 'Up to four of them on one plate. Use it to light them or put them out', sound: 'cloth',
    drops: (v) => (v.more ? [['$self', v.more]] : []),
    build(k, v) {
      const n = v.more + 1, at = STANDS[v.more]!;
      k.lathe(8, 8, [[0, 2 + n * 0.55], [0.3, 2.7 + n * 0.6], [0.6, 2.9 + n * 0.6]], 'metal', BRASS, 16); if (n === 1) { k.ring(11.6, 0.8, 8, 0.9, 0.2, BRASS, 8); k.lathe(8, 8, [[0.5, 1.2], [1.6, 0.95]], 'metal', BRASS, 10); }
      for (const [x, z, h] of at) candle(k, x!, 0.4, z!, h!, v.on, v.colour ? DYED + v.colour : WAX, 0.95);
    },
    solid: (v) => [room(4, 0, 4, 12, [6.8, 7, 7.4, 7.6][v.more]!, 12)], pick: (v) => [room(4, 0, 4, 12, [8, 8.4, 8.8, 9][v.more]!, 12)],
  }),
  piece('paper_lantern', 'Paper Lantern', 'lamps', {
    bits: { on: 0, style: 1, colour: 5 }, styles: [['round', 'Round'], ['long', 'Long']], fresh: 1, put: 'ceiling', light: lit(13), cost: [['paper', 2], ['stick', 1], ['torch', 1]], also: 'light festival ceiling', hint: 'Hang several below each other for a longer cord. Use it to switch it on and off', sound: 'cloth',
    joint: (_v, link, id) => ((link(0, -1, 0) & 255) === id ? 1 : 0),
    build(k, v, j) {
      k.lathe(8, 8, [[j ? 0 : 11, 0.14], [16, 0.14]], 'weave', DYED + 7, 4, { hide: 12 }); if (j) return; const long = v.style === 1, n = 9, y0 = long ? 0.8 : 1.6, h = long ? 11 : 10, o = v.on ? { glow: 7 } : {};
      const r = (i: number) => (long ? 3.4 + Math.sin((i / n) * Math.PI) * 0.9 : Math.sqrt(Math.max(0.09, 1 - ((i / n) * 2 - 1) ** 2)) * 5.4 + 0.5); k.lathe(8, 8, Array.from({ length: n + 1 }, (_, i) => [y0 + (i / n) * h, r(i)] as const), 'wool', k.cloth, 18, { hide: 12, ...o }); for (let i = 1; i < n; i++) k.ring(8, y0 + (i / n) * h, 8, r(i) + 0.04, 0.09, k.cloth, 18, 'weave');
      for (const y of [y0 - 0.1, y0 + h]) k.lathe(8, 8, [[y, r(0) + 0.1], [y + 0.45, r(0) + 0.1]], 'fine_wood', FINISH + 7, 14);
    },
    solid: () => [], pick: (v, j) => [j ? room(6.5, 0, 6.5, 9.5, 16, 9.5) : v.style ? room(3.6, 0.6, 3.6, 12.4, 12.4, 12.4) : room(2, 1.4, 2, 14, 12.2, 14)],
  }),
  piece('fairy_lights', 'Fairy Lights', 'lamps', {
    bits: { facing: 0, on: 2, style: 3 }, styles: [['warm', 'Warm'], ['bright', 'Colourful'], ['stars', 'Star'], ['bunting', 'Bunting']], fresh: 4, put: 'wall', light: (v) => (v.on && v.style !== 3 ? 8 : 0), cost: [['twine', 2], ['glowcrystal', 1]], makes: 4, also: 'string lights garland party festival christmas pennant', hint: 'Strung along the top of a wall. Use them to switch them on and off', sound: 'cloth',
    build(k, v) {
      const sag = (x: number): V3 => { const t = (x % 8) / 8; return [x, 15.2 - 4 * 2.6 * t * (1 - t), 0.7]; }, n = 16, cord = v.style === 3 ? DYED : DYED + 4; k.wire(Array.from({ length: n + 1 }, (_, i) => sag(i === 16 ? 0 : i)).map((p, i) => (i === 16 ? [16, 15.2, 0.7] : p) as V3), 0.13, cord, 4, 'weave');
      if (v.style === 3) { for (let i = 0; i < 4; i++) { const [x, y] = sag(1.3 + i * 3.9 + 0.6); const t = DYED + [2, 3, 5, 1][i]!; k.group([1, 0, 0, x, 0, 1, 0, y - 3.9, 0, 0, 1, 0.75], () => { for (let r = 0; r < 4; r++) k.part(-0.35 - r * 0.32, r * 0.98, -0.1, 0.35 + r * 0.32, r * 0.98 + 1, 0.12, 'weave', t, { taper: [(0.35 + (r + 1) * 0.32) / (0.35 + r * 0.32), 1] }); }); } return; }
      for (let i = 0; i < 6; i++) { const [x, y, z] = sag(1.4 + i * 2.64), t = v.style === 1 ? DYED + [2, 1, 4, 6, 3, 5][i]! : 0, o = v.on ? { glow: v.style === 1 ? 7 : 3 } : {}; k.lathe(x, z, [[y - 0.7, 0.24], [y - 0.05, 0.24]], 'metal', BRASS, 6); if (v.style === 2) { for (const a of [0, 1.0472, 2.0944]) k.group([Math.cos(a), -Math.sin(a), 0, x, Math.sin(a), Math.cos(a), 0, y - 1.9, 0, 0, 1, z], () => k.part(-1.15, -0.34, -0.18, 1.15, 0.34, 0.18, 'crystal', 0, o)); } else k.lathe(x, z, [[y - 2.3, 0.12], [y - 1.7, 0.5], [y - 1.1, 0.5], [y - 0.65, 0.22]], v.style ? 'plaster' : 'crystal', t, 8, o); }
    },
    solid: () => [], pick: () => [room(0, 11, 0, 16, 16, 2)],
  }),
];
