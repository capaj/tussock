import { angleDelta, clamp } from '../core/math.ts';
import { holds } from '../game/items.ts';
import { clear, moveBy, sense } from '../game/physics.ts';
import { FACING, unX, unY, unZ } from '../game/places.ts';
import type { Person, Stage } from '../game/stage.ts';
import * as B from '../world/blocks.ts';
import { Airway } from './airway.ts';
import { TALL, bloomOf, type Cell } from './meadow.ts';
import type { Mob } from './mobs.ts';

/** Metres a tick: on its way, and after somebody. */
const CRUISE = 0.115, CROSS = 0.23;
/** Ticks at the flowers until its legs are full, and how long it looks for some before it goes home with nothing. */
const GATHER = 400, PATIENCE = 2400;
/** Plants it helps along on one way home. */
const GIFTS = 10;
/** Ticks it takes to crawl through the entrance. */
const DOOR = 9;
const isMob = (q: Mob | Person): q is Mob => 'kind' in q;
/** Where the entrance of a home is, how far it is up, and which way it faces. */
export const entrance = (v: number): [up: number, x: number, z: number] => { const f = FACING[(v >> 8) & 3]!; return [(v & 255) === B.HIVE ? 0.27 : 0.47, f[0], f[1]]; };

/** What goes on in the head of a honeybee: flowers, the way home, and whoever annoys it. */
export class Bee {
  /** The place of the nest or hive it lives in. */
  home: number | null = null;
  /** Ticks left to live without a sting, 0 = still has it. */
  stung = 0;
  /** Passes through the entrance: which way, for how many ticks, and whether it comes out. */
  private door: { x: number; z: number; left: number; out: boolean } | null = null;
  private flower: Cell | null = null;
  /** Ticks of work done, and those until it tries the next flower. */
  private work = 0;
  private hop = 0;
  private gifts = 0;
  /** Ticks since it left home. */
  private away = 0;
  /** Ticks before it looks for flowers, or for a home, again. */
  private wait = 0;
  private search = 0;
  private goal: [number, number, number] | null = null;
  private bored = 0;
  /** Its way around houses, and a point it flies to first where it knows none. */
  private readonly airway = new Airway(1200);
  private detour: [number, number, number] | null = null;
  private left = 0;
  private best = Infinity;
  private stuck = 0;
  private readonly m: Mob;
  private readonly g: Stage;
  constructor(m: Mob, g: Stage) { this.m = m; this.g = g; this.wait = g.rng.int(0, 60); }

  /** Comes out of its home. */
  emerge(x: number, z: number) { this.door = { x, z, left: DOOR, out: true }; this.away = 0; this.work = 0; this.flower = null; this.wait = this.g.rng.int(10, 50); }

  tick() {
    const { m, g } = this, b = m.body, r = g.rng;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    if (this.door) { this.pass(this.door); return; }
    if (!g.world.loaded(Math.floor(b.x), Math.floor(b.z))) return;
    if (this.stung && --this.stung === 0) { m.hurt(99, null, null, 0); return; }
    sense(g.get, b, 0.004);
    if (b.wet > 0.1) { b.vy += 0.05; if (g.tick % 20 === 0) m.hurt(1, null, null, 0); }
    this.away++;
    if (this.wait) this.wait--;
    if (this.search) this.search--;
    const sits = this.live();
    m.swell += ((sits ? 0 : 1) - m.swell) * 0.4;
    m.graze += ((sits ? 1 : 0) - m.graze) * 0.25;
    if (m.laden && !sits && r.chance(0.05)) this.bless();
  }

