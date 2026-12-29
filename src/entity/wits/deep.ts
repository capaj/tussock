import { angleDelta, clamp } from '../../core/math.ts';
import { engraved } from '../../game/runes.ts';
import { holds } from '../../game/items.ts';
import { free, moveBy, sense, travel, type Get } from '../../game/physics.ts';
import type { Harm, Person, Stage, Steer } from '../../game/stage.ts';
import * as B from '../../world/blocks.ts';
import type { Deed, Mob } from '../mobs.ts';
import { called, type MobKey } from '../species.ts';
import type { Shot } from '../things.ts';
import { Flyer, Wit, isMob, type Being } from '../wit.ts';
import { Hunter } from './night.ts';

type Spot = [number, number, number];

// ------------------------------------------------------------------ fire that thinks

/** Hovers, gathers fire for three seconds and throws three embers one after the other. */
class Kindler extends Flyer {
  protected override agile = 0.09;
  protected override turns = 0.25;
  /** Ticks for which it has gathered fire, embers it still has to throw, and ticks until it begins again. */
  private load = 0;
  private more = 0;
  private wait = 30;
  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng;
    if ((b.wet > 0.05 || m.drenched) && g.tick % 10 === 0) { m.hurt(1, null, null, 0); g.audio.play('hiss', b.x, b.y + 1, b.z, 0.5); if (m.dead) return; }
    if (g.tick % 7 === 0) g.fx.smoke(b.x + r.range(-0.3, 0.3), b.y + r.range(0.3, 1.7), b.z + r.range(-0.3, 0.3), 1);
    const foe = this.seek(32);
    if (this.wait) this.wait--;
    if (!foe) {
      this.load = this.more = 0;
      m.swell *= 0.9;
      if (this.led() || this.toGoal(m.spec.walk)) return;
      this.hover();
      if (r.chance(0.02)) { this.goal = this.above(b.x, b.y, b.z, 9, 0.4, 2.2); this.bored = 160; }
      return;
    }
    const f = foe.body, d = this.dist(foe), flat = Math.hypot(b.x - f.x, b.z - f.z) || 1;
    m.watch(f.x, f.y + f.h * 0.8, f.z);
    if (d < 2.1 && !m.cooldown && !m.strike) { m.begin(12); m.cooldown = 20; }
    if (this.more) { if (g.tick % 6 === 0) { this.spit(foe); if (!--this.more) { this.load = 0; this.wait = 100; } } } else if (this.clearly && d < 26 && !this.wait) { if (++this.load >= 60) this.more = 3; } else if (this.load) this.load--;
    m.swell += ((this.more ? 1 : this.load / 60) - m.swell) * 0.3;
    if (!this.clearly) { this.wend(f.x, f.y + 1.6, f.z, m.spec.run); return; }
    // keeps away while it gathers fire, comes for them in between
    const far = this.load || this.more ? 8 : 1.2;
    this.steer(f.x + ((b.x - f.x) / flat) * far, f.y + f.h / 2 + (far > 2 ? 1.7 : 0.4) + Math.sin(g.tick * 0.05 + m.seed * 9) * 0.5, f.z + ((b.z - f.z) / flat) * far, m.spec.run, false);
    m.face(f.x, f.z, 0.3);
  }
  private spit(foe: Being) {
    const { g, m } = this, b = m.body;
    this.hurl({ kind: 'ember', damage: 5, fire: 100, push: 0.2 }, foe, 0.9, { up: 0.75, out: 0.7, spread: 0.035, lead: 0.4 });
    g.audio.play('ember', b.x, b.y + 1.3, b.z, 0.8);
  }
  override land() { const { foe } = this.m; if (foe) this.bite(foe, 6); }
  /** Snow is the last thing it can stand. */
  override ward(harm: number, _by: Being | null, kind?: Harm) { return !harm && kind === 'arrow' ? 3 : harm; }
  override struck(by: Being): boolean { const { m } = this; if (this.fair(by)) { m.foe = by; m.anger = 300; } return true; }
}

