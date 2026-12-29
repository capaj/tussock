import { clamp, type Rng } from '../core/math.ts';
import { HOUSEHOLD } from './household.ts';
import { CONTACT, EVENTS, RATE, add, bubble, click, creak, curve, filter, level, noise, pluck, ring, scatter, silence, swell, throat, thump, tone, voice, zing, type Mouth, type Wave } from './synth.ts';

/** What the many creatures of this world sound like, and what is heard when they shoot, spit, hop and fade. */
type Mouths = [freq: number, gain: number, q: number][];
interface Call {
  /** Pitch, how it moves from the beginning (0) to the end (1), and how long it lasts. */
  f: number;
  bend?: (u: number) => number;
  s: readonly [number, number];
  mouth: Mouths;
  breath?: number;
  rough?: [rate: number, depth: number];
  /** A tremble in the pitch. */
  quiver?: [rate: number, depth: number];
  edge?: number;
  /** So many in a row, with a pause between them. */
  times?: readonly [number, number];
  gap?: number;
  attack?: number;
  loud: number;
}
/** Thunder from afar: deep noise that swells and dies down again and again, each time less. */
function rumble(s: number, r: Rng, freq: number, sharp: number): Wave {
  // nothing in it is higher than a few hundred hertz, so it is worked out with an eighth of the samples, and nobody notices a pause in the picture
  const N = 8, low = noise(s / N, r), to = (top: number, fall: number, least: number) => (t: number) => N * (top * Math.exp(-t * N * fall) + least), a = silence(s), lumps = Array.from({ length: 6 }, (_, i) => [i ? r.range(0.05, 0.62) * s : 0.02 + 0.18 * (1 - sharp), r.range(0.25, 0.9), r.range(0.5, 1) * (1 - (0.1 * i))] as const);
  filter(filter(low, 'low', to(freq, 0.55, 46), 0.8), 'low', to(freq * 1.5, 0.4, 70), 0.7);
  for (let i = 0; i < low.length; i++) { const t = (i * N) / RATE; let k = 0; for (const [at, wide, loud] of lumps) if (t > at) { const u = (t - at) / wide; k += loud * Math.min(1, u * (3 + 12 * sharp)) * Math.exp(-u); } low[i]! *= k * clamp((s - t) * 1.6, 0, 1); }
  for (let i = 0; i < a.length; i++) { const j = i >> 3, x = low[j] ?? 0; a[i] = x + ((low[j + 1] ?? 0) - x) * ((i & 7) / N); }
  return level(a, 1);
}
type Beast = (what: Mouth, r: Rng) => Wave;
const TAU = Math.PI * 2, hump = (d: number) => (u: number) => 1 + d * Math.sin(Math.PI * u), slide = (a: number, b: number) => (u: number) => a + (b - a) * u;

function call(c: Call, r: Rng): Wave {
  const n = c.times ? r.int(...c.times) : 1, k = r.range(0.93, 1.08), parts: [number, Wave][] = [], [rate, depth] = c.quiver ?? [0, 0];
  let at = 0;
  for (let i = 0; i < n; i++) {
    const s = r.range(...c.s), f = c.f * k * (n > 1 ? r.range(0.94, 1.07) : 1);
    parts.push([at, throat({ s, pitch: (t) => f * (c.bend?.(t / s) ?? 1) * (1 + depth * Math.sin(TAU * rate * t) * Math.min(1, t * 8)), formants: c.mouth, breath: c.breath ?? 0.2, rough: c.rough, env: swell(s, c.attack ?? Math.min(0.06, s * 0.2)), edge: c.edge }, r)]);
    at += s + (c.gap ?? 0.08) * r.range(0.7, 1.4);
  }
  const a = silence(at + 0.04);
  for (const [t, w] of parts) add(a, w, r.range(0.8, 1), t);
  return level(a, c.loud);
}
/** A voice for everything a creature has to say, worked out from the way it usually sounds. */
const beast = (c: Call, other: Partial<Record<Mouth, Partial<Call>>> = {}, also?: (a: Wave, what: Mouth, r: Rng) => Wave): Beast => (what, r) => {
  const mean = (c.s[0] + c.s[1]) / 2, len = (k: number, lo: number, hi: number): readonly [number, number] => { const s = Math.max(lo, Math.min(hi, mean * k)); return [s * 0.88, s * 1.12]; }, once = { times: undefined };
  const turn: Partial<Call> = what === 'hurt' ? { ...once, f: c.f * 1.35, s: len(0.45, 0.15, 0.38), bend: slide(1.12, 0.78), attack: 0.012, loud: Math.min(0.62, c.loud * 1.15) }
    : what === 'death' ? { ...once, f: c.f * 1.1, s: len(1.3, 0.4, 1.5), bend: slide(1.12, 0.5), attack: 0.02, loud: Math.min(0.62, c.loud * 1.15) }
    : what === 'alert' ? { f: c.f * 1.18, loud: Math.min(0.66, c.loud * 1.25) }
    : what === 'bite' ? { ...once, f: c.f * 0.95, s: [0.18, 0.3], breath: Math.min(0.6, (c.breath ?? 0.2) + 0.2), rough: [38, 0.7], attack: 0.02, loud: Math.min(0.6, c.loud * 1.1) }
    : what === 'howl' ? { ...once, f: c.f * 0.9, s: len(2.2, 0.8, 2.6), loud: Math.min(0.8, c.loud * 1.4) } : {};
  const a = call({ ...c, ...turn, ...other[what] }, r);
  return also ? also(a, what, r) : a;
};
/** Puts another layer on top of a voice, as loud as a share of it. */
const over = (a: Wave, b: Wave, share: number, at = 0): Wave => { let p = 1e-6; for (const v of a) p = Math.max(p, Math.abs(v)); const n = Math.max(a.length, b.length + Math.round(at * RATE)), o = new Float32Array(n) as Wave; o.set(a); add(o, level(b, p * share), 1, at); return level(o, p); };

// ------------------------------------------------------------------ what voices are made of

const A: Mouths = [[730, 1, 4], [1090, 0.7, 5], [2440, 0.22, 6]], E: Mouths = [[530, 1, 4], [1840, 0.55, 5], [2480, 0.25, 6]], I: Mouths = [[290, 1, 4], [2290, 0.45, 5], [3010, 0.3, 6]], O: Mouths = [[560, 1, 4], [860, 0.7, 5], [2410, 0.12, 6]], U: Mouths = [[320, 1, 4], [820, 0.45, 5], [2240, 0.08, 6]], M: Mouths = [[255, 1, 3], [1020, 0.14, 5], [2300, 0.05, 6]];
const deep = (m: Mouths, k: number): Mouths => m.map(([f, g, q]) => [f * k, g, q]);
/** Dry bones knock together. */
const clatter = (s: number, n: number, r: Rng, pitch: number, fades = false): Wave => {
  const a = silence(s + 0.25);
  for (let i = 0; i < n; i++) {
    const u = (i + r.next() * 0.7) / n, at = (fades ? u ** 1.6 : u) * s, f = pitch * r.range(0.72, 1.4) * (fades ? 1.12 - 0.4 * u : 1), g = r.range(0.4, 1) * (fades ? 1 - 0.55 * u : 1);
    add(a, ring(0.1, [[f, 1, 0.014], [f * 2.76, 0.55, 0.007], [f * 5.4, 0.22, 0.003]], r), g, at);
    add(a, click(r, 1700, 3400, 0.002), g * 0.5, at);
  }
  return a;
};
const crackle = (s: number, n: number, r: Rng, lo = 1400, hi = 5200): Wave => scatter(s, n, r, () => click(r, lo, hi, r.range(0.0012, 0.004)));
const gurgle = (s: number, n: number, r: Rng, lo = 180, hi = 520): Wave => scatter(s, n, r, () => bubble(r, r.range(lo, hi), r.range(0.06, 0.13)));
const air = (s: number, f: number | ((t: number) => number), q: number, r: Rng, a = 0.3): Wave => curve(filter(noise(s, r), 'band', f, q), [[0, 0], [s * a, 1], [s * 0.65, 0.7], [s, 0]]);
const span = (what: Mouth, idle: number) => (what === 'hurt' || what === 'bite' ? 0.24 : what === 'death' ? 0.95 : what === 'alert' ? idle * 0.9 : idle);
const how = (what: Mouth, loud: number) => (what === 'idle' ? loud * 0.7 : loud);

