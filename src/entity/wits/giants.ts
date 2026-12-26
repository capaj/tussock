import { angleDelta, clamp, lerp } from '../../core/math.ts';
import { WINGS } from '../../game/items.ts';
import { clear, free, rayBox, raycast } from '../../game/physics.ts';
import type { Harm, Person, Stage } from '../../game/stage.ts';
import * as B from '../../world/blocks.ts';
import { SEA, newColumn } from '../../world/gen/terrain.ts';
import { END_DRAGON } from '../../world/realms.ts';
import { crest } from '../bodies/giants.ts';
import type { Mob } from '../mobs.ts';
import { called } from '../species.ts';
import type { Shot } from '../things.ts';
import { Flyer, Wit, isMob, type Being, type Limb, type Spot } from '../wit.ts';

/** Shots that a hide or a coat of iron turns away. */
const POINTS = new Set<string>(['arrow', 'bolt', 'harpoon', 'stone', 'snowball', 'iceball']);
/** It rings, and falls down in front of them. */
const glance = (a: Shot) => { a.vx *= -0.16; a.vz *= -0.16; a.vy = 0.10; a.damage = 0; delete a.fire; };

// ------------------------------------------------------------------ the king

/** Ticks he takes to come out of the ground, for which he waits for somebody to fight, and to go back. */
const WAKE = 220, PATIENCE = 2400, SINK = 110;
/** Whom he goes for besides people. */
const GUARDS = new Set<string>(['iron_golem', 'snowman']);

/** Three skulls over a fire call him. He hovers, and three mouths spit at everybody who is alive and takes up arms. */
export class King extends Flyer {
  protected override agile = 0.10;
  protected override turns = 0.12;
  protected override ease = 0.10;
  override at = 0.35;
  override stays = true;
  override readonly hardy: boolean = true;
  /** Ticks until all of him is there; how long there has been nobody to fight; and how far he is on his way back. */
  waking = 0;
  private alone = 0;
  private down = 0;
  /** Ticks until each of his heralds spits again. */
  private readonly due = [70, 100];
  protected override open(x: number, y: number, z: number) { const { g, m } = this, { w, h } = m.body; return free(g.get, x, y - h / 2, z, w + 0.2, h + 0.1); }
  override get hushed() { return this.waking > 0 || this.down > 0; }
  /** Has had enough, and wears iron. */
  get clad() { return !this.waking && this.m.hp < this.m.full / 2; }

