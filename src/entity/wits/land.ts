import { angleDelta, clamp } from '../../core/math.ts';
import type { Stack } from '../../game/inventory.ts';
import { holds } from '../../game/items.ts';
import { clear, free, moveBy, sense, travel } from '../../game/physics.ts';
import type { Harm, Person, Stage, Steer } from '../../game/stage.ts';
import * as B from '../../world/blocks.ts';
import type { Deed, Mob } from '../mobs.ts';
import { standable } from '../path.ts';
import { SPECIES, type MobKey } from '../species.ts';
import { Flyer, Swimmer, Wit, isMob, type Being } from '../wit.ts';

type Spot = [number, number, number];
export const about = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const FISH = new Set(['raw_trout', 'raw_char']);

// ------------------------------------------------------------------ those that can be won over with a titbit

/** What somebody may do with one of them. */
export const wooed = (m: Mob, key: string, who: Person): Deed | null => {
  const bait = !!m.spec.bait?.[0].includes(key), eats = bait || m.spec.likes.includes(key);
  if (m.grow) return eats ? 'feed' : m.belongs(who) ? 'sit' : null;
  if (m.owner === null) return bait ? 'tame' : null;
  if (eats && m.hp < m.full - 0.01) return 'heal';
  if (m.spec.likes.includes(key) && !m.love && !m.rest) return 'feed';
  return m.belongs(who) ? 'sit' : null;
};
/** It takes what it is offered. Returns true when that has settled the matter. */
export const woo = (m: Mob, g: Stage): boolean => {
  const b = m.body, won = g.rng.chance(m.spec.bait![1]);
  g.audio.play('eat', b.x, b.y + b.h, b.z, 0.5);
  if (!won) g.fx.smoke(b.x, b.y + b.h, b.z, 5);
  return won;
};

/** Creeps up to small animals and pounces on them. */
abstract class Feline extends Wit {
  protected abstract eats(q: Mob): boolean;
  /** Ticks until it is hungry again. */
  private fed = this.g.rng.int(400, 3000);
  /** Goes after its dinner; -1 when it has none in mind. */
  protected hunt(): number {
    const { m, g } = this, b = m.body, { foe } = m;
    if (foe && (foe.dead || !m.anger || this.dist(foe) > 24)) { m.appease(); this.fed = 1200; return -1; }
    if (!foe) {
      if (this.fed > 0) { this.fed--; return -1; }
      if (!this.beat) return -1;
      const prey = g.mobs.list.find((q) => !q.dead && this.eats(q) && this.dist(q) < 15 && this.sees(q));
      if (!prey) { this.fed = 160; return -1; }
      m.foe = prey; m.anger = 500; m.halt();
      return 0;
    }
    const f = foe.body, flat = about(f, b) || 1, level = Math.abs(f.y - b.y) < 1.7;
    m.watch(f.x, f.y + f.h * 0.5, f.z);
    if (flat < 1.1 && level && !m.strike && !m.cooldown) { m.begin(9); m.cooldown = 16; }
    if (!b.onGround) return 0;
    if (flat > 1.4 && flat < 4.4 && level && !m.cooldown) { // and there it goes
      m.halt(); m.begin(11); m.cooldown = 26; m.yaw = Math.atan2(f.x - b.x, f.z - b.z);
      const k = 0.1 + flat * 0.085; b.vx = ((f.x - b.x) / flat) * k; b.vz = ((f.z - b.z) / flat) * k; b.vy = 0.33;
      return 0;
    }
    if (flat < 4 && isMob(foe) && !foe.fear) foe.scare(b.x, b.z, 50);
    this.follow(f.x, f.y, f.z);
    return flat > 5 ? m.spec.walk * 0.7 : m.spec.run;
  }
  override land() { const { m } = this; if (m.foe) this.bite(m.foe, 4, { push: 0.2 }); }
  /** Hit and run is not its way. */
  override struck(by: Being): boolean { const { m } = this, b = by.body; m.appease(); m.scare(b.x, b.z, 110); return true; }
}

/** What it leaves in front of its human in the morning. */
const PRESENTS: readonly (readonly [string, number])[] = [['hide', 10], ['feather', 10], ['twine', 10], ['rotten_meat', 10], ['raw_poultry', 10], ['raw_hare', 10], ['kite_membrane', 2]];
/** Where a cat likes to sit. */
const COSY = new Set<number>([B.CRATE, B.BARREL, B.BED, B.WORKBENCH, B.KILN, B.SMOKER, B.FORGE]);
/** Keeps its distance until somebody has a fish for it. After that it stays, but it still does as it likes. */
class Cat extends Feline {
  protected eats(q: Mob) { return q.kind === 'lopkin' || (q.kind === 'turtle' && q.grow > 0); }
  /** Ticks for which it sits somewhere because it likes the place, ticks until it looks for another one, where that is, and for how long it licks its paw. */
  private lounge = 0;
  private wish = this.g.rng.int(200, 900);
  private goal: Spot | null = null;
  private lick = 0;
  override get lolls() { return this.lounge > 0; }
  /** The last night its human slept through, as far as it knows; -2 = no idea yet. */
  private night = -2;
  override pulse() {
    const { m, g } = this;
    if (m.owner === null) return;
    const last = g.slept.get(m.owner) ?? -1, had = this.night;
    this.night = last;
    if (had === -2 || last === had) return;
    const who = m.master;
    if (who && g.clock < 400 && this.dist(who) < 24 && g.rng.chance(0.7)) this.present(who);
  }
  /** Something it caught in the night, for its human. */
  private present(who: Person) {
    const { m, g } = this, b = m.body, r = g.rng, f = who.body;
    let roll = r.next() * PRESENTS.reduce((k, p) => k + p[1], 0), key = 'hide';
    for (const [k, n] of PRESENTS) { roll -= n; if (roll <= 0) { key = k; break; } }
    m.sits = false; this.lounge = 0;
    if (this.dist(who) > 3) m.rejoin(who);
    const d = about(f, b) || 1;
    m.face(f.x, f.z, 9);
    g.things.drop(b.x, b.y + 0.4, b.z, { key, n: 1 }, [((f.x - b.x) / d) * 0.12, 0.16, ((f.z - b.z) / d) * 0.12]);
    m.say('alert');
    who.hear('Your cat has brought you something');
  }
  override live(): number {
    const { m, g } = this, b = m.body, r = g.rng, rope = g.tethers.of(m), who = m.master;
    if (m.fear) { this.lounge = 0; m.sits = false; return this.flee(); }
    m.graze += ((this.lick > 6 ? 1 : 0) - m.graze) * 0.2;
    if (this.lick) this.lick--;
    if (m.sits) {
      if (b.wet > 0.2 || (this.lounge && !--this.lounge)) m.sits = false;
      if (!this.lick && r.chance(1 / 400)) this.lick = r.int(50, 110);
      return this.stay();
    }
    this.lick = 0;
    if (m.owner === null) {
      const p = g.nearest(b);
      if (!rope && !m.grow && !p.dead && !p.creative && !p.sneaking && !holds(p, (k) => FISH.has(k)) && this.dist(p) < 7) { m.appease(); m.scare(p.body.x, p.body.z, 50); return m.spec.run; }
      const v = this.hunt();
      if (v >= 0) return v;
    }
    if (m.love) return m.live();
    if (who?.asleep && this.dist(who) < 14) { // curls up next to whoever sleeps
      if (this.dist(who) < 1.9 && b.onGround) { m.halt(); m.sits = true; this.lounge = 1200; return 0; }
      this.follow(who.body.x, who.body.y, who.body.z);
      return m.spec.walk * 1.5;
    }
    const v = this.heel(who);
    if (v >= 0) { this.goal = null; return v; }
    if (who && !rope && --this.wish <= 0) { this.wish = r.int(400, 1500); this.goal = this.cosy(); }
    if (this.goal) {
      const [x, y, z] = this.goal;
      if (about(b, { x, z }) < 0.5 && b.onGround && b.y > y - 0.6) { this.goal = null; m.halt(); m.sits = true; this.lounge = r.int(500, 1600); return 0; }
      if (this.wish < 200) this.goal = null; // cannot get there
      if (!m.walking && this.beat) m.go(x, y, z, 400);
      return m.spec.walk * 1.3;
    }
    return m.live();
  }
  /** The top of a crate or of something else that is warm or belongs to somebody. */
  private cosy(): Spot | null {
    const { m, g } = this, b = m.body, X = Math.floor(b.x), Y = Math.floor(b.y + 0.2), Z = Math.floor(b.z), all: Spot[] = [];
    for (let y = Y - 1; y <= Y + 1; y++) for (let z = Z - 7; z <= Z + 7; z++) for (let x = X - 7; x <= X + 7; x++) if (COSY.has(g.get(x, y, z) & 255) && !B.SOLID[g.get(x, y + 1, z) & 255]) all.push([x + 0.5, y + 1, z + 0.5]);
    return all.length ? all[g.rng.int(0, all.length - 1)]! : null;
  }
  override accepts(key: string, who: Person) { const what = wooed(this.m, key, who); return what && what !== 'sit' ? what : this.m.word(who); }
  override given(deed: Deed, _s: Stack | null, who: Person): boolean {
    const { m, g } = this;
    if (deed === 'pet') return false; // it stays wherever it has made itself comfortable
    if (deed === 'sit' && m.sits && this.lounge) { this.lounge = 0; m.waits = true; m.say('idle'); who.hear('The cat stays here'); return true; } // it was about to anyway
    this.lounge = 0;
    if (deed !== 'tame') return false;
    if (woo(m, g)) m.befriend(who); else who.hear('The cat eats the fish, but it is still wary. Try another one');
    return true;
  }
  override won(who: Person): boolean { this.m.sits = true; this.m.say('idle'); who.hear('The cat is yours now, or you are its. A left click or a tap tells it to stay or to come along'); return true; }
  override save() { return this.lounge ? { lounge: this.lounge } : null; }
  override resume(s: Record<string, number>) { this.lounge = clamp(s.lounge ?? 0, 0, 3000); }
}
/** Shyer still, and nobody's cat. Fish makes it lose its fear, that is all. */
class Ocelot extends Feline {
  protected eats(q: Mob) { return q.kind === 'hen' || (q.kind === 'turtle' && q.grow > 0); }
  override live(): number {
    const { m, g } = this, b = m.body, p = g.nearest(b);
    if (m.fear) return this.flee();
    if (!m.laden && !m.grow && !g.tethers.of(m) && !p.dead && !p.creative && !p.sneaking && !holds(p, (k) => FISH.has(k)) && this.dist(p) < 9) { m.appease(); m.scare(p.body.x, p.body.z, 60); return m.spec.run; }
    const v = this.hunt();
    return v >= 0 ? v : m.live();
  }
  override accepts(key: string, who: Person): Deed | null { const { m } = this; return !FISH.has(key) ? m.word(who) : m.grow ? 'feed' : !m.laden ? 'tame' : m.hp < m.full - 0.01 ? 'heal' : !m.love && !m.rest ? 'feed' : m.word(who); }
  override given(deed: Deed, _s: Stack | null, who: Person): boolean {
    const { m, g } = this, b = m.body;
    if (deed !== 'tame') return false;
    m.laden = woo(m, g);
    if (m.laden) { m.fear = 0; for (let i = 0; i < 4; i++) g.fx.fond(b.x, b.y + b.h, b.z); m.say('idle'); }
    who.hear(m.laden ? 'The ocelot is no longer afraid of you. It belongs to nobody, though' : 'The ocelot snatches the fish and keeps its distance. Try another one');
    return true;
  }
}

