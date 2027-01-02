import { clamp } from '../../core/math.ts';
import type { V3 } from '../flesh.ts';

/* How movements go over from one thing to the next. `u` is a moment, mostly 0..1 within one round of something that goes round and round. */

/** From 0 to 1 with a soft start and a soft end. */
export const soft = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
/** 0 before `a`, 1 after `b`. */
export const ramp = (u: number, a: number, b: number) => soft((u - a) / (b - a));
/** Comes between `a` and `b` and goes again between `c` and `d`. */
export const spell = (u: number, a: number, b: number, c: number, d: number) => ramp(u, a, b) * (1 - ramp(u, c, d));
/** Up and down again between two moments, like a jump. */
export const arc = (u: number, a: number, b: number) => (u <= a || u >= b ? 0 : Math.sin(((u - a) / (b - a)) * Math.PI));
/** A number 0..1 that is always the same for the same two. */
export const dice = (n: number, seed: number) => { const x = Math.sin(n * 12.9898 + seed * 78.233 + 1.7) * 43758.5453; return x - Math.floor(x); };

type Key = readonly [at: number, value: number];
type Spot = readonly [at: number, x: number, y: number, z: number];
/** Which of these moments was the last one, and how far it is to the next. */
function between(u: number, k: readonly (readonly [number, ...number[]])[]): [number, number] {
  if (u <= k[0]![0]) return [0, 0];
  for (let i = 1; i < k.length; i++) if (u < k[i]![0]) return [i - 1, soft((u - k[i - 1]![0]) / (k[i]![0] - k[i - 1]![0]))];
  return [k.length - 1, 0];
}
/** A value that is something else at certain moments, and on its way there in between. */
export function keys(u: number, ...k: readonly Key[]): number {
  const [i, t] = between(u, k), a = k[i]![1];
  return t ? a + (k[i + 1]![1] - a) * t : a;
}
/** The same for a place or a direction. */
export function path(u: number, ...k: readonly Spot[]): V3 {
  const [i, t] = between(u, k), a = k[i]!, b = k[Math.min(i + 1, k.length - 1)]!;
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}
/** Part of the way from one place to another. */
export const mid = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
