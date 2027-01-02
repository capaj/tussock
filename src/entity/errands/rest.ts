import { lush } from '../../core/lattice.ts';
import { seatAt } from '../../game/furnish.ts';
import * as B from '../../world/blocks.ts';
import { PIECE } from '../../world/furniture.ts';
import type { Act } from '../acts.ts';
import { dice } from '../bodies/timing.ts';
import type { Doer, Errand, Party, Steps } from '../errands.ts';
import type { Place } from '../haunts.ts';
import type { Mob } from '../mobs.ts';
import type { Spot } from '../wit.ts';

/**
 * When the work is done, or can wait: they eat, drink and talk, play draughts, knit, paint, nod off under a tree or look at the clouds. Whoever does
 * any of this does not like to be alone with it, so most of them ask others along, or sit down with those who are at it already.
 */

/** Ticks that one round of each of these takes, see bodies/clips/rest.ts. */
const BITE = 108, DRAUGHT = 148, STITCHES = 420, COLOUR = 120, STOOP = 34;
/** What `far` says about those who eat and drink: whether there is a table in front of them, whether they are in company, and how far away the cloth is that they have spread on the grass. */
const AT_TABLE = 1, COMPANY = 0.25, CLOTH = 1.15;
/** How high the stools are that they bring along for a game, and how far away from the middle of the board each of the two sits. */
const STOOL = 0.42, BOARD = 0.84;
/** How far from the middle of a tree somebody sits who leans against it. */
const BARK = 0.83;
/** The way the sun goes down, as x and z. */
const WEST = [-0.85, -0.53] as const;

const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const, AROUND = [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((c) => [a, c] as const));
type Flat = { x: number; z: number };

// ------------------------------------------------------------------ places