  /** Begins to come up. */
  rise() { const { m } = this; this.waking = WAKE; m.graze = m.grazePrev = 1; m.hp = m.full / 3; }
  private wake() {
    const { m, g } = this, b = m.body, t = --this.waking, r = g.rng, under = g.get(Math.floor(b.x), Math.floor(b.y - 0.5), Math.floor(b.z)) || B.DIRT;
    m.graze = t / WAKE;
    m.hp = m.full * (1 - (2 / 3) * m.graze);
    if (t % 5 === 0) { g.fx.dust(b.x + r.range(-0.8, 0.8), b.y, b.z + r.range(-0.8, 0.8), under, 6); g.fx.sparkle(b.x, b.y + 1 + 2 * (1 - m.graze), b.z, 3, [0.3, 0.8, 2.0]); }
    if (t % 28 === 0) g.audio.play('hearts', b.x, b.y, b.z, 0.5 + 0.5 * (1 - m.graze));
    if (t % 50 === 25) g.audio.play('squelch', b.x, b.y, b.z, 0.5);
    if (t) return;
    g.burst(b.x, b.y + 1.8, b.z, 4, 'the waking of a king', m);
    m.say('howl');
    this.tell('The barrow king is awake', 64);
  }
  private tell(text: string, reach: number) { const { m, g } = this; for (const p of g.people) if (m.near(p.body) < reach) p.hear(text); }

  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng;
    if (this.waking) { b.vx = b.vy = b.vz = 0; this.wake(); return; }
    if (this.down) {
      b.vx = b.vz = 0; b.vy = 0;
      if (++this.down % 5 === 0) g.fx.sparkle(b.x, b.y + 2, b.z, 2, [0.3, 0.8, 2.0]);
      m.graze = Math.min(1, this.down / SINK);
      if (this.down < SINK) return;
      this.tell('The barrow king has gone back to his rest', 64);
      g.fx.poof(b.x, b.y, b.z, 0.6, 1.4, 0.25);
      for (let i = 0; i < 3; i++) g.things.drop(b.x, b.y + 0.6, b.z, { key: 'soot_skull', n: 1 });
      m.lost = true;
      return;
    }
    const foe = this.seek(40, (q) => GUARDS.has(q.kind)), { clad } = this;
    m.swell += ((clad ? 1 : 0) - m.swell) * 0.1;
    if (clad && m.swell < 0.12) { g.audio.play('anvil', b.x, b.y + 2, b.z, 0.8); m.say('howl'); }
    if (g.tick % 20 === 0 && m.hp < m.full) m.hp = Math.min(m.full, m.hp + 1);
    if (!foe) {
      this.toGround();
      if (++this.alone > PATIENCE || g.peaceful) { this.down = 1; m.say('idle'); }
      return;
    }
    this.alone = 0;
    // first he looks down on them from out of reach, then he comes himself
    const f = foe.body, dx = b.x - f.x, dz = b.z - f.z, flat = Math.hypot(dx, dz) || 1, near = clad ? 1.7 : 6.5, seen = this.sees(foe), k = (seen ? near : 1.5) / flat, high = f.y + (clad ? 0.4 : 4.2 + Math.sin(g.tick * 0.03 + m.seed * 9) * 0.8) + b.h / 2;
    m.watch(f.x, f.y + f.h * 0.8, f.z);
    this.steer(f.x + dx * k, high, f.z + dz * k, m.spec.run * (clad ? 1 : 0.8), false);
    m.face(f.x, f.z, 0.13);
    const close = clad && this.dist(foe) < 3.1;
    if (!m.cooldown && !m.strike && seen) { m.begin(close ? 14 : 18); m.cooldown = close ? 26 : 40; }
    for (const i of [0, 1] as const) {
      if (--this.due[i]! > 0) continue;
      this.due[i] = r.int(44, 70);
      const all = [...g.people, ...g.mobs.list.filter((q) => q === m.foe || GUARDS.has(q.kind))].filter((q) => this.fair(q) && this.dist(q) < 40 && this.sees(q));
      if (all.length) this.spit(r.pick(all), i ? -1.02 : 1.02);
    }
  }
  /** With nobody around he sinks until he hovers a little above the ground. */
  private toGround() { const { m } = this, b = m.body; if (this.height(12) > 0.6) this.steer(b.x, b.y + b.h / 2 - 1, b.z, 1.2, false); else this.hover(); }
  /** One of the three mouths: `side` metres to his left. */
  private spit(foe: Being, side: number) {
    const { m, g } = this, b = m.body;
    this.hurl({ kind: 'skull', damage: side ? 6 : 8, dose: { effect: 'blight', level: 2, ticks: side ? 120 : 200 }, blast: 0.8, push: 0.3 }, foe, 0.85, { up: side ? 0.80 : 0.88, out: 0.55, side, spread: 0.02, lead: 0.5, aim: 0.5 });
    g.audio.play('spat', b.x, b.y + 3, b.z, 0.9);
    g.audio.play('ember', b.x, b.y + 3, b.z, 0.6);
  }
  override land() {
    const { foe } = this.m;
    if (!foe) return;
    if (this.clad && this.dist(foe) < 3.4) this.bite(foe, 10, { push: 0.9, reach: 1.6, dose: { effect: 'blight', level: 1, ticks: 100 } }); else if (this.fair(foe)) this.spit(foe, 0);
  }
  override dodges(a: Shot): boolean {
    const { m, g } = this, b = m.body;
    if (!this.clad || !POINTS.has(a.kind)) return false;
    glance(a);
    g.audio.play('clank', b.x, b.y + 2, b.z, 0.7);
    return true;
  }
  override ward(harm: number, _by: Being | null, kind?: Harm) { return this.waking || this.down || kind === 'fire' || (kind === 'arrow' && this.clad) ? 0 : harm * 0.84; }
  override struck(by: Being): boolean { const { m } = this; if (this.fair(by) && (!m.foe || this.g.rng.chance(0.4))) { m.foe = by; m.anger = 300; } return true; }
  override fell(by: Being | null) { if (by && !isMob(by)) by.hear('The barrow king falls. This time he will lie still'); }
  override passing(tick: number) {
    const { m, g } = this, b = m.body, r = g.rng;
    m.ask();
    if (tick % 3 === 0) g.fx.sparkle(b.x + r.range(-0.7, 0.7), b.y + r.range(0.5, 3), b.z + r.range(-0.7, 0.7), 2, [0.3, 0.9, 2.2]);
    if (tick !== m.spec.dying! - 4) return;
    g.fx.burst(b.x, b.y + 1.2, b.z, [0.25, 0.55, 1.0]);
    g.audio.play('smash', b.x, b.y + 1, b.z, 1);
    g.things.drop(b.x, b.y + 1, b.z, { key: 'crown', n: 1 });
  }
  override save(): Record<string, number> { return { waking: this.waking, alone: this.alone }; }
  override resume(s: Record<string, number>) { this.waking = clamp(Math.round(s.waking ?? 0), 0, WAKE); this.alone = s.alone ?? 0; if (this.waking) this.m.graze = this.m.grazePrev = this.waking / WAKE; }
}

// ------------------------------------------------------------------ the dragon

