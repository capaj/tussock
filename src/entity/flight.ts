import { Rng, rand3, saturate, smoothstep } from '../core/math.ts';

/** What something small is doing. */
export const Act = { Perch: 0, Walk: 1, Swim: 2, Fly: 3, Ring: 4, Flit: 5, Bloom: 6, Cling: 7, Hover: 8, Fall: 9, Feed: 10, Paddle: 11 } as const;

/**
 * What one small creature does for the next few seconds. Everybody who knows the plan works out the same movement from it,
 * so a server only has to say something when a creature makes up its mind. Lengths in metres, time in ticks.
 */
export interface Plan {
  act: number;
  /** The tick it begins with, and how long it takes. */
  t0: number;
  span: number;
  /** Where it begins and how fast. */
  x: number; y: number; z: number;
  u: number; v: number; w: number;
  /** Where it ends and how fast. When circling: the middle, and how the middle drifts. */
  X: number; Y: number; Z: number;
  U: number; V: number; W: number;
  /** Flying: speed and height of the arc. Circling: radians per tick and swaying up and down. Flitting: how far it strays, and dice. Else: where it looks, and dice. */
  a: number;
  b: number;
  way?: Way;
  legs?: Leg[];
}

/** How a kind moves. */
export interface Motion {
  /** Ticks until it is at full speed. */
  quick: number;
  /** Height and length of the waves in which it flies. */
  wave?: readonly [number, number];
  /** Hops on the ground instead of walking. */
  hops?: boolean;
  /** Metres of a hop, or per tick on foot and in the water. */
  step: number;
  /** Ticks between two restless moments while it sits. */
  idle: number;
}

/** Where a plan has taken its creature. */
export interface Spot {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Which way it looks: 0 is +z. */
  yaw: number;
  /** Radians per tick it turns by. */
  turn: number;
  air: boolean;
  swim: boolean;
  /** 0..1 beak on the ground, under water or against the bark. */
  peck: number;
  /** Metres walked, and metres per tick. */
  stride: number;
  pace: number;
  /** Phase of the wave it flies in; NaN without. */
  wave: number;
  /** Ticks since it began and until it ends. */
  past: number;
  left: number;
}
export const spot = (): Spot => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, turn: 0, air: false, swim: false, peck: 0, stride: 0, pace: 0, wave: NaN, past: 0, left: 0 });

/** Still: nothing but a place to be at. */
export const rest = (act: number, t0: number, span: number, x: number, y: number, z: number, a: number, b = 0): Plan => ({ act, t0, span, x, y, z, u: 0, v: 0, w: 0, X: x, Y: y, Z: z, U: 0, V: 0, W: 0, a, b });

// ------------------------------------------------------------------ flights from place to place

/** A flight measured: length up to every knot, and how it speeds up and brakes. */
interface Way { len: Float64Array; far: number; s0: number; s1: number; c: number; acc: number; dec: number; ta: number; tm: number; tb: number; total: number }
const KNOTS = 24, P = new Float64Array(6), Q = new Float64Array(6);

