import { hash3 } from '../../../core/math.ts';
import * as B from '../../blocks.ts';
import * as F from '../../furniture.ts';

const CS = 32;
const WORLD_H = 256;
const cidx = (x: number, y: number, z: number) => (((z << 5) | x) << 8) | y;

/** Standing floor height of Helix's Town (ground block sits at y = HELIX_Y - 1). */
export const HELIX_Y = 66;
export const HELIX_SEA = 64;

// ------------------------------------------------------------------ block palette

export const AIR = B.AIR;
export const TURF = B.TURF;
export const DIRT = B.DIRT;
export const STONE = B.STONE;
export const SLATE = B.SLATE;
export const ROOTROCK = B.ROOTROCK;
export const SAND = B.SAND;
export const SANDSTONE = B.SANDSTONE;
export const WATER = B.WATER;
export const PATH = B.PATH;

/** Vibrant architectural colours using Tussock's native PBR materials. */
export const WHITE = B.SNOW;
export const PLASTER = B.PLASTER;
export const CREAM = B.END_STONE;
export const END_BRICKS = B.voxel(B.END_STONE, 1);
export const ASHLAR = B.ASHLAR;
export const RUBBLE = B.RUBBLE;
export const LIGHT_GRAY = B.IRON_BLOCK;
export const DARK_SLATE = B.SLATE;
export const BLACKSTONE = B.voxel(B.SLATE, 1);
export const BLACK_BRICK = B.voxel(B.SLATE, 2);
export const BLACK_CRACKED = B.voxel(B.SLATE, 3);
export const ASPHALT = B.voxel(B.SLATE, 1); // matte charcoal blackstone for realistic asphalt roads
export const GILDED = B.voxel(B.SLATE, 5);
export const BASALT = B.BASALT;

export const WHITE_WOOL = B.voxel(B.WOOL, 0);
export const ORANGE = B.voxel(B.WOOL, 1);
export const RED_WOOL = B.voxel(B.WOOL, 2);
export const PINK = B.voxel(B.WOOL, 3);
export const GREEN = B.voxel(B.WOOL, 4);
export const CYAN = B.voxel(B.WOOL, 5);
export const BLUE = B.voxel(B.WOOL, 6);
export const BLACK = B.voxel(B.WOOL, 7);

export const RED = B.voxel(B.FUNGUS, 2); // vivid crimson
export const TEAL_BRIGHT = B.voxel(B.FUNGUS, 3); // vivid turquoise/cyan
export const AQUA_GLOW = B.AURORITE_BLOCK; // glowing aqua crystal
export const GOLD = B.voxel(B.IRON_BLOCK, 1);
export const YELLOW = B.COMB_BLOCK; // warm bright yellow
export const COPPER = B.COPPER_BLOCK;
export const PURPLE = B.THRUM_BLOCK; // vivid electric purple
export const PURPUR = B.voxel(B.END_STONE, 2);
export const PEACH = B.OCHRE;
export const TERRACOTTA = B.REDROCK;
export const BRICK = B.BRICK;
export const NETHER_BRICK = B.voxel(B.BRICK, 1);
export const ROOF_TILE = B.ROOF_TILE;
export const ROOF_SLATE = B.ROOF_SLATE;
export const GLOWSTONE = B.GLOWSTONE;

export const OAK = B.OAK_PLANKS;
export const BIRCH = B.BIRCH_PLANKS;
export const PINE = B.PINE_PLANKS;
export const CHERRY = B.BLOSSOM_PLANKS;
export const OAK_LOG = B.OAK_LOG;
export const BIRCH_LOG = B.BIRCH_LOG;
export const PINE_LOG = B.PINE_LOG;

/** Persistent leaves (state = 1) so manicured town hedges and crowns never decay. */
export const HEDGE = B.voxel(B.OAK_LEAVES, 1);
export const PINE_LEAF = B.voxel(B.PINE_LEAVES, 1);
export const BIRCH_LEAF = B.voxel(B.BIRCH_LEAVES, 1);
export const BLOSSOM_LEAF = B.voxel(B.BLOSSOM_LEAVES, 1);

