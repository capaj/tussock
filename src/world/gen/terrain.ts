import { Noise } from '../../core/noise.ts';
import { clamp, lerp, saturate, smoothstep } from '../../core/math.ts';
import { NETHER, ROOF, realmOf } from '../realms.ts';
import { Biome, district, landscape, type BiomeId } from './biomes.ts';
import { island } from './end.ts';
import { helixColumn } from './helix/layout.ts';
import { netherBiome } from './nether.ts';
import { level } from './villages.ts';

export { Biome, BIOME_NAMES, type BiomeId } from './biomes.ts';

export type WorldKind = 'normal' | 'flat' | 'helix';
export const worldKind = (o?: { flat?: boolean; helix?: boolean }): WorldKind => (o?.helix ? 'helix' : o?.flat ? 'flat' : 'normal');

export const SEA = 64;
export const FLAT_Y = 4;
export const WORLD_H = 256;

/** Everything the generator knows about one column of the world. */
export interface Column {
  /** Ground height; solid blocks fill every y below it. */
  h: number;
  /** Amplitude in blocks of the 3D noise that breaks cliffs up. */
  crag: number;
  biome: BiomeId;
  temp: number;
  moist: number;
  /** 0..1 how mountainous this place is. */
  mountain: number;
  /** 0..1 strength of a river or lake bed. */
  bed: number;
  /** 0..1 density of trees. */
  forest: number;
  /** How much of its slope counts when it is decided whether there is bare rock: 1, and less where people have heaped up earth. */
  bare: number;
}

const spline = (x: number, pts: readonly (readonly [number, number])[]) => {
  if (x <= pts[0]![0]) return pts[0]![1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i]!;
    if (x <= x1) {
      const [x0, y0] = pts[i - 1]!;
      const t = (x - x0) / (x1 - x0);
      return lerp(y0, y1, t * t * (3 - 2 * t));
    }
  }
  return pts[pts.length - 1]![1];
};

const CONTINENT = [[-0.75, 26], [-0.42, 44], [-0.27, 58], [-0.19, 66], [0.05, 70], [0.35, 76], [0.8, 86]] as const;

/**
 * Pure function of (seed, x, z). Near chunks, distant terrain and tree placement all read the
 * same columns, so the horizon always matches what is there when you arrive.
 */
/** What a chunk is called in `Terrain.without`. */
export const landKey = (cx: number, cz: number): string => `w${cx}:${cz}`;
export class Terrain {
  readonly seed: number;
  readonly kind: WorldKind;
  readonly flat: boolean;
  readonly helix: boolean;
  private readonly a: Noise;
  private readonly b: Noise;
  private readonly c: Noise;
  readonly detail: Noise;
  /** Ruins that are not there in this world, because people had already built where they would be, see ruins.ts. */
  without: ReadonlySet<string> = new Set();
  /** Had somebody built or dug in this chunk before the land had wild pumpkins, melons and cocoa? Then it goes on without them. */
  lived(x: number, z: number): boolean { return this.without.size > 0 && this.without.has(landKey(x >> 5, z >> 5)); }
  refuse(keys: readonly string[] = []) { if (keys.length !== this.without.size || keys.some((k) => !this.without.has(k))) this.without = new Set(keys); }

  constructor(seed: number, kind: boolean | WorldKind = false) {
    this.seed = seed >>> 0;
    this.kind = typeof kind === 'string' ? kind : kind ? 'flat' : 'normal';
    this.flat = this.kind === 'flat';
    this.helix = this.kind === 'helix';
    this.a = new Noise(this.seed ^ 0x1b56c4e9);
    this.b = new Noise(this.seed ^ 0x7f4a7c15);
    this.c = new Noise(this.seed ^ 0x3c6ef372);
    this.detail = new Noise(this.seed ^ 0x5851f42d);
  }

  /** Ridged noise whose detail fades on steep ground, which leaves eroded, readable mountain flanks. */
  private ridges(x: number, z: number): number {
    const n = this.b;
    let s = 0, a = 1, t = 0, dx = 0, dz = 0;
    for (let i = 0; i < 6; i++) {
      const v = n.n2d(x, z);
      const r = 1 - Math.abs(v);
      const sg = v > 0 ? -1 : 1;
      dx += n.dx * sg * a;
      dz += n.dy * sg * a;
      s += (a * r * r) / (1 + 0.55 * (dx * dx + dz * dz));
      t += a;
      a *= 0.5;
      const nx = x * 1.6 + z * 1.2 + 3.7;
      z = z * 1.6 - x * 1.2 + 9.1;
      x = nx;
    }
    return s / t;
  }

