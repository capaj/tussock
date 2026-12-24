import { free } from '../game/physics.ts';
import { whither } from '../game/places.ts';
import type { Person, Stage } from '../game/stage.ts';
import { JOBS, jobOf } from '../game/trades.ts';
import * as B from '../world/blocks.ts';
import { things } from '../world/gen/houses.ts';
import type { Village } from '../world/gen/villages.ts';
import type { Mob, Mobs } from './mobs.ts';
import { SPECIES, type MobKey } from './species.ts';
import { room } from './town.ts';
import type { Spot } from './wit.ts';
import { CAPTAIN, Raider } from './wits/bandits.ts';
import { Merchant, Settler, gang } from './wits/folk.ts';

/** Ticks for which a band is after whoever has beaten its captain, and for how long the people of a homestead are grateful. */
const GRUDGE = 120000, THANKS = 24000;
/** How close to its people one of those has to come for the band to follow, and how far these are looked for around a homestead and around the middle of a village. */
const NEAR = 40, YARD = 44, TOWN = 90;
/** How far one hears a bell. */
const TOLL = 48;
/** Who comes, wave after wave. */
const WAVES: readonly (readonly MobKey[])[] = [['bandit', 'bandit', 'bandit', 'bandit'], ['bandit', 'bandit', 'bandit', 'marauder', 'marauder'], ['bandit', 'bandit', 'marauder', 'marauder', 'warlock']];
/** From this day on the last wave brings a beast. */
const OXEN = 12;
const LAIR = new Set<number>([B.TURF, B.DIRT, B.LITTER, B.MOSS, B.SNOWTURF, B.SAND, B.REDSAND, B.GRAVEL, B.PATH, B.SNOW, B.STONE]);
/** What the settlers give away when they are happy, in the order of their trades. */
const GIFTS: readonly (readonly [string, number])[] = [['bread', 4], ['roast_trout', 4], ['iron_ingot', 3], ['book', 2], ['wool_russet', 4], ['fired_brick', 8], ['potion_mend', 1], ['arrow', 12], ['roast_pork', 4], ['hide', 4], ['paper', 8]];

interface Raid { home: Spot; /** The village, if it is one. */ town: Village | null; wave: number; /** Ticks until the next wave comes, and until they give up. */ pause: number; left: number; band: Mob[]; /** Ticks for which nobody of the homestead was on their feet, and for which there was no person around. */ beaten: number; alone: number }

/** Bands of robbers: they wander about, remember who has beaten their captain, and follow them to the next homestead. */
export class Raids {
  private readonly g: Stage;
  private readonly m: Mobs;
  /** By lower-case name: for how many more ticks a band is after them. */
  readonly grudges = new Map<string, number>();
  raid: Raid | null = null;
  constructor(g: Stage, m: Mobs) { this.g = g; this.m = m; }