/** The cell somebody is in, and where their eyes are. */
const cell = ({ body: b }: Mob): Spot => [Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z)];
const eyes = (q: Mob) => () => ({ x: q.body.x, y: q.body.y + (q.sits ? q.high + 0.9 : 1.5) * (q.grow ? 0.6 : 1), z: q.body.z });
/** The table in front of a seat, if there is one that is high enough to eat at. */
function tableAt(d: Doer, { on }: Place): Spot | null {
  const { get } = d.g, s = seatAt(get, ...on);
  if (!s) return null;
  const [x, y, z] = s.cell, piece = ([dx, dz]: readonly [number, number]) => PIECE[get(x + dx, y, z + dz) & 255], way = s.turn === null ? SIDES.find((q) => piece(q)?.group === 'tables') : ([Math.round(Math.sin(s.turn)), Math.round(Math.cos(s.turn))] as const), key = way && piece(way)?.key;
  return way && (key === 'table' || key === 'round_table') ? [x + way[0], y, z + way[1]] : null;
}
/** Nobody sits there, and it is dry. */
const free = (d: Doer) => { const { bad } = d; return (p: Place) => d.vacant(p) && !(bad && d.open(p.on)); };
/** Somewhere to sit down: at a table, as likely as `table` says, or else close to others who eat and drink, or anywhere. */
function seat(d: Doer, { from = d.home, far = 32, table = 0, with: mate = d.doing(22, 'eat', 'drink') }: { from?: Spot; far?: number; table?: number; with?: Mob | null } = {}): Place | null {
  const fit = free(d);
  return (d.r.chance(table) ? d.find('seat', far, { from, among: 4, fit: (p) => tableAt(d, p) !== null && fit(p) }) : null) ?? (mate ? d.find('seat', 5, { from: cell(mate), among: 3, fit }) : null) ?? d.find('seat', far, { from, among: 5, fit });
}
/** The seat right beside this one from which one looks the same way. */
function next(d: Doer, { on: [x, y, z] }: Place): Place | null {
  const { get } = d.g, s = seatAt(get, x, y, z);
  if (!s || s.turn === null) return null;
  const a = Math.round(Math.cos(s.turn)), c = -Math.round(Math.sin(s.turn));
  for (const k of d.r.chance(0.5) ? [1, -1] : [-1, 1]) { const on: Spot = [x + a * k, y, z + c * k], o = seatAt(get, ...on); if (o && o.turn === s.turn && o.cell[0] === on[0] && o.cell[2] === on[2] && d.haunts.free(on, d.who) && free(d)({ on })) return { on }; }
  return null;
}
/** What one likes to sit on. */
const SOFT = new Set<number>([B.TURF, B.MOSS, B.LITTER, B.SAND, B.REDSAND]);
/** Until when somebody knows that there is no such patch of ground around their home. */
const none = new WeakMap<Doer, number>(), bald = (d: Doer) => (none.get(d) ?? 0) > d.g.tick;
/** How many metres somebody who sits there can see in a direction before a hedge or a house is in the way, up to 24. */
function sight(d: Doer, [x, y, z]: Spot, [a, c]: readonly [number, number]): number {
  const { get } = d.g;
  let k = 1;
  while (k < 24 && [0, 1, 2].every((h) => !B.SOLID[get(Math.floor(x + 0.5 + a * k), y + h, Math.floor(z + 0.5 + c * k)) & 255])) k++;
  return k;
}
/** A patch of grass under the open sky, three cells wide both ways, with nothing on it that is in the way. `firm`: any other ground will do as well. `worst` tells of two such places which one is worse: the one with the longer grass if nothing else is asked for. */
function lawn(d: Doer, from: Spot, far: number, { firm = false, worst = ([x, , z]) => lush(x + 0.5, z + 0.5) }: { firm?: boolean; worst?: (at: Spot) => number } = {}): Spot | null {
  const { r, g } = d, bare = (x: number, y: number, z: number) => !(g.get(x, y, z) & 255) && !(g.get(x, y + 1, z) & 255) && (firm ? d.stands(x, y, z) : SOFT.has(g.get(x, y - 1, z) & 255)), cells = ([x, y, z]: Spot) => AROUND.map(([a, c]): Spot => [x + a, y, z + c]);
  let best = Infinity, out: Spot | null = null;
  for (let i = 0; i < 90; i++) {
    const x = from[0] + r.int(-far, far), z = from[2] + r.int(-far, far), y = [0, 1, -1, 2, -2, 3, -3].map((h) => from[1] + h).find((h) => bare(x, h, z));
    if (y === undefined || (firm && i < 50 && (g.get(x, y - 1, z) & 255) === B.PATH) || !d.open([x, y, z]) || !cells([x, y, z]).every((at) => bare(...at) && d.haunts.free(at, d.who))) continue;
    const bad = worst([x, y, z]);
    if (bad < best) { best = bad; out = [x, y, z]; }
  }
  if (out) for (const at of cells(out)) d.claim(at); else if (!firm) none.set(d, g.tick + 9000);
  return out;
}
/** The foot of a tree with room to sit down and lean against it: the cell, the spot in there, and the way one looks. */
function shade(d: Doer, far = 40): { at: Spot; x: number; z: number; yaw: number } | null {
  const { r, g } = d, room = ([x, y, z]: Spot) => SIDES.filter(([a, c]) => d.stands(x + a, y, z + c) && !(g.get(x + a, y, z + c) & 255)), p = d.find('trunk', far, { among: 5, fit: (q) => room(q.on).length > 0 });
  if (!p) return null;
  const [x, y, z] = p.on, [a, c] = r.pick(room(p.on));
  return { at: [x + a, y, z + c], x: x + 0.5 + a * BARK, z: z + 0.5 + c * BARK, yaw: Math.atan2(a, c) };
}
/** Somewhere to stand in front of somebody, or beside them. */
function before(d: Doer, q: Mob): Spot | null {
  const { body: b, yaw } = q, y = Math.floor(b.y + 0.1);
  for (const [turn, far] of [[0.45, 1.6], [-0.45, 1.6], [0, 1.7], [1.0, 1.5], [-1.0, 1.5], [1.8, 1.4], [-1.8, 1.4]] as const) {
    const at: Spot = [Math.floor(b.x + Math.sin(yaw + turn) * far), y, Math.floor(b.z + Math.cos(yaw + turn) * far)];
    if (d.stands(...at) && !d.g.mobs.list.some((o) => o !== d.m && o.kind === d.m.kind && Math.floor(o.body.x) === at[0] && Math.floor(o.body.z) === at[2]) && d.claim(at)) return at;
  }
  return null;
}

// ------------------------------------------------------------------ with others

