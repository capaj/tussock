import type { Rng } from '../../core/math.ts';
import { seatAt } from '../../game/furnish.ts';
import { unX, unZ } from '../../game/places.ts';
import type { Job } from '../../game/trades.ts';
import * as B from '../../world/blocks.ts';
import type { Act } from '../acts.ts';
import type { Doer, Doing, Errand, Party, Steps } from '../errands.ts';
import type { Mob } from '../mobs.ts';
import type { Spot } from '../wit.ts';

/** With each other: whoever plays has a crowd before long, and whoever has something to tell or to sell finds somebody who listens. */

/** Ticks that a bar of the music takes, and one round of each of these, see bodies/clips/social.ts. */
const BAR = 41.6, WAVE = 48, BOW = 58, POINT = 72, LAUGH = 68, CRY = 74, ROW = 77, CHEER = 29, PRAYER = 180;
/** What bending down to something takes, see bodies/clips/woods.ts. */
const STOOP = 34;
/** They meet at the bell until about then, and early enough for that something larger has to begin. */
const ENDS = 10900, BEGINS = 10350;
/** The way to where the sun goes down. */
const SUNSET = -2.09;

/** The same in some other order. */
function mixed<T>(r: Rng, all: readonly T[]): T[] { const out = [...all]; for (let i = out.length - 1; i > 0; i--) { const j = r.int(0, i), a = out[i]!; out[i] = out[j]!; out[j] = a; } return out; }

const MUSIC: ReadonlySet<Act> = new Set<Act>(['lute', 'flute', 'drum']), SHOWS: ReadonlySet<Act> = new Set<Act>([...MUSIC, 'juggle']);

// ------------------------------------------------------------------ places

interface At { x: number; y: number; z: number }
/** Where somebody is, and which way they look. */
interface Stand extends At { yaw: number }
type Yard = NonNullable<ReturnType<Doer['yard']>>;

const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
const cell = ({ x, y, z }: At): Spot => [Math.floor(x), Math.floor(y + 0.1), Math.floor(z)];
const middle = ([x, y, z]: Spot): At => ({ x: x + 0.5, y, z: z + 0.5 });
const stand = ({ at, to }: Yard): Stand => ({ ...middle(at), yaw: Math.atan2(to[0] - at[0], to[2] - at[2]) });
const where = ({ body: { x, y, z }, yaw }: Mob): Stand => ({ x, y, z, yaw });
/** So many metres ahead of there, and to the left of that. */
const ahead = ({ x, y, z, yaw }: Stand, far: number, left = 0): At => ({ x: x + Math.sin(yaw) * far + Math.cos(yaw) * left, y, z: z + Math.cos(yaw) * far - Math.sin(yaw) * left });
/** So many metres from there that way. */
const off = (o: At, yaw: number, far: number): At => ahead({ ...o, yaw }, far);
const toward = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.atan2(b.x - a.x, b.z - a.z);
/** What to look at if somebody is to be looked in the eye. */
const eyes = (q: Mob) => () => ({ x: q.body.x, y: q.body.y + (q.sits ? (q.high < 1 ? q.high : 0) + 0.85 * q.big : q.body.h * 0.87), z: q.body.z });

