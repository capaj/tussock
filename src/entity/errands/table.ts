import { FACING } from '../../game/places.ts';
import { solidBoxes } from '../../game/physics.ts';
import * as B from '../../world/blocks.ts';
import { PIECE, type PieceKey } from '../../world/furniture.ts';
import type { Act } from '../acts.ts';
import type { Actor, Doer, Doing, Errand, Steps } from '../errands.ts';
import type { Mob } from '../mobs.ts';
import type { Spot } from '../wit.ts';

/**
 * Whatever is done at a table, at a hearth, or in the lap. The soup is never eaten up and no bale gets any holes: paper, dough, pots and arrows are only
 * there for as long as somebody has their hands on them.
 */

/** Ticks that one round of each of these takes, see bodies/clips/table.ts, and how long it takes to bend down once. */
const WRITE = 230, READ = 180, STIR = 132, POUND = 132, SWIRL = 160, CLEAVE = 220, KNEAD = 168, WHITTLE = 140, AIM = 112, STOOP = 34, PLUCK = 58;
/** How high above their feet the middle of a book on a lectern is, and the foot of a pot on the hearth of a fireplace. */
const BOOK = 0.88, HEARTH = 0.0627;
/** How far they go for it. */
const FAR = 36;

// ------------------------------------------------------------------ in front of something

/** What may stand on a table without being in the way of somebody who writes at its edge, and what even dough has room beside. */
const SLIM: readonly PieceKey[] = ['plate', 'candles', 'vase', 'globe', 'fruit_bowl', 'book_stack'], FLAT: readonly PieceKey[] = ['plate'];
/** How high the top of something is, in metres, or 0 when nobody can work on it: it is too low or too high, or there is no room, except in front of some of these. */
function top(d: Doer, [x, y, z]: Spot, past: readonly PieceKey[] = []): number {
  const { get } = d.g, v = get(x, y, z), id = v & 255, over = get(x, y + 1, z) & 255, what = B.stationOf(v), flat = what ? what === 'workbench' || what === 'fletching_table' || what === 'smithing_table' : id === B.SMOKER || PIECE[id]?.group === 'tables' || PIECE[id]?.group === 'kitchen';
  if (!flat || (over && !past.includes(PIECE[over]?.key as PieceKey))) return 0;
  const h = solidBoxes(get, x, y, z, v).reduce((m, b) => Math.max(m, b[4]), 0);
  return h > 0.7 && h < 1.06 ? h : 0;
}
/** The cell in front of something that looks a certain way, and the closest one beside something else, on the same floor. */
const front = (d: Doer, [x, y, z]: Spot): Spot | null => { const [dx, dz] = FACING[(d.g.get(x, y, z) >> 8) & 3]!, at: Spot = [x + dx, y, z + dz]; return d.stands(...at) ? at : null; };
const side = (d: Doer, on: Spot) => d.beside(on, (q) => q[1] === on[1]);
/** Goes right up to something, until its middle is that far ahead of them. */
function* near(d: Doer, on: Spot, at: Spot | null, gap = 1): Steps<boolean> {
  if (!at || !(yield* d.go(at, 0.35))) { d.shun(on); return false; }
  return yield* d.close(on[0] + 0.5 + (at[0] - on[0]) * gap, on[2] + 0.5 + (at[2] - on[2]) * gap);
}
/** Does something on a top that high, or with something that far away. It stays like that until they have put everything away, or the pot would jump from the stove into their arms. */
function* work(d: Doer, a: Act, ticks: number, far: number, o: Doing): Steps { d.far = far; yield* d.act(a, ticks, { ...o, far }); }
function* done(d: Doer): Steps { yield* d.wait(12); d.far = 0; }
/** A direction in which they have that many free cells in front of them, as the last one of these. */
function away(d: Doer, n = 2): Spot | null {
  const { r, g } = d, [x, y, z] = d.here, free = (X: number, Z: number) => !B.SOLID[g.get(X, y, Z) & 255] && !B.SOLID[g.get(X, y + 1, Z) & 255], l = FACING.filter(([dx, dz]) => { for (let k = 1; k <= n; k++) if (!free(x + dx * k, z + dz * k)) return false; return true; });
  if (!l.length) return null;
  const [dx, dz] = r.pick(l);
  return [x + dx * n, y, z + dz * n];
}

