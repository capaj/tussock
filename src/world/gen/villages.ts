import { Rng, hash3, lerp, rand3, smoothstep } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { ID, fresh, pieceOf, type Look, type PieceKey } from '../furniture.ts';
import { realmOf } from '../realms.ts';
import { Biome } from './biomes.ts';
import { spoken, type Box, type Hand, type Hoard, type Ruin } from './ruins.ts';
import { newColumn, type Column, type Terrain } from './terrain.ts';
import { LEAVE, Works } from './works.ts';

/**
 * Villages: a square with a bell in the middle, streets that follow the land, and along them houses, workshops, fields and pens.
 * The ground under each of them is levelled a little, and that belongs to the shape of the land itself, so everybody who asks for it comes to the same answer.
 */

/** One village at most in each square of so many blocks, as often as in the original. */
export const VILLAGES = 544;
/** How far its middle keeps from the border of that square, how far from there it may reach, half the width of the square in its middle, and how far the levelled ground runs out into the land. */
const EDGE = 72, REACH = 58, SQUARE = 6, BLEND = 8;
/** How often one looks for a place for it. */
const TRIES = 26;
const DX = [0, 1, 0, -1] as const, DZ = [1, 0, -1, 0] as const;

export type Style = 'plains' | 'desert' | 'savanna' | 'taiga' | 'snowy';
/** The lands people settle in, and how they build there. */
const STYLES: Partial<Record<number, Style>> = {
  [Biome.Meadow]: 'plains', [Biome.Field]: 'plains', [Biome.LavenderField]: 'plains', [Biome.Prairie]: 'plains', [Biome.Moor]: 'plains', [Biome.Shrubland]: 'plains', [Biome.Blossom]: 'plains',
  [Biome.Dunes]: 'desert', [Biome.LushDesert]: 'desert', [Biome.LushSavanna]: 'savanna', [Biome.Dryland]: 'savanna', [Biome.Scrubland]: 'savanna',
  [Biome.Taiga]: 'taiga', [Biome.FirClearing]: 'taiga', [Biome.Snowfield]: 'snowy', [Biome.Tundra]: 'snowy', [Biome.SnowblossomGrove]: 'snowy',
};
export type What = 'cottage' | 'house' | 'loft' | 'smithy' | 'library' | 'weavery' | 'masonry' | 'chapel' | 'fishery' | 'lodge' | 'farm' | 'pen' | 'green';
/** Half the width without the middle, where the door is, and the depth. */
const SIZES: Record<What, readonly [half: number, deep: number]> = {
  cottage: [3, 7], house: [4, 8], loft: [3, 8], smithy: [4, 8], library: [4, 9], weavery: [3, 7], masonry: [3, 7], chapel: [3, 11], fishery: [3, 8], lodge: [4, 7], farm: [4, 9], pen: [4, 7], green: [2, 4],
};
const HOMES: ReadonlySet<What> = new Set<What>(['cottage', 'house', 'loft']), OPEN: ReadonlySet<What> = new Set<What>(['farm', 'pen', 'green']);
export interface Lot { what: What; /** The doorstep, and the side of the world one comes in from. */ x: number; y: number; z: number; f: number; half: number; deep: number; seed: number }
/** A street, cell by cell: how high it lies there. */
interface Street { x: number; z: number; d: number; ys: number[] }
/** A piece of ground that is quite level: the first free height above it. */
interface Pad { x0: number; z0: number; x1: number; z1: number; y: number }
export interface Village { style: Style; /** Everybody in it has long been one of the undead. */ lost: boolean; y: number; middle: 'well' | 'fountain' | 'tree' | 'market'; bell: readonly [number, number, number]; streets: Street[]; lots: Lot[]; lamps: [number, number, number][]; pads: Pad[] }

// ------------------------------------------------------------------ where they are

/** How many beds there are in a house. */
export const bedsIn = ({ what, seed }: Pick<Lot, 'what' | 'seed'>): number => (what === 'cottage' ? 1 + (seed & 1) : what === 'house' ? 2 + (seed & 1) : what === 'loft' ? 2 : 0);
const plot = (x: number, z: number, f: number, half: number, deep: number) => {
  const L = (f + 1) & 3, D = (f + 2) & 3, xs = [x - DX[L]! * half, x + DX[L]! * half, x - DX[L]! * half + DX[D]! * (deep - 1), x + DX[L]! * half + DX[D]! * (deep - 1)], zs = [z - DZ[L]! * half, z + DZ[L]! * half, z - DZ[L]! * half + DZ[D]! * (deep - 1), z + DZ[L]! * half + DZ[D]! * (deep - 1)];
  return { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
};
export const lotBox = (l: Lot) => plot(l.x, l.z, l.f, l.half, l.deep);

/** `taken`: whether something else already stands on a piece of land. */
export function villageAt(t: Terrain, i: number, j: number, key: string, taken: (b: Box) => boolean): Ruin | null {
  if (t.flat || t.helix || realmOf((i - 1) * VILLAGES) || realmOf((i + 2) * VILLAGES)) return null;
  const seed = hash3(i, 787, j, t.seed), r = new Rng(seed), c = newColumn();
  search: for (let n = 0; n < TRIES; n++) {
    const x = i * VILLAGES + r.int(EDGE, VILLAGES - EDGE - 1), z = j * VILLAGES + r.int(EDGE, VILLAGES - EDGE - 1);
    t.bare(x + 0.5, z + 0.5, c);
    const style = STYLES[c.biome], mid = c.h;
    if (!style || mid < 66.5 || mid > 128) continue;
    // the square has to be nearly level, and most of the land around it no more than hilly
    for (let k = 0; k < 8; k++) { t.bare(x + 0.5 + DX[k & 3]! * (k < 4 ? 7 : 5) + (k < 4 ? 0 : DZ[k & 3]! * 5), z + 0.5 + DZ[k & 3]! * (k < 4 ? 7 : 5) + (k < 4 ? 0 : -DX[k & 3]! * 5), c); if (Math.abs(c.h - mid) > 2.6 || c.h < 65.5 || c.crag > 0.4) continue search; }
    let good = 0;
    for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8, d = k & 1 ? 34 : 20; t.bare(x + 0.5 + Math.cos(a) * d, z + 0.5 + Math.sin(a) * d, c); if (Math.abs(c.h - mid) < 7 && c.h > 65 && c.crag < 0.5) good++; }
    if (good < 10) continue;
    const plan = lay(t, new Rng(hash3(x, n, z, seed)), x, z, Math.round(mid + 0.5), style);
    if (!plan) continue;
    const { pads, lots } = plan, box = pads.reduce((b, p) => ({ x0: Math.min(b.x0, p.x0), y0: Math.min(b.y0, p.y), z0: Math.min(b.z0, p.z0), x1: Math.max(b.x1, p.x1), y1: Math.max(b.y1, p.y), z1: Math.max(b.z1, p.z1) }), { x0: x, y0: plan.y, z0: z, x1: x, y1: plan.y, z1: z });
    const whole: Box = { x0: box.x0 - BLEND, y0: box.y0 - 5, z0: box.z0 - BLEND, x1: box.x1 + BLEND, y1: box.y1 + 16 + (lots.some((l) => l.what === 'chapel') ? 4 : 0), z1: box.z1 + BLEND };
    if (taken(whole)) continue;
    return { kind: 'village', key, seed, x, y: plan.y, z, ...whole, plan: plan satisfies Village };
  }
  return null;
}
const mixed = <T>(r: Rng, l: T[]): T[] => { for (let i = l.length - 1; i > 0; i--) { const j = r.int(0, i); [l[i], l[j]] = [l[j]!, l[i]!]; } return l; };

