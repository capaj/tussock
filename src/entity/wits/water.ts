import { angleDelta, clamp } from '../../core/math.ts';
import type { Stack } from '../../game/inventory.ts';
import { clear, moveBy, sense, travel } from '../../game/physics.ts';
import { holds } from '../../game/items.ts';
import { whither } from '../../game/places.ts';
import type { Person, Stage, Steer } from '../../game/stage.ts';
import * as B from '../../world/blocks.ts';
import { homesteadAt } from '../../world/gen/structures.ts';
import { REGION } from '../../world/gen/villages.ts';
import type { Deed, Mob } from '../mobs.ts';
import { called, type MobKey } from '../species.ts';
import { Swimmer, isMob, type Being } from '../wit.ts';
import { about, woo, wooed } from './land.ts';

type Spot = [number, number, number];
const water = (g: Stage, x: number, y: number, z: number) => (g.get(Math.floor(x), Math.floor(y), Math.floor(z)) & 255) === B.WATER;

/** What all of them have in common. */
abstract class Finned extends Swimmer {
  protected override breath = 200;
  /** Whom it follows, where in the shoal it has its place, and how far apart they keep. */
  protected chief: Mob | null = null;
  protected readonly berth: Spot;
  protected readonly loose: number = 1;
  constructor(m: Mob, g: Stage) { super(m, g); const a = m.seed * 40, d = 0.55 + ((m.seed * 97) % 1) * 1.3; this.berth = [Math.sin(a) * d, (((m.seed * 31) % 1) - 0.5) * 1.1, Math.cos(a) * d]; }
  /** Out of the water it lies on its side. */
  override pulse() { const { m } = this, b = m.body; m.graze += ((b.onGround && b.wet < b.h * 0.3 ? 1 : 0) - m.graze) * 0.25; }
  /** The one of its kind that came first swims ahead, as long as it is close enough. */
  protected lead(reach = 9): Mob | null {
    const { m, g } = this;
    let best: Mob | null = null;
    for (const q of g.mobs.list) if (q.kind === m.kind && q.id < (best?.id ?? m.id) && !q.dead && !q.lost && !q.grow && (m.kind !== 'reef_fish' || q.coat === m.coat) && this.dist(q) < reach) best = q;
    return best;
  }
  /** Keeps its place behind whoever swims ahead. Returns false when nobody does. */
  protected along(): boolean {
    const { m } = this, { chief: c } = this, s = m.spec;
    if (!c || c.dead || c.lost || c === m) return false;
    const o = c.body, sin = Math.sin(c.yaw), cos = Math.cos(c.yaw), k = this.loose * Math.max(1, m.body.w), [x, y, z] = this.berth, X = o.x + (x * cos + z * sin) * k, Y = o.y + o.h / 2 + y * k, Z = o.z + (z * cos - x * sin) * k, d = this.dist(c);
    this.goal = null;
    if (water(this.g, X, Y, Z)) this.trail(X, Y, Z, clamp(s.walk * (0.5 + d * 0.5), 0, s.run * 0.8)); else if (d > 1.4) this.trail(o.x, o.y + o.h / 2, o.z, s.walk * 1.3); else this.hover();
    return true;
  }
  /** Away from something, as fast as it can. */
  protected bolt(from: { x: number; z: number }) {
    const { m } = this, b = m.body, d = about(b, from) || 1, y = b.y + b.h / 2;
    if (!this.goal) { this.goal = this.dream(b.x + ((b.x - from.x) / d) * 6, y, b.z + ((b.z - from.z) / d) * 6, 4, 2) ?? this.dream(b.x, y, b.z, 7, 2); this.bored = 40; }
    if (!this.toGoal(m.spec.run)) this.hover();
  }
  /** Here and there, with a rest in between. */
  protected roams(speed = this.m.spec.walk, reach = 11, high = 3, often = 0.06) {
    const { m, g } = this, b = m.body, r = g.rng;
    if (this.toGoal(speed)) return;
    this.hover();
    if (r.chance(often)) { this.goal = this.dream(b.x, b.y + b.h / 2, b.z, reach, high); this.bored = 240; }
  }
  /** Those that are in love find each other. Returns true while that is so. */
  protected courts(): boolean {
    const { m, g } = this, b = m.body;
    if (!m.love) return false;
    const mate = g.mobs.list.find((q) => q !== m && q.kind === m.kind && q.love > 0 && !q.dead && this.dist(q) < 12);
    if (!mate) return false;
    if (this.dist(mate) < b.w + 0.9 && m.love < 560) m.breed(mate);
    this.trail(mate.body.x, mate.body.y + b.h / 2, mate.body.z, m.spec.walk * 1.5);
    return true;
  }
  /** Comes to whoever holds something it likes. */
  protected tempted(): boolean {
    const { m, g } = this, who = g.people.find((p) => !p.dead && this.dist(p) < 10 && holds(p, (k) => m.fancies(k)));
    m.begs = !!who;
    if (!who) return false;
    const f = who.body;
    m.watch(f.x, who.eyeY, f.z);
    this.goal = null;
    if (this.dist(who) > 2.3) this.trail(f.x, f.y + 0.6, f.z, m.spec.walk * 1.7); else { this.hover(); m.face(f.x, f.z, 0.1); }
    return true;
  }
  /** Young ones do not stray far from the others. */
  protected clings(): boolean {
    const { m, g } = this;
    if (!m.grow) return false;
    const mum = g.mobs.list.find((q) => q.kind === m.kind && !q.grow && !q.dead && this.dist(q) < 14);
    if (!mum || this.dist(mum) < 2.6) return false;
    this.goal = null;
    this.trail(mum.body.x, mum.body.y + mum.body.h / 2, mum.body.z, m.spec.walk * 1.6);
    return true;
  }
  override land() {}
}

