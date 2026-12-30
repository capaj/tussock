import { free } from '../game/physics.ts';
import { unX, unY, unZ } from '../game/places.ts';
import type { Person, Stage } from '../game/stage.ts';
import * as B from '../world/blocks.ts';
import { ruinsIn } from '../world/gen/ruins.ts';
import type { Mob, Mobs } from './mobs.ts';
import { findPath } from './path.ts';
import { SPECIES, type MobKey } from './species.ts';
import type { Spot } from './wit.ts';
import { CAPTAIN, Raider } from './wits/bandits.ts';
import { Merchant, Pedlar, Settler, gang, tradeOf } from './wits/folk.ts';

/** Ticks for which a band is after whoever has beaten its captain, and for how long the people of a homestead are grateful. */
const GRUDGE = 120000, THANKS = 24000;
/** How close to a homestead one of those has to come for the band to follow, and how far its people are looked for. */
const NEAR = 40, YARD = 44;
/** The same around the bell of a village, how far from its people one looks for that bell, and how far out the band gathers there. */
const VILLAGE = 72, BELL = 64, OUTSIDE = [46, 64] as const;
/** Who comes, wave after wave. Three witches come right before the last wave, as in the original. */
const WAVES: readonly (readonly MobKey[])[] = [['bandit', 'bandit', 'bandit', 'bandit'], ['bandit', 'bandit', 'bandit', 'marauder', 'marauder'], ['bandit', 'bandit', 'bandit', 'bandit', 'marauder', 'witch', 'witch', 'witch'], ['bandit', 'bandit', 'marauder', 'marauder', 'warlock']];
/** How often one more of them comes along with the last. */
const STRAGGLER = 0.5;
/** Ticks the band has for all of that. */
const TIME = 4800 * WAVES.length;
/** From this day on the last wave brings a beast. */
const OXEN = 12;
const LAIR = new Set<number>([B.TURF, B.DIRT, B.LITTER, B.MOSS, B.SNOWTURF, B.SAND, B.REDSAND, B.GRAVEL, B.PATH, B.SNOW, B.STONE]);
/** What the settlers give away when they are happy, in the order of their trades. */
const GIFTS: readonly (readonly [string, number])[] = [['bread', 4], ['roast_trout', 4], ['iron_ingot', 3], ['book', 2], ['wool_russet', 4], ['fired_brick', 8], ['potion_mend', 1], ['arrow', 12], ['roast_pork', 4]];

interface Raid { home: Spot; /** The bell, if it is a whole village they are after. */ bell?: number | null; wave: number; /** Ticks until the next wave comes, and until they give up. */ pause: number; left: number; band: Mob[]; /** Ticks for which nobody of the homestead was on their feet, and for which there was no person around. */ beaten: number; alone: number }

const yardOf = (a: Pick<Raid, 'bell'>) => (typeof a.bell === 'number' ? VILLAGE : YARD);

