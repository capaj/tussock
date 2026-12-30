import { angleDelta, clamp } from '../../core/math.ts';
import type { Harm, Stage } from '../../game/stage.ts';
import * as B from '../../world/blocks.ts';
import type { Mob } from '../mobs.ts';
import { called } from '../species.ts';
import { Flyer, isMob, type Being, type Spot, type Wit } from '../wit.ts';
import { ally, gang } from './folk.ts';
import { Hunter, folk } from './night.ts';

/** The coat of those who lead a band and carry its flag. */
export const CAPTAIN = 3;

/** Whom they are after. Children are left alone, as in the original. */
const grown = (q: Mob) => folk(q) && !q.grow;

/** One of a band that goes from homestead to homestead. They take what they want, but no house has ever come to harm because of them. */
export abstract class Raider extends Hunter {
  protected override sight = 26;
  protected override prey: ((q: Mob) => boolean) | null = grown;
  /** Whom it follows, and where it wants to get to. */
  leader: Mob | null = null;
  goal: Spot | null = null;
  /** Came for a homestead, and is in more of a hurry. */
  raids = false;
  /** Has had enough and walks away for good. */
  leaves = false;
  override get afield() { return !this.leaves; }

  override live(): number {
    const { m } = this, run = this.flee();
    if (run >= 0) return run;
    if (this.leaves) { if (m.foe) m.appease(); return this.march(); }
    const foe = m.bears?.foe ?? this.seek(this.sight, this.prey);
    if (foe && m.bears) { m.foe = foe; m.anger = Math.max(m.anger, 20); }
    return foe ? this.after(foe) : this.march();
  }
  /** On its way, alone or behind the one who leads. */
  protected march(): number {
    const { m, g, leader: q, goal } = this, b = m.body, pace = this.leaves ? m.spec.run : this.raids ? m.spec.walk * 1.7 : m.spec.walk;
    if (q && !this.leaves) {
      if (q.dead || q.lost || m.near(q.body) > 70) this.leader = null;
      else {
        const d = m.near(q.body), a = m.seed * 6.28;
        if (d > 6 || (d > 3.5 && q.walking)) { this.follow(q.body.x + Math.cos(a) * 2, q.body.y, q.body.z + Math.sin(a) * 2); return d > 12 ? m.spec.run * 0.8 : m.spec.walk * 1.15; }
        return this.idle(4, 0.006);
      }
    }
    if (goal && Math.hypot(goal[0] - b.x, goal[2] - b.z) > (this.raids ? 5 : 8)) { if (!m.walking && (g.tick + m.id) % 10 === 0) m.go(goal[0], goal[1], goal[2], 800); return pace; }
    return this.idle(9, 0.012);
  }
  /** They never harm each other. */
  override ward(harm: number, by: Being | null, _kind?: Harm): number { return by && isMob(by) && gang(by) ? 0 : harm; }
  override struck(by: Being): boolean { return (isMob(by) && ally(by)) || super.struck(by); }
  override fell(by: Being | null) { const { m, g } = this; if (m.kind === 'bandit' && m.coat === CAPTAIN && by && !isMob(by) && !this.raids) g.mobs.raids.mark(by); }
}

/** Winds up a crossbow, looks along it and lets go. */
class Bandit extends Raider {
  override at = 0.86;
  protected override after(foe: Being): number {
    const { m, g } = this, b = m.body, f = foe.body, d = this.dist(foe);
    m.watch(f.x, f.y + f.h * 0.8, f.z);
    if (this.clearly && d < 16 && !m.cooldown && !m.strike) { m.begin(34); m.cooldown = 60; g.audio.play('drawn', b.x, b.y + 1.3, b.z, 0.45); }
    if (this.clearly && d <= 3.5) { if (!m.walking) m.wander(8, { x: f.x, z: f.z }); return m.spec.run; }
    if (m.strike > 0 || (this.clearly && d < 9)) { if (!m.on) m.halt(); m.face(f.x, f.z, 0.3); return 0; }
    this.follow(f.x, f.y, f.z);
    return m.spec.run;
  }
  override land() {
    const { m, g } = this, { foe } = m, b = m.body;
    if (!foe) return;
    this.hurl({ kind: 'bolt', damage: 3, push: 0.4 }, foe, 1.7, { up: 0.68, out: 0.7, spread: 0.035 });
    g.audio.play('bow', b.x, b.y + 1.3, b.z, 0.8);
  }
}

