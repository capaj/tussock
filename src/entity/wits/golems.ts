import { angleDelta } from '../../core/math.ts';
import { bundle, room, stow, type Stack } from '../../game/inventory.ts';
import { item } from '../../game/items.ts';
import { free } from '../../game/physics.ts';
import { pos, unX, unY, unZ } from '../../game/places.ts';
import { REACH } from '../../game/posts.ts';
import type { Person, Stage } from '../../game/stage.ts';
import * as B from '../../world/blocks.ts';
import { Biome, habitat } from '../../world/gen/biomes.ts';
import { homesteadAt } from '../../world/gen/structures.ts';
import { isDoor } from '../doors.ts';
import type { Deed, Mob } from '../mobs.ts';
import { standable } from '../path.ts';
import { SPECIES, type MobKey } from '../species.ts';
import { Flyer, Wit, isMob, type Being, type Spot } from '../wit.ts';
import { Hunter } from './night.ts';

/** What golems keep away from people: everything that means harm, as long as they can get at it. */
const threat = (m: Mob, q: Mob, high: number) => q.spec.hostile && !q.wit?.kin && Math.abs(q.body.y - m.body.y) < high && !(q.spec.swims && q.body.wet > 0.4);

// ------------------------------------------------------------------ iron

/** Its arms do not get any higher than its head: whoever stands three blocks above it is safe. */
const OVER = 0.05;
/** Ticks for which it holds out a flower. */
const GIFT = 320;
/** Ticks for which it stands at each place on its rounds, until it sees after a bell again, and after which it gives up on a place. */
const RESTS = [100, 700] as const, ASKS = 100, LATE = 2600;
/** How far around a bed or a workshop it looks for a place to stand, and how often. */
const ASIDE = 9, LOOKS = 48;
/** How much of the land it looks at in one go to find the way there: no more than when it strolls about. With a body as wide as this a longer search holds up everything else for a moment, and it is in no hurry. */
const PONDERS = 260;
/** Goes its rounds around the houses, and throws whatever threatens the people there high up into the air. */
export class IronGolem extends Hunter {
  override at = 0.5;
  override readonly props = true;
  protected override sight = 16;
  protected override prey = (q: Mob) => threat(this.m, q, 6);
  /** Somebody has built it. Such a one never turns on people. */
  made = false;
  /** Where it keeps watch. */
  home: Spot | null = null;
  private gift = 0;
  private small: Being | null = null;
  /** The bell of the village it looks after, and ticks until it sees after that again. */
  private bell: number | null = null;
  private asks = 0;
  /** On its rounds: where it goes next, for how long it has been on its way, and ticks until it sets out again. */
  private stop: Spot | null = null;
  private under = 0;
  private rest = ASKS;

