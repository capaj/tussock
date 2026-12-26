import { beforeAll, describe, expect, it } from 'vitest';
import type { Dragon } from '../src/entity/wits/giants.ts';
import { FIRST_XP } from '../src/game/endfight.ts';
import * as B from '../src/world/blocks.ts';
import { BOWL, heart } from '../src/world/gen/end.ts';
import { Terrain } from '../src/world/gen/terrain.ts';
import { END, GATEWAYS, HUB, OUTER, PLATFORM, pillars, realmOf } from '../src/world/realms.ts';
import { Land, Workshop } from './workshop.ts';

const SEED = 4711, X = HUB[END], t = new Terrain(SEED), land = new Land(SEED), top = heart(t);
/** The End as it really is, with somebody in it who cannot be hurt. */
function end() {
  const w = new Workshop(10, B.STONE, land);
  Object.assign(w.world, { terrain: t, seed: SEED, edits: new Map(), request: () => {} });
  const p = w.person(X + 20.5, top + 2, 20.5);
  return { w, p, fight: w.sim.gates.fight };
}
const count = (w: Workshop, id: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => { let n = 0; for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) if (w.id(x, y, z) === id) n++; return n; };

describe('the dragon of the End', () => {
  beforeAll(() => { for (let z = -4; z <= 4; z++) for (let x = -4; x <= 6; x++) land.chunk((X >> 5) + x, z); }, 60_000);
  it('is there as soon as somebody is, once, and also after the world has been opened again', () => {
    const { w, fight } = end();
    w.live(60);
    expect(w.mobs.list.filter((m) => m.kind === 'dragon')).toHaveLength(1);
    fight.dragon!.hp = 70;
    w.people[0]!.body.put(X + PLATFORM.x - X, PLATFORM.y + 1, 0.5);
    w.live(10);
    const saved = JSON.parse(JSON.stringify({ sim: w.sim.save(), mobs: w.mobs.save?.() ?? null }));
    const v = end();
    v.w.sim.restore(saved.sim);
    if (saved.mobs) v.w.mobs.restore(saved.mobs);
    v.w.live(40);
    expect(v.w.mobs.list.filter((m) => m.kind === 'dragon')).toHaveLength(1);
    expect(Math.abs(v.fight.dragon!.hp - 70)).toBeLessThan(12);
  });
  it('is healed by the crystals, and hurt when one of them goes off meanwhile', () => {
    const { w, fight } = end(), pillar = pillars(SEED).find((q) => !q.caged)!;
    w.live(20);
    const d = fight.dragon!;
    d.hp = 50;
    for (let i = 0; i < 100; i++) { d.body.put(pillar.x + 6, pillar.top + 4, pillar.z); w.run(1); }
    expect(d.hp).toBeGreaterThan(57);
    const was = d.hp;
    w.sim.gates.crack(pillar.x, pillar.top + 1, pillar.z, w.people[0]!);
    d.body.put(pillar.x + 6, pillar.top + 4, pillar.z);
    w.run(2);
    expect(w.id(pillar.x, pillar.top + 1, pillar.z)).toBe(0);
    expect(d.hp).toBeLessThan(was - 5);
    d.hp = 50;
    for (let i = 0; i < 40; i++) { d.body.put(X, 250, 0); w.run(1); }
    expect(d.hp).toBe(50);
  });
  it('leaves a way home, its egg, a gateway to the outer islands and a lot of experience, and comes back when four crystals call it', () => {
    const { w, p, fight } = end();
    w.live(20);
    fight.dragon!.hp = 1;
    fight.dragon!.hurt(500, p, null, 0);
    w.live(400);
    expect(fight.dragon).toBeUndefined();
    expect(BOWL.every(([a, b]) => w.id(X + a, top, b) === B.END_PORTAL)).toBe(true);
    expect(w.id(X, top + 4, 0)).toBe(B.DRAGON_EGG);
    const gates = () => GATEWAYS.filter(([x, y, z]) => w.id(x, y, z) === B.END_GATEWAY);
    expect(gates()).toHaveLength(1);
    expect(w.things.orbs.reduce((n, o) => n + o.n, 0) + p.learnt).toBeGreaterThan(FIRST_XP * 0.9);

    // through the gateway, and back
    const [gx, gy, gz] = gates()[0]!;
    p.body.put(gx + 5, gy, gz + 0.5);
    w.run(20);
    p.body.put(gx + 0.5, gy, gz + 0.5);
    w.run(3);
    expect(realmOf(p.body.x)).toBe(END);
    expect(Math.hypot(p.body.x - X, p.body.z)).toBeGreaterThan(OUTER - 40);
    const under = w.id(Math.floor(p.body.x), Math.floor(p.body.y) - 1, Math.floor(p.body.z));
    expect(B.SOLID[under]).toBe(1);
    const [, back] = [...w.sim.gates.ways][0]!;
    expect(back).toBeGreaterThan(0);

    // four crystals around the portal
    p.body.put(X + 20.5, top + 2, 20.5);
    w.run(30);
    const lost = pillars(SEED)[0]!;
    w.world.set(lost.x, lost.top + 1, lost.z, B.AIR);
    for (const [a, b] of [[3, 0], [0, 3], [-3, 0], [0, -3]] as const) { expect(w.id(X + a, top, b)).toBe(B.ROOTROCK); w.put(X + a, top + 1, b, B.END_CRYSTAL); }
    expect(fight.rite).toBe(0);
    w.live(700);
    expect(fight.dragon).toBeDefined();
    expect(fight.dragon!.hp).toBeGreaterThan(100);
    expect(w.id(lost.x, lost.top + 1, lost.z)).toBe(B.END_CRYSTAL);
    expect(w.id(X + 3, top + 1, 0)).toBe(0);
    fight.dragon!.hurt(5000, p, null, 0);
    w.live(400);
    expect(gates()).toHaveLength(2);
    expect(count(w, B.DRAGON_EGG, X - 20, X + 20, top - 6, top + 20, -20, 20)).toBe(1);
  }, 60_000);
  it('never breaks a block itself', () => {
    const { w, p } = end();
    w.live(20);
    const before = new Map(w.cells);
    p.body.put(X + 6.5, top + 1, 6.5);
    w.live(1500);
    expect((w.sim.gates.fight.dragon!.wit as Dragon).last).toBe(true);
    expect([...w.cells].filter(([k, v]) => before.get(k) !== v)).toEqual([]);
  }, 60_000);
});