/** Those close by who are at one of these things as well. */
const fellows = (d: Doer, far: number, ...acts: Act[]): Mob[] => d.g.mobs.list.filter((q) => q !== d.m && !q.dead && !q.lost && q.kind === d.m.kind && acts.includes(q.act) && d.m.near(q.body) < far);
/** Asks somebody to come along. What they do there ends by itself, or as soon as the party is over. */
function invite(d: Doer, q: Mob, part: (o: Doer) => Steps): Party { const p: Party = { over: false }; d.ask(q, p, part); return p; }
/** Rain drives everybody home. */
const soaked = (d: Doer) => () => d.g.tick % 16 === 0 && d.wet;

/** Sits down on the ground, or on a stool of their own. What they do there begins on the way down, so that everything that belongs to it is in its place by then. */
function* settle(d: Doer, yaw: number, high: number, what: Act, thing: string | null, far = 0): Steps {
  const steps = d.down(yaw, high);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return;
    if (d.now !== what && (d.who.perch?.on ?? 0) > 0.25) { d.take(thing, what); d.far = far; }
    yield value;
  }
}
/** Goes to a cell and from there to an exact spot in it. */
function* spot(d: Doer, { x, z }: Flat, y: number): Steps<boolean> { return (yield* d.go([Math.floor(x), y, Math.floor(z)], 0.35)) && (yield* d.close(x, z)); }

/** With a mug in the hand: they drink, look at whoever says something, and say something themselves when nobody else does. */
function* rounds(d: Doer, ticks: number, { far = COMPANY, to, until }: { far?: number; to?: Flat; until?: () => boolean } = {}): Steps {
  const { r } = d;
  let said = false;
  for (let left = ticks; left > 0 && !until?.();) {
    const all = fellows(d, 6, 'drink', 'eat'), who = all.find((q) => q.begs), q = who ?? (all.length ? r.pick(all) : null), says: boolean = !who && !!q && !said && r.chance(0.6), n = says ? r.int(70, 150) : r.int(40, 110);
    if (says && r.chance(0.4)) d.say();
    yield* d.act('drink', n, { with: null, far, to, watch: q ? eyes(q) : undefined, talks: says, until });
    said = says;
    left -= n;
  }
}
/** What there is to eat. Nothing beats a bowl of stew. */
const FOOD = ['bread', 'apple', 'cookie', 'pumpkin_pie', 'carrot', 'stew', 'stew', 'hare_stew'] as const;
/** They eat that where they are, and have something to drink with it. */
function* meal(d: Doer, what: string, bites: number, table: boolean): Steps {
  const { r } = d, far = table ? AT_TABLE : 0;
  for (let i = r.chance(0.4) ? 2 : 1; i > 0; i--) {
    const others = fellows(d, 6, 'eat', 'drink');
    yield* d.act('eat', BITE * bites, { with: what, far, watch: others.length ? eyes(r.pick(others)) : undefined });
    d.take(null);
    if (fellows(d, 6, 'eat', 'drink').length) yield* rounds(d, DRAUGHT * r.int(2, 4), { far: far + COMPANY }); else yield* d.act('drink', DRAUGHT * r.int(1, 2), { with: null, far });
  }
}
/** Gets something to eat and sits down with it, close to somebody else if they have been asked. Without a seat they eat on their feet. */
function* dine(d: Doer, what: string, bites: number, host: Mob | null = null, far = 32): Steps {
  const { r } = d, from = r.chance(0.5) ? d.find('store', 20) : null;
  if (from && (yield* d.to(from))) yield* d.act('stoop', STOOP, { to: from.on, with: null });
  d.take(what);
  const p = seat(d, host ? { from: cell(host), far: 8, table: 0.5, with: host } : { far, table: 0.65 });
  if (!p) { yield* d.act('eat', BITE * bites, { with: what }); return; }
  if (!(yield* d.sit(p))) return;
  if (!host) for (let i = r.int(0, 2); i > 0; i--) { const q = d.pal(26); if (q) invite(d, q, (o) => dine(o, o.r.pick(FOOD), o.r.int(3, 7), d.m)); } // it tastes better with others
  yield* meal(d, what, bites, tableAt(d, p) !== null);
  if (r.chance(0.3)) yield* d.act(r.chance(0.5) ? 'think' : 'doze', r.int(200, 500));
  yield* d.up();
}

