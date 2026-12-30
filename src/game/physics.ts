import * as B from '../world/blocks.ts';
import { PIECE, shape } from '../world/furniture.ts';
import { modernBounds, modernTallBounds } from '../world/modern.ts';

/** x0 y0 z0 x1 y1 z1 in blocks, relative to the voxel. */
export type Box = readonly [number, number, number, number, number, number];
export type Get = (x: number, y: number, z: number) => number;

// ------------------------------------------------------------------ shapes

const FULL: Box[] = [[0, 0, 0, 1, 1, 1]], NONE: Box[] = [];
const px = (a: number, b: number, c: number, d: number, e: number, f: number): Box => [a / 16, b / 16, c / 16, d / 16, e / 16, f / 16];
/** Same quarter turns as the block models: facing 0 = +z, 1 = +x, 2 = -z, 3 = -x. */
const turn = (b: Box, facing: number): Box => {
  let [x0, y0, z0, x1, y1, z1] = b;
  for (let i = 0; i < facing; i++) [x0, z0, x1, z1] = [z0, 1 - x1, z1, 1 - x0];
  return [x0, y0, z0, x1, y1, z1];
};

/** Turns a box authored towards +z to any side, as the block models do. */
const aimed = (b: Box, d: number): Box => { const [x0, y0, z0, x1, y1, z1] = b; return d === 2 ? [x0, z0, 1 - y1, x1, z1, 1 - y0] : d === 3 ? [x0, 1 - z1, y0, x1, 1 - z0, y1] : turn(b, [1, 3, 0, 0, 0, 2][d] ?? 0); };
const stuck = (s: number, b: Box): Box => { const a = aimed(b, s & 7); return s & 16 && (s & 6) === 2 ? turn(a, 1) : a; };
/** Panes and gratings reach over to what is next to them. */
function pane(get: Get, x: number, y: number, z: number, half: number): Box[] {
  const [a, b, c, d] = B.paneArms((dx, dy, dz) => get(x + dx, y + dy, z + dz)), all = !a && !b && !c && !d, m = 0.5 - half, n = 0.5 + half, out: Box[] = [[m, 0, m, n, 1, n]];
  if (a || all) out.push([n, 0, m, 1, 1, n]);
  if (b || all) out.push([0, 0, m, m, 1, n]);
  if (c || all) out.push([m, 0, n, n, 1, 1]);
  if (d || all) out.push([m, 0, 0, n, 1, m]);
  return out;
}
/** Hinged on one side: flat on the floor or under the ceiling, or folded up. */
const hatch = (s: number): Box => turn(s & 4 ? px(0, 0, 0, 16, 16, 3) : s & 8 ? px(0, 13, 0, 16, 16, 16) : px(0, 0, 0, 16, 3, 16), s & 3);

const solidCache = new Map<number, Box[]>(), pickCache = new Map<number, Box[]>();

function fence(get: Get, x: number, y: number, z: number, top: number): Box[] {
  const out: Box[] = [[0.375, 0, 0.375, 0.625, top, 0.625]], [a, b, c, d] = B.fenceArms((dx, dy, dz) => get(x + dx, y + dy, z + dz));
  if (a) out.push([0.625, 0.3, 0.4, 1, top, 0.6]);
  if (b) out.push([0, 0.3, 0.4, 0.375, top, 0.6]);
  if (c) out.push([0.4, 0.3, 0.625, 0.6, top, 1]);
  if (d) out.push([0.4, 0.3, 0, 0.6, top, 0.375]);
  return out;
}
function wall(get: Get, x: number, y: number, z: number, top: number): Box[] {
  const link = (dx: number, dy: number, dz: number) => get(x + dx, y + dy, z + dz), arms = B.wallArms(link), [a, b, c, d] = arms, low = top > 1 ? top : 0.89;
  if (B.postless(arms, link(0, 1, 0))) return [a ? [0, 0, 0.3, 1, low, 0.7] : [0.3, 0, 0, 0.7, low, 1]];
  const out: Box[] = [[0.25, 0, 0.25, 0.75, top, 0.75]];
  if (a) out.push([0.75, 0, 0.3, 1, low, 0.7]);
  if (b) out.push([0, 0, 0.3, 0.25, low, 0.7]);
  if (c) out.push([0.3, 0, 0.75, 0.7, low, 1]);
  if (d) out.push([0.3, 0, 0, 0.7, low, 0.25]);
  return out;
}