/** The ground around the bell, as high as they are themselves. */
function square(d: Doer): Spot { const [x, y, z] = d.here, k = d.g.sim.posts.bell(x + 0.5, y, z + 0.5, 24); return k === null ? [x, y, z] : [unX(k), y, unZ(k)]; }
/** Nobody else is that close to a cell, or about to be. Whoever dances needs more room than others. */
function free(d: Doer, [x, y, z]: Spot, gap: number, but: Mob | null = null): boolean {
  const { m, g, haunts: h, who } = d, n = Math.ceil(gap) - 1;
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (!h.free([x + i, y, z + j], who)) return false;
  return !g.mobs.list.some((q) => q !== m && q !== but && q.kind === m.kind && !q.dead && Math.abs(q.body.y - y) < 2 && Math.hypot(q.body.x - x - 0.5, q.body.z - z - 0.5) < gap + (q.act === 'dance' ? 0.6 : 0));
}
/** A free place in front of somebody, which they have to themselves from now on: at least and at most so many metres away, no further to the side than that, in radians, and `gap` metres from everybody else. */
function spot(d: Doer, s: Stand, near: number, far: number, wide: number, gap = 0.95, fit: (at: Spot) => boolean = () => true): Spot | null {
  const { r, g } = d, y = Math.floor(s.y + 0.1);
  for (let i = 0; i < 30; i++) {
    const a = s.yaw + r.range(-wide, wide), k = r.range(near, far), o = off(s, a, k), half = off(s, a, k / 2), [x, , z] = cell(o), at = [0, -1, 1].map((h): Spot => [x, y + h, z]).find((c) => d.stands(...c));
    if (at && d.open(at) && !B.SOLID[g.get(Math.floor(half.x), y + 1, Math.floor(half.z)) & 255] && free(d, at, gap) && fit(at) && d.claim(at)) return at;
  }
  return null;
}
/** How much room there is in front of such a place for others to stand, 0..9. */
function room(d: Doer, { at: [x, y, z], to }: Yard): number {
  const dx = to[0] - x, dz = to[2] - z;
  let n = 0;
  for (let a = 2; a < 5; a++) for (const s of [-1, 0, 1]) if (d.stands(x + dx * a + dz * s, y, z + dz * a - dx * s)) n++;
  return n;
}
/** Open ground for somebody around whom others are going to gather. Of a few such places it is the one with the most room in front of it; it looks at where they are now, and is `aside` by so many metres if it can be, so that nobody stands in the way already. */
function stage(d: Doer, from: Spot, far: number, aside = 0): Yard | null {
  let best = 0, out: Yard | null = null;
  for (let i = 0; i < 9; i++) {
    const y = d.yard(from, far);
    if (!y) break;
    const s = stand(y), o = middle(from), n = room(d, y) + 2.5 * Math.cos(s.yaw - toward(s, o)) - (free(d, y.at, 1.3) ? 0 : 4) - 3 * Math.max(0, aside - Math.hypot(s.x - o.x, s.z - o.z));
    if (n > best) { best = n; out = y; }
  }
  d.let();
  if (out) d.claim(out.at);
  return out;
}
/** Goes to exactly this place. False when there is no way. */
function* gets(d: Doer, o: At, pace?: number): Steps<boolean> {
  d.claim(cell(o));
  if (!(yield* d.go(cell(o), 0.55, pace))) return false;
  yield* d.close(o.x, o.z);
  return true;
}
/** Does all of that in one place: whoever is pushed out of it by somebody in a hurry gets back there. */
function* stays(d: Doer, steps: Steps, o: At = where(d.m)): Steps {
  const { m: { body: b }, who } = d;
  try {
    for (;;) {
      const dx = o.x - b.x, dz = o.z - b.z, far = Math.hypot(dx, dz), k = Math.min(0.08, 0.022 / far), { done, value } = steps.next();
      if (done) return;
      if (far > 0.05 && !who.perch) { b.vx += dx * k; b.vz += dz * k; }
      yield value as number;
    }
  } finally { steps.return(); }
}
/** Gets somebody to join in who may be called away again without spoiling it for the others. */
const invite = (d: Doer, q: Mob, part: (o: Doer) => Steps) => d.ask(q, { over: false }, part);
/** A child that has nothing better to do, whoever asks. */
const kid = (d: Doer, far: number) => d.other(far, (q, o) => q.grow > 0 && o.who.idles);

// ------------------------------------------------------------------ talking

/** What goes on among people who have come together, who does it, and whom it is about. */
interface Line { readonly what: 'hush' | 'tell' | 'read' | 'wonder' | 'laugh' | 'point' | 'praise' | 'cheer' | 'bow' | 'wave'; readonly by: Mob; readonly of?: Mob }
/** People who have come together: until when, where the middle between them is, who of them is there already, and what goes on at the moment. The first one of them has called the others. */
interface Circle { readonly p: Party; readonly mid: { x: number; z: number }; readonly all: Mob[]; line: Line }
const circle = (d: Doer, p: Party, mid: { x: number; z: number }): Circle => ({ p, mid, all: [d.m], line: { what: 'hush', by: d.m } });

