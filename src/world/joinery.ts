import { mat } from '../data/materials.ts';
import { BRASS, DYED, FINISH, PALETTE } from '../data/palette.ts';
import { moved, placed, rotateBoxes, type Frame, type ModelBox, type V3 } from './shapes.ts';

/*
 * What a joiner, an upholsterer, a turner and a smith can do. Everything is measured in sixteenths of a block and looks towards +z.
 */

export type Extra = Partial<ModelBox>;

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Takes a part that stands upright on the origin to the line from a towards b; `turn` spins it around that line. */
export function between(a: V3, b: V3, turn = 0): Frame {
  const y = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), d = y[0];
  const x = Math.abs(y[1]) > 0.7 ? unit([1 - y[0] * d, -y[1] * d, -y[2] * d]) : unit(cross(y, [0, 1, 0])), z = cross(x, y), c = Math.cos(turn), s = Math.sin(turn);
  const X = x.map((v, i) => v * c - z[i]! * s), Z = x.map((v, i) => v * s + z[i]! * c);
  return [0, 1, 2].flatMap((i) => [X[i]!, y[i]!, Z[i]!, a[i]!]);
}
/** Leans whatever stands there: sideways by kx and forward by kz for every unit it is higher than y0. */
export const lean = (kx: number, kz: number, y0 = 0): Frame => [1, kx, 0, -kx * y0, 0, 1, 0, 0, 0, kz, 1, -kz * y0];
/** Turns whatever is around the origin by an angle about the upright and puts it there. */
export const spun = (x: number, y: number, z: number, a: number): Frame => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, x, 0, 1, 0, y, -s, 0, c, z]; };
/** Tips it over: what was up comes to lie towards +z. Dials, wheels, knobs. */
export const facingOut = (x: number, y: number, z: number): Frame => [1, 0, 0, x, 0, 0, -1, y, 0, 1, 0, z];
/** One frame after the other. */
const after = (outer: Frame, inner?: Frame): Frame => moved((p) => placed(outer, p[0], p[1], p[2]), inner);

const plain = (b: ModelBox) => !b.frame && !b.round && !b.taper && !b.warp && !b.glass && !b.fluid;
const E = 0.02;
/** Finds the sides that other parts cover, so that nobody has to draw them. `open`: sides on which the piece goes on in the next block, a bit each. */
function hidden(parts: readonly ModelBox[], open: number) {
  const solid = parts.filter(plain);
  for (const a of parts) {
    if (a.glass || a.fluid || a.inside || a.frame || a.warp || (a.taper && !a.round)) continue;
    let hide = a.hide ?? 0;
    const sides = a.round ? [2, 3] : [0, 1, 2, 3, 4, 5];
    for (const d of sides) {
      const k = d >> 1, far = (d & 1) === 0, plane = far ? a.to[k]! : a.from[k]!, bit = a.round ? (d === 2 ? 4 : 8) : 1 << d, w = a.round && d === 2 ? a.taper ?? [1, 1] : [1, 1];
      if (hide & bit) continue;
      if ((open >> d) & 1 && Math.abs(plane - (far ? 16 : 0)) < E) { hide |= bit; continue; }
      // of a turned part only the room its end takes up
      const lo = a.from.slice(), hi = a.to.slice(); if (a.round) for (const [i, q] of [[0, w[0]!], [2, w[1]!]] as const) { const c = (a.from[i]! + a.to[i]!) / 2, r = (a.to[i]! - a.from[i]!) / 2 * q; lo[i] = c - r; hi[i] = c + r; }
      for (const b of solid) {
        if (b === a || (far ? b.from[k]! > plane + E || b.to[k]! <= plane + E : b.to[k]! < plane - E || b.from[k]! >= plane - E)) continue;
        if ([0, 1, 2].every((i) => i === k || (b.from[i]! <= lo[i]! + E && b.to[i]! >= hi[i]! - E))) { hide |= bit; break; }
      }
    }
    if (hide) a.hide = hide;
  }
}

/** Points of a turned profile from the bottom to the top: how high, and how far from the middle. */
export type Profile = readonly (readonly [y: number, r: number])[];
const FINE = mat('fine_wood'), WEAVE = mat('weave');
export const METAL = mat('metal'), PLASTER = mat('plaster');