const bones = (pitch: number, loud: number, more?: (s: number, r: Rng) => Wave, share = 0.4): Beast => (what, r) => {
  const s = span(what, r.range(0.35, 0.7)), a = clatter(s, what === 'idle' ? r.int(3, 6) : what === 'alert' ? 12 : what === 'death' ? 20 : 7, r, pitch, what === 'death');
  return level(more ? over(level(a, 1), more(s + 0.1, r), share) : a, how(what, loud));
};
/** Something soft hits something wet. */
const slap = (r: Rng, big: number): Wave => { const f = 260 / big, a = silence(0.42); add(a, bubble(r, f, 0.16), 1); add(a, pluck(filter(noise(0.2, r), 'low', (t) => 1500 / big - 2600 * t, 1.4), 0.004, 0.035), 1.1); add(a, bubble(r, f * 1.7, 0.1), 0.6, 0.05); add(a, thump(120 / big, 0.03), 0.6); return a; };
const jelly = (big: number, loud: number, more?: (r: Rng) => Wave): Beast => (what, r) => {
  const n = what === 'death' ? 4 : what === 'alert' ? 2 : 1, a = silence(0.5 + n * 0.12);
  for (let i = 0; i < n; i++) add(a, slap(r, big * r.range(0.85, 1.15)), 1 - i * 0.18, i * 0.11);
  return level(more ? over(level(a, 1), more(r), 0.35) : a, how(what, loud));
};
/** Words without meaning. A question goes up at the end. */
const babble = (f: number, loud: number, o: { rough?: [number, number]; breath?: number; size?: number } = {}): Beast => (what, r) => {
  const size = o.size ?? 1, n = what === 'idle' ? r.int(1, 4) : what === 'alert' ? 2 : 1, a = silence(n * 0.34 + 1), up = what === 'alert' || r.chance(0.35);
  let at = 0;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1, s = what === 'death' ? 0.7 : what === 'hurt' || what === 'bite' ? 0.24 : r.range(0.11, 0.19) * (last ? 1.6 : 1), m = what === 'hurt' || what === 'death' ? A : what === 'idle' && n === 1 ? M : r.pick([A, E, O, U, M, O]), k = r.range(0.92, 1.12) * (what === 'hurt' ? 1.4 : 1);
    add(a, throat({ s, pitch: (t) => f * k * (what === 'hurt' || what === 'death' ? 1.1 - (0.55 * t) / s : 1 + 0.1 * Math.sin((Math.PI * t) / s) + (last ? ((up ? 0.3 : -0.2) * t) / s : 0)), formants: deep(m, size), breath: o.breath ?? 0.14, rough: o.rough, env: swell(s, 0.03), edge: 420 * size }, r), r.range(0.75, 1), at);
    if (n > 1 && r.chance(0.6)) add(a, click(r, 900, 2200, 0.004), 0.16, at);
    at += s + r.range(0.02, 0.08);
  }
  return level(a.slice(0, Math.round((at + 0.05) * RATE)) as Wave, how(what, loud));
};
/** Laughs, or cackles, depending on the pitch. */
const laugh = (f: number, n: number, loud: number, m: Mouths, r: Rng): Wave => { const a = silence(n * 0.14 + 0.3); for (let i = 0; i < n; i++) { const s = r.range(0.07, 0.1), g = f * (1.25 - (0.4 * i) / n) * r.range(0.95, 1.06); add(a, throat({ s, pitch: (t) => g * (1.12 - (0.3 * t) / s), formants: m, breath: 0.24, rough: [70, 0.35], env: swell(s, 0.012), edge: 700 }, r), 1 - (0.35 * i) / n, i * 0.125); } return level(a, loud); };
const metal = (f: number, s: number, r: Rng): Wave => ring(s, [[f, 0.6, s * 0.24], [f * 2.32, 0.5, s * 0.17], [f * 3.9, 0.3, s * 0.1], [f * 5.6, 0.18, s * 0.05]], r);
/** A growl, or a roar when it is long. */
const growl = (f: number, loud: number, s: readonly [number, number] = [0.7, 1.2], m: Mouths = [[300, 1, 3], [680, 0.7, 3.5], [1500, 0.3, 4]]): Call => ({ f, s, mouth: m, bend: hump(0.2), breath: 0.35, rough: [27, 0.65], edge: 280, loud });
/** Breath that a cat lets through its throat in small beats, in and out again. */
const purr = (r: Rng): Wave => {
  const s = r.range(1.35, 1.6), rate = r.range(23, 27), a = filter(noise(s, r), 'low', 520, 0.9);
  add(a, tone(s, () => rate * 3), 0.35);
  for (let i = 0; i < a.length; i++) { const t = i / RATE, u = t / s, pace = u < 0.52 ? rate : rate * 0.9; a[i]! *= (0.12 + 0.88 * Math.max(0, Math.sin(TAU * pace * t)) ** 1.6) * (0.35 + 0.65 * Math.abs(Math.cos(Math.PI * (u + 0.02)))); }
  return level(curve(a, [[0, 0], [0.14, 1], [s - 0.2, 0.9], [s, 0]]), 0.34);
};
const meow = (f: number, loud: number, rough?: [number, number]): Beast => (what, r) => {
  if (what === 'purr') return purr(r);
  if (what === 'bite' || (what === 'alert' && r.chance(0.5))) return level(curve(filter(noise(0.55, r), 'high', 2300, 0.8), [[0, 0], [0.03, 1], [0.3, 0.6], [0.55, 0]]), loud); // hisses
  const s = what === 'hurt' ? 0.3 : what === 'death' ? 0.8 : r.range(0.4, 0.75), k = r.range(0.92, 1.1) * (what === 'hurt' ? 1.35 : 1), a = silence(s + 0.05), part = (m: Mouths, env: [number, number][]) => add(a, throat({ s, pitch: (t) => f * k * (0.88 + 0.32 * Math.sin(Math.PI * Math.min(1, (t / s) * 1.25)) - (what === 'death' ? (0.5 * t) / s : 0)), formants: deep(m, 1.35), breath: 0.1, rough, env, edge: 700 }, r));
  part(I, [[0, 0], [s * 0.12, 1], [s * 0.4, 0]]); part(A, [[0, 0], [s * 0.18, 0.1], [s * 0.42, 1], [s * 0.75, 0.5], [s, 0]]); part(U, [[0, 0], [s * 0.6, 0], [s * 0.8, 0.8], [s, 0]]); // mi-a-ow
  return level(a, how(what, loud));
};
const squeak = (f: number, loud: number, n: readonly [number, number] = [1, 3], s = 0.07): Beast => (what, r) => { const k = what === 'idle' ? r.int(...n) : 1, l = what === 'death' ? s * 4 : what === 'hurt' ? s * 1.7 : s, a = silence(k * (l + 0.09) + 0.1); for (let i = 0; i < k; i++) { const g = f * r.range(0.88, 1.12); add(a, curve(tone(l, (t) => g * (1 + 0.3 * Math.sin((Math.PI * t) / l) - (what === 'death' ? (0.5 * t) / l : 0)), (p) => Math.sin(p) + 0.2 * Math.sin(2 * p)), swell(l, 0.01)), r.range(0.7, 1), i * (l + r.range(0.03, 0.09))); } return level(a, how(what, loud)); };
/** Moves through water, or lets some air go. */
const wet = (f: number, loud: number, n = 4): Beast => (what, r) => { const s = span(what, 0.5), a = silence(s + 0.2); add(a, gurgle(s, what === 'death' ? n * 3 : n, r, f * 0.7, f * 1.5)); if (what !== 'idle') add(a, air(s, f * 2.4, 1.6, r, 0.1), 0.6); return level(a, how(what, loud)); };

