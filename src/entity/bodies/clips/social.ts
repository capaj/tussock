import { TAU, clamp, lerp, mod } from '../../../core/math.ts';
import { DRUM } from '../../../render/props/social.ts';
import * as B from '../../../world/blocks.ts';
import type { Act } from '../../acts.ts';
import type { V3 } from '../../flesh.ts';
import type { Beat, Clip, Scene } from '../clips.ts';
import { back, bent, carry, turn, vec } from '../limbs.ts';
import { HIPS, SHOULDER, graspOf, type Stance } from '../stance.ts';
import { arc, dice, ramp, soft, spell } from '../timing.ts';

/** What people do with each other: music and dancing, and everything that is said without words. */

const BOTH = [0, 1] as const, out = (i: number) => (i ? -1 : 1);
/** 0..1: how much somebody stands still, on both feet. Whoever walks or sits needs the legs for that. */
const stands = (b: Beat) => (1 - soft(b.sit)) * (1 - b.busy);
/** Every now and then something else: which of `many` things it is, and how far it has come to the fore, 0..1. `x` counts how often that has changed. */
function turns(x: number, seed: number, many: number, fade = 0.12): [which: number, k: number] { const n = Math.floor(x), u = x - n; return [Math.floor(dice(n, seed) * many), spell(u, 0, fade, 1 - fade, 1)]; }
/** On the ground with crossed legs. */
function tailor(s: Stance): Stance {
  s.trunk[0] = 0.04; s.hip.set([0, 0.105 - HIPS, -0.02]);
  for (const i of BOTH) { const o = out(i); s.hang(i, -o * 0.085, 0.085 + 0.012 * i, 0.285 - 0.05 * i, 0.15, -o * 0.75, [o, 0.30, 0.30]); }
  return s;
}

// ------------------------------------------------------------------ music

/** Seconds from one beat to the next, and four of them make a bar. Whoever plays, dances or claps keeps to that, and so a whole square moves in time with what is heard. */
export const BEAT = 0.52, BAR = BEAT * 4;
/** The chords: the notes of the bass on the first and on the third beat, and what is struck on the other two. All of them are half tones, see TONES. */
const CHORDS: Record<string, readonly [number, number, ...number[]]> = { D: [8, 3, 12, 15, 20], G: [1, 8, 13, 17, 20], A: [3, 10, 15, 19, 22], Am: [3, 10, 15, 18, 22], C: [6, 1, 13, 18, 22], E: [10, 5, 14, 17, 22], Em: [10, 5, 13, 17, 22] };
/** Sixteen bars of eight quavers each, and the chord that belongs to each of them. A dot goes on with the note before it, and /3 is the same again as in the third bar. */
function tune(chords: string, bars: string) {
  const all: number[][] = [];
  for (const b of bars.split('|').map((b) => b.trim())) all.push(b.startsWith('/') ? all[Number(b.slice(1)) - 1]! : b.split(' ').map((q) => (q === '.' ? -1 : Number(q))));
  return { chords: chords.split(' ').map((c) => CHORDS[c]!), bars: all };
}
const TUNES = [
  tune('D G D A D G A D D G D A D G A D', '8 10 12 . 15 . 12 . | 13 15 17 . 15 . 13 . | 12 13 15 . 12 . 8 . | 10 . 12 10 7 . 3 . | /1 | /2 | 12 13 12 10 8 . 7 . | 8 . 3 . 8 . . . | 15 . 15 17 15 . 12 . | 17 . 17 19 20 . 17 . | 15 . 12 . 8 . 12 . | 10 12 13 12 10 . . . | /9 | /10 | 15 13 12 10 15 . 7 . | 8 . 8 . 8 . . .'),
  tune('Am G Am Em C G Am Am C G Am Em C G E Am', '15 . 10 . 15 17 18 . | 17 . 13 . 17 . 15 . | /1 | 17 15 13 12 10 . . . | 18 . 18 17 18 20 22 . | 20 . 17 . 13 . 17 . | 15 13 15 17 18 . 17 . | 15 . 15 . 15 . . . | 22 . 20 . 18 . 20 . | 17 18 20 . 13 . . . | 15 17 18 . 17 . 15 . | 13 15 17 . 10 . . . | /9 | /10 | 18 17 15 17 14 . 10 . | 15 . 10 . 15 . . .'),
  tune('G C D G G C D G C G D G C G D G', '13 13 8 . 5 . 8 . | 10 12 13 . 10 . 6 . | 8 10 12 . 15 . 12 . | 13 . 17 . 13 . . . | /1 | /2 | 15 13 12 10 8 . 12 . | 13 . 13 . 13 . . . | 22 . 18 . 13 . 18 . | 20 . 17 . 13 . 17 . | 18 17 15 . 12 . 15 . | 17 15 13 . 8 . . . | /9 | /10 | 18 17 15 13 12 . 15 . | 13 . 8 . 13 . . .'),
];
/** What is played in the so-manieth bar: each tune comes twice, and then the next one. */
const played = (n: number) => { const t = TUNES[mod(Math.floor(n / 32), TUNES.length)]!, k = mod(n, 16); return { chord: t.chords[k]!, bar: t.bars[k]! }; };
/** The note that is to be heard at a quaver of a bar, whether it begins there or still goes on. */
const heard = (n: number, q: number) => { const { bar } = played(n); while (bar[q]! < 0) q--; return bar[q]!; };
/** The same wherever that is, and anything that depends on it, on the way from one to the next. */
const gliding = (n: number, x: number, of: (tone: number) => number) => { const q = Math.floor(x), a = of(heard(n, q)); return lerp(a, of(q < 7 ? heard(n, q + 1) : heard(n + 1, 0)), ramp(x - q, 0.45, 0.95)); };
/** What is heard at each of the eight quavers of a bar. */
const quavers = (play: (e: Scene, q: number) => void): NonNullable<Clip['cues']> => Array.from({ length: 8 }, (_, q) => [q / 8, (e: Scene) => play(e, q)] as const);

/** How far it is from one of some moments to the next, 0..1, and by how many steps these two are apart. `on` tells the steps at which something happens. */
function between(x: number, on: (i: number) => boolean): [u: number, apart: number] {
  let a = Math.floor(x), b = a + 1;
  while (!on(a) && x - a < 32) a--;
  while (!on(b) && b - x < 32) b++;
  return [(x - a) / (b - a), b - a];
}
/** Moves along with the music: from one leg to the other with every bar, down a little and a nod with every beat, and one foot beats time. */
function groove(s: Stance, b: Beat, k = 1, foot: 0 | 1 | null = 1) {
  const side = Math.sin(b.u * TAU) * k, beat = b.u * 4, dip = (0.5 + 0.5 * Math.cos(beat * TAU)) * k, lift = Math.sin(beat * Math.PI) ** 2 * k, up = stands(b);
  s.hip[0]! += 0.034 * side * up; s.hip[1]! -= (0.012 * k + 0.018 * dip) * up;
  s.trunk[0]! += 0.02 * dip; s.trunk[2]! -= 0.05 * side * (1 - b.busy * 0.6);
  s.head[0]! += 0.07 * dip; s.head[2]! -= 0.05 * side;
  if (foot === null || b.busy > 0.01 || (b.sit > 0.5 && !b.m.seat)) return;
  // the toes go up before the beat and come down with it. Whoever sits on a bench has the heel up already, and beats with that
  s.shift(foot, 0, 0, 0, lerp(-0.34, 0.20, soft(b.sit)) * lift);
}
/** A little wider than usual, with one foot in front, as somebody stands who will be there for a while. */
const planted = (s: Stance, b: Beat) => s.toward(stands(b), (o) => { o.foot(0, { x: 0.135, z: -0.02, turn: 0.22 }).foot(1, { x: -0.155, z: 0.075, turn: -0.30 }); o.hip.set([0.012, 0, 0.01]); });

