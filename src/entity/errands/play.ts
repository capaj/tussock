import * as B from '../../world/blocks.ts';
import { FAR } from '../acts.ts';
import { soft } from '../bodies/timing.ts';
import type { Doer, Errand, Steps } from '../errands.ts';
import type { Haunt } from '../haunts.ts';
import type { Mob } from '../mobs.ts';
import { findPath } from '../path.ts';
import type { Spot } from '../wit.ts';
import type { Settler } from '../wits/folk.ts';

/**
 * What children do all day, and what grown-ups do with them, or as soon as there is snow. Most of it takes two or three who begin at the same moment: they
 * agree on a place for each of them and on a tick, and from then on everybody knows their part by heart.
 */

/** Ticks that one round of each of these takes, see bodies/clips/play.ts: one throw, one snowball, once over the squares and back, sixteen turns of the rope, and so on. */
const THROW = 46, PELT = 78, COURSE = 180, ROPE = 198.4, COUNT = 128, GIDDY = 148, POKE = 96, BOUT = 208;
/** How they go about it can be told by how far away something is, see there as well: digs, or keeps low behind something; hops over squares that are there already, or comes from their other end; strikes second. */
const DIGS = 1, LURKS = 2, AGAIN = 1, BACK = 2, SECOND = 4;
/** How much faster than somebody who walks a child runs. */
const RUN = 1.9;
/** Ticks for which something goes on in the picture after they have begun with the next thing. What belongs to it has to stay as it is that long. */
const FADES = 10;

const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
/** Somewhere to the centimetre, and not just in some cell. */
interface Point { readonly x: number; readonly y: number; readonly z: number }
const middle = ([x, y, z]: Spot): Point => ({ x: x + 0.5, y, z: z + 0.5 });
const above = ([x, y, z]: Spot): Spot => [x, y + 1, z];
const cell = ({ body: b }: Mob): Spot => [Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z)];
const mind = (q: Mob) => q.wit as unknown as Settler;

// ------------------------------------------------------------------ where there is room for it

type Fit = (d: Doer, x: number, y: number, z: number) => boolean;
const ground = ({ g }: Doer, x: number, y: number, z: number) => g.get(x, y - 1, z) & 255;
/** Nobody plays in the crops, or among flowers and high grass. */
const lawn: Fit = (d, x, y, z) => { const v = d.g.get(x, y, z) & 255; return (!v || v === B.SNOW_LAYER) && ground(d, x, y, z) !== B.TILLED; };
/** Nothing grows there that would hide what is drawn on the ground. */
const bare: Fit = (d, x, y, z) => lawn(d, x, y, z) && ground(d, x, y, z) !== B.TURF && ground(d, x, y, z) !== B.MOSS;
const WHITE = new Set<number>([B.SNOWTURF, B.SNOW]);
/** There is snow to make a ball of. */
const snowy: Fit = (d, x, y, z) => lawn(d, x, y, z) && ((d.g.get(x, y, z) & 255) === B.SNOW_LAYER || WHITE.has(ground(d, x, y, z)));
/** And some of it lies around them, even if they stand on a path. */
const winter = (d: Doer) => { const [x, y, z] = d.here; return SIDES.some(([a, b]) => [1, 4].some((k) => [0, 1, -1].some((h) => snowy(d, x + a * k + b * 2, y + h, z + b * k - a * 2)))); };
/** Ground with a fence around it is as level and open as any, but it belongs to the horses: is there a way from there to them, or at least one that leads far away? */
function leads(d: Doer, [x, y, z]: Spot): boolean {
  const [a, b, c] = d.here, way = findPath(d.who.ground, x, y, z, a, b, c, 0, 2, 400), n = way.length;
  return n > 45 || Math.hypot((n ? way[n - 3]! : x) - a, (n ? way[n - 1]! : z) - c) < 1.5;
}

/**
 * Open and level ground somewhere around there, where nobody else is about to do something: cells that are so many steps ahead and to the side of each
 * other. From now on all of them are theirs. `ahead` is the way that leads from one to the next.
 */
