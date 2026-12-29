import { HELIX_SPAWN } from '../world/gen/helix/layout.ts';
import { ruinsIn } from '../world/gen/ruins.ts';
import { homesteadAt } from '../world/gen/structures.ts';
import { Biome, FLAT_Y, SEA, newColumn, type Terrain } from '../world/gen/terrain.ts';

/** Finds a pleasant place to start: open ground, water close by, hills on the horizon, perhaps an old homestead or a village not far away. */
export function vista(t: Terrain): { x: number; y: number; z: number; yaw: number } {
  if (t.flat) return { x: 0, y: FLAT_Y, z: 0, yaw: 0 };
  if (t.helix) return { ...HELIX_SPAWN };
  const c = newColumn(), spots: { x: number; z: number; h: number; s: number }[] = [];
  const liked: Partial<Record<number, number>> = { [Biome.Meadow]: 3, [Biome.Blossom]: 3.4, [Biome.Birchwood]: 1.4, [Biome.Maple]: 2.2, [Biome.Broadleaf]: 0.6, [Biome.Field]: 3, [Biome.LavenderField]: 3.4, [Biome.AspenGlade]: 2.2, [Biome.FirClearing]: 2.4, [Biome.LushSavanna]: 2.6, [Biome.Prairie]: 2.7 };
  for (let j = -26; j <= 26; j++) for (let i = -26; i <= 26; i++) {
    const x = i * 44 + 7, z = j * 44 + 5;
    t.sample(x, z, c);
    const like = liked[c.biome];
    if (like === undefined || c.h < SEA + 2 || c.h > SEA + 46 || c.mountain > 0.35) continue;
    const h = c.h, open = -Math.abs(c.forest - 0.14) * 3.5;
    let rough = 0;
    for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6]] as const) { t.sample(x + dx, z + dz, c); rough = Math.max(rough, Math.abs(c.h - h)); }
    spots.push({ x, z, h, s: like + open - rough * 0.35 - Math.hypot(x, z) / 900 });
  }
  spots.sort((a, b) => b.s - a.s);
  let best = { x: 0, y: 90, z: 0, yaw: 0 }, top = -Infinity;
  for (const p of spots.slice(0, 48)) {
    const near = ruinsIn(t, p.x - 190, p.z - 190, p.x + 190, p.z + 190, 'village');
    if (near.some((q) => p.x > q.x0 - 6 && p.x < q.x1 + 6 && p.z > q.z0 - 6 && p.z < q.z1 + 6)) continue; // not in the middle of one
    const eye = p.h + 1.6, rays: number[] = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, dx = -Math.sin(a), dz = -Math.cos(a);
      let s = 0, horizon = -0.3;
      for (const d of [8, 16, 28, 44, 70, 110, 170, 260, 400, 620, 900]) {
        t.sample(p.x + dx * d, p.z + dz * d, c);
        const wet = c.h < SEA, rise = (Math.max(c.h, SEA) - eye) / d, seen = rise > horizon;
        if (d <= 28 && rise > 0.16) s -= 2.5; // a wall in front of the nose
        if (d <= 44) s -= c.forest * 1.6;
        if (seen && wet && d <= 260) s += d < 30 ? 0.6 : 1.5;
        if (seen && d >= 170) s += Math.min(1.8, Math.max(0, rise) * 7);
        if (seen && c.biome === Biome.Blossom && d < 200) s += 0.4;
        horizon = Math.max(horizon, rise);
      }
      rays.push(s);
    }
    let homely = 0;
    const ci = Math.floor(p.x / 224), cj = Math.floor(p.z / 224);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const h = homesteadAt(t, ci + i, cj + j); if (h) { const d = Math.hypot(h.x - p.x, h.z - p.z); if (d > 30 && d < 190) { homely = 1.6; const k = Math.round((Math.atan2(p.x - h.x, p.z - h.z) / (Math.PI * 2)) * 16 + 16) % 16; rays[k]! += 1.4; } } }
    for (const q of near) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < 220) { homely = 2.4; rays[Math.round((Math.atan2(p.x - q.x, p.z - q.z) / (Math.PI * 2)) * 16 + 16) % 16]! += 1.8; } }
    for (let k = 0; k < 16; k++) { const s = p.s * 1.3 + homely + rays[k]! + (rays[(k + 1) % 16]! + rays[(k + 15) % 16]!) * 0.6; if (s > top) { top = s; best = { x: Math.round(p.x), y: Math.ceil(p.h) + 1, z: Math.round(p.z), yaw: (k / 16) * Math.PI * 2 }; } }
  }
  return best;
}
