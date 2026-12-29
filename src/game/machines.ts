import { ammunition, arrow, thrown } from '../entity/things.ts';
import * as B from '../world/blocks.ts';
import { packed, rocketOf } from './fireworks.ts';
import { stow, type Slot, type Stack } from './inventory.ts';
import { bakes, item } from './items.ts';
import { SIDES } from './places.ts';
import { isRail } from './rails.ts';
import { BREWS, STIRS, VIALS } from './potions.ts';
import { HEAT, STIR, type Sim } from './sim.ts';
import type { Stage } from './stage.ts';

/** Something with room inside, as hoppers and droppers see it. */
interface Box { slots: Slot[]; /** Which kiln or alembic, or 0. */ kiln: number; /** An alembic is at work. */ busy?: boolean }

/** 0 when empty, otherwise 1..15 by how full it is. */
export function fullness(slots: readonly Slot[]): number {
  const k = slots.reduce((n, s) => n + (s ? s.n / item(s.key).stack : 0), 0);
  return k > 0 ? Math.floor(1 + (k / slots.length) * 14) : 0;
}

/** What a chime sounds like follows from the block it stands on. */
export const TONES = ['harp', 'bass', 'drum', 'snare', 'click', 'bell', 'flute', 'chime', 'guitar', 'xylo'] as const;
export function toneOf(under: number): (typeof TONES)[number] {
  const id = under & 255, b = B.BLOCKS[id]!;
  if (id === B.COPPER_BLOCK || B.guiseOf(under)?.key === 'gold_block') return 'bell';
  if (id === B.IRON_BLOCK) return 'xylo';
  if (id === B.CLAY) return 'flute';
  if (id === B.WOOL) return 'guitar';
  if (id === B.GLOWCRYSTAL || id === B.ICE) return 'chime';
  return b.sound === 'wood' ? 'bass' : b.sound === 'sand' || b.sound === 'gravel' ? 'snare' : b.sound === 'glass' ? 'click' : b.sound === 'stone' ? 'drum' : 'harp';
}

/** What machines do once a signal tells them to: hoppers, droppers, dispensers, chimes and kegs. */
export class Machines {
  private readonly game: Stage;
  private readonly sim: Sim;
  constructor(game: Stage, sim: Sim) { this.game = game; this.sim = sim; }

  // ------------------------------------------------------------ containers

  private at(x: number, y: number, z: number): Box | null {
    const v = this.game.get(x, y, z), id = v & 255;
    if (B.roomOf(v) > 0 && !(B.TALL.has(id) && ((v >> 8) & 8) !== 0)) return { slots: this.sim.crate(x, y, z), kiln: 0 };
    if (B.HEARTHS.has(id)) { const k = this.sim.kiln(x, y, z); return { slots: k.slots, kiln: id, busy: k.cook > 0 }; }
    const slots = this.game.rides.over(x, y, z, true)?.slots;
    return slots ? { slots, kiln: 0 } : null;
  }
  /** How full a container is, 0..15, or -1 where there is none. */
  measure(x: number, y: number, z: number): number {
    const v = this.game.get(x, y, z), id = v & 255;
    if (id === B.COMPOSTER) return v >> 8;
    if (id === B.CAKE) return 14 - (v >> 8) * 2;
    if (B.HOMES.has(id)) return B.honeyIn(v);
    if (!B.roomOf(v) && !B.HEARTHS.has(id) && id !== B.SENSOR_RAIL) return -1;
    const b = this.at(x, y, z);
    return b ? fullness(b.slots) : -1;
  }
  /** Puts one item into a container that lies in direction d. */
  private put(b: Box, s: Stack, d: number): boolean {
    const one = { ...s, n: 1 };
    if (!b.kiln) return stow(b.slots, one) === 0;
    if (b.kiln === B.STILL) {
      if (d === 3) return STIRS.has(s.key) && stow(b.slots, one, [STIR]) === 0;
      if (s.key === 'coal' || s.key === 'charcoal') return stow(b.slots, one, [HEAT]) === 0;
      const i = VIALS(s.key) ? [0, 1, 2].find((q) => !b.slots[q]) : undefined;
      if (i !== undefined) b.slots[i] = one;
      return i !== undefined;
    }
    return d === 3 ? bakes(b.kiln, s.key) !== null && stow(b.slots, one, [0]) === 0 : !!item(s.key).fuel && stow(b.slots, one, [1]) === 0;
  }
  /** Fills a hopper from whatever is above it: a container, or things that lie there. */
  draw(own: Slot[], x: number, y: number, z: number): boolean {
    const b = this.at(x, y, z);
    if (this.game.get(x, y, z) === B.voxel(B.COMPOSTER, 8)) {
      if (stow(own, { key: 'bone_meal', n: 1 })) return false;
      this.game.world.set(x, y, z, B.COMPOSTER);
      return true;
    }
    if (b) {
      for (let i = 0; i < b.slots.length; i++) {
        const s = b.slots[i];
        if (!s || (b.kiln === B.STILL ? i > 2 || b.busy || !BREWS.has(s.key) : b.kiln && i !== 2 && !(i === 1 && s.key === 'bucket')) || stow(own, { ...s, n: 1 })) continue;
        if (--s.n <= 0) b.slots[i] = null;
        return true;
      }
      return false;
    }
    for (const d of this.game.things.drops) {
      const { m } = d;
      if (d.taken >= 0 || d.s.n <= 0 || m.x < x || m.x > x + 1 || m.z < z || m.z > z + 1 || m.y < y - 0.45 || m.y > y + 0.9) continue;
      const left = stow(own, d.s);
      if (left === d.s.n) continue;
      if (left) d.s.n = left; else this.game.things.gone(d);
      return true;
    }
    return false;
  }
  /** One beat of a hopper: hands an item on and takes in another. */
  pass(x: number, y: number, z: number, out: number) {
    const own = this.sim.crate(x, y, z), [dx, dy, dz] = SIDES[out]!, to = own.some(Boolean) ? this.at(x + dx, y + dy, z + dz) : null;
    if (to) for (let i = 0; i < own.length; i++) { const s = own[i]; if (s && this.put(to, s, out)) { if (--s.n <= 0) own[i] = null; break; } }
    if (out === 3 && (this.game.get(x, y - 1, z) & 255) === B.COMPOSTER) { const i = own.findIndex((s) => s && this.sim.compost(x, y - 1, z, s.key)); if (i >= 0 && --own[i]!.n <= 0) own[i] = null; }
    this.draw(own, x, y + 1, z);
  }