/** Meets others for a drink, at a table, on the benches, or standing together with a mug in the hand. */
function* drinking(d: Doer, ticks: number, host: Mob | null = null): Steps {
  const { r } = d, mate = host ?? d.doing(24, 'drink'), stands = mate && !d.bad && r.chance(0.35) ? before(d, mate) : null;
  if (stands) { if (yield* d.go(stands, 0.35)) yield* rounds(d, ticks, { to: mate!.body, until: () => mate!.act !== 'drink' && mate!.act !== 'eat' }); } else {
    const p = seat(d, { from: d.here, far: 28, table: 0.4, with: mate });
    if (!p || !(yield* d.sit(p))) return;
    if (!mate) for (let i = r.int(1, 3); i > 0; i--) { const q = d.pal(28); if (q) invite(d, q, (o) => drinking(o, ticks, d.m)); }
    yield* rounds(d, ticks, { far: COMPANY + (tableAt(d, p) ? AT_TABLE : 0) });
    yield* d.up();
  }
  const q = d.doing(6, 'drink', 'eat');
  if (q) { d.say(); yield* d.act('wave', r.int(40, 60), { with: null, to: q.body, watch: eyes(q) }); }
}

/** What two people on a bench have in common: whose turn it is to talk, and until when. Every now and then both of them laugh. */
interface Chat { who: 0 | 1 | 2; until: number; there: number }
function* chatting(d: Doer, p: Place, q: Mob, talk: Chat, i: 0 | 1, ticks: number): Steps {
  const { r, g } = d, watch = eyes(q);
  if (!(yield* d.sit(p))) return;
  talk.there++;
  yield* d.wait(900, { watch, until: () => talk.there > 1 });
  if (talk.there < 2) return;
  for (const end = g.tick + ticks; g.tick < end;) {
    if (g.tick >= talk.until) { const was = talk.who; talk.who = was < 2 && r.chance(0.22) ? 2 : was === 2 ? i : ((1 - was) as 0 | 1); talk.until = g.tick + (talk.who === 2 ? r.int(45, 70) : r.int(70, 190)); if (talk.who === i && r.chance(0.5)) d.say(); }
    const { who, until } = talk, over = () => talk.until !== until, n = Math.max(1, until - g.tick);
    if (who === 2) yield* d.act('laugh', n, { watch, until: over }); else if (who === i) yield* d.wait(n, { watch, talks: true, until: over }); else yield* d.act('listen', n, { watch, until: over });
  }
  yield* d.up();
  yield* d.act('wave', r.int(36, 56), { to: q.body, watch });
}
/** Two of them sit next to each other on a bench and have a lot to tell. */
function* bench(d: Doer, from: Spot): Steps {
  const { r, g } = d, p = d.find('seat', 32, { from, among: 8, fit: (o) => free(d)(o) && next(d, o) !== null }), beside = p && next(d, p), q = beside && d.pal(28);
  if (!q) return;
  const talk: Chat = { who: 0, until: g.tick, there: 0 }, ticks = r.int(900, 1900), party = invite(d, q, (o) => (o.claim(beside.on) ? chatting(o, beside, d.m, talk, 1, ticks) : o.wait(0)));
  try { yield* chatting(d, p, q, talk, 0, ticks); } finally { party.over = true; }
}

// ------------------------------------------------------------------ on the grass

