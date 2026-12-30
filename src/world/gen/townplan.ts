import { Rng, clamp, lerp } from '../../core/math.ts';
import { SEA, newColumn, type Terrain } from './terrain.ts';

/** Where everything goes in a village: a square in the middle, streets that follow the land and swerve a little, lanes that turn off them, and plots of ground beside them. */

/** Everything that stands in a village. The `square` is the middle of it. */
export type HouseKind =
  | 'square' | 'cot' | 'house' | 'loft' | 'hall' // where people meet and sleep
  | 'smithy' | 'library' | 'mason' | 'weaver' | 'butcher' | 'fletcher' | 'chapel' | 'fisher' // where they work
  | 'farm' | 'field' | 'pen' | 'stable' | 'stall' | 'grove' | 'stack' | 'garden';
/** A piece of level ground with something on it. */
export interface Plot {
  kind: HouseKind;
  /** The corner with the lowest coordinates, and the first free block above the ground. */
  x: number; y: number; z: number;
  /** How wide it is along the street and how deep, seen from the front; and which way the front looks: 0 = +z, 1 = +x, 2 = -z, 3 = -x. */
  w: number; d: number; f: number;
  seed: number;
}
/** A street: it runs along one axis, `off` steps to the side of where it began, and goes up and down by one block at a time. `ys`: the first free block above it. */
export interface Way { x: number; z: number; d: number; off: number[]; ys: number[] }
/** Ground that is to be exactly level: the first free height above it. */
export interface Pad { x0: number; z0: number; x1: number; z1: number; y: number }
export interface Townplan { y: number; bell: readonly [number, number, number]; plots: Plot[]; ways: Way[]; lamps: [x: number, y: number, z: number][]; pads: Pad[] }

/** How far from the middle of a village anything of it may be, and how far around the land is looked at, every so many blocks. */
export const REACH = 78;
const SPAN = 84, STEP = 4, N = (2 * SPAN) / STEP + 1;
/** Half the width of the square without its middle. */
export const HALF = 7;
const DX = [0, 1, 0, -1] as const, DZ = [1, 0, -1, 0] as const;

/** Smallest and largest width and depth, how far from the street it stands, and how far from the middle of the village it would like to be. */
const SIZES: Record<Exclude<HouseKind, 'square'>, readonly [w0: number, w1: number, d0: number, d1: number, far: number]> = {
  cot: [7, 7, 7, 8, 34], house: [8, 9, 8, 9, 28], loft: [7, 7, 8, 8, 24], hall: [11, 12, 9, 9, 22],
  smithy: [11, 11, 8, 8, 20], library: [9, 9, 10, 10, 20], mason: [10, 10, 8, 8, 28], weaver: [12, 12, 8, 8, 32], butcher: [12, 12, 8, 8, 30], fletcher: [8, 8, 8, 8, 28], chapel: [9, 9, 13, 13, 18], fisher: [10, 10, 8, 8, 40],
  farm: [9, 9, 9, 11, 42], field: [13, 13, 9, 11, 48], pen: [9, 11, 8, 10, 44], stable: [11, 11, 9, 9, 36], stall: [5, 5, 4, 4, 14], grove: [5, 5, 5, 5, 26], stack: [4, 4, 3, 3, 34], garden: [7, 7, 5, 6, 26],
};
/** How many beds there are in the houses. */
export const BEDS: Partial<Record<HouseKind, number>> = { cot: 1, house: 2, loft: 2, hall: 4 };
/** Where somebody has work to do. */
export const TRADE = new Set<HouseKind>(['smithy', 'library', 'mason', 'weaver', 'butcher', 'fletcher', 'chapel', 'fisher', 'farm', 'field']);
/** Those one does not go into, or not by a door in a wall. */
export const OPEN: ReadonlySet<HouseKind> = new Set<HouseKind>(['square', 'farm', 'field', 'pen', 'stable', 'stall', 'grove', 'stack', 'garden']);
/** Those nobody has a way to: they stand around. */
export const LOOSE: ReadonlySet<HouseKind> = new Set<HouseKind>(['grove', 'stack', 'garden']);
/** Houses with a yard beside them have their door further to the left. */
const LEFT: Partial<Record<HouseKind, number>> = { smithy: 2, mason: 2, weaver: 3, butcher: 3, fisher: 3 };

