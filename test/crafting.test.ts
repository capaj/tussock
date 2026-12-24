import { describe, expect, it } from 'vitest';
import { Circuits } from '../src/game/circuits.ts';
import { along, isRail, shapeOf, layRail } from '../src/game/rails.ts';
import { clean } from '../src/game/inventory.ts';
import { ITEMS, RECIPES, craft, fits } from '../src/game/items.ts';
import { isRide, type Ride } from '../src/entity/rides.ts';
import * as B from '../src/world/blocks.ts';
import { Workshop } from './workshop.ts';

/** Sides: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z. Facings: 0 +z, 1 +x, 2 -z, 3 -x. */
const Y = 11;
const LEVER = 2, ON = 8;
const flick = (w: Workshop, x: number, y: number, z: number) => w.put(x, y, z, w.id(x, y, z), Circuits.flip(w.get(x, y, z))! >> 8);
const line = (w: Workshop, from: number, to: number, z = 0, y = Y) => { for (let x = from; x <= to; x++) w.put(x, y, z, B.DUST); };
const signal = (w: Workshop, x: number, y = Y, z = 0) => w.state(x, y, z) & 15;

describe('signals', () => {
  it('fade along dust and end after fifteen steps', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.LEVER, LEVER);
    line(w, 1, 18);
    w.put(15, Y, 1, B.LAMP); w.put(16, Y, 1, B.LAMP);
    w.run(2);
    expect(signal(w, 1)).toBe(0);
    flick(w, 0, Y, 0);
    w.run(1);
    expect([1, 2, 8, 15, 16, 17].map((x) => signal(w, x))).toEqual([15, 14, 8, 1, 0, 0]);
    flick(w, 0, Y, 0);
    w.run(1);
    expect([1, 2, 8, 15].map((x) => signal(w, x))).toEqual([0, 0, 0, 0]);
  });
  it('light a lamp and leave it on for a moment', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.LEVER, LEVER); line(w, 1, 3); w.put(4, Y, 0, B.LAMP);
    flick(w, 0, Y, 0); w.run(1);
    expect(w.state(4, Y, 0)).toBe(1);
    flick(w, 0, Y, 0); w.run(1);
    expect(w.state(4, Y, 0)).toBe(1);
    w.run(5);
    expect(w.state(4, Y, 0)).toBe(0);
  });
  it('climb and descend steps, but not past a block that covers the edge', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.LEVER, LEVER);
    w.put(1, Y, 0, B.DUST);
    w.put(2, Y, 0, B.STONE); w.put(2, Y + 1, 0, B.DUST);
    w.put(3, Y, 0, B.DUST);
    flick(w, 0, Y, 0); w.run(1);
    expect([signal(w, 1), signal(w, 2, Y + 1), signal(w, 3)]).toEqual([15, 14, 13]);
    w.put(1, Y + 1, 0, B.STONE); w.run(1);
    expect([signal(w, 1), signal(w, 2, Y + 1), signal(w, 3)]).toEqual([15, 0, 0]);
  });
  it('are turned around by a torch', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.STONE); w.put(0, Y + 1, 0, B.LEVER, LEVER);
    w.put(1, Y, 0, B.THRUM_TORCH, 2); // leans against the block, facing +x
    w.put(2, Y, 0, B.DUST);
    w.run(4);
    expect(signal(w, 2)).toBe(15);
    flick(w, 0, Y + 1, 0); w.run(5);
    expect(w.state(1, Y, 0) & 8).toBe(8);
    expect(signal(w, 2)).toBe(0);
  });
  it('make a torch that feeds itself burn out', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.STONE); w.put(1, Y, 0, B.THRUM_TORCH, 2);
    w.put(1, Y + 1, 0, B.STONE); w.put(0, Y + 1, 0, B.DUST);
    let turns = 0, was = w.state(1, Y, 0);
    w.run(100, () => { const s = w.state(1, Y, 0); if (s !== was) { turns++; was = s; } });
    expect(turns).toBeGreaterThan(8);
    expect(turns).toBeLessThan(24);
  });
  it('are refreshed and delayed by a repeater', () => {
    for (const [delay, ticks] of [[0, 2], [3, 8]] as const) {
      const w = new Workshop();
      w.put(0, Y, 0, B.LEVER, LEVER); line(w, 1, 14); w.put(15, Y, 0, B.REPEATER, 1 | (delay << 2)); line(w, 16, 20);
      flick(w, 0, Y, 0);
      let at = -1;
      w.run(14, (i) => { if (at < 0 && signal(w, 16)) at = i; });
      expect(signal(w, 16)).toBe(15);
      expect(at).toBeGreaterThanOrEqual(ticks - 1);
      expect(at).toBeLessThanOrEqual(ticks + 1);
      expect(signal(w, 14)).toBe(2);
    }
  });
  it('do not run backwards through a repeater', () => {
    const w = new Workshop();
    w.put(5, Y, 0, B.LEVER, LEVER); w.put(4, Y, 0, B.DUST); w.put(3, Y, 0, B.REPEATER, 1); w.put(2, Y, 0, B.DUST);
    flick(w, 5, Y, 0); w.run(10);
    expect(signal(w, 4)).toBe(15);
    expect(signal(w, 2)).toBe(0);
  });
  it('hold a repeater that another one feeds from the side', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.LEVER, LEVER); w.put(1, Y, 0, B.REPEATER, 1); w.put(2, Y, 0, B.DUST);
    w.put(1, Y, 1, B.REPEATER, 2); w.put(1, Y, 2, B.LEVER, LEVER);
    flick(w, 1, Y, 2); w.run(6);
    expect(w.state(1, Y, 0) & 32).toBe(32);
    flick(w, 0, Y, 0); w.run(10);
    expect(signal(w, 2)).toBe(0);
    flick(w, 1, Y, 2); w.run(10);
    expect(signal(w, 2)).toBe(15);
  });
  it('run in a circle for as long as one likes', () => {
    const w = new Workshop();
    // two repeaters, two corners of dust each: a clock
    w.put(0, Y, 0, B.REPEATER, 1 | (1 << 2)); w.put(1, Y, 0, B.DUST); w.put(1, Y, 1, B.DUST); w.put(0, Y, 1, B.REPEATER, 3 | (1 << 2)); w.put(-1, Y, 1, B.DUST); w.put(-1, Y, 0, B.DUST);
    w.put(-1, Y, -1, B.STONE_BUTTON, LEVER);
    let ups = 0, was = 0;
    w.put(-1, Y, -1, B.STONE_BUTTON, LEVER | ON); w.run(3); w.put(-1, Y, -1, B.AIR);
    w.run(200, () => { const s = signal(w, 1); if (s && !was) ups++; was = s; });
    expect(ups).toBeGreaterThan(15);
  });
  it('are weighed by a comparator', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.LEVER, LEVER); line(w, 1, 5); w.put(6, Y, 0, B.COMPARATOR, 1); w.put(7, Y, 0, B.DUST);
    w.put(6, Y, 4, B.LEVER, LEVER); for (const z of [3, 2, 1]) w.put(6, Y, z, B.DUST);
    flick(w, 0, Y, 0); w.run(5);
    expect(signal(w, 7)).toBe(11);
    flick(w, 6, Y, 4); w.run(5);
    expect(signal(w, 6, Y, 1)).toBe(13);
    expect(signal(w, 7)).toBe(0);
    w.put(6, Y, 2, B.AIR); w.run(5);
    expect(signal(w, 7)).toBe(11);
  });
  it('tell how full a crate is', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.CRATE); w.put(1, Y, 0, B.COMPARATOR, 1); w.put(2, Y, 0, B.DUST);
    w.run(10);
    expect(signal(w, 2)).toBe(0);
    w.sim.crate(0, Y, 0)[0] = { key: 'dirt', n: 1 }; w.run(10);
    expect(signal(w, 2)).toBe(1);
    w.sim.crate(0, Y, 0).fill({ key: 'dirt', n: 64 }); w.run(10);
    expect(signal(w, 2)).toBe(15);
  });
  it('come from a button only for a second', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.STONE); w.put(1, Y, 0, B.STONE_BUTTON, 0); w.put(-1, Y, 0, B.LAMP);
    flick(w, 1, Y, 0); w.run(2);
    expect(w.state(-1, Y, 0)).toBe(1); // straight through the block that holds it
    w.run(30);
    expect(w.state(-1, Y, 0)).toBe(0);
    expect(w.state(1, Y, 0) & 8).toBe(0);
  });
  it('come from a plate while somebody stands on it', () => {
    const w = new Workshop(), p = w.person(0.5, Y, 0.5);
    w.put(0, Y, 0, B.STONE_PLATE); w.put(1, Y, 0, B.LAMP);
    w.run(2);
    expect(w.state(1, Y, 0)).toBe(1);
    p.body.put(5.5, Y, 0.5); w.run(30);
    expect(w.state(1, Y, 0)).toBe(0);
  });
  it('come from a watcher when what it looks at changes', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.WATCHER, 0); w.put(-1, Y, 0, B.LAMP); w.run(6);
    let lit = 0;
    w.put(1, Y, 0, B.STONE); w.run(12, () => { lit += w.state(-1, Y, 0); });
    expect(lit).toBeGreaterThan(0);
    expect(w.state(-1, Y, 0)).toBe(0);
  });
});

