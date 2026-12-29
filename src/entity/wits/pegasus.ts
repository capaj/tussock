import { angleDelta, clamp } from '../../core/math.ts';
import type { Stack } from '../../game/inventory.ts';
import { holds } from '../../game/items.ts';
import { free, moveBy, sense } from '../../game/physics.ts';
import type { Person, Stage, Steer } from '../../game/stage.ts';
import * as B from '../../world/blocks.ts';
import { Biome, habitat } from '../../world/gen/biomes.ts';
import type { Deed } from '../mobs.ts';
import { called } from '../species.ts';
import { Flyer, type Being, type Spot } from '../wit.ts';

/** The one thing that wins it over, and how much each of them makes it trust people, of 100. */
const LURE = 'sky_apple';
const TRUST = [20, 35] as const;
/** What does a tame one good, and how much of its health that brings back. */
const HEALS: Record<string, number> = { wheat: 2, apple: 4, carrot: 4, golden_carrot: 5, aurora_apple: 12, [LURE]: 40 };
/** Metres from which on a wild one minds somebody, half as many if they sneak, and from which on it notices what it cannot resist. */
const WARY = 9, KEEN = 24;
/** Ticks for which it forgets to be shy after it got some of that. */
const CALM = 1200;
/** Days for which a wild one stays where it has come down. */
const VISIT = 3;
/** Metres per second in the air when it goes where it wants to, and how high above a place it still is when it starts to come down there. */
const WING = 12, HIGH = 12;
/** Ticks after which it no longer looks for the place it wanted to come down at. */
const TIRED = 700;
/** Height of it and of whoever sits on it. */
const TALL = 2.65;
/** Radians by which it can turn in a tick with somebody on its back, and how fast it sinks when they want it to come down. */
const WHEEL = 0.13, SINK = 0.42;
/** Up to where its wings carry it. */
const ROOF = 250;

/** Ground on which it comes down, and what there is instead of grass high up in the fells. */
const MEADOW = new Set<number>([B.TURF, B.MOSS, B.LITTER, B.SNOWTURF, B.DIRT]), FELL = new Set<number>([B.SNOW, B.STONE]);
/** A place around there where it could come down: grass under the open sky, with room for its wings. A ledge does as well up there. */
export function meadow(g: Stage, x: number, z: number, reach: number): Spot | null {
  for (let i = 0; i < 20; i++) {
    const X = Math.floor(x + g.rng.range(-reach, reach)), Z = Math.floor(z + g.rng.range(-reach, reach)), y = g.world.loaded(X, Z) ? g.world.topSolid(X, Z) + 1 : 0;
    if (y < 2 || y > 199) continue;
    const on = g.get(X, y - 1, Z) & 255, high = habitat(g.world.biomeAt(X, Z)) === Biome.Alpine;
    if ((MEADOW.has(on) || (high && FELL.has(on))) && free(g.get, X + 0.5, y + 0.6, Z + 0.5, high ? 2.4 : 3.4, 2.4)) return [X + 0.5, y, Z + 0.5];
  }
  return null;
}

/**
 * A horse with wings. A wild one takes to the air as soon as somebody comes too close, and is gone after a few days. Only an apple that tastes
 * of the sky brings it down to people. Once it trusts somebody it lives like any other horse, but under a saddle the sky is open to it.
 */
export class Pegasus extends Flyer {
  protected override agile = 0.08;
  protected override turns = 0.09;
  protected override ease = 0.07;
  /** On a rope it goes on its feet. */
  override readonly nimble = false;
  /** Where it is about to come down, null = it stands on its feet; and for how many ticks it has been in the air. */
  private down: Spot | null = null;
  private aloft = 0;
  /** The day on which it flies on, 0 = it stays; and whether it is on its way. */
  private until = 0;
  private off = false;
  /** Ticks for which it minds nobody. */
  private calm = 0;
  /** Whom it has already shown its back to, and when. */
  private readonly shown = new WeakMap<Person, number>();
  /** Whoever sat on it a moment ago. */
  private last: Person | null = null;
  // Under a rider, on their own computer: who that is, whether its wings carry the two of them, and for how many ticks they have been looking up while they pressed on.
  private pilot: Person | null = null;
  private wing = false;
  private eager = 0;