/** Two to four of them around a cloth: whoever has asked the others spreads it, and packs it up again. */
function* picnic(d: Doer): Steps {
  const { r } = d, at = lawn(d, d.home, 20);
  if (!at) return;
  const [x, y, z] = at, mid: Flat = { x: x + 0.5, z: z + 0.5 }, cloth = { spread: false }, turn = r.int(0, 3), guests: Party[] = [], ticks = r.int(1300, 2000), look = () => ({ x: mid.x, y: y + 0.2, z: mid.z });
  /** Where each of them sits, and what they do there until the food is gone. */
  const side = (i: number): Flat & { yaw: number } => { const [a, c] = SIDES[(turn + i) & 3]!; return { x: mid.x + a * CLOTH, z: mid.z + c * CLOTH, yaw: Math.atan2(-a, -c) }; };
  const feast = function* (o: Doer, left: number, far: number): Steps {
    for (const until = soaked(o); left > 0 && !o.wet;) {
      const what = o.r.pick(['bread', 'apple', 'pumpkin_pie', 'carrot', 'cookie'] as const), n = BITE * o.r.int(3, 6), others = fellows(o, 4, 'eat', 'drink', 'lounge'), rest = o.r.int(200, 420);
      yield* o.act('eat', n, { with: what, far, watch: others.length ? eyes(o.r.pick(others)) : undefined, until });
      if (o.r.chance(0.3)) yield* o.act('lounge', rest, { with: null, far, until }); else yield* rounds(o, rest, { far, until });
      left -= n + rest;
    }
  };
  try {
    for (let i = r.int(1, 3); i > 0; i--) {
      const kid = i === 1 && guests.length && r.chance(0.6), q = kid ? d.other(24, (m, o) => m.grow > 0 && o.who.idles) : d.pal(28), place = side(guests.length ? [1, 3][guests.length - 1]! : 2);
      if (!q) continue;
      guests.push(invite(d, q, function* (o) {
        if (!(yield* spot(o, place, y))) return;
        yield* o.wait(1400, { to: mid, until: () => cloth.spread });
        if (!cloth.spread) return;
        yield* o.wait(o.r.int(10, 50), { to: mid, watch: look });
        yield* settle(o, place.yaw, 0, 'eat', 'bread', COMPANY);
        yield* feast(o, ticks + 2000, COMPANY);
      }));
    }
    if (!guests.length) return;
    d.take('apple', 'basket');
    const here = side(0);
    if (!(yield* d.go([Math.floor(here.x), y, Math.floor(here.z)], 0.35))) return;
    yield* d.wait(60, { to: mid, watch: look });
    d.take('bread', 'eat'); d.far = CLOTH; // what was in the basket lies there as soon as they have bent down
    yield* d.close(here.x, here.z);
    yield* d.act('stoop', STOOP / 2, { to: mid, with: null });
    cloth.spread = true;
    yield* d.down(here.yaw);
    yield* feast(d, ticks, CLOTH);
    d.take(null);
    yield* d.up();
    yield* d.act('stoop', STOOP, { to: mid });
  } finally { for (const p of guests) p.over = true; }
  d.take('bread', 'basket');
  const home = d.find('store', 30);
  if (home && (yield* d.to(home))) yield* d.act('stoop', STOOP, { to: home.on, with: null });
}

/** In the grass with the eyes on the sky, alone or side by side with somebody else. */
function* clouds(d: Doer): Steps {
  const { r } = d, at = lawn(d, d.home, 20);
  if (!at) return;
  const [x, y, z] = at, yaw = r.range(-Math.PI, Math.PI), q = r.chance(0.55) ? d.pal(24) : null, k = q ? 0.58 : 0, ticks = r.int(800, 1900), place = (s: number): Flat => ({ x: x + 0.5 + Math.cos(yaw) * s, z: z + 0.5 - Math.sin(yaw) * s });
  const lie = function* (o: Doer, s: number): Steps {
    if (!(yield* spot(o, place(s), y))) return;
    yield* settle(o, yaw, 0, 'lounge', null);
    for (let left = ticks, until = soaked(o); left > 0 && !o.wet;) { const n = o.r.int(90, 260); yield* o.act('lounge', n, { with: null, talks: !!q && o.r.chance(0.3), until }); left -= n; }
    yield* o.up();
    yield* o.act('stretch', o.r.int(50, 80));
  };
  const party = q && invite(d, q, (o) => lie(o, -k));
  try { yield* lie(d, k); } finally { if (party) party.over = true; }
}

// ------------------------------------------------------------------ a game, and a picture