/** Draws the plan of one around a square, or gives up. */
function lay(t: Terrain, r: Rng, cx: number, cz: number, y0: number, style: Style): Village | null {
  const c = newColumn(), seen = new Map<number, number>(), far = (x: number, z: number) => Math.max(Math.abs(x - cx), Math.abs(z - cz));
  /** The height of the ground, or NaN where nobody could build. */
  const ground = (x: number, z: number) => {
    const k = (x - cx + 256) * 512 + z - cz + 256;
    let h = seen.get(k);
    if (h === undefined) { t.bare(x + 0.5, z + 0.5, c); seen.set(k, (h = c.h < 65 || c.crag > 0.5 ? NaN : c.h + 0.5)); }
    return h;
  };
  type Flat = Omit<Pad, 'y'>;
  const used: Flat[] = [{ x0: cx - SQUARE, z0: cz - SQUARE, x1: cx + SQUARE, z1: cz + SQUARE }], hits = (b: Flat, gap: number) => used.some((q) => q.x1 >= b.x0 - gap && q.x0 <= b.x1 + gap && q.z1 >= b.z0 - gap && q.z0 <= b.z1 + gap);
  const streets: Street[] = [], lots: Lot[] = [], strip = (q: Street, from: number, to: number, wide: number): Flat => { const { x, z, d } = q, a = Math.abs(DZ[d]!) * wide, b = Math.abs(DX[d]!) * wide, X = [x + DX[d]! * from, x + DX[d]! * to], Z = [z + DZ[d]! * from, z + DZ[d]! * to]; return { x0: Math.min(...X) - a, x1: Math.max(...X) + a, z0: Math.min(...Z) - b, z1: Math.max(...Z) + b }; };
  /** Follows the land from a place, one step up or down at a time, until there is water, a cliff or something else in the way. */
  const trace = (x: number, z: number, d: number, long: number, y: number, skip = 0) => {
    const ys: number[] = [], q: Street = { x, z, d, ys };
    for (let s = 0, last = 0; s < long; s++) {
      let sum = 0;
      for (const k of [-1, 1, 3]) sum += ground(x + DX[d]! * (s + k), z + DZ[d]! * (s + k));
      const want = sum / 3;
      if (!(Math.abs(want - y) < 3.4) || far(x + DX[d]! * s, z + DZ[d]! * s) > REACH - 4 || (s >= skip && hits(strip(q, s, s, 1), 1))) break;
      if (s - last >= 2 && s > 1 && Math.abs(want - y) > 0.8) { y += want > y ? 1 : -1; last = s; }
      ys.push(y);
    }
    // it does not end on a step
    while (ys.length > 2 && ys.at(-1) !== ys.at(-2)) ys.pop();
    if (ys.length < 9) return null;
    streets.push(q); used.push(strip(q, 0, ys.length - 1, 1));
    return q;
  };
  const first = r.int(0, 3), arms: (Street | null)[] = [null, null, null, null], most = r.chance(0.65) ? 4 : 3;
  for (let k = 0; k < most; k++) { const d = (first + k) & 3; arms[d] = trace(cx + DX[d]! * (SQUARE + 1), cz + DZ[d]! * (SQUARE + 1), d, r.int(16, 27), y0, 1); }
  if (arms.filter(Boolean).length < 2) return null;
  for (const q of arms) if (q && r.chance(0.7)) {
    const side = (q.d + (r.chance(0.5) ? 1 : 3)) & 3;
    for (let tries = 0; tries < 5; tries++) {
      const s = r.int(11, 22), y = q.ys[s];
      if (y === undefined || [-2, -1, 1, 2].some((k) => q.ys[s + k] !== y)) continue;
      const x = q.x + DX[q.d]! * s + DX[side]! * 2, z = q.z + DZ[q.d]! * s + DZ[side]! * 2;
      if (trace(x, z, side, r.int(12, 20), y, 2)) break;
    }
  }

  const fits = (x: number, y: number, z: number, f: number, half: number, deep: number) => {
    const b = plot(x, z, f, half, deep);
    if (far(b.x0, b.z0) > REACH || far(b.x1, b.z1) > REACH || hits(b, 1) || used.some((q, n) => n > streets.length && q.x1 >= b.x0 - 2 && q.x0 <= b.x1 + 2 && q.z1 >= b.z0 - 2 && q.z0 <= b.z1 + 2)) return false; // room for the eaves of two houses
    for (const u of [0, 0.5, 1]) for (const v of [0, 0.5, 1]) if (!(Math.abs(ground(Math.round(lerp(b.x0, b.x1, u)), Math.round(lerp(b.z0, b.z1, v))) - y) <= 3.7)) return false;
    return true;
  };
  const build = (what: What, x: number, y: number, z: number, f: number) => { const [half, deep] = SIZES[what]; lots.push({ what, x, y, z, f, half, deep, seed: r.int(0, 0x7fffffff) }); used.push(plot(x, z, f, half, deep)); };
  const homes: What[] = [...Array<What>(r.int(3, 5)).fill('cottage'), ...Array<What>(r.int(1, 2)).fill('house'), ...Array<What>(r.int(1, 2)).fill('loft')];
  const town = mixed(r, [...homes, ...mixed<What>(r, ['smithy', 'library', 'weavery', 'masonry', 'chapel', 'fishery', 'lodge']).slice(0, r.int(4, 6))]), field = mixed<What>(r, ['farm', 'farm', ...(r.chance(0.5) ? ['farm' as What] : []), 'pen', ...(r.chance(0.4) ? ['pen' as What] : []), 'green']);
  /** Takes the first of the next few things on the list that has room there. */
  const settle = (list: What[], ok: (what: What) => readonly [number, number, number, number] | null): What | null => {
    for (let k = 0; k < Math.min(6, list.length); k++) { const at = ok(list[k]!); if (at) { const [what] = list.splice(k, 1) as [What]; build(what, ...at); return what; } }
    return null;
  };
  // around the square: beside the streets that lead there, and in the middle of a side that has none
  for (let e = 0; e < 4; e++) {
    const p = (e + 1) & 3, at = (o: number) => (what: What) => { const [half, deep] = SIZES[what], x = cx + DX[e]! * (SQUARE + 2) + DX[p]! * o, z = cz + DZ[e]! * (SQUARE + 2) + DZ[p]! * o; return (arms[e] && half > 3) || !fits(x, y0, z, (e + 2) & 3, half, deep) ? null : [x, y0, z, (e + 2) & 3] as const; };
    if (arms[e]) { settle(town, at(6)); settle(town, at(-6)); } else settle(town, at(0));
  }
  for (const { x, z, d, ys } of streets) for (const turn of r.chance(0.5) ? [1, 3] : [3, 1]) {
    const L = (d + turn) & 3, f = (L + 2) & 3;
    for (let s = 1; s < ys.length - 1;) {
      const put = (what: What) => {
        const [half, deep] = SIZES[what], m = s + half, y = ys[m];
        if (y === undefined || (y !== ys[m - 1] && !OPEN.has(what))) return null;
        const X = x + DX[d]! * m + DX[L]! * 3, Z = z + DZ[d]! * m + DZ[L]! * 3;
        return fits(X, y, Z, f, half, deep) ? [X, y, Z, f] as const : null;
      };
      const out = far(x + DX[d]! * s, z + DZ[d]! * s) > 25, what = settle(out ? field : town, put) ?? settle(out ? town : field, put);
      s += what ? SIZES[what][0] * 2 + 2 + r.int(1, 2) : 1;
    }
  }
  const count = (l: readonly What[]) => lots.filter((q) => l.includes(q.what)).length;
  if (count([...HOMES]) < 3 || !count(['farm']) || count(['smithy', 'library', 'weavery', 'masonry', 'chapel', 'fishery', 'lodge']) < 2) return null;

  const lamps: Village['lamps'] = [], doors = lots.map((l) => ({ x: l.x + DX[l.f]!, z: l.z + DZ[l.f]! }));
  const eaves = (x: number, y: number, z: number) => lots.some((l) => { if (OPEN.has(l.what) || l.y >= y) return false; const b = lotBox(l); return x >= b.x0 - 1 && x <= b.x1 + 1 && z >= b.z0 - 1 && z <= b.z1 + 1; }); // a roof would be where the light is
  const lamp = (x: number, y: number, z: number) => { if (!eaves(x, y, z) && !hits({ x0: x, x1: x, z0: z, z1: z }, 0) && !doors.some((q) => Math.abs(q.x - x) + Math.abs(q.z - z) < 2) && !lamps.some((q) => Math.hypot(q[0] - x, q[2] - z) < 6)) lamps.push([x, y, z]); };
  streets.forEach(({ x, z, d, ys }, n) => { for (let s = 3, k = n; s < ys.length; s += 8, k++) { const L = (d + (k & 1 ? 1 : 3)) & 3; for (const u of [0, 1, -1]) if (ys[s + u] !== undefined) { const had = lamps.length; lamp(x + DX[d]! * (s + u) + DX[L]! * 2, ys[s + u]!, z + DZ[d]! * (s + u) + DZ[L]! * 2); if (lamps.length > had) break; } } });
  // what has to be exactly level: streets, the square, doorsteps, lamps and everything that is built on
  const pads: Pad[] = [];
  for (const q of streets) for (let s = 0; s < q.ys.length;) { let e = s; while (q.ys[e + 1] === q.ys[s]) e++; pads.push({ ...strip(q, s, e, 1), y: q.ys[s]! }); s = e + 1; }
  pads.push({ ...used[0]!, y: y0 });
  for (const l of lots) if (!OPEN.has(l.what)) { const X = l.x + DX[l.f]!, Z = l.z + DZ[l.f]!, a = Math.abs(DZ[l.f]!), b = Math.abs(DX[l.f]!); pads.push({ x0: X - a, x1: X + a, z0: Z - b, z1: Z + b, y: l.y }); }
  for (const l of lots) pads.push({ ...lotBox(l), y: l.y });
  for (const [x, y, z] of lamps) pads.push({ x0: x, x1: x, z0: z, z1: z, y });
  const corner = r.int(0, 3), middle = r.pick(style === 'desert' ? ['well', 'fountain', 'market'] as const : ['well', 'fountain', 'tree', 'market'] as const);
  return { style, lost: r.chance(0.02), y: y0, middle, bell: [cx + (corner & 1 ? 4 : -4), y0, cz + (corner & 2 ? 4 : -4)], streets, lots, lamps, pads };
}

