import * as B from '../../world/blocks.ts';
import { ID } from '../../world/furniture.ts';
import { FAR, type Act } from '../acts.ts';
import { dice } from '../bodies/timing.ts';
import type { Doer, Doing, Errand, Steps } from '../errands.ts';
import type { Mob } from '../mobs.ts';
import type { Spot } from '../wit.ts';

/**
 * Iron, stone and wool. Smiths get a piece of iron out of the fire, make something of it at the anvil and draw an edge on it; masons mend walls that
 * are as good afterwards as they were before; and wherever there is a bench in the sun, sooner or later somebody sits on it with a spindle. The iron,
 * the bricks and the cloth are as much part of the play as the hammer.
 */

/** Seconds that one round of each of these takes, see bodies/clips/craft.ts, and ticks for bending down once. */
const HEAT = 10.4, KEEN = 9.4, STOKES = 6.4, CARVES = 8.2, LAYS = 10.8, WEAVES = 6.2, SPINS = 8.6, STOOP = 34;
/** Some people are a little quicker than others at whatever goes round and round. */
const brisk = (d: Doer) => 0.94 + 0.12 * dice(1, d.m.seed);
/** The ticks for so many rounds of something, less a few seconds. */
const rounds = (d: Doer, round: number, n: number, less = 0) => Math.round(((n * round - less) * 20) / brisk(d));

// ------------------------------------------------------------------ what one works at

