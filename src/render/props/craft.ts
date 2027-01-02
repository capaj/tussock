import { mat, tone } from '../../data/materials.ts';
import { itemModel, type ItemBox, type V3 } from '../models.ts';
import { ASH, BRASS, CLAY, DARK, HIDE, IRON, LINEN, OAK, STEEL, WATER, chain, cm, dyed, part, ring, rod, round, type Look } from './kit.ts';

/** For those who make something: their small tools, and what lies in front of them. */

/** How iron looks on its way from the fire to the cold: grey, then from a dull red to almost white. */
const HEAT: readonly V3[] = [[0.22, 0.03, 0.014], [0.55, 0.07, 0.02], [1.1, 0.16, 0.03], [1.9, 0.44, 0.05], [2.8, 0.82, 0.07], [3.8, 1.35, 0.15]];
/** So many steps there are between cold, which is 0, and as hot as it gets. */
export const HOTTEST = HEAT.length;
const iron = (heat: number): Look => (heat ? { ...tone('plaster', ...HEAT[heat - 1]!), glow: 7 } : { tex: mat('metal'), color: [0.72, 0.70, 0.72] });
const COAL: Look = { tex: mat('coal_ore'), color: [0.30, 0.27, 0.27] };

/** The head of a tool without its handle, lying flat with the place for the handle at the origin: `low` is where that is on the model, `size` how many centimetres a block of it is large. */
const head = (key: string, low: number, size: number) => (look: Look): ItemBox[] => { const keep = itemModel(key).boxes.map((b) => !b.handle); return part(key, [0, -low * size / 16, 0], size).filter((_, i) => keep[i]).map((b) => ({ ...b, ...look })); };
/** What can become of a piece of iron. All of it lies in the plane of x and y, and the tongs have it at the origin. */
const PIECES: Record<string, (look: Look) => ItemBox[]> = {
  bar: (l) => [cm(0, 11, 0, 4.4, 27, 3.2, l)],
  shoe: (l) => { const at = (a: number): V3 => [Math.sin(a) * 8.4, 11 - Math.cos(a) * 9.4, 0]; return Array.from({ length: 8 }, (_, i) => { const a = -2.5 + i * 0.625; return rod(at(a), at(a + 0.625), 4, l, 2.2, 1.4); }); },
  blade: (l) => [cm(0, 2, 0, 2.8, 9, 1.8, l), cm(0, 22, 0, 6.6, 33, 2.4, l), cm(0, 40, 0, 4.4, 5, 2, l), cm(0, 43.4, 0, 2.2, 3.4, 1.8, l)],
  axe: head('iron_axe', 9.4, 50), pick: head('iron_pick', 11.4, 46), hoe: head('iron_hoe', 12.4, 58), shovel: head('iron_shovel', 9, 62),
};
/** The name of such a piece as hot as that. */
export const hot = (piece: string, heat: number) => `hot_${piece}_${heat}`;

// ------------------------------------------------------------------ for masons