// ------------------------------------------------------------------ bears

/** What they are like. Most are simply easy-going. */
type Mood = 'calm' | 'lazy' | 'playful' | 'cold' | 'cross';
const MOODS: readonly Mood[] = ['calm', 'calm', 'lazy', 'playful', 'calm', 'cold', 'lazy', 'playful', 'cross', 'calm'];
const ROLL = 26;
/** Sits, eats, lies on its back, turns somersaults and eats again. */
class Panda extends Wit {
  override at = 0.5;
  /** Ticks for which it still eats, lies on its back or tumbles, and until something else comes to its mind. */
  private meal = 0;
  private nap = 0;
  private roll = 0;
  private wait = this.g.rng.int(60, 500);
  private get mood(): Mood { return MOODS[Math.floor(this.m.seed * MOODS.length) % MOODS.length]!; }
  private rouse() { const { m } = this; this.meal = this.nap = this.roll = 0; m.sits = m.begs = false; m.held = null; m.graze = 0; m.swell = m.swellPrev = 0; }
  private dine(ticks: number) { const { m } = this; this.rouse(); m.halt(); this.meal = ticks; m.sits = true; m.held = 'reed'; }
  override live(): number {
    const { m, g } = this, b = m.body, r = g.rng, { foe } = m;
    if (foe && m.anger) {
      if (!this.fair(foe) || this.dist(foe) > 20) { m.appease(); return 0; }
      return this.charge(foe, { ticks: 14, wait: 26, reach: 0.8 });
    }
    if (m.fear) { if (this.meal || this.nap || this.roll) this.rouse(); return this.flee(); }
    if (this.roll) { // head over heels
      m.halt();
      m.swell = 1 - --this.roll / ROLL;
      if (!this.roll) m.swell = m.swellPrev = 0;
      m.lean = [Math.sin(m.yaw), Math.cos(m.yaw)];
      return 1.7;
    }
    if (this.meal || this.nap) {
      m.halt();
      if (b.wet > 0.4) { this.rouse(); return 0; }
      m.sits = true;
      m.graze += ((this.meal > 8 ? 1 : 0) - m.graze) * 0.2;
      if (this.meal && this.meal % 8 === 0) { g.audio.play('eat', b.x, b.y + 1, b.z, 0.12); if (r.chance(0.4)) g.fx.crumbs(b.x + Math.sin(m.yaw) * 0.6, b.y + 0.8, b.z + Math.cos(m.yaw) * 0.6, 'reed'); }
      if (this.meal ? !--this.meal : !--this.nap) this.rouse();
      return 0;
    }
    const young = m.grow > 0, { mood } = this;
    if (!m.strike && b.onGround && (young || mood === 'cold') && r.chance(young ? 1 / 1600 : 1 / 900)) { m.halt(); m.begin(18); return 0; }
    if (m.strike > 0) { m.halt(); return 0; }
    if (m.love || g.tethers.of(m) || g.people.some((p) => !p.dead && this.dist(p) < 9 && holds(p, (k) => k === 'reed'))) return m.live();
    if (--this.wait <= 0 && b.onGround && !m.walking) {
      this.wait = r.int(160, 700);
      const k = r.next();
      if (young || mood === 'playful' ? k < 0.6 : k < 0.06) { this.roll = ROLL; return 0; }
      if (mood === 'lazy' && k < 0.55) { this.nap = r.int(200, 600); m.halt(); m.sits = m.begs = true; return 0; }
      if (k < 0.85) { this.dine(r.int(110, 240)); return 0; }
    }
    return m.live();
  }
  override land() {
    const { m, g } = this, b = m.body, r = g.rng, { foe } = m;
    if (foe) { if (this.bite(foe, m.grow ? 2 : 6, { push: 0.5 }) && this.mood !== 'cross') m.appease(); return; }
    // a sneeze, and what a sneeze it is
    g.audio.play('sniff', b.x, b.y + b.h, b.z, 0.8);
    g.fx.smoke(b.x + Math.sin(m.yaw) * 0.8, b.y + b.h * 0.7, b.z + Math.cos(m.yaw) * 0.8, 3);
    if (r.chance(1 / 12)) g.things.drop(b.x, b.y + 0.5, b.z, { key: 'resin', n: 1 });
    for (const q of g.mobs.list) if (q.kind === m.kind && q !== m && !q.grow && !q.dead && q.body.onGround && this.dist(q) < 10) { const w = q.wit; q.body.vy = 0.4; q.halt(); if (w instanceof Panda) w.rouse(); }
  }
  override struck(by: Being): boolean {
    const { m } = this;
    this.rouse();
    if (m.grow || !this.fair(by)) return false;
    m.foe = by; m.anger = this.mood === 'cross' ? 500 : 120;
    return true;
  }
  override accepts(key: string): Deed | null { const { m } = this; return key !== 'reed' || m.foe ? null : m.hp < m.full - 0.01 ? 'heal' : m.grow || (!m.love && !m.rest) ? 'feed' : this.meal || m.held ? null : 'give'; }
  /** Whatever it gets, it sits down to eat it. */
  override given(deed: Deed): boolean { this.dine(120); return deed === 'give'; }
  override save() { return this.meal ? { meal: this.meal } : null; }
  override resume(s: Record<string, number>) { this.meal = clamp(s.meal ?? 0, 0, 400); }
}

