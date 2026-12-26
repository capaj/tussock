import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { between } from '../src/game/physics.ts';
import { Earshot, type Throat } from '../src/server/earshot.ts';
import type { Guest } from '../src/server/guest.ts';
import { arrived } from '../src/voicechat/files.ts';
import { Flow } from '../src/voicechat/flow.ts';
import { Gate, loudness } from '../src/voicechat/gate.ts';
import { Codec } from '../src/voicechat/opus.ts';
import { FAR, FRAME, GOT, HEAD, HUSH, KNOCK, LAST, LONGEST, NEAR, PIECE, RATE, TALK, WHISPER, ahead, carries, got, two } from '../src/voicechat/packet.ts';
import { Resampler } from '../src/voicechat/rate.ts';
import { PLAIN, free, keyOf, loadTaste, nameOf, setWays, storeTaste, waysOf } from '../src/voicechat/taste.ts';
import { VoiceChat } from '../src/voicechat/voicechat.ts';
import * as B from '../src/world/blocks.ts';

/** Something like a voice: a low note with overtones, `loud` at its highest. */
const note = (samples: number, rate = RATE, pitch = 140, loud = 0.3) => Float32Array.from({ length: samples }, (_, i) => { const p = (2 * Math.PI * pitch * i) / rate; return (loud / 1.6) * (Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.3 * Math.sin(3 * p)); });
const power = (s: ArrayLike<number>, from = 0, to = s.length) => { let v = 0; for (let i = from; i < to; i++) v += s[i]! ** 2; return Math.sqrt(v / (to - from)); };
/** How many waves there are in a second. */
const pitch = (s: ArrayLike<number>, rate: number, from: number, to: number) => { let n = 0, first = 0, last = 0; for (let i = from + 1; i < to; i++) if (s[i - 1]! < 0 && s[i]! >= 0) { if (!n++) first = i; last = i; } return ((n - 1) * rate) / (last - first); };

// ------------------------------------------------------------ the server

class Tube implements Throat {
  readonly heard: Uint8Array[] = [];
  why: string | null = null;
  send(d: Uint8Array) { this.heard.push(d.slice()); }
  close(why: string) { this.why ??= why; }
  get voices() { return this.heard.filter((d) => d[0] === TALK).map((d) => d[4]!); }
}

