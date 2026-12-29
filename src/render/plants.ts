import * as THREE from 'three';
import { Rng, clamp, lerp, smoothstep } from '../core/math.ts';
import { CACTUS_RIBS, FLOWERS, bears, cropOf } from '../world/blocks.ts';

type V3 = [number, number, number];
type RGB = [number, number, number];

const add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mixc = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** How a vertex is coloured and animated by the shader. */
export const Part = { Fixed: 0, Turf: 1, Ear: 2, Berry: 3, Stalk: 4, Plume: 5, Glow: 6, Root: 7 } as const;

/** Collects the triangles of one plant. Colours are linear albedo. */
class Model {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];
  part = 0;
  /** Height at which the stalk being modelled ends when nothing grows on top of it. */
  cut = 0;
  /** Seen from some way off: a third of the small parts, which are larger instead, and nothing rounder than it has to be. */
  readonly coarse: boolean;
  /** When true, the caller handles coarse simplification itself and nothing is thinned or widened automatically. */
  exact = false;
  private readonly told = [0, 0, 0];
  constructor(coarse = false) { this.coarse = coarse; }
  /** Whether a part of this kind is left out. */
  private spare(kind: number) { return this.coarse && !this.exact && this.told[kind]!++ % 3 > 0; }
  vert(p: V3, n: V3, c: RGB, bend: number): number {
    this.pos.push(p[0], p[1], p[2], bend);
    this.nrm.push(n[0] * 127, n[1] * 127, n[2] * 127, this.cut * 127);
    this.col.push(Math.sqrt(clamp(c[0], 0, 1)) * 255, Math.sqrt(clamp(c[1], 0, 1)) * 255, Math.sqrt(clamp(c[2], 0, 1)) * 255, this.part);
    return this.pos.length / 4 - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  /** Tapered strip along a path. */
  ribbon(path: V3[], width: (t: number) => number, side: V3, color: (t: number) => RGB, bend = (p: V3) => p[1]) {
    if (this.spare(0)) return;
    if (this.coarse && !this.exact) { const w = width; width = (t) => w(t) * 2.1; path = ends(path); }
    let l = -1, r = -1;
    for (let i = 0; i < path.length; i++) {
      const t = i / (path.length - 1), p = path[i]!, tan = norm(add(path[Math.min(i + 1, path.length - 1)]!, path[Math.max(i - 1, 0)]!, -1)), n = norm(cross(side, tan)), w = width(t);
      const a = this.vert(add(p, side, -w), norm(add(n, side, -0.55)), color(t), bend(p)), b = this.vert(add(p, side, w), norm(add(n, side, 0.55)), color(t), bend(p));
      if (i) { this.tri(l, r, b); this.tri(l, b, a); }
      l = a;
      r = b;
    }
  }
  /** Pointed leaf, folded along its midrib. */
  leaf(base: V3, dir: V3, up: V3, len: number, wid: number, a: RGB, b: RGB, bend: number, fold = 0.25, wide = 0.42) {
    if (this.spare(1)) return;
    if (this.coarse && !this.exact) { wid *= 2; len *= 1.25; }
    const d = norm(dir), s = norm(cross(d, up)), n = norm(cross(s, d)), m = add(add(base, d, len * wide), n, -wid * fold), tip = add(add(base, d, len), n, -len * 0.08), mc = mixc(a, b, 0.45);
    const i0 = this.vert(base, n, a, bend), i1 = this.vert(add(m, s, -wid), norm(add(n, s, 0.5)), mc, bend), i2 = this.vert(add(m, s, wid), norm(add(n, s, -0.5)), mc, bend), i3 = this.vert(tip, n, b, bend);
    this.tri(i0, i2, i3);
    this.tri(i0, i3, i1);
  }
  /** Round petal: a fan that is wide at the outer end. */
  petal(base: V3, dir: V3, up: V3, len: number, wid: number, a: RGB, b: RGB, bend: number, cup = 0.2) {
    if (this.coarse && !this.exact) { this.leaf(base, dir, up, len, wid, a, b, bend, -cup, 0.66); return; }
    const d = norm(dir), s = norm(cross(d, up)), n = norm(cross(s, d));
    const pt = (t: number, w: number): V3 => add(add(add(base, d, len * t), s, wid * w), n, cup * len * t * t + Math.abs(w) * wid * cup);
    const c = this.vert(base, n, a, bend), ring: number[] = [];
    for (const [t, w] of [[0.38, -0.55], [0.72, -1], [0.95, -0.55], [1, 0], [0.95, 0.55], [0.72, 1], [0.38, 0.55]] as const) ring.push(this.vert(pt(t, w), norm(add(n, s, -w * 0.35)), mixc(a, b, t), bend));
    for (let i = 1; i < ring.length; i++) this.tri(c, ring[i]!, ring[i - 1]!);
  }
  tube(path: V3[], radius: (t: number) => number, sides: number, color: (t: number) => RGB, bend = (p: V3) => p[1]) {
    if (this.coarse && !this.exact) { path = ends(path); sides = 3; }
    let prev: number[] = [];
    for (let i = 0; i < path.length; i++) {
      const t = i / (path.length - 1), p = path[i]!, tan = norm(add(path[Math.min(i + 1, path.length - 1)]!, path[Math.max(i - 1, 0)]!, -1)), u = norm(cross(tan, Math.abs(tan[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(tan, u), ring: number[] = [];
      for (let k = 0; k <= sides; k++) { const a = (k / sides) * Math.PI * 2, n: V3 = add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)], v, Math.sin(a)); ring.push(this.vert(add(p, n, radius(t)), n, color(t), bend(p))); }
      if (i) for (let k = 0; k < sides; k++) { this.tri(prev[k]!, prev[k + 1]!, ring[k + 1]!); this.tri(prev[k]!, ring[k + 1]!, ring[k]!); }
      prev = ring;
    }
  }
  /** Surface of revolution around +y. */
  lathe(c: V3, prof: [r: number, y: number, col: RGB][], sides: number, bend: number) {
    if (this.coarse && !this.exact) sides = Math.min(sides, 6);
    let prev: number[] = [];
    prof.forEach(([r, y, col], i) => {
      const a = prof[Math.max(0, i - 1)]!, b = prof[Math.min(prof.length - 1, i + 1)]!, nr = b[1] - a[1], ny = -(b[0] - a[0]), ring: number[] = [];
      for (let k = 0; k <= sides; k++) { const q = (k / sides) * Math.PI * 2, x = Math.cos(q), z = Math.sin(q); ring.push(this.vert([c[0] + x * r, c[1] + y, c[2] + z * r], norm([x * nr, ny, z * nr]), col, bend)); }
      if (i) for (let k = 0; k < sides; k++) { this.tri(prev[k]!, ring[k + 1]!, prev[k + 1]!); this.tri(prev[k]!, ring[k]!, ring[k + 1]!); }
      prev = ring;
    });
  }
  ball(c: V3, r: number, col: RGB, bend: number) {
    if (this.spare(2)) return;
    if (this.coarse && !this.exact) r *= 1.6;
    const dirs: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]], i = dirs.map((d) => this.vert(add(c, d, r), d, col, bend));
    for (const [a, b, d] of [[0, 1, 2], [1, 3, 2], [3, 4, 2], [4, 0, 2], [1, 0, 5], [3, 1, 5], [4, 3, 5], [0, 4, 5]] as const) this.tri(i[a]!, i[b]!, i[d]!);
  }
  geometry() {
    return { pos: Float32Array.from(this.pos), nrm: Int8Array.from(this.nrm), col: Uint8Array.from(this.col), idx: Uint16Array.from(this.idx) };
  }
}
export type PlantMesh = ReturnType<Model['geometry']>;
/** A path with a single bend. */
const ends = (path: V3[]): V3[] => (path.length > 3 ? [path[0]!, path[path.length >> 1]!, path.at(-1)!] : path);

const arc = (x: number, z: number, h: number, dx: number, dz: number, n: number, droop = 0): V3[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [x + dx * t * t, h * (t - droop * t * t), z + dz * t * t]; });
const GREEN: RGB = [0.06, 0.15, 0.022], DARK: RGB = [0.028, 0.075, 0.012], STEM: RGB = [0.09, 0.17, 0.04];
const spread = (r: Rng, rad: number): [number, number] => { const a = r.next() * 6.283, d = Math.sqrt(r.next()) * rad; return [Math.cos(a) * d, Math.sin(a) * d]; };