/** Minds its own business, unless somebody comes close to its young or strikes it. Nobody does that twice. */
class IceBear extends Wit {
  override at = 0.5;
  /** Ticks for which it stands on its hind legs first and shows how big it is. */
  private warns = 0;
  private wait = this.g.rng.int(200, 900);
  override live(): number {
    const { m, g } = this, b = m.body, r = g.rng, young = m.grow > 0;
    if (m.foe && (!m.anger || !this.fair(m.foe) || this.dist(m.foe) > 26)) { m.appease(); m.sits = false; }
    if (!m.foe && !young && this.beat && g.mobs.list.some((q) => q.kind === m.kind && q.grow > 0 && !q.dead && this.dist(q) < 14)) {
      const p = g.people.find((q) => this.fair(q) && this.dist(q) < (q.sneaking ? 4 : 8) && this.sees(q));
      if (p) { m.foe = p; m.anger = 300; this.warns = 30; m.say('alert'); }
    }
    if (m.foe) {
      const f = m.foe.body;
      if (this.warns) { this.warns--; m.sits = this.warns > 0; m.halt(); m.face(f.x, f.z, 0.2); m.watch(f.x, f.y + 1.4, f.z); return 0; }
      return this.charge(m.foe, { ticks: 20, wait: 28, reach: 1.0 });
    }
    if (m.fear) { m.sits = false; return this.flee(); }
    if (this.warns) { m.halt(); if (!--this.warns) m.sits = false; return 0; }
    if (--this.wait <= 0 && !young && b.onGround) { this.wait = r.int(500, 1500); if (!m.walking && !g.tethers.of(m)) { this.warns = r.int(50, 90); m.sits = true; } }
    m.graze += ((this.wait > 300 && this.wait < 380 && !m.walking ? 1 : 0) - m.graze) * 0.15;
    if (!young && this.beat && r.chance(0.002)) { const fox = g.mobs.list.find((q) => q.kind === 'cindertail' && !q.dead && this.dist(q) < 14 && this.sees(q)); if (fox) { m.foe = fox; m.anger = 160; fox.scare(b.x, b.z, 100); } }
    return m.live();
  }
  override land() { const { m } = this; if (m.foe) this.bite(m.foe, m.grow ? 2 : 6, { push: 0.6, reach: 1.1 }); }
  override struck(by: Being): boolean {
    const { m, g } = this;
    if (!this.fair(by)) return false;
    for (const q of g.mobs.list) if (q.kind === m.kind && !q.grow && !q.dead && this.dist(q) < 18 && q !== by) { q.foe = by; q.anger = 500; q.sits = false; }
    this.warns = 0;
    return m.grow === 0;
  }
}

// ------------------------------------------------------------------ mountain folk on four legs

const FALL = 0.08;
/** One that can leap much farther than it walks. */
abstract class Leaper extends Wit {
  /** Ticks since it left the ground, 0 = it stands on its feet. */
  protected flown = 0;
  private off: Spot = [0, 0, 0];
  /** Jumps to a place, `over` metres higher than both ends. Returns false when something is in the way. */
  protected spring([x, y, z]: Spot, over = 0.6): boolean {
    // so that it comes down exactly there, with the last of so many ticks
    const { m, g } = this, b = m.body, h = y - b.y, top = Math.max(h, 0) + over, time = Math.ceil(Math.sqrt((2 * top) / FALL) + Math.sqrt((2 * (top - h)) / FALL)), vx = (x - b.x) / time, vz = (z - b.z) / time, up = (h - 0.02) / time + (FALL * (time + 1)) / 2;
    for (let t = 1; t < time; t++) if (!free(g.get, b.x + vx * t, b.y + up * t - (FALL * t * (t + 1)) / 2 + 0.03, b.z + vz * t, b.w * 0.9, b.h * 0.9)) return false;
    this.off = [vx, up, vz];
    m.halt();
    m.yaw = Math.atan2(vx, vz);
    this.flown = 1;
    return true;
  }
  /** On its way through the air. */
  protected fly(): boolean {
    const { m, g } = this, b = m.body;
    if (!this.flown) return false;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    sense(g.get, b, 0);
    if (this.flown === 1) [b.vx, b.vy, b.vz] = this.off;
    b.vy = Math.max(-1.6, b.vy - FALL);
    moveBy(g.get, b, b.vx, b.vy, b.vz);
    if (b.onGround || b.wet > 0.15 || ++this.flown > 90) { this.flown = 0; b.vx *= 0.1; b.vz *= 0.1; if (b.onGround) b.vy = -FALL; if (b.onGround && b.w > 0.7) g.audio.step(B.BLOCKS[g.get(Math.floor(b.x), Math.floor(b.y - 0.2), Math.floor(b.z)) & 255]!.sound, b.x, b.y, b.z, 0.4); }
    return true;
  }
}

/** Hard enough to break a horn on. */
const HARD = (id: number) => B.OPAQUE[id] === 1 && (B.BLOCKS[id]!.sound === 'stone' || B.BLOCKS[id]!.sound === 'wood' || B.BLOCKS[id]!.sound === 'metal');
/** Climbs where nobody else can, and charges at whoever stands around for too long. */
class Goat extends Leaper {
  /** One in fifty is louder than all the others, and has less patience. */
  private loud = this.g.rng.chance(0.02);
  private wait = this.pause();
  private hop = this.g.rng.int(300, 1200);
  /** Ticks for which it paws the ground, and the charge: which way, and how many ticks of it are left. */
  private paws = 0;
  private rush: { x: number; z: number; left: number; gone: number } | null = null;
  private pause() { const r = this.g.rng; return this.loud ? r.int(100, 300) : r.int(600, 4200); }
  private calm() { const { m } = this; this.paws = 0; this.rush = null; this.wait = this.pause(); m.appease(); }
  override move(): boolean { return this.fly(); }
  /** Somebody it could knock down: not one of its own, not far away, on the same level, and standing still. */
  private target(): Being | null {
    const { m, g } = this, b = m.body, still = (q: Being) => { const f = q.body, d = about(f, b); return d > 4 && d < 16 && Math.abs(f.y - b.y) < 1.2 && Math.hypot(f.x - f.px, f.z - f.pz) < 0.02 && this.fair(q) && clear(g.get, b.x, b.y + 0.6, b.z, f.x, f.y + 0.6, f.z); };
    return g.people.find(still) ?? g.mobs.list.find((q) => q.kind !== m.kind && !q.spec.flies && !q.rider && q.owner === null && still(q)) ?? null;
  }
  override live(): number {
    const { m, g } = this, b = m.body, r = g.rng, young = m.grow > 0;
    m.swell *= 0.8;
    if (this.rush) {
      const q = this.rush, X = Math.floor(b.x + q.x * (b.w / 2 + 0.45)), Z = Math.floor(b.z + q.z * (b.w / 2 + 0.45));
      m.anger = Math.max(m.anger, 4);
      m.halt();
      m.face(b.x + q.x, b.z + q.z, 0.6);
      const hit = [...g.people, ...g.mobs.list].find((p) => p !== m && !(isMob(p) && p.kind === m.kind) && this.fair(p) && about(p.body, b) < (b.w + p.body.w) / 2 + 0.55 && Math.abs(p.body.y - b.y) < 1.4 && (p.body.x - b.x) * q.x + (p.body.z - b.z) * q.z > 0);
      if (hit) { m.begin(10); this.bite(hit, young ? 1 : 2, { push: isMob(hit) ? 1.9 : 1.35, reach: 1.2 }); g.audio.play('butt', b.x, b.y + 0.8, b.z, 0.9); this.calm(); return 0; }
      const high = g.get(X, Math.floor(b.y + 0.7), Z) & 255, low = g.get(X, Math.floor(b.y + 0.1), Z) & 255, wall = B.SOLID[high] ? high : low;
      if (++q.gone > 3 && (b.hitSide || B.SOLID[wall])) { // that was not whom it meant
        m.begin(10);
        g.audio.play('butt', b.x, b.y + 0.8, b.z, 1);
        if (!young && HARD(wall) && m.dye < 1) { if (!m.sheared) m.sheared = true; else m.dye = 1; g.things.drop(b.x - q.x * 0.6, b.y + 0.8, b.z - q.z * 0.6, { key: 'goat_horn', n: 1 }); g.audio.play('snap', b.x, b.y + 0.8, b.z, 0.7); }
        this.calm();
        return 0;
      }
      if (!--q.left) { this.calm(); return 0; }
      if (q.left % 4 === 0) g.fx.dust(b.x, b.y, b.z, g.get(Math.floor(b.x), Math.floor(b.y - 0.5), Math.floor(b.z)) || B.DIRT, 2);
      m.lean = [q.x, q.z];
      return 8;
    }
    if (m.fear) { if (this.paws) this.calm(); return this.flee(); }
    if (this.paws) {
      const { foe } = m;
      if (!foe || !this.fair(foe) || about(foe.body, b) > 18) { this.calm(); return 0; }
      const f = foe.body, d = about(f, b) || 1;
      m.halt(); m.face(f.x, f.z, 0.3); m.watch(f.x, f.y + 0.8, f.z);
      if (--this.paws % 8 === 0) { g.audio.step('gravel', b.x, b.y, b.z, 0.4); g.fx.dust(b.x + Math.sin(m.yaw) * 0.4, b.y, b.z + Math.cos(m.yaw) * 0.4, g.get(Math.floor(b.x), Math.floor(b.y - 0.5), Math.floor(b.z)) || B.DIRT, 2); }
      if (!this.paws) this.rush = { x: (f.x - b.x) / d, z: (f.z - b.z) / d, left: Math.round((d + 5) / 0.4), gone: 0 };
      return 0;
    }
    if (g.tethers.of(m) || m.love) return m.live();
    if (this.wait) this.wait--;
    else if (this.beat && !m.rider) { const q = this.target(); if (q) { m.foe = q; m.anger = 200; this.paws = 30; m.halt(); this.bleat(); return 0; } this.wait = 40; }
    if (--this.hop <= 0 && b.onGround && !m.walking) {
      this.hop = r.int(500, 1200);
      const ways = Array.from({ length: 12 }, () => this.ledge()).filter((q) => q !== null).sort((p, q) => q[1] - p[1]);
      if (ways.some((q) => this.spring(q, r.range(0.5, 1.2)))) return 0;
    }
    return m.live();
  }
  /** Somewhere to jump to. */
  private ledge(): Spot | null {
    const { m, g } = this, b = m.body, r = g.rng, a = r.range(0, 6.28), d = r.range(2, 5), x = Math.floor(b.x + Math.sin(a) * d), z = Math.floor(b.z + Math.cos(a) * d);
    for (let y = Math.floor(b.y) + 5; y > b.y - 5; y--) if (B.SOLID[g.get(x, y - 1, z) & 255]) return standable(g.get, x, y, z, 0, 2) >= 0 && Math.abs(y - b.y) > 0.4 ? [x + 0.5, y, z + 0.5] : null;
    return null;
  }
  private bleat() { const { m, g } = this, b = m.body; if (this.loud) { m.swell = 1; g.audio.voice('goat', 'hurt', b.x, b.y + b.h, b.z, 0.8); } else m.say('alert'); }
  override struck(): boolean { if (this.paws || this.rush) this.calm(); return false; }
  override land() {}
  override save() { return this.loud ? { loud: 1 } : null; }
  override resume(s: Record<string, number>) { this.loud = !!s.loud; }
}