// ------------------------------------------------------------------ the ground under them

const cells = new WeakMap<Terrain, Map<number, Ruin | null>>();
let last: { t: Terrain; k: number; q: Ruin | null } | null = null;
/** The village in one square of the map, whether this world has to do without it or not. `find` is asked once for each. */
export function villageIn(t: Terrain, i: number, j: number): Ruin | null {
  const k = (i + 0x100000) * 0x200000 + j + 0x100000;
  if (last && last.t === t && last.k === k) return last.q;
  let all = cells.get(t);
  if (!all) cells.set(t, (all = new Map()));
  let q = all.get(k);
  if (q === undefined) { if (all.size > 2000) all.clear(); all.set(k, (q = villageAt(t, i, j, `v${i}:${j}`, (b) => spoken(t, b)))); }
  last = { t, k, q };
  return q;
}
/** Levels the land where a village stands, and lets it run out into the hills around. */
export function level(t: Terrain, x: number, z: number, out: Column): void {
  const q = villageIn(t, Math.floor(x / VILLAGES), Math.floor(z / VILLAGES));
  if (!q || x < q.x0 || x > q.x1 + 1 || z < q.z0 || z > q.z1 + 1 || (t.without.size && t.without.has(q.key))) return;
  let best = BLEND, sum = 0, all = 0;
  for (const p of (q.plan as Village).pads) {
    const dx = x < p.x0 ? p.x0 - x : x > p.x1 + 1 ? x - p.x1 - 1 : 0, dz = z < p.z0 ? p.z0 - z : z > p.z1 + 1 ? z - p.z1 - 1 : 0;
    if (dx >= BLEND || dz >= BLEND) continue;
    if (!dx && !dz) { out.h = p.y - 0.5; out.crag = out.forest = 0; out.bed = Math.max(out.bed, FIRM); return; }
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= BLEND) continue;
    const w = (1 / d - 1 / BLEND) ** 2;
    sum += w; all += w * p.y;
    if (d < best) best = d;
  }
  if (!sum) return;
  const k = smoothstep(BLEND, 1.2, best);
  out.h = lerp(out.h, all / sum - 0.5, k);
  out.crag *= 1 - k;
  if (best < 4) out.forest = 0;
  if (k > 0.3) out.bed = Math.max(out.bed, FIRM);
}
/** As much of a river bed as it takes to keep the caves some way below, see generate.ts. */
const FIRM = 0.03;

// ------------------------------------------------------------------ how they are built

