import { describe, expect, it } from 'vitest';
import { item } from '../src/game/items.ts';
import * as B from '../src/world/blocks.ts';
import { Sandbox } from './sandbox.ts';

describe('water', () => {
  it('spreads seven blocks over flat ground and dries up without its source', () => {
    const w = new Sandbox();
    w.set(0, 11, 0, B.WATER);
    w.run(120);
    expect(w.get(7, 11, 0) & 255).toBe(B.WATER);
    expect(w.get(8, 11, 0)).toBe(0);
    expect(w.count(B.WATER)).toBe(113); // every cell within a walking distance of seven
    w.set(0, 11, 0, B.AIR);
    w.run(400);
    expect(w.count(B.WATER)).toBe(0);
  });
  it('makes a new source between two others', () => {
    const w = new Sandbox();
    for (const [x, z] of [[-1, 0], [2, 0], [0, 1], [1, 1], [0, -1], [1, -1]]) w.set(x!, 11, z!, B.STONE);
    w.set(0, 11, 0, B.WATER);
    w.set(1, 11, 0, B.WATER);
    w.run(20);
    w.set(0, 11, 0, B.AIR);
    w.set(-1, 11, 0, B.WATER);
    w.run(40);
    expect(w.get(0, 11, 0)).toBe(B.WATER);
  });
  it('runs towards a hole', () => {
    const w = new Sandbox();
    w.set(3, 10, 0, B.AIR);
    w.set(0, 11, 0, B.WATER);
    w.run(60);
    expect(w.get(3, 10, 0) & 255).toBe(B.WATER);
    expect(w.get(-2, 11, 0)).toBe(0);
  });
  it('turns magma to stone', () => {
    const w = new Sandbox();
    w.set(0, 11, 0, B.MAGMA);
    w.set(1, 11, 0, B.WATER);
    w.run(10);
    expect(w.get(0, 11, 0)).toBe(B.OBSIDIAN);
  });
});

describe('loose blocks', () => {
  it('let sand fall and keep stone', () => {
    const w = new Sandbox();
    w.set(0, 14, 0, B.SAND);
    w.set(2, 14, 0, B.STONE);
    w.run(5);
    expect(w.fell).toEqual([[0, 14, 0, B.SAND]]);
    expect(w.get(2, 14, 0)).toBe(B.STONE);
  });
  it('drop torches and doors that lost their hold', () => {
    const w = new Sandbox();
    w.set(0, 11, 0, B.TORCH);
    w.run(2);
    expect(w.get(0, 11, 0)).toBe(B.TORCH);
    w.set(0, 10, 0, B.AIR);
    w.run(2);
    expect(w.get(0, 11, 0)).toBe(0);
  });
  it('scatter the contents of a broken crate', () => {
    const w = new Sandbox();
    w.set(0, 11, 0, B.CRATE);
    w.sim.placed(0, 11, 0, B.CRATE);
    w.sim.crate(0, 11, 0)[4] = { key: 'bread', n: 3 };
    w.set(0, 11, 0, B.AIR);
    expect(w.dropped).toEqual([{ key: 'bread', n: 3 }]);
  });
});

describe('kiln', () => {
  it('turns ore into ingots while the fuel lasts', () => {
    const w = new Sandbox();
    w.set(0, 11, 0, B.KILN);
    w.sim.placed(0, 11, 0, B.KILN);
    const k = w.sim.kiln(0, 11, 0);
    k.slots[0] = { key: 'raw_iron', n: 12 };
    k.slots[1] = { key: 'coal', n: 1 };
    w.run(201);
    expect(k.slots[2]).toEqual({ key: 'iron_ingot', n: 1 });
    w.run(item('coal').fuel! * 20 * 2);
    expect(k.slots[2]!.n).toBe(8); // one lump of coal is good for eight
    expect(k.slots[0]!.n).toBe(4);
    expect(k.burn).toBe(0);
  });
});
