import { BITES, PICTURES, ROW } from '../../../render/props/rest.ts';
import type { Act } from '../../acts.ts';
import type { Motion, V3 } from '../../flesh.ts';
import type { Beat, Clip, Scene } from '../clips.ts';
import { bent, carry, turn, vec } from '../limbs.ts';
import { folded } from '../people.ts';
import { HIPS, type Stance } from '../stance.ts';
import { arc, dice, keys, mid, path, ramp, spell } from '../timing.ts';

/** What people do who have nothing to do. */

const m1 = turn(), v1 = vec();
/** A place in the face, seen from between the feet: so far to the left, above the neck and in front of it, the way the head is held at the moment. Say first how trunk and head are. */
function face(s: Stance, m: Motion, x: number, y: number, z: number): V3 {
  bent(m1, s.trunk[0]!, s.trunk[1]!, s.trunk[2]!);
  const neck = carry(v1, m1, 0, 0.58, 0), at: V3 = [neck[0]! + s.hip[0]!, neck[1]! + HIPS + s.hip[1]!, neck[2]! + s.hip[2]!];
  bent(m1, s.head[0]! + m.headPitch * 0.9 * s.gaze, s.head[1]! + m.headYaw * s.gaze, s.head[2]!);
  const p = carry(v1, m1, x, y, z);
  return [at[0] + p[0]!, at[1] + p[1]!, at[2] + p[2]!];
}
/** A place seen from the hips, which turns with the trunk, seen from between the feet instead. */
function from(s: Stance, [x, y, z]: V3): V3 { const p = carry(v1, bent(m1, s.trunk[0]!, s.trunk[1]!, s.trunk[2]!), x, y, z); return [p[0]! + s.hip[0]!, p[1]! + HIPS + s.hip[1]!, p[2]! + s.hip[2]!]; }
/** So far from a place in a direction. */
const off = (a: V3, d: V3, k: number): V3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
/** A direction one metre long. */
const way = (x: number, y: number, z: number): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

/** Where somebody is who has some time: on their feet, on the ground, on a bench, or on a chair with a table in front. */
type Spot = 'feet' | 'ground' | 'seat' | 'table';
const spotOf = ({ sit, far, m }: Beat): Spot => (sit < 0.5 ? 'feet' : !m.seat ? 'ground' : far > 0.5 ? 'table' : 'seat');
/** How high a table is, and its edge in front of whoever sits at it. */
const TABLE = 0.8125, RIM = 0.50;
/** Where both hands are while nothing happens: the right one has something in it. */
function ready(s: Stance, at: Spot) {
  switch (at) {
    case 'feet': s.trunk[0]! += 0.03; s.hand(1, -0.125, 0.265, 0.305, [-0.7, -0.8, -0.3]).hand(0, 0.045, 0.195, 0.270, [0.8, -0.7, -0.4]); break;
    case 'ground': s.trunk[0]! += 0.10; s.reach(1, -0.155, 0.545, 0.275, [-0.9, -0.4, -0.3]); break;
    case 'seat': s.hand(1, -0.135, 0.245, 0.315, [-0.8, -0.7, -0.4]); break;
    case 'table': s.trunk[0]! += 0.13; s.reach(1, -0.155, TABLE + 0.085, RIM + 0.02, [-0.9, -0.5, -0.2]).reach(0, 0.175, TABLE + 0.066, RIM + 0.01, [0.9, -0.5, -0.2]); break;
  }
}
/** What belongs to a meal and stands around there: a cloth on the grass with everything on it, or a mug on the table. */
function laid(s: Stance, at: Spot, far: number, drinks: boolean) {
  if ((at === 'ground' || at === 'feet') && far > 0.5) s.prop('rest_cloth', 'ground', [0, 0, far]);
  if (at !== 'table') return;
  if (drinks) s.prop('rest_bread_1', 'ground', [0.16, TABLE + 0.044, 0.60], { dir: [1, 0, 0.25], edge: [0, 0, 1] }); else s.prop('rest_mug', 'ground', [-0.33, TABLE, 0.60], { edge: [0.8, 0, -0.6], size: MUG });
}