/** Takes part in whatever goes on there: for so many ticks if it is up to them, or else until something else goes on. Not everybody gets that at the same moment. */
function* part(d: Doer, c: Circle, ticks = 0): Steps {
  const { m, r } = d, { line } = c, { by, of, what } = line, mine = by === m, others = c.all.filter((q) => q !== m), q = mine ? (others.length ? r.pick(others) : null) : by, long = ticks || 3000;
  let lag = ticks ? 0 : r.int(2, 13);
  const o: Doing = { to: c.mid, watch: q ? eyes(q) : undefined, until: () => c.p.over || (c.line !== line && (c.line.what === 'bow' || lag-- <= 0)) };
  switch (what) {
    case 'hush': yield* d.wait(long, o); return;
    case 'tell': if (mine) { d.say(); yield* d.wait(long, { ...o, talks: true }); } else yield* d.act('listen', long, o); return;
    case 'read': yield* (mine ? d.act('read', long, { ...o, watch: undefined, talks: true }) : d.act('listen', long, o)); return;
    case 'praise': yield* d.act(mine ? 'hawk' : 'listen', long, o); return;
    case 'wonder': yield* d.act(mine ? 'think' : d.thing ? 'hawk' : 'listen', long, o); return;
    case 'point': if (mine) { yield* d.act('point', long, { ...o, to: of!.body, watch: eyes(of!) }); return; }
      yield* d.act('listen', r.int(12, 24), o); // and then they look there as well
      yield* d.wait(long, { ...o, to: of!.body, watch: eyes(of!) });
      return;
    case 'cheer': yield* d.act(mine ? 'bow' : r.chance(0.6) ? 'cheer' : 'clap', long, o); return;
    case 'bow': case 'wave': yield* d.act(what, long, { ...o, to: q?.body ?? c.mid }); return;
    default: yield* d.act('laugh', long, o);
  }
}
/** Something else goes on from now on, for so many ticks. */
function* goes(d: Doer, c: Circle, ticks: number, what: Line['what'], by: Mob = d.m, of?: Mob): Steps { c.line = { what, by, of }; yield* stays(d, part(d, c, ticks)); }
/** Goes to a place among them and takes part until it is over. */
function* joins(d: Doer, c: Circle, at: At): Steps {
  if (!(yield* gets(d, at))) return;
  c.all.push(d.m);
  while (!c.p.over) yield* stays(d, part(d, c), at);
}
/** Waves one or two others over who are as old as they are, and then they stand around the middle of a free place and see each other. Null when nobody comes. */
function* gathers(d: Doer, many: number): Steps<Circle | null> {
  const { m } = d, pals: Mob[] = [];
  while (pals.length < many - 1) { const q = d.pal(18, (q) => !pals.includes(q)); if (!q) break; pals.push(q); }
  const y = pals.length ? d.yard(d.here, 6) ?? d.yard(d.home, 8) : null;
  if (!y) return null;
  const s = stand(y), n = pals.length + 1, mid = ahead(s, 0.5), c = circle(d, d.party(), mid), place = (i: number) => off(mid, s.yaw + Math.PI + (i * 2 * Math.PI) / n, (n > 2 ? 0.71 : 0.63) * (0.3 + 0.7 * m.big));
  for (const [i, q] of pals.entries()) d.ask(q, c.p, (o) => joins(o, c, place(i + 1)));
  d.say();
  yield* d.act('wave', WAVE, { to: pals[0]!.body, watch: eyes(pals[0]!) });
  if (!(yield* gets(d, place(0)))) return null;
  yield* d.wait(500, { to: mid, until: () => c.all.length === n });
  return c.all.length > 1 ? c : null;
}

/** One after the other has a good one. Sometimes it takes the rest of them a while to get it. */
function* jokes(d: Doer): Steps {
  const { r } = d, c = yield* gathers(d, r.int(2, 3));
  if (!c) return;
  for (let i = 0, n = r.int(1, 3); i < n; i++) {
    const by = c.all[i % c.all.length]!, other = c.all[(i + 1) % c.all.length]!;
    yield* goes(d, c, r.int(80, 160), 'tell', by);
    if (r.chance(0.5)) yield* goes(d, c, r.int(26, 44), 'tell', other); // and then?
    yield* goes(d, c, r.int(40, 80), 'tell', by);
    yield* r.chance(0.35) ? goes(d, c, r.int(50, 80), 'wonder', other) : goes(d, c, r.int(6, 16), 'hush', by);
    yield* goes(d, c, LAUGH * r.int(1, 2), 'laugh', by);
  }
  yield* goes(d, c, WAVE, 'wave');
}
/** They put their heads together, one after the other knows something, and now and then it is about somebody who just goes by. */
function* gossips(d: Doer): Steps {
  const { r, m } = d, c = yield* gathers(d, 3);
  if (!c) return;
  for (let i = 0, n = r.int(3, 5); i < n; i++) {
    const by = c.all[i % c.all.length]!, of = i % 2 ? d.other(26, (q) => !c.all.includes(q) && m.near(q.body) > 4.5) : null;
    yield* goes(d, c, r.int(60, 130), 'tell', by);
    if (of) { yield* goes(d, c, POINT * r.int(1, 2), 'point', by, of); yield* goes(d, c, r.int(40, 90), 'tell', by); }
    if (r.chance(of ? 0.8 : 0.25)) yield* goes(d, c, LAUGH * r.int(1, 2), 'laugh', by);
  }
  yield* goes(d, c, BOW, 'bow');
}