  /** How many cracks it has. */
  private get worn() { const k = this.m.hp / this.m.full; return k > 0.75 ? 0 : k > 0.5 ? 1 : k > 0.25 ? 2 : 3; }
  override pulse() {
    const { m, g } = this, b = m.body, { worn } = this;
    if (worn > m.coat) { g.audio.play('clank', b.x, b.y + 1.8, b.z, 0.9); g.fx.sparkle(b.x, b.y + 1.7, b.z, 8, [2.0, 1.1, 0.4]); }
    m.coat = worn;
  }
  override live(): number {
    const { m, g } = this, b = m.body, r = g.rng;
    this.home ??= [Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z)];
    const foe = this.seek(this.sight, this.prey, () => false); // people only if they have already given it a reason
    if (foe) { this.gift = 0; m.held = null; return this.after(foe); }
    if (this.gift) return this.offers();
    if (--this.asks <= 0) { this.asks = ASKS; this.bell = this.village(); }
    const [x, y, z] = this.home, far = Math.hypot(x + 0.5 - b.x, z + 0.5 - b.z), { bell } = this;
    if (bell === null && far > 22 && g.world.loaded(x, z)) { this.follow(x + 0.5, y, z + 0.5); return m.spec.walk; }
    if (this.beat && !g.isNight && r.chance(1 / 220)) {
      const kid = g.mobs.list.find((q) => q.kind === 'settler' && q.grow > 0 && !q.dead && this.dist(q) < 8 && this.sees(q)), p = g.nearest(b);
      this.small = kid ?? (this.dist(p) < 6 && !p.dead ? p : null);
      if (this.small) { this.gift = GIFT; m.halt(); return 0; }
    }
    return bell === null ? this.idle(12, 0.008) : this.rounds(bell);
  }
  /** The bell of the village it lives in, or null. On a homestead only one counts that hangs right there, and one that somebody has built needs people to look after. */
  private village(): number | null {
    const { m, g } = this, { terrain } = g.world, [x, y, z] = this.home!, { posts } = g.sim;
    if (!posts.bells.size) return null;
    let reach = REACH;
    if (terrain) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const s = homesteadAt(terrain, Math.floor(x / 224) + i, Math.floor(z / 224) + j); if (s && Math.hypot(s.x + s.w / 2 - x, s.z + s.d / 2 - z) < 24) reach = 24; }
    const k = posts.bell(x + 0.5, y, z + 0.5, reach);
    return k !== null && (!this.made || g.mobs.list.some((q) => q !== m && q.kind === 'settler' && !q.dead && q.near({ x: unX(k), y: unY(k), z: unZ(k) }) < REACH)) ? k : null;
  }
  /** From house to house. It stands beside each of them for a while, and sees after another one when there is no way to it. */
  private rounds(bell: number): number {
    const { m, g } = this;
    if (!this.stop) {
      if (--this.rest > 0) return this.idle(4, 0.003);
      this.stop = this.beside(bell);
      this.tried = this.under = 0;
      if (!this.stop) { this.rest = ASKS; return 0; }
    }
    const there = this.reach(this.stop, 1.4, PONDERS);
    if (there === false && ++this.under < LATE) return m.spec.walk;
    this.stop = null;
    this.rest = there ? g.rng.int(...RESTS) : 20;
    m.halt();
    return 0;
  }
  /** A place in the open close to where somebody sleeps or works: on the ground, wide enough for it, not in front of a door, and not among the crops if there is another one. */
  private beside(bell: number): Spot | null {
    const { m, g } = this, r = g.rng, all = g.sim.posts.around(bell), tall = Math.ceil(m.body.h);
    if (!all.length) return null;
    const k = r.pick(all), X = unX(k), Y = unY(k), Z = unZ(k);
    let best = Infinity, at: Spot | null = null;
    for (let i = 0; i < LOOKS; i++) {
      const x = X + r.int(-ASIDE, ASIDE), z = Z + r.int(-ASIDE, ASIDE);
      if (!g.world.loaded(x, z)) continue;
      const y = g.world.topSolid(x, z, false) + 1;
      if (y > Y + 1 || y < Y - 7 || standable(this.ground, x, y, z, 1, tall) !== 0) continue; // that is a roof, or too narrow
      let far = Math.hypot(x - X, z - Z);
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const id = g.get(x + dx, y, z + dz) & 255, under = g.get(x + dx, y - 1, z + dz) & 255;
        if (isDoor(id)) far += 20; else if (Math.max(Math.abs(dx), Math.abs(dz)) < 2 && (id === B.WHEAT || under === B.TILLED || !B.SOLID[under])) far += 20;
      }
      if (far < best) { best = far; at = [x, y, z]; }
    }
    return at;
  }
  /** A flower for somebody small, or for a visitor. */
  private offers(): number {
    const { m } = this, q = this.small;
    m.halt();
    if (!q || q.dead || this.dist(q) > 10 || --this.gift <= 0) { this.gift = 0; m.held = null; return 0; }
    m.held = 'flower_0';
    m.face(q.body.x, q.body.z, 0.12);
    m.watch(q.body.x, q.body.y + q.body.h * 0.8, q.body.z);
    return 0;
  }
  protected override after(foe: Being): number { return this.charge(foe, { ticks: 16, wait: 22, reach: 1, over: OVER }); }
  override land() {
    const { m, g } = this, r = g.rng, b = m.body, { foe } = m;
    if (!foe || !this.bite(foe, isMob(foe) ? r.range(7, 21) : r.range(7, 14), { push: 0.25, reach: 1.4, over: OVER })) return;
    if (isMob(foe)) foe.body.vy = Math.max(foe.body.vy, 0.62 * Math.max(0.3, foe.spec.gives ?? 1)); else foe.shove(0, 0.5, 0);
    g.audio.play('clank', b.x, b.y + 1.4, b.z, 0.7);
  }
  /** Bears no grudge against whoever has built it, nor against somebody who will be one of the settlers again before long. */
  override struck(by: Being): boolean { return (isMob(by) ? !!by.wit?.kin : this.made) || super.struck(by); }
  override accepts(key: string): Deed | null { const { m } = this; return key === 'iron_ingot' && m.hp < m.full - 0.01 ? 'heal' : key === '' && m.held ? 'strip' : null; }
  override given(what: Deed): boolean {
    const { m, g } = this, b = m.body, x = b.x + Math.sin(m.yaw) * 0.9, z = b.z + Math.cos(m.yaw) * 0.9;
    if (what === 'strip') { g.things.drop(x, b.y + 1.3, z, { key: m.held!, n: 1 }, [Math.sin(m.yaw) * 0.12, 0.12, Math.cos(m.yaw) * 0.12], 4); m.held = null; this.gift = 0; return true; }
    if (what !== 'heal') return false;
    m.hp = Math.min(m.full, m.hp + 25);
    g.audio.play('anvil', b.x, b.y + 1.4, b.z, 0.55);
    g.fx.sparkle(x, b.y + 1.6, z, 10, [2.0, 1.2, 0.5]);
    return true;
  }
  override save(): Record<string, number> { const [x, y, z] = this.home ?? [0, -1, 0]; return { made: this.made ? 1 : 0, x, y, z }; }
  override resume(s: Record<string, number>) { this.made = !!s.made; this.home = (s.y ?? -1) >= 0 ? [s.x ?? 0, s.y!, s.z ?? 0] : null; this.m.held = null; }
}

