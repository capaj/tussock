import { BREWS, EFFECT, type EffectKey } from '../../game/potions.ts';
import type { Harm } from '../../game/stage.ts';
import type { Mob } from '../mobs.ts';
import { isMob, type Being } from '../wit.ts';
import { Raider } from './bandits.ts';
import { ally } from './folk.ts';

/** How far she throws, how many ticks lie between two flasks, how many of those pass between lifting her arm and letting go, and how long a potion lasts her. */
const THROWS = 10, EVERY = 60, LIFTS = 12, SWIGS = 32;
/** For how many ticks she has done enough for the band once she has turned to one of them, and at how little health they get something stronger. */
const TENDED = 200, FAINT = 4;
/**
 * Follows people until she is ten metres away, throws a flask every three seconds, and drinks something herself when she needs it. When she comes
 * along to a raid she looks after the band first. What she picks and how she throws it is as in the original.
 */
export class Witch extends Raider {
  protected override sight = 16;
  protected override prey = null; // she leaves settlers and their golems alone
  override at = 0.55;
  override readonly props = true; // nobody inherits the potion she is just drinking
  /** Ticks until the bottle is empty. */
  private sips = 0;
  /** She has somebody in view already. */
  private busy = false;
  /** Whom of the band she is about to throw something good at, and ticks until she looks for the next one. */
  private patient: Mob | null = null;
  private rest = 0;
  /** Somebody has hurt her, and she is after them. */
  private sore = false;
  /** Only those who came for a homestead are on their way; all others are at home where one meets them. */
  override get afield() { return this.raids && !this.leaves; }
  override live(): number {
    const { m } = this;
    if (this.sips) { if (!--this.sips) this.emptied(); } else { m.held = null; if (!m.strike) this.thirst(); }
    m.graze += ((this.sips ? 1 : 0) - m.graze) * 0.3;
    const pace = this.raids && !this.leaves && this.g.mobs.raids.raid?.band.includes(m) ? this.tend() : this.alone();
    if (!m.foe && !this.patient) this.busy = false;
    if (!this.sips) return pace;
    m.halt(); // she stands still for it
    return 0;
  }
  private alone(): number { this.patient = null; return super.live(); }
  /** Every ten seconds somebody of the band gets a flask from her, hurt or not. Until then she minds nobody but those who hurt her; people are next when there is nobody to look after. */
  private tend(): number {
    const { m, g } = this;
    if (this.rest) this.rest--;
    if (!m.foe) this.sore = false;
    if (this.sore || m.fear) return this.alone();
    const q = this.patient;
    if (q && (q.dead || q.lost || this.dist(q) > this.sight)) this.patient = null;
    if (!this.patient && !this.rest && (g.tick + m.id) % 5 === 0 && (this.patient = this.next())) { this.rest = TENDED; this.busy = false; }
    if (!this.patient && !this.rest) return super.live();
    if (m.foe) m.appease();
    return this.patient ? this.after(this.patient) : this.march();
  }
  /** The closest of the band that she can see. Other witches look after themselves. */
  private next(): Mob | null {
    const all = this.g.mobs.list.filter((q) => ally(q) && q.kind !== 'witch' && q.kind !== 'imp' && !q.dead && !q.lost && this.dist(q) < this.sight).sort((a, b) => this.dist(a) - this.dist(b));
    return all.find((q) => this.sees(q)) ?? null;
  }
  /** Every tick she may feel like something from her own shelf. */
  private thirst() {
    const { m, g } = this, b = m.body, r = g.rng, foe = this.patient ?? m.foe, lacks = (e: EffectKey, odds: number, now: boolean) => now && !m.has(e) && r.chance(odds);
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
    const { m } = this, f = foe.body, near = this.dist(foe) <= THROWS && (foe === this.patient ? this.sees(foe) : this.clearly);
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
    const { m, g, patient } = this, foe = patient ?? m.foe, b = m.body, r = g.rng;
    if (!foe) return;
    // a little too high and never quite where she means it to go
    const f = foe.body, dx = f.x + f.vx - b.x, dz = f.z + f.vz - b.z, far = Math.hypot(dx, dz), dy = (isMob(foe) ? f.y + f.h * 0.85 : foe.eyeY) - 1.1 - b.y + far * 0.2, l = Math.hypot(dx, dy, dz) || 1, go = (d: number) => (d / l + (r.next() - r.next()) * 0.138) * 0.75;
    const brew = !patient ? this.pick(foe, far) : patient.hp <= FAINT ? 'mend' : 'renew';
    g.things.shoot({ kind: 'flask', damage: 0, item: `flask_${brew}`, x: b.x + Math.sin(m.yaw) * 0.4, y: b.y + 1.52, z: b.z + Math.cos(m.yaw) * 0.4, vx: go(dx), vy: go(dy), vz: go(dz), by: m, keep: false });
    g.audio.play('throw', b.x, b.y + 1.6, b.z, 1);
    this.patient = null;
  }
  override struck(by: Being): boolean { const dealt = super.struck(by); if (this.m.foe === by) { this.sore = true; this.patient = null; } return dealt; }
  /** Magic hardly does anything to her. */
  override ward(harm: number, by: Being | null, kind?: Harm) { const left = super.ward(harm, by, kind); return kind === 'magic' ? left * 0.15 : left; }
}