describe('who hears whom', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const person = (id: number, x = 0, more: Partial<Guest> = {}) => ({ id, here: true, dead: false, spoke: 0, body: { x, y: 70, z: 0 }, ...more }) as unknown as Guest;
  /** Somebody turns voice chat on. */
  const comes = (e: Earshot, g: Guest) => {
    const tube = new Tube(), ear = e.meet(tube)!;
    e.hear(ear, e.word(g));
    return Object.assign(tube, { g, ear, say: (flags = 0, times = 1) => { for (let i = 0; i < times; i++) e.hear(ear, Uint8Array.of(TALK, flags, 0, i & 255, 99, 1, 2, 3)); } });
  };
  const make = (on = true) => { const told: (number[] | null)[] = [], e: Earshot = new Earshot(on, () => told.push(e.who)); return { e, told }; };

  it('carries a voice 48 blocks far, and half as far when it is whispered', () => {
    const { e } = make(), a = comes(e, person(1)), near = comes(e, person(2, -NEAR + 1)), away = comes(e, person(3, FAR - 1)), gone = comes(e, person(4, FAR + 1));
    a.say();
    expect([near.voices, away.voices, gone.voices, a.voices]).toEqual([[1], [1], [], []]);
    a.say(WHISPER);
    expect([near.voices, away.voices, gone.voices]).toEqual([[1, 1], [1], []]);
    gone.g.body.x = 40;
    a.say();
    expect(gone.voices).toEqual([1]);
    expect([0, 12, 24, 47.9, 48, 100].map((d) => +carries(d, false).toFixed(3))).toEqual([1, 0.75, 0.5, 0.002, 0, 0]);
    expect([0, 12, 24].map((d) => carries(d, true))).toEqual([1, 0.5, 0]);
  });
  it('passes on what was said as it is, but says itself whose voice that is', () => {
    const { e } = make(), a = comes(e, person(7)), b = comes(e, person(2, 5));
    e.hear(a.ear, Uint8Array.of(TALK, WHISPER | LAST, 1, 2, 99, 50, 60, 70));
    expect([...b.heard.at(-1)!]).toEqual([TALK, WHISPER | LAST, 1, 2, 7, 50, 60, 70]);
    expect(a.g.spoke).toBe(Date.now());
  });
  it('hears neither the dead nor those who are not in the world yet, and those hear nothing either', () => {
    const { e } = make(), a = comes(e, person(1)), b = comes(e, person(2, 3));
    Object.assign(a.g, { dead: true }); a.say(); expect(b.voices).toEqual([]);
    b.say(); expect(a.voices).toEqual([2]); // the dead still hear what goes on around them
    Object.assign(a.g, { dead: false, here: false }); a.say(); b.say();
    expect([a.voices, b.voices]).toEqual([[2], []]);
  });
  it('does not even send the voice of somebody who is muted', () => {
    const { e } = make(), a = comes(e, person(1)), b = comes(e, person(2, 3)), c = comes(e, person(3, 3));
    e.hear(b.ear, Uint8Array.of(HUSH, 1, 1)); a.say();
    expect([b.voices, c.voices]).toEqual([[], [1]]);
    e.hear(b.ear, Uint8Array.of(HUSH, 1, 0)); a.say();
    expect(b.voices).toEqual([1]);
    e.hear(b.ear, Uint8Array.of(HUSH, 1, 1)); e.leave(a.g);
    comes(e, person(1)).say(); // somebody else has the number now
    expect(b.voices).toEqual([1, 1]);
  });
  it('opens a line only for a word it has given out, once and soon', () => {
    const { e, told } = make(), a = person(1), late = e.word(a), word = e.word(a), first = new Tube(), again = new Tube(), old = new Tube(), slow = new Tube(), quiet = new Tube();
    expect(late).not.toBe(word);
    e.hear(e.meet(old)!, late); expect(old.why).toContain('opens nothing'); // only the last word counts
    e.hear(e.meet(first)!, word); expect([first.why, e.who]).toEqual([null, [1]]);
    e.hear(e.meet(again)!, word); expect(again.why).toContain('opens nothing');
    const next = e.word(person(2)); vi.advanceTimersByTime(31000);
    e.hear(e.meet(slow)!, next); expect(slow.why).toContain('opens nothing');
    e.meet(quiet); vi.advanceTimersByTime(9000); e.tick();
    expect(quiet.why).toBe('No answer');
    expect(told).toEqual([[1], []]); // the first one has not said anything for forty seconds either
  });
  it('listens to nobody who has not said a word yet, and only lets a few of them wait', () => {
    const { e } = make(), a = comes(e, person(1)), stranger = new Tube(), ear = e.meet(stranger)!;
    e.hear(ear, Uint8Array.of(TALK, 0, 0, 1, 1, 5, 5)); e.hear(ear, Uint8Array.of(KNOCK));
    expect([a.voices, stranger.heard]).toEqual([[], []]);
    const crowd = Array.from({ length: 40 }, () => new Tube()); for (const t of crowd) e.meet(t);
    expect(crowd.filter((t) => t.why === null)).toHaveLength(23);
  });
  it('puts a new line in the place of the old one, and hangs up when somebody leaves the world', () => {
    const { e, told } = make(), g = person(1), a = comes(e, g), again = comes(e, g), b = comes(e, person(2, 3));
    expect(a.why).toContain('new line');
    e.over(a.ear); a.say(); expect(e.who).toEqual([1, 2]);
    b.say(); expect([a.voices, again.voices]).toEqual([[], [2]]);
    const word = e.word(g), late = new Tube(); e.leave(g);
    e.hear(e.meet(late)!, word);
    expect([again.why, e.who, late.why]).toEqual(['', [2], expect.stringContaining('opens nothing')]);
    expect(told).toEqual([[1], [1, 2], [2]]);
  });
  it('is switched off for everybody by whoever runs the server, and on again', () => {
    const { e, told } = make(), a = comes(e, person(1)), b = comes(e, person(2)), word = e.word(person(3)), t = new Tube();
    e.allow(false); e.allow(false);
    expect([a.why, b.why, e.who, e.word(a.g), told.at(-1), told.length]).toEqual(['', '', null, '', null, 3]);
    expect(e.meet(t)).toBe(null); expect(t.why).toContain('Nobody can talk here');
    e.allow(true); expect([e.who, told.at(-1)]).toEqual([[], []]);
    const c = new Tube(); e.hear(e.meet(c)!, word); expect(c.why).toContain('opens nothing');
    expect(make(false).e.who).toBe(null);
  });
  it('tells whoever talks what has arrived, and gives back every knock', () => {
    const { e } = make(), a = comes(e, person(1));
    a.say(0, 12); e.hear(a.ear, Uint8Array.of(KNOCK, 5));
    expect(a.heard.map((d) => [...d])).toEqual([[...got(5)], [...got(10)], [KNOCK, 5]]);
    expect(got(700)[0]).toBe(GOT); expect(two(got(700), 1)).toBe(700);
  });
  it('leaves out what would only pile up on a slow line, and goes on once it has caught up', () => {
    const { e } = make(), a = comes(e, person(1)), b = comes(e, person(2, 3)), c = comes(e, person(3, 3)), more = comes(e, person(4, 3));
    a.say(0, 60);
    expect(b.voices).toHaveLength(45);
    e.hear(b.ear, got(30)); e.tick(); a.say(0, 60);
    expect(b.voices).toHaveLength(75);
    e.tick(); a.say(); more.say(0, 5); expect(b.voices.filter((id) => id === 4)).toHaveLength(5); // whoever speaks at the same time gets room of their own
    for (let i = 0; i < 40; i++) { e.tick(); a.say(0, 25); e.hear(c.ear, got(c.voices.length & 0xffff)); }
    expect(c.voices.filter((id) => id === 1).length).toBeGreaterThan(1000); // who keeps up misses nothing
  });
  it('takes a few pieces more at once, drops what is too much, and throws out whoever floods it', () => {
    const { e } = make(), a = comes(e, person(1)), b = comes(e, person(2, 3));
    const hear = (n: number) => { const was = b.voices.length; for (let i = 0; i < n; i++) { a.say(); if (i % 5 === 0) e.hear(b.ear, got(b.voices.length)); } return b.voices.length - was; };
    expect(hear(100)).toBe(100); e.tick(); expect(hear(300)).toBe(120); expect(a.why).toBe(null); e.tick(); expect(hear(50)).toBe(50);
    e.tick(); hear(601);
    expect([a.why, e.who]).toEqual(['Too much at once', [2]]);
    for (let i = 0; i < 601; i++) e.hear(b.ear, Uint8Array.of(KNOCK)); // and it does not matter with what
    expect([b.why, e.who]).toEqual(['Too much at once', []]);
  });
  it('is not thrown off by nonsense', () => {
    const { e } = make(), a = comes(e, person(1)), b = comes(e, person(2, 3));
    for (const d of [[], [TALK], [TALK, 0, 0], [GOT], [HUSH, 1], [77, 1, 2], Array(20).fill(KNOCK), [TALK, ...Array(HEAD + LONGEST).fill(1)]] as number[][]) e.hear(a.ear, Uint8Array.from(d));
    e.hear(a.ear, 'hello');
    expect([a.why, b.heard, a.heard]).toEqual([null, [], []]);
    a.say(); expect(b.voices).toEqual([1]);
  });
});

