import { Rng } from '../core/math.ts';
import { RATE, add, curve, filter, level, loop, noise, owl, pluck, silence, swell, throat, tone, type Wave } from './synth.ts';

const TAU = Math.PI * 2;

/** One whistled note. */
interface Note {
  at: number;
  /** Seconds. */
  s: number;
  /** Pitches it passes through: when (0..1) and how high (Hz). */
  f: readonly (readonly [number, number])[];
  g?: number;
  /** Wavers so many times a second, by so many Hz. */
  trill?: readonly [number, number];
  /** 0..1 overtones. */
  rich?: number;
  /** 0..1 how suddenly it begins. */
  hard?: number;
}
function sing(a: Wave, n: Note) {
  const { s, f, trill } = n, k = n.rich ?? 0.05;
  const pitch = (t: number) => { const u = t / s; let i = 0; while (i < f.length - 2 && u > f[i + 1]![0]) i++; const [u0, f0] = f[i]!, [u1, f1] = f[i + 1] ?? f[i]!, q = Math.min(1, Math.max(0, (u - u0) / (u1 - u0 || 1))); return f0 + (f1 - f0) * q * q * (3 - 2 * q) + (trill ? trill[1] * Math.sin(TAU * trill[0] * t) : 0); };
  add(a, curve(tone(s, pitch, (p) => Math.sin(p) + k * Math.sin(2 * p) + k * 0.6 * Math.sin(3 * p + 0.4) + k * 0.3 * Math.sin(4 * p)), [[0, 0], [Math.min(s * 0.3, 0.018 - 0.014 * (n.hard ?? 0.4)), 1], [s * 0.62, 0.82], [s, 0]]), n.g ?? 1, n.at);
}
const cut = (a: Wave, s: number): Wave => a.slice(0, Math.min(a.length, Math.round(s * RATE))) as Wave;
/** Air pushed aside by a wing, some beats of it. */
function wings(beats: number, rate: number, low: number, r: Rng): Wave {
  const a = silence(beats / rate + 0.3);
  for (let i = 0; i < beats; i++) { const s = 0.62 / rate; add(a, curve(filter(filter(noise(s, r), 'low', low * r.range(0.85, 1.2), 0.7), 'high', low * 0.16, 0.6), [[0, 0], [s * 0.35, 1], [s, 0]]), (1 - (i / beats) * 0.75) * r.range(0.8, 1.1), i / rate + r.next() * 0.006); }
  return a;
}
/** A short harsh sound. */
const rasp = (s: number, f: number, r: Rng): Wave => curve(add(filter(noise(s, r), 'band', f, 2.2), tone(s, (t) => f * 0.42 * (1 - t * 1.4), (p) => (p % TAU < 2.1 ? 1 : -0.5)), 0.32), [[0, 0], [0.006, 1], [s * 0.6, 0.7], [s, 0]]);