/** Something as big as a hut that floats. */
abstract class Balloon extends Flyer {
  protected override agile = 0.035;
  protected override turns = 0.05;
  protected override ease = 0.05;
  protected override open(x: number, y: number, z: number) { const { g, m } = this, { w, h } = m.body, under = g.get(Math.floor(x), Math.floor(y - h / 2 - 0.4), Math.floor(z)) & 255; return free(g.get, x, y - h / 2 - 0.2, z, w + 0.5, h + 0.5) && B.KIND[under] !== 4; }
  protected override keep() {}
}
/** Drifts over dry lands at night, wails, and sends balls of fire that can be struck back. */
class Dirge extends Balloon {
  protected override readonly nightly = true;
  private load = 0;
  protected rove() {
    if (this.leaves()) { this.load = 0; this.m.swell *= 0.85; return; }
    const { m, g } = this, b = m.body, r = g.rng, foe = this.seek(64), c = foe?.body ?? b;
    if (!this.toGoal(foe ? m.spec.run : m.spec.walk)) { this.hover(); this.goal = foe ? this.dream(c.x, c.y + 13, c.z, 24, 7) : this.above(b.x, b.y, b.z, 24, 8, 18); this.bored = r.int(120, 260); }
    if (!foe || !this.clearly) { this.load = Math.max(0, this.load - 1); m.swell *= 0.85; return; }
    m.watch(c.x, c.y + 1, c.z);
    if (this.goal === null || Math.hypot(b.vx, b.vz) < 0.06) m.face(c.x, c.z, 0.05);
    if (++this.load === 34) m.say('bite');
    m.swell += ((this.load > 32 ? 1 : 0) - m.swell) * 0.25;
    if (this.load < 46) return;
    this.load = -14;
    m.begin(12);
    this.hurl({ kind: 'fireball', damage: 6, blast: 1, fire: 60, push: 0.4 }, foe, 0.8, { up: 0.4, out: 2.5, spread: 0.008, lead: 0, aim: 0.6 });
    g.audio.play('fireball', b.x, b.y + 2, b.z, 1);
  }
  override land() {}
  /** Nothing hurts it more than its own fire. */
  override ward(harm: number, by: Being | null, kind?: Harm) { return kind === 'fire' && by && !isMob(by) ? 1000 : harm; }
  override struck(by: Being): boolean { const { m } = this; if (this.fair(by)) { m.foe = by; m.anger = 300; } return true; }
}
/** Its good-humoured cousin. Follows whoever has a snowball, and in a harness it carries them through the air. */
class Lilt extends Balloon {
  /** Ticks for which it keeps still. */
  private still = 0;
  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng, small = m.grow > 0;
    if (m.hp < m.full && g.tick % 60 === 0) m.hp++;
    if (this.led()) return;
    if (g.people.some(({ body: f }) => m.deck && Math.abs(f.x - b.x) < b.w * 0.6 && Math.abs(f.z - b.z) < b.w * 0.6 && f.y > b.y + m.deck - 0.6 && f.y < b.y + m.deck + 2)) this.still = 10;
    if (this.still) { this.still--; this.goal = null; this.hover(); return; } // somebody stands on it
    const near = g.people.filter((p) => !p.dead && m.near(p.body) < 30), who = near.find((p) => holds(p, (k) => k === 'snowball')) ?? (small ? near[0] : undefined);
    m.begs = !!who && holds(who, (k) => k === 'snowball');
    if (who) { // the small ones stay with people anyway
      const f = who.body, d = Math.hypot(f.x - b.x, f.z - b.z) || 1, room = b.w / 2 + 2.4;
      m.watch(f.x, who.eyeY, f.z);
      this.goal = null;
      if (d > room + 0.8) { this.steer(f.x + ((b.x - f.x) / d) * room, f.y + b.h / 2 + 0.7, f.z + ((b.z - f.z) / d) * room, Math.min(m.spec.run, 1.2 + (d - room) * 0.5)); return; }
      this.hover();
      m.face(f.x, f.z, 0.06);
      return;
    }
    if (m.saddled || this.toGoal(m.spec.walk)) { if (m.saddled) this.hover(); return; } // waits for whoever put that harness on it
    this.hover();
    if (r.chance(0.02)) { this.goal = this.above(b.x, b.y, b.z, 18, 1.5, 7); this.bored = 300; }
  }
  /** Ahead means where the rider looks, up and down as well. */
  override drive(s: Steer | null): boolean {
    const { m, g } = this, b = m.body, up = s && m.rider ? m.rider.gaze[1] : 0, f = s ? clamp(s.forward, -0.4, 1) : 0, side = s ? s.strafe * 0.5 : 0, v = (m.top / 20) * (1 + 0.2 * m.has('swift'));
    if (s) m.yaw += clamp(angleDelta(m.yaw, s.yaw + Math.PI), -0.09, 0.09);
    const sin = Math.sin(m.yaw), cos = Math.cos(m.yaw), flat = Math.sqrt(Math.max(0, 1 - up * up)), to = (now: number, wish: number, k: number) => now + (wish * v - now) * k;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    b.vx = to(b.vx, (sin * f - cos * side) * flat, 0.09); b.vz = to(b.vz, (cos * f + sin * side) * flat, 0.09); b.vy = to(b.vy, clamp(up * f + (s?.leap ? 0.8 : 0), -1, 1), 0.12);
    moveBy(g.get, b, b.vx, b.vy, b.vz);
    b.fallen = b.landed = 0;
    return true;
  }
  override accepts(key: string): Deed | null | undefined { const { m } = this; return key === 'snowball' ? (m.grow ? 'feed' : m.hp < m.full ? 'heal' : null) : undefined; }
}

// ------------------------------------------------------------------ badger folk

