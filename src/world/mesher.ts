import { hash3 } from '../core/math.ts';
import { ALBEDO } from './albedo.ts';
import * as B from './blocks.ts';
import { rests, type Get } from '../game/physics.ts';
import { ASIDE, COVERS, UNDER, panels, trims } from './covers.ts';
import { PAD, PW, centre, flood, type Lit } from './light.ts';

/*
 * Vertex layout shared by near chunks and distant terrain, 20 bytes:
 *   pos   u16x4  xyz in 1/GRID block, x and z counted from one block outside the chunk (distant terrain 1/128), w = u | v << 5 (sixteenths) | glow << 10
 *   face  u32    layer:8 convex:4 concave:4 w-1:4 h-1:4 dir:3 fringe:2 turned:1 cut:1 loose:1
 *   light u8x4   sky visibility, bounced light rgb
 *   extra u8x4   warm light, cool light, palette index, climate
 *
 * Fine work: with `cut` the texture lies in the part's own coordinates u, v and starts at the place the climate byte names;
 * `concave` then says how soft its edges are. With `loose` the way it faces is taken from its true slope instead of `dir`; `convex`
 * then says how much it curves across (steps of 2 degrees from the middle to the edge, 4 with bit 1 of `fringe`; hollow with bit 0) and `concave` how much along (8 = straight,
 * steps of 4), or for a flat part once more how soft its edges are (15 = none).
 */
/** Steps into which a block is divided for the corners of the near mesh. */
export const GRID = 256;
/** Blocks by which the near mesh is moved along x and z, so that a table top or a curtain rail may reach over the edge of its chunk. */
export const MARGIN = 1;
/** A height in those steps; the upper rim of the world would not fit into 16 bits. */
const high = (y: number) => Math.min(65535, Math.max(0, y) * GRID);
export interface QuadMesh { pos: Uint16Array; face: Uint32Array; light: Uint8Array; extra: Uint8Array; quads: number }

export interface DetailSet {
  /** Four u32 per instance, see packCell. */
  data: Uint32Array;
  /** Prefix offsets, one per 8x8 tile and group (leaves are grouped by face direction). */
  tiles: Uint32Array;
  groups: number;
  /** min and max height per tile. */
  span: Uint8Array;
}

export interface MeshResult extends Lit {
  solid: QuadMesh;
  /** Quads before this index see daylight; the rest are cave walls that are only drawn near the player. */
  surfaceQuads: number;
  fluid: QuadMesh;
  grass: DetailSet;
  leaves: DetailSet;
  plants: DetailSet;
  sea: DetailSet;
  /** Highest water surface above any underwater flora in each 8x8 tile. */
  seaTop: Uint8Array;
  /** Positions of flames, embers, nests and mirrors: x, y, z, kind. */
  emitters: Float32Array;
  yMin: number;
  yMax: number;
}