/** What each kind has to say when it sits and sings. */
const SONGS: Record<string, (r: Rng) => Wave> = {
  robin: (r) => { // a thin, high beginning, then a trickle of quick, liquid notes
    const a = silence(4);
    let at = 0;
    for (let i = r.int(1, 3); i > 0; i--) { const f = r.range(5400, 7000), s = r.range(0.10, 0.22); sing(a, { at, s, f: [[0, f], [1, f * r.range(0.9, 1.05)]], g: 0.34 }); at += s + r.range(0.03, 0.10); }
    for (let i = 0, n = r.int(9, 16); i < n; i++) { const s = r.range(0.04, 0.17), f = r.range(2500, 4900); sing(a, { at, s, f: [[0, f], [r.range(0.3, 0.7), f * r.range(0.66, 1.42)], [1, f * r.range(0.72, 1.18)]], g: r.range(0.45, 1), trill: r.chance(0.3) ? [r.range(28, 46), r.range(180, 520)] : undefined }); at += s + r.range(0.006, 0.075); }
    return level(cut(a, at + 0.05), 0.3);
  },
  tit: (r) => { // tsee, tsee, and a silvery trill
    const a = silence(2.2), f = r.range(6300, 7100), g = f * r.range(0.62, 0.70);
    let at = 0;
    for (let i = r.int(2, 3); i > 0; i--) { sing(a, { at, s: 0.13, f: [[0, f * 1.04], [1, f * 0.96]], g: 0.75 }); at += 0.19; }
    for (let i = 0, n = r.int(6, 11); i < n; i++) { sing(a, { at, s: 0.05, f: [[0, g * 1.10], [1, g * 0.92]], g: 0.95 - i * 0.04, hard: 1 }); at += 0.074; }
    return level(cut(a, at + 0.05), 0.26);
  },
  finch: (r) => { // rattles down the stairs and ends with a flourish
    const a = silence(3), k = r.range(0.94, 1.06);
    let at = 0;
    for (const [n, f, gap, d] of [[r.int(3, 5), 5100, 0.135, 0.075], [r.int(3, 5), 4150, 0.108, 0.065], [r.int(3, 5), 3250, 0.088, 0.055]] as const) for (let i = 0; i < n; i++) { sing(a, { at, s: d, f: [[0, f * k * 1.22], [0.35, f * k], [1, f * k * 0.76]], g: 0.75, rich: 0.08, hard: 0.8 }); at += gap; }
    sing(a, { at: at + 0.01, s: 0.10, f: [[0, 2500 * k], [1, 4300 * k]], g: 0.9 }); sing(a, { at: at + 0.12, s: 0.24, f: [[0, 5000 * k], [0.35, 3100 * k], [0.7, 3900 * k], [1, 2300 * k]], g: 1, rich: 0.08 });
    return level(cut(a, at + 0.42), 0.32);
  },
  sparrow: (r) => { // tireless chirping
    const a = silence(3);
    let at = 0;
    for (let i = 0, n = r.int(3, 6); i < n; i++) { const f = r.range(3000, 3900), s = r.range(0.07, 0.12); sing(a, { at, s, f: [[0, f * 0.82], [0.35, f * r.range(1.18, 1.36)], [1, f * r.range(0.70, 0.86)]], g: r.range(0.7, 1), rich: 0.24, trill: r.chance(0.4) ? [62, 260] : undefined, hard: 0.7 }); at += s + r.range(0.16, 0.34); }
    return level(cut(a, at), 0.28);
  },
  blackbird: (r) => { // unhurried, like a flute, with a careless squeak at the end
    const a = silence(4), scale = [1, 1.122, 1.26, 1.335, 1.498, 1.682, 1.888], base = r.range(1500, 1780);
    let at = 0, f = base * r.pick(scale);
    for (let i = 0, n = r.int(4, 6); i < n; i++) { const to = base * r.pick(scale), s = r.range(0.14, 0.36); sing(a, { at, s, f: [[0, f], [r.range(0.35, 0.65), to], [1, to * r.range(0.93, 1.04)]], g: r.range(0.75, 1), rich: 0.05, trill: r.chance(0.2) ? [r.range(16, 24), 110] : undefined, hard: 0.1 }); at += s + r.range(0.015, 0.08); f = to; }
    for (let i = 0, n = r.int(4, 8); i < n; i++) { const q = r.range(3800, 6400), s = r.range(0.03, 0.07); sing(a, { at, s, f: [[0, q], [1, q * r.range(0.7, 1.35)]], g: 0.24, rich: 0.1 }); at += s + r.range(0.01, 0.04); }
    return level(cut(a, at + 0.05), 0.34);
  },
  thrush: (r) => { // says everything three times
    const a = silence(5);
    let at = 0;
    for (let q = 0; q < 2; q++) {
      const motif = Array.from({ length: r.int(2, 3) }, () => { const f = r.range(2200, 4300), s = r.range(0.07, 0.17); return { s, f: [[0, f], [r.range(0.3, 0.7), f * r.range(0.74, 1.34)], [1, f * r.range(0.8, 1.2)]] as const, gap: r.range(0.012, 0.06), trill: r.chance(0.25) ? ([r.range(26, 40), 260] as const) : undefined }; });
      for (let i = r.int(2, 4); i > 0; i--) { for (const m of motif) { sing(a, { at, s: m.s, f: m.f, g: 0.9, rich: 0.06, trill: m.trill }); at += m.s + m.gap; } at += 0.10; }
      at += 0.16;
    }
    return level(cut(a, at), 0.32);
  },
  crossbill: (r) => { // hard little calls from the tree tops
    const a = silence(2.4), f = r.range(3100, 3600);
    let at = 0;
    for (let i = 0, n = r.int(4, 8); i < n; i++) { sing(a, { at, s: 0.055, f: [[0, f * 1.22], [0.3, f], [1, f * 0.72]], g: r.range(0.7, 1), rich: 0.3, hard: 1 }); at += r.range(0.13, 0.21); }
    if (r.chance(0.5)) for (let i = 0; i < 9; i++) { sing(a, { at, s: 0.03, f: [[0, f * 1.5], [1, f * 1.2]], g: 0.5 }); at += 0.05; }
    return level(cut(a, at + 0.05), 0.26);
  },
  bunting: (r) => { // tinkling over the snow
    const a = silence(3);
    let at = 0;
    for (let i = 0, n = r.int(2, 4); i < n; i++) { const f = r.range(3800, 5200), s = r.range(0.2, 0.34); sing(a, { at, s, f: [[0, f], [1, f * r.range(0.86, 1.1)]], trill: [r.range(21, 27), 420], g: 0.8 }); at += s + 0.03; const q = f * r.range(0.6, 0.8); sing(a, { at, s: 0.12, f: [[0, q * 1.1], [1, q]], g: 0.9 }); at += r.range(0.16, 0.24); }
    return level(cut(a, at), 0.25);
  },
  woodpecker: (r) => { const a = silence(0.9), n = r.int(1, 3); for (let i = 0; i < n; i++) { add(a, rasp(0.045, 3300 * r.range(0.95, 1.05), r), 1, i * 0.24); sing(a, { at: i * 0.24, s: 0.045, f: [[0, 3300], [0.3, 2900], [1, 2300]], g: 0.8, rich: 0.5, hard: 1 }); } return level(a, 0.34); },
  kingfisher: (r) => { const a = silence(1.6); let at = 0; for (let i = r.int(2, 4); i > 0; i--) { const f = r.range(6000, 6600), s = r.range(0.16, 0.24); sing(a, { at, s, f: [[0, f * 0.93], [0.2, f * 1.05], [1, f * 0.95]], rich: 0.14, trill: [48, 170], g: 0.9, hard: 0.8 }); at += s + r.range(0.09, 0.15); } return level(cut(a, at), 0.26); },
  swallow: (r) => { // a hasty twitter that ends in a rattle
    const a = silence(3);
    let at = 0;
    for (let i = 0, n = r.int(9, 17); i < n; i++) { const f = r.range(2900, 5600), s = r.range(0.03, 0.08); sing(a, { at, s, f: [[0, f], [0.5, f * r.range(0.8, 1.35)], [1, f * r.range(0.75, 1.1)]], rich: 0.16, g: r.range(0.5, 1) }); at += s + r.range(0.005, 0.045); }
    if (r.chance(0.6)) for (let i = 0; i < 11; i++) { add(a, rasp(0.018, 3900, r), 0.45, at); at += 0.036; }
    return level(cut(a, at + 0.05), 0.24);
  },
  crow: (r) => { const n = r.int(2, 4), a = silence(n * 0.52 + 0.3), f = r.range(400, 470); for (let i = 0; i < n; i++) { const s = r.range(0.27, 0.36); add(a, throat({ s, pitch: (t) => f * (1 + 0.16 * Math.sin(Math.PI * Math.min(1, (t / s) * 1.5)) - 0.12 * (t / s)), formants: [[1050, 1, 3.2], [1650, 0.95, 4], [2900, 0.4, 5]], breath: 0.34, rough: [74, 0.62], env: [[0, 0], [0.025, 1], [s * 0.7, 0.8], [s, 0]], edge: 900 }, r), r.range(0.85, 1), i * r.range(0.46, 0.52)); } return level(a, 0.42); },
  magpie: (r) => { const n = r.int(6, 12), a = silence(n * 0.09 + 0.2); for (let i = 0; i < n; i++) add(a, rasp(0.055, r.range(2200, 2700), r), 1 - 0.3 * (i / n), i * r.range(0.079, 0.088)); return level(a, 0.32); },
  gull: (r) => { // the long call, falling and speeding up
    const n = r.int(3, 6), a = silence(n * 0.42 + 0.6), f = r.range(690, 820);
    let at = 0;
    for (let i = 0; i < n; i++) { const s = 0.40 - i * 0.035, q = f * (1.12 - i * 0.05); add(a, throat({ s, pitch: (t) => q * (1 + 0.62 * Math.sin(Math.PI * Math.min(1, (t / s) * 1.25)) ** 1.4), formants: [[1500, 1, 3], [2500, 0.8, 4], [3900, 0.3, 5]], breath: 0.13, rough: [27, 0.18], env: [[0, 0], [0.05, 1], [s * 0.65, 0.75], [s, 0]], edge: 1300 }, r), 1 - i * 0.1, at); at += s + 0.05; }
    return level(a, 0.38);
  },
  heron: (r) => { const s = r.range(0.42, 0.6), f = r.range(250, 300); return level(throat({ s, pitch: (t) => f * (1 + 0.25 * Math.sin((Math.PI * t) / s)), formants: [[820, 1, 3], [1500, 0.9, 4], [2700, 0.4, 5]], breath: 0.42, rough: [46, 0.8], env: [[0, 0], [0.03, 1], [s * 0.6, 0.8], [s, 0]], edge: 700 }, r), 0.42); },
  hawk: (r) => { const a = silence(1.5), s = r.range(0.85, 1.15), f = r.range(2450, 2750); sing(a, { at: 0, s, f: [[0, f * 0.82], [0.10, f], [0.35, f * 0.97], [1, f * 0.62]], rich: 0.32, trill: [31, 60], hard: 0.4 }); add(a, curve(filter(noise(s, r), 'band', f, 3), [[0, 0], [0.08, 0.5], [s, 0]]), 0.5); return level(a, 0.32); },
  vulture: (r) => level(curve(filter(noise(0.7, r), 'band', (t) => 900 - 500 * t, 1.2), [[0, 0], [0.05, 1], [0.7, 0]]), 0.2),
  owl: (r) => { if (r.chance(0.3)) { const a = silence(0.8); sing(a, { at: 0, s: 0.09, f: [[0, 1100], [1, 1500]], rich: 0.25 }); sing(a, { at: 0.13, s: 0.28, f: [[0, 1500], [0.4, 2300], [1, 1250]], rich: 0.25 }); return level(a, 0.3); } return owl(r.int(1, 90)); },
  snowowl: (r) => { const n = r.int(2, 4), a = silence(n * 0.62 + 0.3), f = r.range(225, 260); for (let i = 0; i < n; i++) add(a, curve(tone(0.34, (t) => f * (1 + 0.07 * Math.sin((Math.PI * t) / 0.34)), (p) => Math.sin(p) + 0.2 * Math.sin(p * 2)), swell(0.34, 0.06)), 1, i * 0.62); return level(a, 0.3); },
  duck: (r) => { // loud at first, then ever more quietly
    const n = r.int(2, 6), a = silence(n * 0.24 + 0.4), f = r.range(215, 250);
    let at = 0;
    for (let i = 0; i < n; i++) { const s = r.range(0.13, 0.17) + (i ? 0 : 0.05); add(a, throat({ s, pitch: (t) => f * (1 + 0.22 * Math.sin(Math.PI * Math.min(1, (t / s) * 1.3)) - 0.10 * (t / s)), formants: [[1050, 1, 4], [1850, 0.9, 4.5], [2900, 0.45, 5]], breath: 0.14, rough: [58, 0.25], env: [[0, 0], [0.012, 1], [s * 0.65, 0.8], [s, 0]], edge: 700 }, r), 1 - i * 0.12, at); at += s + r.range(0.07, 0.10); }
    return level(a, 0.4);
  },
  drake: (r) => { const s = 0.3, f = r.range(150, 175); return level(throat({ s, pitch: () => f, formants: [[900, 1, 4], [2100, 0.7, 5]], breath: 0.55, rough: [33, 0.8], env: swell(s, 0.05), edge: 500 }, r), 0.2); },
  duckling: (r) => { const n = r.int(2, 5), a = silence(n * 0.24 + 0.2); for (let i = 0; i < n; i++) { const f = r.range(3300, 3900); sing(a, { at: i * r.range(0.17, 0.22), s: 0.075, f: [[0, f * 0.8], [0.6, f * 1.14], [1, f]], rich: 0.1 }); } return level(a, 0.2); },
  goose: (r) => { const n = r.int(1, 2), a = silence(n * 0.5 + 0.3), f = r.range(330, 440); for (let i = 0; i < n; i++) { const s = r.range(0.26, 0.36); add(a, throat({ s, pitch: (t) => f * (t < s * 0.35 ? 1 : 1.42) * (1 + 0.05 * Math.sin(t * 40)), formants: [[880, 1, 3.4], [1500, 0.9, 4], [2600, 0.4, 5]], breath: 0.10, rough: [50, 0.25], env: [[0, 0], [0.02, 0.8], [s * 0.35, 0.7], [s * 0.45, 1], [s, 0]], edge: 800 }, r), 1, i * 0.44); } return level(a, 0.4); },
};
/** Said on the wing, or in a fright. */
const CALLS: Record<string, (r: Rng) => Wave> = {
  robin: (r) => tick(r, 5200, r.int(2, 5), 0.10), tit: (r) => { const a = silence(0.8), f = r.range(4300, 4800); for (let i = 0, n = r.int(5, 9); i < n; i++) sing(a, { at: i * 0.062, s: 0.045, f: [[0, f * 1.1], [1, f * 0.86]], rich: 0.35, hard: 1 }); return level(a, 0.24); },
  finch: (r) => { const a = silence(0.6); for (let i = 0, n = r.int(1, 2); i < n; i++) sing(a, { at: i * 0.22, s: 0.075, f: [[0, 3000], [0.5, 4700], [1, 3900]], rich: 0.25, hard: 1 }); return level(a, 0.28); },
  sparrow: (r) => { const a = silence(0.9); for (let i = 0, n = r.int(3, 6); i < n; i++) sing(a, { at: i * 0.085 + r.next() * 0.02, s: 0.06, f: [[0, 3000], [0.4, 4200], [1, 2700]], rich: 0.35, hard: 1 }); return level(a, 0.26); },
  blackbird: (r) => { const a = silence(1.6); let at = 0; for (let i = 0, n = r.int(7, 13); i < n; i++) { const f = 2900 + 1500 * Math.sin((i / n) * Math.PI); sing(a, { at, s: 0.055, f: [[0, f * 1.25], [1, f * 0.8]], rich: 0.3, g: 0.6 + 0.4 * Math.sin((i / n) * Math.PI), hard: 1 }); at += 0.085 - 0.02 * Math.sin((i / n) * Math.PI); } return level(cut(a, at + 0.05), 0.34); },
  thrush: (r) => tick(r, 4300, r.int(1, 3), 0.13), crossbill: (r) => SONGS.crossbill!(r), bunting: (r) => tick(r, 4600, 3, 0.09), swallow: (r) => { const a = silence(0.5); for (let i = 0; i < r.int(1, 3); i++) sing(a, { at: i * 0.12, s: 0.06, f: [[0, 3600], [0.5, 4900], [1, 4100]], rich: 0.2, hard: 1 }); return level(a, 0.24); },
  duck: (r) => SONGS.duck!(r),
};
const tick = (r: Rng, f: number, n: number, gap: number): Wave => { const a = silence(n * gap + 0.2); for (let i = 0; i < n; i++) sing(a, { at: i * gap * r.range(0.95, 1.05), s: 0.028, f: [[0, f * 1.25], [1, f * 0.7]], rich: 0.3, hard: 1 }); return level(a, 0.22); };

