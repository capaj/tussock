import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BODIES } from '../src/entity/body.ts';
import { HEAD, MOST, PICTURE, RECORD, ROW, SLOTS } from '../src/render/coatwire.ts';
import type { Skin } from '../src/render/fur.ts';

interface Solver { memory: WebAssembly.Memory; create(): number; input(s: number): number; output(s: number): number; noise(s: number): number; advance(s: number, boxes: number): number }
const half = (h: number) => { const e = (h >> 10) & 31, s = h & 0x8000 ? -1 : 1; return e ? s * (1 + (h & 1023) / 1024) * 2 ** (e - 15) : 0; };

/** Drives the shipped module the way coats.ts and coatworker.ts do. */
async function stage() {
  const { instance } = await WebAssembly.instantiate(readFileSync(new URL('../src/render/coat.wasm', import.meta.url)), {});
  const x = instance.exports as unknown as Solver, s = x.create();
  return {
    step(skins: Skin[], o: { fresh?: boolean; dz?: number; wind?: number; dt?: number } = {}) {
      const f = new Float32Array(x.memory.buffer, x.input(s), HEAD + RECORD * skins.length);
      f.set([3, 1, 0, o.wind ?? 0, 5]);
      skins.forEach((k, i) => f.set([i, o.fresh ? 1 : 0, o.dt ?? 1 / 60, 1, 0, 0, 0, 1, 0, 0, 0, 1, 10, 60, 10, 0, 0, o.dz ?? 0, ...k.half, k.round, k.fur, ...k.comb, 1.6, 1.6, 1.2, 1.6, 2, 1], HEAD + i * RECORD));
      return x.advance(s, skins.length);
    },
    /** Average displacement of the tips of a box, in metres. */
    tips(box: number) {
      const p = new Uint16Array(x.memory.buffer, x.output(s) + box * PICTURE * 2, PICTURE), sum = [0, 0, 0];
      for (let r = 0; r < MOST; r++) for (let c = ROW / 2; c < ROW; c++) for (let k = 0; k < 3; k++) sum[k]! += half(p[(r * ROW + c) * 4 + k]!) / (MOST * MOST * 6);
      return sum as [number, number, number];
    },
  };
}
const long = BODIES.shagbrow.pieces.filter((p) => p.skin.fur > 0.2).map((p) => p.skin);

describe('simulated fur', () => {
  it('lies still on an animal that stands still', async () => {
    const s = await stage();
    s.step(long, { fresh: true });
    for (let i = 0; i < 60; i++) s.step(long);
    for (let i = 0; i < long.length; i++) for (const v of s.tips(i)) expect(Math.abs(v)).toBeLessThan(5e-4);
  });

  it('trails behind a running animal, swings forward when it stops, and settles', async () => {
    const s = await stage(), z: number[] = [];
    s.step(long, { fresh: true });
    for (let i = 0; i < 90; i++) { s.step(long, { dz: 0.06 }); z.push(s.tips(0)[2]); }
    expect(Math.min(...z)).toBeLessThan(-0.05);
    expect(z.slice(-30).reduce((a, b) => a + b) / 30).toBeLessThan(-0.015); // the air holds it back
    z.length = 0;
    for (let i = 0; i < 240; i++) { s.step(long); z.push(s.tips(0)[2]); }
    expect(Math.max(...z)).toBeGreaterThan(0.02);
    expect(Math.abs(z.at(-1)!)).toBeLessThan(0.004);
  });

  it('bends with the wind', async () => {
    const s = await stage();
    s.step(long, { fresh: true });
    for (let i = 0; i < 90; i++) s.step(long, { wind: 1 });
    expect(s.tips(0)[0]).toBeGreaterThan(0.01);
  });

  it('stays in one piece whatever happens', { timeout: 30_000 }, async () => {
    const all = Object.values(BODIES).flatMap((b) => b.pieces).map((p) => p.skin).filter((k) => k.fur > 0.038);
    for (let at = 0; at < all.length; at += SLOTS - 1) {
      const s = await stage(), skins = all.slice(at, at + SLOTS - 1);
      s.step(skins, { fresh: true });
      for (let i = 0; i < 150; i++) s.step(skins, { dz: Math.sin(i * 1.7) * (i % 50 === 0 ? 5 : 0.4), wind: 6, dt: i % 9 === 0 ? 0.25 : 1 / 144 });
      skins.forEach((k, i) => { for (const v of s.tips(i)) expect(Math.abs(v)).toBeLessThan(k.fur * 2.5); });
    }
  });
});
