import { angleDelta } from '../../core/math.ts';
import * as B from '../../world/blocks.ts';
import type { Doer, Doing, Errand, Steps } from '../errands.ts';
import type { Haunt } from '../haunts.ts';
import type { Mob } from '../mobs.ts';
import type { Spot } from '../wit.ts';

/**
 * On the fields and in the gardens, on the meadow and at the compost bin. What grows there goes on growing however often they cut it or pull it out,
 * and what they carry away is gone as soon as they have put it down.
 */

/** Ticks that one round of each of these takes, see bodies/clips/field.ts; how many rounds they do at one place; what they have in their hands for it, and on the way there; how much closer than usual they get to it; and whether they have the tool for it with them from one place to the next, although it is none that one can have in the inventory. */
const WORK = {
  hoe: { round: 46, few: 5, many: 9, tool: 'iron_hoe', bears: 'iron_hoe', near: 0, keeps: false },
  sow: { round: 44, few: 3, many: 6, tool: 'seeds', bears: 'seeds', near: 0, keeps: true },
  weed: { round: 62, few: 3, many: 5, tool: null, bears: null, near: 0.22, keeps: false },
  dig: { round: 86, few: 2, many: 4, tool: 'iron_shovel', bears: 'iron_shovel', near: 0, keeps: false },
  reap: { round: 72, few: 3, many: 5, tool: 'wheat', bears: null, near: 0, keeps: true },
} as const;
type Work = keyof typeof WORK;
/** What children help with. */
const HELPS = ['hoe', 'sow', 'weed', 'reap'] as const;
/** Seven swings with the scythe, and then it gets its stone for two rounds more. */
const MOW = 42, SWINGS = 9;
/** One log onto a pile, see bodies/clips/woods.ts. */
const LOG = 64;
/** What `far` says about a load: it goes into the wheelbarrow from the left or from the right, out of that again, or out of a basket, or up on their back and down from there. */
const LEFT = 1, RIGHT = 2, OUT = 3, OVER = 4, BACK = 5;
/** Ticks that each of these takes. A sack only has to be lifted, but wheat and hay have to be tied up before that. */
const FILL = 222, TIP = 122, EMPTY = 92, LAY = 64, LIFT = 42, TIED = 90;
/** How far from home they go for any of this, and how fast with something on their back or with a wheelbarrow. */
const FAR = 42, LADEN = 1.05, PUSHING = 1.1;

// ------------------------------------------------------------------ places

