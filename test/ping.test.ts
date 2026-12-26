import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** How long the line to each server is, in ms. One that is not in here does not answer. */
const LINES: Record<string, number> = { a: 30, b: 30, c: 110, d: 12 };
let asked: string[] = [], ping: typeof import('../src/site/ping.ts');
beforeEach(async () => {
  asked = [];
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'Date'] });
  vi.stubGlobal('fetch', (path: string) => {
    const id = /^\/api\/servers\/(\w+)\/ping$/.exec(path)![1]!, first = !asked.includes(id);
    asked.push(id);
    return new Promise((ok) => setTimeout(() => ok({ ok: id in LINES }), (LINES[id] ?? 5) + (first ? 400 : 0))); // the first time it has to wake up
  });
  ping = await import('../src/site/ping.ts');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const spot = (id: string, place = '') => ({ id, place });
const measure = async (...l: { id: string; place: string }[]) => { const p = ping.measure(l); await vi.advanceTimersByTimeAsync(5000); return p; };

describe('how far away the servers are', () => {
  it('asks one server for all that run in the same place, and does not count how long it took to wake up', async () => {
    const all = [spot('a', 'FRA'), spot('b', 'FRA'), spot('c', 'IAD'), spot('d')];
    expect(all.map(ping.pingOf)).toEqual([null, null, null, null]);
    expect(await measure(...all)).toBe(true);
    expect(all.map(ping.pingOf)).toEqual([30, 30, 110, 12]);
    expect(new Set(asked)).toEqual(new Set(['a', 'c', 'd']));
    expect(ping.nearest([spot('c', 'IAD'), spot('a', 'FRA'), spot('x', 'SIN')])).toEqual(['FRA', 'IAD']);
    expect(ping.pingOf(spot('d', 'VIE'))).toBe(12); // meanwhile somebody has found out where it runs
  });
  it('asks again only after a while, sooner where nobody answered', async () => {
    const before = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); asked = []; await measure(spot('a', 'FRA'), spot('gone', 'SIN')); return [...new Set(asked)]; };
    expect(await before(0)).toEqual(['a', 'gone']);
    expect(ping.pingOf(spot('gone', 'SIN'))).toBe(null);
    expect(await before(0)).toEqual([]);
    expect(await before(30000)).toEqual(['gone']);
    expect(await before(300000)).toEqual(['a', 'gone']);
  });
});