// ------------------------------------------------------------------ shoals

/** Those a fish does not want to meet, apart from people. */
const PIKES = new Set<MobKey>(['axolotl', 'dolphin', 'tidewalker', 'anglerfish', 'great_angler']);
/** Keeps together with others of its kind, and out of reach of everybody else. */
class Fish extends Finned {
  protected override agile = 0.16;
  protected override turns = 0.3;
  protected override ease = 0.3;
  /** How close somebody may come. */
  protected shy = 4.5;
  protected rove() {
    const { m, g } = this, b = m.body;
    if (this.led()) return;
    if (this.beat) {
      const near = g.people.find((p) => !p.dead && this.dist(p) < (p.sneaking ? this.shy * 0.5 : this.shy))?.body ?? g.mobs.list.find((q) => PIKES.has(q.kind) && !q.dead && this.dist(q) < this.shy * 0.8)?.body;
      if (near) { if (!m.fear) this.goal = null; m.scare(near.x, near.z, 28); }
      this.chief = this.lead();
    }
    if (m.fear) { this.bolt(m.scared); return; }
    if (this.along()) return;
    this.roams();
    if (b.onGround) b.vy = Math.max(b.vy, 0.03);
  }
  override struck(by: Being): boolean { const { m } = this; m.scare(by.body.x, by.body.z, 100); this.goal = null; return true; }
}
/** Swims slowly, because it can afford to: whoever comes too close has a ball of quills in front of them. */
class Puffer extends Fish {
  protected override shy = 0;
  /** Ticks for which it stays round. */
  private round = 0;
  override pulse() {
    super.pulse();
    const { m, g } = this, b = m.body;
    if ((g.tick + m.id) % 5 === 0 && this.crowded()) { if (!this.round) { m.say('alert'); g.fx.bubbles(b.x, b.y + 0.4, b.z, 5); } this.round = 70; }
    if (this.round) this.round--;
    m.swell += ((this.round ? 1 : 0) - m.swell) * 0.22;
    if (m.swell > 0.7 && (g.tick + m.id) % 10 === 0) this.prick();
  }
  private scary(q: Mob) { return !q.dead && q !== this.m && (!q.spec.swims || q.kind === 'axolotl'); }
  private crowded() { const { g } = this; return g.people.some((p) => !p.dead && !p.creative && this.dist(p) < 2.6) || g.mobs.list.some((q) => this.scary(q) && this.dist(q) < 2.4); }
  /** Whoever touches it now wishes they had not. */
  private prick() {
    const { m, g } = this, b = m.body, touches = (f: { x: number; y: number; z: number; w: number; h: number }) => Math.abs(f.x - b.x) < (f.w + b.w) / 2 + 0.12 && Math.abs(f.z - b.z) < (f.w + b.w) / 2 + 0.12 && f.y < b.y + b.h + 0.1 && f.y + f.h > b.y - 0.1;
    for (const q of [...g.people, ...g.mobs.list.filter((o) => this.scary(o))]) {
      if (!this.fair(q) || !touches(q.body)) continue;
      if (isMob(q) ? q.hurt(2, m, [b.x, b.z], 0.1) : q.hurt(2, called(m.kind), { from: [b.x, b.z], push: 0.15 })) this.infect(q, { effect: 'venom', level: 1, ticks: g.rng.int(60, 120) });
    }
  }
  override struck(by: Being): boolean { this.round = 90; return super.struck(by); }
}
/** Will be a frog one day. */
class Tadpole extends Fish {
  protected override shy = 2.4;
  /** Ticks until then. */
  private childhood = 24000;
  override pulse() {
    super.pulse();
    const { m, g } = this, b = m.body;
    if (--this.childhood > 0) return;
    const f = g.mobs.become(m, 'frog');
    f.grow = 0; f.fit(); f.hp = f.full;
    g.fx.bubbles(b.x, b.y + 0.3, b.z, 8);
    f.say('idle');
  }
  override accepts(key: string): Deed | undefined { return key === 'resin' ? 'feed' : undefined; }
  override given(deed: Deed): boolean {
    const { m, g } = this, b = m.body;
    if (deed !== 'feed') return false;
    this.childhood = Math.max(1, Math.round(this.childhood * 0.9));
    g.audio.play('eat', b.x, b.y, b.z, 0.3);
    g.fx.fond(b.x, b.y + 0.3, b.z);
    return true;
  }
  override save() { return { childhood: this.childhood }; }
  override resume(s: Record<string, number>) { this.childhood = clamp(s.childhood ?? 24000, 1, 24000); }
}

// ------------------------------------------------------------------ squids

