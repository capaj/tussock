import { Rng } from '../core/math.ts';
import { CONTACT, RATE, add, bubble, click, creak, curve, filter, level, loop, noise, pluck, ring, rustle, scatter, silence, swell, thump, type Wave } from './synth.ts';

const TAU = Math.PI * 2;
const swish = (s: number, f: number | ((t: number) => number), q: number, r: Rng, attack = s * 0.3): Wave => curve(filter(noise(s, r), 'band', f, q), swell(s, attack));
/** One beat of a clock: a dry catch and the small brass wheel behind it. */
const beat = (r: Rng, f: number): Wave => { const a = silence(0.16); add(a, click(r, f * 1.9, f * 2.2, 0.0035), 1); add(a, ring(0.12, [[f, 0.6, 0.011], [f * 1.62, 0.35, 0.008], [f * 2.9, 0.16, 0.005]], r), 0.8); add(a, CONTACT.wood(r, 0.2), 0.25, 0.002); return a; };

/** What the things in a house sound like when they are used. */
export const HOUSEHOLD: Record<string, (r: Rng) => Wave> = {
  // wood sliding on wood, and a soft stop
  drawer: (r) => { const a = silence(0.55); add(a, curve(filter(noise(0.34, r), 'band', (t) => 480 + 900 * t, 1.1), [[0, 0], [0.04, 0.7], [0.2, 1], [0.34, 0]]), 0.9); add(a, creak(r, 0.2, 150, 210), 0.22, 0.05); add(a, CONTACT.wood(r, 0.6), 0.8, 0.29); add(a, ring(0.12, [[2400, 0.3, 0.012], [3900, 0.2, 0.008]], r), 0.3, 0.3); return level(a, 0.5); },
  cupboard: (r) => { const a = silence(0.5); add(a, click(r, 1900, 2600, 0.005), 0.9); add(a, CONTACT.wood(r, 0.3), 0.4, 0.005); add(a, creak(r, 0.26, 260, 380), 0.45, 0.06); return level(a, 0.42); },
  cupboardShut: (r) => { const a = silence(0.42); add(a, creak(r, 0.12, 360, 280), 0.3); add(a, CONTACT.wood(r, 0.9), 1, 0.12); add(a, thump(110, 0.03), 0.6, 0.12); add(a, click(r, 2100, 2900, 0.004), 0.7, 0.16); return level(a, 0.5); },
  cloth: (r) => { const a = silence(0.55); add(a, swish(0.34, (t) => 1300 + 1500 * Math.sin(t * 9), 0.6, r, 0.09), 1); add(a, CONTACT.cloth(r, 0.8), 0.9, 0.2); add(a, CONTACT.cloth(r, 0.3), 0.6, 0.33); return level(a, 0.42); },
  page: (r) => { const a = silence(0.4); add(a, swish(0.22, (t) => 2400 + 9000 * t, 0.8, r, 0.07), 0.9); add(a, rustle(0.16, 9, r, 3000, 7800), 0.8, 0.04); add(a, pluck(filter(noise(0.08, r), 'band', 1700, 0.8), 0.002, 0.012), 0.7, 0.21); return level(a, 0.36); },
  tick: (r) => { const a = silence(0.75); add(a, beat(r, 1500), 1); add(a, beat(r, 1240), 0.9, 0.5); return level(a, 0.34); },
  tock: (r) => level(beat(r, 1180), 0.3),
  // a bell in a wooden case: the higher tones die away first
  gong: (r) => { const a = silence(4.6); add(a, ring(4.5, [[196, 0.55, 1.5], [392.6, 0.9, 1.15], [589, 0.35, 0.75], [811, 0.5, 0.6], [1183, 0.3, 0.32], [1702, 0.16, 0.16], [2390, 0.09, 0.08]], r), 1); add(a, thump(150, 0.03), 0.6); add(a, click(r, 1300, 1900, 0.006), 0.35); return level(a, 0.6); },
  spin: (r) => { const a = silence(1); add(a, curve(filter(noise(0.9, r), 'band', (t) => 700 - 380 * t, 1.4), [[0, 0], [0.05, 1], [0.9, 0]]), 0.6); let at = 0; for (let i = 0; i < 9; i++) { add(a, click(r, 1700, 2300, 0.003), 0.6 - i * 0.05, at); at += 0.035 + i * 0.013; } return level(a, 0.3); },
  // rings on a rod, and the cloth they draw along
  curtain: (r) => { const s = 0.62, a = silence(s + 0.2); add(a, scatter(s, 22, r, () => ring(0.09, [[r.range(2600, 4600), 0.5, 0.012], [r.range(5200, 7000), 0.25, 0.007]], r)), 0.5); add(a, swish(s, (t) => 1500 + 1100 * t, 0.6, r, 0.16), 1); add(a, CONTACT.cloth(r, 0.6), 0.6, s - 0.06); return level(a, 0.42); },
  fold: (r) => { const a = silence(0.75); add(a, creak(r, 0.2, 300, 420), 0.3); add(a, swish(0.3, 2100, 0.6, r), 0.6, 0.05); for (const at of [0.16, 0.34, 0.48]) add(a, CONTACT.wood(r, 0.5), 0.8, at); return level(a, 0.46); },
  tap: (r) => { const a = silence(0.4); add(a, creak(r, 0.2, 620, 880), 0.5); add(a, ring(0.2, [[1650, 0.4, 0.03], [2870, 0.25, 0.02]], r), 0.5, 0.01); add(a, click(r, 2400, 3200, 0.004), 0.5, 0.2); return level(a, 0.3); },
  drain: (r) => { const s = 1.9, a = silence(s + 0.2); add(a, curve(filter(noise(s, r), 'band', (t) => 460 + 260 * Math.sin(t * 17) * t, 1.6), [[0, 0], [0.2, 0.6], [1.2, 1], [s, 0]]), 0.8); for (let i = 0; i < 22; i++) add(a, bubble(r, r.range(150, 380), r.range(0.09, 0.16)), 0.35 + 0.5 * (i / 22), (i / 22) * 1.7 + r.next() * 0.08); return level(a, 0.5); },
  fill: (r) => { const s = 3.4, a = silence(s + 0.1); add(a, curve(filter(noise(s, r), 'band', (t) => 700 + 260 * t, 0.7), [[0, 0], [0.15, 1], [2.8, 0.85], [s, 0]]), 0.8); for (let i = 0; i < 46; i++) add(a, bubble(r, 280 + 130 * (i / 46) + r.range(-60, 160), 0.1), 0.45, 0.1 + (i / 46) * 3 + r.next() * 0.05); return level(a, 0.42); },
  // the arm comes down in the groove
  needle: (r) => { const a = silence(0.85); add(a, click(r, 900, 1400, 0.008), 0.9); add(a, thump(120, 0.02), 0.5); add(a, filter(noise(0.6, r), 'high', 3200, 0.7).map((v, i) => v * 0.10 * Math.min(1, i / 4000)) as Wave, 1, 0.08); for (let i = 0; i < 12; i++) add(a, click(r, 1700, 4200, 0.0012), r.range(0.15, 0.6), 0.1 + r.next() * 0.6); return level(a, 0.42); },
  shelve: (r) => { const a = silence(0.34); add(a, CONTACT.wood(r, 0.35), 0.9); add(a, CONTACT.wood(r, 0.1), 0.45, 0.06); add(a, CONTACT.cloth(r, 0.2), 0.5, 0.01); return level(a, 0.42); },
  brush: (r) => { const a = silence(0.62); for (const [at, g] of [[0, 1], [0.24, 0.85]] as const) { add(a, swish(0.25, (t) => 1500 + 2600 * Math.sin(t * 12), 0.8, r, 0.08), g, at); add(a, rustle(0.2, 9, r, 1400, 3600), 0.35 * g, at + 0.01); } add(a, bubble(r, 520, 0.07), 0.25, 0.03); return level(a, 0.4); },
  sit: (r) => { const a = silence(0.55); add(a, CONTACT.cloth(r, 1), 1); add(a, CONTACT.cloth(r, 0.4), 0.6, 0.11); add(a, creak(r, 0.22, 170, 120), 0.35, 0.09); add(a, thump(80, 0.04), 0.5, 0.01); return level(a, 0.45); },
  flush: (r) => { const s = 2.8, a = silence(s + 0.6); add(a, CONTACT.metal(r, 0.2), 0.25); add(a, curve(filter(noise(s, r), 'band', (t) => 1500 * Math.exp(-t * 0.7) + 260, 0.6), [[0, 0], [0.18, 1], [1.2, 0.8], [s, 0]]), 1, 0.08); for (let i = 0; i < 26; i++) add(a, bubble(r, r.range(170, 520), 0.13), 0.5, 0.3 + r.next() * 2.4); add(a, curve(filter(noise(0.7, r), 'band', 320, 3), swell(0.7, 0.3)), 0.7, 2.3); return level(a, 0.55); },
  // runners on a wooden floor
  rocks: (r) => { const a = silence(0.42); add(a, creak(r, 0.26, 150, 205), 0.5); add(a, CONTACT.wood(r, 0.12), 0.3, 0.03); add(a, thump(95, 0.03), 0.3, 0.02); return level(a, 0.3); },
  // two strokes of the saw and two knocks
  joinery: (r) => { const a = silence(1.05); for (const [at, up] of [[0, 1], [0.21, -1]] as const) { const s = 0.19, w = curve(filter(noise(s, r), 'band', (t) => 1900 + up * 3200 * t, 1.1), [[0, 0], [0.04, 1], [s * 0.8, 0.8], [s, 0]]); for (let i = 0; i < w.length; i++) w[i]! *= 0.45 + 0.55 * Math.max(0, Math.sin((TAU * 95 * i) / RATE)); add(a, w, 0.75, at); } for (const [at, g] of [[0.5, 0.8], [0.68, 1]] as const) { add(a, CONTACT.wood(r, 1), g, at); add(a, ring(0.16, [[1320, 0.4, 0.02], [2710, 0.2, 0.012]], r), 0.35 * g, at); } return level(a, 0.6); },
};

