import { Rng, hash3, smoothstep } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { LAVA, ROOF } from '../realms.ts';
import { Biome, type BiomeId, type Terrain } from './terrain.ts';

/** Which land this is. Wastes in the middle, and around them the forests, the valleys and the deltas, each as often as it should be. */
export function netherBiome(t: Terrain, x: number, z: number): BiomeId {
  const n = t.detail, a = n.n2(x / 175 + 60.5, z / 175 - 12.5) + 0.3 * n.n2(x / 49 + 9, z / 49), b = n.n2(x / 175 - 44.5, z / 175 + 70.5) + 0.3 * n.n2(x / 49 - 5, z / 49 + 33);
  if (a * a + b * b < 0.062) return Biome.Wastes;
  const way = Math.atan2(b, a) / (Math.PI * 2) + 0.5;
  return way < 0.34 ? Biome.Crimson : way < 0.61 ? Biome.Souls : way < 0.86 ? Biome.Deltas : Biome.Warped;
}

const L = 9, LY = 34, BLACKSTONE = B.ALIASES.get('blackstone')!, GOLD = B.ALIASES.get('nether_gold_ore')!, DEBRIS = B.ALIASES.get('ancient_debris')!, SOIL = B.ALIASES.get('soul_soil')!;
const field = new Float32Array(L * L * LY);