// ------------------------------------------------------------ on the way

describe('speech on its way', () => {
  let codec: Codec;
  beforeAll(async () => { codec = await Codec.from(readFileSync('src/voicechat/opus.wasm')); });
  const pack = (s: Float32Array) => { const out: Uint8Array[] = [], to = new Uint8Array(HEAD + LONGEST); codec.breathe(); for (let i = 0; i + FRAME <= s.length; i += FRAME) { const n = codec.pack(s.subarray(i, i + FRAME), to, HEAD); out.push(to.slice(HEAD, HEAD + n)); } return out; };

  it('takes little room and comes out as it went in', () => {
    const said = note(RATE), all = pack(said), ear = codec.ear(), heard = new Float32Array(RATE);
    all.forEach((p, i) => heard.set(codec.unpack(ear, p)!, i * FRAME));
    expect(all).toHaveLength(50);
    expect(all.reduce((s, p) => s + p.length, 0)).toBeLessThan(5000); // 40 kbit/s
    expect(Math.abs(pitch(heard, RATE, 9600, RATE) - 140)).toBeLessThan(0.5);
    expect(Math.abs(20 * Math.log10(power(heard, 9600, RATE) / power(said)))).toBeLessThan(1);
    codec.close(ear);
  });
  it('makes up a piece that never came', () => {
    const all = pack(note(RATE)), ear = codec.ear(), other = codec.ear();
    for (const p of all.slice(0, 20)) codec.unpack(ear, p);
    expect(power(codec.unpack(ear, null)!)).toBeGreaterThan(0.05);
    expect(power(codec.unpack(ear, all[21]!)!)).toBeGreaterThan(0.05);
    expect(power(codec.unpack(other, null)!)).toBeLessThan(0.001); // from somebody who has not said anything there is nothing to make up
    codec.clear(ear); expect(power(codec.unpack(ear, null)!)).toBeLessThan(0.001);
    codec.close(ear); codec.close(other);
  });
  it('neither breaks nor hurts anybody whatever strangers send', () => {
    const ear = codec.ear(), good = pack(note(RATE)); let seed = 1, heard = 0;
    const any = () => (seed = (seed * 48271) % 2147483647) & 255;
    for (let i = 0; i < 4000; i++) {
      const d = i % 2 ? Uint8Array.from({ length: 1 + (any() % LONGEST) }, any) : good[i % 50]!.map((v) => (any() < 20 ? any() : v)), pcm = codec.unpack(ear, d);
      if (!pcm) continue;
      heard++;
      for (let k = 0; k < pcm.length; k += 7) if (!(Math.abs(pcm[k]!) <= 1)) throw new Error(`${pcm[k]} in piece ${i}`);
    }
    expect(heard).toBeGreaterThan(1000);
    expect([codec.unpack(ear, new Uint8Array(0)), codec.unpack(ear, new Uint8Array(LONGEST + 1))]).toEqual([null, null]);
    codec.clear(ear); for (const p of good) expect(codec.unpack(ear, p)).toHaveLength(FRAME);
    codec.close(ear);
  });
  it.each([8000, 16000, 44100, 48000, 96000])('has the same pitch and is as loud as before from a microphone with %i samples a second', (rate) => {
    const r = new Resampler(rate, RATE, FRAME), said = note(rate, rate, 300), all: Float32Array[] = [];
    for (let i = 0; i < said.length; i += 128) r.put(said.subarray(i, i + 128), (p) => all.push(p));
    expect(all.length).toBeGreaterThanOrEqual(49);
    expect(all.every((p) => p.length === FRAME)).toBe(true);
    const heard = Float32Array.from(all.flatMap((p) => [...p]));
    expect(Math.abs(pitch(heard, RATE, 4800, 43200) - 300)).toBeLessThan(0.3);
    expect(Math.abs(power(heard, 4800, 43200) / power(said) - 1)).toBeLessThan(0.02);
  });
  it('counts on when the numbers start over', () => { expect([ahead(5, 3), ahead(3, 5), ahead(2, 65534), ahead(65534, 2), ahead(9, 9)]).toEqual([2, -2, 4, -4, 0]); });
});

