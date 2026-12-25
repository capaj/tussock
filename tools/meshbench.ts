import { Terrain } from '../src/world/gen/terrain.ts';
import { generateChunk, type GenResult } from '../src/world/gen/generate.ts';
import { packVolume } from '../src/world/volume.ts';
import { Chunk } from '../src/world/world.ts';
import { meshChunk } from '../src/world/mesher.ts';
const t = new Terrain(7), R = 5, map = new Map<string, GenResult>();
const at = (x: number, z: number) => { const k = `${x},${z}`; let g = map.get(k); if (!g) map.set(k, (g = generateChunk(t, x, z))); return g; };
const pk: number[] = [], ms: number[] = []; let q = 0, cave = 0, gr = 0, lf = 0, pl = 0, fl = 0, bytes = 0;
for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
  const n: GenResult[] = []; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) n.push(at(x + i, z + j));
  let a = performance.now(); const v = packVolume(n.map((g) => new Chunk(0, 0, g))); pk.push(performance.now() - a);
  a = performance.now(); const m = meshChunk({ ...v, cx: x, cz: z, climate: n[4]!.climate, seed: 7 }); ms.push(performance.now() - a);
  q += m.solid.quads; cave += m.solid.quads - m.surfaceQuads; gr += m.grass.data.length / 4; lf += m.leaves.data.length / 4; pl += m.plants.data.length / 4; fl += m.fluid.quads; bytes += m.solid.quads * 80;
}
const c = ms.length, med = (a: number[], p = 0.5) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)]!.toFixed(1);
console.log(`pack ${med(pk)} ms, mesh median ${med(ms)} p95 ${med(ms, 0.95)} ms | per chunk: quads ${(q / c) | 0} (cave ${(cave / c) | 0}) grass ${(gr / c) | 0} leaves ${(lf / c) | 0} plants ${(pl / c) | 0} fluid ${(fl / c) | 0} | ${(bytes / c / 1024) | 0} KB`);