function solidShape(v: number): Box[] {
  const id = v & 255, s = v >> 8;
  if (id === B.TILLED || id === B.PATH) return [px(0, 0, 0, 16, 15, 16)];
  if (id === B.WORKBENCH && B.stationOf(v) === 'stonecutter') return [px(0, 0, 0, 16, 9, 16)];
  if (id === B.WORKBENCH && B.keyOf(v) === 'ender_chest') return [px(1, 0, 1, 15, 14, 15)];
  if (id === B.BARS && s & 8) return FULL;
  if (id === B.BARS && s) return [s === 2 ? px(0, 6.5, 6.5, 16, 9.5, 9.5) : s === 3 ? px(6.5, 6.5, 0, 9.5, 9.5, 16) : px(6.5, 0, 6.5, 9.5, 16, 9.5)];
  if (id === B.CRATE) return [s >> 2 ? px(0, 0, 0, 16, 16, 16) : px(1, 0, 1, 15, 14, 15)];
  if (id === B.LANTERN) return [s & 1 ? px(4, 3, 4, 12, 14, 12) : px(4, 0, 4, 12, 11, 12)];
  if (B.DOORS.has(id)) return [turn(px(0, 0, 0, 16, 16, 3), ((s & 3) + (s & 4 ? 1 : 0)) & 3)];
  if (id === B.MIRROR) return [turn(px(1, 0, 0.5, 15, 16, 3.6), s & 3)];
  if (id === B.WAYSTONE) return s & 8 ? [px(1.8, 0, 1.8, 14.2, 16, 14.2)] : [px(0.5, 0, 0.5, 15.5, 2.6, 15.5), px(1.8, 2.6, 1.8, 14.2, 16, 14.2)]; // both halves are equally wide: on the narrowest ledge a golem would step up to the top
  if (id === B.REPEATER || id === B.COMPARATOR) return [px(0, 0, 0, 16, 2, 16)];
  if ((id === B.PISTON || id === B.STICKY_PISTON) && s & 8) return [aimed(px(0, 0, 0, 16, 16, 12), s & 7)];
  if (id === B.PISTON_HEAD) return [aimed(px(0, 0, 12, 16, 16, 16), s & 7), aimed(px(6, 6, 0, 10, 10, 12), s & 7)];
  if (id === B.HOPPER) return [px(0, 10, 0, 16, 16, 16), px(4, 4, 4, 12, 10, 12)];
  if (id === B.DAYLIGHT) return [px(0, 0, 0, 16, 6, 16)];
  if (B.HATCHES.has(id)) return [hatch(s)];
  if (B.GATES.has(id)) return s & 4 ? [] : [turn([0, 0, 0.375, 1, 1.5, 0.625], s & 3)];
  if (id === B.CAMPFIRE) return [px(0, 0, 0, 16, 7, 16)];
  if (id === B.BED) return [px(0, 0, 0, 16, 9, 16)];
  if (id === B.COMPOSTER) return [px(0, 0, 0, 16, 2 + Math.min(7, s & 15) * 1.75, 16), px(0, 0, 0, 16, 16, 2), px(0, 0, 14, 16, 16, 16), px(0, 0, 2, 2, 16, 14), px(14, 0, 2, 16, 16, 14)];
  if (id === B.POT) return [px(5, 0, 5, 11, 6, 11)];
  if (id === B.CAKE) return [px(1 + s * 2, 0, 1, 15, 7.2, 15)];
  if (id === B.RUNE_TABLE) return [px(0, 0, 0, 16, 12, 16)];
  if (id === B.ANVIL) return [turn(px(2, 0, 1.6, 14, 4, 14.4), s & 3), turn(px(5.4, 4, 4.4, 10.6, 9, 11.6), s & 3), turn(px(3.4, 9, 1, 12.6, 15, 16), s & 3)];
  if (id === B.WHETSTONE) return [turn(px(1.6, 0, 3, 14.4, 15.8, 13), s & 3)];
  if (id === B.STILL) return [px(1, 0, 1, 15, 2, 15), px(4.6, 2, 4.6, 11.4, 15, 11.4)];
  if (id === B.CACTUS) return [px(2, 0, 2, 14, 16, 14)];
  if (id === B.GOURD) return [px(0, 0, 0, 16, s === 1 ? 16 : 15, 16)];
  if (id === B.END_FRAME) return s & 4 ? [px(0, 0, 0, 16, 13, 16), px(4, 13, 4, 12, 16, 12)] : [px(0, 0, 0, 16, 13, 16)];
  if (id === B.DRAGON_EGG) return [px(1, 0, 1, 15, 16, 15)];
  if (id === B.CHORUS_PLANT) return [s & 1 ? px(1, 1, 1, 15, 15, 15) : px(3, 0, 3, 13, 16, 13)];
  if (id === B.END_CRYSTAL) return [px(2, 0, 2, 14, 15, 14)];
  if (id === B.MODERN) return modernBounds(s >> 2).map((b) => turn(px(...b), s & 3));
  if (id === B.MODERN_TALL) return modernTallBounds(s >> 4).map((b) => turn(px(...b), s & 3));
  if (B.SLABS.includes(id)) return [s & 1 ? px(0, 8, 0, 16, 16, 16) : px(0, 0, 0, 16, 8, 16)];
  if (B.STAIRS.includes(id)) return s & 4 ? [px(0, 8, 0, 16, 16, 16), turn(px(0, 0, 0, 16, 8, 8), s & 3)] : [px(0, 0, 0, 16, 8, 16), turn(px(0, 8, 0, 16, 16, 8), s & 3)];
  return FULL;
}

const measured = new WeakMap<readonly (readonly number[])[], Box[]>(), lower = new WeakMap<readonly Box[], Map<number, Box[]>>();
/** A piece of furniture there, next to whatever it stands next to. */
function furniture(get: Get, x: number, y: number, z: number, v: number, pick: boolean): Box[] {
  const rooms = shape(v & 255, v >> 8, (dx, dy, dz) => get(x + dx, y + dy, z + dz), pick);
  let b = measured.get(rooms);
  if (!b) measured.set(rooms, (b = rooms.map((r) => px(...r))));
  return b;
}
/** Shapes of something small, wherever it stands. */
function settled(get: Get, x: number, y: number, z: number, v: number, all: Box[]): Box[] {
  const to = all.length ? rests(get, x, y, z, v) : null;
  if (!to) return all;
  const [dx, dy, dz] = to, key = (Math.round(dx * 256) + 256) * 262144 + (Math.round(dy * 256) + 256) * 512 + Math.round(dz * 256) + 256;
  let by = lower.get(all);
  if (!by) lower.set(all, (by = new Map()));
  let b = by.get(key);
  if (!b) by.set(key, (b = all.map(([x0, y0, z0, x1, y1, z1]): Box => [x0 + dx, y0 + dy, z0 + dz, x1 + dx, y1 + dy, z1 + dz])));
  return b;
}
/** How far something that reaches from a to b has to move to lie between lo and hi. What is too large for that comes to lie in the middle, but not in the wall. */
const reach = (a: number, b: number, lo: number, hi: number) => { const d = b - a <= hi - lo ? Math.max(lo - a, Math.min(0, hi - b)) : (lo + hi - a - b) / 2; return Math.max(-a, Math.min(1 - b, d)); };
/**
 * Small things have a cell of their own, but stand on whatever is below them: as low as a table is, and as close to the wall as a shelf is deep.
 * How far that moves them, in blocks, or null.
 */
