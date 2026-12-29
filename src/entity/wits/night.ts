import { angleDelta, clamp } from '../../core/math.ts';
import { free, sense, travel } from '../../game/physics.ts';
import { BREWS, EFFECT, type Dose, type EffectKey } from '../../game/potions.ts';
import type { Harm, Person, Stage } from '../../game/stage.ts';
import * as B from '../../world/blocks.ts';
import { realmOf } from '../../world/realms.ts';
import type { Deed, Mob } from '../mobs.ts';
import { standable } from '../path.ts';
import type { MobKey } from '../species.ts';
import type { Shot } from '../things.ts';
import { Flyer, Wit, isMob, type Being } from '../wit.ts';

/** People who live in this world and those they made to guard them; the dead have it in for all of them. */
const FOLK = new Set<string>(['settler', 'pedlar', 'iron_golem']), GOLEM = 'iron_golem' as MobKey;
export const folk = (q: Mob) => FOLK.has(q.kind);
/** Its brightness, as far as creatures that shun the light care. */
const bright = (g: Stage, b: { x: number; y: number; z: number }) => { const l = g.world.lightAt(Math.floor(b.x), Math.floor(b.y + 0.4), Math.floor(b.z)); return Math.max(l.block, l.sky - g.dim); };

/** Goes for people on its own feet, and with its bare hands. */
export class Hunter extends Wit {
  protected sight = 18;
  protected prey: ((q: Mob) => boolean) | null = null;
  /** Where it runs for cover when the sun rises. */
  private cover: [number, number, number] | null = null;
  override live(): number {
    const run = this.flee();
    if (run >= 0) return run;
    const foe = this.seek(this.sight, this.prey);
    if (foe) { this.cover = null; return this.after(foe); }
    const shade = this.shelter();
    return shade >= 0 ? shade : this.idle();
  }
  protected after(foe: Being): number { return this.charge(foe); }
  override struck(by: Being): boolean { const { m } = this; if (this.fair(by)) { m.foe = by; m.anger = 300; } return true; }
  /** Safe from the sun: under a roof or a tree, or standing in water. */
  protected sheltered(x: number, y: number, z: number): boolean {
    const g = this.g, h = Math.max(1, Math.floor(this.m.body.h));
    return B.WET[g.get(x, y, z) & 255] === 1 || g.world.lightAt(x, y + h, z).sky < 15;
  }
  /** Those that burn in the sun look for shade or water when day comes, and stay there rather than wandering back into the open. */
  private shelter(): number {
    const { m, g } = this, b = m.body, r = g.rng;
    if (!m.spec.burns || this.shaded || !g.sunny || realmOf(b.x) || m.drenched) { this.cover = null; return -1; }
    if (m.sunlit) {
      if (this.cover && m.walking && this.sheltered(...this.cover)) return m.spec.run;
      this.cover = null;
      if (!this.beat) return -1;
      const tall = Math.ceil(b.h), ox = Math.floor(b.x), oy = Math.floor(b.y), oz = Math.floor(b.z);
      let best: [number, number, number] | null = null, near = Infinity;
      for (let i = 0; i < 16; i++) {
        const x = ox + r.int(-12, 12), z = oz + r.int(-12, 12);
        if (!g.world.loaded(x, z)) continue;
        for (let y = oy + 3; y >= oy - 4; y--) {
          const at = g.get(x, y, z) & 255, wet = B.WET[at] === 1;
          if (!wet && (standable(g.get, x, y, z, 0, tall) < 0 || !B.SOLID[g.get(x, y - 1, z) & 255])) continue;
          if (wet && (!B.SOLID[g.get(x, y - 1, z) & 255] || B.SOLID[g.get(x, y + 1, z) & 255])) continue;
          if (!this.sheltered(x, y, z)) break;
          const d = Math.hypot(x + 0.5 - b.x, z + 0.5 - b.z);
          if (d < near) { near = d; best = [x, y, z]; }
          break;
        }
      }
      if (!best) return -1;
      this.cover = best;
      m.go(best[0], best[1], best[2], 320);
      return m.walking ? m.spec.run : -1;
    }
    this.cover = null;
    if (m.walking) {
      if (!this.sheltered(Math.floor(b.x + Math.sin(m.yaw) * 0.7), Math.floor(b.y + 0.1), Math.floor(b.z + Math.cos(m.yaw) * 0.7))) { m.halt(); return 0; }
      return m.spec.walk;
    }
    if (r.chance(0.012)) {
      const tall = Math.ceil(b.h), ox = Math.floor(b.x), oy = Math.floor(b.y), oz = Math.floor(b.z);
      for (let i = 0; i < 6; i++) {
        const x = ox + r.int(-6, 6), z = oz + r.int(-6, 6);
        if (!g.world.loaded(x, z)) continue;
        for (let y = oy + 2; y >= oy - 3; y--) {
          if (standable(g.get, x, y, z, 0, tall) < 0 || !B.SOLID[g.get(x, y - 1, z) & 255]) continue;
          if (this.sheltered(x, y, z)) { m.go(x, y, z, 200); break; }
        }
        if (m.walking) break;
      }
    }
    if (m.look <= 0 && r.chance(0.02)) m.watch(b.x + r.range(-6, 6), b.y + r.range(0, 1.5), b.z + r.range(-6, 6), r.int(20, 60));
    return 0;
  }
}

