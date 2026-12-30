import * as B from './blocks.ts';
import type { Hand, Ruin } from './gen/ruins.ts';
import { parts, paving, type Settlement } from './gen/villages.ts';
import { logFace } from './mesher.ts';

/** Part of a village: a piece of ground, from the corner with the lowest coordinates and the first free height above it, and whoever builds what stands there. `small`: nothing one would notice from far away. */
export interface Part { x: number; y: number; z: number; w: number; d: number; small: boolean; raise(o: Hand): void }
/** A flat piece of what one sees of a house from far away: which way it looks (+x -x +y -y +z -z), between which corners, its picture and its dye, how much of the sky it sees, and whether it is a window. */
export interface Face { d: number; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; layer: number; tint: number; sky: number; pane: boolean }
/** A lamp or a torch, and how far it shines. */
export interface Light { x: number; y: number; z: number; level: number }
/** The outside of a house, and the water in front of it. */
export interface Skin { faces: Face[]; lights: Light[]; pools: [x0: number, z0: number, x1: number, z1: number, y: number][] }
/** Part of a house as somebody sees it who is very far away. */
export interface Hull { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; wall: number; roof: number; /** The dye of the roof. */ tint: number }
/** What a village adds to the land. */
export interface Skyline {
  parts: Part[];
  /** What lies on the ground (block ids, 0 = whatever grows there), and how much light falls on it at night. Rows of `wide` blocks, from the corner of the village with the lowest coordinates. */
  ground: Uint8Array; glim: Uint8Array; wide: number; deep: number; x: number; z: number;
  /** Lights under the open sky, the posts of the ones along the streets, and houses for the horizon. */
  lights: Light[]; posts: { x: number; y: number; z: number }[]; hulls: Hull[];
}

/** How far trees and roofs reach beyond a plot at most, and how high anything gets. */
const ROOM = 6, TALL = 34;
/** What stands on a plot, together with the ground below it: columns of `TALL`. */
interface Volume { x: number; y: number; z: number; w: number; d: number; v: Uint16Array }
const nothing = () => {};
function volume(p: Part): Volume {
  const w = p.w + 2 * ROOM, d = p.d + 2 * ROOM, x0 = p.x - ROOM, y0 = p.y - 1, z0 = p.z - ROOM, a = new Uint16Array(w * d * TALL);
  const at = (x: number, y: number, z: number) => { const i = x - x0, j = y - y0, k = z - z0; return i < 0 || j < 0 || k < 0 || i >= w || j >= TALL || k >= d ? -1 : (k * w + i) * TALL + j; };
  const put = (x: number, y: number, z: number, b: number) => { const i = at(x, y, z); if (i >= 0) a[i] = b; };
  p.raise({ put, get: (x, y, z) => { const i = at(x, y, z); return i < 0 ? B.AIR : a[i]!; }, chest: (x, y, z, f) => put(x, y, z, B.voxel(B.CRATE, f)), mark: nothing, near: () => true });
  return { x: x0, y: y0, z: z0, w, d, v: a };
}

const masks = new Map<number, number>();
/** Which eighths of its cell a block fills: bit x + 2 y + 4 z. */
function mask(v: number): number {
  let m = masks.get(v);
  if (m === undefined) {
    const b = B.BLOCKS[v & 255]!;
    m = 0;
    if (b.kind === 'cube' || b.kind === 'glass' || b.id === B.PANE || B.DOORS.has(b.id)) m = 255;
    else if (b.model && !B.LOW[b.id]) for (const { from, to } of b.model(v >> 8, () => 0)) for (let k = 0; k < 8; k++) if ([k & 1, (k >> 1) & 1, k >> 2].every((n, i) => n * 8 + 4 > from[i]! && n * 8 + 4 < to[i]!)) m |= 1 << k;
    masks.set(v, m);
  }
  return m;
}
const HALF = Uint8Array.from({ length: 256 }, (_, m) => { let n = 0; for (let k = m; k; k &= k - 1) n++; return n > 3 ? 1 : 0; });
const railed = (id: number) => B.FENCES.has(id) || B.GATES.has(id) || B.WALLS.has(id);
const lamp = (v: number) => (v & 255) === B.LANTERN || (v & 255) === B.TORCH;
const clear = (id: number) => id === B.PANE || id === B.GLASS;
/** Where in its block the flame is. */
const flame = (x: number, y: number, z: number, v: number): Light => ({ x: x + 0.5, y: y + ((v & 255) === B.TORCH ? 0.7 : 0.42), z: z + 0.5, level: B.lightWarm(v) });
/** The picture on one side of a block. */
const layerOf = (b: number, dir: number) => (B.TREE_TRUNKS.has(b & 255) && b >> 8 ? logFace(b & 255, b >> 8, dir) : B.faceTex(b, dir));

