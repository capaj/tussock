import { angleDelta, clamp } from '../../core/math.ts';
import { seatAt, upFrom } from '../../game/furnish.ts';
import type { Stack } from '../../game/inventory.ts';
import { free } from '../../game/physics.ts';
import { FACING, pos, unX, unY, unZ } from '../../game/places.ts';
import { REACH } from '../../game/posts.ts';
import type { Person, Stage } from '../../game/stage.ts';
import { COIN, JOBS, RANKS, RUSTIC, STEPS, TITLE, entry, trades, type Job } from '../../game/trades.ts';
import * as B from '../../world/blocks.ts';
import type { Ruin } from '../../world/gen/ruins.ts';
import { homesteadAt } from '../../world/gen/structures.ts';
import { VILLAGES, villageIn, type Village } from '../../world/gen/villages.ts';
import { FAR, type Act } from '../acts.ts';
import { SITS, berthAt, berthOf, clash, clearOf, takenAround, type Berth } from '../berth.ts';
import { SEAT } from '../bodies/people.ts';
import { HIPS } from '../bodies/stance.ts';
import { soft } from '../bodies/timing.ts';
import { handy, isDoor } from '../doors.ts';
import { Doer, LOADS, type Actor, type Errand, type Occasion, type Party, type Perch, type Steps } from '../errands.ts';
import { ERRANDS } from '../errands/all.ts';
import { TRADES } from '../errands/trades.ts';
import type { Place } from '../haunts.ts';
import type { Deed, Mob } from '../mobs.ts';
import { standable } from '../path.ts';
import type { MobKey } from '../species.ts';
import { Wit, isMob, type Being, type Spot } from '../wit.ts';
import { whither } from './water.ts';

/** Those who live by robbing others, and whatever does their bidding. */
const GANG = new Set<string>(['bandit', 'marauder', 'warlock', 'imp', 'war_ox']);
export const gang = (q: Mob) => GANG.has(q.kind);
/** Those and the witches who come along with them. Whatever one of them does to another by mistake, nobody holds it against them. */
export const ally = (q: Mob) => gang(q) || q.kind === 'witch';
/** From how far away somebody makes the people of this world run. */
const dread = (q: Mob) => (q.dead || !q.spec.hostile ? 0 : gang(q) ? 14 : q.spec.undead ? 9 : q.kind === 'spider' || q.kind === 'cave_spider' ? 7 : 0);
/** Ticks for which somebody who was struck wants nothing to do with whoever did it. */
const SULKS = 4800;
/** Ticks until they greet the same person again. */
const HAILS = 3600;

const SIDES4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** A place on the floor to sit: the cell, and where exactly in it and which way. */
export interface Seat { cell: Spot; at: Berth }
/** Something to pass the time with, and what they have in their hands for it, null = nothing. */
export type Pastime = readonly [act: Act, thing: string | null];
/** From how many metres on it makes no difference any more how far away the others sit, and how long it takes before somebody who found no place looks for one again. */
const AMPLE = 2.6, AGAIN = 60;

/** Somebody one can talk to, with things to sell. */
export abstract class Merchant extends Wit {
  override readonly props = true;
  /** What they have learnt from trading, and how often each of their offers was taken since they last got new goods. */
  protected skill = 0;
  protected used: number[] = [];
  /** Which half of which day that was. */
  protected period = -1;
  /** Somebody broke the spell they were under; and ticks for which they are grateful for something else. */
  cured = 0;
  glad = 0;
  /** Who talks to them, for how many more ticks they listen, and for how many they show what they have just sold. */
  protected partner: Person | null = null;
  protected chat = 0;
  private shows = 0;
  /** Ticks until they get up again after a blow that would have been their last. Nobody touches them meanwhile. */
  protected faint = 0;
  private sulks = 0;
  constructor(m: Mob, g: Stage) {
    super(m, g);
    this.ground = handy(g);
    m.gift = [0, 0];
    m.collar = 0;
  }
  abstract override get job(): Job;
  override get wares() { return trades(this.job, this.m.seed); }
  get rank(): number { let r = 0; while (r < RANKS.length - 1 && this.skill >= STEPS[r + 1]!) r++; return r; }
  /** Lies on the ground and has given up for now. */
  get down() { return this.faint > 0; }
  /** Is grateful for that many ticks. */
  thank(ticks: number) { this.glad = Math.max(this.glad, ticks); this.tally(); }
  /** Has no time for a chat. */
  get busy() { return this.partner !== null || this.faint > 0 || this.m.fear > 0; }

  // ------------------------------------------------------------ trading

  /** Lets everybody know how things stand. */
  protected tally() {
    const { m, rank } = this, from = STEPS[rank]!, next = STEPS[rank + 1];
    const out = this.wares.reduce((bits, t, i) => bits | ((this.used[i] ?? 0) >= t.uses ? 1 << i : 0), 0);
    m.gift = entry({ out, rank, way: next === undefined ? 1 : (this.skill - from) / (next - from) });
    m.collar = (m.collar & ~3) | clamp(this.cured + (this.glad > 0 ? 1 : 0), 0, 3);
  }
  /** Twice a day there are new goods. */
  protected restock() {
    const now = this.g.days * 2 + (this.g.clock > 6000 ? 1 : 0);
    if (this.period !== now) { if (this.period >= 0) this.used = []; this.period = now; }
  }
  override accepts(_key: string, _who: Person): Deed | null { const { m } = this; return m.graze > 0.5 || m.anger || m.grow ? null : 'ask'; }
  override given(what: Deed, _s: Stack | null, who: Person): boolean {
    const { m } = this;
    if (what !== 'ask') return false;
    if (m.aim === who) return true;
    if (this.partner !== who) m.say('idle');
    this.partner = who;
    this.chat = 160;
    return true;
  }
  override deal(i: number, who: Person, most = 1): number {
    const { m, g, rank } = this, b = m.body, t = this.wares[i], n = t ? Math.min(most, t.uses - (this.used[i] ?? 0)) : 0;
    if (!t || t.rank > rank || n <= 0 || this.accepts('', who) !== 'ask' || m.aim === who) return 0;
    this.used[i] = (this.used[i] ?? 0) + n;
    this.skill += t.xp * n;
    this.partner = who;
    this.chat = Math.max(this.chat, 120);
    m.held = t.get.key;
    this.shows = 50;
    const up = this.rank > rank;
    g.audio.play('coin', b.x, b.y + 1.2, b.z, 0.6);
    g.things.shed(b.x + Math.sin(m.yaw) * 0.6, b.y + 0.9, b.z + Math.cos(m.yaw) * 0.6, g.rng.int(3 * n, 6 * n) + (up ? 5 : 0));
    if (up) {
      g.fx.sparkle(b.x, b.y + 1.5, b.z, 16, [0.7, 1.6, 0.4]);
      g.audio.play('cured', b.x, b.y + 1.4, b.z, 0.5);
      who.hear(`The ${(this.roleTitle ?? TITLE[this.job]).toLowerCase()} has learnt something and is ${RANKS[this.rank] === 'Apprentice' || RANKS[this.rank] === 'Expert' ? 'an' : 'a'} ${RANKS[this.rank]!.toLowerCase()} now`);
    }
    this.tally();
    return n;
  }
  /** Stops for whoever talks to them. Returns -1 when nobody does. */
  protected attend(): number {
    const { m, g } = this, p = this.partner;
    if (this.shows && --this.shows === 0) m.held = null;
    if (!p) return -1;
    if (--this.chat <= 0 || p.dead || !g.people.includes(p) || this.dist(p) > 8) { this.partner = null; this.chat = 0; m.begs = false; return -1; }
    m.halt();
    if (!this.perch) { m.sits = false; m.face(p.body.x, p.body.z, 0.25); } // whoever sits on a chair stays there
    m.watch(p.body.x, p.eyeY, p.body.z);
    m.begs = true;
    return 0;
  }

  /** When they have greeted whom last, to whom they wave at the moment, and for how many more ticks. */
  private readonly hailed = new WeakMap<Person, number>();
  private hails: Person | null = null;
  private waves = 0;
  /** Lifts a hand when somebody comes by whom they have not seen for a while. Returns -1 when nobody does, or they have their hands full, unless `full` says that this is no excuse. */
  protected greet(full = false): number {
    const { m, g } = this;
    if (!this.waves) {
      if (!this.beat || (m.held && !full) || m.sits || m.act !== 'none') return -1;
      const p = g.people.find((q) => !q.dead && m.aim !== q && this.dist(q) < 5.5 && g.tick - (this.hailed.get(q) ?? -Infinity) > HAILS && this.sees(q));
      if (!p) return -1;
      this.hailed.set(p, g.tick);
      this.hails = p; this.waves = 34;
      m.say('idle');
    }
    const p = this.hails!;
    if (--this.waves <= 0 || p.dead) { this.waves = 0; this.hails = null; return -1; }
    m.halt();
    m.face(p.body.x, p.body.z, 0.2); m.watch(p.body.x, p.eyeY, p.body.z);
    m.begs = false; m.act = 'wave';
    return 0;
  }