describe('when the microphone is heard', () => {
  const quiet = new Float32Array(FRAME).fill(0.0001), loud = note(FRAME);
  /** Whether each of these pieces goes out, and how many at once. */
  const through = (g: Gate, ...pieces: Float32Array[]) => pieces.map((p) => { const { out, last } = g.hear(p); return last ? 'end' : out.length; });

  it('is while the key is down and a moment longer, and never before', () => {
    const g = new Gate();
    expect(through(g, loud, loud)).toEqual([0, 0]);
    g.held = true; expect(through(g, quiet, loud)).toEqual([1, 1]);
    g.held = false; expect(through(g, loud, loud, loud, loud, loud, loud, loud)).toEqual([1, 1, 1, 1, 'end', 0, 0]);
  });
  it('is as soon as somebody speaks, from the beginning of the word until half a second after it', () => {
    const g = new Gate(); g.push = false;
    expect(through(g, quiet, quiet, quiet, quiet, loud, quiet, quiet)).toEqual([0, 0, 0, 0, 0, 0, 0]); // a knock is no word
    expect(through(g, loud, loud, loud)).toEqual([0, 4, 1]);
    const rest = through(g, ...Array<Float32Array>(30).fill(quiet));
    expect(rest.indexOf('end') * PIECE).toBeGreaterThanOrEqual(460);
    expect(rest.indexOf('end') * PIECE).toBeLessThanOrEqual(500);
    expect(rest.slice(rest.indexOf('end') + 1).every((n) => n === 0)).toBe(true);
    g.level = -10; expect(through(g, loud, loud, loud)).toEqual([0, 0, 0]);
  });
  it('is not while the player is muted, however loud they are', () => {
    const g = new Gate(); g.push = false; g.muted = true;
    expect(through(g, loud, loud, loud)).toEqual([0, 0, 0]);
    g.muted = false; expect(through(g, loud, loud)).toEqual([1, 1]); // nothing from before comes out with it
    g.muted = true; expect(through(g, loud, loud)).toEqual(['end', 0]);
    g.push = true; g.held = true; expect(through(g, loud)).toEqual([0]);
  });
  it('knows how loud it is', () => { expect(loudness(quiet)).toBeCloseTo(-80, 0); expect(loudness(loud)).toBeGreaterThan(-20); expect(loudness(new Float32Array(FRAME))).toBe(-90); });
});