/** How much of the sky a face sees: open or under a roof, at the top, at the side and at the bottom. */
const SKY = [1, 0.4, 0.5, 0.3, 0.2] as const;

/**
 * Everything of a house that can be seen from the outside, in as few pieces as possible. `R`: how many cells there are to a block. With two
 * of them stairs and slabs keep their shape; with one, half of a block counts as all of it, and fences are left out.
 */
function peel(q: Volume, R: 1 | 2): Skin {
  const { w, d, v } = q, out: Skin = { faces: [], lights: [], pools: [] };
  let a0 = w, a1 = -1, c0 = d, c1 = -1, top = 0;
  for (let c = 0, i = 0; c < d; c++) for (let a = 0; a < w; a++) for (let y = 0; y < TALL; y++, i++) if (y && v[i]) { if (a < a0) a0 = a; if (a > a1) a1 = a; if (c < c0) c0 = c; if (c > c1) c1 = c; if (y > top) top = y; }
  if (!top) return out;
  // cells, with a border of open air around them; what is below y = 0 is the ground
  const X = (a1 - a0 + 3) * R, Y = (top + 1) * R, Z = (c1 - c0 + 3) * R, vox = new Uint16Array(X * Y * Z), ox = q.x + a0 - 1, oy = q.y + 1, oz = q.z + c0 - 1;
  const get = (a: number, y: number, c: number) => (a < 0 || c < 0 || a >= w || c >= d || y < 0 || y >= TALL ? 0 : v[(c * w + a) * TALL + y]!);
  const fill = (a: number, y: number, c: number, m: number, b: number) => {
    const x = (a - a0 + 1) * R, h = (y - 1) * R, z = (c - c0 + 1) * R;
    if (R === 1) { if (HALF[m]) vox[(z * X + x) * Y + h] = b; return; }
    for (let k = 0; k < 8; k++) if (m & (1 << k)) vox[((z + (k >> 2)) * X + x + (k & 1)) * Y + h + ((k >> 1) & 1)] = b;
  };
  for (let c = c0; c <= c1; c++) for (let a = a0; a <= a1; a++) for (let y = 1; y <= top; y++) {
    const b = get(a, y, c), id = b & 255;
    if (!b) continue;
    if (id === B.WATER) { if (!get(a, y + 1, c)) { const x = q.x + a, z = q.z + c, l = out.pools.at(-1); if (l && l[2] === x && l[1] === z && l[4] === q.y + y + 0.89) l[2]++; else out.pools.push([x, z, x + 1, z + 1, q.y + y + 0.89]); } }
    else if (!railed(id)) fill(a, y, c, mask(b), b);
    else if (R === 1) { let h = y + 1; while (railed(get(a, h, c) & 255)) h++; if (HALF[mask(get(a, h, c))]) fill(a, y, c, 255, b); } // left out, unless a roof rests on it
    else { // a rail on its own, a post where something stands on it or below it
      const high = B.WALLS.has(id) || railed(get(a, y + 1, c) & 255) || (get(a, y + 1, c) & 255) === B.LANTERN || (y > 1 && railed(get(a, y - 1, c) & 255)), joins = (n: number) => railed(n & 255) || B.OPAQUE[n & 255];
      for (const h of high ? [0, 2] : [2]) fill(a, y, c, (1 | (joins(get(a + 1, y, c)) ? 2 : 0) | (joins(get(a, y, c + 1)) ? 16 : 0)) << h, b);
    }
  }
  // shutters are painted on the wall they hang on
  for (let c = c0; c <= c1; c++) for (let a = a0; a <= a1; a++) for (let y = 1; y <= top; y++) {
    const b = get(a, y, c);
    if (!B.HATCHES.has(b & 255) || !((b >> 8) & 4)) continue;
    const f = (b >> 8) & 3, i = a - [0, 1, 0, -1][f]!, k = c - [1, 0, -1, 0][f]!;
    if (mask(get(i, y, k)) === 255) fill(i, y, k, 255, b);
  }
  // the air that is not shut in, beginning in a corner high up
  const free = new Uint8Array(vox.length), stack = [Y - 1], sx = Y, sz = X * Y;
  free[Y - 1] = 1;
  const go = (i: number) => { if (!free[i] && !vox[i]) { free[i] = 1; stack.push(i); } };
  while (stack.length) {
    const i = stack.pop()!, y = i % Y, x = ((i / Y) | 0) % X, z = (i / sz) | 0;
    if (y > 0) go(i - 1); if (y < Y - 1) go(i + 1);
    if (x > 0) go(i - sx); if (x < X - 1) go(i + sx);
    if (z > 0) go(i - sz); if (z < Z - 1) go(i + sz);
  }
  for (let c = c0; c <= c1; c++) for (let a = a0; a <= a1; a++) for (let y = 1; y <= top; y++) { const b = get(a, y, c); if (lamp(b) && free[(((c - c0 + 1) * R) * X + (a - a0 + 1) * R) * Y + (y - 1) * R]) out.lights.push(flame(q.x + a, q.y + y, q.z + c, b)); }
  const high = new Int16Array(X * Z);
  for (let i = 0; i < X * Z; i++) { let y = Y - 1; while (y >= 0 && !vox[i * Y + y]) y--; high[i] = y; }
  // faces that touch this air; neighbours that look the same become one
  const size = [X, Y, Z], step = [sx, 1, sz], plan = new Int32Array(Math.max(X, Z) * Math.max(X, Y, Z));
  for (let dir = 0; dir < 6; dir++) {
    const ax = dir >> 1, au = ax === 0 ? 2 : 0, aw = ax === 1 ? 2 : 1, on = (dir & 1 ? -1 : 1) * step[ax]!, U = size[au]!, W = size[aw]!, su = step[au]!, sw = step[aw]!;
    for (let s = dir === 3 ? 1 : 0; s < size[ax]!; s++) {
      let any = false;
      for (let r = 0, k = 0; r < W; r++) for (let u = 0; u < U; u++, k++) {
        const i = s * step[ax]! + r * sw + u * su, b = vox[i]!;
        plan[k] = 0;
        if (!b || !free[i + on]) continue;
        const roofed = high[((i + on) / Y) | 0]! > (ax === 1 ? s : r) ? 1 : 0;
        plan[k] = layerOf(b, dir) | (((b & 255) === B.CACTUS ? 3 : B.cubeTint(b, dir)) << 10) | ((dir === 2 ? roofed : dir === 3 ? 4 : 2 + roofed) << 18) | (clear(b & 255) ? 1 << 21 : 0) | (1 << 24);
        any = true;
      }
      if (!any) continue;
      for (let r = 0; r < W; r++) for (let u = 0; u < U; u++) {
        const key = plan[r * U + u]!;
        if (!key) continue;
        let e = u + 1, t = r + 1;
        while (e < U && plan[r * U + e] === key) e++;
        for (; t < W; t++) { let k = u; while (k < e && plan[t * U + k] === key) k++; if (k < e) break; }
        for (let j = r; j < t; j++) plan.fill(0, j * U + u, j * U + e);
        const lo = [0, 0, 0], hi = [0, 0, 0];
        lo[ax] = hi[ax] = (dir & 1 ? s : s + 1) / R; lo[au] = u / R; hi[au] = e / R; lo[aw] = r / R; hi[aw] = t / R;
        out.faces.push({ d: dir, x0: ox + lo[0]!, y0: oy + lo[1]!, z0: oz + lo[2]!, x1: ox + hi[0]!, y1: oy + hi[1]!, z1: oz + hi[2]!, layer: key & 1023, tint: (key >> 10) & 255, sky: SKY[(key >> 18) & 7]!, pane: !!(key & (1 << 21)) });
        u = e - 1;
      }
    }
  }
  return out;
}