  /** Do they pass the time with something? */
  private passes = false;
  /** What they do is said anew in every tick, and as long as nobody says anything they do nothing and have in their hands what they always have. */
  protected anew(own: string | null = null) { const { m } = this; m.act = 'none'; if (this.passes && !this.shows) m.held = own; this.passes = false; }
  /** Once in so many ticks they do one of these things for a while, each of them at another time and in another order. False in between. */
  protected pass(list: readonly Pastime[], every: number, long: number): boolean {
    const { m, g } = this, t = g.tick + m.id * 331;
    if (t % every >= long) return false;
    const [act, thing] = list[(Math.floor(t / every) + m.id * 5) % list.length]!;
    m.halt();
    m.begs = false; m.act = act; m.held = thing;
    return (this.passes = true);
  }

  // ------------------------------------------------------------ sitting down

  /** Where they sit when it gets late, or are going to. */
  protected seat: Seat | null = null;
  /** Ticks for which they have shuffled about to get into place, and until when it is no use to look for another one. */
  private shuffled = 0;
  private full = 0;
  override get claim(): Berth | null { return this.seat?.at ?? null; }
  /**
   * The best place on one of these cells where nobody gets in the way of somebody else: away from the others as long as there is room, and next
   * to them when there is not; with a wall behind, a view ahead, and not where people get out of bed or up from a chair. Somebody who sits in
   * the middle of a cell with their legs stretched out needs more than that, so they move back a little. Then all of them fits in.
   */
  protected pick(cells: readonly Spot[]): Seat | null {
    if (!cells.length) return null;
    const { m, g } = this, { get } = g, b = m.body, taken = takenAround(g, m, { x: cells[0]![0], z: cells[0]![2] }, 24), [front, back] = SITS[m.kind]!, off = ((front - back) / 2) * m.big, solid = (x: number, y: number, z: number) => !!B.SOLID[get(x, y, z) & 255];
    let best = -Infinity, found: Seat | null = null;
    for (const cell of cells) {
      const [x, y, z] = cell, near = taken.reduce((d, o) => (Math.abs(o.y - y) < 2 ? Math.min(d, Math.hypot(o.x - x - 0.5, o.z - z - 0.5)) : d), AMPLE);
      const awkward = SIDES4.reduce((n, [dx, dz]) => { const id = get(x + dx, y, z + dz) & 255, s = seatAt(get, x + dx, y, z + dz); return n + (isDoor(id) ? 4 : id === B.BED ? 1.5 : s && (s.turn === null || (Math.round(Math.sin(s.turn)) === -dx && Math.round(Math.cos(s.turn)) === -dz)) ? 1.5 : 0); }, 0);
      const good = near * 2 - awkward - Math.min(8, Math.hypot(x + 0.5 - b.x, z + 0.5 - b.z)) * 0.12 + g.rng.next();
      for (const [dx, dz] of SIDES4) {
        const score = good + (solid(x - dx, y, z - dz) ? 1.2 : 0) + (solid(x + dx, y, z + dz) ? 0 : 1.6);
        if (score <= best) continue;
        const at = berthAt(m, x + 0.5 - dx * off, y, z + 0.5 - dz * off, Math.atan2(dx, dz))!;
        if (clearOf(taken, at)) { best = score; found = { cell, at }; }
      }
    }
    return found;
  }
  /** Looks for one, but not all the time while there is none. */
  protected look(find: () => Seat | null): Seat | null {
    const { g } = this;
    if (this.seat || g.tick < this.full) return this.seat;
    this.seat = find();
    if (!this.seat) this.full = g.tick + AGAIN;
    return this.seat;
  }
  /** The cells close by on which somebody can stand. */
  protected around(reach = 3): Spot[] {
    const b = this.m.body, X = Math.floor(b.x), Y = Math.floor(b.y + 0.1), Z = Math.floor(b.z), out: Spot[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) if (this.fits(X + dx, Y + dy, Z + dz)) out.push([X + dx, Y + dy, Z + dz]);
    return out;
  }
  protected fits(x: number, y: number, z: number) { const { get } = this.g; return standable(this.ground, x, y, z, 0, 2) === 0 && (get(x, y, z) & 255) !== B.BED && !isDoor(get(x, y, z)); }
  /** Goes there, turns around and sits down, and moves back if somebody pushes them. True once they sit, null when they cannot get there. */
  protected settleOn({ cell, at }: Seat): boolean | null {
    const { m } = this, b = m.body, dx = at.x - b.x, dz = at.z - b.z, d = Math.hypot(dx, dz), turn = angleDelta(m.yaw, at.yaw), level = Math.abs(cell[1] - b.y) < 0.7;
    if (m.sits && d < 0.45 && level) {
      m.halt();
      if (d > 0.02) { b.vx += dx * 0.08; b.vz += dz * 0.08; }
      m.yaw += clamp(turn, -0.15, 0.15);
      return true;
    }
    m.sits = false;
    if (d > 0.7 || !level) { const there = this.reach(cell); if (!there) { this.shuffled = 0; return there; } }
    // the last bit they shuffle into place
    m.halt();
    const k = Math.min(1, 0.06 / (d || 1));
    b.vx = dx * k; b.vz = dz * k;
    m.yaw += clamp(turn, -0.25, 0.25);
    if (d < 0.05 && level && b.onGround && Math.abs(turn) < 0.1) { b.vx = b.vz = 0; this.shuffled = 0; m.sits = true; m.high = 0; return true; }
    if (++this.shuffled > 80) { this.shuffled = 0; return null; }
    return false;
  }

  /** The chair, the edge or the spot on which they sit, apart from the one they have chosen for the night. */
  perch: Perch | null = null;
  /** They have come back from wherever they were put away. */
  private wakes = false;
  /** Is it still there, and theirs? */
  private holds(p: Perch): boolean {
    const { g } = this, { cell, from, high } = p;
    if (!cell) return B.SOLID[g.get(Math.floor(from[0]), Math.floor(from[1] - 0.05), Math.floor(from[2])) & 255] === 1;
    const s = seatAt(g.get, ...cell), [x, y, z] = cell;
    return !!s && Math.abs(s.y - y - high) < 0.01 && Math.hypot(s.x - p.x, s.z - p.z) < 0.01 && (s.turn === null || Math.abs(angleDelta(s.turn, p.yaw)) < 0.01) && !g.people.some(({ body: b, dead }) => !dead && Math.floor(b.x) === x && Math.floor(b.z) === z && Math.abs(b.y - y) < 1.2);
  }
  /** Slides onto the seat and off again. Meanwhile they go on with whatever they do there. */
  override move(): boolean {
    const { m, g } = this, b = m.body;
    if (this.wakes) { this.wakes = false; const s = seatAt(g.get, Math.floor(b.x), Math.floor(b.y + 0.01), Math.floor(b.z)); if (s) b.put(...upFrom(g.get, s, m.yaw + Math.PI)); }
    const p = this.perch;
    if (!p) return false;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    b.vx = b.vy = b.vz = 0;
    b.fallen = b.landed = 0;
    b.onGround = true;
    if (!p.leaves) { this.live(); m.halt(); m.lean = null; }
    if (this.perch !== p) return !!this.perch;
    if (m.fear || (this.beat && !this.holds(p))) p.leaves = true;
    if (p.leaves && p.cell && !free(g.get, ...p.from, b.w, b.h)) { const s = seatAt(g.get, ...p.cell); if (s) p.from = upFrom(g.get, s, m.yaw + Math.PI); } // somebody has put something there meanwhile
    p.on = clamp(p.on + (p.leaves ? -1 : 1) * (m.fear ? 0.34 : 0.09), 0, 1);
    const k = soft(p.on);
    b.x = p.from[0] + (p.x - p.from[0]) * k; b.y = p.from[1] + (p.y - p.from[1]) * k; b.z = p.from[2] + (p.z - p.from[2]) * k;
    if (!p.leaves) m.yaw += clamp(angleDelta(m.yaw, p.yaw), -0.3, 0.3);
    m.high = p.high;
    m.sits = p.on > (p.leaves ? 0.75 : 0.25);
    if (p.leaves && p.on <= 0) this.perch = null;
    return true;
  }
  /** Drops whatever they are about. */
  stop() {}
  override fell() { this.stop(); this.m.act = 'none'; }
  /** Is on their feet again at once. */
  protected tumble() { const { perch: p, m } = this; if (!p) return; this.perch = null; m.sits = false; m.high = 0; m.body.put(...p.from); }

  // ------------------------------------------------------------ trouble

