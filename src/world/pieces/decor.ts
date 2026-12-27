import { BRASS, CHAR, CHROME, CLAY, DYED, FINISH, GLAZE, GOLD, HIDE, LEAFDARK, LEAFPALE, LEAFY, NERO, PAGE, SHELLAC, SOOT, STEEL } from '../../data/palette.ts';
import { PICTURES } from '../../data/pictures.ts';
import { METAL, PLASTER, between, spun, type Kit } from '../joinery.ts';
import type { Link, V3 } from '../shapes.ts';
import { beside, dice, mates, openly, piece, room, type Look, type Piece } from './piece.ts';

/** The labels of the records there are. */
const LABELS = [GLAZE + 2, GLAZE + 1, GLAZE + 6, GLAZE + 5];

/** A leaf from its stalk to its tip: how long, how wide, and how far the tip hangs over. Two thin wedges that can be seen from both sides. */
function leaf(k: Kit, at: V3, yaw: number, pitch: number, long: number, wide: number, droop: number, tint: number, fat = 0.42) {
  const step = (p: V3, a: number, l: number): V3 => [p[0] + Math.sin(yaw) * Math.cos(a) * l, p[1] + Math.sin(a) * l, p[2] + Math.cos(yaw) * Math.cos(a) * l], mid = step(at, pitch, long * fat), a2 = pitch - droop, end = step(mid, a2, long * (1 - fat));
  const half = (a: V3, b: V3, w0: number, w1: number) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); k.part(-w0 / 2, 0, -0.06, w0 / 2, l, 0.06, 'leather', tint, { taper: [w1 / w0, 1], frame: between(a, b), hide: 0b001111, bend: 20, grain: 1 }); };
  half(at, mid, wide * 0.3, wide); half(mid, end, wide, wide * 0.12);
}
const stalk = (k: Kit, points: readonly V3[], r = 0.16, tint = LEAFDARK) => k.wire(points, r, tint, 5, 'leather');
/** What grows in a pot, rooted at the middle y high. */
const PLANTS: ((k: Kit, y: number, rnd: () => number) => void)[] = [
  (k, y, rnd) => { // big leaves on long stalks
    for (let i = 0; i < 9; i++) { const a = i * 2.4 + rnd() * 0.5, r = 2.4 + rnd() * 2.4, h = y + 5 + i * 0.95 + rnd(), p: V3 = [8 + Math.sin(a) * r, h, 8 + Math.cos(a) * r]; stalk(k, [[8, y - 0.3, 8], [8 + Math.sin(a) * r * 0.45, y + (h - y) * 0.7, 8 + Math.cos(a) * r * 0.45], p]); leaf(k, p, a, 0.15 + rnd() * 0.3, 4.6 + rnd(), 3.6, 0.9, i % 3 ? LEAFY : LEAFDARK, 0.5); leaf(k, [p[0], p[1] + 0.05, p[2]], a + 0.7, -0.1, 3, 2, 0.6, i % 3 ? LEAFY : LEAFDARK); leaf(k, [p[0], p[1] + 0.05, p[2]], a - 0.7, -0.1, 3, 2, 0.6, i % 3 ? LEAFY : LEAFDARK); }
  },
  (k, y, rnd) => { // stiff swords with a pale edge
    for (let i = 0; i < 11; i++) { const a = i * 2.4, r = 0.4 + (i / 11) * 1.9, h = 12.5 - i * 0.55 - rnd() * 1.5, x = 8 + Math.sin(a) * r, z = 8 + Math.cos(a) * r, tip: V3 = [x + Math.sin(a) * 1.5, y + h, z + Math.cos(a) * 1.5]; for (const [w, t, off] of [[1.5, LEAFPALE, 0], [1.05, LEAFDARK, 0.09]] as const) for (const s of off ? [-1, 1] : [0]) { const f = between([x + Math.sin(a) * off * s, y - 0.4, z + Math.cos(a) * off * s], tip, a), l = h + 0.6; k.part(-w * 0.35, 0, -0.07, w * 0.35, l * 0.35, 0.07, 'leather', t, { taper: [1.43, 1], frame: f, hide: 15, grain: 1 }); k.part(-w / 2, l * 0.35, -0.07, w / 2, l * (off ? 0.96 : 1), 0.07, 'leather', t, { taper: [0.08, 1], frame: f, hide: 15, grain: 1 }); } }
  },
  (k, y, rnd) => { // a palm: fronds that bend over
    k.lathe(8, 8, [[y - 0.3, 0.8], [y + 1.2, 0.65], [y + 4.2, 0.5]], 'thatch', 44, 8);
    for (let i = 0; i < 9; i++) { const a = i * 2.4 + rnd() * 0.4, len = 6 + rnd() * 1.4, up = 1.15 - i * 0.1, P: V3[] = [[8, y + 4, 8]]; let ang = up; for (let s = 0; s < 5; s++) { const [px, py, pz] = P[s]!, l = len / 5; P.push([px + Math.sin(a) * Math.cos(ang) * l, py + Math.sin(ang) * l, pz + Math.cos(a) * Math.cos(ang) * l]); ang -= 0.36; } stalk(k, P, 0.1, LEAFY); for (let s = 1; s <= 5; s++) for (const d of [-1, 1]) leaf(k, P[s]!, a + d * (1.15 - s * 0.1), -0.25, 2.9 - Math.abs(s - 2.5) * 0.3, 0.75, 0.5, s % 2 ? LEAFY : LEAFPALE); }
  },
  (k, y, rnd) => { // a rubber tree: a stem with broad dark leaves
    for (const [x, z, tall, lean, n] of [[7.4, 8.2, 11.6, 0.4, 13], [9.1, 7.4, 7.4, 2.7, 8]] as const) {
      const on = (t: number): V3 => [x + Math.sin(lean) * t * t * 1.5, y - 0.3 + t * tall, z + Math.cos(lean) * t * t * 1.5]; stalk(k, [on(0), on(0.35), on(0.7), on(1)], 0.24, 44);
      // each leaf on a short stalk, the young ones on top still upright
      for (let i = 0; i < n; i++) { const t = 0.2 + (i / n) * 0.78, a = i * 2.4 + lean, up = 0.15 + t * 0.7 + rnd() * 0.2, p = on(t), q: V3 = [p[0] + Math.sin(a) * 0.9, p[1] + 0.5, p[2] + Math.cos(a) * 0.9]; k.rod(p, q, 0.1, 'leather', LEAFPALE, 4, { hide: 12 }); leaf(k, q, a, up, 5.3 - t * 1.3 + rnd() * 0.5, 3.3 - t * 0.5, 0.5, i % 5 === 3 ? LEAFY : LEAFDARK, 0.55); }
      leaf(k, on(0.98), lean, 1.35, 2.6, 0.8, 0.1, 15);
    }
  },
  (k, y, rnd) => { // trailing ivy
    for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 2.4 + rnd() * 1.2, drop = 1 + rnd() * (y - 0.6), top: V3 = [8 + Math.sin(a) * r, y + 1.4 + rnd(), 8 + Math.cos(a) * r], out: V3 = [8 + Math.sin(a) * (r + 1.7), y + 0.6, 8 + Math.cos(a) * (r + 1.7)], low: V3 = [out[0] + Math.sin(a) * 0.4, Math.max(0.4, y - drop), out[2] + Math.cos(a) * 0.4]; stalk(k, [[8, y, 8], top, out, low], 0.09, LEAFY); [top, out, low, [(out[0] + low[0]) / 2, (out[1] + low[1]) / 2, (out[2] + low[2]) / 2] as V3].forEach((p, n) => { leaf(k, p, a + 0.9, n > 1 ? -0.9 : 0.1, 1.9, 1.7, 0.4, n % 2 ? LEAFY : LEAFPALE); leaf(k, p, a - 0.9, n > 1 ? -0.9 : 0.1, 1.9, 1.7, 0.4, n % 2 ? LEAFDARK : LEAFY); }); }
  },
  (k, y, rnd) => { // a fern
    for (let i = 0; i < 16; i++) { const a = i * 2.4 + rnd() * 0.5, up = 1.25 - (i / 16) * 0.8; const P: V3[] = [[8, y, 8]]; let ang = up; for (let s = 0; s < 4; s++) { const [px, py, pz] = P[s]!; P.push([px + Math.sin(a) * Math.cos(ang) * 1.9, py + Math.sin(ang) * 1.9, pz + Math.cos(a) * Math.cos(ang) * 1.9]); ang -= 0.5; } for (let s = 0; s < 4; s++) { const w = [1.5, 2.1, 1.7, 0.9][s]!, l = Math.hypot(P[s + 1]![0] - P[s]![0], P[s + 1]![1] - P[s]![1], P[s + 1]![2] - P[s]![2]); k.part(-w / 2, 0, -0.05, w / 2, l, 0.05, 'moss', LEAFPALE, { taper: [[1.4, 0.8, 0.5, 0.1][s]!, 1], frame: between(P[s]!, P[s + 1]!), hide: 15, bend: 26 }); } }
  },
  (k, y, rnd) => { // a little olive tree
    stalk(k, [[8, y - 0.3, 8], [8.3, y + 4, 8.2], [7.8, y + 7.6, 7.9]], 0.42, 45); for (let i = 0; i < 9; i++) { const a = i * 2.4, u = i / 9, p: V3 = [8 + Math.sin(a) * (2.2 + rnd()), y + 7 + u * 5, 8 + Math.cos(a) * (2.2 + rnd())]; stalk(k, [[7.9, y + 5.6 + u * 2, 8], p], 0.14, 45); for (let n = 0; n < 7; n++) leaf(k, [p[0] + rnd() - 0.5, p[1] + rnd() * 1.6 - 0.6, p[2] + rnd() - 0.5], a + n * 1.1, 0.6 - rnd() * 0.9, 2.3, 0.8, 0.3, n % 3 ? LEAFPALE : LEAFY); }
  },
  (k, y, rnd) => { // succulents and a round cactus
    k.lathe(9.7, 8.6, [[y - 0.2, 1.1], [y + 1, 1.7], [y + 2.4, 1.5], [y + 3.3, 0.5]], 'leather', LEAFY, 10); for (let i = 0; i < 3; i++) leaf(k, [9.7, y + 3.2, 8.6], i * 2.1, 0.9, 1.2, 0.9, 0.4, 13);
    for (const [cx, cz, n, s] of [[6.4, 9.2, 14, 1], [7.2, 6.2, 12, 0.8]] as const) for (let i = 0; i < n; i++) leaf(k, [cx, y + 0.3 + i * 0.06, cz], i * 2.4, 0.2 + (i / n) * 1.1, (2.5 - (i / n) * 1.3) * s, 1.1 * s, -0.4, rnd() > 0.3 ? LEAFPALE : LEAFY, 0.6);
  },
];
/** What stands in a vase, and how it is cut. The first is nothing. */
export const BOUQUETS = ['', 'flower_0', 'flower_1', 'flower_2', 'flower_3', 'flower_4', 'flower_5', 'fern', 'drygrass', 'reed', 'cactus', 'mushroom', 'flower_6'] as const;
const PETALS: Record<string, readonly [petal: number, heart: number]> = { flower_0: [12, 7], flower_1: [16, 7], flower_2: [10, 7], flower_3: [11, 7], flower_4: [16, 13], flower_5: [13, 7], flower_6: [16, 7] };
/** A few cut flowers whose stems meet at the neck of a vase. */
export function bouquet(k: Kit, what: string, y: number, rnd: () => number) {
  const tones = PETALS[what]; if (!tones && what !== 'fern' && what !== 'drygrass' && what !== 'reed') return;
  for (let i = 0; i < (tones ? 7 : 9); i++) {
    const a = i * 2.4 + rnd() * 0.4, r = i ? 1.4 + rnd() * 1.8 : 0.3, h = 5.6 - r * 0.5 + rnd() * 1.4, top: V3 = [8 + Math.sin(a) * r, y + h, 8 + Math.cos(a) * r], mid: V3 = [8 + Math.sin(a) * r * 0.4, y + h * 0.55, 8 + Math.cos(a) * r * 0.4]; stalk(k, [[8, y - 1.5, 8], mid, top], 0.11, tones || what === 'fern' ? LEAFY : 44); leaf(k, mid, a + 1, 0.4, 2, 0.7, 0.6, tones ? LEAFY : what === 'fern' ? LEAFPALE : 44);
    if (tones) { const n = what === 'flower_2' ? 9 : 6; for (let p = 0; p < n; p++) leaf(k, top, (p * 6.2832) / n + a, what === 'flower_0' ? 0.5 : 0.15, 1.35, what === 'flower_2' ? 0.6 : 1.05, -0.2, DYED + tones[0] - 10, 0.55); k.lathe(top[0], top[2], [[top[1] - 0.2, 0.3], [top[1] + 0.25, 0.42], [top[1] + 0.45, 0.2]], 'leather', what === 'flower_0' ? 6 : DYED + 1, 7); } else for (let p = 0; p < 4; p++) leaf(k, [top[0], top[1] - p * 0.9, top[2]], a + p * 1.7, 0.7, what === 'reed' ? 3 : 2.2, what === 'fern' ? 1.1 : 0.4, 0.5, what === 'fern' ? (p % 2 ? LEAFY : LEAFPALE) : 44);
  }
}