/** What goes on sounding for as long as it is there: seconds, and how it is made. The ends meet. */
const DRONES: Record<string, () => Wave> = {
  // a low draught, and wood that cracks
  hearth: () => {
    const r = new Rng(81), s = 7, a = loop(s, r, (q) => filter(filter(q, 'low', 340, 0.8), 'high', 60, 0.7)); for (let i = 0; i < a.length; i++) a[i]! *= 0.75 + 0.25 * Math.sin((TAU * 3 * i) / a.length) * Math.sin((TAU * 7 * i) / a.length);
    const bits = silence(s); for (let i = 0; i < 90; i++) { const big = r.chance(0.1); add(bits, pluck(filter(noise(big ? 0.09 : 0.04, r), 'band', r.range(900, big ? 2200 : 5200), 1.3), 0.0006, big ? 0.012 : r.range(0.0015, 0.006)), (big ? 1.4 : 0.8) * r.next(), r.next() * (s - 0.12)); }
    return even(add(even(a, 0.35), bits, 1), 0.5);
  },
  tap: () => { const r = new Rng(82), s = 3, a = loop(s, r, (q) => { const hiss = filter(q.slice() as Wave, 'band', 3400, 0.5), body = filter(q, 'band', 760, 0.8); return add(body, hiss, 0.45); }); const drops = silence(s); for (let i = 0; i < 60; i++) add(drops, bubble(r, r.range(420, 1050), 0.07), 0.25 * r.next(), r.next() * (s - 0.1)); return even(add(even(a, 0.4), drops, 1), 0.4); },
  // the air in a portal: it breathes, and several low tones rub against each other
  gate: () => { const r = new Rng(86), s = 8, a = loop(s, r, (q) => filter(filter(q, 'band', 520, 1.6), 'low', 1500, 0.7)); for (let i = 0; i < a.length; i++) { const u = (TAU * i) / a.length; a[i] = a[i]! * (0.5 + 0.5 * Math.sin(u * 3) * Math.sin(u * 5 + 1)) + 0.07 * Math.sin(u * 8 * 87) + 0.06 * Math.sin(u * 8 * 130 + 2 * Math.sin(u * 7)) + 0.035 * Math.sin(u * 8 * 196 + 3 * Math.sin(u * 4)); } return even(a, 0.5); },
  // the pump of a tank
  tank: () => { const r = new Rng(83), s = 6, a = silence(s); let at = 0.02; while (at < s - 0.2) { add(a, bubble(r, r.range(260, 620), r.range(0.07, 0.13)), r.range(0.3, 1), at); at += r.range(0.03, 0.16); } for (let i = 0; i < a.length; i++) a[i]! += 0.05 * Math.sin((TAU * 100 * i) / RATE); return even(a, 0.35); },
  // dust in the groove
  shellac: () => { const r = new Rng(84), s = 6, a = loop(s, r, (q) => filter(filter(q, 'band', 2600, 0.5), 'high', 900, 0.7)); even(a, 0.10); for (let i = 0; i < 150; i++) add(a, click(r, 1500, 4600, r.range(0.0006, 0.0016)), 0.5 * r.next() * r.next(), r.next() * (s - 0.03)); return even(a, 0.4); },
  pot: () => { const r = new Rng(85), s = 5, a = silence(s); for (let i = 0; i < 70; i++) add(a, bubble(r, r.range(230, 620), r.range(0.05, 0.1)), r.range(0.2, 0.8), r.next() * (s - 0.13)); return even(a, 0.35); },
};
/** Such a sound, or null when it is none of ours. */
export const drone = (kind: string): Wave | null => DRONES[kind]?.() ?? null;
export const DRONING = Object.keys(DRONES);
/** Same loudness, with the ends left as they are. */
function even(a: Wave, peak: number): Wave { let m = 1e-6; for (const v of a) m = Math.max(m, Math.abs(v)); for (let i = 0; i < a.length; i++) a[i]! *= peak / m; return a; }