function tallGrass(m: Model, r: Rng) {
  m.part = Part.Turf;
  for (let i = 0; i < 46; i++) {
    const [x, z] = spread(r, 0.44), a = r.next() * 6.283, h = 0.42 + r.next() * 0.42, l = h * (0.22 + r.next() * 0.5), v = 0.75 + r.next() * 0.5;
    m.ribbon(arc(x, z, h, Math.cos(a) * l, Math.sin(a) * l, 4, 0.16), (t) => 0.0085 * (1 - t * t * 0.96), [-Math.sin(a), 0, Math.cos(a)], (t) => { const k = v * lerp(0.34, 1.35, t); return [k * 0.72, k * 0.72, k * 0.62]; });
  }
  m.part = Part.Fixed;
  for (let i = 0; i < 9; i++) { // flowering stalks with loose, nodding panicles
    const [x, z] = spread(r, 0.36), a = r.next() * 6.283, h = 0.75 + r.next() * 0.26, l = 0.1 + r.next() * 0.14, path = arc(x, z, h, Math.cos(a) * l, Math.sin(a) * l, 4), s: V3 = [-Math.sin(a), 0, Math.cos(a)];
    m.ribbon(path, () => 0.0032, s, (t) => mixc([0.1, 0.16, 0.04], [0.42, 0.34, 0.15], t));
    for (let k = 0; k < 16; k++) { const t = 0.68 + (k / 16) * 0.33, q = (k * 2.4) % 6.283, p: V3 = [x + Math.cos(a) * l * t * t, h * t, z + Math.sin(a) * l * t * t]; m.leaf(p, [Math.cos(q) * 0.7, 0.75, Math.sin(q) * 0.7], [Math.cos(q), -0.6, Math.sin(q)], 0.034 - k * 0.0011, 0.0036, [0.34, 0.27, 0.11], [0.52, 0.40, 0.2], p[1]); }
  }
}

function dryGrass(m: Model, r: Rng) {
  for (let i = 0; i < 44; i++) {
    const [x, z] = spread(r, 0.22), a = Math.atan2(z, x) + (r.next() - 0.5) * 1.2, h = 0.3 + r.next() * 0.36, l = h * (0.45 + r.next() * 0.7), v = 0.7 + r.next() * 0.6;
    m.ribbon(arc(x, z, h, Math.cos(a) * l, Math.sin(a) * l, 3, 0.18), (t) => 0.007 * (1 - t * 0.94), [-Math.sin(a), 0, Math.cos(a)], (t) => mixc([0.13 * v, 0.095 * v, 0.03], [0.50 * v, 0.38 * v, 0.17 * v], t));
  }
}

function fern(m: Model, r: Rng) {
  const N = 10;
  for (let f = 0; f < N; f++) {
    const a = (f / N) * 6.283 + r.next() * 0.4, len = 0.42 + r.next() * 0.18, rise = 0.34 + r.next() * 0.26, dx = Math.cos(a), dz = Math.sin(a), side: V3 = [-dz, 0, dx], v = 0.8 + r.next() * 0.45;
    const at = (t: number): V3 => [dx * len * (0.08 + t * 0.92), 0.02 + rise * (1.9 * t - 1.35 * t * t), dz * len * (0.08 + t * 0.92)], dark: RGB = [DARK[0] * v, DARK[1] * v, DARK[2] * v], bright: RGB = [0.085 * v, 0.20 * v, 0.03 * v];
    m.ribbon([0, 0.25, 0.5, 0.75, 1].map(at), (t) => 0.005 * (1 - t * 0.8), side, () => [0.09, 0.10, 0.03]);
    for (let k = 0; k < 13; k++) { // leaflets shrink towards both ends of the frond
      const t = 0.14 + (k / 13) * 0.86, p = at(t), q = at(Math.min(1, t + 0.05)), fwd = norm(add(q, p, -1)), w = Math.sin(Math.PI * Math.pow(t, 0.72)) * 0.135 + 0.012;
      for (const s of [-1, 1]) m.leaf(p, add([side[0] * s, -0.12, side[2] * s], fwd, 0.55), [0, 1, 0], w, w * 0.17, dark, bright, p[1] * 0.8 + 0.02, 0.4, 0.3);
    }
  }
}

/** One block of a reed bed: thin culms, long arching leaves, and plumes that only show on the topmost block. */
function reed(m: Model, r: Rng) {
  for (let i = 0; i < 12; i++) {
    const [x, z] = spread(r, 0.4), rad = 0.0075 + r.next() * 0.0045, v = 0.8 + r.next() * 0.4, cut = 0.5 + r.next() * 0.48, lean = r.next() * 6.283;
    m.cut = cut;
    m.part = Part.Stalk;
    m.tube([0, 0.485, 0.5, 0.515, 1].map((y) => [x, y, z] as V3), (t) => rad * (Math.abs(t - 0.5) < 0.012 ? 1.5 : 1), 4, (t) => mixc([0.15 * v, 0.19 * v, 0.05], [0.21 * v, 0.27 * v, 0.075], (t * 2) % 1), () => 0);
    m.part = Part.Fixed;
    m.cut = 0;
    for (let k = 0; k < 3; k++) {
      const y = 0.06 + k * 0.28 + r.next() * 0.16, a = r.next() * 6.283, l = 0.34 + r.next() * 0.3, rise = 0.36 + r.next() * 0.26, fall = rise * (0.75 + r.next() * 0.5), dry = r.next() < 0.22;
      if (y > cut) continue;
      const p: V3[] = [0, 0.2, 0.45, 0.72, 1].map((t) => [x + Math.cos(a) * l * t, y + rise * t - fall * t * t, z + Math.sin(a) * l * t]);
      m.ribbon(p, (t) => 0.0155 * Math.pow(1 - t, 0.7) * (0.45 + 0.55 * Math.min(1, t * 4)), [-Math.sin(a), 0, Math.cos(a)], (t) => (dry ? mixc([0.24 * v, 0.19 * v, 0.08], [0.42 * v, 0.33 * v, 0.16], t) : mixc([0.055 * v, 0.125 * v, 0.026], [0.17 * v, 0.25 * v, 0.055], t)), (q) => Math.hypot(q[0] - x, q[2] - z) * 0.75);
    }
    m.part = Part.Plume;
    m.cut = cut;
    const dx = Math.cos(lean), dz = Math.sin(lean), at = (t: number): V3 => [x + dx * 0.13 * t * t, 1 + 0.34 * t - 0.05 * t * t, z + dz * 0.13 * t * t];
    m.ribbon([0, 0.35, 0.7, 1].map(at), (t) => 0.0035 * (1 - t * 0.6), [-dz, 0, dx], () => [0.3, 0.24, 0.12], (q) => (q[1] - 1) * 0.55);
    for (let k = 0; k < 15; k++) { // feathery side branches, longest near the bottom, all nodding the same way
      const t = 0.12 + (k / 15) * 0.88, q = k * 2.4 + lean, p = at(t), w = (0.105 - 0.075 * t) * (0.8 + r.next() * 0.4), u = 0.75 + r.next() * 0.5;
      m.leaf(p, [Math.cos(q) * 0.6 + dx * 0.55, 0.62, Math.sin(q) * 0.6 + dz * 0.55], [Math.cos(q), -0.5, Math.sin(q)], w, 0.0095, [0.24 * u, 0.15 * u, 0.115 * u], [0.55 * u, 0.44 * u, 0.33 * u], (p[1] - 1) * 0.55 + 0.03, 0.5, 0.55);
    }
    m.cut = 0;
  }
}

/** Spine clusters along the ribs of a cactus block and a few blossoms for its crown. */
function spines(m: Model, r: Rng) {
  for (let side = 0; side < 4; side++) for (const o of CACTUS_RIBS) for (let k = 0; k < 5; k++) {
    const s = (o + 1) / 16 - 0.5, y = 0.1 + k * 0.2 + (r.next() - 0.5) * 0.03, d = 0.377, c = [[1, 0], [0, 1], [-1, 0], [0, -1]][side]!, out: V3 = [c[0]!, 0, c[1]!], along: V3 = [-c[1]!, 0, c[0]!], p: V3 = [out[0] * d + along[0] * s, y + 0.01, out[2] * d + along[2] * s];
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * 6.283 + r.next() * 0.6, w = j ? 0.75 : 0.1, v = 0.75 + r.next() * 0.4;
      m.leaf(p, [out[0] + along[0] * Math.cos(a) * w, Math.sin(a) * w * 0.8 + 0.1, out[2] + along[2] * Math.cos(a) * w], [along[0] * Math.sin(a) + 0.01, 1, along[2] * Math.sin(a)], (j ? 0.075 : 0.115) * (0.8 + r.next() * 0.5), 0.0042, [0.46 * v, 0.33 * v, 0.16 * v], [0.80 * v, 0.68 * v, 0.45 * v], 0, 0, 0.2);
    }
  }
  m.part = Part.Plume;
  for (let k = 0; k < 3; k++) {
    const a = k * 2.2 + 0.6, c: V3 = [Math.cos(a) * 0.2, 1.0, Math.sin(a) * 0.2];
    m.tube([[c[0], 0.99, c[2]], [c[0], 1.045, c[2]]], () => 0.026, 6, () => [0.10, 0.16, 0.05], () => 0);
    for (let ring = 0; ring < 2; ring++) for (let j = 0; j < 9; j++) { const q = (j / 9) * 6.283 + ring * 0.35, up = ring ? 1.1 : 0.45; m.leaf([c[0], 1.04, c[2]], [Math.cos(q), up, Math.sin(q)], [0, 1, 0], ring ? 0.075 : 0.095, 0.017, [0.62, 0.10, 0.20], [0.85, 0.30, 0.42], 0, 0.25, 0.6); }
    m.ball([c[0], 1.062, c[2]], 0.016, [0.80, 0.55, 0.10], 0);
  }
}

