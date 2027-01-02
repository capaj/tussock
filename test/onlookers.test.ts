import { describe, expect, it } from 'vitest';
import { ASTRIDE, EDGE, FAR, type Act } from '../src/entity/acts.ts';
import type { Motion } from '../src/entity/body.ts';
import { pack, stranger } from '../src/entity/look.ts';
import type { Mob } from '../src/entity/mobs.ts';
import { STEED, Steed } from '../src/entity/rides.ts';
import type { Mover } from '../src/game/physics.ts';
import { noInput, type Input } from '../src/game/player.ts';
import { EchoFlock, EchoMobs, EchoRides, EchoTethers, EchoThings } from '../src/net/echo.ts';
import { Link } from '../src/net/link.ts';
import type { Reserve } from '../src/net/reserve.ts';
import type { MobState, PersonState, Snapshot } from '../src/net/wire.ts';
import * as B from '../src/world/blocks.ts';
import { Play, Workshop } from './workshop.ts';

const Y = 11, FERN = 2;

/** Somebody looks on while Fern rides. Whatever the server says is put straight into the ears of their computer. */
function onlooker() {
  const g = Object.assign(new Play(10, B.TURF), { follow() {}, settled: false });
  const link = new (Link as unknown as new (...a: unknown[]) => Link)({ readyState: 3 }, { id: 1, people: [[1, 'Moss', pack(stranger(0))], [FERN, 'Fern', pack(stranger(1))]] }, new Map()), inside = link as unknown as { game: unknown; reserve: Reserve<Snapshot> };
  g.mobs = new EchoMobs(g, link); g.things = new EchoThings(g, link); g.rides = new EchoRides(g, link); g.tethers = new EchoTethers(g); g.flock = new EchoFlock(g);
  g.player.body.put(0.5, Y, 20.5);
  inside.game = g;
  return { g, link, hear: (s: Partial<Snapshot>) => { inside.reserve.put({ tick: g.tick, clock: 0, days: 0, sky: [0, 0], people: [], mobs: [], drops: [], falling: [], shots: [], rides: [], orbs: [], tethers: [], ...s }); }, tick: () => { g.tick++; link.step(); g.rides.tick(); } };
}
/** What the server says about a creature. */
const told = (m: Mob, o: Partial<MobState> = {}): MobState => {
  const b = m.body;
  return { id: m.id, kind: m.kind, x: b.x, y: b.y, z: b.z, vy: b.vy, yaw: m.yaw, headYaw: 0, headPitch: 0, stride: m.stride, gait: m.gait, graze: 0, strike: 0, swell: 0, grow: 0, dye: 255, seed: m.seed, gone: 0, dead: false, hurt: false, sheared: false, keen: false, aloft: !b.onGround, burning: false, saddled: m.saddled, sits: false, begs: false, mad: false, laden: false, packed: false, petted: false, naps: false, waits: false, poor: false, coat: 0, collar: 0, rider: 0, owner: FERN, life: 1, gift: m.gift, aim: 0, held: null, act: 'none', high: 0, ...o };
};
const person = (x: number, y: number, z: number, o: Partial<PersonState> = {}): PersonState => ({ id: FERN, x, y, z, vy: 0, yaw: 0, pitch: 0, walked: 0, pace: 0, eye: 1.62, swing: 0, draw: -1, eat: -1, health: 20, item: null, aside: null, gear: [null, null, null, null], sneaking: false, flying: false, grounded: true, climbing: false, swimming: false, dead: false, asleep: false, hurt: false, sprinting: false, burning: false, runed: false, runedLeft: false, swingsLeft: false, usesLeft: false, pets: false, sits: false, gliding: false, boosting: false, prone: false, surging: false, ride: 0, turn: 0, push: 0, side: 0, raft: 0, rx: 0, rz: 0, ...o });
/** How high it is drawn at a moment between two ticks. */
const height = (m: Mob, k: number) => m.body.py + (m.body.y - m.body.py) * k + m.sagPrev + (m.sag - m.sagPrev) * k;
const MOMENTS = [0, 0.25, 0.5, 0.75, 1];

