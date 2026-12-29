import { describe, expect, it } from 'vitest';
import type { Mob } from '../src/entity/mobs.ts';
import { SPECIES, type MobKey } from '../src/entity/species.ts';
import { free } from '../src/game/physics.ts';
import * as B from '../src/world/blocks.ts';
import { noInput } from '../src/game/player.ts';
import { Play, Workshop, type Dummy } from './workshop.ts';

const Y = 11, OPEN = 4, UPPER = 8, NIGHT = 18000;
const door = (g: Workshop, x: number, z: number, s: number, y = Y) => { g.put(x, y, z, B.DOOR, s); g.put(x, y + 1, z, B.DOOR, s | UPPER); };
/** A house of so many cells with a flat roof, and its door in the middle of the side towards +z. */
const house = (g: Workshop, s: number, w = 7, d = 7) => {
  for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) for (let y = Y; y < Y + 4; y++) if (x === 0 || x === w - 1 || z === 0 || z === d - 1 || y === Y + 3) g.put(x, y, z, B.STONE);
  door(g, w >> 1, d - 1, s);
};
const indoors = (m: Mob, w = 7, d = 7) => { const b = m.body, y = b.y + b.h / 2; return b.x > 0.9 && b.x < w - 0.9 && b.z > 0.9 && b.z < d - 1.2 && y > Y - 0.1 && y < Y + 3; };
/** A wall nobody can go around, along x or along z, right at the origin. */
const wall = (g: Workshop, alongX = true) => { for (let i = -30; i <= 30; i++) for (let y = Y; y < Y + 4; y++) g.put(alongX ? i : 0, y, alongX ? 0 : i, B.STONE); };
/** Sends a creature somewhere, whatever it would rather do. Returns the ticks it takes, or null if it does not get there. */
const send = (g: Workshop, m: Mob, x: number, z: number, y = Y, most = 200): number | null => {
  for (let i = 0; i < most; i++) {
    g.tick++;
    if (!m.walking || i % 10 === 0) m.go(x, y, z);
    m.follow(Math.max(2, m.spec.run * 0.7));
    if (Math.hypot(m.body.x - x, m.body.z - z) < 1.9) return i;
  }
  return null;
};
const alone = (kind: MobKey, x: number, z: number, build: (g: Workshop) => void, y = Y) => { const g = new Workshop(Y - 1); g.clock = NIGHT; build(g); const m = g.mobs.add(kind, x, y, z); return { g, m }; };
/** From one side of the wall to the other. */
const cross = (kind: MobKey, build: (g: Workshop) => void, y = Y) => { const { g, m } = alone(kind, 0.5, 5.5, build); return { g, m, t: send(g, m, 0.5, -4.5, y) }; };

/** Everybody who goes on their own feet, and those of them that are taller than a doorway. */
const WALKERS = (Object.keys(SPECIES) as MobKey[]).filter((k) => !SPECIES[k].flies && !SPECIES[k].swims && k !== 'bee');
const TALL = WALKERS.filter((k) => SPECIES[k].h > 2), HANDY: readonly string[] = ['settler', 'pedlar', 'citizen'];

