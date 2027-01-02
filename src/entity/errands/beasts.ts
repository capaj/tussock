import { angleDelta, clamp } from '../../core/math.ts';
import { free } from '../../game/physics.ts';
import { pos } from '../../game/places.ts';
import * as B from '../../world/blocks.ts';
import { EDGE, type Act } from '../acts.ts';
import { ramp } from '../bodies/timing.ts';
import type { Doer, Doing, Errand, Perch, Steps } from '../errands.ts';
import type { Mob } from '../mobs.ts';
import type { Spot } from '../wit.ts';

/**
 * With the animals of the village. None of them loses any milk or wool over it. Most of them are shut in, and nobody opens the gate for this, or all of
 * them would be out in no time: whoever wants something from them reaches over the fence, or climbs over it.
 */

/** Ticks that one round of each of these takes, see bodies/clips/beasts.ts. */
const PET = 72, GROOM = 66, MILK = 26, FEED = 68, SHOO = 25, STOOP = 34;
/** How far they go for it, and until when by day they climb over a fence: nobody is to be in there when the bell rings. */
const FAR = 46, LATEST = 8000;
/** What is added to the height of a back when the head of the animal is to their right, and how high they sit to milk a cow. */
const RIGHT = 4, STOOL = 0.24;

/** A mouth that is so many metres ahead of the middle of the animal and so high up, when its head is down by that much, 0..1. */
type Mouth = readonly [bows: number, ahead: number, high: number];
/** What one has to know about an animal to get at it, as long as it is grown up. */
interface Build {
  /** How high its back is, and half of how broad it is there. */
  back: number; half: number;
  /** How far towards its head one stands beside it. */
  along: number;
  /** Where it takes things from a hand, and where from the hand of a child. */
  mouth: Mouth; low?: Mouth;
  likes: readonly string[];
}
const BUILDS: Record<string, Build> = {
  horse: { back: 1.46, half: 0.26, along: 0.25, mouth: [0.2, 1.36, 1.14], low: [0.4, 1.34, 0.88], likes: ['carrot', 'apple', 'wheat'] },
  shagbrow: { back: 1.60, half: 0.47, along: 0.25, mouth: [0.2, 1.62, 1.15], low: [0.5, 1.56, 0.88], likes: ['wheat'] },
  camel: { back: 1.78, half: 0.31, along: 0.20, mouth: [0.7, 1.75, 1.37], likes: ['wheat'] },
  drumlin: { back: 1.23, half: 0.41, along: 0.15, mouth: [0.3, 0.97, 1.00], low: [0.3, 0.97, 1.00], likes: ['wheat', 'carrot'] },
  pig: { back: 0.82, half: 0.25, along: 0.15, mouth: [0, 0.80, 0.60], low: [0, 0.80, 0.60], likes: ['carrot', 'apple'] },
  lopkin: { back: 0.41, half: 0.10, along: 0.02, mouth: [0, 0.38, 0.39], low: [0, 0.38, 0.39], likes: ['carrot'] },
  cat: { back: 0.42, half: 0.08, along: 0.15, mouth: [0, 0.4, 0.4], likes: [] },
};
const kinds = (...k: string[]): ReadonlySet<string> => new Set(k);
const CATTLE = kinds('horse', 'shagbrow', 'camel', 'drumlin', 'pig', 'lopkin'), TALL = kinds('horse', 'shagbrow', 'camel'), PECKS = kinds('drumlin', 'pig', 'lopkin'), COWS = kinds('shagbrow'), CATS = kinds('cat'), GREEDY = kinds('drumlin', 'pig', 'shagbrow', 'lopkin', 'cat'), GOLEM = kinds('iron_golem');
const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
type Flat = { x: number; z: number };

// ------------------------------------------------------------------ whom they go to

const cellOf = ({ body: b }: Mob): Spot => [Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z)];
/** Nobody else comes to an animal that somebody is with already: it counts as a place down below where there is nothing else to be had. */
const own = (q: Mob): Spot => [q.id, 0, 0];
/** One of the closest of them who has time for some company, and can be got at. They have it to themselves from now on. */
function some(d: Doer, kinds: ReadonlySet<string>, fit: (q: Mob) => boolean = () => true, far = FAR): Mob | null {
  const [x, , z] = d.home, { m } = d, l = d.g.mobs.list.filter((q) => kinds.has(q.kind) && q.calm && !q.lost && !q.tended && !q.sits && Math.hypot(q.body.x - x, q.body.z - z) < far && Math.abs(q.body.y - m.body.y) < 7 && d.haunts.free(own(q), d.who) && d.stands(...cellOf(q)) && q.body.y - Math.floor(q.body.y + 0.1) < 0.2 && fit(q)).sort((a, b) => m.near(a.body) - m.near(b.body)).slice(0, 4), q = l.length ? d.r.pick(l) : null;
  if (q) d.claim(own(q));
  return q;
}
const grown = (q: Mob) => !q.grow;
/** They are around, and it is not too late to climb over the fence. */
const around = (d: Doer, kinds: ReadonlySet<string>) => d.clock < LATEST && d.animal(kinds, FAR) !== null;
/** Those who grow things, and those without a trade, look after the animals more often than the others. */
const keen = (d: Doer) => (d.job === 'farmer' || d.job === 'butcher' || d.job === null ? 1.5 : 0.8);