/** Kinds of stone a fireplace is made of: for its body and for what is worked finer. */
const HEARTH: readonly (readonly [string, number, string, number])[] = [['brick', 0, 'fine_wood', FINISH + 4], ['ashlar', 0, 'ashlar', 0], ['marble', 0, 'marble', 0], ['marble', NERO, 'marble', 0], ['rubble', 0, 'fine_wood', FINISH], ['sandstone', 0, 'sandstone', 0], ['tiles', GLAZE + 5, 'fine_wood', FINISH + 5], ['plaster', 0, 'fine_wood', FINISH + 4]];
/** The keys of a piano over one octave, from C: how far from the left each begins, and whether it is black. */
export const KEYS = Array.from({ length: 12 }, (_, i) => ({ black: [1, 3, 6, 8, 10].includes(i), at: [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6][i]! }));

export const DECOR: Piece[] = [
  piece('picture', 'Picture', 'pictures', {
    bits: { facing: 0, more: [2, 6] }, kinds: PICTURES, put: 'wall', cost: [['paper', 1], ['stick', 4]], also: 'painting art frame wall', hint: 'Hang the same one several times side by side and it becomes one large picture. Use it to look for another one', sound: 'wood',
    joint: (v, link, id) => frameJoint(v, link, id), build(k, v, j) { picture(k, v, j); }, solid: () => [], pick: () => [room(0, 0, 0, 16, 16, 1.6)],
  }),
  piece('display_frame', 'Display Frame', 'decor', {
    bits: { facing: 0, finish: 2, colour: 5 }, put: 'wall', cost: [['planks', 1], ['stick', 4], ['wool', 1]], makes: 2, also: 'item frame show trophy', hint: 'Use something on it to hang it up, and it with an empty hand to take it down', show: { places: [[8, 8, 1.6]], size: 9, flat: true },
    build(k) { k.pad(2.2, 2.2, 0, 13.8, 13.8, 0.95, 0, { hide: 0b101111 }); for (const [a, b, c, d] of [[1, 1, 15, 2.6], [1, 13.4, 15, 15]] as const) k.board(a, b, 0, c, d, 1.5, { soft: 3, grain: 0 }); for (const x of [1, 13.4]) k.board(x, 2.6, 0, x + 1.6, 13.4, 1.5, { soft: 3, grain: 1 }); for (const [a, b, c, d] of [[2.5, 2.5, 13.5, 2.9], [2.5, 13.1, 13.5, 13.5], [2.5, 2.9, 2.9, 13.1], [13.1, 2.9, 13.5, 13.1]] as const) k.metal(a, b, 0.5, c, d, 1, GOLD); },
    solid: () => [], pick: () => [room(1, 1, 0, 15, 15, 1.6)],
  }),
  piece('vase', 'Vase', 'decor', {
    bits: { colour: 0, more: [3, 4], on: 7 }, put: 'floor', small: true, cost: [['clay_lump', 2]], also: 'flowers pot jug bouquet', hint: 'Use flowers, a fern or reeds on it to put them in. Stands on tables, too', sound: 'glass',
    drops: (v) => (BOUQUETS[v.more] ? [[BOUQUETS[v.more]!, 1]] : []),
    build(k, v, _j, salt) {
      const t = GLAZE + v.colour, slim = v.on; k.lathe(8, 8, slim ? [[0, 1.5], [0.6, 1.4], [2.6, 2], [4.6, 1.9], [6.6, 1], [7.6, 0.75], [8.4, 1.25]] : [[0, 1.7], [0.5, 1.6], [2.2, 2.9], [3.8, 3], [5.2, 2.1], [6, 1.4], [6.8, 1.9]], 'plaster', t, 16, { hide: 0 }); const top = slim ? 8.4 : 6.8;
      k.lathe(8, 8, [[top - 0.05, slim ? 1 : 1.6], [top + 0.08, slim ? 0.95 : 1.55]], 'basalt', 6, 12); for (const y of slim ? [3, 4.4] : [2.6, 3.7]) k.ring(8, y, 8, slim ? 2 : 3, 0.12, v.colour ? GLAZE : GLAZE + 6, 16, 'plaster'); bouquet(k, BOUQUETS[v.more] ?? '', top, dice(salt + v.more));
    },
    solid: (v) => [room(5, 0, 5, 11, v.on ? 8 : 6.8, 11)], pick: (v) => [room(4.6, 0, 4.6, 11.4, v.more ? 14 : 8.4, 11.4)],
  }),
  piece('houseplant', 'Potted Plant', 'decor', {
    bits: { style: 0, colour: 3, on: 6 }, styles: [['splitleaf', 'Split-Leaf'], ['swordleaf', 'Sword-Leaf'], ['palm', 'Parlour Palm'], ['rubber', 'Rubber Tree'], ['ivy', 'Trailing Ivy'], ['fern', 'Lady Fern'], ['olive', 'Olive Tree'], ['succulent', 'Succulents']], put: 'floor', small: true, cost: [['clay_lump', 3], ['fern', 1], ['dirt', 1]], also: 'plant monstera ficus green pot flower', hint: 'Needs neither light nor water', sound: 'stone',
    build(k, v, _j, salt) {
      const low = v.style === 4 || v.style === 7 || v.style === 5, h = low ? 4.2 : 5.4, r = low ? 3.2 : 3.6, t = v.colour ? GLAZE + v.colour : CLAY;
      k.lathe(8, 8, [[0, r * 1.02], [0.7, r * 1.08]], 'plaster', t, 16); k.lathe(8, 8, [[0.7, r * 0.72], [h - 1.1, r * 0.98]], 'plaster', t, 16, { hide: 12 }); k.lathe(8, 8, [[h - 1.1, r * 1.1], [h, r * 1.14]], 'plaster', t, 16, { hide: 4 }); k.lathe(8, 8, [[h - 1.2, r * 0.92], [h, r * 1]], 'plaster', t, 16, { inside: true, hide: 12 }); k.ring(8, h, 8, r * 1.07, 0.24, t, 16, 'plaster'); k.lathe(8, 8, [[h - 1, r * 0.95], [h - 0.5, r * 0.96]], 'farmland', 0, 14, { hide: 8 });
      PLANTS[v.style]!(k, h - 0.4, dice(salt * 13 + v.style + 1));
    },
    solid: () => [room(4.4, 0, 4.4, 11.6, 5.4, 11.6)], pick: (v) => [room(3.6, 0, 3.6, 12.4, v.style === 4 || v.style === 7 ? 8 : 15, 12.4)],
  }),
  piece('wall_clock', 'Wall Clock', 'decor', {
    bits: { facing: 0, finish: 2 }, put: 'wall', cost: [['clock', 1], ['planks', 1]], also: 'time watch', hint: 'Shows the time of day: noon and midnight at the top',
    build(k) { k.dial(8, 8, 0, [[0, 6.3], [0.9, 6.5], [1.6, 6.1]], 'fine_wood', k.wood, 24, { grain: 0 }); k.dial(8, 8, 1.55, [[0, 5.5], [0.25, 5.4]], 'plaster', PAGE, 24); dialMarks(k, 8, 8, 1.8, 4.6); k.group([1, 0, 0, 8, 0, 0, -1, 8, 0, 1, 0, 1.7], () => k.ring(0, 0, 0, 5.75, 0.3, BRASS, 24)); },
    solid: () => [], pick: () => [room(1.6, 1.6, 0, 14.4, 14.4, 2)],
  }),
  piece('grandfather_clock', 'Grandfather Clock', 'decor', {
    bits: { facing: 0, finish: 4 }, put: 'floor', tall: true, cost: [['clock', 1], ['planks', 5], ['copper_ingot', 2], ['glass', 1]], also: 'longcase pendulum time hall', hint: 'Two blocks high. Shows the time of day, and strikes at sunrise and at sunset',
    build(k, v) {
      if (!v.up) {
        k.board(2.4, 0, 2, 13.6, 1.6, 11.6, { soft: 2 }); k.board(2.8, 1.6, 2.2, 13.2, 6.4, 11, { grain: 1 }); k.board(4, 2.6, 11, 12, 5.6, 11.5, { soft: 3 }); k.board(2.5, 6.4, 2, 13.5, 7.2, 11.4, { soft: 3 });
        k.board(4, 7.2, 2.6, 12, 16, 3.4); for (const x of [4, 10.9]) k.board(x, 7.2, 3.4, x + 1.1, 16, 9.6, { grain: 1 }); k.board(5.1, 7.2, 8.8, 10.9, 8, 9.6); k.glass(5.1, 8, 9, 10.9, 16, 9.2, { hide: 0b101111 }); for (const x of [6.1, 9.9]) { k.rod([x, 11.6, 5.4], [x, 16, 5.4], 0.09, 'metal', BRASS, 4, { hide: 12 }); k.lathe(x, 5.4, [[8.9, 0.6], [11.4, 0.6], [11.6, 0.2]], 'metal', BRASS, 9); }
      } else {
        k.board(4, 0, 2.6, 12, 2, 3.4); for (const x of [4, 10.9]) k.board(x, 0, 3.4, x + 1.1, 2, 9.6, { grain: 1 }); k.glass(5.1, 0, 9, 10.9, 1.4, 9.2, { hide: 0b101111 }); k.board(5.1, 1.3, 8.8, 10.9, 2, 9.6);
        k.board(2.6, 2, 2, 13.4, 2.9, 11.2, { soft: 3 }); k.board(3, 2.9, 2.2, 13, 12.8, 10.4, { grain: 1 }); k.dial(8, 7.9, 10.4, [[0, 4.5], [0.25, 4.4]], 'plaster', PAGE, 22); dialMarks(k, 8, 7.9, 10.65, 3.7); k.group([1, 0, 0, 8, 0, 0, -1, 7.9, 0, 1, 0, 10.6], () => k.ring(0, 0, 0, 4.6, 0.28, BRASS, 22)); k.both((m) => k.lathe(m(3.2), 10.8, [[2.9, 0.6], [3.6, 0.45], [11.8, 0.42], [12.6, 0.62]], undefined, undefined, 8));
        k.board(2.5, 12.8, 1.8, 13.5, 13.7, 11.6, { soft: 3 }); for (let i = 0; i < 5; i++) { const w = 5 - i * 1.02; k.board(8 - w, 13.7 + i * 0.5, 2.6, 8 + w, 14.2 + i * 0.5, 10.8); } for (const x of [3.2, 8, 12.8]) { const y = x === 8 ? 16.1 : 13.7; k.lathe(x, 10, [[y, 0.35], [y + 0.5, 0.7], [y + 1.1, 0.55], [y + 1.9, 0.06]], 'metal', BRASS, 8); }
      }
    },
    solid: () => [room(2.6, 0, 1.8, 13.4, 16, 11.6)],
  }),
  piece('fireplace', 'Fireplace', 'decor', {
    bits: { facing: 0, on: 2, style: 3 }, styles: [['brick', 'Brick'], ['ashlar', 'Ashlar'], ['marble', 'Marble'], ['black', 'Black Marble'], ['rubble', 'Rubble'], ['sandstone', 'Sandstone'], ['tiled', 'Tiled'], ['plaster', 'Plastered']], put: 'floor', light: (v) => (v.on ? 15 : 0), cost: [['brick', 3], ['planks', 1], ['log', 1]], also: 'hearth chimney fire mantelpiece', hint: 'Use it to light the fire or to put it out. Several side by side make a wide one', sound: 'stone',
    joint: (v, link, id) => mates(link, id, v.facing, (s) => (s & 0b111011) === (v.facing | (v.style << 3))) & 3, open: openly,
    build(k, v, j) {
      const L = j & 2, R = j & 1, [t, c, t2, c2] = HEARTH[v.style]!, b = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, soft = 1) => k.part(x0, y0, z0, x1, y1, z1, t, c, { cut: 255, soft }), f = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, soft = 2) => k.part(x0, y0, z0, x1, y1, z1, t2, c2, { soft, ...(t2 === 'fine_wood' ? { grain: 0 as const } : { cut: 255 }) });
      const x0 = L ? 0 : 3.2, x1 = R ? 16 : 12.8; if (!L) { b(0, 0, 0, 3.2, 13.4, 12.6); b(-0.2, 0, 0, 3.4, 1.8, 13.2, 2); f(-0.1, 11.4, 0, 3.3, 12.2, 13.1); } if (!R) { b(12.8, 0, 0, 16, 13.4, 12.6); b(12.6, 0, 0, 16.2, 1.8, 13.2, 2); f(12.7, 11.4, 0, 16.1, 12.2, 13.1); }
      b(x0, 10.6, 0, x1, 13.4, 12.6); k.part(x0, 0, 0, x1, 10.6, 1.2, 'stone', SOOT, { cut: 255 }); k.part(x0, 0, 1.2, x1, 0.8, 15.6, 'slate', 0, { cut: 255, soft: 1 });
      f(L ? 0 : -0.4, 13.4, 0, R ? 16 : 16.4, 14.4, 14, 3); f(L ? 0 : -0.8, 14.4, 0, R ? 16 : 16.8, 16, 15.2, 4);
      // a grate with logs on it
      const m0 = L ? 0.6 : 4.2, m1 = R ? 15.4 : 11.8; for (let x = m0 + 0.5; x <= m1; x += 1.7) k.rod([x, 2.2, 3.4], [x, 2.2, 10.4], 0.22, 'metal', STEEL, 5, { hide: 4 }); for (const z of [3.4, 10.4]) k.rod([m0, 2.1, z], [m1, 2.1, z], 0.26, 'metal', STEEL, 5); for (const x of [m0 + 0.4, m1 - 0.4]) { k.rod([x, 0.8, 10.6], [x, 5, 10.8], 0.34, 'metal', STEEL, 6); k.lathe(x, 10.8, [[4.8, 0.3], [5.3, 0.7], [5.9, 0.4]], 'metal', BRASS, 8); }
      const log = (a: V3, e: V3, r: number) => k.rod(a, e, r, 'oak_bark', v.on ? CHAR : 0, 9, v.on ? { glow: 1 } : {}); log([m0 + 0.6, 3.4, 5.4], [m1 - 0.4, 3.5, 5], 1.1); log([m0 + 0.2, 3.4, 8.2], [m1 - 0.8, 3.3, 8.7], 1); log([m0 + 1.2, 5.1, 7.6], [m1 - 1, 5.3, 5.9], 0.9); const bed = v.on ? { glow: 2 } : {}, rnd = dice(j * 5 + 3); k.part(x0 + 0.3, 0.8, 2.6, x1 - 0.3, 1.2, 10.2, 'stone', SOOT, { soft: 3, ...bed }); for (let x = x0 + 1.3; x < x1 - 1; x += 1.9) for (let z = 3.6; z < 10; z += 2) { const s = 0.7 + rnd() * 0.45; k.group(spun(x + rnd() * 0.8 - 0.4, 0.9, z + rnd() * 0.8 - 0.4, rnd() * 3), () => k.part(-s, 0, -s * 0.8, s, 0.6 + rnd() * 0.7, s * 0.8, 'stone', SOOT, { soft: 7, hide: 8, ...bed })); }
    },
    solid: (_v, j) => [...(j & 2 ? [] : [room(0, 0, 0, 3.4, 13.4, 13)]), ...(j & 1 ? [] : [room(12.6, 0, 0, 16, 13.4, 13)]), room(0, 10.6, 0, 16, 16, 14), room(0, 0, 0, 16, 5, 10.8)],
  }),
  piece('aquarium', 'Aquarium', 'decor', {
    bits: { finish: 0, on: 3 }, put: 'floor', small: true, fresh: 8, light: (v) => (v.on ? 9 : 0), cost: [['glass', 4], ['planks', 2], ['sand', 1]], also: 'fish tank water', hint: 'The fish are in already. Several side by side make one tank. Use it to switch the light', sound: 'glass',
    joint: (v, link, id) => mates(link, id, 0, (s) => (s & 7) === v.finish), open: openly,
    build(k, v, j, salt) {
      const x0 = j & 2 ? 0 : 0.7, x1 = j & 1 ? 16 : 15.3, z0 = j & 8 ? 0 : 0.7, z1 = j & 4 ? 16 : 15.3, frame = (y0: number, y1: number, w = 1.1) => { if (!(j & 8)) k.board(x0, y0, z0, x1, y1, z0 + w, { soft: 1, grain: 0 }); if (!(j & 4)) k.board(x0, y0, z1 - w, x1, y1, z1, { soft: 1, grain: 0 }); if (!(j & 2)) k.board(x0, y0, z0, x0 + w, y1, z1, { soft: 1, grain: 2 }); if (!(j & 1)) k.board(x1 - w, y0, z0, x1, y1, z1, { soft: 1, grain: 2 }); };
      k.board(x0, 0, z0, x1, 0.9, z1); frame(0.9, 1.8); frame(14.2, 16); for (const [x, z, on] of [[x0, z0, !(j & 2) && !(j & 8)], [x1, z0, !(j & 1) && !(j & 8)], [x0, z1, !(j & 2) && !(j & 4)], [x1, z1, !(j & 1) && !(j & 4)]] as const) if (on) k.board(x, 1.8, z, x + (x < 8 ? 0.7 : -0.7), 14.2, z + (z < 8 ? 0.7 : -0.7), { grain: 1 });
      const g = 0.35, q = (n: number, bit: number, d: number) => (j & bit ? n : n + d * g); k.part(q(x0, 2, 1), 0.9, q(z0, 8, 1), q(x1, 1, -1), 3, q(z1, 4, -1), 'gravel', 0, { cut: 255 });
      const rnd = dice(salt + 7); for (let i = 0; i < 4; i++) { const x = 3 + rnd() * 10, z = 3 + rnd() * 10; for (let n = 0; n < 5; n++) leaf(k, [x + rnd() - 0.5, 2.8, z + rnd() - 0.5], n * 1.3 + i, 1.45 - rnd() * 0.2, 5 + rnd() * 4, 0.8, 0.25, [LEAFY, LEAFPALE, LEAFDARK, 12][i]!); } const s = 4 + rnd() * 8, w = 4 + rnd() * 8; k.part(s - 1.8, 2.8, w - 1.4, s + 1.6, 5.2, w + 1.5, 'mossy_rubble', 0, { soft: 9 }); k.part(s + 0.6, 2.8, w - 0.4, s + 2.8, 4.1, w + 1.9, 'rubble', 0, { soft: 9 });
      k.part(q(x0, 2, 1), 2.6, q(z0, 8, 1), q(x1, 1, -1), 13.6, q(z1, 4, -1), 'ice', 0, { fluid: true, hide: 8 }); if (v.on) k.metal(x0 + (j & 2 ? 0 : 2), 14.6, 7, x1 - (j & 1 ? 0 : 2), 15.2, 9, CHROME, { glow: 3 });
    },
    solid: () => [room(0, 0, 0, 16, 16, 16)],
  }),
  piece('gramophone', 'Gramophone', 'decor', {
    bits: { facing: 0, on: 2, finish: 3, more: [6, 2] }, put: 'floor', small: true, cost: [['planks', 3], ['copper_ingot', 3], ['thrum_dust', 1]], also: 'music record player jukebox song', hint: 'Use it to play a record, and again to stop it. Use it while sneaking to put on another one', sound: 'wood',
    build(k, v) {
      k.board(2.6, 0, 2.6, 13.4, 1, 13.4, { soft: 3 }); k.board(3.2, 1, 3.2, 12.8, 5, 12.8, { grain: 0 }); k.board(2.8, 5, 2.8, 13.2, 5.8, 13.2, { soft: 3 }); k.board(4.6, 1.9, 12.8, 11.4, 4.2, 13.1, { soft: 3 });
      k.lathe(8, 8.4, [[5.8, 4.3], [6.05, 4.3]], 'metal', BRASS, 20); k.lathe(8, 8.4, [[6.05, 4.05], [6.25, 4.05]], 'plaster', SHELLAC, 24); k.lathe(8, 8.4, [[6.25, 1.35], [6.28, 1.35]], 'plaster', LABELS[v.more]!, 16, { hide: 8 }); k.lathe(8, 8.4, [[6.28, 0.2], [6.7, 0.16]], 'metal', BRASS, 6); k.rod([12.8, 3.2, 8.6], [14.6, 3.2, 8.6], 0.3, 'metal', BRASS, 6); k.rod([14.5, 3.2, 8.6], [14.5, 1.4, 9.6], 0.26, 'metal', BRASS, 6); k.lathe(14.5, 9.6, [[0.4, 0.4], [1.5, 0.5]], undefined, undefined, 7);
      // the horn grows out of the back and opens to the front
      k.wire([[8, 5.8, 3.6], [8, 8.6, 3], [8, 10.6, 3.6]], 0.5, BRASS, 8); const horn = [[[8, 10.4, 3.4], 0.55], [[8, 11.6, 4.6], 0.8], [[8, 12.6, 6.2], 1.4], [[8, 13.4, 8.1], 2.4], [[8, 13.9, 9.7], 3.7], [[8, 14.2, 10.9], 5.4]] as const; for (let i = 0; i < 5; i++) { const [a, r] = horn[i]!, [b, q] = horn[i + 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); for (const inside of [false, true]) k.add({ from: [-r, 0, -r], to: [r, l, r], tex: METAL, tint: inside ? GOLD : BRASS, cut: 20 + i, round: 16, taper: [q / r, q / r], hide: 12, frame: between([...a], [...b]), swell: inside ? 6 : -6, ...(inside ? { inside: true } : {}) }); }
      const tip: V3 = v.on ? [9.9, 6.5, 7.6] : [12.2, 6.7, 9.4]; k.rod([12, 6.7, 4.4], tip, 0.22, 'metal', BRASS, 6); k.lathe(tip[0], tip[2], [[tip[1] - 0.2, 0.3], [tip[1] + 0.45, 0.42]], 'metal', BRASS, 7); k.lathe(12, 4.4, [[5.8, 0.8], [6.9, 0.6]], 'metal', BRASS, 8);
    },
    solid: () => [room(2.6, 0, 2.6, 13.4, 6, 13.4)], pick: () => [room(2.6, 0, 2.6, 14.6, 14, 13.4)],
  }),
  piece('piano', 'Piano', 'decor', {
    bits: { facing: 0, finish: 2, more: [5, 2] }, put: 'floor', cost: [['planks', 8], ['iron_ingot', 2], ['wool', 1]], also: 'music keys instrument grand upright', hint: 'Use the keys to play. One block is one octave: put several side by side', sound: 'wood',
    joint: (v, link, id) => mates(link, id, v.facing, (s) => (s & 31) === (v.facing | (v.finish << 2))) & 3, open: openly,
    build(k, _v, j) {
      const L = j & 2, R = j & 1, x0 = L ? 0 : 0.3, x1 = R ? 16 : 15.7; k.board(x0, 0, 0.4, x1, 1.2, 7); k.board(x0, 1.2, 0.4, x1, 15.4, 5.6, { grain: 0 }); k.board(L ? 0 : -0.1, 15.4, 0, R ? 16 : 16.1, 16.2, 6.6, { soft: 3, grain: 0 }); k.board(L ? 0 : 1.8, 2.4, 5.6, R ? 16 : 14.2, 7, 6, { soft: 2, grain: 0 }); k.board(L ? 0 : 1.8, 11.2, 5.6, R ? 16 : 14.2, 14.8, 6, { soft: 2, grain: 0 });
      k.board(x0, 7.6, 5.6, x1, 8.8, 13.6, { soft: 2, grain: 0 }); for (const [x, on] of [[0.3, !L], [14.4, !R]] as const) if (on) { k.board(x, 8.8, 5.6, x + 1.3, 10.8, 13.4, { soft: 5, grain: 2 }); k.board(x, 1.2, 5.6, x + 1.3, 15.4, 6.2, { grain: 1 }); k.lathe(x + 0.65, 12.4, [[0, 0.75], [1.2, 1], [1.8, 0.6], [6.4, 0.95], [7.6, 0.7]], undefined, undefined, 9); }
      const a = L ? 0 : 1.6, e = R ? 16 : 14.4, w = (e - a) / 7; k.board(a, 8.8, 12.6, e, 9.3, 13.3, { grain: 0 }); for (let i = 0; i < 7; i++) k.part(a + i * w + 0.03, 8.8, 7, a + (i + 1) * w - 0.03, 9.7, 12.6, 'plaster', GLAZE, { soft: 2, hide: 0b101000 }); for (const { black, at } of KEYS) if (black) k.part(a + at * w - w * 0.29, 9.6, 7, a + at * w + w * 0.29, 10.4, 10.6, 'fine_wood', FINISH + 7, { soft: 2, hide: 0b101000 });
      k.pad(a, 9.6, 6.6, e, 10, 7.1, 1, { tint: DYED + 2 }); k.board(a, 10.2, 5.9, e, 11.2, 7.2, { soft: 2, grain: 0 }); if (!L) { k.group([1, 0, 0, 0, 0, 0.97, 0.24, 11.2, 0, -0.24, 0.97, 7], () => { k.part(4.2, 0, 0, 7.9, 4.6, 0.2, 'plaster', PAGE); k.part(8, 0, 0, 11.7, 4.6, 0.2, 'plaster', PAGE); for (let i = 0; i < 4; i++) for (const x of [4.7, 8.5]) k.part(x, 0.7 + i, 0.2, x + 2.8, 0.95 + i, 0.32, 'basalt', 6, { hide: 32 }); }); }
      for (const x of L || R ? [] : [7, 9]) k.metal(x - 0.4, 0.4, 7, x + 0.4, 0.8, 8.6, BRASS, { soft: 2 });
    },
    solid: () => [room(0, 0, 0, 16, 16, 6.6), room(0, 7.4, 6, 16, 10, 13.6), room(0, 0, 6, 16, 7.4, 12)],
  }),
  piece('screen', 'Folding Screen', 'decor', {
    bits: { facing: 0, style: 2, finish: 4, on: 7 }, styles: [['branches', 'Painted'], ['plain', 'Paper']], put: 'floor', tall: true, cost: [['planks', 3], ['paper', 4]], also: 'room divider partition paravent', hint: 'Two blocks high. Use it to fold it up or to open it',
    joint: (v, link, id) => mates(link, id, v.facing, (s) => (s & 11) === (v.facing | (v.up ? 8 : 0))) & 3,
    build(k, v) {
      const n = 3, w = 16 / n; for (let i = 0; i < n; i++) { const out = i % 2 ? -1 : 1, z = 8 - out * 1.4, a: V3 = v.on ? [0.1, 0, 7 + i] : [i * w, 0, z], b: V3 = v.on ? [6.1, 0, 7 + i] : [(i + 1) * w, 0, 8 + out * 1.4], l = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / l, uz = (b[2] - a[2]) / l; k.group([ux, 0, -uz, a[0], 0, 1, 0, 0, uz, 0, ux, a[2]], () => {
        const lo = v.up ? 0 : 1, hi = v.up ? 11 : 16; for (const x of [0.05, l - 0.75]) k.board(x, 0, -0.4, x + 0.7, v.up ? 11.6 : 16, 0.4, { grain: 1 }); if (!v.up) { k.board(0.75, 1, -0.35, l - 0.75, 1.8, 0.35); k.board(0.75, 5.4, -0.35, l - 0.75, 6, 0.35); k.board(0.75, 1.8, -0.15, l - 0.75, 5.4, 0.15, { grain: 1 }); } else k.board(0.75, 10.7, -0.35, l - 0.75, 11.4, 0.35);
        k.part(0.75, v.up ? lo : 6, -0.1, l - 0.75, hi - (v.up ? 0.3 : 0), 0.1, 'wallpaper', DYED, { glow: v.style ? 12 : 9, cut: (i * 5) & 15, hide: 15, grain: 0 }); for (const y of v.style ? (v.up ? [2.2, 6.4] : [9.6, 13.8]) : []) k.board(0.75, y, -0.2, l - 0.75, y + 0.3, 0.2, { grain: 0 });
      }); }
    },
    solid: (v) => [room(0, 0, 6.2, v.on ? 6.2 : 16, v.up ? 11.6 : 16, 9.8)],
  }),
  piece('tea_set', 'Tea Set', 'decor', {
    bits: { facing: 0, colour: 2, more: [5, 1] }, put: 'floor', small: true, cost: [['clay_lump', 4]], also: 'coffee pot cups breakfast', hint: 'A pot and two cups. Stands on tables', sound: 'glass',
    build(k, v) {
      const t = GLAZE + v.colour, cup = (x: number, z: number) => { k.lathe(x, z, [[0, 1.2], [0.25, 1.9], [0.4, 1.95]], 'plaster', GLAZE, 12); k.lathe(x, z, [[0.4, 0.6], [0.9, 1], [1.9, 1.25]], 'plaster', t, 11, { hide: 4 }); k.lathe(x, z, [[0.7, 0.7], [1.9, 1.12]], 'plaster', GLAZE, 11, { inside: true, hide: 12 }); k.lathe(x, z, [[1.4, 1], [1.5, 0.98]], 'ice', 8, 10, { hide: 8 }); k.wire([[x + 1.2, 1.6, z], [x + 1.9, 1.5, z], [x + 1.8, 0.9, z], [x + 0.95, 0.8, z]], 0.15, t, 5, 'plaster'); };
      k.lathe(7.4, 6.6, [[0, 1.7], [0.5, 1.6], [1.8, 2.6], [3.2, 2.5], [4.2, 1.5]], 'plaster', t, 16); k.lathe(7.4, 6.6, [[4.2, 1.6], [4.7, 1.1], [5, 0.3], [5.3, 0.45], [5.7, 0.3]], 'plaster', GLAZE, 12); k.wire([[9.6, 1.8, 7], [10.8, 2.6, 7.2], [11.5, 4.1, 7.3]], 0.42, t, 7, 'plaster'); k.wire([[5.3, 3.5, 6.3], [4, 3.7, 6.1], [3.7, 2.4, 6], [5, 1.5, 6.2]], 0.24, t, 6, 'plaster'); cup(4.4, 11.4); cup(11.2, 11.2);
    },
    solid: () => [room(3, 0, 4, 13, 4, 13)], pick: () => [room(2.6, 0, 3.6, 13.4, 5.8, 13.4)],
  }),
  piece('book_stack', 'Pile of Books', 'decor', {
    bits: { facing: 0, more: [2, 2] }, put: 'floor', small: true, cost: [['book', 1]], also: 'reading study', hint: 'Lies about nicely on tables', sound: 'cloth',
    build(k, v, _j, salt) { const rnd = dice(salt + v.more * 9 + 3); let y = 0; for (let i = 0, n = 3 + v.more; i < n; i++) { const t = 0.9 + rnd() * 0.8, w = 3.4 + rnd() * 1.2, d = 2.6 + rnd() * 0.8, a = (rnd() - 0.5) * 0.7, dye = [2, 6, 4, 5, 1, 7, 3][Math.floor(rnd() * 7)]!; k.group([Math.cos(a), 0, Math.sin(a), 8 + rnd() - 0.5, 0, 1, 0, y, -Math.sin(a), 0, Math.cos(a), 8], () => {
      const bound = (a: number, b: number, c: number, e: number) => k.part(a, b, -d, c, e, d, i % 2 ? 'weave' : 'leather', (i % 2 ? DYED : HIDE) + dye); bound(-w, 0, w, 0.16); bound(-w, t - 0.16, w, t); bound(-w, 0.16, -w + 0.2, t - 0.16); k.part(-w + 0.15, 0.14, -d + 0.2, w - 0.2, t - 0.14, d - 0.2, 'plaster', PAGE);
      for (const z of [-0.6, 0.6]) k.metal(-w - 0.05, 0.05, d * z - 0.12, -w + 0.1, t - 0.05, d * z + 0.12, GOLD);
    }); y += t; } },
    solid: (v) => [room(4, 0, 5, 12, 4 + v.more * 1.2, 11)],
  }),
  piece('fruit_bowl', 'Fruit Bowl', 'decor', {
    bits: { style: 0, colour: 5 }, styles: [['glazed', 'Glazed'], ['wooden', 'Wooden'], ['brass', 'Brass']], put: 'floor', small: true, cost: [['bowl', 1], ['apple', 2], ['berries', 1]], also: 'apples kitchen table', hint: 'For looking at, not for eating', sound: 'wood',
    build(k, v, _j, salt) {
      const [tex, tint] = v.style === 1 ? ['fine_wood', FINISH + 4] as const : v.style === 2 ? ['metal', BRASS] as const : ['plaster', GLAZE + v.colour] as const; k.lathe(8, 8, [[0, 1.8], [0.6, 1.5], [1, 2.2], [2.2, 4], [3.4, 4.8]], tex, tint, 18, { hide: 4 }); k.lathe(8, 8, [[1.2, 2], [2.3, 3.8], [3.4, 4.6]], tex, tint, 18, { inside: true, hide: 4 }); const rnd = dice(salt + 5);
      const fruit = (x: number, y: number, z: number, r: number, t: number) => { k.lathe(x, z, [[y, r * 0.35], [y + r * 0.45, r * 0.9], [y + r, r], [y + r * 1.5, r * 0.86], [y + r * 1.85, r * 0.3]], 'leather', t, 10); k.rod([x, y + r * 1.8, z], [x + 0.2, y + r * 2.25, z], 0.08, 'leather', 45, 4); }; for (let i = 0; i < 5; i++) { const a = i * 1.257; fruit(8 + Math.sin(a) * 2.2, 2.2, 8 + Math.cos(a) * 2.2, 1.35, [12, 11, LEAFPALE, 12, 11][i]!); } fruit(8, 3.9, 8, 1.4, 12); for (let i = 0; i < 7; i++) k.lathe(9.6 + rnd() * 1.4, 7 + rnd() * 1.6, [[4 + rnd() * 0.7, 0.2], [4.5, 0.5], [5.1, 0.2]], 'leather', 16, 7);
    },
    solid: () => [room(4, 0, 4, 12, 4.4, 12)], pick: () => [room(3.4, 0, 3.4, 12.6, 6.4, 12.6)],
  }),
  piece('plate', 'Plate', 'decor', {
    bits: { facing: 0, colour: 5 }, put: 'floor', small: true, cost: [['clay_lump', 1]], makes: 2, also: 'dish dinner tableware', hint: 'Use something on it to serve it, and it with an empty hand to take it off', sound: 'glass', show: { places: [[8, 0.7, 8]], size: 5.4 },
    build(k) { k.lathe(8, 8, [[0, 2.6], [0.25, 3], [0.8, 4.9]], 'plaster', GLAZE, 20, { hide: 4 }); k.lathe(8, 8, [[0.25, 3.02], [0.36, 3.02]], 'plaster', GLAZE + k.cloth - DYED, 20, { hide: 9 }); k.lathe(8, 8, [[0.35, 3], [0.8, 4.75]], 'plaster', GLAZE + k.cloth - DYED, 20, { inside: true, hide: 12 }); k.ring(8, 0.8, 8, 4.8, 0.14, GLAZE + (k.cloth === DYED ? 6 : 0), 20, 'plaster'); const m = STEEL + 1; k.metal(1.2, 0, 4.6, 1.7, 0.2, 11.4, m); k.metal(0.9, 0, 4.2, 2, 0.2, 5.6, m); k.metal(14.2, 0, 4.4, 14.7, 0.2, 11.4, m); k.metal(14, 0, 4.4, 14.9, 0.2, 7.6, m); },
    solid: () => [], pick: () => [room(1, 0, 2, 15, 4, 14)], // as high as whatever lies on it, or one would hit the table
  }),
  piece('globe', 'Globe', 'decor', {
    bits: { facing: 0, finish: 2 }, put: 'floor', small: true, cost: [['planks', 1], ['paper', 2], ['copper_ingot', 1]], also: 'world map earth study', hint: 'Shows a world with a great deal of sea',
    build(k, _v, _j, salt) {
      k.lathe(8, 8, [[0, 3], [0.6, 2.9], [1.1, 1.6], [1.8, 0.7], [2.8, 0.55]], undefined, undefined, 14); const c: V3 = [8, 7.8, 8], tilt = 0.41, f: readonly number[] = [Math.cos(tilt), Math.sin(tilt), 0, c[0], -Math.sin(tilt), Math.cos(tilt), 0, c[1], 0, 0, 1, c[2]], R = 4.1, pts = Array.from({ length: 9 }, (_, i) => { const a = -1.5 + i * 0.375; return [Math.sin(a) * R, Math.max(0.1, Math.cos(a) * R)] as const; }); k.group(f, () => {
        k.lathe(0, 0, pts, 'plaster', GLAZE + 5, 18); const rnd = dice(41); for (let i = 0; i < 26; i++) { const la = (rnd() - 0.45) * 2.1, lo = Math.floor(rnd() * 3) * 2.09 + rnd() * 1.3, s = 0.5 + rnd() * 0.9, p: V3 = [Math.cos(la) * Math.sin(lo) * (R - 0.02), Math.sin(la) * (R - 0.02), Math.cos(la) * Math.cos(lo) * (R - 0.02)], e: V3 = [p[0] * 1.03, p[1] * 1.03, p[2] * 1.03]; k.add({ from: [-s, 0, -s * 0.8], to: [s, 0.16, s * 0.8], tex: PLASTER, tint: [LEAFPALE, 11, 44, 14][i % 4]!, cut: i * 9, round: 7, hide: 8, frame: between(p, e, rnd() * 3) }); }
        k.rod([0, -R - 0.7, 0], [0, R + 0.7, 0], 0.16, 'metal', BRASS, 5); }); k.wire(Array.from({ length: 13 }, (_, i) => { const a = -1.571 - tilt + (i / 12) * 3.1416; return [8 + Math.cos(a) * 4.75, 7.8 + Math.sin(a) * 4.75, 8] as V3; }), 0.24, BRASS, 6);
    },
    solid: () => [room(4, 0, 4, 12, 12, 12)], pick: () => [room(3.4, 0, 3.4, 12.8, 12.8, 12.6)],
  }),
  piece('column', 'Column', 'decor', {
    bits: { style: 0 }, styles: [['plaster', 'Plastered'], ['marble', 'Marble'], ['black', 'Black Marble'], ['green', 'Green Marble'], ['sandstone', 'Sandstone'], ['oak', 'Oak'], ['walnut', 'Walnut'], ['gold', 'Gilded']], put: 'floor', cost: [['ashlar', 1]], also: 'pillar post hall temple', hint: 'Put several on top of each other', sound: 'stone',
    joint: (_v, link, id) => ((link(0, 1, 0) & 255) === id ? 4 : 0) | ((link(0, -1, 0) & 255) === id ? 8 : 0), open: (j) => j & 12,
    build(k, v, j, salt) {
      const [t, c] = ([['plaster', 0], ['marble', 0], ['marble', NERO], ['marble', 49], ['sandstone', 0], ['fine_wood', FINISH], ['fine_wood', FINISH + 4], ['metal', GOLD]] as const)[v.style]!, y0 = j & 8 ? 0 : 3, y1 = j & 4 ? 16 : 12.4, n = 16; k.lathe(8, 8, [[y0, 4.3], [y1, 4.3]], t, c, n, { hide: (j & 8 ? 8 : 0) | (j & 4 ? 4 : 0) });
      // the grain runs on from one flute to the next
      for (let i = 0; i < n; i++) { const a = i * (6.2832 / n); k.rod([8 + Math.sin(a) * 4.25, y0, 8 + Math.cos(a) * 4.25], [8 + Math.sin(a) * 4.25, y1, 8 + Math.cos(a) * 4.25], 0.5, t, c, 5, { hide: 12, cut: (Math.round(i * 1.67 + salt * 5) & 15) | (salt << 5) }); } if (!(j & 8)) { k.part(1.6, 0, 1.6, 14.4, 1.3, 14.4, t, c, { soft: 1 }); k.lathe(8, 8, [[1.3, 5.9], [1.9, 6.1], [2.4, 5.4], [3, 4.8]], t, c, 20); }
      if (!(j & 4)) { k.lathe(8, 8, [[12.4, 4.9], [12.9, 4.7], [13.6, 5.2], [14.4, 6.2]], t, c, 20); k.part(1.4, 14.4, 1.4, 14.6, 16, 14.6, t, c, { soft: 1 }); for (const [x, z] of [[2.6, 2.6], [13.4, 2.6], [2.6, 13.4], [13.4, 13.4]] as const) k.lathe(x, z, [[12.7, 0.5], [13.2, 1.2], [13.9, 1.2], [14.4, 0.8]], t, c, 9); }
    },
    solid: (_v, j) => [room(3.4, 0, 3.4, 12.6, 16, 12.6), ...(j & 8 ? [] : [room(1.6, 0, 1.6, 14.4, 2.4, 14.4)]), ...(j & 4 ? [] : [room(1.4, 13.6, 1.4, 14.6, 16, 14.6)])],
  }),
];

