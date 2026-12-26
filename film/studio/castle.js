// A castle on the spit of land in the lake: every block of it with the moment at which it is laid, 0..1.
// Shots either let it grow (`grow`) or find it standing (`whole`).
export const X = -310, Y = 74, Z = -1347; // the middle of its yard; Y is the first free height
const HALF = 12;

const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** All blocks: [x, y, z, voxel, when]. `B` are the blocks of the game, `top` the height of the land. */
export function plan(B, top) {
  const out = new Map(), v = (n, s = 0) => B.voxel(typeof n === 'number' ? n : B[n], s), put = (x, y, z, what, when) => { out.set(`${x},${y},${z}`, [X + x, Y + y, Z + z, what, when]); };
  const wall = (x, y, z) => { const h = hash(x, y, z); return y < 2 ? (h < 0.35 ? v('MOSSY_RUBBLE') : v('RUBBLE')) : h < 0.1 ? v('RUBBLE') : h < 0.15 ? v('STONE') : v('ASHLAR'); };
  const at = (y, extra = 0) => y / 44 + extra; // the higher, the later
  const air = v('AIR');
  // the ground it stands on
  for (let z = -HALF - 3; z <= HALF + 3; z++) for (let x = -HALF - 3; x <= HALF + 3; x++) {
    const edge = Math.max(Math.abs(x), Math.abs(z)), h = top(X + x, Z + z) - Y + 1;
    if (edge > HALF + 1 && !(Math.hypot(Math.abs(x) - HALF, Math.abs(z) - HALF) < 4.6)) continue;
    for (let y = Math.min(h, -1) - 1; y < 0; y++) put(x, y, z, y === -1 && edge < HALF - 1 ? (hash(x, 9, z) < 0.55 ? v('PATH') : v('TURF')) : wall(x, 0, z), 0.01);
    for (let y = 0; y < Math.max(0, h) + 1; y++) put(x, y, z, air, 0);
  }
  // walls with battlements; the gate is on the side of the land, -z
  for (let y = 0; y < 9; y++) for (let a = -HALF; a <= HALF; a++) for (const [x, z] of [[a, -HALF], [a, HALF], [-HALF, a], [HALF, a], [a, -HALF + 1], [a, HALF - 1], [-HALF + 1, a], [HALF - 1, a]]) {
    const outer = Math.max(Math.abs(x), Math.abs(z)) === HALF;
    if (y >= 8 && (!outer || (a & 1))) continue;
    if (y === 7 && !outer) continue;
    if (Math.abs(x) <= 1 && z < 0 && y < 5 - Math.abs(x) * 0.6 && Math.abs(z) >= HALF - 1) continue; // the gate
    if (!outer && y < 6) continue; // the walk along the top stands on arches
    put(x, y, z, y === 6 && !outer ? v('OAK_PLANKS') : wall(x, y, z), at(y, 0.08 + 0.05 * hash(a, y, 3)));
  }
  // round towers in the corners, with roofs of slate and a light in each window
  for (const [cx, cz, tall] of [[-HALF, -HALF, 15], [HALF, -HALF, 15], [-HALF, HALF, 18], [HALF, HALF, 18]]) {
    for (let y = 0; y < tall; y++) for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) {
      const r = Math.hypot(x, z), crown = y >= tall - 2;
      if (r > (crown ? 4.6 : 3.8) || (r < 2.6 && y !== tall - 3)) continue;
      const window = r > 2.6 && (x === 0 || z === 0) && (y === tall - 6 || y === tall - 5 || y === 7);
      put(cx + x, y, cz + z, window ? v('GLASS') : crown && r > 3.8 && ((x + z) & 1) ? air : wall(x, y + 3, z), at(y, 0.12 + 0.04 * ((Math.atan2(z, x) / 6.283 + 0.5))));
      if (window) put(cx + Math.round(x * 0.7), y, cz + Math.round(z * 0.7), v('GLOWCRYSTAL'), at(y, 0.2));
    }
    for (let y = 0; y < 9; y++) for (let z = -5; z <= 5; z++) for (let x = -5; x <= 5; x++) { const r = Math.hypot(x, z), R = 5.1 * (1 - y / 9); if (r <= R && r > R - 1.7) put(cx + x, tall + y, cz + z, v('ROOF_SLATE'), at(tall + y, 0.16)); }
    put(cx, tall + 9, cz, v('FENCE'), at(tall + 9, 0.17)); put(cx, tall + 10, cz, v('FENCE'), at(tall + 10, 0.17));
    for (let k = 1; k < 4; k++) put(cx + k, tall + 10, cz, v('WOOL', 3), at(tall + 11, 0.18));
  }
  // the keep, with a hall of timber on top and one tower above everything
  for (let y = 0; y < 20; y++) for (let z = -5; z <= 5; z++) for (let x = -6; x <= 6; x++) {
    const side = Math.abs(x) === 6 || Math.abs(z) === 5, floor = y === 5 || y === 11 || y === 17, post = (Math.abs(x) === 6 && Math.abs(z) === 5) || (y > 11 && side && (x % 3 === 0 && Math.abs(z) === 5 || z % 5 === 0 && Math.abs(x) === 6));
    if (!side && !floor) { if (y === 13 && (x % 4 === 0) && (z % 4 === 0)) put(x, y, z + 3, v('LANTERN'), at(y, 0.2)); continue; }
    const window = side && !post && ((y % 6) === 2 || (y % 6) === 3) && (Math.abs(x) === 6 ? Math.abs(z) % 3 === 1 : Math.abs(x) % 3 === 1), out2 = y > 11 && y < 18;
    if (z === -5 && Math.abs(x) < 1 && y < 3) continue;
    put(x, y, z + 3, window ? v('GLASS') : y > 11 && y < 18 ? (post || y === 12 || y === 17 ? v('OAK_LOG') : v('PLASTER')) : y >= 18 ? ((x + z) & 1 && y === 19 ? air : wall(x, y, z)) : wall(x, y, z), at(y, 0.1 + 0.05 * hash(x, y, z)));
    if (window && Math.abs(x) === 6) put(x > 0 ? 5 : -5, y, z + 3, v('GLOWCRYSTAL'), at(y, 0.22)); else if (window) put(x, y, z > 0 ? z + 2 : z + 4, v('GLOWCRYSTAL'), at(y, 0.22));
  }
  for (let y = 0; y < 9; y++) for (let z = -7 + y; z <= 7 - y; z++) for (let x = -8; x <= 8; x++) if (Math.abs(z) >= 6 - y || Math.abs(x) === 7) { if (Math.abs(x) === 8 && Math.abs(z) < 7 - y) continue; put(x, 20 + y, z + 3, Math.abs(z) >= 6 - y ? v('ROOF_SLATE') : v('PLASTER'), at(20 + y, 0.12 + 0.03 * hash(x, 1, z))); }
  for (let y = 18; y < 38; y++) for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) { const r = Math.hypot(x, z); if (r > 3.3 || r < 2.1) continue; const w = (x === 0 || z === 0) && (y === 33 || y === 34); put(x + 3, y, z + 6, w ? v('GLASS') : wall(x, y, z), at(y, 0.1)); if (w) put(3 + Math.round(x * 0.67), y, 6 + Math.round(z * 0.67), v('LANTERN'), at(y, 0.13)); }
  for (let y = 0; y < 11; y++) for (let z = -5; z <= 5; z++) for (let x = -5; x <= 5; x++) { const r = Math.hypot(x, z), R = 4.7 * (1 - y / 11); if (r <= R && r > R - 1.7) put(x + 3, 38 + y, z + 6, v('ROOF_SLATE'), Math.min(0.985, at(38 + y, 0.02))); }
  for (let y = 0; y < 5; y++) put(3, 49 + y, 6, v('FENCE'), 0.99);
  for (let k = 1; k < 6; k++) for (let y = 0; y < 3; y++) if (k < 6 - Math.abs(y - 1)) put(3 + k, 51 + y, 6, v('WOOL', 3), 1);
  // fires at the gate, along the walls and in the yard
  for (const x of [-3, 3]) { for (let y = 0; y < 2; y++) put(x, y, -HALF - 2, v('RUBBLE'), 0.3); put(x, 2, -HALF - 2, v('CAMPFIRE'), 0.62); }
  for (let a = -9; a <= 9; a += 6) for (const s of [-1, 1]) { put(a, 9, s * HALF, v('LANTERN'), 0.7); put(s * HALF, 9, a, v('LANTERN'), 0.7); }
  put(-6, 0, -6, v('CAMPFIRE'), 0.5);
  return [...out.values()].sort((a, b) => a[4] - b[4] || a[1] - b[1]);
}
/** Takes away whole trees whose trunk stands where `inside(x, z)` says so, and leaves the others whole. */
export function clearing(f, x0, z0, x1, z1, inside) {
  const LOGS = new Set(['OAK_LOG', 'BIRCH_LOG', 'PINE_LOG', 'BLOSSOM_LOG'].map((n) => f.B[n])), LEAVES = new Set(['OAK_LEAVES', 'BIRCH_LEAVES', 'PINE_LEAVES', 'BLOSSOM_LEAVES', 'MAPLE_LEAVES'].map((n) => f.B[n])), R = 8, trunks = [], leaves = [];
  for (let z = z0 - R; z <= z1 + R; z++) for (let x = x0 - R; x <= x1 + R; x++) { let foot = 0; for (let y = 62; y < 112; y++) { const id = f.world.get(x, y, z) & 255; if (LOGS.has(id)) { if (!foot) foot = y; } else if (LEAVES.has(id)) leaves.push([x, y, z]); } if (foot) trunks.push([x, z, inside(x, z), foot]); }
  for (const [x, z, gone, foot] of trunks) if (gone) for (let y = foot; y < 112; y++) if (LOGS.has(f.world.get(x, y, z) & 255)) f.put(x, y, z, 'AIR');
  for (const [x, y, z] of leaves) { let best = 1e9, gone = inside(x, z); for (const [a, b, g] of trunks) { const d = (a - x) ** 2 + (b - z) ** 2; if (d < best) { best = d; gone = g; } } if (gone) f.put(x, y, z, 'AIR'); }
}
/** Lets it grow: call `to(k)` with 0..1; returns how many blocks that was. */
export function grow(f) {
  const all = plan(f.B, (x, z) => f.top(x, z, false));
  clearing(f, X - 26, Z - 26, X + 26, Z + 26, (x, z) => Math.max(Math.abs(x - X), Math.abs(z - Z)) < 23);
  let n = 0;
  return { all, get laid() { return n; }, to(k) { const from = n; while (n < all.length && all[n][4] <= k) { const [x, y, z, v] = all[n++]; f.put(x, y, z, v); } return n - from; } };
}
export const whole = (f) => grow(f).to(2);

