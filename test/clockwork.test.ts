import { afterEach, describe, expect, it, vi } from 'vitest';
import { Clockwork, type Pulse, type Works } from '../src/cloud/clockwork.ts';

/**
 * The clock of the platform the public servers run on, as it was measured there: it stands still while something is being done, tells the truth once something comes
 * in from outside, and never gets past the earliest timer that has not been dealt with. Whatever is ready first is dealt with first, but timers ring in order.
 * On some computers it also leaves out the time that work takes, and only makes up for that now and then, in a leap.
 */
class Platform {
  real = 1e12;
  /** How often it leaps, in ms, 0 = it does not leave out anything. */
  leaps = 0;
  private behind = 0;
  private leapt = this.real;
  private entered = this.real;
  private seen = 0;
  private ids = 0;
  private ringing = 0;
  private readonly timers = new Map<number, { at: number; made: number; f: () => void }>();
  constructor() {
    vi.spyOn(Date, 'now').mockImplementation(() => this.now());
    vi.stubGlobal('setTimeout', (f: () => void, ms = 0) => { this.timers.set(++this.ids, { at: this.now() + Math.max(0, Math.trunc(ms)), made: this.real, f }); return this.ids; });
    vi.stubGlobal('clearTimeout', (id?: number) => { if (id !== this.ringing) this.timers.delete(id!); });
  }
  private get first() { let id = 0, at = Infinity, ready = Infinity; for (const [k, t] of this.timers) if (t.at < at) { at = t.at; id = k; ready = Math.max(at + this.behind, t.made); } return { id, at, ready }; }
  private now() { return (this.seen = Math.max(this.seen, Math.floor(Math.min(this.entered, this.first.at)))); }
  /** Something is being done. */
  work(ms: number) { this.real += ms; if (this.leaps) this.behind += ms; }
  private enter(t: number, rings = 0) { this.real = Math.max(this.real, t); if (this.real - this.leapt > this.leaps) { this.leapt = this.real; this.behind = 0; } this.behind = Math.min(this.behind, this.real - rings); this.entered = this.real - this.behind; }
  /** Lets so much time pass. `words`: what comes in, and when. */
  run(ms: number, words: { at: number; f: () => void }[] = []) {
    const end = this.real + ms, said = words.map(({ at, f }) => ({ at: this.real + at, f })).sort((a, b) => a.at - b.at);
    for (;;) {
      const { id, at, ready } = this.first, word = said[0], next = Math.min(ready, word?.at ?? Infinity), rings = ready < (word?.at ?? Infinity);
      if (next > end) { this.enter(end); return; }
      this.enter(next, rings ? at : 0);
      if (rings) { this.ringing = id; this.timers.get(id)!.f(); this.timers.delete(id); this.ringing = 0; } else { said.shift(); word!.f(); }
    }
  }
}

/** A world whose ticks and bits of land take as long as one likes. */
class World implements Works {
  waiting = 0;
  crowd = 1;
  heavy = 3;
  readonly ticks: number[] = [];
  readonly bits: number[] = [];
  /** The rest before each piece of work. */
  readonly rests: number[] = [];
  private over = -Infinity;
  private readonly p: Platform;
  constructor(p: Platform) { this.p = p; }
  private work(ms: number) { this.rests.push(this.p.real - this.over); this.p.work(ms); this.over = this.p.real; }
  tick() { this.ticks.push(this.p.real); this.work(this.heavy); }
  raise() { this.waiting--; this.bits.push(this.p.real); this.work(10); }
}
const everybody: Pulse[] = Array.from({ length: 32 }, () => ({ at: 0 }));
/** What so many people say who report twenty times a second, over a network that is not quite even. */
const chatter = (people: number, ms: number, heard: Clockwork['heard']) => Array.from({ length: people }, (_, i) => Array.from({ length: ms / 50 }, (_, k) => ({ at: k * 50 + ((i * 17) % 50) + ((k * 7 + i * 3) % 9), f: () => heard(everybody[i]!) }))).flat();
const gaps = (l: number[]) => l.slice(1).map((t, i) => t - l[i]!);