/** Moves in jerks, and leaves a dark cloud behind when somebody hurts it. */
class Squid extends Finned {
  protected override breath = 300;
  /** Ticks since it last pushed itself off, how long that lasts, and which way it went. */
  private clock = 0;
  private lasts = 30;
  private way: Spot = [0, 0, 0];
  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng, hurry = m.fear > 0;
    if (this.led()) { m.swell *= 0.8; return; }
    if (++this.clock >= this.lasts) {
      this.clock = 0;
      this.lasts = hurry ? 11 : r.int(26, 46);
      this.way = hurry || r.chance(0.8) ? this.heading(hurry ? m.scared : null) : [0, 0, 0];
      const [x, y, z] = this.way, k = hurry ? 0.3 : 0.16;
      b.vx += x * k; b.vy += y * k; b.vz += z * k;
      if (hurry && (x || z)) g.fx.bubbles(b.x, b.y + b.h / 2, b.z, 2);
    }
    // the arms snap together and open again slowly
    const close = this.clock < this.lasts * 0.32 && (this.way[0] || this.way[1] || this.way[2]);
    m.swell += ((close ? 1 : 0) - m.swell) * (close ? 0.45 : 0.09);
    b.vx *= 0.92; b.vz *= 0.92; b.vy = b.vy * 0.92 - 0.0012;
    this.keep();
    moveBy(g.get, b, b.vx, b.vy, b.vz);
    if (b.hitSide) this.clock = Math.max(this.clock, this.lasts - 4);
    if (Math.hypot(b.vx, b.vz) > 0.03) m.yaw += clamp(angleDelta(m.yaw, Math.atan2(b.vx, b.vz)), -0.16, 0.16);
  }
  /** Where there is water, and nobody it is afraid of. */
  private heading(from: { x: number; z: number } | null): Spot {
    const { m, g } = this, b = m.body, r = g.rng, y0 = b.y + b.h / 2;
    let best: Spot = [0, 0, 0], score = -Infinity;
    for (let i = 0; i < 9; i++) {
      const a = r.range(0, 6.283), up = r.range(-0.5, 0.5), flat = Math.sqrt(1 - up * up), x = Math.sin(a) * flat, z = Math.cos(a) * flat;
      if (!water(g, b.x + x * 1.4, y0 + up * 1.4, b.z + z * 1.4)) continue;
      const far = water(g, b.x + x * 3.4, y0 + up * 3.4, b.z + z * 3.4), k = (far ? 2 : 0) + (from ? (x * (b.x - from.x) + z * (b.z - from.z)) / (about(b, from) || 1) * 2 : r.next());
      if (k > score) { score = k; best = [x, up, z]; }
    }
    return best;
  }
  override struck(by: Being): boolean {
    const { m, g } = this, b = m.body, glows = m.kind === 'glow_squid';
    m.scare(by.body.x, by.body.z, 120);
    this.clock = this.lasts;
    if (glows) m.anger = 100; // its lights go out for a while
    m.begin(16);
    g.audio.play('ink', b.x, b.y + 0.4, b.z, 0.7);
    for (let i = 0; i < 3; i++) g.fx.poof(b.x, b.y, b.z, 0.35 + i * 0.3, 0.8, 0.012);
    if (glows) g.fx.sparkle(b.x, b.y + 0.4, b.z, 10, [0.2, 1.1, 0.9]);
    if (isMob(by)) { by.appease(); by.cooldown = Math.max(by.cooldown, 40); } // cannot see a thing
    return true;
  }
}

// ------------------------------------------------------------------ dolphins