/** How many ways each kind has to say something. */
export const VERSIONS = 4;
/** Works out the voice of a bird. `what` is song, call, wings (rising in a hurry) or drum. */
export function birdsong(who: string, what: string, which: number): Wave {
  const r = new Rng(which * 7919 + who.length * 131 + who.charCodeAt(0) * 17 + (what === 'call' ? 5 : 1));
  if (what === 'wings') return level(who === 'large' ? wings(4, 4.2, 620, r) : who === 'fowl' ? wings(9, 9, 1100, r) : wings(8, 15, 2100, r), who === 'song' ? 0.24 : 0.4);
  if (what === 'drum') { const a = silence(0.95); for (let i = 0; i < 15; i++) { const at = i * (0.052 - i * 0.0011); add(a, pluck(tone(0.09, (t) => 620 * (1 + 0.25 * Math.exp(-t * 200)), (p) => Math.sin(p) + 0.5 * Math.sin(p * 2.6)), 0.0008, 0.014), 0.5 + 0.5 * Math.sin((i / 15) * Math.PI), at); add(a, pluck(filter(noise(0.03, r), 'band', 2100, 1), 0.0006, 0.004), 0.4, at); } return level(a, 0.5); }
  const make = (what === 'call' ? CALLS[who] : undefined) ?? SONGS[who] ?? SONGS.sparrow!;
  return make(r);
}

