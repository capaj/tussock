import { Rng } from '../core/math.ts';
import { RATE, level, type Wave } from './synth.ts';

const TAU = Math.PI * 2;
export const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

// ------------------------------------------------------------------ instruments

/** Tones that die away, worked out by turning a hand instead of asking for every sine. */
function strings(rate: number, s: number, list: readonly (readonly [freq: number, amp: number, fall: number])[], r: Rng): Wave {
  const n = Math.round(s * rate), a: Wave = new Float32Array(n);
  for (const [f, g, fall] of list) {
    if (f > rate * 0.44) continue;
    const w = (TAU * f) / rate, d = Math.exp(-1 / (fall * rate)), c = Math.cos(w) * d, q = Math.sin(w) * d, p = r.next() * 0.8;
    let x = Math.sin(p) * g, y = Math.cos(p) * g;
    for (let i = 0; i < n; i++) { a[i]! += x; const z = x * c + y * q; y = y * c - x * q; x = z; }
  }
  for (let i = 0, k = Math.round(rate * 0.004); i < k; i++) a[i]! *= i / k;
  return a;
}
/** A key that strikes two strings. `edge` is how bright it sounds, `off` how far they are out of tune. */
function struck(rate: number, f: number, s: number, edge: number, off: number, r: Rng): Wave {
  const l: [number, number, number][] = [], low = Math.min(1, 440 / f);
  for (let k = 1; k <= 10; k++) for (const o of [-1, 1]) l.push([f * k * Math.sqrt(1 + 0.0003 * k * k) * (1 + o * off), Math.exp(-(k - 1) * (edge + 0.22 * (1 - low))) * (k % 7 ? 0.5 : 0.12), (2 / (1 + 0.42 * (k - 1))) * Math.pow(low, 0.35)]);
  const a = strings(rate, s, l, r);
  for (let i = 0, k = Math.round(rate * 0.02); i < k; i++) a[i]! += (r.next() - 0.5) * 0.5 * (1 - i / k) ** 2; // the hammer
  return a;
}
/** A key of the piano that stands in somebody's room. */
export const pianoKey = (n: number): Wave => level(struck(RATE, midi(n), n < 48 ? 3.4 : n < 72 ? 2.6 : 1.8, 0.52, 0.0005, new Rng(n)), 0.6);

/** Records only have to sound like records, so half the rate is enough. */
export const DULL = RATE / 2;
/** A tone that lasts as long as it is held. The table holds how loud each multiple is. */
function held(f: number, table: readonly number[], shake: number, breath: number, r: Rng): Wave {
  const n = Math.round(3.4 * DULL), a: Wave = new Float32Array(n), N = 1024, cycle = new Float32Array(N + 1);
  table.forEach((g, k) => { if (g && f * (k + 1) < DULL * 0.44) for (let i = 0; i <= N; i++) cycle[i]! += g * Math.sin((TAU * (k + 1) * i) / N); });
  let p = 0, air = 0;
  for (let i = 0; i < n; i++) { const t = i / DULL, v = 1 + shake * Math.min(1, Math.max(0, t - 0.18) * 4) * Math.sin(TAU * 5.4 * t) - 0.012 * Math.exp(-t * 40); p += (f * v) / DULL; p -= Math.floor(p); const u = p * N, k = u | 0; air += ((r.next() - 0.5) - air) * 0.5; a[i] = cycle[k]! + (cycle[k + 1]! - cycle[k]!) * (u - k) + air * breath; }
  return a;
}
const hush = (s: number, r: Rng): Wave => { const a: Wave = new Float32Array(Math.round(s * DULL)); let last = 0; for (let i = 0; i < a.length; i++) { const w = r.next() - 0.5; a[i] = (w - last) * Math.exp(-i / (0.022 * DULL)); last = w; } return a; };
const VOICES = {
  piano: { long: false, loud: 0.5, make: (f: number, r: Rng) => struck(DULL, f, 1.8, 0.55, 0.0006, r) },
  /** Whoever tuned it last has long moved away. */
  tack: { long: false, loud: 0.5, make: (f: number, r: Rng) => struck(DULL, f, 1.3, 0.36, 0.0026, r) },
  bass: { long: false, loud: 0.7, make: (f: number, r: Rng) => strings(DULL, 1, [[f, 1, 0.34], [f * 2, 0.7, 0.24], [f * 3, 0.4, 0.15], [f * 4, 0.22, 0.09], [f * 5, 0.12, 0.05]], r) },
  guitar: { long: false, loud: 0.5, make: (f: number, r: Rng) => strings(DULL, 0.9, [[f, 1, 0.26], [f * 2.001, 0.75, 0.18], [f * 3.003, 0.5, 0.11], [f * 4.006, 0.34, 0.07], [f * 5.01, 0.22, 0.045], [f * 6.02, 0.14, 0.03]], r) },
  reed: { long: true, loud: 0.42, make: (f: number, r: Rng) => held(f, [1, 0.07, 0.62, 0.09, 0.34, 0.08, 0.17, 0.05, 0.08], 0.0035, 0.05, r) },
  fiddle: { long: true, loud: 0.4, make: (f: number, r: Rng) => held(f, [0.9, 1, 0.62, 0.5, 0.42, 0.24, 0.2, 0.13, 0.1, 0.06], 0.0065, 0.09, r) },
  /** A trumpet with a cap over it. */
  mute: { long: true, loud: 0.42, make: (f: number, r: Rng) => held(f, [0.45, 0.62, 0.9, 1, 0.8, 0.5, 0.34, 0.2, 0.12], 0.0045, 0.05, r) },
  brush: { long: false, loud: 0.3, make: (_f: number, r: Rng) => hush(0.12, r) },
} satisfies Record<string, { long: boolean; loud: number; make: (f: number, r: Rng) => Wave }>;
export type Voice = keyof typeof VOICES;
/** Does it sound on for as long as it is held? */
export const lasts = (v: Voice) => VOICES[v].long;
export const instrument = (v: Voice, note: number): Wave => level(VOICES[v].make(midi(note), new Rng(note * 7 + v.length)), VOICES[v].loud);

