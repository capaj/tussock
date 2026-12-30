import { Rng, hash3, lerp, smoothstep } from '../../core/math.ts';
import { realmOf } from '../realms.ts';
import * as hamlets from './hamlets.ts';
import type { Hamlet } from './hamlets.ts';
import * as houses from './houses.ts';
import type { Part } from '../skyline.ts';
import { spoken, type Box, type Hand, type Ruin } from './ruins.ts';
import { newColumn, type Column, type Terrain } from './terrain.ts';
import { BEDS, OPEN, draw, type Pad, type Plot, type Townplan } from './townplan.ts';

/**
 * Villages: a square with a bell, streets that follow the land, and along them houses, workshops, fields and pens.
 * The ground under each of them is levelled a little, and that belongs to the shape of the land itself, so everybody who asks for it comes to the same answer.
 * This says where they are. How one is laid out is up to townplan.ts, and what its houses look like to houses.ts; those somebody has known since the first day are in hamlets.ts.
 */

/** One village at most in each square of so many blocks, as often as in the original. */
export const VILLAGES = 544;
/** How far its middle keeps from the border of that square, and how far the levelled ground runs out into the land. */
const EDGE = 88, BLEND = 8;
/** How often one looks for a place for it, and how often one draws a plan before one gives up. */
const TRIES = 40, PLANS = 7;
/** Side of a square of ground that knows which level pieces are close to it. */
const BIN = 8;
/** One in so many was given up long ago, and so many squares are left to the animals. */
const LOST = 50, WILD = 0.17;

/** What a land is like for those who grow something there and keep animals. */
export type Style = 'plains' | 'desert' | 'savanna' | 'taiga' | 'snowy';
/** What is known about every village, whoever built it. */
export interface Settlement { style: Style; /** Everybody in it has long been one of the undead. */ lost: boolean; y: number; bell: readonly [number, number, number]; pads: Pad[]; lamps: [number, number, number][] }
export interface Village extends Settlement, Townplan { biome: number }
/** Whether it is one of the first day. */
export const early = (v: Settlement): v is Hamlet => 'lots' in v;

// ------------------------------------------------------------------ where they are

/** `taken`: whether something else already stands on a piece of land. */
function townAt(t: Terrain, i: number, j: number, key: string, taken: (b: Box) => boolean): Ruin | null {
  if (t.flat || t.helix || realmOf((i - 1) * VILLAGES) || realmOf((i + 2) * VILLAGES)) return null;
  const seed = hash3(i, 787, j, t.seed), r = new Rng(seed), c = newColumn();
  if (r.chance(WILD)) return null;
  for (let n = 0, drawn = 0; n < TRIES && drawn < PLANS; n++) {
    const x = i * VILLAGES + r.int(EDGE, VILLAGES - EDGE - 1), z = j * VILLAGES + r.int(EDGE, VILLAGES - EDGE - 1);
    t.bare(x + 0.5, z + 0.5, c);
    const { biome, h: mid } = c, land = houses.landOf(biome);
    if (!land || mid < 66.5 || mid > 128 || !fair(t, x, z, mid, c)) continue;
    drawn++;
    const plan = draw(t, new Rng(hash3(x, n, z, seed)), x, z);
    if (!plan) continue;
    const { pads, plots } = plan, box = pads.reduce((b, p) => ({ x0: Math.min(b.x0, p.x0), y0: Math.min(b.y0, p.y), z0: Math.min(b.z0, p.z0), x1: Math.max(b.x1, p.x1), y1: Math.max(b.y1, p.y), z1: Math.max(b.z1, p.z1) }), { x0: x, y0: plan.y, z0: z, x1: x, y1: plan.y, z1: z });
    const whole: Box = { x0: box.x0 - BLEND, y0: box.y0 - 5, z0: box.z0 - BLEND, x1: box.x1 + BLEND, y1: box.y1 + (plots.some((p) => p.kind === 'chapel') ? 20 : 16), z1: box.z1 + BLEND };
    if (taken(whole)) continue;
    return { kind: 'village', key, seed, x, y: plan.y, z, ...whole, plan: { ...plan, biome, style: land.style, lost: seed % LOST === 0 } satisfies Village };
  }
  return null;
}
/** Dry, fairly level, and no cliffs: the square itself has to be nearly flat, and most of the land around it no more than hilly. */
function fair(t: Terrain, x: number, z: number, mid: number, c: Column): boolean {
  for (let k = 0; k < 8; k++) { t.bare(x + 0.5 + NEAR[k]![0] * 8, z + 0.5 + NEAR[k]![1] * 8, c); if (Math.abs(c.h - mid) > 2.8 || c.h < 65.5 || c.crag > 0.4) return false; }
  let good = 0;
  for (let k = 0; k < 24; k++) { const [a, b] = NEAR[k & 7]!, d = k < 8 ? 20 : k < 16 ? 36 : 52; t.bare(x + 0.5 + a * d, z + 0.5 + b * d, c); if (Math.abs(c.h - mid) < 7 && c.h > 65 && c.crag < 0.5) good++; }
  return good >= 15;
}
const NEAR = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]] as const;