/** Where one gets along a line of places after so many metres, and which way it goes there. */
function along(places: readonly V3[], far: number): [V3, V3] {
  for (let i = 1; ; i++) {
    const a = places[i - 1]!, b = places[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (far <= l || i === places.length - 1) return [mid(a, b, l ? far / l : 0), way(b[0] - a[0], b[1] - a[1], b[2] - a[2])];
    far -= l;
  }
}

/** Seconds for one bite, as many of them as something lasts before they get themselves another one, and how large it all is. */
const BITE = 5.4, LASTS = 4, LARGE = 1.2;
/** What one does with a mouth full, besides looking around. */
function chews(s: Stance, t: number, k: number) { s.jaw += (0.05 - 0.05 * Math.cos(t * 9.5)) * k; s.head[1]! += 0.022 * Math.sin(t * 4.75) * k; s.head[2]! += 0.018 * Math.sin(t * 4.75 + 0.8) * k; }

const stewed = (held: string | null) => !!held && (held.endsWith('stew') || held === 'bowl'), foodOf = (held: string | null) => (held && held in BITES ? held : 'bread') as keyof typeof BITES;
/** Something one can bite off. */
function munch(s: Stance, b: Beat, what: keyof typeof BITES, at: Spot) {
  const { u, n, t, seed, m } = b, i = n % (LASTS + 1), fresh = i === LASTS, k = fresh ? 0 : spell(u, 0, 0.13, 0.185, 0.33), had = fresh ? 0 : u > 0.15 ? i + 1 : i, mood = dice(n, seed + 0.11), tops = BITES[what];
  ready(s, at);
  const looks = spell(u, 0.34, 0.44, 0.72, 0.84);
  s.gaze = 1 - 0.8 * looks; s.head[1]! += (dice(n, seed) - 0.5) * 1.3 * looks; s.head[0]! += 0.10 * (1 - looks);
  let dir = way(0.14, 0.95, 0.10);
  if (!fresh) { // up to the mouth, and a tug
    const tug = arc(u, 0.145, 0.235), to = way(0.30, 0.66, -0.69);
    s.toward(k, (o) => { o.trunk[0]! += 0.05 - 0.04 * tug; o.gaze = 0; o.head.set([0.13 - 0.16 * tug, 0.02 + 0.07 * tug, 0]); o.reach(1, ...off(face(o, m, 0.004, 0.066, 0.205 + 0.03 * tug), to, -tops[i]! * 0.01 * LARGE), [-0.8, -0.9, -0.1]); if (at === 'feet') o.hand(0, 0.03, 0.315, 0.315, [0.9, -0.7, -0.2]); });
    dir = mid(dir, to, k) as V3;
    if (mood < 0.22) { const v = spell(u, 0.40, 0.52, 0.70, 0.82); s.toward(v, (o) => { o.gaze = 0; o.head.set([0.30 + 0.05 * Math.sin(t * 5), -0.10, 0.10]); o.hand(1, -0.07, 0.385, 0.375, [-0.8, -0.8, -0.2]); }); dir = mid(dir, way(0.5, 0.85, 0.15), v); } // looks at it: that is good
    else if (mood < 0.45) s.toward(spell(u, 0.46, 0.56, 0.74, 0.84), (o) => { const w = (u - 0.50) * 24; o.gaze = 0; o.head.set([0.42, 0.05, 0]); o.hand(0, 0.065 - 0.02 * Math.cos(w), 0.28 + 0.11 * Math.cos(w), 0.222 + 0.045 * Math.max(0, -Math.sin(w)), [0.9, -0.5, 0.1]); }); // crumbs on the clothes
    else if (mood < 0.62) s.head[0]! += 0.07 * Math.sin(t * 6.5) * spell(u, 0.40, 0.46, 0.60, 0.66);
    s.jaw = 0.02 + 0.46 * spell(u, 0.06, 0.135, 0.140, 0.158); chews(s, t, spell(u, 0.20, 0.24, 0.70, 0.80)); s.head[0]! += 0.06 * arc(u, 0.82, 0.90);
  } else { // rubs the hands, and gets out another one
    const shares = at === 'ground' && merry(b.far), from: V3 = at === 'table' ? [-0.20, TABLE + 0.085, 0.58] : shares ? [-0.16, 0.44, 0.70] : at === 'ground' ? [-0.36, 0.16, 0.20] : at === 'seat' ? [-0.31, HIPS + s.hip[1]! + 0.06, 0.10] : [-0.27, 0.80, 0.08], v = spell(u, 0.46, 0.62, 0.68, 0.86), y = at === 'ground' ? 0.45 : at === 'table' ? 0.33 : 0.235, w = Math.sin(t * 11);
    s.toward(spell(u, 0.02, 0.10, 0.36, 0.46), (o) => { o.gaze = 0.2; o.head[0] = 0.22; o.hand(0, 0.068, y + 0.016 * w, 0.325 + 0.022 * w, [0.9, -0.7, -0.3]).hand(1, -0.068, y - 0.016 * w, 0.325 - 0.022 * w, [-0.9, -0.7, -0.3]); });
    s.toward(v, (o) => { o.gaze = 0; if (shares) o.trunk[0]! += 0.52; else if (at === 'ground') { o.trunk[0]! += 0.12; o.trunk[2]! += 0.14; } else if (at === 'table') o.trunk[0]! += 0.12; o.trunk[1]! += shares ? 0.20 : -0.16; o.head.set(shares ? [0.50, -0.14, 0] : [0.42, -0.48, 0]); o.reach(1, ...from, [-0.9, 0, -0.6]); });
    chews(s, t, 0.5 * spell(u, 0, 0.02, 0.22, 0.30));
  }
  if (fresh ? u > 0.65 : had < LASTS) s.prop(`rest_${what}_${fresh ? 0 : had}`, 'right', [0, 0, 0], { dir, edge: [1, 0, 0.1], size: LARGE });
}
/** How large the bowl is, and the spoon. */
const BOWL = 1.25, SPOON = 1.2;
/** With a spoon out of a bowl. */
function spoons(s: Stance, b: Beat, at: Spot) {
  const { u, n, t, seed, m } = b, blows = spell(u, 0.20, 0.25, 0.32, 0.36) * (n % 2 ? 1 : 0.25), k = spell(u, 0.10, 0.38, 0.46, 0.62), look = spell(u, 0.60, 0.68, 0.84, 0.94), low = at === 'ground' ? 0.43 : at === 'table' ? 0.34 : 0.245;
  ready(s, at);
  s.trunk[0]! += 0.05 + 0.04 * k; s.gaze = look; s.head.set([0.30 - 0.22 * look - 0.06 * k, 0.12 * (1 - k) + (dice(n, seed) - 0.5) * look, 0]);
  s.hand(0, 0.085, low + 0.05 * k, 0.300, [0.9, -0.8, -0.3]);
  const [hx, hy, hz] = s.where(0), stir = 0.022 * (1 - ramp(u, 0.08, 0.16)) * ramp(u, 0.62, 0.72) + 0.022 * (1 - ramp(u, 0.08, 0.14)), cup: V3 = [hx - 0.02 + stir * Math.cos(t * 6), hy + 0.150, hz + 0.025 + stir * Math.sin(t * 6)];
  // from the bowl to the lips, always the right way up
  const dip = way(0.50, -0.80, 0.22), level = way(0.74, 0.02, -0.67), q = ramp(u, 0.08, 0.30) * (1 - ramp(u, 0.50, 0.64)), dir = way(...mid(dip, level, q)), c = Math.cos(s.trunk[0]!), d = Math.sin(s.trunk[0]!), y0 = HIPS + s.hip[1]!, low3: V3 = [cup[0] + s.hip[0]!, y0 + cup[1] * c - cup[2] * d, cup[1] * d + cup[2] * c + s.hip[2]!];
  const lips = face(s, m, 0.01, 0.068, 0.205 + 0.10 * (1 - ramp(u, 0.34, 0.40)) * ramp(u, 0.1, 0.3) + 0.10 * ramp(u, 0.45, 0.52)), tip = mid(low3, lips, k);
  s.reach(1, ...off(tip, dir, -0.172 * SPOON), [-0.9, -0.6, -0.2]);
  s.jaw = 0.02 + 0.34 * spell(u, 0.33, 0.385, 0.405, 0.425) + 0.10 * blows; s.head[0]! += 0.05 * blows; chews(s, t, 0.8 * spell(u, 0.46, 0.50, 0.78, 0.86));
  s.prop('rest_bowl', 'left', [-0.02, -0.005, 0.025], { size: BOWL }).prop(u > 0.07 && u < 0.41 ? 'rest_spoon_full' : 'rest_spoon', 'right', [0, 0, 0], { dir, edge: [-dir[2], 0, dir[0]].map((x) => -x) as V3, size: SPOON });
}

/** Seconds from one draught to the next, and every so many of them they drink to somebody. */
const DRAUGHT = 7.4, TOASTS = 4;
/** How large a mug is. They have it in the right hand, by its handle. */
const MUG = 1.25, mug = (s: Stance, dir: V3) => s.prop('rest_mug', 'right', off([0.130, 0, 0.012], dir, -0.064 * MUG), { dir, size: MUG });
/** So many seconds does an evening in company take until it begins all over again: first they raise their mugs and drink, all at once, then each of them drinks when they feel like it, and from then until then they laugh about something. */
const MERRY = 30, JOKE = [24.4, 25.1, 27.7, 28.9] as const;
/** Whoever drinks in company has a quarter of a metre more than what there is in front of them, see errands/rest.ts. */
const merry = (far: number) => far % 1 > 0.1;
/** How far they are with a draught, whether they drink to somebody first, how much they laugh, until they are doubled up with it, and how much they talk instead of all that. In company it goes by the clock that is the same for everybody. */
function sip({ u, n, m, seed, far }: Beat): { u: number; n: number; toast: boolean; laughs: number; doubled: number; talks: number } {
  const talks = Math.min(1, m.beg);
  if (!merry(far)) return { u, n, toast: n % TOASTS === 0, laughs: 0, doubled: 0, talks };
  const t = m.time - seed * 100 - 0.4 * dice(2, seed), i = Math.floor(t / MERRY), v = t - i * MERRY, own = DRAUGHT + 0.5 + dice(i, seed + 0.2) * 8.6, with_ = v < DRAUGHT;
  return { u: Math.min(1, Math.max(0, (with_ ? v : v - own) / DRAUGHT)), n: i * 2 + (with_ ? 0 : 1), toast: with_, laughs: spell(v, ...JOKE), doubled: spell(v, JOKE[1] + 1.0, JOKE[1] + 1.6, JOKE[2] - 0.2, JOKE[3] - 0.2), talks };
}
/** The moment in the round of whoever drinks at which that much of a draught is over. Nobody hears anything of it while they talk. */
const gulp = (q: number) => (b: Beat): number => { const { u, talks } = sip(b), late = u - q; return late >= 0 && late < 0.05 && talks < 0.3 ? Math.max(0, b.u - late) : Math.min(0.99999, b.u + 1e-6); };
/** What the left hand says while the right one has the mug, and what the mug says. */
function chats(s: Stance, t: number, seed: number, k: number) {
  const slot = t / 1.9 + seed * 7, n = Math.floor(slot), u = slot - n, w = k * spell(u, 0.02, 0.26, 0.72, 0.98), what = Math.floor(dice(n, seed) * 7), beat = Math.sin(t * 10);
  if (w < 0.005) return;
  s.toward(w, (o) => {
    if (what < 2) { o.hand(0, 0.27, 0.285 + 0.02 * beat, 0.350, [0.5, -1, -0.4]); o.trunk[1]! += 0.07; } // an open hand
    else if (what === 2) { o.hand(0, 0.235, 0.53 + 0.02 * beat, 0.285, [0.5, -1, 0]); o.head[0]! -= 0.05; } // mark my words
    else if (what === 3) { o.hand(0, 0.43, 0.38, 0.215, [0.3, -1, -0.5]); o.head[2]! += 0.16; } // who knows
    else if (what === 4) { o.hand(1, -0.205, 0.415 + 0.02 * beat, 0.370, [-0.8, -0.8, -0.1]); o.trunk[0]! += 0.05; } // the mug agrees
    else if (what === 5) o.hand(0, 0.055, 0.345, 0.225, [0.9, -0.7, 0.1]); // on the heart
  });
}

/** Seconds for one stitch, how many of them belong together before something else happens, and how many metres the scarf is at first and gets longer with each of them. */
const STITCH = 1.5, SOME = 14, SHORT = 0.10, MORE = 0.011, STRIP = ROW * 0.01;
function knits(s: Stance, b: Beat) {
  const { u, n, t, seed } = b, at = spotOf(b), c = Math.floor(dice(4, seed) * 4), U = ((n % SOME) + u) / SOME, pulls = spell(U, 0.455, 0.475, 0.53, 0.56), shows = spell(U, 0.80, 0.845, 0.93, 0.975), k = 1 - Math.max(pulls, shows), up = spell(U, 0.28, 0.32, 0.40, 0.44), counts = spell(U, 0.60, 0.62, 0.72, 0.74);
  const high = at === 'ground' ? 0.455 : at === 'feet' ? 0.30 : 0.305, z = at === 'ground' ? 0.335 : 0.345, a = u * Math.PI * 2, poke = (0.5 - 0.5 * Math.cos(a)) * k, loop = Math.sin(a) * k;
  s.trunk[0]! += 0.06; s.gaze = 0.9 * up; s.head.set([0.44 - 0.36 * up + 0.012 * loop, (0.5 - dice(Math.floor(n / SOME), seed)) * 0.9 * up, 0.05]); s.jaw += 0.07 * counts * (0.5 - 0.5 * Math.cos(a * 2));
  s.hand(0, 0.170 + 0.008 * loop, high + 0.006 * poke, z, [0.9, -0.75, -0.3]).hand(1, -0.205 + 0.048 * poke, high - 0.014 + 0.022 * loop, z - 0.012 + 0.014 * poke, [-0.9, -0.75, -0.3]);
  let left = way(-0.94, 0.13 + 0.03 * poke, 0.24), right = way(0.88, 0.36 - 0.20 * poke, 0.22 + 0.22 * loop);
  const clew: V3 = at === 'table' ? [-0.30, 0.055, 0.30] : [-0.40, 0.055, 0.36];
  s.toward(pulls, (o) => { const w = ((U - 0.455) * SOME) % 0.6 / 0.6, h = spell(w, 0, 0.55, 0.62, 1); o.trunk[2]! += 0.05; o.head.set([0.36, -0.42, 0]); o.hand(1, -0.30, 0.20 + 0.26 * h, 0.27 - 0.02 * h, [-0.9, -0.4, -0.5]); });
  right = way(...mid(right, [-0.2, 0.85, 0.35], pulls));
  s.toward(shows, (o) => { o.trunk[0]! -= 0.10; o.gaze = 0; o.head.set([0.10 + 0.05 * Math.sin(t * 3), 0.05, 0.16 * Math.sin(t * 1.3)]); o.hand(0, 0.175, 0.54, 0.395, [0.9, -0.7, 0]).hand(1, -0.175, 0.54, 0.395, [-0.9, -0.7, 0]); });
  left = way(...mid(left, [-1, 0, 0.02], shows)); right = way(...mid(right, [-0.45, 0.85, 0.25], shows));
  s.prop('rest_needle', 'left', [0, 0, 0], { dir: left, edge: [0, 0, 1] }).prop('rest_needle', 'right', [0, 0, 0], { dir: right, edge: [0, 0, 1] });
  // the scarf: over the knees and down to the ground, where it goes on
  const top = off(from(s, s.where(0)), left, 0.155), y = HIPS + s.hip[1]! + 0.125, x = top[0], flat = 0.022;
  const line: V3[] = at === 'seat' || at === 'table' ? [top, [x, y, Math.max(top[2], 0.43)], [x, y - 0.012, 0.535], [x, y - 0.07, 0.575], [x, flat, 0.565], [x + 0.03, flat, 0.95]] : [top, [x, flat, top[2] + 0.02], [x + 0.03, flat, top[2] + 0.6]];
  const hangs = way(-left[0] * left[1], 1 - left[1] * left[1], -left[2] * left[1]), long = Math.min(SHORT + MORE * (n + u), 1.05);
  s.prop(`rest_loops_${c}`, 'left', off([0, 0, 0], left, 0.155), { dir: hangs, edge: left });
  for (let j = 0, far = long - STRIP / 2; far > 0; j++, far -= STRIP) { const [p, d] = along(line, far); s.prop(`rest_knit_${c}_${j % 6 === 2 || j % 6 === 4 ? 1 : 0}`, 'ground', p, { dir: [-d[0], -d[1], -d[2]], edge: left, moves: shows > 0.01 && shows < 0.99 }); }
  // the wool comes from there, in jerks
  const turns = (n + ramp(u, 0.50, 0.80)) * 0.55 + pulls * 2, hop = 0.016 * arc(u, 0.50, 0.72) * k + 0.03 * pulls * Math.abs(Math.sin(t * 9)), e = 0.03 * Math.sin(turns * 0.7), ball: V3 = [clew[0] + e, clew[1] + hop, clew[2] + 0.02 * Math.cos(turns * 0.9)];
  s.prop(`rest_clew_${c}`, 'ground', ball, { dir: [0.2, Math.cos(turns), Math.sin(turns)], edge: [1, 0, 0.15], moves: true, size: 1.1 });
  s.cord([ball[0], ball[1] + 0.05, ball[2]], 'right', 1.10 - 0.07 * pulls, false, off([0, 0.02, 0.05], right, 0.03));
}

// ------------------------------------------------------------------ a game

/** Seconds somebody has for a move, how large a square of the board is, and how high the board. */
const MOVE = 6.2, SQUARE = 0.062, BOARD = 0.024;
/** A whole game on six by six squares, from where to where, first one of them and then the other. Nobody has to reach further than the fourth row. After that they laugh about it, and put the men back, one after the other. */
const GAME = 'bg qj gl se 7l xq 07 qg 9n vq 29 je 9j oe 7l qg 4b zs bl se'.split(' ').map((q) => [parseInt(q[0]!, 36), parseInt(q[1]!, 36)] as const), LAUGH = GAME.length, BACK = 2, ROUNDS = LAUGH + 1 + BACK;
/** Where somebody's man is: on a square of the board, or the so many-th in the row of those that were taken. */
interface Man { side: 0 | 1; home: number; at: number; out: number }
/** How the men stand before each move, which of them moves, and which one is taken, -1 if none is. */
const MOVES: { men: Man[]; who: number; took: number }[] = [];
{
  let men: Man[] = [0, 2, 4, 7, 9, 11, 24, 26, 28, 31, 33, 35].map((at) => ({ side: at < 18 ? 0 : 1, home: at, at, out: -1 }));
  const lost = [0, 0];
  for (const [from, to] of [...GAME, [-1, -1]] as const) {
    const on = (at: number) => men.findIndex((m) => m.out < 0 && m.at === at), who = on(from), took = Math.abs(to - from) > 8 ? on((from + to) / 2) : -1;
    MOVES.push({ men, who, took });
    men = men.map((m, i) => (i === who ? { ...m, at: to } : i === took ? { ...m, out: lost[m.side]!++ } : m));
  }
}
/** Where a square is for somebody who sits on this side, and where the men lie that one of them has taken: on the right of whoever did that. The board is `far` metres away from both. */
const square = (i: number, side: number, far: number): V3 => { const k = side ? 35 - i : i; return [(2.5 - (k % 6)) * SQUARE, 0, far + (Math.floor(k / 6) - 2.5) * SQUARE]; };
const taken = (i: number, mine: boolean, far: number): V3 => (mine ? [-0.27, -BOARD, far + (i - 2) * 0.057] : [0.27, -BOARD, far - (i - 2) * 0.057]);
/** How high above a man the hand is that has it between its fingers, and how far behind it. */
const GRIP = 0.100, SHY = 0.030, above = ([x, y, z]: V3, high = 0): V3 => [x, y + GRIP + high, z - SHY];
/** When the fingers close around the man that moves and let go of it again, and the same for the one that is taken. */
const HOLDS = [0.515, 0.665, 0.765, 0.895] as const;
/** Where the right hand is during a move, seen by whoever makes it, above the board: first over another man, which turns out to be the wrong one. */
function moving(n: number, u: number, far: number): V3 {
  const side = n % 2, { men, who, took } = MOVES[n]!, [a, c] = GAME[n]!, from = above(square(a, side, far)), to = above(square(c, side, far)), rest = men.filter((m, i) => m.side === side && m.out < 0 && i !== who), wrong = rest.length ? above(square(rest[(n * 5) % rest.length]!.at, side, far), 0.05) : above(from, 0.05), up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];
  const first: [number, V3][] = [[0.33, wrong], [0.41, up(wrong, -0.02)], [0.47, up(from, 0.06)], [0.50, from], [0.53, from], [0.59, up(mid(from, to, 0.5), took < 0 ? 0.05 : 0.10)], [0.65, to], [0.68, to]];
  if (took < 0) first.push([0.74, up(to, 0.07)]); else { const over = above(square(men[took]!.at, side, far)), by = above(taken(MOVES[n + 1]!.men[took]!.out, true, far)); first.push([0.715, up(mid(to, over, 0.5), 0.07)], [0.755, over], [0.78, over], [0.83, up(mid(over, by, 0.5), 0.10)], [0.88, by], [0.905, by]); }
  return path(u, ...first.map(([t, p]) => [t, ...p] as const));
}
/** When the men go back to where they were: from when to when a hand is at work on the one that is the so many-th. The last one is still on the board, and the right hand sees to it. */
const turnOf = (out: number): [number, number] => (out < 0 ? [0.05, 0.22] : [0.17 + out * 0.155, 0.17 + (out + 1) * 0.155]);
function returning(w: number, left: boolean, side: number, far: number): V3 {
  const mine = MOVES[LAUGH]!.men.filter((m) => m.side === side && (m.out >= 0) === left).sort((a, b) => a.out - b.out), at: (readonly [number, number, number, number])[] = [];
  for (const m of mine) { const [a, b] = turnOf(m.out), l = b - a, p = above(m.out < 0 ? square(m.at, side, far) : taken(m.out, false, far)), q = above(square(m.home, side, far)); at.push([a + l * 0.06, p[0], p[1] + 0.06, p[2]], [a + l * 0.20, ...p], [a + l * 0.28, ...p], [a + l * 0.50, (p[0] + q[0]) / 2, p[1] + 0.09, (p[2] + q[2]) / 2], [a + l * 0.72, ...q], [a + l * 0.80, ...q]); }
  return path(w, ...at);
}
/** Draws the board with all the men for both of them, seen from the side of those who begin. `top`: how high the thing is it lies on. */
function board(s: Stance, n: number, u: number, far: number, top: number) {
  s.prop('rest_board', 'ground', [0, top, far]);
  const y = top + BOARD, seen = ([x, h, z]: V3, side: number): V3 => (side ? [-x, h, 2 * far - z] : [x, h, z]), fist = (p: V3): V3 => [p[0], p[1] - GRIP, p[2] + SHY], k = Math.min(n, LAUGH), { men, who, took } = MOVES[k]!;
  men.forEach((m, i) => {
    const on = m.out < 0 ? square(m.at, 0, far) : taken(m.out, m.side === 1, far);
    let at = on, held = false;
    if (n > LAUGH) { const [a, b] = turnOf(m.out), w = n - LAUGH - 1 - m.side + u, v = (w - a) / (b - a); held = v > 0.24 && v < 0.76; at = held ? seen(fist(returning(w, m.out >= 0, m.side, far)), m.side) : v >= 0.76 ? square(m.home, 0, far) : on; }
    else if (i === who) { held = u > HOLDS[0] && u < HOLDS[1]; at = held ? seen(fist(moving(n, u, far)), m.side) : u >= HOLDS[1] ? square(GAME[n]![1], 0, far) : on; }
    else if (i === took) { held = u > HOLDS[2] && u < HOLDS[3]; at = held ? seen(fist(moving(n, u, far)), 1 - m.side) : u >= HOLDS[3] ? taken(MOVES[n + 1]!.men[i]!.out, m.side === 1, far) : on; }
    s.prop(`rest_man_${m.side}`, 'ground', [at[0], y + at[1], at[2]], { moves: held });
  });
}
/** The right hand over the board, and the back bent as far as it takes. */
function over(s: Stance, [x, y, z]: V3, top: number, far: number, i: 0 | 1 = 1) {
  const q = i ? -x : x, near = z - far + 0.19;
  s.trunk.set([(top > 0.7 ? 0.64 : 0.54) + 0.85 * near, (i ? 1 : -1) * (0.16 + 1.0 * Math.max(0, 0.10 - q)), 0]);
  s.reach(i, x, top + BOARD + y, z, [(i ? -1 : 1) * 0.9, -0.15, -0.5]);
}
/** One arm in front of the belly, the elbow of the other one on it, and the chin in that hand. */
function ponders(s: Stance, m: Motion, i: 0 | 1 = 1) {
  const o = i ? -1 : 1;
  s.gaze *= 0.3;
  s.hand((1 - i) as 0 | 1, o * 0.065, 0.225, 0.245, [-o * 0.9, -0.7, -0.1]).reach(i, ...face(s, m, o * 0.035, -0.072, 0.150), [o * 0.35, -1, 0.1]);
}
function plays(s: Stance, b: Beat) {
  const { u, t, seed, m } = b, n = b.n % ROUNDS, mine = b.far > 0.5, side = mine ? 0 : 1, stool = (m.seat ?? 0) < 0.45, far = stool ? 0.84 : 0.975, top = stool ? 0.588 : TABLE, y = HIPS + s.hip[1]!, both = [0, 1] as const, o = (i: number) => (i ? -1 : 1);
  if (stool) { s.prop('rest_stool', 'ground', [0, (m.seat ?? 0.42) - 0.42, 0.05]); for (const i of both) s.foot(i, { x: o(i) * 0.20, z: 0.27, pitch: 0.35, turn: o(i) * 0.35, knee: [o(i) * 0.45, 1, 0.8], firm: 0 }); } else s.hip[2]! += 0.07;
  if (mine) { if (stool) s.prop('rest_crate', 'ground', [0, 0, far]); board(s, n, u, far, top); }
  const z = s.hip[2]!, chin = (q: Stance) => { q.trunk.set([0.60, 0, 0]); q.head.set([0.60, -0.10, 0.10]); q.reach(0, ...face(q, m, 0.03, -0.070, 0.135), [0.25, -1, 0.15]); };
  // how they sit there while nothing happens: with the hands on the knees, and far enough back to leave room for the other one's head
  s.trunk.set([0.15, 0, 0]); s.gaze = 0; s.head.set([0.52, 0.05 * Math.sin(t * 0.9 + seed * 9), 0]);
  for (const i of both) s.reach(i, o(i) * 0.175, y + 0.160, z + 0.27, [o(i) * 0.9, 0.1, -0.5]);
  const reward = n > 0 && n <= LAUGH && (n - 1) % 2 === side && MOVES[n - 1]!.took >= 0 ? spell(u, 0.02, 0.07, 0.22, 0.28) : 0;
  if (n < LAUGH && n % 2 === side) { // whose move is it
    const at = moving(n, u, far), took = MOVES[n]!.took >= 0;
    s.toward(spell(u, 0.02, 0.09, 0.20, 0.30), (q) => { chin(q); q.head[1]! += 0.16 * Math.sin(u * 30); });
    s.toward(spell(u, 0.24, 0.34, took ? 0.92 : 0.76, took ? 0.995 : 0.90), (q) => { over(q, at, top, far); q.head.set([0.74, 0, 0]); });
  } else if (n < LAUGH) { // and who has to wait for it
    const at = moving(n, u, far), look = spell(u, 0.30, 0.38, 0.72, 0.84), lost = MOVES[n]!.took >= 0 ? spell(u, 0.76, 0.82, 0.92, 0.99) : 0, mood = dice(n, seed);
    s.toward(reward, (q) => { q.trunk.set([0.12, 0, 0]); q.head.set([0.34, 0, 0.10]); q.jaw = 0.12; const w = Math.sin(t * 12); q.hand(0, 0.068, 0.265 + 0.016 * w, 0.30 + 0.02 * w, [0.9, -0.7, -0.3]).hand(1, -0.068, 0.265 - 0.016 * w, 0.30 - 0.02 * w, [-0.9, -0.7, -0.3]); });
    if (mood < 0.45) s.toward(spell(u, 0.28, 0.38, 0.66, 0.76), (q) => { q.trunk[0] = 0.10; ponders(q, m); q.head.set([0.46, 0, 0.06]); });
    else if (mood < 0.75) { const k = spell(u, 0.28, 0.40, 0.64, 0.76); s.toward(k, (q) => { q.trunk.set([0.10, 0, 0]); q.head.set([0.50, 0, 0]); folded(q); }); s.nudge(0, 0, -0.03 * Math.sin(Math.PI * k), 0.10 * Math.sin(Math.PI * k)); }
    s.head[1]! += -0.9 * at[0] * look; s.head[0]! -= 0.10 * look;
    s.toward(lost, (q) => { q.trunk.set([0.14, 0, 0]); q.head.set([0.36, 0.24 * Math.sin(u * 95), 0]); q.reach(0, ...face(q, m, 0.06, 0.27, 0.235), [1, -0.2, 0.3]); });
  } else if (n === LAUGH) { // that was a good one
    const k = spell(u, 0.04, 0.12, 0.84, 0.97), ha = Math.abs(Math.sin(t * 8.5)), slap = spell(u, 0.20, 0.26, 0.56, 0.62) * Math.abs(Math.sin(u * 42));
    s.toward(k, (q) => { q.trunk.set([-0.10 + 0.05 * ha, 0, 0.03]); q.head.set([-0.16 + 0.10 * ha, side ? -0.05 : 0.10, 0.06]); q.jaw = 0.18 + 0.22 * ha; q.hand(0, 0.085, 0.175, 0.215, [0.9, -0.5, -0.2]).reach(1, -0.175, y + 0.165 + 0.17 * slap, z + 0.27, [-0.9, 0.1, -0.5]); });
  } else { // back to where they were
    const own = n - LAUGH - 1 === side, r = own ? spell(u, 0.01, 0.06, 0.18, 0.25) : 0, l = own ? spell(u, 0.13, 0.20, 0.94, 0.995) : 0;
    s.toward(l, (q) => { over(q, returning(u, true, side, far), top, far, 0); q.head.set([0.72, 0.1, 0]); });
    s.toward(r, (q) => { const c = q.where(0); over(q, returning(u, false, side, far), top, far); if (l > 0) q.hand(0, ...c); q.head.set([0.72, 0, 0]); });
    s.jaw += 0.05 * Math.max(0, Math.sin(t * 7)) * Math.max(0, Math.sin(t * 1.4 + side * 3));
  }
}
/** What one hears of it, on the side of whoever has the board in front of them. */
const tap = (e: Scene, loud: number, pitch: number) => { if (e.far > 0.5) e.audio.play('tock', ...e.at(0, 0.7, 0.75), loud, pitch); }, turnNo = (e: Scene) => e.n % ROUNDS;

