import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import type { Bench } from '../src/audio/bench.ts';
import { Music } from '../src/audio/music.ts';
import { RATE, key } from '../src/audio/synth.ts';

/** Something that plays sounds, as far as the music is concerned. It notes when each of them was handed over and when it is to be heard. */
class Player {
  currentTime = 0;
  readonly played: { at: number; now: number; note: string }[] = [];
  private knob() { return { value: 0 }; }
  private node(more: object = {}) { return { connect: (to: unknown) => to, gain: this.knob(), pan: this.knob(), frequency: this.knob(), ...more }; }
  createGain() { return this.node(); }
  createConvolver() { return this.node(); }
  createStereoPanner() { return this.node(); }
  createBiquadFilter() { return this.node(); }
  createBuffer(_n: number, length: number) { return { length, copyToChannel: () => {} }; }
  createBufferSource() { const s = { buffer: null as { name: string } | null, connect: (to: unknown) => to, start: (at: number) => { this.played.push({ at, now: this.currentTime, note: s.buffer!.name }); } }; return s; }
  /** Notes in the order in which they were ordered, and when that was. */
  readonly ordered = new Map<string, number>();
  /** Has whatever was ordered at least so many seconds ago. */
  bench(needs: number): Pick<Bench, 'ask' | 'soon'> {
    return { soon: (name) => { if (!this.ordered.has(name)) this.ordered.set(name, this.currentTime); }, ask: (name, f) => { if (this.currentTime - (this.ordered.get(name) ?? Infinity) >= needs) f({ name } as unknown as AudioBuffer); } };
  }
}
const music = (c: Player, needs = 1.5) => new Music(c as unknown as AudioContext, {} as AudioNode, c.bench(needs));

describe('the music in the background', () => {
  it('orders its notes long before they are due, the first ones first, and plays them in time', () => {
    const c = new Player(), m = music(c), first: string[] = [];
    let due = 0;
    for (let i = 0; i < 60 * 240; i++) { c.currentTime += 1 / 60; m.update(1 / 60, { night: i > 7000 ? 1 : 0, under: 0 }); }
    expect(c.played.length).toBeGreaterThan(40);
    expect(c.ordered.size).toBeGreaterThan(5);
    for (const p of c.played) { expect(p.at).toBeGreaterThanOrEqual(p.now); expect(p.at).toBeGreaterThanOrEqual(due); due = p.at; if (!first.includes(p.note)) first.push(p.note); }
    expect(first).toEqual([...c.ordered.keys()].slice(0, first.length));
    expect([...c.ordered.keys()].every((k) => /^felt:\d+$/.test(k))).toBe(true);
  });
  it('leaves out what was not ready in time, and is quiet while somebody plays a record', () => {
    const slow = new Player(), m = music(slow, 6), c = new Player(), n = music(c);
    for (let i = 0; i < 60 * 60; i++) for (const [p, k] of [[slow, m], [c, n]] as const) { p.currentTime += 1 / 60; k.update(1 / 60, { night: 0, under: 0, other: p === c && i > 60 * 20 }); }
    expect(slow.played.length).toBeGreaterThan(10);
    expect(Math.min(...slow.played.map((p) => p.at))).toBeGreaterThan(14 + 6);
    expect(c.played.length).toBeGreaterThan(3);
    expect(Math.max(...c.played.map((p) => p.now))).toBeLessThan(20.1);
  });
  it('plays on when there are only two pictures a second', () => {
    const c = new Player(), m = music(c);
    for (let i = 0; i < 2 * 90; i++) { c.currentTime += 0.5; m.update(0.5, { night: 0, under: 1 }); }
    expect(c.played.length).toBeGreaterThan(20);
  });
});

describe('a note of the piano', () => {
  it('sounds as its overtones say, from the first moment to the last', () => {
    for (const freq of [65.4, 261.6, 880]) {
      const wave = key(freq, new Rng(7)), r = new Rng(7), bright = Math.min(1, 440 / freq), at = Array.from({ length: 900 }, (_, i) => 9000 + i * 200), slow = at.map(() => 0);
      for (let k = 1; k <= 9; k++) {
        const f = freq * k * Math.sqrt(1 + 0.00035 * k * k), w = (2 * Math.PI * f) / RATE;
        if (f > 7000) break;
        const w2 = w * (1 + r.range(-0.0006, 0.0006)), p = r.next(), g = Math.exp(-(k - 1) * (0.78 - 0.25 * bright)) * (k % 7 === 0 ? 0.2 : 1), d = (2.3 / (1 + 0.42 * (k - 1))) * bright ** 0.35;
        at.forEach((i, j) => { slow[j]! += (Math.sin(i * w + p) + Math.sin(i * w2)) * g * 0.5 * Math.exp(-i / RATE / d); });
      }
      // the same but for its loudness, which is set at the end
      const loud = Math.sqrt(at.reduce((s, i) => s + wave[i]! ** 2, 0) / slow.reduce((s, v) => s + v * v, 0));
      expect(loud).toBeGreaterThan(0.1);
      expect(Math.max(...at.map((i, j) => Math.abs(wave[i]! - slow[j]! * loud)))).toBeLessThan(2e-4);
      expect(wave.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeCloseTo(0.5, 5);
    }
  });
});
