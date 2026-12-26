import { Rng, clamp, hash3, rand3, smoothstep } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { END, HUB, OUTER, PLATFORM, pillars, type Pillar } from '../realms.ts';
import { Biome, WORLD_H, type Terrain } from './terrain.ts';

/** A column of an island: its highest block is just below `top`, its lowest is `bottom`. Nothing at all where they are the same. */
export interface Isle { top: number; bottom: number; /** How far inside its edge, 0..1. */ in: number }
const isle: Isle = { top: 0, bottom: 0, in: 0 };
/** Side of the squares in each of which another island may lie, far out. */
const CELL = 128;

/** What there is at a place of the End. The answer is good until the next question. */
export function island(t: Terrain, x: number, z: number): Isle {
  const n = t.detail, X = x - HUB[END], r = Math.hypot(X, z);
  isle.top = isle.bottom = isle.in = 0;
  let f = 0, thick = 0, high = 0;
  if (r < 170) {
    const a = Math.atan2(z, X), rim = 112 + 16 * n.n2(Math.cos(a) * 1.7 + 3, Math.sin(a) * 1.7) + 7 * n.n2(X / 23, z / 23 + 40);
    f = 1 - r / rim; thick = 52; high = 58;
  } else if (r > OUTER) {
    const wx = X + 26 * n.n2(X / 90, z / 90), wz = z + 26 * n.n2(X / 90 + 31, z / 90 - 17), ci = Math.floor(wx / CELL), cj = Math.floor(wz / CELL);
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      if (rand3(i, 71, j, t.seed) > 0.46) continue;
      const cx = (i + 0.15 + 0.7 * rand3(i, 72, j, t.seed)) * CELL, cz = (j + 0.15 + 0.7 * rand3(i, 73, j, t.seed)) * CELL, R = 22 + 62 * rand3(i, 74, j, t.seed) ** 1.6;
      if (Math.hypot(cx, cz) < OUTER + R + 20) continue;
      const g = 1 - Math.hypot(wx - cx, wz - cz) / R;
      if (g > f) { f = g; thick = 10 + R * 0.62; high = 54 + 9 * rand3(i, 75, j, t.seed); }
    }
  }
  if (f <= 0) return isle;
  const calm = smoothstep(6, 26, r), k = smoothstep(0, 0.42, f);
  const top = high + 4.2 * k + calm * (2.6 * n.n2(X / 38 + 9, z / 38) * k + 1.1 * n.n2(X / 13, z / 13 + 5)), hang = 0.62 + 0.3 * n.n2(X / 19 - 7, z / 19) + 0.2 * n.n2(X / 7, z / 7 + 60);
  isle.top = Math.round(top);
  isle.bottom = clamp(Math.floor(isle.top - 2 - thick * Math.pow(f, 0.62) * Math.max(0.2, hang)), 1, isle.top - 1);
  isle.in = f;
  return isle;
}
/** The height at which one stands in the middle of the End, on the bottom of the bowl with the portal that leads home. */
export const heart = (t: Terrain): number => island(t, HUB[END], 0).top;