// ------------------------------------------------------------------ nothing at all

/** Seconds from one little thing that happens to the next while somebody lies in the grass. */
const CLOUDS = 11;
/** In the grass, leaning back on both hands with the legs crossed, or flat on the back with the hands under the head and a foot on the other knee. Nobody does that in company. */
function lounges(s: Stance, b: Beat) {
  const { u, n, t, seed } = b, flat = dice(8, seed) < 0.42 && !merry(b.far), what = dice(n, seed + 0.2), sign = dice(n, seed + 0.6) < 0.5 ? 1 : -1, slow = Math.sin(t * 0.21 + seed * 11), foot = Math.sin(t * 3.4) * spell(Math.sin(t * 0.43 + seed * 7), -0.1, 0.2, 2, 3), deep = Math.sin(t * 1.15 + seed * 6), points = what < 0.34 ? spell(u, 0.30, 0.40, 0.66, 0.78) : 0, looks = what > 0.7 ? spell(u, 0.40, 0.48, 0.70, 0.80) : 0;
  laid(s, spotOf(b), b.far, false);
  s.gaze = 0.15;
  if (flat) {
    s.hip.set([0, 0.145 - HIPS, -0.02]); s.trunk.set([-1.41 + 0.008 * deep, 0, 0]); s.head.set([-1.12 + 0.05 * slow, 0.35 * slow, 0]);
    for (const i of [0, 1] as const) { const o = i ? -1 : 1; s.hand(i, o * 0.195, 0.765, -0.115, [o, 0.25, 0.10]); }
    s.foot(0, { x: 0.13, z: 0.44, turn: 0.10, knee: [0.15, 1, 0.1], firm: 0 }).hang(1, 0.075, 0.515, 0.335, -0.10 + 0.20 * foot, -0.55 + 0.12 * foot, [-1, 0.45, 0.2]);
    s.toward(points, (o) => { o.hand(1, -0.16 + 0.05 * Math.sin(t * 1.6), 0.62 + 0.03 * Math.sin(t * 2.1), 0.46, [-0.9, -0.3, -0.3]); o.head[1]! -= 0.15; }); s.nudge(1, -0.20 * Math.sin(Math.PI * points), 0, 0.04 * Math.sin(Math.PI * points));
  } else {
    s.hip.set([0, 0.097 - HIPS, 0]); s.trunk.set([-0.53 + 0.008 * deep, 0.04 * slow, 0.03 * slow]); s.head.set([-0.60 + 0.06 * slow, 0.40 * slow, 0.05 * Math.sin(t * 0.5)]);
    for (const i of [0, 1] as const) { const o = i ? -1 : 1; s.reach(i, o * 0.345, 0.068, -0.440, [o * 0.3, 0.3, -1]); }
    const near = merry(b.far) ? 0.135 : 0; // there is something in the way
    s.hang(0, 0.055, 0.110, 0.655 - near, -1.25 + near * 2, 0.10, [0.1, 1, 0]).hang(1, 0.030, 0.255, 0.610 - near, -1.15 + near * 2 + 0.24 * foot, -0.10 + 0.16 * foot, [-0.35, 1, 0]);
    s.toward(points, (o) => { o.trunk[2]! -= 0.10; o.reach(0, 0.345, 0.068, -0.440, [0.3, 0.3, -1]); o.hand(1, -0.17 + 0.05 * Math.sin(t * 1.6), 0.72 + 0.03 * Math.sin(t * 2.1), 0.42, [-0.9, -0.5, -0.1]); o.head.set([-0.70, -0.30, 0]); });
  }
  s.toward(looks, (o) => { o.head.set([flat ? -0.85 : -0.10, 0.75 * sign, 0.10]); });
  s.jaw = 0.03 + 0.14 * points * Math.max(0, Math.sin(t * 8)) * Math.max(0, Math.sin(t * 1.9));
  if (dice(9, seed) < 0.72) s.prop('rest_straw', 'head', [0.045, 0.070, 0.195], { dir: [0.35, 0.10 + 0.22 * Math.sin(t * 2.6) * spell(Math.sin(t * 0.37 + seed * 5), 0, 0.3, 2, 3), 1], edge: [1, 0, 0] });
}