export function rests(get: Get, x: number, y: number, z: number, v: number): readonly [number, number, number] | null {
  if (!B.petty(v) || y < 1) return null;
  const under = get(x, y - 1, z), id = under & 255;
  if (!B.SOLID[id] || B.OPAQUE[id]) return null;
  let on: Box | null = null;
  for (const b of solidBoxes(get, x, y - 1, z, under)) {
    if (b[4] > 1.001 || Math.min(b[3] - b[0], b[5] - b[2]) < 0.3) continue; // too narrow to stand on
    if (!on || b[4] > on[4] + 1e-4 || (b[4] > on[4] - 1e-4 && (b[3] - b[0]) * (b[5] - b[2]) > (on[3] - on[0]) * (on[5] - on[2]))) on = b;
  }
  if (!on) return null;
  const own = PIECE[v & 255] ? furniture(get, x, y, z, v, true) : pickShape(v);
  let [x0, z0, x1, z1] = [1, 1, 0, 0];
  for (const b of own) { x0 = Math.min(x0, b[0]); z0 = Math.min(z0, b[2]); x1 = Math.max(x1, b[3]); z1 = Math.max(z1, b[5]); }
  const dx = reach(x0, x1, on[0], on[3]), dy = Math.min(0, on[4] - 1), dz = reach(z0, z1, on[2], on[5]);
  return dx || dy || dz ? [dx, dy, dz] : null;
}

/** What bodies bump into. */
export function solidBoxes(get: Get, x: number, y: number, z: number, v: number): Box[] {
  const id = v & 255;
  if (!B.SOLID[id]) return NONE;
  if (B.KIND[id] !== 2) return FULL;
  if (PIECE[id]) return settled(get, x, y, z, v, furniture(get, x, y, z, v, false));
  if (B.FENCES.has(id)) return fence(get, x, y, z, 1.5);
  if (B.WALLS.has(id)) return wall(get, x, y, z, 1.5);
  if (id === B.PANE || v === B.BARS) return pane(get, x, y, z, 0.05);
  let s = solidCache.get(v);
  if (!s) solidCache.set(v, (s = solidShape(v)));
  return settled(get, x, y, z, v, s);
}

function pickShape(v: number): Box[] {
  const id = v & 255, s = v >> 8;
  if (B.GATES.has(id)) return [turn(px(0, 4, 6, 16, 16, 10), s & 3)];
  switch (id) {
    case B.TALLGRASS: case B.FERN: case B.DRYGRASS: return [px(2, 0, 2, 14, 13, 14)];
    case B.FLOWER: return [px(4, 0, 4, 12, 11, 12)];
    case B.MUSHROOM: return [px(4, 0, 4, 12, 7, 12)];
    case B.SAPLING: return [px(2, 0, 2, 14, 13, 14)];
    case B.WHEAT: {
      const what = B.cropOf(v), [age, of] = B.growth(v), k = age / of;
      // [how high it is when sown, and when it is ripe]
      const [low, high] = ({ wheat: [3, 14.9], carrots: [2.5, 9.5], potatoes: [2.5, 10.5], beetroots: [2.5, 9], nether_wart: [5, 14], pumpkin_stem: [2, 13], melon_stem: [2, 13], cocoa: [0, 0] } as const)[what!];
      if (what === 'cocoa') { const w = 2 + age, y0 = 7 - age * 2; return [turn(px(8 - w, y0, 0, 8 + w, 12, 1 + w * 2), s >> 6)]; }
      return [high === 13 ? px(5, 0, 5, 11, low + (high - low) * k, 11) : px(0, 0, 0, 16, low + (high - low) * k, 16)];
    }
    case B.BERRYBUSH: return [px(1, 0, 1, 15, 6 + (s & 3) * 3, 15)];
    case B.REED: return [px(2, 0, 2, 14, 16, 14)];
    case B.SEAGRASS: return [px(2, 0, 2, 14, 13, 14)];
    case B.KELP: return [px(2, 0, 2, 14, 16, 14)];
    case B.CORAL: return [px(2, 0, 2, 14, 12, 14)];
    case B.TORCH: return [s === 0 ? px(6, 0, 6, 10, 11.4, 10) : turn(px(6, 3, 0, 10, 14.4, 4.5), s - 1)];
    case B.LADDER: return [turn(px(0, 0, 0, 16, 16, 3), s & 3)];
    case B.THRUM_TORCH: return [(s & 7) === 0 ? px(6, 0, 6, 10, 11.6, 10) : turn(px(6, 3, 0, 10, 14.6, 4.5), (s & 7) - 1)];
    case B.DUST: return [px(0, 0, 0, 16, 1, 16)];
    case B.LEVER: return [stuck(s, px(5, 3, 0, 11, 13, 7))];
    case B.STONE_BUTTON: case B.WOOD_BUTTON: return [stuck(s, px(5, 6, 0, 11, 10, 2))];
    case B.STONE_PLATE: case B.WOOD_PLATE: case B.COPPER_PLATE: case B.IRON_PLATE: return [px(1, 0, 1, 15, 1.2, 15)];
    case B.RAIL: case B.DRIVE_RAIL: case B.SENSOR_RAIL: case B.TRIGGER_RAIL: return [px(0, 0, 0, 16, (s & 15) > 1 && (s & 15) < 6 ? 8 : 2.4, 16)];
    case B.SIGN: return [s & 16 ? turn(px(0, 3.7, 0, 16, 13, 2), s & 3) : px(3, 0, 3, 13, 16, 13)];
    case B.CARPET: return [px(0, 0, 0, 16, 1, 16)];
    case B.POT: return [px(4.6, 0, 4.6, 11.4, s ? 14 : 6, 11.4)];
    case B.STILL: return [px(1, 0, 1, 15, 15.4, 15)];
    case B.GLOWCRYSTAL: return [s > 7 ? turn(px(2, s & 4 ? 3 : 0, 0, 14, s & 4 ? 14 : 11, 16), s & 3) : s ? aimed(px(5, 5, 0, 11, 11, 16), s - 1) : px(3, 0, 3, 13, 13, 13)];
    case B.SNOW_LAYER: return [px(0, 0, 0, 16, 2, 16)];
    case B.WAYSTONE: return [px(1, 0, 1, 15, 16, 15)];
    default: return solidCache.get(v) ?? solidShape(v);
  }
}

