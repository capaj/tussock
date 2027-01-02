import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { angleDelta } from '../src/core/math.ts';
import { ACTS, EDGE, actNo, actOf, type Act } from '../src/entity/acts.ts';
import { SITS } from '../src/entity/berth.ts';
import { CLIPS } from '../src/entity/bodies/clips.ts';
import type { Errand, Steps } from '../src/entity/errands.ts';
import { ALL } from '../src/entity/errands/all.ts';
import type { Mob } from '../src/entity/mobs.ts';
import type { Citizen } from '../src/entity/wits/citizen.ts';
import type { Settler } from '../src/entity/wits/folk.ts';
import { CITIZEN_PROP, CITIZEN_ROLES, WARDEN_PROP } from '../src/game/citizen_trades.ts';
import { seatAt } from '../src/game/furnish.ts';
import { ITEMS } from '../src/game/items.ts';
import { free } from '../src/game/physics.ts';
import type { Fx, Noises } from '../src/game/stage.ts';
import { Movers } from '../src/render/movers.ts';
import type { FrameInfo } from '../src/render/engine.ts';
import type { FurRenderer } from '../src/render/fur.ts';
import type { Wings } from '../src/render/wings.ts';
import * as B from '../src/world/blocks.ts';
import { ID, PIECE } from '../src/world/furniture.ts';
import { Workshop } from './workshop.ts';

const Y = 11, mind = (m: Mob) => m.wit as Settler;
/** A meadow in the morning. Nobody comes by who was not asked to, and whoever looks on is far enough away to be left alone. */
const meadow = () => { const g = new Workshop(Y - 1, B.TURF); (g.mobs.comers as unknown as { tick: unknown }).tick = () => {}; g.clock = 3000; return { g, p: g.person(24.5, Y, 24.5) }; };
/** Somebody who lives there. */
const settler = (g: Workshop, x: number, z: number, young = false) => { const m = g.mobs.add('settler', x + 0.5, Y, z + 0.5, young, 3); mind(m).home = [x, Y, z]; if (young) m.grow = 9000; return m; };
const errand = (run: Errand['run']): Errand => ({ name: 'try', on: 'day', urge: () => 1, run });
/** Lives on until they are done with it, or for so many ticks at most. */
const until = (g: Workshop, done: () => boolean, most = 2000, each?: () => void) => { let n = 0; while (!done() && n++ < most) g.live(1, each); return n; };
const over = (m: Mob) => () => mind(m).doing === null;
/** Looks around until they know the land. */
const learn = (g: Workshop, m: Mob) => { for (let i = 0; i < 60; i++) { g.tick++; if (g.mobs.haunts.look(mind(m).home!)) return; } throw new Error('there is no end to it'); };
/** The meadow as a piece of land that can be looked at, with everything that was put there. */
const plain = () => { const s = meadow(); Object.assign(s.g.world, { chunk: () => ({ changes: s.g.cells.size }) }); return s; };
const nothing = (m: Mob, g: Workshop) => [m.act, m.held, m.begs, mind(m).doing, mind(m).perch?.leaves ?? true, [...g.mobs.haunts.taken.values()].includes(mind(m))];
const NOTHING = ['none', null, false, null, true, false];