/** Seconds from one time they wake up with a start to the next. */
const NODS = 9.5;
/** Chin on the chest, or the head thrown back; up with a jerk, and down again. */
function dozes(s: Stance, b: Beat) {
  const { u, n, t, seed, m } = b, at = spotOf(b), behind = at !== 'seat' && at !== 'table' ? 0.5 : 0.28, way2 = dice(n, seed), back = way2 < behind, side = dice(n, seed + 0.3) < 0.5 ? 1 : -1, v = Math.max(0, (u - 0.06) / 0.94), sinks = soft3(v / 0.72) * (v < 0.86 ? 1 : 1 - ramp(v, 0.86, 0.90)), start = arc(u, 0.87, 1) + 0, breath = Math.sin(t * 1.75), swats = dice(n, seed + 0.8) < 0.3 ? spell(u, 0.40, 0.45, 0.53, 0.60) : 0;
  s.gaze = 0;
  if (at === 'ground' || at === 'feet') { // against a tree, if there is one
    if (at === 'ground') {
      s.hip.set([0, 0.097 - HIPS, 0]); s.trunk.set([-0.24 + 0.012 * breath, 0, 0.05 * side * sinks]);
      s.hang(0, 0.075, 0.108, 0.650, -1.05, 0.28, [0.1, 1, 0]).foot(1, { x: -0.155, z: 0.36, turn: -0.20, knee: [-0.30, 1, 0.1], firm: 0 });
    } else { s.trunk.set([0.06 + 0.05 * sinks, 0, 0.03 * side * sinks]); s.hip[1]! -= 0.012 * sinks; }
    if (at === 'ground') s.hand(0, 0.045, 0.165 + 0.006 * breath, 0.212 + 0.006 * breath, [0.9, -0.5, -0.3]).hand(1, -0.060, 0.215 + 0.006 * breath, 0.216 + 0.006 * breath, [-0.9, -0.5, -0.3]); else folded(s);
  } else {
    s.hip[2]! += 0.03; s.trunk.set([0.05 + (back ? -0.12 : 0.20) * sinks + 0.012 * breath, 0, 0.09 * side * sinks]);
    s.hand(0, 0.045, 0.165 + 0.006 * breath, 0.212 + 0.006 * breath, [0.9, -0.5, -0.3]).hand(1, -0.060, 0.215 + 0.006 * breath, 0.216 + 0.006 * breath, [-0.9, -0.5, -0.3]);
  }
  s.head.set([0.06 + (back ? -0.58 : 0.66) * sinks + 0.02 * breath, 0.10 * side * sinks, (back ? 0.16 : 0.12) * side * sinks]);
  s.jaw = 0.02 + (back ? 0.30 : 0.07) * sinks + 0.05 * Math.max(0, breath) * sinks + 0.10 * arc(u, 0.03, 0.09) + 0.08 * arc(u, 0.10, 0.15);
  // wide awake for a moment
  s.head[0]! -= 0.20 * start; s.trunk[0]! -= 0.05 * start; if (at !== 'feet') { s.nudge(0, 0.03 * start, 0.05 * start, 0.03 * start); s.nudge(1, -0.03 * start, 0.06 * start, 0.03 * start); }
  s.toward(swats, (o) => { o.reach(1, ...face(o, m, -0.09 + 0.07 * Math.sin(t * 15), 0.15, 0.285), [-1, -0.3, 0.2]); });
}
/** Slow at first, and then faster and faster, the way a heavy head sinks. */
const soft3 = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (1.6 - 0.6 * t); };

