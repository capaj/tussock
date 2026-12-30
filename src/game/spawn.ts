import { HELIX_SPAWN } from '../world/gen/helix/layout.ts';
import { ruinsIn, type Ruin } from '../world/gen/ruins.ts';
import { homesteadAt } from '../world/gen/structures.ts';
import { Biome, FLAT_Y, SEA, newColumn, type Terrain } from '../world/gen/terrain.ts';
import type { Village } from '../world/gen/villages.ts';

/** How many of the best places are looked at more closely, and how many of the best close to a village on top of that. */
const BEST = 36, HANDY = 12;
/** How far nobody starts from a village at least, how far away one still counts, and how far off those are that are looked at because of it. */
const CLEAR = 24, SIGHT = 190, STROLL = 110;
/** What a village is worth that one can see, and one that is hidden by a hill or a wood: for being there, and for whoever looks that way. */
const SEEN = [4.8, 10] as const, HIDDEN = [1.6, 1] as const;

/** Finds a pleasant place to start: open ground, water close by, hills on the horizon, perhaps an old homestead, or even better the roofs of a village. */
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
  // the land has been looked at with all of its villages already, so this costs nothing any more
  const towns = ruinsIn(t, -1360, -1360, 1360, 1360, 'village'), off = (p: { x: number; z: number }, q: Ruin) => Math.max(q.x0 - p.x, p.x - q.x1, q.z0 - p.z, p.z - q.z1), lives = (q: Ruin) => !(q.plan as Village).lost;
  const handy = spots.slice(BEST).filter((p) => towns.some((q) => lives(q) && off(p, q) < STROLL)).slice(0, HANDY);
  let best = { x: 0, y: 90, z: 0, yaw: 0 }, top = -Infinity;
  for (const p of [...spots.slice(0, BEST), ...handy]) {
    const near = towns.filter((q) => off(p, q) < SIGHT);
    if (near.some((q) => off(p, q) < CLEAR)) continue; // not in the middle of one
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
    for (const q of near) {
      if (!lives(q)) continue;
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      let hill = -1;
      for (let k = 8; k < d - 20; k += 12) { t.sample(p.x + (dx / d) * k, p.z + (dz / d) * k, c); hill = Math.max(hill, (c.h + c.forest * 18 - eye) / k); } // a wood need not be dense: a few trees one behind the other are enough
      const [here, ahead] = (q.y + 6 - eye) / d > hill ? SEEN : HIDDEN; // the roofs show over whatever is in between
      homely = Math.max(homely, here);
      rays[Math.round((Math.atan2(-dx, -dz) / (Math.PI * 2)) * 16 + 16) % 16]! += ahead;
    }
    for (let k = 0; k < 16; k++) { const s = p.s * 1.3 + homely + rays[k]! + (rays[(k + 1) % 16]! + rays[(k + 15) % 16]!) * 0.6; if (s > top) { top = s; best = { x: Math.round(p.x), y: Math.ceil(p.h) + 1, z: Math.round(p.z), yaw: (k / 16) * Math.PI * 2 }; } }
  }
  return best;
}
