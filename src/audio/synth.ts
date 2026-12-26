import { Rng } from '../core/math.ts';
import type { SoundKind } from '../world/blocks.ts';

/** Everything you hear is calculated here; the game ships no recordings. */
export const RATE = 44100;
export type Wave = Float32Array<ArrayBuffer>;
const TAU = Math.PI * 2;

export const silence = (s: number): Wave => new Float32Array(Math.max(1, Math.round(s * RATE)));
export function noise(s: number, r: Rng): Wave { const a = silence(s); for (let i = 0; i < a.length; i++) a[i] = r.next() * 2 - 1; return a; }

type Shape = 'low' | 'high' | 'band';
/** Second order filter, applied in place. The cutoff may move over time. */
export function filter(a: Wave, shape: Shape, freq: number | ((t: number) => number), q = 0.7): Wave {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  const set = (f: number) => {
    const w = (TAU * Math.min(f, RATE * 0.45)) / RATE, al = Math.sin(w) / (2 * q), c = Math.cos(w), n = 1 + al;
    if (shape === 'low') { b0 = (1 - c) / 2 / n; b1 = (1 - c) / n; b2 = b0; } else if (shape === 'high') { b0 = (1 + c) / 2 / n; b1 = -(1 + c) / n; b2 = b0; } else { b0 = al / n; b1 = 0; b2 = -b0; }
    a1 = (-2 * c) / n; a2 = (1 - al) / n;
  };
  const moving = typeof freq === 'function';
  if (!moving) set(freq);
  for (let i = 0; i < a.length; i++) {
    if (moving && (i & 31) === 0) set(freq(i / RATE));
    const x = a[i]!, y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    a[i] = y;
  }
  return a;
}
/** Fast attack, exponential fall. */
export function pluck(a: Wave, attack: number, fall: number, from = 0): Wave {
  for (let i = 0; i < a.length; i++) { const t = i / RATE - from; a[i]! *= t < 0 ? 0 : t < attack ? t / attack : Math.exp(-(t - attack) / fall); }
  return a;
}
/** Volume curve through points of (seconds, level). */
export function curve(a: Wave, pts: [number, number][]): Wave {
  for (let i = 0, k = 0; i < a.length; i++) { const t = i / RATE; while (k < pts.length - 2 && t > pts[k + 1]![0]) k++; const [t0, v0] = pts[k]!, [t1, v1] = pts[k + 1]!; a[i]! *= v0 + (v1 - v0) * Math.min(1, Math.max(0, (t - t0) / (t1 - t0 || 1))); }
  return a;
}
export function add(to: Wave, a: Wave, gain = 1, at = 0): Wave { const o = Math.round(at * RATE); for (let i = 0; i < a.length && i + o < to.length; i++) if (i + o >= 0) to[i + o]! += a[i]! * gain; return to; }
export function level(a: Wave, peak: number): Wave { let m = 1e-6; for (const v of a) m = Math.max(m, Math.abs(v)); const k = peak / m; for (let i = 0; i < a.length; i++) a[i]! *= k; const f = Math.min(300, a.length >> 1); for (let i = 0; i < f; i++) a[a.length - 1 - i]! *= i / f; return a; }
/** Struck object: a handful of decaying partials. */
export function ring(s: number, modes: [freq: number, amp: number, fall: number][], r?: Rng): Wave {
  const a = silence(s);
  for (const [f, g, fall] of modes) { const w = (TAU * f) / RATE, p = r ? r.next() * 0.6 : 0, d = Math.exp(-1 / (fall * RATE)); let e = g; for (let i = 0; i < a.length; i++) { a[i]! += Math.sin(i * w + p) * e; e *= d; } }
  return a;
}
/** Tone whose pitch follows a function of time. */
export function tone(s: number, freq: (t: number) => number, shape: (p: number) => number = Math.sin): Wave { const a = silence(s); let p = 0; for (let i = 0; i < a.length; i++) { p += (TAU * freq(i / RATE)) / RATE; a[i] = shape(p); } return a; }
/** Many small events scattered over a stretch of time. */
export function scatter(s: number, n: number, r: Rng, make: (k: number) => Wave, when: (u: number) => number = (u) => u): Wave { const a = silence(s + 0.12); for (let i = 0; i < n; i++) add(a, make(i / n), 0.35 + 0.65 * r.next(), when(r.next()) * s); return a; }

// ------------------------------------------------------------------ materials

export const click = (r: Rng, lo: number, hi: number, fall: number) => pluck(filter(noise(fall * 6, r), 'band', r.range(lo, hi), 1.2), 0.0006, fall);
export const thump = (f: number, fall: number) => pluck(tone(fall * 6, (t) => f * (1 + 0.8 * Math.exp(-t * 60))), 0.002, fall);
export const rustle = (s: number, n: number, r: Rng, lo: number, hi: number) => scatter(s, n, r, () => pluck(filter(noise(0.05, r), 'band', r.range(lo, hi), 0.9), 0.004, r.range(0.006, 0.016)));

/** How one contact with each material sounds; `hard` 0..1 goes from a soft step to a firm blow. */
export const CONTACT: Record<SoundKind, (r: Rng, hard: number) => Wave> = {
  stone: (r, h) => { const a = silence(0.2); add(a, click(r, 1500, 3000, 0.010), 1.1); add(a, ring(0.12, [[r.range(780, 980), 0.5, 0.013], [r.range(1650, 2100), 0.35, 0.009], [r.range(2900, 3600), 0.2, 0.006]], r), 0.8); add(a, thump(r.range(120, 160), 0.022), 0.4 + 0.6 * h); add(a, click(r, 2400, 4200, 0.005), 0.4, r.range(0.012, 0.03)); return a; },
  gravel: (r, h) => { const a = scatter(0.11, 13 + Math.round(8 * h), r, () => { const w = click(r, 1800, 5200, 0.004); add(w, ring(0.03, [[r.range(1900, 4600), 0.4, 0.004]], r)); return w; }); add(a, pluck(filter(noise(0.14, r), 'band', 900, 0.6), 0.008, 0.035), 0.7); add(a, thump(110, 0.02), 0.3 + 0.5 * h); return a; },
  sand: (r, h) => { const a = silence(0.24); add(a, curve(filter(noise(0.2, r), 'band', (t) => 2300 - 4200 * t, 0.55), [[0, 0], [0.018, 1], [0.06, 0.5], [0.2, 0]]), 1); add(a, thump(95, 0.02), 0.25 + 0.4 * h); return a; },
  dirt: (r, h) => { const a = silence(0.22); add(a, pluck(filter(noise(0.18, r), 'low', 1100, 0.7), 0.003, 0.028), 1); add(a, thump(r.range(88, 112), 0.03), 0.6 + 0.5 * h); add(a, rustle(0.08, 6, r, 1200, 2600), 0.5); return a; },
  grass: (r, h) => { const a = rustle(0.13, 15, r, 2300, 6800); add(a, pluck(filter(noise(0.16, r), 'low', 700, 0.7), 0.004, 0.026), 0.9); add(a, thump(90, 0.024), 0.25 + 0.45 * h); return a; },
  leaf: (r, h) => { const a = rustle(0.16, 22, r, 2600, 8200); add(a, curve(filter(noise(0.16, r), 'high', 3200, 0.6), [[0, 0], [0.02, 0.35], [0.16, 0]]), 0.6 + 0.3 * h); return a; },
  snow: (r, h) => { const a = scatter(0.12, 26, r, () => pluck(filter(noise(0.02, r), 'band', r.range(1100, 3300), 1.4), 0.001, 0.004)); add(a, pluck(filter(noise(0.16, r), 'band', 1500, 0.7), 0.012, 0.03), 0.8); add(a, thump(100, 0.022), 0.2 + 0.4 * h); return a; },
  wood: (r, h) => { const f = r.range(0.92, 1.1), a = silence(0.26); add(a, ring(0.24, [[185 * f, 0.9, 0.034], [412 * f, 0.6, 0.026], [742 * f, 0.4, 0.017], [1280 * f, 0.22, 0.011], [2150 * f, 0.1, 0.007]], r), 0.9); add(a, click(r, 1200, 2600, 0.004), 0.5 + 0.5 * h); return a; },
  cloth: (r, h) => { const a = silence(0.2); add(a, curve(filter(noise(0.18, r), 'low', 850, 0.6), [[0, 0], [0.012, 1], [0.05, 0.35], [0.18, 0]]), 1); add(a, thump(80, 0.025), 0.35 + 0.4 * h); return a; },
  glass: (r, h) => { const f = r.range(0.94, 1.08), a = silence(0.34); add(a, ring(0.32, [[2180 * f, 0.5, 0.05], [3420 * f, 0.4, 0.038], [5130 * f, 0.28, 0.025], [7360 * f, 0.16, 0.014]], r), 0.7); add(a, click(r, 3000, 6000, 0.003), 0.5 + 0.4 * h); return a; },
  metal: (r, h) => { const f = r.range(0.96, 1.05), a = silence(0.5); add(a, ring(0.48, [[523 * f, 0.5, 0.11], [1127 * f, 0.5, 0.085], [1968 * f, 0.34, 0.055], [2811 * f, 0.24, 0.036], [4130 * f, 0.14, 0.02]], r), 0.7); add(a, click(r, 2400, 5200, 0.004), 0.6); add(a, thump(130, 0.02), 0.3 * h); return a; },
  water: (r) => bubble(r, 420, 0.12),
};
export const bubble = (r: Rng, f: number, s: number): Wave => { const k = r.range(0.8, 1.3); return pluck(tone(s, (t) => f * k * (1 + t * 9)), 0.004, s * 0.28); };

