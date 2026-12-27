import { angleDelta, clamp } from '../core/math.ts';
import { Act, type Plan } from '../entity/flight.ts';
import { Flier, Flock } from '../entity/flock.ts';
import { Mob, Mobs } from '../entity/mobs.ts';
import { Ride, Rides, Steed } from '../entity/rides.ts';
import { Post, Tethers, type End } from '../entity/tethers.ts';
import { POCKETED, Things, picked, reaches, within, type Drop, type Shot } from '../entity/things.ts';
import { bundle, type Stack } from '../game/inventory.ts';
import { Mover, sense } from '../game/physics.ts';
import { adapt, PACE } from '../entity/gait.ts';
import { UNREAD } from '../game/runes.ts';
import type { Player } from '../game/player.ts';
import type { Person, Stage } from '../game/stage.ts';
import type { Link } from './link.ts';
import { ABSENT, type DropState, type EndState, type FallState, type FlierState, type MobState, type OrbState, type RideState, type ShotState, type TetherState } from './wire.ts';

/** Metres the player's own mount may be ahead of what the server has heard of it before the server is taken to know better. On wings that is not even two seconds. */
const AHEAD = 12, SOARS = 40;
/** How many metres farther away everybody else has to be for something to be the player's without asking: as far as somebody runs in half a second, which is what it takes on a slow line until the server has heard of it. */
const LEAD = 3;
/** For how many ticks the player waits for an answer after asking for something. */
const PATIENCE = 12;

/** Creatures as the server reports them. They do not think here, they only move and look the part. */
export class EchoMobs extends Mobs {
  private readonly known = new Map<number, Mob>();
  private readonly link: Link;
  /** The animal the player just got off, and until when the server may still think otherwise. */
  private left = { id: 0, until: 0 };
  constructor(game: Stage, link: Link) { super(game); this.link = link; }
  /** What comes alive does so on the server. */
  override crown() {}

  /** The animal that goes where the player wants. Its way is reckoned here and reported to the server. */
  get own(): Mob | null { const me = this.link.player; return (me && this.list.find((m) => m.rider === me && m.guided)) ?? null; }
  /** From now on nobody, or the player again, sits on it. */
  dismount(m: Mob | null) { this.left = { id: m?.id ?? 0, until: m ? this.game.tick + 30 : 0 }; if (m?.guided) this.stay(m); }
  private stay(m: Mob) { m.settle(); m.body.stay(); }
  /** No report has come in time. Everybody stays where they are, or their last step would be seen once more. */
  rest() { const { own } = this; for (const m of this.list) if (m !== own) this.stay(m); }

