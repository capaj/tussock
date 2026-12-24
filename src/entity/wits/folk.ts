import { clamp } from '../../core/math.ts';
import type { Stack } from '../../game/inventory.ts';
import { FACING, whither } from '../../game/places.ts';
import type { Person, Stage } from '../../game/stage.ts';
import { RANKS, STEPS, TITLE, entry, jobOf, trades, type Calling, type Job } from '../../game/trades.ts';
import * as B from '../../world/blocks.ts';
import { homesteadAt } from '../../world/gen/structures.ts';
import { REGION, type Village } from '../../world/gen/villages.ts';
import { handy, isDoor } from '../doors.ts';
import type { Deed, Mob } from '../mobs.ts';
import { standable } from '../path.ts';
import type { MobKey } from '../species.ts';
import { employ, lodging, room } from '../town.ts';
import { Wit, isMob, type Being, type Spot } from '../wit.ts';

/** Those who live by robbing others, and whatever does their bidding. */
const GANG = new Set<string>(['bandit', 'marauder', 'warlock', 'imp', 'war_ox']);
export const gang = (q: Mob) => GANG.has(q.kind);
/** From how far away somebody makes the people of this world run. */
const dread = (q: Mob) => (q.dead || !q.spec.hostile ? 0 : gang(q) ? 14 : q.spec.undead ? 9 : q.kind === 'spider' || q.kind === 'cave_spider' ? 7 : 0);
/** Ticks for which somebody who was struck wants nothing to do with whoever did it. */
const SULKS = 4800;

/** Somebody one can talk to, with things to sell. */
export abstract class Merchant extends Wit {
  override readonly props = true;
  /** What they have learnt from trading, and how often each of their offers was taken since they last got new goods. */
  protected skill = 0;
  protected used: number[] = [];
  /** Which half of which day that was. */
  private period = -1;
  /** Somebody broke the spell they were under; and ticks for which they are grateful for something else. */
  cured = 0;
  glad = 0;
  /** Who talks to them, for how many more ticks they listen, and for how many they show what they have just sold. */
  protected partner: Person | null = null;
  protected chat = 0;
  private shows = 0;
  /** Ticks until they get up again after a blow that would have been their last. Nobody touches them meanwhile. */
  protected faint = 0;
  private sulks = 0;
  constructor(m: Mob, g: Stage) {
    super(m, g);
    this.ground = handy(g);
    m.gift = [0, 0];
    m.collar = 0;
  }
  abstract override get job(): Job;
  override get wares() { return trades(this.job, this.m.seed); }
  get rank(): number { let r = 0; while (r < RANKS.length - 1 && this.skill >= STEPS[r + 1]!) r++; return r; }
  /** Lies on the ground and has given up for now. */
  get down() { return this.faint > 0; }
  /** Is grateful for that many ticks. */
  thank(ticks: number) { this.glad = Math.max(this.glad, ticks); this.tally(); }
  /** Has no time for a chat. */
  get busy() { return this.partner !== null || this.faint > 0 || this.m.fear > 0; }

  // ------------------------------------------------------------ trading

  /** Lets everybody know how things stand. */
  protected tally() {
    const { m, rank } = this, from = STEPS[rank]!, next = STEPS[rank + 1];
    const out = this.wares.reduce((bits, t, i) => bits | ((this.used[i] ?? 0) >= t.uses ? 1 << i : 0), 0);
    m.gift = entry({ out, rank, way: next === undefined ? 1 : (this.skill - from) / (next - from) });
    m.collar = clamp(this.cured + (this.glad > 0 ? 1 : 0), 0, 3);
  }
  /** Twice a day there are new goods. */
  protected restock() {
    const now = this.g.days * 2 + (this.g.clock > 6000 ? 1 : 0);
    if (this.period !== now) { if (this.period >= 0) this.used = []; this.period = now; }
  }
  override accepts(_key: string, _who: Person): Deed | null { const { m } = this; return m.graze > 0.5 || m.anger || m.grow ? null : 'ask'; }
  override given(what: Deed, _s: Stack | null, who: Person): boolean {
    const { m } = this;
    if (what !== 'ask') return false;
    if (m.aim === who) return true;
    if (this.partner !== who) m.say('idle');
    this.partner = who;
    this.chat = 160;
    return true;
  }
  override deal(i: number, who: Person, most = 1): number {
    const { m, g, rank } = this, b = m.body, t = this.wares[i], n = t ? Math.min(most, t.uses - (this.used[i] ?? 0)) : 0;
    if (!t || t.rank > rank || n <= 0 || this.accepts('', who) !== 'ask' || m.aim === who) return 0;
    this.used[i] = (this.used[i] ?? 0) + n;
    this.skill += t.xp * n;
    this.partner = who;
    this.chat = Math.max(this.chat, 120);
    m.held = t.get.key;
    this.shows = 50;
    const up = this.rank > rank;
    g.audio.play('coin', b.x, b.y + 1.2, b.z, 0.6);
    g.things.shed(b.x + Math.sin(m.yaw) * 0.6, b.y + 0.9, b.z + Math.cos(m.yaw) * 0.6, g.rng.int(3 * n, 6 * n) + (up ? 5 : 0));
    if (up) {
      g.fx.sparkle(b.x, b.y + 1.5, b.z, 16, [0.7, 1.6, 0.4]);
      g.audio.play('cured', b.x, b.y + 1.4, b.z, 0.5);
      who.hear(`The ${TITLE[this.job].toLowerCase()} has learnt something and is ${RANKS[this.rank] === 'Apprentice' || RANKS[this.rank] === 'Expert' ? 'an' : 'a'} ${RANKS[this.rank]!.toLowerCase()} now`);
    }
    this.tally();
    return n;
  }
  /** Stops for whoever talks to them. Returns -1 when nobody does. */
  protected attend(): number {
    const { m, g } = this, p = this.partner;
    if (this.shows && --this.shows === 0) m.held = null;
    if (!p) return -1;
    if (--this.chat <= 0 || p.dead || !g.people.includes(p) || this.dist(p) > 8) { this.partner = null; this.chat = 0; m.begs = false; return -1; }
    m.halt();
    m.sits = false;
    m.face(p.body.x, p.body.z, 0.25);
    m.watch(p.body.x, p.eyeY, p.body.z);
    m.begs = true;
    return 0;
  }