const TITBITS = new Set(['raw_trout', 'raw_char', 'reef_fish']);
/** Swims in company, its own or that of people, jumps out of the water for the fun of it, and never forgets a fish. */
class Dolphin extends Finned {
  override at = 0.45;
  protected override breath = 2400;
  protected override leaps = true;
  protected override agile = 0.13;
  protected override turns = 0.16;
  protected override ease = 0.3;
  protected override readonly loose = 1.7;
  /** Ticks until it wants to jump again, for how many it has been taking off, and the place at the surface it heads for. */
  private mirth = this.g.rng.int(60, 500);
  private off = 0;
  private ramp: [x: number, y: number, z: number, yaw: number] | null = null;
  private inside = true;
  /** Ticks until it finds something to play with again. */
  private play = 0;
  /** Whom it shows the way, where to, and for how long. */
  private guide: { who: Person; x: number; z: number; left: number } | null = null;
  override pulse() {
    super.pulse();
    const { m, g } = this, b = m.body, inside = b.wet > b.h * 0.3;
    if (inside !== this.inside) {
      this.inside = inside;
      if (Math.abs(b.y - b.py) > 0.09) { g.fx.splash(b.x, b.y + (inside ? Math.min(b.h, b.wet) : 0), b.z, inside ? 0.7 : 0.45); g.audio.play('splash', b.x, b.y + 0.3, b.z, inside ? 0.6 : 0.3); }
    }
    m.swell += ((!inside && !b.onGround ? 1 : 0) - m.swell) * 0.4;
    if (this.mirth > 0) this.mirth--;
    if (this.play > 0) this.play--;
  }
  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng;
    if (this.off) { if (++this.off < 9) { moveBy(g.get, b, b.vx, b.vy, b.vz); return; } this.off = 0; this.mirth = r.int(140, 760); if (r.chance(0.35)) this.mirth = 12; }
    if (this.led()) return;
    if (m.foe && m.anger) { if (this.fair(m.foe)) { this.hunt(m.foe); return; } m.appease(); }
    if (this.ramp || (!this.mirth && this.beat)) if (this.soars()) return;
    if (this.guide && this.shows(this.guide)) return;
    const who = this.beat || m.begs ? g.people.find((p) => !p.dead && this.dist(p) < 14 && (p.body.wet > 0.5 || this.afloat(p))) : this.pal;
    this.pal = who ?? null;
    if (who && this.escorts(who)) return;
    if (!this.play && this.plays()) return;
    if (this.beat) this.chief = this.lead(16);
    if (!this.along()) this.roams(m.spec.walk, 14, 3, 0.12);
  }
  private pal: Person | null = null;
  private afloat(p: Person) { const v = this.g.rides.of(p); return !!v && 'boat' in v && v.boat; }
  /** Has it room to jump this way from a place at the surface? */
  private room(x: number, y: number, z: number, a: number) {
    const { g } = this, sin = Math.sin(a), cos = Math.cos(a);
    for (let d = 1; d < 10; d++) for (const s of [-0.8, 0.8]) { const X = x + sin * d + cos * s, Z = z + cos * d - sin * s; if (!water(g, X, y, Z) || !water(g, X, y - 1, Z) || B.SOLID[g.get(Math.floor(X), Math.floor(y) + 1, Math.floor(Z)) & 255] || B.SOLID[g.get(Math.floor(X), Math.floor(y) + 2, Math.floor(Z)) & 255]) return false; }
    return true;
  }
  /** Up to the surface and out. */
  private soars(): boolean {
    const { m, g } = this, b = m.body, r = g.rng, up = this.under(13), top = b.y + b.h + up, stop = (wait: number) => { this.ramp = null; this.tries = 0; this.mirth = wait; };
    if (!this.ramp) {
      if (up > 12) { this.mirth = 100; return false; }
      const { guide: t } = this, to = t ? Math.atan2(t.x - b.x, t.z - b.z) : m.yaw;
      for (let i = 0; i < 9 && !this.ramp; i++) { const a = to + r.range(-0.25, 0.25) * i, d = 1.5 + up * 1.3, x = b.x + Math.sin(a) * d, z = b.z + Math.cos(a) * d; if (this.room(x, top - 0.4, z, a) && clear(g.get, b.x, b.y + b.h / 2, b.z, x, top - 0.4, z)) this.ramp = [x, top - 0.25, z, a]; }
      if (!this.ramp) { this.mirth = 160; return false; }
      this.goal = null; this.tries = 0;
    }
    // to the place where it wants to come out, and from there straight on
    const [x, y, z, a] = this.ramp, near = Math.hypot(x - b.x, z - b.z) < 1.6 || this.tries > 200;
    if (near && this.tries < 200) this.tries = 200;
    if (near) this.trail(b.x + Math.sin(a) * 4, y, b.z + Math.cos(a) * 4, m.spec.run); else this.trail(x, y, z, m.spec.run);
    if (++this.tries === 200 || this.tries > 240) { stop(120); return true; }
    if (!near || up > 0.55 || Math.hypot(b.vx, b.vz) < 0.16) return true;
    if (!this.room(b.x, top - 0.4, b.z, m.yaw)) { stop(80); return true; } // it has come out facing the shore
    this.tries = 0; this.ramp = null; this.off = 1;
    b.vx = Math.sin(m.yaw) * 0.35; b.vz = Math.cos(m.yaw) * 0.35; b.vy = r.range(0.38, 0.46);
    if (r.chance(0.5)) m.say('idle');
    return true;
  }
  /** Ticks on the way to the ramp, from 200 on those after it. */
  private tries = 0;
  /** Keeps somebody company who swims or rows, and takes them along: in its wake they are faster. */
  private escorts(who: Person): boolean {
    const { m, g } = this, f = who.body, vx = f.x - f.px, vz = f.z - f.pz, v = Math.hypot(vx, vz), a = m.seed * 6.28 + g.tick * 0.004, fast = v > 0.05;
    if (fast && who.body.wet > 0.4 && this.dist(who) < 8 && (g.tick + m.id) % 30 === 0) who.dose({ effect: 'flow', level: 1, ticks: 100 }, 1, 'a dolphin');
    if (this.mirth > 300) this.mirth = 120; // it wants to be seen
    const k = fast ? 5 / v : 0, side = 1.5 + (m.seed % 0.3) * 4, x = f.x + (fast ? vx * k + Math.cos(a) * side : Math.cos(a) * 4.4), z = f.z + (fast ? vz * k + Math.sin(a) * side : Math.sin(a) * 4.4), y = Math.min(f.y + 0.4, b0(f)) - m.seed * 1.3;
    if (!water(g, x, y, z)) return false;
    this.goal = null;
    this.trail(x, y, z, clamp(this.dist(who) * 1.2, m.spec.walk, m.spec.run));
    m.watch(f.x, who.eyeY, f.z);
    return true;
  }
  /** Tosses about whatever floats by. */
  private plays(): boolean {
    const { m, g } = this, b = m.body, r = g.rng, d = g.things.drops.find((o) => !o.wait && o.taken < 0 && m.near(o.m) < 14 && water(g, o.m.x, o.m.y - 0.2, o.m.z));
    if (!d) { this.play = 40; return false; }
    this.goal = null;
    if (this.steer(d.m.x, d.m.y, d.m.z, m.spec.run * 0.7) > 1) return true;
    this.play = r.int(60, 160);
    d.m.vx = Math.sin(m.yaw) * 0.22 + r.range(-0.08, 0.08); d.m.vz = Math.cos(m.yaw) * 0.22 + r.range(-0.08, 0.08); d.m.vy = 0.3;
    m.begin(10);
    g.audio.play('swim', b.x, b.y, b.z, 0.5);
    if (r.chance(0.5)) m.say('idle');
    return true;
  }
  private hunt(foe: Being) {
    const { m } = this, b = m.body, f = foe.body;
    if (f.wet < 0.2 && (isMob(foe) || !this.afloat(foe))) m.anger = Math.max(1, m.anger - 4); // out of its reach
    m.watch(f.x, f.y + f.h * 0.5, f.z);
    this.trail(f.x, Math.min(f.y + 0.7, b.y + b.h / 2 + 3), f.z, m.spec.run);
    if (this.dist(foe) < (b.w + f.w) / 2 + 0.9 && !m.strike && !m.cooldown) { m.begin(10); m.cooldown = 22; }
  }
  override land() { const { m } = this; if (m.foe) this.bite(m.foe, 3, { push: 0.5 }); }
  /** Whoever strikes one of them has the whole pod after them. */
  override struck(by: Being): boolean {
    const { g } = this;
    if (!this.fair(by)) return true;
    for (const q of g.mobs.list) if (q.kind === 'dolphin' && !q.dead && !q.grow && this.dist(q) < 20 && q !== by) { q.foe = by; q.anger = 240; }
    this.guide = this.ramp = null;
    return true;
  }
  override accepts(key: string): Deed | undefined { return TITBITS.has(key) ? 'give' : undefined; }
  override given(deed: Deed, _s: Stack | null, who: Person): boolean {
    const { m, g } = this, b = m.body, { terrain } = g.world;
    if (deed !== 'give') return false;
    g.audio.play('eat', b.x, b.y + b.h, b.z, 0.5);
    g.fx.fond(b.x, b.y + b.h, b.z);
    m.hp = Math.min(m.full, m.hp + 4);
    m.say('idle');
    m.begin(10);
    let best = 1200, at: [number, number] | null = null, town: string | null = null;
    if (terrain) for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const s = homesteadAt(terrain, Math.floor(b.x / 224) + i, Math.floor(b.z / 224) + j), d = s ? Math.hypot(s.x + s.w / 2 - b.x, s.z + s.d / 2 - b.z) : Infinity; if (s && d < best && d > 40) { best = d; at = [s.x + s.w / 2, s.z + s.d / 2]; } }
    // a village is worth a longer way
    if (terrain) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const v = terrain.villages.of(Math.floor(b.x / REGION) + i, Math.floor(b.z / REGION) + j), d = v && !v.lost ? Math.hypot(v.x - b.x, v.z - b.z) : Infinity; if (v && d < (town ? best : best * 2.5) && d > 90) { best = d; at = [v.x, v.z]; town = v.name; } }
    if (!at) { who.hear('The dolphin chirps happily'); this.mirth = 0; return true; }
    this.guide = { who, x: at[0], z: at[1], left: 2400 };
    who.hear(`The dolphin knows of ${town ? `a village called ${town}` : 'a lonely cottage'} about ${Math.round(best / 10) * 10} m to the ${whither(at[0] - who.body.x, at[1] - who.body.z)}. It swims ahead of you`);
    return true;
  }
  /** Ahead of somebody, in the direction in which there is something to be found. */
  private shows(t: { who: Person; x: number; z: number; left: number }): boolean {
    const { m, g } = this, f = t.who.body, d = Math.hypot(t.x - f.x, t.z - f.z) || 1;
    if (--t.left <= 0 || t.who.dead || !g.people.includes(t.who) || this.dist(t.who) > 60 || d < 36) { this.guide = null; return false; }
    const k = this.dist(t.who) > 13 ? 2 : 7, x = f.x + ((t.x - f.x) / d) * k, z = f.z + ((t.z - f.z) / d) * k;
    if (this.mirth > 200) this.mirth = 60;
    if ((g.tick + m.id) % 30 === 0 && f.wet > 0.4) t.who.dose({ effect: 'flow', level: 1, ticks: 100 }, 1, 'a dolphin');
    for (const y of [Math.min(f.y + 0.4, b0(f)), m.body.y + 0.3]) if (water(g, x, y, z)) { this.goal = null; this.trail(x, y, z, clamp(this.dist(t.who) < 5 ? m.spec.run : m.spec.run * 0.7, 2, m.spec.run)); m.watch(f.x, t.who.eyeY, f.z); return true; }
    return false; // the way there leads over land from here
  }
}
/** Just below the surface at the level of the sea, for those whose friends sit in a boat. */
const b0 = (f: { y: number; wet: number }) => (f.wet > 0.4 ? f.y + 0.4 : Math.floor(f.y) + 0.35);