export type Put = (x: number, y: number, z: number, v: number) => void;
/** Where the squares of light of the exit are, around the pillar in its middle. */
export const BOWL: readonly (readonly [number, number])[] = Array.from({ length: 25 }, (_, i) => [(i % 5) - 2, Math.floor(i / 5) - 2] as const).filter(([x, z]) => (x || z) && Math.abs(x) + Math.abs(z) < 4);
/** The way home: a bowl of rock around a pillar. `lit`: with the portal in it. */
export function exitPortal(t: Terrain, put: Put, lit = false) {
  const y = heart(t), X = HUB[END];
  for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) {
    const d = Math.hypot(x, z);
    if (d < 4.6) put(X + x, y - 2, z, B.END_STONE);
    if (d < 3.6) put(X + x, y - 1, z, B.ROOTROCK);
    if (d < 4.6) for (let k = 0; k < 6; k++) put(X + x, y + k, z, k === 0 && d >= 2.9 && d < 3.6 ? B.ROOTROCK : B.AIR);
  }
  for (const [x, z] of BOWL) put(X + x, y, z, lit ? B.END_PORTAL : B.AIR);
  for (let k = 0; k < 4; k++) put(X, y + k, 0, B.ROOTROCK);
  for (let f = 0; f < 4; f++) put(X + [0, 1, 0, -1][f]!, y + 2, [1, 0, -1, 0][f]!, B.voxel(B.TORCH, 1 + f));
}
/** A pillar of obsidian with a crystal on it. */
export function pillar(p: Pillar, put: Put, down = 20) {
  for (let z = -p.r; z <= p.r; z++) for (let x = -p.r; x <= p.r; x++) if (x * x + z * z <= p.r * p.r + 1) for (let y = down; y < p.top; y++) put(p.x + x, y, p.z + z, B.OBSIDIAN);
  crown(p, put);
}
/** What is on top of it. */
export function crown(p: Pillar, put: Put) {
  if (p.caged) for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) for (let y = 0; y < 4; y++) { const edge = Math.max(Math.abs(x), Math.abs(z)) === 2; put(p.x + x, p.top + y, p.z + z, edge || y === 3 ? B.BARS : B.AIR); }
  put(p.x, p.top, p.z, B.ROOTROCK);
  put(p.x, p.top + 1, p.z, B.END_CRYSTAL);
}
/** Where one comes out: five by five, with room above. */
export function platform(put: Put) {
  const { x, y, z, r } = PLATFORM;
  for (let k = -r; k <= r; k++) for (let i = -r; i <= r; i++) { put(x + i, y, z + k, B.OBSIDIAN); for (let h = 1; h < 4; h++) put(x + i, y + h, z + k, B.AIR); }
}
/** A gateway in its shell of rock. */
export function gateway(x: number, y: number, z: number, put: Put) {
  for (let k = -2; k <= 2; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const side = Math.abs(i) + Math.abs(j), d = Math.abs(k);
    if (!d) put(x + i, y, z + j, side ? B.AIR : B.END_GATEWAY); else if (side <= 2 - d) put(x + i, y + k, z + j, B.ROOTROCK);
  }
}

/** A branch of a chorus plant, and what grows out of it. */
export function growChorus(r: Rng, x: number, y: number, z: number, put: Put, depth = 0) {
  const n = r.int(1, 3) + (depth ? 0 : 2);
  for (let k = 0; k < n; k++) put(x, y + k, z, B.CHORUS_PLANT);
  const top = y + n - 1;
  let arms = 0;
  if (depth < 3) for (let k = r.int(0, 3) + (depth ? 0 : 1); k > 0; k--) {
    const d = r.int(0, 3), X = x + [1, -1, 0, 0][d]!, Z = z + [0, 0, 1, -1][d]!;
    put(X, top, Z, B.CHORUS_PLANT);
    growChorus(r, X, top + 1, Z, put, depth + 1);
    arms++;
  }
  if (!arms) put(x, top + 1, z, B.voxel(B.CHORUS_PLANT, 1));
}

/** Everything of the End that falls into one chunk. */
export function generateEnd(t: Terrain, cx: number, cz: number, blocks: Uint16Array, biomes: Uint8Array, climate: Uint8Array): number {
  const X0 = cx * 32, Z0 = cz * 32;
  let maxY = 0;
  const put: Put = (x, y, z, v) => { const px = x - X0, pz = z - Z0; if (px < 0 || pz < 0 || px > 31 || pz > 31 || y < 0 || y >= WORLD_H) return; blocks[(((pz << 5) | px) << 8) | y] = v; if (v && y > maxY) maxY = y; };
  biomes.fill(Biome.End);
  climate.fill(128);
  for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) {
    const { top, bottom } = island(t, X0 + x, Z0 + z);
    if (top <= bottom) continue;
    const base = ((z << 5) | x) << 8;
    blocks.fill(B.END_STONE, base + bottom, base + top);
    if (top > maxY) maxY = top;
  }
  const X = X0 - HUB[END], gap = (v: number) => (v > 0 ? v : v < -32 ? -32 - v : 0), near = Math.hypot(gap(X), gap(Z0));
  if (near < 60) { exitPortal(t, put); for (const p of pillars(t.seed)) if (p.x + 5 >= X0 && p.x - 5 <= X0 + 32 && p.z + 5 >= Z0 && p.z - 5 <= Z0 + 32) pillar(p, put); }
  if (near < 110) platform(put);
  if (near > OUTER - 40) { // plants stay away from the border of their chunk, so that nobody has to look next door
    const dice = new Rng(hash3(cx, 81, cz, t.seed));
    for (let k = dice.chance(0.55) ? dice.int(1, 4) : 0; k > 0; k--) {
      const x = X0 + dice.int(5, 26), z = Z0 + dice.int(5, 26), own = new Rng(dice.int(1, 0x7fffffff)), at = island(t, x, z);
      if (at.top > at.bottom && at.in > 0.12) growChorus(own, x, at.top, z, put);
    }
  }
  return maxY;
}