/** How wide its rounds are; how close to its home somebody may come before it minds; and how far it goes after them. */
const ROUND = 34, GUARD = 50, CHASE = 115;
/** How close somebody comes to it in its sleep before it wakes: on their feet, and on tiptoe. */
const LIGHT = 16, TIPTOE = 5;
/** How much it bears on the ground before it takes off, and how often it breathes there. */
const SORE = 50, GASPS = 4;
/** Distances at which it looks where the ground is, in metres ahead. */
const AHEAD = [0, 5, 11, 18, 27];
/** Eight places around it that should not be much lower or higher where it sits down. */
const FEET = [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, 2], [2, -2], [-2, -2]] as const;
const ground = newColumn();
/** The one in the End goes round wider and higher than any other, because of the pillars there; it minds whoever comes, and never lets them out of its sight. */
const END_ROUND = 62, END_HIGH = 34, END_GUARD = 130, END_CHASE = 170;
/** Colour of what it breathes. */
const ROSE: [number, number, number] = [2.0, 0.35, 1.2];

type Mode = 'round' | 'rush' | 'away' | 'spit' | 'near' | 'perch' | 'leave';

/** Lives on a summit of the High Fells, by itself, and wants to keep it that way. */
export class Dragon extends Wit {
  override readonly nimble: boolean = true;
  override readonly hardy: boolean = true;
  override at = 0.45;
  /** The summit it lives on, and the name of that place; '' = it came out of an egg. */
  home: Spot | null = null;
  eyrie = '';
  mode: Mode = 'round';
  /** What it wants to do as soon as it is far enough away for that. */
  private next: 'rush' | 'spit' | null = null;
  /** Ticks until it does something else. */
  private left = this.g.rng.int(300, 900);
  /** Metres a tick, and which way round it goes. */
  private pace = 0.5;
  private round = this.g.rng.chance(0.5) ? 1 : -1;
  /** Where it sits, which way it looks out from there, and when it last looked for such a place. */
  ledge: Spot | null = null;
  private out = 0;
  private sought = -1e9;
  /** For how long it has known that somebody is there, and for how long it has been in the mood for a nap. */
  private warned = 0;
  private naps = false;
  /** On the ground: how much it has borne, how often it has breathed, how long nobody has come near, and for how much longer it breathes. */
  private sore = 0;
  private gasps = 0;
  private bored = 0;
  private gasp = 0;
  /** Which part of it was hit a moment ago, -1 = the trunk. */
  private hit = -1;
  private victor: Person | null = null;
  /** The names of all who have struck it, so that whoever has to come back from afar still counts. */
  private readonly brave = new Set<string>();

  /** Is it the one that nobody gets past who wants to leave the End? */
  get last() { return this.eyrie === END_DRAGON; }
  get asleep() { return this.mode === 'perch' && !this.m.foe && this.m.graze > 0.5; }
  get perched() { return this.mode === 'perch'; }
  override get hushed() { return this.mode === 'perch' && this.m.graze > 0.2; }

  // ------------------------------------------------------------ its body

  /** Where a point of its body is: so far to its left, up and to the front. */
  private place(l: number, u: number, f: number): Spot { const { yaw, body: b } = this.m, s = Math.sin(yaw), c = Math.cos(yaw); return [b.x + l * c + f * s, b.y + u, b.z - l * s + f * c]; }
  /** The middle of its head. */
  get muzzle(): Spot { return this.place(...crest(this.m.motion(1, 0))); }
  override get limbs(): readonly Limb[] {
    const q = this.m.motion(1, 0), [l, u, f] = crest(q), lies = 0.8 * q.sit * q.graze, tail = 0.25 * q.sit;
    const at = (left: number, up: number, front: number, w: number, h: number): Limb => { const [x, y, z] = this.place(left, up, front); return { x, y: y - h / 2, z, w, h }; };
    return [at(l, u, f, 1.35, 1.25), at(l * 0.35, lerp(1.9 - lies, u, 0.45), lerp(1.6, f, 0.42), 1.3, 1.5), at(tail * 2, 1.5 - lies, -2.4, 1.3, 1.2), at(tail * 5, 1.4 - lies, -4.0, 1.1, 1.0), ...(q.sit < 0.5 ? [at(3.3, 2.0, 0.2, 3.2, 1.0), at(-3.3, 2.0, 0.2, 3.2, 1.0)] : [])];
  }
  /** Which part of it is first in the way of a ray: 0 = the head, -1 = the trunk. */
  private part(x: number, y: number, z: number, dx: number, dy: number, dz: number): number {
    const b = this.m.body, all: Limb[] = [{ x: b.x, y: b.y, z: b.z, w: b.w, h: b.h }, ...this.limbs];
    let best = Infinity, at = 0;
    all.forEach((q, i) => { const r = q.w / 2 + 0.2, t = rayBox(x, y, z, dx, dy, dz, q.x - r, q.y - 0.15, q.z - r, q.x + r, q.y + q.h + 0.15, q.z + r); if (t < best) { best = t; at = i; } });
    return at - 1;
  }
  override dodges(a: Shot): boolean {
    const { m, g } = this, b = m.body, l = Math.hypot(a.vx, a.vy, a.vz) || 1;
    this.hit = this.part(a.x, a.y, a.z, a.vx / l, a.vy / l, a.vz / l);
    if (!this.perched || !POINTS.has(a.kind)) return false;
    // on the ground it holds its wings so that everything bounces off
    glance(a);
    g.audio.play('clank', b.x, b.y + 2, b.z, 0.5);
    if (a.by) this.struck(a.by);
    return true;
  }
  /** Only its head is soft. */
  override ward(harm: number, by: Being | null, kind?: Harm) {
    if (kind === 'fire') return 0;
    const at = kind === undefined ? (by && !isMob(by) ? this.part(by.body.x, by.eyeY, by.body.z, ...by.gaze) : -1) : kind === 'arrow' ? this.hit : -1, left = at === 0 ? harm : harm / 4 + Math.min(1, harm);
    if (this.perched) this.sore += left;
    return left;
  }
  override struck(by: Being): boolean {
    const { m } = this;
    if (!isMob(by)) this.brave.add(by.name);
    if (this.asleep) { this.wake(); this.left = 12; }
    if (this.fair(by)) { m.foe = by; m.anger = 200; this.warned = 400; if (this.mode === 'round') this.left = Math.min(this.left, 30); }
    return true;
  }