function field(d: Doer, cells: readonly (readonly [number, number])[], { from = d.here, far = 9, fit = lawn }: { from?: Spot; far?: number; fit?: Fit } = {}): { at: Spot[]; ahead: readonly [number, number] } | null {
  const { r } = d;
  for (let i = 0, pens = 0; i < 60 && pens < 4; i++) {
    const x = from[0] + r.int(-far, far), z = from[2] + r.int(-far, far), [dx, dz] = r.pick(SIDES), side = r.chance(0.5) ? 1 : -1;
    for (const y of [from[1], from[1] + 1, from[1] - 1, from[1] + 2, from[1] - 2]) {
      if (!d.stands(x, y, z)) continue;
      const at = cells.map(([a, s]): Spot => [x + dx * a + dz * s * side, y, z + dz * a - dx * s * side]);
      if (at.every((c) => d.stands(...c) && fit(d, ...c) && d.haunts.free(c, d.who)) && d.open(at[0]!)) { if (leads(d, at[0]!)) { for (const c of at) d.claim(c); return { at, ahead: [dx, dz] }; } pens++; }
      break;
    }
  }
  return null;
}
/** So many cells in a row. */
const row = (n: number) => Array.from({ length: n }, (_, i) => [i, 0] as const);
/** The same with the last one right after the first: these are the places for two, and the rest only has to be free. */
const between = (n: number) => { const l = row(n); return [l[0]!, l[n - 1]!, ...l.slice(1, -1)]; };

// ------------------------------------------------------------------ with each other

/** What those who play together know of each other: who takes part, how many of them have got how far, and at which tick it begins. */
interface Game { readonly who: readonly Mob[]; readonly here: number[]; start: number }

/** Runs to an exact spot. */
function* reach(d: Doer, { x, y, z }: Point, pace = RUN): Steps<boolean> {
  if (!(yield* d.go([Math.floor(x), y, Math.floor(z)], 0.5, pace)) || !(yield* d.close(x, z))) return false;
  const b = d.m.body;
  for (let i = 0; i < 3; i++) { b.vx = x - b.x; b.vz = z - b.z; yield 0; }
  return true;
}
/** Does something at an exact spot, and goes back to it whenever somebody who comes by has pushed them off it. */
function* keeps(d: Doer, { x, z }: Point, steps: Steps): Steps {
  const { body: b } = d.m;
  try {
    for (;;) {
      const { done, value } = steps.next();
      if (done) return;
      const dx = x - b.x, dz = z - b.z;
      if (Math.hypot(dx, dz) < 1) { b.vx += dx * 0.15; b.vz += dz * 0.15; }
      yield value as number;
    }
  } finally { steps.return(); }
}
/** Looks straight ahead. */
const ahead = ({ x, y, z }: Point) => () => ({ x, y: y + 0.8, z });
/** Looks at somebody who is about to come there, as soon as it takes no more than turning the head. */
const awaits = ({ m: { body: b } }: Doer, to: Point, q?: Mob) => () => {
  const ax = to.x - b.x, az = to.z - b.z, bx = q ? q.body.x - b.x : 0, bz = q ? q.body.z - b.z : 0;
  return q && ax * bx + az * bz > 0.75 * Math.hypot(ax, az) * Math.hypot(bx, bz) ? face(q)() : ahead(to)();
};
/**
 * Everybody goes to their place, turns to whatever they look at, and at the same tick all of them begin with their part. The first one is who had the idea:
 * it is over as soon as they are through, or when somebody does not come.
 */
function* play(d: Doer, others: readonly Mob[], at: readonly Point[], looks: readonly Point[], part: (o: Doer, game: Game, me: number) => Steps, pace = RUN): Steps {
  const game: Game = { who: [d.m, ...others], here: [], start: 0 }, party = others.length ? d.party() : null, there = () => (game.here[0] ?? 0) >= game.who.length;
  const begins = function* (o: Doer, me: number): Steps {
    const to = looks[me]!, watch = awaits(o, to, game.who[me ? 0 : 1]);
    yield* o.wait(400, { to, watch, until: there });
    if (!there()) return;
    game.start ||= o.g.tick + 16;
    yield* o.wait(30, { to, watch, until: () => o.g.tick >= game.start });
    yield* part(o, game, me);
    if (me) yield* o.wait(100, { to });
  };
  const join = function* (o: Doer, me: number): Steps {
    if (!(yield* reach(o, at[me]!, pace))) return;
    game.here[0] = (game.here[0] ?? 0) + 1;
    yield* keeps(o, at[me]!, begins(o, me));
  };
  if (party) others.forEach((q, i) => d.ask(q, party, (o) => join(o, i + 1)));
  yield* join(d, 0);
}
/** Lets the others go on with something else. */
function release(d: Doer) { if (d.joined) { d.joined.over = true; d.joined = null; } }