  // ------------------------------------------------------------ trouble

  override pulse() {
    const { m, g } = this;
    if (this.beat) this.tally();
    if (this.glad) this.glad--;
    if (this.sulks && --this.sulks === 0) m.aim = null;
    if (m.hp < m.full && !this.faint && (g.tick + m.id) % 240 === 0) m.hp = Math.min(m.full, m.hp + 1);
    if (m.walking) this.handle();
  }
  /** Opens the doors on their way. */
  private handle() {
    const { m, g } = this, b = m.body, y = Math.floor(b.y + 0.3), sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
    for (const d of [0, 0.7, 1.3]) { const x = Math.floor(b.x + sin * d), z = Math.floor(b.z + cos * d); if (isDoor(g.get(x, y, z))) { g.mobs.doors.pass(x, y, z); return; } }
  }
  /** Whoever comes too close and means no good, or null. */
  protected menace(): Mob | null {
    let best = Infinity, found: Mob | null = null;
    for (const q of this.g.mobs.list) { const reach = dread(q); if (!reach) continue; const d = this.dist(q); if (d < reach && d < best && this.sees(q)) { best = d; found = q; } }
    return found;
  }
  /** Runs from them, arms in the air, home if that is not where they come from. Returns -1 when all is well. */
  protected panic(): number {
    const { m } = this, b = m.body;
    if (this.beat) {
      const q = this.menace();
      if (q) {
        if (!m.fear) { m.say('alert'); m.sits = m.begs = false; m.held = null; this.partner = null; }
        if (!m.fear || !m.walking) m.scare(q.body.x, q.body.z, 60); else m.fear = Math.max(m.fear, 60);
        m.anger = Math.max(m.anger, 40);
      }
    }
    if (!m.fear) return -1;
    if (!m.walking) {
      const at = this.refuge(), from = m.scared, near = Math.hypot(from.x - b.x, from.z - b.z);
      const ahead = at ? ((at[0] + 0.5 - b.x) * (from.x - b.x) + (at[2] + 0.5 - b.z) * (from.z - b.z)) / ((Math.hypot(at[0] + 0.5 - b.x, at[2] + 0.5 - b.z) || 1) * (near || 1)) : 1, far = at ? m.near({ x: at[0] + 0.5, y: at[1], z: at[2] + 0.5 }) : Infinity;
      if (at && far < 1.2) return 0; // inside, as far as it goes
      if (at && far < 40 && (ahead < 0.35 || far < near * 0.6)) m.go(at[0], at[1], at[2], 800); else m.wander(12, from);
    }
    return m.spec.run;
  }
  /** Where they would be safe. */
  protected refuge(): Spot | null { return null; }
  /** No creature ever takes the life of one of them. Those who are at their last lie down, and are left alone until they feel better. */
  override ward(harm: number, by: Being | null): number {
    const { m, g } = this, b = m.body;
    if (!by || !isMob(by)) return harm;
    if (this.faint) return 0;
    if (harm < m.hp) return harm;
    m.appease();
    this.partner = null;
    if (by.spec.undead && m.kind === 'settler') { // rises again as one of the dead, but not for good
      const k = g.mobs.become(m, 'moonstruck');
      k.foe = null; k.anger = 0; k.hp = k.full;
      if (k.wit) k.wit.stays = true;
      g.fx.smoke(b.x, b.y + 1, b.z, 10, 0.2);
      g.audio.play('cure', b.x, b.y + 1, b.z, 0.6);
      return 0;
    }
    this.faint = 500;
    m.hp = 1;
    m.fear = 0;
    m.hurtTime = 10;
    m.held = null;
    m.begs = false;
    m.sits = true;
    m.say('hurt');
    return 0;
  }
  /** Lies low. Returns -1 when there is no need to. */
  protected recover(): number {
    const { m } = this;
    if (!this.faint) return -1;
    m.halt();
    m.sits = true;
    if (--this.faint === 0) { m.sits = false; m.hp = Math.max(m.hp, m.full / 2); }
    return 0;
  }
  override struck(by: Being): boolean {
    const { m, g } = this, f = by.body;
    m.scare(f.x, f.z, 120);
    m.anger = Math.max(m.anger, 80);
    m.sits = m.begs = false;
    m.held = null;
    this.partner = null;
    if (!isMob(by) && !by.creative) { m.aim = by; this.sulks = SULKS; by.hear(`The ${TITLE[this.job].toLowerCase()} will not talk to you for a while`); }
    for (const q of g.mobs.list) {
      if (q === m || q.dead || m.near(q.body) > 20) continue;
      if (q.wit instanceof Merchant && q.kind === m.kind) { if (m.near(q.body) < 10) q.scare(f.x, f.z, 60); } else if (q.kind === 'iron_golem') q.wit?.struck(by); // it takes such things personally
    }
    return true;
  }