  override pulse() {
    const { m, g } = this;
    if (this.beat) this.tally();
    if (this.glad) this.glad--;
    if (this.sulks && --this.sulks === 0) m.aim = null;
    if (m.hp < m.full && !this.faint && (g.tick + m.id) % 240 === 0) m.hp = Math.min(m.full, m.hp + 1);
    if (m.walking) this.handle();
  }
  /** Opens the doors on their way. */
  private handle() {
    const { m, g } = this, b = m.body, y = Math.floor(b.y + 0.3), sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
    for (const d of [0, 0.7, 1.3]) { const x = Math.floor(b.x + sin * d), z = Math.floor(b.z + cos * d); if (isDoor(g.get(x, y, z))) { g.mobs.doors.pass(x, y, z); return; } }
  }
  /** Whoever comes too close and means no good, or null. */
  protected menace(): Mob | null {
    let best = Infinity, found: Mob | null = null;
    for (const q of this.g.mobs.list) { const reach = dread(q); if (!reach) continue; const d = this.dist(q); if (d < reach && d < best && this.sees(q)) { best = d; found = q; } }
    return found;
  }
  /** Runs from them, arms in the air, home if that is not where they come from. Returns -1 when all is well. */
  protected panic(): number {
    const { m } = this, b = m.body;
    if (this.beat) {
      const q = this.menace();
      if (q) {
        if (!m.fear) { m.say('alert'); m.sits = m.begs = false; m.held = null; m.act = 'none'; this.partner = null; }
        if (!m.fear || !m.walking) m.scare(q.body.x, q.body.z, 60); else m.fear = Math.max(m.fear, 60);
        m.anger = Math.max(m.anger, 40);
      }
    }
    if (!m.fear) return -1;
    if (!m.walking) {
      const at = this.refuge(), from = m.scared, near = Math.hypot(from.x - b.x, from.z - b.z);
      const ahead = at ? ((at[0] + 0.5 - b.x) * (from.x - b.x) + (at[2] + 0.5 - b.z) * (from.z - b.z)) / ((Math.hypot(at[0] + 0.5 - b.x, at[2] + 0.5 - b.z) || 1) * (near || 1)) : 1, far = at ? m.near({ x: at[0] + 0.5, y: at[1], z: at[2] + 0.5 }) : Infinity;
      if (at && far < 1.2) return 0; // inside, as far as it goes
      if (at && far < 40 && (ahead < 0.35 || far < near * 0.6)) m.go(at[0], at[1], at[2], 800); else m.wander(12, from);
    }
    return m.spec.run;
  }
  /** Where they would be safe. */
  protected refuge(): Spot | null { return null; }
  /** No creature ever takes the life of one of them. Those who are at their last lie down, and are left alone until they feel better. */
  override ward(harm: number, by: Being | null): number {
    const { m, g } = this, b = m.body;
    if (!by || !isMob(by)) return harm;
    if (this.faint) return 0;
    if (harm < m.hp) return harm;
    m.appease();
    this.stop();
    this.tumble();
    this.partner = null;
    m.act = 'none';
    if (by.spec.undead && m.kind === 'settler') { // rises again as one of the dead, but not for good
      const k = g.mobs.become(m, 'moonstruck');
      k.foe = null; k.anger = 0; k.hp = k.full;
      if (k.wit) k.wit.stays = true;
      g.fx.smoke(b.x, b.y + 1, b.z, 10, 0.2);
      g.audio.play('cure', b.x, b.y + 1, b.z, 0.6);
      return 0;
    }
    this.faint = 500;
    m.hp = 1;
    m.fear = 0;
    m.hurtTime = 10;
    m.held = null;
    m.begs = false;
    m.sits = true;
    m.say('hurt');
    return 0;
  }
  /** Lies low. Returns -1 when there is no need to. */
  protected recover(): number {
    const { m } = this;
    if (!this.faint) return -1;
    m.halt();
    m.sits = true;
    m.high = 0;
    m.act = 'swoon';
    if (--this.faint === 0) { m.sits = false; m.hp = Math.max(m.hp, m.full / 2); }
    return 0;
  }
  override struck(by: Being): boolean {
    const { m, g } = this, f = by.body;
    m.scare(f.x, f.z, 120);
    m.anger = Math.max(m.anger, 80);
    m.sits = m.begs = false;
    m.held = null;
    m.act = 'none';
    this.partner = null;
    if (!isMob(by) && !by.creative) { m.aim = by; this.sulks = SULKS; by.hear(`The ${(this.roleTitle ?? TITLE[this.job]).toLowerCase()} will not talk to you for a while`); }
    for (const q of g.mobs.list) {
      if (q === m || q.dead || m.near(q.body) > 20) continue;
      if (q.wit instanceof Merchant && q.kind === m.kind) { if (m.near(q.body) < 10) q.scare(f.x, f.z, 60); } else if (q.kind === 'iron_golem') q.wit?.struck(by); // it takes such things personally
    }
    return true;
  }

  override save(): Record<string, number> { const s: Record<string, number> = { skill: this.skill, period: this.period, cured: this.cured, glad: this.glad }; this.used.forEach((n, i) => { if (n) s[`u${i}`] = n; }); return s; }
  override resume(s: Record<string, number>) {
    this.skill = Math.max(0, s.skill ?? 0); this.period = s.period ?? -1; this.cured = clamp(s.cured ?? 0, 0, 3); this.glad = Math.max(0, s.glad ?? 0);
    this.used = Array.from({ length: 10 }, (_, i) => Math.max(0, s[`u${i}`] ?? 0));
    this.m.held = null;
    this.m.sits = false;
    this.wakes = true;
    this.tally();
  }
}

// ------------------------------------------------------------------ those who live here

/** Where somebody works and what with. */
interface Work { at: ReadonlySet<number>; tool: string; /** How far from home. */ reach: number; /** Only under the open sky. */ open?: boolean }
const among = (...ids: number[]): ReadonlySet<number> => new Set(ids);
const WORKS: Record<(typeof JOBS)[number], Work> = {
  farmer: { at: among(B.WHEAT, B.COMPOSTER), tool: 'iron_hoe', reach: 14 },
  fisher: { at: among(B.WATER), tool: 'rod', reach: 24 },
  smith: { at: among(B.ANVIL, B.FORGE, B.WHETSTONE, B.KILN), tool: 'iron_blade', reach: 12 },
  scribe: { at: among(B.BOOKSHELF, B.RUNE_TABLE, B.WORKBENCH), tool: 'book', reach: 12 },
  weaver: { at: among(B.WOOL, B.WORKBENCH, B.CRATE), tool: 'twine', reach: 12 },
  mason: { at: among(B.RUBBLE, B.MOSSY_RUBBLE, B.BRICK, B.PLASTER, B.ASHLAR), tool: 'fired_brick', reach: 10, open: true },
  healer: { at: among(B.STILL, B.FLOWER, B.FERN, B.MUSHROOM, B.BERRYBUSH), tool: 'vial', reach: 14 },
  hunter: { at: among(B.WORKBENCH, B.FENCE), tool: 'bow', reach: 14 },
  butcher: { at: among(B.SMOKER, B.CAMPFIRE), tool: 'iron_blade', reach: 12 },
};
const middle = ([x, y, z]: Spot): Spot => [x + 0.5, y, z + 0.5];
const cellOf = (k: number): Spot => [unX(k), unY(k), unZ(k)];

/**
 * What a settler does for a living travels in `dye`, which means nothing else for them: 0 = the trade that goes with their face, as it is with
 * those on the homesteads, 1 to 8 = the trade they have learned at a block, and this = none yet. Trades that have come up since then go on after it.
 */
export const JOBLESS = 9;
/** The number of their trade, -1 = none. */
export const tradeOf = (m: Pick<Mob, 'coat' | 'dye'>): number => (!m.dye ? m.coat % RUSTIC : m.dye === JOBLESS ? -1 : m.dye - (m.dye < JOBLESS ? 1 : 2));
const HUNTER = JOBS.indexOf('hunter'), BUTCHER = JOBS.indexOf('butcher');
/** From when to when they meet at the bell. */
const MEET = [9000, 11000] as const;
/** How far from home the block may be at which they work, and how far they look for a bell. */
const COMMUTE = 90, CALLS = 64;
/** For so many ticks after they came into being those who have always lived in a village take up their trade without walking to it. */
const NATIVE = 1200;
/** Ticks after which an errand is over, whatever happens. */
const LASTS = 3600, NIGHT = 16000;
/** Ticks until somebody without a bed looks for a chair again. */
const CHAIRS = 300;
/** Ticks for which a scribe does not tell the same person twice where the next village is. */
const TOLD = 6000;
/** Ticks after which it was no use to go on trying to get to a block. */
const GIVES_UP = 1600, LETS_BE = 1200;

/** Has a home, a trade and somebody to talk to. By day they work, stroll and visit each other, at night they sleep. */
export class Settler extends Merchant implements Actor {
  home: Spot | null = null;
  /** The foot of the bed they have chosen for tonight, whether they lie in it, and how often they have looked for one. */
  bed: Spot | null = null;
  lying = false;
  private tuck: Tuck | null = null;
  private sought = 0;
  /** When it makes sense to look for a free chair in the house, if there is no bed for them. */
  private chairs = 0;
  /** How often they have stood in front of a door that somebody else was just going through, and for how many more ticks they let the others go first. */
  private jams = 0;
  private yields = 0;
  private plan: 'stroll' | 'work' | 'errand' | 'visit' | 'meet' | 'night' = 'stroll';
  private left = this.g.rng.int(20, 200);
  private site: { at: Spot; on: Spot } | null = null;
  private pal: Mob | null = null;
  /** The block at which they learned their trade and work, or want to learn one; and the bed they slept in last. */
  post: number | null = null;
  own: number | null = null;
  /** Blocks they could not get to, with the tick until which they leave them be, and for how long they have been on their way to one. */
  private readonly vain = new Map<number, number>();
  private under = 0;
  /** When they look around for a block again, and for how many more ticks they count as somebody who has always been here. */
  private again = 0;
  private native = 0;
  /** For how many more ticks they hide because a bell was rung. */
  private hides = 0;
  /** Where they stand when they meet at the bell, and whether it was time for that a moment ago. */
  private place: Spot | null = null;
  private met = false;
  get jobless() { return this.m.dye === JOBLESS; }
  get job(): (typeof JOBS)[number] { return JOBS[Math.max(0, tradeOf(this.m))]!; }
  override get roleTitle(): string | null { return this.jobless ? 'Settler' : null; }
  /** Whoever learns a trade anew has other things to offer. */
  override get wares() { const { m } = this; return this.jobless ? [] : m.dye ? trades(this.job, ((Math.floor(m.seed * 255 + 1e-6) + (m.collar >> 2) * 64) % 255) / 255, true) : super.wares; }
  override get busy() { return super.busy || this.lying || this.hides > 0; }
  override get hushed() { return this.lying || (this.m.sits && !this.perch) || this.plan === 'night'; }
  /** Time to be at home. Not all of them have the same idea of when that is. */
  private get late() { const { clock } = this.g, lag = this.m.seed * 700; return clock > 12400 + lag || clock < lag / 2; }