// ------------------------------------------------------------------ the lute

/** Where the left hand has the neck for each chord, in metres from the rose. */
const FRET = new Map(Object.values(CHORDS).map((c) => [c, 0.345 + 0.012 * c[0]]));

/** Where the head is fastened, seen from the hips, and where the mouth is, seen from there. */
const NECK = 0.58, MOUTH: V3 = [0, 0.075, 0.205];
const A = turn(), C = turn(), P = vec();
/** Something seen from the head, as it is seen from the hips. This goes for a head that does not look at anything of its own. */
function face(s: Stance, x: number, y: number, z: number): V3 {
  bent(C, s.head[0]!, s.head[1]!, s.head[2]!); carry(P, C, x, y, z);
  back(P, bent(A, s.trunk[0]!, s.trunk[1]!, s.trunk[2]!), P[0]!, P[1]!, P[2]!);
  return [P[0]!, P[1]!, P[2]!];
}

/** What the drum plays: with the palm in the middle of the skin (D) or with the fingers at its edge (t), and something more to do at the end of every fourth bar. */
const DRUMMED = ['D.ttD.t.', 'D.tDD.t.', 'D.ttD.t.', 'DtttDtDt'], drummed = (q: number) => DRUMMED[mod(Math.floor(q / 8), 4)]![mod(q, 8)]!;
/** Where people clap: on the second and on the fourth beat, and on the first three of every fourth bar. */
const clapped = (beat: number) => (mod(Math.floor(beat / 4), 4) === 3 ? mod(beat, 4) < 3 : mod(beat, 2) === 1);
/** Two hands come together. No two pairs of them sound quite the same. */
function clapping(e: Scene, loud = 0.10) { const [x, y, z] = e.hand(0); e.audio.play('smack', x, y, z, loud * (0.8 + 0.4 * dice(e.n, e.seed)), 1.55 + 0.35 * e.seed); }

/** A foot comes down on whatever is there. */
function stamp(e: Scene, loud: number, dust = 0) {
  const v = e.voxel(0, -0.3, 0), b = B.BLOCKS[v & 255], [x, y, z] = e.at(0, 0.05, 0);
  if (!(v & 255) || !b) return;
  e.audio.step(b.sound, x, y, z, loud);
  if (dust) e.fx.dust(x, y, z, v, dust);
}

// ------------------------------------------------------------------ dancing

/** Somebody who dances: how far they are with this figure of the dance, in beats, whether they do it the other way round (-1), and half the way to their partner, if they have one. `k` fades in and out with the figure, and `dip` goes up and down with the beat. */
interface Dancer { p: number; flip: 1 | -1; two: boolean; half: number; k: number; dip: number }
/** How many beats a figure has. Number n falls when they are at n + 0.5, so that each of them begins and ends between two beats, with both feet where they belong. */
const LONG = 16;
/** Where a foot comes down and on which beat, for how many beats it has been in the air by then, how high it got, and how far to the front on its way. */
type Fall = readonly [beat: number, x: number, z: number, air: number, high: number, kick?: number];
type Falls = readonly [left: readonly Fall[], right: readonly Fall[]];
/** A foot stays where it came down until it is lifted for the next place, and never slides. */
function tread(s: Stance, i: 0 | 1, { p, flip }: Dancer, falls: readonly Fall[]) {
  let from: Fall = [-9, out(i) * 0.11, 0, 0, 0], next: Fall | undefined;
  for (const f of falls) if (p >= f[0] + 0.5) from = f; else { next = f; break; }
  const v = next ? clamp((p - next[0] - 0.5 + next[3]) / next[3], 0, 1) : 0, up = Math.sin(v * Math.PI), k = soft(v), to = next ?? from, kick = (to[5] ?? 0) * up;
  s.foot((flip < 0 ? 1 - i : i) as 0 | 1, { x: flip * lerp(from[1], to[1], k), y: to[4] * up, z: lerp(from[2], to[2], k) + kick, pitch: up * (kick > 0.3 ? -0.25 : 0.45), turn: flip * out(i) * 0.14, firm: 1 - up });
}
/** One hand on the hip. */
const akimbo = (s: Stance, i: 0 | 1) => s.hand(i, out(i) * 0.262, 0.125, 0.055, [out(i), 0.1, -0.35]);
/** An angle as it is seen from here: up to half a turn to the one side or to the other. */
const wrapped = (a: number) => mod(a + Math.PI, TAU) - Math.PI;