// face directions: +x -x +y -y +z -z
export const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
// tangent (u) and bitangent (v, image up) of each direction, chosen so that u x v = normal
export const TAN = [[0, 0, -1], [0, 0, 1], [1, 0, 0], [1, 0, 0], [1, 0, 0], [-1, 0, 0]] as const;
export const BIT = [[0, 1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [0, 1, 0], [0, 1, 0]] as const;

// ------------------------------------------------------------------ growable output

class Quads {
  pos = new Uint16Array(16 * 4096);
  face = new Uint32Array(4 * 4096);
  light = new Uint8Array(16 * 4096);
  extra = new Uint8Array(16 * 4096);
  n = 0;
  private cap = 4096;
  reserve() {
    if (this.n < this.cap) return;
    this.cap *= 2;
    const g = <T extends Uint16Array | Uint32Array | Uint8Array>(a: T, size: number): T => { const b = new (a.constructor as new (n: number) => T)(size); b.set(a as never); return b; };
    this.pos = g(this.pos, this.cap * 16);
    this.face = g(this.face, this.cap * 4);
    this.light = g(this.light, this.cap * 16);
    this.extra = g(this.extra, this.cap * 16);
  }
  slice(): QuadMesh {
    const n = this.n;
    return { pos: this.pos.slice(0, n * 16), face: this.face.slice(0, n * 4), light: this.light.slice(0, n * 16), extra: this.extra.slice(0, n * 16), quads: n };
  }
}
const day = new Quads(), cave = new Quads(), wet = new Quads();

export const packFace = (layer: number, convex: number, concave: number, w: number, h: number, dir: number, fringe = 0) =>
  (layer | (convex << 8) | (concave << 12) | ((w - 1) << 16) | ((h - 1) << 20) | (dir << 24) | (fringe << 27)) >>> 0;

// ------------------------------------------------------------------ baked light

const RAYS = 5, REACH = 14;
/** For each direction, quadrant and ray: the voxels it crosses, as offsets from its start cell. */
interface RaySet { H: number; start: Int32Array; off: Int32Array; dy: Int16Array; up: Uint8Array }
let rays: RaySet | null = null;

function buildRays(H: number): RaySet {
  if (rays && rays.H === H) return rays;
  const start: number[] = [], off: number[] = [], dys: number[] = [], up: number[] = [];
  const sin2 = [0.08, 0.32, 0.55, 0.74, 0.92], phi = [45, 18, 72, 40, 60];
  for (let d = 0; d < 6; d++) {
    const n = DIRS[d]!, t = TAN[d]!, b = BIT[d]!;
    for (let q = 0; q < 4; q++) {
      const su = q & 1 ? 1 : -1, sv = q & 2 ? 1 : -1;
      for (let r = 0; r < RAYS; r++) {
        const s = Math.sqrt(sin2[r]!), c = Math.sqrt(1 - sin2[r]!), p = (phi[r]! * Math.PI) / 180;
        const a = s * Math.cos(p) * su, e = s * Math.sin(p) * sv;
        const dir = [0, 1, 2].map((k) => n[k]! * c + t[k]! * a + b[k]! * e);
        up.push(dir[1]! > -0.02 ? 1 : 0);
        start.push(off.length);
        const pos = [0, 0, 0], tMax = dir.map((v) => (Math.abs(v) < 1e-6 ? 1e9 : 0.5 / Math.abs(v))), tD = dir.map((v) => (Math.abs(v) < 1e-6 ? 1e9 : 1 / Math.abs(v)));
        for (;;) {
          const k = tMax[0]! < tMax[1]! ? (tMax[0]! < tMax[2]! ? 0 : 2) : tMax[1]! < tMax[2]! ? 1 : 2;
          if (tMax[k]! > REACH) break;
          pos[k]! += Math.sign(dir[k]!);
          tMax[k]! += tD[k]!;
          off.push((pos[2]! * PW + pos[0]!) * H + pos[1]!);
          dys.push(pos[1]!);
        }
      }
    }
  }
  start.push(off.length);
  rays = { H, start: Int32Array.from(start), off: Int32Array.from(off), dy: Int16Array.from(dys), up: Uint8Array.from(up) };
  return rays;
}

const LEVEL = Float32Array.from({ length: 16 }, (_, i) => Math.pow(i / 15, 1.6));

/** Light of the padded volume, see light.ts. */
let sky = new Uint8Array(0), warm = new Uint8Array(0), cool = new Uint8Array(0);
/** Per corner results: sky, r, g, b, warm, cool. */
let vals = new Float32Array(6 * 65536);
let nVals = 0;
/** Where the results of a corner are, one more than its number and counted on from chunk to chunk, so that nothing has to be cleared. */
const memo = new Int32Array(6 * 33 * 33 * 257);
let base = 0;

interface Ctx { v: Uint16Array; H: number; rays: RaySet; X0: number; Z0: number }

/**
 * Light arriving at a block corner for faces pointing in direction d. (x, y, z) is the corner in chunk space;
 * the four cells in front of the face that touch it are sampled, blocked ones contribute darkness.
 */
function corner(ctx: Ctx, d: number, x: number, y: number, z: number): number {
  const key = ((d * 33 + z) * 33 + x) * 257 + y, known = memo[key]! - base;
  if (known > 0) return known - 1;
  const { v, H } = ctx, R = ctx.rays;
  const n = DIRS[d]!, t = TAN[d]!, b = BIT[d]!;
  let s = 0, r = 0, g = 0, bl = 0, w = 0, c = 0, openCells = 0;
  for (let q = 0; q < 4; q++) {
    const a = q & 1 ? 0 : -1, e = q & 2 ? 0 : -1;
    // cell on the front side of the plane that touches this corner in quadrant q
    const cx = x + cellOff(n[0]!, t[0]!, b[0]!, a, e) + PAD, cy = y + cellOff(n[1]!, t[1]!, b[1]!, a, e), cz = z + cellOff(n[2]!, t[2]!, b[2]!, a, e) + PAD;
    if (cy < 0) continue;
    if (cy >= H) { s += 1; openCells++; continue; }
    const at = (cz * PW + cx) * H + cy, id = v[at]! & 255;
    if (B.OPAQUE[id]) continue;
    openCells++;
    w += warm[at]!;
    c += cool[at]!;
    const lit = sky[at]!;
    if (lit === 0) continue; // the flood fill already proved no daylight reaches this cell
    let qs = 0;
    for (let k = 0; k < RAYS; k++) {
      const ri = (d * 4 + q) * RAYS + k;
      let i = R.start[ri]!;
      const end = R.start[ri + 1]!;
      let prev = lit, done = false;
      for (; i < end; i++) {
        const yy = cy + R.dy[i]!;
        if (yy >= H) { prev = 15; break; }
        if (yy < 0) { done = true; break; }
        const j = at + R.off[i]!, h = v[j]! & 255;
        if (h !== 0 && B.OPAQUE[h]) {
          const o = h * 6 + (R.up[ri] ? 3 : 0), f = LEVEL[prev]! * (B.IS_LEAF[h] ? 1.15 : 1);
          r += ALBEDO[o]! * f;
          g += ALBEDO[o + 1]! * f;
          bl += ALBEDO[o + 2]! * f;
          done = true;
          break;
        }
        prev = sky[j]!;
      }
      if (done) continue;
      if (R.up[ri]) qs += LEVEL[prev]!;
      else { const f = LEVEL[prev]!; r += 0.13 * f; g += 0.15 * f; bl += 0.1 * f; } // open drop: distant ground
    }
    s += qs / RAYS;
  }
  if (nVals * 6 + 6 > vals.length) { const m = new Float32Array(vals.length * 2); m.set(vals); vals = m; }
  const o = nVals * 6, k = 1 / (4 * RAYS), l = openCells ? 1 / (openCells * 15) : 0;
  const crease = 0.55 + 0.45 * (openCells / 4);
  vals[o] = s / 4;
  vals[o + 1] = r * k;
  vals[o + 2] = g * k;
  vals[o + 3] = bl * k;
  vals[o + 4] = w * l * crease;
  vals[o + 5] = c * l * crease;
  memo[key] = base + ++nVals;
  return nVals - 1;
}

const cellOff = (n: number, t: number, b: number, a: number, e: number) => {
  if (n !== 0) return n > 0 ? 0 : -1;
  if (t !== 0) return t > 0 ? a : -1 - a;
  return b > 0 ? e : -1 - e;
};

const u8 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
/** Bounce light is stored with a square root so dim interreflections keep their precision. */
const u8s = (x: number) => u8(Math.sqrt(x * 1.6));

// ------------------------------------------------------------------ details

export const TILE_BITS = 3;
/** Instance record of four u32, decoded in render/detail.ts. */
class Cells {
  readonly items: number[] = [];
  readonly tile: number[] = [];
  private readonly groups: number;
  constructor(groups = 1) { this.groups = groups; }
  add(x: number, z: number, group: number, a: number, b: number, c: number, d: number) {
    this.tile.push((((z >> TILE_BITS) << 2) | (x >> TILE_BITS)) * this.groups + group);
    this.items.push(a, b, c, d);
  }
  pack(): DetailSet {
    const G = this.groups, n = this.tile.length, tiles = new Uint32Array(16 * G + 1), span = new Uint8Array(32), data = new Uint32Array(n * 4);
    for (let i = 0; i < 16; i++) { span[i * 2] = 255; span[i * 2 + 1] = 0; }
    for (const t of this.tile) tiles[t + 1]!++;
    for (let i = 0; i < 16 * G; i++) tiles[i + 1]! += tiles[i]!;
    const at = tiles.slice();
    for (let i = 0; i < n; i++) {
      const g = this.tile[i]!, t = (g / G) | 0, o = at[g]!++ * 4, y = (this.items[i * 4]! >>> 20) & 255;
      for (let k = 0; k < 4; k++) data[o + k] = this.items[i * 4 + k]!;
      if (y < span[t * 2]!) span[t * 2] = y;
      if (y > span[t * 2 + 1]!) span[t * 2 + 1] = y;
    }
    return { data, tiles, span, groups: G };
  }
}

// ------------------------------------------------------------------ main entry

export interface MeshJob { blocks: Uint16Array; H: number; cx: number; cz: number; climate: Uint8Array; seed: number; /** What is on the sides of blocks, five numbers each, see World.laidIn. */ laid?: Int32Array | undefined }

const FLUID_TOP = 14.2 / 16;
const fluidHeight = (st: number) => (st & 8 ? 1 : st === 0 ? FLUID_TOP : Math.max(0.12, FLUID_TOP * (1 - (st & 7) / 8)));

export function meshChunk(job: MeshJob): MeshResult {
  const { blocks: v, H, climate } = job;
  const X0 = job.cx * 32, Z0 = job.cz * 32;
  ({ sky, warm, cool } = flood(v, H));
  const ctx: Ctx = { v, H, rays: buildRays(H), X0, Z0 };
  day.n = cave.n = wet.n = 0;
  base += nVals;
  nVals = 0;
  if (base > 1e9) { memo.fill(0); base = 0; }
  const OFF = DIRS.map((d) => (d[2] * PW + d[0]) * H + d[1]);
  const TOFF = TAN.map((d) => (d[2] * PW + d[0]) * H + d[1]), BOFF = BIT.map((d) => (d[2] * PW + d[0]) * H + d[1]);
  const at = (x: number, y: number, z: number) => ((z + PAD) * PW + x + PAD) * H + y;
  const get = (i: number, y: number) => (y < 0 || y >= H ? 0 : v[i]!);
  const world: Get = (x, y, z) => (y < 0 || y >= H ? 0 : v[at(x, y, z)]!);

  // paper, tiles and the like by voxel and side, and rugs under furniture, also those just outside
  let cover: Map<number, number> | null = null, under: Map<number, number> | null = null;
  for (let k = 0, l = job.laid; l && k < l.length; k += 5) if (l[k + 3] === UNDER) (under ??= new Map()).set(at(l[k]!, l[k + 1]!, l[k + 2]!), l[k + 4]!); else (cover ??= new Map()).set(((l[k + 2]! << 13) | (l[k]! << 8) | l[k + 1]!) * 8 + l[k + 3]!, l[k + 4]!);

  // one sweep collects exposed faces per direction and handles everything that is not a plain cube
  const lists: number[][] = [[], [], [], [], [], []];
  const models: number[] = [], fluids: number[] = [], glass: number[] = [], emit: number[] = [];
  const grass = new Cells(), leaves = new Cells(6), plants = new Cells(), sea = new Cells(), seaTop = new Uint8Array(16);
  /** Something that gives light, wherever it stands. */
  const flare = (x: number, y: number, z: number, val: number, kind: number) => { const [dx, dy, dz] = rests(world, x, y, z, val) ?? ON; emit.push(x + dx, y + dy, z + dz, kind); };
  let yMin = H, yMax = 0;
  for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) {
    const o = at(x, 0, z), clim = climate[z * 32 + x]!;
    let wetTop = 0;
    for (let y = H - 1; y >= 0; y--) {
      const i = o + y, val = v[i]!;
      if (val === 0) { wetTop = 0; continue; }
      const id = val & 255, kind = B.KIND[id]!;
      if (B.WET[id]) { if (!wetTop) wetTop = y + 1; }
      else if (id !== B.ICE) wetTop = 0;
      if (kind === 1) {
        let mask = 0;
        for (let d = 0; d < 6; d++) {
          if (d === 3 && y === 0) continue;
          const nb = d === 2 && y === H - 1 ? 0 : v[i + OFF[d]!]! & 255;
          if (!B.OPAQUE[nb]) { mask |= 1 << d; lists[d]!.push((z << 13) | (x << 8) | y); }
        }
        if (mask) {
          if (y < yMin) yMin = y;
          if (y > yMax) yMax = y;
          if (id === B.TURF && mask & 4) {
            const up = get(i + 1, y + 1) & 255;
            if (up !== B.SNOW_LAYER && B.KIND[up] !== 4 && !B.LOW[up] && !cover?.has(((z << 13) | (x << 8) | y) * 8 + 2)) {
              // which sides drop away, so blades can spill over the rim
              let rim = 0;
              let mown = 0;
              for (let q = 0; q < 4; q++) { const d = q < 2 ? q : q + 2; if (mask & (1 << d)) rim |= 1 << q; if (B.LOW[get(i + OFF[d]! + 1, y + 1) & 255]) mown = 2; }
              const L = cellLight(ctx, 2, x, y + 1, z);
              grass.add(x, z, 0, packXYZ(X0 + x, y, Z0 + z, rim), L[0]!, ((corners << 16) | (up === B.TALLGRASS ? 1 : mown)) >>> 0, withClimate(L, clim));
            }
          }
        }
      } else if (kind === 2) {
        if (cover?.has(((z << 13) | (x << 8) | y) * 8 + ASIDE)) continue; // it moves: somebody else draws it
        models.push(x, y, z);
        if (id === B.POT) {
          const L = cellLight(ctx, 2, x, y, z);
          if (val >> 8) { const [dx, dy, dz] = rests(world, x, y, z, val) ?? ON; plants.add(x, z, 0, packXYZ(X0 + x, y, Z0 + z, Math.min(15, Math.round(-dy * 16))), L[0]!, (val | ((Math.round(dx * 16) + 8) << 16) | ((Math.round(dz * 16) + 8) << 20)) >>> 0, withClimate(L, clim)); }
          if (y > yMax) yMax = y;
        }
        if (id === B.CACTUS) { // the spines are drawn like a plant
          const L = cellLight(ctx, 2, x, y, z);
          plants.add(x, z, 0, packXYZ(X0 + x, y, Z0 + z, 0), L[0]!, (((get(i + 1, y + 1) & 255) === B.CACTUS ? 0 : 1) << 8 | id) >>> 0, withClimate(L, clim));
          if (y > yMax) yMax = y;
        }
      }
      else if (kind === 3) {
        const L = cellLight(ctx, 2, x, y, z), rnd = hash3(X0 + x, y, Z0 + z, 9);
        if (B.UNDERWATER[id]) {
          let st = B.stateOf(val);
          if (id === B.KELP) {
            const top = (get(i + 1, y + 1) & 255) === B.KELP ? 0 : 1, bot = (get(i - 1, y - 1) & 255) === B.KELP ? 0 : 2;
            let below = 0;
            while (below < 15 && (get(i - 1 - below, y - 1 - below) & 255) === B.KELP) below++;
            st = top | bot | (below << 3);
          }
          sea.add(x, z, 0, packXYZ(X0 + x, y, Z0 + z, 0), L[0]!, ((rnd & 0xffff0000) | (st << 8) | id) >>> 0, withClimate(L, clim));
          const ti = ((z >> TILE_BITS) << 2) | (x >> TILE_BITS);
          if (wetTop > seaTop[ti]!) seaTop[ti] = wetTop;
          fluids.push(x, y, z);
          if (y < yMin) yMin = y;
          if (y > yMax) yMax = y;
        } else {
          // reeds stack; the shader needs to know where the culm starts and ends
          const st = id === B.REED ? ((get(i + 1, y + 1) & 255) === B.REED ? 0 : 1) | ((get(i - 1, y - 1) & 255) === B.REED ? 0 : 2) : B.stateOf(val);
          plants.add(x, z, 0, packXYZ(X0 + x, y, Z0 + z, 0), L[0]!, ((rnd & 0xffff0000) | (st << 8) | id) >>> 0, withClimate(L, clim));
          if (y > yMax) yMax = y;
        }
      } else if (kind === 4) fluids.push(x, y, z);
      else if (kind === 5) glass.push(x, y, z);
      if (id >= B.JOINERY) { if (B.LIVELY.has(id)) flare(x, y, z, val, B.AT_HOME + val); else if ((id === B.WAYSTONE && !(val >> 8 & 8)) || id === B.END_CRYSTAL || B.PASSAGES.has(id)) emit.push(x, y, z, B.AT_HOME + val); } else if (id === B.TORCH) flare(x, y, z, val, B.stateOf(val));
      else if (B.KILNS.has(id) && B.stateOf(val) & B.KILN_LIT_STATE) emit.push(x, y, z, 16 + (B.stateOf(val) & 3));
      else if (id === B.LANTERN) { if (!(val >> 8 & 2)) flare(x, y, z, val, 32); }
      else if (id === B.THRUM_TORCH && !(val >> 8 & 8)) flare(x, y, z, val, 64 + (val >> 8));
      else if (id === B.LAMP && val >> 8 & 1) emit.push(x, y, z, 80);
      else if (id === B.CAMPFIRE && !(val >> 8 & 4)) emit.push(x, y, z, 96);
      else if (id === B.BEE_NEST || (id === B.HIVE && B.honeyIn(val))) emit.push(x, y, z, 112 + (val >> 8 & 3) + (id === B.HIVE ? 4 : 0) + (B.honeyIn(val) === B.BRIM ? 8 : 0));
      else if (id === B.MIRROR && !(val >> 8 & 8)) emit.push(x, y, z, 128 + (val >> 8 & 3));
      else if (id === B.RUNE_TABLE || B.caged(val) > 0 || B.stationOf(val) === 'bell') emit.push(x, y, z, B.AT_HOME + val);
      else if (id === B.MAGMA && y < H - 1 && v[i + 1] === 0 && (hash3(x, y, z, 3) & 15) === 0) emit.push(x, y, z, 48);
    }
  }

  // plain cubes, one direction at a time so corner results can be shared between neighbours
  for (let d = 0; d < 6; d++) {
    const t = TAN[d]!, b = BIT[d]!, list = lists[d]!, fo = OFF[d]!, to = TOFF[d]!, bo = BOFF[d]!;
    for (let k = 0; k < list.length; k++) {
      const p = list[k]!, x = (p >> 8) & 31, z = p >> 13, y = p & 255, i = at(x, y, z), val = v[i]!, id = val & 255;
      const front = d === 2 && y === H - 1 ? 15 : sky[i + fo]!;
      const out = front > 0 ? day : cave;
      out.reserve();
      // convex edges fall away, concave edges meet a block that rises in front of the face
      let convex = 0, concave = 0;
      const top = y === H - 1;
      for (let e = 0; e < 4; e++) {
        const s = e === 0 ? -to : e === 1 ? to : e === 2 ? -bo : bo;
        const ey = y + (e < 2 ? (e ? t[1]! : -t[1]!) : e === 3 ? b[1]! : -b[1]!);
        if (ey < 0 || ey >= H) { convex |= 1 << e; continue; }
        if (!(d === 2 && top) && B.OPAQUE[v[i + fo + s]! & 255]) concave |= 1 << e;
        else if (!B.OPAQUE[v[i + s]! & 255]) convex |= 1 << e;
      }
      const guise = B.DISGUISED[id] ? B.guiseOf(val) : undefined;
      let layer = guise ? guise.tex[d]! : B.FACE_TEX[id * 6 + d]!, fringe = 0;
      if ((id === B.TURF || id === B.SNOWTURF || id === B.LITTER) && d !== 2 && d !== 3 && !top && !B.OPAQUE[v[i + 1]! & 255]) fringe = id === B.TURF ? 1 : id === B.SNOWTURF ? 2 : 3;
      if (d === 2 && id === B.TURF && (get(i + 1, y + 1) & 255) === B.SNOW_LAYER) layer = B.FACE_TEX[B.SNOW * 6]!;
      const dressed = cover?.get(p * 8 + d), on = dressed ? COVERS[dressed] : null, lies = on ? 0 : B.TREE_TRUNKS.has(id) ? B.stateOf(val) : id === B.END_STONE ? Math.max(0, B.stateOf(val) - 3) : 0, isLog = lies > 0;
      if (on) { layer = on.tex; fringe = 0; } else if (isLog && !guise) layer = logFace(id, lies, d);
      const face = packFace(layer, convex, concave, 16, 16, d, fringe) | (isLog && logTurn(lies, d) ? 1 << 29 : 0);
      quad(out, ctx, d, x, y, z, face >>> 0, on ? on.tint : B.cubeTint(val, d), climate[z * 32 + x]!, on ? on.glow : guise?.glow ?? 0);
      if (on) { // panels stand out from the wall, and a papered one gets a skirting board and a cornice
        const s: Site = { ctx, x, y, z, out, clim: climate[z * 32 + x]!, front: 1, corners: unknown() };
        if (on.kind === 'panelling') for (const bx of panels(on.tint, d)) parts(s, bx, () => false, d);
        else if (d !== 2 && d !== 3 && (on.kind === 'wallpaper' || on.kind === 'paint')) {
          const l = (convex & 1) !== 0, r = (convex & 2) !== 0;
          if (y > 0 && B.OPAQUE[v[i + fo - 1]! & 255]) for (const bx of trims(1, d, l, r)) parts(s, bx, () => false, d);
          if (y < H - 1 && B.OPAQUE[v[i + fo + 1]! & 255]) for (const bx of trims(2, d, l, r)) parts(s, bx, () => false, d);
        }
      }
      if (B.IS_LEAF[id] && front > 0) {
        // twigs grow on every open face and reuse the light baked for it
        let open = 0;
        for (let e = 0; e < 6; e++) if (!((e === 2 && top) ? 0 : e === 3 && y === 0 ? 1 : B.OPAQUE[v[i + OFF[e]!]! & 255])) open |= 1 << e;
        leaves.add(x, z, d, packXYZ(X0 + x, y, Z0 + z, d), faceLight[0]!, ((hash3(X0 + x, y, Z0 + z, d) & 0xffff0000) | (open << 8) | (id - B.OAK_LEAVES)) >>> 0, withClimate(faceLight, climate[z * 32 + x]!));
      }
    }
  }

  for (let m = 0; m < models.length; m += 3) modelBlock(ctx, models[m]!, models[m + 1]!, models[m + 2]!, at, climate, OFF, under);
  for (const [i, rug] of under ?? []) { const y = i % H, c = (i - y) / H, x = c % PW - PAD, z = ((c / PW) | 0) - PAD; if (x >= 0 && x < 32 && z >= 0 && z < 32) modelBlock(ctx, x, y, z, at, climate, OFF, under, rug); }
  // glass blends over water, so it comes last
  for (const list of [fluids, glass]) for (let m = 0; m < list.length; m += 3) fluidBlock(ctx, list[m]!, list[m + 1]!, list[m + 2]!, at, climate, OFF);

  // daylight quads first, then caves
  const surfaceQuads = day.n;
  while (day.n + cave.n > day.pos.length / 16) { const keep = day.n; day.n = day.pos.length / 16; day.reserve(); day.n = keep; }
  day.pos.set(cave.pos.subarray(0, cave.n * 16), day.n * 16);
  day.face.set(cave.face.subarray(0, cave.n * 4), day.n * 4);
  day.light.set(cave.light.subarray(0, cave.n * 16), day.n * 16);
  day.extra.set(cave.extra.subarray(0, cave.n * 16), day.n * 16);
  day.n += cave.n;

  return { solid: day.slice(), surfaceQuads, fluid: wet.slice(), grass: grass.pack(), leaves: leaves.pack(), plants: plants.pack(), sea: sea.pack(), seaTop, emitters: Float32Array.from(emit), ...centre(H), H, yMin: Math.max(0, yMin), yMax: Math.min(256, yMax + 2) };
}