const CARPET = (key: string) => (key.startsWith('carpet_') ? B.DYES.findIndex((d) => `carpet_${d[0]}` === key) : -1);
/** Spits at whoever annoys it, carries things, and walks in single file behind others of its kind. */
export class Llama extends Wit {
  override at = 0.55;
  /** The one it walks behind, and the one that walks behind it. */
  ahead: Mob | null = null;
  behind: Mob | null = null;
  private stops = false;
  /** How many walk in front of it. */
  private get place(): number { let n = 0; for (let q: Mob | null = this.ahead; q && n < 12; n++) q = q.wit instanceof Llama ? q.wit.ahead : null; return n; }
  private part() { const { ahead } = this; if (ahead?.wit instanceof Llama && ahead.wit.behind === this.m) ahead.wit.behind = null; this.ahead = null; }
  /** Is it led by somebody, straight away or by way of others? */
  private get led(): boolean { let q: Mob | null = this.m; for (let n = 0; q && n < 12; n++) { const rope = this.g.tethers.of(q); if (rope) { const to = this.g.tethers.other(rope, q); return !!to && 'gaze' in to; } q = q.wit instanceof Llama ? q.wit.ahead : null; } return false; }
  override live(): number {
    const { m, g } = this;
    if (!m.foe && this.beat && !m.grow) { const wolf = g.mobs.list.find((q) => q.kind === 'wolf' && q.owner === null && !q.dead && this.dist(q) < 13 && this.sees(q)); if (wolf) { m.foe = wolf; m.anger = 200; } }
    const { foe } = m;
    if (foe) {
      const f = foe.body, d = this.dist(foe);
      if (!m.anger || !this.fair(foe) || d > 20) { m.appease(); return 0; }
      m.watch(f.x, f.y + f.h * 0.7, f.z);
      if (d > 10) { this.follow(f.x, f.y, f.z); return m.spec.run * 0.7; }
      m.halt(); m.face(f.x, f.z, 0.3);
      if (!m.cooldown && !m.strike && this.sees(foe)) { m.begin(18); m.cooldown = 40; }
      return 0;
    }
    if (m.fear) return this.flee();
    if (g.tethers.of(m) || m.sits) { this.part(); return m.live(); }
    // others follow the one that is led, one behind the other
    if (this.ahead && (this.ahead.dead || this.ahead.lost || !g.mobs.list.includes(this.ahead) || this.dist(this.ahead) > 26 || !this.led)) this.part();
    if (!this.ahead && this.beat && !m.grow && !m.sits) {
      const lead = g.mobs.list.find((q) => q !== m && q.wit instanceof Llama && !q.dead && !q.grow && !q.wit.behind && this.dist(q) < 9 && q.wit.led && q.wit.place < 9 && !q.wit.follows(m));
      if (lead) { this.ahead = lead; (lead.wit as Llama).behind = m; }
    }
    if (this.ahead) {
      const f = this.ahead.body, d = this.dist(this.ahead);
      if (d > (this.stops ? 3.2 : 2.3)) { this.stops = false; if (!m.walking || (g.tick + m.id) % 8 === 0) m.go(f.x, f.y, f.z, 300); return clamp(1.4 + (d - 2) * 1.1, 1.4, m.spec.run * 1.15); }
      this.stops = true;
      m.halt();
      return 0;
    }
    return m.live();
  }
  /** Does it already walk behind that one, however far back? */
  private follows(q: Mob): boolean { let at: Mob | null = this.ahead; for (let n = 0; at && n < 12; n++) { if (at === q) return true; at = at.wit instanceof Llama ? at.wit.ahead : null; } return false; }
  override land() {
    const { m, g } = this, { foe } = m, b = m.body;
    if (!foe) return;
    this.hurl({ kind: 'spit', damage: 1, push: 0.1 }, foe, 1.4, { up: 0.88, out: 0.7, spread: 0.02 });
    g.audio.play('spat', b.x, b.y + b.h, b.z, 0.7);
    if (!isMob(foe) || foe.kind !== 'wolf') m.appease(); // once is enough
  }
  override struck(by: Being): boolean { const { m } = this; if (m.grow || !this.fair(by)) return false; m.foe = by; m.anger = 100; return true; }
  override fell() { this.part(); if (this.behind?.wit instanceof Llama) this.behind.wit.ahead = null; }
  override accepts(key: string, who: Person): Deed | null | undefined {
    const { m } = this, k = CARPET(key);
    if (m.kind !== 'llama' || m.grow || m.owner === null || m.rider) return undefined;
    if (k >= 0) return m.dye === k + 1 ? null : 'dye';
    return key === 'shears' && !m.packs && m.dye ? 'strip' : who.sneaking && !key && !m.packs && m.dye ? 'strip' : undefined;
  }
  override given(deed: Deed, s: Stack | null): boolean {
    const { m, g } = this, b = m.body, old = m.dye;
    if (deed !== 'dye' && (deed !== 'strip' || m.packs)) return false;
    m.dye = deed === 'dye' ? CARPET(s!.key) + 1 : 0;
    if (old) g.things.drop(b.x, b.y + b.h * 0.8, b.z, { key: `carpet_${B.DYES[old - 1]![0]}`, n: 1 });
    g.audio.play('equip', b.x, b.y + b.h, b.z, 0.7);
    return true;
  }
  override won(who: Person): boolean { this.m.say('idle'); who.hear('The llama trusts you now. It carries a crate and wears a carpet, and others follow when you lead it on a rope'); return true; }
}

// ------------------------------------------------------------------ beasts of the dry lands

/** Kneels down to rest, takes high steps, and covers a dozen metres in a single bound. */
class Camel extends Wit {
  override step = 1.55;
  /** Ticks until it lies down or gets up, and until it can bound again. That one is counted where its rider is. */
  private wait = this.g.rng.int(400, 2400);
  private again = 0;
  override pulse() {
    const { m, g } = this, b = m.body, s = m.rider?.steer;
    if (m.sits && s && (Math.abs(s.forward) > 0.1 || Math.abs(s.strafe) > 0.1 || s.leap)) this.rise();
    if (m.rider && !m.strike && Math.hypot(b.x - b.px, b.z - b.pz) > 0.5) { m.begin(16); g.audio.play('gust', b.x, b.y + 1, b.z, 0.3); }
  }
  private rise() { const { m, g } = this, b = m.body; m.sits = false; this.wait = g.rng.int(1200, 4000); g.audio.step('sand', b.x, b.y, b.z, 0.5); }
  override live(): number {
    const { m, g } = this, r = g.rng;
    if (m.sits) { m.halt(); if (m.fear || m.love || g.tethers.of(m) || --this.wait <= 0) this.rise(); return 0; }
    if (!m.fear && !m.love && !g.tethers.of(m) && m.body.onGround && !m.walking && --this.wait <= 0) { m.halt(); m.sits = true; this.wait = r.int(700, 2400); return 0; }
    return m.live();
  }
  /** It has to get up first. */
  override drive(_s: Steer | null): boolean {
    const { m, g } = this;
    if (this.again) this.again--;
    if (!m.sits) return false;
    travel(g.get, m.body, { wx: 0, wz: 0, speed: 0, air: 0, jump: false, sneak: false, step: 0 });
    return true;
  }
  override bound(force: number): boolean {
    const { m, g } = this, b = m.body, k = 0.35 + 0.65 * force;
    if (this.again) return true;
    this.again = 55;
    b.vx += Math.sin(m.yaw) * 2 * k; b.vz += Math.cos(m.yaw) * 2 * k; b.vy = 0.6 * k;
    g.audio.step('sand', b.x, b.y, b.z, 0.7);
    return true;
  }
  override struck(): boolean { return false; }
  override land() {}
}

