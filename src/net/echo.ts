import { Rng, angleDelta, clamp } from '../core/math.ts';
import { Act, type Plan } from '../entity/flight.ts';
import { Flier, Flock } from '../entity/flock.ts';
import { Mob, Mobs } from '../entity/mobs.ts';
import { Ride, Rides, Steed } from '../entity/rides.ts';
import { Post, Tethers, type End } from '../entity/tethers.ts';
import { BATS, POCKETED, Things, breaks, lasts, picked, reaches, within, type Drop, type Shot } from '../entity/things.ts';
import { bundle, type Stack } from '../game/inventory.ts';
import { Mover, sense } from '../game/physics.ts';
import { adapt, PACE } from '../entity/gait.ts';
import { UNREAD } from '../game/runes.ts';
import type { Player } from '../game/player.ts';
import type { Luck, Person, Stage } from '../game/stage.ts';
import * as B from '../world/blocks.ts';
import type { Link } from './link.ts';
import { ABSENT, DICE, TAGS, tagOf, type DropState, type EndState, type FallState, type FlierState, type MobState, type OrbState, type RideState, type ShotState, type TetherState } from './wire.ts';

/** Metres the player's own mount may be ahead of what the server has heard of it before the server is taken to know better. On wings that is not even two seconds. */
const AHEAD = 12, SOARS = 40;
/** How many metres farther away everybody else has to be for something to be the player's without asking: as far as somebody runs in half a second, which is what it takes on a slow line until the server has heard of it. */
const LEAD = 3;
/** For how many ticks the player waits for an answer after asking for something. */
const PATIENCE = 12;

/** So close to a block that the player breaks, somebody else may have been quicker to break it. */
const RIVAL = 8;
/** For how many ticks something is shown of which the server has never said a word. */
const UNHEARD = 400;
/** When something lies still: metres it may move from one report to the next, and for how many of them. After so many ticks it need not. */
const STILL = 0.003, RESTS = 3, RESTLESS = 100;
/** On a fast line the server may say that a shot has come to its end just before it does so here. It has so many more ticks to get there, or nobody would show the player how it ends. */
const GRACE = 3;

/** Something that is here before the server has heard of it. Then it has a number there as well (0 = not known yet), and the reports after this tick know of it. */
interface Early { id: number; since: number; /** It has come to an end here, and is not seen until the server says what became of it. */ over: boolean }
/** A thing on its way to the ground. By the last word of the server it is there, and has not moved for so many reports. Where the two lie apart, it glides over. */
interface Sown extends Early { d: Drop; /** It came out of a block. */ dug: boolean; there: Spot | null; still: number; off: number[] | null }
interface Cast extends Early { a: Shot; /** In how many reports it has been in a wall already, or gone, while it was still on its way here. */ late: number }
interface Spot { readonly x: number; readonly y: number; readonly z: number }
/** What was here first is a little older here than on the server, and can be picked up from this tick on. */
type Elder = Drop & { lead?: number; ripe?: number };
const heard = <T extends Early>(all: Map<number, T>) => new Map([...all.values()].filter((q) => q.id).map((q) => [q.id, q]));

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
      c.grow = s.grow; c.aim = s.aim ? who(s.aim) : null; c.held = s.held; c.act = s.act; c.high = s.high; c.borne = s.laden && s.kind === 'parrot' ? c.aim : null;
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
        if ((c.rider || c.person) && !s.aloft && b.onGround && Math.abs(up) > 0.2 && Math.abs(up) < 1.2) c.sag -= up; // climbs a step without a jolt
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
 * Loose things as the server reports them, and those of the player, who does not wait for it. Whatever they drop, throw or dig out flies here at once and on the
 * server a little later, with the same dice and so to the same place; when the one over there has got there too, they become one. What the player picks up is
 * theirs at once as well, unless somebody else could be there before them. The server says afterwards whether it was still there. If it was not, they give it back.
 */
export class EchoThings extends Things {
  private readonly link: Link;
  /** What the player has asked for, and when. */
  private readonly asked = new Map<number, number>();
  /** What they have picked up without asking, by its number, where it lay, and up to which report it still seems to lie there. */
  private readonly claims = new Map<number, { s: Stack; at: Spot; stale: number }>();
  /** Those of them that are on their way into the pocket. */
  private flights: Drop[] = [];
  /** What the server did not let them have. From then on they ask for it. */
  private readonly denied = new Set<number>();
  /** The tick of the last report. */
  private told = 0;
  /** What the player has dropped or dug out, and what they have shot or thrown, by the numbers it got here. */
  private readonly sown = new Map<number, Sown>();
  private readonly cast = new Map<number, Cast>();
  constructor(game: Stage, link: Link) { super(game); this.link = link; }