const ROUGH = dyed('stone', 0.42, 0.39, 0.33, { scale: 2 }), HEWN = dyed('marble', 0.54, 0.50, 0.42, { scale: 2 }), SHADE = dyed('marble', 0.17, 0.155, 0.13), MORTAR = dyed('plaster', 0.30, 0.29, 0.27, { scale: 3 }), FRESH = dyed('plaster', 0.76, 0.615, 0.465, { scale: 3 });
/** What walls are covered with, by the block they are made of: as long as it is wet it is a little darker. */
export const WASHES: Record<string, Look> = { plaster: FRESH, sandstone: dyed('plaster', 0.57, 0.345, 0.147, { scale: 3 }), ochre: dyed('plaster', 0.52, 0.215, 0.075, { scale: 3 }) };
const WET: [string, Look][] = [['mortar', MORTAR], ...Object.entries(WASHES)];
/** What they make of a block of stone, step by step until it is done: somebody with a hat and a nose, or a cat. Its front is towards them, which is -z. */
const shoulders = [cm(0, 4.5, 0, 33, 9, 21, HEWN), cm(0, 9.8, 0, 26, 2.6, 16, HEWN)], face = cm(0, 22, 0, 21, 23, 20, HEWN), foot = cm(0, 2.5, 0, 27, 5, 29, HEWN), body = [cm(0, 14, 3.5, 17, 18, 18, HEWN), cm(0, 12.5, -5.5, 12, 15, 5, HEWN), cm(0, 29, -3, 17, 13, 14, HEWN)];
const BUSTS: ItemBox[][] = [
  [cm(0, 6, 0, 33, 12, 27, ROUGH), cm(0, 23.5, 0, 27, 24, 25, ROUGH), cm(1, 23, -0.6, 27.6, 18, 25, ROUGH, [0, 0.07, 0.02])],
  [cm(0, 5, 0, 33, 10, 23, ROUGH), cm(0, 22, 0, 22.4, 24, 21.4, ROUGH), cm(0, 19.5, -12.4, 8, 12, 6.4, ROUGH), cm(0, 33.4, 0, 30, 5, 28, ROUGH)],
  [...shoulders, face, cm(0, 19, -12.2, 5.4, 9.6, 5.6, HEWN), cm(0, 26.6, -10.6, 18, 2.6, 2, HEWN), cm(0, 32.2, 0, 31, 2.6, 29, HEWN), cm(0, 36, 0, 20, 6.4, 19, ROUGH)],
  [...shoulders, face, cm(0, 19, -12.2, 5, 9, 5.4, HEWN), cm(0, 26.6, -10.6, 18, 2.4, 1.8, HEWN), cm(0, 32.2, 0, 31, 2.2, 29, HEWN), cm(0, 36, 0, 19, 6.4, 18, HEWN), cm(0, 34, 0, 19.6, 1.6, 18.6, SHADE), ...[1, -1].flatMap((s) => [cm(s * 5.6, 23.6, -10.05, 4.2, 2.8, 0.6, SHADE), cm(s * 8, 10.6, -7.6, 8, 1.6, 2, HEWN, [0, 0, -s * 0.5])]), cm(0, 12.9, -10.1, 8.4, 1.4, 0.6, SHADE)],
], CATS: ItemBox[][] = [
  [cm(0, 4, 0, 31, 8, 30, ROUGH), cm(0, 17, 2, 23, 22, 24, ROUGH), cm(0, 29, -2, 21, 14, 19, ROUGH, [0, 0.05, 0])],
  [foot, cm(0, 14, 2, 19, 20, 22, ROUGH), cm(0, 30, -3, 18, 17, 15, ROUGH)],
  [foot, ...body, ...[1, -1].flatMap((s) => [cm(s * 5.6, 36.6, -2.4, 5, 5, 3.6, HEWN), cm(s * 4, 7.4, -9.6, 5, 5, 6, HEWN)]), cm(10.6, 7, 4, 4, 4, 18, HEWN)],
  [foot, ...body, ...[1, -1].flatMap((s) => [cm(s * 5.8, 36.2, -2.4, 4.4, 5, 3.4, HEWN), cm(s * 5.8, 39.2, -2.4, 2.2, 2.2, 2.6, HEWN), cm(s * 4, 7, -9.6, 4.6, 4, 6, HEWN), cm(s * 4.4, 30.8, -10.1, 3.4, 3.2, 0.6, SHADE), cm(s * 6, 25.8, -10.4, 6, 0.5, 0.6, SHADE, [0, 0, s * 0.16])]), cm(0, 26.4, -10.6, 7, 4.4, 2.2, HEWN), cm(0, 28.2, -11.8, 2.2, 1.5, 1, SHADE), cm(10.6, 7, 4, 3.6, 3.6, 18, HEWN), cm(7.4, 7, -6.6, 9, 3.6, 3.6, HEWN), cm(0, 20.6, -7.6, 13, 1.8, 3, SHADE)],
];
/** A brick, and a pile of them that nobody has tidied up. Hardly two of them have the same colour. */
const FIRED = [[0.31, 0.088, 0.047], [0.235, 0.060, 0.034], [0.365, 0.125, 0.064]].map(([r, g, b]) => dyed('plaster', r!, g!, b!, { scale: 3 })), GREY: Look[] = [1.3, 0.8, 1.9].map((k) => ({ tex: mat('stone'), color: [k, k * 0.98, k * 0.93], scale: 2 }));
const brick = (look: Look) => cm(0, 0, 0, 23, 7.6, 7.4, look);
const pile = (looks: Look[]): ItemBox[] => ([[-6.4, 3.8, 0, 0], [6.4, 3.8, 0.6, 0.05], [0, 12, -6.6, 1.63], [0.6, 12, 6.4, 1.53], [-6, 20.2, -0.4, 0.10], [6.6, 20.2, 0.5, -0.06], [17, 3.8, -13, 2.3], [-3, 28.2, 1, 0.5]] as const).map(([x, y, z, a], i) => cm(x, y, z, 11, 7.4, 23, looks[(i * 2 + (i >> 1)) % 3]!, [0, a, 0]));