/** Curls up in its armour when it smells danger, and leaves a plate of that behind now and then. */
class Armadillo extends Wit {
  /** Ticks for which it stays curled up, and until it sheds a plate. */
  private curl = 0;
  private shed = this.g.rng.int(6000, 12000);
  /** The dead, and people in a hurry. */
  private get threat(): boolean {
    const { m, g } = this;
    return g.mobs.list.some((q) => q.spec.undead && !q.dead && !q.rider && m.near(q.body) < 7) || g.people.some((p) => !p.dead && !p.creative && !p.sneaking && m.near(p.body) < 7 && (p.sprinting || (!!p.steer && Math.hypot(p.body.x - p.body.px, p.body.z - p.body.pz) > 0.1)));
  }
  override pulse() {
    const { m, g } = this, b = m.body;
    if (m.grow || --this.shed > 0) return;
    this.shed = g.rng.int(6000, 12000);
    g.things.drop(b.x, b.y + 0.3, b.z, { key: 'plate', n: 1 }, [0, 0.12, 0]);
    g.audio.play('curl', b.x, b.y + 0.3, b.z, 0.4);
  }
  private roll(ticks: number) { const { m, g } = this, b = m.body; this.curl = Math.max(this.curl, ticks); if (!m.sits) { m.sits = true; m.halt(); g.audio.play('curl', b.x, b.y + 0.3, b.z, 0.6); } }
  override live(): number {
    const { m, g } = this, b = m.body;
    if (this.beat && b.wet < 0.2 && this.threat) this.roll(60);
    if (!m.sits) return m.live();
    m.halt(); m.fear = 0;
    if (b.wet > 0.2) this.curl = 0;
    if (--this.curl <= 0) { m.sits = false; g.audio.play('curl', b.x, b.y + 0.3, b.z, 0.4); }
    return 0;
  }
  override ward(harm: number, by: Being | null) { return this.m.sits && by ? Math.max(0.5, (harm - 1) / 2) : harm; }
  override struck(): boolean { const { m } = this; if (m.body.wet < 0.2) { this.roll(80); m.begin(8); } return true; }
  override land() {}
  override save() { return { shed: this.shed }; }
  override resume(s: Record<string, number>) { this.shed = clamp(s.shed ?? this.shed, 1, 12000); if (this.m.sits) this.curl = 60; }
}

// ------------------------------------------------------------------ a wandering meadow

/** What the ground still holds, and how often it comes to light. */
const FINDS: readonly (readonly [string, number])[] = [['seeds', 22], ['berries', 12], ['fern', 9], ['mushroom', 9], ['moss', 9], ['reed', 6], ['apple', 5], ['bone', 5], ['flint', 5], ['penny', 2], ...B.FLOWERS.map((_, i) => [`flower_${i}`, 5] as const)];
const EARTH = new Set<number>([B.TURF, B.DIRT, B.LITTER, B.MOSS, B.SNOWTURF, B.TILLED, B.PATH]);
/** Follows its nose, digs, and gives away what it finds. The ground stays as it is. */
class Mossback extends Wit {
  /** Ticks until it catches a scent, for which it has its nose in the wind, and for which it digs; and where. */
  private wait = this.g.rng.int(300, 3000);
  private sniff = 0;
  private dig = 0;
  private goal: Spot | null = null;
  override live(): number {
    const { m, g } = this, b = m.body;
    if (m.fear) { this.sniff = this.dig = 0; this.goal = null; m.begs = false; m.graze *= 0.8; return this.flee(); }
    m.begs = this.sniff > 0;
    m.graze += ((this.dig > 8 ? 1 : 0) - m.graze) * 0.12;
    if (this.dig) {
      m.halt();
      const x = b.x + Math.sin(m.yaw) * 1.3, z = b.z + Math.cos(m.yaw) * 1.3, under = g.get(Math.floor(x), Math.floor(b.y - 0.4), Math.floor(z)) || B.DIRT;
      if (--this.dig % 14 === 0 && this.dig > 14) { m.begin(12); g.audio.dig('dirt', x, b.y, z); g.fx.dust(x, b.y, z, under, 6); }
      if (this.dig === 6) this.find(x, z);
      return 0;
    }
    if (this.sniff) {
      m.halt();
      if (this.sniff % 25 === 0) g.audio.play('sniff', b.x, b.y + b.h, b.z, 0.5);
      if (!--this.sniff) { const at = this.spot(b, 13, 5); this.goal = at && EARTH.has(g.get(Math.floor(at[0]), Math.floor(at[1]) - 1, Math.floor(at[2])) & 255) ? at : null; if (!this.goal) this.wait = 60; else this.wait = 600; }
      return 0;
    }
    if (g.tethers.of(m) || m.love || g.people.some((p) => !p.dead && this.dist(p) < 9 && holds(p, (k) => m.fancies(k)))) return m.live();
    if (this.goal) {
      const [x, y, z] = this.goal;
      if (about(b, { x, z }) < 1.6) { this.goal = null; this.dig = 130; return 0; }
      if (--this.wait <= 0) this.goal = null; // lost it
      if (!m.walking && this.beat) m.go(x, y, z, 400);
      return m.spec.walk * 1.3;
    }
    if (!m.grow && b.onGround && --this.wait <= 0) { this.sniff = 75; return 0; }
    return m.live();
  }
  private find(x: number, z: number) {
    const { m, g } = this, b = m.body;
    let roll = g.rng.next() * FINDS.reduce((k, p) => k + p[1], 0), key = 'seeds';
    for (const [k, n] of FINDS) { roll -= n; if (roll <= 0) { key = k; break; } }
    g.things.drop(x, b.y + 0.3, z, { key, n: 1 }, [0, 0.16, 0]);
    m.say('idle');
    this.wait = g.rng.int(3600, 9600);
  }
  override land() {}
  override save() { return { wait: Math.max(1, this.wait) }; }
  override resume(s: Record<string, number>) { this.wait = clamp(s.wait ?? this.wait, 1, 12000); }
}

// ------------------------------------------------------------------ wings