function wheat(m: Model, r: Rng) {
  for (let i = 0; i < 34; i++) {
    const gx = (i % 6) / 6 + 0.08 + (r.next() - 0.5) * 0.1 - 0.5, gz = Math.floor(i / 6) / 6 + 0.08 + (r.next() - 0.5) * 0.1 - 0.5, a = r.next() * 6.283, h = 0.74 + r.next() * 0.16, l = 0.05 + r.next() * 0.1, path = arc(gx, gz, h, Math.cos(a) * l, Math.sin(a) * l, 3), v = 0.85 + r.next() * 0.3;
    m.part = Part.Stalk;
    m.ribbon(path, () => 0.0045, [-Math.sin(a), 0, Math.cos(a)], (t) => { const k = 0.8 * v * (0.5 + 0.5 * t); return [k, k, k]; });
    for (let k = 0; k < 2; k++) {
      const y = 0.18 + k * 0.24 + r.next() * 0.1, b = r.next() * 6.283, w = 0.16 + r.next() * 0.1;
      m.ribbon([0, 0.4, 0.7, 1].map((t) => [gx + Math.cos(b) * w * t, y + 0.16 * t - 0.2 * t * t, gz + Math.sin(b) * w * t] as V3), (t) => 0.0065 * (1 - t * 0.95), [-Math.sin(b), 0, Math.cos(b)], (t) => { const q = v * (0.6 + 0.4 * t); return [0.7 * q, 0.75 * q, 0.7 * q]; });
    }
    m.part = Part.Ear;
    const top = path[3]!, d = norm([Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35]);
    for (let k = 0; k < 8; k++) {
      const s = k % 2 ? 1 : -1, p = add(top, d, k * 0.0135 - 0.01), q: V3 = [-Math.sin(a) * s, 0, Math.cos(a) * s];
      m.leaf(p, add(d, q, 0.42), add(q, d, -0.2), 0.036, 0.0085, [0.42 * v, 0.29 * v, 0.10], [0.62 * v, 0.45 * v, 0.19], p[1], 0.7);
      if (k > 1) m.leaf(add(p, q, 0.006), add(d, q, 0.3), q, 0.10, 0.0012, [0.55, 0.42, 0.2], [0.72, 0.58, 0.32], p[1], 0);
    }
  }
}

