import { MATERIALS } from '../data/materials.ts';
import { hash3 } from '../core/math.ts';
import * as B from './blocks.ts';
import { PAD, PW, floodLight } from './light.ts';

/*
 * Vertex layout shared by near chunks and distant terrain, 20 bytes:
 *   pos   u16x4  xyz in 1/128 block, w = u | v << 5 (sixteenths) | glow << 10
 *   face  u32    layer:8 convex:4 concave:4 w-1:4 h-1:4 dir:3 fringe:2
 *   light u8x4   sky visibility, bounced light rgb
 *   extra u8x4   warm light, cool light, palette index, climate
 */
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

export interface MeshResult {
  solid: QuadMesh;
  /** Quads before this index see daylight; the rest are cave walls that are only drawn near the player. */
  surfaceQuads: number;
  fluid: QuadMesh;
  grass: DetailSet;
  leaves: DetailSet;
  plants: DetailSet;
  /** Positions of flames, embers, nests and mirrors: x, y, z, kind. */
  emitters: Float32Array;
  /** sky << 4 | warm for the chunk itself, columns of H, and the light of crystals in the same order, two to a byte, where there is any. */
  light: Uint8Array;
  cool: Uint8Array | null;
  H: number;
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

/** Linear albedo per block, split into the top face and the rest. */
const ALB = new Float32Array(256 * 6);
for (const b of B.BLOCKS) {
  const top = MATERIALS[b.tex[2]!]!.mean, side = MATERIALS[b.tex[0]!]!.mean;
  const turf = b.id === B.TURF || b.id === B.TALLGRASS;
  for (let k = 0; k < 3; k++) {
    ALB[b.id * 6 + k] = turf ? [0.105, 0.14, 0.045][k]! : top[k]!;
    ALB[b.id * 6 + 3 + k] = b.id === B.WOOL ? 0.5 : side[k]!;
    b.mean[k] = turf ? [0.12, 0.18, 0.035][k]! : top[k]!;
  }
}
const LEVEL = Float32Array.from({ length: 16 }, (_, i) => Math.pow(i / 15, 1.6));

let sky = new Uint8Array(0), warm = new Uint8Array(0), cool = new Uint8Array(0);
/** Per corner results: sky, r, g, b, warm, cool. */
let vals = new Float32Array(6 * 65536);
let nVals = 0;
const stamp = new Int32Array(33 * 33 * 257), slot = new Int32Array(33 * 33 * 257);
let epoch = 0;

interface Ctx { v: Uint16Array; H: number; rays: RaySet }

/**
 * Light arriving at a block corner for faces pointing in direction d. (x, y, z) is the corner in chunk space;
 * the four cells in front of the face that touch it are sampled, blocked ones contribute darkness.
 */
function corner(ctx: Ctx, d: number, x: number, y: number, z: number): number {
  const key = (z * 33 + x) * 257 + y;
  if (stamp[key] === epoch) return slot[key]!;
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
          r += ALB[o]! * f;
          g += ALB[o + 1]! * f;
          bl += ALB[o + 2]! * f;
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
  stamp[key] = epoch;
  slot[key] = nVals;
  return nVals++;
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

export interface MeshJob { blocks: Uint16Array; H: number; cx: number; cz: number; climate: Uint8Array; seed: number }

const FLUID_TOP = 14.2 / 16;
const fluidHeight = (st: number) => (st & 8 ? 1 : st === 0 ? FLUID_TOP : Math.max(0.12, FLUID_TOP * (1 - (st & 7) / 8)));

/** Light of the chunk itself, cut out of its padded volume. */
function centre(H: number): { light: Uint8Array; cool: Uint8Array | null } {
  const light = new Uint8Array(32 * 32 * H), blue = new Uint8Array((light.length + 1) >> 1);
  let any = 0;
  for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) {
    const s = ((z + PAD) * PW + x + PAD) * H, o = (z * 32 + x) * H;
    for (let y = 0; y < H; y++) {
      const i = o + y, c = cool[s + y]!;
      light[i] = (sky[s + y]! << 4) | warm[s + y]!;
      if (c) { blue[i >> 1]! |= c << ((i & 1) * 4); any = 1; }
    }
  }
  return { light, cool: any ? blue : null };
}
/** Only the light, for a server that draws nothing. */
export function lightChunk(job: Pick<MeshJob, 'blocks' | 'H'>): Pick<MeshResult, 'light' | 'cool' | 'H'> {
  const N = PW * PW * job.H;
  if (sky.length < N) { sky = new Uint8Array(N); warm = new Uint8Array(N); cool = new Uint8Array(N); }
  floodLight(job.blocks, job.H, sky, warm, cool);
  return { ...centre(job.H), H: job.H };
}

export function meshChunk(job: MeshJob): MeshResult {
  const { blocks: v, H, climate } = job;
  const N = PW * PW * H, X0 = job.cx * 32, Z0 = job.cz * 32;
  if (sky.length < N) { sky = new Uint8Array(N); warm = new Uint8Array(N); cool = new Uint8Array(N); }
  floodLight(v, H, sky, warm, cool);
  const ctx: Ctx = { v, H, rays: buildRays(H) };
  day.n = cave.n = wet.n = 0;
  nVals = 0;
  const OFF = DIRS.map((d) => (d[2] * PW + d[0]) * H + d[1]);
  const TOFF = TAN.map((d) => (d[2] * PW + d[0]) * H + d[1]), BOFF = BIT.map((d) => (d[2] * PW + d[0]) * H + d[1]);
  const at = (x: number, y: number, z: number) => ((z + PAD) * PW + x + PAD) * H + y;
  const get = (i: number, y: number) => (y < 0 || y >= H ? 0 : v[i]!);

  // one sweep collects exposed faces per direction and handles everything that is not a plain cube
  const lists: number[][] = [[], [], [], [], [], []];
  const models: number[] = [], fluids: number[] = [], glass: number[] = [], emit: number[] = [];
  const grass = new Cells(), leaves = new Cells(6), plants = new Cells();
  let yMin = H, yMax = 0;
  for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) {
    const o = at(x, 0, z), clim = climate[z * 32 + x]!;
    for (let y = H - 1; y >= 0; y--) {
      const i = o + y, val = v[i]!;
      if (val === 0) continue;
      const id = val & 255, kind = B.KIND[id]!;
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
            if (up !== B.SNOW_LAYER && B.KIND[up] !== 4 && !B.LOW[up]) {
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
        models.push(x, y, z);
        if (id === B.POT) {
          const L = cellLight(ctx, 2, x, y, z);
          if (val >> 8) plants.add(x, z, 0, packXYZ(X0 + x, y, Z0 + z, 0), L[0]!, val >>> 0, withClimate(L, clim));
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
        // reeds stack; the shader needs to know where the culm starts and ends
        const st = id === B.REED ? ((get(i + 1, y + 1) & 255) === B.REED ? 0 : 1) | ((get(i - 1, y - 1) & 255) === B.REED ? 0 : 2) : B.stateOf(val);
        plants.add(x, z, 0, packXYZ(X0 + x, y, Z0 + z, 0), L[0]!, ((rnd & 0xffff0000) | (st << 8) | id) >>> 0, withClimate(L, clim));
        if (y > yMax) yMax = y;
      } else if (kind === 4) fluids.push(x, y, z);
      else if (kind === 5) glass.push(x, y, z);
      if (id === B.TORCH) emit.push(x, y, z, B.stateOf(val));
      else if (B.KILNS.has(id) && B.stateOf(val) & B.KILN_LIT_STATE) emit.push(x, y, z, 16 + (B.stateOf(val) & 3));
      else if (id === B.LANTERN) emit.push(x, y, z, 32);
      else if (id === B.THRUM_TORCH && !(val >> 8 & 8)) emit.push(x, y, z, 64 + (val >> 8));
      else if (id === B.LAMP && val >> 8 & 1) emit.push(x, y, z, 80);
      else if (id === B.CAMPFIRE && !(val >> 8 & 4)) emit.push(x, y, z, 96);
      else if (id === B.BEE_NEST || (id === B.HIVE && B.honeyIn(val))) emit.push(x, y, z, 112 + (val >> 8 & 3) + (id === B.HIVE ? 4 : 0) + (B.honeyIn(val) === B.BRIM ? 8 : 0));
      else if (id === B.MIRROR && !(val >> 8 & 8)) emit.push(x, y, z, 128 + (val >> 8 & 3));
      else if (id === B.CHIMNEY && !(val >> 8 & 1)) emit.push(x, y, z, 144);
      else if (id === B.MAGMA && y < H - 1 && v[i + 1] === 0 && (hash3(x, y, z, 3) & 15) === 0) emit.push(x, y, z, 48);
    }
  }

  // plain cubes, one direction at a time so corner results can be shared between neighbours
  for (let d = 0; d < 6; d++) {
    epoch++;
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
      let layer = B.FACE_TEX[id * 6 + d]!, fringe = 0;
      if ((id === B.TURF || id === B.SNOWTURF || id === B.LITTER) && d !== 2 && d !== 3 && !top && !B.OPAQUE[v[i + 1]! & 255]) fringe = id === B.TURF ? 1 : id === B.SNOWTURF ? 2 : 3;
      if (d === 2 && id === B.TURF && (get(i + 1, y + 1) & 255) === B.SNOW_LAYER) layer = B.FACE_TEX[B.SNOW * 6]!;
      const isLog = B.TREE_TRUNKS.has(id) && B.stateOf(val) !== 0;
      if (isLog) layer = logFace(id, B.stateOf(val), d);
      const face = packFace(layer, convex, concave, 16, 16, d, fringe) | (isLog && logTurn(B.stateOf(val), d) ? 1 << 29 : 0);
      quad(out, ctx, d, x, y, z, face >>> 0, B.cubeTint(val), climate[z * 32 + x]!, 0);
      if (B.IS_LEAF[id] && front > 0) {
        // twigs grow on every open face and reuse the light baked for it
        let open = 0;
        for (let e = 0; e < 6; e++) if (!((e === 2 && top) ? 0 : e === 3 && y === 0 ? 1 : B.OPAQUE[v[i + OFF[e]!]! & 255])) open |= 1 << e;
        leaves.add(x, z, d, packXYZ(X0 + x, y, Z0 + z, d), faceLight[0]!, ((hash3(X0 + x, y, Z0 + z, d) & 0xffff0000) | (open << 8) | (id - B.OAK_LEAVES)) >>> 0, withClimate(faceLight, climate[z * 32 + x]!));
      }
    }
  }