const packXYZ = (x: number, y: number, z: number, flags: number) => ((x & 1023) | ((z & 1023) << 10) | (y << 20) | (flags << 28)) >>> 0;

// light of a whole cell, averaged over the corners of its floor: [packed levels, packed bounce]
const pair = [0, 0];
/** Sky visibility at the four corners of the last cell passed to cellLight, a nibble each. */
let corners = 0;
/** Mean light of the last quad, packed like cellLight. */
const faceLight = [0, 0];
const withClimate = (L: number[], clim: number) => ((L[1]! & 0x00ffffff) | (clim << 24)) >>> 0;
function cellLight(ctx: Ctx, d: number, x: number, y: number, z: number): number[] {
  let s = 0, r = 0, g = 0, b = 0, w = 0, c = 0;
  corners = 0;
  for (let k = 0; k < 4; k++) {
    const o = corner(ctx, d, x + (k & 1), y, z + (k >> 1)) * 6;
    corners |= Math.round(Math.min(1, vals[o]!) * 15) << (k * 4);
    s += vals[o]!; r += vals[o + 1]!; g += vals[o + 2]!; b += vals[o + 3]!; w += vals[o + 4]!; c += vals[o + 5]!;
  }
  pair[0] = (u8(s / 4) | (u8(w / 4) << 8) | (u8(c / 4) << 16)) >>> 0;
  pair[1] = u8s(r / 4) | (u8s(g / 4) << 8) | (u8s(b / 4) << 16);
  return pair;
}