/** What they give for an ingot of gold: weight, thing, how many. The numbers of the original, as far as there are such things here. */
export const BARTER: readonly (readonly [weight: number, key: string, least: number, most: number])[] = [
  [5, 'rune_book', 1, 1], [8, 'iron_boots', 1, 1], [8, 'flask_fireproof', 1, 1], [8, 'potion_fireproof', 1, 1], [10, 'water_vial', 1, 1], [10, 'dry_lilt', 1, 1], [10, 'iron_nugget', 10, 36], [10, 'flicker_pearl', 2, 4], [20, 'twine', 3, 9], [20, 'quartz', 5, 12], [40, 'obsidian', 1, 1], [40, 'crying_obsidian', 1, 3], [40, 'fire_charge', 1, 1],
  [40, 'hide', 2, 4], [40, 'soul_sand', 2, 8], [40, 'nether_brick', 2, 8], [40, 'spectral_arrow', 6, 12], [40, 'gravel', 8, 16], [40, 'blackstone', 8, 16],
];
const GOLD = 'gold_ingot', sett = (q: Mob) => q.kind === 'brock' || q.kind === 'brock_guard';
/** They cannot take their eyes off any of this. An ingot they pay for, and everything else they keep. */
const DEAR = new Set(['raw_gold', 'aurora_apple', 'enchanted_apple', 'golden_carrot', 'glistering_melon', 'clock', 'gilded_blackstone', 'nether_gold_ore']);
const dear = (key: string) => key === GOLD || DEAR.has(key) || (key.startsWith('gold_') && key !== 'gold_nugget');
/** Leaves people in peace who wear something made of gold, and swaps things for it. */
class Brock extends Hunter {
  override at = 0.86;
  protected override sight = 16;
  /** Ticks for which it still looks at what it got, from whom that was, and ticks until it is hungry. */
  private busy = 0;
  private from: Person | null = null;
  private fed = this.g.rng.int(1200, 6000);
  /** Those in a bastion keep razorbacks, and leave them alone. */
  protected override prey = (q: Mob) => q.kind === 'razorback' && this.fed <= 0 && !this.stays;
  private decent = (p: Person) => !p.gear.some((k) => k?.startsWith('gold_'));
  override live(): number {
    const { m, g } = this, b = m.body, r = g.rng;
    this.at = m.coat ? 0.4 : 0.86;
    if (this.fed > 0) this.fed--;
    if (m.held) { // nothing else matters now
      const f = this.from?.body;
      m.halt();
      m.begs = true;
      if (f && m.near(f) < 12) { m.face(f.x, f.z, 0.2); if (g.tick % 50 === 0) m.watch(f.x, f.y + 1.5, f.z, 16); }
      if (g.tick % 34 === 0) { g.audio.play('sniff', b.x, b.y + 1.4, b.z, 0.35); g.fx.sparkle(b.x + Math.sin(m.yaw) * 0.5, b.y + 1.3, b.z + Math.cos(m.yaw) * 0.5, 1, [1.6, 1.1, 0.3]); }
      if (--this.busy <= 0) this.swap();
      return 0;
    }
    if (this.beat && !m.foe && g.mobs.list.some((q) => (q.kind === 'hollow_brock' || q.kind === 'grave_boar') && !q.dead && m.near(q.body) < 6 && (m.scare(q.body.x, q.body.z, 60), true))) return 0;
    const run = this.flee();
    if (run >= 0) return run;
    if (m.foe && isMob(m.foe) && m.foe.dead) this.fed = r.int(2400, 9000);
    const lump = m.foe && !isMob(m.foe) ? undefined : this.beat || m.walking ? g.things.drops.find((d) => (d.s.key === GOLD || (dear(d.s.key) && !this.freight)) && !d.wait && d.taken < 0 && m.near(d.m) < 7) : undefined;
    if (lump) {
      if (m.near(lump.m) < 1.3) { const one = { ...lump.s, n: 1 }; if (--lump.s.n <= 0) g.things.gone(lump); if (one.key !== GOLD) this.freight = one; this.take(g.nearest(b), one.key); return 0; }
      this.follow(lump.m.x, lump.m.y, lump.m.z);
      return m.spec.run * 0.8;
    }
    const foe = this.seek(this.sight, this.prey, this.decent);
    return foe ? this.after(foe) : this.idle();
  }
  protected override after(foe: Being): number {
    const { m, g } = this, b = m.body, f = foe.body, d = this.dist(foe);
    if (m.coat) return this.charge(foe, { wait: 24 });
    m.watch(f.x, f.y + f.h * 0.8, f.z);
    if (this.clearly && d < 14 && !m.cooldown && !m.strike) { m.begin(34); m.cooldown = 58; g.audio.play('drawn', b.x, b.y + 1.3, b.z, 0.45); }
    if (this.clearly && d <= 4) { if (!m.walking) m.wander(8, { x: f.x, z: f.z }); return m.spec.run; }
    if (m.strike > 0 || (this.clearly && d < 9)) { m.halt(); m.face(f.x, f.z, 0.3); return 0; }
    this.follow(f.x, f.y, f.z);
    return m.spec.run;
  }
  override land() {
    const { m, g } = this, { foe } = m, b = m.body;
    if (!foe) return;
    if (m.coat) { this.bite(foe, 6); return; }
    this.hurl({ kind: 'bolt', damage: 3, push: 0.4 }, foe, 1.7, { up: 0.68, out: 0.7, spread: 0.035 });
    g.audio.play('bow', b.x, b.y + 1.3, b.z, 0.8);
  }
  /** Whoever strikes one of them has them all against them, gold or not. */
  override struck(by: Being): boolean {
    const { m, g } = this;
    if (!this.fair(by)) return true;
    for (const q of g.mobs.list) if (sett(q) && !q.dead && m.near(q.body) < 16 && q !== by) { q.foe = by; q.anger = 400; }
    return true;
  }
  private take(who: Person, key = GOLD) { const { m, g } = this, b = m.body; m.held = key; this.busy = 120; this.from = who; m.appease(); g.audio.play('coin', b.x, b.y + 1.2, b.z, 0.8); m.say('idle'); }
  /** Has seen enough of it, and gives something in return for an ingot. */
  private swap() {
    const { m, g } = this, b = m.body, r = g.rng, f = this.from?.body, near = f && m.near(f) < 12, dx = near ? f.x - b.x : Math.sin(m.yaw), dz = near ? f.z - b.z : Math.cos(m.yaw), d = Math.hypot(dx, dz) || 1, paid = m.held === GOLD;
    m.held = null;
    m.begs = false;
    this.from = null;
    if (!paid) return;
    let roll = r.next() * BARTER.reduce((s, o) => s + o[0], 0);
    const [, key, least, most] = BARTER.find((o) => (roll -= o[0]) <= 0) ?? BARTER[0]!;
    const goods = { key, n: r.int(least, most) };
    const gift = key === 'rune_book' || key === 'iron_boots' ? engraved(goods, new Map([['soul', r.int(1, 3)]])) : goods;
    g.things.drop(b.x, b.y + 1.2, b.z, gift, [(dx / d) * 0.16, 0.2, (dz / d) * 0.16]);
    g.audio.play('throw', b.x, b.y + 1.2, b.z, 0.5);
    m.say('idle');
  }
  override accepts(key: string): Deed | null { const { m } = this; return key === GOLD && !m.held && (!m.foe || isMob(m.foe)) ? 'give' : null; }
  override given(what: Deed, _s: unknown, who: Person): boolean { if (what !== 'give') return false; this.take(who); return true; }
}
/** Knows no mercy, gold or not, but does not stray far from its place. */
class Guard extends Hunter {
  protected override sight = 14;
  private home: Spot | null = null;
  override live(): number {
    const { m } = this, b = m.body, home = (this.home ??= [b.x, b.y, b.z]), far = m.near({ x: home[0], y: home[1], z: home[2] });
    if (!m.foe && far > 14) { this.follow(...home); return m.spec.walk * 1.4; }
    if (m.foe && far > 34) { m.appease(); return m.spec.walk; }
    return super.live();
  }
  override land() { const { foe } = this.m; if (foe) this.bite(foe, 10, { push: 0.6 }); }
}
/** What the depths have made of some of them. Harmless, until somebody strikes one. */
class Hollow extends Hunter {
  override live(): number {
    const { m } = this;
    if (m.foe && (!m.anger || !this.fair(m.foe) || this.dist(m.foe) > 40)) m.appease();
    return m.foe ? this.charge(m.foe) : this.idle();
  }
  override land() { const { foe } = this.m; if (foe) this.bite(foe, 5); }
  override struck(by: Being): boolean {
    const { m, g } = this;
    if (!this.fair(by)) return true;
    for (const q of g.mobs.list) if (q.kind === 'hollow_brock' && !q.dead && m.near(q.body) < 20 && q !== by) { q.foe = by; q.anger = g.rng.int(400, 1100); }
    m.say('alert');
    return true;
  }
}
/** Runs people down and tosses them into the air. */
class Boar extends Hunter {
  protected override sight = 15;
  protected override prey = this.m.kind === 'grave_boar' ? (q: Mob) => q.kind !== 'grave_boar' && !q.spec.flies : null;
  protected override after(foe: Being): number { return this.charge(foe, { ticks: 12, wait: 40, reach: 0.9 }); }
  override land() {
    const { m, g } = this, { foe } = m;
    if (!foe || !this.bite(foe, g.rng.int(3, 8), { push: 0.45, reach: 1.1 })) return;
    if (isMob(foe)) foe.body.vy = Math.max(foe.body.vy, 0.45 * (foe.spec.gives ?? 1)); else foe.shove(0, 0.42, 0);
  }
}

