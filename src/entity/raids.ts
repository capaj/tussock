import { free } from '../game/physics.ts';
import type { Person, Stage } from '../game/stage.ts';
import { JOBS } from '../game/trades.ts';
import * as B from '../world/blocks.ts';
import type { Mob, Mobs } from './mobs.ts';
import { SPECIES, type MobKey } from './species.ts';
import type { Spot } from './wit.ts';
import { CAPTAIN, Raider } from './wits/bandits.ts';
import { Merchant, Settler, gang } from './wits/folk.ts';

/** Ticks for which a band is after whoever has beaten its captain, and for how long the people of a homestead are grateful. */
const GRUDGE = 120000, THANKS = 24000;
/** How close to a homestead one of those has to come for the band to follow, and how far its people are looked for. */
const NEAR = 40, YARD = 44;
/** Who comes, wave after wave. */
const WAVES: readonly (readonly MobKey[])[] = [['bandit', 'bandit', 'bandit', 'bandit'], ['bandit', 'bandit', 'bandit', 'marauder', 'marauder'], ['bandit', 'bandit', 'marauder', 'marauder', 'warlock']];
/** From this day on the last wave brings a beast. */
const OXEN = 12;
/** They only come while there is enough left of the night: the sun would set fire to them, as it does to every enemy. */
const LATE = 20000;
const LAIR = new Set<number>([B.TURF, B.DIRT, B.LITTER, B.MOSS, B.SNOWTURF, B.SAND, B.REDSAND, B.GRAVEL, B.PATH, B.SNOW, B.STONE]);
/** What the settlers give away when they are happy, in the order of their trades. */
const GIFTS: readonly (readonly [string, number])[] = [['bread', 4], ['roast_trout', 4], ['iron_ingot', 3], ['book', 2], ['wool_russet', 4], ['fired_brick', 8], ['potion_mend', 1], ['arrow', 12]];

interface Raid { home: Spot; wave: number; /** Somebody has got the better of one of them. */ fought: boolean; /** Ticks until the next wave comes, and until they give up. */ pause: number; left: number; band: Mob[]; /** Ticks for which nobody of the homestead was on their feet, and for which there was no person around. */ beaten: number; alone: number }

/** Bands of robbers: they wander about at night, remember who has beaten their captain, and follow them to the next homestead. */
export class Raids {
  private readonly g: Stage;
  private readonly m: Mobs;
  /** By lower-case name: for how many more ticks a band is after them. */
  readonly grudges = new Map<string, number>();
  raid: Raid | null = null;
  /** On which day somebody last noticed that they are being watched. */
  private readonly spied = new Map<string, number>();
  constructor(g: Stage, m: Mobs) { this.g = g; this.m = m; }

  tick() {
    const { g, grudges } = this;
    if (g.tick % 20) return;
    for (const [k, n] of grudges) if (n > 20) grudges.set(k, n - 20); else grudges.delete(k);
    if (this.raid) { if (g.peaceful) this.over(this.raid); else this.run(this.raid); return; }
    if (g.peaceful || !grudges.size) return;
    for (const p of g.people) {
      const key = p.name.toLowerCase(), home = !p.dead && !p.creative && grudges.has(key) ? this.homeOf(p) : null;
      if (!home) continue;
      if (this.dares) { this.start(home); return; }
      if (g.isNight || this.spied.get(key) === g.days) continue;
      this.spied.set(key, g.days);
      p.hear('Somebody watches the homestead from the shade. The band has followed you, and waits until it is dark');
    }
  }
  private get dares() { const { g } = this; return g.isNight && g.clock < LATE; }
  /** Somebody has got the better of one of those who came for a homestead. */
  felled() { if (this.raid) this.raid.fought = true; }
  /** Somebody has beaten a captain. */
  mark(p: Person) {
    if (p.creative || this.g.peaceful) return;
    this.grudges.set(p.name.toLowerCase(), GRUDGE);
    p.hear('You have beaten the captain of a band. The others will follow you to the next homestead you come to, and attack it at night. They do not forget for a long time');
  }
  private near(p: { x: number; z: number }, [x, , z]: Spot, reach: number) { return Math.hypot(p.x - x, p.z - z) < reach; }
  private people(home: Spot, reach = 110) { return this.g.people.filter((p) => this.near(p.body, home, reach)); }
  /** The settlers of a place, grown up and still on their feet. */
  private folk(home: Spot, all = false) { return this.m.list.filter((q) => q.kind === 'settler' && !q.dead && !q.lost && !q.grow && (all || !(q.wit as Settler).down) && this.near(q.body, home, YARD)); }
  /** Where the settlers next to somebody live. */
  private homeOf(p: Person): Spot | null {
    let best = NEAR, home: Spot | null = null;
    for (const q of this.m.list) if (q.kind === 'settler' && !q.dead && !q.grow && q.wit instanceof Settler && q.wit.home && q.near(p.body) < best) { best = q.near(p.body); home = q.wit.home; }
    return home;
  }
  private tell(home: Spot, text: string) { for (const p of this.people(home)) p.hear(text); }

