/** Measures the world of a public server, which has one thread and 128 MB for everything: node --expose-gc tools/solobench.ts [people] [ticks] [metres they spread over] [bits of land per tick] */
import { Pen, STATE, putPerson } from '../src/net/wire.ts';
import { Realm } from '../src/server/realm.ts';
import { Solo } from '../src/server/solo.ts';

const [people = '1', ticks = '1200', spread = '0', perTick = '1'] = process.argv.slice(2);
let jobs = 0; const cost: number[] = [];
const run = () => { const t = performance.now(); if (!pool.work()) return; jobs++; cost.push(performance.now() - t); };
const mem = () => { (globalThis as { gc?: () => void }).gc?.(); const m = process.memoryUsage(); return `heap ${(m.heapUsed / 1e6).toFixed(0)} MB, buffers ${(m.arrayBuffers / 1e6).toFixed(0)} MB`; };
console.log('at rest', mem());
const pool = new Solo();
let t0 = performance.now();
const realm = new Realm(pool, { name: 'Bench', seed: 7, mode: 'survival', peaceful: false, duel: true, most: 32 });
console.log('realm made in', (performance.now() - t0).toFixed(0), 'ms', mem());
let bytes = 0;
const pen = new Pen(), bots = Array.from({ length: Number(people) }, (_, i) => {
  const g = realm.enter(`Bot ${i + 1}`, { backlog: 0, ping: 20, me: `b${i}`, probe: () => Promise.resolve(true), close: () => {}, send: (d) => { bytes += d.length; } });
  const a = i * 2.399, far = people === '1' ? 0 : ((1 + (i % 8)) / 8) * Number(spread), [sx, sy, sz] = realm.spawn;
  return { g, a, x: sx + Math.cos(a) * far, y: sy + 12, z: sz + Math.sin(a) * far, walked: 0 };
});
for (const b of bots) realm.hear(b.g, '["here"]');
const steps: number[] = [];
let ready = 0;
for (let n = 0; n < Number(ticks); n++) {
  for (const b of bots) {
    const h = b.a + n * 0.002;
    b.x += Math.cos(h) * 0.216; b.z += Math.sin(h) * 0.216; b.walked += 0.216;
    const top = realm.world.topSolid(Math.floor(b.x), Math.floor(b.z), false); if (top > 0) b.y = top + 1;
    pen.at = 0; pen.u8(STATE);
    putPerson(pen, { id: 0, x: b.x, y: b.y, z: b.z, vy: 0, yaw: h, pitch: 0, walked: b.walked, pace: 1, eye: 1.62, swing: 0, draw: -1, eat: -1, health: 20, item: 'iron_pick', aside: 'torch', gear: [null, null, null, null], sneaking: false, flying: false, grounded: true, climbing: false, swimming: false, dead: false, asleep: false, hurt: false, sprinting: false, burning: false, runed: false, runedLeft: false, swingsLeft: false, usesLeft: false, pets: false, sits: false, gliding: false, boosting: false, prone: false, surging: false, ride: 0, turn: 0, push: 0, side: 0, raft: 0, rx: 0, rz: 0 } as never);
    realm.hear(b.g, pen.done());
  }
  const t = performance.now();
  realm.step();
  steps.push(performance.now() - t);
  for (let k = 0; k < Number(perTick); k++) run();
  if (!ready && !pool.pending) ready = n;
  if (n % 200 === 199) await new Promise((ok) => setImmediate(ok));
}
const q = (l: number[], p: number) => { const s = [...l].sort((a, b) => a - b); return (s[Math.floor(s.length * p)] ?? 0).toFixed(2); };
const late = steps.slice(Math.floor(steps.length / 3));
console.log(`${people} people, ${ticks} ticks: step median ${q(late, 0.5)} ms, p95 ${q(late, 0.95)}, p99 ${q(late, 0.99)}, max ${q(late, 0.9999)}; mean ${(late.reduce((a, b) => a + b, 0) / late.length).toFixed(2)}`);
console.log(`jobs ${jobs} (first time none is left: tick ${ready}); job median ${q(cost, 0.5)} p95 ${q(cost, 0.95)} max ${q(cost, 0.9999)}; pending ${pool.pending}`);
console.log(`chunks ${realm.world.chunks.size}, creatures ${realm.mobs.list.length}, birds ${realm.flock.list.length}, sent ${(bytes / 1024 / (Number(ticks) / 20)).toFixed(0)} KB/s`, mem());