  // ------------------------------------------------------------ things that go off

  ring(x: number, y: number, z: number, note: number) {
    const { game: g } = this;
    if (B.OPAQUE[g.get(x, y + 1, z) & 255]) return; // no room to swing
    const n = Math.min(24, note), hue = n / 24;
    g.audio.play(`note_${toneOf(g.get(x, y - 1, z))}_${n}`, x + 0.5, y + 1, z + 0.5, 1);
    g.hark(x + 0.5, y + 0.5, z + 0.5);
    g.fx.sparkle(x + 0.5, y + 1.15, z + 0.5, 4, [0.6 + 1.2 * hue, 1.4 - hue, 0.5 + 1.2 * Math.abs(0.5 - hue)]);
  }
  /** Sets off a keg. */
  light(x: number, y: number, z: number, fuse = 80) {
    const { game: g } = this;
    if ((g.get(x, y, z) & 255) !== B.BLAST_KEG) return;
    g.world.set(x, y, z, B.AIR);
    g.things.prime(x, y, z, fuse);
  }
  /** Fire from a steel or a dispenser. Returns whether there was anything to light. */
  ignite(x: number, y: number, z: number): boolean {
    const { game: g } = this, v = g.get(x, y, z), id = v & 255;
    if (id === B.BLAST_KEG) { this.light(x, y, z); return true; }
    if (id === B.CAMPFIRE && (v >> 8) & 4) { g.world.set(x, y, z, B.voxel(id, (v >> 8) & 3)); return true; }
    if (B.BEDS.has(id)) return this.sim.gates.slumber(x, y, z);
    if (id === B.DRAGON_EGG) return this.sim.gates.hop(x, y, z);
    return this.sim.gates.kindle(x, y, z);
  }