// ------------------------------------------------------------------ music and dancing

/** Does somebody on this seat look that way, more or less? */
function faces(d: Doer, on: Spot, s: Stand): boolean { const a = seatAt(d.g.get, ...on); return !!a && a.turn !== null && Math.cos(a.turn - toward(a, s)) > 0.45 && Math.hypot(a.x - s.x, a.z - s.z) > 1.8; }
/** Looks for a place from which they can see it, and enjoys it until it is over or they have had enough: children on the ground at the very front, others on a bench if there is one, and the rest on their feet. */
function* watches(d: Doer, q: Mob, s = where(q)): Steps {
  const { r, m } = d, seat = !d.child && r.chance(0.6) ? d.find('seat', 8, { from: cell(s), fit: (p) => d.open(p.on) && faces(d, p.on, s) && d.vacant(p) }) : null;
  if (!seat || !(yield* d.sit(seat))) {
    const at = d.child ? spot(d, s, 1.9, 3, 0.9, 0.7) : spot(d, s, 2.7, 5, 1.05);
    if (!at || !(yield* d.go(at, 0.35))) return;
    if (d.child || r.chance(0.15)) { d.take(null, 'listen'); yield* d.down(toward(m.body, s)); }
  }
  const o: Doing = { to: q.body, watch: eyes(q) }, at = where(m), on = () => SHOWS.has(q.act) && !q.dead && m.near(q.body) < 12, until = () => !on();
  const acts = (a: Act, ticks: number, how = o) => stays(d, d.act(a, ticks, how), at);
  yield* acts('listen', 600, { ...o, until: on });
  for (let i = on() ? r.int(5, 10) : 0; i > 0; i--) {
    if (!on()) {
      if (r.chance(0.6)) d.say();
      yield* acts('cheer', CHEER * r.int(2, 4));
      yield* acts('clap', BAR * r.int(1, 2));
      yield* acts('listen', 50, { ...o, until: on }); // is there more to come?
      if (!on()) break;
    }
    const k = r.next();
    if (k < (MUSIC.has(q.act) ? 0.55 : 0.15)) yield* acts('clap', BAR * r.int(3, 7), { ...o, until });
    else if (k > 0.85) yield* acts('cheer', CHEER * r.int(2, 3), { ...o, until });
    else yield* acts('listen', r.int(90, 200), { ...o, until });
  }
  yield* d.up();
}
/** What the two halves of a couple have in common: how many of them are there, and when they stop. */
interface Couple { n: number; ends: number }
/** One half of it: they bow to each other, dance, and bow again. */
function* leads(d: Doer, c: Couple, me: At, you: At, on: () => boolean): Steps {
  const { r, g, m } = d, o: Doing = { to: you, watch: () => ({ ...you, y: you.y + m.body.h * 0.87 }) };
  if (!(yield* gets(d, me))) return;
  c.n++;
  yield* d.wait(400, { ...o, until: () => c.n > 1 });
  if (c.n < 2) return;
  yield* d.act('bow', BOW, o);
  if (!c.ends) c.ends = g.tick + BAR * 4 * r.int(3, 6);
  yield* stays(d, d.act('dance', 3000, { ...o, far: Math.hypot(you.x - me.x, you.z - me.z) / m.big, until: () => !on() || g.tick > c.ends }), me);
  yield* d.act('bow', BOW, o);
  yield* d.wait(24, o);
}
/** Dances in front of whoever plays, with somebody if anybody has the time for it. */
function* dances(d: Doer, q: Mob, s = where(q)): Steps {
  const { r, m } = d, on = () => MUSIC.has(q.act) && !q.dead && m.near(q.body) < 14, pal = r.chance(0.8) ? d.pal(14) : null;
  let to: Spot | undefined;
  const beside = ([x, y, z]: Spot) => mixed(r, SIDES).map(([dx, dz]): Spot => [x + dx, y, z + dz]).find((c) => d.stands(...c) && free(d, c, 1.5, pal));
  const two = pal && spot(d, s, 2.3, 5.5, 1.1, 1.5, (c) => (to = beside(c)) !== undefined), at = two ?? spot(d, s, 2.3, 5.5, 1.1, 1.2);
  if (!at) return;
  if (pal && two) {
    const a = middle(two), b = middle(to!), mid: At = { x: (a.x + b.x) / 2, y: a.y, z: (a.z + b.z) / 2 }, way = toward(mid, a), half = 0.52 * m.big, me = off(mid, way, half), you = off(mid, way, -half), c: Couple = { n: 0, ends: 0 };
    d.ask(pal, d.party(), (o) => leads(o, c, you, me, on));
    yield* leads(d, c, me, you, on);
    return;
  }
  if (!(yield* d.go(at, 0.3))) return;
  const o: Doing = { to: q.body, watch: eyes(q) };
  yield* d.wait(600, { ...o, until: on });
  if (!on()) return;
  yield* stays(d, d.act('dance', BAR * 4 * r.int(2, 5), { ...o, until: () => !on() }));
  yield* d.act(r.chance(0.5) ? 'bow' : 'cheer', BOW, o);
}
/** Has been asked to play along, on the one side or on the other. */
function* accompanies(d: Doer, a: Act, s: Stand, side: number, show: { n: number; over: boolean }, by: Mob): Steps {
  const o: Doing = { to: ahead(s, 4) }, at = ahead(s, 0.2, side * 1.2);
  if (!(yield* gets(d, at))) return;
  show.n++;
  yield* d.wait(700, { ...o, until: () => show.over || MUSIC.has(by.act) });
  if (show.over) return;
  yield* stays(d, d.act(a, 3000, { ...o, until: () => show.over }), at);
  yield* d.act('bow', BOW, o);
}
/** Plays something wherever they sit or stand. Children and others come and listen. */
function* plays(d: Doer): Steps {
  const { r, m } = d, a = r.chance(0.6) ? 'lute' : 'flute', seat = d.find('seat', 24, { fit: (p) => d.open(p.on) && d.vacant(p) });
  if (!seat || !(yield* d.sit(seat))) {
    const y = stage(d, d.home, 9);
    if (!y || !(yield* d.go(y.at, 0.4))) return;
    if (r.chance(0.4)) { d.take(null, a); yield* d.down(stand(y).yaw); } else yield* d.act(a, BAR * 2, { to: y.to });
  }
  for (let i = r.int(0, 2); i > 0; i--) { const q = kid(d, 16) ?? d.pal(14); if (q) invite(d, q, (o) => (o.child && o.r.chance(0.4) ? dances : watches)(o, m, where(m))); }
  yield* stays(d, d.act(a, BAR * r.int(12, 28)));
  yield* d.up();
  d.drop();
  yield* d.act('bow', BOW);
}

