import { describe, expect, it } from 'vitest';
import { Controller, type Report } from '../src/game/controller.ts';

const ORDER = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'Up', 'Down', 'Left', 'Right'] as const;
/** A controller the browser knows, with some keys down and its sticks somewhere. */
const pad = (keys: Partial<Record<(typeof ORDER)[number], number>> = {}, axes = [0, 0, 0, 0], index = 0): Report => ({ index, mapping: 'standard', axes, buttons: ORDER.map((k) => ({ value: keys[k] ?? 0 })) });

describe('a controller', () => {
  it('tells a press from a key that is held, and says when it is let go', () => {
    const c = new Controller();
    c.read([pad()], 0);
    expect([c.there, c.woken, c.busy]).toEqual([true, false, false]);
    c.read([pad({ A: 1 })], 16);
    expect([c.hit('A'), c.held('A'), c.woken]).toEqual([true, true, true]);
    c.read([pad({ A: 1 })], 32);
    expect([c.hit('A'), c.held('A'), c.woken]).toEqual([false, true, false]);
    c.read([pad()], 48);
    expect([c.hit('A'), c.held('A')]).toEqual([false, false]);
  });
  it('does not flicker while a trigger is half way down', () => {
    const c = new Controller(), seen: boolean[] = [];
    for (const v of [0.3, 0.5, 0.6, 0.5, 0.45, 0.3, 0.5]) { c.read([pad({ RT: v })], 0); seen.push(c.held('RT')); }
    expect(seen).toEqual([false, false, true, true, true, false, false]);
  });
  it('repeats a key that stays down, but not at once', () => {
    const c = new Controller();
    let n = 0;
    for (let t = 0; t <= 300; t += 10) { c.read([pad({ Down: 1 })], t); if (c.again('Down', t)) n++; }
    expect(n).toBe(1);
    for (let t = 310; t <= 1000; t += 10) { c.read([pad({ Down: 1 })], t); if (c.again('Down', t)) n++; }
    expect(n).toBeGreaterThan(5);
    expect(n).toBeLessThan(10);
  });
  it('forgets what was meant for something that is over, until it is pressed again', () => {
    const c = new Controller();
    c.read([pad({ A: 1 }, [0, -1, 0, 0])], 0);
    c.spend();
    expect([c.hit('A'), c.held('A'), c.again('north', 0)]).toEqual([false, false, false]);
    c.read([pad({ A: 1 }, [0, -1, 0, 0])], 900);
    expect([c.held('A'), c.again('north', 900)]).toEqual([false, false]);
    expect(c.left.y).toBe(1); // whoever walks goes on walking
    c.read([pad()], 916);
    c.read([pad({ A: 1 })], 932);
    expect(c.hit('A')).toBe(true);
  });
  it('rests although its sticks never quite do, and gets all the way to the edge', () => {
    const c = new Controller();
    c.read([pad({}, [0.09, -0.1, 0.1, 0.06])], 0);
    expect([c.left, c.right, c.busy]).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }, false]);
    c.read([pad({}, [0, -0.96, 0.97, 0])], 16);
    expect([c.left, c.right]).toEqual([{ x: 0, y: 1 }, { x: 1, y: 0 }]);
    c.read([pad({}, [0.7071, -0.7071, 0, 0])], 32);
    expect(Math.hypot(c.left.x, c.left.y)).toBeCloseTo(1);
    c.read([pad({}, [0.3, 0, 0, 0])], 48);
    expect(c.left.x).toBeGreaterThan(0.1);
    expect(c.left.x).toBeLessThan(0.25);
  });
  it('goes one way at a time from slot to slot', () => {
    const c = new Controller();
    c.read([pad({}, [0.8, -0.6, 0, 0])], 0);
    expect((['north', 'south', 'west', 'east'] as const).map((k) => c.held(k))).toEqual([false, false, false, true]);
  });
  it('is the one that was used last, and never two at once', () => {
    const c = new Controller();
    c.read([pad(), null, pad({}, undefined, 2)], 0);
    c.read([pad(), null, pad({ X: 1 }, undefined, 2)], 16);
    expect(c.hit('X')).toBe(true);
    c.read([pad({ Y: 1 }), null, pad({ X: 1 }, undefined, 2)], 32); // somebody holds on to it
    expect([c.held('X'), c.held('Y')]).toEqual([true, false]);
    c.read([pad({ Y: 1 }), null, pad({}, undefined, 2)], 48);
    c.read([pad({ Y: 1 }), null, pad({}, undefined, 2)], 64);
    expect([c.held('X'), c.held('Y')]).toEqual([false, true]);
  });
  it('lets go of everything when it is unplugged', () => {
    const c = new Controller();
    c.read([pad({ RT: 1 }, [0, -1, 1, 0])], 0);
    c.read([null], 16);
    expect([c.there, c.busy, c.held('RT'), c.left, c.right]).toEqual([false, false, false, { x: 0, y: 0 }, { x: 0, y: 0 }]);
  });
  it('is understood without the help of the browser, triggers and cross among the sticks', () => {
    const c = new Controller(), raw = (axes: number[], down: number[] = []): Report => ({ index: 0, mapping: '', axes, buttons: Array.from({ length: 11 }, (_, i) => ({ value: Number(down.includes(i)) })) });
    c.read([raw([0, 0, -1, 0, 0, -1, 0, 0])], 0);
    expect([c.busy, c.right]).toEqual([false, { x: 0, y: 0 }]);
    c.read([raw([0, -1, -1, 1, 0, 1, 0, -1], [7, 9])], 16);
    expect([c.left, c.right]).toEqual([{ x: 0, y: 1 }, { x: 1, y: 0 }]);
    expect((['LT', 'RT', 'Menu', 'View', 'LS', 'RS', 'Up', 'Down'] as const).filter((k) => c.held(k))).toEqual(['RT', 'Menu', 'LS', 'Up']);
  });
});