describe('an errand', () => {
  it('goes from one thing to the next, and nothing of it is left in the end', () => {
    const { g } = meadow(), m = settler(g, 0, 0), seen: string[] = [];
    mind(m).begin(errand(function* (d) {
      d.take('iron_axe');
      if (!(yield* d.go([5, Y, 2], 0.3)) || !d.claim([6, Y, 2])) return;
      yield* d.act('chop', 60, { to: [6, Y, 2], far: 2 });
      yield* d.act('stoop', 20, { with: null });
      d.take(null, 'tote');
      yield* d.go([1, Y, 4], 0.3);
      d.drop();
      yield* d.wait(20);
    }));
    let chops = 0, off = 0;
    until(g, over(m), 2000, () => {
      if (!mind(m).doing) return;
      const s = `${m.act} ${m.held} ${g.mobs.haunts.taken.size} ${(m.swell * 8).toFixed(0)}`;
      if (seen.at(-1) !== s) seen.push(s);
      if (m.act === 'chop') { chops++; off = Math.max(off, m.near({ x: 5.5, y: Y, z: 2.5 }), Math.abs(angleDelta(m.yaw, Math.atan2(6.5 - m.body.x, 2.5 - m.body.z)))); }
    });
    expect(seen).toEqual(['none iron_axe 0 0', 'none iron_axe 1 0', 'chop iron_axe 1 2', 'stoop null 1 0', 'tote null 1 0', 'none null 1 0']);
    expect([chops, off < 0.35]).toEqual([60, true]);
    expect([...nothing(m, g), m.swell]).toEqual([...NOTHING, 0]);
  });
  it('is dropped as soon as something else matters, and with it everything that belongs to it', () => {
    const trouble: Record<string, (g: Workshop, m: Mob, p: ReturnType<Workshop['person']>) => void> = {
      'somebody dead comes up': (g, m) => { g.mobs.add('zombie', m.body.x + 4, Y, m.body.z); },
      'the bell is rung': (_g, m) => { mind(m).hide(400); },
      'night falls': (g) => { g.clock = 13600; },
      'somebody has bread': (_g, m, p) => { p.holding = 'bread'; p.body.put(m.body.x + 5, Y, m.body.z); },
      'somebody beats them': (_g, m, p) => { p.body.put(m.body.x + 1, Y, m.body.z); m.hurt(1, p, [p.body.x, p.body.z], 1); },
      'somebody dead has almost got them': (g, m) => { const z = g.mobs.add('skeleton', m.body.x + 1, Y, m.body.z); m.hurt(400, z, [z.body.x, z.body.z], 1); },
      'a bandit has almost got them': (g, m) => { const z = g.mobs.add('bandit', m.body.x + 1, Y, m.body.z); m.hurt(400, z, [z.body.x, z.body.z], 1); },
      'somebody takes their life': (_g, m, p) => { p.body.put(m.body.x + 1, Y, m.body.z); m.hurt(400, p, [p.body.x, p.body.z], 1); },
      'somebody else wants a word': (g, m) => { const q = settler(g, 3, 3); (mind(q) as unknown as { pal: Mob; plan: string; left: number }).pal = m; Object.assign(mind(q), { plan: 'visit', left: 400 }); },
    };
    for (const [what, happens] of Object.entries(trouble)) for (const sitting of [false, true]) {
      const { g, p } = meadow(), m = settler(g, 0, 0);
      let ended = 0;
      mind(m).begin(errand(function* (d) { try { d.claim([1, Y, 1]); if (sitting) yield* d.down(0.5); yield* d.act('fish', 1e5, { with: 'rod', far: 3 }); } finally { ended++; } }));
      g.live(40);
      expect([what, m.act, m.held, m.sits, g.mobs.haunts.taken.size]).toEqual([what, 'fish', 'rod', sitting, 1]);
      happens(g, m, p);
      until(g, () => mind(m).doing !== 'try', 90);
      expect([what, ended, g.mobs.haunts.taken.size, m.act === 'fish', m.held]).toEqual([what, 1, 0, false, null]);
      g.live(20);
      expect([what, m.dead || mind(m).perch === null, m.act === 'fish', ended]).toEqual([what, true, false, 1]);
    }
  });
  it('waits while somebody trades with them, and whoever carries something goes on carrying it', () => {
    for (const how of ['tote', 'fish'] as const) {
      const { g, p } = meadow(), m = settler(g, 0, 0);
      let steps = 0;
      mind(m).begin(errand(function* (d) { d.take(how === 'fish' ? 'rod' : null, how); for (let i = 0; i < 60; i++) { steps++; yield 0; } }));
      g.live(10);
      expect([how, m.act, steps]).toEqual([how, how, 10]);
      p.body.put(2.5, Y, 1.5);
      expect(m.offer(null, p)).toBe(true);
      g.live(40);
      expect([how, m.act, m.begs, steps, mind(m).doing]).toEqual([how, how === 'tote' ? 'tote' : 'none', true, 10, 'try']);
      p.body.put(24.5, Y, 24.5);
      until(g, over(m));
      expect([how, steps]).toEqual([how, 60]);
    }
  });
  it('comes to an end whatever they do, even if whoever made it up has forgotten about that', () => {
    const { g } = meadow(), m = settler(g, 0, 0);
    mind(m).begin(errand(function* () { for (;;) yield 0; }));
    expect(until(g, over(m), 5000)).toBeLessThan(3700);
    expect(nothing(m, g)).toEqual(NOTHING);
  });
  it('can be told to stop in the middle of a step without falling over', () => {
    const { g } = meadow(), m = settler(g, 0, 0);
    mind(m).begin(errand(function* (d) { d.take('book'); yield 0; mind(d.m).stop(); yield 0; d.take('bread'); for (;;) yield 0; }));
    g.live(4);
    expect(nothing(m, g)).toEqual(NOTHING);
  });
  it('is shared by those who were asked to join, and over for all of them as soon as one of them has enough', () => {
    for (const first of [0, 1]) {
      const { g } = meadow(), a = settler(g, 0, 0), b = settler(g, 3, 0), c = settler(g, 0, 3, true);
      let asked = false;
      const part = function* (): Steps { yield* mind(b).doer.act('catch', 1e5); };
      mind(a).begin(errand(function* (d) {
        expect(d.pal(16)).toBe(b); // children are for children
        const party = d.party();
        d.ask(b, party, part);
        asked = true;
        yield* d.act('throw', 1e5, { with: 'snowball' });
      }));
      g.live(30);
      expect([asked, a.act, a.held, b.act, b.held, c.act, mind(b).idles]).toEqual([true, 'throw', 'snowball', 'catch', null, 'none', false]);
      mind([a, b][first]!).hide(200);
      g.live(3);
      for (const m of [a, b]) expect([first, ...nothing(m, g).slice(0, 2), mind(m).doing === 'try']).toEqual([first, 'none', null, false]);
    }
  });
  it('is not chosen again right away, and in the rain only if it is meant for that', () => {
    const { g } = plain(), m = settler(g, 0, 0), w = mind(m) as unknown as { choose(on: string): Errand | null };
    for (let x = -3; x < 4; x++) g.put(x, Y, 8, B.FLOWER);
    learn(g, m);
    const names = (on: string) => new Set(Array.from({ length: 300 }, () => w.choose(on)?.name ?? 'nothing'));
    const dry = names('day');
    expect(dry.size).toBeGreaterThan(3);
    const some = [...dry].find((n) => n !== 'nothing')!;
    mind(m).begin({ ...errand(function* () { yield 0; }), name: some });
    g.live(3);
    expect(names('day').has(some)).toBe(false);
    Object.assign(g.skies, { at: () => 1, over: () => 1 });
    for (const n of names('day')) if (n !== 'nothing') expect([n, ALL.find((e) => e.name === n)!.wet]).toEqual([n, true]);
  });
});