/** Looks at what somebody else is doing, and knows better. */
function* looksOn(d: Doer, at: Spot, what: { x: number; y: number; z: number }, over: () => boolean): Steps {
  const { r } = d, watch = () => what;
  if (!(yield* d.go(at, 0.35))) return;
  for (let left = r.int(500, 1100); left > 0 && !over();) {
    const n = r.int(70, 200), w = r.next();
    if (w < 0.35) yield* d.act('think', n, { to: what, watch, until: over }); else yield* d.wait(n, { to: what, watch, talks: w > 0.72, until: over });
    left -= n;
  }
}
/** Two of them play draughts. One of them carries a crate there, on which the board lies, and each has a stool. */
function* match(d: Doer, from: Spot): Steps {
  const { r } = d, q = d.pal(28), at = q && lawn(d, from, 14, { firm: true });
  if (!q || !at) return;
  const [x, y, z] = at, [a, c] = r.pick(SIDES), mid = { x: x + 0.5, y: y + 0.65, z: z + 0.5 }, set = { up: false, over: false }, over = () => set.over;
  /** Sits down on one side of it, with the board in front of them if it is theirs. */
  const sits = function* (o: Doer, k: number): Steps { yield* o.close(mid.x + a * BOARD * k, mid.z + c * BOARD * k); yield* settle(o, Math.atan2(-a * k, -c * k), STOOL, 'game', null, k > 0 ? 1 : 0); };
  const other = invite(d, q, function* (o) {
    if (!(yield* o.go([x - a, y, z - c], 0.35))) return;
    yield* o.wait(1400, { to: mid, until: () => set.up });
    if (!set.up) return;
    yield* sits(o, -1);
    yield* o.act('game', 3600, { with: null, until: over });
    yield* o.up();
    yield* o.act('wave', 40, { to: d.m.body, watch: eyes(d.m) });
  }), gone = soaked(d);
  let third: Party | null = null;
  try {
    d.take(null, 'crate');
    if (!(yield* d.go([x + a, y, z + c], 0.35))) return;
    yield* d.wait(900, { to: q.body, until: () => other.over || d.m.near(q.body) < 2.9 });
    d.take(null);
    if (other.over) return;
    yield* d.act('stoop', STOOP / 2, { to: mid });
    set.up = true;
    yield* sits(d, 1);
    const o = r.chance(0.5) ? d.pal(24) : null, side = r.chance(0.5) ? 1 : -1;
    if (o) third = invite(d, o, (w) => looksOn(w, [x + c * side, y, z + a * side], mid, over));
    yield* d.act('game', r.int(1500, 2500), { with: null, far: 1, until: () => other.over || gone() });
    set.over = true;
    yield* d.up();
    yield* d.act('stoop', STOOP / 2, { to: mid });
    d.take(null, 'crate');
    const home = d.find('store', 30);
    if (home && (yield* d.to(home))) { d.take(null); yield* d.act('stoop', STOOP, { to: home.on }); }
  } finally { set.over = true; if (!set.up) other.over = true; if (third) third.over = true; }
}

/** What hangs on a wall one day when somebody has finished one of the pictures they know how to paint, see props/rest.ts. */
const FRAMED = ['picture_5', 'picture_12', 'picture_2'] as const;
/** Puts up an easel where there is something to be seen, paints, shows it to somebody, and carries it home. */
function* easel(d: Doer): Steps {
  const { r, m } = d, wide = (p: Spot) => SIDES.map((way) => ({ way, far: sight(d, p, way) })).sort((p, q) => q.far - p.far)[0]!, at = lawn(d, d.home, 24, { firm: true, worst: (p) => -wide(p).far });
  if (!at) return;
  const [a, c] = wide(at).way, to: Spot = [at[0] + a, at[1], at[2] + c], canvas = { x: at[0] + 0.5 + a * 0.75, y: at[1] + 1.1, z: at[2] + 0.5 + c * 0.75 }, until = soaked(d);
  let guest: Party | null = null;
  d.take('paintbrush');
  if (!(yield* d.go(at, 0.2)) || !(yield* d.close(at[0] + 0.5, at[2] + 0.5))) return;
  yield* d.act('peer', r.int(50, 80), { to, with: null });
  d.take(null);
  yield* d.act('stoop', STOOP / 2, { to });
  try {
    yield* d.act('paint', COLOUR * 7, { to, until });
    const q = r.chance(0.6) ? d.pal(26) : null, side = r.chance(0.5) ? 1 : -1;
    if (q) guest = invite(d, q, (o) => looksOn(o, [at[0] - a + c * side, at[1], at[2] - c + a * side], canvas, () => m.act !== 'paint'));
    yield* d.act('paint', COLOUR * r.int(11, 14), { to, until });
  } finally { if (guest) guest.over = true; }
  if (d.wet) return;
  d.take(FRAMED[Math.floor(dice(5, m.seed) * FRAMED.length)]!);
  const q = d.pal(24);
  if (q && (yield* d.meet(q, 1.9))) {
    const party = invite(d, q, function* (o) { const watch = eyes(m); yield* o.act('think', 90, { to: m.body, watch }); yield* o.act('clap', o.r.int(50, 80), { to: m.body, watch }); });
    d.say();
    try { yield* d.wait(r.int(110, 170), { to: q.body, watch: eyes(q), talks: true }); } finally { party.over = true; }
  }
  const home = d.find('store', 30);
  if (home && (yield* d.to(home))) yield* d.act('stoop', STOOP, { to: home.on, with: null });
}

// ------------------------------------------------------------------ alone