/** A step to the side, the other foot joins it, and a clap. In the second half that foot kicks instead. */
const SIDE: Falls = [
  [[0, 0.26, 0, 0.5, 0.06], [3, -0.045, 0.02, 0.5, 0.05], [4, 0.26, 0, 0.5, 0.06], [7, -0.045, 0.02, 0.5, 0.05], [8, 0.26, 0, 0.5, 0.06], [12, 0.26, 0, 1.7, 0.16, 0.38], [15, 0.11, 0, 0.5, 0.05]],
  [[1, 0.045, 0.02, 0.5, 0.05], [2, -0.26, 0, 0.5, 0.06], [5, 0.045, 0.02, 0.5, 0.05], [6, -0.26, 0, 0.5, 0.06], [10, -0.26, 0, 1.7, 0.16, 0.38], [14, -0.11, 0, 1.7, 0.16, 0.38]],
];
function sideways(s: Stance, d: Dancer) {
  const { p, flip, dip } = d, side = flip * Math.sin((p - 0.5) * Math.PI * 0.5) * ramp(p, 0.4, 1.2) * (1 - ramp(p, 13.7, 14.6)), [v, apart] = between(p - 0.5, (q) => mod(q, 2) === 1), open = (0.05 + 0.05 * apart) * Math.sin(Math.PI * v ** 1.6), kicks = ramp(p, 8.4, 9) * (1 - ramp(p, 14, 14.6));
  for (const i of BOTH) tread(s, i, d, SIDE[i]);
  s.hip[0] = 0.155 * side; s.hip[1]! -= 0.015; s.trunk.set([0.05 - 0.12 * kicks * side * side, 0.16 * side * (1 - kicks), -0.10 * side * (1 - 1.7 * kicks)]); s.head[2] = -0.10 * side; s.head[0]! += 0.08 * dip - 0.04;
  s.toward(d.k, (o) => { for (const i of BOTH) o.hand(i, out(i) * (0.060 + open) + 0.04 * side, 0.41 + 0.015 * i + 0.16 * kicks - 0.35 * open, 0.325 - 0.35 * open, [out(i), -0.7, -0.25]); });
}
/** Four hops around, a quarter of a turn each: how many of them they have done, and how high up in the air they are, 0..1. */
function hops(p: number): [done: number, up: number] { const n = clamp(Math.floor(p), 0, 3), v = clamp((p - n) / 0.5, 0, 1); return [n + soft(v), 4 * v * (1 - v)]; }
/** All the way around in four hops with both arms up, and then four claps on the spot: into the hands of the partner by turns, or without one into the own ones. After that the other way round. */
function hopping(s: Stance, { p, flip, two, half, k }: Dancer) {
  const q = p % 8, first = p < 8, [there, up1] = hops(p), [back, up2] = hops(p - 8), up = Math.max(up1, up2), lands = [0, 1, 2, 3].reduce((a, n) => a + arc(q, n + 0.5, n + 0.95), 0), w = q - 4.5, pat = ramp(q, 3.6, 4.4) * (first ? 1 - ramp(q, 7.55, 8) : 1), leaps = k * (1 - pat);
  s.spin = wrapped(flip * (there - back) * Math.PI * 0.5); s.rise = 0.12 * up; s.gaze = 1 - leaps;
  for (const i of BOTH) s.shift(i, 0, 0.05 * up * (i ? 1 : 0.5), (i ? -0.10 : 0.03) * up, 0.5 * up);
  s.hip[1] = lerp(s.hip[1]!, -0.015 - 0.065 * lands, leaps); s.trunk[2] = 0.06 * Math.sin(p * Math.PI) * leaps; s.head[0]! -= 0.10 * leaps;
  s.toward(k, (o) => {
    for (const i of BOTH) o.hand(i, out(i) * (0.47 + 0.02 * up), 0.87 - 0.03 * lands, 0.06, [out(i), -0.3, -0.2]);
    o.toward(pat, (t) => {
      const one = (first ? 1 : 0) as 0 | 1, other = (1 - one) as 0 | 1, z = Math.min(0.47, half - 0.06), cross = two ? spell(w, 0.25, 1, 1.15, 1.85) : 0, wide = two ? spell(w, 2.25, 3, 3.15, 3.9) : 0, hey = two ? 0 : spell(w, 2.15, 2.9, 3.4, 4), [v] = between(w, (n) => n >= 0 && (!two || n % 2 === 0)), open = w < 0 ? 0.13 * ramp(w, 0, -0.6) : (two ? 0.06 : 0.085) * Math.sin(Math.PI * v ** 1.5);
      t.trunk[0] = 0.13 * (cross + wide); t.trunk[1] = -0.28 * out(one) * cross;
      for (const i of BOTH) t.hand(i, out(i) * (0.060 + open), 0.42 + 0.015 * i, 0.31, [out(i), -0.7, -0.25]);
      t.toward(hey, (h) => { for (const i of BOTH) h.hand(i, out(i) * 0.36, 0.89, 0.09, [out(i), -0.3, -0.2]); });
      t.toward(cross, (h) => { h.hand(other, out(other) * 0.20, 0.22, 0.22, [out(other) * 0.9, -0.5, -0.5]).reach(one, 0, 1.20, z, [out(one) * 0.8, -1, -0.2]); });
      t.toward(wide, (h) => { for (const i of BOTH) h.reach(i, out(i) * 0.13, 1.20, z, [out(i) * 0.9, -0.9, -0.2]); });
    });
  });
}
/** On the spot, with one knee up after the other and the hands on the hips, and later on with an arm in a bow above the head. */
const KNEES: Falls = [0, 1].map((i) => Array.from({ length: 8 }, (_, j): Fall => (i + j ? [2 * j + i, out(i) * (j < 7 ? 0.09 : 0.11), 0, 1, 0.27, 0.24] : [0, 0.09, 0, 0.5, 0.08, 0.05]))) as unknown as Falls;
function kneesUp(s: Stance, d: Dancer) {
  const { p, flip } = d, swap = flip * Math.sin((p - 1) * Math.PI) * spell(p, 0, 1, 15, 16), hop = arc(p % 1, 0.14, 0.5) * spell(p, 0.5, 1, 15, 15.5), side = (p > 12 === flip > 0 ? 0 : 1) as 0 | 1, arch = ramp(p, 7.7, 8.5) * ramp(Math.abs(p - 12), 0, 0.45);
  for (const i of BOTH) tread(s, i, d, KNEES[i]);
  s.rise = 0.04 * hop; s.hip[0] = -0.03 * swap; s.hip[1]! += 0.02 * hop; s.trunk.set([-0.05 * d.k, 0.14 * swap, 0.05 * swap]); s.head[1] = -0.10 * swap; s.head[2] = -0.04 * swap;
  s.toward(d.k, (o) => {
    akimbo(akimbo(o, 0), 1);
    o.toward(arch, (t) => { t.hand(side, out(side) * 0.40, 0.86, 0.07, [out(side), 0.2, -0.1]); t.trunk[2]! -= 0.07 * out(side); t.head[2]! -= 0.10 * out(side); });
  });
}
/** How far they have got around each other, 0..1: it takes them a moment to get going, and to come to a stop. */
const swung = (p: number) => { const t = clamp((p - 1.2) / 12.6, 0, 1), e = 0.14, a = 1 / (2 * e * (1 - e)); return t < e ? a * t * t : t > 1 - e ? 1 - a * (1 - t) ** 2 : (t - e / 2) / (1 - e); };
/** Twice around each other, arm in arm, with a step on every beat. Whoever has no partner goes around a small circle and has one hand on the hip. */
function around(s: Stance, { p, flip, two, half, dip }: Dancer) {
  const r = two ? 0.36 : 0.22, free = (flip > 0 ? 0 : 1) as 0 | 1, arm = (1 - free) as 0 | 1, on = ramp(p, 0.6, 1.8) * (1 - ramp(p, 13.6, 14.8));
  // where they are at any moment and which way they look: the middle is at their side
  const at = (t: number): V3 => { const near = ramp(t, 0.3, 1.7) * (1 - ramp(t, 13.4, 15)), a = (Math.PI / 2) * near - 2 * TAU * swung(t); return [flip * near * r * Math.cos(a), near * (half - r * Math.sin(a)), flip * a]; };
  const [x, z, way] = at(p), cos = Math.cos(way), sin = Math.sin(way), seen = (wx: number, wz: number): [number, number] => [wx * cos - wz * sin, wx * sin + wz * cos], [hx, hz] = seen(x, z);
  s.spin = wrapped(way); s.gaze = 1 - on;
  s.hip.set([hx, s.hip[1]! - 0.02 * on, hz]); s.trunk.set([0.05 * on, 0, 0.09 * on * flip]);
  for (const i of BOTH) { // the soles stay where they are on the ground while the rest of them goes on
    const lands = (j: number) => 2 * j + i + 0.5, j = Math.floor((p - i - 0.5) / 2), air = i + j < 0 ? 0.5 : 0.92, v = j > 6 ? 0 : clamp((p - lands(j + 1) + air) / air, 0, 1), k = soft(v), up = Math.sin(v * Math.PI);
    const print = (j: number): V3 => { const t = j < 0 ? 0 : j > 7 ? LONG : lands(j) + 0.55, [x, z, way] = at(t), o = out(i) * (t > 2 && t < 13 ? 0.09 : 0.11); return [x + o * Math.cos(way), z - o * Math.sin(way), way]; }, a = print(j), b = print(j + 1), [fx, fz] = seen(lerp(a[0], b[0], k), lerp(a[1], b[1], k));
    s.foot(i, { x: fx, y: 0.07 * up, z: fz, pitch: 0.5 * up, turn: lerp(a[2], b[2], k) - way + out(i) * 0.14, firm: 1 - up });
  }
  s.toward(on, (o) => {
    if (two) o.hand(arm, out(arm) * 0.27, 0.275, 0.235, [out(arm), -0.20, 0]).hand(free, out(free) * 0.71, 0.45 + 0.02 * dip, 0.05, [out(free) * 0.3, -1, -0.3]); else akimbo(o, arm).hand(free, out(free) * 0.40, 0.87 + 0.02 * dip, 0.06, [out(free), 0, -0.1]);
    o.head.set([-0.02, out(arm) * (two ? 0.95 : 0.35), 0]);
  });
}
const FIGURES: readonly ((s: Stance, d: Dancer) => void)[] = [sideways, hopping, kneesUp, around];
/** Whoever joins in when a figure has already begun waits for the next one, with the hands on the hips and a foot that beats time. */
function waits(s: Stance, b: Beat, { k }: Dancer) { groove(s, b, k, 1); s.toward(k, (o) => akimbo(akimbo(o, 0), 1)); }