/** What children do on their own, and drop at once when somebody wants to play with them. */
const ALONE = new Set(['whirling', 'digging', 'hoop', 'rope']);
const free = (q: Mob) => { const w = mind(q); return w.idles || (!!q.grow && !w.busy && !w.doer.joined && ALONE.has(w.doing ?? '')); };
/** Somebody as old as they are to play with: a child for a child. */
const mate = (d: Doer, far = 26, fit: (q: Mob) => boolean = () => true) => d.other(far, (q) => !q.grow === !d.m.grow && free(q) && fit(q));
/** And somebody of the others: a grown-up for a child, and a child for a grown-up. */
const elder = (d: Doer, far = 18) => d.other(far, (q) => !q.grow !== !d.m.grow && free(q) && !q.sits);
/** About as tall as they are. */
const even = (d: Doer) => (q: Mob) => Math.abs(q.big - d.m.big) < 0.04;
/** Calls somebody over, and runs to them first if they are far away. Whoever has their hands full does not wave. False when the other one has found something else to do meanwhile. */
function* call(d: Doer, q: Mob): Steps<boolean> {
  // children hop about, and there is no way to somebody in mid-air
  for (let i = 0; d.m.near(q.body) > 8 && !(yield* d.meet(q, 4, RUN)); i++) if (i < 5 && free(q)) yield* d.wait(8, { to: q.body }); else return false;
  d.say();
  if (d.now === 'none') yield* d.act('wave', 30, { to: q.body }); else yield* d.wait(16, { to: q.body });
  return free(q);
}

/** How far away something is, told in such a way that it also says in which of three ways they go about it: see `way` in bodies/clips/play.ts. */
function aim(metres: number, way: number): number {
  const k = Math.round((metres / FAR) * 255), i = [0, -1, 1].find((i) => (k + i + 3) % 3 === way)!;
  return ((k + i) * FAR) / 255;
}
/** What somebody has to look at so that what they throw arrives `high` metres above the feet of the other one, and `near` metres in front of them: see `height` there. */
const aimed = ({ m }: Doer, q: Mob, high: number, near: number) => () => { const b = m.body, f = q.body, d = Math.hypot(f.x - b.x, f.z - b.z); return { x: f.x, y: b.y + b.h * 0.85 + ((f.y + high - b.y - 1.6575 * m.big) * d) / Math.max(0.5, d - near), z: f.z }; };
const face = (q: Mob) => () => ({ x: q.body.x, y: q.body.y + 1.5 * q.big, z: q.body.z });
const distance = (d: Doer, q: Mob) => Math.hypot(q.body.x - d.m.body.x, q.body.z - d.m.body.z);

// ------------------------------------------------------------------ a ball, and snow

/** How high above their feet somebody takes the ball, and how far in front of them. Grown-ups who play with a child bend their knees. */
const hands = (q: Mob) => (q.grow ? 1.04 : 0.84) * q.big, AHEAD = 0.45;
/** What grown-ups hold, so that they have the small ball of a child in their hands. */
const SMALL = 'hide';
/** The ball goes round from one to the next so many times. Whoever has it holds on to it between the throws. */
function* rally(d: Doer, game: Game, me: number, throws: number): Steps {
  const { g, m, r } = d, n = game.who.length, each = THROW + (n > 2 ? 12 : 0), ball = m.grow ? null : SMALL;
  for (let i = 0; i < throws; i++) {
    const from = i % n, to = (i + 1) % n, end = game.start + i * each + THROW, until = () => g.tick >= end, q = game.who[me === from ? to : from]!, far = distance(d, q);
    if (me === from) {
      const near = AHEAD * q.big;
      yield* d.act('throw', THROW + 4, { to: q.body, with: ball, far: aim((far - near) / m.big, r.int(0, 2)), watch: aimed(d, q, hands(q), near), until });
      d.take(null);
    } else if (me === to) {
      yield* d.act('catch', THROW + 4, { to: q.body, with: ball, far: aim(far / m.big, r.chance(0.2) ? 2 : r.int(0, 1)), watch: face(q), until });
      d.take(ball, 'catch');
      if (r.chance(0.25)) d.say();
    } else yield* d.wait(THROW + 4, { to: q.body, watch: () => face(game.who[g.tick > end - THROW / 2 ? to : from]!)(), until });
    // the next one turns to whom it goes next, and that one gets ready
    if (n > 2) { const o = game.who[me === to ? (to + 1) % n : to]!; yield* d.wait(each - THROW + 4, { to: o.body, watch: face(o), until: () => g.tick >= game.start + (i + 1) * each }); }
  }
}
/** Fetches a ball, gets somebody to come, throws it to and fro, and takes it home again. */
function* ballgame(d: Doer, q: Mob): Steps {
  const { r, m } = d, ball = m.grow ? null : SMALL, store = r.chance(0.5) ? d.find('store', 9) : null;
  if (store && (yield* d.to(store, m.grow ? RUN : 1.3))) yield* d.act('stoop', 34, { to: store.on });
  d.take(ball, 'catch');
  if (!(yield* call(d, q))) return;
  const third = m.grow && q.grow && r.chance(0.6) ? mate(d, 24, (o) => o !== q) ?? elder(d) : null, spot = third ? field(d, [[0, 0], [3, 0], [1, 3], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [1, 2], [2, 2]]) : null;
  const two = spot ? null : field(d, between(r.int(4, 5))) ?? field(d, between(4), { from: d.home, far: 12 }), at = (spot?.at.slice(0, 3) ?? two?.at.slice(0, 2))?.map(middle);
  if (!at) return;
  const others = spot ? [q, third!] : [q], n = at.length, throws = n * r.int(n > 2 ? 3 : 4, n > 2 ? 4 : 7);
  yield* play(d, others, at, at.map((_, i) => at[i ? 0 : 1]!), function* (o, game, me) {
    yield* rally(o, game, me, throws);
    if (me) { o.say(); yield* o.act(r.pick(['wave', 'cheer', 'clap']), 40, { to: d.m.body }); } else { yield* o.wait(44, { to: q.body }); release(o); }
  });
  if (m.near(middle(d.home)) < 18) yield* d.go(d.home, 1.5, 1.4);
  d.drop();
}

