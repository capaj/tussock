import { clamp } from '../../core/math.ts';
import {
  CITIZEN_COOK, CITIZEN_GUARD, CITIZEN_PROP, CITIZEN_RADIUS, CITIZEN_ROLES, CITIZEN_TITLE,
  TEACHER_MONOLOGUES, WARDEN_MONOLOGUES, WARDEN_PROP, WARDEN_TITLE,
  citizenTrades, isSchoolWarden, type CitizenRole,
} from '../../game/citizen_trades.ts';
import type { Stack } from '../../game/inventory.ts';
import type { Person, Stage } from '../../game/stage.ts';
import type { Job, Trade } from '../../game/trades.ts';
import * as B from '../../world/blocks.ts';
import * as F from '../../world/furniture.ts';
import type { Deed, Mob } from '../mobs.ts';
import { isMob, type Spot } from '../wit.ts';
import { Merchant, type Pastime } from './folk.ts';

/** What goes on at their post as long as nobody wants anything from them, and for how many ticks out of how many. */
const PASTIMES: Record<CitizenRole, readonly Pastime[]> = {
  police: [['peer', null], ['think', null], ['point', null]],
  burger_chef: [['hawk', 'hamburger'], ['think', null]],
  ikea: [['point', null], ['think', null]],
  pizza_chef: [['hawk', 'pizza_slice'], ['think', null]],
  banker: [['write', 'book'], ['think', null]],
  toy_clerk: [['juggle', null], ['cheer', null]],
  teacher: [['read', 'book'], ['point', null], ['think', null]],
  gym_coach: [['stretch', null], ['clap', null], ['cheer', null]],
  pirate: [['peer', null], ['laugh', null]],
  rancher: [['feed', 'wheat'], ['stretch', null]],
  barista: [['drink', 'honey'], ['think', null]],
  gamer: [['dance', null], ['cheer', null]],
  lifeguard: [['peer', null], ['stretch', null]],
  knight: [['peer', null], ['stretch', null]],
  mystic: [['swirl', 'flicker_pearl'], ['read', 'book']],
  neighbor: [['eat', 'bread'], ['stretch', null], ['think', null]],
};
const WARDS: readonly Pastime[] = [['peer', null], ['think', null]], EVERY = 640, LONG = 280;

/**
 * Lively Helix's Town NPCs: Police Officers, McDonald's Chefs, IKEA Salesmen, Pizza Chefs,
 * Bank Tellers, Toy Store Clerks, Teachers, Gym Trainers, Pirate Captains, and Town Neighbors.
 * Each citizen keeps their home post/shop, holds a role prop, chats with players & neighbors,
 * performs thematic work animations (grilling burgers, patrolling streets), fights off hostile
 * mobs if they are a guard/officer, and trades custom role-specific goods.
 */
export class Citizen extends Merchant {
  home: Spot | null = null;
  radius = 0;
  private plan: 'post' | 'stroll' | 'chat' = 'post';
  private left = this.g.rng.int(60, 220);
  private pal: Mob | null = null;
  private cookTimer = this.g.rng.int(40, 140);
  /** For how many more ticks they stir what is on this stove. */
  private stirs = 0;
  private stove: Spot | null = null;
  /** Active cheesy school monologue playback state (for School Teachers & School Wardens). */
  private speech: { lines: readonly string[]; step: number; wait: number; who: Person } | null = null;
  private speechCooldown = 0;
  private speechPick = 0;

  constructor(m: Mob, g: Stage) {
    super(m, g);
    this.stays = true;
  }

  get role(): CitizenRole { return CITIZEN_ROLES[this.m.coat & 15]!; }
  get warden(): boolean { return isSchoolWarden(this.m); }
  override get roleTitle(): string { return this.warden ? WARDEN_TITLE : CITIZEN_TITLE[this.m.coat & 15]!; }
  override get job(): Job { return 'farmer'; }
  override get wares(): readonly Trade[] { return citizenTrades(this.m.coat & 15, this.m.seed, this.warden); }