// ------------------------------------------------------------------ skeletons

/** What the arrows of each kind carry. */
const TIPS: Partial<Record<MobKey, Dose>> = { rimebones: { effect: 'slow', level: 1, ticks: 600 }, mirebones: { effect: 'venom', level: 1, ticks: 80 }, dustbones: { effect: 'weak', level: 1, ticks: 600 } };
/** Shoots from a distance and never stands still for long while somebody is watching. */
class Bones extends Hunter {
  override at = 0.86;
  protected override prey = (q: Mob) => q.kind === GOLEM;
  private side = 1;
  private way = 0;
  override live(): number {
    const { m, g } = this;
    if (this.beat && !m.on) { const wolf = g.mobs.list.find((q) => q.kind === 'wolf' && !q.dead && !q.grow && m.near(q.body) < 6); if (wolf) m.scare(wolf.body.x, wolf.body.z, 30); } // those would like nothing better
    return super.live();
  }
  protected override after(foe: Being): number {
    const { m, g } = this, r = g.rng, b = m.body, f = foe.body, d = this.dist(foe), slow = m.kind === 'mirebones' || m.kind === 'dustbones';
    m.watch(f.x, f.y + f.h * 0.8, f.z);
    if (this.clearly && d < 15 && !m.cooldown && !m.strike) { m.begin(slow ? 34 : 26); m.cooldown = slow ? 90 : 60; g.audio.play('drawn', b.x, b.y + 1.4, b.z, 0.35); }
    if (m.strike > 0) m.face(f.x, f.z, 0.3);
    if (!this.clearly || d > 14) { this.follow(f.x, f.y, f.z); return m.spec.run; }
    // around them, closer or farther as it likes it best
    m.halt();
    m.face(f.x, f.z, 0.3);
    if (g.tick % 20 === 0) { if (r.chance(0.3)) this.side = -this.side; this.way = d > 11 ? 1 : d < 5.5 ? -1 : r.chance(0.3) ? 0 : this.way; }
    const dx = (f.x - b.x) / (d || 1), dz = (f.z - b.z) / (d || 1), x = dx * this.way - dz * this.side, z = dz * this.way + dx * this.side, l = Math.hypot(x, z) || 1;
    if (m.spec.burns && g.sunny && !m.sunlit && !realmOf(b.x) && !this.sheltered(Math.floor(b.x + (x / l) * 0.9), Math.floor(b.y + 0.1), Math.floor(b.z + (z / l) * 0.9))) {
      this.side = -this.side;
      return 0;
    }
    m.lean = [x / l, z / l];
    if (b.hitSide) this.side = -this.side;
    return m.spec.run * (this.way < 0 ? 0.75 : 0.5);
  }
  override land() {
    const { m, g } = this, b = m.body, { foe } = m;
    if (!foe) return;
    const dose = TIPS[m.kind];
    this.hurl({ kind: 'arrow', damage: 2, push: 0.35, ...(dose ? { dose, item: `flask_${dose.effect}` } : {}), ...(m.burning ? { fire: 100 } : {}) }, foe, 1.6, { up: 0.74, out: 0.5, spread: 0.045 });
    g.audio.play('bow', b.x, b.y + 1.4, b.z, 1);
  }
  /** Moss and mushrooms can be shorn off the ones from the marsh, once. */
  override accepts(key: string): Deed | null { return this.m.kind === 'mirebones' && key === 'shears' && !this.m.sheared ? 'shear' : null; }
  override given(what: Deed, _s: unknown, who: Person): boolean {
    const { m, g } = this, b = m.body;
    if (what !== 'shear') return false;
    m.sheared = true;
    g.things.drop(b.x, b.y + 1.6, b.z, { key: 'mushroom', n: 2 });
    g.audio.play('shear', b.x, b.y + 1.6, b.z, 0.8);
    who.pay('wear');
    return true;
  }
}
/** Tall, black, and what its blade cuts withers. */
class Soot extends Hunter {
  protected override prey = folk;
  override land() { const { foe } = this.m; if (foe) this.bite(foe, 6, { dose: { effect: 'blight', level: 1, ticks: 200 } }); }
}

// ------------------------------------------------------------------ zombies

