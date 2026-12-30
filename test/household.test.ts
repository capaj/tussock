import { describe, expect, it } from 'vitest';
import { Circuits } from '../src/game/circuits.ts';
import { ITEMS, RECIPES, bakes, bakeTime, craft, fits, mended, rots } from '../src/game/items.ts';
import { isRide, type Ride } from '../src/entity/rides.ts';
import { along, shapeOf } from '../src/game/rails.ts';
import * as B from '../src/world/blocks.ts';
import { Play, Workshop } from './workshop.ts';

const Y = 11;
const flick = (w: Workshop, x: number, y: number, z: number) => w.put(x, y, z, w.id(x, y, z), Circuits.flip(w.get(x, y, z))! >> 8);
const link = (w: Workshop, x: number, y: number, z: number) => (dx: number, dy: number, dz: number) => w.get(x + dx, y + dy, z + dz);
const id = (key: string) => B.BLOCKS.find((b) => b?.key === key)!.id;

describe('walls and fences', () => {
  it('join walls, gates and full blocks, and need no post where they run straight', () => {
    const w = new Workshop(), [a, b] = [...B.WALLS];
    w.put(0, Y, 0, a!); w.put(1, Y, 0, b!); w.put(-1, Y, 0, [...B.GATES][0]!); w.put(0, Y, 1, B.TORCH);
    expect(B.wallArms(link(w, 0, Y, 0))).toEqual([true, true, false, false]);
    expect(B.postless([true, true, false, false], 0)).toBe(true);
    expect(B.postless([true, true, false, false], B.TORCH)).toBe(false);
    expect(B.postless([true, false, true, false], 0)).toBe(false);
  });
  it('come in every wood', () => { for (const s of [B.FENCES, B.GATES, B.DOORS]) expect(s.size).toBeGreaterThanOrEqual(4); });
});

describe('doors, hatches and gates of all woods', () => {
  it('follow a signal, both halves of a door together', () => {
    let z = 0;
    for (const d of [...B.DOORS, ...B.GATES, ...B.HATCHES]) {
      const w = new Workshop();
      w.put(0, Y, z, B.LEVER, 2); w.world.set(1, Y, z, d);
      if (B.DOORS.has(d)) w.world.set(1, Y + 1, z, B.voxel(d, 8));
      flick(w, 0, Y, z); w.run(2);
      expect(w.state(1, Y, z) & 4, B.BLOCKS[d]!.key).toBe(4);
      flick(w, 0, Y, z); w.run(2);
      expect(w.state(1, Y, z) & 4, B.BLOCKS[d]!.key).toBe(0);
    }
    expect(z++).toBe(0);
  });
  it('open to a hand unless they are of iron, and no gate swings towards whoever opens it', () => {
    for (const d of [...B.DOORS, ...B.GATES, ...B.HATCHES]) {
      const key = B.BLOCKS[d]!.key, ways = [-1, 1].map((side) => {
        const g = new Play();
        g.put(0, Y, 0, d); if (B.DOORS.has(d)) g.put(0, Y + 1, 0, d, 8);
        g.player.body.put(0.5, Y, 0.5 + side * 2);
        g.aim(0.5, Y + (B.HATCHES.has(d) ? 0.1 : 0.8), 0.5);
        g.act(1, { use: true });
        if (B.DOORS.has(d)) expect([key, g.state(0, Y + 1, 0)]).toEqual([key, g.state(0, Y, 0) | 8]);
        return g.state(0, Y, 0);
      });
      expect([key, ways]).toEqual([key, B.LOCKED.has(d) ? [0, 0] : B.GATES.has(d) ? [4, 6] : [4, 4]]);
    }
  });
});

describe('fires', () => {
  it('smelt ore twice as fast in a forge, and roast food in a smokehouse', () => {
    expect([bakes(B.FORGE, 'raw_iron'), bakes(B.FORGE, 'raw_beef'), bakes(B.SMOKER, 'raw_beef'), bakes(B.SMOKER, 'raw_iron'), bakes(B.KILN, 'raw_beef')]).toEqual(['iron_ingot', null, 'roast_beef', null, 'roast_beef']);
    expect(bakeTime(B.FORGE) * 2).toBe(bakeTime(B.KILN));
    const w = new Workshop();
    for (const [x, f, key] of [[0, B.FORGE, 'raw_iron'], [3, B.SMOKER, 'raw_beef']] as const) { w.put(x, Y, 0, f); const k = w.sim.kiln(x, Y, 0); k.slots[0] = { key, n: 2 }; k.slots[1] = { key: 'coal', n: 1 }; }
    w.run(5);
    expect(w.state(0, Y, 0) & B.KILN_LIT_STATE).toBe(B.KILN_LIT_STATE);
    w.run(205);
    expect([w.sim.kiln(0, Y, 0).slots[2], w.sim.kiln(3, Y, 0).slots[2]]).toEqual([{ key: 'iron_ingot', n: 2 }, { key: 'roast_beef', n: 2 }]);
  });
});