/** Nods off under a tree or on a bench. */
function* nap(d: Doer): Steps {
  const { r } = d, tree = r.chance(0.55) ? shade(d) : null, p = tree ? null : d.find('seat', 32, { fit: free(d) });
  if (!tree && !p) return;
  yield* d.act('stretch', r.int(50, 70));
  if (tree) { if (!(yield* d.go(tree.at, 0.35)) || !(yield* d.close(tree.x, tree.z))) return; yield* settle(d, tree.yaw, 0, 'doze', null); } else if (!(yield* d.sit(p!))) return;
  yield* d.act('doze', r.int(700, 1700), { with: null, until: soaked(d) });
  yield* d.up();
  yield* d.act('stretch', r.int(60, 90));
}
/** Sits down on a bench with something to think about, and every now and then something comes of it. */
function* musing(d: Doer): Steps {
  const { r } = d, p = d.find('seat', 32, { fit: free(d) });
  if (!p) return;
  if (r.chance(0.4)) { yield* d.go(d.beside(p.on) ?? d.here, 5); yield* d.act('think', r.int(140, 240)); }
  if (!(yield* d.sit(p))) return;
  for (let i = r.int(2, 3); i > 0; i--) { yield* d.act('think', r.int(300, 600)); yield* d.wait(r.int(50, 130)); }
  yield* d.up();
}
/** Gets on with a scarf. Those who knit like to sit together, and they can talk while they do. */
function* knitting(d: Doer): Steps {
  const { r } = d, mate = d.doing(24, 'knit'), p = seat(d, { with: mate });
  if (!p || !(yield* d.sit(p))) return;
  if (!mate && r.chance(0.5)) { const q = d.pal(20), beside = q && next(d, p); if (beside) invite(d, q, function* (o) { if (o.claim(beside.on) && (yield* o.sit(beside))) { yield* o.act('knit', STITCHES * o.r.int(3, 5), { with: null, watch: eyes(d.m) }); yield* o.up(); } }); }
  for (let left = STITCHES * r.int(3, 6); left > 0;) { const n = r.int(90, 260), all = fellows(d, 4, 'knit', 'eat', 'drink', 'think'), q = all.length ? r.pick(all) : null; yield* d.act('knit', n, { with: null, watch: q ? eyes(q) : undefined, talks: !!q && !q.begs && r.chance(0.4) }); left -= n; }
  yield* d.up();
  yield* d.act('stretch', r.int(40, 70));
}
/** The sun goes down, and that is worth a look from where nothing is in the way. */
function* sunset(d: Doer): Steps {
  const { r } = d, at = lawn(d, d.home, 28, { worst: (p) => -sight(d, p, WEST) });
  if (!at || sight(d, at, WEST) < 9) { yield* drinking(d, r.int(600, 1200)); return; } // not from here
  const [x, y, z] = at, yaw = Math.atan2(WEST[0], WEST[1]), q = r.chance(0.7) ? d.pal(28) : null, k = q ? 0.48 : 0, ticks = r.int(900, 1700);
  const look = function* (o: Doer, s: number): Steps {
    if (!(yield* spot(o, { x: x + 0.5 + Math.cos(yaw) * s, z: z + 0.5 - Math.sin(yaw) * s }, y))) return;
    const sun = () => ({ x: o.m.body.x + WEST[0] * 30, y: o.m.body.y + 5, z: o.m.body.z + WEST[1] * 30 }), until = soaked(o);
    yield* settle(o, yaw, 0, 'drink', null, q ? COMPANY : 0);
    for (let left = ticks; left > 0 && !o.wet;) { const n = o.r.int(160, 420), w = o.r.next(); if (w < 0.55) yield* o.act('drink', n, { with: null, far: q ? COMPANY : 0, watch: w < 0.35 || !q ? sun : eyes(o === d ? q : d.m), talks: !!q && w < 0.16, until }); else yield* o.act(w < 0.88 ? 'lounge' : 'think', n, { with: null, far: COMPANY, watch: sun, until }); left -= n; }
    yield* o.up();
  };
  const party = q && invite(d, q, (o) => look(o, -k));
  try { yield* look(d, k); } finally { if (party) party.over = true; }
}

// ------------------------------------------------------------------ when they feel like it