/** Scribes write in the large book on a lectern and look things up in it, or fill sheet after sheet on a workbench, or take a book from the shelf. */
export function* writing(d: Doer, on: Spot, v: number): Steps {
  const { r } = d, what = B.stationOf(v), at = what === 'lectern' ? front(d, on) : null, h = what ? top(d, on) : 0;
  if (at && d.claim(at) && (yield* near(d, on, at, 0.82))) {
    if (r.chance(0.35)) yield* work(d, 'read', READ * r.int(1, 2), BOOK, { with: 'book', to: on });
    yield* work(d, 'write', WRITE * r.int(1, 2), BOOK, { with: 'book', to: on });
    yield* done(d);
    if (r.chance(0.3)) yield* d.act('think', r.int(50, 90), { with: null });
  } else if (h && r.chance(0.75) && (yield* near(d, on, side(d, on)))) {
    yield* work(d, 'write', WRITE * r.int(1, 3), h, { with: null, to: on });
    yield* done(d);
  } else if ((v & 255) === B.BOOKSHELF) { // with their back to the shelf, or the book would not fit in between
    yield* d.wait(r.int(25, 50), { to: on });
    yield* d.act('read', READ * r.int(1, 2), { with: 'book', to: on, turn: r.pick([2.2, -2.2, 3.1]) });
    yield* d.wait(20, { to: on });
  } else yield* d.act(r.chance(0.6) ? 'write' : 'read', WRITE * r.int(1, 2), { with: 'book', to: away(d) ?? on });
}
/** Healers pick what grows there, and pound it, let it go round in a flask and write down what came of it. */
export function* healing(d: Doer, on: Spot, v: number): Steps {
  const { r } = d, id = v & 255;
  if (id === B.FLOWER || id === B.FERN || id === B.MUSHROOM || id === B.BERRYBUSH) {
    yield* d.act('forage', PLUCK * r.int(2, 4), { with: id === B.MUSHROOM ? 'mushroom' : id === B.BERRYBUSH ? 'berries' : id === B.FLOWER ? 'flower_4' : 'fern', to: on });
    if (r.chance(0.5)) yield* d.act('pound', POUND * r.int(1, 2), { with: null, to: on });
    return;
  }
  const luck = r.next();
  if (luck < 0.45) yield* d.act('swirl', SWIRL * r.int(1, 3), { with: 'vial', to: on });
  else if (luck < 0.75) yield* d.act('pound', POUND * r.int(2, 3), { with: null, to: on });
  else { yield* d.act('swirl', SWIRL, { with: 'vial', to: on }); yield* d.act('write', WRITE, { with: 'book', to: on }); }
}
/** Hunters scrape the shafts of their arrows and try out their bow, without letting anything go. */
export function* fletching(d: Doer, on: Spot): Steps {
  const { r } = d, h = top(d, on), to = away(d);
  if (to && r.chance(0.35)) yield* d.act('aim', AIM * r.int(1, 3), { with: 'bow', to });
  else if (h && (yield* near(d, on, side(d, on)))) {
    yield* work(d, 'whittle', WHITTLE * r.int(1, 2) * 2, h, { with: 'arrow', to: on });
    yield* done(d);
  } else yield* d.act('whittle', WHITTLE * 2, { with: 'arrow', to: to ?? on });
}
/** Butchers chop on top of the smokehouse, on the counter of their shop, or on a block of their own if there is no room on either; and they look after the fire and after the broth. */
export function* butchery(d: Doer, on: Spot): Steps {
  const { r } = d, h = top(d, on), shop = h ? null : d.find('table', 5, { from: on, fit: (q) => top(d, q.on) > 0 && side(d, q.on) !== null }), place = h ? on : shop?.on, to = away(d), luck = r.next();
  if (luck < 0.15 && (yield* near(d, on, front(d, on)))) yield* d.act('stoke', r.int(80, 150), { with: null, to: on });
  else if (h && luck < 0.35 && (yield* near(d, on, side(d, on)))) { yield* work(d, 'stir', STIR * r.int(1, 2), h, { with: null, to: on }); yield* done(d); }
  else if (place && (yield* near(d, place, side(d, place)))) { yield* work(d, 'cleave', CLEAVE * r.int(1, 2), h || top(d, place), { with: 'iron_blade', to: place }); yield* done(d); }
  else yield* d.act('cleave', CLEAVE * r.int(1, 2), { with: 'iron_blade', to: to ?? on });
}