const skins = [new WeakMap<Part, Skin>(), new WeakMap<Part, Skin>()];
/** How a house looks from the outside: precisely, or without the small things. */
export function skin(p: Part, fine: boolean): Skin {
  const all = skins[fine ? 1 : 0]!;
  let s = all.get(p);
  if (!s) all.set(p, (s = peel(volume(p), fine ? 2 : 1)));
  return s;
}

/** A few boxes that have the outline of a house: one from the ground to the eaves, and on it a smaller one for every four blocks above them. */
function hulls(q: Volume, out: Hull[]) {
  const { w, d, v } = q, tops = new Uint8Array(w * d), walls = new Uint16Array(1024), roofs = new Uint16Array(1024), dyes = new Uint16Array(256);
  let low = TALL, high = 0, held = 0;
  for (let i = 0; i < w * d; i++) {
    let y = TALL - 1;
    while (y > 0 && !HALF[mask(v[i * TALL + y]!)]) y--;
    if (y < 3) continue;
    tops[i] = y; low = Math.min(low, y); high = Math.max(high, y);
    roofs[B.faceTex(v[i * TALL + y]!, 2)]!++; dyes[B.cubeTint(v[i * TALL + y]!)]!++;
    const b = v[i * TALL + 2]!;
    if (B.OPAQUE[b & 255]) { walls[B.faceTex(b, 0)]!++; held++; }
  }
  if (!high) return;
  const most = (n: Uint16Array) => n.indexOf(Math.max(...n)), roof = most(roofs), tint = most(dyes), open = held < 8, wall = open ? roof : most(walls); // stalls, shelters and trees stand on posts, which nobody sees from there
  let foot = q.y + (open ? low : -1);
  for (let y = 0; y < high; y = y ? y + 4 : low) {
    let x0 = w, x1 = -1, z0 = d, z1 = -1, n = 0, sum = 0;
    for (let c = 0, i = 0; c < d; c++) for (let a = 0; a < w; a++, i++) if (tops[i]! >= (y ? y + 2 : 3)) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); z0 = Math.min(z0, c); z1 = Math.max(z1, c); n++; sum += Math.min(tops[i]!, y ? y + 4 : low); }
    if (n < 6) break;
    const y1 = q.y + 1 + sum / n;
    out.push({ x0: q.x + x0, y0: foot, z0: q.z + z0, x1: q.x + x1 + 1, y1, z1: q.z + z1 + 1, wall: y ? roof : wall, roof, tint });
    foot = y1;
  }
}