/** Shuffles towards whoever is alive. The young ones run. */
export class Rotten extends Hunter {
  protected override sight = 26;
  protected override prey = folk;
  /** Ticks under water, and until the cure has worked. */
  private sunk = 0;
  private cure = 0;
  /** What it still knows of the life it led as a settler, and for how many ticks it has not led that. */
  private past: Record<string, number> | null = null;
  private astray = 0;
  override get shaded() { return this.past !== null; }
  override get kin() { return this.past !== null; }
  protected override after(foe: Being): number { return this.charge(foe, { speed: this.m.spec.run * (this.m.grow ? 1.9 : 1) }); }
  override live(): number {
    const { m, g } = this, b = m.body;
    if (m.kind === 'moonstruck') m.laden = !this.cure && m.has('weak') > 0;
    if (this.past && !this.cure && (m.sunlit || (++this.astray > 1800 && !g.isNight))) { this.heal(false); return 0; } // the sun breaks the spell at once, and the light of day after a while
    if (this.cure) { if (g.tick % 30 === 0) g.fx.sparkle(b.x, b.y + b.h, b.z, 2, [1.6, 0.4, 0.3]); if (--this.cure <= 0) { this.heal(true); return 0; } }
    // who is under water for long gets used to it
    if (b.wet > b.h) { if (++this.sunk > 600 && (m.kind === 'zombie' || m.kind === 'mummy')) { g.mobs.become(m, m.kind === 'mummy' ? 'zombie' : 'tidewalker'); g.fx.bubbles(b.x, b.y + 1, b.z, 12); return 0; } } else if (this.sunk) this.sunk--;
    return super.live();
  }
  override land() {
    const { m, g } = this, { foe } = m;
    if (!foe) return;
    const dose: Dose | undefined = m.kind === 'mummy' ? { effect: 'hunger', level: 1, ticks: 200 } : m.kind === 'draugr' ? { effect: 'slow', level: 2, ticks: 60 } : undefined;
    this.bite(foe, 3, { dose, fire: m.burning && g.rng.chance(0.4) ? 60 : 0 });
  }
  /** Those that fall under a zombie rise again as its like. */
  private heal(helped: boolean) {
    const { m, g } = this, b = m.body;
    if (helped) this.past = { ...this.past, cured: 2 }; // and does not forget who did that
    const k = g.mobs.become(m, 'settler');
    k.foe = null; k.anger = 0; k.hp = k.full;
    g.fx.sparkle(b.x, b.y + 1, b.z, 20, [1.6, 1.3, 0.5]);
    g.audio.play('cured', b.x, b.y + 1, b.z, 0.9);
  }
  override accepts(key: string): Deed | null { return this.m.kind === 'moonstruck' && key === 'aurora_apple' && this.m.laden ? 'give' : null; }
  override given(what: Deed, _s: unknown, who: Person): boolean {
    const { m, g } = this, b = m.body;
    if (what !== 'give') return false;
    this.cure = g.rng.int(3600, 6000);
    this.stays = true;
    m.appease();
    g.audio.play('cure', b.x, b.y + 1, b.z, 0.9);
    g.fx.sparkle(b.x, b.y + 1.4, b.z, 12, [1.6, 1.0, 0.4]);
    who.hear('The spell begins to wear off. Keep it out of the sun for a few minutes');
    return true;
  }
  protected override fair(q: Being) { return !this.cure && super.fair(q); }
  override save() { return this.cure || this.past ? { ...this.past, ...(this.cure ? { cure: this.cure } : {}) } : null; }
  override resume({ cure = 0, stays: _, ...past }: Record<string, number>) {
    if (cure > 0) { this.cure = Math.min(6000, cure); this.stays = true; }
    if (this.m.kind === 'moonstruck' && Object.keys(past).length) this.past = past;
  }
}
/** Some of those from the snow throw balls of ice before they come close. */
class Frozen extends Rotten {
  override at = 0.5;
  protected override after(foe: Being): number {
    const { m } = this, f = foe.body, d = this.dist(foe);
    if (m.coat !== 1 || !this.clearly || d < 3 || d > 16) return super.after(foe);
    m.watch(f.x, f.y + f.h * 0.8, f.z);
    if (!m.cooldown && !m.strike) { m.begin(16); m.cooldown = 34; }
    if (d < 9) { m.halt(); m.face(f.x, f.z, 0.3); return 0; }
    this.follow(f.x, f.y, f.z);
    return m.spec.run;
  }
  override land() {
    const { m, g } = this, { foe } = m, b = m.body;
    if (!foe) return;
    if (m.coat !== 1 || this.dist(foe) < 3) { super.land(); return; }
    this.hurl({ kind: 'iceball', damage: 3, dose: { effect: 'slow', level: 1, ticks: 60 } }, foe, 1.1, { up: 0.95, spread: 0.03 });
    g.audio.play('throw', b.x, b.y + 1.6, b.z, 0.6);
  }
}
/** The drowned walk on the bottom by day, and swim up to whoever is in the water. At night they come ashore. */
class Tide extends Rotten {
  override at = 0.5;
  protected override sight = 22;
  protected override fair(q: Being) { return super.fair(q) && (q.body.wet > 0.4 || this.g.murk > 5 || this.m.body.wet < 0.2 || q === this.m.foe); }
  protected override after(foe: Being): number {
    const { m, g } = this, b = m.body, f = foe.body, d = this.dist(foe);
    if (m.coat === 1 && this.clearly && d > 3.5 && d < 18) { // with a harpoon
      m.watch(f.x, f.y + f.h * 0.8, f.z);
      if (!m.cooldown && !m.strike) { m.begin(20); m.cooldown = 40; }
      m.face(f.x, f.z, 0.3);
      if (d < 11) { m.halt(); if (b.wet > 0.6 && f.y > b.y + 1) b.vy += 0.024; return 0; }
    }
    if (b.wet > 0.6 && f.wet > 0.2) { // straight through the water
      const dx = f.x - b.x, dy = f.y + 0.3 - b.y, dz = f.z - b.z, l = Math.hypot(dx, dy, dz) || 1, k = 0.022;
      b.vx += (dx / l) * k; b.vz += (dz / l) * k; b.vy += clamp(dy / l, -0.5, 1) * k + 0.018;
      m.face(f.x, f.z, 0.3);
      m.halt();
      if (l < 1.5 && !m.cooldown && !m.strike) { m.begin(12); m.cooldown = 20; }
      if (g.tick % 7 === 0) g.fx.bubbles(b.x, b.y + b.h, b.z, 1);
      return 0;
    }
    return super.after(foe);
  }
  override land() {
    const { m, g } = this, { foe } = m, b = m.body;
    if (!foe) return;
    if (m.coat !== 1 || this.dist(foe) < 3) { this.bite(foe, 3); return; }
    this.hurl({ kind: 'harpoon', damage: 8 }, foe, 1.6, { up: 0.95, spread: 0.03 });
    g.audio.play('throw', b.x, b.y + 1.6, b.z, 0.8);
  }
}