  // ------------------------------------------------------------ in the air

  /** How high the land is somewhere, with everything that stands on it; where nobody has been yet, the way it was made. */
  private top(x: number, z: number): number {
    const { world } = this.g, X = Math.floor(x), Z = Math.floor(z);
    return world.loaded(X, Z) ? world.topSolid(X, Z) + 1 : world.terrain ? Math.max(SEA, world.terrain.sample(X, Z, ground).h + 1) : 0;
  }
  /** One tick towards a place, at so many metres a second. It cannot turn on the spot, and climbs long before it gets to a slope, except where that is more than `care` metres ahead. */
  private fly(x: number, y: number, z: number, speed: number, bend = 0.05, room = 3.2, care = Infinity) {
    const { m } = this, b = m.body, flat = Math.hypot(x - b.x, z - b.z);
    if (flat > 0.5) m.yaw += clamp(angleDelta(m.yaw, Math.atan2(x - b.x, z - b.z)), -bend, bend);
    const s = Math.sin(m.yaw), c = Math.cos(m.yaw), v = Math.max(0.2, this.pace);
    let up = (y - b.y) / Math.max(12, flat / v);
    for (const k of AHEAD) if (k <= care) up = Math.max(up, (this.top(b.x + s * k, b.z + c * k) + room - b.y) / Math.max(4, k / v));
    this.pace = clamp(this.pace + clamp((up > 0.45 ? 0.2 : speed / 20) - this.pace, -0.03, 0.02), 0.1, 1.2);
    b.vy += clamp(clamp(up, -0.75, 0.5) - b.vy, -0.06, 0.06);
    b.vx = s * this.pace; b.vz = c * this.pace;
    this.shift();
    const low = this.top(b.x, b.z) + 0.2 - b.y;
    if (low > 0) { b.y += Math.min(0.6, low); b.vy = Math.max(b.vy, 0.1); }
  }
  private shift() {
    const { m, g } = this, b = m.body;
    b.x += b.vx; b.y = clamp(b.y + b.vy, 1, 300); b.z += b.vz;
    b.onGround = false;
    m.sits = false;
    m.graze *= 0.8;
    if ((g.tick + m.id) % 29 === 0 && b.vy > -0.3) g.audio.play('flap', b.x, b.y + 2, b.z, 0.9);
  }
  /** Runs into whoever is in its way. */
  private touch() {
    const { m, g } = this, b = m.body;
    if (m.cooldown) return;
    const all = [{ x: b.x, y: b.y, z: b.z, w: b.w, h: b.h }, ...this.limbs];
    for (const q of [...g.people, ...(m.foe && isMob(m.foe) ? [m.foe] : [])]) {
      const f = q.body, i = this.fair(q) ? all.findIndex((k) => Math.abs(f.x - k.x) < (k.w + f.w) / 2 + 0.25 && Math.abs(f.z - k.z) < (k.w + f.w) / 2 + 0.25 && f.y < k.y + k.h + 0.2 && f.y + f.h > k.y - 0.3) : -1;
      if (i < 0) continue;
      if (!m.strike) m.begin(14);
      this.maul(q, i === 1 ? 10 : 5, 0.8);
      m.cooldown = 24;
    }
  }
  private maul(q: Being, harm: number, push: number) {
    const { m, g } = this, b = m.body, from: [number, number] = [b.x - Math.sin(m.yaw) * 2, b.z - Math.cos(m.yaw) * 2];
    g.audio.voice('dragon', 'bite', b.x, b.y + 2, b.z);
    if (isMob(q)) q.hurt(harm, m, from, push); else { q.hurt(harm, called(m.kind), { from, push }); g.mobs.rally(q, m); }
  }

