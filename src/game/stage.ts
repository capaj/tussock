import type { Sound } from '../audio/audio.ts';
import { Rng, clamp } from '../core/math.ts';
import { Flock } from '../entity/flock.ts';
import { Mob, Mobs, YOUNG } from '../entity/mobs.ts';
import { Ride, Rides } from '../entity/rides.ts';
import { Tethers } from '../entity/tethers.ts';
import { Things } from '../entity/things.ts';
import type { Limb } from '../entity/wit.ts';
import { Settler } from '../entity/wits/folk.ts';
import type { Effects } from '../render/effects.ts';
import * as B from '../world/blocks.ts';
import { UNDER } from '../world/covers.ts';
import { PIECE } from '../world/furniture.ts';
import type { World } from '../world/world.ts';
import { NEAR, bang, unpacked } from './fireworks.ts';
import { sheetKey } from './furnish.ts';
import { same, type Stack } from './inventory.ts';
import { SPECIES } from '../entity/species.ts';
import { ITEMS, hatches, item } from './items.ts';
import type { Dose, EffectKey } from './potions.ts';
import { clear, raycast, solids, submergedCell, type Get, type Mover } from './physics.ts';
import { pos } from './places.ts';
import type { HelixEvents } from './helix_events.ts';
import { Sim } from './sim.ts';
import { Skies, Weather } from './weather.ts';
import { blown } from './wind.ts';

export const DAY = 24000;

/** What somebody on board wants the vehicle to do, and where they look. */
export interface Steer { forward: number; strafe: number; yaw: number; /** Lets an animal jump, 0..1. */ leap?: number; /** Lets one with wings come down. */ sink?: boolean }
/** What a blow is made of; enchantments ward off some better than others. `bare` is beyond any help. */
export type Harm = 'fire' | 'blast' | 'arrow' | 'fall' | 'magic' | 'bare';
export interface Blow { /** Armour does not help. */ through?: boolean; from?: [number, number]; push?: number; kind?: Harm; /** Ticks it leaves one burning. */ fire?: number }
/** A noise: where it came from, how loud it was (1 = steps), who made it, in which tick, and how many there were before it. */
export interface Din { x: number; y: number; z: number; loud: number; by: Mob | Person | null; at: number; no: number }
/** How well a tool brings things out of the ground: in one piece, or more of them. */
export interface Skill { gentle?: boolean; bounty?: number }
/** Dice that somebody else throws in the same way, and what becomes of everything they bring. */
export interface Luck { dice: Rng; lay(x: number, y: number, z: number, s: Stack): void }
export interface Breaking { drops: boolean; quiet?: boolean; /** Somebody dug it out by hand. */ skill?: Skill; luck?: Luck }

/** Somebody the world reacts to: the player at this computer, or on a server anyone who has joined. */
export interface Person {
  readonly name: string;
  readonly body: Mover;
  readonly eyeY: number;
  readonly dead: boolean;
  readonly creative: boolean;
  readonly sneaking: boolean;
  readonly flying: boolean;
  readonly sprinting: boolean;
  /** Lies in bed. */
  readonly asleep: boolean;
  /** The bed they come back to. */
  readonly home?: readonly [number, number, number] | null;
  /** Key of the item in the hand at work, usually the right one, and of what the left one carries. */
  readonly holding: string | null;
  readonly aside: string | null;
  readonly steer: Steer | null;
  /** Where they look, as a direction of length one, and the keys of what they wear, from head to toe. */
  readonly gaze: readonly [number, number, number];
  readonly gear: readonly (string | null)[];
  /** How much life is in them, twenty at most, and how strong such a brew is in them, 0 = not at all. On a server only those count that others get to know of. */
  readonly health: number;
  has(e: EffectKey): number;
  hurt(amount: number, cause: string, o?: Blow): boolean;
  /** Is pushed. `soft`: what they fall from there does them no harm, unless it goes further down than they are now. */
  shove(vx: number, vy: number, vz: number, soft?: boolean): void;
  /** All at once they are somewhere else. */
  whisk(x: number, y: number, z: number): void;
  /** Uses up one of the held items, or wears the held tool. */
  pay(how: 'one' | 'wear'): void;
  /** Gains experience. */
  learn(n: number): void;
  /** Is told something that only concerns them. */
  hear(text: string): void;
  /** A brew takes hold, the full dose or a share of it. `by` is whoever threw it. */
  dose(d: Dose, share: number, by: string): void;
  /** Pockets what fits and returns the rest. Absent where somebody else looks after the belongings. */
  grab?(s: Stack): number;
}