  /** Is it in the air of its own accord? */
  get flies() { return !!this.down || this.off; }
  override get afield() { return this.off || (this.until > 0 && !!this.down); }

  override pulse() {
    const { m } = this;
    if (this.calm) this.calm--;
    if ((this.last = m.rider)) { this.down = null; this.off = false; }
  }

  // ------------------------------------------------------------ on its own

  protected override open(x: number, y: number, z: number) {
    const { g, m } = this, { w, h } = m.body, low = y - h / 2;
    return free(g.get, x, low - 0.1, z, w + 0.3, h + 0.3) && B.KIND[g.get(Math.floor(x), Math.floor(low - 0.4), Math.floor(z)) & 255] !== 4;
  }
  /** Comes out of the sky, and has a look around for some days. */
  visit(to: Spot) { this.until = this.g.days + VISIT; this.soar(to); }
  /** Takes to the air, and comes down again there. */
  private soar(to: Spot | null) {
    const { m } = this, b = m.body;
    this.down = to; this.goal = null; this.aloft = 0;
    m.appease();
    m.fear = 0; m.sits = false;
    if (b.onGround || b.wet > 0.2) b.vy = 0.46;
  }
  /** Flies off to where it has its peace from somebody. Returns whether there is such a place. */
  private bolt(from: { x: number; z: number }): boolean {
    const { m, g } = this, b = m.body, r = g.rng, away = Math.atan2(b.z - from.z, b.x - from.x);
    if (this.flies || g.tethers.of(m)) return this.flies;
    for (let i = 0; i < 6; i++) {
      const a = away + r.range(-0.5, 0.5) * (1 + i * 0.7), d = r.range(26, 40), to = meadow(g, b.x + Math.cos(a) * d, b.z + Math.sin(a) * d, 7);
      if (to && Math.hypot(to[0] - from.x, to[2] - from.z) > WARY + 7) { this.soar(to); m.say('alert'); return true; }
    }
    return false;
  }
  override live(): number {
    const { m, g } = this;
    if (m.owner !== null || g.tethers.of(m)) return m.live();
    const near = g.people.filter((p) => !p.dead && this.dist(p) < KEEN), who = near.find((p) => holds(p, (k) => k === LURE));
    if (who) { // it cannot resist that
      const f = who.body, d = this.dist(who);
      m.fear = 0;
      m.watch(f.x, who.eyeY, f.z);
      if (d < 2.5) { m.halt(); return 0; }
      this.follow(f.x, f.y, f.z);
      return d > 9 ? m.spec.run * 0.7 : m.spec.walk * 1.6;
    }
    const pest = this.calm || !this.beat ? undefined : near.find((p) => !p.creative && this.dist(p) < (p.sneaking ? WARY / 2 : WARY) && this.sees(p));
    if (pest) {
      if (g.tick - (this.shown.get(pest) ?? -1e9) > 2400) { this.shown.set(pest, g.tick); pest.hear('The pegasus will not let anybody come close. They say it cannot resist a sky apple'); }
      if (!this.bolt(pest.body)) m.scare(pest.body.x, pest.body.z, 50);
      return m.spec.run;
    }
    if (this.until && g.days >= this.until && g.sunny && !this.calm) { this.off = true; m.stray = true; this.soar(null); m.say('idle'); return 0; }
    return m.live();
  }
  override struck(by: Being): boolean { return this.m.owner === null && this.bolt(by.body); }