  epoch++;
  for (let m = 0; m < models.length; m += 3) modelBlock(ctx, models[m]!, models[m + 1]!, models[m + 2]!, at, climate, OFF);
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

  return { solid: day.slice(), surfaceQuads, fluid: wet.slice(), grass: grass.pack(), leaves: leaves.pack(), plants: plants.pack(), emitters: Float32Array.from(emit), ...centre(H), H, yMin: Math.max(0, yMin), yMax: Math.min(256, yMax + 2) };
}

const packXYZ = (x: number, y: number, z: number, flags: number) => ((x & 1023) | ((z & 1023) << 10) | (y << 20) | (flags << 28)) >>> 0;

// light of a whole cell, averaged over the corners of its floor: [packed levels, packed bounce]
const pair = [0, 0];
/** Sky visibility at the four corners of the last cell passed to cellLight, a nibble each. */
let corners = 0;
/** Mean light of the last quad, packed like cellLight. */
const faceLight = [0, 0];
const withClimate = (L: number[], clim: number) => ((L[1]! & 0x00ffffff) | (clim << 24)) >>> 0;
let cellEpochOwner = -1;
function cellLight(ctx: Ctx, d: number, x: number, y: number, z: number): number[] {
  if (cellEpochOwner !== epoch) { epoch++; cellEpochOwner = epoch; }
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
    out.pos[i] = (ox + t[0]! * u + b[0]! * w) * 128;
    out.pos[i + 1] = (oy + t[1]! * u + b[1]! * w) * 128;
    out.pos[i + 2] = (oz + t[2]! * u + b[2]! * w) * 128;
    out.pos[i + 3] = (u * 16) | ((w * 16) << 5) | (glow << 10);
    out.face[q * 4 + k] = face;
    out.light[i] = u8(vals[o]!); out.light[i + 1] = u8s(vals[o + 1]!); out.light[i + 2] = u8s(vals[o + 2]!); out.light[i + 3] = u8s(vals[o + 3]!);
    out.extra[i] = u8(vals[o + 4]!); out.extra[i + 1] = u8(vals[o + 5]!); out.extra[i + 2] = tint; out.extra[i + 3] = clim;
  }
}