describe('an open door', () => {
  it('lets in everybody who is not taller than it, however stout they are', () => {
    expect(TALL).toEqual(expect.arrayContaining(['iron_golem', 'camel', 'gnarl']));
    expect(TALL.length).toBe(8);
    for (const kind of WALKERS) {
      const { g, m } = alone(kind, 1.5, 9.5, (w) => house(w, OPEN));
      send(g, m, 3.5, 2.5, Y, 160);
      expect([kind, indoors(m)]).toEqual([kind, !TALL.includes(kind)]);
    }
  });
  it('lets in the tall ones as well where there is room above it', () => {
    for (const kind of TALL) expect([kind, cross(kind, (g) => { wall(g); door(g, 0, 0, OPEN); for (const y of [2, 3]) g.put(0, Y + y, 0, 0); }).t !== null]).toEqual([kind, true]);
  });
  it('stands in a wall of any direction, and may be one of two', () => {
    for (const kind of ['wolf', 'horse', 'spider'] as MobKey[]) {
      for (const s of [0, 2]) expect(cross(kind, (g) => { wall(g); door(g, 0, 0, s | OPEN); }).t).not.toBeNull();
      for (const s of [1, 3]) { const { g, m } = alone(kind, 5.5, 0.5, (w) => { wall(w, false); door(w, 0, 0, s | OPEN); }); expect(send(g, m, -4.5, 0.5)).not.toBeNull(); }
      expect(cross(kind, (g) => { wall(g); door(g, 0, 0, OPEN); door(g, 1, 0, OPEN); }).t).not.toBeNull();
      expect(cross(kind, (g) => { wall(g); door(g, 0, 0, 0); door(g, 1, 0, OPEN); }).t).not.toBeNull();
      expect(cross(kind, (g) => { wall(g); for (let x = -30; x <= 30; x++) g.put(x, Y + 4, 0, B.STONE); for (let x = -4; x <= 4; x++) for (let z = -8; z <= 0; z++) g.put(x, Y, z, B.STONE); door(g, 0, 0, OPEN, Y + 1); }, Y + 1).t).not.toBeNull();
    }
  });
  it('does not make anybody smaller: behind it they have all of their size again, and stand in no wall', () => {
    for (const kind of WALKERS.filter((k) => !TALL.includes(k) && !HANDY.includes(k))) {
      const { g, m, t } = cross(kind, (w) => { wall(w); door(w, 0, 0, OPEN); }), b = m.body, w = SPECIES[kind].w * (SPECIES[kind].sizes?.[m.coat] ?? 1);
      expect([kind, t !== null]).toEqual([kind, true]);
      for (let i = 0; i < 20; i++) { g.tick++; m.halt(); m.follow(0); }
      expect([kind, b.w]).toEqual([kind, w]);
      expect([kind, free(g.get, b.x, b.y + 0.01, b.z, b.w - 0.02, b.h - 0.02)]).toEqual([kind, true]);
    }
    // where there is no door the stout ones still do not fit through
    for (const [kind, fits] of [['wolf', true], ['horse', false], ['spider', false]] as const) expect(cross(kind, (g) => { wall(g); g.put(0, Y, 0, 0); g.put(0, Y + 1, 0, 0); }).t !== null).toBe(fits);
  });
  it('still has a leaf: nobody goes through that', () => {
    for (const kind of ['wolf', 'horse', 'lopkin'] as MobKey[]) expect(cross(kind, (g) => { wall(g); door(g, 0, 0, 1 | OPEN); }).t).toBeNull();
  });
  it('that somebody shuts keeps nobody prisoner who stands in it', () => {
    for (const kind of ['wolf', 'pig', 'horse', 'shagbrow', 'mossback'] as MobKey[]) for (const at of [0.75, 0.45]) {
      const { g, m } = alone(kind, 0.5, 5.5, (w) => { wall(w); door(w, 0, 0, OPEN); });
      for (let i = 0; i < 200 && m.body.z > at; i++) { g.tick++; if (!m.walking || i % 10 === 0) m.go(0.5, Y, -4.5); m.follow(2.5); }
      expect(m.body.z).toBeLessThanOrEqual(at);
      door(g, 0, 0, 0);
      m.halt();
      expect([kind, send(g, m, 0.5, 5.5) !== null]).toEqual([kind, true]);
    }
  });
});

describe('riders', () => {
  it('come through on a horse, and duck so that they do not hit their head', () => {
    for (const kind of ['horse', 'donkey', 'pig'] as MobKey[]) {
      const g = new Play(Y - 1), { player: p } = g, m = g.mobs.add(kind, 0.5, Y, 7.5);
      let head = 0, blows = 0, low = 9;
      const was = p.hurt.bind(p);
      p.hurt = (...a: Parameters<typeof was>) => { blows++; return was(...a); };
      wall(g); door(g, 0, 0, OPEN);
      m.owner = 'fern'; m.saddled = true; m.yaw = Math.PI; m.rider = p;
      p.yaw = 0;
      for (let i = 0; i < 120 && m.body.z > -4; i++) {
        g.tick++;
        p.tick({ ...noInput(), forward: 1 }); g.mobs.tick(); g.rides.tick();
        const { x, z } = p.body;
        const above = g.get(Math.floor(x), Math.floor(p.eyeY + 0.05), Math.floor(z));
        if (B.SOLID[above & 255] && !B.ajar(above)) head++;
        low = Math.min(low, p.eye);
      }
      expect([kind, m.body.z < -3.9, head, blows]).toEqual([kind, true, 0, 0]);
      if (kind !== 'pig') expect(low).toBeLessThan(1.4);
      for (let i = 0; i < 20; i++) { g.tick++; p.tick(noInput()); g.mobs.tick(); g.rides.tick(); }
      expect(p.eye).toBeCloseTo(1.62, 1);
    }
  });
});

describe('a closed door', () => {
  it('holds everybody but those who know what a handle is for', () => {
    for (const kind of WALKERS) {
      const { g, m } = alone(kind, 3.5, 9.5, (w) => house(w, 0));
      send(g, m, 3.5, 2.5, Y, 120);
      expect([kind, indoors(m)]).toEqual([kind, HANDY.includes(kind)]);
    }
  });
});

describe('a gate', () => {
  const pen = (g: Workshop, s: number) => { for (let i = -4; i <= 4; i++) for (const z of [0, -8]) g.put(i, Y, z, B.FENCE); for (let z = -8; z <= 0; z++) for (const x of [-4, 4]) g.put(x, Y, z, B.FENCE); g.put(0, Y, 0, B.GATE, s); };
  it('lets everybody in while it is open, and nobody when it is closed', () => {
    for (const kind of WALKERS) {
      expect([kind, cross(kind, (g) => pen(g, OPEN)).t !== null]).toEqual([kind, true]);
      const { g, m } = alone(kind, 0.5, 5.5, (w) => pen(w, 0));
      send(g, m, 0.5, -4.5, Y, 120);
      expect([kind, Math.abs(m.body.x - 0.5) < 4 && m.body.z < 0 && m.body.z > -7]).toEqual([kind, false]);
    }
  });
});