export const GLASS = B.GLASS;
export const GLASS_WHITE = B.voxel(B.GLASS, 1);
export const GLASS_YELLOW = B.voxel(B.GLASS, 2);
export const GLASS_RED = B.voxel(B.GLASS, 3);
export const GLASS_PINK = B.voxel(B.GLASS, 4);
export const GLASS_GREEN = B.voxel(B.GLASS, 5);
export const GLASS_CYAN = B.voxel(B.GLASS, 6);
export const GLASS_BLUE = B.voxel(B.GLASS, 7);
export const GLASS_BLACK = B.voxel(B.GLASS, 8);
export const GLASS_MAGENTA = B.voxel(B.GLASS, 9);

export const LANTERN = B.LANTERN;
export const HANG_LANTERN = B.voxel(B.LANTERN, 1);
export const SOUL_LANTERN = B.voxel(B.LANTERN, 2);
export const LAMP_ON = B.voxel(B.LAMP, 1);
export const FENCE = B.FENCE;
export const PINE_FENCE = B.BY_KEY.get('pine_fence')!.id;
export const BIRCH_FENCE = B.BY_KEY.get('birch_fence')!.id;
export const BARS = B.BARS;
export const BOOKSHELF = B.BOOKSHELF;
export const CRATE = B.CRATE;
export const WORKBENCH = B.WORKBENCH;
export const KILN = B.KILN;
export const RUNE_TABLE = B.RUNE_TABLE;

export const OAK_STAIRS = B.STAIRS[0]!;
export const PINE_STAIRS = B.STAIRS[1]!;
export const ASHLAR_STAIRS = B.STAIRS[2]!;
export const TILE_STAIRS = B.STAIRS[4]!;
export const SLATE_STAIRS = B.STAIRS[5]!;
export const BIRCH_STAIRS = B.STAIRS[7]!;
export const SAND_STAIRS = B.STAIRS[11]!;
export const OAK_SLAB = B.SLABS[0]!;
export const PINE_SLAB = B.SLABS[1]!;
export const ASHLAR_SLAB = B.SLABS[2]!;
export const TILE_SLAB = B.SLABS[4]!;
export const SLATE_SLAB = B.SLABS[5]!;
export const BIRCH_SLAB = B.SLABS[7]!;

export const RAINBOW = [RED, ORANGE, GOLD, GREEN, TEAL_BRIGHT, BLUE, PURPLE, PINK] as const;

/** Builds a furniture voxel for a single-block piece from furniture.ts. */
export function furn(key: F.PieceKey, look: Partial<F.Look> = {}): number {
  const id = F.ID[key];
  if (id === undefined) return AIR;
  return B.voxel(id, F.fresh(F.pieceOf(key), look));
}

// ------------------------------------------------------------------ 3x5 voxel font for iconic building signs