  follow(all: readonly MobState[], who: (id: number) => Person | null, nameOf: (id: number) => string | null) {
    const here = new Set<number>(), me = this.link.player, now = this.game.tick;
    for (const s of all) {
      here.add(s.id);
      let m = this.known.get(s.id);
      const fresh = !m || m.kind !== s.kind;
      if (fresh) { m = new Mob(this.game, s.kind, s.x, s.y, s.z, s.grow > 0, s.seed); m.id = s.id; m.coat = s.coat; m.grow = s.grow; m.fit(); this.known.set(s.id, m); }
      const c = m!, b = c.body, rider = s.rider ? who(s.rider) : null, late = !!me && rider === me && s.id === this.left.id && now < this.left.until, near = !fresh && Math.hypot(s.x - b.x, s.y - b.y, s.z - b.z) < (c.wings ? SOARS : AHEAD), steered = near && !!me && c.rider === me && c.guided;
      c.rider = late ? null : rider;
      const mine = steered && c.rider === me; // under way on this computer
      if (!mine) c.settle();
      if (c.coat !== s.coat || !s.grow !== !c.grow) { c.coat = s.coat; c.grow = s.grow; c.fit(); }
      c.grow = s.grow; c.aim = s.aim ? who(s.aim) : null; c.held = s.held; c.borne = s.laden && s.kind === 'parrot' ? c.aim : null;
      c.saddled = s.saddled; c.sits = s.sits; c.naps = s.naps; c.waits = s.waits; c.begs = s.begs; c.fondled = s.petted ? 1 : 0; c.anger = s.mad ? 1 : 0; c.laden = s.laden; c.poor = s.poor; if (s.packed !== !!c.packs) c.packs = s.packed ? [] : null; c.collar = s.collar; c.gift = s.gift;
      c.owner = s.owner === 0 ? null : s.owner === ABSENT ? '\n' : (nameOf(s.owner) ?? '\n').toLowerCase(); // no name has a line break in it
      c.hp = s.life * c.full;
      c.headYaw = s.headYaw; c.headPitch = s.headPitch;
      if (fresh) c.grazePrev = s.graze;
      if (fresh || (s.kind === 'panda' && s.swell < c.swell)) c.swellPrev = s.swell;
      if (fresh || s.strike < c.strike) c.strikePrev = s.strike;
      c.graze = s.graze; c.swell = s.swell; c.strike = s.strike;
      c.outlined = !!s.glowing; c.sheared = s.sheared; c.dye = s.dye; c.rest = s.keen ? 0 : 1;
      c.burning = s.burning; c.dead = s.dead; c.gone = s.gone; c.hurtTime = s.hurt ? Math.max(1, c.hurtTime - 1) : 0;
      if (mine) continue;
      if (late && near && c.guided) { b.stay(); continue; } // the player has just got off here, and the server has yet to hear of it
      const up = s.y - b.y;
      if (fresh || Math.hypot(s.x - b.x, up, s.z - b.z) > 4) { b.put(s.x, s.y, s.z); c.yaw = c.yawPrev = c.trod = s.yaw; c.stride = s.stride; c.sag = c.sagPrev = 0; } else {
        if (c.rider && !s.aloft && b.onGround && Math.abs(up) > 0.2 && Math.abs(up) < 1.2) c.sag -= up; // climbs a step without a jolt
        b.stay(); b.x = s.x; b.y = s.y; b.z = s.z;
      }
      b.vy = s.vy; b.onGround = !s.aloft;
      c.yaw += angleDelta(c.yaw, s.yaw);
      c.stridePrev = Math.abs(s.stride - c.stride) > 1.5 && c.spec.equine ? s.stride : c.stride; c.stride = s.stride; // its legs were counted on another computer until now
      c.gait = s.gait;
      if (c.spec.equine) { // what its legs do besides can be seen from the way it comes
        if (s.aloft) sense(this.game.get, b, 0); else b.wet = 0;
        c.carry(b.x - b.px, b.z - b.pz);
        c.falls = adapt(c.falls, c.stridePrev, c.stride, c.gait * PACE, c.seed);
      } else {
        if (c.spec.swims && s.aloft) sense(this.game.get, b, 0); else b.wet = 0;
        c.veer += (clamp(angleDelta(c.yawPrev, c.yaw) * 20, -9, 9) - c.veer) * 0.3;
        c.lift(Math.hypot(b.x - b.px, b.z - b.pz));
      }
    }
    for (const id of this.known.keys()) if (!here.has(id)) this.known.delete(id);
    this.list = [...this.known.values()];
  }
  /** Between two reports only the player is nudged aside. */
  override tick() {
    for (const m of this.list) m.ask();
    if (this.game.rides.of(this.link.player!)) return;
    for (const p of this.game.people) {
      if (p.flying) continue;
      const a = p.body;
      for (const m of this.list) { const b = m.body, dx = a.x - b.x, dz = a.z - b.z, r = (a.w + b.w) * 0.46, d = Math.hypot(dx, dz); if (!m.dead && !m.spec.flies && d > 0.01 && d < r && Math.abs(a.y - b.y) < 1.4) { const f = ((r - d) / r) * 0.021; a.vx += (dx / d) * f; a.vz += (dz / d) * f; } }
    }
  }
  override arrive() {}
  override leave() {}
}

/**
 * Loose things as the server reports them. Whatever is thrown from here goes to the server first. What the player picks up does not, unless somebody else could
 * be there before them: it is theirs at once, and the server says afterwards whether it was still there. If it was not, they give it back.
 */
