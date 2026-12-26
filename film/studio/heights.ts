// Heights around a place, every `step` blocks: bun studio/heights.ts x0 z0 x1 z1 step
import { Terrain, newColumn } from '../game/src/world/gen/terrain.ts';
const [x0, z0, x1, z1, st] = process.argv.slice(2).map(Number), t = new Terrain(7), c = newColumn();
console.log('        ' + Array.from({ length: Math.floor((x1! - x0!) / st!) + 1 }, (_, i) => String(x0! + i * st!).padStart(6)).join(''));
for (let z = z0!; z <= z1!; z += st!) { let l = String(z).padStart(6) + ': '; for (let x = x0!; x <= x1!; x += st!) { t.sample(x, z, c); l += (c.h < 63.5 ? '~' + Math.round(c.h) : String(Math.round(c.h))).padStart(6); } console.log(l); }