// ------------------------------------------------------------------ a heron that wades in magma

/** For its feet magma is solid ground. Anywhere else it is cold. */
class Heron extends Wit {
  override readonly ground: Get = (x, y, z) => { const v = this.g.get(x, y, z); return (v & 255) === B.MAGMA ? B.BASALT : v; };
  private get warm() { const b = this.m.body; return (this.g.get(Math.floor(b.x), Math.floor(b.y - 0.3), Math.floor(b.z)) & 255) === B.MAGMA; }
  override pulse() {
    const { m, g } = this, b = m.body, { warm } = this;
    m.graze += ((warm ? 0 : 1) - m.graze) * 0.06;
    m.swell += ((warm ? 1 : 0) - m.swell) * 0.4;
    if ((b.wet > 0.05 || m.drenched) && g.tick % 10 === 0) { m.hurt(1, null, null, 0); g.audio.play('hiss', b.x, b.y + 0.5, b.z, 0.4); }
    if (warm && g.tick % 11 === 0 && m.gait > 0.1) g.fx.smoke(b.x, b.y + 0.1, b.z, 1);
  }
  override get pep() { return 1 - 0.55 * this.m.graze; }
  override live(): number {
    const { m, g } = this, b = m.body, r = g.rng, foe = m.bears?.foe;
    if (foe && !foe.dead) return this.ferry(foe);
    const run = this.flee();
    if (run >= 0) return run;
    const lure = g.people.find((p) => !p.dead && holds(p, (k) => m.spec.likes.includes(k)) && m.near(p.body) < 12);
    if (lure) { const f = lure.body; m.watch(f.x, lure.eyeY, f.z); if (m.near(f) < 2.4) { m.halt(); return 0; } this.follow(f.x, f.y, f.z); return m.spec.run * 0.7; }
    if (m.saddled) { m.halt(); return 0; }
    if (m.graze > 0.6 && !m.walking && r.chance(0.05)) for (let i = 0; i < 12; i++) { // back to where it is warm
      const x = Math.floor(b.x + r.range(-12, 12)), z = Math.floor(b.z + r.range(-12, 12));
      for (let y = Math.floor(b.y) + 2; y > b.y - 6; y--) if ((g.get(x, y - 1, z) & 255) === B.MAGMA && !g.get(x, y, z)) { m.go(x, y, z, 400); return m.spec.run; }
    }
    return this.idle(12, 0.02);
  }
}

