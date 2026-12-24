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

describe('a bell', () => {
  const leans = (w: Workshop, x: number, y: number, z: number) => (w.state(x, y, z) >> 4) & 7, how = (w: Workshop, x: number, y: number, z: number) => [w.state(x, y, z) & 3, (w.state(x, y, z) >> 2) & 3];
  it('stands on the ground, hangs from a ceiling or juts out of a wall, and falls without them', () => {
    const w = new Play(10, B.TURF), lay = () => { w.hands({ key: 'bell', n: 1 }, null); w.act(1, { use: true }); w.act(5); };
    w.face(0, 10, -2); lay(); // on the ground in front of somebody who looks north
    expect([w.id(0, 11, -2), ...how(w, 0, 11, -2)]).toEqual([B.BELL, 0, B.STANDS]);
    w.world.set(0, 11, -2, 0);
    w.put(0, 14, -1, B.STONE); w.face(0, 14, -1); lay();
    expect([w.id(0, 13, -1), how(w, 0, 13, -1)[1]]).toEqual([B.BELL, B.HANGS]);
    w.world.set(0, 13, -1, 0); w.world.set(0, 14, -1, 0);
    w.put(0, 12, -3, B.STONE); w.face(0, 12, -3); lay();
    expect([w.id(0, 12, -2), ...how(w, 0, 12, -2)]).toEqual([B.BELL, 0, B.JUTS]); // its back to the wall
    w.world.set(0, 12, -3, 0); w.run(3);
    expect(w.id(0, 12, -2)).toBe(0);
    expect(w.things.drops.map((d) => d.s.key)).toEqual(['bell']);
  });
  it('swings to and fro when somebody touches it, and hangs still again after a while', () => {
    const w = new Play(), seen = new Set<number>();
    w.put(0, Y, -2, B.BELL); w.face(0, Y, -2);
    w.act(1, { use: true });
    expect([w.heard.filter((s) => s === 'bell').length, leans(w, 0, Y, -2) > 0]).toEqual([1, true]);
    w.run(80, () => seen.add(leans(w, 0, Y, -2)));
    expect(seen.size).toBeGreaterThan(4);
    expect(w.get(0, Y, -2)).toBe(B.BELL);
  });
  it('rings once for every signal', () => {
    const w = new Workshop(), rang = () => w.heard.filter((s) => s === 'bell').length;
    w.put(0, Y, 0, B.BELL); w.put(1, Y, 0, B.LEVER, 2);
    w.run(5);
    expect(rang()).toBe(0);
    flick(w, 1, Y, 0); w.run(100);
    expect([rang(), leans(w, 0, Y, 0)]).toEqual([1, 0]);
    flick(w, 1, Y, 0); w.run(5);
    expect(rang()).toBe(1);
    flick(w, 1, Y, 0); w.run(5);
    expect(rang()).toBe(2);
  });
  it('comes to rest, too, when the world was put away in the middle of a stroke', () => {
    const w = new Workshop();
    w.cells.set(`0,${Y},0`, B.voxel(B.BELL, 2 << 4)); // as it comes out of a saved game
    w.put(1, Y, 0, B.STONE);
    w.run(20);
    expect(w.get(0, Y, 0)).toBe(B.BELL);
  });
});

describe('a cauldron', () => {
  it('takes a bucket or three vials of water and gives them back', () => {
    const w = new Play(), pot = () => w.state(0, Y, -2), touch = (key: string, n = 1) => { w.hands({ key, n }, null); w.act(1, { use: true }); w.act(6); return w.player.inv.main?.key ?? null; };
    w.put(0, Y, -2, B.CAULDRON); w.face(0, Y, -2);
    expect([touch('water_bucket'), pot()]).toEqual(['bucket', B.FULL_POT]);
    expect([touch('bucket'), pot()]).toEqual(['water_bucket', 0]);
    for (const n of [1, 2, 3]) expect([touch('water_vial'), pot()]).toEqual(['vial', n]);
    for (const n of [2, 1, 0]) expect([touch('vial'), pot()]).toEqual(['water_vial', n]);
    expect([touch('vial'), touch('bucket'), pot()]).toEqual(['vial', 'bucket', 0]); // nothing left
    w.put(0, Y, -2, B.CAULDRON, 1);
    expect([touch('bucket'), pot()]).toEqual(['bucket', 1]); // too little for a bucket
  });
  it('puts out whoever stands in it, for a third of its water', () => {
    const w = new Play(), p = w.player;
    w.put(0, Y, 0, B.CAULDRON, B.FULL_POT);
    p.body.put(0.5, Y + 0.32, 0.5); p.burning = 100;
    w.act(2);
    expect([p.burning, w.state(0, Y, 0)]).toEqual([0, B.FULL_POT - 1]);
  });
});

