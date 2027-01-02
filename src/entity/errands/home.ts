import { FACING, pos } from '../../game/places.ts';
import { SNOW } from '../../game/weather.ts';
import * as B from '../../world/blocks.ts';
import { PIECE, read } from '../../world/furniture.ts';
import { dice } from '../bodies/timing.ts';
import type { Doer, Errand, Steps } from '../errands.ts';
import type { Place } from '../haunts.ts';
import type { Mob } from '../mobs.ts';
import type { Spot } from '../wit.ts';

/**
 * Around the house, and when the day's work is done: sweeping, mending, washing, carrying things about, lighting the lamps, and looking at the sky.
 * The washing on the fence, the boxes and the broom are only there for as long as somebody has to do with them.
 */

/** Ticks that one round of each of these takes, and the whole of what is done only once, see bodies/clips/home.ts. */
const SWEEP = 54, WARM = 180, NAIL = 128, HANG = 112, PEER = 152, LIGHT = 84;
/** So many rounds it takes until all the washing has been on the fence and is in the basket again. */
const WASH = 8;
/** Ticks for the arms and a yawn, with the neck, and with the back as well. */
const ARMS = 59, NECK = 92, BACK = 184;
/** Ticks until they are down to the ground when they stoop. */
const DOWN = 17;
/** Ticks in which they bend down with something heavy, and in which they get up again without it. `far` says how they are getting on: LOW when it stands on the ground, and FREE when they are upright beside it. */
const BENDS = 20, RISES = 16, LOW = 4, FREE = 8;
/** Where the sun comes up, and where it goes down. */
const EAST = [0.82, 0.57] as const, WEST = [-0.82, -0.57] as const;

const same = (a: Spot, b: Spot) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const apart = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** Ticks for so many rounds of something. Everybody is a little faster or slower at it than the others, see bodies/people.ts. */
const rounds = (d: Doer, one: number, n: number) => Math.ceil((one * n) / (0.94 + 0.12 * dice(1, d.m.seed)));
/** Is there a roof above that cell? */
const roofed = (d: Doer, [x, y, z]: Spot) => d.g.skies.roof(x, z) > y + 1;
/** Does snow fall there instead of rain? */
const cold = (d: Doer) => { const [x, y, z] = d.home; return d.g.skies.climes.kind(x, y, z, d.g.world.biomeAt(x, z)) === SNOW; };

// ------------------------------------------------------------------ getting into place

/** Goes there and stands in the middle of that cell, or so many metres closer to what they are about to face. */
function* stand(d: Doer, at: Spot, to: Spot, closer = 0, pace?: number): Steps<boolean> {
  if (!(yield* d.go(at, 0.35, pace))) return false;
  const l = apart(at, to) || 1;
  return yield* d.close(at[0] + 0.5 + ((to[0] - at[0]) / l) * closer, at[2] + 0.5 + ((to[2] - at[2]) / l) * closer);
}
/** Bends down with what is in their arms until it stands on the ground, and gets up without it; or the other way round, from wherever they have got to. */
function* sets(d: Doer, up: boolean, from = BENDS + RISES, sound: 'wood' | 'cloth' = 'wood'): Steps {
  const { m, g } = d, all = BENDS + RISES;
  for (let i = up ? from - 1 : 1; up ? i >= 0 : i <= all; i += up ? -1 : 1) {
    d.far = i <= BENDS ? (LOW * i) / BENDS : LOW + ((FREE - LOW) * (i - BENDS)) / RISES;
    if (i === BENDS - (up ? 2 : 0)) g.audio.place(sound, m.body.x, m.body.y + 0.2, m.body.z, up ? 0.14 : 0.24);
    m.halt();
    yield 0;
  }
}
/** What is on the ground beside them stays there while they do this, and is gone when they turn away. */
function* beside(d: Doer, steps: Steps): Steps { yield* steps; d.drop(); }
/** A way to look from there with level ground in front of them, so that a broom has room. */
function ahead(d: Doer, [x, y, z]: Spot): Spot | null { const all = FACING.filter(([dx, dz]) => d.stands(x + dx, y, z + dz)); if (!all.length) return null; const [dx, dz] = d.r.pick(all); return [x + dx, y, z + dz]; }

// ------------------------------------------------------------------ places