export const extent = (p: Pick<Plot, 'w' | 'd' | 'f'>): [number, number] => (p.f & 1 ? [p.d, p.w] : [p.w, p.d]);
/** Is this place on the plot, or as close to it as `by` blocks? */
export const onPlot = (p: Plot, x: number, z: number, by = 0): boolean => { const [w, d] = extent(p); return x >= p.x - by && z >= p.z - by && x < p.x + w + by && z < p.z + d + by; };
/** The middle of a street, so many steps from where it begins. */
export const middle = ({ x, z, d, off }: Way, s: number): [x: number, z: number] => (d & 1 ? [x + DX[d]! * s, z + off[s]!] : [x + off[s]!, z + DZ[d]! * s]);
/** A place on a plot, seen from its front: u from the left to the right, v from the back to the front. */
export const spot = ({ x, z, w, d, f }: Plot, u: number, v: number): [x: number, z: number] => (f === 0 ? [x + u, z + v] : f === 2 ? [x + w - 1 - u, z + d - 1 - v] : f === 1 ? [x + v, z + w - 1 - u] : [x + d - 1 - v, z + u]);
/** Where in its front one goes in. */
export const entry = (p: Pick<Plot, 'kind' | 'w'>): number => LEFT[p.kind] ?? p.w >> 1;
/** A few steps before the door, where somebody comes from. */
export const front = (p: Plot, by = 2) => spot(p, entry(p), p.d - 1 + by);

interface Slot { x: number; z: number; f: number; y: number }
const c = newColumn();
/** Everybody has to come to the same village, whatever they compute it with: no function in here whose last digit is up to the browser. */
const span = (a: number, b: number) => Math.sqrt(a * a + b * b);

/** Draws the plan of a village around a place, or gives up. */
export const draw = (t: Terrain, r: Rng, x: number, z: number): Townplan | null => new Planner(t, r, x, z).draw();

/** Somebody who thinks about where everything could go. */
class Planner {
  private readonly r: Rng;
  private readonly x: number;
  private readonly z: number;
  private readonly ground = new Float32Array(N * N);
  /** What is on every block of ground: 0 nothing, 1 a street, 2 a plot. */
  private readonly taken = new Uint8Array(4 * SPAN * SPAN);
  private readonly plots: Plot[] = [];
  private readonly ways: Way[] = [];
  /** Where a lane turns off: from which street, and after how many steps. */
  private readonly forks = new Map<Way, [Way, number]>();

  constructor(t: Terrain, r: Rng, x: number, z: number) {
    this.r = r; this.x = x; this.z = z;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this.ground[j * N + i] = t.bare(x - SPAN + i * STEP + 0.5, z - SPAN + j * STEP + 0.5, c).h + 0.5;
  }

  /** Where one would stand on the ground as it is by nature. */
  private high(x: number, z: number): number {
    const u = clamp((x - this.x + SPAN) / STEP, 0, N - 1.001), w = clamp((z - this.z + SPAN) / STEP, 0, N - 1.001), i = Math.floor(u), j = Math.floor(w), g = this.ground, k = j * N + i;
    return lerp(lerp(g[k]!, g[k + 1]!, u - i), lerp(g[k + N]!, g[k + N + 1]!, u - i), w - j);
  }
  private cell(x: number, z: number) { return (z - this.z + SPAN) * 2 * SPAN + (x - this.x + SPAN); }
  private inside(x: number, z: number, by = 0) { return Math.abs(x - this.x) <= REACH - by && Math.abs(z - this.z) <= REACH - by; }
  /** Room for a house: three blocks from the next one, and at least one from every street. */
  private empty(x0: number, z0: number, w: number, d: number): boolean {
    if (!this.inside(x0, z0, 1) || !this.inside(x0 + w - 1, z0 + d - 1, 1)) return false;
    for (let z = z0 - 3; z < z0 + d + 3; z++) for (let x = x0 - 3; x < x0 + w + 3; x++) { const q = this.taken[this.cell(x, z)]!; if (q === 2 || (q && x >= x0 - 1 && z >= z0 - 1 && x <= x0 + w && z <= z0 + d)) return false; }
    return true;
  }