describe('the places where there is something to do', () => {
  const around = (s: ReturnType<typeof plain>) => { const m = settler(s.g, 0, 0); learn(s.g, m); return { m, h: s.g.mobs.haunts, on: (k: Parameters<typeof s.g.mobs.haunts.near>[0]) => s.g.mobs.haunts.near(k, [0, Y, 0], 40).map((q) => q.on.join()).sort() }; };
  const tree = (g: Workshop, x: number, z: number, leaves = true) => { for (let i = 0; i < 5; i++) g.put(x, Y + i, z, B.OAK_LOG); if (leaves) { g.put(x, Y + 5, z, B.OAK_LEAVES); g.put(x + 1, Y + 4, z, B.OAK_LEAVES); } };
  const pool = (g: Workshop, x0: number, z0: number, w: number, d: number, y = Y - 1) => { for (let x = x0; x < x0 + w; x++) for (let z = z0; z < z0 + d; z++) { g.put(x, y, z, B.WATER); g.put(x, y - 1, z, B.DIRT); } };
  it('are living trees but no posts, ponds but no ditches, wells one can reach into, and bales on the ground', () => {
    const s = plain(), { g } = s;
    tree(g, 8, 0); tree(g, -8, 0, false);
    pool(g, 0, 10, 5, 4); pool(g, -12, -12, 9, 1);
    for (let x = 14; x < 17; x++) for (let z = 14; z < 17; z++) g.put(x, Y, z, x === 15 && z === 15 ? B.WATER : B.RUBBLE);
    g.put(3, Y, -6, B.THATCH); g.put(5, Y, -6, B.OAK_PLANKS); g.put(5, Y + 1, -6, B.THATCH);
    const { on, h } = around(s);
    expect(on('trunk')).toEqual([`8,${Y},0`]);
    expect(on('shore').length).toBeGreaterThan(5);
    expect(on('shore').every((q) => Number(q.split(',')[2]) >= 10)).toBe(true);
    expect(on('well')).toEqual([`15,${Y},15`]);
    expect(on('hay')).toEqual([`3,${Y},-6`]);
    for (const q of h.near('shore', [0, Y, 0], 40)) { const [x, y, z] = q.at!; expect([g.id(x, y, z), g.id(x, y - 1, z), Math.abs(x - q.on[0]) + Math.abs(z - q.on[2])]).toEqual([0, B.TURF, 1]); }
    expect([h.has('trunk', [0, Y, 0], 9), h.has('trunk', [0, Y, 0], 7)]).toEqual([true, false]);
  });
  it('belong to one of them at a time, and are forgotten once they are gone', () => {
    const s = plain(), { g } = s;
    g.put(6, Y, 0, B.FLOWER);
    const { m } = around(s), q = settler(g, 1, 1), a = mind(m).doer, b = mind(q).doer, p = a.find('flower')!;
    expect(p.on).toEqual([6, Y, 0]);
    expect([b.find('flower'), b.claim([6, Y, 0]), a.claim([6, Y, 0])]).toEqual([null, false, true]);
    a.let();
    expect(b.find('flower')!.on).toEqual([6, Y, 0]);
    b.let();
    g.cells.set(`6,${Y},0`, 0);
    expect([a.has('flower'), a.find('flower')]).toEqual([true, null]); // one sees on the spot that it is not there any more
  });
  it('are looked for once per piece of land, one of them in a tick, however high and low the houses are', () => {
    const s = plain(), { g } = s, h = g.mobs.haunts, all = vi.spyOn(h as unknown as { survey: () => unknown }, 'survey').mock.calls;
    for (let i = 0; i < 400; i++) { g.tick++; h.look([0, Y, 0]); h.look([0, Y + 9, 0]); h.look([0, Y - 5, 0]); }
    const n = all.length;
    expect(n).toBeGreaterThan(3);
    for (let i = 0; i < 400; i++) { g.tick++; h.look([0, Y, 0]); h.look([0, Y + 9, 0]); h.look([0, Y - 5, 0]); }
    expect(all.length).toBe(n);
  });
  it('and nobody runs up against a place again that cannot be reached', () => {
    const s = plain(), { g } = s;
    for (let x = 5; x < 10; x++) for (let z = -2; z < 3; z++) for (let y = 0; y < 3; y++) if (x === 5 || x === 9 || z === -2 || z === 2) g.put(x, Y + y, z, B.RUBBLE);
    g.put(7, Y, 0, B.FLOWER);
    const { m } = around(s);
    let there: boolean | null = null;
    mind(m).begin(errand(function* (d) { const p = d.find('flower')!; there = yield* d.to(p); }));
    until(g, over(m), 1500);
    expect([there, mind(m).doer.find('flower')]).toEqual([false, null]);
  });
});

