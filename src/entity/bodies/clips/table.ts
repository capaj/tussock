import { TAU, clamp, lerp } from '../../../core/math.ts';
import { BREWED, HANGS, OPEN, PAGE, SHAFT, onPage } from '../../../render/props/table.ts';
import * as B from '../../../world/blocks.ts';
import type { Act } from '../../acts.ts';
import type { V3 } from '../../flesh.ts';
import type { Beat, Clip, Scene } from '../clips.ts';
import { bent, carry, turn, vec } from '../limbs.ts';
import { HIPS, type Stance, type Where } from '../stance.ts';
import { arc, dice, keys, mid, path, ramp, soft, spell } from '../timing.ts';
import { kneel } from './woods.ts';

/*
 * At a table, at a hearth, or with something in the lap. Whoever works on top of a block that stands in front of them has its near edge half a metre
 * ahead, and `far` says how high its top is above their feet, in metres: 1 for a stove, a smoker or a workbench, 0.81 for a table. Without it they have
 * the thing in their left arm, or in their lap while they sit.
 */

const m = turn(), q = vec(), BOTH = [0, 1] as const, out = (i: number) => (i ? -1 : 1);
const unit = ([x, y, z]: V3): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
/** How high the top is they work on, or 0 if they have it in their arm or in their lap. */
const top = (b: Beat) => (b.far > 0.3 ? b.far : 0);
/** A place seen from the hips, as it is seen from between the feet while the trunk is as it is now. */
function outside(s: Stance, x: number, y: number, z: number): V3 { bent(m, s.trunk[0]!, s.trunk[1]!, s.trunk[2]!); carry(q, m, x, y, z); return [q[0]! + s.hip[0]!, q[1]! + HIPS + s.hip[1]!, q[2]! + s.hip[2]!]; }
/** Bends somebody over a top that high, as far as their hands need to get there. On their feet they stand with one of them a little ahead; whoever sits only leans forward. */
function over(s: Stance, b: Beat, h: number, more = 0, yaw = 0) {
  if (b.sit < 0.5) { s.foot(0, { x: 0.15, z: 0.07, turn: 0.14 }).foot(1, { x: -0.16, z: -0.09, turn: -0.28 }); s.hip.set([0.012 * Math.sin(b.t * 0.6 + b.seed * 9), -0.03, 0.11]); s.twist = 0; s.trunk.set([0.35 + (1 - h) * 1.05 + more, yaw, 0]); } else s.trunk.set([0.42 + more, yaw, 0]);
  s.gaze = 0;
}
/** A thing that lies or stands somewhere: where its own middle at the bottom is, where its left side is and where its top points, both of them one long. */
interface Lies { on: Where; at: V3; left: V3; up: V3; size: number }
/** Where a place on such a thing is, which is so many metres to its left, up and towards its front. */
function spotOn({ at, left: l, up: u, size: k }: Lies, x: number, y: number, z: number): V3 {
  const f: V3 = [l[1] * u[2] - l[2] * u[1], l[2] * u[0] - l[0] * u[2], l[0] * u[1] - l[1] * u[0]];
  return [0, 1, 2].map((i) => at[i]! + (l[i]! * x + u[i]! * y + f[i]! * z) * k) as V3;
}
/** A page on its way from the right to the left side of an open book, 0..1, which is to be seen as long as it is on its way. It bends, because its outer half is behind. Gives back where its outer edge is when it has got as far as `held`, `high` metres from the lower one. */
function leafs(s: Stance, book: Lies, k: number, held = k, key = 'leaf', w = 0.08, high = 0.05, rise = OPEN): V3 {
  const way = (t: number): V3 => { const a = lerp(Math.PI - rise, rise, soft(t)); return [Math.cos(a), 0, -Math.sin(a)]; }, halves = (t: number): [V3, V3] => [way(t * 1.3), way(t * 1.3 - 0.3)], o: V3 = [0.002, 0.006, -0.027], zero = spotOn(book, 0, 0, 0), [one, two] = halves(k), [a, c] = halves(held);
  if (k > 0 && k < 1) for (const [at, d] of [[o, one], [plus(o, one, w), two]] as const) s.prop(key, book.on, spotOn(book, ...at), { dir: book.up, edge: plus(spotOn(book, ...d), zero, -1), size: book.size, moves: true });
  return spotOn(book, ...plus(plus(plus(o, a, w), c, w), [0, high, 0]));
}

/** When the two lines of a round are written, and how far up the feather the fist has it. */
const LINES = [[0.13, 0.44], [0.48, 0.79]] as const, HELD = 0.115;
/** When the cleaver comes down. Each time there is a slice more, but for the last one it takes two blows. */
const CUTS = [0.100, 0.212, 0.324, 0.436, 0.542, 0.604];
/** When an arrow is let go, and how many metres it gets in a second: not as many as a real one, or nobody would see it. */
const LOOSE = 0.585, SPEED = 15;