  override drop(x: number, y: number, z: number, s: Stack, push?: [number, number, number], wait = 10): Drop {
    const no = this.link.deed(), dice = this.game.rng.int(0, DICE - 1);
    this.link.send(['drop', [s.key, s.n, s.wear ?? 0, s.lore ?? ''], [x, y, z], push ?? null, wait, no, dice]);
    return this.sow(this.loose(tagOf(no, 0), x, y, z, s, push, wait, new Rng(dice)));
  }
  private sow(d: Drop, dug = false): Drop { this.sown.set(d.id, { d, dug, id: 0, since: 0, over: false, there: null, still: 0, off: null }); this.drops.push(d); return d; }
  /** The player has broken a block. What comes out of it is rolled here with the dice that the server gets as well. */
  reap(no: number, dice: number, roll: (luck: Luck) => void) {
    const r = new Rng(dice);
    let i = 0;
    roll({ dice: r, lay: (x, y, z, s) => { if (i < TAGS) this.sow(this.loose(tagOf(no, i++), x, y, z, s, undefined, 10, r), true); } });
  }
  override shed(x: number, y: number, z: number, n: number) { if (n >= 1) this.link.send(['shed', [x, y, z], Math.floor(n)]); }
  override shoot(s: Omit<Shot, 'id' | 'px' | 'py' | 'pz' | 'age' | 'stuck' | 'seed'>): Shot {
    const at: [number, number, number] = [s.x, s.y, s.z], v: [number, number, number] = [s.vx, s.vy, s.vz], no = this.link.deed(), a: Shot = { ...s, id: tagOf(no, 0), px: s.x, py: s.y, pz: s.z, age: 0, stuck: false, seed: this.game.rng.next() };
    if (s.kind !== 'arrow') this.link.send(['lob', at, v, s.item ?? s.kind, s.back?.wear ?? 0, s.back?.lore ?? '', no]); else this.link.send(['shoot', at, v, s.damage, s.keep, s.fire ?? 0, s.push ?? 0.4, s.item === 'spectral_arrow', no]);
    if (s.kind !== 'eye') { this.cast.set(a.id, { a, id: 0, since: 0, over: false, late: 0 }); this.shots.push(a); } // only the server knows where that one wants to go
    return a;
  }
  /** Whom a shot of the player's may hit. */
  protected override get marks(): readonly Person[] { return [...this.game.people, ...this.link.peers.all.values()]; }
  /** On a fast line the news of what a shot has done is here before the shot. So it still ends at a creature that it has just killed. */
  protected override stops(q: Mob | Person): boolean { return !q.dead || (q instanceof Mob && q.gone <= GRACE); }
  override loft(x: number, y: number, z: number, fire: string) { this.link.send(['rocket', [x, y, z], fire]); }
  /** Who has sent it the server knows. But a gust of other people never takes a blow that is meant for whoever is behind it. */
  override strikes(a: Shot & { wild?: boolean }): boolean { return a.id > 0 && BATS.has(a.kind) && (a.kind !== 'gust' || !!a.wild); }
  override bat(a: Shot): boolean { if (!this.strikes(a)) return false; this.link.send(['hit', 'shot', a.id, 1, 0, 0, 0, 0]); return true; }
  override fall() {}
  override prime() {}
  /** Only the player's own body is pushed here; everything else is reported. */
  protected override movable() { const me = this.link.player; return me && !me.dead && !me.ride && !me.flying ? [me.body] : []; }

  /** The server says what it calls the things that a deed of the player's has brought about. Those it does not know were never there. */
  lies(no: number, ids: readonly number[], tick: number) {
    for (let i = 0; i < TAGS; i++) {
      const tag = tagOf(no, i), id = ids[i], c = this.claims.get(tag);
      for (const q of [this.sown.get(tag), this.cast.get(tag)]) if (q && id) { q.id = id; q.since = tick; }
      if (!id) { this.sown.delete(tag); this.cast.delete(tag); } else if (c) this.claims.set(id, c); // they have it already
    }
    this.sift();
  }
  /** Only what is still on its way is seen of what the player has thrown and dropped. */
  private sift() {
    this.drops = this.drops.filter((d) => d.id > 0 || d.taken >= 0 || this.sown.get(d.id)?.over === false);
    this.shots = this.shots.filter((a) => a.id > 0 || this.cast.get(a.id)?.over === false);
  }
  /** What the server says about something that the player still sees on its way to the ground. Returns whether from now on it is where the server says. */
  private meets(c: Sown, s: DropState, n: number): boolean {
    const { m, age } = c.d, { there } = c;
    c.d.s.n = n;
    c.still = there && Math.hypot(s.x - there.x, s.y - there.y, s.z - there.z) < STILL ? c.still + 1 : 0;
    c.there = s;
    if (s.by) return true; // somebody else was quicker
    if (c.still < RESTS && age < RESTLESS) return false;
    c.off ??= [m.x - s.x, m.y - s.y, m.z - s.z];
    const far = Math.hypot(...c.off);
    c.over ||= far > 4; // through a portal, for instance
    return c.over || far < 0.01;
  }