// ------------------------------------------------------------------ fences

/** Where one gets over a fence: from there, over this, and down in there. */
interface Way { out: Spot; rail: Spot; in: Spot }
interface Pen { inside: ReadonlySet<number>; ways: Way[] }
/** Whatever is larger than that is no pen, but the wide world. */
const WIDEST = 220;
/** The fence around somebody, or null if they can go wherever they like. */
function penOf(d: Doer, q: Mob): Pen | null {
  const inside = new Set<number>(), ways: Way[] = [], next: Spot[] = [cellOf(q)], { get } = d.g, level = (x: number, y: number, z: number): Spot | null => { for (const h of [0, 1, -1]) if (d.stands(x, y + h, z)) return [x, y + h, z]; return null; };
  while (next.length) {
    const at = next.pop()!, [x, y, z] = at, k = pos(x, y, z);
    if (inside.has(k)) continue;
    if (inside.size >= WIDEST) return null;
    inside.add(k);
    for (const [dx, dz] of SIDES) {
      const on = level(x + dx, y, z + dz);
      if (on) { next.push(on); continue; }
      if (!B.FENCES.has(get(x + dx, y, z + dz) & 255) || get(x + dx, y + 1, z + dz) || get(x + dx, y + 2, z + dz)) continue;
      const out = d.stands(x, y, z) && level(x + dx * 2, y, z + dz * 2);
      if (out && out[1] >= y) ways.push({ out, rail: [x + dx, y, z + dz], in: at });
    }
  }
  const all = ways.filter((w) => !inside.has(pos(...w.out)));
  return all.length ? { inside, ways: all } : null;
}
const far = (a: Spot, { x, z }: Flat) => Math.hypot(a[0] + 0.5 - x, a[2] + 0.5 - z);
/** Goes to the fence, where it is not too far for anybody. Null when one does not get there. */
function* fence(d: Doer, pen: Pen, q: Mob, fit: (w: Way) => boolean = () => true): Steps<Way | null> {
  const cost = (w: Way) => far(w.out, d.m.body) + 0.7 * far(w.in, q.body);
  let l = [...pen.ways].sort((a, b) => cost(a) - cost(b));
  for (let i = 0; i < 3; i++) {
    const w = l.find(fit);
    if (!w) return null;
    if (d.claim(w.out) && (yield* d.go(w.out, 0.35, 1.3))) return w;
    l = l.filter((o) => Math.hypot(o.out[0] - w.out[0], o.out[2] - w.out[2]) > 3);
  }
  return null;
}
const middle = ([x, , z]: Spot): Flat => ({ x: x + 0.5, z: z + 0.5 });
/** Up onto the fence, a look around, and down on the other side. */
function* climb(d: Doer, [x, y, z]: Spot, to: Spot): Steps {
  const { m, who } = d, b = m.body, dx = Math.sign(to[0] - x), dz = Math.sign(to[2] - z), yaw = Math.atan2(dx, dz);
  yield* d.close(x + 0.5 - dx * 0.75, z + 0.5 - dz * 0.75);
  for (let i = 0; i < 20 && (Math.abs(angleDelta(m.yaw, yaw)) > 0.15 || !b.onGround); i++) { m.halt(); m.face(to[0] + 0.5, to[2] + 0.5, 0.25); yield 0; }
  const p: Perch = { cell: null, x: x + 0.5, y: b.y, z: z + 0.5, yaw, high: clamp(y + 1 - b.y, EDGE, 1), from: [b.x, b.y, b.z], on: 0, leaves: false };
  who.perch = p;
  while (who.perch === p && p.on < 1 && !p.leaves) yield 0;
  if (!p.leaves) yield* d.wait(d.r.int(6, 36));
  p.from = [to[0] + 0.5, to[1], to[2] + 0.5]; p.leaves = true;
  while (who.perch === p) yield 0;
}
/** Goes in to somebody who is shut in, does something there, and comes out again. When somebody calls them away, they get out at once. */
function* inside(d: Doer, q: Mob, story: () => Steps): Steps {
  const pen = penOf(d, q);
  if (!pen) { yield* story(); return; }
  const closest = () => [...pen.ways].sort((a, b) => far(a.in, d.m.body) - far(b.in, d.m.body))[0]!, way = yield* fence(d, pen, q);
  if (!way) return;
  let back = true;
  try {
    yield* climb(d, way.rail, way.in);
    yield* story();
    const w = closest();
    if (yield* d.go(w.in, 0.4)) { yield* climb(d, w.rail, w.out); back = false; }
  } finally {
    const { body: b } = d.m, [x, y, z] = closest().out;
    if (back) d.who.perch = { cell: null, x: b.x, y: b.y, z: b.z, yaw: Math.atan2(x + 0.5 - b.x, z + 0.5 - b.z), high: 0.5, from: [x + 0.5, y, z + 0.5], on: 1, leaves: true };
  }
}
/** Is there a fence on all sides, as far as one can tell from here? */
function shut(d: Doer): boolean {
  const [x, y, z] = d.here, { get } = d.g;
  let n = 0;
  for (const [dx, dz] of SIDES) { let k = 1; while (k < 13 && !B.SOLID[get(x + dx * k, y, z + dz * k) & 255]) k++; const id = get(x + dx * k, y, z + dz * k) & 255; if (k === 13) return false; if (B.FENCES.has(id) || B.GATES.has(id)) n++; }
  return n > 2;
}