/** Snowballs fly from one to the other in turns. `ways` says where they hit: 0 = the chest, 1 = the face, 2 = nothing at all. */
function* pelting(d: Doer, game: Game, me: number, ways: readonly number[]): Steps {
  const { g, m } = d, q = game.who[1 - me]!, near = 0.2 * q.big;
  for (const [i, way] of ways.entries()) {
    const until = () => g.tick >= game.start + (i + 1) * PELT, far = distance(d, q);
    if (i % 2 === me) yield* d.act('throw', PELT + 4, { to: q.body, far: aim((far - near) / m.big, way), watch: aimed(d, q, (way === 1 ? 1.58 : 1.15) * q.big, near), until });
    else yield* d.act('catch', PELT + 4, { to: q.body, far: aim(far / m.big, way), watch: face(q), until });
  }
  if (me) d.say();
  yield* d.act('laugh', 60, { to: q.body, watch: face(q) }); // no hard feelings
}
/** Takes on somebody who stands about in the snow. */
function* snowfight(d: Doer): Steps {
  const { r, m } = d, q = mate(d, 24, even(d));
  if (!q || !(yield* call(d, q))) return;
  const at = (field(d, between(m.grow ? r.int(4, 5) : r.int(5, 6)), { fit: snowy }) ?? field(d, between(4), { fit: snowy, from: d.home, far: 16 }))?.at.slice(0, 2).map(middle), ways = Array.from({ length: r.int(4, 8) }, () => r.pick([0, 0, 0, 1, 2, 2]));
  if (!at) return;
  d.take('snowball');
  yield* play(d, [q], at, [at[1]!, at[0]!], function* (o, game, me) { o.take('snowball'); yield* pelting(o, game, me, ways); }, m.grow ? RUN : 1.4);
}

// ------------------------------------------------------------------ squares, and a rope

/** From where they stand in front of the squares to where somebody else does at their other end, for somebody who is a metre and eighty tall. */
const SQUARES = 2.52;
/** A straight piece of ground on which one can draw, long enough for squares and for somebody at either end. */
function lane(d: Doer, long: number): [Point, Point] | null {
  const cells = row(Math.floor(long + 0.75) + 1), p = d.find('path', 28, { among: 12 }), level: Fit = (o, x, y, z) => bare(o, x, y, z) && ground(o, x, y, z) === B.PATH;
  const f = (p && field(d, cells, { from: above(p.on), far: 3, fit: level })) ?? field(d, cells, { fit: bare }) ?? field(d, cells, { from: d.home, far: 14, fit: bare });
  if (!f) return null;
  const a = middle(f.at[0]!), [dx, dz] = f.ahead;
  return [a, { x: a.x + dx * long, y: a.y, z: a.z + dz * long }];
}
/** One of them hops while the other one looks on from the other end, and then it is the other way round. */
function* turns(d: Doer, game: Game, me: number, courses: readonly number[], to: Point): Steps {
  const { r } = d;
  for (const [i, n] of courses.entries()) {
    const over = () => (game.here[i + 1] ?? 0) > 0;
    if (i % 2 === me) {
      const far = me ? BACK : i ? AGAIN : 0;
      yield* d.act('hop', COURSE * n, { to, far, watch: ahead(to) });
      game.here[i + 1] = 1;
      d.far = far; yield* d.wait(FADES, { to, watch: ahead(to) }); d.far = 0;
    } else while (!over()) if (r.chance(0.5)) yield* d.act(r.pick(['clap', 'cheer', 'laugh']), r.int(36, 60), { to, until: over }); else yield* d.wait(r.int(30, 80), { to, watch: ahead(to), until: over });
  }
}