export const TABLES: Partial<Record<Act, Clip>> = {
  // on a sheet of paper, or with a book in their hands on one that lies on the slope of a lectern, of which `far` is how high its middle is. Without a top
  // to write on they have a book of their own. Two lines a round, and a page in three
  write: {
    round: 11.5, bare: true,
    pose(s, b) {
      const { u, n, t, sit, seed } = b, h = top(b), third = n % 3, tilt = h > 0.85 && h < 0.91 ? 0.36 : 0;
      const thinks = third === 0 ? spell(u, 0.82, 0.875, 0.945, 0.995) : 0, reads = third === 1 ? spell(u, 0.82, 0.87, 0.945, 0.99) : 0, blows = third === 2 ? spell(u, 0.80, 0.835, 0.865, 0.90) : 0, away = third === 2 ? ramp(u, 0.90, 0.965) : 0;
      if (h) over(s, b, h, 0.10 * blows - 0.20 * thinks - 0.08 * reads, 0.14 - 0.24 * arc(u, 0.89, 1) * (third === 2 ? 1 : 0)); else { s.trunk[0]! += 0.07 + 0.12 * blows - 0.10 * thinks; s.gaze = 0; }
      // what they write on
      const lap = soft(sit), sheet: Lies = { on: 'ground', at: [-0.055, h + 0.002, tilt ? 0.625 : 0.642], left: [1, 0, 0], up: [0, Math.cos(tilt), -Math.sin(tilt)], size: 1 };
      const book: Lies = { on: 'trunk', at: mid([0.05, 0.205, 0.245], b.m.seat ? [0.03, 0.055, 0.215] : [0.02, 0.145, 0.205], lap), left: [1, 0, 0], up: unit(mid([0, 0.62, 0.78], b.m.seat ? [0, 0.50, 0.87] : [0, 0.66, 0.75], lap)), size: 1 };
      const spot = (x: number, y: number, up: number): V3 => (h ? spotOn(sheet, PAGE.wide * (0.5 - x), 0.008 + up, PAGE.deep * (0.5 - y)) : spotOn(book, ...onPage(x, y, up))), face: V3 = h ? sheet.up : ((o) => plus(spotOn(book, 0, 0, -1 / book.size), o, -1))(book.at), down: V3 = h ? [0, Math.sin(tilt), Math.cos(tilt)] : book.up;
      // where the nib is: from the ink to one line, to the next one, and up from the paper
      const i = u < 0.46 ? 0 : 1, [from, till] = LINES[i]!, p = clamp((u - from) / (till - from), 0, 1), row = (k: number) => (third * 2 + k) / (PAGE.lines - 1), busy = soft(Math.min(p, 1 - p) * 14), words = Math.min(PAGE.words, Math.floor(p * PAGE.words + 0.2)) + (third * 2 + i) * PAGE.words;
      const ink: V3 = h ? [-0.285, h + (tilt ? 0.02 : 0.068), 0.645] : mid([-0.165, 0.055, 0.175], [-0.215, 0.06, 0.15], lap), rest = spot(0.55, 0.5, 0.055), dip: V3 = [ink[0], ink[1] + 0.10, ink[2]];
      const pen = u < from && !i ? path(u, [0, ...rest], [0.035, ...dip], [0.052, ...ink], [0.066, ...ink], [0.088, ...dip], [0.128, ...spot(0, row(0), 0.004)]) : p < 1 ? (p > 0 ? spot(p, row(i) + busy * 0.045 * Math.sin(t * 36), 0.006 * Math.max(0, Math.sin(p * PAGE.words * Math.PI * 2 - 1.2)) ** 3) : path(u, [0.44, ...spot(1, row(0), 0)], [0.46, ...spot(0.5, row(0.5), 0.03)], [0.48, ...spot(0, row(1), 0)])) : i ? path(u, [0.79, ...spot(1, row(1), 0)], [0.83, ...rest], [1, ...rest]) : path(u, [0.44, ...spot(1, row(0), 0)], [0.46, ...spot(0.5, row(0.5), 0.03)], [0.48, ...spot(0, row(1), 0)]);
      const lean = unit([-0.56 + 0.09 * busy * Math.sin(t * 29), face[1] * 0.8 - down[1] * 0.10, face[2] * 0.8 - down[2] * 0.10 + 0.06 * busy * Math.sin(t * 23)]);
      // the feather goes to the chin while they think, and taps against it
      const chin: V3 = [-0.155, 0.555 + 0.008 * Math.sin(t * 8), 0.255], way = unit(mid(lean, [0.36, 0.92, -0.02], thinks)), nib = mid(pen, plus(h ? outside(s, ...chin) : chin, way, -HELD), thinks), hand = plus(nib, way, HELD);
      if (h) s.reach(1, ...hand, [-0.7, -0.6, -0.4]); else s.hand(1, ...hand, [-0.7, -0.6, -0.4]);
      s.prop('quill', h ? 'ground' : 'trunk', nib, { dir: way, edge: [0.35, 0, 0.9], size: 1.2, moves: true });
      // the left hand holds the paper, and lays a full sheet aside
      const full = third === 2 && u > 0.90, pile = Math.floor(n / 3), aside = plus(mid([0, 0, 0], [0.335, 0.007 * Math.min(4, pile), 0], away), sheet.up, 0.05 * arc(away, 0, 1)), back = full ? 1 - ramp(u, 0.965, 1) : 0;
      if (h) {
        const k = full ? (u < 0.965 ? aside : plus([0, 0, 0], [0.335, 0.03, 0], back)) : ([0, 0, 0] as V3);
        s.reach(0, ...plus(plus(spot(-0.17, 0.72, 0.035), k), [0.01, 0, -0.07], Math.max(thinks, reads * 0.5)), [0.8, -0.5, -0.4]);
        s.prop(`sheet_${full ? 0 : words}`, 'ground', sheet.at, { dir: sheet.up });
        if (full) s.prop('sheet_30', 'ground', plus(sheet.at, aside), { dir: sheet.up, edge: [1, 0, -0.10 * away], moves: true });
        if (pile) s.prop(`pile_${Math.min(4, pile - 1)}`, 'ground', plus(sheet.at, [0.335, 0, 0]), { dir: sheet.up, edge: [1, 0, -0.10] });
        if (!tilt) s.prop('inkwell', 'ground', [ink[0], h, ink[2]]);
      } else {
        s.hand(0, ...mid([0.075, 0.215, 0.375], b.m.seat ? [0.205, 0.105, 0.30] : [0.20, 0.235, 0.275], lap), [0.8, -0.7, -0.3]);
        s.prop(`notebook_${full ? 0 : words}`, book.on, book.at, { dir: book.up, edge: book.left, size: book.size }).prop('ink_horn', 'trunk', plus(ink, [0, 0, 0]));
        if (full && u < 0.975) leafs(s, book, away);
      }
      s.head.set([(h ? 0.80 : 0.60) + 0.14 * blows - 0.95 * thinks - 0.10 * reads + 0.03 * Math.sin(reads * 9), (h ? -0.10 : -0.06) + (0.5 - p) * 0.16 * (u < 0.8 ? 1 : 0) * ramp(u, 0.1, 0.16) + 0.36 * thinks + 0.16 * Math.sin(reads * 12) * reads, 0.03 + 0.10 * thinks]);
      s.jaw = 0.02 + 0.10 * blows + 0.05 * thinks * Math.max(0, Math.sin(t * 7 + seed));
    },
    cues: [[0.055, (e) => e.audio.play('drip', ...e.hand(1), 0.10, 0.8)], [0.15, (e) => scratch(e, 1)], [0.27, (e) => scratch(e, 1.15)], [0.50, (e) => scratch(e, 0.95)], [0.64, (e) => scratch(e, 1.1)], [0.91, (e) => { if (e.n % 3 === 2) e.audio.play('page', ...e.hand(0), 0.22); }]],
  },
  // in a book that they hold with both hands or have on their thighs, or in a letter if that is what they hold. With a top in front of them it is the book on
  // a lectern, whose middle is that high, and they only turn its pages. Whoever has listeners reads aloud
  read: {
    round: 9, bare: true,
    pose(s, b) {
      const { u, n, t, sit, seed, m: { beg, seat, thing } } = b, h = top(b), letter = !h && thing === 'paper', lap = soft(sit), luck = dice(n, seed), turns = letter ? 0 : ramp(u, 0.775, 0.90);
      const nods = n % 4 === 1 ? spell(u, 0.60, 0.63, 0.69, 0.73) * Math.sin(u * 190) : 0, laughs = luck < 0.34 ? spell(u, 0.40, 0.44, 0.54, 0.60) : 0, looks = (luck > 0.72 ? spell(u, 0.42, 0.47, 0.56, 0.62) : 0) + (letter ? spell(u, 0.78, 0.84, 0.93, 0.99) : 0), shake = laughs * Math.sin(t * 24), tells = beg * spell((t / 5.2 + seed * 3) % 1, 0.10, 0.20, 0.46, 0.56);
      const book: Lies = h ? { on: 'ground', at: [0, h - 0.039, 0.516], left: [1, 0, 0], up: [0, 0.352, 0.936], size: 1 } : { on: 'trunk', at: mid([0, 0.255, 0.285], seat ? [0, 0.075, 0.240] : [0, 0.165, 0.200], lap), left: [1, 0, 0], up: unit(mid([0, 0.66, 0.75], seat ? [0, 0.62, 0.78] : [0, 0.76, 0.65], lap)), size: 1.12 };
      if (letter) book.at[1] += 0.07 * lap;
      if (h) { if (sit < 0.5) s.hip[2]! += 0.07; s.trunk[0]! += 0.30; } else { book.at[1] += 0.006 * shake - (letter ? 0.07 : 0.03) * looks; s.trunk[0]! += 0.05; }
      s.trunk[0]! += 0.03 * shake - 0.10 * laughs - 0.06 * looks; s.gaze = 0.25 * looks + 0.3 * tells;
      // line after line, first on the left page and then on the right one
      const line = (u < 0.37 ? u / 0.37 : (u - 0.37) / 0.37) * 6, x = line - Math.floor(line), side = letter ? 0 : u < 0.37 ? 1 : -1, eyes = spell(u, 0, 0.03, 0.74, 0.79);
      s.head.set([(h ? 0.60 : 0.46) + 0.10 * eyes * clamp(line / 6, 0, 1) + 0.16 * nods - 0.38 * laughs - 0.62 * looks - 0.30 * tells, eyes * ((h ? 0.24 : 0.13) * side + 0.11 * (1 - 2 * soft(x < 0.86 ? x / 0.86 : (1 - x) / 0.14))) * (1 - looks) + 0.40 * looks * (seed < 0.5 ? 1 : -1), 0.03 * Math.sin(t * 0.6 + seed * 8) + 0.05 * laughs + 0.12 * looks]);
      s.jaw = 0.02 + 0.30 * laughs * (0.6 + 0.4 * Math.sin(t * 24)) + 0.24 * beg * Math.max(0, Math.sin(t * 9.1 + seed * 5)) * Math.max(0, 0.35 + Math.sin(t * 2.3));
      if (h) for (const i of BOTH) s.reach(i, out(i) * 0.345, h + 0.015, 0.50, [out(i) * 0.8, -0.5, -0.5]);
      else if (letter) { const c = spotOn(book, 0, 0.14, 0); s.prop('letter', 'trunk', c, { dir: book.up }); for (const i of BOTH) s.hand(i, ...plus(spotOn(book, out(i) * 0.105, 0.045, 0.012), [0, 0, 0]), [out(i) * 0.7, -0.9, -0.3]); }
      else { s.prop(`open_book_${Math.floor(seed * 4)}`, book.on, book.at, { dir: book.up, edge: book.left, size: book.size }); for (const i of BOTH) s.hand(i, ...spotOn(book, out(i) * 0.145, 0.060, 0.018), [out(i) * 0.7, -0.9, -0.3]); }
      // the right hand takes the page by its edge, carries it over, and lets it fall
      const k = letter ? 0 : spell(u, 0.71, 0.775, 0.84, 0.95);
      if (k > 0) {
        const edge = h ? leafs(s, book, turns, Math.min(turns, 0.55), 'folio', 0.15, 0.06, 0.03) : leafs(s, book, turns, Math.min(turns, 0.62)), at = plus(edge, h ? [-0.02, 0.03, 0] : [-0.035, 0.015, 0.01]);
        if (h) { const c = s.where(1); s.reach(1, ...at, [-0.8, -0.3, -0.5]); s.hand(1, ...mid(c, s.where(1), k), [-0.8, -0.5, -0.4]); } else s.hand(1, ...mid(s.where(1), at, k), [-0.8, -0.7, -0.2]);
      }
      if (tells > 0.01) s.hand(1, ...mid(s.where(1), [-0.335, 0.50 + 0.03 * Math.sin(t * 5), 0.26], tells), [-0.7, -0.9, 0]);
    },
    cues: [[0.79, (e) => { if (e.held !== 'paper') e.audio.play('page', ...e.hand(1), 0.26, 0.95 + 0.1 * e.seed); }]],
  },
  // a joint on a board: slice after slice falls over to the right, then all of them go to the others on a tray, and the next joint comes out of a bag. Without
  // a top to work on there is a block in front of them
  cleave: {
    round: 11, bare: true,
    pose(s, b) {
      const { u, n, t, far } = b, own = far < 0.6, h = own ? 0.79 : far, done = CUTS.filter((c) => u >= c).length, last = CUTS[done - 1] ?? -1, next = CUTS[done] ?? 2, since = (u - last) * 11, before = (next - u) * 11, cut = Math.min(done, 4) + (done > 5 ? 1 : 0);
      // how far up the blade is: it stays in the wood for a moment, hovers, goes up over the shoulder and comes down
      const up = before < 0.17 ? 1 - ((0.17 - before) / 0.17) ** 1.5 : Math.max(0.24 * ramp(since, 0.14, 0.42), ramp(before, Math.min(0.70, (next - last) * 11 - 0.14), 0.26)), jolt = since < 0.25 ? Math.sin(since * 55) * (0.25 - since) * 0.05 : 0;
      const scrapes = spell(u, 0.630, 0.660, 0.735, 0.765), waits = spell(u, 0.755, 0.800, 0.955, 0.995), bag = spell(u, 0.775, 0.825, 0.840, 0.905), swipe = ramp(u, 0.665, 0.735);
      if (own) s.prop('chopping_block', 'ground', [0, 0, 0.70]);
      over(s, b, h, -0.04 - 0.16 * up * (1 - waits) - 0.10 * waits + 0.05 * arc(since, 0, 0.3), 0.12 - 0.30 * up * (1 - waits) + 0.16 * waits);
      s.trunk[2] = 0.05 * up; s.hip[1]! += 0.02 * up - 0.03 * arc(since, 0, 0.3);
      // the joint is pushed on by one slice after every blow
      const AT = 0.02, Z = 0.645, board = h + 0.032, push = cut === 4 && done === 5 ? 1 : done ? ramp(since, 0.30, 0.62) : ramp(u, 0.02, 0.06), pushed = cut < 5 ? push : 0;
      const fetched = outside(s, 0.26, 0.02, -0.24), down: V3 = [AT - 0.031 * pushed, board, Z], long = 0.25 - 0.031 * cut, joint: V3 = bag ? mid(down, [fetched[0], fetched[1] - 0.10, fetched[2]], bag) : down; joint[1] += 0.14 * arc(bag, 0, 1);
      s.prop('chopping_board', 'ground', [0, h, Z]).prop('meat_tray', 'ground', [-0.375, h, Z]).prop(u > 0.832 ? 'joint_0' : `joint_${cut}`, 'ground', joint, { edge: [1, 0, -1.3 * bag], moves: true });
      for (let i = 0; i < cut; i++) { // they lie against each other like shingles, and the first one is flat
        const on = i < 4 ? i : 5, age = (u - CUTS[on]!) * 11, a = (i ? 1.12 : 1.50) * Math.min(1, age / 0.24) ** 2, x = AT - 0.016 - 0.031 * (cut - 1 - i + pushed + (cut > 4 && i < 4 ? 0 : 0)) - 0.235 * swipe;
        if (swipe < 1) s.prop('slice', 'ground', [x, board + 0.010 * Math.sin(a) + 0.004 * i, Z], { dir: [-Math.sin(a), Math.cos(a), 0], edge: [Math.cos(a), Math.sin(a), 0], moves: true });
      }
      // the blade: in the meat, over the right shoulder, behind the slices that it pushes to the others, and upright while it waits
      const low: V3 = [AT, h + 0.155 + jolt, Z - 0.185], high = outside(s, -0.40, 0.85, 0.04), idle = outside(s, -0.33, 0.24 + 0.01 * Math.sin(t * 2), 0.27), fist = mid(mid(plus(mid(low, high, up), [0, 0.05, 0.16], arc(up, 0, 1)), [AT + 0.005 - 0.215 * swipe, h + 0.150, Z - 0.20], scrapes), idle, waits);
      const dir = unit(mid(mid(mid([0, -0.16, 0.98], [0.10, 0.80, -0.60], up), [-0.10, -0.14, 0.98], scrapes), [-0.14, 0.94, 0.30], waits)), edge = unit(mid(mid(mid([0, -0.98, -0.16], [0.02, 0.60, 0.80], up), [0.10, -0.98, -0.14], scrapes), [0.15, -0.30, 0.94], waits));
      s.reach(1, ...fist, mid([-0.8, -0.5, -0.4], [-0.9, 0.2, -0.3], up)).prop('cleaver', 'right', [0, 0, 0], { dir, edge, along: 0.07, size: 1.08 });
      // the left hand keeps the joint where it is, away from the blade
      const grip = plus(joint, [Math.max(0.105, Math.min(0.165, long - 0.03)), 0.145, -0.01]);
      s.reach(0, ...path(bag, [0, ...grip], [0.55, ...outside(s, 0.40, 0.20, 0.10)], [1, ...outside(s, 0.32, 0.10, -0.12)]), mid([0.8, -0.3, -0.5], [0.8, 0.1, -1], bag));
      const around = waits * (n % 2 ? Math.sin((u - 0.77) * 26) : 0);
      s.head.set([0.72 - 0.24 * up * (1 - waits) - 0.45 * waits, -0.04 - 0.24 * swipe * (1 - waits) + 0.5 * around + 0.12 * waits, 0.05 * up]); s.jaw = 0.03 + 0.14 * arc(since, 0, 0.3);
    },
    cues: [...CUTS.map((c, i) => [c, (e: Scene) => { const at = e.at(0.02, (e.far || 0.79) + 0.05, 0.66); e.audio.dig('wood', ...at, 0.36 + 0.07 * ((i * 7 + e.n) % 3)); e.audio.play('smack', ...at, 0.10, 0.8); e.fx.crumbs(...at, 'raw_beef'); }] as const), [0.68, (e) => e.audio.play('brush', ...e.hand(1), 0.10, 0.7)], [0.925, (e) => e.audio.play('flop', ...e.at(0.1, e.far || 0.79, 0.6), 0.14, 0.9)]],
  },
  // a pot on top of a stove; or one that stands on the hearth of a fireplace, for which `far` is next to nothing and they go down on a knee; or, from 0.15 on,
  // one that hangs over a small fire which they have made there themselves. Without any of that it is a bowl in the left arm. Every third round they taste it,
  // and every third one something green goes in
  stir: {
    round: 6.6, bare: true,
    pose(s, b) {
      const { u, n, t, sit, seed, far, m: { seat } } = b, h = far > 0.6 ? far : 0, hearth = !h && far > 0.03, camp = hearth && far > 0.15, foot = h || (camp ? HANGS : 0.052), pot = h || hearth, lap = soft(sit), kind = Math.floor(dice(4, seed) * 3), tastes = n % 3 === 1 ? spell(u, 0.56, 0.66, 0.83, 0.94) : 0, adds = n % 3 === 2 && h ? spell(u, 0.30, 0.44, 0.62, 0.78) : 0, wipes = n % 3 === 2 && hearth ? spell(u, 0.30, 0.42, 0.62, 0.74) : 0, still = n % 3 === 1;
      if (h) over(s, b, h, -0.12 - 0.14 * tastes + 0.08 * adds, 0.08); else if (hearth) { kneel(s, (camp ? 0.42 : 0.30) - 0.08 * tastes - 0.06 * wipes); s.trunk[1] = 0.12; s.gaze = 0; } else { s.trunk[0]! += 0.05 - 0.05 * tastes; s.gaze = 0; if (sit < 0.5) s.hip[1]! -= 0.01; }
      // round and round, with a stop for whoever wants to know how it is
      const w = Math.min(1, u / 0.56), turned = still ? (w < 0.8 ? w * 1.1111 : 1 - 0.1111 * (1 - (w - 0.8) / 0.2) ** 2) : u, a = turned * (still ? 3 : 5) * TAU, c = Math.cos(a), d = Math.sin(a);
      const arms: V3 = [0.085, 0.120, 0.285], knees: V3 = seat ? [0.03, 0.035, 0.250] : [0.03, 0.27, 0.285], vessel: Lies = pot ? { on: 'ground', at: [0, foot, camp ? 0.67 : hearth ? 0.655 : 0.675], left: [1, 0, 0], up: [0, 1, 0], size: hearth ? 0.95 : 1 } : { on: 'trunk', at: mid(arms, knees, lap), left: [1, 0, 0], up: unit([0.06 * (1 - lap), 0.97, -0.20]), size: 1 };
      vessel.left = unit(plus(vessel.left, vessel.up, -vessel.up[0]));
      const level = pot ? 0.122 : 0.064, r = pot ? 0.058 : 0.050;
      const low = spotOn(vessel, r * c, pot ? 0.040 : 0.022, r * d), stand = unit(hearth ? [-0.22 - 0.06 * c, 0.92, -0.36 - 0.06 * d] : h ? [-0.34 - 0.13 * c, 0.92, -0.20 - 0.13 * d] : [-0.34 - 0.16 * c, 0.90, -0.14 - 0.16 * d]), long = camp ? 0.47 : hearth ? 0.56 : h ? 0.25 : 0.27;
      // up to the mouth, where it is blown on first
      const lips: V3 = [0.01, 0.685, 0.245], at = pot ? outside(s, ...lips) : lips, cool: V3 = plus(at, [-0.02, -0.05, 0.10]), rim = spotOn(vessel, 0, pot ? 0.21 : 0.15, pot ? -0.10 : 0.01), end = still && u > 0.56 ? path(u, [0.56, ...low], [0.605, ...rim], [0.66, ...cool], [0.725, ...cool], [0.75, ...at], [0.80, ...at], [0.83, ...cool], [0.89, ...rim], [0.94, ...low]) : low;
      const way = unit(mid(stand, hearth ? [-0.42, 0.86, 0.20] : [-0.74, -0.05, 0.66], tastes)), grip = lerp(long, 0.20, tastes), fist = plus(end, way, grip);
      if (pot) s.reach(1, ...fist, [-0.8, -0.5, -0.3]); else s.hand(1, ...fist, mid([-0.7, -0.5, -0.5], [-0.9, -0.2, 0], tastes));
      s.prop(hearth ? 'ladle' : 'spoon', vessel.on, end, { dir: way, edge: [-0.66, 0, -0.75], size: 1, moves: true });
      if (still && u > 0.585 && u < 0.765 && !hearth) s.prop(pot ? `spoonful_${kind}` : 'spoonful_0', vessel.on, end, { dir: way, edge: [-0.66, 0, -0.75], moves: true });
      // what is in there goes round as well, a little slower
      const f = turned * 2 * TAU, flat = spotOn(vessel, 0, level, 0), zero = spotOn(vessel, 0, 0, 0);
      if (pot) s.prop(dice(5, seed) < 0.5 ? 'pot_iron' : 'pot_copper', 'ground', vessel.at, { size: vessel.size, edge: camp ? [1, 0, 0] : [0.94, 0, 0.34] }); else s.prop('mixing_bowl', 'trunk', vessel.at, { dir: vessel.up, edge: vessel.left });
      s.prop(pot ? `broth_${kind}` : 'batter', vessel.on, flat, { dir: vessel.up, edge: plus(spotOn(vessel, Math.cos(f), 0, Math.sin(f)), zero, -1), size: vessel.size, moves: true });
      if (camp) { // the flames are small at first
        const [x, , z] = vessel.at, burns = ramp(b.since, 0.1, 2.5);
        s.prop('kettle_fire', 'ground', [x, 0, z]).prop('kettle_bar', 'ground', [x, 0, z]);
        for (let i = 0; i < 7; i++) { const g = i * 0.898 + 0.3, flicker = 0.5 * Math.sin(t * 11 + i * 2.4) + 0.5 * Math.sin(t * 17.3 + i * 5.1), q = i ? 0.125 + 0.02 * Math.sin(i * 4) : 0; s.prop(`flame_${i % 3}`, 'ground', [x + q * Math.cos(g), 0.035, z + q * Math.sin(g)], { size: (0.86 + 0.20 * flicker) * burns + 0.02, dir: unit([0.10 * Math.sin(t * 6 + i) + 0.25 * Math.cos(g), 1, 0.10 * Math.cos(t * 7 + i * 2) + 0.25 * Math.sin(g)]), edge: [Math.cos(i), 0, Math.sin(i)], moves: true }); }
      }
      // the left hand holds on to it, or crumbles herbs into the pot
      const hold: V3 = hearth ? [0.165, 0.535, 0.37] : h ? plus(vessel.at, [0.172, 0.150, -0.055]) : mid([0.190, 0.145, 0.355], seat ? [0.158, 0.150, 0.275] : [0.165, 0.37, 0.305], lap);
      if (pot) {
        const from: V3 = [0.345, h + 0.05, 0.60], over = spotOn(vessel, 0.065, 0.37, 0), rub = adds > 0.96 ? 0.014 * Math.sin(t * 27) : 0, k = n % 3 === 2 && h;
        s.reach(0, ...(k ? path(u, [0.14, ...hold], [0.27, ...from], [0.31, ...from], [0.44, ...over], [0.64, ...over], [0.80, ...hold]) : mid(hold, outside(s, 0.06 - 0.14 * ramp(u, 0.42, 0.60), 0.805, 0.250), wipes)), mid([0.8, -0.4, -0.4], [1, 0.2, 0.2], wipes)); s.nudge(0, rub, 0, rub);
        if (h) s.prop('herbs', 'ground', [0.36, h, 0.655], { edge: [0.8, 0, 0.6] });
        if (k && u > 0.30 && u < 0.62) s.prop('pinch', 'left', [0, -0.05, 0], { size: 0.9 });
        if (k) for (const when of [0.45, 0.50, 0.55, 0.60]) { const fall = ((u - when) * 6.6) / 0.24; if (fall > 0 && fall < 1) s.prop('pinch', 'ground', [over[0], lerp(over[1] - 0.06, vessel.at[1] + level, fall * fall), over[2]], { size: 0.62, edge: [Math.cos(when * 90), 0, Math.sin(when * 90)], moves: true }); }
      } else s.hand(0, ...hold, [0.9, -0.6, -0.3]);
      const nod = still ? spell(u, 0.80, 0.83, 0.90, 0.95) * Math.sin(u * 105) : 0;
      s.head.set([(h ? 0.50 : hearth ? 0.58 : 0.54) - (h ? 0.48 : hearth ? 0.46 : 0.46) * tastes + 0.13 * nod - 0.40 * wipes, (pot ? -0.03 : 0.10) + 0.03 * c * (1 - tastes) + 0.10 * adds, 0.04 + 0.05 * tastes]);
      s.jaw = 0.02 + (still ? 0.10 * spell(u, 0.655, 0.67, 0.71, 0.725) + 0.30 * spell(u, 0.725, 0.75, 0.77, 0.79) : 0); s.trunk[1]! += 0.025 * d * (1 - tastes); s.hip[0]! += 0.006 * c * (1 - tastes);
    },
    cues: [[0.06, (e) => steams(e)], ...[0.13, 0.20, 0.47, 0.83].map((c, i) => [c, (e: Scene) => { if (camps(e) && (e.n + i) % 3) e.audio.play('pop', ...vapour(e), 0.03 + 0.015 * ((i * 5 + e.n) % 3), 0.55 + 0.2 * i); }] as const), [0.30, (e) => { if (e.n % 2) e.audio.play('simmer', ...vapour(e), 0.10); }], [0.38, (e) => steams(e)], [0.52, (e) => e.audio.play('knock', ...vapour(e), 0.035, 1.8)], [0.70, (e) => steams(e)], [0.76, (e) => { if (e.n % 3 === 1) e.audio.play('drink', ...e.at(0, 1.4, 0.2), 0.10, 1.3); }]],
  },
  // dough on a board with flour: pushed away with the balls of both hands, folded back and turned by a quarter, three times over. Then it is slapped onto the
  // board, or more flour comes, or they wipe their forehead. Without a top they have it in a trough in the left arm
  knead: {
    round: 8.4, bare: true,
    pose(s, b) {
      const { u, n, t, sit, seed, m: { seat } } = b, h = top(b), lap = soft(sit), w = Math.min(2.9999, (u / 0.75) * 3), i = Math.floor(w), v = u < 0.75 ? w - i : 1;
      if (!h) { // one fist, down and round
        const a = u * 7 * TAU, down = 0.5 - 0.5 * Math.cos(a), vessel: Lies = { on: 'trunk', at: mid([0.075, 0.115, 0.300], seat ? [0.02, 0.040, 0.265] : [0.02, 0.27, 0.300], lap), left: [1, 0, 0], up: unit([0, 0.98, -0.16]), size: 0.92 };
        s.trunk[0]! += 0.08 + 0.06 * down; s.gaze = 0; s.trunk[1]! += 0.04 * Math.sin(a); if (sit < 0.5) s.hip[1]! -= 0.02 * down;
        s.prop('dough_trough', 'trunk', vessel.at, { dir: vessel.up, edge: vessel.left, size: vessel.size }).prop(`dough_${Math.round(3 * down)}`, 'trunk', spotOn(vessel, 0.01, 0.03, 0), { dir: vessel.up, edge: unit([1, 0, 0.5 * Math.sin(a * 0.5)]), size: 0.66, moves: true });
        s.hand(1, ...spotOn(vessel, -0.03 + 0.02 * Math.sin(a), 0.185 - 0.055 * down, 0.02 * Math.cos(a)), [-0.8, -0.4, -0.5]).hand(0, ...spotOn(vessel, 0.165, 0.055, 0.03), [0.9, -0.6, -0.3]);
        s.head.set([0.56, 0.06, 0.03]);
        return;
      }
      const rounds = u >= 0.75 ? n % 4 : -1, slaps = rounds === 0 || rounds === 2, flours = rounds === 1, wipes = rounds === 3 ? spell(u, 0.77, 0.83, 0.93, 0.995) : 0, lift = slaps ? spell(u, 0.775, 0.845, 0.868, 0.885) : 0, hit = slaps && u > 0.88 ? 1 - ramp(u, 0.90, 0.985) : 0;
      const push = v < 0.42 ? ramp(v, 0.07, 0.34) : 0, fold = ramp(v, 0.45, 0.70), turned = ramp(v, 0.78, 0.95), works = u < 0.75 ? push * (v < 0.42 ? 1 : 0) + (v >= 0.42 ? 1 - ramp(v, 0.45, 0.62) : 0) : 0;
      over(s, b, h, -0.06 + 0.15 * works - 0.16 * lift - 0.14 * wipes + 0.10 * (v > 0.42 && u < 0.75 ? 1 - ramp(v, 0.42, 0.75) : 0), 0.03 * Math.sin(u * 40) * works);
      if (sit < 0.5) { s.hip[2]! += 0.06 * works - 0.02 * lift; s.hip[1]! -= 0.02 * works; }
      // what becomes of the dough, whose near end stays where it is while it is pushed
      const floor = h + 0.026, C = 0.630, bake = (key: string, at: V3, edge: V3 = [1, 0, 0]) => s.prop(key, 'ground', at, { edge, moves: true }), up: V3 = [0, 0.40 * lift, -0.14 * lift];
      s.prop('baking_board', 'ground', [0, h, 0.655]).prop('flour_bowl', 'ground', [-0.385, h, 0.625]);
      if (u >= 0.75) bake(`dough_${Math.round(4 * hit)}`, [0, floor + up[1], C + up[2] + 0.02 * hit]); else if (v < 0.45) bake(`dough_${Math.round(8 * push)}`, [0, floor, C + 0.05 * push]); else if (turned < 1) { const a = (turned * Math.PI) / 2; bake(`folded_dough_${Math.round(8 * fold)}`, [0.05 * Math.sin(a), floor, C + 0.05 * Math.cos(a)], [Math.cos(a), 0, -Math.sin(a)]); } else bake('dough_0', [0, floor, C]);
      for (const k of BOTH) {
        const o = out(k), rest: V3 = [o * 0.072, floor + 0.135, C - 0.035], far: V3 = [o * 0.068, floor + 0.090, C + 0.115], under: V3 = [o * 0.078, floor + 0.070, C + 0.160], a = Math.PI * fold, flap: V3 = [o * 0.078, floor + 0.070 + 0.075 * fold + 0.105 * Math.sin(a), C + 0.070 + 0.09 * Math.cos(a)];
        const g = lerp(-0.62, 0.62, turned), side: V3 = [o * 0.128 * Math.cos(g), floor + 0.075, C - o * 0.128 * Math.sin(g)], under2: V3 = [o * 0.118, floor + 0.060, C];
        let at = u >= 0.75 ? rest : v < 0.36 ? mid(rest, far, push) : v < 0.45 ? mid(far, under, ramp(v, 0.36, 0.44)) : v < 0.72 ? flap : v < 0.78 ? mid(flap, side, ramp(v, 0.71, 0.78)) : v < 0.95 ? side : mid(side, rest, ramp(v, 0.95, 1));
        if (slaps) { const grip = spell(u, 0.755, 0.780, 0.905, 0.94); at = plus(mid(at, under2, grip), up); } else if (flours && k) { // a handful out of the bowl, thrown over it
          at = path(u, [0.75, ...rest], [0.80, -0.385, h + 0.155, 0.60], [0.825, -0.385, h + 0.115, 0.61], [0.85, -0.33, h + 0.22, 0.58], [0.90, -0.06, h + 0.30, 0.56], [0.94, 0.08, h + 0.25, 0.60], [0.99, ...rest]);
        }
        if (k && wipes) at = mid(at, outside(s, keys(u, [0.83, 0.01], [0.93, -0.16]), 0.80, 0.245), wipes);
        s.reach(k, ...at, k && wipes > 0.3 ? [-1, 0.1, 0.1] : [o * 0.75, -0.2 + 0.4 * lift, -0.55]);
      }
      s.head.set([0.62 - 0.30 * lift - 0.40 * wipes + 0.06 * works, 0.03 * Math.sin(t * 0.7 + seed * 9) - (flours ? 0.30 * spell(u, 0.76, 0.80, 0.84, 0.90) : 0), 0]); s.jaw = 0.02 + 0.10 * lift;
    },
    cues: [[0.055, (e) => presses(e)], [0.305, (e) => presses(e)], [0.555, (e) => presses(e)], [0.885, (e) => { if (e.far > 0.3 && e.n % 2 === 0) { const at = e.at(0, e.far + 0.05, 0.64); e.audio.play('smack', ...at, 0.34, 0.75); e.audio.place('cloth', ...at, 0.30); e.fx.dust(...at, B.SNOW, 6); } }], [0.905, (e) => { if (e.far > 0.3 && e.n % 4 === 1) { const at = e.at(-0.03, e.far + 0.16, 0.62); e.audio.play('brush', ...at, 0.08, 1.2); e.fx.dust(...at, B.SNOW, 5); } }]],
  },
  // a pestle in a mortar: blows, then round and round, and then they look what has become of it, or add something green. Without a top the mortar is in their
  // left arm or in their lap, and between their feet if they sit on the ground
  pound: {
    round: 6.6, bare: true,
    pose(s, b) {
      const { u, n, t, sit, seed, m: { seat } } = b, h = top(b), ground = !h && !seat && sit > 0.5, fixed = h || ground, lap = soft(sit), adds = h && n % 2 === 1, looks = adds ? 0 : spell(u, 0.79, 0.85, 0.94, 0.995), sniffs = looks * (n % 4 === 2 ? 1 : 0);
      // five blows, and three times round
      const w = u / 0.1, x = w - Math.floor(w), beats = u < 0.5, lift = beats ? (x < 0.52 ? soft(x / 0.52) : x < 0.70 ? 1 - ((x - 0.52) / 0.18) ** 2 : 0) : 0, jolt = beats && x > 0.7 ? Math.sin((x - 0.7) * 40) * (1 - x) * 0.02 : 0, grinds = spell(u, 0.50, 0.55, 0.73, 0.78), a = ((u - 0.50) / 0.28) * 3 * TAU;
      if (h) over(s, b, h, -0.10 - 0.05 * lift + 0.10 * looks, 0.10); else { s.trunk[0]! += (ground ? 0.52 : 0.06) + 0.16 * looks - 0.03 * lift; s.gaze = 0; if (sit < 0.5) s.hip[1]! -= 0.015 * (1 - lift); }
      const vessel: Lies = fixed ? { on: 'ground', at: h ? [-0.01, h, 0.650] : [0, 0, 0.400], left: [1, 0, 0], up: [0, 1, 0], size: 1.12 } : { on: 'trunk', at: mid([0.115, 0.085, 0.270], [0.02, 0.045, 0.255], lap), left: [1, 0, 0], up: unit([0.05 * (1 - lap), 0.98, -0.16]), size: 1.05 };
      vessel.left = unit(plus(vessel.left, vessel.up, -vessel.up[0]));
      const high = fixed ? 0.125 : 0.085, out2 = looks * 0.13, foot = spotOn(vessel, 0.030 * Math.cos(a) * grinds - 0.09 * looks, 0.096 + high * lift + jolt + out2, 0.030 * Math.sin(a) * grinds - 0.02 * looks), way = unit([-0.20 - 0.16 * Math.cos(a) * grinds - 0.4 * looks, 0.95, -0.20 - 0.16 * Math.sin(a) * grinds]), fist = plus(foot, way, 0.175);
      s.prop('mortar', vessel.on, vessel.at, { dir: vessel.up, edge: vessel.left, size: vessel.size }).prop('pestle', vessel.on, foot, { dir: way, edge: [1, 0, 0], size: 1.1, moves: true });
      const pole: V3 = [-0.8, -0.4 + 0.3 * lift, -0.4];
      if (fixed) s.reach(1, ...fist, pole); else s.hand(1, ...fist, pole);
      const hold = spotOn(vessel, 0.118, 0.105, -0.045);
      if (h) {
        const from: V3 = [0.335, h + 0.05, 0.59], over = spotOn(vessel, 0.05, 0.31, 0.0);
        s.prop('herbs', 'ground', [0.35, h, 0.645], { edge: [0.8, 0, 0.6] });
        s.reach(0, ...(adds ? path(u, [0.50, ...hold], [0.62, ...from], [0.66, ...from], [0.79, ...over], [0.90, ...over], [0.99, ...hold]) : hold), [0.8, -0.5, -0.4]);
        if (adds && u > 0.64 && u < 0.885) { s.nudge(0, u > 0.80 ? 0.012 * Math.sin(t * 27) : 0, 0, 0); s.prop('pinch', 'left', [0, -0.05, 0], { size: 0.9 }); }
        if (adds) for (const when of [0.80, 0.835, 0.87]) { const fall = ((u - when) * 6.6) / 0.20; if (fall > 0 && fall < 1) s.prop('pinch', 'ground', [over[0], lerp(over[1] - 0.06, vessel.at[1] + 0.13, fall * fall), over[2]], { size: 0.62, edge: [Math.cos(when * 90), 0, Math.sin(when * 90)], moves: true }); }
      } else if (ground) s.reach(0, ...hold, [0.8, -0.2, -0.5]); else s.hand(0, ...(lap > 0.5 ? hold : ([0.190, 0.150, 0.345] as V3)), [0.9, -0.6, -0.3]);
      s.head.set([0.58 + 0.12 * looks - 0.04 * lift - 0.10 * sniffs * Math.max(0, Math.sin(u * 130)), (h ? 0.02 : ground ? 0 : 0.10) + 0.08 * (adds ? spell(u, 0.60, 0.70, 0.86, 0.95) : 0), 0.03 * Math.sin(t * 0.8 + seed * 7) + 0.05 * looks]);
      s.jaw = 0.02 + 0.05 * (1 - lift) * (beats ? 1 : 0);
    },
    cues: [...[0.07, 0.17, 0.27, 0.37, 0.47].map((c, i) => [c, (e: Scene) => e.audio.dig('stone', ...e.at(0, (e.far || 0.9) + 0.1, 0.6), 0.10 + 0.05 * ((i + e.n) % 3) / 2)] as const), [0.56, (e) => e.audio.play('grind', ...e.at(0, (e.far || 0.9) + 0.1, 0.6), 0.05, 0.6)], [0.87, (e) => { if (e.n % 4 === 2) e.audio.play('sniff', ...e.at(0, 1.3, 0.3), 0.10); }]],
  },
  // holds a flask up against the light and lets it go round until it bubbles. Then they smell at it with some care, or one drop from a small bottle turns it
  // into something else. On their feet as well as on a seat
  swirl: {
    round: 8, bare: true,
    pose(s, b) {
      const { u, n, t, sit, seed } = b, drops = n % 2 === 1, likes = dice(n, seed) < 0.5, SIZE = 1.4, HIT = 0.60;
      const whirl = spell(u, 0.01, 0.07, 0.34, 0.41) + 0.7 * spell(u, 0.80, 0.85, 0.94, 0.99), a = u * 13 * TAU;
      const low = drops ? spell(u, 0.42, 0.51, 0.68, 0.78) : 0, nose = drops ? 0 : spell(u, 0.42, 0.50, likes ? 0.66 : 0.605, likes ? 0.76 : 0.645), away = drops || likes ? 0 : spell(u, 0.605, 0.645, 0.72, 0.80), awe = drops ? spell(u, HIT, HIT + 0.02, 0.68, 0.75) : 0, looks = 1 - Math.max(low, nose, away);
      if (sit < 0.5) { s.hip[0]! -= 0.02; s.hip[2]! -= 0.02 * looks - 0.02 * away; }
      s.trunk[0]! += -0.05 * looks + 0.08 * low + 0.10 * nose - 0.14 * away - 0.07 * awe; s.trunk[1]! += -0.14 * looks + 0.04 * low + 0.22 * away; s.gaze = 0;
      // the fist that holds it, and how it leans
      const still: V3 = mid(mid(mid([-0.14, 0.685, 0.365], [-0.03, 0.250, 0.335], low), [-0.045, 0.345, 0.330], nose), [-0.34, 0.54, 0.43], away), fist = plus(still, [0.034 * Math.cos(a), 0, 0.034 * Math.sin(a)], whirl);
      const way = unit([0.05 * nose + 0.10 * looks * Math.sin(t * 0.9) * (1 - whirl) - 0.17 * Math.cos(a) * whirl, 1, -0.24 * nose - 0.17 * Math.sin(a) * whirl]), foot = plus(fist, way, 0.012), mouth = plus(foot, way, 0.245 * SIZE);
      const kind = (Math.floor(seed * 5) + (n >> 1) + (drops && u >= HIT ? 1 : 0)) % BREWED.length, slop = unit(plus(way, [0.20 * Math.cos(a - 0.7), 0, 0.20 * Math.sin(a - 0.7)], whirl));
      s.hand(1, ...fist, [-0.8, -0.7, -0.2]).prop('flask', 'trunk', foot, { dir: way, size: SIZE }).prop(`brew_${kind}`, 'trunk', plus(foot, way, 0.055 * SIZE), { dir: slop, edge: [Math.cos(a * 0.5), 0, -Math.sin(a * 0.5)], along: 0.055, size: SIZE });
      // bubbles come out of its neck for as long as it goes round, and froth when something has happened
      const up = plus(still, [0, 1, 0], 0.012 + 0.245 * SIZE);
      for (let i = 0; i < 13; i++) {
        const when = i < 8 ? 0.07 + i * 0.042 : drops ? HIT + 0.01 + (i - 8) * 0.016 : 2, age = (u - when) * 8 / 1.2;
        if (age > 0 && age < 1) s.prop(`bubble_${kind}`, 'trunk', plus(up, [0.04 * Math.sin(age * 8 + i * 2), 0.01 + 0.30 * age, 0.03 * Math.cos(age * 6 + i)]), { size: SIZE * (0.8 + 1.1 * age) * Math.min(1, (1 - age) * 12), edge: [Math.cos(i), 0, Math.sin(i)] });
      }
      const foam = drops ? spell(u, HIT, HIT + 0.022, 0.67, 0.76) : 0;
      if (foam > 0.02) s.prop(`froth_${kind}`, 'trunk', plus(mouth, way, -0.03 + 0.03 * foam), { dir: way, edge: [1, 0, 0.3], size: SIZE * (0.4 + 0.9 * foam) });
      // the left hand is on the hip, fans what comes out of the flask towards them, or takes a small bottle from the belt and lets one drop fall
      const hip = mid([0.315, 0.045, 0.02], s.where(0), soft(sit)), belt: V3 = [0.245, 0.07, 0.175], over = plus(mouth, [0.075, 0.125, 0]), fan = Math.sin(t * 9);
      const held = drops ? path(u, [0.41, ...hip], [0.455, ...belt], [0.54, ...over], [0.645, ...over], [0.72, ...belt], [0.78, ...hip]) : mid(mid(hip, [0.145 + 0.045 * fan, 0.70, 0.365 - 0.02 * fan], spell(u, 0.43, 0.51, likes ? 0.64 : 0.60, likes ? 0.74 : 0.66)), [0.10 + 0.08 * fan, 0.68, 0.365], away);
      s.hand(0, ...held, mid([1, 0.1, -0.5], [0.8, -0.7, -0.2], drops ? spell(u, 0.41, 0.47, 0.70, 0.78) : Math.max(nose, away)));
      if (drops) {
        const has = spell(u, 0.45, 0.47, 0.705, 0.725), tilt = spell(u, 0.53, 0.56, 0.615, 0.65), p = unit(mid([0.05, 1, 0], [-0.86, -0.42, 0.05], tilt)), size = SIZE * (0.5 + 0.5 * has), tip = plus(held, p, 0.07), fall = (u - HIT + 0.016) / 0.016;
        if (has > 0.01) s.prop('phial', 'trunk', plus(held, p, -0.05 * size), { dir: p, edge: [0, 0, 1], size });
        if (fall > -2 && fall < 1) s.prop('drip', 'trunk', plus(tip, [0, -1, 0], 0.012 + (fall > 0 ? fall * fall * (tip[1] - mouth[1]) : 0)), { size: SIZE * Math.min(1, (fall + 2) / 1.6) });
      }
      const whiff = nose * Math.max(0, Math.sin((u - 0.50) * 150)) * (u > 0.50 && u < 0.605 ? 1 : 0), nods = likes && !drops ? spell(u, 0.66, 0.68, 0.74, 0.78) * Math.sin(u * 190) : 0, shakes = away * Math.sin(u * 150);
      s.head.set([0.02 * looks + 0.50 * low - 0.28 * awe + 0.36 * nose - 0.10 * whiff - 0.02 * away + 0.10 * nods, -0.34 * looks - 0.04 * low - 0.08 * nose + 0.34 * away + 0.16 * shakes, 0.10 * looks * Math.sin(t * 0.7 + seed * 5) + 0.10 * away]);
      s.jaw = 0.02 + 0.30 * awe + 0.10 * away;
    },
    cues: [[0.05, (e) => e.audio.play('brew', ...e.hand(1), 0.05, 1.1)], [0.515, (e) => { if (e.n % 2 === 0) e.audio.play('sniff', ...e.hand(1), 0.12); }], [0.56, (e) => { if (e.n % 2 === 0) e.audio.play('sniff', ...e.hand(1), 0.09, 1.1); }], [0.60, (e) => { if (e.n % 2) { const [x, y, z] = e.hand(1); e.audio.play('drip', x, y + 0.3, z, 0.16, 1.2); e.audio.play('brew', x, y, z, 0.10, 1.3); e.fx.smoke(x, y + 0.4, z, 1, 0.9); } }]],
  },
  // a knife goes along a stick, away from them, and takes the bark off it bit by bit; or a horse comes out of a piece of wood; or it is an arrow, if that is
  // what they hold. Then they look at it from close by, and when it is finished they put it away and take the next one. If there is a top in front of them,
  // arrows lie on it
  whittle: {
    round: 7, bare: true,
    pose(s, b) {
      const { u, n, t, sit, seed, m: { seat, thing } } = b, h = top(b), arrow = thing === 'arrow', horse = !arrow && dice(3, seed) < 0.5, name = horse ? 'horse' : 'branch', long = arrow ? 2 : horse ? 3 : 4, stage = n % long, last = stage === long - 1, CUT = 0.62;
      // five strokes, each of them fast on the way out and slow on the way back
      const w = Math.min(4.9999, (u / CUT) * 5), x = u < CUT ? w - Math.floor(w) : 1, goes = ramp(x, 0.06, 0.42), slides = u < CUT ? goes * (1 - ramp(x, 0.52, 0.98)) : 0, lift = u < CUT ? spell(x, 0.42, 0.56, 0.84, 1) : 0, force = u < CUT ? spell(x, 0.05, 0.16, 0.34, 0.46) : 0;
      const shows = last ? spell(u, 0.64, 0.71, 0.76, 0.82) : spell(u, 0.64, 0.73, 0.89, 0.985), swaps = last ? spell(u, 0.78, 0.845, 0.865, 0.96) : 0, rest = spell(u, 0.62, 0.68, 0.93, 1);
      s.trunk[0]! += (sit > 0.5 ? 0.15 : 0.08) + 0.05 * force - 0.12 * shows + (h ? (0.24 + (1 - h) * 1.1) * swaps : 0); s.trunk[1]! += 0.07 * slides - 0.03 - 0.12 * swaps; s.gaze = 0; if (sit < 0.5) s.hip[0]! += 0.02;
      // the left fist holds it in front of the belly, or above the knees while they sit on the ground, or over the top
      const high = h ? Math.max(0.20, h + 0.10 - HIPS) : lerp(0.20, seat ? 0.185 : 0.385, soft(sit)), L: V3 = [0.11, high - 0.01 * force, 0.24], D = unit([-0.55, 0.06 + 0.05 * force, 0.83]), K = unit([0.83, 0.05, 0.55]);
      // to look at it: a stick goes to the eye and points away from it, a horse is turned to all sides
      const g = horse ? 1.57 + 1.1 * Math.sin((u - 0.66) * 24) : 0, eye: V3 = horse ? [0.10, 0.54, 0.40] : [0.055, 0.745, 0.30], see: V3 = horse ? [-Math.sin(g), 0.05, Math.cos(g)] : [-0.03, 0.05, 1], hip: V3 = [0.335, 0.055, -0.165];
      if (h) s.reach(0, 0.25, h + 0.045, 0.565);
      const puts: [V3, V3, V3] = h ? [[0.22, high + 0.10, 0.34], s.where(0), [-0.97, 0.02, 0.22]] : [[0.40, 0.14, 0.10], hip, sit > 0.5 && !seat ? [0.25, -0.05, -0.95] : [0.25, -0.85, -0.45]];
      const at = mid(path(swaps, [0, ...L], [0.55, ...puts[0]], [1, ...puts[1]]), eye, shows), dir = unit(mid(mid(D, see, shows), puts[2], swaps)), roll = horse ? 0 : u < CUT ? 0.9 * (Math.floor(w) + ramp(x, 0.5, 0.95)) : 4.5 + 3.2 * ramp(u, 0.70, 0.90) * (last ? 0 : 1), side: V3 = [-dir[2], 0, dir[0]], flat = unit(side[0] || side[2] ? side : [1, 0, 0]), turned: V3 = [dir[1] * flat[2] - dir[2] * flat[1], dir[2] * flat[0] - dir[0] * flat[2], dir[0] * flat[1] - dir[1] * flat[0]];
      const key = arrow ? 'arrow_shaft' : `${name}_${last && u > 0.855 ? 0 : stage + (u > 0.36 ? 1 : 0)}`;
      s.hand(0, ...at, mid([0.8, -0.8, -0.3], h ? [0.9, -0.5, -0.4] : [1, 0.1, -0.8], swaps)).prop(key, 'trunk', at, { dir, edge: plus([flat[0] * Math.cos(roll), flat[1] * Math.cos(roll), flat[2] * Math.cos(roll)], turned, Math.sin(roll)), along: arrow ? -0.18 : horse ? -0.05 : -0.02, size: horse ? 1.45 : 1.15 });
      // the knife lies across it, and its back is towards them
      const on = plus(plus(L, D, 0.04 + 0.21 * slides), [0, 1, 0], 0.018 + 0.05 * lift), fist = mid(plus(on, K, -0.135), h ? [-0.20, high, 0.30] : [-0.215, high - 0.01, 0.27], rest), edge = unit(mid(D, [0.3, -0.9, 0.2], rest));
      s.hand(1, ...fist, [-0.9, -0.5, -0.5]).prop('knife', 'trunk', fist, { dir: unit(mid(K, [0.42, 0.30, 0.86], rest)), edge, size: 1.3 });
      // what lies around them by then
      const heap = Math.min(3, n + (u > 0.5 ? 1 : 0));
      if (heap && !h) s.prop(`shavings_${heap - 1}`, 'ground', [-0.06, 0, seat || sit < 0.5 ? 0.42 : 0.66]);
      if (h) s.prop('arrows', 'ground', [0.12, h, 0.69]);
      const nod = last ? spell(u, 0.70, 0.72, 0.76, 0.79) * Math.sin(u * 170) : 0;
      s.head.set([(h ? 0.62 : 0.56) - (horse ? 0.26 : 0.46) * shows + 0.03 * force + 0.10 * nod, 0.05 - 0.14 * slides + (horse ? 0.18 : 0) * shows + (h ? 0.25 : 0.45) * swaps, 0.03 - (horse ? 0.10 * Math.sin((u - 0.66) * 24) : 0.20) * shows]);
      s.jaw = 0.02 + (horse ? 0.06 * shows : 0) + 0.02 * Math.sin(t * 0.8);
    },
    cues: [...[0, 1, 2, 3, 4].map((i) => [(0.28 + i) * 0.124, (e: Scene) => {
      const [x, y, z] = e.hand(1), [ax, az] = e.ahead;
      e.audio.play('curl', x, y, z, 0.05 + 0.035 * ((i + e.n) % 3), 1.5 + 0.1 * ((i * 2 + e.n) % 4)); e.fx.peck(x + ax * 0.10 + az * 0.1, y + 0.03, z + az * 0.10 - ax * 0.1, ax * 0.6, 0.5, az * 0.6, B.BIRCH_PLANKS, 3);
    }] as const)],
  },
  // stands with the left shoulder towards something and has the bow in the left hand. With something to aim at, `far` metres ahead, they take an arrow out of
  // the quiver, draw, hold their breath and let go: it flies there and stays in it, and so do the last ones before it. Without that they only draw and ease off
  aim: {
    round: 5.6, bare: true,
    pose(s, b) {
      const { u, n, t, seed, far } = b, shoots = far > 0.6, up = shoots ? spell(u, 0.25, 0.42, 0.78, 0.93) : spell(u, 0.06, 0.26, 0.72, 0.94), snap = (u - LOOSE) * 5.6, jolt = shoots && snap > 0 && snap < 0.5 ? Math.exp(-snap * 12) : 0;
      const pull = shoots ? spell(u, 0.30, 0.47, 0.76, 0.90) : spell(u, 0.14, 0.40, 0.58, 0.80), k = shoots && snap >= 0 ? Math.max(0, 1 - snap / 0.035) : pull, sway = Math.sin(t * 2.3) * 0.004 * up, shiver = k * 0.0025 * Math.sin(t * 31);
      s.foot(0, { x: 0.02, z: 0.21, turn: -0.95 }).foot(1, { x: -0.03, z: -0.20, turn: -1.35 });
      s.hip.set([0, -0.025, 0.02 - 0.03 * pull + 0.02 * jolt]); s.twist = -0.38; s.trunk.set([-0.02 * pull, -0.86 - 0.12 * up - 0.24 * pull, 0.05 * pull - 0.03 * jolt]); s.gaze = 0;
      // the bow: low in front of them, or as high as the chin, where the arm pushes it away while the other one pulls
      const grip: V3 = plus(mid([-0.12, 1.02, 0.42], mid([-0.175, 1.31, 0.46], [-0.195, 1.335, 0.645], pull), up), [0, -0.03 * jolt + shiver + sway, 0.015 * jolt]), D = unit(mid([-0.36, 0.85, 0.34], [-0.13 - 0.10 * jolt, 0.99, 0.30 * jolt], up)), e = mid([0.20, 0.50, -0.82], [0, 0, -1], up), c = e[0] * D[0] + e[1] * D[1] + e[2] * D[2], E = unit(plus(e, D, -c)), A: V3 = [-E[0], -E[1], -E[2]];
      const nock = plus(grip, E, 0.169 + 0.375 * k), full: V3 = [-0.195, 1.335, 0.645 - 0.544];
      s.reach(0, ...grip, [0.7, -0.7, 0.1]).prop(`bow_${Math.round(24 * k)}`, 'ground', grip, { dir: D, edge: E, along: 0.5, moves: true }).prop('quiver', 'trunk', [0.05, 0.42, -0.225], { dir: [-0.35, 0.93, -0.05] });
      // the right hand: over the shoulder to the quiver, to the string, back to the cheek, and open again
      const hangs = outside(s, -0.335, 0.03, 0.05), string = plus(nock, E, 0.035), bag = outside(s, -0.185, 0.76, -0.195), out = outside(s, -0.335, 0.90, -0.08), free = plus(full, [-0.04, 0.02, -0.15]), by = outside(s, -0.27, 0.30, 0.26);
      const hand = shoots ? (u < 0.25 ? path(u, [0, ...hangs], [0.035, ...outside(s, -0.38, 0.48, -0.18)], [0.08, ...bag], [0.10, ...bag], [0.15, ...out], [0.19, -0.31, 1.42, 0.06], [0.245, ...string]) : snap < 0 ? string : path(snap, [0, ...plus(full, [0, 0, -0.035])], [0.13, ...free], [0.95, ...free], [2.25, ...hangs])) : path(u, [0.01, ...hangs], [0.06, ...by], [0.12, ...string], [0.84, ...string], [0.91, ...by], [0.98, ...hangs]);
      s.reach(1, ...hand, mid([-0.5, -0.9, -0.5], [-0.5, 0.25, -1], shoots && u < 0.24 ? spell(u, 0, 0.06, 0.16, 0.24) * 0.6 : up));
      const SHOT = { along: SHAFT, moves: true } as const, spot = (j: number): V3 => [(dice(j, seed) - 0.5) * 0.46, 0.56 + (dice(j, seed + 0.5) - 0.5) * 0.44, far + 0.01], p = snap / (far / SPEED);
      if (shoots) {
        if (u > 0.085 && snap < 0) { const q = ramp(u, 0.13, 0.23), dir = unit(mid(mid([0.25, -0.95, 0.20], [-0.75, -0.25, 0.55], ramp(u, 0.11, 0.17)), A, q)); s.prop('shot', 'ground', u < 0.25 ? plus(hand, unit(dir), -0.035) : nock, { dir, moves: true }); }
        // those that have hit already, and the one on its way
        s.prop('target', 'ground', [0, 0, far - 0.02]);
        const sticks = (j: number, wobble = 0) => { const a = (dice(j, seed + 0.2) - 0.5) * 0.16; s.prop('shot', 'ground', spot(j), { ...SHOT, dir: unit([a, -0.10 + wobble, 1]) }); };
        for (let j = Math.max(0, n - (p < 1 ? 3 : 2)); j < n; j++) sticks(j);
        if (p >= 1) sticks(n, 0.05 * Math.sin((p - 1) * 30) * Math.exp(-(p - 1) * 3)); else if (snap >= 0) { const from = plus([full[0], full[1], full[2]], [0, 0, 1], SHAFT), to = spot(n), rise = 0.012 * far * far * 0.5; s.prop('shot', 'ground', plus(mid(from, to, p), [0, 1, 0], rise * 4 * p * (1 - p)), { ...SHOT, dir: unit([to[0] - from[0], to[1] - from[1] + 4 * rise * (1 - 2 * p), to[2] - from[2]]) }); }
      }
      // where they look: into the quiver they do not need to, along the arrow, and then after it
      const [hx, hy] = spot(n), well = Math.hypot(hx, hy - 0.56) < 0.13, after = shoots ? spell(u, 0.66, 0.70, 0.84, 0.92) : 0;
      s.head.set([0.06 + 0.10 * (1 - up) + (well ? 0.14 * Math.sin(u * 110) : 0) * after + 0.20 * spell(u, 0.16, 0.21, 0.26, 0.34) * (shoots ? 1 : 0), -0.10 * (1 - up) + (well ? 0 : 0.20 * Math.sin(u * 95)) * after, 0.10 * k]);
      s.jaw = 0.02 + (well ? 0.16 : 0.06) * after;
    },
    cues: [[0.34, (e) => e.audio.play('draw', ...e.hand(1), 0.10)], [LOOSE, (e) => { if (e.far > 0.6) e.audio.play('bow', ...e.hand(0), 0.24); }], [(b) => Math.min(0.99, LOOSE + b.far / SPEED / 5.6), (e) => { if (e.far > 0.6) { const at = e.at(0, 0.56, e.far - 0.1); e.audio.play('arrowHit', ...at, 0.30); e.fx.dust(...at, B.THATCH, 4); } }]],
  },
};
/** Where it steams while they cook, if it does. */
const camps = (e: Scene) => e.far > 0.15 && e.far < 0.6, vapour = (e: Scene) => (e.far > 0.03 ? e.at(0, (e.far > 0.6 ? e.far : camps(e) ? HANGS : 0.05) + 0.26, 0.68) : e.at(0.1, 1, 0.3));
function steams(e: Scene) { if (e.far > 0.03) e.fx.smoke(...vapour(e), 1, 0.9); if (camps(e)) e.fx.smoke(...e.at(e.n % 2 ? 0.2 : -0.2, 0.55, 0.85), 1, 0.45); }
/** Dough under both hands. */
function presses(e: Scene) { e.audio.play('thud', ...e.at(0, (e.far || 0.9) + 0.05, 0.62), 0.06, 1.3 + 0.1 * (e.n % 3)); }
/** The nib on the paper. */
function scratch(e: Scene, rate: number) { e.audio.play('brush', ...e.hand(1), 0.05, rate * (1.5 + 0.2 * e.seed)); }