// ------------------------------------------------------------------ axolotls

/** What it hunts because it is hungry, and what it goes for whenever it sees one. */
const SUPPER = new Set<MobKey>(['trout', 'char', 'reef_fish', 'tadpole', 'squid', 'glow_squid']), PESTS = new Set<MobKey>(['tidewalker', 'anglerfish', 'great_angler', 'grave_nautilus']);
/** At home in ponds, and not helpless on land. When things go badly it plays dead until they go better. */
class Axolotl extends Finned {
  protected override breath = 6000;
  protected override agile = 0.14;
  protected override turns = 0.22;
  /** Ticks for which it lies there, and until it is hungry. */
  private sham = 0;
  private fed = this.g.rng.int(600, 3000);
  /** The water closest to it when it is on land. */
  private brink: Spot | null = null;
  override readonly nimble = false;
  override pulse() {
    const { m, g } = this, { foe } = m;
    m.graze *= 0.7;
    if (this.fed) this.fed--;
    if (this.sham) { m.sits = true; if (this.sham % 40 === 0) m.hp = Math.min(m.full, m.hp + 1); if (--this.sham === 0) m.sits = false; }
    if (!foe || !isMob(foe) || !foe.dead) return;
    // done; whoever helped is not forgotten
    m.appease();
    if (SUPPER.has(foe.kind)) this.fed = 2400;
    const { bane } = foe;
    if (bane && this.dist(bane) < 20) { bane.dose({ effect: 'renew', level: 1, ticks: 200 }, 1, 'an axolotl'); g.fx.fond(bane.body.x, bane.body.y + 1.6, bane.body.z); }
  }
  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng;
    if (m.sits) { b.vx *= 0.8; b.vz *= 0.8; b.vy = Math.max(-0.03, b.vy * 0.8 - 0.006); moveBy(g.get, b, b.vx, b.vy, b.vz); return; }
    if (m.fear) { this.bolt(m.scared); return; }
    if (this.courts() || this.tempted()) return;
    const foe = m.grow ? null : this.seek(12, (q) => q.body.wet > 0.1 && (PESTS.has(q.kind) || (this.fed <= 0 && SUPPER.has(q.kind))), () => false);
    if (foe) {
      const f = foe.body;
      m.watch(f.x, f.y + f.h * 0.5, f.z);
      this.goal = null;
      this.steer(f.x, f.y + f.h * 0.5, f.z, m.spec.run);
      if (this.dist(foe) < (b.w + f.w) / 2 + 0.6 && !m.strike && !m.cooldown) { m.begin(9); m.cooldown = 18; }
      return;
    }
    if (this.clings() || this.toGoal(m.spec.walk * (m.grow ? 1.3 : 1))) return;
    // sinks to the bottom, and walks a few steps there
    b.vx *= 0.86; b.vz *= 0.86; b.vy = b.vy * 0.86 - 0.004;
    moveBy(g.get, b, b.vx, b.vy, b.vz);
    if (r.chance(0.018)) { this.goal = this.dream(b.x, b.y + b.h / 2, b.z, 8, 2); this.bored = 160; }
  }
  protected override ashore() {
    const { m, g } = this;
    if (++this.dry > this.breath && this.dry % 20 === 0) m.hurt(1, null, null, 0);
    if (m.sits) { travel(g.get, m.body, { wx: 0, wz: 0, speed: 0, air: 0, jump: false, sneak: false, step: 0 }); return; }
    m.follow(this.live());
  }
  /** On its feet: soon back into the water. */
  override live(): number {
    const { m, g } = this, b = m.body;
    if (m.fear || m.love || g.tethers.of(m) || b.wet > 0.2 || this.dry < 160) return m.live();
    if (this.beat) this.brink = this.pool();
    const w = this.brink, d = w ? about(b, { x: w[0], z: w[2] }) : 99;
    if (w && d < 1.6 && b.onGround) { m.halt(); m.face(w[0], w[2], 0.3); b.vx += ((w[0] - b.x) / d) * 0.05; b.vz += ((w[2] - b.z) / d) * 0.05; return 0; } // over the edge
    if (w && !m.walking && this.beat) m.go(...w, 500);
    return m.walking ? m.spec.walk : m.live();
  }
  override land() { const { m } = this; if (m.foe) this.bite(m.foe, 2, { push: 0.15 }); }
  override struck(by: Being): boolean {
    const { m, g } = this;
    if (!m.grow && (m.hp < m.full * 0.5 || g.rng.chance(1 / 3))) {
      this.sham = 200; m.sits = true;
      m.appease();
      for (const q of g.mobs.list) if (q.foe === m) q.appease();
      return true;
    }
    if (isMob(by)) { m.foe = by; m.anger = 200; } else { m.scare(by.body.x, by.body.z, 70); this.goal = null; }
    return true;
  }
  /** Once in a blue moon a young one is not like its parents at all. */
  override brood(mate: Mob): boolean {
    const { m, g } = this, b = m.body;
    if (!g.rng.chance(1 / 1200)) return false;
    g.mobs.add('axolotl', (b.x + mate.body.x) / 2, b.y, (b.z + mate.body.z) / 2, true, 4);
    return true;
  }
  override save() { return this.sham ? { sham: this.sham } : null; }
  override resume(s: Record<string, number>) { this.sham = clamp(s.sham ?? 0, 0, 200); }
}