/** What the crosshair can point at. */
export function pickBoxes(get: Get, x: number, y: number, z: number, v: number): Box[] {
  const id = v & 255, k = B.KIND[id];
  if (k === 0 || k === 4) return NONE;
  if (k === 1 || k === 5) return FULL;
  if (B.PASSAGES.has(id)) return NONE; // one reaches through it
  if (B.FENCES.has(id)) return fence(get, x, y, z, 1);
  if (B.WALLS.has(id)) return wall(get, x, y, z, 1);
  if (id === B.PANE || v === B.BARS) return pane(get, x, y, z, 0.05);
  if (PIECE[id]) return settled(get, x, y, z, v, furniture(get, x, y, z, v, true));
  let s = pickCache.get(v);
  if (!s) pickCache.set(v, (s = pickShape(v)));
  return settled(get, x, y, z, v, s);
}

// ------------------------------------------------------------------ rays

/** Face numbers follow the mesher: +x -x +y -y +z -z. */
export const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
export interface Hit { x: number; y: number; z: number; v: number; face: number; t: number; /** Where on the block it was hit, 0..1. */ fx: number; fy: number; fz: number }

/** Distance to a box, or Infinity; the face it enters through is left in `entered`. */
let entered = 0;
export function rayBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number {
  let near = -Infinity, far = Infinity, f = 0;
  const axis = (o: number, d: number, a: number, b: number, k: number) => {
    if (Math.abs(d) < 1e-9) { if (o < a || o > b) far = -Infinity; return; }
    const t0 = ((d > 0 ? a : b) - o) / d, t1 = ((d > 0 ? b : a) - o) / d;
    if (t0 > near) { near = t0; f = k + (d > 0 ? 1 : 0); }
    if (t1 < far) far = t1;
  };
  axis(ox, dx, x0, x1, 0); axis(oy, dy, y0, y1, 2); axis(oz, dz, z0, z1, 4);
  if (near > far || far < 0) return Infinity;
  entered = f;
  return Math.max(near, 0);
}

/** First block along a unit direction. With `fluid`, still water and magma count as well. */
export function raycast(get: Get, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number, fluid = false): Hit | null {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
  const ix = sx ? Math.abs(1 / dx) : Infinity, iy = sy ? Math.abs(1 / dy) : Infinity, iz = sz ? Math.abs(1 / dz) : Infinity;
  let tx = sx ? (sx > 0 ? x + 1 - ox : ox - x) * ix : Infinity, ty = sy ? (sy > 0 ? y + 1 - oy : oy - y) * iy : Infinity, tz = sz ? (sz > 0 ? z + 1 - oz : oz - z) * iz : Infinity;
  for (let t = 0; t <= reach;) {
    const v = get(x, y, z);
    if (v) {
      let best = Infinity, face = 0;
      const boxes = fluid && B.KIND[v & 255] === 4 && v >> 8 === 0 ? FULL : pickBoxes(get, x, y, z, v);
      for (const b of boxes) { const d = rayBox(ox, oy, oz, dx, dy, dz, x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]); if (d < best) { best = d; face = entered; } }
      // what stands on a table reaches down into the cell of the table
      const w = B.SOLID[v & 255] && !B.OPAQUE[v & 255] ? get(x, y + 1, z) : 0;
      if (w && B.petty(w)) for (const b of pickBoxes(get, x, y + 1, z, w)) { if (b[1] > -1e-4) continue; const d = rayBox(ox, oy, oz, dx, dy, dz, x + b[0], y + 1 + b[1], z + b[2], x + b[3], y + 1 + Math.min(0, b[4]), z + b[5]); if (d < best && d <= reach) return { x, y: y + 1, z, v: w, face: entered, t: d, fx: ox + dx * d - x, fy: oy + dy * d - y - 1, fz: oz + dz * d - z }; }
      if (best <= reach) return { x, y, z, v, face, t: best, fx: ox + dx * best - x, fy: oy + dy * best - y, fz: oz + dz * best - z };
    }
    if (tx <= ty && tx <= tz) { x += sx; t = tx; tx += ix; } else if (ty <= tz) { y += sy; t = ty; ty += iy; } else { z += sz; t = tz; tz += iz; }
  }
  return null;
}
/** The world without grass, flowers, torches, open gates and whatever else gives way. */
export const solids = (get: Get): Get => (x, y, z) => { const v = get(x, y, z); return B.SOLID[v & 255] && !(B.GATES.has(v & 255) && B.ajar(v)) ? v : 0; };
/** Nothing solid between two points. */
export function clear(get: Get, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz);
  return l < 1e-4 || !raycast(solids(get), ax, ay, az, dx / l, dy / l, dz / l, l);
}