  override accepts(key: string, who: Person): Deed | null {
    const { m, g } = this;
    if (key === 'bread' && m.graze < 0.5 && !m.anger) {
      if (m.hp < m.full - 0.01) return 'heal';
      if (m.grow || (!m.love && !m.rest && ((!m.dye && g.mobs.list.reduce((n, q) => n + (q.kind === m.kind && !q.dead && m.near(q.body) < 24 ? 1 : 0), 0) < CROWDED) || g.sim.posts.roomy(m)))) return 'feed';
    }
    return super.accepts(key, who);
  }
  override given(what: Deed, s: Stack | null, who: Person): boolean {
    const talks = this.partner === who, done = super.given(what, s, who);
    if (what === 'ask' && !talks && this.partner === who && this.job === 'scribe' && !this.jobless) this.news(who);
    return done;
  }
  /** When this one has told somebody last where the next village is. */
  private readonly told = new WeakMap<Person, number>();
  /** Whoever writes everything down knows where the others live, and says so at the beginning of a talk. */
  private news(who: Person) {
    const { g } = this, { terrain: t } = g.world, { x, z } = this.m.body, i = Math.floor(x / VILLAGES), j = Math.floor(z / VILLAGES);
    if (!t || g.tick - (this.told.get(who) ?? -Infinity) < TOLD) return;
    let best = Infinity, found: Ruin | null = null;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const q = villageIn(t, i + di, j + dj), d = q ? Math.hypot(q.x - x, q.z - z) : Infinity;
      if (q && d < best && !t.without.has(q.key) && !(q.plan as Village).lost && (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1)) { best = d; found = q; } // not the one they live in themselves
    }
    if (!found) return;
    this.told.set(who, g.tick);
    who.hear(`The scribe says: ${g.sim.stones.townOf(found)} lies ${Math.round(best / 10) * 10} m to the ${whither(found.x - x, found.z - z)} of here`);
  }

  // ------------------------------------------------------------ day by day

  override live(): number {
    const { m } = this;
    m.act = 'none'; m.swell = 0; // whoever does something says so further down, tick after tick
    this.home ??= this.settle();
    this.restock();
    if (this.native) this.native--;
    if (this.beat) { this.calling(); this.g.mobs.haunts.look(this.home); }
    for (const v of [this.recover(), this.courtesy(), this.panic(), this.shelter(), this.attend()]) if (v >= 0) { if (m.fear || this.hides || this.faint) this.stop(); else if (this.errand && LOADS.has(this.doer.now)) m.act = this.doer.now; return v; }
    if (m.love) { this.stop(); return m.live(); } // has eyes for somebody
    if (this.late) { if (this.plan !== 'night') this.stop(); return this.evening(); }
    if (this.plan === 'night') this.stop();
    if (this.seat || this.bed || this.sought || (m.sits && !this.perch)) { this.seat = this.bed = null; this.sought = this.jams = this.yields = this.chairs = 0; m.sits = false; this.left = 0; }
    if (this.follows()) return m.spec.walk * 1.8;
    const hail = this.errand || this.jobless && this.post !== null || this.plan === 'visit' ? -1 : this.greet();
    if (hail >= 0) return hail;
    return m.grow ? this.play() : this.day();
  }

  // ------------------------------------------------------------ errands

  readonly doer = new Doer(this);
  /** What they are about, see errands.ts: how it goes on, which one it is, and those who do it with them. */
  private errand: Steps | null = null;
  private what: Errand | null = null;
  private party: Party | null = null;
  private runs = false;
  /** An errand has taken them far from home, so they walk back there instead of settling in the wild at dusk. */
  private roams = false;
  /** Until when they have had enough of some things. */
  private readonly rests = new Map<string, number>();
  heads(cell: Spot, near?: number) { return this.reach(cell, near); }
  /** Would do something else if somebody asked them to. */
  get idles() { return !this.busy && this.plan !== 'visit' && (!this.errand || this.plan === 'work') && !this.late && !this.m.love; }
  /** The name of what they are about, or null. */
  get doing(): string | null { return this.what?.name ?? (this.errand ? this.plan : null); }
  start(steps: Steps, party: Party | null = null) {
    const { m } = this;
    this.stop();
    this.errand = steps; this.party = party; this.plan = 'errand'; this.roams = true; this.left = LASTS; this.tried = 0;
    m.held = null; m.begs = false;
    m.halt();
  }
  /** Sets out to do that, whether they feel like it or not. */
  begin(e: Errand) { this.start(e.run(this.doer)); this.what = e; }
  /** One tick more of it. */
  private proceed(): number {
    const { m, doer: d, errand } = this;
    if (!errand || --this.left < 0 || this.party?.over || d.joined?.over) { this.stop(); return 0; }
    this.runs = true;
    const { done, value } = errand.next();
    this.runs = false;
    if (done) { this.stop(); return 0; }
    m.act = d.now; m.held = d.thing; m.swell = d.far / FAR; m.begs = d.talks;
    return value;
  }
  /** Drops it all: nothing in their hands, on their feet, and what they had to themselves is there for everybody again. */
  override stop() {
    const { m, errand, doer: d, party, what } = this;
    if (!errand) return;
    if (this.runs) { this.left = 0; return; } // not in the middle of a step
    this.errand = this.party = this.what = null;
    errand.return();
    if (party) party.over = true;
    if (d.joined) { d.joined.over = true; d.joined = null; }
    if (what) this.rests.set(what.name, this.g.tick + (what.rest ?? 2400));
    d.drop(); d.let();
    m.act = 'none'; m.held = null; m.swell = 0; m.begs = false;
    if (this.perch) this.perch.leaves = true;
    this.site = null; this.plan = 'stroll'; this.left = this.g.rng.int(10, 60);
  }
  /** Is a band after this place right now? */
  private get raided(): boolean { const a = this.g.mobs.raids.raid; return !!a && !!this.home && Math.hypot(a.home[0] - this.home[0], a.home[2] - this.home[2]) < 80; }
  /** What they feel like now, if anything. */
  private choose(on: Occasion): Errand | null {
    if (this.raided) return null;
    const { g, doer: d, rests } = this, bad = d.bad, all = ERRANDS[on], odds = all.map((e) => ((rests.get(e.name) ?? 0) > g.tick || (bad && !e.wet) ? 0 : Math.max(0, e.urge(d))));
    let k = g.rng.next() * odds.reduce((a, b) => a + b, 0);
    return k > 0 ? all.find((_, i) => (k -= odds[i]!) < 0) ?? null : null;
  }
  /** Goes to work and does there whatever there is to do. */
  private *labour({ at, on }: { at: Spot; on: Spot }, ticks: number): Steps {
    const { g, doer: d } = this;
    d.take(WORKS[this.job].tool);
    if (!(yield* d.go(at))) return;
    for (const end = g.tick + ticks; g.tick < end && this.serves(on);) {
      if (this.post !== null && this.period !== this.half && pos(...on) === this.post) this.stock();
      const was = g.tick;
      yield* TRADES[this.job](d, on, g.get(...on));
      if (g.tick === was) yield 0;
    }
  }

  /** For how many more ticks they let somebody else through a door first, and which way they step back. */
  private gives = 0;
  private back: [number, number] = [0, 0];
  /** Two at the same door only push each other aside: whoever is closer goes first, and the other one steps back. Returns -1 when the way is free. */
  private courtesy(): number {
    const { m, g } = this, b = m.body;
    if (this.gives > 0) { this.gives--; if (this.gives > 14) m.lean = this.back; return m.spec.walk; }
    if (!m.walking || (g.tick + m.id) % 3) return -1;
    const door = m.next(2).find((c) => isDoor(g.get(...c)));
    if (!door) return -1;
    const [x, y, z] = middle(door), at = { x, y, z }, d = m.near(at);
    if (d < 0.5 || d > 1.7 || !g.mobs.list.some((q) => { if (q === m || q.dead || q.sits || !(q.wit instanceof Merchant)) return false; const k = q.near(at); return k < 1.7 && (k < d || (k === d && q.id < m.id)) && (q.walking || k < 0.6); })) return -1;
    const dx = (b.x - x) / d, dz = (b.z - z) / d, along = ((g.get(...door) >> 8) & 1) === 1, side = Math.sign(along ? dz : dx) || (m.id & 1 ? 1 : -1), l = Math.hypot(dx + (along ? 0 : side), dz + (along ? side : 0)) || 1;
    this.back = [(dx + (along ? 0 : side)) / l, (dz + (along ? side : 0)) / l];
    this.gives = 24;
    this.tried = Math.max(0, this.tried - 1);
    m.halt();
    return m.spec.walk;
  }

  // ------------------------------------------------------------ the block that gives them a trade

  /** Has always lived here, or was born here, and so takes up a trade, at once or as soon as there is something to learn one at. */
  enroll(native = false) { const { m } = this; m.dye = JOBLESS; this.native = native ? NATIVE : 0; this.again = 0; this.tally(); }
  /** How good a right they have to such a block: somebody who works at it goes before somebody who would like to, and the better one before the other. */
  private right(job: number) { return !this.jobless && this.suits(job) ? 1 + this.skill : 0; }
  /** Can they do their work there? Hunters used to learn theirs at a smokehouse as well. Those who did may go on there, though nobody learns it there any more. */
  private suits(job: number) { const own = tradeOf(this.m); return job === own || (job === BUTCHER && own === HUNTER); }
  /** Keeps an eye on the block that gave them their trade. Whoever has none looks for one. */
  private calling() {
    const { m, g } = this, { posts } = g.sim;
    if (m.grow || !m.dye) return;
    if (this.post !== null) {
      if (!g.world.loaded(unX(this.post), unZ(this.post))) return;
      const job = posts.jobs.get(this.post), mine = job === undefined ? 0 : this.right(job);
      const stays = job !== undefined && (this.jobless || this.suits(job)) && !g.mobs.list.some((q) => { if (q === m || q.dead || q.lost || !(q.wit instanceof Settler) || q.wit.post !== this.post) return false; const d = q.wit.right(job) - mine; return d > 0 || (!d && q.id < m.id); });
      if (stays && (this.jobless || job === tradeOf(m))) return;
      if (!stays) {
        this.post = null;
        this.again = g.tick + 40;
        if (!this.jobless && !this.skill) { m.dye = JOBLESS; m.held = null; this.left = 0; this.tally(); } // it was not for long, and nobody has bought anything
        return;
      }
    } // else it is a hunter at a smokehouse, who moves on as soon as there is a fletching table
    if (g.tick < this.again) return;
    this.again = g.tick + (this.native ? 20 : g.rng.int(60, 140));
    for (const [k, until] of this.vain) if (g.tick > until || !posts.jobs.has(k)) this.vain.delete(k);
    const found = posts.opening(m, this.native ? COMMUTE : REACH, this.jobless ? -1 : tradeOf(m), this.vain);
    if (!found) return;
    this.post = found.at;
    this.under = this.tried = 0;
    if (this.native) this.learn(true); else if (!this.jobless) this.left = 0;
  }
  /** Takes up the trade that goes with the block they are at. */
  private learn(quiet = false) {
    const { m, g } = this, b = m.body, job = this.post === null ? undefined : g.sim.posts.jobs.get(this.post);
    if (job === undefined) { this.post = null; return; }
    m.dye = job + (job + 1 < JOBLESS ? 1 : 2);
    m.collar = (m.collar & 3) | ((((m.collar >> 2) + 1) & 3) << 2);
    this.skill = 0; this.used = []; this.period = -1; this.left = 0; this.native = 0;
    this.vain.clear();
    this.tally();
    if (quiet) return;
    g.fx.sparkle(b.x, b.y + 1.3, b.z, 18, [0.5, 1.6, 0.4]);
    g.audio.play('cured', b.x, b.y + 1.4, b.z, 0.4);
    m.say('idle');
  }
  /** Where one stands to work at a block: the closest cell beside it, one lower if it stands on a table. */
  private besides(k: number): Spot | null {
    const { m, g } = this, [x, y, z] = cellOf(k);
    let best = Infinity, at: Spot | null = null;
    for (const h of [y, y - 1]) {
      for (const [dx, dz] of SIDES4) { const d = m.near({ x: x + dx + 0.5, y: h, z: z + dz + 0.5 }); if (d < best && standable(this.ground, x + dx, h, z + dz, 0, 2) === 0 && (g.get(x + dx, h, z + dz) & 255) !== B.BED) { best = d; at = [x + dx, h, z + dz]; } }
      if (at) return at;
    }
    return at;
  }
  /** Is on the way to the block at which they want to learn something. */
  private apply(k: number): number {
    const at = this.besides(k), there = at ? this.reach(at) : null;
    this.m.held = null;
    if (there) this.learn(); else if (there === null || ++this.under > GIVES_UP) { this.vain.set(k, this.g.tick + LETS_BE); this.post = null; this.under = 0; }
    return this.m.spec.walk * 1.4;
  }
  /** Those who work at a block get new goods there. */
  protected override restock() {
    if (!this.m.dye) { super.restock(); return; }
    const now = this.half;
    if (this.period < 0) this.period = now;
    if (this.post !== null && now > this.period + 2) this.stock(); // something keeps them from it, but they are not to blame
  }
  private get half() { return this.g.days * 2 + (this.g.clock > 6000 ? 1 : 0); }
  private stock() { this.used = []; this.period = this.half; }

  // ------------------------------------------------------------ the bell

  /** A bell was rung: everybody runs home and stays there for a while. */
  hide(ticks: number) { const { m } = this; if (this.lying || this.faint) return; const runs = this.hides > 0; this.hides = Math.max(this.hides, ticks); if (runs) return; this.stop(); this.partner = null; m.sits = m.begs = false; m.held = null; m.halt(); }
  /** Runs home. Returns -1 when there is no need to. */
  private shelter(): number {
    const { m, g } = this;
    if (!this.hides) return -1;
    this.hides--;
    const at = this.refuge();
    if (!at || m.near({ x: at[0] + 0.5, y: at[1], z: at[2] + 0.5 }) < 1.4) { m.halt(); return 0; }
    m.anger = Math.max(m.anger, 20);
    if (!m.walking && (g.tick + m.id) % 8 === 0) m.go(at[0], at[1], at[2], 800);
    return m.spec.run;
  }
  /** Where the bell of their village hangs. The people of a homestead only care for one that hangs right there. */
  private square(): Spot | null { const [x, y, z] = this.home!, k = this.g.sim.posts.bell(x + 0.5, y, z + 0.5, this.m.dye ? CALLS : 24); return k === null ? null : cellOf(k); }
  /** Is it time to go there? Not all of them have the same idea of when that is. */
  private get meets() { const { clock } = this.g, { seed } = this.m; return clock > MEET[0] + seed * 700 && clock < MEET[1] + seed * 300 && this.square() !== null; }
  /** Stands about with the others around the bell. */
  private meet(): number {
    const { m, g } = this, r = g.rng, at = this.square();
    if (!at) { this.left = 0; return 0; }
    if (!this.place) {
      const cells: Spot[] = [];
      for (let i = 0; i < 30; i++) { const a = r.range(0, 6.283), d = r.range(1.6, 5), x = Math.floor(at[0] + 0.5 + Math.cos(a) * d), z = Math.floor(at[2] + 0.5 + Math.sin(a) * d); for (const y of [at[1], at[1] + 1, at[1] - 1]) if (this.fits(x, y, z)) { cells.push([x, y, z]); break; } }
      if (!cells.length) { this.left = 0; this.plan = 'stroll'; return 0; }
      this.place = r.pick(cells);
    }
    const there = this.reach(this.place, 0.9);
    if (there === null) this.place = null;
    if (!there) return m.spec.walk * 1.3;
    if (m.look <= 0 && r.chance(0.03)) { const q = r.chance(0.6) ? this.company()?.body : null; if (q) { m.face(q.x, q.z, 0.4); m.watch(q.x, q.y + 1.6, q.z, r.int(30, 80)); } else m.watch(at[0] + 0.5, at[1] + 0.6, at[2] + 0.5, r.int(20, 60)); }
    return 0;
  }
  /** Two of them are getting on well, and there is a bed for one more. */
  private court(q: Mob) {
    const { m, g } = this, ready = (o: Mob) => !o.love && !o.rest && !o.grow && !o.fear;
    if (!ready(m) || !ready(q) || !g.rng.chance(0.2) || !g.sim.posts.roomy(m) || !g.mobs.list.some((o) => o.kind === m.kind && !o.dead && !o.grow && tradeOf(o) === 0 && m.near(o.body) < REACH)) return; // somebody has to grow what they eat
    m.love = q.love = 600;
  }

  /** Where they belong: the house they stand next to, a bed in a village, or else the place where they came into being. */
  private settle(): Spot {
    const { m, g } = this, b = m.body, { terrain } = g.world, here: Spot = [Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z)];
    if (terrain) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const s = homesteadAt(terrain, Math.floor(b.x / 224) + i, Math.floor(b.z / 224) + j); if (s && Math.hypot(s.x + s.w / 2 - b.x, s.z + s.d / 2 - b.z) < 40) return [s.x + (s.w >> 1), s.y, s.z + (s.d >> 1)]; }
    return (m.dye ? this.lodging() : null) ?? here;
  }
  /** Beside a bed that is nobody's yet. */
  private lodging(): Spot | null {
    const k = this.g.sim.posts.vacant(this.m, REACH, (at) => this.beside(cellOf(at)) !== null);
    return k === null ? null : this.beside(cellOf(k));
  }
  /** They go along with whoever has bread to give, and stay where that leads them to. */
  private follows(): boolean {
    const { m, g } = this, p = g.people.find((q) => !q.dead && (q.holding === 'bread' || q.aside === 'bread') && this.dist(q) < 9);
    if (!p) return false;
    this.stop(); this.roams = false;
    m.held = null;
    m.begs = this.dist(p) < 4;
    m.watch(p.body.x, p.eyeY, p.body.z);
    if (this.dist(p) < 2.4) { m.halt(); m.face(p.body.x, p.body.z, 0.2); return true; }
    if (!m.walking || (g.tick + m.id) % 20 === 0) m.go(p.body.x, p.body.y, p.body.z, 400);
    this.left = 0;
    return true;
  }
  private day(): number {
    const { m, g } = this, r = g.rng;
    if (this.jobless && this.post !== null) { this.stop(); return this.apply(this.post); }
    if (this.beat) { const now = this.meets; if (now !== this.met) { this.met = now; this.stop(); this.left = 0; } }
    if (this.errand) { if (this.raided) this.stop(); else return this.proceed(); }
    if (--this.left <= 0) {
      m.held = null; m.begs = false; m.halt();
      const roll = r.next(), bell = this.met ? this.square() : null, away = !!bell && m.near({ x: bell[0], y: bell[1], z: bell[2] }) > 9;
      const site = !bell && !this.jobless && roll < 0.46 ? this.workplace() : null, what = site || away || roll > (bell ? 0.55 : 0.84) ? null : bell ? this.choose('bell') : (g.clock > MEET[1] ? this.choose('dusk') : null) ?? this.choose('day');
      if (site) { const ticks = r.int(500, 1300); this.start(this.labour(site, ticks)); this.site = site; this.plan = 'work'; this.left = ticks + 1200; return this.proceed(); }
      if (what) { this.begin(what); return this.proceed(); }
      this.pal = roll > 0.95 || away ? null : this.company();
      this.plan = this.pal ? 'visit' : bell ? 'meet' : 'stroll';
      this.left = bell ? r.int(200, 500) + (away ? 400 : 0) : r.int(200, 500);
      this.tried = 0;
      this.place = null;
      if (this.pal && bell) this.court(this.pal);
    }
    if (this.plan === 'meet') return this.meet();
    if (this.plan === 'visit') return this.visit();
    m.begs = false;
    if (!m.walking && this.home && m.near({ x: this.home[0], y: this.home[1], z: this.home[2] }) > 16) { if ((g.tick + m.id) % 10 === 0) m.go(...this.home, 700); return m.spec.walk * 1.2; }
    return this.idle(9, 0.01);
  }
  /** Is that something they work with? */
  private serves(on: Spot) { return WORKS[this.job].at.has(this.g.get(...on) & 255) || (this.post !== null && pos(...on) === this.post); }
  /** A free place next to something they work with, not too far from home, or from the block they work at if there is one. */
  private workplace(): { at: Spot; on: Spot } | null {
    const { m, g } = this, r = g.rng, w = WORKS[this.job], post = this.post === null ? null : cellOf(this.post), [hx, hy, hz] = post ?? this.home!, found: { at: Spot; on: Spot }[] = [];
    if (post && (this.period !== this.half || r.chance(this.job === 'farmer' ? 0.25 : 0.6))) { const at = this.besides(this.post!); if (at) return { at, on: post }; }
    if (this.site && this.serves(this.site.on) && r.chance(0.7)) return this.site;
    if (this.job === 'fisher') { const p = this.doer.find('shore', COMMUTE, { from: [hx, hy, hz] }); if (p?.at) return { at: p.at, on: p.on }; }
    for (let dy = -3; dy <= 3; dy++) for (let dz = -w.reach; dz <= w.reach; dz++) for (let dx = -w.reach; dx <= w.reach; dx++) {
      const x = hx + dx, y = hy + dy, z = hz + dz;
      if (!w.at.has(g.get(x, y, z) & 255)) continue;
      for (const [sx, sz] of SIDES4) for (const down of this.job === 'fisher' ? [1] : [0]) {
        const at: Spot = [x + sx, y + down, z + sz];
        if (standable(this.ground, ...at, 0, 2) !== 0 || (g.get(...at) & 255) === B.BED || (w.open && g.world.lightAt(at[0], at[1] + 1, at[2]).sky < 14) || found.length > 400) continue;
        if (g.mobs.list.some((q) => q !== m && q.wit instanceof Settler && q.wit.site && same(q.wit.site.at, at))) continue;
        found.push({ at, on: [x, y, z] });
      }
    }
    return found.length ? r.pick(found) : null;
  }
  /** Somebody who has a moment. */
  private company(): Mob | null { const { m, g } = this, free = g.mobs.list.filter((q) => q !== m && !q.dead && !q.grow && q.wit instanceof Settler && q.wit.idles && m.near(q.body) < 20); return free.length ? g.rng.pick(free) : null; }
  /** Two of them stand together and talk, one after the other. */
  private visit(): number {
    const { m, g, pal: q } = this, w = q?.wit;
    if (!q || q.dead || q.lost || !(w instanceof Settler) || w.busy || m.near(q.body) > 26) { this.left = 0; return 0; }
    const f = q.body, b = m.body;
    if (Math.hypot(f.x - b.x, f.z - b.z) > 1.8) {
      if (this.reach([Math.floor(f.x), Math.floor(f.y + 0.1), Math.floor(f.z)], 1.8) === null) this.left = 0;
      return m.spec.walk * 1.25;
    }
    m.halt();
    m.face(f.x, f.z, 0.2);
    m.watch(f.x, f.y + f.h * 0.9, f.z);
    if (w.pal !== m || w.plan !== 'visit') { w.stop(); w.plan = 'visit'; w.pal = m; w.left = this.left; q.halt(); q.held = null; }
    const turn = Math.floor(g.tick / 60) % 2 === (m.id < q.id ? 0 : 1);
    if (turn && !m.begs && g.rng.chance(0.6)) m.say('idle');
    m.begs = turn;
    if (!turn) m.act = 'listen';
    return 0;
  }
  /** Children run after each other, and hop when they feel like it. */
  private play(): number {
    const { m, g } = this, r = g.rng, b = m.body, [x, y, z] = this.home!;
    if (this.errand) { if (this.raided) this.stop(); else return this.proceed(); }
    if (this.left <= 1) { const what = r.chance(0.7) ? this.choose('child') : null; if (what) { this.begin(what); return this.proceed(); } }
    if (--this.left <= 0) { this.plan = this.plan === 'work' || r.chance(0.3) ? 'stroll' : 'work'; this.left = this.plan === 'work' ? r.int(200, 500) : r.int(60, 200); }
    if (this.plan === 'stroll') return this.idle(6, 0.02);
    if (!m.walking) {
      const q = r.chance(0.6) ? g.mobs.list.find((o) => o !== m && o.kind === m.kind && o.grow > 0 && !o.dead && m.near(o.body) < 16) : undefined;
      if ((g.tick + m.id) % 6 === 0) { if (m.near({ x, y, z }) > 14) m.go(x, y, z, 500); else if (q && m.near(q.body) > 1.6) m.go(q.body.x, q.body.y, q.body.z, 300); else m.wander(8); }
    }
    if (b.onGround && r.chance(0.035)) b.vy = 0.33;
    return m.spec.run * 0.72;
  }

  // ------------------------------------------------------------ night after night

  private evening(): number {
    const { m, g } = this;
    if (this.errand) { if (this.raided) this.stop(); else return this.proceed(); }
    const far = m.near({ x: this.home![0], y: this.home![1], z: this.home![2] });
    if (far < 12) this.roams = false;
    if (!this.seat && !this.bed && !this.roams && far > (m.dye ? COMMUTE : 40)) this.home = this.settle(); // this is where they live from now on
    m.held = null;
    m.begs = false;
    if (this.yields > 0) { this.yields--; return 0; }
    if (!this.bed && this.sought < 3 && (g.tick + m.id) % 20 === 0) { // also when they have sat down already, or whoever is at home first would sit there all night beside an empty bed
      this.sought++;
      this.bed = this.resting();
      if (!this.bed && m.dye && this.sought === 1) { const other = this.lodging(); if (other) { this.home = other; this.bed = this.resting(); } } // all beds here are taken, but there are more in the village
      if (this.bed) m.sits = false;
    }
    if (this.bed) {
      this.seat = null; // somebody else may have that
      const at = this.beside(this.bed), there = at && this.reach(at);
      if (there) this.lie(); else if (there === null && !this.yield()) this.bed = null;
      return m.spec.walk * 1.4;
    }
    if (this.sought >= 3 && g.tick >= this.chairs) { // there is no bed for them, but maybe a chair: then nobody has to sleep on the floor
      this.chairs = g.tick + CHAIRS;
      const p = this.armchair();
      if (p) { this.seat = null; m.sits = false; this.start(this.nap(p)); this.plan = 'night'; this.left = NIGHT; return 0; }
    }
    const seat = this.look(() => this.corner());
    if (!seat) { // not enough room for all of them: whoever comes last stays on their feet
      m.sits = false;
      if (this.reach(this.home!, 2.5) === false) return m.spec.walk * 1.4;
      m.halt();
      return 0;
    }
    const there = this.settleOn(seat);
    if (there === null) { this.seat = null; if (!this.yield()) this.look(() => this.nearby()); }
    return there ? 0 : m.spec.walk * 1.4;
  }
  override get claim(): Berth | null { return this.bed ? this.lain(this.bed) : super.claim; }
  /** What they take up in that bed. */
  private lain(bed: Spot): Berth | null { const v = this.g.get(...bed), [x, y, z, yaw] = lies(bed, v); return (v & 255) === B.BED ? berthAt(this.m, x, y, z, yaw, true) : null; }
  /** Two at the same door only push each other aside. They wait for a moment, and not for the same time. False when that was of no use, or they are inside already. */
  private yield(): boolean {
    const { m, g } = this;
    if (this.jams >= 8 || this.inside()) return false;
    this.jams++;
    this.yields = g.rng.int(10, 110);
    this.tried = 0;
    m.halt();
    return true;
  }
  /** A chair in the house on which nobody sits. */
  private armchair(): Place | null {
    const inside = new Set(this.room().map((c) => pos(...c)));
    return this.doer.find('seat', 10, { among: 3, fit: (p) => { const [x, y, z] = p.on; return this.indoors(x, y, z) && SIDES4.some(([dx, dz]) => inside.has(pos(x + dx, y, z + dz))) && this.doer.vacant(p); } });
  }
  /** Nods off on it until it gets light. */
  private *nap(p: Place): Steps {
    const d = this.doer;
    if (!(yield* d.sit(p, 1.4))) return;
    d.now = 'doze';
    while (this.perch && !this.perch.leaves) yield 0;
  }
  /** A bed near home that nobody has taken. */
  private resting(): Spot | null {
    const { m, g } = this, [hx, hy, hz] = this.home!;
    let best: Spot | null = null, d = Infinity;
    for (let dy = -3; dy <= 4; dy++) for (let dz = -12; dz <= 12; dz++) for (let dx = -12; dx <= 12; dx++) {
      const v = g.get(hx + dx, hy + dy, hz + dz), k = Math.hypot(dx, dy * 2, dz);
      if ((v & 255) !== B.BED || (v >> 8) & 4 || k >= d) continue;
      const at: Spot = [hx + dx, hy + dy, hz + dz];
      if (this.wanted(at) || g.mobs.list.some((q) => q !== m && q.wit instanceof Settler && !!q.wit.bed && same(q.wit.bed, at)) || !this.beside(at) || this.pets(at)) continue;
      best = at; d = k;
    }
    return best;
  }
  /** Some person lies in it. */
  private wanted([x, y, z]: Spot) { return this.g.people.some(({ asleep, body: b }) => asleep && Math.hypot(b.x - x - 0.5, b.z - z - 0.5) < 1.9 && Math.abs(b.y - y) < 2); }
  /** Somebody's pet was told to stay on it. All others get up when they want to lie down. */
  private pets(at: Spot) { const { g, m } = this, bed = this.lain(at); return !!bed && g.mobs.list.some((q) => { if (!q.nap?.sent || m.near(q.body) > 30) return false; const o = q.nap.claim ?? berthOf(q); return !!o && !!clash(bed, o); }); }
  /** Where they get in and out. */
  private beside([x, y, z]: Spot): Spot | null { for (const [dx, dz] of SIDES4) if ((this.g.get(x + dx, y, z + dz) & 255) !== B.BED && standable(this.ground, x + dx, y, z + dz, 0, 2) === 0) return [x + dx, y, z + dz]; return null; }
  /** Walls all around, and a roof above. The eaves do not count. */
  private indoors(x: number, y: number, z: number): boolean {
    const { get } = this.g, wall = (dx: number, dy: number, dz: number, far: number) => { for (let k = 1; k <= far; k++) { const id = get(x + dx * k, y + 1 + dy * k, z + dz * k) & 255; if ((B.SOLID[id] && !B.IS_LEAF[id]) || B.DOORS.has(id)) return true; } return false; };
    return wall(0, 1, 0, 9) && SIDES4.every(([dx, dz]) => wall(dx, 0, dz, 9));
  }
  /** The room around the middle of their house, or around somebody in it: every cell one gets to from there without going through a door, or through somebody who sits in the way. */
  private room([hx, y, hz]: Spot = this.home!, sitters: readonly Berth[] = []): Spot[] {
    const { get } = this.g, seen = new Set<number>(), out: Spot[] = [], shut = (x: number, h: number, z: number) => { const id = get(x, h, z) & 255; return B.DOORS.has(id) || !!B.SOLID[id]; };
    const next: [number, number][] = shut(hx, y, hz) ? SIDES4.map(([dx, dz]) => [hx + dx, hz + dz]) : [[hx, hz]]; // somebody has put a table there
    while (next.length && out.length < 220) {
      const [x, z] = next.shift()!, k = (z - hz) * 64 + x - hx;
      if (seen.has(k) || Math.abs(x - hx) > 9 || Math.abs(z - hz) > 9 || shut(x, y, z) || shut(x, y + 1, z) || sitters.some((s) => Math.floor(s.x) === x && Math.floor(s.z) === z)) continue;
      seen.add(k);
      out.push([x, y, z]);
      for (const [dx, dz] of SIDES4) next.push([x + dx, z + dz]);
    }
    return out;
  }
  /** A place inside, out of the way of the others and of the door. If there is none left, then anywhere around the middle of where they live. */
  private corner(): Seat | null {
    const { get } = this.g, all = this.room().filter((c) => this.fits(...c)), inside = all.filter(([x, y, z]) => this.indoors(x, y, z) && !SIDES4.some(([dx, dz]) => isDoor(get(x + dx, y, z + dz))));
    return this.pick(inside) ?? this.pick(all) ?? (this.m.near({ x: this.home![0], y: this.home![1], z: this.home![2] }) < 9 ? this.pick(this.around()) : null);
  }
  /** Where they can sit when they do not get any further, mostly because somebody sits in their way: on this side of them, and as close as possible. */
  private nearby(): Seat | null {
    const { m, g } = this, b = m.body, here: Spot = [Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z)], sit = g.mobs.list.map((q) => (q === m || m.near(q.body) > 12 ? null : berthOf(q))).filter((s) => s !== null);
    const cells = this.room(here, sit).filter((c) => this.fits(...c)), within = (far: number) => this.pick(cells.filter(([x, , z]) => Math.hypot(x + 0.5 - b.x, z + 0.5 - b.z) < far));
    return within(1.2) ?? within(2.5) ?? within(6);
  }
  private inside(): boolean { const { x, z } = this.m.body; return this.room().some((c) => c[0] === Math.floor(x) && c[2] === Math.floor(z)); }
  private lie() {
    const { m, g } = this, b = m.body, [x, y, z] = this.bed!, v = g.get(x, y, z);
    if ((v & 255) !== B.BED) { this.bed = null; return; }
    this.lying = true;
    this.own = pos(x, y, z);
    m.halt();
    m.sits = false;
    m.look = 0;
    this.tuck = tuckedIn([x, y, z], v, [b.x, b.y, b.z], m.yaw, m.big);
  }
  private rise() {
    const { m, bed, tuck } = this, to = bed && this.beside(bed), v = bed ? this.g.get(...bed) : 0;
    if (!tuck || !bed || !to || (v & 255) !== B.BED) { this.out(); return; }
    if (tuck.on === 1) { const t = tuckedIn(bed, v, [to[0] + 0.5, to[1], to[2] + 0.5], 0, m.big); this.tuck = { ...t, turn: t.out, on: 1 }; } // maybe there is something where they got in
    this.tuck!.leaves = true;
  }
  /** Is on their feet again. */
  private out() { const { m } = this; this.lying = false; this.tuck = this.bed = null; m.sits = false; m.high = 0; }
  /** Whoever lies in bed stays there until it is time, or until something happens. */
  override move(): boolean {
    const { m, g } = this, b = m.body;
    if (!this.lying) return super.move();
    b.px = b.x; b.py = b.y; b.pz = b.z;
    b.vx = b.vy = b.vz = 0;
    b.fallen = b.landed = 0;
    b.onGround = true;
    if (this.beat && !this.tuck?.leaves && (!this.late || m.fear || this.faint || !this.bed || (g.get(...this.bed) & 255) !== B.BED || this.wanted(this.bed))) this.rise();
    const t = this.tuck;
    if (!t) return false;
    t.on = clamp(t.on + ((t.leaves ? -1.2 : 1) * (m.fear || this.faint ? 3 : 1)) / 34, 0, 1);
    if (t.leaves && t.on <= 0) { this.out(); return false; }
    tucks(m, t);
    return true;
  }
  override pulse() {
    super.pulse();
    const { m } = this;
    if (m.graze && !this.lying) m.graze = m.graze < 0.01 ? 0 : m.graze * 0.84; // the bed is gone from under them
  }
  protected override refuge(): Spot | null { if (!this.home) return null; return this.look(() => this.corner())?.cell ?? this.home; }
  /** Their children look like themselves, not like one of the two. */
  override brood(mate: Mob): boolean {
    if (this.m.dye && !this.g.sim.posts.roomy(this.m)) return true; // somebody else's child has the bed by now
    const { m, g } = this, b = m.body, f = mate.body, k = g.mobs.add(m.kind, (b.x + f.x) / 2, Math.max(b.y, f.y), (b.z + f.z) / 2, true);
    if (k.wit instanceof Settler) { k.wit.home = this.home; if (m.dye || mate.dye) k.wit.enroll(); }
    g.audio.voice(m.kind, 'idle', b.x, b.y, b.z, 1.7);
    return true;
  }

  override save() {
    const [hx, hy, hz] = this.home ?? [0, -1, 0], turn = this.m.collar >> 2;
    return { ...super.save(), ...(hy >= 0 ? { hx, hy, hz } : {}), ...(this.post !== null && { post: this.post }), ...(this.own !== null && { own: this.own }), ...(this.native && { native: this.native }), ...(turn && { turn }) };
  }
  override resume(s: Record<string, number>) {
    super.resume(s);
    const { m } = this, at = (k?: number) => (Number.isSafeInteger(k) && k! >= 0 ? k! : null);
    this.post = at(s.post); this.own = at(s.own); this.native = clamp(s.native ?? 0, 0, NATIVE);
    m.collar = (m.collar & 3) | (((s.turn ?? 0) & 3) << 2);
    if (Number.isInteger(s.hx) && Number.isInteger(s.hy) && Number.isInteger(s.hz)) this.home = [s.hx!, s.hy!, s.hz!];
  }
}
/** So many of them live in one place at most. */
const CROWDED = 8;
/** Where the feet of somebody are who lies in the bed with its foot there, and which way they point. */
const lies = ([x, y, z]: Spot, v: number): [x: number, y: number, z: number, yaw: number] => { const [dx, dz] = FACING[(v >> 8) & 3]!; return [x + 0.5 - dx * 0.4, y + 0.5625, z + 0.5 - dz * 0.4, Math.atan2(-dx, -dz)]; };
/**
 * Somebody on the way into a bed, in it, or on the way out again: where they stand in front of it and which way they look there, where their hips are when they sit
 * on its edge with their back to it and which way that is, where the hips are once they lie, and where the feet point; 0..1 how far they have got, and whether they
 * are getting up. First they turn around and sit down on the edge, then they swing the legs in and lie back at the same time.
 */