/** Place and direction at a fraction of the curve. */
function bend(p: Plan, s: number, o: Float64Array) {
  const L = Math.max(0.3, Math.hypot(p.X - p.x, p.Y - p.y, p.Z - p.z)), ka = L / (Math.hypot(p.u, p.v, p.w) || 1), kb = L / (Math.hypot(p.U, p.V, p.W) || 1), s2 = s * s, s3 = s2 * s;
  const a = 2 * s3 - 3 * s2 + 1, b = (s3 - 2 * s2 + s) * ka, c = 3 * s2 - 2 * s3, d = (s3 - s2) * kb, da = 6 * s2 - 6 * s, db = (3 * s2 - 4 * s + 1) * ka, dd = (3 * s2 - 2 * s) * kb, r = 1 - s;
  o[0] = a * p.x + b * p.u + c * p.X + d * p.U; o[1] = a * p.y + b * p.v + c * p.Y + d * p.V + p.b * 16 * s2 * r * r; o[2] = a * p.z + b * p.w + c * p.Z + d * p.W;
  o[3] = da * (p.x - p.X) + db * p.u + dd * p.U; o[4] = da * (p.y - p.Y) + db * p.v + dd * p.V + p.b * 32 * s * r * (1 - 2 * s); o[5] = da * (p.z - p.Z) + db * p.w + dd * p.W;
}
function measure(p: Plan, m: Motion): Way {
  const len = new Float64Array(KNOTS + 1);
  bend(p, 0, P);
  let x = P[0]!, y = P[1]!, z = P[2]!;
  for (let i = 1; i <= KNOTS; i++) { bend(p, i / KNOTS, P); len[i] = len[i - 1]! + Math.hypot(P[0]! - x, P[1]! - y, P[2]! - z); x = P[0]!; y = P[1]!; z = P[2]!; }
  const far = Math.max(len[KNOTS]!, 1e-3), s0 = Math.hypot(p.u, p.v, p.w), s1 = Math.hypot(p.U, p.V, p.W), acc = Math.max(p.a, 0.02) / m.quick, dec = acc / 1.25;
  let c = Math.max(p.a, 0.02);
  if (Math.abs(c * c - s0 * s0) / (2 * acc) + Math.abs(c * c - s1 * s1) / (2 * dec) > far) c = Math.sqrt((2 * far + (s0 * s0) / acc + (s1 * s1) / dec) / (1 / acc + 1 / dec));
  if (c < Math.max(s0, s1) - 1e-6 && Math.abs(c * c - s0 * s0) / (2 * acc) + Math.abs(c * c - s1 * s1) / (2 * dec) > far) { const total = (2 * far) / Math.max(1e-3, s0 + s1); return { len, far, s0, s1, c, acc: (s1 - s0) / total, dec: 0, ta: total, tm: 0, tb: 0, total }; }
  const up = c >= s0 ? acc : -acc, down = s1 >= c ? dec : -dec, ta = Math.abs(c - s0) / acc, tb = Math.abs(c - s1) / dec, tm = Math.max(0, (far - ((s0 + c) / 2) * ta - ((s1 + c) / 2) * tb) / c);
  return { len, far, s0, s1, c, acc: up, dec: down, ta, tm, tb, total: ta + tm + tb };
}
const wayOf = (p: Plan, m: Motion) => (p.way ??= measure(p, m));

function fly(p: Plan, t: number, m: Motion, o: Spot) {
  const k = wayOf(p, m), late = Math.max(0, t - k.total), at = Math.max(0, Math.min(t, k.total)), t1 = at - k.ta, t2 = t1 - k.tm, da = ((k.s0 + (k.tb || k.tm ? k.c : k.s1)) / 2) * k.ta;
  const d = Math.min(k.far, t1 < 0 ? k.s0 * at + 0.5 * k.acc * at * at : t2 < 0 ? da + k.c * t1 : da + k.c * k.tm + k.c * t2 + 0.5 * k.dec * t2 * t2), v = Math.max(0, t1 < 0 ? k.s0 + k.acc * at : t2 < 0 ? k.c : k.c + k.dec * t2);
  let i = Math.min(KNOTS - 1, Math.floor((d / k.far) * KNOTS));
  while (i > 0 && k.len[i]! > d) i--;
  while (i < KNOTS - 1 && k.len[i + 1]! < d) i++;
  const s = saturate((i + (d - k.len[i]!) / Math.max(1e-9, k.len[i + 1]! - k.len[i]!)) / KNOTS);
  bend(p, s, P);
  const l = Math.hypot(P[3]!, P[4]!, P[5]!) || 1, e = 0.04, s0 = Math.max(0, s - e), s1 = Math.min(1, s + e);
  o.vx = (P[3]! / l) * v; o.vy = (P[4]! / l) * v; o.vz = (P[5]! / l) * v;
  o.x = P[0]! + (late && k.s1 > 0.1 ? o.vx * late : 0); o.y = P[1]! + (late && k.s1 > 0.1 ? o.vy * late : 0); o.z = P[2]! + (late && k.s1 > 0.1 ? o.vz * late : 0);
  bend(p, s0, P); bend(p, s1, Q);
  o.yaw = Math.atan2(o.vx || p.X - p.x, o.vz || p.Z - p.z);
  const a0 = Math.atan2(P[3]!, P[5]!), a1 = Math.atan2(Q[3]!, Q[5]!), dl = Math.hypot(Q[0]! - P[0]!, Q[1]! - P[1]!, Q[2]! - P[2]!);
  o.turn = dl > 1e-4 && Math.hypot(o.vx, o.vz) > 0.02 ? (Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)) / dl) * v : 0;
  if (m.wave && !late) { const q = (6.2831853 * d) / m.wave[1], w = smoothstep(0.5, 3.5, d) * smoothstep(0.5, 4, k.far - d); o.wave = q; o.y += m.wave[0] * Math.sin(q) * w; o.vy += (m.wave[0] * Math.cos(q) * w * 6.2831853 * v) / m.wave[1]; }
  o.air = true;
}