/** Logs may lie on their side: state 1 = along x, 2 = along z. */
export function logFace(id: number, st: number, d: number) {
  const end = st === 1 ? d < 2 : d > 3;
  return B.FACE_TEX[id * 6 + (end ? 2 : 0)]!;
}
const logTurn = (st: number, d: number) => (st === 1 ? d > 1 : d < 2 ? true : false);

function quad(out: Quads, ctx: Ctx, d: number, x: number, y: number, z: number, face: number, tint: number, clim: number, glow: number) {
  const n = DIRS[d]!, t = TAN[d]!, b = BIT[d]!;
  const ox = x + (n[0]! > 0 ? 1 : 0) + (t[0]! < 0 ? 1 : 0) + (b[0]! < 0 ? 1 : 0), oy = y + (n[1]! > 0 ? 1 : 0), oz = z + (n[2]! > 0 ? 1 : 0) + (t[2]! < 0 ? 1 : 0) + (b[2]! < 0 ? 1 : 0);
  const c0 = corner(ctx, d, ox, oy, oz) * 6;
  const c1 = corner(ctx, d, ox + t[0]!, oy + t[1]!, oz + t[2]!) * 6;
  const c2 = corner(ctx, d, ox + t[0]! + b[0]!, oy + t[1]! + b[1]!, oz + t[2]! + b[2]!) * 6;
  const c3 = corner(ctx, d, ox + b[0]!, oy + b[1]!, oz + b[2]!) * 6;
  const e = (o: number) => vals[o]! + vals[o + 2]! + vals[o + 4]!;
  const turn = e(c0) + e(c2) < e(c1) + e(c3) ? 1 : 0; // split along the brighter diagonal
  const q = out.n++, m4 = (k: number) => (vals[c0 + k]! + vals[c1 + k]! + vals[c2 + k]! + vals[c3 + k]!) / 4;
  faceLight[0] = (u8(m4(0)) | (u8(m4(4)) << 8) | (u8(m4(5)) << 16)) >>> 0;
  faceLight[1] = u8s(m4(1)) | (u8s(m4(2)) << 8) | (u8s(m4(3)) << 16);
  for (let k = 0; k < 4; k++) {
    const m = (k + turn) & 3, u = m === 1 || m === 2 ? 1 : 0, w = m > 1 ? 1 : 0, o = m === 0 ? c0 : m === 1 ? c1 : m === 2 ? c2 : c3, i = (q * 4 + k) * 4;
    out.pos[i] = (ox + t[0]! * u + b[0]! * w + MARGIN) * GRID;
    out.pos[i + 1] = high(oy + t[1]! * u + b[1]! * w);
    out.pos[i + 2] = (oz + t[2]! * u + b[2]! * w + MARGIN) * GRID;
    out.pos[i + 3] = (u * 16) | ((w * 16) << 5) | (glow << 10);
    out.face[q * 4 + k] = face;
    out.light[i] = u8(vals[o]!); out.light[i + 1] = u8s(vals[o + 1]!); out.light[i + 2] = u8s(vals[o + 2]!); out.light[i + 3] = u8s(vals[o + 3]!);
    out.extra[i] = u8(vals[o + 4]!); out.extra[i + 1] = u8(vals[o + 5]!); out.extra[i + 2] = tint; out.extra[i + 3] = clim;
  }
}