/** Somebody at work on a piece of furniture. */
export class Kit {
  parts: ModelBox[] = [];
  private n = 0;
  private at: Frame | null = null;
  /** Its wood and its cloth, as numbers in the palette. */
  wood: number;
  cloth: number;
  /** What one puts things on: nobody paints that. */
  get top() { return PALETTE[this.wood]![3] > 1 ? FINISH : this.wood; }
  constructor(wood = FINISH, cloth = DYED) { this.wood = wood; this.cloth = cloth; }
  /** Where in the grain the next piece is cut from. */
  private seed() { return (this.n++ * 89 + 17) % 251; }

  /** Everything made meanwhile goes where the frame takes it. */
  group(f: Frame, make: () => void) {
    const before = this.at, start = this.parts.length;
    this.at = null;
    make();
    for (let i = start; i < this.parts.length; i++) { const b = this.parts[i]!; b.frame = after(f, b.frame); }
    this.at = before;
  }
  /** The same thing again on the other side: left and right change places. */
  both(make: (side: (x: number) => number, i: number) => void) { make((x) => x, 0); make((x) => 16 - x, 1); }

  add(b: ModelBox): ModelBox { this.parts.push(b); return b; }
  /** Any box with the smaller corner first, whatever order the numbers come in. */
  part(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tex: number | string, tint = 0, o: Extra = {}): ModelBox {
    return this.add({ from: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], to: [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)], tex: typeof tex === 'string' ? mat(tex) : tex, tint, cut: this.seed(), ...o });
  }
  board(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, o: Extra = {}) { return this.part(x0, y0, z0, x1, y1, z1, FINE, this.wood, o); }
  pad(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, soft = 6, o: Extra = {}) { return this.part(x0, y0, z0, x1, y1, z1, WEAVE, this.cloth, { soft, ...o }); }
  metal(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tint = BRASS, o: Extra = {}) { return this.part(x0, y0, z0, x1, y1, z1, METAL, tint, o); }
  glass(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, o: Extra = {}) { return this.add({ from: [x0, y0, z0], to: [x1, y1, z1], tex: mat('ice'), cut: 0, glass: true, ...o }); }

  /** A straight bar between two points, w wide and d deep; it may get thinner on the way. */
  bar(a: V3, b: V3, w: number, d = w, o: Extra & { thin?: number; turn?: number } = {}) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), { thin, turn, ...rest } = o;
    return this.part(-w / 2, 0, -d / 2, w / 2, l, d / 2, o.tex as number ?? FINE, o.tint ?? this.wood, { ...rest, ...(thin ? { taper: [thin, thin] as const } : {}), frame: between(a, b, turn) });
  }
  /** A leg with level ends, however far it is splayed: from its foot to its top, each with a width. */
  leg(foot: readonly [number, number], top: readonly [number, number], y0: number, y1: number, w0: number, w1: number, o: Extra = {}) {
    const h = y1 - y0, kx = (top[0] - foot[0]) / h, kz = (top[1] - foot[1]) / h;
    return this.part(-w0 / 2, y0, -w0 / 2, w0 / 2, y1, w0 / 2, FINE, this.wood, { taper: [w1 / w0, w1 / w0], frame: [1, kx, 0, foot[0] - kx * y0, 0, 1, 0, 0, 0, kz, 1, foot[1] - kz * y0], hide: 8 | 4, ...o });
  }
  /** Something turned on a lathe around an upright line, `flat` times as deep as it is wide. Smooth where the profile bends gently. */
  lathe(x: number, z: number, profile: Profile, tex: number | string = FINE, tint = this.wood, sides = 10, o: Extra & { flat?: number } = {}) {
    const { flat = 1, ...rest } = o, t = typeof tex === 'string' ? mat(tex) : tex, steps = profile.slice(1).map((b, i) => ({ a: profile[i]!, b })).filter(({ a, b }) => b[0] - a[0] > 0.01);
    const slope = steps.map(({ a, b }) => (Math.atan2(a[1] - b[1], b[0] - a[0]) * 180) / Math.PI), seed = this.seed(), gentle = (i: number, j: number) => (steps[j] && steps[i] && Math.abs(steps[i]!.a[1] - steps[j]!.b[1]) < 0.05 && Math.abs(slope[i]! - slope[j]!) < 62 ? 1 : 0);
    steps.forEach(({ a, b }, i) => {
      const r = Math.max(0.03, a[1]), k = Math.max(0.03, b[1]) / r, bend = (gentle(i + 1, i) * ((slope[i + 1] ?? 0) - slope[i]!) + gentle(i, i - 1) * (slope[i]! - (slope[i - 1] ?? 0))) / 4;
      const below = i ? steps[i - 1]!.b[1] : Infinity, above = steps[i + 1]?.a[1] ?? 0, hide = (below >= a[1] - 0.05 ? 8 : 0) | (above >= b[1] - 0.05 || b[1] < 0.06 ? 4 : 0);
      this.add({ from: [x - r, a[0], z - r * flat], to: [x + r, b[0], z + r * flat], tex: t, tint, cut: seed, round: sides, ...(Math.abs(k - 1) > 0.004 ? { taper: [k, k] as const } : {}), swell: bend, ...rest, hide: (rest.hide ?? 0) | hide });
    });
  }
  /** One facet between four corners, against the clock for whoever looks at it. Curved ones: `bend` across and `swell` upwards, both hollow if `bend` is less than nothing. */
  facet(a: V3, b: V3, c: V3, d: V3, tex: number | string, tint = 0, o: Extra = {}) {
    const far = (p: V3, q: V3) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), w = (far(a, b) + far(d, c)) / 2, h = (far(a, d) + far(b, c)) / 2;
    return this.part(0, 0, 0, w, h, 0, tex, tint, { hide: 0b101111, grain: 1, frame: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], ...o, warp: ([x, y]) => { const u = x / w, t = y / h; return [0, 1, 2].map((i) => (a[i]! * (1 - u) + b[i]! * u) * (1 - t) + (d[i]! * (1 - u) + c[i]! * u) * t) as V3; } });
  }
  /** A round bar between two points. */
  rod(a: V3, b: V3, r: number, tex: number | string = METAL, tint = BRASS, sides = 6, o: Extra & { thin?: number } = {}) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), { thin = 1, ...rest } = o;
    return this.add({ from: [-r, 0, -r], to: [r, l, r], tex: typeof tex === 'string' ? mat(tex) : tex, tint, cut: this.seed(), round: sides, ...(thin !== 1 ? { taper: [thin, thin] as const } : {}), frame: between(a, b), ...rest });
  }
  /** A round bar bent through all these points, all in one piece: where it bends the two sides meet on the mitre. `closed`: it comes back to where it began. `flat`: how high it is for its width. */
  tube(points: readonly V3[], r: number, tex: number | string = METAL, tint = BRASS, sides = 6, o: Extra & { closed?: boolean; flat?: number } = {}) {
    const { closed = false, flat = 1, ...rest } = o, n = points.length, last = closed ? n : n - 1, P = (i: number) => points[(i + n) % n]!, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], less = (a: V3, b: V3, k: number): V3 => [a[0] - b[0] * k, a[1] - b[1] * k, a[2] - b[2] * k];
    const way = Array.from({ length: last }, (_, i) => unit(less(P(i + 1), P(i), 1))), ways = (i: number) => (closed ? way[(i + last) % last]! : way[Math.max(0, Math.min(last - 1, i))]!), seed = this.seed(), w = 2 * r * Math.sin(Math.PI / sides);
    const d0 = way[0]!, X = Math.abs(d0[1]) > 0.7 ? unit(less([1, 0, 0], d0, d0[0])) : unit(cross([0, 1, 0], d0)), Y = cross(d0, X);
    let off = Array.from({ length: sides }, (_, k): V3 => { const a = ((k - 0.5) * Math.PI * 2) / sides, c = Math.cos(a) * r, s = Math.sin(a) * r; return [X[0] * c + Y[0] * s, X[1] * c + Y[1] * s, X[2] * c + Y[2] * s]; });
    const rings: V3[][] = [];
    for (let i = 0; i <= last; i++) { const d = ways(i - 1), e = ways(i), m = unit(less(d, e, -1)); off = off.map((p) => less(p, d, dot(p, m) / dot(d, m))); const at = P(i); rings.push(off.map((p) => [at[0] + p[0], at[1] + p[1] * flat, at[2] + p[2]])); off = off.map((p) => less(p, e, dot(p, e))); }
    for (let i = 0; i < last; i++) for (let k = 0; k < sides; k++) {
      const A = rings[i]!, B = rings[i + 1]!, q = (k + 1) % sides, mid = P(i), a = A[k]!, b = A[q]!, out = unit(less(less([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], mid, 1), way[i]!, 0)), t = less(ways(i + 1), ways(i - 1), 1);
      this.facet(a, b, B[q]!, B[k]!, tex, tint, { bend: 180 / sides, swell: Math.max(-28, Math.min(24, -dot(out, t) * 14.3)), cut: ((seed + Math.round(k * w)) & 15) | (seed & 240), ...rest });
    }
    if (!closed) for (const [ring, back] of [[rings[0]!, true], [rings[last]!, false]] as const) for (let k = 0; k + 2 <= sides; k += 2) { const L = [ring[0]!, ring[k]!, ring[k + 1]!, ring[(k + 2) % sides]!] as const; this.facet(...(back ? [L[3], L[2], L[1], L[0]] as const : L), tex, tint, { cut: seed, ...rest }); }
  }
  /** Thin stuff bent into shape: handles, spouts, the arms of a chandelier. */
  wire(points: readonly V3[], r: number, tint = BRASS, sides = 5, tex: number | string = METAL) { this.tube(points, r, tex, tint, sides); }
  /** A ring around an upright line. */
  ring(x: number, y: number, z: number, r: number, thick: number, tint = BRASS, n = 10, tex: number | string = METAL) { this.tube(Array.from({ length: n }, (_, i): V3 => [x + Math.sin((i * 6.2832) / n) * r, y, z + Math.cos((i * 6.2832) / n) * r]), thick, tex, tint, 5, { closed: true }); }
  /** The same lying on its back, so that what was its top looks out at whoever stands before it: dials, wheels, rosettes. */
  dial(x: number, y: number, z: number, profile: Profile, tex: number | string = METAL, tint = BRASS, sides = 10, o: Extra & { flat?: number } = {}) { this.group(facingOut(x, y, z), () => this.lathe(0, 0, profile, tex, tint, sides, o)); }
  /** A knob to pull at. */
  knob(x: number, y: number, z: number, r = 0.55, tint = BRASS) { this.dial(x, y, z, [[0, r * 0.6], [0.35, r], [0.8, r * 0.7]], METAL, tint, 8); }
  /** A bow to pull at, lying across or standing upright. */
  pull(x: number, y: number, z: number, w: number, upright = false, tint = BRASS) {
    const h = w / 2, p = (a: number, d: number): V3 => (upright ? [x, y + a, z + d] : [x + a, y, z + d]);
    this.rod(p(-h, 0), p(-h, 0.9), 0.24, METAL, tint, 5, { hide: 8 | 4 }); this.rod(p(h, 0), p(h, 0.9), 0.24, METAL, tint, 5, { hide: 8 | 4 }); this.rod(p(-h - 0.25, 0.85), p(h + 0.25, 0.85), 0.27, METAL, tint, 6);
  }
  /** The front of a door: four boards around a field that stands back, with a raised middle. `z` is how far out it comes. */
  panel(x0: number, y0: number, x1: number, y1: number, z: number, w = 1.5, field: { tex: number | string; tint: number; glass?: boolean } | null = null) {
    this.board(x0, y0, z - 0.9, x0 + w, y1, z); this.board(x1 - w, y0, z - 0.9, x1, y1, z); this.board(x0 + w, y0, z - 0.9, x1 - w, y0 + w, z); this.board(x0 + w, y1 - w, z - 0.9, x1 - w, y1, z);
    if (field?.glass) { this.glass(x0 + w, y0 + w, z - 0.55, x1 - w, y1 - w, z - 0.35, { hide: 0b101111 }); return; }
    const back = z - 0.65; if (field) this.part(x0 + w, y0 + w, back - 0.5, x1 - w, y1 - w, back, field.tex, field.tint); else this.board(x0 + w, y0 + w, back - 0.5, x1 - w, y1 - w, back, { grain: y1 - y0 > x1 - x0 ? 1 : 0 });
    if (!field && x1 - x0 > w * 2 + 2.4 && y1 - y0 > w * 2 + 2.4) this.board(x0 + w + 0.9, y0 + w + 0.9, back, x1 - w - 0.9, y1 - w - 0.9, back + 0.35, { soft: 3, grain: y1 - y0 > x1 - x0 ? 1 : 0 });
  }
  /** The front of a drawer with something to pull at. */
  drawer(x0: number, y0: number, x1: number, y1: number, z: number, handle: 'knob' | 'knobs' | 'pull' | 'none' = 'knobs') {
    this.board(x0, y0, z - 0.5, x1, y1, z, { soft: 2, grain: 0 });
    const m = (x0 + x1) / 2, h = (y0 + y1) / 2, w = x1 - x0; if (handle === 'knobs') { this.knob(m - w * 0.27, h, z); this.knob(m + w * 0.27, h, z); } else if (handle === 'knob') this.knob(m, h, z); else if (handle === 'pull') this.pull(m, h, z, Math.min(3, w * 0.4));
  }

  /**
   * Cloth that hangs in folds from a to b, seen from above, with the outer side on the right hand of whoever walks that way: one closed sheet of ridges, valleys and what lies between them.
   * `flare`: how far it stands off at the bottom. `ends`: how much wider it gets there at both ends for every bit it stands off, so that it goes around a corner. `hem`: height and colour of a border.
   * `lies`: flat at the top, as over the edge of a table. Folds that belong together have `n` a whole number.
   * `foot`: gathered or falling apart on its way down: where its two ends are at the bottom, measured from a, and how deep the folds are there.
   */
  folds(a: readonly [number, number], b: readonly [number, number], y0: number, y1: number, n: number, deep: number, o: Extra & { flare?: number; ends?: readonly [number, number]; hem?: readonly [number, number]; lies?: boolean; foot?: readonly [number, number, number] } = {}) {
    const { flare = 0, ends = [0, 0], hem, lies = false, foot, tex = WEAVE, tint = this.cloth, ...rest } = o, dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, h = y1 - y0, m = n * 4, step = l / m;
    const wave = (i: number) => deep * (0.5 - 0.5 * Math.cos((i + 0.5) * Math.PI * 0.5)), out = wave(0) + flare, turn = (Math.atan2(deep * 0.7071, step) * 180) / Math.PI * (lies ? 0.75 : 1);
    // where the sheet is at the i-th crease, t = 0 at the bottom and 1 at the top
    const at = (i: number, t: number): V3 => { const q = i / m, low = foot ? foot[0] + (foot[1] - foot[0]) * q : q * l + (ends[1] * q - ends[0] * (1 - q)) * out; return [low + (q * l - low) * t, y0 + h * t, (wave(i) * (foot ? foot[2] / deep : 1) + flare) * (1 - t) + (lies ? 0 : wave(i)) * t]; };
    this.group([ux, 0, -uz, a[0], 0, 1, 0, 0, uz, 0, ux, a[1]], () => {
      for (let i = 0; i < m; i++) for (const [t0, t1, dye] of hem ? [[0, hem[0] / h, hem[1]], [hem[0] / h, 1, tint]] as const : [[0, 1, tint]] as const) {
        const A = at(i, t0), B = at(i + 1, t0), C = at(i + 1, t1), D = at(i, t1), H = h * (t1 - t0), kind = i % 4;
        this.part(0, 0, 0, step, H, 0, tex as number, dye, { hide: 0b001111, grain: 1, cut: Math.round((i / m) * l) & 15, bend: kind === 1 ? turn : kind === 3 ? -turn : 0, ...rest, warp: ([x, y]) => { const u = x / step, t = y / H; return [0, 1, 2].map((c) => (A[c]! * (1 - u) + B[c]! * u) * (1 - t) + (D[c]! * (1 - u) + C[c]! * u) * t) as V3; } });
      }
    });
  }

  /** Hands the piece over, turned to where it should look. `open`: sides on which it goes on in the next block. */
  done(facing = 0, open = 0): ModelBox[] { hidden(this.parts, open); return facing ? rotateBoxes(this.parts, facing) : this.parts; }
}