  /** Returns whether it sits on a flower. */
  private live(): boolean {
    const { m, g } = this, b = m.body, r = g.rng;
    if (m.foe && m.anger) { this.chase(m.foe); return false; }
    if (m.fear) { if (!this.goal || this.bored < 0) this.dream(b.x, b.z, 14); this.toGoal(CROSS * 0.8); return false; }
    const rope = g.tethers.of(m);
    if (rope) { // on a string like a kite
      const to = g.tethers.place(rope.a === m ? rope.b : rope.a);
      if (Math.hypot(to.x - b.x, to.y - b.y, to.z - b.z) > 2.6) { this.goal = null; this.fly(to.x, to.y + 0.5, to.z, CRUISE * 1.6); return false; }
      if (!this.goal) this.dream(to.x, to.z, 2);
      this.toGoal(CRUISE * 0.6);
      return false;
    }
    if (m.love) {
      const mate = g.mobs.list.find((q) => q !== m && q.kind === 'bee' && q.love > 0 && !q.dead && Math.hypot(q.body.x - b.x, q.body.y - b.y, q.body.z - b.z) < 10);
      if (mate) { if (this.fly(mate.body.x, mate.body.y + 0.2, mate.body.z, CRUISE) < 0.7 && m.love < 560) m.breed(mate); return false; }
    }
    const host = g.people.find((q) => !q.dead && holds(q, (key) => m.spec.likes.includes(key)) && Math.hypot(q.body.x - b.x, q.body.y - b.y, q.body.z - b.z) < 9);
    if (host) { // dances around whoever carries flowers
      const a = g.tick * 0.045 + m.seed * 6.28, to = host.body;
      this.flower = null;
      if (this.fly(to.x + Math.cos(a) * 1.35, host.eyeY - 0.25 + Math.sin(g.tick * 0.07 + m.seed * 9) * 0.3, to.z + Math.sin(a) * 1.35, CRUISE * 1.15) < 1.6) this.best = Infinity; // never quite there, but nothing is in its way
      return false;
    }
    if (m.laden || this.away > PATIENCE || g.dim > 3 || g.weather.wet) {
      this.flower = null;
      if (this.homeward()) return false;
    } else if (this.forage()) return this.hop > 0;
    if (!this.goal || --this.bored < 0) { const h = this.home; this.dream(h === null ? b.x : unX(h) + 0.5, h === null ? b.z : unZ(h) + 0.5, h === null ? 9 : 13); }
    this.toGoal(CRUISE * (0.6 + 0.4 * r.next()));
    return false;
  }

  // ------------------------------------------------------------ the way home

  /** Returns false when it has none and finds none. */
  private homeward(): boolean {
    const { m, g } = this, b = m.body, { hives } = g.sim;
    let h = this.home;
    if (h !== null && g.world.loaded(unX(h), unZ(h)) && !B.HOMES.has(g.get(unX(h), unY(h), unZ(h)) & 255)) h = this.home = null;
    if (h === null) {
      if (this.search) return false;
      this.search = 100;
      h = this.home = hives.vacant(b.x, b.y, b.z, 22);
      if (h === null) return false;
    }
    const x = unX(h), y = unY(h), z = unZ(h);
    if (!g.world.loaded(x, z)) { this.fly(x + 0.5, Math.max(b.y, y), z + 0.5, CRUISE); return true; }
    if (!hives.room(h) || (this.stung && g.rng.chance(0.02))) { if (g.rng.chance(1 / 160)) this.home = null; return false; }
    const [up, fx, fz] = entrance(g.get(x, y, z)), d = this.fly(x + 0.5 + fx * 0.76, y + up, z + 0.5 + fz * 0.76, CRUISE);
    if (d < 0.2) this.door = { x: -fx, z: -fz, left: DOOR, out: false };
    return true;
  }
  /** Crawls in or out, right through what would otherwise stop it. */
  private pass(d: { x: number; z: number; left: number; out: boolean }) {
    const { m, g } = this, b = m.body, h = this.home;
    b.x += d.x * 0.062; b.z += d.z * 0.062;
    b.vx = d.x * 0.05; b.vy = 0; b.vz = d.z * 0.05;
    m.yaw += clamp(angleDelta(m.yaw, Math.atan2(d.x, d.z)), -0.5, 0.5);
    m.swell = 1; m.graze = 0;
    if (--d.left > 0) return;
    this.door = null;
    if (d.out) return;
    if (h !== null && g.sim.hives.enter(h, m)) { m.lost = true; return; }
    this.door = { x: -d.x, z: -d.z, left: DOOR, out: true }; // somebody was quicker, or it is gone
  }
  /** Dust from its legs falls on what grows below. */
  private bless() {
    const { m, g } = this, b = m.body, x = Math.floor(b.x), z = Math.floor(b.z);
    if (this.gifts >= GIFTS) return;
    for (let y = Math.floor(b.y); y > b.y - 4; y--) {
      const v = g.get(x, y, z), id = v & 255, s = v >> 8;
      if ((id === B.WHEAT && s < 7) || (id === B.BERRYBUSH && s < 3)) { g.world.set(x, y, z, B.voxel(id, s + 1)); g.fx.sparkle(x + 0.5, y + 0.5, z + 0.5, 8, [1.5, 1.1, 0.3]); this.gifts++; return; }
      if (B.SOLID[id]) return;
    }
  }