// ------------------------------------------------------------------ tunes

export interface Note { at: number; s: number; note: number; vel: number; voice: Voice }
export interface Score { notes: readonly Note[]; length: number }
type Style = 'waltz' | 'stride' | 'swing' | 'tango';
interface Tune { name: string; beat: number; meter: 3 | 4; style: Style; lead: Voice; chords: Voice; low: Voice; order: string; parts: Record<string, readonly (readonly [chords: string, melody: string])[]> }

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, KINDS: Record<string, readonly number[]> = { '': [0, 4, 7], m: [0, 3, 7], '7': [4, 7, 10], m7: [3, 7, 10], '^': [4, 7, 11] };
const pitch = (s: string) => PITCH[s[0]!]! + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0);
/** Every tone of a chord where it lies closest to the middle, so that one chord goes over into the next. */
const chord = (s: string, mid: number) => { const n = s[1] === '#' || s[1] === 'b' ? 2 : 1, root = pitch(s); return { root, tones: KINDS[s.slice(n)]!.map((k) => { const p = (root + k) % 12; return p + 12 * Math.round((mid - p) / 12); }) }; };

/** All of it is made up here. A line is one bar: what is played below, and the tune with the length of every note in beats. */
const TUNES: readonly Tune[] = [
  {
    name: 'Lantern Waltz', beat: 0.43, meter: 3, style: 'waltz', lead: 'fiddle', chords: 'piano', low: 'piano', order: 'AABA',
    parts: {
      A: [['G', 'B4:2 D5:1'], ['G', 'G5:2 F#5:1'], ['D7', 'F#5:2 E5:1'], ['D7', 'C5:3'], ['D7', 'A4:2 C5:1'], ['D7', 'F#5:2 E5:1'], ['G', 'D5:1 C#5:1 D5:1'], ['G', 'B4:3'], ['G', 'B4:2 D5:1'], ['G7', 'G5:2 F5:1'], ['C', 'E5:1 G5:1 C6:1'], ['C', 'B5:1 A5:1 G5:1'], ['G', 'B5:2 G5:1'], ['D7', 'A5:1 F#5:1 E5:1'], ['G', 'G5:3'], ['G', '-:3']],
      B: [['Em', 'E5:.5 F#5:.5 G5:.5 F#5:.5 E5:1'], ['Em', 'B5:3'], ['B7', 'A5:.5 B5:.5 A5:.5 G5:.5 F#5:1'], ['B7', 'D#5:3'], ['B7', 'F#5:.5 G5:.5 A5:.5 G5:.5 F#5:1'], ['B7', 'A5:2 F#5:1'], ['Em', 'G5:.5 A5:.5 G5:.5 F#5:.5 E5:1'], ['Em', 'E5:3'], ['Am', 'C6:2 B5:1'], ['Am', 'A5:1 E5:1 A5:1'], ['G', 'B5:2 A5:1'], ['G', 'G5:1 D5:1 G5:1'], ['A7', 'C#5:1 E5:1 G5:1'], ['A7', 'A5:2 G5:1'], ['D7', 'F#5:1 A5:1 C6:1'], ['D7', 'A5:1 F#5:1 D5:1']],
    },
  },
  {
    name: 'Pantry Rag', beat: 0.34, meter: 4, style: 'stride', lead: 'tack', chords: 'tack', low: 'tack', order: 'AABA',
    parts: {
      A: [['C', '-:.5 E5:.5 G5:.5 A5:1 G5:.5 E5:1'], ['C', 'C5:.5 D5:.5 E5:.5 G5:1 E5:1.5'], ['G7', '-:.5 F5:.5 A5:.5 B5:1 A5:.5 F5:1'], ['G7', 'D5:.5 E5:.5 F5:.5 B4:1 D5:1.5'], ['C', '-:.5 E5:.5 G5:.5 C6:1 G5:.5 E5:1'], ['A7', 'C#5:.5 E5:.5 G5:.5 A5:1 G5:1.5'], ['D7', 'F#5:.5 G5:.5 A5:.5 C6:1 A5:.5 F#5:1'], ['G7', 'G5:1 D5:.5 B4:1 D5:.5 F5:1'], ['C', '-:.5 E5:.5 G5:.5 A5:1 G5:.5 E5:1'], ['C', 'C5:.5 D5:.5 E5:.5 G5:1 E5:1.5'], ['F', 'A5:.5 G#5:.5 A5:.5 C6:1 A5:.5 F5:1'], ['Fm', 'G#5:.5 G5:.5 G#5:.5 C6:1 G#5:.5 F5:1'], ['C', 'G5:.5 E5:.5 C5:.5 E5:1 G5:.5 C6:1'], ['A7', 'A5:.5 G5:.5 E5:.5 C#5:1 E5:.5 G5:1'], ['D7 G7', 'F#5:.5 A5:.5 F#5:.5 D5:.5 G5:.5 B5:.5 F5:.5 D5:.5'], ['C', 'C5:1 E5:.5 G5:.5 C6:2']],
      B: [['F', 'C6:1 A5:.5 F5:1 A5:.5 C6:1'], ['F', 'D6:.5 C6:.5 A5:.5 F5:1 A5:1.5'], ['C7', 'Bb5:1 G5:.5 E5:1 G5:.5 Bb5:1'], ['C7', 'C6:.5 Bb5:.5 G5:.5 E5:1 G5:1.5'], ['C7', 'E5:.5 F5:.5 G5:.5 Bb5:1 G5:.5 E5:1'], ['C7', 'D5:.5 E5:.5 G5:.5 Bb5:1 A5:.5 G5:1'], ['F', 'A5:.5 C6:.5 A5:.5 F5:1 C5:.5 F5:1'], ['F', 'A5:2 -:2'], ['F', 'C6:1 A5:.5 F5:1 A5:.5 C6:1'], ['F7', 'Eb6:.5 C6:.5 A5:.5 F5:1 A5:1.5'], ['Bb', 'D6:1 Bb5:.5 F5:1 Bb5:.5 D6:1'], ['Bbm', 'Db6:1 Bb5:.5 F5:1 Bb5:.5 Db6:1'], ['F', 'C6:.5 A5:.5 F5:.5 A5:1 C6:.5 A5:1'], ['D7', 'F#5:.5 A5:.5 C6:.5 A5:1 F#5:.5 D5:1'], ['G7 C7', 'B5:.5 G5:.5 D5:.5 F5:.5 E5:.5 G5:.5 Bb5:.5 C6:.5'], ['F G7', 'A5:1 F5:1 G5:.5 F5:.5 D5:.5 B4:.5']],
    },
  },
  {
    name: 'Late Lamps', beat: 0.56, meter: 4, style: 'swing', lead: 'mute', chords: 'guitar', low: 'bass', order: 'AABA',
    parts: {
      A: [['Bb^ Gm7', 'D5:1.5 F5:.5 G5:1 F5:1'], ['Cm7 F7', 'Eb5:1.5 D5:.5 C5:2'], ['Dm7 G7', 'F5:1.5 A5:.5 G5:1 F5:1'], ['Cm7 F7', 'Eb5:.5 F5:.5 G5:.5 A5:1.5 -:1'], ['Bb7', 'Bb5:1.5 Ab5:.5 F5:1 D5:1'], ['Eb^ Ebm', 'G5:2 Gb5:2'], ['Bb F7', 'F5:1 D5:.5 Bb4:.5 C5:1 Eb5:1'], ['Bb', 'D5:.5 Bb4:2.5 -:1']],
      B: [['D7', 'A5:1 F#5:.5 A5:1 F#5:.5 D5:1'], ['D7', 'E5:.5 F#5:.5 A5:3'], ['G7', 'G5:1 F5:.5 G5:1 F5:.5 D5:1'], ['G7', 'E5:.5 F5:.5 B5:3'], ['C7', 'Bb5:1 G5:.5 Bb5:1 G5:.5 E5:1'], ['C7', 'D5:.5 E5:.5 G5:3'], ['F7', 'A5:1 F5:.5 Eb5:1 F5:.5 A5:1'], ['F7', 'C6:1 A5:.5 F5:.5 Eb5:1 C5:1']],
    },
  },
  {
    name: 'Harbour at Dusk', beat: 0.52, meter: 4, style: 'tango', lead: 'reed', chords: 'guitar', low: 'bass', order: 'ABA',
    parts: {
      A: [['Am', 'E5:1.5 D5:.5 C5:.5 B4:.5 A4:1'], ['Am', 'C5:1 E5:1 A5:2'], ['E7', 'G#5:1.5 F5:.5 E5:.5 D5:.5 B4:1'], ['E7', 'D5:1 B4:1 G#4:2'], ['E7', 'B4:.5 C5:.5 D5:1 E5:.5 F5:.5 G#5:1'], ['E7', 'B5:1.5 A5:.5 G#5:.5 F5:.5 D5:1'], ['Am', 'C5:1 B4:.5 C5:.5 E5:1 C5:1'], ['Am', 'A4:3 -:1'], ['A7', 'A5:1.5 G5:.5 F5:.5 E5:.5 C#5:1'], ['A7', 'E5:1 G5:1 Bb5:2'], ['Dm', 'A5:1 F5:.5 D5:.5 F5:1 A5:1'], ['Dm', 'F5:.5 E5:.5 D5:3'], ['Am', 'C5:.5 E5:.5 A5:1 C6:1 B5:.5 A5:.5'], ['E7', 'G#5:1 B5:.5 G#5:.5 E5:1 D5:1'], ['Am', 'C5:.5 B4:.5 A4:1 E4:1 A4:1'], ['Am', 'A4:2 -:2']],
      B: [['A', 'C#5:1 E5:1 A5:1.5 G#5:.5'], ['A', 'F#5:1 E5:1 C#5:2'], ['E7', 'B4:1 D5:1 G#5:1.5 F#5:.5'], ['E7', 'E5:3 -:1'], ['Bm', 'D5:1 F#5:1 B5:1.5 A5:.5'], ['E7', 'G#5:1 F#5:1 D5:2'], ['A', 'C#5:.5 D5:.5 E5:1 F#5:1 G#5:1'], ['A', 'A5:3 -:1'], ['A7', 'A5:1 G5:1 C#6:1.5 B5:.5'], ['A7', 'A5:1 G5:1 E5:2'], ['D', 'F#5:1 A5:1 D6:1.5 C#6:.5'], ['Dm', 'A5:1 F5:1 D5:2'], ['A', 'E5:.5 F#5:.5 A5:1 C#6:1 A5:1'], ['E7', 'G#5:1 B5:.5 G#5:.5 F#5:1 E5:1'], ['A', 'A5:2 E5:1 C#5:1'], ['E7', 'B4:1 D5:1 E5:1 G#4:1']],
    },
  },
];
export const RECORDS: readonly string[] = TUNES.map((t) => t.name);
/** Seconds of rustling in front of the first note, and behind the last one. */
const LEAD_IN = 1.6, RUN_OUT = 4;