function modelBlock(ctx: Ctx, x: number, y: number, z: number, at: (x: number, y: number, z: number) => number, climate: Uint8Array, OFF: number[]) {
  const { v, H } = ctx, i = at(x, y, z), val = v[i]!, def = B.BLOCKS[val & 255]!;
  const boxes = def.model!(val >> 8, (dx, dy, dz) => (y + dy < 0 || y + dy >= H ? 0 : v[at(x + dx, y + dy, z + dz)]!));
  // a full block of its own shape is lit from the cells around it, anything else from its own cell
  const own = sky[i]! > 0 || def.opaque ? day : cave, clim = climate[z * 32 + x]!, front = def.opaque ? 1 : 0;
  for (const bx of boxes) for (let d = 0; d < 6; d++) {
    const n = DIRS[d]!, t = TAN[d]!, b = BIT[d]!, axis = d >> 1, positive = (d & 1) === 0;
    const plane = positive ? bx.to[axis]! : bx.from[axis]!;
    if (!bx.warp && (positive ? plane === 16 : plane === 0) && !(d === 2 && y === H - 1) && !(d === 3 && y === 0) && (B.OPAQUE[v[i + OFF[d]!]! & 255] || (bx.glass && (v[i + OFF[d]!]! & 255) === (val & 255)))) continue;
    const out = bx.glass ? wet : own;
    out.reserve();
    const P: number[][] = [];
    for (let k = 0; k < 4; k++) {
      const u = k === 1 || k === 2 ? 1 : 0, w = k > 1 ? 1 : 0, p = [0, 0, 0];
      for (let a = 0; a < 3; a++) {
        if (n[a] !== 0) p[a] = plane;
        else if (t[a] !== 0) p[a] = (t[a]! > 0 ? u : 1 - u) ? bx.to[a]! : bx.from[a]!;
        else p[a] = (b[a]! > 0 ? w : 1 - w) ? bx.to[a]! : bx.from[a]!;
      }
      P.push(p);
    }
    const ta = t.findIndex((q) => q !== 0), ba = b.findIndex((q) => q !== 0);
    const w16 = Math.max(1, Math.min(16, Math.round(bx.to[ta]! - bx.from[ta]!))), h16 = Math.max(1, Math.min(16, Math.round(bx.to[ba]! - bx.from[ba]!)));
    const layer = typeof bx.tex === 'number' ? bx.tex : bx.tex[d]!;
    const face = bx.glass ? packFace(1, 12, 0, 16, 16, d, 0) : packFace(layer, 15, 0, w16, h16, d, 0) | (bx.upright && axis !== 1 ? 1 << 29 : 0);
    const q = out.n++;
    // light is taken from this block's own layer of cells and blended across the face
    if (cellEpochOwner !== -100 - d) { epoch++; cellEpochOwner = -100 - d; }
    for (let k = 0; k < 4; k++) {
      const flat = P[k]!, p = bx.warp ? bx.warp(flat as [number, number, number]) : flat, o = (q * 4 + k) * 4, in01 = (c: number) => (c < 0 ? 0 : c > 16 ? 1 : c / 16);
      const fx = in01(p[0]!), fy = in01(p[1]!), fz = in01(p[2]!);
      const L = [0, 0, 0, 0, 0, 0];
      for (let m = 0; m < 4; m++) {
        const cu = m & 1, cw = m >> 1;
        const cc = [0, 0, 0], f = [fx, fy, fz];
        let weight = 1;
        for (let a = 0; a < 3; a++) {
          if (n[a] !== 0) cc[a] = positive ? front : 1 - front;
          else { const s = t[a] !== 0 ? cu : cw; cc[a] = s; weight *= s ? f[a]! : 1 - f[a]!; }
        }
        if (weight <= 0.001) continue;
        const c = corner(ctx, d, x + cc[0]!, y + cc[1]!, z + cc[2]!) * 6;
        for (let a = 0; a < 6; a++) L[a]! += vals[c + a]! * weight;
      }
      out.pos[o] = Math.max(0, x + p[0]! / 16) * 128;
      out.pos[o + 1] = Math.max(0, y + p[1]! / 16) * 128;
      out.pos[o + 2] = Math.max(0, z + p[2]! / 16) * 128;
      const along = (a: number, s: number) => Math.round(s > 0 ? flat[a]! : 16 - flat[a]!), u = bx.glass ? along(ta, t[ta]!) : k === 1 || k === 2 ? w16 : 0, w = bx.glass ? along(ba, b[ba]!) : k > 1 ? h16 : 0;
      out.pos[o + 3] = u | (w << 5) | ((bx.glow ?? 0) << 10);
      out.face[q * 4 + k] = face;
      out.light[o] = u8(L[0]!); out.light[o + 1] = u8s(L[1]!); out.light[o + 2] = u8s(L[2]!); out.light[o + 3] = u8s(L[3]!);
      out.extra[o] = u8(L[4]!); out.extra[o + 1] = u8(L[5]!); out.extra[o + 2] = bx.tint ?? 0; out.extra[o + 3] = clim;
    }
  }
}