describe('whoever sits down', () => {
  const bench = (facing = 0) => { const s = plain(); s.g.put(5, Y, 5, ID.bench!, facing); return s; };
  it('does so on every kind of chair, as high as that is, looks the right way, and gets up where there is room', () => {
    let kinds = 0;
    for (const [id, p] of PIECE.entries()) if (p?.seat && p.group === 'seats' && !p.seat.far) for (const facing of [0, 1, 2, 3]) {
      const { g } = plain(), m = settler(g, 0, 0);
      g.put(5, Y, 5, id, p.bits.facing === undefined ? 0 : facing);
      const s = seatAt(g.get, 5, Y, 5)!;
      let sat = false;
      mind(m).begin(errand(function* (d) { sat = yield* d.sit({ on: [5, Y, 5] }); yield* d.act('read', 30, { with: 'book' }); yield* d.up(); yield* d.wait(40); }));
      until(g, () => m.act === 'read', 600);
      g.live(8);
      expect([p.key, sat, m.sits, Math.abs(m.high - (s.y - Y)) < 1e-9, Math.hypot(m.body.x - s.x, m.body.z - s.z) < 1e-6, m.body.y === Y]).toEqual([p.key, true, true, true, true, true]);
      if (s.turn !== null) expect([p.key, facing, Math.abs(angleDelta(m.yaw, s.turn)) < 0.02]).toEqual([p.key, facing, true]);
      until(g, () => !m.sits && !mind(m).perch, 200);
      expect([p.key, m.high < 0.01 || !m.sits, Math.floor(m.body.x) === 5 && Math.floor(m.body.z) === 5, g.id(Math.floor(m.body.x), Y, Math.floor(m.body.z))]).toEqual([p.key, true, false, 0]);
      kinds++;
    }
    expect(kinds).toBeGreaterThan(16);
  });
  it('has the seat to themselves, and leaves it when it is gone or somebody else sits down on it', () => {
    for (const how of ['nobody', 'gone', 'person'] as const) {
      const { g, p } = bench(), a = settler(g, 0, 0), b = settler(g, 2, 0);
      mind(a).begin(errand(function* (d) { d.claim([5, Y, 5]); if (yield* d.sit({ on: [5, Y, 5] })) yield* d.act('knit', 1e5); }));
      until(g, () => a.act === 'knit', 600);
      let other: boolean | null = null;
      mind(b).begin(errand(function* (d) { other = yield* d.sit({ on: [5, Y, 5] }); }));
      until(g, over(b), 600);
      expect([how, other, mind(b).perch, a.sits]).toEqual([how, false, null, true]);
      if (how === 'gone') g.world.set(5, Y, 5, 0);
      if (how === 'person') { const s = seatAt(g.get, 5, Y, 5)!; p.body.put(s.x, Y, s.z); }
      g.live(40);
      expect([how, a.sits, !!mind(a).perch]).toEqual([how, how === 'nobody', how === 'nobody']);
      if (how !== 'nobody') expect(a.near({ x: 5.5, y: Y, z: 5.5 })).toBeGreaterThan(0.6);
    }
  });
  it('is on their feet again quickly when there is danger, and never stuck in the chair', () => {
    const { g } = bench(), m = settler(g, 0, 0);
    mind(m).begin(errand(function* (d) { if (yield* d.sit({ on: [5, Y, 5] })) yield* d.act('doze', 1e5); }));
    until(g, () => m.act === 'doze', 600);
    g.mobs.add('zombie', 5.5, Y, 11.5);
    expect(until(g, () => !mind(m).perch, 60)).toBeLessThan(30);
    g.live(40);
    expect([m.sits, Math.floor(m.body.x) === 5 && Math.floor(m.body.z) === 5]).toEqual([false, false]);
  });
  it('wakes up beside the chair when the world was put away meanwhile', () => {
    for (const facing of [0, 1, 2, 3]) {
      const { g } = bench(facing), m = settler(g, 0, 0);
      mind(m).begin(errand(function* (d) { if (yield* d.sit({ on: [5, Y, 5] })) yield* d.act('doze', 1e5); }));
      until(g, () => m.act === 'doze', 600);
      const s = JSON.parse(JSON.stringify(m.save()));
      g.mobs.remove([m]);
      const back = g.mobs.wake(s)!;
      g.live(3);
      expect([back.sits, back.act, back.high, Math.floor(back.body.x) === 5 && Math.floor(back.body.z) === 5]).toEqual([false, 'none', 0, false]);
      let walks: boolean | null = null;
      mind(back).begin(errand(function* (d) { walks = yield* d.go([0, Y, 0]); }));
      until(g, over(back), 600);
      expect([facing, walks]).toEqual([facing, true]);
    }
  });
  it('sits on the ground, or on a bank with the legs over the edge', () => {
    const { g } = plain(), m = settler(g, 0, 0), high: number[] = [];
    mind(m).begin(errand(function* (d) { yield* d.down(1); yield* d.act('lounge', 30); yield* d.up(); yield* d.wait(30); yield* d.dangle([1, 0]); yield* d.act('fish', 30, { with: 'rod' }); }));
    until(g, over(m), 600, () => { if (m.sits && m.act !== 'none' && high.at(-1) !== m.high) high.push(m.high); });
    expect(high).toEqual([0, EDGE]);
  });
  it('takes up room on the ground that others respect', () => {
    expect(SITS.settler![0]).toBeGreaterThan(0.6);
  });
});