/** Everything of the Nether that falls into one chunk, but for what somebody has built there. */
export function generateNether(t: Terrain, cx: number, cz: number, blocks: Uint16Array, biomes: Uint8Array, climate: Uint8Array): number {
  const X0 = cx * 32, Z0 = cz * 32, n = t.detail, dice = new Rng(hash3(cx, 91, cz, t.seed));
  climate.fill(40);
  for (let k = 0; k < L; k++) for (let i = 0; i < L; i++) {
    const x = X0 + i * 4, z = Z0 + k * 4, o = (k * L + i) * LY;
    const floor = 31 + 17 * n.n2(x / 128 + 20, z / 128) + 7 * n.n2(x / 41, z / 41 + 7), roof = 93 + 15 * n.n2(x / 106 - 30, z / 106 + 3) + 5 * n.n2(x / 33, z / 33 - 9);
    for (let j = 0; j < LY; j++) {
      const y = j * 4;
      field[o + j] = n.n3(x / 47 + 3, y / 27, z / 47) + 0.5 * n.n3(x / 17 - 20, y / 13, z / 17 + 8) - 0.30 + 1.7 * smoothstep(floor + 9, floor - 13, y) + 1.7 * smoothstep(roof - 12, roof + 15, y);
    }
  }
  const solid = (x: number, y: number, z: number) => {
    const i = x >> 2, j = y >> 2, k = z >> 2, u = (x & 3) / 4, v = (y & 3) / 4, w = (z & 3) / 4, a = (k * L + i) * LY + j, b = a + LY, d = a + L * LY, e = d + LY;
    const y0 = (field[a]! * (1 - u) + field[b]! * u) * (1 - w) + (field[d]! * (1 - u) + field[e]! * u) * w, y1 = (field[a + 1]! * (1 - u) + field[b + 1]! * u) * (1 - w) + (field[d + 1]! * (1 - u) + field[e + 1]! * u) * w;
    return y0 + (y1 - y0) * v > 0;
  };
  for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) {
    const wx = X0 + x, wz = Z0 + z, base = ((z << 5) | x) << 8, biome = netherBiome(t, wx, wz), patch = n.n2(wx / 19 + 31, wz / 19), grit = hash3(wx, 92, wz, t.seed), fine = n.n2(wx / 6, wz / 6 + 50);
    biomes[(z << 5) | x] = biome;
    let depth = 99; // under so many blocks since the last open place
    for (let y = ROOF; y >= 0; y--) {
      const rock = y > ROOF - 5 ? y === ROOF || (hash3(wx, y, wz, t.seed) & 7) < 1 + (y - ROOF + 4) * 2 : y < 5 && (y === 0 || (hash3(wx, y, wz, t.seed) & 7) >= y * 2 - 1);
      if (rock) { blocks[base + y] = B.ROOTROCK; depth = 99; continue; }
      if (y < ROOF - 4 && y > 4 && !solid(x, y, z)) { if (y <= LAVA) blocks[base + y] = B.MAGMA; depth = 0; continue; }
      let v: number = B.NETHERRACK;
      if (depth < 5) {
        const dry = blocks[base + y + 1 + depth] === B.AIR;
        switch (biome) {
          case Biome.Souls: v = depth < 3 + (grit & 1) ? (patch + fine * 0.3 < 0 ? SOIL : B.SOUL_SAND) : v; break;
          case Biome.Deltas: v = depth < 4 ? (patch + 0.4 * fine > 0.12 ? BLACKSTONE : B.BASALT) : v; break;
          case Biome.Crimson: case Biome.Warped: if (!depth && dry && y >= LAVA) v = B.voxel(B.NETHERRACK, biome === Biome.Crimson ? 1 : 2); break;
          default: if (y > LAVA - 5 && y < LAVA + 4 && depth < 3) v = patch > 0.24 ? B.SOUL_SAND : patch < -0.28 ? B.GRAVEL : v;
        }
      }
      blocks[base + y] = v;
      depth++;
    }
    // jagged columns in the deltas
    if (biome === Biome.Deltas && fine > 0.1) for (let y = 100; y > LAVA; y--) if (blocks[base + y] && !blocks[base + y + 1]) { const tall = Math.round((fine - 0.1) * 9 * (0.4 + (grit >>> 8 & 255) / 255)); for (let k = 1; k <= tall; k++) if (!blocks[base + y + k]) blocks[base + y + k] = B.BASALT; break; }
  }
  const at = (x: number, y: number, z: number) => blocks[(((z << 5) | x) << 8) | y]!, inside = (x: number, z: number) => x >= 0 && z >= 0 && x < 32 && z < 32;
  const put = (x: number, y: number, z: number, v: number) => { if (inside(x, z) && y > 4 && y < ROOF - 4) blocks[(((z << 5) | x) << 8) | y] = v; };

  // quartz, and magma that waits for somebody to dig into it
  for (let i = 0; i < 60; i++) {
    let x = dice.int(0, 31), z = dice.int(0, 31), y = dice.int(8, 118);
    for (let k = 0; k < 14; k++) {
      if (at(x, y, z) === B.NETHERRACK) put(x, y, z, B.voxel(B.COAL_ORE, 1));
      const d = dice.int(0, 5); if (d === 0 && x < 31) x++; else if (d === 1 && x > 0) x--; else if (d === 2 && z < 31) z++; else if (d === 3 && z > 0) z--; else if (d === 4 && y < 118) y++; else if (y > 6) y--;
    }
  }
  const buried = (x: number, y: number, z: number) => B.OPAQUE[at(x, y + 1, z) & 255] && B.OPAQUE[at(x, y - 1, z) & 255] && B.OPAQUE[at(x + 1, y, z) & 255] && B.OPAQUE[at(x - 1, y, z) & 255] && B.OPAQUE[at(x, y, z + 1) & 255] && B.OPAQUE[at(x, y, z - 1) & 255];
  for (let i = 0; i < 16; i++) { const x = dice.int(1, 30), y = dice.int(10, 112), z = dice.int(1, 30); if (buried(x, y, z)) put(x, y, z, B.MAGMA); }

  for (let i = 0; i < 16; i++) { // lumps of glowstone that hang from the roof
    const x = dice.int(1, 30), z = dice.int(1, 30);
    let y = dice.int(48, 116);
    while (y < 120 && !at(x, y, z)) y++;
    if (y >= 120 || at(x, y - 1, z) || (at(x, y, z) & 255) === B.MAGMA) continue;
    put(x, --y, z, B.GLOWSTONE);
    for (let k = 0; k < 150; k++) {
      const X = x + dice.int(0, 4) - dice.int(0, 4), Y = y - dice.int(0, 7), Z = z + dice.int(0, 4) - dice.int(0, 4);
      if (!inside(X, Z) || at(X, Y, Z)) continue;
      let next = 0;
      for (const [a, b, c] of SIDES) if (inside(X + a, Z + c) && at(X + a, Y + b, Z + c) === B.GLOWSTONE) next++;
      if (next === 1) put(X, Y, Z, B.GLOWSTONE);
    }
  }
  // falls of magma into the sea of it
  if (dice.chance(0.5)) for (let i = 0; i < 6; i++) {
    const x = dice.int(1, 30), z = dice.int(1, 30);
    let y = 60;
    while (y < 119 && !at(x, y, z)) y++;
    if (y === 60 || y >= 119 || !B.OPAQUE[at(x, y, z) & 255]) continue;
    let low = y - 1;
    while (low > LAVA && !at(x, low, z)) low--;
    if (low !== LAVA || at(x, low, z) !== B.MAGMA) continue;
    put(x, y, z, B.MAGMA);
    for (let k = y - 1; k > LAVA; k--) put(x, k, z, B.voxel(B.MAGMA, 8));
    break;
  }
  // what grows and stands on the floors
  for (let i = 0; i < 46; i++) {
    const x = dice.int(1, 30), z = dice.int(1, 30), from = dice.int(LAVA + 1, 100), kind = dice.next(), size = dice.next(), roll = dice.int(1, 1e9), biome = biomes[(z << 5) | x]!;
    let y = from;
    if (at(x, y, z)) continue;
    while (y > LAVA && !at(x, y - 1, z)) y--;
    const ground = at(x, y - 1, z);
    if (biome === Biome.Crimson || biome === Biome.Warped) { if ((ground & 255) === B.NETHERRACK && ground >> 8) { if (kind < 0.62) fungus(new Rng(roll), x, y, z, biome === Biome.Warped ? 1 : 0, size, at, put); else put(x, y, z, B.MUSHROOM); } }
    else if (biome === Biome.Souls) { if (kind < 0.16 && (ground & 255) === B.SOUL_SAND) for (let k = -1; k < 90 && (k < 0 || !at(x, y + k, z)) && y + k < ROOF - 5; k++) for (const [a, c] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]] as const) if (!(a || c) || (size > 0.35 && ((roll >> (k & 15)) & 3))) { if (inside(x + a, z + c) && (at(x + a, y + k, z + c) === B.AIR || k < 0)) put(x + a, y + k, z + c, B.BASALT); } }
    else if (biome === Biome.Wastes && kind < 0.05 && ground === B.NETHERRACK) put(x, y, z, B.MUSHROOM);
  }
  // last, so that everything else stays where it was: gold, twice as much of it in the deltas, and blackstone around the sea of magma
  const later = new Rng(hash3(cx, 93, cz, t.seed)), rich = biomes[(16 << 5) | 16] === Biome.Deltas ? 80 : 40;
  for (let i = 0; i < rich + 8; i++) {
    const gold = i < rich;
    let x = later.int(0, 31), z = later.int(0, 31), y = gold ? later.int(10, 117) : later.int(5, 34);
    for (let k = gold ? 10 : 33; k > 0; k--) {
      if (at(x, y, z) === B.NETHERRACK) put(x, y, z, gold ? GOLD : BLACKSTONE);
      const d = later.int(0, 5); if (d === 0 && x < 31) x++; else if (d === 1 && x > 0) x--; else if (d === 2 && z < 31) z++; else if (d === 3 && z > 0) z--; else if (d === 4 && y < 118) y++; else if (y > 6) y--;
    }
  }
  // Two attempts per 16 by 16 column. The richer seam peaks at 15, with a second sparse one almost anywhere.
  const ore = new Rng(hash3(cx, 94, cz, t.seed));
  for (const a of [0, 16]) for (const b of [0, 16]) for (const low of [true, false]) {
    const x = a + ore.int(1, 14), z = b + ore.int(1, 14), y = low ? 8 + ore.int(0, 7) + ore.int(0, 7) : ore.int(8, 119);
    for (let i = ore.int(1, low ? 3 : 2); i > 0; i--) {
      const [dx, dy, dz] = i === 1 ? [0, 0, 0] as const : SIDES[ore.int(0, 5)]!;
      const X = x + dx, Y = y + dy, Z = z + dz, v = at(X, Y, Z);
      if (X > 0 && Z > 0 && X < 31 && Z < 31 && (v === B.NETHERRACK || v === BLACKSTONE || v === B.BASALT) && buried(X, Y, Z)) put(X, Y, Z, DEBRIS);
    }
  }
  return ROOF;
}
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