/** Everything a part of a model needs to know about its place. */
interface Site { ctx: Ctx; x: number; y: number; z: number; out: Quads; clim: number; front: number; /** Where the light of its corners is, four for each side, as far as it is known. */ corners: Int32Array; /** How far it stands from the middle of its cell, see rests. */ off?: readonly [number, number, number] }
const unknown = () => new Int32Array(24).fill(-1);
type V3 = [number, number, number];
/** Right where its cell is. */
const ON = [0, 0, 0] as const;
const CUT = 1 << 30, LOOSE = 1 << 31, TURNED = 1 << 29;
const least = (n: number) => Math.max(1, Math.min(16, Math.round(n)));

/** Which way the first and the second corner of a side lie from each other: 0 x, 1 y, 2 z. */
const ALONG = [2, 2, 0, 0, 0, 0] as const, ACROSS = [1, 1, 2, 2, 1, 1] as const;
/** What falls on the point that is looked at: sky, r, g, b, warm, cool. */
const soaked = new Float64Array(6);
/** Adds a share of what falls on one side of the cell, `f` along x, y and z of the way through it. */
function soak(s: Site, side: number, share: number, f: readonly number[]) {
  const a = f[ALONG[side]!]!, b = f[ACROSS[side]!]!;
  for (let m = 0; m < 4; m++) {
    const k = share * (m & 1 ? a : 1 - a) * (m > 1 ? b : 1 - b);
    if (k <= 0.001) continue;
    let c = s.corners[side * 4 + m]!;
    if (c < 0) {
      const at = [0, 0, 0]; at[side >> 1] = side & 1 ? 1 - s.front : s.front; at[ALONG[side]!] = m & 1; at[ACROSS[side]!] = m >> 1;
      c = s.corners[side * 4 + m] = corner(s.ctx, side, s.x + at[0]!, s.y + at[1]!, s.z + at[2]!) * 6;
    }
    for (let i = 0; i < 6; i++) soaked[i]! += vals[c + i]! * k;
  }
}

