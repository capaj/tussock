import { angleDelta, clamp } from '../core/math.ts';
import type { Stack } from '../game/inventory.ts';
import { clear, fluidLevel, free, moveBy, sense, travel, type Get } from '../game/physics.ts';
import type { Dose } from '../game/potions.ts';
import type { Harm, Person, Stage, Steer } from '../game/stage.ts';
import type { Job, Trade } from '../game/trades.ts';
import * as B from '../world/blocks.ts';
import { onward, type Village } from '../world/gen/villages.ts';
import { Airway } from './airway.ts';
import type { Deed, Mob } from './mobs.ts';
import { standable } from './path.ts';
import { called } from './species.ts';
import { FALLS } from './missiles.ts';
import type { Shot } from './things.ts';

export type Being = Mob | Person;
export const isMob = (q: Being): q is Mob => 'spec' in q;
export type Spot = [number, number, number];
/** A part of a creature that sticks out of its body: the middle of its underside, how wide it is and how high. */
export interface Limb { x: number; y: number; z: number; w: number; h: number }
const NONE: readonly Limb[] = [];
/** Those that nobody touches while they sit on the ground: whoever gives up there is safe. */
const MEEK = new Set<string>(['axolotl', 'settler', 'pedlar']);

/** What goes on in the head of a creature, on top of the life all animals share. */
export class Wit {
  readonly m: Mob;
  readonly g: Stage;
  /** The moment of an attack, 0..1, at which it connects. */
  at = 0.4;
  /** Is not forgotten when nobody is near, although its kind usually is. */
  stays = false;
  /** Keeps still of its own accord at the moment; and does not mind the sun, although its kind does. */
  get hushed(): boolean { return false; }
  get shaded(): boolean { return false; }
  /** What it holds belongs to its work, and nobody finds it when it dies. */
  readonly props: boolean = false;
  /** What it has picked up to take it somewhere. */
  freight: Stack | null = null;
  /** Is one of the people underneath, whatever it looks like, and those who guard them know that. */
  get kin(): boolean { return false; }
  /** Is on its way somewhere, and only vanishes when it is really far from everybody. */
  get afield(): boolean { return false; }
  /** The world as its feet know it: what is solid ground for some is not for others. */
  ground: Get;
  constructor(m: Mob, g: Stage) { this.m = m; this.g = g; this.ground = g.get; }

  /** Every tick of its life, whether it goes by itself or somebody rides it. */
  pulse() {}
  /** Goes where its rider wants in its own way, and returns true. On every computer: it may only use what all of them know. */
  drive(_s: Steer | null): boolean { return false; }
  /** How high it steps with somebody on its back: a whole block, and even from a trodden path up to the grass above it. */
  step = 1.1;
  /** Its rider wants it to jump, that hard. Returns true when it does so in its own way. Like `drive`, on every computer. */
  bound(_force: number): boolean { return false; }
  /** How much of its speed a mount has here, 0..1. */
  get pep(): number { return 1; }