// ------------------------------------------------------------------ whatever crawls

/** Climbs walls, jumps at people and minds nobody in bright light. */
class Spider extends Hunter {
  override readonly clambers = true;
  protected override prey = folk;
  protected override sight = 16;
  /** Ticks for which it is angry with whoever struck it, light or not. */
  private sore = 0;
  protected override fair(q: Being) { return super.fair(q) && (this.sore > 0 || q === this.m.foe || bright(this.g, this.m.body) < 12); }
  override struck(by: Being) { this.sore = 400; return super.struck(by); }
  override live(): number {
    const { m, g } = this, b = m.body;
    if (this.sore) this.sore--; else if (m.foe && bright(g, b) >= 12 && g.rng.chance(0.01)) m.appease(); // whoever it was after since the night is safe a few seconds later
    if (this.beat) { const q = g.mobs.list.find((o) => o.kind === ('armadillo' as MobKey) && !o.dead && m.near(o.body) < 6); if (q) m.scare(q.body.x, q.body.z, 40); }
    const v = super.live();
    if (b.hitSide && v > 0 && (m.foe ? m.foe.body.y > b.y - 0.5 : g.rng.chance(0.9))) b.vy = 0.19; // up the wall
    return v;
  }
  protected override after(foe: Being): number {
    const { m, g } = this, b = m.body, f = foe.body, flat = Math.hypot(f.x - b.x, f.z - b.z);
    if (flat > 2.2 && flat < 5.5 && Math.abs(f.y - b.y) < 2 && b.onGround && g.rng.chance(0.09)) { const k = 0.36; b.vx = ((f.x - b.x) / flat) * k; b.vz = ((f.z - b.z) / flat) * k; b.vy = 0.36; }
    const v = this.charge(foe);
    // where no path leads it goes straight on, and up whatever is in the way
    if (f.y > b.y + 1.4 && flat > 0.8 && v > 0) { m.halt(); m.lean = [(f.x - b.x) / flat, (f.z - b.z) / flat]; m.face(f.x, f.z, 0.3); }
    return v;
  }
  override land() { const { m } = this, { foe } = m; if (foe) this.bite(foe, 2, { push: 0.25, dose: m.kind === 'cave_spider' ? { effect: 'venom', level: 1, ticks: 140 } : undefined }); }
}

/** Small and many. */
class Crawler extends Hunter {
  protected override sight = 14;
  protected override prey = null;
  /** Ticks since it came into being. */
  private age = 0;
  override live(): number {
    const { m, g } = this, b = m.body;
    if (m.kind === 'glimmermite' && ++this.age > 2400) { g.fx.sparkle(b.x, b.y + 0.2, b.z, 6, [0.8, 0.3, 1.5]); m.lost = true; return 0; }
    if (m.kind === 'glimmermite' && g.tick % 9 === 0) g.fx.sparkle(b.x, b.y + 0.3, b.z, 1, [0.6, 0.25, 1.3]);
    return super.live();
  }
  override land() { const { m } = this; if (m.foe) this.bite(m.foe, m.kind === 'silverfish' ? 1 : 2, { push: 0.2 }); }
  /** When one is struck, the others come out of the cracks in the stone. The stone stays as it is. */
  override struck(by: Being): boolean {
    const { m, g } = this, r = g.rng, b = m.body;
    super.struck(by);
    if (m.kind !== 'silverfish' || g.mobs.list.reduce((k, q) => k + (q.kind === 'silverfish' && m.near(q.body) < 20 ? 1 : 0), 0) > 6) return true;
    for (let i = 0, k = 0; i < 24 && k < 2; i++) {
      const x = Math.floor(b.x) + r.int(-7, 7), y = Math.floor(b.y) + r.int(-2, 3), z = Math.floor(b.z) + r.int(-7, 7);
      if (B.SOLID[g.get(x, y, z) & 255] || !STONY.has(g.get(x, y - 1, z) & 255) || !free(g.get, x + 0.5, y, z + 0.5, 0.4, 0.3)) continue;
      const q = g.mobs.add('silverfish', x + 0.5, y, z + 0.5);
      q.foe = by; q.anger = 300;
      g.fx.dust(x + 0.5, y, z + 0.5, g.get(x, y - 1, z), 8);
      k++;
    }
    return true;
  }
}
const STONY = new Set<number>([B.STONE, B.SLATE, B.RUBBLE, B.BASALT, B.GRAVEL]);

