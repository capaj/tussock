import { clamp } from '../../../core/math.ts';
import { HOTTEST, WASHES, WOOLS, hot } from '../../../render/props/craft.ts';
import * as B from '../../../world/blocks.ts';
import type { Act } from '../../acts.ts';
import type { V3 } from '../../flesh.ts';
import type { Clip, Scene } from '../clips.ts';
import { bent, carry, turn, vec } from '../limbs.ts';
import { HIPS, type Stance } from '../stance.ts';
import { arc, dice, keys, mid, path, ramp, spell } from '../timing.ts';
import { kneel } from './woods.ts';

/** What people do for a living under a roof. */

const unit = ([x, y, z]: V3): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
/** Which way it is from one place to another. */
const way = (a: V3, b: V3): V3 => unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
/** At right angles to a direction: level and to its left, and from there turned around it by `a`. */
const aside = (d: V3, a = 0): V3 => { const l = Math.hypot(d[0], d[2]) || 1, x = d[2] / l, z = -d[0] / l, c = Math.cos(a), k = Math.sin(a); return [c * x + k * d[1] * z, k * (d[2] * x - d[0] * z), c * z - k * d[1] * x]; };
/** For a hammer that points that way: where its face goes when it comes down. */
const face = (d: V3): V3 => [0, -d[2], d[1]];

/** Goes over to another stance by `k`, and the directions in which the things in their hands point go along: `make` says which ones these are then. */
function change(s: Stance, k: number, ways: V3[], make: (o: Stance) => V3[]) { s.toward(k, (o) => make(o).forEach((w, i) => { ways[i] = unit(mid(ways[i]!, w, Math.min(1, k))); })); }

/** What flies off a place where iron was hit so many seconds ago: a burst of sparks to all sides, and a few that get further and fall to the ground. `n` is another number for every blow. */
function burst(s: Stance, at: V3, age: number, n: number, k = 1) {
  if (age <= 0.012 || age > 0.62) return;
  const turn = dice(n, 0.2) * 6.28;
  if (age < 0.20) s.prop('sparks', 'ground', [at[0], at[1] - 2.2 * age * age, at[2]], { dir: [0.10 * Math.sin(turn), 1, 0.10 * Math.cos(turn)], edge: [Math.cos(turn), 0, Math.sin(turn)], size: k * (0.07 + 3.6 * age - 5 * age * age), moves: true });
  for (let i = 0; i < 3; i++) {
    const a = turn + i * 2.1 + dice(n + i, 0.5), v = (1.1 + 0.9 * dice(n + i, 0.9)) * k, up = 1.5 + 0.9 * dice(n + i, 0.1), y = at[1] + (up - 4.4 * age) * age;
    if (y > 0.02 && age < 0.3 + 0.3 * dice(n + i, 0.6)) s.prop('spark', 'ground', [at[0] + Math.sin(a) * v * age, y, at[2] + Math.cos(a) * v * age], { dir: [Math.sin(a) * v, up - 8.8 * age, Math.cos(a) * v], edge: [0.3, 0, 1], moves: true });
  }
}

/** Embers that come out of a fire in front of them, as many as `k` says, 0..1, and go out on their way up. */
function embers(s: Stance, t: number, seed: number, k: number, on = 0) {
  for (let i = 0; i < 6; i++) {
    const q = t / (1.0 + 0.22 * i) + seed * 7 + i * 0.37, n = Math.floor(q), u = q - n;
    if (dice(n, seed + i * 0.1) < k) s.prop(i % 2 ? 'ember' : 'embers', 'ground', [0.16 * (dice(n + i, 0.2) - 0.5) * 2 + 0.05 * Math.sin(u * 9 + i), 0.38 + 0.85 * u, 0.52 + on - 0.14 * ramp(u, 0, 0.4) - 0.05 * Math.sin(u * 7)], { size: (1 - u ** 3) * (0.7 + 0.5 * dice(n, 0.7)) * Math.min(1, u * 8), dir: [0.2 * Math.sin(u * 5 + i), 1, 0], edge: [Math.cos(u * 3 + i), 0, Math.sin(u * 3 + i)], moves: true });
  }
}

// ------------------------------------------------------------------ at the anvil

/** Seconds from one time in the fire to the next, and the moments at which the first of three blows falls: on one side of the iron, and on the other. */
const HEAT = 10.4, FIRST = [1.05, 3.15] as const;
/** The sound of an anvil has all three blows in it. This is how slowly it is played, a little different each time, and with it when they fall. */
const pace = (n: number, i: number) => 0.50 + 0.07 * dice(n * 2 + i, 0.3);
const blows = (n: number, i: number): number[] => { const k = pace(n, i); return [0, 0.24 / k, 0.44 / k].map((x) => FIRST[i]! + x); };
/** So many seconds it takes to come down. */
const DOWN = 0.16;
/** 0 when the hammer is on the iron, 1 when it is up beside the head, for blows at these moments. */
function raised(t: number, hits: readonly number[], rest = 0.20): number {
  let was = -9;
  for (const h of hits) {
    if (t < h) { const a = was < h - 0.8 ? rest * ramp(t, was, was + 0.3) : 0, top = h - DOWN; return t < top ? a + (1 - a) * ramp(t, Math.max(was, h - 0.8), top - 0.02) : 1 - ((t - top) / DOWN) ** 2; }
    was = h;
  }
  return rest * ramp(t, was, was + 0.3);
}
/** What they make of the iron there. */
const MAKES: Record<string, string> = { iron_ingot: 'bar', iron_blade: 'blade', iron_axe: 'axe', iron_pick: 'pick', iron_hoe: 'hoe', iron_shovel: 'shovel' };
const made = (thing: string | null | undefined, seed: number) => MAKES[thing ?? ''] ?? (seed < 0.5 ? 'shoe' : 'bar');
/** The left hand has the tongs, and they have the iron, if any: which way both point, and by how much they are turned. */
function tongs(s: Stance, dir: V3, roll: number, piece: string | null, lies: V3 = dir) {
  s.prop('tongs', 'left', [0, 0, 0], { dir, edge: aside(dir, roll), tip: 0.42 });
  if (piece) s.prop(piece, 'tip', [0, 0, 0], { dir: lies, edge: aside(lies, roll) });
}
const ON: V3 = [0.24, 1.03, 0.46], JAWS: V3 = [0.055, 0.958, 0.83], FIRE: V3 = [0.42, 0, 0.34], TUB: V3 = [-0.42, 0, 0.30], LEFT: V3 = [0.9, -0.7, -0.4];
/** Every so many times the piece is done: it goes into the water, and another one comes out of the fire. */
const done = (n: number) => n % 3 === 2;
/** The moment it gets into the water, when the tongs let go of it, and when they have the next one. */
const HISS = 7.25, LEAVE = 8.10, NEXT = 9.05;

// ------------------------------------------------------------------ at the grindstone