const lines = new WeakMap<Ruin, Skyline>();
export function skyline(q: Ruin): Skyline {
  let s = lines.get(q);
  if (s) return s;
  const v = q.plan as Settlement, wide = q.x1 - q.x0 + 1, deep = q.z1 - q.z0 + 1, ground = new Uint8Array(wide * deep), glim = new Uint8Array(wide * deep), lights: Light[] = [], posts: Skyline['posts'] = [], all: Hull[] = [], list = parts(q);
  const paint = (x: number, z: number, id: number) => { const a = x - q.x0, b = z - q.z0; if (a >= 0 && b >= 0 && a < wide && b < deep) ground[b * wide + a] = id; };
  paving(q, (x, z, block) => paint(x, z, block & 255));
  for (const p of list) {
    const q = volume(p);
    for (let i = 0; i < q.w * q.d; i++) {
      const at = i * TALL, x = q.x + (i % q.w), z = q.z + ((i / q.w) | 0), floor = q.v[at]! & 255, plant = q.v[at + 1]!, crop = B.cropOf(plant);
      // ripe wheat is yellow, everything else on the fields green; and where it is as it is around the village, nothing is to be said about it
      if (floor) paint(x, z, crop ? (B.growth(plant)[0] < 5 ? B.TILLED : crop === 'wheat' ? B.WHEAT : B.OAK_LEAVES) : floor === B.TURF || floor === B.SNOWTURF ? 0 : floor);
      for (let y = TALL - 1, open = true; y > 0; y--) { const b = q.v[at + y]!; if (!b) continue; if (lamp(b) && (open || (b & 255) === B.TORCH)) lights.push(flame(x, q.y + y, z, b)); open = false; } // a torch hangs beside a door, under a little roof
    }
    if (!p.small) hulls(q, all);
  }
  if (!v.lost) for (const [x, y, z] of v.lamps) { posts.push({ x, y, z }); lights.push(flame(x, y + 2, z, B.LANTERN)); }
  for (const l of lights) { // how bright it is on the ground around each of them; those along the streets hang two blocks high
    const X = Math.floor(l.x) - q.x0, Z = Math.floor(l.z) - q.z0, r = l.level - 2;
    for (let j = -r; j <= r; j++) for (let i = Math.abs(j) - r; i <= r - Math.abs(j); i++) { const a = X + i, b = Z + j; if (a < 0 || b < 0 || a >= wide || b >= deep) continue; const k = b * wide + a, n = r - Math.abs(i) - Math.abs(j); if (n > glim[k]!) glim[k] = n; }
  }
  lines.set(q, (s = { parts: list, ground, glim, wide, deep, x: q.x0, z: q.z0, lights, posts, hulls: all }));
  return s;
}
