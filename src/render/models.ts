import { mat, tone } from '../data/materials.ts';
import { PALETTE } from '../data/palette.ts';
import { ITEMS } from '../game/items.ts';
import { BREWS, EFFECT, type Brew } from '../game/potions.ts';
import { SPECIES, type MobKey } from '../entity/species.ts';
import { otherHalf } from '../game/furnish.ts';
import * as B from '../world/blocks.ts';
import { COVERS } from '../world/covers.ts';
import { PIECE } from '../world/furniture.ts';
import { HUNG } from '../world/jobwork.ts';
import { THREADS } from '../world/minework.ts';
import { brushModel, sampleOf } from '../world/samples.ts';
import { moved, placed, type Frame, type ModelBox } from '../world/shapes.ts';

export { tone };
export type V3 = [number, number, number];
/** One box of an item, in sixteenths of a block. */
export interface ItemBox {
  /** The grip or guard of a tool, outside its striking surface. */
  handle?: boolean;
  from: V3;
  to: V3;
  tex: number | number[];
  /** Multiplies the texture; linear. */
  color?: V3;
  glow?: number;
  /** Turn about the centre of the box: x, then y, then z. */
  rot?: V3;
  /** Texture repeats per block relative to the world. */
  scale?: number;
  // ---- fine work, see world/joinery.ts and data/palette.ts
  cut?: number;
  grain?: 0 | 1 | 2;
  soft?: number;
  taper?: readonly [number, number];
  /** Where the part goes in the end: three rows of a matrix, in sixteenths. */
  frame?: Frame;
  /** What was done to its surface, see PALETTE. */
  sheen?: number;
  /** It is one of the sides of something round: how far that turns from the middle of the side to its edge, in degrees. */
  curve?: number;
}
/** How an item sits in the hand, in a slot and on the ground. */
export type Pose = 'block' | 'flat' | 'tool' | 'plant' | 'lamp';
export interface ItemModel {
  boxes: ItemBox[];
  pose: Pose;
  /** Radians to turn a tool about its handle, so that what it works with leads. The edges of most are on the +x side already; what is as broad as a shovel or a trident shows its breadth. */
  turn?: number;
}

const box = (from: V3, to: V3, look: Partial<ItemBox> & Pick<ItemBox, 'tex'>, rot?: V3): ItemBox => ({ from, to, scale: 2, ...look, ...(rot ? { rot } : {}) });
const wood = { tex: mat('pine_planks') }, pale = { tex: mat('birch_planks') }, iron = { tex: mat('metal'), color: [1.85, 1.86, 1.92] as V3 }, copper = { tex: mat('metal'), color: [2.7, 1.16, 0.6] as V3 }, gold = { tex: mat('metal'), color: [3.4, 2.3, 0.75] as V3 };
const leather = tone('leather', 0.17, 0.08, 0.035), cream = tone('plaster', 0.8, 0.7, 0.5);

/** Colours of the shared palette, as the block shader applies them. */
export const TINT: V3[] = PALETTE.map((p) => [p[0], p[1], p[2]]);

const HEADS: Record<string, Partial<ItemBox> & Pick<ItemBox, 'tex'>> = {
  wood: { tex: mat('oak_planks') }, stone: { tex: mat('stone'), scale: 3 }, copper, iron, gold, netherite: { tex: mat('metal'), color: [0.43, 0.32, 0.45] }, aurorite: { tex: mat('ice'), color: [0.42, 1.0, 1.08], scale: 1.2 },
};

function toolBoxes(kind: string, head: Partial<ItemBox> & Pick<ItemBox, 'tex'>): ItemBox[] {
  const handle = (top: number, w = 0.85): ItemBox[] => [box([8 - w, -1, 8 - w], [8 + w, top, 8 + w], { ...wood, handle: true }), box([8 - w - 0.22, 0, 8 - w - 0.22], [8 + w + 0.22, 3.6, 8 + w + 0.22], { ...leather, handle: true })];
  switch (kind) {
    case 'pick': return [...handle(14), box([6.2, 12.2, 6.3], [9.8, 15.4, 9.7], head), box([2.2, 12.9, 6.9], [6.6, 15, 9.1], head, [0, 0, 0.16]), box([9.4, 12.9, 6.9], [13.8, 15, 9.1], head, [0, 0, -0.16]), box([-0.9, 11.7, 7.3], [3, 13.6, 8.7], head, [0, 0, 0.42]), box([13, 11.7, 7.3], [16.9, 13.6, 8.7], head, [0, 0, -0.42])];
    case 'axe': return [...handle(15.4), box([6.4, 10.4, 6.6], [9.6, 14.6, 9.4], head), box([9.2, 10, 7], [12.6, 15, 9], head), box([12.2, 8.8, 7.4], [14, 16, 8.6], head), box([4.6, 11.4, 7], [6.6, 13.6, 9], head)];
    case 'shovel': return [...handle(11), box([6.6, 9.6, 6.9], [9.4, 11.6, 9.1], head), box([5.1, 11, 7.35], [10.9, 16.6, 8.65], head), box([6.1, 16.2, 7.5], [9.9, 17.8, 8.5], head)];
    case 'hoe': return [...handle(14.6), box([6.6, 13, 6.7], [9.6, 15.2, 9.3], head), box([2.2, 13.3, 7], [7, 14.9, 9], head), box([1.4, 10.6, 7.1], [3, 14.7, 8.9], head, [0, 0, -0.12])];
    default: return [ // blade
      box([7.15, -2.2, 7.15], [8.85, 2.4, 8.85], { ...leather, handle: true }), box([6.8, -3.4, 6.8], [9.2, -1.8, 9.2], { ...head, handle: true }), box([4.4, 2.2, 6.9], [11.6, 3.6, 9.1], { ...head, handle: true }), box([6.7, 3.4, 7.45], [9.3, 15.2, 8.55], head), box([7.7, 3.6, 7.2], [8.3, 13.8, 8.8], { ...head, color: head.color ? [head.color[0] * 0.6, head.color[1] * 0.6, head.color[2] * 0.6] : [0.6, 0.6, 0.6] }), box([7.15, 14.6, 7.55], [8.85, 16.6, 8.45], head), box([7.55, 16.4, 7.62], [8.45, 17.8, 8.38], head)];
  }
}
/** Where the string of a bow is held that is drawn 0..1, in sixteenths. */
export const nockAt = (draw: number) => 10.7 + 6 * draw;
/** A bow drawn 0..1. The string is on the +x side. */
export function bowBoxes(draw: number): ItemBox[] {
  const yew = tone('pine_planks', 0.36, 0.13, 0.035), out: ItemBox[] = [box([7, 5.2, 7], [9, 10.8, 9], leather)], k = draw;
  const seg = (ax: number, ay: number, bx: number, by: number, w: number, look: typeof yew) => { const l = Math.hypot(bx - ax, by - ay), x = (ax + bx) / 2, y = (ay + by) / 2; out.push(box([x - w, y - l / 2 - w * 0.55, 8 - w * 0.9], [x + w, y + l / 2 + w * 0.55, 8 + w * 0.9], look, [0, 0, Math.atan2(ax - bx, by - ay)])); };
  const limb: [number, number][] = [[8, 2], [8.25 + 0.3 * k, 4.6 - 0.1 * k], [9.1 + 1.0 * k, 7 - 0.4 * k], [10.4 + 2.0 * k, 9.0 - 1.0 * k], [10.9 + 2.6 * k, 10.0 - 1.4 * k]], nock = nockAt(k);
  for (const s of [1, -1]) {
    limb.slice(1).forEach(([x, y], i) => { const [px, py] = limb[i]!; seg(px, 8 + py * s, x, 8 + y * s, [0.8, 0.68, 0.55, 0.46][i]!, yew); });
    const [tx, ty] = limb[4]!;
    seg(tx, 8 + (ty - 0.5) * s, nock, 8, 0.1, cream);
  }
  return out;
}
export const arrowBoxes = (): ItemBox[] => [box([7.55, 0, 7.55], [8.45, 14, 8.45], pale), box([7.1, 13.6, 7.3], [8.9, 15.4, 8.7], { tex: mat('slate'), scale: 3 }), box([7.5, 15, 7.6], [8.5, 16.6, 8.4], { tex: mat('slate'), scale: 3 }), box([6.8, 0.6, 7.9], [9.2, 3.4, 8.1], tone('plaster', 0.62, 0.14, 0.06)), box([7.9, 0.6, 6.8], [8.1, 3.4, 9.2], tone('plaster', 0.72, 0.66, 0.52))];
/** An arrow in flight has a stouter shaft and broad pale vanes, or nobody would see it come from the front. `on`: the colour of what its head is dipped in. */
export const flightBoxes = (on?: V3): ItemBox[] => {
  const vane = tone('plaster', 0.92, 0.90, 0.82), head = on ? tone('plaster', ...(on.map((k) => Math.min(1, k * 1.8)) as V3)) : tone('plaster', 0.34, 0.35, 0.38);
  return [box([7.4, 0, 7.4], [8.6, 14, 8.6], pale), box([7.1, 13.4, 7.1], [8.9, 15.4, 8.9], head), box([7.5, 15, 7.5], [8.5, 16.8, 8.5], head), box([5.2, 0.3, 7.8], [10.8, 4.4, 8.2], vane), box([7.8, 0.3, 5.2], [8.2, 4.4, 10.8], vane)];
};

const FLOWER: V3[] = [[0.72, 0.05, 0.02], [0.09, 0.17, 0.75], [0.85, 0.85, 0.8], [0.9, 0.62, 0.03], [0.34, 0.12, 0.58], [0.75, 0.16, 0.45], [0.38, 0.12, 0.72]];
const leafy = (r = 0.09, g = 0.2, b = 0.025) => tone('moss', r, g, b);
function blossom(c: V3, eye: V3): ItemBox[] {
  const p = tone('plaster', ...c), e = tone('plaster', ...eye);
  return [box([7.6, 0, 7.6], [8.4, 10.5, 8.4], leafy()), box([8.2, 2.6, 7.4], [11.6, 3.2, 8.6], leafy(), [0, 0, 0.5]), box([4.4, 4.4, 7.4], [7.8, 5, 8.6], leafy(), [0, 0, -0.5]), box([6.9, 10.6, 6.9], [9.1, 12, 9.1], e), ...[0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * Math.PI * 2, x = 8 + Math.cos(a) * 2.7, z = 8 + Math.sin(a) * 2.7; return box([x - 1.7, 10.7, z - 1.15], [x + 1.7, 11.3, z + 1.15], p, [0, -a, 0.28]); })];
}
const spike = (c: V3): ItemBox[] => [box([7.6, 0, 7.6], [8.4, 15, 8.4], leafy()), ...Array.from({ length: 9 }, (_, i) => { const a = i * 2.4, r = 1.9 * (1 - i / 13), y = 7 + i * 0.95; return box([8 + Math.cos(a) * r - 0.9, y, 8 + Math.sin(a) * r - 0.9], [8 + Math.cos(a) * r + 0.9, y + 1.3, 8 + Math.sin(a) * r + 0.9], tone('plaster', ...c), [0, a, 0.3]); })];
const sapling = (leaf: string, bark: string): ItemBox[] => { const l = { tex: mat(leaf), scale: 1.5 }; return [box([7.3, 0, 7.3], [8.7, 7, 8.7], { tex: mat(bark) }), box([4.6, 5, 4.6], [11.4, 9.4, 11.4], l), box([5.8, 9, 5.8], [10.2, 12.4, 10.2], l), box([2.9, 4, 6.4], [5.4, 6.4, 8.8], l), box([10.2, 6, 7.4], [12.6, 8.2, 9.8], l)]; };
const tuft = (c: V3, n = 9, h = 11): ItemBox[] => Array.from({ length: n }, (_, i) => { const a = i * 2.399, r = 0.6 + Math.sqrt(i / n) * 3.6, x = 8 + Math.cos(a) * r, z = 8 + Math.sin(a) * r, k = h * (0.75 + 0.35 * ((i * 0.37) % 1)); return box([x - 0.42, 0, z - 0.2], [x + 0.42, k, z + 0.2], tone('moss', c[0], c[1], c[2]), [Math.sin(a) * 0.3, a, -Math.cos(a) * 0.3]); });
const chop = (meat: V3, rim: V3, bone = true): ItemBox[] => [box([3.4, 5, 6.6], [12.4, 11.6, 9.4], tone('clay', ...rim)), box([4.4, 5.9, 6.2], [11.4, 10.8, 9.8], tone('clay', ...meat)), box([10.6, 7, 6.5], [13.6, 12.6, 9.5], tone('clay', ...rim), [0, 0, 0.35]), ...(bone ? [box([1, 3.4, 7.3], [4.6, 5, 8.7], cream, [0, 0, 0.75]), box([0.1, 2, 7.1], [1.9, 3.8, 8.9], cream)] : [])];
/** A plucked bird on its back, its legs towards whoever looks at it. */
const fowl = (skin: V3, rim: V3): ItemBox[] => {
  const s = { ...tone('plaster', ...skin), scale: 1 }, r = { ...tone('plaster', ...rim), scale: 1 }, leg = (d: number): ItemBox[] => {
    const at = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, look: typeof s, rx = 0, rz = 0) => box([8 + Math.min(d * x0, d * x1), y0, z0], [8 + Math.max(d * x0, d * x1), y1, z1], look, [rx, 0, rz * d]);
    return [at(1.8, 3.6, 9.2, 5.6, 8.2, 13, r, 0.25), at(2.6, 5.8, 11.2, 5.2, 9.2, 14.4, s, 0.5, -0.12), at(3.6, 8.4, 13, 4.9, 12, 14.3, cream as typeof s, 0.35, -0.2), at(3.8, 11.4, 13.2, 5.9, 12.9, 15.3, cream as typeof s, 0.35, -0.2), at(5, 4.6, 3.6, 6.6, 7.4, 9, r, 0.1, 0.2)];
  };
  return [box([3.2, 2.4, 3], [12.8, 7.8, 11], s), box([4, 7.4, 3.4], [12, 9.6, 10.2], s), box([4, 1.8, 4], [12, 2.8, 10.4], r), box([5.2, 9.2, 4.2], [10.8, 10.7, 9.2], r), box([5.6, 3.6, 1.8], [10.4, 7.6, 3.4], r), ...leg(1), ...leg(-1)];
};
const nugget = (look: Partial<ItemBox> & Pick<ItemBox, 'tex'>): ItemBox[] => [box([4.2, 3.4, 5.2], [10.6, 9, 10.8], look, [0.2, 0.4, 0.15]), box([7.6, 5.6, 4.8], [12.6, 10.6, 9.6], look, [0.3, -0.3, 0.3]), box([5.6, 7.8, 6.6], [9.8, 12, 10.6], look, [-0.2, 0.6, -0.3])];
const ingot = (look: Partial<ItemBox> & Pick<ItemBox, 'tex'>): ItemBox[] => [box([2.4, 5, 5], [13.6, 7.4, 11], look), box([3.2, 7.2, 5.8], [12.8, 9.2, 10.2], look)];
const pail = (fill?: Partial<ItemBox> & Pick<ItemBox, 'tex'>): ItemBox[] => [
  box([3.4, 2, 3.4], [12.6, 3, 12.6], iron), box([3, 2.6, 3], [4, 12.4, 13], iron), box([12, 2.6, 3], [13, 12.4, 13], iron), box([4, 2.6, 3], [12, 12.4, 4], iron), box([4, 2.6, 12], [12, 12.4, 13], iron),
  box([2.6, 11.6, 2.6], [13.4, 12.6, 3.6], iron), box([2.6, 11.6, 12.4], [13.4, 12.6, 13.4], iron), box([2.6, 11.6, 3.6], [3.6, 12.6, 12.4], iron), box([12.4, 11.6, 3.6], [13.4, 12.6, 12.4], iron),
  box([2.4, 12, 7.6], [3.2, 16.6, 8.4], iron, [0, 0, -0.3]), box([12.8, 12, 7.6], [13.6, 16.6, 8.4], iron, [0, 0, 0.3]), box([4, 16.2, 7.5], [12, 17.2, 8.5], wood), ...(fill ? [box([4, 9.4, 4], [12, 10.8, 12], fill)] : [])];
const armorBoxes = (slot: number, look: Partial<ItemBox> & Pick<ItemBox, 'tex'>): ItemBox[] => {
  if (slot === 0) return [box([3, 9, 3], [13, 13.4, 13], look), box([3, 5, 3], [13, 9.2, 5], look), box([3, 4, 5], [4.8, 9.2, 13], look), box([11.2, 4, 5], [13, 9.2, 13], look), box([7.3, 5.2, 12.2], [8.7, 9.6, 13.4], look), box([6.9, 13, 4], [9.1, 14.6, 12.4], look)];
  if (slot === 1) return [box([4, 1.6, 5], [12, 13, 11], look), box([1.4, 9, 5.4], [4.4, 14, 10.6], look), box([11.6, 9, 5.4], [14.6, 14, 10.6], look), box([5.2, 4, 10.6], [7.7, 11.4, 11.8], look), box([8.3, 4, 10.6], [10.8, 11.4, 11.8], look), box([3.8, 1.2, 4.8], [12.2, 2.8, 11.2], leather)];
  if (slot === 2) return [box([3.6, 11, 5], [12.4, 14, 11], look), box([3.6, 1.4, 5.2], [7.6, 11.4, 10.8], look), box([8.4, 1.4, 5.2], [12.4, 11.4, 10.8], look), box([3.4, 12, 4.8], [12.6, 13, 11.2], leather)];
  return [box([2.6, 2, 5.6], [6.8, 10, 10], look), box([9.2, 2, 5.6], [13.4, 10, 10], look), box([2.6, 2, 9.4], [6.8, 5, 13], look), box([9.2, 2, 9.4], [13.4, 5, 13], look), box([2.4, 9.4, 5.4], [7, 10.6, 10.2], leather), box([9, 9.4, 5.4], [13.6, 10.6, 10.2], leather)];
};