// ------------------------------------------------------------------ with others

/** Where somebody's face is, for whoever looks at it. */
const face = (q: Mob) => () => ({ x: q.body.x, y: q.body.y + q.body.h * 0.85, z: q.body.z });
const idle = (q: Mob) => (q.wit as unknown as Actor).idles;
/** Ticks for which the others stay until whoever has called them lets them go. */
const STAYS = 4000;
/** Free cells in a half circle around somebody who looks that way, the best first. */
function places(d: Doer, [x, y, z]: Spot, dx: number, dz: number): Spot[] {
  const all = [[2, 0], [2, 1], [2, -1], [1, 2], [1, -2], [3, 0], [3, 1], [3, -1]].map(([a, s]): Spot => [x + dx * a! + dz * s!, y, z + dz * a! - dx * s!]);
  return all.filter((at) => d.stands(...at) && d.haunts.free(at, d.who));
}
/** Comes to listen: children sit down on the ground in front of whoever it is, and all of them clap in the end. */
function* hears(o: Doer, at: Spot, who: Mob, over: () => boolean): Steps {
  const { r } = o, b = who.body, to = { x: b.x, z: b.z }, watch = face(who);
  if (yield* o.go(at, 0.3)) {
    if (o.child) yield* o.down(Math.atan2(b.x - at[0] - 0.5, b.z - at[2] - 0.5));
    while (!over()) { yield* o.act(r.chance(0.2) ? 'laugh' : 'listen', r.int(60, 160), { to, watch, until: over }); yield* o.wait(r.int(10, 50), { to, watch, until: over }); }
    yield* o.up();
    yield* o.act(o.child ? 'cheer' : 'clap', r.int(50, 90), { to, watch });
  }
  yield* o.wait(STAYS, { watch });
}
/** Sits down somewhere, under the sky as long as the weather is good: on a bench, against a tree, or where they are. */
function* settle(d: Doer): Steps {
  const p = (d.bad ? null : d.find('seat', FAR, { fit: (q) => d.open(q.on) && d.vacant(q) })) ?? d.find('seat', FAR, { fit: (q) => d.vacant(q) });
  if (p && (yield* d.sit(p))) return;
  const t = d.find('trunk', 20), at = t && d.beside(t.on);
  if (t && at && (yield* d.go(at, 0.35))) yield* d.down(Math.atan2(at[0] - t.on[0], at[2] - t.on[2])); else yield* d.down();
}

// ------------------------------------------------------------------ cooking and baking