/** Plans a flight that leaves with one speed and arrives with another. */
export function flight(t0: number, from: { x: number; y: number; z: number; vx: number; vy: number; vz: number }, to: { x: number; y: number; z: number; vx: number; vy: number; vz: number }, speed: number, arc: number, m: Motion): Plan {
  const p: Plan = { act: Act.Fly, t0, span: 0, x: from.x, y: from.y, z: from.z, u: from.vx, v: from.vy, w: from.vz, X: to.x, Y: to.y, Z: to.z, U: to.vx, V: to.vy, W: to.vz, a: speed, b: arc };
  p.span = Math.max(1, Math.ceil(wayOf(p, m).total));
  return p;
}

// ------------------------------------------------------------------ on foot and in the water

/** One stretch: from here to there, or a pause. */
export interface Leg { t: number; n: number; x0: number; z0: number; x1: number; z1: number; yaw: number; peck: number; stride: number }

/** The whole walk. Whoever plans it has it cut short where `fits` says no; all others work out the same walk from the plan alone. */
export function legsOf(p: Plan, m: Motion, fits?: (x: number, z: number) => boolean): Leg[] {
  if (p.legs) return p.legs;
  const r = new Rng(p.b * 7919 + 13), out: Leg[] = [], swims = p.act === Act.Swim;
  let t = 0, x = p.x, z = p.z, yaw = p.a, stride = 0;
  const go = (d: number, n: number) => {
    const nx = x + Math.sin(yaw) * d, nz = z + Math.cos(yaw) * d;
    if (t >= p.span) return;
    if (fits && !fits(nx, nz)) { p.span = Math.floor(t); return; }
    out.push({ t, n, x0: x, z0: z, x1: nx, z1: nz, yaw, peck: 0, stride });
    x = nx; z = nz; t += n; stride += d;
  };
  const wait = (n: number, peck: number) => { if (t < p.span) out.push({ t, n, x0: x, z0: z, x1: x, z1: z, yaw, peck, stride }); t += n; };
  for (let k = 0; t < p.span && k < 40; k++) {
    yaw += r.range(-1, 1) * (k ? 1.1 : 0.4);
    if (m.hops && !swims) { go(m.step * r.range(0.75, 1.2), 3.2); for (let n = r.int(0, 3); n > 0; n--) { t += r.range(0.4, 2.4); yaw += r.range(-0.25, 0.25); go(m.step * r.range(0.75, 1.2), 3.2); } }
    else { const d = swims ? r.range(0.5, 1.8) : r.range(0.3, 1.2); go(d, d / (m.step * r.range(0.8, 1.15))); }
    if (swims) wait(r.chance(0.3) ? r.range(26, 48) : r.range(4, 18), r.chance(0.34) ? 1 : 0); else wait(r.range(7, 26), r.chance(0.62) ? r.int(1, 4) : 0);
  }
  return (p.legs = out);
}
function walk(p: Plan, t: number, m: Motion, o: Spot) {
  const legs = legsOf(p, m), swims = p.act === Act.Swim;
  let l: Leg | undefined;
  for (const q of legs) { if (q.t > t && l) break; l = q; }
  if (!l) { o.yaw = p.a; o.swim = swims; return; }
  const s = saturate((t - l.t) / l.n), d = Math.hypot(l.x1 - l.x0, l.z1 - l.z0), k = m.hops && !swims ? s : s * s * (3 - 2 * s), going = d > 1e-6 && s < 1;
  o.x = l.x0 + (l.x1 - l.x0) * k; o.z = l.z0 + (l.z1 - l.z0) * k; o.yaw = l.yaw; o.stride = l.stride + d * k;
  if (going) { o.pace = d / l.n; o.vx = ((l.x1 - l.x0) / l.n) * (m.hops ? 1 : 6 * s * (1 - s)); o.vz = ((l.z1 - l.z0) / l.n) * (m.hops ? 1 : 6 * s * (1 - s)); if (m.hops && !swims) o.y += d * 0.95 * s * (1 - s); }
  if (l.peck) { const u = t - l.t; if (swims) o.peck = smoothstep(0, 6, u) * smoothstep(0, 6, l.n - u); else { const each = m.hops ? 6.5 : 10, i = Math.floor(u / each), q = (u - i * each) / each; if (i < l.peck && (i + 1) * each <= l.n + 1) o.peck = Math.sin(Math.PI * Math.min(1, q * 1.25)) ** 0.7; } }
  o.swim = swims;
}