/** Nine places in three rows, none of them quite where it should be. */
const rows = (r: Rng): [number, number][] => Array.from({ length: 9 }, (_, i) => [((i % 3) - 1) * 0.31 + (r.next() - 0.5) * 0.07, (Math.floor(i / 3) - 1) * 0.31 + (r.next() - 0.5) * 0.07]);
/** Feathery tops, and in the end the orange shoulders of the roots below them. */
function carrots(m: Model, r: Rng, stage: number) {
  const high = [0.12, 0.22, 0.35, 0.47][stage]!, fronds = [3, 4, 6, 7][stage]!;
  for (const [x, z] of rows(r)) {
    const k = 0.85 + r.next() * 0.3;
    m.part = Part.Fixed;
    if (stage === 3) m.lathe([x, 0, z], [[0.030, -0.02, [0.62, 0.17, 0.012]], [0.036, 0.022, [0.74, 0.215, 0.018]], [0.030, 0.045, [0.70, 0.22, 0.03]], [0.012, 0.052, [0.22, 0.20, 0.04]]], 8, 0);
    for (let f = 0; f < fronds; f++) {
      const a = (f / fronds) * 6.283 + r.next() * 0.7, h = high * k * (0.72 + r.next() * 0.35), l = h * (0.22 + r.next() * 0.35), d: V3 = [Math.cos(a), 0, Math.sin(a)], side: V3 = [-d[2], 0, d[0]], path = arc(x, z, h, d[0] * l, d[2] * l, 3, 0.12), v = 0.8 + r.next() * 0.45;
      m.ribbon(path, (t) => 0.0052 * (1 - t * 0.6), side, (t) => mixc([0.10 * v, 0.17 * v, 0.035], [0.12 * v, 0.27 * v, 0.04], t));
      const pairs = stage ? 4 : 2;
      for (let q = 0; q < pairs; q++) { const t = 0.42 + (q / pairs) * 0.55, p: V3 = [x + d[0] * l * t * t, h * (t - 0.12 * t * t), z + d[2] * l * t * t], w = h * 0.26 * (1.25 - t * 0.7); for (const s of [-1, 1]) m.leaf(p, [side[0] * s + d[0] * 0.7, 0.55, side[2] * s + d[2] * 0.7], [0, 1, 0], w, w * 0.2, [0.045 * v, 0.125 * v, 0.016], [0.10 * v, 0.26 * v, 0.03], p[1], 0.3); }
    }
  }
}
/** Bushes with broad leaves, which bloom before one digs them up. */
function potatoes(m: Model, r: Rng, stage: number) {
  const high = [0.11, 0.22, 0.38, 0.52][stage]!, stems = [3, 4, 5, 6][stage]!;
  for (const [x, z] of [[-0.25, -0.25], [0.25, -0.24], [-0.24, 0.26], [0.26, 0.24], [0.0, 0.0]] as const) for (let f = 0; f < stems; f++) {
    const a = (f / stems) * 6.283 + r.next() * 0.9, h = high * (0.75 + r.next() * 0.35), l = h * (0.25 + r.next() * 0.4), d: V3 = [Math.cos(a), 0, Math.sin(a)], side: V3 = [-d[2], 0, d[0]], v = 0.78 + r.next() * 0.45;
    m.part = Part.Fixed;
    m.ribbon(arc(x, z, h, d[0] * l, d[2] * l, 3, 0.05), (t) => 0.0075 * (1 - t * 0.5), side, (t) => mixc([0.10, 0.12, 0.05], [0.09 * v, 0.19 * v, 0.04], t));
    const n = [2, 4, 6, 7][stage]!, wide = 0.036 + high * 0.052;
    for (let q = 0; q < n; q++) { const t = n > 1 ? 0.35 + (q / (n - 1)) * 0.65 : 1, p: V3 = [x + d[0] * l * t * t, h * (t - 0.05 * t * t), z + d[2] * l * t * t], b = q === n - 1 ? a : a + (q % 2 ? 1.25 : -1.25) + (r.next() - 0.5) * 0.5; m.leaf(p, [Math.cos(b), 0.28 - r.next() * 0.35, Math.sin(b)], [0, 1, 0], wide * 2.3, wide, [0.030 * v, 0.085 * v, 0.014], [0.065 * v, 0.165 * v, 0.024], p[1], 0.35, 0.5); }
    if (stage === 3 && f % 3 === 0) { const c: V3 = [x + d[0] * l, h * 0.97, z + d[2] * l]; for (let q = 0; q < 5; q++) { const b = q * 1.2566 + a; m.leaf(c, [Math.cos(b), 0.55, Math.sin(b)], [0, 1, 0], 0.036, 0.016, [0.80, 0.74, 0.80], [0.62, 0.50, 0.72], c[1], -0.2, 0.6); } m.ball(add(c, [0, 0.014, 0]), 0.0075, [0.85, 0.52, 0.04], c[1]); }
  }
  m.part = Part.Fixed;
  if (stage === 3) for (let k = 0; k < 4; k++) { const [x, z] = spread(r, 0.4), s = 0.03 + r.next() * 0.014; m.lathe([x, 0, z], [[s * 0.9, -0.01, [0.33, 0.21, 0.09]], [s, 0.012, [0.42, 0.28, 0.13]], [s * 0.7, 0.03, [0.45, 0.31, 0.15]], [0.001, 0.036, [0.45, 0.31, 0.15]]], 7, 0); }
}
/** Dark leaves on red stalks, and in the end round red shoulders below them. */
function beetroots(m: Model, r: Rng, stage: number) {
  const high = [0.11, 0.20, 0.32, 0.43][stage]!, leaves = [3, 4, 5, 6][stage]!;
  for (const [x, z] of rows(r)) {
    m.part = Part.Berry;
    if (stage > 1) { const s = stage === 3 ? 0.062 : 0.032; m.lathe([x, 0, z], [[s * 0.9, -0.02, [0.20, 0.012, 0.045]], [s, s * 0.25, [0.27, 0.018, 0.062]], [s * 0.72, s * 0.72, [0.25, 0.02, 0.055]], [s * 0.2, s * 0.95, [0.20, 0.04, 0.05]]], 9, 0); }
    m.part = Part.Fixed;
    for (let f = 0; f < leaves; f++) {
      const a = (f / leaves) * 6.283 + r.next() * 0.6, h = high * (0.75 + r.next() * 0.35), l = h * (0.3 + r.next() * 0.4), d: V3 = [Math.cos(a), 0, Math.sin(a)], side: V3 = [-d[2], 0, d[0]], v = 0.8 + r.next() * 0.4, half: V3 = [x + d[0] * l * 0.34, h * 0.5, z + d[2] * l * 0.34];
      m.ribbon([[x, 0, z], [x + d[0] * l * 0.1, h * 0.26, z + d[2] * l * 0.1], half, [x + d[0] * l * 0.8, h * 0.85, z + d[2] * l * 0.8]], (t) => 0.0085 * (1 - t * 0.65), side, (t) => mixc([0.36, 0.012, 0.075], [0.42, 0.03, 0.09], t));
      m.leaf(half, [d[0] * 0.75, 1, d[2] * 0.75], [-d[0], 0.75, -d[2]], h * 0.68, h * 0.17, [0.075 * v, 0.055 * v, 0.022], [0.040 * v, 0.135 * v, 0.022], half[1] + 0.08, 0.3, 0.55);
    }
  }
}
/** Stalks with bulbs on them, which crowd the sand once they are grown. */
function wart(m: Model, r: Rng, stage: number) {
  const n = [6, 9, 12][stage]!, high = [0.13, 0.28, 0.46][stage]!, fat = [0.030, 0.048, 0.068][stage]!;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, q = Math.sqrt((i + 0.5) / n) * 0.40, x = Math.cos(a) * q + (r.next() - 0.5) * 0.05, z = Math.sin(a) * q + (r.next() - 0.5) * 0.05, h = high * (0.62 + r.next() * 0.5), w = fat * (0.8 + r.next() * 0.4), v = 0.75 + r.next() * 0.5, lean: V3 = [Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05];
    const red: RGB = [0.30 * v, 0.010, 0.012], dark: RGB = [0.13 * v, 0.006, 0.010];
    m.part = Part.Fixed;
    m.tube([[x, 0, z], add([x, h * 0.5, z], lean, 0.4), add([x, h, z], lean)], (t) => w * (0.42 - 0.12 * t), 5, () => [0.10, 0.022, 0.016], () => 0);
    m.part = Part.Berry;
    for (let b = 0; b < (stage ? stage + 1 : 1); b++) { const y = h - b * w * 1.45, s = w * (1 - b * 0.16), u = b ? a + b * 2.1 : 0, c: V3 = add([x + (b ? Math.cos(u) * w * 0.6 : 0), y, z + (b ? Math.sin(u) * w * 0.6 : 0)], lean, y / h); m.lathe(c, [[s * 0.4, -s * 0.75, dark], [s, -s * 0.1, red], [s * 0.74, s * 0.58, red], [0.001, s * 0.86, [0.42 * v, 0.03, 0.02]]], 6, 0); }
  }
  m.part = Part.Fixed;
}
/** A leaf like a hand with five fingers, as gourds have. */
function vineLeaf(m: Model, c: V3, yaw: number, size: number, v: number, dry: number) {
  const lo = mixc([0.035 * v, 0.095 * v, 0.018], [0.20 * v, 0.15 * v, 0.03], dry), hi = mixc([0.075 * v, 0.185 * v, 0.03], [0.34 * v, 0.25 * v, 0.06], dry);
  for (const s of [-1.35, -0.7, 0, 0.7, 1.35]) m.leaf(c, [Math.cos(yaw + s), 0.18 - Math.abs(s) * 0.12, Math.sin(yaw + s)], [0, 1, 0], size * (1 - Math.abs(s) * 0.2), size * 0.30, lo, hi, c[1] * 0.6, 0.18, 0.5);
}
/** The stem of a pumpkin or a melon: it climbs, and turns yellow when it is about to bear. */
function stem(m: Model, r: Rng, stage: number) {
  const h = [0.14, 0.32, 0.54, 0.74][stage]!, dry = [0, 0.05, 0.25, 0.7][stage]!, at = (t: number): V3 => [Math.sin(t * 5.2) * 0.05 * t, h * t, Math.cos(t * 4.4) * 0.05 * t - 0.05 * t];
  const lo = mixc([0.07, 0.14, 0.03], [0.24, 0.19, 0.05], dry), hi = mixc([0.12, 0.26, 0.05], [0.42, 0.33, 0.09], dry);
  m.tube([0, 0.2, 0.4, 0.6, 0.8, 1].map(at), (t) => (0.013 + stage * 0.0035) * (1.15 - t * 0.75), 6, (t) => mixc(lo, hi, t));
  const n = [2, 3, 5, 6][stage]!;
  for (let k = 0; k < n; k++) { const t = 0.32 + (k / n) * 0.68, p = at(t), a = k * 2.4 + 0.5, l = 0.07 + stage * 0.022, e: V3 = [p[0] + Math.cos(a) * l, p[1] + l * 0.55, p[2] + Math.sin(a) * l]; m.tube([p, add(p, [Math.cos(a) * l * 0.5, l * 0.42, Math.sin(a) * l * 0.5]), e], () => 0.0055, 4, () => lo); vineLeaf(m, e, a, 0.075 + stage * 0.024, 0.85 + r.next() * 0.35, dry * 0.8); }
}
/** The same once it has borne: it lies towards the fruit, on its +z side. */
function runner(m: Model, r: Rng) {
  const path: V3[] = [[0, 0, -0.06], [0.03, 0.15, -0.05], [0.05, 0.27, 0.06], [0.02, 0.31, 0.22], [-0.02, 0.29, 0.38], [0, 0.27, 0.53]];
  m.tube(path, (t) => 0.024 * (1.1 - t * 0.35), 6, (t) => mixc([0.24, 0.19, 0.05], [0.36, 0.30, 0.09], t), (p) => p[1] * 0.25);
  for (let k = 0; k < 6; k++) { const p = path[1 + (k % 4)]!, a = k * 2.05 + 0.3, l = 0.09 + r.next() * 0.05, e: V3 = [p[0] + Math.cos(a) * l, p[1] + l * 0.5, p[2] + Math.sin(a) * l * 0.8]; m.tube([p, add(p, [Math.cos(a) * l * 0.5, l * 0.4, Math.sin(a) * l * 0.4]), e], () => 0.0055, 4, () => [0.22, 0.19, 0.05], (q) => q[1] * 0.25); vineLeaf(m, e, a, 0.12 + r.next() * 0.03, 0.85 + r.next() * 0.35, 0.35 + r.next() * 0.4); }
  // a tendril that has found nothing to hold on to
  m.tube(Array.from({ length: 9 }, (_, i): V3 => { const t = i / 8, a = t * 11; return [0.06 + Math.cos(a) * 0.035 * (1 - t * 0.4) + t * 0.10, 0.25 + t * 0.08 + Math.sin(a) * 0.02, 0.05 + Math.sin(a) * 0.035]; }), (t) => 0.004 * (1 - t * 0.6), 3, () => [0.30, 0.28, 0.09], (q) => q[1] * 0.25);
}
/** A pod with ribs on a short stalk, on the side of a trunk that stands towards -z. */
function cocoa(m: Model, _r: Rng, stage: number) {
  const s = [0.062, 0.098, 0.135][stage]!, long = [0.21, 0.32, 0.45][stage]!, top = 0.80, z = -0.47 + s, [dark, skin] = ([[[0.055, 0.115, 0.025], [0.125, 0.225, 0.045]], [[0.17, 0.115, 0.03], [0.36, 0.25, 0.06]], [[0.24, 0.065, 0.015], [0.52, 0.165, 0.03]]] as const)[stage]! as readonly [RGB, RGB];
  m.part = Part.Fixed;
  m.tube([[0, top + 0.05, -0.51], [0, top + 0.055, z * 0.75 - 0.13], [0, top - 0.015, z]], () => 0.016, 6, () => [0.15, 0.10, 0.04], () => 0);
  // ribs as petals of a star: the skin is drawn in where two of them meet
  const n = 10, prof = [[0.12, 0], [0.62, 0.06], [0.95, 0.22], [1, 0.42], [0.86, 0.64], [0.52, 0.84], [0.16, 0.97], [0.01, 1]] as const;
  let prev: number[] = [];
  m.part = Part.Berry;
  prof.forEach(([w, t], i) => {
    const ring: number[] = [], b = prof[Math.min(prof.length - 1, i + 1)]!, a = prof[Math.max(0, i - 1)]!, fall = Math.atan2((b[0] - a[0]) * s, (b[1] - a[1]) * long);
    for (let k = 0; k <= n * 2; k++) { const q = (k / (n * 2)) * 6.2832, out = k & 1 ? 0.86 : 1, x = Math.cos(q), y = Math.sin(q); ring.push(m.vert([x * w * s * out, top - t * long, z + y * w * s * out], norm([x * Math.cos(fall), Math.sin(fall), y * Math.cos(fall)]), k & 1 ? dark : skin, 0)); }
    if (i) for (let k = 0; k < n * 2; k++) { m.tri(prev[k]!, prev[k + 1]!, ring[k + 1]!); m.tri(prev[k]!, ring[k + 1]!, ring[k]!); }
    prev = ring;
  });
  m.part = Part.Fixed;
}
/** What of all this stands for a crop: the name of its shape by how far it has grown. */
export function cropShape(v: number): string {
  const what = cropOf(v)!, age = (v >> 8) & 7;
  switch (what) {
    case 'wheat': return 'wheat';
    case 'carrots': case 'potatoes': return `${what}${age > 6 ? 3 : age > 3 ? 2 : age >> 1}`;
    case 'beetroots': return `beetroots${Math.min(3, age)}`;
    case 'nether_wart': return `wart${age > 2 ? 2 : age ? 1 : 0}`;
    case 'cocoa': return `cocoa${Math.min(2, age)}`;
    default: return bears(v) < 0 ? `stem${age >> 1}` : 'runner';
  }
}
/** Which way the shader treats it: 1 wheat, 9 what looks to one side, 8 anything else on a field. */
export const cropKind = (key: string): number => (key === 'wheat' ? 1 : key === 'runner' || key.startsWith('cocoa') ? 9 : /^(carrots|potatoes|beetroots|wart|stem)\d$/.test(key) ? 8 : 0);