// ------------------------------------------------------------------ a shell on a rock

/** Hardly anything gets through to it as long as it is closed. What it sends out when it opens carries people up into the air. */
class Limpet extends Wit {
  override at = 0.5;
  private wait = 30;
  private peek = 0;
  override move(): boolean {
    const { m, g } = this, b = m.body, r = g.rng, foe = g.world.loaded(Math.floor(b.x), Math.floor(b.z)) ? this.seek(16) : null, was = m.swell;
    travel(g.get, b, { wx: 0, wz: 0, speed: 0, air: 0, jump: false, sneak: false, step: 0 });
    b.vx = b.vz = 0;
    let want = 0;
    if (foe) {
      const f = foe.body;
      m.watch(f.x, f.y + f.h * 0.7, f.z);
      want = this.clearly ? 1 : 0.35;
      if (this.clearly && was > 0.9 && !m.strike && --this.wait <= 0) { m.begin(12); this.wait = r.int(20, 110); }
    } else if (this.peek > 0) { this.peek--; want = 0.4; } else if (r.chance(0.006)) this.peek = r.int(20, 70);
    m.swell += clamp(want - was, -0.12, 0.08);
    if ((was < 0.06) !== (m.swell < 0.06)) g.audio.play('clank', b.x, b.y + 0.5, b.z, 0.4);
    return true;
  }
  override land() {
    const { m, g } = this, { foe } = m, b = m.body;
    if (!foe) return;
    this.hurl({ kind: 'orb', damage: 4, after: foe, dose: { effect: 'lift', level: 1, ticks: 200 }, push: 0.1 }, foe, 0.4, { up: 1.05, out: 0.2, spread: 0.12, lead: 0 });
    g.audio.play('spell', b.x, b.y + 1, b.z, 0.6);
  }
  private get shut() { return this.m.swell < 0.12; }
  override ward(harm: number, _by: Being | null, kind?: Harm) { return this.shut && kind !== 'magic' && kind !== 'bare' ? harm * 0.2 : harm; }
  override dodges(a: Shot): boolean {
    if (!this.shut || a.kind === 'flask' || a.kind === 'orb') return false;
    a.vx *= -0.35; a.vy = Math.abs(a.vy) * 0.3 + 0.15; a.vz *= -0.35;
    this.g.audio.play('clank', a.x, a.y, a.z, 0.8);
    return true;
  }
  override struck(by: Being): boolean {
    const { m, g } = this, b = m.body;
    if (this.fair(by)) { m.foe = by; m.anger = 300; }
    const to = m.hp < m.full / 2 && g.rng.chance(0.25) ? this.spot(b, 8, 2) : null;
    if (to) { g.fx.sparkle(b.x, b.y + 0.5, b.z, 12, [0.9, 0.5, 1.4]); g.audio.play('blink', b.x, b.y + 0.5, b.z, 0.7); b.put(...to); g.fx.sparkle(b.x, b.y + 0.5, b.z, 12, [0.9, 0.5, 1.4]); }
    return true;
  }
}

// ------------------------------------------------------------------ old wood that walks when nobody looks

