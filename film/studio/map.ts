// Renders a shaded relief map of a world seed: node tools/map.ts <seed> <size in blocks> <out.png>
import sharp from '../game/node_modules/sharp';
import { Terrain, newColumn, SEA } from '../game/src/world/gen/terrain.ts';

const seed = Number(process.argv[2] ?? 1), span = Number(process.argv[3] ?? 4096), out = process.argv[4] ?? 'map.png', CX = Number(process.argv[5] ?? 0), CZ = Number(process.argv[6] ?? 0);
const N = 768, step = span / N;
const pal: Record<number, number[]> = {
  0: [38, 84, 128], 1: [222, 204, 150], 2: [128, 170, 70], 3: [62, 120, 46], 4: [150, 180, 84], 5: [232, 158, 184], 6: [214, 122, 44],
  7: [38, 88, 62], 8: [232, 238, 246], 9: [150, 150, 154], 10: [236, 208, 140], 11: [196, 106, 58], 12: [96, 120, 70],
};
const t = new Terrain(seed), c = newColumn(), H = new Float32Array(N * N), B = new Uint8Array(N * N), S = new Uint8Array(N * N);
const t0 = performance.now();
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = CX + (i - N / 2) * step, z = CZ + (j - N / 2) * step;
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
await sharp(px, { raw: { width: N, height: N, channels: 3 } }).png().toFile(out);
console.log(`seed ${seed}: ${(ms / N / N * 1000).toFixed(2)} us/column, max height ${max.toFixed(0)}, biomes ${JSON.stringify(Object.fromEntries(Object.entries(count).map(([b, n]) => [b, Math.round((n / N / N) * 100)])))}`);