/** Where one can cook: at a stove with nothing on it, or in front of a fireplace, where the pot stands on the hearth and they go down on a knee. */
function hearth(d: Doer): { on: Spot; at: Spot; far: number } | null {
  const stove = d.find('stove', FAR, { fit: (q) => top(d, q.on) > 0 && side(d, q.on) !== null }), before = (on: Spot) => ((d.g.get(...on) & 255) === B.CAMPFIRE ? side(d, on) : front(d, on));
  if (stove) return { on: stove.on, at: side(d, stove.on)!, far: top(d, stove.on) };
  const fire = d.find('fire', FAR, { fit: (q) => before(q.on) !== null });
  return fire && { on: fire.on, at: before(fire.on)!, far: HEARTH };
}
/** What can go into the pot. */
const LARDER = ['carrot', 'potato', 'beetroot', 'mushroom', 'raw_mutton', 'raw_poultry', 'raw_hare'];
/** Gets something from a chest, if there is one close by. */
function* fetch(d: Doer, what: string | null, how: Act = 'none'): Steps {
  const s = d.find('store', 24);
  if (s && (yield* d.to(s))) yield* d.act('stoop', STOOP, { to: s.on, with: null });
  d.take(what, how);
}
/** Cooks something, and whoever has nothing better to do comes and gets a bowl of it. */
function* meal(d: Doer): Steps {
  const { r } = d, h = hearth(d);
  if (!h) return;
  yield* fetch(d, r.pick(LARDER));
  if (!(yield* near(d, h.on, h.at))) return;
  yield* d.act('stoke', r.int(70, 110), { with: null, to: h.on });
  let ready = false;
  const party = d.party(), seat = (o: Doer) => o.find('seat', 7, { from: h.on, fit: (q) => o.vacant(q) });
  for (let i = r.int(0, 2); i > 0; i--) {
    const q = d.pal(24);
    if (q) d.ask(q, party, function* (o) {
      const p = seat(o), watch = face(d.m), at = p ? null : o.beside(h.at);
      if (p) yield* o.sit(p); else if (at) yield* o.go(at, 0.4);
      yield* o.wait(STAYS, { until: () => ready, watch });
      o.say();
      yield* o.act('eat', r.int(160, 260), { with: 'stew' });
      yield* o.wait(STAYS, { watch });
    });
  }
  yield* work(d, 'stir', STIR * r.int(5, 8), h.far, { with: null, to: h.on });
  yield* done(d);
  ready = true;
  d.say();
  d.take('stew');
  const p = seat(d);
  if (p) yield* d.sit(p);
  yield* d.act('eat', r.int(140, 240), { with: 'stew' });
  yield* d.up();
  yield* d.wait(r.int(40, 80));
}
/** Kneads dough on a table, puts it into the fire, and gives somebody the first piece of what comes out again. */
function* baking(d: Doer): Steps {
  const { r } = d, board = (past?: readonly PieceKey[]) => d.find('table', FAR, { fit: (q) => top(d, q.on, past) > 0 && side(d, q.on) !== null }), p = board() ?? board(FLAT);
  if (!p) return;
  yield* fetch(d, null, 'haul');
  if (!(yield* near(d, p.on, side(d, p.on)))) return;
  yield* d.act('stoop', STOOP, { to: p.on, with: null });
  d.drop();
  yield* work(d, 'knead', KNEAD * r.int(3, 5), top(d, p.on, FLAT), { with: null, to: p.on });
  yield* done(d);
  const h = hearth(d);
  d.take('bread');
  if (h && (yield* near(d, h.on, h.at))) {
    yield* d.act('stoop', STOOP, { to: h.on, with: null });
    d.take(null);
    yield* d.act('stoke', r.int(80, 140), { to: h.on });
    yield* d.act('warm', r.int(80, 160), { to: h.on });
    yield* d.act('stoop', STOOP, { to: h.on });
    d.take('bread');
    yield* d.act('boast', 52, { to: h.at });
  }
  const q = d.pal(26);
  if (!q || !(yield* d.meet(q, 1.5))) return;
  d.say();
  const { x, z } = d.m.body;
  d.ask(q, d.party(), function* (o) { yield* o.act('eat', r.int(140, 220), { with: 'bread', to: { x, z } }); o.say(); yield* o.wait(STAYS, { watch: face(d.m), to: { x, z } }); });
  yield* d.act('eat', r.int(160, 240), { with: 'bread', to: { x: q.body.x, z: q.body.z }, watch: face(q) });
  yield* d.act('laugh', 40, { with: null });
}

// ------------------------------------------------------------------ bows and arrows