// ------------------------------------------------------------------ a ray in the sky

/** Circles high above somebody and comes down on them again and again. */
class Kite extends Flyer {
  protected override readonly nightly = true;
  protected override agile = 0.085;
  protected override turns = 0.11;
  private wait = 80;
  private dives = false;
  private angle = this.g.rng.range(0, 6.28);
  private wide = this.g.rng.range(7, 13);
  private high = this.g.rng.range(13, 21);
  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng;
    if (this.leaves()) { this.dives = false; return; }
    let foe = m.foe;
    if (foe && (!this.fair(foe) || !m.anger)) { m.appease(); foe = null; }
    if (!foe && this.beat) { let best = 64; for (const p of g.people) { const d = this.dist(p); if (this.fair(p) && d < best) { best = d; foe = m.foe = p; } } }
    if (foe) m.anger = 200;
    if (this.beat && g.mobs.list.some((q) => q.kind === ('cat' as MobKey) && !q.dead && m.near(q.body) < 24)) { this.dives = false; this.wait = Math.max(this.wait, 60); } // that one would claw at it
    const c = foe?.body ?? b;
    if (this.dives && foe) {
      const f = foe.body, d = this.steer(f.x, f.y + f.h * 0.7, f.z, m.spec.run);
      if (d < 1.5) { m.begin(8); this.dives = !this.bite(foe, 2, { reach: 1.1 }); if (!this.dives) { b.vy = 0.35; this.wait = r.int(160, 240); } }
      else if (b.hitSide || b.onGround || this.stuck > 2) { this.dives = false; this.wait = r.int(100, 200); }
      return;
    }
    this.angle += 0.045;
    this.steer(c.x + Math.cos(this.angle) * this.wide, (foe ? c.y : 80) + this.high + Math.sin(g.tick * 0.02 + m.seed * 9) * 2, c.z + Math.sin(this.angle) * this.wide, m.spec.walk);
    if (!foe) { b.vy = Math.max(b.vy, 0); return; }
    if (--this.wait <= 0 && this.sees(foe)) { this.dives = true; m.say('alert'); }
  }
  override land() {} // has bitten already, on its way past
  override struck(by: Being): boolean { const { m } = this; if (this.dives) { this.dives = false; this.wait = 200; m.body.vy = 0.4; } if (this.fair(by) && !isMob(by)) { m.foe = by; m.anger = 300; } return true; }
}

// ------------------------------------------------------------------ jellies