// ------------------------------------------------------------------ nautiluses

/** How fast it is in a dash, in blocks a tick, and how much of that it keeps from one tick to the next. */
const DASH = 1.15, GLIDE = 0.9;
/** Floats along in its shell until somebody annoys it. With a saddle on it takes people to where it is deep, and they need not hold their breath. */
class Nautilus extends Finned {
  protected override breath = 600;
  protected override agile = 0.08;
  protected override turns = 0.1;
  protected override ease = 0.14;
  /** Ticks until it can dash again with somebody on its back, counted where they are; and for how many it still shoots along on its own. */
  private again = 0;
  private rush = 0;
  private hit = false;
  override pulse() {
    super.pulse();
    const { m, g } = this, b = m.body, who = m.rider;
    if (!who) return;
    if ((g.tick + m.id) % 20 === 0) who.dose({ effect: 'gills', level: 1, ticks: 60 }, 1, 'a nautilus');
    if (!m.strike && Math.hypot(b.x - b.px, b.y - b.py, b.z - b.pz) > 0.6) this.whoosh();
  }
  private whoosh() { const { m, g } = this, b = m.body; m.begin(16); g.fx.bubbles(b.x - Math.sin(m.yaw) * 0.6, b.y + 0.5, b.z - Math.cos(m.yaw) * 0.6, 9); g.audio.play('gust', b.x, b.y + 0.4, b.z, 0.35); }
  protected rove() {
    const { m } = this, b = m.body;
    if (this.rush) { this.shoot(); return; }
    const foe = this.quarry();
    if (foe) { this.duel(foe); return; }
    if (this.led() || this.courts() || this.tempted()) return;
    const who = m.master;
    if (who && !m.saddled && who.body.wet > 0.4 && this.dist(who) > 7 && this.dist(who) < 40) { this.goal = null; this.trail(who.body.x, who.body.y + 0.5, who.body.z, m.spec.run * 0.6); return; }
    if (this.clings()) return;
    if (this.beat && !m.saddled) this.chief = this.lead(8);
    if (!m.saddled && m.owner === null && this.along()) return;
    // under a saddle it waits for whoever put that on
    this.roams(m.spec.walk, m.saddled ? 2.5 : 11, m.saddled ? 0.6 : 3, m.saddled ? 0.01 : 0.05);
    if (b.onGround && b.vy < 0.02) b.vy += 0.02;
  }
  /** Whom it is angry with. */
  protected quarry(): Being | null { const { m } = this; if (m.foe && (!m.anger || !this.fair(m.foe) || this.dist(m.foe) > 30)) m.appease(); return m.foe; }
  /** Circles somebody and rams them when they do not expect it. */
  private duel(foe: Being) {
    const { m, g } = this, b = m.body, f = foe.body, d = this.dist(foe), dx = f.x - b.x, dy = f.y + f.h * 0.4 - (b.y + b.h / 2), dz = f.z - b.z, l = Math.hypot(dx, dy, dz) || 1;
    if (f.wet < 0.2 && m.anger > 4) m.anger -= 3; // it cannot get at them there
    m.watch(f.x, f.y + f.h * 0.6, f.z);
    if (!m.cooldown && d > 1.5 && d < 11 && this.sees(foe) && f.wet > 0.2) {
      const k = Math.min(DASH, 0.3 + l * 0.1) * 0.9;
      m.yaw = m.yaw + clamp(angleDelta(m.yaw, Math.atan2(dx, dz)), -0.6, 0.6);
      b.vx = (dx / l) * k; b.vy = (dy / l) * k; b.vz = (dz / l) * k;
      this.rush = 16; this.hit = false; m.cooldown = g.rng.int(46, 80);
      this.whoosh();
      return;
    }
    const a = Math.atan2(b.x - f.x, b.z - f.z) + 0.7, x = f.x + Math.sin(a) * 6, z = f.z + Math.cos(a) * 6, y = clamp(f.y + 0.5, b.y - 2, b.y + 3);
    this.goal = null;
    if (water(g, x, y, z)) this.trail(x, y, z, m.spec.run * 0.55); else if (d > 3) this.trail(f.x, y, f.z, m.spec.run * 0.55); else this.hover();
  }
  /** In a dash. */
  private shoot() {
    const { m, g } = this, b = m.body, { foe } = m;
    this.rush--;
    b.vx *= GLIDE; b.vy *= GLIDE; b.vz *= GLIDE;
    this.keep();
    moveBy(g.get, b, b.vx, b.vy, b.vz);
    if (foe && !this.hit && this.fair(foe) && Math.hypot(foe.body.x - b.x, foe.body.z - b.z) < (b.w + foe.body.w) / 2 + 0.4 && foe.body.y < b.y + b.h + 0.4 && foe.body.y + foe.body.h > b.y - 0.4) { this.hit = true; this.bite(foe, 3, { push: 0.7, reach: 1.4 }); this.rush = Math.min(this.rush, 3); }
  }
  override struck(by: Being): boolean {
    const { m, g } = this;
    if (!isMob(by) && m.belongs(by)) return true;
    if (m.grow || !this.fair(by)) { m.scare(by.body.x, by.body.z, 80); return true; }
    m.foe = by; m.anger = 300; m.cooldown = Math.min(m.cooldown, 14);
    for (const q of g.mobs.list) if (q !== m && q.kind === m.kind && !q.dead && !q.grow && !q.foe && !q.rider && this.dist(q) < 10 && q.owner === m.owner) { q.foe = by; q.anger = 200; }
    return true;
  }
  /** Ahead means where the rider looks, up and down as well. The jump key sends it off like an arrow. */
  override drive(s: Steer | null): boolean {
    const { m, g } = this, b = m.body, f = s ? clamp(s.forward, -0.4, 1) : 0, side = s ? s.strafe * 0.45 : 0;
    if (this.again) this.again--;
    if (s) m.yaw += clamp(angleDelta(m.yaw, s.yaw + Math.PI), -0.13, 0.13);
    const sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
    b.px = b.x; b.py = b.y; b.pz = b.z;
    sense(g.get, b, 0.004);
    if (b.wet < b.h * 0.4) { // out of the water it is not much of a mount
      travel(g.get, b, { wx: sin * f, wz: cos * f, speed: 0.022, air: 0.004, jump: false, sneak: false, step: 0.6 });
      b.landed = b.fallen = 0;
      return true;
    }
    const up = s && m.rider ? clamp(m.rider.gaze[1], -0.95, 0.95) : 0, flat = Math.sqrt(1 - up * up), v = (m.top / 20) * (1 + 0.2 * m.has('swift')) * (m.has('slow') ? 0.6 : 1), to = (now: number, wish: number, k: number) => now + (wish * v - now) * k;
    b.vx = to(b.vx, (sin * f - cos * side) * flat, 0.1); b.vz = to(b.vz, (cos * f + sin * side) * flat, 0.1); b.vy = to(b.vy, up * f, 0.12);
    if (s?.leap && !this.again) { this.again = 45; b.vx += sin * flat * DASH; b.vz += cos * flat * DASH; b.vy += up * DASH * 0.8; }
    this.keep();
    moveBy(g.get, b, b.vx, b.vy, b.vz);
    b.landed = b.fallen = 0;
    return true;
  }
  /** Saddles and riders are the business of all mounts. */
  override accepts(key: string, who: Person): Deed | null | undefined { const { m } = this, d = m.bears ? null : wooed(m, key, who); return m.bears ? null : d === 'sit' ? undefined : d ?? undefined; }
  override given(deed: Deed, _s: Stack | null, who: Person): boolean {
    const { m, g } = this;
    if (deed !== 'tame') return false;
    if (woo(m, g)) { m.befriend(who); this.stays = true; } else who.hear(`The ${m.spec.name.toLowerCase()} takes the fish and stays on its guard. Try another one`);
    return true;
  }
}
/** Has been dead for a while, and goes on regardless. Whoever sits on it has a harpoon. */
class Wreck extends Nautilus {
  protected override quarry(): Being | null {
    const { m } = this, on = m.bears;
    if (m.owner !== null) return super.quarry();
    if (on?.foe && this.fair(on.foe)) { m.foe = on.foe; m.anger = Math.max(m.anger, 60); return m.foe; }
    return this.seek(16, null, (p) => p.body.wet > 0.3);
  }
}