  start(home: Spot) {
    const { g } = this;
    this.raid = { home, wave: 0, fought: false, pause: 200, left: 14400, band: [], beaten: 0, alone: 0 };
    g.audio.play('hornLow', home[0], home[1] + 8, home[2], 1);
    this.tell(home, 'A horn! The band has followed you, and it is after the people who live here. Drive it off');
  }
  private run(a: Raid) {
    const { g } = this;
    a.band = a.band.filter((q) => !q.dead && !q.lost && this.m.list.includes(q));
    // nothing happens while nobody is there to see it
    if (!this.people(a.home).length) { if ((a.alone += 20) > 2400) this.over(a); return; }
    a.alone = 0;
    const up = this.folk(a.home).length;
    if ((a.beaten = up ? 0 : a.beaten + 20) > 100) { this.tell(a.home, 'The band has what it came for, and moves on. The people here will be on their feet again before long'); this.over(a, true); return; }
    if ((a.left -= 20) <= 0) { this.tell(a.home, 'The band has had enough and moves on'); this.over(a, true); return; }
    if (g.sunny && !a.band.length) { // the sun has seen to those who were left, and no others will come out
      if (a.fought) this.win(a); else { this.tell(a.home, 'The sun is up, and there is nothing left of the band'); this.over(a); }
      return;
    }
    if (a.pause > 0) { if ((a.pause -= 20) <= 0 && !this.wave(a)) a.pause = 40; return; }
    if (a.band.length) { if (a.left % 400 === 0) for (const q of a.band) if (q.wit instanceof Raider && !q.foe) q.wit.goal = a.home; return; }
    if (++a.wave < WAVES.length) { a.pause = 300; this.tell(a.home, a.wave === WAVES.length - 1 ? 'They fall back, but the worst of them are still to come' : 'They fall back. More of them are on their way'); return; }
    this.win(a);
  }
  /** Lets the next of them come out of the dark, or from behind the hill. */
  private wave(a: Raid): boolean {
    const { g, m } = this, r = g.rng, late = a.wave === WAVES.length - 1 && g.days >= OXEN, at = this.clearing(a.home[0], a.home[1], a.home[2], 26, 40);
    if (!at) return false;
    const join = (q: Mob) => { if (q.wit instanceof Raider) { q.wit.goal = a.home; q.wit.raids = true; } a.band.push(q); };
    for (const kind of WAVES[a.wave]!) { const s = this.clearing(at[0], at[1], at[2], 0, 4, SPECIES[kind].w, SPECIES[kind].h, 0); if (s) join(m.add(kind, s[0] + 0.5, s[1], s[2] + 0.5, false, kind === 'bandit' && !a.band.length ? CAPTAIN : undefined)); }
    const s = late ? this.clearing(at[0], at[1], at[2], 0, 6, 2, 3.4, 0) : null;
    if (s) { const ox = m.add('war_ox', s[0] + 0.5, s[1], s[2] + 0.5), q = m.add('bandit', s[0] + 0.5, s[1], s[2] + 0.5); q.climb(ox); join(ox); join(q); }
    if (!a.band.length) return false;
    g.audio.play(r.chance(0.5) ? 'horn' : 'hornLow', at[0], at[1] + 3, at[2], 1);
    return true;
  }
  /** Level ground under the open sky, some way off from a place. */
  clearing(x: number, y: number, z: number, near: number, far: number, w = 1, h = 2.2, away = 18): Spot | null {
    const { g } = this, r = g.rng;
    for (let i = 0; i < 24; i++) {
      const a = r.range(0, 6.283), d = r.range(near, far), X = Math.floor(x + Math.cos(a) * d), Z = Math.floor(z + Math.sin(a) * d);
      if (!g.world.loaded(X, Z) || (away && g.distance(X, Z) < away)) continue;
      const Y = g.world.topSolid(X, Z, false) + 1;
      if (Math.abs(Y - y) < 14 && LAIR.has(g.get(X, Y - 1, Z) & 255) && free(g.get, X + 0.5, Y, Z + 0.5, w, h) && B.KIND[g.get(X, Y, Z) & 255] !== 4) return [X, Y, Z];
    }
    return null;
  }
  private win(a: Raid) {
    const { g } = this, r = g.rng, all = this.folk(a.home, true), who = this.people(a.home, 60).filter((p) => !p.dead);
    this.tell(a.home, 'The homestead is safe. For a day its people ask for less, and they will not forget who helped them');
    g.audio.play('horn', a.home[0], a.home[1] + 3, a.home[2], 1);
    for (const q of all) {
      if (q.wit instanceof Merchant) q.wit.thank(THANKS);
      const b = q.body, p = who.length ? g.nearest(b) : null;
      g.fx.fond(b.x, b.y + 2, b.z);
      q.say('idle');
      if (!p || q.near(p.body) > 32) continue;
      const [key, n] = GIFTS[q.coat % JOBS.length]!, d = q.near(p.body) || 1;
      g.things.drop(b.x, b.y + 1.4, b.z, { key, n: r.int(1, n) }, [((p.body.x - b.x) / d) * 0.18, 0.2, ((p.body.z - b.z) / d) * 0.18], 10);
    }
    for (const p of who) p.learn(r.int(20, 40));
    this.over(a);
  }
  /** Those who are left go their own way, and nobody is after anybody any more. */
  private over(a: Raid, away = false) {
    const { g } = this;
    for (const p of this.people(a.home, 128)) this.grudges.delete(p.name.toLowerCase());
    for (const q of a.band) if (q.wit instanceof Raider) { const ang = Math.atan2(q.body.z - a.home[2], q.body.x - a.home[0]) + g.rng.range(-0.5, 0.5); q.wit.leaves = away || g.peaceful; q.wit.goal = [Math.floor(a.home[0] + Math.cos(ang) * 200), a.home[1], Math.floor(a.home[2] + Math.sin(ang) * 200)]; q.appease(); }
    this.raid = null;
  }