/** By which name a world knows the village of a square: one it does without is refused by it. */
export const villageKey = (i: number, j: number) => `V${i}:${j}`;
/** And by which one it says that this square still has the one of the first day. */
export const earlyKey = (i: number, j: number) => `old:v${i}:${j}`;
/** The one that was in a square on the first day. */
export const hamletIn = (t: Terrain, i: number, j: number): Ruin | null => lookup(t, i, j, true);

interface Cells { early: Map<number, Ruin | null>; now: Map<number, Ruin | null>; bins: WeakMap<Ruin, Bins> }
const cells = new WeakMap<Terrain, Cells>();
const known = (t: Terrain): Cells => { let c = cells.get(t); if (!c) cells.set(t, (c = { early: new Map(), now: new Map(), bins: new WeakMap() })); return c; };
function lookup(t: Terrain, i: number, j: number, first: boolean): Ruin | null {
  const k = (i + 0x100000) * 0x200000 + j + 0x100000, all = known(t)[first ? 'early' : 'now'];
  let q = all.get(k);
  if (q === undefined) { if (all.size > 2000) all.clear(); all.set(k, (q = first ? hamlets.hamletAt(t, i, j, `v${i}:${j}`, (b) => spoken(t, b)) : townAt(t, i, j, villageKey(i, j), (b) => spoken(t, b)))); }
  return q;
}
let last: { t: Terrain; without: ReadonlySet<string>; i: number; j: number; q: Ruin | null; there: boolean; bins: Bins | null } | null = null;
function here(t: Terrain, i: number, j: number) {
  if (last && last.t === t && last.i === i && last.j === j && last.without === t.without) return last;
  const { without } = t, q = lookup(t, i, j, without.size > 0 && without.has(earlyKey(i, j)));
  return (last = { t, without, i, j, q, there: !!q && !without.has(q.key), bins: q && binsOf(t, q) });
}
/** The village in one square of the map, whether this world has to do without it or not. */
export const villageIn = (t: Terrain, i: number, j: number): Ruin | null => here(t, i, j).q;

// ------------------------------------------------------------------ the ground under them