export type Fx = Pick<Effects, 'shatter' | 'peck' | 'crumbs' | 'dust' | 'smoke' | 'sparkle' | 'fond' | 'bubbles' | 'splash' | 'poof' | 'blast' | 'burst' | 'feathers' | 'jaws' | 'breath' | 'mist' | 'stars' | 'sweep' | 'bolt' | 'toll'>;
export type Noises = Pick<Sound, 'play' | 'step' | 'hoof' | 'dig' | 'shatter' | 'place' | 'voice'>;

/** What comes out in one piece under a gentle hand, although it would otherwise fall to bits. */
const FRAGILE = new Set([B.PANE, B.BOOKSHELF, B.GLOWCRYSTAL, B.CAMPFIRE, B.SNOW_LAYER, B.BEE_NEST, B.COBWEB, B.GOURD]);
const intact = (b: B.BlockDef, v: number) => { const key = B.keyOf(v); return (key === 'ender_chest' || b.kind === 'cube' || b.kind === 'glass' || FRAGILE.has(b.id)) && ITEMS.has(key) ? key : null; };
/** Experience in a vein, and those a good hand gets many times as much from. The others give a few pieces more. */
const VEINS: Record<string, [number, number]> = { coal_ore: [0, 2], thrum_ore: [1, 5], aurorite_ore: [3, 7], lapis_ore: [2, 5], glowcrystal: [0, 1], nether_gold_ore: [0, 1], quartz_ore: [2, 5], spawner: [15, 43] };
const RICH = new Set(['coal_ore', 'copper_ore', 'iron_ore', 'gold_ore', 'nether_gold_ore', 'quartz_ore', 'aurorite_ore', 'lapis_ore']);
/** What the brocks look upon as theirs. */
const GUARDED = new Set(['crate', 'ender_chest', 'barrel', 'gold_block', 'gold_ore', 'nether_gold_ore', 'gilded_blackstone', ...B.SHULKER_BOXES]);
/** How well each block stands up to a blast, as in the original: ores come loose easily, masonry hardly, and nothing moves an anvil. */
const WITHSTANDS: Record<string, number> = { ancient_debris: 1200, netherite_block: 1200, ender_chest: 600, lodestone: 3.5, obsidian: 1200, reinforced_slate: 1200, end_stone: 9, dragon_egg: 9, anvil: 1200, rune_table: 1200, waystone: 1200, iron_door: 5, iron_trapdoor: 5, hopper: 4.8, lantern: 3.5, kiln: 3.5, forge: 3.5, dispenser: 3.5, dropper: 3.5, watcher: 3, piston: 1.5, sticky_piston: 1.5, piston_head: 1.5 };
const TOUGH = Float32Array.from({ length: 256 }, (_, id) => {
  const b = B.BLOCKS[id];
  if (!b) return 0;
  if (b.kind === 'fluid' || B.UNDERWATER[id]) return 100;
  if (id === B.NETHER_PORTAL) return 0; // a mere film of light
  if (!Number.isFinite(b.hardness)) return 3.6e6;
  return WITHSTANDS[b.key] ?? (b.key.endsWith('_ore') ? 3 : b.key.endsWith('_planks') ? 3 : b.tool === 'pick' && b.hardness >= 1 ? Math.min(6, b.hardness * 4) : b.hardness);
});
/** What a blast has broken comes down in heaps of so many. */
const HEAP = 16;
/** A gust that somebody has thrown, in the numbers of the original: how big a blast it is, and how much harder than others it pushes. */
const GUST = 1.2, GUSTY = 1.22;

/** A world and everything that happens in it on its own. The game on screen and the server both build on this. */
export abstract class Stage {
  readonly world: World;
  readonly sim: Sim;
  /** Interactive Helix's Town events manager — only created on Helix's Town, null on every other world. */
  events: HelixEvents | null = null;
  things: Things;
  mobs: Mobs;
  /** Birds and insects that come and go. */
  flock: Flock;
  rides: Rides;
  tethers: Tethers;
  readonly rng = new Rng((Math.random() * 4294967296) >>> 0);
  readonly get: Get;
  /** Ticks since the world was opened. */
  tick = 0;
  /** Time of day: 0 sunrise, 6000 noon, 12000 sunset, 18000 midnight. */
  clock = 1000;
  days = 0;
  /** How much the night and the clouds take away from sky light, 0..11, and how much of that is the night alone. */
  dim = 0;
  dusk = 0;
  readonly weather = new Weather();
  /** What the weather does down here. */
  readonly skies: Skies;
  peaceful = false;
  abstract readonly fx: Fx;
  abstract readonly audio: Noises;
  abstract readonly people: readonly Person[];
  /** Everybody has everything: broken things leave nothing behind. */
  abstract readonly creative: boolean;