/** Where its axle is, how large it is, how fast it turns (radians per second), and where the edge touches it: on the side of whoever stands there, not quite on top. */
const AXLE: V3 = [0, 0.5875, 1], STONE = 0.424, TURNS = 7.2, LOW = 0.66, EDGE: V3 = [0, AXLE[1] + STONE * Math.cos(LOW), AXLE[2] - STONE * Math.sin(LOW)];
/** How an edge lies on it: almost along the stone and up, away from them. */
const LIES: V3 = [0, 0.225, 0.974];
/** What can be sharpened: how far the edge is from the line on which the hands are, how far its middle is from the right hand, where the left hand is, and whether there is a second edge on the other side. */
interface Sharp { deep: number; along: number; left: number; both: boolean }
const BLADE: Sharp = { deep: 0.05, along: 0.41, left: 0.70, both: true }, SHARP: Record<string, Sharp> = { axe: { deep: 0.342, along: 0.56, left: 0.52, both: false }, shears: { deep: 0.035, along: 0.20, left: 0.37, both: true } };
/** Seconds from one look at the edge to the next, and when the stone has one side and the other. */
const KEEN = 9.4, SIDES = [[0.45, 3.55], [4.35, 6.75]] as const;
const grinds = (t: number) => SIDES.some(([a, b]) => t > a + 0.12 && t < b - 0.08);

// ------------------------------------------------------------------ in front of a fire

/** Seconds of one round, and the moments at which the poker goes in. */
const STOKES = 6.4, POKES = [0.9, 1.5, 2.1] as const;

// ------------------------------------------------------------------ for masons

/** Seconds from one time of blowing the dust away to the next, and when the mallet hits: three times three. */
const CARVES = 8.2, TAPS = [0.55, 0.83, 1.13, 2.00, 2.28, 2.58, 3.45, 3.73, 4.03] as const;
/** Where the chisel goes the i-th time: how far to their left, and how high. */
const spot = (n: number, i: number, high: number, wide: number): V3 => [0.04 + (dice(n * 3 + i, 0.3) - 0.5) * wide, high + 0.18 * (dice(n * 3 + i, 0.8) - 0.5), 0];
/** Seconds for one brick, or for two times three strokes with the trowel. */
const LAYS = 10.8;
/** At right angles to two directions. */
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
type Stop = readonly [at: number, x: number, y: number, z: number];
/** Where the left hand has the board, and where the right one is when the trowel lies on it, seen from there. */
const BOARD: V3 = [0.25, 0.94, 0.23], LAID: V3 = [-0.09, 0.145, 0.05];
/** Three stops with the trowel in the mortar: in, through it, and up with a turn of the hand. */
const scoop = (a: number): Stop[] => [[a, BOARD[0] - 0.17, BOARD[1] + 0.20, BOARD[2] + 0.05], [a + 0.35, BOARD[0] - 0.06, BOARD[1] + 0.155, BOARD[2] + 0.05], [a + 0.75, BOARD[0] - 0.15, BOARD[1] + 0.30, BOARD[2] + 0.07]];
/** The trowel in the right hand: where its tip points, and where the back of its blade does. */
const trowel = (s: Stance, dir: V3, back: V3) => s.prop('mason_trowel', 'right', [0, 0, 0], { dir, edge: cross(dir, back) });
/** How it lies on the board, and on a wall in front of them. */
const FLAT: [V3, V3] = [[0.88, 0.02, 0.47], [0, -1, 0]], UPON: [V3, V3] = [[0.96, 0.26, 0.02], [0, 0.06, 1]];
/** So far ahead is the wall, and the hand in front of it. */
const WALL = 0.5, NEAR = WALL - 0.062;
/** When the strokes begin with which they put limewash on a wall, how long one takes, and where the hand is then. */
const STROKES = [1.35, 2.30, 3.25, 6.05, 7.00, 7.95] as const, STROKE = 0.66;
const begins = (n: number, i: number): V3 => [-0.42 + 0.155 * (i % 3) + 0.02 * Math.sin(n * 2 + i), i < 3 ? 0.95 : 1.13, NEAR], ends = (n: number, i: number): V3 => { const [x, y, z] = begins(n, i); return [x + 0.03, y + 0.30, z]; };
/** Stones that somebody can build with. */
const STONES: ReadonlySet<string> = new Set(['stone', 'rubble', 'mossy_rubble', 'ashlar']);
/** Do they have something to put on a wall instead of bricks? */
const washed = (e: Scene) => e.held !== null && e.held in WASHES;
/** Limewash goes onto the wall in wide strokes, and gets dry there until it looks like the rest of it. */
function washes(s: Stance, t: number, n: number, kind: string) {
  const [dip] = scoop(0) as [Stop], rub = (i: number): Stop[] => [[STROKES[i]! - 0.12, ...begins(n, i)], [STROKES[i]!, ...begins(n, i)], [STROKES[i]! + STROKE, ...ends(n, i)]];
  const p = path(t, dip, ...scoop(0.12), ...rub(0), ...rub(1), ...rub(2), ...scoop(4.75), ...rub(3), ...rub(4), ...rub(5), [9.3, -0.36, 0.96, 0.24], [10.1, -0.36, 0.96, 0.24], [LAYS, dip[1], dip[2], dip[3]]);
  const on = Math.max(spell(t, 0.95, 1.25, 4.0, 4.5), spell(t, 5.6, 5.95, 8.7, 9.1)), look = spell(t, 8.9, 9.4, 10.0, LAYS), low = on * (1 - ramp(p[1], 0.85, 1.15));
  s.hip.set([0, -0.03 - 0.06 * low, -0.06 + 0.06 * on - 0.03 * look]); s.trunk.set([0.06 + 0.10 * low, 0.18 + 0.22 * on, 0.05 * look]); s.head.set([0.42 - 0.40 * on + 0.16 * low - 0.28 * look, (1 - on) * (1 - look) * 0.38 - 0.10 * on, 0.16 * look]); s.jaw = 0.04 * on;
  s.reach(1, ...p, [-0.9, -0.45, -0.3]);
  trowel(s, unit(mid(mid(FLAT[0], [0.72, -0.35, 0.5], spell(t, 0.05, 0.2, 0.4, 0.8) + spell(t, 4.6, 4.8, 5.0, 5.4)), UPON[0], on)), unit(mid(FLAT[1], UPON[1], on)));
  for (const [i, h] of STROKES.entries()) { // what was put there the time before is getting dry meanwhile
    const k = ramp(t, h, h + STROKE), a = begins(n, i), b = ends(n, i), c = begins(n - 1, i), x = 0.155;
    if (k > 0.03) s.prop(`${kind}_smear`, 'ground', [(a[0] + b[0]) / 2 + x, a[1] + 0.06 + 0.165 * k, WALL - 0.003], { size: 0.45 + 0.55 * k, moves: k < 1 });
    if (n && t < 4 + i * 0.5) s.prop(`${kind}_smear`, 'ground', [c[0] + 0.015 + x, c[1] + 0.225, WALL - 0.003 + 0.0085 * ramp(t, i * 0.5, 4 + i * 0.5)], { moves: true });
  }
  if (spell(t, 0.3, 0.31, 1.35, 3.9) + spell(t, 4.95, 4.96, 6.05, 8.6) > 0.4) s.prop(`${kind}_dab`, 'right', [0, 0, 0], { dir: unit(mid(FLAT[0], UPON[0], on)), edge: cross(unit(mid(FLAT[0], UPON[0], on)), unit(mid(FLAT[1], UPON[1], on))) });
}
/** When the trowel lies on the board and the hand lets go of it, when that has the brick, when that is in its place, and when the trowel is back in the hand. */
const LET = 3.75, GRAB = 4.62, SET = 5.95, AGAIN = 6.62, KNOCKS = [7.22, 7.48, 7.78] as const;
/** Where the n-th brick goes: two beside each other, and the next row half a brick further. All of them are in the second block from the ground, because the first one is mostly what a wall stands on. */
const place = (n: number): V3 => { const row = (n >> 1) & 3; return [-0.28 + 0.245 * (n & 1) + 0.085 * (row & 1), 1.06 + 0.093 * row, WALL]; };
/** A brick is laid: a bed of mortar, the brick out of the pile, a few taps, and what is too much comes off again. */
function bricks(s: Stance, t: number, n: number, kind: string) {
  const [x, y] = place(n), [dip] = scoop(0) as [Stop], deep = spell(t, 3.85, 4.5, 4.74, 5.35), B0: V3 = [BOARD[0] - 0.05 * deep, BOARD[1] - 0.20 * deep, BOARD[2] + 0.10 * deep], laid: V3 = [BOARD[0] + LAID[0], BOARD[1] + LAID[1], BOARD[2] + LAID[2]], tap = KNOCKS.reduce((a, h) => a + (t < h ? spell(t, h - 0.2, h - 0.09, h - 0.05, h) : 0), 0), push = 0.5 * ramp(t, 5.5, 5.9) + KNOCKS.reduce((a, h) => a + ramp(t, h, h + 0.03), 0) / 6;
  const p = path(t, dip, ...scoop(0.12), [1.38, x - 0.19, y + 0.105, NEAR], [1.95, x, y + 0.105, NEAR], [2.15, x, y + 0.16, NEAR], [2.70, x - 0.19, y + 0.16, NEAR], [3.05, x - 0.16, y + 0.19, NEAR - 0.09], [LET - 0.15, ...laid], [LET + 0.05, ...laid],
    [GRAB - 0.1, -0.43, 0.31, 0.27], [GRAB, -0.43, 0.295, 0.27], [5.30, x, y + 0.01, WALL - 0.16], [5.55, x, y, WALL - 0.105], [SET, x, y, WALL - 0.088], [6.15, x - 0.02, y + 0.02, WALL - 0.17], [AGAIN - 0.08, ...laid], [AGAIN + 0.05, ...laid], [7.02, x - 0.02, y + 0.03, WALL - 0.125], [7.85, x - 0.02, y + 0.03, WALL - 0.125],
    [8.25, x - 0.01, y + 0.185, NEAR - 0.02], [8.85, x - 0.20, y + 0.185, NEAR - 0.02], [9.25, -0.02, 1.14, 0.30], [9.45, 0.04, 1.11, 0.29], [LAYS, dip[1], dip[2], dip[3]]);
  const on = Math.max(spell(t, 1.0, 1.35, 2.75, 3.2), spell(t, 4.95, 5.4, 6.05, 6.4), spell(t, 6.75, 7.05, 8.9, 9.25)), look = spell(t, 9.3, 9.8, 10.2, LAYS);
  s.hip.set([-0.03 * deep, -0.03 - 0.31 * deep - 0.05 * on * Math.max(0, 1.12 - y), -0.06 + 0.05 * on - 0.03 * deep - 0.02 * look]); s.trunk.set([0.07 + 0.83 * deep + 0.07 * on, 0.20 + 0.24 * on - 0.62 * deep, 0.05 * look]);
  s.head.set([0.42 - 0.14 * on + 0.20 * deep - 0.12 * look, (1 - on) * (1 - deep) * (1 - look) * 0.38 - 0.12 * on - 0.40 * deep, 0.15 * look]); s.jaw = 0.03;
  s.reach(1, p[0] + 0.007 * Math.sin(t * 30) * spell(t, 5.5, 5.6, 5.85, SET), p[1], p[2] - 0.05 * tap, mid([-0.9, -0.45, -0.3], [-0.9, 0.1, -0.5], deep)).reach(0, ...B0, [0.9, -0.6, -0.4]);
  // the trowel is in the hand or lies on the board
  const turned = spell(t, AGAIN + 0.05, 7.0, 7.85, 8.2), flat = Math.max(spell(t, 1.0, 1.3, 2.8, 3.3), ramp(t, 7.85, 8.2) * (1 - ramp(t, 8.9, 9.25))), dig = spell(t, 0.05, 0.2, 0.4, 0.8), d = unit(mid(mid(mid(FLAT[0], [0.72, -0.35, 0.5], dig), [0.60, -0.78, 0.06], flat), [-0.42, 0.30, -0.86], turned)), e = unit(mid(mid(FLAT[1], UPON[1], flat), [0.2, 0.9, 0.2], turned));
  if (t > LET && t < AGAIN) s.prop('mason_trowel', 'left', LAID, { dir: FLAT[0], edge: cross(...FLAT) }); else { trowel(s, d, e); if (t > 0.32 && t < 2.5) s.prop('mortar_dab', 'right', [0, 0, 0], { dir: d, edge: cross(d, e) }); }
  // the bed, the brick in it, and those before
  const bed = (q: V3, a: number, b: number) => { if (a > 0.03) s.prop('mortar_smear', 'ground', [q[0] - 0.05 * (1 - a), q[1] - 0.024, WALL - 0.003], { size: 0.4 + 0.6 * a, moves: a < 1 }); if (b > 0.03) s.prop('mortar_smear', 'ground', [q[0] + 0.05 * (1 - b), q[1] + 0.028, WALL - 0.004], { dir: [0.03, -1, 0], size: 0.4 + 0.6 * b, moves: b < 1 }); };
  for (let i = Math.max(0, n - 7); i < n; i++) { const q = place(i); bed(q, 1, 1); s.prop(`new_${kind}_${i % 3}`, 'ground', [q[0], q[1], WALL + 0.019]); }
  bed([x, y, WALL], ramp(t, 1.4, 1.95), ramp(t, 2.15, 2.7));
  const own = `new_${kind}_${n % 3}`;
  if (t > GRAB && t < SET) s.prop(own, 'right', [0, 0, 0.055 + 0.007 * deep], { dir: unit([0, 1 - 0.55 * deep, 0.5 * deep]), edge: unit([1, 0, 0.35 * deep]) }); else if (t >= SET) s.prop(own, 'ground', [x, y, WALL + 0.019 - 0.052 * (1 - Math.min(1, push))], { moves: t < 7.9 });
}

