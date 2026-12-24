import { describe, expect, it } from 'vitest';
import { bang, burns, packed, rocket, unpacked, type Rocket } from '../src/game/fireworks.ts';
import { carries, clean, type Stack } from '../src/game/inventory.ts';
import { ITEMS, RECIPES, WINGS, item, mended } from '../src/game/items.ts';
import { LOW_EYE, LYING, Mover, lift, thrust } from '../src/game/physics.ts';
import { noInput, type Input } from '../src/game/player.ts';
import { bears, grind, hammer, inscribed, open, tome } from '../src/game/runes.ts';
import * as B from '../src/world/blocks.ts';
import { ID } from '../src/world/furniture.ts';
import { Play } from './workshop.ts';

type V3 = [number, number, number];
const Y = 11, RAD = Math.PI / 180, USES = 432;
/** Straight north, so many degrees above the horizon. */
const look = (up: number): V3 => [0, Math.sin(up * RAD), -Math.cos(up * RAD)];
/** Metres a second. */
const speed = (m: Mover) => Math.hypot(m.vx, m.vy, m.vz) * 20;

// ------------------------------------------------------------------ the original, as its own code has it

/** Where somebody looks: xRot counts downwards and yRot from south to west, both in degrees. */
const view = (xRot: number, yRot: number): V3 => { const f = xRot * RAD, g = -yRot * RAD, c = Math.cos(f); return [Math.sin(g) * c, -Math.sin(f), Math.cos(g) * c]; };
/** One tick of LivingEntity.travel() for somebody who glides. */
const travelled = ([x, y, z]: V3, xRot: number, yRot: number, slowFalling: boolean): V3 => {
  const d0 = y <= 0 && slowFalling ? 0.01 : 0.08, v = view(xRot, yRot), f = xRot * RAD;
  const d1 = Math.sqrt(v[0] * v[0] + v[2] * v[2]), d3 = Math.sqrt(x * x + z * z), d4 = Math.hypot(...v);
  let d5 = Math.cos(f);
  d5 = d5 * d5 * Math.min(1, d4 / 0.4);
  y += d0 * (-1 + d5 * 0.75);
  if (y < 0 && d1 > 0) { const d6 = y * -0.1 * d5; x += (v[0] * d6) / d1; y += d6; z += (v[2] * d6) / d1; }
  if (f < 0 && d1 > 0) { const d10 = d3 * -Math.sin(f) * 0.04; x += (-v[0] * d10) / d1; y += d10 * 3.2; z += (-v[2] * d10) / d1; }
  if (d1 > 0) { x += ((v[0] / d1) * d3 - x) * 0.1; z += ((v[2] / d1) * d3 - z) * 0.1; }
  return [x * 0.99, y * 0.98, z * 0.99];
};
/** One tick of FireworkRocketEntity.tick() for whoever holds on to it. */
const pulled = (m: V3, xRot: number, yRot: number): V3 => { const v = view(xRot, yRot); return m.map((k, i) => k + v[i]! * 0.1 + (v[i]! * 1.5 - k) * 0.5) as V3; };