  constructor(world: World) {
    this.world = world;
    this.get = (x, y, z) => world.get(x, y, z);
    this.skies = new Skies(this);
    this.sim = new Sim(this);
    this.things = new Things(this);
    this.mobs = new Mobs(this);
    this.flock = new Flock(this);
    this.rides = new Rides(this);
    this.tethers = new Tethers(this);
  }

  /** Dark enough to go to bed, and for wolves to go hunting. */
  get isNight() { return this.clock > 12541 && this.clock < 23461; }
  /** The sun stands above the horizon, from the moment on at which people wake up, and no thundercloud hides it. */
  get sunny() { return this.clock >= 60 && this.clock < 11940 && !this.weather.wild; }
  /** How dark it is outside for whoever comes out in the dark: under a thundercloud it is dark enough at any time of day. */
  get murk() { return this.weather.wild ? Math.max(this.dim, 12) : this.dim; }
  /** Fraction of the day as the sky counts it: 0.25 sunrise, 0.5 noon. */
  get day() { return (this.clock / DAY + 0.25) % 1; }
  protected darken() { const f = clamp(Math.cos((this.day - 0.5) * Math.PI * 2) * 2 + 0.5, 0, 1), of = (k: number) => Math.floor((1 - k) * 11.99); this.dusk = of(f); this.dim = of(f * this.weather.shade); }

  /** The person closest to a spot; the living come first. */
  nearest(at: { x: number; y: number; z: number }): Person {
    let best = this.people[0]!, d = Infinity;
    for (const p of this.people) { const k = Math.hypot(p.body.x - at.x, p.body.y - at.y, p.body.z - at.z) + (p.dead ? 1e6 : 0); if (k < d) { d = k; best = p; } }
    return best;
  }
  /** Horizontal distance to whoever is closest. */
  distance(x: number, z: number): number { let d = Infinity; for (const p of this.people) d = Math.min(d, Math.hypot(p.body.x - x, p.body.z - z)); return d; }
  /** Distance to whoever is closest, in all three dimensions. */
  distance3(x: number, y: number, z: number): number { let d = Infinity; for (const p of this.people) d = Math.min(d, Math.hypot(p.body.x - x, p.body.y - y, p.body.z - z)); return d; }
  /** What roasts over a campfire has changed. */
  hung(_x: number, _y: number, _z: number) {}
  /** What is on show in a place has changed. */
  exhibited(_x: number, _y: number, _z: number) {}
  /** There is news of a waystone for some of those who know it, by lower-case names: they have just touched it, it is called something else now, or it is gone. */
  marked(_at: number, _who: readonly string[]) {}
  /** Puts paper, paint or a floor on a side of a block, or a rug under furniture. */
  clad(x: number, y: number, z: number, side: number, v: number) { this.world.cover(x, y, z, side, v); }
  /** Takes somebody through a portal: to another place, or with null to wherever they wake up. `along`: animals that will follow, so they stay on their ropes. */
  ferry(p: Person, to: readonly [number, number, number] | null, _yaw: number, _where: string, _along: readonly Mob[]) { if (to) p.whisk(...to); }
  /** Where people come into the world. */
  get cradle(): readonly [number, number, number] | null { return null; }
  /** By lower-case name: the day on which somebody last had a proper sleep. Whoever is new here has just had one. */
  readonly slept = new Map<string, number>();
  rest(p: Person) { this.slept.set(p.name.toLowerCase(), this.days); }
  /** How many days somebody has been awake. */
  weary(p: Person): number { const k = p.name.toLowerCase(), d = this.slept.get(k); if (d === undefined || d > this.days) { this.slept.set(k, this.days); return 0; } return this.days - d; }
  /** Lets a creature out of an egg or a bucket. It is there to stay, whatever others of its kind do. `coat`: one more than the number of its colour, 0 = any, and YOUNG more than that if it is not grown up. */
  hatch(key: string, [x, y, z]: readonly [number, number, number], coat = 0, young = false): boolean {
    const kind = hatches(key);
    if (!kind || !this.world.loaded(Math.floor(x), Math.floor(z)) || (this.peaceful && SPECIES[kind].hostile)) return false;
    const kid = coat > YOUNG;
    if (kid) coat -= YOUNG;
    const m = this.mobs.add(kind, x, y, z, (young || kid || key === 'dry_lilt') && SPECIES[kind].likes.length > 0, coat ? coat - 1 : undefined);
    if (m.wit) m.wit.stays = true;
    if (m.wit instanceof Settler && this.sim.posts.opening(m)) m.wit.enroll(); // there is something to learn a trade at
    m.stray = false;
    m.say('idle');
    return true;
  }
  /** What could be heard lately, for those who find their way by ear. */
  readonly dins: Din[] = [];
  private noises = 0;
  /** Something makes a noise. `by`: whoever is behind it. */
  din(x: number, y: number, z: number, loud: number, by: Mob | Person | null) {
    const { dins } = this;
    while (dins.length && (dins.length > 60 || this.tick - dins[0]!.at > 60)) dins.shift();
    dins.push({ x, y, z, loud, by, at: this.tick, no: ++this.noises });
  }
  /** Somebody opens this, or has broken it: some creatures take that amiss. Nobody may be there at all. */
  guard(x: number, y: number, z: number, by: Person | undefined, v = this.get(x, y, z), broken = false) { if (by && GUARDED.has(B.keyOf(v))) this.mobs.envy(by, !broken); }
  /** Where music was heard last, and when. */
  readonly song = { x: 0, y: 0, z: 0, at: -1e9 };
  hark(x: number, y: number, z: number) { Object.assign(this.song, { x, y, z, at: this.tick }); }
  /** A creature fell to somebody. */
  hunted(_by: Person) {}