/** Seconds somebody thinks before something comes to their mind. */
const THOUGHT = 10;
function thinks(s: Stance, b: Beat) {
  const { u, n, t, seed, m } = b, at = spotOf(b), idea = n > 0 && dice(n, seed + 0.5) < 0.5, k = idea ? spell(u, 0.50, 0.545, 0.78, 0.88) : 0, right = idea && dice(n, seed + 0.9) < 0.6, far = Math.sin(t * 0.33 + seed * 13), taps = spell(Math.sin(t * 0.61 + seed * 3), 0.2, 0.4, 2, 3) * Math.max(0, Math.sin(t * 7)), round = idea ? 0 : spell(u, 0.52, 0.60, 0.80, 0.90), i = (dice(6, seed) < 0.5 ? 1 : 0) as 0 | 1, o = i ? -1 : 1;
  s.gaze = 0.25;
  if (at === 'feet') { s.trunk.set([0.03, 0, 0]); s.head.set([0.10 - 0.16 * far, 0.35 * far * o, 0.09 * o]); ponders(s, m, i); }
  else {
    const low = at === 'ground';
    s.trunk.set([low ? 0.26 : 0.58, 0.05 * o, 0]); s.head.set([(low ? 0.20 : 0.34) - 0.10 * far, 0.28 * far, 0.10 * o]);
    if (!low) s.reach((1 - i) as 0 | 1, -o * 0.150, HIPS + s.hip[1]! + 0.150, s.hip[2]! + 0.30, [-o, 0.1, -0.4]);
    s.reach(i, ...face(s, m, 0.03 * o, -0.070, 0.140), [o * (low ? 0.5 : 0.3), -1, low ? 0 : 0.15]);
  }
  s.nudge(i, 0, 0.010 * taps, 0); s.jaw += 0.02;
  s.toward(round, (q) => { q.gaze = 0; q.head[1] = (dice(n, seed) - 0.5) * 1.5; q.head[0]! -= 0.14; if (at !== 'feet') q.trunk[0]! -= 0.10; });
  // that is it! Or is it?
  s.toward(k, (q) => {
    const no = right ? 0 : ramp(u, 0.66, 0.70);
    q.gaze = 0; q.trunk.set([-0.02, 0.06 * o, 0]); q.head.set([(right ? 0.07 * Math.sin(u * 75) : 0) - 0.12 + 0.20 * no, no * 0.30 * Math.sin(u * 95), 0]); q.jaw = 0.22 * (1 - no) * Math.max(0.3, Math.sin(t * 7));
    q.hand(i, o * (0.255 + 0.05 * no), 0.66 - 0.16 * no + 0.02 * Math.sin(t * 6) * (1 - no), 0.245, [o * 0.5, -1, -0.1]);
    if (at === 'feet') q.hand((1 - i) as 0 | 1, -o * 0.262, 0.125, 0.055, [-o, 0.1, -0.35]);
  });
  if (at === 'feet') s.nudge((1 - i) as 0 | 1, 0, 0, 0.09 * Math.sin(Math.PI * k));
}