  private get guard() { return this.warden || CITIZEN_GUARD.has(this.role); }
  private get cook() { return CITIZEN_COOK.has(this.role); }
  private get prop(): string | null { return this.warden ? WARDEN_PROP : (CITIZEN_PROP[this.m.coat & 15] ?? null); }
  private get reachRadius() { return this.radius > 0 ? this.radius : CITIZEN_RADIUS[this.m.coat & 15]!; }
  private get monologues(): readonly (readonly string[])[] | null {
    return this.warden ? WARDEN_MONOLOGUES : this.role === 'teacher' ? TEACHER_MONOLOGUES : null;
  }

  /** Starts a short cheesy 3-line monologue directed at `who` (for School Teachers & School Wardens). */
  startMonologue(who: Person, force = false): boolean {
    const scripts = this.monologues;
    if (!scripts) return false;
    if (!force && (this.speech || this.speechCooldown > 0)) return false;
    const lines = scripts[this.speechPick++ % scripts.length]!;
    this.speech = { lines, step: 0, wait: 0, who };
    this.deliverSpeechLine();
    return true;
  }

  private deliverSpeechLine() {
    const s = this.speech, { m, g } = this;
    if (!s) return;
    const line = s.lines[s.step++];
    if (line) {
      for (const p of g.people) {
        if (!p.dead && (p === s.who || this.dist(p) < 12)) p.hear(line);
      }
      m.say('idle');
      m.begs = true;
    }
    if (s.step >= s.lines.length) {
      this.speech = null;
      this.speechCooldown = 700; // ~35s quiet spell before repeating
    } else {
      s.wait = 68; // ~3.4s between lines so each line reads clearly
    }
  }

  private tickMonologue() {
    if (this.speechCooldown > 0) this.speechCooldown--;
    if (this.speech) {
      const s = this.speech;
      if (s.who.dead || !this.g.people.includes(s.who) || this.dist(s.who) > 14) {
        this.speech = null;
        this.m.begs = false;
        this.speechCooldown = 200;
        return;
      }
      this.m.face(s.who.body.x, s.who.body.z, 0.2);
      this.m.watch(s.who.body.x, s.who.eyeY, s.who.body.z);
      this.m.begs = true;
      if (--s.wait <= 0) this.deliverSpeechLine();
      return;
    }
    if (this.speechCooldown <= 0 && this.monologues && this.beat) {
      const listener = this.g.people.find((p) => !p.dead && this.dist(p) < 7.5 && this.sees(p));
      if (listener) this.startMonologue(listener);
    }
  }

  override accepts(key: string, who: Person): Deed | null {
    const { m } = this;
    if (key === 'bread' && m.hp < m.full - 0.01 && !m.anger) return 'heal';
    return super.accepts(key, who);
  }

  override given(what: Deed, s: Stack | null, who: Person): boolean {
    if (super.given(what, s, who)) {
      if (what === 'ask' && this.monologues && !this.speech) this.startMonologue(who, true);
      return true;
    }
    return false;
  }

  /** Police Officers and Castle Knights stand their ground instead of panicking at monsters. */
  protected override menace(): Mob | null {
    return this.guard ? null : super.menace();
  }

  override live(): number {
    const { m, g } = this, b = m.body;
    this.anew(this.prop);
    if (!this.home) this.home = [Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z)];
    this.restock();
    this.tickMonologue();
    for (const v of [this.recover(), this.panic(), this.attend()]) if (v >= 0) return v;
    if (this.speech) { m.halt(); return 0; }

    // Guards (Police Officers & Castle Knights) actively defend Helix's Town from hostile mobs!
    if (this.guard) {
      const fight = this.defend();
      if (fight >= 0) return fight;
    }