const trout = (back: V3, belly: V3): ItemBox[] => { const b = tone('clay', ...back), w = tone('clay', ...belly); return [box([3.4, 6.4, 6.8], [12, 9.8, 9.2], b), box([3.8, 5, 7], [11.4, 6.8, 9], w), box([1.6, 6, 7], [4, 9, 9], b), box([11.4, 6.4, 7.3], [13.6, 8.8, 8.7], b), box([13, 7.6, 7.6], [15.6, 10.8, 8.4], b, [0, 0, 0.3]), box([13, 4.4, 7.6], [15.6, 7.6, 8.4], b, [0, 0, -0.3]), box([6.4, 9.4, 7.6], [9.6, 11.4, 8.4], b, [0, 0, -0.2]), box([2.4, 7.6, 6.7], [3.2, 8.4, 9.3], { tex: mat('slate') })]; };

// ------------------------------------------------------------------ boats and carts, around their own middle, the front towards -z

function boatBoxes(wood: string): ItemBox[] {
  const hull = { tex: mat(wood), scale: 1 }, rim = { tex: mat('pine_planks'), scale: 1 }, tar = { tex: mat('pine_bark'), scale: 1.4 }, out: ItemBox[] = [
    box([-7.5, 0, -11], [7.5, 1.6, 11], tar), box([-1, -0.8, -14], [1, 1, 11], tar), box([-8.6, 1, -12.6], [8.6, 4.4, 12.6], hull),
    box([-4.7, 2, -18.2], [4.7, 11, -16.4], hull), box([-6.2, 1.6, -16.6], [6.2, 4.4, -12.4], hull), box([-7.5, 1.7, -14.4], [7.5, 4.3, -12.4], hull), box([-6.9, 1.8, -15.4], [6.9, 4.2, -14.2], hull), box([-8.8, 1.8, 12.4], [8.8, 10.6, 14.4], hull), box([-9.4, 10, 12.1], [9.4, 11.6, 14.8], rim),
    box([-4.9, 10.4, -18.9], [4.9, 12.2, -16], rim), box([-1, 11.6, -19.6], [1, 15, -17.4], rim),
    box([-8.6, 6.4, -1.6], [8.6, 7.8, 3.2], rim), box([-8.6, 6.4, 6.6], [8.6, 7.8, 11], rim), box([-7.6, 4.4, -9], [7.6, 4.9, -6.6], rim), box([-7.6, 4.4, -4.8], [7.6, 4.9, -3], rim),
  ];
  for (const s of [1, -1]) {
    const side = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, look: typeof hull, turn = 0) => out.push(box([Math.min(s * x0, s * x1), y0, z0], [Math.max(s * x0, s * x1), y1, z1], look, turn ? [0, s * turn, 0] : undefined));
    side(8.4, 10, 1.8, 6.4, -11.8, 12.8, hull); side(9, 10.6, 6, 10.4, -11.8, 12.8, hull); side(8.8, 11.2, 10, 11.6, -11.6, 14.6, rim);
    side(6, 7.6, 1.9, 10.4, -17.6, -10.8, hull, 0.62); side(5.6, 8, 10, 11.7, -17.9, -10.8, rim, 0.62);
    side(8, 8.9, 4.4, 9.9, -7.4, -6.2, rim); side(8, 8.9, 4.4, 9.9, 4.2, 5.4, rim); side(9.4, 11, 11.4, 13, -1, 1.6, rim);
  }
  return out;
}
/** Turns about the rowlock; the blade is on the +x side. */
const oarBoxes = (): ItemBox[] => [box([-9, -0.55, -0.55], [17, 0.55, 0.55], { tex: mat('pine_planks'), scale: 1 }), box([-9.6, -0.8, -0.8], [-5.4, 0.8, 0.8], leather), box([16, -0.35, -1.9], [24, 0.35, 1.9], { tex: mat('pine_planks'), scale: 1 }), box([-0.8, -0.8, -0.9], [0.8, 0.9, 0.9], leather)];
function cartBoxes(load: 'crate' | 'kiln' | 'hopper' | 'keg' | null, lit: boolean): ItemBox[] {
  const tub = { tex: mat('metal'), color: [0.62, 0.64, 0.7] as V3, scale: 1.2 }, dark = { tex: mat('metal'), color: [0.27, 0.28, 0.31] as V3 }, out: ItemBox[] = [
    box([-6.6, 2.4, -9], [6.6, 4, 9], dark), box([-7.2, 3.8, -9.8], [7.2, 5.4, 9.8], tub), box([-8, 5, -10.4], [-6.7, 13, 10.4], tub), box([6.7, 5, -10.4], [8, 13, 10.4], tub), box([-6.8, 5, -10.4], [6.8, 13, -9.1], tub), box([-6.8, 5, 9.1], [6.8, 13, 10.4], tub),
    box([-8.7, 12.4, -11.1], [8.7, 13.9, -9.4], dark), box([-8.7, 12.4, 9.4], [8.7, 13.9, 11.1], dark), box([-8.7, 12.4, -9.4], [-7, 13.9, 9.4], dark), box([7, 12.4, -9.4], [8.7, 13.9, 9.4], dark), box([-1.4, 3, -12.4], [1.4, 5, -9], dark), box([-1.4, 3, 9], [1.4, 5, 12.4], dark),
  ];
  for (const s of [1, -1]) for (const z of [-6, 6]) { const w = (a: number): ItemBox => box([s * 5.3 - 0.75, 0.2, z - 2.2], [s * 5.3 + 0.75, 4.6, z + 2.2], dark, [a, 0, 0]); out.push(w(0), w(0.785), box([s * 5.9 - 0.8, 1.5, z - 0.9], [s * 5.9 + 0.8, 3.3, z + 0.9], copper)); }
  for (const s of [1, -1]) for (const z of [-7.4, 0, 7.4]) out.push(box([s * 8 - 0.5, 5.6, z - 0.7], [s * 8 + 0.5, 12.4, z + 0.7], dark));
  if (load) { const id = load === 'crate' ? B.CRATE : load === 'kiln' ? B.KILN : load === 'keg' ? B.BLAST_KEG : B.HOPPER, k = load === 'hopper' ? 0.8 : 0.78, y = load === 'hopper' ? 5.6 : 5.5; out.push(...mini(voxelBoxes(B.voxel(id, load === 'kiln' && lit ? B.KILN_LIT_STATE : load === 'hopper' ? 3 : 0)), k, [-8 * k, y, -8 * k])); }
  return out;
}
export interface RideModel { body: ItemBox[]; oar?: ItemBox[] }
const rides = new Map<string, RideModel>();
let paddle: ItemBox[] | null = null;
/** What a boat or a cart looks like. */
/** The crate in the stern of a boat. */
const freight = (): ItemBox[] => voxelBoxes(B.CRATE).map((b) => ({ ...b, scale: (b.scale ?? 1) * 1.3, from: [(b.from[0] - 8) * 0.76, 4.4 + b.from[1] * 0.76, 5.6 + (b.from[2] - 8) * 0.76], to: [(b.to[0] - 8) * 0.76, 4.4 + b.to[1] * 0.76, 5.6 + (b.to[2] - 8) * 0.76] }));
export function rideModel(kind: string, lit: boolean): RideModel {
  const key = lit ? `${kind}!` : kind;
  let m = rides.get(key);
  if (!m) rides.set(key, (m = kind.endsWith('_boat') ? { body: [...boatBoxes(`${kind.split('_')[0]}_planks`), ...(kind.includes('crate') ? freight() : [])], oar: (paddle ??= oarBoxes()) } : { body: cartBoxes(kind === 'cart' ? null : (kind.slice(0, -5) as 'crate'), lit) }));
  return m;
}
const pane = { tex: mat('metal'), color: [1.5, 1.95, 2.1] as V3 };
/** A round bottle with something in it, and a cork. */
const bottle = (fill: V3): ItemBox[] => {
  const drink = tone('plaster', ...fill), deep = tone('plaster', fill[0] * 0.55, fill[1] * 0.55, fill[2] * 0.55), top = tone('plaster', Math.min(1, fill[0] * 1.4 + 0.08), Math.min(1, fill[1] * 1.4 + 0.08), Math.min(1, fill[2] * 1.4 + 0.08));
  return [
    box([5, 1, 5], [11, 2, 11], pane), box([4, 1.9, 4], [12, 3.6, 12], deep), box([3.5, 3.5, 3.5], [12.5, 7.2, 12.5], drink), box([3.5, 3.5, 3.5], [12.5, 7.2, 12.5], drink, [0, 0.785, 0]), box([4.6, 7.1, 4.6], [11.4, 7.8, 11.4], top),
    box([4.6, 7.7, 4.6], [11.4, 8.9, 11.4], pane), box([6.3, 8.8, 6.3], [9.7, 12.6, 9.7], pane), box([5.8, 12.4, 5.8], [10.2, 13.3, 10.2], pane), box([6.7, 13.2, 6.7], [9.3, 15, 9.3], wood), box([4.2, 3.2, 12.4], [5.3, 7.4, 12.75], pane), box([12.4, 3.2, 4.2], [12.75, 7.4, 5.3], pane),
  ];
};
/** A flask made to burst: slender, in a net of twine, sealed with wax. */
const flask = (fill: V3): ItemBox[] => {
  const drink = tone('plaster', ...fill), deep = tone('plaster', fill[0] * 0.55, fill[1] * 0.55, fill[2] * 0.55), net = tone('thatch', 0.62, 0.5, 0.28), wax = tone('plaster', 0.5, 0.06, 0.04);
  return [
    box([5.4, 0.8, 5.4], [10.6, 2, 10.6], deep), box([4.2, 1.9, 4.2], [11.8, 5.6, 11.8], drink), box([4.2, 1.9, 4.2], [11.8, 5.6, 11.8], drink, [0, 0.785, 0]), box([5, 5.5, 5], [11, 8, 11], drink), box([5.9, 7.9, 5.9], [10.1, 9.8, 10.1], pane), box([6.8, 9.7, 6.8], [9.2, 13, 9.2], pane), box([6.3, 12.8, 6.3], [9.7, 14.4, 9.7], wax), box([6.7, 14.2, 6.7], [9.3, 15.2, 9.3], wax),
    ...[0, 0.785].map((a) => box([3.9, 3.4, 3.9], [12.1, 4.1, 12.1], net, [0, a, 0])), box([4.7, 6.4, 4.7], [11.3, 7, 11.3], net), ...[[7.6, 11.9], [7.6, 3.7]].map(([x, z]) => box([x!, 1.2, z!], [x! + 0.8, 8, z! + 0.4], net)), ...[11.9, 3.7].map((x) => box([x, 1.2, 7.6], [x + 0.4, 8, 8.4], net)),
  ];
};
const brewBoxes = (b: Brew): ItemBox[] => {
  const c = EFFECT[b.effect].color as V3, y = b.vessel === 'potion' ? 9.6 : 10.4, r = b.vessel === 'potion' ? 2.2 : 1.7;
  return [...(b.vessel === 'potion' ? bottle(c) : flask(c)), ...(b.grade === 'long' ? [box([8 - r, y, 8 - r], [8 + r, y + 1.3, 8 + r], { tex: mat('thrum'), glow: 24, scale: 1.4 })] : b.grade === 'strong' ? [box([8 - r, y, 8 - r], [8 + r, y + 1, 8 + r], copper), box([7, y - 2, 8 + r], [9, y + 1.6, 9.2 + r], { tex: mat('crystal'), glow: 4 }, [0, 0, 0.785])] : [])];
};
/** The same, small enough for a slot. */
const packed = (kind: string): ItemBox[] => {
  const m = rideModel(kind, false), k = m.oar ? 0.5 : 0.68, y = m.oar ? 4.6 : 2.4;
  return mini(m.body, k, [8, y, 8]);
};