// ------------------------------------------------------------------ a picture

/** Seconds for one colour, and every so many of them they only look at it. The easel stands so far ahead, and there the middle of the canvas is, which leans back a little. */
const COLOUR = 6, STANDS = 0.75, MIDDLE = 1.126, LEANS = 0.09, CANVAS: V3 = [0, MIDDLE, STANDS + 0.010];
/** Where a touch of the brush is in front of them. */
const spotAt = (x: number, y: number, ahead = 0): V3 => [x * 0.01, MIDDLE + y * 0.01 * Math.cos(LEANS), STANDS - 0.006 + y * 0.01 * Math.sin(LEANS) - ahead];
function paints(s: Stance, b: Beat) {
  const { u, n, t, seed } = b, p = Math.floor(dice(5, seed) * PICTURES.length), art = PICTURES[p]!, k = n - Math.floor((n + 1) / 4), rests = n % 4 === 3 || k >= art.length, done = Math.min(k, art.length), now = rests ? null : art[k]!, last = n % 2 ? 1 : -1, face2: V3 = [0, Math.cos(LEANS), Math.sin(LEANS)], slow = Math.sin(t * 0.7 + seed * 8);
  s.foot(0, { x: 0.165, z: 0.075, turn: 0.18 }).foot(1, { x: -0.165, z: -0.055, turn: -0.30 });
  s.prop('rest_easel', 'ground', [0, 0, STANDS]).prop('rest_canvas', 'ground', CANVAS, { dir: face2 });
  for (let i = 0; i < done; i++) s.prop(`rest_art_${p}_${i}`, 'ground', CANVAS, { dir: face2 });
  // the palette in the left hand, and where the brush gets its colour
  s.hip.set([0, -0.012, -0.02]); s.trunk.set([0.05, 0.05, 0]); s.gaze = 0; s.head.set([0.12, 0, 0.05 * slow]);
  s.hand(0, 0.165, 0.225 + 0.006 * slow, 0.265, [0.9, -0.7, -0.4]).hand(1, -0.185, 0.235, 0.300, [-0.8, -0.8, -0.3]);
  const tray = way(-0.16, 0.90, -0.40), up = way(0.22, 0.80, 0.56);
  let dir = up, paint = (now ?? art[Math.min(k, art.length - 1)]!).paint;
  if (now) {
    const dips = spell(u, 0.02, 0.09, 0.17, 0.24), works = spell(u, 0.20, 0.31, 0.76, 0.88), v = Math.max(0, Math.min(1, (u - 0.32) / 0.42)) * now.touches.length, j = Math.min(Math.floor(v), now.touches.length - 1), q = now.touches[j]!, next = now.touches[Math.min(j + 1, now.touches.length - 1)]!, over = ramp(v - j, 0.72, 1), w = Math.min(q.w, 12) * 0.30, h = Math.min(q.h, 9) * 0.28, busy = spell(v - j, 0, 0.12, 0.66, 0.78);
    for (let i = 0; i < now.touches.length; i++) if (v > i + 0.34) s.prop(`rest_art_${p}_${k}_${i}`, 'ground', CANVAS, { dir: face2 });
    if (u < 0.10 && k > 0) paint = art[k - 1]!.paint;
    const x = mid([q.x, q.y, 0], [next.x, next.y, 0], over), tip = spotAt(x[0] + w * Math.cos(t * 9) * busy, x[1] + h * Math.sin(t * 9 * (q.w > q.h ? 2 : 1)) * busy, 0.05 * (1 - busy) * (j ? 0.6 : 1));
    s.toward(dips, (o) => { o.head.set([0.55, 0.30, 0]); o.trunk[0]! += 0.05; const at = from(o, o.where(0)), to = way(0.34, -0.84, 0.36), c = 0.022; o.reach(1, ...off([at[0] - 0.045 + c * Math.cos(t * 7), at[1] + 0.100, at[2] + 0.030 + c * Math.sin(t * 7)], to, -0.262), [-0.9, 0.1, -0.5]); dir = mid(dir, to, dips); });
    const X = tip[0], to = way(0.26 - 0.9 * X, 0.10 + 0.5 * (tip[1] - MIDDLE), 0.95);
    s.toward(works, (o) => { o.hip[0]! += 0.30 * X; o.hip[2]! += 0.035; o.trunk.set([0.11 - 0.22 * (tip[1] - MIDDLE), 0.22 + 1.15 * Math.max(-0.12, X), 0.02]); o.head.set([0.16 - 0.9 * (tip[1] - MIDDLE - 0.05), 1.0 * X, 0.05 * slow]); o.hand(0, 0.20, 0.215, 0.235, [0.9, -0.7, -0.4]); o.reach(1, ...off(tip, to, -0.258), [-0.9, -0.6, -0.2]); });
    dir = mid(dir, to, works);
    s.jaw = 0.02 + 0.07 * spell(u, 0.40, 0.46, 0.70, 0.76);
  } else { // half a step back, and a good look at it: with the arm stretched out and the brush upright, or with the head on one side
    const back = spell(u, 0, 0.12, 0.88, 1), finished = k >= art.length, thumb = finished && n % 3 ? 0 : spell(u, 0.16, 0.26, 0.54, 0.64), nods = spell(u, 0.66, 0.72, 0.84, 0.90);
    s.hip[2]! -= 0.045 * back; s.trunk[0] = 0.05 - 0.17 * back; s.head.set([0.06 + 0.06 * Math.sin(u * 52) * nods, 0.05 * last * back, 0.24 * back * (u < 0.66 ? last : last * (1 - ramp(u, 0.66, 0.74)))]);
    s.toward(thumb, (o) => { o.trunk[1] = 0.24; o.hand(1, -0.115, 0.575 + 0.03 * Math.sin(u * 30), 0.440, [-0.9, -0.5, 0]); });
    dir = mid(dir, [0.05, 1, 0.04], thumb);
    if (finished && n % 3) s.toward(spell(u, 0.14, 0.26, 0.84, 0.96), (o) => { o.hand(1, -0.262, 0.125, 0.055, [-1, 0.1, -0.35]); }), dir = mid(dir, way(-0.25, 0.20, -0.95), spell(u, 0.14, 0.26, 0.84, 0.96));
    s.jaw = 0.02 + 0.10 * nods;
  }
  s.prop('rest_palette', 'left', [-0.035, 0.068, 0.045], { dir: tray, edge: [1, 0, -0.1], size: 1.15 }).prop(`rest_brush_${paint}`, 'right', [0, 0, 0], { dir, edge: [0, 0, 1], size: 1.05 });
}