/** Something to work at, and the cell from which one does. */
interface Bench { on: Spot; at: Spot; v: number }
const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
const isFire = (v: number) => (v & 255) === B.FORGE || (v & 255) === B.KILN, isAnvil = (v: number) => (v & 255) === B.ANVIL || B.stationOf(v) === 'smithing_table', isStone = (v: number) => (v & 255) === B.WHETSTONE, isLoom = (v: number) => B.stationOf(v) === 'loom';
/** From which sides: an oven, a loom and the saw of a mason only have a front, a grindstone has room at both ends, and at an anvil one stands along it. */
const sides = (v: number): readonly number[] => { const f = (v >> 8) & 3, id = v & 255; return isFire(v) || isLoom(v) || id === ID.fireplace || B.stationOf(v) === 'stonecutter' ? [f] : id === B.WHETSTONE ? [f, f ^ 2] : id === B.ANVIL ? [f ^ 1, f ^ 3] : [0, 1, 2, 3]; };
/** The closest cell from which they can work at that, if there is any with nobody in it. */
function bench(d: Doer, on: Spot, v = d.g.get(...on)): Bench | null {
  let best = Infinity, out: Bench | null = null;
  for (const f of sides(v)) {
    const [dx, dz] = SIDES[f]!, at: Spot = [on[0] + dx, on[1], on[2] + dz], far = d.m.near({ x: at[0] + 0.5, y: at[1], z: at[2] + 0.5 });
    if (far < best && d.stands(...at) && d.haunts.free(at, d.who) && !d.other(far + 2, ({ body: b }) => Math.floor(b.x) === at[0] && Math.floor(b.z) === at[2] && Math.abs(b.y - at[1]) < 1)) { best = far; out = { on, at, v }; }
  }
  return out;
}
/** They have that to themselves from now on. Null when somebody else was there first. */
function mine(d: Doer, b: Bench | null): Bench | null { return b && d.claim(b.on) && d.claim(b.at) ? b : null; }
/** The closest thing of a kind around a place, and they have it to themselves from now on. */
function near(d: Doer, [x, y, z]: Spot, fits: (v: number) => boolean, far = 7): Bench | null {
  let best = Infinity, out: Bench | null = null;
  for (let h = -1; h <= 1; h++) for (let i = -far; i <= far; i++) for (let k = -far; k <= far; k++) {
    const v = d.g.get(x + i, y + h, z + k);
    if (!v || !fits(v)) continue;
    const on: Spot = [x + i, y + h, z + k], b = d.haunts.free(on, d.who) ? bench(d, on, v) : null, l = b ? d.m.near({ x: b.at[0] + 0.5, y: b.at[1], z: b.at[2] + 0.5 }) : Infinity;
    if (l < best) { best = l; out = b; }
  }
  return mine(d, out);
}
/** Goes to the middle of a cell, so that everything is where their hands expect it. */
function* into(d: Doer, [x, y, z]: Spot, pace?: number): Steps<boolean> { return (yield* d.go([x, y, z], 0.35, pace)) && (yield* d.close(x + 0.5, z + 0.5)); }
/** Their hands go back to where they belong. What they had in them, and how high or how far away something was, still counts for that moment, because the things that belong to what they did depend on it. */
function* done(d: Doer, thing: string | null): Steps { d.now = 'none'; for (let i = 0; i < 4; i++) yield 0; d.take(thing); d.far = 0; }
/** Does something in the middle of the cell they are in, and has that in their hands again afterwards that they had before. Whoever gets pushed aside meanwhile goes back to their place without letting go of it. */
function* does(d: Doer, a: Act, ticks: number, o: Doing): Steps {
  const { thing, g, m: { body: b } } = d, [x, , z] = d.here;
  yield* d.act(a, 1, o);
  d.take(o.with === undefined ? thing : o.with, a); d.far = o.far ?? 0;
  for (const end = g.tick + ticks; g.tick < end && !o.until?.();) {
    yield* d.act(a, Math.min(20, end - g.tick), o);
    if (Math.hypot(b.x - x - 0.5, b.z - z - 0.5) > 0.08) yield* d.close(x + 0.5, z + 0.5);
  }
  yield* done(d, thing);
}
/** What is too long to bend down with. */
const LONG: ReadonlySet<string | null> = new Set(['iron_blade', 'iron_axe', 'iron_pick', 'iron_hoe', 'iron_shovel']);
/** Bends down with what they have in their hands, and comes up again with something else. */
function* swap(d: Doer, to: Spot, thing: string | null): Steps {
  yield* d.act('stoop', STOOP >> 1, LONG.has(d.thing) ? { to, with: null } : { to });
  d.take(thing);
  yield* d.act('stoop', STOOP >> 1, LONG.has(thing) ? { to, with: null } : { to });
}
/** Gets something out of a chest or a barrel close by. False when there is none. */
function* fetch(d: Doer, thing: string | null, far = 16): Steps<boolean> {
  const p = d.find('store', far, { from: d.here });
  if (!p || !(yield* d.to(p))) return false;
  yield* swap(d, p.on, thing);
  return true;
}
/** Takes something there. */
function* stow(d: Doer, thing: string | null, how: Act = 'none', far = 16): Steps {
  const p = d.find('store', far, { from: d.here });
  d.take(thing, how);
  if (p && (yield* d.to(p))) { d.take(thing); yield* swap(d, p.on, null); }
  d.drop();
}
/** There is nothing to be done at the moment: somebody else is at it, or there is no room. */
function* rest(d: Doer, on: Spot): Steps { const { r } = d; if (r.chance(0.3)) yield* d.act('stretch', 56, { with: null }); yield* d.wait(r.int(60, 160), { to: on }); }

// ------------------------------------------------------------------ iron