describe('machines', () => {
  it('open doors, hatches and gates, and close them again', () => {
    const w = new Workshop();
    for (const [z, id] of [[0, B.IRON_DOOR], [4, B.IRON_TRAPDOOR], [8, B.GATE]] as const) {
      w.put(0, Y, z, B.LEVER, LEVER);
      w.world.set(1, Y, z, B.voxel(id, 0));
      if (id === B.IRON_DOOR) w.world.set(1, Y + 1, z, B.voxel(id, 8));
      w.run(1);
      flick(w, 0, Y, z); w.run(2);
      expect(w.state(1, Y, z) & 4).toBe(4);
      flick(w, 0, Y, z); w.run(2);
      expect(w.state(1, Y, z) & 4).toBe(0);
    }
    expect(w.id(1, Y + 1, 0)).toBe(B.IRON_DOOR);
  });
  it('push twelve blocks with a piston, but not thirteen', () => {
    for (const [n, moved] of [[12, true], [13, false]] as const) {
      const w = new Workshop();
      w.put(0, Y, 0, B.PISTON, 0);
      for (let i = 1; i <= n; i++) w.put(i, Y, 0, i === 1 ? B.OAK_PLANKS : B.STONE);
      w.put(0, Y, 1, B.LEVER, LEVER); flick(w, 0, Y, 1); w.run(5);
      expect(w.id(2, Y, 0)).toBe(moved ? B.OAK_PLANKS : B.STONE);
      expect(w.id(n + 1, Y, 0)).toBe(moved ? B.STONE : B.AIR);
      expect(w.id(1, Y, 0)).toBe(moved ? B.PISTON_HEAD : B.OAK_PLANKS);
      flick(w, 0, Y, 1); w.run(5);
      expect(w.state(0, Y, 0)).toBe(0);
      expect(w.id(1, Y, 0)).toBe(moved ? B.AIR : B.OAK_PLANKS);
    }
  });
  it('bring a block back with a sticky piston', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.STICKY_PISTON, 2); w.put(0, Y + 1, 0, B.OAK_PLANKS); w.put(1, Y, 0, B.LEVER, LEVER);
    flick(w, 1, Y, 0); w.run(5);
    expect([w.id(0, Y + 1, 0), w.id(0, Y + 2, 0)]).toEqual([B.PISTON_HEAD, B.OAK_PLANKS]);
    flick(w, 1, Y, 0); w.run(5);
    expect([w.id(0, Y + 1, 0), w.id(0, Y + 2, 0)]).toEqual([B.OAK_PLANKS, B.AIR]);
    expect(w.state(0, Y, 0)).toBe(2);
  });
  it('move what sticks to a block of resin', () => {
    const w = new Workshop();
    const y = Y + 2; // off the ground, or it would stick to that too
    w.put(0, y, 0, B.PISTON, 0); w.put(1, y, 0, B.RESIN_BLOCK); w.put(1, y + 1, 0, B.OAK_PLANKS); w.put(0, y + 1, 0, B.LEVER, LEVER);
    flick(w, 0, y + 1, 0); w.run(5);
    expect(w.id(2, y, 0)).toBe(B.RESIN_BLOCK);
    expect(w.id(2, y + 1, 0)).toBe(B.OAK_PLANKS);
    expect(w.id(1, y + 1, 0)).toBe(B.AIR);
  });
  it('lift whoever stands on the block', () => {
    const w = new Workshop(), p = w.person(0.5, Y + 2, 0.5);
    w.put(0, Y, 0, B.PISTON, 2); w.put(0, Y + 1, 0, B.OAK_PLANKS); w.put(1, Y, 0, B.LEVER, LEVER);
    flick(w, 1, Y, 0); w.run(4);
    expect(p.body.y).toBeCloseTo(Y + 3, 1);
  });
  it('break the piston together with its head', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.PISTON, 0); w.put(0, Y, 1, B.LEVER, LEVER); flick(w, 0, Y, 1); w.run(5);
    w.breakBlock(1, Y, 0, { drops: true }); w.run(3);
    expect(w.id(0, Y, 0)).toBe(B.AIR);
    expect(w.things.drops.reduce((n, d) => n + (d.s.key === 'piston' ? d.s.n : 0), 0)).toBe(1);
  });
  it('carry things from crate to crate with hoppers', () => {
    const w = new Workshop();
    w.put(0, Y + 2, 0, B.CRATE); w.put(0, Y + 1, 0, B.HOPPER, 0); w.put(1, Y + 1, 0, B.HOPPER, 3); w.put(1, Y, 0, B.CRATE);
    w.sim.crate(0, Y + 2, 0)[4] = { key: 'coal', n: 5 };
    w.run(120);
    expect(w.sim.crate(0, Y + 2, 0)[4]).toBeNull();
    expect(w.sim.crate(1, Y, 0)[0]).toEqual({ key: 'coal', n: 5 });
  });
  it('stop a hopper with a signal', () => {
    const w = new Workshop();
    w.put(0, Y + 1, 0, B.HOPPER, 3); w.put(0, Y, 0, B.CRATE); w.put(0, Y + 1, 1, B.STONE); w.put(0, Y + 2, 1, B.LEVER, LEVER);
    flick(w, 0, Y + 2, 1); w.run(2);
    w.sim.crate(0, Y + 1, 0)[0] = { key: 'coal', n: 2 };
    w.run(40);
    expect(w.sim.crate(0, Y, 0)[0]).toBeNull();
    flick(w, 0, Y + 2, 1); w.run(40);
    expect(w.sim.crate(0, Y, 0)[0]).toEqual({ key: 'coal', n: 2 });
  });
  it('feed a kiln: food from above, fuel from the side', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.KILN); w.put(0, Y + 1, 0, B.HOPPER, 3); w.put(1, Y, 0, B.HOPPER, 1); w.put(0, Y - 1, 0, B.HOPPER, 0); w.put(1, Y - 1, 0, B.CRATE);
    w.sim.crate(0, Y + 1, 0)[0] = { key: 'raw_iron', n: 1 }; w.sim.crate(1, Y, 0)[0] = { key: 'coal', n: 1 };
    w.run(300);
    expect(w.sim.crate(1, Y - 1, 0)[0]).toEqual({ key: 'iron_ingot', n: 1 });
  });
  it('shoot arrows and let go of things', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.DISPENSER, 0); w.put(0, Y, 5, B.DROPPER, 0);
    w.sim.crate(0, Y, 0)[0] = { key: 'arrow', n: 1 }; w.sim.crate(0, Y, 5)[0] = { key: 'arrow', n: 1 };
    for (const z of [0, 5]) { w.put(-1, Y, z, B.LEVER, LEVER); flick(w, -1, Y, z); }
    w.run(6);
    expect(w.things.shots).toHaveLength(1);
    expect(w.things.shots[0]!.vx).toBeGreaterThan(0);
    expect(w.things.drops.map((d) => d.s.key)).toEqual(['arrow']);
    expect(w.sim.crate(0, Y, 0)[0]).toBeNull();
  });
  it('blow up kegs one after the other', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.BLAST_KEG); w.put(3, Y, 0, B.BLAST_KEG); w.put(0, Y, 1, B.LEVER, LEVER);
    flick(w, 0, Y, 1); w.run(2);
    expect(w.id(0, Y, 0)).toBe(B.AIR);
    expect(w.things.falling).toHaveLength(1);
    w.run(90);
    expect(w.id(3, Y, 0)).toBe(B.AIR);
    w.run(60);
    expect(w.things.falling).toHaveLength(0);
    expect(w.id(0, Y - 1, 0)).toBe(B.AIR);
  });
  it('ring a chime in the tone of the block below', () => {
    const w = new Workshop();
    w.put(0, Y - 1, 0, B.COPPER_BLOCK); w.put(0, Y, 0, B.CHIME, 7); w.put(1, Y, 0, B.LEVER, LEVER);
    flick(w, 1, Y, 0); w.run(3);
    expect(w.heard).toContain('note_bell_7');
  });
  it('go on where they were after the world was closed', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.STICKY_PISTON, 0); w.put(1, Y, 0, B.OAK_PLANKS); w.put(0, Y, 1, B.LEVER, LEVER); flick(w, 0, Y, 1);
    w.run(1); // closed in the middle of the movement
    const again = new Workshop();
    for (const [k, v] of w.cells) again.cells.set(k, v);
    again.sim.restore(JSON.parse(JSON.stringify(w.sim.save())));
    again.run(5);
    expect([again.id(1, Y, 0), again.id(2, Y, 0)]).toEqual([B.PISTON_HEAD, B.OAK_PLANKS]);
  });
});