// ------------------------------------------------------------------ with wool

const CHEST = turn(), SPOT = vec();
/** Where a place on the trunk is, seen from between the feet. */
const upon = (s: Stance, [x, y, z]: V3): V3 => { const p = carry(SPOT, bent(CHEST, s.trunk[0]!, s.trunk[1]!, s.trunk[2]!), x, y, z); return [p[0]! + s.hip[0]!, p[1]! + HIPS + s.hip[1]!, p[2]! + s.hip[2]!]; };
/** The colour of what they have in their hands, or the one they like best. */
const dye = (thing: string | null | undefined, seed: number, likes: readonly string[]) => { const c = thing?.slice(thing.indexOf('_') + 1) ?? ''; return c in WOOLS ? c : likes[Math.floor(seed * likes.length) % likes.length]!; };
/** Seconds for the shuttle to get there and back; when it is thrown, first by the right hand, how long it flies, and when the beater comes after that, twice. */
const WEAVES = 6.2, THROWS = [0.35, 2.85] as const, FLIES = 0.34, BEATS = [1.08, 1.47] as const;
/** What a hand does with the shuttle, so many seconds after it has caught it and with so many to go until it throws it: catches it, puts it down beside the cloth, takes it again and throws it. How far to the side, how far along the threads from the last row, and how far above them. */
const handles = (q: number, gap: number, rest: V3): V3 => path(q, [0, 0.36, 0.03, 0.065], [0.10, 0.395, 0.02, 0.07], [0.33, ...rest], [gap - 0.52, ...rest], [gap - 0.14, 0.41, 0.01, 0.075], [gap, 0.33, 0.04, 0.06], [gap + 0.3, 0.36, 0.03, 0.065]);
const ramp01 = (x: number) => clamp(x, 0, 1);
/** Seconds from one twirl of the spindle to the next. */
const SPINS = 8.6;