  tick() {
    const { g, grudges } = this;
    if (g.tick % 20) return;
    for (const [k, n] of grudges) if (n > 20) grudges.set(k, n - 20); else grudges.delete(k);
    if (this.raid) { if (g.peaceful) this.over(this.raid); else this.run(this.raid); return; }
    if (g.peaceful || !grudges.size) return;
    for (const p of g.people) { const home = !p.dead && !p.creative && grudges.has(p.name.toLowerCase()) ? this.homeOf(p) : null; if (home) { this.start(home); return; } }
  }
  /** Somebody has beaten a captain. */
  mark(p: Person) {
    if (p.creative || this.g.peaceful) return;
    this.grudges.set(p.name.toLowerCase(), GRUDGE);
    p.hear('You have beaten the captain of a band. The others will follow you to the next homestead or village you come to, for a long time');
  }
  private near(p: { x: number; z: number }, [x, , z]: Spot, reach: number) { return Math.hypot(p.x - x, p.z - z) < reach; }
  /** The village a place belongs to. */
  private town(x: number, z: number): Village | null { return this.g.world.terrain?.villages.at(x, z) ?? null; }
  /** Is all of it there right now? Otherwise nobody can tell who is missing. */
  private whole(v: Village): boolean { for (let cz = v.z0 >> 5; cz <= v.z1 >> 5; cz++) for (let cx = v.x0 >> 5; cx <= v.x1 >> 5; cx++) if (!this.g.world.loaded(cx * 32, cz * 32)) return false; return true; }
  private people(home: Spot, reach = 110) { return this.g.people.filter((p) => this.near(p.body, home, reach)); }
  /** The settlers of a place, grown up and still on their feet. */
  private folk(home: Spot, all = false) { return this.m.list.filter((q) => q.kind === 'settler' && !q.dead && !q.lost && !q.grow && (all || !(q.wit as Settler).down) && this.near(q.body, home, this.town(home[0], home[2]) ? TOWN : YARD)); }
  /** Where the settlers next to somebody live: the middle of the village, or their house if it stands alone. */
  private homeOf(p: Person): Spot | null {
    let best = NEAR, home: Spot | null = null;
    for (const q of this.m.list) if (q.kind === 'settler' && !q.dead && !q.grow && q.wit instanceof Settler && q.wit.home && q.near(p.body) < best) { best = q.near(p.body); home = q.wit.home; }
    const v = home && this.town(home[0], home[2]);
    if (v) home = [v.x, v.y, v.z + 7]; // beside the bell
    return home;
  }
  private tell(home: Spot, text: string) { for (const p of this.people(home)) p.hear(text); }