describe('campfires and signs', () => {
  it('roast what hangs over the fire', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.CAMPFIRE);
    for (let i = 0; i < 4; i++) expect(w.sim.hang(0, Y, 0, 'raw_trout')).toBe(true);
    expect(w.sim.hang(0, Y, 0, 'raw_trout')).toBe(false);
    expect(w.sim.hang(0, Y, 0, 'stone')).toBe(false);
    w.run(610);
    expect(w.things.drops.reduce((n, d) => n + (d.s.key === 'roast_trout' ? d.s.n : 0), 0)).toBe(4);
  });
});

const track = (w: Workshop, cells: readonly [number, number, number, number?, number?][]) => {
  for (const [x, y, z, id = B.RAIL, extra = 0] of cells) { w.world.set(x, y, z, B.voxel(id, extra)); layRail(w.get, (a, b, c, v) => w.world.set(a, b, c, v), x, y, z, false); }
};
const row = (from: number, to: number, y: number, z: number, id: number = B.RAIL): [number, number, number, number][] => Array.from({ length: to - from + 1 }, (_, i) => [from + i, y, z, id]);

/** Gives a cart a speed towards +x. */
const push = (w: Workshop, r: Ride, v: number) => { const c = r.rail!; r.v = v * Math.sign(along(shapeOf(w.get(c.x, c.y, c.z)), c.t).dx); };