const at = (key: string) => B.BY_KEY.get(key)!.id;
interface Kit {
  /** What everything stands on, and stairs of it. */ base: number; step: number;
  walls: readonly number[]; post: number; plank: number; roofs: readonly (readonly [full: number, slab: number, stairs: number])[]; flat: boolean;
  fence: number; gate: number; door: number; path: number; /** What grows there by itself. */ soil: number; finish: number; hearth: number; hoard: Hoard;
}
/** What people grow there, each with the share of the fields that have it or one of those before it. */
const FIELDS: Record<Style, readonly (readonly [B.Crop, number])[]> = {
  plains: [['wheat', 0.45], ['carrots', 0.7], ['potatoes', 0.88], ['beetroots', 1]], desert: [['wheat', 0.55], ['beetroots', 0.78], ['melon_stem', 1]], savanna: [['wheat', 0.7], ['melon_stem', 1]],
  taiga: [['wheat', 0.4], ['pumpkin_stem', 0.7], ['potatoes', 1]], snowy: [['potatoes', 0.6], ['wheat', 0.8], ['carrots', 1]],
};
const roof = (i: number, full: number) => [full, B.SLABS[i]!, B.STAIRS[i]!] as const;
const KITS: Record<Style, Kit> = {
  plains: { base: B.RUBBLE, step: B.STAIRS[3]!, walls: [B.PLASTER, B.PLASTER, B.BRICK], post: B.OAK_LOG, plank: B.OAK_PLANKS, roofs: [roof(6, B.THATCH), roof(4, B.ROOF_TILE), roof(1, B.PINE_PLANKS)], flat: false, fence: B.FENCE, gate: B.GATE, door: B.DOOR, path: B.PATH, soil: B.TURF, finish: 0, hearth: 0, hoard: 'home_plains' },
  desert: { base: B.SANDSTONE, step: B.STAIRS[11]!, walls: [B.SANDSTONE, B.PLASTER], post: B.SANDSTONE, plank: B.PINE_PLANKS, roofs: [roof(11, B.SANDSTONE)], flat: true, fence: at('pine_fence'), gate: at('pine_gate'), door: at('pine_door'), path: B.SANDSTONE, soil: B.SAND, finish: 2, hearth: 5, hoard: 'home_desert' },
  savanna: { base: B.BRICK, step: B.STAIRS[10]!, walls: [B.OCHRE, B.BIRCH_PLANKS], post: B.BIRCH_LOG, plank: B.BIRCH_PLANKS, roofs: [roof(6, B.THATCH), roof(4, B.ROOF_TILE)], flat: false, fence: at('birch_fence'), gate: at('birch_gate'), door: at('birch_door'), path: B.PATH, soil: B.TURF, finish: 1, hearth: 7, hoard: 'home_savanna' },
  taiga: { base: B.MOSSY_RUBBLE, step: B.STAIRS[12]!, walls: [-1, B.PINE_PLANKS], post: B.PINE_LOG, plank: B.PINE_PLANKS, roofs: [roof(1, B.PINE_PLANKS), roof(5, B.ROOF_SLATE)], flat: false, fence: at('pine_fence'), gate: at('pine_gate'), door: at('pine_door'), path: B.PATH, soil: B.TURF, finish: 2, hearth: 4, hoard: 'home_taiga' },
  snowy: { base: B.ASHLAR, step: B.STAIRS[2]!, walls: [B.PLASTER, B.PINE_PLANKS], post: B.PINE_LOG, plank: B.PINE_PLANKS, roofs: [roof(5, B.ROOF_SLATE), roof(1, B.PINE_PLANKS)], flat: false, fence: at('pine_fence'), gate: at('pine_gate'), door: at('pine_door'), path: B.PATH, soil: B.SNOWTURF, finish: 2, hearth: 1, hoard: 'home_snowy' },
};
const PANE = at('glass_pane');
const piece = (w: Works, key: PieceKey, d: number, look: Partial<Look> = {}) => B.voxel(ID[key], fresh(pieceOf(key), { facing: w.face(d), ...look }));
/** A bed with its pillow towards the back wall. */
const bed = (w: Works, a: number, b: number) => { w.put(a, 0, b, B.voxel(B.BED, w.face(0))); w.put(a, 0, b + 1, B.voxel(B.BED, w.face(0) | 4)); };

export function buildVillage(_t: Terrain, q: Ruin, hand: Hand) {
  const v = q.plan as Village, k = KITS[v.style], o = v.lost ? forlorn(hand, q.seed) : hand, clear = (x: number, y: number, z: number, n = 3) => { for (let i = 0; i < n; i++) o.put(x, y + i, z, B.AIR); };
  if (!o.dry) {
    for (const s of v.streets) street(s, k, o, q.seed, clear);
    for (let z = q.z - SQUARE; z <= q.z + SQUARE; z++) for (let x = q.x - SQUARE; x <= q.x + SQUARE; x++) {
      if (!o.near(x, z, x, z)) continue;
      const d = Math.max(Math.abs(x - q.x), Math.abs(z - q.z)), corner = Math.min(Math.abs(x - q.x), Math.abs(z - q.z)) > SQUARE - 2;
      clear(x, v.y, z);
      o.put(x, v.y - 1, z, corner ? k.soil : d < 3 || rand3(x, 3, z, q.seed) < 0.16 ? k.base : k.path);
    }
    for (const [x, y, z] of v.lamps) { o.put(x, y - 1, z, k.base); o.put(x, y, z, k.fence); o.put(x, y + 1, z, k.fence); o.put(x, y + 2, z, B.LANTERN); }
    middle(q, v, k, o);
  }
  const [bx, by, bz] = v.bell;
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) o.put(bx + dx, by - 1, bz + dz, B.ASHLAR);
  o.put(bx, by, bz, B.station('bell', bz > q.z ? 2 : 0));
  o.mark('bell', bx, by, bz);
  if (!v.lost) o.mark('golem', q.x + (bx > q.x ? -4 : 4), v.y, q.z);
  for (let n = 0; n < 2 + (q.seed % 2); n++) o.mark('cat', q.x + (bx > q.x ? -3 : 3), v.y, q.z + 3 - n * 3);
  for (const l of v.lots) {
    const b = lotBox(l);
    if (!o.near(b.x0 - 1, b.z0 - 1, b.x1 + 1, b.z1 + 1)) continue;
    const w = new Works(o, l.x, l.y, l.z, l.f);
    if (!OPEN.has(l.what) && !o.dry) { // the doorstep
      for (const a of [-1, 0, 1]) for (let i = 0; i < 3; i++) w.put(a, i, -1, B.AIR);
      w.put(0, -1, -1, k.path);
    }
    PLANS[l.what](w, k, l, v);
  }
}
/** How its houses look from far away: boxes from one corner to the other, in the world, and what they are made of. `rough`: with as few of them as possible. */
export function afar(q: Ruin, rough: boolean): [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: number][] {
  const v = q.plan as Village, k = KITS[v.style], out: ReturnType<typeof afar> = [];
  for (const l of v.lots) {
    if (OPEN.has(l.what)) continue;
    const { half, deep, seed, x, y, z, f } = l, L = (f + 1) & 3, D = (f + 2) & 3, tall = TALL[l.what] ?? 4;
    const add = (a0: number, y0: number, b0: number, a1: number, y1: number, b1: number, block: number) => {
      const xs = [a0, a1].flatMap((a) => [b0, b1].map((b) => x + DX[L]! * a + DX[D]! * b)), zs = [a0, a1].flatMap((a) => [b0, b1].map((b) => z + DZ[L]! * a + DZ[D]! * b));
      out.push([Math.min(...xs), y + y0, Math.min(...zs), Math.max(...xs) + 1, y + y1, Math.max(...zs) + 1, block]);
    };
    const wall = l.what === 'chapel' ? (k.flat ? B.SANDSTONE : seed & 1 ? B.ASHLAR : k.walls.find((w) => w > 0)!) : k.walls[seed % k.walls.length]!, [cover] = k.roofs[(seed >> 3) % k.roofs.length]!;
    add(-half, -4, l.what === 'smithy' ? 3 : 0, half, k.flat ? tall + 1 : tall, deep - 1, wall === -1 ? k.post : wall);
    if (l.what === 'chapel') { const top = k.flat ? 7 : 9; add(-1, 6, 0, 1, top + 4, 2, wall); add(-1, top + 4, 0, 1, top + 6, 2, k.roofs[0]![0]); }
    if (k.flat) continue;
    const ahead = l.what === 'smithy' || l.what === 'chapel' || half * 2 + 1 <= deep || !!(seed & 64), wide = ahead ? half + 1 : (deep + 1) / 2;
    for (let n = 0, step = rough ? 2 : 1; n < wide; n += step) if (ahead) add(-half - 1 + n, tall - 1 + n, -1, half + 1 - n, tall - 1 + n + step, deep, cover); else add(-half - 1, tall - 1 + n, -1 + n, half + 1, tall - 1 + n + step, deep - n, cover);
  }
  return out;
}
/** The walls of its houses, from the ground to the eaves. */
export const cottages = (q: Ruin): Box6[] => (q.plan as Village).lots.filter((l) => !OPEN.has(l.what)).map((l) => { const b = lotBox(l); return [b.x0, l.y, b.z0, b.x1 + 1, l.y + (TALL[l.what] ?? 4), b.z1 + 1]; });
type Box6 = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
/** How high the walls are of those houses that have more than one floor, or a high roof. */
const TALL: Partial<Record<What, number>> = { loft: 8, library: 5, chapel: 6 };
/** What has become of it when nobody has looked after it for a long time. */
function forlorn(o: Hand, seed: number): Hand {
  return { ...o, put: (x, y, z, v) => {
    const id = v & 255, r = rand3(x, y, z, seed ^ 0x77);
    if (id === B.TORCH || id === B.LANTERN || B.DOORS.has(id) || B.GATES.has(id) || id === ID.wall_lamp) v = B.AIR;
    else if (id === B.RUBBLE && r < 0.8) v = B.MOSSY_RUBBLE;
    else if ((B.TREE_TRUNKS.has(id) || id === B.OAK_PLANKS || id === B.PINE_PLANKS || id === B.BIRCH_PLANKS || id === B.THATCH) && r < 0.12) v = B.COBWEB;
    else if (id === PANE && r < 0.4) v = B.AIR;
    o.put(x, y, z, v);
  }, mark: (what, x, y, z, f) => o.mark(what === 'folk' ? 'lost' : what, x, y, z, f) };
}