const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
type Way = readonly [dx: number, dz: number];
/** From one cell straight to the next one. */
const way = (at: Spot, to: Spot): Way => [Math.sign(to[0] - at[0]), Math.sign(to[2] - at[2])];
/** The cell so far ahead and so far to the left of somebody who stands in this one and looks that way. */
const off = ([x, y, z]: Spot, [dx, dz]: Way, ahead: number, left = 0): Spot => [x + dx * ahead + dz * left, y, z + dz * ahead - dx * left];
const apart = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** What was sown there, null if nothing was. */
const sown = (d: Doer, at: Spot) => B.cropOf(d.g.get(...at));
/** Ground that one can dig. */
const EARTH = new Set<number>([B.TURF, B.DIRT, B.LITTER, B.SNOWTURF, B.MOSS, B.TILLED]);
const earthy = (d: Doer, [x, y, z]: Spot) => EARTH.has(d.g.get(x, y - 1, z) & 255) && !sown(d, [x, y, z]);
/** Where one stands at the edge of a field to get at something in there, without treading on anything else. */
const edge = (d: Doer, on: Spot) => d.beside(on, (at) => !sown(d, at));
/** Somewhere at the edge of a field: the cell in which something grows, or could. `fit` picks by what it is, 0 for bare soil. */
function patch(d: Doer, from: Spot, far: number, fit: (v: number) => boolean = () => true): Spot | null {
  const { g, r } = d, above = ([x, y, z]: Spot): Spot => [x, y + 1, z];
  const bare = fit(0) && r.chance(0.5) ? d.find('soil', far, { from, among: 12, fit: ({ on }) => !(g.get(...above(on)) & 255) && edge(d, above(on)) !== null }) : null;
  return bare ? above(bare.on) : d.find('crop', far, { from, among: 12, fit: ({ on }) => fit(g.get(...on)) && edge(d, on) !== null })?.on ?? null;
}
/** Where one stops with a wheelbarrow so that something is right beside them, the cell ahead of them, and on which side they have it. */
function dock(d: Doer, on: Spot, fit: (ahead: Spot) => boolean = (ahead) => d.open(ahead)): { at: Spot; to: Spot; hand: number } | null {
  let best = Infinity, out: { at: Spot; to: Spot; hand: number } | null = null;
  for (const h of [0, -1, 1]) for (const side of SIDES) for (const hand of [LEFT, RIGHT]) {
    const at = off([on[0], on[1] + h, on[2]], side, 1), w: Way = hand === LEFT ? [side[1], -side[0]] : [-side[1], side[0]], to = off(at, w, 1), k = d.m.near({ x: at[0] + 0.5, y: at[1], z: at[2] + 0.5 });
    if (k < best && d.stands(...at) && d.stands(...to) && !sown(d, at) && fit(to)) { best = k; out = { at, to, hand }; }
  }
  return out;
}
/** Open ground around a place, with enough of it in front of them to tip out a wheelbarrow. */
function ground(d: Doer, from: Spot, far: number): { at: Spot; to: Spot } | null {
  for (let i = 0; i < 4; i++) { const y = d.yard(from, far); if (y && d.stands(...off(y.at, way(y.at, y.to), 2))) return y; }
  return null;
}
/** Is there room for a scythe around somebody who stands there and looks that way? It needs more of that than anything else, and nobody cuts down flowers. */
const swings = (d: Doer, at: Spot, w: Way) => [[0, 0], [1, 0], [1, 1], [1, -1], [0, 1], [0, -1]].every(([a, l]) => { const c = off(at, w, a!, l); return d.stands(...c) && (d.g.get(...c) & 255) !== B.FLOWER && !sown(d, c); });
/** Where to stand with a scythe to get at tall grass, and which way to look there. */
function meadow(d: Doer, from: Spot, far: number): { at: Spot; w: Way } | null {
  let out: { at: Spot; w: Way } | null = null;
  d.find('fern', far, { from, among: 10, fit: ({ on }) => { const w = SIDES.find((w) => swings(d, off(on, w, -1), w)); if (w) out = { at: off(on, w, -1), w }; return !!w; } });
  return out;
}

// ------------------------------------------------------------------ what they do there