/** What a smith makes, null = a horseshoe or whatever else somebody needs, and what gets an edge. */
const WROUGHT = ['iron_blade', 'iron_axe', 'iron_pick', 'iron_hoe', 'iron_shovel', null] as const, KEENS = ['iron_blade', 'iron_axe', 'shears'] as const;
const keen = (what: string | null) => what !== null && (KEENS as readonly string[]).includes(what);
/** How much further away the fire is than in a forge when there is no wall around it. */
const OPEN = 0.22;
/** Wakes up a fire: pokes about in it, or works the bellows, or first one and then the other. */
function* rouse(d: Doer, { on, v }: Bench, long = 1): Steps {
  const { r } = d, far = isFire(v) ? 0 : OPEN, blows = r.chance(0.55);
  if (!blows || r.chance(0.5)) yield* does(d, 'stoke', rounds(d, STOKES, r.int(1, 2) * long), { with: null, to: on, far });
  if (blows) yield* does(d, 'stoke', rounds(d, STOKES, r.int(1, 2) * long), { with: 'hide', to: on, far });
}
/** Takes a piece of iron over to an anvil with the tongs, and makes something of it there until that gets into the water. True when they have it in their hands then. */
function* hammer(d: Doer, { on, at, v }: Bench, what: string | null): Steps<boolean> {
  const { g } = d, from = g.tick, high = (v & 255) === B.ANVIL ? 0 : 0.0627, time = () => (((g.tick - from) / 20) * brisk(d)) % (HEAT * 3);
  d.take(what, 'forge'); d.far = FAR;
  if (!(yield* into(d, at))) { yield* done(d, null); return false; }
  for (let i = 10; i > 0; i--) yield* d.act('forge', 1, { to: on, far: (FAR * i) / 10 }); // and down with it
  const least = g.tick + 160;
  yield* does(d, 'forge', 1600, { to: on, far: high, until: () => g.tick > least && time() > HEAT * 2 + 8.5 }); // every third time it is done, and the tongs are empty for a moment
  return true;
}
/** Draws an edge on something at a grindstone. */
function* whet(d: Doer, { on, at }: Bench, tool: string, n: number): Steps<boolean> {
  d.take(tool);
  if (!(yield* into(d, at))) return false;
  yield* does(d, 'grind', rounds(d, KEEN, n, 0.6), { to: on });
  return true;
}
/** What becomes of a piece of iron in a smithy: out of the fire, onto the anvil, along the grindstone, and into a chest. They begin with any of that, and not everything needs all of it. */
export function* smithing(d: Doer, on: Spot, v: number): Steps {
  const { r } = d;
  d.let(); d.drop();
  const own = mine(d, bench(d, on, v)), what = r.pick(WROUGHT);
  if (isStone(v)) { // somebody wants to have something sharp again
    const tool = r.pick(KEENS);
    if (r.chance(0.4)) yield* fetch(d, tool);
    if (!own || !(yield* whet(d, own, tool, r.int(2, 4)))) { yield* rest(d, on); return; }
    if (r.chance(0.5)) yield* stow(d, tool); else d.drop();
    return;
  }
  const fire = isFire(v) ? own : r.chance(0.6) ? near(d, on, isFire) : null;
  if (fire && (yield* into(d, fire.at))) yield* rouse(d, fire);
  const anvil = isAnvil(v) ? own : r.chance(0.8) ? near(d, on, (q) => (q & 255) === B.ANVIL) ?? near(d, on, isAnvil) : null;
  if (!anvil || !(yield* hammer(d, anvil, what))) { d.drop(); if (!fire || r.chance(0.6)) yield* rest(d, on); return; }
  yield* d.wait(r.int(16, 40));
  const stone = keen(what) && r.chance(0.6) ? near(d, on, isStone) : null;
  if (stone) yield* whet(d, stone, what!, r.int(1, 2));
  if (what && r.chance(0.6)) yield* stow(d, what); else d.drop();
}

// ------------------------------------------------------------------ stone