function mushroom(m: Model, r: Rng) {
  for (let i = 0; i < 5; i++) {
    const [x, z] = i ? spread(r, 0.32) : [0, 0], s = i ? 0.45 + r.next() * 0.5 : 1.15, h = 0.15 * s, w = 0.085 * s, stem: RGB = [0.58, 0.49, 0.36];
    m.tube([[x, 0, z], [x + 0.008, h * 0.5, z], [x + 0.012, h, z]], (t) => 0.021 * s * (1.25 - 0.4 * t), 8, (t) => mixc([0.38, 0.29, 0.18], stem, t), () => 0);
    const cap: RGB = [0.36, 0.115, 0.035], rim: RGB = [0.56, 0.27, 0.10], gill: RGB = [0.55, 0.42, 0.28];
    m.lathe([x + 0.012, h, z], [[0.015 * s, 0.004 * s, gill], [w * 0.96, -0.012 * s, gill], [w * 1.02, 0, rim], [w * 0.93, 0.024 * s, cap], [w * 0.68, 0.048 * s, cap], [w * 0.32, 0.061 * s, cap], [0.0001, 0.064 * s, [0.28, 0.08, 0.025]]], 14, 0);
  }
}

function bramble(m: Model, r: Rng) {
  for (let c = 0; c < 15; c++) {
    const a = (c / 15) * 6.283 + r.next() * 0.5, l = 0.26 + r.next() * 0.2, h = 0.46 + r.next() * 0.36, dx = Math.cos(a), dz = Math.sin(a), at = (t: number): V3 => [dx * l * (0.12 + t), h * (2.15 * t - 1.35 * t * t), dz * l * (0.12 + t)];
    m.part = Part.Fixed;
    m.tube([0, 0.25, 0.5, 0.75, 1].map(at), (t) => 0.008 * (1 - t * 0.6), 4, () => [0.16, 0.06, 0.035], (p) => p[1] * 0.5);
    for (let k = 0; k < 8; k++) {
      const t = 0.16 + k * 0.108, p = at(t), q = a + (k % 2 ? 1.25 : -1.25) + (r.next() - 0.5) * 0.8, v = 0.75 + r.next() * 0.6, lo: RGB = [0.035 * v, 0.085 * v, 0.018 * v], hi: RGB = [0.075 * v, 0.17 * v, 0.03 * v];
      for (const s of [-0.75, 0, 0.75]) m.leaf(p, [Math.cos(q + s), 0.15 - Math.abs(s) * 0.2, Math.sin(q + s)], [0, 1, 0], s ? 0.095 : 0.12, 0.034, lo, hi, p[1] * 0.5 + 0.05, 0.3);
      if (k > 2 && k % 2) { // clusters of druplets, coloured by ripeness in the shader
        m.part = Part.Berry;
        const o = add(p, [Math.cos(q) * 0.05, -0.035, Math.sin(q) * 0.05]);
        for (let b = 0; b < 7; b++) { const u = b * 2.4, y = (b / 6 - 0.5) * 0.03, w = 0.0125 * Math.cos((b / 6 - 0.5) * 2); m.ball([o[0] + Math.cos(u) * w, o[1] + y, o[2] + Math.sin(u) * w], 0.0098, [0.32, 0.012, 0.05], p[1] * 0.5); }
        m.part = Part.Fixed;
      }
    }
  }
}

/** Several stems of one species, grown from a shared recipe. */
/** The heads of each kind of wildflower, for whoever wants to sit on one: where, which way they face, and how far down the stem bends them. */
export const HEADS: { at: V3; up: V3; bend: number }[][] = [];
function flower(m: Model, r: Rng, kind: number) {
  HEADS[kind] = [];
  const count = [5, 6, 7, 8, 9, 4, 7][kind]!, tall = [0.44, 0.46, 0.38, 0.3, 0.13, 0.7, 0.57][kind]!;
  for (let i = 0; i < count; i++) {
    const [x, z] = spread(r, 0.38), a = r.next() * 6.283, h = tall * (0.75 + r.next() * 0.5), l = h * (0.08 + r.next() * 0.22), path = arc(x, z, h, Math.cos(a) * l, Math.sin(a) * l, 4), top = path[4]!;
    const up = norm([Math.cos(a) * (0.35 + r.next() * 0.4), 1, Math.sin(a) * (0.35 + r.next() * 0.4)]), s0 = norm(cross(up, [0.3, 0.1, 0.9])), s1 = cross(up, s0), v = 0.85 + r.next() * 0.3;
    const ring = (n: number, out: number, f: (dir: V3, k: number) => void) => { for (let k = 0; k < n; k++) { const q = (k / n) * 6.283 + out; f(add([s0[0] * Math.cos(q), s0[1] * Math.cos(q), s0[2] * Math.cos(q)], s1, Math.sin(q)), k); } };
    m.tube(path, (t) => (kind === 5 ? 0.0065 : 0.0042) * (1 - t * 0.35), 4, (t) => mixc([0.05, 0.10, 0.02], STEM, t));
    for (let k = 0; k < (kind === 5 ? 16 : 5); k++) {
      const t = kind === 5 ? 0.06 + k * 0.034 : 0.04 + k * 0.09, p: V3 = [x + Math.cos(a) * l * t * t, h * t, z + Math.sin(a) * l * t * t], q = k * 2.4 + a;
      m.leaf(p, [Math.cos(q), 0.65, Math.sin(q)], [-Math.cos(q), 1, -Math.sin(q)], (kind === 5 ? 0.13 : kind === 4 ? 0.07 : 0.10) * (1 - t * 0.4), kind === 4 ? 0.03 : kind === 5 ? 0.012 : 0.011, [DARK[0], DARK[1] * v, DARK[2]], [GREEN[0] * 1.1, GREEN[1] * v * 1.1, GREEN[2]], p[1]);
    }
    const b = top[1];
    if (kind < 5) HEADS[kind]!.push({ at: add(top, up, [0.024, 0.022, 0.012, 0.012, 0.010][kind]!), up, bend: b });
    if (kind === 0) {
      ring(4, i, (d, k) => m.petal(top, add(d, up, k % 2 ? 0.55 : 0.4), up, 0.062, 0.046, [0.10, 0.006, 0.004], [0.78 * v, 0.055, 0.018], b, 0.22));
      m.ball(add(top, up, 0.012), 0.0125, [0.02, 0.022, 0.015], b);
    } else if (kind === 1) {
      ring(11, i, (d) => { for (const s of [-0.24, 0.02, 0.27]) m.leaf(add(top, d, 0.008), add(add(d, up, 0.4), cross(up, d), s), up, 0.036, 0.0052, [0.035, 0.06, 0.42], [0.10 * v, 0.22 * v, 0.88], b, 0.1, 0.65); });
      ring(6, 0.4, (d) => m.leaf(top, add(up, d, 0.5), d, 0.022, 0.004, [0.16, 0.03, 0.35], [0.30, 0.08, 0.6], b));
      m.lathe(add(top, up, -0.02), [[0.003, 0, STEM], [0.0105, 0.008, [0.06, 0.09, 0.03]], [0.006, 0.02, [0.08, 0.10, 0.04]]], 6, b);
    } else if (kind === 2) {
      ring(18, i, (d, k) => m.petal(add(top, d, 0.009), add(d, up, k % 2 ? 0.1 : -0.02), up, 0.040, 0.0078, [0.78, 0.78, 0.70], [0.90, 0.90, 0.86], b, 0.05));
      for (let k = 0; k < 14; k++) { const q = k * 2.4, d = Math.sqrt(k / 14) * 0.0135; m.ball(add(add(add(top, s0, Math.cos(q) * d), s1, Math.sin(q) * d), up, 0.007 - d * 0.35), 0.0036, [0.86, 0.50, 0.03], b); }
    } else if (kind === 3) {
      ring(5, i, (d) => m.petal(top, add(d, up, 0.55), up, 0.026, 0.0165, [0.80, 0.50, 0.01], [0.92, 0.70, 0.03], b, 0.3));
      ring(8, 0.3, (d) => m.leaf(top, add(up, d, 0.55), d, 0.011, 0.0018, [0.6, 0.5, 0.05], [0.85, 0.6, 0.05], b));
    } else if (kind === 4) {
      ring(5, i, (d, k) => m.petal(top, add(d, up, 0.25), up, k === 0 ? 0.026 : 0.023, 0.0125, k === 0 ? [0.8, 0.7, 0.6] : [0.24, 0.10, 0.5], [0.24 * v, 0.065, 0.62], b, 0.12));
      m.ball(add(top, up, 0.004), 0.0035, [0.85, 0.5, 0.05], b);
    } else if (kind === 6) {
      // Narrow purple spires with progressively paler whorls of florets.
      HEADS[kind]!.push({ at: top, up, bend: b });
      const base: RGB = [0.14, 0.036, 0.38], tip: RGB = [0.55 * v, 0.26, 0.87];
      m.tube(path.slice(3), (t) => 0.021 - t * 0.01, 5, (t) => mixc(base, tip, t));
      for (let k = 0; k < 12; k++) {
        const t = 0.73 + k * 0.023, q = k * 2.4 + a;
        const p: V3 = [x + Math.cos(a) * l * t * t, h * t, z + Math.sin(a) * l * t * t];
        m.leaf(p, [Math.cos(q), 0.95, Math.sin(q)], [0, 1, 0], 0.042, 0.016, base, tip, p[1]);
      }
    } else {
      for (let k = 0; k < 30; k++) { // tapering spike, open flowers below and buds above
        const t = 0.58 + (k / 30) * 0.42, p: V3 = [x + Math.cos(a) * l * t * t, h * t, z + Math.sin(a) * l * t * t], q = k * 2.4, open = smoothstep(1, 0.45, k / 30), d: V3 = [Math.cos(q), 0.1 + 0.6 * (1 - open), Math.sin(q)], o = add(p, d, 0.018 + 0.02 * open);
        if (open > 0.7 && k % 2) HEADS[kind]!.push({ at: add(o, d, 0.012), up: norm(d), bend: p[1] });
        if (open > 0.25) for (let e = 0; e < 4; e++) { const w = (e / 4) * 6.283 + 0.4, sx = norm(cross(d, [0, 1, 0])), sy = cross(sx, d); m.petal(o, add(add([sx[0] * Math.cos(w), sx[1] * Math.cos(w), sx[2] * Math.cos(w)], sy, Math.sin(w)), d, 0.35), d, 0.017 * (0.5 + open * 0.5), 0.0095, [0.42, 0.045, 0.24], [0.74 * v, 0.10, 0.45], p[1], 0.1); }
        else m.leaf(p, d, [0, 1, 0], 0.026, 0.0055, [0.30, 0.04, 0.12], [0.52, 0.06, 0.26], p[1]);
      }
    }
  }
}