/** Hops about, and falls apart into smaller ones. */
export class Jelly extends Wit {
  protected wait = 20;
  private heading = this.g.rng.range(-3, 3);
  private aired = false;
  /** Ticks for which it goes around whatever it has run into on its way to somebody. */
  private balked = 0;
  protected get fierce() { return true; }
  protected power() { const { m } = this; return m.kind === 'magma_slime' ? [3, 4, 6][m.coat]! : [0, 2, 4][m.coat]!; }
  override move(): boolean {
    const { m, g } = this, b = m.body, r = g.rng, hot = m.kind === 'magma_slime';
    if (!g.world.loaded(Math.floor(b.x), Math.floor(b.z))) { b.px = b.x; b.py = b.y; b.pz = b.z; return true; }
    const foe = this.fierce ? this.seek(16) : null, big = b.w / 2.04;
    if (foe) { const [x, z] = this.toward(foe); this.heading = Math.atan2(x - b.x, z - b.z); m.watch(foe.body.x, foe.body.y + 1, foe.body.z); }
    m.yaw += clamp(angleDelta(m.yaw, this.heading), -0.16, 0.16);
    // it goes flat where it lands, and gathers itself before the next hop
    if (b.onGround && this.aired) { m.swell = 1; g.audio.play('squelch', b.x, b.y, b.z, 0.15 + 0.4 * big); if (b.w > 0.6) g.fx.dust(b.x, b.y, b.z, hot ? B.MAGMA : B.MOSS, Math.round(3 + 6 * big)); }
    this.aired = !b.onGround;
    m.swell *= 0.82;
    let leap = false;
    if (b.onGround || b.wet > 0.3 || b.hot > 0.3) {
      if (--this.wait <= 0) {
        leap = true;
        this.wait = foe ? r.int(4, 12) : r.int(14, 50) * (hot ? 2 : 1);
        if (!foe && r.chance(0.5)) this.heading += r.range(-1.6, 1.6);
        b.vy = Math.max(b.vy, hot ? 0.42 + 0.12 * m.coat : 0.36 + 0.06 * big);
      } else if (this.wait < 4 && !foe) m.swell = Math.max(m.swell, 0.45);
    }
    const up = leap || !b.onGround, k = 0.55 + 0.45 * big;
    travel(g.get, b, { wx: up ? Math.sin(m.yaw) : 0, wz: up ? Math.cos(m.yaw) : 0, speed: 0.13 * k, air: (foe ? 0.021 : 0.014) * k * (hot ? 1.25 : 1), jump: b.wet > 0.2 || b.hot > 0.2, sneak: false, step: 0 });
    if (b.hitSide && !foe) this.heading += r.range(0.6, 2.4);
    if (foe && !m.cooldown) this.touch(foe);
    return true;
  }
  /** Straight at somebody it can see, or else along the way that leads to them. */
  private toward(foe: Being): readonly [number, number] {
    const { m } = this, b = m.body, f = foe.body;
    if (b.hitSide) this.balked = 60; else if (this.balked) this.balked--;
    if (!this.balked && this.sees(foe)) return [f.x, f.z];
    this.follow(f.x, f.y, f.z);
    const way = m.ahead(0.45 + b.w * 0.15);
    return way.length ? [way[0]! + 0.5, way[2]! + 0.5] : [f.x, f.z];
  }
  /** It hurts by falling onto people. */
  private touch(foe: Being) {
    const { m } = this, b = m.body, f = foe.body, n = this.power();
    if (!n || Math.hypot(f.x - b.x, f.z - b.z) > (b.w + f.w) / 2 + 0.12 || f.y > b.y + b.h || f.y + f.h < b.y) return;
    m.cooldown = 12;
    this.bite(foe, n, { reach: 0.4, push: 0.35 });
  }
  override struck(by: Being): boolean { const { m } = this; if (this.fierce && this.fair(by)) { m.foe = by; m.anger = 300; } this.wait = Math.min(this.wait, 5); return true; }
  override fell() {
    const { m, g } = this, b = m.body, r = g.rng;
    if (m.coat <= 0) return;
    for (let i = m.kind === 'brimstone' ? 2 : r.int(2, 4), k = 0; k < i; k++) {
      const a = (k / i) * 6.28 + r.next(), q = g.mobs.add(m.kind, b.x + Math.cos(a) * b.w * 0.25, b.y + 0.1, b.z + Math.sin(a) * b.w * 0.25, false, m.coat - 1);
      q.foe = m.foe; q.anger = m.anger;
      q.body.vx = Math.cos(a) * 0.12; q.body.vz = Math.sin(a) * 0.12; q.body.vy = 0.2;
    }
  }
}
/** Harmless. Given a block it swallows that, and from then on it can be knocked about like a ball. */
class Brimstone extends Jelly {
  protected override get fierce() { return false; }
  override move(): boolean {
    const { m, g } = this, b = m.body;
    if (!m.held) return super.move();
    // a ball: rolls, bounces off walls and off the floor, and comes to rest
    b.px = b.x; b.py = b.y; b.pz = b.z;
    if (!g.world.loaded(Math.floor(b.x), Math.floor(b.z))) return true;
    const vx = b.vx, vy = b.vy, vz = b.vz, wood = m.held.endsWith('_planks') || m.held.endsWith('_log'), soft = m.held.startsWith('wool'), slick = m.held === 'ice', back = soft ? 0.35 : wood ? 0.86 : 0.62;
    sense(g.get, b);
    travel(g.get, b, { wx: 0, wz: 0, speed: 0, air: 0, jump: b.wet > 0.2, sneak: false, step: 0 });
    const roll = slick ? 0.995 : 0.97;
    if (b.onGround) { b.vx = vx * roll; b.vz = vz * roll; if (vy < -0.12) { b.vy = -vy * back; m.swell = 1; g.audio.play('squelch', b.x, b.y, b.z, Math.min(0.6, -vy)); } }
    if (b.hitSide) { if (Math.abs(b.x - b.px) < Math.abs(vx) * 0.4) b.vx = -vx * back; if (Math.abs(b.z - b.pz) < Math.abs(vz) * 0.4) b.vz = -vz * back; }
    m.swell *= 0.8;
    if (Math.hypot(b.vx, b.vz) > 0.02) m.yaw += clamp(angleDelta(m.yaw, Math.atan2(b.vx, b.vz)), -0.3, 0.3);
    return true;
  }
  override ward(harm: number, by: Being | null): number {
    const { m, g } = this, b = m.body;
    if (!m.held) return harm;
    if (by) { const dx = b.x - by.body.x, dz = b.z - by.body.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1.2, 0.45 + harm * 0.06); b.vx += (dx / d) * k; b.vz += (dz / d) * k; b.vy += 0.32; m.swell = 1; g.audio.play('squelch', b.x, b.y, b.z, 0.7); }
    return 0;
  }
  override accepts(key: string): Deed | null {
    const { m } = this;
    if (key === 'shears') return m.held ? 'shear' : null;
    return !m.held && m.coat === 1 && key && SWALLOWS(key) ? 'give' : null;
  }
  override given(what: Deed, s: { key: string } | null, who: Person): boolean {
    const { m, g } = this, b = m.body;
    if (what === 'give') { m.held = s!.key; this.stays = true; g.audio.play('squelch', b.x, b.y, b.z, 0.9); who.hear('The jelly swallows it. Give it a push!'); return true; }
    if (what !== 'shear') return false;
    g.things.drop(b.x, b.y + 0.6, b.z, { key: m.held!, n: 1 });
    m.held = null;
    g.audio.play('shear', b.x, b.y + 0.5, b.z, 0.8);
    who.pay('wear');
    return true;
  }
}
/** Whole blocks, so that they can be seen inside. */
const SWALLOWS = (key: string) => { const b = B.BLOCKS.find((q) => q?.key === key); return key.startsWith('wool_') || (!!b && b.kind === 'cube' && B.SOLID[b.id] === 1); };