// ------------------------------------------------------------------ what the animals do meanwhile

/** Looks straight ahead. */
const ahead = (q: Mob) => { const { x, y, z, h } = q.body; q.watch(x + Math.sin(q.yaw) * 4, y + h * 0.85, z + Math.cos(q.yaw) * 4, 4); };
/** Puts its head down so far, 0..1, and slowly. */
const bows = (q: Mob, k: number) => { q.graze = clamp(q.graze + clamp(k - q.graze, -0.05, 0.05), 0, 1); };
/** Keeps still, with its head up. */
const still = (d: Doer, q: Mob, strokes = false) => { d.hold(q, strokes); ahead(q); bows(q, 0); };
/** It keeps still while they do that. */
function* held<T>(d: Doer, q: Mob, all: Steps<T>): Steps<T> {
  try { for (;;) { still(d, q); const { done, value } = all.next(); if (done) return value as T; yield value as number; } } finally { all.return(undefined as T); }
}
/** Goes to an animal. As soon as it sees them coming it waits for them. */
function* meets(d: Doer, q: Mob, near: number, pace?: number): Steps<boolean> {
  const { m } = d, b = m.body, f = q.body;
  if (m.near(f) > 14 && !(yield* d.go(cellOf(q), 10, pace))) return false;
  for (const way = d.meet(q, near, pace); ;) {
    if (m.near(f) < 11) { d.hold(q); if (q.gentle || Math.abs(angleDelta(q.yaw, Math.atan2(b.x - f.x, b.z - f.z))) < 0.85) q.watch(b.x, b.y + b.h * 0.9, b.z, 6); }
    const { done, value } = way.next();
    if (done) return value as boolean;
    yield value as number;
  }
}
/** A small step to there. Returns how far away that was. */
function steps({ body: b }: Mob, { x, z }: Flat): number {
  const dx = x - b.x, dz = z - b.z, l = Math.hypot(dx, dz), k = Math.min(1, 0.04 / (l || 1));
  if (l > 0.03) { b.vx = dx * k; b.vz = dz * k; }
  return l;
}
/** It gets there step by step, and a bit further round to whoever has something for it. True once it stands as it should. */
function settles(d: Doer, q: Mob, at: Flat, to: Flat): boolean {
  const f = q.body, l = steps(q, at);
  d.hold(q); ahead(q);
  q.face(to.x, to.z, 0.06);
  return l < 0.08 && Math.abs(angleDelta(q.yaw, Math.atan2(to.x - f.x, to.z - f.z))) < 0.06;
}
/** They call an animal, and it comes to that place and looks at them. False when it does not feel like it, or something is in its way. */
function* calls(d: Doer, q: Mob, at: Flat, me: Flat): Steps<boolean> {
  const f = q.body, { g } = d;
  let best = Infinity, idles = 0, there = false;
  yield* d.wait(500, { to: at, talks: true, until: () => {
    const l = Math.hypot(f.x - at.x, f.z - at.z);
    if (l < best - 0.1) { best = l; idles = 0; }
    if (!q.calm) return true;
    if (++idles > 130) return (there = l < 0.16 && Math.abs(angleDelta(q.yaw, Math.atan2(me.x - f.x, me.z - f.z))) < 0.2);
    if (l > 2.3 || q.walking) { if ((g.tick + q.id) % 16 === 0) q.go(Math.floor(at.x), Math.floor(f.y + 0.1), Math.floor(at.z)); return false; }
    bows(q, 0);
    return (there = settles(d, q, at, me));
  } });
  return there;
}
/** Comes along to eat what lies on the ground there. */
function feasts(d: Doer, q: Mob, at: Spot) {
  const f = q.body, { g } = d;
  if (!q.calm) return;
  if (far(at, f) > 0.9 && q.graze < 0.3) { if (!q.walking && (g.tick + q.id * 7) % 16 === 0) q.go(...at); return; }
  d.hold(q); ahead(q); bows(q, 0.93 + 0.06 * Math.sin(g.tick * 0.5 + q.id));
  if (q.graze > 0.8 && (g.tick + q.id * 11) % 34 === 0) g.audio.play('eat', f.x, f.y + 0.2, f.z, 0.10, 0.75);
}