// ------------------------------------------------------------------ three balls in the air

/** Seconds from one throw to the next, how many of these a hand keeps a ball before it throws it again, and how fast a ball falls. */
const THROW = 0.32, KEEPS = 1.1, FALLS = 9.81;
/** What is thrown, twelve times each: 3 goes over to the other hand, 4 comes back to the same one, 5 is a high one, 1 is handed over, and with 2 the hand keeps what it has. After each of these rows any other one may follow. */
const THROWS = ['333333333333', '333333522333', '333333333333', '334414414413', '333531333531', '334242423333'].map((r) => [...r].map(Number));
const thrown = (j: number) => THROWS[mod(Math.floor(j / 12), THROWS.length)]![mod(j, 12)]!;
/** For how long a ball is on its way after such a throw. */
const flies = (h: number) => (h === 1 ? 0.45 : h === 2 ? 0 : h - KEEPS);
/** Where a hand is so many throws after it has let go of a ball, seen from the hips: it goes round in an oval, lets go on the inside on its way up, and catches on the outside on its way down. */
function scoop(i: 0 | 1, x: number): V3 { const a = (x < 2 - KEEPS ? x / (2 - KEEPS) : 1 + (x - 2 + KEEPS) / KEEPS) * Math.PI; return [out(i) * (0.205 - 0.075 * Math.cos(a)), 0.185 + 0.05 * Math.sin(a), 0.335]; }

// ------------------------------------------------------------------ without words

/** Which way something is that they look at, seen from the hips: a direction. */
function towards(s: Stance, left: number, down: number): V3 {
  back(P, bent(A, s.trunk[0]!, s.trunk[1]!, s.trunk[2]!), Math.sin(left) * Math.cos(down), -Math.sin(down), Math.cos(left) * Math.cos(down));
  return [P[0]!, P[1]!, P[2]!];
}
/** What they have in the hand stays as it was before they leaned forward that far: a bucket goes on hanging down, and nothing is poured out. */
function level(s: Stance, key: string, lean: number) {
  const { way, size } = graspOf(key), c = Math.cos(lean), d = Math.sin(lean), as = (x: number, y: number, z: number): V3 => [x, y * c + z * d, z * c - y * d];
  if (way === 'hang') s.arm(1, lean, 0.05 + size * 0.42, 0.10).hold(as(0, 1, 0), as(0, 0, 1));
  else if (way === 'side') s.hold(as(0.02, -0.42, 0.90), as(0, -0.90, -0.42));
  else if (way === 'show' || way === 'bunch') s.hold(as(0.02, 1, 0.10), way === 'show' ? as(0.97, 0, 0.25) : as(0, 0, 1));
}
/** Most people sit down on the ground with crossed legs, and the others draw their knees up. */
const crossed = (b: Beat) => dice(11, b.seed) < 0.6;
const settled = (s: Stance, b: Beat) => (b.m.seat === 0 && crossed(b) ? s.toward(b.sit, tailor) : s);
/** Somebody laughs, in the voice of a child if it is one. */
function giggle(e: Scene, high = 0) { const at = e.at(0, 1.55, 0.2), tall = e.at(0, 1, 0)[1] - e.at(0, 0, 0)[1]; e.audio.voice('witch', 'idle', ...at, (tall < 0.8 ? 0.94 : 0.62 + 0.16 * e.seed) + high); }
/** What the hands of somebody do who listens, on their feet, on a bench and on the ground. Most of the time that is nothing at all. `w` is how much is missing until they are there, 1..0: on their way they keep clear of the chest and of each other. */
const LISTENS: Record<'stands' | 'sits' | 'ground', readonly ((s: Stance, b: Beat, w: number) => void)[]> = {
  stands: [
    () => {},
    (s, _, w) => { arms(s, w); s.trunk[0]! -= 0.03; },
    (s, _, w) => { s.hand(1, -0.035, 0.545, 0.240 + 0.08 * w, [-0.5, -1, 0.1]).hand(0, -0.155, 0.255 - 0.04 * w, 0.215 + 0.14 * w, [0.7, -0.8, 0.2]); s.trunk[0]! += 0.03; s.head[0]! += 0.06; s.head[2]! += 0.07; }, // the chin in one hand, and its elbow in the other
    (s, _, w) => { for (const i of BOTH) s.hand(i, out(i) * (0.055 + 0.10 * w), 0.10 + i * 0.03, -0.198 - 0.10 * w, [out(i), -0.3, -0.5]); s.trunk[0]! -= 0.04; }, // behind the back
    (s) => { akimbo(akimbo(s, 0), 1); s.trunk[0]! -= 0.02; },
    (s, _, w) => { for (const i of BOTH) s.hand(i, out(i) * 0.050, 0.10 + i * 0.045, 0.232 + 0.06 * w, [out(i) * 0.9, -0.6, -0.3]); }, // one over the other in front of the belly
    (s) => { akimbo(s, 0); s.hip[0]! += 0.02; s.trunk[2]! += 0.03; },
  ],
  sits: [
    () => {},
    (s) => { s.trunk[0]! += 0.30; for (const i of BOTH) s.hand(i, out(i) * 0.055, 0.150 + i * 0.035, 0.300, [out(i), -0.5, -0.1]); s.head[0]! -= 0.05; }, // leans forward with the arms on the knees
    (s, _, w) => { arms(s, w); s.trunk[0]! -= 0.05; },
    (s) => { s.trunk[0]! += 0.24; s.hand(1, -0.045, 0.540, 0.235, [-0.5, -1, 0.3]).hand(0, 0.03, 0.150, 0.285, [0.9, -0.5, -0.2]); s.head[2]! += 0.10; s.head[0]! += 0.05; },
    (s) => { s.trunk[0]! += 0.34; for (const i of BOTH) s.hand(i, out(i) * 0.080, 0.540, 0.235, [out(i) * 0.5, -1, 0.35]); s.head[0]! += 0.04; }, // the chin in both
  ],
  ground: [
    () => {},
    (s, b) => { if (crossed(b)) for (const i of BOTH) s.hand(i, out(i) * 0.065, 0.100 + i * 0.035, 0.260, [out(i), -0.3, -0.2]); else { s.trunk[0] = 0.36; s.reach(0, 0.035, 0.250, 0.425, [0.9, -0.5, 0.1]).reach(1, -0.055, 0.290, 0.420, [-0.9, -0.5, 0.1]); s.head[0]! -= 0.20; } }, // in the lap, or around the knees
    (s, b) => { s.trunk[0] = crossed(b) ? 0.38 : 0.20; for (const i of BOTH) s.hand(i, out(i) * 0.080, 0.540, 0.235, [out(i) * 0.5, -1, 0.35]); s.head[0]! += 0.02; },
    (s) => { s.trunk[0] = -0.34; for (const i of BOTH) s.reach(i, out(i) * 0.30, 0.065, -0.335, [out(i) * 0.5, 0.2, -1]); }, // leans back on them
  ],
};
/** Folded in front of the chest. */
function arms(s: Stance, w: number) { s.hand(0, -0.105, 0.285 - 0.10 * w, 0.235 + 0.13 * w, [0.75, -0.75, 0.35]).hand(1, 0.120, 0.335 + 0.08 * w, 0.215 + 0.13 * w, [-0.75, -0.55, 0.35]); }