/** A fungus as high as a tree: a bare stem, and a cap of warts with lights in it. It never reaches into the next chunk. */
function fungus(r: Rng, x: number, y: number, z: number, warped: number, size: number, at: (x: number, y: number, z: number) => number, put: (x: number, y: number, z: number, v: number) => void) {
  const tall = 4 + Math.floor(size * size * 9), wide = Math.min(x, z, 31 - x, 31 - z, tall < 6 ? 2 : 3), stem = B.voxel(B.FUNGUS, warped), cap = B.voxel(B.FUNGUS, 2 + warped);
  for (let k = 0; k <= tall + 1; k++) if (at(x, y + k, z)) return;
  for (let k = 0; k < tall; k++) put(x, y + k, z, stem);
  const deep = tall < 6 ? 2 : 3;
  for (let k = -deep; k <= 1; k++) for (let dz = -wide; dz <= wide; dz++) for (let dx = -wide; dx <= wide; dx++) {
    const far = Math.max(Math.abs(dx), Math.abs(dz)), edge = Math.abs(dx) === wide && Math.abs(dz) === wide, Y = y + tall + k - 1;
    if (at(x + dx, Y, z + dz)) continue;
    // a dome: a lid, and below it a skirt that hangs down unevenly
    if (k === 1 ? far < wide : k === 0 ? !(edge && r.chance(0.7)) : far === wide && !edge && r.chance(k === -1 ? 0.85 : k === -2 ? 0.5 : 0.25)) put(x + dx, Y, z + dz, k < 1 && far < wide && r.chance(0.12) ? B.GLOWSTONE : cap);
  }
}