/** How much stands in the way of a sound between two points: 1 for every block, and half of that for a door, glass and whatever else does not fill its place. */
export function between(get: Get, ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const all = solids(get), n = Math.ceil(Math.hypot(bx - ax, by - ay, bz - az) * 3);
  let sum = 0, x = Math.floor(ax), y = Math.floor(ay), z = Math.floor(az);
  for (let i = 1; i < n; i++) {
    const k = i / n, cx = Math.floor(ax + (bx - ax) * k), cy = Math.floor(ay + (by - ay) * k), cz = Math.floor(az + (bz - az) * k);
    if (cx === x && cy === y && cz === z) continue;
    x = cx; y = cy; z = cz;
    const v = all(x, y, z);
    if (v) sum += B.OPAQUE[v & 255] ? 1 : 0.5;
  }
  return sum;
}

// ------------------------------------------------------------------ fluids

const TOP = 14.2 / 16;
/** Height of the surface inside a fluid cell, as drawn. */
export function fluidLevel(get: Get, x: number, y: number, z: number, v: number): number {
  const id = v & 255, wet = B.WET[id] === 1, up = get(x, y + 1, z) & 255;
  if (wet ? B.WET[up] === 1 : up === id) return 1;
  const s = B.UNDERWATER[id] ? 0 : v >> 8;
  return s & 8 ? 1 : s === 0 ? TOP : Math.max(0.12, TOP * (1 - (s & 7) / 8));
}
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** Is a waterlogged cell actually in water (under water, beside water, or enclosed in a basin)? */
export function submergedCell(get: Get, x: number, y: number, z: number): boolean {
  let yy = y + 1;
  while ((get(x, yy, z) & 255) === B.KELP) yy++;
  if ((get(x, yy, z) & 255) === B.WATER) return true;
  let boxed = true;
  for (const [dx, dz] of SIDES) {
    const id = get(x + dx, y, z + dz) & 255;
    if (id === B.WATER) return true;
    if (!B.SOLID[id] && !B.UNDERWATER[id]) boxed = false;
  }
  return boxed;
}
/** Direction a current pushes in. */
export function current(get: Get, x: number, y: number, z: number, v: number): [number, number] {
  const id = v & 255, wet = B.WET[id] === 1, h = fluidLevel(get, x, y, z, v);
  const same = (u: number) => (wet ? B.WET[u & 255] === 1 : (u & 255) === id);
  let fx = 0, fz = 0;
  for (const [dx, dz] of SIDES) {
    const n = get(x + dx, y, z + dz);
    let d = 0;
    if (same(n)) d = h - fluidLevel(get, x + dx, y, z + dz, n);
    else if (!B.SOLID[n & 255]) { const u = get(x + dx, y - 1, z + dz); if (same(u)) d = 0.8; }
    fx += dx * d; fz += dz * d;
  }
  const l = Math.hypot(fx, fz);
  return l > 1e-3 ? [fx / l, fz / l] : [0, 0];
}

// ------------------------------------------------------------------ moving bodies

/** For how many ticks after a gust footing does not count yet, as in the original: nobody has it on a ladder that they are blown past, or in the last hop before it that others still see. */
const AIRED = 40;
/** A box shaped body. Positions in blocks (feet, centred), velocities in blocks per tick of 1/20 s. */
export class Mover {
  x = 0; y = 0; z = 0;
  px = 0; py = 0; pz = 0;
  vx = 0; vy = 0; vz = 0;
  w: number;
  h: number;
  onGround = false;
  hitSide = false;
  /** Blocks of water or magma above the feet. */
  wet = 0;
  hot = 0;
  ladder = false;
  /** It is caught in a cobweb, and whether threads cannot hold it at all. */
  webbed = false;
  nimble = false;
  /** Distance fallen since the last footing. */
  fallen = 0;
  /** Set for the tick in which it hit the ground: how far it fell. */
  landed = 0;
  /** At this height a gust took hold of it: until it has footing again, nothing it falls above that can hurt it. Infinity = every fall counts. */
  lofted = Infinity;
  /** Ticks until footing counts again. */
  private aired = 0;
  /** Draws in its sides when it comes to an open door, however stout it is, until there is room for all of it again. */
  supple = false;
  constructor(w: number, h: number) { this.w = w; this.h = h; }
  put(x: number, y: number, z: number) { this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z; this.vx = this.vy = this.vz = this.fallen = 0; this.lofted = Infinity; }
  /** A gust takes hold of it. */
  loft() { this.lofted = this.y; this.aired = AIRED; }
  /** Once a tick, after its fall has been reckoned: has it footing now, on the ground, in water or wherever else? */
  rests(footing: boolean) { if (this.aired) this.aired--; else if (footing) this.lofted = Infinity; }
  /** How much of the fall that has just ended can hurt. */
  get jolt() { return Math.min(this.landed, this.lofted - this.y); }
  /** Stays where it is for this tick, and so does its picture. */
  stay() { this.px = this.x; this.py = this.y; this.pz = this.z; }
}