/** Chatters, dances to music, repeats what it hears, and rides on the shoulder of its human. */
class Parrot extends Flyer {
  protected override agile = 0.16;
  protected override turns = 0.28;
  protected override ease = 0.25;
  /** Ticks for which it stays where it sits, and until it has something to say. */
  private rest = this.g.rng.int(40, 300);
  private chat = this.g.rng.int(200, 900);
  private peck = 0;
  /** Has just been let down, and wants to stretch its wings first. */
  private off = 0;
  /** Is on its way to another perch, perhaps by way of a place above it, or to a shoulder. */
  private away = false;
  private via: Spot | null = null;
  private lands = false;
  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng, who = m.master;
    if (this.off) this.off--;
    if (--this.chat <= 0) { this.chat = r.int(300, 1100); this.speak(); }
    if (m.borne) { this.ride(m.borne); return; }
    const tune = g.song, sings = g.tick - tune.at < 60 && m.near(tune) < 16;
    m.begs = sings && b.onGround;
    if (m.fear && this.rest) { this.rest = 0; m.sits = false; }
    if (sings && b.onGround) this.rest = Math.max(this.rest, 20);
    m.swell *= 0.8;
    m.graze += ((this.peck > 5 ? 1 : 0) - m.graze) * 0.3;
    if (this.peck) this.peck--;
    if (this.led()) return;
    if (m.sits && !b.onGround) { this.stand(); return; }
    const far = who && !who.dead ? this.dist(who) : 0;
    if (who && far > 14 && !m.sits && who.body.onGround && m.rejoin(who)) { this.rest = 60; return; }
    if (who && far > 1.6 && !m.sits && !m.fear && !who.dead && !this.airway.shut(g.tick) && m.apart(who)) { // they are in another room
      const f = who.body;
      this.goal = this.via = null; this.lands = false; this.away = true; this.rest = 0;
      this.wend(f.x, f.y + f.h * 0.85, f.z, m.spec.run * (far > 9 ? 1 : 0.75));
      return;
    }
    if (b.onGround && (m.sits || this.rest > 0)) { // on its perch
      if (this.rest > 0) this.rest--;
      this.stand();
      if (who && !m.sits && !who.dead) { if (far < 2.3 && this.welcome(who) && !m.apart(who)) { this.hopOn(who); return; } if (far > 6) this.rest = 0; }
      if (m.look <= 0 && r.chance(0.04)) { const p = g.nearest(b); if (this.dist(p) < 8 && r.chance(0.5)) m.watch(p.body.x, p.eyeY, p.body.z, r.int(20, 60)); else m.watch(b.x + r.range(-5, 5), b.y + r.range(-1, 2), b.z + r.range(-5, 5), r.int(15, 50)); }
      if (!this.peck && r.chance(0.006)) this.peck = r.int(20, 50);
      return;
    }
    const pace = m.fear || far > 9 ? m.spec.run : m.spec.run * 0.75;
    if (this.lands && who) { if (!this.welcome(who) || far > 12) this.lands = false; else { const f = who.body; if (far < 1.7 && !m.apart(who)) this.hopOn(who); else this.wend(f.x, f.y + f.h * 0.85, f.z, pace); return; } }
    if (this.via) { const [x, y, z] = this.via; if (--this.bored < 0 || this.steer(x, y, z, pace) < 0.7) this.via = null; return; }
    if (this.toGoal(pace)) return;
    if (this.away && this.settles()) { if (b.onGround) { this.away = false; this.rest = r.int(120, 700); } return; } // it is there
    this.away = true;
    if (who && !m.fear && far < 9 && r.chance(0.6) && this.welcome(who)) { this.lands = true; return; }
    const c = who && far > 5 && !who.dead ? who.body : b;
    this.goal = m.fear ? this.above(b.x, b.y, b.z, 12, 4, 9) : this.twig(c, c === b ? 11 : 3);
    this.bored = 160;
    if (!this.goal) this.goal = this.dream(b.x, b.y - 1, b.z, 6, 3);
    if (!this.goal) this.stand();
  }
  /** Does somebody let it sit on their shoulder, and is there room? */
  private welcome(who: Person) { return !this.off && !this.m.fear && !this.m.sits && !who.dead && !who.sneaking && !who.flying && !who.steer && !who.asleep && who.body.wet < 0.3 && !this.g.mobs.list.some((q) => q !== this.m && q.borne === who); }
  /** Lets itself down when there is something below its feet. */
  private settles(): boolean { const { m, g } = this, b = m.body, x = Math.floor(b.x), z = Math.floor(b.z); if (!m.fear) for (let y = Math.floor(b.y - 0.02); y > b.y - 1.7; y--) if (B.SOLID[g.get(x, y, z) & 255]) { this.stand(); return true; } return false; }
  private stand() { const { m, g } = this; travel(g.get, m.body, { wx: 0, wz: 0, speed: 0, air: 0, jump: m.body.wet > 0.1, sneak: false, step: 0, drift: true }); }
  /** A place to sit on: the top of a tree rather than the ground. */
  private twig(c: { x: number; y: number; z: number }, reach: number): Spot | null {
    const { m, g } = this, b = m.body, r = g.rng;
    let best: Spot | null = null, score = -Infinity;
    this.via = null;
    for (let i = 0; i < 12; i++) {
      const x = Math.floor(c.x + r.range(-reach, reach)), z = Math.floor(c.z + r.range(-reach, reach));
      for (let y = Math.floor(c.y) + 9; y > c.y - 9; y--) {
        const id = g.get(x, y - 1, z) & 255;
        if (B.KIND[id] === 4) break;
        if (!B.SOLID[id]) continue;
        const k = (B.IS_LEAF[id] ? 4 : B.FENCES.has(id) ? 3 : 0) + (reach < 5 ? -Math.abs(y - c.y) : 0) + r.next() * 3, high = B.FENCES.has(id) ? 0.5 : 0;
        if (k <= score || !this.open(x + 0.5, y + high + 0.3, z + 0.5)) break;
        const X = x + 0.5, Z = z + 0.5, mid = b.y + b.h / 2, up = Math.max(mid, y + high) + 2, straight = clear(g.get, b.x, mid, b.z, X, y + high + 0.5, Z);
        if (!straight && !(clear(g.get, b.x, mid, b.z, b.x, up, b.z) && clear(g.get, b.x, up, b.z, X, y + high + 0.5, Z))) break;
        score = k; best = [X, y + high + b.h / 2 + 0.05, Z]; this.via = straight ? null : [b.x, up, b.z];
        break;
      }
    }
    return best;
  }
  private hopOn(who: Person) { const { m } = this; m.borne = who; m.aim = who; m.laden = true; this.goal = this.via = null; this.lands = m.begs = false; }
  private hopOff() { const { m } = this, b = m.body; m.borne = null; m.aim = null; m.laden = false; this.off = 100; this.rest = 0; b.vy = 0.2; }
  /** On the left shoulder, where it goes wherever that goes. */
  private ride(who: Person) {
    const { m, g } = this, b = m.body, f = who.body, [gx, , gz] = who.gaze, l = Math.hypot(gx, gz) || 1, x = gx / l, z = gz / l;
    if (who.dead || who.sneaking || who.asleep || who.flying || f.wet > 0.8 || f.y - f.py < -0.6 || !g.people.includes(who) || m.sits || m.fear) { this.hopOff(); return; }
    b.x = f.x + z * 0.3; b.y = f.y + f.h * 0.79; b.z = f.z - x * 0.3;
    if (Math.hypot(b.x - b.px, b.y - b.py, b.z - b.pz) > 4) { b.px = b.x; b.py = b.y; b.pz = b.z; }
    b.vx = b.vy = b.vz = 0; b.onGround = true;
    m.yaw += angleDelta(m.yaw, Math.atan2(x, z));
    m.swell *= 0.8;
  }
  /** Its own words, or somebody else's. */
  private speak() {
    const { m, g } = this, b = m.body, other = g.mobs.list.find((q) => q.spec.hostile && !q.dead && !q.spec.quiet && this.dist(q) < 20);
    m.swell = 1;
    if (other && g.rng.chance(0.7)) g.audio.voice(other.tongue, 'idle', b.x, b.y + b.h, b.z, 1.8); else m.say('idle');
  }
  override struck(by: Being): boolean { const { m } = this; if (m.borne) this.hopOff(); m.sits = false; m.scare(by.body.x, by.body.z, 100); this.rest = 0; this.goal = null; return true; }
  override accepts(key: string, who: Person) { return wooed(this.m, key, who); }
  override given(deed: Deed, _s: Stack | null, who: Person): boolean {
    const { m, g } = this;
    if (deed === 'sit' && m.borne) { this.hopOff(); return true; }
    if (deed !== 'tame') return false;
    if (woo(m, g)) m.befriend(who); else who.hear('The parrot likes the seeds, but not yet you. Try a few more');
    this.rest = Math.max(this.rest, 60);
    return true;
  }
  override won(who: Person): boolean { this.m.say('idle'); who.hear('The parrot is yours now. It sits on your shoulder when you come close, and gets off when you crouch'); return true; }
}

/** Hangs from the ceiling with its head down, and flutters about as if it had lost something. */
class Bat extends Flyer {
  protected override agile = 0.2;
  protected override turns = 0.35;
  protected override ease = 0.5;
  private home: Spot = [this.m.body.x, this.m.body.y, this.m.body.z];
  /** Ticks it still tries to get hold of the ceiling. */
  private climbs = 0;
  /** Has chosen a place to hang from. */
  private roost = false;
  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng, Y = Math.floor(b.y + b.h + (m.sits ? 0.06 : 0.6)), roof = g.get(Math.floor(b.x), Y, Math.floor(b.z)) & 255;
    if (m.sits) {
      b.vx = b.vy = b.vz = 0; b.onGround = false;
      const p = this.beat ? g.people.find((q) => !q.dead && this.dist(q) < (q.sneaking ? 2 : 4.5)) : undefined;
      if (p) m.scare(p.body.x, p.body.z, 140);
      if (!B.OPAQUE[roof] || m.fear || r.chance(1 / 2400)) { m.sits = this.roost = false; b.vy = -0.15; m.say('alert'); g.audio.play('flap', b.x, b.y, b.z, 0.3); this.bored = 0; }
      return;
    }
    if (this.climbs || (B.OPAQUE[roof] && !m.fear && r.chance(this.roost ? 0.5 : 1 / 60))) {
      const gap = Y - b.y - b.h;
      this.climbs = this.climbs ? this.climbs - 1 : 24;
      if (!B.OPAQUE[roof] || m.fear) this.climbs = 0;
      else if (gap < 0.02) { this.climbs = 0; m.sits = true; b.vx = b.vy = b.vz = 0; return; }
      else { b.vx *= 0.6; b.vz *= 0.6; b.vy = Math.min(0.09, gap); moveBy(g.get, b, b.vx, b.vy, b.vz); return; }
    }
    if (g.tick % 9 === 0) g.audio.play('flap', b.x, b.y, b.z, 0.08);
    if (this.led()) return;
    if (this.toGoal(m.spec.walk * (m.fear ? 1.5 : 1)) && (this.roost || !r.chance(0.04))) return;
    const [x, y, z] = this.home, lost = Math.hypot(b.x - x, b.y - y, b.z - z) > 18;
    this.goal = this.dream(lost ? x : b.x, (lost ? y : b.y) + 0.6, lost ? z : b.z, lost ? 9 : 6, 3);
    this.roost = r.chance(0.3);
    if (this.goal && this.roost) for (let k = 1, [X, Y0, Z] = this.goal; k < 7; k++) if (B.OPAQUE[g.get(Math.floor(X), Math.floor(Y0) + k, Math.floor(Z)) & 255]) { this.goal = [X, Math.floor(Y0) + k - b.h / 2 - 0.3, Z]; break; } // up to the ceiling
    this.bored = this.roost ? 90 : r.int(20, 50);
    if (!this.goal) this.hover();
  }
  override struck(by: Being): boolean { const { m } = this; m.sits = false; m.scare(by.body.x, by.body.z, 80); return true; }
}

// ------------------------------------------------------------------ meadow and marsh