/** What walls are made of, and what it takes to mend them: bricks and stones, or something to go over them with. */
const WALLS: ReadonlyMap<number, string> = new Map([[B.BRICK, 'brick'], [B.RUBBLE, 'rubble'], [B.MOSSY_RUBBLE, 'mossy_rubble'], [B.ASHLAR, 'ashlar'], [B.STONE, 'stone'], [B.PLASTER, 'plaster'], [B.SANDSTONE, 'sandstone'], [B.OCHRE, 'ochre']]), COATS: ReadonlySet<string> = new Set(['plaster', 'sandstone', 'ochre']);
/** Where somebody stands who mends a wall, and which way that is from there. */
interface Front { at: Spot; way: readonly [number, number] }
/** What the wall is made of that is in front of somebody who stands there. It has to be two blocks high, and the upper one tells. Null when that is nothing for a mason. */
function wall(d: Doer, { at: [x, y, z], way: [dx, dz] }: Front): string | null {
  const low = d.g.get(x + dx, y, z + dz), high = d.g.get(x + dx, y + 1, z + dz);
  return B.KIND[low & 255] === 1 && B.KIND[high & 255] === 1 ? WALLS.get(high & 255) ?? null : null;
}
const fits = (d: Doer, f: Front) => wall(d, f) !== null && d.stands(...f.at) && d.haunts.free(f.at, d.who);
/** Mends a wall where they are, and then another piece of it beside that, as many as they feel like. Returns the last one, or null when it came to nothing. */
function* mend(d: Doer, f: Front, parts: number): Steps<Front | null> {
  const { r } = d;
  let last: Front | null = null;
  for (let next: Front | undefined = f; next && parts > 0; parts--) {
    const { at: [x, y, z], way: [dx, dz] }: Front = next, what = wall(d, next);
    if (!what || !(yield* into(d, next.at))) break;
    if (d.thing) yield* swap(d, [x - dz, y, z + dx], null); // what they have brought goes to their right
    yield* d.wait(r.int(10, 30), { to: [x + dx, y, z + dz] });
    last = next;
    yield* does(d, 'lay', rounds(d, LAYS, COATS.has(what) ? r.int(1, 2) : r.int(2, 4)), { with: what, to: [x + dx, y, z + dz] });
    d.drop();
    const s = r.chance(0.5) ? 1 : -1;
    next = [s, -s].map((k): Front => ({ at: [x + dz * k, y, z + dx * k], way: [dx, dz] })).find((q) => fits(d, q) && d.claim(q.at));
  }
  return last;
}
/** Somebody has been standing on that cell with their nose at the wall, and takes a step back to see what it looks like. */
function* admire(d: Doer, { at: [x, y, z], way: [dx, dz] }: Front): Steps {
  const back: Spot = [x - dx * 2, y, z - dz * 2], cell = d.stands(...back) ? back : null;
  if (cell) yield* d.go(cell, 0.5, 1);
  yield* d.wait(d.r.int(40, 90), { to: [x + dx, y, z + dz], watch: () => ({ x: x + 0.5 + dx * 0.5, y: y + 1.3, z: z + 0.5 + dz * 0.5 }) });
}
/** Masons cut stones with the saw and make somebody with a hat out of them, or a cat. Where there is a wall they mend it, and a block that lies there by itself gets its edges trimmed. */
export function* masonry(d: Doer, on: Spot, v = d.g.get(...on)): Steps {
  const { r } = d;
  d.let(); d.drop();
  const own = mine(d, bench(d, on, v));
  if (!own) { yield* rest(d, on); return; }
  if (B.stationOf(v) === 'stonecutter') {
    if (r.chance(0.5)) yield* fetch(d, 'ashlar');
    if (!(yield* into(d, own.at))) { yield* rest(d, on); return; }
    d.drop();
    yield* does(d, 'carve', rounds(d, CARVES, 4, 0.5), { with: 'stone', to: on });
    if (r.chance(0.7)) yield* stow(d, 'crate');
    return;
  }
  const f: Front = { at: own.at, way: [on[0] - own.at[0], on[2] - own.at[2]] }, what = wall(d, f);
  if (r.chance(0.3)) yield* fetch(d, what ?? 'rubble');
  if (what) { const last = yield* mend(d, f, r.int(1, 2)); if (!last) yield* rest(d, on); else if (r.chance(0.5)) yield* admire(d, last); return; }
  if (!(yield* into(d, own.at))) { yield* rest(d, on); return; }
  d.drop();
  yield* does(d, 'carve', rounds(d, CARVES, r.int(2, 4), 0.5), { with: null, to: on });
}
/** A wall of a house beside one of its windows, under the open sky. */
function facade(d: Doer): Front | null {
  const { r } = d, found: Front[] = [], s = r.chance(0.5) ? 1 : -1;
  d.find('window', 32, { fit: ({ on: [x, y, z] }) => {
    for (const [dx, dz] of SIDES) for (const k of [s, -s, 2 * s, -2 * s, 3 * s, -3 * s]) for (const h of [0, -1, -2]) {
      const f: Front = { at: [x + dx + dz * k, y + h, z + dz + dx * k], way: [-dx, -dz] };
      if (fits(d, f) && d.open(f.at)) { found.push(f); return true; }
    }
    return false;
  } });
  const f = found[0];
  return f && d.claim(f.at) ? f : null;
}