const near: number[] = [], opened: number[] = [];
function gather(get: Get, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  near.length = opened.length = 0;
  for (let z = Math.floor(z0); z <= Math.floor(z1); z++) for (let x = Math.floor(x0); x <= Math.floor(x1); x++) for (let y = Math.floor(y0) - 1; y <= Math.floor(y1); y++) {
    const v = get(x, y, z);
    if (!v || !B.SOLID[v & 255]) continue;
    if (B.ajar(v)) opened.push(x, y, z);
    for (const b of solidBoxes(get, x, y, z, v)) near.push(x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]);
  }
}
const EPS = 1e-6;
/** How far a box may travel along an axis (0 x, 1 y, 2 z) before touching something gathered earlier. */
function sweep(a: Float64Array, axis: number, d: number): number {
  if (!d) return 0;
  const u = (axis + 1) % 3, w = (axis + 2) % 3;
  for (let i = 0; i < near.length; i += 6) {
    if (a[u + 3]! <= near[i + u]! + EPS || a[u]! >= near[i + u + 3]! - EPS || a[w + 3]! <= near[i + w]! + EPS || a[w]! >= near[i + w + 3]! - EPS) continue;
    if (d > 0) { const g = near[i + axis]! - a[axis + 3]!; if (g > -EPS * 8 && g < d) d = Math.max(0, g); } else { const g = near[i + axis + 3]! - a[axis]!; if (g < EPS * 8 && g > d) d = Math.min(0, g); }
  }
  return d;
}
const shift = (a: Float64Array, axis: number, d: number) => { a[axis]! += d; a[axis + 3]! += d; };
const A = new Float64Array(6), C = new Float64Array(6), F = new Float64Array(6);
const place = (m: Mover, w = m.w) => { const r = w / 2; A[0] = m.x - r; A[1] = m.y; A[2] = m.z - r; A[3] = m.x + r; A[4] = m.y + m.h; A[5] = m.z + r; };
/** Does this box overlap something gathered earlier? */
const inside = (a: Float64Array): boolean => { for (let i = 0; i < near.length; i += 6) if (a[3]! > near[i]! + EPS && a[0]! < near[i + 3]! - EPS && a[4]! > near[i + 1]! + EPS && a[1]! < near[i + 4]! - EPS && a[5]! > near[i + 2]! + EPS && a[2]! < near[i + 5]! - EPS) return true; return false; };
/** How wide whoever draws in their sides still is: an open leaf takes up some of the doorway as well. */
const SLIM = 0.4;
/** Is one of the open doors gathered earlier within reach of its feet, and high enough for it? */
function invited(get: Get, m: Mover): boolean {
  const tall = Math.ceil(m.h - 0.05), low = Math.floor(m.y + 0.01);
  for (let i = 0; i < opened.length; i += 3) {
    const x = opened[i]!, y = opened[i + 1]!, z = opened[i + 2]!;
    if (y < low || y > m.y + 1.1) continue;
    let k = 0;
    while (k < tall) { const v = get(x, y + k, z); if (B.SOLID[v & 255] && !B.ajar(v)) break; k++; }
    if (k === tall) return true;
  }
  return false;
}

/** Gets a body out of what it only just touches, because its place was rounded on the way. False if it is really stuck. */
export function ease(get: Get, b: Mover, h: number): boolean {
  const G = 0.01;
  for (const dy of [0, G]) for (const dx of [0, G, -G]) for (const dz of [0, G, -G]) {
    if (!free(get, b.x + dx, b.y + dy, b.z + dz, b.w, h)) continue;
    if (dx || dy || dz) b.put(b.x + dx, b.y + dy, b.z + dz);
    return true;
  }
  return false;
}
/** Is the space free for a body of this size? */
export function free(get: Get, x: number, y: number, z: number, w: number, h: number): boolean {
  const r = w / 2;
  gather(get, x - r, y, z - r, x + r, y + h, z + r);
  F[0] = x - r; F[1] = y; F[2] = z - r; F[3] = x + r; F[4] = y + h; F[5] = z + r;
  return !inside(F);
}

/** Where something was put away there may be something else by now, as when a village has come up there in an older world. Then it comes to stand on top of that. */
export function unearth(get: Get, b: Mover) {
  if (free(get, b.x, b.y + 0.02, b.z, Math.max(0.1, b.w - 0.1), Math.min(0.5, b.h - 0.1))) return;
  for (let y = Math.floor(b.y) + 1; y < b.y + 40; y++) if (free(get, b.x, y, b.z, b.w, b.h)) { b.put(b.x, y, b.z); return; }
}

