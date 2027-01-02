// Checks how people move while they do something, without pictures, as test/errands.test.ts does it for everything that happens in a village.
//   bun tools/clips.ts hoe,sow "with=iron_hoe"      on their feet, with a hoe
//   bun tools/clips.ts read "seat=0.47&with=book"   seat: metres above the feet, 0 = on the ground, edge = on an edge; also far= (metres), walks
import { ACTS, EDGE, type Act } from '../src/entity/acts.ts';
import { faults, useOf, type Use } from '../test/checkup.ts';

const [acts = '', ...hows] = process.argv.slice(2);
let bad = 0;
for (const act of acts.split(',') as Act[]) for (const how of hows.length ? hows : ['']) {
  if (!ACTS.includes(act)) throw new Error(`nobody does ${act}`);
  const q = new URLSearchParams(how), seat = q.get('seat'), use: Use = { act, thing: q.get('with'), seat: seat === null ? null : seat === 'edge' ? EDGE : Number(seat), far: Number(q.get('far') ?? 0), walks: q.has('walks') }, all = faults(use, { seconds: Number(q.get('seconds') ?? 0) });
  bad += all.length;
  console.log(`${useOf(use)}: ${all.length ? '' : 'nothing wrong'}`);
  for (const f of all) console.log(`  - ${f}`);
}
process.exit(bad ? 1 : 0);