  // ------------------------------------------------------------ things that happen

  breakBlock(x: number, y: number, z: number, o: Breaking) {
    const v = this.get(x, y, z), id = v & 255;
    if (!v || !Number.isFinite(B.BLOCKS[id]!.hardness)) return;
    if (id === B.END_CRYSTAL) { this.sim.gates.crack(x, y, z, this.nearest({ x, y, z })); return; }
    if (id === B.DRAGON_EGG && !this.creative && this.sim.gates.hop(x, y, z)) return;
    const sheets: string[] = [];
    this.sheets = sheets;
    this.sim.hives.gently = !!o.skill?.gentle;
    this.world.set(x, y, z, this.remains(x, y, z, id, o.drops && !o.skill?.gentle));
    this.sheets = null;
    this.sim.hives.gently = false;
    this.crumble(x, y, z, v, o.quiet);
    const breaker = this.nearest({ x: x + 0.5, y, z: z + 0.5 });
    if (!o.quiet) this.guard(x, y, z, breaker, v, true);
    this.events?.onBreak(x, y, z, v, breaker);
    if (y < 40 && !o.quiet) this.din(x + 0.5, y + 0.5, z + 0.5, 1.5, this.nearest({ x: x + 0.5, y: y + 0.5, z: z + 0.5 }));
    if (!o.drops || (this.creative && B.HALVED.has(id))) return;
    for (const key of sheets) this.strew(x + 0.5, y + 0.4, z + 0.5, { key, n: 1 });
    this.dropBlock(x, y, z, v, o.skill, o.luck);
    const vein = o.skill && (!o.skill.gentle || B.caged(v) >= 0) ? VEINS[B.keyOf(v)] : undefined;
    if (vein) this.things.shed(x + 0.5, y + 0.4, z + 0.5, this.rng.int(...vein));
  }
  /** Everything a blast has broken so far, while it is at work. */
  private heaps: { x: number; y: number; z: number; s: Stack }[] | null = null;
  /** Leaves something lying around. */
  private strew(x: number, y: number, z: number, s: Stack, luck?: Luck) {
    const { heaps } = this;
    if (!heaps) { if (luck) luck.lay(x, y, z, s); else this.things.drop(x, y, z, s); return; }
    const most = Math.min(HEAP, item(s.key).stack);
    let left = s.n;
    for (const h of heaps) if (left > 0 && same(h.s, s)) { const k = Math.max(0, Math.min(left, most - h.s.n)); h.s.n += k; left -= k; }
    if (left > 0) heaps.push({ x, y, z, s: { ...s, n: left } });
  }
  /** Where paper, paint and tiles go that were on a block which somebody breaks right now. */
  private sheets: string[] | null = null;
  /** A block is no longer there, and what was on this side of it comes down. */
  protected torn(x: number, y: number, z: number, side: number, v: number) {
    const key = sheetKey(side, v);
    if (!key) return;
    if (this.sheets) this.sheets.push(key); else this.things.drop(x + 0.5, y + 0.4, z + 0.5, { key, n: 1 });
  }
  /** What is left where a block was: ice melts, underwater flora leaves water, and the rug under a table stays where it is. */
  protected remains(x: number, y: number, z: number, id: number, melts: boolean): number { if (B.UNDERWATER[id]) return submergedCell(this.get, x, y, z) ? B.WATER : B.AIR; const rug = this.world.laidAt(x, y, z, UNDER); if (rug) return rug; const below = this.get(x, y - 1, z) & 255; return id === B.ICE && melts && (B.SOLID[below] || B.WET[below]) ? B.WATER : B.AIR; }
  /** How a breaking block looks and sounds. */
  protected crumble(x: number, y: number, z: number, v: number, quiet = false, fx: Fx = this.fx, audio: Noises = this.audio) {
    const b = B.BLOCKS[v & 255]!, d = this.people.reduce((k, p) => Math.min(k, Math.hypot(x - p.body.x, y - p.body.y, z - p.body.z)), Infinity);
    if (d < 40) fx.shatter(x, y, z, v);
    if (!quiet) audio.shatter(b.sound, x + 0.5, y + 0.5, z + 0.5); else if (d < 16) audio.dig(b.sound, x + 0.5, y + 0.5, z + 0.5);
  }
  dropBlock(x: number, y: number, z: number, v: number, { gentle = false, bounty = 0 }: Skill = {}, luck?: Luck) {
    const r = luck?.dice ?? this.rng, b = B.BLOCKS[v & 255]!, whole = gentle ? intact(b, v) : null, key = B.keyOf(v), rich = RICH.has(key), times = bounty && rich ? Math.max(1, r.int(0, bounty + 1)) : 1, more = bounty && !rich && key in VEINS;
    if (key === 'gilded_blackstone' && !gentle && r.chance([0.1, 0.14, 0.25, 1][Math.min(3, bounty)]!)) { this.strew(x + 0.5, y + 0.35, z + 0.5, { key: 'gold_nugget', n: r.int(2, 5) }, luck); return; } // the gold in it, or the whole stone
    for (const [key, n, chance = 1] of whole ? [[whole, 1] as [string, number, number?]] : b.drops(v >> 8)) if (r.chance(chance < 1 && !rich ? Math.min(1, chance * (1 + bounty * 0.9)) : chance)) this.strew(x + 0.5 + r.range(-0.2, 0.2), y + 0.35, z + 0.5 + r.range(-0.2, 0.2), { key, n: n * times + (more && chance === 1 ? r.int(0, bounty) : 0) }, luck);
  }