export class EchoThings extends Things {
  private readonly link: Link;
  /** What the player has asked for, and when. */
  private readonly asked = new Map<number, number>();
  /** What they have picked up without asking, by its number, and up to which report it still seems to lie there. */
  private readonly claims = new Map<number, { s: Stack; stale: number }>();
  /** Those of them that are on their way into the pocket. */
  private flights: Drop[] = [];
  /** What the server did not let them have. From then on they ask for it. */
  private readonly denied = new Set<number>();
  /** The tick of the last report. */
  private told = 0;
  constructor(game: Stage, link: Link) { super(game); this.link = link; }

  override drop(x: number, y: number, z: number, s: Stack, push?: [number, number, number], wait = 10) { this.link.send(['drop', [s.key, s.n, s.wear ?? 0, s.lore ?? ''], [x, y, z], push ?? null, wait]); }
  override shed(x: number, y: number, z: number, n: number) { if (n >= 1) this.link.send(['shed', [x, y, z], Math.floor(n)]); }
  override shoot(s: Omit<Shot, 'id' | 'px' | 'py' | 'pz' | 'age' | 'stuck' | 'seed'>) {
    const at: [number, number, number] = [s.x, s.y, s.z], v: [number, number, number] = [s.vx, s.vy, s.vz];
    if (s.kind !== 'arrow') this.link.send(['lob', at, v, s.item ?? s.kind, s.back?.wear ?? 0, s.back?.lore ?? '']); else this.link.send(['shoot', at, v, s.damage, s.keep, s.fire ?? 0, s.push ?? 0.4, s.item === 'spectral_arrow']);
  }
  override loft(x: number, y: number, z: number, fire: string) { this.link.send(['rocket', [x, y, z], fire]); }
  override bat(a: Shot): boolean { if (a.kind !== 'fireball' && a.kind !== 'orb') return false; this.link.send(['hit', 'shot', a.id, 1, 0, 0, 0, 0]); return true; }
  override fall() {}
  override prime() {}
  /** Only the player's own body is pushed here; everything else is reported. */
  protected override movable() { const me = this.link.player; return me && !me.dead && !me.ride && !me.flying ? [me.body] : []; }