  fire(x: number, y: number, z: number, v: number) {
    const { game: g } = this, r = g.rng, d = (v >> 8) & 7, [dx, dy, dz] = SIDES[d]!, slots = this.sim.crate(x, y, z), full = slots.flatMap((s, i) => (s ? [i] : [])), at = full[r.int(0, full.length - 1)];
    if (at === undefined || !full.length) { g.audio.play('dry', x + 0.5, y + 0.5, z + 0.5, 0.5); return; }
    const s = slots[at]!, spend = (left: Stack | null = null) => { if (--s.n <= 0) slots[at] = left; else if (left && stow(slots, left)) this.toss(x, y, z, d, left); }, one: Stack = { ...s, n: 1 }, fx = x + dx, fy = y + dy, fz = z + dz, front = g.get(fx, fy, fz);
    if ((v & 255) === B.DROPPER) {
      const to = this.at(fx, fy, fz);
      if (to) { if (this.put(to, one, d)) spend(); return; }
    } else {
      if (ammunition(s)) {
        const j = () => r.range(-0.03, 0.03), k = 1.25;
        spend();
        g.things.shoot({ ...arrow(s.key), x: x + 0.5 + dx * 0.7, y: y + 0.5 + dy * 0.7, z: z + 0.5 + dz * 0.7, vx: dx * k + j(), vy: dy * k + 0.08 + j(), vz: dz * k + j(), by: null, damage: 2, keep: true });
        g.audio.play('bow', fx + 0.5, fy + 0.5, fz + 0.5, 0.7);
        return;
      }
      if (s.key.startsWith('flask_') || s.key === 'egg') {
        const j = () => r.range(-0.03, 0.03), k = 0.8;
        spend();
        g.things.shoot({ kind: 'flask', item: s.key, x: x + 0.5 + dx * 0.7, y: y + 0.5 + dy * 0.7, z: z + 0.5 + dz * 0.7, vx: dx * k + j(), vy: dy * k + 0.1 + j(), vz: dz * k + j(), by: null, damage: 0, keep: false });
        g.audio.play('throw', fx + 0.5, fy + 0.5, fz + 0.5, 0.7);
        return;
      }
      if (s.key === 'gust') {
        const j = () => (r.next() - r.next()) * 0.115;
        spend();
        g.things.shoot({ ...thrown(one, false), x: x + 0.5 + dx, y: y + 0.5 + dy, z: z + 0.5 + dz, vx: dx + j(), vy: dy + j(), vz: dz + j(), by: null });
        g.audio.play('throw', fx + 0.5, fy + 0.5, fz + 0.5, 0.7);
        return;
      }
      if (s.key === 'rocket') { spend(); g.things.loft(x + 0.5 + dx * 0.7, y + 0.5 + dy * 0.7, z + 0.5 + dz * 0.7, packed(rocketOf(one)), null, SIDES[d]!); return; }
      if ((s.key === 'shears' || s.key === 'vial') && B.HOMES.has(front & 255) && B.honeyIn(front) === B.BRIM) { // bees do not mind a machine
        g.sim.hives.gently = true;
        g.world.set(fx, fy, fz, B.withHoney(front, 0));
        g.sim.hives.gently = false;
        if (s.key === 'vial') { spend({ key: 'honey', n: 1 }); g.audio.play('scoop', fx + 0.5, fy + 0.5, fz + 0.5, 0.5); return; }
        g.sim.hives.comb(fx, fy, fz, front);
        s.wear = (s.wear ?? 0) + 1;
        if (s.wear >= item(s.key).tool!.uses) slots[at] = null;
        return;
      }
      if (s.key === 'vial' && B.WET[front & 255]) { spend({ key: 'water_vial', n: 1 }); g.audio.play('scoop', fx + 0.5, fy + 0.5, fz + 0.5, 0.5); return; }
      if (s.key === 'water_bucket' || s.key === 'magma_bucket') {
        if (!this.sim.passable(front)) return;
        if (front && B.KIND[front & 255] !== 4) g.breakBlock(fx, fy, fz, { drops: true, quiet: true });
        g.world.set(fx, fy, fz, s.key === 'water_bucket' ? B.WATER : B.MAGMA);
        g.audio.play('pour', fx + 0.5, fy + 0.5, fz + 0.5, 0.7);
        spend({ key: 'bucket', n: 1 });
        return;
      }
      if (s.key === 'bucket' && (front === B.WATER || front === B.MAGMA)) {
        g.world.set(fx, fy, fz, B.AIR);
        g.audio.play('scoop', fx + 0.5, fy + 0.5, fz + 0.5, 0.7);
        spend({ key: front === B.WATER ? 'water_bucket' : 'magma_bucket', n: 1 });
        return;
      }
      if (s.key === 'bone_meal' && this.sim.hungry(fx, fy, fz)) { this.sim.nourish(fx, fy, fz); spend(); return; }
      if (s.key === 'blast_keg' && this.sim.passable(front)) { g.things.prime(fx, fy, fz, 80); spend(); return; }
      if (s.key === 'fire_charge') { if (this.ignite(fx, fy, fz) || this.ignite(fx, fy - 1, fz)) spend(); return; }
      if (s.key === 'firesteel') { if (this.ignite(fx, fy, fz)) { s.wear = (s.wear ?? 0) + 1; if (s.wear >= item(s.key).tool!.uses) slots[at] = null; } return; }
      if (s.key.endsWith('_boat') && this.sim.passable(front)) { const wet = [front, g.get(fx, fy - 1, fz)].findIndex((q) => B.WET[q & 255] === 1); if (wet >= 0) { g.rides.launch(s.key, fx + 0.5, fy - wet + 0.8, fz + 0.5, Math.atan2(-dx, -dz)); spend(); return; } }
      if ((s.key === 'cart' || s.key.endsWith('_cart'))) for (const q of [fy, fy - 1]) if (isRail(g.get(fx, q, fz))) { g.rides.launch(s.key, fx + 0.5, q + 0.2, fz + 0.5, 0); spend(); return; }
    }
    spend();
    this.toss(x, y, z, d, one);
  }
  private toss(x: number, y: number, z: number, d: number, s: Stack) {
    const { game: g } = this, r = g.rng, [dx, dy, dz] = SIDES[d]!, j = () => r.range(-0.04, 0.04);
    g.things.drop(x + 0.5 + dx * 0.7, y + 0.38 + dy * 0.7, z + 0.5 + dz * 0.7, s, [dx * 0.24 + j(), dy * 0.2 + 0.14 + j(), dz * 0.24 + j()]);
    g.audio.play('eject', x + 0.5, y + 0.5, z + 0.5, 0.5);
    g.fx.smoke(x + 0.5 + dx * 0.65, y + 0.5 + dy * 0.65, z + 0.5 + dz * 0.65, 2);
  }
}
