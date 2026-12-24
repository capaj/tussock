import { Rng, clamp, hash3, lerp, smoothstep } from '../../core/math.ts';
import { Biome, SEA, newColumn, type BiomeId, type Column } from './biomes.ts';

/** The land is divided into squares of this size, and in each of them there is room for one village: 17 chunks, so that no chunk lies in two. */
export const REGION = 544;
/** How far a village reaches from its middle at most. */
export const SPAN = 84;
/** The ground of a village is looked at every so many blocks. */
const STEP = 4, N = (2 * SPAN) / STEP + 1;
/** Over how many blocks the ground of a house or a street runs out into the land around it, and how far trees keep away. */
const RUN = 6, CLEAR = 8;
/** Side of the squares that know which houses and streets are near. */
const BIN = 8;

/** Everything that stands in a village. The `square` is the middle of it. */
export type HouseKind =
  | 'square' | 'cot' | 'house' | 'hall' // where people meet and sleep
  | 'smithy' | 'library' | 'mapper' | 'mason' | 'weaver' | 'butcher' | 'tanner' | 'fletcher' | 'chapel' | 'fisher' // where they work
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
/** A street: it runs straight along one axis and swerves a little on the way. */
export interface Way {
  x: number; z: number; dx: number; dz: number;
  /** Sideways, and how high the ground is, for each step. */
  off: Int8Array; h: Float32Array;
  /** The street it turns off from, -1 = the square, and after how many steps. */
  from: number; at: number;
}
export interface Lamp { x: number; /** The street beside it. */ y: number; z: number }

export interface Village {
  i: number; j: number; seed: number;
  /** The middle, where people meet. */
  x: number; y: number; z: number;
  biome: BiomeId;
  name: string;
  /** Nobody has lived here for a long time. */
  lost: boolean;
  plots: Plot[]; ways: Way[]; lamps: Lamp[];
  x0: number; z0: number; x1: number; z1: number;
  /** For each square of `BIN` blocks: which plots and which streets are close. */
  bins: (readonly number[] | undefined)[]; across: number;
}

const HOMELIKE = new Set<number>([Biome.Meadow, Biome.Birchwood, Biome.Blossom, Biome.Broadleaf, Biome.Maple, Biome.Taiga, Biome.Snowfield, Biome.Dunes, Biome.Canyon]);
/** Smallest and largest width and depth, how far from the street it stands, and how far from the middle of the village it would like to be. */
const SIZES: Record<Exclude<HouseKind, 'square'>, readonly [w0: number, w1: number, d0: number, d1: number, back: number, far: number]> = {
  cot: [7, 7, 7, 8, 2, 34], house: [8, 9, 8, 9, 2, 28], hall: [11, 12, 9, 9, 2, 22],
  smithy: [11, 11, 8, 8, 2, 20], library: [9, 9, 10, 10, 2, 20], mapper: [8, 8, 8, 8, 2, 26], mason: [10, 10, 8, 8, 2, 28], weaver: [12, 12, 8, 8, 2, 32], butcher: [12, 12, 8, 8, 2, 30],
  tanner: [10, 10, 8, 8, 2, 34], fletcher: [8, 8, 8, 8, 2, 28], chapel: [9, 9, 13, 13, 2, 18], fisher: [10, 10, 8, 8, 2, 40],
  farm: [9, 9, 9, 11, 2, 42], field: [13, 13, 9, 11, 2, 48], pen: [9, 11, 8, 10, 2, 44], stable: [11, 11, 9, 9, 2, 36], stall: [5, 5, 4, 4, 2, 14], grove: [5, 5, 5, 5, 2, 26], stack: [4, 4, 3, 3, 2, 34], garden: [6, 7, 5, 6, 2, 26],
};
export const extent = (p: Plot): [number, number] => (p.f & 1 ? [p.d, p.w] : [p.w, p.d]);
/** Is this place on the plot, or as close to it as `by` blocks? */
export const onPlot = (p: Plot, x: number, z: number, by = 0): boolean => { const [w, d] = extent(p); return x >= p.x - by && z >= p.z - by && x < p.x + w + by && z < p.z + d + by; };