/** More cells than there are in any attic or paddock. */
const ROOM = 160;
/** Is there a way from there to the rest of the world? Behind a gate that is shut there is none, nor from an attic with a ladder. */
function leads(d: Doer, at: Spot): boolean {
  const seen = new Set([pos(...at)]), all = [at];
  for (let i = 0; i < all.length && all.length < ROOM; i++) for (const [dx, dz] of FACING) for (const h of [0, 1, -1]) {
    const next: Spot = [all[i]![0] + dx, all[i]![1] + h, all[i]![2] + dz], k = pos(...next);
    if (seen.has(k) || !d.stands(...next)) continue;
    seen.add(k); all.push(next);
    break;
  }
  return all.length >= ROOM;
}
/** The closest cell beside something that one gets to. */
const side = (d: Doer, on: Spot, fit: (at: Spot) => boolean = () => true) => d.beside(on, (q) => fit(q) && leads(d, q));
/** Somewhere in front of the house, on the paths if there are any. */
function swept(d: Doer, from: Spot, far: number): { at: Spot; to: Spot } | null {
  const over = ({ on: [x, y, z] }: Place): Spot => [x, y + 1, z], p = d.find('path', far, { from, among: 8, fit: (q) => d.stands(...over(q)) && ahead(d, over(q)) !== null }), at = p && over(p), to = at && ahead(d, at);
  return at && to ? { at, to } : d.yard(from, Math.min(far, 6));
}
/** A spot in the room around their bed. */
function floor(d: Doer, far = 3): { at: Spot; to: Spot } | null {
  const { r, home: [x, y, z] } = d;
  for (let i = 0; i < 24; i++) { const at: Spot = [x + r.int(-far, far), y, z + r.int(-far, far)], to = d.stands(...at) && roofed(d, at) && d.haunts.free(at, d.who) ? ahead(d, at) : null; if (to) return { at, to }; }
  return null;
}

