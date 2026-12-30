import { describe, expect, it } from 'vitest';
import { findPath } from '../src/entity/path.ts';
import { Mover, clear, ease, free, raycast, travel, type Drive } from '../src/game/physics.ts';
import * as B from '../src/world/blocks.ts';
import { Sandbox } from './sandbox.ts';

const still: Drive = { wx: 0, wz: 0, speed: 0.1, air: 0.02, jump: false, sneak: false, step: 0.6 };
const person = (y = 11) => { const m = new Mover(0.6, 1.8); m.put(0.5, y, 0.5); return m; };
const settle = (w: Sandbox, m: Mover, d = still, n = 40) => { for (let i = 0; i < n; i++) travel(w.get, m, d); return m; };

describe('moving', () => {
  it('walks 4.317 and sprints 5.612 blocks a second', () => {
    for (const [speed, air, want] of [[0.1, 0.02, 4.317], [0.13, 0.026, 5.612]] as const) {
      const w = new Sandbox(), m = settle(w, person()), d = { ...still, wx: 0.98, speed, air };
      settle(w, m, d);
      const x = m.x;
      settle(w, m, d, 20);
      expect(m.x - x).toBeCloseTo(want, 1);
    }
  });
  it('jumps one and a quarter blocks high', () => {
    const w = new Sandbox(), m = settle(w, person());
    m.vy = 0.42;
    let top = 0;
    for (let i = 0; i < 20; i++) { travel(w.get, m, still); top = Math.max(top, m.y - 11); }
    expect(top).toBeCloseTo(1.252, 2);
    expect(m.y).toBeCloseTo(11, 5);
  });
  it('stays beside a wall it was touching when its place gets rounded', () => {
    const w = new Sandbox(), rounded = (v: number) => Math.round(v * 1024) / 1024;
    for (let y = 11; y < 14; y++) for (let k = -2; k <= 2; k++) { w.set(-1, y, k, B.STONE); w.set(k, y, 1, B.STONE); }
    const m = settle(w, person(), { ...still, wx: -0.98, wz: 0.98 }), x = m.x, z = m.z;
    m.put(rounded(x), rounded(m.y), rounded(z));
    expect(free(w.get, m.x, m.y, m.z, m.w, 1.5)).toBe(false);
    expect(ease(w.get, m, 1.5)).toBe(true);
    expect([m.x - x, m.y - 11, m.z - z].every((d) => Math.abs(d) < 0.012)).toBe(true);
    m.put(-0.5, 11, 0.5);
    expect(ease(w.get, m, 1.5)).toBe(false);
  });
  it('steps up a slab but not a full block', () => {
    const w = new Sandbox(), slab = B.SLABS[0]!;
    for (let z = -1; z <= 1; z++) { w.set(3, 11, z, slab); w.set(6, 11, z, B.STONE); w.set(6, 12, z, B.STONE); }
    const m = settle(w, settle(w, person()), { ...still, wx: 0.98 }, 14);
    expect(m.y).toBeCloseTo(11.5, 5);
    settle(w, m, { ...still, wx: 0.98 }, 60);
    expect(m.x).toBeCloseTo(5.7, 4);
    expect(m.y).toBeCloseTo(11, 5);
  });
  it('stops at walls and floors at any speed', () => {
    const w = new Sandbox(), m = person(200);
    m.vy = -40;
    settle(w, m);
    expect(m.y).toBeCloseTo(11, 5);
  });
  it('does not sneak off an edge', () => {
    const w = new Sandbox();
    for (let y = 1; y <= 10; y++) for (let x = 2; x < 9; x++) for (let z = -3; z < 5; z++) w.set(x, y, z, B.AIR);
    const m = settle(w, settle(w, person()), { ...still, wx: 0.3, sneak: true }, 200);
    expect(m.y).toBeCloseTo(11, 5);
    expect(m.x).toBeLessThan(2.31);
  });
  it('floats up in water', () => {
    const w = new Sandbox();
    for (let y = 11; y < 18; y++) for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) w.cells.set(`${x},${y},${z}`, B.WATER);
    const m = settle(w, person(12), { ...still, jump: true }, 80);
    expect(m.y).toBeGreaterThan(16);
    expect(m.wet).toBeGreaterThan(0);
  });
});

