// Where the world of seed 7 has built something worth filming: bun ../studio/ruins.ts
import { Terrain } from '../game/src/world/gen/terrain.ts';
import { findings, nearestHold, ruinsIn, strongholds } from '../game/src/world/gen/ruins.ts';
import { homesteadAt } from '../game/src/world/gen/structures.ts';
import { HUB, END, NETHER, pillars } from '../game/src/world/realms.ts';
const t = new Terrain(7), show = (q: any, n = 14) => { const f = findings(t, q), m = f.marks.map((k) => `${k.what}@${k.x},${k.y},${k.z}/${k.f}`); console.log(`${q.kind} ${q.key} at ${q.x},${q.y},${q.z} box ${q.x0}..${q.x1} ${q.z0}..${q.z1}`, JSON.stringify(Object.fromEntries(Object.entries(q).filter(([k]) => !['kind', 'key', 'x', 'y', 'z', 'x0', 'x1', 'z0', 'z1'].includes(k)))).slice(0, 160), m.slice(0, n).join(' ')); };
console.log('holds', strongholds(7).map((s) => `${s.x},${s.z}`).join(' '));
const h = nearestHold(t, 0, -1200); if (h) show(h);
for (const q of ruinsIn(t, -1800, -1800, 1800, 1800, 'city')) show(q);
for (const q of ruinsIn(t, -700, -1900, 700, -700, 'portal')) show(q);
const N = HUB[NETHER];
for (const q of ruinsIn(t, N - 500, -500, N + 500, 500, 'fort')) show(q);
for (const q of ruinsIn(t, N - 500, -500, N + 500, 500, 'bastion')) show(q);
const E = HUB[END];
for (const q of ruinsIn(t, E - 1500, -1500, E + 1500, 1500, 'spire').slice(0, 5)) show(q);
console.log('pillars', pillars(7).map((p) => `${p.x - E},${p.top},${p.z} r${p.r}`).join(' | '));
const homes: string[] = [];
for (let j = -60; j <= 60; j++) for (let i = -60; i <= 60; i++) { const q = homesteadAt(t, i, j); if (q && Math.abs(q.x) < 1500 && Math.abs(q.z) < 1700) homes.push(`${q.x},${q.y},${q.z} ${q.w}x${q.d} tall${q.tall} style${q.style}`); }
console.log(homes.length, 'homesteads', homes.slice(0, 40).join(' | '));