/** Goes to a cell and right to the middle of it, or so much closer to what is beside it. */
function* up(d: Doer, at: Spot, pace?: number, on: Spot = at, near = 0): Steps<boolean> {
  if (!(yield* d.go(at, 0.35, pace))) return false;
  return yield* d.close(at[0] + 0.5 + (on[0] - at[0]) * near, at[2] + 0.5 + (on[2] - at[2]) * near);
}
/** Works for a while at one place. */
function* works(d: Doer, work: Work, on: Spot, times = 1): Steps {
  const { round, few, many, tool } = WORK[work];
  yield* d.act(work, Math.round(round * d.r.int(few, many) * times), { with: tool, to: on });
}
/** Begins at one plant at the edge of a field and goes on along the row, as long as there is something that fits. Says at which one they were last, null if they did not get there. */
function* row(d: Doer, on: Spot, work: Work, most: number, fit: (v: number) => boolean = () => true, times = 1): Steps<Spot | null> {
  const { near, tool, bears, keeps } = WORK[work];
  let at = edge(d, on);
  d.take(bears, work === 'sow' ? 'sow' : 'none');
  if (!at || !(yield* up(d, at, undefined, on, near))) { d.shun(on); return null; }
  const w = way(at, on), next = (k: number): [Spot, Spot] => [off(at!, w, 0, k), off(on, w, 0, k)];
  const goes = (k: number) => { const [a, o] = next(k), v = d.g.get(...o); return d.stands(...a) && !sown(d, a) && ((v & 255) === B.WHEAT || (!v && (d.g.get(o[0], o[1] - 1, o[2]) & 255) === B.TILLED)) && fit(v) && d.haunts.free(o, d.who); };
  const side = goes(1) && (!goes(-1) || d.r.chance(0.5)) ? 1 : -1;
  for (let n = 1; ; n++) {
    yield* works(d, work, on, times);
    if (n >= most || !goes(side)) return on;
    const [a, o] = next(side), was = on;
    d.claim(o);
    if (keeps) d.take(tool, work);
    if (!(yield* up(d, a, 0.9, o, near))) return was;
    at = a; on = o;
  }
}
/** Gets that up on their back, and has it there from then on. */
function* lifts(d: Doer, thing: string, to: Spot): Steps {
  if (!facing(d, to)) { d.take(null); yield* d.wait(14, { to }); }
  yield* d.act('haul', thing === 'wheat' || thing === 'tallgrass' ? TIED : LIFT, { with: thing, to, far: BACK });
  d.take(thing, 'haul'); d.far = BACK;
}
/** Puts down what they have on their back. */
function* lays(d: Doer, to: Spot, o: Doing = {}): Steps {
  yield* d.act('reap', LAY, { ...o, to, far: BACK });
  d.drop();
  yield* d.wait(d.r.int(10, 30));
}
const facing = ({ m }: Doer, to: Spot) => Math.abs(angleDelta(m.yaw, Math.atan2(to[0] + 0.5 - m.body.x, to[2] + 0.5 - m.body.z))) < 0.1;
/** Those who like hay. */
const GRAZES = new Set(['shagbrow', 'horse', 'drumlin', 'camel']);
/** Carries what they have on their back to where it belongs, and puts it down there. */
function* brings(d: Doer, ...kinds: readonly Haunt[]): Steps {
  const q = d.thing === 'tallgrass' && d.r.chance(0.6) ? d.animal(GRAZES, 30) : null;
  if (q && (yield* d.meet(q, q.body.w / 2 + 1.3, LADEN))) { yield* lays(d, [Math.floor(q.body.x), d.here[1], Math.floor(q.body.z)], { keeps: q }); return; }
  for (const k of kinds) { const p = d.find(k, 30, { fit: ({ on }) => edge(d, on) !== null }), at = p && edge(d, p.on); if (at && (yield* up(d, at, LADEN))) { yield* lays(d, p!.on); return; } }
  const y = d.yard();
  if (y && (yield* d.go(y.at, 0.4, LADEN))) yield* lays(d, y.to);
}
/** Empties a basket full of weeds into the next compost bin. Says which one that was, null if there is none. */
function* greens(d: Doer, from: Spot, far = 30): Steps<Spot | null> {
  const p = d.find('compost', far, { from, fit: ({ on }) => d.beside(on) !== null }), at = p && d.beside(p.on);
  if (!at) return null;
  d.take('fern', 'basket');
  if (!(yield* up(d, at))) { d.shun(p!.on); return null; }
  yield* d.act('haul', EMPTY, { with: 'fern', to: p!.on, far: OVER });
  d.take(null, 'basket');
  return p!.on;
}
/** Turns over the soil beside something, if there is any. Says where that was. */
function* spades(d: Doer, on: Spot, times = 1): Steps<Spot | null> {
  const p = dock(d, on, (ahead) => earthy(d, ahead));
  d.take('iron_shovel');
  if (!p || !(yield* up(d, p.at))) return null;
  yield* works(d, 'dig', p.to, times);
  return p.to;
}
/** With a wheelbarrow to something they can fill it from, and with a full one from there. False when they did not get there. */
function* fills(d: Doer, what: string, { at, to, hand }: { at: Spot; to: Spot; hand: number }): Steps<boolean> {
  d.take(null, 'barrow');
  if (!(yield* up(d, at, PUSHING))) return false;
  if (!facing(d, to)) yield* d.wait(14, { to });
  yield* d.act('haul', 5, { with: null, to, far: hand }); // until nobody sees any more what was in there before
  yield* d.act('haul', FILL, { with: what, to, far: hand });
  d.take(what, 'barrow');
  yield* d.wait(10, { to });
  return true;
}
/** Tips it out there. */
function* spills(d: Doer, { at, to }: { at: Spot; to: Spot }): Steps<boolean> {
  if (!(yield* up(d, at, PUSHING))) return false;
  if (!facing(d, to)) yield* d.wait(14, { to });
  yield* d.act('haul', TIP, { to, far: OUT });
  d.take(null, 'barrow');
  return true;
}
/** Where somebody's face is, for those who look at them. */
const face = ({ m }: Doer) => () => ({ x: m.body.x, y: m.body.y + 1.5 * m.big, z: m.body.z });
/** Does something while somebody else does something as well, and nobody goes home before the other one is done. */
function* together(d: Doer, q: Mob | null, mine: Steps, theirs: (o: Doer) => Steps): Steps {
  let done = !q;
  if (q) d.ask(q, d.party(), function* (o) { yield* theirs(o); done = true; yield* o.wait(3000, { watch: face(d) }); });
  yield* mine;
  yield* d.wait(600, { until: () => done });
}