/** A fence around there that is as `fit` wants it, and rather one that is close. Not all of them are made of the same wood, so whoever knows of none looks around for a moment. */
function* fence(d: Doer, from: Spot, far: number, fit: (on: Spot) => boolean): Steps<Spot | null> {
  const p = d.find('fence', far, { from, among: 4, fit: (q) => fit(q.on) });
  if (p) return p.on;
  const { r, g, m } = d;
  let best = Infinity, out: Spot | null = null;
  for (let i = 1; i <= 1200; i++) {
    const x = from[0] + r.int(-far, far), z = from[2] + r.int(-far, far), y = g.world.topSolid(x, z, false), way = m.near({ x, y, z }) * r.range(0.7, 1.3);
    if (way < best && Math.abs(y - from[1]) < 6 && B.FENCES.has(g.get(x, y, z) & 255) && d.haunts.free([x, y, z], d.who) && fit([x, y, z])) { best = way; out = [x, y, z]; }
    if (i % 40 === 0) { m.halt(); yield 0; }
  }
  return out && d.claim(out) ? out : null;
}
/** Where one stands in front of a fence that goes on to both sides of them, with room for a basket, and for a few steps to and fro. */
function line(d: Doer, [x, y, z]: Spot): Spot | null {
  const { get } = d.g, rail = (a: number, b: number) => B.FENCES.has(get(a, y, b) & 255) && !(get(a, y + 1, b) & 255);
  for (const [dx, dz] of FACING) if ([-1, 0, 1].every((s) => rail(x + dz * s, z + dx * s) && d.stands(x + dx + dz * s, y, z + dz + dx * s)) && !roofed(d, [x + dx, y, z + dz]) && leads(d, [x + dx, y, z + dz])) return [x + dx, y, z + dz];
  return null;
}
/** Where one has the fire right in front of oneself. */
function hearth(d: Doer, on: Spot): Spot | null {
  const v = d.g.get(...on), p = PIECE[v & 255];
  if (!p) return side(d, on, ([, y]) => y === on[1]);
  const [dx, dz] = FACING[read(p, v >> 8).facing & 3]!, at: Spot = [on[0] + dx, on[1], on[2] + dz];
  return d.stands(...at) && leads(d, at) ? at : null;
}
/** Where one has to stand to get at a lamp with the long pole: the cell, how much closer than its middle, and how high above the ground its flame is. */
function under(d: Doer, [x, y, z]: Spot): { at: Spot; closer: number; high: number } | null {
  const v = d.g.get(x, y, z), s = v >> 8;
  if ((v & 255) === B.TORCH) { // leans from a wall, and is further away from them than the middle of its cell
    const way = FACING[s - 1], at: Spot | null = way ? [x + way[0], y - 1, z + way[1]] : null;
    return at && d.stands(...at) && leads(d, at) ? { at, closer: 0.53, high: 1.86 } : null;
  }
  const post = d.g.get(x, y - 1, z) & 255, at = (v & 255) === B.LANTERN && (!B.SOLID[post] || B.FENCES.has(post)) ? side(d, [x, y - 1, z], (q) => q[1] === y - 2) : null;
  return at && { at, closer: 0, high: s & 1 ? 2.53 : 2.35 };
}
/** A window of their house or the door, and where somebody stands who looks out there from inside. */
function pane(d: Doer): { at: Spot; to: Spot } | null {
  const inside = ({ on: [x, y, z] }: Place): Spot | null => { for (const h of [1, 0]) for (const [dx, dz] of FACING) if (d.stands(x + dx, y - h, z + dz) && roofed(d, [x + dx, y - h, z + dz]) && !roofed(d, [x - dx * 2, y, z - dz * 2])) return [x + dx, y - h, z + dz]; return null; };
  const p = d.find('window', 9, { among: 4, fit: (q) => inside(q) !== null }), at = p && inside(p);
  return at && { at, to: p.on };
}
/** What people stand on when they are out in the country, and not on a roof. */
const LAND = new Set<number>([B.TURF, B.DIRT, B.LITTER, B.SNOWTURF, B.SNOW, B.MOSS, B.SAND, B.REDSAND, B.SANDSTONE, B.GRAVEL, B.STONE, B.PATH]);
/** The highest of some places at the edge of the village from which one sees far, and the way one looks there: away from the houses, or where somebody wants to look. */
function outlook(d: Doer, way?: readonly [number, number]): { at: Spot; to: Spot } | null {
  const { r, g, home: [hx, hy, hz] } = d, { world } = g;
  let best = -Infinity, out: { at: Spot; to: Spot } | null = null;
  for (let i = 0; i < 26; i++) {
    const a = r.range(0, 6.283), far = r.range(12, 32), sin = Math.sin(a), cos = Math.cos(a), x = Math.floor(hx + sin * far), z = Math.floor(hz + cos * far), y = world.topSolid(x, z, false) + 1, [dx, dz] = way ?? [sin, cos], worth = (y - hy) * 2.5 + far * 0.2 + (way ? (sin * dx + cos * dz) * 5 : 0);
    if (worth <= best || Math.abs(y - hy) > 12 || !LAND.has(g.get(x, y - 1, z) & 255) || !d.stands(x, y, z) || roofed(d, [x, y, z]) || !d.haunts.free([x, y, z], d.who)) continue;
    if ([1, 2, 3, 4, 6].some((k) => B.SOLID[g.get(Math.floor(x + 0.5 + dx * k), y + 1, Math.floor(z + 0.5 + dz * k)) & 255])) continue;
    let up = y; // nobody gets up a cliff from the side of the village
    if (![1, 2, 3, 4, 5, 6, 7, 8].every((k) => { const h = world.topSolid(Math.floor(x + 0.5 - sin * k), Math.floor(z + 0.5 - cos * k), false) + 1, goes = up - h < 2; up = Math.min(up, h); return goes; })) continue;
    best = worth; out = { at: [x, y, z], to: [Math.round(x + dx * 12), y, Math.round(z + dz * 12)] };
  }
  if (out) d.claim(out.at);
  return out;
}

// ------------------------------------------------------------------ what several of them do