describe('a barrel', () => {
  it('holds as much as a crate, works with hoppers and spills when it breaks', () => {
    const w = new Workshop();
    w.put(0, Y + 1, 0, B.HOPPER, 3); w.put(0, Y, 0, B.BARREL);
    w.sim.crate(0, Y + 1, 0)[0] = { key: 'coal', n: 3 };
    w.run(60);
    expect(w.sim.crate(0, Y, 0)).toHaveLength(27);
    expect(w.sim.crate(0, Y, 0)[0]).toEqual({ key: 'coal', n: 3 });
    w.breakBlock(0, Y, 0, { drops: true });
    expect(w.things.drops.map((d) => d.s.key).sort()).toEqual(['barrel', 'coal']);
  });
});

describe('the compost bin', () => {
  it('lets everybody out again who has ended up in it', () => {
    for (const kind of ['settler', 'pig', 'hen', 'wolf', 'zombie'] as const) {
      const w = new Workshop(Y - 1, B.STONE), m = w.mobs.add(kind, 0.5, Y + 0.2, 0.5), will = m as unknown as { live(): number; go(x: number, y: number, z: number, effort: number): void };
      w.put(0, Y, 0, B.COMPOSTER);
      w.person(8.5, Y, 8.5).creative = true;
      const own = m.wit ?? will;
      own.live = () => { if (w.tick % 20 === 1) will.go(5.5, Y, 0.5, 400); return 2; };
      w.live(200);
      expect([kind, Math.hypot(m.body.x - 0.5, m.body.z - 0.5) > 2]).toEqual([kind, true]);
    }
  });
  it('fills up, ripens and gives bone meal', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.COMPOSTER);
    expect(w.sim.compost(0, Y, 0, 'stone')).toBe(false);
    let n = 0;
    while (w.state(0, Y, 0) < 7 && n < 200) { w.sim.compost(0, Y, 0, 'seeds'); n++; }
    expect(n).toBeGreaterThan(6);
    w.run(40);
    expect(w.state(0, Y, 0)).toBe(8);
    expect(w.sim.reap(0, Y, 0)).toBe(true);
    expect(w.things.drops.map((d) => d.s)).toEqual([{ key: 'bone_meal', n: 1 }]);
    expect(w.state(0, Y, 0)).toBe(0);
    expect(rots('bread')).toBeGreaterThan(rots('seeds'));
  });
  it('is fed and emptied by hoppers', () => {
    const w = new Workshop();
    w.put(0, Y + 1, 0, B.HOPPER, 3); w.put(0, Y, 0, B.COMPOSTER); w.put(0, Y - 1, 0, B.HOPPER, 0);
    w.sim.crate(0, Y + 1, 0)[0] = { key: 'bread', n: 40 };
    w.run(500);
    expect(w.sim.crate(0, Y - 1, 0)[0]).toMatchObject({ key: 'bone_meal' });
  });
});

describe('small things', () => {
  it('cannot float: a cake and a pot fall with what they stand on', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.STONE); w.put(0, Y + 1, 0, B.CAKE);
    w.world.set(0, Y, 0, 0); w.run(4);
    expect(w.id(0, Y + 1, 0)).toBe(0);
  });
  it('drop what was planted in a pot', () => {
    const at = B.POTTED.indexOf('fern');
    expect(B.BLOCKS[B.POT]!.drops(at).map((d) => d[0]).sort()).toEqual(['fern', 'pot']);
  });
  it('drop an anvil as battered as it stood', () => {
    expect([0, 4, 8].map((s) => B.BLOCKS[B.ANVIL]!.drops(s)[0]![0])).toEqual(['anvil', 'chipped_anvil', 'worn_anvil']);
  });
  it('let an anvil fall and hurt whoever stands below', () => {
    const w = new Workshop(), p = w.person(0.5, Y, 0.5);
    w.put(0, Y + 8, 0, B.ANVIL);
    w.run(60);
    expect(w.id(0, Y, 0) === B.ANVIL || w.things.drops.some((d) => d.s.key === 'anvil')).toBe(true);
    expect(p.hurts.length).toBeGreaterThan(0);
  });
});