describe('animals that somebody looks after', () => {
  it('wait for them, keep still as long as it takes, and go their own ways afterwards', () => {
    for (const kind of ['shagbrow', 'horse', 'drumlin', 'pig', 'camel'] as const) {
      const { g } = plain(), m = settler(g, 0, 0), q = g.mobs.add(kind, 7.5, Y, 2.5), at: [number, number][] = [];
      let side: { x: number; z: number } | null = null, off = 9;
      mind(m).begin(errand(function* (d) {
        expect(d.animal(new Set([kind]))).toBe(q);
        side = yield* d.flank(q);
        if (!side) return;
        off = Math.abs(Math.abs((m.body.x - q.body.x) * Math.cos(q.yaw) - (m.body.z - q.body.z) * Math.sin(q.yaw)) - q.body.w / 2 - 0.34);
        yield* d.act('groom', 200, { to: side, keeps: q, strokes: true });
      }));
      until(g, over(m), 2500, () => { if (m.act === 'groom') at.push([q.body.x, q.body.z]); });
      expect([kind, side !== null, off < 0.08, at.length]).toEqual([kind, true, true, 200]);
      expect([kind, Math.hypot(at.at(-1)![0] - at[0]![0], at.at(-1)![1] - at[0]![1]) < 0.02]).toEqual([kind, true]);
      const { x, z } = q.body;
      until(g, () => q.near({ x, y: Y, z }) > 1, 4000);
      expect([kind, q.near({ x, y: Y, z }) > 1, q.hp === q.full, q.owner]).toEqual([kind, true, true, null]);
    }
  });
  it('do not wait for anybody while they are afraid, ridden or angry', () => {
    const { g, p } = plain(), q = g.mobs.add('horse', 3.5, Y, 2.5), d = mind(settler(g, 0, 0)).doer;
    q.scare(0, 0, 100);
    d.hold(q);
    expect([q.tended, d.animal(new Set(['horse']))]).toEqual([0, null]);
    q.fear = 0; q.rider = p;
    d.hold(q);
    expect([q.tended, d.animal(new Set(['horse']))]).toEqual([0, null]);
  });
});