/** A shagbrow with mushrooms on its back. Shorn, it is a shagbrow again. */
class Sporebrow extends Wit {
  override accepts(key: string): Deed | null | undefined { return key === 'shears' && !this.m.grow ? 'shear' : undefined; }
  override given(deed: Deed, _s: Stack | null, who: Person): boolean {
    const { m, g } = this, b = m.body;
    if (deed !== 'shear') return false;
    for (let i = 0; i < 5; i++) g.things.drop(b.x, b.y + b.h, b.z, { key: 'mushroom', n: 1 });
    g.audio.play('shear', b.x, b.y + 1, b.z, 0.8);
    g.fx.poof(b.x, b.y + 0.6, b.z, 0.5, 0.6, 0.7);
    who.pay('wear');
    g.mobs.become(m, 'shagbrow');
    return true;
  }
  /** Red ones have a brown calf now and then, and the other way round. */
  override brood(): boolean { return false; }
}

/** Leaps from tuft to tuft, sings in the evening, and catches small slimes with its tongue. */
class Frog extends Leaper {
  override at = 0.45;
  private wait = this.g.rng.int(20, 120);
  private croak = 0;
  private sing = this.g.rng.int(100, 600);
  private eats(q: Mob) { return (q.kind === 'slime' || q.kind === 'magma_slime') && q.coat === 0; }
  override move(): boolean {
    const { m, g } = this, b = m.body, r = g.rng;
    if (!g.world.loaded(Math.floor(b.x), Math.floor(b.z))) { b.px = b.x; b.py = b.y; b.pz = b.z; return true; }
    m.swell += ((this.croak ? 0.5 - 0.5 * Math.cos((this.croak / 11) * Math.PI * 2) : 0) - m.swell) * 0.6;
    if (this.croak) this.croak--;
    if (this.fly()) return true;
    if (--this.sing <= 0) { this.sing = g.isNight ? r.int(90, 400) : r.int(300, 1300); this.croak = 33; m.say('idle'); }
    if (m.foe && (m.foe.dead || !m.anger || this.dist(m.foe) > 12)) m.appease();
    if (!m.foe && !m.cooldown && this.beat) { const q = g.mobs.list.find((o) => !o.dead && this.eats(o) && this.dist(o) < 9 && this.sees(o)); if (q) { m.foe = q; m.anger = 200; } }
    const lure = g.people.find((p) => !p.dead && holds(p, (k) => k === 'resin') && this.dist(p) < 10), mate = m.love ? g.mobs.list.find((q) => q !== m && q.kind === m.kind && q.love > 0 && !q.dead && this.dist(q) < 9) : undefined;
    const to = m.foe?.body ?? mate?.body ?? lure?.body, deep = b.wet > 0.25;
    if (mate && this.dist(mate) < 1.3 && m.love < 560) m.breed(mate);
    if (to) { m.watch(to.x, to.y + to.h * 0.6, to.z); if (b.onGround && !m.strike) m.face(to.x, to.z, 0.25); }
    if (m.foe && this.dist(m.foe) < 3 && !m.strike && !m.cooldown && b.onGround) { m.begin(14); m.cooldown = 50; }
    const near = m.foe ? 2.6 : mate ? 1 : 2.3;
    if (deep) { // swims to where it wants to be, or simply on
      if (r.chance(0.02) && !to) m.yaw += r.range(-1.5, 1.5);
      if (to) m.face(to.x, to.z, 0.2);
      travel(g.get, b, { wx: Math.sin(m.yaw), wz: Math.cos(m.yaw), speed: 0.05, air: 0.02, jump: true, sneak: false, step: 0.6 });
      if (b.hitSide) { b.vy = 0.36; if (!to) m.yaw += r.range(-0.8, 0.8); }
      return true;
    }
    if (b.onGround && !m.strike && (!to || this.dist(to === m.foe?.body ? m.foe : to === mate?.body ? mate : lure!) > near) && (--this.wait <= 0 || m.fear > 0)) {
      this.wait = m.fear ? 3 : to ? r.int(8, 20) : r.int(40, 200);
      this.jump(to);
    }
    travel(g.get, b, { wx: 0, wz: 0, speed: 0, air: 0, jump: false, sneak: false, step: 0 });
    return true;
  }
  /** Off to the next tuft, or as far as it gets on its way to somebody. */
  private jump(to?: { x: number; y: number; z: number }) {
    const { m, g } = this, b = m.body, r = g.rng;
    if (to && !clear(g.get, b.x, b.y + b.h, b.z, to.x, to.y + 0.6, to.z)) { // around whatever is in between
      m.go(to.x, to.y, to.z);
      const way = m.ahead(0.7);
      for (let i = Math.min(way.length, 15) - 3; i >= 0; i -= 3) if (Math.hypot(way[i]! + 0.5 - b.x, way[i + 2]! + 0.5 - b.z) < 3.4 && this.spring([way[i]! + 0.5, way[i + 1]!, way[i + 2]! + 0.5], 0.35)) return;
    }
    const away = m.fear ? m.scared : null, base = to ? Math.atan2(to.x - b.x, to.z - b.z) : away ? Math.atan2(b.x - away.x, b.z - away.z) : m.yaw + r.range(-1.6, 1.6);
    for (let i = 0; i < 8; i++) {
      const a = base + r.range(-0.3, 0.3) * (1 + i * 0.6), d = to ? Math.min(3.4, Math.max(0.8, about(to, b) - 1.4)) : r.range(1.2, 3.6), x = Math.floor(b.x + Math.sin(a) * d), z = Math.floor(b.z + Math.cos(a) * d);
      for (let y = Math.floor(b.y) + 2; y > b.y - 4; y--) {
        const under = g.get(x, y - 1, z) & 255, pool = B.KIND[under] === 4;
        if (!B.SOLID[under] && !pool) continue;
        if (under !== B.MAGMA && under !== B.CACTUS && !B.SOLID[g.get(x, y, z) & 255] && this.spring([x + 0.5, pool ? y - 0.4 : y, z + 0.5], r.range(0.3, 0.8))) return;
        break;
      }
    }
    m.yaw = base;
  }
  override land() {
    const { m, g } = this, { foe } = m, b = m.body;
    if (!foe || !isMob(foe) || this.dist(foe) > 3.8) return;
    g.audio.play('squelch', b.x, b.y + 0.3, b.z, 0.6);
    if (foe.kind === 'magma_slime') g.things.drop(b.x, b.y + 0.4, b.z, { key: 'glowcrystal', n: 1 }); // still aglow
    foe.hurt(100, m, null, 0);
    m.appease();
  }
  override struck(by: Being): boolean { const { m } = this; m.scare(by.body.x, by.body.z, 70); this.wait = 0; return true; }
  /** Its young begin their lives in the water. */
  override brood(): boolean {
    const { m, g } = this, b = m.body, r = g.rng, kind = 'tadpole' as MobKey;
    if (!(kind in SPECIES)) return false;
    for (let i = 0; i < 120; i++) {
      const x = Math.floor(b.x + r.range(-9, 9)), z = Math.floor(b.z + r.range(-9, 9));
      for (let y = Math.floor(b.y) + 2; y > b.y - 5; y--) if ((g.get(x, y, z) & 255) === B.WATER) {
        for (let k = r.int(2, 5); k > 0; k--) { const t = g.mobs.add(kind, x + r.range(0.2, 0.8), y + 0.2, z + r.range(0.2, 0.8)); if (t.wit) t.wit.stays = true; }
        g.fx.bubbles(x + 0.5, y + 0.8, z + 0.5, 6);
        return true;
      }
    }
    return false;
  }
}

