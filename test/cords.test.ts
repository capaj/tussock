import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FrameInfo } from '../src/render/engine.ts';
import { Cords, HEMP, facesNear, hang, type P3 } from '../src/render/cords.ts';
import { G } from '../src/render/globals.ts';
import * as B from '../src/world/blocks.ts';

const at = (x: number, y: number, z: number): P3 => ({ x, y, z });
const land = (y: number): number => (y < 10 ? B.STONE : 0);
/** What the class keeps to itself. */
interface Inside { cords: Map<number, { x: Float32Array; ox: number; oy: number; oz: number; length: number }>; solver: unknown; free: number[]; n: number }

describe('ropes on the page', () => {
  let cords: Cords, inside: Inside;
  const eye = new Vector3(1000, 12, 1000), frame = (dt = 1 / 60) => ({ dt, now: 0, eye, origin: new Vector3(992, 0, 992), planes: new Float64Array(24).map((_, i) => (i % 4 === 3 ? 1e6 : 0)) }) as unknown as FrameInfo;
  const show = (a: P3, b: P3, length: number, n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) { cords.collect = [() => cords.rope(1, a, b, length, HEMP)]; const f = frame(dt); cords.begin(f); cords.update(f); } };
  const nodes = () => { const c = inside.cords.get(1)!; return Array.from({ length: 23 }, (_, i) => at(c.x[i * 3]! + c.ox, c.x[i * 3 + 1]! + c.oy, c.x[i * 3 + 2]! + c.oz)); };
  const long = (l: P3[]) => l.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - l[i]!.x, p.y - l[i]!.y, p.z - l[i]!.z), 0);

  beforeAll(async () => {
    vi.stubGlobal('fetch', () => Promise.resolve({ arrayBuffer: () => Promise.resolve(new Uint8Array(readFileSync(new URL('../src/render/coat.wasm', import.meta.url))).buffer) }));
    (G.uNoise as { value: unknown }).value = { image: { data: new Uint8Array(65536).map((_, i) => (i * 97) & 255) } };
    G.uWind.value.set(0.8, 0.6, 0, 0);
    cords = new Cords({ get: (_x, y) => land(y), lightAt: () => ({ sky: 15, block: 0 }) });
    inside = cords as unknown as Inside;
    await vi.waitFor(() => expect(inside.solver).toBeTruthy());
  });
  afterAll(() => vi.unstubAllGlobals());

  it('hang between their ends, as long as they are', () => {
    const a = at(998, 14, 1000), b = at(1002, 14.5, 1000);
    show(a, b, 4.6, 240);
    const l = [a, ...nodes(), b], still = nodes();
    expect(long(l)).toBeCloseTo(4.6, 0);
    expect(Math.min(...l.map((p) => p.y))).toBeLessThan(13.4);
    expect(Math.min(...l.map((p) => p.y))).toBeGreaterThan(12.6);
    show(a, b, 4.6, 30);
    nodes().forEach((p, i) => expect(Math.hypot(p.x - still[i]!.x, p.y - still[i]!.y, p.z - still[i]!.z)).toBeLessThan(0.05));
  });
  it('lie on the ground when they are too long', () => {
    show(at(999, 10.8, 1000), at(1001.5, 10.8, 1000), 5, 400);
    const y = nodes().map((p) => p.y);
    expect(Math.min(...y)).toBeGreaterThan(9.99);
    expect(y.filter((v) => v < 10.08).length).toBeGreaterThan(8);
  });
  it('follow whoever pulls them, over any distance, without tearing', () => {
    const a = at(999, 11, 1000), b = at(1001, 11, 1000);
    for (let i = 0; i < 240; i++) {
      a.x += 0.11; b.x += 0.11; eye.x += 0.11;
      show(a, b, 3, 1);
      const l = [a, ...nodes(), b];
      expect(long(l)).toBeLessThan(5.6);
      expect(Math.max(...l.map((p) => Math.abs(p.x - a.x)))).toBeLessThan(5);
    }
    eye.set(1000, 12, 1000);
  });
  it('stand every frame rate, hiccups and jumps', () => {
    let seed = 3;
    const r = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 600; i++) {
      show(at(1000 + r() * 3, 10.5 + r() * 3, 1000 + r() * 3), at(1000 + (r() < 0.02 ? 20 : r() * 3), 10.5 + r() * 3, 1000), 1 + r() * 6, 1, r() < 0.05 ? 0.3 : 0.002 + r() * 0.03);
      for (const p of nodes()) expect(Math.abs(p.x - 1000) + Math.abs(p.y - 12) + Math.abs(p.z - 1000)).toBeLessThan(45);
    }
  });
  it('are forgotten when they are gone', () => {
    show(at(1000, 12, 1000), at(1003, 12, 1000), 4);
    const free = inside.free.length;
    cords.collect = [];
    const f = frame();
    cords.begin(f); cords.update(f);
    expect([inside.cords.size, inside.free.length]).toEqual([0, free + 1]);
  });
});

describe('blocks around a rope', () => {
  const faces = (get: (x: number, y: number, z: number) => number, x: number, y: number, z: number) => { const o = new Float32Array(8); facesNear(get, x, y, z, 0.02, o, 0, 0, 0, 0); return [o.slice(0, 4), o.slice(4)].filter((f) => f[3] !== -1 || f[1] !== 0).map((f) => [...f].map((v) => +v.toFixed(2) + 0)); };
  const flat = (_x: number, y: number) => land(y);
  it('hold it up, but never by a face that another block covers', () => {
    expect(faces(flat, 0.5, 10.1, 0.5)).toEqual([[0, 1, 0, 10.02]]);
    expect(faces(flat, 0.98, 10.1, 0.5)).toEqual([[0, 1, 0, 10.02]]);
    expect(faces(flat, 0.98, 9.95, 0.5)).toEqual([[0, 1, 0, 10.02]]); // it has sunk in a little: out at the top
    expect(faces(flat, 0.5, 14, 0.5)).toEqual([]);
  });
  it('keep it in front of a wall', () => {
    const wall = (x: number, y: number) => (x >= 3 || y < 10 ? B.STONE : 0);
    expect(faces(wall, 2.9, 10.2, 0.5)).toEqual([[-1, 0, 0, -2.98], [0, 1, 0, 10.02]]);
  });
  it('let it through a fence and let it float on water', () => {
    const fence = [...B.FENCES][0]!;
    expect(faces((_x, y) => (y === 10 ? fence : land(y)), 0.5, 10.6, 0.5)).toEqual([]);
    const [f] = faces((_x, y) => (y === 9 ? B.WATER : land(y)), 0.5, 9.7, 0.5);
    expect(f![1]).toBe(1);
    expect(f![3]).toBeGreaterThan(9.8);
  });
  it('are not needed for a guess at how it hangs', () => {
    const o = new Float32Array(69);
    hang(at(0, 5, 0), at(4, 5, 0), 5, o);
    expect(o[11 * 3]).toBeCloseTo(2);
    expect(o[11 * 3 + 1]).toBeLessThan(4);
    hang(at(0, 5, 0), at(4, 5, 0), 3, o);
    expect(o[11 * 3 + 1]).toBeCloseTo(5);
  });
});