describe('rails and vehicles', () => {
  const push = (w: Workshop, r: Ride, v: number) => { const c = r.rail!; r.v = v * Math.sign(along(shapeOf(w.get(c.x, c.y, c.z)), c.t).dx); };
  const track = (w: Workshop, id: number) => { for (let x = 0; x <= 12; x++) w.put(x, Y, 0, x === 6 ? id : B.RAIL, 1); };
  it('set off a keg on a trigger rail with a signal, and throw riders out of others', () => {
    const w = new Workshop();
    track(w, B.TRIGGER_RAIL);
    w.put(6, Y - 1, 0, B.THRUM_BLOCK); w.run(2);
    expect(w.state(6, Y, 0) & 16).toBe(16);
    push(w, w.rides.launch('keg_cart', 3.5, Y, 0.5, 0)!, 0.35);
    w.run(160);
    expect(w.rides.list).toHaveLength(0);
    expect(w.heard).toContain('blast');
    const v = new Workshop(), p = v.person(3, Y, 0);
    track(v, B.TRIGGER_RAIL); v.put(6, Y - 1, 0, B.THRUM_BLOCK); v.run(2);
    const r = v.rides.launch('cart', 3.5, Y, 0.5, 0)!;
    v.rides.mount(r, p); push(v, r, 0.35);
    v.run(60);
    expect(r.riders[0]).toBeNull();
  });
  it('carry a crate in a boat, with room for one', () => {
    const w = new Workshop();
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) w.cells.set(`${x},10,${z}`, B.WATER);
    const r = w.rides.launch('birch_crate_boat', 0.5, 11, 0.5, 0)!, a = w.person(0, 11, 0), b = w.person(0, 11, 0);
    expect([w.rides.mount(r, a), w.rides.mount(r, b)]).toEqual([true, false]);
    w.sim.box('crate_boat', [r.id, 0, 0])![5] = { key: 'coal', n: 7 };
    for (let i = 0; i < 5; i++) w.rides.strike(r, 1, b);
    expect(w.things.drops.map((d) => d.s.key).sort()).toEqual(['birch_crate_boat', 'coal']);
  });
});

describe('the workbench', () => {
  it('joins two worn things of a kind', () => {
    expect(mended([{ key: 'iron_pick', n: 1, wear: 200 }, null, { key: 'iron_pick', n: 1, wear: 150 }, null])).toEqual({ key: 'iron_pick', n: 1, wear: 250 - 50 - 100 - 12 });
    expect(mended([{ key: 'iron_pick', n: 1 }, { key: 'iron_axe', n: 1 }])).toBeNull();
    expect(mended([{ key: 'coal', n: 1 }, { key: 'coal', n: 1 }])).toBeNull();
  });
  it('understands every single recipe', () => {
    for (const r of RECIPES) {
      const grid: (string | null)[] = Array(9).fill(null);
      r.cells.forEach((c, i) => { if (c) grid[r.shapeless ? i : Math.floor(i / r.w) * 3 + (i % r.w)] = [...ITEMS.keys()].find((k) => fits(c, k))!; });
      expect(craft(grid, 3), r.out).not.toBeNull();
      expect(ITEMS.has(r.out), r.out).toBe(true);
    }
  });
  it('makes every block of the house in every wood and stone', () => {
    const made = new Set(RECIPES.map((r) => r.out));
    for (const key of ['barrel', 'forge', 'smoker', 'composter', 'pot', 'cake', 'trigger_rail', 'keg_cart', 'oak_crate_boat', 'birch_crate_boat', 'pine_crate_boat', 'blossom_crate_boat', 'milk_bucket']) expect(made.has(key) || key === 'milk_bucket', key).toBe(true);
    for (const s of [...B.WALLS, ...B.FENCES, ...B.GATES, ...B.DOORS, ...B.HATCHES, ...B.STAIRS, ...B.SLABS]) expect(made.has(B.BLOCKS[s]!.key), B.BLOCKS[s]!.key).toBe(true);
    for (const key of ITEMS.keys()) if (key.endsWith('_boat') || key.endsWith('cart')) expect(isRide(key), key).toBe(true);
    expect(id('rune_table')).toBe(B.RUNE_TABLE);
  });
});