  draw(): Townplan | null {
    const { r, x, z } = this;
    // the square in the middle, and streets that run out from it
    let mean = 0;
    for (let k = 0; k < 9; k++) mean += this.high(x + ((k % 3) - 1) * 6, z + (Math.floor(k / 3) - 1) * 6) / 9;
    const y = Math.round(mean);
    this.lay({ kind: 'square', x: x - HALF, y, z: z - HALF, w: 15, d: 15, f: r.chance(0.5) ? 0 : 2, seed: r.int(0, 1e9) });
    const arms = r.chance(0.6) ? 4 : 3;
    for (const d of this.some([0, 1, 2, 3])) if (this.ways.length < arms) { const a = r.int(-3, 3); this.street(x + DX[d]! * (HALF + 1) + (d & 1 ? 0 : a), z + DZ[d]! * (HALF + 1) + (d & 1 ? a : 0), d, r.int(38, 66), y, 16); }
    if (this.ways.length < 2) return null;
    // lanes that turn off, far enough from each other for two rows of houses
    for (const w of [...this.ways]) for (let s = r.int(17, 24); s < w.ys.length - 5; s += r.int(24, 32)) for (const side of r.chance(0.5) ? [1, 3] : [3, 1]) {
      if (!r.chance(0.62)) continue;
      const at = [s, s + 1, s - 1, s + 2, s - 2].find((k) => [-2, -1, 1, 2].every((n) => w.ys[k + n] === w.ys[k])); // not on a step
      if (at === undefined) continue;
      const d = (w.d + side) & 3, [cx, cz] = middle(w, at), lane = this.street(cx + DX[d]! * 2, cz + DZ[d]! * 2, d, r.int(18, 36), w.ys[at]!, 13);
      if (lane) this.forks.set(lane, [w, at]);
    }
    // what a village cannot do without comes first, then whatever there is still room for
    const works = this.some<HouseKind>(['library', 'butcher', 'fletcher', 'chapel', 'weaver', 'mason', 'fisher']), size = r.int(0, 2);
    const wants: HouseKind[] = ['hall', 'smithy', 'farm', 'house', ...works.splice(0, 2), 'loft', 'pen', ...works.splice(0, 1), 'cot', 'field', ...works.splice(0, 1 + size), 'cot', 'stable', ...(size ? (['house', 'farm'] as const) : []), ...(size > 1 ? ([...works.splice(0, 1), 'house', 'cot', 'pen'] as const) : [])];
    for (const kind of wants) this.build(kind);
    this.prune();
    const beds = this.plots.reduce((n, p) => n + (BEDS[p.kind] ?? 0), 0), count = (ok: (k: HouseKind) => boolean) => this.plots.filter((p) => ok(p.kind)).length;
    if (beds < 7 || count((k) => k in BEDS) < 3 || count((k) => TRADE.has(k)) < 4 || !count((k) => k === 'farm' || k === 'field')) return null;
    for (const kind of this.some<HouseKind>(['stall', 'stall', 'grove', 'grove', 'stack', 'stack', 'garden', 'garden', 'stack', 'grove'])) this.build(kind);
    return this.finish(y);
  }
  /** The same things in another order. */
  private some<T>(list: T[]): T[] { for (let i = list.length - 1; i > 0; i--) { const j = this.r.int(0, i); [list[i], list[j]] = [list[j]!, list[i]!]; } return list; }

  private lay(p: Plot) {
    const [w, d] = extent(p);
    this.plots.push(p);
    for (let z = p.z; z < p.z + d; z++) for (let x = p.x; x < p.x + w; x++) this.taken[this.cell(x, z)] = 2;
  }
  /** The three blocks across a street at one step of it. */
  private *across(w: Way, s: number): Iterable<[number, number]> { const [x, z] = middle(w, s); for (let q = -1; q <= 1; q++) yield w.d & 1 ? [x, z + q] : [x + q, z]; }