describe('open wings', () => {
  it('move exactly as in the original, in every direction and at every speed', () => {
    let far = 0;
    for (let xRot = -90; xRot <= 90; xRot += 7.5) for (let yRot = -180; yRot < 180; yRot += 37) for (const slow of [false, true]) {
      const m = new Mover(0.6, 0.6), d = view(xRot, yRot);
      m.vx = Math.sin(xRot) * 1.4; m.vy = Math.cos(yRot) * 1.1; m.vz = Math.sin(yRot + 1) * 1.4;
      let v: V3 = [m.vx, m.vy, m.vz];
      for (let i = 0; i < 60; i++) {
        lift(m, d, slow); v = travelled(v, xRot, yRot, slow);
        if (i % 20 > 12) { thrust(m, d); v = pulled(v, xRot, yRot); }
        far = Math.max(far, Math.abs(m.vx - v[0]), Math.abs(m.vy - v[1]), Math.abs(m.vz - v[2]));
      }
    }
    expect(far).toBeLessThan(1e-9);
  });
  /** What a flight settles down to when the head stays where it is. */
  const settled = (up: number) => {
    const m = new Mover(0.6, 0.6);
    let ahead = 0, sinks = 0;
    m.vz = -0.5;
    for (let i = 0; i < 4000; i++) { lift(m, look(up)); if (i >= 2000) { ahead -= m.vz / 100; sinks -= m.vy / 100; } }
    return { ahead, sinks, speed: Math.hypot(ahead, sinks) };
  };
  it('carry ten metres ahead for every one down, and never sink more slowly than 1.5 m a second', () => {
    const level = settled(0), slowest = Math.min(...Array.from({ length: 30 }, (_, i) => settled(i).sinks));
    expect(level.ahead / level.sinks).toBeCloseTo(10.1, 1);
    expect(slowest).toBeGreaterThan(1.4);
    expect(slowest).toBeLessThan(1.55);
    expect(settled(30).speed).toBeCloseTo(7.2, 1);
    expect(settled(-90).sinks).toBeCloseTo(78.4, 1); // head first it is a fall like any other
  });
  it('turn speed into height, but never into more than there was', () => {
    const m = new Mover(0.6, 0.6);
    let y = 0, low = 0, top = -Infinity;
    for (let i = 0; i < 60; i++) { lift(m, look(-45)); y += m.vy; low = Math.min(low, y); }
    for (let i = 0; i < 200; i++) { lift(m, look(35)); y += m.vy; top = Math.max(top, y); }
    expect([Math.round(low), Math.round(top)]).toEqual([-32, -25]);
  });
  it('are pulled along by a rocket at 33.5 m a second, whichever way one looks', () => {
    for (const up of [0, 30, 60, -45]) {
      const m = new Mover(0.6, 0.6), all: number[] = [];
      for (let i = 0; i < 40; i++) { lift(m, look(up)); all.push(speed(m)); thrust(m, look(up)); }
      expect(all[10], `${up}°`).toBeGreaterThan(31.5); // half a second is enough
      expect(all[39], `${up}°`).toBeCloseTo(up < 0 ? 34.3 : 33.5, 0); // downwards the fall helps
    }
  });
});

// ------------------------------------------------------------------ somebody who wears them

/** Somebody high up in the air with wings on, and what the keys do to them for a while. */
const flyer = (o: { wings?: Partial<Stack> | null; y?: number; pitch?: number } = {}) => {
  const g = new Play(), p = g.player, b = p.body, { wings = {}, y = 60, pitch = 0 } = o;
  p.inv.armor[1] = wings && { key: WINGS, n: 1, ...wings };
  p.pitch = pitch * RAD;
  b.put(0.5, y, 0.5);
  const go = (n: number, keys: Partial<Input> = {}, each?: (i: number) => void) => { for (let i = 0; i < n; i++) { g.tick++; p.tick({ ...noInput(), ...keys }); each?.(i); } };
  /** Opens them on the second tick of the fall. */
  const fly = () => { go(2); go(1, { jump: true, leap: true }); expect(p.gliding).toBe(true); };
  return { g, p, b, go, fly, wings: () => p.inv.armor[1]! };
};