// ------------------------------------------------------------------ beside them

/** Does it, and how far away something is goes on to count until the movement has faded away. */
function* does(d: Doer, a: Act, ticks: number, far: number, o: Doing): Steps { d.far = far; yield* d.act(a, ticks, { ...o, far }); yield* d.wait(10, { to: o.to }); d.far = 0; }
/** How high its back is in their own measure: for a child everything is higher. */
const backOf = (d: Doer, q: Mob) => (BUILDS[q.kind]!.back * q.big) / d.m.big;
/** How far from the middle of its back they stand, so that a hand gets there. */
const aside = (d: Doer, q: Mob) => { const high = backOf(d, q); return (high < 0.6 ? 0.62 : high < 1 ? 0.68 : high < 1.35 ? 0.78 : 0.58 + 0.08 * ramp(high, 1.64, 1.76) + (BUILDS[q.kind]!.half * q.big) / d.m.big) * d.m.big; };
/** Where they stand now: what they face, on which side of it, 1 = its left one, and how far that is from its middle, to the side and towards its head. */
interface Flank { to: Flat; side: 1 | -1; out: number; along: number }
/** Others push and shove in there: whoever was moved aside gets back to where a hand is long enough. */
function stays(d: Doer, q: Mob, o: Flank) {
  const f = q.body, s = Math.sin(q.yaw), c = Math.cos(q.yaw), { to, out, along, side } = o;
  to.x = f.x + s * along; to.z = f.z + c * along;
  steps(d.m, { x: to.x + c * side * out, z: to.z - s * side * out });
}
/** A place beside an animal, and which way it looks then. */
interface Beside extends Flat { yaw: number; side: 1 | -1 }
/** It stops, and raises its head. */
function* halts(d: Doer, q: Mob): Steps { const f = q.body; for (let i = 0, x = NaN, z = NaN; i < 40 && !(f.x === x && f.z === z && q.graze < 0.02); i++) { ({ x, z } = f); still(d, q); yield 0; } }
/** Goes right up to the side of an animal, or to its head if `out` is 0, and it waits for that. Large ones stay as they stand if there is room beside them, and the others turn to whoever comes. */
function* flank(d: Doer, q: Mob, out = aside(d, q), along = BUILDS[q.kind]!.along * q.big, side: 1 | -1 | 0 = 0): Steps<Flank | null> {
  const { m, g } = d, b = m.body, f = q.body, large = f.w > 1.1;
  if (!(yield* meets(d, q, f.w / 2 + 1.5))) return null;
  /** The cell from which it is only a small step to there. Nothing may stand there, and nothing between the two of them. */
  const cell = ({ x, z }: Flat): Spot | null => {
    let best = 0.95, at: Spot | null = null;
    for (const dx of [0, -0.5, 0.5]) for (const dz of [0, -0.5, 0.5]) { const c: Spot = [Math.floor(x + dx), Math.floor(f.y + 0.1), Math.floor(z + dz)], l = far(c, { x, z }); if (l < best && d.stands(...c)) { best = l; at = c; } }
    return at && free(g.get, x, at[1] + 0.02, z, b.w - 0.04, 1.5) && [0.3, 0.6, 0.9].every((k) => free(g.get, x + (f.x - x) * k, at![1] + 0.02, z + (f.z - z) * k, 0.2, 0.8)) ? at : null;
  };
  for (let tries = 0; tries < 4 && q.calm; tries++) {
    yield* halts(d, q);
    const a = Math.atan2(b.x - f.x, b.z - f.z), l = Math.hypot(out, along), lean = Math.atan2(along, out), all: Beside[] = [];
    const add = (to: number, side: 1 | -1, yaw = to - side * (Math.PI / 2 - lean)) => { all.push({ x: f.x + Math.sin(to) * l, z: f.z + Math.cos(to) * l, yaw, side }); };
    if (large && out) { const here = angleDelta(q.yaw, a) > 0 ? 1 : -1; for (const k of [side || here, -(side || here)] as (1 | -1)[]) add(q.yaw + k * (Math.PI / 2 - lean), k); } // the way it looks is to their left when they are on its left side
    else if (large) for (const k of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.2, -2.2, 3]) add(q.yaw + k, 1);
    else for (const k of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, 3]) add(a + k, angleDelta(q.yaw, a + k) > 0 ? 1 : -1);
    const p = all.find((o) => cell(o));
    if (!p) { q.wander(5); for (let i = 0; i < 70 && q.calm && (q.walking || i < 10); i++) yield 0; continue; } // it gets out of its corner
    const turns = function* <T>(way: Steps<T>): Steps<T> { for (;;) { still(d, q); q.yaw += clamp(angleDelta(q.yaw, p.yaw), -0.07, 0.07); const { done, value } = way.next(); if (done) return value as T; yield value as number; } }, off = () => Math.hypot(b.x - p.x, b.z - p.z);
    if (large && out && p.side !== (angleDelta(q.yaw, a) > 0 ? 1 : -1)) { const k = f.w / 2 + 1.1, behind: Spot = [Math.floor(f.x - Math.sin(q.yaw) * k), Math.floor(f.y + 0.1), Math.floor(f.z - Math.cos(q.yaw) * k)]; if (d.stands(...behind)) yield* turns(d.go(behind, 0.7)); } // around it, and not through it
    if ((off() < 1.2 && Math.abs(f.y - b.y) < 0.4) || (yield* turns(d.go(cell(p)!, 0.6)))) yield* turns(d.close(p.x, p.z));
    for (let i = 0; i < 40 && Math.abs(angleDelta(q.yaw, p.yaw)) > 0.05; i++) { still(d, q); q.yaw += clamp(angleDelta(q.yaw, p.yaw), -0.07, 0.07); yield 0; }
    if (off() < 0.1) return { to: { x: f.x + Math.sin(q.yaw) * along, z: f.z + Math.cos(q.yaw) * along }, side: p.side, out, along };
  }
  return null;
}
const highOf = (d: Doer, q: Mob, { side }: Flank) => backOf(d, q) + (side > 0 ? 0 : RIGHT);
/** Strokes it for a while. */
function* strokes(d: Doer, q: Mob, at: Flank, rounds: number): Steps {
  if (q.gentle) q.say('purr');
  yield* does(d, 'pet', PET * rounds, highOf(d, q, at), { to: at.to, keeps: q, strokes: true, until: () => { still(d, q, true); stays(d, q, at); return !q.calm; } });
}