const LEAF_TINT: [RGB, RGB][] = [[[0.035, 0.095, 0.015], [0.09, 0.20, 0.03]], [[0.08, 0.13, 0.02], [0.22, 0.31, 0.04]], [[0.015, 0.045, 0.018], [0.04, 0.10, 0.035]], [[0.52, 0.24, 0.29], [0.85, 0.55, 0.60]], [[0.35, 0.06, 0.012], [0.68, 0.20, 0.03]]];
const BARK: RGB[] = [[0.12, 0.08, 0.05], [0.55, 0.52, 0.46], [0.09, 0.05, 0.03], [0.10, 0.05, 0.045], [0.13, 0.09, 0.06]];
function sapling(m: Model, r: Rng, kind: number) {
  const h = kind === 2 ? 0.7 : 0.55, bark = BARK[kind]!, [lo, hi] = LEAF_TINT[kind]!;
  m.tube([[0, 0, 0], [0.012, h * 0.35, 0.006], [-0.006, h * 0.7, 0], [0, h, 0.004]], (t) => 0.017 * (1 - t * 0.75), 6, () => bark, (p) => p[1] * 0.4);
  const twig = (p: V3, d: V3, len: number, a: number, w: number) => m.ribbon([p, add(p, d, len)], (q) => w * (1 - q * 0.65), [-Math.sin(a), 0, Math.cos(a)], () => bark, (q) => q[1] * 0.4);
  if (kind === 2) {
    for (let k = 0; k < 17; k++) {
      const t = 0.2 + (k / 17) * 0.8, a = k * 2.4, len = 0.23 * (1.1 - t), p: V3 = [0, h * t, 0], d: V3 = [Math.cos(a), 0.22, Math.sin(a)];
      twig(p, d, len, a, 0.004);
      for (let n = 0; n < 11; n++) for (const s of [-1, 1]) { const o = add(p, d, len * (0.12 + n * 0.085)); m.leaf(o, [d[0] - Math.sin(a) * s * 0.9, 0.3, d[2] + Math.cos(a) * s * 0.9], [0, 1, 0], 0.042, 0.0042, lo, hi, o[1] * 0.4, 0); }
    }
    return;
  }
  for (let b = 0; b < 8; b++) {
    const t = 0.42 + b * 0.075, a = b * 2.4, len = 0.17 * (1.25 - t * 0.5), p: V3 = [0, h * t, 0], d = norm([Math.cos(a), 0.75, Math.sin(a)]);
    twig(p, d, len, a, 0.005);
    for (let n = 0; n < 7; n++) { const o = add(p, d, len * (0.35 + n * 0.11)), q = n * 2.4 + b, v = 0.8 + r.next() * 0.5; m.leaf(o, [Math.cos(q), 0.2 - r.next() * 0.4, Math.sin(q)], [0, 1, 0], kind === 1 ? 0.06 : 0.085, kind === 4 ? 0.036 : 0.024, [lo[0] * v, lo[1] * v, lo[2] * v], [hi[0] * v, hi[1] * v, hi[2] * v], o[1] * 0.5 + 0.03); }
  }
}

// ------------------------------------------------------------------ underwater flora

const SEA_LO: RGB = [0.025, 0.085, 0.032], SEA_HI: RGB = [0.13, 0.30, 0.075];
const KELP_LO: RGB = [0.055, 0.082, 0.016], KELP_HI: RGB = [0.24, 0.28, 0.048];
const scaleRgb = (c: RGB, v: number): RGB => [c[0] * v, c[1] * v, c[2] * v];