/**
 * One quad of a model. P are its corners in sixteenths of the cell, against the clock for whoever looks at it, `u` and `w` where they lie in its picture.
 * Light is taken from this block's own layer of cells and blended across the face. `N`: where a leaning or a round part looks at each of its corners.
 * It gets some of what falls on each side of the cell that it looks at, or one would see where one side ends and the next begins.
 */
function facet(s: Site, out: Quads, d: number, P: readonly V3[], u: readonly number[], w: readonly number[], face: number, glow: number, tint: number, last: number, N?: readonly V3[]) {
  out.reserve();
  const q = out.n++, { x, y, z, off = ON } = s, in01 = (c: number) => (c < 0 ? 0 : c > 16 ? 1 : c / 16);
  for (let k = 0; k < 4; k++) {
    const p = P[k]!, o = (q * 4 + k) * 4, f = [in01(p[0]), in01(p[1]), in01(p[2])], n = N?.[k];
    soaked.fill(0);
    if (!n) soak(s, d, 1, f); else for (let a = 0; a < 3; a++) { const share = n[a]! * n[a]!; if (share > 0.004) soak(s, a * 2 + (n[a]! < 0 ? 1 : 0), share, f); }
    out.pos[o] = Math.round((x + p[0] / 16 + off[0] + MARGIN) * GRID);
    out.pos[o + 1] = Math.round(high(y + p[1] / 16 + off[1]));
    out.pos[o + 2] = Math.round((z + p[2] / 16 + off[2] + MARGIN) * GRID);
    out.pos[o + 3] = u[k]! | (w[k]! << 5) | (glow << 10);
    out.face[q * 4 + k] = face;
    out.light[o] = u8(soaked[0]!); out.light[o + 1] = u8s(soaked[1]!); out.light[o + 2] = u8s(soaked[2]!); out.light[o + 3] = u8s(soaked[3]!);
    out.extra[o] = u8(soaked[4]!); out.extra[o + 1] = u8(soaked[5]!); out.extra[o + 2] = tint; out.extra[o + 3] = last;
  }
}

/** Where a facet looks, one long. */
function normal(P: readonly V3[]): V3 {
  const [a, b, c, d] = P as [V3, V3, V3, V3], e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const, f = [d[0] - b[0], d[1] - b[1], d[2] - b[2]] as const;
  return unit(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]);
}
const unit = (x: number, y: number, z: number): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
/** The side of a cell that is most like it. */
function facing(n: V3): number {
  const m = n.map(Math.abs), k = m[0]! > m[1]! && m[0]! > m[2]! ? 0 : m[1]! >= m[2]! ? 1 : 2;
  return k * 2 + (n[k]! < 0 ? 1 : 0);
}

/** How far a part curves on the way up, in the four bits there are for it: 8 is not at all. Seen from inside it is hollow by as much. */
const belly = (bx: B.ModelBox) => Math.max(0, Math.min(14, 8 + Math.round((bx.swell ?? 0) / 4)));
/** A turned part: a leg, a shade, a vase, a round table top. */
function turnedPart(s: Site | FaceVisitor, bx: B.ModelBox) {
  const n = bx.round!, [x0, y0, z0] = bx.from, [x1, y1, z1] = bx.to, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2, rz = (z1 - z0) / 2, [kx, kz] = bx.taper ?? [1, 1], hide = bx.hide ?? 0, F = bx.frame, step = (Math.PI * 2) / n;
  const at = (x: number, y: number, z: number): V3 => (F ? B.placed(F, x, y, z) : [x, y, z]), sin: number[] = [], cos: number[] = [];
  for (let k = 0; k <= n + 1; k++) { sin.push(Math.sin((k - 0.5) * step)); cos.push(Math.cos((k - 0.5) * step)); }
  const rim = (k: number, top: boolean): V3 => (top ? [cx + sin[k]! * rx * kx, y1, cz + cos[k]! * rz * kz] : [cx + sin[k]! * rx, y0, cz + cos[k]! * rz]);
  const tex = (d: number) => (typeof bx.tex === 'number' ? bx.tex : bx.tex[d]!), glow = bx.glow ?? 0, tint = bx.tint ?? 0, seed = bx.cut ?? 0, wide = Math.max(rx, rz) * Math.max(1, kx, kz), grain = bx.grain ?? 1;
  if (!(hide & 1)) {
    const w16 = least(2 * Math.sin(step / 2) * wide), h16 = least(Math.hypot(y1 - y0, rx * (1 - kx))), bend = Math.min(15, Math.round(90 / n)), swell = belly(bx);
    // where it looks at its edges: outwards, up or down as it widens, and more so where it bulges
    const rise = Math.atan2(rx * (1 - kx), y1 - y0), bulge = ((bx.swell ?? 0) * Math.PI) / 180, way = bx.inside ? -1 : 1, look = (k: number, e: number): V3 => {
      const [sx, , sz] = unit(sin[k]! * rz, 0, cos[k]! * rx), c = Math.cos(e) * way, l: V3 = [sx * c, Math.sin(e) * way, sz * c];
      return F ? unit(F[0]! * l[0] + F[1]! * l[1] + F[2]! * l[2], F[4]! * l[0] + F[5]! * l[1] + F[6]! * l[2], F[8]! * l[0] + F[9]! * l[1] + F[10]! * l[2]) : l;
    };
    const foot: V3[] = [], head: V3[] = [], footN: V3[] = [], headN: V3[] = [];
    for (let k = 0; k <= n; k++) { foot.push(at(...rim(k, false))); head.push(at(...rim(k, true))); footN.push(look(k, rise - bulge)); headN.push(look(k, rise + bulge)); }
    for (let k = 0; k < n; k++) {
      const [i, j] = bx.inside ? [k + 1, k] : [k, k + 1], P = [foot[i]!, foot[j]!, head[j]!, head[i]!], N = [footN[i]!, footN[j]!, headN[j]!, headN[i]!], dir = facing(normal(P));
      const face = (packFace(tex(0), bend, swell, w16, h16, dir, bx.inside ? 1 : 0) | (grain === 1 ? TURNED : 0) | CUT | LOOSE) >>> 0;
      if (typeof s === 'function') { s(dir, P); continue; }
      facet(s, s.out, dir, P, [0, w16, w16, 0], [0, 0, h16, h16], face, glow, tint, ((seed + (bx.inside ? n - k : k) * w16) & 15) | (seed & 240), N);
    }
  }
  for (const top of [true, false]) {
    if (hide & (top ? 4 : 8)) continue;
    const up = top !== (bx.inside === true), y = top ? y1 : y0, k2 = top ? [kx, kz] : [1, 1], mid: V3 = [cx, y, cz];
    for (let k = 0; k < n; k += 2) {
      const a = rim(k, top), b = rim(k + 1, top), c = rim(k + 2, top), L = up ? [mid, a, b, c] : [mid, c, b, a], P = L.map((p) => at(...p)), lean = normal(P), dir = facing(lean), in16 = (v: number) => Math.max(0, Math.min(31, Math.round(v)));
      const face = (bx.fluid ? packFace(0, 0, 0, 16, 16, dir) : packFace(tex(top ? 2 : 3), 0, F ? 15 : 0, 16, 16, dir) | CUT | (F ? LOOSE : 0)) >>> 0;
      if (typeof s === 'function') { s(dir, P); continue; }
      facet(s, bx.fluid ? wet : s.out, dir, P, L.map((p) => in16(p[0] - cx + rx * k2[0]!)), L.map((p) => in16(up ? cz + rz * k2[1]! - p[2] : p[2] - cz + rz * k2[1]!)), face, glow, bx.fluid ? 255 : tint, seed, F && [lean, lean, lean, lean]);
    }
  }
}