const FIRST = ['Hazel', 'Amber', 'Willow', 'Thorn', 'Stone', 'Mill', 'Raven', 'Fern', 'Oak', 'Ash', 'Elder', 'Moss', 'Barley', 'Honey', 'Fox', 'Heron', 'Lark', 'Rowan', 'Wool', 'Candle', 'Kettle', 'Copper', 'Bramble', 'Clover', 'Otter', 'Plum', 'Quill', 'Rush', 'Swallow', 'Tallow', 'Apple', 'Badger'];
const COLD = ['Frost', 'Winter', 'Pine', 'Snow', 'Wolf', 'Fir', 'Sled', 'Owl', 'Ember', 'Birch', 'Hail', 'North', 'Sleet', 'Bear', 'Juniper', 'Marten', 'Rime', 'Hearth', 'Grey', 'Lynx'], DRY = ['Sun', 'Dust', 'Palm', 'Camel', 'Ochre', 'Salt', 'Mirage', 'Clay', 'Scarab', 'Saffron', 'Dune', 'Lizard', 'Sand', 'Cinnamon', 'Fig', 'Date', 'Topaz', 'Vulture', 'Agate', 'Jasper'];
const LAST = ['wick', 'stead', 'ham', 'by', 'dale', 'field', 'cross', 'well', 'bury', 'gate', 'thorpe', 'ton', 'market', 'rest', 'green', 'holt', 'worth', 'ley', 'den', 'croft', 'stow', 'haven', 'watch', 'garth'];
/** What people call the place they live in. From square to square the names take turns: the next village that is called the same is more than twenty squares away. */
function called(i: number, j: number, seed: number, biome: number): string {
  const first = biome === Biome.Taiga || biome === Biome.Snowfield ? COLD : biome === Biome.Dunes || biome === Biome.Canyon ? DRY : FIRST, all = first.length * LAST.length, n = ((((i + j * 23) * 331 + (seed % all)) % all) + all) % all;
  const a = first[n % first.length]!, b = LAST[Math.floor(n / first.length)]!;
  return a + b.slice(a.endsWith(b.slice(0, 2)) ? 2 : a.endsWith(b[0]!) ? 1 : 0); // Duston and Hearthorpe
}

const c: Column = newColumn();
/** Dice that belong to a square. `hash3` says the same for a place and for the one straight across the origin of the world: counted from far away in a corner, no square has such a twin. */
const throws = (i: number, k: number, j: number, seed: number) => hash3(i + 5000, k, j + 9000, seed);
/** Of how many villages one was given up long ago. */
const LOST = 34;

/** The villages of a world. Where they are and what belongs to them follows from nothing but the seed and the land as it is without them. */
export class Villages {
  private readonly raw: (x: number, z: number, out: Column) => Column;
  private readonly seed: number;
  private readonly bare: ReadonlySet<string>;
  private readonly known = new Map<number, Village | null>();
  private li = NaN;
  private lj = NaN;
  private last: Village | null = null;

  /** `bare`: squares in which there never was a village, because people had already been there when villages came into the world. */
  constructor(raw: (x: number, z: number, out: Column) => Column, seed: number, bare = '') { this.raw = raw; this.seed = seed; this.bare = new Set(bare.split(' ').filter(Boolean)); }

  /** The village of a square, if there is one. */
  of(i: number, j: number): Village | null {
    if (i === this.li && j === this.lj) return this.last;
    const key = (i + 32768) * 65536 + (j + 32768);
    let v = this.known.get(key);
    if (v === undefined) {
      v = this.bare.has(`${i},${j}`) || !(throws(i, 88, j, this.seed) & 3) ? null : this.found(i, j); // one square in four is left to the animals
      if (this.known.size > 3000) this.known.clear();
      this.known.set(key, v);
    }
    this.li = i; this.lj = j; this.last = v;
    return v;
  }
  /** The village a place belongs to, or one that is not further away than `by` blocks. */
  at(x: number, z: number, by = 0): Village | null {
    for (let j = Math.floor((z - by) / REGION); j <= Math.floor((z + by) / REGION); j++) for (let i = Math.floor((x - by) / REGION); i <= Math.floor((x + by) / REGION); i++) {
      const v = this.of(i, j);
      if (v && x >= v.x0 - by && z >= v.z0 - by && x < v.x1 + by && z < v.z1 + by) return v;
    }
    return null;
  }
  /** All villages of which some part lies in this rectangle. */
  within(x0: number, z0: number, x1: number, z1: number): Village[] {
    const out: Village[] = [];
    for (let j = Math.floor(z0 / REGION); j <= Math.floor(z1 / REGION); j++) for (let i = Math.floor(x0 / REGION); i <= Math.floor(x1 / REGION); i++) {
      const v = this.of(i, j);
      if (v && v.x0 <= x1 && v.x1 > x0 && v.z0 <= z1 && v.z1 > z0) out.push(v);
    }
    return out;
  }
  /** The same for a rectangle that is too small for two of them. */
  touching(x0: number, z0: number, x1: number, z1: number): Village | null { return this.within(x0, z0, x1, z1)[0] ?? null; }