  /** Only goes through the air when it has somewhere to go. Otherwise it is a horse. */
  override move(): boolean { return this.flies && super.move(); }
  protected rove() {
    const { m, g } = this, b = m.body;
    m.graze *= 0.8;
    this.aloft++;
    if (this.off) {
      const [x, y, z] = (this.goal ??= [b.x + Math.cos(m.seed * 6.28) * 300, Math.min(b.y + 130, ROOF), b.z + Math.sin(m.seed * 6.28) * 300]);
      this.steer(x, y, z, WING);
      return;
    }
    const to = this.down!, [x, y, z] = to, flat = Math.hypot(x - b.x, z - b.z);
    if ((b.onGround && this.aloft > 12 && (flat < 4 || this.aloft > TIRED)) || (b.wet > 0.4 && this.aloft > 40)) { this.down = null; b.vx *= 0.6; b.vz *= 0.6; m.wander(6); return; } // a few steps, and it is a horse again
    if (this.aloft > TIRED) { b.vx *= 0.95; b.vz *= 0.95; b.vy += (-0.16 - b.vy) * 0.1; moveBy(g.get, b, b.vx, b.vy, b.vz); return; } // wherever that is
    this.steer(x, y + b.h / 2 + Math.min(HIGH, Math.max(0, flat - 3) * 0.55), z, clamp(flat * 0.9, 3.5, WING));
    if (b.hitSide) b.vy = Math.max(b.vy, 0.24);
    if (this.stuck > 2) { this.stuck = 0; b.vy = Math.max(b.vy, 0.3); this.down = meadow(g, b.x, b.z, 24) ?? to; } // there are trees in the way: somewhere else, then
  }

  // ------------------------------------------------------------ with somebody on its back

  /**
   * On the ground it goes like any other horse. It takes off with a leap, where its rider looks when that is the sky, and by itself when there is
   * no ground left under its hooves. In the air ahead means where they look, up and down as well. It comes down wherever they point it at the ground.
   */
  override drive(s: Steer | null): boolean {
    const { m, g } = this, b = m.body, up = s && m.rider ? m.rider.gaze[1] : 0, ahead = s ? clamp(s.forward, -0.4, 1) : 0, side = s ? s.strafe * 0.4 : 0;
    if (this.pilot !== m.rider) { this.pilot = m.rider; this.wing = !b.onGround && b.fallen > 1; this.eager = 0; }
    if (!this.wing) {
      const firm = b.onGround || b.wet > 0.4;
      this.eager = firm && ahead > 0.3 && up > 0.5 ? this.eager + 1 : 0;
      if (s && firm && (s.leap || this.eager > 6)) {
        const sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
        b.vy = 0.5; b.vx += sin * 0.1 * ahead; b.vz += cos * 0.1 * ahead;
        g.fx.dust(b.x, b.y, b.z, g.get(Math.floor(b.x), Math.floor(b.y - 0.2), Math.floor(b.z)), 10);
        g.fx.feathers(b.x, b.y + 1.3, b.z, 2, 'hen');
        g.audio.step(B.BLOCKS[g.get(Math.floor(b.x), Math.floor(b.y - 0.2), Math.floor(b.z)) & 255]!.sound, b.x, b.y, b.z, 0.6);
      } else if (firm || b.fallen < 1.8) return false;
      this.wing = true;
    }
    b.px = b.x; b.py = b.y; b.pz = b.z;
    sense(g.get, b, 0.004);
    if (s) m.yaw += clamp(angleDelta(m.yaw, s.yaw + Math.PI), -WHEEL, WHEEL);
    const sin = Math.sin(m.yaw), cos = Math.cos(m.yaw), flat = Math.sqrt(Math.max(0, 1 - up * up)), room = this.height(8), v = m.soaring * (1 - (up > 0 ? 0.55 - (0.2 * m.gift[1]) / 255 : 0.3) * up);
    let wx = (sin * ahead * flat - cos * side) * v, wy = up * ahead * v, wz = (cos * ahead * flat + sin * side) * v;
    if (s?.leap) wy = Math.max(wy, 0.34); else if (s?.sink) wy = -SINK; else if (Math.abs(ahead) + Math.abs(side) < 0.05 && room < 1.5) wy = -0.12; // whoever hovers just above the ground wants to be there
    if (!g.world.loaded(Math.floor(b.x + wx * 16), Math.floor(b.z + wz * 16))) { wx = wz = 0; b.vx *= 0.7; b.vz *= 0.7; } // waits until there is something to fly over
    if (b.y > ROOF - 6) wy = Math.min(wy, (ROOF - b.y) * 0.05);
    b.vx += (wx - b.vx) * 0.13; b.vz += (wz - b.vz) * 0.13; b.vy += (wy - b.vy) * 0.16;
    const soft = -0.1 - 0.09 * room; // spreads its wings against the air before it touches the ground
    if (room < 8 && b.vy < soft) b.vy += (soft - b.vy) * 0.6;
    // whoever sits on it needs room as well
    const { h } = b;
    if (m.rider && free(g.get, b.x, b.y, b.z, b.w, TALL)) b.h = TALL;
    moveBy(g.get, b, b.vx, b.vy, b.vz);
    b.h = h;
    if (b.hitSide && ahead > 0.1 && up > -0.35 && !s?.sink) b.vy = Math.max(b.vy, 0.26); // over whatever is in the way
    if ((b.onGround && !s?.leap) || (b.wet > 0.6 && b.vy < 0.1 && !s?.leap)) { this.wing = false; m.urge = clamp(Math.hypot(b.vx, b.vz) / (m.top / 20), 0, 1); }
    b.fallen = b.landed = 0;
    return true;
  }
  /** Whoever loses it up there comes down softly. */
  override fell() { if (this.last && !this.m.body.onGround) this.last.dose({ effect: 'drift', level: 1, ticks: 400 }, 1, called(this.m.kind)); }

