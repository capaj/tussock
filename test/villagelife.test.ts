import { describe, expect, it } from 'vitest';
import type { Errand } from '../src/entity/errands.ts';
import { ALL } from '../src/entity/errands/all.ts';
import { CLIPS } from '../src/entity/bodies/clips.ts';
import * as B from '../src/world/blocks.ts';
import { Steady, faults, useOf } from './checkup.ts';
import { Hamlet, Stead, mind } from './hamlet.ts';

/*
 * The people of real villages do everything there is to do, one village after the other, until nothing is left that nobody has done yet. Meanwhile
 * somebody watches whether all of it is done the way it should be, and whether the village is still the same afterwards.
 */

/** Ticks from when on they do what, and until when: all day, at the bell, before it gets dark, and children whenever they are awake. */
const HOURS = { day: [0, 12000], child: [0, 12000], bell: [9000, 11000], dusk: [11000, 12000] } as const;
/** Villages with a pond, with cows, in the desert, in the snow, among cherries and between spruces. Each number is the place in the list of all villages around the middle of that world. */
const PLACES = [0, 3, 8, 15, 5, 12, 4] as const;
/** Sheep and cows eat grass there as everywhere. */
const GRAZED = new Set([`${B.keyOf(B.TURF)} to ${B.keyOf(B.DIRT)}`, `${B.keyOf(B.TALLGRASS)} to ${B.keyOf(0)}`]);

describe('a day in a village', () => {
  const left = new Set<Errand>(ALL.filter((e) => e.name !== 'beast_over')), wrong: string[] = [], changed: string[] = [], forgotten: string[] = [], seen = new Map<string, Parameters<typeof faults>[0]>();
  it.each(PLACES)('has something for everybody to do (village %i)', (which) => {
    const h = new Hamlet(which, { dice: 3 }), { w } = h;
    h.onDone = (m, { name, acts }) => {
      if (acts.size) for (const e of left) if (e.name === name) left.delete(e);
      if (!mind(m).doing && (m.held || (m.act !== 'none' && m.act !== 'wave' && m.act !== 'listen') || [...w.mobs.haunts.taken.values()].includes(mind(m)))) forgotten.push(`${name}: ${m.act} with ${m.held}`);
    };
    w.clock = 400;
    for (let i = 0; w.clock < 11900; i++) {
      if (i % 100 === 50) h.send([...left].filter((e) => w.clock >= HOURS[e.on][0] && w.clock < HOURS[e.on][1] - 400));
      h.live(1);
      if (w.clock < 9000 && ![...left].some((e) => e.on === 'day' || e.on === 'child')) w.clock = 9000;
    }
    h.close();
    for (const [k, u] of h.uses) if (u.n > 12) seen.set(k, u);
    for (const [k, n] of h.touched) if (!GRAZED.has(k)) changed.push(`village ${which}: ${k} x${n}`);
  }, 60000);
  it('leaves nothing out', () => expect([...left].map((e) => e.name)).toEqual([]));
  it('does not change the village', () => expect(changed).toEqual([]));
  it('leaves nothing lying around', () => expect(forgotten).toEqual([]));
  it('consists of things that look right', () => {
    for (const u of seen.values()) { if (!CLIPS[u.act]) wrong.push(`${useOf(u)}: nobody knows what that looks like`); else for (const f of faults(u, { seconds: 7, seeds: [0.07, 0.52, 0.93] })) wrong.push(`${useOf(u)}: ${f}`); }
    expect(wrong).toEqual([]);
  }, 60000);
});

describe('whatever they change over to', () => {
  it.each([['in the morning', 3, 0], ['at noon', 0, 5000], ['at the bell', 12, 8800], ['when it gets dark and they go to bed', 15, 11400]] as const)('nobody jerks %s', (_when, which, from) => {
    const h = new Hamlet(which, { dice: 5 }), eye = new Steady();
    h.w.clock = from;
    h.live(2600, (m) => eye.look(m, h.w.tick / 20));
    h.close();
    expect(eye.pictures).toBeGreaterThan(50000);
    expect(eye.faults).toEqual([]);
  }, 30000);
});

describe('people who live in a house of their own, far from any village', () => {
  it.each([0, 2])('find enough to do as well (house %i)', (which) => {
    const h = new Stead(which, { dice: 2 });
    let busy = 0, all = 0;
    h.live(9000, (m) => { all++; if (m.act !== 'none') busy++; });
    h.close();
    expect(h.folk().length).toBeGreaterThan(1);
    expect([...h.done.keys()].filter((k) => k !== 'work' && k !== 'errand').length).toBeGreaterThan(3);
    expect(busy / all).toBeGreaterThan(0.4);
    expect([...h.touched.keys()].filter((k) => !GRAZED.has(k))).toEqual([]);
  });
});