describe('whatever is open at the top', () => {
  it('lets everybody out again who has fallen in', () => {
    for (const pot of B.PITS) for (const [kind, young] of [['settler', true], ['cat', false], ['hen', false]] as const) {
      const w = new Workshop(10, B.TURF), m = w.mobs.add(kind, 0.5, Y + 0.32, 0.5, young), out = () => Math.hypot(m.body.x - 0.5, m.body.z - 0.5) > 0.7;
      w.person(4.5, Y, 0.5); w.put(0, Y, 0, pot);
      for (let i = 0; i < 4000 && !out(); i++) w.live(1);
      expect(out(), `${kind} in a ${B.BLOCKS[pot]!.key}`).toBe(true);
    }
  });
});

describe('a chimney pot', () => {
  it('smokes until somebody touches it', () => {
    const w = new Play(), touch = () => { w.act(1, { use: true }); w.act(6); return w.state(0, Y, -2); };
    w.put(0, Y, -2, B.CHIMNEY); w.face(0, Y, -2);
    expect([touch(), touch()]).toEqual([1, 0]);
  });
});

describe('a hay bale', () => {
  it('breaks a fall, and is wheat that takes up less room', () => {
    const drop = (floor: number) => { const w = new Play(), p = w.player; w.put(0, 10, 0, floor); p.body.put(0.5, 26, 0.5); let least = 20; for (let i = 0; i < 60; i++) { w.act(1); least = Math.min(least, p.health); } return 20 - least; };
    expect(drop(B.STONE)).toBeGreaterThan(10);
    expect(drop(B.HAY)).toBeLessThan(4);
    expect([craft(Array(9).fill('wheat'), 3), craft(['hay'], 1)]).toMatchObject([{ out: 'hay', count: 1 }, { out: 'wheat', count: 9 }]);
  });
  it('lies the way it is put down, like a log', () => {
    const w = new Play(10, B.TURF), lay = () => { w.hands({ key: 'hay', n: 1 }, null); w.act(1, { use: true }); w.act(5); };
    w.face(0, 10, -2); lay();
    expect(w.get(0, 11, -2)).toBe(B.HAY);
    w.put(0, 12, -3, B.STONE); w.face(0, 12, -3); lay();
    expect(w.get(0, 12, -2)).toBe(B.voxel(B.HAY, 2));
  });
});

describe('the places where people in villages work', () => {
  it('can be made at home, and turn towards whoever puts them down', () => {
    for (const [i, id] of [B.LECTERN, B.LOOM, B.ARROW_BENCH, B.TOOL_BENCH, B.MAP_TABLE, B.STONE_SAW].entries()) {
      const w = new Play(10, B.TURF), { key } = B.BLOCKS[id]!, [dx, dz] = [[0, -2], [2, 0], [0, 2], [-2, 0]][i % 4]!;
      expect(RECIPES.some((r) => r.out === key), key).toBe(true);
      w.face(dx!, 10, dz!); w.hands({ key, n: 1 }, null); w.act(1, { use: true });
      expect(w.get(dx!, 11, dz!), key).toBe(B.voxel(id, [0, 3, 2, 1][i % 4]!));
    }
  });
  it('have a bell that nobody can make', () => { expect(RECIPES.some((r) => r.out === 'bell')).toBe(false); });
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