interface Tuck { from: Spot; turn: number; edge: Spot; out: number; hips: Spot; yaw: number; on: number; leaves: boolean }
/** How high a mattress is, and when they sit on it. */
const MATTRESS = 0.5625, SITTING = 0.45;
/** Where the hips are, seen from the feet of somebody who sits on the edge of a bed (0) and who lies in it (1): how high, and how far ahead. See Stance.settle. */
function reclined(w: number, big: number): [up: number, ahead: number] {
  const a = w * Math.PI * 0.5, y = MATTRESS / big + SEAT + (HIPS - MATTRESS / big - SEAT) * w, z = 0.06 * (1 - w);
  return [(y * Math.cos(a) + z * Math.sin(a) + 0.165 * w) * big, (z * Math.cos(a) - y * Math.sin(a) - 0.16 * w) * big];
}
function tuckedIn(bed: Spot, v: number, from: Spot, turn: number, big: number): Tuck {
  const [x, y, z, yaw] = lies(bed, v), [dx, dz] = FACING[(v >> 8) & 3]!, cx = bed[0] + 0.5, cz = bed[2] + 0.5, ox = from[0] - cx, oz = from[2] - cz, end = Math.abs(ox * dx + oz * dz) > Math.abs(ox * dz - oz * dx), [up, ahead] = reclined(1, big);
  const [ux, uz] = end ? [-dx, -dz] : Math.sign(ox * dz - oz * dx) > 0 ? [dz, -dx] : [-dz, dx], along = end ? 0 : 0.3; // over the end of the bed, or over the side, a bit closer to the pillow
  return { from, turn, edge: [cx + ux * 0.28 + dx * along, bed[1] + MATTRESS + SEAT * big, cz + uz * 0.28 + dz * along], out: Math.atan2(ux, uz), hips: [x + Math.sin(yaw) * ahead, y + up, z + Math.cos(yaw) * ahead], yaw, on: 0, leaves: false };
}
/** That far into the bed they are. */
function tucks(m: Mob, t: Tuck) {
  const b = m.body, k = soft(t.on / SITTING), lie = clamp((t.on - SITTING) / (1 - SITTING), 0, 1), w = soft(lie), yaw = t.out + angleDelta(t.out, t.yaw) * soft((lie - 0.3) / 0.7), [up, ahead] = reclined(w, m.big), at = (i: 0 | 1 | 2) => t.edge[i] + (t.hips[i] - t.edge[i]) * w;
  const x = at(0) - Math.sin(yaw) * ahead, y = at(1) - up, z = at(2) - Math.cos(yaw) * ahead;
  b.x = t.from[0] + (x - t.from[0]) * k; b.y = t.from[1] + (y - t.from[1]) * k; b.z = t.from[2] + (z - t.from[2]) * k;
  m.yaw = t.turn + angleDelta(t.turn, yaw) * soft((t.on / SITTING) * 1.5);
  m.graze = lie;
  m.sits = t.on > SITTING * 0.3 && lie < 0.97;
  m.high = MATTRESS;
}
const same = (a: Spot, b: Spot) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