  /** Decides what to do, and returns how fast it wants to go on its feet, in metres per second. */
  live(): number { return this.m.live(); }
  /** For those that swim, fly or hop: does the moving as well, and returns true. On a rope most of them go on their feet instead, except those that are `nimble`. */
  move(): boolean { return false; }
  readonly nimble: boolean = false;
  /** Goes straight up whatever stands in its way. */
  readonly clambers: boolean = false;
  /** Somebody struck it. Returns true when it has dealt with that itself. */
  struck(_by: Being): boolean { return false; }
  /** What is left of the harm somebody does it. */
  ward(harm: number, _by: Being | null, _kind?: Harm): number { return harm; }
  /** Is somewhere else before the arrow arrives. */
  dodges(_a: Shot): boolean { return false; }
  /** Its attack connects. */
  land() { const { foe } = this.m; if (foe) this.bite(foe, 3); }
  /** It has just died. */
  fell(_by: Being | null) {}
  /** The giants take their time with that: what happens so many ticks after. */
  passing(_tick: number) {}
  /** Where one can hit it besides its body, its head first. On every computer. */
  get limbs(): readonly Limb[] { return NONE; }
  /** No brew does anything to it, apart from those that heal or harm at once. */
  readonly hardy: boolean = false;
  /** Somebody has just won it over. Returns true when it has shown that in its own way. */
  won(_who: Person): boolean { return false; }
  /** It has found a mate. Returns true when their young do not simply stand next to them. */
  brood(_mate: Mob): boolean { return false; }
  /** What it lets somebody do who holds this; undefined = what all animals do. */
  accepts(_key: string, _who: Person): Deed | null | undefined { return undefined; }
  given(_deed: Deed, _s: Stack | null, _who: Person): boolean { return false; }
  /** What it does for a living, and everything it will ever have to offer. On every computer. */
  get job(): Job | null { return null; }
  get wares(): readonly Trade[] { return []; }
  /** Somebody takes it up on one of its offers, up to so many times. Returns how often that came about. */
  deal(_i: number, _who: Person, _n = 1): number { return 0; }
  save(): Record<string, number> | null { return null; }
  resume(_s: Record<string, number>) {}

  // ------------------------------------------------------------ what most of them need

  /** Twice a second, not all of them at the same moment. */
  protected get beat() { return (this.g.tick + ((this.m.seed * 20) | 0)) % 10 === 0; }
  protected dist(q: Being) { return this.m.near(q.body); }
  /** Nothing solid between its eyes and somebody. */
  sees(q: Being): boolean { const b = this.m.body, f = q.body; return this.dist(q) < 2 || clear(this.g.get, b.x, b.y + b.h * 0.85, b.z, f.x, isMob(q) ? f.y + f.h * 0.8 : q.eyeY, f.z); }
  /** Somebody it may go for at all. */
  protected fair(q: Being): boolean { return !q.dead && q !== this.m && (isMob(q) ? !q.lost && !q.frozen && !(q.sits && MEEK.has(q.kind)) : !q.creative && !this.g.peaceful); }
  /**
   * Whom it goes for. Twice a second it looks for the closest it can see, people as well as those `prey` picks; somebody much closer draws
   * it away from whom it was after. It keeps after somebody for ten seconds after it saw them last.
   */
  protected seek(range: number, prey: ((q: Mob) => boolean) | null = null, people: ((q: Person) => boolean) | null = null): Being | null {
    const { m, g } = this;
    if (m.foe && (!m.anger || !this.fair(m.foe) || this.dist(m.foe) > Math.max(range * 2, 24))) m.appease();
    if (!this.beat) return m.foe;
    let best = Infinity, found: Being | null = null;
    const look = (q: Being, reach: number) => { const d = this.dist(q) * (q === m.foe ? 0.5 : 1); if (d < best && d < reach && this.fair(q) && this.sees(q)) { best = d; found = q; } };
    for (const p of g.people) if (p === m.foe || !people || people(p)) look(p, p === m.foe ? range * 1.6 : p.sneaking ? range * 0.5 : range);
    if (prey) for (const q of g.mobs.list) if (q === m.foe || prey(q)) look(q, range);
    if (found) { if (!m.foe) m.say('alert'); m.foe = found; m.anger = Math.max(m.anger, 200); }
    return m.foe;
  }
  /** Seen a moment ago. */
  protected get clearly() { return this.m.anger > 188; }