/** An apple in gold. What has been done to the rarer kind shows. */
const golden = (magic: boolean): ItemBox[] => {
  const g = magic ? { ...gold, color: [3.6, 2.2, 1.35] as V3 } : gold, spark = { tex: mat('crystal'), color: [1.7, 0.8, 2.2] as V3, glow: 7 };
  return [
    box([4, 3.4, 4], [12, 10.4, 12], g), box([5, 2.6, 5], [11, 11.4, 11], g), box([3.4, 4.6, 5], [12.6, 9.6, 11], g), box([5, 4.6, 3.4], [11, 9.6, 12.6], g), box([7.6, 11, 7.6], [8.4, 14, 8.4], wood), box([8.4, 12, 7.2], [11.4, 12.7, 9], leafy(), [0, 0, 0.35]),
    ...(magic ? ([[2.6, 11.6, 11.4], [13.2, 9.4, 12.2], [12.6, 3, 12.6], [3.2, 4, 13]] as V3[]).map((c, i) => box([c[0] - 0.45, c[1] - 0.9, c[2] - 0.45], [c[0] + 0.45, c[1] + 0.9, c[2] + 0.45], spark, [0, i, 0.4])) : []),
  ];
};
const special: Record<string, () => ItemBox[]> = {
  stick: () => [box([7.2, 0, 7.2], [8.8, 16, 8.8], { tex: mat('oak_bark'), scale: 1.5 })],
  coal: () => nugget({ tex: mat('basalt'), color: [0.5, 0.5, 0.52], scale: 3 }),
  charcoal: () => nugget({ tex: mat('pine_bark'), color: [0.22, 0.2, 0.2], scale: 3 }),
  raw_copper: () => nugget({ ...tone('stone', 0.45, 0.2, 0.09), scale: 3 }),
  raw_iron: () => nugget({ ...tone('stone', 0.5, 0.33, 0.24), scale: 3 }),
  raw_gold: () => nugget({ ...tone('stone', 0.66, 0.40, 0.07), scale: 3 }),
  gold_ingot: () => ingot(gold),
  gold_nugget: () => [box([3.2, 3.4, 6], [7.6, 7.2, 10], gold, [0.2, 0.4, 0.25]), box([8.2, 5.2, 5.6], [12.8, 9, 9.4], gold, [-0.2, 0.5, -0.3]), box([5.6, 8.6, 7], [9.2, 12, 10.4], gold, [0.3, -0.4, 0.2])],
  copper_ingot: () => ingot(copper),
  iron_ingot: () => ingot(iron),
  iron_nugget: () => nugget(iron),
  netherite_scrap: () => nugget({ ...tone('metal', 0.23, 0.105, 0.075), scale: 3 }),
  netherite_ingot: () => ingot(HEADS.netherite!),
  netherite_upgrade: () => [box([3, 1, 6], [13, 15, 9], { tex: mat('netherrack') }), box([7, 3, 9], [9, 12, 9.5], silver), ...[-1, 1].map((s) => box([7.2 + 1.65 * s, 8, 9.1], [8.8 + 1.65 * s, 13, 9.6], silver, [0, 0, s * 0.78]))],
  aurorite: () => { const c = { tex: mat('ice'), color: [0.42, 1.0, 1.08] as V3 }; return [box([5.4, 3, 5.4], [10.6, 11, 10.6], c, [0, 0.78, 0]), box([6.6, 10.6, 6.6], [9.4, 14.4, 9.4], c, [0, 0.78, 0]), box([6.9, 1, 6.9], [9.1, 3.4, 9.1], c, [0, 0.78, 0])]; },
  crystal_shard: () => { const c = { tex: mat('crystal'), glow: 4 }; return [box([6.4, 2, 6.8], [9.4, 13, 9.2], c, [0, 0.3, -0.4]), box([9, 2, 7], [11, 8, 9], c, [0, 0.2, 0.5])]; },
  lapis: () => {
    const s = { ...tone('marble', 0.030, 0.085, 0.46), scale: 3 }, pale = { ...tone('marble', 0.07, 0.17, 0.72), scale: 3 }, au = tone('metal', 0.80, 0.52, 0.14);
    return [box([4, 3.2, 5], [10.8, 9.6, 11], s, [0.25, 0.5, 0.2]), box([7.6, 5.4, 4.6], [12.8, 10.8, 9.8], pale, [0.35, -0.3, 0.35]), box([5.4, 7.8, 6.4], [10, 12.4, 10.8], s, [-0.2, 0.65, 0.1]), box([9.4, 2.8, 7.2], [12.6, 6.2, 11.2], s, [0.1, 0.2, -0.3]), box([6, 6.2, 10.3], [7.3, 7.2, 11.4], au, [0.25, 0.5, 0.2]), box([9.8, 8.7, 9.1], [10.9, 9.7, 10.2], au, [0.35, -0.3, 0.35]), box([7.8, 10, 10], [8.7, 10.7, 11], au, [-0.2, 0.65, 0.1])];
  },
  flint: () => [box([5, 3, 7], [10.6, 10.4, 9], { tex: mat('slate'), color: [0.8, 0.8, 0.85], scale: 3 }, [0, 0, 0.35]), box([6.6, 8.8, 7.2], [9.8, 13, 8.8], { tex: mat('slate'), color: [0.8, 0.8, 0.85], scale: 3 }, [0, 0, 0.2])],
  clay_lump: () => [box([4, 4, 4.6], [12, 9.6, 11.4], { tex: mat('clay'), scale: 1 }), box([5.4, 9, 5.8], [10.8, 11.8, 10.4], { tex: mat('clay'), scale: 1 })],
  fired_brick: () => [box([2.4, 5, 5], [13.6, 10, 11], tone('clay', 0.42, 0.13, 0.07))],
  twine: () => { const t = tone('thatch', 0.62, 0.5, 0.28); return [box([4, 4, 5.4], [12, 12, 10.6], { ...t, scale: 3 }), box([3, 5.4, 6.2], [13, 10.6, 9.8], { ...t, scale: 3 }), box([12, 3, 7.6], [13, 7, 8.6], t, [0, 0, 0.3])]; },
  rope: () => {
    const t = { ...tone('thatch', 0.6, 0.46, 0.25), scale: 3 }, coil = (r: number, z: number, x = 8, y = 8.6, n = 12) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, l = r * Math.tan(Math.PI / n) + 0.35, cx = x + Math.cos(a) * r, cy = y + Math.sin(a) * r; return box([cx - 0.95, cy - l, z - 0.95], [cx + 0.95, cy + l, z + 0.95], t, [0, 0, a]); });
    return [...coil(4.9, 7.1), ...coil(4.5, 8.9, 8.3, 8.3), box([6.6, 2.4, 5.6], [9.4, 5.6, 10.4], { ...t, color: [t.color![0] * 0.7, t.color![1] * 0.7, t.color![2] * 0.7] }), box([9, 0.4, 7.2], [10.7, 4.4, 8.9], t, [0, 0, 0.5]), box([10.4, -0.6, 7], [12, 1.6, 8.7], t, [0, 0, 1.0])];
  },
  saddle: () => {
    const h = tone('leather', 0.30, 0.125, 0.045), dark = tone('leather', 0.15, 0.062, 0.025), felt = { ...tone('wool', 0.36, 0.05, 0.035), scale: 1.5 };
    return [
      box([2, 7.2, 3.4], [14, 8.4, 12.6], felt), box([2.4, 3.2, 12], [13.6, 8.2, 12.9], felt), box([2.4, 3.2, 3.1], [13.6, 8.2, 4], felt),
      box([3.2, 8.2, 4.8], [12.8, 10, 11.2], h), box([4.4, 9.6, 5.4], [10.8, 10.7, 10.6], h), box([1.9, 9, 4.6], [4.3, 13, 11.4], h, [0, 0, 0.28]), box([10.8, 9.2, 5.6], [13, 12.4, 10.4], h, [0, 0, -0.3]), box([11.5, 12, 7.1], [13.7, 13.8, 8.9], dark),
      box([4.6, 3.6, 12.6], [11, 9.2, 13.5], h, [0.06, 0, 0]), box([4.6, 3.6, 2.5], [11, 9.2, 3.4], h, [-0.06, 0, 0]), box([7.2, 1.6, 13.3], [8.4, 8.4, 13.9], dark),
      box([6.2, 1.2, 12.9], [9.4, 1.9, 15], iron), box([6.0, 0.6, 13.3], [6.7, 3.4, 14.4], iron), box([8.9, 0.6, 13.3], [9.6, 3.4, 14.4], iron), box([6.2, -0.4, 12.9], [9.4, 0.5, 15], iron),
    ];
  },
  hide: () => { const h = tone('leather', 0.36, 0.17, 0.07); return [box([4, 2, 7.2], [12, 14, 8.8], h), box([1.6, 9.6, 7.3], [4.6, 13.4, 8.7], h, [0, 0, 0.3]), box([11.4, 9.6, 7.3], [14.4, 13.4, 8.7], h, [0, 0, -0.3]), box([2.2, 2.4, 7.3], [4.8, 6, 8.7], h, [0, 0, -0.3]), box([11.2, 2.4, 7.3], [13.8, 6, 8.7], h, [0, 0, 0.3])]; },
  bone: () => [box([7, 3, 7], [9, 13, 9], cream), box([5.6, 12, 6.9], [8, 14.8, 9.1], cream), box([8, 12, 6.9], [10.4, 14.8, 9.1], cream), box([5.6, 1.2, 6.9], [8, 4, 9.1], cream), box([8, 1.2, 6.9], [10.4, 4, 9.1], cream)],
  bone_meal: () => [box([4, 3, 4], [12, 6, 12], cream), box([5.4, 5.8, 5.4], [10.8, 8.4, 10.8], cream), box([6.8, 8.2, 6.8], [9.4, 10, 9.4], cream)],
  spore_dust: () => { const s = tone('sand', 0.17, 0.17, 0.18); return [box([4, 3, 4], [12, 5.4, 12], s), box([5.2, 5.2, 5.4], [10.6, 7.8, 10.8], s), box([7, 7.6, 6.6], [9.4, 9.6, 9.2], s)]; },
  wheat: () => { const s = tone('thatch', 0.72, 0.5, 0.16); return [...Array.from({ length: 7 }, (_, i) => { const a = (i - 3) * 0.13; return box([8 + (i - 3) * 0.95 - 0.35, 1, 7.4 + (i % 2) * 0.7], [8 + (i - 3) * 0.95 + 0.35, 11, 8.1 + (i % 2) * 0.7], s, [0, 0, -a]); }), ...Array.from({ length: 7 }, (_, i) => { const a = (i - 3) * 0.13; return box([8 + (i - 3) * 1.65 - 0.9, 10, 7.1 + (i % 2) * 0.7], [8 + (i - 3) * 1.65 + 0.9, 15, 8.7 + (i % 2) * 0.7], { ...s, scale: 3 }, [0, 0, -a]); }), box([4.8, 4.4, 6.8], [11.2, 5.8, 9.4], leather)]; },
  bowl: () => [box([4, 4, 4], [12, 5.4, 12], wood), box([2.8, 5, 2.8], [4.4, 9, 13.2], wood), box([11.6, 5, 2.8], [13.2, 9, 13.2], wood), box([4.4, 5, 2.8], [11.6, 9, 4.4], wood), box([4.4, 5, 11.6], [11.6, 9, 13.2], wood)],
  stew: () => [...special.bowl!(), box([4.4, 5.4, 4.4], [11.6, 8, 11.6], tone('clay', 0.34, 0.17, 0.06)), box([5.4, 7.8, 6], [7.6, 9, 8.2], tone('plaster', 0.6, 0.42, 0.24)), box([8.4, 7.8, 8], [10.4, 9, 10], tone('plaster', 0.6, 0.42, 0.24)), box([8.8, 7.8, 5.4], [10, 8.6, 6.6], leafy())],
  apple: () => { const r = tone('plaster', 0.62, 0.05, 0.025); return [box([4, 3.4, 4], [12, 10.4, 12], r), box([5, 2.6, 5], [11, 11.4, 11], r), box([7.6, 11, 7.6], [8.4, 14, 8.4], wood), box([8.4, 12, 7.2], [11.4, 12.7, 9], leafy(), [0, 0, 0.35])]; },
  berries: () => { const b = tone('plaster', 0.2, 0.02, 0.09); return [...[[5, 4, 6], [8.4, 3.4, 7.4], [6.6, 6.6, 8], [9.4, 6.8, 5.6], [6.4, 5.4, 4.4]].map(([x, y, z]) => box([x!, y!, z!], [x! + 3.4, y! + 3.4, z! + 3.4], b, [0.2, 0.4, 0.1])), box([7.6, 9.4, 7.6], [8.4, 13, 8.4], leafy(0.12, 0.16, 0.03)), box([8, 11, 6.6], [12, 11.7, 9.4], leafy(), [0, 0, 0.3])]; },
  bread: () => { const c = tone('clay', 0.5, 0.24, 0.075), t = tone('clay', 0.7, 0.42, 0.17); return [box([2, 3.6, 4.6], [14, 9, 11.4], c), box([2.8, 8.4, 5.4], [13.2, 10.6, 10.6], c), ...[4, 7.2, 10.4].map((x) => box([x, 10, 5.8], [x + 1.3, 11.1, 10.2], t, [0, 0.4, 0]))]; },
  berry_tart: () => [box([2.6, 4, 2.6], [13.4, 7.4, 13.4], tone('clay', 0.6, 0.33, 0.12)), box([4, 7, 4], [12, 8, 12], tone('plaster', 0.22, 0.02, 0.09)), ...[4.4, 7.4, 10.4].flatMap((x) => [box([x, 7.8, 3.4], [x + 1.2, 8.6, 12.6], tone('clay', 0.68, 0.42, 0.17)), box([3.4, 7.8, x], [12.6, 8.6, x + 1.2], tone('clay', 0.68, 0.42, 0.17))])],
  raw_mutton: () => chop([0.62, 0.13, 0.11], [0.75, 0.5, 0.42]), roast_mutton: () => chop([0.36, 0.14, 0.05], [0.26, 0.1, 0.035]),
  raw_beef: () => chop([0.55, 0.06, 0.05], [0.72, 0.42, 0.34], false), roast_beef: () => chop([0.3, 0.1, 0.035], [0.19, 0.07, 0.025], false),
  raw_pork: () => chop([0.76, 0.27, 0.24], [0.84, 0.6, 0.53], false), roast_pork: () => chop([0.52, 0.26, 0.11], [0.36, 0.13, 0.04], false),
  raw_hare: () => chop([0.68, 0.24, 0.2], [0.7, 0.32, 0.27]), roast_hare: () => chop([0.45, 0.2, 0.07], [0.36, 0.15, 0.05]),
  raw_poultry: () => fowl([0.84, 0.46, 0.34], [0.9, 0.58, 0.42]), roast_poultry: () => fowl([0.46, 0.16, 0.035], [0.6, 0.25, 0.06]),
  fried_egg: () => { const w = { ...tone('plaster', 0.88, 0.87, 0.83), scale: 1 }, y = tone('ice', 1.0, 0.42, 0.015); return [box([2.4, 4.4, 6.9], [13.2, 11.4, 8], w), box([4, 3, 6.9], [11.4, 13, 8], w), box([10.4, 3.6, 6.95], [13.8, 7.4, 7.85], w, [0, 0, 0.4]), box([2, 8.4, 6.95], [5.2, 12, 7.85], w, [0, 0, 0.3]), box([5.7, 5.6, 7.9], [10.5, 10.4, 9.2], y), box([6.4, 5, 7.9], [9.8, 11, 9], y), box([6.8, 6.6, 9.1], [9.4, 9.4, 9.8], y), box([6.3, 9.2, 9.1], [7.3, 9.9, 9.4], w)]; },
  hamburger: () => {
    const bun = tone('clay', 0.68, 0.38, 0.12), seed = { ...tone('plaster', 0.94, 0.88, 0.70), scale: 1 };
    const patty = tone('clay', 0.22, 0.08, 0.03), cheese = tone('plaster', 0.96, 0.72, 0.06);
    const lettuce = tone('moss', 0.20, 0.62, 0.10), tomato = tone('plaster', 0.78, 0.09, 0.05);
    return [
      // toasted bottom bun
      box([3.2, 3.0, 3.2], [12.8, 5.2, 12.8], bun),
      // juicy seared beef patty
      box([2.8, 5.2, 2.8], [13.2, 7.2, 13.2], patty),
      // melted cheddar cheese corner overhang
      box([2.7, 7.1, 2.7], [13.3, 7.9, 13.3], cheese, [0, 0.18, 0]),
      // crisp green lettuce & red tomato slices
      box([2.5, 7.8, 2.5], [13.5, 8.6, 13.5], lettuce, [0, -0.14, 0]),
      box([3.4, 8.5, 3.4], [12.6, 9.3, 12.6], tomato),
      // domed sesame-seed top bun
      box([3.0, 9.2, 3.0], [13.0, 11.4, 13.0], bun),
      box([4.2, 11.3, 4.2], [11.8, 12.6, 11.8], bun),
      // golden sesame seeds across the crown
      ...[[5.4, 6.0], [7.6, 5.4], [9.8, 6.2], [6.4, 8.4], [8.8, 8.6], [7.4, 10.2]].map(([sx, sz]) =>
        box([sx!, 12.4, sz!], [sx! + 0.9, 12.9, sz! + 0.7], seed)),
    ];
  },
  fries: () => {
    const red = tone('plaster', 0.78, 0.07, 0.05), gold = tone('plaster', 0.98, 0.78, 0.08), fry = tone('clay', 0.94, 0.68, 0.12);
    return [
      // iconic red fast-food fry carton with golden M emblem on front
      box([4.0, 2.2, 5.6], [12.0, 8.6, 10.4], red),
      box([3.6, 5.4, 5.4], [12.4, 9.2, 10.6], red),
      box([6.0, 4.4, 10.3], [7.0, 6.8, 10.8], gold),
      box([9.0, 4.4, 10.3], [10.0, 6.8, 10.8], gold),
      box([6.8, 5.6, 10.3], [9.2, 6.8, 10.8], gold),
      // crispy golden french fries sticking out at lively heights
      ...[[4.6, 12.8, 6.4, -0.10], [5.8, 14.0, 7.8, -0.04], [7.0, 14.5, 6.6, 0.02], [8.2, 13.8, 8.2, 0.04], [9.4, 14.2, 6.8, 0.06], [10.4, 12.6, 8.0, 0.12], [6.4, 13.2, 9.0, -0.02], [8.8, 13.4, 9.0, 0.05]].map(([x, h, z, tilt]) =>
        box([x!, 8.0, z!], [x! + 1.0, h!, z! + 1.0], fry, [0, 0, tilt!])),
    ];
  },
  pizza_slice: () => {
    const crust = tone('clay', 0.66, 0.36, 0.12), cheese = tone('plaster', 0.96, 0.78, 0.14), pep = tone('plaster', 0.72, 0.08, 0.04);
    return [
      // thick golden outer crust
      box([2.2, 5.2, 2.2], [13.8, 7.6, 4.4], crust),
      // tapered cheesy slice steps forming a clean triangle
      box([2.8, 5.4, 4.2], [13.2, 6.8, 6.8], cheese),
      box([4.0, 5.4, 6.8], [12.0, 6.8, 9.4], cheese),
      box([5.4, 5.4, 9.4], [10.6, 6.8, 11.8], cheese),
      box([6.8, 5.4, 11.8], [9.2, 6.8, 13.8], cheese),
      // savory pepperoni rounds on top
      box([4.2, 6.7, 4.8], [6.6, 7.2, 7.0], pep),
      box([8.8, 6.7, 5.2], [11.2, 7.2, 7.4], pep),
      box([6.4, 6.7, 8.0], [8.8, 7.2, 10.2], pep),
      box([7.2, 6.7, 10.8], [9.0, 7.2, 12.4], pep),
    ];
  },
  egg: () => { const s = { ...tone('plaster', 0.86, 0.57, 0.34), scale: 1 }; return [box([5.4, 2.6, 5.4], [10.6, 11.4, 10.6], s), box([4.7, 3.6, 4.7], [11.3, 9.6, 11.3], s), box([4.4, 4.4, 5.6], [11.6, 8.6, 10.4], s), box([5.6, 4.4, 4.4], [10.4, 8.6, 11.6], s), box([6.2, 11.2, 6.2], [9.8, 12.9, 9.8], s), box([6.3, 1.9, 6.3], [9.7, 2.8, 9.7], s)]; },
  feather: () => {
    const vane = { ...tone('plaster', 0.84, 0.82, 0.78), scale: 1 }, tip = { ...tone('plaster', 0.5, 0.46, 0.42), scale: 1 }, quill = tone('plaster', 0.72, 0.6, 0.38), n = 15, bend = (y: number) => 8 + ((y - 9) / 8) ** 2 * 1.1 - 0.4;
    return Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1), y = 3.2 + t * 12.4, w = 0.7 + 2.5 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.8)) ** 0.8 * (1 - t * 0.25), x = bend(y), look = i > n - 4 ? tip : vane;
      return [box([x - w * 1.12, y, 7.82 + (i % 2) * 0.08], [x + 0.1, y + 1.02, 8.1 + (i % 2) * 0.08], look, [0, 0, -0.62]), box([x - 0.1, y, 7.82 + (i % 2) * 0.08], [x + w * 0.86, y + 1.02, 8.1 + (i % 2) * 0.08], look, [0, 0, 0.62]), box([x - 0.2, y - 0.3, 7.7], [x + 0.2, y + 0.9, 8.3], quill)];
    }).flat().concat(box([bend(1) - 0.2, -0.4, 7.72], [bend(1) + 0.24, 3.2, 8.28], quill, [0, 0, 0.12]));
  },
  honeycomb: () => { const c = { tex: mat('comb'), scale: 1 }, h = tone('ice', 0.86, 0.43, 0.03); return [box([2.8, 4.2, 6.6], [13.2, 11.8, 9.4], c), box([4.2, 2.6, 6.6], [11.4, 13.6, 9.4], c), box([10.6, 10, 6.7], [12.6, 13, 9.3], c), box([5.6, 0.6, 7.2], [6.8, 3, 8.8], h), box([5.4, -0.4, 7], [7, 0.9, 9], h), box([9.4, 1.6, 7.3], [10.2, 3, 8.7], h)]; },
  honey: () => { const lid = { ...tone('wool', 0.62, 0.44, 0.2), scale: 1.5 }; return [...bottle([0.86, 0.4, 0.02]).slice(0, -3), box([6, 13, 6], [10, 14.5, 10], lid), box([5.3, 12.6, 5.3], [10.7, 13.3, 10.7], lid, [0, 0.4, 0]), box([4.2, 3.2, 12.4], [5.3, 7.4, 12.75], pane), box([12.4, 3.2, 4.2], [12.75, 7.4, 5.3], pane), box([6.4, 4.2, 12.4], [9.8, 6.8, 12.8], tone('plaster', 0.85, 0.78, 0.6))]; },
  seeds: () => [[6, 4, 6], [9, 5.4, 7], [7, 7.4, 8.4], [10, 8.4, 8], [5, 9, 7], [8, 10.4, 6.6]].map(([x, y, z], i) => box([x!, y!, z!], [x! + 1.5, y! + 2.4, z! + 1.3], tone('thatch', 0.5, 0.42, 0.13), [0, i, 0.4 + i * 0.5])),
  reed: () => [6.1, 8.1, 10].flatMap((x, i) => {
    const z = 7.5 + (i % 2) * 1.3, h = [11.6, 9.4, 10.6][i]!, green = tone('moss', 0.12, 0.23, 0.045);
    return [
      box([x - 0.32, 0, z - 0.32], [x + 0.32, h, z + 0.32], tone('moss', 0.24, 0.29, 0.09)), box([x - 0.2, 2.5 + i, z - 0.45], [x + 0.2, 9 + i, z + 0.45], green, [0, i * 2.1, -0.62]), box([x - 0.2, 4 + i, z - 0.4], [x + 0.2, 9.6 + i * 0.4, z + 0.4], green, [0, i * 2.1 + 0.6, 0.66]),
      ...Array.from({ length: 6 }, (_, k) => box([x - 0.75 + k * 0.1, h - 0.6 + k * 0.8, z - 0.26], [x + 0.75 - k * 0.1, h + 0.7 + k * 0.8, z + 0.26], tone('thatch', 0.36, 0.23, 0.15), [0.1, k * 1.25, 0.22])),
    ];
  }),
  mushroom: () => [box([6.8, 1, 6.8], [9.2, 7, 9.2], cream), box([3.6, 6.4, 3.6], [12.4, 9.4, 12.4], tone('clay', 0.5, 0.08, 0.03)), box([5.2, 9.2, 5.2], [10.8, 11.2, 10.8], tone('clay', 0.5, 0.08, 0.03)), box([5, 9.3, 5.6], [6.6, 9.9, 7.2], cream), box([9.6, 9.3, 8.6], [11, 9.9, 10], cream), box([7.4, 11.1, 7], [8.8, 11.6, 8.4], cream)],
  tallgrass: () => tuft([0.13, 0.24, 0.03]), drygrass: () => tuft([0.42, 0.32, 0.1], 8, 9), fern: () => [...tuft([0.05, 0.16, 0.02], 7, 8), ...tuft([0.07, 0.2, 0.025], 5, 12)],
  seagrass: () => tuft([0.07, 0.26, 0.06], 11, 13),
  kelp: () => {
    const stipe = tone('moss', 0.07, 0.11, 0.02), frond = tone('moss', 0.18, 0.24, 0.04), tip = tone('moss', 0.30, 0.35, 0.06);
    return [
      box([7.5, 0, 7.5], [8.5, 6, 8.5], stipe, [0, 0, 0.08]), box([7.8, 5.5, 7.5], [8.8, 11.5, 8.5], stipe, [0, 0, -0.10]), box([7.4, 11, 7.5], [8.4, 15.2, 8.5], tip, [0, 0, 0.07]),
      ...[0, 1, 2, 3, 4].map((i) => { const y = 2.4 + i * 2.5, s = i % 2 ? 1 : -1; return box([s > 0 ? 8.4 : 3.2, y, 7.4], [s > 0 ? 12.8 : 7.6, y + 1.4, 8.6], i === 4 ? tip : frond, [0, (i - 2) * 0.4, s * 0.35]); }),
    ];
  },
  coral_0: () => { // Sea Fan
    const lo = tone('clay', 0.46, 0.06, 0.05), hi = tone('clay', 0.84, 0.24, 0.14);
    return [box([7.1, 0, 7.2], [8.9, 3.6, 8.8], lo), ...[-2, -1, 0, 1, 2].flatMap((i) => { const a = i * 0.28, h = 11.5 - Math.abs(i) * 1.4, x = 8 + i * 2.1; return [box([x - 0.55, 2.4, 7.5], [x + 0.55, h, 8.5], hi, [0, 0, -a]), box([x - 1.3, h * 0.62, 7.6], [x + 1.3, h * 0.62 + 0.9, 8.4], lo, [0, 0, -a * 0.6])]; })];
  },
  coral_1: () => { // Staghorn Coral
    const lo = tone('clay', 0.48, 0.09, 0.12), hi = tone('clay', 0.88, 0.52, 0.50);
    return [box([6.6, 0, 6.6], [9.4, 3.4, 9.4], lo), ...[0, 1, 2, 3, 4].flatMap((i) => { const a = (i / 5) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a); return [box([8 + dx * 1.8 - 0.85, 2.2, 8 + dz * 1.8 - 0.85], [8 + dx * 1.8 + 0.85, 11.4, 8 + dz * 1.8 + 0.85], hi, [dz * 0.34, 0, -dx * 0.34]), box([8 + dx * 3.8 - 0.65, 7.4, 8 + dz * 3.8 - 0.65], [8 + dx * 3.8 + 0.65, 12.6, 8 + dz * 3.8 + 0.65], hi, [dz * 0.58, 0, -dx * 0.58])]; })];
  },
  coral_2: () => { // Tube Coral
    const lo = tone('clay', 0.05, 0.18, 0.44), rim = tone('clay', 0.12, 0.62, 0.74), hole = tone('clay', 0.015, 0.04, 0.14);
    return [[8, 8, 12.6, 1.5], [5.2, 6.6, 9.6, 1.25], [10.8, 7.2, 10.6, 1.3], [6.6, 10.6, 8.2, 1.2], [10.2, 10.4, 7.4, 1.15]].flatMap(([x, z, h, r]) => [
      box([x! - r!, 0, z! - r!], [x! + r!, h! - 1.2, z! + r!], lo), box([x! - r! * 1.1, h! - 1.4, z! - r! * 1.1], [x! + r! * 1.1, h!, z! + r! * 1.1], rim), box([x! - r! * 0.65, h! - 0.5, z! - r! * 0.65], [x! + r! * 0.65, h! + 0.1, z! + r! * 0.65], hole),
    ]);
  },
  coral_3: () => { // Sun Coral
    const lo = tone('clay', 0.52, 0.18, 0.02), hi = tone('clay', 0.94, 0.68, 0.08);
    return [box([6.2, 0, 6.2], [9.8, 2.8, 9.8], lo), ...[0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * Math.PI * 2, x = 8 + Math.cos(a) * 2.4, z = 8 + Math.sin(a) * 2.4; return box([x - 2.1, 1.6, z - 0.45], [x + 2.1, 10.8 + (i % 2) * 1.8, z + 0.45], i % 2 ? hi : lo, [0.18, -a, 0]); })];
  },
  coral_4: () => { // Sea Anemone
    const foot = tone('clay', 0.28, 0.04, 0.16), tent = tone('clay', 0.86, 0.36, 0.64);
    return [box([4.4, 0, 4.4], [11.6, 4.2, 11.6], foot), ...Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a); return box([8 + dx * 2.8 - 0.55, 3.6, 8 + dz * 2.8 - 0.55], [8 + dx * 2.8 + 0.55, 11.4 + (i % 2) * 1.4, 8 + dz * 2.8 + 0.55], tent, [dz * 0.42, 0, -dx * 0.42]); })];
  },
  coral_5: () => { // Sea Pickle
    const pod = tone('moss', 0.08, 0.24, 0.12), cap = { ...tone('crystal', 0.34, 0.98, 0.74), glow: 7 };
    return [[8.4, 8.2, 9.4, 1.55], [5.2, 9.6, 7.0, 1.35], [10.6, 6.0, 5.8, 1.25]].flatMap(([x, z, h, r]) => [
      box([x! - r!, 0, z! - r!], [x! + r!, h! - 1.4, z! + r!], pod), box([x! - r! * 0.9, h! - 1.5, z! - r! * 0.9], [x! + r! * 0.9, h!, z! + r! * 0.9], cap),
    ]);
  },
  shears: () => [box([6.8, 6.4, 7.4], [8.6, 15.6, 8.1], iron, [0, 0, 0.16]), box([7.4, 6.4, 7.9], [9.2, 15.6, 8.6], iron, [0, 0, -0.16]), box([4.4, 1, 7.2], [7.4, 2.4, 8.8], leather), box([4.2, 2, 7.2], [5.6, 6, 8.8], leather, [0, 0, -0.15]), box([6.4, 2, 7.2], [7.6, 6.8, 8.8], leather), box([8.6, 1, 7.2], [11.6, 2.4, 8.8], leather), box([10.4, 2, 7.2], [11.8, 6, 8.8], leather, [0, 0, 0.15]), box([8.4, 2, 7.2], [9.6, 6.8, 8.8], leather)],
  bow: () => bowBoxes(0),
  arrow: arrowBoxes,
  spectral_arrow: () => arrowBoxes().map((b, i) => i ? { ...b, ...gold, glow: 4 } : b),
  bucket: () => pail(),
  milk_bucket: () => pail(tone('plaster', 0.9, 0.88, 0.82)),
  vial: () => [box([4.2, 1, 4.2], [11.8, 1.8, 11.8], pane), ...[0, 0.785].flatMap((a) => [[3.6, 3.6], [11.7, 3.6], [3.6, 11.7], [11.7, 11.7]].map(([x, z]) => { const c = Math.cos(a), s = Math.sin(a), dx = x! + 0.35 - 8, dz = z! + 0.35 - 8, px = 8 + dx * c + dz * s, pz = 8 + dz * c - dx * s; return box([px - 0.35, 1.7, pz - 0.35], [px + 0.35, 7.6, pz + 0.35], pane, [0, a, 0]); })), box([3.9, 7.5, 3.9], [12.1, 8.2, 12.1], pane, [0, 0.785, 0]), box([4.6, 7.7, 4.6], [11.4, 8.9, 11.4], pane), box([6.3, 8.8, 6.3], [9.7, 12.6, 9.7], pane), box([5.8, 12.4, 5.8], [10.2, 13.3, 10.2], pane), box([6.7, 13.2, 6.7], [9.3, 15, 9.3], wood)],
  water_vial: () => bottle([0.06, 0.24, 0.42]),
  potion_base: () => bottle([0.4, 0.33, 0.27]),
  bitter_paste: () => [...special.bowl!(), box([4.4, 5.4, 4.4], [11.6, 7.6, 11.6], tone('moss', 0.12, 0.09, 0.02)), box([5.6, 7.4, 5.6], [10.4, 9.2, 10.4], tone('moss', 0.16, 0.13, 0.03)), box([7, 9, 7], [9.2, 10.4, 9.2], tone('moss', 0.2, 0.17, 0.04)), box([5, 7.4, 9], [6.6, 8.6, 10.6], tone('clay', 0.5, 0.08, 0.03)), box([9.6, 7.4, 5], [11, 8.4, 6.4], tone('clay', 0.5, 0.08, 0.03))],
  aurora_apple: () => golden(false),
  enchanted_apple: () => golden(true),
  popped_chorus: () => { const p = tone('wart', 0.52, 0.40, 0.56), d = tone('wart', 0.36, 0.22, 0.40); return [...ball(8, 7, 8, 3.6, 3.4, p), box([3.2, 5.6, 6], [6.4, 9.4, 9.8], p, [0.3, 0.2, 0.4]), box([9.8, 5.2, 6.4], [13, 8.6, 10], d, [0.2, 0.4, -0.3]), box([6, 9.4, 5.6], [9.6, 12.6, 9.2], d, [0.4, 0.5, 0.1]), box([6.4, 4, 10.2], [9.8, 7.4, 13], p, [0.2, 0.3, 0.2])]; },
  sky_apple: () => {
    const r = tone('plaster', 0.30, 0.60, 0.95), g = tone('plaster', 0.86, 0.96, 1.08), vane = { ...tone('plaster', 1.15, 1.12, 1.05), scale: 1 };
    const wing = (way: number) => [[7.4, 1.0], [7.0, 0.66], [5.8, 0.32], [4.2, -0.02]].map(([l, a], i) => { const x = 8 + way * (2.6 + (Math.cos(a!) * l!) / 2), y = 7.2 - i * 0.9 + (Math.sin(a!) * l!) / 2; return box([x - l! / 2, y - 1.15, 7.5 + i * 0.3], [x + l! / 2, y + 1.15, 8 + i * 0.3], vane, [0, 0, way * a!]); });
    return [box([4.8, 3.2, 4.8], [11.2, 9.4, 11.2], r), box([5.7, 2.5, 5.7], [10.3, 10.2, 10.3], r), box([7.65, 9.8, 7.65], [8.35, 12.6, 8.35], wood), box([8.3, 10.9, 7.3], [10.9, 11.5, 8.8], leafy(), [0, 0, 0.35]), box([6.2, 6, 11], [7.4, 8.2, 11.4], g, [0, 0, 0.4]), box([11, 4.8, 6.4], [11.4, 6.6, 7.6], g, [0.4, 0, 0]), ...wing(1), ...wing(-1)];
  },
  rune_book: () => { const c = tone('leather', 0.16, 0.07, 0.34), d = tone('leather', 0.1, 0.04, 0.22), g = { tex: mat('crystal'), color: [1.5, 0.9, 2] as V3, glow: 4 }; return [box([3, 2, 5.6], [12.4, 14, 6.8], c), box([3, 2, 9.4], [12.4, 14, 10.6], c), box([2.4, 2, 5.6], [3.8, 14, 10.6], d), box([3.8, 2.5, 6.8], [11.8, 13.5, 9.4], tone('plaster', 0.8, 0.72, 0.55)), box([7.6, 5, 10.5], [8.4, 11.4, 10.9], g), box([5.6, 9.2, 10.5], [8, 10, 10.9], g, [0, 0, 0.7]), box([8, 9.2, 10.5], [10.4, 10, 10.9], g, [0, 0, -0.7]), ...[[3, 2], [11.2, 2], [3, 12.8], [11.2, 12.8]].map(([x, y]) => box([x!, y!, 10.4], [x! + 1.2, y! + 1.2, 10.9], copper))]; },
  water_bucket: () => pail(tone('ice', 0.05, 0.25, 0.42)),
  magma_bucket: () => pail({ tex: mat('basalt'), glow: 2 }),
  thrum_dust: () => { const g = { tex: mat('thrum'), glow: 24, scale: 1.4 }; return [box([4, 3, 4], [12, 5.2, 12], g), box([5.2, 5, 5.4], [10.6, 7.4, 10.8], g), box([7, 7.2, 6.6], [9.4, 9.2, 9.2], g), box([2.6, 3, 9], [4.6, 4.2, 11], g), box([11.4, 3, 5], [13.4, 4.4, 7], g)]; },
  lever: () => [box([5, 0, 4], [11, 3, 12], { tex: mat('rubble') }), box([6.4, 2.6, 6], [9.6, 3.6, 10], { tex: mat('metal'), color: [0.27, 0.28, 0.31] }), box([7.2, 2.4, 7.2], [8.8, 12.6, 8.8], wood, [0, 0, -0.5]), box([9.4, 11, 6.8], [11.8, 13.4, 9.2], leather, [0, 0, -0.5])],
  stone_button: () => [box([3, 5, 6], [13, 11, 10], { tex: mat('ashlar') })],
  wood_button: () => [box([3, 5, 6], [13, 11, 10], { tex: mat('oak_planks') })],
  glass_pane: () => { const g = { tex: mat('ice'), scale: 1 }; return [box([0, 0, 7.4], [16, 1, 8.6], g), box([0, 15, 7.4], [16, 16, 8.6], g), box([0, 1, 7.4], [1, 15, 8.6], g), box([15, 1, 7.4], [16, 15, 8.6], g), box([4, 7, 7.7], [5, 14, 8.1], g, [0, 0, -0.7]), box([7, 5, 7.7], [8, 14.5, 8.1], g, [0, 0, -0.7])]; },
  iron_bars: () => { const m = { tex: mat('metal'), color: [0.34, 0.35, 0.39] as V3 }; return [...[1, 4.2, 7.4, 10.6, 13.8].map((x) => box([x, 0, 7.4], [x + 1.2, 16, 8.6], m)), box([0, 1.4, 7.5], [16, 2.6, 8.5], m), box([0, 13.4, 7.5], [16, 14.6, 8.5], m)]; },
  resin: () => { const r = tone('ice', 0.72, 0.3, 0.03); return [box([4.4, 3, 4.8], [11.6, 9.4, 11.2], r), box([5.4, 8.8, 5.8], [10.4, 11.6, 10.2], r), box([6.8, 11, 7], [9, 13.4, 9], r)]; },
  paper: () => { const c = tone('plaster', 0.82, 0.76, 0.6); return [box([3, 2, 7.4], [13, 14, 8], c, [0, 0.1, 0.06]), box([3.6, 2.6, 8.1], [13.6, 14.6, 8.6], c, [0, -0.06, -0.05]), ...[11.4, 9.4, 7.4, 5.4].map((y) => box([5, y, 8.6], [y === 5.4 ? 9 : 11.8, y + 0.5, 8.75], tone('plaster', 0.2, 0.16, 0.12)))]; },
  book: () => [box([3, 2, 5.6], [12.4, 14, 6.8], tone('leather', 0.36, 0.06, 0.045)), box([3, 2, 9.4], [12.4, 14, 10.6], tone('leather', 0.36, 0.06, 0.045)), box([2.4, 2, 5.6], [3.8, 14, 10.6], tone('leather', 0.24, 0.04, 0.03)), box([3.8, 2.5, 6.8], [11.8, 13.5, 9.4], tone('plaster', 0.8, 0.72, 0.55)), box([5, 9, 10.5], [10.4, 11.4, 10.8], { tex: mat('metal'), color: [2.7, 1.16, 0.6] })],
  firesteel: () => [box([3, 9.4, 7], [12, 11.4, 9], iron), box([2.6, 5.4, 7], [4.6, 11, 9], iron), box([10.6, 5.4, 7], [12.6, 11, 9], iron), box([5.6, 2, 6.8], [11, 6.6, 9.2], { tex: mat('slate'), color: [0.8, 0.8, 0.85], scale: 3 }, [0, 0, 0.3])],
  rod: () => [box([7.3, -1, 7.3], [8.7, 9, 8.7], leather), box([7.45, 8.6, 7.45], [8.55, 16, 8.55], wood), box([7.6, 15.6, 7.6], [8.4, 21, 8.4], wood), box([8.4, 3, 7], [10.4, 5.4, 9], iron), box([8.3, 20.4, 7.9], [12, 20.6, 8.1], cream, [0, 0, -0.5]), box([11.4, 13, 7.92], [11.56, 19.6, 8.08], cream), box([10.8, 11, 7.3], [12.2, 13.2, 8.7], tone('plaster', 0.7, 0.08, 0.04))],
  shield: () => {
    // boards in an iron rim, straight above and pointed below: from the top down, half the width of every step and where it begins and ends
    const p = { tex: mat('oak_planks'), scale: 1.4 }, steps = [[6.4, 16, 6.8], [5.2, 6.8, 4.2], [3.8, 4.2, 1.8], [2.2, 1.8, -0.4]] as const;
    return [
      ...steps.flatMap(([w, top, end], i) => [box([8 - w, end, 6.9], [8 + w, top, 8.6], iron), box([9 - w, end + 1, 6.7], [7 + w, i ? top + 1 : top - 1, 9], p)]),
      box([5.6, 7.4, 8.8], [10.4, 12.2, 10], iron), box([6.8, 8.6, 9.8], [9.2, 11, 11], iron), box([6.6, 5, 5.6], [9.4, 11, 7.1], leather),
    ];
  },
  clock: () => [box([3, 3, 6.4], [13, 13, 9], gold), box([4, 2.2, 6.8], [12, 13.8, 8.6], gold), box([2.2, 4, 6.8], [13.8, 12, 8.6], gold), box([4.2, 8, 8.8], [11.8, 11.8, 9.2], tone('plaster', 0.3, 0.55, 0.85)), box([4.2, 4.2, 8.8], [11.8, 8, 9.2], tone('plaster', 0.05, 0.06, 0.16)), box([8.4, 9, 9.2], [10.6, 11.2, 9.5], tone('plaster', 1.0, 0.72, 0.1)), box([5.4, 5, 9.2], [7.2, 6.8, 9.5], cream), box([7.6, 7.6, 9.2], [8.4, 8.4, 10], iron), box([7.7, 12.8, 7], [8.3, 15.6, 8.4], copper)],
  raw_trout: () => trout([0.32, 0.34, 0.2], [0.72, 0.62, 0.42]), roast_trout: () => trout([0.3, 0.13, 0.045], [0.48, 0.24, 0.09]),
  raw_char: () => trout([0.62, 0.2, 0.12], [0.8, 0.42, 0.28]), roast_char: () => trout([0.42, 0.14, 0.05], [0.56, 0.24, 0.09]),
  glass: () => { const g = { tex: mat('ice'), scale: 1 }, e: ItemBox[] = []; for (const a of [0, 15]) for (const b of [0, 15]) e.push(box([a, b, 0], [a + 1, b + 1, 16], g), box([a, 1, b], [a + 1, 15, b + 1], g), box([1, a, b], [15, a + 1, b + 1], g)); e.push(box([5, 8, 15.2], [6, 14, 15.6], g, [0, 0, -0.7]), box([15.2, 6, 5], [15.6, 13, 6], g, [0.7, 0, 0])); return e; },
};