function street({ x, z, d, ys }: Street, k: Kit, o: Hand, seed: number, clear: (x: number, y: number, z: number) => void) {
  const px = Math.abs(DZ[d]!), pz = Math.abs(DX[d]!);
  ys.forEach((y, s) => {
    const X = x + DX[d]! * s, Z = z + DZ[d]! * s;
    if (!o.near(X - 1, Z - 1, X + 1, Z + 1)) return;
    const up = ys[s + 1] !== undefined && ys[s + 1]! > y, down = s > 0 && ys[s - 1]! > y;
    for (const l of [-1, 0, 1]) {
      const a = X + px * l, b = Z + pz * l;
      clear(a, y, b);
      // towards its end it loses itself in the grass
      if (l && rand3(a, 5, b, seed) < 0.06 + 0.5 * smoothstep(ys.length - 7, ys.length + 2, s)) o.put(a, y - 1, b, k.soil); else o.put(a, y - 1, b, k.path);
      if (up || down) { o.put(a, y - 1, b, k.base); o.put(a, y, b, B.voxel(k.step, up ? (d + 2) & 3 : d)); }
    }
  });
}

/** What stands in the middle of the square, and at its corners. */
function middle(q: Ruin, v: Village, k: Kit, o: Hand) {
  const { x, z } = q, { y } = v, [bx, , bz] = v.bell, w = new Works(o, x, y, z, 2), slab = k.roofs[0]![1];
  if (v.middle === 'well') {
    w.box(-1, -4, -1, 1, -1, 1, k.base);
    w.box(-1, 0, -1, 1, 0, 1, k.base);
    for (let i = -3; i <= 0; i++) w.put(0, i, 0, B.WATER);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { w.put(a, 1, b, k.fence); w.put(a, 2, b, k.fence); }
    w.box(-1, 3, -1, 1, 3, 1, slab);
    w.put(0, 3, 0, k.plank); w.put(0, 2, 0, B.voxel(B.LANTERN, 1)); w.put(0, 4, 0, slab);
  } else if (v.middle === 'fountain') {
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const rim = Math.max(Math.abs(a), Math.abs(b)) === 2; if (Math.abs(a) + Math.abs(b) === 4) continue; w.put(a, -1, b, B.ASHLAR); w.put(a, 0, b, rim ? B.ASHLAR : B.WATER); if (rim) w.put(a, 1, b, B.SLABS[2]!); }
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) w.put(a, 0, b, B.ASHLAR);
    w.put(0, 0, 0, B.ASHLAR); w.put(0, 1, 0, at('ashlar_wall')); w.put(0, 2, 0, B.ASHLAR); w.put(0, 3, 0, B.LANTERN);
  } else if (v.middle === 'tree') {
    const cold = v.style === 'taiga' || v.style === 'snowy', leaf = cold ? B.PINE_LEAVES : v.style === 'savanna' ? B.MAPLE_LEAVES : q.seed & 8 ? B.BLOSSOM_LEAVES : B.OAK_LEAVES, tall = 5 + (q.seed & 1);
    w.box(-1, -1, -1, 1, -1, 1, k.soil);
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) for (let i = tall - 2; i <= tall + 3; i++) { const far = Math.hypot(a, (i - tall) * 1.15, b); if (far < 3.35 - rand3(x + a, y + i, z + b, q.seed) * 0.9) w.put(a, i, b, B.voxel(leaf, 1)); }
    for (let i = 0; i <= tall; i++) w.put(0, i, 0, cold ? B.PINE_LOG : v.style === 'savanna' ? B.BIRCH_LOG : B.OAK_LOG);
    for (let d = 0; d < 4; d++) w.put(DX[d]! * 2, 0, DZ[d]! * 2, piece(w, 'bench', d, { finish: k.finish }));
  } else { // two stalls with cloth above them
    for (const s of [-1, 1]) {
      const cloth = [B.voxel(B.WOOL, (q.seed >> 4) & 7), B.voxel(B.WOOL, 0)];
      for (const a of [-2, 2]) for (const b of [1, 3]) { w.put(a, 0, b * s, k.fence); w.put(a, 1, b * s, k.fence); w.put(a, 2, b * s, k.fence); }
      for (let a = -2; a <= 2; a++) for (const b of [1, 2, 3]) w.put(a, 3, b * s, cloth[a & 1]!);
      for (let a = -1; a <= 1; a++) w.put(a, 0, 3 * s, k.plank);
      w.put(-1, 1, 3 * s, piece(w, 'fruit_bowl', 0, { style: 1 })); w.put(0, 1, 3 * s, B.voxel(B.POT, 1 + ((q.seed >> (s + 9)) % 6))); w.put(1, 1, 3 * s, piece(w, 'tea_set', s > 0 ? 0 : 2));
      w.put(0, 2, 2 * s, B.voxel(B.LANTERN, 1));
    }
  }
  // the corners: a bench under a lamp, flowers, and hay
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b], n) => {
    const X = x + a! * 4, Z = z + b! * 4;
    if (X === bx && Z === bz) { o.put(X + a! * 2, y, Z + b! * 2, k.fence); o.put(X + a! * 2, y + 1, Z + b! * 2, k.fence); o.put(X + a! * 2, y + 2, Z + b! * 2, B.LANTERN); return; }
    if (n & 1) { w.put(a! * 5, 0, b! * 5, B.THATCH); w.put(a! * 5, 0, b! * 6, B.THATCH); w.put(a! * 5, 1, b! * 5, B.THATCH); w.put(a! * 6, 0, b! * 5, B.THATCH); } else {
      w.put(a! * 6, 0, b! * 6, k.fence); w.put(a! * 6, 1, b! * 6, k.fence); w.put(a! * 6, 2, b! * 6, B.LANTERN);
      w.put(a! * 5, 0, b! * 6, piece(w, 'bench', b! > 0 ? 2 : 0, { finish: k.finish }));
      if (v.style !== 'desert' && v.style !== 'snowy') { w.put(a! * 6, 0, b! * 5, B.voxel(B.FLOWER, (q.seed >> 3) % 6)); w.put(a! * 5, 0, b! * 5, B.voxel(B.FLOWER, (q.seed >> 5) % 6)); }
    }
  });
}