/** Slow on land and quick in the water. Remembers where it buried its eggs; nobody else needs to. */
class Turtle extends Swimmer {
  protected override agile = 0.08;
  protected override turns = 0.1;
  protected override breath = 1e9;
  private small = this.m.grow > 0;
  /** Ticks it still wants to spend on land, eggs it carries, ticks for which it digs. */
  private shore = this.g.rng.int(0, 900);
  private eggs = 0;
  private dig = 0;
  private sea = this.g.rng.int(600, 2400);
  /** Where the eggs lie, how many, and how many ticks they still need. */
  private nest: { x: number; y: number; z: number; n: number; left: number } | null = null;
  private way: Spot | null = null;
  override pulse() {
    const { m, g } = this, b = m.body, r = g.rng, { nest } = this;
    if (this.small && !m.grow) { this.small = false; g.things.drop(b.x, b.y + 0.3, b.z, { key: 'scute', n: 1 }); }
    if (m.sits) m.sits = false;
    if (!nest || --nest.left > 0) return;
    if (!g.world.loaded(Math.floor(nest.x), Math.floor(nest.z)) || !free(g.get, nest.x, nest.y, nest.z, 0.4, 0.3)) { nest.left = 200; return; }
    this.nest = null;
    g.fx.dust(nest.x, nest.y, nest.z, g.get(Math.floor(nest.x), Math.floor(nest.y - 0.5), Math.floor(nest.z)) || B.SAND, 14);
    g.audio.play('lay', nest.x, nest.y, nest.z, 0.7);
    for (let i = 0; i < nest.n; i++) { const q = g.mobs.add('turtle', nest.x + r.range(-0.4, 0.4), nest.y, nest.z + r.range(-0.4, 0.4), true); q.yaw = q.yawPrev = r.range(-3, 3); if (q.wit instanceof Turtle) { q.wit.shore = 0; q.wit.sea = 4000; } }
  }
  override readonly nimble = false;
  protected override ashore() { this.m.follow(this.landward()); }
  /** On its feet: to the place where it wants to dig, or just lying in the sun, and back into the water in the end. */
  private landward(): number {
    const { m, g } = this, b = m.body, r = g.rng;
    if (m.fear) this.shore = this.dig = 0;
    m.graze += ((this.dig > 8 ? 1 : 0) - m.graze) * 0.15;
    if (this.dig) {
      m.halt();
      if (--this.dig % 16 === 0) { g.audio.dig('sand', b.x, b.y, b.z); g.fx.dust(b.x - Math.sin(m.yaw) * 0.5, b.y, b.z - Math.cos(m.yaw) * 0.5, g.get(Math.floor(b.x), Math.floor(b.y - 0.5), Math.floor(b.z)) || B.SAND, 5); }
      if (!this.dig) { this.nest = { x: b.x, y: b.y, z: b.z, n: this.eggs, left: r.int(6000, 14000) }; this.eggs = 0; this.shore = 100; }
      return 0;
    }
    if (m.love || g.people.some((p) => !p.dead && this.dist(p) < 9 && holds(p, (k) => k === 'reed'))) return m.live();
    if (this.eggs && b.onGround && !m.walking) {
      if (SAND.has(g.get(Math.floor(b.x), Math.floor(b.y - 0.4), Math.floor(b.z)) & 255)) { this.dig = 150; return 0; }
      if (this.beat) { const at = this.beach(14); if (at) m.go(...at, 400); else if (r.chance(0.02)) { this.dig = 150; return 0; } }
      return m.spec.walk;
    }
    if (this.shore > 0) { this.shore--; if (m.walking) return m.spec.walk; if (r.chance(0.006)) m.wander(5); if (m.look <= 0 && r.chance(0.02)) m.watch(b.x + r.range(-4, 4), b.y + r.range(0, 1), b.z + r.range(-4, 4), r.int(20, 70)); return 0; }
    // back to the sea
    if (!m.walking && this.beat) { const w = this.pool(); if (w) m.go(w[0], w[1], w[2], 500); else { this.shore = r.int(300, 900); m.wander(8); } }
    if (this.sea < 300) this.sea = r.int(800, 3200);
    return m.fear ? m.spec.run : m.spec.walk;
  }
  private beach(reach: number): Spot | null { const { m, g } = this; for (let i = 0; i < 6; i++) { const at = this.spot(m.body, reach); if (at && SAND.has(g.get(Math.floor(at[0]), Math.floor(at[1]) - 1, Math.floor(at[2])) & 255)) return at; } return null; }
  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng;
    m.graze *= 0.8;
    if (this.sea > 0) this.sea--;
    const mate = m.love ? g.mobs.list.find((q) => q !== m && q.kind === m.kind && q.love > 0 && !q.dead && this.dist(q) < 12) : undefined;
    if (mate) { if (this.dist(mate) < b.w + 0.9 && m.love < 560) m.breed(mate); this.steer(mate.body.x, mate.body.y + 0.3, mate.body.z, 1.6); return; }
    const lure = g.people.find((p) => !p.dead && holds(p, (k) => k === 'reed') && this.dist(p) < 10);
    if (lure) { m.watch(lure.body.x, lure.eyeY, lure.body.z); if (this.dist(lure) > 2.2) this.steer(lure.body.x, lure.body.y + 0.4, lure.body.z, 1.8); else this.hover(); return; }
    if ((this.eggs || this.sea <= 0) && !m.fear) { // time to go ashore
      if (!this.way && this.beat) this.way = this.beach(22);
      if (this.way) { if (this.steer(this.way[0], this.way[1] + 0.3, this.way[2], 1.9) < 1.2 || this.stuck > 4) { this.way = null; this.shore = r.int(400, 1500); this.stuck = 0; } if (b.hitSide) b.vy = Math.max(b.vy, 0.12); this.shore = Math.max(this.shore, 300); return; }
      if (this.beat && !this.eggs) this.sea = 400;
    }
    if (this.toGoal(m.fear ? 3.2 : m.grow ? 1.5 : 1.8)) return;
    this.hover();
    if (r.chance(m.fear ? 0.5 : 0.05)) { this.goal = this.dream(b.x, b.y, b.z, 12, 4); this.bored = 220; }
  }
  /** Nothing keeps it in the water once it has made up its mind. */
  protected override keep() { if (!this.way) super.keep(); }
  override brood(): boolean { this.eggs = this.g.rng.int(1, 4); this.sea = 0; this.shore = 600; return true; }
  override struck(by: Being): boolean { const { m } = this; m.scare(by.body.x, by.body.z, 100); this.goal = null; return true; }
  override save() { const { nest: n } = this; return { small: this.small ? 1 : 0, ...(this.eggs ? { eggs: this.eggs } : {}), ...(n ? { nx: n.x, ny: n.y, nz: n.z, nn: n.n, nl: n.left } : {}) }; }
  override resume(s: Record<string, number>) { this.small = !!s.small; this.eggs = clamp(s.eggs ?? 0, 0, 4); if (s.nl && s.nl > 0) this.nest = { x: s.nx!, y: s.ny!, z: s.nz!, n: clamp(s.nn ?? 1, 1, 4), left: s.nl }; }
}
const SAND = new Set<number>([B.SAND, B.REDSAND]);

// ------------------------------------------------------------------ mounts that should be at rest

const SKULLS = new Set<string>(['skeleton', 'dustbones', 'rimebones', 'mirebones']);
/** Carries whoever rose with it. Without a rider it stands about, and some of those that stand alone in the mist are not as alone as they look. */
class Revenant extends Camel {
  /** Whoever comes close wakes the others. */
  trap = false;
  override live(): number {
    const { m, g } = this, who = m.bears, r = g.rng, b = m.body;
    if (who) {
      const { foe } = who;
      m.sits = false;
      if (!foe || foe.dead) return this.idle(12, 0.02);
      const f = foe.body, d = this.dist(foe), archer = SKULLS.has(who.kind);
      if (archer && d < 11) { // rides in circles around them
        const dx = (f.x - b.x) / (d || 1), dz = (f.z - b.z) / (d || 1), s = m.id % 2 ? 1 : -1, in_ = d < 6 ? -0.8 : 0.1, x = dx * in_ - dz * s, z = dz * in_ + dx * s, l = Math.hypot(x, z);
        m.halt(); m.lean = [x / l, z / l]; m.face(b.x + x, b.z + z, 0.2);
        return m.spec.run * 0.6;
      }
      return this.ferry(foe);
    }
    if (this.trap && this.beat) { const p = g.people.find((q) => this.fair(q) && this.dist(q) < 10); if (p) this.wake(p, r.int(0, 1)); }
    return m.kind === 'grave_camel' ? super.live() : m.live();
  }
  /** Out of nowhere there are four of them, and none has an empty saddle. */
  private wake(foe: Person, _k: number) {
    const { m, g } = this, b = m.body, r = g.rng;
    this.trap = false;
    g.audio.play('zap', b.x, b.y + 1, b.z, 1);
    foe.hear('You are not alone out here');
    for (let i = 0; i < 4; i++) {
      const at = i ? this.spot(b, 4, 1.5) : null, h = i ? (at ? g.mobs.add('bone_horse', ...at) : null) : m;
      if (!h) continue;
      const q = h.body, rider = g.mobs.add('skeleton', q.x, q.y, q.z);
      h.stray = true;
      rider.climb(h);
      rider.foe = foe; rider.anger = 300;
      g.fx.sparkle(q.x, q.y + 1.4, q.z, 14, [0.9, 1.3, 1.8]);
      h.body.vx += r.range(-0.1, 0.1);
    }
  }
  override accepts(key: string, who: Person): Deed | null | undefined { return this.m.bears ? null : super.accepts(key, who); }
  override save() { return this.trap ? { trap: 1 } : null; }
  override resume(s: Record<string, number>) { this.trap = !!s.trap; }
}
/** On hooves it neither kneels nor bounds. */
class GraveHorse extends Revenant { override step = 1.05; override pulse() {} override drive(_s: Steer | null) { return false; } override bound() { return false; } }

export const LAND_WITS: Partial<Record<MobKey, new (m: Mob, g: Stage) => Wit>> = {
  cat: Cat, ocelot: Ocelot, panda: Panda, polar_bear: IceBear, goat: Goat, llama: Llama, pack_llama: Llama, camel: Camel, grave_camel: Revenant, bone_horse: GraveHorse, grave_horse: GraveHorse, armadillo: Armadillo, mossback: Mossback, parrot: Parrot, bat: Bat, sporebrow: Sporebrow, frog: Frog, turtle: Turtle,
};
/** What arms a bone horse that stands alone. */
export const lure = (m: Mob) => { if (m.wit instanceof Revenant) m.wit.trap = true; };
export type { Harm };