  /** For a world that is older than its villages: names the squares whose village would stand in the way of what people have seen or built already. `trodden`: keys of the pieces of land they have been to. */
  spared(trodden: Iterable<number>): string {
    const out = new Set<string>();
    for (const k of trodden) {
      const x = (Math.floor(k / 65536) - 32768) * 32, z = ((k % 65536) - 32768) * 32;
      for (const [a, b] of [[-32, -32], [63, -32], [-32, 63], [63, 63]] as const) {
        const i = Math.floor((x + a) / REGION), j = Math.floor((z + b) / REGION), id = `${i},${j}`;
        if (out.has(id)) continue;
        const v = this.of(i, j);
        if (v && v.x0 < x + 64 && v.x1 > x - 32 && v.z0 < z + 64 && v.z1 > z - 32) out.add(id);
      }
    }
    return [...out].join(' ');
  }

  /** Levels the ground under houses and streets, and keeps trees away from them. */
  shape(x: number, z: number, out: Column): Column {
    const v = this.of(Math.floor(x / REGION), Math.floor(z / REGION));
    if (!v || x < v.x0 || z < v.z0 || x >= v.x1 || z >= v.z1) return out;
    const list = v.bins[Math.floor((z - v.z0) / BIN) * v.across + Math.floor((x - v.x0) / BIN)];
    if (!list) return out;
    let sum = 0, all = 0, most = 0, near = CLEAR;
    for (const k of list) {
      let d: number, h: number;
      if (k >= 0) {
        const p = v.plots[k]!, side = p.f & 1, dx = Math.max(p.x - 1 - x, x - p.x - 1 - (side ? p.d : p.w), 0), dz = Math.max(p.z - 1 - z, z - p.z - 1 - (side ? p.w : p.d), 0);
        d = Math.sqrt(dx * dx + dz * dz); h = p.y - 0.5;
      } else {
        const w = v.ways[-1 - k]!, n = w.h.length - 1, along = w.dx ? (x - w.x - 0.5) * w.dx : (z - w.z - 0.5) * w.dz, s = clamp(along, 0, n), q = Math.min(n - 1, Math.floor(s));
        const aside = Math.max(0, Math.abs((w.dx ? z - w.z : x - w.x) - 0.5 - w.off[Math.round(s)]!) - 2), over = Math.abs(along - s);
        d = Math.sqrt(aside * aside + over * over); h = lerp(w.h[q]!, w.h[q + 1]!, s - q) - 0.5;
      }
      if (d >= CLEAR) continue;
      if (d < near) near = d;
      const f = 1 - smoothstep(0, RUN, d);
      if (f <= 0) continue;
      const u = f / (1.0005 - f);
      sum += u * h; all += u;
      if (f > most) most = f;
    }
    if (near >= CLEAR) return out;
    if (all) out.h = lerp(out.h, sum / all, most);
    out.forest = -1;
    out.crag *= smoothstep(1, CLEAR, near);
    if (out.bed < 0.021) out.bed = 0.021; // tunnels keep away from the ground on which people live
    return out;
  }