export const touch = (kind: SoundKind, r: Rng): Wave => level(CONTACT[kind](r, 0.25), 0.5);
export const knock = (kind: SoundKind, r: Rng): Wave => level(CONTACT[kind](r, 0.9), 0.62);
/** A hoof is heavy, and sounds hollow on anything hard. */
export function hoof(kind: SoundKind, r: Rng): Wave {
  const a = silence(0.3), hard = kind === 'stone' || kind === 'metal' || kind === 'glass' ? 1 : kind === 'wood' ? 0.7 : kind === 'gravel' ? 0.4 : 0, f = r.range(0.9, 1.1);
  add(a, CONTACT[kind](r, 0.6), 0.6 - 0.2 * hard);
  add(a, thump(r.range(60, 76), 0.034), 0.9 - 0.4 * hard);
  if (hard) add(add(a, ring(0.2, [[540 * f, 0.9, 0.016], [870 * f, 0.7, 0.012], [1480 * f, 0.35, 0.007]], r), hard), click(r, 1500, 2600, 0.0025), 0.4 * hard);
  return level(a, 0.55);
}
/** A block set down: one firm contact and a small settling one. */
export function put(kind: SoundKind, r: Rng): Wave { const a = silence(0.5); add(a, CONTACT[kind](r, 1)); add(a, CONTACT[kind](r, 0.2), 0.35, 0.055); return level(a, 0.75); }
/** A block coming apart. */
export function crumble(kind: SoundKind, r: Rng): Wave {
  const a = silence(0.85);
  add(a, CONTACT[kind](r, 1), 1.1);
  add(a, CONTACT[kind](r, 0.8), 0.8, 0.035);
  const n = kind === 'glass' ? 22 : kind === 'metal' ? 4 : 11;
  for (let i = 0; i < n; i++) { const at = 0.03 + 0.42 * r.next() * r.next() * 1.4, w = kind === 'glass' ? ring(0.2, [[r.range(2400, 7800), 0.5, r.range(0.012, 0.05)]], r) : CONTACT[kind](r, 0); add(a, w, 0.5 * Math.exp(-at * 4.2) * r.range(0.4, 1), at); }
  return level(a, 0.85);
}

// ------------------------------------------------------------------ creatures

interface Throat { pitch: (t: number) => number; s: number; formants: [freq: number, gain: number, q: number][]; breath: number; rough?: [rate: number, depth: number]; env: [number, number][]; edge?: number }
/** A buzzing source shaped by a mouth. Good for bleats, growls and barks alike. */
export function throat(v: Throat, r: Rng): Wave {
  const src = silence(v.s), air = noise(v.s, r);
  let p = r.next(), wob = 0;
  for (let i = 0; i < src.length; i++) {
    const t = i / RATE;
    wob += (r.next() - 0.5) * 0.012; wob *= 0.9993;
    p += (v.pitch(t) * (1 + wob)) / RATE;
    const f = p % 1, saw = f < 0.62 ? Math.sin((f / 0.62) * Math.PI) ** 2 - 0.32 : -0.32, am = v.rough ? 1 - v.rough[1] * (0.5 + 0.5 * Math.sin(TAU * v.rough[0] * t * (1 + 0.1 * Math.sin(t * 13)) + wob * 30)) : 1;
    src[i] = (saw * (1 - v.breath) + air[i]! * v.breath * 0.6) * am;
  }
  const out = silence(v.s);
  for (const [f, g, q] of v.formants) add(out, filter(src.slice(), 'band', f, q), g);
  add(out, filter(src.slice(), 'low', v.edge ?? 500, 0.7), 0.25);
  return curve(out, v.env);
}
export const swell = (s: number, a = 0.06): [number, number][] => [[0, 0], [a, 1], [s * 0.6, 0.8], [s, 0]];
export type Mouth = 'idle' | 'alert' | 'hurt' | 'death' | 'bite' | 'howl' | 'purr';

/** Wings beating in anger. */
export const zing = (s: number, f: (t: number) => number, r: Rng): Wave => curve(add(tone(s, f, (p) => Math.sin(p) + 0.7 * Math.sin(2 * p + 0.5) + 0.5 * Math.sin(3 * p + 1) + 0.35 * Math.sin(5 * p)), filter(noise(s, r), 'band', 1500, 0.8), 0.35), [[0, 0], [0.012, 1], [s * 0.7, 0.8], [s, 0]]);