  /** The land as people find it. `original`: as it was before there were so many regions, and without what villages have levelled, for whatever has always been where it is. */
  sample(x: number, z: number, out: Column, original = false): Column {
    this.bare(x, z, out, original);
    if (!original && this.kind === 'normal' && !realmOf(x)) level(this, x, z, out);
    return out;
  }
  /** The same without villages, for those who look for a place for one, or came before them. */
  bare(x: number, z: number, out: Column, original = false): Column {
    const realm = realmOf(x);
    if (realm) {
      Object.assign(out, newColumn());
      if (realm === NETHER) { out.h = ROOF; out.biome = netherBiome(this, x, z); out.temp = 1; out.moist = -1; } else { out.h = island(this, x, z).top; out.biome = Biome.End; }
      return out;
    }
    if (this.flat) {
      out.h = FLAT_Y; out.crag = 0; out.biome = Biome.Meadow; out.temp = 0; out.moist = 0.1; out.mountain = 0; out.bed = 0; out.forest = 0; out.bare = 1;
      return out;
    }
    if (this.helix) {
      const hc = helixColumn(x, z);
      out.h = hc.h; out.crag = 0; out.biome = hc.biome; out.temp = 0.05; out.moist = 0.25; out.mountain = 0; out.bed = hc.h < SEA ? 1 : 0; out.forest = 0; out.bare = 1;
      return out;
    }
    const a = this.a, b = this.b, c = this.c;
    const wx = x + 58 * a.n2(x / 340, z / 340) + 13 * a.n2(x / 88 + 9.2, z / 88);
    const wz = z + 58 * a.n2(x / 340 + 31.7, z / 340 + 11.3) + 13 * a.n2(x / 88 - 4.1, z / 88 + 7.7);

    const cont = a.fbm2(wx / 1500 + 0.31, wz / 1500 - 0.17, 3) + 0.16;
    const rise = b.fbm2(wx / 980 + 70.4, wz / 980 - 20.2, 2);
    const temp = c.fbm2(x / 1150 - 200.3, z / 1150 + 90.8, 2) + 0.06 * a.n2(x / 60, z / 60);
    const moist = c.fbm2(x / 900 + 300.6, z / 900 - 60.1, 2) + 0.06 * a.n2(x / 55 + 40, z / 55);
    const land = smoothstep(-0.27, -0.12, cont);

    let h = spline(cont, CONTINENT);
    h += land * (4.5 * a.fbm2(wx / 150, wz / 150, 3) + 1.2 * a.n2(x / 34, z / 34));

    // mountains
    const mountain = smoothstep(0.08, 0.5, rise) * smoothstep(-0.2, 0.05, cont);
    if (mountain > 0) {
      const r = this.ridges(wx / 430 + 13.1, wz / 430 - 8.4);
      h += mountain * (10 + 205 * Math.pow(r, 1.65)) + mountain * 5 * a.n2(x / 22, z / 22);
    }

    // stepped plateaus: a smooth field cut into levels, with each step squeezed into a cliff
    const arid = smoothstep(0.14, 0.26, temp) * smoothstep(0.10, -0.04, moist) * (1 - mountain);
    const sandy = arid > 0 ? smoothstep(0.06, 0.16, b.n2(x / 610 + 33.3, z / 610 - 71.7)) : 0, canyon = arid * (1 - sandy), dunes = arid * sandy;
    const terraces = Math.max(canyon, smoothstep(0.02, 0.22, b.n2(x / 520 + 5.5, z / 520 - 3.2) + 0.12) * (1 - smoothstep(0.2, 0.7, mountain)));
    let cliff = 0;
    if (terraces > 0) {
      const f = (b.fbm2(wx / 230 + 51.3, wz / 230 + 17.9, 3) * 0.5 + 0.5) * lerp(3.0, 4.4, canyon) - 0.55;
      const fl = Math.floor(f), fr = f - fl;
      const step = Math.max(0, fl + smoothstep(0.80, 0.97, fr));
      h += land * terraces * step * lerp(9, 16, canyon);
      cliff = terraces * (fl >= 0 ? smoothstep(0.74, 0.84, fr) * (1 - smoothstep(0.97, 1, fr) * 0.5) : 0);
    }

    if (dunes > 0) { // long crests, steeper on the lee side
      const u = (wx * 0.8 + wz * 0.6) / 62 + 0.9 * a.n2(x / 130, z / 130), fr = u - Math.floor(u), crest = fr < 0.68 ? fr / 0.68 : (1 - fr) / 0.32;
      h += land * dunes * (1.5 + 9 * crest * crest * (3 - 2 * crest) * (0.55 + 0.45 * b.n2(x / 170 + 8, z / 170)));
    }

    // lakes and rivers cut down to the water table
    const rv = Math.abs(a.n2(wx / 700 + 3.3, wz / 700 + 8.8) + 0.22 * b.n2(wx / 210, wz / 210));
    const high = smoothstep(96, 150, h);
    const river = (1 - smoothstep(0.018, 0.075, rv)) * land * (1 - high);
    const lake = smoothstep(0.40, 0.58, a.n2(wx / 390 + 50.1, wz / 390 - 33.3)) * land * (1 - smoothstep(0.15, 0.6, mountain));
    const bed = Math.max(river, lake);
    if (bed > 0) {
      const floor = SEA - 5 - 6 * lake + 2 * a.n2(x / 26, z / 26);
      if (h > floor) h = lerp(h, floor, bed * bed * (3 - 2 * bed));
    }

    h = clamp(h, 14, WORLD_H - 14);
    const alt = h - SEA;
    const cold = temp - Math.max(0, alt - 22) / 150;

    let biome: BiomeId;
    let forest = 0;
    const grove = c.fbm2(x / 120 + 9, z / 120 - 9, 2);
    if (h < SEA - 1.2) biome = Biome.Ocean;
    else if (h < SEA + 1.6 && canyon < 0.5) biome = moist > 0.16 && temp > -0.25 ? Biome.Marsh : Biome.Beach;
    else if (canyon > 0.42) { biome = Biome.Canyon; forest = 0.05; }
    else if (dunes > 0.42) biome = Biome.Dunes;
    else if (alt > 78 + 14 * a.n2(x / 90, z / 90) || (mountain > 0.55 && alt > 62)) biome = Biome.Alpine;
    else if (cold < -0.42) { biome = Biome.Snowfield; forest = 0.28 * smoothstep(-0.1, 0.4, grove); }
    else if (cold < -0.17) { biome = Biome.Taiga; forest = 0.55 + 0.45 * smoothstep(-0.4, 0.3, grove); }
    else {
      const v = c.fbm2(x / 420 - 77.7, z / 420 + 41.2, 2) + 0.05 * grove;
      if (v > 0.24) { biome = Biome.Blossom; forest = 0.22 + 0.55 * smoothstep(-0.25, 0.35, grove); }
      else if (v < -0.27) { biome = Biome.Maple; forest = 0.25 + 0.65 * smoothstep(-0.3, 0.3, grove); }
      else if (moist > 0.13) { biome = Biome.Broadleaf; forest = 0.45 + 0.5 * smoothstep(-0.4, 0.2, grove); }
      else if (moist > 0.02 && v > 0.02) { biome = Biome.Birchwood; forest = 0.35 + 0.5 * smoothstep(-0.4, 0.3, grove); }
      else { biome = Biome.Meadow; forest = 0.03 + 0.5 * smoothstep(0.22, 0.6, grove); }
    }

    // Retain the old relief and the original sites of settlements and portals.
    if (!original) {
      biome = district(this.seed, wx, wz, biome, alt, cold, moist, bed);
      const region = landscape(biome);
      if (region) forest = lerp(region.low, region.high, smoothstep(-0.3, 0.4, grove));
    }
    out.h = h;
    out.crag = Math.max(cliff * 5.5, mountain * smoothstep(20, 60, alt) * 5.5) * (1 - bed);
    out.biome = biome;
    out.temp = temp;
    out.moist = moist;
    out.mountain = mountain;
    out.bed = bed;
    out.bare = 1;
    out.forest = saturate(forest) * (1 - saturate(cliff * 1.4));
    return out;
  }

  /** Height above which snow settles, in blocks. */
  snowline(x: number, z: number, temp: number): number {
    return 128 + 10 * this.detail.n2(x / 70, z / 70) + 5 * this.detail.n2(x / 13, z / 13) + temp * 46;
  }
}

/** A function by its own name, because the ruins ask for one while this file is still being read. */
export function newColumn(): Column { return { h: 0, crag: 0, biome: 0, temp: 0, moist: 0, mountain: 0, bed: 0, forest: 0, bare: 1 }; }