/** `under`: rugs that lie under furniture. Rugs see each other there, and with `rug` it is such a one that is drawn. */
function modelBlock(ctx: Ctx, x: number, y: number, z: number, at: (x: number, y: number, z: number) => number, climate: Uint8Array, OFF: number[], under: Map<number, number> | null, rug = 0) {
  const { v, H } = ctx, i = at(x, y, z), val = rug || v[i]!, def = B.BLOCKS[val & 255]!, flat = under !== null && B.RUGS.has(val & 255);
  const boxes = def.model!(val >> 8, (dx, dy, dz) => { if (y + dy < 0 || y + dy >= H) return 0; const n = at(x + dx, y + dy, z + dz); return (flat && under!.get(n)) || v[n]!; }, hash3(ctx.X0 + x, y, ctx.Z0 + z, 21) & 7);
  // a full block of its own shape is lit from the cells around it, anything else from its own cell
  const s: Site = { ctx, x, y, z, out: sky[i]! > 0 || def.opaque ? day : cave, clim: climate[z * 32 + x]!, front: def.opaque ? 1 : 0, corners: unknown(), off: rests((a, b, c) => (b < 0 || b >= H ? 0 : v[at(a, b, c)]!), x, y, z, val) ?? ON };
  for (const bx of boxes) parts(s, bx, (d) => !(d === 2 && y === H - 1) && !(d === 3 && y === 0) && (B.OPAQUE[v[i + OFF[d]!]! & 255] === 1 || (bx.glass === true && (v[i + OFF[d]!]! & 255) === (val & 255))));
}

type FaceVisitor = (face: number, points: readonly V3[]) => void;
const cube: B.ModelBox = { from: [0, 0, 0], to: [16, 16, 16], tex: 0 };
/** Recreate just the faces of a touched block, including connected, turned and tapered parts.
 * Points are in the same sixteenths as facet(), before applying rests() and grid rounding. */
export function blockFaces(get: Get, x: number, y: number, z: number, v: number, visit: FaceVisitor) {
  const id = v & 255, def = B.BLOCKS[id]!, adjacent = (dx: number, dy: number, dz: number) => get(x + dx, y + dy, z + dz);
  if (B.PASSAGES.has(id) || def.kind === 'air' || def.kind === 'fluid' || def.kind === 'plant') return;
  const boxes = def.model?.(v >> 8, adjacent, hash3(x, y, z, 21) & 7) ?? [cube];
  for (const bx of boxes) if (!bx.fluid) parts(visit, bx, (d) => {
    const [dx, dy, dz] = DIRS[d]!, next = adjacent(dx, dy, dz) & 255;
    return !!B.OPAQUE[next] || ((bx.glass || id === B.GLASS) && next === id);
  });
}

/** All sides of a box; those that lie on the edge of the cell are left out where something is `shut` in front of them. `lit`: all of them get the light that falls on that side of the block. */
function parts(s: Site | FaceVisitor, bx: B.ModelBox, shut: (d: number) => boolean, lit = -1) {
  if (bx.round) { turnedPart(s, bx); return; }
  const { from, to, taper, frame, warp } = bx, bent = frame !== undefined || taper !== undefined, seed = bx.cut, fine = seed !== undefined;
  const long = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], grain = bx.grain ?? (seed === 255 ? -1 : long[0]! >= long[1]! && long[0]! >= long[2]! ? 0 : long[1]! >= long[2]! ? 1 : 2); // masonry lies in rows, however tall the part
  for (let d = 0; d < 6; d++) {
    if (bx.hide && (bx.hide >> d) & 1) continue;
    const n = DIRS[d]!, t = TAN[d]!, b = BIT[d]!, axis = d >> 1, positive = (d & 1) === 0;
    const plane = positive ? to[axis]! : from[axis]!;
    if (!warp && !bent && (positive ? plane === 16 : plane === 0) && shut(d)) continue;
    const flat: V3[] = [], u: number[] = [], w: number[] = [];
    for (let k = 0; k < 4; k++) {
      const right = k === 1 || k === 2, up = k > 1, p: V3 = [0, 0, 0];
      for (let a = 0; a < 3; a++) {
        if (n[a] !== 0) p[a] = plane;
        else if (t[a] !== 0) p[a] = t[a]! > 0 === right ? to[a]! : from[a]!;
        else p[a] = b[a]! > 0 === up ? to[a]! : from[a]!;
      }
      flat.push(p);
    }
    const ta = t.findIndex((q) => q !== 0), ba = b.findIndex((q) => q !== 0), w16 = least(long[ta]!), h16 = least(long[ba]!);
    for (let k = 0; k < 4; k++) {
      const along = (a: number, e: number) => Math.max(0, Math.min(16, Math.round(e > 0 ? flat[k]![a]! : 16 - flat[k]![a]!)));
      u.push(bx.glass ? along(ta, t[ta]!) : k === 1 || k === 2 ? w16 : 0);
      w.push(bx.glass ? along(ba, b[ba]!) : k > 1 ? h16 : 0);
    }
    let P: V3[] = flat, dir = d, N: V3[] | undefined;
    if (taper) { const cx = (from[0] + to[0]) / 2, cz = (from[2] + to[2]) / 2; P = P.map((p) => { const h = (p[1] - from[1]) / Math.max(1e-6, long[1]!); return [cx + (p[0] - cx) * (1 + (taper[0] - 1) * h), p[1], cz + (p[2] - cz) * (1 + (taper[1] - 1) * h)]; }); }
    if (warp) P = P.map(warp);
    if (frame) { P = P.map((p) => B.placed(frame, p[0], p[1], p[2])); const lean = normal(P); dir = facing(lean); N = [lean, lean, lean, lean]; }
    if (typeof s === 'function') { s(dir, P); continue; }
    const layer = typeof bx.tex === 'number' ? bx.tex : bx.tex[d]!;
    let face: number;
    if (bx.glass) face = packFace(bx.veil ? 2 : 1, 12, 0, 16, 16, dir, 0);
    else if (bx.fluid) face = packFace(0, 0, 0, 16, 16, dir, 0);
    else if (bx.bend !== undefined && d > 3) { const e = Math.abs(bx.bend), far = e > 30, c = Math.min(15, Math.round(e / (far ? 4 : 2))); face = packFace(layer, c, c ? belly(bx) : 15, w16, h16, dir, (c && (bx.bend < 0) === (d === 4) ? 1 : 0) | (far ? 2 : 0)) | (grain === ba ? TURNED : 0) | CUT | LOOSE; }
    else if (!fine) face = packFace(layer, bent ? 0 : 15, 0, w16, h16, dir, 0) | (bx.upright && axis !== 1 ? TURNED : 0) | (bent ? LOOSE : 0);
    else {
      // an edge on the border of the cell goes on in the next one
      const rim = (a: number, far: boolean) => (far ? to[a]! !== 16 : from[a]! !== 0), edges = (rim(ta, t[ta]! < 0) ? 1 : 0) | (rim(ta, t[ta]! > 0) ? 2 : 0) | (rim(ba, b[ba]! < 0) ? 4 : 0) | (rim(ba, b[ba]! > 0) ? 8 : 0);
      face = packFace(layer, bent ? 0 : edges, bent ? Math.min(14, bx.soft ?? 0) : bx.soft ?? 0, w16, h16, dir, 0) | (grain === ba ? TURNED : 0) | CUT | (bent ? LOOSE : 0);
    }
    // still water has a flow nothing else has, so that it neither heaves nor foams
    facet(s, bx.glass || bx.fluid ? wet : s.out, lit < 0 ? dir : lit, P, u, w, face >>> 0, bx.glow ?? 0, bx.fluid ? 255 : bx.tint ?? 0, fine ? seed! & 255 : s.clim, lit < 0 ? N : undefined);
  }
}