  // ------------------------------------------------------------ flowers

  /** Looks for flowers and works at them. Returns false when there is nothing to do. */
  private forage(): boolean {
    const { m, g } = this, b = m.body, r = g.rng;
    if (!this.flower) {
      if (this.wait) return false;
      const all = g.flock.meadow.near(b.x, b.y, b.z, 18, g.tick);
      if (!all.length) { this.wait = r.int(60, 140); return false; }
      this.flower = this.pick(all, b.x, b.z, 7);
    }
    const [x, y, z] = this.flower, kind = bloomOf(g.get(x, y, z));
    if (kind < 0) { this.flower = null; this.hop = 0; return false; }
    const X = x + 0.5, Y = y + TALL[kind]!, Z = z + 0.5;
    if (this.hop > 0) { // its head in the blossom
      this.hop--;
      b.vx = (X - b.x) * 0.3; b.vy = (Y - b.y) * 0.3; b.vz = (Z - b.z) * 0.3;
      b.x += b.vx; b.y += b.vy; b.z += b.vz;
      m.yaw += Math.sin(g.tick * 0.045 + m.seed * 40) * 0.035;
      if (++this.work >= GATHER) { m.laden = true; this.work = this.gifts = this.hop = 0; this.flower = null; this.goal = null; return true; }
      if (!this.hop) { const next = g.flock.meadow.near(b.x, b.y, b.z, 6, g.tick).filter((f) => f[0] !== x || f[2] !== z); if (next.length) this.flower = this.pick(next, b.x, b.z, 3); }
      return true;
    }
    if (this.fly(X, Y + b.h / 2, Z, CRUISE * 0.9) < 0.16) this.hop = r.int(70, 150);
    else if (this.stuck > 6) { this.flower = null; this.wait = 40; this.stuck = 0; } // there is no way to it
    return true;
  }
  /** One of a few, the closer the better. */
  private pick(all: readonly Cell[], x: number, z: number, n: number): Cell {
    const r = this.g.rng;
    let best = all[0]!, d = Infinity;
    for (let i = 0; i < n; i++) { const f = all[r.int(0, all.length - 1)]!, k = Math.hypot(f[0] + 0.5 - x, f[2] + 0.5 - z) * r.range(0.6, 1.4); if (k < d) { d = k; best = f; } }
    return best;
  }

  // ------------------------------------------------------------ somebody it does not like

  private chase(foe: Mob | Person) {
    const { m, g } = this, b = m.body, f = foe.body, r = g.rng;
    if (this.stung || g.peaceful || foe.dead || (!isMob(foe) && foe.creative) || Math.hypot(f.x - b.x, f.y - b.y, f.z - b.z) > 40 || f.wet > f.h) { m.foe = null; m.anger = 0; return; }
    this.flower = null; this.hop = 0;
    this.fly(f.x + Math.sin(g.tick * 0.33 + m.seed * 50) * 0.2, f.y + f.h * 0.72, f.z + Math.cos(g.tick * 0.29 + m.seed * 70) * 0.2, CROSS);
    if (this.wait || Math.hypot(f.x - b.x, f.z - b.z) > f.w / 2 + 0.45 || b.y + b.h < f.y || b.y > f.y + f.h + 0.3) return;
    const from: [number, number] = [b.x, b.z], venom = { effect: 'venom', level: 1, ticks: 200 } as const;
    this.wait = 12;
    if (isMob(foe)) { if (!foe.hurt(2, m, from, 0.15)) return; foe.dose(venom, 1, m); } else { if (!foe.hurt(2, 'a bee', { from, push: 0.15 })) return; foe.dose(venom, 1, 'a bee'); }
    g.audio.play('sting', b.x, b.y + 0.2, b.z, 0.7);
    // the sting stays where it is
    this.stung = r.int(300, 1200);
    m.foe = null; m.anger = 0; m.fear = 60; this.goal = null;
  }