// ------------------------------------------------------------------ one who comes and goes

/** How long a pedlar stays around, in ticks, and how far from the bell they stray, as in the original. */
const STAYS = 40 * 60 * 20, STRAYS = 16, LLAMA = 'pack_llama' as MobKey;
/** How often they set out for the bell without getting anywhere before they stay where they are. */
const VAIN = 12;
/** What pedlars do in between while they wait for customers. */
const WAITS: readonly Pastime[] = [['peer', null], ['stretch', null], ['think', null]];
/** Comes by with two llamas and a load of odds and ends, and moves on after a while. */
export class Pedlar extends Merchant {
  private left = STAYS;
  /** The bell in whose square they offer their goods, if there is one, and whether they are on their way there. */
  bell: number | null = null;
  private returns = false;
  /** They hold up one thing after the other and call out what it is, and do something else in between. */
  private readonly offers: readonly Pastime[] = this.wares.filter((t) => t.get.key !== COIN).flatMap((t, i): Pastime[] => [['hawk', t.get.key], WAITS[i % WAITS.length]!]);
  get job() { return 'pedlar' as const; }
  override get rank() { return 0; }
  override get hushed() { return this.m.sits; }
  override live(): number {
    const { m, g } = this, b = m.body;
    this.anew();
    if (g.tick % 40 === m.id % 40) this.lead();
    if (this.left > 0) this.left--;
    for (const v of [this.recover(), this.panic(), this.attend()]) if (v >= 0) return v;
    if (this.left <= 0) return this.leave();
    if (g.isNight && !m.fear) {
      const seat = this.look(() => this.pick(this.around())), there = seat ? this.settleOn(seat) : null;
      if (there === null) { this.seat = null; m.halt(); }
      return there ? 0 : m.spec.walk;
    }
    this.seat = null;
    m.sits = false;
    if (this.bell !== null) { const back = this.toMarket(this.bell); if (back >= 0) return back; }
    const hail = this.greet();
    if (hail >= 0) return hail;
    if (!m.walking && this.pass(this.offers, 560, 120)) {
      const p = g.nearest(b);
      if (m.act === 'hawk' && this.dist(p) < 14) { m.face(p.body.x, p.body.z, 0.12); m.watch(p.body.x, p.eyeY, p.body.z); }
      return 0;
    }
    return m.walking || g.distance(b.x, b.z) > 5 ? this.idle(10, 0.006) : this.idle(3, 0.002);
  }
  /** Goes to the square, and back there when they have strayed too far. Returns -1 as long as they are close to it. */
  private toMarket(bell: number): number {
    const { m, g } = this, b = m.body, [x, y, z] = middle(cellOf(bell)), far = Math.hypot(x - b.x, z - b.z);
    if (g.world.loaded(unX(bell), unZ(bell)) && !g.sim.posts.bells.has(bell)) { this.bell = null; this.returns = false; return -1; }
    if (far > STRAYS && !this.returns) { this.returns = true; this.tried = 0; m.halt(); }
    if (far < STRAYS / 2) this.returns = false;
    if (!this.returns) return -1;
    if (!m.walking && (g.tick + m.id) % 10 === 0) {
      if (++this.tried > VAIN) { this.returns = false; if (far > STRAYS) this.bell = null; return -1; } // it hangs behind a wall
      m.go(x, y, z, 700);
    }
    return m.spec.walk * 1.2;
  }
  /** Keeps its llamas on a rope. */
  private lead() {
    const { m, g } = this, own = g.tethers.all(m).length;
    if (own >= 2) return;
    const q = g.mobs.list.find((o) => o.kind === LLAMA && !o.dead && o.owner === null && !o.rider && !g.tethers.of(o) && m.near(o.body) < 9);
    if (q) g.tethers.join(q, m);
  }
  /** Time to go. Out of sight they are gone, together with whatever they still lead. */
  private leave(): number {
    const { m, g } = this, b = m.body, p = g.nearest(b).body;
    m.sits = false;
    if (g.distance(b.x, b.z) > 26 || --this.left < -1800) {
      const seen = g.distance(b.x, b.z) < 26;
      for (const q of [m, ...g.tethers.all(m).map((t) => g.tethers.other(t, m))]) if (q === m || (q as Mob).owner === null) { const o = (q as Mob).body; if (seen) g.fx.poof(o.x, o.y, o.z, o.w / 2, o.h * 0.6, 0.8); (q as Mob).lost = true; }
      return 0;
    }
    if (!m.walking && (g.tick + m.id) % 10 === 0) m.wander(16, { x: p.x, z: p.z });
    return m.spec.walk * 1.4;
  }
  override save() { return { ...super.save(), left: this.left, ...(this.bell !== null && { bell: this.bell }) }; }
  override resume(s: Record<string, number>) { super.resume(s); this.left = s.left ?? STAYS; this.bell = Number.isSafeInteger(s.bell) && s.bell! >= 0 ? s.bell! : null; }
}