/** Runs at people with an axe over its head. */
class Marauder extends Raider {
  override at = 0.42;
  protected override after(foe: Being): number { return this.charge(foe, { ticks: 15, wait: 24, reach: 0.9 }); }
  override land() { const { foe } = this.m; if (foe) this.bite(foe, 10, { push: 0.5, reach: 1.3 }); }
}

/** Thorns that are about to come out of the ground, or to snap: where, when, and what that means. */
interface Fang { x: number; y: number; z: number; yaw: number; at: number; out: boolean }
/** Ticks between the moment they show and the one they snap, as effects.ts draws them. */
const BITE = 9;
/** Keeps its distance, and lets others do the work: thorns from below, and imps. */
export class Warlock extends Raider {
  override at = 0.62;
  private fangs: Fang[] = [];
  private spell: 'jaws' | 'call' = 'jaws';
  /** Ticks until it can call for help again. */
  private spent = 100;
  protected override after(foe: Being): number {
    const { m, g } = this, r = g.rng, b = m.body, f = foe.body, d = this.dist(foe);
    m.watch(f.x, f.y + f.h * 0.8, f.z);
    if (m.strike > 0) { m.halt(); m.face(f.x, f.z, 0.3); return 0; }
    if (this.clearly && d < 17 && !m.cooldown) {
      const few = g.mobs.list.filter((q) => q.kind === 'imp' && !q.dead && m.near(q.body) < 24).length;
      this.spell = this.spent <= 0 && few < 6 && r.chance(0.65) ? 'call' : 'jaws';
      if (this.spell === 'call') this.spent = 340;
      m.begin(this.spell === 'call' ? 46 : 32);
      m.cooldown = this.spell === 'call' ? 120 : 100;
      g.audio.play('spell', b.x, b.y + 1.4, b.z, 0.6);
      return 0;
    }
    if (this.clearly && d < 8) { if (!m.walking) m.wander(10, { x: f.x, z: f.z }); return m.spec.run; }
    if (!this.clearly || d > 14) { this.follow(f.x, f.y, f.z); return m.spec.run; }
    m.halt();
    m.face(f.x, f.z, 0.2);
    return 0;
  }
  override pulse() {
    const { m, g } = this, b = m.body;
    if (this.spent > 0) this.spent--;
    if (m.strike > 0 && g.tick % 3 === 0) g.fx.sparkle(b.x, b.y + 2.1, b.z, 2, this.spell === 'call' ? [1.8, 0.7, 0.2] : [0.15, 1.3, 1.1]);
    if (!this.fangs.length) return;
    const now = this.fangs.filter((q) => q.at <= g.tick);
    if (!now.length) return;
    this.fangs = this.fangs.filter((q) => q.at > g.tick);
    for (const q of now) {
      if (!q.out) { g.fx.jaws(q.x, q.y, q.z, q.yaw); this.fangs.push({ ...q, at: g.tick + BITE, out: true }); continue; }
      g.audio.play('jaws', q.x, q.y + 0.3, q.z, 0.35);
      const near = (e: Being) => Math.hypot(e.body.x - q.x, e.body.z - q.z) < 0.55 + e.body.w / 2 && Math.abs(e.body.y - q.y) < 1.2;
      for (const p of g.people) if (this.fair(p) && near(p)) p.hurt(6, called(m.kind), { from: [q.x, q.z], push: 0, through: true, kind: 'magic' });
      for (const o of g.mobs.list) if ((folk(o) || o === m.foe) && this.fair(o) && near(o)) o.hurt(6, m, [q.x, q.z], 0, { kind: 'magic' });
    }
  }
  override land() {
    const { m, g } = this, { foe } = m, b = m.body;
    if (this.spell === 'call') { this.call(); return; }
    if (!foe) return;
    const f = foe.body, yaw = Math.atan2(f.x - b.x, f.z - b.z), low = Math.min(b.y, f.y), high = Math.max(b.y, f.y), put = (x: number, z: number, turn: number, wait: number) => { const y = this.floor(x, z, low, high); if (y !== null) this.fangs.push({ x, y, z, yaw: turn, at: g.tick + wait, out: false }); };
    if (this.dist(foe) < 3) { // two rings around itself
      for (let i = 0; i < 5; i++) { const a = yaw + (i / 5) * 6.283; put(b.x + Math.sin(a) * 1.5, b.z + Math.cos(a) * 1.5, a, 1); }
      for (let i = 0; i < 8; i++) { const a = yaw + (i / 8) * 6.283 + 0.4; put(b.x + Math.sin(a) * 2.5, b.z + Math.cos(a) * 2.5, a, 4); }
    } else for (let i = 0; i < 16; i++) { const d = 1.25 * (i + 1); put(b.x + Math.sin(yaw) * d, b.z + Math.cos(yaw) * d, yaw + Math.PI / 2, i + 1); }
  }
  /** The ground at a place, between the feet of the two or a step beyond. */
  private floor(x: number, z: number, low: number, high: number): number | null {
    const { get } = this.g, X = Math.floor(x), Z = Math.floor(z);
    for (let y = Math.floor(high) + 1; y >= Math.floor(low) - 1; y--) if (B.SOLID[get(X, y - 1, Z) & 255] && !B.SOLID[get(X, y, Z) & 255]) return y;
    return null;
  }
  /** Three of them come out of nowhere. */
  private call() {
    const { m, g } = this, r = g.rng, b = m.body;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * 6.283 + r.next(), q = g.mobs.add('imp', b.x + Math.cos(a) * 1.4, b.y + 1.2 + r.range(0, 0.6), b.z + Math.sin(a) * 1.4);
      q.foe = m.foe; q.anger = m.foe ? 400 : 0;
      if (q.wit instanceof Imp) q.wit.fades = r.int(600, 2380);
      g.fx.smoke(q.body.x, q.body.y + 0.3, q.body.z, 5, 0.7);
      g.fx.sparkle(q.body.x, q.body.y + 0.4, q.body.z, 5, [2.0, 0.8, 0.2]);
      q.say('idle');
    }
  }
}