  /** Looks for a good place, and lays the village out there. */
  private found(i: number, j: number): Village | null {
    const seed = throws(i, 4711, j, this.seed), r = new Rng(seed);
    let plans = 0;
    for (let k = 0; k < 30 && plans < 4; k++) {
      const x = i * REGION + r.int(SPAN + 2, REGION - SPAN - 3), z = j * REGION + r.int(SPAN + 2, REGION - SPAN - 3);
      if (!this.fair(x, z)) continue;
      plans++;
      const v = new Plan(this.raw, new Rng(throws(i, k, j, seed)), x, z).made;
      if (v) return { ...v, i, j, seed, name: called(i, j, this.seed, v.biome), lost: seed % LOST === 0 };
    }
    return null;
  }
  /** Dry, fairly level, and somewhere people like to live. */
  private fair(x: number, z: number): boolean {
    const { raw } = this;
    raw(x, z, c);
    const h = c.h;
    if (!HOMELIKE.has(c.biome) || h < SEA + 2.5 || h > 108 || c.bed > 0.02 || c.crag > 0.4 || c.mountain > 0.6) return false;
    for (const [far, steep, bad] of [[11, 3.2, 1], [28, 6.5, 2], [50, 11, 4]] as const) {
      let n = 0;
      for (let k = 0; k < 8; k++) { const a = (k + (far & 1) * 0.5) * 0.7854; raw(x + Math.cos(a) * far, z + Math.sin(a) * far, c); if (c.h < SEA + 1.5 || Math.abs(c.h - h) > steep || !HOMELIKE.has(c.biome)) n++; }
      if (n > bad) return false;
    }
    return true;
  }
}

/** Everybody has to come to the same village, whatever they compute it with: no function in here whose last digit is up to the browser, and no sorting by dice. */
const span = (a: number, b: number) => Math.sqrt(a * a + b * b);

type Drawn = Omit<Village, 'i' | 'j' | 'seed' | 'name' | 'lost'>;
interface Slot { x: number; z: number; f: number; y: number }

/** Somebody who thinks about where everything could go. */
class Plan {
  readonly made: Drawn | null;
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

  constructor(raw: (x: number, z: number, out: Column) => Column, r: Rng, x: number, z: number) {
    this.r = r; this.x = x; this.z = z;
    const biome = raw(x, z, c).biome;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this.ground[j * N + i] = raw(x - SPAN + i * STEP, z - SPAN + j * STEP, c).h;
    this.made = this.draw(biome);
  }

  /** How high the ground is by nature. */
  private high(x: number, z: number): number {
    const u = clamp((x - this.x + SPAN) / STEP, 0, N - 1.001), w = clamp((z - this.z + SPAN) / STEP, 0, N - 1.001), i = Math.floor(u), j = Math.floor(w), g = this.ground, k = j * N + i;
    return lerp(lerp(g[k]!, g[k + 1]!, u - i), lerp(g[k + N]!, g[k + N + 1]!, u - i), w - j);
  }
  private cell(x: number, z: number) { return (z - this.z + SPAN) * 2 * SPAN + (x - this.x + SPAN); }
  private inside(x: number, z: number, by = 4) { return Math.abs(x - this.x) < SPAN - by && Math.abs(z - this.z) < SPAN - by; }
  /** Room for a house: three blocks from the next one, and at least one from every street. */
  private empty(x0: number, z0: number, w: number, d: number): boolean {
    if (!this.inside(x0 - 3, z0 - 3) || !this.inside(x0 + w + 2, z0 + d + 2)) return false;
    for (let z = z0 - 3; z < z0 + d + 3; z++) for (let x = x0 - 3; x < x0 + w + 3; x++) { const q = this.taken[this.cell(x, z)]!; if (q === 2 || (q && x >= x0 - 1 && z >= z0 - 1 && x <= x0 + w && z <= z0 + d)) return false; }
    return true;
  }

