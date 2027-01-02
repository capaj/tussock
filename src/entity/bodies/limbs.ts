import { clamp } from '../../core/math.ts';

/*
 * Turns in space, and limbs of two parts that reach for something: whoever knows where a foot or a hand has to be gets the angles of thigh and knee,
 * or of arm and elbow, from here. A turn is three directions, one after the other: where it takes x, y and z.
 */

export type Turn = Float64Array;
export type Vec = Float64Array;
export const turn = (): Turn => Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
export const vec = (x = 0, y = 0, z = 0): Vec => Float64Array.of(x, y, z);

/** The turn of a bone with these angles, in the order YXZ. */
export function bent(out: Turn, x: number, y: number, z: number): Turn {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  out[0] = c * e + d * b * f; out[1] = a * f; out[2] = c * b * f - d * e;
  out[3] = d * b * e - c * f; out[4] = a * e; out[5] = d * f + c * b * e;
  out[6] = a * d; out[7] = -b; out[8] = a * c;
  return out;
}
/** The angles of such a turn. */
export function angles(m: Turn, out: Vec): Vec {
  const s = clamp(-m[7]!, -1, 1);
  out[0] = Math.asin(s);
  if (Math.abs(s) < 0.99999) { out[1] = Math.atan2(m[6]!, m[8]!); out[2] = Math.atan2(m[1]!, m[4]!); } else { out[1] = Math.atan2(-m[2]!, m[0]!); out[2] = 0; }
  return out;
}
/** First b, then a. */
export function times(out: Turn, a: Turn, b: Turn): Turn {
  for (let i = 0; i < 9; i += 3) { const x = b[i]!, y = b[i + 1]!, z = b[i + 2]!; for (let j = 0; j < 3; j++) out[i + j] = a[j]! * x + a[3 + j]! * y + a[6 + j]! * z; }
  return out;
}
/** What b is when one has turned by a already. */
export function within(out: Turn, a: Turn, b: Turn): Turn {
  for (let i = 0; i < 9; i += 3) { const x = b[i]!, y = b[i + 1]!, z = b[i + 2]!; for (let j = 0; j < 3; j++) out[i + j] = a[j * 3]! * x + a[j * 3 + 1]! * y + a[j * 3 + 2]! * z; }
  return out;
}
/** Takes a direction along, and back. */
export function carry(out: Vec, m: Turn, x: number, y: number, z: number): Vec { for (let j = 0; j < 3; j++) out[j] = m[j]! * x + m[3 + j]! * y + m[6 + j]! * z; return out; }
export function back(out: Vec, m: Turn, x: number, y: number, z: number): Vec { for (let j = 0; j < 3; j++) out[j] = m[j * 3]! * x + m[j * 3 + 1]! * y + m[j * 3 + 2]! * z; return out; }
/** Makes it one long. What has no length becomes `or`. */
export function unit(v: Vec, or: readonly [number, number, number] = [0, 1, 0]): Vec {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!);
  if (l < 1e-6) v.set(or); else { v[0]! /= l; v[1]! /= l; v[2]! /= l; }
  return v;
}
/** The turn that takes y to `up` and x as close to `side` as that allows. */
export function frame(out: Turn, up: Vec, side: Vec): Turn {
  let [x, y, z] = [side[0]!, side[1]!, side[2]!];
  const d = x * up[0]! + y * up[1]! + z * up[2]!;
  x -= d * up[0]!; y -= d * up[1]!; z -= d * up[2]!;
  let l = Math.hypot(x, y, z);
  if (l < 1e-5) { const flat = Math.abs(up[1]!) > 0.9; x = flat ? 1 - up[0]! * up[0]! : -up[1]! * up[0]!; y = flat ? -up[0]! * up[1]! : 1 - up[1]! * up[1]!; z = flat ? -up[0]! * up[2]! : -up[1]! * up[2]!; l = Math.hypot(x, y, z); }
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  out[3] = up[0]!; out[4] = up[1]!; out[5] = up[2]!;
  out[6] = out[1]! * out[5]! - out[2]! * out[4]!; out[7] = out[2]! * out[3]! - out[0]! * out[5]!; out[8] = out[0]! * out[4]! - out[1]! * out[3]!;
  return out;
}

const u = vec(), w = vec();
/**
 * Bends a limb that hangs down when nothing is asked of it, so that its end gets from where it is fastened to (x, y, z): `l1` and `l2` are the
 * lengths of its two parts, `way` is 1 for knees, which bend to the front, and -1 for elbows. The joint comes out on the side of `pole`. Writes the
 * turn of the upper part and returns the angle of the joint. What is too far away it only points at.
 */
export function limb(out: Turn, l1: number, l2: number, way: 1 | -1, x: number, y: number, z: number, px: number, py: number, pz: number): number {
  const far = Math.hypot(x, y, z), d = clamp(far, Math.abs(l1 - l2) + 0.03, (l1 + l2) * 0.9999), k = way * Math.acos(clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1));
  u[0] = x; u[1] = y; u[2] = z; unit(u, [0, -1, 0]);
  let dot = px * u[0]! + py * u[1]! + pz * u[2]!;
  w[0] = px - dot * u[0]!; w[1] = py - dot * u[1]!; w[2] = pz - dot * u[2]!;
  if (Math.hypot(w[0]!, w[1]!, w[2]!) < 1e-4) { dot = way * u[2]!; w[0] = -dot * u[0]!; w[1] = -dot * u[1]!; w[2] = way - dot * u[2]!; }
  unit(w, [1, 0, 0]);
  // the end and the joint as the upper part sees them
  const ey = (-l1 - l2 * Math.cos(k)) / d, ez = (-l2 * Math.sin(k)) / d, fy = way * ez, fz = -way * ey, side = ey * fz - ez * fy;
  out[0] = (u[1]! * w[2]! - u[2]! * w[1]!) * side; out[1] = (u[2]! * w[0]! - u[0]! * w[2]!) * side; out[2] = (u[0]! * w[1]! - u[1]! * w[0]!) * side;
  for (let j = 0; j < 3; j++) { out[3 + j] = u[j]! * ey + w[j]! * fy; out[6 + j] = u[j]! * ez + w[j]! * fz; }
  return k;
}