export function voice(who: string, what: Mouth, r: Rng): Wave {
  const k = r.range(0.92, 1.1);
  const fall = what === 'death' ? 0.55 : 0;
  switch (who) {
    case 'drumlin': { const s = what === 'hurt' ? 0.34 : what === 'death' ? 0.8 : r.range(0.5, 0.8), f = 292 * k; return level(throat({ s, pitch: (t) => f * (1 + 0.05 * Math.sin(TAU * 8.6 * t) * Math.min(1, t * 9) - fall * t * 0.6 + 0.07 * Math.exp(-t * 14)), formants: [[640, 1, 4], [1180, 0.8, 5], [2450, 0.35, 6]], breath: 0.12, rough: [8.6, 0.55], env: swell(s, 0.04) }, r), 0.55); }
    case 'shagbrow': { const s = what === 'hurt' ? 0.4 : what === 'death' ? 1.3 : what === 'bite' ? 0.35 : r.range(0.9, 1.4), f = (what === 'hurt' ? 118 : 78) * k; return level(throat({ s, pitch: (t) => f * (1 + 0.16 * Math.sin((Math.PI * t) / s) - fall * t * 0.25), formants: [[260, 1, 3], [560, 0.7, 4], [980, 0.25, 5]], breath: what === 'bite' ? 0.45 : 0.16, rough: [26, 0.35], env: swell(s, 0.14), edge: 300 }, r), 0.62); }
    case 'lopkin': { if (what === 'idle') { const a = silence(0.4); for (let i = 0; i < 3; i++) add(a, curve(filter(noise(0.06, r), 'band', r.range(2600, 3600), 2), [[0, 0], [0.02, 1], [0.06, 0]]), 0.5, 0.02 + i * 0.1); return level(a, 0.16); } const s = what === 'death' ? 0.34 : 0.17, f = 1650 * k; return level(throat({ s, pitch: (t) => f * (1 + 0.35 * Math.sin((Math.PI * t) / s) - fall * t), formants: [[1900, 1, 3], [3300, 0.6, 4]], breath: 0.25, env: swell(s, 0.02), edge: 2500 }, r), 0.4); }
    case 'cindertail': { const n = what === 'idle' ? r.int(1, 3) : 1, a = silence(0.2 * n + 0.35); for (let i = 0; i < n; i++) { const s = what === 'death' ? 0.4 : what === 'hurt' ? 0.22 : r.range(0.11, 0.16), f = (what === 'hurt' ? 760 : 560) * k; add(a, throat({ s, pitch: (t) => f * (1 + 0.55 * Math.sin((Math.PI * Math.min(1, (t / s) * 1.3))) - fall * t), formants: [[980, 1, 3], [1750, 0.7, 4], [3100, 0.3, 5]], breath: 0.22, env: swell(s, 0.015), edge: 900 }, r), 1, i * r.range(0.17, 0.23)); } return level(a, 0.45); }
    case 'wolf': {
      if (what === 'idle' || what === 'purr') { // panting, or a soft whine; both sound happy to whoever strokes it
        if (r.chance(what === 'purr' ? 0.5 : 0.35)) { const s = r.range(0.35, 0.55), f = 720 * k; return level(throat({ s, pitch: (t) => f * (1 + 0.22 * Math.sin((Math.PI * t) / s) + 0.03 * Math.sin(t * 46)), formants: [[900, 1, 4], [1900, 0.4, 5]], breath: 0.18, env: swell(s, 0.09), edge: 800 }, r), 0.24); }
        const n = r.int(3, 5), a = silence(n * 0.24 + 0.2);
        for (let i = 0; i < n; i++) add(a, curve(filter(noise(0.17, r), 'band', i % 2 ? 1250 : 1750, 1.1), [[0, 0], [0.05, 1], [0.17, 0]]), i % 2 ? 0.7 : 1, i * 0.21 + r.next() * 0.02);
        return level(a, 0.2);
      }
      if (what === 'howl') { // climbs, holds the note with a slight waver and sinks
        const s = r.range(2.2, 3.1), f = 285 * k, top = r.range(1.75, 2.05);
        return level(throat({ s, pitch: (t) => f * (1 + (top - 1) * Math.min(1, t / 0.55) ** 0.6 - 0.55 * Math.max(0, (t - s * 0.62) / (s * 0.38)) ** 1.6) * (1 + 0.010 * Math.sin(t * 31) * Math.min(1, t)), formants: [[540, 1, 3], [980, 0.55, 4], [1650, 0.16, 5]], breath: 0.09, env: [[0, 0], [0.22, 0.75], [s * 0.45, 1], [s * 0.78, 0.6], [s, 0]], edge: 720 }, r), 0.6);
      }
      if (what === 'alert') { const s = 0.17, a = silence(0.75); for (const at of [0, 0.3]) add(a, throat({ s, pitch: (t) => 300 * k * (1 + 0.4 * Math.sin(Math.PI * Math.min(1, (t / s) * 1.4))), formants: [[560, 1, 3], [1150, 0.8, 3.5], [2300, 0.35, 4]], breath: 0.3, rough: [60, 0.35], env: swell(s, 0.012), edge: 420 }, r), 1, at); return level(a, 0.6); }
      if (what === 'bite') { const s = 0.4, a = throat({ s, pitch: () => 92 * k, formants: [[420, 1, 3], [980, 0.8, 3.5], [2100, 0.4, 4]], breath: 0.45, rough: [36, 0.8], env: swell(s, 0.05), edge: 300 }, r); add(a, click(r, 1700, 2900, 0.006), 1.2, 0.24); return level(a, 0.6); }
      const s = what === 'death' ? 0.9 : 0.24, f = 860 * k;
      return level(throat({ s, pitch: (t) => f * (1 + 0.45 * Math.exp(-t * 16) - (what === 'death' ? 0.45 : 0.9) * t + 0.03 * Math.sin(t * 60)), formants: [[1050, 1, 3], [2100, 0.6, 4], [3300, 0.25, 5]], breath: 0.14, env: swell(s, 0.012), edge: 1100 }, r), 0.5);
    }
    case 'pig': {
      if (what === 'hurt' || what === 'death') { const s = what === 'death' ? 1.0 : 0.36, f = 610 * k; return level(throat({ s, pitch: (t) => f * (1 + 0.35 * Math.sin((Math.PI * t) / s) - fall * t * 0.8), formants: [[1250, 1, 3], [2500, 0.8, 4], [3800, 0.35, 5]], breath: 0.22, rough: [72, 0.55], env: swell(s, 0.03), edge: 1100 }, r), 0.5); }
      const n = what === 'idle' ? r.int(1, 3) : 1, a = silence(n * 0.3 + 0.2);
      for (let i = 0; i < n; i++) { const s = r.range(0.13, 0.24), f = r.range(82, 112) * k; add(a, throat({ s, pitch: (t) => f * (1 + 0.3 * Math.sin((Math.PI * t) / s)), formants: [[390, 1, 3], [860, 0.7, 4], [1650, 0.35, 4]], breath: 0.42, rough: [41, 0.75], env: swell(s, 0.02), edge: 380 }, r), r.range(0.7, 1), i * r.range(0.24, 0.3)); }
      return level(a, 0.45);
    }
    case 'horse': {
      if (what === 'idle' || what === 'bite') { // air blown through loose lips
        const s = r.range(0.5, 0.75), src = filter(noise(s, r), 'band', (t) => 1050 - 500 * t, 0.8), rate = r.range(19, 25);
        for (let i = 0; i < src.length; i++) { const t = i / RATE; src[i]! *= 0.35 + 0.65 * Math.max(0, Math.sin(TAU * rate * t * (1 - 0.25 * t))) ** 1.5; }
        const a = silence(s + 0.1);
        add(a, curve(src, [[0, 0], [0.05, 1], [s * 0.5, 0.7], [s, 0]]));
        return level(a, 0.42);
      }
      const s = what === 'alert' ? r.range(1.2, 1.5) : what === 'death' ? 1.3 : 0.45, f = (what === 'death' ? 420 : 760) * k;
      return level(throat({ s, pitch: (t) => f * (1 + 0.28 * Math.exp(-t * 7) - (0.42 * t) / s - fall * t * 0.3) * (1 + 0.085 * Math.sin(TAU * 11.5 * t) * Math.min(1, t * 5)), formants: [[980, 1, 3], [1750, 0.8, 3.5], [2900, 0.45, 4]], breath: 0.2, rough: [11.5, 0.4], env: [[0, 0], [0.05, 1], [s * 0.65, 0.75], [s, 0]], edge: 850 }, r), 0.55);
    }
    case 'hen': case 'cock': {
      const low = who === 'cock' ? 0.84 : 1, beak: [number, number, number][] = [[960, 1, 3.2], [1850, 0.75, 4], [2900, 0.35, 5]];
      const cluck = (s: number, f0: number, f1: number, f2: number, rough = 0.2) => throat({ s, pitch: (t) => { const u = t / s; return (u < 0.4 ? f0 + (f1 - f0) * (u / 0.4) : f1 + (f2 - f1) * ((u - 0.4) / 0.6)) * k * low; }, formants: beak, breath: 0.16, rough: [62, rough], env: [[0, 0], [0.008, 1], [s * 0.55, 0.7], [s, 0]], edge: 620 }, r);
      if (what === 'alert' && who === 'cock') { // once over the whole valley
        const a = silence(2.3), beat = (at: number, s: number, pts: [number, number][], g: number) => add(a, throat({ s, pitch: (t) => { const u = t / s; let i = 0; while (i < pts.length - 2 && u > pts[i + 1]![0]) i++; const [u0, f0] = pts[i]!, [u1, f1] = pts[i + 1]!; return (f0 + (f1 - f0) * Math.min(1, (u - u0) / (u1 - u0))) * k; }, formants: [[1150, 1, 3], [2150, 0.85, 3.6], [3400, 0.4, 4.5]], breath: 0.13, rough: [78, 0.32], env: [[0, 0], [0.02, 1], [s * 0.75, 0.85], [s, 0]], edge: 900 }, r), g, at);
        beat(0, 0.17, [[0, 460], [0.6, 640], [1, 600]], 0.7); beat(0.21, 0.13, [[0, 690], [1, 740]], 0.75); beat(0.38, 0.40, [[0, 720], [0.35, 960], [1, 880]], 0.95); beat(0.83, 1.15, [[0, 800], [0.16, 1010], [0.55, 930], [1, 560]], 1);
        return level(a, 0.7);
      }
      if (what === 'hurt' || what === 'death') { const s = what === 'death' ? 0.62 : 0.3; return level(cluck(s, 560, what === 'death' ? 900 : 980, what === 'death' ? 380 : 700, 0.55), 0.55); }
      const a = silence(1.9), n = r.int(1, 5);
      let at = 0;
      for (let i = 0; i < n; i++) { const s = r.range(0.055, 0.095), f = r.range(330, 430); add(a, cluck(s, f, f * 1.28, f * 0.82), r.range(0.55, 0.9), at); at += s + r.range(0.09, 0.24); }
      if (what === 'alert' || r.chance(0.3)) add(a, cluck(r.range(0.3, 0.5), 380, 640, 430, 0.35), 1, at); // and out with it
      return level(a, what === 'alert' ? 0.5 : 0.34);
    }
    case 'chick': {
      const n = what === 'idle' ? r.int(1, 4) : what === 'death' ? 1 : 2, a = silence(n * 0.24 + 0.2), up = what === 'idle' ? 1 : 1.18;
      for (let i = 0; i < n; i++) { const f = r.range(2900, 3500) * up, s = what === 'death' ? 0.2 : r.range(0.075, 0.115); add(a, curve(tone(s, (t) => f * (0.92 + 0.42 * Math.sin((Math.PI * t) / s) - (what === 'idle' ? 0.05 : 0.3) * (t / s)), (p) => Math.sin(p) + 0.16 * Math.sin(2 * p) + 0.06 * Math.sin(3 * p)), [[0, 0], [0.012, 1], [s * 0.6, 0.8], [s, 0]]), r.range(0.7, 1), i * r.range(0.17, 0.23)); }
      return level(a, 0.24);
    }
    case 'bee': return level(zing(what === 'death' ? 0.45 : 0.2, (t) => (what === 'death' ? 260 - 330 * t : 250 + 520 * t) * k, r), 0.3);
    case 'cragling': {
      const s = what === 'idle' ? 0.9 : what === 'alert' ? 1.2 : what === 'death' ? 1.4 : 0.35, a = silence(s + 0.2);
      add(a, curve(filter(noise(s, r), 'low', (t) => 190 + 120 * Math.sin(t * 21), 2.2), swell(s, 0.1)), 1.8);
      const n = what === 'death' ? 24 : what === 'hurt' ? 7 : 6;
      for (let i = 0; i < n; i++) add(a, CONTACT.stone(r, 1), r.range(0.4, 1), r.next() * s);
      if (what === 'alert') add(a, throat({ s, pitch: () => 46 * k, formants: [[210, 1, 3], [480, 0.7, 3]], breath: 0.4, rough: [19, 0.8], env: swell(s, 0.2), edge: 200 }, r), 1.4);
      return level(a, 0.62);
    }
    default: { // puffcap: a breath across the mouth of a bottle
      const hoo = (s: number, from: number, to: number): Wave => {
        const f = (t: number) => k * (from + (to - from) * Math.min(1, t / s) ** 1.4), a = tone(s, f, (p) => Math.sin(p) + 0.07 * Math.sin(2 * p) + 0.13 * Math.sin(3 * p));
        add(a, filter(noise(s, r), 'band', f, 5), 0.8);
        add(a, filter(noise(s, r), 'band', 2100, 0.8), 0.05);
        return curve(a, [[0, 0], [0.03, 1], [s * 0.6, 0.75], [s, 0]]);
      };
      if (what === 'idle') { // hums to itself
        const n = r.int(1, 3), a = silence(n * 0.3 + 0.2);
        for (let i = 0; i < n; i++) { const f = r.pick([380, 428, 507, 570]); add(a, hoo(r.range(0.16, 0.26), f * 0.96, f), r.range(0.7, 1), i * r.range(0.25, 0.3)); }
        return level(a, 0.3);
      }
      if (what === 'alert') return level(add(add(silence(0.72), hoo(0.13, 430, 455), 0.65), hoo(0.4, 440, 700), 1, 0.2), 0.4); // oh? who is that?
      if (what === 'hurt') return level(add(hoo(0.24, 980, 520), thump(170, 0.02), 0.5), 0.45);
      const s = 0.8, a = silence(s + 0.1); // all the air goes out of it
      add(a, curve(filter(noise(s, r), 'band', (t) => 900 - 700 * Math.sin((Math.PI * t) / s), 3.2), swell(s, s * 0.35)), 1);
      add(a, curve(tone(s, (t) => 420 * k * (1 - 0.55 * Math.min(1, t / s))), swell(s, 0.05)), 0.4);
      add(a, bubble(r, 240, 0.2), 0.8, 0.05);
      return level(a, 0.42);
    }
  }
}