// ------------------------------------------------------------------ buying and selling

/** What each of them has to sell, and what somebody has who never learned a trade. */
const GOODS: Record<Job, readonly string[]> = {
  farmer: ['bread', 'apple', 'pumpkin_pie', 'honey', 'berry_tart'], fisher: ['raw_trout', 'raw_char', 'roast_trout', 'reef_fish'], smith: ['iron_axe', 'iron_blade', 'bucket', 'iron_pick'], scribe: ['book', 'lantern', 'clock', 'rune_book'], weaver: ['wool_teal', 'rope', 'shears', 'hide_coat'],
  mason: ['fired_brick', 'roof_tile', 'ashlar'], healer: ['potion_mend', 'potion_renew', 'flask_mend', 'fern'], hunter: ['bow', 'arrow', 'hide', 'feather'], butcher: ['roast_beef', 'roast_poultry', 'roast_mutton', 'hare_stew'], pedlar: ['rope'],
};
const FINDS = ['berries', 'mushroom', 'flower_0', 'egg', 'honeycomb'];
/** Comes, has a look, and goes home with it, or without it. */
function* buys(d: Doer, c: Circle & { sold: string | null }, at: At, done: () => void): Steps {
  const { r, m } = d, [seller] = c.all;
  if (!(yield* gets(d, at))) { done(); return; }
  c.all.push(m);
  while (!c.p.over && c.line.what !== 'bow') yield* stays(d, part(d, c), at);
  if (c.p.over) return;
  if (c.sold) d.take(c.sold);
  yield* d.act('bow', BOW, { to: seller!.body, watch: eyes(seller!) });
  done();
  const p = c.sold ? d.find('store', 30) : null;
  if (p && (yield* d.to(p))) yield* d.act('stoop', STOOP, { to: p.on, with: null });
  else if (c.sold) { const o = spot(d, { ...where(m), yaw: m.yaw + Math.PI }, 5, 10, 0.9); if (o) yield* d.go(o); yield* d.act('boast', r.int(40, 70)); }
}
/** Stands beside a crate or in the square, praises what there is, and whoever comes by has a look at it. */
function* sells(d: Doer, from: Spot, crate: Spot | null): Steps {
  const { r } = d, goods = mixed(r, d.job ? GOODS[d.job] : FINDS), y = (crate && d.yard(crate, 2)) ?? stage(d, from, 7);
  if (!y) return;
  const s = stand(y), front = ahead(s, 1.25), p = d.party();
  d.take(goods[0]!);
  if (!(yield* d.go(y.at, 0.3))) return;
  for (let i = 0, n = r.int(2, 3); i < n; i++) {
    if (i) { if (crate) yield* d.act('stoop', STOOP, { to: crate, with: null }); d.take(goods[i % goods.length]!); }
    const q = d.pal(22), c = { ...circle(d, p, front), sold: null as string | null }, shop = { free: false };
    yield* stays(d, d.act('hawk', CRY * 3, { to: front, watch: q ? eyes(q) : undefined }), s); // nobody has come yet
    if (!q) continue;
    invite(d, q, (o) => buys(o, c, ahead(s, 1.25, o.r.range(-0.2, 0.2)), () => { shop.free = true; }));
    yield* stays(d, d.act('hawk', 700, { to: front, watch: eyes(q), until: () => c.all.length > 1 || shop.free }), s);
    if (c.all.length < 2) continue;
    yield* goes(d, c, CRY, 'praise');
    yield* goes(d, c, r.int(50, 100), 'wonder', q);
    yield* goes(d, c, r.int(40, 70), 'tell', q);
    yield* goes(d, c, r.int(40, 80), 'tell');
    if (r.chance(0.75)) { c.sold = d.thing; d.take(null); d.g.audio.play('coin', front.x, front.y + 1, front.z, 0.16); } // and it changes hands
    yield* goes(d, c, BOW, 'bow');
    yield* d.wait(60, { to: front, watch: eyes(q), until: () => shop.free });
  }
}