  private draw(biome: BiomeId): Drawn | null {
    const { r, x, z } = this;
    // the square in the middle, and streets that run out from it
    let mean = 0;
    for (let k = 0; k < 9; k++) mean += this.high(x + ((k % 3) - 1) * 6, z + (Math.floor(k / 3) - 1) * 6) / 9;
    const y = Math.round(mean);
    this.lay({ kind: 'square', x: x - 7, y, z: z - 7, w: 15, d: 15, f: r.int(0, 3), seed: r.int(0, 1e9) });
    const arms = r.chance(0.6) ? 4 : 3;
    for (const [dx, dz] of this.some<[number, number]>([[1, 0], [-1, 0], [0, 1], [0, -1]])) if (this.ways.length < arms) { const a = r.int(-3, 3); this.street(x + dx * 8 + (dz ? a : 0), z + dz * 8 + (dx ? a : 0), dx, dz, r.int(38, 66), y, 16); }
    if (this.ways.length < 2) return null;
    // lanes that turn off, far enough from each other for two rows of houses
    for (const w of [...this.ways]) for (let s = r.int(17, 24); s < w.h.length - 5; s += r.int(24, 32)) for (const q of r.chance(0.5) ? [1, -1] : [-1, 1]) {
      if (!r.chance(0.62)) continue;
      const [cx, cz] = middle(w, s), dx = w.dx ? 0 : q, dz = w.dx ? q : 0;
      const lane = this.street(cx + dx * 2, cz + dz * 2, dx, dz, r.int(18, 36), w.h[s]!, 13);
      if (lane) this.forks.set(lane, [w, s]);
    }
    // what a village cannot do without comes first, then whatever there is still room for
    const works = this.some<HouseKind>(['smithy', 'library', 'butcher', 'fletcher', 'chapel', 'weaver', 'mason', 'tanner', 'mapper', 'fisher']), wet = this.wet(), size = r.int(0, 2);
    const wants: HouseKind[] = ['hall', works.splice(works.indexOf('smithy'), 1)[0]!, 'farm', 'house', ...works.splice(0, 2), 'house', 'pen', works.splice(0, 1)[0]!, 'cot', 'field', ...works.splice(0, 1 + size), 'cot', 'stable', ...(size ? (['hall', 'farm'] as const) : []), ...(size > 1 ? ([works.splice(0, 1)[0]!, 'house', 'cot', 'pen'] as const) : [])];
    if (!wet && wants.includes('fisher')) wants.splice(wants.indexOf('fisher'), 1, ...works.filter((q) => q !== 'fisher').slice(0, 1));
    for (const kind of wants) this.build(kind);
    this.prune();
    const beds = this.plots.reduce((n, p) => n + (BEDS[p.kind] ?? 0), 0), jobs = this.plots.filter((p) => TRADE.has(p.kind)).length;
    if (beds < 6 || jobs < 4) return null;
    for (const kind of this.some<HouseKind>(['stall', 'stall', 'grove', 'grove', 'stack', 'stack', 'garden', 'garden', 'stack', 'grove'])) this.build(kind);
    return this.finish(biome, y);
  }
  /** The same things in another order. */
  private some<T>(list: T[]): T[] { for (let i = list.length - 1; i > 0; i--) { const j = this.r.int(0, i); [list[i], list[j]] = [list[j]!, list[i]!]; } return list; }
  /** Is there any water close to the village? */
  private wet(): boolean { let n = 0; for (const h of this.ground) if (h < SEA - 1) n++; return n > 12; }

  private lay(p: Plot) {
    const [w, d] = extent(p);
    this.plots.push(p);
    for (let z = p.z; z < p.z + d; z++) for (let x = p.x; x < p.x + w; x++) this.taken[this.cell(x, z)] = 2;
  }