// ------------------------------------------------------------------ for weavers

/** The colours of wool there are, and which two others go well with each of them. */
export const WOOLS: Record<string, readonly [string, string]> = { white: ['russet', 'indigo'], ochre: ['russet', 'white'], russet: ['ochre', 'white'], rose: ['white', 'indigo'], moss: ['ochre', 'white'], teal: ['white', 'ochre'], indigo: ['rose', 'white'], charcoal: ['ochre', 'russet'] };
const wool = (c: string): Look => ({ tex: mat('wool'), color: itemModel(`wool_${c}`).boxes[0]!.color, scale: 1.5 }), woven = (c: string): Look => { const [r, g, b] = itemModel(`wool_${c}`).boxes[0]!.color!; return dyed('weave', r * 0.62, g * 0.62, b * 0.62, { scale: 3 }); };
/** Where the stripes of a cloth are that is 62 cm wide, how wide they are, and in which of its two other colours. */
const STRIPES = [[-26.5, 4, 0], [-22.6, 1.5, 1], [-12.5, 2, 1], [-4, 1.4, 1], [0, 5, 0], [4, 1.4, 1], [12.5, 2, 1], [22.6, 1.5, 1], [26.5, 4, 0]] as const;
/** A striped cloth, `k` times as wide as that, from `a` to `b` along y, around something round at `a` that is `r` thick and `low` under its surface, with the threads it is made of going on for `far`. One sees it from -z. */
const cloth = (c: string, k: number, a: number, b: number, r: number, low: number, far: number, lined: boolean): ItemBox[] => {
  const two = WOOLS[c]!, own = woven(c), other = two.map(woven), at = (x: number) => STRIPES.find(([s, w]) => Math.abs(x - s) <= w / 2 + 0.4);
  return [
    cm(0, (a + b) / 2, 0.5, 62 * k, b - a, 1, own), cm(0, a, low, 62.4 * k, r, r, own), ...STRIPES.flatMap(([x, w, i]) => [cm(x * k, (a + b) / 2, 0.45, w * k, b - a, 1.2, other[i]!), cm(x * k, a, low, w * k, r + 0.5, r + 0.5, other[i]!)]),
    ...(lined ? [cm(0, b + far / 2, 0.7, 62 * k, far, 0.5, dyed('weave', 0.20, 0.16, 0.11))] : []), ...Array.from({ length: 21 }, (_, i) => { const x = (i - 10) * 2.95, s = at(x); return cm(x * k, b + far / 2, 0.3, 0.9, far, 0.7, s ? other[s[2]]! : own); }),
  ];
};
/** One row after the other across it: every other one is in another colour. */
const rows = (c: string, k: number, n: number): ItemBox[] => Array.from({ length: n }, (_, i) => cm(0, -3 * i - 2.25, 0.35, 61 * k, 1.5, 1.2, woven(WOOLS[c]![0])));

