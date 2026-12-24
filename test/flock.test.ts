import { describe, expect, it } from 'vitest';
import { CRITTERS } from '../src/entity/birds.ts';
import { spot } from '../src/entity/flight.ts';
import { WILDS, tiny, wild } from '../src/entity/wild.ts';
import * as B from '../src/world/blocks.ts';
import { Biome } from '../src/world/gen/terrain.ts';
import { Land, outing, wander } from './workshop.ts';

const land = new Land(7);

describe('small creatures', () => {
  it('have looks that exist, and a home', () => {
    for (const k of WILDS) {
      const w = wild(k);
      expect(w.looks.every((l) => l in CRITTERS), k).toBe(true);
      expect(Object.keys(w.home).length, k).toBeGreaterThan(0);
      expect(w.far, k).toBeGreaterThan(w.shy);
    }
  });
  it('gather around whoever comes along, each in its own land', { timeout: 20000 }, () => {
    for (const [x, z, biome] of [[640, 280, Biome.Meadow], [0, 0, Biome.Blossom], [200, 680, Biome.Snowfield]] as const) {
      const { w } = outing(land, x, z);
      expect(land.biomeAt(x, z)).toBe(biome);
      wander(w, 60);
      const l = w.flock.list;
      expect(l.filter((f) => f.wild.guild === 'song').length, `birds in ${biome}`).toBeGreaterThan(4);
      expect(l.filter((f) => f.wild.awake === 'night').length).toBe(0);
      expect(l.filter((f) => !((f.wild.home[biome] ?? 0) > 0)).map((f) => f.kind)).toEqual([]);
      const insects = new Set<string>();
      wander(w, 1500, (f) => { if (tiny(f.wild)) insects.add(f.kind); });
      if (biome !== Biome.Snowfield) expect(insects.size).toBeGreaterThan(1);
      expect(w.flock.list.length).toBeGreaterThan(6);
      expect(w.flock.list.length).toBeLessThan(70);
    }
  });
  it('never jump and seldom touch anything solid on their way', () => {
    const { w } = outing(land, 0, 0), was = new Map<number, [number, number, number]>(), s = spot();
    let steps = 0, inside = 0, jumps = 0;
    wander(w, 900, (f) => {
      f.at(w.tick, s);
      const q = was.get(f.id);
      if (q && Math.hypot(s.x - q[0], s.y - q[1], s.z - q[2]) > f.wild.speed * 1.9 + (tiny(f.wild) ? 0.3 : 0.12)) jumps++;
      was.set(f.id, [s.x, s.y, s.z]);
      steps++;
      const id = w.id(Math.floor(s.x), Math.floor(s.y + 0.15), Math.floor(s.z));
      if (B.SOLID[id] && !B.IS_LEAF[id]) inside++;
    });
    expect(steps).toBeGreaterThan(5000);
    expect(jumps).toBe(0);
    expect(inside / steps).toBeLessThan(0.008);
  });
  it('fly up when somebody comes too close, but let a quiet one come closer', { timeout: 20000 }, () => {
    const near = (sneaking: boolean) => {
      let sum = 0, n = 0;
      for (let i = 0; i < 9; i++) {
        const { w, p } = outing(land, 640, 280);
        while (!w.flock.bring('blackbird', p, true));
        const f = w.flock.list[0]!, s = spot();
        wander(w, 40);
        p.sneaking = sneaking;
        for (let t = 0; t < 700 && f.alarm < 0 && !f.gone; t++) { f.at(w.tick, s); const dx = s.x - p.body.x, dz = s.z - p.body.z, d = Math.hypot(dx, dz), v = 0.11; p.body.px = p.body.x; p.body.pz = p.body.z; if (d > 0.5) { p.body.x += (dx / d) * v; p.body.z += (dz / d) * v; } p.body.y = s.air ? p.body.y : s.y; wander(w, 1); }
        f.at(w.tick, s);
        if (f.alarm >= 0 && !s.air) { sum += Math.hypot(s.x - p.body.x, s.z - p.body.z); n++; const id = f.news; wander(w, 12); expect(f.news).toBeGreaterThan(id); }
      }
      expect(n).toBeGreaterThan(3);
      return sum / n;
    };
    const loud = near(false), quiet = near(true);
    expect(loud).toBeGreaterThan(4);
    expect(quiet).toBeLessThan(loud * 0.7);
  });
  it('come for seeds and eat them', () => {
    let eaten = 0;
    for (let i = 0; i < 6 && !eaten; i++) {
      const { w, p } = outing(land, 640, 280), x = p.body.x + 14, z = p.body.z;
      p.body.x -= 12;
      for (let n = 0; n < 5; n++) w.things.drop(x + n * 0.4, land.topSolid(Math.floor(x), Math.floor(z), false) + 1.3, z, { key: 'seeds', n: 1 });
      for (let n = 0; n < 3; n++) w.flock.bring('sparrow', p, true, [x, z]);
      wander(w, 2500);
      eaten = 5 - w.things.drops.filter((d) => d.s.key === 'seeds').reduce((k, d) => k + d.s.n, 0);
    }
    expect(eaten).toBeGreaterThan(0);
  });
  it('go to sleep and leave the night to others', () => {
    const { w } = outing(land, -40, -40), awake = (when: 'day' | 'night') => w.flock.list.filter((f) => f.wild.awake === when && !f.leaving && f.kind !== 'snowowl').length;
    wander(w, 60);
    expect([awake('day') > 4, awake('night')]).toEqual([true, 0]);
    w.dim = 11;
    wander(w, 900);
    expect(awake('day')).toBe(0);
    expect(awake('night')).toBeGreaterThan(0);
  });
  it('fall to an arrow and leave their feathers', () => {
    const { w, p } = outing(land, 640, 280);
    while (!w.flock.bring('crow', p, true));
    const f = w.flock.list[0]!, s = spot();
    wander(w, 30);
    w.flock.list = [f];
    f.at(w.tick, s);
    const hit = w.flock.struck(s.x - 5, s.y + 0.1, s.z, 1, 0, 0, 10)!;
    expect(hit.f).toBe(f);
    w.flock.hit(hit.f, p, 1, 0, 0);
    expect(hit.f.dead).toBe(true);
    let feathers = 0;
    for (let i = 0; i < 12; i++) { while (!w.flock.bring('crow', p, true)); w.flock.hit(w.flock.list.find((q) => !q.dead)!, p, 1, 0, 0); }
    wander(w, 400);
    expect(w.flock.list.some((q) => q.dead)).toBe(false);
    feathers = w.things.drops.filter((d) => d.s.key === 'feather').length;
    expect(feathers).toBeGreaterThan(2);
    expect(w.flock.struck(s.x - 5, s.y + 90, s.z, 0, 1, 0, 30)).toBe(null);
  });
  it('know where the flowers are, also after somebody has picked one', () => {
    const { w } = outing(land, 640, 280), { x, y, z } = w.people[0]!.body, l = w.flock.meadow.near(x, y, z, 30, 0);
    expect(l.length).toBeGreaterThan(5);
    for (const [a, b, c] of l) expect(w.id(a, b, c)).toBe(B.FLOWER);
    const chunk = land.chunk(l[0]![0] >> 5, l[0]![2] >> 5), at = (((((l[0]![2] & 31) << 5) | (l[0]![0] & 31)) << 8) | l[0]![1]), v = chunk.blocks[at]!;
    chunk.blocks[at] = 0; chunk.version++;
    expect(w.flock.meadow.near(x, y, z, 30, 200)).toHaveLength(l.length - 1);
    chunk.blocks[at] = v; chunk.version++;
  });
});