// ------------------------------------------------------------------ for a living

/** What the plants there could do with. */
function needs(d: Doer, v: number): Work {
  const { r } = d, what = B.cropOf(v), [age, of] = B.growth(v);
  if (!what) return r.pick(['hoe', 'hoe', 'sow', 'sow', 'dig']);
  if (what === 'wheat') return age > of * 0.6 ? r.pick(['reap', 'reap', 'reap', 'weed', 'hoe']) : r.pick(['weed', 'hoe', 'sow']);
  if (what.endsWith('stem')) return r.pick(['weed', 'hoe']);
  return B.ripe(v) ? r.pick(['dig', 'dig', 'weed']) : r.pick(['hoe', 'hoe', 'weed', 'sow']);
}
/** Goes along the rows and does now this, now that, whatever the plants there need; and looks after the compost if there is a bin. */
export function* farming(d: Doer, on: Spot): Steps {
  const { r, g } = d;
  d.let();
  if ((g.get(...on) & 255) === B.COMPOSTER && r.chance(0.3)) { if (yield* greens(d, on, 2)) yield* spades(d, on); d.take('iron_hoe'); return; }
  const p = patch(d, on, 16) ?? patch(d, d.home, FAR);
  if (!p) { yield* d.act('hoe', WORK.hoe.round * r.int(4, 8), { with: 'iron_hoe', to: on }); return; }
  const v = g.get(...p), what = B.cropOf(v), work = needs(d, v), last = yield* row(d, p, work, r.int(2, 4), (u) => B.cropOf(u) === what);
  if (last && work === 'reap' && r.chance(0.7)) { yield* lifts(d, 'wheat', last); yield* brings(d, ...r.pick<Haunt[]>([['hay', 'store'], ['store', 'hay']])); }
  else if (last && work === 'weed' && r.chance(0.5)) yield* greens(d, p);
  d.take('iron_hoe');
}

// ------------------------------------------------------------------ and because they feel like it

/** Wheat that stands high enough to be cut. */
const high = (v: number) => B.cropOf(v) === 'wheat' && B.growth(v)[0] > 2;
/** What a wheelbarrow is good for: where they fill it, with what, and close to what they tip it out again. */
const WARES: readonly (readonly [from: Haunt, what: string, to: readonly Haunt[]])[] = [['pile', 'oak_log', ['pile', 'store']], ['hay', 'tallgrass', ['fence', 'hay']], ['gourd', 'pumpkin', ['store', 'compost']], ['store', 'seeds', ['store', 'crop']], ['store', 'fired_brick', ['path', 'fence']], ['compost', 'dirt', ['crop', 'flower']], ['crop', 'wheat', ['hay', 'store']]];
/** Fills a wheelbarrow with something, and says what that is, where it was and where it belongs. */
function* freight(d: Doer, far: number): Steps<{ what: string; on: Spot; to: readonly Haunt[] } | null> {
  const { r } = d, all = WARES.filter(([k]) => d.has(k, far));
  for (let i = 0; i < 4 && all.length; i++) {
    const [[k, what, to]] = all.splice(r.int(0, all.length - 1), 1) as [(typeof WARES)[number]], p = d.find(k, far, { fit: ({ on }) => dock(d, on) !== null }), s = p && dock(d, p.on);
    if (s && (yield* fills(d, what, s))) return { what, on: p!.on, to };
  }
  return null;
}