for (const b of BREWS.values()) special[b.key] = () => brewBoxes(b);

// ------------------------------------------------------------------ what creatures leave behind, and what holds them

type Look = Partial<ItemBox> & Pick<ItemBox, 'tex'>;
const plain = (r: number, g: number, b: number, o: Partial<ItemBox> = {}): Look => ({ ...tone('plaster', r, g, b), scale: 1, ...o });
const glassy = (r: number, g: number, b: number, o: Partial<ItemBox> = {}): Look => ({ ...tone('ice', r, g, b), scale: 1, ...o });
/** Paper rolled up on a stick, with a ribbon around it and a seal on that. */
const scroll = (ribbon: Look, seal: Look): ItemBox[] => {
  const paper = tone('plaster', 0.80, 0.70, 0.49), edge = tone('plaster', 0.62, 0.51, 0.32), tube = (r: number, y0: number, y1: number, look: Look) => [0, 1, 2, 3].map((i) => box([8 - r, y0 - i * 0.01, 8 - r * 0.414], [8 + r, y1 + i * 0.01, 8 + r * 0.414], look, [0, 0.393 + i * 0.785, 0])), a = -0.72, c = Math.cos(a), s = Math.sin(a);
  return [
    ...tube(0.75, -1.4, 17.4, wood), ...tube(1.5, -2, -0.7, copper), ...tube(1.5, 16.7, 18, copper), ...tube(3.1, 0.6, 15.4, paper), ...tube(2.3, 0.3, 15.7, edge), ...tube(1.5, 0.1, 15.9, paper),
    box([8.4, 0.9, 9.6], [12, 15.1, 10.5], paper, [0, 0.55, 0]), ...tube(3.35, 6.4, 9.6, ribbon), box([8.4, 6.4, 9.5], [12.1, 9.6, 10.8], ribbon, [0, 0.55, 0]), box([6.4, 6.4, 10.6], [9.6, 9.6, 12.2], seal, [0, 0, 0.785]),
  ]
    .map((b) => ({ ...b, frame: [c, -s, 0, 8 - 8 * c + 8 * s, s, c, 0, 8 - 8 * s - 8 * c, 0, 0, 1, 0] }));
};
/** Something round about a middle, as wide and as tall as that. */
const ball = (x: number, y: number, z: number, w: number, h: number, look: Look): ItemBox[] => ([[1, 0.5, 0.5], [0.5, 1, 0.5], [0.5, 0.5, 1], [0.82, 0.82, 0.42], [0.82, 0.42, 0.82], [0.42, 0.82, 0.82], [0.68, 0.68, 0.68]] as const).map(([a, b, c]) => box([x - a * w, y - b * h, z - c * w], [x + a * w, y + b * h, z + c * w], look));
const linear = (c: number): V3 => [16, 8, 0].map((s) => Math.max(0.004, (((c >> s) & 255) / 255) ** 2.2)) as V3;
const verdigris: Look = { tex: mat('metal'), color: [0.55, 1.4, 1.25] }, silver: Look = { tex: mat('metal'), color: [2.5, 2.6, 2.7] }, soot = tone('basalt', 0.045, 0.043, 0.05), dark = plain(0.012, 0.012, 0.015);
/** An egg in the colours of whoever comes out of it. */
const spawnEgg = (kind: MobKey): ItemBox[] => {
  const [a, b] = SPECIES[kind].egg ?? [0x9a8f7c, 0x4a4238], ground = plain(...linear(a)), spot = plain(...linear(b));
  return [
    ...ball(8, 7.2, 8, 5.2, 6, ground), box([6.2, 12.4, 6.2], [9.8, 13.9, 9.8], ground),
    box([5.7, 8.2, 12.6], [8.2, 10.6, 13.5], spot, [0, 0, 0.2]), box([8.9, 4.4, 12.4], [10.5, 6, 13.4], spot, [0, 0, -0.3]), box([4.2, 4.2, 11.4], [5.8, 6, 12.6], spot, [0, 0, 0.4]), box([10, 9, 11.3], [12, 10.8, 12.6], spot, [0, 0, 0.3]),
    box([12.6, 6.6, 7], [13.5, 9.2, 9.4], spot, [0.25, 0, 0]), box([11.5, 3.4, 9.6], [12.7, 5, 11.2], spot, [0.4, 0, 0]), box([11.4, 10.2, 5.4], [12.7, 11.8, 7], spot, [0.2, 0, 0]), box([12.5, 3.6, 5], [13.3, 5, 6.4], spot, [0.6, 0, 0]),
    box([6.9, 13.4, 7.6], [9.1, 14.2, 9.5], spot, [0, 0.4, 0]), box([4.6, 11.6, 8.6], [6.2, 12.6, 10.4], spot, [0, 0.2, 0]),
  ];
};
/** A fish that puts its head out of a bucket. */
const caught = (back: V3, belly: V3, fin: V3, wide = 1.3, stripe?: V3): ItemBox[] => {
  const b = tone('clay', ...back), w = tone('clay', ...belly), f = tone('clay', ...fin);
  return [...pail(tone('ice', 0.05, 0.25, 0.42)), ...([
    [[5.4, 8.8, 8 - wide], [9.2, 15.6, 8 + wide], b], [[6.1, 15, 8 - wide * 0.8], [8.8, 17, 8 + wide * 0.8], b], [[8.8, 9.4, 7.9 - wide * 0.7], [10.2, 15.2, 8.1 + wide * 0.7], w], [[3.4, 10.4, 7.6], [5.8, 14.2, 8.4], f], [[6.6, 11, 8 + wide], [8.8, 12.6, 8.9 + wide], f],
    [[6.6, 14.4, 7.9 + wide], [7.8, 15.6, 8.3 + wide], dark], ...(stripe ? [[[5.3, 12.4, 7.9 - wide], [9.4, 13.4, 8.1 + wide], tone('clay', ...stripe)], [[5.3, 9.8, 7.9 - wide], [9.4, 10.6, 8.1 + wide], tone('clay', ...stripe)]] : []),
  ] as [V3, V3, Look][]).map(([a, c, look]) => box(a, c, look, [0, 0, 0]))];
};
Object.assign(special, {
  // a pair of wings hung up by the shoulders: skin between long fingers, like the dragon's own
  elytra: () => {
    const skin = tone('leather', 0.40, 0.13, 0.21), deep = tone('leather', 0.29, 0.085, 0.15), rib = tone('slate', 0.075, 0.045, 0.08), claw = plain(0.62, 0.52, 0.42);
    return [1, -1].flatMap((s) => {
      const at = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, look: Look, turn = 0) => box([8 + Math.min(s * x0, s * x1), y0, z0], [8 + Math.max(s * x0, s * x1), y1, z1], look, [0, 0, s * turn]);
      return [
        at(0.4, 3.6, 7.6, 2.8, 14, 8.1, skin, 0.02), at(2.4, 1.8, 7.7, 4.9, 13.8, 8.2, deep, 0.05), at(4.3, 2.8, 7.6, 7, 13, 8.1, skin, 0.09), at(6.2, 5.4, 7.7, 7.9, 12, 8.2, deep, 0.13),
        at(0.2, 13.2, 7.2, 4.4, 14.8, 8.8, rib, 0.10), at(3.9, 12.6, 7.3, 7.6, 14, 8.7, rib, -0.30), at(2.2, 1, 7.4, 2.8, 13.8, 8.4, rib, 0.03), at(4.5, 0.4, 7.4, 5.1, 13.6, 8.4, rib, 0.07), at(7.1, 2.4, 7.4, 7.8, 12.8, 8.4, rib, 0.11), at(6.7, 13, 7.5, 7.7, 15.2, 8.5, claw, -0.35),
      ];
    });
  },
  // red paper with white bands around a charge, on a stick
  rocket: () => {
    const red = plain(0.60, 0.035, 0.022), white = plain(0.86, 0.83, 0.74), blue = plain(0.05, 0.09, 0.30), tube = (r: number, y0: number, y1: number, look: Look) => [0, 0.524, 1.047].map((a) => box([8 - r, y0, 8 - r], [8 + r, y1, 8 + r], look, [0, a, 0]));
    return [
      box([7.55, -3.4, 9.6], [8.45, 8.6, 10.5], wood), ...tube(1.85, 3.6, 11.2, red), ...tube(1.95, 4.6, 5.8, white), ...tube(1.95, 8.8, 10, white), box([6.6, 6.7, 9], [9.4, 7.5, 10.8], cream),
      ...tube(2.1, 11, 11.7, blue), ...tube(1.6, 11.6, 12.8, blue), ...tube(1.05, 12.7, 13.9, blue), ...tube(0.5, 13.8, 15, white), box([7.75, 1.9, 7.75], [8.25, 3.9, 8.25], cream, [0.25, 0, 0.2]),
    ];
  },
  star: () => { const c = tone('basalt', 0.17, 0.165, 0.18), s = { ...tone('thatch', 0.6, 0.46, 0.25), scale: 3 }; return [...ball(8, 7.4, 8, 4.4, 4.4, c), box([7.5, 2.7, 3.3], [8.5, 12.1, 12.7], s), box([3.3, 2.7, 7.5], [12.7, 12.1, 8.5], s), box([4.6, 2.8, 4.6], [11.4, 12, 11.4], c, [0, 0.4, 0]), box([7.6, 11.8, 7.6], [8.4, 14.8, 8.4], cream, [0.2, 0, -0.35])]; },
  rotten_meat: () => [...chop([0.4, 0.15, 0.08], [0.34, 0.3, 0.13], false), box([5.2, 8.6, 9.5], [7.2, 10.2, 10.1], plain(0.2, 0.26, 0.08)), box([8.6, 6.4, 9.5], [10.6, 7.6, 10.1], plain(0.2, 0.26, 0.08)), box([8.2, 9.4, 9.6], [9.4, 10.4, 10], dark), box([1.6, 4.2, 7.3], [4.4, 5.8, 8.7], cream, [0, 0, 0.6])],
  spider_eye: () => [...ball(8, 8, 8, 4.8, 4.8, glassy(0.42, 0.012, 0.02)), box([5.9, 6, 12.2], [10.1, 10.2, 13], glassy(0.7, 0.04, 0.02, { glow: 2 })), box([6.9, 6.6, 12.8], [9.1, 9.6, 13.3], dark), box([9.2, 9.2, 13], [10.2, 10.2, 13.5], plain(0.95, 0.9, 0.9)), ...[[3.4, 4.4, 0.5], [5.4, 2.4, 0.2], [2.4, 7, 0.9]].map(([x, y, a]) => box([x! - 0.5, y! - 2.6, 5], [x! + 0.5, y! + 1.4, 6], plain(0.3, 0.04, 0.05), [0, 0, a!]))],
  reef_fish: () => { const o = tone('clay', 0.88, 0.28, 0.03), w = tone('clay', 0.85, 0.83, 0.78), d = tone('clay', 0.05, 0.05, 0.07); return [box([3, 5, 6.8], [12, 10.8, 9.2], o), box([4, 4, 7], [10.6, 11.8, 9], o), box([1.6, 6, 7], [3.4, 9.6, 9], o), box([4.8, 3.9, 6.6], [6.2, 11.9, 9.4], w), box([8.6, 3.9, 6.6], [9.9, 11.9, 9.4], w), box([4.4, 4, 6.7], [4.8, 11.8, 9.3], d), box([9.9, 4, 6.7], [10.3, 11.8, 9.3], d), box([12, 6.4, 7.2], [13.4, 9.4, 8.8], w), box([13, 4.6, 7.5], [15.4, 11, 8.5], o), box([5.4, 11.6, 7.6], [10.4, 13.6, 8.4], o, [0, 0, -0.15]), box([6, 2.2, 7.6], [8.6, 4.2, 8.4], o, [0, 0, 0.3]), box([2.6, 7.9, 9], [3.8, 9.1, 9.5], dark)]; },
  pufferfish: () => { const y = plain(0.88, 0.56, 0.06), w = plain(0.88, 0.84, 0.72), o = plain(0.62, 0.32, 0.03), spikes = [[4, 11.6, 8], [8, 13, 8], [11.8, 11.4, 8], [5.4, 12, 11.4], [10.4, 12, 11], [12.6, 8.4, 9.6], [3.2, 8.2, 10.4], [12.4, 5, 11]].map(([x, h, z]) => box([x! - 0.4, h! - 0.9, z! - 0.4], [x! + 0.4, h! + 1, z! + 0.4], o, [(z! - 8) * 0.12, 0, (8 - x!) * 0.16])); return [...ball(8, 7.8, 8, 4.9, 4.9, y), box([4.6, 3.2, 4.6], [11.4, 6, 11.8], w), box([5.8, 2.6, 5.8], [10.2, 4, 10.4], w), box([4.9, 8.4, 12.1], [6.6, 10.1, 12.9], plain(0.95, 0.95, 0.92)), box([9.4, 8.4, 12.1], [11.1, 10.1, 12.9], plain(0.95, 0.95, 0.92)), box([5.4, 8.7, 12.7], [6.3, 9.8, 13.2], dark), box([9.7, 8.7, 12.7], [10.6, 9.8, 13.2], dark), box([6.9, 6.2, 12.7], [9.1, 7.6, 13.5], o), box([1.8, 6.4, 7], [3.6, 9, 8], o, [0, 0, 0.3]), box([12.4, 6.4, 7], [14.2, 9, 8], o, [0, 0, -0.3]), ...spikes]; },
  snowball: () => ball(8, 7.6, 8, 4.9, 4.9, { tex: mat('snow'), scale: 2 }),
  flicker_pearl: () => [...ball(8, 7.8, 8, 4.7, 4.7, glassy(0.03, 0.2, 0.26)), ...ball(7.4, 8.4, 9.2, 3.8, 3.8, glassy(0.1, 0.58, 0.6)), box([5.7, 9.6, 12.2], [7.3, 11.2, 13.1], plain(0.85, 1, 1)), box([9.6, 5.4, 12], [10.8, 6.6, 12.8], glassy(0.42, 0.14, 0.75))],
  gust: () => [...bottle([0.5, 0.68, 0.74]), ...[[4.6, 0], [5.6, 0.5], [6.6, -0.4]].map(([y, a]) => box([3.2, y!, 3.2], [12.8, y! + 0.5, 12.8], plain(0.95, 0.98, 1), [0, a!, 0.06])), box([6.4, 4.4, 12.4], [9.2, 5, 13], plain(0.95, 0.98, 1), [0, 0, 0.5])],
  kite_membrane: () => { const skin = tone('leather', 0.055, 0.08, 0.2), rib = tone('plaster', 0.36, 0.42, 0.5); return [box([2.4, 4.6, 7.6], [7.4, 11.4, 8.3], skin, [0, 0, 0.12]), box([6.8, 3.6, 7.7], [11, 11.8, 8.4], skin, [0, 0, -0.1]), box([10, 5.6, 7.6], [13.8, 11.4, 8.3], skin, [0, 0, -0.3]), box([4.2, 2.6, 7.7], [6.4, 5.4, 8.2], skin, [0, 0, 0.4]), ...[[2.6, 0.32], [6.8, 0.05], [10.8, -0.28]].map(([x, a]) => box([x!, 3, 7.4], [x! + 0.8, 13, 8.7], rib, [0, 0, a!])), box([2, 11.4, 7.2], [13.8, 12.7, 8.9], rib, [0, 0, -0.06])]; },
  ember_rod: () => [box([7, -1, 7], [9, 15, 9], glassy(1, 0.36, 0.03, { glow: 8 })), box([6.7, 1, 6.7], [9.3, 2.6, 9.3], tone('basalt', 0.12, 0.05, 0.03)), box([6.7, 6.4, 6.7], [9.3, 7.6, 9.3], tone('basalt', 0.12, 0.05, 0.03)), box([6.7, 11.4, 6.7], [9.3, 12.8, 9.3], tone('basalt', 0.12, 0.05, 0.03)), box([7.4, 14.8, 7.4], [8.6, 16.6, 8.6], glassy(1, 0.7, 0.2, { glow: 12 }))],
  magma_cream: () => [...ball(8, 7.4, 8, 4.8, 4.4, glassy(0.95, 0.27, 0.02, { glow: 5 })), box([4, 8.6, 5], [7.6, 11.6, 8.8], tone('basalt', 0.1, 0.05, 0.03)), box([8.6, 3.6, 10.4], [12, 6.6, 12.6], tone('basalt', 0.1, 0.05, 0.03)), box([10.4, 8.2, 6], [12.9, 10, 9.4], tone('basalt', 0.1, 0.05, 0.03)), box([4.4, 4.6, 11], [6.6, 6.6, 12.9], glassy(1, 0.62, 0.1, { glow: 8 }))],
  tear: () => { const t = glassy(0.58, 0.84, 0.96); return [...ball(8, 5.8, 8, 4, 4, t), box([5.8, 8.4, 5.8], [10.2, 10.8, 10.2], t), box([6.6, 10.4, 6.6], [9.4, 12.8, 9.4], t), box([7.4, 12.6, 7.4], [8.6, 15.2, 8.6], t), box([5.6, 5.4, 11.4], [6.9, 7.8, 12.4], plain(1, 1, 1))]; },
  soot_skull: () => { const e = glassy(1, 0.3, 0.02, { glow: 9 }), t = tone('basalt', 0.13, 0.125, 0.13); return [box([3.4, 5, 3.4], [12.6, 13, 12], soot), box([4.2, 12.6, 4.2], [11.8, 13.8, 11.4], soot), box([4.2, 2.6, 5], [11.8, 5.4, 12.2], soot), box([4.6, 7.4, 11.7], [7.2, 10, 12.3], dark), box([8.8, 7.4, 11.7], [11.4, 10, 12.3], dark), box([5.4, 8, 12.1], [6.6, 9.2, 12.6], e), box([9.4, 8, 12.1], [10.6, 9.2, 12.6], e), box([7.4, 5.8, 11.8], [8.6, 7.2, 12.3], dark), ...[4.8, 6.4, 8, 9.6].map((x) => box([x, 3.4, 12], [x + 1.1, 5.2, 12.6], t))]; },
  ink: () => [...ball(8, 6.8, 8, 4.8, 4.4, tone('ice', 0.02, 0.022, 0.04)), box([6.2, 10.4, 6.2], [9.8, 12.4, 9.8], tone('ice', 0.03, 0.03, 0.055)), box([5.6, 12, 5.6], [10.4, 13.2, 10.4], leather), box([5.4, 7.6, 11.9], [6.8, 9.2, 12.7], plain(0.36, 0.4, 0.5))],
  glow_ink: () => [...ball(8, 6.8, 8, 4.8, 4.4, glassy(0.03, 0.72, 0.62, { glow: 7 })), box([6.2, 10.4, 6.2], [9.8, 12.4, 9.8], glassy(0.02, 0.4, 0.36, { glow: 3 })), box([5.6, 12, 5.6], [10.4, 13.2, 10.4], leather), box([5.4, 7.6, 11.9], [6.8, 9.2, 12.7], plain(0.8, 1, 0.96, { glow: 9 }))],
  nautilus_shell: () => { const c = plain(0.84, 0.74, 0.6), s = plain(0.5, 0.17, 0.08), n = 15; return [...Array.from({ length: n }, (_, i) => { const t = i / (n - 1), a = -1.9 + t * 7.4, r = 5.4 * (1 - t * 0.8), w = 2.9 * (1 - t * 0.62), x = 8 + Math.cos(a) * r, y = 7.8 + Math.sin(a) * r; return box([x - w, y - w, 8 - w * 0.95], [x + w, y + w, 8 + w * 0.95], i % 2 && i > 2 ? s : c, [0, 0, a]); }), box([4.2, 1.6, 6.6], [7.4, 4.4, 9.4], plain(0.3, 0.12, 0.08))]; },
  limpet_shell: () => { const a = tone('slate', 0.36, 0.22, 0.42), b = tone('slate', 0.52, 0.38, 0.55); return [...[0, 0.785].flatMap((q) => [box([2.4, 2.4, 2.4], [13.6, 4.8, 13.6], a, [0, q, 0]), box([3.6, 4.6, 3.6], [12.4, 7.2, 12.4], b, [0, q, 0]), box([5, 7, 5], [11, 9.6, 11], a, [0, q, 0]), box([6.3, 9.4, 6.3], [9.7, 11.6, 9.7], b, [0, q, 0])]), box([7, 11.4, 7], [9, 12.8, 9], plain(0.8, 0.74, 0.8))]; },
  scute: () => { const g = tone('leather', 0.13, 0.27, 0.05), d = tone('leather', 0.07, 0.15, 0.03), l = tone('leather', 0.26, 0.42, 0.1); return [0, 1.047, 2.094].map((a) => box([2.8, 5, 7], [13.2, 11, 8.4], d, [0, 0, a])).concat([0, 1.047, 2.094].map((a) => box([4, 5.7, 8.2], [12, 10.3, 9.2], g, [0, 0, a])), [box([6.2, 6.4, 9], [9.8, 9.8, 9.8], l, [0, 0, 0.5])]); },
  plate: () => { const p = tone('leather', 0.42, 0.2, 0.14), d = tone('leather', 0.26, 0.11, 0.075); return [box([3, 3.4, 7], [13, 6, 9], p), box([2.6, 6.2, 7.4], [13.4, 8.8, 9.6], d), box([3, 9, 7], [13, 11.6, 9], p), box([4.4, 11.8, 6.8], [11.6, 13.2, 8.6], d), ...[4.2, 7.3, 10.4].map((x) => box([x, 6.8, 9.4], [x + 1.4, 8.2, 10.2], p))]; },
  penny: () => { const r = silver, e: Look = { tex: mat('metal'), color: [1.35, 1.42, 1.5] }; return [...[0, 0.524, 1.047, 1.571, 2.094, 2.618].map((a) => box([2.6, 6.5, 7.1], [13.4, 9.5, 8.7], r, [0, 0, a])), box([4.6, 4.6, 8.6], [11.4, 11.4, 9], e, [0, 0, 0.785]), box([4.6, 4.6, 8.6], [11.4, 11.4, 9], e), ...[-0.5, -0.24, 0, 0.24, 0.5].map((a) => box([7.7 - a * 4, 5.2, 8.9], [8.4 - a * 4, 10.8 - Math.abs(a) * 3, 9.5], r, [0, 0, a])), box([5.4, 4.8, 8.9], [10.6, 5.6, 9.5], r)]; },
  goat_horn: () => { const h = tone('leather', 0.36, 0.27, 0.17), d = tone('leather', 0.2, 0.14, 0.09), n = 9; return [...Array.from({ length: n }, (_, i) => { const t = i / (n - 1), a = 0.1 + t * 2.3, r = 5.6, w = 2.6 * (1 - t * 0.78), x = 8 + Math.cos(a) * r - 1, y = 4.4 + Math.sin(a) * r; return box([x - w, y - 1.15, 8 - w], [x + w, y + 1.15, 8 + w], i % 2 ? d : h, [0, 0, a]); }), box([9.6, 2.4, 5], [15.4, 4, 11], copper, [0, 0, 0.1])]; },
  dry_lilt: () => { const w = { ...tone('wool', 0.42, 0.4, 0.36), scale: 1.4 }, d = plain(0.07, 0.06, 0.055); return [box([3.4, 5, 3.4], [12.6, 13, 12.6], w), box([4.2, 12.6, 4.2], [11.8, 13.8, 11.8], w), box([2.9, 6.4, 4.4], [13.1, 11.6, 11.6], w), box([4.8, 8.8, 12.4], [7, 9.4, 13], d, [0, 0, -0.2]), box([9, 8.8, 12.4], [11.2, 9.4, 13], d, [0, 0, 0.2]), box([7, 6.8, 12.4], [9, 7.3, 13], d), ...[[4.4, 4.6], [7.4, 5.2], [10.4, 4.6], [4.6, 10], [7.6, 10.6], [10.6, 10]].map(([x, z], i) => box([x!, 1.4 + (i % 3) * 0.6, z!], [x! + 1.2, 5.4, z! + 1.2], w, [0, 0, (i % 2 ? 1 : -1) * 0.12]))]; },
  dragon_heart: () => { const c: Look = { tex: mat('crystal'), color: [2.4, 0.42, 1.7], glow: 7, scale: 1.2 }, s = tone('slate', 0.035, 0.03, 0.055); return [box([5, 3.6, 5], [11, 11, 11], c, [0, 0.785, 0]), box([5.4, 4, 5.4], [10.6, 12.4, 10.6], c), box([6.6, 12, 6.6], [9.4, 14.6, 9.4], c, [0, 0.4, 0]), box([4.2, 1.6, 4.2], [11.8, 4.6, 11.8], s), box([3.4, 3.6, 6.6], [5, 8.6, 9.4], s, [0, 0, 0.16]), box([11, 3.6, 6.6], [12.6, 8.6, 9.4], s, [0, 0, -0.16]), box([6.6, 3.6, 11], [9.4, 8, 12.6], s, [0.16, 0, 0]), box([6.6, 3.6, 3.4], [9.4, 8.8, 5], s, [-0.16, 0, 0])]; },
  trout_bucket: () => caught([0.32, 0.34, 0.2], [0.72, 0.62, 0.42], [0.24, 0.25, 0.14]), char_bucket: () => caught([0.62, 0.2, 0.12], [0.8, 0.42, 0.28], [0.44, 0.13, 0.08], 1.5), reef_bucket: () => caught([0.88, 0.28, 0.03], [0.88, 0.34, 0.06], [0.88, 0.28, 0.03], 1, [0.85, 0.83, 0.78]),
  puffer_bucket: () => { const y = plain(0.88, 0.56, 0.06); return [...pail(tone('ice', 0.05, 0.25, 0.42)), ...ball(8, 12.6, 8, 3.4, 3.4, y), box([5.4, 13, 10.6], [6.8, 14.4, 11.5], dark), box([9.2, 13, 10.6], [10.6, 14.4, 11.5], dark), box([7, 11.4, 11], [9, 12.4, 11.8], plain(0.62, 0.32, 0.03)), ...[[5, 15], [8, 16], [11, 15], [4.4, 12.6], [11.8, 12.6]].map(([x, h]) => box([x! - 0.35, h! - 0.8, 7.6], [x! + 0.35, h! + 0.9, 8.4], plain(0.62, 0.32, 0.03), [0, 0, (8 - x!) * 0.2]))]; },
  axolotl_bucket: () => { const p = plain(0.92, 0.5, 0.56), g = plain(0.72, 0.12, 0.26); return [...pail(tone('ice', 0.05, 0.25, 0.42)), box([4.8, 10.4, 6.4], [11.2, 14.6, 12], p), box([5.6, 14.2, 6.8], [10.4, 15.2, 11.2], p), box([5, 12.4, 11.8], [6, 13.4, 12.3], dark), box([10, 12.4, 11.8], [11, 13.4, 12.3], dark), box([6.8, 11.4, 11.8], [9.2, 11.9, 12.2], g), ...[1, -1].flatMap((d) => [0, 1, 2].map((i) => box([8 + d * 4.6 - 1.4, 11.4 + i * 1.5, 7.2], [8 + d * 4.6 + 1.4, 12.3 + i * 1.5, 7.9], g, [0, 0, d * (-0.2 + i * 0.35)])))]; },
  tadpole_bucket: () => { const b = plain(0.13, 0.08, 0.04); return [...pail(tone('ice', 0.05, 0.25, 0.42)), ...ball(7.6, 11.8, 8.6, 2.6, 2.4, b), box([9.4, 11, 8], [13, 12.8, 8.8], b, [0, 0.4, 0]), box([5.8, 12.2, 10.6], [6.8, 13.2, 11.3], dark), box([8.2, 12.2, 10.6], [9.2, 13.2, 11.3], dark)]; },
  harpoon: () => { const s = tone('pine_planks', 0.16, 0.075, 0.035), t = tone('thatch', 0.6, 0.46, 0.25); return [box([7.3, -5, 7.3], [8.7, 13, 8.7], s), box([7, -0.4, 7], [9, 3, 9], leather), box([6.8, 10.8, 6.8], [9.2, 13, 9.2], t), box([7.1, 12.6, 7.1], [8.9, 15, 8.9], verdigris), box([6.6, 14.6, 7.4], [9.4, 18.6, 8.6], verdigris), box([7.3, 18.2, 7.5], [8.7, 20.6, 8.5], verdigris), box([7.65, 20.2, 7.65], [8.35, 22, 8.35], verdigris), box([4.7, 13.4, 7.5], [6, 17.4, 8.5], verdigris, [0, 0, -0.5]), box([10, 13.4, 7.5], [11.3, 17.4, 8.5], verdigris, [0, 0, 0.5]), box([6.9, -6, 6.9], [9.1, -4.6, 9.1], copper), box([8.6, -4.4, 7.7], [11, -3.8, 8.3], t, [0, 0, -0.7])]; },
  harness: () => { const l = tone('leather', 0.3, 0.125, 0.045), g = glassy(0.3, 0.62, 0.7), b = { ...tone('wool', 0.62, 0.12, 0.06), scale: 1.5 }; return [box([1.6, 6.6, 6.6], [14.4, 9.8, 8.2], l), ...[4.6, 11.4].flatMap((x) => [...[0, 0.785].map((a) => box([x - 2.7, 5.5, 7.6], [x + 2.7, 10.9, 9.8], copper, [0, 0, a])), ...[0, 0.785].map((a) => box([x - 1.9, 6.3, 9.6], [x + 1.9, 10.1, 10.2], g, [0, 0, a])), box([x - 1.3, 8.6, 10.1], [x - 0.3, 9.6, 10.5], plain(1, 1, 1))]), box([7.2, 7.4, 8], [8.8, 9, 9.6], copper), box([2.4, 2.4, 6.4], [13.6, 6.4, 7.6], b), box([2.4, 1, 6.4], [4, 3, 7.6], b), box([6.6, 1, 6.4], [9.4, 3, 7.6], b), box([12, 1, 6.4], [13.6, 3, 7.6], b), box([6.8, 11, 6], [9.2, 14.6, 7.2], l), box([6.2, 13.6, 5.8], [9.8, 15, 7.4], copper)]; },
  wolf_coat: () => { const p = tone('leather', 0.42, 0.2, 0.14), d = tone('leather', 0.26, 0.11, 0.075); return [...[0, 1, 2, 3].flatMap((i) => { const z = 2.6 + i * 2.8, look = i % 2 ? d : p, up = i === 0 || i === 3 ? 0 : 0.5; return [box([3.6, 9 + up, z], [12.4, 11 + up, z + 2.7], look), box([2.2, 3.6, z], [4, 10 + up, z + 2.7], look, [0, 0, -0.07]), box([12, 3.6, z], [13.8, 10 + up, z + 2.7], look, [0, 0, 0.07])]; }), box([4.6, 3.4, 13], [11.4, 9.4, 14.6], p), box([6, 2.4, 13.4], [10, 4.2, 14.8], d), box([6.9, 6, 14.4], [9.1, 8.2, 15.1], copper, [0, 0, 0.785]), box([2, 5.8, 4], [2.5, 7, 12], leather), box([13.5, 5.8, 4], [14, 7, 12], leather)]; },
  charm: () => { const f = plain(0.86, 0.85, 0.8), t = plain(0.42, 0.4, 0.38); return [box([5, 5.2, 7], [11, 11.2, 8.8], silver, [0, 0, 0.785]), box([5, 5.2, 7], [11, 11.2, 8.8], silver), box([6.3, 6.5, 8.6], [9.7, 9.9, 9.8], { tex: mat('crystal'), color: [0.5, 1.6, 1.2], glow: 7 }, [0, 0, 0.785]), box([7.3, 11.8, 7.4], [8.7, 13.4, 8.4], silver), box([6.7, 12.8, 7.6], [7.5, 16.2, 8.2], leather, [0, 0, 0.6]), box([8.5, 12.8, 7.6], [9.3, 16.2, 8.2], leather, [0, 0, -0.6]), box([4.1, 0.8, 7.7], [5.7, 5.8, 8.1], f, [0, 0, -0.3]), box([10.3, 0.8, 7.7], [11.9, 5.8, 8.1], f, [0, 0, 0.3]), box([3.5, 0, 7.75], [4.6, 1.8, 8.05], t, [0, 0, -0.3]), box([11.4, 0, 7.75], [12.5, 1.8, 8.05], t, [0, 0, 0.3]), box([7.3, 0.6, 7.6], [8.7, 5, 8.2], f), box([7.4, 0, 7.7], [8.6, 1.4, 8.1], t)]; },
  turtle_hood: () => { const g = tone('leather', 0.11, 0.22, 0.045), l = tone('leather', 0.22, 0.38, 0.09); return [...armorBoxes(0, g).slice(0, 5), box([4, 13, 4], [12, 14.6, 12], g), box([5.6, 14.2, 5.6], [10.4, 15.6, 10.4], l), box([4.4, 10, 12.6], [7.4, 12.8, 13.7], l), box([8.6, 10, 12.6], [11.6, 12.8, 13.7], l), box([12.6, 9.6, 4.6], [13.7, 12.8, 7.6], l), box([12.6, 9.6, 8.6], [13.7, 12.8, 11.6], l), box([2.6, 8.4, 12.4], [13.4, 9.6, 14.6], g)]; },
  crown: () => { const m: Look = { tex: mat('metal'), color: [0.62, 0.6, 0.78] }, b = tone('plaster', 0.8, 0.74, 0.6), gem: Look = { tex: mat('crystal'), color: [0.7, 1.2, 1.9], glow: 7 }; return [box([3, 5, 12], [13, 8.6, 13.2], m), box([3, 5, 2.8], [13, 8.6, 4], m), box([2.8, 5, 3], [4, 8.6, 13], m), box([12, 5, 3], [13.2, 8.6, 13], m), ...[[2.9, 12], [12, 12], [2.9, 2.9], [12, 2.9], [12.1, 7.4], [2.7, 7.4], [7.4, 2.7]].flatMap(([x, z]) => [box([x!, 8.4, z!], [x! + 1.2, 11.6, z! + 1.2], m), box([x! + 0.2, 11.4, z! + 0.2], [x! + 1, 13, z! + 1], b)]), box([6.9, 8.4, 12.1], [9.1, 12.8, 13.1], m), box([7.4, 12.6, 12.2], [8.6, 14.8, 13], b), box([6.7, 5.7, 12.8], [9.3, 8.3, 13.8], gem, [0, 0, 0.785]), box([4.4, 6.2, 13], [5.6, 7.4, 13.5], gem), box([10.4, 6.2, 13], [11.6, 7.4, 13.5], gem), box([13, 6.2, 5.4], [13.5, 7.4, 6.6], gem), box([13, 6.2, 9.4], [13.5, 7.4, 10.6], gem)]; },
  // a dark pebble with the light of a waystone in it
  warp_stone: () => {
    const ring = (w: number, z0: number, z1: number, look: Look) => [0, 1, 2, 3, 4, 5].map((i) => box([8 - w, 8 - w * 0.268, z0 - i * 0.01], [8 + w, 8 + w * 0.268, z1 + i * 0.01], look, [0, 0, i * 0.5236])), s = tone('slate', 0.105, 0.105, 0.14), d = tone('slate', 0.055, 0.055, 0.08), c: Look = { tex: mat('crystal'), glow: 7 };
    return [
      ...ring(5.9, 6.5, 9.5, s), ...ring(5.1, 5.8, 10.2, s), ...ring(3.7, 9.8, 10.6, tone('metal', 0.80, 0.52, 0.14)), ...ring(3.1, 9.8, 10.8, d), box([6.6, 6.2, 10], [9.4, 9.8, 11.8], c, [0, 0, 0.785]), box([7.1, 5.7, 10], [8.9, 10.3, 11.5], c),
      ...[0, 1, 2, 3].map((i) => { const a = 0.785 + i * 1.571, x = 8 + Math.cos(a) * 4.45, y = 8 + Math.sin(a) * 4.45; return box([x - 0.3, y - 0.75, 9.9], [x + 0.3, y + 0.75, 10.4], c, [0, 0, a]); }),
    ];
  },
  warp_scroll: () => scroll(tone('wool', 0.24, 0.05, 0.42), { tex: mat('crystal'), glow: 7 }), return_scroll: () => scroll(tone('wool', 0.03, 0.22, 0.17), copper),
} satisfies Record<string, () => ItemBox[]>);
/** A loose heap of something. */
const heap = (look: Look): ItemBox[] => [box([4, 3, 4], [12, 5.2, 12], look), box([5.2, 5, 5.4], [10.6, 7.4, 10.8], look), box([7, 7.2, 6.6], [9.4, 9.2, 9.2], look), box([2.6, 3, 9], [4.6, 4.2, 11], look), box([11, 3, 3.6], [13.2, 4.4, 6], look), box([9.6, 3, 11.4], [11.4, 4, 13], look)];
// what the Nether and the End have to offer
Object.assign(special, {
  blaze_powder: () => heap(plain(1, 0.42, 0.04, { glow: 3 })), glowstone_dust: () => heap(plain(1, 0.66, 0.24, { glow: 3 })),
  ender_eye: () => [...ball(8, 7.8, 8, 4.7, 4.7, glassy(0.05, 0.30, 0.17)), ...ball(8, 7.8, 9.1, 3.9, 3.9, glassy(0.26, 0.72, 0.30)), box([7.1, 4.6, 12.2], [8.9, 11, 13.3], plain(0.01, 0.03, 0.02)), box([6.6, 5.8, 12.1], [9.4, 9.8, 13.2], plain(0.01, 0.03, 0.02)), box([5.6, 9.4, 12.2], [6.8, 10.6, 13], plain(0.9, 1, 0.8))],
  fire_charge: () => { const c = tone('basalt', 0.13, 0.085, 0.07), g = glassy(1, 0.34, 0.04, { glow: 5 }); return [...ball(8, 7.6, 8, 4.7, 4.7, c), ...ball(8, 7.6, 8, 4.35, 4.35, g).map((b) => ({ ...b, rot: [0.5, 0.6, 0.2] as V3 })), box([4.2, 8.4, 11.6], [7, 11.2, 12.6], c), box([9.2, 4.4, 11.4], [11.8, 7.4, 12.6], c)]; },
  quartz: () => { const q: Look = { tex: mat('marble'), color: [1.2, 1.17, 1.12], scale: 1 }; return [box([6, 2, 6], [10, 11.4, 10], q, [0, 0.4, 0.14]), box([6.6, 11, 6.8], [9, 13.6, 9.2], q, [0, 0.4, 0.14]), box([3.4, 2, 7], [6.6, 8, 10], q, [0, 0.2, 0.44]), box([9.6, 2, 6], [12.4, 7, 9], q, [0.1, 0.5, -0.42]), box([4.6, 1.4, 4.6], [11.4, 3.4, 11.4], q)]; },
  nether_brick: () => [box([1.6, 5, 5], [14.4, 10.4, 11], { tex: mat('nether_brick'), scale: 1, color: [1.5, 1.4, 1.4] })],
  chorus_fruit: () => { const p = tone('wart', 0.30, 0.12, 0.32), d = tone('wart', 0.2, 0.08, 0.23); return [...ball(8, 7.4, 8, 4.4, 4.2, p), box([6.4, 11, 6.4], [9.6, 13, 9.6], d), box([7.2, 12.8, 7.2], [8.8, 14.4, 8.8], d), box([3.4, 6, 6.6], [4.6, 9, 9.4], d), box([11.4, 5.4, 6], [12.6, 8, 8.8], d), box([6, 5.4, 11.4], [9.4, 8.6, 12.7], d)]; },
  end_crystal: () => {
    const g = glassy(0.86, 0.8, 0.92), r = 3.9, w = 0.42, edges = [-r, r].flatMap((a) => [-r, r].flatMap((b): ItemBox[] => [{ from: [-r - w, a - w, b - w], to: [r + w, a + w, b + w], ...g }, { from: [a - w, -r - w, b - w], to: [a + w, r + w, b + w], ...g }, { from: [a - w, b - w, -r - w], to: [a + w, b + w, r + w], ...g }]));
    // it stands on one of its corners
    const k = 1 / Math.sqrt(3), a = 1 / Math.sqrt(2), b = 1 / Math.sqrt(6), up: Frame = [a, 0, -a, 8, k, k, k, 10.6, b, -2 * b, b, 8];
    return [...mini(voxelBoxes(B.END_CRYSTAL), 0.8, [1.6, 0, 1.6]), ...edges.map((q) => ({ ...q, frame: up })), { from: [-2, -2, -2], to: [2, 2, 2], ...plain(1, 0.3, 0.78, { glow: 5 }), frame: up }];
  },
} satisfies Record<string, () => ItemBox[]>);
for (const k of Object.keys(SPECIES) as MobKey[]) special[`egg_${k}`] = () => spawnEgg(k);