  follow(drops: readonly DropState[], falling: readonly FallState[], shots: readonly ShotState[], orbs: readonly OrbState[], who: (id: number) => Person | null, tick = 0) {
    const { claims, flights } = this, known = new Map(this.drops.filter((d) => !flights.includes(d)).map((d) => [d.id, d]));
    this.told = tick;
    for (const [id, c] of claims) if (tick > c.stale + POCKETED * 2) claims.delete(id);
    const me = this.link.player, lies = (s: DropState) => { const c = claims.get(s.id); return !c ? s.n : s.by && who(s.by) === me ? 0 : tick > c.stale ? s.n : s.n - c.s.n; }; // the way into the pocket has been seen here already
    this.drops = drops.flatMap((s) => {
      const n = lies(s);
      if (n <= 0) return [];
      const was = known.get(s.id), m = was?.m ?? new Mover(0.25, 0.25);
      if (was) { m.px = m.x; m.py = m.y; m.pz = m.z; m.x = s.x; m.y = s.y; m.z = s.z; } else m.put(s.x, s.y, s.z);
      const by = s.by ? who(s.by) : null;
      return [{ id: s.id, m, s: bundle(s.key, n, s.wear, s.lore === 1 ? UNREAD : s.lore ? '||?' : ''), age: s.age, wait: s.ready ? 0 : 1, seed: s.seed, taken: by ? (was && was.taken >= 0 ? was.taken + 1 : 0) : -1, by }];
    }).concat(flights);
    const stones = new Map(this.falling.map((f) => [f.id, f]));
    this.falling = falling.map((s) => { const was = stones.get(s.id), m = was?.m ?? new Mover(0.98, 0.98); if (was) { m.px = m.x; m.py = m.y; m.pz = m.z; m.x = s.x; m.y = s.y; m.z = s.z; } else m.put(s.x, s.y, s.z); return { id: s.id, m, v: s.v }; });
    const flying = new Map(this.shots.map((a) => [a.id, a])), nobody = this.game.people[0]!;
    this.shots = shots.filter((s) => !claims.has(s.id)).map((s) => { const was = flying.get(s.id); return { ...s, px: was?.x ?? s.x, py: was?.y ?? s.y, pz: was?.z ?? s.z, by: s.home ? who(s.to ?? 0) : nobody, damage: 0 }; });
    const grains = new Map(this.orbs.map((o) => [o.id, o]));
    this.orbs = orbs.map((s) => { const was = grains.get(s.id), m = was?.m ?? new Mover(0.2, 0.2); if (was) { m.px = m.x; m.py = m.y; m.pz = m.z; m.x = s.x; m.y = s.y; m.z = s.z; } else m.put(s.x, s.y, s.z); return { id: s.id, m, n: s.n, age: (was?.age ?? 0) + 1 }; });
  }
  /** No report has come in time. */
  rest() { for (const l of [this.drops, this.falling, this.orbs]) for (const { m } of l) m.stay(); for (const a of this.shots) { a.px = a.x; a.py = a.y; a.pz = a.z; } }
  /** Reaches for whatever lies at the player's feet and fits into the satchel. */
  override tick() {
    const g = this.game, me = this.link.player;
    this.tickSlides();
    this.fly();
    if (!me || me.dead) return;
    const waits = (id: number) => (this.asked.get(id) ?? -99) > g.tick - PATIENCE || this.told <= (this.claims.get(id)?.stale ?? -1);
    for (const d of this.drops) {
      if (d.wait || d.taken >= 0 || !reaches(d, me) || waits(d.id)) continue;
      const n = d.s.n - me.inv.wouldLeave(d.s);
      if (n <= 0) continue;
      const mine = this.first(d.id, d.m, me);
      this.link.send(mine ? ['take', d.id, n, true] : ['take', d.id, n]);
      if (!mine) { this.asked.set(d.id, g.tick); continue; }
      this.claim(d.id, { ...d.s, n }, me);
      if (n === d.s.n) { d.taken = 0; d.by = me; this.flights.push(d); } else d.s.n -= n;
    }
    for (const a of this.shots) {
      if (!(a.home ? a.by === me : a.stuck) || !a.keep || !within(a, me) || waits(a.id) || me.inv.wouldLeave(picked(a))) continue;
      const mine = a.home ? !this.denied.has(a.id) : this.first(a.id, a, me); // nobody else can catch what comes back
      this.link.send(mine ? ['pluck', a.id, true] : ['pluck', a.id]);
      if (mine) this.claim(a.id, picked(a), me, a.kind === 'harpoon'); else this.asked.set(a.id, g.tick);
    }
    this.shots = this.shots.filter((a) => !this.claims.has(a.id));
    if (g.tick % 200 === 0) for (const [id, at] of this.asked) if (at < g.tick - 100) this.asked.delete(id);
  }
  /** Is the player so much closer to it than everybody else that it can only be theirs? */
  private first(id: number, at: { x: number; y: number; z: number }, me: Player): boolean {
    const off = ({ body: b }: Person) => Math.hypot(at.x - b.x, at.y - b.y, at.z - b.z), far = off(me) + LEAD;
    return !this.denied.has(id) && ![...this.link.peers.all.values()].some((p) => !p.dead && off(p) < far);
  }
  /** Puts it into the satchel. What is written on it only the server knows, so whatever has enchantments or a name of its own comes from there, but it is seen and heard right away. */
  private claim(id: number, s: Stack, me: Player, sealed = !!s.lore) {
    this.claims.set(id, { s: sealed ? { ...s, lore: UNREAD } : s, stale: Infinity });
    if (sealed) me.gains(s.key, s.n); else me.grab(s);
  }
  /** The server says how many of those were there, and what tick it was. Returns what has to go back. */
  took(id: number, n: number, tick: number): Stack | null {
    const c = this.claims.get(id);
    if (!c) return null;
    if (n > 0) c.stale = tick; else { this.claims.delete(id); this.denied.add(id); }
    return n < c.s.n && !c.s.lore ? { ...c.s, n: c.s.n - n } : null;
  }
  /** Whatever the player picks up goes on flying, whether or not there is any news. */
  private fly() {
    if (!this.flights.length) return;
    for (const d of this.flights) { d.m.stay(); d.age++; this.pocket(d); }
    this.drops = this.drops.filter((d) => d.taken < POCKETED || !this.flights.includes(d));
    this.flights = this.flights.filter((d) => d.taken < POCKETED);
  }
}