export const FIELD: readonly Errand[] = [
  {
    name: 'harvest', on: 'day', rest: 3600,
    urge: (d) => (d.has('crop', FAR) ? (d.job === 'farmer' ? 1.6 : d.job === null ? 1.1 : 0.6) : 0),
    *run(d) {
      const { r } = d, p = patch(d, d.home, FAR, high), q = p && r.chance(0.5) ? d.pal(24) : null;
      if (!p) return;
      const cuts = function* (o: Doer, on: Spot): Steps { const last = yield* row(o, on, 'reap', r.int(2, 4), high); if (last) { yield* lifts(o, 'wheat', last); yield* brings(o, ...r.pick<Haunt[]>([['hay', 'store'], ['store', 'hay']])); } };
      yield* together(d, q, cuts(d, p), function* (o) { const next = patch(o, p, 7, high); if (next) yield* cuts(o, next); });
    },
  },
  {
    name: 'garden', on: 'day',
    urge: (d) => (d.has('flower', 20) ? (d.job === 'farmer' ? 0.7 : 1) : 0.4),
    *run(d) {
      const { r } = d, bed = r.chance(0.4) ? d.yard(d.home, 9) : null;
      if (bed && earthy(d, bed.to)) { // a new bed beside the house
        d.take('iron_shovel');
        if (!(yield* up(d, bed.at))) return;
        for (const work of ['dig', 'hoe', 'sow'] as const) yield* works(d, work, bed.to);
        return;
      }
      let from = d.home, found = 0;
      for (let i = r.int(2, 4), vain = 0; i > 0 && vain < 4; i--) {
        const p = d.find('flower', found ? 9 : 24, { from, among: 4, fit: ({ on }) => d.beside(on) !== null }), at = p && d.beside(p.on);
        if (!at) break;
        d.take(null);
        if (!(yield* up(d, at, undefined, p!.on, WORK.weed.near))) { vain++; i++; continue; }
        yield* works(d, 'weed', p!.on);
        if (r.chance(0.3)) yield* d.act('smell', 100, { to: p!.on });
        from = p!.on; found++;
      }
      if (found) yield* greens(d, from);
    },
  },
  {
    name: 'mowing', on: 'day', rest: 3600,
    urge: (d) => (d.has('fern', FAR) ? (d.job === 'farmer' ? 1.3 : 0.8) : 0),
    *run(d) {
      const { r } = d, rows: { at: Spot; to: Spot }[] = [];
      let p = meadow(d, d.home, FAR);
      if (!p) return;
      const grass = (c: Spot) => { const id = d.g.get(...c) & 255; return id === B.FERN || id === B.TALLGRASS; }, from = p.at;
      const mows = function* (): Steps {
        d.take('tallgrass', 'mow');
        for (let i = r.int(2, 3); p && i > 0; i--) {
          const { at, w } = p, to = off(at, w, 1);
          if (!(yield* up(d, at))) break;
          yield* d.act('mow', MOW * SWINGS, { with: 'tallgrass', to });
          rows.push({ at, to: off(at, w, 0, 1) });
          p = swings(d, to, w) && [1, 0, -1].some((l) => grass(off(to, w, 1, l))) ? { at: to, w } : meadow(d, at, 9);
        }
      };
      const gathers = function* (o: Doer, { at, to }: { at: Spot; to: Spot }): Steps { if (yield* up(o, at)) { yield* lifts(o, 'tallgrass', to); yield* brings(o, 'hay', 'store'); } };
      yield* together(d, r.chance(0.35) ? d.pal(24) : null, (function* () { yield* mows(); const last = rows[rows.length - 1]; if (last) yield* gathers(d, last); })(), function* (o) { // comes after them and gathers it
        if (!(yield* o.go(from, 3.5))) return;
        yield* o.wait(900, { until: () => rows.length > 1, watch: face(d) });
        if (rows.length > 1) yield* gathers(o, rows[0]!);
      });
    },
  },
  {
    name: 'compost', on: 'day', rest: 3600,
    urge: (d) => (d.has('compost', FAR) ? (d.job === 'farmer' ? 1.2 : 0.6) : 0),
    *run(d) {
      const { r } = d, near = r.chance(0.6) ? patch(d, d.home, 24) : null;
      if (near) yield* row(d, near, 'weed', 1);
      const on = yield* greens(d, near ?? d.home, FAR);
      if (!on) return;
      const dug = yield* spades(d, on), field = dug && r.chance(0.6) ? patch(d, on, 24) : null, at = field && edge(d, field);
      if (!dug || !at) return;
      yield* lifts(d, 'dirt', dug);
      if (!(yield* up(d, at, LADEN))) return;
      yield* lays(d, field!);
      yield* row(d, field!, 'hoe', 2);
    },
  },
  {
    name: 'cart', on: 'day', rest: 3600,
    urge: (d) => (WARES.some(([k]) => d.has(k, FAR)) ? (d.job === 'farmer' ? 1.2 : 0.8) : 0),
    *run(d) {
      const load = yield* freight(d, FAR);
      if (!load) return;
      const { r } = d, { what, on, to } = load;
      for (const k of [...to, null]) {
        const p = k && d.find(k, FAR, { among: 10, fit: (q) => apart(q.on, on) > 7 && d.open([q.on[0], q.on[1] + 1, q.on[2]]) }), y = k && !p ? null : ground(d, p?.on ?? d.home, p ? 4 : 9);
        if (!y || !(yield* spills(d, y))) continue;
        if (what === 'oak_log' && p && k === 'pile') { const at = d.beside(p.on); d.take(null); if (at && (yield* d.go(at, 0.4))) yield* d.act('stack', LOG * r.int(2, 4), { to: p.on }); return; }
        break;
      }
      yield* d.go(d.home, 5, 1.2);
      yield* d.wait(r.int(40, 90));
    },
  },
  {
    name: 'harvest_home', on: 'dusk', rest: 6000,
    urge: (d) => (d.has('crop', FAR) || d.has('fern', FAR) ? (d.job === 'farmer' ? 2 : 0.9) : 0),
    *run(d) {
      const { r } = d;
      if (r.chance(0.35)) { const load = yield* freight(d, FAR), y = load && ground(d, d.home, 9); if (y) yield* spills(d, y); return; }
      const wheat = r.chance(0.6) ? patch(d, d.home, FAR, high) : null, grass = wheat ? null : meadow(d, d.home, FAR), at = wheat ? edge(d, wheat) : grass?.at, to = wheat ?? (grass && off(grass.at, grass.w, 1));
      if (!at || !to || !(yield* up(d, at, 1.35))) return;
      yield* lifts(d, wheat ? 'wheat' : 'tallgrass', to);
      yield* brings(d, 'store');
    },
  },
  {
    name: 'field_help', on: 'child', // children like to do what the others do
    urge: (d) => (d.doing(24, ...HELPS) ? 1.5 : 0),
    *run(d) {
      const { r } = d, q = d.doing(24, ...HELPS), work = q?.act as Work | undefined, p = q && patch(d, [Math.floor(q.body.x), Math.floor(q.body.y + 0.1), Math.floor(q.body.z)], 7);
      if (!q || !work || !p) return;
      yield* row(d, p, work, 2, () => true, 1.3);
      if (r.chance(0.5)) yield* d.act('cheer', 50);
    },
  },
];