describe('people from the village greet', () => {
  it('whoever comes by, once, unless they have their hands full', () => {
    for (const kind of ['settler', 'pedlar', 'citizen'] as const) {
      const { g, p } = plain(), m = g.mobs.add(kind, 0.5, Y, 0.5, false, 3), faces: boolean[] = [];
      if (kind === 'settler') { mind(m).home = [0, Y, 0]; Object.assign(mind(m), { left: 1e5 }); } else if (kind === 'citizen') (m.wit as unknown as Citizen).home = [0, Y, 0];
      g.live(20);
      let waves = 0;
      const look = () => { p.body.put(m.body.x + 3.5, Y, m.body.z); if (m.act === 'wave') { waves++; if (waves > 15) faces.push(Math.abs(angleDelta(m.yaw, Math.atan2(p.body.x - m.body.x, p.body.z - m.body.z))) < 0.3); } };
      g.live(200, look);
      expect([kind, waves > 25, waves < 40, faces.length > 5 && faces.every(Boolean)]).toEqual([kind, true, true, true]);
      waves = 0;
      g.live(600, look);
      expect([kind, waves]).toEqual([kind, 0]);
    }
    const { g, p } = plain(), m = settler(g, 0, 0);
    Object.assign(mind(m), { left: 1e5 });
    m.held = 'iron_axe';
    let waves = 0;
    g.live(100, () => { p.body.put(m.body.x + 3.5, Y, m.body.z); m.held = 'iron_axe'; if (m.act === 'wave') waves++; });
    expect(waves).toBe(0);
  });
});