/** Belongs to a tree. Nothing hurts it, and it moves only at night and while nobody has an eye on it. Fell the tree, and it falls apart. */
class Gnarl extends Wit {
  private heart: Spot | null = null;
  private sought = false;
  private drips = 0;
  override live(): number {
    const { m, g } = this, b = m.body;
    if (this.drips) this.drips--;
    if (!this.sought) { this.sought = true; this.heart = this.trunk(14); if (!this.heart && !this.stays) { m.lost = true; return 0; } }
    if (this.heart && g.tick % 5 === 0 && g.world.loaded(Math.floor(this.heart[0]), Math.floor(this.heart[2])) && !B.TREE_TRUNKS.has(g.get(...this.heart) & 255)) { this.crumble(); return 0; }
    if (g.sunny && !this.stays) { m.appease(); m.laden = true; m.strike = m.strikePrev = 0; return 0; } // by day it is a dead tree like any other
    const foe = this.seek(24), seen = this.watched();
    if (seen && !m.laden) g.audio.play('knock', b.x, b.y + 1.5, b.z, 0.35);
    m.laden = seen;
    if (seen) { m.halt(); m.strike = m.strikePrev = 0; return 0; }
    if (this.heart && m.near({ x: this.heart[0], y: this.heart[1], z: this.heart[2] }) > 34) { m.appease(); this.follow(...this.heart); return m.spec.walk * 2; }
    return foe ? this.charge(foe, { ticks: 10, wait: 40 }) : this.idle(9, 0.02);
  }
  /** The trunk of a tree close by that it can feel. */
  private trunk(reach: number): Spot | null {
    const { m, g } = this, b = m.body, X = Math.floor(b.x), Y = Math.floor(b.y), Z = Math.floor(b.z);
    let best = Infinity, at: Spot | null = null;
    for (let z = -reach; z <= reach; z++) for (let x = -reach; x <= reach; x++) { const d = x * x + z * z; if (d >= best || !g.world.loaded(X + x, Z + z)) continue; for (let y = Y + 4; y > Y - 5; y--) if (B.TREE_TRUNKS.has(g.get(X + x, y, Z + z) & 255)) { best = d; at = [X + x, y, Z + z]; break; } }
    return at;
  }
  private watched(): boolean {
    const { m, g } = this, b = m.body;
    return g.people.some((p) => { if (p.dead) return false; const dx = b.x - p.body.x, dy = b.y + b.h * 0.6 - p.eyeY, dz = b.z - p.body.z, d = Math.hypot(dx, dy, dz) || 1; return d < 32 && (dx * p.gaze[0] + dy * p.gaze[1] + dz * p.gaze[2]) / d > 0.5 && this.sees(p); });
  }
  /** Blows do nothing but show where the tree is. */
  override ward(_harm: number, by: Being | null) {
    const { m, g } = this, b = m.body, h = this.heart;
    if (!by) return 0;
    if (this.fair(by)) { m.foe = by; m.anger = 400; }
    if (this.drips) return 0;
    this.drips = 16;
    g.audio.play('knock', b.x, b.y + 1.5, b.z, 0.9);
    if (h) for (let i = 1; i <= 14; i++) { const k = i / 14; g.fx.sparkle(b.x + (h[0] + 0.5 - b.x) * k, b.y + 1.6 + (h[1] + 0.5 - b.y - 1.6) * k, b.z + (h[2] + 0.5 - b.z) * k, i === 14 ? 8 : 1, [1.8, 0.8, 0.1]); }
    return 0;
  }
  override land() { const { foe } = this.m; if (foe) this.bite(foe, 3); }
  private crumble() {
    const { m, g } = this, b = m.body, k = g.rng.int(1, 3);
    for (let i = 0; i < 4; i++) g.fx.dust(b.x, b.y + 0.4 + i * 0.6, b.z, B.BIRCH_LOG, 9);
    for (let i = 0; i < k; i++) g.things.drop(b.x, b.y + 1, b.z, { key: 'resin', n: 1 });
    m.say('death');
    m.lost = true;
  }
}

// ------------------------------------------------------------------ the one below