// ------------------------------------------------------------------ hide and seek

/** Where they count, who counts, whether they have begun with that, whom they have found, and whether that was all of them. */
interface Hunt { readonly at: Spot; readonly seeker: Mob; counts: boolean; over: boolean; readonly found: Set<Mob> }
/** What children hide behind. In the wheat nobody sees them anyway. */
const COVER: readonly Haunt[] = ['crop', 'trunk', 'store', 'hay', 'gourd', 'compost', 'well', 'pile'];
/** The side of something that one cannot see from there. */
function behind(d: Doer, [x, y, z]: Spot, from: Spot): Spot | null {
  const away = (s: readonly [number, number]) => s[0] * (x - from[0]) + s[1] * (z - from[2]);
  for (const [a, b] of SIDES.filter((s) => away(s) > 0).sort((p, q) => away(q) - away(p))) for (const h of [0, -1, 1]) { const at: Spot = [x + a, y + h, z + b]; if (d.stands(...at) && d.haunts.free(at, d.who)) return at; }
  return null;
}
function cover(d: Doer, from: Spot): { on: Spot; at: Spot } | null {
  const { r } = d, kinds = [...COVER];
  while (kinds.length) {
    const k = kinds.splice(r.int(0, kinds.length - 1), 1)[0]!, wheat = k === 'crop', p = d.find(k, 17, { from, among: 5, fit: (q) => Math.hypot(q.on[0] - from[0], q.on[2] - from[2]) > 5 && (wheat ? d.stands(...q.on) : behind(d, q.on, from) !== null) });
    if (!p) continue;
    const at = wheat ? p.on : behind(d, p.on, from)!;
    d.claim(at);
    return { on: wheat ? from : p.on, at };
  }
  return null;
}
/** A tree, or a wall under the open sky, to put the face against, and the cell in front of it. */
function base(d: Doer): { on: Spot; at: Spot } | null {
  const { r, g, here } = d, tree = r.chance(0.6) ? d.find('trunk', 26, { fit: (p) => d.beside(p.on, (at) => at[1] === p.on[1]) !== null }) : null;
  if (tree) return { on: tree.on, at: d.beside(tree.on)! };
  const solid = (x: number, y: number, z: number) => { const v = g.get(x, y, z) & 255; return B.SOLID[v] === 1 && B.OPAQUE[v] === 1; };
  for (let i = 0; i < 200; i++) {
    const x = here[0] + r.int(-14, 14), z = here[2] + r.int(-14, 14), [dx, dz] = r.pick(SIDES), y = [here[1], here[1] + 1, here[1] - 1].find((h) => d.stands(x, h, z));
    if (y !== undefined && solid(x + dx, y, z + dz) && solid(x + dx, y + 1, z + dz) && d.open([x, y, z]) && leads(d, [x, y, z]) && d.claim([x, y, z])) return { on: [x + dx, y, z + dz], at: [x, y, z] };
  }
  return null;
}
/** Comes along, runs off as soon as somebody counts, keeps low until they are found, and looks for the rest together with whoever has found them. */
function* hides(d: Doer, hunt: Hunt): Steps {
  const { m, r } = d, s = hunt.seeker, to = s.body;
  yield* d.go(hunt.at, 1.9, RUN);
  yield* d.wait(900, { to, until: () => hunt.counts });
  if (r.chance(0.5)) d.say();
  let p = cover(d, hunt.at);
  for (let i = 0; p && i < 3 && !(yield* d.go(p.at, 0.35, 2.1)); i++) p = cover(d, hunt.at);
  yield* d.act('dibble', 2400, { to: p?.on ?? middle(hunt.at), far: LURKS, until: () => hunt.found.has(m) });
  d.say();
  yield* d.act('cheer', 30, { to, far: LURKS });
  while (!hunt.over) if (m.near(to) > 2.8) yield* d.meet(s, 2.2, RUN); else yield* d.wait(20, { to });
  yield* d.act('cheer', 64, { to });
  yield* d.wait(60, { to });
}