  /** Strolls about, stands around and looks at things. */
  protected idle(reach = 10, often = 0.012): number {
    const { m, g } = this, r = g.rng, b = m.body;
    if (m.walking) return m.spec.walk;
    if (r.chance(often)) m.wander(reach);
    if (m.look <= 0 && r.chance(0.02)) m.watch(b.x + r.range(-6, 6), b.y + r.range(0, 1.5), b.z + r.range(-6, 6), r.int(20, 60));
    return 0;
  }
  /** Has set out after its human. */
  private heels = false;
  /** Stays close to its human, unless it was told to wait or somebody holds its rope. Returns -1 when it is free to do as it likes. */
  protected heel(who: Person | null, near = 5.5, far = 13): number {
    const { m, g } = this;
    if (!who || who.dead || m.sits || g.tethers.of(m)) { this.heels = false; return -1; }
    const to = who.body, d = this.dist(who);
    if (d > far && m.rejoin(who)) return 0;
    const enters = d <= near && m.enters(who);
    if (!enters && d <= near && !(this.heels && m.walking && d > 2.6)) { if (this.heels) { this.heels = false; m.halt(); } return -1; }
    this.heels = true;
    if (!enters && (!m.walking || (g.tick + m.id) % 10 === 0)) m.go(to.x, to.y, to.z, 400);
    return d > 8 ? m.spec.run : m.spec.run * 0.6;
  }
  /** Stays where it was told to, and looks around. */
  protected stay(): number {
    const { m, g } = this, r = g.rng, b = m.body, who = m.master;
    m.halt();
    if (m.look <= 0 && r.chance(0.02)) { if (who && this.dist(who) < 12 && r.chance(0.6)) m.watch(who.body.x, who.eyeY, who.body.z, r.int(40, 100)); else m.watch(b.x + r.range(-6, 6), b.y + r.range(0, 1.5), b.z + r.range(-6, 6), r.int(20, 60)); }
    return 0;
  }
  /** Runs from whatever scared it. Returns -1 when nothing did. */
  protected flee(): number { const { m } = this; if (!m.fear) return -1; if (!m.walking) m.wander(12, m.scared); return m.spec.run; }
  /** Finds its way to a place, and looks for a new one now and then because that moves. */
  protected follow(x: number, y: number, z: number) { const { m, g } = this, d = m.near({ x, y, z }); if (!m.walking || (g.tick + ((m.seed * 30) | 0)) % (d < 8 ? 8 : 20) === 0) m.go(x, y, z, d < 14 ? 500 : 800); }
  /** How often it has set out for a place without getting there. */
  protected tried = 0;
  /** On the way to a cell: true when it is there, null when there is no way. */
  protected reach([x, y, z]: Spot, near = 0.6): boolean | null {
    const { m, g } = this, b = m.body, dx = x + 0.5 - b.x, dz = z + 0.5 - b.z, d = Math.hypot(dx, dz), last = d < 1.9 && Math.abs(y - b.y) < 1.2;
    if (d < near && Math.abs(y - b.y) < 1.2) { this.tried = 0; m.halt(); return true; }
    if (m.walking) return false;
    if (last) { m.lean = [dx / d, dz / d]; m.face(x + 0.5, z + 0.5, 0.35); } // a path ends one step before its goal
    if ((g.tick + m.id) % 8) return false;
    if (++this.tried > 6) { this.tried = 0; return null; }
    if (!last) m.go(x, y, z, 800);
    return false;
  }
  /** Where it is going in a village, and the corner it makes for first. */
  private whither: Spot | null = null;
  private bend: Spot | null = null;
  /** The same as `reach` for a place that may be at the other end of a village: along the streets, from one corner to the next. */
  protected tread(v: Village | null, to: Spot, near = 0.6): boolean | null {
    if (!v) return this.reach(to, near);
    const { m, g, bend: c } = this, b = m.body, anew = !this.whither || this.whither.some((q, i) => q !== to[i]);
    if (anew || (c ? Math.hypot(c[0] + 0.5 - b.x, c[2] + 0.5 - b.z) < 2.4 : (g.tick + m.id) % 60 === 0 && Math.hypot(to[0] + 0.5 - b.x, to[2] + 0.5 - b.z) > 14)) {
      const next = onward(v, Math.floor(b.x), Math.floor(b.z), to[0], to[2], b.w > 1.1 ? 0 : (m.id % 3) - 1);
      this.whither = to;
      this.bend = next && this.level(next);
      if (this.bend) { this.tried = 0; m.go(...this.bend, 800); return false; }
    }
    if (!this.bend) return this.reach(to, near);
    if (this.reach(this.bend, 2) !== null) return false;
    this.whither = this.bend = null; // something is in the way
    return null;
  }
  /** Where one can stand there, or just above or below. */
  private level([x, y, z]: Spot): Spot { const { w, h } = this.m.body; for (const k of [0, 1, -1, 2, -2, 3, -3]) if (standable(this.ground, x, y + k, z, w > 1.1 ? 1 : 0, Math.ceil(h)) >= 0) return [x, y + k, z]; return [x, y, z]; }
  /** The floor of an open place somewhere around, big enough for it. */
  protected spot(c: { x: number; y: number; z: number }, reach: number, least = 0): Spot | null {
    const { m, g } = this, r = g.rng, b = m.body;
    for (let i = 0; i < 24; i++) {
      const x = Math.floor(c.x + r.range(-reach, reach)) + 0.5, z = Math.floor(c.z + r.range(-reach, reach)) + 0.5;
      if (!g.world.loaded(Math.floor(x), Math.floor(z)) || Math.hypot(x - c.x, z - c.z) < least) continue;
      for (let y = Math.floor(c.y) + 5; y > c.y - 8; y--) {
        const under = g.get(Math.floor(x), y - 1, Math.floor(z)) & 255;
        if (!B.SOLID[under]) { if (B.KIND[under] === 4) break; continue; }
        if (!free(g.get, x, y, z, b.w, b.h) || B.KIND[g.get(Math.floor(x), y, Math.floor(z)) & 255] === 4) break;
        return [x, y, z];
      }
    }
    return null;
  }
  /** How broad it is and where that begins: one that rides leans out over the side of whatever carries it. */
  private get span(): readonly [number, number] { const { on, body: b } = this.m; return on ? [Math.max(b.w, on.body.w), Math.min(b.y, on.body.y)] : [b.w, b.y]; }
  /** Takes whoever sits on it right up to somebody. */
  protected ferry(foe: Being): number {
    const { m } = this, b = m.body, f = foe.body, dx = f.x - b.x, dz = f.z - b.z, d = Math.hypot(dx, dz) || 1, level = Math.abs(f.y - b.y) < 2.5;
    if (d < (b.w + f.w) / 2 + 0.2 && level) { m.halt(); m.face(f.x, f.z, 0.2); return 0; }
    this.follow(f.x, f.y, f.z);
    if (!m.walking && level) { m.lean = [dx / d, dz / d]; m.face(f.x, f.z, 0.2); } // a path ends one step before its goal
    return m.spec.run * (d > 3 ? 0.85 : 0.5);
  }
  /** Runs up to somebody and strikes. */
  protected charge(foe: Being, { speed = this.m.spec.run, ticks = 12, wait = 20, reach = 0.75 } = {}): number {
    const { m } = this, b = m.body, f = foe.body, [w, y] = this.span, far = (w + f.w) / 2 + reach, flat = Math.hypot(f.x - b.x, f.z - b.z), level = f.y < b.y + b.h + 0.5 && f.y + f.h > y - 0.7;
    m.watch(f.x, f.y + f.h * 0.8, f.z);
    if (flat < far && level && !m.cooldown && !m.strike) { m.begin(ticks); m.cooldown = wait; }
    if (flat < far - 0.4 && level) { m.halt(); m.face(f.x, f.z, 0.4); return 0; }
    this.follow(f.x, f.y, f.z);
    if (!m.walking && level) m.lean = [(f.x - b.x) / (flat || 1), (f.z - b.z) / (flat || 1)]; // no way there that it knows of, but it can see them
    return speed;
  }
  /** Its blow lands if they are still within reach. */
  protected bite(foe: Being, amount: number, { push = 0.4, reach = 1, fire = 0, dose }: { push?: number; reach?: number; fire?: number; dose?: Dose } = {}): boolean {
    const { m, g } = this, b = m.body, f = foe.body, [w, y] = this.span;
    if (Math.hypot(f.x - b.x, f.z - b.z) > (w + f.w) / 2 + reach || f.y > b.y + b.h + 0.7 || f.y + f.h < y - 0.9) return false;
    const n = Math.max(0.5, amount + 3 * m.has('might') - 4 * m.has('weak')), from: [number, number] = [b.x, b.z];
    g.audio.voice(m.tongue, 'bite', b.x, b.y + b.h * 0.7, b.z, 1 / m.size);
    const hit = isMob(foe) ? foe.hurt(n, m, from, push * 0.8, { fire }) : foe.hurt(n, called(m.kind), { from, push, ...(fire ? { fire } : {}) });
    if (hit && dose) this.infect(foe, dose);
    if (!isMob(foe)) g.mobs.rally(foe, m);
    return hit;
  }
  protected infect(foe: Being, dose: Dose, share = 1) { if (isMob(foe)) foe.dose(dose, share, this.m); else foe.dose(dose, share, called(this.m.kind)); }
  /** Shoots or throws something so that it gets to where somebody is going to be. `up`, `out` and `side` (to its left): where it leaves the body. */
  protected hurl(shot: Pick<Shot, 'kind' | 'damage'> & Partial<Shot>, foe: Being, speed: number, { up = 0.8, out = 0.4, side = 0, spread = 0.03, lead = 0.7, aim = 0.55 } = {}) {
    const { m, g } = this, b = m.body, f = foe.body, r = g.rng, x = b.x + Math.sin(m.yaw) * out + Math.cos(m.yaw) * side, y = b.y + b.h * up, z = b.z + Math.cos(m.yaw) * out - Math.sin(m.yaw) * side, fall = FALLS[shot.kind];
    const far = Math.hypot(f.x - x, f.y + f.h * aim - y, f.z - z), time = Math.max(1, far / speed), go = Math.min(1, lead) * time, still = isMob(foe) ? 1 : 0.8;
    const dx = f.x + f.vx * go * still - x, dz = f.z + f.vz * go * still - z, dy = f.y + f.h * aim - y;
    g.things.shoot({ x, y, z, vx: dx / time + r.range(-spread, spread), vy: dy / time + (fall * time) / 2 + r.range(-spread, spread) * 0.6, vz: dz / time + r.range(-spread, spread), by: m, keep: false, ...shot });
  }
}