  // ------------------------------------------------------------ on the road

  /** Now and then a band comes past at night, from the sixth day on. */
  patrol(p: Person) {
    const { g, m } = this, r = g.rng, b = p.body;
    if (g.days < 5 || !this.dares || b.y < 56 || !r.chance(1 / 5000) || m.list.some((q) => gang(q) && !q.dead && q.near(b) < 128)) return;
    if (m.list.some((q) => q.kind === 'settler' && !q.dead && q.near(b) < 80)) return;
    this.band(b.x, b.y, b.z);
  }
  /** A captain with the flag, and one to three others. */
  band(x: number, y: number, z: number, near = 28, far = 48): Mob | null {
    const { g, m } = this, r = g.rng, at = this.clearing(x, y, z, near, far, 1, 2.2, near ? 20 : 0);
    if (!at) return null;
    const first = m.add('bandit', at[0] + 0.5, at[1], at[2] + 0.5, false, CAPTAIN), a = r.range(0, 6.283);
    if (first.wit instanceof Raider) first.wit.goal = [Math.floor(at[0] + Math.cos(a) * 400), at[1], Math.floor(at[2] + Math.sin(a) * 400)];
    for (let i = r.int(1, 3); i > 0; i--) {
      const s = this.clearing(at[0], at[1], at[2], 1, 5, 1, 2.2, 0), q = s && m.add(r.chance(0.75) ? 'bandit' : 'marauder', s[0] + 0.5, s[1], s[2] + 0.5);
      if (q && q.wit instanceof Raider) q.wit.leader = first;
    }
    return first;
  }

  // ------------------------------------------------------------ in the morning

  private day = -1;
  /** At the beginning of a day a pedlar may come by, and a homestead that is big enough may have built itself a guard. */
  morning(p: Person) {
    const { g, m } = this, r = g.rng, b = p.body;
    if (g.clock < 300 || g.clock > 3000 || this.day === g.days) return;
    const first = this.day < 0;
    this.day = g.days;
    if (first) return; // it was already going on when somebody came
    if (b.y > 56 && r.chance(0.35) && !m.list.some((q) => q.kind === 'pedlar' && !q.dead)) this.pedlar(b.x, b.y, b.z);
    for (const q of m.list) {
      if (q.kind !== 'settler' || q.dead || q.grow || !(q.wit instanceof Settler) || !q.wit.home) continue;
      const home = q.wit.home;
      if (this.folk(home, true).length < 3 || m.list.some((o) => o.kind === 'iron_golem' && !o.dead && this.near(o.body, home, YARD)) || !r.chance(0.25)) continue;
      const at = this.clearing(home[0], home[1], home[2], 6, 14, 1.4, 2.7, 0);
      if (at) { m.add('iron_golem', at[0] + 0.5, at[1], at[2] + 0.5); break; }
    }
  }
  /** Comes from far away, with two animals that carry what is for sale. */
  pedlar(x: number, y: number, z: number, near = 20, far = 40): Mob | null {
    const { m } = this, at = this.clearing(x, y, z, near, far, 1, 2.2, near ? 14 : 0);
    if (!at) return null;
    const q = m.add('pedlar', at[0] + 0.5, at[1], at[2] + 0.5);
    for (let i = 0; i < 2; i++) { const s = this.clearing(at[0], at[1], at[2], 1.5, 4, 1, 2, 0); if (s) this.g.tethers.join(m.add('pack_llama', s[0] + 0.5, s[1], s[2] + 0.5), q); }
    return q;
  }

  save(): [string, number][] { return [...this.grudges]; }
  restore(list: unknown) { if (Array.isArray(list)) for (const q of list) if (Array.isArray(q) && typeof q[0] === 'string' && Number.isFinite(q[1])) this.grudges.set(q[0], Math.min(GRUDGE, q[1])); }
}