// ------------------------------------------------------------------ single events

const wood = CONTACT.wood, stone = CONTACT.stone;
export const EVENTS: Record<string, (r: Rng) => Wave> = {
  pop: (r) => level(pluck(tone(0.09, (t) => 420 * r.range(0.95, 1.05) * (1 + t * 11)), 0.003, 0.022), 0.5),
  click: (r) => level(add(add(silence(0.09), ring(0.06, [[820, 0.6, 0.010], [1900, 0.35, 0.006]], r)), click(r, 2400, 3200, 0.002), 0.4), 0.34),
  craft: (r) => { const a = silence(0.4); add(a, wood(r, 1)); add(a, wood(r, 0.6), 0.7, 0.09); add(a, click(r, 1800, 2600, 0.008), 0.5, 0.17); return level(a, 0.6); },
  shake: (r) => { const s = 0.75, a = filter(noise(s, r), 'band', (t) => 1500 + 700 * Math.sin(t * 9), 0.7); for (let i = 0; i < a.length; i++) { const t = i / RATE; a[i]! *= 0.25 + 0.75 * Math.sin(TAU * 7.5 * t) ** 2; } return level(curve(a, [[0, 0], [0.06, 1], [0.5, 0.7], [s, 0]]), 0.4); },
  rope: (r) => { const a = silence(0.45); add(a, CONTACT.cloth(r, 0.4), 0.8); for (let i = 0; i < 9; i++) add(a, click(r, 700, 1900, 0.006), 0.5 - i * 0.03, 0.04 + i * 0.022 + r.next() * 0.008); add(a, CONTACT.cloth(r, 0.8), 1, 0.25); return level(a, 0.45); },
  equip: (r) => { const a = silence(0.4); add(a, CONTACT.cloth(r, 0.5)); add(a, CONTACT.metal(r, 0.1), 0.18, 0.07); add(a, CONTACT.cloth(r, 0.3), 0.8, 0.11); return level(a, 0.5); },
  hit: (r) => { const a = silence(0.2); add(a, thump(115, 0.03), 1); add(a, pluck(filter(noise(0.12, r), 'low', 1500), 0.001, 0.016), 0.9); return level(a, 0.7); },
  smack: (r) => { const a = silence(0.25); add(a, thump(98, 0.04), 1.2); add(a, pluck(filter(noise(0.14, r), 'band', 1900, 0.7), 0.0008, 0.018), 1); add(a, click(r, 3000, 4600, 0.004), 0.6); return level(a, 0.9); },
  hurt: (r) => { const a = silence(0.36); add(a, thump(105, 0.045), 1.1); add(a, pluck(filter(noise(0.1, r), 'low', 900), 0.001, 0.02), 0.8); add(a, throat({ s: 0.2, pitch: (t) => 132 * r.range(0.96, 1.05) * (1.12 - t * 1.6), formants: [[540, 1, 3], [1050, 0.6, 4]], breath: 0.35, env: swell(0.2, 0.02) }, r), 1.1, 0.02); return level(a, 0.75); },
  thud: (r) => { const a = silence(0.4); add(a, thump(70, 0.07), 1.3); add(a, pluck(filter(noise(0.2, r), 'low', 500), 0.002, 0.04), 1); add(a, click(r, 700, 1100, 0.012), 0.5, 0.01); return level(a, 0.85); },
  snap: (r) => { const a = silence(0.4); add(a, click(r, 1400, 2600, 0.006), 1.4); add(a, wood(r, 1), 0.9, 0.012); for (let i = 0; i < 5; i++) add(a, click(r, 1600, 4200, 0.004), 0.5, 0.03 + r.next() * 0.14); return level(a, 0.8); },
  whisk: (r) => { const a = silence(1.15); add(a, curve(filter(noise(0.62, r), 'band', (t) => 420 + 5200 * t * t, 0.9), [[0, 0], [0.24, 1], [0.36, 0.45], [0.62, 0]]), 0.8); [1174.7, 1568, 2093, 2637].forEach((f, i) => add(a, ring(0.8, [[f * r.range(0.997, 1.003), 0.3, 0.16], [f * 2.01, 0.07, 0.07]]), 0.5 - 0.07 * i, 0.15 + i * 0.06)); return level(a, 0.42); },
  // a flame takes hold of the air in a frame, and a membrane tightens
  gateLit: (r) => { const a = silence(2.2); add(a, curve(filter(noise(1.3, r), 'band', (t) => 240 + 1900 * t * t, 0.8), [[0, 0], [0.05, 0.7], [0.5, 0.5], [0.95, 1], [1.3, 0]]), 0.9); add(a, curve(tone(2, (t) => 74 + 34 * Math.min(1, t) + 2.5 * Math.sin(t * 23)), [[0, 0], [0.7, 0.8], [1.1, 1], [2, 0]]), 0.6); [311, 466.2, 622.3, 932.3].forEach((f, i) => add(a, ring(1.3, [[f * r.range(0.995, 1.005), 0.3, 0.34], [f * 2.76, 0.08, 0.1]]), 0.5 - 0.08 * i, 0.72 + i * 0.05)); return level(a, 0.6); },
  // whoever steps into the light hears it turn faster and faster
  gateIn: (r) => { const s = 4, a = silence(s); add(a, curve(tone(s, (t) => 86 + 26 * t + (5 + 7 * t) * Math.sin(t * (9 + 5 * t))), [[0, 0], [0.8, 0.5], [3.2, 1], [s, 0]]), 0.5); add(a, curve(tone(s, (t) => 131 + 44 * t + (4 + 9 * t) * Math.sin(1 + t * (11 + 6 * t))), [[0, 0], [1.4, 0.4], [3.3, 1], [s, 0]]), 0.34); add(a, curve(filter(noise(s, r), 'band', (t) => 320 + 160 * t * t + 120 * Math.sin(t * (8 + 4 * t)), 1.8), [[0, 0], [0.6, 0.5], [3.3, 1], [s, 0]]), 0.6); return level(a, 0.42); },
  // one is drawn through something narrow, and comes out on the other side
  gateGo: (r) => { const s = 3, a = silence(s); add(a, curve(filter(noise(s, r), 'band', (t) => 300 + 1500 * Math.sin(Math.min(1, t / 2.6) * Math.PI) ** 2, 1.4), [[0, 0], [0.7, 0.7], [1.3, 1], [2.1, 0.4], [s, 0]]), 0.8); for (const k of [1, 1.51, 2.02]) add(a, curve(tone(s, (t) => k * (92 + 130 * Math.sin(Math.min(1, t / 2.4) * Math.PI) + 9 * Math.sin(t * 13 * k))), [[0, 0], [0.6, 0.5], [1.4, 1], [2.3, 0.3], [s, 0]]), 0.34 / k); return level(a, 0.5); },
  // heard all over the End: something very large opens
  gateEnd: (r) => { const s = 5.2, a = silence(s); add(a, thump(46, 0.3), 1.3); add(a, ring(s, [[58, 0.9, 1.6], [87.4, 0.6, 1.3], [117, 0.5, 1.0], [174.6, 0.3, 0.8], [233.5, 0.24, 0.6], [350, 0.12, 0.4]], r), 0.9, 0.03); add(a, curve(filter(noise(3.4, r), 'low', (t) => 900 * Math.exp(-t * 0.8) + 70, 0.8), [[0, 0], [0.03, 1], [0.6, 0.5], [3.4, 0]]), 0.9); [392, 523.3, 784].forEach((f, i) => add(a, ring(2.6, [[f * r.range(0.997, 1.003), 0.2, 0.8]]), 0.4, 0.3 + i * 0.13)); return level(a, 0.85); },
  eyeSet: (r) => { const a = silence(1.1); add(a, CONTACT.stone(r, 0.8), 0.9); add(a, ring(1, [[587.3, 0.5, 0.26], [880, 0.4, 0.2], [1318.5, 0.2, 0.13], [2349, 0.1, 0.06]], r), 0.7, 0.04); return level(a, 0.55); },
  vanish: (r) => { const a = silence(0.6); add(a, curve(tone(0.42, (t) => 300 + 1500 * Math.exp(-t * 9) + 40 * Math.sin(t * 90)), [[0, 0], [0.02, 1], [0.16, 0.5], [0.42, 0]]), 0.6); add(a, curve(filter(noise(0.5, r), 'band', (t) => 2600 * Math.exp(-t * 5) + 300, 1.1), [[0, 0], [0.03, 1], [0.5, 0]]), 0.8); return level(a, 0.5); },
  hiss: (r) => level(curve(filter(noise(1.1, r), 'high', (t) => 2600 + 1800 * t, 0.6), [[0, 0], [0.03, 1], [0.35, 0.45], [1.1, 0]]), 0.42),
  grow: (r) => { const a = rustle(0.5, 40, r, 2200, 7000); for (let i = 0; i < 4; i++) add(a, bubble(r, 520 + i * 120, 0.09), 0.35, 0.05 + i * 0.09); return level(a, 0.45); },
  sting: (r) => { const a = silence(0.3); add(a, zing(0.12, (t) => 260 + 1900 * t, r), 0.8); add(a, click(r, 3200, 5200, 0.003), 0.9, 0.105); return level(a, 0.45); },
  comb: (r) => { const a = silence(0.7); for (let i = 0; i < 3; i++) add(a, bubble(r, r.range(150, 260), 0.14), 0.8, i * r.range(0.12, 0.19)); add(a, curve(filter(noise(0.4, r), 'low', 420, 0.8), [[0, 0], [0.1, 0.5], [0.4, 0]]), 0.5); return level(a, 0.35); },
  egg: (r) => { const a = silence(0.4); for (let i = 0; i < 6; i++) add(a, click(r, 2100, 4600, 0.003), r.range(0.4, 1), 0.002 + r.next() * r.next() * 0.09); add(a, pluck(filter(noise(0.1, r), 'low', 1300, 0.8), 0.001, 0.014), 0.8); add(a, bubble(r, 300, 0.11), 0.55, 0.03); return level(a, 0.5); },
  lay: (r) => { const a = silence(0.55); add(a, bubble(r, 330, 0.10), 0.7); add(a, thump(190, 0.012), 0.6, 0.02); add(a, throat({ s: 0.24, pitch: (t) => 390 * (1 + 0.5 * Math.sin((Math.PI * t) / 0.24)), formants: [[960, 1, 3.2], [1850, 0.75, 4]], breath: 0.16, rough: [62, 0.3], env: swell(0.24, 0.02), edge: 620 }, r), 0.9, 0.16); return level(a, 0.42); },
  shear: (r) => { const a = silence(0.36); for (const at of [0, 0.13]) { add(a, curve(filter(noise(0.08, r), 'band', (t) => 3200 + t * 22000, 1.6), [[0, 0], [0.05, 0.7], [0.08, 0]]), 1, at); add(a, CONTACT.metal(r, 0), 0.3, at + 0.07); } return level(a, 0.5); },
  throw: (r) => level(curve(filter(noise(0.35, r), 'band', (t) => 380 + 1500 * Math.sin(Math.min(1, t / 0.3) * Math.PI), 1.4), [[0, 0], [0.14, 1], [0.35, 0]]), 0.5),
  bow: (r) => { const a = silence(0.5); add(a, ring(0.3, [[172, 0.9, 0.045], [344, 0.5, 0.03], [690, 0.25, 0.02]], r)); add(a, curve(filter(noise(0.3, r), 'band', (t) => 2600 - 4600 * t, 1.1), [[0, 0], [0.012, 1], [0.3, 0]]), 0.9); return level(a, 0.6); },
  draw: (r) => { const a = scatter(0.6, 16, r, () => pluck(filter(noise(0.03, r), 'band', r.range(500, 1100), 4), 0.002, 0.007)); return level(a, 0.22); },
  arrowHit: (r) => { const a = silence(0.35); add(a, wood(r, 1), 1); add(a, tone(0.25, (t) => 96 + 10 * Math.sin(t * 160)).map((v, i) => v * Math.exp(-i / RATE / 0.05)) as Wave, 0.5, 0.01); return level(a, 0.6); },
  rockHit: (r) => { const a = silence(0.4); add(a, stone(r, 1), 1.2); for (let i = 0; i < 5; i++) add(a, stone(r, 0.1), 0.4, 0.03 + r.next() * 0.16); return level(a, 0.75); },
  eat: (r) => { const a = silence(0.2); add(a, scatter(0.07, 7, r, () => pluck(filter(noise(0.03, r), 'band', r.range(700, 2100), 1.6), 0.002, 0.008))); add(a, thump(150, 0.012), 0.4); return level(a, 0.5); },
  burp: (r) => { const a = silence(0.25); add(a, pluck(tone(0.14, (t) => 190 * r.range(0.95, 1.05) - 500 * t), 0.008, 0.035), 1); add(a, pluck(filter(noise(0.08, r), 'low', 500), 0.004, 0.015), 0.5); return level(a, 0.4); },
  doorOpen: (r) => { const a = silence(0.55); add(a, click(r, 1300, 1900, 0.006), 0.8); add(a, creak(r, 0.32, 240, 330), 0.6, 0.05); add(a, wood(r, 0.8), 0.7, 0.34); return level(a, 0.55); },
  doorShut: (r) => { const a = silence(0.55); add(a, creak(r, 0.2, 320, 230), 0.5); add(a, wood(r, 1), 1.2, 0.2); add(a, thump(92, 0.05), 0.9, 0.2); add(a, click(r, 1700, 2300, 0.005), 0.6, 0.24); return level(a, 0.65); },
  crateOpen: (r) => { const a = silence(0.55); add(a, click(r, 2200, 3000, 0.006), 0.7); add(a, creak(r, 0.34, 180, 270), 0.8, 0.04); return level(a, 0.5); },
  crateShut: (r) => { const a = silence(0.45); add(a, creak(r, 0.14, 260, 200), 0.4); add(a, wood(r, 1), 1.1, 0.13); add(a, thump(84, 0.05), 0.8, 0.13); return level(a, 0.6); },
  splash: (r) => { const a = silence(1.0); add(a, curve(filter(noise(0.9, r), 'band', (t) => 1500 - 900 * t, 0.5), [[0, 0], [0.02, 1], [0.18, 0.4], [0.9, 0]]), 1); for (let i = 0; i < 12; i++) add(a, bubble(r, r.range(300, 900), 0.09), 0.35, 0.08 + r.next() * 0.55); return level(a, 0.7); },
  swim: (r) => { const a = silence(0.6); add(a, curve(filter(noise(0.5, r), 'band', (t) => 700 + 900 * Math.sin(t * 6), 0.7), [[0, 0], [0.12, 1], [0.5, 0]]), 1); for (let i = 0; i < 4; i++) add(a, bubble(r, r.range(350, 800), 0.08), 0.3, 0.1 + r.next() * 0.3); return level(a, 0.4); },
  scoop: (r) => { const a = silence(0.6); add(a, curve(filter(noise(0.3, r), 'band', 1100, 0.6), [[0, 0], [0.03, 1], [0.3, 0]]), 0.8); for (let i = 0; i < 7; i++) add(a, bubble(r, 300 + i * 70, 0.09), 0.6, 0.04 + i * 0.045); return level(a, 0.55); },
  pour: (r) => { const a = silence(0.8); add(a, curve(filter(noise(0.6, r), 'band', 1300, 0.6), [[0, 0], [0.05, 0.8], [0.6, 0]]), 0.7); for (let i = 0; i < 10; i++) add(a, bubble(r, 760 - i * 40, 0.09), 0.5, 0.03 + i * 0.05); return level(a, 0.55); },
  fuse: (r) => level(curve(add(filter(noise(1.6, r), 'band', (t) => 2300 + 1600 * t, 1.1), tone(1.6, (t) => 120 + 160 * t), 0.16), [[0, 0], [0.1, 0.5], [1.5, 1], [1.6, 0]]), 0.5),
  blast: (r) => { const a = silence(2.6); add(a, pluck(filter(noise(2.4, r), 'low', (t) => 90 + 2400 * Math.exp(-t * 7), 0.7), 0.002, 0.34), 1.6); add(a, pluck(tone(1.2, (t) => 34 + 70 * Math.exp(-t * 9)), 0.002, 0.26), 1.4); for (let i = 0; i < 26; i++) add(a, stone(r, 0.8), 0.3 * r.next(), 0.12 + 1.5 * r.next() * r.next()); for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i]! * 1.8); return level(a, 1); },
  dawn: () => { const a = silence(2.4); [392, 523.25, 659.25, 783.99].forEach((f, i) => add(a, ring(1.8, [[f, 0.5, 0.5], [f * 2.01, 0.14, 0.22], [f * 3.02, 0.05, 0.1]]), 0.6, i * 0.16)); return level(a, 0.32); },
  drip: (r) => level(bubble(r, r.range(900, 1700), 0.16), 0.3),
  switchOn: (r) => { const a = silence(0.2); add(a, click(r, 1700, 2300, 0.005), 1); add(a, wood(r, 0.4), 0.5, 0.006); add(a, ring(0.08, [[1480, 0.5, 0.012], [2650, 0.3, 0.008]], r), 0.5, 0.03); return level(a, 0.5); },
  switchOff: (r) => { const a = silence(0.2); add(a, click(r, 1200, 1700, 0.006), 1); add(a, wood(r, 0.4), 0.55, 0.006); add(a, ring(0.08, [[980, 0.5, 0.012], [1900, 0.3, 0.008]], r), 0.45, 0.03); return level(a, 0.45); },
  pistonOut: (r) => { const a = silence(0.55); add(a, curve(filter(noise(0.24, r), 'band', (t) => 700 + 3600 * t, 1.3), [[0, 0], [0.02, 1], [0.12, 0.5], [0.24, 0]]), 0.9); add(a, wood(r, 1), 1, 0.07); add(a, thump(88, 0.05), 1, 0.075); add(a, stone(r, 0.5), 0.5, 0.08); return level(a, 0.62); },
  pistonIn: (r) => { const a = silence(0.55); add(a, curve(filter(noise(0.28, r), 'band', (t) => 1900 - 4600 * t, 1.3), [[0, 0], [0.04, 0.8], [0.28, 0]]), 0.9); add(a, wood(r, 0.8), 0.9, 0.09); add(a, thump(74, 0.04), 0.8, 0.1); return level(a, 0.55); },
  dry: (r) => { const a = silence(0.16); add(a, click(r, 1900, 2600, 0.004), 1); add(a, wood(r, 0.2), 0.3, 0.004); return level(a, 0.32); },
  eject: (r) => { const a = silence(0.3); add(a, thump(150, 0.02), 1); add(a, wood(r, 0.8), 0.8, 0.01); add(a, pluck(filter(noise(0.12, r), 'band', 1500, 0.8), 0.003, 0.02), 0.7, 0.01); return level(a, 0.55); },
  row: (r) => { const a = silence(0.9); add(a, curve(filter(noise(0.7, r), 'band', (t) => 520 + 900 * Math.sin(Math.min(1, t / 0.5) * Math.PI), 0.7), [[0, 0], [0.09, 1], [0.35, 0.45], [0.7, 0]]), 1); add(a, wood(r, 0.3), 0.32, 0.02); for (let i = 0; i < 6; i++) add(a, bubble(r, r.range(420, 1100), 0.08), 0.28, 0.3 + r.next() * 0.45); return level(a, 0.45); },
  glide: (r) => level(curve(filter(noise(1.1, r), 'band', (t) => 620 + 240 * Math.sin(t * 9), 0.6), [[0, 0], [0.4, 1], [1.1, 0]]), 0.3),
  roll: (r) => { const a = curve(filter(noise(0.62, r), 'band', (t) => 330 + 60 * Math.sin(t * 40), 1.1), [[0, 0], [0.12, 1], [0.45, 1], [0.62, 0]]); add(a, curve(tone(0.62, () => 92, (p) => Math.sin(p) + 0.4 * Math.sin(p * 2.7)), [[0, 0], [0.12, 0.35], [0.45, 0.35], [0.62, 0]]), 0.6); for (const at of [0.1, 0.17, 0.41, 0.48]) add(a, CONTACT.metal(r, 0.1), 0.22, at); return level(a, 0.5); },
  cast: (r) => { const a = silence(0.6); add(a, curve(filter(noise(0.3, r), 'band', (t) => 900 + 5200 * t, 1.6), [[0, 0], [0.1, 1], [0.3, 0]]), 1); for (let i = 0; i < 9; i++) add(a, click(r, 2600, 3600, 0.003), 0.16, 0.1 + i * 0.045 * (1 + i * 0.04)); return level(a, 0.42); },
  reel: (r) => { const a = silence(0.5); for (let i = 0; i < 12; i++) add(a, click(r, 2300, 3300, 0.003), 0.5, i * 0.032); return level(a, 0.34); },
  plop: (r) => { const a = silence(0.4); add(a, bubble(r, 340, 0.16), 1); add(a, curve(filter(noise(0.18, r), 'band', 1500, 0.6), [[0, 0], [0.01, 0.7], [0.18, 0]]), 0.6); add(a, bubble(r, 620, 0.08), 0.4, 0.09); return level(a, 0.5); },
  block: (r) => { const a = silence(0.5); add(a, wood(r, 1), 1.2); add(a, thump(105, 0.05), 1); add(a, CONTACT.metal(r, 0.5), 0.35, 0.004); return level(a, 0.78); },
  xp: (r) => { const f = r.pick([1318.5, 1568, 1760, 2093]), a = silence(0.4); add(a, ring(0.36, [[f, 0.7, 0.05], [f * 2.01, 0.25, 0.03], [f * 3.9, 0.1, 0.014]], r), 1); add(a, ring(0.2, [[f * 1.5, 0.4, 0.03]], r), 0.6, 0.035); return level(a, 0.32); },
  level: () => { const a = silence(1.9); [523.25, 783.99, 1046.5, 1318.5].forEach((f, i) => add(a, ring(1.4, [[f, 0.6, 0.34], [f * 2.01, 0.2, 0.18], [f * 3.98, 0.07, 0.08]]), 0.55 + 0.1 * i, i * 0.075)); return level(a, 0.42); },
  rune: (r) => { const a = silence(2.4); add(a, curve(filter(noise(1.5, r), 'band', (t) => 700 + 2600 * t, 3.5), [[0, 0], [0.7, 0.6], [1.5, 0]]), 0.7); [293.66, 440, 587.33, 880, 1174.7].forEach((f, i) => add(a, ring(1.6, [[f, 0.5, 0.42], [f * 2.74, 0.16, 0.16], [f * 5.1, 0.06, 0.08]], r), 0.6, 0.1 + i * 0.11)); add(a, curve(tone(1.8, (t) => 73.4 * (1 + 0.01 * Math.sin(t * 22))), [[0, 0], [0.4, 0.5], [1.8, 0]]), 0.8); return level(a, 0.5); },
  anvil: (r) => { const a = silence(1.6); for (const [at, g] of [[0, 1], [0.24, 0.75], [0.44, 0.95]] as const) { const f = r.range(0.985, 1.015); add(a, ring(1.05, [[1046 * f, 0.6, 0.2], [2630 * f, 0.5, 0.16], [4210 * f, 0.3, 0.09], [6120 * f, 0.16, 0.05]], r), 0.7 * g, at); add(a, click(r, 2600, 5000, 0.004), 1.1 * g, at); add(a, thump(150, 0.02), 0.6 * g, at); } return level(a, 0.6); },
  grind: (r) => { const a = curve(filter(noise(0.9, r), 'band', (t) => 3300 + 900 * Math.sin(t * 9), 1.2), [[0, 0], [0.07, 1], [0.6, 0.85], [0.9, 0]]); for (let i = 0; i < a.length; i++) a[i]! *= 0.7 + 0.3 * Math.sin((i / RATE) * 176); add(a, curve(ring(0.9, [[2210, 0.4, 0.5], [3470, 0.25, 0.4]], r), [[0, 0], [0.1, 1], [0.7, 0.6], [0.9, 0]]), 0.35); return level(a, 0.42); },
  brew: (r) => { const a = silence(0.8); for (let i = 0; i < 7; i++) add(a, bubble(r, 360 + i * 95, 0.1), 0.55, i * 0.055); add(a, ring(0.4, [[1960, 0.4, 0.07], [3120, 0.2, 0.04]], r), 0.4, 0.36); return level(a, 0.5); },
  simmer: (r) => { const a = silence(1.2); for (let i = 0; i < 13; i++) add(a, bubble(r, r.range(260, 700), r.range(0.05, 0.1)), r.range(0.2, 0.6), r.next() * 1.05); return level(a, 0.3); },
  drink: (r) => { const a = silence(0.3); add(a, bubble(r, 210, 0.13), 1); add(a, pluck(filter(noise(0.12, r), 'low', 700), 0.02, 0.025), 0.7); add(a, bubble(r, 330, 0.08), 0.5, 0.1); return level(a, 0.45); },
  smash: (r) => { const a = silence(0.95); add(a, crumble('glass', r), 0.9); add(a, curve(filter(noise(0.6, r), 'band', (t) => 1600 - 1200 * t, 0.6), [[0, 0], [0.02, 1], [0.6, 0]]), 0.55, 0.01); for (let i = 0; i < 5; i++) add(a, bubble(r, r.range(380, 900), 0.08), 0.3, 0.05 + r.next() * 0.3); return level(a, 0.75); },
  strikeSteel: (r) => { const a = silence(0.4); add(a, curve(filter(noise(0.09, r), 'high', 3400, 0.8), [[0, 0], [0.01, 1], [0.09, 0]]), 1); add(a, stone(r, 0.2), 0.6); add(a, ring(0.25, [[3300, 0.4, 0.03], [5200, 0.25, 0.02]], r), 0.5, 0.004); return level(a, 0.5); },
};
/** One tone of a chime; n counts half tones from 0 to 24. */
export function note(voice: string, n: number, r: Rng): Wave {
  const f = 185 * Math.pow(2, n / 12), partials = (s: number, base: number, m: [number, number, number][]) => ring(s, m.map(([k, g, fall]) => [base * k, g, fall]));
  switch (voice) {
    case 'bass': return level(partials(0.9, f / 4, [[1, 1, 0.16], [2, 0.5, 0.1], [3, 0.24, 0.06]]), 0.75);
    case 'drum': return level(add(add(silence(0.5), thump(52 * (1 + n / 48), 0.09), 1.4), click(r, 500, 800, 0.006), 0.5), 0.85);
    case 'snare': return level(add(add(silence(0.4), pluck(filter(noise(0.34, r), 'band', 2100 * (1 + n / 30), 0.5), 0.001, 0.05)), thump(170, 0.03), 0.6), 0.6);
    case 'click': return level(add(silence(0.15), click(r, 2400 * (1 + n / 30), 2600 * (1 + n / 30), 0.007)), 0.5);
    case 'bell': return level(partials(2.2, f * 4, [[1, 1, 0.55], [2.76, 0.4, 0.22], [5.4, 0.16, 0.09]]), 0.5);
    case 'chime': return level(partials(2.4, f * 4, [[1, 0.8, 0.6], [2.01, 0.35, 0.4], [3.9, 0.3, 0.2], [6.3, 0.1, 0.08]]), 0.42);
    case 'flute': { const a = curve(tone(0.8, (t) => f * 2 * (1 + 0.004 * Math.sin(TAU * 5.2 * t)), (p) => Math.sin(p) + 0.18 * Math.sin(2 * p) + 0.06 * Math.sin(3 * p)), [[0, 0], [0.05, 1], [0.4, 0.8], [0.8, 0]]); add(a, curve(filter(noise(0.8, r), 'band', f * 4, 1.2), [[0, 0], [0.03, 0.16], [0.2, 0.05], [0.8, 0]]), 1); return level(a, 0.5); }
    case 'guitar': return level(partials(1.4, f / 2, [[1, 1, 0.3], [2, 0.7, 0.2], [3, 0.45, 0.13], [4, 0.3, 0.09], [5, 0.2, 0.06]]), 0.62);
    case 'xylo': return level(add(partials(0.7, f * 4, [[1, 1, 0.1], [3.9, 0.4, 0.04], [9.2, 0.12, 0.015]]), click(r, 3000, 4000, 0.002), 0.3), 0.55);
    default: return level(partials(1.5, f, [[1, 1, 0.3], [2, 0.5, 0.22], [3, 0.22, 0.13], [4, 0.12, 0.09]]), 0.62);
  }
}
export function creak(r: Rng, s: number, a: number, b: number): Wave { const w = silence(s); let p = 0; for (let i = 0; i < w.length; i++) { const u = i / w.length; p += ((a + (b - a) * u) * (1 + 0.05 * Math.sin(u * 40) + (r.next() - 0.5) * 0.3)) / RATE; w[i] = (p % 1 < 0.08 ? 1 : 0) * (0.6 + 0.4 * r.next()); } return curve(filter(w, 'band', 1250, 1.5), [[0, 0], [s * 0.15, 1], [s * 0.8, 0.8], [s, 0]]); }