const WAYS = 16;
/** One that moves through the open by itself, in the air or in the water. */
export abstract class Rover extends Wit {
  /** How quickly it takes up another course, 0..1, how fast it turns its body, and how close to a goal it begins to slow down. */
  protected agile = 0.14;
  protected turns = 0.2;
  protected ease = 0.2;
  protected goal: Spot | null = null;
  /** Ticks until it wants to go somewhere else. */
  protected bored = 0;
  /** A point it makes for first because something is in the way. */
  private detour: Spot | null = null;
  private left = 0;
  private best = Infinity;
  protected stuck = 0;

  override readonly nimble: boolean = true;

  /** Is this a place it could be in? */
  protected abstract open(x: number, y: number, z: number): boolean;
  /** Decides what to do and does it, by way of `steer`. */
  protected abstract rove(): void;

  override move(): boolean {
    const { m, g } = this, b = m.body;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    if (!g.world.loaded(Math.floor(b.x), Math.floor(b.z))) return true;
    sense(g.get, b, 0.004);
    this.rove();
    b.fallen = b.landed = 0;
    return true;
  }
  /** Kept on a rope, it stays near the other end. */
  protected led(): boolean {
    const { m, g } = this, rope = g.tethers.of(m);
    if (!rope) return false;
    const to = g.tethers.place(rope.a === m ? rope.b : rope.a);
    if (m.near(to) > 3.4) { this.wend(to.x, to.y + 0.6, to.z, Math.max(3, m.spec.walk * 1.5)); return true; }
    if (this.goal && Math.hypot(this.goal[0] - to.x, this.goal[1] - to.y, this.goal[2] - to.z) > 3) this.goal = null;
    return false;
  }
  /** Somewhere within reach of a place, or null when there is nothing that suits it. */
  protected dream(x: number, y: number, z: number, reach: number, high = reach * 0.5): Spot | null {
    const { m, g } = this, r = g.rng, b = m.body;
    for (let i = 0; i < 12; i++) {
      const X = x + r.range(-reach, reach), Y = clamp(y + r.range(-high, high), 2, 250), Z = z + r.range(-reach, reach);
      if (this.open(X, Y, Z) && clear(g.get, b.x, b.y + b.h / 2, b.z, X, Y, Z)) return [X, Y, Z];
    }
    return null;
  }
  /** On the way to wherever it dreamt of. Returns false when it needs a new dream. */
  protected toGoal(speed: number): boolean {
    if (!this.goal || --this.bored < 0) { this.goal = null; return false; }
    if (this.steer(...this.goal, speed) < Math.max(0.6, this.m.body.w) || this.stuck > 3) { this.goal = null; this.stuck = 0; }
    return true;
  }
  /** Somewhere not too far, and so high above the ground there. */
  protected above(x: number, y: number, z: number, reach: number, low: number, high: number): Spot | null {
    const { m, g } = this, r = g.rng, b = m.body;
    for (let i = 0; i < 12; i++) {
      const X = x + r.range(-reach, reach), Z = z + r.range(-reach, reach), cx = Math.floor(X), cz = Math.floor(Z);
      let Y = Math.floor(y + 3);
      for (let k = 0; k < 40 && Y > 2; k++, Y--) { const id = g.get(cx, Y - 1, cz) & 255; if (B.SOLID[id] || B.KIND[id] === 4) break; }
      Y += r.range(low, high) + b.h / 2;
      if (this.open(X, Y, Z) && clear(g.get, b.x, b.y + b.h / 2, b.z, X, Y, Z)) return [X, Y, Z];
    }
    return null;
  }
  /** The same behind something that moves, with whatever is in the way left to that. */
  protected trail(x: number, y: number, z: number, speed: number): number { this.best = Infinity; this.detour = null; return this.steer(x, y, z, speed); }
  /** On the way to somebody or something that may be in another room. Returns how far it is. */
  protected wend(x: number, y: number, z: number, speed: number): number { return this.steer(x, y, z, speed); }
  /** Comes to rest where it is. */
  protected hover() { const { m, g } = this, b = m.body; b.vx *= 0.88; b.vy *= 0.88; b.vz *= 0.88; moveBy(g.get, b, b.vx, b.vy, b.vz); }