  /** A blast that throws people and creatures about and leaves the ground as it was. */
  burst(x: number, y: number, z: number, power: number, cause: string, by: Mob | Person | null) {
    for (const p of this.people) { const h = this.gale(p.body, x, y, z, power); if (h.harm) { p.shove(...h.push); p.hurt(h.harm, cause, { from: [x, z], push: 0.1, kind: 'blast' }); } }
    for (const m of [...this.mobs.list]) if (!m.dead && m !== by) { const h = this.gale(m.body, x, y, z, power); m.body.vx += h.push[0]; m.body.vy += h.push[1]; m.body.vz += h.push[2]; if (h.harm) m.hurt(h.harm, by, [x, z], 0, { kind: 'blast' }); }
    this.flock.startle(x, y, z, 16 + power * 6);
    this.din(x, y, z, 2, by);
    this.fx.blast(x, y, z, power);
    this.audio.play('blast', x, y, z, Math.min(1, 0.4 + power * 0.15));
  }
  /**
   * Wind that carries everybody around off their feet, or only `whom`. One that was thrown does it exactly as in the original: burst at somebody's feet it takes them six blocks
   * up, and more if they jump. Coming down again hurts neither people nor their animals, nor what they ride. It pushes boats, carts and whatever else is on the move as well, but
   * things that lie around stay where they are. The wind of a dust devil reaches farther, but is weaker.
   */
  puff(x: number, y: number, z: number, by: Mob | Person | null, whom: readonly (Mob | Person | Ride)[] = [...this.people, ...this.mobs.list, ...this.rides.list]) {
    const wild = by instanceof Mob;
    const swirl = (b: Mover): [number, number, number] | null => { const dx = b.x - x, dy = b.y + 0.4 - y, dz = b.z - z, d = Math.hypot(dx, dy, dz) || 1, k = 1 - d / 3.4; return k > 0 ? [(dx / d) * k * 0.7, 0.35 * k + 0.5 * k * Math.max(0, dy / d), (dz / d) * k * 0.7] : null; };
    for (const q of whom) {
      if (q instanceof Ride ? wild : q.dead || q === by && wild) continue;
      const who = q instanceof Mob || q instanceof Ride ? q : this.steered(q) ?? q;
      const b = who instanceof Ride ? who.m : who.body, v = wild ? swirl(b) : this.wave(b, who instanceof Ride ? b.y + b.h * (who.boat ? 1 : 0.85) : who instanceof Mob ? b.y + b.h * 0.85 : who.eyeY, x, y, z, GUST)?.push, k = (wild ? 1 : GUSTY) * (who instanceof Mob ? who.spec.gives ?? 1 : 1);
      if (!v?.some(Boolean)) continue;
      if (q instanceof Ride) this.rides.shove(q, v[0] * k, v[1] * k, v[2] * k);
      else if (!(q instanceof Mob)) { if (!q.flying) q.shove(v[0] * k, v[1] * k, v[2] * k, !wild); }
      else { b.vx += v[0] * k; b.vy += v[1] * k; b.vz += v[2] * k; if (!wild && (q.owner !== null || q.rider)) b.loft(); }
    }
    if (wild) return;
    const { falling, orbs, shots } = this.things, carry = (m: Limb, eye: number, to: { vx: number; vy: number; vz: number }) => { const v = this.wave(m, eye, x, y, z, GUST)?.push; if (v) { to.vx += v[0] * GUSTY; to.vy += v[1] * GUSTY; to.vz += v[2] * GUSTY; } };
    for (const { m, fuse } of falling) carry(m, m.y + (fuse === undefined ? m.h * 0.85 : 0), m); // lit TNT slides and does not hop
    for (const { m } of orbs) carry(m, m.y + m.h * 0.85, m);
    for (const a of shots) if (!a.stuck && !a.home && a.kind !== 'gust') carry({ x: a.x, y: a.y - 0.125, z: a.z, w: 0.25, h: 0.25 }, a.y + 0.09, a);
  }
  /** The animal somebody rides, or the boat they row: in the saddle, or at the oars, they go wherever the wind takes that. */
  steered(who: Person): Mob | Ride | null { return this.mobs.list.find((m) => m.rider === who && m.guided) ?? this.rides.list.find((r) => r.boat && r.riders[0] === who) ?? null; }
  /** What a gust does to the house around it. A door is moved by its lower half, and nothing but bedrock is in the way. */
  rattle(x: number, y: number, z: number) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), loose: [number, number, number, number][] = [], met = new Set<number>();
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) { const v = this.get(X + i, Y + j, Z + k), now = blown(v); if (now !== null && !(B.DOORS.has(v & 255) && (v >> 8) & 8)) loose.push([X + i, Y + j, Z + k, now]); }
    if (!loose.length) return;
    this.rays(x, y, z, GUST, (a, b, c, left) => { if ((this.get(a, b, c) & 255) === B.ROOTROCK) return 0; met.add(pos(a, b, c)); return left; });
    for (const [a, b, c, now] of loose) if (met.has(pos(a, b, c))) this.swing(a, b, c, now);
  }
  /** Something with a hinge, a switch or a flame becomes `now`, by a hand or by the wind, and everybody hears it. */
  swing(x: number, y: number, z: number, now: number) {
    const id = now & 255, s = now >> 8, door = B.DOORS.has(id), play = (name: string, vol: number) => { this.audio.play(name, x + 0.5, y + 0.5, z + 0.5, vol); };
    this.world.set(x, y, z, now);
    if (door) { const other = s & 8 ? y - 1 : y + 1, o = this.get(x, other, z); if ((o & 255) === id) this.world.set(x, other, z, B.voxel(id, (o >> 8) & ~4 | s & 4)); }
    if (B.hinged(id)) play(s & 4 ? 'doorOpen' : 'doorShut', door ? 0.8 : 0.7);
    else if (PIECE[id]) { play('hiss', 0.25); this.fx.smoke(x + 0.5, y + 0.7, z + 0.5, 2, 0.6); }
    else play(id === B.LEVER && !(s & 8) ? 'switchOff' : 'switchOn', 0.5);
  }
  /** What a blast does to a body: how much it hurts, and where it throws it. */
  private gale(m: Mover, x: number, y: number, z: number, power: number): { harm: number; push: [number, number, number] } {
    const dx = m.x - x, dy = m.y + m.h * 0.5 - y, dz = m.z - z, d = Math.hypot(dx, dy, dz) || 1, near = 1 - d / (power * 2);
    if (near <= 0) return { harm: 0, push: [0, 0, 0] };
    const open = clear(this.get, x, y + 0.2, z, m.x, m.y + m.h * 0.8, m.z) ? 1 : clear(this.get, x, y + 0.2, z, m.x, m.y + 0.2, m.z) ? 0.6 : 0.15, k = near * open;
    return { harm: Math.floor(((k * k + k) / 2) * 7 * power * 2 + 1) * (k > 0.02 ? 1 : 0), push: [(dx / d) * k * 0.9, (dy / d) * k * 0.6 + k * 0.3, (dz / d) * k * 0.9] };
  }

  /** A rocket goes off with whatever is in it; `v` is how fast it still was. Its stars hurt whoever is close, and most of all whoever it was pulling along. */
  salute(x: number, y: number, z: number, fire: string, v: readonly [number, number, number], by: Person | null, held: Person | null = null) {
    const harm = bang(unpacked(fire));
    this.fx.stars(x, y, z, fire, ...v);
    if (!harm) return;
    const share = (m: Mover) => { const d = Math.hypot(m.x - x, m.y - y, m.z - z); return d < NEAR && (clear(this.get, x, y, z, m.x, m.y + 0.01, m.z) || clear(this.get, x, y, z, m.x, m.y + m.h / 2, m.z)) ? harm * Math.sqrt(1 - d / NEAR) : 0; };
    for (const p of this.people) {
      const n = p.dead ? 0 : p === held ? harm : share(p.body);
      if (n && this.allows(by, p)) p.hurt(n, by && by !== p ? `a firework rocket from ${by.name}` : 'a firework rocket', { from: [x, z], kind: 'blast' });
    }
    for (const m of [...this.mobs.list]) { const n = m.dead ? 0 : share(m.body); if (n) m.hurt(n, by, [x, z], 0.4, { kind: 'blast' }); }
    this.flock.startle(x, y, z, 30);
    this.din(x, y, z, 3, by);
  }
  /** May somebody hurt somebody else here? */
  allows(_by: Person | null, _who: Person): boolean { return true; }

  /** What a blow in all directions does to a body, exactly as in the original: how much of it can be seen from the middle decides how much it hurts, and how far it flies. */
  private wave(m: Limb, eye: number, x: number, y: number, z: number, power: number): { harm: number; push: [number, number, number] } | null {
    const d = Math.hypot(m.x - x, m.y - y, m.z - z) / (power * 2);
    if (d > 1) return null;
    const hard = solids(this.get), s = 1 / (m.w * 2 + 1), t = 1 / (m.h * 2 + 1), o = (1 - Math.floor(1 / s) * s) / 2, r = m.w / 2;
    let seen = 0, all = 0;
    for (let i = 0; i <= 1; i += s) for (let j = 0; j <= 1; j += t) for (let k = 0; k <= 1; k += s) {
      const X = m.x - r + m.w * i + o, Y = m.y + m.h * j, Z = m.z - r + m.w * k + o, dx = x - X, dy = y - Y, dz = z - Z, l = Math.hypot(dx, dy, dz);
      all++;
      if (l < 1e-4 || !raycast(hard, X + dx * 1e-3, Y + dy * 1e-3, Z + dz * 1e-3, dx / l, dy / l, dz / l, l * 0.999)) seen++; // the soles of its feet touch what it stands on, and that hides nothing
    }
    const k = ((1 - d) * seen) / all, dx = m.x - x, dy = eye - y, dz = m.z - z, l = Math.hypot(dx, dy, dz) || 1;
    return { harm: ((k * k + k) / 2) * 7 * power * 2 + 1, push: [(dx / l) * k, (dy / l) * k, (dz / l) * k] };
  }
  /** Goes out from there in all directions, exactly as in the original, each way as far as luck has it. `pass` says how much of its force it has left behind a cell. */
  private rays(x: number, y: number, z: number, power: number, pass: (x: number, y: number, z: number, left: number) => number) {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) for (let k = 0; k < 16; k++) {
      if (i && i < 15 && j && j < 15 && k && k < 15) continue;
      let dx = i / 7.5 - 1, dy = j / 7.5 - 1, dz = k / 7.5 - 1;
      const l = Math.hypot(dx, dy, dz);
      dx /= l; dy /= l; dz /= l;
      let px = x, py = y, pz = z;
      for (let f = power * this.rng.range(0.7, 1.3); f > 0; f -= 0.225) { f = pass(Math.floor(px), Math.floor(py), Math.floor(pz), f); px += dx * 0.3; py += dy * 0.3; pz += dz * 0.3; }
    }
  }
  /** Blows a hole into the world. */
  explode(x: number, y: number, z: number, power: number, cause: string) {
    const r = this.rng, gone = new Set<string>();
    this.rays(x, y, z, power, (bx, by, bz, f) => {
      const v = this.get(bx, by, bz), id = v & 255;
      if (!id) return f;
      const guise = B.guiseOf(v), resistance = guise ? WITHSTANDS[guise.key] : undefined;
      f -= ((resistance ?? TOUGH[id]!) + 0.3) * 0.3;
      if (f > 0 && by > 0) gone.add(`${bx},${by},${bz}`);
      return f;
    });
    const blow = (m: Mover, eye: number) => this.wave(m, eye, x, y, z, power), fling = (m: Mover, [a, b, c]: readonly [number, number, number]) => { m.vx += a; m.vy += b; m.vz += c; };
    for (const p of this.people) { const h = p.dead ? null : blow(p.body, p.eyeY); if (h) { p.hurt(h.harm, cause, { from: [x, z], push: 0, kind: 'blast' }); if (!p.flying) p.shove(...h.push); } }
    for (const m of [...this.mobs.list]) { const h = m.dead ? null : blow(m.body, m.body.y + m.body.h * 0.85); if (h) { m.hurt(h.harm, null, [x, z], 0, { kind: 'blast' }); fling(m.body, h.push); } }
    for (const f of this.things.falling) { const h = f.fuse === undefined ? null : blow(f.m, f.m.y); if (h) fling(f.m, h.push); }
    for (const r of [...this.rides.list]) { const h = blow(r.m, r.m.y + r.m.h * 0.85); if (h) { r.m.vx += h.push[0]; r.m.vz += h.push[2]; this.rides.strike(r, h.harm, null); } }
    // nothing of what it breaks is lost, but it comes down in heaps
    const all = [...gone], sheets: string[] = [], heaps: NonNullable<Stage['heaps']> = [];
    for (let i = all.length - 1; i > 0; i--) { const j = r.int(0, i); [all[i], all[j]] = [all[j]!, all[i]!]; }
    let shown = 0;
    this.sheets = sheets;
    this.heaps = heaps;
    for (const key of all) {
      const [bx, by, bz] = key.split(',').map(Number) as [number, number, number], v = this.get(bx, by, bz);
      if (!v) continue;
      if ((v & 255) === B.END_CRYSTAL) { this.sim.gates.crack(bx, by, bz, null); continue; }
      this.world.set(bx, by, bz, B.UNDERWATER[v & 255] && submergedCell(this.get, bx, by, bz) ? B.WATER : B.AIR);
      if ((v & 255) === B.BLAST_KEG) { this.things.prime(bx, by, bz, r.int(10, 30)); continue; }
      if (!this.creative || !B.HALVED.has(v & 255)) this.dropBlock(bx, by, bz, v);
      for (const paper of sheets.splice(0)) this.strew(bx + 0.5, by + 0.4, bz + 0.5, { key: paper, n: 1 });
      if (shown < 7 && r.chance(0.2)) { shown++; this.fx.shatter(bx, by, bz, v); }
    }
    this.sheets = this.heaps = null;
    for (const h of heaps) this.things.drop(h.x, h.y, h.z, h.s);
    this.flock.startle(x, y, z, 24 + power * 6);
    this.din(x, y, z, 3, null);
    this.fx.blast(x, y, z, power);
    this.audio.play('blast', x, y, z, 1);
  }
}