// ------------------------------------------------------------------ all of it

/** They pray where they are, on their knees or on their feet, towards something. */
function* prays(d: Doer, yaw: number, rounds: number): Steps {
  const { r, m } = d;
  if (r.chance(0.55)) { d.take(null, 'pray'); yield* d.down(yaw); yield* d.act('pray', PRAYER * rounds); yield* d.up(); d.drop(); } else yield* d.act('pray', PRAYER * rounds, { to: off(m.body, yaw, 5) });
  yield* d.wait(r.int(20, 50));
}
/** Somebody has the time for it, and it is not late yet. */
const early = (d: Doer) => d.clock < BEGINS;

export const SOCIAL: readonly Errand[] = [
  {
    name: 'band', on: 'bell', rest: 3600,
    urge: (d) => (early(d) && !d.doing(24, ...MUSIC) ? 1.6 : 0),
    *run(d) {
      const { r, m } = d, y = stage(d, square(d), 9, 5.5);
      if (!y) return;
      const s = stand(y), front = ahead(s, 4), show = { n: 0, over: false }, [first, ...rest] = mixed<Act>(r, [...MUSIC]);
      let mates = 0;
      for (const a of rest.slice(0, r.int(0, 2))) { const q = d.pal(18), side = mates ? -1 : 1; if (q) { mates++; invite(d, q, (o) => accompanies(o, a, s, side, show, m)); } }
      for (let i = r.int(2, 4); i > 0; i--) { const q = r.chance(0.35) ? kid(d, 18) : d.pal(18); if (q) invite(d, q, (o) => (r.chance(0.5) ? dances : watches)(o, m, s)); }
      try {
        if (!(yield* gets(d, ahead(s, 0)))) return;
        yield* d.wait(160, { to: front, until: () => show.n >= mates });
        // the drum never plays alone
        yield* stays(d, d.act(first === 'drum' && !mates ? 'lute' : first!, BAR * r.int(22, 38), { to: front, until: () => d.clock > ENDS }), s);
      } finally { show.over = true; }
      yield* d.act('bow', BOW * r.int(1, 2), { to: front });
    },
  },
  {
    name: 'dancing', on: 'bell', rest: 500,
    urge: (d) => (d.doing(24, ...MUSIC) ? 4 : 0),
    *run(d) { const q = d.doing(28, ...MUSIC); if (q) yield* dances(d, q); },
  },
  {
    name: 'audience', on: 'bell', rest: 500,
    urge: (d) => (d.doing(24, ...SHOWS) ? 2.8 : 0),
    *run(d) { const q = d.doing(28, ...SHOWS); if (q) yield* watches(d, q); },
  },
  {
    name: 'juggler', on: 'bell', rest: 4800,
    urge: (d) => (early(d) && !d.doing(24, 'juggle') ? 0.8 : 0),
    *run(d) {
      const { r, m } = d, y = stage(d, square(d), 9, 5.5);
      if (!y) return;
      const s = stand(y), o: Doing = { to: ahead(s, 4) };
      for (let i = r.int(2, 4); i > 0; i--) { const q = kid(d, 18) ?? d.pal(18); if (q) invite(d, q, (w) => watches(w, m, s)); }
      if (!(yield* d.go(y.at, 0.3))) return;
      d.say();
      yield* d.act('wave', WAVE * 2, o);
      yield* stays(d, d.act('juggle', ROW * r.int(3, 6), o), s);
      yield* d.act('bow', BOW, o);
      if (r.chance(0.3)) return;
      yield* stays(d, d.act('juggle', ROW * r.int(3, 5), { ...o, with: 'apple' }), s);
      yield* d.act('bow', BOW, { ...o, with: 'apple' });
      yield* d.act('eat', r.int(70, 110), { with: 'apple' }); // one of them is left over
    },
  },
  { name: 'joke', on: 'day', urge: (d) => (d.pal(14) ? 0.5 : 0), run: jokes },
  { name: 'social_joke', on: 'bell', urge: () => 0.7, run: jokes },
  { name: 'social_giggle', on: 'child', urge: (d) => (d.pal(14) ? 0.5 : 0), run: jokes },
  { name: 'gossip', on: 'day', urge: (d) => (d.pal(14) ? 0.6 : 0), run: gossips },
  { name: 'social_gossip', on: 'bell', urge: () => 0.8, run: gossips },
  {
    name: 'stall', on: 'day', rest: 4800,
    urge: (d) => (d.has('store', 30) ? (d.job === null ? 0.2 : 0.5) : 0),
    *run(d) { const p = d.find('store', 30, { fit: ({ on: [x, y, z] }) => d.open([x, y, z]) }); if (p) yield* sells(d, p.on, p.on); },
  },
  { name: 'social_stall', on: 'bell', rest: 4800, urge: (d) => (early(d) ? 0.7 : 0), *run(d) { yield* sells(d, square(d), null); } },
  {
    name: 'story', on: 'day', rest: 4800,
    urge: (d) => (kid(d, 22) ? (d.job === 'scribe' ? 1.8 : 0.7) : 0),
    *run(d) {
      const { r, g } = d, p = d.party(), ground = (s: Stand) => [-1, 0, 1].every((k) => d.stands(...cell(ahead(s, 2, k))));
      // on a bench with room in front of it, or else on their feet
      const seat = d.find('seat', 26, { fit: ({ on }) => { const a = seatAt(g.get, ...on); return !!a && a.turn !== null && d.open(on) && d.vacant({ on }) && ground({ x: a.x, y: on[1], z: a.z, yaw: a.turn }); } }), a = seat && seatAt(g.get, ...seat.on), y = a ? null : stage(d, d.home, 9);
      if (!a && !y) return;
      const s: Stand = a ? { x: a.x, y: seat!.on[1], z: a.z, yaw: a.turn! } : stand(y!), c = circle(d, p, ahead(s, 2));
      // they sit in a half circle, the small ones in front
      let n = 0;
      for (const k of [0, 1, -1, 2, -2, 0.5, -0.5]) {
        const q = kid(d, 24) ?? (n > 1 || r.chance(0.5) ? d.pal(20) : null);
        if (!q || n > 4) break;
        const at = off(s, s.yaw + k * 0.52, q.grow ? 1.75 : 2.5);
        if (!d.stands(...cell(at))) continue;
        n++;
        invite(d, q, function* (o) {
          if (!(yield* gets(o, at, 1.5))) return;
          o.take(null, 'listen');
          yield* o.down(toward(at, s));
          c.all.push(o.m);
          while (!c.p.over) yield* part(o, c);
          yield* o.up();
        });
      }
      if (!n) return;
      d.take('book');
      if (!(yield* seat ? d.sit(seat) : d.go(y!.at, 0.3))) return;
      yield* d.act('read', 500, { to: c.mid, until: () => c.all.length > n }); // until all of them are there
      if (c.all.length < 2) return;
      for (let i = r.int(2, 4); i > 0; i--) {
        yield* goes(d, c, r.int(160, 280), 'read');
        yield* goes(d, c, r.int(70, 130), 'tell'); // looks up from the book and tells them all about it
        if (r.chance(0.6)) yield* goes(d, c, LAUGH * r.int(1, 2), 'laugh');
      }
      yield* goes(d, c, CHEER * 3, 'cheer');
      yield* d.up();
    },
  },
  {
    name: 'prayer', on: 'dusk', rest: 9000,
    urge: (d) => (d.job === 'healer' || d.m.seed < 0.3 ? 0.9 : 0.15),
    *run(d) {
      const { r } = d, y = d.yard(d.home, 9), n = r.int(2, 4);
      if (!y) return;
      const [x, h, z] = y.at, q = r.chance(0.5) ? d.pal(16) : null, side = q && SIDES.map(([dx, dz]): Spot => [x + dx, h, z + dz]).find((c) => d.stands(...c) && Math.abs(Math.sin(toward(middle(y.at), middle(c)) - SUNSET)) > 0.45);
      if (q && side) invite(d, q, function* (o) { if (yield* gets(o, middle(side))) yield* prays(o, SUNSET, n); });
      if (yield* d.go(y.at, 0.35)) yield* prays(d, SUNSET, n);
    },
  },
  {
    name: 'social_prayer', on: 'bell', rest: 9000,
    urge: (d) => (d.job === 'healer' || d.m.seed > 0.85 ? 0.4 : 0.05),
    *run(d) { const from = square(d), at = spot(d, { ...middle(from), yaw: d.r.range(-3, 3) }, 2, 5, 3); if (at && (yield* d.go(at, 0.35))) yield* prays(d, toward(middle(at), middle(from)), 2); },
  },
  {
    name: 'farewell', on: 'dusk', rest: 6000,
    urge: (d) => (d.pal(18) ? 1.1 : 0),
    *run(d) {
      const { r, m } = d, c = yield* gathers(d, 2);
      if (!c) return;
      const q = c.all[1]!;
      yield* goes(d, c, r.int(50, 100), 'tell');
      yield* goes(d, c, r.int(40, 90), 'tell', q);
      if (r.chance(0.3)) yield* goes(d, c, LAUGH, 'laugh');
      yield* goes(d, c, r.chance(0.5) ? BOW : WAVE, r.chance(0.5) ? 'bow' : 'wave');
      // turns around once more on the way home
      const at = spot(d, { ...where(m), yaw: toward(m.body, middle(d.home)) }, 5, 9, 0.8);
      c.line = { what: 'hush', by: m };
      if (at && (yield* d.go(at, 0.6, 1.1))) yield* goes(d, c, WAVE * r.int(1, 2), 'wave');
    },
  },
  { name: 'social_tune', on: 'day', rest: 6000, urge: (d) => (d.doing(30, ...MUSIC) ? 0 : 0.3), run: plays },
  { name: 'social_serenade', on: 'dusk', rest: 6000, urge: (d) => (d.doing(30, ...MUSIC) ? 0 : 0.6), run: plays },
  {
    name: 'social_piper', on: 'day', rest: 9000,
    urge: (d) => (kid(d, 20) && !d.doing(30, ...MUSIC) ? 0.35 : 0),
    *run(d) {
      const { r, m } = d, tail: Mob[] = [], walk = { over: false };
      for (let i = r.int(2, 4); i > 0; i--) {
        const q = kid(d, 24), last = tail.at(-1) ?? m;
        if (!q) break;
        tail.push(q);
        invite(d, q, function* (o) { // one behind the other, and all of them in step
          for (let lost = 0; !walk.over && lost < 4;) { if (yield* o.meet(last, 1.5, 1.6)) { lost = 0; o.take(null, 'clap'); yield 0; } else { lost++; o.drop(); yield* o.wait(20); } }
          o.drop();
          yield* dances(o, m);
        });
      }
      if (!tail.length) return;
      try {
        yield* d.act('flute', BAR * 3, { to: tail[0]!.body });
        d.take(null, 'flute');
        for (let i = r.int(2, 4); i > 0; i--) { const y = d.yard(d.home, 9); if (y) yield* d.go(y.at, 0.8, 0.9); }
      } finally { walk.over = true; }
      yield* stays(d, d.act('flute', BAR * r.int(10, 16)));
      d.drop();
      yield* d.act('bow', BOW);
    },
  },
  {
    name: 'social_jig', on: 'child', rest: 600,
    urge: (d) => (d.doing(24, ...MUSIC) ? 3 : 0),
    *run(d) { const q = d.doing(28, ...MUSIC); if (q) yield* dances(d, q); },
  },
  {
    name: 'social_crowd', on: 'child', rest: 600,
    urge: (d) => (d.doing(24, ...SHOWS) ? 2.4 : 0),
    *run(d) { const q = d.doing(28, ...SHOWS); if (q) yield* watches(d, q); },
  },
];
