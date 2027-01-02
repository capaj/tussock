// Lets the people of a real village live through a day without pictures, as fast as it goes, and tells what they did with it.
//   bun tools/day.ts [village, 0..] [from tick] [to tick] [errand to force, or several: a,b] [--log] [--quick]
// Lines: the errand, how often somebody set out for it, how often nothing came of it, and how long it took; then how much of the day went into which act.
// At the end everything they were seen doing, with whatever they had in their hands, goes through the checkup of test/checkup.ts, unless it has to be --quick.
// DICE is the number all luck of that day comes from, SEED that of the world.
import type { Mob } from '../src/entity/mobs.ts';
import { ALL } from '../src/entity/errands/all.ts';
import { tradeOf } from '../src/entity/wits/folk.ts';
import { JOBS } from '../src/game/trades.ts';
import { faults, useOf } from '../test/checkup.ts';
import { Hamlet, mind } from '../test/hamlet.ts';

const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith('--')), [which = '0', from = '0', to = '12400', force = ''] = args.filter((a) => !a.startsWith('--')), log = flags.includes('--log');
const forced = force.split(',').filter(Boolean).map((k) => { const e = ALL.find((o) => o.name === k); if (!e) throw new Error(`nobody knows what ${k} is`); return e; });
const h = new Hamlet(Number(which), { seed: Number(process.env.SEED ?? 7), dice: Number(process.env.DICE ?? 1) }), { w } = h, name = (m: Mob) => `${m.id}${m.grow ? ' (child)' : ` (${mind(m).jobless ? 'none' : JOBS[tradeOf(m)]})`}`;
console.log(`village ${which} of ${h.of}: ${h.v.style} at ${h.v.bell.join(' ')}, ${h.folk().length} people, ${h.folk().filter((m) => m.grow).length} of them children`);
if (log) h.onDone = (m, g) => console.log(`${String(w.clock).padStart(5)} ${name(m).padEnd(14)} ${g.name} ${((w.tick - g.since) / 20).toFixed(0)} s: ${[...g.acts].join(', ') || 'nothing came of it'}`);
const acts = new Map<string, number>(), plans = new Map<string, number>(), count = (l: Map<string, number>, k: string) => l.set(k, (l.get(k) ?? 0) + 1), start = performance.now();
let ticks = 0, slowest = 0;
w.clock = Number(from);
for (const until = Number(to); w.clock < until; ticks++) {
  const a = performance.now();
  h.live(1, (m) => { if (m.act !== 'none') count(acts, m.act); count(plans, m.sits ? (m.high ? 'sits on something' : 'sits on the ground') : m.act !== 'none' ? 'is busy' : m.walking ? 'walks' : 'stands'); });
  slowest = Math.max(slowest, ticks > 100 ? performance.now() - a : 0);
  if (forced.length && ticks % 200 === 50) h.send(forced);
}
h.close();
const took = performance.now() - start, all = h.folk().length * ticks, pct = (n: number) => `${((n / all) * 100).toFixed(1)} %`, rows = (l: Map<string, number>) => [...l].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${pct(n)}`).join(', ');
for (const [k, d] of [...h.done].sort((a, b) => b[1].ticks - a[1].ticks)) console.log(`${k.padEnd(12)} ${String(d.n).padStart(4)} times, ${String(d.vain).padStart(3)} in vain, ${(d.ticks / d.n / 20).toFixed(0).padStart(4)} s each, ${pct(d.ticks)} of the day`);
console.log(`acts: ${rows(acts)}`);
console.log(`people: ${rows(plans)}`);
console.log(`blocks changed: ${[...h.touched].map(([k, n]) => `${k} x${n}`).join(', ') || 'none'}`);
console.log(`${ticks} ticks in ${(took / 1000).toFixed(1)} s, ${(took / ticks).toFixed(2)} ms each, the slowest ${slowest.toFixed(1)} ms`);
if (!flags.includes('--quick')) {
  const seen = [...h.uses.values()].filter((u) => u.n > 12), wrong = seen.flatMap((u) => faults(u, { seconds: 8, seeds: [0.07, 0.52, 0.93] }).map((f) => `  - ${useOf(u)} (${u.by}): ${f}`));
  console.log(`checkup of ${seen.length} different things they were seen doing: ${wrong.length ? `${wrong.length} faults` : 'nothing wrong'}`);
  for (const line of wrong) console.log(line);
}
process.exit(0);