const UP = 110, DOWN = 100, CALM = 1200, BREACH = 34, WAVE = 14;
/** Sees nothing and hears everything. Comes out of the ground where it is too loud, and goes back when it has been quiet for a minute. */
class Delver extends Wit {
  /** How much it has against somebody. Beyond 80 it goes for them. */
  private readonly rage = new Map<Being, number>();
  private rising = UP;
  private sinking = 0;
  private quiet = 0;
  /** The last noise it knows about. */
  private heard = this.g.dins[this.g.dins.length - 1]?.no ?? 0;
  private roars = 0;
  private sniffs = 0;
  /** Ticks since it could last reach whoever it is after, and until its voice breaks loose. */
  private barred = 0;
  private wave = 0;
  private hollow = 0;
  override move(): boolean {
    const { m, g } = this, b = m.body, stone = g.get(Math.floor(b.x), Math.floor(b.y - 0.5), Math.floor(b.z)) || B.STONE;
    if (!this.rising && !this.sinking) return false;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    if (g.tick % 3 === 0) g.fx.dust(b.x + g.rng.range(-0.7, 0.7), b.y, b.z + g.rng.range(-0.7, 0.7), stone, 5);
    if (this.rising) { if (this.rising === UP) { m.swell = m.swellPrev = 1; g.audio.play('rise', b.x, b.y, b.z, 1); } m.swell = --this.rising / UP; if (!this.rising) this.roar(); return true; }
    if (this.sinking === 1) { g.audio.play('buried', b.x, b.y, b.z, 1); m.say('idle'); }
    m.swell = ++this.sinking / DOWN;
    if (this.sinking >= DOWN) m.lost = true;
    return true;
  }
  private roar() { const { m } = this; this.roars = 46; m.halt(); m.say('howl'); }
  private anger(q: Being, k: number) { if (this.fair(q)) this.rage.set(q, Math.min(150, (this.rage.get(q) ?? 0) + k)); }
  override live(): number {
    const { m, g } = this, b = m.body, r = g.rng;
    for (const n of g.dins) {
      const d = Math.hypot(n.x - b.x, n.y - b.y, n.z - b.z);
      if (n.no <= this.heard) continue;
      this.heard = n.no;
      if (d > 14 + 6 * n.loud || n.by === m) continue;
      this.quiet = 0;
      if (n.by && d > 0.1) this.anger(n.by, 20 * n.loud);
      if (!m.foe) { m.go(n.x, n.y, n.z, 600); m.watch(n.x, n.y, n.z, 30); this.sniffs = 0; }
    }
    if (g.tick % 20 === 0) for (const [q, k] of this.rage) if (k <= 1 || !this.fair(q)) this.rage.delete(q); else this.rage.set(q, k - 1);
    if (g.tick % 60 === 0) for (const p of g.people) if (!p.dead && !p.creative && this.dist(p) < 20) p.dose({ effect: 'gloom', level: 1, ticks: 200 }, 1, called(m.kind));
    let worst = 0, foe: Being | null = null;
    for (const [q, k] of this.rage) if (k > worst && this.dist(q) < 48) { worst = k; foe = q; }
    if (++this.hollow > Math.max(12, 44 - worst * 0.3)) { this.hollow = 0; g.audio.play('hearts', b.x, b.y + 1.6, b.z, 0.35 + worst / 250); }
    m.begs = this.roars > 0 || this.wave > 0;
    if (this.roars) { this.roars--; return 0; }
    if (worst < 80) foe = null;
    if (foe && foe !== m.foe) { m.foe = foe; m.anger = 1200; this.barred = 0; this.roar(); return 0; }
    if (!foe) { if (m.foe) m.appease(); return this.search(); }
    this.quiet = 0;
    m.anger = 1200;
    if (m.graze) m.graze = Math.max(0, m.graze - 0.1);
    const f = foe.body, d = this.dist(foe);
    if (this.wave) { m.halt(); m.face(f.x, f.z, 0.2); m.watch(f.x, f.y + 1, f.z); if (--this.wave === 0) this.burst(foe); return 0; }
    this.barred = d < 3 ? 0 : this.barred + 1;
    if (this.barred > 70 && d < WAVE) { this.wave = BREACH; this.barred = 20; g.audio.play('beam', b.x, b.y + 2, b.z, 0.8); return 0; }
    if (r.chance(0.01)) m.say('alert');
    return this.charge(foe, { ticks: 16, wait: 36, reach: 1.1 });
  }
  /** Goes where the last noise was, stops to smell, and gives up after a minute. */
  private search(): number {
    const { m, g } = this, b = m.body, r = g.rng;
    if (++this.quiet > CALM && !this.stays) { m.halt(); this.sinking = 1; return 0; }
    m.graze += ((this.sniffs > 0 ? 1 : 0) - m.graze) * 0.15;
    if (this.sniffs) {
      m.halt();
      if (--this.sniffs === 0) for (const p of g.people) if (!p.dead && Math.hypot(p.body.x - b.x, p.body.z - b.z) < 6 && Math.abs(p.body.y - b.y) < 12 && this.fair(p)) { this.anger(p, 35); m.watch(p.body.x, p.eyeY, p.body.z, 40); m.go(p.body.x, p.body.y, p.body.z, 500); }
      return 0;
    }
    if (!m.walking && r.chance(0.012)) { this.sniffs = 42; g.audio.play('sniff', b.x, b.y + 2.4, b.z, 1); return 0; }
    return m.walking ? m.spec.walk * (this.quiet < 100 ? 2 : 1) : this.idle(12, 0.02);
  }
  /** Its voice goes through armour and through stone, and harms nothing but whoever it is meant for. */
  private burst(foe: Being) {
    const { m, g } = this, b = m.body, f = foe.body, x = b.x + Math.sin(m.yaw) * 0.6, y = b.y + 2.0, z = b.z + Math.cos(m.yaw) * 0.6, dx = f.x - x, dy = f.y + f.h * 0.5 - y, dz = f.z - z, d = Math.hypot(dx, dy, dz) || 1;
    g.audio.play('boom', x, y, z, 1);
    for (let i = 1; i < Math.min(18, d); i++) g.fx.sparkle(x + (dx / d) * i, y + (dy / d) * i, z + (dz / d) * i, 3, [0.3, 1.7, 1.5]);
    if (d > WAVE + 5) return;
    if (isMob(foe)) foe.hurt(10, m, [b.x, b.z], 0.9); else foe.hurt(10, called(m.kind), { through: true, kind: 'bare', from: [b.x, b.z], push: 0.9 });
  }
  override land() { const { foe } = this.m; if (foe && this.bite(foe, 16, { push: 0.8, reach: 1.3 })) this.barred = 0; }
  override struck(by: Being): boolean { this.anger(by, 100); this.quiet = 0; return true; }
}

