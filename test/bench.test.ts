import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bench } from '../src/audio/bench.ts';
import { made } from '../src/audio/making.ts';
import { RATE, type Wave } from '../src/audio/synth.ts';
import { SOUNDS } from '../src/audio/voices.ts';

/** Somebody who makes sounds, and only does so when told. */
class Hand {
  static all: Hand[] = [];
  onmessage: ((e: { data: Wave | null }) => void) | null = null;
  onerror: ((e: { message: string; preventDefault(): void }) => void) | null = null;
  readonly orders: string[] = [];
  gone = false;
  constructor() { Hand.all.push(this); }
  postMessage(name: string) { this.orders.push(name); }
  terminate() { this.gone = true; }
  done(w: Wave | null = new Float32Array([0.5, 0.25])) { this.onmessage!({ data: w }); }
}
const ctx = { createBuffer: (_n: number, length: number, sampleRate: number) => { const got = new Float32Array(length); return { length, sampleRate, got, copyToChannel: (w: Wave) => got.set(w) } as unknown as AudioBuffer; } };
const hand = () => Hand.all[0]!;

beforeEach(() => { Hand.all = []; vi.stubGlobal('Worker', Hand); vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] }); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('the bench where sounds are made', () => {
  it('makes each of them once and keeps it', () => {
    const b = new Bench((n) => (n === 'dull' ? 100 : 200)), got: AudioBuffer[] = [];
    b.ask('a', (s) => got.push(s));
    expect(hand().orders).toEqual([]); // nothing can be heard yet
    b.open(ctx);
    expect(hand().orders).toEqual(['a']);
    b.ask('a', (s) => got.push(s));
    hand().done();
    expect(got.length).toBe(2);
    expect(got[0]).toBe(got[1]);
    expect([...(got[0] as unknown as { got: Wave }).got]).toEqual([0.5, 0.25]);
    b.ask('a', (s) => got.push(s)); // now it is there at once
    expect([got.length, b.get('a') === got[0], hand().orders.length]).toEqual([3, true, 1]);
    b.ask('dull', () => {}); hand().done();
    expect([b.get('a')!.sampleRate, b.get('dull')!.sampleRate]).toEqual([200, 100]);
  });
  it('does what is needed right now before what may be needed later, one after the other', () => {
    const b = new Bench(() => RATE);
    b.open(ctx);
    for (const n of ['later 1', 'later 2', 'later 1']) b.soon(n);
    b.ask('wind', () => {}, Infinity); b.ask('step', () => {}); b.ask('shout', () => {}, 100); b.ask('later 2', () => {}, 50);
    for (let i = 0; i < 5; i++) hand().done();
    expect(hand().orders).toEqual(['later 1', 'later 2', 'shout', 'step', 'wind']);
    b.soon('step');
    expect(hand().orders.length).toBe(5);
  });
  it('does not come up with a sound when its moment is over, but has it the next time', () => {
    const b = new Bench(() => RATE), heard: string[] = [];
    b.open(ctx);
    b.ask('slow', () => heard.push('slow')); b.ask('soon over', () => heard.push('soon over')); b.ask('wind', () => heard.push('wind'), Infinity);
    vi.advanceTimersByTime(400);
    b.ask('fresh', () => heard.push('fresh'));
    for (let i = 0; i < 4; i++) hand().done();
    expect(hand().orders).toEqual(['slow', 'fresh', 'wind', 'soon over']);
    expect(heard).toEqual(['fresh', 'wind']);
    expect(b.get('soon over')).not.toBeNull();
  });
  it('is not held up by a name that nobody knows', () => {
    const b = new Bench(() => RATE), warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let heard = 0;
    b.open(ctx);
    b.ask('nonsense', () => heard++); b.ask('step', () => heard++);
    hand().done(null); hand().done();
    b.ask('nonsense', () => heard++);
    expect([heard, hand().orders, warn.mock.calls.length]).toEqual([1, ['nonsense', 'step'], 1]);
    warn.mockRestore();
  });
  it('makes them itself where nobody can help', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const how of ['none', 'broken'] as const) {
      Hand.all = [];
      if (how === 'none') vi.stubGlobal('Worker', class { constructor() { throw new Error('not here'); } }); else vi.stubGlobal('Worker', Hand);
      const b = new Bench(() => RATE), heard: string[] = [];
      b.open(ctx);
      b.ask('step:grass:0', () => heard.push('step'), 5000); b.soon('sound:pop:0');
      if (how === 'broken') { hand().onerror!({ message: 'it does not load', preventDefault: () => {} }); expect(hand().gone).toBe(true); }
      vi.useRealTimers();
      await vi.waitFor(() => { expect([heard, !!b.get('sound:pop:0')], how).toEqual([['step'], true]); }, { timeout: 4000 });
      vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] });
    }
    warn.mockRestore();
  });
});

describe('a sound', () => {
  const peak = (w: Wave) => w.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  it('is known by its name, and always the same', () => {
    for (const name of ['step:grass:0', 'hoof:stone:1', 'dig:wood:2', 'break:leaf:3', 'put:glass:4', 'sound:click:0', 'voice:wolf:howl:1', 'voice:cow:idle:3', 'bird:robin:song:2', 'bird:large:wings:0', 'hum:bee', 'hum:hearth', 'piano:60', 'felt:60', 'note:harp:12', 'record:fiddle:72', 'song:4', 'owl:2', 'cricket:1', 'frog:3', 'drip:0', 'air:wind', 'air:leaves', 'air:water', 'air:deep', 'air:rush', 'air:rain', 'air:drops']) {
      const w = made(name)!, again = made(name)!;
      expect(w, name).not.toBeNull();
      expect(w.length, name).toBeGreaterThan(400);
      expect(w.every(Number.isFinite), name).toBe(true);
      expect(peak(w), name).toBeGreaterThan(0.02);
      expect(again, name).toEqual(w);
    }
    expect(made('step:grass:0')).not.toEqual(made('step:grass:1'));
    expect(made('air:wind')!.slice(0, 5000)).not.toEqual(made('air:deep')!.slice(0, 5000));
  });
  it('of the kind that has no name is none', () => { for (const name of ['', 'sound:nonsense:0', 'air:nothing', 'nothing:at:all']) expect(made(name), name).toBeNull(); });
  it('has a name for everything the game may play', () => { for (const k of Object.keys(SOUNDS)) expect(k, 'names are taken apart at the colons').not.toMatch(/[:_]\d*$|:/); });
});