/** The meadow in front of its gate, level, with a way through it and high grass at its sides. */
export function field(f) {
  const { B } = f, x0 = X - 22, x1 = X + 22, z0 = Z - 52, z1 = Z - HALF - 1;
  clearing(f, x0, z0, x1, z1, (x, z) => x >= x0 && x <= x1 && z >= z0);
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const dx = Math.abs(x - X), h = f.top(x, z, false), way = dx + Math.sin(z * 0.35) * 0.8 < 2.2, lift = Math.max(0, Math.round((dx - 15) * 0.25 + hash(x >> 2, 0, z >> 2) * 0.8 - 0.4)), y = Y - 1 + (dx > 15 ? Math.min(lift, 2) : 0);
    for (let k = Math.min(h, y) - 1; k <= y; k++) f.put(x, k, z, k === y ? (way ? 'PATH' : 'TURF') : 'DIRT');
    for (let k = y + 1; k < Math.max(h, y) + 3; k++) f.put(x, k, z, 'AIR');
    if (!way && dx > 3) { const r = hash(x, 5, z); if (r < 0.34) f.put(x, y + 1, z, 'TALLGRASS'); else if (r < 0.37) f.put(x, y + 1, z, 'FLOWER', (r * 1000 | 0) % 5); }
  }
}