/** The level pieces that reach into each small square of ground, in the order of the plan. */
interface Bins { x: number; z: number; w: number; lists: (Pad[] | undefined)[] }
function binsOf(t: Terrain, q: Ruin): Bins {
  const all = known(t).bins, had = all.get(q);
  if (had) return had;
  const x = q.x0 - 1, z = q.z0 - 1, w = Math.floor((q.x1 + 2 - x) / BIN) + 1, d = Math.floor((q.z1 + 2 - z) / BIN) + 1, lists: Bins['lists'] = Array(w * d);
  for (const p of (q.plan as Settlement).pads) for (let b = Math.max(0, Math.floor((p.z0 - BLEND - z) / BIN)); b <= Math.min(d - 1, Math.floor((p.z1 + 1 + BLEND - z) / BIN)); b++) for (let a = Math.max(0, Math.floor((p.x0 - BLEND - x) / BIN)); a <= Math.min(w - 1, Math.floor((p.x1 + 1 + BLEND - x) / BIN)); a++) (lists[b * w + a] ??= []).push(p);
  const bins = { x, z, w, lists };
  all.set(q, bins);
  return bins;
}
/** Levels the land where a village stands, and lets it run out into the hills around. */
export function level(t: Terrain, x: number, z: number, out: Column): void {
  const { q, there, bins } = here(t, Math.floor(x / VILLAGES), Math.floor(z / VILLAGES));
  if (!there || !q || x < q.x0 || x > q.x1 + 1 || z < q.z0 || z > q.z1 + 1) return;
  const old = early(q.plan as Settlement), pads = bins!.lists[Math.floor((z - bins!.z) / BIN) * bins!.w + Math.floor((x - bins!.x) / BIN)];
  if (!pads) return;
  let best = BLEND, sum = 0, all = 0;
  for (const p of pads) {
    const dx = x < p.x0 ? p.x0 - x : x > p.x1 + 1 ? x - p.x1 - 1 : 0, dz = z < p.z0 ? p.z0 - z : z > p.z1 + 1 ? z - p.z1 - 1 : 0;
    if (dx >= BLEND || dz >= BLEND) continue;
    if (!dx && !dz) { out.h = p.y - 0.5; out.crag = out.forest = 0; if (!old) out.bare = 0.3; out.bed = Math.max(out.bed, FIRM); return; }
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
  if (best < 4 || !old) out.forest = 0;
  if (!old) out.bare = lerp(1, 0.3, smoothstep(BLEND, 5, best)); // grass has grown on what they have heaped up
  if (k > 0.3) out.bed = Math.max(out.bed, FIRM);
}
/** As much of a river bed as it takes to keep the caves some way below, see generate.ts. */
const FIRM = 0.03;

// ------------------------------------------------------------------ what stands there

export function buildVillage(_t: Terrain | null, q: Ruin, hand: Hand) { if (early(q.plan as Settlement)) hamlets.buildHamlet(q, hand); else houses.buildTown(q, hand); }
/** What a village is made of, and what lies in its streets. */
export const parts = (q: Ruin): Part[] => (early(q.plan as Settlement) ? hamlets : houses).parts(q);
export const paving = (q: Ruin, each: (x: number, z: number, block: number) => void) => (early(q.plan as Settlement) ? hamlets : houses).paving(q, each);
const smoking = new WeakMap<Ruin, readonly (readonly [number, number, number])[]>();
/** Where smoke rises from it: the highest block of every chimney. */
export function flues(q: Ruin): readonly (readonly [number, number, number])[] {
  const had = smoking.get(q), all: [number, number, number][] = [], none = () => {};
  if (had) return had;
  buildVillage(null, q, { dry: true, put: none, get: () => 1, chest: none, mark: none, near: () => true, smoke: (x, y, z) => all.push([x, y, z]) });
  smoking.set(q, all);
  return all;
}
/** Everything between two corners of the world, the far ones not included. */
export type Block6 = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
/** The walls of its houses, from the ground to the eaves. */
export function cottages(q: Ruin): Block6[] {
  const v = q.plan as Settlement;
  if (early(v)) return hamlets.cottages(q);
  return (v as Village).plots.filter((p) => !OPEN.has(p.kind)).map((p) => { const [x0, z0, x1, z1] = walls(p); return [x0, p.y, z0, x1, p.y + 4, z1]; });
}
/** Half of some plots is a yard. What is under a roof, seen from the front: so far to the right, and from where to where in depth. */
const ROOFED: Partial<Record<Plot['kind'], readonly [w: number, back: number]>> = { weaver: [7, 0], butcher: [7, 0], mason: [6, 0], fisher: [6, 0], smithy: [6, 0], fletcher: [8, 2], chapel: [9, 4] };
function walls(p: Plot): [x0: number, z0: number, x1: number, z1: number] {
  const [w, back] = ROOFED[p.kind] ?? [p.w, 0], d = p.d - back, { x, z, f } = p;
  return f === 0 ? [x, z, x + w, z + d] : f === 2 ? [x + p.w - w, z + back, x + p.w, z + p.d] : f === 1 ? [x, z + p.w - w, x + d, z + p.w] : [x + back, z, x + p.d, z + w];
}
/** How many people live in it. */
export const bedsOf = (v: Settlement): number => (early(v) ? v.lots.reduce((n, l) => n + hamlets.bedsIn(l), 0) : (v as Village).plots.reduce((n, p) => n + (BEDS[p.kind] ?? 0), 0));