// ------------------------------------------------------------------ everything

/** Which moment of unrest it is while it sits, how long ago that began, and where it has turned to. */
function fidget(p: Plan, t: number, m: Motion): [yaw: number, since: number] {
  const n = m.idle, k0 = Math.floor(t / n), dice = Math.floor(p.b) + Math.floor(p.t0) % 4096;
  let k = k0;
  while (k > 0 && rand3(dice, k, 1, 5) > 0.55) k--;
  return k <= 0 ? [p.a, 1e3] : [p.a + (rand3(dice, k, 2, 5) - 0.5) * 2.4, t - k * n];
}
/** Woodpeckers: the roll of drums that is on at this time, or -1, and how long it has been. */
export function drumming(p: Plan, t: number, m: Motion): [roll: number, since: number] {
  const k = Math.floor(t / m.idle), u = t - k * m.idle - 8;
  return u >= 0 && u < 14 && rand3(Math.floor(p.b), k, 3, 9) < 0.5 ? [k, u] : [-1, 0];
}

/** Works out where a plan has taken its creature at some moment. */
export function trace(p: Plan, now: number, m: Motion, o: Spot): Spot {
  const t = Math.max(0, now - p.t0);
  o.x = p.x; o.y = p.y; o.z = p.z; o.vx = o.vy = o.vz = o.turn = o.peck = o.stride = o.pace = 0; o.wave = NaN; o.air = o.swim = false; o.yaw = p.a; o.past = t; o.left = p.span - t;
  switch (p.act) {
    case Act.Perch: { const [yaw, since] = fidget(p, t, m); o.yaw = yaw; if (since < 3) o.y += m.step * 0.7 * (since / 3) * (1 - since / 3); break; }
    case Act.Walk: case Act.Swim: walk(p, t, m, o); break;
    case Act.Fly: fly(p, t, m, o); break;
    case Act.Ring: { // around a middle that may drift, rising or sinking slowly
      const r = Math.hypot(p.x - p.X, p.z - p.Z), q = Math.atan2(p.z - p.Z, p.x - p.X) + p.a * t, h = saturate(t / Math.max(1, p.span)), sway = 6.2831853 / 210, s = Math.sin(q), c = Math.cos(q);
      o.x = p.X + p.U * t + r * c; o.z = p.Z + p.W * t + r * s; o.y = p.y + (p.Y - p.y) * h * h * (3 - 2 * h) + p.b * Math.sin(t * sway) * smoothstep(0, 60, t) * smoothstep(0, 60, p.span - t);
      o.vx = p.U - r * s * p.a; o.vz = p.W + r * c * p.a; o.vy = ((p.Y - p.y) * 6 * h * (1 - h)) / Math.max(1, p.span) + p.b * sway * Math.cos(t * sway) * smoothstep(0, 60, t) * smoothstep(0, 60, p.span - t); o.yaw = Math.atan2(o.vx, o.vz); o.turn = -p.a; o.air = true;
      break;
    }
    case Act.Flit: case Act.Paddle: { // straight on, but blown about by its own wings; ducklings paddle the same way, only straight
      const n = Math.max(1, p.span), s = Math.min(1, t / n), s2 = s * s, s3 = s2 * s, a = 2 * s3 - 3 * s2 + 1, b = (s3 - 2 * s2 + s) * n, c = 3 * s2 - 2 * s3, d = (s3 - s2) * n, da = 6 * s2 - 6 * s, db = 3 * s2 - 4 * s + 1, dd = 3 * s2 - 2 * s, swims = p.act === Act.Paddle, win = swims ? 0 : smoothstep(0, 0.2, s) * smoothstep(1, 0.8, s) * p.a, q = p.b;
      const wild = (k: number, f: number, g: number): [number, number] => [win * (0.6 * Math.sin(q * k + t * f) + 0.4 * Math.sin(q * k * 1.7 + t * g)), win * (0.6 * f * Math.cos(q * k + t * f) + 0.4 * g * Math.cos(q * k * 1.7 + t * g))], [ox, ux] = wild(1.1, 0.29, 0.53), [oy, uy] = wild(2.3, 0.37, 0.71), [oz, uz] = wild(3.7, 0.31, 0.47);
      o.x = a * p.x + b * p.u + c * p.X + d * p.U + ox; o.y = a * p.y + b * p.v + c * p.Y + d * p.V + oy * 0.8; o.z = a * p.z + b * p.w + c * p.Z + d * p.W + oz;
      o.vx = (da * (p.x - p.X)) / n + db * p.u + dd * p.U + ux; o.vy = (da * (p.y - p.Y)) / n + db * p.v + dd * p.V + uy * 0.8; o.vz = (da * (p.z - p.Z)) / n + db * p.w + dd * p.W + uz;
      if (swims) { o.swim = true; if (Math.hypot(o.vx, o.vz) > 0.008) o.yaw = Math.atan2(o.vx, o.vz); } else { o.yaw = Math.atan2(o.vx, o.vz); o.air = true; }
      break;
    }
    case Act.Feed: { const u = t % 13; o.peck = u < 9 ? Math.abs(Math.sin((u / 9) * Math.PI * 2)) ** 0.6 : 0; break; }
    case Act.Bloom: o.yaw = p.a + 0.7 * Math.sin(t * 0.045 + p.b) + 0.3 * Math.sin(t * 0.13); o.pace = 0.004; o.stride = t * 0.004; o.peck = 0.45 + 0.45 * Math.sin(t * 0.21 + p.b * 2); break;
    case Act.Cling: { // up the trunk step by step, with a roll of drums now and then
      const k = Math.floor(t / m.idle), u = saturate((t - k * m.idle) / 5), up = (n: number) => Math.min(5, Math.max(0, n)) * 0.13;
      o.y += up(k - 1) + (up(k) - up(k - 1)) * u * u * (3 - 2 * u);
      const [roll, since] = drumming(p, t, m);
      if (roll >= 0) o.peck = 0.5 + 0.5 * Math.sin(since * 7.4);
      break;
    }
    case Act.Hover: { const q = p.b; o.x += 0.05 * Math.sin(q + t * 0.17); o.y += 0.05 * Math.sin(q * 2 + t * 0.23); o.z += 0.05 * Math.cos(q * 3 + t * 0.13); o.air = true; break; }
    case Act.Fall: { const g = 0.022, y = p.y + p.v * t - g * t * t, k = (1 - Math.pow(0.97, t)) / 0.03, down = (p.v + Math.sqrt(Math.max(0, p.v * p.v + 4 * g * (p.y - p.Y)))) / (2 * g), q = t < down ? k : (1 - Math.pow(0.97, down)) / 0.03; o.x += p.u * q; o.z += p.w * q; o.y = Math.max(p.Y, y); o.vy = t < down ? p.v - 2 * g * t : 0; o.air = t < down; break; }
  }
  return o;
}