  // ------------------------------------------------------------ what it wants

  /** Wants to be alone up there, and says so before it does anything about it. */
  private mind() {
    const { m, g } = this, [hx, hy, hz] = this.home!, { foe } = m, far = (q: Being) => Math.hypot(q.body.x - hx, q.body.z - hz);
    if (foe) { if (!this.fair(foe) || far(foe) > (this.last ? END_CHASE : CHASE)) { m.appease(); this.warned = 0; } else m.anger = 200; return; }
    if (!this.beat) return;
    let best = Infinity, who: Person | null = null;
    for (const p of g.people) { const d = far(p); if (this.fair(p) && d < (this.last ? END_GUARD : GUARD) && d < best && p.body.y > hy - 45 && (!this.asleep || m.near(p.body) < (p.sneaking ? TIPTOE : LIGHT))) { best = d; who = p; } }
    if (!who) { this.warned = Math.max(0, this.warned - 5); return; }
    if (!this.warned) { this.wake(); this.roar(); who.hear(this.last ? 'The dragon of the End has seen you. The crystals on the pillars heal it' : 'The dragon has seen you. This summit is its home, and it does not like visitors'); }
    if ((this.warned += 10) > 150) { m.foe = who; m.anger = 200; this.left = Math.min(this.left, 20); }
  }
  private roar() { const { m } = this; m.begin(30); m.say('alert'); }
  private wake() { this.naps = false; this.left = Math.max(this.left, 60); }

  override move(): boolean {
    const { m, g } = this, b = m.body;
    b.px = b.x; b.py = b.y; b.pz = b.z; b.fallen = b.landed = b.wet = b.hot = 0;
    this.home ??= [b.x, this.top(b.x, b.z), b.z];
    if (!m.foe && m.hp < m.full && g.tick % 40 === 0) m.hp++;
    this.mind();
    if (this.mode !== 'perch' && this.mode !== 'spit') m.swell *= 0.85;
    switch (this.mode) {
      case 'round': this.circle(); break;
      case 'rush': this.rush(); break;
      case 'away': this.fly(b.x + Math.sin(m.yaw) * 40, this.home[1] + 15, b.z + Math.cos(m.yaw) * 40, m.spec.run); if (--this.left > 0) break; if (this.next && m.foe) this.turn(this.next, 200); else this.turn('round', g.rng.int(40, 100)); this.next = null; break;
      case 'spit': this.spit(); break;
      case 'near': this.approach(); break;
      case 'perch': this.perch(); break;
      case 'leave': this.leave(); break;
    }
    return true;
  }
  private turn(to: Mode, left: number) { this.mode = to; this.left = left; }