/** Fluids and glass. The fluid mesh reuses the quad layout; its layer byte is 0 water, 1 glass, 2 the light in a portal. Magma goes to the solid mesh. */
function fluidBlock(ctx: Ctx, x: number, y: number, z: number, at: (x: number, y: number, z: number) => number, climate: Uint8Array, OFF: number[]) {
  const { v, H } = ctx, i = at(x, y, z), val = v[i]!, id = val & 255;
  const magma = id === B.MAGMA, glass = id === B.GLASS, water = B.WET[id] === 1;
  const stain = glass ? val >> 8 : 0; // the colour of a pane takes the place of the way that water flows
  const out = magma ? (sky[i]! > 0 ? day : cave) : wet;
  const same = (j: number, yy: number) => yy >= 0 && yy < H && (water ? B.WET[v[j]! & 255] === 1 : (v[j]! & 255) === id);
  const fstate = (u: number) => (B.UNDERWATER[u & 255] ? 0 : B.stateOf(u));
  const covered = same(i + 1, y + 1);
  // surface height at each corner: mean of the four cells that share it
  const hs = [1, 1, 1, 1];
  let fx = 0, fz = 0;
  if (!glass && !covered) {
    for (let k = 0; k < 4; k++) {
      let sum = 0, n = 0, full = false;
      for (let m = 0; m < 4; m++) {
        const cx = x + (k & 1) - (m & 1), cz = z + (k >> 1) - (m >> 1), j = at(cx, y, cz);
        if (same(j, y)) { if (same(j + 1, y + 1)) full = true; const fs = fstate(v[j]!); const w = fs === 0 ? 8 : 1; sum += fluidHeight(fs) * w; n += w; } else if (!B.SOLID[v[j]! & 255]) n += 0.6;
      }
      hs[k] = full ? 1 : n ? sum / n : FLUID_TOP;
    }
    fx = hs[0]! + hs[2]! - hs[1]! - hs[3]!;
    fz = hs[0]! + hs[1]! - hs[2]! - hs[3]!;
  }
  // how deep it is under each corner, for whoever cannot look at the ground to find out, see LEAN_WATER in water.ts
  const deep = [0, 0, 0, 0];
  if (water && !covered) for (let k = 0; k < 4; k++) {
    let sum = 0;
    for (let m = 0; m < 4; m++) for (let j = at(x + (k & 1) - (m & 1), y, z + (k >> 1) - (m >> 1)), d = 0; d < 15 && same(j, y - d); d++, j--) sum++;
    deep[k] = Math.round((sum / 4) * 17);
  }
  const falling = fstate(val) & 8 ? 1 : 0;
  const flow = ((Math.round(Math.max(-1, Math.min(1, fx)) * 7) + 7) | ((Math.round(Math.max(-1, Math.min(1, fz)) * 7) + 7) << 4)) & 255;
  for (let d = 0; d < 6; d++) {
    if (d === 3 && y === 0) continue;
    const topOpen = d === 2 && y === H - 1, nb = topOpen ? 0 : v[i + OFF[d]!]! & 255;
    if ((water ? B.WET[nb] === 1 : nb === id) || (B.OPAQUE[nb] && !(d === 2 && !covered && !glass))) continue;
    if (d === 2 && covered) continue;
    out.reserve();
    const n = DIRS[d]!, t = TAN[d]!, b = BIT[d]!, q = out.n++;
    const ox = (n[0]! > 0 ? 1 : 0) + (t[0]! < 0 ? 1 : 0) + (b[0]! < 0 ? 1 : 0), oy = n[1]! > 0 ? 1 : 0, oz = (n[2]! > 0 ? 1 : 0) + (t[2]! < 0 ? 1 : 0) + (b[2]! < 0 ? 1 : 0);
    const face = magma ? packFace(B.FACE_TEX[B.BASALT * 6]!, 0, 0, 16, 16, d, 0) : packFace(glass ? 1 : 0, glass ? 15 : 0, 0, 16, 16, d, falling);
    for (let k = 0; k < 4; k++) {
      const u = k === 1 || k === 2 ? 1 : 0, w = k > 1 ? 1 : 0;
      const px = ox + t[0]! * u + b[0]! * w, py = oy + t[1]! * u + b[1]! * w, pz = oz + t[2]! * u + b[2]! * w;
      const c = corner(ctx, d, x + px, y + py, z + pz) * 6, o = (q * 4 + k) * 4;
      out.pos[o] = (x + px + MARGIN) * GRID;
      out.pos[o + 1] = high(y + (py ? hs[(pz << 1) | px]! : 0));
      out.pos[o + 2] = (z + pz + MARGIN) * GRID;
      out.pos[o + 3] = (u * 16) | ((w * 16) << 5) | ((magma ? 5 : 0) << 10);
      out.face[q * 4 + k] = face;
      out.light[o] = u8(vals[c]!); out.light[o + 1] = u8s(vals[c + 1]!); out.light[o + 2] = u8s(vals[c + 2]!); out.light[o + 3] = u8s(vals[c + 3]!);
      out.extra[o] = u8(vals[c + 4]!); out.extra[o + 1] = u8(vals[c + 5]!); out.extra[o + 2] = magma ? 0 : glass ? stain : flow; out.extra[o + 3] = magma || glass ? climate[z * 32 + x]! : deep[((pz & 1) << 1) | (px & 1)]!;
    }
  }
}