/** A bale, the cell from which somebody can shoot at it, and how many metres in front of them its face is. */
interface Range { on: Spot; at: Spot; far: number }
function range(d: Doer, [x, y, z]: Spot): Range | null {
  const { get } = d.g, free = (X: number, Z: number) => !B.SOLID[get(X, y, Z) & 255] && !B.SOLID[get(X, y + 1, Z) & 255];
  for (const [dx, dz] of FACING) {
    if ((get(x + dx, y, z + dz) & 255) === B.WHEAT) continue;
    let n = 1;
    while (n <= 8 && free(x + dx * n, z + dz * n)) n++;
    for (const k of [7, 6, 8]) if (k < n && d.stands(x + dx * k, y, z + dz * k)) return { on: [x, y, z], at: [x + dx * k, y, z + dz * k], far: k - 0.5 };
  }
  return null;
}
/** Is anybody between them and it? */
function crossed(d: Doer, { on, at, far }: Range): boolean {
  const dx = Math.sign(on[0] - at[0]), dz = Math.sign(on[2] - at[2]), in_ = ({ body: b }: { body: Mob['body'] }) => { const x = b.x - at[0] - 0.5, z = b.z - at[2] - 0.5, a = x * dx + z * dz; return a > 0.7 && a < far + 0.8 && Math.abs(x * dz - z * dx) < 0.9 && Math.abs(b.y - at[1]) < 2; };
  return d.g.people.some(in_) || d.g.mobs.list.some((q) => q !== d.m && !q.dead && in_(q));
}
/** So many shots, with a break whenever somebody walks through. */
function* volley(d: Doer, p: Range, shots: number): Steps {
  let t = 0;
  yield* d.wait(300, { to: p.on, until: () => !crossed(d, p) });
  yield* work(d, 'aim', AIM * shots, p.far, { with: 'bow', to: p.on, until: () => t++ % AIM === 0 && crossed(d, p) });
  yield* done(d);
}
/** Shoots at a bale. Somebody who has the time shoots as well, and the two of them take turns. */
function* target(d: Doer): Steps {
  const { r } = d, hay = d.find('hay', FAR, { fit: (q) => range(d, q.on) !== null }), p = hay && range(d, hay.on);
  if (!p) return;
  const { on, at } = p, dx = Math.sign(at[0] - on[0]), dz = Math.sign(at[2] - on[2]), aside = [[0, 2], [0, -2], [1, 1], [1, -1], [1, 2], [1, -2]].map(([a, s]): Spot => [at[0] + dx * a! + dz * s!, at[1], at[2] + dz * a! - dx * s!]).filter((q) => d.stands(...q)), q = r.chance(0.6) && aside.length ? d.pal(28) : null;
  let turn = d.m;
  const take = function* (o: Doer, next: Mob | null, n: number): Steps {
    for (let i = 0; i < n; i++) {
      o.take('bow');
      if (turn === o.m) { if (!(yield* near(o, on, at))) return; } else { // steps aside and watches
        const spot = aside[0]!;
        if (yield* o.go(spot, 0.35)) while (turn !== o.m) { yield* o.wait(r.int(70, 130), { to: on, until: () => turn === o.m }); if (turn !== o.m) yield* o.act('clap', r.int(30, 50), { with: null, to: on }); }
        else yield* o.wait(900, { until: () => turn === o.m });
        i--; continue;
      }
      yield* volley(o, p, r.int(2, 4));
      if (next) turn = next; else yield* o.act('peer', r.int(40, 80), { to: on });
    }
  };
  if (q) d.ask(q, d.party(), function* (o) { yield* take(o, d.m, 2); yield* o.wait(STAYS, { to: on }); });
  d.take('bow');
  yield* take(d, q, 2);
  // looks at it from close by, and gets the arrows back
  const close = side(d, on);
  if (close && (yield* d.go(close, 0.4))) { yield* d.act('stoop', STOOP, { to: on, with: 'arrow' }); yield* d.wait(40, { to: on }); }
}

// ------------------------------------------------------------------ with something in the lap

/** Somebody small who comes to see what it is going to be. */
function child(d: Doer): Mob | null { return d.other(20, (q) => q.grow > 0 && idle(q)); }
/** The way they look while they sit, as a step from cell to cell. */
const ahead = (d: Doer): [number, number] => { const { yaw } = d.m, x = Math.sin(yaw), z = Math.cos(yaw); return Math.abs(x) > Math.abs(z) ? [Math.sign(x), 0] : [0, Math.sign(z)]; };
/** Reads to whoever wants to hear it, until the page is finished. */
function* aloud(d: Doer, who: readonly Mob[], rounds: number, thing: string): Steps {
  const [dx, dz] = ahead(d), at = places(d, d.here, dx, dz), party = d.party();
  let over = false;
  who.slice(0, at.length).forEach((q, i) => d.ask(q, party, (o) => hears(o, at[i]!, d.m, () => over)));
  yield* d.wait(60);
  for (let i = 0; i < rounds; i++) { yield* d.act('read', READ, { with: thing, talks: true }); if (d.r.chance(0.4)) yield* d.act('point', 30, { with: null }); }
  over = true;
  yield* d.wait(90);
}
/** Up to so many others around here who have a moment. */
function crowd(d: Doer, most: number, far: number, fit: (q: Mob) => boolean = () => true): Mob[] {
  return d.g.mobs.list.filter((q) => q !== d.m && q.kind === d.m.kind && !q.dead && !q.lost && d.m.near(q.body) < far && idle(q) && fit(q)).sort((a, b) => d.m.near(a.body) - d.m.near(b.body)).slice(0, most);
}
/** A chair in front of a table on which there is room for a sheet of paper, as the seat and the height of the table above the floor. */
const desk = (d: Doer, [x, y, z]: Spot): number => { const v = d.g.get(x, y, z), p = PIECE[v & 255]; if (p?.bits.facing === undefined) return 0; const [dx, dz] = FACING[(v >> 8) & 3]!; return top(d, [x + dx, y, z + dz], SLIM); };