  follow(drops: readonly DropState[], falling: readonly FallState[], shots: readonly ShotState[], orbs: readonly OrbState[], who: (id: number) => Person | null, tick = 0) {
    const { claims, flights, sown, cast, asked, denied } = this, { tick: now } = this.game, known = new Map<number, Elder>(this.drops.filter((d) => d.id > 0 && !flights.includes(d)).map((d) => [d.id, d])), early = heard(sown), sent = heard(cast);
    this.told = tick;
    for (const [id, c] of claims) if (tick > c.stale + POCKETED * 2) claims.delete(id);
    // things lying together become one on the server, also with something in it that is in the satchel here
    const there = new Set(drops.map((s) => s.id)), inside = new Map<number, number>();
    for (const [id, { s, at, stale }] of claims) if (id > 0 && tick <= stale && !there.has(id)) { const pile = drops.find((q) => q.key === s.key && !q.by && q.n > s.n + (inside.get(q.id) ?? 0) && Math.abs(q.x - at.x) + Math.abs(q.y - at.y) + Math.abs(q.z - at.z) < 1.2); if (pile) inside.set(pile.id, s.n + (inside.get(pile.id) ?? 0)); }
    const me = this.link.player, left = (s: DropState) => { const c = claims.get(s.id), n = s.n - (inside.get(s.id) ?? 0); if (!c) return n; c.at = s; return s.by && who(s.by) === me ? 0 : tick > c.stale ? n : n - c.s.n; }; // the way into the pocket has been seen here already
    this.drops = drops.flatMap((s) => {
      const n = left(s), c = early.get(s.id);
      early.delete(s.id);
      if (n > 0 && c && !this.meets(c, s, n)) return [];
      if (c) { // its number here has had its day
        const at = asked.get(c.d.id);
        sown.delete(c.d.id);
        if (at !== undefined) asked.set(s.id, at);
        if (denied.has(c.d.id)) denied.add(s.id);
      }
      if (n <= 0) return [];
      const was: Elder | undefined = !c ? known.get(s.id) : c.over ? undefined : { ...c.d, lead: c.d.age + 1 - s.age, ripe: now + c.d.wait - 1 }, m = was?.m ?? new Mover(0.25, 0.25), { lead = 0, ripe = Infinity } = was ?? {};
      if (was) { m.px = m.x; m.py = m.y; m.pz = m.z; m.x = s.x; m.y = s.y; m.z = s.z; } else m.put(s.x, s.y, s.z);
      const by = s.by ? who(s.by) : null;
      return [{ id: s.id, m, s: bundle(s.key, n, s.wear, s.lore === 1 ? UNREAD : s.lore ? '||?' : ''), age: s.age + lead, wait: s.ready || now >= ripe ? 0 : 1, seed: was?.seed ?? s.seed, taken: by ? (was && was.taken >= 0 ? was.taken + 1 : 0) : -1, by, lead, ripe } satisfies Elder];
    });
    for (const c of early.values()) if (tick > c.since) sown.delete(c.d.id); // burnt, or part of another pile by now
    this.drops.push(...[...sown.values()].filter((c) => !c.over).map((c) => c.d), ...flights);
    const stones = new Map(this.falling.map((f) => [f.id, f]));
    this.falling = falling.map((s) => { const was = stones.get(s.id), m = was?.m ?? new Mover(0.98, 0.98); if (was) { m.px = m.x; m.py = m.y; m.pz = m.z; m.x = s.x; m.y = s.y; m.z = s.z; } else m.put(s.x, s.y, s.z); return { id: s.id, m, v: s.v }; });
    const flying = new Map(this.shots.map((a) => [a.id, a])), nobody = this.game.people[0]!;
    this.shots = shots.flatMap((s) => {
      const c = sent.get(s.id);
      sent.delete(s.id);
      if (claims.has(s.id) || (c && !s.home && (!s.stuck || this.nears(c)))) return []; // the player's own shot is ahead of what the server says, or will be there in a moment
      if (c) cast.delete(c.a.id);
      const was = !c ? flying.get(s.id) : c.over ? undefined : c.a;
      return [{ ...s, px: was?.x ?? s.x, py: was?.y ?? s.y, pz: was?.z ?? s.z, by: s.home ? who(s.to ?? 0) : nobody, damage: 0 }];
    });
    for (const c of sent.values()) if (tick > c.since && ((c.a.keep && c.a.back) || !this.nears(c))) { // it has found somebody and lies there now, or gone to pieces
      if (!c.over && breaks(c.a)) this.shards(c.a, c.a.x, c.a.y, c.a.z, this.link.raw.fx, this.link.raw.audio); // at somebody who is not in its way here
      cast.delete(c.a.id);
    }
    this.shots.push(...[...cast.values()].filter((c) => !c.over).map((c) => c.a));
    const grains = new Map(this.orbs.map((o) => [o.id, o]));
    this.orbs = orbs.map((s) => { const was = grains.get(s.id), m = was?.m ?? new Mover(0.2, 0.2); if (was) { m.px = m.x; m.py = m.y; m.pz = m.z; m.x = s.x; m.y = s.y; m.z = s.z; } else m.put(s.x, s.y, s.z); return { id: s.id, m, n: s.n, age: (was?.age ?? 0) + 1 }; });
  }
  /** The server is done with a shot that is still on its way here. Does it go on for now? A gust always does: only here it carries the player off. */
  private nears(c: Cast): boolean { return !c.over && !c.a.stuck && (c.a.kind === 'gust' || ++c.late <= GRACE); }
  /** No report has come in time. */
  rest() { for (const l of [this.drops, this.falling, this.orbs]) for (const { m } of l) m.stay(); for (const a of this.shots) { a.px = a.x; a.py = a.y; a.pz = a.z; } }
  /** Reaches for whatever lies at the player's feet and fits into the satchel, and for what they have thrown away although it was never theirs, wherever that is. */
  override tick() {
    const g = this.game, me = this.link.player;
    this.tickSlides();
    this.fly();
    this.tumble();
    this.dash();
    if (!me || me.dead) return;
    const waits = (id: number) => (this.asked.get(id) ?? -99) > g.tick - PATIENCE || this.told <= (this.claims.get(id)?.stale ?? -1);
    for (const d of this.drops) {
      const c = this.sown.get(d.id), due = c && !c.dug && !this.denied.has(d.id) ? Math.min(this.link.owed(d.s), d.s.n) : 0;
      if (d.taken >= 0 || waits(d.id) || (!due && (d.wait || !reaches(d, me) || (c?.dug && !c.id && this.rival(d.m))))) continue;
      const n = due || d.s.n - me.inv.wouldLeave(d.s);
      if (n <= 0) continue;
      const mine = due > 0 || this.first(d.id, d.m, me);
      this.link.send(mine ? ['take', d.id, n, true] : ['take', d.id, n]);
      if (!mine) { this.asked.set(d.id, g.tick); continue; }
      this.claim(d.id, { ...d.s, n }, d.m, me);
      if (n === d.s.n) { d.taken = 0; d.by = me; this.flights.push(d); this.sown.delete(d.id); } else d.s.n -= n;
    }
    for (const a of this.shots) {
      if (a.id < 0 || !(a.home ? a.by === me : a.stuck) || !a.keep || !within(a, me) || waits(a.id) || me.inv.wouldLeave(picked(a))) continue;
      const mine = a.home ? !this.denied.has(a.id) : this.first(a.id, a, me); // nobody else can catch what comes back
      this.link.send(mine ? ['pluck', a.id, true] : ['pluck', a.id]);
      if (mine) this.claim(a.id, picked(a), a, me, a.kind === 'harpoon'); else this.asked.set(a.id, g.tick);
    }
    this.shots = this.shots.filter((a) => !this.claims.has(a.id));
    if (g.tick % 200 === 0) for (const [id, at] of this.asked) if (at < g.tick - 100) this.asked.delete(id);
  }
  /** Is the player so much closer to it than everybody else that it can only be theirs? */
  private first(id: number, at: Spot, me: Player): boolean {
    const off = ({ body: b }: Person) => Math.hypot(at.x - b.x, at.y - b.y, at.z - b.z), far = off(me) + LEAD;
    return !this.denied.has(id) && ![...this.link.peers.all.values()].some((p) => !p.dead && off(p) < far);
  }
  /** Is somebody else around who may have been digging there? */
  private rival({ x, y, z }: Spot): boolean { return [...this.link.peers.all.values()].some(({ dead, body: b }) => !dead && Math.hypot(x - b.x, y - b.y, z - b.z) < RIVAL); }
  /** Puts it into the satchel. What is written on it only the server knows, so whatever has enchantments or a name of its own comes from there, but it is seen and heard right away, unless they owe it. */
  private claim(id: number, s: Stack, { x, y, z }: Spot, me: Player, sealed = !!s.lore) {
    const c = { s: sealed ? { ...s, lore: UNREAD } : s, at: { x, y, z }, stale: Infinity }, over = this.sown.get(id)?.id;
    this.claims.set(id, c);
    if (over) this.claims.set(over, c);
    if (!sealed) this.link.gets(s); else if (!this.link.owed(s)) me.gains(s.key, s.n);
  }
  /** The server says how many of those were there, and what tick it was. Returns what has to go back. */
  took(id: number, n: number, tick: number): Stack | null {
    const c = this.claims.get(id);
    if (!c) return null;
    if (n > 0) c.stale = tick; else for (const [k, q] of this.claims) if (q === c) { this.claims.delete(k); this.denied.add(k); }
    return n < c.s.n && !c.s.lore ? { ...c.s, n: c.s.n - n } : null;
  }
  /** What the player has dropped or dug out falls, whether or not there is any news. */
  private tumble() {
    const g = this.game;
    let less = false;
    for (const [tag, c] of this.sown) {
      const { d, off, there } = c, { m } = d;
      d.age++;
      if (d.wait > 0) d.wait--;
      m.stay();
      if (off && there) { off.forEach((v, i) => { off[i] = v * 0.7; }); m.x = there.x + off[0]!; m.y = there.y + off[1]!; m.z = there.z + off[2]!; }
      else if (!c.over && g.world.loaded(Math.floor(m.x), Math.floor(m.z))) c.over = this.drift(d) || m.y < -30;
      if (!c.id && d.age > UNHEARD) this.sown.delete(tag);
      less ||= c.over || !this.sown.has(tag);
    }
    if (less) this.sift();
  }
  /** What they have shot or thrown flies on, until it is in a wall, in pieces, or in somebody. What it does to them, or to anything else, happens on the server, and of whatever breaks the player sees only here how it does. Only the player, or what they steer, is carried off by their own gust right here, and what it does to doors and switches the server hears from here. */
  private dash() {
    if (!this.cast.size) return;
    const { fx, audio } = this.link.raw;
    for (const [tag, c] of this.cast) {
      const { a } = c;
      a.age++;
      a.px = a.x; a.py = a.y; a.pz = a.z;
      if (a.age > Math.min(UNHEARD, lasts(a))) { this.cast.delete(tag); continue; }
      if (c.over || a.stuck) continue;
      const len = Math.hypot(a.vx, a.vy, a.vz);
      if (len > 1e-4) {
        const { d, hit, who, what, best, bird } = this.ahead(a, len), at = bird ? bird.t : who ? best : -1;
        if (at >= 0 && (a.keep || a.loyal) && a.back) { a.x += d[0] * at; a.y += d[1] * at; a.z += d[2] * at; a.stuck = true; continue; } // either it falls down there or it comes back
        const lifts = a.kind === 'gust' ? [this.game.steered(this.link.player!) ?? this.link.player!] : null;
        if ((who || what) && !bird) { const X = a.x + d[0] * best, Y = a.y + d[1] * best, Z = a.z + d[2] * best; if (lifts) this.whirl(a, X, Y, Z, fx, audio, lifts); else if (breaks(a)) this.shards(a, X, Y, Z, fx, audio); }
        if (bird || who || what || (hit && (hit.v & 255) === B.END_CRYSTAL)) { c.over = true; continue; }
        if (hit) { a.stuck = this.thud(a, d, hit, fx, audio); if (lifts) this.whirl(a, a.x, a.y, a.z, fx, audio, lifts); a.age = 0; c.over = !a.stuck; continue; }
        a.x += a.vx; a.y += a.vy; a.z += a.vz;
      }
      if (this.brake(a)) delete a.fire;
    }
    this.sift();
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

  override arrive() {}
  override leave() {}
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