/** Underwater eelgrass (short or tall) and feathery riverweed. */
function seagrass(m: Model, r: Rng, kind: number) {
  m.exact = true;
  if (kind === 2) { // riverweed / pondweed: arching stems with whorled leaflets
    const stems = m.coarse ? 3 : 5;
    for (let i = 0; i < stems; i++) {
      const [x, z] = spread(r, 0.3), a = (i / stems) * 6.283 + r.next() * 0.7, h = 0.40 + r.next() * 0.34, l = 0.14 + r.next() * 0.16, v = 0.8 + r.next() * 0.4;
      const at = (t: number): V3 => [x + Math.cos(a) * l * t * t, h * t, z + Math.sin(a) * l * t * t];
      m.ribbon((m.coarse ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map(at), (t) => (m.coarse ? 0.014 : 0.006) * (1 - t * 0.5), [-Math.sin(a), 0, Math.cos(a)], (t) => mixc(scaleRgb([0.04, 0.10, 0.024], v), scaleRgb([0.16, 0.28, 0.052], v), t));
      const whorls = m.coarse ? 3 : 7, per = m.coarse ? 2 : 4;
      for (let k = 0; k < whorls; k++) {
        const t = 0.24 + (k / whorls) * 0.72, p = at(t), len = (m.coarse ? 0.12 : 0.088) * (1.1 - t * 0.45), wid = m.coarse ? 0.028 : 0.013;
        for (let j = 0; j < per; j++) {
          const q = (j / per) * 6.283 + k * 1.1 + a;
          m.leaf(p, [Math.cos(q), 0.35, Math.sin(q)], [0, 1, 0], len, wid, scaleRgb([0.032, 0.095, 0.026], v), scaleRgb([0.17, 0.31, 0.056], v), p[1], 0.2, 0.45);
        }
      }
    }
    return;
  }
  const tall = kind === 1, n = m.coarse ? 6 : tall ? 24 : 20, segs = m.coarse ? 2 : tall ? 5 : 4;
  for (let i = 0; i < n; i++) {
    const [x, z] = m.coarse ? [Math.cos((i / n) * 6.283 + 0.3) * (0.12 + (i % 2) * 0.14), Math.sin((i / n) * 6.283 + 0.3) * (0.12 + (i % 2) * 0.14)] : spread(r, 0.4);
    const a = (i / n) * 6.283 + r.next() * 0.8, h = (tall ? 0.78 : 0.36) + r.next() * (tall ? 0.52 : 0.40), l = h * (0.16 + r.next() * 0.26), v = 0.75 + r.next() * 0.5, wave = (r.next() - 0.5) * 0.08;
    const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx, w0 = m.coarse ? (tall ? 0.044 : 0.036) : tall ? 0.022 : 0.017;
    const path: V3[] = Array.from({ length: segs + 1 }, (_, k) => {
      const t = k / segs, s = Math.sin(t * Math.PI * 1.6) * wave;
      return [x + dx * l * t * t + sx * s, h * t, z + dz * l * t * t + sz * s];
    });
    m.ribbon(path, (t) => w0 * (1 - t * t * 0.88), [sx, 0, sz], (t) => mixc(scaleRgb(SEA_LO, v), scaleRgb(tall ? [0.16, 0.36, 0.085] : SEA_HI, v), t));
  }
}

/** One block of a stacked underwater kelp forest: sinuous stipe, clinging holdfast, ruffled fronds and an apical crown. */
function kelp(m: Model, r: Rng) {
  m.exact = true;
  const cut = 0.78;
  const spine = (t: number): V3 => (m.coarse ? [0, t, 0] : [Math.sin(t * 6.283) * 0.032, t, Math.cos(t * 6.283) * 0.024 - 0.024]);
  // stipe: starts at (0,0,0) and ends at (0,1,0) so stacked blocks meet seamlessly
  m.part = Part.Stalk;
  m.cut = cut;
  m.tube(m.coarse ? [[0, 0, 0], [0, 1, 0]] : [0, 0.25, 0.5, 0.75, 1].map(spine), () => (m.coarse ? 0.026 : 0.020), m.coarse ? 3 : 5, (t) => mixc(KELP_LO, [0.12, 0.16, 0.03], t), () => 0);
  m.cut = 0;

  if (!m.coarse) { // clinging holdfast root tendrils on the bottom-most block
    m.part = Part.Root;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * 6.283 + r.next() * 0.4, rad = 0.20 + r.next() * 0.12;
      m.tube([[0, 0.14, 0], [Math.cos(a) * rad * 0.55, 0.055, Math.sin(a) * rad * 0.55], [Math.cos(a) * rad, 0, Math.sin(a) * rad]], (t) => 0.015 * (1 - t * 0.6), 4, () => [0.05, 0.068, 0.015], () => 0);
    }
  }

  // ruffled arching kelp fronds along the stipe
  m.part = Part.Fixed;
  const fronds = m.coarse ? 3 : 8, fsegs = m.coarse ? 2 : 4;
  for (let k = 0; k < fronds; k++) {
    const t0 = m.coarse ? 0.18 + k * 0.25 : 0.08 + (k / fronds) * 0.66, o = spine(t0), a = k * 2.399 + r.next() * 0.45, dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx;
    const len = (m.coarse ? 0.44 : 0.36 + r.next() * 0.20), rise = 0.16 + r.next() * 0.14, v = 0.8 + r.next() * 0.42;
    if (!m.coarse) m.ball([o[0] + dx * 0.032, o[1] + 0.014, o[2] + dz * 0.032], 0.017, scaleRgb([0.18, 0.22, 0.04], v), 0.02); // buoyant gas bladder
    const path: V3[] = Array.from({ length: fsegs + 1 }, (_, i) => {
      const u = i / fsegs, wob = m.coarse ? 0 : Math.sin(u * 6.283) * 0.032;
      return [o[0] + dx * (0.03 + len * u) + sx * wob, o[1] + rise * u * (1.2 - 0.55 * u), o[2] + dz * (0.03 + len * u) + sz * wob];
    });
    const w0 = m.coarse ? 0.072 : 0.052;
    m.ribbon(path, (u) => w0 * Math.sin(Math.PI * Math.pow(u, 0.62) * 0.94 + 0.14) * (1 - u * 0.35), [sx, 0.22, sz], (u) => mixc(scaleRgb(KELP_LO, v), scaleRgb(KELP_HI, v), u), (p) => Math.hypot(p[0] - o[0], p[2] - o[2]) * 0.65);
  }

  // young golden-olive apical crown on the topmost block
  m.part = Part.Plume;
  m.cut = cut;
  const crown = m.coarse ? 2 : 5, top = spine(cut);
  for (let k = 0; k < crown; k++) {
    const a = (k / crown) * 6.283 + 0.4 + r.next() * 0.4, dx = Math.cos(a), dz = Math.sin(a), len = 0.22 + r.next() * 0.14, h = 0.32 + r.next() * 0.16, v = 0.85 + r.next() * 0.35;
    const path: V3[] = (m.coarse ? [0, 0.5, 1] : [0, 0.33, 0.67, 1]).map((u) => [top[0] + dx * len * u * u, 1 + h * u, top[2] + dz * len * u * u]);
    m.ribbon(path, (u) => (m.coarse ? 0.052 : 0.038) * Math.sin(Math.PI * Math.pow(u, 0.65) * 0.9 + 0.15), [-dz, 0, dx], (u) => mixc(scaleRgb([0.12, 0.18, 0.03], v), scaleRgb([0.34, 0.38, 0.065], v), u), (p) => (p[1] - 1) * 0.7);
  }
  m.cut = 0;
}

