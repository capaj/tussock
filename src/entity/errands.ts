import { clamp, type Rng } from '../core/math.ts';
import { seatAt, upFrom } from '../game/furnish.ts';
import { pos } from '../game/places.ts';
import type { Stage } from '../game/stage.ts';
import type { Job } from '../game/trades.ts';
import { DRY } from '../game/weather.ts';
import * as B from '../world/blocks.ts';
import { PIECE } from '../world/furniture.ts';
import { EDGE, FAR, type Act } from './acts.ts';
import type { Haunt, Haunts, Place } from './haunts.ts';
import type { Mob } from './mobs.ts';
import { standable } from './path.ts';
import type { Get } from '../game/physics.ts';
import type { Spot } from './wit.ts';

/*
 * What the people of a village do all day: they fell trees, fish, look for mushrooms, mend nets, sit in the sun. Each of these errands is a generator
 * that goes on by one tick with every `yield`, which says how fast they want to go on their feet, in metres per second. So it reads like a story: go
 * there, do that, carry it home. None of it changes the world: no block is broken, moved, taken or put down, and nobody gets anything out of it.
 *
 * Nobody has to clean up. Whatever comes up (a zombie, the bell, the night, somebody with bread) ends the errand between two ticks: what they held is
 * put away, the place is free for others, and they get up. Only what an errand has done to somebody else belongs into a `finally`.
 */

/** One thing after the other, a tick at a time. */
export type Steps<T = void> = Generator<number, T, void>;
/** When something is done: at any time of day, while everybody meets at the bell, in the evening before it gets dark; and what children do. */
export type Occasion = 'day' | 'bell' | 'dusk' | 'child';
export interface Errand {
  readonly name: string;
  readonly on: Occasion;
  /** How much they feel like it compared with everything else there is to do: 0 = not at all, 1 = as much as for most things. Asked often, so it only looks at what is known already. */
  urge(d: Doer): number;
  run(d: Doer): Steps;
  /** Is done in the rain as well. */
  readonly wet?: boolean;
  /** Ticks until they feel like it again, 2400 if nothing is said. */
  readonly rest?: number;
}
/** What two or more of them do together. When one of them stops, it is over for all. */
export interface Party { over: boolean }

/** What somebody sits on: a piece of furniture, an edge, or the ground. */
export interface Perch {
  /** The block that holds them, if it is a piece of furniture. */
  cell: Spot | null;
  /** Where their feet are while they sit, which way they look, and how high the seat is above the feet, see acts.ts. */
  x: number; y: number; z: number; yaw: number; high: number;
  /** Where they came from, and where they get up. */
  from: readonly [number, number, number];
  /** 0..1: how far on it they are, and whether they are about to get up. */
  on: number; leaves: boolean;
}
/** What the rest of their mind lends to whoever tells them what to do next. */
export interface Actor {
  readonly m: Mob; readonly g: Stage; readonly ground: Get;
  readonly home: Spot | null;
  readonly job: Job | null;
  readonly jobless: boolean;
  perch: Perch | null;
  /** Goes there. True when they are there, null when there is no way. */
  heads(cell: Spot, near?: number): boolean | null;
  /** Would do something else if somebody asked them to. */
  readonly idles: boolean;
  /** Does this from now on, together with others if there is a party. */
  start(steps: Steps, party?: Party | null): void;
  readonly doer: Doer;
}
/** How something is done. */
export interface Doing {
  /** What they have in their hands for it, null = nothing; left out, it stays what it was. */
  with?: string | null;
  /** What they face, and by how many radians further to the left they look than that. */
  to?: Spot | { x: number; z: number }; turn?: number;
  /** What they look at, if the movement leaves that to them. */
  watch?: () => { x: number; y: number; z: number } | null;
  /** How many metres away from them it is, up to 8, for whoever draws it: the float on the water, or the one who catches the ball. */
  far?: number;
  /** An animal that holds still meanwhile, and whether it is stroked. */
  keeps?: Mob; strokes?: boolean;
  /** They talk meanwhile. */
  talks?: boolean;
  /** Ends sooner. */
  until?: () => boolean;
}

const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
/** What they go on carrying while they talk to somebody or wait at a door. */
export const LOADS: ReadonlySet<Act> = new Set<Act>(['tote', 'basket', 'pail', 'yoke', 'crate']);
/** Ticks for which they stay away from a place they could not get to. */
const SHUNS = 3000;