// ------------------------------------------------------------------ wool

/** Colours of wool that people like, and what there is of each of them. */
const TINTS = B.DYES.map(([k]) => k), woolen = (tint: string) => `wool_${tint}`;
/** Which one they have taken a fancy to: the one of the wool that lies around there, if there is any. */
function tint(d: Doer, on: Spot): string {
  for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) { const v = d.g.get(on[0] + i, on[1], on[2] + k); if ((v & 255) === B.WOOL && d.r.chance(0.5)) return TINTS[(v >> 8) & 7] ?? 'white'; }
  return d.r.pick(TINTS);
}
/** How high something is on which a small frame can stand, 0 = there is no room for one. */
function table(d: Doer, [x, y, z]: Spot, v: number): number { const id = v & 255; return d.g.get(x, y + 1, z) & 255 ? 0 : id === B.WOOL || B.stationOf(v) === 'workbench' ? 1 : id === B.CRATE ? 0.878 : 0; }
/** Weavers sit at no desk: they stand at the loom, or put a small frame on whatever is there, and now and then they take a walk with the spindle. */
export function* weaving(d: Doer, on: Spot, v: number): Steps {
  const { r } = d, c = tint(d, on), wool = woolen(c);
  d.let(); d.drop();
  const high = table(d, on, v), loom = isLoom(v) ? mine(d, bench(d, on, v)) : r.chance(0.35) ? near(d, on, isLoom) : null, own = loom ?? (high ? mine(d, bench(d, on, v)) : null);
  if (!own || r.chance(0.25)) { // a few steps with the spindle, and back again
    d.take(wool, 'spin');
    for (let i = r.int(1, 3); i > 0; i--) {
      const at = d.beside(on) ?? d.here, to: Spot = [at[0] + r.int(-4, 4), at[1], at[2] + r.int(-4, 4)];
      if (d.stands(...to)) yield* d.go(to, 0.5, 0.8);
      yield* d.act('spin', rounds(d, SPINS, r.int(1, 2)));
    }
    d.drop();
    return;
  }
  if (r.chance(0.4)) yield* fetch(d, wool);
  if (!(yield* into(d, own.at))) { yield* rest(d, on); return; }
  yield* does(d, 'weave', rounds(d, WEAVES, r.int(3, 7), 0.4), { with: wool, to: own.on, far: loom ? 0 : high });
  d.drop();
  if (r.chance(0.5)) yield* stow(d, `carpet_${c}`); // a good piece of cloth
}

// ------------------------------------------------------------------ and whatever else comes to their minds

/** Somewhere to sit that is free, rather in the open than under a roof. */
const seat = (d: Doer, far: number, from = d.home) => d.find('seat', far, { from, fit: (p) => d.open(p.on) && d.vacant(p) }) ?? d.find('seat', far, { from, fit: (p) => d.vacant(p) });
/** A cell beside that one with room for somebody who watches. */
const aside = (d: Doer, [x, y, z]: Spot, on: Spot): Spot | null => { let best = Infinity, out: Spot | null = null; for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) { const at: Spot = [x + i, y, z + k], l = d.m.near({ x: at[0] + 0.5, y, z: at[2] + 0.5 }) + (i && k ? 0.6 : 0); if ((i || k) && l < best && Math.hypot(at[0] - on[0], at[2] - on[2]) > 0.9 && d.stands(...at) && d.haunts.free(at, d.who)) { best = l; out = at; } } return out; };
/** What children like to look at. */
const SHOWS: readonly Act[] = ['forge', 'grind', 'carve', 'weave'];