describe('somebody with elytra', () => {
  it('opens them with another press of the jump key in mid-air, not by holding it', () => {
    const { g, p, b, go } = flyer();
    go(5, { jump: true });
    expect([p.gliding, b.h]).toEqual([false, 1.8]);
    go(1, { jump: true, leap: true });
    expect([p.gliding, b.h, g.heard.includes('unfold')]).toEqual([true, LYING, true]);
    go(12);
    expect(p.eye).toBeCloseTo(LOW_EYE, 2);
    expect(p.save().gliding).toBe(true);
  });
  it('can do so on the way up as well', () => {
    const { p, b, go } = flyer({ y: Y });
    go(3);
    go(1, { jump: true, leap: true }); // the jump itself
    expect([p.gliding, b.vy > 0.3]).toEqual([false, true]);
    go(2, { jump: true });
    go(1, { jump: true, leap: true });
    expect([p.gliding, b.vy > 0]).toEqual([true, true]);
  });
  it('needs them on, and in one piece', () => {
    for (const wings of [null, { key: 'iron_coat' }, { wear: USES - 1 }]) { const { p, go } = flyer({ wings }); go(3); go(1, { jump: true, leap: true }); expect(p.gliding, JSON.stringify(wings)).toBe(false); }
    const { p, go } = flyer({ wings: { wear: USES - 2 } });
    go(3); go(1, { leap: true });
    expect(p.gliding).toBe(true);
  });
  it('cannot open them in water, on a ladder, while hovering or in the hold of levitation', () => {
    const tries = (set: (f: ReturnType<typeof flyer>) => void) => { const f = flyer(); set(f); f.go(1); f.go(1, { leap: true }); return f.p.gliding; };
    const box = (f: ReturnType<typeof flyer>, v: number) => { for (let y = 40; y < 66; y++) for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) f.g.cells.set(`${x},${y},${z}`, v); };
    expect(tries(() => {})).toBe(true);
    expect(tries((f) => box(f, B.WATER))).toBe(false);
    expect(tries((f) => { for (let y = 40; y < 66; y++) { f.g.cells.set(`0,${y},0`, B.voxel(B.LADDER, 0)); f.g.cells.set(`0,${y},1`, B.STONE); } })).toBe(false);
    expect(tries((f) => { f.p.mode = 'creative'; f.p.flying = true; })).toBe(false);
    expect(tries((f) => { f.p.dose({ effect: 'lift', level: 1, ticks: 200 }); })).toBe(false);
  });
  it('steers with the head alone', () => {
    const at = (keys: Partial<Input>) => { const f = flyer({ pitch: 5 }); f.p.yaw = 0.7; f.fly(); f.go(60, keys); return [f.b.x, f.b.y, f.b.z]; };
    const free = at({});
    for (const keys of [{ forward: 1 }, { forward: -1, strafe: 1 }, { sneak: true }, { sprint: true, forward: 1 }, { jump: true }]) expect(at(keys), JSON.stringify(keys)).toEqual(free);
    expect(Math.hypot(free[0]! - 0.5, free[2]! - 0.5)).toBeGreaterThan(15);
    expect(Math.atan2(-(free[0]! - 0.5), -(free[2]! - 0.5))).toBeCloseTo(0.7, 2);
  });
  it('comes down unhurt from a gentle flight, and gets up', () => {
    const { p, b, go, fly } = flyer({ y: 30 });
    fly();
    let n = 0;
    while (p.gliding && n++ < 1200) go(1);
    expect([p.health, b.onGround, b.y]).toEqual([20, true, Y]);
    expect(n).toBeGreaterThan(110); // a fall takes a second and a half
    go(10);
    expect([b.h, Math.round(p.eye * 100) / 100, p.save().gliding]).toEqual([1.8, 1.62, undefined]);
  });
  it('is hurt by a dive into the ground, but not by one that ends in time', () => {
    const deep = flyer({ y: 40, pitch: -90 });
    deep.fly(); deep.go(80);
    expect([deep.p.gliding, deep.p.health < 1]).toEqual([false, true]);
    const { p, go, fly } = flyer({ y: 90, pitch: -60 });
    fly(); go(40);
    p.pitch = 20 * RAD; go(30);
    p.pitch = 0;
    for (let i = 0; i < 1500 && p.gliding; i++) go(1);
    expect(p.health).toBe(20);
  });
  /** Flies straight into a wall that stands fifteen metres to the north, with so many blocks a tick. */
  const rammed = (fast: number, gear: (Stack | null)[] = []) => {
    const { g, p, b, go, fly } = flyer();
    gear.forEach((s, i) => { if (s) p.inv.armor[i] = s; });
    for (let x = -4; x <= 4; x++) for (let y = 40; y < 70; y++) g.cells.set(`${x},${y},-16`, B.STONE);
    fly();
    let had = 0;
    for (let i = 0; i < 60 && !g.heard.includes('thud') && b.z > -14.5; i++) { b.vz = -fast; b.vy = 0; had = Math.hypot(b.vx, b.vz); go(1); }
    go(1);
    return { lost: 20 - p.health, had, p };
  };
  it('feels a wall in full flight, ten times as much as the speed that is lost', () => {
    const a = rammed(1.5); // what is lost is the speed after one more tick of gliding
    expect(a.lost).toBeGreaterThan(a.had * 10 * 0.97 - 3);
    expect(a.lost).toBeLessThan(a.had * 10 * 1.01 - 3 + 1);
    expect(rammed(0.29).lost).toBe(0);
    const iron = (key: string) => ({ key, n: 1 }), clad = rammed(1.5, [iron('iron_hood'), null, iron('iron_leggings'), iron('iron_boots')]);
    expect(clad.lost).toBeCloseTo(a.lost, 5); // no iron helps
    const feather = rammed(1.5, [null, null, null, inscribed(iron('iron_boots'), { runes: new Map([['feather', 4]]) })]);
    expect(feather.lost).toBeCloseTo(a.lost, 5);
    const ward = rammed(1.5, [null, null, null, inscribed(iron('iron_boots'), { runes: new Map([['ward', 4]]) })]);
    expect(ward.lost).toBeLessThan(a.lost * 0.9);
  });
  it('goes on on their belly where there is no room to stand', () => {
    const { g, p, b, go, fly } = flyer({ y: 14 });
    for (let x = -3; x <= 3; x++) for (let z = -30; z <= -6; z++) g.cells.set(`${x},${Y + 1},${z}`, B.STONE); // a gap of one block above the ground
    fly();
    b.put(0.5, Y + 0.05, -8); b.vx = b.vz = 0; b.vy = -0.1;
    go(6);
    expect([p.gliding, b.onGround, b.h, p.health]).toEqual([false, true, LYING, 20]);
    const z = b.z;
    go(20, { forward: 1, sprint: true });
    expect(p.sprinting).toBe(false);
    expect(z - b.z).toBeGreaterThan(0.8);
    expect(z - b.z).toBeLessThan(1.6); // as slow as sneaking
    p.yaw = Math.PI;
    go(140, { forward: 1 });
    expect([b.h, b.z > -5.4]).toEqual([1.8, true]);
  });
  it('keeps flying after a dip into water, as long as it does not hold them', () => {
    const { g, p, b, go, fly } = flyer();
    fly();
    g.cells.set(`${Math.floor(b.x)},${Math.floor(b.y)},${Math.floor(b.z)}`, B.WATER);
    go(2);
    expect(p.gliding).toBe(true);
  });
  it('closes them for a seat, a journey and death', () => {
    const whisked = flyer(); whisked.fly(); whisked.p.whisk(0.5, 90, 0.5);
    const dead = flyer(); dead.fly(); dead.go(60); dead.p.ignite(''); expect(dead.p.hurt(99, 'a test', { through: true })).toBe(true); dead.go(1);
    const seated = flyer({ y: Y + 1.4 }); seated.fly(); seated.g.put(2, Y, 0, ID.armchair!); seated.p.sit([2, Y, 0]);
    expect([whisked, dead, seated].map((f) => f.p.gliding)).toEqual([false, false, false]);
    dead.p.revive();
    expect([dead.p.boosts, dead.p.gliding]).toEqual([[], false]);
    expect(seated.p.seat).not.toBeNull();
  });
});