/** Fluids and glass. The fluid mesh reuses the quad layout; its layer byte is 0 water, 1 glass. Magma goes to the solid mesh. */
function fluidBlock(ctx: Ctx, x: number, y: number, z: number, at: (x: number, y: number, z: number) => number, climate: Uint8Array, OFF: number[]) {
  const { v, H } = ctx, i = at(x, y, z), val = v[i]!, id = val & 255;
  const magma = id === B.MAGMA, glass = id === B.GLASS;
  const out = magma ? (sky[i]! > 0 ? day : cave) : wet;
  const same = (j: number, yy: number) => yy >= 0 && yy < H && (v[j]! & 255) === id;
  const covered = same(i + 1, y + 1);
  // surface height at each corner: mean of the four cells that share it
  const hs = [1, 1, 1, 1];
  let fx = 0, fz = 0;
  if (!glass && !covered) {
    for (let k = 0; k < 4; k++) {
      let sum = 0, n = 0, full = false;
      for (let m = 0; m < 4; m++) {
        const cx = x + (k & 1) - (m & 1), cz = z + (k >> 1) - (m >> 1), j = at(cx, y, cz);
        if (same(j, y)) { if (same(j + 1, y + 1)) full = true; const w = B.stateOf(v[j]!) === 0 ? 8 : 1; sum += fluidHeight(v[j]! >> 8) * w; n += w; } else if (!B.SOLID[v[j]! & 255]) n += 0.6;
      }
      hs[k] = full ? 1 : n ? sum / n : FLUID_TOP;
    }
    fx = hs[0]! + hs[2]! - hs[1]! - hs[3]!;
    fz = hs[0]! + hs[1]! - hs[2]! - hs[3]!;
  }
  const falling = (val >> 8) & 8 ? 1 : 0;
  const flow = ((Math.round(Math.max(-1, Math.min(1, fx)) * 7) + 7) | ((Math.round(Math.max(-1, Math.min(1, fz)) * 7) + 7) << 4)) & 255;
  for (let d = 0; d < 6; d++) {
    if (d === 3 && y === 0) continue;
    const topOpen = d === 2 && y === H - 1, nb = topOpen ? 0 : v[i + OFF[d]!]! & 255;
    if (nb === id || (B.OPAQUE[nb] && !(d === 2 && !covered && !glass))) continue;
    if (d === 2 && covered) continue;
    if (cellEpochOwner !== -200 - d) { epoch++; cellEpochOwner = -200 - d; }
    out.reserve();
    const n = DIRS[d]!, t = TAN[d]!, b = BIT[d]!, q = out.n++;
    const ox = (n[0]! > 0 ? 1 : 0) + (t[0]! < 0 ? 1 : 0) + (b[0]! < 0 ? 1 : 0), oy = n[1]! > 0 ? 1 : 0, oz = (n[2]! > 0 ? 1 : 0) + (t[2]! < 0 ? 1 : 0) + (b[2]! < 0 ? 1 : 0);
    const face = magma ? packFace(B.FACE_TEX[B.BASALT * 6]!, 0, 0, 16, 16, d, 0) : packFace(glass ? 1 : 0, glass ? 15 : 0, 0, 16, 16, d, falling);
    for (let k = 0; k < 4; k++) {
      const u = k === 1 || k === 2 ? 1 : 0, w = k > 1 ? 1 : 0;
      const px = ox + t[0]! * u + b[0]! * w, py = oy + t[1]! * u + b[1]! * w, pz = oz + t[2]! * u + b[2]! * w;
      const c = corner(ctx, d, x + px, y + py, z + pz) * 6, o = (q * 4 + k) * 4;
      out.pos[o] = (x + px) * 128;
      out.pos[o + 1] = (y + (py ? hs[(pz << 1) | px]! : 0)) * 128;
      out.pos[o + 2] = (z + pz) * 128;
      out.pos[o + 3] = (u * 16) | ((w * 16) << 5) | ((magma ? 5 : 0) << 10);
      out.face[q * 4 + k] = face;
      out.light[o] = u8(vals[c]!); out.light[o + 1] = u8s(vals[c + 1]!); out.light[o + 2] = u8s(vals[c + 2]!); out.light[o + 3] = u8s(vals[c + 3]!);
      out.extra[o] = u8(vals[c + 4]!); out.extra[o + 1] = u8(vals[c + 5]!); out.extra[o + 2] = magma ? 0 : flow; out.extra[o + 3] = climate[z * 32 + x]!;
    }
  }
}