export const CRAFT: readonly Errand[] = [
  {
    name: 'spinning', on: 'day', rest: 3600,
    urge: (d) => (!d.has('seat') ? 0 : d.job === 'weaver' ? 1.2 : d.job === null ? 0.9 : 0),
    *run(d) {
      const { r } = d, wool = woolen(r.pick(TINTS));
      if (r.chance(0.5)) yield* fetch(d, wool, 24);
      d.take(wool, 'spin');
      const p = seat(d, 24);
      if (!p) return;
      const q = r.chance(0.5) ? d.pal(20) : null;
      if (q) d.ask(q, d.party(), function* (o) { // two of them have more to talk about
        const own = woolen(r.pick(TINTS)), s = seat(o, 4, p.on), by = o.beside(p.on);
        o.take(own, 'spin');
        if (!(s && (yield* o.sit(s))) && by) yield* o.go(by, 0.5);
        for (;;) yield* o.act('spin', rounds(o, SPINS, 1), { talks: r.chance(0.5) });
      });
      if (!(yield* d.sit(p))) { const y = d.yard(d.here, 4); if (y) yield* d.go(y.at, 0.5); }
      for (let i = r.int(4, 8); i > 0; i--) yield* d.act('spin', rounds(d, SPINS, 1), { talks: q !== null && r.chance(0.5) });
      yield* d.up();
      if (r.chance(0.6)) yield* stow(d, wool, 'spin', 24);
    },
  },
  {
    name: 'mending', on: 'day', rest: 3600,
    urge: (d) => (d.job === 'mason' && d.has('window', 32) ? 1.3 : 0),
    *run(d) {
      const { r } = d, f = facade(d);
      if (!f) return;
      const what = wall(d, f)!, { at: [x, y, z], way: [dx, dz] } = f, on: Spot = [x + dx, y, z + dz];
      if (r.chance(0.7)) yield* fetch(d, what, 32);
      d.take(what);
      if (!(yield* into(d, f.at))) return;
      yield* d.wait(r.int(20, 50), { to: on, watch: () => ({ x: x + 0.5 + dx * 0.5, y: y + 1.2, z: z + 0.5 + dz * 0.5 }) });
      const last = yield* mend(d, f, r.int(1, 3));
      if (last) yield* admire(d, last);
    },
  },
  {
    name: 'craft_fire', on: 'day', rest: 3600,
    urge: (d) => (d.job === 'smith' && d.has('anvil', 32) ? 0.9 : 0),
    *run(d) {
      const { r } = d, a = d.find('anvil', 32), b = a && near(d, a.on, isFire, 9);
      if (!b) return;
      const logs = r.chance(0.5) ? d.find('pile', 30) : null;
      if (logs && (yield* d.to(logs))) { yield* d.act('stoop', STOOP, { to: logs.on, with: null }); d.take(null, 'tote'); } else if (!(yield* fetch(d, 'coal', 24))) d.take('coal');
      if (!(yield* into(d, b.at))) return;
      yield* d.act('stoop', STOOP, { to: b.on, with: null });
      d.drop();
      yield* rouse(d, b, 2);
      yield* d.act('stretch', 56, { with: null });
      yield* rouse(d, b);
    },
  },
  {
    name: 'craft_edge', on: 'day', rest: 3600,
    urge: (d) => (d.job === 'smith' && d.has('whetstone', 32) ? 1 : 0),
    *run(d) {
      const { r } = d, p = d.find('whetstone', 32, { fit: (o) => bench(d, o.on) !== null }), b = p && bench(d, p.on), tool = r.pick(KEENS);
      if (!b || !d.claim(b.at)) return;
      const q = d.pal(28, (m) => aside(d, b.at, b.on) !== null && !m.sits);
      let come = false, sharp = false, back = false;
      if (q) d.ask(q, d.party(), function* (o) { // somebody has an axe that is good for nothing any more
        o.take(tool);
        const by = aside(o, b.at, b.on);
        if (!by || !(yield* o.go(by, 0.4))) return;
        o.claim(by); come = true;
        yield* o.wait(900, { to: d.m.body, talks: true, until: () => d.thing === tool });
        o.drop();
        while (!sharp) yield* o.wait(r.int(60, 120), { to: d.m.body, watch: () => ({ x: b.on[0] + 0.5, y: b.on[1] + 0.9, z: b.on[2] + 0.5 }), talks: r.chance(0.3), until: () => sharp });
        yield* o.wait(200, { to: d.m.body, until: () => back });
        o.take(tool); o.say();
        yield* o.act('bow', 40, { to: d.m.body });
        yield* o.go(o.home, 2);
      });
      if (!(yield* into(d, b.at))) return;
      if (q) {
        yield* d.wait(700, { to: q.body, until: () => come });
        if (!come) return;
        yield* d.wait(r.int(40, 70), { to: q.body, talks: true });
      } else if (r.chance(0.6)) yield* fetch(d, tool, 24);
      if (!(yield* whet(d, b, tool, r.int(2, 3)))) return;
      sharp = true;
      if (!q) { yield* d.wait(r.int(20, 50)); yield* stow(d, tool, 'none', 24); return; }
      yield* d.wait(r.int(24, 40), { to: q.body });
      d.drop(); back = true;
      yield* d.wait(r.int(70, 110), { to: q.body, talks: true });
      yield* d.act('stretch', 56, { with: null });
    },
  },
  {
    name: 'craft_hearth', on: 'dusk', rest: 4800,
    urge: (d) => (d.has('fire', 14) ? 0.7 : 0),
    *run(d) {
      const { r } = d, p = d.find('fire', 16, { fit: (o) => bench(d, o.on) !== null }), b = p && bench(d, p.on);
      if (!b || !d.claim(b.at)) return;
      const logs = r.chance(0.6) ? d.find('pile', 24) : null;
      if (logs && (yield* d.to(logs))) { yield* d.act('stoop', STOOP, { to: logs.on, with: null }); d.take(null, 'tote'); }
      if (!(yield* into(d, b.at))) return;
      if (logs) yield* d.act('stoop', STOOP, { to: b.on, with: null });
      d.drop();
      yield* rouse(d, b);
      yield* d.act('warm', r.int(80, 160), { to: b.on, with: null });
    },
  },
  {
    name: 'craft_gape', on: 'child', rest: 2400,
    urge: (d) => (d.doing(32, ...SHOWS) ? 0.9 : 0),
    *run(d) {
      const { r } = d, q = d.doing(32, ...SHOWS);
      if (!q) return;
      const b = q.body, x = Math.floor(b.x), z = Math.floor(b.z), ahead = { x: b.x + Math.sin(q.yaw), y: b.y + 1, z: b.z + Math.cos(q.yaw) }, busy = (m: Mob) => SHOWS.includes(m.act);
      let best = Infinity, at: Spot | null = null;
      for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) { // beside them or across from them, and not in their way
        const to: Spot = [x + i, Math.floor(b.y + 0.1), z + k], l = d.m.near({ x: to[0] + 0.5, y: to[1], z: to[2] + 0.5 });
        if (l < best && Math.hypot(i, k) > 1.3 && i * Math.sin(q.yaw) + k * Math.cos(q.yaw) > -0.7 && d.stands(...to) && d.haunts.free(to, d.who)) { best = l; at = to; }
      }
      if (!at || !d.claim(at) || !(yield* d.go(at, 0.4, 1.7))) return;
      for (let i = r.int(3, 6); i > 0 && busy(q); i--) {
        yield* d.wait(r.int(60, 120), { to: ahead, watch: () => ahead, talks: r.chance(0.2), until: () => !busy(q) });
        if (r.chance(0.5)) yield* d.act(r.pick(['cheer', 'clap'] as const), r.int(36, 60), { to: ahead, with: null });
      }
    },
  },
];