// ------------------------------------------------------------------ something to eat

/** How far ahead of somebody the open hand is when the mouth is that high up, and the highest one they get to. */
const palm = (high: number) => (high < 0.8 ? 0.48 : 0.52 - 0.18 * ramp(high, 1.25, 1.65)), HIGHEST = 1.7;
/** Holds something out to an animal until it has taken all of it out of their hand. Over the fence, if there is one. False when that is no good, because the animal does not get there. */
function* treats(d: Doer, q: Mob, pen: Pen | null): Steps<boolean> {
  const { m, r, g } = d, b = m.body, f = q.body, w = BUILDS[q.kind]!, [down, front, high] = (d.child ? w.low : undefined) ?? w.mouth, up = Math.min(HIGHEST, (high * q.big) / m.big), long = front * q.big + (palm(up) + 0.05) * m.big, thing = r.pick(w.likes);
  let at: Flat, me: Flat;
  d.take(thing);
  if (pen) {
    let tries = 0;
    const room = ({ out: o, in: i }: Way) => { const [x, , z] = o, [X, Y, Z] = i, nx = Math.sign(X - x), nz = Math.sign(Z - z); return o[1] === i[1] && (f.w < 1.1 || [-1, 0, 1].every((k) => [1, 2].every((n) => pen.inside.has(pos(X + nx * n + nz * k, Y, Z + nz * n + nx * k))))); }, way = yield* fence(d, pen, q, (w) => room(w) && tries < 4 && (tries++, q.finds(...w.in)));
    if (!way) return false;
    // both of them stand between two posts, if there is room for that, and the animal as close to the fence as it gets, or only with its nose between the rails
    const { out: [ox, oy, oz], rail: [rx, ry, rz] } = way, nx = Math.sign(rx - ox), nz = Math.sign(rz - oz), aside = [1, -1].find((k) => B.FENCES.has(g.get(rx + nz * k, ry, rz + nx * k) & 255) && d.stands(ox + nz * k, oy, oz + nx * k) && pen.inside.has(pos(way.in[0] + nz * k, way.in[1], way.in[2] + nx * k))) ?? 0;
    const close = Math.min(w.mouth[2] * q.big > 0.95 ? f.w / 2 + 0.17 : front * q.big - 0.05, long - b.w / 2 - 0.14), x = rx + 0.5 + nz * aside * 0.5, z = rz + 0.5 + nx * aside * 0.5;
    at = { x: x + nx * close, z: z + nz * close }; me = { x: x + nx * (close - long), z: z + nz * (close - long) };
    yield* d.close(me.x, me.z);
  } else {
    if (!(yield* flank(d, q, 0, long))) return false;
    me = { x: b.x, z: b.z }; at = { x: f.x, z: f.z };
  }
  d.say();
  if (!(yield* calls(d, q, at, me))) return false;
  try {
    yield* does(d, 'feed', FEED * 2 * r.int(2, 4), up, { with: thing, to: at, until: () => { settles(d, q, at, me); steps(m, me); bows(q, down + 0.035 * Math.sin(g.tick * 0.55)); return !q.calm; } });
    d.take(null);
    for (let i = 0; i < 24; i++) { still(d, q); yield 0; }
    if (r.chance(0.4)) q.say('idle');
  } finally { q.graze = 0; }
  return true;
}
/** Throws grain to those who like that, and whoever is around comes for it. */
function* scatters(d: Doer, q: Mob, pen: Pen | null): Steps {
  const { m, r, g } = d, b = m.body;
  d.take('bowl');
  let to: Flat, spots: Spot[];
  if (pen) {
    const way = yield* fence(d, pen, q);
    if (!way) return;
    const [x, y, z] = way.in, dx = Math.sign(x - way.out[0]), dz = Math.sign(z - way.out[2]);
    to = middle(way.rail); spots = [[0, 0], [0, 1], [0, -1], [1, 0], [1, 1], [1, -1]].map(([n, s]) => [x + dx * n! + dz * s!, y, z + dz * n! + dx * s!] as Spot).filter((c) => pen.inside.has(pos(...c)));
  } else {
    if (!(yield* meets(d, q, 2.6))) return;
    to = { x: q.body.x, z: q.body.z };
    const dx = to.x - b.x, dz = to.z - b.z, l = Math.hypot(dx, dz) || 1, y = d.here[1];
    spots = [[1.4, 0], [1.5, 0.9], [1.5, -0.9], [2.2, 0.4]].map(([n, s]) => [Math.floor(b.x + (dx / l) * n! + (dz / l) * s!), y, Math.floor(b.z + (dz / l) * n! - (dx / l) * s!)] as Spot).filter((c) => d.stands(...c));
  }
  if (!spots.length) return;
  const guests = [q, ...g.mobs.list.filter((o) => o !== q && PECKS.has(o.kind) && o.calm && !o.tended && !o.sits && d.haunts.free(own(o), d.who) && o.near(q.body) < 9 && (!pen || pen.inside.has(pos(...cellOf(o)))))].slice(0, spots.length), until = () => { guests.forEach((o, i) => feasts(d, o, spots[i]!)); return false; };
  try {
    d.say();
    yield* does(d, 'feed', FEED * r.int(4, 7), pen ? 2 : 0, { with: 'seeds', to, until });
    yield* d.wait(r.int(120, 260), { with: null, to, until });
    d.take(null);
    for (let i = 0; i < 20; i++) { for (const o of guests) still(d, o); yield 0; }
  } finally { for (const o of guests) if (o.calm) o.graze = 0; }
}