  // ------------------------------------------------------------ trust

  override accepts(key: string): Deed | null | undefined {
    const { m } = this;
    if (m.owner === null) return m.bears || m.dead ? null : key === LURE ? 'tame' : key in HEALS ? 'give' : null;
    return key in HEALS && m.hp < m.full - 0.01 ? 'heal' : undefined;
  }
  override given(deed: Deed, s: Stack | null, who: Person): boolean {
    const { m, g } = this, b = m.body, r = g.rng;
    if (deed !== 'tame' && deed !== 'give' && deed !== 'heal') return false;
    g.audio.play('eat', b.x, b.y + b.h, b.z, 0.5);
    if (deed === 'heal') { m.hp = Math.min(m.full, m.hp + (HEALS[s?.key ?? ''] ?? 0)); g.fx.fond(b.x, b.y + b.h, b.z); return true; }
    if (deed === 'give') { g.fx.smoke(b.x, b.y + b.h, b.z, 4); who.hear('The pegasus eats it, but that does not win it over. It would have to be a sky apple'); return true; }
    this.calm = CALM; this.until = 0; m.stray = false; // from now on it stays
    m.temper = Math.min(100, m.temper + r.int(...TRUST));
    if (r.range(0, 100) < m.temper) m.befriend(who);
    else { g.fx.fond(b.x, b.y + b.h, b.z); m.say('idle'); who.hear('The pegasus takes the sky apple and does not shy away any more. Another one may win it over'); }
    return true;
  }
  /** It stands up and spreads its wings. */
  override won(who: Person): boolean {
    const { m } = this;
    m.begin(30);
    m.say('alert');
    who.hear('The pegasus trusts you now. Under a saddle it takes you wherever you look, up into the sky as well');
    return true;
  }
  override save() { return this.until ? { until: this.until } : null; }
  override resume(s: Record<string, number>) { this.until = s.until ?? 0; if (this.until && this.g.days > this.until) this.m.lost = true; } // has long flown on
}