  /** Lays a street as far as the ground allows. It follows the land, but never so steeply that people would have to climb. */
  private street(x: number, z: number, dx: number, dz: number, want: number, h: number, least: number): Way | null {
    const { r } = this, off: number[] = [], hs: number[] = [];
    let a = 0, wait = r.int(3, 6);
    for (let s = 0; s < want; s++) {
      if (--wait <= 0) { wait = r.int(3, 7); if (s > 4 && r.chance(0.6)) a = clamp(a + (r.chance(0.5) ? 1 : -1), -5, 5); }
      const px = x + dx * s + (dz ? a : 0), pz = z + dz * s + (dx ? a : 0);
      if (!this.inside(px, pz, 8)) break;
      const g = (this.high(px, pz) * 2 + this.high(px + dz * 3, pz + dx * 3) + this.high(px - dz * 3, pz - dx * 3) + this.high(px + dx * 5, pz + dz * 5)) / 5;
      if (g < SEA + 1.8 || Math.abs(g - h) > 3.6) break;
      // nothing in the way, and no other street right beside it
      if (s > 1) { let free = true; for (let q = -7; q <= 7 && free; q++) for (const on of [0, 5]) if (this.taken[this.cell(px + dx * on + dz * q, pz + dz * on + dx * q)] && (s > 7 || Math.abs(q) < 2)) free = false; if (!free) break; }
      h += clamp(g - h, -0.3, 0.3);
      off.push(a); hs.push(h);
    }
    if (hs.length < least) return null;
    // a second look takes the bumps out
    const soft = Float32Array.from(hs, (_, s) => { let t = 0, n = 0; for (let k = Math.max(0, s - 3); k <= Math.min(hs.length - 1, s + 3); k++) { t += hs[k]!; n++; } return s < 3 ? hs[s]! : t / n; });
    const w: Way = { x, z, dx, dz, off: Int8Array.from(off), h: soft, from: -1, at: 0 };
    this.ways.push(w);
    for (let s = 0; s < soft.length; s++) { const [cx, cz] = middle(w, s); for (let q = -1; q <= 1; q++) this.taken[this.cell(cx + dz * q, cz + dx * q)] = 1; }
    return w;
  }

  /** A street goes on for a few steps behind its last house, and where there is no house at all nobody ever walked. */
  private prune() {
    const need = new Map<Way, number>();
    for (const w of [...this.ways].reverse()) { // those that turn off come after the ones they turn off from
      let last = need.get(w) ?? 0;
      for (let s = 0; s < w.h.length; s++) { const [x, z] = middle(w, s); if (s > last && this.plots.some((p) => p.kind !== 'square' && onPlot(p, x, z, 5))) last = s; }
      const from = this.forks.get(w), keep = last > 4 ? Math.min(w.h.length, last + this.r.int(2, 6)) : from ? 0 : Math.min(w.h.length, 9);
      if (from && keep) need.set(from[0], Math.max(need.get(from[0]) ?? 0, from[1] + 1));
      for (let s = keep; s < w.h.length; s++) { const [x, z] = middle(w, s); for (let q = -1; q <= 1; q++) this.taken[this.cell(x + w.dz * q, z + w.dx * q)] = 0; }
      w.h = w.h.slice(0, keep); w.off = w.off.slice(0, keep);
    }
    for (let k = this.ways.length - 1; k >= 0; k--) if (this.ways[k]!.h.length < 5) this.ways.splice(k, 1);
    for (const w of this.ways) { const f = this.forks.get(w); if (f) { w.from = this.ways.indexOf(f[0]); w.at = f[1]; } }
  }