  /** Lays a street as far as the ground allows, one step up or down at a time. */
  private street(x: number, z: number, d: number, want: number, y: number, least: number): Way | null {
    const { r } = this, off: number[] = [], ys: number[] = [], dx = DX[d]!, dz = DZ[d]!, px = Math.abs(dz), pz = Math.abs(dx);
    let a = 0, wait = r.int(3, 6), turned = -9, stepped = 0;
    for (let s = 0; s < want; s++) {
      if (--wait <= 0 && s > 4 && s - stepped > 1) { wait = r.int(3, 7); const to = clamp(a + (r.chance(0.5) ? 1 : -1), -5, 5); if (to !== a && r.chance(0.6)) { a = to; turned = s; } }
      const X = x + dx * s + px * a, Z = z + dz * s + pz * a;
      if (!this.inside(X, Z, 4)) break;
      const g = (this.high(X, Z) * 2 + this.high(X + px * 3, Z + pz * 3) + this.high(X - px * 3, Z - pz * 3) + this.high(X + dx * 5, Z + dz * 5)) / 5;
      if (g < SEA + 2.3 || Math.abs(g - y) > 3.6) break;
      // nothing in the way, and no other street right beside it
      if (s > 1) { let free = true; for (let q = -7; q <= 7 && free; q++) for (const on of [0, 5]) { const cx = X + dx * on + px * q, cz = Z + dz * on + pz * q; if (this.inside(cx, cz, -4) && this.taken[this.cell(cx, cz)] && (s > 7 || Math.abs(q) < 2)) free = false; } if (!free) break; }
      if (s > 1 && s - stepped > 1 && s - turned > 1 && Math.abs(g - y) > 0.8) { y += g > y ? 1 : -1; stepped = s; }
      off.push(a); ys.push(y);
    }
    while (ys.length > 2 && ys.at(-1) !== ys.at(-2)) { ys.pop(); off.pop(); } // it does not end on a step
    if (ys.length < least) return null;
    const w: Way = { x, z, d, off, ys };
    this.ways.push(w);
    for (let s = 0; s < ys.length; s++) for (const [X, Z] of this.across(w, s)) this.taken[this.cell(X, Z)] = 1;
    return w;
  }

  /** A street goes on for a few steps behind its last house, and where there is no house at all nobody ever walked. */
  private prune() {
    const need = new Map<Way, number>();
    for (const w of [...this.ways].reverse()) { // those that turn off come after the ones they turn off from
      let last = need.get(w) ?? 0;
      for (let s = 0; s < w.ys.length; s++) { const [x, z] = middle(w, s); if (s > last && this.plots.some((p) => p.kind !== 'square' && onPlot(p, x, z, 5))) last = s; }
      const from = this.forks.get(w);
      let keep = last > 4 ? Math.min(w.ys.length, last + this.r.int(2, 6)) : from ? 0 : Math.min(w.ys.length, 9);
      while (keep > 2 && w.ys[keep - 1] !== w.ys[keep - 2]) keep--;
      if (from && keep) need.set(from[0], Math.max(need.get(from[0]) ?? 0, from[1] + 2));
      for (let s = keep; s < w.ys.length; s++) for (const [x, z] of this.across(w, s)) this.taken[this.cell(x, z)] = 0;
      w.ys.length = w.off.length = keep;
    }
    for (let k = this.ways.length - 1; k >= 0; k--) if (this.ways[k]!.ys.length < 5) this.ways.splice(k, 1);
  }

