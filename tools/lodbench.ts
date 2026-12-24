import { Terrain } from '../src/world/gen/terrain.ts';
import { meshLod } from '../src/world/lod.ts';
const t = new Terrain(7);
for (const s of [2, 4, 8, 16]) { let q = 0, ms = 0, w = 0; for (let i = 0; i < 36; i++) { const a = performance.now(); const r = meshLod(t, ((i % 6) - 3) * s * 32, (Math.floor(i / 6) - 3) * s * 32, s); ms += performance.now() - a; q += r.solid.quads; w += r.fluid.quads; } console.log(`cell ${s}: ${(q / 36) | 0} quads, ${(w / 36) | 0} water, ${(ms / 36).toFixed(1)} ms`); }