  /** Finds the best free place for a house, somewhere along a street. */
  private build(kind: HouseKind) {
    if (kind === 'square') return;
    const { r } = this, [w0, w1, d0, d1, back, far] = SIZES[kind], w = r.int(w0, w1), d = r.int(d0, d1), seed = r.int(0, 1e9);
    let best: Slot | null = null, least = Infinity;
    for (const way of this.ways) for (const q of [1, -1]) for (let s = r.int(0, 1); s + (w >> 1) < way.h.length; s += 2) {
      const slot = this.slot(way, q, s, w, d, back);
      if (!slot) continue;
      const [W, D] = slot.f & 1 ? [d, w] : [w, d], cost = Math.abs(span(slot.x + W / 2 - this.x, slot.z + D / 2 - this.z) - far) + r.next() * 14;
      if (cost < least && this.level(slot, W, D) && this.empty(slot.x, slot.z, W, D)) { best = slot; least = cost; }
    }
    if (best) this.lay({ kind, x: best.x, y: best.y, z: best.z, w, d, f: best.f, seed });
  }
  /** A place beside a street, with the front towards it. */
  private slot(way: Way, q: number, s: number, w: number, d: number, back: number): Slot | null {
    const n = way.h.length;
    let out = -99;
    for (let k = s; k < s + w; k++) out = Math.max(out, q * way.off[Math.min(n - 1, k)]!);
    const front = (way.dx ? way.z : way.x) + q * (out + 2 + back), f = way.dx ? (q > 0 ? 2 : 0) : q > 0 ? 3 : 1, along = way.dx ? way.x + way.dx * s : way.z + way.dz * s, sign = way.dx || way.dz;
    const lo = sign > 0 ? along : along - w + 1, side = q > 0 ? front : front - d + 1;
    return { x: way.dx ? lo : side, z: way.dx ? side : lo, f, y: Math.ceil(way.h[Math.min(n - 1, s + (w >> 1))]! - 0.5) };
  }
  /** Would one have to dig too deep there, or heap up too much? */
  private level({ x, y, z }: Slot, w: number, d: number): boolean { for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) { const h = this.high(x + (w * i) / 2, z + (d * j) / 2); if (h < SEA + 1.4 || Math.abs(h - y + 0.5) > 3.4) return false; } return true; }

  /** Lamps along the streets, the outline of it all, and who is close to what. */
  private finish(biome: BiomeId, y: number): Drawn {
    const { r, plots, ways } = this, lamps: Lamp[] = [];
    /** Would one bump into it on the way out of a house? */
    const doorway = (px: number, pz: number) => plots.some((p) => p.kind !== 'square' && [1, 2, 3, 4].some((by) => { const [a, b] = front(p, by); return Math.abs(a - px) + Math.abs(b - pz) < 2; }));
    for (const w of ways) { let q = r.chance(0.5) ? 1 : -1; for (let s = r.int(4, 7); s < w.h.length; s += r.int(9, 12)) { const [cx, cz] = middle(w, s); for (const e of [q, -q]) { const px = cx + w.dz * e * 2, pz = cz + w.dx * e * 2; if (!this.taken[this.cell(px, pz)] && !doorway(px, pz) && !lamps.some((l) => span(l.x - px, l.z - pz) < 7)) { lamps.push({ x: px, y: Math.ceil(w.h[s]!), z: pz }); break; } } q = -q; } }
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const boxes = [...plots.map((p) => { const [w, d] = extent(p); return [p.x, p.z, p.x + w, p.z + d] as const; }), ...ways.map((w) => { const all = Array.from(w.off, (_, s) => middle(w, s)); return [Math.min(...all.map((a) => a[0])) - 2, Math.min(...all.map((a) => a[1])) - 2, Math.max(...all.map((a) => a[0])) + 3, Math.max(...all.map((a) => a[1])) + 3] as const; })];
    for (const [a, b, e, g] of boxes) { x0 = Math.min(x0, a); z0 = Math.min(z0, b); x1 = Math.max(x1, e); z1 = Math.max(z1, g); }
    const by = CLEAR + 2;
    x0 -= by; z0 -= by; x1 += by; z1 += by;
    const across = Math.ceil((x1 - x0) / BIN), down = Math.ceil((z1 - z0) / BIN), bins: (number[] | undefined)[] = Array(across * down).fill(undefined);
    boxes.forEach(([a, b, e, g], n) => {
      const k = n < plots.length ? n : plots.length - 1 - n;
      for (let j = Math.max(0, Math.floor((b - by - z0) / BIN)); j <= Math.min(down - 1, Math.floor((g + by - z0) / BIN)); j++) for (let i = Math.max(0, Math.floor((a - by - x0) / BIN)); i <= Math.min(across - 1, Math.floor((e + by - x0) / BIN)); i++) (bins[j * across + i] ??= []).push(k);
    });
    return { x: this.x, y, z: this.z, biome, plots, ways, lamps, x0, z0, x1, z1, bins, across };
  }
}