/** Small, spiteful and not hindered by any wall. */
export class Imp extends Flyer {
  /** Ticks until it begins to fade, or null for one that nobody has called. */
  fades: number | null = null;
  private rush = 0;
  private wait = 20;
  private aside: Spot | null = null;
  protected override open() { return true; }
  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng, foe = this.seek(28, grown);
    if (this.fades !== null && --this.fades <= 0 && -this.fades % 20 === 0) { g.fx.smoke(b.x, b.y + 0.3, b.z, 2, 0.6); m.hurt(1, null, null, 0); }
    if (this.wait) this.wait--;
    if (!foe) {
      if (!this.aside || r.chance(0.02)) this.aside = [b.x + r.range(-5, 5), b.y + r.range(-1.5, 1.5) + (this.height(8) < 1.5 ? 1.5 : this.height(8) > 5 ? -1.5 : 0), b.z + r.range(-5, 5)];
      if (this.glide(...this.aside, m.spec.walk) < 0.6) this.aside = null;
      return;
    }
    const f = foe.body, x = f.x, y = f.y + f.h * 0.62, z = f.z, d = Math.hypot(x - b.x, y - b.y - b.h / 2, z - b.z);
    m.watch(f.x, f.y + f.h * 0.8, f.z);
    if (this.rush) { // straight at them, whatever stands between
      this.glide(x, y, z, m.spec.run * 1.15);
      if (d < 1.1 && !m.strike) { m.begin(9); this.rush = 0; this.wait = r.int(24, 60); this.aside = null; } else this.rush--;
      return;
    }
    if (!this.wait && d < 14) { this.rush = 50; m.say('alert'); return; }
    if (!this.aside || Math.hypot(this.aside[0] - x, this.aside[2] - z) > 9 || r.chance(0.04)) { const a = r.range(0, 6.283), k = r.range(3, 6); this.aside = [x + Math.cos(a) * k, y + r.range(0.4, 3), z + Math.sin(a) * k]; }
    if (this.glide(...this.aside, m.spec.run * 0.7) < 0.7) this.aside = null;
  }
  /** Flies there without minding what is in the way. Returns how far it still is. */
  private glide(x: number, y: number, z: number, speed: number): number {
    const { m } = this, b = m.body, dx = x - b.x, dy = y - b.y - b.h / 2, dz = z - b.z, d = Math.hypot(dx, dy, dz) || 1e-6, v = Math.min(speed / 20, d * 0.4) / d;
    b.vx += (dx * v - b.vx) * 0.2; b.vy += (dy * v - b.vy) * 0.2; b.vz += (dz * v - b.vz) * 0.2;
    b.x += b.vx; b.y = clamp(b.y + b.vy, 1, 250); b.z += b.vz;
    b.onGround = b.hitSide = false;
    if (Math.hypot(b.vx, b.vz) > 0.02) m.yaw += clamp(angleDelta(m.yaw, Math.atan2(b.vx, b.vz)), -0.35, 0.35);
    return d;
  }
  override land() { const { foe } = this.m; if (foe) this.bite(foe, 9, { push: 0.15, reach: 1.1 }); }
  override ward(harm: number, by: Being | null): number { return by && isMob(by) && gang(by) ? 0 : harm; }
  override struck(by: Being): boolean { const { m } = this; if (this.fair(by) && !(isMob(by) && ally(by))) { m.foe = by; m.anger = 400; } return true; }
  override save(): Record<string, number> | null { return this.fades === null ? null : { fades: this.fades }; }
  override resume(s: Record<string, number>) { if (s.fades !== undefined) this.fades = s.fades; }
}