describe('whoever looks on', () => {
  /** A meadow with a bank or a ditch every few steps. */
  const rough = (w: Workshop) => { for (let x = 6; x < 90; x++) for (let z = -3; z <= 3; z++) for (let h = 0; h < [1, 2, 3, 2, 1, 1, 0, 0][((x - 6) >> 1) & 7]!; h++) w.put(x, Y + h, z, B.TURF); };
  it('sees a ridden horse on the ground, up and down the hills and after its rider has got off', () => {
    const w = new Workshop(10, B.TURF), p = w.person(0.5, Y, 0.5), m = w.mobs.add('horse', 0.5, Y, 0.5), { g, hear, tick } = onlooker();
    rough(w); rough(g);
    m.owner = 'fern'; m.saddled = true; m.gift = [255, 128];
    expect(m.offer(null, p)).toBe(true);
    const shown: number[] = [], off: number[] = [];
    let steps = 0;
    w.live(130, (i) => {
      p.steer = { forward: i < 100 ? 1 : 0, strafe: 0, yaw: -Math.PI / 2 };
      if (i === 110) m.rider = null;
      if (Math.abs(m.body.y - m.body.py) > 0.2) steps++;
      hear({ mobs: [told(m, { rider: m.rider ? FERN : 0 })], people: [person(p.body.x, p.body.y - m.sag, p.body.z, m.rider ? { ride: STEED + m.id } : {})] });
      tick();
      const seen = g.mobs.list[0]!;
      for (const k of MOMENTS) shown.push(height(seen, k));
      if (i > 118) off.push(Math.abs(seen.sag), Math.abs(seen.sagPrev));
    });
    expect(m.body.x).toBeGreaterThan(30);
    expect(steps).toBeGreaterThan(20);
    expect(Math.max(...shown.slice(1).map((y, i) => Math.abs(y - shown[i]!)))).toBeLessThan(0.45); // no picture has it a metre below the last one
    expect(Math.max(...off)).toBeLessThan(0.01);
  });
  it('sees exactly the height its rider sees', () => {
    const w = new Workshop(10, B.TURF), p = w.person(0.5, Y, 0.5), m = w.mobs.add('horse', 0.5, Y, 0.5), { g, hear, tick } = onlooker();
    rough(w); rough(g);
    m.owner = 'fern'; m.saddled = true; m.gift = [255, 128];
    m.offer(null, p);
    let most = 0, steps = 0;
    w.live(90, (i) => {
      p.steer = { forward: 1, strafe: 0, yaw: -Math.PI / 2 };
      hear({ mobs: [told(m, { rider: FERN })], people: [person(p.body.x, p.body.y - m.sag, p.body.z, { ride: STEED + m.id })] });
      tick();
      if (i > 3) for (const k of MOMENTS) most = Math.max(most, Math.abs(height(g.mobs.list[0]!, k) - height(m, k)));
      if (Math.abs(m.body.y - m.body.py) > 0.2) steps++;
    });
    expect(steps).toBeGreaterThan(10);
    expect(most).toBeLessThan(1e-6);
  });
  it('sees a pegasus spread its wings, climb with its nose up and fold them again, just as its rider does', () => {
    const w = new Workshop(10, B.TURF), p = w.person(0.5, Y, 0.5), m = w.mobs.add('pegasus', 0.5, Y, 0.5), { g, hear, tick } = onlooker(), wide: number[] = [], tilt: number[] = [];
    m.owner = 'fern'; m.saddled = true;
    expect(m.offer(null, p)).toBe(true);
    let off = 0;
    w.live(330, (i) => {
      const up = i < 20 ? 0 : i < 110 ? 0.6 : -0.5;
      p.steer = { forward: 1, strafe: 0, yaw: -Math.PI / 2, ...(i > 20 && i < 30 ? { leap: 1 } : {}) };
      p.gaze = [Math.cos(up), Math.sin(up), 0];
      hear({ mobs: [told(m, { rider: FERN })], people: [person(p.body.x, p.body.y, p.body.z, { ride: STEED + m.id, grounded: m.body.onGround })] });
      tick();
      const { wings, tilt: t } = g.mobs.list[0]!;
      wide.push(wings!.open); tilt.push(t);
      if (i > 3) off = Math.max(off, Math.abs(wings!.open - m.wings!.open), Math.abs(t - m.tilt));
    });
    expect(off).toBeLessThan(1e-3);
    expect([wide[15]! < 0.02, wide[90]! > 0.95, wide.at(-1)! < 0.05]).toEqual([true, true, true]);
    expect([tilt[90]! < -0.25, Math.max(...tilt) > 0.1, Math.abs(tilt.at(-1)!) < 0.02]).toEqual([true, true, true]);
    expect(m.body.y).toBe(Y);
  });
  it('sees what people do just as it is: when it begins, what it was before, how far away it is and how high they sit', () => {
    const w = new Workshop(10, B.TURF), m = w.mobs.add('settler', 0.5, Y, 0.5), { g, hear, tick } = onlooker(), seen = new Set<string>();
    w.person(0.5, Y, 9.5);
    /** What they do from which tick on: act, things in their hands, how high the seat is, and how far away it is. */
    const day: [from: number, act: Act, held: string | null, high: number | null, far: number][] = [[0, 'none', null, null, 0], [10, 'cast', 'rod', null, 5], [30, 'fish', 'rod', null, 5], [70, 'reel', 'rod', null, 2], [74, 'boast', null, null, 0], [90, 'none', null, null, 0], [100, 'read', 'book', 0.47, 0], [140, 'none', null, null, 0], [150, 'fish', 'rod', EDGE, 3.5]];
    let off = 0;
    for (let i = 0; i < 200; i++) {
      const [, act, held, high, far] = day.findLast(([from]) => from <= i)!;
      Object.assign(m, { act, held, sits: high !== null, high: high ?? 0, swell: far / FAR });
      m.ask();
      g.tick = w.tick = i; // both count the same ticks, so that both look at the water at the same time
      hear({ mobs: [told(m, { act, held, sits: m.sits, high: m.high, swell: m.swell })] });
      tick();
      const a = m.motion(1, 5), b = g.mobs.list[0]!.motion(1, 5);
      seen.add(`${b.deeds?.at(-2)?.it ?? 'none'} to ${b.act}`);
      const what = (q: Motion) => [q.act, q.thing, q.held, q.deeds?.map((p) => [p.it, p.thing, p.sits]) ?? [], q.grips?.map((p) => p.it) ?? []], much = (q: Motion) => [q.into!, q.since!, q.sit, q.seat!, ...[...(q.deeds ?? []), ...(q.grips ?? [])].flatMap((p) => [p.into, p.since]), ...(q.deeds ?? []).flatMap((p) => [p.far * 0.5, p.level])];
      expect(what(b), `tick ${i}`).toEqual(what(a));
      much(a).forEach((v, j) => { off = Math.max(off, Math.abs(v - much(b)[j]!)); });
      expect(Math.abs(b.swell - m.swell)).toBeLessThan(0.01);
    }
    expect(off).toBeLessThan(0.01);
    expect([...seen]).toEqual(expect.arrayContaining(['none to cast', 'cast to fish', 'fish to reel', 'reel to boast', 'boast to none', 'none to read', 'read to none', 'none to fish']));
  });
  it('sees a mounted rider sit astride instead of crouching on the ground', () => {
    const w = new Workshop(10, B.TURF), ox = w.mobs.add('war_ox', 0.5, Y, 0.5), rider = w.mobs.add('bandit', 0.5, Y, 0.5), { g, hear, tick } = onlooker();
    rider.climb(ox);
    for (let i = 0; i < 20; i++) {
      rider.ask();
      hear({ mobs: [told(rider, { sits: rider.sits || !!rider.on, high: rider.on ? ASTRIDE : rider.high })] });
      tick();
    }
    expect(g.mobs.list[0]!.motion(1, 5).seat).toBe(ASTRIDE);
  });
  it('sees nobody and nothing take their last step twice when a report is late', () => {
    const w = new Workshop(10), m = w.mobs.add('drumlin', 0.5, Y, 0.5), { g, link, hear, tick } = onlooker(), ways: Record<string, number[]> = { creature: [], person: [], thing: [], grain: [], stone: [], arrow: [] };
    let n = 0;
    const say = () => { const x = ++n * 0.4; m.body.put(x, Y, 0.5); hear({ mobs: [told(m)], people: [person(x, Y, 4.5)], drops: [{ id: 1, x, y: Y, z: 9, key: 'dirt', n: 1, wear: 0, age: n, seed: 0, ready: false, lore: 0, by: 0 }], orbs: [{ id: 1, x, y: Y, z: 9, n: 1 }], falling: [{ id: 1, x, y: Y, z: 9, v: B.SAND }], shots: [{ id: 1, kind: 'arrow', x, y: Y, z: 9, vx: 0.4, vy: 0, vz: 0, stuck: false, keep: false, age: n, seed: 0 }] }); };
    for (const news of [1, 1, 1, 1, 0, 0, 1, 2, 1, 1, 0, 0, 0, 2, 1, 1, 1]) {
      for (let i = 0; i < news; i++) say();
      tick();
      const { drops: [d], orbs: [o], falling: [f], shots: [a] } = g.things, who = link.peers.all.get(FERN), c = g.mobs.list[0];
      if (!d || !o || !f || !a || !who || !c) continue;
      for (const k of MOMENTS) for (const [what, b] of [['creature', c.body], ['person', who.body], ['thing', d.m], ['grain', o.m], ['stone', f.m], ['arrow', a]] as [string, Pick<Mover, 'x' | 'px'>][]) ways[what]!.push(b.px + (b.x - b.px) * k);
    }
    for (const [what, l] of Object.entries(ways)) {
      expect(l.length, what).toBeGreaterThan(50);
      expect(Math.min(...l.slice(1).map((x, i) => x - l[i]!)), `${what} goes back`).toBeGreaterThan(-1e-9);
      expect(l.at(-1)! - l[0]!, what).toBeGreaterThan(3);
    }
  });
});

