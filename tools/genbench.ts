import { Terrain } from '../src/world/gen/terrain.ts';
import { generateChunk } from '../src/world/gen/generate.ts';
import { BLOCKS, idOf } from '../src/world/blocks.ts';
const t = new Terrain(7); const times: number[] = []; const seen = new Map<string, number>();
for (let i = 0; i < 64; i++) { const a = performance.now(); const g = generateChunk(t, (i % 8) * 3 - 12, Math.floor(i / 8) * 3 - 12); times.push(performance.now() - a); if (i % 4 === 0) for (const v of g.blocks) { const k = BLOCKS[idOf(v)]!.key; seen.set(k, (seen.get(k) ?? 0) + 1); } }
times.sort((a, b) => a - b); console.log('chunk ms median', times[32]!.toFixed(1), 'p95', times[60]!.toFixed(1)); console.log([...seen].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}:${n}`).join(' '));