/** Ticks a roar takes to build up, and how far it reaches. */
const BREATH = 22, ROAR = 4.2;
/** Heavy, horned and in a bad mood. It gores whoever is in front of it, and its roar throws everybody back. */
class WarOx extends Raider {
  override at = 0.45;
  private roar = 0;
  private next = 160;
  override pulse() {
    const { m, g } = this, b = m.body;
    if (this.next > 0) this.next--;
    m.swell += ((this.roar ? 1 : 0) - m.swell) * 0.3;
    if (m.swell < 0.01) m.swell = 0;
    if (!this.roar || --this.roar) return;
    const throws = (e: Being): [number, number] | null => { const dx = e.body.x - b.x, dz = e.body.z - b.z, d = Math.hypot(dx, dz) || 1; return d < ROAR + 1 && Math.abs(e.body.y - b.y) < 3 ? [dx / d, dz / d] : null; };
    for (const p of g.people) { const v = this.fair(p) ? throws(p) : null; if (v && p.hurt(6, called(m.kind), { from: [b.x, b.z], push: 0.2 })) p.shove(v[0] * 0.75, 0.42, v[1] * 0.75); }
    for (const q of g.mobs.list) if (folk(q) && this.fair(q)) { const v = throws(q); if (v && q.hurt(6, m, [b.x, b.z], 0.2)) { const k = q.spec.gives ?? 1; q.body.vx += v[0] * 0.6 * k; q.body.vz += v[1] * 0.6 * k; q.body.vy = Math.max(q.body.vy, 0.35 * k); } }
    for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; g.fx.dust(b.x + Math.cos(a) * 2.2, b.y + 0.1, b.z + Math.sin(a) * 2.2, g.get(Math.floor(b.x), Math.floor(b.y - 0.2), Math.floor(b.z)), 2); }
  }
  protected override after(foe: Being): number {
    const { m } = this;
    if (this.roar) { m.halt(); return 0; }
    if (!this.next && !m.strike && this.dist(foe) < ROAR) { this.roar = BREATH; this.next = 260; m.halt(); m.say('alert'); return 0; }
    return this.charge(foe, { ticks: 18, wait: 26, reach: 1.1 });
  }
  override land() { const { foe } = this.m; if (foe) this.bite(foe, 12, { push: 1.1, reach: 1.6 }); }
}

export const BANDIT_WITS: Record<string, new (m: Mob, g: Stage) => Wit> = { bandit: Bandit, marauder: Marauder, warlock: Warlock, imp: Imp, war_ox: WarOx };