export const SOCIALS: Partial<Record<Act, Clip>> = {
  // across the belly with the neck to the left. The thumb plays the bass, the other fingers the chords and the melody, and the hand crosses the strings at the very moment they sound
  lute: {
    round: BAR, clock: true, bare: true,
    pose(s, b) {
      const { u, n, seed, sit } = b, x = u * 8, near = Math.round(x), q = near % 8, { bar } = played(near > 7 ? n + 1 : n), firm = q % 4 === 2 ? 0.062 : q % 4 === 0 || bar[q]! >= 0 ? 0.036 : 0.012, low = b.m.seat === 0 ? 0.035 * sit : 0;
      if (b.m.seat === 0) s.toward(sit, tailor);
      planted(s, b); groove(s, b);
      s.trunk[0]! += 0.05 * sit - 0.04 * (1 - sit); s.trunk[1]! -= 0.10;
      // where it is: `up` the neck, `down` across the strings, and how far in front of them
      const tilt = 0.44 + 0.05 * Math.sin(u * TAU), dir: V3 = [Math.cos(tilt) * 0.993, Math.sin(tilt) * 0.993, 0.12], edge: V3 = [Math.sin(tilt), -Math.cos(tilt), 0], at: V3 = [-0.05, 0.245 + low, 0.305];
      const on = (up: number, down: number, ahead: number): V3 => [at[0] + dir[0] * up + edge[0] * down, at[1] + dir[1] * up + edge[1] * down, at[2] + dir[2] * up + ahead];
      const fret = lerp(FRET.get(played(n).chord)!, FRET.get(played(n + 1).chord)!, ramp(u, 0.86, 1)) + gliding(n, x, (t) => ((t * 7) % 5) * 0.008);
      s.hand(0, ...on(fret, 0, -0.012), [0.55, -1, -0.15]).hand(1, ...on(-0.055, firm * Math.sin(x * TAU), 0.058 + 0.006 * (1 - Math.cos(x * TAU))), [-1, -0.30, -0.10]);
      s.prop('social_lute', 'trunk', at, { dir, edge });
      // now with an eye on the neck or on the strings, now far away with the thoughts, and mostly among the people
      const [which, k] = turns((n + u) / 2, seed, 5);
      s.gaze = 1 - k * (which < 4 ? 1 : 0);
      if (which === 0 || which === 1) { s.head[0]! += 0.26 * k; s.head[1]! += 0.55 * k; } else if (which === 2) { s.head[0]! += 0.46 * k; s.head[1]! -= 0.16 * k; } else if (which === 3) { s.head[0]! -= 0.24 * k; s.head[2]! += 0.16 * k; }
    },
    cues: quavers((e, q) => {
      const { chord, bar } = played(e.n), [x, y, z] = e.at(-0.05, 1, 0.35), note = (voice: string, n: number, loud: number) => e.audio.play(`note_${voice}_${n}`, x, y, z, loud);
      if (q % 4 === 0) note('guitar', chord[q / 4]!, 0.17); else if (q % 4 === 2) for (const n of chord.slice(2)) note('guitar', n, 0.06);
      if (bar[q]! >= 0) note('harp', bar[q]!, q % 4 ? 0.09 : 0.11);
    }),
  },
  // a long pipe. It goes up with the high notes and down with the low ones, and all of the body goes along
  flute: {
    round: BAR, clock: true, bare: true,
    pose(s, b) {
      const { u, n, seed, sit } = b, x = u * 8, high = (gliding(n, x, (t) => t) - 12) / 10, slow = Math.sin((n + u) * TAU * 0.25 + seed * 6), lifts = (way: number) => gliding(n, x, (t) => ((t * way) % 3) * 0.006);
      if (b.m.seat === 0) s.toward(sit, tailor);
      planted(s, b); groove(s, b, 1.1);
      s.gaze = 0; s.head[0]! += 0.16 - 0.13 * high; s.head[1]! += 0.16 * slow;
      s.trunk[0]! += 0.02 - 0.06 * high; s.trunk[1]! += 0.13 * slow;
      const at = add(face(s, ...MOUTH), [0, NECK, 0]), dir = face(s, 0, -0.80, 0.60), on = (i: 0 | 1, k: number, off: number) => { const o = face(s, out(i) * 0.022, 0, 0); return add(at, [dir[0] * k + o[0] * (1 + off * 60), dir[1] * k + o[1], dir[2] * k + o[2] - 0.012]); };
      s.hand(0, ...on(0, 0.17, lifts(5)), [0.95, -0.75, 0]).hand(1, ...on(1, 0.318, lifts(7)), [-0.95, -0.75, 0]);
      s.prop('social_pipe', 'trunk', at, { dir, edge: face(s, 1, 0, 0) });
      s.jaw = 0.03;
    },
    cues: quavers((e, q) => { const t = played(e.n).bar[q]!; if (t >= 0) e.audio.play(`note_flute_${t}`, ...e.at(0, 1.3, 0.4), q % 4 ? 0.12 : 0.15); }),
  },
  // in front of the belly, on a strap around the neck
  drum: {
    round: BAR, clock: true, bare: true,
    pose(s, b) {
      const { u, n, seed, sit } = b, x = (n + u) * 8, low = b.m.seat === 0 ? 0.03 * sit : 0, at: V3 = [0, 0.095 + low, 0.345], dir: V3 = [0, 0.975, 0.222];
      if (b.m.seat === 0) s.toward(sit, tailor);
      planted(s, b); groove(s, b, 1.25);
      s.trunk[0]! += 0.02;
      s.prop('social_drum', 'trunk', at, { dir }).prop('social_strap', 'trunk', [0, low, 0]);
      for (const i of BOTH) { // the right hand in the middle, the left one at the edge: up after every blow, and down again on the next
        const [v, apart] = between(x, (q) => drummed(q) === 'Dt'[1 - i]), up = (0.055 + 0.035 * Math.min(apart, 3)) * Math.sin(Math.PI * v ** 1.35), k = DRUM + 0.058 + up, z = i ? 0.01 : 0.045;
        s.hand(i, out(i) * (i ? 0.075 : 0.115) + out(i) * up * 0.25, at[1] + dir[1] * k - dir[2] * z, at[2] + dir[2] * k + dir[1] * z - up * 0.25, [out(i) * 1.1, -0.55, -0.35]);
      }
      const [which, k] = turns((n + u) / 2, seed, 4);
      if (which === 0) { s.gaze = 1 - k; s.head[0]! += 0.42 * k; } else if (which === 1) { s.gaze = 1 - k * 0.7; s.head[1]! += 0.5 * k * out(n & 2 ? 0 : 1); }
    },
    cues: quavers((e, q) => {
      const how = drummed(e.n * 8 + q), [x, y, z] = e.at(0, 1.1, 0.4);
      if (how === 'D') e.audio.play(`note_drum_${q ? 18 : 14}`, x, y, z, q ? 0.19 : 0.24); else if (how === 't') { e.audio.play('note_snare_18', x, y, z, 0.045); e.audio.play('note_drum_24', x, y, z, 0.05); }
    }),
  },
  // on the second and on the fourth beat, sometimes with the arms held out to whoever plays
  clap: {
    round: BAR, clock: true,
    pose(s, b) {
      const { u, n, seed, sit } = b, [v, apart] = between((n + u) * 4, clapped), open = (0.055 + 0.055 * apart) * Math.sin(Math.PI * v ** 1.7), [which, k] = turns((n + u) / 4, seed, 5, 0.07), forth = which === 0 ? k : 0, aside = which === 1 ? k * out(n & 4 ? 0 : 1) : 0;
      if (b.m.seat === 0) s.toward(sit, tailor);
      planted(s, b); groove(s, b, 1);
      s.trunk[1]! += 0.16 * aside; s.head[2]! += 0.06 * aside;
      for (const i of BOTH) { const o = out(i), lag = open * (i ? 1 : 0.8); s.hand(i, o * (0.060 + lag) + 0.09 * aside, 0.385 + 0.015 * i + 0.11 * forth + 0.06 * aside * o - 0.05 * lag, 0.335 + 0.075 * forth - 0.10 * lag, [o, -0.75, -0.25]); }
      s.trunk[0]! += 0.07 * forth; s.head[0]! -= 0.10 * forth; s.jaw = 0.05 + 0.12 * forth;
    },
    cues: [0, 1, 2, 3].map((k) => [k / 4, (e: Scene) => { if (clapped(e.n * 4 + k)) clapping(e); }] as const),
  },
  // one figure after the other, and everybody is at the same one. `far` is how far away a partner is who faces them; whoever has none makes do without
  dance: {
    round: BAR, clock: true, bare: true,
    pose(s, b) {
      const g = (b.n + b.u) * 4 + 0.5, f = Math.floor(g / LONG), p = g - f * LONG, two = b.far > 0.3, late = p - b.since / BEAT > 0.7, dip = 0.5 + 0.5 * Math.cos((p - 0.5) * TAU);
      s.twist = 0; s.trunk.fill(0); s.head.fill(0); s.hip.set([0, -0.02 - 0.022 * dip, 0]); s.jaw = 0.10 + 0.05 * dip;
      for (const i of BOTH) s.foot(i, { x: out(i) * 0.11, z: 0, turn: out(i) * 0.14 }).arm(i, 0.30, 0.16, 0.75);
      const d: Dancer = { p, flip: two || b.seed < 0.5 ? 1 : -1, two, half: two ? b.far / 2 : 0.22, k: spell(p, 0, 0.7, LONG - 0.7, LONG), dip };
      if (late) waits(s, b, d); else FIGURES[mod(f, FIGURES.length)]!(s, d);
    },
    cues: [0, 1, 2, 3].map((k) => [k / 4, (e: Scene) => {
      const q = mod(e.n * 4 + k, LONG), figure = mod(Math.floor(e.n / 4), FIGURES.length);
      if (figure === 1 && q % 8 > 3) { if (e.far > 0.3 || q % 8 < 7) clapping(e, 0.09); else if (dice(e.n, e.seed) < 0.3) e.audio.voice('settler', 'idle', ...e.at(0, 1.6, 0.2), 0.9 + 0.1 * e.seed); }
      else if (figure === 0 && q % 2) clapping(e, 0.09); else stamp(e, figure === 1 ? 0.10 : 0.05, figure === 1 ? 2 : 0);
    }] as const),
  },
  // with a whole arm, high up, and sometimes on tiptoe. It is the left one if there is something in the other hand
  wave: {
    round: 2.4,
    pose(s, b) {
      const { u, n, since, m, sit } = b, i = m.held || (m.thing && b.seed < 0.3) ? 0 : 1, o = out(i), a = Math.sin(since * TAU * 1.9), big = n % 2 ? spell(u, 0, 0.2, 0.8, 1) : 0, e = 0.22 + 0.42 * a, w = 0.64 + 0.30 * a;
      s.hand(i, o * lerp(0.47 + 0.246 * Math.sin(e), 0.275 + 0.475 * Math.sin(w), big), lerp(0.632 + 0.246 * Math.cos(e), 0.475 + 0.475 * Math.cos(w), big), 0.06, [o, -0.35 + 0.3 * big, 0]);
      s.trunk[2]! += o * (0.05 + 0.03 * big) + 0.012 * a; s.trunk[1]! += -o * 0.06; s.trunk[0]! += 0.03 - 0.05 * big; s.head[2]! -= o * 0.07 + 0.02 * a; s.head[0]! += 0.14 * arc(since, 0.35, 0.95) - 0.05 * big;
      s.jaw = 0.06 + 0.16 * arc(since, 0.1, 0.7) + 0.08 * big;
      for (const f of BOTH) s.shift(f, 0, 0, 0, 0.42 * big * stands(b));
      s.hip[1]! += 0.02 * big * (1 - sit);
    },
  },
  // down with one hand on the heart and the other one far out behind, or with both on the thighs. The first bow is the deepest
  bow: {
    round: 2.9,
    pose(s, b) {
      const { u, n, m, seed, sit } = b, k = spell(u, 0.05, 0.30, 0.52, 0.84) * (n ? 0.65 : 1) * (1 - 0.55 * sit), polite = !m.held && seed > 0.55;
      s.hip[1]! -= 0.02 * k; s.hip[2]! -= 0.13 * k * (1 - sit); s.trunk[0]! += 0.92 * k; s.gaze = 1 - k; s.head[0]! += 0.72 * k;
      s.toward(k, (o) => {
        if (polite) { for (const i of BOTH) o.hand(i, out(i) * 0.15, 0.045, 0.215, [out(i), -0.1, -0.5]); return; }
        o.hand(m.held ? 0 : 1, m.held ? 0.03 : -0.03, 0.315, 0.205, [m.held ? 0.9 : -0.9, -0.6, 0]);
        if (m.held) level(o, m.thing!, 0.92); else o.hand(0, 0.53, 0.50, -0.30 + 0.20 * sit, [0.5, -0.6, -0.8]);
      });
    },
  },
  // with folded hands and the head down; now and then the face goes up. Whoever does not sit on a bench for that goes down on both knees
  pray: {
    round: 9,
    pose(s, b) {
      const { u, n, t, seed, sit } = b, up = n % 2 ? spell(u, 0.55, 0.68, 0.84, 0.97) : 0, breath = Math.sin(t * 1.3 + seed * 6);
      if (b.m.seat === 0) s.toward(sit, (o) => { o.hip.set([0, 0.475 - HIPS, -0.02]); for (const i of BOTH) o.hang(i, out(i) * 0.12, 0.115, -0.30, 1.25, 0, [out(i) * 0.05, -0.2, 1]); });
      s.twist = 0; s.trunk[0] = 0.10 - 0.14 * up + 0.012 * breath; s.trunk[2] = 0; s.gaze = 0;
      s.head.set([0.46 - 0.86 * up + 0.02 * breath, 0, 0.03 * Math.sin(t * 0.4 + seed * 9)]);
      for (const i of BOTH) s.hand(i, out(i) * 0.057, 0.375 + 0.065 * up + 0.006 * breath + 0.008 * i, 0.255 + 0.015 * up, [out(i) * 1.1, -0.85, 0]);
      s.jaw = 0.02 + 0.05 * Math.max(0, Math.sin(t * 6.1 + seed * 8)) * Math.max(0, Math.sin(t * 0.9 + seed * 3)) * (1 - up);
    },
  },
  // at something far away, with all of the arm; then they look round whether the others see it too. What they look at is where it is
  point: {
    round: 3.6,
    pose(s, b) {
      const { u, n, m, seed, sit } = b, i = m.held ? 0 : 1, o = out(i), left = clamp(m.headYaw, -1.0, 1.0), down = clamp(m.headPitch, -0.7, 0.4), turned = spell(u, 0.46, 0.58, 0.80, 0.94), side = dice(n + 3, seed) < 0.5 ? 1 : -1, jab = arc(u, 0.02, 0.14) + arc(u, 0.16, 0.28) + 0.8 * arc(u, 0.60, 0.72);
      s.trunk[1]! += 0.45 * left + o * -0.16; s.trunk[0]! += 0.07 - 0.05 * turned; s.hip[2]! += 0.03 * (1 - sit); s.trunk[2]! -= o * 0.03;
      const d = towards(s, left, down - 0.04), far = 0.497 - 0.075 * jab;
      s.hand(i, o * SHOULDER[0] + d[0] * far, SHOULDER[1] + d[1] * far + 0.02 * jab, d[2] * far, [o * 0.5, -1, 0]);
      if (!m.held) { s.toward(turned, (q) => q.hand(0, 0.30, 0.27, 0.27, [0.6, -1, -0.4])); }
      s.gaze = 1 - turned; s.head[1]! += side * 0.95 * turned; s.head[0]! += 0.05 * turned + 0.04 * arc(u, 0.62, 0.74);
      s.jaw = 0.06 + 0.14 * turned * Math.max(0, Math.sin(u * 62)) + 0.10 * arc(u, 0, 0.2);
    },
  },
  // the head far back and both hands on the belly, and then bent over, with a slap on the thigh
  laugh: {
    round: 3.4,
    pose(s, b) {
      const { u, n, t, m, seed, sit } = b, ha = Math.sin(t * TAU * 4.3), low = dice(n, seed) < 0.68 ? spell(u, 0.40, 0.52, 0.80, 0.97) : 0, back = spell(u, 0, 0.10, 0.34, 0.46) + (low ? 0 : 0.8 * spell(u, 0.5, 0.6, 0.84, 1)), much = 0.4 + 0.6 * Math.max(back, low * 0.7), slap = arc(u, 0.545, 0.645) + arc(u, 0.655, 0.755);
      settled(s, b);
      s.trunk[0]! += (-0.20 * back + (0.58 - 0.18 * sit) * low) + 0.022 * ha * much; s.trunk[2]! += 0.05 * low; s.hip[1]! -= (0.07 * low + 0.006 * ha * much) * (1 - sit); s.hip[2]! += (0.03 * back - 0.08 * low) * (1 - sit);
      s.gaze = 0.5 * (1 - low); s.head[0]! += -0.44 * back + 0.50 * low + 0.035 * ha * much; s.head[2]! += 0.10 * Math.sin(t * 2.1 + seed * 7) * much;
      s.jaw = 0.10 + 0.20 * much + 0.14 * ha * much;
      if (!m.held) s.hand(1, -0.085, 0.165 + 0.010 * ha, 0.215, [-1, -0.45, -0.2]);
      s.hand(0, 0.075, 0.215 + 0.010 * ha, 0.215, [1, -0.45, -0.2]);
      const ground = m.seat === 0 ? sit : 0; // there the knee is where the thigh is otherwise
      s.toward(m.held ? 0 : low * (1 - ground), (o) => o.hand(1, -0.185 - 0.07 * slap, 0.045 + 0.20 * slap, 0.255 + 0.05 * slap, [-1, 0.2, -0.4]));
      s.toward(m.held ? 0 : low * ground, (o) => o.reach(1, -0.21, (crossed(b) ? 0.27 : 0.42) + 0.18 * slap, 0.29, [-1, 0.2, -0.4]));
    },
    cues: [[0.03, (e) => { if (dice(e.n, e.seed + 0.4) < 0.7) giggle(e); }], [0.648, (e) => slap(e)], [0.758, (e) => slap(e)]],
  },
  // to somebody who talks. Now this, now that: the arms find something to do for a while, and the head nods, tilts or shakes
  listen: {
    pose(s, b) {
      const { t, seed, m, sit } = b, ground = m.seat === 0 && sit > 0.5, all = LISTENS[sit < 0.5 ? 'stands' : ground ? 'ground' : 'sits'];
      settled(s, b);
      const [how, k] = turns(t / 5.6 + seed * 13, seed, all.length + 1, 0.11);
      if (!m.held) { if (all[how]) s.toward(k, (o) => all[how]!(o, b, 1 - k)); } else if (sit < 0.5) s.toward(how % 3 ? 0 : k, (o) => { if (how) akimbo(o, 0); else { o.hand(0, 0.03, 0.545, 0.240, [0.5, -1, 0.1]); o.head[2]! -= 0.07; } });
      // the head does something else every other second
      const [what, h] = turns(t / 1.9 + seed * 7, seed + 0.5, 9, 0.3), x = t / 1.9 + seed * 7, u = x - Math.floor(x);
      s.hip[0]! += 0.012 * Math.sin(t * 0.5 + seed * 9) * stands(b);
      switch (what) {
        case 0: case 1: s.head[0]! += 0.20 * arc(u, 0.15, 0.48) + 0.14 * arc(u, 0.50, 0.80); break; // yes, yes
        case 2: s.head[0]! += 0.24 * h; s.trunk[0]! += 0.03 * h; break; // a long one
        case 3: case 4: s.head[2]! += 0.22 * h * (what === 3 ? 1 : -1); break; // is that so
        case 5: s.head[1]! += 0.24 * Math.sin(u * TAU * 2) * h; break; // you do not say
        case 6: s.head[0]! -= 0.16 * h; s.trunk[0]! -= 0.04 * h; s.jaw = 0.12 * h; break; // oh
        default: s.head[0]! += 0.03 * Math.sin(t * 1.3 + seed * 5); s.head[1]! += 0.05 * Math.sin(t * 0.7 + seed * 3);
      }
    },
  },
  // holds up what there is to buy and turns it around; calls out, with a hand at the mouth; and beckons
  hawk: {
    round: 3.7,
    pose(s, b) {
      const { u, n, m, seed, t } = b, way = m.thing ? graspOf(m.thing).way : 'show', hang = way === 'hang', kind = n % 3, call = kind === 1 ? spell(u, 0.06, 0.24, 0.78, 0.97) : 0, beckon = kind === 2 ? spell(u, 0.04, 0.18, 0.80, 0.97) : 0, show = kind === 0 ? spell(u, 0.02, 0.2, 0.82, 0.98) : 0, pull = arc(u, 0.28, 0.50) + arc(u, 0.50, 0.72), a = kind === 0 ? TAU * ramp(u, 0.2, 0.84) : 0, look = Math.sin(t * 1.1 + seed * 8);
      planted(s, b);
      // beside the head, where everybody can see it, and a little closer to whoever looks at it
      const near = Math.max(show, beckon), at: V3 = [-0.405 + 0.125 * near, (hang ? 0.80 : way === 'both' ? 0.52 : 0.72) + 0.04 * call - 0.11 * near + 0.015 * Math.sin(t * 2.4), 0.285 + 0.105 * near];
      s.trunk[1]! += 0.10 + 0.10 * look * (1 - show); s.trunk[0]! += 0.03 - 0.07 * call + 0.05 * beckon; s.trunk[2]! += 0.03 * look;
      s.hand(1, ...at, [-0.9, -0.8, -0.1]).hold([0.03, 1, 0.10], [Math.cos(a) * 0.97, 0, Math.sin(a) * 0.97 + 0.02], way === 'both' ? [0, 0.205, 0.02] : [0, 0, 0]);
      if (!m.thing) s.hand(1, -0.33, 0.30, 0.34, [-0.5, -1, -0.3]);
      s.hand(0, 0.285, 0.285, 0.300, [0.6, -1, -0.4]);
      // the other hand shows what it is, calls, or waves people over
      s.toward(show, (o) => o.hand(0, 0.005 + 0.02 * Math.sin(t * 2.4), 0.455, 0.365, [0.8, -1, 0]));
      s.toward(call, (o) => o.hand(0, 0.155, 0.640, 0.245, [1, -0.5, 0]));
      s.toward(beckon, (o) => o.hand(0, 0.245 - 0.07 * pull, 0.475 - 0.05 * pull, 0.450 - 0.20 * pull, [0.6, -1, -0.1]));
      s.gaze = 1 - 0.8 * Math.max(show, call); s.head[1]! += -0.28 * show + 0.55 * look * call; s.head[0]! += 0.02 * show - 0.12 * call + 0.05 * pull * beckon; s.head[2]! += 0.06 * beckon;
      s.jaw = 0.05 + 0.12 * Math.max(0, Math.sin(t * 7.9 + seed * 5)) * (show + beckon) + 0.34 * call * Math.max(0, Math.sin(u * 30)) ** 0.5;
    },
    cues: [[0.27, (e) => { if (e.n % 3 === 1) e.audio.voice('settler', 'idle', ...e.at(0, 1.55, 0.3), 0.82 + 0.15 * e.seed); }]],
  },
  // three balls, or apples. They fall as fast as anything else does, and the eyes go up with the high ones
  juggle: {
    round: THROW * 12, bare: true,
    pose(s, b) {
      const { m } = b, x = (b.n + b.u) * 12 - 3, j = Math.floor(x), apples = m.thing === 'apple', size = apples ? 1.5 : 1.2, things = [0, 1, 2].map((i) => (apples ? 'fruit' : `social_ball_${i}`)), beat = Math.sin(x * Math.PI), goes = ramp(x, -2, 0);
      planted(s, b);
      s.hip[1]! -= 0.02 + 0.008 * Math.cos(x * TAU) * goes; s.hip[0]! += 0.012 * beat * goes; s.twist = 0; s.trunk.set([-0.03, 0, 0]); s.gaze = 0; s.head.set([-0.02, 0, 0]);
      for (const i of BOTH) { const last = i ? 0 : 1, y = mod(x - last, 2); s.hand(i, ...(x < last ? scoop(i, 2 - 0.5 * ramp(last - x, 0, 1.5)) : scoop(i, y)), [out(i) * 0.5, -0.9, -0.5]); }
      const over = (h: V3, k = 0): V3 => [h[0] + k, h[1] + 0.096, h[2] + 0.01];
      // who threw last: each ball is where its last throw has taken it. Before the first one all of them lie in the hands
      for (let k = Math.max(0, j - 5); k <= Math.max(j, 2); k++) {
        const h = thrown(k), i = (k % 2 ? 0 : 1) as 0 | 1, key = things[mod(owner(k), 3)]!;
        if (k > j) { s.prop(key, 'trunk', over(s.where(i), k === 2 ? out(1) * 0.11 * (1 - ramp(x, 0.2, 1.6)) : 0), { size }); continue; }
        if (k + h <= j) continue; // somebody has thrown it again since
        const to = (h % 2 ? 1 - i : i) as 0 | 1, d = x - k, f = flies(h);
        if (d >= f) { s.prop(key, 'trunk', over(s.where(to)), { size }); continue; }
        const a = over(scoop(i, 0)), c = over(scoop(to, h === 1 ? 1.45 : 2 - KEEPS)), v = d / f, high = (FALLS * (f * THROW) ** 2) / 8;
        s.prop(key, 'trunk', [lerp(a[0], c[0], v), lerp(a[1], c[1], v) + 4 * high * v * (1 - v), a[2] + (h > 3 ? 0.16 : 0.03) * Math.sin(v * Math.PI)], { dir: [0, Math.cos(d * 4), Math.sin(d * 4)], size });
        if (h > 2) s.head[0]! -= (h - 2.4) * 0.115 * Math.sin(v * Math.PI);
      }
      s.jaw = 0.05;
    },
    cues: Array.from({ length: 12 }, (_, k) => [k / 12, (e: Scene) => { const j = e.n * 12 + k - 3, h = j < 1 ? 2 : thrown(j); if (h !== 2) e.audio.play('fold', ...e.at(j % 2 ? 0.2 : -0.2, 1.0, 0.33), 0.05, h > 3 ? 1.5 : 1.8); }] as const),
  },
  // down into the knees, and up into the air with both arms
  cheer: {
    round: 1.45,
    pose(s, b) {
      const { u, n, seed, m, sit } = b, leaps = dice(n, seed) < 0.72 ? 1 - b.sit : 0, v = clamp((u - 0.26) / 0.36, 0, 1), up = 4 * v * (1 - v), low = spell(u, 0, 0.18, 0.22, 0.34) + 0.7 * spell(u, 0.60, 0.66, 0.68, 0.94), high = ramp(u, 0.14, 0.34) * (1 - ramp(u, 0.80, 1)), pump = leaps ? 0 : Math.sin(u * TAU * 2);
      settled(s, b);
      s.rise = 0.17 * up * leaps; s.hip[1]! -= 0.13 * low * leaps + 0.014 * (1 + pump) * (1 - sit); s.hip[2]! -= 0.05 * low * leaps; s.trunk[0]! += (0.20 * low - 0.10 * up) * leaps - 0.06 * sit; s.trunk[2]! += 0.05 * pump;
      for (const i of BOTH) { s.shift(i, 0, 0.07 * up * leaps * (i ? 1 : 0.6), (i ? -0.14 : 0.02) * up * leaps, 0.55 * up * leaps + 0.3 * spell(u, 0.2, 0.26, 0.26, 0.3) * leaps); if (i && m.held) continue; const o = out(i), y = 0.70 + 0.19 * (leaps ? high : 0.5 + 0.5 * pump * o); s.hand(i, o * (0.42 - 0.06 * y), y, 0.13 - 0.06 * high, [o, -0.35, -0.25]); }
      s.head[0]! -= 0.14 + 0.10 * up; s.jaw = 0.12 + 0.26 * high;
    },
    cues: [[0.30, (e) => { if (dice(e.n + 5, e.seed) < 0.22) e.audio.voice('settler', 'idle', ...e.at(0, 1.6, 0.2), 0.95 + 0.05 * e.seed); }], [0.625, (e) => { if (dice(e.n, e.seed) < 0.72) stamp(e, 0.07, 1); }]],
  },
};
function add(a: V3, b: V3): V3 { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function slap(e: Scene) { if (e.held || dice(e.n, e.seed) >= 0.68) return; const [x, y, z] = e.hand(1); e.audio.play('smack', x, y, z, 0.09, 1.25 + 0.2 * e.seed); }
/** Which of the three balls it is that is thrown there: follows it back to its first throw. */
function owner(k: number): number { while (k > 2) { let b = k - 1; while (b + thrown(b) !== k) b--; k = b; } return k; }