    // Notice & warmly greet nearby players who walk up to browse or chat
    const hail = this.greet(true);
    if (hail >= 0) return hail;
    const nearPlayer = g.people.find((p) => !p.dead && this.dist(p) < 4.2 && this.sees(p));
    if (nearPlayer && !m.walking) {
      m.face(nearPlayer.body.x, nearPlayer.body.z, 0.18);
      m.watch(nearPlayer.body.x, nearPlayer.eyeY, nearPlayer.body.z);
    }

    // Return smoothly toward home post if drifted outside patrol/shop radius
    const [hx, hy, hz] = this.home;
    const rad = this.reachRadius;
    const away = Math.hypot(b.x - (hx + 0.5), b.z - (hz + 0.5));
    if (away > rad + 2.5) {
      m.begs = false;
      m.held = this.prop;
      if (!m.walking && (g.tick + m.id) % 10 === 0) m.go(hx + 0.5, hy, hz + 0.5, 600);
      return m.spec.walk * 1.3;
    }

    if (--this.left <= 0) {
      m.begs = false;
      m.halt();
      const roll = g.rng.next();
      this.pal = rad >= 5 && roll > 0.72 ? this.neighbor() : null;
      this.plan = this.pal ? 'chat' : roll < (rad <= 4 ? 0.78 : 0.40) ? 'post' : 'stroll';
      this.left = g.rng.int(160, 420);
    }

    if (this.plan === 'chat') return this.chatWithPal();
    if (this.plan === 'post') return this.tendPost();