// ------------------------------------------------------------------ witches

/** How far she throws, how many ticks lie between two flasks, how many of those pass between lifting her arm and letting go, and how long a potion lasts her. */
const THROWS = 10, EVERY = 60, LIFTS = 12, SWIGS = 32;
/** Follows people until she is ten metres away, throws a flask every three seconds, and drinks something herself when she needs it. What she picks and how she throws it is as in the original. */
class Witch extends Hunter {
  protected override sight = 16;
  override at = 0.55;
  override readonly props = true; // nobody inherits the potion she is just drinking
  /** Ticks until the bottle is empty. */
  private sips = 0;
  /** She has somebody in view already. */
  private busy = false;
  override live(): number {
    const { m } = this;
    if (this.sips) { if (!--this.sips) this.emptied(); } else { m.held = null; if (!m.strike) this.thirst(); }
    m.graze += ((this.sips ? 1 : 0) - m.graze) * 0.3;
    const pace = super.live();
    if (!m.foe) this.busy = false;
    if (!this.sips) return pace;
    m.halt(); // she stands still for it
    return 0;
  }
  /** Every tick she may feel like something from her own shelf. */
  private thirst() {
    const { m, g } = this, b = m.body, r = g.rng, { foe } = m, lacks = (e: EffectKey, odds: number, now: boolean) => now && !m.has(e) && r.chance(odds);
    const what: EffectKey | null = lacks('gills', 0.15, b.wet > b.h * 0.83) ? 'gills' : lacks('fireproof', 0.15, m.fire > 0 || b.hot > 0) ? 'fireproof' : lacks('mend', 0.05, m.hp < m.full) ? 'mend' : lacks('swift', 0.5, !!foe && this.dist(foe) > 11) ? 'swift' : null;
    if (!what) return;
    m.held = `potion_${what}`;
    this.sips = SWIGS;
    g.audio.play('drink', b.x, b.y + 1.6, b.z, 0.9);
  }
  private emptied() {
    const { m, g } = this, b = m.body, brew = BREWS.get(m.held ?? '');
    m.held = null;
    if (!brew) return;
    const [red, green, blue] = EFFECT[brew.effect].color;
    m.dose(brew.dose, 1, null);
    g.fx.sparkle(b.x, b.y + 1.5, b.z, 8, [red * 1.6, green * 1.6, blue * 1.6]);
  }
  protected override after(foe: Being): number {
    const { m } = this, f = foe.body, near = this.clearly && this.dist(foe) <= THROWS;
    m.watch(f.x, f.y + f.h * 0.8, f.z);
    if (!this.busy) { this.busy = true; m.cooldown = Math.max(m.cooldown, EVERY - LIFTS); } // the first one takes her three seconds as well
    if (near && !m.cooldown && !m.strike) { if (!this.sips) m.begin(22); if (!this.sips || this.sips > LIFTS) m.cooldown = EVERY; } // whoever drinks misses a throw
    if (near || m.strike > 0) { m.halt(); m.face(f.x, f.z, 0.3); return 0; }
    this.follow(f.x, f.y, f.z);
    return m.spec.run;
  }
  /** Slowness for those far away, poison for the healthy, now and then weakness for those close by, and harm for all others. */
  private pick(foe: Being, far: number): EffectKey {
    const dead = isMob(foe) && foe.spec.undead;
    if (far >= 8 && !foe.has('slow')) return 'slow';
    if ((isMob(foe) ? foe.hp : foe.health) >= 8 && !foe.has('venom') && !dead) return 'venom';
    if (far <= 3 && !foe.has('weak') && this.g.rng.chance(0.25)) return 'weak';
    return dead ? 'mend' : 'harm'; // what heals others harms the dead
  }
  override land() {
    const { m, g } = this, { foe } = m, b = m.body, r = g.rng;
    if (!foe) return;
    // a little too high and never quite where she means it to go
    const f = foe.body, dx = f.x + f.vx - b.x, dz = f.z + f.vz - b.z, far = Math.hypot(dx, dz), dy = (isMob(foe) ? f.y + f.h * 0.85 : foe.eyeY) - 1.1 - b.y + far * 0.2, l = Math.hypot(dx, dy, dz) || 1, go = (d: number) => (d / l + (r.next() - r.next()) * 0.138) * 0.75;
    g.things.shoot({ kind: 'flask', damage: 0, item: `flask_${this.pick(foe, far)}`, x: b.x + Math.sin(m.yaw) * 0.4, y: b.y + 1.52, z: b.z + Math.cos(m.yaw) * 0.4, vx: go(dx), vy: go(dy), vz: go(dz), by: m, keep: false });
    g.audio.play('throw', b.x, b.y + 1.6, b.z, 1);
  }
  override ward(harm: number, _by: Being | null, kind?: Harm) { return kind === 'magic' ? harm * 0.15 : harm; }
}