/** Beating wings that never stop: a loop without a seam. Pitches are whole numbers a second, so two seconds fit exactly. */
export function buzz(kind: string): Wave {
  const s = 2, r = new Rng(kind.length * 77);
  if (kind === 'moth' || kind === 'dragon') { const f = kind === 'moth' ? 17 : 38, a = loop(s, r, (q) => filter(filter(q, 'band', kind === 'moth' ? 700 : 2600, 0.7), 'high', 260, 0.6)); for (let i = 0; i < a.length; i++) { const p = 0.5 + 0.5 * Math.sin((TAU * f * i) / RATE); a[i]! *= 0.12 + 0.88 * p * p * p; } return even(a, 0.3); }
  const f = kind === 'bee' ? 228 : 152, lead = Math.round(0.1 * RATE), a = silence(s + 0.1), air = loop(s, r, (q) => filter(q, 'band', f * 6, 0.8));
  for (let i = 0; i < a.length; i++) {
    const t = i / RATE, p = TAU * f * t + 1.9 * Math.sin(TAU * 1.5 * t) + 0.9 * Math.sin(TAU * 4 * t + 1) + 0.35 * Math.sin(TAU * 11 * t), am = 0.8 + 0.14 * Math.sin(TAU * 2.5 * t) + 0.06 * Math.sin(TAU * 7 * t + 2);
    a[i] = (Math.sin(p) + 0.72 * Math.sin(2 * p + 0.5) + 0.46 * Math.sin(3 * p + 1.1) + 0.30 * Math.sin(4 * p + 0.3) + 0.17 * Math.sin(5 * p + 2) + 0.10 * Math.sin(7 * p) + air[i % air.length]! * 0.5) * am;
  }
  return even(filter(a, 'low', kind === 'bee' ? 1900 : 1200, 0.7).slice(lead, lead + Math.round(s * RATE)) as Wave, 0.3); // the filter needs a moment to settle
}
/** Same loudness, and the end left as it is. */
const even = (a: Wave, peak: number): Wave => { let m = 1e-6; for (const v of a) m = Math.max(m, Math.abs(v)); for (let i = 0; i < a.length; i++) a[i]! *= peak / m; return a; };