// ------------------------------------------------------------------ what lurks where it is deep

/** Stares at somebody until it hurts. */
class Angler extends Finned {
  override at = 2;
  protected override breath = 1e9;
  protected override agile = 0.1;
  protected override turns = 0.14;
  /** Ticks it has been staring, and where it belongs. */
  private load = 0;
  private home: Spot | null = null;
  private get old() { return this.m.kind === 'great_angler'; }
  override pulse() {
    super.pulse();
    const { m, g } = this, b = m.body;
    if (!this.load) m.swell *= 0.85;
    if (!this.old || g.peaceful || (g.tick + ((m.seed * 1200) | 0)) % 1200) return;
    // it knows who is there, and lies on their arms like lead
    for (const p of g.people) if (this.fair(p) && Math.hypot(p.body.x - b.x, p.body.z - b.z) < 44 && (p.body.wet > 0.4 || p.body.y < 60)) { p.dose({ effect: 'tired', level: 3, ticks: 6000 }, 1, called(m.kind)); p.hear('Something very old is looking at you from the deep. Your arms turn to lead'); g.audio.play('hearts', p.body.x, p.body.y, p.body.z, 0.8); m.say('idle'); }
  }
  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng, foe = this.seek(16), f = foe?.body, d = foe ? this.dist(foe) : 0;
    this.home ??= [b.x, b.y + b.h / 2, b.z];
    if (foe && f && !isMob(foe)) {
      m.watch(f.x, foe.eyeY, f.z);
      if (this.load) {
        if (d > 19 || !this.sees(foe)) this.spare(30); else { this.stare(foe); return; }
      } else if (!m.cooldown && this.clearly && d < 15 && d > (this.old ? 0 : 2.6)) { this.load = 1; m.aim = foe; this.goal = null; m.say('alert'); this.stare(foe); return; }
      if (d < 3.4 && !this.old) { if (!this.goal) { this.goal = this.dream(b.x + (b.x - f.x) * 2, b.y, b.z + (b.z - f.z) * 2, 5, 2); this.bored = 40; } if (this.toGoal(m.spec.run)) return; }
      if (this.toGoal(m.spec.run * 0.55)) return;
      this.hover();
      m.face(f.x, f.z, 0.1);
      if (r.chance(0.06)) { this.goal = this.dream((f.x + b.x) / 2, clamp(f.y, b.y - 2, b.y + 2) + 0.5, (f.z + b.z) / 2, 8, 2); this.bored = 90; }
      return;
    }
    if (this.load) this.spare(20);
    if (m.fear) { this.bolt(m.scared); return; }
    if (this.toGoal(m.spec.walk)) return;
    this.hover();
    if (!r.chance(0.03)) return;
    const [x, y, z] = this.home, away = Math.hypot(b.x - x, b.z - z) > (this.old ? 7 : 16);
    this.goal = this.dream(away ? x : b.x, away ? y : b.y + b.h / 2, away ? z : b.z, this.old ? 6 : 9, 2.5);
    this.bored = 260;
  }
  /** Loses sight of whoever that was. */
  private spare(wait: number) { const { m } = this; this.load = 0; m.aim = null; m.cooldown = Math.max(m.cooldown, wait); }
  private stare(foe: Person) {
    const { m, g } = this, b = m.body, f = foe.body, lasts = this.old ? 56 : 74;
    this.hover();
    m.face(f.x, f.z, 0.2);
    m.swell = Math.min(1, this.load / lasts);
    if (this.load === lasts - 32) g.audio.play('beam', b.x, b.y + b.h * 0.7, b.z, 0.7);
    if (++this.load < lasts) return;
    foe.hurt(this.old ? 8 : 6, called(m.kind), { from: [b.x, b.z], push: 0.15, kind: 'magic' });
    g.audio.play('zap', f.x, f.y + 1, f.z, 0.7);
    g.fx.sparkle(f.x, f.y + 1, f.z, 10, this.old ? [1.3, 0.6, 1.8] : [0.4, 1.4, 1.8]);
    this.spare(g.rng.int(56, 100));
  }
  /** Whoever strikes it while it stands still gets a handful of thorns. */
  override struck(by: Being): boolean {
    const { m } = this, b = m.body;
    if (m.gait < 0.25 && this.dist(by) < b.w / 2 + 3.2) { if (isMob(by)) by.hurt(2, m, null, 0); else by.hurt(2, `the thorns of ${called(m.kind)}`, { through: true }); }
    if (!this.fair(by)) return true;
    if (isMob(by)) { if (!this.old) m.scare(by.body.x, by.body.z, 50); return true; }
    m.foe = by; m.anger = 300;
    return true;
  }
  override save() { return this.home ? { hx: this.home[0], hy: this.home[1], hz: this.home[2] } : null; }
  override resume(s: Record<string, number>) { if (s.hx !== undefined) this.home = [s.hx, s.hy!, s.hz!]; }
}

export const WATER_WITS: Partial<Record<MobKey, new (m: Mob, g: Stage) => Swimmer>> = {
  trout: Fish, char: Fish, reef_fish: Fish, pufferfish: Puffer, tadpole: Tadpole, squid: Squid, glow_squid: Squid, dolphin: Dolphin, axolotl: Axolotl, nautilus: Nautilus, grave_nautilus: Wreck, anglerfish: Angler, great_angler: Angler,
};