  /** Goes round its summit, and thinks about what to do next. */
  private circle() {
    const { m, g } = this, b = m.body, r = g.rng, [hx, hy, hz] = this.home!, a = Math.atan2(b.x - hx, b.z - hz) + 0.55 * this.round, { last } = this, wide = (last ? END_ROUND : ROUND) + 6 * Math.sin(g.tick * 0.004 + m.seed * 9);
    this.fly(hx + Math.sin(a) * wide, hy + (last ? END_HIGH : 16) + 6 * Math.sin(g.tick * 0.007 + m.seed * 20), hz + Math.cos(a) * wide, m.spec.walk);
    if (--this.left > 0) return;
    if (r.chance(0.3)) this.round *= -1;
    const { foe } = m, ledge = this.seat();
    if (!foe) { if (ledge && (g.isNight || r.chance(0.6))) { this.naps = r.chance(0.4); this.turn('near', 700); } else this.left = ledge || !g.isNight ? r.int(400, 900) : 60; return; }
    const seen = this.sees(foe), k = r.next(), close = ledge && Math.hypot(foe.body.x - ledge[0], foe.body.z - ledge[2]) < (last ? 50 : 34);
    if (!seen) { this.left = 30; return; }
    if (k > 0.76 && close) { this.turn('near', 500); return; }
    const what = k < 0.38 ? 'spit' : 'rush';
    if (what === 'rush') m.say('alert');
    if (Math.hypot(foe.body.x - b.x, foe.body.z - b.z) < 24) { this.next = what; this.turn('away', 32); } else this.turn(what, 200);
  }
  private rush() {
    const { m } = this, b = m.body, { foe } = m;
    if (!foe) { this.turn('away', 30); return; }
    const f = foe.body, dx = f.x + f.vx * 8 - b.x, dz = f.z + f.vz * 8 - b.z, flat = Math.hypot(dx, dz);
    m.watch(f.x, f.y + 1, f.z);
    this.fly(f.x + f.vx * 8, f.y - 0.1, f.z + f.vz * 8, m.spec.run, 0.075, flat < 22 ? 0.3 : 3, flat < 22 ? flat + 1 : Infinity);
    this.touch();
    // past them: it does not turn round on the spot
    if (--this.left <= 0 || flat < 1.5 || (flat < 16 && Math.abs(angleDelta(m.yaw, Math.atan2(dx, dz))) > 1.3)) this.turn('away', 42);
  }
  /** Turns towards them, opens its mouth, and lets go of a ball of what it breathes. */
  private spit() {
    const { m, g } = this, b = m.body, { foe } = m;
    if (!foe || --this.left <= 0) { this.turn('round', 40); return; }
    const f = foe.body, dx = f.x - b.x, dz = f.z - b.z, flat = Math.hypot(dx, dz), aims = flat > 9 && flat < 46 && Math.abs(angleDelta(m.yaw, Math.atan2(dx, dz))) < 0.45 && this.sees(foe);
    if (flat < 12 && !aims) { this.next = 'spit'; this.turn('away', 32); return; } // it would only go round and round above them
    m.watch(f.x, f.y + 1, f.z);
    this.fly(f.x, f.y + 14, f.z, m.spec.walk, 0.06);
    m.swell = clamp(m.swell + (aims ? 0.09 : -0.06), 0, 1);
    if (m.swell < 1) return;
    const [, up, out] = crest(m.motion(1, 0));
    this.hurl({ kind: 'breath', damage: 0 }, foe, 0.95, { up: up / b.h, out: out + 0.6, spread: 0.01, lead: 0.4, aim: 0 });
    g.audio.play('fireball', b.x, b.y + 2, b.z, 1);
    m.say('bite');
    this.turn('away', 36);
  }

  // ------------------------------------------------------------ on the ground