const noon = (d: Doer) => d.clock > 5000 && d.clock < 7200;
export const REST: readonly Errand[] = [
  { name: 'lunch', on: 'day', wet: true, rest: 7000, urge: (d) => (noon(d) ? (d.has('seat', 32) ? 30 : 8) : 0), *run(d) { yield* dine(d, d.r.pick(FOOD), d.r.int(3, 7)); } },
  {
    name: 'rest_breakfast', on: 'day', wet: true, rest: 9000, urge: (d) => (d.clock < 2000 ? 5 : 0),
    *run(d) { const { r } = d; yield* d.act('stretch', r.int(50, 80)); yield* dine(d, r.pick(['bread', 'apple', 'stew', 'cookie'] as const), r.int(3, 5), null, 16); },
  },
  { name: 'picnic', on: 'day', rest: 7000, urge: (d) => (bald(d) || !d.pal(28) ? 0 : d.clock > 3500 && d.clock < 8500 ? 1.1 : 0.4), run: picnic },
  { name: 'nap', on: 'day', rest: 6000, urge: (d) => (d.has('seat', 32) || d.has('trunk', 40) ? (d.clock > 6200 ? 1.2 : 0.25) : 0), run: nap },
  { name: 'knitting', on: 'day', wet: true, rest: 5000, urge: (d) => (d.has('seat', 32) ? (d.job === 'weaver' ? 1.6 : 0.5) : 0), run: knitting },
  { name: 'draughts', on: 'day', rest: 5000, urge: (d) => (d.pal(28) ? 0.9 : 0), *run(d) { yield* match(d, d.home); } },
  { name: 'clouds', on: 'day', rest: 5000, urge: (d) => (bald(d) ? 0 : 0.7), run: clouds },
  { name: 'musing', on: 'day', wet: true, rest: 3600, urge: (d) => (d.has('seat', 32) ? 0.5 : 0), run: musing },
  { name: 'easel', on: 'day', rest: 9000, urge: () => 0.4, run: easel },
  { name: 'bench_chat', on: 'day', rest: 3600, urge: (d) => (d.has('seat', 32) && d.pal(28) ? 1 : 0), *run(d) { yield* bench(d, d.home); } },
  { name: 'tavern', on: 'dusk', wet: true, rest: 3000, urge: (d) => (d.has('seat', 40) ? 3 : 0), *run(d) { yield* drinking(d, d.r.int(900, 2000)); } },
  { name: 'rest_sunset', on: 'dusk', rest: 6000, urge: (d) => (bald(d) ? 0 : 1), run: sunset },
  { name: 'rest_bell_drink', on: 'bell', wet: true, rest: 1500, urge: (d) => (d.has('seat', 56) ? 2 : 0), *run(d) { yield* drinking(d, d.r.int(700, 1500)); } },
  { name: 'rest_bell_draughts', on: 'bell', rest: 4000, urge: (d) => (d.pal(28) ? 0.8 : 0), *run(d) { yield* match(d, d.here); } },
  { name: 'rest_bell_chat', on: 'bell', rest: 2400, urge: (d) => (d.has('seat', 56) && d.pal(28) ? 0.8 : 0), *run(d) { yield* bench(d, d.here); } },
  {
    name: 'rest_snack', on: 'child', rest: 3600, urge: (d) => (noon(d) ? 6 : 0.5),
    *run(d) { // out of the pocket, and there is a friend who would like some as well
      const { r } = d, at = lawn(d, d.home, 10, { firm: true });
      if (!at) return;
      const mid: Flat = { x: at[0] + 0.5, z: at[2] + 0.5 }, q = r.chance(0.6) ? d.pal(20) : null, [a, c] = r.pick(SIDES);
      const eats = function* (o: Doer, k: number): Steps {
        const what = o.r.pick(['cookie', 'apple', 'cookie', 'pumpkin_pie'] as const);
        o.take(what);
        if (!(yield* spot(o, { x: mid.x + a * 0.6 * k, z: mid.z + c * 0.6 * k }, at[1]))) return;
        yield* settle(o, Math.atan2(-a * k, -c * k), 0, 'eat', what);
        yield* o.act('eat', BITE * o.r.int(4, 9), { with: what, watch: q ? eyes(o === d ? q : d.m) : undefined, until: soaked(o) });
        yield* o.up();
      }, party = q && invite(d, q, (o) => eats(o, -1));
      try { yield* eats(d, 1); } finally { if (party) party.over = true; }
    },
  },
  { name: 'rest_daydream', on: 'child', rest: 3600, urge: (d) => (bald(d) ? 0 : 0.6), run: clouds },
];
