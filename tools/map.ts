// Renders a shaded relief map of a world, with its villages: node tools/map.ts <seed, or the file of a world> <size in blocks> <out.png>
import sharp from 'sharp';
import { readWorld } from '../src/server/store.ts';
import { Terrain, newColumn, SEA } from '../src/world/gen/terrain.ts';
import { bareOf } from '../src/world/world.ts';

const what = process.argv[2] ?? '1', span = Number(process.argv[3] ?? 4096), out = process.argv[4] ?? 'map.png';
const kept = /^\d+$/.test(what) ? null : await readWorld(what);
if (!kept && !/^\d+$/.test(what)) { console.error(`There is no world in ${what}`); process.exit(1); }
const seed = kept ? kept.save.seed : Number(what), bare = kept ? bareOf(seed, kept.save, kept.edits.keys()) : '';
const N = 768, step = span / N;
const pal: Record<number, number[]> = {
  0: [38, 84, 128], 1: [222, 204, 150], 2: [128, 170, 70], 3: [62, 120, 46], 4: [150, 180, 84], 5: [232, 158, 184], 6: [214, 122, 44],
  7: [38, 88, 62], 8: [232, 238, 246], 9: [150, 150, 154], 10: [236, 208, 140], 11: [196, 106, 58], 12: [96, 120, 70],
};
const t = new Terrain(seed, bare), c = newColumn(), H = new Float32Array(N * N), B = new Uint8Array(N * N), S = new Uint8Array(N * N);
const t0 = performance.now();
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = (i - N / 2) * step, z = (j - N / 2) * step;
  t.sample(x, z, c);
  H[j * N + i] = c.h; B[j * N + i] = c.biome; S[j * N + i] = c.h > t.snowline(x, z, c.temp) ? 1 : 0;
}
const ms = performance.now() - t0;
const px = Buffer.alloc(N * N * 3); const count: Record<number, number> = {}; let max = 0;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const k = j * N + i, h = H[k]!; max = Math.max(max, h); count[B[k]!] = (count[B[k]!] ?? 0) + 1;
  const dx = (H[j * N + Math.min(i + 1, N - 1)]! - H[j * N + Math.max(i - 1, 0)]!) / (2 * step), dz = (H[Math.min(j + 1, N - 1) * N + i]! - H[Math.max(j - 1, 0) * N + i]!) / (2 * step);
  const l = Math.max(0.15, (0.75 - dx * 0.6 - dz * 0.5) / Math.sqrt(1 + dx * dx + dz * dz));
  let col = S[k] && B[k] !== 0 ? [240, 244, 250] : pal[B[k]!]!; if (h < SEA - 0.5) col = [30, 70 + h * 0.4, 110 + h * 0.6]; const slope = Math.hypot(dx, dz); if (slope > 1.1 && h > SEA) col = B[k] === 11 ? [170, 84, 48] : [118, 116, 116];
  for (let q = 0; q < 3; q++) px[k * 3 + q] = Math.min(255, col[q]! * (h < SEA ? 1 : l * 1.15));
}
// villages in yellow, grey where nobody lives any more; on large maps without their names
const at = (v: number) => ((v + span / 2) / step).toFixed(1), villages = t.villages.within(-span / 2, -span / 2, span / 2, span / 2).filter((v) => Math.max(Math.abs(v.x), Math.abs(v.z)) < span / 2);
const marks = villages.map((v) => `<circle cx="${at(v.x)}" cy="${at(v.z)}" r="4" fill="${v.lost ? '#a8acb2' : '#ffd24a'}"/>${span > 8192 ? '' : `<text x="${at(v.x)}" y="${at(v.z)}" dy="-8">${v.name}</text>`}`).join('');
const over = `<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}"><g font-family="sans-serif" font-size="13" font-weight="600" text-anchor="middle" fill="#fff" stroke="#1c1408" stroke-width="2.5" paint-order="stroke">${marks}</g></svg>`;
await sharp(px, { raw: { width: N, height: N, channels: 3 } }).composite([{ input: Buffer.from(over) }]).png().toFile(out);
console.log(`seed ${seed}: ${(ms / N / N * 1000).toFixed(2)} us/column, max height ${max.toFixed(0)}, biomes ${JSON.stringify(Object.fromEntries(Object.entries(count).map(([b, n]) => [b, Math.round((n / N / N) * 100)])))}`);
for (const v of villages.sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z)) console.log(`  ${v.name}${v.lost ? ' (nobody lives there)' : ''}: ${v.x}, ${v.z}`);