export const CRAFTS: Partial<Record<Act, Clip>> = {
  // three blows, the other side, three more, a look along it, and back into the fire. On the way from one place to another they only carry it. `far` is by how much higher than an anvil it is what they work on; as long as that is metres away they only carry the iron, and when it gets less they go over to the work
  forge: {
    round: HEAT, bare: true,
    pose(s, { u, n, seed, busy, m, far }) {
      const t = u * HEAT, what = made(m.thing, seed), ends = done(n), high = Math.min(far, 0.0627), bears = Math.max(busy, ramp(far, 0.6, 7.6));
      if (bears > 0.02) { // held out in front of them
        s.hand(1, -0.30, 0.02, 0.08).prop('forge_hammer', 'right', [0, 0, 0], { dir: [0.05, -0.75, 0.55], edge: [0, -0.5, -0.8] });
        s.reach(0, 0.20, 1.02 + 0.01 * Math.cos(m.stride) * busy, 0.36, LEFT); tongs(s, unit([-0.12, 0.22, 0.95]), 0.4, hot(what, 5));
      }
      s.toward(1 - bears, (s) => {
        const hits = [...blows(n, 0), ...blows(n, 1)], k = raised(t, hits), last = hits.findLast((h) => h <= t) ?? -9, jolt = last > 0 ? Math.sin((t - last) * 60) * Math.exp(-(t - last) * 14) * 0.010 : 0;
        const heat = ends && t > HISS ? (t < NEXT - 0.1 ? keys(t, [HISS, 1.6], [HISS + 0.3, 0]) : 6.2) : keys(t, [0, 6.2], [1, 5.8], [4.3, 3.4], [7.3, 1.5], [7.9, 1.5], [9.5, 6.2]), flip = spell(t, 2.15, 2.35, 2.60, 2.80), out = Math.sin(Math.PI * clamp(k, 0, 1)) * (hits.some((h) => t > h - DOWN && t < h) ? 0.4 : 1); // beside the head, not through it
        s.foot(0, { x: 0.16, z: 0.13, turn: 0.18 }).foot(1, { x: -0.17, z: -0.13, turn: -0.45 });
        s.hip.set([0.03 - 0.04 * k, -0.055 + 0.03 * k, 0.05 - 0.03 * k]); s.twist = -0.06 * k; s.trunk.set([0.30 - 0.16 * k, 0.20 - 0.40 * k, 0.02]);
        s.gaze = 0; s.head.set([0.58 + jolt, -0.05, 0.03]); s.jaw = 0.05 + 0.10 * k; s.props.length = 0;
        const h = mid([-0.147, 1.086 + high, 0.615], [-0.42, 1.45, 0.10], k), grip = way(ON, JAWS);
        s.reach(1, h[0] - 0.10 * out, h[1], h[2], mid([-0.7, -0.7, -0.3], [-0.9, -0.5, 0.1], k)).reach(0, ON[0], ON[1] + high + jolt + 0.05 * flip, ON[2] - 0.02 * flip, LEFT);
        const ways: V3[] = [grip, unit([grip[0], 0, grip[2]]), unit(mid([0.42 - 0.75 * out, -0.085, 0.90], [-0.10, 0.82, -0.52], k))]; // the tongs, the iron and the hammer
        change(s, spell(t, 4.45, 5.05, 6.35, 7.0), ways, (o) => { // up to the eye, and along it
          o.hip.set([0.02, -0.01, -0.01]); o.twist = 0; o.trunk.set([-0.02, 0.06, 0.02]); o.head.set([0.10, 0.02, 0.16]);
          o.reach(0, 0.115, 1.43, 0.34, LEFT).reach(1, -0.37, 0.80, 0.10);
          return [unit([-0.10, 0.10, 0.95]), unit([-0.10, 0.10, 0.95]), [0.03, -0.62, 0.75]];
        });
        if (ends) change(s, spell(t, 6.45, 7.0, LEAVE + 0.15, 8.75), ways, (o) => { // from above into the water on the other side, and out come the tongs without it
          const y = 0.88 + (what === 'blade' ? 0.06 : 0) + 0.20 * (1 - ramp(t, 6.95, HISS + 0.12)) + 0.10 * ramp(t, LEAVE, LEAVE + 0.3) - 0.015 * Math.sin(t * 16) * spell(t, HISS, HISS + 0.1, LEAVE - 0.3, LEAVE);
          o.hip.set([-0.05, -0.08, 0.02]); o.twist = -0.12; o.trunk.set([0.30, -0.42, 0.05]); o.head.set([0.66, -0.50, 0.05]); o.jaw = 0.04;
          o.reach(0, -0.28, y, 0.25 + 0.14 * (1 - ramp(t, 6.8, HISS)), LEFT).reach(1, -0.46, 0.90, -0.16);
          return [unit([-0.30, -0.92, 0.10]), unit([-0.08, -1, 0.03]), [-0.15, -0.9, 0.3]];
        });
        change(s, ends ? spell(t, 8.25, 8.95, 9.35, 10.25) : spell(t, 6.75, 7.45, 9.55, 10.3), ways, (o) => { // down into the coals, until it glows again. The hammer cannot keep still meanwhile
          const tap = ends ? 0 : Math.abs(Math.sin((t - 7.6) * 7.4)) * spell(t, 7.6, 7.7, 8.4, 8.5), c: V3 = [what === 'blade' ? 0.02 : 0.08, 0.84, 0.25], h: V3 = [-0.20, 1.10 + 0.05 * tap + high, 0.50];
          o.hip.set([0.05, -0.07, 0.03]); o.twist = 0.15; o.trunk.set([0.24, 0.52, -0.04]); o.head.set([0.62, 0.62, -0.04]); o.jaw = 0.04;
          o.reach(0, ...c, LEFT).reach(1, ...h);
          return [way(c, [c[0] + 0.235, 0.555, 0.33]), unit([0.92, -0.10, 0.10]), way(h, [-0.10, 1.02 + 0.09 * tap + high, 0.86])];
        });
        tongs(s, ways[0]!, Math.PI * (ramp(t, 2.25, 2.70) + ramp(t, 4.9, 5.9)) + 0.35 * Math.sin((t - 5.1) * 2.6) * spell(t, 5.1, 5.4, 6.0, 6.4), ends && t > LEAVE && t < NEXT ? null : hot(what, clamp(Math.round(heat), 0, HOTTEST)), ways[1]!);
        s.prop('forge_hammer', 'right', [0, 0, 0], { dir: ways[2]!, edge: face(ways[2]!) }).prop('brazier', 'ground', FIRE).prop('quench_tub', 'ground', TUB);
        if (n > 2 ? !ends || t < HISS - 0.3 || t > LEAVE : ends && t > LEAVE) s.prop(hot(what, 0), 'ground', [TUB[0] - 0.02, 0.52, TUB[2] + 0.03], { dir: [-0.08, -1, 0.03], edge: [0.9, 0.2, 0.3] }); // the last one cools down in there
        for (const [i, h] of hits.entries()) burst(s, [0.0, 0.975 + high, 0.93], t - h, n * 6 + i);
      });
    },
    cues: [
      ...[0, 1].map((i) => [FIRST[i]! / HEAT, (e: Scene) => { if (e.far < 0.5) e.audio.play('anvil', ...e.at(0, 0.95, 0.9), 0.20 + 0.06 * dice(e.n, e.seed), pace(e.n, i)); }] as const),
      [HISS / HEAT, (e) => { if (e.far > 0.5 || !done(e.n)) return; const at = e.at(TUB[0], 0.36, TUB[2]); e.audio.play('hiss', ...at, 0.15, 0.9); e.fx.poof(...at, 0.07, 0.1, 0.95); }],
      [0.72, (e) => { if (e.far > 0.5 || done(e.n)) return; const at = e.at(FIRE[0], 0.55, FIRE[2]); e.audio.play('ember', ...at, 0.07, 1.2); e.fx.sparkle(at[0], at[1], at[2], 2, [1, 0.42, 0.10]); }],
      [8.02 / HEAT, (e) => { if (e.far < 0.5 && !done(e.n)) e.audio.dig('metal', ...e.at(-0.1, 1, 0.9), 0.07); }],
    ],
  },
  // both hands draw the edge along the turning stone, one side and then the other, and the left foot keeps it going. Then a thumb finds out how sharp it is
  grind: {
    round: KEEN,
    pose(s, { u, since, m }) {
      const t = u * KEEN, kind = m.thing?.slice(m.thing.lastIndexOf('_') + 1) ?? '', { deep, along, left, both } = SHARP[kind] ?? BLADE, a = since * TURNS, pump = Math.sin(a), off = Math.max(spell(t, 3.55, 3.85, 4.05, 4.35), 1 - ramp(t, 0, 0.45)), dx = 0.085 * Math.sin((t - 0.5) * 4.2);
      const roll = both ? Math.PI * (ramp(t, 3.7, 4.2) + ramp(t, 7, 8)) : 0.24 * spell(t, 3.6, 4.2, 6.9, 7.4), c = Math.cos(roll), k = Math.sin(roll), edge: V3 = [0, LIES[1] * c - LIES[2] * k, LIES[2] * c + LIES[1] * k], y = EDGE[1] - deep * LIES[1] + 0.09 * off, z = EDGE[2] - deep * LIES[2] - 0.05 * off;
      s.foot(0, { x: 0.13, z: 0.34, y: 0.055 + 0.018 * pump, pitch: -0.10 - 0.10 * pump, firm: 0 }).foot(1, { x: -0.15, z: -0.10, turn: -0.35 });
      s.hip.set([-0.02, -0.055 - 0.004 * pump, 0.06]); s.trunk.set([deep > 0.2 ? 0.40 : 0.54, 0, 0]); s.gaze = 0; s.head.set([0.62, 0.10 * dx, 0.04]); s.jaw = 0.02;
      s.wield([dx - along, y, z], [1, 0, 0], edge, undefined, 0, [[0.7, -0.7, -0.2], [-0.8, -0.6, -0.2]]).reach(0, dx - along + left + 0.05 * off, y + 0.030 + 0.05 * off, z - 0.02, [0.8, -0.6, -0.2]);
      s.toward(spell(t, 6.8, 7.35, 8.85, KEEN), (o) => { // held up to the light, and the thumb goes along the edge
        const big = deep > 0.2, q = big ? keys(t, [7.3, 0.42], [8.35, 0.74], [8.9, 0.6]) : keys(t, [7.3, 0.25], [8.35, Math.min(0.60, left - 0.05)], [8.9, 0.50]), d = unit([0.90, 0.30, 0.18]), at: V3 = [-0.25, big ? 0.86 : 1.06, 0.33], e = unit(big ? [-0.30, 0.92, 0.10] : [-0.30, 0.84, -0.45]);
        o.foot(0, { x: 0.13, z: 0.34, y: 0.055 + 0.018 * pump, pitch: -0.10 - 0.10 * pump, firm: 0 });
        o.hip.set([-0.02, -0.02, 0]); o.trunk.set([0.06, 0.05, 0.02]); o.head.set([0.42, 0.55 * (q - 0.30), 0.10]);
        o.wield(at, d, e, undefined, 0, [[0.7, -0.7, -0.2], [-0.8, -0.6, -0.2]]).reach(0, at[0] + d[0] * q + e[0] * (deep + 0.02), at[1] + d[1] * q + e[1] * (deep + 0.02), at[2] + d[2] * q + e[2] * deep, [0.9, -0.4, -0.2]);
      });
      s.prop('grindwheel', 'ground', AXLE, { dir: [0, Math.cos(a), Math.sin(a)], edge: [1, 0, 0], moves: true }).prop('treadle', 'ground', [0.13, 0.012, 0.215], { dir: [0, 1, -0.10 - 0.10 * pump], edge: [1, 0, 0], moves: true });
      if (grinds(t)) s.prop('spark_line', 'ground', EDGE, { dir: [1, 0, 0], edge: [0, 1, 0], along: 0, size: 0.8 + 0.25 * Math.sin(t * 70), moves: true });
      if (grinds(t)) { const i = Math.floor(since * 24); s.prop(`spark_jet_${i % 3}`, 'ground', [0.03 * (dice(i, 0.3) - 0.5), EDGE[1] + 0.012, EDGE[2]], { dir: [0.12 * (dice(i, 0.1) - 0.5), 1, 0.16 * (dice(i, 0.6) - 0.5)], edge: [i % 2 ? 1 : -1, 0, 0], size: (0.82 + 0.3 * dice(i, 0.9)) * (i % 2 ? 1 : -1), moves: true }); }
      for (let i = Math.floor(since / 0.16); i > since / 0.16 - 4; i--) { // a few get further than the others
        const age = since - i * 0.16, p = dice(i, 0.1), q = dice(i, 0.5), v: V3 = [(p - 0.5) * 1.6, 1.3 + 0.6 * q, 2.1 + 0.7 * p], fall = 4.9 * age;
        if (age > 0.02 && grinds(t - age) && age < 0.3 + 0.3 * q) s.prop('spark', 'ground', [(q - 0.5) * 0.2 + v[0] * age, EDGE[1] + 0.01 + (v[1] - fall) * age, EDGE[2] + v[2] * age], { dir: [v[0], v[1] - 2 * fall, v[2]], edge: [1, 0, 0], moves: true });
      }
    },
    cues: [0.7, 1.45, 2.2, 2.95, 4.6, 5.35, 6.05].map((at, i) => [at / KEEN, (e: Scene) => e.audio.play('grind', ...e.at(0, 0.9, 0.75), (i % 2 ? 0.08 : 0.12) + 0.03 * dice(e.n + i, e.seed), 0.92 + 0.2 * dice(e.n * 7 + i, 0.4))] as const),
  },
  // on one knee in front of the fire: three pokes, then the hook rakes through the coals, and all the while a hand is in front of the face. Whoever has some leather works the bellows instead. `far` is by how much further away the fire is than in a forge, which begins where their cell ends
  stoke: {
    round: STOKES, bare: true,
    pose(s, { u, t: clock, m, seed, far }) {
      const t = u * STOKES, on = far > 0.5 ? 0 : far;
      kneel(s, 0.24).shift(0, 0, 0, on - 0.15).shift(1, 0, 0, on - 0.17); s.gaze = 0; s.hip[2] = on - 0.22;
      if (m.thing === 'hide') {
        const beat = t / 1.28, k = beat - Math.floor(beat), open = k < 0.55 ? ramp(k, 0, 0.55) : 1 - ramp(k, 0.58, 0.95), low = 0.14, gape = 0.24 + 0.40 * open, size = 1.25, J: V3 = [-0.03, 0.43, 0.36 + on], to = (a: number): V3 => [0, Math.sin(a), -Math.cos(a)], at = (a: number): V3 => [J[0], J[1] + to(a)[1] * 0.45, J[2] + to(a)[2] * 0.45];
        s.trunk.set([0.34 - 0.09 * open, -0.22, -0.02]); s.head.set([0.42 - 0.06 * open, 0.18, 0.03]); s.jaw = 0.05;
        s.reach(0, ...at(low), [0.9, -0.6, -0.3]).reach(1, ...at(low + gape), [-1, 0.1, -0.3]);
        const lay = (key: string, a: number) => s.prop(key, 'ground', J, { dir: to(a), edge: [1, 0, 0], size, moves: true });
        lay('bellows_low', low); lay('bellows_top', low + gape);
        for (const q of [0.2, 0.4, 0.6, 0.8]) lay('bellows_fold', low + gape * q);
        embers(s, clock, seed, 0.6 + 0.4 * (1 - open), on);
        return;
      }
      // the poker lies between two bars of the grate and turns around that place
      const poke = POKES.reduce((a, p) => a + spell(t, p - 0.28, p, p + 0.05, p + 0.30), 0), rake = spell(t, 2.6, 2.95, 4.3, 4.7), sway = Math.sin((t - 2.6) * 3.6) * rake, rest = spell(t, 4.7, 5.15, 5.75, STOKES);
      const d = unit([0.16 + 0.20 * sway, -0.44 + 0.07 * Math.abs(sway), 0.88]), out = 0.64 - 0.11 * poke + 0.06 * rest;
      s.trunk.set([0.24 + 0.07 * poke, -0.24 + 0.14 * poke - 0.10 * sway, 0.03]); s.head.set([0.36, -0.20 - 0.06 * sway, -0.06]); s.jaw = 0.03 + 0.05 * poke;
      s.reach(1, -0.082 - d[0] * out, 0.42 - d[1] * out, 0.55 + on - d[2] * out, [-0.8, -0.3, -0.5]).reach(0, 0.07 + 0.012 * Math.sin(clock * 3), 1.185 + 0.012 * Math.sin(clock * 2.3), 0.265 + on, [0.9, -0.5, -0.1]);
      s.toward(rest, (o) => { o.trunk.set([0.12, -0.10, 0]); o.head.set([0.10, 0, 0.06]); o.hand(0, keys(t, [5.0, -0.05], [5.75, 0.17]), 0.80, 0.245, [1, 0.25, 0.2]); });
      s.prop('poker', 'right', [0, 0, 0], { dir: d, edge: aside(d, 1.5 * sway) });
      embers(s, clock, seed, 0.25 + 0.75 * Math.min(1, poke + rake), on);
    },
    cues: [
      ...POKES.map((p, i) => [p / STOKES, (e: Scene) => {
        const at = e.at(0, 0.34, 0.66 + e.far);
        if (e.held === 'hide') { if (i === 1) return; e.audio.play('ember', ...at, 0.10, 0.75); return; }
        e.audio.dig(i % 2 ? 'stone' : 'metal', ...at, 0.08 + 0.04 * dice(e.n + i, e.seed)); e.fx.sparkle(at[0], at[1] + 0.1, at[2], 1, [1, 0.42, 0.10]);
      }] as const),
      [3.2 / STOKES, (e) => { const at = e.at(0, 0.55, 0.6 + e.far); e.audio.play('ember', ...at, 0.09, 1.05); e.fx.smoke(...at, 2, 0.30); }],
    ],
  },
  // three times three taps at the block in front of them, the dust is blown away, and a look from the side. Whoever has a stone works on that, on top of a stonecutter, until it looks like somebody
  carve: {
    round: CARVES, bare: true,
    pose(s, { u, n, m, seed }) {
      const t = u * CARVES, table = m.thing === 'stone', back = table ? -0.19 : -0.31, k = raised(t, TAPS, 0.5) * (TAPS.find((h) => t <= h) === undefined || TAPS.findIndex((h) => t <= h) % 3 === 0 ? 1 : 0.55), last = TAPS.findLast((h) => h <= t) ?? -9, hit = Math.exp(-(t - last) * 16) * (last > 0 ? 1 : 0);
      const high = table ? 0.90 : 0.83, wide = 0.16, a = [spot(n, 0, high, wide), spot(n, 1, high, wide), spot(n, 2, high, wide), spot(n + 1, 0, high, wide)] as const, p = path(t, [1.25, ...a[0]], [1.85, ...a[1]], [2.70, ...a[1]], [3.30, ...a[2]], [4.2, ...a[2]], [5.2, ...a[3]]), face = table ? 0.665 : 0.5;
      const c = unit([-0.30 - 0.6 * p[0], -0.50, 0.80]), tip: V3 = [p[0], p[1] - 0.006 * hit, face + 0.004], grip: V3 = [tip[0] - c[0] * 0.18, tip[1] - c[1] * 0.18, tip[2] - c[2] * 0.18];
      s.foot(0, { x: 0.15, z: 0.13 + back, turn: 0.15 }).foot(1, { x: -0.18, z: -0.12 + back, turn: -0.45 });
      s.hip.set([0.02, -0.045, 0.08 + back - 0.02 * k]); s.twist = -0.15; s.trunk.set([0.33 - 0.05 * k, -0.40 - 0.10 * k, 0.04]); s.gaze = 0; s.head.set([0.56 + 0.02 * hit, 0.05 + 0.3 * p[0], 0.10]); s.jaw = 0.03;
      // the mallet comes from the side and ends against the other end of the chisel
      const butt: V3 = [tip[0] - c[0] * 0.28, tip[1] - c[1] * 0.28, tip[2] - c[2] * 0.28], h = unit([0.80, 0.30, 0.49]), on: V3 = [butt[0] - c[0] * 0.06 - h[0] * 0.225, butt[1] - c[1] * 0.06 - h[1] * 0.225, butt[2] - c[2] * 0.06 - h[2] * 0.225];
      const ways: V3[] = [c, unit(mid(h, [0.20, 0.97, -0.10], Math.min(1, k)))];
      s.reach(0, ...grip, [0.9, -0.5, -0.3]).reach(1, ...mid(on, [-0.40, on[1] + 0.13, on[2] - 0.20], k), [-0.9, -0.4, -0.3]);
      change(s, spell(t, 4.25, 4.75, 5.35, 5.85), ways, (o) => { // blows
        const f = arc(t, 4.75, 5.35);
        o.hip.set([0.02, -0.10, 0.10 + back]); o.trunk.set([0.50 + 0.06 * f, -0.18, 0.03]); o.head.set([0.50, 0.14, 0.04]); o.jaw = 0.10 + 0.30 * f;
        o.reach(0, 0.27, 0.97, 0.36 + back, [0.9, -0.5, -0.3]).reach(1, -0.38, 0.88, 0.24 + back, [-0.9, -0.5, -0.4]);
        return [unit([-0.2, 0.25, 0.9]), unit([0.1, 0.35, 0.9])];
      });
      change(s, spell(t, 5.45, 6.0, 7.3, CARVES), ways, (o) => { // first from one side, then from the other one
        const q = keys(t, [5.9, 1], [6.35, 1], [6.85, -1]);
        o.foot(0, { x: 0.15, z: 0.13 + back, turn: 0.15 }); o.hip.set([0.045 * q, -0.01, -0.01 + back]); o.twist = 0; o.trunk.set([-0.02, -0.05 - 0.08 * q, -0.13 * q]); o.head.set([0.36, -0.12 * q, -0.22 * q]); o.jaw = 0;
        o.hand(0, 0.335, 0.10, 0.20, [0.9, -0.4, -0.6]).hand(1, -0.34, 0.06, 0.17, [-0.9, -0.4, -0.6]);
        return [unit([-0.15, 0.45, 0.85]), unit([0.05, 0.55, 0.8])];
      });
      s.prop('mason_chisel', 'left', [0, 0, 0], { dir: ways[0]!, edge: aside(ways[0]!) }).prop('mason_mallet', 'right', [0, 0, 0], { dir: ways[1]! });
      if (table) { // the piece gets another shape while the dust is flying
        const step = Math.min(4, n + (t > 5.0 ? 1 : 0));
        s.prop('mason_banker', 'ground', [0, 0.5625, 0.815]).prop(step ? `sculpture_${seed < 0.5 ? 'cat' : 'bust'}_${step - 1}` : 'sculpture_raw', 'ground', [0, 0.675, 0.815]);
      }
    },
    cues: [
      ...TAPS.map((h, i) => [h / CARVES, (e: Scene) => {
        const table = e.held === 'stone', [x, y] = spot(e.n, Math.floor(i / 3), table ? 0.90 : 0.83, 0.16), at = e.at(x, y, table ? 0.65 : 0.49), v = table ? B.STONE : e.voxel(0, 0.5, 1);
        e.audio.play('clank', ...at, (i % 3 === 2 ? 0.07 : 0.045) + 0.02 * dice(e.n * 9 + i, e.seed), 1.5 + 0.3 * dice(e.n * 9 + i, 0.4)); e.audio.dig('stone', ...at, i % 3 === 2 ? 0.13 : 0.07); e.fx.peck(...at, -e.ahead[0], 0.5, -e.ahead[1], v || B.STONE, i % 3 === 2 ? 4 : 2);
      }] as const),
      [4.95 / CARVES, (e) => { const table = e.held === 'stone', at = e.at(0, table ? 0.95 : 0.85, table ? 0.67 : 0.50); e.audio.play('hiss', ...at, 0.035, 2.4); e.fx.dust(...at, table ? B.PLASTER : e.voxel(0, 0.5, 1) || B.STONE, 5); }],
    ],
  },
  // a wall is mended, brick by brick: mortar from the board, a bed of it on the wall, the brick from the pile, and a few taps with the handle. With limewash or the like in their hands they only put that on, in wide strokes
  lay: {
    round: LAYS, bare: true,
    pose(s, { u, n, m }) {
      const t = u * LAYS, wash = m.thing && m.thing in WASHES ? m.thing : null, kind = m.thing && STONES.has(m.thing) ? 'stone' : 'brick', what = wash ?? 'mortar';
      s.foot(0, { x: 0.16, z: 0.02, turn: 0.25 }).foot(1, { x: -0.17, z: -0.13, turn: -0.30 }); s.gaze = 0;
      if (wash) { washes(s, t, n, wash); s.reach(0, ...BOARD, [0.9, -0.6, -0.4]); } else { bricks(s, t, n, kind); s.prop(`${kind}_pile`, 'ground', [-0.46, 0, 0.27]); }
      s.prop(`${what}_board`, 'left', [0, 0, 0], { edge: [0.95, 0, 0.3] }).prop(`${what}_tub`, 'ground', [0.46, 0, 0.16]);
    },
    cues: [
      [0.3 / LAYS, (e) => e.audio.dig('gravel', ...e.at(0.2, 1.05, 0.25), 0.07)],
      ...STROKES.map((h, i) => [(h + 0.1) / LAYS, (e: Scene) => { if (washed(e)) e.audio.play('brush', ...e.at(-0.2, 1, 0.5), 0.07 + 0.03 * dice(e.n * 6 + i, e.seed), 0.75 + 0.15 * dice(e.n * 6 + i, 0.2)); }] as const),
      ...[1.45, 2.2, 8.3].map((h, i) => [h / LAYS, (e: Scene) => { if (!washed(e)) e.audio.play('brush', ...e.at(-0.2, 1.15, 0.5), i > 1 ? 0.05 : 0.08, 0.7 + 0.1 * i); }] as const),
      [GRAB / LAYS, (e) => { if (!washed(e)) e.audio.place('stone', ...e.at(-0.4, 0.3, 0.3), 0.08); }],
      [5.55 / LAYS, (e) => { if (!washed(e)) e.audio.place('stone', ...e.at(-0.2, 1.15, 0.5), 0.13); }],
      ...KNOCKS.map((h, i) => [h / LAYS, (e: Scene) => { if (!washed(e)) e.audio.play('tap', ...e.at(-0.2, 1.15, 0.5), 0.10 + 0.05 * dice(e.n * 3 + i, e.seed), 0.9 + 0.1 * i); }] as const),
    ],
  },
  // the shuttle flies from hand to hand, and after each time the beater comes twice. At a loom it lies in front of them; where something is `far` metres high, a small frame stands on that
  weave: {
    round: WEAVES, bare: true,
    pose(s, { u, m, far, seed }) {
      const t = u * WEAVES, c = dye(m.thing, seed, ['russet', 'ochre', 'teal', 'indigo', 'moss', 'rose']), frame = far > 0.4, own = frame ? 'frame' : 'loom', at = (x: number, up: number, off: number): V3 => (frame ? [x, far + 0.22 + up, 0.66 - off] : [x, 0.818 + off, 0.79 + up]), along: { dir: V3; edge: V3 } = { dir: frame ? [0, 1, 0] : [0, 0, 1], edge: [1, 0, 0] };
      const beat = THROWS.flatMap((a) => BEATS.map((b) => a + b)).reduce((k, h) => Math.max(k, t < h ? clamp((t - h + 0.17) / 0.17, 0, 1) ** 2 : 1 - ramp(t, h, h + 0.2)), 0), B0 = 0.10 * (1 - beat), take = 0.03 * ramp(t, 5.0, 5.8), look = spell(t, 4.6, 5.0, 5.6, 6.1);
      const rest: V3 = frame ? [0.41, -0.17, 0.05] : [0.385, -0.145, 0.035], left = (t - THROWS[0] - FLIES + WEAVES) % WEAVES, right = (t - THROWS[1] - FLIES + WEAVES) % WEAVES, l = handles(left, THROWS[1] - THROWS[0] - FLIES, rest), r = handles(right, WEAVES - THROWS[1] + THROWS[0] - FLIES, rest);
      const grip = (a: number, b: number, c: number, d: number) => spell(t, a, b, 2.02, 2.26) + spell(t, c, d, 4.52, 4.8), gl = grip(1.02, 1.24, 3.0, 3.5), gr = grip(0.5, 1.0, 3.54, 3.76);
      // where the shuttle is: in the left hand, in the right one, or between them
      const way = t < THROWS[0] ? 1 : t < THROWS[1] ? ramp01((t - THROWS[0]) / FLIES) : 1 - ramp01((t - THROWS[1]) / FLIES), from = mid([-r[0] + 0.07, r[1], r[2]], [l[0] - 0.07, l[1], l[2]], t < THROWS[0] ? 0 : way), fly = way * (1 - way) * 4 * (t >= THROWS[0] ? 1 : 0), shuttle = at(from[0], from[1] + 0.03 * fly, from[2] - 0.030 * fly - 0.02);
      const lean = frame ? 0.16 + clamp(1 - far, 0, 0.3) : 0.52, pull = (gl + gr) / 2;
      s.foot(0, { x: 0.15, z: 0.12, turn: 0.10 }).foot(1, { x: -0.15, z: -0.06, turn: -0.20 }); s.hip.set([0.10 * shuttle[0] * (1 - pull), (frame ? -0.02 : -0.045) - 0.02 * pull * beat, (frame ? 0.10 : 0.15) - 0.06 * pull * beat]);
      s.trunk.set([lean + 0.05 * pull * (1 - 3 * beat), 0.40 * shuttle[0] * (1 - pull), 0.10 * shuttle[0] * (1 - pull)]); s.gaze = 0; s.head.set([(frame ? 0.34 : 0.72) - 0.10 * look, 0.40 * shuttle[0] * (1 - 0.7 * pull), 0.14 * look]); s.jaw = 0.02;
      const bar = (i: 0 | 1, h: V3, g: number) => s.reach(i, ...mid(at(h[0] * (i ? -1 : 1), h[1], h[2]), frame ? [i ? -0.23 : 0.23, far + 0.22 + B0 + 0.13, 0.595] : [i ? -0.23 : 0.23, 0.958, 0.765 + B0], g), [i ? -0.9 : 0.9, -0.5, -0.3]);
      bar(0, l, gl); bar(1, r, gr);
      s.toward(look, (o) => { const k = Math.sin((t - 4.9) * 5); o.reach(0, ...at(0.05 + 0.11 * k, frame ? -0.05 : 0.005, 0.05), [0.9, -0.3, -0.3]); }); // strokes over it
      if (frame) s.prop('weave_frame', 'ground', [0, far, 0.66]);
      s.prop(`${own}_cloth_${c}`, 'ground', at(0, 0, 0), along).prop(`${own}_rows_${c}`, 'ground', at(0, -take, 0), { ...along, moves: take > 0 && take < 0.03 }).prop('weave_beater', 'ground', frame ? [0, far + 0.22 + B0, 0.625] : [0, 0.823, 0.79 + B0], { moves: true });
      THROWS.forEach((a, i) => { if (t > a + FLIES) s.prop(i ? `weft_own_${c}` : `weft_${c}`, 'ground', at(0, (t < a + BEATS[0] ? Math.min(0.06, B0) : 0) + 0.015 * i - take, 0), { ...along, moves: t < a + BEATS[0] + 0.1 || take > 0 }); });
      s.prop(`shuttle_${c}`, 'ground', shuttle, { dir: frame ? [0, 0.3, -1] : [0, 1, 0], edge: [1, 0, 0], moves: true });
    },
    cues: THROWS.flatMap((a, i) => [
      [a / WEAVES, (e: Scene) => e.audio.play('whisk', ...e.at(0, 1, 0.7), 0.045, 1.25 + 0.2 * dice(e.n * 2 + i, e.seed))] as const,
      [(a + FLIES) / WEAVES, (e: Scene) => e.audio.place('wood', ...e.at(i ? -0.35 : 0.35, 1, 0.7), 0.06 + 0.02 * dice(e.n * 2 + i, e.seed))] as const,
      ...BEATS.map((b, j) => [(a + b) / WEAVES, (e: Scene) => e.audio.play('knock', ...e.at(0, 1, 0.8), (j ? 0.07 : 0.045) + 0.02 * dice(e.n * 4 + i * 2 + j, e.seed), 1.25 + 0.1 * dice(e.n, 0.6))] as const),
    ]),
  },
  // a spindle on a thread: a twirl, and it sinks while the wool from the distaff becomes a thread; then that is wound up. Their legs do whatever they like meanwhile
  spin: {
    round: SPINS, bare: true,
    pose(s, { u, n, m, seed, sit, busy, t: clock }) {
      const t = u * SPINS, c = dye(m.thing, seed, ['white', 'rose', 'white', 'ochre', 'teal']), len = keys(t, [0.45, 0.15], [4.8, 0.44], [5.35, 0.44], [7.5, 0.15]), x = clamp((t - 0.45) / 4.9, 0, 1), turned = 2 * Math.PI * (15 * (1 - (1 - x) ** 1.7) + 6 * ramp(t, 5.2, 7.7)), draws = Math.sin((t - 1.2) * 4.4) * spell(t, 1.1, 1.5, 4.0, 4.5), free = spell(t, 0.55, 1.2, 4.55, 5.3), wind = spell(t, 5.2, 5.5, 7.2, 7.6);
      const l: V3 = path(t, [0.5, 0.10, 0.45, 0.345], [4.8, 0.11, 0.50, 0.345], [5.4, 0.02, 0.59, 0.285], [7.5, 0.09, 0.47, 0.345], [SPINS, 0.10, 0.45, 0.345]), flick = arc(t, 0.34, 0.66);
      s.trunk[0]! += 0.05 + 0.03 * wind; s.trunk[1]! += 0.18 + 0.26 * sit; s.trunk[2]! += 0.02 * Math.sin(clock * 0.9); s.gaze = 0.35 * busy; s.head.set([(0.44 + 0.50 * (len - 0.15) - 0.10 * wind) * (1 - 0.55 * busy), (0.10 + 0.14 * sit) * (1 - busy), 0.07 * free + 0.03 * Math.sin(clock * 0.7)]);
      if (!busy) s.hip[0]! += 0.018 * Math.sin(clock * 0.5) * (1 - sit);
      s.hand(0, l[0], l[1] + 0.012 * draws, l[2], [0.9, -0.55, -0.2]);
      const holds: V3 = [l[0] - 0.055 - 0.10 * flick + 0.018 * wind * Math.cos(turned * 0.5), l[1] - len - 0.035, l[2] - 0.005 + 0.02 * flick + 0.018 * wind * Math.sin(turned * 0.5)], pulls: V3 = [l[0] - 0.085 - 0.02 * draws, l[1] + 0.02 + 0.045 * draws, l[2] + 0.02];
      s.hand(1, ...mid(holds, pulls, free), [-0.9, -0.5, -0.3]);
      const size = Math.min(3, n + (t > 6.4 ? 1 : 0)), sway = 0.03 * free;
      s.prop(`distaff_${c}`, 'trunk', [0.235, 0.15, 0.02], { dir: [0.19, 0.86, 0.34], edge: [1, 0, -0.3] }).prop(`spindle_${c}_${size}`, 'left', [sway * Math.sin(clock * 2.2), -len, sway * Math.cos(clock * 1.9)], { dir: [-sway * Math.sin(clock * 2.2), 1, -sway * Math.cos(clock * 1.9)], edge: [Math.cos(turned), 0, Math.sin(turned)] });
      s.cord(upon(s, [0.235 + 0.19 * 0.62 - 0.05, 0.15 + 0.86 * 0.62, 0.02 + 0.34 * 0.62 + 0.05]), 'left', 1.02).cord('left', 'left', 1.001, false, [sway * Math.sin(clock * 2.2), -len, sway * Math.cos(clock * 1.9)]);
    },
    cues: [[0.46 / SPINS, (e) => e.audio.play('spin', ...e.hand(1), 0.045, 1.5 + 0.25 * dice(e.n, e.seed))], [5.5 / SPINS, (e) => e.audio.play('cloth', ...e.hand(1), 0.05, 1.4)]],
  },
};