describe('the clockwork of a public server', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  const make = (more: Partial<World> = {}, leaps = 0) => { const p = new Platform(), w = Object.assign(new World(p), more), c = new Clockwork(w); p.leaps = leaps; for (const q of everybody) q.at = 0; c.start(Date.now()); return { p, w, c }; };

  it('ticks twenty times a second while land is raised for somebody who has just come', () => {
    const { p, w, c } = make({ waiting: 1000 });
    p.run(10000, chatter(1, 10000, c.heard));
    expect(w.ticks.length).toBeGreaterThanOrEqual(199);
    expect(w.ticks.length).toBeLessThanOrEqual(201);
    expect(Math.max(...gaps(w.ticks))).toBeLessThan(75);
    expect(w.bits.length).toBeGreaterThan(110);
    expect(w.bits.length).toBeLessThan(125);
    expect(Math.min(...w.rests)).toBeGreaterThanOrEqual(4);
  });
  it('keeps up with a crowd in a world that takes most of the time, and still raises some land', () => {
    const { p, w, c } = make({ waiting: 1000, crowd: 16, heavy: 32 });
    p.run(10000, chatter(16, 10000, c.heard));
    expect(w.ticks.length).toBeGreaterThanOrEqual(198);
    expect(Math.max(...gaps(w.ticks))).toBeLessThan(110);
    expect(w.bits.length).toBeGreaterThan(15);
    expect(Math.min(...w.rests)).toBeGreaterThanOrEqual(4);
  });
  it('gets slower instead of falling silent when it is all too much', () => {
    const { p, w, c } = make({ waiting: 1000, crowd: 32, heavy: 70 });
    p.run(10000, chatter(32, 10000, c.heard));
    expect(w.ticks.length).toBeGreaterThan(100);
    expect(w.bits.length).toBeGreaterThan(5);
    expect(Math.min(...w.rests)).toBeGreaterThanOrEqual(4);
    w.heavy = 3; w.waiting = 0; w.ticks.length = 0;
    p.run(10000, chatter(32, 10000, c.heard));
    expect(w.ticks.length).toBeLessThan(225); // it does not hurry after all that time
    expect(gaps(w.ticks.slice(-50)).every((g) => Math.abs(g - 50) < 10)).toBe(true);
  });
  it('also ticks when nobody says anything, and stops when it is told to', () => {
    const { p, w, c } = make({ waiting: 5, crowd: 0 });
    p.run(5000);
    expect(w.ticks.length).toBeGreaterThanOrEqual(99);
    expect(w.bits).toHaveLength(5);
    c.stop();
    w.ticks.length = 0;
    p.run(1000, chatter(2, 1000, c.heard));
    expect(w.ticks).toHaveLength(0);
  });
  it.each([1, 2, 4, 16])('is not fooled by a clock that leaves out the time that work takes, with %i people', (crowd) => {
    const { p, w, c } = make({ waiting: 300, crowd, heavy: 4 + crowd / 2 }, 2300);
    p.run(20000, chatter(crowd, 20000, c.heard));
    expect(w.ticks.length).toBeGreaterThanOrEqual(396);
    expect(w.ticks.length).toBeLessThanOrEqual(402);
    expect(Math.max(...gaps(w.ticks))).toBeLessThan(110);
    expect(w.waiting).toBeLessThan(120);
    expect(c.lost).toBe(0);
    expect(w.rests.filter((r) => r < 4).length).toBeLessThan(10); // each leap may cut one short
  });
  it.each([0, 2300])('keeps its pace while several people talk, each of whom says something fifty times a second (clock leaps every %i ms)', (leaps) => {
    const { p, w, c } = make({ waiting: 300, crowd: 16, heavy: 12 }, leaps);
    // passing a voice on takes a moment as well
    const voices = Array.from({ length: 5 }, (_, i) => Array.from({ length: 1000 }, (_, k) => ({ at: k * 20 + ((i * 7) % 20) + ((k * 5 + i) % 6), f: () => { p.work(0.15); c.heard(null); } }))).flat();
    p.run(20000, [...chatter(16, 20000, c.heard), ...voices]);
    expect(w.ticks.length).toBeGreaterThanOrEqual(396);
    expect(w.ticks.length).toBeLessThanOrEqual(402);
    expect(Math.max(...gaps(w.ticks))).toBeLessThan(110);
    expect(w.waiting).toBeLessThan(120);
    expect(c.lost).toBe(0);
  });
  it('does not run faster when nobody but those who talk is heard', () => {
    const { p, w, c } = make({ crowd: 2 });
    p.run(10000, Array.from({ length: 1000 }, (_, k) => ({ at: k * 10, f: () => c.heard(null) })));
    expect(w.ticks.length).toBeGreaterThanOrEqual(199);
    expect(w.ticks.length).toBeLessThanOrEqual(201);
  });
  it('does not run faster for somebody whose page does', () => {
    const { p, w, c } = make({ crowd: 3 }), fast = Array.from({ length: 6000 }, (_, k) => ({ at: 500 + k * 1.5, f: () => c.heard(everybody[31]!) }));
    p.run(10000, [...chatter(2, 10000, c.heard), ...fast]);
    expect(w.ticks.length).toBeLessThan(204);
    w.crowd = 1; w.ticks.length = 0;
    p.run(20000, fast); // alone they gain three seconds, once
    expect(w.ticks.length).toBeLessThan(465);
    w.ticks.length = 0;
    p.run(5000, chatter(1, 5000, c.heard)); // and nobody has to wait for that afterwards
    expect(Math.max(...gaps(w.ticks))).toBeLessThan(75);
  });
  it('does not hurry when the network brings what was held up all at once', () => {
    const { p, w, c } = make({ crowd: 1 }), late = chatter(1, 10000, c.heard).map((q) => (q.at > 4000 && q.at < 4700 ? { ...q, at: 4700 } : q));
    p.run(10000, late);
    expect(w.ticks.length).toBeLessThan(204);
    expect(Math.min(...gaps(w.ticks))).toBeGreaterThan(20);
  });
  it('does not hurry after what the world missed while everything was held up', () => {
    const { p, w, c } = make();
    p.run(1000, chatter(1, 1000, c.heard));
    p.real += 3000;
    w.ticks.length = 0;
    p.run(5000, chatter(1, 5000, c.heard));
    expect(w.ticks.length).toBeLessThan(105);
    expect(c.lost).toBeGreaterThan(2900);
  });
});
