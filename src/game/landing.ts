import * as B from '../world/blocks.ts';
import { Mover, free, moveBy, sense, type Get } from './physics.ts';
import { FACING } from './places.ts';

/** Somebody another person comes to see. */
export interface Host { x: number; y: number; z: number; yaw: number; flying: boolean }

const REACH = 3, TALL = 1.8, WIDE = 0.6;
/** Every column within reach. */
const AROUND = Array.from({ length: (REACH * 2 + 1) ** 2 }, (_, i) => [(i % (REACH * 2 + 1)) - REACH, Math.floor(i / (REACH * 2 + 1)) - REACH] as const).filter(([x, z]) => (x || z) && Math.hypot(x, z) < REACH + 0.5);

/** Lets a body down from a height until it stands or swims. False if there is no room for it, no ground close below, or magma. */
function lower(get: Get, m: Mover, x: number, y: number, z: number, most: number): boolean {
  if (!free(get, x, y, z, m.w, m.h)) return false;
  m.put(x, y, z);
  for (let d = 0; d <= most; d += 0.5) {
    sense(get, m, 0);
    if (m.hot > 0) return false;
    if (m.wet > 0.9) { if (free(get, m.x, m.y + m.wet - 0.9, m.z, m.w, m.h)) m.y += m.wet - 0.9; return true; } // unless there is ice above
    moveBy(get, m, 0, -0.5, 0);
    if (m.onGround) { sense(get, m, 0); return m.hot === 0; }
  }
  return false;
}
/** Could something small get across, without a wall, a window or a closed door in between? */
function open(get: Get, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay, bz - az) / 0.2);
  for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; if (!free(get, ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, 0.1, 0.1)) return false; }
  return true;
}

/**
 * A place to arrive at beside somebody: a step or two away, where they are looking if there is room, in sight of them and safe
 * to stand on, or in the air next to whoever flies. Null if there is none, as at the bottom of a narrow shaft.
 */
export function beside(get: Get, host: Host, others: readonly { x: number; y: number; z: number }[] = []): [number, number, number] | null {
  const m = new Mover(WIDE, TALL), fx = -Math.sin(host.yaw), fz = -Math.cos(host.yaw), { x: hx, z: hz } = host;
  let { y: hy } = host;
  if (!host.flying) { // whoever jumps or falls comes down sooner or later
    if (lower(get, m, hx, hy, hz, 200)) hy = m.y;
  }
  const level = Math.floor(hy), starts = host.flying ? [hy] : [level + 1, hy, level, level - 1, level - 2];
  let best: [number, number, number] | null = null, least = Infinity;
  for (const [i, j] of AROUND) {
    const x = Math.floor(hx) + i + 0.5, z = Math.floor(hz) + j + 0.5, dx = x - hx, dz = z - hz, away = Math.hypot(dx, dz);
    if (away < 0.9) continue;
    const far = Math.abs(away - 2) - ((dx * fx + dz * fz) / away) * 1.5;
    for (const from of starts) {
      if (host.flying ? !free(get, x, from, z, WIDE, TALL) : !lower(get, m, x, from, z, 1)) continue;
      const y = host.flying ? from : m.y;
      if (!open(get, hx, hy + 1.5, hz, x, y + 1.5, z)) continue;
      const foot = (dy: number) => get(Math.floor(x), Math.floor(y + dy), Math.floor(z)) & 255;
      let cost = far + Math.abs(y - hy) * 1.2;
      if (!open(get, hx, hy + 0.7, hz, x, y + 0.7, z)) cost += 3; // on the other side of a fence
      if (!host.flying && m.wet > 0.3) cost += 6;
      if (B.LOW[foot(0.02)]) cost += 2; // rails and pressure plates
      if (!host.flying && foot(-0.1) === B.CACTUS) cost += 8;
      for (const o of others) if (Math.abs(o.y - y) < TALL && Math.hypot(o.x - x, o.z - z) < 0.8) cost += 4;
      if (cost < least) { least = cost; best = [x, y, z]; }
      break;
    }
  }
  return best;
}

/** Around something that stands there: quarter turns from its front, and steps to the side. */
const ROUND = [[0, 0], [0, 1], [0, -1], [1, 0], [3, 0], [2, 1], [2, -1], [2, 0]] as const, SIDES_FIRST = [...ROUND.slice(1), ROUND[0]];
/**
 * Where somebody arrives at something that stands there and faces that way: in front of it if there is room, else beside or behind it, and on top of it when
 * nothing else is left. They have their back to it. Those who only come along keep to its sides, a little further off the bigger they are. Null if it is walled in.
 */
export function before(get: Get, x: number, y: number, z: number, facing: number, others: readonly { x: number; y: number; z: number }[] = [], along: { w: number; h: number } | null = null): { x: number; y: number; z: number; yaw: number } | null {
  const m = new Mover(along?.w ?? WIDE, along?.h ?? TALL), out = m.w > 0.95 ? 2 : 1;
  for (const crowded of [false, true]) for (const [turn, aside] of along ? SIDES_FIRST : ROUND) {
    const [dx, dz] = FACING[(facing + turn) & 3]!, [sx, sz] = FACING[(facing + turn + 1) & 3]!, X = x + (dx + sx * aside) * out + 0.5, Z = z + (dz + sz * aside) * out + 0.5;
    if (![y + 1, y, y - 1, y - 2].some((from) => lower(get, m, X, from, Z, 1)) || (!crowded && others.some((o) => Math.abs(o.y - m.y) < TALL && Math.hypot(o.x - X, o.z - Z) < 0.8))) continue;
    return { x: m.x, y: m.y, z: m.z, yaw: Math.atan2(-dx, -dz) };
  }
  return lower(get, m, x + 0.5, y + 2.05, z + 0.5, 1) ? { x: m.x, y: m.y, z: m.z, yaw: Math.atan2(-FACING[facing & 3]![0], -FACING[facing & 3]![1]) } : null;
}