// ------------------------------------------------------------------ cows

/** With the stool and the pail to the side of a cow, and with a full pail back again. */
function* milks(d: Doer, q: Mob): Steps {
  const { m, r } = d, at = yield* flank(d, q, 1.2, -0.2);
  if (!at) return;
  const { x, z } = q.body, until = () => { still(d, q); steps(q, { x, z }); return !q.calm; }, yaw = Math.atan2(at.to.x - m.body.x, at.to.z - m.body.z);
  d.take(null);
  yield* d.act('stoop', STOOP, { to: at.to, until });
  const sits = d.down(yaw, STOOL);
  while (!sits.next().done) { still(d, q); if (m.sits) d.now = 'milk'; yield 0; } // the stool is there as soon as they sit on it
  yield* d.act('milk', MILK * r.int(22, 36), { to: at.to, until });
  d.drop();
  yield* d.up();
  yield* held(d, q, d.wait(12, { to: at.to }));
  yield* d.act('stoop', STOOP, { to: at.to, until });
  d.take('milk_bucket');
  if (r.chance(0.6)) q.say('idle');
}

export const BEASTS: readonly Errand[] = [
  {
    name: 'feeding', on: 'day', rest: 4200,
    urge: (d) => (d.clock < 9000 && d.animal(CATTLE, FAR) ? keen(d) : 0),
    *run(d) {
      const { r } = d, q = some(d, CATTLE);
      if (!q) return;
      const pen = penOf(d, q);
      if (PECKS.has(q.kind) && r.chance(q.kind === 'drumlin' ? 0.5 : 0.75)) yield* scatters(d, q, pen);
      else if ((pen && BUILDS[q.kind]!.mouth[2] * q.big < 0.9) || !(yield* treats(d, q, pen))) { if (d.clock < LATEST && q.calm) yield* inside(d, q, function* () { yield* treats(d, q, null); }); } // its mouth is below the rail, or it does not get there
      d.drop();
    },
  },
  {
    name: 'stroking', on: 'day',
    urge: (d) => (d.animal(CATS, 30) ? 1.1 : around(d, CATTLE) ? 0.4 : 0),
    *run(d) {
      const { r } = d, cat = some(d, CATS, grown, 30), q = cat && (r.chance(0.75) || d.clock > LATEST) ? cat : d.clock < LATEST ? some(d, CATTLE) : null;
      if (q) yield* inside(d, q, function* () { const at = yield* flank(d, q); if (at) yield* strokes(d, q, at, r.int(3, 6)); });
    },
  },
  {
    name: 'grooming', on: 'day', rest: 4800,
    urge: (d) => (around(d, TALL) ? 0.8 * keen(d) : 0),
    *run(d) {
      const { r } = d, q = some(d, TALL, grown);
      if (q) yield* inside(d, q, function* () {
        let side: 1 | -1 | 0 = 0;
        for (const last of [false, true]) {
          const at: Flank | null = yield* flank(d, q, undefined, undefined, side);
          if (!at) return;
          yield* does(d, 'groom', GROOM * r.int(4, 7), highOf(d, q, at), { with: null, to: at.to, keeps: q, until: () => { still(d, q); stays(d, q, at); return !q.calm; } });
          if (last || r.chance(0.3)) { yield* strokes(d, q, at, 1); return; }
          side = at.side > 0 ? -1 : 1; // and now the other one
        }
      });
    },
  },
  {
    name: 'milking', on: 'day', rest: 6000,
    urge: (d) => (around(d, COWS) ? (d.clock < 4000 || d.clock > 6500 ? 1.4 : 0.6) * keen(d) : 0),
    *run(d) {
      const { r } = d, q = some(d, COWS, grown);
      if (!q) return;
      d.take('bucket');
      yield* inside(d, q, () => milks(d, q));
      if (d.thing !== 'milk_bucket') return;
      d.take(null, 'pail');
      const home = d.find('store', 30);
      if (home ? yield* d.to(home, 1) : yield* d.go(d.home, 1.4, 1)) yield* d.act('stoop', STOOP, { to: home?.on });
      d.drop();
      if (r.chance(0.5)) yield* d.act('stretch', r.int(50, 70));
    },
  },
  {
    name: 'shooing', on: 'day', rest: 1200, wet: true,
    urge: (d) => (thief(d) ? 3 : 0),
    *run(d) {
      const q = thief(d), { m, r, g } = d;
      if (!q) return;
      const f = q.body, [x, , z] = eaten(d, q)!, l = Math.hypot(x + 0.5 - f.x, z + 0.5 - f.z), crop = l > 0.7 ? middle([x, 0, z]) : m.body, from = { x: crop.x, z: crop.z };
      if (!(yield* d.meet(q, 2.8, 1.9))) return;
      d.say();
      const away = () => { if (q.calm && !q.walking && (g.tick + q.id) % 10 === 0) q.wander(9, from); return false; }, watch = () => ({ x: f.x, y: f.y + f.h * 0.7, z: f.z });
      yield* d.act('shoo', SHOO * 6, { with: null, to: f, watch, until: () => away() || m.near(f) > 3.3 });
      d.take(null, 'shoo');
      for (let i = 0, to = r.int(70, 130); i < to && m.near(f) < 9; i++) { // some steps after it
        away(); m.watch(f.x, f.y + f.h * 0.7, f.z);
        if (m.near(f) < 2.4) m.halt(); else if (i % 12 === 0) m.go(Math.floor(f.x), Math.floor(f.y + 0.1), Math.floor(f.z), 200);
        yield m.spec.walk;
      }
      yield* d.act('shoo', SHOO * 2, { to: f, watch, until: away });
      d.drop();
      yield* d.wait(r.int(50, 90), { to: f, watch });
    },
  },
  {
    name: 'beast_over', on: 'day', rest: 200, wet: true,
    urge: (d) => (shut(d) ? 60 : 0),
    *run(d) { const pen = penOf(d, d.m), w = pen && [...pen.ways].sort((a, b) => far(a.in, d.m.body) - far(b.in, d.m.body))[0]; if (w && (yield* d.go(w.in, 0.4))) yield* climb(d, w.rail, w.out); },
  },
  {
    name: 'beast_stroking', on: 'child',
    urge: (d) => (d.animal(CATS, 26) ? 1.3 : 0),
    *run(d) {
      const { r } = d, q = some(d, CATS, grown, 26);
      if (!q) return;
      const at = yield* flank(d, q);
      if (!at) return;
      yield* strokes(d, q, at, r.int(3, 7));
      if (r.chance(0.4)) yield* d.act('wave', 40, { to: q.body });
    },
  },
  {
    name: 'beast_feeding', on: 'child', rest: 3600,
    urge: (d) => (d.clock < 9000 && d.animal(CATTLE, FAR) ? 1 : 0),
    *run(d) { const q = some(d, CATTLE, (o) => !!BUILDS[o.kind]!.low); if (q) yield* treats(d, q, penOf(d, q)); d.drop(); },
  },
  {
    name: 'beast_flower', on: 'child', rest: 4800,
    urge: (d) => (d.animal(GOLEM, 32) ? 0.9 : 0),
    *run(d) {
      const { m, r } = d, q = some(d, GOLEM, undefined, 32), grows = d.find('flower', 24);
      if (!q) return;
      if (grows && (yield* d.to(grows, 1.9))) yield* d.act('stoop', STOOP, { to: grows.on, with: null });
      d.take('flower_0');
      const f = q.body, sees = () => { d.hold(q); q.face(m.body.x, m.body.z, 0.08); q.watch(m.body.x, m.body.y + m.body.h * 0.9, m.body.z, 6); return !q.calm; };
      if (!(yield* d.meet(q, 1.9, 2))) return;
      const dx = m.body.x - f.x, dz = m.body.z - f.z, l = Math.hypot(dx, dz) || 1;
      for (const way = d.close(f.x + (dx / l) * 1.3, f.z + (dz / l) * 1.3); !way.next().done;) { sees(); yield 0; }
      yield* d.act('feed', FEED * 2 * r.int(2, 3), { with: 'flower_0', to: f, until: sees });
      yield* d.act('stoop', STOOP, { with: null, to: f, until: sees }); // it is not good at taking things, so that stays at its feet
      d.drop();
      yield* d.act('wave', 50, { to: f, until: sees });
      const y = d.yard(d.home, 6);
      if (y) yield* d.go(y.at, 1, 2.2);
    },
  },
];
/** What it stands in, or right beside, and what it should not eat. */
function eaten(d: Doer, q: Mob): Spot | null {
  const [x, y, z] = cellOf(q), { get } = d.g;
  for (const k of [0, 1, 2]) for (let dz = -k; dz <= k; dz++) for (let dx = -k; dx <= k; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== k) continue;
    const id = get(x + dx, y, z + dz) & 255;
    if (id === B.WHEAT || id === B.GOURD || id === B.BERRYBUSH || (get(x + dx, y - 1, z + dz) & 255) === B.TILLED) return [x + dx, y, z + dz];
  }
  return null;
}
/** Somebody who has no business among the crops, and is not safely behind a fence. */
const thief = (d: Doer): Mob | null => { const [x, , z] = d.home; return d.g.mobs.list.find((q) => GREEDY.has(q.kind) && q.calm && !q.lost && !q.tended && !q.sits && Math.hypot(q.body.x - x, q.body.z - z) < 36 && eaten(d, q) !== null && !penOf(d, q)) ?? null; };