  /** One tick on the way to a place at so many metres a second, around whatever stands there. Returns how far it is. */
  protected steer(x: number, y: number, z: number, speed: number, face = true): number {
    const { m, g } = this, b = m.body, r = g.rng, half = b.h / 2, mid = b.y + half, far = Math.hypot(x - b.x, y - mid, z - b.z), fast = (speed / 20) * (1 + 0.2 * m.has('swift')) * (m.has('slow') ? 0.6 : 1);
    // no closer than a second ago? Then around it
    if (far < this.best - 0.25 || far > this.best + 6) { this.best = far; this.stuck = 0; this.left = 0; }
    else if (++this.left > 24) {
      this.left = 0; this.stuck++;
      let score = Infinity;
      for (let i = 0; i < WAYS; i++) {
        const a = r.range(0, 6.28), d = r.range(1, 5) + b.w, px = b.x + Math.cos(a) * d, py = clamp(mid + r.range(-3, 4), 1, 250), pz = b.z + Math.sin(a) * d;
        if (!this.open(px, py, pz) || !clear(g.get, b.x, mid, b.z, px, py, pz)) continue;
        const k = Math.hypot(x - px, y - py, z - pz) + (clear(g.get, px, py, pz, x, y, z) ? 0 : 9) + r.next();
        if (k < score) { score = k; this.detour = [px, py, pz]; }
      }
    }
    if (this.detour && (Math.hypot(this.detour[0] - b.x, this.detour[1] - mid, this.detour[2] - b.z) < 0.5 + b.w * 0.5 || r.chance(0.015))) { this.detour = null; this.best = far; }
    const [X, Y, Z] = this.detour ?? [x, y, z], dx = X - b.x, dy = Y - mid, dz = Z - b.z, d = Math.hypot(dx, dy, dz) || 1e-6, v = Math.min(fast, d * this.ease) / d;
    b.vx += (dx * v - b.vx) * this.agile; b.vy += (dy * v - b.vy) * this.agile; b.vz += (dz * v - b.vz) * this.agile;
    this.keep();
    moveBy(g.get, b, b.vx, b.vy, b.vz);
    if (b.hitSide && !this.detour && this.left > 8) b.vy += 0.02;
    if (face && Math.hypot(b.vx, b.vz) > 0.008) m.yaw += clamp(angleDelta(m.yaw, Math.atan2(b.vx, b.vz)), -this.turns, this.turns);
    return far;
  }
  /** Stays in its element. */
  protected keep() {}
}