    // Gentle stroll around their shop, plaza, or avenue
    m.held = g.rng.chance(0.01) ? this.prop : m.held;
    return this.idle(Math.min(rad, 9), rad <= 4 ? 0.008 : 0.018);
  }

  /** Stands by their counter or landmark post, holds their signature prop, and performs role work! */
  private tendPost(): number {
    const { m, g } = this, b = m.body;
    const prop = this.prop;
    if (prop && !m.held) m.held = prop;
    const [hx, hy, hz] = this.home!;
    const distHome = Math.hypot(b.x - (hx + 0.5), b.z - (hz + 0.5));
    if (distHome > Math.max(1.8, this.reachRadius * 0.45)) {
      if (!m.walking && (g.tick + m.id) % 12 === 0) m.go(hx + 0.5, hy, hz + 0.5, 450);
      return m.spec.walk * 1.1;
    }
    m.halt();
    if (this.stirs > 0 && this.stove) {
      const [x, y, z] = this.stove;
      m.face(x + 0.5, z + 0.5, 0.35);
      m.act = 'stir';
      if (--this.stirs % 24 === 0) g.fx.smoke(x + 0.5, y + 1.05, z + 0.5, 3, 0.85);
    } else if (this.cook && --this.cookTimer <= 0) {
      this.cookTimer = g.rng.int(90, 200);
      // Look for a nearby stove to mix & stir a sauce or some dough at!
      this.stove = this.findNearbyStove();
      if (this.stove) this.stirs = g.rng.int(60, 120);
    } else this.pass(this.warden ? WARDS : PASTIMES[this.role], EVERY, LONG);
    return 0;
  }

  private findNearbyStove(): Spot | null {
    const { g } = this, b = this.m.body, bx = Math.floor(b.x), by = Math.floor(b.y + 0.1), bz = Math.floor(b.z);
    const stoveId = F.ID.stove;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const id = g.get(bx + dx, by, bz + dz) & 255;
      if (id === stoveId || id === B.CAMPFIRE) return [bx + dx, by, bz + dz];
    }
    return null;
  }

  /** Police Officers & Castle Knights chase down and fight hostile monsters near their beat. */
  private defend(): number {
    const { m, g } = this;
    const [hx, , hz] = this.home!;
    const maxBeat = this.reachRadius + 10;
    let foe = m.foe instanceof Object && isMob(m.foe) && !m.foe.dead && !m.foe.lost ? m.foe : null;
    if (foe && (this.dist(foe) > 16 || Math.hypot(foe.body.x - hx, foe.body.z - hz) > maxBeat)) { foe = null; m.foe = null; }
    if (!foe && this.beat) {
      let best = 14;
      for (const q of g.mobs.list) {
        if (!q.spec.hostile || q.dead || q.lost || q.kind === 'citizen') continue;
        const d = this.dist(q);
        if (d < best && Math.hypot(q.body.x - hx, q.body.z - hz) <= maxBeat && this.sees(q)) { best = d; foe = q; }
      }
      if (foe) m.foe = foe;
    }
    if (!foe) return -1;
    m.held = 'iron_blade';
    m.begs = false;
    m.sits = false;
    const f = foe.body, d = this.dist(foe);
    m.face(f.x, f.z, 0.3);
    m.watch(f.x, f.y + f.h * 0.7, f.z);
    if (d < 2.2) {
      m.halt();
      if (!m.strike && !m.cooldown) { m.begin(16); m.cooldown = 18; }
      return 0;
    }
    if (!m.walking || (g.tick + m.id) % 8 === 0) m.go(f.x, f.y, f.z, 500);
    return m.spec.run;
  }

  override land() {
    const { m, g } = this, b = m.body;
    if (this.guard && m.foe && !m.foe.dead && this.dist(m.foe) < 2.8) {
      this.bite(m.foe, 6, { push: 0.55 });
      g.audio.play('clank', b.x, b.y + 1, b.z, 0.4);
      return;
    }
    if (this.cook) {
      const x = b.x + Math.sin(m.yaw) * 0.7, z = b.z + Math.cos(m.yaw) * 0.7;
      g.fx.smoke(x, b.y + 1.0, z, 2, 0.9);
      g.audio.play('hiss', x, b.y + 1.0, z, 0.14);
    }
  }

  private neighbor(): Mob | null {
    const { m, g } = this;
    const near = g.mobs.list.filter((q) => q !== m && !q.dead && q.wit instanceof Citizen && !q.wit.busy && q.wit.plan !== 'chat' && m.near(q.body) < 12);
    return near.length ? g.rng.pick(near) : null;
  }

  private chatWithPal(): number {
    const { m, g, pal: q } = this, w = q?.wit;
    if (!q || q.dead || q.lost || !(w instanceof Citizen) || w.busy || m.near(q.body) > 16) { this.left = 0; return 0; }
    const f = q.body, b = m.body;
    if (Math.hypot(f.x - b.x, f.z - b.z) > 2.0) {
      if (this.reach([Math.floor(f.x), Math.floor(f.y + 0.1), Math.floor(f.z)], 2.0) === null) this.left = 0;
      return m.spec.walk * 1.2;
    }
    m.halt();
    m.face(f.x, f.z, 0.2);
    m.watch(f.x, f.y + f.h * 0.9, f.z);
    if (w.pal !== m || w.plan !== 'chat') { w.pal = m; w.plan = 'chat'; w.left = this.left; q.halt(); }
    const turn = Math.floor(g.tick / 60) % 2 === (m.id < q.id ? 0 : 1);
    if (turn && !m.begs && g.rng.chance(0.45)) m.say('idle');
    m.begs = turn;
    if (!turn) m.act = 'listen';
    return 0;
  }

  override save(): Record<string, number> {
    const [hx, hy, hz] = this.home ?? [0, -1, 0];
    return {
      ...super.save(),
      ...(hy >= 0 ? { hx, hy, hz } : {}),
      ...(this.radius > 0 ? { rad: this.radius } : {}),
    };
  }

  override resume(s: Record<string, number>) {
    super.resume(s);
    if (Number.isInteger(s.hx) && Number.isInteger(s.hy) && Number.isInteger(s.hz)) this.home = [s.hx!, s.hy!, s.hz!];
    if (Number.isFinite(s.rad) && s.rad! > 0) this.radius = clamp(Math.round(s.rad!), 1, 32);
  }
}
