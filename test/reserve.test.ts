import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { Reserve } from '../src/net/reserve.ts';

/** Reports with the numbers 0, 1, 2 … come in over a line, and one is used in each tick. `late`: how many ticks each of them is late. None overtakes another. */
function watch(ticks: number, late: (n: number) => number, r = new Reserve<number>()) {
  const come: number[] = [], seen: (number | undefined)[] = [];
  for (let n = 0; n < ticks; n++) come.push(Math.max(come.at(-1) ?? 0, n + Math.floor(late(n))));
  for (let t = 0, n = 0; t < ticks; t++) { for (; n < ticks && come[n]! <= t; n++) r.put(n); seen.push(r.take(false)); }
  return seen;
}
/** How often there was nothing to see in these ticks, and how old it was on average when there was, in ticks. */
const gaps = (seen: (number | undefined)[], from = 0, to = seen.length) => seen.slice(from, to).filter((n) => n === undefined).length;
const age = (seen: (number | undefined)[], from: number, to = seen.length) => { const l = seen.flatMap((n, t) => (n === undefined || t < from || t >= to ? [] : [t - n])); return l.reduce((a, b) => a + b, 0) / l.length; };
const steps = (seen: (number | undefined)[]) => { const l = seen.filter((n) => n !== undefined); return l.slice(1).map((n, i) => n - l[i]!); };

describe('reports that wait for their turn', () => {
  it('do not wait at all on an even line', () => {
    expect(watch(2000, () => 0)).toEqual(Array.from({ length: 2000 }, (_, n) => n));
  });
  it('are not behind for long after a hiccup, and never leap', () => {
    const seen = watch(400, (n) => (n >= 100 && n < 104 ? 104 - n : 0)); // four ticks of silence, then five at once
    expect(gaps(seen)).toBe(4);
    expect(seen[104]).toBe(100);
    expect(age(seen, 140, 200)).toBeLessThan(1.01);
    expect(seen.slice(250)).toEqual(Array.from({ length: 150 }, (_, n) => n + 250));
    expect(Math.min(...steps(seen))).toBe(1);
    expect(Math.max(...steps(seen))).toBe(2); // one is left out now and then
  });
  it('are kept in reserve where they often come late, so that nothing stands still', () => {
    const seen = watch(12000, (n) => (n % 200 === 5 ? 1 : 0)); // sixty of them
    expect(gaps(seen, 0, 1000)).toBeGreaterThan(1);
    expect(gaps(seen, 1000)).toBeLessThan(55 / 3); // now and then it tries without
    expect(age(seen, 0)).toBeLessThan(1);
  });
  it('wait less again once the line has got better', () => {
    const seen = watch(6000, (n) => (n < 2000 && n % 37 === 5 ? 1 : 0));
    expect(gaps(seen)).toBe(1);
    expect(age(seen, 100, 2000)).toBe(1);
    expect(age(seen, 2100)).toBe(0);
  });
  it('come in order and are fresh enough on a dreadful line', () => {
    const r = new Rng(3), seen = watch(12000, () => (r.chance(0.02) ? r.range(1, 6) : r.next() * 1.3));
    expect(Math.min(...steps(seen))).toBe(1);
    expect(age(seen, 0)).toBeLessThan(5);
    expect(gaps(seen) / 12000).toBeLessThan(0.02);
  });
  it('are left out at once if it was this computer that was held up', () => {
    const r = new Reserve<number>();
    let n = 0;
    for (; n < 100; n++) { r.put(n); expect(r.take(false)).toBe(n); }
    // the page hangs for five ticks, and only hears afterwards what has come meanwhile
    for (let i = 0; i < 5; i++) expect(r.take(true)).toBeUndefined();
    for (; n < 106; n++) r.put(n);
    expect(r.take(false)).toBe(105);
    for (; n < 200; n++) { r.put(n); expect(r.take(false)).toBe(n); }
  });
  it('do not pile up while nobody uses them', () => {
    const r = new Reserve<number>();
    for (let n = 0; n < 1000; n++) r.put(n);
    expect(r.take(true)).toBeGreaterThan(990);
  });
  it.each([12, 15, 20, 24, 31, 60, 144])('are all seen, one after the other, on a page with %i pictures a second', (fps) => {
    const r = new Reserve<number>(), seen: (number | undefined)[] = [];
    let n = 0, due = 0;
    // as in Game.frame: as many ticks in each picture as have become due
    for (let i = 1; i <= fps * 120; i++) { const now = i / fps; for (; n * 0.05 + 0.013 <= now; n++) r.put(n); for (due += 20 / fps; due >= 1; due--) seen.push(r.take(1 / fps > 0.11)); }
    expect(gaps(seen, 800)).toBe(0);
    expect(new Set(steps(seen.slice(800)))).toEqual(new Set([1]));
  });
});