  // ------------------------------------------------------------ wings

  /** Thinks of somewhere to go. */
  private dream(x: number, z: number, reach: number) {
    const { g } = this, b = this.m.body, r = g.rng;
    this.bored = r.int(50, 160);
    for (let i = 0; i < 6; i++) {
      const X = Math.floor(x + r.range(-reach, reach)), Z = Math.floor(z + r.range(-reach, reach));
      for (let y = Math.floor(b.y) + 3; y > b.y - 7; y--) {
        const under = g.get(X, y - 1, Z) & 255;
        if (B.SOLID[g.get(X, y, Z) & 255]) continue;
        if (!B.SOLID[under] && under !== B.WATER) continue;
        this.goal = [X + 0.5, y + (under === B.WATER ? 1 : 0.5) + r.range(0, 1.9), Z + 0.5];
        return;
      }
    }
    this.goal = [b.x, b.y + 0.2, b.z];
  }
  private toGoal(speed: number) { const [x, y, z] = this.goal!; if (this.fly(x, y, z, speed) < 0.5 || this.stuck > 4) { this.goal = null; this.stuck = 0; } }

  /** One tick on the way to a place, around whatever stands there. Returns how far it is. */
  private fly(x: number, y: number, z: number, speed: number): number {
    const { m, g } = this, b = m.body, r = g.rng, mid = b.y + b.h / 2, far = Math.hypot(x - b.x, y - mid, z - b.z);
    const via = this.airway.via(g.get, b, x, y, z, g.tick);
    // no closer than a second ago? Then around it
    if (via) { this.best = Infinity; this.left = 0; this.detour = null; } else if (far < this.best - 0.25 || far > this.best + 6) { this.best = far; this.stuck = 0; this.left = 0; }
    else if (++this.left > 26) {
      this.left = 0; this.stuck++;
      let score = Infinity;
      for (let i = 0; i < 16; i++) {
        const a = r.range(0, 6.28), d = r.range(1, 5), px = b.x + Math.cos(a) * d, py = Math.max(1, mid + r.range(-1.5, 4)), pz = b.z + Math.sin(a) * d;
        if (!clear(g.get, b.x, mid, b.z, px, py, pz)) continue;
        const k = Math.hypot(x - px, y - py, z - pz) + (clear(g.get, px, py, pz, x, y, z) ? 0 : 9) + r.next();
        if (k < score) { score = k; this.detour = [px, py, pz]; }
      }
    }
    if (this.detour && (Math.hypot(this.detour[0] - b.x, this.detour[1] - mid, this.detour[2] - b.z) < 0.4 || r.chance(0.02))) { this.detour = null; this.best = far; }
    const [X, Y, Z] = via ?? this.detour ?? [x, y, z], dx = X - b.x, dy = Y - mid, dz = Z - b.z, d = Math.hypot(dx, dy, dz) || 1e-6, v = Math.min(speed, d * 0.24) / d;
    // never quite straight ahead
    const t = g.tick * 0.31 + m.seed * 60, sway = Math.sin(t) * Math.min(0.32, d * 0.12) * v;
    b.vx += (dx * v - dz * sway - b.vx) * 0.24; b.vz += (dz * v + dx * sway - b.vz) * 0.24;
    b.vy += (dy * v + Math.sin(t * 1.7) * Math.min(0.02, d * 0.01) - b.vy) * 0.24;
    if (b.hitSide && !this.detour) b.vy += 0.03; // over it
    const ahead = g.get(Math.floor(b.x + b.vx * 8), Math.floor(b.y - 0.3), Math.floor(b.z + b.vz * 8)) & 255;
    if (ahead === B.WATER || ahead === B.MAGMA) b.vy = Math.max(b.vy, 0.03); // never low over water
    moveBy(g.get, b, b.vx, b.vy, b.vz);
    b.fallen = b.landed = 0;
    if (Math.hypot(b.vx, b.vz) > 0.012) m.yaw += clamp(angleDelta(m.yaw, Math.atan2(b.vx, b.vz)), -0.28, 0.28);
    return far;
  }
}