describe('rails and carts', () => {
  it('lay themselves into bends and slopes', () => {
    const w = new Workshop();
    w.put(3, Y, 0, B.STONE);
    track(w, [[0, Y, 0], [1, Y, 0], [2, Y, 0], [3, Y + 1, 0]]);
    expect([0, 1, 2].map((x) => shapeOf(w.get(x, Y, 0)))).toEqual([1, 1, 2]);
    track(w, [[0, Y, 1]]);
    expect(shapeOf(w.get(0, Y, 0))).toBe(6); // joins +z and +x
    expect(isRail(w.get(0, Y, 1))).toBe(true);
  });
  it('carry a cart that got a push around a bend', () => {
    const w = new Workshop();
    track(w, [...row(0, 5, Y, 0), [6, Y, 0], [6, Y, 1], [6, Y, 2], [6, Y, 3], [6, Y, 4]]);
    const r = w.rides.launch('cart', 1.5, Y, 0.5, 0)!;
    expect(r.rail).not.toBeNull();
    push(w, r, 0.4);
    const who = w.person(1.5, Y, 0.5);
    expect(w.rides.mount(r, who)).toBe(true);
    let bend = false;
    w.run(40, () => { if (r.m.x > 6 && r.m.z > 1.5) bend = true; });
    expect(bend).toBe(true);
    expect(Math.hypot(who.body.x - r.m.x, who.body.z - r.m.z)).toBeLessThan(0.2);
  });
  it('speed up on drive rails with a signal and stop on those without', () => {
    for (const on of [true, false]) {
      const w = new Workshop();
      track(w, [...row(0, 2, Y, 0), ...row(3, 6, Y, 0, B.DRIVE_RAIL), ...row(7, 30, Y, 0)]);
      w.put(4, Y, 1, B.LEVER, LEVER);
      if (on) flick(w, 4, Y, 1);
      w.run(3);
      expect([3, 6].map((x) => w.state(x, Y, 0) & 16)).toEqual(on ? [16, 16] : [0, 0]);
      const r = w.rides.launch('cart', 0.5, Y, 0.5, 0)!;
      w.rides.mount(r, w.person(0.5, Y, 0.5));
      push(w, r, 0.15);
      w.run(70);
      if (on) expect(r.m.x).toBeGreaterThan(20); else { expect(r.v).toBe(0); expect(r.m.x).toBeLessThan(6); }
    }
  });
  it('start a cart from standing with a wall behind it', () => {
    const w = new Workshop();
    w.put(-1, Y, 0, B.STONE);
    track(w, [...row(0, 0, Y, 0, B.DRIVE_RAIL), ...row(1, 12, Y, 0)]);
    const r = w.rides.launch('cart', 0.5, Y, 0.5, 0)!;
    w.run(20);
    expect(r.m.x).toBeCloseTo(0.5, 1);
    w.put(0, Y, 1, B.LEVER, LEVER); flick(w, 0, Y, 1); w.run(60);
    expect(r.m.x).toBeGreaterThan(3);
  });
  it('roll down a slope and keep to the ground', () => {
    const w = new Workshop();
    for (let i = 0; i < 4; i++) for (let y = Y; y < Y + 4 - i; y++) w.put(i, y, 0, B.STONE);
    track(w, [[0, Y + 4, 0], [1, Y + 3, 0], [2, Y + 2, 0], [3, Y + 1, 0], ...row(4, 20, Y, 0)]);
    const r = w.rides.launch('cart', 1.5, Y + 3, 0.5, 0)!;
    w.rides.mount(r, w.person(1.5, Y + 3, 0.5));
    const seen: number[] = [];
    w.run(70, () => { seen.push(r.m.y); });
    expect(r.m.x).toBeGreaterThan(8);
    expect(r.m.y).toBeLessThan(Y + 0.4);
    expect(seen.every((y, i) => !i || y <= seen[i - 1]! + 0.01)).toBe(true);
  });
  it('tell a sensor rail that a cart is there', () => {
    const w = new Workshop();
    track(w, row(0, 4, Y, 0, B.SENSOR_RAIL)); w.put(2, Y, 1, B.LAMP);
    const r = w.rides.launch('cart', 2.5, Y, 0.5, 0)!;
    w.run(3);
    expect(w.state(2, Y, 1)).toBe(1);
    w.rides.strike(r, 100, null); w.run(40);
    expect(w.state(2, Y, 1)).toBe(0);
    expect(w.things.drops.map((d) => d.s.key)).toContain('cart');
  });
  it('run by themselves with coal in the kiln', () => {
    const w = new Workshop();
    track(w, row(0, 30, Y, 0));
    const r = w.rides.launch('kiln_cart', 5.5, Y, 0.5, 0)!;
    w.rides.stoke(r, { x: 3, z: 0.5 }); w.run(60);
    expect(r.m.x).toBeGreaterThan(12);
  });
  it('collect with a hopper and give to a hopper', () => {
    const w = new Workshop();
    w.put(2, Y, 0, B.HOPPER, 3); w.put(2, Y - 1, 0, B.CRATE); w.sim.placed(2, Y - 1, 0, B.CRATE);
    track(w, [[2, Y + 1, 0]]);
    const r = w.rides.launch('crate_cart', 2.5, Y + 1, 0.5, 0)!;
    r.slots![0] = { key: 'coal', n: 3 };
    w.run(80);
    expect(r.slots![0]).toBeNull();
    expect(w.sim.crate(2, Y - 1, 0)[0]).toEqual({ key: 'coal', n: 3 });
  });
});