  /** The best place to sit: as high as possible, and level enough for all four feet. */
  seat(): Spot | null {
    const { g } = this, [hx, , hz] = this.home!;
    if (this.last) return (this.ledge ??= [hx, this.top(hx, hz), hz]); // on the pillar in the middle of the way home
    if (this.ledge || g.tick - this.sought < 200) return this.ledge;
    this.sought = g.tick;
    if ([[-1, -1], [1, -1], [-1, 1], [1, 1]].some(([i, k]) => !g.world.loaded(Math.floor(hx + i! * 26), Math.floor(hz + k! * 26)))) return null;
    let best = -Infinity, at: Spot | null = null;
    for (let dz = -24; dz <= 24; dz += 2) for (let dx = -24; dx <= 24; dx += 2) {
      if (dx * dx + dz * dz > 600) continue;
      const x = Math.floor(hx + dx) + 0.5, z = Math.floor(hz + dz) + 0.5, y = this.top(x, z);
      let rough = 0;
      for (const [i, k] of FEET) { const d = this.top(x + i, z + k) - y; rough += d > 0 ? d * 3 : Math.min(-d, 4); }
      if (y * 0.5 - rough > best) { best = y * 0.5 - rough; at = [x, y, z]; }
    }
    if (!at) return null;
    // with its back to the mountain
    let open = Infinity;
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, s = Math.sin(a), c = Math.cos(a), k = [2.5, 4, 5.5].reduce((n, d) => n + Math.max(0, this.top(at![0] + s * d, at![2] + c * d) - at![1]) * 2, 0) + Math.min(6, Math.abs(this.top(at[0] - s * 3, at[2] - c * 3) - at[1])) + i * 0.01; if (k < open) { open = k; this.out = a; } }
    return (this.ledge = at);
  }
  /** Comes in over the ledge, and lets itself down on beating wings. */
  private approach() {
    const { m, g } = this, b = m.body, { ledge, home } = this;
    if (!ledge || --this.left <= 0) { this.turn('round', 100); return; }
    const [x, y, z] = ledge, flat = Math.hypot(x - b.x, z - b.z), over = b.y - y;
    if (flat > 7 || over < -1 || over > 24) { this.fly(x, Math.max(y + 7, Math.min(home![1] + 10, y + flat * 0.4)), z, flat < 28 ? 6.5 : m.spec.walk, 0.07); return; }
    this.pace *= 0.9;
    b.vx += (clamp((x - b.x) * 0.07, -0.26, 0.26) - b.vx) * 0.25; b.vz += (clamp((z - b.z) * 0.07, -0.26, 0.26) - b.vz) * 0.25;
    b.vy += ((flat < 1.6 ? -Math.min(0.16, 0.05 + over * 0.05) : clamp((y + 3 - b.y) * 0.1, -0.16, 0.16)) - b.vy) * 0.2;
    m.yaw += clamp(angleDelta(m.yaw, m.foe ? Math.atan2(m.foe.body.x - b.x, m.foe.body.z - b.z) : this.out), -0.05, 0.05);
    this.shift();
    if (b.y > y + 0.03 || flat > 1.7) { b.y = Math.max(b.y, y); return; }
    b.put(x, y, z);
    b.vx = b.vy = b.vz = 0;
    this.sore = this.gasps = this.bored = this.gasp = 0;
    for (let i = 0; i < 5; i++) g.fx.dust(b.x + g.rng.range(-2, 2), b.y, b.z + g.rng.range(-2, 2), g.get(Math.floor(x), y - 1, Math.floor(z)) || B.STONE, 6);
    g.audio.play('boom', b.x, b.y, b.z, 0.3);
    this.turn('perch', m.foe ? 26 : g.rng.int(500, 1100));
  }
  private perch() {
    const { m, g } = this, b = m.body, { foe, body: { y } } = m, ground = this.top(b.x, b.z);
    b.vx = b.vy = b.vz = 0; b.onGround = true;
    m.sits = true;
    if (Math.abs(ground - y) > 1.5) { this.ledge = null; this.sought = -1e9; this.takeOff(); return; } // somebody has dug it away, or built something on it
    const sleepy = !foe && (g.isNight || this.naps) && !this.warned;
    m.graze = clamp(m.graze + (sleepy ? 0.02 : -0.06), 0, 1);
    if (!foe) {
      m.swell *= 0.85;
      m.yaw += clamp(angleDelta(m.yaw, this.out), -0.02, 0.02);
      if (sleepy) { if (this.asleep && (g.tick + m.id) % 70 === 0) { const [hx, hy, hz] = this.muzzle; g.fx.smoke(hx, hy, hz, 2, 0.8); } if (!g.isNight && --this.left <= 0) { this.naps = false; this.left = 200; } return; }
      if (m.look <= 0 && g.rng.chance(0.03)) m.watch(b.x + g.rng.range(-20, 20), b.y + g.rng.range(-6, 8), b.z + g.rng.range(-20, 20), g.rng.int(30, 90));
      if (--this.left <= 0) this.takeOff();
      return;
    }
    const f = foe.body, [hx, hy, hz] = this.muzzle, far = Math.hypot(f.x - hx, f.y + f.h * 0.6 - hy, f.z - hz);
    if (this.sore > SORE || this.gasps >= GASPS || (this.bored = far < 11 || this.gasp ? 0 : this.bored + 1) > 150) { this.takeOff(); return; }
    m.watch(f.x, f.y + 1, f.z);
    m.yaw += clamp(angleDelta(m.yaw, Math.atan2(f.x - b.x, f.z - b.z)), -0.034, 0.034);
    if (far < 3.1 && !m.cooldown && !m.strike && !this.gasp) { m.begin(16); m.cooldown = 34; }
    m.swell = clamp(m.swell + (this.gasp > 4 ? 0.14 : -0.10), 0, 1);
    if (this.gasp) { this.breathe([hx, hy, hz], foe); return; }
    this.left = Math.min(this.left, 34) - 1; // its rest is over
    if (this.left > 0 || far > 11) return;
    this.gasp = 72;
    m.say('howl');
  }
  /** A jet of it out of the open mouth, for three seconds; what does not burn off lies on the ground for a while. */
  private breathe([x, y, z]: Spot, foe: Being) {
    const { m, g } = this, f = foe.body, t = --this.gasp, a = m.yaw + m.headYaw, down = clamp(Math.atan2(y - f.y - f.h * 0.3, Math.max(2, Math.hypot(f.x - x, f.z - z))), -0.5, 1.0), c = Math.cos(down), dx = Math.sin(a) * c, dy = -Math.sin(down), dz = Math.cos(a) * c;
    if (t < 60 && t > 2 && t % 2 === 0) g.fx.breath(x + dx * 0.7, y + dy * 0.7 - 0.1, z + dz * 0.7, dx * 13, dy * 13, dz * 13);
    if (t === 60) g.audio.play('blast', x, y, z, 0.35);
    if (t < 60 && t % 12 === 0) g.audio.play('ember', x, y, z, 1);
    if (t < 56 && t % 20 === 10) for (const q of [...g.people, ...(isMob(foe) ? [foe] : [])]) {
      const b = q.body, vx = b.x - x, vy = b.y + b.h * 0.5 - y, vz = b.z - z, d = Math.hypot(vx, vy, vz) || 1;
      if (!this.fair(q) || d > 11 || (vx * dx + vy * dy + vz * dz) / d < (d < 3 ? 0.6 : 0.9) || !clear(g.get, x, y, z, b.x, b.y + b.h * 0.7, b.z)) continue;
      if (isMob(q)) q.hurt(3, m, null, 0, { kind: 'magic' }); else q.hurt(3, 'the breath of a dragon', { through: true, kind: 'magic' });
    }
    if (t) return;
    const far = Math.min(8, raycast(g.get, x, y, z, dx, dy, dz, 9)?.t ?? 7);
    g.mobs.giants.cloud(x + dx * far, y + dy * far, z + dz * far, 2.6, 110);
    this.gasps++;
    this.left = 34;
  }
  private takeOff() { const { m, g } = this, b = m.body; m.sits = false; m.say('alert'); g.audio.play('flap', b.x, b.y + 2, b.z, 1); this.pace = 0.12; this.turn('leave', 34); }
  private leave() {
    const { m } = this, b = m.body, s = Math.sin(m.yaw), c = Math.cos(m.yaw);
    this.pace = Math.min(0.5, this.pace + 0.012);
    b.vy += (0.34 - b.vy) * 0.2; b.vx = s * this.pace; b.vz = c * this.pace;
    this.shift();
    b.y = Math.max(b.y, this.top(b.x, b.z) + 0.4);
    if (--this.left <= 0) this.turn('round', m.foe ? this.g.rng.int(30, 70) : this.g.rng.int(900, 2000));
  }
  override land() {
    const { m, g } = this, [x, y, z] = this.muzzle;
    if (this.perched) for (const q of [...g.people, ...(m.foe && isMob(m.foe) ? [m.foe] : [])]) { const f = q.body; if (this.fair(q) && Math.hypot(f.x - x, f.y + f.h * 0.6 - y, f.z - z) < 3.3) this.maul(q, 10, 0.7); }
  }

  // ------------------------------------------------------------ its end

  override fell(by: Being | null) {
    const { m, g } = this, b = m.body;
    this.victor = by && !isMob(by) ? by : g.nearest(b);
    m.sits = false;
    if (this.eyrie) g.mobs.giants.fallen(this.eyrie);
  }
  /** It rises once more, comes apart in light, and leaves what it lived by to whoever has beaten it, and wings to everybody who helped. */
  override passing(tick: number) {
    const { m, g } = this, b = m.body, r = g.rng, last = m.spec.dying!, at = (): Spot => this.place(r.range(-3.5, 3.5), r.range(0.8, 2.6), r.range(-3.5, 4.2));
    m.ask();
    m.graze *= 0.9; m.swell *= 0.9;
    b.onGround = false;
    b.y += 0.055 * Math.min(1, tick / 40);
    m.yaw += 0.007;
    if (tick % 3 === 0) { const [x, y, z] = at(); g.fx.sparkle(x, y, z, 3, ROSE); }
    if (tick % 16 === 0) { const [x, y, z] = at(); g.fx.burst(x, y, z, [1.0, 0.30, 0.70]); g.audio.play('boom', x, y, z, 0.35 + 0.4 * (tick / last)); }
    if (tick % 60 === 20) m.say('death');
    const who = this.victor && !this.victor.dead && m.near(this.victor.body) < 120 ? this.victor.body : null, [lx, ly, lz] = who ? [who.x, who.y, who.z] : this.ledge ?? [b.x, this.top(b.x, b.z), b.z];
    if (tick > last - 66 && tick % 6 === 0) g.things.shed(lx + r.range(-2, 2), ly + 4, lz + r.range(-2, 2), this.last ? Math.round(g.sim.gates.fight.reward / 11) : 100);
    if (tick !== last - 4) return;
    g.fx.blast(b.x, b.y + 1.5, b.z, 3);
    g.audio.play('blast', b.x, b.y, b.z, 1);
    g.things.drop(lx, ly + 2.6, lz, { key: 'dragon_heart', n: 1 }, [0, 0.05, 0]);
    for (const p of g.people) {
      if (p !== this.victor && !this.brave.has(p.name)) continue;
      const [x, y, z] = !p.dead && m.near(p.body) < 120 ? [p.body.x, p.body.y, p.body.z] : [lx, ly, lz];
      g.things.drop(x + 0.35, y + 2.6, z, { key: WINGS, n: 1 }, [0, 0.05, 0]);
      p.hear(`The dragon is no more. ${p === this.victor ? 'Its heart falls down to you, still glowing, and with it' : 'Down to you fall'} elytra, wings of your own`);
    }
  }
  override save(): Record<string, number> | null { const h = this.home; return h && !this.eyrie ? { x: h[0], y: h[1], z: h[2] } : null; }
  override resume(s: Record<string, number>) { if ([s.x, s.y, s.z].every(Number.isFinite)) this.home = [s.x!, s.y!, s.z!]; }
}

export const GIANT_WITS: Record<string, new (m: Mob, g: Stage) => Wit> = { barrow_king: King, dragon: Dragon };