const scores = new Map<number, Score>();
/** A record from the first groove to the last. */
export function score(which: number): Score {
  let s = scores.get(which);
  if (!s) scores.set(which, (s = write(TUNES[which % TUNES.length]!, which)));
  return s;
}
function write(t: Tune, seed: number): Score {
  const r = new Rng(seed * 31 + 7), notes: Note[] = [], M = t.meter, slow = () => r.range(-0.006, 0.010), swung = (b: number) => (t.style === 'swing' && Math.abs(b % 1 - 0.5) < 0.01 ? Math.floor(b) + 0.66 : b);
  let from = LEAD_IN;
  const play = (b: number, s: number, note: number, vel: number, voice: Voice) => notes.push({ at: Math.max(0, from + b * t.beat + slow()), s: s * t.beat, note, vel: vel * r.range(0.92, 1.08), voice });
  /** What goes on below the tune in one bar. */
  const below = (names: string, next: string, bar: number, soft: number) => {
    const list = names.split(' ').map((n) => chord(n, 61)), at = (b: number) => list[Math.floor((b * list.length) / M)]!, deep = (root: number, fifth = false) => { const n = 36 + ((root + (fifth ? 7 : 0)) % 12); return n < 40 ? n + 12 : n; };
    const hit = (b: number, s: number, vel: number) => { for (const n of at(b).tones) play(b, s, n, vel * soft, t.chords); }, low = (b: number, s: number, note: number, vel: number) => play(b, s, note, vel * soft, t.low);
    if (t.style === 'waltz') { low(0, 1.2, deep(at(0).root, bar % 2 === 1), 0.62); hit(1, 0.5, 0.26); hit(2, 0.5, 0.22); }
    else if (t.style === 'stride') for (const b of [0, 2]) { const n = deep(at(b).root, b === 2 && list.length === 1); low(b, 0.8, n, 0.5); low(b, 0.8, n - 12 < 28 ? n : n - 12, 0.34); hit(b + 1, 0.4, 0.27); }
    else if (t.style === 'swing') {
      const goal = deep(chord(next.split(' ')[0]!, 61).root);
      for (let b = 0; b < 4; b++) { const c = at(b), root = deep(c.root), first = list.length > 1 ? b % 2 === 0 : b === 0, n = first ? root : b === 3 ? goal + (goal > root ? -1 : 1) : deep(c.root, true) - (b === 1 && list.length === 1 ? 3 : 0); low(b, 0.9, n, 0.62); hit(b, 0.3, b % 2 ? 0.24 : 0.15); if (b % 2) { play(b, 0.2, 60, 0.5 * soft, 'brush'); play(b + 0.66, 0.2, 60, 0.28 * soft, 'brush'); } }
    } else { for (const [b, fifth, v] of [[0, 0, 0.7], [1.5, 1, 0.5], [2, 0, 0.6], [3, 1, 0.5]] as const) low(b, 0.7, deep(at(b).root, fifth === 1), v); for (const [b, v] of [[1.5, 0.2], [2, 0.3], [3, 0.3]] as const) hit(b, 0.4, v); }
  };
  const tune = (line: string, names: string, both: boolean, soft: number) => {
    let b = 0;
    for (const word of line.split(' ')) {
      const [what, len] = word.split(':') as [string, string], s = Number(len);
      if (what !== '-') {
        const n = 12 * (Number(what.at(-1)) + 1) + pitch(what), at = swung(b), l = swung(b + s) - at;
        play(at, l * 0.94, n, (b % 1 ? 0.62 : 0.72) * soft, t.lead);
        if (both && s >= 1) { // the second voice takes the next tone of the chord below it
          const c = names.split(' '), { tones } = chord(c[Math.floor((b * c.length) / M)]!, n - 6), under = Math.max(...tones.flatMap((k) => [k - 12, k]).filter((k) => k <= n - 3));
          if (under > n - 11) play(at, l * 0.9, under, 0.4 * soft, t.lead);
        }
      }
      b += s;
    }
  };
  const first = t.parts[t.order[0]!]!, bars = t.style === 'waltz' || t.style === 'tango' ? 4 : 2;
  for (let i = 0; i < bars; i++) { below(first[i]![0], first[(i + 1) % bars]![0], i, 0.8); from += M * t.beat; }
  [...t.order].forEach((p, k) => { const part = t.parts[p]!; part.forEach(([c, m], i) => { below(c, part[(i + 1) % part.length]![0], i, 1); tune(m, c, k > 0 && k === t.order.length - 1, 1); from += M * t.beat; }); });
  // a last chord, and nothing but dust until the arm swings back
  const end = chord(first[0]![0].split(' ')[0]!, 61);
  play(0, 2.4, 36 + (end.root % 12), 0.7, t.low);
  for (const [i, n] of end.tones.entries()) play(0.06 * i, 2.4, n, 0.4, t.chords);
  play(0.1, 3, end.root + 72, 0.5, t.lead);
  return { notes: notes.sort((a, b) => a.at - b.at), length: Math.ceil(from + 3 * t.beat + RUN_OUT) };
}
