import { describe, expect, it } from 'vitest';
import { Act, spot, trace, type Plan } from '../src/entity/flight.ts';
import type { Flier } from '../src/entity/flock.ts';
import { WILDS, wild, type WildKey } from '../src/entity/wild.ts';
import { Eye, FLIER, FLOCK, Pen, getFlock, putFlier, putFlock, type FlierState } from '../src/net/wire.ts';
import { Land, outing, wander } from './workshop.ts';

const land = new Land(7);
const over = (l: FlierState[], gone: number[] = [], tick = 5) => { const p = new Pen(); putFlock(p, tick, l, gone); const e = new Eye(p.done()); expect(e.u8()).toBe(FLOCK); return getFlock(e); };
const state = (f: Flier, plan: Plan = f.plan): FlierState => ({ id: f.id, kind: f.kind, look: f.look, seed: f.seed, plan });
/** Where each kind has something to do in this land. */
const HAUNTS: Partial<Record<WildKey, [number, number]>> = { gull: [80, 0], heron: [-1680, -640], duck: [640, 280], kingfisher: [640, 280], dragonfly: [640, 280], crossbill: [40, 680], bunting: [200, 680], snowowl: [200, 680], vulture: [120, 200], hawk: [-680, 40], woodpecker: [-40, -40], owl: [-40, -40], swallow: [640, 280] };

describe('plans of small creatures', () => {
  const acts = new Set<number>(), halves = [WILDS.filter((_, i) => i % 2), WILDS.filter((_, i) => i % 2 === 0)];
  it.each(halves)('move for everybody the way the plan says that came over the wire: %s and others', { timeout: 20000 }, (...kinds) => {
    const a = spot(), b = spot(), worst: Record<string, number> = {};
    for (const k of kinds) {
      const { w } = outing(land, ...(HAUNTS[k] ?? [0, 0]));
      if (wild(k).awake === 'night') w.dim = 11;
      let came = 0;
      for (let i = 0; i < 40 && !came; i++) came = k === 'goose' ? (w.flock.flyover(w.people[0]!), 5) : w.flock.bring(k, w.people[0]!, true);
      if (k !== 'moth') expect(came, k).toBeGreaterThan(0); // no lamps out here
      const seen = new Map<number, number>();
      wander(w, k === 'woodpecker' ? 2100 : 700, (f) => { // it takes a while until one climbs
        if (f.kind !== k || seen.get(f.id) === f.news) return;
        seen.set(f.id, f.news);
        const { news: [q] } = over([state(f)]);
        expect([q!.id, q!.kind, q!.look, q!.plan.act, q!.plan.t0, q!.plan.span]).toEqual([f.id, f.kind, f.look, f.plan.act, f.plan.t0, f.plan.span]);
        acts.add(f.plan.act);
        for (let i = 0; i <= 12; i++) {
          const t = f.plan.t0 + (f.plan.span * i) / 12, m = wild(k).move;
          trace(f.plan, t, m, a); trace(q!.plan, t, m, b);
          const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
          if (d > (worst[`${k} ${f.plan.act}`] ?? 0)) worst[`${k} ${f.plan.act}`] = d;
        }
      });
    }
    expect(Object.entries(worst).filter(([, d]) => d > 0.12)).toEqual([]);
  });
  it('have been seen doing everything they can do', () => {
    for (const act of [Act.Perch, Act.Walk, Act.Swim, Act.Fly, Act.Ring, Act.Flit, Act.Bloom, Act.Cling, Act.Hover]) expect(acts.has(act), `act ${act}`).toBe(true);
  });
  it('take the room on the wire that was made for them, together with those who left', () => {
    const { w } = outing(land, 0, 0);
    wander(w, 40);
    const p = new Pen(), f = w.flock.list[0]!;
    putFlier(p, state(f));
    expect(p.done().length).toBe(FLIER);
    expect(over(w.flock.list.map((q) => state(q)), [3, 70000], 99)).toMatchObject({ tick: 99, gone: [3, 70000] });
  });
});