describe('whoever waits for customers', () => {
  /** What they do and have in their hands meanwhile, and for how many ticks. */
  const watch = (g: Workshop, m: Mob, ticks: number, each?: (i: number) => void) => { const seen = new Map<string, number>(); for (let i = 0; i < ticks; i++) { each?.(i); g.live(1); if (!m.walking) { const k = `${m.act} ${m.held}`; seen.set(k, (seen.get(k) ?? 0) + 1); } } return seen; };
  it('holds up what there is to buy if they are a pedlar, does something else in between, and has empty hands when night falls', () => {
    const { g } = meadow(), m = g.mobs.add('pedlar', 0.5, Y, 0.5, false, 1, 0.4), goods = new Set(m.wit!.wares!.map((t) => t.get.key)), seen = watch(g, m, 9000), acts = new Set([...seen.keys()].map((k) => k.split(' ')[0]!));
    for (const [k] of seen) { const [act, held] = k.split(' ') as [string, string]; expect([k, act === 'hawk' ? goods.has(held) : held === 'null']).toEqual([k, true]); }
    expect([...seen.keys()].filter((k) => k.startsWith('hawk')).length).toBeGreaterThan(1);
    expect([...acts]).toEqual(expect.arrayContaining(['none', 'hawk', 'peer', 'stretch', 'think']));
    g.clock = 15000;
    g.live(300);
    expect([m.act, m.held, m.sits]).toEqual(['none', null, true]);
  });
  it('lets go of that as soon as somebody wants to buy something, and shows what was sold', () => {
    const { g, p } = meadow(), m = g.mobs.add('pedlar', 0.5, Y, 0.5, false, 1, 0.4);
    for (let i = 0; i < 9000 && m.act !== 'hawk'; i++) g.live(1);
    expect(m.act).toBe('hawk');
    p.body.put(m.body.x + 2, Y, m.body.z);
    expect(m.offer(null, p)).toBe(true);
    g.live(3);
    expect([m.act, m.begs]).toEqual(['none', true]);
    const i = m.wit!.wares!.findIndex((t) => !t.rank);
    expect(m.wit!.deal(i, p)).toBe(1);
    g.live(20);
    expect(m.held).toBe(m.wit!.wares![i]!.get.key);
    g.live(60);
    expect(m.held).toBe(null);
  });
  it('does what goes with their role if they live in the city, and holds what they are known for otherwise', () => {
    for (const [coat, role] of CITIZEN_ROLES.entries()) for (const warden of role === 'teacher' ? [false, true] : [false]) {
      const { g } = meadow(), m = g.mobs.add('citizen', 0.5, Y, 0.5, false, coat), own = warden ? WARDEN_PROP : CITIZEN_PROP[coat] ?? null;
      m.poor = warden;
      (m.wit as unknown as Citizen).home = [0, Y, 0];
      const seen = watch(g, m, 5000, (i) => { if (i % 50 === 0) Object.assign(m.wit as object, { plan: 'post', left: 1e5 }); }), acts = [...seen.keys()].filter((k) => !k.startsWith('none'));
      expect([role, warden, acts.length > 1]).toEqual([role, warden, true]);
      expect([role, (seen.get(`none ${own}`) ?? 0) > 1000]).toEqual([role, true]);
      for (const k of acts) { const [act, held] = k.split(' ') as [Act, string]; expect([role, act, held === 'null' || ITEMS.has(held)]).toEqual([role, act, true]); }
    }
  });
});