// ------------------------------------------------------------ at the ears

describe('a voice at the ears', () => {
  const OUT = 44100, QUANTUM = 128;
  let seed = 7;
  const any = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  beforeEach(() => { seed = 7; });
  /** Lets somebody talk for so many seconds, with a pause every other second. `delay`: how long each piece is on its way, but none overtakes another. */
  function talk(seconds: number, delay: (piece: number) => number, o: { slow?: number; loud?: number; said?: Float32Array; ends?: number } = {}) {
    const said = o.said ?? note(seconds * RATE, RATE, 140, o.loud), flow = new Flow(OUT), out: number[] = [], waits: number[] = [], q = new Float32Array(QUANTUM), pieces = Math.floor(said.length / FRAME), at: number[] = [];
    if (!o.said) for (let i = 0; i < said.length; i++) { const t = (i / RATE) % 2; said[i]! *= t < 1.5 ? Math.min(1, t * 50, (1.5 - t) * 50) : 0; }
    for (let i = 0, last = 0; i < pieces; i++) at.push((last = Math.max(last, (i + 1) * PIECE * (1 + (o.slow ?? 0)) + delay(i))));
    for (let t = 0, k = 0; t < seconds * 1000 + 600; t += (QUANTUM / OUT) * 1000) {
      for (; k < pieces && at[k]! <= t; k++) flow.put(k & 0xffff, said.slice(k * FRAME, (k + 1) * FRAME), k === pieces - 1, t);
      flow.read(q, t); out.push(...q); waits.push(flow.tally.waited);
    }
    const corner = (s: ArrayLike<number>) => { let c = 0; for (let i = 2; i < s.length; i++) c = Math.max(c, Math.abs(s[i]! - 2 * s[i - 1]! + s[i - 2]!)); return c; };
    return { flow, out, waits, first: (out.findIndex((v) => Math.abs(v) > 0.001) / OUT) * 1000, /** 1 = as smooth as it was said, a click has far more. */ rough: corner(out) / corner(said) };
  }

  it('comes a moment after it was said, and as it was said', () => {
    const { flow, out, first, rough } = talk(6, () => 30);
    expect(first).toBeLessThan(120);
    expect(flow.tally).toMatchObject({ breaks: 0 });
    expect(flow.tally.waited).toBeLessThan(50);
    expect(rough).toBeLessThan(1.5);
    expect(Math.abs(pitch(out, OUT, OUT * 4.3, OUT * 5) - 140)).toBeLessThan(0.5);
  });
  it('waits longer where the network is uneven, but no longer than it has to', () => {
    const calm = talk(8, () => 40 + any() * 15), wild = talk(8, () => 60 + any() * 70);
    for (const t of [calm, wild]) { expect(t.flow.tally.breaks).toBeLessThan(3); expect(t.rough).toBeLessThan(2.5); }
    expect(calm.flow.need).toBeLessThan(50);
    expect(wild.flow.need).toBeGreaterThan(60);
    expect(wild.flow.need).toBeLessThan(110);
  });
  it('catches up when it has fallen behind, without leaving out more than it has to', () => {
    const { flow, waits, rough } = talk(10, (i) => 40 + (i === 150 ? 800 : 0)), then = waits.slice(-300);
    expect(flow.tally.breaks).toBe(1);
    expect(Math.max(...then)).toBeLessThan(flow.need + 60);
    expect(rough).toBeLessThan(2.5);
  });
  it.each([-0.0005, 0.0005])('never runs dry or falls behind when the clock of whoever talks goes wrong by %f', (slow) => {
    const { flow, waits } = talk(20, () => 30, { slow });
    expect(flow.tally.breaks).toBe(0);
    expect(Math.max(...waits.slice(1000))).toBeLessThan(75);
  });
  it('is not cut off where somebody only takes a break, and begins at once afterwards', () => {
    const flow = new Flow(OUT), q = new Float32Array(QUANTUM), said = note(FRAME * 25), heard: number[] = [];
    let now = 0; const listen = (ms: number) => { for (const end = now + ms; now < end; now += (QUANTUM / OUT) * 1000) { flow.read(q, now); heard.push(power(q)); } };
    const say = (from: number) => { for (let i = 0; i < 25; i++) { flow.put(from + i, said.slice(i * FRAME, (i + 1) * FRAME), false, now); listen(PIECE); } flow.put(from + 25, null, true, now); };
    say(10); listen(3000); expect([flow.tally.breaks, heard.at(-1)]).toEqual([0, 0]);
    const before = heard.length; say(10 + 25 + 150); listen(500);
    expect(flow.tally.breaks).toBe(0);
    expect(((heard.slice(before).findIndex((v) => v > 0.02) * QUANTUM) / OUT) * 1000).toBeLessThan(90);
  });
  it('is turned down when somebody shouts into the microphone, and left alone otherwise', () => {
    const at = (loud: number) => { const { out } = talk(3, () => 20, { said: Float32Array.from(note(3 * RATE, RATE, 140, 1), (v) => Math.max(-1, Math.min(1, v * loud))) }); return power(out, OUT, OUT * 2); };
    expect(at(0.3) / power(note(RATE, RATE, 140, 0.3))).toBeCloseTo(1, 1);
    expect(at(50)).toBeGreaterThan(0.15); expect(at(50)).toBeLessThan(0.21);
  });
  it('is forgotten when somebody else takes the place', () => {
    const flow = new Flow(OUT), q = new Float32Array(QUANTUM);
    flow.put(500, note(FRAME), false, 0); flow.clear();
    expect(flow.read(q, 1000)).toBe(false);
    flow.put(3, note(FRAME), false, 1000); // whoever comes next counts from anywhere
    expect(flow.read(q, 1100)).toBe(true);
  });
  it('is muffled by walls, by a door only half as much, and by nothing in the open', () => {
    const wall = (id: number) => between((x, y) => (x === 3 && y < 80 ? id : 0), 0.5, 70, 0.5, 8.5, 70, 0.5), glass = B.BLOCKS.findIndex((b) => b?.key === 'glass'), stone = B.BLOCKS.findIndex((b) => b?.key === 'stone');
    expect([wall(0), wall(stone), wall(glass)]).toEqual([0, 1, 0.5]);
    expect(between((x) => (x > 2 && x < 6 ? stone : 0), 0.5, 70, 0.5, 8.5, 70, 0.5)).toBe(3);
  });
});