describe('looking', () => {
  it('finds the block and side in view', () => {
    const w = new Sandbox();
    w.set(4, 12, 0, B.STONE);
    const h = raycast(w.get, 0.5, 12.5, 0.5, 1, 0, 0, 5);
    expect(h).toMatchObject({ x: 4, y: 12, z: 0, face: 1 });
    expect(h!.t).toBeCloseTo(3.5, 5);
    expect(raycast(w.get, 0.5, 12.5, 0.5, 1, 0, 0, 3)).toBeNull();
  });
  it('cannot see through walls', () => {
    const w = new Sandbox();
    expect(clear(w.get, 0.5, 12.5, 0.5, 6.5, 12.5, 0.5)).toBe(true);
    w.set(3, 12, 0, B.STONE);
    expect(clear(w.get, 0.5, 12.5, 0.5, 6.5, 12.5, 0.5)).toBe(false);
  });
});

describe('creatures finding their way', () => {
  const ends = (p: number[]) => p.slice(-3);
  it('walk around a wall and up a step', () => {
    const w = new Sandbox();
    for (let z = -4; z <= 4; z++) for (let y = 11; y < 14; y++) w.set(3, y, z, B.STONE);
    w.set(6, 11, 0, B.STONE);
    const p = findPath(w.get, 0, 11, 0, 6, 12, 0, 0, 2, 2500);
    expect(ends(p)).toEqual([6, 12, 0]);
    for (let i = 0; i < p.length; i += 3) expect(B.SOLID[w.get(p[i]!, p[i + 1]!, p[i + 2]!) & 255]).toBe(0);
  });
  it('go around a compost bin, however much shorter the way over it would be', () => {
    for (const pit of B.PITS) {
      const w = new Sandbox();
      for (let z = -4; z <= 4; z++) w.set(3, 11, z, pit);
      const p = findPath(w.get, 0, 11, 0, 6, 11, 0, 0, 2, 2500);
      expect(Math.hypot(ends(p)[0]! - 6, ends(p)[2]!)).toBeLessThan(1.1);
      for (let i = 0; i < p.length; i += 3) expect(p[i + 1]).toBe(11);
    }
  });
  it('do not climb a step where they would hit their heads, if they are wide enough to be lifted by it', () => {
    const w = new Sandbox();
    for (let z = -28; z <= 28; z++) for (let x = 3; x <= 9; x++) w.set(x, 11, z, B.STONE); // up onto a terrace
    for (let z = -28; z <= 1; z++) w.set(1, 14, z, B.STONE); // and eaves in front of most of it, above their backs
    const p = findPath(w.get, 0, 11, -3, 7, 12, -3, 1, 3, 2500), up = p.findIndex((_, i) => i % 3 === 1 && p[i]! > 11) - 1;
    expect(Math.hypot(ends(p)[0]! - 7, ends(p)[2]! + 3)).toBeLessThan(1.1);
    expect(p[up + 2]).toBeGreaterThan(2); // where there is nothing above it
  });
  it('do not get on top of a waystone by its narrow ledges', () => {
    for (const w of [0.6, 1.4, 1.8]) {
      const s = new Sandbox(), m = new Mover(w, 2.7);
      s.set(2, 11, 0, B.voxel(B.WAYSTONE, 0)); s.set(2, 12, 0, B.voxel(B.WAYSTONE, 8));
      m.put(0.5, 11, 0.5);
      settle(s, m, { ...still, wx: 1, speed: 0.05, step: 1.1 }, 300);
      expect([w, m.x < 2, m.y < 11.5]).toEqual([w, true, true]);
    }
  });
  it('avoid magma', () => {
    const w = new Sandbox();
    for (let z = -2; z <= 2; z++) w.cells.set(`3,10,${z}`, B.MAGMA);
    const p = findPath(w.get, 0, 11, 0, 6, 11, 0, 0, 2, 2500);
    expect(ends(p)).toEqual([6, 11, 0]);
    for (let i = 0; i < p.length; i += 3) expect(w.get(p[i]!, p[i + 1]! - 1, p[i + 2]!) & 255).not.toBe(B.MAGMA);
  });
});