// ------------------------------------------------------------------ in the wind

/** How high a kite is at least and at most, as a share of what the picture makes of it, see `HIGHER` in bodies/clips/play.ts; and ticks until it is up there. */
const LOWEST = 0.3, HIGHEST = 10.5 / 2.5, RISES = 280;
/** Which way the wind blows, and how steeply the string goes up. */
const WIND = [0.8, 0.6] as const, STEEP = 1.85;
/** Nothing is in the way of a kite: no roof, and no tree. */
const airy = (d: Doer, [x, y, z]: Spot) => [1, 2, 3, 4, 5, 6].every((k) => d.open([Math.floor(x + 0.5 + WIND[0] * k), Math.floor(y + (k - 0.7) * STEEP), Math.floor(z + 0.5 + WIND[1] * k)]));

export const PLAY: readonly Errand[] = [
  {
    name: 'ball', on: 'child',
    urge: (d) => (mate(d) ?? elder(d) ? 1.2 : 0),
    *run(d) { const q = (d.r.chance(0.25) ? elder(d) : null) ?? mate(d) ?? elder(d); if (q) yield* ballgame(d, q); },
  },
  {
    // somebody has time for a child after work
    name: 'play_evening', on: 'dusk', rest: 6000,
    urge: (d) => (elder(d, 24) ? 1 : 0),
    *run(d) { const q = elder(d, 24); if (q) yield* ballgame(d, q); },
  },
  {
    name: 'hopscotch', on: 'child',
    urge: (d) => (d.has('path', 28) ? 1 : 0.3),
    *run(d) {
      const { m, r } = d, at = lane(d, SQUARES * m.big), q = r.chance(0.8) ? mate(d, 24, even(d)) : null;
      if (!at) return;
      const other = q && (yield* call(d, q)) ? q : null, courses = other ? [2, 1, 1, 1].slice(0, r.int(2, 4)) : [r.int(2, 4)];
      yield* play(d, other ? [other] : [], at, [at[1], at[0]], function* (o, game, me) { const to = at[1 - me]!; yield* turns(o, game, me, courses, to); yield* o.act(me ? 'clap' : 'cheer', 44, { to }); });
    },
  },
  {
    name: 'rope', on: 'child',
    urge: () => 0.8,
    *run(d) {
      const { r } = d, q = r.chance(0.5) ? mate(d) : null, with_ = q && (yield* call(d, q)) ? q : null, n = r.int(2, 3);
      const f = field(d, with_ ? [[0, 0], [0, 2], [1, 0], [1, 2], [-1, 0], [-1, 2], [0, 1]] : [[0, 0], [1, 0], [-1, 0]]);
      if (!f) return;
      // side by side, and as long as they look at the same thing they are in step
      const at = f.at.slice(0, with_ ? 2 : 1).map(middle), looks = at.map(({ x, y, z }) => ({ x: x + f.ahead[0] * 6, y, z: z + f.ahead[1] * 6 }));
      yield* play(d, with_ ? [with_] : [], at, looks, function* (o, game, me) {
        yield* o.act('skip', Math.round(ROPE * n), { to: looks[me] });
        if (game.who.length > 1) { o.say(); yield* o.act('laugh', 40, { to: game.who[1 - me]!.body }); } else yield* o.wait(30);
      });
    },
  },
  {
    name: 'hide', on: 'child', rest: 3600,
    urge: (d) => (mate(d, 30) ? 1.4 : 0),
    *run(d) {
      const { r, m } = d, b = base(d);
      if (!b) return;
      const hunt: Hunt = { at: b.at, seeker: m, counts: false, over: false, found: new Set() }, party = d.party(), hiders: Mob[] = [];
      for (let i = 0; i < 3; i++) { const q = mate(d, 30) ?? (i < 2 && r.chance(0.5) ? elder(d) : null); if (!q) break; d.ask(q, party, (o) => hides(o, hunt)); hiders.push(q); }
      if (!hiders.length) return;
      d.say();
      // as close to the tree that the face is in the hands and the hands are at the bark
      const [x, y, z] = b.at, on = middle(b.on), close = 0.5 - 0.37 * m.big, spot = { x: x + 0.5 + (b.on[0] - x) * close, y, z: z + 0.5 + (b.on[2] - z) * close }, out = { x: x + 0.5 - (b.on[0] - x) * 5, y, z: z + 0.5 - (b.on[2] - z) * 5 };
      if (!(yield* d.go(b.at, 0.4, RUN))) return;
      yield* d.wait(300, { to: out, until: () => hiders.every((q) => m.near(q.body) < 4) });
      yield* d.act('clap', 30, { to: hiders[0]!.body });
      if (!(yield* reach(d, spot))) return;
      hunt.counts = true;
      yield* d.act('count', COUNT * 2, { to: on });
      d.say();
      yield* d.act('peer', r.int(36, 56), { to: out });
      while (hiders.length) {
        const q = hiders.splice(r.int(0, hiders.length - 1), 1)[0]!;
        if (r.chance(0.6)) { const wrong = d.find(r.pick(COVER.slice(1)), 14, { from: b.at, among: 4 }); if (wrong && (yield* d.to(wrong, RUN))) yield* d.act(r.pick(['peer', 'stoop']), 34, { to: wrong.on }); } // nobody there
        yield* d.go(cell(q), 1.5, RUN);
        hunt.found.add(q);
        d.say();
        yield* d.act('point', 30, { to: q.body, watch: face(q) });
      }
      yield* d.wait(20);
      hunt.over = true;
      yield* d.act('cheer', 64);
    },
  },
  {
    name: 'whirling', on: 'child',
    urge: () => 0.7,
    *run(d) {
      const { r } = d, others: Mob[] = [];
      if (r.chance(0.6)) for (let q = mate(d); q && others.length < 2 && (yield* call(d, q)); q = mate(d, 26, (o) => !others.includes(o))) others.push(q);
      const f = field(d, [[0, 0], [0, 2], [2, 1], [0, 1], [1, 1], [1, 0], [1, 2]].slice(0, others.length ? 7 : 1) as [number, number][]);
      if (!f) return;
      const at = f.at.slice(0, others.length + 1).map(middle), looks = at.map(({ x, y, z }) => ({ x: x + f.ahead[0] * 5, y, z: z + f.ahead[1] * 5 }));
      yield* play(d, others, at, looks, function* (o, _, me) { yield* o.act('whirl', GIDDY * 3, { to: looks[me] }); o.say(); yield* o.act('laugh', 44); });
    },
  },
  {
    name: 'digging', on: 'child',
    urge: (d) => (d.has('path', 26) || d.has('soil', 26) ? 0.9 : 0),
    *run(d) {
      const { r } = d, soil = !d.has('path', 26) || (d.has('soil', 26) && r.chance(0.3)), fits = (c: Spot) => d.stands(...c) && !(d.g.get(...c) & 255) && d.haunts.free(c, d.who);
      const p = d.find(soil ? 'soil' : 'path', 26, { among: 12, fit: (q) => fits(above(q.on)) && leads(d, above(q.on)) });
      if (!p) return;
      const at = above(p.on), next = SIDES.map(([dx, dz]): Spot => [at[0] + dx, at[1], at[2] + dz]).filter((c) => fits(c) && ground(d, ...c) === ground(d, ...at)), side = next.length ? r.pick(next) : null;
      const far = soil ? DIGS : 0, n = soil ? 2 * r.int(2, 4) : 4 * r.int(1, 2), q = side && r.chance(0.5) ? mate(d, 18) : null, other = q && (yield* call(d, q)) ? q : null, spots = [at, side ?? [at[0], at[1], at[2] + 1] as Spot].map(middle);
      // two of them squat face to face and dig together
      if (d.claim(at) && (!other || d.claim(side!))) yield* play(d, other ? [other] : [], spots, [spots[1]!, spots[0]!], function* (o, _, me) {
        const to = spots[1 - me]!, watch = ahead(to);
        yield* o.act('dibble', POKE * n, { to, far, watch });
        o.say();
        if (other) yield* o.act(me ? 'clap' : 'cheer', 40, { to, far }); else yield* o.act('stretch', 50, { to, far });
      });
    },
  },
  {
    name: 'hoop', on: 'child',
    urge: (d) => (d.has('path', 24) ? 1 : 0.4),
    *run(d) {
      const { r } = d, goals: Spot[] = [], q = r.chance(0.35) ? mate(d, 20) : null, stops = r.int(4, 7);
      const next = (from: Spot): Spot | null => { const p = d.find('path', 30, { from, among: 30, fit: (o) => Math.hypot(o.on[0] - from[0], o.on[2] - from[2]) > 7 && d.stands(...above(o.on)) }); return p ? above(p.on) : d.yard(from, 12)?.at ?? null; };
      d.take(null, 'hoop');
      if (q) d.ask(q, d.party(), function* (o) { // and another one right behind them
        o.take(null, 'hoop');
        for (let n = 0; n < 200; n++) { const at = goals.at(-1); if (at && o.m.near(middle(at)) > 2.5) yield* o.go(at, 2, RUN); else yield* o.wait(15, { to: d.m.body }); }
      });
      for (let i = 0, from = d.here; i < stops; i++) {
        const at = next(from);
        if (!at) break;
        goals.push(at);
        if (yield* d.go(at, 0.7, RUN)) from = at;
        if (r.chance(0.35)) yield* d.wait(r.int(30, 70));
      }
      d.drop();
    },
  },
  {
    name: 'swords', on: 'child',
    urge: (d) => (mate(d, 26, even(d)) ? 1.1 : 0),
    *run(d) {
      const { r, m } = d, q = mate(d, 26, even(d));
      if (!q || !(yield* call(d, q))) return;
      const f = field(d, row(2));
      if (!f) return;
      // blade meets blade only if they are exactly as far from each other as they have learned it
      const [a, b] = f.at.map(middle) as [Point, Point], [dx, dz] = f.ahead, half = 0.75 * m.big, mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, at = [-1, 1].map((s): Point => ({ x: mid.x + dx * half * s, y: a.y, z: mid.z + dz * half * s })), bouts = r.int(1, 2), wins = r.int(0, 1);
      yield* play(d, [q], at, [at[1]!, at[0]!], function* (o, game, me) {
        const to = at[1 - me]!, far = 1.5 + me * SECOND, watch = face(game.who[1 - me]!), ends = game.start + 36;
        yield* o.act('bow', 40, { to, until: () => o.g.tick >= ends });
        yield* o.act('spar', BOUT * bouts + 4, { to, far, watch, until: () => o.g.tick >= ends + BOUT * bouts });
        o.say();
        yield* o.act(me === wins ? 'cheer' : 'laugh', 50, { to, far });
      });
    },
  },
  {
    name: 'kite', on: 'child', rest: 5000,
    urge: (d) => (d.bad || d.clock > 11200 || d.doing(70, 'kite') ? 0 : 0.9),
    *run(d) {
      const { m, g, r } = d, fit: Fit = (o, x, y, z) => lawn(o, x, y, z) && airy(o, [x, y, z]), f = field(d, [[0, 0]], { fit, far: 14 }) ?? field(d, [[0, 0]], { fit, far: 22, from: d.home });
      if (!f || !(yield* d.go(f.at[0]!, 0.4, RUN))) return;
      const b = m.body, to = { x: b.x + WIND[0] * 10, z: b.z + WIND[1] * 10 }, top = Math.min(FAR, HIGHEST / m.big), long = r.int(900, 1500), q = r.chance(0.7) ? mate(d, 24) ?? elder(d, 24) : null;
      // where the kite is, for whoever looks up to it
      const high = () => ({ x: b.x + WIND[0] * d.far * m.big * 1.4, y: b.y + d.far * m.big * 2.4, z: b.z + WIND[1] * d.far * m.big * 1.4 });
      if (q) d.ask(q, d.party(), function* (o) {
        const side = d.beside(d.here, (at) => lawn(d, ...at));
        if (side) yield* o.go(side, 0.6, o.m.grow ? RUN : 1.3);
        for (;;) { yield* o.wait(r.int(60, 140), { to, watch: high }); yield* o.act(r.pick(['point', 'clap', 'cheer']), r.int(36, 56), { to, watch: high }); }
      });
      let start = 0;
      yield* d.act('kite', long, { to, far: LOWEST, until: () => { start ||= g.tick; const t = g.tick - start; d.far = LOWEST + (top - LOWEST) * soft(t / RISES) * soft((long - t) / RISES); return false; } });
      d.far = LOWEST; yield* d.wait(FADES); d.far = 0;
      d.say();
      yield* d.act('cheer', 40);
    },
  },
  { name: 'play_snowballs', on: 'child', wet: true, urge: (d) => (mate(d, 24, even(d)) && winter(d) ? 2 : 0), run: snowfight },
  { name: 'snowballs', on: 'day', wet: true, rest: 3600, urge: (d) => (mate(d, 24) && winter(d) ? 1.2 : 0), run: snowfight },
];