/** Something with fins. */
export abstract class Swimmer extends Rover {
  /** Ticks out of the water, and for how many it can bear that. */
  protected dry = 0;
  protected breath = 300;
  /** Jumps clear of the water when it is fast. */
  protected leaps = false;

  protected open(x: number, y: number, z: number) { const { get } = this.g, X = Math.floor(x), Z = Math.floor(z); return (get(X, Math.floor(y), Z) & 255) === B.WATER; }
  override move(): boolean {
    const { m, g } = this, b = m.body;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    if (!g.world.loaded(Math.floor(b.x), Math.floor(b.z))) return true;
    sense(g.get, b, 0.004);
    if (b.wet > b.h * 0.45) { this.dry = 0; this.rove(); } else if (this.leaps && !b.onGround && this.dry < 40) { this.dry++; this.fly(); } else this.ashore();
    b.fallen = b.landed = 0;
    return true;
  }
  /** In a leap. */
  private fly() { const { m, g } = this, b = m.body; b.vy -= 0.045; moveBy(g.get, b, b.vx, b.vy, b.vz); if (Math.hypot(b.vx, b.vz) > 0.02) m.yaw += clamp(angleDelta(m.yaw, Math.atan2(b.vx, b.vz)), -0.2, 0.2); }
  /** Out of the water it flops about until it is back in, or dies. */
  protected ashore() {
    const { m, g } = this, b = m.body, r = g.rng;
    if (++this.dry > this.breath && this.dry % 20 === 0) m.hurt(1, null, null, 0);
    if (b.onGround && r.chance(0.13)) { b.vy = 0.34; b.vx = r.range(-0.13, 0.13); b.vz = r.range(-0.13, 0.13); m.yaw += r.range(-1.2, 1.2); g.audio.play('flop', b.x, b.y, b.z, 0.3); }
    travel(g.get, b, { wx: 0, wz: 0, speed: 0, air: 0, jump: false, sneak: false, step: 0 });
  }
  /** Metres of water above its back, counted up to `most`. */
  protected under(most = 2): number {
    const { m, g } = this, b = m.body, x = Math.floor(b.x), z = Math.floor(b.z), top = b.y + b.h;
    let y = Math.floor(top), v = g.get(x, y, z);
    if ((v & 255) !== B.WATER) return Math.min(0, b.wet - b.h);
    while (y - top < most) { const up = g.get(x, y + 1, z); if ((up & 255) !== B.WATER) break; v = up; y++; }
    return y + fluidLevel(g.get, x, y, z, v) - top;
  }
  protected override keep() {
    const b = this.m.body;
    if (b.vy <= 0 || this.leaps) return;
    const under = this.under(1);
    if (under < 0.15) b.vy *= under < 0 ? -0.2 : 0.3; // not out into the air
  }
  /** The nearest water. */
  protected pool(): Spot | null {
    const { m, g } = this, b = m.body, X = Math.floor(b.x), Y = Math.floor(b.y), Z = Math.floor(b.z);
    for (let k = 1; k < 18; k++) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28 + m.seed, x = X + Math.round(Math.sin(a) * k), z = Z + Math.round(Math.cos(a) * k); for (let y = Y + 1; y > Y - 5; y--) if ((g.get(x, y, z) & 255) === B.WATER && !B.SOLID[g.get(x, y + 1, z) & 255]) return [x + 0.5, y, z + 0.5]; }
    return null;
  }
}