// ------------------------------------------------------------------ surroundings

/** Noise that loops without a seam. */
export function loop(s: number, r: Rng, make: (a: Wave) => Wave): Wave { const f = 0.6, a = make(noise(s + f, r)), n = Math.round(s * RATE), m = Math.round(f * RATE), out = a.slice(0, n) as Wave; for (let i = 0; i < m; i++) { const k = i / m; out[i] = a[i]! * Math.sqrt(k) + a[n + i]! * Math.sqrt(1 - k); } return out; }

/** Rain on the land. */
export const rainfall = (r: Rng): Wave => loop(8, r, (a) => { filter(filter(a, 'high', 900, 0.5), 'low', 6800, 0.5); for (let i = 0; i < a.length; i++) { const t = (i / RATE) * TAU; a[i]! *= 0.88 + 0.12 * Math.sin(t / 8) * Math.sin(t / 2.7); } return a; });
/** Single drops close by, each with a sound of its own. */
export const droplets = (r: Rng): Wave => loop(6, r, (a) => level(add(a.fill(0), scatter(a.length / RATE - 0.12, 1100, r, () => pluck(filter(noise(0.03, r), 'band', r.range(900, 4200), 2.2), 0.0006, r.range(0.003, 0.009)))), 0.8));

/** One bird's phrase; each seed is a different singer. */
export function song(seed: number): Wave {
  const r = new Rng(seed), kind = r.int(0, 3), base = r.range(2300, 4300), a = silence(1.9);
  const note = (at: number, s: number, f0: number, f1: number, g = 1, trill = 0) => add(a, curve(tone(s, (t) => { const u = t / s; return f0 + (f1 - f0) * u + trill * Math.sin(TAU * 32 * t); }, (p) => Math.sin(p) + 0.12 * Math.sin(p * 2)), [[0, 0], [s * 0.2, 1], [s * 0.7, 0.8], [s, 0]]), g, at);
  let at = 0;
  if (kind === 0) for (let i = 0, n = r.int(3, 6); i < n; i++) { note(at, 0.075, base * 1.15, base * 0.88, 0.9); at += r.range(0.11, 0.15); }
  else if (kind === 1) { note(0, 0.24, base * 0.9, base); note(0.3, 0.2, base * 1.12, base * 1.05); note(0.56, 0.42, base * 0.84, base * 0.8, 0.9, 90); }
  else if (kind === 2) for (let i = 0, n = r.int(7, 13); i < n; i++) { note(at, 0.035, base * 1.3, base * 1.0, 0.6 + 0.4 * (i / n)); at += 0.056; }
  else { for (let i = 0; i < 4; i++) { const f = base * r.pick([0.8, 0.9, 1, 1.125, 1.25]), s = r.range(0.08, 0.2); note(at, s, f, f * r.range(0.94, 1.12), 1, r.chance(0.4) ? 120 : 0); at += s + r.range(0.02, 0.09); } }
  return level(a, 0.3);
}
export function cricket(seed: number): Wave { const r = new Rng(seed), f = r.range(3900, 4700), a = silence(1.5); for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) add(a, curve(tone(0.016, () => f), [[0, 0], [0.006, 1], [0.016, 0]]), 1, k * 0.42 + i * 0.024); return level(a, 0.12); }
export function frog(seed: number): Wave { const r = new Rng(seed), f = r.range(150, 220), a = silence(0.8); for (let i = 0; i < r.int(1, 3); i++) add(a, throat({ s: 0.16, pitch: (t) => f * (1 + t * 1.6), formants: [[520, 1, 5], [1300, 0.7, 6]], breath: 0.1, rough: [70, 0.7], env: swell(0.16, 0.02) }, r), 1, i * 0.21); return level(a, 0.3); }
export function owl(seed: number): Wave { const r = new Rng(seed), f = r.range(330, 390), a = silence(1.7); for (const [at, s] of [[0, 0.24], [0.42, 0.14], [0.62, 0.14], [0.84, 0.5]] as const) add(a, curve(tone(s, (t) => f * (1 + 0.04 * Math.sin((Math.PI * t) / s)), (p) => Math.sin(p) + 0.15 * Math.sin(p * 2)), swell(s, 0.05)), 1, at); return level(a, 0.24); }