/** Bands of robbers: they wander about, remember who has beaten their captain, and follow them to the next homestead or village. */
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
  private people(home: Spot, reach = 110) { return this.g.people.filter((p) => this.near(p.body, home, reach)); }
  /** The settlers of a place, grown up and still on their feet. */
  private folk(home: Spot, all = false, yard = YARD) { return this.m.list.filter((q) => q.kind === 'settler' && !q.dead && !q.lost && !q.grow && (all || !(q.wit as Settler).down) && this.near(q.body, home, yard)); }
  /** The bell of the village somebody lives in, or null. */
  private bell([x, y, z]: Spot) { return this.g.sim.posts.bell(x + 0.5, y, z + 0.5, BELL); }
  /** Where the settlers next to somebody live. */
  private homeOf(p: Person): Spot | null {
    let best = NEAR, home: Spot | null = null;
    for (const q of this.m.list) if (q.kind === 'settler' && !q.dead && !q.grow && q.wit instanceof Settler && q.wit.home && q.near(p.body) < best) { best = q.near(p.body); home = q.wit.home; }
    return home;
  }
  private tell(home: Spot, text: string) { for (const p of this.people(home)) p.hear(text); }

  start(from: Spot) {
    const { g } = this, bell = this.bell(from), [x, y, z] = bell === null ? from : [unX(bell), unY(bell), unZ(bell)], home = (bell === null ? null : this.clearing(x, y, z, 1.5, 6, 1, 2.2, 0)) ?? [x, y, z];
    this.raid = { home, bell, wave: 0, pause: 200, left: TIME, band: [], beaten: 0, alone: 0 };
    g.audio.play('hornLow', home[0], home[1] + 8, home[2], 1);
    this.tell(home, 'A horn! The band has followed you, and it is after the people who live here. Drive it off');
    this.alarm(this.raid);
  }
  /** In a village somebody rings the bell, so that everybody gets home in time. */
  private alarm({ bell }: Raid) { if (typeof bell === 'number' && this.g.sim.posts.bells.has(bell)) this.g.sim.posts.ring(unX(bell), unY(bell), unZ(bell)); }
  private run(a: Raid) {
    a.band = a.band.filter((q) => !q.dead && !q.lost && this.m.list.includes(q));
    // nothing happens while nobody is there to see it
    if (!this.people(a.home).length) { if ((a.alone += 20) > 2400) this.over(a); return; }
    a.alone = 0;
    const up = this.folk(a.home, false, yardOf(a)).length;
    if ((a.beaten = up ? 0 : a.beaten + 20) > 100) { this.tell(a.home, 'The band has what it came for, and moves on. The people here will be on their feet again before long'); this.over(a, true); return; }
    if ((a.left -= 20) <= 0) { this.tell(a.home, 'The band has had enough and moves on'); this.over(a, true); return; }
    if (a.pause > 0) { if ((a.pause -= 20) <= 0 && !this.wave(a)) a.pause = 40; return; }
    if (a.band.length) { if (a.left % 400 === 0) for (const q of a.band) if (q.wit instanceof Raider && !q.foe) q.wit.goal = a.home; return; }
    if (++a.wave < WAVES.length) { a.pause = 300; this.tell(a.home, a.wave === WAVES.length - 1 ? 'They fall back, but the worst of them are still to come' : 'They fall back. More of them are on their way'); return; }
    this.win(a);
  }
  /** Lets the next of them come out of the dark, or from behind the hill. */
  private wave(a: Raid): boolean {
    const { g, m } = this, r = g.rng, last = a.wave === WAVES.length - 1, late = last && g.days >= OXEN, [near, far] = typeof a.bell === 'number' ? OUTSIDE : [26, 40], at = this.clearing(a.home[0], a.home[1], a.home[2], near, far);
    if (!at) return false;
    const join = (q: Mob) => { if (q.wit instanceof Raider) { q.wit.goal = a.home; q.wit.raids = true; } a.band.push(q); };
    for (const kind of [...WAVES[a.wave]!, ...(last && r.chance(STRAGGLER) ? ['witch' as const] : [])]) { const s = this.clearing(at[0], at[1], at[2], 0, 4, SPECIES[kind].w, SPECIES[kind].h, 0); if (s) join(m.add(kind, s[0] + 0.5, s[1], s[2] + 0.5, false, kind === 'bandit' && !a.band.length ? CAPTAIN : undefined)); }
    const s = late ? this.clearing(at[0], at[1], at[2], 0, 6, 2, 3.4, 0) : null;
    if (s) { const ox = m.add('war_ox', s[0] + 0.5, s[1], s[2] + 0.5), q = m.add('bandit', s[0] + 0.5, s[1], s[2] + 0.5); q.climb(ox); join(ox); join(q); }
    if (!a.band.length) return false;
    g.audio.play(r.chance(0.5) ? 'horn' : 'hornLow', at[0], at[1] + 3, at[2], 1);
    this.alarm(a);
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
    const { g } = this, r = g.rng, all = this.folk(a.home, true, yardOf(a)), who = this.people(a.home, yardOf(a) + 16).filter((p) => !p.dead);
    this.tell(a.home, `The ${typeof a.bell === 'number' ? 'village' : 'homestead'} is safe. For a day its people ask for less, and they will not forget who helped them`);
    g.audio.play('horn', a.home[0], a.home[1] + 3, a.home[2], 1);
    for (const q of all) {
      if (q.wit instanceof Merchant) q.wit.thank(THANKS);
      const b = q.body, p = who.length ? g.nearest(b) : null;
      g.fx.fond(b.x, b.y + 2, b.z);
      q.say('idle');
      if (!p || q.near(p.body) > 32) continue;
      const [key, n] = GIFTS[Math.max(0, tradeOf(q))]!, d = q.near(p.body) || 1;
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
    if (g.days < 5 || (!g.world.terrain?.flat && b.y < 56) || !r.chance(1 / 15000) || m.list.some((q) => gang(q) && !q.dead && q.near(b) < 128)) return;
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
  /** Is all of the village around a home there to be looked at? As long as part of it is not, nobody can say how many live in it, and whether they have a guard already. */
  private whole([x, , z]: Spot): boolean {
    const { world } = this.g, v = world.terrain ? ruinsIn(world.terrain, x, z, x, z, 'village')[0] : undefined;
    if (v) for (let cz = v.z0 >> 5; cz <= v.z1 >> 5; cz++) for (let cx = v.x0 >> 5; cx <= v.x1 >> 5; cx++) if (!world.loaded(cx * 32, cz * 32)) return false;
    return true;
  }
  /** At the beginning of a day a pedlar may come by, and a homestead that is big enough, or a village, may have built itself a guard. */
  morning(p: Person) {
    const { g, m } = this, r = g.rng, b = p.body;
    if (g.clock < 300 || g.clock > 3000 || this.day === g.days) return;
    const first = this.day < 0;
    this.day = g.days;
    if (first) return; // it was already going on when somebody came
    if ((b.y > 56 || g.world.terrain?.flat) && r.chance(0.35) && !m.list.some((q) => q.kind === 'pedlar' && !q.dead)) this.pedlar(b.x, b.y, b.z);
    const asked = new Set<number>();
    for (const q of m.list) {
      if (q.kind !== 'settler' || q.dead || q.grow || !(q.wit instanceof Settler) || !q.wit.home) continue;
      if (!this.whole(q.wit.home)) continue;
      const bell = this.bell(q.wit.home), home: Spot = bell === null ? q.wit.home : [unX(bell), unY(bell), unZ(bell)], yard = yardOf({ bell });
      if (bell !== null) { if (asked.has(bell)) continue; asked.add(bell); } // a village makes up its mind once
      if (this.folk(home, true, yard).length < 3 || m.list.some((o) => o.kind === 'iron_golem' && !o.dead && this.near(o.body, home, yard)) || !r.chance(bell === null ? 0.25 : 0.6)) continue;
      const at = this.clearing(home[0], home[1], home[2], 6, 14, 1.4, 2.7, 0);
      if (at) { m.add('iron_golem', at[0] + 0.5, at[1], at[2] + 0.5); break; }
    }
  }
  /** Comes from far away, with two animals that carry what is for sale. If there is a bell within 48 blocks, that is where they go. */
  pedlar(x: number, y: number, z: number, near = 20, far = 40): Mob | null {
    const { m } = this, bell = this.g.sim.posts.bell(x, y, z), at = (bell === null ? null : this.market(bell)) ?? this.clearing(x, y, z, near, far, 1, 2.2, near ? 14 : 0);
    if (!at) return null;
    const q = m.add('pedlar', at[0] + 0.5, at[1], at[2] + 0.5);
    if (q.wit instanceof Pedlar) q.wit.bell = bell;
    for (let i = 0; i < 2; i++) { const s = this.clearing(at[0], at[1], at[2], 1.5, 4, 1, 2, 0); if (s) this.g.tethers.join(m.add('pack_llama', s[0] + 0.5, s[1], s[2] + 0.5), q); }
    return q;
  }

  /** Open ground close to a bell, and not within a fence: there has to be a way to the bell. */
  private market(bell: number): Spot | null {
    const { get } = this.g, x = unX(bell), y = unY(bell), z = unZ(bell);
    for (let i = 0; i < 6; i++) {
      const at = this.clearing(x, y, z, 4, 20, 1, 2.2, 12), way = at && findPath(get, ...at, x, y, z, 0, 2);
      if (way?.length && Math.hypot(way.at(-3)! - x, way.at(-1)! - z) < 2.5) return at;
    }
    return null;
  }

  save(): [string, number][] { return [...this.grudges]; }
  restore(list: unknown) { if (Array.isArray(list)) for (const q of list) if (Array.isArray(q) && typeof q[0] === 'string' && Number.isFinite(q[1])) this.grudges.set(q[0], Math.min(GRUDGE, q[1])); }
}