/** With the broom from one place to the next, and the broom goes home with them. */
function* sweeps(d: Doer, spots: number, next: (from: Spot, first: boolean) => { at: Spot; to: Spot } | null): Steps {
  const { r } = d;
  let from = d.home, done = 0;
  d.take('stick', 'crate');
  for (let i = spots; i > 0; i--) {
    const s = next(from, !done);
    if (!s || !(yield* d.go(s.at, 0.35))) continue;
    yield* d.act('sweep', rounds(d, SWEEP, r.int(4, 8)), { with: null, to: s.to, until: () => !roofed(d, s.at) && d.wet });
    from = s.at; done++;
    if (d.wet) break;
  }
  if (!done) return;
  yield* d.wait(r.int(20, 50));
  yield* d.go(d.home, 1.5);
}
/** In front of a fire, and when it takes longer, on the ground there. */
function* warms(d: Doer): Steps {
  const { r } = d, p = d.find('fire', 40, { fit: (q) => hearth(d, q.on) !== null }), at = p && hearth(d, p.on);
  if (!at || !(yield* stand(d, at, p.on, -0.12))) return;
  yield* d.act('warm', rounds(d, WARM, r.int(1, 2)), { with: null, to: p.on });
  if (r.chance(0.6)) {
    yield* d.down(Math.atan2(p.on[0] - at[0], p.on[2] - at[2]));
    yield* d.act('warm', rounds(d, WARM, r.int(2, 4)));
    yield* d.up();
    yield* d.wait(20);
  }
  yield* d.act('stretch', r.chance(0.5) ? ARMS : NECK);
}
/** Gets something heavy out of a chest or a barrel, carries it through the village, and puts it down where it belongs. */
function* carries(d: Doer, what: string, at: Spot, from: Spot, home: Spot, to: Spot): Steps {
  const { r, g } = d;
  if (!(yield* stand(d, at, from, -0.15))) { d.shun(from); return; }
  if ((g.get(...from) & 255) === B.CRATE) g.audio.play('crateOpen', from[0] + 0.5, from[1] + 0.6, from[2] + 0.5, 0.25);
  yield* d.act('stoop', DOWN, { with: null, to: from });
  d.take(what, 'crate');
  yield* sets(d, true, BENDS, what === 'seeds' ? 'cloth' : 'wood');
  yield* d.act('crate', r.int(10, 30), { to: from });
  if (!(yield* d.go(home, 0.35, 0.85))) return;
  yield* stand(d, home, to, -0.15, 0.85);
  yield* d.act('crate', 8, { to });
  yield* sets(d, false, undefined, what === 'seeds' ? 'cloth' : 'wood');
  yield* beside(d, d.act('stretch', r.pick([ARMS, NECK, BACK]), { far: FREE, to }));
}
/** They look where the sun goes down, with a hand over the eyes, sit down in the grass, and talk for a while. */
function* dusk(d: Doer, at: Spot, first: boolean, other: () => Mob | null): Steps {
  const { r, m } = d, [x, z] = WEST, to: Spot = [Math.round(at[0] + x * 20), at[1], Math.round(at[2] + z * 20)], sun = () => ({ x: m.body.x + x * 40, y: m.body.y + 6, z: m.body.z + z * 40 });
  yield* d.act('peer', rounds(d, PEER, 1), { to });
  yield* d.down(Math.atan2(x, z));
  for (let i = 0; i < 12; i++) {
    const says = (i % 2 === 0) === first, q = other();
    if (r.chance(0.25)) yield* d.act('peer', rounds(d, PEER, 1)); else yield* d.act('lounge', r.int(90, 150), { talks: !!q && says, watch: () => (q && !says ? { x: q.body.x, y: q.body.y + 0.7, z: q.body.z } : sun()) });
    if (q && says && r.chance(0.6)) d.say();
  }
  yield* d.up();
}

