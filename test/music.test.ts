import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { Music } from '../src/audio/music.ts';
import { RATE, key } from '../src/audio/synth.ts';

/** Something that plays sounds, as far as the music is concerned. It notes when each of them was handed over and when it is to be heard. */
class Player {
  currentTime = 0;
  picture = 0;
  readonly made = new Map<object, number>();
  readonly played: { at: number; now: number; picture: number; ready: number }[] = [];
  private knob() { return { value: 0 }; }
  private node(more: object = {}) { return { connect: (to: unknown) => to, gain: this.knob(), pan: this.knob(), frequency: this.knob(), ...more }; }
  createGain() { return this.node(); }
  createConvolver() { return this.node(); }
  createStereoPanner() { return this.node(); }
  createBiquadFilter() { return this.node(); }
  createBuffer(_n: number, length: number) { const b = { length, copyToChannel: () => {} }; this.made.set(b, this.picture); return b; }
  createBufferSource() { const s: { buffer: object | null; connect(to: unknown): unknown; start(at: number): void } = { buffer: null, connect: (to) => to, start: (at) => { this.played.push({ at, now: this.currentTime, picture: this.picture, ready: this.made.get(s.buffer!)! }); } }; return s; }
}
const whole = (freq: number, seed: number) => { const steps = key(freq, new Rng(seed)); let n = 0; for (;;) { const { done, value } = steps.next(); n++; if (done) return { wave: value, n }; } };

describe('the music in the background', () => {
  it('has every note ready before it is due, and never works out more than a piece of one between two pictures', () => {
    const c = new Player(), music = new Music(c as unknown as AudioContext, {} as AudioNode), other = c.made.size;
    for (let i = 0; i < 60 * 240; i++) { c.picture++; c.currentTime += 1 / 60; music.update(1 / 60, { night: i > 7000 ? 1 : 0, under: 0 }); }
    expect(c.played.length).toBeGreaterThan(40);
    expect(c.made.size - other).toBeGreaterThan(5);
    for (const p of c.played) { expect(p.ready).toBeLessThan(p.picture); expect(p.at).toBeGreaterThanOrEqual(p.now); }
    const when = [...c.made.values()].slice(other);
    for (const [i, t] of when.entries()) if (i) expect(t - when[i - 1]!, 'a note takes several pictures').toBeGreaterThan(5);
  });
  it('plays on when pictures come so slowly that there is no time to prepare anything', () => {
    const c = new Player(), music = new Music(c as unknown as AudioContext, {} as AudioNode);
    for (let i = 0; i < 2 * 90; i++) { c.picture++; c.currentTime += 0.5; music.update(0.5, { night: 0, under: 1 }); }
    expect(c.played.length).toBeGreaterThan(20);
  });
});

describe('a note of the piano', () => {
  it('sounds as its overtones say, from the first moment to the last', () => {
    for (const freq of [65.4, 261.6, 880]) {
      const { wave, n } = whole(freq, 7), r = new Rng(7), bright = Math.min(1, 440 / freq), at = Array.from({ length: 900 }, (_, i) => 9000 + i * 200), slow = at.map(() => 0);
      let tones = 0;
      for (let k = 1; k <= 9; k++) {
        const f = freq * k * Math.sqrt(1 + 0.00035 * k * k), w = (2 * Math.PI * f) / RATE;
        if (f > 7000) break;
        tones++;
        const w2 = w * (1 + r.range(-0.0006, 0.0006)), p = r.next(), g = Math.exp(-(k - 1) * (0.78 - 0.25 * bright)) * (k % 7 === 0 ? 0.2 : 1), d = (2.3 / (1 + 0.42 * (k - 1))) * bright ** 0.35;
        at.forEach((i, j) => { slow[j]! += (Math.sin(i * w + p) + Math.sin(i * w2)) * g * 0.5 * Math.exp(-i / RATE / d); });
      }
      expect(n).toBe(tones + 1);
      // the same but for its loudness, which is set at the end
      const loud = Math.sqrt(at.reduce((s, i) => s + wave[i]! ** 2, 0) / slow.reduce((s, v) => s + v * v, 0));
      expect(loud).toBeGreaterThan(0.1);
      expect(Math.max(...at.map((i, j) => Math.abs(wave[i]! - slow[j]! * loud)))).toBeLessThan(2e-4);
      expect(wave.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeCloseTo(0.5, 5);
    }
  });
});