/** Something with wings, or simply lighter than air. */
export abstract class Flyer extends Rover {
  protected readonly airway = new Airway();
  protected open(x: number, y: number, z: number) { const v = this.g.get(Math.floor(x), Math.floor(y), Math.floor(z)), id = v & 255; return (!B.SOLID[id] || B.ajar(v)) && B.KIND[id] !== 4; }
  protected override wend(x: number, y: number, z: number, speed: number): number {
    const { m, g } = this, b = m.body, via = this.airway.via(g.get, b, x, y, z, g.tick);
    if (!via) return this.steer(x, y, z, speed);
    this.trail(...via, speed);
    return Math.hypot(x - b.x, y - b.y - b.h / 2, z - b.z);
  }
  protected override keep() {
    const b = this.m.body, ahead = this.g.get(Math.floor(b.x + b.vx * 6), Math.floor(b.y - 0.4), Math.floor(b.z + b.vz * 6)) & 255;
    if (B.KIND[ahead] === 4 && b.vy < 0.03) b.vy += 0.03; // never low over water
  }
  /** Only comes for the night. */
  protected readonly nightly: boolean = false;
  override get afield() { return this.nightly && this.g.sunny && !this.stays; }
  /** Where it makes for once it has set off. */
  private exit: Spot | null = null;
  /** When the sun is up, those that only come for the night mind nobody any more and fly off: away from whoever is nearest then, and straight on from there. */
  protected leaves(): boolean {
    const { m, g } = this, b = m.body;
    if (!this.afield) { this.exit = null; return false; }
    m.appease();
    if (!this.exit) {
      const p = g.nearest(b).body, a = Math.hypot(b.x - p.x, b.z - p.z) > 1 ? Math.atan2(b.z - p.z, b.x - p.x) : m.seed * 6.28;
      this.exit = [b.x + Math.cos(a) * 400, Math.min(b.y + 150, 230), b.z + Math.sin(a) * 400];
    }
    if (this.steer(...this.exit, m.spec.run) < 9) this.exit = null;
    return true;
  }
  override move(): boolean {
    const { m, g } = this, b = m.body;
    // gone once nobody sees it any more, or where the world ends
    if (this.afield && (g.distance(b.x, b.z) > 112 || !g.world.loaded(Math.floor(b.x + b.vx * 12), Math.floor(b.z + b.vz * 12)))) m.lost = true;
    return super.move();
  }
  /** How far it is down to the ground or the water, at most `most`. */
  protected height(most = 40): number { const b = this.m.body, x = Math.floor(b.x), z = Math.floor(b.z), y = Math.floor(b.y); for (let k = 1; k < most; k++) { const id = this.g.get(x, y - k, z) & 255; if (B.SOLID[id] || B.KIND[id] === 4) return b.y - (y - k + 1); } return most; }
}