// ------------------------------------------------------------------ who sounds how

const groan: Call = { f: 92, s: [0.9, 1.5], mouth: deep(O, 0.86), bend: (u) => 1 + 0.14 * Math.sin(Math.PI * u) - 0.12 * u, breath: 0.3, rough: [27, 0.5], edge: 320, attack: 0.18, loud: 0.46 };
const grunt: Call = { f: 128, s: [0.16, 0.3], mouth: [[420, 1, 3], [930, 0.7, 4], [1900, 0.3, 4]], bend: hump(0.25), breath: 0.35, rough: [44, 0.6], edge: 380, times: [1, 3], gap: 0.1, loud: 0.42 };
const whinny: Call = { f: 640, s: [0.9, 1.3], mouth: [[880, 1, 3], [1600, 0.8, 3.5], [2700, 0.4, 4]], bend: slide(1.2, 0.7), breath: 0.4, rough: [11, 0.5], quiver: [11, 0.09], edge: 700, loud: 0.42 };
const lama: Call = { f: 225, s: [0.4, 0.8], mouth: [[520, 1, 4], [1250, 0.5, 5], [2300, 0.18, 6]], bend: (u) => 0.92 + 0.28 * u * u, breath: 0.1, quiver: [6, 0.02], edge: 420, attack: 0.1, loud: 0.34 };
const VOICES: Record<string, Beast> = {
  skeleton: bones(1050, 0.4), rimebones: bones(1500, 0.38, (s, r) => ring(s, [[3100, 0.5, 0.12], [4700, 0.3, 0.08]], r), 0.25), mirebones: bones(820, 0.4, (s, r) => gurgle(s, 5, r), 0.5), dustbones: bones(1250, 0.36, (s, r) => air(s, 2600, 0.6, r), 0.3), sootbones: bones(560, 0.46, (s, r) => throat({ s: s + 0.2, pitch: () => 62, formants: [[240, 1, 3], [620, 0.5, 4]], breath: 0.5, rough: [17, 0.7], env: swell(s + 0.2, 0.1), edge: 240 }, r), 0.8),
  zombie: beast(groan), moonstruck: beast({ ...groan, f: 132, mouth: deep(M, 1.5), s: [0.6, 1.1], bend: hump(0.3) }),
  mummy: beast({ ...groan, f: 74, breath: 0.55, mouth: deep(A, 0.8) }, {}, (a, _w, r) => over(a, air(a.length / RATE, 2400, 0.7, r), 0.16)),
  tidewalker: beast({ ...groan, f: 84, mouth: deep(U, 1.1) }, {}, (a, _w, r) => over(a, gurgle(a.length / RATE - 0.15, 9, r), 0.5)),
  draugr: beast({ ...groan, f: 70, breath: 0.5, mouth: deep(U, 0.9), quiver: [5, 0.05] }, {}, (a, _w, r) => over(a, crackle(a.length / RATE - 0.15, 14, r, 2600, 6800), 0.3)),
  spider: (what, r) => { const s = span(what, r.range(0.4, 0.7)), a = silence(s + 0.2); add(a, level(curve(filter(noise(s, r), 'band', (t) => 3300 + 900 * Math.sin(t * 30), 1.1), swell(s, 0.05)), 0.7)); add(a, level(scatter(s, what === 'idle' ? 8 : 16, r, () => click(r, 900, 2100, 0.003)), 0.9)); return level(a, how(what, 0.36)); },
  cave_spider: (what, r) => { const s = span(what, r.range(0.3, 0.55)), a = silence(s + 0.2); add(a, level(curve(filter(noise(s, r), 'band', (t) => 4800 + 1200 * Math.sin(t * 38), 1.3), swell(s, 0.04)), 0.6)); add(a, level(scatter(s, what === 'idle' ? 9 : 18, r, () => click(r, 1700, 3400, 0.002)), 0.9)); return level(a, how(what, 0.3)); },
  silverfish: (what, r) => level(scatter(span(what, 0.3), what === 'idle' ? 9 : 18, r, () => pluck(filter(noise(0.02, r), 'band', r.range(3400, 7200), 3), 0.001, 0.003)), how(what, 0.26)),
  glimmermite: (what, r) => { const s = span(what, 0.3); return over(level(scatter(s, 10, r, () => click(r, 2600, 5600, 0.003)), how(what, 0.26)), curve(tone(s, (t) => 900 + 500 * Math.sin(t * 60)), swell(s, 0.05)), 0.5); },
  nightkite: beast({ f: 390, s: [0.8, 1.4], mouth: [[760, 1, 3], [1500, 0.6, 4], [2900, 0.3, 5]], bend: (u) => 0.8 + 0.75 * Math.sin(Math.PI * u) ** 2, breath: 0.24, quiver: [7, 0.03], edge: 600, attack: 0.12, loud: 0.4 }, { alert: { f: 700, s: [0.7, 0.9], bend: slide(1.5, 0.6), rough: [48, 0.4], loud: 0.55 } }),
  slime: jelly(1, 0.4), magma_slime: jelly(1.3, 0.42, (r) => crackle(0.35, 16, r)), brimstone: jelly(0.75, 0.34, (r) => air(0.35, 900, 1.2, r)),
  witch: (what, r) => (what === 'hurt' || what === 'death' ? beast({ f: 330, s: [0.5, 0.8], mouth: deep(A, 1.15), breath: 0.22, rough: [54, 0.4], loud: 0.46 })(what, r) : laugh(360 * r.range(0.93, 1.08), what === 'alert' ? 8 : r.int(3, 6), what === 'alert' ? 0.5 : 0.32, deep(E, 1.1), r)),
  lankin: beast({ f: 74, s: [0.8, 1.5], mouth: [[340, 1, 6], [1240, 0.6, 9], [2600, 0.25, 9]], bend: (u) => 1 + 0.5 * Math.sin(u * 9) * (1 - u), breath: 0.18, rough: [13, 0.8], edge: 260, attack: 0.4, loud: 0.4 }, { alert: { f: 210, s: [1.1, 1.4], bend: slide(0.6, 1.9), rough: [33, 0.8], breath: 0.45, attack: 0.5, loud: 0.62 } }),

  kindler: (what, r) => { const s = span(what, r.range(0.8, 1.2)), a = silence(s + 0.3); if (what === 'hurt' || what === 'death') add(a, level(metal(330 * r.range(0.9, 1.1), s, r), 0.8)); add(a, level(air(s, (t) => 520 + 260 * Math.sin(t * 5), 1.5, r), 0.8)); add(a, level(crackle(s, 24, r), 0.5)); return level(a, how(what, 0.44)); },
  dirge: beast({ f: 520, s: [1.0, 1.9], mouth: deep(U, 1.6), bend: (u) => 0.9 + 0.35 * Math.sin(Math.PI * u) - 0.25 * u, breath: 0.16, quiver: [5.5, 0.035], edge: 760, attack: 0.25, loud: 0.42 }, { alert: { f: 800, s: [0.7, 0.9], mouth: deep(A, 1.5), rough: [52, 0.4], attack: 0.03, loud: 0.66 }, hurt: { f: 900, mouth: deep(A, 1.5), loud: 0.6 } }),
  lilt: beast({ f: 240, s: [0.7, 1.3], mouth: deep(M, 1.5), bend: (u) => 0.9 + 0.3 * Math.sin(Math.PI * u) + 0.1 * u, breath: 0.08, quiver: [4.5, 0.03], edge: 460, attack: 0.2, loud: 0.36 }, { alert: { mouth: deep(O, 1.3), bend: slide(0.85, 1.4) } }),
  brock: beast(grunt, { alert: { bend: slide(0.85, 1.5), times: [1, 1], s: [0.35, 0.5] } }), brock_guard: beast({ ...grunt, f: 86, loud: 0.5 }), hollow_brock: beast({ ...grunt, f: 98, breath: 0.6, times: [1, 2], s: [0.3, 0.6], bend: slide(1.1, 0.75) }),
  razorback: beast({ ...growl(74, 0.5), times: [1, 2] }), grave_boar: beast({ ...growl(88, 0.5), breath: 0.6, rough: [19, 0.8] }),
  ember_heron: beast({ f: 310, s: [0.14, 0.26], mouth: [[820, 1, 4], [1700, 0.6, 5], [2600, 0.2, 5]], bend: hump(0.35), breath: 0.12, rough: [31, 0.7], edge: 520, times: [2, 4], gap: 0.05, loud: 0.36 }, { hurt: { f: 560 }, alert: { bend: slide(0.9, 1.5) } }),
  limpet: (what, r) => { const s = span(what, 0.4), a = silence(s + 0.3); add(a, level(curve(filter(noise(s, r), 'band', (t) => 780 + 340 * Math.sin(t * 24), 2.2), swell(s, 0.06)), 0.7)); for (let i = 0; i < (what === 'idle' ? 1 : 3); i++) add(a, CONTACT.stone(r, 0.9), 0.7, r.next() * s); return level(a, how(what, 0.42)); },
  gnarl: (what, r) => { const s = what === 'idle' ? 0.8 : span(what, 0.9), a = silence(s + 0.4); add(a, creak(r, s, r.range(70, 110), r.range(140, 230)), 1.6); if (what !== 'idle') for (let i = 0; i < (what === 'death' ? 12 : 4); i++) add(a, CONTACT.wood(r, 1), 0.6, r.next() * s); return level(a, how(what, 0.5)); },
  delver: beast({ ...growl(38, 0.6, [1.1, 1.8], [[170, 1, 3], [420, 0.7, 3], [900, 0.25, 4]]), rough: [11, 0.85], breath: 0.5, attack: 0.3 }, { howl: { f: 52, s: [1.8, 2.4], breath: 0.42, rough: [23, 0.8], loud: 0.85 } }, (a, what, r) => (what === 'idle' ? over(over(a, thump(44, 0.09), 1.1, 0.02), thump(40, 0.07), 0.8, 0.26) : over(a, gurgle(Math.max(0.2, a.length / RATE - 0.2), 6, r, 60, 160), 0.3))),
  dust_devil: (what, r) => { const s = span(what, r.range(0.8, 1.3)), base = r.range(620, 860) * (what === 'hurt' ? 1.6 : 1), a = air(s, (t) => base * (1 + 0.45 * Math.sin(t * 6.5) * Math.sin(t * 2.3 + 1)), 9, r); return level(over(level(a, 1), air(s, 1800, 0.7, r), 0.3), how(what, 0.4)); },

  cat: meow(560, 0.36), ocelot: meow(470, 0.38, [42, 0.35]),
  panda: beast({ f: 210, s: [0.3, 0.55], mouth: [[620, 1, 4], [1150, 0.5, 5], [2300, 0.2, 6]], bend: hump(0.12), breath: 0.28, quiver: [8, 0.04], edge: 420, loud: 0.34 }),
  polar_bear: beast(growl(68, 0.5, [0.7, 1.2]), { howl: { s: [1.2, 1.6] } }),
  goat: beast({ f: 395, s: [0.45, 0.85], mouth: [[780, 1, 4], [1500, 0.75, 5], [2700, 0.35, 6]], bend: slide(1.05, 0.9), breath: 0.14, rough: [9.5, 0.6], quiver: [9.5, 0.05], edge: 620, loud: 0.44 }, { alert: { f: 300, s: [0.25, 0.35], breath: 0.4 } }),
  llama: beast(lama, { hurt: { f: 520 }, bite: { f: 300, breath: 0.7 } }), pack_llama: beast({ ...lama, f: 205 }, { hurt: { f: 480 }, bite: { f: 280, breath: 0.7 } }),
  donkey: (what, r) => { // hee and haw
    if (what === 'hurt' || what === 'death' || what === 'bite') return beast({ ...whinny, f: 420, breath: 0.25 })(what, r);
    const n = what === 'alert' ? 3 : r.int(1, 2), a = silence(n * 0.62 + 0.3);
    for (let i = 0; i < n; i++) { add(a, throat({ s: 0.24, pitch: (t) => 620 * (0.85 + 0.9 * t), formants: [[900, 1, 4], [1900, 0.7, 5], [2900, 0.3, 5]], breath: 0.3, rough: [24, 0.4], env: swell(0.24, 0.05), edge: 800 }, r), 0.75, i * 0.62); add(a, throat({ s: 0.34, pitch: (t) => 210 * (1.1 - 0.5 * t), formants: [[620, 1, 3], [1150, 0.8, 4], [2200, 0.3, 5]], breath: 0.2, rough: [30, 0.6], env: swell(0.34, 0.03), edge: 420 }, r), 1, i * 0.62 + 0.27); }
    return level(a, how(what, 0.5));
  },
  pegasus: (what, r) => (what === 'idle' || what === 'bite' ? voice('horse', what, r) : over(voice('horse', what, r), air(1.1, (t) => 1500 + 1900 * t, 3, r), 0.16, 0.12)), // a horse, with the wind in its voice
  mule: beast({ ...whinny, f: 380, s: [0.7, 1.1], breath: 0.24, bend: slide(1.35, 0.6) }),
  bone_horse: beast({ ...whinny, f: 560, breath: 0.62 }, {}, (a, _w, r) => over(a, clatter(0.6, 6, r, 700), 0.4)), grave_horse: beast({ ...whinny, f: 380, breath: 0.5, rough: [16, 0.7] }),
  camel: beast({ f: 88, s: [0.8, 1.5], mouth: [[380, 1, 3], [760, 0.7, 4], [1600, 0.2, 5]], bend: (u) => 1 + 0.22 * Math.sin(u * 8), breath: 0.2, rough: [21, 0.7], edge: 330, attack: 0.15, loud: 0.42 }), grave_camel: beast({ f: 72, s: [0.9, 1.6], mouth: [[340, 1, 3], [700, 0.7, 4], [1500, 0.2, 5]], bend: (u) => 1 + 0.2 * Math.sin(u * 7), breath: 0.55, rough: [17, 0.8], edge: 300, attack: 0.2, loud: 0.42 }),
  armadillo: (what, r) => { const a = silence(0.6), n = what === 'idle' ? r.int(2, 4) : 1; for (let i = 0; i < n; i++) add(a, curve(filter(noise(0.08, r), 'band', r.range(1300, 1900), 2.4), swell(0.08, 0.02)), 1, i * 0.12); if (what !== 'idle') add(a, squeak(980, 0.6, [1, 1], 0.1)(what, r).slice(0, a.length) as Wave); return level(a, how(what, 0.26)); },
  mossback: (what, r) => { if (what !== 'idle' && what !== 'alert') return beast({ ...growl(96, 0.42), breath: 0.25, rough: [14, 0.4] })(what, r); const n = r.int(2, 4), a = silence(n * 0.3 + 0.7); for (let i = 0; i < n; i++) add(a, curve(filter(noise(0.17, r), 'band', (t) => 700 + 2600 * t, 1.6), swell(0.17, 0.05)), 0.7, i * 0.28); add(a, level(call({ f: 104, s: [0.5, 0.6], mouth: M, bend: hump(0.2), loud: 1 }, r), 0.8), 1, n * 0.28); return level(a, 0.32); },
  parrot: (what, r) => { const n = what === 'idle' ? r.int(1, 4) : 1, a = silence(n * 0.24 + 0.4); for (let i = 0; i < n; i++) { const s = what === 'death' ? 0.4 : r.range(0.09, 0.2), f = r.range(900, 1500) * (what === 'hurt' ? 1.4 : 1), b = r.range(-0.4, 0.5); add(a, throat({ s, pitch: (t) => f * (1 + (b * t) / s), formants: [[1700, 1, 3], [2900, 0.9, 4], [4300, 0.4, 5]], breath: 0.16, rough: [r.range(60, 95), 0.7], env: swell(s, 0.01), edge: 1600 }, r), r.range(0.7, 1), i * 0.22); } return level(a, how(what, 0.38)); },
  bat: squeak(5400, 0.12, [2, 5], 0.035),
  sporebrow: (what, r) => over(voice('shagbrow', what, r), voice('puffcap', what === 'idle' ? 'alert' : what, r), 0.28, 0.1),
  frog: beast({ f: 122, s: [0.16, 0.26], mouth: [[520, 1, 5], [1250, 0.8, 6], [2300, 0.2, 6]], bend: slide(0.95, 1.35), breath: 0.08, rough: [64, 0.75], edge: 360, times: [1, 3], gap: 0.12, loud: 0.36 }),
  turtle: (what, r) => { const s = what === 'idle' ? 0.5 : 0.3; return over(level(air(s, 900, 1.2, r), how(what, 0.22)), level(call({ f: what === 'hurt' ? 330 : 190, s: [s * 0.8, s], mouth: U, breath: 0.5, loud: 1 }, r), 1), 0.7); },

  squid: wet(230, 0.3, 5), glow_squid: (what, r) => over(wet(260, 0.3, 5)(what, r), ring(0.5, [[1180, 0.5, 0.1], [1770, 0.3, 0.08]], r), 0.2), trout: wet(620, 0.2, 2), char: wet(520, 0.22, 2), reef_fish: wet(900, 0.16, 2), tadpole: wet(1200, 0.12, 2),
  pufferfish: (what, r) => over(wet(480, 0.26, 3)(what, r), air(0.4, (t) => 700 + 1500 * t, 1.6, r), 0.5),
  dolphin: (what, r) => { // whistles and clicks
    const a = silence(1.5), n = what === 'idle' ? r.int(8, 18) : 6, whistle = what !== 'idle' || r.chance(0.6);
    for (let i = 0; i < n; i++) add(a, click(r, 3800, 7600, 0.0012), 0.6, i * 0.026);
    if (whistle) { const s = what === 'death' ? 0.8 : r.range(0.3, 0.5), f = r.range(2300, 3100), b = r.pick([1, -1]); add(a, curve(tone(s, (t) => f * (1 + 0.4 * b * Math.sin((Math.PI * t * 1.4) / s) - (what === 'death' ? t * 0.6 : 0))), swell(s, 0.05)), 0.8, n * 0.026 * 0.6); }
    return level(a.slice(0, Math.round(1.2 * RATE)) as Wave, how(what, 0.34));
  },
  axolotl: squeak(1500, 0.24, [1, 3], 0.09),
  nautilus: (what, r) => over(wet(300, 0.28, 4)(what, r), curve(tone(0.5, (t) => 210 + 60 * t, (p) => Math.sin(p) + 0.3 * Math.sin(3 * p)), swell(0.5, 0.15)), 0.6), grave_nautilus: (what, r) => over(wet(190, 0.32, 5)(what, r), call({ ...groan, s: [0.5, 0.7], mouth: U, loud: 1 }, r), 0.7),
  anglerfish: beast({ f: 150, s: [0.7, 1.2], mouth: deep(U, 0.9), bend: hump(0.35), breath: 0.2, quiver: [3.5, 0.06], edge: 340, attack: 0.2, loud: 0.42 }, {}, (a, _w, r) => over(a, gurgle(a.length / RATE - 0.15, 6, r), 0.35)),
  great_angler: beast({ f: 66, s: [1.2, 2], mouth: deep(U, 0.7), bend: hump(0.4), breath: 0.25, quiver: [2.6, 0.07], edge: 260, attack: 0.35, loud: 0.56 }, {}, (a, _w, r) => over(a, gurgle(a.length / RATE - 0.15, 9, r, 90, 260), 0.4)),

  settler: babble(168, 0.36), pedlar: babble(134, 0.38, { breath: 0.2 }), citizen: babble(174, 0.34), bandit: babble(112, 0.42, { rough: [38, 0.4], size: 0.92 }), marauder: babble(94, 0.46, { rough: [30, 0.55], size: 0.86 }), warlock: babble(150, 0.42, { rough: [58, 0.35], breath: 0.3, size: 1.05 }),
  imp: (what, r) => (what === 'hurt' || what === 'death' ? squeak(1700, 0.4, [1, 1], 0.12)(what, r) : laugh(880 * r.range(0.92, 1.1), what === 'alert' ? 7 : r.int(3, 5), 0.32, deep(I, 1.4), r)),
  war_ox: beast(growl(52, 0.56, [0.9, 1.4], [[230, 1, 3], [520, 0.8, 3.5], [1200, 0.3, 4]]), { howl: { f: 66, s: [1.6, 2.1], loud: 0.85 } }),
  iron_golem: (what, r) => { const s = 0.9, a = silence(s + 0.3); if (what === 'idle') { add(a, creak(r, 0.5, 60, 120), 1.2); add(a, metal(190, 0.5, r), 0.25, 0.3); } else { add(a, metal(r.range(250, 330), s, r), 1); add(a, thump(70, 0.06), 0.9); if (what === 'death') for (let i = 0; i < 6; i++) add(a, metal(r.range(300, 700), 0.4, r), 0.4, 0.1 + r.next() * 0.6); } return level(a, how(what, 0.5)); },
  snowman: (what, r) => { const a = silence(0.6); for (let i = 0; i < (what === 'death' ? 5 : 2); i++) add(a, CONTACT.snow(r, 0.9), 1, i * 0.09); return level(a, how(what, 0.34)); },
  porter: (what, r) => { const a = silence(0.6), n = what === 'idle' ? r.int(2, 4) : 3; for (let i = 0; i < n; i++) add(a, metal(r.range(900, 1500), 0.22, r), r.range(0.5, 1), i * r.range(0.07, 0.12)); add(a, creak(r, 0.2, 420, 640), 0.5, 0.05); return level(a, how(what, 0.3)); },
  pixie: (what, r) => { const a = silence(1), notes = what === 'hurt' || what === 'death' ? [1568, 1245, 988] : [1046.5, 1318.5, 1568, 1760, 2093]; let at = 0; for (let i = 0; i < (what === 'idle' ? r.int(2, 4) : 3); i++) { const f = what === 'idle' ? r.pick(notes) : notes[what === 'alert' ? i * 2 : i]!; add(a, ring(0.4, [[f, 0.6, 0.09], [f * 2.01, 0.25, 0.05], [f * 3.9, 0.08, 0.02]], r), 0.9, at); add(a, curve(tone(0.16, () => f / 2), swell(0.16, 0.03)), 0.5, at); at += r.range(0.09, 0.17); } return level(a, how(what, 0.3)); },

  barrow_king: beast({ ...growl(46, 0.62, [1.1, 1.8]), breath: 0.45, rough: [14, 0.8], attack: 0.2 }, { howl: { f: 60, s: [2, 2.6], loud: 0.9 } }, (a, _w, r) => over(over(a, metal(118, 0.9, r), 0.5), call({ ...groan, f: 150, s: [0.7, 0.9], loud: 1 }, r), 0.35)),
  dragon: beast({ ...growl(44, 0.66, [1, 1.7], [[260, 1, 3], [640, 0.9, 3], [1500, 0.4, 4]]), breath: 0.5, rough: [21, 0.75], attack: 0.12 }, { howl: { f: 58, s: [2.2, 2.8], bend: (u) => 0.8 + 0.6 * Math.sin(Math.PI * u) - 0.2 * u, loud: 0.95 }, hurt: { f: 96, s: [0.4, 0.55] }, death: { s: [2.4, 2.8], loud: 0.95 } }),
};
export const speak = (who: string, what: Mouth, r: Rng): Wave => (VOICES[who] ? VOICES[who]!(what, r) : voice(who, what, r));
export const TONGUES = Object.keys(VOICES);

