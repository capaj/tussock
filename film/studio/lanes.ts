// Level lanes for a gallop with the sun behind them: bun studio/lanes.ts x0 z0 x1 z1 dx dz length
import { Terrain, newColumn, Biome } from '../game/src/world/gen/terrain.ts';
const [x0, z0, x1, z1, dx, dz, long] = process.argv.slice(2).map(Number) as [number, number, number, number, number, number, number], t = new Terrain(7), c = newColumn(), l = Math.hypot(dx, dz), out: [number, string][] = [];
const h = (x: number, z: number) => { t.sample(Math.round(x), Math.round(z), c); return c.h; };
for (let z = z0; z <= z1; z += 4) for (let x = x0; x <= x1; x += 4) {
  const hs = Array.from({ length: long / 2 }, (_, i) => h(x + (dx / l) * i * 2, z + (dz / l) * i * 2)), a = hs[0]!, b = hs.at(-1)!;
  let rough = 0;
  hs.forEach((v, i) => { rough = Math.max(rough, Math.abs(v - (a + ((b - a) * i) / (hs.length - 1)))); });
  const after = h(x + (dx / l) * (long + 16), z + (dz / l) * (long + 16));
  h(x + (dx / l) * long * 0.5, z + (dz / l) * long * 0.5);
  out.push([rough + Math.abs(b - a) * 0.15 + (a < 66 ? 50 : 0), `${x} ${z}: ${a.toFixed(1)} -> ${b.toFixed(1)}, rough ${rough.toFixed(1)}, after ${after.toFixed(1)}, ${Object.entries(Biome).find(([, v]) => v === c.biome)?.[0] ?? '?'}`]);
}
out.sort((a, b) => a[0] - b[0]);
console.log(Object.keys(Biome).join(' '));
console.log(out.slice(0, 1500).filter(([, s]) => /Bloss|Cherry|Grove|Petal|Highland/i.test(s)).slice(0, 16).map(([k, s]) => k.toFixed(2) + ' ' + s).join('\n') || out.slice(0, 12).map(([, s]) => s).join('\n'));
process.exit(0);