  /** Finds the best free place for a house, somewhere along a street. */
  private build(kind: HouseKind) {
    if (kind === 'square') return;
    const { r } = this, [w0, w1, d0, d1, far] = SIZES[kind], w = r.int(w0, w1), d = r.int(d0, d1), seed = r.int(0, 1e9);
    let best: Slot | null = null, least = Infinity;
    for (const way of this.ways) for (const q of [1, -1]) for (let s = r.int(0, 1); s + (w >> 1) < way.ys.length; s += 2) {
      const cost0 = r.next() * 14, slot = this.slot(kind, way, q, s, w, d);
      if (!slot) continue;
      const [W, D] = slot.f & 1 ? [d, w] : [w, d], cost = Math.abs(span(slot.x + W / 2 - this.x, slot.z + D / 2 - this.z) - far) + cost0;
      if (cost < least && this.level(slot, W, D) && this.empty(slot.x, slot.z, W, D)) { best = slot; least = cost; }
    }
    if (best) this.lay({ kind, x: best.x, y: best.y, z: best.z, w, d, f: best.f, seed });
  }
  /** A place beside a street, with the front towards it, two blocks away. */
  private slot(kind: HouseKind, way: Way, q: number, s: number, w: number, d: number): Slot | null {
    const n = way.ys.length, along = way.d & 1, sign = DX[way.d]! + DZ[way.d]!;
    let out = -99;
    for (let k = s; k < s + w; k++) out = Math.max(out, q * way.off[Math.min(n - 1, k)]!);
    const edge = (along ? way.z : way.x) + q * (out + 4), f = along ? (q > 0 ? 2 : 0) : q > 0 ? 3 : 1, from = (along ? way.x : way.z) + sign * s, lo = sign > 0 ? from : from - w + 1, side = q > 0 ? edge : edge - d + 1;
    const at = { x: along ? lo : side, z: along ? side : lo, f }, door = spot({ kind, ...at, y: 0, w, d, seed: 0 }, LOOSE.has(kind) ? w >> 1 : entry({ kind, w }), d - 1), k = ((along ? door[0] : door[1]) - (along ? way.x : way.z)) * sign, y = way.ys[Math.min(n - 1, k)]!;
    // nobody has a step right before their door
    return LOOSE.has(kind) || (way.ys[k - 1] === y && way.ys[k + 1] === y) ? { ...at, y } : null;
  }
  /** Would one have to dig too deep there, or heap up too much? */
  private level({ x, y, z }: Slot, w: number, d: number): boolean { for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) { const h = this.high(x + (w * i) / 2, z + (d * j) / 2); if (h < SEA + 1.9 || Math.abs(h - y) > 3.4) return false; } return true; }

  /** Lamps along the streets, and what has to be level. */
  private finish(y: number): Townplan {
    const { r, plots, ways } = this, lamps: Townplan['lamps'] = [];
    /** Would one bump into it on the way out of a house, or would it stand below the eaves? */
    const doorway = (x: number, z: number) => plots.some((p) => p.kind !== 'square' && ((!OPEN.has(p.kind) && onPlot(p, x, z, 1)) || (!LOOSE.has(p.kind) && [1, 2, 3].some((by) => { const [a, b] = front(p, by); return Math.abs(a - x) + Math.abs(b - z) < 2; }))));
    for (const w of ways) {
      let q = r.chance(0.5) ? 1 : -1;
      for (let s = r.int(3, 6); s < w.ys.length; s += r.int(8, 11)) {
        const [cx, cz] = middle(w, s);
        for (const e of [q, -q]) {
          const x = cx + (w.d & 1 ? 0 : e * 2), z = cz + (w.d & 1 ? e * 2 : 0);
          if (!this.taken[this.cell(x, z)] && !doorway(x, z) && !plots.some((p) => p.y < w.ys[s]! && onPlot(p, x, z, 1)) && !lamps.some((l) => span(l[0] - x, l[2] - z) < 7)) { lamps.push([x, w.ys[s]!, z]); break; }
        }
        q = -q;
      }
    }
    // streets first, piece by piece where they are straight and level; whatever is built on comes later and has the last word
    const pads: Pad[] = [], add = (y: number, cells: Iterable<readonly [number, number]>) => { const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }; for (const [x, z] of cells) { b.x0 = Math.min(b.x0, x); b.z0 = Math.min(b.z0, z); b.x1 = Math.max(b.x1, x); b.z1 = Math.max(b.z1, z); } pads.push({ ...b, y }); };
    for (const w of ways) for (let s = 0; s < w.ys.length;) { let e = s; while (e + 1 < w.ys.length && w.ys[e + 1] === w.ys[s] && w.off[e + 1] === w.off[s]) e++; add(w.ys[s]!, [...this.across(w, s), ...this.across(w, e)]); s = e + 1; }
    for (const p of plots) if (!LOOSE.has(p.kind) && p.kind !== 'square') { const u = entry(p); add(p.y, [spot(p, u - 1, p.d), spot(p, u + 1, p.d + 1)]); }
    for (const p of plots) { const [w, d] = extent(p); pads.push({ x0: p.x, z0: p.z, x1: p.x + w - 1, z1: p.z + d - 1, y: p.y }); }
    for (const [x, h, z] of lamps) pads.push({ x0: x, z0: z, x1: x, z1: z, y: h });
    const [bx, bz] = spot(plots[0]!, HALF, HALF + 5);
    return { y, bell: [bx, y, bz], plots, ways, lamps, pads };
  }
}
