import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNS, Wheel, spokeAt, type Spoke } from '../src/headset/wheel.ts';
import { openCanvas, watch, type Canvas } from './canvas.ts';

/** Leans that far in a direction, in degrees from the top, like the hands of a clock. */
const lean = (deg: number, far = 1): [number, number] => [Math.sin((deg * Math.PI) / 180) * far, Math.cos((deg * Math.PI) / 180) * far];

describe('which way a wheel is turned', () => {
  it('has the first one at the top and the others like the hours of a clock', () => {
    expect([lean(0), lean(90), lean(180), lean(270)].map(([x, y]) => spokeAt(x, y, 4))).toEqual([0, 1, 2, 3]);
    for (let n = 2; n <= 8; n++) for (let i = 0; i < n; i++) for (const off of [-0.45, 0, 0.45]) expect(spokeAt(...lean(((i + off) * 360) / n), n)).toBe(i);
  });
  it('means nothing near the middle, and lets go a little later than it takes hold', () => {
    for (let deg = 0; deg < 360; deg += 30) expect(spokeAt(...lean(deg, 0.3), 8)).toBe(-1);
    expect(spokeAt(...lean(90, 0.4), 4)).toBe(1);
    expect([0.3, 0.25, 0.2, 0].map((far) => spokeAt(...lean(90, far), 4, 1))).toEqual([1, 1, -1, -1]);
  });
  it('does not flicker between two of them', () => {
    expect([42, 48, 54, 57].map((deg) => spokeAt(...lean(deg), 4, 0))).toEqual([0, 0, 0, 1]); // the border is at 45 degrees
    expect([48, 42, 36, 33].map((deg) => spokeAt(...lean(deg), 4, 1))).toEqual([1, 1, 1, 0]);
    expect([-48, -57].map((deg) => spokeAt(...lean(deg), 4, 0))).toEqual([0, 3]); // the same across the top
    expect(spokeAt(...lean(100), 4, 7)).toBe(1); // one that is not there any more
  });
  it('gets along without anything to do', () => { expect(spokeAt(1, 0, 0)).toBe(-1); expect(spokeAt(0.5, 0.5, 1)).toBe(0); });
});

describe('the wheel', () => {
  beforeEach(openCanvas);
  afterEach(() => { vi.unstubAllGlobals(); });
  const setup = () => {
    const wheel = new Wheel(), done: string[] = [], look = watch(wheel.panel);
    const all = ['Drop one', 'Write to everybody', 'Who is here', 'Pause menu'].map((name, i): Spoke => ({ name, glyph: SIGNS.drop, off: i === 2, act: () => { done.push(`${name}${wheel.panel.shown ? ' too early' : ''}`); } }));
    return { wheel, done, look, all };
  };

  it('does what is lit up once it has closed', () => {
    const { wheel, done, look, all } = setup();
    wheel.open(all);
    expect(wheel.panel.shown).toBe(true);
    look(); wheel.lean(...lean(90));
    expect(look().text).toBe('Write to everybody');
    expect([wheel.choose(), wheel.panel.shown, done]).toEqual([true, false, ['Write to everybody']]);
  });
  it('comes back when the browser has taken its canvas away', () => {
    const { wheel, look, all } = setup();
    wheel.open(all); wheel.lean(...lean(90)); look();
    (wheel.panel.canvas as unknown as Canvas).lose();
    expect(look()).toEqual({ n: 1, text: 'Write to everybody' });
  });
  it('does nothing when nothing is lit up, or when that cannot be done now', () => {
    const { wheel, done, look, all } = setup();
    wheel.open(all); wheel.lean(...lean(90)); wheel.lean(0, 0);
    expect([wheel.choose(), wheel.panel.shown]).toEqual([false, false]);
    wheel.open(all); look(); wheel.lean(...lean(180));
    expect(look().text).toBe('Who is here'); // it says so all the same
    expect([wheel.choose(), wheel.panel.shown]).toEqual([false, false]);
    wheel.open(all); wheel.lean(...lean(0)); wheel.close();
    expect([wheel.choose(), wheel.panel.shown, done]).toEqual([false, false, []]);
  });
  it('forgets what was lit up before', () => { const { wheel, all } = setup(); wheel.open(all); wheel.lean(...lean(0)); wheel.close(); wheel.open(all); expect(wheel.choose()).toBe(false); });
  it('is painted when another one lights up, and not before', () => {
    const { wheel, look, all } = setup();
    wheel.open(all);
    expect(look().n).toBe(1);
    for (let deg = -30; deg <= 30; deg += 5) wheel.lean(...lean(deg));
    expect(look().n).toBe(1);
    wheel.lean(...lean(90)); wheel.lean(0, 0);
    expect(look().n).toBe(2);
  });
  it('breaks a long name into lines that are about as long as each other', () => {
    const { wheel, look } = setup();
    wheel.open([{ name: 'See who is here', act: () => {} }, { name: 'Incomprehensibilities', act: () => {} }]);
    look(); wheel.lean(0, 1);
    expect((wheel.panel.canvas as unknown as { wrote: string[] }).wrote).toEqual(['See who', 'is here']); // and not three words above one
    look(); wheel.lean(0, -1);
    expect(look().text).toBe('Incomprehensibilities'); // in smaller letters
  });
});