// ------------------------------------------------------------------ snow

/** Hops about and keeps whatever comes at night busy with snowballs. It leaves no trail, and it cannot bear water or the heat. */
class Snowman extends Hunter {
  override at = 0.86;
  protected override sight = 12;
  protected override prey = (q: Mob) => threat(this.m, q, 7);
  private hot = false;
  override pulse() {
    const { m, g } = this, b = m.body;
    if (this.beat) { const x = Math.floor(b.x), z = Math.floor(b.z), biome = habitat(g.world.biomeAt(x, z)); this.hot = b.wet > 0.15 || m.drenched || b.hot > 0 || biome === Biome.Dunes || biome === Biome.Canyon; }
    m.swell += ((this.hot ? 1 : 0) - m.swell) * 0.04;
    if (this.hot && g.tick % 20 === 0) { g.fx.splash(b.x, b.y + 0.4, b.z, 0.15); m.hurt(1, null, null, 0); }
  }
  override live(): number {
    const { m, g } = this, foe = this.seek(this.sight, this.prey, () => false);
    if (!foe) return this.idle(9, 0.012);
    const f = foe.body, b = m.body, d = this.dist(foe);
    m.watch(f.x, f.y + f.h * 0.8, f.z);
    if (this.clearly && d < 10.5 && !m.cooldown && !m.strike) { m.begin(12); m.cooldown = 20; }
    if (d < 3.6) { if (!m.walking) m.wander(7, { x: f.x, z: f.z }); return m.spec.run; }
    if (d < 8.5 && this.clearly) { m.halt(); m.face(f.x, f.z, 0.4); return 0; }
    if (g.tick % 4 === 0 || m.walking) this.follow(f.x, f.y, f.z);
    if (!m.walking) m.face(f.x, f.z, 0.3);
    return Math.hypot(f.x - b.x, f.z - b.z) > 2 ? m.spec.run : 0;
  }
  override land() {
    const { m, g } = this, b = m.body, { foe } = m;
    if (!foe) return;
    this.hurl({ kind: 'snowball', damage: 0, push: 0.45 }, foe, 1.35, { up: 0.72, out: 0.45, spread: 0.02 });
    g.audio.play('throw', b.x, b.y + 1.4, b.z, 0.5);
  }
  override accepts(key: string): Deed | null { const { sheared } = this.m; return key === 'shears' && !sheared ? 'shear' : (key === 'pot' || key === 'carved_pumpkin') && sheared ? 'give' : null; }
  override given(what: Deed, s: Stack | null, who: Person): boolean {
    const { m, g } = this, b = m.body;
    if (what !== 'shear' && what !== 'give') return false;
    m.sheared = what === 'shear';
    if (!m.sheared) m.coat = s?.key === 'carved_pumpkin' ? 1 : 0; // its coat says what it has on its head
    if (m.sheared) { g.things.drop(b.x, b.y + 1.8, b.z, { key: m.coat ? 'carved_pumpkin' : 'pot', n: 1 }); g.audio.play('shear', b.x, b.y + 1.7, b.z, 0.8); who.pay('wear'); } else g.audio.place('stone', b.x, b.y + 1.7, b.z);
    return true;
  }
}