export const HOME: readonly Errand[] = [
  {
    name: 'sweeping', on: 'day', rest: 4800,
    urge: (d) => (d.has('path', 20) ? 1 : 0.5),
    *run(d) { yield* sweeps(d, d.r.int(2, 4), (from, first) => swept(d, from, first ? 16 : 7)); },
  },
  {
    name: 'home_floor', on: 'day', wet: true, rest: 6000,
    urge: (d) => (d.bad ? 1.2 : 0.35),
    *run(d) { yield* sweeps(d, d.r.int(2, 3), () => floor(d)); },
  },
  {
    name: 'home_chore', on: 'child', rest: 9600,
    urge: () => 0.3,
    *run(d) { yield* sweeps(d, 2, (from) => swept(d, from, 7)); },
  },
  {
    // from lamp to lamp with a flame on a long pole. Only one or two of them do it, or there would be more of them than lamps
    name: 'lamps', on: 'dusk', rest: 12000,
    urge: (d) => (!d.has('lamp', 30) || d.other(48, (q) => q.held === 'torch') ? 0 : 2),
    *run(d) {
      const { r } = d, been: Spot[] = [];
      d.take('torch', 'crate');
      for (let i = r.int(3, 5), vain = 0; i > 0 && vain < 4; i--) {
        const p = d.find('lamp', 34, { among: 3, fit: (q) => !been.some((o) => same(o, q.on)) && under(d, q.on) !== null }), u = p && under(d, p.on);
        if (!p || !u) break;
        been.push(p.on);
        if (!(yield* stand(d, u.at, p.on, u.closer))) { vain++; i++; continue; }
        yield* d.act('light', LIGHT, { far: u.high, to: p.on });
      }
      yield* d.go(d.home, 1.5);
    },
  },
  { name: 'warming', on: 'dusk', rest: 6000, urge: (d) => (d.has('fire', 40) ? (cold(d) ? 2 : 1) : 0), run: warms },
  { name: 'home_cold', on: 'day', wet: true, rest: 4800, urge: (d) => (d.has('fire', 40) && (d.bad || cold(d)) ? 1.2 : 0), run: warms },
  {
    // now and then two of them, one behind the other
    name: 'supplies', on: 'day', rest: 3600,
    urge: (d) => (d.has('store', 30) ? 1.1 : 0),
    *run(d) {
      const { r } = d, p = d.find('store', 30, { fit: (q) => side(d, q.on) !== null }), at = p && side(d, p.on);
      if (!at) return;
      const to = d.find('store', 34, { from: p.on, among: 9, fit: (q) => apart(q.on, p.on) > 7 && side(d, q.on) !== null }), end = (to && side(d, to.on)) ?? d.home, by = to?.on ?? ahead(d, end) ?? end, what = () => r.pick(['crate', 'crate', 'barrel', 'seeds']);
      const q = r.chance(0.4) ? d.pal(16) : null, late = q && side(d, p.on, (o) => !same(o, at)), there = q && to && side(d, to.on, (o) => !same(o, end));
      if (q && late && there) d.ask(q, d.party(), function* (o) { yield* carries(o, what(), late, p.on, there, by); yield* o.wait(1200); });
      yield* carries(d, what(), at, p.on, end, by);
      if (q && late && there) for (let i = 0; i < 600 && q.held && !d.joined?.over; i++) yield* d.wait(1, { watch: () => ({ x: q.body.x, y: q.body.y + 1.5, z: q.body.z }) });
    },
  },
  {
    name: 'fences', on: 'day', rest: 4800,
    urge: (d) => (d.has('fence', 30) ? 1 : 0.5),
    *run(d) {
      const { r } = d, face = (on: Spot) => side(d, on, (q) => q[1] === on[1]), been: Spot[] = [];
      let from = d.home;
      for (let i = r.int(2, 3); i > 0; i--) {
        const on = yield* fence(d, from, been.length ? 11 : 40, (q) => !been.some((o) => apart(o, q) < 2.5) && !(d.g.get(q[0], q[1] + 1, q[2]) & 255) && face(q) !== null), at = on && face(on);
        if (!on || !at) break;
        been.push(on);
        if (!been[1]) d.take('iron_ingot', 'crate');
        if (!(yield* stand(d, at, on, 0.375))) continue;
        yield* d.act('crate', 8, { to: on });
        yield* sets(d, false);
        yield* d.act('nail', rounds(d, NAIL, r.int(2, 4)), { far: FREE, to: on, until: () => d.wet });
        d.far = FREE;
        yield* sets(d, true);
        d.far = 0;
        from = on;
        if (d.wet) break;
      }
      if (been.length && d.now !== 'none') yield* d.go(d.home, 1.5);
    },
  },
  {
    // it is washed first if there is a pond. At the fence they wait until it is dry, which is a matter of moments, and take it home again
    name: 'laundry', on: 'day', rest: 7200,
    urge: (d) => (d.has('fence', 30) ? 1.2 : 0.6),
    *run(d) {
      const { r } = d, on = yield* fence(d, d.home, 40, (q) => line(d, q) !== null), at = on && line(d, on), pond = at && r.chance(0.6) ? d.find('shore', 30) : null;
      if (!at) return;
      d.take('wool_white', 'crate');
      if (pond?.at && (yield* d.go(pond.at, 0.35))) yield* d.act('rinse', r.int(160, 260), { with: null, to: pond.on });
      if (!(yield* stand(d, at, on))) return;
      yield* d.act('crate', 8, { to: on });
      yield* sets(d, false, undefined, 'cloth');
      yield* d.act('hang', rounds(d, HANG, WASH) + 30, { with: null, far: FREE, to: on, until: () => d.wet });
      d.take('wool_ochre', 'crate'); d.far = FREE;
      yield* sets(d, true, undefined, 'cloth');
      d.far = 0;
      if (!(yield* d.go(d.home, 0.5, d.wet ? 1.8 : 1.1))) return;
      yield* sets(d, false, undefined, 'cloth');
      yield* beside(d, d.act('stretch', ARMS, { with: null, far: FREE }));
    },
  },
  {
    // home under a leaf, and there is a lot one can do indoors until it stops
    name: 'rain', on: 'day', wet: true, rest: 300,
    urge: (d) => (d.wet ? 12 : d.bad ? 3 : 0),
    *run(d) {
      const { r } = d, w = pane(d), home = w?.at ?? d.home;
      for (let steps = d.go(home, 0.35, 1.9), dry = 9; ;) { // no need for a leaf once there is a roof
        dry = d.wet ? 0 : dry + 1;
        d.now = dry < 9 ? 'shelter' : 'none';
        const { done, value } = steps.next();
        if (done) { if (!value) return; break; }
        yield value as number;
      }
      d.drop();
      const out = w?.to ?? ahead(d, home) ?? undefined;
      for (let i = r.int(2, 4); i > 0 && d.bad; i--) {
        yield* d.act(r.chance(0.6) ? 'peer' : 'warm', rounds(d, PEER, 1), { to: out, until: () => !d.bad });
        yield* d.wait(r.int(60, 200), { to: out, until: () => !d.bad });
      }
      if (!d.bad) { yield* d.act('stretch', ARMS); return; }
      const s = r.chance(0.5) ? d.find('seat', 9, { fit: (q) => roofed(d, q.on) && d.vacant(q) }) : null;
      if (s && (yield* d.sit(s))) { yield* d.act('warm', rounds(d, WARM, 1)); yield* d.wait(r.int(200, 500), { until: () => !d.bad }); yield* d.up(); }
    },
  },
  {
    // out into the sun and up on the toes. One after the other they come out of the houses
    name: 'morning', on: 'day', rest: 12000,
    urge: (d) => (d.clock < 1800 ? 20 : 0),
    *run(d) {
      const { r } = d, y = d.yard(d.home, 7), [x, z] = EAST;
      if (!y || !(yield* d.go(y.at, 0.35))) return;
      const sun: Spot = [Math.round(y.at[0] + x * 20), y.at[1], Math.round(y.at[2] + z * 20)];
      yield* d.act('stretch', r.pick([ARMS, NECK, BACK, BACK]), { to: sun, turn: r.range(-0.5, 0.5) });
      if (r.chance(0.5)) yield* d.act('peer', rounds(d, PEER, 1), { to: sun, turn: r.range(-0.8, 0.8) });
      if (r.chance(0.4)) { yield* d.wait(r.int(20, 60)); yield* d.act('stretch', NECK); }
    },
  },
  {
    // is anybody coming? Hunters want to know that more often than others
    name: 'lookout', on: 'day', rest: 4800,
    urge: (d) => (d.job === 'hunter' ? 1.5 : 0.7),
    *run(d) {
      const { r } = d;
      for (let i = 0; i < 2; i++) {
        const v = outlook(d);
        if (!v || !(yield* d.go(v.at, 0.35))) continue;
        for (const turn of [0, r.range(0.7, 1.3), r.range(-1.3, -0.7)]) { yield* d.act('peer', rounds(d, PEER, r.int(1, 2)), { to: v.to, turn }); yield* d.wait(r.int(20, 80), { to: v.to, turn }); }
        return;
      }
    },
  },
  {
    // two of them, if somebody else has nothing to do
    name: 'home_sunset', on: 'dusk', rest: 12000,
    urge: (d) => (d.clock < 12000 && !d.bad ? 0.7 : 0),
    *run(d) {
      const v = outlook(d, WEST);
      if (!v) return;
      const [x, y, z] = v.at, q = d.r.chance(0.75) ? d.pal(24) : null, seat = q && ([[x + 1, y, z - 1], [x - 1, y, z + 1], [x + 1, y, z], [x, y, z - 1]] as Spot[]).find((c) => d.stands(...c));
      if (q && seat) d.ask(q, d.party(), function* (o) { if (yield* o.go(seat, 0.35)) yield* dusk(o, seat, false, () => d.m); });
      if (!(yield* d.go(v.at, 0.35))) return;
      yield* dusk(d, v.at, true, () => (q && seat && d.m.near(q.body) < 3 ? q : null));
    },
  },
];