/** The twelve hours on a dial. */
function dialMarks(k: Kit, x: number, y: number, z: number, r: number) { for (let i = 0; i < 12; i++) { const a = i * 0.5236, big = i % 3 === 0; k.group([Math.cos(a), Math.sin(a), 0, x, -Math.sin(a), Math.cos(a), 0, y, 0, 0, 1, z], () => k.part(big ? -0.26 : -0.14, r - (big ? 1.1 : 0.7), 0, big ? 0.26 : 0.14, r, 0.12, 'basalt', 6)); } }
/** Pictures that hang together: how far this one is from the lower left corner and how large the whole is, packed into eight bits: x, y, then width - 1 and height - 1. */
function frameJoint(v: Look, link: Link, id: number): number {
  const same = (x: number, y: number) => { const n = beside(link, v.facing, x, y, 0); return (n & 255) === id && n >> 8 === (v.facing | (v.more << 2)); }; let l = 0, r = 0, d = 0, u = 0; while (l < 3 && same(-l - 1, 0)) l++; while (r < 3 && same(r + 1, 0)) r++; while (d < 3 && same(0, -d - 1)) d++; while (u < 3 && same(0, u + 1)) u++;
  const w = l + r + 1, h = d + u + 1; if (w > 4 || h > 4) return 0; for (let y = -d; y <= u; y++) for (let x = -l; x <= r; x++) if ((x || y) && !same(x, y)) return 0; return l | (d << 2) | ((w - 1) << 4) | ((h - 1) << 6);
}
function picture(k: Kit, v: Look, j: number) {
  const x = j & 3, y = (j >> 2) & 3, w = ((j >> 4) & 3) + 1, h = (j >> 6) + 1, L = x === 0, R = x === w - 1, D = y === 0, U = y === h - 1, f = v.more % 3 === 0 ? { tex: 'metal', tint: GOLD } : { tex: 'fine_wood', tint: FINISH + [0, 7, 4][v.more % 3]! }, m = 0.5, t = w * h > 1 ? 1.9 : 1.5;
  // the canvas stands out further than the panelling of a wall
  k.part(L ? m : 0, D ? m : 0, 0, R ? 16 - m : 16, U ? 16 - m : 16, 0.95, 'plaster', v.more, { glow: 6, cut: x | (y << 2) | ((w - 1) << 4) | ((h - 1) << 6), hide: 0b101111 });
  const bar = (a: number, b: number, c: number, d: number, g: 0 | 1) => { k.part(a, b, 0, c, d, 1.5, f.tex, f.tint, { soft: 3, grain: g }); }; if (D) bar(L ? m : 0, m, R ? 16 - m : 16, m + t, 0); if (U) bar(L ? m : 0, 16 - m - t, R ? 16 - m : 16, 16 - m, 0); if (L) bar(m, D ? m + t : 0, m + t, U ? 16 - m - t : 16, 1); if (R) bar(16 - m - t, D ? m + t : 0, 16 - m, U ? 16 - m - t : 16, 1);
}