  override save(): Record<string, number> { const s: Record<string, number> = { skill: this.skill, period: this.period, cured: this.cured, glad: this.glad }; this.used.forEach((n, i) => { if (n) s[`u${i}`] = n; }); return s; }
  override resume(s: Record<string, number>) {
    this.skill = Math.max(0, s.skill ?? 0); this.period = s.period ?? -1; this.cured = clamp(s.cured ?? 0, 0, 3); this.glad = Math.max(0, s.glad ?? 0);
    this.used = Array.from({ length: 10 }, (_, i) => Math.max(0, s[`u${i}`] ?? 0));
    this.m.held = null;
    this.m.sits = false;
    this.tally();
  }
}

// ------------------------------------------------------------------ those who live here

/** Where somebody works and what with. */
interface Work { at: ReadonlySet<number>; tool: string; /** Ticks one stroke takes and those between two of them; 0 = keeps still. */ swing: number; wait: number; /** How far from home. */ reach: number; /** Only under the open sky. */ open?: boolean }
const among = (...ids: number[]): ReadonlySet<number> => new Set(ids);
const WORKS: Record<Calling, Work> = {
  farmer: { at: among(B.WHEAT, B.COMPOSTER), tool: 'iron_hoe', swing: 24, wait: 40, reach: 14 },
  fisher: { at: among(B.WATER), tool: 'rod', swing: 0, wait: 0, reach: 24 },
  smith: { at: among(B.ANVIL, B.FORGE, B.WHETSTONE, B.TOOL_BENCH, B.KILN), tool: 'iron_blade', swing: 18, wait: 26, reach: 12 },
  scribe: { at: among(B.LECTERN, B.BOOKSHELF, B.RUNE_TABLE, B.WORKBENCH), tool: 'book', swing: 0, wait: 0, reach: 12 },
  weaver: { at: among(B.LOOM, B.WOOL, B.WORKBENCH, B.CRATE), tool: 'twine', swing: 18, wait: 24, reach: 12 },
  mason: { at: among(B.STONE_SAW, B.RUBBLE, B.MOSSY_RUBBLE, B.BRICK, B.PLASTER, B.ASHLAR), tool: 'fired_brick', swing: 20, wait: 34, reach: 10, open: true },
  healer: { at: among(B.STILL, B.FLOWER, B.FERN, B.MUSHROOM, B.BERRYBUSH), tool: 'vial', swing: 22, wait: 50, reach: 14 },
  hunter: { at: among(B.ARROW_BENCH, B.WORKBENCH, B.FENCE), tool: 'bow', swing: 0, wait: 0, reach: 14 },
  butcher: { at: among(B.SMOKER, B.CAMPFIRE), tool: 'iron_blade', swing: 18, wait: 34, reach: 12 },
  tanner: { at: among(B.CAULDRON, B.STILL), tool: 'hide', swing: 24, wait: 40, reach: 12 },
  mapper: { at: among(B.MAP_TABLE, B.LECTERN, B.WORKBENCH), tool: 'paper', swing: 0, wait: 0, reach: 12 },
};
/** How far from the middle of their workplace people of a village find something to do. */
const YARD = 7;
const SIDES4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const middle = ([x, y, z]: Spot): Spot => [x + 0.5, y, z + 0.5];

/** Has a home, a trade and somebody to talk to. By day they work, stroll and visit each other, at night they sleep. Those who live in a village meet at the bell when the work is done. */
export class Settler extends Merchant {
  home: Spot | null = null;
  /** Where they work, if that is not at home. */
  post: Spot | null = null;
  /** The home for which they have already looked up what village it is in, and that village. */
  private asked: Spot | null = null;
  private town: Village | null = null;
  /** The foot of the bed they have chosen for tonight, whether they lie in it, and how often they have looked for one. */
  bed: Spot | null = null;
  lying = false;
  private sought = 0;
  /** How often they have stood in front of a door that somebody else was just going through, and for how many more ticks they let the others go first. */
  private jams = 0;
  private yields = 0;
  /** Where they spend the night when all beds are taken. */
  nook: Spot | null = null;
  private plan: 'stroll' | 'work' | 'visit' | 'meet' = 'stroll';
  private left = this.g.rng.int(20, 200);
  private site: { at: Spot; on: Spot } | null = null;
  private pal: Mob | null = null;
  /** Where they stand on the square. */
  private place: Spot | null = null;
  /** Ticks for which they stay inside, because somebody has rung the bell. */
  private hides = 0;
  get job(): Calling { return jobOf(this.m.coat); }
  /** The village they live in, if it is one. */
  get village(): Village | null {
    const { home } = this;
    if (home !== this.asked) { this.asked = home; this.town = home && (this.g.world.terrain?.villages.at(home[0], home[2]) ?? null); }
    return this.town;
  }
  override get busy() { return super.busy || this.lying || this.hides > 0; }
  override get hushed() { return this.lying || this.m.sits; }
  /** Time to be at home. Not all of them have the same idea of when that is. */
  private get late() { const { clock } = this.g, lag = this.m.seed * 700; return clock > 12400 + lag || clock < lag / 2; }
  /** Time to meet the others at the bell. */
  private get gathers() { const t = this.g.clock - this.m.seed * 600; return t > 8400 && t < 10900 && this.village !== null; }