describe('boats', () => {
  const lake = () => { const w = new Workshop(); for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) for (const y of [8, 9, 10]) w.cells.set(`${x},${y},${z}`, B.WATER); return w; };
  it('float', () => {
    const w = lake(), r = w.rides.launch('oak_boat', 0.5, 11.5, 0.5, 0)!;
    w.run(100);
    expect(r.m.y).toBeGreaterThan(10.2);
    expect(r.m.y).toBeLessThan(10.9);
    const y = r.m.y;
    w.run(20);
    expect(r.m.y).toBeCloseTo(y, 2);
  });
  it('go where they are rowed, faster than swimming', () => {
    const w = lake(), r = w.rides.launch('pine_boat', 0.5, 10.6, 15.5, 0)!, p = w.person(0.5, 11, 15.5);
    expect(w.rides.mount(r, p)).toBe(true);
    p.steer = { forward: 1, strafe: 0, yaw: 0 };
    w.run(40);
    const z = r.m.z;
    w.run(20);
    expect(z - r.m.z).toBeGreaterThan(5); // blocks in one second
    expect(z - r.m.z).toBeLessThan(9);
    expect(Math.abs(p.body.z - r.m.z)).toBeLessThan(0.5);
    p.steer = { forward: 0, strafe: 1, yaw: 0 }; w.run(10);
    expect(r.yaw).toBeLessThan(-0.1); // to the right
  });
  it('take two, and let them out on dry land next to it', () => {
    const w = lake(), r = w.rides.launch('oak_boat', 21.8, 11.2, 0.5, 0)!, a = w.person(0, 11, 0), b = w.person(0, 11, 0), c = w.person(0, 11, 0);
    expect([w.rides.mount(r, a), w.rides.mount(r, b), w.rides.mount(r, c)]).toEqual([true, true, false]);
    w.run(5);
    w.rides.alight(a);
    expect(r.riders).toEqual([b, null]);
    const at = w.rides.beside(r, 0.6, 1.8);
    expect(at[1]).toBeCloseTo(11, 1);
  });
  it('come apart after a few blows and leave themselves behind', () => {
    const w = lake(), r = w.rides.launch('birch_boat', 0.5, 11, 0.5, 0)!, p = w.person(3, 11, 0);
    for (let i = 0; i < 5; i++) w.rides.strike(r, 1, p);
    expect(w.rides.list).toHaveLength(0);
    expect(w.things.drops.map((d) => d.s.key)).toEqual(['birch_boat']);
  });
  it('are still there after the world was closed', () => {
    const w = lake(), r = w.rides.launch('crate_cart', 0.5, 12, 0.5, 1)!;
    r.slots![3] = { key: 'coal', n: 9 };
    const again = new Workshop();
    again.rides.restore(JSON.parse(JSON.stringify(w.rides.save())));
    expect(again.rides.list[0]).toMatchObject({ kind: 'crate_cart', yaw: 1 });
    expect(again.rides.list[0]!.slots![3]).toEqual({ key: 'coal', n: 9 });
  });
});