// ------------------------------------------------------------ what the player has made of it

describe('voice chat as somebody likes it', () => {
  const kept = new Map<string, string>();
  beforeEach(() => { kept.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('is off until somebody turns it on, and stays as they left it', () => {
    const t = loadTaste();
    expect(t).toEqual(PLAIN); expect(t.on).toBe(false);
    t.on = true; t.talk = 'Mouse4'; setWays(t, 'a/Fern', { volume: 0.4 }); storeTaste(t);
    expect(loadTaste()).toMatchObject({ on: true, talk: 'Mouse4', whisper: 'KeyX', people: { 'a/Fern': { volume: 0.4, mute: false } } });
    expect(PLAIN.people).toEqual({});
    kept.set('tussock.voice', 'nonsense'); expect(loadTaste()).toEqual(PLAIN);
  });
  it('remembers how loud everybody is, but only of those who are not as they were, and not for ever', () => {
    const t = loadTaste();
    setWays(t, 'a/Fern', { mute: true }); setWays(t, 'b/Fern', { volume: 2 });
    expect([waysOf(t, 'a/Fern'), waysOf(t, 'b/Fern'), waysOf(t, 'c/Fern')]).toEqual([{ volume: 1, mute: true }, { volume: 2, mute: false }, { volume: 1, mute: false }]);
    setWays(t, 'a/Fern', { mute: false }); expect(Object.keys(t.people)).toEqual(['b/Fern']);
    for (let i = 0; i < 250; i++) setWays(t, `a/${i}`, { mute: true });
    expect(Object.keys(t.people)).toHaveLength(200); expect(Object.keys(t.people)[0]).toBe('a/50');
  });
  it('takes any key that does nothing else yet', () => {
    expect(['KeyC', 'KeyX', 'KeyG', 'CapsLock', 'AltLeft', 'Mouse4'].every(free)).toBe(true);
    expect(['KeyW', 'KeyE', 'KeyV', 'Space', 'ShiftLeft', 'Digit3', 'Escape', 'F5', ''].some(free)).toBe(false);
    expect(['KeyC', 'CapsLock', 'Mouse5', 'Numpad0', 'Digit0'].map(nameOf)).toEqual(['C', 'Caps Lock', 'Mouse 5', 'Num 0', '0']);
    expect([keyOf({ button: 0 } as MouseEvent), keyOf({ button: 3 } as MouseEvent), keyOf({ code: 'KeyC' } as KeyboardEvent)]).toEqual(['', 'Mouse4', 'KeyC']);
  });
});

describe('voice chat with a headset on', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('is only turned on when the browser need not ask for the microphone: that question would throw the player out of the world', async () => {
    const p = { state: 'prompt', onchange: () => {} }, resume = vi.fn(), said: string[] = [];
    for (const [name, v] of Object.entries({ localStorage: { getItem: () => null, setItem: () => {} }, navigator: { mediaDevices: {}, permissions: { query: async () => p } }, isSecureContext: true, AudioWorkletNode: class {}, location: { host: 'example.com' } })) vi.stubGlobal(name, v);
    const v = new VoiceChat({ welcome: { voices: [] } } as never, 'example.com/s/moor', { resume, mouths: null } as never, {} as never, (t) => { said.push(t); });
    v.worn = true;
    expect(await v.arrive(false)).toBe('news');
    expect([v.no, v.barred]).toEqual([null, true]);
    v.start(); expect(resume).not.toHaveBeenCalled();
    p.state = 'granted'; p.onchange(); // they have allowed it in the settings
    expect(v.barred).toBe(false);
    v.start(); expect(resume).toHaveBeenCalledOnce();
    expect(said).toEqual(['There is no sound here, and so no voices either']); // as far as it gets without any
    p.state = 'prompt'; p.onchange(); v.worn = false;
    expect(v.barred).toBe(false); // on a screen it may ask
  });
});

describe('the files that voice chat is made of', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('are asked for again when they are not there yet, as in the first minute after an update', async () => {
    const asked: (string | undefined)[] = [];
    vi.stubGlobal('fetch', async (_: string, o: RequestInit) => { const n = asked.push(o.cache); if (n === 2) throw new TypeError('Failed to fetch'); return new Response(n < 4 ? null : 'here', { status: n < 4 ? 404 : 200 }); });
    const file = arrived('opus.wasm');
    await vi.advanceTimersByTimeAsync(5900);
    expect(asked).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(200);
    expect(new TextDecoder().decode(await file)).toBe('here');
    expect(asked).toEqual([undefined, 'reload', 'reload', 'reload']); // whatever the browser remembers of the first time
  });

  it('are given up on after a good minute', async () => {
    let asked = 0;
    vi.stubGlobal('fetch', async () => { asked++; return new Response(null, { status: 404 }); });
    const file = arrived('opus.wasm').catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(60000);
    expect(asked).toBeLessThan(13);
    await vi.advanceTimersByTimeAsync(30000);
    expect(await file).toBe('opus.wasm did not arrive');
  });
});