describe('with a mind of their own', () => {
  /** Somebody in the house, and a creature outside. Ticks until it is with them. */
  const visit = (kind: MobKey, s: number, set: (m: Mob, p: Dummy) => void, { x = 1.5, z = 10.5, w = 7, d = 7, clock = 6000, most = 400 } = {}) => {
    const g = new Workshop(Y - 1), p = g.person((w >> 1) + 0.5, Y, (d >> 1) - 0.5), m = g.mobs.add(kind, x, Y + (SPECIES[kind].flies || kind === 'bee' ? 1.2 : 0), z);
    (g.mobs.comers as unknown as { tick: unknown }).tick = () => {};
    m.rejoin = () => false; // those who fall far behind are simply put next to their human, which says nothing about the way in
    p.body.onGround = true;
    g.clock = clock;
    house(g, s, w, d);
    set(m, p);
    for (let i = 0; i < most; i++) { g.live(1); if (indoors(m, w, d)) return i; }
    return null;
  };
  const own = (m: Mob) => { m.owner = 'dummy'; m.hp = m.full; }, cross = (m: Mob, p: Dummy) => { m.foe = p; m.anger = 1e4; };
  it('a wolf comes in after its human, from every side of the house', () => {
    for (const [x, z] of [[3.5, 8.5], [1.5, 10.5], [-3.5, 3.5], [9.5, 3.5], [3.5, -2.5], [-2.5, -2.5]] as const) expect(visit('wolf', OPEN, own, { x, z })).toBeLessThan(260);
    expect(visit('wolf', OPEN, own, { x: 6.5, z: -1.5, w: 13, d: 9 })).toBeLessThan(400);
    expect(visit('wolf', 0, own)).toBeNull();
  });
  it('it comes in however close it is, and waits outside a closed door until somebody opens that', () => {
    const g = new Workshop(Y - 1), p = g.person(3.5, Y, 4.5), m = g.mobs.add('wolf', 3.5, Y, 8.5);
    p.body.onGround = true; g.clock = 6000; own(m);
    house(g, 0);
    g.live(300);
    expect(indoors(m)).toBe(false);
    const { x, z } = m.body;
    g.live(100);
    expect(Math.hypot(m.body.x - x, m.body.z - z)).toBeLessThan(6);
    door(g, 3, 6, OPEN);
    let been = false;
    g.live(300, () => { been ||= indoors(m); });
    expect(been).toBe(true);
    // and out again, when they leave
    p.body.put(3.5, Y, 10.5); p.body.onGround = true;
    been = false;
    g.live(300, () => { been ||= m.body.z > 7.2; });
    expect(been).toBe(true);
  });
  it('a wild one is no different', () => {
    const hunts = (m: Mob, p: Dummy) => { m.foe = p; m.anger = 200; (m as unknown as { prowling: boolean }).prowling = true; };
    expect(visit('wolf', OPEN, hunts, { clock: NIGHT, x: 3.5 })).not.toBeNull();
    expect(visit('wolf', 0, hunts, { clock: NIGHT, x: 3.5 })).toBeNull();
    expect(visit('wolf', OPEN, (_m, p) => { p.holding = 'bone'; }, { x: 3.5, z: 8.5 })).not.toBeNull();
  });
  it('neither are cats, zombies, spiders, and slimes of every size', () => {
    expect(visit('cat', OPEN, own)).not.toBeNull();
    for (const kind of ['zombie', 'mummy', 'spider', 'slime'] as MobKey[]) for (const s of [OPEN, 0]) expect([kind, s, visit(kind, s, cross, { clock: NIGHT }) !== null]).toEqual([kind, s, s === OPEN]);
  });
  it('those with wings find it as well, and none of them sits down on a shoulder through the wall', () => {
    for (const [kind, set] of [['parrot', own], ['pixie', (m: Mob, p: Dummy) => { m.held = 'torch'; m.befriend(p as never); }], ['bee', cross]] as const) for (const x of [1.5, 7.5]) {
      expect([kind, visit(kind, OPEN, set, { x }) !== null]).toEqual([kind, true]);
      expect([kind, visit(kind, 0, set, { x }) !== null]).toEqual([kind, false]);
    }
    expect(visit('parrot', 0, own, { x: 3.5, z: -0.5 })).toBeNull();
  });
  it('nobody stops in a doorway to look around', () => {
    const g = new Workshop(Y - 1);
    g.clock = 6000;
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) if ((x + z) & 1) door(g, x, z, OPEN);
    const m = g.mobs.add('pig', 0.5, Y, 0.5);
    for (let i = 0; i < 60; i++) { m.halt(); m.wander(9); const way = m.ahead(0); if (way.length) expect(B.ajar(g.get(way.at(-3)!, way.at(-2)!, way.at(-1)!))).toBe(false); }
  });
});