// ------------------------------------------------------------------ copper

/** How much it takes at once, how far it looks for something to do, and ticks until the air has turned it a shade greener: seven hours. */
const LOAD = 16, WAY = 32, TARNISH = 504000;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** Carries things out of barrels into the crates where more of them are, or into empty ones. With wax on it, it does not turn green: that is what `laden` stands for here. */
export class Porter extends Wit {
  override readonly props = true;
  private age = 0;
  /** The container it is on its way to, and where it is going to stand there. */
  private task: { on: Spot; at: Spot; take: boolean } | null = null;
  /** Ticks for which it has its arms in there, and until it looks for work again. */
  private busy = 0;
  private wait = 20;

  override get hushed() { return this.m.coat > 2; }
  override pulse() {
    const { m } = this;
    m.held = this.freight?.key ?? null;
    if (m.laden || m.coat > 2 || ++this.age < TARNISH) return;
    this.age = 0;
    m.coat++;
  }
  override live(): number {
    const { m, g } = this, { task } = this;
    if (m.coat > 2) { m.halt(); m.look = 0; return 0; } // stands there like a statue until somebody scrapes it
    const run = this.flee();
    if (run >= 0) { this.task = null; this.busy = 0; return run; }
    if (this.busy) {
      m.halt();
      if (task) m.face(task.on[0] + 0.5, task.on[2] + 0.5, 0.25);
      if (--this.busy === 0 && task) { this.shift(task); this.task = null; this.wait = 12; }
      return 0;
    }
    if (!task) {
      if (this.wait > 0) { this.wait--; return this.freight ? 0 : this.idle(7, 0.008); }
      this.task = this.freight ? this.goal(this.freight) : this.errand();
      if (!this.task) this.wait = 140; // nothing to do, or nowhere to put it
      return 0;
    }
    const there = this.reach(task.at);
    if (there === null || !this.slots(task)) { this.task = null; this.wait = 40; return 0; }
    if (!there) return m.spec.run;
    m.watch(task.on[0] + 0.5, task.on[1] + 0.6, task.on[2] + 0.5, 30);
    g.audio.play('crateOpen', task.on[0] + 0.5, task.on[1] + 0.5, task.on[2] + 0.5, 0.45);
    m.begin(26);
    this.busy = 28;
    return 0;
  }
  /** What is in one of them, or null when it is gone. */
  private slots({ on: [x, y, z], take }: { on: Spot; take: boolean }) { const { g } = this; return (g.get(x, y, z) & 255) === (take ? B.BARREL : B.CRATE) ? g.sim.crates.get(pos(x, y, z)) ?? null : null; }
  /** All of one kind around it that people have put up or opened, the closest first. Boxes that somebody may carry away are none of its business. */
  private around(id: number): Spot[] {
    const { m, g } = this, b = m.body, out: Spot[] = [], far = ([x, y, z]: Spot) => Math.hypot(x + 0.5 - b.x, (y - b.y) * 2, z + 0.5 - b.z);
    for (const k of g.sim.crates.keys()) { const at: Spot = [unX(k), unY(k), unZ(k)]; if (Math.abs(at[0] - b.x) < WAY && Math.abs(at[2] - b.z) < WAY && Math.abs(at[1] - b.y) < 8 && (g.get(...at) & 255) === id && !B.shell(g.get(...at))) out.push(at); }
    return out.sort((p, q) => far(p) - far(q));
  }
  /** Where it can stand to reach into something. */
  private side([x, y, z]: Spot): Spot | null {
    const { m, g } = this, b = m.body, far = ([X, Y, Z]: Spot) => Math.hypot(X + 0.5 - b.x, (Y - b.y) * 2, Z + 0.5 - b.z);
    let best: Spot | null = null;
    for (const dy of [0, -1, 1]) for (const [dx, dz] of SIDES) { const at: Spot = [x + dx, y + dy, z + dz]; if (standable(g.get, ...at, 0, 1) === 0 && (!best || far(at) < far(best))) best = at; }
    return best;
  }
  /** A crate with more of the same and room for it, or else an empty one. */
  private goal(s: Stack): { on: Spot; at: Spot; take: boolean } | null {
    const { g } = this, all = this.around(B.CRATE).map((on) => ({ on, c: g.sim.crates.get(pos(...on))! }));
    for (const fit of [(c: (Stack | null)[]) => c.some((q) => q?.key === s.key) && c.some((q) => room(q, s) > 0), (c: (Stack | null)[]) => c.every((q) => !q)]) for (const { on, c } of all) { const at = fit(c) ? this.side(on) : null; if (at) return { on, at, take: false }; }
    return null;
  }
  /** A barrel with something in it that has a place elsewhere. */
  private errand(): { on: Spot; at: Spot; take: boolean } | null {
    for (const on of this.around(B.BARREL)) { if (!this.g.sim.crates.get(pos(...on))!.some((q) => q && this.goal(q))) continue; const at = this.side(on); if (at) return { on, at, take: true }; }
    return null;
  }
  /** Takes something out, or puts in what it has brought. */
  private shift(t: { on: Spot; take: boolean }) {
    const { g } = this, c = this.slots(t), [x, y, z] = t.on;
    if (!c) return;
    if (t.take) {
      const i = c.findIndex((q) => q && this.goal(q)), s = c[i];
      if (!s || this.freight) return;
      const n = Math.min(LOAD, s.n);
      this.freight = { ...s, n };
      s.n -= n;
      if (!s.n) c[i] = null;
    } else if (this.freight) { const left = stow(c, this.freight); this.freight = left ? { ...this.freight, n: left } : null; }
    g.audio.play('crateShut', x + 0.5, y + 0.5, z + 0.5, 0.45);
  }
  override struck(by: Being): boolean { const { m } = this; m.scare(by.body.x, by.body.z, 80); return true; }
  override accepts(key: string): Deed | null {
    const { m } = this;
    if (key === '') return m.held ? 'strip' : null;
    if (key.endsWith('_axe')) return m.coat || m.laden ? 'strip' : null;
    return key === 'honeycomb' && !m.laden ? 'give' : key === 'copper_ingot' && m.hp < m.full - 0.01 ? 'heal' : null;
  }
  override given(what: Deed, s: Stack | null, who: Person): boolean {
    const { m, g } = this, b = m.body, spark = (c: [number, number, number], n = 8) => g.fx.sparkle(b.x, b.y + 0.6, b.z, n, c);
    if (what === 'strip' && !s) { this.hand(who); return true; }
    if (what === 'strip') { // first the wax, then the green, one shade at a time
      if (m.laden) { m.laden = false; spark([1.6, 1.4, 0.9]); } else { m.coat = Math.max(0, m.coat - 1); this.age = 0; spark([0.5, 1.5, 1.1], 12); }
      g.audio.play('grind', b.x, b.y + 0.6, b.z, 0.5);
      return true;
    }
    if (what === 'give') { m.laden = true; spark([2.0, 1.3, 0.4], 12); g.audio.play('squelch', b.x, b.y + 0.6, b.z, 0.5); return true; }
    if (what !== 'heal') return false;
    m.hp = Math.min(m.full, m.hp + 6);
    spark([2.0, 1.1, 0.4]);
    g.audio.play('clank', b.x, b.y + 0.6, b.z, 0.4);
    return true;
  }
  /** Lets somebody have what it carries. */
  private hand(who: Person) {
    const { m, g, freight: load } = this, b = m.body, f = who.body, d = Math.hypot(f.x - b.x, f.z - b.z) || 1;
    if (!load) return;
    g.things.drop(b.x + ((f.x - b.x) / d) * 0.4, b.y + 0.7, b.z + ((f.z - b.z) / d) * 0.4, load, [((f.x - b.x) / d) * 0.12, 0.14, ((f.z - b.z) / d) * 0.12], 4);
    this.freight = null; m.held = null; this.task = null; this.wait = 100;
  }
  override save(): Record<string, number> { return { age: this.age }; }
  override resume(s: Record<string, number>) { this.age = Math.max(0, s.age ?? 0); }
}