describe('what people do', () => {
  it('travels as a number, and all numbers mean something', () => {
    expect(new Set(ACTS).size).toBe(ACTS.length);
    expect(ACTS.length).toBeLessThan(256);
    for (const a of ACTS) expect(actOf(actNo(a))).toBe(a);
    expect(actOf(255)).toBe('none');
  });
  it('is heard once for every time it is seen, however many pictures there are in a second', () => {
    const chop = CLIPS.chop!, per = chop.cues!.length, heard: number[] = [];
    for (const rate of [24, 60, 144, 240]) {
      const { g, p } = meadow(), m = settler(g, 0, 0), eye = new THREE.Vector3(0.5, Y + 1.6, 5);
      p.body.put(0.5, Y, 7.5);
      mind(m).begin(errand(function* (d) { yield* d.act('chop', 1e5, { with: 'iron_axe', to: [0, Y, 1] }); }));
      const calls: string[] = [], audio = new Proxy({}, { get: (_t, k) => (name: string) => { if (k !== 'step') calls.push(`${String(k)} ${name}`); } }) as Noises, fx = new Proxy({}, { get: () => () => {} }) as Fx;
      const movers = new Movers(), fur = { movers, eye, mirrored: false, matters: () => true, add: () => {} } as unknown as FurRenderer, wings = { add: () => {} } as unknown as Wings;
      g.live(40);
      for (let t = 0, ticks = 0; t < 12; t += 1 / rate) {
        while (ticks < t * 20) { g.live(1); ticks++; }
        movers.begin(eye);
        g.mobs.draw({ dt: 1 / rate, now: 100 + t, eye, origin: new THREE.Vector3(), look: new THREE.Vector3(0, 0, -1), planes: new Float64Array(24), mirrors: [] } as unknown as FrameInfo, fur, wings, 1 - (ticks - t * 20), fx, audio);
      }
      heard.push(calls.length);
    }
    const rounds = 12 / chop.round!;
    for (const n of heard) { expect(n).toBeGreaterThan(rounds * 0.5); expect(Math.abs(n - heard[1]!)).toBeLessThanOrEqual(per + 1); }
  });
  it('is still heard when the player looks away, and early one-shot cues are not dropped', () => {
    const { g, p } = meadow(), m = settler(g, 0, 0), eye = new THREE.Vector3(0.5, Y + 1.6, 5);
    p.body.put(0.5, Y, 7.5);
    mind(m).begin(errand(function* (d) { yield* d.act('chop', 120, { with: 'iron_axe', to: [0, Y, 1] }); yield* d.act('reel', 46, { with: 'raw_trout', far: 3, to: [0, Y, 1] }); }));
    const calls: string[] = [], audio = new Proxy({}, { get: (_t, k) => (name: string) => { if (k !== 'step') calls.push(`${String(k)} ${name}`); } }) as Noises, fx = new Proxy({}, { get: () => () => {} }) as Fx;
    const movers = new Movers(), fur = { movers, eye, mirrored: false, matters: () => false, add: () => {} } as unknown as FurRenderer, wings = { add: () => {} } as unknown as Wings;
    for (let t = 0, ticks = 0; t < 8.5; t += 1 / 60) {
      while (ticks < t * 20) { g.live(1); ticks++; }
      movers.begin(eye);
      g.mobs.draw({ dt: 1 / 60, now: 100 + t, eye, origin: new THREE.Vector3(), look: new THREE.Vector3(0, 0, 1), planes: new Float64Array(24), mirrors: [] } as unknown as FrameInfo, fur, wings, 1 - (ticks - t * 20), fx, audio);
    }
    expect(calls.some((c) => c.includes('wood'))).toBe(true);
    expect(calls.filter((c) => c === 'play reel').length).toBe(2);
  });
  it('gets up when a chair is turned under them, steps onto a free side if blocked, and gives back claimed places on leave', () => {
    const { g } = meadow(), m = settler(g, 0, 2);
    g.put(0, Y, 0, ID.chair!, 0);
    learn(g, m);
    mind(m).begin(errand(function* (d) { const p = d.find('seat', 8); if (p && (yield* d.sit(p))) yield* d.wait(500); }));
    until(g, () => m.sits && mind(m).perch?.on === 1, 300);
    expect(m.sits).toBe(true);
    // block where they got on from, and turn the chair a quarter
    const from = mind(m).perch!.from;
    g.put(Math.floor(from[0]), Y, Math.floor(from[2]), B.CRATE);
    g.put(0, Y, 0, ID.chair!, 1);
    until(g, () => !mind(m).perch, 200);
    expect([m.sits, free(g.get, m.body.x, m.body.y, m.body.z, m.body.w, m.body.h)]).toEqual([false, true]);
    // removing a mob clears its claimed places from haunts
    g.put(4, Y, 4, B.FLOWER);
    learn(g, m);
    expect(mind(m).doer.claim([4, Y, 4])).toBe(true);
    expect(g.mobs.haunts.taken.size).toBeGreaterThan(0);
    g.mobs.remove([m]);
    expect(g.mobs.haunts.taken.size).toBe(0);
  });
});