export const CRAFT: Record<string, ItemBox[]> = {
  ...Object.fromEntries(Object.entries(PIECES).flatMap(([k, make]) => Array.from({ length: HOTTEST + 1 }, (_, i) => [hot(k, i), make(iron(i))]))),
  // a hammer for one hand, held at the origin. Its face is on the +x side, the narrow end opposite
  forge_hammer: [rod([0, -10, 0], [0, 38, 0], 3, ASH), cm(0, -9, 0, 3.6, 3, 3.6, ASH), cm(0, 35, 0, 8, 6.4, 6.4, IRON), cm(5.4, 35, 0, 4, 7.6, 7.6, IRON), cm(7.8, 35, 0, 1.2, 7, 7, STEEL), cm(-5, 35, 0, 4, 5, 6, IRON), cm(-7.6, 35, 0, 2.6, 2.6, 6, STEEL), cm(0, 38.6, 0, 2, 1, 3.4, STEEL)],
  // tongs: one hand has both handles at the origin, the jaws end 42 cm further up
  tongs: [...[1, -1].flatMap((s) => [rod([s * 3, -13, 0], [s * 1.8, 8, 0], 1.7, IRON, 1.9, 0.6), rod([s * 1.8, 8, 0], [-s * 1, 27, 0], 1.7, IRON, 1.9, 0.6), rod([-s * 1, 26, 0], [-s * 3, 33, 0], 1.9, IRON, 2.2, 0.8), rod([-s * 3, 33, 0], [-s * 2.5, 43, 0], 1.8, IRON, 2.6, 0.6)]), cm(0, 25.6, 0, 3.4, 3.4, 3, STEEL)],
  // a basket of iron on three legs with glowing coals, as it stands beside an anvil
  brazier: [
    ...[0, 1, 2].map((i) => { const a = i * 2.094 + 0.5; return rod([Math.cos(a) * 14, 0, Math.sin(a) * 14], [Math.cos(a) * 9, 42, Math.sin(a) * 9], 2, IRON); }), ...ring(9.6, 16, 6, 1.4, 1.6, IRON),
    ...round(0, 40, 0, 10, 3, IRON), ...ring(12, 44.5, 8, 1.4, 3, IRON), ...ring(13.4, 50, 8, 1.6, 3.4, IRON), ...Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) * Math.PI / 4; return rod([Math.cos(a) * 11, 41, Math.sin(a) * 11], [Math.cos(a) * 14, 52, Math.sin(a) * 14], 1.6, IRON); }),
    ...round(0, 45, 0, 11.6, 8, iron(4)), ...Array.from({ length: 13 }, (_, i) => { const a = i * 2.4, r = Math.sqrt((i + 0.3) / 13) * 11; return cm(Math.cos(a) * r, 49.4 + 1.4 * Math.sin(i * 1.7), Math.sin(a) * r, 5.4, 4.6, 5, i % 3 === 1 ? iron(i % 2 ? 4 : 5) : COAL, [0.5 * Math.sin(i), i * 0.9, 0.4 * Math.cos(i)]); }),
  ],
  // half a barrel full of water, for iron that is done
  quench_tub: [
    ...round(0, 1.2, 0, 13, 2.4, DARK), ...Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return cm(Math.cos(a) * 13.8, 17, Math.sin(a) * 13.8, 2, i % 4 === 1 ? 35 : 34, 7.8, i % 3 ? OAK : DARK, [0, -a, 0]); }),
    ...[7, 26].flatMap((y) => ring(15, y, 12, 0.8, 2.6, IRON)), ...round(0, 28.4, 0, 13, 1, WATER),
  ],
  // sparks. Those of one blow fly apart, so that at full size they are a metre away from where they began; others fly by themselves, each of them a streak along y
  spark: [cm(0, 0, 0, 1, 6.5, 1, iron(6))],
  sparks: Array.from({ length: 11 }, (_, i) => { const a = i * 2.4 + 0.3, up = 0.10 + 0.75 * ((i * 0.618) % 1), out = Math.sqrt(1 - up * up), far = 58 + 42 * ((i * 0.382) % 1), to: V3 = [Math.cos(a) * out, up, Math.sin(a) * out]; return rod([to[0] * (far - 15), to[1] * (far - 15), to[2] * (far - 15)], [to[0] * far, to[1] * far, to[2] * far], 1.7, iron(i % 3 ? 6 : 5)); }),
  // those that a grindstone throws off, as one sees them for a moment: away from the origin along z and up, and then down in a bow. There are three of them, one after the other
  ...Object.fromEntries([0, 1, 2].map((v) => [`spark_jet_${v}`, Array.from({ length: 30 }, (_, i) => {
    const q = (k: number) => { const x = Math.sin((i + v * 31) * k + v) * 4375.85; return x - Math.floor(x); }, at = 0.02 + 0.36 * ((i + q(3.1)) / 30) ** 1.25, side = (q(5.7) - 0.5) * 2.3, up = 1.15 + 0.75 * q(7.3), on = 1.75 + 0.75 * q(9.1), x0 = (q(2.3) - 0.5) * 20, spot = (s: number): V3 => [x0 + side * s * 100, (up * s - 4.9 * s * s) * 100, on * s * 100];
    return rod(spot(at), spot(at + 0.030 + 0.022 * q(4.4)), 0.85 - 0.8 * at, iron(at > 0.26 || i % 5 === 0 ? 5 : 6));
  })])),
  // where the edge touches the stone: it lies along y
  spark_line: [cm(0, 0, 0, 1.2, 24, 1.2, iron(6))],
  ember: [cm(0, 0, 0, 2.2, 2.2, 2.2, iron(5), [0.6, 0.5, 0])], embers: [[0, 0, 0], [7, 5, -3], [-6, 9, 2], [3, 15, 4]].map(([x, y, z], i) => cm(x!, y!, z!, 2 - 0.25 * i, 2 - 0.25 * i, 2 - 0.25 * i, iron(i % 2 ? 4 : 5), [0.6, 0.5 + i, 0])),
  // an iron rod to poke a fire with, held at the origin, with a hook at its end
  poker: [...chain(1.3, IRON, [0, -11, 0], [3, -14, 0], [2.4, -18, 0], [-2.4, -18, 0], [-3, -14, 0], [0, -11, 0]), rod([0, -12, 0], [0, 78, 0], 1.9, IRON), cm(0, 1, 0, 3.2, 12, 3.2, HIDE), rod([0, 76, 0], [0, 90, 0], 2.1, iron(2)), rod([0, 89, 0], [6, 92, 0], 2, iron(3)), rod([5.6, 92, 0], [6.6, 87, 0], 1.8, iron(3))],
  // the two boards of a pair of bellows, hinged at the origin with the handles at the other end, and the leather between them. The nose belongs to the lower one
  bellows_low: [cm(0, 7, 0, 13, 8, 1.8, OAK), cm(0, 18, 0, 20, 17, 1.8, OAK), cm(0, 28, 0, 13, 6, 1.8, OAK), cm(0, 36, 0, 4.4, 14, 2.4, DARK), cm(0, 2, 1, 7, 6, 4, DARK), rod([0, 0, 0.6], [0, -12, 0], 3, IRON), rod([0, -11, 0], [0, -21, 0], 2.2, IRON), ...[12, 24].map((y) => cm(0, y, -1.1, 15, 1, 0.6, BRASS))],
  bellows_top: [cm(0, 7, 0, 13, 8, 1.8, OAK), cm(0, 18, 0, 20, 17, 1.8, OAK), cm(0, 28, 0, 13, 6, 1.8, OAK), cm(0, 36, 0, 4.4, 14, 2.4, DARK), ...[12, 24].map((y) => cm(0, y, 1.1, 15, 1, 0.6, BRASS)), cm(0, 18, 1.2, 4, 4, 1, BRASS, [0, 0, 0.785])],
  bellows_fold: [cm(0, 7.4, 0, 11.6, 9, 1.5, HIDE), cm(0, 18, 0, 18.6, 16, 1.5, HIDE), cm(0, 27.6, 0, 11.6, 5, 1.5, HIDE)],
  // what lies under the left foot of somebody at a grindstone: its hinge is the origin, and it runs along z
  treadle: [cm(0, 1.2, 14, 13, 2.2, 29, OAK), ...[6, 14, 22].map((z) => cm(0, 2.6, z, 11, 0.8, 2.4, DARK)), cm(0, 1, 0, 16, 2.6, 2.6, IRON)],
  // the turning part of a grindstone, a little larger than the one that stands still underneath. Its axle is the origin and runs along x
  grindwheel: [
    ...Array.from({ length: 8 }, (_, i) => cm(0, 0, 0, i % 2 ? 38.6 : 38.8, 84.2, 16.8, { tex: mat('ashlar'), scale: 0.5 }, [(i * Math.PI) / 8, 0, 0])),
    ...[1, -1].flatMap((s) => [cm(s * 19.6, 0, 0, 1.6, 17, 17, IRON), cm(s * 19.6, 0, 0, 1.5, 16.6, 16.6, IRON, [Math.PI / 4, 0, 0]), cm(s * 20.8, 0, 0, 2.4, 7, 7, STEEL), ...[0, 1, 2, 3].map((i) => cm(s * 19.5, Math.cos(i * 1.571) * 26, Math.sin(i * 1.571) * 26, 1, 20, 4, { tex: mat('ashlar'), color: [0.45, 0.42, 0.38] }, [i * 1.571, 0, 0]))]),
  ],
  // a mallet that is round, so that it does not matter which side hits, and a chisel: both are held at the origin, and its edge is 18 cm from there, the other end 10
  mason_mallet: [rod([0, -8, 0], [0, 17, 0], 2.8, ASH), cm(0, -8.4, 0, 3.6, 2.4, 3.6, ASH), ...round(0, 22.5, 0, 6.2, 11, OAK), ...round(0, 28.4, 0, 5.2, 1.6, DARK), ...round(0, 16.4, 0, 5, 2, DARK)],
  mason_chisel: [rod([0, -9, 0], [0, 12, 0], 2.5, IRON), cm(0, -9.4, 0, 3.4, 1.6, 3.4, STEEL), cm(0, 13, 0, 3.8, 6, 1.9, STEEL), cm(0, 17, 0, 4.6, 2.2, 1, STEEL)],
  // a low bench that stands on a stonecutter over its blade, and the stone on it from the raw block to the end
  mason_banker: [cm(0, 10.2, -8.6, 56, 2.2, 16.8, OAK), cm(0, 10.2, 8.6, 56, 2.2, 16.8, OAK), cm(0, 4.6, -15, 54, 9, 2.4, DARK), cm(0, 4.6, 15, 54, 9, 2.4, DARK), ...[1, -1].map((s) => cm(s * 26, 4.6, 0, 2.4, 9, 28, DARK)), ...[1, -1].flatMap((s) => [8.6, -8.6].map((z) => cm(s * 23, 11.5, z, 1.6, 0.6, 1.6, IRON)))],
  sculpture_raw: [cm(0, 18, 0, 33, 36, 28, ROUGH), cm(1.4, 18.6, 0, 33, 30, 28.6, ROUGH, [0, 0.05, 0.01]), cm(-2, 35, 1, 27, 4, 23, ROUGH, [0.03, 0.09, 0.02])],
  ...Object.fromEntries([...BUSTS.map((b, i) => [`sculpture_bust_${i}`, b] as const), ...CATS.map((b, i) => [`sculpture_cat_${i}`, b] as const)]),
  // a trowel, held at the origin. Its blade is 3 cm further ahead and lies in the plane of x and y; and what is on it
  mason_trowel: [rod([0, -7, 0], [0, 6, 0], 3.2, ASH), cm(0, 6.2, 0, 2.2, 1.6, 2.2, STEEL), rod([0, 6, 0], [0, 10, 2.8], 1.4, IRON), cm(0, 13, 3, 14.5, 7, 0.9, STEEL), cm(0, 19.5, 3, 11.4, 7, 0.9, STEEL), cm(0, 25, 3, 7.4, 5, 0.9, STEEL), cm(0, 28.6, 3, 3.6, 3, 0.9, STEEL)],
  ...Object.fromEntries(WET.map(([k, l]) => [`${k}_dab`, [cm(0, 17, 4.8, 9.4, 11, 2.8, l), cm(0.6, 16.4, 6.4, 6, 7, 1.6, l, [0.1, 0, 0.3])]])),
  // the board that the left hand has under it, held at the origin
  ...Object.fromEntries(WET.map(([k, l]) => [`${k}_board`, [rod([0, -6, 0], [0, 8, 0], 3.2, ASH), cm(0, 9.6, 0, 29, 1.8, 29, OAK), cm(0, 8.2, 0, 27, 1.4, 4, DARK), cm(3, 12.4, 1, 18, 4.2, 16, l, [0, 0.3, 0]), cm(4, 15.4, 2, 11, 3, 10, l, [0.05, 0.9, 0.04])]])),
  ...Object.fromEntries(WET.map(([k, l]) => [`${k}_tub`, [...Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return cm(Math.cos(a) * 15.4, 11, Math.sin(a) * 15.4, 2, i % 4 === 1 ? 24 : 22, 8.6, i % 3 ? OAK : DARK, [0, -a, 0]); }), ...[5, 17].flatMap((y) => ring(16.4, y, 12, 0.8, 2.4, IRON)), ...round(0, 9, 0, 10.8, 17, l), cm(2, 18.2, 1, 13, 3, 11, l, [0, 0.5, 0.05])]])),
  brick_pile: pile(FIRED), stone_pile: pile(GREY), ...Object.fromEntries([0, 1, 2].flatMap((i) => [[`new_brick_${i}`, [brick(FIRED[i]!)]], [`new_stone_${i}`, [brick(GREY[i]!)]]])),
  // what a trowel leaves on a wall: the origin is on its surface, and it lies in the plane of x and y
  mortar_smear: [cm(0, 0, 0, 27, 6.4, 1, MORTAR), cm(1, 0.6, 0, 22, 8, 0.8, MORTAR, [0, 0, 0.06])], ...Object.fromEntries(Object.entries(WASHES).map(([k, l]) => [`${k}_smear`, [cm(0, 0, 0, 16, 33, 0.8, l), cm(0.8, 1.6, 0, 18, 26, 0.6, l, [0, 0, 0.04]), cm(-1, 0.6, 0, 11, 37, 0.6, l, [0, 0, -0.03])]])),
  // cloth in all the colours that wool has: on a loom, where it lies in front of them, and in a small frame that stands on a table. The origin is where its last row is, and y goes on along the threads
  ...Object.fromEntries(Object.keys(WOOLS).flatMap((c) => [
    [`loom_cloth_${c}`, cloth(c, 1, -14.6, 0, 21.6, 7.3, 17, true)], [`loom_rows_${c}`, rows(c, 1, 1)], [`frame_cloth_${c}`, cloth(c, 0.9, -12.5, 0, 10, 2, 25, false)], [`frame_rows_${c}`, rows(c, 0.9, 3)], [`weft_${c}`, [cm(0, 0.75, 0.3, 55, 1.5, 1.3, woven(WOOLS[c]![0]))]], [`weft_own_${c}`, [cm(0, 0.75, 0.3, 55, 1.5, 1.3, woven(c))]],
    [`shuttle_${c}`, [cm(0, 0, 0, 14, 3.4, 5.4, DARK), ...[1, -1].flatMap((s) => [cm(s * 9, 0, 0, 5, 2.6, 4, DARK), cm(s * 12.4, 0, 0, 3, 1.8, 2.4, BRASS)]), cm(0, 1.3, 0, 9, 2.4, 3.2, woven(WOOLS[c]![0]))]],
    [`distaff_${c}`, [rod([0, -14, 0], [0, 84, 0], 2.6, ASH), ...round(0, 69, 0, 8.8, 19, wool(c)), ...round(0, 80, 0, 6.4, 6, wool(c)), ...round(0, 57.6, 0, 6.2, 6, wool(c)), cm(0, 69, 0, 17.4, 2, 17.4, woven(WOOLS[c]![0]), [0.16, 0.4, 0.16]), cm(0, 63, 0, 17, 2, 17, woven(WOOLS[c]![0]), [-0.16, 0.4, -0.14]), cm(0, 75.6, 0, 16.6, 2, 16.6, woven(WOOLS[c]![0]), [-0.1, 0.4, 0.12]), cm(3, 62, -9.6, 2, 12, 1, woven(WOOLS[c]![0]), [0, 0, 0.2]), cm(-2.6, 61, -9.6, 2, 13, 1, woven(WOOLS[c]![0]), [0, 0, -0.14])]],
    ...[0, 1, 2, 3].map((i) => [`spindle_${c}_${i}`, [rod([0, -28, 0], [0, 0, 0], 1.7, ASH), cm(0, 0, 0, 2.6, 1.2, 2.6, ASH), ...round(0, -22.6, 0, 5.6, 2.8, CLAY), cm(3.7, -22.6, 0, 2.2, 3.2, 3, LINEN), cm(-3.7, -22.6, 0, 2.2, 3.2, 1.2, DARK), ...round(0, -14, 0, 2 + i * 0.95, 9 + i * 1.6, woven(c))]] as const),
  ])),
  weave_frame: [...[1, -1].flatMap((s) => [cm(s * 31, 1.6, 0, 4.4, 3.2, 27, DARK), cm(s * 31, 25, 0, 3.6, 46, 3.6, OAK), cm(s * 32.6, 9.5, 2, 3, 3.6, 3.6, DARK), cm(s * 33.4, 47.6, 0, 3, 5.6, 5.6, DARK)]), cm(0, 47.6, 0, 66, 4, 4, OAK), cm(0, 9.5, 2, 64, 3, 3, DARK)],
  // a comb as wide as the cloth, with which they beat the last row against the others. Its teeth end at the origin, and the hands have the bar on top of it
  weave_beater: [cm(0, 13, 0, 66, 4.8, 4.8, ASH), ...[1, -1].map((s) => cm(s * 23, 13, 0, 11, 5.6, 5.6, HIDE)), cm(0, 1.2, 0, 60, 1.8, 1.6, ASH), ...Array.from({ length: 15 }, (_, i) => cm((i - 7) * 4, 6, 0, 1.1, 10, 1.2, ASH)), ...[1, -1].map((s) => cm(s * 31, 6, 0, 2.6, 13.4, 2.8, ASH))],
};