const GLYPHS: Record<string, readonly string[]> = {
  I: ['###', '.#.', '.#.', '.#.', '###'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  E: ['###', '#..', '###', '#..', '###'],
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  O: ['###', '#.#', '#.#', '#.#', '###'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
  P: ['###', '#.#', '###', '#..', '#..'],
  L: ['#..', '#..', '#..', '#..', '###'],
  C: ['###', '#..', '#..', '#..', '###'],
  S: ['###', '#..', '###', '..#', '###'],
  G: ['###', '#..', '#.#', '#.#', '###'],
  M: ['#.#', '###', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  '$': ['.#.', '###', '#..', '###', '..#', '###', '.#.'],
  ' ': ['...', '...', '...', '...', '...'],
};

// ------------------------------------------------------------------ chunk-clipped voxel painter

/** Writes blocks in world coordinates, clipped automatically to the current 32x32 chunk. */
export class Canvas {
  readonly X0: number;
  readonly Z0: number;
  readonly X1: number;
  readonly Z1: number;
  readonly blocks: Uint16Array;

  constructor(cx: number, cz: number, blocks: Uint16Array) {
    this.X0 = cx * CS;
    this.Z0 = cz * CS;
    this.X1 = this.X0 + CS - 1;
    this.Z1 = this.Z0 + CS - 1;
    this.blocks = blocks;
  }

  /** Fast AABB test so buildings outside this chunk are skipped in O(1). */
  hits(x0: number, z0: number, x1: number, z1: number): boolean {
    return x1 >= this.X0 && x0 <= this.X1 && z1 >= this.Z0 && z0 <= this.Z1;
  }

  set(x: number, y: number, z: number, v: number) {
    if (x < this.X0 || x > this.X1 || z < this.Z0 || z > this.Z1 || y < 1 || y >= WORLD_H - 1) return;
    this.blocks[cidx(x - this.X0, y, z - this.Z0)] = v;
  }

  get(x: number, y: number, z: number): number {
    if (x < this.X0 || x > this.X1 || z < this.Z0 || z > this.Z1 || y < 0 || y >= WORLD_H) return AIR;
    return this.blocks[cidx(x - this.X0, y, z - this.Z0)]!;
  }

  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, v: number) {
    const ax = Math.max(this.X0, Math.min(x0, x1)), bx = Math.min(this.X1, Math.max(x0, x1));
    const az = Math.max(this.Z0, Math.min(z0, z1)), bz = Math.min(this.Z1, Math.max(z0, z1));
    if (ax > bx || az > bz) return;
    const ay = Math.max(1, Math.min(y0, y1)), by = Math.min(WORLD_H - 2, Math.max(y0, y1));
    for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) {
      const base = cidx(x - this.X0, 0, z - this.Z0);
      for (let y = ay; y <= by; y++) this.blocks[base + y] = v;
    }
  }

  /** Hollow rectangular box: walls + optional floor and ceiling, interior cleared to AIR. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, wall: number, floor?: number, roof?: number) {
    if (!this.hits(x0, z0, x1, z1)) return;
    this.fill(x0, y0, z0, x1, y1, z1, AIR);
    if (floor !== undefined) this.fill(x0, y0, z0, x1, y0, z1, floor);
    if (roof !== undefined) this.fill(x0, y1, z0, x1, y1, z1, roof);
    const wy0 = floor !== undefined ? y0 + 1 : y0, wy1 = roof !== undefined ? y1 - 1 : y1;
    if (wy0 <= wy1) {
      this.fill(x0, wy0, z0, x1, wy1, z0, wall);
      this.fill(x0, wy0, z1, x1, wy1, z1, wall);
      this.fill(x0, wy0, z0, x0, wy1, z1, wall);
      this.fill(x1, wy0, z0, x1, wy1, z1, wall);
    }
  }

  /** Four vertical walls without touching floor or interior. */
  walls(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, v: number) {
    if (!this.hits(x0, z0, x1, z1)) return;
    this.fill(x0, y0, z0, x1, y1, z0, v);
    this.fill(x0, y0, z1, x1, y1, z1, v);
    this.fill(x0, y0, z0, x0, y1, z1, v);
    this.fill(x1, y0, z0, x1, y1, z1, v);
  }

  /** Vertical cylinder (solid or hollow shell). */
  cylinder(cx: number, y0: number, cz: number, r: number, h: number, v: number, hollow = false) {
    const rr = Math.ceil(r);
    if (!this.hits(cx - rr, cz - rr, cx + rr, cz + rr)) return;
    const r2 = r * r, in2 = Math.max(0, (r - 1.15) * (r - 1.15));
    for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) {
      const d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;
      if (hollow && d2 < in2) continue;
      for (let dy = 0; dy < h; dy++) this.set(cx + dx, y0 + dy, cz + dz, v);
    }
  }

  /** Pitched gable roof whose ridge runs along the X axis (sloping toward -Z and +Z). */
  gableX(x0: number, y0: number, z0: number, x1: number, z1: number, roof: number, gableWall: number, overhang = 1) {
    const span = z1 - z0 + 1;
    const steps = Math.ceil((span + overhang * 2) / 2);
    if (!this.hits(x0 - overhang, z0 - overhang, x1 + overhang, z1 + overhang)) return;
    for (let k = 0; k < steps; k++) {
      const za = z0 - overhang + k, zb = z1 + overhang - k;
      if (za > zb) break;
      this.fill(x0 - overhang, y0 + k, za, x1 + overhang, y0 + k, za, roof);
      this.fill(x0 - overhang, y0 + k, zb, x1 + overhang, y0 + k, zb, roof);
      if (za + 1 <= zb - 1) {
        this.fill(x0, y0 + k, za + 1, x0, y0 + k, zb - 1, gableWall);
        this.fill(x1, y0 + k, za + 1, x1, y0 + k, zb - 1, gableWall);
      }
    }
  }

  /** Pitched gable roof whose ridge runs along the Z axis (sloping toward -X and +X). */
  gableZ(x0: number, y0: number, z0: number, x1: number, z1: number, roof: number, gableWall: number, overhang = 1) {
    const span = x1 - x0 + 1;
    const steps = Math.ceil((span + overhang * 2) / 2);
    if (!this.hits(x0 - overhang, z0 - overhang, x1 + overhang, z1 + overhang)) return;
    for (let k = 0; k < steps; k++) {
      const xa = x0 - overhang + k, xb = x1 + overhang - k;
      if (xa > xb) break;
      this.fill(xa, y0 + k, z0 - overhang, xa, y0 + k, z1 + overhang, roof);
      this.fill(xb, y0 + k, z0 - overhang, xb, y0 + k, z1 + overhang, roof);
      if (xa + 1 <= xb - 1) {
        this.fill(xa + 1, y0 + k, z0, xb - 1, y0 + k, z0, gableWall);
        this.fill(xa + 1, y0 + k, z1, xb - 1, y0 + k, z1, gableWall);
      }
    }
  }

  /** Two-block-tall door (facing 0:+z, 1:+x, 2:-z, 3:-x). */
  door(x: number, y: number, z: number, facing: number, id = B.DOOR) {
    this.set(x, y, z, B.voxel(id, facing & 3));
    this.set(x, y + 1, z, B.voxel(id, (facing & 3) | 8));
  }

  /** Two-block bed: foot at (x, y, z), head stepped in `facing` (0:+z, 1:+x, 2:-z, 3:-x). */
  bed(x: number, y: number, z: number, facing: number) {
    const dx = [0, 1, 0, -1][facing & 3]!, dz = [1, 0, -1, 0][facing & 3]!;
    this.set(x, y, z, B.voxel(B.BED, facing & 3));
    this.set(x + dx, y, z + dz, B.voxel(B.BED, (facing & 3) | 4));
  }

  /** Plush furniture bed (foot at (x,y,z), head behind in -facing direction; two side by side merge into a double bed). */
  plushBed(x: number, y: number, z: number, facing: number, finish = 5, colour = 2) {
    const f = facing & 3, dx = [0, -1, 0, 1][f]!, dz = [-1, 0, 1, 0][f]!;
    this.set(x, y, z, furn('bed_foot', { facing: f, finish, colour }));
    this.set(x + dx, y, z + dz, furn('bed_head', { facing: f, finish, colour }));
  }

  /** Two-block-tall furniture piece (wardrobe, icebox, grandfather_clock, floor_lamp). */
  furnTall(x: number, y: number, z: number, key: F.PieceKey, look: Partial<F.Look> = {}) {
    this.set(x, y, z, furn(key, { ...look, up: false }));
    this.set(x, y + 1, z, furn(key, { ...look, up: true }));
  }

  /** Two-block-long bathtub: tap end at (x,y,z), high back behind in -facing direction. */
  tub(x: number, y: number, z: number, facing: number, colour = 0, on = false) {
    const f = facing & 3, dx = [0, -1, 0, 1][f]!, dz = [-1, 0, 1, 0][f]!;
    this.set(x, y, z, furn('tub', { facing: f, colour, on, up: false }));
    this.set(x + dx, y, z + dz, furn('tub', { facing: f, colour, on, up: true }));
  }

  /** Single-block creative-only modern interior piece (facing 0:+z, 1:+x, 2:-z, 3:-x). */
  modern(x: number, y: number, z: number, key: string, facing = 0) {
    this.set(x, y, z, B.modernVoxel(key, facing));
  }

  /** Two-block-tall creative-only modern interior piece (modern_fridge, speaker_tower, armor_stand_*). */
  modernTall(x: number, y: number, z: number, key: string, facing = 0) {
    this.set(x, y, z, B.modernTallVoxel(key, facing, false));
    this.set(x, y + 1, z, B.modernTallVoxel(key, facing, true));
  }

  /** Renders crisp 3x5 voxel block letters along direction (dx, dz) starting at bottom-left (ox, oy, oz). */
  text(ox: number, oy: number, oz: number, dx: number, dz: number, text: string, v: number | readonly number[], scale = 1) {
    let cursor = 0;
    for (let ci = 0; ci < text.length; ci++) {
      const ch = text[ci]!.toUpperCase();
      const glyph = GLYPHS[ch];
      if (!glyph) { cursor += 2 * scale; continue; }
      const block = Array.isArray(v) ? v[ci % v.length]! : (v as number);
      const h = glyph.length, w = glyph[0]!.length;
      for (let row = 0; row < h; row++) {
        const line = glyph[h - 1 - row]!;
        for (let col = 0; col < w; col++) {
          if (line[col] !== '#') continue;
          for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
            const step = cursor + col * scale + sx;
            this.set(ox + dx * step, oy + row * scale + sy, oz + dz * step, block);
          }
        }
      }
      cursor += (w + 1) * scale;
    }
  }

  /** Tropical palm tree with gently leaning trunk and arching fronds (as seen by Helix's pool & bay). */
  palm(x: number, y: number, z: number, height = 8, leanX = 1, leanZ = 0) {
    if (!this.hits(x - 5, z - 5, x + 5, z + 5)) return;
    let tx = x, tz = z;
    for (let i = 0; i < height; i++) {
      if (i === Math.floor(height * 0.45) || i === Math.floor(height * 0.78)) { tx += leanX; tz += leanZ; }
      this.set(tx, y + i, tz, OAK_LOG);
    }
    const top = y + height;
    this.set(tx, top, tz, HEDGE);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      const diag = dx !== 0 && dz !== 0;
      const len = diag ? 2 : 3;
      for (let k = 1; k <= len; k++) {
        const droop = k === len ? -1 : k === 1 ? 0 : 0;
        this.set(tx + dx * k, top + droop, tz + dz * k, HEDGE);
        if (k === len && !diag) this.set(tx + dx * (k + 1), top - 2, tz + dz * (k + 1), HEDGE);
      }
    }
  }

  /** Neat suburban shade tree for lawns and park strips. */
  tree(x: number, y: number, z: number, birch = false) {
    if (!this.hits(x - 3, z - 3, x + 3, z + 3)) return;
    const log = birch ? BIRCH_LOG : OAK_LOG, leaf = birch ? BIRCH_LEAF : HEDGE;
    for (let i = 0; i < 4; i++) this.set(x, y + i, z, log);
    for (let dy = 3; dy <= 5; dy++) {
      const r = dy === 5 ? 1 : 2;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) === r && Math.abs(dz) === r && (dy === 5 || ((dx + dz) & 1) === 0)) continue;
        if (dx === 0 && dz === 0 && dy < 4) continue;
        this.set(x + dx, y + dy, z + dz, leaf);
      }
    }
    this.set(x, y + 6, z, leaf);
  }

  /** Black-and-white police cruiser parked along X or Z (seen outside Police Station & Red Brick School). */
  policeCar(x: number, y: number, z: number, alongX = true) {
    if (!this.hits(x - 5, z - 5, x + 5, z + 5)) return;
    const put = (u: number, dy: number, w: number, v: number) => {
      if (alongX) this.set(x + u, y + dy, z + w, v);
      else this.set(x + w, y + dy, z + u, v);
    };
    // wheels
    for (const u of [-2, 2]) for (const w of [-1, 1]) put(u, 0, w, BLACK);
    // lower chassis
    for (let u = -3; u <= 3; u++) for (let w = -1; w <= 1; w++) {
      if ((u === -2 || u === 2) && (w === -1 || w === 1)) continue;
      put(u, 0, w, Math.abs(u) <= 1 ? WHITE : BLACK);
    }
    // mid body
    for (let u = -3; u <= 3; u++) for (let w = -1; w <= 1; w++) {
      const isCab = u >= -1 && u <= 1;
      put(u, 1, w, isCab ? WHITE : BLACK);
    }
    // headlights & taillights
    put(3, 1, -1, GLOWSTONE); put(3, 1, 1, GLOWSTONE);
    put(-3, 1, -1, RED); put(-3, 1, 1, RED);
    // cabin glass + roof + red/blue lightbar
    for (let u = -1; u <= 1; u++) for (let w = -1; w <= 1; w++) put(u, 2, w, w === 0 && u === 0 ? AIR : GLASS_BLACK);
    for (let u = -1; u <= 1; u++) for (let w = -1; w <= 1; w++) put(u, 3, w, WHITE);
    put(0, 4, -1, RED); put(0, 4, 0, GLASS_WHITE); put(0, 4, 1, BLUE);
  }

  /** Deterministic rainbow/mosaic colour picker for the Rainbow Tower & Colorful Pixel House. */
  mosaic(x: number, y: number, z: number, seed = 17): number {
    // 2x2x2 clustered colour patches like LEGO / pixel blocks
    const h = hash3(x >> 1, y >> 1, z >> 1, seed);
    return RAINBOW[Math.abs(h) % RAINBOW.length]!;
  }
}