// ------------------------------------------------------------------ petals and wings

/** How far from its person it follows, how close it has to be to pick something up, and how long it rests after it has brought it. */
const LEASH = 64, ARM = 1.3, REST = 60, ALONE = 6000;
/** Whoever gives it something has a friend who looks for more of the same. */
export class Pixie extends Flyer {
  protected override agile = 0.18;
  protected override turns = 0.3;
  protected override ease = 0.22;
  /** Ticks until it goes looking again, and until there may be a second one. */
  private rest = 0;
  private pause = 0;
  /** The person it stays with, by their name. */
  private get friend(): Person | null { const { m } = this; return m.held ? m.master : null; }

  protected rove() {
    const { m, g } = this, b = m.body, r = g.rng, who = this.friend, tune = g.song, near = g.tick - tune.at < 60 && m.near(tune) < 16;
    if (this.rest) this.rest--;
    if (this.pause) this.pause--;
    if (g.tick % 10 === 0 && m.hp < m.full) m.hp = Math.min(m.full, m.hp + 1);
    m.begs = near && !this.freight && !m.fear;
    if (this.led()) return;
    if (m.fear) { this.rest = 0; if (!this.goal) { this.goal = this.above(b.x, b.y, b.z, 9, 2, 6); this.bored = 60; } if (!this.toGoal(m.spec.run)) this.hover(); return; }
    if (this.freight) { this.bring(who, near); return; }
    if (m.begs) { const a = g.tick * 0.09 + m.seed * 6; this.trail(tune.x + Math.cos(a) * 1.6, tune.y + 1 + Math.sin(a * 2.3) * 0.35, tune.z + Math.sin(a) * 1.6, m.spec.walk * 1.6); m.yaw += 0.2; return; }
    if (m.held && !this.rest && this.gather(who)) return;
    if (who && !who.dead && this.dist(who) < LEASH) {
      const f = who.body, d = this.dist(who);
      if (d > 5 || (d > 1.6 && !this.airway.shut(g.tick) && m.apart(who))) { this.goal = null; this.wend(f.x, f.y + (this.open(f.x, f.y + 2, f.z) ? 2 : 1.4), f.z, d > 12 ? m.spec.run * 1.5 : m.spec.run); return; }
      if (this.toGoal(m.spec.walk)) return;
      if (r.chance(0.03)) { this.goal = this.dream(f.x, f.y + 1.9, f.z, 3, 0.7); this.bored = 100; }
      if (m.look <= 0 && r.chance(0.04)) m.watch(f.x, who.eyeY, f.z, r.int(30, 80));
      this.hover();
      return;
    }
    if (this.toGoal(m.spec.walk)) return;
    if (r.chance(0.02)) { this.goal = this.above(b.x, b.y, b.z, 9, 1, 3); this.bored = 160; }
    if (m.look <= 0 && r.chance(0.03)) { const p = g.nearest(b); if (this.dist(p) < 9) m.watch(p.body.x, p.eyeY, p.body.z, r.int(30, 90)); }
    this.hover();
  }
  /** Looks for more of what it holds, around the one who gave it that, and picks it up. */
  private gather(who: Person | null): boolean {
    const { m, g } = this, b = m.body, c = who && !who.dead ? who.body : b, most = item(m.held!).stack;
    let best = 32, found: (typeof g.things.drops)[number] | null = null;
    for (const d of g.things.drops) if (d.s.key === m.held && !d.s.lore && !d.wait && d.taken < 0 && Math.hypot(d.m.x - c.x, d.m.y - c.y, d.m.z - c.z) < 32) { if (who && Math.hypot(d.m.x - c.x, d.m.z - c.z) < 3) continue; const k = m.near(d.m); if (k < best) { best = k; found = d; } } // those at their feet they can pick up themselves
    if (!found) return false;
    if (m.near(found.m) < ARM) {
      this.freight = bundle(m.held!, Math.min(most, found.s.n), found.s.wear);
      if (found.s.n > this.freight.n) found.s.n -= this.freight.n; else g.things.gone(found);
      g.audio.play('pop', b.x, b.y, b.z, 0.4);
      m.say('idle');
      return true;
    }
    this.goal = null;
    this.wend(found.m.x, found.m.y + 0.5, found.m.z, m.spec.run);
    return true;
  }
  /** Brings it to where the music plays, or else to its person, and throws it over. */
  private bring(who: Person | null, near: boolean) {
    const { m, g } = this, b = m.body, tune = g.song, to = near ? tune : who && !who.dead && this.dist(who) < LEASH ? { x: who.body.x, y: who.body.y + 1.4, z: who.body.z } : null;
    m.begs = false;
    if (!to) { this.hover(); return; }
    this.goal = null;
    if (m.near(to) > 2.2) { this.wend(to.x, to.y + 0.3, to.z, m.spec.run * 1.2); return; }
    const dx = to.x - b.x, dy = to.y - 0.4 - b.y, dz = to.z - b.z, d = Math.hypot(dx, dy, dz) || 1;
    m.yaw += angleDelta(m.yaw, Math.atan2(dx, dz));
    g.things.drop(b.x, b.y + 0.3, b.z, this.freight!, [(dx / d) * 0.16, 0.1, (dz / d) * 0.16], 4);
    this.freight = null;
    this.rest = REST;
    g.audio.play('throw', b.x, b.y, b.z, 0.35);
  }
  override won(who: Person): boolean { this.m.say('idle'); who.hear('The pixie stays with you now and looks for more of that. With an empty hand you get it back'); return true; }
  /** Whoever it stays with cannot hurt it. */
  override ward(harm: number, by: Being | null): number { return by && !isMob(by) && this.m.held && this.m.belongs(by) ? 0 : harm; }
  override struck(by: Being): boolean { const { m } = this; m.scare(by.body.x, by.body.z, 60); this.goal = null; return true; }
  override accepts(key: string, who: Person): Deed | null {
    const { m } = this;
    if (key === '') return m.held && (m.owner === null || m.belongs(who)) ? 'strip' : null;
    if (m.begs && (key === 'crystal_shard' || key === 'glowcrystal') && !m.rest) return 'feed';
    return !m.held && !item(key).tool ? 'give' : null;
  }
  override given(what: Deed, s: Stack | null, who: Person): boolean {
    const { m, g } = this, b = m.body;
    if (what === 'give' && s) {
      m.held = s.key;
      m.befriend(who);
      this.stays = true;
      this.rest = 20;
      return true;
    }
    if (what === 'strip') {
      const f = who.body, d = Math.hypot(f.x - b.x, f.z - b.z) || 1, over: [number, number, number] = [((f.x - b.x) / d) * 0.1, 0.12, ((f.z - b.z) / d) * 0.1];
      for (const q of [{ key: m.held!, n: 1 }, this.freight]) if (q) g.things.drop(b.x, b.y + 0.3, b.z, q, [...over], 4);
      m.held = this.freight = null;
      m.owner = null;
      this.stays = false;
      return true;
    }
    if (what !== 'feed') return false;
    const k = g.mobs.add(m.kind, b.x, b.y, b.z);
    k.rest = m.rest = ALONE; // both need some time to themselves now
    k.body.vx = 0.1; b.vx = -0.1;
    if (k.wit) k.wit.stays = true;
    g.fx.fond(b.x, b.y + 0.6, b.z);
    g.fx.sparkle(b.x, b.y + 0.4, b.z, 14, [1.5, 0.8, 1.3]);
    m.say('idle');
    return true;
  }
}