/** Benthic corals, sea fans, anemones and glowing sea pickles. */
function coral(m: Model, r: Rng, kind: number) {
  m.exact = true;
  if (kind === 0) { // Sea Fan (gorgonian): branching crimson-terracotta fan
    const lo: RGB = [0.36, 0.035, 0.035], hi: RGB = [0.84, 0.22, 0.12];
    const branches = m.coarse ? 5 : 9;
    for (let i = 0; i < branches; i++) {
      const f = branches > 1 ? i / (branches - 1) - 0.5 : 0, spreadX = f * 0.68, curveZ = Math.abs(f) * 0.10 + (r.next() - 0.5) * 0.05, h = (0.64 - Math.abs(f) * 0.30) * (0.88 + r.next() * 0.24), v = 0.85 + r.next() * 0.3;
      const path: V3[] = (m.coarse ? [0, 0.5, 1] : [0, 0.25, 0.55, 0.8, 1]).map((t) => [spreadX * Math.pow(t, 0.72), h * t, curveZ * t * t]);
      m.ribbon(path, (t) => (m.coarse ? 0.044 : 0.020) * (1 - t * 0.65), [0, 0, 1], (t) => mixc(scaleRgb(lo, v), scaleRgb(hi, v), t), (p) => p[1] * 0.22);
      if (!m.coarse) for (let k = 0; k < 4; k++) {
        const t = 0.28 + k * 0.18, o: V3 = [spreadX * Math.pow(t, 0.72), h * t, curveZ * t * t], s = k % 2 ? 1 : -1;
        m.leaf(o, [spreadX * 0.5 + s * 0.7, 0.75, (r.next() - 0.5) * 0.25], [0, 0, 1], 0.12 * (1 - t * 0.35), 0.018, scaleRgb(lo, v), scaleRgb(hi, v), o[1] * 0.22, 0.15, 0.5);
      }
    }
    return;
  }
  if (kind === 1) { // Staghorn Coral: calcified branching rose-pink antlers
    const lo: RGB = [0.42, 0.075, 0.10], hi: RGB = [0.88, 0.52, 0.50];
    const trunks = m.coarse ? 5 : 6;
    for (let i = 0; i < trunks; i++) {
      const a = (i / trunks) * 6.283 + r.next() * 0.5, rad = 0.16 + r.next() * 0.18, h = 0.42 + r.next() * 0.30, dx = Math.cos(a), dz = Math.sin(a), v = 0.85 + r.next() * 0.3;
      const mid: V3 = [dx * rad * 0.48, h * 0.52, dz * rad * 0.48], tip: V3 = [dx * rad, h, dz * rad];
      m.tube(m.coarse ? [[0, 0, 0], tip] : [[0, 0, 0], mid, tip], (t) => (m.coarse ? 0.044 : 0.036) * (1 - t * 0.52), m.coarse ? 3 : 5, (t) => mixc(scaleRgb(lo, v), scaleRgb(hi, v), t), () => 0);
      if (!m.coarse) for (let k = 0; k < 2; k++) {
        const b = a + (k ? 0.85 : -0.85) + (r.next() - 0.5) * 0.3, len = 0.15 + r.next() * 0.12;
        m.tube([mid, [mid[0] + Math.cos(b) * len * 0.75, mid[1] + len * 0.9, mid[2] + Math.sin(b) * len * 0.75]], (t) => 0.024 * (1 - t * 0.5), 4, (t) => mixc(scaleRgb(lo, v), scaleRgb(hi, v), 0.45 + t * 0.55), () => 0);
      }
    }
    return;
  }
  if (kind === 2) { // Tube Coral: clustered cobalt-teal organ-pipe tubes
    const lo: RGB = [0.035, 0.10, 0.34], mid: RGB = [0.06, 0.28, 0.54], rim: RGB = [0.10, 0.62, 0.74], throat: RGB = [0.015, 0.035, 0.12];
    const count = m.coarse ? 4 : 7, sides = m.coarse ? 4 : 7;
    for (let i = 0; i < count; i++) {
      const [x, z] = i ? [Math.cos((i / (count - 1)) * 6.283 + 0.4) * (0.14 + (i % 2) * 0.12), Math.sin((i / (count - 1)) * 6.283 + 0.4) * (0.14 + (i % 2) * 0.12)] : [0, 0];
      const h = (i ? 0.28 + r.next() * 0.36 : 0.58 + r.next() * 0.14), w = (m.coarse ? 0.072 : 0.056) * (0.82 + r.next() * 0.36);
      const prof: [number, number, RGB][] = m.coarse
        ? [[w * 0.85, 0, lo], [w * 1.1, h, rim], [0.005, h * 0.92, throat]]
        : [[w * 0.8, 0, lo], [w * 0.98, h * 0.48, mid], [w * 0.9, h * 0.82, mid], [w * 1.15, h, rim], [w * 0.72, h * 0.98, rim], [w * 0.52, h * 0.72, throat]];
      m.lathe([x, 0, z], prof, sides, 0);
    }
    return;
  }
  if (kind === 3) { // Sun / Fire Coral: radiating fluted golden-amber plates
    const lo: RGB = [0.46, 0.16, 0.015], hi: RGB = [0.94, 0.68, 0.07];
    const plates = m.coarse ? 4 : 7;
    for (let i = 0; i < plates; i++) {
      const a = (i / plates) * 6.283 + r.next() * 0.3, dx = Math.cos(a), dz = Math.sin(a), h = 0.36 + r.next() * 0.30, w = (m.coarse ? 0.18 : 0.13) + r.next() * 0.06, v = 0.85 + r.next() * 0.3;
      const ox = dx * 0.06, oz = dz * 0.06, path: V3[] = (m.coarse ? [0, 1] : [0, 0.33, 0.67, 1]).map((t) => [ox + dx * (0.12 * t + (m.coarse ? 0 : Math.sin(t * 5) * 0.02)), h * t, oz + dz * (0.12 * t)]);
      m.ribbon(path, (t) => w * (0.55 + 0.55 * Math.sin(t * 2.2)), [-dz, 0, dx], (t) => mixc(scaleRgb(lo, v), scaleRgb(hi, v), t), () => 0);
    }
    return;
  }
  if (kind === 4) { // Sea Anemone: fleshy base with a crown of softly swaying tentacles
    const base: RGB = [0.24, 0.035, 0.13], tentLo: RGB = [0.42, 0.055, 0.24], tentHi: RGB = [0.88, 0.42, 0.68];
    m.lathe([0, 0, 0], m.coarse ? [[0.18, 0, base], [0.16, 0.17, tentLo], [0.005, 0.18, tentLo]] : [[0.20, 0, base], [0.18, 0.09, base], [0.20, 0.17, tentLo], [0.14, 0.19, tentLo], [0.005, 0.16, base]], m.coarse ? 5 : 10, 0);
    const n = m.coarse ? 7 : 26, segs = m.coarse ? 2 : 4;
    for (let i = 0; i < n; i++) {
      const outer = m.coarse || i < 16, ring = outer ? (m.coarse ? 0.11 : 0.14) : 0.065;
      const a = (i / (outer ? (m.coarse ? n : 16) : n - 16)) * 6.283 + (outer ? 0 : 0.3) + r.next() * 0.22;
      const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx, len = (outer ? 0.26 : 0.20) + r.next() * 0.12, h = (outer ? 0.24 : 0.32) + r.next() * 0.12, v = 0.85 + r.next() * 0.3;
      const path: V3[] = Array.from({ length: segs + 1 }, (_, k) => {
        const t = k / segs;
        return [dx * (ring + len * t * (0.65 + 0.35 * t)), 0.16 + h * t - 0.06 * t * t, dz * (ring + len * t * (0.65 + 0.35 * t))];
      });
      m.ribbon(path, (t) => (m.coarse ? 0.030 : 0.017) * (1 - t * 0.72), [sx, 0, sz], (t) => mixc(scaleRgb(tentLo, v), scaleRgb(tentHi, v), t), (p) => Math.max(0, p[1] - 0.15) * 0.65);
    }
    return;
  }
  // Sea Pickle (kind === 5): cluster of plump olive-jade pods with bioluminescent cyan-chartreuse caps
  const bodyLo: RGB = [0.04, 0.12, 0.06], bodyHi: RGB = [0.09, 0.26, 0.14], glowCol: RGB = [0.28, 0.96, 0.72];
  const pods = m.coarse ? 3 : 4, sides = m.coarse ? 4 : 7;
  const spots: [number, number, number, number][] = [[0.03, 0.02, 0.44, 0.072], [-0.14, 0.11, 0.32, 0.062], [0.15, -0.10, 0.26, 0.058], [-0.09, -0.15, 0.36, 0.065]];
  for (let i = 0; i < pods; i++) {
    const [x, z, h, w] = spots[i]!;
    m.part = Part.Fixed;
    m.lathe([x, 0, z], m.coarse ? [[w * 0.9, 0, bodyLo], [w * 1.05, h * 0.76, bodyHi]] : [[w * 0.85, 0, bodyLo], [w * 1.08, h * 0.35, bodyLo], [w * 0.96, h * 0.65, bodyHi], [w * 1.02, h * 0.80, bodyHi]], sides, 0);
    m.part = Part.Glow;
    m.lathe([x, 0, z], [[w * 0.98, h * 0.78, bodyHi], [w * 0.92, h * 0.96, glowCol], [0.005, h, glowCol]], sides, 0);
  }
  m.part = Part.Fixed;
}

/** All kinds of underwater plants; `coarse` ones are ultra-low-poly for distant views. */
export function buildSea(coarse = false): Map<string, PlantMesh> {
  const out = new Map<string, PlantMesh>();
  const make = (key: string, f: (m: Model, r: Rng) => void) => { const m = new Model(coarse); f(m, new Rng(key.length * 977 + key.charCodeAt(key.length - 1) * 31)); out.set(key, m.geometry()); };
  for (let k = 0; k < 3; k++) make(`seagrass${k}`, (m, r) => seagrass(m, r, k));
  make('kelp', kelp);
  for (let k = 0; k < 6; k++) make(`coral${k}`, (m, r) => coral(m, r, k));
  return out;
}

/** All kinds of land plants; `coarse` ones are for some way off. */
export function buildPlants(coarse = false): Map<string, PlantMesh> {
  const out = new Map<string, PlantMesh>();
  const make = (key: string, f: (m: Model, r: Rng) => void) => { const m = new Model(coarse); f(m, new Rng(key.length * 977 + key.charCodeAt(key.length - 1) * 31)); out.set(key, m.geometry()); };
  make('tallgrass', tallGrass);
  make('drygrass', dryGrass);
  make('fern', fern);
  make('reed', reed);
  make('spines', spines);
  make('wheat', wheat);
  for (let k = 0; k < 4; k++) { make(`carrots${k}`, (m, r) => carrots(m, r, k)); make(`potatoes${k}`, (m, r) => potatoes(m, r, k)); make(`beetroots${k}`, (m, r) => beetroots(m, r, k)); make(`stem${k}`, (m, r) => stem(m, r, k)); }
  for (let k = 0; k < 3; k++) { make(`wart${k}`, (m, r) => wart(m, r, k)); make(`cocoa${k}`, (m, r) => cocoa(m, r, k)); }
  make('runner', runner);
  make('mushroom', mushroom);
  make('bramble', bramble);
  for (let k = 0; k < FLOWERS.length; k++) make(`flower${k}`, (m, r) => flower(m, r, k));
  for (let k = 0; k < 5; k++) make(`sapling${k}`, (m, r) => sapling(m, r, k));
  return out;
}

export function plantGeometry(p: PlantMesh): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('aPos', new THREE.BufferAttribute(p.pos, 4));
  g.setAttribute('aNrm', new THREE.BufferAttribute(p.nrm, 4, true));
  g.setAttribute('aCol', new THREE.BufferAttribute(p.col, 4));
  g.setIndex(new THREE.BufferAttribute(p.idx, 1));
  return g;
}