  override accepts(key: string, who: Person): Deed | null {
    const { m } = this;
    if (key === 'bread' && m.graze < 0.5 && !m.anger) {
      if (m.hp < m.full - 0.01) return 'heal';
      if (m.grow || (!m.love && !m.rest && this.roomy())) return 'feed';
    }
    return super.accepts(key, who);
  }

  /** Is there room for one more of them? In a village that depends on how many beds it had from the beginning. */
  private roomy(): boolean {
    const { m, g } = this, b = m.body, v = g.world.terrain?.villages.at(b.x, b.z);
    return v ? g.mobs.people(v) < room(v) + 4 : g.mobs.list.filter((q) => q.kind === m.kind && !q.dead && m.near(q.body) < 24).length < CROWDED;
  }

  override given(what: Deed, s: Stack | null, who: Person): boolean {
    const talks = this.partner === who, done = super.given(what, s, who);
    if (done && what === 'ask' && !talks && this.job === 'mapper') this.news(who);
    return done;
  }
  /** Whoever draws maps knows where the others live. */
  private news(who: Person) {
    const { villages } = this.g.world.terrain, b = this.m.body, i = Math.floor(b.x / REGION), j = Math.floor(b.z / REGION), own = this.village;
    let best = Infinity, found: Village | null = null;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const v = villages.of(i + di, j + dj), d = v ? Math.hypot(v.x - b.x, v.z - b.z) : Infinity; if (v && v !== own && d < best) { best = d; found = v; } }
    if (found) who.hear(`The mapmaker says: ${found.name} lies ${Math.round(best / 10) * 10} m to the ${whither(found.x - b.x, found.z - b.z)} of here`);
  }

  // ------------------------------------------------------------ day by day

  override live(): number {
    const { m } = this;
    this.home ??= this.settle();
    this.restock();
    for (const v of [this.recover(), this.panic(), this.attend()]) if (v >= 0) return v;
    if (this.hides) return this.hide();
    if (m.love) return m.live(); // has eyes for somebody
    if (this.late) return this.evening();
    if (this.nook || this.bed || m.sits) { this.nook = this.bed = null; this.sought = this.jams = this.yields = 0; m.sits = false; this.left = 0; }
    if (this.follows()) return m.spec.walk * 1.8;
    return m.grow ? this.play() : this.day();
  }
  /** Where they belong: the house they stand next to, or else the place where they came into being. */
  private settle(): Spot {
    const { m, g } = this, b = m.body, { terrain } = g.world, here: Spot = [Math.floor(b.x), Math.floor(b.y + 0.1), Math.floor(b.z)], v = terrain?.villages?.at(b.x, b.z), house = v && lodging(v, b.x, b.z);
    this.post = house ? employ(v, this.job, house) : null;
    if (house) return house;
    if (terrain) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const s = homesteadAt(terrain, Math.floor(b.x / 224) + i, Math.floor(b.z / 224) + j); if (s && Math.hypot(s.x + s.w / 2 - b.x, s.z + s.d / 2 - b.z) < 40) return [s.x + (s.w >> 1), s.y, s.z + (s.d >> 1)]; }
    return here;
  }
  /** They go along with whoever has bread to give, and stay where that leads them to. */
  private follows(): boolean {
    const { m, g } = this, p = g.people.find((q) => !q.dead && (q.holding === 'bread' || q.aside === 'bread') && this.dist(q) < 9);
    if (!p) return false;
    m.held = null;
    m.begs = this.dist(p) < 4;
    m.watch(p.body.x, p.eyeY, p.body.z);
    if (this.dist(p) < 2.4) { m.halt(); m.face(p.body.x, p.body.z, 0.2); return true; }
    if (!m.walking || (g.tick + m.id) % 20 === 0) m.go(p.body.x, p.body.y, p.body.z, 400);
    this.left = 0;
    return true;
  }
  private day(): number {
    const { m, g } = this, r = g.rng;
    if (--this.left <= 0) {
      m.held = null; m.begs = false; m.halt();
      const roll = r.next(), { village, gathers } = this, toils = village ? g.clock > 700 && g.clock < 9000 && !gathers && roll < 0.78 : roll < 0.55;
      this.site = toils ? this.workplace() : null;
      this.place = null;
      this.pal = this.site || gathers || roll > 0.85 ? null : this.company();
      this.plan = gathers && roll < 0.9 ? 'meet' : this.site ? 'work' : this.pal ? 'visit' : 'stroll';
      this.left = r.int(300, 700) * (this.site ? 2 : 1);
      this.tried = 0;
    }
    if (this.plan === 'work') return this.work();
    if (this.plan === 'visit') return this.visit();
    if (this.plan === 'meet') return this.meet();
    m.begs = false;
    if (!m.walking && this.astray(16)) { this.homewards(); return m.spec.walk * 1.2; }
    return this.astray(16) ? m.spec.walk * 1.2 : this.idle(9, 0.01);
  }
  /** Is their home farther away than that? */
  private astray(far: number): boolean { const { home } = this; return !!home && this.m.near({ x: home[0], y: home[1], z: home[2] }) > far; }
  private homewards() { const { m, g } = this; if (this.village) this.tread(this.village, this.home!, 2); else if ((g.tick + m.id) % 10 === 0) m.go(...this.home!, 700); }
  /** At the end of the day everybody comes to the square, and there is always somebody to talk to. */
  private meet(): number {
    const { m, g } = this, v = this.village, r = g.rng;
    if (!v) { this.left = 0; return 0; }
    this.place ??= this.gather(v);
    const there = this.tread(v, this.place);
    if (there === null) { this.left = 0; return 0; }
    if (!there) { this.left++; return m.spec.walk * 1.25; }
    if (this.beat && r.chance(0.12) && (this.pal = this.company(7))) { this.plan = 'visit'; this.left = r.int(240, 600); return 0; }
    if (m.look <= 0 && r.chance(0.03)) { const q = this.company(9); if (q) { m.watch(q.body.x, q.body.y + q.body.h * 0.9, q.body.z, r.int(30, 90)); m.face(q.body.x, q.body.z, 0.4); } }
    return 0;
  }
  /** A free place on the square, not too close to anybody else. */
  private gather(v: Village): Spot {
    const { m, g } = this, r = g.rng;
    for (let i = 0; i < 40; i++) {
      const x = v.x + r.int(-6, 6), z = v.z + r.int(-6, 6);
      for (const y of [v.y, v.y + 1, v.y - 1]) if (standable(this.ground, x, y, z, 0, 2) === 0 && B.OPAQUE[g.get(x, y - 1, z) & 255] && !g.mobs.list.some((q) => q !== m && q.wit instanceof Settler && q.wit.place && Math.hypot(q.wit.place[0] - x, q.wit.place[2] - z) < 1.3)) return [x, y, z];
    }
    return [v.x, v.y, v.z + 6];
  }
  /** Somebody has rung the bell: they drop everything and go inside for a while. */
  alarm(ticks = 420) {
    const { m } = this;
    if (this.faint || !this.village) return;
    if (!this.hides) { this.nook = null; this.partner = null; this.left = 0; m.held = null; m.begs = m.sits = false; m.halt(); }
    this.hides = Math.max(this.hides, ticks);
  }
  private hide(): number {
    const { m } = this;
    this.nook ??= this.corner() ?? this.home!;
    const there = this.tread(this.village, this.nook, 0.8);
    if (there === null) this.nook = [Math.floor(m.body.x), Math.floor(m.body.y + 0.1), Math.floor(m.body.z)]; // as far as it goes
    if (!there) return m.spec.run * 0.9;
    this.hides--;
    return 0;
  }
  private work(): number {
    const { m, g } = this, { site } = this, w = WORKS[this.job];
    if (!site || !w.at.has(g.get(...site.on) & 255)) { this.left = 0; return 0; }
    const there = this.tread(this.village, site.at), [x, y, z] = middle(site.on);
    if (there === null) this.left = 0;
    m.held = there || !this.post ? w.tool : null;
    if (!there) { if (this.post) this.left++; return m.spec.walk * 1.25; }
    m.face(x, z, 0.2);
    m.watch(x, y + (this.job === 'fisher' ? -0.2 : 0.4), z);
    if (w.swing && !m.strike && !m.cooldown) { m.begin(w.swing); m.cooldown = w.wait + g.rng.int(0, 30); }
    return 0;
  }
  /** What is seen and heard of their work. It changes nothing about whatever they work on. */
  override land() {
    const { m, g } = this, b = m.body, x = b.x + Math.sin(m.yaw) * 0.7, z = b.z + Math.cos(m.yaw) * 0.7;
    switch (this.job) {
      case 'farmer': g.audio.dig('dirt', x, b.y, z); g.fx.dust(x, b.y + 0.05, z, B.DIRT, 3); break;
      case 'smith': g.audio.play('clank', x, b.y + 0.9, z, 0.35); g.fx.sparkle(x, b.y + 0.9, z, 3, [2.0, 0.9, 0.25]); break;
      case 'weaver': g.audio.dig('cloth', x, b.y + 0.9, z); break;
      case 'mason': g.audio.place('stone', x, b.y + 0.9, z); g.fx.dust(x, b.y + 0.8, z, B.PLASTER, 2); break;
      case 'healer': g.audio.dig('grass', x, b.y + 0.2, z); g.fx.sparkle(x, b.y + 0.7, z, 2, [0.6, 1.5, 0.4]); break;
      case 'butcher': g.audio.dig('wood', x, b.y + 0.9, z); break;
      case 'tanner': g.audio.play('swim', x, b.y + 0.9, z, 0.14); g.fx.splash(x, b.y + 0.95, z, 0.12); break;
    }
  }
  /** A free place next to something they work with, not too far from home. */
  private workplace(): { at: Spot; on: Spot } | null {
    const { m, g } = this, r = g.rng, w = WORKS[this.job], [hx, hy, hz] = this.post ?? this.home!, far = this.post ? YARD : w.reach, found: { at: Spot; on: Spot }[] = [];
    if (this.site && w.at.has(g.get(...this.site.on) & 255) && r.chance(0.7)) return this.site;
    for (let dy = -3; dy <= 3; dy++) for (let dz = -far; dz <= far; dz++) for (let dx = -far; dx <= far; dx++) {
      const x = hx + dx, y = hy + dy, z = hz + dz;
      if (!w.at.has(g.get(x, y, z) & 255)) continue;
      for (const [sx, sz] of SIDES4) for (const down of this.job === 'fisher' ? [1] : [0]) {
        const at: Spot = [x + sx, y + down, z + sz];
        if (standable(this.ground, ...at, 0, 2) !== 0 || (g.get(...at) & 255) === B.BED || (w.open && g.world.lightAt(at[0], at[1] + 1, at[2]).sky < 14) || found.length > 400) continue;
        if (g.mobs.list.some((q) => q !== m && q.wit instanceof Settler && q.wit.site && same(q.wit.site.at, at))) continue;
        found.push({ at, on: [x, y, z] });
      }
    }
    return found.length ? r.pick(found) : null;
  }
  /** Somebody who has a moment. */
  private company(far = 20): Mob | null { const { m, g } = this, free = g.mobs.list.filter((q) => q !== m && !q.dead && !q.grow && q.wit instanceof Settler && !q.wit.busy && q.wit.plan !== 'visit' && m.near(q.body) < far); return free.length ? g.rng.pick(free) : null; }
  /** Two of them stand together and talk, one after the other. */
  private visit(): number {
    const { m, g, pal: q } = this, w = q?.wit;
    if (!q || q.dead || q.lost || !(w instanceof Settler) || w.busy || m.near(q.body) > 26) { this.left = 0; return 0; }
    const f = q.body, b = m.body;
    if (Math.hypot(f.x - b.x, f.z - b.z) > 1.8) {
      if (this.reach([Math.floor(f.x), Math.floor(f.y + 0.1), Math.floor(f.z)], 1.8) === null) this.left = 0;
      return m.spec.walk * 1.25;
    }
    m.halt();
    m.face(f.x, f.z, 0.2);
    m.watch(f.x, f.y + f.h * 0.9, f.z);
    if (w.pal !== m || w.plan !== 'visit') { w.plan = 'visit'; w.pal = m; w.left = this.left; q.halt(); q.sits = false; q.held = null; }
    const turn = Math.floor(g.tick / 60) % 2 === (m.id < q.id ? 0 : 1);
    if (turn && !m.begs && g.rng.chance(0.6)) m.say('idle');
    m.begs = turn;
    return 0;
  }
  /** Children run after each other, and hop when they feel like it. */
  private play(): number {
    const { m, g } = this, r = g.rng, b = m.body, v = this.gathers ? this.village : null, [x, y, z] = v ? [v.x, v.y, v.z + 6] : this.home!;
    if (this.village && !m.walking && m.near({ x, y, z }) > 16) { this.tread(this.village, [x, y, z], 4); return m.spec.walk * 1.6; }
    if (--this.left <= 0) { this.plan = this.plan === 'work' || r.chance(0.3) ? 'stroll' : 'work'; this.left = this.plan === 'work' ? r.int(200, 500) : r.int(60, 200); }
    if (this.plan === 'stroll') return this.idle(6, 0.02);
    if (!m.walking) {
      const q = r.chance(0.6) ? g.mobs.list.find((o) => o !== m && o.kind === m.kind && o.grow > 0 && !o.dead && m.near(o.body) < 16) : undefined;
      if ((g.tick + m.id) % 6 === 0) { if (m.near({ x, y, z }) > 14) m.go(x, y, z, 500); else if (q && m.near(q.body) > 1.6) m.go(q.body.x, q.body.y, q.body.z, 300); else m.wander(8); }
    }
    if (b.onGround && r.chance(0.035)) b.vy = 0.33;
    return m.spec.run * 0.72;
  }

  // ------------------------------------------------------------ night after night

  private evening(): number {
    const { m, g } = this;
    if (!this.nook && !this.bed && this.astray(40) && (!this.village || this.village !== g.world.terrain.villages.at(m.body.x, m.body.z, 12))) this.home = this.settle(); // this is where they live from now on
    m.held = null;
    m.begs = false;
    if (this.yields > 0) { this.yields--; return 0; }
    if (!this.bed && this.sought < 3 && !m.sits && (g.tick + m.id) % 20 === 0) { this.sought++; this.bed = this.resting(); }
    if (!this.bed && m.sits && (g.tick + m.id) % 900 === 0 && (this.bed = this.resting())) m.sits = false; // perhaps there is one by now
    if (this.bed) {
      const at = this.beside(this.bed), there = at && this.tread(this.village, at);
      if (there) this.lie(); else if (there === null && !this.yield()) this.bed = null;
      return m.spec.walk * 1.4;
    }
    this.nook ??= this.corner() ?? this.home!;
    const there = this.tread(this.village, this.nook, 0.8);
    if (there === false) return m.spec.walk * 1.4;
    if (there === null) {
      if (this.yield()) { this.nook = null; return 0; }
      this.nook = [Math.floor(m.body.x), Math.floor(m.body.y + 0.1), Math.floor(m.body.z)];
    }
    m.halt();
    m.sits = true;
    return 0;
  }
  /** Two at the same door only push each other aside. They wait for a moment, and not for the same time. False when that was of no use, or they are inside already. */
  private yield(): boolean {
    const { m, g } = this, b = m.body;
    if (this.jams >= 8 || this.room().some(([x, , z]) => x === Math.floor(b.x) && z === Math.floor(b.z))) return false;
    this.jams++;
    this.yields = g.rng.int(10, 110);
    this.tried = 0;
    m.halt();
    return true;
  }
  /** A bed near home that nobody has taken. */
  private resting(): Spot | null {
    const { m, g } = this, [hx, hy, hz] = this.home!;
    let best: Spot | null = null, d = Infinity;
    for (let dy = -3; dy <= 4; dy++) for (let dz = -12; dz <= 12; dz++) for (let dx = -12; dx <= 12; dx++) {
      const v = g.get(hx + dx, hy + dy, hz + dz), k = Math.hypot(dx, dy * 2, dz);
      if ((v & 255) !== B.BED || (v >> 8) & 4 || k >= d) continue;
      const at: Spot = [hx + dx, hy + dy, hz + dz];
      if (this.wanted(at) || g.mobs.list.some((q) => q !== m && q.wit instanceof Settler && !!q.wit.bed && same(q.wit.bed, at)) || !this.beside(at)) continue;
      best = at; d = k;
    }
    return best;
  }
  /** Some person lies in it. */
  private wanted([x, y, z]: Spot) { return this.g.people.some(({ asleep, body: b }) => asleep && Math.hypot(b.x - x - 0.5, b.z - z - 0.5) < 1.9 && Math.abs(b.y - y) < 2); }
  /** Where they get in and out. */
  private beside([x, y, z]: Spot): Spot | null { for (const [dx, dz] of SIDES4) if ((this.g.get(x + dx, y, z + dz) & 255) !== B.BED && standable(this.ground, x + dx, y, z + dz, 0, 2) === 0) return [x + dx, y, z + dz]; return null; }
  /** Walls all around, and a roof above. The eaves do not count. */
  private indoors(x: number, y: number, z: number): boolean {
    const { get } = this.g, wall = (dx: number, dy: number, dz: number, far: number) => { for (let k = 1; k <= far; k++) { const id = get(x + dx * k, y + 1 + dy * k, z + dz * k) & 255; if ((B.SOLID[id] && !B.IS_LEAF[id]) || B.DOORS.has(id)) return true; } return false; };
    return wall(0, 1, 0, 9) && SIDES4.every(([dx, dz]) => wall(dx, 0, dz, 9));
  }
  /** The room around the middle of their house: every cell one gets to from there without going through a door. */
  private room(): Spot[] {
    const { get } = this.g, [hx, y, hz] = this.home!, seen = new Set<number>(), out: Spot[] = [], next: [number, number][] = [[hx, hz]], shut = (x: number, h: number, z: number) => { const id = get(x, h, z) & 255; return B.DOORS.has(id) || !!B.SOLID[id]; };
    while (next.length && out.length < 220) {
      const [x, z] = next.shift()!, k = (z - hz) * 64 + x - hx;
      if (seen.has(k) || Math.abs(x - hx) > 9 || Math.abs(z - hz) > 9 || shut(x, y, z) || shut(x, y + 1, z)) continue;
      seen.add(k);
      out.push([x, y, z]);
      for (const [dx, dz] of SIDES4) next.push([x + dx, z + dz]);
    }
    return out;
  }
  /** A place inside, out of the way of the others and of the door. */
  private corner(): Spot | null {
    const { m, g } = this;
    const free = this.room().filter(([x, y, z]) => standable(this.ground, x, y, z, 0, 2) === 0 && (g.get(x, y, z) & 255) !== B.BED && this.indoors(x, y, z) && !SIDES4.some(([dx, dz]) => isDoor(g.get(x + dx, y, z + dz)))
      && !g.mobs.list.some((q) => q !== m && q.wit instanceof Settler && q.wit.nook && Math.hypot(q.wit.nook[0] - x, q.wit.nook[2] - z) < 1.1));
    return free.length ? g.rng.pick(free) : null;
  }
  private lie() {
    const { m, g } = this, b = m.body, [x, y, z] = this.bed!, v = g.get(x, y, z);
    if ((v & 255) !== B.BED) { this.bed = null; return; }
    const [dx, dz] = FACING[(v >> 8) & 3]!;
    this.lying = true;
    m.halt();
    m.sits = false;
    b.x = x + 0.5 - dx * 0.4; b.y = y + 0.5625; b.z = z + 0.5 - dz * 0.4;
    m.yaw = Math.atan2(-dx, -dz);
    m.look = 0;
  }
  private rise() {
    const { m } = this, b = m.body, to = this.bed && this.beside(this.bed);
    this.lying = false;
    this.bed = null;
    if (to) { b.x = to[0] + 0.5; b.y = to[1]; b.z = to[2] + 0.5; }
  }
  /** Whoever lies in bed stays there until it is time, or until something happens. */
  override move(): boolean {
    const { m, g } = this, b = m.body;
    if (!this.lying) return false;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    b.vx = b.vy = b.vz = 0;
    b.fallen = b.landed = 0;
    b.onGround = true;
    if (this.beat && (!this.late || m.fear || this.faint || this.hides || !this.bed || (g.get(...this.bed) & 255) !== B.BED || this.wanted(this.bed))) { this.rise(); return false; }
    return true;
  }
  override pulse() {
    super.pulse();
    const { m } = this;
    m.graze += ((this.lying ? 1 : 0) - m.graze) * 0.16;
    if (m.graze < 0.01 && !this.lying) m.graze = 0;
  }
  protected override refuge(): Spot | null { if (!this.home) return null; return (this.nook ??= this.corner() ?? this.home); }
  /** Their children look like themselves, not like one of the two. */
  override brood(mate: Mob): boolean {
    const { m, g } = this, b = m.body, f = mate.body, k = g.mobs.add(m.kind, (b.x + f.x) / 2, Math.max(b.y, f.y), (b.z + f.z) / 2, true);
    if (k.wit instanceof Settler) { k.wit.home = this.home; k.wit.post = this.village && this.home ? employ(this.village, k.wit.job, this.home) : null; }
    g.audio.voice(m.kind, 'idle', b.x, b.y, b.z, 1.7);
    return true;
  }

  override save() { const { home: h, post: p } = this; return { ...super.save(), ...(h ? { hx: h[0], hy: h[1], hz: h[2] } : {}), ...(p ? { px: p[0], py: p[1], pz: p[2] } : {}) }; }
  override resume(s: Record<string, number>) {
    super.resume(s);
    const at = (x?: number, y?: number, z?: number): Spot | null => (Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) ? [x!, y!, z!] : null);
    this.home = at(s.hx, s.hy, s.hz) ?? this.home;
    this.post = at(s.px, s.py, s.pz);
  }
}
/** So many of them live in one place at most. */
const CROWDED = 8;
const same = (a: Spot, b: Spot) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

