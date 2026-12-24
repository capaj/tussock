import { describe, expect, it } from 'vitest';
import { ITEMS, craft, item } from '../src/game/items.ts';
import * as B from '../src/world/blocks.ts';
import { Play, Workshop } from './workshop.ts';

const Y = 11, TNT = B.BLAST_KEG;
/** A hall of so many cells around the middle that is full of one kind of block, and nothing else. */
const full = (id: number, r = 7) => { const w = new Workshop(1); for (let x = -r; x <= r; x++) for (let y = 40 - r; y <= 40 + r; y++) for (let z = -r; z <= r; z++) w.cells.set(`${x},${y},${z}`, id); return w; };
const holes = (w: Workshop) => { let n = 0; for (const v of w.cells.values()) if (!v) n++; return n; };
const heap = (w: Workshop, key: string) => w.things.drops.filter((d) => d.s.key === key).reduce((n, d) => n + d.s.n, 0);

describe('TNT', () => {
  it('is called that, and found under what it was called before', () => {
    expect([item('blast_keg').name, item('keg_cart').name, item('spore_dust').name]).toEqual(['TNT', 'Cart with TNT', 'Gunpowder']);
    const found = (word: string) => [...ITEMS.values()].filter((d) => `${d.name} ${d.also ?? ''}`.toLowerCase().includes(word)).map((d) => d.key);
    for (const word of ['tnt', 'blast keg']) expect(found(word), word).toEqual(expect.arrayContaining(['blast_keg', 'keg_cart']));
    expect(found('spore dust')).toEqual(['spore_dust']);
  });
  it('is made of five heaps of gunpowder and four of sand, whatever its colour', () => {
    const D = 'spore_dust', of = (a: string, b = a) => craft([D, a, D, b, D, b, D, a, D], 3);
    for (const r of [of('sand'), of('redsand'), of('sand', 'redsand')]) expect([r?.out, r?.count]).toEqual(['blast_keg', 1]);
    expect(craft(['sand', D, 'sand', D, 'sand', D, 'sand', D, 'sand'], 3)).toBeNull();
  });
  /** How many ticks go by from a click or a signal until it goes off. */
  const fuse = (w: Workshop) => { let n = 0; while (!w.heard.includes('blast') && n < 200) { w.run(1); n++; } return n; };
  it('goes off four seconds after somebody has lit it, and jumps a little', () => {
    const g = new Play();
    g.put(0, Y, -2, TNT);
    g.hands({ key: 'firesteel', n: 1 }, null);
    g.face(0, Y, -2);
    (g as unknown as { kindle: (x: number, y: number, z: number) => boolean }).kindle = (x, y, z) => g.sim.machines.ignite(x, y, z);
    expect(g.sim.machines.ignite(0, Y, -2)).toBe(true);
    const [f] = g.things.falling;
    expect([g.id(0, Y, -2), f!.fuse, g.heard.includes('fuse')]).toEqual([B.AIR, 80, true]);
    let top = 0;
    g.run(10, () => { top = Math.max(top, f!.m.y - Y); });
    expect(top).toBeGreaterThan(0.2);
    expect(f!.m.y).toBeCloseTo(Y, 1);
    expect(10 + fuse(g)).toBe(80);
  });
  it('is lit by a signal and by the burning arrow of somebody, but by no creature', () => {
    const shot = (by: 'person' | 'mob', fire?: number) => {
      const w = new Workshop(), p = w.person(-20, Y, 0), m = w.mobs.add('skeleton', -20, Y, 5);
      w.put(4, Y, 0, TNT);
      w.things.shoot({ kind: 'arrow', x: 1, y: Y + 0.5, z: 0.5, vx: 1.5, vy: 0, vz: 0, by: by === 'person' ? p : m, damage: 2, keep: false, ...(fire && { fire }) });
      w.run(6);
      return w.things.falling.length;
    };
    expect([shot('person', 100), shot('person'), shot('mob', 100), shot('mob')]).toEqual([1, 0, 0, 0]);
    const w = new Workshop();
    w.put(0, Y, 0, TNT); w.put(1, Y, 0, B.THRUM_BLOCK); w.run(3);
    expect([w.id(0, Y, 0), w.things.falling.length]).toEqual([B.AIR, 1]);
  });
  it('sets off what is next to it a moment later', () => {
    const w = new Workshop();
    for (let x = 0; x < 6; x++) w.put(x * 2, Y, 0, TNT);
    w.sim.machines.light(0, Y, 0);
    const blasts: number[] = [];
    let had = 0;
    w.run(300, (i) => { const n = w.heard.filter((k) => k === 'blast').length; if (n > had) blasts.push(i); had = n; });
    expect(had).toBe(6);
    expect(w.things.falling).toHaveLength(0);
    for (const [i, t] of blasts.entries()) if (i) { expect(t - blasts[i - 1]!).toBeLessThanOrEqual(31); }
  });
  it('tears a hole as deep as the ground is soft', () => {
    const size = (id: number) => { const all = Array.from({ length: 5 }, () => { const w = full(id); w.cells.set('0,40,0', 0); w.explode(0.5, 40.06, 0.5, 4, 'TNT'); return holes(w) - 1; }); return all.reduce((a, b) => a + b) / all.length; };
    const [sand, stone, masonry, wood] = [size(B.SAND), size(B.STONE), size(B.RUNE_TABLE), size([...B.TREE_TRUNKS][0]!)];
    expect(sand).toBeGreaterThan(150);
    expect(stone).toBeGreaterThan(20);
    expect(stone).toBeLessThan(70);
    expect(wood).toBeGreaterThan(stone);
    expect(masonry).toBe(0);
    expect(size(B.ROOTROCK)).toBe(0);
  });
  it('breaks nothing under water, but hurts there all the same', () => {
    const w = new Workshop();
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) for (let y = Y; y < Y + 4; y++) w.cells.set(`${x},${y},${z}`, B.WATER);
    const p = w.person(2.5, Y, 0.5), before = new Map(w.cells);
    w.explode(0.5, Y + 0.06, 0.5, 4, 'TNT');
    for (const [k, v] of before) expect(w.cells.get(k), k).toBe(v);
    expect(p.hurts[0]![0]).toBeGreaterThan(20);
  });
  it('loses nothing of what it breaks, and drops it in heaps', () => {
    const w = full(B.STONE);
    w.cells.set('0,40,0', 0);
    w.explode(0.5, 40.06, 0.5, 4, 'TNT');
    const gone = holes(w) - 1;
    expect(gone).toBeGreaterThan(5);
    expect(heap(w, 'rubble')).toBe(gone);
    expect(w.things.drops.length).toBeLessThan(gone / 3);
    const v = new Workshop();
    v.put(1, Y, 0, B.CRATE); v.sim.crate(1, Y, 0)[3] = { key: 'coal', n: 9 };
    v.explode(0.5, Y + 0.06, 0.5, 4, 'TNT');
    expect([heap(v, 'crate'), heap(v, 'coal')]).toEqual([1, 9]);
  });
  /** What somebody feels who stands so many metres to the side. */
  const felt = (d: number, change?: (w: Workshop) => void, up = 0.06) => { const w = new Workshop(), p = w.person(0.5 + d, Y, 0.5), push: number[][] = []; (p as unknown as { shove: (...v: number[]) => void }).shove = (...v) => { push.push(v); }; change?.(w); w.explode(0.5, Y + up, 0.5, 4, 'TNT'); return { harm: p.hurts[0]?.[0] ?? 0, push: push[0] ?? [0, 0, 0] }; };
  it('hurts and throws as in the original', () => {
    for (const d of [1, 2, 4, 6, 7.5]) { // everything of them can be seen from there
      const k = 1 - Math.hypot(d, 0.06) / 8;
      expect(felt(d).harm, `${d} m`).toBeCloseTo(((k * k + k) / 2) * 56 + 1, 1);
    }
    expect(felt(0).harm).toBeGreaterThan(50);
    expect(felt(0).harm).toBeLessThan(57.01);
    expect(felt(8.2).harm).toBe(0);
    const { push } = felt(3);
    expect([push[0]! > 0.3, push[1]! > 0.1, Math.abs(push[2]!)]).toEqual([true, true, expect.closeTo(0, 5)]);
    expect(Math.hypot(...(push as [number, number, number]))).toBeCloseTo(1 - 3 / 8, 1);
  });
  it('hurts less behind a wall', () => {
    const wall = (high: number) => (w: Workshop) => { for (let y = Y; y < Y + high; y++) for (let z = -6; z <= 6; z++) w.put(2, y, z, B.RUNE_TABLE); };
    expect(felt(4, wall(6)).harm).toBeLessThanOrEqual(1);
    const half = felt(4, wall(1), 0.9).harm, all = felt(4, undefined, 0.9).harm;
    expect(half).toBeGreaterThan(all * 0.2);
    expect(half).toBeLessThan(all * 0.8);
  });
  it('throws other lit TNT about', () => {
    const w = new Workshop();
    w.things.prime(2, Y, 0, 200);
    w.run(20);
    const { m } = w.things.falling[0]!, x = m.x;
    w.explode(0.5, Y + 0.06, 0.5, 4, 'TNT');
    w.run(10);
    expect(m.x - x).toBeGreaterThan(1);
  });
  it('swells before it goes off, and blinks', () => {
    const w = new Workshop(), looks: number[] = [];
    w.things.prime(0, Y, 0, 80);
    const [f] = w.things.falling;
    w.run(79, () => { looks.push(f!.v >> 8); });
    expect(new Set(looks.map((v) => v & 1))).toEqual(new Set([0, 1]));
    const swells = looks.map((v) => v >> 1);
    expect([swells[60], swells.at(-1)]).toEqual([0, 9]);
    expect(swells.every((v, i) => !i || v >= swells[i - 1]!)).toBe(true);
  });
});