/** Boats and carts as the server reports them. The boat the player steers is reckoned here and reported to the server instead. */
export class EchoRides extends Rides {
  private readonly link: Link;
  private news: readonly RideState[] | null = null;
  private who: (id: number) => Person | null = () => null;
  /** Which one the player just left, and until when the server may still think otherwise. */
  private left = { id: 0, until: 0 };
  constructor(game: Stage, link: Link) { super(game); this.link = link; }

  hear(all: readonly RideState[], who: (id: number) => Person | null) { this.news = all; this.who = who; }

  override launch(key: string, x: number, y: number, z: number, yaw: number) { this.link.send(['launch', key, x, y, z, yaw]); return null; }
  override mount(r: Ride | Steed, who: Person): boolean {
    if (r instanceof Steed) {
      if (who !== this.link.player || who.dead || this.of(who) || r.mob.rider || r.mob.dead || r.mob.grow) return false;
      this.herd.dismount(null);
      this.link.send(['ride', r.id]);
      return true;
    }
    if (who !== this.link.player || who.dead || this.of(who) || !r.riders.includes(null)) return false;
    this.left.until = 0;
    this.link.send(['ride', r.id]);
    return true;
  }
  override alight(who: Person) {
    const r = this.of(who);
    if (r && who === this.link.player) { if (r instanceof Steed) this.herd.dismount(r.mob); else this.left = { id: r.id, until: this.game.tick + 30 }; this.link.send(['alight']); }
    super.alight(who);
  }
  override strike(r: Ride, amount: number) { r.shake = 1; this.link.send(['hit', 'ride', r.id, clamp(amount, 0, 59), 0, 0, 0, 0]); }
  override stoke(r: Ride) { this.link.send(['stoke', r.id]); }

  private get herd() { return this.game.mobs as EchoMobs; }
  /** Is the player at the oars of this one? */
  private mine(r: Ride) { return r.boat && r.riders[0] !== null && r.riders[0] === this.link.player; }

  override tick() {
    const g = this.game, me = this.link.player, { news } = this;
    this.news = null;
    for (const r of this.list) { r.settle(); this.calm(r); }
    if (news) this.take(news);
    if (me?.dead) this.alight(me);
    for (const r of this.list) {
      if (this.mine(r)) { if (g.world.loaded(Math.floor(r.m.x), Math.floor(r.m.z))) this.sail(r); } else if (r.boat) for (const i of [0, 1] as const) r.oars[i] += r.row[i] * 0.26; // whoever rows is heard by themselves
    }
    if (me && !me.dead) { const m = this.herd.own; if (m) { if (g.world.loaded(Math.floor(m.body.x), Math.floor(m.body.z))) m.ridden(me.steer); else { m.settle(); m.body.stay(); } } }
    this.bump();
    for (const r of this.list) this.seat(r);
    this.hold();
  }
  private take(all: readonly RideState[]) {
    const g = this.game, me = this.link.player, known = new Map(this.list.map((r) => [r.id, r]));
    this.list = all.map((s) => {
      let r = known.get(s.id);
      const fresh = !r || r.kind !== s.kind, own = !!r && this.mine(r);
      if (!r || fresh) { r = new Ride(s.id, s.kind); r.m.put(s.x, s.y, s.z); r.yaw = r.yawPrev = s.yaw; r.pitch = r.pitchPrev = s.pitch; }
      s.riders.forEach((id, i) => { if (i < r.riders.length) { const p = id ? this.who(id) : null; r.riders[i] = p === me && s.id === this.left.id && g.tick < this.left.until ? null : p; } });
      r.fuel = s.lit ? 1 : 0;
      r.shake = Math.max(r.shake, s.shake);
      const { m } = r;
      if (own && this.mine(r) && Math.hypot(s.x - m.x, s.y - m.y, s.z - m.z) < 12) return r;
      if (Math.hypot(s.x - m.x, s.y - m.y, s.z - m.z) > 8) m.put(s.x, s.y, s.z);
      m.x = s.x; m.y = s.y; m.z = s.z; m.vx = m.x - m.px; m.vz = m.z - m.pz; m.vy = 0; m.onGround = !r.boat;
      r.yaw += angleDelta(r.yaw, s.yaw);
      r.pitch = s.pitch;
      r.spin = 0;
      r.row[0] = s.row[0]; r.row[1] = s.row[1];
      return r;
    });
  }
  /** The player gives way to what is in the way, and so does the boat they steer. */
  protected override bump() {
    const me = this.link.player;
    if (!me || me.dead || me.flying) return;
    const own = this.of(me), b = own instanceof Steed ? (own.mob.guided ? own.m : null) : own ? (this.mine(own) ? own.m : null) : me.body;
    if (!b) return;
    for (const r of this.list) {
      if (r === own) continue;
      const dx = r.m.x - b.x, dz = r.m.z - b.z, d = Math.hypot(dx, dz), near = (r.m.w + b.w) * 0.5;
      if (d >= near || d < 0.01 || b.y > r.m.y + r.m.h - 0.05 || b.y + b.h < r.m.y) continue;
      const f = ((near - d) / near) * 0.05;
      b.vx -= (dx / d) * f; b.vz -= (dz / d) * f;
    }
  }
}