// ------------------------------------------------------------------ a tall stranger

/** Minds its own business until somebody looks it in the face. */
class Lankin extends Wit {
  /** For how long somebody has been staring, and how long it still bears that. */
  private stared = 0;
  private from: Person | null = null;
  private wait = 0;
  override live(): number {
    const { m, g } = this, b = m.body, r = g.rng;
    if (this.wait) this.wait--;
    if ((b.wet > 0.05 || m.drenched) && g.tick % 10 === 0) { m.hurt(1, null, null, 0); this.blink(null); }
    if (g.tick % 12 === 0) g.fx.sparkle(b.x + r.range(-0.4, 0.4), b.y + r.range(0.3, 2.6), b.z + r.range(-0.4, 0.4), 1, [0.5, 0.2, 1.1]);
    if (m.foe && (!m.anger || !this.fair(m.foe))) m.appease();
    const staring = g.tick % 2 ? null : g.people.find((p) => this.fair(p) && this.gazed(p)) ?? null;
    if (g.tick % 2 === 0) { if (staring) { this.stared += 2; this.from = staring; } else this.stared = 0; }
    const { foe } = m;
    if (!foe) {
      if (this.stared > 5 && this.from) { m.foe = this.from; m.anger = 900; m.say('alert'); return 0; }
      if (this.beat) { const mite = g.mobs.list.find((q) => q.kind === 'glimmermite' && !q.dead && m.near(q.body) < 24); if (mite) { m.foe = mite; m.anger = 400; } }
      if (g.dim < 3 && (b.y > 60 || g.world.terrain?.flat) && !realmOf(b.x) && r.chance(0.004)) this.blink(null); // it does not like the day
      return this.idle();
    }
    const d = this.dist(foe), f = foe.body;
    if (this.stared > 0 && this.from === foe && d < 14 && d > 2.4) { m.halt(); m.watch(f.x, f.y + 1.6, f.z); m.face(f.x, f.z, 0.4); return 0; } // stares back
    if (d > 12 && !this.wait && r.chance(0.06)) this.blink(foe);
    return this.charge(foe, { ticks: 10, wait: 18 });
  }
  /** Does somebody look it in the face? */
  private gazed(p: Person): boolean {
    const { m } = this, b = m.body, dx = b.x - p.body.x, dy = b.y + b.h * 0.92 - p.eyeY, dz = b.z - p.body.z, d = Math.hypot(dx, dy, dz) || 1, [x, y, z] = p.gaze;
    return d < 56 && (dx * x + dy * y + dz * z) / d > 1 - 0.022 / Math.max(1, d) - 0.0004 && this.sees(p);
  }
  /** Is gone, and somewhere else: close to somebody, or just anywhere. */
  blink(to: Being | null): boolean {
    const { m, g } = this, b = m.body, c = to?.body ?? b, reach = to ? 5 : 16;
    if (this.wait) return false;
    let place = this.spot(c, reach, to ? 2 : 0);
    if (m.drenched && !to) for (let i = 0; i < 12 && (!place || g.skies.roof(Math.floor(place[0]), Math.floor(place[2])) < place[1]); i++) place = this.spot(c, reach, 0) ?? place; // it would rather have a roof over its head
    if (!place) return false;
    g.fx.sparkle(b.x, b.y + 1.4, b.z, 16, [0.5, 0.2, 1.3]);
    g.audio.play('blink', b.x, b.y + 1.5, b.z, 0.8);
    b.put(...place);
    m.halt();
    this.wait = 14;
    g.fx.sparkle(b.x, b.y + 1.4, b.z, 16, [0.5, 0.2, 1.3]);
    return true;
  }
  override dodges(a: Shot): boolean { if (a.kind === 'flask') return false; this.wait = 0; return this.blink(null) || this.blink(null) || this.blink(null); }
  override land() { const { foe } = this.m; if (foe) this.bite(foe, 7); }
  override struck(by: Being): boolean { const { m, g } = this; if (this.fair(by)) { m.foe = by; m.anger = 900; } if (g.rng.chance(0.3)) this.blink(null); return true; }
}

export const NIGHT_WITS = {
  skeleton: Bones, rimebones: Bones, mirebones: Bones, dustbones: Bones, sootbones: Soot, zombie: Rotten, mummy: Rotten, moonstruck: Rotten, draugr: Frozen, tidewalker: Tide,
  spider: Spider, cave_spider: Spider, silverfish: Crawler, glimmermite: Crawler, nightkite: Kite, slime: Jelly, magma_slime: Jelly, brimstone: Brimstone, witch: Witch, lankin: Lankin,
};