describe('whoever flies on a pegasus', () => {
  it('has it go where they look on their own computer, however late the server hears of that', () => {
    const { g, hear, tick } = onlooker(), m = new Workshop(10).mobs.add('pegasus', 0.5, Y, 0.5), me = g.player, way: [number, number, number][] = Array(20).fill([0.5, Y, 0.5]);
    let jolt = 0;
    m.saddled = true; m.gift = [255, 128];
    /** Presses keys for a while. The server is a whole second behind. */
    const press = (n: number, how: Partial<Input>) => {
      for (let i = 0; i < n; i++) {
        m.body.put(...way.shift()!);
        hear({ mobs: [told(m, { rider: 1, owner: 1 })] });
        me.tick({ ...noInput(), ...how }); tick();
        const { x, y, z, px, py, pz } = g.mobs.list[0]?.body ?? m.body;
        way.push([x, y, z]);
        jolt = Math.max(jolt, Math.hypot(x - px, y - py, z - pz));
      }
    };
    press(3, {});
    const { body: b, wings } = g.mobs.list[0]!;
    expect([g.mobs.list[0]!.rider === (me as unknown), me.ride instanceof Steed]).toEqual([true, true]);
    press(40, { jump: true });
    expect([b.y > Y + 9, wings!.open > 0.9]).toEqual([true, true]);
    me.yaw = -Math.PI / 2; me.pitch = 0.4;
    press(60, { forward: 1 });
    const { x, y, z } = b;
    press(20, { forward: 1 });
    expect(Math.atan2(b.y - y, b.x - x)).toBeCloseTo(0.4, 1);
    expect([b.x - x > 12, Math.abs(b.z - z) < 0.05]).toEqual([true, true]);
    press(30, { sneak: true });
    expect([b.y < y + 4, me.ride instanceof Steed]).toEqual([true, true]); // that key does not throw anybody off up there
    expect(jolt).toBeLessThan(1); // it was never put back to where the server had last heard of it
  });
});