describe('everything one can build', () => {
  const makes = (key: string) => RECIPES.filter((r) => r.out === key);
  it('has a recipe that the workbench understands', () => {
    for (const key of ['oak_boat', 'birch_boat', 'pine_boat', 'blossom_boat', 'cart', 'crate_cart', 'kiln_cart', 'hopper_cart', 'rail', 'drive_rail', 'sensor_rail', 'thrum_torch', 'lever', 'stone_button', 'repeater', 'comparator', 'thrum_lamp', 'piston', 'sticky_piston', 'watcher', 'dispenser', 'dropper', 'hopper', 'chime_block', 'daylight_plate', 'blast_keg', 'iron_door', 'trapdoor', 'iron_trapdoor', 'glass_pane', 'iron_bars', 'sign', 'book', 'bookshelf', 'campfire', 'firesteel', 'rod', 'shield', 'clock']) {
      const all = makes(key);
      expect(all.length, key).toBeGreaterThan(0);
      for (const r of all) {
        const w = 3, grid: (string | null)[] = Array(9).fill(null), pick = (c: string) => [...ITEMS.keys()].find((k) => fits(c, k))!;
        r.cells.forEach((c, i) => { if (c) grid[r.shapeless ? i : Math.floor(i / r.w) * w + (i % r.w)] = pick(c); });
        expect(craft(grid, w)?.out, key).toBe(key);
      }
    }
  });
  it('needs nothing that cannot be had', () => {
    const got = new Set<string>(), made = new Set(RECIPES.map((r) => r.out));
    for (const b of B.BLOCKS) if (b) for (let s = 0; s < 256; s++) for (const [key] of b.drops(s)) got.add(key);
    for (const r of RECIPES) for (const c of r.cells) if (c) expect([...ITEMS.keys()].some((k) => fits(c, k)), `${r.out} needs ${c}`).toBe(true);
    for (const key of ['thrum_dust', 'resin']) expect(got.has(key) || made.has(key), key).toBe(true);
    for (const key of ITEMS.keys()) if (key.endsWith('_boat') || key.endsWith('cart')) expect(isRide(key)).toBe(true);
  });
});

describe('a compass from before it was only on the screen', () => {
  const old = { key: 'compass', n: 1 }, iron = { key: 'iron_ingot', n: 4 }, coal = { key: 'coal', n: 3 };
  it('is gone from the game', () => {
    expect(ITEMS.has('compass') || RECIPES.some((r) => r.out === 'compass')).toBe(false);
  });
  it('turns back into its iron, wherever it was kept', () => {
    expect(clean([old, { key: 'compass', n: 40, lore: 'x' }, { key: 'constructor', n: 1 }, null, coal])).toEqual([iron, { key: 'iron_ingot', n: 64 }, null, null, coal]);
    const w = new Workshop(), at = { x: 0.5, y: 12, z: 0.5 };
    w.things.restore([{ ...at, s: old, age: 5 }, { ...at, s: { key: 'constructor', n: 1 }, age: 6 }, { ...at, s: coal, age: 7 }]);
    expect(w.things.drops.map((d) => [d.s, d.age])).toEqual([[iron, 5], [coal, 7]]);
  });
});