describe('elytra', () => {
  /** So many ticks in the air, always at the same height. */
  const aloft = (f: ReturnType<typeof flyer>, n: number) => f.go(n, {}, () => { f.b.y = 60; f.b.vy = 0; });
  it('wear by one a second, and only in the air', () => {
    const f = flyer();
    f.fly();
    aloft(f, 199);
    expect(f.wings().wear).toBe(10);
    expect(f.p.hurt(4, 'an arrow')).toBe(true);
    expect(f.wings().wear).toBe(10); // blows do nothing to them
    const down = flyer({ y: Y });
    down.go(100);
    expect(down.wings().wear).toBeUndefined();
  });
  it('last for a bit more than seven minutes, and never fall apart', () => {
    const f = flyer();
    f.fly();
    let n = 1;
    while (f.p.gliding && n < 20000) { aloft(f, 1); n++; }
    expect(n / 20).toBeCloseTo(USES - 1, 0);
    expect([f.wings().wear, carries(f.wings()), f.g.heard.includes('snap')]).toEqual([USES - 1, false, true]);
    expect(f.g.said.at(-1)).toContain('worn out');
    f.go(1, { leap: true });
    expect(f.p.gliding).toBe(false);
  });
  it('last four times as long with the strongest endurance, and for ever in creative mode', () => {
    let worn = 0;
    for (let i = 0; i < 8; i++) { const f = flyer({ wings: inscribed({ key: WINGS, n: 1 }, { runes: new Map([['last', 3]]) }) }); f.fly(); aloft(f, 4000); worn += f.wings().wear ?? 0; }
    expect(worn / 8 / 200).toBeGreaterThan(0.19);
    expect(worn / 8 / 200).toBeLessThan(0.31);
    const free = flyer(); free.p.mode = 'creative'; free.fly(); aloft(free, 400);
    expect(free.wings().wear).toBeUndefined();
  });
  it('are mended with the membrane of a nightkite, a quarter for each, or with a second pair', () => {
    const worn = (wear: number): Stack => ({ key: WINGS, n: 1, wear }), of = (w: { out: Stack; eats?: number } | null) => [w?.out.wear ?? 0, w?.eats];
    expect(of(hammer(worn(USES - 1), { key: 'kite_membrane', n: 1 }, null))).toEqual([USES - 1 - 108, 1]);
    expect(of(hammer(worn(USES - 1), { key: 'kite_membrane', n: 9 }, null))).toEqual([0, 4]);
    expect(hammer(worn(100), { key: 'hide', n: 9 }, null)).toBeNull();
    expect(hammer(worn(400), worn(400), null)!.out.wear).toBe(400 - 32 - 51); // and twelve in a hundred more
    expect([mended([worn(400), worn(400)])!.wear, grind(worn(400), worn(400))!.out.wear]).toEqual([400 - 32 - 21, 400 - 32 - 21]); // five without an anvil
  });
  it('take two runes, and only from a book', () => {
    expect(open({ key: WINGS, n: 1 })).toBe(false);
    expect((['last', 'mend', 'ward', 'feather', 'blastward'] as const).map((k) => bears(WINGS, k))).toEqual([true, true, false, false, false]);
    expect(hammer({ key: WINGS, n: 1 }, tome('mend'), null)!.out.lore).toContain('mend1');
    expect(hammer({ key: WINGS, n: 1 }, tome('ward'), null)).toBeNull();
  });
  it('keep nothing off, and nobody can make them', () => {
    expect(item(WINGS)).toMatchObject({ name: 'Elytra', stack: 1, armor: { slot: 1, points: 0, uses: USES } });
    expect(RECIPES.some((r) => r.out === WINGS)).toBe(false);
    expect([...ITEMS.values()].filter((d) => /elytra/i.test(`${d.name} ${d.also ?? ''}`)).map((d) => d.key)).toEqual([WINGS]);
    expect(clean([{ key: WINGS, n: 1, wear: 77 }])).toEqual([{ key: WINGS, n: 1, wear: 77 }]);
  });
});