export const TABLE: readonly Errand[] = [
  // cooks for everybody in the evening, and for a few around noon
  { name: 'cooking', on: 'dusk', wet: true, rest: 9000, urge: (d) => (d.has('fire', FAR) || d.has('stove', FAR) ? 1.6 : 0), run: meal },
  { name: 'table_noon', on: 'day', wet: true, rest: 9000, urge: (d) => (d.clock > 4600 && d.clock < 7000 && (d.has('fire', FAR) || d.has('stove', FAR)) ? 1.2 : 0), run: meal },
  { name: 'baking', on: 'day', wet: true, rest: 6000, urge: (d) => (d.has('table', FAR) ? (d.clock < 5000 ? 1.1 : 0.6) : 0), run: baking },
  {
    name: 'reading', on: 'day', wet: true, rest: 4000,
    urge: (d) => (d.has('books', FAR) ? 1 : 0.5) * (d.job === 'scribe' ? 1.5 : 1),
    *run(d) {
      const { r } = d, shelf = d.find('books', FAR), from = shelf && side(d, shelf.on);
      if (shelf && from && (yield* d.go(from, 0.4))) yield* d.wait(r.int(30, 60), { to: shelf.on });
      d.take('book');
      yield* settle(d);
      yield* d.act('read', READ * r.int(2, 4));
      if (r.chance(0.5)) { yield* d.wait(r.int(40, 90)); yield* d.act('read', READ * r.int(1, 3)); }
      if (r.chance(0.3)) yield* d.act('doze', r.int(160, 320)); else if (r.chance(0.4)) yield* d.act('think', r.int(60, 100), { with: null });
      yield* d.up();
      if (shelf && from && r.chance(0.5) && (yield* d.go(from, 0.4))) yield* d.wait(25, { to: shelf.on });
    },
  },
  { name: 'target', on: 'day', rest: 3600, urge: (d) => (d.has('hay', FAR) ? (d.job === 'hunter' ? 2.4 : 0.5) : 0), run: target },
  {
    name: 'whittling', on: 'day', rest: 4000,
    urge: (d) => (d.has('seat', FAR) ? 0.9 : 0.3) * (d.job === 'hunter' ? 1.4 : 1),
    *run(d) {
      const { r } = d, q = r.chance(0.35) ? child(d) : null;
      d.take('stick');
      yield* settle(d);
      let over = false;
      if (q) { const [dx, dz] = ahead(d), at = places(d, d.here, dx, dz)[0]; if (at) d.ask(q, d.party(), (o) => hears(o, at, d.m, () => over)); }
      yield* d.act('whittle', WHITTLE * r.int(5, 9), { with: null });
      over = true;
      if (q) yield* d.wait(80, { watch: face(q) }); else if (r.chance(0.3)) yield* d.act('flute', r.int(160, 300), { with: null }); // tries out what it has become
      yield* d.up();
    },
  },
  // a letter comes, is read, and gets an answer
  {
    name: 'table_letter', on: 'day', wet: true, rest: 9000,
    urge: (d) => (d.has('table', FAR) && d.has('seat', FAR) ? 0.5 : 0),
    *run(d) {
      const { r } = d, p = d.find('seat', FAR, { among: 20, fit: (s) => desk(d, s.on) > 0 && d.vacant(s) });
      if (!p) return;
      d.take('paper');
      yield* d.act('read', READ);
      yield* d.act(r.chance(0.5) ? 'laugh' : 'think', r.int(40, 70), { with: null });
      if (!(yield* d.sit(p))) return;
      yield* work(d, 'write', WRITE * 3, desk(d, p.on), { with: null });
      yield* done(d);
      yield* d.up();
      const q = d.pal(30);
      if (!q || !(yield* d.meet(q, 1.4))) return;
      d.say();
      const { x, z } = d.m.body;
      d.ask(q, d.party(), function* (o) { yield* o.act('read', READ, { with: 'paper', to: { x, z } }); o.say(); yield* o.act('laugh', 50, { with: null, to: { x, z }, watch: face(d.m) }); yield* o.wait(STAYS, { watch: face(d.m) }); });
      d.take(null);
      yield* d.wait(READ + 60, { to: { x: q.body.x, z: q.body.z }, watch: face(q) });
      yield* d.act('wave', 34, { to: { x: q.body.x, z: q.body.z } });
    },
  },
  // reads something to the children, who sit on the ground in front of the bench
  {
    name: 'table_story', on: 'day', rest: 6000,
    urge: (d) => (d.has('seat', FAR) && child(d) ? 0.9 : 0),
    *run(d) {
      const { r } = d, p = d.find('seat', FAR, { fit: (q) => d.open(q.on) && d.vacant(q) });
      d.take('book');
      if (!p || !(yield* d.sit(p))) return;
      const who = crowd(d, 3, 30, (q) => q.grow > 0);
      if (who.length) yield* aloud(d, who, r.int(5, 8), 'book'); else yield* d.act('read', READ * 2);
      yield* d.up();
    },
  },
  // when everybody is at the bell, the scribe tells them what there is to tell
  {
    name: 'table_news', on: 'bell', rest: 9000,
    urge: (d) => (d.job === 'scribe' ? 3 : 0),
    *run(d) {
      const y = d.yard(d.here, 5);
      d.take('paper');
      if (!y || !(yield* d.go(y.at, 0.3))) return;
      yield* d.wait(20, { to: y.to });
      const who = crowd(d, 5, 20);
      if (who.length) yield* aloud(d, who, d.r.int(3, 5), 'paper');
      yield* d.act('bow', 50, { with: null });
    },
  },
  // herbs from the meadow, a mortar on the knees, a flask, and somebody who has to drink what came of it
  {
    name: 'table_remedy', on: 'day', rest: 6000,
    urge: (d) => (d.job === 'healer' && (d.has('fern', FAR) || d.has('flower', FAR)) ? 1.6 : 0),
    *run(d) {
      const { r } = d, herb = d.find('fern', FAR) ?? d.find('flower', FAR);
      d.take('fern', 'basket');
      if (!herb || !(yield* d.to(herb))) return;
      yield* d.act('forage', PLUCK * r.int(2, 4), { to: herb.on });
      yield* settle(d);
      d.take(null);
      yield* d.act('pound', POUND * r.int(3, 4));
      yield* d.act('swirl', SWIRL * 2, { with: 'vial' });
      yield* d.up();
      d.take('potion_mend');
      const q = d.pal(30);
      if (!q || !(yield* d.meet(q, 1.4))) return;
      d.say();
      const { x, z } = d.m.body;
      d.ask(q, d.party(), function* (o) { yield* o.act('drink', 100, { with: 'potion_mend', to: { x, z } }); yield* o.act('stretch', 70, { with: null }); o.say(); yield* o.wait(STAYS, { watch: face(d.m) }); });
      d.take(null);
      yield* d.wait(190, { to: { x: q.body.x, z: q.body.z }, watch: face(q) });
    },
  },
  // looks at the pictures in a book, and somebody else looks on
  {
    name: 'table_pictures', on: 'child', rest: 4800,
    urge: () => 0.6,
    *run(d) {
      const { r } = d;
      d.take('book');
      yield* settle(d);
      const q = d.pal(16), [dx, dz] = ahead(d), at = q && places(d, d.here, dx, dz)[0];
      let over = false;
      if (q && at) d.ask(q, d.party(), (o) => hears(o, at, d.m, () => over));
      yield* d.act('read', READ * r.int(2, 4), { talks: !!q });
      over = true;
      yield* d.wait(70);
      yield* d.up();
    },
  },
];