type Plan = (w: Works, k: Kit, l: Lot, v: Village) => void;
/** Logs that lie along a wall: ahead, or from side to side. */
const lying = (w: Works, log: number, ahead: boolean) => B.voxel(log, ((w.f & 1) === 1) === ahead ? 1 : 2);
interface Shell { tall: number; floor?: number; /** Which wall and which roof, else as luck will have it. */ wall?: number; roof?: number; ridge?: 'ahead' | 'across'; /** Where the door is, and whether there is one. */ from?: number; panes?: (k: number, side: boolean, n: number) => number }
/** Four walls with a frame of timber, windows, a door and a roof. */
function shell(w: Works, k: Kit, l: Lot, { tall, floor = k.plank, from = 0, ...s }: Shell) {
  const { half, deep, seed } = l, wall = s.wall ?? k.walls[seed % k.walls.length]!, cover = k.roofs[s.roof ?? (seed >> 3) % k.roofs.length]!, back = deep - 1;
  w.box(-half, -1, 0, half, -1, back, floor);
  w.box(-half, 0, 0, half, tall - 1, back, (a, i, b) => {
    const side = Math.abs(a) === half, end = b === from || b === back;
    if (b < from) return side && b === 0 ? k.post : B.AIR;
    if (!side && !end) return B.AIR;
    const log = wall === -1 ? lying(w, k.post, side) : wall;
    if ((side && end) || (side && deep > 9 && b === 5)) return k.post;
    if (i === 0 && wall !== -1) return k.base;
    if (i === tall - 1 && !k.flat) return lying(w, k.post, side);
    // windows: every third place along the sides, and beside the door
    const n = side ? b - from : Math.abs(a), glass = i === 1 && (side ? n % 3 === 2 && b < back - 1 : b === from ? n === 2 : n === (half > 3 ? 2 : 1));
    if (glass || (tall > 5 && (i === 5) && (side ? n % 3 === 2 && b < back - 1 : n === 1))) return s.panes?.(i, side, n) ?? PANE;
    return k.flat && i === tall - 1 && !side && n === 2 ? k.post : log;
  });
  w.put(0, 0, from, B.voxel(k.door, w.f)); w.put(0, 1, from, B.voxel(k.door, w.f | 8));
  w.put(1, 2, from - 1, B.voxel(B.TORCH, 1 + w.f));
  if (k.flat) {
    w.box(-half, tall, 0, half, tall, back, cover[0]);
    w.box(-half, tall + 1, 0, half, tall + 1, back, (a, _i, b) => (Math.abs(a) === half || b === 0 || b === back ? ((Math.abs(a) === half && (b === 0 || b === back)) || (a + b) % 2 === 0 ? cover[1] : B.AIR) : B.AIR));
    for (const a of [-half + 1, half - 1]) w.put(a, tall - 1, -1, lying(w, B.PINE_LOG, true)); // the ends of the beams
    return;
  }
  gable(w, half, deep, tall - 1, cover, (s.ridge ?? (half * 2 + 1 <= deep || seed & 64 ? 'ahead' : 'across')) === 'ahead', wall === -1 ? k.plank : wall);
}
/** A roof with two slopes that stands out by one block all around. */
function gable(w: Works, half: number, deep: number, y: number, [full, slab, stairs]: readonly [number, number, number], ahead: boolean, wall: number) {
  const lo0 = ahead ? -half - 1 : -1, hi0 = ahead ? half + 1 : deep, u0 = ahead ? -1 : -half - 1, u1 = ahead ? deep : half + 1, ends = ahead ? [0, deep - 1] : [-half, half];
  const put = (v: number, i: number, u: number, b: number) => (ahead ? w.put(v, i, u, b) : w.put(u, i, v, b)), L = w.face(ahead ? 3 : 2), R = w.face(ahead ? 1 : 0), left = B.voxel(stairs, L), right = B.voxel(stairs, R);
  for (let n = 0; ; n++) {
    const lo = lo0 + n, hi = hi0 - n, i = y + n;
    if (lo > hi) break;
    for (let u = u0; u <= u1; u++) {
      if (lo === hi) put(lo, i, u, slab); else { put(lo, i, u, left); put(hi, i, u, right); }
      if (n) { const out = u === u0 || u === u1; put(lo, i - 1, u, out && lo < hi ? B.voxel(stairs, R | 4) : full); put(hi, i - 1, u, out && lo < hi ? B.voxel(stairs, L | 4) : full); } // what stands out is no thicker than it has to be
      if (n) for (let v = lo + 1; v < hi; v++) put(v, i, u, ends.includes(u) ? (n === 2 && Math.abs(v - (lo + hi) / 2) < 1 ? PANE : wall) : B.AIR);
    }
  }
}
/** A beam below the roof with a lantern on it. */
const light = (w: Works, k: Kit, half: number, i: number, b: number) => { if (!k.flat) w.box(-half + 1, i, b, half - 1, i, b, lying(w, k.post, false)); w.put(0, i - (k.flat ? 0 : 1), b, B.voxel(B.LANTERN, 1)); };
/** A chimney from the hearth up through the roof. */
const chimney = (w: Works, k: Kit, a: number, b: number, from: number, to: number) => { const v = k.base === B.BRICK || k.base === B.SANDSTONE ? k.base : B.RUBBLE; w.box(a, from, b, a, to, b, v); };
const folk = (w: Works, l: Lot, a: number, b: number) => { for (let n = 0; n < bedsIn(l); n++) w.mark('folk', a, 0, b, n); };
const colour = (l: Lot) => (l.seed >> 9) & 7;