describe('a rocket in the hand', () => {
  const plain = (flight: number): Rocket => ({ flight, stars: [] }), star = { shape: 0, twinkle: false, trail: false, colours: [2], fade: [] };
  const held = (r: Rocket = plain(1), n = 64) => { const f = flyer(); f.g.hands(rocket(r, n), null); return { ...f, left: () => f.g.has('rocket') }; };
  /** Holds the button, or presses it anew every time, and does not let the flight end meanwhile. */
  const use = (f: ReturnType<typeof held>, n: number, again = false) => { for (let i = 0; i < n; i++) { f.b.y = 60; if (again || !i) f.g.use.usePressed = true; f.g.use.useHeld = true; f.g.tick++; f.p.tick(noInput()); f.g.use.tick(); } f.g.use.useHeld = false; };
  it('pulls somebody on wings along, and is used up', () => {
    const f = held();
    f.fly(); f.go(10);
    use(f, 1);
    expect([f.left(), f.p.boosts.length, f.g.heard.includes('rocket'), f.g.things.shots.length]).toEqual([63, 1, true, 0]);
    f.go(14);
    expect(speed(f.b)).toBeGreaterThan(32);
    f.go(20);
    expect(f.p.boosts).toEqual([]);
  });
  it('does so for longer with more gunpowder in it', () => {
    for (const flight of [1, 2, 3]) {
      const f = held(), all = Array.from({ length: 200 }, () => { f.p.boosts.length = 0; f.p.ignite(packed(plain(flight))); return f.p.boosts[0]!.left - 1; });
      expect([Math.min(...all), Math.max(...all)], `flight ${flight}`).toEqual([10 * (flight + 1), 10 * (flight + 1) + 11]);
    }
  });
  it('is followed by the next one while the button is held, but only once it has burnt out', () => {
    const f = held();
    f.fly();
    use(f, 200);
    expect(64 - f.left()).toBeGreaterThanOrEqual(6);
    expect(64 - f.left()).toBeLessThanOrEqual(10);
    const quick = held();
    quick.fly();
    use(quick, 5, true); // every click counts, as in the original
    expect([64 - quick.left(), quick.p.boosts.length]).toEqual([5, 5]);
  });
  it('goes up from the ground it is put on, and does nothing in the air', () => {
    const f = held();
    f.b.put(0.5, Y, 0.5); f.go(3);
    f.g.face(2, Y - 1, 0);
    use({ ...f, b: new Mover(1, 1) }, 1);
    expect([f.left(), f.g.things.shots.map((s) => s.kind), f.p.boosts.length]).toEqual([63, ['rocket'], 0]);
    const high = held();
    high.go(4);
    use(high, 1);
    expect([high.left(), high.g.things.shots.length, high.p.boosts.length]).toEqual([64, 0, 0]);
  });
  it('costs nothing in creative mode', () => { const f = held(); f.p.mode = 'creative'; f.fly(); use(f, 1); expect([f.left(), f.p.boosts.length]).toEqual([64, 1]); });
  it('hurts whoever holds on to it if there is a star in it', () => {
    for (const n of [1, 3]) {
      const r: Rocket = { flight: 1, stars: Array(n).fill(star) }, f = held(r);
      f.fly(); f.go(12); // nobody is hurt in the first moments
      f.p.ignite(packed(r));
      let low = 20;
      f.go(50, {}, () => { low = Math.min(low, f.p.health); });
      expect(20 - low, `${n} stars`).toBe(5 + 2 * n);
      expect(bang(unpacked(packed(r)))).toBe(5 + 2 * n);
    }
    const f = held();
    f.fly(); f.go(12); f.p.ignite(''); f.go(50);
    expect(f.p.health).toBe(20);
  });
  it('goes on burning after the wings have closed, but pulls nobody then', () => {
    const f = held();
    f.fly(); f.go(5); f.p.ignite('3');
    f.p.gliding = false; f.p.inv.armor[1] = null;
    f.go(10);
    expect(f.p.boosts).toHaveLength(1);
    expect(Math.hypot(f.b.vx, f.b.vz)).toBeLessThan(0.3);
  });
  it('burns as long as the dice say', () => { expect([burns(1, { int: () => 0 }), burns(3, { int: (_a, b) => b })]).toEqual([20, 51]); });
});

describe('a flight that is saved', () => {
  it('goes on where it was, so that nobody falls to their death', () => {
    const f = flyer();
    f.fly(); f.go(20);
    const s = JSON.parse(JSON.stringify(f.p.save())) as ReturnType<typeof f.p.save>, back = flyer({ wings: null });
    back.p.restore(s);
    expect([back.p.gliding, back.p.inv.armor[1]?.key]).toEqual([true, WINGS]);
    let n = 0;
    while (back.p.gliding && n++ < 1500) back.go(1);
    expect([back.p.health, back.b.onGround]).toEqual([20, true]);
  });
});