  start(home: Spot) {
    const { g } = this, town = this.town(home[0], home[2]);
    this.raid = { home, town, wave: 0, pause: town ? 300 : 200, left: 14400, band: [], beaten: 0, alone: 0 };
    g.audio.play('hornLow', home[0], home[1] + 8, home[2], 1);
    const bell = town && things(town, town.plots[0]!).find((q) => (q.v & 255) === B.BELL);
    if (bell) g.sim.strike(bell.x, bell.y, bell.z); // whoever saw them first runs to the square
    this.tell(home, `A horn! The band has followed you, and it is after the people ${town ? `of ${town.name}` : 'who live here'}. Drive it off`);
  }
  private run(a: Raid) {
    a.band = a.band.filter((q) => !q.dead && !q.lost && this.m.list.includes(q));
    // nothing happens while nobody is there to see it
    if (!this.people(a.home).length) { if ((a.alone += 20) > 2400) this.over(a); return; }
    a.alone = 0;
    const up = this.folk(a.home).length;
    if ((a.beaten = up ? 0 : a.beaten + 20) > 100) { this.tell(a.home, 'The band has what it came for, and moves on. The people here will be on their feet again before long'); this.over(a, true); return; }
    if ((a.left -= 20) <= 0) { this.tell(a.home, 'The band has had enough and moves on'); this.over(a, true); return; }
    if (a.pause > 0) { if ((a.pause -= 20) <= 0 && !this.wave(a)) a.pause = 40; return; }
    if (a.band.length) { if (a.left % 400 === 0) for (const q of a.band) if (q.wit instanceof Raider && !q.foe) q.wit.goal = a.home; return; }
    if (++a.wave < WAVES.length) { a.pause = 300; this.tell(a.home, a.wave === WAVES.length - 1 ? 'They fall back, but the worst of them are still to come' : 'They fall back. More of them are on their way'); return; }
    this.win(a);
  }
  /** A bell rings. Whoever lives around it goes inside, and those who stand beside it hear how close the robbers are. */
  toll(x: number, y: number, z: number) {
    const { m } = this, at = { x: x + 0.5, y, z: z + 0.5 };
    for (const q of m.list) if (q.wit instanceof Settler && !q.dead && q.near(at) < TOLL) q.wit.alarm();
    const foes = m.list.filter((q) => gang(q) && !q.dead && q.near(at) < TOLL * 1.5);
    if (!foes.length) return;
    const dx = foes.reduce((n, q) => n + q.body.x - at.x, 0), dz = foes.reduce((n, q) => n + q.body.z - at.z, 0);
    for (const p of this.people([x, y, z], 14)) p.hear(foes.length > 1 ? `${foes.length} robbers are close, most of them to the ${whither(dx, dz)}` : `One of the robbers is close, to the ${whither(dx, dz)}`);
  }
  /** Lets the next of them come out of the dark, or from behind the hill. */
  private wave(a: Raid): boolean {
    const { g, m } = this, r = g.rng, late = a.wave === WAVES.length - 1 && g.days >= OXEN, at = this.clearing(a.home[0], a.home[1], a.home[2], a.town ? 36 : 26, a.town ? 60 : 40);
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
    this.tell(a.home, `${a.town?.name ?? 'The homestead'} is safe. For a day its people ask for less, and they will not forget who helped them`);
    g.audio.play('horn', a.home[0], a.home[1] + 3, a.home[2], 1);
    for (const q of all) {
      if (q.wit instanceof Merchant) q.wit.thank(THANKS);
      const b = q.body, p = who.length ? g.nearest(b) : null;
      g.fx.fond(b.x, b.y + 2, b.z);
      q.say('idle');
      if (!p || q.near(p.body) > 32) continue;
      const [key, n] = GIFTS[JOBS.indexOf(jobOf(q.coat))]!, d = q.near(p.body) || 1;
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

  /** Now and then a band comes past, from the sixth day on, by day and by night. */
  patrol(p: Person) {
    const { g, m } = this, r = g.rng, b = p.body;
    if (g.days < 5 || b.y < 56 || !r.chance(1 / 15000) || m.list.some((q) => gang(q) && !q.dead && q.near(b) < 128)) return;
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
  /** At the beginning of a day a pedlar may come by, to the square if there is a village, and where enough people live they may have built themselves a guard. */
  morning(p: Person) {
    const { g, m } = this, r = g.rng, b = p.body;
    if (g.clock < 300 || g.clock > 3000 || this.day === g.days) return;
    const first = this.day < 0;
    this.day = g.days;
    if (first) return; // it was already going on when somebody came
    if (b.y > 56 && r.chance(0.35) && !m.list.some((q) => q.kind === 'pedlar' && !q.dead)) { const v = g.world.terrain?.villages.at(b.x, b.z, 40); if (!v || !this.pedlar(v.x, v.y, v.z, 0, 9)) this.pedlar(b.x, b.y, b.z); }
    const v = this.town(b.x, b.z);
    if (v && !v.lost && r.chance(0.4) && this.whole(v)) this.stray(v);
    for (const q of m.list) {
      if (q.kind !== 'settler' || q.dead || q.grow || !(q.wit instanceof Settler) || !q.wit.home) continue;
      const { home, village } = q.wit;
      if ((village && !this.whole(village)) || this.folk(home, true).length < 3 || m.list.some((o) => o.kind === 'iron_golem' && !o.dead && this.near(o.body, home, village ? TOWN : YARD)) || !r.chance(village ? 0.06 : 0.25)) continue;
      const at = this.clearing(home[0], home[1], home[2], 6, 14, 1.4, 2.7, 0);
      if (at) { m.add('iron_golem', at[0] + 0.5, at[1], at[2] + 0.5); break; }
    }
  }
  /** Another cat has found out how well one lives in a village, as long as there are not too many of them. */
  private stray(v: Village) {
    const { m } = this, own = m.list.filter((q) => q.kind === 'cat' && !q.dead && q.body.x > v.x0 && q.body.x < v.x1 && q.body.z > v.z0 && q.body.z < v.z1).length, at = own < Math.min(5, room(v) >> 2) && this.clearing(v.x, v.y, v.z, 8, 40, 0.6, 0.7, 0);
    if (at) m.add('cat', at[0] + 0.5, at[1], at[2] + 0.5);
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
