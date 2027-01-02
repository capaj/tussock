import { mat, tone } from '../../data/materials.ts';
import { itemModel, type ItemBox, type V3 } from '../models.ts';

/*
 * What the things are made of that people work with and that nobody can put into a bag. They are measured in centimetres from a spot of their own: x to
 * their left, y upwards, z to the front. At size 1 they are drawn as large as that, and `along` of a Prop is then how many metres above that spot
 * something is held.
 */

export type Look = Partial<ItemBox> & Pick<ItemBox, 'tex'>;
/** A box: its middle, how wide, high and deep it is, and how it is turned. */
export const cm = (x: number, y: number, z: number, w: number, h: number, d: number, look: Look, rot?: V3): ItemBox => ({ from: [8 + (x - w / 2) * 0.16, (y - h / 2) * 0.16, 8 + (z - d / 2) * 0.16], to: [8 + (x + w / 2) * 0.16, (y + h / 2) * 0.16, 8 + (z + d / 2) * 0.16], scale: 2, ...look, ...(rot ? { rot } : {}) });
/** Something long between two places, `w` wide and `d` deep. */
export function rod(a: V3, b: V3, w: number, look: Look, d = w, over = 0): ItemBox {
  const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(x, y, z) || 1;
  return cm((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, l + over, d, look, [Math.atan2(z, y), 0, -Math.asin(Math.max(-1, Math.min(1, x / l)))]);
}
/** A line of such pieces from one place to the next. */
export const chain = (w: number, look: Look, ...at: V3[]): ItemBox[] => at.slice(1).map((p, i) => rod(at[i]!, p, w, look, w, w * 0.5));
/** A ring of `n` pieces around the y axis, or around x when it stands upright. */
export const ring = (r: number, y: number, n: number, w: number, h: number, look: Look, upright = false): ItemBox[] => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2, l = 2 * r * Math.tan(Math.PI / n) + 0.4, c = Math.cos(a) * r, s = Math.sin(a) * r;
  return upright ? cm(0, y + s, c, h, l, w, look, [-a, 0, 0]) : cm(c, y, s, w, h, l, look, [0, -a, 0]);
});
/** Something round that stands upright: two boxes, one of them turned by an eighth. */
export const round = (x: number, y: number, z: number, r: number, h: number, look: Look): ItemBox[] => [cm(x, y, z, r * 1.84, h, r * 1.84, look), cm(x, y, z, r * 1.84, h - 0.1, r * 1.84, look, [0, Math.PI / 4, 0])];
/** Another model as a part of one of these: `at` is where its bottom goes, `size` how many centimetres one block of it is large. */
export const part = (key: string, at: V3, size: number): ItemBox[] => {
  const k = size * 0.01, o = [8 + at[0] * 0.16 - 8 * k, at[1] * 0.16, 8 + at[2] * 0.16 - 8 * k] as const;
  return itemModel(key).boxes.map((b) => ({ ...b, frame: b.frame ? b.frame.map((v, i) => v * k + (i % 4 === 3 ? o[i >> 2]! : 0)) : [k, 0, 0, o[0], 0, k, 0, o[1], 0, 0, k, o[2]] }));
};

// ------------------------------------------------------------------ what they are made of

export const dyed = (tex: string, r: number, g: number, b: number, o: Partial<ItemBox> = {}): Look => ({ ...tone(tex, r, g, b), ...o });
export const OAK = dyed('oak_planks', 0.30, 0.19, 0.09), DARK = dyed('oak_planks', 0.16, 0.095, 0.045), ASH = dyed('birch_planks', 0.50, 0.37, 0.20), BARK: Look = { tex: mat('oak_bark') }, RINGS: Look = { tex: mat('rings_light') };
export const IRON: Look = { tex: mat('metal'), color: [1.0, 1.0, 1.05] }, STEEL: Look = { tex: mat('metal'), color: [1.85, 1.86, 1.92] }, BRASS: Look = { tex: mat('metal'), color: [2.7, 1.3, 0.5] }, EMBER: Look = { ...tone('plaster', 1.0, 0.34, 0.06), glow: 9 };
export const HIDE = dyed('leather', 0.17, 0.08, 0.035), WICKER: Look = { tex: mat('wicker'), color: [0.95, 0.66, 0.36] }, ROPE = dyed('weave', 0.44, 0.34, 0.20), LINEN = dyed('weave', 0.72, 0.68, 0.58), PAPER = dyed('plaster', 0.86, 0.80, 0.64), BONE = dyed('plaster', 0.80, 0.72, 0.54), CLAY = dyed('clay', 0.52, 0.24, 0.13), STONE: Look = { tex: mat('stone'), scale: 3 };
export const LEAF = dyed('moss', 0.09, 0.20, 0.025), WATER = dyed('ice', 0.10, 0.28, 0.38);