/** Birds and insects as the server reports them: it says what each of them is about to do, and how they move is worked out here. */
export class EchoFlock extends Flock {
  private readonly around = new Map<number, Flier>();
  /** What will happen once this clock gets there. */
  private readonly soon: { at: number; id: number; s: FlierState | null }[] = [];
  /** The server's clock as it is shown: now and one tick ago. Runs evenly, although reports come unevenly. */
  private clock = -1;
  private was = -1;
  private told = -1;

  override now(alpha: number) { return this.was + (this.clock - this.was) * alpha; }
  hear({ tick, news, gone }: { tick: number; news: readonly FlierState[]; gone: readonly number[] }) {
    for (const s of news) this.soon.push({ at: s.plan.t0, id: s.id, s });
    for (const id of gone) this.soon.push({ at: tick, id, s: null });
  }
  /** The report of this tick is on screen now. */
  follow(tick: number) { this.told = tick; }

  override tick() {
    if (this.told < 0) return;
    const next = this.clock + 1, off = this.told - next;
    if (Math.abs(off) > 10) { this.clock = this.told; this.was = this.told - 1; } else { this.was = this.clock; this.clock = next + clamp(off * 0.1, -0.5, 0.5); }
    this.told++;
    let changed = false;
    for (let i = 0; i < this.soon.length; i++) {
      const { at, id, s } = this.soon[i]!;
      if (at > this.clock + 0.5) continue;
      this.soon.splice(i--, 1);
      const f = this.around.get(id);
      if (s && f?.kind === s.kind) { this.start(f, s.plan); continue; }
      changed = true;
      if (!s) { if (f) f.gone = true; this.around.delete(id); continue; }
      const n = new Flier(id, s.kind, s.look, s.seed, { x: s.plan.x, z: s.plan.z, lead: null, young: false }, s.plan);
      n.dead = s.plan.act === Act.Fall;
      this.around.set(id, n);
    }
    if (changed) this.list = [...this.around.values()];
  }
  private start(f: Flier, p: Plan) { f.begin(p); f.dead = p.act === Act.Fall; f.x = p.x; f.y = p.y; f.z = p.z; }
}

/** Ropes as the server reports them. */
export class EchoTethers extends Tethers {
  follow(all: readonly TetherState[], who: (id: number) => Person | null) {
    const g = this.game, end = (e: EndState): End | null => (e.kind === 'post' ? new Post(e.x, e.y, e.z) : e.kind === 'mob' ? g.mobs.list.find((m) => m.id === e.id) ?? null : e.kind === 'ride' ? g.rides.byId(e.id) ?? null : who(e.id));
    const known = new Map(this.list.map((t) => [t.id, t]));
    this.list = all.flatMap((s) => { const a = end(s.a), b = end(s.b), t = known.get(s.id); if (!a || !b) return []; if (!t) return [{ id: s.id, a, b }]; t.a = a; t.b = b; return [t]; });
  }
  override tick() {}
}