// ------------------------------------------------------------------ single events

const horn = (f: number, r: Rng): Wave => { const s = 2.6, a = throat({ s, pitch: (t) => f * (1 - 0.22 * Math.exp(-t * 9)) * (1 + 0.004 * Math.sin(t * 32) * Math.min(1, t)), formants: [[f * 2, 1, 2.5], [f * 3.4, 0.8, 3], [f * 6, 0.35, 4]], breath: 0.08, env: [[0, 0], [0.09, 0.8], [0.9, 1], [1.7, 0.7], [s, 0]], edge: f * 2.4 }, r); return level(a, 0.75); };
/** A star of a rocket goes off. Close by it cracks; from afar only the low part of it is left, and it rolls away. */
function burst(r: Rng, big: number, far: boolean): Wave {
  const s = (far ? 2.3 : 1.5) * Math.sqrt(big), a = silence(s + 0.4);
  if (!far) { add(a, pluck(filter(noise(0.22, r), 'high', 800, 0.8), 0.0005, 0.026), 1.2); add(a, crackle(0.7, 24, r, 1500, 5400), 0.4, 0.06); }
  add(a, pluck(filter(noise(s, r), 'low', (t) => (far ? 130 + 380 * Math.exp(-t * 3) : 150 + 2700 * Math.exp(-t * 9)), 0.8), far ? 0.018 : 0.002, 0.2 * big), 1.6);
  add(a, thump((far ? 54 : 74) / big, 0.09 * big), 1.3);
  for (const at of [0.19, 0.41]) add(a, pluck(filter(noise(0.6, r), 'low', far ? 260 : 700, 0.8), 0.02, 0.11), 0.3 * r.range(0.6, 1), at * r.range(0.9, 1.2)); // thrown back by hills and walls
  for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i]! * 1.7);
  return level(a, Math.min(0.98, 0.7 * big));
}
const MORE: Record<string, (r: Rng) => Wave> = {
  drawn: (r) => { const a = silence(0.9); add(a, creak(r, 0.7, 210, 380), 0.6); add(a, scatter(0.7, 14, r, () => pluck(filter(noise(0.03, r), 'band', r.range(600, 1300), 4), 0.002, 0.006)), 0.8); return level(a, 0.3); },
  squelch: (r) => level(slap(r, 1), 0.5),
  blink: (r) => { const s = 0.5, a = silence(0.7); add(a, curve(tone(s, (t) => 260 + 1500 * t * t * 4, (p) => Math.sin(p) + 0.4 * Math.sin(1.5 * p)), [[0, 0], [0.36, 0.7], [0.4, 1], [s, 0]])); add(a, curve(filter(noise(s, r), 'band', (t) => 900 + 6000 * t, 1.6), [[0, 0], [0.38, 1], [s, 0]]), 0.8); add(a, bubble(r, 900, 0.1), 0.7, 0.4); return level(a, 0.42); },
  cure: (r) => { const a = silence(1.5); add(a, air(1.1, (t) => 500 + 1500 * t, 1.6, r), 0.7); for (let i = 0; i < 9; i++) add(a, bubble(r, 300 + i * 80, 0.1), 0.5, i * 0.09); [440, 659.25].forEach((f, i) => add(a, ring(0.9, [[f, 0.4, 0.3], [f * 2.01, 0.12, 0.14]]), 0.6, 0.3 + i * 0.22)); return level(a, 0.45); },
  cured: () => { const a = silence(2); [392, 493.88, 587.33, 783.99, 987.77].forEach((f, i) => add(a, ring(1.4, [[f, 0.5, 0.36], [f * 2.01, 0.16, 0.18], [f * 3.98, 0.05, 0.08]]), 0.7, i * 0.09)); return level(a, 0.45); },
  // struck bronze: a strike note with a minor third above it, and a hum an octave below that outlasts all the rest
  bell: (r) => { const f = 523.25 * r.range(0.995, 1.005), a = silence(4.2); add(a, ring(4, [[f * 0.5, 0.42, 1.5], [f, 0.55, 0.85], [f * 1.189, 0.42, 0.7], [f * 1.498, 0.24, 0.5], [f * 2.004, 0.5, 0.42], [f * 2.52, 0.16, 0.24], [f * 3.01, 0.18, 0.2], [f * 4.17, 0.12, 0.12], [f * 5.43, 0.07, 0.07]], r)); add(a, pluck(filter(noise(0.05, r), 'high', 2600, 0.8), 0.0006, 0.008), 0.5); return level(a, 0.6); },
  flop: (r) => { const a = silence(0.3); add(a, pluck(filter(noise(0.16, r), 'low', 1700, 1), 0.002, 0.022), 1); add(a, bubble(r, 420, 0.09), 0.5, 0.01); add(a, thump(150, 0.016), 0.6); return level(a, 0.45); },
  snowHit: (r) => { const a = silence(0.35); add(a, CONTACT.snow(r, 1), 1); add(a, pluck(filter(noise(0.16, r), 'low', 900), 0.001, 0.025), 1); return level(a, 0.5); },
  spat: (r) => { const a = silence(0.4); add(a, curve(filter(noise(0.16, r), 'band', (t) => 2600 - 9000 * t, 1.1), [[0, 0], [0.02, 1], [0.16, 0]]), 1); add(a, bubble(r, 600, 0.09), 0.7, 0.05); return level(a, 0.5); },
  // one sharp crack, torn into several, and what is left of it among the hills
  thunder: (r) => {
    const s = 4.4, a = silence(s + 0.2);
    add(a, curve(filter(noise(0.5, r), 'high', 700, 0.6), [[0, 0], [0.002, 1], [0.03, 0.45], [0.09, 0.8], [0.2, 0.25], [0.5, 0]]), 0.75);
    const claps = [0, 1].map(() => curve(filter(noise(0.9, r), 'low', (t) => 3400 * Math.exp(-t * 6) + 160, 0.8), [[0, 0], [0.004, 1], [0.12, 0.45], [0.9, 0]]));
    for (let i = 0; i < 7; i++) { const u = r.next(); add(a, claps[i & 1]!, (0.9 - 0.55 * u) * (i & 2 ? -1 : 1), 0.02 + 0.85 * u * u); }
    return level(add(a, rumble(s, r, 420, 0.7), 0.9, 0.05), 0.98);
  },
  thunderFar: (r) => level(rumble(6.5, r, 190, 0.25), 0.9),
  gust: (r) => level(curve(filter(noise(0.8, r), 'band', (t) => 380 + 1700 * Math.exp(-t * 5), 1.2), [[0, 0], [0.03, 1], [0.3, 0.5], [0.8, 0]]), 0.62),
  knock: (r) => { const a = silence(0.35); add(a, CONTACT.wood(r, 1), 1.1); add(a, ring(0.2, [[260, 0.7, 0.03], [610, 0.4, 0.02]], r), 0.8); return level(a, 0.62); },
  saved: (r) => { const a = silence(2.6); add(a, pluck(filter(noise(1.2, r), 'band', (t) => 5200 * Math.exp(-t * 2) + 500, 1), 0.01, 0.3), 0.7); [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => add(a, ring(1.8, [[f, 0.5, 0.4], [f * 2.76, 0.18, 0.16], [f * 5.4, 0.06, 0.06]], r), 0.6, 0.04 * i)); add(a, thump(60, 0.12), 0.9); return level(a, 0.62); },
  horn: (r) => horn(196, r), hornHigh: (r) => horn(293.7, r), hornLow: (r) => horn(130.8, r),
  ember: (r) => { const a = silence(0.7); add(a, curve(filter(noise(0.6, r), 'band', (t) => 500 + 2300 * Math.exp(-t * 8), 0.9), [[0, 0], [0.02, 1], [0.6, 0]]), 1); add(a, crackle(0.5, 18, r), 0.7); return level(a, 0.55); },
  fireball: (r) => { const a = silence(1.1); add(a, curve(filter(noise(1, r), 'low', (t) => 300 + 2600 * Math.exp(-t * 5), 0.9), [[0, 0], [0.04, 1], [0.4, 0.5], [1, 0]]), 1); add(a, thump(58, 0.09), 1.1); add(a, crackle(0.8, 20, r), 0.4); return level(a, 0.75); },
  bolt: (r) => { const a = silence(0.4); add(a, CONTACT.wood(r, 1), 1.1); add(a, ring(0.25, [[240, 0.9, 0.03], [480, 0.5, 0.02], [960, 0.25, 0.012]], r)); add(a, curve(filter(noise(0.2, r), 'band', (t) => 3300 - 9000 * t, 1.1), [[0, 0], [0.008, 1], [0.2, 0]]), 0.8); return level(a, 0.62); },
  wind: (r) => { const a = silence(0.8); for (let i = 0; i < 9; i++) add(a, click(r, 1500, 2300, 0.004), 0.7, i * 0.055); add(a, creak(r, 0.5, 190, 300), 0.5); return level(a, 0.3); },
  spell: (r) => { const a = silence(1.6); [146.8, 220, 277.2, 415.3].forEach((f, i) => add(a, curve(tone(1.3, (t) => f * (1 + 0.12 * t + 0.02 * Math.sin(t * 40)), (p) => Math.sin(p) + 0.3 * Math.sin(2 * p)), [[0, 0], [0.4, 1], [1.3, 0]]), 0.5, i * 0.04)); add(a, air(1.3, (t) => 900 + 2400 * t, 3, r), 0.5); return level(a, 0.55); },
  jaws: (r) => { const a = silence(0.4); add(a, metal(620, 0.3, r), 0.5, 0.03); add(a, CONTACT.stone(r, 1), 1.2, 0.03); add(a, air(0.12, 1500, 1, r), 0.6); return level(a, 0.65); },
  boom: (r) => { const s = 1.7, a = silence(s + 0.2); add(a, curve(tone(s, (t) => 62 + 190 * Math.exp(-t * 6), (p) => Math.sin(p) + 0.35 * Math.sin(3 * p)), [[0, 0], [0.012, 1], [0.5, 0.45], [s, 0]]), 1.4); add(a, curve(filter(noise(s, r), 'band', (t) => 300 + 2600 * Math.exp(-t * 7), 2.4), [[0, 0], [0.01, 1], [s, 0]]), 0.9); for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i]! * 1.6); return level(a, 0.95); },
  beam: (r) => { const s = 1.6, a = tone(s, (t) => 150 + 420 * (t / s) ** 2, (p) => Math.sin(p) + 0.5 * Math.sin(2.01 * p) + 0.25 * Math.sin(5 * p)); add(a, filter(noise(s, r), 'band', (t) => 900 + 1800 * t, 4), 0.5); return level(curve(a, [[0, 0], [0.5, 0.4], [s * 0.94, 1], [s, 0]]), 0.4); },
  zap: (r) => { const a = silence(0.5); add(a, zing(0.3, (t) => 1300 - 2900 * t, r), 0.9); add(a, crackle(0.25, 14, r, 2600, 7000), 0.8); return level(a, 0.5); },
  coin: (r) => { const a = silence(0.6); for (const at of [0, 0.07, 0.12]) { const f = r.range(2300, 3100); add(a, ring(0.4, [[f, 0.6, 0.07], [f * 1.51, 0.4, 0.05], [f * 2.7, 0.2, 0.025]], r), r.range(0.6, 1), at); } return level(a, 0.4); },
  sniff: (r) => { const a = silence(0.7); for (const at of [0, 0.2, 0.36]) add(a, curve(filter(noise(0.13, r), 'band', (t) => 900 + 5200 * t, 1.5), swell(0.13, 0.04)), 0.8, at); return level(a, 0.34); },
  ink: (r) => { const a = silence(0.8); add(a, gurgle(0.5, 12, r, 160, 420), 1); add(a, air(0.6, (t) => 700 - 600 * t, 1, r, 0.08), 0.9); return level(a, 0.5); },
  flap: (r) => { const a = silence(0.6); add(a, curve(filter(noise(0.5, r), 'low', (t) => 260 + 900 * Math.sin(Math.min(1, t / 0.4) * Math.PI), 0.9), [[0, 0], [0.14, 1], [0.5, 0]]), 1); add(a, CONTACT.cloth(r, 1), 0.7, 0.12); return level(a, 0.6); },
  beat: (r) => { const a = silence(0.62), f = r.range(0.92, 1.1); add(a, curve(filter(noise(0.56, r), 'low', (t) => (150 + 560 * Math.sin(Math.min(1, t / 0.34) * Math.PI)) * f, 0.9), [[0, 0], [0.12, 1], [0.27, 0.42], [0.56, 0]]), 1); add(a, curve(filter(noise(0.3, r), 'band', 2700 * f, 0.7), [[0, 0], [0.1, 0.6], [0.3, 0]]), 0.14, 0.03); return level(a, 0.5); }, // large feathers push the air down
  clank: (r) => { const a = silence(0.9); add(a, metal(r.range(280, 360), 0.8, r), 1); add(a, thump(80, 0.05), 0.8); add(a, click(r, 1800, 3600, 0.004), 0.7); return level(a, 0.7); },
  curl: (r) => { const a = silence(0.4); for (let i = 0; i < 7; i++) add(a, CONTACT.wood(r, 0.1), 0.5 + 0.06 * i, i * 0.032); return level(a, 0.34); },
  butt: (r) => { const a = silence(0.4); add(a, thump(120, 0.045), 1.2); add(a, CONTACT.wood(r, 1), 0.9); return level(a, 0.75); },
  shot: (r) => { const a = silence(0.8); add(a, curve(tone(0.5, (t) => 520 + 480 * Math.sin(t * 30) * Math.exp(-t * 4), (p) => Math.sin(p) + 0.3 * Math.sin(2 * p)), swell(0.5, 0.02)), 0.6); add(a, CONTACT.stone(r, 0.8), 0.8); return level(a, 0.45); },
  buried: (r) => { const a = silence(0.9); for (let i = 0; i < 7; i++) add(a, CONTACT.gravel(r, 1), 0.8, i * 0.1 + r.next() * 0.04); add(a, thump(60, 0.08), 1); return level(a, 0.7); },
  hearts: (r) => { const a = silence(0.7); add(a, thump(46, 0.08), 1.2); add(a, thump(42, 0.07), 0.9, 0.24); add(a, filter(noise(0.01, r), 'low', 200), 0.01); return level(a, 0.7); },
  unfold: (r) => { const a = silence(0.75); add(a, curve(filter(noise(0.5, r), 'low', (t) => 420 + 1700 * Math.sin(Math.min(1, t / 0.34) * Math.PI), 0.9), [[0, 0], [0.05, 1], [0.18, 0.45], [0.5, 0]]), 1); add(a, CONTACT.cloth(r, 1), 1, 0.015); add(a, CONTACT.cloth(r, 0.6), 0.6, 0.16); add(a, creak(r, 0.2, 260, 420), 0.2, 0.02); return level(a, 0.5); },
  sweep: (r) => { const a = silence(0.45), f = r.range(0.92, 1.1); add(a, curve(filter(noise(0.4, r), 'band', (t) => f * (700 + 3300 * Math.sin(Math.min(1, t / 0.27) * Math.PI)), 1.1), [[0, 0], [0.09, 1], [0.2, 0.55], [0.4, 0]]), 1); add(a, curve(ring(0.4, [[3150 * f, 0.4, 0.09], [4720 * f, 0.25, 0.06]], r), [[0, 0], [0.08, 1], [0.4, 0.4]]), 0.12); return level(a, 0.5); },
  recall: (r) => { const s = 0.95, a = silence(s + 0.2); add(a, curve(filter(noise(s, r), 'band', (t) => 420 + 2600 * (t / s) ** 2, 2.2), [[0, 0], [0.2, 0.6], [0.7, 1], [s, 0]]), 0.8); add(a, curve(tone(s, (t) => 330 + 420 * (t / s) ** 1.6 + 9 * Math.sin(t * 46), (p) => Math.sin(p) + 0.3 * Math.sin(2.76 * p)), [[0, 0], [0.12, 0.7], [0.6, 0.8], [s, 0]]), 0.5); return level(a, 0.42); },
  surge: (r) => { const s = 1.25, a = silence(s + 0.3); add(a, curve(filter(noise(s, r), 'low', (t) => 500 + 3600 * Math.exp(-t * 3.2), 0.8), [[0, 0], [0.05, 1], [0.5, 0.6], [s, 0]]), 1.2); add(a, curve(filter(noise(s, r), 'band', (t) => 900 + 1500 * Math.exp(-t * 4) + 260 * Math.sin(t * 38), 2.4), [[0, 0], [0.07, 1], [0.7, 0.4], [s, 0]]), 0.8); add(a, thump(74, 0.1), 0.9); for (let i = 0; i < 16; i++) add(a, bubble(r, r.range(260, 820), 0.1), 0.4, 0.1 + r.next() * 0.9); return level(a, 0.72); },
  rocket: (r) => { const s = 1.7, a = silence(s + 0.1), up = r.range(0.9, 1.1); add(a, curve(filter(noise(s, r), 'band', (t) => up * (620 + 2700 * (1 - Math.exp(-t * 2.6))), 1.0), [[0, 0], [0.025, 1], [0.5, 0.62], [s, 0]]), 1); add(a, curve(tone(s, (t) => up * (380 + 1150 * (1 - Math.exp(-t * 2.1)) + 14 * Math.sin(t * 71)), (p) => Math.sin(p) + 0.35 * Math.sin(2 * p)), [[0, 0], [0.07, 0.6], [0.7, 0.3], [s, 0]]), 0.17); add(a, crackle(1.2, 46, r, 1700, 6400), 0.45); add(a, thump(90, 0.03), 0.7); return level(a, 0.62); },
  starBurst: (r) => burst(r, 1, false), largeBurst: (r) => burst(r, 1.5, false), starBurstFar: (r) => burst(r, 1, true), largeBurstFar: (r) => burst(r, 1.5, true),
  twinkle: (r) => level(scatter(1.5, 95, r, () => click(r, 1900, 7600, r.range(0.0012, 0.0045)), (u) => 1 - Math.sqrt(1 - u)), 0.6),
  twinkleFar: (r) => level(filter(scatter(1.6, 80, r, () => click(r, 1100, 3400, r.range(0.002, 0.006)), (u) => 1 - Math.sqrt(1 - u)), 'low', 2300, 0.7), 0.5),
  rise: (r) => { const s = 3.4, a = silence(s); add(a, curve(tone(s, (t) => 38 + 16 * t, (p) => Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.25 * Math.sin(3 * p)), [[0, 0], [2.6, 1], [s, 0]]), 1); add(a, curve(filter(noise(s, r), 'low', (t) => 160 + 420 * t, 1), [[0, 0], [2.8, 1], [s, 0]]), 1.2); for (let i = 0; i < 16; i++) add(a, CONTACT.stone(r, 1), 0.35, r.next() * 2.8); return level(a, 0.85); },
};
export const SOUNDS: Record<string, (r: Rng) => Wave> = { ...EVENTS, ...MORE, ...HOUSEHOLD };