/** Two strings side by side that are not quite in tune and die away together. Turning two hands on is many times quicker than asking for the sine of every moment. */
function pair(a: Wave, w1: number, p: number, w2: number, loud: number, fall: number) {
  const d = Math.exp(-1 / (fall * RATE)), n = Math.min(a.length, Math.ceil(fall * RATE * Math.log(loud / 1e-5))), c1 = Math.cos(w1) * d, s1 = Math.sin(w1) * d, c2 = Math.cos(w2) * d, s2 = Math.sin(w2) * d;
  let x1 = Math.sin(p) * loud, y1 = Math.cos(p) * loud, x2 = 0, y2 = loud;
  for (let i = 0; i < n; i++) { a[i]! += x1 + x2; const u = x1 * c1 + y1 * s1, v = x2 * c2 + y2 * s2; y1 = y1 * c1 - x1 * s1; y2 = y2 * c2 - x2 * s2; x1 = u; x2 = v; }
}
/** Soft felt-piano note. */
export function key(freq: number, r: Rng): Wave {
  const a = silence(4.5), bright = Math.min(1, 440 / freq);
  for (let k = 1; k <= 9; k++) {
    const f = freq * k * Math.sqrt(1 + 0.00035 * k * k), w = (TAU * f) / RATE;
    if (f > 7000) break;
    const w2 = w * (1 + r.range(-0.0006, 0.0006));
    pair(a, w, r.next(), w2, 0.5 * Math.exp(-(k - 1) * (0.78 - 0.25 * bright)) * (k % 7 === 0 ? 0.2 : 1), (2.3 / (1 + 0.42 * (k - 1))) * Math.pow(bright, 0.35));
  }
  add(a, pluck(filter(noise(0.09, r), 'low', 420), 0.003, 0.018), 0.10); // the hammer
  for (let i = 0, n = 0.012 * RATE; i < n; i++) a[i]! *= i / n;
  return level(a, 0.5);
}
/** Room for the reverb: decaying, darkening noise in stereo. */
export function room(s: number, dark: number, seed: number): [Wave, Wave] { const make = (k: number) => { const r = new Rng(seed + k), a = filter(noise(s, r), 'low', (t) => 7500 * Math.exp(-t * dark) + 300, 0.6); for (let i = 0; i < a.length; i++) a[i]! *= Math.pow(1 - i / a.length, 2.6) * Math.min(1, i / 500); return level(a, 0.6); }; return [make(1), make(2)]; }