describe('whoever gets off a horse', () => {
  it('leaves it where they were, although the server hears of that a little later', () => {
    const { g, hear, tick } = onlooker(), m = new Workshop(10).mobs.add('horse', 0.5, Y, 0.5), at: number[] = [], sent: unknown[] = [];
    m.saddled = true;
    const say = (x: number, rider: number) => { m.body.put(x, Y, 0.5); hear({ mobs: [told(m, { rider, owner: 1 })] }); };
    say(0.5, 1); say(0.5, 1); tick();
    const mine = g.mobs.list[0]!, me = g.player as unknown as { ride: unknown };
    expect([mine.rider === (g.player as unknown), mine.guided]).toEqual([true, true]);
    mine.body.put(5.5, Y, 0.5); mine.body.px = 4.9; // that is how far this computer has taken it by now
    g.rides.alight(g.player as never);
    me.ride = null;
    // reports from before the server knew are still on their way, and then the one in which it stands there without a rider
    for (const [x, rider] of [[3.7, 1], [4.3, 1], [4.9, 1], [5.5, 0], [5.5, 0]] as const) { say(x, rider); tick(); for (const k of MOMENTS) at.push(mine.body.px + (mine.body.x - mine.body.px) * k); }
    expect(new Set(at)).toEqual(new Set([5.5]));
    expect([mine.rider, sent.length]).toEqual([null, 0]);
  });
});