/** How much of its way somebody still makes in a cobweb: a quarter over the ground, and hardly any of a fall. */
const WEB = { along: 0.25, down: 0.05 } as const;
/** How high the feet have to be lifted for what is close by, from the lowest to the highest, as long as that is less than `step`. */
function rises(step: number): number[] {
  const out: number[] = [];
  for (let i = 4; i < near.length; i += 6) { const up = near[i]! - A[1]!; if (up > EPS && up < step - EPS && !out.some((q) => Math.abs(q - up) < EPS)) out.push(up); }
  return out.sort((a, b) => a - b);
}
/** Moves a body, sliding along what it hits and climbing steps no higher than `step`. */
export function moveBy(get: Get, m: Mover, dx: number, dy: number, dz: number, step = 0, careful = false) {
  if (m.webbed) { dx *= WEB.along; dy *= WEB.down; dz *= WEB.along; m.vx = m.vy = m.vz = m.fallen = 0; }
  if (careful && m.onGround && dy <= 0) { // sneaking never walks off an edge
    const grounded = (x: number, z: number) => !free(get, m.x + x, m.y - 0.6, m.z + z, m.w, 0.55);
    const less = (v: number) => (Math.abs(v) < 0.05 ? 0 : v - Math.sign(v) * 0.05);
    while (dx && !grounded(dx, 0)) dx = less(dx);
    while (dz && !grounded(0, dz)) dz = less(dz);
    while (dx && dz && !grounded(dx, dz)) { dx = less(dx); dz = less(dz); }
  }
  place(m);
  gather(get, Math.min(A[0]!, A[0]! + dx), Math.min(A[1]!, A[1]! + dy) - 0.01, Math.min(A[2]!, A[2]! + dz), Math.max(A[3]!, A[3]! + dx), Math.max(A[4]!, A[4]! + dy) + step, Math.max(A[5]!, A[5]! + dz));
  if (m.supple && near.length && m.w > SLIM && ((opened.length && invited(get, m)) || inside(A))) place(m, SLIM);
  const xFirst = Math.abs(dx) > Math.abs(dz);
  const go = (box: Float64Array, up: number): [number, number, number] => {
    const my = sweep(box, 1, up); shift(box, 1, my);
    let mx = 0, mz = 0;
    if (xFirst) { mx = sweep(box, 0, dx); shift(box, 0, mx); }
    mz = sweep(box, 2, dz); shift(box, 2, mz);
    if (!xFirst) { mx = sweep(box, 0, dx); shift(box, 0, mx); }
    return [mx, my, mz];
  };
  C.set(A);
  let [mx, my, mz] = go(C, dy);
  const landing = dy < 0 && my !== dy;
  if (step > 0 && (m.onGround || landing) && (mx !== dx || mz !== dz)) {
    const S = new Float64Array(6), climb = (up: number): boolean => {
      S.set(A);
      const [sx, sy, sz] = go(S, up), down = sweep(S, 1, -sy + Math.min(0, dy));
      if (sx * sx + sz * sz <= mx * mx + mz * mz + 1e-7) return false;
      mx = sx; mz = sz; my = sy + down;
      return true;
    };
    // in a doorway there may be no room to lift the feet that high, but enough for the threshold
    if (!climb(step)) rises(step).some(climb);
  }
  const held = my < -0.9 && !m.nimble ? caught(get, m, mx, my, mz) : null; // whoever falls slower than that cannot miss a web
  if (held !== null) { m.x += mx; m.y = held; m.z += mz; m.hitSide = m.onGround = false; m.vx = m.vy = m.vz = m.fallen = m.landed = 0; m.webbed = true; return; }
  m.x += mx; m.y += my; m.z += mz;
  m.hitSide = Math.abs(mx - dx) > 1e-7 || Math.abs(mz - dz) > 1e-7;
  const down = dy < 0 && my > dy + 1e-7;
  m.landed = 0;
  if (my < 0) m.fallen -= my;
  if (down) { m.landed = m.fallen; m.fallen = 0; }
  m.onGround = down;
  if (Math.abs(mx - dx) > 1e-7) m.vx = 0;
  if (Math.abs(mz - dz) > 1e-7) m.vz = 0;
  if (Math.abs(my - dy) > 1e-7 && (down || dy > 0)) m.vy = 0;
}

/** Where the uppermost cobweb on the way of somebody who falls would stop their feet, or null. */
function caught(get: Get, m: Mover, dx: number, dy: number, dz: number): number | null {
  const r = m.w / 2 - 0.001;
  for (let y = Math.ceil(m.y) - 1; y >= Math.floor(m.y + dy); y--) for (let z = Math.floor(m.z + dz - r); z <= Math.floor(m.z + dz + r); z++) for (let x = Math.floor(m.x + dx - r); x <= Math.floor(m.x + dx + r); x++) if ((get(x, y, z) & 255) === B.COBWEB) return Math.min(m.y, y + 0.9);
  return null;
}

/** Finds out what a body stands in; currents push it along. */
export function sense(get: Get, m: Mover, push = 0.014) {
  const r = m.w / 2 - 0.001;
  let wet = 0, hot = 0, fx = 0, fz = 0;
  m.webbed = false;
  for (let z = Math.floor(m.z - r); z <= Math.floor(m.z + r); z++) for (let x = Math.floor(m.x - r); x <= Math.floor(m.x + r); x++) for (let y = Math.floor(m.y); y <= Math.floor(m.y + m.h - 0.001); y++) {
    const v = get(x, y, z), id = v & 255;
    if (id === B.COBWEB && !m.nimble) m.webbed = true;
    if (B.KIND[id] !== 4 && !B.UNDERWATER[id]) continue;
    const top = y + fluidLevel(get, x, y, z, v) - m.y;
    if (top <= 0) continue;
    if (B.WET[id]) wet = Math.max(wet, top); else hot = Math.max(hot, top);
    const [cx, cz] = current(get, x, y, z, v);
    fx += cx; fz += cz;
  }
  m.wet = wet; m.hot = hot;
  const l = Math.hypot(fx, fz);
  if (l > 0) { m.vx += (fx / l) * push; m.vz += (fz / l) * push; }
  const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z), foot = get(x, y, z);
  // An open hatch aligned with the ladder below carries the climber over the lip.
  m.ladder = (foot & 255) === B.LADDER || (!!(foot & 0x400) && B.HATCHES.has(foot & 255) && get(x, y - 1, z) === B.voxel(B.LADDER, (foot >> 8) & 3));
}

export interface Drive {
  /** Wanted direction on the ground, length up to 1. */
  wx: number;
  wz: number;
  /** Ground speed attribute, 0.1 = walking player. */
  speed: number;
  /** Control while airborne. */
  air: number;
  jump: boolean;
  sneak: boolean;
  step: number;
  /** Level of Depth Strider, which makes water easier to wade through. */
  stride?: number;
  soul?: number;
  /** Cuts through the water, as whoever is dragged along by a harpoon does. */
  sleek?: boolean;
  /** Sinks through the air like a feather. */
  drift?: boolean;
  /** Hangs in the air on open wings: where the head points, as a direction of length one. */
  wings?: readonly [number, number, number] | null;
}