export const RESTS: Partial<Record<Act, Clip>> = {
  eat: {
    round: BITE, bare: true,
    pose(s, b) {
      const what = b.m.thing ?? null, at = spotOf(b);
      laid(s, at, b.far, false);
      if (stewed(what)) spoons(s, b, at); else munch(s, b, foodOf(what), at);
    },
    cues: [
      [0.148, (e) => { if (stewed(e.held) || e.n % (LASTS + 1) === LASTS) return; const [x, y, z] = e.hand(1); e.audio.play('eat', x, y + 0.1, z, 0.32); e.fx.crumbs(x, y + 0.12, z, foodOf(e.held)); }],
      [0.40, (e) => { if (stewed(e.held)) e.audio.play('drink', ...e.hand(1), 0.14, 1.25); else if (e.n % (LASTS + 1) !== LASTS) e.audio.play('eat', ...e.hand(1), 0.07, 0.9); }],
    ],
  },
  drink: {
    round: DRAUGHT, bare: true,
    pose(s, b) {
      const { t, seed, m } = b, { u, n, toast: to_, laughs, doubled, talks } = sip(b), free = (1 - talks) * (1 - laughs), at = spotOf(b), toast = to_ ? spell(u, 0.02, 0.11, 0.21, 0.31) * free : 0, k = spell(u, 0.30, 0.40, 0.56, 0.66) * free, deep = ramp(u, 0.39, 0.55), mood = dice(n, seed + 0.4), looks = to_ ? 0 : spell(u, 0.04, 0.12, 0.22, 0.30) * free;
      ready(s, at); laid(s, at, b.far, true);
      if (at === 'feet') { s.hand(1, -0.215, 0.205, 0.285, [-0.7, -0.9, -0.3]); s.arm(0, 0.02, 0.10, 0.30); }
      else if (at === 'ground') s.reach(1, -0.245, 0.535, 0.265, [-0.9, -0.3, -0.3]);
      else if (at === 'seat') s.hand(1, -0.215, 0.172, 0.285, [-0.9, -0.5, -0.4]);
      else s.reach(1, -0.285, TABLE + 0.066, RIM + 0.045, [-0.9, -0.4, -0.2]);
      s.gaze = 1 - 0.8 * looks; s.head[1]! += (dice(n, seed) - 0.5) * 1.3 * looks;
      let dir: V3 = [0, 1, 0];
      if (toast) { s.toward(toast, (o) => { o.gaze = 1; o.head[0]! -= 0.08; o.trunk[0]! += 0.05; o.hand(1, -0.180, 0.565 + 0.02 * Math.sin(u * 60), 0.425, [-0.8, -0.8, -0.1]); }); s.jaw += 0.24 * arc(u, 0.10, 0.20); }
      // head back, until the last drop is gone
      const a = 0.25 + 0.85 * deep, to: V3 = [0, Math.cos(a), -Math.sin(a)];
      s.toward(k, (o) => { o.gaze = 0; o.head.set([-0.05 - 0.36 * deep, 0, 0]); o.trunk[0]! -= 0.06 * deep; const lips = face(o, m, 0, 0.072, 0.205); o.reach(1, lips[0] - 0.130, lips[1] + Math.sin(a) * 0.060 - Math.cos(a) * 0.078, lips[2] - 0.012 + Math.cos(a) * 0.060 + Math.sin(a) * 0.078, [-0.9, -0.5, 0.1]); });
      dir = way(...mid(dir, to, k));
      const swallows = Math.sin(t * 15) * spell(u, 0.41, 0.44, 0.54, 0.57) * free;
      s.jaw += 0.10 * k + 0.04 * swallows + 0.26 * arc(u, 0.60, 0.70) * free; s.head[0]! += 0.03 * swallows;
      // the back of the left hand across the mouth, and a pat on the belly when it was good
      s.toward(spell(u, 0.66, 0.73, 0.79, 0.88) * free, (o) => { o.gaze = 0.2; o.head.set([0.06, 0.10 - 0.25 * ramp(u, 0.72, 0.80), 0]); o.reach(0, ...face(o, m, keys(u, [0.72, 0.13], [0.80, -0.05]), 0.055, 0.268), [1, 0.05, 0.4]); });
      if (mood < 0.35 && at !== 'table') s.toward(spell(u, 0.86, 0.91, 0.96, 1) * free, (o) => o.hand(0, 0.035, 0.175 + 0.02 * Math.abs(Math.sin(t * 9)), 0.215 + 0.02 * Math.abs(Math.sin(t * 9)), [0.9, -0.5, -0.2]));
      // in between a look into the mug, which goes round and round, or a nod for whoever says something
      const slot = t / 4.7 + seed * 13, i = Math.floor(slot), rests = free * (1 - Math.min(1, toast + k + looks)) * spell(slot - i, 0.10, 0.22, 0.62, 0.76), what = dice(i, seed + 0.15);
      if (what < 0.24) s.toward(rests, (o) => { o.gaze = 0.1; o.head.set([0.50, -0.14, 0.04]); o.nudge(1, 0.02 * Math.cos(t * 5), 0, 0.02 * Math.sin(t * 5)); }); else if (what < 0.60) s.head[0]! += 0.10 * Math.max(0, Math.sin(t * 6.2)) * rests;
      chats(s, t, seed, talks * (1 - laughs));
      // that was a good one
      if (laughs > 0) {
        const ha = Math.abs(Math.sin(t * 11 + seed * 20)), slaps = dice(n, seed + 0.55) < 0.5;
        s.toward(laughs, (o) => {
          o.gaze = 0.1; o.trunk.set([(at === 'table' ? -0.10 : -0.17) + 0.05 * ha + (at === 'feet' ? 0.42 : 0.32) * doubled, 0.06 * Math.sin(seed * 40), 0.05 * Math.sin(seed * 70)]); o.head.set([-0.42 + 0.10 * ha + 0.72 * doubled, 0.15 * Math.sin(seed * 40), 0.14 * Math.sin(seed * 70)]); o.jaw = 0.20 + 0.34 * ha;
          if (at === 'feet') o.hip[2]! -= 0.07 * doubled;
          o.hand(0, 0.060, 0.180 + 0.012 * ha, 0.225, [0.9, -0.5, -0.2]);
          if (slaps && at !== 'feet') o.toward(doubled, (q) => { if (at === 'table') q.reach(0, 0.175, TABLE + 0.066 + 0.13 * ha, RIM + 0.01, [0.9, 0.1, -0.5]); else q.reach(0, 0.175, HIPS + q.hip[1]! + 0.165 + 0.15 * ha, q.hip[2]! + 0.27, [0.9, 0.1, -0.5]); }); // slaps the table, or the thigh
          o.nudge(1, 0, 0.025 * ha, 0);
        });
      }
      mug(s, dir);
    },
    cues: [
      [gulp(0.14), (e) => { if (merry(e.far) && Math.floor(e.far + 0.5) === 1) e.audio.play('tock', ...e.hand(1), 0.14, 1.5); }],
      [gulp(0.42), (e) => e.audio.play('drink', ...e.hand(1), 0.34, 0.95)], [gulp(0.49), (e) => e.audio.play('drink', ...e.hand(1), 0.26, 0.9)],
      [gulp(0.90), (e) => { const t = e.at(0, 1.2, 0.2); if (dice(e.n, e.seed + 0.7) < 0.16) e.audio.play('burp', ...t, 0.16); }],
    ],
  },
  knit: { round: STITCH, bare: true, pose: knits, cues: [[0.30, (e) => { const k = e.n % SOME; if (k !== 6 && k < 11) e.audio.play('tick', ...e.hand(1), 0.05, 1.9); }]] },
  game: {
    round: MOVE, clock: true, bare: true, pose: plays,
    cues: [
      [HOLDS[1], (e) => { if (turnNo(e) < LAUGH) tap(e, 0.30, 1.5); }], [HOLDS[3], (e) => { const k = turnNo(e); if (k < LAUGH && MOVES[k]!.took >= 0) tap(e, 0.22, 1.25); }],
      ...[0.17, 0.29, 0.44, 0.60, 0.75, 0.91].map((u) => [u, (e: Scene) => { if (turnNo(e) > LAUGH) tap(e, 0.18, 1.4); }] as const),
    ],
  },
  lounge: { round: CLOUDS, pose: lounges },
  doze: {
    round: NODS, pose: dozes,
    cues: [0.34, 0.50, 0.66].map((u) => [u, (e: Scene) => e.audio.play('sniff', ...e.at(0, 0.7, 0.1), 0.07, 0.5)] as const),
  },
  think: { round: THOUGHT, pose: thinks },
  paint: {
    round: COLOUR, bare: true, pose: paints,
    cues: [0.36, 0.48, 0.60].map((u) => [u, (e: Scene) => { if (e.n % 4 !== 3 && e.n < 18) e.audio.play('brush', ...e.at(0, 1.1, 0.7), 0.12, 1.3); }] as const),
  },
};