// ------------------------------------------------------------------ one who comes and goes

/** How long a pedlar stays around, in ticks. */
const STAYS = 40 * 60 * 20, LLAMA = 'pack_llama' as MobKey;
/** Comes by with two llamas and a load of odds and ends, and moves on after a while. */
export class Pedlar extends Merchant {
  private left = STAYS;
  get job() { return 'pedlar' as const; }
  override get rank() { return 0; }
  override get hushed() { return this.m.sits; }
  override live(): number {
    const { m, g } = this, b = m.body;
    if (g.tick % 40 === m.id % 40) this.lead();
    if (this.left > 0) this.left--;
    for (const v of [this.recover(), this.panic(), this.attend()]) if (v >= 0) return v;
    if (this.left <= 0) return this.leave();
    if (g.isNight && !m.fear) { m.halt(); m.sits = true; return 0; }
    m.sits = false;
    return m.walking || g.distance(b.x, b.z) > 5 ? this.idle(10, 0.006) : this.idle(3, 0.002);
  }
  /** Keeps its llamas on a rope. */
  private lead() {
    const { m, g } = this, own = g.tethers.all(m).length;
    if (own >= 2) return;
    const q = g.mobs.list.find((o) => o.kind === LLAMA && !o.dead && o.owner === null && !o.rider && !g.tethers.of(o) && m.near(o.body) < 9);
    if (q) g.tethers.join(q, m);
  }
  /** Time to go. Out of sight they are gone, together with whatever they still lead. */
  private leave(): number {
    const { m, g } = this, b = m.body, p = g.nearest(b).body;
    m.sits = false;
    if (g.distance(b.x, b.z) > 26 || --this.left < -1800) {
      const seen = g.distance(b.x, b.z) < 26;
      for (const q of [m, ...g.tethers.all(m).map((t) => g.tethers.other(t, m))]) if (q === m || (q as Mob).owner === null) { const o = (q as Mob).body; if (seen) g.fx.poof(o.x, o.y, o.z, o.w / 2, o.h * 0.6, 0.8); (q as Mob).lost = true; }
      return 0;
    }
    if (!m.walking && (g.tick + m.id) % 10 === 0) m.wander(16, { x: p.x, z: p.z });
    return m.spec.walk * 1.4;
  }
  override save() { return { ...super.save(), left: this.left }; }
  override resume(s: Record<string, number>) { super.resume(s); this.left = s.left ?? STAYS; }
}