/** Somebody from the village, seen by whoever makes up an errand: everything one can tell them to do. */
export class Doer {
  readonly who: Actor;
  readonly m: Mob;
  readonly g: Stage;
  /** What they are doing at the moment, what they hold, and how far away something else is that belongs to it. */
  now: Act = 'none';
  thing: string | null = null;
  far = 0;
  /** Are they saying something? Then the mouth and the free hand go along. */
  talks = false;
  /** Places they have to themselves, and places they could not get to, with the tick until which that counts. */
  private readonly own: Spot[] = [];
  private readonly vain = new Map<number, number>();
  constructor(who: Actor) { this.who = who; this.m = who.m; this.g = who.g; }

  // ------------------------------------------------------------ who, when and where

  get r(): Rng { return this.g.rng; }
  /** Where they live. */
  get home(): Spot { return this.who.home ?? this.here; }
  /** Their trade, null if they have none. */
  get job(): Job | null { return this.child || this.who.jobless ? null : this.who.job; }
  get child() { return this.m.grow > 0; }
  /** 0 sunrise, 6000 noon, 12000 sunset. */
  get clock() { return this.g.clock; }
  /** The cell they are in. */
  get here(): Spot { const b = this.m.body; return [Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z)]; }
  /** Does it rain or snow on them? */
  get wet() { const b = this.m.body; return this.g.skies.at(b.x, b.y + b.h, b.z) !== DRY; }
  /** Is there rain or snow in the air at all? */
  get bad() { const b = this.m.body; return this.g.skies.over(b.x, b.y, b.z) !== DRY; }
  /** Nothing above this cell but the sky. */
  open([x, y, z]: Spot) { return this.g.world.lightAt(x, y + 1, z).sky >= 14; }
  get haunts(): Haunts { return this.g.mobs.haunts; }
  /** Can somebody stand there? */
  stands(x: number, y: number, z: number) { return standable(this.who.ground, x, y, z, 0, 2) === 0 && (this.g.get(x, y, z) & 255) !== B.BED && !B.ajar(this.g.get(x, y, z)) && !PIECE[this.g.get(x, y - 1, z) & 255]; }

  // ------------------------------------------------------------ places

  /** Is there something of that kind around their home, as far as they know? */
  has(k: Haunt, far = 24) { return this.haunts.has(k, this.home, far); }
  /** One of the closest places of a kind around their home that is free, and they have it to themselves from now on. Null when there is none. `from`: around there instead. */
  find(k: Haunt, far = 24, { from = this.home, fit, among = 6 }: { from?: Spot; fit?: (p: Place) => boolean; among?: number } = {}): Place | null {
    const { haunts: h, m, r } = this, l = h.near(k, from, far, (p) => h.free(p.on, this.who) && !this.shunned(p.on)).map((p) => ({ p, d: m.near({ x: p.on[0], y: p.on[1], z: p.on[2] }) })).sort((a, b) => a.d - b.d);
    for (let i = 0; i < 20 && l.length; i++) { const { p } = l.splice(r.int(0, Math.min(among, l.length) - 1), 1)[0]!; if (h.still(k, p) && (!fit || fit(p))) { this.claim(p.on); return p; } }
    return null;
  }
  /** Keeps a place to themselves. False when somebody else has it. */
  claim(at: Spot): boolean { if (!this.haunts.take(at, this.who)) return false; this.own.push(at); return true; }
  /** Lets go of all of them. */
  let() { for (const at of this.own.splice(0)) this.haunts.leave(at, this.who); }
  /** It is no use to go there for a while. */
  shun(at: Spot) { if (this.vain.size > 60) this.vain.clear(); this.vain.set(pos(...at), this.g.tick + SHUNS); }
  private shunned(at: Spot) { const t = this.vain.get(pos(...at)); return t !== undefined && t > this.g.tick; }
  /** The closest cell beside something on which somebody can stand, on its level, one lower or one higher. */
  beside([x, y, z]: Spot, fit?: (at: Spot) => boolean): Spot | null {
    let best = Infinity, out: Spot | null = null;
    for (const h of [0, -1, 1]) {
      for (const [dx, dz] of SIDES) { const at: Spot = [x + dx, y + h, z + dz], d = this.m.near({ x: at[0] + 0.5, y: at[1], z: at[2] + 0.5 }); if (d < best && this.stands(...at) && (!fit || fit(at))) { best = d; out = at; } }
      if (out) return out;
    }
    return out;
  }
  /** Open ground around a place with room for something large in front of them, and the way they look there. */
  yard(from: Spot = this.home, far = 8): { at: Spot; to: Spot } | null {
    const { r, g } = this, path = (x: number, y: number, z: number) => (g.get(x, y - 1, z) & 255) === B.PATH;
    for (let i = 0; i < 40; i++) {
      const x = from[0] + r.int(-far, far), z = from[2] + r.int(-far, far), [dx, dz] = r.pick(SIDES);
      for (const y of [from[1], from[1] + 1, from[1] - 1, from[1] + 2, from[1] - 2]) {
        if (!this.stands(x, y, z)) continue;
        if (i < 30 && path(x, y, z)) break; // not where everybody walks
        const clear = [[1, 0], [1, 1], [1, -1], [0, 1], [0, -1]].every(([a, s]) => this.stands(x + dx * a! + dz * s!, y, z + dz * a! - dx * s!));
        if (clear && this.open([x, y, z]) && this.haunts.free([x, y, z], this.who)) { this.claim([x, y, z]); return { at: [x, y, z], to: [x + dx, y, z + dz] }; }
        break;
      }
    }
    return null;
  }

  // ------------------------------------------------------------ the others

  /** Somebody else of their kind: the closest one that fits. */
  other(far: number, fit: (q: Mob, d: Doer) => boolean = () => true): Mob | null {
    let best = far, out: Mob | null = null;
    for (const q of this.g.mobs.list) { const d = q !== this.m && !q.dead && !q.lost && q.kind === this.m.kind ? this.m.near(q.body) : Infinity; if (d < best && fit(q, (q.wit as unknown as Actor).doer)) { best = d; out = q; } }
    return out;
  }
  /** Is somebody around doing one of these things? */
  doing(far: number, ...acts: Act[]): Mob | null { return this.other(far, (q) => acts.includes(q.act)); }
  /** Somebody who has nothing better to do, as old as they are. */
  pal(far = 16, fit: (q: Mob) => boolean = () => true): Mob | null { return this.other(far, (q) => !q.grow === !this.m.grow && (q.wit as unknown as Actor).idles && fit(q)); }
  /** Gets others to join in: each of them does `part` until one of them stops, and then it is over for everybody. They join the same party when they are asked with it again. */
  party(): Party { const p: Party = { over: false }; this.joined = p; return p; }
  ask(q: Mob, p: Party, part: (d: Doer) => Steps) { const a = q.wit as unknown as Actor; a.start(part(a.doer), p); }
  /** The party they have called together themselves. */
  joined: Party | null = null;
  /** An animal that has nothing against some company. */
  animal(kinds: ReadonlySet<string>, far = 24, from: Spot = this.home): Mob | null {
    let best = Infinity, out: Mob | null = null;
    for (const q of this.g.mobs.list) {
      if (!kinds.has(q.kind) || q.dead || q.lost || q.rider || q.foe || q.fear || q.anger || Math.hypot(q.body.x - from[0], q.body.z - from[2]) > far) continue;
      const d = this.m.near(q.body);
      if (d < best) { best = d; out = q; }
    }
    return out;
  }

  // ------------------------------------------------------------ getting there

  /** Goes there. False when there is no way, or it takes too long. */
  *go(to: Spot, near = 0.6, pace = 1.25): Steps<boolean> {
    const { m, who } = this;
    let left = 300 + m.near({ x: to[0], y: to[1], z: to[2] }) * 40;
    for (;;) {
      const there = who.heads(to, near);
      if (there) return true;
      if (there === null || --left < 0) { m.halt(); this.shun(to); return false; }
      yield m.spec.walk * pace;
    }
  }
  /** Goes to where one stands to get at something. */
  *to(p: Place, pace?: number): Steps<boolean> {
    const at = p.at ?? this.beside(p.on);
    if (at && (yield* this.go(at, 0.35, pace))) return true;
    this.shun(p.on);
    return false;
  }
  /** An animal stays where it is for the next moment, if it has nothing else on its mind. */
  hold(q: Mob, strokes = false) { if (!q.calm) return; q.tended = Math.max(q.tended, 12); if (strokes && q.gentle) q.fondled = Math.max(q.fondled, 12); }
  /** Goes after somebody until they are this close. An animal waits for them as soon as they are almost there. */
  *meet(q: Mob, near = 1.6, pace = 1.3): Steps<boolean> {
    for (let i = 0; i < 700 && !q.dead && !q.lost; i++) {
      const f = q.body;
      if (q.kind !== this.m.kind && this.m.near(f) < 5) this.hold(q);
      if (this.m.near(f) < near) { this.m.halt(); return true; }
      const there = this.who.heads([Math.floor(f.x), Math.floor(f.y + 0.1), Math.floor(f.z)], Math.max(0.3, near - 0.75)); // the cell it is in, and not where it is in there
      if (there !== false) return there === true;
      yield this.m.spec.walk * pace;
    }
    return false;
  }

  /** The last step to an exact spot, less than a metre away. False when something is in the way. */
  *close(x: number, z: number): Steps<boolean> {
    const { m } = this, b = m.body;
    for (let i = 0; i < 50; i++) {
      const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz);
      m.halt();
      if (d < 0.04) { b.vx = b.vz = 0; return true; }
      if (d > 1.6) return false;
      const k = Math.min(1, 0.055 / d);
      b.vx = dx * k; b.vz = dz * k;
      if (d > 0.3) m.face(x, z, 0.2);
      yield 0;
    }
    return m.near({ x, y: b.y, z }) < 0.2;
  }
  /** Goes to the side of an animal and right up to it, `gap` metres from its flank, and keeps it there. Null when that came to nothing, or else the spot on its back they face. */
  *flank(q: Mob, gap = 0.34): Steps<{ x: number; z: number } | null> {
    const { m } = this, b = m.body, f = q.body, far = f.w / 2 + gap;
    if (!(yield* this.meet(q, f.w / 2 + 1.5))) return null;
    for (let tries = 0; tries < 6 && q.calm; tries++) {
      for (let i = 0, x = NaN, z = NaN, yaw = NaN; i < 40 && !(f.x === x && f.z === z && q.yaw === yaw); i++) { ({ x, z } = f); ({ yaw } = q); this.hold(q); yield 0; } // until it stands still
      const c = Math.cos(q.yaw), s = Math.sin(q.yaw), dx = b.x - f.x, dz = b.z - f.z, out = dx * c - dz * s;
      if (Math.abs(Math.abs(out) - far) < 0.06 && Math.abs(dx * s + dz * c) < 0.12) return { x: f.x, z: f.z };
      const side = out > 0 === tries % 3 < 2 ? 1 : -1, x = f.x + c * side * far, z = f.z - s * side * far; // the other one if there is no room on this
      if (!this.stands(Math.floor(x), Math.floor(b.y + 0.1), Math.floor(z))) continue;
      if (m.near({ x, y: b.y, z }) < 1.2 || (yield* this.while(q, this.go([Math.floor(x), Math.floor(b.y + 0.1), Math.floor(z)], 0.6)))) yield* this.while(q, this.close(x, z));
    }
    return null;
  }
  /** An animal waits while they do that. */
  private *while<T>(q: Mob, steps: Steps<T>): Steps<T> {
    try {
      for (;;) { this.hold(q); const { done, value } = steps.next(); if (done) return value as T; yield value as number; }
    } finally { steps.return(undefined as T); }
  }

  // ------------------------------------------------------------ doing something

  /** Stays where they are and turns that way. True once they look there. */
  private turn(o: Doing): boolean {
    const { m, who } = this, { to, watch, keeps: q } = o, at = watch?.();
    m.halt();
    if (q) this.hold(q, o.strokes);
    if (at) m.watch(at.x, at.y, at.z);
    if (!to || who.perch) return true;
    const [x, z] = Array.isArray(to) ? [to[0] + 0.5, to[2] + 0.5] : [to.x, to.z], b = m.body, dx = x - b.x, dz = z - b.z, c = Math.cos(o.turn ?? 0), s = Math.sin(o.turn ?? 0), was = m.yaw;
    m.face(b.x + dx * c + dz * s, b.z + dz * c - dx * s, 0.2);
    return Math.abs(m.yaw - was) < 0.06;
  }
  /** Does this for so many ticks where they are. Before it begins they turn to what it is about. */
  *act(a: Act, ticks: number, o: Doing = {}): Steps {
    const was = [this.now, this.thing, this.far] as const;
    for (let i = 0; i < 20 && !this.turn(o); i++) yield 0;
    if (o.with !== undefined) this.thing = o.with;
    this.now = a; this.far = clamp(o.far ?? 0, 0, FAR); this.talks = !!o.talks;
    for (let i = 0; i < ticks && !o.until?.(); i++) { this.turn(o); yield 0; }
    [this.now, this.thing, this.far] = was; this.talks = false;
  }
  /** Stands there, or goes on sitting, and looks around. */
  *wait(ticks: number, o: Doing = {}): Steps {
    const { m, r } = this, b = m.body;
    this.talks = !!o.talks;
    for (let i = 0; i < ticks && !o.until?.(); i++) {
      this.turn(o);
      if (!o.watch && m.look <= 0 && r.chance(0.03)) m.watch(b.x + r.range(-6, 6), b.y + r.range(0.4, 2.2), b.z + r.range(-6, 6), r.int(20, 60));
      yield 0;
    }
    this.talks = false;
  }
  /** From now on they have this in their hands while they walk, and carry it like that. */
  take(thing: string | null, how: Act = 'none') { this.thing = thing; this.now = how; }
  /** Puts away everything. */
  drop() { this.thing = null; this.now = 'none'; this.far = 0; this.talks = false; }
  say() { this.m.say('idle'); }

  // ------------------------------------------------------------ sitting down

  /** A piece of furniture with nobody on it. */
  vacant(p: Place): boolean { const [x, y, z] = p.on, in_ = ({ body: b }: { body: Mob['body'] }) => Math.floor(b.x) === x && Math.floor(b.z) === z && Math.abs(b.y - y) < 1.2; return !this.g.people.some(in_) && !this.g.mobs.list.some((q) => q !== this.m && q.sits && !q.dead && in_(q)) && this.stool(p) !== null; }
  /** How one sits there, and where one gets on and off. */
  private stool(p: Place): { x: number; z: number; yaw: number; high: number; from: [number, number, number] } | null {
    const { get } = this.g, s = seatAt(get, ...p.on);
    if (!s) return null;
    const [x, y, z] = s.cell, next = SIDES.find(([dx, dz]) => { const q = PIECE[get(x + dx, y, z + dz) & 255]; return q?.group === 'tables'; }), yaw = s.turn ?? (next ? Math.atan2(next[0], next[1]) : Math.round(this.m.yaw / (Math.PI / 2)) * (Math.PI / 2)), from = upFrom(get, s, yaw + Math.PI);
    return Math.hypot(from[0] - s.x, from[2] - s.z) < 0.4 || !this.stands(Math.floor(from[0]), Math.floor(from[1] + 0.05), Math.floor(from[2])) ? null : { x: s.x, z: s.z, yaw, high: s.y - y, from };
  }
  /** Goes to a chair or a bench and sits down on it. False when that came to nothing. */
  *sit(p: Place, pace?: number): Steps<boolean> {
    const s = this.stool(p), { m, who } = this, b = m.body;
    if (!s || !(yield* this.go([Math.floor(s.from[0]), Math.floor(s.from[1] + 0.05), Math.floor(s.from[2])], 0.3, pace))) { this.shun(p.on); return false; }
    if (!this.vacant(p)) return false;
    yield* this.settle({ cell: p.on, x: s.x, y: p.on[1], z: s.z, yaw: s.yaw, high: s.high, from: [b.x, b.y, b.z], on: 0, leaves: false });
    return who.perch !== null;
  }
  /** Sits down on the edge of the cell they stand in and lets the legs hang down that way. */
  *dangle([dx, dz]: readonly [number, number]): Steps {
    const { m } = this, b = m.body, [x, y, z] = this.here;
    yield* this.settle({ cell: null, x: x + 0.5 + dx * 0.24, y, z: z + 0.5 + dz * 0.24, yaw: Math.atan2(dx, dz), high: EDGE, from: [b.x, b.y, b.z], on: 0, leaves: false });
  }
  /** Sits down on the ground, or on something low they have brought along, looking that way. */
  *down(yaw = this.m.yaw, high = 0): Steps { const { x, y, z } = this.m.body; yield* this.settle({ cell: null, x, y, z, yaw, high, from: [x, y, z], on: 0, leaves: false }); }
  private *settle(p: Perch): Steps { this.m.halt(); this.who.perch = p; for (let i = 0; i < 40 && this.who.perch === p && p.on < 1; i++) yield 0; }
  /** Gets up again. */
  *up(): Steps { const p = this.who.perch; if (p) { p.leaves = true; yield 0; } }
}