/**
 * Somebody has put a head on top of something. A lantern on four blocks of iron in the shape of a T, a pot on two blocks of snow or on one
 * of copper, and a pumpkin with a face on any of them: that comes alive, and takes the place of the blocks it was made of.
 */
export function raise(g: Stage, x: number, y: number, z: number): Mob | null {
  const at = (dx: number, dy: number, dz: number) => g.get(x + dx, y + dy, z + dz) & 255, head = at(0, 0, 0), face = B.faced(g.get(x, y, z));
  let kind: MobKey | null = null, parts: Spot[] = [];
  if ((head === B.LANTERN || face) && at(0, -1, 0) === B.IRON_BLOCK && at(0, -2, 0) === B.IRON_BLOCK) {
    const arms = ([[1, 0], [0, 1]] as const).find(([dx, dz]) => at(dx, -1, dz) === B.IRON_BLOCK && at(-dx, -1, -dz) === B.IRON_BLOCK);
    if (arms) { kind = 'iron_golem'; parts = [[0, -1, 0], [0, -2, 0], [arms[0], -1, arms[1]], [-arms[0], -1, -arms[1]]]; }
  } else if (head === B.POT || face) {
    if (at(0, -1, 0) === B.COPPER_BLOCK) { kind = 'porter'; parts = [[0, -1, 0]]; } else if (at(0, -1, 0) === B.SNOW && at(0, -2, 0) === B.SNOW) { kind = 'snowman'; parts = [[0, -1, 0], [0, -2, 0]]; }
  }
  if (!kind) return null;
  const all: Spot[] = [[0, 0, 0], ...parts], base = y + Math.min(...all.map((p) => p[1])), { w, h } = SPECIES[kind];
  const without = (X: number, Y: number, Z: number) => (all.some(([dx, dy, dz]) => X === x + dx && Y === y + dy && Z === z + dz) ? 0 : g.get(X, Y, Z));
  if (!free(without, x + 0.5, base, z + 0.5, w, h)) return null; // no room for its shoulders
  for (const [dx, dy, dz] of all) { const v = g.get(x + dx, y + dy, z + dz); g.world.set(x + dx, y + dy, z + dz, B.AIR); g.fx.shatter(x + dx, y + dy, z + dz, v); }
  const m = g.mobs.add(kind, x + 0.5, base, z + 0.5), p = g.nearest(m.body);
  m.yaw = m.yawPrev = Math.atan2(p.body.x - m.body.x, p.body.z - m.body.z);
  if (m.wit) m.wit.stays = true;
  if (kind === 'snowman' && face) m.coat = 1;
  if (m.wit instanceof IronGolem) m.wit.made = true;
  g.fx.sparkle(x + 0.5, base + h * 0.6, z + 0.5, 24, kind === 'snowman' ? [1.2, 1.5, 1.8] : [2.0, 1.2, 0.5]);
  g.audio.play(kind === 'snowman' ? 'cured' : 'anvil', x + 0.5, base + h * 0.6, z + 0.5, 0.7);
  m.say('idle');
  return m;
}

export const GOLEM_WITS: Record<string, new (m: Mob, g: Stage) => Wit> = { iron_golem: IronGolem, snowman: Snowman, porter: Porter, pixie: Pixie };