const PLANS: Record<What, Plan> = {
  cottage(w, k, l) {
    shell(w, k, l, { tall: 4 });
    bed(w, -2, 4);
    if (bedsIn(l) > 1) bed(w, 2, 4); else { w.put(2, 0, 5, B.voxel(B.KILN, w.face(2))); chimney(w, k, 2, 5, 1, k.flat ? 6 : 8); }
    w.put(2, 0, 2, piece(w, 'table', 0, { finish: k.finish })); w.put(1, 0, 2, piece(w, 'chair', 1, { finish: k.finish, colour: colour(l) })); w.put(2, 1, 2, l.seed & 32 ? piece(w, 'candles', 0, { on: true }) : piece(w, 'fruit_bowl', 0));
    w.put(-2, 0, 1, l.seed & 16 ? piece(w, 'houseplant', 0, { style: 5 }) : piece(w, 'stool', 0, { finish: k.finish, colour: colour(l) }));
    for (const b of [2, 3]) w.put(0, 0, b, B.voxel(B.CARPET, colour(l)));
    light(w, k, l.half, 3, 3);
    if (l.seed % 5 < 3) w.chest(0, 0, 5, 2, k.hoard);
    folk(w, l, 0, 3);
  },
  house(w, k, l) {
    shell(w, k, l, { tall: 4 });
    bed(w, -3, 5); bed(w, -1, 5);
    if (bedsIn(l) > 2) bed(w, 3, 5);
    w.put(3, 0, 3, piece(w, 'fireplace', 3, { style: k.hearth, on: true })); chimney(w, k, 4, 3, 0, 7);
    w.put(-2, 0, 2, piece(w, 'table', 0, { finish: k.finish })); w.put(-3, 0, 2, piece(w, 'chair', 1, { finish: k.finish, colour: colour(l) })); w.put(-1, 0, 2, piece(w, 'chair', 3, { finish: k.finish, colour: colour(l) })); w.put(-2, 1, 2, piece(w, 'tea_set', 0));
    w.put(3, 0, 1, piece(w, 'bookcase', 3, { finish: k.finish }));
    w.put(1, 0, 3, piece(w, 'rug', 0, { style: 1, colour: colour(l) }));
    light(w, k, l.half, 3, 4);
    if (l.seed % 5 < 3) w.chest(1, 0, 6, 2, k.hoard);
    folk(w, l, 0, 3);
  },
  loft(w, k, l) {
    shell(w, k, l, { tall: 8 });
    w.box(-2, 3, 1, 2, 3, 6, k.plank);
    for (let i = 0; i < 4; i++) w.put(2, i, 6, B.voxel(B.LADDER, w.face(2)));
    bed(w, -2, 5); bed(w, 0, 5);
    w.put(2, 0, 1, B.voxel(B.KILN, w.face(3))); chimney(w, k, 3, 1, 0, k.flat ? 10 : 9);
    w.put(-2, 0, 2, piece(w, 'table', 0, { finish: k.finish })); w.put(-1, 0, 2, piece(w, 'chair', 3, { finish: k.finish, colour: colour(l) })); w.put(-2, 1, 2, piece(w, 'plate', 0, { colour: colour(l) }));
    w.put(0, 2, 4, B.voxel(B.LANTERN, 1));
    w.put(-2, 4, 1, piece(w, 'desk', 1, { finish: k.finish, colour: colour(l) })); w.put(-1, 4, 1, piece(w, 'chair', 3, { finish: k.finish, colour: colour(l) })); w.put(-2, 5, 1, piece(w, 'book_stack', 1));
    for (const b of [3, 4]) w.put(-2, 4, b, piece(w, 'bookcase', 1, { finish: k.finish }));
    w.put(0, 4, 3, piece(w, 'rug', 0, { style: 2, colour: colour(l) }));
    light(w, k, l.half, 7, 4);
    w.chest(-2, 4, 6, 1, k.hoard);
    folk(w, l, 0, 3);
  },
  smithy(w, k, l) { // the fire burns under the roof in front of the house
    shell(w, k, l, { tall: 4, from: 3, floor: B.ASHLAR, ridge: 'ahead' });
    if (!k.flat) w.box(-3, 3, 0, 3, 3, 0, lying(w, k.post, false));
    w.put(-3, 0, 2, B.voxel(B.FORGE, w.face(2))); chimney(w, k, -3, 3, 0, k.flat ? 7 : 9);
    w.put(-1, 0, 1, B.voxel(B.ANVIL, w.face(1))); w.put(3, 0, 2, B.voxel(B.WHETSTONE, w.face(2)));
    w.put(3, 0, 1, B.THATCH);
    w.put(3, 0, 6, B.station('smithing_table', w.face(2))); w.chest(-3, 0, 6, 1, 'smithy');
    w.put(-3, 0, 4, piece(w, 'stool', 0, { finish: k.finish })); w.put(1, 0, 6, B.COPPER_BLOCK);
    light(w, k, l.half, 3, 5);
  },
  library(w, k, l) {
    shell(w, k, l, { tall: 5 });
    for (const a of [-3, 3]) for (const b of [1, 3, 4, 6]) for (let i = 0; i < 3; i++) if (i !== 1 || b % 3 !== 2) w.put(a, i, b, B.BOOKSHELF);
    w.put(-1, 0, 5, B.station('lectern', w.face(2))); w.put(1, 0, 5, B.station('lectern', w.face(2)));
    w.put(-1, 0, 7, piece(w, 'desk', 2, { finish: k.finish, colour: colour(l) })); w.put(-1, 1, 7, piece(w, 'globe', 2)); w.put(0, 0, 7, piece(w, 'bookcase', 2, { finish: k.finish }));
    w.chest(2, 0, 7, 2, 'mapmaker');
    for (const a of [-1, 0, 1]) for (const b of [2, 3]) w.put(a, 0, b, piece(w, 'rug', 0, { style: 0, colour: colour(l) }));
    light(w, k, l.half, 4, 4);
  },
  weavery(w, k, l) {
    shell(w, k, l, { tall: 4 });
    w.put(-2, 0, 3, B.station('loom', w.face(1)));
    [[-2, 0], [-1, 0], [-2, 1]].forEach(([a, i], n) => w.put(a!, i!, 5, B.voxel(B.WOOL, (colour(l) + n * 3) & 7)));
    w.put(2, 0, 4, piece(w, 'table', 0, { finish: k.finish })); w.put(2, 1, 4, piece(w, 'vase', 0, { colour: colour(l) })); w.put(2, 0, 3, piece(w, 'stool', 0, { finish: k.finish, colour: colour(l) }));
    for (const a of [-1, 0, 1]) for (const b of [2, 3]) w.put(a, 0, b, B.voxel(B.CARPET, (colour(l) + a + b) & 7));
    w.chest(1, 0, 5, 2, 'weavery');
    light(w, k, l.half, 3, 3);
  },
  masonry(w, k, l) {
    shell(w, k, l, { tall: 4, floor: k.base });
    w.put(-2, 0, 3, B.station('stonecutter', w.face(1)));
    w.put(2, 0, 5, B.voxel(B.KILN, w.face(2))); chimney(w, k, 2, 5, 1, k.flat ? 6 : 8);
    [[2, 0, 1, B.ASHLAR], [2, 0, 2, B.STONE], [2, 1, 1, B.STONE], [-2, 0, 5, B.BRICK], [-2, 1, 5, B.CLAY]].forEach(([a, i, b, v]) => w.put(a!, i!, b!, v!));
    w.put(-2, 0, 1, B.voxel(B.POT, 1 + (l.seed % 6)));
    w.chest(0, 0, 5, 2, 'masonry');
    light(w, k, l.half, 3, 3);
  },
  chapel(w, k, l) {
    const glass = [1, 3, 5, 6, 7][l.seed % 5]!;
    shell(w, k, l, { tall: 6, ridge: 'ahead', floor: B.ASHLAR, wall: k.flat ? B.SANDSTONE : l.seed & 1 ? B.ASHLAR : k.walls.find((v) => v > 0)!, panes: () => B.voxel(B.GLASS, glass) });
    // higher windows, and a little tower over the door
    for (const b of [2, 8]) for (const a of [-3, 3]) for (const i of [2, 3]) w.put(a, i, b, B.voxel(B.GLASS, glass));
    const top = k.flat ? 7 : 9;
    w.box(-1, 6, 0, 1, top + 3, 2, (a, i, b) => (a || b !== 1 ? (i > top && i < top + 3 && (!a || b === 1) ? B.AIR : k.flat ? B.SANDSTONE : a && b !== 1 ? k.post : B.ASHLAR) : B.AIR));
    w.box(-2, top + 4, -1, 2, top + 4, 3, (a, _i, b) => (Math.abs(a) === 2 && (b === -1 || b === 3) ? LEAVE : B.voxel(k.roofs[0]![2], w.face(Math.abs(a) === 2 ? (a > 0 ? 1 : 3) : b === -1 ? 2 : 0))));
    w.box(-1, top + 4, 0, 1, top + 4, 2, k.roofs[0]![0]);
    w.box(-1, top + 5, 0, 1, top + 5, 2, (a, _i, b) => (a || b !== 1 ? k.roofs[0]![1] : k.roofs[0]![0])); w.put(0, top + 6, 1, k.fence); w.put(0, top + 7, 1, k.fence);
    w.put(0, top + 3, 1, k.plank); w.put(0, top + 2, 1, B.voxel(B.LANTERN, 1));
    w.box(-1, 0, 9, 1, 0, 9, B.voxel(B.ASHLAR, 1)); w.put(0, 1, 9, B.STILL); w.put(-1, 1, 9, piece(w, 'candles', 0, { on: true, colour: 0 })); w.put(1, 1, 9, piece(w, 'candles', 0, { on: true, colour: 0 }));
    for (const b of [3, 5, 7]) for (const a of [-2, 2]) w.put(a, 0, b, piece(w, 'bench', 0, { finish: k.finish }));
    for (let b = 1; b < 9; b++) w.put(0, 0, b, B.voxel(B.CARPET, glass & 7));
    if (l.seed % 3) w.chest(2, 0, 9, 2, 'chapel');
    light(w, k, l.half, 5, 6);
  },
  fishery(w, k, l) {
    shell(w, k, l, { tall: 4 });
    for (const [a, i, b] of [[-2, 0, 6], [-1, 0, 6], [-2, 1, 6]] as const) w.put(a, i, b, B.voxel(B.BARREL, 2));
    w.box(1, -2, 4, 2, -2, 6, k.base); w.box(1, -1, 4, 2, -1, 6, B.WATER); // a basin for the catch
    w.put(2, 0, 2, piece(w, 'table', 0, { finish: k.finish })); w.put(1, 0, 2, piece(w, 'chair', 1, { finish: k.finish, colour: colour(l) })); w.put(2, 1, 2, piece(w, 'plate', 0));
    w.chest(-2, 0, 3, 1, 'fishery');
    light(w, k, l.half, 3, 3);
  },
  lodge(w, k, l) {
    shell(w, k, l, { tall: 4 });
    w.put(-3, 0, 5, B.voxel(B.SMOKER, w.face(2))); chimney(w, k, -3, 5, 1, k.flat ? 6 : 8);
    w.put(3, 0, 3, B.station('fletching_table', w.face(3)));
    w.put(-1, 0, 4, piece(w, 'table', 0, { finish: k.finish })); w.put(0, 0, 4, piece(w, 'table', 0, { finish: k.finish })); w.put(-1, 0, 3, piece(w, 'chair', 0, { finish: k.finish, colour: colour(l) })); w.put(-1, 1, 4, piece(w, 'plate', 0)); w.put(0, 1, 4, piece(w, 'candles', 0, { on: true }));
    w.chest(3, 0, 5, 3, 'lodge'); w.put(-3, 0, 1, B.THATCH);
    light(w, k, l.half, 3, 2);
  },
  farm(w, k, l, v) {
    const { half, deep, seed } = l;
    w.box(-half, 0, 0, half, 3, deep - 1, B.AIR);
    w.box(-half, -1, 0, half, -1, deep - 1, (a, _i, b) => {
      const side = Math.abs(a) === half;
      return side || b === 0 || b === deep - 1 ? (k.flat ? B.SANDSTONE : lying(w, k.post, side)) : a ? B.TILLED : B.WATER;
    });
    w.box(-half, -2, 0, half, -2, deep - 1, (a, _i, b) => (Math.abs(a) < half && b && b < deep - 1 ? B.DIRT : LEAVE));
    // each side of the ditch has its own crop
    for (const s of [-1, 1]) {
      const roll = rand3(seed & 0xffff, s, 71, 5), what = FIELDS[v.style].find(([, upTo]) => roll < upTo)![0], stem = what === 'pumpkin_stem' || what === 'melon_stem';
      for (let i = 1; i < half; i++) for (let b = 1; b < deep - 1; b++) {
        const a = s * i, h = hash3(a, seed, b), young = h % 5;
        if (!stem) w.put(a, 0, b, B.crop(what, what === 'beetroots' ? (h >> 4) & 3 : 3 + young));
        else if (i === 2) w.put(a, 0, b, young ? B.crop(what, 3 + young) : B.bearing(B.crop(what), w.face(s > 0 ? 1 : 3))); // the stems stand in the middle row, and here and there one has borne something
        else if (i === 3 && !(hash3(s * 2, seed, b) % 5)) w.put(a, 0, b, what === 'pumpkin_stem' ? B.PUMPKIN : B.MELON); // the soil stays tilled below it: somebody may have sown something there before there were any
      }
    }
    w.put(half, 0, 0, B.voxel(B.COMPOSTER, seed % 6));
    w.put(-half, 0, deep - 1, k.fence); w.put(-half, 1, deep - 1, k.fence); w.put(-half, 2, deep - 1, B.LANTERN);
    if (seed & 1) { w.put(half, 0, deep - 1, B.THATCH); w.put(half, 0, deep - 2, B.THATCH); w.put(half, 1, deep - 1, B.THATCH); }
  },
  pen(w, k, l, v) {
    const { half, deep, seed } = l, kinds = v.style === 'desert' ? [4, 5] : v.style === 'savanna' ? [0, 5, 3] : v.style === 'snowy' ? [2, 6] : [0, 1, 2, 3], kind = kinds[seed % kinds.length]!;
    w.box(-half, 0, 0, half, 3, deep - 1, (a, i, b) => (!i && (Math.abs(a) === half || !b || b === deep - 1) ? k.fence : B.AIR));
    w.put(0, 0, 0, B.voxel(k.gate, w.f));
    w.box(half - 2, -1, deep - 2, half - 1, -1, deep - 2, B.WATER); w.put(-half + 1, 0, deep - 2, B.THATCH); w.put(-half + 2, 0, deep - 2, B.THATCH);
    w.put(-half, 1, 0, B.LANTERN); w.put(half, 1, deep - 1, B.LANTERN);
    for (let n = 0; n < 2 + ((seed >> 5) % 3); n++) w.mark('beast', -2 + n, 0, 2 + (n & 1), kind);
  },
  green(w, k, l, v) {
    const bare = v.style === 'desert' || v.style === 'snowy';
    for (let a = -2; a <= 2; a++) for (let b = 1; b <= 3; b++) if (!bare && rand3(a, l.seed & 255, b) < 0.7) w.put(a, 0, b, B.voxel(B.FLOWER, ((l.seed >> 2) + ((a + 2) >> 1)) % 6)); else w.put(a, 0, b, B.AIR);
    if (bare) { w.put(-1, 0, 3, B.THATCH); w.put(0, 0, 3, B.THATCH); w.put(0, 1, 3, B.THATCH); w.put(1, 0, 3, B.THATCH); }
    w.put(-1, 0, 0, piece(w, 'bench', 2, { finish: k.finish })); w.put(0, 0, 0, piece(w, 'bench', 2, { finish: k.finish }));
    w.put(2, 0, 0, k.fence); w.put(2, 1, 0, k.fence); w.put(2, 2, 0, B.LANTERN);
  },
};