// ------------------------------------------------------------------ wind with a face

const G = 0.08;
/** Leaps about in long arcs, throws gusts of wind, and sends back whatever is shot at it. */
class Devil extends Wit {
  override at = 0.5;
  private wait = 24;
  private fired = false;
  override move(): boolean {
    const { m, g } = this, b = m.body, r = g.rng;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    if (!g.world.loaded(Math.floor(b.x), Math.floor(b.z))) return true;
    const foe = this.seek(24), f = foe?.body;
    sense(g.get, b);
    if (f) m.watch(f.x, f.y + f.h * 0.7, f.z);
    if (g.tick % 6 === 0) g.fx.dust(b.x, b.y, b.z, B.SAND, 1);
    if (!b.onGround) { // on its way through the air nothing slows it down
      b.vy = b.wet > 0.1 || b.hot > 0.1 ? 0.35 : b.vy - G;
      moveBy(g.get, b, b.vx, b.vy, b.vz);
      if (b.onGround) { b.vx = b.vz = 0; this.wait = foe ? r.int(6, 14) : r.int(40, 120); g.fx.dust(b.x, b.y, b.z, B.SAND, 8); }
      b.fallen = b.landed = 0;
      m.graze *= 0.6;
      return true;
    }
    b.vx *= 0.5; b.vz *= 0.5;
    moveBy(g.get, b, b.vx, -G, b.vz);
    if (f) m.face(f.x, f.z, 0.35);
    m.graze += ((this.wait < 8 && this.fired ? 1 : 0) - m.graze) * 0.3;
    if (--this.wait > 0 || m.strike) return true;
    if (foe && !this.fired && this.clearly && this.dist(foe) < 16) { this.fired = true; m.begin(14); this.wait = 22; return true; }
    this.fired = false;
    this.leap(f ?? null);
    return true;
  }
  /** Off it goes, to somewhere around whoever it is after. */
  private leap(f: { x: number; y: number; z: number } | null) {
    const { m, g } = this, b = m.body, to = this.spot(f ?? b, f ? 11 : 8, f ? 5 : 3);
    if (!to) { this.wait = 20; return; }
    const dx = to[0] - b.x, dy = to[1] - b.y, dz = to[2] - b.z, d = Math.hypot(dx, dz), up = Math.max(1.6, dy + 1.2, d * 0.26), vy = Math.sqrt(2 * G * up), time = vy / G + Math.sqrt((2 * Math.max(0, up - dy)) / G);
    b.vx = dx / time; b.vz = dz / time; b.vy = vy;
    b.onGround = false;
    b.y += 0.02;
    m.yaw = Math.atan2(dx, dz);
    g.audio.play('gust', b.x, b.y, b.z, 0.5);
    g.fx.dust(b.x, b.y, b.z, B.SAND, 12);
  }
  override land() {
    const { m, g } = this, { foe } = m, b = m.body;
    if (!foe) return;
    this.hurl({ kind: 'gust', damage: 1, push: 0.9 }, foe, 1, { up: 0.6, out: 0.6, spread: 0.02, lead: 0.4 });
    g.audio.play('wind', b.x, b.y + 1, b.z, 0.8);
  }
  override dodges(a: Shot): boolean {
    if (a.kind === 'flask' || a.kind === 'gust' || a.kind === 'orb') return false;
    a.vx *= -0.9; a.vy = -a.vy * 0.5 + 0.12; a.vz *= -0.9;
    a.by = this.m; a.age = 0;
    this.g.audio.play('gust', a.x, a.y, a.z, 0.6);
    return true;
  }
  override struck(by: Being): boolean { const { m } = this; if (this.fair(by)) { m.foe = by; m.anger = 300; } this.wait = Math.min(this.wait, 4); return true; }
}

export const DEEP_WITS = {
  kindler: Kindler, dirge: Dirge, lilt: Lilt, brock: Brock, brock_guard: Guard, hollow_brock: Hollow, razorback: Boar, grave_boar: Boar, ember_heron: Heron, limpet: Limpet, gnarl: Gnarl, delver: Delver, dust_devil: Devil,
} satisfies Partial<Record<MobKey, new (m: Mob, g: Stage) => Wit>>;