/** The middle of a street, so many steps from where it begins. */
export const middle = (w: Way, s: number): [x: number, z: number] => { const a = w.off[s]!; return [w.x + w.dx * s + (w.dz ? a : 0), w.z + w.dz * s + (w.dx ? a : 0)]; };
/** A place on a plot, seen from its front: u from the left to the right, v from the back to the front. */
export const spot = ({ x, z, w, d, f }: Plot, u: number, v: number): [x: number, z: number] => (f === 0 ? [x + u, z + v] : f === 2 ? [x + w - 1 - u, z + d - 1 - v] : f === 1 ? [x + v, z + w - 1 - u] : [x + d - 1 - v, z + u]);
/** Houses with a yard beside them have their door further to the left. */
const LEFT: Partial<Record<HouseKind, number>> = { smithy: 2, mason: 2, weaver: 3, butcher: 3, tanner: 3, fisher: 3 };
/** Where in its front one goes in. */
export const entry = (p: Plot): number => LEFT[p.kind] ?? p.w >> 1;
/** A few steps before the door, where somebody comes from. */
export const front = (p: Plot, by = 2) => spot(p, entry(p), p.d - 1 + by);
/** The first free block above a street. */
const tread = (w: Way, s: number) => Math.floor(w.h[s]! + 0.5);
/** The step on a street that is closest to a place. */
export function kerb(v: Village, x: number, z: number): [way: number, step: number] {
  let best = Infinity, k = 0, step = 0;
  v.ways.forEach((w, i) => { for (let s = 0; s < w.h.length; s++) { const [a, b] = middle(w, s), d = (a - x) * (a - x) + (b - z) * (b - z); if (d < best) { best = d; k = i; step = s; } } });
  return [k, step];
}
/** A place on a street, `aside` from its middle. */
export function lane(v: Village, [k, s]: readonly [number, number], aside = 0): [x: number, y: number, z: number] { const w = v.ways[k]!, [x, z] = middle(w, s); return [x + (w.dz ? aside : 0), tread(w, s), z + (w.dx ? aside : 0)]; }
/** Back to the square: every street on the way there, and where one comes to it. */
function back(v: Village, [k, s]: readonly [number, number]): [number, number][] { const out: [number, number][] = [[k, s]]; for (let w = v.ways[k]!; w.from >= 0 && out.length < 9; w = v.ways[w.from]!) out.push([w.from, w.at]); return out; }
/**
 * The way from one place in a village to another for somebody who does not climb over fences: where to go next, no more than about `far`
 * blocks on. Null once it is best to go straight there. `aside`: on which side of the street they like to walk.
 */
export function onward(v: Village, x: number, z: number, tx: number, tz: number, aside = 0, far = 13): [x: number, y: number, z: number] | null {
  const house = (px: number, pz: number) => v.plots.find((p) => p.kind !== 'square' && onPlot(p, px, pz)), here = house(x, z), there = house(tx, tz);
  const a = here ? front(here) : [x, z] as const, b = there ? front(there) : [tx, tz] as const;
  if (here === there && here || span(a[0] - b[0], a[1] - b[1]) < 11) return null;
  const up = back(v, kerb(v, ...a)), down = back(v, kerb(v, ...b)), i = up.findIndex(([k]) => down.some((q) => q[0] === k)), j = i < 0 ? down.length : down.findIndex(([k]) => k === up[i]![0]);
  let last: [number, number] | null = null;
  /** Goes along a street, both ends included. False as soon as that is far enough. */
  const along = (k: number, s: number, to: number): boolean => {
    for (const by = to < s ? -1 : 1; ; s += by) {
      const [px, pz] = middle(v.ways[k]!, s), was = last;
      if (was && span(px - x, pz - z) > far) { const [qx, , qz] = lane(v, was); if (span(qx - x, qz - z) > 2.6) return false; }
      last = [k, s];
      if (s === to) return true;
    }
  };
  let on = true;
  for (let n = 0; on && n < (i < 0 ? up.length : i); n++) on = along(up[n]![0], up[n]![1], 0);
  if (on && i >= 0) on = along(up[i]![0], up[i]![1], down[j]![1]);
  for (let n = j - 1; on && n >= 0; n--) on = along(down[n]![0], 0, down[n]![1]);
  const to = lane(v, last!, aside);
  return on && span(to[0] - x, to[2] - z) < 3.2 ? null : to;
}
/** How many beds there are in the houses. */
export const BEDS: Partial<Record<HouseKind, number>> = { cot: 1, house: 2, hall: 4 };
/** Where somebody has work to do. */
export const TRADE = new Set<HouseKind>(['smithy', 'library', 'mapper', 'mason', 'weaver', 'butcher', 'tanner', 'fletcher', 'chapel', 'fisher', 'farm', 'field']);
