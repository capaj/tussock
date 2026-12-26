import * as THREE from 'three';
import { Rng, clamp, lerp, smoothstep } from '../core/math.ts';
import { CACTUS_RIBS } from '../world/blocks.ts';

type V3 = [number, number, number];
type RGB = [number, number, number];

const add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mixc = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** How a vertex is coloured and animated by the shader. */
export const Part = { Fixed: 0, Turf: 1, Ear: 2, Berry: 3, Stalk: 4, Plume: 5 } as const;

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
  private readonly coarse: boolean;
  private readonly told = [0, 0, 0];
  constructor(coarse = false) { this.coarse = coarse; }
  /** Whether a part of this kind is left out. */
  private spare(kind: number) { return this.coarse && this.told[kind]!++ % 3 > 0; }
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
    if (this.coarse) { const w = width; width = (t) => w(t) * 2.1; path = ends(path); }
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
    if (this.coarse) { wid *= 2; len *= 1.25; }
    const d = norm(dir), s = norm(cross(d, up)), n = norm(cross(s, d)), m = add(add(base, d, len * wide), n, -wid * fold), tip = add(add(base, d, len), n, -len * 0.08), mc = mixc(a, b, 0.45);
    const i0 = this.vert(base, n, a, bend), i1 = this.vert(add(m, s, -wid), norm(add(n, s, 0.5)), mc, bend), i2 = this.vert(add(m, s, wid), norm(add(n, s, -0.5)), mc, bend), i3 = this.vert(tip, n, b, bend);
    this.tri(i0, i2, i3);
    this.tri(i0, i3, i1);
  }
  /** Round petal: a fan that is wide at the outer end. */
  petal(base: V3, dir: V3, up: V3, len: number, wid: number, a: RGB, b: RGB, bend: number, cup = 0.2) {
    if (this.coarse) { this.leaf(base, dir, up, len, wid, a, b, bend, -cup, 0.66); return; }
    const d = norm(dir), s = norm(cross(d, up)), n = norm(cross(s, d));
    const pt = (t: number, w: number): V3 => add(add(add(base, d, len * t), s, wid * w), n, cup * len * t * t + Math.abs(w) * wid * cup);
    const c = this.vert(base, n, a, bend), ring: number[] = [];
    for (const [t, w] of [[0.38, -0.55], [0.72, -1], [0.95, -0.55], [1, 0], [0.95, 0.55], [0.72, 1], [0.38, 0.55]] as const) ring.push(this.vert(pt(t, w), norm(add(n, s, -w * 0.35)), mixc(a, b, t), bend));
    for (let i = 1; i < ring.length; i++) this.tri(c, ring[i]!, ring[i - 1]!);
  }
  tube(path: V3[], radius: (t: number) => number, sides: number, color: (t: number) => RGB, bend = (p: V3) => p[1]) {
    if (this.coarse) { path = ends(path); sides = 3; }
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
    if (this.coarse) sides = Math.min(sides, 6);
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
    if (this.coarse) r *= 1.6;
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
  const count = [5, 6, 7, 8, 9, 4][kind]!, tall = [0.44, 0.46, 0.38, 0.3, 0.13, 0.7][kind]!;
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

/** All kinds of plants; `coarse` ones are for some way off. */
export function buildPlants(coarse = false): Map<string, PlantMesh> {
  const out = new Map<string, PlantMesh>();
  const make = (key: string, f: (m: Model, r: Rng) => void) => { const m = new Model(coarse); f(m, new Rng(key.length * 977 + key.charCodeAt(key.length - 1) * 31)); out.set(key, m.geometry()); };
  make('tallgrass', tallGrass);
  make('drygrass', dryGrass);
  make('fern', fern);
  make('reed', reed);
  make('spines', spines);
  make('wheat', wheat);
  make('mushroom', mushroom);
  make('bramble', bramble);
  for (let k = 0; k < 6; k++) make(`flower${k}`, (m, r) => flower(m, r, k));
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