const cache = new Map<string, ItemModel>();
/** Geometry of any item, built once. */
export function itemModel(key: string): ItemModel {
  let m = cache.get(key);
  if (!m) cache.set(key, (m = build(key)));
  return m;
}
/** A thin plate between four corners, as flat as it can be without tearing off its neighbours. */
function plate(a: V3, b: V3, c: V3, d: V3, L: number, H: number, look: Partial<ItemBox>): ItemBox {
  const X = a.map((_, i) => (b[i]! + c[i]! - a[i]! - d[i]!) / 2 / L), Y = a.map((_, i) => (c[i]! + d[i]! - a[i]! - b[i]!) / 2 / H), n = [X[1]! * Y[2]! - X[2]! * Y[1]!, X[2]! * Y[0]! - X[0]! * Y[2]!, X[0]! * Y[1]! - X[1]! * Y[0]!], l = Math.hypot(...n) || 1;
  return { from: [-0.02 * L, 0, -0.1], to: [1.02 * L, H, 0.1], ...look, frame: [0, 1, 2].flatMap((i) => [X[i]!, Y[i]!, n[i]! / l, (a[i]! + b[i]! + c[i]! + d[i]!) / 4 - X[i]! * L / 2 - Y[i]! * H / 2]) } as ItemBox;
}
const wide = (q: ModelBox) => q.to[0] - q.from[0];
/** Something round that is wider than it is deep, and open above: one sees what lies in it. */
const dish = (q: ModelBox) => !!q.inside && q.glow !== 7 && q.to[1] - q.from[1] < wide(q) * 0.3;
/** Is this the outside of that? */
const holds = (q: ModelBox, d: ModelBox) => !!q.round && !q.inside && q.to[1] > d.from[1] + 0.1 && Math.abs(q.from[0] + q.to[0] - d.from[0] - d.to[0]) < 0.1 && wide(q) * Math.max(1, q.taper?.[0] ?? 1) > wide(d) * Math.max(1, d.taper?.[0] ?? 1) - 0.1;
/** A part of a block as it is drawn when the block lies about, or is held: turned parts become a sheaf of boxes, each of which has two of the sides, or a ring of plates if they are `hollow`. */
function looseParts(q: ModelBox, hollow = false): ItemBox[] {
  const shown = q.glow === 6, look = { tex: q.tex, glow: q.glow, color: shown ? [q.tint ?? 0, 0, 0] as V3 /* the number of a picture */ : q.tint ? TINT[q.tint] : undefined, sheen: q.tint && !shown ? PALETTE[q.tint]![3] : 0, cut: q.cut, grain: q.grain, soft: q.soft, frame: q.frame, taper: q.taper };
  if (q.glass && q.cut !== undefined) return [{ from: q.from, to: q.to, ...tone('ice', 0.50, 0.66, 0.70) }];
  if (q.fluid) return [{ from: q.from, to: q.to, ...tone('ice', 0.16, 0.42, 0.50) }];
  if (q.warp && q.frame) { // a strip of cloth, or one of the plates of a bent bar
    const [L, H] = q.to, at = (u: number, w: number) => placed(q.frame!, ...q.warp!([L * u, H * w, 0]));
    return [plate(at(0, 0), at(1, 0), at(1, 1), at(0, 1), L, H, { ...look, curve: q.bend && q.bend > 0 ? Math.min(60, q.bend) : undefined })];
  }
  if (!q.round) return [{ from: q.from, to: q.to, ...look }];
  const { round: n, from: [x0, y0, z0], to: [x1, y1, z1] } = q, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2, rz = (z1 - z0) / 2, r = Math.max(rx, rz), kx = rx / r, kz = rz / r, w = r * Math.sin(Math.PI / n), d = r * Math.cos(Math.PI / n);
  if (hollow) {
    const k = q.taper?.[0] ?? 1, at = (i: number, y: number, s: number): V3 => { const a = (i * Math.PI * 2) / n, p: V3 = [cx + Math.sin(a) * rx * s, y, cz + Math.cos(a) * rz * s]; return q.frame ? placed(q.frame, ...p) : p; };
    return Array.from({ length: n }, (_, i) => plate(at(i, y0, 1), at(i + 1, y0, 1), at(i + 1, y1, k), at(i, y1, k), 2 * w * (1 + k) / 2, y1 - y0, { ...look, grain: q.grain ?? 1, taper: undefined }));
  }
  if (q.inside) { // one looks into it from above: a dark opening
    const top = q.taper?.[0] ?? 1, k = top * 0.98; return look.glow === 7 ? [] : [{ from: [cx - rx * k * 0.86, y1 - 0.25, cz - rz * k * 0.86], to: [cx + rx * k * 0.86, y1 + 0.03, cz + rz * k * 0.86], ...look, taper: undefined, color: look.color ? [look.color[0] * 0.25, look.color[1] * 0.25, look.color[2] * 0.25] : [0.25, 0.25, 0.25] }];
  }
  return Array.from({ length: n / 2 }, (_, i) => { const a = (i * Math.PI * 2) / n, c = Math.cos(a), s = Math.sin(a), e = i * 0.004; return { from: [-w, y0 - e, -d], to: [w, y1 + e, d], ...look, grain: q.grain ?? 1, curve: 180 / n, frame: moved(([x, y, z]) => { const p: V3 = [cx + (x * c + z * s) * kx, y, cz + (z * c - x * s) * kz]; return q.frame ? placed(q.frame, ...p) : p; }) } as ItemBox; });
}
/** Parts of a block that move by themselves, and so are drawn by somebody else. */
export const loose = (parts: readonly ModelBox[]): ItemBox[] => parts.flatMap((q) => looseParts(q));
/** Boxes of a voxel as an object of its own. */
export function voxelBoxes(v: number): ItemBox[] {
  const b = B.BLOCKS[v & 255]!, s = v >> 8;
  if (b.model) { const all = (B.stationOf(v) === 'bell' ? HUNG : b.model(s, () => 0)).filter((q) => !q.glass || b.id !== B.HIVE), open = all.filter(dish); return all.flatMap((q) => looseParts(q, open.some((d) => d === q || holds(q, d)))); }
  if (B.guiseOf(v)) { // grass of the Nether hangs down over the rim of its stone
    const tex = [0, 1, 2, 3, 4, 5].map((d) => B.faceTex(v, d)), lid = B.cubeTint(v, 0) !== B.cubeTint(v), whole: ItemBox = { from: [0, 0, 0], to: [16, 16, 16], tex, color: TINT[lid ? 0 : B.cubeTint(v)] }, rim = (from: V3, to: V3): ItemBox => ({ from, to, tex: tex[2]!, color: TINT[B.cubeTint(v)] });
    return lid ? [whole, rim([-0.3, 13.2, -0.3], [16.3, 16.25, 16.3]), rim([-0.25, 11.6, 1], [5, 13.4, 16.25]), rim([7, 10.8, 9], [11, 13.4, 16.25]), rim([12.4, 12.3, 3], [16.25, 13.4, 16.25]), rim([-0.25, 11.8, -0.25], [6, 13.4, 5])] : [whole];
  }
  const cube: ItemBox = { from: [0, 0, 0], to: [16, 16, 16], tex: b.tex, color: TINT[B.cubeTint(v)] };
  if (b.id === B.TURF || b.id === B.SNOWTURF || b.id === B.LITTER) { // the cover hangs over the rim a little
    const t = b.tex[2]!, rim = (from: V3, to: V3): ItemBox => ({ from, to, tex: t });
    return [cube, rim([-0.3, 13.2, -0.3], [16.3, 16.25, 16.3]), rim([-0.25, 12, 1], [5, 13.4, 16.25]), rim([7, 11.6, 9], [11, 13.4, 16.25]), rim([12.4, 12.3, 3], [16.25, 13.4, 16.25]), rim([11, 11.4, -0.25], [16.25, 13.4, 4]), rim([-0.25, 11.8, -0.25], [6, 13.4, 5])];
  }
  return [cube];
}
/** A mirror as a whole at half its size, with a gleam on the glass. */
special.mirror = () => {
  const half = (a: V3): V3 => [a[0] / 2 + 4, a[1] / 2, a[2] / 2 + 5.5], glass = tone('plaster', 0.46, 0.60, 0.66), gleam = tone('plaster', 0.80, 0.92, 0.97), { x0, x1, y0, y1, z } = B.PANEL;
  const whole = [B.MIRROR, B.MIRROR | (8 << 8)].flatMap((v, i) => voxelBoxes(v).filter((q) => q.color !== TINT[B.SILVER]).map((q) => ({ ...q, from: half([q.from[0], q.from[1] + i * 16, q.from[2]]), to: half([q.to[0], q.to[1] + i * 16, q.to[2]]) })));
  const pane = (a: V3, b: V3, t: Pick<ItemBox, 'tex' | 'color'>, tilt = 0) => box(half(a), half(b), t, tilt ? [0, 0, tilt] : undefined);
  return [...whole, pane([x0, y0, z - 0.6], [x1, y1, z], glass), pane([6.2, 19, z], [7.6, 28, z + 0.12], gleam, -0.62), pane([8.6, 20.5, z], [9.2, 27.5, z + 0.12], gleam, -0.62)];
};
/** The same, smaller, and somewhere else. */
const mini = (l: readonly ItemBox[], k: number, at: V3): ItemBox[] => l.map((b) => ({ ...b, frame: b.frame ? b.frame.map((v, i) => v * k + (i % 4 === 3 ? at[i >> 2]! : 0)) : [k, 0, 0, at[0], 0, k, 0, at[1], 0, 0, k, at[2]] }));
/** A piece of furniture as one carries it about: with its other half, and no larger than a block. */
function carried(v: number): ItemBox[] {
  const other = otherHalf(v);
  if (!other) return voxelBoxes(v);
  const [x, y, z] = other.at, k = y ? 0.5 : 0.56, at: V3 = [8 - 8 * k * (1 + x), 0, 8 - 8 * k * (1 + z)];
  return [...mini(voxelBoxes(v), k, at), ...mini(voxelBoxes(other.v), k, [at[0] + x * 16 * k, at[1] + y * 16 * k, at[2] + z * 16 * k])];
}
/** A waystone as a whole at half its size, with the crystal that floats in the real one. */
special.waystone = () => [
  ...mini(voxelBoxes(B.WAYSTONE), 0.5, [4, 0, 4]), ...mini(voxelBoxes(B.voxel(B.WAYSTONE, 8)), 0.5, [4, 8, 4]),
  ...mini([{ from: [6.1, B.EYE.y0 + 1.1, 6.1], to: [9.9, B.EYE.y1 - 1.1, 9.9], tex: mat('crystal'), glow: 7, rot: [0, 0.785, 0] }], 0.5, [4, 0, 4]),
];
/** One web, seen from its front. */
special.cobweb = () => THREADS.map(([a0, b0, a1, b1], i) => {
  const R = 7.6, x = 8 + (a0 + a1) * R / 2, y = 8 + (b0 + b1) * R / 2, l = Math.hypot(a1 - a0, b1 - b0) * R / 2 + 0.1, t = i < 8 ? 0.3 : 0.24;
  return box([x - l, y - t, 8 - t], [x + l, y + t, 8 + t], tone('plaster', 0.78, 0.8, 0.82), [0, 0, Math.atan2(b1 - b0, a1 - a0)]);
});
special.paintbrush = () => brushModel().flatMap((q) => looseParts(q));
/** Leant over to one side, about the middle of its slot. */
const leant = (l: readonly ItemBox[], a: number): ItemBox[] => {
  const c = Math.cos(a), s = Math.sin(a);
  return l.map((b) => ({ ...b, frame: moved(([x, y, z]) => [8 + (x - 8) * c - (y - 8) * s, 8 + (x - 8) * s + (y - 8) * c, z], b.frame) }));
};
/** A round thing out of two boxes to a step, from the bottom to the top. */
const turnedUp = (steps: readonly (readonly [r: number, y0: number, y1: number])[], look: Partial<ItemBox> & Pick<ItemBox, 'tex'>): ItemBox[] => steps.flatMap(([r, y0, y1]) => [box([8 - r, y0, 8 - r], [8 + r, y1, 8 + r], look), box([8 - r, y0 + 0.06, 8 - r], [8 + r, y1 - 0.06, 8 + r], look, [0, 0.785, 0])]);
const carrot = (skin: Partial<ItemBox> & Pick<ItemBox, 'tex'>, line: Partial<ItemBox> & Pick<ItemBox, 'tex'>, top: Partial<ItemBox> & Pick<ItemBox, 'tex'>): ItemBox[] => leant([
  ...turnedUp([[0.45, -0.6, 1.6], [0.85, 1.2, 3.6], [1.3, 3.2, 6], [1.7, 5.6, 8.6], [2, 8.2, 10.6], [1.55, 10.4, 11.4]], skin),
  ...[[3, 0.92], [5.2, 1.38], [7.4, 1.78], [9.3, 2.08]].map(([y, r], i) => box([8 - r! * (i & 1 ? 0.1 : 0.9), y!, 8 + r! - 0.4], [8 + r! * (i & 1 ? 0.9 : 0.2), y! + 0.35, 8 + r! + 0.05], line)),
  ...[-0.5, -0.17, 0.2, 0.52].map((a, i) => box([7.55 - a * 5.2, 11, 7.5 + (i & 1) * 0.6], [8.35 - a * 5.2, 15.4 - Math.abs(a) * 2.4, 8.2 + (i & 1) * 0.6], top, [0, 0, a])), ...[-0.62, -0.24, 0.3, 0.66].map((a, i) => box([7 - a * 7.4, 13.4 - Math.abs(a) * 2.2, 7.3 + (i & 1) * 0.6], [8.9 - a * 7.4, 15.8 - Math.abs(a) * 3, 8.1 + (i & 1) * 0.6], { ...top, scale: 3 }, [0, 0, a])),
], -0.62);
const tuber = (skin: V3, eye: V3, cut?: V3): ItemBox[] => { const s = { ...tone('clay', ...skin), scale: 3 }, e = tone('clay', ...eye); return leant([
  box([3.4, 4.8, 5], [12.8, 10.8, 11], s), box([4.4, 3.9, 5.6], [11.6, 11.6, 10.4], s), box([2.5, 5.8, 6], [13.6, 9.9, 10], s), box([4.6, 5, 4.4], [11.8, 10.5, 11.6], s),
  ...(cut ? [box([4.4, 6.9, 11.2], [11.8, 8.9, 12], { ...tone('plaster', ...cut), scale: 3 }), box([5, 6.4, 11.1], [6.4, 9.5, 11.95], tone('plaster', ...cut)), box([9.4, 6.4, 11.1], [10.9, 9.5, 11.95], tone('plaster', ...cut))] : [[5.4, 8.8], [9.2, 9.2], [7.4, 6.2], [10.6, 6.4], [4.9, 6.4]].map(([x, y]) => box([x!, y!, 11.3], [x! + 0.9, y! + 0.45, 11.72], e, [0, 0, 0.3]))),
], 0.42); };
/** A quarter of a disc of melon: skin below, the pips in rows. */
const slice = (skin: Partial<ItemBox> & Pick<ItemBox, 'tex'>, rim: Partial<ItemBox> & Pick<ItemBox, 'tex'>, flesh: Partial<ItemBox> & Pick<ItemBox, 'tex'>, pip: Partial<ItemBox> & Pick<ItemBox, 'tex'>): ItemBox[] => {
  const out: ItemBox[] = [], R = 7.7, at = (y: number, r: number) => Math.sqrt(Math.max(0, r * r - (12 - y) ** 2));
  for (let i = 0; i < 9; i++) {
    const y0 = 4.3 + i * 0.86, y1 = y0 + 0.88, m = (y0 + y1) / 2, a = at(m, R), b = at(m, R - 0.8), c = at(m, R - 1.5);
    if (c) out.push(box([8 - c, y0, 6.4], [8 + c, y1, 9.6], flesh));
    for (const s of [-1, 1]) { const from = (u: number, v: number): [number, number] => (s < 0 ? [8 - v, 8 - u] : [8 + u, 8 + v]), [r0, r1] = from(c, b), [k0, k1] = from(b, a); if (b > c) out.push(box([r0, y0, 6.35], [r1, y1, 9.65], rim)); out.push(box([k0, y0, 6.2], [k1, y1, 9.8], skin)); }
  }
  return [...out, ...[[5, 10.2], [8, 10.6], [11, 10.2], [6.4, 8.2], [9.6, 8.2], [8, 6.6]].map(([x, y]) => box([x! - 0.35, y! - 0.6, 6.25], [x! + 0.35, y! + 0.6, 9.75], pip))].map((b) => b);
};
const pips = (r: number, g: number, b: number, wide: number, long: number): ItemBox[] => [[4.6, 4.4, 7], [8.8, 3.6, 7.6], [11.4, 6.6, 7], [6.6, 7.6, 8], [9.8, 9.8, 7.4], [4.4, 10.4, 7.2]].map(([x, y, z], i) => box([x! - wide / 2, y! - long / 2 + 1, z!], [x! + wide / 2, y! + long / 2 + 1, z! + 1], tone('plaster', r, g, b), [0, 0, 0.5 + i * 1.9]));
Object.assign(special, {
  carrot: () => carrot({ ...tone('plaster', 0.82, 0.24, 0.022), scale: 3 }, tone('plaster', 0.6, 0.14, 0.012), leafy(0.07, 0.22, 0.02)),
  golden_carrot: () => carrot(gold, { ...gold, color: [2.1, 1.2, 0.3] as V3 }, leafy(0.2, 0.3, 0.03)),
  potato: () => tuber([0.52, 0.33, 0.13], [0.26, 0.15, 0.06]), baked_potato: () => tuber([0.42, 0.2, 0.06], [0.2, 0.09, 0.03], [0.9, 0.72, 0.32]), poisonous_potato: () => tuber([0.4, 0.42, 0.12], [0.14, 0.2, 0.03]),
  beetroot: () => { const r = { ...tone('plaster', 0.36, 0.022, 0.06), scale: 3 }, stalk = tone('plaster', 0.42, 0.03, 0.09); return leant([...turnedUp([[0.4, 0, 2], [1.2, 1.7, 3.3], [2.9, 3, 5], [3.9, 4.6, 8.4], [3, 8.2, 9.6]], r), ...[-0.42, 0.02, 0.46].map((a) => box([7.6 - a * 4.4, 9.2, 7.6], [8.4 - a * 4.4, 13, 8.4], stalk, [0, 0, a])), ...[-0.5, 0.02, 0.54].map((a, i) => box([6.6 - a * 8.4, 11.8 - Math.abs(a), 7.4 + (i & 1) * 0.3], [9.4 - a * 8.4, 16 - Math.abs(a) * 2, 8.4 + (i & 1) * 0.3], { ...leafy(0.075, 0.2, 0.03), scale: 3 }, [0, 0, a]))], -0.3); },
  beetroot_seeds: () => pips(0.34, 0.2, 0.09, 1.7, 1.9), pumpkin_seeds: () => pips(0.8, 0.7, 0.44, 1.8, 3.2), melon_seeds: () => pips(0.05, 0.03, 0.02, 1.5, 2.7),
  beetroot_soup: () => [...special.bowl!(), box([4.4, 5.4, 4.4], [11.6, 8, 11.6], tone('plaster', 0.42, 0.02, 0.05)), box([5.4, 7.8, 6], [7.4, 8.8, 8], tone('plaster', 0.3, 0.015, 0.05)), box([8.6, 7.8, 8.2], [10.4, 8.7, 10], tone('plaster', 0.3, 0.015, 0.05)), box([8, 7.8, 5.2], [10, 8.5, 6.8], tone('plaster', 0.86, 0.8, 0.74))],
  hare_stew: () => [...special.bowl!(), box([4.4, 5.4, 4.4], [11.6, 8, 11.6], tone('clay', 0.36, 0.15, 0.045)), box([5, 7.8, 5.2], [7.6, 9.6, 7.8], tone('leather', 0.36, 0.15, 0.05), [0, 0.4, 0]), box([8.6, 7.8, 8.2], [10.6, 9.1, 10.2], tone('plaster', 0.8, 0.62, 0.28)), box([8.4, 7.8, 5], [10.6, 9, 6.6], tone('plaster', 0.82, 0.24, 0.022), [0, 0.3, 0]), box([5.4, 7.8, 9], [6.8, 8.8, 10.6], tone('plaster', 0.82, 0.24, 0.022)), box([7.4, 7.8, 7.4], [8.4, 8.6, 8.4], leafy())],
  melon_slice: () => slice(tone('leather', 0.05, 0.16, 0.025), tone('plaster', 0.6, 0.74, 0.34), { ...tone('plaster', 0.78, 0.07, 0.05), scale: 3 }, tone('plaster', 0.03, 0.015, 0.012)),
  glistering_melon: () => slice(gold, { ...gold, color: [3.9, 3.1, 1.5] as V3 }, { ...tone('plaster', 0.86, 0.2, 0.05), scale: 3, glow: 1 }, { ...gold, glow: 2 }),
  pumpkin_pie: () => { const crust = tone('clay', 0.6, 0.33, 0.12), rim = tone('clay', 0.68, 0.42, 0.17); return [box([2.8, 4, 2.8], [13.2, 6.6, 13.2], crust), box([4, 6.4, 4], [12, 7.7, 12], { ...tone('plaster', 0.68, 0.24, 0.035), scale: 3 }), ...[2.3, 4.5, 6.7, 8.9, 11.1].flatMap((q, i) => [box([q, 6.2, 2.2], [q + 2.3, 8 + (i & 1) * 0.35, 4], rim), box([q, 6.2, 12], [q + 2.3, 8 + (i & 1) * 0.35, 13.8], rim), box([2.2, 6.2, q], [4, 8 + (i & 1) * 0.35, q + 2.3], rim), box([12, 6.2, q], [13.8, 8 + (i & 1) * 0.35, q + 2.3], rim)]), box([6.4, 7.6, 6.4], [9.6, 8.7, 9.6], tone('plaster', 0.9, 0.86, 0.78), [0, 0.4, 0]), box([7.1, 8.6, 7.1], [8.9, 9.7, 8.9], tone('plaster', 0.92, 0.88, 0.8), [0, 0.9, 0])]; },
  cookie: () => { const c = { ...tone('clay', 0.62, 0.36, 0.14), scale: 3 }, chip = tone('plaster', 0.12, 0.045, 0.018); return [...[0, 1, 2, 3].map((i) => box([2.8, 5.85, 7 + i * 0.03], [13.2, 10.15, 9 - i * 0.03], c, [0, 0, 0.2 + i * 0.7854])), ...[[5.4, 9.8], [9.4, 10.6], [10.6, 7], [7.6, 7.4], [5, 5.8], [8.6, 4.2]].map(([x, y], i) => box([x! - 0.8, y! - 0.7, 6.6], [x! + 0.8, y! + 0.7, 9.4], chip, [0, 0, i * 0.7]))]; },
  nether_wart: () => { const w = { ...tone('leather', 0.42, 0.014, 0.018), scale: 3 }, dark = tone('leather', 0.2, 0.01, 0.014); return [box([7.2, 1.4, 7.2], [8.8, 8, 8.8], dark), box([5.4, 2, 7.4], [6.6, 6.6, 8.6], dark, [0, 0, 0.35]), box([9.6, 2, 7.2], [10.8, 5.8, 8.4], dark, [0, 0, -0.4]), ...[[8, 10, 2.9], [4.4, 7.2, 2.2], [11.8, 6.8, 2.1], [6.4, 12.2, 1.5], [10.2, 11.4, 1.5]].flatMap(([x, y, r]) => [box([x! - r!, y! - r! * 0.8, 8 - r!], [x! + r!, y! + r! * 0.8, 8 + r!], w), box([x! - r! * 0.75, y! - r!, 8 - r! * 0.75], [x! + r! * 0.75, y! + r!, 8 + r! * 0.75], w, [0, 0.5, 0])])]; },
  cocoa_beans: () => { const c = { ...tone('leather', 0.24, 0.085, 0.03), scale: 3 }, seam = tone('leather', 0.42, 0.2, 0.09), bean = (x: number, y: number, a: number): ItemBox[] => mini(leant([box([5.4, 4, 6], [10.6, 12, 10], c), box([6, 2.8, 6.4], [10, 13.2, 9.6], c), box([4.8, 5.4, 6.6], [11.2, 10.6, 9.4], c), box([7.6, 4, 9.8], [8.4, 12, 10.3], seam)], a), 0.62, [8 + x - 8 * 0.62, 8 + y - 8 * 0.62, 8 - 8 * 0.62]); return [...bean(-3.6, 1.6, 0.5), ...bean(3.4, 2.6, -0.45), ...bean(0.4, -3.4, 1.3)]; },
});
function build(key: string): ItemModel {
  const make = special[key], d = ITEMS.get(key);
  if (key.startsWith('flower_')) { const i = Number(key.slice(7)); return { boxes: i >= 5 ? spike(FLOWER[i]!) : blossom(FLOWER[i]!, i === 2 ? [0.85, 0.55, 0.05] : i === 0 ? [0.03, 0.02, 0.03] : [0.7, 0.55, 0.2]), pose: 'plant' }; }
  if (key.endsWith('_sapling')) { const k = key.slice(0, -8), leaf: Record<string, string> = { oak: 'leaves_oak', birch: 'leaves_birch', pine: 'leaves_pine', blossom: 'leaves_blossom', maple: 'leaves_maple' }; return { boxes: sapling(leaf[k]!, k === 'birch' ? 'birch_bark' : k === 'pine' ? 'pine_bark' : 'oak_bark'), pose: 'plant' }; }
  if (key.endsWith('_boat') || key === 'cart' || key.endsWith('_cart')) return { boxes: packed(key), pose: 'block' };
  if (make) return { boxes: make(), pose: key === 'glass' || key === 'waystone' ? 'block' : key === 'rod' || key === 'stick' || key === 'bow' || key === 'shears' || key === 'arrow' || key === 'spectral_arrow' || key === 'bone' || key === 'harpoon' || key === 'ember_rod' || key === 'paintbrush' || key === 'rocket' ? 'tool' : key.startsWith('coral_') || ['tallgrass', 'drygrass', 'fern', 'reed', 'seagrass', 'kelp', 'mushroom', 'wheat'].includes(key) ? 'plant' : 'flat', turn: key === 'harpoon' ? Math.PI / 2 : 0 };
  if (d?.tool) { const [m, k] = key.split('_') as [string, string]; return { boxes: toolBoxes(k, HEADS[m]!), pose: 'tool', turn: k === 'hoe' ? Math.PI : k === 'shovel' ? Math.PI / 2 : 0 }; }
  if (d?.armor) { const [m] = key.split('_') as [string]; return { boxes: armorBoxes(d.armor.slot, m === 'hide' ? { ...tone('leather', 0.33, 0.16, 0.065), scale: 2 } : HEADS[m]!), pose: 'flat' }; }
  if (d?.cover) { const c = COVERS[d.cover]!; return { boxes: sampleOf(c).flatMap((q) => looseParts(q)), pose: c.kind === 'wallpaper' || c.kind === 'panelling' || c.kind === 'paint' ? 'flat' : 'block' }; }
  const p = PIECE[(d?.voxel ?? 0) & 255];
  if (d?.voxel !== undefined && p) return { boxes: carried(d.voxel), pose: p.kinds || p.key === 'display_frame' || p.key === 'wall_clock' ? 'flat' : 'block' }; // what hangs on a wall is seen from the front
  if (d?.voxel !== undefined && (d.voxel & 255) === B.MODERN_TALL) return { boxes: [...mini(voxelBoxes(d.voxel), 0.5, [4, 0, 4]), ...mini(voxelBoxes(d.voxel | 0x800), 0.5, [4, 8, 4])], pose: 'block' };
  if (d?.voxel !== undefined) return { boxes: voxelBoxes(d.voxel), pose: key === 'lantern' || key === 'soul_lantern' ? 'lamp' : key === 'torch' || key === 'thrum_torch' || key === 'glowcrystal' ? 'plant' : 'block' };
  return { boxes: [box([4, 4, 4], [12, 12, 12], { tex: mat('wool') })], pose: 'flat' };
}