/** How high somebody is who lies in the air on open wings, or on their belly in a gap, and how high their eyes are then. */
export const LYING = 0.6, LOW_EYE = 0.4;

/**
 * Wings turn falling into speed ahead, and speed into height once the nose goes up. The numbers are those of the original, so everybody who
 * can fly there can do it here: 1.5 m/s is the slowest way down, ten metres ahead for one down the farthest, and more than 30° up ends in a stall.
 */
export function lift(m: Mover, [lx, ly, lz]: readonly [number, number, number], drift = false) {
  const flat = Math.hypot(lx, lz), hold = flat * flat, fast = Math.hypot(m.vx, m.vz);
  m.vy += (drift && m.vy <= 0 ? 0.01 : 0.08) * (hold * 0.75 - 1);
  if (flat > 0) {
    const x = lx / flat, z = lz / flat;
    if (m.vy < 0) { const k = m.vy * -0.1 * hold; m.vx += x * k; m.vy += k; m.vz += z * k; }
    if (ly > 0) { const k = fast * ly * 0.04; m.vx -= x * k; m.vy += k * 3.2; m.vz -= z * k; }
    m.vx += (x * fast - m.vx) * 0.1; m.vz += (z * fast - m.vz) * 0.1;
  }
  m.vx *= 0.99; m.vy *= 0.98; m.vz *= 0.99;
}
/** One tick of a rocket in the hand of somebody on open wings. Several of them pull all the harder until 33 m/s are reached. */
export function thrust(m: Mover, [lx, ly, lz]: readonly [number, number, number]) {
  m.vx += lx * 0.1 + (lx * 1.5 - m.vx) * 0.5;
  m.vy += ly * 0.1 + (ly * 1.5 - m.vy) * 0.5;
  m.vz += lz * 0.1 + (lz * 1.5 - m.vz) * 0.5;
}

/** One tick of ordinary movement: walking, falling, swimming, climbing, gliding. Returns how much speed a wall took away from somebody on wings. */
export function travel(get: Get, m: Mover, d: Drive): number {
  m.px = m.x; m.py = m.y; m.pz = m.z;
  sense(get, m);
  const deep = d.wings ? 0.001 : 0.25; // a puddle keeps nobody from walking, but wings are of no use as soon as they touch water
  if (m.wet > deep || m.hot > deep) {
    // boots with the right enchantment find a footing in water
    const drag = m.wet > deep ? (d.sleek ? 0.9 : 0.8) : 0.5, k = m.wet > deep ? (Math.min(3, d.stride ?? 0) / 3) * (m.onGround ? 1 : 0.5) : 0, push = 0.02 * (d.speed / 0.1) * (1 - k) + d.speed * k, slow = drag - 0.254 * k;
    m.vx += d.wx * push; m.vz += d.wz * push;
    if (d.jump) m.vy += 0.04; else if (d.sneak) m.vy -= 0.04;
    const y0 = m.y;
    moveBy(get, m, m.vx, m.vy, m.vz, d.step);
    m.vx *= slow; m.vy *= drag; m.vz *= slow;
    m.vy -= d.drift && m.vy <= 0 ? 0.004 : 0.02;
    m.fallen = 0;
    if (m.hitSide && free(get, m.x + m.vx, m.y - m.y + y0 + m.vy + 0.6, m.z + m.vz, m.w, m.h)) m.vy = 0.3; // climbs out over the bank
    return 0;
  }
  if (d.wings && !m.ladder) {
    const fast = Math.hypot(m.vx, m.vz);
    lift(m, d.wings, d.drift);
    moveBy(get, m, m.vx, m.vy, m.vz, d.step);
    if (d.drift) m.fallen = m.landed = 0;
    return m.hitSide ? Math.max(0, fast - Math.hypot(m.vx, m.vz)) : 0;
  }
  const floor = get(Math.floor(m.x), Math.floor(m.y - 0.2), Math.floor(m.z)), under = floor & 255, slip = m.onGround ? B.BLOCKS[under]!.slip || 0.6 : 1;
  const mire = under === B.SOUL_SAND && d.soul ? 1.30 + d.soul * 0.105 : floor === B.voxel(B.SOUL_SAND, 1) ? 1 : B.BLOCKS[under]!.mire;
  const accel = m.onGround ? (d.speed * 0.21600002 * mire) / (slip * slip * slip) : d.air;
  m.vx += d.wx * accel; m.vz += d.wz * accel;
  if (m.ladder) {
    m.vx = Math.max(-0.15, Math.min(0.15, m.vx)); m.vz = Math.max(-0.15, Math.min(0.15, m.vz));
    m.vy = Math.max(m.vy, -0.15);
    if (d.sneak && m.vy < 0) m.vy = 0;
    m.fallen = 0;
  }
  moveBy(get, m, m.vx, m.vy, m.vz, d.step, d.sneak);
  if (m.ladder && (m.hitSide || d.jump)) m.vy = 0.2;
  if (d.drift) m.fallen = m.landed = 0;
  m.vy = (m.vy - (d.drift && m.vy <= 0 ? 0.01 : 0.08)) * 0.98;
  const f = slip * 0.91;
  m.vx *= f; m.vz *= f;
  if (Math.abs(m.vx) < 0.003) m.vx = 0;
  if (Math.abs(m.vz) < 0.003) m.vz = 0;
  return 0;
}
